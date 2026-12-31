# FireRedASR2 voice input

A local speech-to-text provider for DSH voice input that replaces the bundled SenseVoiceSmall recognizer with **FireRedASR2 (AED)** and restores punctuation with a CT-Transformer model.

## Features

- Adds a local provider, **FireRedASR2-AED (INT8)**, next to the bundled SenseVoiceSmall provider in the voice-input settings.
- Uses FireRedASR2-AED: its autoregressive attention encoder-decoder carries a language model, so it decodes whole sentences instead of picking characters acoustically — far fewer homophone errors and context-unrelated words (CTC reads `TODAY` as `DAY IS`, `频繁` as `平繁`, `会守法` as `可守法`).
- Mandarin, English and 20+ dialect accents; fully offline CPU inference.
- Restores punctuation and sentence breaks with `sherpa-onnx-punct-ct-transformer-zh-en-vocab272727` (INT8).
- Set `variant: ctc` in the provider config to fall back to FireRedASR2-CTC (no autoregressive LM, about twice as fast).

## First use

Models live under `~/.dsh/speech-to-text/firered-ctc/models/`:

| File | Size |
| --- | --- |
| `firered-aed-onnx/encoder.int8.onnx` | ~780 MB |
| `firered-aed-onnx/decoder.int8.onnx` | ~398 MB |
| `firered-aed-onnx/tokens.txt` | ~78 KB |
| `punct/model.int8.onnx` | ~72 MB |
| `silero/silero_vad.onnx` | ~1.8 MB |

Downloads try the configured sources (Hugging Face, hf-mirror) and verify each file against a pinned SHA-256 before use.

## Usage

1. **Settings → 语音输入**.
2. Choose **FireRedASR2-AED (INT8)** as the provider.
3. Record once: the model is prepared on first use, then each recording just wakes the recognizer.

The bundled **SenseVoiceSmall** provider stays available as a fallback.

## Limitations

- Fixed Chinese/English model (no Japanese/Korean mode).
- CPU inference: a 7–8 s recording takes about 4–5 s (4 threads), roughly twice CTC; about 2.4 GB memory.
- The language model works within one recording; it does not read the preceding conversation.
- Fully offline after first preparation; audio never leaves the machine.
