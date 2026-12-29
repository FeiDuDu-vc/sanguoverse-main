'use strict';
/* 1.79.0 · 时隙尖塔：Boss清场/祝福、章节回血与NPC、临时能量新卡、前两章禁4费、星脉0费、祭祀/引魂重做、DoT衰减、爬塔历史、命名/载入/新游戏 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const dataSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike-data.js'), 'utf8');
const rlSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'public', 'css', 'roguelike.css'), 'utf8');
const sb = {};
vm.createContext(sb);
vm.runInContext(dataSrc + '\n;globalThis.OUT={RL_CARDS,RL_HEROES,RL_CHAPTER_NPCS};', sb);
const { RL_CARDS: RC, RL_HEROES, RL_CHAPTER_NPCS } = sb.OUT;
assert.equal(Object.keys(RC).length, 54);
assert.equal(Object.values(RC).filter(c => c.kind === 'attack').length, 23);
assert.equal(Object.values(RC).filter(c => c.kind === 'defend').length, 6);
assert.equal(Object.values(RC).filter(c => c.kind === 'skill').length, 22);
assert.equal(Object.values(RC).filter(c => c.kind === 'resource').length, 3);

// 1.79 三张临时能量牌；星脉降为0费；祭祀改回复8；引魂固有/仅本场一次。
for (const [id, name, cost, desc] of [['rl_yinhuo', '引火', 0, '获得 1 点临时能量；若你当前没有护盾，抽 1 张牌。'], ['rl_jiehuo', '借火', 1, '获得 2 点临时能量。'], ['rl_xingchao', '星潮', 2, '获得 2 点临时能量，抽 2 张牌。']]) {
  const c = RC[id]; assert(c, '缺少新卡 ' + id); assert.equal(c.name, name); assert.equal(c.cost, cost); assert.equal(c.desc, desc); assert.equal(c.kind, 'skill');
  assert(rlSrc.includes(`case '${id}':`), '新卡效果分支 ' + id);
  assert(fs.existsSync(path.join(root, 'public', 'assets', 'card-face', c.faceId + '.jpg')));
}
assert.equal(RC.rl_xingmai.cost, 0); assert.equal(RC.rl_xingmai.desc, '获得 1 点临时能量并抽 1 张牌。');
assert.equal(RC.rl_dimai.desc, '获得 1 点临时能量，获得 3 点护盾。');
assert.equal(RC.rl_js2.desc, '回复 8 点生命。'); assert(rlSrc.includes("case 'rl_js2': rlHealPlayer(8); break;"));
assert.equal(RC.rl_yh.innate, true); assert.equal(RC.rl_yh.oncePerBattle, true);
assert(RC.rl_yh.desc.includes('固有：第一回合必定在手。') && RC.rl_yh.desc.includes('本关卡内') && RC.rl_yh.desc.includes('打出后本关卡不再出现'));
assert(rlSrc.includes('function rlGainTempEnergy'));
assert(rlSrc.includes("case 'rl_yh': b.enlivenActive = true;"));
assert(rlSrc.includes("if (first) rlEnsureInnateOpening(b);"));
assert(rlSrc.includes('function rlEnsureInnateOpening(b)'));
assert(rlSrc.includes('if (def.oncePerBattle)'));
assert(rlSrc.includes("b.exhaust.push(c);"));
assert(rlSrc.includes('if (b.enlivenActive || b.turnFlags.enliven) rlGainBlock(5, true);'));

// Boss死亡=清场并胜利；两层Boss祝福；前4章100%回血、之后50%。
assert(rlSrc.includes('function rlIsBossEnemy(b, e)'));
assert(rlSrc.includes('isBoss: kind === \'boss\' && i === 0'));
assert(rlSrc.includes('const rest = b.enemies.filter(x => x !== e && x.hp > 0);'));
assert(rlSrc.includes("rlBLog('层主陨落，余众随之溃灭。');"));
assert(rlSrc.includes("bossBoon: b.kind === 'boss' ? '' : 'none'"));
assert(rlSrc.includes('function rlChooseBossBoon(kind)'));
assert(rlSrc.includes('run.maxHp += 10;')); assert(rlSrc.includes('run.energyCap = (Number(run.energyCap) || 3) + 1;'));
assert(rlSrc.includes('function rlBossClearRecovery(run, floor)'));
assert(rlSrc.includes('const ratio = (Number(floor) || 0) < 4 ? 1 : 0.5'));
assert(rlSrc.includes('rw.bossHeal = recovery;'));
assert(rlSrc.includes("if (rw.kind === 'boss' && !rw.bossBoon) return;"));
assert(rlSrc.includes('data-rl="boss-boon" data-boon="hp"') && rlSrc.includes('data-rl="boss-boon" data-boon="energy"'));

// 前两大关随机牌池禁4费：奖励/商店/事件共用 rlRewardPool。
assert(rlSrc.includes('function rlCardAllowedAtFloor(id, floor)'));
assert(rlSrc.includes('(Number(floor) || 0) < 2 && (Number(d.cost) || 0) >= 4'));
assert(rlSrc.includes('function rlRewardPool() { const floor = S.rl && S.rl.run ? Number(S.rl.run.floor) || 0 : 0; return Object.keys(RL_CARDS).filter(id => rlCardAllowedAtFloor(id, floor)); }'));
assert(rlSrc.includes('const ids = rlShuffle(pool.slice()).slice(0, 3);'));
assert.equal((rlSrc.match(/rlRewardPool\(\)/g) || []).length >= 3, true);

// 持续伤害：结算后层数向下减半；敌方后续加层发生在减半后的数值上。
const startTurn = rlSrc.slice(rlSrc.indexOf('function rlStartPlayerTurn(first)'), rlSrc.indexOf('function rlEnsureInnateOpening(b)'));
assert(startTurn.includes('rlDamagePlayer(dot, null, { raw: true });'));
assert(startTurn.includes('b.dot = Math.floor(dot / 2);'));
assert(startTurn.indexOf('rlDamagePlayer(dot, null, { raw: true });') < startTurn.indexOf('b.dot = Math.floor(dot / 2);'));
assert(startTurn.indexOf('b.dot = Math.floor(dot / 2);') < startTurn.indexOf('rlDraw(5 +'));
assert(rlSrc.includes('随后层数减半（向下取整）；敌人新增加的层数会在减半之后再叠加'));
assert(rlSrc.includes('if (act.status === \'dot2\') { b.dot = (b.dot || 0) + 2;'));
assert(rlSrc.includes('if (act.status === \'dot3\') { b.dot = (b.dot || 0) + 3;'));

// 七章 NPC 进入/结束台词，地图与奖励/胜利界面展示；前四章之后 heal ratio 已测。
assert.equal(RL_CHAPTER_NPCS.length, 7);
assert(RL_CHAPTER_NPCS.every(n => n.name && n.enter && n.clear && n.enter !== n.clear));
assert(rlSrc.includes('function rlChapterDialogueHtml(floor, phase)'));
assert(rlSrc.includes("rlChapterDialogueHtml(run.floor, 'enter')"));
assert(rlSrc.includes("rlChapterDialogueHtml(rw.floor != null ? rw.floor : run.floor, 'clear')"));
assert(rlSrc.includes("rlChapterDialogueHtml(run.floor, 'clear')"));
assert(cssSrc.includes('.rl-chapter-dialogue'));

// 登塔准备页：新游戏/载入/命名；同名档自动更新；载入读回。
assert.equal(RC.rl_yh.innate, true);
assert(rlSrc.includes('function rlStartView(st)') && rlSrc.includes('function rlArchiveRowsHtml()'));
assert(rlSrc.includes('st.atMenu = true; st.loadOpen = false; render(); scrollPageToTop();'));
assert(rlSrc.includes('if (st.atMenu) return rlStartView(st);'));
assert(rlSrc.includes("act === 'new-game'") && rlSrc.includes("act === 'load-archive'") && rlSrc.includes("act === 'resume-current'") && rlSrc.includes("act === 'toggle-load'"));
assert(rlSrc.includes('id="rl-run-name"') && rlSrc.includes('function rlRunNameInput(e)'));
assert(rlSrc.includes('function rlArchiveActive()') && rlSrc.includes('function rlLoadArchive(id)'));
assert(rlSrc.includes("copy.atMenu = false; copy.loadOpen = false; copy.exitOpen = false;"));
assert(rlSrc.includes('const draft = String(runName != null ? runName : (st.runNameDraft || \'\'))') && rlSrc.includes('id: rlNewRunId(), name: draft || \'无名之旅\', energyCap: 3'));
assert(cssSrc.includes('.rl-start-page') && cssSrc.includes('.rl-archive-row') && cssSrc.includes('.rl-boss-boons'));

// 爬塔历史：本机每账号单独保存，胜负结束时记录，个人中心“爬塔历史”展示。
assert(rlSrc.includes('function rlHistoryKey()') && rlSrc.includes('function rlHistoryList()') && rlSrc.includes('function rlRecordRunHistory(result)'));
assert(rlSrc.includes("if (!run || run.historyRecorded) return null;"));
assert(rlSrc.includes("rlRecordRunHistory('loss');") && rlSrc.includes("rlRecordRunHistory('win');"));
assert(rlSrc.includes('window.rlHistoryList = rlHistoryList;'));
assert(appSrc.includes('function spireHistoryEntryHtml(h)'));
assert(appSrc.includes('window.rlHistoryList') && appSrc.includes('id="spire-history"') && appSrc.includes('时隙尖塔 · 爬塔历史'));
assert(appSrc.includes('${spireHistoryHtml}'));
assert(cssSrc.includes('.history-card') || fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8').includes('.history-card'));
console.log('  ✓ 1.79 时隙尖塔 Boss清场/祝福、章节回血/NPC、临时能量新卡、前两章禁4费、星脉0费、祭祀/引魂、DoT衰减、爬塔历史与命名/载入/新游戏测试通过。');
