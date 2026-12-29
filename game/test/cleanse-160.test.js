/* 1.60.0 · 五张新解控计谋：清心令 / 净罪香 / 放汽门 / 退潮清沙 / 回刻 */
'use strict';
const assert = require('node:assert/strict');
const { Game } = require('../lib/engine');
const { decideAI } = require('../lib/ai');
const { HERO_BY_ID, CARD_BY_ID } = require('../lib/catalog');

function players(picks, mode = '1v1') {
  return picks.map((h, i) => ({ id: 'n' + i, name: h.name + '#' + i, isAI: true, civ: h.civ, heroId: h.id, seat: i, team: mode === '2v2' ? (i < 2 ? 'A' : 'B') : (i === 0 ? 'A' : 'B'), difficulty: 'normal' }));
}
function rawNeg(stat, label) { return { stat, value: 1, harmful: true, label: label || stat }; }

(async () => {
  let g = new Game({ mode: '1v1', players: players([HERO_BY_ID.zhudi, HERO_BY_ID.machao]) });
  let [a, b] = g.players;
  const tianping = g.makeCard('tianping');
  const dongfeng = g.makeCard('jiedongfeng');
  a.delayed.push({ uid: tianping.uid, id: 'tianping', ownerId: b.id, card: tianping });
  a.delayed.push({ uid: dongfeng.uid, id: 'jiedongfeng', ownerId: a.id, card: dongfeng });
  a.resource = 1;
  a.hand = [g.makeCard('qingxinling')];
  assert(g.getPlayActions(a).some(x => x.cardId === 'qingxinling'), '判定区有延时计谋且有机括时清心令可用');
  await g.useCardInstance(a, a.hand.shift(), null, {});
  assert.equal(a.delayed.length, 1, '清心令只弃掉 1 张延时计谋');
  assert.equal(a.delayed[0].id, 'jiedongfeng', '优先移除负面延时计谋');
  assert.equal(a.resource, 0, '清心令消耗 1 点机括');
  assert(b.discard.some(c => c.uid === tianping.uid && c.resolved), '被弃掉的延时牌进入原持有者弃牌堆且不结算');
  console.log('  ✓ 清心令：花 1 机括弃判定区 1 张延时计谋，不结算');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses]) });
  [a, b] = g.players;
  a.resource = 1;
  b.buffs.push(rawNeg('noSummon', '沙幕封陵'));
  b.flags.cannotAttackThisTurn = true;
  a.hand = [g.makeCard('jingzuixiang')];
  const jzAction = g.getPlayActions(a).find(x => x.cardId === 'jingzuixiang');
  assert(jzAction && jzAction.targets.valid.includes(b.id), '净罪香可以指定有负面状态的敌人');
  await g.useCardInstance(a, a.hand.shift(), b.id, {});
  assert.equal(b.buffs.length, 0, '净罪香只移除目标 1 个负面状态');
  assert.equal(b.flags.cannotAttackThisTurn, true, '净罪香不是群体解控：目标其他负面仍在');
  assert.equal(a.resource, 0, '净罪香消耗 1 点祭祀值');
  console.log('  ✓ 净罪香：花 1 祭祀值移除目标 1 个负面状态');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.watt, HERO_BY_ID.machao]) });
  [a, b] = g.players;
  a.resource = 1; a.hand = [g.makeCard('fangqimen')];
  a.buffs.push(rawNeg('noSummon', '煤烟蔽日'));
  assert(g.getPlayActions(a).some(x => x.cardId === 'fangqimen'), '被封锁且有蒸汽时放汽门可用');
  const regularFang = a.hand.find(c => c.id === 'fangqimen'); a.hand = a.hand.filter(c => c.uid !== regularFang.uid);
  await g.useCardInstance(a, regularFang, null, {});
  assert.equal(a.buffs.length, 0, '放汽门取消已有的不能召唤封锁');
  assert.equal(a.resource, 0, '放汽门消耗 1 点蒸汽');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.watt, HERO_BY_ID.machao]) });
  [a, b] = g.players;
  a.resource = 1; a.hand = [g.makeCard('fangqimen')];
  const shamu = g.makeCard('shamu');
  await g.useCardInstance(b, shamu, null, {});
  assert.equal(a.buffs.length, 0, '沙幕封陵生效前，放汽门可以抵消这次封锁');
  assert.equal(a.resource, 0, '生效前放汽门也要付 1 点蒸汽');
  assert.equal(a.hand.length, 0, '放汽门从手牌打出');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.watt, HERO_BY_ID.machao]) });
  [a, b] = g.players;
  a.resource = 1; a.hand = [g.makeCard('fangqimen')];
  await g.useCardInstance(b, g.makeCard('jingzhilaolong'), a.id, {});
  assert.equal(a.playLimitNext == null, true, '放汽门在静滞牢笼生效前取消出牌阶段限制');
  assert.equal(a.resource, 0);

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.watt, HERO_BY_ID.machao]) });
  [a, b] = g.players;
  a.resource = 1; a.hand = [g.makeCard('fangqimen')];
  const dawu = g.makeCard('dawufengsuo');
  a.delayed.push({ uid: dawu.uid, id: 'dawufengsuo', ownerId: b.id, card: dawu });
  g.judgeColor = async () => 'red';
  await g.resolveDelayed(a);
  assert.equal(a.flags.playLimitRemaining, undefined, '大雾封锁判定红色后、出牌上限生效前，放汽门可以取消限牌');
  assert.equal(a.resource, 0);
  console.log('  ✓ 放汽门：已成立/生效前的召唤、限牌（静滞牢笼/大雾封锁）都能取消');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.lanxi, HERO_BY_ID.machao]) });
  [a, b] = g.players;
  a.tideMarks = 1;
  const shiguan = g.makeCard('shiguanchenmian');
  a.delayed.push({ uid: shiguan.uid, id: 'shiguanchenmian', ownerId: b.id, card: shiguan });
  a.hand = [g.makeCard('tuichaoqingsha')];
  assert(g.getPlayActions(a).some(x => x.cardId === 'tuichaoqingsha'), '有汐痕和负面状态时退潮清沙可用');
  await g.useCardInstance(a, a.hand.shift(), null, {});
  assert.equal(a.tideMarks, 0, '退潮清沙消耗 1 枚汐痕');
  assert.equal(a.delayed.length, 0, '退潮清沙清除判定区负面状态');
  assert(b.discard.some(c => c.uid === shiguan.uid && c.resolved), '延时来源牌一并被弃掉');
  console.log('  ✓ 退潮清沙：花 1 汐痕移除自己的 1 个负面状态，延时来源牌一并弃掉');

  g = new Game({ mode: '1v1', players: players([HERO_BY_ID.linuo, HERO_BY_ID.machao]) });
  [a, b] = g.players;
  a.buffs.push(rawNeg('zhushenSleep', '诸神沉眠'));
  b.buffs.push(rawNeg('zhushenSleep', '诸神沉眠'));
  const hcard = g.makeCard('huike');
  const marked = g.makeCard('shici'); marked.marks = 1;
  a.hand = [hcard, marked];
  assert.equal(g.trickLocked(a), true, '诸神沉眠封锁了 a 的计谋');
  const hk = g.getPlayActions(a).find(x => x.cardId === 'huike');
  assert(hk, '被封印时回刻仍可打出（自己是解封牌）');
  await g.executePlayAction(a, { type: 'playCard', cardUid: hcard.uid });
  assert.equal(a.buffs.some(x => x.stat === 'zhushenSleep'), false, '回刻取消自己的封印');
  assert.equal(b.buffs.some(x => x.stat === 'zhushenSleep'), true, '回刻只解自己，不解其他角色');
  assert.equal(g.trickLocked(a), false, '自己解除封印后可再用计谋');
  assert.equal(g.trickLocked(b), true, '其他人的封印仍在');
  assert.equal(a.hand.length, 0, '回刻弃掉了 1 张带刻痕的手牌');
  assert(a.discard.some(c => c.uid === marked.uid), '带刻痕的牌进入弃牌堆');
  console.log('  ✓ 回刻：弃 1 张带刻痕手牌，只取消自己的封印并恢复出牌');

  g = new Game({ mode: '2v2', players: players([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses, HERO_BY_ID.watt, HERO_BY_ID.thoth], '2v2') });
  a = g.players[0]; b = g.players[1];
  a.difficulty = 'hard';
  a.resource = 1;
  a.skillUsed = { diaobing: true, dujun: true };
  b.buffs.push(rawNeg('noSummon', '沙幕封陵'));
  a.hand = [g.makeCard('jingzuixiang'), g.makeCard('taijibu')];
  const jingziUid = a.hand[0].uid;
  const aiDecision = decideAI(g, a, { kind: 'play', legalActions: g.getPlayActions(a) });
  assert.equal(aiDecision.type, 'playCard');
  assert.equal(aiDecision.cardUid, jingziUid, 'AI 会在 2v2 优先用净罪香帮助有负面状态的队友');
  assert.equal(aiDecision.targetId, b.id, 'AI 的净罪香目标应是队友而不是敌人');
  console.log('  ✓ AI 会把净罪香用在有负面状态的队友身上，而不是误伤敌人');

  console.log('全部 8 组 1.60.0 解控计谋测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
