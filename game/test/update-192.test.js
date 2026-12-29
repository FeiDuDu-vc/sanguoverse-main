'use strict';
/* 1.92.0 · 按更新后的余烬国度 Excel 逐牌校对；新增烬墟爆燃、余烬焚身 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { CARDS, HERO_BY_ID, HEROES, CARD_BY_ID, CIVS, RULES, DECK_IDS } = require('../lib/catalog');
const { validateDeckCards } = require('../lib/decks');
const root = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1600) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(2); } return !!fn(); };
function spec(hero, seat, isAI = false) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' }; }
function mk(h0 = HERO_BY_ID.jinwu, h1 = HERO_BY_ID.ramesses, ai0 = true, ai1 = false) {
  const g = new Game({ mode: '1v1', players: [spec(h0, 0, ai0), spec(h1, 1, ai1)] });
  g.turnSeat = 0; const p = g.players[0], e = g.players[1];
  p.hp = p.maxHp = 8; e.hp = e.maxHp = 20; e.hand = []; p.drawPile = [];
  return { g, p, e };
}
(async () => {
  // ---- 更新后的目录与文字 ----
  assert.equal(CARDS.length, 146); assert.equal(CARDS.filter(c => c.civ === 'ember').length, 31);
  assert.equal(CARDS.filter(c => c.civ === 'ember' && c.deckable).length, 15);
  assert.equal(DECK_IDS.ember.reduce((s, [, n]) => s + n, 0), 35);
  assert.equal(validateDeckCards('ember', DECK_IDS.ember).reduce((s, [, n]) => s + n, 0), 35);
  assert.equal(CARD_BY_ID.jinxubaoran.name, '烬墟爆燃'); assert.equal(CARD_BY_ID.yujinfenshen.name, '余烬焚身');
  assert.equal(CARD_BY_ID.luxinguozai.desc, '本回合你获得的余烬 + 1，本回合你的余烬上限变为 5 枚。');
  assert.equal(CARD_BY_ID.huozhongzhishi.desc, '焚烧 2 张手牌，本局游戏内你的最大体力 + 1，每局游戏限 1 次。');
  assert.equal(CARD_BY_ID.morifenge.desc, '本局游戏内，你每回合首次焚烧牌时，额外对所有其他角色造成 1 点火焰伤害；当你本局累计焚烧≥10 张牌时，改为每回合焚烧牌时都触发 1 点范围伤害。');
  assert.equal(CARD_BY_ID.fenhuochanshen.desc, '造成1点伤害；消耗1余烬：选择一名玩家，下两回合每回合扣除1滴血，可以提前弃之1张牌取消该效果');
  assert.equal(CARD_BY_ID.bihuojue.desc, '抵消一次伤害。若你本回合焚烧过牌，可弃置 1 张牌，对伤害来源造成 1 点火焰伤害。');
  assert.equal(CARD_BY_ID.fenxinzhiren.desc, '你焚烧牌后，本回合下一张造成伤害的牌伤害+1，每回合仅限1次');
  assert.equal(CARD_BY_ID.jinherongqi.desc, '你每回合第一次焚烧牌时，可选择一名角色造成 1 点火焰伤害，然后你回复 1 点体力；你本局累计焚烧≥6 张牌时，该效果不变，仅额外回复 1 点体力。');
  assert.equal(CARD_BY_ID.yuwenhuichun.desc, '消耗 2 枚余烬，回复 1 点体力并摸 1 张牌；若你已获得≥3 层【烬火】，额外回复 1 点体力。');
  assert.equal(CARD_BY_ID.jinxubaoran.desc, '消耗 3 枚余烬，从烬墟中随机抽取 1 张牌，对 1 名角色造成等同于该牌类型数量的火焰伤害；攻击牌造成 2 点，其他牌造成 1 点。每回合限 1 次');
  assert.equal(CARD_BY_ID.yujinfenshen.desc, '消耗 3 枚余烬，对 1 名角色造成 2 点火焰伤害；若该角色有护盾，先扣除护盾，剩余伤害继续结算。');
  assert.equal(HERO_BY_ID.fenxinzhe.quote, '燃己为薪，焚敌成烬，我于烈火中重生。');
  assert.equal(HERO_BY_ID.fenxinzhe.skills.find(s => s.id === 'yishenranpai').desc, '每回合1次：焚烧至多2张手牌，每焚烧1张，本回合下一张攻击牌伤害+1。');
  assert.equal(CARDS.find(c => c.id === 'jinxubaoran').flavor, '被焚去的牌并非消失，而是化作爆燃的燃料。');
  assert.equal(CARDS.find(c => c.id === 'yujinfenshen').flavor, '灰烬附着于躯体，让火焰在伤口中继续燃烧。');
  assert(JSON.stringify(CIVS.ember.mechanics).includes('基础上限 3 点') && !JSON.stringify(CIVS.ember.mechanics).includes('烬核容器】后上限 +2'));
  assert(JSON.stringify(RULES).includes('累计焚烧≥10张后') && !JSON.stringify(RULES).includes('累计焚烧达到 8 张牌时获得'));
  for (const id of ['jinxubaoran', 'yujinfenshen']) {
    assert(fs.existsSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg')) && fs.existsSync(path.join(root, 'public', 'assets', 'cards', id + '.png')));
    const png = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
    assert.equal(png.readUInt32BE(16), 900); assert.equal(png.readUInt32BE(20), 1260);
  }
  assert(fs.existsSync(path.join(root, '..', '余烬国度', '余烬焚身.png')) && fs.existsSync(path.join(root, '..', '余烬国度', '烬墟爆燃.png')));

  // ---- 炉心过载：获得 +1、上限临时 5 ----
  {
    const { g, p } = mk(); p.resource = 0; await g.useCardInstance(p, g.makeCard('luxinguozai'), null, {});
    assert.equal(g.resourceCapOf(p), 5); await g.gainResource(p, 1, '测试'); assert.equal(p.resource, 2);
    await g.gainResource(p, 1, '测试'); await g.gainResource(p, 1, '测试'); assert.equal(p.resource, 5);
    p.flags = {}; g.turnSeat = 1; assert.equal(g.resourceCapOf(p), 3, '上限回到 3 点');
  }
  // ---- 火中之誓：焚烧 2、永久最大体力、每局 1 次、不自动焚烧 ----
  {
    const { g, p } = mk(); p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    const hp = p.maxHp; await g.useCardInstance(p, g.makeCard('huozhongzhishi'), null, {});
    assert.equal(p.maxHp, hp + 1); assert.equal(p.emberOathUsed, true); assert.equal(p.burnPile.length, 2);
    assert(!p.burnPile.some(c => c.id === 'huozhongzhishi'), '火中之誓不再自动焚烧自身');
    p.flags = {}; g.turnSeat = 1; assert.equal(p.maxHp, hp + 1, '最大体力是本局永久提升，不是临时提升');
    p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    assert(!g.getPlayActions(p).some(a => a.cardId === 'huozhongzhishi'), '同一局只能使用 1 次');
  }
  // ---- 末日焚歌：每回合首焚、累计≥10后每次 ----
  {
    const { g, p, e } = mk(); await g.useCardInstance(p, g.makeCard('morifenge'), null, {}); e.hp = 20;
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 19, '每回合首次焚牌触发 1 点');
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 19, '同回合第二次不再触发');
    p.flags = {}; g.turnSeat = 1; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 18, '下一回合首次再次触发');
    p.emberBurnedTotal = 9; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 17, '累计到达10的这次开始每次触发');
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 16, '≥10后同回合后续焚烧也触发');
  }
  // ---- 焚火缠身：现在只消耗 1 余烬 ----
  {
    let { g, p, e } = mk(); p.resource = 1;
    await g.resolveAttack(p, CARD_BY_ID.fenhuochanshen, g.makeCard('fenhuochanshen'), e, {});
    assert.equal(p.resource, 0); assert(e.buffs.some(b => b.stat === 'emberSearing' && b.value === 2));
    ({ g, p, e } = mk()); p.resource = 0; e.hp = 20;
    await g.resolveAttack(p, CARD_BY_ID.fenhuochanshen, g.makeCard('fenhuochanshen'), e, {});
    assert.equal(e.hp, 19); assert(!e.buffs.some(b => b.stat === 'emberSearing'), '没有余烬时不能附加缠身');
  }
  // ---- 避火诀：必须本轮焚烧过才能支付弃牌，反击是火焰伤害 ----
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.ramesses, 0, true), spec(HERO_BY_ID.ramesses, 1, false)] });
    let a = g.players[0], t = g.players[1]; g.turnSeat = 0; t.hand = [g.makeCard('bihuojue'), g.makeCard('taijibu')];
    let fight = g.resolveAttack(a, CARD_BY_ID.jinren, g.makeCard('jinren'), t, {});
    assert(await waitFor(() => g.pending && g.pending.kind === 'defend')); g.act(t.id, { type: 'defend', cardUid: g.pending.options.find(o => o.cardId === 'bihuojue').cardUid });
    assert(!(await waitFor(() => g.pending && g.pending.choiceType === 'bihuojue', 200)), '本轮没有焚烧过牌，不能弃牌反击');
    await fight; assert.equal(a.hp, 5); assert.equal(t.hp, 5, '仍可正常抵消伤害');
  }
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.ramesses, 0, true), spec(HERO_BY_ID.ramesses, 1, false)] });
    let a = g.players[0], t = g.players[1]; a.hp = 5; g.turnSeat = 0; t.hand = [g.makeCard('bihuojue'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.burnCards(t, [t.hand.pop()], '测试'); a.flags.emberFireVulnTurnKey = g.emberTurnKey(); a.flags.emberFireVuln = 1;
    let fight = g.resolveAttack(a, CARD_BY_ID.jinren, g.makeCard('jinren'), t, {});
    assert(await waitFor(() => g.pending && g.pending.kind === 'defend')); g.act(t.id, { type: 'defend', cardUid: g.pending.options.find(o => o.cardId === 'bihuojue').cardUid });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'bihuojue')); g.act(t.id, { type: 'choose', choice: 'pay' });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'bihuojueCard')); g.act(t.id, { type: 'choose', choice: g.pending.options[0].value });
    await fight; assert.equal(a.hp, 3, '1点火焰伤害 + 引烬 +1 = 2点'); assert.equal(t.hp, 5);
  }
  // ---- 烬盾：条件按本轮内是否焚烧过计算 ----
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.ramesses, 0, true), spec(HERO_BY_ID.ramesses, 1, false)] });
    let a = g.players[0], t = g.players[1]; g.turnSeat = 0; t.hand = [g.makeCard('jindun'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.burnCards(t, [t.hand.pop()], '测试');
    let fight = g.resolveAttack(a, CARD_BY_ID.jinren, g.makeCard('jinren'), t, {});
    assert(await waitFor(() => g.pending && g.pending.kind === 'defend')); g.act(t.id, { type: 'defend', cardUid: g.pending.options.find(o => o.cardId === 'jindun').cardUid }); await fight;
    assert.equal(t.shield, 2, '本轮焚烧过：护盾 3，抵挡 1 点伤害后剩 2');
  }
  // ---- 焚薪之刃：每回合最多蓄 1 次 ----
  {
    const { g, p, e } = mk(); p.equips.weapon = g.makeCard('fenxinzhiren'); p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.burnCards(p, p.hand.splice(0), '测试'); assert.equal(p.flags.emberBladeBonus, 1, '一回合烧两张也只蓄 1 次');
    e.hp = 20; await g.resolveAttack(p, CARD_BY_ID.jinren, g.makeCard('jinren'), e, {}); assert.equal(e.hp, 16, '烬刃 3 + 焚薪之刃 1 = 4');
    assert.equal(p.flags.emberBladeBonus, 0);
  }
  // ---- 烬核容器：不再改余烬上限；每回合首焚选择一名角色造成1点火伤并回复 ----
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.jinwu, 0, false), spec(HERO_BY_ID.ramesses, 1, true)] });
    g.turnSeat = 0; let p = g.players[0], e = g.players[1]; p.hp = 8; p.maxHp = 8; e.hp = 20; p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    p.equips.treasure = g.makeCard('jinherongqi'); assert.equal(g.resourceCapOf(p), 3);
    let burning = g.burnCards(p, [p.hand.pop()], '测试');
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberCore')); g.act(p.id, { type: 'choose', choice: 'skip' }); await burning;
    assert.equal(e.hp, 20); assert.equal(p.hp, 8, '跳过时伤害和回复都不发生');
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 20, '每回合只提供一次选择');
    p.flags = {}; g.turnSeat = 1; p.emberBurnedTotal = 5; p.hp = 6; p.hand = [g.makeCard('taijibu')];
    burning = g.burnCards(p, [p.hand.pop()], '测试'); assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberCore')); g.act(p.id, { type: 'choose', choice: e.id }); await burning;
    assert.equal(e.hp, 19, '选择的敌方角色受到 1 点火焰伤害'); assert.equal(p.hp, 8, '自己不受伤害，累计≥6时回复 2 点');
  }
  // ---- 余温回春：必须≥3层烬火 ----
  {
    let { g, p } = mk(); p.hp = 4; p.resource = 2; p.emberFlameLevel = 2; p.drawPile = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('yuwenhuichun'), null, {}); assert.equal(p.hp, 5, '2层烬火不触发额外回复');
    ({ g, p } = mk()); p.hp = 4; p.resource = 2; p.emberFlameLevel = 3; p.drawPile = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('yuwenhuichun'), null, {}); assert.equal(p.hp, 6);
    ({ g, p } = mk()); p.emberBurnedTotal = 3; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(p.emberFlameLevel, 1); p.emberBurnedTotal = 11; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(p.emberFlameLevel, 3); p.emberBurnedTotal = 40; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(p.emberFlameLevel, 3, '烬火最多3层');
  }
  // ---- 烬墟爆燃：3余烬、随机烬墟牌、攻击2/其他1、每回合1次 ----
  {
    let { g, p, e } = mk(); p.resource = 3; p.burnPile = [g.makeCard('taijibu')];
    await g.useCardInstance(p, g.makeCard('jinxubaoran'), e.id, {});
    assert.equal(p.resource, 0); assert.equal(e.hp, 19); assert.equal(p.burnPile.length, 0); assert(p.flags.emberDetonateUsed);
    assert(p.discard.some(c => c.id === 'taijibu'), '随机抽取的牌离开烬墟');
    p.resource = 3; p.burnPile = [g.makeCard('jinren')]; p.hand = [g.makeCard('jinxubaoran')];
    assert(!g.getPlayActions(p).some(a => a.cardId === 'jinxubaoran'), '每回合限1次');
    ({ g, p, e } = mk()); p.resource = 3; p.burnPile = [g.makeCard('jinren')]; await g.useCardInstance(p, g.makeCard('jinxubaoran'), e.id, {}); assert.equal(e.hp, 18, '抽到攻击牌造成2点火焰伤害');
    ({ g, p, e } = mk()); p.resource = 3; p.hand = [g.makeCard('jinxubaoran')]; assert(!g.getPlayActions(p).some(a => a.cardId === 'jinxubaoran'), '烬墟为空不能使用');
  }
  // ---- 余烬焚身：3余烬，2点火伤，护盾先结算 ----
  {
    let { g, p, e } = mk(); p.resource = 3; e.shield = 1; await g.useCardInstance(p, g.makeCard('yujinfenshen'), e.id, {});
    assert.equal(p.resource, 0); assert.equal(e.shield, 0); assert.equal(e.hp, 19, '2点火伤先扣护盾1，余下1扣体力');
    ({ g, p, e } = mk()); p.resource = 2; await g.useCardInstance(p, g.makeCard('yujinfenshen'), e.id, {}); assert.equal(e.hp, 20, '不足3余烬不能生效');
  }
  console.log('更新 1.92.0：余烬国度 Excel 校对与新增卡牌测试全部通过');
})().catch(e => { console.error(e); process.exit(1); });
