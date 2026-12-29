'use strict';
/* 1.66.0 · 2v2 对家队友 / 评论真人私聊 / 雇工调度新流程 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID } = require('../lib/catalog');
const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms));
const waitFor = async (cond, ms = 1500) => { const end = Date.now() + ms; while (Date.now() < end) { if (cond()) return true; await sleep(2); } return !!cond(); };

(async () => {
  console.log('【2v2 对家队友】');
  const gTeam = new Game({ mode: '2v2', players: [
    { id: 's0', name: 'S0', isAI: true, civ: HERO_BY_ID.zhudi.civ, heroId: 'zhudi', seat: 0 },
    { id: 's1', name: 'S1', isAI: true, civ: HERO_BY_ID.machao.civ, heroId: 'machao', seat: 1 },
    { id: 's2', name: 'S2', isAI: true, civ: HERO_BY_ID.anubis.civ, heroId: 'anubis', seat: 2 },
    { id: 's3', name: 'S3', isAI: true, civ: HERO_BY_ID.ramesses.civ, heroId: 'ramesses', seat: 3 }
  ] });
  assert.deepStrictEqual(gTeam.players.map(p => p.team), ['A', 'B', 'A', 'B'], '2v2 默认按座位奇偶分队：1/3 对家 A 队，2/4 对家 B 队');
  assert.deepStrictEqual(gTeam.alliesOf(gTeam.players[0]).map(p => p.seat).sort(), [0, 2], '1号位队友是3号位');
  assert.deepStrictEqual(gTeam.enemiesOf(gTeam.players[0]).map(p => p.seat).sort(), [1, 3]);
  const serverSrc0 = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const appSrc0 = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert(serverSrc0.includes("team: mode === '2v2' ? (seat % 2 === 0 ? 'A' : 'B')"), '单人2v2 AI 生成按对家分队');
  assert(serverSrc0.includes("room.mode === '2v2' ? (i % 2 === 0 ? 'A' : 'B')"), '联机2v2房开局按对家分队');
  assert(serverSrc0.includes('const hostTeam = hostSeat % 2 === 0 ? \'A\' : \'B\';'), '补位AI优先补房主对家队友');
  assert(appSrc0.includes("room.mode === '2v2' ? (i % 2 === 0 ? 'A' : 'B')"), '房间座位UI按对家显示队伍');
  assert(!appSrc0.includes('队友相邻、敌人相邻') && !appSrc0.includes('队友相邻成队'), '旧相邻文案已移除');
  const sim = new Game({ mode: '2v2', difficulty: 'normal', players: [
    { id: 'q0', name: 'Q0', isAI: true, civ: HERO_BY_ID.zhudi.civ, heroId: 'zhudi', seat: 0 },
    { id: 'q1', name: 'Q1', isAI: true, civ: HERO_BY_ID.machao.civ, heroId: 'machao', seat: 1 },
    { id: 'q2', name: 'Q2', isAI: true, civ: HERO_BY_ID.anubis.civ, heroId: 'anubis', seat: 2 },
    { id: 'q3', name: 'Q3', isAI: true, civ: HERO_BY_ID.ramesses.civ, heroId: 'ramesses', seat: 3 }
  ] });
  assert.deepStrictEqual(sim.players.map(p => p.team), ['A', 'B', 'A', 'B']);
  await sim.start();
  assert(sim.ended && (sim.winnerTeam === 'A' || sim.winnerTeam === 'B'), '对家组队的 AI 2v2 对局能正常结算');
  console.log('  ✓ 2v2 队友开局强制在对家（1/3、2/4），单人、房间、座位UI同步');

  console.log('【评论・真人私聊】');
  gTeam.players[0].isAI = false; gTeam.players[1].isAI = false; // 真人发/收；另两人仍AI，验证真人限定
  gTeam.quickChat('s0', { text: '只给s1的秘密' }, 's1');
  for (const vid of ['s0', 's1']) assert(gTeam.getView(vid).chat.some(m => m.text === '只给s1的秘密' && m.toId === 's1' && m.toName === 'S1'), vid + ' 应看到这条私聊');
  for (const vid of ['s2', 's3']) assert(!gTeam.getView(vid).chat.some(m => m.text === '只给s1的秘密'), vid + ' 不得看到私聊内容');
  assert(!gTeam.log.some(l => String(l.text).includes('只给s1的秘密')), '私聊内容不得进入公共战报/日志');
  gTeam.chatLastAt.clear(); gTeam.chatCounts.clear();
  assert.throws(() => gTeam.quickChat('s0', { text: '不能发AI' }, 's2'), /真人玩家/);
  assert.throws(() => gTeam.quickChat('s0', { text: '不能发自己' }, 's0'), /不能私聊自己/);
  gTeam.quickChat('s2', { text: '公开测试消息' }); // 第三条全部可见、进入公共日志
  for (const vid of ['s0', 's1', 's2', 's3']) assert(gTeam.getView(vid).chat.some(m => m.text === '公开测试消息' && !m.toId), vid + ' 应看到公开消息');
  assert(gTeam.log.some(l => String(l.text).includes('公开测试消息')), '公开消息照常进入公共日志');
  const serverSrc1 = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert(serverSrc1.includes("chat: room.chat.filter(m => !m.toId || m.from === user.id || m.toId === user.id).slice(-50)"), '房间聊天在服务器按观看者过滤私聊');
  assert(serverSrc1.includes("target.game.quickChat(auth.user.id, item, body && body.to ? String(body.to) : null)"), '对局私聊目标传入引擎');
  assert(appSrc0.includes("function chatRecipientsHtml(context)") && appSrc0.includes("data-chat-to") && appSrc0.includes("to ? { text, to } : { text }"), '评论UI有真人收件人选择，并随发送请求传递');
  console.log('  ✓ 评论区可选择真人私聊；仅发送者/接收者可见，房间与对局两条链路都已按观看者过滤');

  console.log('【雇工调度新流程】');
  const g = new Game({ mode: '2v2', players: [
    { id: 'h', name: '阿蒙', isAI: false, civ: HERO_BY_ID.akmonte.civ, heroId: 'akmonte', seat: 0 },
    { id: 'e1', name: '敌一', isAI: true, civ: HERO_BY_ID.machao.civ, heroId: 'machao', seat: 1 },
    { id: 'ally', name: '队友', isAI: false, civ: HERO_BY_ID.anubis.civ, heroId: 'anubis', seat: 2 },
    { id: 'e2', name: '敌二', isAI: true, civ: HERO_BY_ID.ramesses.civ, heroId: 'ramesses', seat: 3 }
  ] });
  g.turnSeat = 0; g.phase = 'play';
  const p = g.players[0], e1 = g.players[1], ally = g.players[2], e2 = g.players[3];
  p.resource = 1;
  const gift = g.makeCard('dundazuoye'), spare = g.makeCard('taijibu');
  p.hand = [gift, spare];
  ally.hand = []; ally.attackUsed = 1; // 旧规则要求未攻击；新规则不再限制
  ally.equips.weapon = g.makeCard('jiguangliannu');
  const reachable = g.getAttackTargets(ally, 'dundazuoye').filter(t => !t.isSummon).map(t => t.id).sort();
  assert.deepStrictEqual(reachable, ['e1', 'e2'], '接牌队友有至少 2 个可打击的真实玩家，验证由技能使用者选择');
  const legal = g.getPlayActions(p).find(a => a.skillId === 'gugong');
  assert(legal, '雇工调度应可发动');
  assert(legal.targets.valid.includes(ally.id), '已使用过攻击牌的队友也可以接牌');
  assert(legal.targets.valid.includes(p.id) && legal.targets.valid.includes(e1.id), '“一名角色”不再限于其他角色或队友，可选自己/敌人');
  const done = g.executeSkill(p, legal, { type: 'useSkill', skillId: 'gugong', mode: 'default', targetId: ally.id, costCardUid: gift.uid });
  assert(await waitFor(() => g.pending && g.pending.playerId === p.id && g.pending.kind === 'choose' && g.pending.choiceType === 'gugongTarget'), '发牌后由技能使用者选择一个要打击的角色');
  const victimOpts = g.pending.options.map(o => o.value).sort();
  assert.deepStrictEqual(victimOpts, ['e1', 'e2'], '打击目标选项来自队友实际可攻击的真人玩家');
  g.act(p.id, { type: 'choose', choice: 'e2' });
  assert(await waitFor(() => g.pending && g.pending.playerId === ally.id && g.pending.kind === 'forcedAttack'), '然后由接牌队友决定立即使用哪张攻击牌');
  const forcedOpts = g.pending.options;
  assert(forcedOpts.length >= 1 && forcedOpts.every(o => o.targetId === 'e2'), '攻击选项锁定技能使用者选择的玩家 e2，不能改打别人');
  assert(forcedOpts.some(o => o.cardId === 'dundazuoye'), '刚交出的攻击牌可用于这次立即攻击');
  assert(ally.hand.some(c => c.id === 'dundazuoye'), '手牌已交给队友');
  g.act(ally.id, { type: 'forcedAttack', option: forcedOpts.find(o => o.cardId === 'dundazuoye').id });
  await done;
  assert.equal(p.resource, 0, '消耗 1 点蒸汽');
  assert(g.log.some(l => l.skillId === 'gugong' && l.actorId === p.id), '记录了雇工调度');
  assert(g.log.some(l => l.type === 'play' && l.actorId === ally.id && l.targetId === 'e2' && l.cardId === 'dundazuoye'), '队友用刚收到的攻击牌打击了所选 e2');
  assert(e2.hp < e2.maxHp && e1.hp === e1.maxHp, '只有被选择的玩家受到攻击');
  assert(!g.log.some(l => l.type === 'play' && l.actorId === ally.id && l.targetId === 'e1'), '没有打到未被选择的敌人');
  p.resource = 1; // 即使有蒸汽且有手牌，本出牌阶段也不可再次发动
  assert(!g.getPlayActions(p).some(a => a.skillId === 'gugong'), '出牌阶段限一次');
  assert(CARD_BY_ID && g.log.some(l => l.skillId === 'gugong'), '技能说明与记录存在');
  console.log('  ✓ 雇工调度：消耗1蒸汽交1张手牌→技能使用者选打击对象→接牌者可用1张攻击牌且只能打该对象；每出牌阶段限一次');

  console.log('全部 3 组 1.66.0 2v2/私聊/雇工调度回归测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
