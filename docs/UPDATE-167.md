# 1.67.0 · 14 张工业卡牌插画替换

用户提供 14 张工业题材像素画，要求识别内容、替换原插画、等比例调整并放置到卡牌框的插画位置。识别与替换如下：

| 用户图 | 识别场景 | 替换卡牌 |
|---|---|---|
| 1 | 火车站台、蒸汽机车与提行李的工人 | `tielutongche` 铁路通车 |
| 2 | 铁匠在铁砧上锻打，火星四溅 | `dundazuoye` 锻打作业 |
| 3 | 蓝制服工人举拳示威，背景是举牌人群 | `bagongtinggong` 罢工停工 |
| 4 | 两名工人拉开巨大的帆布/油布 | `fanbudangban` 帆布挡板 |
| 5 | 带大压力表、管道与多个工人的蒸汽调节机 | `zhengqitiaosu` 蒸汽调律 |
| 6 | 戴白色安全帽的机械师拿扳手检修齿轮机器 | `jixiejianxiu` 机械检修 |
| 7 | 矿洞里提灯、挥镐、推煤车的矿工 | `meikuangkaicai` 煤矿开采 |
| 8 | 工人旋转锅炉红色阀门，白色蒸汽喷出 | `gaoyaxiefang` 高压泄放 |
| 9 | 高耸烟囱浓烟滚滚的工厂区与前景工人 | `gongchangmaoyan` 工厂冒烟 |
| 10 | 街角男子们读着报纸，墙上股票曲线红跌 | `jingjijieji` 经济危机 |
| 11 | 厂房中的巨大红色锅炉、压力表与炉火 | `guolu` 锅炉 |
| 12 | 工业铁路上的满筐运煤车厢与工人 | `yunmeichexiang` 运煤车厢 |
| 13 | 浓烟工业城前的人群背影与红色齿轮旗 | `meiyanbiri` 煤烟蔽日 |
| 14 | 巨大厂房里机械臂围绕熔炉组成的自动流水线 | `liushuixian` 流水线 |

![新工业卡牌插画](screenshots/ind-art-1.67.jpg)

## 具体改动
- 原图保留在用户附件目录；原卡牌资产先备份至 `ops/backups/before-1.67-art/card-face/` 与 `ops/backups/before-1.67-art/cards/`（14 张各一套 + mapping.json）。
- **卡框插画位置**：游戏内主卡框 `tcardFaceInnerHtml(c)` 的 `.pc-art img` 从 `/assets/card-face/${c.faceId || c.id}.jpg` 读取。实测 `.pc-art` 插画槽宽高比约 **1.30864:1**（300px 卡宽时插画槽 286×218.55）。
  - 14 张新图原图均约 4:3 横图；用 `Pillow ImageOps.fit(..., (720,550), LANCZOS, centering=(0.5,0.5))` **等比例缩放后居中裁掉极窄边缘**，输出统一 **720×550** 的 `game/public/assets/card-face/<id>.jpg`；保持原比例不拉伸、不裁人物/主体，CSS 的 `object-fit:cover` 适配槽位时不再缩放变形。
- **完整卡图 PNG 同步换新**：`cards/<id>.png` 也会在外层出牌飞卡动画 `.fx-card-pop` 中显示，因此用真实卡框 DOM（`tcardFaceInnerHtml(c)`，`.tcard.pixcard.ind`）在 300×420 CSS 尺寸下以 3x DPR 截图重制，保存为 **900×1260**、带牌名/类型/新说明文字的完整卡图（14 张全部替换）。本机字体 `LanaPixel` 加载完成后渲染；截图检查无 JS 错误。
- 未改卡名、数值、描述、技能或卡框尺寸。未在本次14张清单中的工业卡（麦粥补给、大雾封锁、轨道突进、放汽门、蒸汽锻锤、铸铁板甲、流水作业等）与召唤物图保持原样。
- version升至 **1.67.0**（catalog/index/style query）；README 更新。

## 验证
- `game/test/update-167.test.js` 1组：验证14张 card-face 的JPEG SOF为720×550、14张 cards PNG头为900×1260，且新文件SHA-256不同于备份旧图；mapping.json记录14项（并断言三个识别结果样本）。原全量测试不受影响。
- 用 headless Edge 真正加载新卡框渲染14张卡并生成 `ind-cards-1.67.jpg` 联系表目视复查：标题/类型/说明文字完整，插画位于卡框图像槽，比例正确無拉伸；插画联系表见 `ind-art-1.67.jpg`。
