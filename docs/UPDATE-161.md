# 1.61.0 · 圣驼坐骑 + 主公局 AI 补位 + 卡牌详情触发修订

> 1.62.0 修正：启动/服务器虽允许主公局补 AI，但客户端 room-fill-ai 处理仍有旧 2v2-only toast；该拦截已在 1.62 修复，且主公局补 AI 条件为超过 2 席。详见 docs/UPDATE-162.md。

![圣驼坐骑](screenshots/shengtuo-1.61.jpg)

## 1. 删除账号重置文本
- 登录页删除 `<div class="auth-notice">账号系统已重置：旧账号和旧密码不再保留…</div>` 整行；注册送金币提示与正常登录/注册表单保留。

## 2. 主公身份局可补 AI
- `/api/rooms/fill-ai` 允许 `room.mode === '2v2' || room.mode === 'lord'`（仅房主、等待阶段）；1v1 仍不允许。主公局无 seat 时按空位顺序补（无队伍概念），2v2 仍优先同队队友。
- `/api/rooms/start` 允许主公局带 AI：空位按 `!userId && !isAI`；`aiCount>0` 时至少 1 名真人房主，`aiCount=0` 仍至少 2 真人。1v1 仍不能带 AI。身份配比/人数、AI 自动选将、`assignLordRoles` 随机暗身份沿用原逻辑。
- 补位 AI 沿用 1.59 陪练标记 `filledAI:true`（专家战术；对真人全局最多 2 点 HP 伤害且不致命）。`startRoomGame` 顶层 difficulty 对 2v2/ lord 启用 AI 时取 expert；AI 逐座 `aiDifficulty||'expert'`。
- 房间 UI：`aiFillMode = mode 2v2|lord`。主公局空位显示「等待真人 / 可补 AI」、每座「🤖 补 AI 到此位」、房主按钮「补 1 个陪练 AI」；有AI且满足条件可 `start`。大厅文案/模式下拉/提示从“1v1与身份局只匹配真人”改为“1v1 只匹配真人；2v2 与主公身份局可补陪练 AI”。房主增减身份配比仍可用，缩减座位时超出的 AI 座位会被 slice 掉。
- 隔离测试服实测：解锁账号创建5席主公房→连续4次 fill-ai（seat1–4均 expert、名字/英雄已选）→ start 200 draft（身份配比 lord1/loyalist1/rebel2/renegade1）→房主 pick → state.game.mode=lord, players=5, roomStatus=playing；真人/4AI 5席，AI为陪练。

## 3. 图二新设上限：五张解控牌最多 2 张
- qingxinling / jingzuixiang / fangqimen / tuichaoqingsha / huike 的 `maxCopies` 由 1 改为 2；仍在各文明可选牌池。卡组页对退潮清沙显示「计谋 · 即时 · 最多 2 张」（实际 +− 还受总计35张限制，需先腾出卡位）。
- 不改 count(0)/deckable 结构，仍不进默认卡组。

## 4. 卡牌详情只在真正的卡牌 UI 上触发
- 根因：`closestCardWrap(e)` 旧逻辑若指针在 `.deck-card-row[data-card-id]` 的任意非按钮处，也会返回该行内 `.tcard-wrap`，导致悬停标题/类型说明/空白处都会弹详情。
- 现改为只返回 `e.target.closest('.tcard-wrap[data-card-id]')`；`onCardHoverOut` 的 hoverScope 也仅 wrap 自身，不再把整 row 当悬停范围。
- 卡组页的可按查看：点击 `.deck-card-grid .tcard-wrap[data-card-id]`（图三那种小卡牌实体）在 onClick 中调用 `showCardHoverPreview` 显示同一详情并设 cardHoverTarget，移出卡牌即关闭；悬停 240ms 仍可看。点击加/减号、标题、类型、行空白不会触发。
- Headless Edge 实测：`.deck-card-row .dcr-info b` mouseover 400ms 无预览；`.tcard-wrap` mouseover 350ms 与 click 都出现 #card-hover-preview；C.tui 卡组行标签显示「计谋 · 即时 · 最多 2 张」；登录页无可重置文本；无 JS error。

## 5. 新装备：圣驼坐骑（古埃及 · 坐骑）
- catalog：`shengtuo`, 圣驼坐骑, civ eg, kind equip, slot mount, typeLabel「装备 · 坐骑」, count:1, desc:「你使用攻击牌时，可弃置 1 张牌，并额外选择 1 个目标。」；卡图来自用户图四，导入 `assets/cards/shengtuo.png`(900x1200) 与 `assets/card-face/shengtuo.jpg`(512x512)。
- `_useCardInstance` attack 分支在声东击西/三叉戟之后、伤害结算之前：若装备 `slot mount.id==='shengtuo'` 且不是强制攻击/额外追击 ctx，询问 shengtuoUse（use/skip，可拒绝）；选 use 后从手牌+装备 `cardsOfPlayer(user,true)` 选 1 张作为费用（chooseCardFrom，AI 默认首选最少刻痕），`takeOwnCard`后 discardCard + triggerHuixiang；随后重新取 `getAttackTargets` 排除主目标/已追加目标，再问 shengtuoTarget（可 skip）并把目标压入 `extraTargets`；同一张攻击牌会按现有 extraTargets 流程依次 resolveAttack(extra)（ctx.tridentSecond=true 防止递归），额外目标准确结算伤害。
- “可”字保留为可拒绝：没有可选第二目标或有可选目标但无弃牌资源时不会触发询问/不会白弃牌。能弃自己/武器/坐骑（游戏通行的“弃一张牌”），费用后攻击范围若因弃武器变化会重新校验可选目标。
- **默认牌组**：shengtuo count1 使埃及默认 `DECK_IDS.eg`自动包含；为保持默认35张，把 `wangji` count 3→2，并同步 `STARTER_DECKS` 的 pre_eg_ritual（wangji 3→2 + shengtuo 1）。`validateDeckCards`全部通过（装备牌必须每种带1张，因此新坐骑随埃及默认/推荐卡组自动携带）。
- 回归测试覆盖：有圣驼时主目标与额外目标各受1点；无圣驼时不额外攻击；埃及默认/圣仪续航套35张合法。

## 验证
- 新增 `game/test/update-161.test.js` 5组；全量：engine79、world16、tide-battle20、tide-courts15组、tide-inventory17、tide-integration4、ai-expert2、bugfix-159 8、cleanse-160 8、update-161 5 全过。catalog/API=1.61.0。
- 隔离HTTP实测主公局AI补位通过；Headless Edge实测 hover/click 卡牌才出详情与无重置文本通过。
