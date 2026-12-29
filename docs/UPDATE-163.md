# 1.63.0 · 联机整回合超时 → 强制跳过 / 挂机 / AI接管

## 1. 联机回合倒计时（75秒）不再被每次出牌重置
- 现状（1.62 及以前）：`Game.ask()` 的 `pending.deadline = Date.now() + actionTimeoutMs` 每次出牌/选项都重置 75 秒，等到的 `_autoResolve` 只是自动代打当前一个选项，并不是「该回合未在规定时间内结束」。
- 现在：
  - `Game` 新增 `this.turnDeadline`（构造时 null，`playTurn` 开头/回合结束时清空）。在第一次 `kind:'play'` 的真人询问时设置 `this.turnDeadline = Date.now() + actionTimeoutMs`；同一回合其余 `ask()` 在本方回合中都继承这个绝对 deadline（`pending.deadline = this.turnDeadline`），出牌后不会回满。前端已有的 `data-deadline` 倒计时自然显示整回合剩余秒数。
  - 到期由 `_autoResolve(id)` 识别 `pending.deadline === this.turnDeadline && turnSeat===player.seat`：设 `player.afk=true`，写战报「XX 未在规定时间内结束回合，本回合强制跳过并判定为挂机，由 AI 接管」（`afk:true`），清 turnDeadline，并立即 `notify()`。
  - 若到期时在 `play` 询问，则返回 `{type:'endPlay'}`——该回合剩余出牌阶段直接强制跳过（随后弃牌阶段由 AI 自动处理）。若到期时刚好在本回合其他询问（如选牌/弃牌），由 `decideAI` 完成该询问；`playTurn` 用 `startedAfk` 在 `executePlayAction` 返回后 break，跳过其余出牌阶段。
  - `ask()` 的 AI 分支改为 `player.isAI || player.afk`：此后该玩家的弃牌/响应/下个及后续回合全部由现有 `decideAI` 自动操作（保留 `aiPaceMs` 的节奏），直到对局结束。`preSelectPlayCard` 的 `isAI` 也包含 afk，不再给托管玩家“返回出牌阶段”的 UI 选项。
  - `getView` 新增顶层 `turnDeadline` 与每名玩家的 `afk`。
- 前端可观测状态：
  - 对手/本人面板显示「挂机 · AI接管」徽章；战场信息弹窗同样列出；顶栏当前回合玩家挂机时显示 `afk-chip` 并复用等待横幅「XX 已挂机 · AI 接管中…」。顶栏和提示弹窗的剩余秒数 `deadline` 增加悬停说明：超时强制结束回合、判定挂机并由 AI 接管。
  - 规则速查「联机与操作」改写为 75 秒整回合倒计时、出牌不重置、超时强制跳过出牌阶段并 AFK AI 接管；联机说明的掉线文案与已经过时的“只匹配真人/2v2 only”文案一并更新。
- 普通非本回合的响应（如被攻击的防守弹窗）仍沿用原有的单次超时自动代打；不会把响应慢的玩家误标为本回合挂机。

> **1.65.0 最终规则**：神农丹＝回复1点体力；若体力值已满则改为摸1张牌（1.63回复3、1.64上限+1并保留旧效果均已作废）。详见 docs/UPDATE-165.md。

## 验证
- 新增 `game/test/update-163.test.js` 2组：
  1) 神农丹：1.64 更正后 5/10→8/11，满血仍摸1；详见 UPDATE-164。
  2) 真实 700ms 短超时联机对局：第一次 play pending 的 deadline === turnDeadline；打出一张攻击牌（AI 对手自动响应）后再次 pending，deadline 与 turnDeadline 仍等于最初值（不重置）；到期后 `afk===true`，战报带 afk:true/挂机/强制跳过/AI 字样，`getView().players.afk===true`，turnDeadline 清空，后续玩家无需任何操作 AI 自动继续出牌并结束对局。另静态断言前端有「挂机 · AI接管」、p.afk 和悬停说明。
- 全量：engine79、world16、tide-battle20、tide-courts15组、tide-inventory17、tide-integration4、ai-expert2、bugfix-159 8组、cleanse-160 8组、update-161 5组、update-162 6组、update-163 2组 全通过。catalog/API=1.63.0。
