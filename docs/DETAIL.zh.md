# FireRedASR2 语音输入

为 DSH 语音输入增加一个本地语音识别提供方，用 **FireRedASR2（AED）** 取代内置的 SenseVoiceSmall，并用 CT-Transformer 标点模型自动补全标点。

## 功能

- 在语音输入设置里新增本地提供方 **FireRedASR2-AED (CUDA FP32 / INT8)**，与内置 SenseVoiceSmall 并列；检测到 CUDA 运行时与 FP32 模型时自动用 GPU，否则回退 INT8 CPU（v1.3.0）。
- 使用 FireRedASR2-AED：自回归 attention encoder-decoder 解码器自带语言模型，能把整句读完后再出字，明显减少"同音异字"和与上下文无关的乱词（例如 CTC 把 `TODAY` 认成 `DAY IS`、把 `频繁` 认成 `平繁`、把 `会守法` 认成 `可守法`）。
- 支持普通话、英文与 20 多种方言口音；完全离线推理：CPU 用 INT8 模型，可选 GPU CUDA FP32（需自行准备运行时与模型，见 README）。
- 用 `sherpa-onnx-punct-ct-transformer-zh-en-vocab272727`（INT8）恢复标点和断句。
- 需要更快时可在配置里把 `variant` 改回 `ctc`（FireRedASR2-CTC，无自回归语言模型，速度约快一倍）。

## 首次使用

模型未就绪时提供方处于 `unprepared` 状态。首次准备会把模型下载到 `~/.dsh/speech-to-text/firered-ctc/models/`：

| 文件 | 大小 |
| --- | --- |
| `firered-aed-onnx/encoder.int8.onnx` | 约 780 MB |
| `firered-aed-onnx/decoder.int8.onnx` | 约 398 MB |
| `firered-aed-onnx/tokens.txt` | 约 78 KB |
| `punct/model.int8.onnx` | 约 72 MB |
| `silero/silero_vad.onnx` | 约 1.8 MB |

下载按配置的源顺序尝试（Hugging Face、hf-mirror），每个文件都用固定的 SHA-256 校验后才使用。

## 使用方法

1. 打开 **设置 → 语音输入**。
2. 提供方选择 **FireRedASR2-AED (CUDA FP32)**（GPU 就绪时）或 **FireRedASR2-AED (INT8)**（CPU）。
3. 录一次音：首次会准备模型，之后每次只是唤醒识别器。

内置的 **SenseVoiceSmall** 仍然保留、可随时切回。

## 设置

插件详情页「设置」标签 →「语音模型设置」：VAD 静音切段阈值滑条（0.30–1.50 秒，默认 0.5 秒）和「DSH 启动时自动预加载语音模型」开关。设置持久化到 `dataRoot/settings.json`，覆盖配置默认值；修改 VAD 阈值会重启已加载的语音工作进程（约 6–10 秒）。

## 限制

- 模型固定为中文和英文（没有日、韩模式）。
- CPU INT8 推理：7–8 秒录音约需 2–4.5 秒（4 线程），内存约 2.4 GB；GPU CUDA FP32 推理约 0.5–1.3 秒，显存峰值约 5.7 GB（需自行准备 CUDA 版 sherpa-onnx、CUDA 13/cuDNN 9 DLL 与约 4.7 GB FP32 模型）。warmOnStart: true 与 idleTimeoutMs: 0 可在启动时预热并常驻。
- 语言模型只在单次录音内部起作用，不会读取整段对话上文。
- 首次准备后完全离线，音频不会离开本机。
- 模型为 Apache-2.0（FireRedTeam/FireRedASR2-AED）；标点模型遵循其 sherpa-onnx 发布条款。
