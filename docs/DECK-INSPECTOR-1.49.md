# 1.49.0 · 查看卡组：长按/悬停卡牌 → 右侧详解 + 下方特殊机制 TIPS

## 交互

`卡组收藏`（`viewDecks`）的 `.deck-card-grid` 内，鼠标悬停牌组条目（240ms）或触屏长按卡面（260ms）仍由原来的
卡牌预览入口触发，但不再只是“把牌面放大到屏幕中央”：

- 大卡面在左。
- **右侧 `.chp-info`** 显示该牌的：
  - 牌类型 kicker（如 古华夏 · 基础 · 攻击）
  - 牌名
  - 动态小标题：攻击牌是 **「攻击详解」**，防御牌是「防御详解」，恢复牌是「恢复详解」，其余为 **「技能 / 效果详解」**
  - 完整 `c.desc`（不是缩略）、风味文本、默认卡组张数 chip、文明资源 chip。
- **下方 `.chp-mechanic-tips` 横跨整张预览**：标题「✦ 特殊机制 TIPS」，列出该牌相关的 1–4 条说明（如 `机括`、`刻痕新规`、`攻击限制`、`封时 / 流时`、`响应`、`祭祀值`、`蒸汽`、`潮汐`、`护盾`、`判定` 等）。
- 触屏版本沿用 `.chp-backdrop`，轻触空白关闭；鼠标移出/滚动关闭；其他战斗内/图鉴悬停预览不传 `deckDetail`，渲染路径保持原样。
- `deck-hover-tip` 更新为「鼠标悬停任意牌组条目，或触屏长按卡面：卡牌右侧展开攻击 / 技能详解，下方列出特殊机制 TIPS。」

## 实现

`game/public/js/app.js`:
- 新 `cardMechanicTips(cardId)`：根据文明与卡面关键词生成最多4条与当前牌相关的提示（每类去重），例如：
  - 巡刻者 → 最新刻痕新规（上限3、满3打出后额外1点伤害、刻痕保留）；
  - 攻击牌 → 每回合1张攻击牌、机关连弩/蒸汽锻锤额外一张、距离不足不可选；
  - 古华夏/古埃及/工业/汐渊 → 各自资源机制；含木乃伊、护盾、护甲、判定、抵消/响应等关键词 → 对应 tips。
- `cardHoverPreviewHtml(cardId,touch,opts)` 第三参数 `{deckDetail:true}` 时追加 `.chp-mechanic-tips`；
  `showCardHoverPreview` 只在 `deckCenter`（`.deck-card-grid` 内）传 `deckDetail:true`，并把信息区标题替换为牌类型对应的小标题。
- 新 CSS 仅作用 `.card-hover-preview.deck-center`：改 grid 两列 + bottom row `decktips`，使卡右信息区从原来的 `display:none` 显示出来；桌面 300px/440px 双列，760px 以下改为 39%/1fr，tips 列表单列，小标题/正文缩小但仍保留。
- 未改卡牌牌面、卡组规则、点击 +/-、存档或战斗逻辑。

## 验证（headless Edge，1.49.0 新游客，?v=1.49.0）

- 打开卡组收藏，古华夏池 22 个行；破阵槊 `.deck-card-row[data-card-id="pozhensuo"] .tcard-wrap` 悬停 240ms：
  出现 `#card-hover-preview.card-hover-preview.deck-center.visible`。
  `.chp-info` 计算 display:flex，位置 x644 起在卡面 right=622 右侧；`.chp-mechanic-tips` 的 top=624.8，
  在卡面/说明区下面（belowRow=true）；整体 withinViewport=true。
  小标题 = 「攻击详解」，牌名 / 完整 desc；tips = [「机括」…,「攻击限制」…]；TIPS 标题正常。
- 390×844 触屏模拟：对同一卡面派发 `touchstart`，260ms 后出现 `.card-hover-preview.touch.deck-center.visible` 与 `.chp-backdrop`；
  卡面 x14–155、右栏 x167–376、tips x14–376 / y221.6–344.8，卡片在右说明在右、tips 下方，preview 0–390×0–844 全部在屏内；
  label display:flex、name 24px、desc 12px；轻触 backdrop 后 preview 与 backdrop 均消失。桌面 & 390 截图保存 `docs/art/deck-149-detail-desktop.png`、`deck-149-detail-mobile.png`。
- `node --check app.js` 通过；79项引擎测试回归全过；浏览器 console/runtime error 0。

## 注意

- 这里“长按”沿用现有 deck 预览的触摸时长（260ms）；桌面鼠标是悬停240ms触发。若想桌面也需按住鼠标不放才出现可改 `onCardHoverIn` 的 deck 分支为 pointer hold，当前未改原操作习惯。
- 页面内的“卡组收藏”基础页面在390宽仍有既有的横向溢出（预览打开前 document.scrollWidth=464；本次预览自身 0–390 无溢出）；不在本轮改动范围。
