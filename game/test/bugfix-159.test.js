/* 1.59.0 regression: opening hand shape, steam, human-safe AI, whirlpool and mechanical death. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID } = require('../lib/catalog');

function players(picks, mode, difficulty = 'normal') {
  return picks.map((h, i) => ({ id: 'b' + i, name: h.name + '#' + i, isAI: true, civ: h.civ, heroId: h.id, seat: i, team: mode === '2v2' ? (i < 2 ? 'A' : 'B') : (i === 0 ? 'A' : 'B'), difficulty }));
}

(async () => {
  // Opening hand shape: both a no-support hand and a crossbow + two attacks hand get repaired.
  let g = new Game({ mode: '1v1', players: players([HERO_BY_ID.machao, HERO_BY_ID.zhudi], '1v1') });
  let p = g.players[0];
  p.hand = [g.makeCard('jiguangliannu'), g.makeCard('pozhensuo'), g.makeCard('mingji'), g.makeCard('dundazuoye')];
  p.drawPile = [g.makeCard('taijibu'), g.makeCard('shennongdan'), g.makeCard('fangfan'), g.makeCard('taijibu')];
  assert.equal(g.openingHandShapeOk(p), false);
  g._repairOpeningShape(p);
  assert.equal(g.openingHandShapeOk(p), true, '起始手牌应补入防御/回复牌且不保留连弩+双攻击');
  p.hand = [g.makeCard('taijibu'), g.makeCard('jiguangliannu'), g.makeCard('pozhensuo'), g.makeCard('mingji')];
  p.drawPile = [g.makeCard('jixiejianxiu'), g.makeCard('shennongdan')];
  assert.equal(g.openingHandShapeOk(p), false);
  g._repairOpeningShape(p);
  assert.equal(g.openingHandShapeOk(p), true, '有防御牌时仍应拆掉连弩+双攻击组合');
  console.log('  ✓ 起始手牌构成修正：防御/回复牌与连弩双攻击互斥');

  // 1.90：工业角色不再于回合开始自动获得 1 点蒸汽（仍可靠卡牌/技能获得）。
  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.stephenson, HERO_BY_ID.machao], '1v1') });
  p = g.players[0];
  p.resource = 0; p.hand = []; p.drawPile = []; p.discard = [];
  await g.playTurn(p);
  assert.equal(p.resource, 0, '工业回合开始不再自动获得 1 点蒸汽');
  assert(!g.log.some(l => l.type === 'resource' && String(l.text).includes('工业锅炉')), '工业回合开始不再写入锅炉加蒸汽战报');
  console.log('  ✓ 工业回合开始不再自动获得 1 点蒸汽');

  // Filled 2v2 AI: no lethal on humans, and total HP damage across the match is at most 2.
  g = new Game({ mode: '2v2', players: players([HERO_BY_ID.ramesses, HERO_BY_ID.machao, HERO_BY_ID.anubis, HERO_BY_ID.thoth], '2v2') });
  const ai = g.players[2]; ai.filledAI = true;
  const human = g.players[0]; human.isAI = false; human.maxHp = 5; human.hp = 5;
  const first = await g.dealDamage(ai, human, 5, {});
  assert.equal(first, 2, '首击最多按本局额度造成 2 点伤害');
  assert.equal(human.hp, 3);
  const second = await g.dealDamage(ai, human, 5, {});
  assert.equal(second, 0, '额度用完后陪练 AI 不可继续伤害真人');
  assert.equal(human.hp, 3, '陪练 AI 永远不能把真人打到 0 血');
  assert.equal(ai.filledAIDamageToHumans, 2);
  console.log('  ✓ 2v2 补位 AI 对真人全局限伤 2，且不能打出致命一击');

  // When an Industrial summon reaches 0 hp it is removed with an explosion event.
  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.watt, HERO_BY_ID.anubis], '1v1') });
  const owner = g.players[0], attacker = g.players[1];
  const summon = g.summonMachine(owner, 'ballista');
  await g.damageSummon(attacker, summon, 2, {});
  assert.equal(owner.summons.some(s => s.uid === summon.uid), false, '零血机械必须退场');
  assert.ok(g.log.some(l => l.summonExplode && l.summonId === summon.uid), '零血机械应记录爆裂事件');
  console.log('  ✓ 工业零血机械爆裂退场');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.watt, HERO_BY_ID.anubis], '1v1') });
  const warmOwner = g.players[0], warmTarget = g.players[1];
  g.summonMachine(warmOwner, 'ballista'); warmTarget.hp = 5;
  await g.triggerBallistaSummons(warmOwner);
  await g.triggerBallistaSummons(warmOwner);
  assert.equal(warmOwner.summons.some(s => s.type === 'ballista'), false, '蒸汽弩炮过热到 0 血也应爆裂移除');
  assert.ok(g.log.some(l => l.summonExplode && l.summonType === 'ballista'), '弩炮过热爆裂也应记录事件');
  console.log('  ✓ 蒸汽弩炮过热到 0 血也会爆裂，不再留下空血机械');

  // 渊涡 randomly discards exactly 1 from every hand (never interactive choice prompts).
  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1') });
  const a = g.players[0], b = g.players[1];
  a.hand = [g.makeCard('yuanwo'), ...Array.from({ length: 5 }, () => g.makeCard('fangfan'))];
  b.hand = Array.from({ length: 5 }, () => g.makeCard('langji'));
  await g.useCardInstance(a, a.hand.shift(), null);
  assert.equal(a.hand.length, 4, '使用者也要随机弃 1，不是自选最多 2');
  assert.equal(b.hand.length, 4, '其他角色随机弃 1');
  assert.equal(g.pending, null, '随机弃牌不应等待玩家选择');
  assert.equal(CARD_BY_ID.yuanwo.desc, '每名角色随机弃置 1 张手牌。');
  console.log('  ✓ 渊涡：每名角色随机弃 1 张，无选择弹窗');

  // 1.82 平衡：沧岩体力调回4。
  assert.equal(HERO_BY_ID.cangyan.hp, 4, '1.82 沧岩体力 3 → 4');
  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.cangyan, HERO_BY_ID.machao], '1v1') });
  assert.equal(g.players[0].maxHp, 4);
  console.log('  ✓ 沧岩体力 3 → 4（1.82 平衡调整）');

  // World travel: double-clicking an unaffordable route must not force multi-day movement.
  const worldSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'hongtu-world.js'), 'utf8');
  assert.ok(worldSource.includes('if (routeCost > p.mp)'), '不足的行动力应被移动函数拒绝');
  assert.ok(worldSource.includes('不能强制跨日行军'), '应提示先结束本日等待行动恢复');
  assert.ok(!/if \(p\.mp < 1\) \{ advanceWorldDay\(p, w\); crossed\+\+/.test(worldSource), '旧的双击跨日循环应已移除');
  console.log('  ✓ 双击路线不会强制跨日行军，行动不足只能等待下一天');

  console.log('全部 8 组 1.59.0 战斗修订测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
