# 1.66.0 · 2v2 对家队友 + 评论真人私聊 + 雇工调度改版

## 1. 2v2 队友开局强制对家
- 旧：1、2 号位 A 队，3、4 号位 B 队（队友相邻）。
- 新：**1、3 号位 A 队，2、4 号位 B 队**（队友隔一座位，互为对家）。1号位与3号位互为队友，2号位与4号位互为队友。
- 修改点：
  - server.js 单人 2v2 AI 队伍生成 `seat % 2 === 0 ? 'A' : 'B'`；
  - startRoomGame 的 `teamFor(i)` 同步；房主空位一键补 AI 的「优先同队队友」改为 `hostSeat % 2 === 0 ? 'A' : 'B'`，即优先补到对家座位（seat0 的队友是 seat2，seat1 的队友是 seat3）；
  - Game._createPlayer 在未显式传 team 时也按 2v2 奇偶默认分队；
  - 房间座位 UI 的 team 标签、大厅规则、规则速查、2v2 模式说明与 README 同步为对家；`ai-expert` 等旧测试自设 team 的普通机制用例不依赖服务器分队，保持通过。
- 目的：2v2 座位顺序为 A→B→A→B，对家同队，出牌与距离（隔位距离2）更有博弈。
- 验证：update-166 创建无 team 字段的 2v2 Game，assert players.team=A,B,A,B、alliesOf(p0)={seat0,seat2}、enemiesOf(p0)={seat1,seat3}；AI 2v2 按对家组队能自动打完。Server 与 app 的源码断言。

## 2. 评论加入“选择真人私聊”
- UI：房间「自由评论」与对局内「评论」标签都新增收件人 `<select class="chat-to" data-chat-to>`：
  - 默认「公开评论 · 所有人可见」；
  - 真实玩家选项「私聊 · 名字（仅对方可见）」；只列 `!isAI` 的真人且排除自己。没有其他真人时按钮 disabled 并显示原因。
  - 选择保留（data-preserve）。发送私聊成功 toast「已发送私聊 · 仅对方和你可见」。
  - 消息气泡 `.chat-msg.is-private` 有「私聊 → 收件人」或「私聊 · 仅你可见」标记；其他玩家完全收不到气泡。
- Server/房间链路：
  - POST `/api/chat` 可带 `to`（收件人 userId）。必须为同房已占座位、非 AI 的真人，且不能自己；否则 400。
  - room.chat 消息新增 `toId/toName`。`roomView(room,user)` 的 `chat` 过滤为 `!toId || from===user.id || toId===user.id` 后再 slice(-50)。buildState/pushRoomAll 本来就是每个用户各自调用 roomView，所以不会泄露给第三人。
- 对局链路：
  - POST `/api/game/quickchat` 的 `to`（目标玩家 id）传给 `Game.quickChat(playerId,item,toPlayerId)`；校验 `getPlayer(to)` 存在且 `!isAI`，不能自己，否则 GameError。
  - 私聊消息带 `toId/toName` 存到 `game.chat`，**不写公共 addLog（公开战报）**。`getView(viewerId).chat` 仅为 sender/recipient 可见并 slice(-40)；`chat` 最大缓存提高到120条，避免私聊挤掉公共历史。
  - 公开消息仍进入战报与所有人聊天，原行为不变。
- 未修改已存在的 friend-chat 独立私聊系统；这里的私聊仅房间/对局内有效、不持久化。
- 验证：update-166 在 4人 Game 内 p0→p1 发「只给s1的秘密」：p0/p1 getView 都可见并带 toId/toName，p2/p3 不可见，g.log 不含内容；发给自己/AI 抛错；公开消息全员可见并进日志；房间过滤链路静态断言、客户端 `data-chat-to`、to 传递与 helper 存在。

## 3. 雇工调度（阿克蒙特 gugong）改为新流程
新描述：「出牌阶段限一次：消耗 1 点蒸汽，将 1 张手牌交给一名角色，并选择一个角色；然后其可以立即使用 1 张攻击牌并打击选择的玩家。」

- `getPlayActions`：gugong 在 `!p.skillUsed.gugong && p.resource>=1 && p.hand.length>0` 时可用；可接牌对象改为所有存活角色（不再限「其他」、不限 attackUsed===0，也不限不能攻击者；可给自己/队友/敌人）。costCards 仍是1张手牌（UI 的第1个target = 接牌角色）。
- `executeSkill('gugong')`：
  1. 标记 p.skillUsed.gugong=true、skillsUsed++；loseResource(p,1,'雇工调度')；
  2. `costCard` 移出 p.hand 并 push 到接牌角色 target.hand；写日志。
  3. 根据 target 当前 hand 中全部攻击牌，用真实 `getAttackTargets(target, cardId)` 求并集，排除召唤物，得到 **可被其攻击的真实玩家 victims**。若无 victims，记录「没有可对玩家使用的攻击牌，立即攻击未能生效」并结束（牌已给、蒸汽已耗）。
  4. **技能使用者 p** 通过 `askChoice(p,'gugongTarget', ...)` 选择 victim（必需，不可跳过）；接着 `promptForcedAttack(target,p,'雇工调度',victimId)`。
  5. 接牌角色 target 可执行或放弃；若执行，只能从 `getForcedAttackOptions(target).filter(o=>o.targetId===victimId)` 里选，即用哪张合规攻击牌可自选，但打击对象锁定为 p 选择的那一位玩家，不能被改成别人。一次 forcedAttack 沿用原立即攻击流程，不消耗 attackUsed 上限、不额外计一次普通攻击，原引擎行为保留。
- `promptForcedAttack(target, source, reason, forcedTargetId = null)` 支持固定目标；其他技能 diaobing/dujun 不传该参数，行为不变。
- AI：pickTarget 对 gugong 优先选其他友方（没有则允许自己/友方）；pickCostCard 仍会给友方一张能用的攻击牌；新增 `gugongTarget` 选项处理：从候选里选非友方且 effective HP 最低的目标（enemyWithLowestEffectiveHp），否则第一候选。AI 能走完两个询问。
- 测试：update-166 用 4 席新对家队型 p=阿克蒙特，队友已有 attackUsed=1 且装备远程武器；assert 可发动（不再限制已攻击者）、可选自己/敌人做接牌者、发牌后由 p 选 target（候选是队友能攻击的两名敌人）、随后 target 的 forcedAttack 全部 targetId 等于 p 选的 e2、用刚收到的攻击牌造成伤害、仅 e2 掉血、耗1蒸汽、skillUsed 标记阻止同一出牌阶段再次发动。
- 现有 engine.test 里旧 gugong 用例改名并仍验证可发动/耗蒸汽/交牌，新版细节由 update-166 覆盖。

## 验证汇总
- 新增 `game/test/update-166.test.js`（3组）。全量：engine79、world16、tide-battle20、tide-courts15组、tide-inventory17、tide-integration4、ai-expert2、bugfix-159 8组、cleanse-160 8组、update-161 5组、update-162 6组、update-163 2组、update-166 3组 全通过。catalog=`/api/catalog` version=1.66.0，gugong 描述同步；node --check server/engine/app/ai/catalog通过。
