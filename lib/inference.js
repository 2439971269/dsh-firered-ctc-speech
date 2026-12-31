import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { validateWave } from "@deepseek-ai/dsh-experimental-speech-to-text/wave";

/** Language hints accepted by both provider metadata and native inference. */
export const languages = ["auto", "zh", "en"];

/** A request rejected before native inference; the loaded worker remains reusable. */
export class SpeechInputError extends Error {}

/**
 * Validate a recording before touching the native recognizer.
 * @param audio - untrusted WAV request bytes.
 * @param language - requested language hint.
 * @param maxAudioBytes - configured worker byte limit.
 * @returns validated audio duration in seconds; invalid inputs throw SpeechInputError.
 */
function validateInput(audio, language, maxAudioBytes) {
  if (!languages.includes(language)) throw new SpeechInputError("Unsupported FireRedASR language");
  if (audio.byteLength > maxAudioBytes) throw new SpeechInputError("Speech audio exceeds the worker byte limit");
  try {
    return validateWave(audio, maxAudioBytes / 32e3);
  } catch (error) {
    throw new SpeechInputError("Invalid speech WAV", { cause: error });
  }
}

/** Join decoded segments without breaking Latin words apart or padding Chinese characters. */
function joinSegments(parts) {
  let out = "";
  for (const raw of parts) {
    const text = raw.trim();
    if (!text) continue;
    if (out && /[A-Za-z0-9]$/.test(out) && /^[A-Za-z0-9]/.test(text)) out += " ";
    out += text;
  }
  return out;
}

/**
 * Load one native recognizer; every recording resets VAD and eagerly restores punctuation.
 * @param config - verified ONNX paths and explicit CPU/VAD limits.
 * @returns synchronous inference confined to its dedicated process.
 */
export function createTranscriber(config) {
  const gpu = config.variant === "aed-gpu";
  if (gpu) {
    const cudaDirectory = config.cudaDirectory ?? (existsSync(join(config.dataRoot, "cuda-runtime")) ? join(config.dataRoot, "cuda-runtime") : void 0);
    if (cudaDirectory !== void 0) {
      const current = process.env.PATH ?? "";
      if (!current.split(delimiter).includes(cudaDirectory)) process.env.PATH = `${cudaDirectory}${delimiter}${current}`;
    }
  }
  const sherpa = createRequire(import.meta.url)("sherpa-onnx-node");
  const buildRecognizer = (provider) => new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16e3, featureDim: 80 },
    modelConfig: config.variant === "aed" || config.variant === "aed-gpu"
      ? {
          fireRedAsr: { encoder: config.encoder, decoder: config.decoder },
          tokens: config.tokens,
          numThreads: config.threads,
          provider,
          debug: 0,
        }
      : {
          fireRedAsrCtc: { model: config.model },
          tokens: config.tokens,
          numThreads: config.threads,
          provider,
          debug: 0,
        },
  });
  let recognizer;
  if (gpu) {
    try {
      recognizer = buildRecognizer("cuda");
    } catch (error) {
      process.stderr.write(`CUDA unavailable, falling back to CPU: ${error instanceof Error ? error.message : String(error)}\n`);
      recognizer = buildRecognizer("cpu");
    }
  } else {
    recognizer = buildRecognizer("cpu");
  }
  let punctuator;
  if (config.punctEnabled && config.punct) {
    try {
      punctuator = new sherpa.OfflinePunctuation({
        model: { ctTransformer: config.punct, numThreads: config.threads, provider: "cpu", debug: 0 },
      });
    } catch (error) {
      process.stderr.write(`Punctuation restore unavailable: ${error instanceof Error ? error.message : String(error)}\n`);
    }
  }
  const detector = new sherpa.Vad(
    {
      sileroVad: {
        model: config.vad,
        threshold: config.vadThreshold,
        minSilenceDuration: config.minSilenceSeconds,
        minSpeechDuration: config.minSpeechSeconds,
        maxSpeechDuration: config.segmentSeconds,
        windowSize: 512,
      },
      sampleRate: 16e3,
      numThreads: config.threads,
      provider: "cpu",
      debug: 0,
    },
    config.segmentSeconds + config.minSilenceSeconds + 1,
  );
  return (audio, language) => {
    const audioSeconds = validateInput(audio, language, config.maxAudioBytes);
    const pcm = new DataView(audio.buffer, audio.byteOffset + 44, audio.byteLength - 44);
    const samples = Float32Array.from({ length: pcm.byteLength / 2 }, (_, i) => pcm.getInt16(i * 2, true) / 32768);
    detector.reset();
    const started = performance.now();
    const texts = [];
    const onsetPadding = Math.round(config.vadOnsetPaddingSeconds * 16e3);
    let isFirstSegment = true;
    const drain = () => {
      while (!detector.isEmpty()) {
        const segment = detector.front(false);
        let speech = segment.samples;
        if (isFirstSegment) {
          isFirstSegment = false;
          const from = Math.max(0, segment.start - onsetPadding);
          if (from < segment.start) {
            const restored = new Float32Array(segment.start - from + speech.length);
            restored.set(samples.subarray(from, segment.start));
            restored.set(speech, segment.start - from);
            speech = restored;
          }
        }
        const stream = recognizer.createStream();
        stream.acceptWaveform({ sampleRate: 16e3, samples: speech });
        recognizer.decode(stream);
        let text = recognizer.getResult(stream).text.trim();
        if (punctuator && text) {
          try {
            const restoredText = punctuator.addPunct(text).trim();
            if (restoredText) text = restoredText;
          } catch {}
        }
        texts.push(text);
        detector.pop();
      }
    };
    for (let offset = 0; offset < samples.length; offset += 512) {
      detector.acceptWaveform(samples.subarray(offset, offset + 512));
      drain();
    }
    detector.flush();
    drain();
    return { text: joinSegments(texts), audioSeconds, inferenceSeconds: (performance.now() - started) / 1e3 };
  };
}
