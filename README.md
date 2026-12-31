# dsh-firered-ctc-speech

Local **FireRedASR2** speech-to-text provider for DSH voice input, with CT-Transformer punctuation restore.

- Registers the `firered-aed-local` provider and makes it the default voice-input provider. AED is an attention encoder-decoder with its own language model, so it decodes whole sentences and avoids context-unrelated homophone errors. `variant: ctc` switches to FireRedASR2-CTC.
- **GPU acceleration (optional, v1.3.0)**: when a CUDA-enabled sherpa-onnx runtime and the FP32 model directory are present, the provider automatically uses CUDA FP32 (`FireRedASR2-AED (CUDA FP32)`, about 0.5–1.3 s per 7–8 s clip on an RTX 4050 Laptop, ~5.7 GB peak VRAM). Otherwise it falls back to the INT8 CPU backend (`FireRedASR2-AED (INT8)`, about 2–4.5 s per clip, ~2.4 GB RAM). Force it with `device: cuda | cpu`.
- **Manual load / unload button (v1.4.0)**: in the conversation composer's bottom dock, right of 「缓存命中」 and before the screenshot button, a 「语音模型 已加载 / 已卸载」 pill toggles the speech model. Clicking when loaded stops the worker and frees its VRAM/RAM (verified: ~5.7 GB → ~0.5 GB GPU memory); clicking when unloaded loads it back (~6 s). The verified disk cache is kept, and the next recording auto-starts the worker if it was unloaded. Requires a DSH restart after updating this bundle (client module).
- `warmOnStart: true` preloads the model when DSH starts; `idleTimeoutMs: 0` keeps the worker resident so there is no cold-start wait before the first recording.
- Reuses the shipped `sherpa-onnx-node` inference runtime; models live under `~/.dsh/speech-to-text/firered-ctc/` (`models/firered-aed-onnx`, optional `models/firered-aed-gpu-onnx`, optional `cuda-runtime/`).
- Keeps the bundled SenseVoiceSmall provider available as a fallback.
- Ships a browser-side module that adds a 「录音行为 / Recording behavior」 card to plugin detail pages: **切换到其他窗口时继续录音 / Keep recording when switching windows**. DSH's built-in voice input cancels an in-progress recording on window `blur` and `visibilitychange`; with the switch on (the default), the plugin suppresses only those voice-input registrations, so a recording survives task switching. The switch state is stored in `localStorage["dsh-firered:keepOnBlur"]` (`"1"` on, `"0"` off). Changing `dsh.client` in a plugin manifest does not hot-load; restart DSH once after installing or updating this bundle.

See [docs/DETAIL.md](docs/DETAIL.md) for accuracy, setup and limitations.

## GPU 加速（可选，需自行准备运行时）

仓库和 Release 不包含 CUDA 运行时与模型权重。启用 GPU FP32 需要：

1. 把 sherpa-onnx 的 CUDA 构建（v1.13.8 + onnxruntime 1.28.2，含 `onnxruntime_providers_cuda.dll`）替换到 `node_modules/sherpa-onnx-win-x64`；
2. 把 CUDA 13 / cuDNN 9 运行时 DLL 放到 `~/.dsh/speech-to-text/firered-ctc/cuda-runtime/`；
3. 把 FP32 模型（`encoder.onnx`、`encoder.weights`、`decoder.onnx`、`tokens.txt`，共约 4.7 GB）放到 `~/.dsh/speech-to-text/firered-ctc/models/firered-aed-gpu-onnx/`（`runtime/assets.json` 的 `aedFp32` 记录了来源 URL、大小与 SHA-256）。

三项齐全时自动启用 GPU；缺任意一项自动回退到 INT8 CPU，无需改配置。INT8 权重在 GPU 上不会更快，必须用 FP32 版本。显存峰值约 5.7 GB（RTX 4050 Laptop 6 GB 可运行）。若显存紧张，可在配置里把 `idleTimeoutMs` 改为非 0（例如 300000），空闲后自动释放显存，代价是下次录音有冷启动等待。

## 安装（GitHub 直接安装）

1. 打开 DSH → **插件** → **添加插件**，填入本仓库地址（或下载 Release 里的 zip，解压后用本地目录安装）。
2. 重启 DSH（客户端录音行为开关需要重启后才加载）。
3. 首次使用前会按 `runtime/assets.json` 中固定的 SHA-256 校验下载 CPU INT8 模型（约 1.3 GB，来自 Hugging Face / hf-mirror），之后完全离线运行。
4. 在 **设置 → 语音输入 → 识别服务** 选择 `FireRedASR2-AED (CUDA FP32)` 或 `FireRedASR2-AED (INT8)`（默认已选中）。

环境：Windows 10/11 x64，DSH 0.2.2-rc.3（其它 0.2.x 未验证）。CPU 推理开箱即用；GPU 推理需按上一节自行准备运行时。

## 说明

- 模型不随仓库分发，仅下载开源模型权重：FireRedASR2-AED（Apache-2.0）、CT-Transformer 标点模型、Silero VAD、sherpa-onnx 运行时。
- 本仓库代码以 MIT 许可发布，见 LICENSE。
