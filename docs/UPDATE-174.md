# 1.74.0 · 通用两张牌的新插画

用户上传两张通用牌图片（未附文字名）：按旧卡面题材与画面内容识别，依次为 **别想要了**、**万物不侵**。

| 顺序 | 卡牌 / ID | 新插画内容 |
|---|---|---|
| 1 | 别想要了 `chuniwuqi`（通用·计谋） | 黑甲骑士挥剑，蓝色能量从左侧被剥离吸走 |
| 2 | 万物不侵 `wanwubuqin`（通用·响应） | 水墨符环与朱红法印，一笔破开万法 |

![通用牌新插画](screenshots/universal-art-1.74.jpg)

## 具体改动
- 按用户前一轮“图片充满整张图片”的要求，两张新图同样以 `ImageOps.fit(...,(720,550),LANCZOS,centering=(0.5,0.5))` **等比例满幅铺满**卡框插画位（cover，不拉伸，无上下留边），输出 `game/public/assets/card-face/chuniwuqi.jpg`、`wanwubuqin.jpg`。
- 用真实 `.tcard.pixcard.universal` 卡框 DOM（`tcardFaceInnerHtml(c)`）在300×420 CSS×3渲染，完整卡图 `game/public/assets/cards/chuniwuqi.png`、`wanwubuqin.png` 更新为900×1260，牌名、类型（通用·计谋 / 通用·响应）和当前规则描述保留正确；出牌飞卡动画也同步换图。
- 旧图备份在 `ops/backups/before-1.74-art/card-face/`、`.../cards/` 与 mapping.json。
- 未改动两张牌的名称、数值、效果或规则。
- version 1.74.0；index/style query更新；package.test追加update-174。

## 验证
- `game/test/update-174.test.js`：识别顺序为通用目录的 `chuniwuqi → wanwubuqin`；两卡face 720×550、完整卡图900×1260；新文件SHA-256与备份不同。
- Headless Edge真实卡框渲染目视：`docs/screenshots/universal-cards-1.74.jpg`，标题/类型/描述正确，新插画填满卡框。
- 全量测试通过，catalog API=1.74.0。
