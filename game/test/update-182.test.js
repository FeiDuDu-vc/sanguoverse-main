'use strict';
/* 1.82.0 · 沧岩4血/汐痕任意掉血累计且濒死可沉驻；埃及献祭冥击不可被基础防御；AI响应不再1.9秒延迟 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { CARD_BY_ID, HERO_BY_ID, SUMMONS, RULES } = require('../lib/catalog');
const aiSrc = fs.readFileSync(path.join(__dirname, '..', 'lib', 'ai.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(__dirname, '..', 'lib', 'engine.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1800) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(4); } return !!fn(); };
function spec(hero, seat, isAI) {
  return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' };
}
(async () => {
  // ---- 数值/文案 ----
  assert.equal(HERO_BY_ID.cangyan.hp, 4, '沧岩恢复4血');
  assert(JSON.stringify(RULES).includes('每失去 1 点体力') && JSON.stringify(RULES).includes('濒死时也可消耗 1 枚汐痕'));
  assert(HERO_BY_ID.cangyan.skills.find(s => s.id === 'gujiao').desc.includes('每失去 1 点体力'));
  assert(HERO_BY_ID.cangyan.skills.find(s => s.id === 'chenzhu').desc.includes('濒死时也可消耗 1 枚汐痕'));
  assert.equal(SUMMONS.tidewraith.hp, 1); assert.equal(SUMMONS.tidewraith.maxHp, 1);
  assert(CARD_BY_ID.xihe.desc.includes('2 个 1 点体力的【汐潮虚影】'));
  assert(appSrc.includes('prompt-dying-chenzhu'));
  assert(appSrc.includes("type: 'heal', skillId: 'chenzhu'"));
  assert(engineSrc.includes('canChenzhu') && engineSrc.includes("p.skillUsed.chenzhu = true;"));
  assert(engineSrc.includes('if (this.hasSkill(p, \'gujiao\')) this.addTideMarks(p, amount, \'固礁\');'));

  // ---- 任意失去体力（loseHp）也累积汐痕，最多2 ----
  const gt = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  const c = gt.players[0]; c.hp = 4; c.maxHp = 4; c.tideMarks = 0;
  await gt.loseHp(c, 1, '血食祭祀代价'); assert.equal(c.tideMarks, 1);
  await gt.loseHp(c, 1, '来世献祭代价'); assert.equal(c.tideMarks, 2);
  await gt.loseHp(c, 1, '其他代价'); assert.equal(c.tideMarks, 2, '失去体力同样最多累积2枚');

  // ---- 直接失去体力进濒死：可消耗汐痕发动沉驻自救 ----
  const g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  const p0 = g.players[0]; p0.hp = 1; p0.tideMarks = 0; p0.hand = [];
  let losing = g.loseHp(p0, 1, '献祭代价');
  assert(await waitFor(() => g.pending && g.pending.kind === 'dying'), '失去体力后应先进入濒死');
  assert.equal(p0.tideMarks, 1, '技能/献祭失去体力也应先累积汐痕');
  const tideOpt = g.pending.options.find(o => o.skillId === 'chenzhu');
  assert(tideOpt, '濒死救援应提供沉驻选项');
  g.act(p0.id, { type: 'heal', skillId: 'chenzhu' });
  await losing;
  assert.equal(p0.alive, true, '消耗汐痕后脱离濒死'); assert.equal(p0.hp, 1); assert.equal(p0.tideMarks, 0);
  assert.equal(p0.skillUsed.chenzhu, true); assert(p0.stats.skillsUsed >= 1);
  assert(g.log.some(l => l.skillId === 'chenzhu' && /濒死状态发动/.test(l.text)));

  // ---- 1.88：濒死沉驻每回合仅限回复一次。2点伤害把1血打到-1，即使有2枚汐痕也只能先回1点到0 ----
  const gd = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  gd.turnSeat = 0;
  const d0 = gd.players[0]; d0.hp = 1; d0.tideMarks = 0; d0.hand = [gd.makeCard('shennongdan')];
  let fight = gd.dealDamage(gd.players[1], d0, 2, { attack: true });
  assert(await waitFor(() => gd.pending && gd.pending.kind === 'dying'));
  assert.equal(d0.hp, -1); assert.equal(d0.tideMarks, 2, '2点伤害获得2枚汐痕');
  gd.act(d0.id, { type: 'heal', skillId: 'chenzhu' });
  assert(await waitFor(() => gd.pending && gd.pending.kind === 'dying'));
  assert.equal(d0.hp, 0); assert.equal(d0.tideMarks, 1, '第一枚汐痕先把-1抬到0，仍处濒死');
  assert(!gd.pending.options.some(o => o.skillId === 'chenzhu'), '同一回合沉驻濒死自救只能回复一次，不再出现第二次选项');
  assert(gd.pending.options.some(o => o.cardId === 'shennongdan'), '仍可用恢复牌继续自救');
  const healCard = gd.pending.options.find(o => o.cardId === 'shennongdan');
  gd.act(d0.id, { type: 'heal', cardUid: healCard.cardUid });
  await fight;
  assert.equal(d0.hp, 1); assert.equal(d0.alive, true);
  // 同一回合再次濒死：不能再用沉驻（即使还有汐痕），没有恢复牌便倒下。
  d0.hand = []; const marksBeforeSecond = d0.tideMarks;
  const fightAgain = gd.dealDamage(gd.players[1], d0, 1, { attack: true });
  await fightAgain;
  assert.equal(d0.alive, false, '同一回合第二次濒死无法再次用沉驻回复');
  assert.equal(d0.tideMarks, marksBeforeSecond + 1, '受伤害新增1枚汐痕，但没有因第二次濒死再消耗');
  // 换一个回合后，濒死自救的每回合一次限制重置。
  const gr = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  gr.turnSeat = 0;
  const r0 = gr.players[0]; r0.hp = 1; r0.tideMarks = 2; r0.hand = [];
  const firstDying = gr.dealDamage(gr.players[1], r0, 1, { attack: true });
  assert(await waitFor(() => gr.pending && gr.pending.kind === 'dying'));
  gr.act(r0.id, { type: 'heal', skillId: 'chenzhu' }); await firstDying;
  assert.equal(r0.alive, true); assert.equal(r0.hp, 1); assert.equal(r0.tideMarks, 1);
  gr.turnSeat = 1; r0.hp = 1; r0.tideMarks = 2; r0.hand = [];
  const nextTurnDying = gr.dealDamage(gr.players[1], r0, 1, { attack: true });
  assert(await waitFor(() => gr.pending && gr.pending.kind === 'dying'));
  assert(gr.pending.options.some(o => o.skillId === 'chenzhu'), '下一回合濒死应重新可选沉驻');
  gr.act(r0.id, { type: 'heal', skillId: 'chenzhu' }); await nextTurnDying;
  assert.equal(r0.alive, true); assert.equal(r0.hp, 1);

  // ---- 冥击：有祭祀值时，所有基础防御都不能响应；计谋反制仍可用 ----
  const gm = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.machao, 0, true), spec(HERO_BY_ID.zhudi, 1, false)] });
  const attacker = gm.players[0], target = gm.players[1];
  attacker.resource = 1; gm.turnSeat = attacker.seat;
  const defenses = ['taijibu', 'fangfan', 'fanbudangban', 'xizhang', 'shizhi'];
  target.hand = [...defenses, 'taijinizhuan', 'qianchao', 'shennongdan'].map(id => gm.makeCard(id));
  const attackOutcome = gm.resolveAttack(attacker, CARD_BY_ID.mingji, gm.makeCard('mingji'), target, {});
  assert(await waitFor(() => gm.pending && gm.pending.kind === 'defend'), '冥击应等待目标响应');
  const offered = gm.pending.options.map(o => o.cardId);
  assert.equal(attacker.resource, 0, '消耗1点祭祀值');
  assert(gm.log.some(l => l.text && l.text.includes('不能被普通防御抵消')));
  for (const id of defenses) assert(!offered.includes(id), '献祭冥击不可被基础防御抵消：' + id);
  assert(offered.includes('taijinizhuan') && offered.includes('qianchao'), '非基础防御的计谋反制仍可用');
  gm.act(target.id, { type: 'pass' });
  await attackOutcome;

  const gm2 = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.machao, 0, true), spec(HERO_BY_ID.zhudi, 1, false)] });
  const a2 = gm2.players[0], t2 = gm2.players[1];
  a2.resource = 0; gm2.turnSeat = a2.seat; t2.hand = defenses.map(id => gm2.makeCard(id));
  const outcome2 = gm2.resolveAttack(a2, CARD_BY_ID.mingji, gm2.makeCard('mingji'), t2, {});
  assert(await waitFor(() => gm2.pending && gm2.pending.kind === 'defend'));
  const offered2 = gm2.pending.options.map(o => o.cardId);
  for (const id of defenses) assert(offered2.includes(id), '没有祭祀值的普通冥击应可被基础防御响应：' + id);
  gm2.act(t2.id, { type: 'pass' }); await outcome2;

  // 浪击的专属例外不能被这次“冥击”修复误伤：涨潮消耗汐痕的浪击，汐障仍可响应。
  const gl = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.lanxi, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  const la = gl.players[0], lb = gl.players[1];
  gl.global.tide = 'high'; la.tideMarks = 1; lb.hand = [gl.makeCard('xizhang')]; la.hand = [gl.makeCard('langji')];
  const lbhp = lb.hp;
  await gl.useCardInstance(la, la.hand.pop(), lb.id);
  assert.equal(lb.hp, lbhp, '浪击的汐障例外：汐障仍可抵消涨潮浪击');
  assert.equal(la.tideMarks, 0, '浪击仍消耗了1枚汐痕');
  assert(JSON.stringify(RULES).includes('但【汐障】可以'));

  // ---- AI 节奏只留给 AI 自己回合的出牌/弃牌；响应不再等1.9秒 ----
  const gp = new Game({ mode: '1v1', aiPaceMs: 120, players: [spec(HERO_BY_ID.machao, 0, false), spec(HERO_BY_ID.zhudi, 1, true)] });
  const ai = gp.players[1]; gp.turnSeat = ai.seat;
  assert.equal(gp._shouldPaceAI(ai, { kind: 'play' }), true);
  assert.equal(gp._shouldPaceAI(ai, { kind: 'discard' }), true);
  assert.equal(gp._shouldPaceAI(ai, { kind: 'defend' }), false);
  assert.equal(gp._shouldPaceAI(ai, { kind: 'choose' }), false);
  assert.equal(gp._shouldPaceAI(ai, { kind: 'dying' }), false);
  gp.turnSeat = gp.players[0].seat;
  assert.equal(gp._shouldPaceAI(ai, { kind: 'play' }), false, '玩家回合中AI的响应不等待');
  const t0 = Date.now();
  const choice = await gp.ask(ai, { kind: 'choose', choiceType: 'paceProbe', title: '响应测试', text: '', options: [{ value: 'x', label: 'x' }] });
  assert.equal(choice.choice, 'x'); assert(Date.now() - t0 < 90, 'AI响应应即时返回而不是等 aiPaceMs');
  assert(aiSrc.includes("return { type: 'heal', skillId: 'chenzhu' };"));

  console.log('  ✓ 1.82 沧岩4血 / 汐痕任意掉血累计、濒死沉驻 / 冥击禁所有基础防御 / AI响应即时测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
