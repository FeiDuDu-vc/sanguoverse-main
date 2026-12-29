/* 宏图远征 — a Heroes of Might & Magic-inspired expedition mode.
   Unit numbers, costs, names and hero specialties come from 五阵营兵种表.xlsx
   (prepared by hongtu-data.js); the campaign map / town / army / turn loop lives here. */
(function () {
  'use strict';
  const D = window.HT_DATA;
  const HT_KEY = 'dsh_sg_ht_v1_';
  const COEF = { '低阶': 1, '低阶进阶': 1.05, '中阶': 1.1, '中阶机动': 1.15, '中坚': 1.2, '高阶': 1.4, '终极': 1.6 };
  // The adventure map is a rectangular square-tile board (HoMM overworld).
  // Hexagonal terrain is only used for the battle table.
  const OW_W = 18, OW_H = 12, OW_TILE = 64, OW_SIGHT = 4.7;
  const TERRAIN = {
    G: { name: '草地', icon: '·', cost: 1, cls: 'grass' },
    S: { name: '沙地', icon: '∷', cost: 2, cls: 'sand' },
    F: { name: '森林', icon: '♣', cost: 2, cls: 'forest' },
    H: { name: '丘陵', icon: '⌂', cost: 3, cls: 'hill' },
    W: { name: '浅水', icon: '≈', cost: 2, cls: 'water' },
    R: { name: '石路', icon: '═', cost: 1, cls: 'road' },
    X: { name: '岩障', icon: '▲', cost: 0, cls: 'rock', blocked: true }
  };
  const RES = [
    { key: 'gold', name: '金堆', icon: '◆' }, { key: 'wood', name: '木材', icon: '▤' },
    { key: 'stone', name: '石头', icon: '▲' }, { key: 'gem', name: '宝石', icon: '✦' }, { key: 'alch', name: '炼金炉', icon: '☼' }
  ];
  const CHAPTERS = [
    {
      num: '第一章', title: '残墟交界 · 初潮之畔', goal: '攻克中央【时痕界碑】，击败驻守的时墟守卫。',
      story: '潮声漫过界碑，陌生文明第一次照面。沿着古道前进，占领矿点，壮大军队。',
      say: '从营地出发，沿着石路穿过大地图；镜头会跟随英雄前进。', start: { c: 0, r: 4 },
      terrain: ['FFSHPWWV', 'FPPPRSPW', 'PPSPPSPP', 'SSPPPPWV', 'PSSFRPPF'],
      sites: [
        { kind: 'town', c: 0, r: 4, name: '初潮营地' },
        { kind: 'mine', c: 2, r: 4, name: '金矿', res: 'gold', income: 1250 },
        { kind: 'mine', c: 1, r: 2, name: '伐木场', res: 'wood', income: 2 },
        { kind: 'mine', c: 4, r: 3, name: '采石场', res: 'stone', income: 2 },
        { kind: 'mine', c: 6, r: 2, name: '珊瑚泉眼', res: 'gem', income: 1 },
        { kind: 'mine', c: 2, r: 0, name: '炼金残炉', res: 'alch', income: 1 },
        { kind: 'shrine', c: 5, r: 1, name: '疗愈圣泉', effect: { def: 1 }, desc: '永久防御 +1' },
        { kind: 'shrine', c: 3, r: 1, name: '古观星台', effect: { atk: 1 }, desc: '永久攻击 +1' },
        { kind: 'treasure', c: 3, r: 2, name: '沉船宝藏', reward: { gold: 220, gem: 1 } },
        { kind: 'enemy', c: 5, r: 0, name: '沙丘游魂', civ: 'eg', rank: 'normal' },
        { kind: 'enemy', c: 5, r: 2, name: '珊瑚礁游猎', civ: 'tide', rank: 'normal' },
        { kind: 'enemy', c: 2, r: 1, name: '古道侦察队', civ: 'cn', rank: 'normal' },
        { kind: 'enemy', c: 6, r: 1, name: '锅炉巡行兵', civ: 'ind', rank: 'normal' },
        { kind: 'enemy', c: 1, r: 3, name: '流亡劫掠团', civ: 'ind', rank: 'normal' },
        { kind: 'artifact', c: 6, r: 3, name: '天平羽饰', tileName: '天平羽饰', civ: 'eg', rank: 'elite', artifact: '天平羽饰', bonus: { atk: 2, def: 1 }, desc: '史诗神器：英雄攻击 +2，防御 +1。' },
        { kind: 'boss', c: 7, r: 0, name: '时痕界碑的守卫', tileName: '时痕界碑', civ: 'chrono', rank: 'boss' }
      ]
    },
    {
      num: '第二章', title: '时裂长河 · 古陆分争', goal: '控制长河上的时序锚点，击败守锚的艾诺尔分身。',
      story: '大河把古陆切开。渡口、断桥与浮空残墟之间，新的战旗正在升起。',
      say: '浅海行军消耗 3 点行动力；在渡口整军再出发。', start: { c: 0, r: 3 },
      terrain: ['FFHPPSFV', 'FPPWWSPP', 'RSWHHPSS', 'SPWWPPPH', 'SSFPPPRF'],
      sites: [
        { kind: 'town', c: 0, r: 3, name: '渡口营城' },
        { kind: 'mine', c: 1, r: 1, name: '机括工坊', res: 'gold', income: 1250 },
        { kind: 'mine', c: 1, r: 2, name: '煤场', res: 'wood', income: 2 },
        { kind: 'mine', c: 3, r: 2, name: '矿坑', res: 'stone', income: 2 },
        { kind: 'mine', c: 5, r: 4, name: '残墟刻钟', res: 'gem', income: 1 },
        { kind: 'mine', c: 6, r: 1, name: '炼金井', res: 'alch', income: 1 },
        { kind: 'shrine', c: 3, r: 1, name: '勇士石碑', effect: { atk: 1 }, desc: '永久攻击 +1' },
        { kind: 'shrine', c: 5, r: 1, name: '风语高地', effect: { mp: 1 }, desc: '永久行动力 +1' },
        { kind: 'treasure', c: 4, r: 4, name: '藏书阁', reward: { gold: 260, gem: 1 } },
        { kind: 'enemy', c: 4, r: 0, name: '河岸矛卫', civ: 'eg', rank: 'normal' },
        { kind: 'enemy', c: 6, r: 2, name: '逆流游猎', civ: 'tide', rank: 'normal' },
        { kind: 'enemy', c: 6, r: 3, name: '裂隙猎手', civ: 'chrono', rank: 'normal' },
        { kind: 'enemy', c: 2, r: 4, name: '林间伏兵', civ: 'cn', rank: 'normal' },
        { kind: 'enemy', c: 7, r: 4, name: '渡口伏击', civ: 'ind', rank: 'normal' },
        { kind: 'enemy', c: 1, r: 0, name: '旧陆游荡者', civ: 'chrono', rank: 'normal' },
        { kind: 'enemy', c: 7, r: 2, name: '锚点哨兵', civ: 'tide', rank: 'normal' },
        { kind: 'artifact', c: 5, r: 2, name: '星枢虎符', tileName: '星枢虎符', civ: 'cn', rank: 'elite', artifact: '星枢虎符', bonus: { atk: 1, def: 1, mp: 1 }, desc: '史诗神器：英雄攻击 +1，防御 +1，行动力 +1。' },
        { kind: 'boss', c: 7, r: 1, name: '时裂长河的艾诺尔分身', tileName: '时序锚点', civ: 'chrono', rank: 'boss' }
      ]
    },
    {
      num: '第三章', title: '万刻穹墟 · 天平终局', goal: '抵达万刻穹墟，击败【时序本源】。',
      story: '破碎的时间残柱浮在半空。停摆的钟塔下，所有文明的命运都压在同一副天平上。',
      say: '这是远征的最后一段。浮空裂隙会吞噬行动力，每一步都要算清。', start: { c: 0, r: 4 },
      terrain: ['VVHPHPPV', 'VPPHHPVV', 'PPHWWHVP', 'VPVPPHPR', 'VVPHPPPV'],
      sites: [
        { kind: 'town', c: 0, r: 4, name: '万刻前哨' },
        { kind: 'mine', c: 1, r: 3, name: '时隙金矿', res: 'gold', income: 1250 },
        { kind: 'mine', c: 3, r: 3, name: '星陨矿坑', res: 'stone', income: 2 },
        { kind: 'mine', c: 5, r: 3, name: '钟塔林场', res: 'wood', income: 2 },
        { kind: 'mine', c: 1, r: 1, name: '晶屑矿', res: 'gem', income: 1 },
        { kind: 'mine', c: 4, r: 4, name: '大熔炉', res: 'alch', income: 1 },
        { kind: 'shrine', c: 2, r: 0, name: '古钟残碑', effect: { atk: 1 }, desc: '永久攻击 +1' },
        { kind: 'shrine', c: 5, r: 0, name: '静墟风眼', effect: { mp: 1 }, desc: '永久行动力 +1' },
        { kind: 'shrine', c: 4, r: 3, name: '时砂圣泉', effect: { def: 1 }, desc: '永久防御 +1' },
        { kind: 'treasure', c: 2, r: 4, name: '时之匣', reward: { gold: 320, gem: 2, alch: 1 } },
        { kind: 'enemy', c: 3, r: 0, name: '穹墟傀儡', civ: 'ind', rank: 'normal' },
        { kind: 'enemy', c: 6, r: 0, name: '封时哨兵', civ: 'chrono', rank: 'normal' },
        { kind: 'enemy', c: 1, r: 2, name: '裂隙游骑', civ: 'tide', rank: 'normal' },
        { kind: 'enemy', c: 2, r: 2, name: '沉砂白骨', civ: 'eg', rank: 'normal' },
        { kind: 'enemy', c: 5, r: 1, name: '钟塔机关', civ: 'cn', rank: 'normal' },
        { kind: 'enemy', c: 5, r: 2, name: '时砂幻影', civ: 'chrono', rank: 'normal' },
        { kind: 'enemy', c: 1, r: 4, name: '浮空游魂', civ: 'eg', rank: 'normal' },
        { kind: 'enemy', c: 3, r: 4, name: '灰烬战车', civ: 'ind', rank: 'normal' },
        { kind: 'enemy', c: 6, r: 4, name: '残柱守卫', civ: 'cn', rank: 'normal' },
        { kind: 'artifact', c: 6, r: 3, name: '万刻钟摆', tileName: '万刻钟摆', civ: 'chrono', rank: 'elite', artifact: '万刻钟摆', bonus: { atk: 2, def: 2, mp: 1 }, desc: '远征神器：英雄攻击 +2，防御 +2，行动力 +1。' },
        { kind: 'boss', c: 4, r: 1, name: '时序本源', tileName: '时序本源', civ: 'chrono', rank: 'boss' }
      ]
    }
  ];
  const GUARDS = {
    normal: [[4, 1, 0, 0, 0, 0, 0], [4, 2, 1, 0, 0, 0, 0], [5, 2, 1, 1, 0, 0, 0]],
    elite: [[5, 2, 1, 0, 0, 0, 0], [5, 3, 2, 0, 0, 0, 0], [5, 4, 2, 1, 0, 0, 0]],
    boss: [[5, 3, 1, 0, 0, 0, 0], [5, 4, 2, 1, 0, 0, 0], [6, 4, 2, 2, 1, 0, 0]]
  };
  // 1.46 main-city construction. There is one free construction action per day;
  // costs are paid from resources and every level has a concrete, immediate effect.
  const TOWN_BUILDINGS = [
    { key: 'keep', name: '主殿', glyph: '♜', max: 3, initial: 1, effect: '每日金堆 +400 × 等级', desc: '城镇中枢与权力象征。升级主殿会提高每日营地金堆收入。', costs: [null, { gold: 700, wood: 12, stone: 12 }, { gold: 1200, wood: 18, stone: 18 }] },
    { key: 'barracks', name: '兵营', glyph: '⚔', max: 2, initial: 0, effect: 'Lv.1 开放七阶Ⅰ级兵征募 · Lv.2 Ⅱ级兵前置', desc: '必须先解锁并建成，征募入口才会亮起；未建成时全部征募按钮锁定。升级为Ⅱ级兵营是后续Ⅱ级兵编制的前置。', costs: [{ gold: 300, wood: 8, stone: 6 }, { gold: 650, wood: 12, stone: 10 }] },
    { key: 'market', name: '市场', glyph: '⚖', max: 3, initial: 0, effect: '每日金堆 +150 × 等级', desc: '商旅往来，每升一级都提高次日结算的金堆收入。', costs: [{ gold: 220, wood: 8 }, { gold: 480, wood: 12, stone: 6 }, { gold: 800, wood: 16, stone: 10 }] },
    { key: 'forge', name: '军械所', glyph: '⚒', max: 2, initial: 0, effect: '英雄攻击 +1 / 级', desc: '锻造与校正兵刃。建成/升级立即增加英雄攻击。', costs: [{ gold: 320, stone: 10 }, { gold: 700, stone: 16, wood: 8 }] },
    { key: 'watch', name: '城墙', glyph: '⛨', max: 2, initial: 0, effect: '英雄防御 +1 / 级', desc: '加固主城防线。建成/升级立即增加英雄防御。', costs: [{ gold: 280, stone: 10 }, { gold: 600, stone: 16 }] },
    { key: 'tower', name: '时砂塔', glyph: '✦', max: 2, initial: 0, effect: '每日最大行动力 +1 / 级', desc: '校准行军沙漏。建成/升级立即增加英雄行动力上限。', costs: [{ gold: 500, gem: 1 }, { gold: 900, gem: 2 }] }
  ];
  // Main hero -> supplied animated character appearance where the look matches.
  // Other heroes still use their own RL_PIXELCORE hero art as the moving token.
  const HT_HERO_ACTOR = { anubis: 'anubis', wolong: 'strategist', zhudi: 'ancient_general', machao: 'armored_spearman', stephenson: 'lantern_guard' };
  htPrepareOverworld();
  let htMemo = null;
  let htTraveling = false;

  function htOwnerKey() { const u = S.user || {}; return HT_KEY + (u.id || u.username || 'guest'); }
  function htBlank() { return { v: 1, screen: 'select', pickFaction: 'cn', heroId: 'zhudi', chapter: 0, unlocked: 1, run: null, last: null }; }
  function htEnsure() {
    const owner = htOwnerKey(); if (htMemo && htMemo.owner === owner) return htMemo.st;
    let saved = null; try { saved = JSON.parse(localStorage.getItem(owner) || 'null'); } catch (e) {}
    if (!saved || saved.v !== 1 || !saved.screen) saved = htBlank();
    if (!D.factions.some(f => f.key === saved.pickFaction)) saved.pickFaction = 'cn';
    if (!D.heroes.some(h => h.id === saved.heroId)) saved.heroId = 'zhudi';
    saved.unlocked = Math.max(1, Math.min(3, Number(saved.unlocked) || 1));
    saved.chapter = Math.max(0, Math.min(saved.unlocked - 1, Number(saved.chapter) || 0));
    // 1.43 and earlier saved a 5×8 hex overworld. 1.44 uses a rectangular adventure map;
    // retire that run cleanly (chapter unlocks are kept) instead of mixing tile geometries.
    if (saved.run && (!saved.run.map || saved.run.map.owVersion < 3)) {
      saved.run = null; saved.last = null; saved.screen = 'select';
    } else if (saved.run && saved.run.map.owVersion === 3) {
      // 1.46 adds the ComfyUI meadow island at (9,8); upgrade the live 1.45 map in place.
      const oasisTile = saved.run.map.tiles.find(t => t.c === 9 && t.r === 8);
      if (oasisTile && !oasisTile.site) {
        oasisTile.site = { kind: 'oasis', c: 9, r: 8, name: '时砂绿洲', desc: '灵蔓环抱的砂岩小岛，古树、绿草与旧宝箱静静相接。', done: false };
        oasisTile.terrain = 'R';
      }
      saved.run.map.owVersion = 4;
    }
    htMemo = { owner, st: saved }; return saved;
  }
  function htSave() { try { const st = htEnsure(); localStorage.setItem(htOwnerKey(), JSON.stringify(st)); } catch (e) {} }
  function htHeroById(id) { return D.heroes.find(h => h.id === id) || D.heroes[0]; }
  function htFac(key) { return D.factions.find(f => f.key === key) || D.factions[0]; }
  function htHeroOfRun(run) { return htHeroById(run.heroId); }
  function htRunFac(run) { return htFac(run.faction); }
  function htRunChapter(run) { return CHAPTERS[run.chapter] || CHAPTERS[0]; }
  function htMul(cost, n) { const o = {}; RES.forEach(r => o[r.key] = Math.round((cost[r.key] || 0) * n)); return o; }
  function htCanAfford(run, cost) { return RES.every(r => (run.res[r.key] || 0) >= (cost[r.key] || 0)); }
  function htPay(run, cost) { RES.forEach(r => run.res[r.key] = Math.max(0, (run.res[r.key] || 0) - (cost[r.key] || 0))); }
  function htGain(run, gain) { RES.forEach(r => { if (gain[r.key]) run.res[r.key] = (run.res[r.key] || 0) + gain[r.key]; }); }
  function htCostText(cost) { return RES.filter(r => cost[r.key]).map(r => r.icon + ' ' + cost[r.key]).join(' · '); }
  function htCoord(c, r) { return c + ',' + r; }
  function htTileXY(c, r) { return { x: c * OW_TILE, y: r * OW_TILE }; }
  function htTileAt(map, c, r) { return map.tiles.find(t => t.c === c && t.r === r) || null; }
  function htCurrentTile(run) { return htTileAt(run.map, run.map.hero.c, run.map.hero.r); }
  function htNeighborKeys(map, c, r) {
    const out = [];
    for (const [dc, dr] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const t = htTileAt(map, c + dc, r + dr); if (t) out.push(t.key);
    }
    return out;
  }
  function htPrepareOverworld() {
    CHAPTERS.forEach((ch, ci) => {
      const scale = p => ({ c: 3 + Math.round(p.c * 1.8), r: 2 + Math.round(p.r * 1.8) });
      ch.start = scale(ch.start);
      ch.sites.forEach(s => { const p = scale(s); s.c = p.c; s.r = p.r; });
      // Start the party at a central junction so its hero-centred camera sees the map
      // on all sides, while the outer regions remain under fog for later exploration.
      const town = ch.sites.find(s => s.kind === 'town');
      if (town && !ch.sites.some(s => s.kind !== 'town' && s.c === 8 && s.r === 8)) {
        town.c = ch.start.c = 8; town.r = ch.start.r = 8;
      }
      // ComfyUI-generated meadow island, used as a one-visit special terrain at the east road.
      if (!ch.sites.some(s => s.kind === 'oasis')) ch.sites.push({
        kind: 'oasis', c: 9, r: 8, name: '时砂绿洲',
        desc: '灵蔓环抱的砂岩小岛，古树、绿草与旧宝箱静静相接。'
      });
      ch.terrain = htMakeOverworld(ci, ch);
    });
  }
  function htOwNoise(c, r, ch) { const v = Math.sin(c * 12.9898 + r * 78.233 + ch * 37.719) * 43758.5453; return v - Math.floor(v); }
  function htCarveRoadBetween(rows, a, b, step) {
    let c = a.c, r = a.r; rows[r][c] = 'R';
    const goH = () => { while (c !== b.c) { c += Math.sign(b.c - c); rows[r][c] = 'R'; } };
    const goV = () => { while (r !== b.r) { r += Math.sign(b.r - r); rows[r][c] = 'R'; } };
    if (step % 2 === 0) { goH(); goV(); } else { goV(); goH(); }
  }
  function htMakeOverworld(ci, ch) {
    const rows = Array.from({ length: OW_H }, () => Array(OW_W).fill('G'));
    const put = (c, r, v) => { if (c >= 0 && c < OW_W && r >= 0 && r < OW_H) rows[r][c] = v; };
    for (let r = 0; r < OW_H; r++) for (let c = 0; c < OW_W; c++) {
      const n = htOwNoise(c, r, ci + 1);
      if (ci === 0) {
        if ((c >= 13 && r <= 2) || (c >= 16 && r >= 5)) put(c, r, 'W');
        else if (r >= 8 && c <= 8) put(c, r, 'S');
        else if (c <= 2 && r <= 4 && n > .35) put(c, r, 'H');
        else if (((c >= 4 && c <= 11 && r >= 2 && r <= 7 && n > .32) || (c >= 15 && r >= 4 && r <= 6 && n > .25))) put(c, r, 'F');
        else if (c >= 11 && r >= 6 && r <= 9 && n > .32) put(c, r, 'H');
        if ((c === 15 && r === 10) || (c === 16 && r === 10) || (c === 9 && r === 10) || (c === 0 && r === 5) || (c === 17 && r === 11)) put(c, r, 'X');
      } else if (ci === 1) {
        const river = 9 + Math.round(Math.sin(r * .58) * 2);
        if (Math.abs(c - river) <= 1) put(c, r, 'W');
        else if (r >= 7 && c <= 4) put(c, r, 'S');
        else if (r <= 3 && c <= 8 && n > .34) put(c, r, 'F');
        else if (c <= 4 && r <= 5 && n > .35) put(c, r, 'H');
        else if (c >= 12 && r >= 8 && n > .30) put(c, r, 'H');
        if ((c === 0 && r === 0) || (c === 1 && r === 0) || (c === 17 && r === 0) || (c === 0 && r === 11) || (c === 17 && r === 11)) put(c, r, 'X');
      } else {
        if (r <= 2 && c <= 8 && n > .36) put(c, r, 'H');
        else if (c >= 11 && r >= 8 && n > .28) put(c, r, 'S');
        else if (n < .16) put(c, r, 'F');
        else if (n > .82) put(c, r, 'H');
        if ((c === 16 && r === 5) || (c === 17 && r === 5) || (c === 16 && r === 11) || (c === 1 && r === 1) || (c === 0 && r === 7) || (c === 9 && r === 0)) put(c, r, 'X');
      }
    }
    // Minimum spanning road tree: every town, resource, guard and shrine sits on a stone road,
    // with real junctions. Crossing water turns that segment into a stone bridge causeway.
    const points = [], seen = new Set();
    for (const p of [ch.start].concat(ch.sites.map(s => ({ c: s.c, r: s.r })))) { const k = p.c + ',' + p.r; if (!seen.has(k)) { seen.add(k); points.push(p); } }
    const connected = [points[0]], pending = points.slice(1); let step = 0;
    while (pending.length) {
      let bi = 0, bj = 0, bd = Infinity;
      for (let i = 0; i < connected.length; i++) for (let j = 0; j < pending.length; j++) {
        const d = Math.abs(connected[i].c - pending[j].c) + Math.abs(connected[i].r - pending[j].r);
        if (d < bd) { bd = d; bi = i; bj = j; }
      }
      const next = pending.splice(bj, 1)[0]; htCarveRoadBetween(rows, connected[bi], next, step++); connected.push(next);
    }
    for (const p of points) rows[p.r][p.c] = 'R';
    return rows.map(row => row.join(''));
  }
  function htBuildMap(chapter) {
    const def = CHAPTERS[chapter] || CHAPTERS[0], tiles = [];
    for (let r = 0; r < OW_H; r++) for (let c = 0; c < OW_W; c++) {
      const siteDef = def.sites.find(s => s.c === c && s.r === r);
      tiles.push({ key: htCoord(c, r), c, r, terrain: def.terrain[r][c], site: siteDef ? Object.assign({}, siteDef, { done: false }) : null });
    }
    const map = { w: OW_W, h: OW_H, tiles, hero: { c: def.start.c, r: def.start.r }, chapter, owVersion: 4, seen: {} };
    htRevealMap(map);
    return map;
  }
  function htMaxMp(run) { return 7 + (run.heroBonus && run.heroBonus.mp || 0); }
  function htReachables(run) {
    const f = htFlood(run); f.dist.delete(htCoord(run.map.hero.c, run.map.hero.r)); return f.dist;
  }
  function htRevealMap(map) {
    if (!map.seen) map.seen = {};
    for (const t of map.tiles) if (Math.hypot(t.c - map.hero.c, t.r - map.hero.r) <= OW_SIGHT) map.seen[t.key] = true;
    return map.seen;
  }
  function htFlood(run) {
    const dist = new Map(), prev = new Map(), start = htCoord(run.map.hero.c, run.map.hero.r);
    dist.set(start, 0); const open = [start];
    while (open.length) {
      open.sort((a, b) => dist.get(a) - dist.get(b)); const k = open.shift(), [c, r] = k.split(',').map(Number);
      for (const nk of htNeighborKeys(run.map, c, r)) {
        if (!run.map.seen[nk]) continue;
        const nt = run.map.tiles.find(t => t.key === nk), t = TERRAIN[nt.terrain];
        if (t.blocked) continue;
        const nd = dist.get(k) + (t.cost || 1);
        if (nd <= run.mp && nd < (dist.has(nk) ? dist.get(nk) : Infinity)) {
          dist.set(nk, nd); prev.set(nk, k); if (!open.includes(nk)) open.push(nk);
        }
      }
    }
    return { dist, prev };
  }
  function htFindPath(run, c, r) {
    const start = htCoord(run.map.hero.c, run.map.hero.r), dest = htCoord(c, r), f = htFlood(run);
    if (dest === start) return { keys: [], cost: 0 };
    if (!f.dist.has(dest)) return null;
    const keys = []; let k = dest; while (k && k !== start) { keys.unshift(k); k = f.prev.get(k); }
    return { keys, cost: f.dist.get(dest) };
  }
  function htOwRoadMask(map, tile) {
    if (tile.terrain !== 'R') return 0;
    let m = 0; const d = [[1, 0, 1], [0, 1, 2], [-1, 0, 4], [0, -1, 8]];
    for (const [dc, dr, bit] of d) { const n = htTileAt(map, tile.c + dc, tile.r + dr); if (n && n.terrain === 'R') m |= bit; }
    return m;
  }
  function htGuardCounts(chapter, rank) { const arr = GUARDS[rank] || GUARDS.normal; return (arr[chapter] || arr[0]).slice(); }
  function htTownInit(run) {
    if (!run.town) run.town = { levels: {}, builtDay: 0 };
    if (!run.town.levels) run.town.levels = {};
    TOWN_BUILDINGS.forEach(b => { if (typeof run.town.levels[b.key] !== 'number') run.town.levels[b.key] = b.initial; });
    if (typeof run.town.builtDay !== 'number') run.town.builtDay = 0;
    return run.town;
  }
  function htBuildTown(st, key) {
    const run = st.run, b = TOWN_BUILDINGS.find(x => x.key === key); if (!run || !b) return;
    const town = htTownInit(run), lvl = town.levels[key] || 0;
    if (lvl >= b.max) { toast('这座建筑已经达到最高等级。', 'info'); return; }
    if (town.builtDay === run.day) { toast('每日只能营造一座建筑；结束本日后可再次营造。', 'info'); return; }
    const cost = b.costs[lvl];
    if (!htCanAfford(run, cost)) { toast('建造资源不足，无法营造。', 'error'); return; }
    htPay(run, cost); town.levels[key] = lvl + 1; town.builtDay = run.day;
    if (key === 'forge') run.heroBonus.atk += 1;
    if (key === 'watch') run.heroBonus.def += 1;
    if (key === 'tower') { run.heroBonus.mp += 1; run.mp = Math.min(htMaxMp(run), run.mp + 1); }
    htLog(run, '主城营造完成：' + b.name + ' Lv.' + (lvl + 1) + '。');
    htSave(); render();
  }
  function htRefreshToday(run) {
    const inc = { gold: 2000, wood: 0, stone: 0, gem: 0, alch: 0 };
    for (const t of run.map.tiles) if (t.site && t.site.kind === 'mine' && t.site.done) inc[t.site.res] += t.site.income;
    const town = htTownInit(run);
    inc.gold += 400 * (town.levels.keep || 0) + 150 * (town.levels.market || 0);
    return inc;
  }
  function htNewRun(heroId, chapter) {
    const hero = htHeroById(heroId), fac = htFac(hero.faction), ch = Math.max(0, Math.min(2, Number(chapter) || 0));
    const run = {
      heroId: hero.id, faction: fac.key, chapter: ch, day: 1, mp: 5, heroBonus: { atk: 0, def: 0, mp: 0 },
      counts: [8, 3, 1, 0, 0, 0, 0], res: { gold: 2000, wood: 20, stone: 20, gem: 2, alch: 1 },
      map: htBuildMap(ch), battle: null, selected: null, artifacts: [], log: [], stats: { battles: 0, kills: 0 }
    };
    htTownInit(run);
    run.mp = htMaxMp(run); run.selected = htCoord(run.map.hero.c, run.map.hero.r);
    run.log.push('新的远征开始：' + CHAPTERS[run.chapter].title + '。');
    run.log.push('你从【' + (htCurrentTile(run).site ? htCurrentTile(run).site.name : '营地') + '】启程。');
    return run;
  }
  function htLog(run, text) { run.log.push(text); if (run.log.length > 80) run.log.shift(); }
  function htArmySize(run) { return run.counts.reduce((a, b) => a + (Number(b) || 0), 0); }
  function htUnitOf(run, i) { return htRunFac(run).units[i]; }
  function htCountFromHp(unit, hp) { return hp > 0 ? Math.ceil(hp / unit.levels[0].hp) : 0; }
  function htHeroRoleText(code) { return { vanguard: '攻坚主战 · 我军伤害 +12%', steward: '经济运营 · 金堆战利品 +25%', tactic: '魔法战术 · 所受伤害 -10%' }[code] || ''; }
  function htPlayerStats(run, i) {
    const u = htUnitOf(run, i), l = u.levels[0];
    return { atk: l.atk + (run.heroBonus && run.heroBonus.atk || 0), def: l.def + (run.heroBonus && run.heroBonus.def || 0), spd: l.spd, ranged: l.ranged, dodge: l.dodge, retaliate: l.retaliate, hp: l.hp, coef: COEF[u.tier] || 1 };
  }
  function htEnemyStats(run, i) {
    const b = run.battle, f = htFac(b.enemyCiv), u = f.units[i], l = u.levels[0];
    return { atk: l.atk, def: l.def, spd: l.spd, ranged: l.ranged, dodge: l.dodge, retaliate: l.retaliate, hp: l.hp, coef: COEF[u.tier] || 1 };
  }
  function htSiteGlyph(site) {
    if (!site) return '';
    if (site.kind === 'mine') { const m = RES.find(r => r.key === site.res); return m ? m.icon : '◆'; }
    if (site.kind === 'shrine') return '✧'; if (site.kind === 'treasure') return '▣';
    if (site.kind === 'enemy') return '⚔'; if (site.kind === 'boss') return '☠';
    if (site.kind === 'artifact') return '♛'; if (site.kind === 'town') return '⌂'; return '◆';
  }
  function htSiteSprite(site, run) {
    if (!site) return '';
    if (site.kind === 'town') return 'town_' + run.faction;
    if (site.kind === 'mine') return 'mine_' + site.res;
    if (site.kind === 'artifact') return 'artifact_' + run.chapter;
    if (site.kind === 'boss') return 'boss_' + run.chapter;
    return site.kind;
  }
  function htSiteTileName(site) { return site ? (site.tileName || site.name) : ''; }
  function htEnemyArmy(run, site) {
    const counts = htGuardCounts(run.chapter, site.rank), fac = htFac(site.civ), names = { normal: '守备队', elite: '精锐守军', boss: '远征之主' };
    return { civ: site.civ, rank: site.rank, name: site.name, counts, intro: fac.name + ' · ' + (names[site.rank] || '守军') };
  }
  function htVisitSite(run, tile) {
    const s = tile.site; if (!s || s.done || s.kind === 'town' || s.kind === 'enemy' || s.kind === 'boss' || s.kind === 'artifact') return false;
    s.done = true;
    if (s.kind === 'mine') {
      const loot = {}; loot[s.res] = s.income; htGain(run, loot);
      const rr = RES.find(x => x.key === s.res);
      htLog(run, '占领【' + s.name + '】，每日 ' + rr.icon + ' ' + s.income + ' ' + rr.name + '。');
    } else if (s.kind === 'shrine') {
      if (s.effect.atk) run.heroBonus.atk += s.effect.atk;
      if (s.effect.def) run.heroBonus.def += s.effect.def;
      if (s.effect.mp) { run.heroBonus.mp += s.effect.mp; run.mp = htMaxMp(run); }
      htLog(run, '访问【' + s.name + '】：' + s.desc + '。');
    } else if (s.kind === 'treasure') {
      htGain(run, s.reward || {}); htLog(run, '打开【' + s.name + '】：' + htCostText(s.reward || {}) + '。');
    } else if (s.kind === 'oasis') {
      run.mp += 3; htLog(run, '踏入特殊地形【' + s.name + '】：清泉润泽，恢复 3 点行动力（每局一次）。');
    }
    return true;
  }
  function htIsHostile(site) { return site && !site.done && (site.kind === 'enemy' || site.kind === 'artifact' || site.kind === 'boss'); }
  function htSlideWorld(world, fromX, fromY, toX, toY, duration) {
    // A tiny time-based camera pan, independent of CSS animation speed. Some systems
    // (and headless/remote desktops) collapse system animations to 0.001s; this rAF
    // interpolation still gives a smooth 365ms glide on every step and every device.
    return new Promise(resolve => {
      if (!world) { setTimeout(resolve, duration); return; }
      const start = performance.now();
      world.style.animation = 'none';
      world.style.transform = `translate(${-fromX}px, ${-fromY}px)`;
      const frame = now => {
        const p = Math.min(1, (now - start) / duration);
        const e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const x = fromX + (toX - fromX) * e, y = fromY + (toY - fromY) * e;
        world.style.transform = `translate(${-x}px, ${-y}px)`;
        if (p < 1) requestAnimationFrame(frame);
        else { world.style.transform = ''; resolve(); }
      };
      requestAnimationFrame(frame);
    });
  }
  async function htMoveTo(st, c, r) {
    const run = st.run, key = htCoord(c, r), tile = htTileAt(run.map, c, r);
    if (!run || run.battle || htTraveling || !tile) return;
    run.selected = key;
    if (!run.map.seen[key]) { toast('视野之外被战争迷雾笼罩，先靠近一些再探路。', 'info'); htSave(); render(); return; }
    const found = htFindPath(run, c, r);
    if (!found) { toast('本日行动力不足，无法沿石路抵达那里；也可以点「结束本日」恢复。', 'info'); htSave(); render(); return; }
    if (!found.keys.length) { htSave(); render(); return; }
    htTraveling = true;
    for (const stepKey of found.keys) {
      if (!htTraveling) break;
      const [sc, sr] = stepKey.split(',').map(Number), nt = htTileAt(run.map, sc, sr);
      if (!nt) break;
      const terrain = TERRAIN[nt.terrain]; if (terrain.blocked) break;
      const from = { c: run.map.hero.c, r: run.map.hero.r };
      run.mp -= terrain.cost; run.map.hero = { c: sc, r: sr }; run.selected = stepKey;
      htRevealMap(run.map); htSave(); render();
      await htSlideWorld(document.querySelector('.ht-world'), from.c * OW_TILE + OW_TILE / 2, from.r * OW_TILE + OW_TILE / 2, sc * OW_TILE + OW_TILE / 2, sr * OW_TILE + OW_TILE / 2, 365);
      if (htIsHostile(nt.site)) { htTraveling = false; htStartBattle(st, nt, from, terrain.cost); return; }
      htVisitSite(run, nt);
    }
    htTraveling = false; htSave(); render();
  }
  function htStartBattle(st, tile, from, cost) {
    const run = st.run, site = tile.site, en = htEnemyArmy(run, site), units = htRunFac(run).units, eunits = htFac(en.civ).units;
    const runHp = units.map((u, i) => (run.counts[i] || 0) * u.levels[0].hp);
    const enemyHp = en.counts.map((n, i) => n * eunits[i].levels[0].hp);
    const firstAlive = enemyHp.findIndex(h => h > 0);
    run.battle = {
      tile: tile.key, from, moveCost: cost, enemyCiv: en.civ, enemyName: en.name, enemyRank: en.rank, enemyIntro: en.intro,
      playerHp: runHp, playerMaxHp: runHp.slice(), enemyHp, enemyMaxHp: enemyHp.slice(), enemyStart: en.counts.slice(),
      target: firstAlive < 0 ? 0 : firstAlive, round: 1, heroUsed: false, heroBuff: null, fought: false, result: null,
      log: ['遭遇【' + en.name + '】。'], seed: (Date.now() + run.stats.battles * 7919) >>> 0
    };
    run.stats.battles++;
    st.screen = 'battle'; htSave(); render(); scrollPageToTop();
  }
  function htRng(b) { b.seed = (Math.imul(b.seed, 1664525) + 1013904223) >>> 0; return b.seed / 4294967296; }
  function htDamageValue(att, count, def, mult) {
    const diff = att.atk - def.def;
    const m = diff >= 0 ? Math.min(2, 1 + diff * 0.08) : Math.max(0.3, 1 - diff * 0.06);
    return Math.max(1, Math.floor(att.atk * count * att.coef * m * (mult || 1)));
  }
  function htBattleRound(st) {
    const run = st.run, b = run && run.battle; if (!b || b.result) return;
    const round = b.round, hero = htHeroOfRun(run); b.fought = true;
    let pMul = 1, eMul = 1;
    if (hero.roleCode === 'vanguard') pMul *= 1.12;
    if (hero.roleCode === 'tactic') eMul *= 0.9;
    if (b.heroBuff === 'assault') pMul *= 1.3;
    if (b.heroBuff === 'guard') eMul *= 0.7;
    b.log.push('—— 第 ' + round + ' 回合 ——');
    const order = [];
    for (let i = 0; i < 7; i++) if (b.playerHp[i] > 0) { const ps = htPlayerStats(run, i); order.push({ side: 'p', i, first: ps.ranged ? 1 : 0, spd: ps.spd }); }
    for (let i = 0; i < 7; i++) if (b.enemyHp[i] > 0) { const es = htEnemyStats(run, i); order.push({ side: 'e', i, first: es.ranged ? 1 : 0, spd: es.spd }); }
    order.sort((a, c) => c.first - a.first || c.spd - a.spd || (a.side === 'p' ? -1 : 1));
    const pUnits = htRunFac(run).units;
    const retaliated = new Set();
    const pickAlive = arr => arr.findIndex(h => h > 0);
    function hit(attSide, ai, ti, factor, isCounter) {
      const b2 = run.battle, units = attSide === 'p' ? htRunFac(run).units : htFac(b2.enemyCiv).units;
      const att = attSide === 'p' ? htPlayerStats(run, ai) : htEnemyStats(run, ai);
      const def = ti === undefined ? null : (attSide === 'p' ? htEnemyStats(run, ti) : htPlayerStats(run, ti));
      if (!def) return;
      const attHp = attSide === 'p' ? b2.playerHp[ai] : b2.enemyHp[ai];
      const count = htCountFromHp(units[ai], attHp); if (count <= 0) return;
      const defHpArr = attSide === 'p' ? b2.enemyHp : b2.playerHp; if (defHpArr[ti] <= 0) return;
      const defUnit = ti === undefined ? null : (attSide === 'p' ? htFac(b2.enemyCiv).units[ti] : htRunFac(run).units[ti]);
      const defCount = htCountFromHp(defUnit, defHpArr[ti]); if (defCount <= 0) return;
      const hitChance = 100 - (def.dodge || 0);
      if (htRng(b2) * 100 > hitChance) { b2.log.push((attSide === 'p' ? '我方' : '敌方') + '「' + units[ai].name + '」攻击落空。'); return; }
      const dmg = htDamageValue(att, count, def, (attSide === 'p' ? pMul : eMul) * factor);
      defHpArr[ti] = Math.max(0, defHpArr[ti] - dmg);
      b2.log.push((attSide === 'p' ? '我方' : '敌方') + '「' + units[ai].name + '」' + (isCounter ? '反击' : '攻击') + '「' + defUnit.name + '」，造成 ' + dmg + ' 伤害。');
      if (!isCounter && attSide === 'p' && defHpArr[ti] <= 0) { const next = pickAlive(b2.enemyHp); if (next >= 0) b2.target = next; }
    }
    for (const a of order) {
      const liveE = pickAlive(b.enemyHp), liveP = pickAlive(b.playerHp); if (liveE < 0 || liveP < 0) break;
      const attStats = a.side === 'p' ? htPlayerStats(run, a.i) : htEnemyStats(run, a.i);
      const ownHp = a.side === 'p' ? b.playerHp[a.i] : b.enemyHp[a.i];
      if (ownHp <= 0) continue;
      if (a.side === 'p') {
        const ti = b.target >= 0 && b.enemyHp[b.target] > 0 ? b.target : liveE;
        hit('p', a.i, ti, 1, false);
        if (b.enemyHp[ti] > 0 && !attStats.ranged && !retaliated.has('e' + ti)) {
          const eStats = htEnemyStats(run, ti); if (eStats.retaliate !== false) { retaliated.add('e' + ti); hit('e', ti, a.i, 0.7, true); }
        }
      } else {
        // enemy picks the most dangerous living stack (and keeps hitting it until it falls)
        let target = -1, best = -1;
        for (let i = 0; i < 7; i++) if (b.playerHp[i] > 0) { const ps = htPlayerStats(run, i), score = ps.atk * htCountFromHp(pUnits[i], b.playerHp[i]); if (score > best) { best = score; target = i; } }
        if (target < 0) break;
        hit('e', a.i, target, 1, false);
        if (b.playerHp[target] > 0 && !attStats.ranged && !retaliated.has('p' + target)) {
          const pStats = htPlayerStats(run, target); if (pStats.retaliate !== false) { retaliated.add('p' + target); hit('p', target, a.i, 0.7, true); }
        }
      }
    }
    b.heroBuff = null;
    if (b.enemyHp.every(h => h <= 0)) b.result = 'won';
    else if (b.playerHp.every(h => h <= 0)) b.result = 'lost';
    else b.round++;
    if (b.result === 'won') b.log.push('敌军溃散，战场归于寂静。');
    if (b.result === 'lost') b.log.push('我军残部溃困，远征受挫。');
    htSave(); render();
  }
  function htBattleAuto(st) { const b = st.run && st.run.battle; if (!b) return; let guard = 0; while (b && !b.result && guard++ < 40) htBattleRound(st); }
  function htRetreatBattle(st) {
    const run = st.run, b = run && run.battle; if (!b || b.fought) return;
    run.map.hero = { c: b.from.c, r: b.from.r }; run.mp += b.moveCost; run.selected = htCoord(b.from.c, b.from.r); run.battle = null; st.screen = 'map';
    htLog(run, '暂避锋芒，退回原地。'); htSave(); render();
  }
  function htBattleReward(run, b) {
    if (!b) return {};
    if (b.enemyRank === 'boss') return { gold: 500 + run.chapter * 250, gem: 1 };
    if (b.enemyRank === 'elite') return { gold: 180 + run.chapter * 80, gem: 1 };
    return { gold: 90 + run.chapter * 60 };
  }
  function htClaimBattle(st) {
    const run = st.run, b = run && run.battle; if (!b || !b.result) return;
    if (b.result === 'lost') {
      st.last = { won: false, chapter: run.chapter, heroId: run.heroId, day: run.day, stats: Object.assign({}, run.stats) };
      st.run = null; st.screen = 'defeat'; htSave(); render(); scrollPageToTop(); return;
    }
    const units = htRunFac(run).units, oldCounts = run.counts.slice();
    run.counts = run.counts.map((_, i) => htCountFromHp(units[i], b.playerHp[i]));
    const reward = htBattleReward(run, b), hero = htHeroOfRun(run); if (hero.roleCode === 'steward') reward.gold = Math.round((reward.gold || 0) * 1.25);
    htGain(run, reward);
    run.stats.kills += b.enemyStart.reduce((a, n) => a + n, 0);
    htLog(run, '击败【' + b.enemyName + '】，战利品：' + htCostText(reward) + '。');
    const tile = run.map.tiles.find(t => t.key === b.tile), site = tile && tile.site;
    if (site) {
      site.done = true;
      if (site.kind === 'artifact') { run.artifacts.push(site.artifact); run.heroBonus.atk += site.bonus.atk || 0; run.heroBonus.def += site.bonus.def || 0; run.heroBonus.mp += site.bonus.mp || 0; run.mp = Math.min(run.mp, htMaxMp(run)); htLog(run, '获得神器【' + site.artifact + '】：' + site.desc); }
    }
    if (site && site.kind === 'boss') {
      st.unlocked = Math.max(st.unlocked, Math.min(3, run.chapter + 2));
      st.chapter = Math.min(2, run.chapter + 1);
      st.last = { won: true, chapter: run.chapter, heroId: run.heroId, day: run.day, stats: Object.assign({}, run.stats), reward, artifacts: run.artifacts.slice() };
      st.run = null; st.screen = 'victory'; htSave(); render(); scrollPageToTop(); return;
    }
    b.result = 'claimed'; run.battle = null; st.screen = 'map'; st.selected = run.selected;
    htSave(); render(); scrollPageToTop();
  }
  function htEndDay(st) {
    const run = st.run; if (!run || run.battle) return;
    run.day += 1; run.mp = htMaxMp(run); const inc = htRefreshToday(run); htGain(run, inc);
    htLog(run, '第 ' + run.day + ' 日：营地收入 ' + htCostText(inc) + '，行动力已恢复。');
    htLog(run, '主城今日可营造一座建筑（无需英雄站在主城地块）。');
    htSave(); render();
  }
  function htRecruit(st, i) {
    const run = st.run, unit = run && run.counts ? htRunFac(run).units[i] : null; if (!unit) return;
    if (htTownInit(run).levels.barracks < 1) { toast('兵营尚未建成：先到主城营造「兵营」，对应Ⅰ级兵种才会开放征募。', 'info'); return; }
    const cost = unit.levels[0].cost; if (!htCanAfford(run, cost)) { toast('资源不足，无法征募。', 'error'); return; }
    htPay(run, cost); run.counts[i] = (run.counts[i] || 0) + 1;
    htLog(run, '在城镇征募【' + unit.name + '】×1。'); htSave(); render();
  }

  // ------------------------------------------------------------------ presentation helpers
  function htHeroArtUrl(hero) { const pc = window.RL_PIXELCORE; return (pc && pc.heroArt && pc.heroArt[hero && hero.artId]) || ''; }
  function htHeroPortrait(hero, cls) {
    const src = htHeroArtUrl(hero);
    return src ? `<img class="ht-portrait ${cls || ''}" src="${src}" alt="${esc(hero.name)}">` : `<span class="ht-portrait-fallback ${cls || ''}">${esc((hero.name || '?').slice(0, 1))}</span>`;
  }
  function htHeroBtn(hero) { return `<button type="button" class="ht-hero-btn" data-act="ht" data-ht="pick-hero" data-hero="${esc(hero.id)}">${htHeroPortrait(hero, 'ht-hero-btn-img')}</button>`; }
  function htResChips(run) { return RES.map(r => `<span class="ht-res-chip" title="${esc(r.name)}"><i>${r.icon}</i><b>${run.res[r.key] || 0}</b><small>${esc(r.name)}</small></span>`).join(''); }
  function htShell(st, inner, extraClass) {
    const hero = st.run ? htHeroOfRun(st.run) : htHeroById(st.heroId), fac = htFac(hero.faction);
    const run = st.run, ch = run ? htRunChapter(run) : null;
    const week = run ? Math.floor((run.day - 1) / 7) + 1 : 1, dow = run ? (run.day - 1) % 7 + 1 : 1;
    return `<div class="ht-root ht-fac-${fac.key} ${extraClass || ''}" style="--ht-accent:${fac.accent};--ht-accent-soft:${fac.accent}26">
      <header class="ht-topbar">
        <button type="button" class="ht-top-home" data-act="ht" data-ht="home">← 主界面</button>
        <div class="ht-brand"><span class="ht-brand-emblem">♜</span><div><b>宏图远征</b><small>GRAND CAMPAIGN · 五族征途</small></div></div>
        ${run ? `<div class="ht-top-res">${htResChips(run)}</div><div class="ht-top-meta"><span>${esc(ch.num)}</span><b>第 ${week} 周 · 第 ${dow} 日</b><button type="button" class="ht-top-pick" data-act="ht" data-ht="to-select">择将</button></div>` : `<div class="ht-top-standard"><span>五阵营</span><i>◆</i><span>十五英雄</span><i>◆</i><span>三章宏图</span></div>`}
      </header>
      <main class="ht-main">${inner}</main>
    </div>`;
  }
  function htActionBtn(label, action, cls, extra) { return `<button type="button" class="ht-btn ${cls || ''}" data-act="ht" data-ht="${esc(action)}" ${extra || ''}>${label}</button>`; }
  function htStatLine(level) { return `<span>♥ ${level.hp}</span><span>⚔ ${level.atk}</span><span>♜ ${level.def}</span><span>➶ ${level.spd}</span>${level.ranged ? `<span>射程 ${level.range}</span>` : ''}`; }

  function htSelectView(st) {
    const fac = htFac(st.pickFaction), picked = htHeroById(st.heroId);
    const pickHero = D.heroes.find(h => h.id === st.heroId) || picked;
    const visibleHeroes = D.heroes.filter(h => h.faction === fac.key);
    const facTabs = D.factions.map(f => `<button type="button" class="ht-faction-tab ${f.key === fac.key ? 'is-active' : ''}" data-act="ht" data-ht="pick-faction" data-fac="${f.key}" aria-pressed="${f.key === fac.key}"><span class="ht-faction-tab-emblem">${f.emblem}</span><span><b>${esc(f.name)}</b><small>${esc(f.sub)} · ${esc(f.play)}</small></span></button>`).join('');
    const heroCards = visibleHeroes.map(h => `<button type="button" class="ht-hero-card ${h.id === pickHero.id ? 'is-selected' : ''}" data-act="ht" data-ht="pick-hero" data-hero="${esc(h.id)}" aria-pressed="${h.id === pickHero.id}">
      <span class="ht-hero-card-art">${htHeroPortrait(h)}</span>
      <span class="ht-hero-card-copy"><small>${esc(h.role)}</small><b>${esc(h.name)}</b><em>特长 · ${esc(h.specialty)}</em><span class="ht-hero-card-desc">${esc(h.specialtyDesc)}</span><span class="ht-hero-bonus">${esc(htHeroRoleText(h.roleCode))}</span></span>
    </button>`).join('');
    const chapCards = CHAPTERS.map((c, i) => { const lock = i >= st.unlocked; return `<button type="button" class="ht-chapter-card ${st.chapter === i ? 'is-selected' : ''} ${lock ? 'is-locked' : ''}" data-act="ht" data-ht="pick-chapter" data-chapter="${i}" ${lock ? 'disabled' : ''} aria-pressed="${st.chapter === i}"><span class="ht-chapter-kicker">${esc(c.num)} <i>${lock ? '▣ 未解锁' : '◆ 已解锁'}</i></span><b>${esc(c.title)}</b><small>${lock ? '先攻克上一章' : esc(c.goal)}</small></button>`; }).join('');
    const run = st.run, runHero = run ? htHeroById(run.heroId) : null;
    const activeRun = run ? `<div class="ht-active-run"><div><span>进行中的远征</span><b>${esc(runHero.name)} · ${esc(CHAPTERS[run.chapter].title)}</b><small>第 ${run.day} 日 · 带兵 ${htArmySize(run)} · 神器 ${run.artifacts.length}</small></div>${htActionBtn('继续远征 →', 'continue-run', 'ht-btn-gold')}</div>` : '';
    return htShell(st, `<section class="ht-select">
      <div class="ht-select-head"><div><div class="ht-eyebrow">THE GRAND CAMPAIGN · 五族宏图</div><h1>择一军，落一子，征万里</h1><p>五位阵营、十五位英雄、七阶兵线。在直播镜头跟随的大地图上沿石路探索、占领矿点，集结部队，跨过三章远征。</p></div><div class="ht-select-facts"><span><b>${D.factions.length}</b> 阵营</span><span><b>${D.heroes.length}</b> 英雄</span><span><b>35</b> 兵种</span><span><b>${st.unlocked}/3</b> 章节</span></div></div>
      ${activeRun}
      <div class="ht-select-layout"><aside class="ht-faction-list" aria-label="选择阵营">${facTabs}</aside>
        <section class="ht-faction-stage"><div class="ht-faction-head"><span class="ht-faction-emblem">${fac.emblem}</span><div><div class="ht-eyebrow">${esc(fac.sub)} · ${esc(fac.play)}</div><h2>${esc(fac.name)}</h2><p>${esc(fac.theme)}</p></div></div><div class="ht-faction-anchors"><b>设计锚点</b><span>${esc(fac.anchors)}</span></div><div class="ht-hero-grid">${heroCards}</div><div class="ht-faction-buildings"><b>七阶兵线</b><span>${fac.units.map(u => esc(u.name)).join(' → ')}</span></div></section></div>
      <section class="ht-chapter-section"><div class="ht-section-fill"><span class="ht-eyebrow">CAMPAIGN CHAPTERS</span><h2>三章宏图</h2></div><div class="ht-chapter-grid">${chapCards}</div></section>
      <section class="ht-select-foot"><div class="ht-picked-line">${htHeroPortrait(pickHero)}<div><small>远征主将</small><b>${esc(pickHero.name)}</b><span>${esc(heroText(pickHero))}</span></div></div>${htActionBtn('角色动作 · 待机 / 攻击','actor-gallery','ht-btn-ghost')}${htActionBtn('开始新的远征 →', 'start-run', 'ht-btn-gold ht-btn-big')}</section>
      <details class="ht-guide"><summary>宏图远征 · 行军规则</summary><div class="ht-guide-grid"><div><b>大地图行军</b><span>点击视野内发亮的地块，英雄会沿石路自动寻路并平滑移动镜头；镜头始终以英雄为中心。每步消耗行动力：草地/石路1，沙地/森林/浅水2，丘陵3，岩障不可通行。未探索区域被战争迷雾遮住，靠近后会在视野半径内揭开；结束本日恢复行动力。</span></div><div><b>资源与城镇</b><span>占领矿点后会每日产出资源。大地图右侧「主城」按钮可随时打开主城，每日可营造/升级一座建筑；兵营I级建成后才开放征募，未建成时按钮锁定。金堆、木材、石头、宝石、炼金炉费用取自兵种表。</span></div><div><b>六角战棋军团交战</b><span>进入战斗才切换六角棋盘：点击敌方兵种设为集火目标，再推进回合；每场战斗可使用一次【将令】。伤害按兵种攻防、数量、阶级系数、闪避、近战反击与速度顺序结算。</span></div><div><b>三国 · 三章</b><span>击败每章 Boss 解锁下一章。单位名称、七阶兵线、特长与数值来自《五阵营兵种表》；当前版本使用Ⅰ级兵种与五阵营各七阶。</span></div></div></details>
    </section>`, 'ht-select-screen');
  }
  function heroText(h) { return h.specialty + ' · ' + h.role; }

  function htTileInfoHtml(run, tile) {
    const t = TERRAIN[tile.terrain], site = tile.site, parts = [];
    parts.push(`<div class="ht-tile-info-terrain"><span class="ht-tile-info-glyph">${t.icon}</span><span><b>${esc(t.name)}</b><small>行军消耗 ${t.cost}</small></span></div>`);
    if (!site) parts.push('<p class="ht-tile-info-copy">空旷的战场，只有风穿过。</p>');
    else if (site.done) {
      if (site.kind === 'mine') parts.push(`<h3>${esc(site.name)} <em>已占领</em></h3><p>每日产出 <b>${RES.find(r => r.key === site.res).icon} ${site.income} ${esc(RES.find(r => r.key === site.res).name)}</b>。金矿、矿场会随每个新的日子结算。</p>`);
      else if (site.kind === 'artifact') parts.push(`<h3>${esc(site.artifact)} <em>已取得</em></h3><p>${esc(site.desc)}</p>`);
      else if (site.kind === 'enemy' || site.kind === 'boss') parts.push(`<h3>${esc(site.name)} <em>已肃清</em></h3><p>此处已无守军。</p>`);
      else parts.push(`<h3>${esc(site.name)} <em>已完成</em></h3><p>${esc(site.desc || '此处已经探索过了。')}</p>`);
    } else if (site.kind === 'town') parts.push(`<h3>${esc(site.name)} <em>主城</em></h3><p>主城：可随时通过大地图的「主城」按钮打开，不必让英雄站在此处。进入后可每日营造一座建筑、征募已解锁的兵种。</p>`);
    else if (site.kind === 'mine') { const r = RES.find(x => x.key === site.res); parts.push(`<h3>${esc(site.name)} <em>可占领</em></h3><p>无守军。占领后立刻获得 ${r.icon} ${site.income}，每个新日子持续产出 <b>${r.icon} ${site.income} ${esc(r.name)}</b>。</p>`); }
    else if (site.kind === 'shrine') parts.push(`<h3>${esc(site.name)} <em>可访问</em></h3><p>${esc(site.desc)}。效果永久生效，本次访问消耗地形行动力。</p>`);
    else if (site.kind === 'treasure') parts.push(`<h3>${esc(site.name)} <em>可开启</em></h3><p>奖励：${htCostText(site.reward || {})}。</p>`);
    else if (site.kind === 'oasis') parts.push(`<h3>${esc(site.name)} <em>特殊地形</em></h3><p>${esc(site.desc || '')} 首次踏入立即恢复 <b>3 点行动力</b>；每局一次。</p>`);
    else if (site.kind === 'enemy' || site.kind === 'artifact' || site.kind === 'boss') {
      const g = htEnemyArmy(run, site), f = htFac(site.civ);
      parts.push(`<h3>${esc(site.kind === 'boss' ? site.name : site.kind === 'artifact' ? site.artifact : site.name)} <em>${site.kind === 'boss' ? '层主' : site.kind === 'artifact' ? '神器守卫' : '守军'}</em></h3>`);
      if (site.kind === 'artifact') parts.push(`<p>${esc(site.desc)}</p>`);
      if (site.kind === 'boss') parts.push(`<p>${esc(htRunChapter(run).goal)}</p>`);
      parts.push(`<p class="ht-guard-copy"><span>${f.emblem} ${esc(f.name)} · ${esc(g.intro.split(' · ')[1])}</span><b>${g.counts.map((n, i) => n ? f.units[i].name + ' ×' + n : '').filter(Boolean).join(' · ')}</b></p>`);
    }
    return parts.join('');
  }
  function htTileHtml(run, tile, reach) {
    const t = TERRAIN[tile.terrain], site = tile.site, hero = run.map.hero;
    const current = hero.c === tile.c && hero.r === tile.r, isReach = reach.has(tile.key), selected = run.selected === tile.key;
    const done = site && site.done, hostile = site && !site.done && (site.kind === 'enemy' || site.kind === 'artifact' || site.kind === 'boss');
    const label = site ? htSiteTileName(site) : t.name;
    const pos = htTileXY(tile.c, tile.r);
    const tip = t.name + (site ? ' · ' + site.name + (done ? '（已完成）' : '') : '') + ' · 行军消耗 ' + t.cost;
    return `<button type="button" class="ht-tile ht-terrain-${t.cls} ${current ? 'is-current' : ''} ${isReach ? 'is-reachable' : ''} ${selected ? 'is-selected' : ''} ${site ? 'has-site ht-site-' + site.kind : ''} ${done ? 'is-done' : ''} ${hostile ? 'is-guard' : ''}" style="left:${pos.x}px;top:${pos.y}px;--ht-tile-art:url('/assets/hongtu/tiles/${t.cls}.png')" data-act="ht" data-ht="tile" data-c="${tile.c}" data-r="${tile.r}" title="${esc(tip)}" aria-label="${esc(tip)}">
      <span class="ht-tile-in"><span class="ht-tile-terrain">${t.icon}</span>${site ? `<span class="ht-tile-glyph"><img class="ht-site-art" src="/assets/hongtu/sites/${htSiteSprite(site, run)}.png" alt="" draggable="false"></span>` : ''}<span class="ht-tile-label">${esc(label)}</span>${done ? '<span class="ht-tile-check">✓</span>' : ''}${current ? `<span class="ht-hero-pin"><img src="/assets/hongtu/stacks/hero_${run.faction}.png" alt="${esc(htHeroOfRun(run).name)}" draggable="false"></span>` : ''}</span></button>`;
  }
  function htArmyPanel(run) {
    const f = htRunFac(run), units = f.units;
    return `<div class="ht-army-list">${units.map((u, i) => `<div class="ht-army-row ${run.counts[i] ? '' : 'is-empty'}"><span class="ht-army-glyph">${u.levels[0].ranged ? '➶' : ['♟', '♞', '♜', '♛', '♟', '♞', '♜'][i]}</span><span class="ht-army-name">${esc(u.name)}</span><b>×${run.counts[i] || 0}</b></div>`).join('')}</div>`;
  }
  function htOwTileHtml(run, tile, reach) {
    const t = TERRAIN[tile.terrain], site = tile.site, hero = run.map.hero;
    const seen = !!run.map.seen[tile.key], inSight = Math.hypot(tile.c - hero.c, tile.r - hero.r) <= OW_SIGHT;
    const current = tile.c === hero.c && tile.r === hero.r, selected = run.selected === tile.key;
    const isReach = reach.has(tile.key), done = site && site.done, hostile = htIsHostile(site);
    const pos = htTileXY(tile.c, tile.r);
    const tip = !seen ? '未探索 · 战争迷雾' : t.name + (site ? ' · ' + site.name + (done ? '（已完成）' : '') : '') + (t.blocked ? ' · 不可通行' : ' · 进入消耗 ' + t.cost + ' 行动力');
    const siteArt = site && seen ? `<img class="ht-ow-site ht-ow-site-${site.kind}" src="/assets/hongtu/sites/${htSiteSprite(site, run)}.png" alt="" draggable="false">` : '';
    const heroNow = htHeroOfRun(run), heroActor = HT_HERO_ACTOR[heroNow.id] || '', portrait = current ? htHeroArtUrl(heroNow) : '';
    const heroArt = current ? (heroActor ? `<canvas class="ht-ow-hero ht-ow-hero-canvas" data-ht-actor="${heroActor}" data-ht-clip="idle" role="img" aria-label="${esc(heroNow.name)} 主将待机动画"></canvas>` : (portrait ? `<img class="ht-ow-hero ht-ow-hero-face" src="${portrait}" alt="${esc(heroNow.name)}" draggable="false">` : `<img class="ht-ow-hero" src="/assets/hongtu/stacks/hero_${run.faction}.png" alt="${esc(heroNow.name)}" draggable="false">`)) : '';
    const siteTip = site && seen ? ` data-tip-title="${esc(site.name)}" data-tip-kind="${esc(site.kind)}"` : '';
    return `<button type="button" class="ht-ow-tile ht-ow-${t.cls} ${seen ? (inSight ? 'in-sight' : 'is-explored') : 'is-unseen'} ${isReach ? 'is-reachable' : ''} ${current ? 'is-current' : ''} ${selected ? 'is-selected' : ''} ${t.blocked ? 'is-blocked' : ''} ${site ? 'has-site ht-ow-site-' + site.kind : ''} ${done ? 'is-done' : ''} ${hostile ? 'is-guard' : ''}" style="left:${pos.x}px;top:${pos.y}px" data-act="ht" data-ht="tile" data-c="${tile.c}" data-r="${tile.r}"${siteTip}${site ? '' : ` title="${esc(tip)}"`} aria-label="${esc(tip)}">${siteArt}${heroArt}${current ? '<span class="ht-ow-here-ring" aria-hidden="true"></span>' : ''}</button>`;
  }
  function htSiteHoverHtml(run, tile) {
    const full = htTileInfoHtml(run, tile), cut = full.indexOf('</div>');
    return cut >= 0 ? full.slice(cut + 6) : full;
  }
  function htBindMapHover() {
    const vp = document.querySelector('.ht-map-viewport'); if (!vp || vp.dataset.htTipBound) return;
    vp.dataset.htTipBound = '1';
    const tip = document.createElement('div'); tip.className = 'ht-site-tip'; tip.setAttribute('role', 'tooltip'); vp.appendChild(tip);
    let timer = 0, active = null;
    const hide = () => { clearTimeout(timer); timer = 0; active = null; tip.classList.remove('is-visible'); tip.innerHTML = ''; };
    const show = () => {
      if (!active || !active.isConnected) return;
      const st = htEnsure(), run = st.run; if (!run) return;
      const tile = htTileAt(run.map, +active.dataset.c, +active.dataset.r); if (!tile || !tile.site) return;
      tip.innerHTML = htSiteHoverHtml(run, tile); tip.style.transform = 'none'; tip.classList.add('is-visible');
      const vr = vp.getBoundingClientRect(), tr = active.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      let x = tr.left - vr.left + tr.width / 2 - tw / 2, y = tr.top - vr.top - th - 8;
      if (y < 6) y = tr.bottom - vr.top + 8;
      x = Math.max(8, Math.min(vr.width - tw - 8, x)); y = Math.max(6, Math.min(vr.height - th - 6, y));
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    };
    vp.addEventListener('mouseover', ev => {
      const t = ev.target.closest && ev.target.closest('.ht-ow-tile.has-site');
      if (t === active) return;
      clearTimeout(timer); tip.classList.remove('is-visible'); tip.innerHTML = ''; active = t;
      if (!t || t.classList.contains('is-unseen')) return;
      timer = setTimeout(show, 700);
    });
    vp.addEventListener('mouseleave', hide);
  }
  function htMapView(st) {
    const run = st.run, ch = htRunChapter(run), fac = htRunFac(run), hero = htHeroOfRun(run), reach = htReachables(run);
    const tile = run.map.tiles.find(t => t.key === run.selected) || htCurrentTile(run), here = htCurrentTile(run);
    
    const tilesHtml = run.map.tiles.map(t => htOwTileHtml(run, t, reach)).join('');
    const army = htArmySize(run);
    const logs = (run.log || []).slice(-7).reverse().map(x => `<div>${esc(x)}</div>`).join('');
    const hx = run.map.hero.c * OW_TILE + OW_TILE / 2, hy = run.map.hero.r * OW_TILE + OW_TILE / 2;
    const cam = `--ht-cam-x:-${hx}px;--ht-cam-y:-${hy}px;`
    const legend = Object.keys(TERRAIN).map(k => `<span><i class="ht-lg-${TERRAIN[k].cls}"></i>${esc(TERRAIN[k].name)}</span>`).join('');
    const side = `<aside class="ht-map-side">
      <div class="ht-hero-panel"><div class="ht-hero-frame">${htHeroPortrait(hero)}</div><div><small>${esc(hero.role)}</small><b>${esc(hero.name)}</b><span>${esc(hero.specialty)} · ${esc(hero.tendency)}</span></div></div>
      <div class="ht-side-stats"><span>⚔ 攻 +${run.heroBonus.atk}</span><span>♜ 防 +${run.heroBonus.def}</span><span>♞ 行动 ${run.mp}/${htMaxMp(run)}</span><span>♟ 带兵 ${army}</span></div>
      <div class="ht-side-title"><span>英雄军团</span><small>${esc(fac.name)} · Ⅰ级编制</small></div>${htArmyPanel(run)}
      <div class="ht-side-title"><span>${here ? esc(htSiteTileName(here.site)) || esc(TERRAIN[here.terrain].name) : '地块'}</span><small>${tile && tile.key === run.selected ? '所选地块' : '当前地块'}</small></div>
      <div class="ht-tile-info">${tile ? htTileInfoHtml(run, tile) : ''}</div>
      <div class="ht-map-buttons">${htActionBtn('♜ 主城 · 营造 / 征募', 'town', 'ht-btn-gold ht-main-city-btn')}${htActionBtn('结束本日 · 恢复行动力', 'end-day', '')}</div>
      <div class="ht-side-log"><div class="ht-side-title"><span>行军记录</span></div>${logs || '<small>尚无记录</small>'}</div>
    </aside>`;
    const content = `<section class="ht-map-page">
      <div class="ht-map-heading"><div><div class="ht-eyebrow">${esc(ch.num)} · 第 ${run.day} 日</div><h1>${esc(ch.title)}</h1><p>${esc(ch.story)}</p></div><div class="ht-objective"><span>远征目标</span><b>${esc(ch.goal)}</b></div></div>
      <div class="ht-map-layout"><div class="ht-overworld-frame"><div class="ht-board-head"><span>英雄冒险大地图</span><small>镜头跟随英雄 · 视野 ${OW_SIGHT.toFixed(1)} 格 · ${reach.size ? '点击发亮地块沿路自动行军' : '本日行动力已尽 · 结束本日恢复'}</small></div><div class="ht-map-viewport"><div class="ht-world" style="width:${OW_W * OW_TILE}px;height:${OW_H * OW_TILE}px;${cam}"><img class="ht-ow-ground" src="/assets/hongtu/overworld/map_${run.chapter}.png" width="${OW_W * OW_TILE}" height="${OW_H * OW_TILE}" alt="" draggable="false">${tilesHtml}</div><div class="ht-fog-vignette" aria-hidden="true"></div><div class="ht-camera-mark" aria-hidden="true">✦</div></div><div class="ht-board-legend">${legend}<b>点击视野内发亮地块 · 沿石路自动行军</b></div></div>${side}</div>
    </section>`;
    setTimeout(htBindMapHover, 0);
    setTimeout(function () { if (window.HTActorAnim) window.HTActorAnim.scan(document); }, 0);
    return htShell(st, content, 'ht-map-screen' + (htTraveling ? ' is-travelling' : ''));
  }
  function htTownView(st) {
    const run = st.run, fac = htRunFac(run), ch = htRunChapter(run), town = htTownInit(run);
    const townSite = ch.sites.find(s => s.kind === 'town'), townName = run._townName || (townSite ? townSite.name : '主城');
    const canBuildToday = town.builtDay !== run.day, barracksOk = town.levels.barracks >= 1;
    const cards = fac.units.map((u, i) => { const l = u.levels[0], cost = l.cost, afford = htCanAfford(run, cost), allowed = afford && barracksOk; const why = !barracksOk ? '需Ⅰ级兵营' : afford ? '征募 +1' : '金堆不足'; return `<article class="ht-unit-card ${barracksOk ? '' : 'is-locked'}"><div class="ht-unit-head"><span class="ht-unit-glyph"><img src="/assets/hongtu/stacks/${u.id}.png" alt="" draggable="false"></span><div><b>${esc(u.name)}</b><small>${esc(u.tier)} · ${esc(u.role)}</small></div><em>${esc(u.levels[0].level)}</em></div><div class="ht-unit-stats">${htStatLine(l)}</div><div class="ht-unit-cost">${htCostText(cost)}</div><div class="ht-unit-foot"><span>已有 ×${run.counts[i] || 0} <small>· 周产 ${u.weekly} / 上限 ${u.cap}</small></span><button type="button" class="ht-btn ${allowed ? 'ht-btn-gold' : ''}" data-act="ht" data-ht="recruit" data-unit="${i}" ${allowed ? '' : 'disabled'}>${why}</button></div></article>`; }).join('');
    const bCards = TOWN_BUILDINGS.map(b => {
      const lvl = town.levels[b.key] || 0, maxed = lvl >= b.max, cost = maxed ? null : b.costs[lvl];
      const afford = !!cost && htCanAfford(run, cost), blocked = maxed || !canBuildToday || !afford;
      const label = maxed ? '已满级' : !canBuildToday ? '今日已营造' : afford ? (lvl ? '升级 Lv.' + (lvl + 1) : '建成') : '资源不足';
      let pips = ''; for (let i = 1; i <= b.max; i++) pips += `<i class="${i <= lvl ? 'is-on' : ''}"></i>`;
      return `<article class="ht-bldg-card ${lvl ? 'is-built' : 'is-empty'} ${blocked ? 'is-blocked' : 'is-ready'}"><div class="ht-bldg-top"><span class="ht-bldg-glyph">${b.glyph}</span><div><small>${lvl ? (lvl >= b.max ? '已满级' : '已建成') : '待营造'}</small><h3>${esc(b.name)}</h3></div><b class="ht-bldg-lv">Lv.${lvl}<i> / ${b.max}</i></b></div><div class="ht-bldg-pips">${pips}</div><p class="ht-bldg-desc">${esc(b.desc)}</p><div class="ht-bldg-effect">${esc(b.effect)}</div><div class="ht-bldg-foot"><span class="ht-bldg-cost">${maxed ? '已达最高等级' : '消耗 ' + htCostText(cost)}</span><button type="button" class="ht-btn ht-bldg-btn ${!blocked ? 'ht-btn-gold' : ''}" data-act="ht" data-ht="build" data-building="${b.key}" ${blocked ? 'disabled' : ''}>${label}</button></div></article>`;
    }).join('');
    const content = `<section class="ht-town-page"><div class="ht-town-head"><div><div class="ht-eyebrow">TOWN · ${esc(fac.name)} · 第 ${run.day} 日</div><h1>${esc(townName)}</h1><p>主城可随时点击打开，不必等英雄走到主城格。每天可营造或升级一座建筑；兵营Ⅰ级建成前，Ⅰ级兵征募锁定。兵种费用取自《五阵营兵种表》。</p></div><div class="ht-town-gold"><small>金堆</small><b>◆ ${run.res.gold}</b></div></div>
    <section class="ht-town-build"><div class="ht-town-build-head"><div><div class="ht-eyebrow">MAIN CITY · 主城营造</div><h2>今日营造</h2><p>每日可建造/升级 1 座建筑，立即生效；未解锁或未建成的匹配兵营会使征募入口保持锁定。</p></div><div class="ht-town-build-token"><small>今日营造</small><b>${canBuildToday ? '1' : '0'} / 1</b><span>${canBuildToday ? '点击建筑按钮建造或升级' : '已用完 · 结束本日刷新'}</span></div></div><div class="ht-bldg-grid">${bCards}</div></section>
    <div class="ht-town-layout"><section class="ht-town-units">${barracksOk ? '' : '<div class="ht-recruit-lock">⚔ 兵营尚未建成：征募入口已锁定，全部「征募」按钮不可用。请先在主城营造「兵营」。</div>'}${cards}</section><aside class="ht-town-side"><div class="ht-side-title"><span>本阵营特色建筑</span><small>兵种表 · 阵营概览</small></div><p class="ht-town-buildings">${esc(fac.buildings)}</p><div class="ht-side-title"><span>当前军团</span><small>${htArmySize(run)} 兵</small></div>${htArmyPanel(run)}<div class="ht-town-return">${htActionBtn('← 返回宏图', 'town-back', 'ht-btn-gold')}</div></aside></div></section>`;
    return htShell(st, content, 'ht-town-screen');
  }
  function htBattleStacks(run, b, side) {
    const isP = side === 'p', fac = isP ? htRunFac(run) : htFac(b.enemyCiv), hpArr = isP ? b.playerHp : b.enemyHp, maxArr = isP ? b.playerMaxHp : b.enemyMaxHp;
    const units = fac.units;
    return units.map((u, i) => {
      if (!maxArr[i]) return `<div class="ht-stack ht-stack-empty" aria-hidden="true"><span class="ht-stack-art"><img src="/assets/hongtu/sites/slot_empty.png" alt="" draggable="false"></span><span class="ht-stack-empty-copy">空兵位</span></div>`;
      const l = u.levels[0], hp = hpArr[i], maxhp = maxArr[i], dead = hp <= 0, count = htCountFromHp(u, hp), pct = Math.max(0, Math.round(100 * hp / Math.max(1, maxhp)));
      const isTarget = !isP && !dead && b.target === i;
      const stats = isP ? htPlayerStats(run, i) : { atk: l.atk, def: l.def, spd: l.spd };
      const inner = `<span class="ht-stack-art"><img src="/assets/hongtu/stacks/${u.id}.png" alt="" draggable="false"></span><span class="ht-stack-main"><b>${esc(u.name)}</b><small>${l.ranged ? '远程' : '近战'} · ${esc(u.tier)}</small><span class="ht-stack-stats"><i>⚔ ${stats.atk}</i><i>♜ ${stats.def}</i><i>➶ ${stats.spd}</i></span></span><span class="ht-stack-count">×${count}</span><span class="ht-stack-bar"><i style="width:${pct}%"></i></span>${isTarget ? '<span class="ht-target-mark">集火</span>' : ''}`;
      if (isP) return `<div class="ht-stack ht-stack-player ${dead ? 'is-dead' : ''}" title="${esc(u.role)}">${inner}</div>`;
      return `<button type="button" class="ht-stack ht-stack-enemy ${dead ? 'is-dead' : ''} ${isTarget ? 'is-target' : ''}" data-act="ht" data-ht="battle-target" data-unit="${i}" ${dead ? 'disabled' : ''} title="${esc(u.role)}">${inner}</button>`;
    }).join('');
  }
  function htBattleView(st) {
    const run = st.run, b = run && run.battle; if (!b) { st.screen = 'map'; return htMapView(st); }
    const hero = htHeroOfRun(run), hf = htRunFac(run), ef = htFac(b.enemyCiv), heroRole = hero.roleCode;
    const enemyAlive = b.enemyHp.some(h => h > 0), playerAlive = b.playerHp.some(h => h > 0);
    const target = b.enemyHp[b.target] > 0 ? b.target : b.enemyHp.findIndex(h => h > 0);
    const log = b.log.slice(-18).reverse().map(x => `<div>${esc(x)}</div>`).join('');
    const buffLabel = b.heroBuff === 'assault' ? '将令 · 猛攻（本回合我军伤害 +30%）' : b.heroBuff === 'guard' ? '将令 · 固守（本回合所受伤害 -30%）' : '';
    const resultPanel = b.result ? `<div class="ht-battle-result ${b.result === 'won' ? 'is-win' : 'is-loss'}"><div class="ht-result-ornament">${b.result === 'won' ? '✦ 凯 旋 ✦' : '✧ 败 退 ✧'}</div><h2>${b.result === 'won' ? '敌方军阵溃散' : '我军力战不支'}</h2><p>${b.result === 'won' ? '清点战利品，继续你的宏图远征。' : '残部尚在，但这场远征需要从头再来。'}</p><button type="button" class="ht-btn ht-btn-gold ht-btn-big" data-act="ht" data-ht="battle-claim">${b.result === 'won' ? '领取战利品' : '收整残部'}</button></div>` : '';
    const content = `<section class="ht-battle-page">
      <div class="ht-battle-heading"><div><div class="ht-eyebrow">BATTLE OF THE REALM · 第 ${b.round} 回合</div><h1>${esc(b.enemyName)}</h1><p>${esc(ef.name)} · ${b.enemyRank === 'boss' ? '层主' : b.enemyRank === 'artifact' ? '神器守卫' : '守军'}${b.enemyRank === 'elite' ? '（精锐）' : ''} · ${esc(hero.name)} 的远征军团</p></div><div class="ht-battle-objective"><span>遭遇战</span><b>${b.enemyIntro}</b></div></div>
      <div class="ht-battlefield"><section class="ht-battle-side ht-side-player"><div class="ht-side-label"><span>${esc(hf.emblem)} 我方军团</span><small>${esc(hero.name)} · ${esc(hero.role)}</small></div><div class="ht-stack-grid">${htBattleStacks(run, b, 'p')}</div></section><div class="ht-vs-banner" aria-hidden="true"><i>⚔</i><span>VS</span><i>⚔</i></div><section class="ht-battle-side ht-side-enemy"><div class="ht-side-label"><span>${esc(ef.emblem)} 敌方军团</span><small>${esc(ef.name)}</small></div><div class="ht-stack-grid">${htBattleStacks(run, b, 'e')}</div></section></div>
      <div class="ht-battle-console"><div class="ht-command-panel"><div class="ht-command-title"><span>英雄将令</span><small>每场战斗限一次 · 定位：${esc(hero.role)}</small></div><div class="ht-buff-row"><button type="button" class="ht-buff ${b.heroBuff === 'assault' ? 'is-active' : ''}" data-act="ht" data-ht="battle-buff" data-buff="assault" ${b.heroUsed ? 'disabled' : ''}><b>猛攻</b><small>本回合我军伤害 +30%</small></button><button type="button" class="ht-buff ${b.heroBuff === 'guard' ? 'is-active' : ''}" data-act="ht" data-ht="battle-buff" data-buff="guard" ${b.heroUsed ? 'disabled' : ''}><b>固守</b><small>本回合所受伤害 -30%</small></button></div><div class="ht-battle-actions">${b.result ? '' : `${htActionBtn('推进一轮 →', 'battle-round', 'ht-btn-gold')}${htActionBtn('自动交战', 'battle-auto', '')}${!b.fought ? htActionBtn('暂避锋芒', 'battle-retreat', 'ht-btn-ghost') : ''}${htActionBtn('主将动作 · 试演','actor-gallery','ht-btn-ghost')}`}</div><p class="ht-battle-help">${b.result ? '战局已定。' : buffLabel || (target >= 0 ? '点击敌方兵种切换集火目标。当前集火：' + esc(ef.units[target].name) : '选择一个目标后推进本轮。')}${heroRole === 'vanguard' ? ' · 攻坚主战：我军伤害 +12%' : heroRole === 'tactic' ? ' · 魔法战术：所受伤害 -10%' : heroRole === 'steward' ? ' · 经济运营：战利品金堆 +25%' : ''}</p></div><div class="ht-battle-log"><div class="ht-command-title"><span>战报</span><small>按速度与射程先后行动</small></div><div class="ht-log-scroll">${log || '<div>战斗尚未开始。</div>'}</div></div></div>${resultPanel}
    </section>`;
    return htShell(st, content, 'ht-battle-screen');
  }
  function htVictoryView(st) {
    const last = st.last; if (!last || !last.won) return htSelectView(st);
    const hero = htHeroById(last.heroId), ch = CHAPTERS[last.chapter], next = last.chapter < 2 ? st.unlocked > last.chapter + 1 : false;
    return htShell(st, `<section class="ht-result-page is-win"><div class="ht-result-crest">✦</div><div class="ht-eyebrow">CHAPTER CLEARED · 第 ${last.chapter + 1} / 3 章</div><h1>远征捷报</h1><p class="ht-result-sub">${esc(hero.name)} 攻克了「${esc(ch.title)}」。${last.chapter < 2 ? '下一章『' + esc(CHAPTERS[last.chapter + 1].title) + '』已经在地图尽头展开。' : '三章宏图合而为一，五族的天平终于落定。'}</p><div class="ht-result-stats"><span><b>${last.day}</b> 日</span><span><b>${last.stats.battles}</b> 战</span><span><b>${last.stats.kills}</b> 歼敌</span><span><b>${last.artifacts ? last.artifacts.length : 0}</b> 神器</span></div><div class="ht-result-actions">${next ? htActionBtn('继续下一章 →', 'next-chapter', 'ht-btn-gold ht-btn-big') : htActionBtn('回到宏图择将', 'result-select', 'ht-btn-gold ht-btn-big')}${htActionBtn('返回主界面', 'home', 'ht-btn-ghost')}</div></section>`, 'ht-victory-screen');
  }
  function htDefeatView(st) {
    const last = st.last; if (!last || last.won) return htSelectView(st);
    const hero = htHeroById(last.heroId), ch = CHAPTERS[last.chapter];
    return htShell(st, `<section class="ht-result-page is-loss"><div class="ht-result-crest">✧</div><div class="ht-eyebrow">THE CAMPAIGN FALTERS</div><h1>兵败如山倒</h1><p class="ht-result-sub">${esc(hero.name)} 的旗帜倒在了「${esc(ch.title)}」。但宏图尚未终结——重整旗鼓，或换一位主将再启征途。</p><div class="ht-result-actions">${htActionBtn('重整旗鼓 · 再战本章 →', 'defeat-retry', 'ht-btn-gold ht-btn-big')}${htActionBtn('回到宏图择将', 'result-select', 'ht-btn-ghost')}</div></section>`, 'ht-defeat-screen');
  }
  const HT_ACTOR_CARDS = [
    { id: 'anubis', name: '阿努比斯神灵', tag: '冥河圣域 · 熏香引魂', desc: '双灯引烟，抬手举器。六帧举器施术，待机时呼吸微浮。', idle: 1, attack: 6, w: 432 },
    { id: 'ancient_general', name: '古代战将', tag: '古风战将 · 蓄势斩击', desc: '深色重甲配旧铜纹，蓄势举剑、跨步横斩，再收势回身。', idle: 3, attack: 12, w: 429 },
    { id: 'ancient_swordsman', name: '古代战士', tag: '古风战士 · 连段剑术', desc: '起手压低重心，一路举剑、转身、突进与回收，最长的完整连段。', idle: 3, attack: 21, w: 371 },
    { id: 'armored_spearman', name: '古风铠甲战士', tag: '蓝披风 · 长兵突刺', desc: '朱红盔缨、钢蓝披风，举矛蓄势后长兵贯出。', idle: 3, attack: 12, w: 593 },
    { id: 'strategist', name: '古风谋士', tag: '羽扇 · 风起一击', desc: '宽袍羽扇，先振袖蓄势，再前探挥扇，风尽回身。', idle: 3, attack: 12, w: 363 },
    { id: 'lantern_guard', name: '维多利亚灯笼守卫', tag: '蒸汽纪元 · 灯笼重击', desc: '旧式礼帽与提灯，举灯蓄力、弓步前冲、灯槌重击。', idle: 3, attack: 11, w: 479 }
  ];
  function htActorsView(st) {
    const cards = HT_ACTOR_CARDS.map(a => `<article class="ht-actor-card ht-actor-${a.id}">
      <div class="ht-actor-stage"><span class="ht-actor-tag">${esc(a.tag)}</span><span class="ht-actor-state ht-state-idle">待机 · 循环</span><span class="ht-actor-state ht-state-attack">攻击中</span><span class="ht-actor-ground" aria-hidden="true"></span><canvas data-ht-actor="${a.id}" data-ht-clip="idle" width="${a.w}" height="420" role="img" aria-label="${esc(a.name)} 待机动画"></canvas></div>
      <div class="ht-actor-info"><h3>${esc(a.name)}</h3><p>${esc(a.desc)}</p><div class="ht-actor-meta"><span>待机 ${a.idle} 帧</span><span>攻击 ${a.attack} 帧</span></div><div class="ht-actor-controls"><button type="button" class="ht-btn ht-btn-gold ht-actor-attack" data-actor-attack="${a.id}">⚔ 攻击</button><span>点击后播完即回到待机</span></div></div>
    </article>`).join('');
    const content = `<section class="ht-actors-page">
      <div class="ht-actors-head"><div><div class="ht-eyebrow">ACTOR MOTION LAB · 六位角色动作试演</div><h1>待机与攻击</h1><p>六张原始动画图集已按连通轮廓逐帧裁出；待机自动循环，按「攻击」演示完整招式，播完回到待机。原画透明背景保留，帧按脚底站位对齐。</p></div><div class="ht-actors-head-actions">${htActionBtn('全员攻击试演', 'actor-attack-all', 'ht-btn-ghost')}${htActionBtn('← 返回', 'actor-back', 'ht-btn-gold')}</div></div>
      <div class="ht-actors-strip"><span>待机 <b>IDLE</b></span><i>→</i><span>攻击 <b>ATTACK</b></span><i>→</i><span>循环 <b>LOOP</b></span><em>canvas / requestAnimationFrame · 帧源为 6 张用户提供动画图集</em></div>
      <div class="ht-actor-grid">${cards}</div>
      <div class="ht-actors-foot">共 6 位角色 · 待机循环 + 攻击单次播放 · 原始图集保存在 角色/角色前后图/动画定格图/，未覆盖原件。战斗中的六角兵位与回合逻辑保持不变。</div>
    </section>`;
    setTimeout(function () { if (window.HTActorAnim) window.HTActorAnim.scan(document); }, 0);
    return htShell(st, content, 'ht-actors-screen');
  }
  function htView() {
    const st = htEnsure();
    if (st.screen === 'actors') return htActorsView(st);
    if (st.screen === 'map' && st.run) return htMapView(st);
    if (st.screen === 'town' && st.run) return htTownView(st);
    if (st.screen === 'battle' && st.run && st.run.battle) return htBattleView(st);
    if (st.screen === 'victory') return htVictoryView(st);
    if (st.screen === 'defeat') return htDefeatView(st);
    return htSelectView(st);
  }

  // ------------------------------------------------------------------ dispatcher & lifecycle
  function htHome() { S.view = 'home'; S.nav = 'home'; S.homeStage = 'map'; S.homeSelectedCiv = null; S.modal = null; htSave(); render(); scrollPageToTop(); }
  function htEnter() { const st = htEnsure(); S.view = 'ht'; S.nav = 'ht'; S.modal = null; if (!['select', 'map', 'town', 'battle', 'victory', 'defeat', 'actors'].includes(st.screen)) st.screen = 'select'; render(); scrollPageToTop(); }
  function htAction(el) {
    const st = htEnsure(), act = el.dataset.ht; if (!act) return;
    if (htTraveling) return;
    if (act === 'enter') { htEnter(); return; }
    if (act === 'home') { htHome(); return; }
    if (act === 'pick-faction') {
      const fac = el.dataset.fac || 'cn'; if (!D.factions.some(f => f.key === fac)) return;
      st.pickFaction = fac; if (!D.heroes.some(h => h.id === st.heroId && h.faction === fac)) st.heroId = D.heroes.find(h => h.faction === fac).id;
      htSave(); render(); return;
    }
    if (act === 'pick-hero') {
      const h = D.heroes.find(x => x.id === el.dataset.hero); if (!h) return;
      st.heroId = h.id; st.pickFaction = h.faction; htSave(); render(); return;
    }
    if (act === 'pick-chapter') {
      const i = Number(el.dataset.chapter); if (!(i >= 0 && i < st.unlocked)) { toast('先攻克上一章，才能解锁这段宏图。', 'info'); return; }
      st.chapter = i; htSave(); render(); return;
    }
    if (act === 'start-run') {
      if (st.chapter >= st.unlocked) { toast('这一章尚未解锁。', 'info'); return; }
      const hero = htHeroById(st.heroId), prev = st.unlocked;
      st.run = htNewRun(hero.id, st.chapter); st.unlocked = prev; st.last = null; st.screen = 'map'; htSave(); render(); scrollPageToTop(); return;
    }
    if (act === 'continue-run') {
      if (!st.run) { toast('还没有可以继续的远征。', 'info'); return; }
      st.screen = st.run.battle ? 'battle' : 'map'; htSave(); render(); scrollPageToTop(); return;
    }
    if (act === 'to-select') { st.screen = 'select'; htSave(); render(); scrollPageToTop(); return; }
    if (act === 'tile') { htMoveTo(st, Number(el.dataset.c), Number(el.dataset.r)); return; }
    if (act === 'town') {
      if (!st.run) return;
      st.screen = 'town'; htSave(); render(); scrollPageToTop(); return;
    }
    if (act === 'build') { htBuildTown(st, el.dataset.building || ''); return; }
    if (act === 'town-back') { st.screen = 'map'; htSave(); render(); scrollPageToTop(); return; }
    if (act === 'recruit') { htRecruit(st, Number(el.dataset.unit) || 0); return; }
    if (act === 'end-day') { htEndDay(st); return; }
    if (act === 'battle-target') {
      const b = st.run && st.run.battle, i = Number(el.dataset.unit); if (!b || !(i >= 0 && i < 7) || b.enemyHp[i] <= 0) return;
      b.target = i; htSave(); render(); return;
    }
    if (act === 'battle-buff') {
      const b = st.run && st.run.battle, k = el.dataset.buff; if (!b || b.heroUsed || !['assault', 'guard'].includes(k)) return;
      b.heroBuff = k; b.heroUsed = true; b.log.push('英雄将令：' + (k === 'assault' ? '猛攻' : '固守') + '。'); htSave(); render(); return;
    }
    if (act === 'actor-gallery') { st.actorReturn = st.screen === 'actors' ? 'select' : st.screen; st.screen = 'actors'; htSave(); render(); scrollPageToTop(); return; }
    if (act === 'actor-back') { st.screen = st.actorReturn && st.actorReturn !== 'actors' ? st.actorReturn : (st.run ? 'map' : 'select'); st.actorReturn = null; htSave(); render(); scrollPageToTop(); return; }
    if (act === 'actor-attack-all') { if (window.HTActorAnim) window.HTActorAnim.playAll(); return; }
    if (act === 'battle-round') { htBattleRound(st); return; }
    if (act === 'battle-auto') { htBattleAuto(st); return; }
    if (act === 'battle-retreat') { htRetreatBattle(st); return; }
    if (act === 'battle-claim') { htClaimBattle(st); return; }
    if (act === 'next-chapter') {
      const last = st.last; if (!last || !last.won || last.chapter >= 2) { st.screen = 'select'; htSave(); render(); return; }
      const next = last.chapter + 1; st.chapter = next; st.run = htNewRun(last.heroId, next); st.last = null; st.screen = 'map'; htSave(); render(); scrollPageToTop(); return;
    }
    if (act === 'defeat-retry') {
      const last = st.last; if (!last) { st.screen = 'select'; render(); return; }
      st.run = htNewRun(last.heroId, last.chapter); st.last = null; st.screen = 'map'; htSave(); render(); scrollPageToTop(); return;
    }
    if (act === 'result-select') { st.screen = 'select'; st.last = null; htSave(); render(); scrollPageToTop(); return; }
  }

  window.HTView = htView;
  window.HTAction = htAction;
  window.HT_DEBUG = {
    getState: htEnsure, newRun: htNewRun, chapters: CHAPTERS, units: () => D.factions,
    moveTo: htMoveTo, startBattle: htStartBattle, battleRound: htBattleRound, battleAuto: htBattleAuto,
    claimBattle: htClaimBattle, endDay: htEndDay, recruit: htRecruit,
    save: htSave, maxMp: htMaxMp, heroOfRun: htHeroOfRun, heroById: htHeroById, faction: htFac, log: htLog,
    townInit: htTownInit, townBuildings: TOWN_BUILDINGS
  };

  //__ACTIONS_AND_EXPORTS__
})();
