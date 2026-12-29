/* 潮藏 · 英雄行囊核心规则回归测试： node test/tide-inventory.test.js */
'use strict';
const assert = require('node:assert/strict');

globalThis.window = globalThis.window || globalThis;
require('../public/js/hongtu-data.js');
const Core = require('../public/js/tide-inventory-core.js');

let pass = 0;
function ok(name, fn) {
  try {
    fn();
    pass++;
    console.log('  ✓ ' + name);
  } catch (error) {
    console.error('  ✗ ' + name);
    throw error;
  }
}
function newProject() {
  return { name: '测试远征', heroId: 'lanxi', faction: 'tide', counts: [8, 3, 1, 0, 0, 0, 0] };
}
function inventory(project, heroId) {
  return Core.ensureInventory(project, heroId);
}
function add(project, heroId, itemId, qty) {
  const result = Core.addItem(project, heroId, itemId, qty === undefined ? 1 : qty);
  assert.equal(result.ok, true, 'addItem failed: ' + JSON.stringify(result));
  return result;
}
function equipNew(project, heroId, itemId) {
  const added = add(project, heroId, itemId, 1);
  const result = Core.equip(project, heroId, added.uid, Core.getItem(itemId).slot);
  assert.equal(result.ok, true, 'equip failed: ' + JSON.stringify(result));
  return result;
}
function countItems(inv) {
  let total = 0;
  for (const entry of inv.bag.concat(inv.storage)) total += Number(entry.qty) || 0;
  for (const slot of Core.EQUIPMENT_SLOTS) if (inv.equipment[slot]) total++;
  return total;
}

console.log('潮藏 · 英雄行囊核心规则测试');

ok('物品图鉴：至少 24 件、六种类型、五档品质与 9 个固定槽位', () => {
  assert.ok(Core.ITEMS.length >= 24, 'item count');
  assert.equal(new Set(Core.ITEMS.map(item => item.id)).size, Core.ITEMS.length, 'unique ids');
  assert.deepEqual(Array.from(new Set(Core.ITEMS.map(item => item.type))).sort(), Core.TYPES.slice().sort(), 'all six types');
  assert.deepEqual(Array.from(new Set(Core.ITEMS.map(item => item.rarity))).sort(), [1, 2, 3, 4, 5], 'all five rarities');
  assert.deepEqual(Core.RARITY_NAMES, { 1: '普通', 2: '优良', 3: '稀有', 4: '史诗', 5: '传说' });
  assert.deepEqual(Array.from(Core.EQUIPMENT_SLOTS), ['helmet', 'weapon', 'armor', 'shield', 'boots', 'cloak', 'necklace', 'ring', 'special']);
  assert.equal(Core.SLOTS.length, 9, 'exactly nine slot definitions');
  for (const slot of Core.EQUIPMENT_SLOTS) {
    assert.ok(Core.SLOTS.some(meta => meta.key === slot && meta.name), 'slot meta ' + slot);
    assert.ok(Core.ITEMS.some(item => item.slot === slot && item.type === 'equip'), 'regular equipment for ' + slot);
    assert.ok(Core.ITEMS.some(item => item.slot === slot && item.type === 'artifact'), 'artifact for ' + slot);
  }
  for (const item of Core.ITEMS) {
    assert.ok(item.id && item.name && item.icon && item.desc, 'text fields ' + item.id);
    assert.ok(Number.isFinite(item.value) && item.value >= 0, 'value ' + item.id);
    assert.ok(Core.TYPES.includes(item.type) && Core.RARITY[item.rarity], 'type/rarity ' + item.id);
    assert.equal(typeof item.stats, 'object', 'stats ' + item.id);
    if (item.type === 'equip' || item.type === 'artifact') assert.ok(Core.EQUIPMENT_SLOTS.includes(item.slot), 'valid slot ' + item.id);
    if (item.setKey) assert.ok(Core.SETS[item.setKey], 'known set ' + item.id);
  }
  for (const key of Object.keys(Core.SETS)) {
    const members = Core.ITEMS.filter(item => item.setKey === key);
    assert.ok(members.length >= 2, 'set ' + key + ' needs 2+ members');
    assert.ok(new Set(members.map(item => item.slot)).size === members.length, 'set ' + key + ' uses distinct slots');
  }
});

ok('ensureInventory：每个英雄独立拥有九槽装备、行囊、仓库与版本', () => {
  const project = newProject();
  assert.equal(project.inventories, undefined);
  const lanxi = inventory(project, 'lanxi');
  const cangyan = inventory(project, 'cangyan');
  assert.notStrictEqual(lanxi, cangyan);
  assert.notStrictEqual(lanxi.equipment, cangyan.equipment);
  assert.notStrictEqual(lanxi.bag, cangyan.bag);
  assert.notStrictEqual(lanxi.storage, cangyan.storage);
  assert.deepEqual(Object.keys(lanxi.equipment).sort(), Core.EQUIPMENT_SLOTS.slice().sort());
  for (const slot of Core.EQUIPMENT_SLOTS) assert.equal(lanxi.equipment[slot], null);
  assert.deepEqual(lanxi.bag, []);
  assert.deepEqual(lanxi.storage, []);
  assert.equal(lanxi.version, Core.VERSION);
  lanxi.equipment.weapon = 'harbor_saber';
  lanxi.bag.push({ uid: 'x', itemId: 'pearl', qty: 2 });
  assert.equal(cangyan.equipment.weapon, null);
  assert.equal(cangyan.bag.length, 0);
  assert.strictEqual(inventory(project, 'lanxi'), lanxi, 'ensure is idempotent');
  lanxi.equipment.rogueSlot = 'pearl';
  inventory(project, 'lanxi');
  assert.deepEqual(Object.keys(lanxi.equipment).sort(), Core.EQUIPMENT_SLOTS.slice().sort(), 'only the 9 exact slots remain');
});

ok('equip + computeStats：基础 → 装备加成 → 总计 实时变化', () => {
  const project = newProject();
  const before = Core.computeStats(project, 'lanxi');
  assert.deepEqual(before.base, { attack: 5, defense: 5, hp: 50, mana: 20, speed: 5 });
  assert.deepEqual(before.bonus, { attack: 0, defense: 0, hp: 0, mana: 0, speed: 0 });
  assert.deepEqual(before.total, before.base);
  const added = add(project, 'lanxi', 'harbor_saber', 1);
  const equipped = Core.equip(project, 'lanxi', added.uid, 'weapon');
  assert.equal(equipped.ok, true);
  assert.equal(equipped.previous, null);
  const inv = inventory(project, 'lanxi');
  assert.equal(inv.equipment.weapon, 'harbor_saber');
  assert.equal(inv.bag.length, 0);
  const after = Core.computeStats(project, 'lanxi');
  assert.equal(after.equipmentBonus.attack, 2);
  assert.equal(after.equipmentBonus.speed, 1);
  assert.equal(after.setBonus.attack, 0);
  assert.equal(after.bonus.attack, 2);
  assert.equal(after.bonus.speed, 1);
  assert.equal(after.total.attack, 7);
  assert.equal(after.total.speed, 6);
  assert.equal(after.total.defense, 5);
  assert.equal(after.total.hp, 50);
});

ok('wrong slot / 非装备 / 不存在物品：被拒绝且不改动状态', () => {
  const project = newProject();
  const spear = add(project, 'lanxi', 'coral_spear', 1);
  const potion = add(project, 'lanxi', 'minor_healing_potion', 1);
  const snapshot = JSON.stringify(project);
  const wrong = Core.equip(project, 'lanxi', spear.uid, 'helmet');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, 'slot-mismatch');
  assert.equal(JSON.stringify(project), snapshot);
  const notEquip = Core.equip(project, 'lanxi', potion.uid, 'special');
  assert.equal(notEquip.ok, false);
  assert.equal(notEquip.reason, 'not-equippable');
  const badSlot = Core.equip(project, 'lanxi', spear.uid, 'tail');
  assert.equal(badSlot.ok, false);
  assert.equal(badSlot.reason, 'invalid-slot');
  const missing = Core.equip(project, 'lanxi', 'not-a-uid', 'weapon');
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'not-found');
  assert.equal(JSON.stringify(project), snapshot);
});

ok('替换装备会把旧装备放回行囊，unequip 归零并恢复基础属性', () => {
  const project = newProject();
  const oldSaber = add(project, 'lanxi', 'harbor_saber', 1);
  assert.equal(Core.equip(project, 'lanxi', oldSaber.uid, 'weapon').ok, true);
  const spear = add(project, 'lanxi', 'coral_spear', 1);
  const replaced = Core.equip(project, 'lanxi', spear.uid, 'weapon');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.previous, 'harbor_saber');
  let inv = inventory(project, 'lanxi');
  assert.equal(inv.equipment.weapon, 'coral_spear');
  assert.equal(inv.bag.filter(e => e.itemId === 'harbor_saber').reduce((n, e) => n + e.qty, 0), 1);
  assert.equal(Core.computeStats(project, 'lanxi').total.attack, 9);
  const off = Core.unequip(project, 'lanxi', 'weapon');
  assert.equal(off.ok, true);
  inv = inventory(project, 'lanxi');
  assert.equal(inv.equipment.weapon, null);
  assert.equal(inv.bag.filter(e => e.itemId === 'coral_spear').reduce((n, e) => n + e.qty, 0), 1);
  const stats = Core.computeStats(project, 'lanxi');
  assert.deepEqual(stats.equipmentBonus, { attack: 0, defense: 0, hp: 0, mana: 0, speed: 0 });
  assert.deepEqual(stats.total, stats.base);
  assert.equal(Core.unequip(project, 'lanxi', 'weapon').ok, false);
  assert.equal(Core.unequip(project, 'lanxi', 'nope').reason, 'invalid-slot');
});

ok('抽取物品可装备到全部 9 个槽位', () => {
  const project = newProject();
  for (const slot of Core.EQUIPMENT_SLOTS) {
    const item = Core.ITEMS.find(candidate => candidate.type === 'equip' && candidate.slot === slot);
    assert.ok(item, 'missing item for ' + slot);
    const added = add(project, 'lanxi', item.id, 1);
    const result = Core.equip(project, 'lanxi', added.uid, slot);
    assert.equal(result.ok, true, 'equip ' + slot + ': ' + JSON.stringify(result));
    assert.equal(inventory(project, 'lanxi').equipment[slot], item.id);
  }
  const equipped = Core.EQUIPMENT_SLOTS.filter(slot => inventory(project, 'lanxi').equipment[slot]);
  assert.equal(equipped.length, 9);
  assert.ok(Core.computeStats(project, 'lanxi').equipmentBonus.attack > 0);
});

ok('神器套装：2 件激活、3 件升阶，并始终给出当前与下一阶段', () => {
  const project = newProject();
  equipNew(project, 'lanxi', 'abyss_crown');
  let statuses = Core.getSetStatus(project, 'lanxi');
  let regalia = statuses.find(s => s.key === 'tide_regalia');
  assert.equal(regalia.count, 1);
  assert.equal(regalia.activeEffects.length, 0);
  assert.equal(regalia.next.count, 2);
  assert.equal(regalia.thresholds[0].active, false);
  equipNew(project, 'lanxi', 'tide_aegis');
  statuses = Core.getSetStatus(project, 'lanxi');
  regalia = statuses.find(s => s.key === 'tide_regalia');
  assert.equal(regalia.count, 2);
  assert.equal(regalia.activeEffects.length, 1);
  assert.equal(regalia.thresholds[0].active, true);
  assert.equal(regalia.thresholds[1].active, false);
  assert.equal(regalia.next.count, 3);
  assert.equal(regalia.next.text, '生命 +30，魔力 +15，速度 +2');
  let stats = Core.computeStats(project, 'lanxi');
  assert.equal(stats.setBonus.attack, 4);
  assert.equal(stats.setBonus.defense, 4);
  assert.equal(stats.total.attack, 9);
  assert.equal(stats.total.defense, 21);
  assert.equal(stats.total.hp, 80);
  assert.equal(stats.total.mana, 32);
  equipNew(project, 'lanxi', 'tideheart_pendant');
  statuses = Core.getSetStatus(project, 'lanxi');
  regalia = statuses.find(s => s.key === 'tide_regalia');
  assert.equal(regalia.count, 3);
  assert.equal(regalia.activeEffects.length, 2);
  assert.equal(regalia.next, null);
  stats = Core.computeStats(project, 'lanxi');
  assert.deepEqual(stats.setBonus, { attack: 4, defense: 4, hp: 30, mana: 15, speed: 2 });
  assert.equal(stats.total.hp, 128);
  assert.equal(stats.total.mana, 61);
  assert.equal(stats.total.speed, 7);
  const bronze = statuses.find(s => s.key === 'bronze_guard');
  assert.equal(bronze.next.count, 2, '0-piece set still reports its next threshold');
  assert.equal(bronze.members.length, 2);
});

ok('双英雄隔离：装备、行囊、仓库、UID 与属性互不共享', () => {
  const project = newProject();
  const a = add(project, 'lanxi', 'harbor_saber', 1);
  assert.equal(Core.equip(project, 'lanxi', a.uid, 'weapon').ok, true);
  const b = add(project, 'cangyan', 'harbor_saber', 1);
  assert.notEqual(a.uid, b.uid, 'uids must not be shared across heroes');
  assert.notStrictEqual(inventory(project, 'lanxi').equipment, inventory(project, 'cangyan').equipment);
  assert.notStrictEqual(inventory(project, 'lanxi').bag, inventory(project, 'cangyan').bag);
  assert.equal(inventory(project, 'lanxi').equipment.weapon, 'harbor_saber');
  assert.equal(inventory(project, 'cangyan').equipment.weapon, null);
  assert.equal(inventory(project, 'cangyan').bag.length, 1);
  assert.equal(Core.computeStats(project, 'lanxi').total.attack, 7);
  assert.equal(Core.computeStats(project, 'cangyan').total.attack, 5);
  const stored = Core.store(project, 'cangyan', b.uid, 1);
  assert.equal(stored.ok, true);
  assert.equal(inventory(project, 'lanxi').bag.length, 0);
  assert.equal(inventory(project, 'lanxi').storage.length, 0);
  assert.equal(inventory(project, 'cangyan').storage.length, 1);
  assert.equal(countItems(inventory(project, 'lanxi')), 1);
  assert.equal(countItems(inventory(project, 'cangyan')), 1);
});

ok('药剂与卷轴：使用消耗一件并返回 effect；材料与装备不可使用', () => {
  const project = newProject();
  const potion = add(project, 'lanxi', 'minor_healing_potion', 3);
  const first = Core.useItem(project, 'lanxi', potion.uid);
  assert.equal(first.ok, true);
  assert.equal(first.effect.type, 'heal');
  assert.equal(first.effect.amount, 15);
  assert.equal(first.remaining, 2);
  assert.notStrictEqual(first.effect, Core.getItem('minor_healing_potion').effect, 'effect must be a copy');
  first.effect.amount = 999;
  assert.equal(Core.getItem('minor_healing_potion').effect.amount, 15);
  let inv = inventory(project, 'lanxi');
  assert.equal(inv.bag[0].qty, 2);
  assert.equal(Core.useItem(project, 'lanxi', potion.uid).remaining, 1);
  const book = add(project, 'lanxi', 'scroll_iron_tide', 1);
  const bookUse = Core.useItem(project, 'lanxi', book.uid);
  assert.equal(bookUse.ok, true);
  assert.equal(bookUse.effect.type, 'book');
  assert.equal(bookUse.effect.skill, '铁潮阵');
  assert.match(Core.effectText(bookUse.effect), /防御 \+4/);
  assert.equal(Core.useItem(project, 'lanxi', potion.uid).remaining, 0);
  assert.equal(inventory(project, 'lanxi').bag.some(e => e.uid === potion.uid), false, 'empty stack removed');
  const material = add(project, 'lanxi', 'pearl', 2);
  const snapshot = JSON.stringify(project);
  assert.equal(Core.useItem(project, 'lanxi', material.uid).reason, 'not-usable');
  assert.equal(JSON.stringify(project), snapshot);
  const gear = add(project, 'lanxi', 'harbor_saber', 1);
  assert.equal(Core.useItem(project, 'lanxi', gear.uid).ok, false);
});

ok('discard：按数量丢弃、边界校验、空堆移除', () => {
  const project = newProject();
  const pearls = add(project, 'lanxi', 'pearl', 5);
  const part = Core.discard(project, 'lanxi', pearls.uid, 2);
  assert.equal(part.ok, true);
  assert.equal(part.removed, 2);
  assert.equal(part.remaining, 3);
  assert.equal(inventory(project, 'lanxi').bag.find(e => e.uid === pearls.uid).qty, 3);
  const bad = Core.discard(project, 'lanxi', pearls.uid, 99);
  assert.equal(bad.ok, false);
  assert.equal(inventory(project, 'lanxi').bag.find(e => e.uid === pearls.uid).qty, 3);
  assert.equal(Core.discard(project, 'lanxi', pearls.uid, 0).ok, false);
  assert.equal(Core.discard(project, 'lanxi', pearls.uid).remaining, 2);
  assert.equal(Core.discard(project, 'lanxi', pearls.uid, 2).remaining, 0);
  assert.equal(inventory(project, 'lanxi').bag.length, 0);
  assert.equal(Core.discard(project, 'lanxi', pearls.uid, 1).reason, 'not-found');
});

ok('store / takeFromStorage：部分转移、合并堆叠并保持总数', () => {
  const project = newProject();
  const pearls = add(project, 'lanxi', 'pearl', 5);
  let result = Core.store(project, 'lanxi', pearls.uid, 2);
  assert.equal(result.ok, true);
  assert.equal(result.moved, 2);
  let inv = inventory(project, 'lanxi');
  assert.equal(inv.bag.find(e => e.uid === pearls.uid).qty, 3);
  assert.equal(inv.storage.length, 1);
  assert.equal(inv.storage[0].qty, 2);
  result = Core.store(project, 'lanxi', pearls.uid, 3);
  assert.equal(result.ok, true);
  inv = inventory(project, 'lanxi');
  assert.equal(inv.bag.length, 0);
  assert.equal(inv.storage.length, 1);
  assert.equal(inv.storage[0].qty, 5);
  const storedUid = inv.storage[0].uid;
  result = Core.takeFromStorage(project, 'lanxi', storedUid, 2);
  assert.equal(result.ok, true);
  inv = inventory(project, 'lanxi');
  assert.equal(inv.storage[0].qty, 3);
  assert.equal(inv.bag[0].qty, 2);
  add(project, 'lanxi', 'pearl', 1);
  assert.equal(inv.bag.length, 1);
  assert.equal(inv.bag[0].qty, 3);
  result = Core.takeFromStorage(project, 'lanxi', storedUid, 3);
  assert.equal(result.ok, true);
  inv = inventory(project, 'lanxi');
  assert.equal(inv.storage.length, 0);
  assert.equal(inv.bag[0].qty, 6, 'taking back merges into the existing bag stack');
  assert.equal(Core.store(project, 'lanxi', inv.bag[0].uid, 99).ok, false);
  assert.equal(countItems(inv), 6);
});

ok('sortBag：type / rarity / name 均改变并正确重排行囊', () => {
  const project = newProject();
  add(project, 'lanxi', 'tide_key', 1);                       // quest, rarity 5
  add(project, 'lanxi', 'minor_healing_potion', 1);            // potion, rarity 1
  add(project, 'lanxi', 'harbor_saber', 1);                    // equip, rarity 1
  add(project, 'lanxi', 'pearl', 1);                           // material, rarity 1
  add(project, 'lanxi', 'storm_compass', 1);                   // equip, rarity 3
  add(project, 'lanxi', 'deepwhale_harpoon', 1);               // equip, rarity 4
  add(project, 'lanxi', 'abyss_crown', 1);                     // artifact, rarity 5
  const inv = inventory(project, 'lanxi');
  const initial = inv.bag.map(e => e.itemId).join(',');
  Core.sortBag(project, 'lanxi', 'type');
  let ordered = inv.bag.map(e => Core.getItem(e.itemId));
  let typeRanks = ordered.map(item => Core.TYPES.indexOf(item.type));
  assert.deepEqual(typeRanks, typeRanks.slice().sort((a, b) => a - b));
  assert.equal(ordered[0].type, 'equip');
  assert.equal(ordered[ordered.length - 1].type, 'quest');
  assert.notEqual(inv.bag.map(e => e.itemId).join(','), initial);
  Core.sortBag(project, 'lanxi', 'rarity');
  ordered = inv.bag.map(e => Core.getItem(e.itemId));
  let rarities = ordered.map(item => item.rarity);
  assert.deepEqual(rarities, rarities.slice().sort((a, b) => b - a));
  Core.sortBag(project, 'lanxi', 'name');
  ordered = inv.bag.map(e => Core.getItem(e.itemId));
  for (let i = 1; i < ordered.length; i++) assert.ok(ordered[i - 1].name.localeCompare(ordered[i].name, 'zh-CN') <= 0, 'name order at ' + i);
  const nameSorted = inv.bag.map(e => e.itemId).join(',');
  Core.sortBag(project, 'lanxi', 'type');
  const typeSorted = inv.bag.map(e => e.itemId).join(',');
  Core.sortBag(project, 'lanxi', 'not-a-key');
  assert.equal(inv.bag.map(e => e.itemId).join(','), typeSorted, 'unknown sort key falls back to type');
  assert.equal(inv.bag.length, 7);
  assert.notEqual(nameSorted, '');
});

ok('初始行囊：只给当前英雄一次，重复调用不增加物品、不产生共享 UID', () => {
  const project = newProject();
  const first = Core.giveStarterKit(project, 'lanxi');
  assert.equal(first.ok, true);
  assert.equal(first.alreadyGiven, false);
  assert.equal(first.added.length, Core.STARTER_KIT.length);
  const inv = inventory(project, 'lanxi');
  assert.equal(inv.starterKit, true);
  assert.equal(inv.bag.reduce((n, e) => n + e.qty, 0), 9);
  const snapshot = JSON.stringify(inv);
  const again = Core.giveStarterKit(project, 'lanxi');
  assert.equal(again.ok, true);
  assert.equal(again.alreadyGiven, true);
  assert.equal(again.added.length, 0);
  assert.equal(JSON.stringify(inv), snapshot);
  assert.equal(project.inventories.cangyan, undefined, 'opening one hero does not seed another');
  const other = Core.giveStarterKit(project, 'cangyan');
  assert.equal(other.ok, true);
  assert.equal(other.alreadyGiven, false);
  const lanxiUids = new Set([...inventory(project, 'lanxi').bag.map(e => e.uid)]);
  for (const entry of inventory(project, 'cangyan').bag) assert.equal(lanxiUids.has(entry.uid), false);
  assert.equal(inv.bag.reduce((n, e) => n + e.qty, 0), 9, 'other hero kit does not touch lanxi');
});

ok('HT_DATA 英雄基础属性与显式 base 参数（部分传入时补齐默认）', () => {
  const hero = globalThis.HT_DATA.heroes.find(h => h.id === 'lanxi');
  assert.ok(hero && hero.name === '澜汐' && hero.faction === 'tide');
  const hadOwnStats = Object.prototype.hasOwnProperty.call(hero, 'stats');
  const oldStats = hero.stats;
  try {
    hero.stats = { attack: 9, defense: 6, hp: 70, mana: 30, speed: 8 };
    const project = newProject();
    let stats = Core.computeStats(project, 'lanxi');
    assert.deepEqual(stats.base, { attack: 9, defense: 6, hp: 70, mana: 30, speed: 8 });
    equipNew(project, 'lanxi', 'harbor_saber');
    stats = Core.computeStats(project, 'lanxi');
    assert.equal(stats.total.attack, 11);
    assert.equal(stats.total.speed, 9);
    const override = Core.computeStats(project, 'lanxi', { attack: 20, hp: 100 });
    assert.deepEqual(override.base, { attack: 20, defense: 5, hp: 100, mana: 20, speed: 5 });
    assert.equal(override.total.attack, 22);
    assert.equal(override.total.hp, 100);
  } finally {
    if (hadOwnStats) hero.stats = oldStats;
    else delete hero.stats;
  }
});

ok('JSON 存档往返：装备、背包、仓库、套装、UID 与属性一致', () => {
  const project = newProject();
  equipNew(project, 'lanxi', 'abyss_crown');
  equipNew(project, 'lanxi', 'tide_aegis');
  const potion = add(project, 'lanxi', 'minor_healing_potion', 2);
  const stored = add(project, 'lanxi', 'pearl', 4);
  assert.equal(Core.store(project, 'lanxi', stored.uid, 1).ok, true);
  const beforeStats = Core.computeStats(project, 'lanxi');
  const beforeInv = JSON.stringify(project.inventories.lanxi);
  const saved = JSON.stringify(project);
  const loaded = JSON.parse(saved);
  assert.deepEqual(loaded, project);
  assert.equal(JSON.stringify(loaded.inventories.lanxi), beforeInv);
  const afterStats = Core.computeStats(loaded, 'lanxi');
  assert.deepEqual(afterStats, beforeStats);
  assert.equal(afterStats.setBonus.attack, 4);
  assert.equal(inventory(loaded, 'lanxi').equipment.helmet, 'abyss_crown');
  assert.equal(Core.useItem(loaded, 'lanxi', potion.uid).ok, true);
  assert.equal(inventory(loaded, 'lanxi').bag.find(e => e.uid === potion.uid).qty, 1);
  assert.equal(inventory(project, 'lanxi').bag.find(e => e.uid === potion.uid).qty, 2, 'loaded copy is independent');
  assert.equal(inventory(loaded, 'lanxi').storage[0].qty, 1);
  assert.equal(JSON.parse(JSON.stringify(loaded)).inventories.lanxi.version, Core.VERSION);
});

ok('getItem / hasAnyItems / effectText 等查询与边界', () => {
  const project = newProject();
  assert.equal(Core.getItem('harbor_saber').id, 'harbor_saber');
  assert.equal(Core.getItem('missing'), null);
  assert.equal(Core.hasAnyItems(project, 'lanxi'), false);
  add(project, 'lanxi', 'pearl', 1);
  assert.equal(Core.hasAnyItems(project, 'lanxi'), true);
  assert.equal(Core.effectText(Core.getItem('minor_healing_potion').effect), '恢复 15 点生命');
  assert.equal(Core.effectText(Core.getItem('scroll_wave').effect), '逐浪：速度 +2，持续 2 回合');
  assert.equal(Core.addItem(project, 'lanxi', 'missing', 1).ok, false);
  assert.equal(Core.addItem(project, 'lanxi', 'pearl', 0).ok, false);
  assert.equal(Core.addItem(project, 'lanxi', 'pearl', 1.5).ok, false);
  assert.equal(Core.store(project, 'lanxi', 'nope', 1).ok, false);
  assert.equal(Core.takeFromStorage(project, 'lanxi', 'nope', 1).ok, false);
  assert.throws(() => Core.ensureInventory(null, 'lanxi'), /project/);
  assert.throws(() => Core.ensureInventory(project, ''), /heroId/);
});

ok('传说套装 4 件套：2 件与 4 件阈值同时叠加，4 件激活全部效果', () => {
  const project = newProject();
  for (const id of ['abyssal_trident', 'tideveil_cloak']) equipNew(project, 'lanxi', id);
  let status = Core.getSetStatus(project, 'lanxi').find(s => s.key === 'abyss_covenant');
  assert.equal(status.count, 2);
  assert.equal(status.activeEffects.length, 1);
  assert.equal(status.next.count, 4);
  let stats = Core.computeStats(project, 'lanxi');
  assert.equal(stats.setBonus.mana, 8);
  assert.equal(stats.setBonus.defense, 2);
  for (const id of ['echo_ring', 'leviathan_heart']) equipNew(project, 'lanxi', id);
  status = Core.getSetStatus(project, 'lanxi').find(s => s.key === 'abyss_covenant');
  assert.equal(status.count, 4);
  assert.equal(status.activeEffects.length, 2);
  assert.equal(status.next, null);
  stats = Core.computeStats(project, 'lanxi');
  assert.equal(stats.setBonus.attack, 6);
  assert.equal(stats.setBonus.defense, 2 + 4);
  assert.equal(stats.setBonus.mana, 8);
  assert.equal(stats.setBonus.hp, 20);
  assert.equal(stats.setBonus.speed, 2);
});

console.log(`全部 ${pass} 项潮藏行囊核心测试通过。`);
