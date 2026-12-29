/* 五城城镇系统回归：node game/test/tide-courts.test.js
 * 覆盖：数据完整性、唯一布局、七兵种唯一征募建筑、周产幂等/累加、
 *       解锁与建造扣费、升级增产/解锁、征募、英雄调拨、跨城独立与 JSON 存档。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (err) { console.error('  ✗ ' + name); throw err; }
}

// 模拟浏览器加载顺序：hongtu-data.js 先定义 window.HT_DATA，再加载 UMD 核心。
const dataSource = fs.readFileSync(path.join(__dirname, '../public/js/hongtu-data.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(dataSource, sandbox, { filename: 'hongtu-data.js' });
const HT = sandbox.window.HT_DATA;
global.HT_DATA = HT;
const C = require('../public/js/tide-courts-core.js');
const CORE_SOURCE = fs.readFileSync(path.join(__dirname, '../public/js/tide-courts-core.js'), 'utf8');

const TOWN_NAMES = {
  eg: ['冥河圣殿', '往生天平城'], cn: ['天机幕府', '观星虎符城'],
  ind: ['蒸汽纪元', '熔炉轨道城'], tide: ['汐渊', '珊瑚礁堡城'], chrono: ['时墟', '钟塔刻痕城']
};
const REQUIRED_BUILDINGS = {
  eg: ['称心殿', '天平神坛', '方尖碑群', '尘沙窖', '矛卫营房', '尼罗箭台', '胡狼战车坊', '亡者祭堂', '石棺陵寝', '尼罗河粮仓', '复生石室', '祭司酒馆', '托特魔法行会', '亡灵经文城门'],
  cn: ['观星台', '虎符点将台', '乡勇营', '枪盾坞', '强弩阁', '西凉马厩', '虎豹骑营', '冲车工坊', '木牛台', '机括总坊', '烽燧哨塔', '军中驿站', '奇门术院', '军事城门'],
  ind: ['中央锅炉房', '主线枢纽', '铁轨巨兽停靠区', '工棚宿舍', '铆工车间', '火枪列阵场', '机车车库', '锅炉装甲坊', '重炮铸造厂', '流水线厂房', '铁路枢纽', '军械校验台', '工人俱乐部', '工程研究所', '铸铁城门'],
  tide: ['潮汐灯塔', '潮蟹滩', '礁岩哨所', '珊瑚弩巢', '鲛人港湾', '深海祭台', '巨鳌洞窟', '深渊裂谷', '沉船坞', '珊瑚苗圃', '海谣回廊', '海港酒馆', '海谣法殿', '珊瑚城门'],
  chrono: ['主钟塔', '终焉摆轮', '尘埃回廊', '镌刻卫所', '逆流箭廊', '裂隙猎场', '封时圣所', '钟塔工坊', '刻痕工坊', '伤痕回响池', '残墟藏书阁', '时隙旅店', '时序魔法行会', '空间城门']
};

function fixture(day) {
  return {
    resources: { gold: 50000, wood: 3000, stone: 3000, gem: 300, alch: 300 },
    counts: [2, 1, 0, 0, 0, 0, 0], day: day || 1, heroId: 'zhudi', faction: 'cn',
    player: { x: 12, y: 34 }, log: []
  };
}

console.log('五城城镇系统核心测试');

ok('五座城定义齐全、名称/阵营/主题正确，且每城至少 12 座命名建筑', () => {
  assert.deepEqual(Array.from(C.TOWN_IDS), ['eg', 'cn', 'ind', 'tide', 'chrono']);
  assert.equal(C.getTownDefs().length, 5);
  for (const id of C.TOWN_IDS) {
    const town = C.TOWNS[id];
    assert.ok(town, 'missing town ' + id);
    assert.equal(town.id, id);
    assert.equal(town.faction, id);
    assert.equal(town.factionName, TOWN_NAMES[id][0]);
    assert.equal(town.name, TOWN_NAMES[id][1]);
    assert.ok(town.theme && town.theme.length >= 4);
    assert.ok(town.lore && town.lore.length >= 12);
    assert.ok(town.buildings.length >= 12, id + ' buildings=' + town.buildings.length);
    assert.ok(Array.isArray(town.landmarks) && town.landmarks.length >= 3);
    assert.equal(town.units.length, 7);
    assert.equal(town.heroes.length, 3);
    for (const name of REQUIRED_BUILDINGS[id]) {
      assert.ok(town.buildings.some(b => b.name === name), id + ' missing building ' + name);
    }
  }
});

ok('每座建筑都有完整字段；每城坐标唯一且五城布局彼此不同', () => {
  const layouts = new Set();
  for (const id of C.TOWN_IDS) {
    const town = C.TOWNS[id];
    const ids = new Set(), names = new Set(), coords = new Set();
    for (const b of town.buildings) {
      for (const key of ['id', 'name', 'faction', 'type', 'level', 'status', 'unlock', 'cost', 'upgradeCosts', 'function', 'desc', 'x', 'y', 'color', 'colorVariant', 'anim', 'art', 'maxLevel']) {
        assert.ok(key in b, b.id + ' missing field ' + key);
      }
      assert.equal(b.faction, id);
      assert.equal(b.level, 0);
      assert.equal(b.status, 'unbuilt');
      assert.ok(Number.isFinite(b.x) && b.x >= 0 && b.x <= 1, b.id + ' x out of range');
      assert.ok(Number.isFinite(b.y) && b.y >= 0 && b.y <= 1, b.id + ' y out of range');
      const xy = b.x.toFixed(5) + ',' + b.y.toFixed(5);
      assert.ok(!coords.has(xy), id + ' duplicate position ' + xy);
      coords.add(xy);
      assert.ok(!ids.has(b.id), 'duplicate building id ' + b.id);
      assert.ok(!names.has(b.name), 'duplicate building name ' + b.name);
      ids.add(b.id); names.add(b.name);
      assert.ok(C.RESOURCE_KEYS.every(k => Number.isFinite(b.cost[k]) && b.cost[k] >= 0));
      assert.equal(b.costs.build, b.cost);
      assert.equal(b.upgradeCosts.length, 2);
      assert.ok(b.upgradeCosts.every(c => C.RESOURCE_KEYS.every(k => Number.isFinite(c[k]) && c[k] >= 0)));
      assert.ok(b.upgradeCosts[1].gold > b.cost.gold && b.upgradeCosts[0].gold > b.cost.gold);
      assert.ok(b.maxLevel >= 3);
      assert.ok(typeof b.function === 'string' && b.function.length > 0);
      assert.ok(typeof b.desc === 'string' && b.desc.length > 0);
      assert.ok(typeof b.color === 'string' && /^#/.test(b.color));
      assert.ok(b.colorVariant && b.anim && b.animationHint === b.anim);
      assert.ok(b.unlock && Number.isInteger(b.unlock.hall) && b.unlock.day >= 1);
    }
    layouts.add([...coords].sort().join('|'));
  }
  assert.equal(layouts.size, 5, 'five towns must not share one layout');
});

ok('每城恰好 7 个征募建筑，与 7 个兵种一一独占映射；另有 1 酒馆/1 行会/1 城门/1 主殿', () => {
  for (const id of C.TOWN_IDS) {
    const town = C.TOWNS[id];
    const recruit = town.buildings.filter(b => b.type === 'recruit');
    assert.equal(recruit.length, 7);
    assert.equal(new Set(recruit.map(b => b.unitIndex)).size, 7);
    assert.equal(new Set(recruit.map(b => b.unitId)).size, 7);
    for (let i = 0; i < 7; i++) {
      const matching = recruit.filter(b => b.unitIndex === i);
      assert.equal(matching.length, 1, id + ' unit ' + i + ' must have exactly one building');
      const b = matching[0];
      assert.equal(b.unitId, town.units[i].id);
      assert.equal(b.weeklyBase, town.units[i].weekly);
      assert.equal(b.stockCap, town.units[i].cap);
      assert.ok(b.yieldLevels[0] < b.yieldLevels[1] && b.yieldLevels[1] < b.yieldLevels[2], 'upgrade yield should rise');
      assert.equal(b.yieldLevels[0], town.units[i].weekly);
    }
    for (const type of ['hall', 'tavern', 'guild', 'gate']) {
      assert.equal(town.buildings.filter(b => b.type === type).length, 1, id + ' ' + type + ' count');
    }
    assert.ok(town.buildings.some(b => b.type === 'landmark'));
    assert.ok(town.buildings.filter(b => b.unitId == null).length >= 5);
  }
});

ok('核心兵种数据与 window.HT_DATA.factions 对齐，英杰名取自 HT_DATA.heroes', () => {
  for (const f of HT.factions) {
    const town = C.TOWNS[f.key];
    assert.equal(town.units.length, f.units.length);
    for (let i = 0; i < 7; i++) {
      const a = town.units[i], b = f.units[i];
      assert.equal(a.id, b.id); assert.equal(a.name, b.name); assert.equal(a.weekly, b.weekly);
      assert.equal(a.cap, b.cap); assert.deepEqual(Object.assign({}, a.levels[0].cost), Object.assign({}, b.levels[0].cost));
    }
    const heroes = HT.heroes.filter(h => h.faction === f.key).slice(0, 3).map(h => h.id);
    assert.deepEqual(town.heroes.map(h => h.id), heroes);
    assert.equal(C.getHeroes(f.key).length, 3);
  }
});

ok('weekInfo 以 (gameDay-1)/7 向下取整划分周，边界正确', () => {
  assert.equal(C.weekInfo(1).week, 1); assert.equal(C.weekInfo(7).week, 1);
  assert.equal(C.weekInfo(8).week, 2); assert.equal(C.weekInfo(14).week, 2);
  assert.equal(C.weekInfo(15).week, 3); assert.equal(C.weekInfo(8).dayOfWeek, 1);
  assert.equal(C.weekInfo(14).dayOfWeek, 7); assert.equal(C.weekInfo(10).daysLeft, 4);
  assert.equal(C.weekInfo(0).week, 1);
});

ok('ensureState 为五城建立独立缺省状态，不覆盖已有军团与资源', () => {
  const p = fixture(1);
  const countsBefore = p.counts.slice();
  const resBefore = Object.assign({}, p.resources);
  const out = C.ensureState(p);
  assert.equal(out, p.courts);
  for (const id of C.TOWN_IDS) {
    const st = p.courts[id];
    assert.ok(st && typeof st === 'object');
    assert.equal(st.name, TOWN_NAMES[id][1]);
    assert.deepEqual(st.levels, {});
    assert.deepEqual(st.stock, [0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(st.garrison, [0, 0, 0, 0, 0, 0, 0]);
    assert.equal(st.lastWeek, 1);
    assert.equal(st.totalRecruited, 0);
    assert.ok(Array.isArray(st.built) && Array.isArray(st.recruited));
    assert.ok(Array.isArray(st.heroes) && Array.isArray(st.spells));
    assert.ok(st.builtWeek && typeof st.builtWeek === 'object');
  }
  assert.deepEqual(p.counts, countsBefore);
  assert.deepEqual(p.resources, resBefore);
  assert.equal(new Set(C.TOWN_IDS.map(id => p.courts[id].stock)).size, 5, 'stock arrays must not alias');
  assert.equal(new Set(C.TOWN_IDS.map(id => p.courts[id].garrison)).size, 5, 'garrison arrays must not alias');
});

ok('周产 rollover：同周幂等、跨周在旧库存上累加并封顶，不重置库存', () => {
  const p = fixture(1);
  C.ensureState(p);
  assert.equal(C.build(p, 'eg', 'eg-vault', 1).ok, true);
  p.courts.eg.stock[0] = 5;                       // 先放一点旧库存，验证“累加而非重置”
  let r = C.rollover(p, 1);
  assert.equal(r.changed, false); assert.equal(p.courts.eg.stock[0], 5);
  r = C.rollover(p, 8);
  assert.equal(r.changed, true); assert.equal(r.towns.includes('eg'), true);
  assert.equal(p.courts.eg.stock[0], 65);
  assert.equal(p.courts.eg.lastWeek, 2);
  r = C.rollover(p, 8);
  assert.equal(r.changed, false); assert.equal(p.courts.eg.stock[0], 65);
  C.rollover(p, 14);                               // 第 2 周内
  assert.equal(p.courts.eg.stock[0], 65);
  C.rollover(p, 15);                               // 第 3 周：65 + 60 = 125 → 封顶 120
  assert.equal(p.courts.eg.stock[0], 120);
  assert.equal(p.courts.eg.lastWeek, 3);
  assert.equal(p.courts.cn.stock[0], 0, '未建建筑/其他城不产兵');
  assert.equal(p.courts.cn.lastWeek, 3, '无建筑城镇也推进 lastWeek，避免补发');
});

ok('build：解锁条件与资源不足给出原因且不扣费；成功后扣定义费用并写入 levels/built/builtWeek', () => {
  const p = fixture(1);
  C.ensureState(p);
  const resBefore = Object.assign({}, p.resources);
  let r = C.build(p, 'cn', 'cn-champion', 1);
  assert.equal(r.ok, false); assert.equal(r.code, 'locked');
  assert.match(r.reason, /虎符点将台/);
  assert.deepEqual(p.resources, resBefore);
  assert.equal(p.courts.cn.levels['cn-champion'], undefined);

  const hall = C.getBuildingDef('cn', 'cn-hall');
  r = C.build(p, 'cn', 'cn-hall', 1);
  assert.equal(r.ok, true); assert.equal(r.level, 1);
  assert.equal(p.resources.gold, resBefore.gold - hall.cost.gold);
  assert.equal(p.resources.wood, resBefore.wood - hall.cost.wood);
  assert.equal(p.courts.cn.levels['cn-hall'], 1);
  assert.ok(p.courts.cn.built.includes('cn-hall'));
  assert.equal(p.courts.cn.builtWeek['cn-hall'], 1);
  assert.equal(C.build(p, 'cn', 'cn-hall', 1).code, 'already-built');
  assert.equal(C.build(p, 'cn', 'cn-inn', 1).code, 'daily-build-used', '同一城镇同一天不能再建造');
  assert.equal(C.upgrade(p, 'cn', 'cn-hall', 1).code, 'daily-build-used', '建造后同一天也不能升级');
  assert.equal(C.getBuildingState(p, 'cn', 'cn-inn', 1).canBuild, false, '每日限额应反映到建筑状态');

  const poor = fixture(1);
  poor.resources.gold = 0; poor.resources.wood = 0; poor.resources.stone = 0; poor.resources.gem = 0; poor.resources.alch = 0;
  C.ensureState(poor);
  const pr = C.build(poor, 'cn', 'cn-hall', 1);
  assert.equal(pr.ok, false); assert.equal(pr.code, 'insufficient-resources');
  assert.match(pr.reason, /金币还差/);
  assert.equal(poor.courts.cn.levels['cn-hall'], undefined);
});

ok('upgrade：按升级费用表扣款并提高周产；主殿升到 2 级解锁高阶兵种建筑', () => {
  const p = fixture(1);
  C.ensureState(p);
  const vault = C.getBuildingDef('eg', 'eg-vault');
  assert.equal(C.build(p, 'eg', 'eg-vault', 1).ok, true);
  const res0 = Object.assign({}, p.resources);
  const r1 = C.upgrade(p, 'eg', 'eg-vault', 2);
  assert.equal(r1.ok, true); assert.equal(r1.level, 2);
  assert.equal(p.courts.eg.levels['eg-vault'], 2);
  assert.equal(p.resources.gold, res0.gold - vault.upgradeCosts[0].gold);
  assert.equal(p.resources.stone, res0.stone - vault.upgradeCosts[0].stone);
  assert.equal(C.weeklyFor('eg', 'eg-vault', 1), 60);
  assert.equal(C.weeklyFor('eg', 'eg-vault', 2), 90);
  assert.equal(C.getBuildingState(p, 'eg', 'eg-vault', 1).weeklyProduction, 90);
  C.rollover(p, 8);
  assert.equal(p.courts.eg.stock[0], 90, '升级后的下一周应按 1.5 倍周产入库');
  assert.equal(C.upgrade(p, 'eg', 'eg-vault', 8).ok, true);
  assert.equal(C.weeklyFor('eg', 'eg-vault', 3), 120);
  const maxRes = Object.assign({}, p.resources);
  const rMax = C.upgrade(p, 'eg', 'eg-vault', 8);
  assert.equal(rMax.ok, false); assert.equal(rMax.code, 'max-level');
  assert.deepEqual(p.resources, maxRes, '满级失败不应扣费');

  const q = fixture(1);
  C.ensureState(q);
  const champion = C.getBuildingDef('cn', 'cn-champion');
  assert.equal(C.getBuildingState(q, 'cn', 'cn-champion', 1).canBuild, false);
  assert.equal(C.build(q, 'cn', 'cn-hall', 1).ok, true);
  assert.equal(C.upgrade(q, 'cn', 'cn-hall', 1).code, 'daily-build-used', '升级与建造共用每日 1 次');
  assert.equal(C.upgrade(q, 'cn', 'cn-hall', 2).ok, true);
  assert.equal(C.getBuildingState(q, 'cn', 'cn-hall', 2).level, 2);
  const unlockNow = C.getBuildingState(q, 'cn', 'cn-champion', 3);
  assert.equal(unlockNow.unlockReason, null);
  assert.equal(unlockNow.canBuild, true);
  const resQ = Object.assign({}, q.resources);
  const rb = C.build(q, 'cn', 'cn-champion', 3);
  assert.equal(rb.ok, true, rb.reason);
  assert.equal(q.resources.gold, resQ.gold - champion.cost.gold);
  assert.equal(q.courts.cn.levels['cn-champion'], 1);
});

ok('recruit：库存转驻军、按兵种 defs 扣资源、不改变英雄 counts；库存不足时失败且无副作用', () => {
  const p = fixture(1);
  C.ensureState(p);
  assert.equal(C.build(p, 'eg', 'eg-vault', 1).ok, true);
  const locked = C.recruit(fixture(1), 'eg', 6, 1, 1);
  assert.equal(locked.ok, false); assert.equal(locked.code, 'locked');
  C.rollover(p, 8);
  const st = p.courts.eg;
  assert.equal(st.stock[0], 60);
  const resBefore = Object.assign({}, p.resources), countsBefore = p.counts.slice();
  const unit = C.TOWNS.eg.units[0];
  const r = C.recruit(p, 'eg', 0, 3, 8);
  assert.equal(r.ok, true, r.reason);
  assert.equal(st.stock[0], 57);
  assert.equal(st.garrison[0], 3);
  assert.equal(st.totalRecruited, 3);
  assert.equal(st.recruited.length, 1);
  assert.deepEqual(st.recruited[0], { day: 8, week: 2, unitIndex: 0, count: 3 });
  assert.deepEqual(p.counts, countsBefore, '征募只能进城镇驻军，不得改变英雄军团');
  assert.equal(p.resources.gold, resBefore.gold - unit.levels[0].cost.gold * 3);
  assert.equal(p.resources.wood, resBefore.wood);

  const resNow = Object.assign({}, p.resources), stockNow = st.stock[0], totalNow = st.totalRecruited;
  const fail = C.recruit(p, 'eg', 0, 999, 8);
  assert.equal(fail.ok, false); assert.equal(fail.code, 'insufficient-stock');
  assert.deepEqual(p.resources, resNow); assert.equal(st.stock[0], stockNow); assert.equal(st.totalRecruited, totalNow);
  assert.equal(C.getMaxRecruitable(p, 'eg', 0, 8), Math.min(57, Math.floor(p.resources.gold / unit.levels[0].cost.gold)));
});

ok('heroTransfer：不在城必须拒绝；toHero 只从驻军调入 counts，toTown 可存回，超额不扣', () => {
  const p = fixture(1);
  C.ensureState(p);
  C.build(p, 'eg', 'eg-vault', 1);
  C.rollover(p, 8);
  C.recruit(p, 'eg', 0, 3, 8);
  const st = p.courts.eg;
  const countsBefore = p.counts.slice();
  let r = C.heroTransfer(p, 'eg', 'toHero', 0, 2);
  assert.equal(r.ok, false); assert.equal(r.code, 'not-at-town');
  assert.deepEqual(p.counts, countsBefore); assert.equal(st.garrison[0], 3);

  p.inTownId = 'eg';
  r = C.heroTransfer(p, 'eg', 'toHero', 0, 2);
  assert.equal(r.ok, true, r.reason);
  assert.equal(st.garrison[0], 1); assert.equal(p.counts[0], countsBefore[0] + 2);
  r = C.heroTransfer(p, 'eg', 'toHero', 0, 5);
  assert.equal(r.ok, false); assert.equal(r.code, 'insufficient-garrison');
  assert.equal(st.garrison[0], 1); assert.equal(p.counts[0], countsBefore[0] + 2);

  r = C.heroTransfer(p, 'eg', 'toTown', 0, 1);
  assert.equal(r.ok, true); assert.equal(p.counts[0], countsBefore[0] + 1); assert.equal(st.garrison[0], 2);
  r = C.heroTransfer(p, 'eg', 'toTown', 0, 99);
  assert.equal(r.ok, false); assert.equal(r.code, 'insufficient-army');
  assert.equal(p.counts[0], countsBefore[0] + 1); assert.equal(st.garrison[0], 2);

  // 另一城即使驻军再多，也不能在本城调用；player.townId 直接在城同样有效
  r = C.heroTransfer(p, 'cn', 'toHero', 0, 1);
  assert.equal(r.ok, false); assert.equal(r.code, 'not-at-town');
  p.player.townId = 'eg';
  r = C.heroTransfer(p, 'eg', 'toHero', 0, 1);
  assert.equal(r.ok, true, r.reason);
  assert.equal(p.counts[0], countsBefore[0] + 2); assert.equal(st.garrison[0], 1);
  p.player.townId = 'cn'; p.inTownId = 'cn';
  r = C.heroTransfer(p, 'eg', 'toHero', 0, 1);
  assert.equal(r.ok, false); assert.equal(r.code, 'not-at-town');
});

ok('五城状态与驻军彼此独立：同兵种在不同城分别生产、征募互不影响', () => {
  const p = fixture(1);
  C.ensureState(p);
  assert.equal(C.build(p, 'eg', 'eg-vault', 1).ok, true);
  assert.equal(C.build(p, 'cn', 'cn-village', 1).ok, true);
  assert.equal(p.courts.eg.levels['eg-vault'], 1);
  assert.equal(p.courts.cn.levels['cn-village'], 1);
  assert.equal(p.courts.cn.levels['eg-vault'], undefined);
  C.rollover(p, 8);
  assert.equal(p.courts.eg.stock[0], 60);
  assert.equal(p.courts.cn.stock[0], 60);
  const cnStockBefore = p.courts.cn.stock.slice(), cnGarrisonBefore = p.courts.cn.garrison.slice();
  assert.equal(C.recruit(p, 'eg', 0, 2, 8).ok, true);
  assert.equal(p.courts.eg.stock[0], 58);
  assert.equal(p.courts.eg.garrison[0], 2);
  assert.deepEqual(p.courts.cn.stock, cnStockBefore);
  assert.deepEqual(p.courts.cn.garrison, cnGarrisonBefore);
  assert.equal(p.courts.tide.levels['eg-vault'], undefined);
  assert.equal(p.courts.tide.stock[0], 0);
  assert.notEqual(p.courts.eg.stock, p.courts.cn.stock);
  assert.notEqual(p.courts.eg.garrison, p.courts.cn.garrison);
});

ok('魔法行会 5 项秘术按金币学习并持久化；酒馆可招募/切换三英杰且不改变 counts', () => {
  const p = fixture(1);
  C.ensureState(p);
  assert.equal(C.getSpells('cn').length, 5);
  assert.equal(C.learnSpell(p, 'cn', 'cn-spell-1').ok, false, '未建行会不可学习');
  assert.equal(C.build(p, 'cn', 'cn-hall', 1).ok, true);
  const g = C.getBuildingDef('cn', 'cn-guild');
  assert.equal(C.build(p, 'cn', 'cn-guild', 2).ok, true);
  const goldBefore = p.resources.gold;
  const lr = C.learnSpell(p, 'cn', 'cn-spell-1');
  assert.equal(lr.ok, true, lr.reason);
  assert.equal(p.resources.gold, goldBefore - C.getSpells('cn')[0].cost.gold);
  assert.ok(p.courts.cn.spells.includes('cn-spell-1'));
  assert.equal(C.learnSpell(p, 'cn', 'cn-spell-1').code, 'already-learned');
  assert.equal(C.getSpellInfo(p, 'cn', 'cn-spell-1').learned, true);

  const t = C.getBuildingDef('cn', 'cn-inn');
  assert.equal(C.hireHero(p, 'cn', 'machao').ok, false, '未建酒馆不可招募英杰');
  assert.equal(C.build(p, 'cn', 'cn-inn', 3).ok, true);
  const countsBefore = p.counts.slice(), gold2 = p.resources.gold;
  const hr = C.hireHero(p, 'cn', 'machao');
  assert.equal(hr.ok, true, hr.reason);
  assert.equal(p.resources.gold, gold2 - C.HERO_COST.gold);
  assert.ok(p.courts.cn.heroes.includes('machao'));
  assert.deepEqual(p.counts, countsBefore, '切换/招募英杰不应修改英雄军团计数');
  assert.equal(C.activateHero(p, 'cn', 'machao').ok, true);
  assert.equal(p.heroId, 'machao');
  assert.equal(C.activateHero(p, 'cn', 'wolong').code, 'not-hired');
  assert.equal(C.hireHero(p, 'cn', 'machao').code, 'already-current');
  assert.equal(C.activateHero(p, 'cn', 'zhudi').ok, true, '初始主将应一直保留在英杰录中，可切回');
  assert.equal(p.heroId, 'zhudi');
  assert.ok(g && t && g.cost.gold > 0 && t.cost.gold > 0);
});

ok('JSON 存档往返稳定；ensureState 不清空持久化内容，同周 rollover 仍幂等', () => {
  const p = fixture(1);
  C.ensureState(p);
  C.build(p, 'eg', 'eg-vault', 1);
  C.build(p, 'cn', 'cn-hall', 1);
  C.build(p, 'cn', 'cn-inn', 2);
  C.rollover(p, 8);
  C.recruit(p, 'eg', 0, 2, 8);
  p.inTownId = 'eg';
  C.heroTransfer(p, 'eg', 'toHero', 0, 1);
  C.hireHero(p, 'cn', 'machao');
  C.activateHero(p, 'cn', 'machao');
  const json = JSON.stringify(p);
  const restored = JSON.parse(json);
  C.ensureState(restored);
  assert.equal(JSON.stringify(restored), json, 'roundtrip JSON 必须稳定');
  assert.deepEqual(restored, p);
  assert.equal(restored.courts.eg.levels['eg-vault'], 1);
  assert.equal(restored.courts.eg.stock[0], 58);
  assert.equal(restored.courts.eg.garrison[0], 1);
  assert.equal(restored.courts.eg.totalRecruited, 2);
  assert.equal(restored.counts[0], p.counts[0]);
  assert.equal(restored.heroId, 'machao');
  const r = C.rollover(restored, 8);
  assert.equal(r.changed, false);
  assert.equal(JSON.stringify(restored), json, '同周 rollover 不应改变序列化结果');
  // 原对象上再 ensureState 也不会丢数据
  C.ensureState(p);
  assert.equal(JSON.stringify(p), json);
});

ok('核心不依赖系统时钟 / 定时器产生周产（纯 game-day 计算）', () => {
  assert.equal(/Date\.now|new Date\s*\(|performance\.now|setInterval\s*\(|setTimeout\s*\(/.test(CORE_SOURCE), false);
  const p = fixture(1);
  C.ensureState(p);
  C.build(p, 'eg', 'eg-vault', 1);
  const a = JSON.stringify(p);
  const r = C.rollover(p, 7);
  assert.equal(r.changed, false);
  assert.equal(JSON.stringify(p), a, '同一周内反复调用不产生库存');
});

console.log('全部 ' + passed + ' 组五城城镇系统测试通过。');
