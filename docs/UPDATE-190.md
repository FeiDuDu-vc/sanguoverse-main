# 1.90.0 · 玄枢阵盘主动承伤 / 大雾封锁随机2–4出牌上限 / 工业取消回合开始自动蒸汽

## 1. 玄枢阵盘可主动为持有者抵挡伤害
- `dealDamage` 在时墟虚影承伤选择之后、木乃伊/护盾/护甲之前，检查持有者是否有存活的 `xuanzu` 阵盘。有则通过 `askChoice(target,'xuanzuAbsorb',...)` 弹出**主动选择**：
  - `absorb`：让玄枢阵盘抵挡 `min(本次伤害, 阵盘当前耐久)` 点伤害；
  - `take`：自己承受本次伤害，阵盘不动。
- 选择承伤时：记录 `absorb` 战报 → `damageSummon` 扣阵盘耐久/被毁时清掉阵盘的阵式 → 减掉已挡伤害，剩余伤害继续走护盾/护甲/体力的正常流程。若伤害全被挡下，`dealDamage` 返回 0，不触发持有者受伤类效果。
- 例：2耐久阵盘吃1点→剩1耐久，持有者不掉血；剩1耐久再吃2点→只再挡1点并摧毁，余1点由持有者继续承受；满耐久2挡住致命2点→持有者不进濒死。
- AI：`lib/ai.js` 增加 `xuanzuAbsorb` 分支；普通难度选承伤，简单难度25%选自己承受（沿用 timewraith 方式），不会挂起。
- 文案/UI：`CARD_BY_ID.xuanzu.shortDesc` 加“可主动替持有者承伤”，完整 `desc`、`SUMMONS.xuanzu.desc`、古华夏规则、规则速查、开阵区 note 和布设按钮 title 全部补充；提示框 kicker 为“技能 · 玄枢阵盘”。
- 卡面：用真实卡框 DOM 重新生成 `public/assets/cards/xuanzu.png`（900×1260，新 shortDesc 在框内），旧图备份 `ops/backups/before-1.90-text/xuanzu.png`。

## 2. 大雾封锁：红色改为随机 2–4 张出牌上限，翻牌后公开数字
- `CARD_BY_ID.dawufengsuo.desc`：`红色：该玩家本回合出牌阶段最多使用 2～4 张牌（随机，翻牌后显示数量）；黑色：该角色摸 1 张、你摸 1 张。`
- `resolveDelayed` 红色分支不再设置 `skipPlayPhase`；新增 `rollDawuLimit()`（`crypto.randomInt(2,5)` → 2/3/4），成功后设置 `p.flags.playLimitRemaining = 随机数`（若之前已有更小上限取 min）与 `playLimitSourceCard='dawufengsuo'`，并写日志：`【大雾封锁】判定为红色：X 本回合出牌阶段只能使用最多 N 张牌（翻牌随机数 N，范围 2～4）`。
- “翻牌后显示数量”的落点：
  - `getView` 玩家字段新增 `playLimitRemaining / playLimitNext`；
  - 本人面板 `.sh-badges` 与对手面板 `.pp-footer`（该角色正逢自己的回合时）显示 `本阶段限出 N 张` 状态 chip，title 写“本回合出牌阶段最多还能使用 N 张牌”；
  - 战报写入随机数；`judgmentOutcomeHtml('大雾封锁')` 红色预告改为“本回合出牌阶段随机最多使用 2–4 张牌（翻牌后显示数量）”。
- 原 `getPlayActions` / `executePlayAction` 的 `playLimitRemaining` 消费路径按 `静滞牢笼` 的既有机制生效：每出一张牌 -1，0 时不能再出普通牌。若与静滞牢笼的下回合上限叠加，取两者较小值。
- 放汽门仍可在判定红色后、上限生效前取消（`maybePreemptWithFangqimen` 未改），`cleanse-160` 断言同步。
- 卡面：重新生成 `public/assets/cards/dawufengsuo.png`（900×1260，新描述完整显示），旧图备份 `ops/backups/before-1.90-text/dawufengsuo.png`。

## 3. 工业取消“回合开始稳定+1蒸汽”
- 删除 `playTurn` 中 `if (p.civ === 'ind') await this.gainResource(p, 1, '工业锅炉');`；工业角色回合开始不再稳定 +1。
- 保留所有卡牌/技能来源：煤矿开采、蒸汽调律、蒸汽弩炮/自动纺纱机/铁甲推车等机械、锅炉判定、瓦特调速器首次获得+1等，均照常。
- 规则同步：`CIVS.ind.mechanics` 与 `RULES` 工业段明确“工业角色不会在回合开始时自动获得蒸汽，需通过卡牌与技能获得”；规则速查文本同步。`bugfix-159` 的旧“每回合固定+1蒸汽”断言更新为“回合开始不再+1且不出现工业锅炉战报”。

## 验证
- 新增 `game/test/update-190.test.js`：玄枢阵盘选择承伤/拒绝/剩余耐久不足/致命2点全挡/AI自动；大雾红色随机3→`playLimitRemaining=3`、日志与 `getView` 公开、真实出牌额度 3→2→1→0 后禁出、随机范围覆盖2/3/4、卡面旧备份SHA变化；工业回合开始0蒸汽、煤矿开采仍+1。
- 更新 `bugfix-159.test.js`、`cleanse-160.test.js`、`update-183.test.js` 旧断言（工业自动蒸汽、放汽门描述、玄甲反震测试先关闭阵盘主动承伤以免抢占）。
- 全量 **37 个测试文件通过**；`/api/catalog` 版本 1.90.0。
- Headless Edge 1.90 实测：`xuanzuAbsorb` 选择弹窗渲染“技能 · 玄枢阵盘”、两个按钮；对战 HUD 实测显示 `本阶段限出 3 张`；`judgmentOutcomeHtml` 文案更新；无 JS exception。
- 截图：`docs/update-190-xuanzu-guard.png`、`docs/update-190-dawu-limit.png`。
