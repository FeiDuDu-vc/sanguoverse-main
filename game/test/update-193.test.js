'use strict';
/* 1.93.0 · 新资源牌烬卫：3余烬召唤2体力烬卫，每回合可替主人承受1点伤害 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { CARD_BY_ID, SUMMONS, CARDS, CIVS, RULES, DECK_IDS } = require('../lib/catalog');
const { validateDeckCards } = require('../lib/decks');
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1600) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(2); } return !!fn(); };
function spec(hero, seat, isAI = false) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' }; }
function mk(ai0 = false, ai1 = true) {
  const g = new Game({ mode: '1v1', players: [spec({ id: 'jinwu', name: '烬巫', civ: 'ember' }, 0, ai0), { id: 'p1', name: 'P1', isAI: !!ai1, civ: 'eg', heroId: 'ramesses', seat: 1, team: 'B', difficulty: 'normal' }] });
  g.turnSeat = 0; const me = g.players[0], foe = g.players[1]; me.hp = me.maxHp = 8; foe.hp = foe.maxHp = 20; foe.hand = []; me.drawPile = [];
  return { g, me, foe };
}

(async () => {
  // ---- 文案 / 资源 / 召唤定义 / 图片 ----
  const c = CARD_BY_ID.jinwei; assert(c, '烬卫必须存在');
  assert.equal(c.name, '烬卫'); assert.equal(c.civ, 'ember'); assert.equal(c.kind, 'resource'); assert.equal(c.count, 0); assert.equal(c.deckable, true);
  assert.equal(c.desc, '消耗 3 枚余烬，召唤 1 个「烬卫」，血量为2，当你受到伤害时，烬卫可替你承受 1 点伤害；每回合限 1 次。');
  assert.equal(c.flavor, '灰烬凝成壁垒，替主人挡住来袭的烈焰');
  assert(c.shortDesc.includes('耗3余烬') && c.shortDesc.includes('2体力') && c.shortDesc.includes('承伤1点'));
  assert.equal(CARDS.length, 146); assert.equal(CARDS.filter(x => x.civ === 'ember').length, 31);
  assert.equal(CARDS.filter(x => x.civ === 'ember' && x.deckable).length, 15);
  assert.equal(validateDeckCards('ember', DECK_IDS.ember).reduce((s, [, n]) => s + n, 0), 35, '新增烬卫为可选牌，不改变35张默认牌组');
  const sd = SUMMONS.jinwei; assert(sd); assert.equal(sd.name, '烬卫'); assert.equal(sd.hp, 2); assert.equal(sd.maxHp, 2); assert.equal(sd.cardId, 'jinwei');
  assert.equal(sd.tokenImg, '/assets/ember/jinwei.png'); assert(sd.desc.includes('承受 1 点伤害') && sd.desc.includes('每回合限 1 次'));
  for (const f of ['assets/card-face/jinwei.jpg', 'assets/cards/jinwei.png', 'assets/ember/jinwei.png']) assert(fs.existsSync(path.join(root, 'public', f)), '缺少烬卫素材 ' + f);
  const png = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', 'jinwei.png'));
  assert.equal(png.readUInt32BE(16), 900); assert.equal(png.readUInt32BE(20), 1260);
  assert(fs.existsSync(path.join(root, '..', '余烬国度', '烬卫插画.png')) && fs.existsSync(path.join(root, '..', '余烬国度', '烬卫战斗.png')));
  assert(JSON.stringify(CIVS.ember.mechanics).includes('烬卫'));
  assert(JSON.stringify(RULES).includes('烬卫') && JSON.stringify(RULES).includes('每回合限 1 次'));
  assert(appSrc.includes('ember-summon-zone') && appSrc.includes("choiceType === 'jinwei'"), '前端需有烬卫召唤区和承伤弹窗标签');
  assert(appSrc.includes("guard ? '1/1' : '0/1'") && appSrc.includes('每名角色最多拥有 1 个烬卫'), '烬卫召唤区只能显示一个位置（0/1 或 1/1）');

  // ---- 消耗 3 余烬，召唤 2 体力烬卫 ----
  {
    const { g, me, foe } = mk(); me.hand = [g.makeCard('jinwei')]; me.resource = 2;
    assert(!g.getPlayActions(me).some(a => a.cardId === 'jinwei'), '2 余烬时不能使用');
    me.resource = 3; const act = g.getPlayActions(me).find(a => a.cardId === 'jinwei'); assert(act, '3 余烬且有空召唤位时可使用烬卫');
    await g.executePlayAction(me, act);
    assert.equal(me.resource, 0); assert.equal(me.hand.length, 0); assert.equal(me.summons.length, 1);
    const guard = me.summons[0]; assert.equal(guard.type, 'jinwei'); assert.equal(guard.hp, 2); assert.equal(guard.maxHp, 2);
    assert.equal(guard.name, '烬卫'); assert.equal(guard.ownerId, me.id);
    assert(g.log.some(l => l.type === 'summon' && l.summonType === 'jinwei' && l.summonAction === 'spawn'));
    // 每名角色只能放一个烬卫；满血或空召唤位也不能再放第二个
    me.hand = [g.makeCard('jinwei')]; me.resource = 3;
    assert(!g.getPlayActions(me).some(a => a.cardId === 'jinwei'), '已经有烬卫时不能再使用');
    await g.useCardInstance(me, g.makeCard('jinwei'), null, {});
    assert.equal(me.resource, 3, '已有烬卫时直接调用也不会消耗余烬'); assert.equal(me.summons.filter(s => s.type === 'jinwei').length, 1);
    me.summons = []; me.hand = [g.makeCard('jinwei')]; me.resource = 3;
    assert(g.getPlayActions(me).some(a => a.cardId === 'jinwei'), '上一个烬卫离场后可以再放一个');
  }

  // ---- 受到伤害时可让烬卫承受1点；只承受1点，不是全部 ----
  {
    const { g, me, foe } = mk(); const guard = g.makeSummon(me, 'jinwei'); me.hp = 8;
    const fight = g.dealDamage(foe, me, 3, { attack: true, sourceType: 'attack' });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'jinwei'), '持有烬卫受到伤害时应弹出承伤选择');
    assert.equal(g.pending.playerId, me.id); assert(g.pending.options.some(o => o.value === 'absorb') && g.pending.options.some(o => o.value === 'take'));
    g.act(me.id, { type: 'choose', choice: 'absorb' }); await fight;
    assert.equal(guard.hp, 1, '烬卫只承受1点，2→1'); assert.equal(me.hp, 6, '3点伤害剩余2点由主人承受');
    assert.equal(guard.type, 'jinwei'); assert(g.log.some(l => l.type === 'absorb' && l.summonType === 'jinwei' && l.amount === 1));
  }

  // ---- 每回合限 1 次；换回合后可再次发动 ----
  {
    const { g, me, foe } = mk(); const guard = g.makeSummon(me, 'jinwei'); me.hp = 8;
    let fight = g.dealDamage(foe, me, 1, { attack: true });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'jinwei')); g.act(me.id, { type: 'choose', choice: 'absorb' }); await fight;
    assert.equal(me.hp, 8); assert.equal(guard.hp, 1);
    await g.dealDamage(foe, me, 2, { attack: true });
    assert.equal(me.hp, 6, '同回合第二次不再弹窗、烬卫不承伤'); assert.equal(guard.hp, 1);
    g.turnSeat = 1; // 换一个行动回合，每回合限1次重置
    fight = g.dealDamage(foe, me, 1, { attack: true });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'jinwei'), '下个回合可再次承伤'); g.act(me.id, { type: 'choose', choice: 'absorb' }); await fight;
    assert.equal(me.hp, 6); assert.equal(guard.hp, 0); assert(!me.summons.some(s => s.type === 'jinwei'), '体力归零的烬卫退场');
  }

  // ---- 拒绝后可在同回合后续伤害再选（未消耗本回合次数） ----
  {
    const { g, me, foe } = mk(); g.makeSummon(me, 'jinwei'); me.hp = 8;
    let fight = g.dealDamage(foe, me, 1, { attack: true });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'jinwei')); g.act(me.id, { type: 'choose', choice: 'take' }); await fight;
    assert.equal(me.hp, 7);
    fight = g.dealDamage(foe, me, 1, { attack: true });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'jinwei'), '拒绝不占用本回合唯一的发动机会');
    g.act(me.id, { type: 'choose', choice: 'absorb' }); await fight; assert.equal(me.hp, 7);
  }

  // ---- AI 自动选择承伤，不挂起 ----
  {
    const { g, me, foe } = mk(true, true); const guard = g.makeSummon(me, 'jinwei'); me.hp = 5;
    await g.dealDamage(foe, me, 2, { attack: true });
    assert.equal(g.pending, null); assert.equal(guard.hp, 1); assert.equal(me.hp, 4);
  }
  console.log('更新 1.93.0：烬卫测试全部通过');
})().catch(e => { console.error(e); process.exit(1); });
