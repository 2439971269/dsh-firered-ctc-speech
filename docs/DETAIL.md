# FireRedASR2 voice input

A local speech-to-text provider for DSH voice input that replaces the bundled SenseVoiceSmall recognizer with **FireRedASR2 (AED)** and restores punctuation with a CT-Transformer model.

## Features

- Adds local providers **FireRedASR2-AED (CUDA FP32 / INT8)** next to the bundled SenseVoiceSmall provider; uses CUDA FP32 when a CUDA-enabled runtime and FP32 model are present, otherwise INT8 CPU (v1.3.0).
- Uses FireRedASR2-AED: its autoregressive attention encoder-decoder carries a language model, so it decodes whole sentences instead of picking characters acoustically — far fewer homophone errors and context-unrelated words (CTC reads `TODAY` as `DAY IS`, `频繁` as `平繁`, `会守法` as `可守法`).
- Mandarin, English and 20+ dialect accents; fully offline inference: INT8 on CPU, optional CUDA FP32 on GPU (provide the runtime and FP32 model yourself, see README).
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
2. Choose **FireRedASR2-AED (CUDA FP32)** (when GPU resources are ready) or **FireRedASR2-AED (INT8)** as the provider.
3. Record once: the model is prepared on first use, then each recording just wakes the recognizer.

The bundled **SenseVoiceSmall** provider stays available as a fallback.

## Settings

The plugin detail page's **Settings** tab has a 「语音模型设置」 card: a **VAD silence threshold** slider (0.30–1.50 s, default 0.5 s) and a **preload-on-start** switch (`warmOnStart`). Values persist in `dataRoot/settings.json` and override config defaults. Changing the VAD threshold restarts a warm worker (about 6–10 s).

## Limitations

- Fixed Chinese/English model (no Japanese/Korean mode).
- CPU INT8 inference: a 7–8 s recording takes about 2–4.5 s (4 threads); about 2.4 GB memory. GPU CUDA FP32 takes about 0.5–1.3 s with ~5.7 GB peak VRAM (bring your own CUDA sherpa-onnx build, CUDA 13/cuDNN 9 DLLs and ~4.7 GB FP32 model). warmOnStart: true and idleTimeoutMs: 0 preload at startup and stay resident.
- The language model works within one recording; it does not read the preceding conversation.
- Fully offline after first preparation; audio never leaves the machine.
