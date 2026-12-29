'use strict';
/* 1.72.0 · 破阵槊首牌判定改版、铁骑冲锋伤害 2→1；同时替换两张新插画 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID, RULE_GROUPS } = require('../lib/catalog');
const root = path.join(__dirname, '..');
function pngSize(buf) { assert.equal(buf.readUInt32BE(0), 0x89504e47); return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('no JPEG SOF marker');
}
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex');

function players(picks) { return picks.map((h, s) => ({ id: 'p' + s, name: h.name + '#' + s, isAI: true, civ: h.civ, heroId: h.id, seat: s, team: s === 0 ? 'A' : 'B', difficulty: 'normal' })); }
function fresh(pickA = HERO_BY_ID.zhudi, pickB = HERO_BY_ID.ramesses) {
  const g = new Game({ mode: '1v1', difficulty: 'normal', players: players([pickA, pickB]) });
  const [a, b] = g.players;
  g.turnSeat = a.seat; a.hand = []; b.hand = []; a.drawPile = []; b.drawPile = []; a.discard = []; b.discard = [];
  b.maxHp = 30; b.hp = 30; b.armor = 0; b.shield = 0; b.tempShield = 0; b.summons = []; b.minions = [];
  a.equips = { weapon: null, armor: null, mount: null, treasure: null };
  b.equips = { weapon: null, armor: null, mount: null, treasure: null };
  return { g, a, b };
}

(async () => {
  // --- 规则文案 ---
  assert.equal(CARD_BY_ID.pozhensuo.desc, '造成 1 点伤害；若此张为你本回合使用过的首张牌，伤害 +1。');
  assert.equal(CARD_BY_ID.tieqichongzhen.desc, '对攻击范围内的一名敌人造成 1 点伤害；若目标没有护甲，你摸 1 张牌。');
  assert.ok(!/未使用过其他攻击牌/.test(JSON.stringify(RULE_GROUPS)), '破阵槊旧规则提示不应残留');

  // --- 破阵槊：首张牌 1+1=2；用了别的牌后 1；新回合首张又恢复2 ---
  let { g, a, b } = fresh();
  await g.useCardInstance(a, g.makeCard('pozhensuo'), b.id, {});
  assert.equal(b.hp, 28, '破阵槊为本回合首张牌：1+1=2');
  assert.equal(a.cardsUsedThisTurn, 1);
  await g.useCardInstance(a, g.makeCard('pozhensuo'), b.id, {});
  assert.equal(b.hp, 27, '同回合第二张破阵槊不再享受首张加成：只造成1');

  ({ g, a, b } = fresh());
  await g.useCardInstance(a, g.makeCard('jiguangliannu'), null, {});
  assert.equal(a.cardsUsedThisTurn, 1, '先使用装备牌也计入本回合用牌');
  assert.equal(g.estimateAttackDamage(a, 'pozhensuo', b), 1, '已用其他牌后，破阵槊预览伤害应为1');
  await g.useCardInstance(a, g.makeCard('pozhensuo'), b.id, {});
  assert.equal(b.hp, 29, '先使用过其他牌（非攻击）后，破阵槊只造成基础1点伤害');
  assert.equal(a.cardsUsedThisTurn, 2);
  // 下个自己的回合会清空首牌计数：用 playTurn 的正式入口（AI无牌可出会直接结束回合）
  a.hand = []; a.drawPile = [];
  await g.playTurn(a);
  assert.equal(a.cardsUsedThisTurn, 0, '新回合开始时本回合用牌计数归零');
  b.hp = 30; b.maxHp = 30; a.hand = []; a.equips = { weapon: null, armor: null, mount: null, treasure: null }; a.hp = a.maxHp;
  await g.useCardInstance(a, g.makeCard('pozhensuo'), b.id, {});
  assert.equal(b.hp, 28, '新回合的第一张破阵槊重新获得首牌 +1（总计2）');

  // --- 马超铁骑叠加仍只作用首张攻击；破阵槊作为首张牌时 1+1+1=3 ---
  ({ g, a, b } = fresh(HERO_BY_ID.machao, HERO_BY_ID.zhudi));
  await g.useCardInstance(a, g.makeCard('pozhensuo'), b.id, {});
  assert.equal(b.hp, 27, '马超首张破阵槊：牌面1 + 首牌1 + 铁骑1 = 3');
  assert.equal(g.estimateAttackDamage(a, 'tieqichongzhen', b), 1, '已经用过首张破阵槊后，铁骑冲锋按1点预览');

  // --- 铁骑冲锋：基础1，无甲摸1、护甲吸收1；其余效果不变 ---
  ({ g, a, b } = fresh(HERO_BY_ID.zhudi, HERO_BY_ID.ramesses));
  a.drawPile = [g.makeCard('taijibu')];
  await g.useCardInstance(a, g.makeCard('tieqichongzhen'), b.id, {});
  assert.equal(b.hp, 29, '铁骑冲锋造成1点伤害（非2）');
  assert.equal(a.hand.length, 1, '目标无护甲时仍摸1张');
  assert.equal(g.estimateAttackDamage(a, 'tieqichongzhen', b), 1, '铁骑冲锋预览伤害为1');

  ({ g, a, b } = fresh(HERO_BY_ID.zhudi, HERO_BY_ID.ramesses));
  b.armor = 1; a.drawPile = [g.makeCard('taijibu')];
  await g.useCardInstance(a, g.makeCard('tieqichongzhen'), b.id, {});
  assert.equal(b.hp, 30, '1点护甲可完全抵消铁骑冲锋的1点基础伤害');
  assert.equal(b.armor, 0, '护甲按原规则被消耗');
  assert.equal(a.hand.length, 0, '目标有护甲时仍不摸牌');

  ({ g, a, b } = fresh(HERO_BY_ID.machao, HERO_BY_ID.zhudi));
  await g.useCardInstance(a, g.makeCard('tieqichongzhen'), b.id, {});
  assert.equal(b.hp, 28, '马超的回合首张攻击仍吃铁骑+1：铁骑冲锋1+1=2');

  // --- 插画：两张新图已替换并保持卡框槽尺寸 ---
  const artIds = ['pozhensuo', 'tieqichongzhen'];
  const artRoot = path.join(root, '..', 'ops', 'backups', 'before-1.72-art');
  for (const id of artIds) {
    const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
    assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' card-face 720×550');
    const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
    assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图 900×1260');
    assert.notEqual(hash(face), hash(fs.readFileSync(path.join(artRoot, 'card-face', id + '.jpg'))), id + ' 插画已替换');
    assert.notEqual(hash(full), hash(fs.readFileSync(path.join(artRoot, 'cards', id + '.png'))), id + ' 完整卡图已替换');
  }
  console.log('  ✓ 破阵槊改为“本回合使用的首张牌”才+1（用了其他牌即只造成1）；铁骑冲锋2→1但无甲摸牌不变；两张新插画已替换。');
  console.log('全部 1 组 1.72.0 破阵槊/铁骑冲锋平衡及插画更新测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
