# 1.82.0 · 沧岩4血 / 汐痕任意掉血与濒死沉驻 / 献祭冥击修复 / 去除AI响应1.9秒延迟

> 注：1.88.0 起，【沉驻】的“濒死时消耗1枚汐痕回复1点体力”改为**每回合限一次**；下文的“可连续使用”已被1.88更新，详见 docs/UPDATE-188.md。

## 1. 沧岩与汐潮虚影数值
- 沧岩 `hp: 4`（1.81 的 3 血回调到 4 血），`maxHp` 同步；测试和 README 当前说明更新。
- 汐潮虚影统一为 **2 血**：涨潮召唤 1 个 2 血；退潮“深海”改为召唤 **2 个 2 血**（1.81 仅把涨潮改为2血、退潮仍是1血，截图里的“体力 1/1”即退潮变体，本次修正）。`SUMMONS.tidewraith.hp/maxHp=2`，单位图鉴/【汐核】文案/规则速查/汐潮召唤位说明/README 全同步。
- `summonTideWraith` 的 `hp` 现在恒为 2；退潮只改变数量（2个），不改变血量。

## 2. 汐痕（固礁）：任意掉血累计、上限 2 枚、濒死可消耗
- 上限沿用 `TIDE_MARK_CAP=2`，任何获得路径仍由 `addTideMarks` 夹到 2。
- “任意掉血”修复：此前只有 `dealDamage` 的 hpLoss 分支调用 `addTideMarks`，`loseHp`（血食祭祀、来世献祭、督军、荧惑守心、高压泄放、亡者之秤等主动失去体力/代价）不累积。现在 `loseHp` 扣除体力后、判定濒死前也会 `if (hasSkill(p,'gujiao')) addTideMarks(p, amount, '固礁')`，因此任何 HP 损失（伤害/献祭/技能代价）都累计且同样受2枚上限。
- 濒死救援：`handleDying` 在无 `noHealTurnKey` 且 `hasSkill('chenzhu')` 且 `tideMarks>0` 时追加 `skillId:'chenzhu'` 的救援选项；`validateClientAction` 接受 `{type:'heal', skillId:'chenzhu'}`（只对 pending.options 确实含该选项时）。
  - 每次消耗 1 枚汐痕回复 1 点体力，可连续使用（1血受2点伤害到 -1 时可消耗2枚：-1→0→1 脱离濒死，hp到1后停止）。
  - 若 `skillUsed.chenzhu` 已在出牌阶段用过，濒死时仍可求援（濒死救援不检查该标记）；使用后置 `skillUsed.chenzhu=true` 并累计 skillsUsed、写战报。
  - AI `decideAI` 的 dying 分支支持 chenzhu：优先用手里的恢复牌，没有恢复牌时使用汐痕；不会出现 `cardUid:undefined`。
  - 客户端濒死弹窗显示独立金色按钮“◈ 沉驻 消耗1汐痕·回1血”（`data-act="prompt-dying-chenzhu"` → `{type:'heal',skillId:'chenzhu'}`），也显示原有恢复牌和“放弃自救”。
- 文案：固礁改为“每失去1点体力（无论伤害、献祭或技能代价）”；沉驻说明补充濒死可用；规则速查与README同步。

## 3. 修复埃及献祭冥击仍被基础防御抵消
- 根因：`resolveAttack` 中 `cannotOrdinaryDodge` 的 `continue` 放在 **汐障、帆布挡板、时滞** 三个分支之后：拥有祭祀值支付 1 点的【冥击】原先只跳过太极步/防反，目标仍可用汐障等响应，出现截图中的“用【汐障】抵消了【冥击】”。
- 修复：`paidMingji` 时在 `汐障` 之前 `continue`，跳过全部五张基础防御：`taijibu` 太极步、`fangfan` 防反、`fanbudangban` 帆布挡板、`xizhang` 汐障、`shizhi` 时滞。保留 `taijinizhuan` 太极逆转和 `qianchao` 潜潮（计谋反制，不属于基础防御）。
- 无祭祀值的普通冥击保持原样，仍可被这些基础防御响应。
- 保留浪击专属例外：涨潮浪击消耗汐痕后仍只封锁太极步/防反/帆布挡板/时滞，【汐障】可以响应（规则与测试明确）。

## 4. 手游出牌“1秒多延迟”修复
- 根因不是网络：`Game.ask` 原来对**任何** AI 决定都使用 `aiPaceMs=1900` 的等待，包括玩家出攻击牌后 AI 的 `defend` 防御、`choose` 选项、`dying` 濒死自救、`forcedAttack` 等响应。玩家点牌后虽然很快收到一帧，但 AI 要“思考”1.9秒才结算伤害/继续出牌，手感上就是出牌延迟。
- 修复：新增 `_shouldPaceAI(player,payload)`，仅当 `player.isAI && aiPaceMs>0 && turnSeat===player.seat && payload.kind∈{play,discard}` 时才等待；即只保留 **AI自己回合里连续出牌/弃牌的1.9秒节奏**。所有响应/受迫/选项/濒死/防御 AI 决定零额外等待。没有改动AI策略、概率或伤害数值。
- 验证：Node 直接调用 `resolveAttack`（`aiPaceMs=1900`，AI目标有防御牌）实测 **3ms** 完成（旧逻辑需等约1900ms）；headless Edge手机视口(390×844)在真实 solo 对局中点击【破阵槊】→自动AI濒死自救→回到可继续出牌状态 **46ms**（版本4→5、busy=false），无页面异常。

## 验证
- 新增 `game/test/update-182.test.js`：
  - 沧岩4血/虚影统一2血/源数据/文案；
  - `loseHp` 三次失去体力（献祭/代价）累计1→2→仍2；`dealDamage` 2点让1血变-1并得2汐痕；真人对局濒死提示 `skillId:chenzhu`，`act` 连续消耗2枚从-1→0→1；AI濒死可用；`skillUsed.chenzhu` 记录；
  - 献祭冥击 pending options 不含五种基础防御、仍含太极逆转/潜潮；没有资源的普通冥击五种都能响应；浪击仍保留汐障例外；
  - `_shouldPaceAI` 仅AI自己回合的 play/discard 为 true，defend/choose/dying以及玩家回合的 play 为 false；`ask` AI 即时返回 (<90ms with aiPaceMs120)。
- 调整 `engine.test.js`：虚影数组期望 `[2,2]`/`[2,2,2]`；固礁攻击测试里新濒死沉驻让沧岩从1血伤害中自救到1血并消耗1汐痕（符合新机制）。`bugfix-159.test.js`与`update-181.test.js`的沧岩恢复4血、退潮2血断言更新。
- **全量29个测试文件通过**；headless Edge 1.82.0验证：手机视口、app.js?v=1.82.0、cangyan4、tidewraith[2,2]、低潮文案2个2体力、濒死沉驻按钮渲染、真实攻击响应46ms、页面console errs=[]；`/api/catalog`=1.82.0。
