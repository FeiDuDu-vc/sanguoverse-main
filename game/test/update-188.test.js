'use strict';
/* 1.88.0 · 沧岩【沉驻】濒死自救每回合仅限回复一次 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, RULES } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1600) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(3); } return !!fn(); };
function spec(hero, seat, isAI) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' }; }

(async () => {
  const chenzhu = HERO_BY_ID.cangyan.skills.find(s => s.id === 'chenzhu');
  assert(chenzhu.desc.includes('濒死时也可消耗 1 枚汐痕发动，回复 1 点体力（每回合限一次）'), '技能说明写明濒死回复每回合限一次');
  assert(JSON.stringify(RULES).includes('濒死时也可消耗 1 枚汐痕回复 1 点体力（每回合限一次）'), '规则速查写明限制');
  assert(appSrc.includes('每回合濒死自救限一次'));
  assert(!appSrc.includes('可在濒死时反复使用直到脱离濒死'), '旧的可反复提示已移除');
  assert(engineSrc.includes('const chenzhuKey = this.round + \':\' + this.turnSeat;'));
  assert(engineSrc.includes('const canChenzhu = !noHeal && this.hasSkill(p, \'chenzhu\') && p.tideMarks > 0 && p.flags.chenzhuDyingTurnKey !== chenzhuKey;'));
  assert(engineSrc.includes('|| p.flags.chenzhuDyingTurnKey === chenzhuKey) continue;'));
  assert(engineSrc.includes('p.flags.chenzhuDyingTurnKey = chenzhuKey;'));

  // 1血受2点伤害到-1：有一堆汐痕也只能先用1枚回1点到0；第二段的沉驻选项必须消失，恢复牌仍可用。
  const g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  g.turnSeat = 0;
  const p0 = g.players[0]; p0.hp = 1; p0.tideMarks = 2; p0.hand = [g.makeCard('shennongdan')];
  const fight = g.dealDamage(g.players[1], p0, 2, { attack: true });
  assert(await waitFor(() => g.pending && g.pending.kind === 'dying'));
  assert(g.pending.options.some(o => o.skillId === 'chenzhu'), '本回合尚未沉驻自救，应给出选项');
  g.act(p0.id, { type: 'heal', skillId: 'chenzhu' });
  assert(await waitFor(() => g.pending && g.pending.kind === 'dying'));
  assert.equal(p0.hp, 0); assert.equal(p0.tideMarks, 1);
  assert.equal(p0.flags.chenzhuDyingTurnKey, '1:0');
  assert(!g.pending.options.some(o => o.skillId === 'chenzhu'), '同一回合不能再次用沉驻濒死回复');
  const herb = g.pending.options.find(o => o.cardId === 'shennongdan');
  assert(herb, '恢复牌仍然可以被选择');
  g.act(p0.id, { type: 'heal', cardUid: herb.cardUid });
  await fight;
  assert.equal(p0.alive, true); assert.equal(p0.hp, 1);

  // 同一回合再次进入濒死：不能再靠沉驻续命（哪怕还留着汐痕），没有其他自救手段就倒下。
  p0.hand = [];
  const again = g.dealDamage(g.players[1], p0, 1, { attack: true });
  await again;
  assert.equal(p0.alive, false, '同回合第二次濒死不能用沉驻回复');
  assert.equal(p0.tideMarks, 2, '第二次伤害新增1枚（1→2），没有额外消耗汐痕');

  // 下个回合：计数重置，仍可濒死消耗1枚汐痕回1点。
  const gr = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  gr.turnSeat = 0;
  const r0 = gr.players[0]; r0.hp = 1; r0.tideMarks = 2; r0.hand = [];
  const f1 = gr.dealDamage(gr.players[1], r0, 1, { attack: true });
  assert(await waitFor(() => gr.pending && gr.pending.kind === 'dying'));
  gr.act(r0.id, { type: 'heal', skillId: 'chenzhu' }); await f1;
  assert.equal(r0.alive, true); assert.equal(r0.hp, 1); assert.equal(r0.tideMarks, 1);
  gr.turnSeat = 1; r0.hp = 1; r0.tideMarks = 2; r0.hand = [];
  const f2 = gr.dealDamage(gr.players[1], r0, 1, { attack: true });
  assert(await waitFor(() => gr.pending && gr.pending.kind === 'dying'));
  assert(gr.pending.options.some(o => o.skillId === 'chenzhu'), '下一回合限一次已重置');
  gr.act(r0.id, { type: 'heal', skillId: 'chenzhu' }); await f2;
  assert.equal(r0.alive, true); assert.equal(r0.hp, 1); assert.equal(r0.tideMarks, 1);

  // 本回合主动用过沉驻，不影响濒死时仍可自救一次（沿用原规则；濒死限一次是独立计数）。
  const ga = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.cangyan, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  ga.turnSeat = 0;
  const a0 = ga.players[0]; a0.hp = 1; a0.tideMarks = 2; a0.hand = []; a0.skillUsed.chenzhu = true;
  const fa = ga.dealDamage(ga.players[1], a0, 1, { attack: true });
  assert(await waitFor(() => ga.pending && ga.pending.kind === 'dying'));
  assert(ga.pending.options.some(o => o.skillId === 'chenzhu'), '主动已用过的回合仍可濒死自救1次');
  ga.act(a0.id, { type: 'heal', skillId: 'chenzhu' }); await fa;
  assert.equal(a0.alive, true); assert.equal(a0.hp, 1);

  console.log('  ✓ 1.88 沧岩【沉驻】每回合濒死自救仅限1次、下回合重置测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
