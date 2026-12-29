/* 1.57 integration checks: hero equipment and learned guild spells reach the tactical battle. */
'use strict';
const assert = require('node:assert/strict');
const B = require('../public/js/tide-battle-core.js');
const I = require('../public/js/tide-inventory-core.js');
const base = { heroId: 'zhudi', faction: 'cn', enemyFaction: 'tide', playerCounts: [8, 3, 1, 0, 0, 0, 0], enemyCounts: [5, 2, 1, 0, 0, 0, 0], seed: 'carryover-test', terrainTheme: 'reef', difficulty: 'normal' };
let pass = 0;
function ok(name, fn) { try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
ok('no optional hero carry-over leaves the base battle unchanged', () => { const b = B.createBattle({ ...base }); assert.deepEqual(b.heroBonus, { attack: 0, defense: 0, hp: 0, mana: 0, speed: 0 }); assert.deepEqual(b.heroes.player.spellbook, B.SPELL_ORDER); });
ok('equipment/set heroBonus increases player-only unit stats and mana for real calculations', () => {
  const plain = B.createBattle({ ...base });
  const boosted = B.createBattle({ ...base, heroBonus: { attack: 3, defense: 2, hp: 5, mana: 4, speed: 1 } });
  const up = boosted.units.find(u => u.side === 'player' && u.alive), bp = plain.units.find(u => u.side === 'player' && u.alive);
  assert.equal(up.atk, bp.atk + 3); assert.equal(up.def, bp.def + 2); assert.equal(up.speed, bp.speed + 1); assert.equal(up.hpTotal, bp.hpTotal + 5); assert.equal(up.maxHpTotal, bp.maxHpTotal + 5);
  assert.equal(boosted.heroes.player.maxMana, plain.heroes.player.maxMana + 4); assert.equal(boosted.heroes.player.mana, plain.heroes.player.mana + 4);
  const enemyUp = boosted.units.find(u => u.side === 'enemy' && u.alive), enemyBase = plain.units.find(u => u.side === 'enemy' && u.alive);
  assert.equal(enemyUp.atk, enemyBase.atk); assert.equal(enemyUp.def, enemyBase.def); assert.equal(enemyUp.hpTotal, enemyBase.hpTotal);
});
ok('guild-learned spell list filters the actual TideBattle hero spellbook', () => {
  const b = B.createBattle({ ...base, playerSpells: ['ward', 'heal', 'not-a-spell'] });
  assert.deepEqual(b.heroes.player.spellbook, ['ward', 'heal']);
  const allowed = B.getSpellTargets(b, b.activeUid, 'heal');
  assert.ok(Array.isArray(allowed));
});
ok('TideInventory computeStats bonus has the shape consumed by TideBattle.open', () => {
  const project = { heroId: 'zhudi', inventories: null };
  I.giveStarterKit(project, 'zhudi');
  const st = I.computeStats(project, 'zhudi');
  assert.ok(st.bonus && typeof st.bonus.attack === 'number' && typeof st.bonus.defense === 'number');
  const b = B.createBattle({ ...base, heroBonus: st.bonus });
  assert.equal(b.heroBonus.attack, Math.max(0, Math.floor(st.bonus.attack || 0)));
  assert.equal(b.heroBonus.defense, Math.max(0, Math.floor(st.bonus.defense || 0)));
});
console.log(`全部 ${pass} 项潮汐系统联动测试通过。`);
