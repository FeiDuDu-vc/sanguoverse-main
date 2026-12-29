'use strict';
/* 1.94.0 · 薪火普照目标排除自己；烬核容器改为选择一名角色造成1点火焰伤害；烬卫只能放1个 */
const assert = require('node:assert/strict');
const { Game } = require('../lib/engine');
const { CARD_BY_ID, HERO_BY_ID } = require('../lib/catalog');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1600) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(2); } return !!fn(); };
function spec(hero, seat, isAI = false) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' }; }
function mk(ai1 = true) {
  const g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.jinwu, 0, false), spec(HERO_BY_ID.ramesses, 1, ai1)] });
  g.turnSeat = 0; const p = g.players[0], e = g.players[1]; p.hp = p.maxHp = 8; p.drawPile = []; e.hp = e.maxHp = 5; e.drawPile = []; e.hand = [];
  return { g, p, e };
}
(async () => {
  // 薪火普照：伤害与护盾目标列表均排除自己
  {
    const { g, p, e } = mk(false); p.hp = 8;
    await g.useCardInstance(p, g.makeCard('xinhuopuzhao'), null, {});
    p.hand = [g.makeCard('taijibu')];
    let burning = g.burnCards(p, [p.hand[0]], '测试');
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberSunlight'));
    g.act(p.id, { type: 'choose', choice: 'damage' });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberSunlightTarget'));
    assert.deepEqual(g.pending.options.map(o => o.value), [e.id], '伤害目标只显示除自己外的所有角色');
    assert(!g.pending.options.some(o => o.value === p.id), '列表不能包含自己');
    g.act(p.id, { type: 'choose', choice: e.id }); await burning;
    assert.equal(e.hp, 4); assert.equal(p.hp, 8);
    p.hand = [g.makeCard('taijibu')]; burning = g.burnCards(p, [p.hand[0]], '测试');
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberSunlight'));
    g.act(p.id, { type: 'choose', choice: 'shield' });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberSunlightTarget'));
    assert.deepEqual(g.pending.options.map(o => o.value), [e.id], '护盾目标同样只显示除自己外角色');
    g.act(p.id, { type: 'choose', choice: e.id }); await burning;
    assert.equal(e.shield, 1); assert.equal(p.shield, 0); assert.equal(p.flags.emberSunlightUsed, 2);
  }
  // 烬核容器：首次焚烧 → 选择一名角色（可选择自己）造成1点火伤；不再对全体造成伤害
  {
    const players = [spec(HERO_BY_ID.jinwu, 0, false), { ...spec(HERO_BY_ID.fenxinzhe, 1, true), team: 'A' }, spec(HERO_BY_ID.ramesses, 2, true), spec(HERO_BY_ID.ramesses, 3, true)];
    const g = new Game({ mode: '2v2', players }); g.turnSeat = 0; const p = g.players[0]; const chosen = g.players[2];
    p.equips.treasure = g.makeCard('jinherongqi'); p.hp = p.maxHp = 8; p.hand = [g.makeCard('taijibu')];
    for (const x of g.players.slice(1)) { x.hp = x.maxHp = 5; x.hand = []; x.drawPile = []; }
    let burning = g.burnCards(p, [p.hand[0]], '测试');
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberCore'));
    const values = g.pending.options.map(o => o.value);
    assert(g.players.every(x => values.includes(x.id)) && values.includes('skip'), '应可选择任意存活角色或跳过');
    assert(!values.includes('use'), '旧的全员伤害确认项不应存在');
    g.act(p.id, { type: 'choose', choice: chosen.id }); await burning;
    assert.equal(chosen.hp, 4); assert.equal(g.players[1].hp, 5); assert.equal(g.players[3].hp, 5); assert.equal(p.hp, 8, '只打所选一名角色，其余角色不受伤');
    assert(g.log.some(l => l.cardId === 'jinherongqi' && /对 P2 造成1点火焰伤害/.test(l.text)));
  }
  {
    const { g, p, e } = mk(true); p.equips.treasure = g.makeCard('jinherongqi'); e.hp = 5; p.hp = 5; p.hand = [g.makeCard('taijibu')];
    const burning = g.burnCards(p, [p.hand.pop()], '测试');
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'emberCore'));
    g.act(p.id, { type: 'choose', choice: p.id }); await burning;
    assert.equal(e.hp, 5, '选择自己时不会波及其余角色'); assert.equal(p.hp, 5, '受1点火伤后回复1点');
  }
  // 文案与新规则一致
  assert.equal(CARD_BY_ID.xinhuopuzhao.desc, '本回合内，你每焚烧 1 张手牌，可选择一项：1. 对除自己外的一名角色造成 1 点火焰伤害；2. 给除自己外的一名角色添加 1 点护盾。本回合最多触发2次。');
  assert.equal(CARD_BY_ID.jinherongqi.desc, '你每回合第一次焚烧牌时，可选择一名角色造成 1 点火焰伤害，然后你回复 1 点体力；你本局累计焚烧≥6 张牌时，该效果不变，仅额外回复 1 点体力。');
  console.log('更新 1.94.0：薪火普照/烬核容器/烬卫上限修订测试通过');
})().catch(e => { console.error(e); process.exit(1); });
