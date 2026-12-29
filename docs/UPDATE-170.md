# 1.70.0 · 汐渊卡牌插画更新（20 张）+ 巡刻者完整卡图主题修正

用户按顺序上传 20 张深海/潮汐题材像素画，并给出 20 个卡名。按顺序与画面语义核对后替换如下：

| 顺序 | 用户卡名 / 游戏内标准名 | ID | 新插画内容 |
|---|---|---|---|
| 1 | 浪击 | `langji` | 巨浪拍向礁石岸边 |
| 2 | 鳞障（游戏内为“汐障”） | `xizhang` | 青蓝鱼鳞甲壳状巨盾，带尖刺 |
| 3 | 涌息 | `yongxi` | 海底光柱下两个剪影仰望涌动光流 |
| 4 | 暗流 | `anliu` | 幽深水层间一张发光卡牌漂浮 |
| 5 | 潮汛 | `chaoxun` | 海底阳光光柱与地面发光潮纹 |
| 6 | 落汐 | `luoxi` | 夜色海岸潮水退落，留出发光潮纹 |
| 7 | 深渊回响 | `shenyuanhuixiang` | 漩涡中张开巨口的深海怪兽 |
| 8 | 潜潮 | `qianchao` | 海底光线下鲨群潜游与沉锚锁链 |
| 9 | 退潮清沙 | `tuichaoqingsha` | 潮退后发光的海岸与漂浮光球 |
| 10 | 三叉戟破浪（游戏内“三叉戟·破浪”） | `sanchaji` | 三叉戟劈开翻涌的蓝色海浪 |
| 11 | 贝鳞铠 | `beilinkai` | 海底直立的一具鳞甲铠甲 |
| 12 | 帆影舟 | `fanyingzhou` | 月光中破浪的白帆木舟 |
| 13 | 月汐螺 | `yuexiluo` | 海床上的月纹巨螺与环流 |
| 14 | 大潮横江 | `dachaohangjiang` | 三位观潮者面对排天巨浪与飞散卡牌 |
| 15 | 海雾笼罩 | `haiwulongzhao` | 雾气弥漫的海岸边披斗篷的人影 |
| 16 | 渊涡 | `yuanwo` | 海底巨涡卷起破碎卡牌碎片 |
| 17 | 潮汐共鸣 | `chaoxigongming` | 海底发光法阵、光束与持牌众人剪影 |
| 18 | 礁石壁垒 | `jiaoshibaolei` | 巨大贝壳礁石立壁挡在潮水前 |
| 19 | 汐核 | `xihe` | 深蓝水灵手捧发光汐核潮球站在祭坛前 |
| 20 | 月之潮晶 | `yuezhichaijing` | 海底遗迹中央的发光潮晶与同心涟漪 |

![汐渊新卡框插画](screenshots/tide-art-1.70.jpg)

## 具体改动
- 备份原资产至 `ops/backups/before-1.70-art/card-face/`、`.../cards/` 与 `mapping.json`（20套）。
- **卡框插画位置**：`game/public/assets/card-face/<id>.jpg` 全部用 `ImageOps.fit(...,(720,550), LANCZOS)` 等比例缩放后居中裁进卡框插画槽（实测约1.30864:1），不拉伸，统一 **720×550**。
- **完整卡图同步换新**：`game/public/assets/cards/<id>.png` 用真实 `.tcard.pixcard.tide` 卡框 DOM + `tcardFaceInnerHtml(c)`，300×420 CSS 卡宽、3x 设备缩放（**900×1260 像素**）截图重制。标题/类型/描述与游戏规则一致；出牌飞卡用 `card.img` 也一并换新。
- 用户写“鳞障”按汐渊现有防御卡“汐障”（`xizhang`）处理；写“三叉戟破浪”按现有武器“三叉戟·破浪”（`sanchaji`）处理。未改卡名、数值、规则或描述；本次未涉及的“鲸歌回响”“汐潮虚影”保持原样。
- 版本升至 **1.70.0**，index/style query 同步，package.test 追加 update-170。

## 附带修正：1.69 巡刻者完整卡图主题色
1.69 第一次重制巡刻者 `cards/*.png` 时截图脚本误用了工业 `.ind` 主题类，卡框 accent 偏暖。本次发现后用正确的 `.tcard.pixcard.chrono` 主题（蓝紫）重新渲染19张完整卡图并覆盖 `assets/cards/`；`card-face` 插画未变。`docs/screenshots/chrono-cards-1.69.jpg` 已换为修正后预览。1.69 的尺寸/哈希断言仍通过（新图与备份不同）。

## 验证
- `game/test/update-170.test.js` 1组：20个ID按用户顺序核对；JPEG SOF 720×550、PNG头 900×1260；每张新图SHA-256不同于备份。还包含用户旧称→标准卡名的映射记录。
- headless Edge 渲染检查：`docs/screenshots/tide-cards-1.70.jpg` 20张卡标题/类型/描述正确，新插画位于 `.pc-art` 槽内、无拉伸；无 JS 错误。
- 全量既有测试 + update-170 通过；catalog API 返回 **1.70.0**；20张 face + 20张 full png 静态资源 HTTP 200。
