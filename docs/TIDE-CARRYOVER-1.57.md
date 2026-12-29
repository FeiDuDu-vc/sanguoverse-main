# 1.57.0 · 跨系统联动补全（装备 / 法术书 → 战术战斗）

1.56 中明确标注的两处“未联动”在 1.57 已补上：

## 装备加成进入 TideBattle

- `TideInventoryCore.computeStats(project, heroId).bonus`（装备+神器套装合计）由 `startBattle` 传入 `TideBattle.open({heroBonus})`。
- `TideBattleCore.createBattle` 在首回合前把加成应用到 **player 方仅有的存活单位**：
  - 每个存活我方单位 `atk + bonus.attack`、`def + bonus.defense`、`speed + bonus.speed`、`movement + bonus.speed`；
  - `hpTotal` 与 `maxHpTotal` 各 `+ bonus.hp`（不改变兵数）；
  - 英雄 `mana` 与 `maxMana + bonus.mana`；
  - 敌方以及未传 heroBonus 的基础调用保持原样。`state.heroBonus` 记录实际应用值。
- 换装/卸装/套装阈值改变 bonus 后，下一场遭遇战会使用新的数值；背包属性面板同时实时刷新。

## 城镇法术学习进入英雄战斗法术书

- `TideCourts` 魔法行会建好并研习法术（写入 `project.courts[townId].spells`）后，下一场 TideBattle 的 `heroes.player.spellbook` 映射为该英雄已学法术：第 N 本法书映射到战场通用法术序列第 N 项（bolt/ward/heal/slow/haste）。
- 没学过时只保留基础法术 `bolt`；学习更多后可在战斗的「英雄魔法」菜单实际施放，法力/目标/范围/持续回合仍按 TideBattle 规则真实扣减与衰减。
- 尚未学习的 TideBattle 默认5法术不再全部免费给玩家。

## 验证

- 新增 `game/test/tide-integration.test.js` 4项通过：
  1) 不传联动参数，基础战斗与原行为一致；
  2) heroBonus 只提高我方单位 atk/def/speed/hpTotal/maxHpTotal 与英雄 mana/maxMana，敌方数值不变；
  3) playerSpells 过滤实际 spellbook（['ward','heal']）且 getSpellTargets 可用；
  4) TideInventoryCore 初始装备 computeStats().bonus 形状可被 TideBattle 消费。
- 原有5套测试继续全部通过（79/16/20/15组/17）。
- `game/package.json` 的 test 已追加 `node test/tide-integration.test.js`。
- 版本资源 1.57.0。

## 仍未做（保持诚实）

- 战斗深耐久：战斗中刷新页面会回到战前的大世界节点，不能恢复当前棋盘中间态；地图、装备、城镇、周产、战前进度均已保存。要真正续战需要把 TideBattle 内部 state 每回合暴露并序列化。
