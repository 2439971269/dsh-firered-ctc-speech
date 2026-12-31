import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import z$1 from "@deepseek-ai/schemastery";
import { MAX_TIMER_DELAY_MS } from "@deepseek-ai/dsh-timeout";
import { SpeechInputError, createTranscriber } from "./inference.js";

/** Deployment configuration for the managed local FireRedASR2-CTC recognizer. */
const Config = z$1.object({
  providerId: z$1.string().min(1).default("firered-ctc-local"),
  variant: z$1.union([z$1.const("ctc"), z$1.const("aed"), z$1.const("aed-gpu")]).default("ctc"),
  device: z$1.union([z$1.const("auto"), z$1.const("cpu"), z$1.const("cuda")]).default("auto"),
  cudaDirectory: z$1.union([z$1.string().min(1), z$1.const(void 0)]),
  dataRoot: z$1.string().min(1).required(),
  modelDirectory: z$1.union([z$1.string().min(1), z$1.const(void 0)]),
  vadModelPath: z$1.union([z$1.string().min(1), z$1.const(void 0)]),
  punctModelPath: z$1.union([z$1.string().min(1), z$1.const(void 0)]),
  precision: z$1.const("int8").default("int8"),
  modelOrigin: z$1.union([z$1.string().pattern(/^https?:\/\/[^/\s?#@]+\/?$/), z$1.const(void 0)]),
  modelOrigins: z$1.array(z$1.string().pattern(/^https?:\/\/[^/\s?#@]+\/?$/)).min(1).default(["https://huggingface.co", "https://hf-mirror.com"]),
  modelProbeTimeoutMs: z$1.natural().min(1).max(MAX_TIMER_DELAY_MS).default(3e3),
  threads: z$1.natural().min(1).default(4),
  segmentSeconds: z$1.number().min(1).max(120).default(30),
  vadThreshold: z$1.number().min(0).max(1).default(0.5),
  minSpeechSeconds: z$1.number().min(0).default(0.25),
  minSilenceSeconds: z$1.number().min(0.01).default(0.5),
  vadOnsetPaddingSeconds: z$1.number().min(0).max(1).default(0.3),
  punctEnabled: z$1.boolean().default(true),
  maxAudioBytes: z$1.natural().min(46).default(4 * 1024 * 1024),
  prepareTimeoutMs: z$1.natural().min(1).max(MAX_TIMER_DELAY_MS).default(36e5),
  inferenceTimeoutMs: z$1.natural().min(1).max(MAX_TIMER_DELAY_MS).default(12e4),
  idleTimeoutMs: z$1.natural().max(MAX_TIMER_DELAY_MS).default(3e5),
  maxPending: z$1.natural().min(1).default(4),
  graceMs: z$1.natural().min(1).max(MAX_TIMER_DELAY_MS).default(1e3),
  maxLogBytes: z$1.natural().min(1).default(64 * 1024),
  maxResponseBytes: z$1.natural().min(1).default(128 * 1024),
  progressIntervalMs: z$1.natural().min(1).max(MAX_TIMER_DELAY_MS).default(100),
});

/**
 * Bind an ephemeral loopback listener; model loading completes before readiness is published.
 * @param token - private per-process authentication secret.
 * @param maxAudioBytes - maximum retained request bytes.
 * @param transcribe - synchronous inference owned by this process.
 * @returns the listening server and its dynamically assigned port.
 */
async function startRecognitionServer(token, maxAudioBytes, transcribe) {
  const expected = Buffer.from(`Bearer ${token}`);
  const server = createServer((request, response) => {
    const reply = (status, value) => {
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    };
    const authorization = Buffer.from(request.headers.authorization ?? "");
    if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
      request.resume();
      reply(401, { error: "Unauthorized" });
      return;
    }
    const url = new URL(request.url, "http://localhost");
    if (request.method !== "POST" || url.pathname !== "/transcribe") {
      request.resume();
      reply(404, { error: "Unknown endpoint" });
      return;
    }
    const length = Number(request.headers["content-length"]);
    if (!Number.isSafeInteger(length) || length < 46 || length > maxAudioBytes) {
      request.resume();
      reply(413, { error: "Invalid speech audio size", code: "invalid-input" });
      return;
    }
    (async () => {
      try {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        reply(200, transcribe(Buffer.concat(chunks), url.searchParams.get("language") ?? "auto"));
      } catch (error) {
        reply(error instanceof SpeechInputError ? 400 : 500, {
          error: error instanceof Error ? error.message : String(error),
          ...(error instanceof SpeechInputError ? { code: "invalid-input" } : {}),
        });
      }
    })();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  return { server, port: server.address().port };
}

/**
 * Private child process entry: load the native recognizer, listen on loopback, then print
 * `{"port":N}` and a newline as the only stdout output. The Host passes the configuration and
 * model paths as JSON in `argv[2]` and the bearer secret in `DSH_SPEECH_TOKEN`, which is removed
 * from the environment once read.
 */
async function main() {
  const raw = JSON.parse(z.string().parse(process.argv[2]));
  const paths = z
    .object({
      model: z.string().min(1).optional(),
      encoder: z.string().min(1).optional(),
      decoder: z.string().min(1).optional(),
      weights: z.string().min(1).optional(),
      variant: z.enum(["ctc", "aed", "aed-gpu"]).optional(),
      cudaDirectory: z.string().min(1).optional(),
      tokens: z.string().min(1),
      vad: z.string().min(1),
      punct: z.string().min(1).optional(),
    })
    .parse(raw);
  const config = Object.assign(Config(z.record(z.string(), z.unknown()).parse(raw)), paths);
  const token = z.string().regex(/^[a-f0-9]{64}$/).parse(process.env.DSH_SPEECH_TOKEN);
  delete process.env.DSH_SPEECH_TOKEN;
  const { port } = await startRecognitionServer(token, config.maxAudioBytes, createTranscriber(config));
  process.stdout.write(`${JSON.stringify({ port })}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`, () => {
    process.exit(1);
  });
});
