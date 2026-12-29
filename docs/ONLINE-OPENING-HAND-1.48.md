> 数值更新：1.50.0 起 冥击基础伤害改为1、时刺首击2；下方1.48的抽样是当时旧值的历史记录，当前抽样见 `CARD-BALANCE-1.50.md`。

﻿# 1.48.0 · 联机大厅起始手牌平衡发牌

## 目标

用户反馈：联机大厅不要“一套牌把敌人直接带走”，希望把一套牌的伤害控制在 3 点血左右。
本版只在**联机房间对局**（`Game.isOnline === true`）的**起始手牌**开始处加入软约束：
按“起手手牌单回合可造成的直接伤害”估算，预算为 **3 点**；超出预算就重发起始手牌。
它不是修改攻击伤害/技能规则，也不是把敌人的剩余血量强制设为 3；单机1v1、2v2、过五关、教程和自定义牌堆逻辑均不触发。

## 实现（game/lib/engine.js）

`Game.start()` 完成 `_buildDeck` 与起始摸牌（身份局4张；1v1/2v2先手队伍4张、后手队伍5张）之后，若 `this.isOnline`：
调用 `_balanceOnlineOpeningHands()`，并写入公共战报：
`联机平衡发牌：起始手牌按单回合估算伤害 3 点校准。`

### openingHandThreat(p)：起手直接伤害估算

- 攻击牌：
  - 默认一回合只能使用 1 张攻击牌，取手中攻击牌最高一次的伤害。
  - 若手中有【机关连弩】/【蒸汽锻锤】，按允许第二张攻击保守估算（锻锤的第二击蒸汽门槛也计入上限）。
  - 基础：破阵槊首击2（后续1）、冥击2、铁骑冲锋2、其余攻击牌1。
  - 马超【铁骑】首张攻击 +1 也计入（通过 hasSkill）。
- 非攻击但起手可立即/当回合补伤害的牌每张计1：亡者之秤、反间计、燎原东风、荧惑守心、罢工停工、高压泄放、亡祭反噬、蒸汽弩炮（保守计）。
  - 这是保守的伤害预算，不是精确搜索/必胜保证；不把后续摸到的牌算进起始手牌估算。
- 返回 attackDamage + extraDamage。`openingBalance = { budget:3, players, redraws, maxThreat }` 留在 Game 对象中供调试。

### 重发与兜底

1. `openingHandThreat(p) > 3`：将整手牌按原张数放回 p.drawPile → 洗牌 → 重摸同样张数（`_redrawOpeningHand`，不改变牌数、不扣牌、不改牌组），最多尝试48次。
2. 极低概率随机重发一直超预算：按确定性“坏牌换安全牌”兜底，把手中攻击牌/额外伤害牌和 p.drawPile 中非攻击/非额外伤害牌交换，最多12步，直到估算≤3。
3. 该约束是联机专属；`_balanceOnlineOpeningHands()` 对 isOnline=false 直接返回（players=0，不碰手牌）。

## 验证（79项引擎测试全过，新增第79项）

- 构造马超危险起手 `[机关连弩, 破阵槊, 破阵槊, 亡者之秤]`：估算 5（2+1铁骑+1第二击+1补伤），平衡后 `openingHandThreat(p) ≤3`，手牌仍4张，`openingBalance.redraws>0`。
- 40次随机联机1v1开局：每名玩家起始手牌估算均≤3。
- 非联机同危险手牌：`_balanceOnlineOpeningHands().players === 0`，手牌uid不变（不触发）。
- 实际 `new Game({isOnline:true}).start()` 自动模拟对局验证：`openingBalance` 存在、`maxThreat<=3`、战报出现联机平衡发牌日志。
- 影响抽样（15 位英雄各1000次起始手牌，估算对象为先手玩家）：重发前超3点128/15000=0.85%；分布 0点5929、1点5409、2点2510、3点1024、4点123、5点5；平衡后 maxThreat=3，全部≤3；两名玩家每局合计平均 redraws≈0.0128（影响很小，绝大多数正常发牌不变）。
- node --check engine.js 通过；旧78项+新1项=79项通过。

## 版本

`game/lib/catalog.js` 1.48.0；`game/public/index.html`、style.css 的 `?v=1.48.0` query 同步；`tools/dsh-connectors/README.md` 同步。前端无需新截图，沿用 `docs/art/battle-147-hero-and-stopwatch.png`。
