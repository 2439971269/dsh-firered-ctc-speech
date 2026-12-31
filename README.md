# dsh-firered-ctc-speech

Local **FireRedASR2** speech-to-text provider for DSH voice input, with CT-Transformer punctuation restore.

- Registers provider `firered-aed-local` ("FireRedASR2-AED (INT8)") and makes it the default voice-input provider. AED is an attention encoder-decoder with its own language model, so it decodes whole sentences and avoids context-unrelated homophone errors. Set `variant: ctc` in the config to use FireRedASR2-CTC instead.
- Reuses the shipped `sherpa-onnx-node` inference runtime; downloads the models on first preparation into `~/.dsh/speech-to-text/firered-ctc/models/`.
- Keeps the bundled SenseVoiceSmall provider available as a fallback.
- Ships a browser-side module that adds a 「录音行为 / Recording behavior」 card to plugin detail pages: **切换到其他窗口时继续录音 / Keep recording when switching windows**. DSH's built-in voice input cancels an in-progress recording on window `blur` and `visibilitychange`; with the switch on (the default), the plugin suppresses only those voice-input registrations, so a recording survives task switching. The switch state is stored in `localStorage["dsh-firered:keepOnBlur"]` (`"1"` on, `"0"` off). Changing `dsh.client` in a plugin manifest does not hot-load; restart DSH once after installing or updating this bundle.

See [docs/DETAIL.md](docs/DETAIL.md) for accuracy, setup and limitations.

## 安装（GitHub 直接安装）

1. 打开 DSH → **插件** → **添加插件**，填入本仓库地址（或下载 Release 里的 zip，解压后用本地目录安装）。
2. 重启 DSH（客户端录音行为开关需要重启后才加载）。
3. 首次使用前会按 `runtime/assets.json` 中固定的 SHA-256 校验下载模型（约 1.3 GB，来自 Hugging Face / hf-mirror），之后完全离线运行。
4. 在 **设置 → 语音输入 → 识别服务** 选择 `FireRedASR2-AED (INT8)`（默认已选中）。

环境：Windows 10/11 x64，DSH 0.2.2-rc.3（其它 0.2.x 未验证）。仅支持 CPU 推理。

## 说明

- 模型不随仓库分发，仅下载开源模型权重：FireRedASR2-AED（Apache-2.0）、CT-Transformer 标点模型、Silero VAD、sherpa-onnx 运行时。
- 本仓库代码以 MIT 许可发布，见 LICENSE。
