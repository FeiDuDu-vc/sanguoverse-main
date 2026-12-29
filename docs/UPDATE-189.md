# 1.89.0 · 未读评论角标 / 图鉴与战报不被打断 / 破隙可选自己 / 只读牌组 / 汐潮虚影1血

## 1. 收到评论：红色未读数量角标
- 只统计**别人新发来的**评论（沿用 `incomingChatMessages` 过滤自己/旧消息）；同一状态重复推送不会重复计数。
- 对局中如果当前没有正在看评论（切在战报、收起侧栏、打开图鉴等弹窗、手机侧栏未开），收到消息会在 `gameUI.unreadChat` 累加（最多 999，显示 `99+`）。
  - 「评论」侧栏 tab 右上角显示红底白字数量角标；顶栏 💬 按钮也有同一角标，侧栏收起时仍能看到。
  - 点击「评论」tab / 顶栏 💬 进入评论即清零；在评论栏内收到消息不算未读。
- 房间大厅的「自由评论」标题右上角也有红色未读数量（离开房间页期间收到房间评论时累计）；点击输入框（focusin）清除，离开/更换房间重置 `roomUnread`。
- CSS：`.chat-unread-badge` 绝对定位在按钮右上角，红底白字药丸计数；新增 `roomUnread` 状态与 `freshGameUI().unreadChat`。

## 2. 敌人出牌后仍能看图鉴，不再跳回顶部/首页
- 病因：游戏状态每次到达都会重建 modal DOM，`.battle-gallery-body` 的 `scrollTop` 被重置回 0；`S.view` / `S.modal` 本身在实测中仍保持 game/battleGallery。
- 修复：`renderModals` 在重建 modal-root 前用 `captureModalScrollMemo` 记录带 `data-preserve-scroll` 的滚动位置，重建后用 `restoreModalScrollMemo` 恢复；战斗图鉴正文加上 `data-preserve-scroll="battle-gallery-body"`。
- 切换图鉴页签/文明/类型时主动清掉 memo 并从顶部开始；点开卡牌/武将详情再返回图鉴时保留原滚动位置（memo 跨 modal 类型保留）；关闭再点顶栏 📖 打开从顶部开始。
- 模拟敌方状态 `onServerState` 更新实测：图鉴仍为 `battleGallery`、view=game，滚动 600px 更新后仍为 600px。

## 3. 战报不被玩家出牌影响
- 病因：每次 `render` 后 `afterRender` 的 `scrollGameLogToBottom()` 无条件把战报 `.side-body` 滚到底部；玩家出牌导致状态更新时，正在回看上方战报会跳走。
- 修复：`render` / `renderApp` 在重建前用 `captureGameLogScrollSnapshot()` 记录战报外层 `.side-body` 与 `#log-list` 的滚动位置/是否贴底；`afterRender` 照常贴底后，如果旧位置不在底部，用 `restoreGameLogScrollSnapshot()` 恢复旧位置。
- 原本就在底部时继续跟随最新战报；只有可见的战报（桌面或手机侧栏已打开，且 sideTab=log）参与快照；切换游戏/离开对局/隐藏侧栏不串位置。
- 浏览器把战报列表扩到可滚动后实测：滚到 40px，再收到一次状态更新，仍停 40px（没有跳到底部）。

## 4. 破隙可以选择自己
- **机制原本已支持**：`alliesOf(p)` 在常规模式包含自己，`getPlayActions` 的 `targets.valid` 含自己（已补回归断言，并实测选自己后进入 `poxiCard` 选牌、刻痕翻倍）。
- 本次按要求补明确文案：`破隙` 技能说明改为「选择一名同阵营角色的一张手牌**（可以选自己）**」，规则速览「刻旅人」段与引擎 action hint 同步。

## 5. 对局内只读查看自己的牌组
- 顶栏 📖 图鉴按钮旁新增 🃏 按钮（`data-act="open-game-deck"`，title「查看本局自己的牌组（只读）」）；任意对局模式可用。
- 新增 `gameDeckForViewer()` + `modalGameDeckHtml()` + modal type `gameDeck`：
  - 当前选了自定义/保存牌组时按 `me.deckId` → `deckById(...).cards` 读取；没选时按当前文明标准牌组 `C.decks[civ]`；教程用 `C.tutorialDecks[civ]`（与引擎 `buildDeck(civ, isTutorial)` 一致）。
  - 展示牌组名、张数、种类数、每张牌的小卡图、牌名/类型与数量；标题「只读牌组预览」，标明「只读 · 对局中不能修改牌组」。
  - 弹窗只有关闭按钮，不含加/减/保存/删除/推荐等任何牌组编辑控件；`.game-deck-grid` 同样带 `data-preserve-scroll`，敌方状态更新不掉滚动位置。
- CSS：`.game-deck-modal`/`.game-deck-meta`/`.game-deck-grid`/`.game-deck-row` 等；实测当前巡刻者标准牌组 18 种/35 张，18 行卡片，编辑控件 0 个。

## 6. 汐潮虚影血量 2 → 1
- `lib/catalog.js`：`SUMMONS.tidewraith.hp/maxHp` 1；`chaoxuying.hp` 1；`xihe.desc`、`chaoxuying.desc`、`RULES` 汐核段、`RULES` 汐渊人物段的 2 血/2 点体力全部改 1 血/1 点体力（退潮仍召唤 2 只）。
- `lib/engine.js`：`case 'xihe'` 召唤 hp `2 → 1`（涨潮1只1血、退潮2只1血；嘲讽、每只回合结束各选距离1敌人打1点、召唤上限3不变）。
- UI：玩家面板 `.sz-note` 的「涨潮 1 个 1 体力虚影 / 退潮 2 个 1 体力虚影」，规则速查的「涨潮1个1血/退潮2个1血」同步。
- 相关测试 `update-181`、`update-182`、`update-183`、`engine.test.js` 的旧 2 血断言全部按 1 血更新。

## 验证
- 新增 `game/test/update-189.test.js`（36 个测试文件）：1血模板/图鉴/汐核实战、破隙自选合法/刻痕翻倍、只读弹窗控件限制、未读与滚动保持的源码断言。
- 全量 **36 个测试文件通过**；`/api/catalog` 版本 1.89.0。
- Headless Edge（1440×1000）实测：评论角标 1 → 点评论 tab 清零并显示收到消息；图鉴滚动 600px 状态更新后仍 600px；战报滚到 40px 状态更新后仍 40px；对局只读牌组弹窗 18 行、无编辑控件、无 JS exception。
- 截图：`docs/update-189-unread.png`、`docs/update-189-deck.png`。
