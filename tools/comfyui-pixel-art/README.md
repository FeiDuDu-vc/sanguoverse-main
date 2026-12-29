# ComfyUI 像素风试跑

![六张像素风试片总览](final/contact-sheet.png)

本次在本机从零装好 **ComfyUI 0.49.0**，下载了 5 个像素风相关权重（2 个 SD 1.5 全量模型、2 个 SD 1.5 LoRA、1 个 SDXL LoRA），搜索并保存了 3 份上游工作流，并用 **仅核心节点** 的两套 SD 1.5 配方实际生成了 6 张图。

试片只放在本目录，**没有修改游戏源码、没有写入游戏资产清单，也没有把这些图当成最终可入库素材**。

## 先看这六张

| # | 试片 | 实际使用的权重 | 逻辑像素 / 步数 | 耗时（含排队） | 直说 |
|---|---|---|---|---|---|
| 01 | [月夜楼船](final/01-moonlit-tower-ship.png) | All-In-One Pixel Model · `16bitscene` | 128×128 / 25 | 222.9 s | 轮廓最干净的一张复古场景。原提示想要赤壁夜战/红帆/谋士，模型只稳定给了月夜帆船，因此按实际画面命名。 |
| 02 | [云阙天门](final/02-palace-above-clouds.png) | All-In-One Pixel Model · `16bitscene` | 128×128 / 20 | 166.8 s | 粉云、重檐、长阶，色彩最抓眼。左上角有一小条模型自造的“伪文字”装饰，不能当真正的文字/UI 素材。 |
| 03 | [霓虹古阁](final/03-neon-pavilion-in-rain.png) | All-In-One Pixel Model · `16bitscene` | 128×128 / 20 | 182.7 s | 飞檐红灯 + 霓虹倒影，最接近“赛博古都”；抖动颗粒最重，缩到小尺寸会更糊。 |
| 04 | [青龙武将](final/04-green-dragon-general.png) | All-In-One Pixel Model · `pixelsprite` | 128×128 / 20 | 170.7 s | 站姿和绿金甲完整，但脸和长柄兵器明显变形，适合当方向草图，不适合直接入游戏。 |
| 05 | [雪岭将军](final/05-general-of-snow-ridge.png) | DreamShaper 8 + Pixel Portrait v1（0.8） | 64×96 / 22 | 387.2 s | 六张里最像游戏角色头像的一张，雪岭层次和侧脸细节最好。但成品是红帽红披风男性，没按原提示给出“银甲女将”，所以按画面改名。 |
| 06 | [灯影宫阙](final/06-lantern-palace-reflections.png) | DreamShaper 8 + PixelArtRedmond 15V（0.8） | 128×128 / 20 | 371.1 s | 整体最协调、最接近可直接拿去做气氛图的一张：青绿夜景、朱红灯柱、倒影都成立。 |

**如果只挑三张看方向：06 灯影宫阙、01 月夜楼船、02 云阙天门。** 05 可当“像素头像”路线参考。03 的雨夜配色可取但需要清理，04 的角色精度还不够。

所有成图均为 RGB PNG，CFG 7.0、`dpmpp_2m` / `karras`、固定种子（见 [manifest.json](manifest.json)）。02–06 的步数分别是 20/20/20/22/20，01 为 25。耗时从提交时算到落盘，包含共享本地队列的等待，不等于纯采样时间。

### 像素后处理

每张图的核心采样先输出 512 px 的 `raw`，随后用 ComfyUI 自带的两个 `ImageScale` 节点做：

```text
VAE 解码 → nearest-exact 缩到逻辑像素格 → nearest-exact 放大回显示尺寸 → SaveImage
```

五张方图是 **512×512 → 128×128 → 4× 最近邻放大**；竖幅 05 是 **512×768 → 64×96 → 8× 最近邻放大**。没有装任何第三方后处理节点，没有做调色板量化或用外部图片编辑软件修图。原始 `raw` 和 `crisp` 都在 [outputs/pixel-art-tests](outputs/pixel-art-tests/) 里，`final` 用的是 `crisp`。校验结果：六张图的每个 4×4 或 8×8 显示块内部颜色完全一致，无破网格。

## 下载了什么

权重实际装在 `D:\AI\ComfyUI\models`，没有重复塞进仓库。完整来源、原始 URL、许可、文件大小和 SHA-256 在 [weights.json](weights.json)。

| 权重 | 类型 | 大小 | 本次用途与结论 |
|---|---|---|---|
| `Public-Prompts-Pixel-Model.ckpt`（All-In-One Pixel Model，PublicPrompts） | SD 1.5 全量模型 | 2.13 GB | 01–04 的底模。`16bitscene` 的场景能力明显比 `pixelsprite` 的角色能力稳；模型页也提醒需要再像素化。 |
| `DreamShaper_8_pruned.safetensors`（Lykon） | SD 1.5 通用底模 | 2.13 GB | 只用来承载下面两个 SD 1.5 LoRA 做对照（05、06），不是像素专用底模。 |
| `pixelartredmond-15v.safetensors`（artificialguybr） | SD 1.5 像素 LoRA | 27.2 MB | 用在 06，强度 0.8；提示词用了模型卡的 `Pixel Art, PixArFK`。 |
| `pixel-portrait-v1.safetensors`（NeriJS / Pixel Portrait） | SD 1.5 像素头像 LoRA | 151.1 MB | 用在 05，强度 0.8；按模型卡建议用 DreamShaper，512×768 生成后缩到 64×96 逻辑像素，再最近邻放大 8× 回 512×768。SHA-256 与 Civitai 公布值一致。 |
| `pixel-art-xl.safetensors`（nerijs / Pixel Art XL） | **SDXL** 像素 LoRA | 170.5 MB | 作为将来有更强显卡时的备选下载了，**未用于本次任何成图**；SDXL 底模没有下载，也没有跑 SDXL 路径。 |

合计 5 个文件、约 4.61 GB（4.30 GiB）。许可不是“随便商用”：All-In-One 和 Pixel Art XL 是 CreativeML OpenRAIL-M，DreamShaper 是 other，Redmond 是 bespoke LoRA 许可，Pixel Portrait 在下载时要求署名且没有商用许可标记。用于游戏或宣传前请按 [weights.json](weights.json) 里的链接核对原许可。

## 工作流

### 可直接复跑：本机生成并验证

[workflows/local](workflows/local/) 里每张有 `.api.json` 和 `.ui.json` 两份：

- `.api.json`：可以 `POST` 到 `http://127.0.0.1:8188/prompt` 的 API prompt 格式；
- `.ui.json`：核心节点布局图，可在 ComfyUI 里导入/打开后继续改采样、提示词、LoRA。

六张 PNG 本身还嵌入了 `prompt` 和 `workflow` 两段 JSON，方便拖回 ComfyUI 重新载入（嵌入的 API/UI 与保存的 JSON 已逐项比对一致）。配方只用了 `CheckpointLoaderSimple`、`LoraLoader`（仅 05/06）、`CLIPTextEncode`、`EmptyLatentImage`、`KSampler`、`VAEDecode`、`ImageScale`、`SaveImage`，**不依赖任何第三方 custom node**。

### 搜索并下载的公开工作流：原样存档，未假装已跑通

来源、作者、commit、许可和未运行原因都在 [workflow_sources.json](workflow_sources.json)。

| 文件 | 来源 | 状态 |
|---|---|---|
| [dimtoneff_pixelart_detector_workflow.json](workflows/upstream/dimtoneff_pixelart_detector_workflow.json) | [ComfyUI-PixelArt-Detector v1.7.3](https://github.com/dimtoneff/ComfyUI-PixelArt-Detector)，MIT，commit `d5ed602…` | 原样保存。它用 SDXL 示例模型和 `PixelArt*` 自定义节点做调色板/抖动/像素检测，本次未安装这些节点，未执行。 |
| [dpt_pixelart_upscale.json](workflows/upstream/dpt_pixelart_upscale.json) | [dpt/StableDiffusionWorkflows](https://github.com/dpt/StableDiffusionWorkflows) 的 `pixelart.json`，commit `895ad7a…` | 原样保存。它是 SD1.5 ControlNet tile 像素风放大/重绘流程，需要 `photon_v1`、`control_v11f1e_sd15_tile_fp16` 和输入图；本次未下载这些依赖，未执行。仓库抓取时未见明确 license，用前请核实。 |
| [civitai_image_to_pixel_style_v1.json](workflows/upstream/civitai_image_to_pixel_style_v1.json) | [nouvo_ai《Image to Pixel Style》v1.0](https://civitai.com/models/843786?modelVersionId=943980)，Civitai workflow | 从 `external_Pixelate.zip` 解出的原始 JSON。依赖 WD14Tagger、rgthree、IPAdapter、ImageResize+ 等多个自定义节点；只保存 JSON，没装节点、没取外部备注缩略图、未执行。 |

另外把 [grymmjack/pixelmon](https://github.com/grymmjack/pixelmon)（MIT，commit `b70cd57…`）的源码快照下载到 `D:\AI\_downloads\upstream\grymmjack__pixelmon` 作调研：它的清单/palette 思路很有参考价值，但它是用代码即时拼 SDXL 图，不是一份静态 ComfyUI JSON，且 SDXL 核心约 7.9 GB，本次没下载/运行它的模型。三份上游文件的 zip 原件和提交哈希在 `D:\AI\_downloads\upstream`。

## 环境与复跑

```text
OS           Windows 11 (10.0.26300)
CPU          AMD Ryzen 7 H 255, 8 cores / 16 logical processors
GPU          AMD Radeon 780M integrated graphics (本次完全未用)
RAM          27,714,904,064 bytes (~25.8 GiB)
ComfyUI      0.49.0, source zip SHA-256 3829385c…58ccad
Frontend     1.61.21
Python       3.12.14 (venv)
PyTorch      2.16.0+cpu
安装位置     D:\AI\ComfyUI
运行中地址   http://127.0.0.1:8188
```

本机没有 NVIDIA GPU；这次有意只验证了 **CPU 路径**，没有验证 DirectML / ROCm / ZLUDA。典型 512×512、20 步的一张约 3 分钟，512×768 的 05 含排队约 6.5 分钟。CPU 推理时约 8 个物理核全忙。因此它适合低频试验，不适合当作实时或批量生产管线。

本次会话已经启动了服务，直接跑脚本即可。如果服务停了，先在仓库根目录开一个终端：

```powershell
.\tools\comfyui-pixel-art\scripts\start_comfy.ps1
```

再开另一个终端（使用 ComfyUI 的 venv Python；只跑 API 脚本时标准库就够）：

```powershell
$py = 'D:\AI\ComfyUI\.venv\Scripts\python.exe'
& $py tools\comfyui-pixel-art\scripts\run_comfy.py --only 06-lantern-palace --force
& $py tools\comfyui-pixel-art\scripts\finalize.py
& $py tools\comfyui-pixel-art\scripts\make_contact_sheet.py
```

- [jobs.json](jobs.json)：六张的完整提示词、负向提示词、模型/LoRA、尺寸、种子、步数等。内部 run id（如 `01-red-cliffs`）记录的是提示意图；成品标题是看过图后在 [selection.json](selection.json) 里按实际内容定的。
- [scripts/workflow_builder.py](scripts/workflow_builder.py)：同时生成 API 和 UI 图；`run_comfy.py --dry-run` 可只重建 JSON。
- [scripts/run_comfy.py](scripts/run_comfy.py)：提交、排队轮询、收文件并写 [records](records/)。
- [scripts/finalize.py](scripts/finalize.py)：校验像素格、PNG 内嵌工作流、权重大小；拷入 `final/` 并生成 manifest。
- [scripts/make_contact_sheet.py](scripts/make_contact_sheet.py)：拼总览图。它是排版脚本，不是图像生成模型。
- [manifest.json](manifest.json)：六张成品各自的完整配方、文件哈希、耗时、逻辑像素、颜色数、对应记录路径。
- [environment-lock.txt](environment-lock.txt)：本次 venv 的包版本锁。

## 验证与边界

- 六张成品的 PNG `prompt` 与对应 `.api.json` 完全一致；`workflow` 的节点、连线、节点 ID 与 `.ui.json` 一致。
- 六张成品的逻辑像素网格逐块检查：非均匀块为 0。全量模型原始图和 crisp 图都在 `outputs`，方便对比后处理是否值得。
- 五个权重都检查了实际字节数并对本地文件算了 SHA-256；两枚 SD1.5 LoRA 的 safetensors 头和元数据也读通了。Pixel Art XL 的 SDXL 路线是唯一没跑过的组合。
- 本次没有装任何第三方 ComfyUI 节点，因此“上游三份 JSON 原样可运行”不在已验证范围内；已验证的是 `workflows/local` 的六套简化核心节点配方。
- 结果没有嵌入 `game/`，没有改 `tools/hongtu-art/` 的程序化像素资产管线。上表只是试片评估，是否采用、哪张作为参考、要不要继续做角色/地图专项，需要你定。
- ComfyUI 的 `models` 目录里另有占位文件和本次新增权重；本目录曾在本次运行期间出现并行产生的 `terrain-*` 记录/图片，它们不属于 01–06 试片，也没有写进这份 manifest 或交付压缩包。
