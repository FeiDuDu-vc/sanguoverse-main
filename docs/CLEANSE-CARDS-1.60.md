# 1.60.0 · 五张新计谋牌（解控五卡）

> 1.61.0 更新：五张牌 maxCopies 已从 1 → 2（每套卡组最多带 2 张）；其余规则描述不变。

![五张新卡卡图](screenshots/cleanse-cards-1.60.jpg)

依据用户提供的五张卡面图和三张卡牌设计详情（古中国/古埃及/第一次工业革命/汐渊/时墟 各 1 张）加入。五张均 `kind:'trick'`, `timing:'instant'`, `count:0`, `deckable:true`, `maxCopies:2`：进入各自文明卡组页的可选牌池，每个卡组最多带 2 张，不影响 35 张默认卡组与既有默认牌组校验。

| 文明 | 卡牌 | 费用 | 可用条件 | 效果 |
|---|---|---|---|---|
| 古华夏 | 清心令 `qingxinling` | 1 机括 | 自己判定区有延时计谋 | 弃掉其中 1 张延时计谋，该牌不结算 |
| 古埃及 | 净罪香 `jingzuixiang` | 1 祭祀值 | 任意角色有 1 个负面状态 | 选择一名角色，移除其 1 个负面状态；可自己、队友或敌人 |
| 工业 | 放汽门 `fangqimen` | 1 蒸汽 | 自己受到封锁 | 取消该封锁，弃掉来源牌；可在封锁生效前响应 |
| 汐渊 | 退潮清沙 `tuichaoqingsha` | 1 汐痕（`tideMarks`） | 自己判定区或身上有负面状态 | 移除 1 个；若来自延时牌，一并弃掉该牌 |
| 巡刻者（时墟） | 回刻 `huike` | 弃 1 张带刻痕手牌 | 自己有技能被封 / 某类牌被禁 / 出牌阶段被限 | 取消其中 1 个封印效果，弃掉来源牌 |

## 实现要点
- 新增统一负面状态枚举 `bodyNegativeOptions / delayedNegativeOptions / selfNegativeOptions / blockOptions / sealOptions / removeNegativeOption`；只移除选中的 1 项，不改变旧 `净祀 removeNegatives` 的“全部移除”。
- **清心令**：`getPlayActions` 检查 `p.resource >= 1 && p.delayed.length > 0`。效果优先排序有害延时，弃掉原持有者弃牌堆一张 `resolved:true` 的牌且不进入判定结算；消耗 1 点 `resource`（古华夏资源即机括）。
- **净罪香**：候选目标为 `alivePlayers` 中有 `bodyNegativeOptions` 的角色；消耗 1 祭祀值，可选负面状态（优先/枚举 harmful buff、不能攻击、摸牌罚、跳过出牌、限牌、资源封锁、禁恢复等）；AI `pickTarget` 只为队友/自己选目标，不会用敌人替 cleanse。
- **放汽门**：
  - 常规：`blockOptions(p)` 含 `skipPlayPhase` / `playLimitNext` / `playLimitRemaining` / `resourceLock` / harmful `noSummon` / `noGainResource`；支付蒸汽后移除选中 1 项。
  - **生效前响应** `maybePreemptWithFangqimen(p, sourceLabel, sourceCardId)`：在大雾封锁判定红后设置 skipPlayPhase 之前、沙幕封陵/煤烟蔽日给敌人 addBuff 之前、静滞牢笼设 playLimitNext 之前询问持有者是否用 1 蒸汽打出。打出后同样走 `maybeWanwubuqin` 可被万物不侵抵消；若被抵消封锁继续。`shamu` 的 `noSummon/noGainResource` 同一次被取消；sourceCard 元数据写入 buff。
  - 在限额用尽时 `huike/fangqimen/tuichaoqingsha` 允许作为“解掉限制本身”的牌通过 action 资格。
- **退潮清沙**：费用是 `p.tideMarks`（沧岩【固礁】受伤获得），因此主要给沧岩使用；可移除全部 `selfNegativeOptions`，若是 `delayed:` token 则从 p.delayed 移除并由 owner discard `resolved` 牌。
- **回刻**：加入 `preSelectPlayCard` 的弃费流程 `huikeCost`（AI 排序低刻痕优先），必须先弃 1 张其他带刻痕手牌才能进入 `useCardInstance`；`sealOptions` 覆盖诸神沉眠 buff、资源封锁、禁恢复、禁攻击、限牌、全局技能/计谋封锁；`huike` 在 `trickLocked` 时仍可打出。
- **诸神沉眠改按角色判断**：`hasSkill`/`trickLocked`/`zhushenSleepActive(p)` 支持传玩家，使用该玩家自己的 `zhushenSleep` buff；这样回刻只移除自己的封印而不解全场。`getPlayActions`、`resolveAttack` 防反判断同步传具体玩家。无参调用仍保留旧“任一角色有封印”的兼容语义。
- **AI**：`scorePlayAction` 为五张新牌加估值（清心令看有害延时，净罪香看队友负面，放汽门/回刻高优先，退潮清沙中等）；`pickTarget` 为净罪香新增只选自己/队友逻辑。新 `choiceType` 的 AI 选择走现有默认首选逻辑（清心令选项有害优先、回刻/放汽门按枚举顺序）。
- **卡图**：用户提供的 5 张竖卡画稿写入 `game/public/assets/cards/{id}.png`（900x1200，保持原图全貌、深色留边）与 `game/public/assets/card-face/{id}.jpg`（512x512 中央裁切，供游戏内像素卡框 `pc-art` 使用）。

## 设计详情（来自用户截图，供平衡/后续调整）
### 清心令
- 结算时机：判定翻牌之前；类型：计谋牌·即时；数量1。
- 联动：卧龙【观星】可先看延时牌再决定留清心令；卧龙【借势】能让计谋结算两次，但清心令本身不应被借势放大（当前 engine 未为该五卡增加额外可重复标记）；朱棣【合围】在解掉“跳过出牌阶段”后生效。
- 反制：可被万物不侵类效果抵消；敌方也可先弃掉手牌。平衡：一次只解一张；机括另有他用。

### 净罪香
- 即时；可自己/队友的任意有负面状态角色；一次只移除 1 个。旧技能托特【净祀】为“解全部”，本牌是“解 1 个但可帮队友”，不叠成永动；托特【录灵】需要小兵在场，被禁召唤时本牌救场；拉美西斯【圣仪】用资源牌时回祭祀值。
- 反制：万物不侵类；平衡：祭祀值共用召唤资源，解控会推迟召唤。

### 放汽门
- 封锁生效前；自身；取消 1 个封锁并弃来源牌。联动：瓦特【调速器】上限4可同时连招+解控；瓦特【重制】可收回用掉计谋牌重复使用（仍每回合1次）；斯蒂芬森【蒸汽冲锋】被锁时靠放汽门保险。不处理伤害/判定/距离。

### 退潮清沙
- 即时；自身；判定区或身上 1 个负面；若是延时牌则一并弃掉来源牌。联动：沧岩【固礁】受伤攒汐痕，【沉驻】拿汐痕回血，解控=放弃回血；澜汐【驭潮】退潮时别人算其距离+1，解掉减益后更稳。反制：万物不侵类；多段负面逼汐痕不够。

### 回刻
- 负面生效前；自身；弃 1 张带刻痕的手牌；取消 1 个技能被封/牌类被禁/出牌阶段被限的负面并弃来源牌。联动：莉诺【抚痕】同阵营得刻痕时摸牌可部分补回；莉诺【归润】用刻痕换护盾，用来解控等于放弃护盾；艾诺尔【定刻】切换封时/流时改全场节奏，回刻保出牌权。平衡：时墟没有资源池，成本是已投资刻痕的牌，五家中最高；可被万物不侵类抵消。

## 测试与验证
- 新增 `game/test/cleanse-160.test.js` 8组：清心令（多延时只弃负面、原持有者弃牌、机括-1）、净罪香（目标只移除1项、其他负面仍在、祭祀-1）、放汽门（常规移除 noSummon；沙幕封陵生效前取消；静滞牢笼生效前取消；大雾封锁判定红后取消；蒸汽-1）、退潮清沙（汐痕-1、移除延时来源）、回刻（必须弃带刻痕手牌、只解自己诸神沉眠并恢复计谋资格、其他玩家仍封印）、AI净罪香会给2v2队友。
- 更新 `engine.test.js` 数据计数/可选牌动作为 107 张卡、30 张可选；新五张在出牌动作测试中准备对应费用/负态/判定位、回刻准备带刻痕代价牌。
- 全量：engine 79、world 16、tide-battle 20、tide-courts 15组、tide-inventory 17、tide-integration 4、ai-expert 2、bugfix-159 8、cleanse-160 8 组全部通过。catalog/API = 1.60.0。
