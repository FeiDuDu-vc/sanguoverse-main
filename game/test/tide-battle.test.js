/* 汐海战棋 · 潮汐战术核心回归测试
 * 运行：node test/tide-battle.test.js
 */
'use strict';

const assert = require('node:assert/strict');
const C = require('../public/js/tide-battle-core.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (err) {
    failed++;
    console.error('  ✗ ' + name);
    console.error(err && err.stack ? err.stack : err);
  }
}

function baseOptions(overrides) {
  return Object.assign({
    heroId: 'lanxi', faction: 'tide', enemyFaction: 'eg',
    playerCounts: [1, 0, 0, 0, 0, 0, 0], enemyCounts: [1, 0, 0, 0, 0, 0, 0],
    seed: 5, terrainTheme: 'reef', difficulty: 'normal'
  }, overrides || {});
}

function paintTile(b, x, y, type) {
  const t = C.tileAt(b, x, y);
  const d = C.TERRAIN[type];
  t.type = type; t.terrain = type; t.name = d.name; t.glyph = d.glyph;
  t.cost = d.cost; t.blocked = d.blocked; t.desc = d.desc;
  t.combat = Object.assign({}, d.combat);
}

function paintAll(b, type) {
  for (const t of b.grid.tiles) paintTile(b, t.x, t.y, type);
}

// Empty sand board with only the units a test asks for. Keeps all movement/combat math easy to read.
function sandBattle(overrides) {
  const b = C.createBattle(baseOptions(overrides));
  paintAll(b, 'sand');
  return b;
}

function place(b, uid, x, y) {
  const u = C.getUnit(b, uid);
  assert.ok(u, 'missing unit ' + uid);
  u.pos = { x, y };
  return u;
}

function forceActive(b, uid) {
  assert.equal(b.ended, false, 'forceActive cannot be used on an ended battle');
  const u = C.getUnit(b, uid);
  assert.ok(u && u.alive, 'forceActive needs a live unit');
  b.activeUid = uid;
  b.activeSide = u.side;
  b.phase = u.side + '-turn';
  b.queue = [uid].concat(b.queue.filter(id => id !== uid && C.getUnit(b, id) && C.getUnit(b, id).alive));
  u.moved = false; u.acted = false; u.waited = false;
  if (u.status) u.status.defending = false;
  return u;
}

function endCurrentTurn(b) {
  const u = C.getActiveUnit(b);
  assert.ok(u, 'there must be an active unit to end a turn');
  let r = C.defendUnit(b, u.uid);
  if (!r.ok) r = C.skipUnit(b, u.uid);
  if (!r.ok) r = C.waitUnit(b, u.uid);
  assert.equal(r.ok, true, 'unable to end turn for ' + u.uid + ': ' + r.error);
  return r;
}

function finishToNextRound(b) {
  const start = b.round;
  let guard = 0;
  while (!b.ended && b.round === start && guard++ < 100) endCurrentTurn(b);
  assert.equal(b.round, start + 1, 'battle should have reached the next round');
  return b.round;
}

console.log('汐海战棋 · 潮汐战术核心测试');

test('六边形坐标：odd-r 偏移、15×11=165 格、邻居对称且最多 6 个', () => {
  const g = C.generateGrid(42, 'reef');
  assert.equal(g.length, 165);
  assert.equal(C.COLS * C.ROWS, 165);
  assert.equal(new Set(g.map(t => t.key)).size, 165);
  assert.equal(g.filter(t => t.x === 14).length, 11);
  assert.equal(C.neighbors(7, 5).length, 6);
  assert.equal(C.neighbors(0, 0).length, 2);
  const odd = C.neighbors(2, 1).map(p => p.x + ',' + p.y).sort();
  assert.deepEqual(odd, ['1,1', '2,0', '2,2', '3,0', '3,1', '3,2']);
  for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) {
    const ns = C.neighbors(x, y);
    assert.ok(ns.length <= 6);
    for (const p of ns) {
      assert.ok(C.neighbors(p.x, p.y).some(q => q.x === x && q.y === y), 'neighbour relation must be symmetric');
    }
  }
  assert.equal(C.hexDistance({ x: 0, y: 0 }, { x: 1, y: 0 }), 1);
  assert.equal(C.hexDistance({ x: 1, y: 0 }, { x: 1, y: 1 }), 1);
  assert.equal(C.hexDistance({ x: 2, y: 1 }, { x: 3, y: 2 }), 1);
  assert.equal(C.hexDistance({ x: 0, y: 0 }, { x: 14, y: 10 }), 19);
});

test('八种地形全部生成；同种子可复现、异种子会变化，且部署区与潮汐通道可通行', () => {
  const a = C.generateGrid('seed-A', 'reef');
  const again = C.generateGrid('seed-A', 'reef');
  const other = C.generateGrid('seed-B', 'reef');
  assert.deepEqual(a, again);
  assert.notDeepEqual(a.map(t => t.type), other.map(t => t.type));
  assert.notDeepEqual(C.generateGrid('seed-A', 'ruins').map(t => t.type), a.map(t => t.type));
  for (const theme of C.THEME_ORDER) {
    for (let seed = 0; seed < 12; seed++) {
      const grid = C.generateGrid(seed, theme);
      const counts = {};
      for (const t of grid) {
        counts[t.type] = (counts[t.type] || 0) + 1;
        if (t.x <= 2 || t.x >= 12 || [4, 5, 6].includes(t.y)) assert.equal(t.blocked, false, 'deployment / tide lane must stay passable');
      }
      for (const type of C.TYPES) assert.ok(counts[type] > 0, theme + ' seed ' + seed + ' missing ' + type);
    }
  }
});

test('地形移动消耗与攻防修正表：深水/岩石阻挡，其余为指定消耗', () => {
  assert.deepEqual(
    Object.fromEntries(C.TYPES.map(t => [t, C.TERRAIN[t].cost])),
    { sand: 1, forest: 2, hills: 2, shallow: 2, deep: 99, ruin: 1, rock: 99, wreck: 1 }
  );
  assert.equal(C.TERRAIN.deep.blocked, true);
  assert.equal(C.TERRAIN.rock.blocked, true);
  for (const t of C.TYPES) {
    if (t !== 'deep' && t !== 'rock') assert.equal(C.TERRAIN[t].blocked, false);
  }
  assert.equal(C.TERRAIN.forest.combat.defMod, 1);
  assert.equal(C.TERRAIN.ruin.combat.atkPct, 0.12);
  assert.equal(C.TERRAIN.wreck.combat.defMod, 2);
  assert.ok(C.TERRAIN.forest.combat.rangedPct < 0);
  assert.ok(C.TERRAIN.hills.combat.rangedPct > 0);
  assert.ok(C.TERRAIN.shallow.combat.atkPct < 0);
});

test('可达范围使用 Dijkstra 计费：森林耗 2，深水/岩石永不可达，超预算不可达', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 12, 10);
  // A single narrow sand/forest corridor through the otherwise blocked map.
  for (const t of b.grid.tiles) paintTile(b, t.x, t.y, 'deep');
  for (const x of [2, 3, 4, 5, 6]) paintTile(b, x, 5, 'sand');
  paintTile(b, 3, 5, 'forest');
  paintTile(b, 4, 5, 'rock'); // blocked obstacle: the sandy detour below is required
  paintTile(b, 4, 6, 'sand');
  paintTile(b, 5, 6, 'sand');
  paintTile(b, 6, 6, 'sand');
  paintTile(b, 5, 5, 'sand');
  p.movement = 5;
  p.speed = 5;
  place(b, 'enemy-0', 14, 10); // parked in the far corner, off the corridor
  const cells = C.reachable(b, p.uid);
  const byKey = new Map(cells.map(c => [c.x + ',' + c.y, c]));
  assert.ok(byKey.has('2,5') && byKey.get('2,5').cost === 0);
  assert.equal(byKey.get('3,5').cost, 2, 'forest costs 2');
  assert.equal(byKey.has('4,5'), false, 'rock is blocked');
  assert.equal(byKey.get('4,6').cost, 3, 'sand detour 3 from start');
  assert.equal(byKey.get('5,6').cost, 4);
  assert.equal(byKey.get('6,6').cost, 5);
  assert.equal(byKey.has('7,6'), false, 'would cost 6 > movement 5');
  for (const c of cells) {
    const t = C.tileAt(b, c.x, c.y);
    assert.equal(t.blocked, false, 'blocked tile appeared in reachable');
    assert.ok(c.cost <= 5);
    assert.equal(c.path[0].x + ',' + c.path[0].y, '2,5');
    assert.equal(c.path[c.path.length - 1].x + ',' + c.path[c.path.length - 1].y, c.x + ',' + c.y);
    for (const step of c.path) assert.equal(C.tileAt(b, step.x, step.y).blocked, false);
  }
  assert.equal(C.findPath(b, p.uid, { x: 6, y: 6 }).length, 5);
  assert.equal(C.findPath(b, p.uid, { x: 4, y: 5 }), null);
});

test('占据阻挡：单位不能穿过或停在其他存活单位所在格', () => {
  const b = sandBattle({ playerCounts: [1, 0, 0, 0, 0, 0, 0], enemyCounts: [1, 0, 0, 0, 0, 0, 0] });
  const p = place(b, 'player-0', 2, 5);
  place(b, 'enemy-0', 4, 5);
  p.movement = 6;
  for (const t of b.grid.tiles) paintTile(b, t.x, t.y, 'sand');
  // turn the rest of row 5 and its approaches into water, making the enemy the only gate
  for (let x = 3; x <= 7; x++) for (let y = 4; y <= 6; y++) paintTile(b, x, y, 'deep');
  paintTile(b, 3, 5, 'sand'); paintTile(b, 4, 5, 'sand'); paintTile(b, 5, 5, 'sand'); paintTile(b, 7, 5, 'sand');
  const keys = new Set(C.reachable(b, p.uid).map(c => c.x + ',' + c.y));
  assert.equal(keys.has('3,5'), true);
  assert.equal(keys.has('4,5'), false, 'enemy-occupied cell cannot be a destination');
  assert.equal(keys.has('5,5'), false, 'cannot path through an occupied cell');
  assert.equal(keys.has('7,5'), false);
  assert.equal(C.moveUnit(b, p.uid, { x: 4, y: 5 }).ok, false);
  assert.equal(C.findPath(b, p.uid, { x: 5, y: 5 }), null);
});

test('单位状态独立于兵种数据：原始索引、数量/总生命分离、完整战斗字段', () => {
  const b = sandBattle({ playerCounts: [3, 0, 2, 0, 0, 0, 0], enemyCounts: [0, 0, 0, 4, 0, 0, 0] });
  const live = b.units.filter(u => u.alive);
  assert.deepEqual(live.map(u => u.uid).sort(), ['enemy-3', 'player-0', 'player-2']);
  for (const u of b.units) {
    assert.ok(u.index >= 0 && u.index <= 6);
    assert.equal(u.uid, u.side + '-' + u.index);
    for (const k of ['count', 'hpPerUnit', 'hpTotal', 'maxHpTotal', 'atk', 'def', 'minDmg', 'maxDmg', 'speed', 'movement', 'range', 'ammo', 'retaliations', 'status', 'buffs', 'alive', 'pos', 'special']) {
      assert.ok(k in u, 'unit missing ' + k);
    }
    assert.equal(u.hpTotal, u.count * u.hpPerUnit);
    assert.equal(u.maxHpTotal, u.initialCount * u.hpPerUnit);
    assert.ok(u.maxDmg >= u.minDmg && u.minDmg >= 1);
  }
  assert.equal(C.getUnit(b, 'player-2').ranged, true);
  assert.equal(C.getUnit(b, 'player-2').maxAmmo, 4);
  assert.equal(C.getUnit(b, 'player-0').maxAmmo, 0);
  assert.equal(C.getUnit(b, 'player-0').pos.x <= 2, true);
  assert.equal(C.getUnit(b, 'enemy-3').pos.x >= 12, true);
  assert.equal(C.getUnit(b, 'enemy-0').alive, false, 'count 0 means no unit');
  const before = C.getUnit(b, 'player-0').atk;
  C.getUnit(b, 'player-0').atk += 7;
  assert.equal(C.getUnit(b, 'player-2').atk, 5, 'unit stats are not shared');
});

test('先移动后攻击；已行动/已移动后不能重复行动或改用其他动作', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 4, 5);
  p.movement = 4;
  assert.equal(b.activeUid, 'player-0');
  const dest = C.reachable(b, p.uid).find(c => c.x === 3 && c.y === 5);
  assert.ok(dest && dest.cost === 1);
  const mv = C.moveUnit(b, p.uid, { x: 3, y: 5 });
  assert.equal(mv.ok, true);
  assert.deepEqual(p.pos, { x: 3, y: 5 });
  assert.equal(p.moved, true);
  assert.equal(C.moveUnit(b, p.uid, { x: 3, y: 6 }).ok, false, 'cannot move twice');
  assert.equal(C.waitUnit(b, p.uid).ok, false, 'cannot wait after moving');
  assert.equal(C.defendUnit(b, p.uid).ok, false, 'cannot defend after moving');
  assert.equal(C.useSpell(b, p.uid, 'bolt', e.uid).ok, false, 'cannot cast after moving');
  const modes = C.getAttackModes(b, p.uid, e.uid);
  assert.deepEqual(modes, ['melee']);
  const pv = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.equal(pv.valid, true);
  const beforeHp = e.hpTotal;
  const hpBefore = p.hpTotal;
  const res = C.attack(b, p.uid, e.uid, { mode: 'melee', roll: 'max' });
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'melee');
  assert.equal(e.hpTotal, beforeHp - res.damage);
  assert.ok(p.acted === true);
  assert.equal(b.round, 1);
  assert.equal(b.activeUid, 'enemy-0', 'turn passes after attack');
  assert.equal(C.attack(b, p.uid, e.uid).ok, false, 'no double submit');
  assert.equal(b.activeUid, 'enemy-0');
  assert.ok(p.hpTotal < hpBefore, 'adjacent melee target retaliates');
});

test('伤害随数量、攻防差变化，并保持 min–max 范围与可预测性', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 5, 5);
  const base = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.equal(base.ok, true);
  assert.equal(base.valid, false, 'preview still works for forecasting out-of-range melee');
  assert.ok(base.max >= base.min && base.min >= 1);
  p.count = 4; p.hpTotal = 36;
  const strongerStack = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(strongerStack.min > base.min * 2 && strongerStack.max > base.max * 2, 'damage scales with stack size');
  p.count = 1; p.hpTotal = 9;
  p.atk = 9;
  const highAtk = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(highAtk.max > base.max, 'higher attack raises damage');
  e.def = 12;
  const highDef = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(highDef.max < highAtk.max, 'higher defense lowers damage');
  assert.equal(highDef.min, Math.max(1, Math.round(highDef.min)));
  assert.equal(base.killsMin, 0);
  assert.ok(base.killsMax >= base.killsMin);
});

test('地形战斗修正生效：遗迹增攻、森林/沉船增防、浅水减攻、丘陵增强远程', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 3, 5);
  paintTile(b, 2, 5, 'sand'); paintTile(b, 3, 5, 'sand');
  p.count = 20; p.hpTotal = 180;
  const base = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  paintTile(b, 2, 5, 'ruin');
  const ruin = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(ruin.max > base.max && ruin.attackPct > 0);
  paintTile(b, 2, 5, 'sand'); paintTile(b, 3, 5, 'forest');
  const forest = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(forest.max < base.max && forest.defenseFlat >= 1);
  paintTile(b, 3, 5, 'wreck');
  const wreck = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(wreck.max < base.max);
  paintTile(b, 2, 5, 'shallow'); paintTile(b, 3, 5, 'sand');
  const shallow = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(shallow.max < base.max);
  const rangedBattle = sandBattle({ playerCounts: [0, 0, 1, 0, 0, 0, 0], enemyCounts: [10, 0, 0, 0, 0, 0, 0] });
  const r = place(rangedBattle, 'player-2', 2, 5);
  const t = place(rangedBattle, 'enemy-0', 6, 5); // distance 4
  paintTile(rangedBattle, 2, 5, 'sand'); paintTile(rangedBattle, 6, 5, 'sand');
  const flat = C.previewDamage(rangedBattle, r.uid, t.uid, { mode: 'ranged' });
  paintTile(rangedBattle, 2, 5, 'hills');
  const hills = C.previewDamage(rangedBattle, r.uid, t.uid, { mode: 'ranged' });
  assert.ok(hills.max > flat.max, 'hills high ground improves ranged damage');
});

test('击杀按剩余总生命用 ceil(hpTotal/hpPerUnit) 计算，count 与 hpTotal 保持独立', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 3, 5);
  p.count = 5; p.hpTotal = 45; p.atk = 10;
  e.count = 3; e.hpTotal = 27; e.hpPerUnit = 9; e.maxHpTotal = 27;
  const pv = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.equal(pv.killsMin, 3 - Math.ceil(Math.max(0, 27 - pv.min) / 9));
  assert.equal(pv.killsMax, 3 - Math.ceil(Math.max(0, 27 - pv.max) / 9));
  const res = C.attack(b, p.uid, e.uid, { mode: 'melee', roll: 'max' });
  assert.equal(res.ok, true);
  assert.equal(e.hpTotal, 27 - res.damage);
  assert.ok(e.hpTotal > 0 && e.hpTotal % 9 !== 0, 'test should leave a partial last unit');
  assert.equal(e.count, Math.ceil(e.hpTotal / e.hpPerUnit));
  assert.equal(res.kills, 3 - e.count);
  assert.notEqual(e.count, e.hpTotal);
});

test('近战反击消耗每回合次数；同一目标本回合不能再次反击', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 3, 5);
  p.count = 20; p.hpTotal = 180;
  e.count = 10; e.hpTotal = 90;
  const pv = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.equal(pv.retaliation, true, 'melee preview warns about retaliation');
  assert.ok(pv.retaliationPreview && pv.retaliationPreview.max >= pv.retaliationPreview.min);
  const hpBefore = p.hpTotal;
  const res = C.attack(b, p.uid, e.uid, { mode: 'melee', roll: 'avg' });
  assert.equal(res.ok, true);
  assert.ok(res.retaliation && res.retaliation.damage > 0);
  assert.equal(e.retaliations, 0);
  assert.ok(p.hpTotal < hpBefore);
  assert.equal(C.previewDamage(b, p.uid, e.uid, { mode: 'melee' }).retaliation, false, 'exhausted retaliation no longer shows risk');
  forceActive(b, p.uid);
  const res2 = C.attack(b, p.uid, e.uid, { mode: 'melee', roll: 'avg' });
  assert.equal(res2.ok, true);
  assert.equal(res2.retaliation, null);
  assert.equal(e.retaliations, 0);
});

test('远程消耗弹药、远程攻击不受反击；弹药耗尽后远距无法射击，贴身后仍可近战', () => {
  const b = sandBattle({ playerCounts: [0, 0, 1, 0, 0, 0, 0], enemyCounts: [20, 0, 0, 0, 0, 0, 0] });
  const r = place(b, 'player-2', 2, 5);
  const e = place(b, 'enemy-0', 6, 5);
  assert.equal(r.ranged, true);
  assert.equal(C.hexDistance(r.pos, e.pos), 4);
  r.ammo = 1;
  const pv = C.previewDamage(b, r.uid, e.uid);
  assert.equal(pv.mode, 'ranged');
  assert.equal(pv.valid, true);
  const eRet = e.retaliations;
  const res = C.attack(b, r.uid, e.uid, { roll: 'avg' });
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'ranged');
  assert.equal(r.ammo, 0);
  assert.equal(res.retaliation, null);
  assert.equal(e.retaliations, eRet);
  forceActive(b, r.uid);
  const empty = C.attack(b, r.uid, e.uid, { roll: 'avg' });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /弹药/);
  assert.equal(e.hpTotal < e.maxHpTotal, true);
  place(b, 'enemy-0', 3, 5);
  assert.deepEqual(C.getAttackModes(b, r.uid, e.uid), ['melee']);
  const melee = C.attack(b, r.uid, e.uid, { roll: 'avg' });
  assert.equal(melee.ok, true);
  assert.equal(melee.mode, 'melee');
  assert.ok(melee.retaliation && melee.retaliation.damage > 0);
});

test('防御使防御 +3、受伤 -25%，并在该单位下一次行动开始时解除', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 3, 5);
  p.count = 20; p.hpTotal = 180; e.count = 20; e.hpTotal = 180;
  const base = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  forceActive(b, e.uid);
  const def = C.defendUnit(b, e.uid);
  assert.equal(def.ok, true);
  assert.equal(e.status.defending, true);
  assert.equal(e.acted, true);
  assert.equal(b.activeUid, 'player-0');
  const guarded = C.previewDamage(b, p.uid, e.uid, { mode: 'melee' });
  assert.ok(guarded.max < base.max && guarded.min <= base.min);
  assert.equal(guarded.defenseFlat, base.defenseFlat + 3);
  const hit = C.attack(b, p.uid, e.uid, { mode: 'melee', roll: 'avg' });
  assert.equal(hit.ok, true);
  assert.ok(hit.damage <= guarded.max, 'guard must reduce actual damage');
  assert.equal(b.round, 2);
  assert.equal(b.activeUid, 'player-0');
  assert.equal(e.status.defending, false, 'guard expires when its next turn begins');
});

test('待机只能一次：同一个回合影到队尾，再轮到时不能再待机，下一回合重置', () => {
  const b = sandBattle({ playerCounts: [1, 1, 0, 0, 0, 0, 0], enemyCounts: [1, 0, 0, 0, 0, 0, 0] });
  place(b, 'player-0', 2, 5); place(b, 'player-1', 2, 6); place(b, 'enemy-0', 10, 10);
  assert.deepEqual(b.queue, ['player-0', 'enemy-0', 'player-1']);
  const w = C.waitUnit(b, 'player-0');
  assert.equal(w.ok, true);
  assert.equal(b.round, 1);
  assert.deepEqual(b.queue, ['enemy-0', 'player-1', 'player-0']);
  assert.equal(b.activeUid, 'enemy-0');
  C.defendUnit(b, 'enemy-0');
  C.defendUnit(b, 'player-1');
  assert.equal(b.round, 1);
  assert.equal(b.activeUid, 'player-0');
  assert.equal(C.getUnit(b, 'player-0').waited, true);
  assert.equal(C.getUnit(b, 'player-0').acted, false);
  assert.equal(C.waitUnit(b, 'player-0').ok, false, 'cannot wait twice in one round');
  C.defendUnit(b, 'player-0');
  assert.equal(b.round, 2);
  assert.equal(C.getUnit(b, 'player-0').waited, false);
  assert.equal(b.activeUid, 'player-0');
});

test('英雄法术消耗法力与单位行动；加速影响下一回合按有效速度排序，并在 2 回合后消退', () => {
  const b = sandBattle({ playerCounts: [1, 0, 0, 1, 0, 0, 0], enemyCounts: [1, 0, 0, 0, 0, 0, 0] });
  place(b, 'player-0', 2, 5); place(b, 'player-3', 1, 5); place(b, 'enemy-0', 10, 10);
  assert.equal(b.activeUid, 'player-0');
  assert.equal(C.effectiveSpeed(C.getUnit(b, 'player-3')), 5);
  const manaBefore = b.heroes.player.mana;
  const r = C.useSpell(b, 'player-0', 'haste', 'player-3');
  assert.equal(r.ok, true);
  assert.equal(b.heroes.player.mana, manaBefore - 3);
  assert.equal(C.getUnit(b, 'player-0').acted, true);
  assert.equal(C.effectiveSpeed(C.getUnit(b, 'player-3')), 7);
  assert.equal(C.effectiveMovement(C.getUnit(b, 'player-3')), 7);
  assert.equal(C.getUnit(b, 'player-3').buffs[0].id, 'haste');
  assert.equal(r.ended, false);
  finishToNextRound(b);
  assert.equal(b.round, 2);
  assert.equal(b.queue[0], 'player-3', 'haste makes the faster unit act first next round');
  assert.equal(C.getUnit(b, 'player-3').buffs[0].rounds, 1);
  assert.equal(C.effectiveSpeed(C.getUnit(b, 'player-3')), 7);
  finishToNextRound(b);
  assert.equal(b.round, 3);
  assert.equal(C.getUnit(b, 'player-3').buffs.length, 0);
  assert.equal(C.effectiveSpeed(C.getUnit(b, 'player-3')), 5);
  assert.equal(b.queue[0], 'player-0', 'speed order returns to normal after expiry');
});

test('五种法术齐全；伤害、治疗、结界、减速均有真实费用/射程/目标规则与数值效果', () => {
  const kinds = C.SPELL_ORDER.map(id => C.SPELLS[id].kind).sort();
  assert.deepEqual(kinds, ['control', 'damage', 'defense', 'heal', 'support']);
  assert.deepEqual(C.SPELL_ORDER, ['bolt', 'ward', 'heal', 'slow', 'haste']);
  for (const id of C.SPELL_ORDER) {
    const sp = C.SPELLS[id];
    assert.ok(sp.cost > 0 && sp.range > 0 && sp.target && sp.desc);
  }
  // -- bolt: mana, range, enemy-only, damage --
  const b = sandBattle({ enemyCounts: [10, 0, 0, 0, 0, 0, 0] });
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 7, 5); // distance 5 = bolt range
  b.heroes.player.mana = 3;
  let r = C.useSpell(b, p.uid, 'bolt', e.uid);
  assert.equal(r.ok, false);
  assert.match(r.error, /魔力不足/);
  assert.equal(b.heroes.player.mana, 3);
  b.heroes.player.mana = 12;
  const hp0 = e.hpTotal;
  r = C.useSpell(b, p.uid, 'bolt', e.uid, { roll: 'max' });
  assert.equal(r.ok, true);
  assert.equal(r.damage, 20);
  assert.equal(e.hpTotal, hp0 - 20);
  assert.equal(b.heroes.player.mana, 8);
  assert.equal(p.acted, true);
  assert.ok(r.events.some(ev => ev.type === 'spell' && ev.spellId === 'bolt'));
  forceActive(b, p.uid);
  place(b, 'enemy-0', 9, 5); // distance 7 > 5
  assert.deepEqual(C.getSpellTargets(b, p.uid, 'bolt'), []);
  const manaNow = b.heroes.player.mana;
  r = C.useSpell(b, p.uid, 'bolt', e.uid);
  assert.equal(r.ok, false);
  assert.match(r.error, /射程/);
  assert.equal(b.heroes.player.mana, manaNow);
  // -- heal, revival-by-count, ward, target rules, slow --
  const h = sandBattle({ playerCounts: [1, 0, 0, 4, 0, 0, 0], enemyCounts: [20, 0, 0, 0, 0, 0, 0] });
  const hp = place(h, 'player-0', 2, 5);
  const ally = place(h, 'player-3', 3, 5);
  const foe = place(h, 'enemy-0', 5, 5);
  ally.hpTotal = 5; ally.count = Math.ceil(5 / ally.hpPerUnit);
  assert.deepEqual(C.getSpellTargets(h, hp.uid, 'heal'), [ally.uid]);
  assert.ok(C.getSpellTargets(h, hp.uid, 'ward').includes(hp.uid));
  assert.ok(!C.getSpellTargets(h, hp.uid, 'slow').some(id => C.getUnit(h, id).side === 'player'));
  assert.deepEqual(C.getSpellTargets(h, hp.uid, 'slow'), [foe.uid]);
  assert.deepEqual(C.getSpellTargets(h, hp.uid, 'bolt'), [foe.uid]);
  const heal = C.useSpell(h, hp.uid, 'heal', ally.uid, { roll: 'max' });
  assert.equal(heal.ok, true);
  assert.equal(heal.heal, 36);
  assert.equal(ally.hpTotal, 41);
  assert.equal(ally.count, Math.ceil(41 / ally.hpPerUnit));
  assert.equal(heal.revived, ally.count - 1);
  assert.equal(h.heroes.player.mana, 11);
  assert.equal(h.activeUid, 'player-3');
  const beforeWard = C.previewDamage(h, foe.uid, ally.uid, { mode: 'melee' });
  const ward = C.useSpell(h, 'player-3', 'ward', 'player-3');
  assert.equal(ward.ok, true);
  const buff = ally.buffs.find(x => x.id === 'ward');
  assert.ok(buff && buff.rounds === 2 && buff.mods.defFlat === 3 && buff.mods.damageTakenPct === -0.2);
  const afterWard = C.previewDamage(h, foe.uid, ally.uid, { mode: 'melee' });
  assert.ok(afterWard.max < beforeWard.max, 'ward must lower incoming damage');
  assert.equal(h.heroes.player.mana, 7);
  // slow
  const s = sandBattle();
  const sp = place(s, 'player-0', 2, 5), se = place(s, 'enemy-0', 5, 5);
  const spd0 = C.effectiveSpeed(se), mov0 = C.effectiveMovement(se);
  assert.deepEqual(C.getSpellTargets(s, sp.uid, 'slow'), [se.uid]);
  const slow = C.useSpell(s, sp.uid, 'slow', se.uid);
  assert.equal(slow.ok, true);
  assert.ok(se.buffs.some(x => x.id === 'slow'));
  assert.equal(C.effectiveSpeed(se), Math.max(1, spd0 - 2));
  assert.equal(C.effectiveMovement(se), Math.max(1, mov0 - 1));
  assert.equal(C.useSpell(s, sp.uid, 'slow', se.uid).ok, false, 'unit already spent its action');
});

test('特殊技能每战一次、不触发反击，潮汐技能附带控制；用尽后会被拒绝', () => {
  const b = sandBattle({ enemyCounts: [20, 0, 0, 0, 0, 0, 0] });
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 4, 5);
  assert.equal(p.special.id, 'tide_surge');
  assert.equal(p.special.usesLeft, 1);
  assert.deepEqual(C.getSpecialTargets(b, p.uid), [e.uid]);
  const pv = C.previewSpecial(b, p.uid, e.uid);
  assert.equal(pv.ok, true);
  assert.equal(pv.valid, true);
  const before = p.hpTotal;
  const res = C.useSpecial(b, p.uid, e.uid, { roll: 'min' });
  assert.equal(res.ok, true);
  assert.equal(res.retaliation, undefined);
  assert.equal(p.special.usesLeft, 0);
  assert.equal(e.alive, true);
  assert.ok(e.buffs.some(x => x.id === 'tide_surge'));
  assert.ok(C.effectiveSpeed(e) < 4);
  assert.equal(b.activeUid, 'enemy-0');
  forceActive(b, p.uid);
  assert.deepEqual(C.getSpecialTargets(b, p.uid), []);
  const again = C.useSpecial(b, p.uid, e.uid);
  assert.equal(again.ok, false);
  assert.match(again.error, /每战/);
  assert.equal(p.hpTotal, before, 'special does not cause retaliation');
});

test('AI 四档难度存在，返回合法行动且不修改原状态；难度提升搜索量与推演层数', () => {
  assert.deepEqual(Object.keys(C.DIFFICULTIES), ['easy', 'normal', 'hard', 'expert']);
  assert.equal(C.normalizeDifficulty('nonsense'), 'normal');
  assert.equal(C.normalizeDifficulty('expert'), 'expert');
  const b = C.createBattle({
    heroId: 'lanxi', faction: 'tide', enemyFaction: 'eg',
    playerCounts: [10, 8, 5, 5, 4, 3, 2], enemyCounts: [10, 8, 5, 5, 4, 3, 2],
    seed: 77, terrainTheme: 'reef', difficulty: 'normal'
  });
  let guard = 0;
  while (!b.ended && guard++ < 200) {
    if (b.round >= 3 && C.getActiveUnit(b) && C.getActiveUnit(b).side === 'enemy') break;
    const t = C.aiTakeTurn(b, 'normal');
    assert.equal(t.ok, true, 'setup AI action failed: ' + t.error);
  }
  assert.equal(b.ended, false);
  assert.equal(C.getActiveUnit(b).side, 'enemy');
  const baseline = JSON.stringify(b);
  const searches = {};
  for (const d of ['easy', 'normal', 'hard', 'expert']) {
    const info = C.aiSearch(b, d);
    searches[d] = info;
    assert.ok(info.action, 'no AI action for ' + d);
    assert.equal(info.difficulty, d);
    const clone = JSON.parse(JSON.stringify(b));
    const applied = C.applyAction(clone, info.action, { roll: 'avg' });
    assert.equal(applied.ok, true, d + ' action must be legal: ' + applied.error);
    assert.equal(JSON.stringify(b), baseline, 'aiSearch must not mutate the real battle');
  }
  assert.equal(searches.easy.candidates > 0, true);
  assert.ok(searches.easy.evaluated < searches.normal.evaluated, 'easy samples fewer candidates than normal');
  assert.equal(searches.easy.search.lookahead, 0);
  assert.equal(searches.normal.search.lookahead, 0);
  assert.equal(searches.hard.search.lookahead, 1);
  assert.equal(searches.expert.search.lookahead, 2);
  assert.ok(searches.expert.evaluated > searches.hard.evaluated, 'expert searches deeper than hard');
  assert.ok(searches.hard.evaluated > searches.normal.evaluated);
  assert.deepEqual(C.aiChooseAction(b, 'normal'), searches.normal.action);
  const clone = JSON.parse(JSON.stringify(b));
  const beforeUid = clone.activeUid;
  const turn = C.aiTakeTurn(clone, 'hard');
  assert.equal(turn.ok, true);
  assert.equal(turn.action && turn.action.type !== undefined, true);
  assert.ok(clone.ended || clone.activeUid !== beforeUid, 'AI action consumes the active turn');
});

test('胜利、失败与撤退结算；onFinish 所需结果结构正确（金币由 UI 调用）', () => {
  // -- win by killing the final enemy --
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 3, 5);
  p.count = 10; p.hpTotal = 90; p.atk = 12;
  assert.equal(e.count, 1);
  const res = C.attack(b, p.uid, e.uid, { mode: 'melee', roll: 'max' });
  assert.equal(res.ok, true);
  assert.equal(e.alive, false);
  assert.equal(b.ended, true);
  assert.equal(b.result, 'win');
  assert.equal(b.activeUid, null);
  const wr = C.getResult(b);
  assert.equal(wr.result, 'win');
  assert.equal(wr.playerCounts.length, 7);
  assert.equal(wr.enemyCounts.length, 7);
  assert.deepEqual(wr.enemyCounts, [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(wr.killedEnemy, 1);
  assert.equal(wr.rounds, b.round);
  assert.equal(C.attack(b, p.uid, e.uid).ok, false, 'no actions after battle end');
  // -- lose by losing the last player unit --
  const l = sandBattle({ enemyCounts: [10, 0, 0, 0, 0, 0, 0] });
  const lp = place(l, 'player-0', 2, 5), le = place(l, 'enemy-0', 3, 5);
  le.atk = 20;
  forceActive(l, le.uid);
  const lost = C.attack(l, le.uid, lp.uid, { mode: 'melee', roll: 'max' });
  assert.equal(lost.ok, true);
  assert.equal(lp.alive, false);
  assert.equal(l.ended, true);
  assert.equal(l.result, 'lose');
  assert.equal(C.getResult(l).result, 'lose');
  // -- retreat keeps current troops (computed from hpTotal) --
  const r = sandBattle({ enemyCounts: [3, 0, 0, 0, 0, 0, 0] });
  const rp = place(r, 'player-0', 2, 5), re = place(r, 'enemy-0', 10, 10);
  re.hpTotal = 20; re.count = Math.ceil(20 / re.hpPerUnit); rp.hpTotal = 7; rp.count = Math.ceil(7 / rp.hpPerUnit);
  const rr = C.retreat(r);
  assert.equal(rr.ok, true);
  assert.equal(rr.result, 'retreat');
  assert.equal(r.ended, true);
  const ret = C.getResult(r);
  assert.equal(ret.result, 'retreat');
  assert.equal(ret.playerCounts[0], Math.ceil(7 / rp.hpPerUnit));
  assert.equal(ret.enemyCounts[0], Math.ceil(20 / re.hpPerUnit));
  assert.equal(C.retreat(r).ok, false);
});

test('非法点击不产生副作用：超距攻击、不可达移动、占用格移动、重复行动都会原样返回错误', () => {
  const b = sandBattle();
  const p = place(b, 'player-0', 2, 5);
  const e = place(b, 'enemy-0', 10, 5);
  const before = JSON.stringify(b);
  const a1 = C.attack(b, p.uid, e.uid);
  assert.equal(a1.ok, false);
  const m1 = C.moveUnit(b, p.uid, { x: 10, y: 5 });
  assert.equal(m1.ok, false);
  const m2 = C.moveUnit(b, p.uid, { x: 99, y: 2 });
  assert.equal(m2.ok, false);
  const s1 = C.useSpell(b, p.uid, 'heal', p.uid);
  assert.equal(s1.ok, false);
  const w1 = C.useSpecial(b, p.uid, e.uid);
  assert.equal(w1.ok, false);
  assert.equal(JSON.stringify(b), before, 'failed inputs must not mutate the state');
  assert.equal(C.defendUnit(b, 'enemy-0').ok, false, 'cannot act for another unit');
});

console.log('');
if (failed === 0) {
  console.log('全部 ' + passed + ' 项测试通过。');
} else {
  console.error(passed + ' 项通过，' + failed + ' 项失败。');
  process.exitCode = 1;
}
