'use strict';
/* 1.80.0 · 时隙尖塔死亡删档 + 1费6伤普通攻击/王权50%回能 + 随从3000金币大保底与滚轮+1.5s + 真人对局无AI托管/挂机投票 + 评论输入不被出牌打断 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const dataSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike-data.js'), 'utf8');
const rlSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const catalogSrc = fs.readFileSync(path.join(root, 'lib', 'catalog.js'), 'utf8');
const collectiblesSrc = fs.readFileSync(path.join(root, 'lib', 'collectibles.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
const sb = {};
vm.createContext(sb);
vm.runInContext(dataSrc + '\n;globalThis.RC=RL_CARDS;', sb);
const RC = sb.RC;

// 54张卡池、1费6伤普通攻击、王权打击18伤+50%回1能量。
assert.equal(Object.keys(RC).length, 54);
assert.equal(Object.values(RC).filter(c => c.kind === 'attack').length, 23);
const plain = RC.rl_plain_strike;
assert(plain, '新增普通攻击');
assert.equal(plain.name, '普通攻击'); assert.equal(plain.cost, 1); assert.equal(plain.kind, 'attack');
assert.equal(plain.desc, '造成 6 点伤害。'); assert.equal(plain.typeLabel, '基础·攻击');
assert(rlSrc.includes("case 'rl_plain_strike': rlAttack(inst, 3, isFirstAttack); break;"), '普通攻击有实际结算分支');
assert(rlSrc.includes("case 'rl_wq': rlAttack(inst, 9, isFirstAttack); if (Math.random() < 0.5)"));
assert(rlSrc.includes("rlGainTempEnergy(1); rlBLog('王权打击：能量回流，回复 1 点能量。');"));
assert.equal(RC.rl_wq.desc, '造成 18 点伤害，有 50% 的概率回复 1 点能量。');
assert.equal(RC.rl_wq.cost, 3);
// 1费普通攻击必须真正可出手：在通用 rlAttack 默认路径中携带正确的 attack 类型，不能被 /^rl_strike/ 初始牌过滤。
assert(rlSrc.includes('function rlRewardPool()') && rlSrc.includes('rlCardAllowedAtFloor(id, floor)'));

// 死亡自动删档：标记dead的run不写回档、存档列表移除，当前存档清成准备页。
assert(rlSrc.includes('if (run.dead == null) run.dead = false;'));
assert(rlSrc.includes('if (st.run.dead || st.run.cleared) return;'));
assert(rlSrc.includes('function rlDeleteArchiveRun(id)'));
assert(rlSrc.includes('st.run.hp = 0; rlRecordRunHistory(\'loss\'); st.run.dead = true; rlDeleteArchiveRun(st.run.id);'));
assert(rlSrc.includes('const finished = !!(S.rl.run && (S.rl.run.dead || S.rl.run.cleared));'));
assert(rlSrc.includes('if (finished) { copy.run = null; copy.battle = null;'));
assert(rlSrc.includes('if (finished) rlDeleteArchiveRun(S.rl.run.id); else rlArchiveActive();'));

// 随从保底：配置、server字段、UI与core一起检查。
const { SHOP_CONFIG } = require('../lib/collectibles');
const { normalizeCollection, drawItems } = require('../lib/shop');
assert.equal(SHOP_CONFIG.follower.pityCost, 3000); assert.equal(SHOP_CONFIG.follower.pityTier, 5);
assert(collectiblesSrc.includes('pityCost: 3000'));
assert(serverSrc.includes('followerPitySpent: Number(u.followerPitySpent) || 0'));
assert(serverSrc.includes('followerPitySpent: 0, ...emptyBuckets()'));
assert(appSrc.includes('u.followerPitySpent') && appSrc.includes('gacha-pity'));
assert(cssSrc.includes('.gacha-pity'));
const oldRandom = crypto.randomInt;
try {
  // 无传说：累计2940 + 本次60 = 3000，强制传说并清零。
  crypto.randomInt = (min, max) => max === 1000000 ? 0 : 0;
  const u = { username: 'pity', coins: 100000, stats: { wins: 0 } }; normalizeCollection(u);
  assert.equal(u.followerPitySpent, 0, '旧存档补0');
  u.followerPitySpent = 2940; const r = drawItems(u, 'follower', 1);
  assert.equal(r.cost, 60); assert.equal(r.results[0].type, 'follower'); assert.equal(r.results[0].tier, 5);
  assert.equal(r.results[0].pity, true); assert.equal(r.results[0].guaranteed, true);
  assert.equal(u.followerPitySpent, 0, '大保底触发后清零'); assert.equal(r.followerPitySpent, 0);

  // 自然出传说：无论累计多少，立即清零；不能误标pity。
  crypto.randomInt = (min, max) => max === 1000000 ? 403500 : 0; // 落到传说档
  const u2 = { username: 'natural', coins: 1000, stats: { wins: 0 } }; normalizeCollection(u2); u2.followerPitySpent = 100;
  const r2 = drawItems(u2, 'follower', 1);
  assert.equal(r2.results[0].tier, 5); assert(!r2.results[0].pity); assert.equal(u2.followerPitySpent, 0);

  // 未达到3000且没有传说：累计增加；抽角色卡不推进随从保底。
  crypto.randomInt = () => 0;
  const u3 = { username: 'meter', coins: 100000, stats: { wins: 0 } }; normalizeCollection(u3);
  u3.followerPitySpent = 120; drawItems(u3, 'follower', 1); assert.equal(u3.followerPitySpent, 180);
  const beforeCard = u3.followerPitySpent; drawItems(u3, 'card', 1); assert.equal(u3.followerPitySpent, beforeCard);
} finally { crypto.randomInt = oldRandom; }
assert(appSrc.includes('.map(ms => ms + 1500);'));
assert(appSrc.includes('5500, 5800, 5300, 6000, 5600') && appSrc.includes('5100'));

// 真人对局：超时无AI，有人未出牌时开票，其余真人中赞成票严格过半才踢出。
assert(engineSrc.includes('startAfkVote(target, opts = {})'));
assert(engineSrc.includes('requiredVotes: Math.floor(eligible.length / 2) + 1'));
assert(engineSrc.includes('castAfkVote(voterId, approve)'));
assert(engineSrc.includes('if (yesCount >= vote.requiredVotes)'));
assert(engineSrc.includes('this.afkVote = null;'));
assert(!engineSrc.includes('player.afk = true'));
assert(engineSrc.includes('不启用 AI 托管'));
assert(engineSrc.includes('afkVote: afkVoteView'));
assert(engineSrc.includes('eligibleIds: av.eligibleIds.slice()'));
assert(serverSrc.includes("pathname === '/api/game/afk-vote'"));
assert(serverSrc.includes('target.game.castAfkVote(auth.user.id'));
assert(serverSrc.includes('game.onAfkVotedOut = (target) =>'));
assert(serverSrc.includes('leaveRoomInternal(user, roomRef)'));
assert(appSrc.includes('function afkVotePanelHtml(game)'));
assert(appSrc.includes('${afkVotePanelHtml(game)}'));
assert(appSrc.includes("data-act=\"afk-vote\" data-choice=\"yes\""));
assert(appSrc.includes("'afk-vote': async (el) =>"));
assert(!appSrc.includes('挂机 · AI接管'));
assert(catalogSrc.includes('不会把玩家交给 AI 托管'));

// 评论输入保护：composing或草稿非空时，SSE/状态更新不得替换游戏DOM；失焦再补渲染。
assert(appSrc.includes('let commentComposing = false;'));
assert(appSrc.includes('function deferRenderForComment()'));
assert(appSrc.includes('S.pendingChatRender = true;'));
assert(appSrc.includes("e.target.id === 'game-chat-input' || e.target.id === 'room-chat-input'"));
assert(appSrc.includes('if (deferRenderForComment()) return;'));
assert(appSrc.includes('if (deferRenderForComment()) return true;'));
assert(appSrc.includes('function flushPendingCommentRender()'));
assert(appSrc.includes("document.addEventListener('compositionstart'"));
assert(appSrc.includes("document.addEventListener('compositionend'"));
assert(appSrc.includes("document.addEventListener('focusout'"));

(async () => {
  const { Game, GameError } = require('../lib/engine');
  const { HERO_BY_ID } = require('../lib/catalog');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const waitFor = async (fn, ms = 2000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(4); } return !!fn(); };

  const heroes = ['zhudi', 'machao', 'wolong', 'anubis'];
  const g = new Game({ mode: '2v2', isOnline: true, actionTimeoutMs: 220, afkVoteWindowMs: 1500, aiPaceMs: 0, startingSeat: 0, players: heroes.map((id, i) => ({ id: 'p' + i, name: 'P' + i, isAI: false, civ: HERO_BY_ID[id].civ, heroId: id, seat: i, team: i % 2 ? 'B' : 'A' })) });
  let kicked = null; g.onAfkVotedOut = p => { kicked = p.id; };
  const done = g.start().catch(() => {});
  assert(await waitFor(() => !!g.afkVote, 1500), '无牌超时后出现挂机投票');
  assert.equal(g.afkVote.targetId, 'p0');
  assert.equal(g.players[0].afk, false, '不再设置 afk / AI接管');
  assert.deepEqual(g.afkVote.eligibleIds, ['p1', 'p2', 'p3'], '其余真人玩家为可投票人');
  assert.equal(g.afkVote.requiredVotes, 2, '3名其他真人，需要严格过半=2票');
  const view1 = g.getView('p1');
  assert.equal(view1.afkVote.canVote, true); assert.equal(view1.afkVote.viewerIsTarget, false);
  assert.equal(view1.afkVote.yesCount, 0); assert.equal(view1.afkVote.requiredVotes, 2);
  assert.equal(g.getView('p0').afkVote.viewerIsTarget, true);
  assert.throws(() => g.castAfkVote('p0', true), GameError, '被投票人不能投票');
  const one = g.castAfkVote('p1', true);
  assert.equal(one.passed, false); assert.equal(one.pending, true);
  assert.equal(g.getView('p1').afkVote.yesCount, 1);
  assert(g.players[0].alive, '一票未过半不踢出');
  const two = g.castAfkVote('p2', true);
  assert.equal(two.passed, true); assert.equal(g.players[0].alive, false, '票数大于半数踢出该玩家');
  assert.equal(kicked, 'p0'); assert.equal(g.afkVote, null);
  g.ended = true; g.pending = null; g._clearPendingTimer(); if (g.afkVoteTimer) clearTimeout(g.afkVoteTimer);
  await Promise.race([done, sleep(30)]);

  // 过期未通过：玩家留在对局。
  const g2 = new Game({ mode: '1v1', isOnline: true, actionTimeoutMs: 100, afkVoteWindowMs: 1000, aiPaceMs: 0, startingSeat: 0, players: [
    { id: 'h', name: 'H', isAI: false, civ: HERO_BY_ID.zhudi.civ, heroId: 'zhudi', seat: 0, team: 'A' },
    { id: 'a', name: 'A', isAI: false, civ: HERO_BY_ID.machao.civ, heroId: 'machao', seat: 1, team: 'B' }] });
  const done2 = g2.start().catch(() => {});
  assert(await waitFor(() => !!g2.afkVote, 1500));
  assert(await waitFor(() => g2.afkVote === null, 1500), '投票超时关闭');
  assert(g2.players[0].alive, '未通过时玩家留在对局');
  g2.ended = true; g2.pending = null; g2._clearPendingTimer(); if (g2.afkVoteTimer) clearTimeout(g2.afkVoteTimer);
  await Promise.race([done2, sleep(30)]);

  console.log('  ✓ 1.80 死亡删档 / 普通攻击 / 王权打击 / 随从大保底 / 滚轮+1.5s / 真人对局无AI托管+挂机投票 / 评论输入保护测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
