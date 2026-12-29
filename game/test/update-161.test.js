/* 1.61.0 · 新圣驼坐骑、解控牌同名上限2、主公局AI补位与界面修订的回归测试 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID, DECK_IDS, buildDeck } = require('../lib/catalog');
const { validateDeckCards, STARTER_DECKS } = require('../lib/decks');

(async () => {
  // 图二：五张新解控牌从最多 1 张变为最多 2 张。
  for (const id of ['qingxinling', 'jingzuixiang', 'fangqimen', 'tuichaoqingsha', 'huike']) {
    assert.equal(CARD_BY_ID[id].maxCopies, 2, id + ' 应最多携带 2 张');
  }
  assert.equal(CARD_BY_ID.shengtuo.name, '圣驼坐骑');
  assert.equal(CARD_BY_ID.shengtuo.civ, 'eg');
  assert.equal(CARD_BY_ID.shengtuo.kind, 'equip');
  assert.equal(CARD_BY_ID.shengtuo.slot, 'mount');
  assert(DECK_IDS.eg.some(([id, n]) => id === 'shengtuo' && n === 1), '埃及默认牌组应加入圣驼坐骑');
  assert(buildDeck('eg').includes('shengtuo'));
  assert.equal(buildDeck('eg').length, 35, '加入新坐骑后埃及默认蛋组仍为35张');
  assert.equal(validateDeckCards('eg', STARTER_DECKS.find(d => d.id === 'pre_eg_ritual').cards).reduce((s, [, n]) => s + n, 0), 35);
  console.log('  ✓ 圣驼坐骑入埃及默认牌组，圣仪续航套35张合法；五张解控牌同名上限改为2');

  const raw = (h, i, team) => ({ id: 'c' + i, name: '测试' + i, isAI: true, civ: h.civ, heroId: h.id, seat: i, team, difficulty: 'normal' });
  const choices = [HERO_BY_ID.watt, HERO_BY_ID.zhudi, HERO_BY_ID.machao, HERO_BY_ID.ramesses];
  let g = new Game({ mode: '2v2', players: choices.map((h, i) => raw(h, i, i < 2 ? 'A' : 'B')) });
  let [a, b, c, d] = g.players;
  d.hp = d.maxHp = 6; c.hp = c.maxHp = 6; c.hand = []; d.hand = [];
  a.equips.mount = g.makeCard('shengtuo');
  a.equips.weapon = g.makeCard('jiguangliannu'); // 攻击范围+1，让两个敌人都在范围内
  a.hand = [g.makeCard('taijibu')]; // 圣驼弃牌费用；AI 默认会选它（无刻痕/uid靠前）
  await g.useCardInstance(a, g.makeCard('dundazuoye'), c.id, {});
  assert.equal(c.hp, 5, '主目标受到 1 点伤害');
  assert.equal(d.hp, 5, '圣驼坐骑弃 1 张牌后可以额外攻击第二个目标');
  assert.ok(g.log.some(l => l.cardId === 'shengtuo' && l.actorId === a.id && l.targetId === d.id), '应记录圣驼额外目标');
  console.log('  ✓ 圣驼坐骑：使用攻击牌时弃1张牌，额外指定并结算第二个目标');

  // 不装备圣驼时不加目标。
  g = new Game({ mode: '2v2', players: choices.map((h, i) => raw(h, i, i < 2 ? 'A' : 'B')) });
  [a, b, c, d] = g.players;
  d.hp = d.maxHp = 6; c.hp = c.maxHp = 5; c.hand = []; d.hand = []; a.hand = [];
  a.equips.weapon = g.makeCard('jiguangliannu');
  await g.useCardInstance(a, g.makeCard('dundazuoye'), c.id, {});
  assert.equal(d.hp, 6, '未装备圣驼坐骑不应额外攻击');
  console.log('  ✓ 未装备圣驼坐骑时不会额外指定目标');

  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert(!app.includes('账号系统已重置'), '登录页的账号重置文本应已删除');
  assert(app.includes("const aiFillMode = room.mode === '2v2' || (room.mode === 'lord' && room.seats.length > 2)"), '超过2人的主公局应开放 AI 补位');
  assert(app.includes("e.target.closest('.tcard-wrap[data-card-id]')"), '只有悬停/按住实际卡牌 UI 才触发详情');
  console.log('  ✓ 账号重置文本已去掉；主公局AI补位UI已开通；卡牌详情只认 .tcard-wrap 实体');

  console.log('全部 5 组 1.61.0 圣驼/房间/上限/界面修订测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
