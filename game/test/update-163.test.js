'use strict';
/* 1.63.0 联机整回合倒计时；1.80.0 起超时不再 AI 接管（本文件验证计时与无 AI）；神农丹部分在 1.65 最终更正为回复1点/满血摸1张 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID } = require('../lib/catalog');
const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms));
const waitFor = async (cond, ms = 2000) => { const end = Date.now() + ms; while (Date.now() < end) { if (cond()) return true; await sleep(5); } return !!cond(); };

(async () => {
  // 神农丹：回复 1 点体力；若体力值已满，改为摸 1 张牌。
  assert.equal(CARD_BY_ID.shennongdan.desc, '回复 1 点体力。若体力值已满，改为摸 1 张牌。');
  const g0 = new Game({ mode: '1v1', players: [
    { id: 'h', name: 'H', isAI: true, civ: HERO_BY_ID.zhudi.civ, heroId: 'zhudi', seat: 0, team: 'A' },
    { id: 'a', name: 'A', isAI: true, civ: HERO_BY_ID.machao.civ, heroId: 'machao', seat: 1, team: 'B' }
  ] });
  const h0 = g0.players[0];
  h0.hp = 5; h0.maxHp = 10;
  await g0.useCardInstance(h0, g0.makeCard('shennongdan'), null, {});
  assert.equal(h0.maxHp, 10, '神农丹不再增加体力上限');
  assert.equal(h0.hp, 6, '未满体力时回复 1 点：5→6');
  assert(!g0.log.some(l => l.cardId === 'shennongdan' && l.maxHpDelta), '神农丹不再有体力上限+1记录');
  // 满体力：改为摸 1 张牌，体力/上限不变。
  h0.hp = h0.maxHp; h0.hand = []; h0.drawPile = [g0.makeCard('taijibu')];
  await g0.useCardInstance(h0, g0.makeCard('shennongdan'), null, {});
  assert.equal(h0.maxHp, 10); assert.equal(h0.hp, 10);
  assert.equal(h0.hand.length, 1, '体力值已满改为摸1张牌');
  // 濒死自救沿用同一套 1 点回复：0→1。
  h0.hp = 0; h0.maxHp = 10; h0.hand = [g0.makeCard('shennongdan')];
  await g0.handleDying(h0, null, '测试');
  assert.equal(h0.alive, true);
  assert.equal(h0.maxHp, 10, '濒死自救也不增加体力上限');
  assert.equal(h0.hp, 1, '濒死时 0→1，只回复1点');
  console.log('  ✓ 神农丹：回复1点体力；体力值已满则摸1张牌（不再加上限）');

  // 联机整回合倒计时：一次出牌后 deadline 不重置；到期后自动结束本回合，但不再由 AI 接管。
  const g = new Game({ mode: '1v1', isOnline: true, actionTimeoutMs: 700, aiPaceMs: 0, startingSeat: 0, players: [
    { id: 'h', name: '玩家H', isAI: false, civ: HERO_BY_ID.zhudi.civ, heroId: 'zhudi', seat: 0, team: 'A', difficulty: 'normal' },
    { id: 'a', name: 'AI对手', isAI: true, civ: HERO_BY_ID.machao.civ, heroId: 'machao', seat: 1, team: 'B', difficulty: 'normal' }
  ] });
  const h = g.players[0];
  const done = g.start();
  assert(await waitFor(() => g.pending && g.pending.playerId === 'h' && g.pending.kind === 'play', 2000), '轮到真人玩家出牌');
  const firstDeadline = g.pending.deadline;
  assert(g.turnDeadline && firstDeadline === g.turnDeadline, '出牌阶段设置整回合 deadline');
  const firstView = g.getView('h');
  assert.equal(firstView.turnDeadline, firstDeadline, 'getView 向前端提供 turnDeadline');
  assert.equal(firstView.players.find(p => p.id === 'h').afk, false);

  h.hand.push(g.makeCard('pozhensuo'));
  const action = g.getPlayActions(h).find(a => a.type === 'playCard' && a.targets && a.targets.valid.length);
  assert(action, '存在可用的攻击牌动作');
  g.act('h', { type: 'playCard', cardUid: action.cardUid, targetId: action.targets.valid[0], costCardUid: null });
  assert(await waitFor(() => (g.pending && g.pending.playerId === 'h' && g.pending.kind === 'play') || g.ended, 2000), '出牌结算后再次回到玩家出牌阶段');
  assert.equal(h.afk, false, '还没到期限不应挂机');
  assert.equal(g.pending.deadline, firstDeadline, '出一张牌不应重置整回合倒计时');
  assert.equal(g.turnDeadline, firstDeadline, 'turnDeadline 保持首张出牌时的绝对时间');

  assert(await waitFor(() => g.log.some(l => l.actorId === h.id && /自动结束本回合.*不启用 AI 托管/.test(l.text)), 2500), '倒计时结束后自动结束本回合且不启用 AI 托管');
  assert.equal(h.afk, false, '超时不再设置 afk / AI 接管');
  assert.equal(g.afkVote, null, '只有一名真人、没有其他真人可投票时不发起投票');
  assert.notEqual(g.turnDeadline, firstDeadline, '超时后清除旧整回合 deadline（若已进入下一回合则是新的 deadline）');
  const afterTimeoutView = g.getView('h');
  assert.equal(afterTimeoutView.players.find(p => p.id === h.id).afk, false, '视角不再广播 afk=true');
  const cardsAtTimeout = h.stats.cardsPlayed;
  await sleep(400);
  assert.equal(h.stats.cardsPlayed, cardsAtTimeout, '超时后没有人替玩家 H 自动出牌');
  assert.equal(h.afk, false);

  // 清理仍可能运行的测试对局，避免测试进程被真实时长计时器拖住。
  g.ended = true; g.pending = null; g._clearPendingTimer();
  if (g.afkVoteTimer) clearTimeout(g.afkVoteTimer);
  await Promise.race([done, sleep(30)]);

  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert(app.includes('function afkVotePanelHtml'), '前端有挂机投票面板');
  assert(app.includes('data-act="afk-vote"'), '前端有挂机投票按钮接线');
  assert(app.includes('挂机投票'), '前端有挂机投票标识');
  assert(!app.includes('挂机 · AI接管'), '旧 AI 接管标识已移除');
  assert(!app.includes('判定挂机并由 AI 接管'), '旧 AI 接管倒计时提示已移除');
  assert(app.includes('超时将自动结束当前操作'), '倒计时悬停提示说明新的超时规则');
  console.log('  ✓ 联机出牌不重置整回合倒计时，超时自动结束且不使用 AI 托管（前端改为挂机投票）');

  console.log('全部 2 组 1.63.0 超时挂机 / 神农丹（1.65 最终更正）测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
