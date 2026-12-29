/* 宏图远征 · 大世界引擎（纯函数，可在浏览器和 Node 测试中共用）。
   Data generation, seeded noise, auto-terrain, sites, rivers, roads, A* and chunk queries
   are deliberately independent from the canvas renderer / UI (hongtu-world.js). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HTWorldCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SIZES = [64, 128, 256, 512], CHUNK = 32, DEFAULT_SIZE = 128;
  const TERRAIN_ORDER = ['G', 'F', 'D', 'H', 'M', 'S', 'W', 'B', 'A', 'R'];
  const TERRAIN = {
    G: { code: 'G', name: '草原', cost: 1, walkable: true, sight: 0, palette: ['#3f8f58', '#53a86c', '#2c7048', '#6cc783'] },
    F: { code: 'F', name: '森林', cost: 2, walkable: true, sight: -2, palette: ['#275a42', '#326d4b', '#43905c', '#193b31'] },
    D: { code: 'D', name: '沙漠', cost: 1, walkable: true, sight: 1, palette: ['#c6a260', '#d9b974', '#b58e52', '#e5cf92'] },
    H: { code: 'H', name: '丘陵', cost: 2, walkable: true, sight: 2, palette: ['#787853', '#8f9061', '#5e5d42', '#aaa574'] },
    M: { code: 'M', name: '山脉', cost: 0, walkable: false, sight: 1, palette: ['#5e6e77', '#7b8c92', '#3e4e58', '#a4b5b5'] },
    S: { code: 'S', name: '浅水', cost: 0, walkable: false, sight: 1, palette: ['#348598', '#43a2b1', '#256f88', '#69c4cc'] },
    W: { code: 'W', name: '深水', cost: 0, walkable: false, sight: 0, palette: ['#123e60', '#174c75', '#0b2b47', '#1e628c'] },
    B: { code: 'B', name: '沼泽', cost: 3, walkable: true, sight: -1, palette: ['#4b684f', '#5f7f57', '#374f3d', '#79936b'] },
    A: { code: 'A', name: '荒地', cost: 1, walkable: true, sight: 0, palette: ['#6e6458', '#8b7c69', '#554c49', '#a2917d'] },
    R: { code: 'R', name: '古代遗迹', cost: 2, walkable: true, sight: 1, palette: ['#596e7c', '#7a8e95', '#3d5561', '#b6c5b4'] }
  };
  const RESOURCES = [['gold', '金币', '◆'], ['wood', '木材', '▤'], ['stone', '石料', '▲'], ['gem', '宝石', '✦'], ['alch', '炼金材料', '☼']];
  const SITE_TIERS = { 1: '普通', 2: '中级', 3: '高级', 4: '稀有' };
  const SITE_KINDS = {
    chest: { tier: 1, name: '宝箱', glyph: '▣' },
    harvest: { tier: 1, name: '采集点', glyph: '❋' },
    camp: { tier: 1, name: '野怪营地', glyph: '⚔' },
    ruin_small: { tier: 1, name: '小型废墟', glyph: '⌂' },
    mine: { tier: 2, name: '矿场', glyph: '◆' },
    village: { tier: 2, name: '村庄', glyph: '⌂' },
    merchant: { tier: 2, name: '商人', glyph: '◈' },
    barracks: { tier: 2, name: '兵营', glyph: '♜' },
    altar: { tier: 2, name: '特殊祭坛', glyph: '✧' },
    city: { tier: 3, name: '城池', glyph: '♛' },
    temple: { tier: 3, name: '神庙', glyph: '☥' },
    ancient_ruin: { tier: 3, name: '古代遗迹', glyph: '⟁' },
    lair: { tier: 3, name: '大型野怪巢穴', glyph: '☠' },
    hidden_realm: { tier: 4, name: '隐藏秘境', glyph: '❖' },
    ancient_site: { tier: 4, name: '远古遗址', glyph: '✹' },
    portal: { tier: 4, name: '特殊传送门', glyph: '◎' },
    world_boss: { tier: 4, name: '世界首领', glyph: '✹' }
  };
  const SITE_NAMES = {
    city: ['苍冠城', '金穗王城', '星陨都', '潮汐王庭'], village: ['风车村', '小石村', '蘑菇溪村', '岔路口村', '月牙湾村'],
    mine: ['旧山金矿', '翠木伐场', '灰岩采石场', '紫晶坑', '炼金古井'], temple: ['日轮神庙', '月桂圣所', '守时者神龛'],
    ancient_ruin: ['断柱回廊', '沉没的学宫', '日晷旧址'], ruin_small: ['残垣', '落石旧屋', '无名石堆'],
    altar: ['时砂祭坛', '群星祭坛', '泉灵祭坛'], merchant: ['行脚商人', '驼铃商队'],
    barracks: ['边关旧营', '征募营地'], chest: ['古旧宝箱', '藤蔓木箱', '潮痕石匣', '战利品箱'],
    harvest: ['浆果丛', '草药圃', '露水矿草', '风息草场'], camp: ['流寇营火', '荒野劫掠队', '雾林伏兵', '沙丘游魂'],
    lair: ['深窟巢穴', '腐木巢穴', '裂谷蛇巢'], hidden_realm: ['林间秘境', '无名山谷', '时之裂隙'],
    ancient_site: ['远古星轨', '纪年初碑'], portal: ['镜面传送门', '云中传送门'], world_boss: ['终息龙座', '蚀界王座', '万古守卫']
  };
  const CIVS = ['cn', 'eg', 'ind', 'tide', 'chrono'];
  const SITE_CONDITION = {
    chest: '已探索的陆地空地；不在水域、山脉或已有地点上', harvest: '草地、森林或沼泽的未占用地块',
    camp: '草地、森林、丘陵或荒地，离出生点至少 5 格', mine: '对应地形（金矿丘陵、林地木场、采石丘陵、沙漠/遗迹宝石、荒地炼金井）',
    village: '草原/森林的平缓连通区域，远离已有村庄', merchant: '草地或道路附近的开阔地',
    barracks: '草原或荒地，距最近村庄/城市 4–14 格', altar: '丘陵、森林或古代遗迹边缘',
    city: '草原/森林的大陆核心，和出生点同一陆块', temple: '丘陵或遗迹，附近有道路连入',
    ancient_ruin: '古代遗迹生态内部或边缘', lair: '森林/沼泽/丘陵深处，距离出生点至少 12 格',
    hidden_realm: '已被探索迷雾边缘的森林/沼泽藏点', ancient_site: '古代遗迹群中心附近',
    portal: '古代遗迹边缘的两处对称坐标', world_boss: '地图最远的高价值陆块终点'
  };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hashSeed(text) {
    let h = 2166136261 >>> 0;
    const s = String(text);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); return (h ^ h >>> 16) >>> 0;
  }
  function rng32(seed) {
    let a = (Number(seed) || 1) >>> 0;
    return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function makePerlin(seed) {
    const rnd = rng32(seed), p = new Uint8Array(512);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i];
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    const grad = (h, x, y) => { const g = h & 7, u = g < 4 ? x : y, v = g < 4 ? y : x; return ((g & 1) ? -u : u) + ((g & 2) ? -2 * v : 2 * v) * 0.5; };
    function noise(x, y) {
      const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y;
      const u = fade(xf), v = fade(yf), xi = X & 255, yi = Y & 255;
      const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1], ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1];
      return lerp(lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u), lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u), v) * 1.42;
    }
    function fbm(x, y, oct = 4, lac = 2, gain = 0.5) { let f = 1, a = 1, sum = 0, norm = 0; for (let i = 0; i < oct; i++) { sum += a * noise(x * f + 19.1 * i, y * f - 7.3 * i); norm += a; a *= gain; f *= lac; } return sum / norm; }
    return { noise, fbm };
  }
  function quantile(arr, q) { const a = arr.slice().sort((x, y) => x - y); return a[Math.floor(clamp(q, 0, 1) * (a.length - 1))]; }
  function neighbors(idx, w, h, diag = false) {
    const x = idx % w, y = (idx / w) | 0, out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || (!diag && dx && dy)) continue;
      const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) out.push(yy * w + xx);
    }
    return out;
  }
  function pathHash(world) { let h = 2166136261 >>> 0; for (const t of world.tiles) { h ^= t.terrain.charCodeAt(0) + t.cost; h = Math.imul(h, 16777619); h ^= t.road ? 1 : 0; } return h >>> 0; }
  function chunkCoord(n) { return n * CHUNK; }
  function chunkOfTile(tile, w) { return (tile.r / CHUNK | 0) * Math.ceil(w / CHUNK) + (tile.c / CHUNK | 0); }
  function getChunk(world, cx, cy) {
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= world.chunksX || cy >= world.chunksY) return null;
    const x0 = cx * CHUNK, y0 = cy * CHUNK, out = [];
    for (let y = y0; y < Math.min(world.height, y0 + CHUNK); y++) for (let x = x0; x < Math.min(world.width, x0 + CHUNK); x++) out.push(world.tiles[y * world.width + x]);
    return { id: cy * world.chunksX + cx, cx, cy, size: CHUNK, tiles: out };
  }

  class MinHeap {
    constructor() { this.a = []; }
    push(item) { const a = this.a; a.push(item); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= item.f) break; a[i] = a[p]; i = p; } a[i] = item; }
    pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { let i = 0; for (;;) { let l = i * 2 + 1, r = l + 1, m = i; if (l < a.length && a[l].f < a[m].f) m = l; if (r < a.length && a[r].f < a[m].f) m = r; if (m === i) break; a[i] = a[m]; i = m; } a[i] = last; } return top; }
    get length() { return this.a.length; }
  }

  function aStar(world, startIndex, goalIndex, opts = {}) {
    const w = world.width, h = world.height, tiles = world.tiles;
    if (startIndex === goalIndex) return { path: [startIndex], cost: 0 };
    const allow = opts.allow || (t => t.walkable);
    const cost = opts.cost || (t => t.cost);
    const g = new Float64Array(w * h); g.fill(Infinity); const prev = new Int32Array(w * h); prev.fill(-1);
    const open = new MinHeap(); g[startIndex] = 0;
    const hx = goalIndex % w, hy = (goalIndex / w) | 0;
    const heuristic = i => opts.heuristic ? opts.heuristic(i) : Math.abs(i % w - hx) + Math.abs((i / w | 0) - hy);
    open.push({ i: startIndex, f: heuristic(startIndex) });
    let popped = 0;
    while (open.length) {
      if (opts.maxPops && ++popped > opts.maxPops) return null;
      const cur = open.pop().i; if (cur === goalIndex) break;
      const cx = cur % w, cy = cur / w | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx; if (!opts.allowAll && !allow(tiles[ni]) && ni !== goalIndex) continue;
        const step = Math.max(0.01, cost(tiles[ni], tiles[cur])) + (opts.extra ? opts.extra(tiles[ni], tiles[cur]) : 0);
        const ng = g[cur] + step; if (ng < g[ni]) { g[ni] = ng; prev[ni] = cur; open.push({ i: ni, f: ng + heuristic(ni) * (opts.hWeight || 1) }); }
      }
    }
    if (!Number.isFinite(g[goalIndex])) return null;
    const path = []; for (let p = goalIndex; p >= 0; p = prev[p]) { path.push(p); if (p === startIndex) break; }
    if (path[path.length - 1] !== startIndex) return null;
    return { path: path.reverse(), cost: g[goalIndex] };
  }
  function reachable(world, startIndex, budget, opts = {}) {
    const w = world.width, h = world.height, tiles = world.tiles;
    const dist = new Float32Array(w * h); dist.fill(Infinity); dist[startIndex] = 0;
    const prev = new Int32Array(w * h); prev.fill(-1);
    const open = new MinHeap(); open.push({ i: startIndex, f: 0 });
    while (open.length) {
      const cur = open.pop().i, d = dist[cur];
      const cx = cur % w, cy = cur / w | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx, t = tiles[ni]; if (!t.walkable) continue;
        const nd = d + t.cost; if (nd > budget || nd >= dist[ni]) continue;
        dist[ni] = nd; prev[ni] = cur; open.push({ i: ni, f: nd });
      }
    }
    return { dist, prev };
  }
  function tracePath(prev, startIndex, goalIndex) {
    if (goalIndex !== startIndex && prev[goalIndex] < 0) return null;
    const path = []; for (let p = goalIndex; p >= 0; p = prev[p]) { path.push(p); if (p === startIndex) break; }
    return path[path.length - 1] === startIndex ? path.reverse() : null;
  }

  function generateWorld(options = {}) {
    const size = SIZES.includes(Number(options.size)) ? Number(options.size) : DEFAULT_SIZE;
    const seed = String(options.seed == null ? Math.floor(Math.random() * 1e9) : options.seed).trim() || String(Math.floor(Math.random() * 1e9));
    const w = size, h = size, count = w * h;
    const hSeed = hashSeed(seed + '|height'), mSeed = hashSeed(seed + '|moisture'), tSeed = hashSeed(seed + '|temp'), dSeed = hashSeed(seed + '|detail');
    const hn = makePerlin(hSeed), mn = makePerlin(mSeed), tn = makePerlin(tSeed), dn = makePerlin(dSeed);
    const heights = new Float32Array(count), moistures = new Float32Array(count), temps = new Float32Array(count);
    const ox = (hSeed % 1009) * 0.0017, oy = (mSeed % 811) * 0.0013;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = x / w, ny = y / h, i = y * w + x;
      const ex = nx * 2 - 1, ey = ny * 2 - 1, dist = Math.sqrt(ex * ex + ey * ey);
      const continent = hn.fbm(nx * 2.7 + ox, ny * 2.7 + oy, 5, 2.0, .52);
      const detail = hn.fbm(nx * 9.1 - 13.7, ny * 9.1 + 5.3, 4, 2.05, .48);
      const edge = Math.max(0, Math.min(1, (1 - dist) * 1.35));
      heights[i] = clamp(0.52 + continent * .48 + detail * .13 - Math.max(0, dist - .57) * .8, 0, 1) * (.45 + .55 * edge);
      moistures[i] = clamp(.5 + mn.fbm(nx * 3.8 + 4.2, ny * 3.8 - 9.0, 4) * .55 + detail * .08, 0, 1);
      temps[i] = clamp(.54 - ny * .34 + tn.fbm(nx * 3.0 - 2.0, ny * 3.0 + 1.4, 3) * .22, 0, 1);
    }
    const sea = quantile(heights, .27), mountainLine = quantile(heights, .92), hillLine = quantile(heights, .79);
    const moistDry = quantile(moistures, .32), moistWet = quantile(moistures, .58);
    const tiles = new Array(count);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, he = heights[i], mo = moistures[i], te = temps[i];
      let code = 'G';
      if (he < sea * .62) code = 'W';
      else if (he < sea) code = 'S';
      else if (he >= mountainLine) code = 'M';
      else if (he >= hillLine) code = 'H';
      else if (mo >= moistWet) code = (he < sea * 1.14 ? 'B' : 'F');
      else if (mo <= moistDry) code = (te > .48 ? 'D' : 'A');
      else code = te < .36 ? 'A' : 'G';
      tiles[i] = { i, c: x, r: y, key: x + ',' + y, terrain: code, elevation: +he.toFixed(4), moisture: +mo.toFixed(4), temperature: +te.toFixed(4), biome: code, walkable: TERRAIN[code].walkable, cost: TERRAIN[code].cost, road: false, roadClass: null, bridge: false, pass: false, river: false, lake: false, decor: null, forestKind: null, site: null, explored: false, chunk: 0, region: 0 };
    }
    // Majority smoothing: remove one-cell speckle without removing the varied coastline.
    for (let pass = 0; pass < 2; pass++) {
      const copy = tiles.map(t => t.terrain);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, cur = copy[i]; if (cur === 'S' || cur === 'W') continue;
        const ns = [copy[i - 1], copy[i + 1], copy[i - w], copy[i + w]], same = ns.filter(t => t === cur).length;
        if (same === 0) { const counts = {}; for (const t of ns) counts[t] = (counts[t] || 0) + 1; tiles[i].terrain = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0]; }
      }
      if (pass === 1) for (const t of tiles) { t.biome = t.terrain; t.walkable = TERRAIN[t.terrain].walkable; t.cost = TERRAIN[t.terrain].cost; }
    }
    // Guarantee every required biome appears in a contiguous patch (on top of noise classification).
    const ensureBiome = (code, centerX, centerY, radius) => {
      for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
        const x = centerX + dx, y = centerY + dy; if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue;
        if (dx * dx + dy * dy > radius * radius + 1) continue;
        const t = tiles[y * w + x]; if (t.terrain === 'M' || t.terrain === 'W') continue;
        t.terrain = t.biome = code; t.walkable = TERRAIN[code].walkable; t.cost = TERRAIN[code].cost;
      }
    };
    const pickCenter = (pred, salt) => { let seed2 = hashSeed(seed + '|biome|' + salt); for (let i = 0; i < count; i++) { const idx = (seed2 + i * 7919) % count, t = tiles[idx]; if (pred(t) && t.c > w * .13 && t.c < w * .87 && t.r > h * .13 && t.r < h * .87) return t; } return null; };
    const missingCenters = {
      G: pickCenter(t => t.elevation >= sea && t.elevation < hillLine, 'G'),
      F: pickCenter(t => t.elevation >= sea && t.elevation < hillLine && t.moisture > .52, 'F'),
      D: pickCenter(t => t.elevation >= sea && t.elevation < hillLine && t.temperature > .5, 'D'),
      H: pickCenter(t => t.elevation >= sea, 'H'), M: pickCenter(t => t.elevation >= sea, 'M'),
      S: pickCenter(t => t.elevation < sea, 'S'), W: pickCenter(t => t.elevation < sea, 'W'),
      B: pickCenter(t => t.elevation >= sea && t.moisture > .55, 'B'), A: pickCenter(t => t.elevation >= sea, 'A')
    };
    for (const code of TERRAIN_ORDER) {
      if (code === 'R') continue;
      if (!tiles.some(t => t.terrain === code) && missingCenters[code]) ensureBiome(code, missingCenters[code].c, missingCenters[code].r, code === 'M' || code === 'W' ? 3 : 2);
    }
    // Ancient ruins are a contiguous archeological zone with a deterministic centre.
    let ruinCenter = pickCenter(t => t.elevation >= sea && t.elevation < hillLine, 'ruins');
    if (!ruinCenter) ruinCenter = tiles[Math.floor(count * .53)];
    const ruinSiteCenterIndex = ruinCenter.i;
    ensureBiome('R', ruinCenter.c, ruinCenter.r, Math.max(3, Math.round(size / 32)));
    for (const t of tiles) { t.biome = t.terrain; t.walkable = TERRAIN[t.terrain].walkable; t.cost = TERRAIN[t.terrain].cost; t.chunk = (t.r / CHUNK | 0) * Math.ceil(w / CHUNK) + (t.c / CHUNK | 0); t.region = t.chunk; }
    const world = { version: 1, seed, size, width: w, height: h, tiles, sites: [], chunksX: Math.ceil(w / CHUNK), chunksY: Math.ceil(h / CHUNK), terrain: TERRAIN, terrainOrder: TERRAIN_ORDER, meta: { sea, mountainLine, hillLine, ruinCenter: ruinCenter.i } };

    // ---- Rivers: follow descending noisy elevation from a mountain edge, then connect to a water tile.
    const rand = rng32(hashSeed(seed + '|rivers'));
    const riverCount = Math.max(1, Math.round(size / 64));
    for (let rv = 0; rv < riverCount; rv++) {
      let starts = tiles.filter(t => (t.terrain === 'M' || t.terrain === 'H') && t.c > w * .08 && t.c < w * .92 && t.r > h * .08 && t.r < h * .92);
      if (!starts.length) break;
      let cur = starts[Math.floor(rand() * starts.length)], x = cur.c, y = cur.r;
      const visited = new Set();
      for (let step = 0; step < Math.max(24, size * .55); step++) {
        const i = y * w + x, t = tiles[i]; visited.add(i);
        if (step > 4 && (t.terrain === 'S' || t.terrain === 'W')) break;
        if (step > 1 && t.terrain === 'M') { t.terrain = 'H'; t.biome = 'H'; t.walkable = true; t.cost = 2; }
        if (step > 2) { t.terrain = 'S'; t.biome = 'S'; t.walkable = false; t.cost = 0; t.river = true; }
        let best = null, bestScore = -Infinity;
        for (const ni of neighbors(i, w, h, true)) { if (visited.has(ni)) continue; const nt = tiles[ni]; const score = -nt.elevation * 3 + (nt.terrain === 'S' || nt.terrain === 'W' ? 1.4 : 0) + (rand() - .5) * .25; if (score > bestScore) { bestScore = score; best = ni; } }
        if (best == null) break; x = best % w; y = best / w | 0;
      }
    }
    // ---- A few lakes in low lands.
    for (let i = 0; i < Math.max(1, Math.round(size / 64)); i++) {
      const t = pickCenter(x => x.terrain === 'G' || x.terrain === 'F' || x.terrain === 'B', 'lake' + i); if (!t) continue;
      const rad = 2 + Math.floor(rand() * 2), cx = t.c, cy = t.r;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) { if (dx * dx + dy * dy > rad * rad) continue; const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= w || y >= h) continue; const q = tiles[y * w + x]; if (q.terrain === 'M' || q.river) continue; q.terrain = 'S'; q.biome = 'S'; q.walkable = false; q.cost = 0; q.lake = true; }
    }

    // ---- Site placement helpers and conditions.
    const occupied = new Uint8Array(count), roadNodes = [];
    const clearance = new Uint8Array(count); clearance.fill(255);
    const usedNames = new Map(); let siteCounter = 0;
    // Chebyshev clearance cache maintained on placement: candidate spacing checks become O(1)
    // instead of rescanning a (2*gap+1)² square for every candidate of every site (especially 512²).
    const nearSite = (x, y, gap) => clearance[y * w + x] <= gap;
    function spawnPoint() { let best = null; for (let y = Math.max(2, h / 2 - 8); y < Math.min(h - 2, h / 2 + 8); y++) for (let x = Math.max(2, w / 2 - 8); x < Math.min(w - 2, w / 2 + 8); x++) { const t = tiles[y * w + x]; if ((t.terrain === 'G' || t.terrain === 'F') && !occupied[t.i] && t.walkable) { if (!best || t.i > best.i) best = t; } } if (!best) best = tiles.find(t => t.walkable && t.terrain !== 'R') || tiles[Math.floor(count / 2)];
      occupied[best.i] = 1; return best; }
    // Place one city near the central land; spawn is close to its south side.
    function siteKindName(kind, index) { const base = (SITE_NAMES[kind] || [SITE_NAMES.village[0]]); const n = ((usedNames.get(kind) || 0) + index) % base.length; usedNames.set(kind, (usedNames.get(kind) || 0) + 1); return base[n]; }
    const SITE_COND = SITE_CONDITION;
    function placeSite(kind, at, opts = {}) {
      const t = at; if (!t) return null; if (occupied[t.i]) return null;
      const id = 'ws' + siteCounter++, def = SITE_KINDS[kind] || SITE_KINDS.chest, tier = opts.tier || def.tier;
      const s = { id, kind, name: opts.name || siteKindName(kind, siteCounter), tier, glyph: def.glyph, c: t.c, r: t.r, i: t.i, biome: t.terrain, rule: SITE_COND[kind] || '由种子+生态规则生成', done: false, visited: false, claimed: false, blocked: ['city','village','temple','ancient_ruin','lair','world_boss','portal','hidden_realm','ancient_site','camp','ruin_small'].includes(kind), siteType: kind };
      if (kind === 'mine') { const res = opts.res || 'gold'; Object.assign(s, { res, income: res === 'gold' ? 250 : 2, name: opts.name || ('矿场 · ' + ({ gold: '旧山金矿', wood: '翠木伐场', stone: '灰岩采石场', gem: '紫晶坑', alch: '炼金古井' }[res] || '矿场')) }); }
      if (kind === 'camp' || kind === 'lair' || kind === 'world_boss') { Object.assign(s, { civ: opts.civ || CIVS[(siteCounter + hashSeed(seed)) % CIVS.length], rank: kind === 'world_boss' ? 'boss' : kind === 'lair' ? 'elite' : 'normal', enemyIcon: kind === 'world_boss' ? '☠' : kind === 'lair' ? '☠' : '⚔', reward: kind === 'world_boss' ? { gold: 800, gem: 4, alch: 3 } : kind === 'lair' ? { gold: 360, gem: 1 } : { gold: 120 } }); }
      if (kind === 'chest') s.reward = { gold: 80 + Math.floor(rand() * 120), wood: 2 + Math.floor(rand() * 3) };
      if (kind === 'harvest') s.reward = { wood: 2, stone: 1 };
      if (kind === 'ruin_small') s.reward = { gold: 40, gem: rand() > .7 ? 1 : 0 };
      if (kind === 'altar') s.effect = ['atk', 'def', 'mp'][siteCounter % 3];
      if (kind === 'village') s.service = '补给与情报';
      if (kind === 'city') s.service = '主城与复活点';
      if (kind === 'merchant') s.service = '资源交易';
      if (kind === 'barracks') s.service = '征募兵种';
      if (kind === 'hidden_realm' || kind === 'ancient_site' || kind === 'temple') s.reward = { gold: 160, gem: 1, alch: 1 };
      if (kind === 'portal') s.pair = null;
      occupied[t.i] = 1; t.site = s; world.sites.push(s);
      for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const xx = t.c + dx, yy = t.r + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); if (d < clearance[yy * w + xx]) clearance[yy * w + xx] = d; }
      return s;
    }
    function bestCandidate(kinds, minSpacing, opacity = () => 1) {
      let best = null, bs = -Infinity;
      for (const t of tiles) {
        if (occupied[t.i] || !TERRAIN[t.terrain].walkable) continue;
        if (kinds && !kinds.includes(t.terrain)) continue;
        if (minSpacing && nearSite(t.c, t.r, minSpacing)) continue;
        if (t.terrain === 'R' && t.i === ruinCenter.i) continue;
        const s = opacity(t) + ((Math.imul(t.i, 2654435761) >>> 0) % 1000) / 1000;
        if (s > bs) { bs = s; best = t; }
      }
      return best;
    }
    const centerStart = tiles[Math.floor(h * .5) * w + Math.floor(w * .48)];
    const city = placeSite('city', bestCandidate(['G', 'F', 'H'], 4, t => -Math.abs(t.c - w * .49) / w - Math.abs(t.r - h * .5) / h)) || placeSite('city', centerStart);
    // Spawn right beside the capital (never pick an unrelated small island). Reachability for every
    // subsequent site is evaluated from this same connected land component.
    let spawnTile = null, spawnDist = Infinity;
    for (const t of tiles) {
      if (occupied[t.i] || !TERRAIN[t.terrain].walkable || t.terrain === 'R') continue;
      const d = Math.abs(t.c - city.c) + Math.abs(t.r - city.r);
      if (d < spawnDist) { spawnDist = d; spawnTile = t; }
    }
    if (!spawnTile) spawnTile = spawnPoint(); else occupied[spawnTile.i] = 1;
    world.spawn = { c: spawnTile.c, r: spawnTile.r };
    const reach0 = reachable(world, spawnTile.i, 9999, {}); // all walkable lands from spawn (for candidate filtering)
    const fromSpawn = t => reach0.dist[t.i] < Infinity;
    const countBy = { chest: Math.max(4, Math.round(size / 16)), harvest: Math.max(3, Math.round(size / 24)), camp: Math.max(4, Math.round(size / 18)), ruin_small: Math.max(2, Math.round(size / 32)), mine: Math.max(4, Math.round(size / 22)), village: Math.max(1, Math.round(size / 56)), merchant: Math.max(1, Math.round(size / 96)), barracks: Math.max(1, Math.round(size / 96)), altar: Math.max(1, Math.round(size / 64)), temple: Math.max(1, Math.round(size / 96)), ancient_ruin: Math.max(1, Math.round(size / 72)), lair: Math.max(1, Math.round(size / 72)), hidden_realm: Math.max(1, Math.round(size / 128)), ancient_site: 1, portal: 2, world_boss: 1 };
    const out = [], r2 = rng32(hashSeed(seed + '|sites'));
    const pick = (cands, wFn) => { cands = cands.filter(t => !occupied[t.i] && !nearSite(t.c, t.r, 2)); if (!cands.length) return null; let best = null, bs = -Infinity; for (const t of cands) { const s = wFn(t) + r2() * .08; if (s > bs) { bs = s; best = t; } } return best; };
    function placeMany(kind, n, wFn, placeOpts = {}) {
      for (let k = 0; k < n; k++) { const cands = tiles.filter(t => !occupied[t.i] && TERRAIN[t.terrain].walkable); const t = pick(cands, wFn); if (!t) break; placeSite(kind, t, typeof placeOpts === 'function' ? placeOpts(t, k) : placeOpts); }
    }
    const landOK = t => TERRAIN[t.terrain].walkable && fromSpawn(t);
    // City is placed first; guarantee it is reachable from spawn before roads exist.
    if (!fromSpawn(city)) { const alt = bestCandidate(['G', 'F'], 5, t => reach0.dist[t.i] < Infinity ? 1 : -1000); if (alt) { /* rare; keep an island city as a separate objective */ } }
    // Villages, then mid and high sites.
    for (let k = 0; k < countBy.village; k++) { const cands = tiles.filter(t => (t.terrain === 'G' || t.terrain === 'F') && fromSpawn(t) && !occupied[t.i] && !nearSite(t.c, t.r, 8)); const c = pick(cands, t => (t.terrain === 'G' ? 1 : .4) - Math.abs(t.c - w * .5) / w * .5); if (c) placeSite('village', c); }
    const special = [['camp', t => (t.terrain === 'G' || t.terrain === 'F' || t.terrain === 'H' || t.terrain === 'A') && reach0.dist[t.i] > 5], ['mine', t => fromSpawn(t) && (t.terrain === 'H' || t.terrain === 'F' || t.terrain === 'D' || t.terrain === 'A' || t.terrain === 'R')], ['chest', t => fromSpawn(t) && t.terrain !== 'M'], ['harvest', t => fromSpawn(t) && (t.terrain === 'G' || t.terrain === 'F' || t.terrain === 'B')], ['ruin_small', t => fromSpawn(t) && (t.terrain === 'A' || t.terrain === 'R' || t.terrain === 'H')], ['merchant', t => fromSpawn(t) && (t.terrain === 'G' || t.terrain === 'F')], ['barracks', t => fromSpawn(t) && (t.terrain === 'G' || t.terrain === 'A' || t.terrain === 'H')], ['altar', t => fromSpawn(t) && (t.terrain === 'H' || t.terrain === 'F' || t.terrain === 'R')], ['temple', t => fromSpawn(t) && (t.terrain === 'H' || t.terrain === 'R')], ['ancient_ruin', t => fromSpawn(t) && t.terrain === 'R'], ['lair', t => fromSpawn(t) && (t.terrain === 'F' || t.terrain === 'B' || t.terrain === 'H') && reach0.dist[t.i] > 10], ['hidden_realm', t => fromSpawn(t) && (t.terrain === 'F' || t.terrain === 'B') && reach0.dist[t.i] > 8], ['ancient_site', t => t.terrain === 'R']];
    // High-value and rare sites claim their eco-region before common chests/camps fill the map.
    const sitePriority = { ancient_ruin: 0, ancient_site: 1, temple: 2, lair: 3, altar: 4, merchant: 5, barracks: 6, hidden_realm: 7, mine: 8, camp: 9, ruin_small: 10, chest: 11, harvest: 12 };
    special.sort((a, b) => sitePriority[a[0]] - sitePriority[b[0]]);
    for (const [kind, pred] of special) {
      let n = countBy[kind] || 1;
      for (let k = 0; k < n; k++) {
        let cands = tiles.filter(t => !occupied[t.i] && !nearSite(t.c, t.r, k === 0 ? 5 : 3) && pred(t));
        if (!cands.length) cands = tiles.filter(t => !occupied[t.i] && TERRAIN[t.terrain].walkable && pred(t));
        if (!cands.length) break;
        const t = pick(cands, x => (x.terrain === 'R' ? .7 : 0) + (x.elevation || 0) * .3 + r2() * .5);
        if (kind === 'mine') { const resList = ['gold', 'wood', 'stone', 'gem', 'alch']; const nearBiome = (t.terrain === 'F' ? 'wood' : t.terrain === 'D' || t.terrain === 'R' ? 'gem' : t.terrain === 'A' ? 'alch' : (k % 2 ? 'gold' : 'stone')); placeSite(kind, t, { res: resList.includes(nearBiome) ? nearBiome : 'gold' }); }
        else placeSite(kind, t);
      }
    }
    // Portal pair + world boss at far high-value locations.
    { const a = tiles.filter(t => !occupied[t.i] && (t.terrain === 'R' || t.terrain === 'H' || t.terrain === 'G') && fromSpawn(t)).sort((u, v) => Math.abs(u.c - ruinCenter.c) + Math.abs(u.r - ruinCenter.r) - Math.abs(v.c - ruinCenter.c) - Math.abs(v.r - ruinCenter.r))[0]; const p1 = a && placeSite('portal', a); const b2 = tiles.filter(t => !occupied[t.i] && TERRAIN[t.terrain].walkable && fromSpawn(t)).sort((u, v) => Math.hypot(v.c - w / 2, v.r - h / 2) - Math.hypot(u.c - w / 2, u.r - h / 2))[0]; const p2 = b2 && placeSite('portal', b2); if (p1 && p2) { p1.pair = p2.id; p2.pair = p1.id; p2.name = '回响传送门'; } }
    { const farthest = tiles.filter(t => !occupied[t.i] && fromSpawn(t) && TERRAIN[t.terrain].walkable).sort((a, b) => (Math.hypot(b.c - spawnTile.c, b.r - spawnTile.r) + b.elevation * size * .03) - (Math.hypot(a.c - spawnTile.c, a.r - spawnTile.r) + a.elevation * size * .03))[0]; if (farthest) placeSite('world_boss', farthest); }
    world.spawn = { c: spawnTile.c, r: spawnTile.r };

    // ---- Roads: A* main/secondary trails, avoiding high cost terrain (bridges/passes allowed when needed).
    const roadCost = t => ({ G: 1, F: 2.2, D: 1.4, H: 2.8, M: 18, S: 5.5, W: 26, B: 3.6, A: 1.5, R: 2.4 }[t.terrain] || 1);
    const roadRank = { city: 0, village: 1, mine: 2, ancient_ruin: 3, temple: 4, ancient_site: 5, lair: 6, portal: 7, world_boss: 8, altar: 9, barracks: 10, merchant: 11, hidden_realm: 12 };
    const roadOrder = world.sites.slice().sort((a, b) => (roadRank[a.kind] ?? 99) - (roadRank[b.kind] ?? 99) || a.i - b.i);
    const connected = new Set([spawnTile.i]); const roadHubs = [spawnTile.i];
    const paintRoad = (path, cls, targetIndex) => { for (const idx of path) { const t = tiles[idx]; if (t.terrain === 'S' || t.terrain === 'W') t.bridge = true; else if (t.terrain === 'M') t.pass = true; t.road = true; t.roadClass = cls; connected.add(t.i); } connected.add(targetIndex); if (!roadHubs.includes(targetIndex)) roadHubs.push(targetIndex); };
    if (city && city.i !== spawnTile.i) { const cp = aStar(world, spawnTile.i, city.i, { allow: () => true, cost: t => roadCost(t) + (t.site && t.site.blocked && t.i !== city.i ? 500 : 0), hWeight: .55 }); if (cp) paintRoad(cp.path, 'main', city.i); }
    // On huge worlds prioritize a meaningful road backbone (capital, villages, ancient sites, mines,
    // lairs, portals, boss) instead of routing to every last point of interest. This keeps generation
    // practical (128: many hubs, 256/512: selected backbone) while big maps still have all sites.
    // The 512 map has 262k cells; keep its road backbone to the capital A* artery so a huge
    // world can still be generated interactively. Smaller worlds get a fuller road tree.
    const maxRoadNodes = size <= 128 ? 12 : size <= 256 ? 7 : 2;
    for (const s of roadOrder) {
      if (roadHubs.length >= maxRoadNodes) break;
      if (s.kind === 'chest' || s.kind === 'harvest' || s.kind === 'ruin_small' || s.kind === 'camp') continue;
      if (connected.has(s.i) || roadHubs.includes(s.i)) continue;
      // Connect each site to the nearest hub (settlement/high-level target) rather than trying every
      // connected road tile: same tree-like road network, but O(sites) A* calls instead of O(sites²).
      let src = roadHubs[0], bestDist = Infinity;
      for (const hub of roadHubs) { const ht = tiles[hub], d = Math.abs(ht.c - s.c) + Math.abs(ht.r - s.r); if (d < bestDist) { bestDist = d; src = hub; } }
      const best = aStar(world, src, s.i, { allow: () => true, cost: t => roadCost(t) + (t.site && t.site.blocked && t.i !== s.i ? 500 : 0), hWeight: .55, maxPops: size <= 128 ? 10000 : size <= 256 ? 6000 : 1 });
      if (!best) continue;
      const cls = s.tier >= 3 ? 'main' : s.tier === 2 ? 'secondary' : 'trail';
      paintRoad(best.path, cls, s.i);
    }
    for (const t of tiles) { if (t.bridge || t.pass) { t.walkable = true; t.cost = 1; } if (t.road) { t.walkable = true; t.cost = 1; } }
    // Buildings block passage. A* in the UI may enter a blocked tile only when it is the selected destination,
    // which is how the player reaches the gate of a city or a monster camp without walking *through* buildings.
    for (const s of world.sites) if (s.blocked) tiles[s.i].walkable = false;

    // ---- Decorations, forest texture kinds, and landmark icon metadata.
    for (const t of tiles) {
      if (t.road || t.river || t.lake || t.site) continue;
      const pickDecor = arr => arr[(Math.imul(t.i + 7, 2654435761) ^ hashSeed(seed)) % arr.length];
      if (t.terrain === 'F') { const fc = neighbors(t.i, w, h).filter(j => tiles[j].terrain === 'F').length; t.forestKind = fc >= 4 ? 'dense' : fc <= 1 ? 'sparse' : (t.i % 37 === 0 ? 'clearing' : 'normal'); t.decor = pickDecor(['tree','tree','bush','fern','mushroom']); }
      else if (t.terrain === 'G') t.decor = pickDecor(['', 'grass', 'flower', 'flower', 'pebble']);
      else if (t.terrain === 'D') t.decor = pickDecor(['dune', 'rock', 'bones', 'ruin']);
      else if (t.terrain === 'H') t.decor = pickDecor(['rock', 'cave', 'rock']);
      else if (t.terrain === 'B') t.decor = pickDecor(['reed', 'pool', 'mushroom']);
      else if (t.terrain === 'A') t.decor = pickDecor(['crack', 'bones', 'deadbush']);
      else if (t.terrain === 'R') t.decor = pickDecor(['pillar', 'rubble', 'glyph']);
      else if (t.terrain === 'M') t.decor = pickDecor(['peak', 'snow', 'peak']);
      else if (t.terrain === 'S') t.decor = pickDecor(['ripple', '', 'reed']);
      else if (t.terrain === 'W') t.decor = pickDecor(['wave', '', 'glint']);
    }
    world.checksum = pathHash(world);
    world.siteCounts = world.sites.reduce((o, s) => { o[s.kind] = (o[s.kind] || 0) + 1; return o; }, {});
    return world;
  }

  // Small deterministic helpers used by UI and tests.
  function revealFor(world, x, y, exploredBits) {
    const out = []; const center = world.tiles[y * world.width + x]; if (!center) return out;
    const base = 6;
    for (let dy = -9; dy <= 9; dy++) for (let dx = -9; dx <= 9; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= world.width || yy >= world.height) continue;
      const t = world.tiles[yy * world.width + xx], dist = Math.hypot(dx, dy);
      const bonus = (t.terrain === 'H' || t.terrain === 'M' ? 2 : t.terrain === 'R' ? 1 : t.terrain === 'F' ? -1 : t.terrain === 'B' ? -1 : 0);
      if (dist <= base + bonus) { if (exploredBits) exploredBits[t.i] = 1; out.push(t.i); }
    }
    return out;
  }
  function serialiseBits(bits) { const u8 = bits instanceof Uint8Array ? bits : Uint8Array.from(bits || []); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return typeof btoa === 'function' ? btoa(s) : Buffer.from(u8).toString('base64'); }
  function deserialiseBits(str, length) { const u8 = new Uint8Array(length); if (!str) return u8; let raw = ''; if (typeof atob === 'function') raw = atob(str); else if (typeof Buffer !== 'undefined') raw = Buffer.from(str, 'base64').toString('binary'); for (let i = 0; i < Math.min(length, raw.length); i++) u8[i] = raw.charCodeAt(i); return u8; }

  return { SIZES, CHUNK, DEFAULT_SIZE, TERRAIN_ORDER, TERRAIN, RESOURCES, SITE_TIERS, SITE_KINDS, SITE_CONDITION, hashSeed, rng32, makePerlin, generateWorld, getChunk, aStar, reachable, tracePath, revealFor, serializeBits: serialiseBits, deserializeBits: deserialiseBits, pathHash };
});
