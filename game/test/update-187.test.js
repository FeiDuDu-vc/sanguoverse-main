'use strict';
/* 1.87.0 · 通关档自动清除并转为星数 / 通关徽章放大侧置+详细记录 / 太极步文案 / 满痕排除自己 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { CARD_BY_ID } = require('../lib/catalog');
const spire = require('../lib/spire-progress');
const root = path.join(__dirname, '..');
const rlSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');

// 1) 图二【太极步】前半段文案：抵挡一次伤害。
assert.equal(CARD_BY_ID.taijibu.desc, '抵挡一次伤害；若你本回合未造成伤害，摸 1 张。');
assert(!appSrc.includes('抵消 1 点伤害；若你本回合未造成伤害') && !fs.readFileSync(path.join(root, 'lib', 'catalog.js'), 'utf8').includes('抵消 1 点伤害；若你本回合未造成伤害'));
assert.equal(CARD_BY_ID.taijibu.name, '太极步');
assert(fs.existsSync(path.join(root, 'public', 'assets', 'cards', 'taijibu.png')), 'full card art exists');
assert(!fs.readFileSync(path.join(root, 'public', 'assets', 'cards', 'taijibu.png')).equals(fs.readFileSync(path.join(root, '..', 'ops', 'backups', 'before-1.87-text', 'taijibu.png'))), '太极步完整卡图同步成新文案');

// 2) 图三【刻痕 · 满痕】自动排除自己：代码 + 真实引擎行为。
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
assert(engineSrc.includes('const targets = this.alivePlayers().filter(t => t.id !== owner.id);'));
function mkPlayer(h, s, team) {
  return { id: 'p' + s, name: ['甲', '乙', '丙'][s], isAI: true, civ: 'chrono', heroId: h, seat: s, team: team || (s === 0 ? 'A' : 'B'), difficulty: 'normal' };
}
(async () => {
  // 3人啊：满痕提示里只应出现另外两人，选第二个则只伤他，不伤自己。
  const heroes3 = ['kelvren', 'ramesses', 'machao'];
  const g3 = new Game({ mode: '1v1', difficulty: 'normal', players: heroes3.map((h, s) => mkPlayer(h, s, s === 0 ? 'A' : 'B')) });
  const [p0, p1, p2] = g3.players;
  const card3 = g3.makeCard('shici'); card3.marks = 3;
  let asked = null;
  g3.askChoice = async (_owner, type, title, _text, options) => { asked = { type, title, options }; return options[1].value; };
  const hps3 = g3.players.map(p => p.hp);
  const dealt = await g3.triggerChronoMarkDamage(p0, card3, CARD_BY_ID.shici);
  assert.equal(dealt, 1); assert(asked, '多目标时应出现满痕选择');
  assert.equal(asked.type, 'chronoMarkDamage'); assert(asked.title.includes('满痕'));
  assert.equal(asked.options.length, 2, '3人场应排除自己只剩2个目标');
  assert(!asked.options.some(o => o.value === p0.id || o.label.includes(p0.name)), '满痕的选项不能包含自己');
  assert.equal(p0.hp, hps3[0], '排除自己后自己不能成为满痕伤害目标');
  assert.equal(p1.hp, hps3[1], '未选中的目标不掉血');
  assert.equal(p2.hp, hps3[2] - 1, '选中的另一名角色额外受到1点伤害');

  // 1v1：除自己外只剩1人，自动确定目标，不再弹多选，也不会伤自己。
  const g2 = new Game({ mode: '1v1', difficulty: 'normal', players: ['kelvren', 'ramesses'].map((h, s) => mkPlayer(h, s, s === 0 ? 'A' : 'B')) });
  const [a, b] = g2.players;
  const card2 = g2.makeCard('shici'); card2.marks = 3;
  let asked2 = false; g2.askChoice = async () => { asked2 = true; return a.id; };
  const hpA = a.hp, hpB = b.hp;
  const dealt2 = await g2.triggerChronoMarkDamage(a, card2, CARD_BY_ID.shici);
  assert.equal(dealt2, 1); assert.equal(asked2, false, '只剩一名合法目标时自动命中');
  assert.equal(a.hp, hpA, '1v1也不会伤到自己'); assert.equal(b.hp, hpB - 1, '1v1额外伤害自动给对手');

  // 仅剩自己存活时不造成伤害（没有合法目标）。
  const g1 = new Game({ mode: '1v1', difficulty: 'normal', players: [mkPlayer('kelvren', 0, 'A')] });
  const solo = g1.players[0]; const card1 = g1.makeCard('shici'); card1.marks = 3;
  assert.equal(await g1.triggerChronoMarkDamage(solo, card1, CARD_BY_ID.shici), 0);

  // 3) 过关后档自动删除：run.cleared + rlSave/rlReadArchive/rlOpen清理；返回准备页不再有遗物架/当前旅程。
  assert(rlSrc.includes('run.stats.floors = 7; run.cleared = true; rlRecordRunHistory(\'win\');'));
  assert(rlSrc.includes('const finished = !!(S.rl.run && (S.rl.run.dead || S.rl.run.cleared));'));
  assert(rlSrc.includes('if (finished) { copy.run = null; copy.battle = null; copy.reward = null; copy.event = null; copy.shop = null; copy.forge = null; copy.rest = null; copy.screen = \'select\'; copy.atMenu = true; copy.loadOpen = false; copy.log = []; }'));
  assert(rlSrc.includes('if (finished) rlDeleteArchiveRun(S.rl.run.id); else rlArchiveActive();'));
  assert(rlSrc.includes('if (st.run.dead || st.run.cleared) return;'));
  assert(rlSrc.includes('if (run.cleared == null) run.cleared = !!(run.historyRecorded && !run.dead);'));
  assert(rlSrc.includes('const usable = list.filter(x => x && x.snapshot && !x.finished && !(x.snapshot.run && (x.snapshot.run.historyRecorded || x.snapshot.run.dead || x.snapshot.run.cleared)));'));
  assert(rlSrc.includes('if (finishedId) rlDeleteArchiveRun(finishedId);'));
  assert(rlSrc.includes('st.run = null; st.battle = null; st.reward = null; st.event = null; st.shop = null; st.forge = null; st.rest = null; st.spireResult = null; st.log = []; st.screen = \'select\';'));

  // 4) 星数：通关次数在首页时隙尖塔入口 & 登塔准备 title 旁显示；点击星数/徽章打开详情。
  assert(appSrc.includes('function spireStarsHtml(clears, opts = {})'));
  assert(appSrc.includes("data-act=\"open-spire-clears\""));
  assert(appSrc.includes("variant: 'home'"));
  assert(appSrc.includes('spireStarsHtml(S.user && S.user.spireClears'));
  assert(rlSrc.includes('<h1>时隙尖塔${spireStarsHtml(S.user && S.user.spireClears, { interactive: true, variant: \'start\' })}</h1>'));
  assert(appSrc.includes("'open-spire-clears': () => openModal({ type: 'spireClears' })"));
  assert(appSrc.includes("case 'spireClears': return modalSpireClearsHtml();"));
  assert(appSrc.includes('function modalSpireClearsHtml()'));
  assert(appSrc.includes('完整通过七层试炼的存档已自动清除，并转化为时隙尖塔旁的'));
  assert(appSrc.includes('通关星数'));

  // 5) 徽章放大、移到随从旁边（非 absolute/重叠），收藏同样横向旁置；详情按钮可点。
  assert(css.includes('.showcase-follower-slot.has-spire-badge{width:auto;min-width:150px;height:160px;justify-content:flex-start;align-items:center;gap:8px;padding:0 7px 0 4px}'));
  assert(css.includes('.showcase-follower-slot > .spire-clear-badge{flex:0 0 auto;transform:none}'));
  assert(css.includes('.collect-follower .cf-art.has-spire-badge{display:flex;align-items:center;justify-content:center;gap:4px;min-height:124px}'));
  assert(css.includes('.spire-clear-medal{width:34px;height:34px;font-size:19px}'));
  assert(css.includes('.spire-clear-badge.interactive{pointer-events:auto;cursor:pointer}'));
  assert(appSrc.includes('const badge = spireClearBadgeHtml(opts.spireClears, { interactive: !!opts.spireInteractive });'));
  assert(appSrc.includes('spireInteractive: true'));
  assert(appSrc.includes("const badge = owned ? spireClearBadgeHtml(spireClears, { compact: true, interactive: true }) : '';"));

  // 6) 详细通关信息：服务端写明细、公有资料带回最近通关摘要；客户端上报英雄/旅程/用时。
  let u = { coins: 0, achievements: {} };
  spire.applySpireRunResult(u, { runId: 'run_detail_loss', result: 'loss', floor: 3 }, 1000);
  assert.equal(spire.spireWinRecords(u).length, 0, '失败记录不是通关记录');
  const longName = '英雄'.repeat(30), longRun = '旅程'.repeat(30);
  const res = spire.applySpireRunResult(u, { runId: 'run_detail_win_1', result: 'win', floor: 7, detail: {
    heroId: 'zhudi', heroName: longName, runName: longRun, durationMs: 123456, turns: 9, battles: 12, kills: 34, cardsPlayed: 56
  } }, 5000);
  assert.equal(res.ok, true);
  assert.equal(res.record.heroName.length, 24); assert.equal(res.record.runName.length, 24);
  assert.equal(res.record.durationMs, 123456); assert.equal(res.record.turns, 9);
  assert.equal(res.record.kills, 34); assert.equal(res.record.cardsPlayed, 56);
  const second = spire.applySpireRunResult(u, { runId: 'run_detail_win_2', result: 'win', floor: 7, detail: { heroId: 'lanxi', heroName: '澜汐', runName: '深潮', durationMs: 90000 } }, 7000);
  assert.equal(second.record.heroName, '澜汐');
  const wins = spire.spireWinRecords(u);
  assert.equal(wins.length, 2); assert.equal(wins[0].heroId, 'lanxi', '最近通关在前');
  assert.equal(wins[0].runName, '深潮'); assert.equal(wins[1].heroId, 'zhudi');
  assert.equal(spire.spireWinRecords(u, 1).length, 1);
  assert.equal(spire.spireWinRecords({}).length, 0);
  assert(serverSrc.includes('spireWins: spireWinRecords(u)'));
  assert(serverSrc.includes("const { normalizeSpireProgress, applySpireRunResult, spireWinRecords } = require('./lib/spire-progress');"));
  assert(rlSrc.includes('if (result === \'win\') {'));
  assert(rlSrc.includes('body.detail = { heroId: run.heroId, heroName: rlHero(run.heroId).name, runName: run.name || \'\','));
  assert(rlSrc.includes('durationMs: Math.max(0, Date.now() - (Number(run.runStartedAt) || Date.now()))'));
  assert(appSrc.includes('Array.isArray(u.spireWins) ? u.spireWins : []'));
  assert(appSrc.includes('最近通关'));

  console.log('  ✓ 1.87 通关档删除/星数/放大侧置徽章与详细通关信息/太极步文案/满痕排除自己测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
