'use strict';
/* 1.81.0 · 收到评论提示；机械检修可取消不计费；汐潮虚影（1.89起为1血）；汐痕上限2；沧岩3血 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID, SUMMONS, RULES } = require('../lib/catalog');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const catalogSrc = fs.readFileSync(path.join(root, 'lib', 'catalog.js'), 'utf8');

// 平衡数值/文案。
assert.equal(HERO_BY_ID.cangyan.hp, 4, '1.82：沧岩调回4血');
assert.equal(SUMMONS.tidewraith.hp, 1, '1.89：汐潮虚影模板1血');
assert.equal(SUMMONS.tidewraith.maxHp, 1);
assert.equal(CARD_BY_ID.chaoxuying.hp, 1, '图鉴单位牌汐潮虚影1血');
assert(CARD_BY_ID.xihe.desc.includes('1 点体力的【汐潮虚影】'));
assert(CARD_BY_ID.xihe.desc.includes('2 个 1 点体力的【汐潮虚影】'), '退潮虚影同样是1血');
const gujiao = HERO_BY_ID.cangyan.skills.find(s => s.id === 'gujiao');
assert(gujiao && gujiao.desc.includes('最多 2 枚'), '沧岩固礁汐痕上限写入说明');
assert(JSON.stringify(RULES).includes('最多 2 枚'));
assert(JSON.stringify(RULES).includes('涨潮召唤 1 个 1 体力【汐潮虚影】'));
assert(JSON.stringify(RULES).includes('退潮改为 2 个 1 体力虚影'));
assert(catalogSrc.includes('hp: 4, title: \'守礁者\''));
assert(engineSrc.includes('const TIDE_MARK_CAP = 2;'));
assert(engineSrc.includes('const hp = 1;'));

// 界面显示与规则同步：汐痕 x/2、虚影1体力。
assert(appSrc.includes('◈ 汐痕 ${p.tideMarks}/2'));
assert(appSrc.includes('◈ 汐痕 ${me.tideMarks}/2'));
assert(appSrc.includes('<b>${marks}/2</b>'));
assert(appSrc.includes('涨潮 1 个 1 体力虚影 / 退潮 2 个 1 体力虚影'));
assert(appSrc.includes('涨潮 1 个 1 血 / 退潮 2 个 1 血'));

// 收到评论提示：只对新到达、非自己发送的评论 toast（普通/私聊有区分）。
assert(appSrc.includes('function incomingChatMessages(prevChat, nextChat, viewerId)'));
assert(appSrc.includes('function notifyIncomingComments(st)'));
assert(appSrc.includes('notifyIncomingComments(st);'));
assert(appSrc.includes("'💬 收到评论 · '"));
assert(appSrc.includes("'🔒 收到私聊评论 · '"));
assert(appSrc.includes('incomingChatMessages(oldGame.chat, nextGame.chat, nextGame.viewerId)'));
assert(appSrc.includes('incomingChatMessages(oldRoom.chat, nextRoom.chat, uid)'));

// 机械检修：选择前有“取消使用”选项；只有确认后才扣牌、计次、回满血。
assert(engineSrc.includes("options.push({ value: 'back', label: '取消使用' });"));
assert(engineSrc.includes("if (chosen === 'back') return null;"));
assert(engineSrc.includes("'bagongtinggong', 'huike', 'jixiejianxiu']"));

function spec(hero, seat, isAI) {
  return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // 汐核：涨潮1个1血、退潮2个1血；汐痕最多累计2枚。
  const g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.lanxi, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  const [a, b] = g.players;
  g.global.tide = 'low'; a.hand = [g.makeCard('xihe')];
  await g.useCardInstance(a, a.hand.pop(), null);
  assert.deepEqual(a.summons.map(s => s.hp), [1, 1], '退潮为2个1血虚影');
  g.global.tide = 'high'; a.hand = [g.makeCard('xihe')];
  await g.useCardInstance(a, a.hand.pop(), null);
  assert.deepEqual(a.summons.map(s => s.hp).sort(), [1, 1, 1], '涨潮虚影为1血');
  assert(a.summons.some(s => s.type === 'tidewraith' && s.hp === 1 && s.maxHp === 1));

  const gt = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  const c = gt.players[0];
  assert.equal(gt.addTideMarks(c, 1, '测试'), 1); assert.equal(c.tideMarks, 1);
  assert.equal(gt.addTideMarks(c, 3, '测试'), 1); assert.equal(c.tideMarks, 2, '最多2枚');
  assert.equal(gt.addTideMarks(c, 1, '测试'), 0); assert.equal(c.tideMarks, 2, '满后不再增加');
  assert.equal(gt.getView(c.id).players.find(p => p.id === c.id).tideMarks, 2);

  // 机械检修：取消 = 牌仍在手、不计次、不回血；确认才结算。
  const gm = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.watt, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  const p = gm.players[0];
  const summon = gm.summonMachine(p, 'ballista'); summon.hp = 1;
  const repair = gm.makeCard('jixiejianxiu'); p.hand = [repair];
  const beforePlayed = p.stats.cardsPlayed || 0;
  let done = gm.executePlayAction(p, { type: 'playCard', cardUid: repair.uid });
  for (let i = 0; i < 100 && !gm.pending; i++) await sleep(0);
  assert(gm.pending && gm.pending.kind === 'choose' && gm.pending.choiceType === 'jixie', '机械检修先弹出选择');
  const backOpt = gm.pending.options.find(o => o.value === 'back');
  assert(backOpt && backOpt.label === '取消使用', '有取消按钮选项');
  gm.act(p.id, { type: 'choose', choice: 'back' });
  await done;
  assert(p.hand.some(x => x.uid === repair.uid), '取消后牌留在手牌');
  assert.equal(summon.hp, 1, '取消后不回血');
  assert.equal(p.flags.jixieUsed || false, false, '取消后不计每回合已使用');
  assert.equal(p.stats.cardsPlayed, beforePlayed, '取消不增加出牌计数');

  done = gm.executePlayAction(p, { type: 'playCard', cardUid: repair.uid });
  for (let i = 0; i < 100 && !gm.pending; i++) await sleep(0);
  assert(gm.pending && gm.pending.kind === 'choose' && gm.pending.options.some(o => o.value === summon.uid));
  gm.act(p.id, { type: 'choose', choice: summon.uid });
  await done;
  assert.equal(summon.hp, summon.maxHp, '确认后回复满血');
  assert(!p.hand.some(x => x.uid === repair.uid), '确认后牌离开手牌');
  assert.equal(p.flags.jixieUsed, true, '确认后才计使用次数');
  assert.equal(p.stats.cardsPlayed, beforePlayed + 1);

  console.log('  ✓ 更新至1.89后：评论送达提示 / 机械检修可取消 / 汐潮虚影1血 / 汐痕上限2 / 沧岩4血 仍通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
