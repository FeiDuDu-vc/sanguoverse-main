# 1.55 / 1.56 · 潮汐王座策略系统 + 单击路线 / 双击行军

## 1.55.0 · 大地图移动规则重做

- **单击**任意已探索格/地点图标：只规划路线，不移动；右侧出现路线摘要。
  - 路线全程 cost≤当前行动：**实线**，显示「今日到达」。
  - 能走到但当前行动不够：**虚线**，显示「还需 N 天到达」，N=ceil((总格数-当前行动)/当前行动上限)。
  - 被山脉隔断：**红色虚线示意**，显示「到不了 · 山脉/障碍阻挡」，不开始行走。
- **双击**（同一格 500ms 内再点一次）才开始按 A* 路线逐格行走。
- 新消耗规则：除山脉外所有地形（含森林、丘陵、沼泽、水）每格统一 **1 行动**；山间隘口 pass 照常可走。山/深水原来 walkable 数据不改动生成器和存档，只由玩家行军规则覆盖，避免旧存档种子变地图。
- 自动跨日：路线跨越当日行动上限时，走到行动耗尽会自动休息进入下一日、回满动作、每日矿场/城镇周产照常结算，然后继续沿虚线路线走，直到抵达或耗尽路线；抵达地点触发敌营战斗仍正常。
- WASD/方向键为单步快速移动（保持原有便利）；E 交互等仍正常。路线摘要卡片有 `is-solid` / `is-dashed` / `is-blocked` 类。
- 实测：7格路线单击后位置不动、行动7未扣、提示实线今日到达；同格再点后走7格到目的地、行动7→0；此后单击 1 格远处→虚线「还需1天」；双击→day1→2、mp7→6、到达；点击山脉→reachable:false/红色虚线「到不了」；全流程无异常。

## 1.56.0 · 新策略模块（独立文件）

### A. 六边形战术战斗 TideBattle

文件：`tide-battle-core.js` (UMD，window.TideBattleCore)、`tide-battle.js` (window.TideBattle)、`tide-battle.css`。
- 15×11 odd-r 六边形 (165格)，六方向邻接，左侧玩家/右侧敌方；4 种战场主题 reef/ruins/storm/wrecks 按遭遇地地形选；8 种地形 沙滩/森林/丘陵/浅水/深水(阻)/古代遗迹/岩石(阻)/沉船残骸(阻)，不同移动消耗与防御/攻击修正。A* reachable、占位阻挡、射程与可攻击目标高亮。
- 部队独立数据：原兵种 id、name、数量、每兵HP、hpTotal（与数量分开，部分伤亡用 ceil(hpTotal/hpPer) 回算）、atk/def/minDmg/maxDmg/speed、movement、range、ammo、retaliations、status/buffs、alive、pos、special。
- 伤害：min/max 随机伤害 × 数量 × 攻防差 × 地形 × buff/guard 修正；反击、弹药、远程、部分伤亡/击杀换算；`previewDamage` 输出预期范围与预计击杀，hover 武器详情完整。
- 回合：按 effectiveSpeed 排序，每轮每队一次主要行动。移动后还能攻击；近战反击；防御+3防/减伤25%；等待回到队尾每轮一次；特殊技每战一次；英雄魔法与法力。
- 英雄魔法 SPELLS：炽焰伤害、石肤防御增益、治疗、迟缓控制、顺流速度辅助；有施法消耗/射程/目标规则/持续回合，buff 按轮衰减。英雄在侧栏，不是棋盘单位。
- AI 4 难度 easy/normal/hard/expert：候选搜索广度/推演深度不同；评分纳入期望伤害、击杀、反击风险、站位、远程保护、治疗/法术收益，仅用公开状态；敌回合自动执行并做合法行动。
- 核心测试20组断言通过；真实浏览器冒烟：165 hex、双方单位7、行动序、hover 伤害预测、移动、结束行动、AI 回合、5法术。 

### B. 五族城镇与周产驻军 TideCourts

文件：`tide-courts-core.js`、`tide-courts.js`、`tide-courts.css`。
- 五座各不相同的等距 SVG 城市场景（74栋建筑、15/16/15/14/14）：往生天平城、观星虎符城、熔炉轨道城、珊瑚礁堡城、钟塔刻痕城。独立轮廓/材质/配色/布局/动画：沙砂岩/方尖碑/冥河，青灰城楼/星盘，铸铁锅炉/烟轨，珊瑚灯塔/涨落潮，巨大钟摆/悬浮碎片；含各自 16:9 场景和建筑点击/悬停。
- 每城 >=14 个独立建筑对象（id/name/faction/type/level/status/unlock/cost/function/x,y/art/animationHint…）；7座招兵建筑与7个兵种一一对应专属；另有主殿/魔法行会/酒馆/城门/地标等。
- 状态：`project.courts[townId] = {levels,built,builtWeek,lastWeek,stock[7],garrison[7],recruited[],heroes[],spells[]...}`。建设/升级真实扣资源、改等级/外观/功能。建好后场景出现独立建筑；点击打开招募/法术/酒馆/特殊面板。
- 每周按 gameDay：`week=floor((day-1)/7)+1`，只在 week>lastWeek 时一次结算；已建招募建筑按周产+库存cap累加 stock，**不刷新、不因现实时间触发，不重复领**；库存可跨周保留；升级增加产量/解锁高阶。`rollover`幂等。
- 招募消耗金币/资源→库存减→进该城 **garrison**，`project.counts` 不变。调拨英雄军团↔驻军必须 `isHeroAtTown`：大世界集成只在英雄实际站在城池格时设 `player.townId`，离开/关闭清除；远程按主城按钮只可管理建设招募，`allowStation:false` 禁止远程“回城”调拨。`project.inTownId` 不跨离开保存。
- 酒馆/英雄列表、法术学习、主殿等数据持久化至 project；五城独立，互不共享。

### C. 英雄背包 TideInventory

文件：`tide-inventory-core.js`、`tide-inventory.js`、`tide-inventory.css`。
- 全屏复古像素界面：英雄头像/立绘、属性总览（基础→装备加成→套装→总值）、9装备槽（头盔/武器/盔甲/盾牌/鞋/披风/项链/戒指/特殊）、军队部署区、背包格子、物品详情六区。
- 44件物品：18装备、9神器、4药水、4卷轴、5材料、4任务；5档品质。可点击/拖拽穿戴、点击卸下、错误槽拒绝；装备改变属性实时生效；3套套装多阈值激活（2/3/4件效果）。
- 不同英雄 `project.inventories[heroId]` 独立，切英雄绝不混用；初始 starter kit 每英雄只发一次。药水/卷轴使用消耗、丢弃、存仓/取回、按类型/品质/名称整理。变更即 onChange 保存到 project。

## 大世界集成

- `app.js` 的原 ht dispatch 仍通向 `HTWorldApp`，index 增加以上6个脚本+3 CSS，版本1.56.0。
- 世界左侧按钮：`🏯 五城 · 建设 / 征募` 打开 `TideCourts.open(project, townId=faction, allowStation:false)`；`🎒 背包` 打开 `TideInventory.open(...)`；打开时世界热键/滚轮暂停；关闭后保存并返回大世界。
- `🤖 战术 AI：普通 · 点击切换` 按钮在 easy/normal/hard/expert 间循环，存档 p.aiDifficulty；遭遇时传给 TideBattle。
- `startBattle` 改成 TideBattle.open：playerCounts=p.counts；enemyCounts 按 rank normal/elite/boss = [5,2,1,..]/[7,4,2,1]/[9,6,4,2,1,1]；seed/p.day/site；onFinish 返回 `{result,playerCounts[7],enemyCounts,rounds,killedEnemy}`→胜利把残兵写回 p.counts、发战利品/标记 site.done/世界首领；失败残部退回营地、损失部分金币并过一天；撤退保留军团；清除 battle并重绘世界。旧六角战斗代码只作模块缺失时回退保留，不删除。
- `advanceWorldDay` 每次 p.day++ 时调用 TideCourtsCore.rollover(p,p.day)（含自动赶路跨日）；周产和探索/矿场收入都在同一天结算中。
- 旧主城p.town 数据仍在；新五城界面第一次打开时把旧主殿/兵营等级按当前阵营迁移到新 `courts`（仅新世界/未迁移，用 p.legacyTownMerged 标识），旧公用主城ui仍留作fallback，不删旧数据。

## 验证（2026-12-23）

- engine 79/79；world 16/16；TideBattle 20/20；TideCourts 15组；TideInventory 17/17。 `game/package.json` test 串联全部5套。
- Headless Edge 1.56 集成：world 入→w-bag 打开真实背包 overlay（9 slot、英雄朱棣）；关闭回 world→w-town 打开五城（五城切换，state tide）→关闭→遇敌：moveTo 到 hostile `深窟巢穴` → TideBattle overlay开启（165 hex；行动序/英雄/军团出现；敌方先手自动行动后我方行动）→撤退按钮→确认→ overlay关闭→回到world、battle状态null、mp6、日志「从【深窟巢穴】撤离，保留现有军团。」，无JS异常。
- 迁移/allowStation 之后的 aria-label 已修复：切换城镇也更新。
- 未把装备套装的攻击/法力加成注入 TideBattle 数值（目前是背包面板实时结算+保存）；城镇学到的法术也与 TideBattle 默认全法书没有做联动； Battle中途刷新不续战（大地图进度保留）。这些属于下一阶段；本轮没有声称全量跨系统生效。

> 后续 1.57 已补：装备 bonus 与城镇已学法术均进入 TideBattle（见 docs/TIDE-CARRYOVER-1.57.md）；仍未做战斗中途刷新续战。

