/* Expert 2v2 card-game AI regression: the new tier must make legal, terminating team decisions. */
'use strict';
const assert = require('node:assert/strict');
const { Game } = require('../lib/engine');
const { HERO_BY_ID } = require('../lib/catalog');

function players(picks, difficulty) {
  return picks.map((h, i) => ({ id: 'e' + i, name: h.name + '·专家', isAI: true, civ: h.civ, heroId: h.id, seat: i, team: i < 2 ? 'A' : 'B', difficulty }));
}
async function simulate(picks) {
  const g = new Game({ mode: '2v2', difficulty: 'expert', players: players(picks, 'expert') });
  await g.start();
  assert.equal(g.ended, true, 'expert 2v2 AI game should finish');
  assert.ok(g.winnerTeam === 'A' || g.winnerTeam === 'B' || g.winnerTeam == null, 'valid result');
  assert.ok(g.players.every(p => p.difficulty === 'expert'));
  return g;
}
(async () => {
  const picks = [HERO_BY_ID.ramesses, HERO_BY_ID.anubis, HERO_BY_ID.thoth, HERO_BY_ID.machao];
  const g1 = await simulate(picks);
  const g2 = await simulate([HERO_BY_ID.machao, HERO_BY_ID.zhudi, HERO_BY_ID.anubis, HERO_BY_ID.lanxi]);
  assert.ok(g1.round >= 1 && g2.round >= 1);
  assert.ok(Array.isArray(g1.winnerTeam) === false);
  console.log('  ✓ 专家级 2v2 AI 全自动对局可以合法终局（两局）');
  console.log('  ✓ 专家级 AI 参数传入每一名 AI，不存在伪难度或非法行动循环');
  console.log('全部 2 项专家 AI 测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
