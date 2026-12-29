# 1.62.0 · 时隙尖塔平衡与图鉴/存档界面 + 主公局 AI 补位解锁修正

![时隙尖塔图鉴](screenshots/roguelike-codex-1.62.jpg)

## 1. 主公局 >2 人可补 AI
- 根因：1.61 已放开服务器与房主提示，但客户端 `room-fill-ai` 点击处理里仍硬编码 `if (!S.room || S.room.mode !== '2v2') { toast('只有 2v2 组队房可以补 AI', 'error'); return; }`，导致截图1的旧 toast 拦在请求前。
- 已改：`aiFillMode = room.mode === '2v2' || (room.mode === 'lord' && room.seats.length > 2)`；`fill-ai` 处理改为仅在「2v2 或超过2席的主公身份局」放行。服务器 `/api/rooms/fill-ai` 与 `/api/rooms/start` 带 AI 校验同步加上 `room.seats.length > 2` 条件；1v1、2席主公局都不补AI。大厅/房间文案改为「超过2人的主公身份局」。
- 实测：在无头浏览器 mock 5席主公房调用 ACTIONS['room-fill-ai'] → 发出 `/api/rooms/fill-ai`（seat1, expert），无错误 toast；2席主公房被拦截并显示新说明。完整 API 流程（1.61 隔离服）仍沿用同一路径。

## 2. 时隙尖塔 · 全阵营攻击牌：耗能×2、基础伤害×2
- `roguelike-data.js` 末尾统一转换 RL_CARDS：所有 `kind:'attack'` 的 `cost`×2，`desc` 第一个「造成 N 点伤害」中的 N×2；17张攻击牌（五文明15英雄共享）全生效。
  - 例：打击 1费/6伤害 → 2费/12伤害；铆钉炮击 2费/9伤害 → 4费/18伤害；静墟一击 2费/10→4费/20；时序斩7→14。
- 实际结算：`rlAttack(inst, base, ...)` 向 `rlAttackValue` 传 `base * 2`，因此卡面与真实伤害同步。锻造 +2、条件加伤、力量/易伤等附加修正保持原数值，只加倍攻击牌基础值。
- 既存存档中手牌/牌组存的是 card id，不需要迁移，自动跟随新 cost/desc。

## 3. 时隙尖塔 · 计谋牌统一 1 费
- 所有 `kind:'skill'` 共13张：原1费保持；原2费（借势、净祀、暗流搅扰、余热回收等）降为1费；原0费【空转】按「都变为一费」也统一为1费。
- 卡面/能量实际扣费/是否可出牌都由 `RL_CARDS[id].cost` 与 `rlCardCost` 驱动，全部同步。

## 4. 时隙尖塔 · 易伤改为每层 +5%
- 原敌人 `e.vulnerable * 2`、玩家 `b.vulnerable * 2` 的固定+2伤害，改为 `Math.round(dmg * (1 + vulnerable * 0.05))`，敌我统一。例：基础12伤害打3层易伤 → round(12*1.15)=14。
- 详情面板：敌方「每层使它受到的伤害 +5%（当前 +x%）」；己方「每层使你受到的伤害 +5%（当前 +x%）」。获得易伤日志与敌人 note 同步改为「每层受到伤害 +5%」。战斗日志记录本次额外伤害与百分比。

## 5. 时隙尖塔 · 图鉴 / 专属卡组
- 顶部 actions 新增「图鉴 / 卡组」按钮，所有页面可进。新增 `rlCodexView`，是时隙尖塔独占：35张时隙尖塔卡牌全部列出（用真实卡框，显示转换后的耗能/伤害/描述），下方「时隙尖塔专属卡组」列出15位登塔者的初始10张牌（可展开，含本命技能）；未开局也可查看（图鉴是唯一不用 run 的 screen，已有路由/返回）。
- 首次在 select 无 run 状态也可按，返回会回 select。

## 6. 时隙尖塔 · 删除主菜单按钮，改远征式退出 + 战前保存栏
- 删除选择页和所有 run 页的「← 主菜单」按钮（roguelike.js 内不再存在「主菜单」/`data-rl="home"`界面按钮；胜利页旧的「返回主菜单」也改「退出」）。
- 顶部改为「图鉴 / 卡组」「保存(有run时)」「退出」，点击退出不再直接走，而是打开复用远征视觉的 `htw-modal-bg/rl-exit-layer` 确认：「退出时隙尖塔？…继续攀登 / 保存并退出」；确认 `rlSave(); rlGoHome()`，取消保持当前界面。
- 地图页（战前）新增 `rlSaveBarHtml`「战前保存栏」：显示层数/英雄/HP/金币/牌组数量/最近保存时间/本地自动存档说明，并提供「保存当前进度」按钮（写 localStorage，toast提示，更新 lastSavedAt；`rlSave` 每次写入也记录 lastSavedAt；旧存档缺该字段也正常）。
- 顶部 save 与 savebar 均可保存；刷新 `继续上次爬塔` 仍可恢复。

## 7. 时隙尖塔 · 敌人死亡消失 + 敌人护盾仅一回合
- `rlBattleView` 的 enemyHtml 从 `b.enemies.map` 改为 `b.enemies.filter(e => e.hp > 0).map`，HP0 的敌人不再留在敌方战位；目标选择 rlTargetEnemy/rlAliveEnemies 原本已过滤。
- `rlEndTurn` 进入敌方回合前：把仍有护盾的存活敌人的 `block` 清0并记录「敌方护盾只持续一回合，已消散。」。护盾在其获得当回合至玩家回合仍正常吸收伤害，下一敌方回合不再跨轮继承。玩家的普通护盾原本就在下个己方回合开始清0；澜汐潮涌/卡牌明确给的「下回合护盾」等保留技能说明。

## 验证
- 新增 `game/test/update-162.test.js` 6组（数据VM检查攻击/计谋费用/描述，易伤公式与文案，死亡过滤/护盾清空，退出/保存/图鉴结构，主公局闸门含客户端旧toast修复）；全量 engine79、world16、tide-battle20、tide-courts15组、tide-inventory17、tide-integration4、ai-expert2、bugfix-159 8、cleanse-160 8、update-161 5、update-162 6 全通过。catalog/API=1.62.0。
- Headless Edge实测：select 无「主菜单」；退出确认显示远征样式；图鉴实测 `.rl-codex-card=35`、`.rl-codex-deck=15`；点开始→地图显示「战前保存栏」+ 保存按钮有效；进入战斗用合成打击验证 500→488（12伤害）、3层易伤 500→486（14）；置一敌人hp0后 `.rl-enemy` 2→1且无is-dead；放8盾结束回合后所有存活敌盾=0，日志有到期说明；退出确认控件触发后 S.view=home 且进度已保存；JS error=0。
- 390×844 模拟：select/codex document.scrollWidth=390 无横向溢出，select header 80px（actions换行），图鉴35卡仍可正常显示。
