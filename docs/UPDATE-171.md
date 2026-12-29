# 1.71.0 · 汐渊卡牌插画补齐最后 2 张

用户补充两张图：第1张是巨口海兽与发光鲸晶卡牌（对应用户写的“鲸鱼回响”，游戏内标准卡名为 **鲸歌回响**）；第2张是海底光束下的双生潮灵与小人影，对应 **汐潮虚影**。

| 顺序 | 用户名称 | 游戏内标准卡名 / ID | 新插画内容 |
|---|---|---|---|
| 1 | 鲸鱼回响 | 鲸歌回响 `jinggehuiqi`（资源牌） | 漩涡光环前的巨口海兽与发光鲸晶卡牌 |
| 2 | 汐潮虚影 | 汐潮虚影 `chaoxuying`（召唤物） | 海底光束下降临的双生潮灵与仰望的小小人影 |

![新汐渊卡牌插画](screenshots/tide-art-1.71.jpg)

## 具体改动
- 旧资产备份到 `ops/backups/before-1.71-art/card-face/`、`.../cards/` 与 `mapping.json`。
- **卡框插画位** `game/public/assets/card-face/<id>.jpg`：用 `ImageOps.fit(...,(720,550),LANCZOS)` 等比例缩放并居中适配到插画槽（约1.30864:1），不拉伸，输出 **720×550**。
- **完整卡图** `game/public/assets/cards/<id>.png`：用真实 `.tcard.pixcard.tide` 卡框 DOM + `tcardFaceInnerHtml(c)`，300×420 CSS 卡宽 ×3 设备缩放（**900×1260 像素**）重新渲染，牌名/类型/描述正确。`chaoxuying` 同时是场上召唤物的 `c.img` 来源（`cards/chaoxuying.png`），所以图鉴、卡框、召唤物图与出牌飞行卡都会使用新插画。
- 加上1.70的20张，汐渊卡牌插画本次共更新 **22张**（不含其他文明）。
- 未改卡牌名称、数值或规则。“鲸鱼回响”按现有标准卡名“鲸歌回响”处理。
- 版本升至 **1.71.0**，index/style 缓存参数同步，package.test 追加 update-171。

## 验证
- `game/test/update-171.test.js` 1组：两个ID映射正确；JPEG SOF均为720×550、PNG头均为900×1260；新文件SHA-256不同于备份。
- headless Edge 实际卡框渲染目视通过：`docs/screenshots/tide-cards-1.71.jpg`，标题/资源牌与召唤物描述正确、新图填满插画位。
- 全量既有测试与之通过；catalog API = 1.71.0；两个face + 两个full png HTTP 200。
