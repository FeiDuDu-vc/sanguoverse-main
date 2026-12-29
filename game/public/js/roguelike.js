/* Sanguoverse: 时隙尖塔 - a compact single-player deck-building roguelike.
   Runs in the browser beside the existing multiplayer game; no server state is required. */
(function () {
'use strict';

const SAVE_VERSION = 1;
const RL_ARCHIVE_LIMIT = 10;
let rlAnimTimer = 0;
let rlAim = null;
let rlAimSuppressClick = false;
let rlAimSuppressTimer = 0;
let rlInspectHoverTimer = 0;
let rlInspectCard = null;
let rlInspect = null;
const NODE_TYPES = {
  battle: { label: '战斗', icon: '⚔' }, elite: { label: '精英', icon: '☠' },
  boss: { label: 'BOSS', icon: '♛' }, event: { label: '事件', icon: '？' },
  shop: { label: '商店', icon: '⌂' }, rest: { label: '休息', icon: '♨' },
  forge: { label: '锻造 +2', icon: '⚒' }, save: { label: '存档点', icon: '▣' }
};
const FLOOR_NAMES = ['荒脊原纪', '幽篁鬼林', '赤焰地脉', '浮穹天邦', '星陨纪', '灰末废土', '原初静默'];
const FLOOR_SHAPES = [
  [[1,1,1,1,1,1,1]],
  [[1,2,1,1,1,1,1],[1,1,2,1,1,1,1],[1,2,2,1,1,1]],
  [[1,2,2,1,1,1,1],[1,2,1,2,1,1,1]],
  [[1,2,2,2,1,1,1],[1,2,1,2,1,1,1,1]],
  [[1,2,1,2,1,2,1],[1,2,2,1,2,1,1],[1,2,2,2,1,1,1]],
  [[1,2,2,2,1,1,1,1],[1,2,1,2,2,1,1,1]],
  [[1,2,2,2,1,1,1,1],[1,2,1,2,2,1,1,1]]
];
function rlOwnerKey() {
  const u = S.user || {};
  return 'dsh_sg_rl_v1_' + (u.id || u.username || 'guest');
}
function rlArchiveKey() { return rlOwnerKey() + '_travels_v1'; }
function rlNewRunId() { return 'run_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }
function rlReadArchive() {
  try {
    const list = JSON.parse(localStorage.getItem(rlArchiveKey()) || '[]');
    if (!Array.isArray(list)) return [];
    const usable = list.filter(x => x && x.snapshot && !x.finished && !(x.snapshot.run && (x.snapshot.run.historyRecorded || x.snapshot.run.dead || x.snapshot.run.cleared)));
    if (usable.length !== list.length) localStorage.setItem(rlArchiveKey(), JSON.stringify(usable.slice(0, RL_ARCHIVE_LIMIT)));
    return usable;
  } catch (e) { return []; }
}
function rlWriteArchive(list) { try { localStorage.setItem(rlArchiveKey(), JSON.stringify(list.slice(0, RL_ARCHIVE_LIMIT))); } catch (e) {} }
function rlNormalizeRunMeta(run) {
  if (!run) return; if (!run.id) run.id = 'run_' + (Number(run.runStartedAt) || Date.now()) + '_' + String(run.heroId || 'hero');
  if (typeof run.name !== 'string' || !run.name.trim()) run.name = '无名之旅';
  if (!Number(run.energyCap) || Number(run.energyCap) < 3) run.energyCap = 3;
  if (run.historyRecorded == null) run.historyRecorded = false;
  if (run.dead == null) run.dead = false;
  if (run.cleared == null) run.cleared = !!(run.historyRecorded && !run.dead);
}
function rlArchiveActive() {
  const st = S.rl; if (!st || !st.run) return;
  rlNormalizeRunMeta(st.run);
  if (st.run.dead || st.run.cleared) return;
  const run = st.run, copy = JSON.parse(JSON.stringify(st));
  copy.atMenu = false; copy.loadOpen = false; copy.exitOpen = false; delete copy.owner;
  const entry = { id: run.id, name: run.name, heroId: run.heroId, floor: Number(run.floor) || 0, at: Date.now(), finished: !!run.historyRecorded, snapshot: copy };
  const list = rlReadArchive().filter(x => x.id !== run.id); list.unshift(entry); rlWriteArchive(list);
}
function rlHistoryKey() { return rlOwnerKey() + '_history_v1'; }
function rlHistoryList() {
  try { const list = JSON.parse(localStorage.getItem(rlHistoryKey()) || '[]'); return Array.isArray(list) ? list.filter(x => x && x.id) : []; } catch (e) { return []; }
}
function rlRecordRunHistory(result) {
  const st = S.rl, run = st && st.run; if (!run || run.historyRecorded) return null;
  run.historyRecorded = true;
  const hero = rlHero(run.heroId), now = Date.now();
  const entry = { id: run.id || rlNewRunId(), runId: run.id || null, at: now, startedAt: Number(run.runStartedAt) || 0,
    durationMs: run.runStartedAt ? Math.max(0, now - Number(run.runStartedAt)) : 0,
    name: run.name || '无名之旅', heroId: run.heroId, heroName: hero.name,
    floor: Math.min(7, (Number(run.floor) || 0) + 1), maxFloor: 7, result: result === 'win' ? 'win' : 'loss',
    turns: Number(run.stats && run.stats.turns) || 0, battles: Number(run.stats && run.stats.battles) || 0,
    kills: Number(run.stats && run.stats.killed) || 0, cardsPlayed: Number(run.stats && run.stats.cardsPlayed) || 0,
    maxHp: Number(run.maxHp) || 0, energyCap: Number(run.energyCap) || 3 };
  const list = rlHistoryList().filter(x => x.id !== entry.id); list.unshift(entry);
  try { localStorage.setItem(rlHistoryKey(), JSON.stringify(list.slice(0, 30))); } catch (e) {}
  return entry;
}
function rlDeleteArchiveRun(id) {
  if (!id) return; const list = rlReadArchive(); const next = list.filter(e => e.id !== id);
  if (next.length !== list.length) rlWriteArchive(next);
}
function rlBlank() {
  return { v: SAVE_VERSION, owner: rlOwnerKey(), screen: 'select', selectedHero: 'zhudi', run: null, battle: null, reward: null, event: null, shop: null, forge: null, rest: null, log: [], message: '', deckScroll: 0, exitOpen: false, atMenu: false, loadOpen: false, runNameDraft: '', codexKind: 'all', codexRole: 'all', codexSort: 'costAsc', lastSavedAt: 0 };
}
function rlEnsure() {
  const owner = rlOwnerKey();
  if (S.rl && S.rl.owner === owner) return S.rl;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(owner) || 'null'); } catch (e) {}
  if (!saved || saved.v !== SAVE_VERSION || !saved.screen) saved = rlBlank();
  saved.owner = owner;
  if (!saved.selectedHero || !RL_HEROES.some(h => h.id === saved.selectedHero)) saved.selectedHero = 'zhudi';
  if (!Array.isArray(saved.log)) saved.log = [];
  if (saved.atMenu == null) saved.atMenu = false;
  if (saved.loadOpen == null) saved.loadOpen = false;
  if (typeof saved.runNameDraft !== 'string') saved.runNameDraft = '';
  if (saved.run) rlNormalizeRunMeta(saved.run);
  if (saved.spireResult && saved.spireResult.status === 'sending') { saved.spireResult.status = 'error'; saved.spireResult.error = '上次结算尚未确认，请重试领取'; }
  if (saved.run && saved.run.map && saved.run.map.restRule !== 2) rlApplyPreBossRest(saved.run.map);
  S.rl = saved;
  return saved;
}
function rlSave() {
  if (!S.rl) return;
  S.rl.lastSavedAt = Date.now();
  const finished = !!(S.rl.run && (S.rl.run.dead || S.rl.run.cleared));
  try {
    const copy = JSON.parse(JSON.stringify(S.rl));
    if (finished) { copy.run = null; copy.battle = null; copy.reward = null; copy.event = null; copy.shop = null; copy.forge = null; copy.rest = null; copy.screen = 'select'; copy.atMenu = true; copy.loadOpen = false; copy.log = []; }
    delete copy.owner; localStorage.setItem(rlOwnerKey(), JSON.stringify(copy));
  } catch (e) {}
  if (finished) rlDeleteArchiveRun(S.rl.run.id); else rlArchiveActive();
}
function rlMessage(text) { const st = rlEnsure(); st.message = text || ''; }
function rlLog(text) { const st = rlEnsure(); if (!Array.isArray(st.log)) st.log = []; st.log.push(text); if (st.log.length > 90) st.log.shift(); }
function rlHero(id) { return RL_HEROES.find(h => h.id === id) || RL_HEROES[0]; }
function rlHeroCiv(h) { return (C.civs && C.civs[h.civ]) || { emblem: '✦', name: h.civ, color: '#e7b866' }; }
function rlHeroOrig(h) { try { return heroOf(h.id) || {}; } catch (e) { return {}; } }
function rlHeroAvatar(h) { return rlHeroOrig(h).avatar || '/assets/ui/brand-emblem.png'; }
function rlHeroArt(h) { const p = window.RL_PIXELCORE && window.RL_PIXELCORE.heroArt && window.RL_PIXELCORE.heroArt[h.id]; return p || rlHeroAvatar(h); }
function rlCardDef(id, civ) {
  const c = RL_CARDS[id];
  if (!c) return null;
  return Object.assign({}, c, { id, civ: civ || 'cn' });
}
function rlCardInstDisplay(inst, hero) {
  const def = rlCardDef(inst.id, hero.civ);
  if (!def) return null;
  if (inst.bonus) def.desc = def.desc + ' 当前锻造增伤 +' + inst.bonus + '。';
  if (inst.marks) def.desc = def.desc + ' 刻痕 ' + inst.marks + ' 层。';
  return def;
}
function rlMakeInst(run, id) {
  run.uidSeq = (Number(run.uidSeq) || 1) + 1;
  return { uid: 'rc' + (run.uidSeq - 1), id, bonus: 0, marks: 0 };
}
function rlRelic(id) { return RL_RELICS[id] || { name: id, desc: '' }; }
function rlHasRelic(id) { const r = S.rl && S.rl.run; return !!(r && r.relics && r.relics.includes(id)); }
function rlShuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function rlPick(a) { return a[Math.floor(Math.random() * a.length)]; }
function rlWeighted(map) { let t = 0; for (const k in map) t += map[k]; let r = Math.random() * t; for (const k in map) { r -= map[k]; if (r <= 0) return k; } return Object.keys(map)[0]; }
function rlNum(n) { return Math.max(0, Math.floor(Number(n) || 0)); }

function rlGenerateMap(floor) {
  const shape = rlPick(FLOOR_SHAPES[floor]).slice();
  for (let attempt = 0; attempt < 700; attempt++) {
    const layers = []; let serial = 0;
    shape.forEach((count, row) => {
      layers.push([]);
      for (let lane = 0; lane < count; lane++) layers[row].push({ id: 'n' + (serial++), row, lane, of: count, type: 'battle', next: [], prev: [] });
    });
    const nodes = layers.flat();
    for (let r = 0; r < layers.length - 1; r++) {
      const a = layers[r], z = layers[r + 1];
      for (let i = 0; i < a.length; i++) {
        const from = a[i];
        if (z.length === 1) { from.next.push(z[0].id); z[0].prev.push(from.id); }
        else if (a.length === 1) { z.forEach(n => { from.next.push(n.id); n.prev.push(from.id); }); }
        else {
          from.next.push(z[Math.min(i, z.length - 1)].id); z[Math.min(i, z.length - 1)].prev.push(from.id);
          if (floor >= 4 && Math.random() < 0.43) { const k = i ? 0 : 1; if (!from.next.includes(z[k].id)) { from.next.push(z[k].id); z[k].prev.push(from.id); } }
        }
      }
      for (const n of z) if (!n.prev.length) { const from = a[a.length - 1]; from.next.push(n.id); n.prev.push(from.id); }
    }
    const boss = layers[layers.length - 1][0]; boss.type = 'boss';
    const start = layers[0][0];
    let counts = null;
    if (floor === 0) counts = { battle: 4, event: 1, shop: 1 };
    if (floor === 1) counts = { battle: 4, elite: 1, event: 1, rest: 1 };
    if (floor === 2) counts = { battle: 4, elite: 1, event: 2, shop: 1 };
    if (floor === 4) counts = { battle: 4, elite: 2, event: 2, shop: 1 };
    if (floor === 5) counts = { battle: 4, elite: 2, event: 3, rest: 1 };
    if (floor === 6) counts = { battle: 4, elite: 2, event: 3, shop: 1 };
    if (floor === 3) {
      start.type = 'save';
      const free = nodes.filter(n => n !== start && n !== boss);
      const pool = rlShuffle(free.slice());
      pool.pop().type = 'forge'; pool.pop().type = 'shop'; pool.pop().type = 'event'; pool.pop().type = 'event';
      for (const n of pool) n.type = rlWeighted({ battle: 50, elite: 35, rest: 15 });
    } else {
      start.type = 'battle';
      const rest = nodes.filter(n => n !== start && n !== boss);
      counts.battle = Math.max(0, counts.battle - 1);
      const bag = []; for (const k in counts) for (let i = 0; i < counts[k]; i++) bag.push(k);
      if (bag.length !== rest.length) continue;
      rlShuffle(bag).forEach((t, i) => rest[i].type = t);
    }
    const map = { floor, shape, nodes, layers: layers.map(l => l.map(n => n.id)), current: null, visited: [] };
    rlApplyPreBossRest(map);
    if (rlMapPasses(map)) {
      // store direct id -> node in memory only (JSON-safe node data)
      return map;
    }
  }
  return rlFallbackMap(floor, shape);
}
function rlFallbackMap(floor, shape) {
  const layers = []; let serial = 0;
  shape.forEach((count, row) => { layers.push([]); for (let lane = 0; lane < count; lane++) layers[row].push({ id: 'n' + (serial++), row, lane, of: count, type: 'battle', next: [], prev: [] }); });
  const nodes = layers.flat();
  for (let r = 0; r < layers.length - 1; r++) for (const a of layers[r]) { for (const z of layers[r + 1]) { if (r === 0 || layers[r].length === 1 || layers[r + 1].length === 1 || a.lane === z.lane) { a.next.push(z.id); z.prev.push(a.id); } } }
  const boss = layers[layers.length - 1][0]; boss.type = 'boss'; nodes[0].type = 'battle';
  const rest = nodes.filter(n => n !== boss && n !== nodes[0]);
  if (rest.length) rest[Math.floor(rest.length / 2)].type = 'event';
  if (rest.length > 1) rest[rest.length - 1].type = 'rest';
  const map = { floor, shape, nodes, layers: layers.map(l => l.map(n => n.id)), current: null, visited: [] };
  rlApplyPreBossRest(map);
  return map;
}
function rlNode(map, id) { return map.nodes.find(n => n.id === id) || null; }
function rlApplyPreBossRest(map) {
  if (!map || !Array.isArray(map.layers) || map.layers.length < 2) return map;
  const at = i => (map.layers[i] || []).map(id => rlNode(map, id)).filter(Boolean);
  at(map.layers.length - 2).forEach(n => { if (n.type !== 'boss') n.type = 'rest'; });
  if (map.layers.length >= 3) at(map.layers.length - 3).forEach(n => { if (n.type === 'rest') n.type = 'battle'; });
  map.restRule = 2;
  return map;
}
function rlAccessible(map) { if (map.current) { const n = rlNode(map, map.current); return n ? n.next.slice() : []; } return map.layers[0].slice(); }
function rlMapPasses(map) {
  const nodes = map.nodes;
  const fromStart = new Set(rlAccessible(map));
  const memo = new Map();
  function ok(id, hasNC) {
    const n = rlNode(map, id); if (!n) return false;
    const nonCombat = !['battle', 'elite', 'boss'].includes(n.type);
    if (nonCombat) hasNC = true;
    if (!n.next.length) return n.type === 'boss' && hasNC;
    if (hasNC) return true;
    const key = id + '|' + (hasNC ? '1' : '0');
    if (memo.has(key)) return memo.get(key);
    const val = n.next.every(k => ok(k, hasNC));
    memo.set(key, val); return val;
  }
  if (!map.layers[0].every(id => ok(id, false))) return false;
  // no path can contain three elite nodes in a row, nor two rest sites back to back
  function eliteOk(id, streak, restStreak, seen) {
    const n = rlNode(map, id); if (!n) return false;
    streak = n.type === 'elite' ? streak + 1 : 0; if (streak >= 3) return false;
    if (n.type === 'rest' && restStreak) return false;
    const nextRest = n.type === 'rest' ? 1 : 0;
    if (!n.next.length) return n.type === 'boss';
    return n.next.every(k => eliteOk(k, streak, nextRest, seen));
  }
  return map.layers[0].every(id => eliteOk(id, 0, 0, new Set()));
}

function rlStartRun(heroId, runName) {
  const st = rlEnsure(); const h = rlHero(heroId);
  const draft = String(runName != null ? runName : (st.runNameDraft || '')).trim().replace(/\s+/g, ' ').slice(0, 18);
  const run = { id: rlNewRunId(), name: draft || '无名之旅', energyCap: 3, historyRecorded: false, cleared: false, heroId: h.id, hp: h.hp, maxHp: h.hp, gold: 45, deck: [], relics: [h.relic], floor: 0, map: null, current: null, uidSeq: 1, stats: { battles: 0, elites: 0, bosses: 0, turns: 0, cardsPlayed: 0, damage: 0, killed: 0, floors: 0 }, jadeUsed: false, autoSaved: false, runStartedAt: Date.now() };
  run.deck = h.deck.map(id => rlMakeInst(run, id));
  st.run = run; st.battle = null; st.reward = null; st.event = null; st.shop = null; st.forge = null; st.rest = null; st.spireResult = null; st.log = [];
  st.atMenu = false; st.loadOpen = false; st.runNameDraft = run.name; st.screen = 'map';
  rlEnterFloor(st);
}
function rlEnterFloor(st) {
  const run = st.run; if (!run) return;
  run.map = rlGenerateMap(run.floor); run.current = null; st.battle = null; st.reward = null; st.event = null; st.shop = null; st.rest = null; st.forge = null; st.screen = 'map';
  rlLog('进入第 ' + (run.floor + 1) + ' 层 · ' + FLOOR_NAMES[run.floor]);
  const npc = RL_CHAPTER_NPCS[run.floor]; if (npc) rlLog('【' + npc.name + '】' + npc.enter);
  st.message = '第 ' + (run.floor + 1) + ' 层 · ' + FLOOR_NAMES[run.floor];
  rlSave();
}
function rlNodeEnterable(map, id) { return !!rlAccessible(map).includes(id); }
function rlNodeState(map, n) {
  if (map.current === n.id) return 'is-current';
  if (map.visited.includes(n.id)) return 'is-visited';
  if (rlAccessible(map).includes(n.id)) return 'is-available';
  return 'is-locked';
}
// ------------------------------------------------------------------ battle core
function rlB() { return S.rl && S.rl.battle; }
function rlBLog(text) { const b = rlB(); if (!b) return; if (!Array.isArray(b.log)) b.log = []; b.log.push(text); if (b.log.length > 90) b.log.shift(); rlLog(text); }
function rlSpireEnemyScale(floor) {
  return 1 + Math.max(0, Math.floor(Number(floor) || 0)) * 0.07;
}
function rlSpireScaledStat(value, factor) {
  return Math.max(1, Math.ceil((Number(value) || 0) * factor));
}
function rlSpireScaleIntent(text, factor) {
  let s = String(text || '');
  s = s.replace(/(\d+)(?=\s*(?:点)?(?:[^0-9。；，]{0,8})伤害)/g, (m, n) => String(rlSpireScaledStat(n, factor)));
  s = s.replace(/(伤害\s*[+＋]\s*)(\d+)(?=\s*$)/g, (m, p, n) => p + rlSpireScaledStat(n, factor));
  s = s.replace(/([+＋]\s*)(\d+)(\s*点?力量)/g, (m, p, n, rest) => p + rlSpireScaledStat(n, factor) + rest);
  s = s.replace(/(获得\s*)(\d+)(\s*点?护盾)/g, (m, p, n, rest) => p + rlSpireScaledStat(n, factor) + rest);
  return s;
}
function rlScaleNormalEnemyTemplate(enemy, floor) {
  const factor = rlSpireEnemyScale(floor);
  if (factor <= 1) return enemy;
  const hp = rlSpireScaledStat(enemy.hp, factor);
  return { ...enemy, hp, intents: (enemy.intents || []).map(t => rlSpireScaleIntent(t, factor)) };
}
function rlEnemiesFor(floor, kind) {
  const tbl = RL_ENEMIES[String((Number(floor) || 0) + 1)] || { normal: [], elite: [], boss: [] };
  const normals = tbl.normal || [];
  const pickN = n => Array.from({ length: n }, () => rlPick(normals));
  let list = [];
  if (kind === 'elite') {
    const n = [0, 2, 2, 3, 3, 3, 4][Number(floor) || 0];
    list = [(tbl.elite || [])[0]].concat(pickN(Math.max(0, n - 1)));
  } else if (kind === 'boss') {
    list = [(tbl.boss || [])[0]].concat(floor >= 6 ? pickN(1) : []);
  } else {
    const rr = [[2,2],[2,3],[3,3],[3,3],[3,4],[4,4],[4,4]][Number(floor) || 0];
    list = pickN(rr[0] + Math.floor(Math.random() * (rr[1] - rr[0] + 1)));
  }
  return list.filter(Boolean).map((raw, i) => {
    const e = kind === 'battle' ? rlScaleNormalEnemyTemplate(raw, floor) : raw;
    const hp = Number(e.hp) || 20;
    return { uid: 'en' + i, name: e.name, hp, maxHp: hp, block: 0, intents: (e.intents || ['打击 6 伤害']).slice(), intentIdx: 0, note: e.note || '', tier: kind, strength: 0, skipNext: false, nextDamageMod: 0, vulnerable: 0, weak: 0, dead: false, isBoss: kind === 'boss' && i === 0, floorScalePct: kind === 'battle' ? Math.round(Math.max(0, Number(floor) || 0) * 7) : 0 };
  });
}
function rlBeginBattle(kind) {
  if(window.RL_ANORMAL_VFX) window.RL_ANORMAL_VFX.clear();
  const st = rlEnsure(); const run = st.run; if (!run) return; const hero = rlHero(run.heroId);
  const enemies = rlEnemiesFor(run.floor, kind);
  const b = { kind, enemies, targetUid: enemies[0] ? enemies[0].uid : null, hand: [], drawPile: rlShuffle(run.deck.map(c => Object.assign({}, c))), discardPile: [], exhaust: [], turn: 1, energy: 0, energyMax: 3, tempEnergy: 0, block: 0, carryBlock: 0, nextTurnBlock: 0, nextTurnEnergyBonus: 0, steam: 0, rockShell: 0, dot: 0, weak: 0, vulnerable: 0, nextAttackFree: false, nextAttackDiscount: 0, nextAnyDiscount: 0, nextSchemeDouble: 0, enlivenActive: false, counts: {}, turnFlags: {}, pending: null, observe: null, log: [], ended: false, won: false, lost: false, turnPhase: 'player', enemyTurn: null, lastHit: null, unitInfo: null, zhudiAtk: 0 };
  st.battle = b; st.screen = 'battle'; st.message = '';
  if (rlHasRelic('rl_r2_bag')) { const before = run.hp; run.hp = Math.min(run.maxHp, run.hp + 5); if (run.hp > before) rlBLog('旧药囊：回复 ' + (run.hp - before) + ' 点生命。'); }
  rlBLog('遭遇：' + enemies.map(e => e.name).join('、'));
  rlSave(); rlStartPlayerTurn(true);
}
function rlEnemy(e) { const b = rlB(); return b ? b.enemies.find(x => x.uid === e) || null : null; }
function rlAliveEnemies() { const b = rlB(); return b ? b.enemies.filter(e => e.hp > 0) : []; }
function rlTargetEnemy() { const b = rlB(); if (!b) return null; let e = b.enemies.find(x => x.uid === b.targetUid && x.hp > 0); if (!e) { e = b.enemies.find(x => x.hp > 0) || null; b.targetUid = e ? e.uid : null; } return e; }
function rlTopDraw() { const b = rlB(); if (!b) return null; if (!b.drawPile.length) { if (!b.discardPile.length) return null; b.drawPile = rlShuffle(b.discardPile); b.discardPile = []; rlBLog('弃牌堆洗回牌库。'); } return b.drawPile.pop(); }
function rlDraw(n, opts) {
  const b = rlB(); if (!b) return; opts = opts || {};
  for (let i = 0; i < n; i++) { const c = rlTopDraw(); if (!c) break; b.hand.push(c); if (!opts.initial) b.counts.extraDraws = (b.counts.extraDraws || 0) + 1; }
}
function rlCardCost(inst, b) {
  if (!inst) return 0; const d = RL_CARDS[inst.id]; if (!d) return 0;
  let c = Number(d.cost) || 0;
  if (d.kind === 'attack') { if (b.nextAttackFree) return 0; c -= (b.nextAttackDiscount || 0) + (b.turnFlags.nextAttackDiscount || 0); }
  else c -= (b.nextAnyDiscount || 0);
  if (rlHasRelic('rl_r2_bamboo') && !((b.counts || {}).cardsPlayed || 0)) c -= 1;
  return Math.max(0, c);
}
function rlCanPlay(inst, b) {
  if (!inst || !b || b.ended || b.turnPhase === 'enemy') return false;
  if (b.pending) return false;
  if (inst.sealed) return false;
  if (inst.id === 'rl_yr' && (b.steam || 0) < 2) return false;
  return rlCardCost(inst, b) <= b.energy;
}
function rlCanUseSkill() {
  const b = rlB(), run = S.rl.run, h = rlHero(run.heroId);
  if (!b || b.ended || b.pending || b.turnPhase === 'enemy') return false;
  if (h.id === 'zhudi') return (Number(b.zhudiAtk) || 0) >= 5 && b.hand.length > 0;
  if (h.skill.type === '主动') return !b.turnFlags.skillUsed && b.energy >= (h.skill.cost ?? 1);
  if (h.id === 'kelvren') return !b.turnFlags.backtraceUsed && b.hand.length > 0;
  return false;
}
function rlGainBlock(n, silent) {
  const b = rlB(); if (!b || n <= 0) return 0; const run = S.rl.run, hero = rlHero(run.heroId);
  let total = n;
  if (hero.id === 'lanxi' && !b.turnFlags.tideBlock) { b.turnFlags.tideBlock = true; total += 3; rlBLog('潮涌：额外获得 3 点护盾。'); }
  if (rlHasRelic('rl_r2_bell') && !b.turnFlags.bellBlock) { b.turnFlags.bellBlock = true; total += 3; rlBLog('风鸣铃：额外获得 3 点护盾。'); }
  b.block = (b.block || 0) + total;
  if (hero.id === 'thoth' && !b.pendingThoth) {
    const lim = rlHasRelic('rl_r_yuelun') ? 999 : 1;
    if ((b.counts.thoth || 0) < lim) { b.counts.thoth = (b.counts.thoth || 0) + 1; b.pendingThoth = true; rlDraw(1, { extra: true }); b.pendingThoth = false; rlBLog('录灵：获得护盾后抽 1 张牌。'); }
  }
  if (!silent) rlBLog('获得 ' + total + ' 点护盾（当前 ' + b.block + '）。');
  return total;
}
function rlGainSteam(n) {
  const b = rlB(); const run = S.rl.run; let total = Math.max(0, n || 0); if (!b || total <= 0) return 0;
  if (run.heroId === 'watt' && !b.turnFlags.steamFirst) { b.turnFlags.steamFirst = true; total += 1; rlBLog('调速：首次获得蒸汽额外 +1。'); }
  b.steam = (b.steam || 0) + total; rlBLog('获得 ' + total + ' 点蒸汽（当前 ' + b.steam + '）。'); return total;
}
function rlHealPlayer(n) {
  const run = S.rl && S.rl.run; if (!run || run.hp <= 0) return 0;
  const before = run.hp; run.hp = Math.min(run.maxHp, run.hp + Math.max(0, Number(n) || 0));
  const healed = run.hp - before; rlBLog(healed > 0 ? '回复 ' + healed + ' 点生命。' : '生命已满，无法继续回复。'); return healed;
}
function rlGainTempEnergy(n) {
  const b = rlB(); const amount = Math.max(0, Number(n) || 0); if (!b || !amount) return 0;
  b.energy += amount; b.tempEnergy = (Number(b.tempEnergy) || 0) + amount;
  rlBLog('获得 ' + amount + ' 点临时能量。'); return amount;
}
function rlLowerNextAttack(n) { const b = rlB(); if (!b) return; for (const e of rlAliveEnemies()) e.nextAttackMinus = (e.nextAttackMinus || 0) + (n || 0); rlBLog('敌方下一次攻击伤害 -' + n + '。'); }
function rlTotalMarks() { const b = rlB(); if (!b) return 0; const seen = new Set(); let total = 0; [...b.hand, ...b.drawPile, ...b.discardPile, ...b.exhaust].forEach(c => { if (c && !seen.has(c.uid)) { seen.add(c.uid); total += Number(c.marks) || 0; } }); return total; }
function rlIsBossEnemy(b, e) { return !!e && (!!e.isBoss || (b && b.kind === 'boss' && b.enemies[0] === e)); }
function rlDamageEnemy(e, amount, opts) {
  const b = rlB(); if (!e || e.hp <= 0 || !b) return 0; opts = opts || {}; let dmg = Math.max(0, Math.floor(Number(amount) || 0)); const run = S.rl.run;
  if (e.nextDamageMod) { dmg = Math.max(0, dmg + e.nextDamageMod); rlBLog('秤衡触发：本次伤害 ' + (e.nextDamageMod > 0 ? '+' : '') + e.nextDamageMod + '。'); e.nextDamageMod = 0; }
  if (e.vulnerable) { const before = dmg; dmg = Math.round(dmg * (1 + e.vulnerable * 0.05)); if (dmg > before) rlBLog(e.name + ' 的易伤（' + e.vulnerable + ' 层）使本次伤害 +' + (dmg - before) + '（+' + (e.vulnerable * 5) + '%）。'); }
  if (rlHasRelic('rl_r2_bone') && e.hp * 2 < e.maxHp) dmg += 4;
  if (dmg <= 0) { rlBLog(e.name + ' 没有受到伤害。'); return 0; }
  let absorbed = 0;
  if (!opts.pierce) { absorbed = Math.min(e.block || 0, dmg); e.block = Math.max(0, (e.block || 0) - absorbed); }
  const hpLoss = dmg - absorbed; e.hp = Math.max(0, e.hp - hpLoss); b.turnFlags.damageDealt = (b.turnFlags.damageDealt || 0) + dmg;
  rlBLog((opts.source === 'skill' ? '技能' : '攻击') + ' 对 ' + e.name + ' 造成 ' + dmg + ' 点伤害' + (absorbed ? '（护盾吸收 ' + absorbed + '）' : '') + '。');
  if (e.hp <= 0) {
    e.dead = true; b.turnFlags.killedAny = true; if (opts.source === 'attack') b.turnFlags.killedByAttack = true; rlBLog(e.name + ' 被击败。'); run.stats.killed = (run.stats.killed || 0) + 1;
    if (rlIsBossEnemy(b, e)) {
      const rest = b.enemies.filter(x => x !== e && x.hp > 0);
      if (rest.length) { for (const m of rest) { m.hp = 0; m.dead = true; m.block = 0; run.stats.killed++; if (b.enlivenActive || b.turnFlags.enliven) rlGainBlock(5, true); } rlBLog('层主陨落，余众随之溃灭。'); }
    }
    if (b.enlivenActive || b.turnFlags.enliven) rlGainBlock(5, true);
    if (opts.source === 'attack' && rlHasRelic('rl_r2_ember')) { b.energy += 1; rlBLog('烬火纹章：击杀返还 1 点能量。'); }
  }
  if (!b.enemies.some(x => x.hp > 0)) b.won = true;
  return dmg;
}
function rlDamagePlayer(amount, sourceEnemy, opts) {
  const b = rlB(), run = S.rl.run, hero = rlHero(run.heroId); if (!b || !run || run.hp <= 0) return 0; opts = opts || {};
  let dmg = Math.max(0, Math.floor(Number(amount) || 0));
  if (hero.id === 'ainuoer' && !b.turnFlags.aFirstHit && dmg > 0) { b.turnFlags.aFirstHit = true; dmg = Math.max(0, dmg - 3); rlBLog('静墟：首次受到的伤害 -3。'); }
  if (rlHasRelic('rl_r2_pad')) dmg = Math.max(0, dmg - 1);
  if (b.turn === 1 && rlHasRelic('rl_r2_cloak')) dmg = Math.max(0, dmg - 2);
  if (rlHasRelic('rl_r2_pearl') && b.block > 8) dmg = Math.max(0, dmg - 2);
  if (b.vulnerable) { const before = dmg; dmg = Math.round(dmg * (1 + b.vulnerable * 0.05)); if (dmg > before) rlBLog('你的易伤（' + b.vulnerable + ' 层）使本次伤害 +' + (dmg - before) + '（+' + (b.vulnerable * 5) + '%）。'); }
  if (opts.raw) { run.hp = Math.max(0, run.hp - dmg); rlBLog('受到 ' + dmg + ' 点虚空伤害。'); }
  else {
    let wasBlocked = (b.block || 0) > 0;
    const absorbed = Math.min(b.block || 0, dmg); b.block = Math.max(0, (b.block || 0) - absorbed);
    const loss = dmg - absorbed; run.hp = Math.max(0, run.hp - loss);
    rlBLog('你受到 ' + dmg + ' 点伤害' + (absorbed ? '（护盾吸收 ' + absorbed + '）' : '') + '。');
    if (sourceEnemy) {
      if (hero.id === 'cangyan') { if (wasBlocked) b.rockShell = (b.rockShell || 0) + 1; rlGainBlock(2, true); rlBLog('固礁：获得 2 点护盾' + (wasBlocked ? '，并获得 1 层岩壳。' : '。')); }
      if ((b.rockShell || 0) > 0) { const n = b.rockShell * (rlHasRelic('rl_r_jiaoyan') ? 4 : 3); rlBLog('岩壳反伤 ' + n + '。'); rlDamageEnemy(sourceEnemy, n, { pierce: true, source: 'skill' }); }
    }
    if (dmg > 0) b.turnFlags.tookAttack = true;
    if (loss > 0) b.turnFlags.tookDamage = true;
  }
  if (run.hp <= 0 && rlHasRelic('rl_r2_jade') && !run.jadeUsed) { run.jadeUsed = true; run.hp = 1; b.block = 0; rlBLog('破局玉：生命归零时保留 1 点生命。'); }
  if (run.hp <= 0) { b.lost = true; b.ended = true; }
  return dmg;
}
function rlRewriteBattleDeck(b, run) {
  const seen = new Set(); const all = [];
  [...b.drawPile, ...b.hand, ...b.discardPile, ...b.exhaust].forEach(c => { if (c && !seen.has(c.uid)) { seen.add(c.uid); all.push(c); } });
  all.sort((a, c) => Number(String(a.uid).replace(/\D/g, '')) - Number(String(c.uid).replace(/\D/g, '')));
  run.deck = all;
}
// ------------------------------------------------------------------ card effects
function rlAttackValue(inst, base, firstAtk) {
  const b = rlB(), run = S.rl.run, hero = rlHero(run.heroId); let dmg = (Number(base) || 0) + (Number(inst.bonus) || 0);
  if (firstAtk && hero.id === 'machao') { dmg += 4; rlBLog('铁骑：本回合第一张攻击牌伤害 +4。'); }
  dmg += Number(b.turnFlags.attackBonus) || 0;
  if (rlHasRelic('rl_r2_dagger')) dmg += 1;
  if (inst.id === 'rl_sxz' && (b.counts.extraDraws || 0) > 0) { dmg += 4; rlBLog('时序斩：本回合已额外抽牌，伤害 +4。'); }
  if (inst.id === 'rl_nt') dmg += 2 * (b.rockShell || 0);
  if (inst.id === 'rl_rktj') dmg += rlTotalMarks();
  if (inst.id === 'rl_liehen') { const e = rlTargetEnemy(); if (e && e.vulnerable > 0) { dmg += 4; rlBLog('裂痕斩：目标带有易伤，伤害 +4。'); } }
  if (inst.polluted) { dmg = Math.floor(dmg / 2); inst.polluted = false; rlBLog('污染：这张牌造成的伤害减半。'); }
  return Math.max(0, dmg);
}
function rlZhudiAttackCharge(b) {
  if (!b || S.rl.run.heroId !== 'zhudi') return;
  b.zhudiAtk = (Number(b.zhudiAtk) || 0) + 1;
  const left = b.zhudiAtk % 5, ready = Math.floor(b.zhudiAtk / 5);
  if (left === 0) {
    rlBLog('调兵已解锁：' + ready + ' 次可用，无需能量。');
    toast('调兵已解锁 · 无需能量', 'success');
  } else rlBLog('调兵充能 ' + left + ' / 5。');
}
function rlAttack(inst, base, firstAtk, damageMeta) {
  const b = rlB(); const e = rlTargetEnemy(); if (!e) return;
  rlDamageEnemy(e, rlAttackValue(inst, base * 2, firstAtk), Object.assign({ source: 'attack' }, damageMeta || {}));
  rlZhudiAttackCharge(b);
}
function rlQueueDiscard(drawAfter) { const b = rlB(); if (!b.hand.length) { if (drawAfter) rlDraw(drawAfter, { extra: true }); return; } b.pending = { type: 'discard', draw: drawAfter || 0, action: 'discard' }; rlBLog('请选择要弃置的手牌。'); }
function rlDiscardHandInstance(inst) {
  const b = rlB(), run = S.rl.run; if (!b || !inst) return;
  const i = b.hand.findIndex(c => c.uid === inst.uid); if (i >= 0) b.hand.splice(i, 1); b.discardPile.push(inst);
  if (run.heroId === 'jiaoge') { const lim = rlHasRelic('rl_r_haiyin') ? 4 : 3; if ((b.counts.echo || 0) < lim) { b.counts.echo = (b.counts.echo || 0) + 1; rlDraw(1, { extra: true }); rlBLog('回响：弃牌后抽 1 张（' + b.counts.echo + '/' + lim + '）。'); } }
}
function rlCardEffect(inst, def, hero, isFirstAttack) {
  const b = rlB(), run = S.rl.run; if (!b || b.ended) return;
  switch (inst.id) {
    case 'rl_strike': rlAttack(inst, 6, isFirstAttack); break;
    case 'rl_strike_7': rlAttack(inst, 7, isFirstAttack); break;
    case 'rl_strike_mark': rlAttack(inst, 6, isFirstAttack); inst.marks = (inst.marks || 0) + 1; break;
    case 'rl_plain_strike': rlAttack(inst, 3, isFirstAttack); break;
    case 'rl_defend': rlGainBlock(5); break;
    case 'rl_defend_6': rlGainBlock(6); break;
    case 'rl_jn': rlAttack(inst, 9, isFirstAttack); break;
    case 'rl_cm': b.turnFlags.attackBonus = (b.turnFlags.attackBonus || 0) + 3; rlBLog('筹谋：本回合攻击牌伤害 +3。'); break;
    case 'rl_ct': rlAttack(inst, 8, isFirstAttack); break;
    case 'rl_cz': b.nextAttackFree = true; rlBLog('冲阵预备：下一张攻击牌费用为 0。'); break;
    case 'rl_bg': rlAttack(inst, 4, isFirstAttack); rlDraw(1, { extra: true }); break;
    case 'rl_js': b.nextSchemeDouble = (b.nextSchemeDouble || 0) + 1; rlBLog('借势：下一张计谋牌结算两次。'); break;
    case 'rl_mf': rlAttack(inst, 7, isFirstAttack); break;
    case 'rl_yh': b.enlivenActive = true; rlBLog('引魂：本关卡内，每击败一名敌人获得 5 点护盾。'); break;
    case 'rl_wq': rlAttack(inst, 9, isFirstAttack); if (Math.random() < 0.5) { rlGainTempEnergy(1); rlBLog('王权打击：能量回流，回复 1 点能量。'); } else rlBLog('王权打击：这次没有触发能量回流。'); break;
    case 'rl_js2': rlHealPlayer(8); break;
    case 'rl_zs': rlAttack(inst, 5, isFirstAttack); { const e = rlAliveEnemies()[0]; if (e) { e.skipNext = true; rlBLog('智识弹：弃掉 ' + e.name + ' 的一张行动牌。'); } } break;
    case 'rl_js3': b.vulnerable = 0; b.weak = 0; b.dot = 0; rlBLog('净祀：清除自身全部负面效果。'); break;
    case 'rl_ly': rlAttack(inst, 8, isFirstAttack); rlGainBlock(3); break;
    case 'rl_hl': rlDraw(1, { extra: true }); b.block = Math.max(0, (b.block || 0) - 2); rlBLog('回流：失去 2 点护盾。'); break;
    case 'rl_yk': rlGainBlock(4); rlLowerNextAttack(2); break;
    case 'rl_nt': rlAttack(inst, 9, isFirstAttack); break;
    case 'rl_hy': rlQueueDiscard(2); break;
    case 'rl_al': rlDraw(1, { extra: true }); { const e = rlAliveEnemies()[0]; if (e) { e.skipNext = true; rlBLog('暗流搅扰：搅乱 ' + e.name + ' 的一张行动牌。'); } } break;
    case 'rl_md': rlAttack(inst, 9, isFirstAttack); break;
    case 'rl_gn': b.nextAttackDiscount = (b.nextAttackDiscount || 0) + 1; rlBLog('供能校准：下一张攻击牌费用 -1。'); break;
    case 'rl_dc': rlAttack(inst, 8, isFirstAttack); rlGainSteam(1); break;
    case 'rl_yr': if ((b.steam || 0) >= 2) { b.steam -= 2; rlBLog('余热回收：消耗 2 点蒸汽。'); rlDraw(2, { extra: true }); } break;
    case 'rl_tj': rlAttack(inst, 8, isFirstAttack); break;
    case 'rl_zsb': b.turnFlags.nextAttackDiscount = (b.turnFlags.nextAttackDiscount || 0) + 1; rlBLog('战术部署：本回合下一张攻击牌费用 -1。'); break;
    case 'rl_sxz': rlAttack(inst, 7, isFirstAttack); break;
    case 'rl_kz': rlQueueDiscard(2); break;
    case 'rl_szl': rlGainBlock(5); rlLowerNextAttack(2); break;
    case 'rl_jxyj': rlAttack(inst, 10, isFirstAttack); break;
    case 'rl_rktj': rlAttack(inst, 8, isFirstAttack); break;
    case 'rl_ckjx': rlDraw(1, { extra: true }); inst.marks = (inst.marks || 0) + 2; rlBLog('残刻汲取：获得 2 层刻痕。'); break;
    case 'rl_liehen': rlAttack(inst, 8, isFirstAttack); break;
    case 'rl_xueya': rlAttack(inst, 5, isFirstAttack); rlHealPlayer(3); break;
    case 'rl_duanyue': rlAttack(inst, 9, isFirstAttack, { pierce: true }); break;
    case 'rl_hengjiang': {
      const targets = rlAliveEnemies();
      if (targets.length) {
        const amount = rlAttackValue(inst, 8, isFirstAttack);
        for (const e of targets) rlDamageEnemy(e, amount, { source: 'attack' });
        rlZhudiAttackCharge(b);
      }
      break;
    }
    case 'rl_liuxing': rlAttack(inst, 8, isFirstAttack); if (isFirstAttack) rlDraw(1, { extra: true }); break;
    case 'rl_tiebi': rlGainBlock(8); break;
    case 'rl_shouwang': rlGainBlock(10); b.nextTurnEnergyBonus = (b.nextTurnEnergyBonus || 0) + 1; rlBLog('守望：下回合额外获得 1 点临时能量。'); break;
    case 'rl_junxin': rlHealPlayer(4); break;
    case 'rl_poshi': { const e = rlTargetEnemy(); if (e) { e.vulnerable = (e.vulnerable || 0) + 3; rlBLog('破势：' + e.name + ' 获得 3 层易伤。'); } break; }
    case 'rl_lingxi': rlDraw(1, { extra: true }); if ((b.block || 0) <= 0) { rlDraw(1, { extra: true }); rlBLog('灵犀：当前没有护盾，再抽 1 张牌。'); } break;
    case 'rl_chongneng': b.nextTurnEnergyBonus = (b.nextTurnEnergyBonus || 0) + 2; rlBLog('聚能：下回合额外获得 2 点临时能量。'); break;
    case 'rl_xieli': rlLowerNextAttack(4); break;
    case 'rl_chongzheng': { const n = b.discardPile.length; b.drawPile.push(...b.discardPile); b.discardPile = []; rlShuffle(b.drawPile); rlBLog('重整旗鼓：将 ' + n + ' 张弃牌洗回抽牌堆。'); rlDraw(2, { extra: true }); break; }
    case 'rl_xingmai': rlGainTempEnergy(1); rlDraw(1, { extra: true }); break;
    case 'rl_dimai': rlGainTempEnergy(1); rlGainBlock(3); break;
    case 'rl_yinhuo': rlGainTempEnergy(1); if ((b.block || 0) <= 0) rlDraw(1, { extra: true }); break;
    case 'rl_jiehuo': rlGainTempEnergy(2); break;
    case 'rl_xingchao': rlGainTempEnergy(2); rlDraw(2, { extra: true }); break;
    default: rlBLog('未实现的卡牌：' + inst.id); break;
  }
  if (hero.id === 'ramesses' && (def.kind === 'resource' || def.kind === 'heal') && !b.turnFlags.shengyi) {
    b.turnFlags.shengyi = true; if (rlHasRelic('rl_r_shengyin')) rlGainBlock(2, true); rlGainBlock(2); rlDraw(1, { extra: true }); rlBLog('圣仪：资源/恢复牌触发，额外获得护盾并抽 1 张。');
  }
  if (hero.id === 'akmonte' && def.kind === 'attack' && String(def.typeLabel || '').includes('基础')) {
    const lim = rlHasRelic('rl_r_flies') ? 4 : 3;
    if ((b.counts.pipeline || 0) < lim) { b.counts.pipeline = (b.counts.pipeline || 0) + 1; rlDraw(1, { extra: true }); rlBLog('流水线：基础攻击后抽 1 张（' + b.counts.pipeline + '/' + lim + '）。'); }
  }
}
function rlPlayCard(uid) {
  const st = rlEnsure(), b = st.battle, run = st.run; if (!b || b.ended) return;
  if (b.turnPhase === 'enemy') return;
  if (b.observe) { toast('请先完成【观星】', 'error'); return; }
  const idx = b.hand.findIndex(c => c.uid === uid); if (idx < 0) return; const inst = b.hand[idx], def = RL_CARDS[inst.id], hero = rlHero(run.heroId); if (!def) return;
  if (inst.sealed) { toast('这张牌本回合被封印，不能打出。', 'error'); return; }
  if (inst.id === 'rl_yr' && (b.steam || 0) < 2) { toast('需要 2 点蒸汽才能使用余热回收。', 'error'); return; }
  const cost = rlCardCost(inst, b); if (cost > b.energy) { toast('能量不足，无法打出这张牌。', 'error'); return; }
  const isFirstAttack = def.kind === 'attack' && !b.turnFlags.firstAttackUsed;
  if (def.kind === 'attack') { if (b.nextAttackFree) b.nextAttackFree = false; b.nextAttackDiscount = 0; b.turnFlags.nextAttackDiscount = 0; b.turnFlags.firstAttackUsed = true; }
  b.nextAnyDiscount = 0;
  b.energy -= cost; b.hand.splice(idx, 1); b.counts.cardsPlayed = (b.counts.cardsPlayed || 0) + 1; run.stats.cardsPlayed = (run.stats.cardsPlayed || 0) + 1;
  const doubleScheme = def.kind === 'skill' && (b.nextSchemeDouble || 0) > 0; if (doubleScheme) b.nextSchemeDouble = 0;
  rlBLog('打出【' + def.name + '】' + (cost ? '（耗 ' + cost + ' 能量）' : '（0 费）') + (doubleScheme ? ' · 借势：结算两次' : ''));
  b.turnFlags.killedByAttack = false; b.turnFlags.killedAny = false;
  for (let t = 0, n = doubleScheme ? 2 : 1; t < n && !b.won && !b.lost; t++) rlCardEffect(inst, def, hero, isFirstAttack);
  if (rlHasRelic('rl_r2_pen') && def.kind === 'skill') { b.nextAnyDiscount = (b.nextAnyDiscount || 0) + 1; rlBLog('信使羽笔：下一张牌费用 -1。'); }
  if (rlHasRelic('rl_r2_echo') && b.counts.cardsPlayed % 3 === 0) rlDraw(1, { extra: true });
  if (isFirstAttack && b.turnFlags.killedByAttack && hero.id === 'machao' && rlHasRelic('rl_r_zhuifeng')) { b.energy += 1; rlBLog('追风银槊穗：首张攻击击杀，返还 1 点能量。'); }
  if (def.oncePerBattle) {
    const spent = [inst];
    for (const pile of ['hand', 'drawPile', 'discardPile']) {
      for (let i = b[pile].length - 1; i >= 0; i--) if (b[pile][i].id === inst.id) spent.push(b[pile].splice(i, 1)[0]);
    }
    const seen = new Set();
    for (const c of spent) { if (c && !seen.has(c.uid)) { seen.add(c.uid); b.exhaust.push(c); } }
    rlBLog('【' + def.name + '】本关卡余下的同名牌消散，不再出现。');
  } else b.discardPile.push(inst);
  rlAnormalCardFx(inst, def, hero, b);
  if (b.won) { rlResolveBattleVictory(); return; }
  if (b.lost) { rlResolveBattleDefeat(); return; }
  rlSave(); render();
}
// ------------------------------------------------------------------ turn flow and enemy intents
function rlClearSeals() { const b = rlB(); if (!b) return; [...b.hand, ...b.drawPile, ...b.discardPile, ...b.exhaust].forEach(c => { if (c) c.sealed = false; }); }
function rlStartPlayerTurn(first) {
  const st = rlEnsure(), b = st.battle, run = st.run; if (!b) return; if (!b.energyCap) b.energyCap = Number(run.energyCap) || 3;
  b.pending = null; b.observe = null; b.skillChoice = false; b.turnFlags = {}; b.counts = {}; b.turnPhase = 'player'; b.enemyTurn = null; b.lastHit = null;
  if (first) b.block = 0; else b.block = (b.carryBlock || 0) + (b.nextTurnBlock || 0);
  b.carryBlock = 0; b.nextTurnBlock = 0;
  const bonus = b.nextTurnEnergyBonus || 0; b.tempEnergy = bonus; b.nextTurnEnergyBonus = 0; b.energyMax = b.energyCap;
  b.energy = b.energyCap + bonus + ((first && rlHasRelic('rl_r2_belt')) ? 1 : 0);
  if (b.dot > 0) {
    const dot = b.dot; rlDamagePlayer(dot, null, { raw: true }); rlBLog('持续伤害：失去 ' + dot + ' 点生命。');
    if (b.lost) { rlResolveBattleDefeat(); return; }
    b.dot = Math.floor(dot / 2); rlBLog('持续伤害衰减：' + dot + ' → ' + b.dot + ' 层。');
  }
  rlDraw(5 + ((first && rlHasRelic('rl_r2_scroll')) ? 1 : 0), { initial: true });
  if (first) rlEnsureInnateOpening(b);
  if (run.heroId === 'wolong') rlBeginObserve();
  rlBLog('—— 第 ' + b.turn + ' 回合 · 你的回合（能量 ' + b.energy + '）——');
  rlSave();
}
function rlEnsureInnateOpening(b) {
  if (!b || !Array.isArray(b.hand)) return;
  if (b.hand.some(c => RL_CARDS[c.id] && RL_CARDS[c.id].innate)) return;
  for (let i = 0; i < b.drawPile.length; i++) {
    const d = RL_CARDS[b.drawPile[i].id]; if (!d || !d.innate) continue;
    const c = b.drawPile.splice(i, 1)[0]; b.hand.push(c); rlBLog('【' + d.name + '】固有：第一回合强制出现在手中。'); break;
  }
}
function rlBeginObserve() {
  const b = rlB(); if (!b) return; const count = rlHasRelic('rl_r_xingtu') ? 3 : 2; const cards = [];
  for (let i = 0; i < count; i++) { const c = rlTopDraw(); if (c) cards.push(c); }
  if (cards.length) { b.observe = { cards }; rlBLog('观星：观看牌库顶 ' + cards.length + ' 张。'); }
}
function rlObservePick(uid) {
  const st = rlEnsure(), b = st.battle; if (!b || !b.observe) return; const i = b.observe.cards.findIndex(c => c.uid === uid); if (i < 0) return;
  const chosen = b.observe.cards.splice(i, 1)[0]; b.hand.push(chosen); if (b.observe.cards.length) b.drawPile.unshift(...b.observe.cards);
  b.counts.extraDraws = (b.counts.extraDraws || 0) + 1; rlBLog('观星：选择【' + RL_CARDS[chosen.id].name + '】，其余放回牌库底。'); b.observe = null; rlSave(); render();
}
function rlPaySkill(hero) { const b = rlB(); b.energy -= hero.skill.cost || 0; b.turnFlags.skillUsed = true; }
function rlUseSkill() {
  const st = rlEnsure(), b = st.battle, run = st.run, hero = rlHero(run.heroId); if (!b || b.ended) return;
  if (b.observe) { toast('请先完成【观星】', 'error'); return; }
  if (b.pending || b.turnPhase === 'enemy') return;
  if (hero.id === 'zhudi') {
    const charge = Number(b.zhudiAtk) || 0;
    if (charge < 5) { toast('还需攻击敌人 ' + (5 - charge) + ' 次才能解锁调兵。', 'info'); return; }
    if (!b.hand.length) { toast('没有手牌可以弃置。', 'error'); return; }
    b.pending = { type: 'skill-discard' }; rlSave(); render(); return;
  }
  if (hero.skill.type === '主动') {
    if (b.turnFlags.skillUsed) { toast('该技能本回合已经使用过。', 'error'); return; }
    if (b.energy < (hero.skill.cost ?? 1)) { toast('能量不足，无法使用技能。', 'error'); return; }
    if (hero.id === 'anubis') { b.skillChoice = true; }
    else if (hero.id === 'stephenson') { if (!b.hand.some(c => RL_CARDS[c.id].kind === 'attack')) { toast('手牌中没有攻击牌。', 'error'); return; } b.pending = { type: 'forge-card' }; }
    else if (hero.id === 'linuo') { if (!b.hand.some(c => (c.marks || 0) > 0)) { toast('手牌中没有带刻痕的牌。', 'error'); return; } b.pending = { type: 'convert-marks' }; }
  } else if (hero.id === 'kelvren') {
    if (b.turnFlags.backtraceUsed) { toast('回溯一瞥每回合只能使用一次。', 'error'); return; }
    if (!b.hand.length) { toast('没有手牌可以洗回牌库。', 'error'); return; }
    b.pending = { type: 'backtrace' };
  } else { toast('被动技能会在满足条件时自动触发。', 'info'); return; }
  rlSave(); render();
}
function rlPendingCancel() { const b = rlB(); if (!b) return; b.pending = null; b.skillChoice = false; rlSave(); render(); }
function rlPendingCard(uid) {
  const st = rlEnsure(), b = st.battle, run = st.run, hero = rlHero(run.heroId), p = b && b.pending; if (!b || !p) return;
  const i = b.hand.findIndex(c => c.uid === uid); if (i < 0) return; const inst = b.hand[i], def = RL_CARDS[inst.id];
  if (p.type === 'discard') {
    rlDiscardHandInstance(inst); const drawN = p.draw || 0; b.pending = null; if (drawN) rlDraw(drawN, { extra: true }); rlBLog('弃置【' + def.name + '】' + (drawN ? '，抽 ' + drawN + ' 张牌。' : '。'));
  } else if (p.type === 'skill-discard') {
    if (hero.id === 'zhudi') {
      if ((Number(b.zhudiAtk) || 0) < 5) { toast('调兵尚未解锁。', 'error'); b.pending = null; rlSave(); render(); return; }
      b.zhudiAtk -= 5;
    } else {
      if (b.energy < (hero.skill.cost ?? 1)) { toast('能量不足。', 'error'); return; }
      rlPaySkill(hero);
    }
    rlDiscardHandInstance(inst); rlDraw(2 + (rlHasRelic('rl_r_jingnan') ? 1 : 0), { extra: true }); rlBLog('调兵：弃置【' + def.name + '】，抽 ' + (2 + (rlHasRelic('rl_r_jingnan') ? 1 : 0)) + ' 张牌。'); b.pending = null;
  } else if (p.type === 'forge-card') {
    if (def.kind !== 'attack') { toast('请选择一张攻击牌。', 'error'); return; }
    if (b.energy < (hero.skill.cost || 1)) { toast('能量不足。', 'error'); return; }
    const cap = rlHasRelic('rl_r_duangang') ? 12 : 8; const before = inst.bonus || 0; inst.bonus = Math.min(cap, before + 2); rlPaySkill(hero); rlBLog('熔锻：' + def.name + ' 伤害 +' + (inst.bonus - before) + '（+' + inst.bonus + '/' + cap + '）。'); b.pending = null;
  } else if (p.type === 'convert-marks') {
    if (!(inst.marks || 0)) { toast('请选择带刻痕的牌。', 'error'); return; }
    if (b.energy < (hero.skill.cost || 1)) { toast('能量不足。', 'error'); return; }
    const cap = rlHasRelic('rl_r_zhehen') ? 18 : 12; const gain = Math.max(0, Math.min(inst.marks || 0, cap - (b.block || 0)));
    rlPaySkill(hero); b.block = Math.min(cap, (b.block || 0) + (inst.marks || 0)); rlBLog('归润：清除 ' + inst.marks + ' 层刻痕，转化为护盾（上限 ' + cap + '）。'); inst.marks = 0; b.pending = null;
  } else if (p.type === 'backtrace') {
    b.hand.splice(i, 1); b.drawPile.unshift(inst); rlDraw(1 + (rlHasRelic('rl_r_shike') ? 1 : 0), { extra: true }); b.turnFlags.backtraceUsed = true; rlBLog('回溯一瞥：将【' + def.name + '】洗回牌库底，然后抽牌。'); b.pending = null;
  } else return;
  if (b.won) { rlResolveBattleVictory(); return; } if (b.lost) { rlResolveBattleDefeat(); return; }
  rlSave(); render();
}
function rlSkillChoiceChoose(sign) {
  const st = rlEnsure(), b = st.battle, run = st.run, hero = rlHero(run.heroId); if (!b || !b.skillChoice) return;
  if (b.energy < (hero.skill.cost || 1)) { toast('能量不足。', 'error'); return; }
  b.skillChoice = false; b.pending = { type: 'scale-target', value: sign * (rlHasRelic('rl_r_yushi') ? 6 : 4) }; rlSave(); render();
}
function rlChooseEnemyTarget(uid) {
  const st = rlEnsure(), b = st.battle; if (!b) return; const e = b.enemies.find(x => x.uid === uid && x.hp > 0); if (!e) return;
  if (rlAim && rlAim.clickArmed) { const aimedCard = rlAim.uid; rlPlayCardAt(aimedCard, uid); return; }
  if (b.turnPhase === 'enemy') { b.unitInfo = { side: 'enemy', uid }; rlSave(); render(); return; }
  if (b.pending && b.pending.type === 'scale-target') {
    const run = st.run, hero = rlHero(run.heroId); const v = b.pending.value;
    if (b.energy < (hero.skill.cost || 1)) { toast('能量不足。', 'error'); return; }
    rlPaySkill(hero); e.nextDamageMod = (e.nextDamageMod || 0) + v; b.pending = null; rlBLog('秤衡：' + e.name + ' 下一次受到的伤害 ' + (v > 0 ? '+' : '') + v + '。'); rlSave(); render(); return;
  }
  b.targetUid = uid; b.unitInfo = { side: 'enemy', uid }; rlSave(); render();
}
// ------------------------------------------------------------------ attack aiming: drag to an enemy or click a card to arm the arrow
function rlAimCardFor(uid) { const cards=document.querySelectorAll('.rl-handcard[data-rl="play"]'); for(const c of cards) if(c.dataset.uid===String(uid)) return c; return null; }
function rlAimEnemyAt(x,y) {
  const st=S.rl, b=st&&st.battle; if(!b) return null;
  const hit=document.elementFromPoint(x,y); const node=hit&&hit.closest?hit.closest('.rl-enemy'):null;
  if(!node||!node.dataset.uid||node.classList.contains('is-dead')) return null;
  return b.enemies.some(e=>e.uid===node.dataset.uid&&e.hp>0) ? node : null;
}
function rlAimLayer() {
  let svg=document.getElementById('rl-aim-layer'); if(svg) return svg;
  svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.id='rl-aim-layer'; svg.setAttribute('class','rl-aim-layer'); svg.setAttribute('aria-hidden','true');
  svg.innerHTML='<path class="rl-aim-shadow"></path><path class="rl-aim-line"></path><path class="rl-aim-glint"></path><polygon class="rl-aim-head"></polygon><circle class="rl-aim-origin" r="5"></circle>';
  document.body.appendChild(svg); return svg;
}
function rlAimClearTargets() { document.querySelectorAll('.rl-enemy.is-aim-target').forEach(n=>n.classList.remove('is-aim-target')); }
function rlAimPaint(tipX,tipY,detect) {
  if(!rlAim) return;
  const card=rlAim.card&&rlAim.card.isConnected?rlAim.card:rlAimCardFor(rlAim.uid); if(!card){rlEndAim();return;}
  rlAim.card=card;
  const enemy=detect?rlAimEnemyAt(tipX,tipY):null; rlAimClearTargets();
  let tx=tipX, ty=tipY;
  if(enemy){ enemy.classList.add('is-aim-target'); const rr=(enemy.querySelector('.rl-enemy-sprite')||enemy).getBoundingClientRect(); tx=rr.left+rr.width/2; ty=rr.top+rr.height/2; }
  const cr=card.getBoundingClientRect(), sx=cr.left+cr.width/2, sy=Math.max(8,cr.top+10);
  const dx=tx-sx, dy=ty-sy, dist=Math.hypot(dx,dy)||1;
  let nx=dy/dist, ny=-dx/dist; if(ny>0){nx=-nx;ny=-ny;}
  const bow=Math.max(56,Math.min(165,dist*0.29,Math.max(40,sy-26)));
  const cx=(sx+tx)/2+nx*bow*2, cy=(sy+ty)/2+ny*bow*2;
  const d=`M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`;
  const W=window.innerWidth||document.documentElement.clientWidth, H=window.innerHeight||document.documentElement.clientHeight;
  const svg=rlAimLayer(); svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.querySelector('.rl-aim-shadow').setAttribute('d',d); svg.querySelector('.rl-aim-line').setAttribute('d',d); svg.querySelector('.rl-aim-glint').setAttribute('d',d);
  const ux=tx-cx, uy=ty-cy, ul=Math.hypot(ux,uy)||1, L=Math.max(15,Math.min(22,ul*0.15));
  const bx=tx-ux/ul*L, by=ty-uy/ul*L, px=-uy/ul*L*0.56, py=ux/ul*L*0.56;
  svg.querySelector('.rl-aim-head').setAttribute('points',`${tx.toFixed(1)},${ty.toFixed(1)} ${(bx+px).toFixed(1)},${(by+py).toFixed(1)} ${(bx-px).toFixed(1)},${(by-py).toFixed(1)}`);
  const origin=svg.querySelector('.rl-aim-origin'); origin.setAttribute('cx',sx); origin.setAttribute('cy',sy);
  svg.classList.add('is-visible'); svg.classList.toggle('is-targeted',!!enemy);
}
function rlAimDefaultTip() {
  if(!rlAim||!rlAim.card) return;
  const r=rlAim.card.getBoundingClientRect(), W=window.innerWidth||document.documentElement.clientWidth, H=window.innerHeight||document.documentElement.clientHeight||900;
  const tx=Math.max(32,Math.min(W-32,W*0.5));
  const ty=Math.max(96,Math.min(r.top-90,H*0.27));
  rlAim.lastX=tx; rlAim.lastY=ty; rlAim.synthetic=true; rlAimPaint(tx,ty,false);
}
function rlArmAttack(uid,card,ev) {
  rlInspectCancelNow();
  const st=rlEnsure(), b=st.battle; if(!b||st.screen!=='battle'||b.turnPhase==='enemy'||b.ended) return false;
  if(b.pending||b.observe||b.skillChoice) return false;
  const inst=b.hand.find(c=>c.uid===uid), def=inst&&RL_CARDS[inst.id]; if(!inst||!def||def.kind!=='attack'||!rlCanPlay(inst,b)) return false;
  card=card||rlAimCardFor(uid); if(!card) return false;
  rlEndAim();
  rlAim={uid,card,gesture:!!ev,clickArmed:!ev,pointerId:ev?ev.pointerId:null,startX:ev?ev.clientX:0,startY:ev?ev.clientY:0,lastX:0,lastY:0,moved:false,synthetic:true};
  card.classList.add('is-aiming'); card.setAttribute('aria-pressed','true'); document.body.classList.add('rl-aiming');
  rlAimDefaultTip(); return true;
}
function rlPlayOrAim(uid) {
  const b=rlB(); if(!b) return; const inst=b.hand.find(c=>c.uid===uid), def=inst&&RL_CARDS[inst.id];
  if(def&&def.kind==='attack'&&rlCanPlay(inst,b)&&!b.pending&&!b.observe&&b.turnPhase!=='enemy'){ rlArmAttack(uid,null,null); return; }
  rlPlayCard(uid);
}
function rlPlayCardAt(uid,targetUid) {
  const b=rlB(); if(!b||b.turnPhase==='enemy'||b.ended) return;
  const e=b.enemies.find(x=>x.uid===targetUid&&x.hp>0), inst=b.hand.find(c=>c.uid===uid); if(!e||!inst) return;
  b.targetUid=targetUid; rlEndAim(); rlPlayCard(uid);
}
function rlEndAim() {
  const a=rlAim; rlAim=null;
  if(a&&a.card){ try{ a.card.classList.remove('is-aiming'); a.card.removeAttribute('aria-pressed'); }catch(e){} }
  document.body.classList.remove('rl-aiming'); rlAimClearTargets();
  const svg=document.getElementById('rl-aim-layer'); if(svg) svg.classList.remove('is-visible','is-targeted');
}
function rlAimQuietClick() { rlAimSuppressClick=true; if(rlAimSuppressTimer) clearTimeout(rlAimSuppressTimer); rlAimSuppressTimer=setTimeout(()=>{rlAimSuppressClick=false;rlAimSuppressTimer=0;},0); }
function rlAimClickCapture(e) {
  if(!rlAimSuppressClick) return; rlAimSuppressClick=false;
  if(rlAimSuppressTimer){clearTimeout(rlAimSuppressTimer);rlAimSuppressTimer=0;}
  e.preventDefault(); e.stopImmediatePropagation();
}
function rlAimPointerDown(e) {
  if(typeof S==='undefined') return; const stoS=S.rl; if(S.view!=='rl'||!stoS||stoS.screen!=='battle'||!stoS.battle) return;
  if(e.button===2){ if(rlAim){rlEndAim();e.preventDefault();} return; }
  const card=e.target&&e.target.closest?e.target.closest('.rl-handcard[data-rl="play"]'):null;
  if(card){
    if(e.pointerType==='mouse'&&e.button!==0) return;
    if(rlArmAttack(card.dataset.uid,card,e)) e.preventDefault(); else rlEndAim();
    return;
  }
  if(rlAim){ if(e.target&&e.target.closest&&e.target.closest('.rl-enemy:not(.is-dead)')) return; rlEndAim(); }
}
function rlAimPointerMove(e) {
  if(!rlAim) return;
  if(rlAim.gesture){
    if(e.pointerId!==rlAim.pointerId) return;
    const dist=Math.hypot(e.clientX-rlAim.startX,e.clientY-rlAim.startY); if(!rlAim.moved&&dist<=8) return; rlAim.moved=true;
  } else if(!rlAim.clickArmed) return;
  rlAim.lastX=e.clientX; rlAim.lastY=e.clientY; rlAim.synthetic=false; rlAimPaint(e.clientX,e.clientY,true);
}
function rlAimPointerUp(e) {
  if(!rlAim||!rlAim.gesture||e.pointerId!==rlAim.pointerId) return;
  const uid=rlAim.uid; rlAim.gesture=false; rlAim.pointerId=null;
  const enemy=rlAimEnemyAt(e.clientX,e.clientY), dragged=rlAim.moved; rlAim.lastX=e.clientX; rlAim.lastY=e.clientY;
  if(enemy||dragged){ rlAimQuietClick(); if(enemy){ const target=enemy.dataset.uid; rlEndAim(); rlPlayCardAt(uid,target); } else rlEndAim(); return; }
  rlAim.clickArmed=true; rlAim.moved=false; rlAimQuietClick(); rlAimDefaultTip();
}
function rlAimPointerCancel() { if(rlAim) rlEndAim(); }
function rlAimKeydown(e) { if(rlAim&&e.key==='Escape'){ rlEndAim(); e.preventDefault(); e.stopPropagation(); } }
function rlAimOnViewport() { if(!rlAim) return; if(rlAim.synthetic) rlAimDefaultTip(); else rlAimPaint(rlAim.lastX,rlAim.lastY,true); }
// ------------------------------------------------------------------ long-hover card inspection: slowly enlarge + detail panel on the left
function rlCardKindLabel(kind) { return ({attack:'攻击牌',defend:'防御牌',skill:'计谋牌',resource:'资源牌'}[kind]||'卡牌'); }
function rlCardDetailHtml(inst) {
  const st=S.rl, b=st&&st.battle, run=st&&st.run; if(!b||!run) return '';
  const hero=rlHero(run.heroId), d=rlCardInstDisplay(inst,hero); if(!d) return '';
  const cost=rlCardCost(inst,b), kind=rlCardKindLabel(d.kind);
  const state=inst.sealed?'本回合被封印':b.turnPhase==='enemy'?'敌方行动中':b.pending?'按上方提示选择手牌':rlCanPlay(inst,b)?'当前可打出':cost>b.energy?'能量不足 · 还差 '+(cost-b.energy)+' 点':'当前无法打出';
  const tags=[kind]; if(inst.bonus) tags.push('已锻造 · 伤害 +'+inst.bonus); if(inst.marks) tags.push('刻痕 '+inst.marks+' 层'); tags.push(state);
  const hint=b.pending?'点击这张手牌来确认选择。':d.kind==='attack'?'拖动或点击此牌，再选择敌人释放。':'点击这张牌立即生效。';
  return `<div class="rl-card-detail-top"><span class="rl-card-detail-kicker">CARD FILE · ${esc(d.typeLabel||kind)}</span><span class="rl-card-detail-cost"><small>费用</small><b>${cost}</b></span></div><h4>${esc(d.name)}</h4><p>${esc(d.desc)}</p><div class="rl-card-detail-tags">${tags.map(t=>`<i>${esc(t)}</i>`).join('')}</div><div class="rl-card-detail-energy"><span>当前能量</span><b>${b.energy} / ${b.energyMax}</b></div><small>${esc(hint)}</small>`;
}
function rlInspectCancelNow() {
  if(rlInspectHoverTimer){clearTimeout(rlInspectHoverTimer);rlInspectHoverTimer=0;}
  rlInspectCard=null; rlInspect=null;
  document.querySelectorAll('.rl-hand-inspect-layer').forEach(n=>n.remove());
}
function rlInspectCloseSlow() {
  const cur=rlInspect; if(!cur) return; rlInspect=null; cur.layer.classList.remove('is-open');
  setTimeout(()=>{ try{cur.layer.remove();}catch(e){} }, 560);
}
function rlInspectOpen(card) {
  if(!card||!card.isConnected) return;
  const st=S.rl, b=st&&st.battle; if(S.view!=='rl'||!b||st.screen!=='battle'||b.turnPhase==='enemy'||rlAim) return;
  const inst=b.hand.find(c=>c.uid===card.dataset.uid); if(!inst) return;
  const rect=card.getBoundingClientRect(); if(rect.width<=0) return;
  const layer=document.createElement('div'); layer.className='rl-hand-inspect-layer';
  const big=document.createElement('div'); big.className='rl-hand-inspect-card';
  big.style.left=rect.left+'px'; big.style.top=rect.top+'px'; big.style.width=rect.width+'px'; big.style.height=rect.height+'px';
  const clone=card.cloneNode(true); clone.classList.add('rl-inspect-copy'); clone.removeAttribute('data-act'); clone.removeAttribute('data-rl'); clone.removeAttribute('data-uid'); clone.removeAttribute('role'); clone.removeAttribute('tabindex'); clone.removeAttribute('aria-label'); clone.setAttribute('aria-hidden','true'); clone.setAttribute('inert',''); clone.style.width='100%'; clone.style.height='100%';
  big.appendChild(clone);
  const detail=document.createElement('div'); detail.className='rl-card-detail'; detail.setAttribute('role','note'); detail.innerHTML=rlCardDetailHtml(inst);
  layer.appendChild(big); layer.appendChild(detail); document.body.appendChild(layer);
  const W=window.innerWidth||document.documentElement.clientWidth, H=window.innerHeight||document.documentElement.clientHeight;
  const scale=1.24, finalWidth=rect.width*scale, finalLeft=rect.left+rect.width/2-finalWidth/2, finalTop=rect.bottom-rect.height*scale, centerX=rect.left+rect.width/2;
  const gap=18, avail=finalLeft-gap-12, maxW=326, minW=250; let dw, leftSide=avail>=minW;
  if(leftSide) dw=Math.min(maxW,avail); else dw=Math.min(maxW,Math.max(minW,W-24));
  detail.style.width=Math.round(dw)+'px'; const dh=detail.offsetHeight;
  if(leftSide){ detail.style.left=Math.round(finalLeft-dw-gap)+'px'; detail.style.top=Math.round(Math.max(112,Math.min(finalTop+(rect.height*scale-dh)/2,H-dh-14)))+'px'; layer.classList.add('is-detail-left'); }
  else { const left=Math.max(12,Math.min(W-dw-12,centerX-dw/2)); detail.style.left=Math.round(left)+'px'; detail.style.top=Math.round(Math.max(86,finalTop-dh-14))+'px'; layer.classList.add('is-detail-above'); }
  rlInspect={card,uid:inst.uid,layer,big,detail};
  void layer.offsetWidth;
  requestAnimationFrame(()=>{ if(rlInspect&&rlInspect.layer===layer) layer.classList.add('is-open'); });
}
function rlInspectPointerOver(e) {
  if(typeof S==='undefined'||S.view!=='rl'||!S.rl||S.rl.screen!=='battle'||!S.rl.battle||rlAim) return;
  const card=e.target&&e.target.closest?e.target.closest('.rl-handcard'):null; if(!card) return;
  if(card===rlInspectCard) return;
  rlInspectCard=card; if(rlInspectHoverTimer) clearTimeout(rlInspectHoverTimer);
  if(rlInspect) rlInspectCloseSlow();
  rlInspectHoverTimer=setTimeout(()=>{ rlInspectHoverTimer=0; if(rlInspectCard===card&&card.isConnected&&!rlAim) rlInspectOpen(card); }, 650);
}
function rlInspectPointerOut(e) {
  if(!rlInspectCard) return;
  const from=e.target&&e.target.closest?e.target.closest('.rl-handcard'):null; if(from!==rlInspectCard) return;
  if(e.relatedTarget&&rlInspectCard.contains(e.relatedTarget)) return;
  rlInspectCard=null; if(rlInspectHoverTimer){clearTimeout(rlInspectHoverTimer);rlInspectHoverTimer=0;}
  if(rlInspect) rlInspectCloseSlow();
}
// ------------------------------------------------------------------ Anormal VFX Pix battle overlays
function rlAnormalHeroEl() { return document.querySelector('.rl-player-battle .rl-pixel-hero-slot') || document.querySelector('.rl-player-figure'); }
function rlAnormalSize(n) { return window.innerWidth <= 520 ? Math.round(n * 0.62) : n; }
function rlAnormalEnemyEl(uid) {
  for (const el of document.querySelectorAll('.rl-enemy')) if (el.dataset.uid === uid) return el.querySelector('.rl-pixel-enemy-slot') || el.querySelector('.rl-enemy-sprite') || el;
  return null;
}
function rlAnormalCardFx(inst, def, hero, b) {
  const api = window.RL_ANORMAL_VFX; if (!api || !api.playAt) return;
  api.clear();
  const heroEl = rlAnormalHeroEl();
  if (def.kind === 'attack') {
    const target = rlAnormalEnemyEl(b.targetUid); if (!target) return;
    const special = { rl_zs:'projectile_arcane_bolt', rl_mf:'aoe_gravity', rl_wq:'projectile_laser_beam', rl_jxyj:'projectile_laser_beam', rl_md:'impact_thunder_spark' }[inst.id];
    const lead = special || (def.cost >= 2 ? 'attack_flame_slash' : 'attack_crescent');
    api.playAt(lead, target, { size: rlAnormalSize(special === 'aoe_gravity' ? 286 : (special === 'projectile_laser_beam' ? 286 : 252)) });
    if (special !== 'impact_thunder_spark' && special !== 'aoe_gravity') api.playAt('impact_hit_burst', target, { size: rlAnormalSize(222), delayMs: 170 });
    return;
  }
  if (!heroEl) return;
  if (def.kind === 'defend') api.playAt('status_holy_shield', heroEl, { size: rlAnormalSize(208) });
  else if (def.kind === 'skill' || def.kind === 'resource') api.playAt('cast_gather', heroEl, { size: rlAnormalSize(228) });
}
function rlAnormalEnemyFx(e, b) {
  const api = window.RL_ANORMAL_VFX; if (!api || !api.playAt) return;
  api.clear();
  const hit = b && b.lastHit; if (!hit) return;
  if (hit.damage > 0) {
    const heroEl = rlAnormalHeroEl(); if (!heroEl) return;
    const fx = e.tier === 'boss' ? 'aoe_gravity' : ((e.tier === 'elite' || hit.damage >= 10) ? 'impact_thunder_spark' : 'impact_hit_burst');
    api.playAt(fx, heroEl, { size: rlAnormalSize(e.tier === 'boss' ? 286 : (hit.damage >= 10 ? 252 : 226)) });
  } else {
    const enemyEl = rlAnormalEnemyEl(e.uid); if (enemyEl) api.playAt('cast_gather', enemyEl, { size: rlAnormalSize(190) });
  }
}

// ------------------------------------------------------------------ click-a-unit detailed stats and positive / negative statuses
function rlSigned(n) { n=Number(n)||0; return n>0 ? '+'+n : String(n); }
function rlUnitStatusCard(s, tone) {
  return `<div class="rl-unit-status ${tone==='good'?'is-good':'is-bad'}"><span class="rl-unit-status-sign" aria-hidden="true">${tone==='good'?'+':'−'}</span><div><b>${esc(s.label)}${s.value ? ` <em>${esc(String(s.value))}</em>` : ''}</b><p>${esc(s.desc)}</p></div></div>`;
}
function rlUnitStatusGroup(title, items, tone) {
  return `<section class="rl-unit-status-group ${tone==='good'?'is-good':'is-bad'}"><h5>${esc(title)} <small>${items.length}</small></h5>${items.length ? items.map(s=>rlUnitStatusCard(s,tone)).join('') : '<div class="rl-unit-status-empty">无</div>'}</section>`;
}
function rlUnitInfoHtml(st, b) {
  const ui=b.unitInfo; if(!ui) return '';
  let self=false, enemy=null, name='', subtitle='', kicker='', stats=[], good=[], bad=[], extra='';
  if(ui.side==='enemy') {
    enemy=b.enemies.find(x=>x.uid===ui.uid); if(!enemy) return '';
    const tierName={battle:'普通敌人',elite:'精英敌人',boss:'层主',minion:'召唤物'}[enemy.tier]||'敌人';
    name=enemy.name; subtitle=enemy.note||'无特殊'; kicker='敌方档案 · '+tierName+' · 第 '+(Number(st.run.floor)||0)+1+' 层';
    const intent=enemy.intents[enemy.intentIdx % enemy.intents.length] || '未知意图';
    const nextIntent=enemy.intents[(enemy.intentIdx+1) % enemy.intents.length] || '—';
    const pa=rlParseIntent(intent); const expected=pa.dmg>0 ? Math.max(0,pa.dmg+(Number(enemy.strength)||0)-(Number(enemy.nextAttackMinus)||0)) : 0;
    stats.push(['生命',enemy.hp+' / '+enemy.maxHp],['护盾',enemy.block||0],['力量',rlSigned(enemy.strength||0)],['易伤',(enemy.vulnerable||0)+' 层'],['下次受伤修正',rlSigned(enemy.nextDamageMod||0)],['下次攻击削减',enemy.nextAttackMinus||0]);
    extra=`<div class="rl-unit-intent-box"><div><span>当前意图</span><b>${esc(intent)}</b></div><small>${pa.dmg>0?`预计伤害 ${expected}（未计你的易伤和护盾）${pa.breakBlock?' · 先破盾':''}${pa.raw?' · 无视护盾':''}`:'当前为非伤害行动'}</small><div class="rl-unit-intent-next"><span>后续意图</span><b>${esc(nextIntent)}</b></div></div>`;
    if(enemy.block>0) bad.push({label:'护盾',value:enemy.block+' 点',desc:'优先吸收你接下来对它造成的伤害。'});
    if(enemy.strength>0) bad.push({label:'力量',value:'+'+enemy.strength,desc:'它每次攻击造成的伤害增加 '+enemy.strength+' 点。'});
    if(enemy.vulnerable>0) good.push({label:'易伤',value:'+'+enemy.vulnerable+' 层',desc:'每层使它受到的伤害 +5%（当前 +'+(enemy.vulnerable*5)+'%）。'});
    if(enemy.skipNext) good.push({label:'行动被打乱',value:'1 次',desc:'它下一次行动将被跳过。'});
    const mod=Number(enemy.nextDamageMod)||0;
    if(mod>0) good.push({label:'下次受伤修正',value:'+'+mod,desc:'秤衡标记：它下一次受到的伤害增加 '+mod+' 点。'});
    else if(mod<0) bad.push({label:'下次受伤修正',value:mod,desc:'秤衡标记：它下一次受到的伤害减少 '+(-mod)+' 点。'});
    if(enemy.nextAttackMinus>0) good.push({label:'下次攻击削弱',value:'−'+enemy.nextAttackMinus,desc:'它下一次攻击造成的伤害减少 '+enemy.nextAttackMinus+' 点。'});
    if(enemy.hp<=0) good.push({label:'已击败',value:'0 生命',desc:'该敌人已经无法行动。'});
  } else {
    self=true; const run=st.run, hero=rlHero(run.heroId), civ=rlHeroCiv(hero), tf=b.turnFlags||{};
    name=hero.name; subtitle=''; kicker='己方档案 · 第 '+(Number(run.floor)||0)+1+' 层 · 第 '+b.turn+' 回合';
    stats.push(['生命',run.hp+' / '+run.maxHp],['护盾',b.block||0],['能量',b.energy+' / '+b.energyMax],['能量上限',b.energyCap||3],['临时能量',b.tempEnergy||0],['蒸汽',b.steam||0],['岩壳',b.rockShell||0],['本回合出牌',b.counts.cardsPlayed||0],['手牌',b.hand.length],['牌库',b.drawPile.length],['弃牌',b.discardPile.length],['金币',run.gold||0]);
    const per=rlHasRelic('rl_r_jiaoyan')?4:3;
    if(b.block>0) good.push({label:'护盾',value:b.block+' 点',desc:'优先抵挡等量伤害；回合结束后的留存由潮涌或卡牌效果决定。'});
    if(b.steam>0) good.push({label:'蒸汽',value:b.steam+' 点',desc:'部分机关牌需要消耗蒸汽；瓦特可在回合结束把它转为下回合资源。'});
    if(b.rockShell>0) good.push({label:'岩壳',value:b.rockShell+' 层',desc:'每层在受到敌人攻击后反伤 '+per+' 点；怒涛反震还会按层数额外加伤。'});
    if(b.vulnerable>0) bad.push({label:'易伤',value:'+'+b.vulnerable+' 层',desc:'每层使你受到的伤害 +5%（当前 +'+(b.vulnerable*5)+'%）。'});
    if(b.dot>0) bad.push({label:'持续伤害',value:b.dot+' 点 / 回合',desc:'下回合开始时直接失去 '+b.dot+' 点生命（无视护盾），随后层数减半（向下取整）；敌人新增加的层数会在减半之后再叠加。'});
    if((Number(b.energyCap)||3)<3) bad.push({label:'能量上限下降',value:b.energyCap+' 点',desc:'每回合可获得的能量上限降为 '+b.energyCap+' 点。'});
    if(b.tempEnergy>0) good.push({label:'临时能量',value:'+'+b.tempEnergy,desc:'本回合额外可用；回合结束后消失。'});
    if(b.nextTurnEnergyBonus>0) good.push({label:'下回合临时能量',value:'+'+b.nextTurnEnergyBonus,desc:'下回合开始时获得额外能量。'});
    if(b.nextTurnBlock>0) good.push({label:'下回合护盾',value:'+'+b.nextTurnBlock,desc:'下回合开始时获得额外护盾。'});
    if(b.carryBlock>0) good.push({label:'保留护盾',value:b.carryBlock+' 点',desc:'潮涌保留的护盾，下回合开始时继承。'});
    if(b.nextAttackFree) good.push({label:'下一张攻击牌免费',value:'0 费',desc:'下一张打出的攻击牌不消耗能量。'});
    const disc=(Number(b.nextAttackDiscount)||0)+(Number(tf.nextAttackDiscount)||0);
    if(disc>0) good.push({label:'攻击牌费用降低',value:'−'+disc,desc:'下一张攻击牌少花 '+disc+' 点能量。'});
    if(b.nextAnyDiscount>0) good.push({label:'下一张牌费用降低',value:'−'+b.nextAnyDiscount,desc:'下一张打出的牌少花 '+b.nextAnyDiscount+' 点能量。'});
    if(b.nextSchemeDouble>0) good.push({label:'借势',value:'×2',desc:'下一张计谋牌会结算两次。'});
    if(tf.attackBonus>0) good.push({label:'本回合攻击增伤',value:'+'+tf.attackBonus,desc:'本回合打出的攻击牌伤害增加 '+tf.attackBonus+' 点。'});
    if(tf.enliven) good.push({label:'引魂',value:tf.enliven+' 层',desc:'本回合击杀敌人时获得 5 点护盾。'});
    if(tf.aFirstHit) bad.push({label:'静墟已触发',value:'−3 伤害',desc:'本回合首次受伤的减伤已经生效。'});
    const skill=hero.skill||{}, sk=skill.type==='主动' ? (skill.cost?'主动 · '+skill.cost+' 能量':'主动 · 无需能量') : skill.type||'被动';
    const zatk=Number(b.zhudiAtk)||0, zready=Math.floor(zatk/5), zleft=zatk%5;
    const zcharge=hero.id==='zhudi' ? ' · '+(zready ? '可调兵 ×'+zready+(zleft?' · 下次充能 '+zleft+' / 5':'') : '调兵充能 '+zleft+' / 5') : '';
    extra=`<div class="rl-unit-skill-box"><div><span>英雄技能 · ${esc(sk)}</span><b>${esc(skill.name||'')}</b></div><p>${esc(skill.desc||'')}</p><small>${b.turnPhase==='enemy'?'敌方行动中 · 请等待演出完成':'本回合已出牌 '+(b.counts.cardsPlayed||0)+' 张 · 手牌 '+b.hand.length+' 张'}${zcharge}</small></div>`;
  }
  const statHtml=stats.map(s=>`<div class="rl-unit-stat"><span>${esc(s[0])}</span><b>${esc(String(s[1]))}</b></div>`).join('');
  const groups=`<div class="rl-unit-status-groups">${rlUnitStatusGroup('有利状态',good,'good')}${rlUnitStatusGroup('不利状态',bad,'bad')}</div>`;
  return `<div class="rl-unit-cover" data-act="rl" data-rl="close-unit-info"><section class="rl-unit-info ${self?'is-self':'is-enemy'}" role="dialog" aria-modal="true" aria-label="${esc(name)}详细数值与状态" data-act="rl" data-rl="unit-info-panel"><header class="rl-unit-head"><div><div class="rl-unit-kicker">${esc(kicker)}</div><h3>${esc(name)}${subtitle ? ` <small>${esc(subtitle)}</small>` : ''}</h3></div><button type="button" class="rl-unit-close" data-act="rl" data-rl="close-unit-info" aria-label="关闭详细状态">× 关闭</button></header><div class="rl-unit-stat-grid">${statHtml}</div>${extra}<div class="rl-unit-status-head"><h4>正负状态</h4><span class="rl-unit-legend"><i class="is-good">+</i> 有利（己方视角） <i class="is-bad">−</i> 不利（己方视角）</span></div>${groups}<footer class="rl-unit-foot"><span>点击背景空白处或按 Esc 关闭</span><button type="button" data-act="rl" data-rl="close-unit-info">关闭</button></footer></section></div>`;
}

function rlParseIntent(txt) {
  const out = { dmg: 0, block: 0, strength: 0, skipStatus: '', raw: false };
  if (!txt) return out;
  out.raw = /无视护盾|无视.*护盾|本回合防御牌无效/.test(txt);
  if (/破盾|先破护盾/.test(txt)) out.breakBlock = true;
  const dm = /(\d+)\s*点?[^。；，]{0,10}?伤害/.exec(String(txt).replace(/\s+/g, ' '));
  if (dm) out.dmg = Number(dm[1]) || 0;
  if (/获得/.test(txt)) { const bm = /获得\s*(\d+)\s*点?护盾/.exec(txt); if (bm) out.block = Number(bm[1]) || 0; }
  if (/蓄力|准备|聚灵|聚焦|凝聚|蓄咒|积蓄|御风提速|校准星轨|展开/.test(txt)) {
    const sm = /[+＋]\s*(\d+)/.exec(txt); if (sm) out.strength = Number(sm[1]) || 0; else if (/力量/.test(txt)) out.strength = 1;
  }
  const sm2 = /([+＋]\s*\d+)\s*(?:点)?力量/.exec(txt); if (sm2) out.strength = Math.max(out.strength, Number(sm2[1].replace(/[+＋\s]/g, '')) || 1);
  if (/易伤/.test(txt)) out.status = 'vuln';
  if (/缠蛊/.test(txt)) out.status = 'dot2';
  if (/灼烧/.test(txt)) out.status = 'dot3';
  if (/污染/.test(txt)) out.status = 'pollute';
  if (/封印/.test(txt)) out.status = 'seal';
  if (/能量上限 -1|能量上限-1/.test(txt)) out.energyCut = true;
  if (/召唤/.test(txt)) out.summon = true;
  return out;
}
function rlEnemyAct(e) {
  const b = rlB(); if (!b || e.hp <= 0) return;
  if (e.skipNext) { e.skipNext = false; rlBLog(e.name + ' 的行动被搅乱，跳过本次行动。'); e.intentIdx = (e.intentIdx + 1) % e.intents.length; return; }
  const txt = e.intents[e.intentIdx % e.intents.length] || '蓄力'; e.intentIdx = (e.intentIdx + 1) % e.intents.length;
  rlBLog(e.name + '：' + txt);
  const act = rlParseIntent(txt);
  if (act.strength) { e.strength += act.strength; rlBLog(e.name + ' 获得 ' + act.strength + ' 点力量。'); }
  if (act.block) { e.block = (e.block || 0) + act.block; rlBLog(e.name + ' 获得 ' + act.block + ' 点护盾。'); }
  if (act.summon && rlAliveEnemies().length < 5) { const hps = 18 + (Number(S.rl.run.floor) || 0) * 5; const nums = (RL_ENEMIES[String((Number(S.rl.run.floor) || 0) + 1)] || {}).normal || []; const nm = nums[0] ? nums[0].name : '残响仆从'; const u = 'summon' + (b.enemies.length + 1); b.enemies.push({ uid: u, name: nm + '·召唤', hp: hps, maxHp: hps, block: 0, intents: ['打击 ' + (5 + (Number(S.rl.run.floor) || 0) * 2) + ' 伤害'], intentIdx: 0, note: '', tier: 'minion', strength: 0, skipNext: false, nextDamageMod: 0, vulnerable: 0, weak: 0, dead: false }); rlBLog(e.name + ' 召唤了 ' + nm + '！'); }
  if (act.energyCut) { b.energyCap = Math.max(2, (b.energyCap || 3) - 1); rlBLog('能量上限被削减到 ' + b.energyCap + '。'); }
  if (act.dmg > 0) {
    let dmg = act.dmg + (e.strength || 0);
    if (e.nextAttackMinus) { dmg = Math.max(0, dmg - e.nextAttackMinus); e.nextAttackMinus = 0; }
    if (act.breakBlock) { b.block = 0; rlBLog('破盾：你的护盾被清除。'); }
    rlDamagePlayer(dmg, e, { raw: !!act.raw });
    if (b.lost) return;
  }
  if (act.status) {
    if (act.status === 'vuln') { b.vulnerable = (b.vulnerable || 0) + 1; rlBLog('你获得易伤（每层受到的伤害 +5%，当前 ' + (b.vulnerable * 5) + '%。）'); }
    if (act.status === 'dot2') { b.dot = (b.dot || 0) + 2; rlBLog('你陷入缠蛊：每回合失去 ' + b.dot + ' 点生命。'); }
    if (act.status === 'dot3') { b.dot = (b.dot || 0) + 3; rlBLog('你陷入灼烧：每回合失去 ' + b.dot + ' 点生命。'); }
    if (act.status === 'seal' && b.hand.length) { const c = rlPick(b.hand); c.sealed = true; rlBLog('封印：' + RL_CARDS[c.id].name + ' 本回合不可打出。'); }
    if (act.status === 'pollute' && b.hand.length) { rlBLog('污染：一张手牌被灰雾沾染，下次伤害减半。'); const c = rlPick(b.hand); c.polluted = true; }
  }
  if (b.won || b.lost) return;
}
function rlEnemyAnimDelay(stage) { return stage === 'intro' ? 420 : stage === 'lunge' ? 260 : stage === 'hit' ? 560 : stage === 'outro' ? 280 : 480; }
function rlScheduleEnemyAnim() {
  if (rlAnimTimer) return;
  const st = rlEnsure(), b = st.battle; if (st.screen !== 'battle' || !b || b.turnPhase !== 'enemy' || !b.enemyTurn) return;
  rlAnimTimer = setTimeout(() => { rlAnimTimer = 0; rlEnemyAnimTick(); }, rlEnemyAnimDelay(b.enemyTurn.stage));
}
function rlEnemyAnimTick() {
  const st = rlEnsure(), b = st.battle; if (st.screen !== 'battle' || !b || b.turnPhase !== 'enemy' || !b.enemyTurn) return;
  const t = b.enemyTurn;
  if (t.stage === 'intro') { t.stage = 'windup'; rlSave(); render(); return; }
  if (t.stage === 'windup') {
    const e = b.enemies.find(x => x.uid === t.queue[t.index]);
    if (!e || e.hp <= 0) { t.index++; t.stage = t.index < t.queue.length ? 'windup' : 'outro'; rlSave(); render(); return; }
    t.stage = 'lunge'; rlSave(); render(); return;
  }
  if (t.stage === 'lunge') {
    const e = b.enemies.find(x => x.uid === t.queue[t.index]);
    if (e && e.hp > 0) {
      const beforeHp = st.run.hp, logStart = b.log.length; rlEnemyAct(e);
      const newLines = b.log.slice(logStart);
      const actionLine = newLines.find(x => x.startsWith(e.name + '：')) || '';
      const dmgLine = newLines.find(x => x.startsWith('你受到 ')) || '';
      const dm = /你受到 (\d+) 点伤害(?:（护盾吸收 (\d+)）)?/.exec(dmgLine);
      const hpLoss = Math.max(0, beforeHp - st.run.hp);
      b.lastHit = { seq: ((b.lastHit && b.lastHit.seq) || 0) + 1, enemyUid: e.uid, enemyName: e.name, actionText: actionLine ? actionLine.slice(actionLine.indexOf('：') + 1) : (newLines[0] || '行动'), damage: dm ? Number(dm[1]) : hpLoss, absorbed: dm ? Number(dm[2] || 0) : 0, amount: hpLoss };
      rlAnormalEnemyFx(e, b);
    } else b.lastHit = null;
    t.stage = 'hit'; rlSave(); render(); return;
  }
  if (t.stage === 'hit') {
    b.lastHit = null;
    if (b.won) { rlResolveBattleVictory(); return; } if (b.lost) { rlResolveBattleDefeat(); return; }
    t.index++; t.stage = t.index < t.queue.length ? 'windup' : 'outro'; rlSave(); render(); return;
  }
  if (t.stage === 'outro') { rlFinishEnemyTurn(); return; }
}
function rlFinishEnemyTurn() {
  const st = rlEnsure(), b = st.battle, run = st.run; if (!b || b.turnPhase !== 'enemy') return;
  if (b.won) { rlResolveBattleVictory(); return; } if (b.lost) { rlResolveBattleDefeat(); return; }
  const hero = rlHero(run.heroId);
  if (hero.id === 'lanxi') { b.carryBlock = Math.floor((b.block || 0) / 2) + (rlHasRelic('rl_r_chaoxin') ? 3 : 0); rlBLog('潮涌：回合结束，护盾保留 ' + b.carryBlock + ' 点。'); } else b.carryBlock = 0;
  b.turnPhase = 'player'; b.enemyTurn = null; b.lastHit = null;
  b.turn++; run.stats.turns = (run.stats.turns || 0) + 1; rlClearSeals(); rlStartPlayerTurn(false); rlSave(); render();
}
function rlEndTurn() {
  const st = rlEnsure(), b = st.battle, run = st.run; if (!b || b.ended || b.turnPhase === 'enemy') return;
  if (b.observe) { toast('请先完成【观星】', 'error'); return; } if (b.pending) { toast('请先完成当前选择', 'error'); return; }
  const hero = rlHero(run.heroId);
  if (hero.id === 'ainuoer' && !b.turnFlags.tookAttack) { rlGainBlock(rlHasRelic('rl_r_xujing') ? 5 : 3); rlBLog('静墟：本回合未受攻击，获得护盾。'); }
  if (rlHasRelic('rl_r2_lamp')) { b.block = (b.block || 0) + 1; rlBLog('陶土灯盏：获得 1 点护盾。'); }
  if (hero.id === 'watt' && (b.steam || 0) > 0) { const stm = b.steam; const conv = Math.min(2, stm); b.nextTurnEnergyBonus = (b.nextTurnEnergyBonus || 0) + conv; if (rlHasRelic('rl_r_wenya')) b.nextTurnBlock = (b.nextTurnBlock || 0) + stm; rlBLog('调速：' + stm + ' 点蒸汽转化为下回合 ' + conv + ' 临时能量' + (rlHasRelic('rl_r_wenya') ? '，并获得 ' + stm + ' 点护盾' : '') + '。'); b.steam = 0; }
  const discarded = b.hand.splice(0); for (const c of discarded) { b.discardPile.push(c); c.sealed = false; }
  b.pending = null; b.observe = null; b.skillChoice = false; b.lastHit = null;
  // 护盾只持续一回合：敌方护盾在玩家回合结束后消散，不能跨敌方回合一直保留。
  const expiredEnemyBlock = b.enemies.filter(e => e.hp > 0 && (e.block || 0) > 0);
  for (const e of expiredEnemyBlock) e.block = 0;
  if (expiredEnemyBlock.length) rlBLog('敌方护盾只持续一回合，已消散。');
  b.turnPhase = 'enemy'; b.enemyTurn = { queue: b.enemies.filter(e => e.hp > 0).map(e => e.uid), index: 0, stage: 'intro' };
  if (!b.enemyTurn.queue.length) { rlFinishEnemyTurn(); return; }
  rlBLog('—— 敌方回合 ——'); rlSave(); render();
}
// ------------------------------------------------------------------ floors, rewards and special nodes
function rlCardAllowedAtFloor(id, floor) {
  const d = RL_CARDS[id]; if (!d || /^rl_strike|^rl_defend/.test(id)) return false;
  if ((Number(floor) || 0) < 2 && (Number(d.cost) || 0) >= 4) return false;
  return true;
}
function rlRewardPool() { const floor = S.rl && S.rl.run ? Number(S.rl.run.floor) || 0 : 0; return Object.keys(RL_CARDS).filter(id => rlCardAllowedAtFloor(id, floor)); }
function rlRollRewardCards(n) { return rlShuffle(rlRewardPool().slice()).slice(0, n || 3); }
function rlShopPriceForFloor(base, floor) { return Math.max(1, Math.round((Number(base) || 0) * (1 + Math.max(0, Math.floor(Number(floor) || 0)) * 0.1))); }
function rlGrantRandomRelic(tier) {
  const run = S.rl.run;
  let pool = RL_GENERIC_RELICS.filter(id => !run.relics.includes(id));
  if (tier === 'boss') {
    const high = RL_GENERIC_RELICS.filter(id => ['罕见', '稀有'].includes(rlRelic(id).rarity));
    const unownedHigh = high.filter(id => !run.relics.includes(id));
    pool = unownedHigh.length ? unownedHigh : high;
  } else if (tier === 'normal') {
    const normal = pool.filter(id => rlRelic(id).rarity === '普通');
    if (normal.length) pool = normal;
  }
  if (!pool.length) return null;
  const id = rlPick(pool); run.relics.push(id); return id;
}
function rlGoldAfterRelic(g) { return rlHasRelic('rl_r2_weight') ? Math.round(g * 1.15) : g; }
function rlSpireDeathCoins(floor) {
  const f = Math.max(1, Math.min(7, Math.floor(Number(floor) || 1)));
  return (f - 1) * 200;
}
function rlSubmitSpireResult(st, result) {
  const run = st && st.run; if (!run) return null;
  if (!run.id) rlNormalizeRunMeta(run);
  if (st.spireResult && st.spireResult.runId === run.id && st.spireResult.result === result && st.spireResult.status !== 'error') return st.spireResult.promise || null;
  const floor = Math.min(7, Math.max(1, (Number(run.floor) || 0) + 1));
  const pending = {
    runId: run.id, result, floor, status: 'sending',
    coins: result === 'loss' ? rlSpireDeathCoins(floor) : 0,
    spireClears: null, firstClear: false, error: ''
  };
  st.spireResult = pending;
  if (typeof api !== 'function') { pending.status = 'error'; pending.error = '无法连接账号服务'; return null; }
  const body = { runId: run.id, result, floor };
  if (result === 'win') {
    const stats = run.stats || {};
    body.detail = { heroId: run.heroId, heroName: rlHero(run.heroId).name, runName: run.name || '',
      durationMs: Math.max(0, Date.now() - (Number(run.runStartedAt) || Date.now())),
      turns: Number(stats.turns) || 0, battles: Number(stats.battles) || 0,
      kills: Number(stats.killed) || 0, cardsPlayed: Number(stats.cardsPlayed) || 0 };
  }
  const request = Promise.resolve().then(() => api('/api/spire/result', { method: 'POST', body })).then(data => {
    if (data && data.user) { S.user = data.user; if (S.state) S.state.user = data.user; }
    if (S.rl === st && st.spireResult === pending) {
      pending.status = 'done';
      pending.coins = Number(data && data.coins) || 0;
      pending.spireClears = Number(data && data.spireClears) || Number(S.user && S.user.spireClears) || 0;
      pending.firstClear = !!(data && data.firstClear);
      pending.duplicate = !!(data && data.duplicate);
      pending.error = '';
      delete pending.promise;
      rlSave();
      render();
    }
  }).catch(err => {
    if (S.rl === st && st.spireResult === pending) {
      pending.status = 'error'; pending.error = (err && err.message) || '结算请求失败'; delete pending.promise;
      rlSave();
      render();
    }
  });
  pending.promise = request;
  return request;
}
function rlResolveBattleVictory() {
  const st = rlEnsure(), b = st.battle, run = st.run; if (!b || st.screen !== 'battle') return; const hero = rlHero(run.heroId);
  b.ended = true; rlRewriteBattleDeck(b, run);
  run.stats.battles = (run.stats.battles || 0) + 1; if (b.kind === 'elite') run.stats.elites = (run.stats.elites || 0) + 1; if (b.kind === 'boss') run.stats.bosses = (run.stats.bosses || 0) + 1;
  const base = b.kind === 'elite' ? 38 + run.floor * 5 : b.kind === 'boss' ? 65 + run.floor * 6 : 15 + run.floor * 3;
  const gold = rlGoldAfterRelic(base); run.gold += gold;
  let relic = null; if (b.kind === 'boss') relic = rlGrantRandomRelic('boss'); else if (b.kind === 'elite') relic = rlGrantRandomRelic();
  const cards = rlRollRewardCards(3);
  st.reward = { kind: b.kind, gold, cards, relic, floor: run.floor, bossBoon: b.kind === 'boss' ? '' : 'none' };
  st.battle = null; st.screen = 'reward'; st.message = '';
  rlLog('战斗胜利：获得 ' + gold + ' 金币' + (relic ? '，获得遗物【' + rlRelic(relic).name + '】' : '') + '。');
  rlSave(); render();
}
function rlResolveBattleDefeat() {
  const st = rlEnsure(), b = st.battle; if (!b || st.screen !== 'battle') return;
  b.ended = true; if (st.run) { st.run.hp = 0; rlRecordRunHistory('loss'); st.run.dead = true; rlDeleteArchiveRun(st.run.id); } st.battle = null; st.reward = null; st.screen = 'gameover'; st.message = '';
  if (st.run) rlSubmitSpireResult(st, 'loss');
  rlLog('倒在 ' + FLOOR_NAMES[(st.run && st.run.floor) || 0] + '。'); rlSave(); render();
}
function rlTakeReward(i) {
  const st = rlEnsure(), rw = st.reward; if (!rw) return; if (rw.kind === 'boss' && !rw.bossBoon) return; if (i >= 0 && i < rw.cards.length) { const id = rw.cards[i]; st.run.deck.push(rlMakeInst(st.run, id)); rlLog('获得卡牌【' + RL_CARDS[id].name + '】。'); st.message = '获得卡牌：' + RL_CARDS[id].name; } else st.message = '跳过了卡牌奖励。';
  rlFinishReward();
}
function rlFinishReward() {
  const st = rlEnsure(), rw = st.reward, run = st.run; if (!rw) return; if (rw.kind === 'boss' && !rw.bossBoon) return; const kind = rw.kind; st.reward = null;
  if (kind === 'boss') { if (run.floor >= 6) { run.stats.floors = 7; run.cleared = true; rlRecordRunHistory('win'); st.screen = 'victory'; rlSubmitSpireResult(st, 'win'); rlSave(); render(); return; } run.floor++; rlEnterFloor(st); render(); return; }
  st.screen = 'map'; rlSave(); render();
}
function rlEnterEvent() {
  const st = rlEnsure(); const def = rlPick(RL_EVENT_POOL); st.event = { def, chosen: -1, result: '', done: false }; st.screen = 'event'; st.message = '';
}
function rlEventChoose(i) {
  const st = rlEnsure(), ev = st.event, run = st.run; if (!ev || ev.done) return; const o = ev.def.choices[i]; if (!o) return;
  const notes = []; if (o.heal) { const before = run.hp; run.hp = Math.min(run.maxHp, run.hp + o.heal); notes.push('回复 ' + (run.hp - before) + ' 点生命'); }
  if (o.gold) { const g = rlGoldAfterRelic(o.gold); run.gold += g; notes.push('获得 ' + g + ' 金币'); }
  if (o.hp) { run.hp = Math.max(1, run.hp + o.hp); notes.push((o.hp > 0 ? '回复 ' : '失去 ') + Math.abs(o.hp) + ' 点生命'); }
  if (o.card) { const id = rlPick(rlRewardPool()); run.deck.push(rlMakeInst(run, id)); notes.push('获得【' + RL_CARDS[id].name + '】'); }
  if (o.relic) { const rid = rlGrantRandomRelic('normal'); notes.push(rid ? '获得遗物【' + rlRelic(rid).name + '】' : '没有可获得的遗物'); }
  if (o.forge) { ev.done = true; ev.chosen = i; ev.result = o.label + '。'; st.forge = { from: 'event' }; st.screen = 'forge'; rlSave(); render(); return; }
  ev.done = true; ev.chosen = i; ev.result = o.label + (notes.length ? '：' + notes.join('，') + '。' : '。'); rlLog('事件「' + ev.def.title + '」：' + ev.result);
  rlSave(); render();
}
function rlEnterShop() {
  const st = rlEnsure(), run = st.run; const pool = rlRewardPool(); const ids = rlShuffle(pool.slice()).slice(0, 3);
  const floor = Math.max(0, Number(run.floor) || 0);
  const cards = ids.map(id => { const d = RL_CARDS[id]; const base = Math.max(12, Math.round(14 + (Number(d.cost) || 0) * 8 + Math.random() * 10)); return { id, price: rlShopPriceForFloor(base, floor), sold: false }; });
  const relicId = RL_GENERIC_RELICS.find(id => !run.relics.includes(id)) || null;
  st.shop = { cards, relic: relicId ? { id: relicId, price: rlShopPriceForFloor(45, floor), sold: false } : null, removePrice: rlShopPriceForFloor(24, floor), removeUsed: false, floor, markupPct: floor * 10 };
  st.screen = 'shop'; st.message = '';
}
function rlShopBuy(kind, i) {
  const st = rlEnsure(), run = st.run, sh = st.shop; if (!sh) return;
  if (kind === 'card') { const x = sh.cards[i]; if (!x || x.sold) return; if (run.gold < x.price) { toast('金币不足。', 'error'); return; } run.gold -= x.price; x.sold = true; run.deck.push(rlMakeInst(run, x.id)); rlLog('商店购买：【' + RL_CARDS[x.id].name + '】。'); st.message = '购买成功：' + RL_CARDS[x.id].name; }
  else if (kind === 'relic') { const x = sh.relic; if (!x || x.sold) return; if (run.gold < x.price) { toast('金币不足。', 'error'); return; } run.gold -= x.price; x.sold = true; if (!run.relics.includes(x.id)) run.relics.push(x.id); rlLog('商店购买遗物：【' + rlRelic(x.id).name + '】。'); st.message = '购买成功：' + rlRelic(x.id).name; }
  rlSave(); render();
}
function rlShopLeave() { const st = rlEnsure(); st.shop = null; st.screen = 'map'; rlSave(); render(); }
function rlRestHeal() {
  const st = rlEnsure(), run = st.run; const n = rlRestHealAmount(run); const before = run.hp; run.hp = Math.min(run.maxHp, run.hp + n); rlLog('营火休息：回复 ' + (run.hp - before) + ' 点生命。'); st.message = '营火休息：回复 ' + (run.hp - before) + ' 点生命。'; st.screen = 'map'; st.rest = null; rlSave(); render();
}
function rlRestHealAmount(run) { return Math.round(run.maxHp * 0.4 * (rlHasRelic('rl_r2_food') ? 1.2 : 1)); }
function rlRestForge() { const st = rlEnsure(); st.forge = { from: 'rest' }; st.screen = 'forge'; rlSave(); render(); }
function rlForgePick(uid) {
  const st = rlEnsure(), run = st.run; const inst = run.deck.find(c => c.uid === uid); if (!inst) return; const def = RL_CARDS[inst.id]; if (!def || def.kind !== 'attack') { toast('只能锻造攻击牌。', 'error'); return; }
  const inc = 2 + (rlHasRelic('rl_r2_whetstone') ? 1 : 0); inst.bonus = (inst.bonus || 0) + inc; rlLog('锻造【' + def.name + '】：伤害永久 +' + inc + '。'); st.message = '锻造成功：' + def.name + ' +' + inc + ' 伤害'; st.forge = null; st.screen = 'map'; if (st.event) st.event = null; rlSave(); render();
}
function rlDoRemoveCard(uid) {
  const st = rlEnsure(), run = st.run; if (!st.shop || st.shop.removeUsed) return; if (run.gold < st.shop.removePrice) { toast('金币不足。', 'error'); return; }
  const i = run.deck.findIndex(c => c.uid === uid); if (i < 0 || run.deck.length <= 1) return; const c = run.deck[i]; run.deck.splice(i, 1); run.gold -= st.shop.removePrice; st.shop.removeUsed = true; rlLog('移除卡牌【' + RL_CARDS[c.id].name + '】。'); st.message = '移除卡牌：' + RL_CARDS[c.id].name; st.screen = 'shop'; rlSave(); render();
}

function rlEnterNode(id) {
  const st = rlEnsure(), run = st.run, map = run.map; if (!map || !rlNodeEnterable(map, id)) { toast('这条路线暂时无法前往。', 'error'); return; }
  if (!map.visited.includes(id)) map.visited.push(id); map.current = id; const n = rlNode(map, id); st.message = '';
  if (n.type === 'battle') rlBeginBattle('battle');
  else if (n.type === 'elite') rlBeginBattle('elite');
  else if (n.type === 'boss') rlBeginBattle('boss');
  else if (n.type === 'event') rlEnterEvent();
  else if (n.type === 'shop') rlEnterShop();
  else if (n.type === 'rest') { st.screen = 'rest'; st.rest = {}; st.message = ''; }
  else if (n.type === 'forge') { st.forge = { from: 'map' }; st.screen = 'forge'; st.message = ''; }
  else if (n.type === 'save') { run.autoSaved = true; st.screen = 'save'; st.message = ''; rlLog('第 4 层存档点：进度已保存。'); }
  rlSave(); render();
}
// ------------------------------------------------------------------ views / select
function rlCountNames(ids) { const m = {}; ids.forEach(id => m[id] = (m[id] || 0) + 1); return Object.keys(m).map(id => RL_CARDS[id].name + '×' + m[id]).join(' · '); }
function rlRelicIcon(id, cls) {
  const pc = window.RL_PIXELCORE; const src = pc && pc.relicArt && pc.relicArt[id];
  if (src) return `<img class="rl-relic-icon ${cls || ''}" src="${src}" alt="" width="32" height="32" draggable="false">`;
  return `<span class="rl-relic-glyph ${cls || ''}" aria-hidden="true">◈</span>`;
}
function rlRelicShelfHtml(st) {
  const run = st.run; if (!run || !run.relics || !run.relics.length) return '';
  const tiles = run.relics.map(id => { const r = rlRelic(id); return `<button type="button" class="rl-relic-tile" data-rarity="${esc(r.rarity || '')}" data-act="rl" data-rl="relics" title="${esc(r.name)} · ${esc(r.desc)}" aria-label="查看遗物：${esc(r.name)}"><span class="rl-relic-tile-art">${rlRelicIcon(id)}</span><span class="rl-relic-tile-name">${esc(r.name)}</span></button>`; }).join('');
  return `<div class="rl-relic-shelf" aria-label="当前遗物"><span class="rl-relic-shelf-label"><i>◈</i>遗物 <b>${run.relics.length}</b></span><div class="rl-relic-shelf-list">${tiles}</div></div>`;
}
function rlHeaderActionsHtml(st) {
  return `<div class="rl-header-actions"><button type="button" class="rl-home" data-act="rl" data-rl="codex">图鉴 / 卡组</button>${st.run ? `<button type="button" class="rl-home" data-act="rl" data-rl="save-run">保存</button>` : ''}<button type="button" class="rl-home rl-exit-btn" data-act="rl" data-rl="exit">退出</button></div>`;
}
function rlExitModalHtml(st) {
  if (!st.exitOpen) return '';
  const hasRun = !!st.run;
  return `<div class="htw-modal-bg rl-exit-layer" role="dialog" aria-modal="true" aria-labelledby="rl-exit-title"><div class="htw-modal"><div class="htw-kick">LEAVE THE SPIRE</div><h2 id="rl-exit-title">退出时隙尖塔？</h2><p>${hasRun ? '你的尖塔进度和当前牌组会自动保存在本机；退出后可从「继续上次爬塔」回来。' : '当前没有进行中的爬塔进度。'}只有在确认后才会返回主界面。</p><div class="htw-modbtns"><button type="button" class="htw-btn" data-act="rl" data-rl="exit-cancel">继续攀登</button><button type="button" class="htw-btn htw-btn-exit" data-act="rl" data-rl="exit-confirm">${hasRun ? '保存并退出' : '确认退出'}</button></div></div></div>`;
}
function rlSaveBarHtml(st) {
  const run = st.run; if (!run) return '';
  const hero = rlHero(run.heroId);
  let savedAt = '刚刚';
  if (st.lastSavedAt) { try { savedAt = new Date(st.lastSavedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) {} }
  return `<section class="rl-savebar" aria-label="战前保存栏"><span class="rl-savebar-icon" aria-hidden="true">▣</span><div class="rl-savebar-copy"><b>战前保存栏</b><span>${esc(run.name || '无名之旅')} · 第 ${run.floor + 1} 层 · ${esc(hero.name)} · ♥ ${run.hp}/${run.maxHp} · ◆ ${run.gold} · 牌组 ${run.deck.length} 张</span><small>本地自动存档 · 最近保存 ${esc(savedAt)} · 进入战斗前也可以手动保存</small></div><label class="rl-savebar-name"><span>旅程名</span><input id="rl-run-name" type="text" maxlength="18" value="${esc(run.name || '')}" placeholder="无名之旅" autocomplete="off"></label><button type="button" data-act="rl" data-rl="save-run">保存当前进度</button></section>`;
}
function rlHeaderHtml(st) {
  const run = st.run; const hero = run ? rlHero(run.heroId) : null;
  return `<header class="rl-header">
    <div class="rl-brand"><span class="rl-brand-sigil">⧗</span><div><div class="rl-brand-title">时隙尖塔</div><div class="rl-brand-sub">SANGUOVERSE · ROGUELIKE</div></div></div>
    ${run && hero ? `<div class="rl-runbar"><span class="rl-runbar-floor">${String(run.floor + 1).padStart(2, '0')} / 07 · ${esc(FLOOR_NAMES[run.floor])}</span><span class="rl-runbar-hp">♥ ${run.hp}/${run.maxHp}</span><span class="rl-runbar-gold">◆ ${run.gold}</span><button type="button" data-act="rl" data-rl="deck">牌组 ${run.deck.length}</button></div>` : ''}
    ${rlHeaderActionsHtml(st)}
  </header>`;
}
function rlScreenHtml(st, content, cls) {
  const hero = st.run ? rlHero(st.run.heroId) : null;
  return `<div class="rl-root rl-screen-${esc(st.screen)} ${hero ? 'rl-civ-' + esc(hero.civ) : ''} ${cls || ''}">${rlHeaderHtml(st)}${rlRelicShelfHtml(st)}<main class="rl-main">${content}</main>${st.battle && st.battle.unitInfo ? rlUnitInfoHtml(st, st.battle) : ''}${st.message ? `<div class="rl-message" role="status">${esc(st.message)}</div>` : ''}${rlExitModalHtml(st)}</div>`;
}
function rlSelectView(st) {
  const picked = rlHero(st.selectedHero); const cv = rlHeroCiv(picked); const img = rlHeroArt(picked);
  const groups = RL_HEROES.map(h => { const c = rlHeroCiv(h); const sel = h.id === picked.id; return `<button type="button" class="rl-hero-pick ${sel ? 'is-selected' : ''}" style="--rl-civ:${c.color || '#e7b866'}" data-act="rl" data-rl="pick-hero" data-hero="${esc(h.id)}" aria-pressed="${sel ? 'true' : 'false'}"><span class="rl-hp-art"><img src="${esc(rlHeroArt(h))}" alt="" draggable="false"></span><span class="rl-hp-info"><span class="rl-hp-top"><span class="rl-hp-emblem">${esc(c.emblem || '✦')}</span><span class="rl-hp-hp">♥ ${h.hp}</span></span><span class="rl-hp-name">${esc(h.name)}</span><span class="rl-hp-skill"><b>${esc(h.skill.type)} · ${esc(h.skill.name)}</b><small>${esc(h.skill.desc)}</small></span></span>${sel ? '<span class="rl-hp-check">✓ 已选择</span>' : ''}</button>`; }).join('');
  const saved = st.run;
  return `<div class="rl-root rl-screen-select rl-civ-${esc(picked.civ)}"><header class="rl-header"><div class="rl-brand"><span class="rl-brand-sigil">⧗</span><div><div class="rl-brand-title">时隙尖塔</div><div class="rl-brand-sub">SANGUOVERSE · ROGUELIKE</div></div></div>${saved ? `<button type="button" class="rl-continue-btn" data-act="rl" data-rl="continue-run">继续上次爬塔 · 第 ${saved.floor + 1} 层</button>` : ''}${rlHeaderActionsHtml(st)}</header><main class="rl-main rl-select-main"><section class="rl-select-head"><div><div class="rl-eyebrow">THE SPIRE AWAITS · 七层试炼</div><h1>选择你的登塔者</h1><p>十五位英雄，各自的本命技能与初始牌组。三条能量，十张牌，一条随机分支的路——把这次攀登打成什么样，由你决定。</p></div><div class="rl-select-facts"><span><b>7</b> 层随机地图</span><span><b>15</b> 位英雄</span><span><b>3</b> 点回合能量</span><span><b>∞</b> 种牌组</span></div></section>
  <div class="rl-select-prep"><button type="button" class="rl-home" data-act="rl" data-rl="to-title">← 登塔准备</button><label class="rl-run-name-field"><span>旅程命名</span><input id="rl-run-name" type="text" maxlength="18" value="${esc(st.run ? st.run.name : st.runNameDraft || '')}" placeholder="例如：破晓之行" autocomplete="off"></label><span class="rl-select-prep-note">新游戏 · 选定英雄后开始</span></div>
  <div class="rl-hero-grid">${groups}</div>
  <section class="rl-select-foot" style="--rl-civ:${cv.color || '#e7b866'}"><div class="rl-picked-avatar"><img src="${esc(img)}" alt=""></div><div class="rl-picked-copy"><div class="rl-eyebrow">已选择</div><h2>${esc(picked.name)}</h2><div class="rl-picked-skill"><b>${esc(picked.skill.type)} · ${esc(picked.skill.name)}${picked.skill.cost ? ' · ' + picked.skill.cost + ' 能量' : ''}</b><span>${esc(picked.skill.desc)}</span></div><div class="rl-picked-relic">${rlRelicIcon(picked.relic)}<b>初始遗物 · ${esc(rlRelic(picked.relic).name)}</b><span>${esc(rlRelic(picked.relic).desc)}</span></div><div class="rl-picked-deck"><b>初始卡组（10）</b><span>${esc(rlCountNames(picked.deck))}</span></div></div><button type="button" class="rl-start-btn" data-act="rl" data-rl="start-run"><span>开始登塔</span><small>${esc((st.runNameDraft || '').trim() || '无名之旅')} · ${esc(picked.name)} · HP ${picked.hp} · 从第 1 层出发</small><i>↗</i></button></section>
  </main>${rlExitModalHtml(st)}</div>`;
}
function rlSavedAtLabel(ts) {
  try { return new Date(Number(ts) || Date.now()).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
}
function rlArchiveRowsHtml() {
  const list = rlReadArchive(); if (!list.length) return '<div class="rl-archive-empty">还没有可载入的存档。给新游戏命名，然后开始第一次攀登。</div>';
  return `<div class="rl-archive-list">${list.map(e => { const h = rlHero(e.heroId); const done = !!e.finished; return `<div class="rl-archive-row"><div class="rl-archive-copy"><b>${esc(e.name || '无名之旅')}</b><span>${esc(h.name)} · 第 ${Math.min(7, (Number(e.floor) || 0) + 1)} 层 · ${done ? '已结束' : '进行中'}</span><small>最近保存 ${esc(rlSavedAtLabel(e.at))}</small></div><button type="button" class="rl-archive-load" data-act="rl" data-rl="load-archive" data-id="${esc(e.id)}" aria-label="载入存档 ${esc(e.name || '无名之旅')}">载入</button></div>`; }).join('')}</div>`;
}
function rlStartView(st) {
  const saves = rlReadArchive(), run = st.run, hero = run ? rlHero(run.heroId) : null;
  const current = run && hero ? `<div class="rl-start-current"><div><div class="rl-eyebrow">CURRENT CLIMB · 当前旅程</div><h2>${esc(run.name || '无名之旅')}</h2><p>${esc(hero.name)} · 第 ${Math.min(7, (Number(run.floor) || 0) + 1)} 层 · ♥ ${run.hp}/${run.maxHp} · 能量槽 ${Number(run.energyCap) || 3}</p></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="resume-current">继续当前旅程</button></div>` : '';
  const content = `<section class="rl-start-page"><div class="rl-start-hero"><div class="rl-eyebrow">THE SPIRE AWAITS · 七层试炼</div><h1>时隙尖塔${spireStarsHtml(S.user && S.user.spireClears, { interactive: true, variant: 'start' })}</h1><p>七层试炼，十五位登塔者，一局无法回头的选择。先为新旅程命名，或从下面的档案载入一次攀登。</p><div class="rl-start-facts"><span><b>${Object.keys(RL_CARDS).length}</b> 张专属卡</span><span><b>${RL_HEROES.length}</b> 位登塔者</span><span><b>7</b> 章</span></div></div>${current}<div class="rl-start-new"><div class="rl-eyebrow">NEW GAME · 新游戏</div><h2>给这次攀登一个名字</h2><label class="rl-run-name-field"><span>旅程命名</span><input id="rl-run-name" type="text" maxlength="18" value="${esc(st.runNameDraft || '')}" placeholder="例如：破晓之行" autocomplete="off"><small>最多18字，开始后还能在战前保存栏改名。</small></label><div class="rl-start-buttons"><button type="button" class="rl-next-btn rl-start-new-btn" data-act="rl" data-rl="new-game">新游戏 · 选择登塔者 →</button><button type="button" class="rl-next-btn ghost rl-start-load-btn" data-act="rl" data-rl="toggle-load" aria-expanded="${st.loadOpen ? 'true' : 'false'}">载入存档${saves.length ? ' (' + saves.length + ')' : ''}</button></div>${st.loadOpen ? `<div class="rl-archive-panel"><div class="rl-eyebrow">LOAD GAME · 载入</div>${rlArchiveRowsHtml()}</div>` : ''}</div></section>`;
  return rlScreenHtml(st, content, 'rl-start-menu-page');
}
function rlLoadArchive(id) {
  if (S.rl && S.rl.run) rlSave();
  const entry = rlReadArchive().find(e => e && e.id === id); if (!entry || !entry.snapshot) return false;
  const loaded = JSON.parse(JSON.stringify(entry.snapshot)); loaded.owner = rlOwnerKey(); loaded.atMenu = false; loaded.loadOpen = false; loaded.exitOpen = false;
  if (loaded.run) rlNormalizeRunMeta(loaded.run);
  S.rl = loaded; S.view = 'rl'; S.nav = 'rl'; S.modal = null;
  rlSave(); render(); if (typeof scrollPageToTop === 'function') scrollPageToTop();
  if (typeof toast === 'function') toast('已载入存档：' + (entry.name || '无名之旅'), 'success');
  return true;
}
// ------------------------------------------------------------------ cards and map view
function rlCardMarkup(inst, hero, opts) {
  opts = opts || {}; const d = rlCardInstDisplay(inst, hero); if (!d) return '';
  const cost = opts.cost != null ? opts.cost : (Number(d.cost) || 0);
  return `<div class="rl-card ${opts.cls || ''}" ${opts.attrs || ''}><span class="rl-card-cost ${cost === 0 ? 'is-free' : ''}">${cost}</span><div class="tcard pixcard ${hero.civ} card-${esc(d.id)}">${tcardFaceInnerHtml(d)}</div>${inst.bonus ? `<span class="rl-card-forged">⚒ +${inst.bonus}</span>` : ''}${inst.marks ? `<span class="rl-card-marks">✦ ${inst.marks}</span>` : ''}${opts.badge ? `<span class="rl-card-badge">${esc(opts.badge)}</span>` : ''}</div>`;
}
function rlMapBgFor(floor) { return ['cn','tide','ind','eg','chrono','ind','chrono'][floor] || 'cn'; }
function rlSideLogHtml(st) { return (st.log || []).slice(-6).reverse().map(x => `<div class="rl-logline">${esc(x)}</div>`).join(''); }
function rlChapterDialogueHtml(floor, phase) {
  const npc = RL_CHAPTER_NPCS[Number(floor) || 0]; if (!npc) return '';
  const line = phase === 'clear' ? npc.clear : npc.enter;
  return `<section class="rl-chapter-dialogue is-${phase === 'clear' ? 'clear' : 'enter'}" aria-label="章节引路人"><span class="rl-chapter-npc"><i>◈</i>${esc(npc.name)}</span><p>「${esc(line)}」</p></section>`;
}
function rlMapView(st) {
  const run = st.run, map = run && run.map, hero = run && rlHero(run.heroId); if (!map || !hero) { rlEnterFloor(st); return rlView(); }
  const ROWS = map.shape.length, STEP = 92, TOP = 52, BOT = 52, W = 760, H = (ROWS - 1) * STEP + TOP + BOT;
  const yOf = row => TOP + (ROWS - 1 - row) * STEP;
  const xOf = n => n.of === 1 ? 50 : 50 + (n.lane - (n.of - 1) / 2) * 30;
  let edges = '';
  for (const n of map.nodes) for (const k of n.next) { const c = rlNode(map, k); if (!c) continue; const x1 = W * xOf(n) / 100, x2 = W * xOf(c) / 100, y1 = yOf(n.row), y2 = yOf(c.row); edges += `<path class="rl-edge${map.visited.includes(n.id) ? ' is-traversed' : ''}" d="M ${x1} ${y1} C ${x1} ${y1 - 28}, ${x2} ${y2 + 28}, ${x2} ${y2}"/>`; }
  const ordered = map.nodes.slice().sort((a, b) => b.row - a.row || a.lane - b.lane);
  const nodesHtml = ordered.map(n => { const meta = NODE_TYPES[n.type] || NODE_TYPES.battle; const state = rlNodeState(map, n); const aria = state === 'is-available' ? '可前往' : state === 'is-locked' ? '尚未连通' : state === 'is-current' ? '当前所在' : '已通过'; return `<button type="button" class="rl-node rl-node-${n.type} ${state}" data-act="rl" data-rl="node" data-id="${n.id}" data-row="${n.row}" style="left:${xOf(n)}%;top:${yOf(n.row) - 28}px" aria-label="${esc(meta.label)}：${aria}" ${state === 'is-locked' ? 'aria-disabled="true"' : ''}><span class="rl-node-icon" aria-hidden="true">${meta.icon}</span><span class="rl-node-name">${esc(meta.label)}</span>${state === 'is-visited' ? '<span class="rl-node-tick">✓</span>' : ''}</button>`; }).join('');
  const relics = run.relics.map(id => { const rr = rlRelic(id); return `<span class="rl-relic-chip" title="${esc(rr.desc)}"><span class="rl-relic-chip-art">${rlRelicIcon(id)}</span><b>${esc(rr.name)}</b></span>`; }).join('');
  const side = `<aside class="rl-map-side"><div class="rl-map-hero"><img src="${esc(rlHeroArt(hero))}" alt=""><div><span class="rl-small">登塔者</span><b>${esc(hero.name)}</b><small>HP ${run.hp}/${run.maxHp}</small></div></div><div class="rl-map-relics"><div class="rl-label">遗物 · ${run.relics.length}</div><div class="rl-relic-list">${relics || '<span class="rl-small">暂无遗物</span>'}</div></div><div class="rl-map-legend"><div class="rl-label">路线图例</div><div class="rl-legend-grid">${Object.keys(NODE_TYPES).map(k => `<span><i>${NODE_TYPES[k].icon}</i>${NODE_TYPES[k].label}</span>`).join('')}</div></div><div class="rl-logbox"><div class="rl-label">攀登记录</div>${rlSideLogHtml(st) || '<div class="rl-small">尚无记录</div>'}</div></aside>`;
  const content = `${rlSaveBarHtml(st)}${rlChapterDialogueHtml(run.floor, 'enter')}<div class="rl-map-layout"><section class="rl-map-panel"><div class="rl-map-title"><div><span class="rl-eyebrow">FLOOR ${String(run.floor + 1).padStart(2, '0')} / 07</span><h1>${esc(FLOOR_NAMES[run.floor])}</h1></div><div class="rl-map-progress"><span>节点 ${map.visited.length} / ${map.nodes.length}</span><div class="rl-progress"><i style="width:${Math.round(100 * map.visited.length / map.nodes.length)}%"></i></div></div></div><p class="rl-map-hint">从发亮的节点中选择下一步。每个 Boss 前都有一处必经营火（休息回复 40% 最大生命），营火不会连续相连。</p><div class="rl-map-scroll"><div class="rl-map-canvas" style="height:${H}px;--rl-map-bg:url('/assets/home-diorama/${rlMapBgFor(run.floor)}.jpg')"><svg class="rl-map-edges" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${edges}</svg>${nodesHtml}</div></div><div class="rl-map-actions"><span class="rl-step-note">${map.current ? '选择下一个节点继续攀登' : '选择起点，开始第 ' + (run.floor + 1) + ' 层'}</span>${run.autoSaved ? '<span class="rl-save-note">▣ 已写入本地存档</span>' : ''}</div></section>${side}</div>`;
  return rlScreenHtml(st, content, 'rl-map-page');
}
// ------------------------------------------------------------------ battle view
function rlEnemyGlyph(e) {
  const n = e.name || ''; if (/龙/.test(n)) return '🐉'; if (/傀儡|像|岩|石/.test(n)) return '🗿'; if (/虫|蛇|蛊/.test(n)) return '🐛';
  if (/焰|火|熔|炉|烬/.test(n)) return '🔥'; if (/魂|灵|影/.test(n)) return '👻'; if (/风|翼|鹤/.test(n)) return '🦅';
  if (/星|轨/.test(n)) return '✦'; if (/舰|船|车/.test(n)) return '⛵'; if (/骨|尸|墓/.test(n)) return '💀'; if (/巫|母/.test(n)) return '🕯';
  if (/终|原初|静默/.test(n)) return '◉'; if (/守卫|哨|兵/.test(n)) return '🛡'; return '⚔';
}
function rlBattleSkillHtml(st) {
  const b = st.battle, h = rlHero(st.run.heroId), d = h.skill, can = rlCanUseSkill(); const clickable = d.type === '主动' || h.id === 'kelvren';
  let sub;
  if (h.id === 'zhudi') {
    const atk = Number(b.zhudiAtk) || 0, ready = Math.floor(atk / 5);
    sub = '主动 · ' + (ready ? '可调兵 ×' + ready + ' · 无需能量' : '攻击充能 ' + (atk % 5) + ' / 5');
  } else if (h.id === 'kelvren') sub = '每回合可启动一次';
  else sub = d.type + (d.cost ? ' · ' + d.cost + ' 能量' : '');
  return `<div class="rl-skill-wrap"><${clickable ? 'button type="button" data-act="rl" data-rl="skill"' : 'div'} class="rl-skillbtn ${clickable && can ? 'is-ready' : ''} ${clickable ? '' : 'is-passive'}" title="${esc(d.desc)}"><span class="rl-skill-ico">✦</span><span><b>${esc(d.name)}</b><small>${esc(sub)}</small></span></${clickable ? 'button' : 'div'}><div class="rl-skill-desc">${esc(d.desc)}</div></div>`;
}
function rlPendingBannerHtml(b) {
  const p = b.pending; if (!p) return ''; const label = ({ discard: '选择一张手牌弃置', 'skill-discard': '调兵：选择一张手牌弃置', 'forge-card': '熔锻：选择一张攻击牌', 'convert-marks': '归润：选择一张带刻痕的牌', 'scale-target': '秤衡：选择一名敌人应用伤害修正', backtrace: '回溯一瞥：选择一张手牌洗回牌库底' }[p.type]) || '请选择手牌';
  const help = p.type === 'skill-discard' && S.rl.run.heroId === 'zhudi' ? '点击对应手牌；确认后消耗 5 点攻击充能，无需能量。' : '点击对应手牌；能量在确认选择时才会扣除。';
  return `<div class="rl-pending"><span class="rl-pending-ico">✦</span><div><b>${esc(label)}</b><small>${esc(help)}</small></div><button type="button" data-act="rl" data-rl="cancel-pending">取消</button></div>`;
}
function rlSkillChoiceHtml() {
  const amt = rlHasRelic('rl_r_yushi') ? 6 : 4;
  return `<div class="rl-skill-choice"><div><b>秤衡 · 选择伤害修正</b><small>选择一个方向后，再点击一名敌人。</small></div><button type="button" data-act="rl" data-rl="scale" data-sign="1">下次受伤 +${amt}</button><button type="button" data-act="rl" data-rl="scale" data-sign="-1">下次受伤 −${amt}</button><button type="button" data-act="rl" data-rl="cancel-pending">取消</button></div>`;
}
function rlObserveHtml(b, hero) {
  if (!b.observe) return ''; const cards = b.observe.cards;
  return `<div class="rl-observe-cover"><div class="rl-observe"><div class="rl-eyebrow">WOLONG · 观星</div><h2>观看牌库顶 ${cards.length} 张</h2><p>选择 1 张拿上手，其余放回牌库底。</p><div class="rl-observe-grid">${cards.map(inst => `<button type="button" class="rl-observe-choice" data-act="rl" data-rl="observe-pick" data-uid="${inst.uid}">${rlCardMarkup(inst, hero, { cost: RL_CARDS[inst.id].cost })}</button>`).join('')}</div></div></div>`;
}
function rlBattleView(st) {
  const b = st.battle, run = st.run, hero = rlHero(run.heroId); if (!b) { return rlMapView(st); }
  const bg = rlMapBgFor(run.floor); const hpPct = Math.max(0, Math.round(100 * run.hp / run.maxHp));
  const et = b.turnPhase === 'enemy' ? b.enemyTurn : null;
  const actingUid = et && et.stage !== 'outro' && et.queue[et.index] ? et.queue[et.index] : null;
  const hitNow = et && et.stage === 'hit' ? b.lastHit : null;
  const playerReaction = !hitNow ? '' : hitNow.amount > 0 ? 'is-hit is-hurt' : hitNow.damage > 0 ? 'is-hit is-blocked' : 'is-cast';
  const impactHtml = hitNow && hitNow.amount > 0 ? `<div class="rl-impact-float is-hurt">-${hitNow.amount}</div>` : hitNow && hitNow.damage > 0 ? `<div class="rl-impact-float is-blocked">✦ ${hitNow.absorbed || hitNow.damage}</div>` : '';
  const turnBanner = et ? `<div class="rl-enemy-banner ${et.stage === 'hit' && hitNow && hitNow.amount > 0 ? 'is-hurt' : ''}"><span class="rl-enemy-banner-kicker">${et.stage === 'outro' ? 'TURN END' : 'ENEMY TURN'}</span><b>${et.stage === 'intro' ? '敌方回合 · 屏息' : et.stage === 'windup' ? '敌方蓄势待发…' : et.stage === 'lunge' ? '敌方出手！' : et.stage === 'hit' ? `${esc(hitNow && hitNow.enemyName || '敌方')} · ${esc(hitNow && hitNow.actionText || '行动')}` : '敌方回合结束'}</b><small>${et.stage === 'outro' ? '准备你的下一回合' : `${Math.min(et.index + 1, et.queue.length)} / ${et.queue.length}`}</small></div>` : '';
  const enemyHtml = b.enemies.filter(e => e.hp > 0).map(e => { const alive = true; const intent = alive ? e.intents[e.intentIdx % e.intents.length] : '已击败'; const intentAtk = alive && (rlParseIntent(intent).dmg > 0 || /破盾|无视护盾/.test(intent)); const pct = Math.max(0, Math.round(100 * e.hp / e.maxHp)); const selected = e.uid === b.targetUid && alive; return `<button type="button" class="rl-enemy rl-tier-${e.tier} ${selected ? 'is-target' : ''} ${alive ? '' : 'is-dead'} ${actingUid === e.uid && et.stage !== 'intro' && et.stage !== 'outro' ? `is-acting is-${et.stage}` : ''}" data-act="rl" data-rl="target" data-uid="${e.uid}" aria-label="${esc(e.name)}，${e.hp}/${e.maxHp} 生命${selected ? '，当前目标' : ''}" ${alive ? '' : 'aria-disabled="true"'}><span class="rl-intent${intentAtk ? ' is-attack-intent' : ''}">${esc(intent)}</span><span class="rl-enemy-sprite" aria-hidden="true"><span class="rl-pixel-slot rl-pixel-enemy-slot" data-pixel-slot="enemy:${esc(e.uid)}" data-enemy-uid="${esc(e.uid)}" data-enemy-name="${esc(e.name)}" data-enemy-tier="${esc(e.tier)}" data-enemy-floor="${run.floor}"><span class="rl-pixel-fallback">${e.tier === 'boss' ? '♛' : e.tier === 'elite' ? '☠' : ''}${rlEnemyGlyph(e)}</span></span></span><span class="rl-enemy-name">${esc(e.name)}${e.tier === 'elite' ? '<em>精英</em>' : e.tier === 'boss' ? '<em>层主</em>' : ''}</span><span class="rl-enemy-bar"><i style="width:${pct}%"></i></span><span class="rl-enemy-numbers">HP ${e.hp} / ${e.maxHp}</span><span class="rl-enemy-chips">${e.block ? `<i>◈ ${e.block}</i>` : ''}${e.strength ? `<i>力量 ${e.strength}</i>` : ''}${e.vulnerable ? `<i>易伤 ${e.vulnerable}</i>` : ''}</span></button>`; }).join('');
  const pendingCards = b.pending && ['discard', 'skill-discard', 'forge-card', 'convert-marks', 'backtrace'].includes(b.pending.type);
  const handHtml = b.hand.length ? b.hand.map(inst => { const d = RL_CARDS[inst.id]; const cost = rlCardCost(inst, b); const blocked = b.pending ? false : !rlCanPlay(inst, b); const cls = [`rl-handcard`, blocked ? 'is-unplayable' : '', inst.sealed ? 'is-sealed' : '', pendingCards ? 'is-pickable' : '', inst.uid === b.selectedCardUid ? 'is-selected' : ''].filter(Boolean).join(' '); const action = b.pending ? 'pick-hand' : 'play'; return `<div class="${cls}" role="button" tabindex="0" data-act="rl" data-rl="${action}" data-uid="${inst.uid}" aria-label="${esc(d.name)}，${cost} 能量，${esc(d.desc)}">${rlCardMarkup(inst, hero, { cost, cls: inst.bonus || inst.marks ? 'has-upgrade' : '' })}</div>`; }).join('') : '<div class="rl-hand-empty">手牌为空 · 结束回合等待下一轮</div>';
  let statuses = `${b.block ? `<span class="rl-status shield">◈ 护盾 ${b.block}</span>` : ''}${b.steam ? `<span class="rl-status steam">♨ 蒸汽 ${b.steam}</span>` : ''}${b.rockShell ? `<span class="rl-status rock">◆ 岩壳 ${b.rockShell}</span>` : ''}${b.vulnerable ? `<span class="rl-status bad">易伤 ${b.vulnerable}</span>` : ''}${b.dot ? `<span class="rl-status bad">持续伤害 ${b.dot}</span>` : ''}${b.tempEnergy ? `<span class="rl-status temp">+${b.tempEnergy} 临时能量</span>` : ''}`;
  const nextAtkCut = Math.max(0, (Number(b.nextAttackDiscount) || 0) + (Number(b.turnFlags && b.turnFlags.nextAttackDiscount) || 0));
  if (nextAtkCut) statuses += '<span class="rl-status attackcut">下一张攻击牌 −' + nextAtkCut + ' 费</span>';
  const notes = (b.log || []).slice(-2).map(x => `<div>${esc(x)}</div>`).join('');
  const content = `<div class="rl-battle${et ? ' is-enemy-turn' : ''}${hitNow ? ' is-impact' : ''}" style="--rl-bg:url('/assets/home-diorama/${bg}.jpg')"><div class="rl-battle-shade" aria-hidden="true"></div>${turnBanner}<section class="rl-arena"><div class="rl-player-battle ${playerReaction}" data-act="rl" data-rl="inspect-unit" data-side="self" title="点击查看详细数值与状态">${impactHtml}<div class="rl-player-figure"><div class="rl-pixel-slot rl-pixel-hero-slot" data-pixel-slot="hero:${esc(hero.id)}"><img class="rl-pixel-fallback" src="${esc(rlHeroAvatar(hero))}" alt="${esc(hero.name)}"></div><span class="rl-player-ground"></span></div><div class="rl-player-battle-copy"><div class="rl-b-name">${esc(hero.name)}</div><div class="rl-b-hpbar"><i style="width:${hpPct}%"></i><span>♥ ${run.hp} / ${run.maxHp}</span></div><div class="rl-statusline">${statuses}</div>${rlBattleSkillHtml(st)}</div></div><div class="rl-vs-mark" aria-hidden="true">✦</div><div class="rl-enemy-row">${enemyHtml}</div></section><div class="rl-notes">${notes}</div><section class="rl-hand-dock"><div class="rl-hand-tools"><div class="rl-pile-pair"><button type="button" data-act="rl" data-rl="view-draw">抽牌堆 <b>${b.drawPile.length}</b></button><button type="button" data-act="rl" data-rl="view-discard">弃牌堆 <b>${b.discardPile.length}</b></button></div><button type="button" class="rl-endturn${et ? ' is-busy' : ''}" data-act="rl" data-rl="endturn"${et ? ' disabled' : ''}>${et ? '敌方行动中' : '结束回合'} <small>${et ? 'ENEMY TURN' : 'END TURN'}</small></button></div><div class="rl-hand-row"><div class="rl-energy ${b.tempEnergy ? 'has-temp' : ''}" aria-label="当前能量 ${b.energy}，上限 ${b.energyMax}"><span class="rl-energy-ico">⚡</span><b>${b.energy}</b><small>/${b.energyMax}</small><em>能量</em></div><div class="rl-hand-scroll"><div class="rl-hand">${handHtml}</div></div></div><div class="rl-hand-caption">${et ? '敌方行动中 · 观看动画，结束后自动轮到你' : b.observe ? '先完成观星' : pendingCards || b.pending || b.skillChoice ? '按上方提示选择目标或手牌' : '拖动 / 点击攻击牌瞄准敌人 · 点击英雄或敌人看详细状态'}</div></section>${rlPendingBannerHtml(b)}${b.skillChoice ? rlSkillChoiceHtml() : ''}${b.observe ? rlObserveHtml(b, hero) : ''}</div>`;
  return rlScreenHtml(st, content, 'rl-battle-page');
}
// ------------------------------------------------------------------ reward, event & shop views
function rlBossClearRecovery(run, floor) {
  const ratio = (Number(floor) || 0) < 4 ? 1 : 0.5, before = run.hp;
  const healed = Math.min(run.maxHp - run.hp, Math.max(0, Math.round(run.maxHp * ratio)));
  run.hp += healed;
  return { ratio, before, amount: healed, after: run.hp };
}
function rlChooseBossBoon(kind) {
  const st = rlEnsure(), rw = st.reward, run = st.run; if (!rw || rw.kind !== 'boss' || !run || rw.bossBoon) return;
  if (kind === 'hp') { run.maxHp += 10; run.hp = Math.min(run.maxHp, run.hp + 10); rw.bossBoon = 'hp'; rlBLog('层主祝福：生命上限 +10，并回复 10 点生命。'); }
  else if (kind === 'energy') { run.energyCap = (Number(run.energyCap) || 3) + 1; rw.bossBoon = 'energy'; rlBLog('层主祝福：能量槽 +1（每回合能量上限 ' + run.energyCap + '）。'); }
  else return;
  const recovery = rlBossClearRecovery(run, rw.floor != null ? rw.floor : run.floor); rw.bossHeal = recovery;
  rlBLog('章节恢复：回复 ' + recovery.amount + ' 点生命（最大生命的 ' + Math.round(recovery.ratio * 100) + '%）；当前 ' + run.hp + '/' + run.maxHp + '。');
  st.message = '层主祝福已生效 · 章节恢复 ' + recovery.amount + ' 点生命';
  rlSave(); render();
}
function rlRewardView(st) {
  const rw = st.reward, run = st.run, hero = rlHero(run.heroId); if (!rw) return rlMapView(st);
  const cards = rw.cards.map((id, i) => { const inst = { uid: 'reward' + i, id, bonus: 0, marks: 0 }; return `<button type="button" class="rl-reward-choice" data-act="rl" data-rl="reward-card" data-index="${i}" aria-label="选择卡牌 ${esc(RL_CARDS[id].name)}">${rlCardMarkup(inst, hero, { cost: RL_CARDS[id].cost })}<span class="rl-reward-label">选择</span></button>`; }).join('');
  const isBoss = rw.kind === 'boss';
  const dialogue = isBoss ? rlChapterDialogueHtml(rw.floor != null ? rw.floor : run.floor, 'clear') : '';
  const rewardLine = `<p class="rl-reward-sub">获得 <b class="rl-gold">◆ ${rw.gold} 金币</b>${rw.relic ? ` · <span class="rl-reward-relic">${rlRelicIcon(rw.relic)}<b>${esc(rlRelic(rw.relic).name)}</b></span>` : ''}</p>`;
  if (isBoss && !rw.bossBoon) {
    const cur = Number(run.energyCap) || 3;
    const content = `<section class="rl-reward-page rl-boss-bless-page"><div class="rl-reward-burst" aria-hidden="true">✦</div><div class="rl-eyebrow">LAYER LORD DEFEATED</div><h1>层主已陨</h1><p class="rl-reward-sub">获得 <b class="rl-gold">◆ ${rw.gold} 金币</b>${rw.relic ? ` · <span class="rl-reward-relic">${rlRelicIcon(rw.relic)}<b>${esc(rlRelic(rw.relic).name)}</b></span>` : ''}</p>${dialogue}<div class="rl-boss-boons"><button type="button" class="rl-boss-boon" data-act="rl" data-rl="boss-boon" data-boon="hp"><small>生命祝福</small><b>生命上限 +10</b><span>同时回复 10 点生命。随后按章节结算 Boss 净化：前四章回满，之后回复最大生命的 50%。</span></button><button type="button" class="rl-boss-boon" data-act="rl" data-rl="boss-boon" data-boon="energy"><small>能量祝福</small><b>能量槽 +1</b><span>每回合能量上限永久增加 1 点（当前 ${cur} → ${cur + 1}）。之后同样结算章节恢复。</span></button></div><p class="rl-reward-prompt">选择一项层主祝福后，再领取本层卡牌奖励。</p></section>`;
    return rlScreenHtml(st, content, 'rl-reward-screen');
  }
  const boonName = rw.bossBoon === 'hp' ? '生命上限 +10' : rw.bossBoon === 'energy' ? '能量槽 +1' : '';
  const boonRecap = isBoss ? `<div class="rl-boss-boon-result"><b>层主祝福：${boonName}</b>${rw.bossHeal ? `<span>章节恢复 ${rw.bossHeal.amount} 点生命（${Math.round(rw.bossHeal.ratio * 100)}%）· 当前生命 ${rw.bossHeal.after}/${run.maxHp}</span>` : ''}</div>` : '';
  const content = `<section class="rl-reward-page"><div class="rl-reward-burst" aria-hidden="true">✦</div><div class="rl-eyebrow">${isBoss ? 'LAYER LORD DEFEATED' : rw.kind === 'elite' ? 'ELITE VANQUISHED' : 'BATTLE VICTORY'}</div><h1>战斗胜利</h1>${rewardLine}${boonRecap}${dialogue}<p class="rl-reward-prompt">选择一张牌加入你的牌组，或跳过本次奖励。</p><div class="rl-reward-grid">${cards}</div><div class="rl-reward-actions"><button type="button" class="rl-skip-btn" data-act="rl" data-rl="reward-skip">跳过奖励</button></div></section>`;
  return rlScreenHtml(st, content, 'rl-reward-screen');
}
function rlEventView(st) {
  const ev = st.event; if (!ev) return rlMapView(st); const def = ev.def;
  const opts = def.choices.map((o, i) => `<button type="button" class="rl-event-option" data-act="rl" data-rl="event-choice" data-index="${i}" ${ev.done ? 'disabled' : ''}><span><b>${esc(o.label)}</b><small>${esc(o.hint || '')}</small></span><i>→</i></button>`).join('');
  const content = `<section class="rl-event-page"><div class="rl-event-card"><div class="rl-event-icon" aria-hidden="true">${esc(def.icon || '?')}</div><div class="rl-eyebrow">ENCOUNTER · 奇遇</div><h1>${esc(def.title)}</h1><p class="rl-event-text">${esc(def.text)}</p><div class="rl-event-options">${opts}</div>${ev.done ? `<div class="rl-event-result"><b>结果</b><span>${esc(ev.result)}</span></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="event-continue">收下这段经历 · 继续攀登 →</button>` : ''}</div></section>`;
  return rlScreenHtml(st, content, 'rl-event-screen');
}
function rlShopView(st) {
  const sh = st.shop, run = st.run, hero = rlHero(run.heroId); if (!sh) return rlMapView(st);
  const cards = sh.cards.map((x, i) => { const inst = { uid: 'shop' + i, id: x.id, bonus: 0, marks: 0 }; return `<div class="rl-shop-offer ${x.sold ? 'is-sold' : ''}">${rlCardMarkup(inst, hero, { cost: RL_CARDS[x.id].cost })}<button type="button" class="rl-buy-btn" data-act="rl" data-rl="shop-buy-card" data-index="${i}" ${x.sold ? 'disabled' : ''}>${x.sold ? '已售出' : '◆ ' + x.price}</button></div>`; }).join('');
  const relic = sh.relic ? `<div class="rl-shop-relic ${sh.relic.sold ? 'is-sold' : ''}"><div class="rl-shop-relic-ico">${rlRelicIcon(sh.relic.id)}</div><div><b>${esc(rlRelic(sh.relic.id).name)}</b><span>${esc(rlRelic(sh.relic.id).desc)}</span><small>${esc(rlRelic(sh.relic.id).rarity || '')}遗物</small></div><button type="button" class="rl-buy-btn" data-act="rl" data-rl="shop-buy-relic" ${sh.relic.sold ? 'disabled' : ''}>${sh.relic.sold ? '已售出' : '◆ ' + sh.relic.price}</button></div>` : '';
  const content = `<section class="rl-shop-page"><div class="rl-shop-head"><div><div class="rl-eyebrow">TRAVELING MERCHANT</div><h1>时隙商人</h1><p>「你带来的金币，或许能换走一段命运。」</p><p class="rl-shop-inflation">层数越深，商人越贵：本层物价 <b>+${Math.max(0, Math.round(Number(sh.markupPct) || 0))}%</b>（每层 +10%）</p></div><div class="rl-shop-gold">持有 <b>◆ ${run.gold}</b></div></div><div class="rl-shop-cards">${cards}</div>${relic}<div class="rl-shop-service"><div><b>移除一张牌</b><span>◆ ${sh.removePrice} · 本商店限一次</span></div><button type="button" class="rl-buy-btn" data-act="rl" data-rl="shop-remove" ${sh.removeUsed ? 'disabled' : ''}>${sh.removeUsed ? '已使用' : '选择要移除的牌'}</button></div><div class="rl-shop-actions"><button type="button" class="rl-next-btn" data-act="rl" data-rl="shop-leave">离开商店 · 继续攀登 →</button></div></section>`;
  return rlScreenHtml(st, content, 'rl-shop-screen');
}
function rlRemoveView(st) {
  const run = st.run, hero = rlHero(run.heroId); if (!st.shop) return rlShopView(st);
  const cards = run.deck.map(inst => `<button type="button" class="rl-deck-choice" data-act="rl" data-rl="remove-card-pick" data-uid="${inst.uid}">${rlCardMarkup(inst, hero, { cost: RL_CARDS[inst.id].cost })}</button>`).join('');
  const content = `<section class="rl-library-page"><div class="rl-library-head"><div><div class="rl-eyebrow">REMOVE A CARD</div><h1>移除一张牌</h1><p>选择一张牌永久移出本局牌组，价格 ${st.shop.removePrice} 金币。</p></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="remove-back">← 返回商店</button></div><div class="rl-deck-grid">${cards}</div></section>`;
  return rlScreenHtml(st, content, 'rl-remove-screen');
}
function rlForgeView(st) {
  const run = st.run, hero = rlHero(run.heroId); const cards = run.deck.filter(inst => (RL_CARDS[inst.id] || {}).kind === 'attack').map(inst => `<button type="button" class="rl-forge-choice" data-act="rl" data-rl="forge-pick" data-uid="${inst.uid}">${rlCardMarkup(inst, hero, { cost: RL_CARDS[inst.id].cost })}<span class="rl-forge-plus">⚒ 选择锻造</span></button>`).join('');
  const content = `<section class="rl-library-page"><div class="rl-library-head"><div><div class="rl-eyebrow">FORGE · +2 伤害</div><h1>锻造台</h1><p>选择一张攻击牌，本局永久 +2 伤害${rlHasRelic('rl_r2_whetstone') ? '（磨刀石：额外 +1）' : ''}。</p></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="forge-cancel">← 返回</button></div><div class="rl-deck-grid">${cards || '<div class="rl-empty-note">牌组里没有攻击牌。</div>'}</div></section>`;
  return rlScreenHtml(st, content, 'rl-forge-screen');
}
function rlRestView(st) {
  const run = st.run; const heal = rlRestHealAmount(run);
  const content = `<section class="rl-rest-page"><div class="rl-rest-card"><div class="rl-rest-fire" aria-hidden="true">♨</div><div class="rl-eyebrow">REST SITE · BOSS PREP</div><h1>营火旁</h1><p>炉火在Boss的阴影前亮起。你可以在这里喘口气，也可以把武器再磨利一分。</p><div class="rl-rest-options"><button type="button" class="rl-rest-option" data-act="rl" data-rl="rest-heal"><b>休息</b><span>回复 ${heal} 点生命（最大生命 40%${rlHasRelic('rl_r2_food') ? '，干粮包 +20%' : ''}）</span></button><button type="button" class="rl-rest-option" data-act="rl" data-rl="rest-forge"><b>锻造</b><span>选择一张攻击牌，永久 +2 伤害</span></button></div></div></section>`;
  return rlScreenHtml(st, content, 'rl-rest-screen');
}
function rlSaveView(st) {
  const content = `<section class="rl-save-page"><div class="rl-save-card"><div class="rl-save-icon">▣</div><div class="rl-eyebrow">FLOOR 04 · AUTOSAVE</div><h1>存档点</h1><p>第 4 层的选择已被记录。当前牌组、遗物、金币与生命状态都已写入本机存档；离开后可从「继续上次爬塔」回来。</p><div class="rl-save-stats"><span>♥ ${st.run.hp}/${st.run.maxHp}</span><span>◆ ${st.run.gold}</span><span>牌组 ${st.run.deck.length}</span><span>遗物 ${st.run.relics.length}</span></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="back-to-map">继续攀登 →</button></div></section>`;
  return rlScreenHtml(st, content, 'rl-save-screen');
}
function rlDeckView(st) {
  const run = st.run, hero = rlHero(run.heroId); const cards = run.deck.slice().sort((a, b) => (RL_CARDS[a.id].cost || 0) - (RL_CARDS[b.id].cost || 0) || RL_CARDS[a.id].name.localeCompare(RL_CARDS[b.id].name, 'zh')).map(inst => `<div class="rl-deck-static">${rlCardMarkup(inst, hero, { cost: RL_CARDS[inst.id].cost })}</div>`).join('');
  const content = `<section class="rl-library-page"><div class="rl-library-head"><div><div class="rl-eyebrow">DECK · ${run.deck.length} CARDS</div><h1>牌组</h1><p>每回合 3 点能量，抽 5 张牌，回合结束弃掉手牌。能量不足的牌会变暗。</p></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="back">← 返回</button></div><div class="rl-deck-grid">${cards}</div></section>`;
  return rlScreenHtml(st, content, 'rl-deck-screen');
}
function rlRelicsView(st) {
  const run = st.run; const items = run.relics.map(id => { const r = rlRelic(id); return `<div class="rl-relic-card"><span class="rl-relic-ico">${rlRelicIcon(id)}</span><div><div class="rl-eyebrow">${esc(r.rarity || '遗物')}</div><h3>${esc(r.name)}</h3><p>${esc(r.desc)}</p></div></div>`; }).join('');
  const content = `<section class="rl-library-page"><div class="rl-library-head"><div><div class="rl-eyebrow">RELICS · ${run.relics.length}</div><h1>遗物</h1><p>遗物不占牌组位置，在一局内持续生效。</p></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="back">← 返回</button></div><div class="rl-relic-grid">${items}</div></section>`;
  return rlScreenHtml(st, content, 'rl-relics-screen');
}
function rlSpireResultHtml(st) {
  const sr = st && st.spireResult; if (!sr) return '';
  const win = sr.result === 'win', pending = sr.status === 'sending', failed = sr.status === 'error';
  let title, line;
  if (win) {
    title = '时隙尖塔 · 通关记录';
    if (pending) line = '正在记录通关次数与成就…';
    else if (failed) line = '通关记录失败：' + esc(sr.error || '请求失败');
    else line = `第 <b>${Number(sr.spireClears) || 0}</b> 次通关${sr.firstClear ? ' · 首次解锁成就【尖塔登顶】' : ''} · 随从旁的通关徽章已更新`;
  } else {
    title = '时隙尖塔 · 陨落结算';
    if (pending) line = '正在结算账号金币…';
    else if (failed) line = '账号金币结算失败：' + esc(sr.error || '请求失败');
    else if ((Number(sr.floor) || 1) <= 1) line = '第 1 层陨落不发放死亡金币；每深入一层 +200 账号金币。';
    else line = `从第 <b>${Number(sr.floor) || 1}</b> 层陨落：获得 <b>◆ ${Number(sr.coins) || 0}</b> 账号金币 · 当前余额 ◆ ${Number(S.user && S.user.coins) || 0}`;
  }
  const retry = failed ? ` <button type="button" class="rl-account-result-retry" data-act="rl" data-rl="spire-result-retry">重试${win ? '记录' : '领取'}</button>` : '';
  return `<div class="rl-account-result ${win ? 'is-win' : 'is-loss'} is-${esc(sr.status || '')}"><span class="rl-account-result-icon" aria-hidden="true">${win ? '✦' : '◆'}</span><div><b>${title}</b><p>${line}${retry}</p><small>${win ? '七层全通记 1 次通关 · 徽章记录在“我的展柜”和“收藏”的随从旁。' : '死亡金币按层数发放：第 1 层 0，每多 1 层 +200（账号金币，直接到账）。'}</small></div></div>`;
}
function rlGameoverView(st) {
  const run = st.run, hero = run ? rlHero(run.heroId) : null;
  const content = `<section class="rl-end-page"><div class="rl-end-emblem">✝</div><div class="rl-eyebrow">THE SPIRE REMEMBERS</div><h1>攀登止步</h1><p>${hero ? esc(hero.name) + ' 的生命在 ' + esc(FLOOR_NAMES[run.floor]) + ' 归零。' : '这次攀登已经结束。'}</p>${run ? `<div class="rl-end-stats"><span>抵达 ${run.floor + 1} / 7 层</span><span>击败 ${run.stats.killed || 0} 名敌人</span><span>打出 ${run.stats.cardsPlayed || 0} 张牌</span><span>遗物 ${run.relics.length}</span></div>` : ''}${rlSpireResultHtml(st)}<div class="rl-end-actions"><button type="button" class="rl-next-btn" data-act="rl" data-rl="retry-run">${hero ? '以 ' + esc(hero.name) + ' 再登一次' : '重新开始'}</button><button type="button" class="rl-next-btn ghost" data-act="rl" data-rl="to-select">重新选择英雄</button></div></section>`;
  return rlScreenHtml(st, content, 'rl-gameover-screen');
}
function rlCodexRoleTags(d) {
  const text = String((d && d.desc) || '').replace(/\s+/g, '');
  const tags = [];
  if (/造成.*伤害/.test(text)) tags.push('damage');
  if (d.kind === 'defend' || /获得\d+点护盾|失去\d+点护盾/.test(text)) tags.push('guard');
  if (/抽\d+张牌/.test(text)) tags.push('draw');
  if (/能量|费用|蒸汽/.test(text)) tags.push('energy');
  if (/回复\d+点生命/.test(text)) tags.push('heal');
  if (/易伤|下一[次张]攻击伤害|随机弃|弃置敌人一张随机牌|搅乱|负面/.test(text)) tags.push('debuff');
  if (/刻痕/.test(text)) tags.push('marks');
  if (/下一[张次]|结算两次|本回合.*攻击牌伤害|本回合.*击杀|本关卡|每击败一名/.test(text)) tags.push('combo');
  return tags;
}
function rlCodexQueryCards(opts) {
  opts = opts || {};
  const kindOrder = { attack: 0, defend: 1, skill: 2, resource: 3 };
  const kind = RL_CODEX_KINDS.some(o => o.id === opts.kind) ? opts.kind : 'all';
  const role = RL_CODEX_ROLES.some(o => o.id === opts.role) ? opts.role : 'all';
  const sort = RL_CODEX_SORTS.some(o => o.id === opts.sort) ? opts.sort : 'costAsc';
  const byName = (a, b) => RL_CARDS[a].name.localeCompare(RL_CARDS[b].name, 'zh-Hans-CN');
  const ids = Object.keys(RL_CARDS).filter(id => {
    const d = RL_CARDS[id];
    if (kind !== 'all' && d.kind !== kind) return false;
    if (role !== 'all' && !rlCodexRoleTags(d).includes(role)) return false;
    return true;
  });
  return ids.sort((a, b) => {
    if (sort === 'name') return byName(a, b);
    const ca = Number(RL_CARDS[a].cost) || 0, cb = Number(RL_CARDS[b].cost) || 0;
    if (ca !== cb) return sort === 'costDesc' ? cb - ca : ca - cb;
    return (kindOrder[RL_CARDS[a].kind] ?? 9) - (kindOrder[RL_CARDS[b].kind] ?? 9) || byName(a, b);
  });
}
function rlCodexOptions(list, selected) {
  return list.map(o => `<option value="${esc(o.id)}"${o.id === selected ? ' selected' : ''}>${esc(o.label)}</option>`).join('');
}
function rlCodexView(st) {
  const hero = st.run ? rlHero(st.run.heroId) : rlHero(st.selectedHero);
  const kind = RL_CODEX_KINDS.some(o => o.id === st.codexKind) ? st.codexKind : 'all';
  const role = RL_CODEX_ROLES.some(o => o.id === st.codexRole) ? st.codexRole : 'all';
  const sort = RL_CODEX_SORTS.some(o => o.id === st.codexSort) ? st.codexSort : 'costAsc';
  const allCardIds = Object.keys(RL_CARDS);
  const cardIds = rlCodexQueryCards({ kind, role, sort });
  const cards = cardIds.map(id => { const d = RL_CARDS[id]; const inst = { uid: 'codex_' + id, id, bonus: 0, marks: 0 }; return `<article class="rl-codex-card" data-card-kind="${esc(d.kind)}" data-card-role="${esc(rlCodexRoleTags(d).join(' '))}" data-card-cost="${Number(d.cost) || 0}">${rlCardMarkup(inst, hero, { cost: d.cost })}<div class="rl-codex-copy"><b>${esc(d.name)}</b><span>${esc(d.typeLabel || d.kind)} · ${d.cost} 费</span></div></article>`; }).join('');
  const decks = RL_HEROES.map(h => { const cv = rlHeroCiv(h); return `<details class="rl-codex-deck" style="--rl-civ:${cv.color || '#e7b866'}"><summary><img src="${esc(rlHeroArt(h))}" alt=""><b>${esc(h.name)}</b><span>${esc(cv.name || h.civ)} · ${h.deck.length} 张 · ${esc(h.skill.name)}</span></summary><p>${esc(h.skill.desc)}</p><div class="rl-codex-decklist">${esc(rlCountNames(h.deck))}</div></details>`; }).join('');
  const active = kind !== 'all' || role !== 'all';
  const tools = `<div class="rl-codex-tools" role="search" aria-label="卡牌图鉴筛选和费用排序"><label><span>类型筛选</span><select id="rl-codex-kind" aria-label="按卡牌类型筛选">${rlCodexOptions(RL_CODEX_KINDS, kind)}</select></label><label><span>功能筛选</span><select id="rl-codex-role" aria-label="按卡牌功能筛选">${rlCodexOptions(RL_CODEX_ROLES, role)}</select></label><label><span>费用排序</span><select id="rl-codex-sort" aria-label="按卡牌费用排序">${rlCodexOptions(RL_CODEX_SORTS, sort)}</select></label><span class="rl-codex-result" role="status" aria-live="polite">显示 <b>${cardIds.length}</b> / ${allCardIds.length} 张</span>${active ? '<button type="button" class="rl-codex-reset" data-act="rl" data-rl="codex-reset">重置筛选</button>' : ''}</div>`;
  const countLabel = active ? `${cardIds.length} / ${allCardIds.length} 张` : `${allCardIds.length} 张`;
  const content = `<section class="rl-library-page rl-codex-page"><div class="rl-library-head"><div><div class="rl-eyebrow">SPIRE CODEX · 时隙尖塔专属</div><h1>时隙尖塔图鉴</h1><p>${allCardIds.length} 张时隙尖塔专属卡牌，以及 ${RL_HEROES.length} 位登塔者的初始牌组。攻击牌基础伤害为常规牌的 2 倍，费用按卡面标注（0–4 费）；易伤每层 +5%。</p></div><button type="button" class="rl-next-btn" data-act="rl" data-rl="back">← 返回</button></div>${tools}<section class="rl-codex-section"><div class="rl-codex-title"><h2>全卡牌图鉴</h2><span>${countLabel}</span></div>${cardIds.length ? `<div class="rl-codex-grid">${cards}</div>` : '<div class="empty-note">当前筛选条件下没有卡牌。调整功能筛选或点击“重置筛选”查看全部。</div>'}</section><section class="rl-codex-section"><div class="rl-codex-title"><h2>时隙尖塔专属卡组</h2><span>${RL_HEROES.length} 位英雄 · 初始 10 张</span></div><div class="rl-codex-decks">${decks}</div></section></section>`;
  return rlScreenHtml(st, content, 'rl-codex-screen');
}
function rlVictoryView(st) {
  const run = st.run, hero = run ? rlHero(run.heroId) : null;
  const content = `<section class="rl-end-page rl-victory-page"><div class="rl-end-emblem">✦</div><div class="rl-eyebrow">THE SPIRE IS SILENT</div><h1>尖塔已寂</h1><p>${hero ? esc(hero.name) + ' 穿过了七层试炼，击败了原初静默。' : '你完成了七层试炼。'}</p>${run ? rlChapterDialogueHtml(run.floor, 'clear') : ''}${run ? `<div class="rl-end-stats"><span>旅程「${esc(run.name || '无名之旅')}」</span><span>七层全通</span><span>击败 ${run.stats.killed || 0} 名敌人</span><span>打出 ${run.stats.cardsPlayed || 0} 张牌</span><span>遗物 ${run.relics.length}</span></div>` : ''}${rlSpireResultHtml(st)}<div class="rl-end-actions"><button type="button" class="rl-next-btn" data-act="rl" data-rl="to-select">返回登塔准备</button><button type="button" class="rl-next-btn ghost" data-act="rl" data-rl="exit">退出</button></div></section>`;
  return rlScreenHtml(st, content, 'rl-victory-screen');
}
// ------------------------------------------------------------------ dispatcher & lifecycle
function rlView() {
  const st = rlEnsure();
  if (st.atMenu) return rlStartView(st);
  if (!st.run && st.screen !== 'select' && st.screen !== 'codex') { st.screen = 'select'; }
  if (st.screen === 'codex') return rlCodexView(st);
  if (st.screen === 'battle' && st.battle) return rlBattleView(st);
  if (st.screen === 'reward' && st.reward) return rlRewardView(st);
  if (st.screen === 'event' && st.event) return rlEventView(st);
  if (st.screen === 'shop' && st.shop) return rlShopView(st);
  if (st.screen === 'remove-card' && st.shop) return rlRemoveView(st);
  if (st.screen === 'forge') return rlForgeView(st);
  if (st.screen === 'rest') return rlRestView(st);
  if (st.screen === 'save') return rlSaveView(st);
  if (st.screen === 'deck') return rlDeckView(st);
  if (st.screen === 'relics') return rlRelicsView(st);
  if (st.screen === 'map' && st.run && st.run.map) return rlMapView(st);
  if (st.screen === 'gameover') return rlGameoverView(st);
  if (st.screen === 'victory') return rlVictoryView(st);
  if (!st.run || st.screen === 'select') return rlSelectView(st);
  rlEnterFloor(st); return rlMapView(st);
}
function rlGoHome() { rlEndAim(); if(window.RL_ANORMAL_VFX) window.RL_ANORMAL_VFX.clear(); S.view = 'home'; S.nav = 'home'; S.homeStage = 'root'; S.homeSelectedCiv = null; S.rl = S.rl || null; S.modal = null; render(); scrollPageToTop(); }
function rlOpen() {
  const st = rlEnsure();
  if (st.run && (st.run.dead || st.run.cleared)) {
    const finishedId = st.run.id;
    st.run = null; st.battle = null; st.reward = null; st.event = null; st.shop = null; st.forge = null; st.rest = null; st.spireResult = null; st.log = []; st.screen = 'select';
    if (finishedId) rlDeleteArchiveRun(finishedId);
    rlSave();
  }
  S.view = 'rl'; S.nav = 'rl'; S.modal = null; st.atMenu = true; st.loadOpen = false; render(); scrollPageToTop();
}
function rlAction(el) {
  const st = rlEnsure(); const act = el.dataset.rl; if (!act) return;
  const bnow = st.battle; if (bnow && bnow.turnPhase === 'enemy' && ['play','pick-hand','cancel-pending','skill','scale','observe-pick','endturn'].includes(act)) { toast('敌方行动中，请稍候…', 'info'); return; }
  if (rlAim && act !== 'target' && act !== 'play') rlEndAim();
  if (act === 'inspect-unit') { const b = st.battle; if (!b) return; b.unitInfo = { side: 'self' }; rlSave(); render(); return; }
  if (act === 'close-unit-info') { const b = st.battle; if (b && b.unitInfo) { b.unitInfo = null; rlSave(); render(); } return; }
  if (act === 'unit-info-panel') return;
  if (act === 'enter') { rlOpen(); return; }
  if (act === 'home') { rlSave(); rlGoHome(); return; }
  if (act === 'codex') { const fromMenu = !!st.atMenu; if (st.screen !== 'codex') { st.backTo = fromMenu ? 'menu' : st.screen; st.screen = 'codex'; } st.atMenu = false; rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'codex-reset') { st.codexKind = 'all'; st.codexRole = 'all'; st.codexSort = 'costAsc'; rlSave(); render(); return; }
  if (act === 'new-game') { if (st.run) rlSave(); st.run = null; st.battle = null; st.reward = null; st.event = null; st.shop = null; st.forge = null; st.rest = null; st.atMenu = false; st.loadOpen = false; st.screen = 'select'; st.message = ''; rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'resume-current') { if (!st.run) return; st.atMenu = false; st.loadOpen = false; rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'toggle-load') { st.loadOpen = !st.loadOpen; render(); return; }
  if (act === 'load-archive') { rlLoadArchive(el.dataset.id); return; }
  if (act === 'to-title') { st.atMenu = true; st.loadOpen = false; rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'save-run') { rlSave(); st.message = '已保存当前进度。'; toast('已保存当前进度', 'success'); render(); return; }
  if (act === 'exit') { st.exitOpen = true; rlSave(); render(); return; }
  if (act === 'exit-cancel') { st.exitOpen = false; rlSave(); render(); return; }
  if (act === 'exit-confirm') { st.exitOpen = false; rlSave(); rlGoHome(); return; }
  if (act === 'pick-hero') { st.selectedHero = el.dataset.hero || 'zhudi'; rlSave(); render(); return; }
  if (act === 'start-run') { S.view = 'rl'; S.nav = 'rl'; rlStartRun(st.selectedHero || 'zhudi'); rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'continue-run') { if (st.run) { st.screen = st.run.map ? 'map' : 'select'; rlSave(); render(); scrollPageToTop(); } return; }
  if (act === 'to-select') { st.run = null; st.battle = null; st.reward = null; st.event = null; st.shop = null; st.forge = null; st.rest = null; st.screen = 'select'; st.atMenu = true; st.message = ''; rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'retry-run') { const id = st.run ? st.run.heroId : st.selectedHero; rlStartRun(id); rlSave(); render(); scrollPageToTop(); return; }
  if (act === 'node') { rlEnterNode(el.dataset.id); return; }
  if (act === 'deck') { if (!st.run) return; if (st.screen !== 'deck') st.backTo = st.screen; st.screen = 'deck'; rlSave(); render(); window.scrollTo(0, 0); return; }
  if (act === 'relics') { if (!st.run) return; if (st.screen !== 'relics') st.backTo = st.screen; st.screen = 'relics'; rlSave(); render(); window.scrollTo(0, 0); return; }
  if (act === 'back') { if (st.backTo === 'menu') { st.backTo = null; st.screen = st.run ? 'map' : 'select'; st.atMenu = true; rlSave(); render(); window.scrollTo(0, 0); return; } st.screen = st.backTo || 'map'; st.backTo = null; rlSave(); render(); window.scrollTo(0, 0); return; }
  if (act === 'back-to-map') { st.screen = 'map'; rlSave(); render(); return; }
  if (act === 'play') { rlPlayOrAim(el.dataset.uid); return; }
  if (act === 'pick-hand') { rlPendingCard(el.dataset.uid); return; }
  if (act === 'cancel-pending') { rlPendingCancel(); return; }
  if (act === 'skill') { rlUseSkill(); return; }
  if (act === 'scale') { rlSkillChoiceChoose(Number(el.dataset.sign) || 1); return; }
  if (act === 'target') { rlChooseEnemyTarget(el.dataset.uid); return; }
  if (act === 'observe-pick') { rlObservePick(el.dataset.uid); return; }
  if (act === 'endturn') { rlEndTurn(); return; }
  if (act === 'view-draw' || act === 'view-discard') { const b = rlB(); if (b) toast(act === 'view-draw' ? '抽牌堆剩余 ' + b.drawPile.length + ' 张牌。' : '弃牌堆有 ' + b.discardPile.length + ' 张牌。', 'info'); return; }
  if (act === 'boss-boon') { rlChooseBossBoon(el.dataset.boon); return; }
  if (act === 'spire-result-retry') { const sr = st.spireResult; if (!sr || !st.run || sr.status === 'sending') return; rlSubmitSpireResult(st, sr.result); render(); return; }
  if (act === 'reward-card') { rlTakeReward(Number(el.dataset.index)); return; }
  if (act === 'reward-skip') { rlTakeReward(-1); return; }
  if (act === 'event-choice') { rlEventChoose(Number(el.dataset.index)); return; }
  if (act === 'event-continue') { st.event = null; st.screen = 'map'; rlSave(); render(); return; }
  if (act === 'shop-buy-card') { rlShopBuy('card', Number(el.dataset.index)); return; }
  if (act === 'shop-buy-relic') { rlShopBuy('relic'); return; }
  if (act === 'shop-remove') { if (!st.shop) return; if (st.shop.removeUsed) { toast('本商店的移除服务已经使用过。', 'error'); return; } if (st.run.gold < st.shop.removePrice) { toast('金币不足。', 'error'); return; } st.screen = 'remove-card'; rlSave(); render(); window.scrollTo(0, 0); return; }
  if (act === 'remove-card-pick') { rlDoRemoveCard(el.dataset.uid); return; }
  if (act === 'remove-back') { st.screen = 'shop'; rlSave(); render(); window.scrollTo(0, 0); return; }
  if (act === 'shop-leave') { rlShopLeave(); return; }
  if (act === 'rest-heal') { rlRestHeal(); return; }
  if (act === 'rest-forge') { rlRestForge(); return; }
  if (act === 'forge-pick') { rlForgePick(el.dataset.uid); return; }
  if (act === 'forge-cancel') { const from = st.forge && st.forge.from; st.forge = null; if (from === 'rest') st.screen = 'rest'; else { st.event = null; st.screen = 'map'; } rlSave(); render(); return; }
  if (act === 'back') { if (st.backTo === 'menu') { st.backTo = null; st.screen = st.run ? 'map' : 'select'; st.atMenu = true; rlSave(); render(); return; } st.screen = st.backTo || 'map'; st.backTo = null; rlSave(); render(); return; }
  if (act === 'rest-cancel') { st.rest = null; st.screen = 'map'; rlSave(); render(); return; }
}
function rlUnitKeydown(e) {
  if (e.key === 'Escape' && typeof S !== 'undefined' && S.view === 'rl' && S.rl && S.rl.battle && S.rl.battle.unitInfo && !rlAim) {
    S.rl.battle.unitInfo = null; rlSave(); render(); e.preventDefault(); e.stopPropagation();
  }
}
function rlPlacePromptBanner() {
  if(typeof S==='undefined'||S.view!=='rl') return;
  const banner=document.querySelector('.rl-pending,.rl-skill-choice'); if(!banner) return;
  const anchor=document.querySelector('.rl-relic-shelf')||document.querySelector('.rl-header'); if(!anchor) return;
  const top=Math.max(8,Math.round(anchor.getBoundingClientRect().bottom+10));
  banner.style.bottom='auto'; banner.style.top=top+'px';
}
function rlRunNameInput(e) {
  const el = e && e.target; if (!el || el.id !== 'rl-run-name') return;
  const st = rlEnsure(), value = String(el.value || '').slice(0, 18);
  if (st.run) st.run.name = value || '无名之旅'; else st.runNameDraft = value;
}
function rlCodexChange(e) {
  const el = e && e.target; if (!el || !el.id) return;
  if (el.id === 'rl-run-name') {
    const st = rlEnsure(), value = String(el.value || '').trim().slice(0, 18);
    if (st.run) st.run.name = value || '无名之旅'; else st.runNameDraft = value;
    rlSave(); return;
  }
  if (!['rl-codex-kind', 'rl-codex-role', 'rl-codex-sort'].includes(el.id)) return;
  const st = rlEnsure();
  if (el.id === 'rl-codex-kind') st.codexKind = el.value;
  else if (el.id === 'rl-codex-role') st.codexRole = el.value;
  else st.codexSort = el.value;
  rlSave(); render();
}
function rlAfterRender(view) {
  if (view !== 'rl') { rlInspectCancelNow(); if(window.RL_ANORMAL_VFX) window.RL_ANORMAL_VFX.clear(); return; } const st = S.rl; if (!st) return;
  rlInspectCancelNow();
  if (rlAim && (!rlAim.card || !rlAim.card.isConnected)) rlEndAim();
  if (st.screen === 'map') { requestAnimationFrame(() => { const sc = document.querySelector('.rl-map-scroll'); if (!sc) return; const av = sc.querySelector('.rl-node.is-available'); if (av) { const y = av.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop; sc.scrollTop = Math.max(0, y - sc.clientHeight * 0.58); } else sc.scrollTop = sc.scrollHeight; }); }
  if (st.screen === 'battle') { requestAnimationFrame(() => { const hs = document.querySelector('.rl-hand-scroll'); if (hs) hs.scrollLeft = 0; }); }
  rlPlacePromptBanner();
  rlScheduleEnemyAnim();
  if (window.rlPixelAfterRender) window.rlPixelAfterRender(view);
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerover', rlInspectPointerOver, true);
  document.addEventListener('pointerout', rlInspectPointerOut, true);
  document.addEventListener('pointerdown', rlAimPointerDown, true);
  document.addEventListener('pointermove', rlAimPointerMove, true);
  document.addEventListener('pointerup', rlAimPointerUp, true);
  document.addEventListener('pointercancel', rlAimPointerCancel, true);
  document.addEventListener('click', rlAimClickCapture, true);
  document.addEventListener('keydown', rlAimKeydown, true);
  document.addEventListener('keydown', rlUnitKeydown, true);
  document.addEventListener('input', rlRunNameInput);
  document.addEventListener('change', rlCodexChange);
  window.addEventListener('resize', rlAimOnViewport);
  window.addEventListener('resize', rlPlacePromptBanner);
  window.addEventListener('scroll', rlAimOnViewport, true);
}
window.rlView = rlView; window.rlAction = rlAction; window.rlAfterRender = rlAfterRender; window.RL_DEBUG = { startRun: rlStartRun, generateMap: rlGenerateMap, applyPreBossRest: rlApplyPreBossRest, beginBattle: rlBeginBattle, enterNode: rlEnterNode, playCard: rlPlayCard, endTurn: rlEndTurn, useSkill: rlUseSkill, chooseTarget: rlChooseEnemyTarget, pickObserve: rlObservePick, takeReward: rlTakeReward, finishReward: rlFinishReward, eventChoose: rlEventChoose, shopBuy: rlShopBuy, forgePick: rlForgePick, restHeal: rlRestHeal, startPlayerTurn: rlStartPlayerTurn, getState: () => S.rl, codexQueryCards: rlCodexQueryCards, codexRoleTags: rlCodexRoleTags };
window.rlHistoryList = rlHistoryList; window.rlReadArchive = rlReadArchive;
Object.assign(window.RL_DEBUG, { chooseBossBoon: rlChooseBossBoon, bossClearRecovery: rlBossClearRecovery, loadArchive: rlLoadArchive, readArchive: rlReadArchive, rewardPool: rlRewardPool, cardAllowedAtFloor: rlCardAllowedAtFloor, historyList: rlHistoryList, recordRunHistory: rlRecordRunHistory, enemyAct: rlEnemyAct, resolveDefeat: rlResolveBattleDefeat, resolveVictory: rlResolveBattleVictory, enemiesFor: rlEnemiesFor, grantRandomRelic: rlGrantRandomRelic, shopPriceForFloor: rlShopPriceForFloor, enterShop: rlEnterShop, spireDeathCoins: rlSpireDeathCoins, submitSpireResult: rlSubmitSpireResult, normalEnemyFactor: rlSpireEnemyScale });
})();
