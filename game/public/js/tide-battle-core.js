/*
 * 汐海战棋 · 潮汐战术核心
 * UMD, zero dependencies.  Browser: window.TideBattleCore (needs window.HT_DATA).
 * Node: require() works directly and also assigns globalThis.TideBattleCore.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var fs = require('fs');
    var path = require('path');
    var vm = require('vm');
    var data = root.HT_DATA;
    if (!data || !data.factions) {
      var sandbox = { window: {} };
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'hongtu-data.js'), 'utf8'), sandbox, { filename: 'hongtu-data.js' });
      data = sandbox.window.HT_DATA;
    }
    var api = factory(root, data);
    root.TideBattleCore = api;
    module.exports = api;
  } else {
    root.TideBattleCore = factory(root, root.HT_DATA);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, injectedData) {
  'use strict';

  var VERSION = '1.0.0';
  var COLS = 15;
  var ROWS = 11;
  var N = COLS * ROWS;
  var WIN_SCORE = 1e9;
  var SIDES = ['player', 'enemy'];
  var TYPES = ['sand', 'forest', 'hills', 'shallow', 'deep', 'ruin', 'rock', 'wreck'];
  var CORRIDOR = [4, 5, 6]; // clear tide lanes: they also guarantee left-right connectivity

  var TERRAIN = {
    sand: { name: '沙滩', glyph: '·', cost: 1, blocked: false, desc: '开阔沙地，无攻防修正。', combat: { atkPct: 0, defMod: 0, rangedPct: 0 } },
    forest: { name: '森林', glyph: '♣', cost: 2, blocked: false, desc: '林木掩护：防御 +1，远程攻击 -15%。', combat: { atkPct: 0, defMod: 1, rangedPct: -0.15 } },
    hills: { name: '丘陵', glyph: '⌒', cost: 2, blocked: false, desc: '高地视野：防御 +1，攻击 +5%，远程攻击 +15%。', combat: { atkPct: 0.05, defMod: 1, rangedPct: 0.15 } },
    shallow: { name: '浅水', glyph: '≈', cost: 2, blocked: false, desc: '涉水作战：防御 -1，攻击 -10%。', combat: { atkPct: -0.1, defMod: -1, rangedPct: 0 } },
    deep: { name: '深水', glyph: '≋', cost: 99, blocked: true, desc: '深水区不可通行。', combat: { atkPct: 0, defMod: 0, rangedPct: 0 } },
    ruin: { name: '古代遗迹', glyph: '▦', cost: 1, blocked: false, desc: '残垣可借力：攻击 +12%。', combat: { atkPct: 0.12, defMod: 0, rangedPct: 0 } },
    rock: { name: '岩石', glyph: '▲', cost: 99, blocked: true, desc: '嶙峋礁岩不可通行。', combat: { atkPct: 0, defMod: 0, rangedPct: 0 } },
    wreck: { name: '沉船', glyph: '⚓', cost: 1, blocked: false, desc: '船骸掩体：防御 +2，攻击 -5%。', combat: { atkPct: -0.05, defMod: 2, rangedPct: 0 } }
  };

  var THEMES = {
    reef: {
      name: '珊瑚礁盘', desc: '浅滩与深槽交错，沙洲和礁石星罗棋布。',
      weights: { sand: 24, forest: 7, hills: 8, shallow: 21, deep: 9, ruin: 7, rock: 7, wreck: 7 }
    },
    ruins: {
      name: '沉没遗迹', desc: '古代石构沉入海中，遗迹与残垣提供进攻之势。',
      weights: { sand: 15, forest: 5, hills: 8, shallow: 12, deep: 7, ruin: 27, rock: 10, wreck: 8 }
    },
    storm: {
      name: '风暴海岸', desc: '丘陵、密林与岩脊隆起，远程高地争夺尤为关键。',
      weights: { sand: 18, forest: 12, hills: 17, shallow: 9, deep: 8, ruin: 6, rock: 18, wreck: 4 }
    },
    wrecks: {
      name: '沉船墓场', desc: '破碎船骸与潮沟遍布，掩体和深水同样危险。',
      weights: { sand: 16, forest: 4, hills: 6, shallow: 19, deep: 12, ruin: 7, rock: 9, wreck: 23 }
    }
  };
  var THEME_ORDER = ['reef', 'ruins', 'storm', 'wrecks'];

  var SPELLS = {
    bolt: {
      id: 'bolt', name: '潮汐飞弹', icon: '✦', kind: 'damage', cost: 4, range: 5, target: 'enemy', min: 14, max: 20,
      desc: '对 5 格内一名敌人造成 14–20 点法术伤害；受结界与防御姿态减伤。'
    },
    ward: {
      id: 'ward', name: '海礁结界', icon: '◈', kind: 'defense', cost: 4, range: 3, target: 'ally', duration: 2,
      mods: { defFlat: 3, damageTakenPct: -0.2 },
      desc: '为 3 格内一名友军附加结界：防御 +3、受到伤害 -20%，持续 2 回合。'
    },
    heal: {
      id: 'heal', name: '潮汐愈合', icon: '✚', kind: 'heal', cost: 5, range: 3, target: 'ally', healMin: 24, healMax: 36,
      desc: '为 3 格内一名受伤友军恢复 24–36 点总生命；可补回阵亡兵员，不超过初始数量。'
    },
    slow: {
      id: 'slow', name: '缚潮术', icon: '❄', kind: 'control', cost: 3, range: 4, target: 'enemy', duration: 2,
      mods: { speed: -2, movement: -1 },
      desc: '使 4 格内一名敌人速度 -2、移动力 -1，持续 2 回合。'
    },
    haste: {
      id: 'haste', name: '顺流术', icon: '»', kind: 'support', cost: 3, range: 4, target: 'ally', duration: 2,
      mods: { speed: 2, movement: 2 },
      desc: '使 4 格内一名友军速度 +2、移动力 +2，持续 2 回合。'
    }
  };
  var SPELL_ORDER = ['bolt', 'ward', 'heal', 'slow', 'haste'];

  var SPECIALS = {
    eg: { id: 'soul_verdict', name: '亡者审判', range: 3, mult: 1.35, buff: null, desc: '对 3 格内一名敌人造成 135% 伤害，不触发反击。' },
    cn: { id: 'formation_break', name: '破阵突击', range: 2, mult: 1.45, buff: null, desc: '对 2 格内一名敌人造成 145% 伤害，不触发反击。' },
    ind: { id: 'steam_overload', name: '蒸汽过载', range: 4, mult: 1.25, buff: null, desc: '对 4 格内一名敌人造成 125% 伤害，不触发反击。' },
    tide: {
      id: 'tide_surge', name: '潮涌冲击', range: 3, mult: 1.3,
      buff: { id: 'tide_surge', name: '潮涌迟滞', rounds: 2, mods: { speed: -1, movement: -1 } },
      desc: '对 3 格内一名敌人造成 130% 伤害，并使其速度 -1、移动力 -1（2 回合），不触发反击。'
    },
    chrono: {
      id: 'time_rift', name: '时隙斩', range: 3, mult: 1.35,
      buff: { id: 'time_rift', name: '时隙错位', rounds: 2, mods: { speed: -2, movement: -1 } },
      desc: '对 3 格内一名敌人造成 135% 伤害，并使其速度 -2、移动力 -1（2 回合），不触发反击。'
    }
  };

  var DIFFICULTIES = {
    easy: {
      key: 'easy', label: '简单', order: 0, sample: 18, topK: 1, lookahead: 0, replyCap: 0, allyCap: 0, noise: 0.2,
      desc: '只评估一小批候选行动，偶尔会错过更优解。'
    },
    normal: {
      key: 'normal', label: '普通', order: 1, sample: 0, topK: 1, lookahead: 0, replyCap: 0, allyCap: 0, noise: 0,
      desc: '评估当前可执行的全部行动，选取即时收益最高的一项。'
    },
    hard: {
      key: 'hard', label: '困难', order: 2, sample: 0, topK: 6, lookahead: 1, replyCap: 24, allyCap: 16, noise: 0,
      desc: '先筛出最优候选，再推演对手下一手的最优反击。'
    },
    expert: {
      key: 'expert', label: '专家', order: 3, sample: 0, topK: 6, lookahead: 2, replyCap: 18, allyCap: 8, noise: 0,
      desc: '对最优候选进行两层应对推演：我方行动、敌方反击、我方后续应手。'
    }
  };

  // ---------------------------------------------------------------------------
  // Data and small utilities
  // ---------------------------------------------------------------------------

  function data() {
    var d = (root && root.HT_DATA) || injectedData;
    if (!d || !Array.isArray(d.factions) || !Array.isArray(d.heroes)) {
      throw new Error('TideBattleCore: 缺少 HT_DATA，请先加载 /js/hongtu-data.js');
    }
    return d;
  }

  function factionDef(key) {
    var d = data();
    var f = d.factions.find(function (x) { return x.key === key; });
    if (!f) throw new Error('TideBattleCore: 未知阵营 ' + key);
    return f;
  }

  function heroDef(heroId, factionKey, preferTactic) {
    var d = data();
    if (heroId) {
      var picked = d.heroes.find(function (h) { return h.id === heroId; });
      if (picked) return picked;
    }
    var list = d.heroes.filter(function (h) { return h.faction === factionKey; });
    if (preferTactic) {
      var tactic = list.find(function (h) { return h.roleCode === 'tactic'; });
      if (tactic) return tactic;
    }
    return list[0] || d.heroes[0];
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function otherSide(side) { return side === 'player' ? 'enemy' : 'player'; }
  function sideOrder(side) { return side === 'player' ? 0 : 1; }
  function keyOf(x, y) { return x + ',' + y; }
  function inBounds(x, y) { return x >= 0 && x < COLS && y >= 0 && y < ROWS; }

  function normPos(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return { x: a, y: b };
    if (a && typeof a === 'object') return { x: a.x, y: a.y };
    return { x: NaN, y: NaN };
  }

  function hexDistance(a, b, c, d) {
    var p1, p2;
    if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number') {
      p1 = { x: a, y: b }; p2 = { x: c, y: d };
    } else {
      p1 = normPos(a); p2 = normPos(b);
    }
    function cube(p) {
      var q = p.x - (p.y - (p.y & 1)) / 2;
      return { q: q, r: p.y };
    }
    var c1 = cube(p1), c2 = cube(p2);
    var dq = c1.q - c2.q, dr = c1.r - c2.r;
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
  }

  var EVEN_DIRS = [[-1, 0], [1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
  var ODD_DIRS = [[-1, 0], [1, 0], [0, -1], [1, -1], [0, 1], [1, 1]];

  function neighbors(x, y) {
    var p = normPos(x, y);
    var dirs = (p.y & 1) ? ODD_DIRS : EVEN_DIRS;
    var out = [];
    for (var i = 0; i < 6; i++) {
      var nx = p.x + dirs[i][0], ny = p.y + dirs[i][1];
      if (inBounds(nx, ny)) out.push({ x: nx, y: ny });
    }
    return out;
  }

  function hashSeed(seed) {
    var str = String(seed === undefined || seed === null ? 'tide-battle' : seed);
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15; h = Math.imul(h, 0x846ca68b);
    h ^= h >>> 16;
    return (h >>> 0) || 1;
  }

  function nextRandom(holder) {
    var t = holder.rngState = (holder.rngState + 0x6D2B79F5) | 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function randInt(holder, min, max) {
    return min + Math.floor(nextRandom(holder) * (max - min + 1));
  }

  function normalizeTheme(theme) {
    if (theme && THEMES[theme]) return theme;
    for (var i = 0; i < THEME_ORDER.length; i++) {
      var k = THEME_ORDER[i];
      if (THEMES[k].name === theme) return k;
    }
    return 'reef';
  }

  function normalizeDifficulty(d) {
    if (d && DIFFICULTIES[d]) return d;
    return 'normal';
  }

  function normalizeCounts(arr) {
    var out = [];
    for (var i = 0; i < 7; i++) {
      var n = Array.isArray(arr) ? Number(arr[i]) : 0;
      out.push(Number.isFinite(n) && n > 0 ? Math.min(99999, Math.floor(n)) : 0);
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Terrain generation
  // ---------------------------------------------------------------------------

  function tileFrom(type, x, y) {
    var d = TERRAIN[type];
    return {
      x: x, y: y, key: keyOf(x, y), type: type, terrain: type, name: d.name, glyph: d.glyph,
      cost: d.cost, blocked: d.blocked, desc: d.desc,
      combat: { atkPct: d.combat.atkPct, defMod: d.combat.defMod, rangedPct: d.combat.rangedPct }
    };
  }

  function weightedType(rng, weights, counts) {
    var total = 0;
    for (var i = 0; i < TYPES.length; i++) total += weights[TYPES[i]];
    var roll = nextRandom(rng) * total;
    for (var j = 0; j < TYPES.length; j++) {
      roll -= weights[TYPES[j]];
      if (roll <= 0) return TYPES[j];
    }
    return TYPES[TYPES.length - 1];
  }

  function generateGrid(seed, theme) {
    var themeKey = normalizeTheme(theme);
    var weights = THEMES[themeKey].weights;
    var rng = { rngState: hashSeed('grid|' + themeKey + '|' + (seed === undefined ? 1 : seed)) };
    var raw = [];
    var counts = {};
    TYPES.forEach(function (t) { counts[t] = 0; });

    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        var deploy = x <= 2 || x >= COLS - 3;
        var corridor = CORRIDOR.indexOf(y) !== -1;
        var w = {};
        for (var i = 0; i < TYPES.length; i++) {
          var t = TYPES[i];
          if ((deploy || corridor) && TERRAIN[t].blocked) { w[t] = 0; continue; }
          var base = weights[t] || 1;
          var same = 0;
          var ns = neighbors(x, y);
          for (var j = 0; j < ns.length; j++) {
            var nb = raw[ns[j].y * COLS + ns[j].x];
            if (nb && nb.type === t) same++;
          }
          // Neighbour clustering creates reefs, shoals and ridges instead of noise.
          w[t] = base * (1 + Math.min(3, same) * (TERRAIN[t].blocked ? 0.55 : 0.85));
        }
        var chosen = weightedType(rng, w, counts);
        counts[chosen]++;
        raw.push({ x: x, y: y, type: chosen });
      }
    }

    // Guarantee all eight terrain types. Blocked types are kept outside the clear corridor.
    for (var ti = 0; ti < TYPES.length; ti++) {
      var missing = TYPES[ti];
      if (counts[missing] > 0) continue;
      var isBlocked = !!TERRAIN[missing].blocked;
      var candidates = raw.filter(function (c) {
        if (c.x < 3 || c.x > COLS - 4) return false;
        if (isBlocked && CORRIDOR.indexOf(c.y) !== -1) return false;
        if (c.type === missing) return false;
        return counts[c.type] > 1;
      });
      candidates.sort(function (a, b) {
        // Replace an over-represented type; passable types prefer replacing obstacles.
        if (counts[b.type] !== counts[a.type]) return counts[b.type] - counts[a.type];
        var ab = TERRAIN[a.type].blocked ? 0 : 1;
        var bb = TERRAIN[b.type].blocked ? 0 : 1;
        return isBlocked ? (bb - ab) : (ab - bb);
      });
      var pool = candidates.slice(0, Math.min(8, candidates.length));
      var pick = pool[Math.floor(nextRandom(rng) * pool.length)];
      if (pick) {
        counts[pick.type]--;
        pick.type = missing;
        counts[missing] = 1;
      }
    }

    var tiles = raw.map(function (c) { return tileFrom(c.type, c.x, c.y); });
    return tiles;
  }

  function tileAt(state, x, y) {
    var p = normPos(x, y);
    if (!state || !state.grid || !inBounds(p.x, p.y)) return null;
    return state.grid.tiles[p.y * COLS + p.x] || null;
  }

  // ---------------------------------------------------------------------------
  // Unit helpers
  // ---------------------------------------------------------------------------

  function getUnit(state, ref) {
    if (!state || !ref) return null;
    if (typeof ref === 'object') return ref;
    for (var i = 0; i < state.units.length; i++) {
      if (state.units[i].uid === ref) return state.units[i];
    }
    return null;
  }

  function getActiveUnit(state) {
    if (!state || state.ended || !state.activeUid) return null;
    return getUnit(state, state.activeUid);
  }

  function getHero(state, side) {
    return state && state.heroes ? state.heroes[side] || null : null;
  }

  function countFromHp(hp, hpPerUnit) {
    return hp > 0 ? Math.ceil(hp / hpPerUnit) : 0;
  }

  function sumBuff(unit, key) {
    var total = 0;
    if (!unit || !Array.isArray(unit.buffs)) return 0;
    for (var i = 0; i < unit.buffs.length; i++) {
      var mods = unit.buffs[i].mods || {};
      if (typeof mods[key] === 'number') total += mods[key];
    }
    return total;
  }

  function effectiveSpeed(unit) {
    return Math.max(1, unit.speed + sumBuff(unit, 'speed'));
  }

  function effectiveMovement(unit) {
    return Math.max(1, unit.movement + sumBuff(unit, 'movement'));
  }

  function unitAt(state, p, ignoreUid) {
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (!u.alive || !u.pos) continue;
      if (ignoreUid && u.uid === ignoreUid) continue;
      if (u.pos.x === p.x && u.pos.y === p.y) return u;
    }
    return null;
  }

  function log(state, text, tone) {
    if (!Array.isArray(state.log)) state.log = [];
    state.log.push({ round: state.round, text: text, tone: tone || 'info' });
    if (state.log.length > 240) state.log.splice(0, state.log.length - 240);
  }

  function makeSpecial(factionKey, level) {
    var t = SPECIALS[factionKey] || SPECIALS.eg;
    return {
      id: t.id, name: t.name, range: t.range, mult: t.mult, desc: t.desc + '（每战一次）',
      buff: t.buff ? JSON.parse(JSON.stringify(t.buff)) : null,
      usesLeft: 1, maxUses: 1, target: 'enemy'
    };
  }

  function makeUnit(def, factionKey, index, side, count) {
    var lv = def.levels[0];
    var ranged = !!lv.ranged;
    var maxRet = Math.max(0, Number(lv.retaliate) || 0);
    var maxAmmo = ranged ? 4 : 0;
    var atk = Number(lv.atk) || 1;
    var minDmg = Math.max(1, Math.floor(atk * 0.8));
    return {
      uid: side + '-' + index, side: side, index: index, originalIndex: index,
      unitId: def.id, name: def.name, tier: def.tier || '', role: def.role || '', level: lv.level || 'Ⅰ',
      initialCount: count, count: count,
      hpPerUnit: Number(lv.hp) || 1, hpTotal: count * (Number(lv.hp) || 1), maxHpTotal: count * (Number(lv.hp) || 1),
      atk: atk, def: Number(lv.def) || 0, minDmg: minDmg, maxDmg: Math.max(minDmg, atk),
      speed: Number(lv.spd) || 1, movement: Number(lv.spd) || 1,
      ranged: ranged, range: ranged ? Math.max(1, Number(lv.range) || 1) : 1,
      ammo: maxAmmo, maxAmmo: maxAmmo, dodge: Number(lv.dodge) || 0,
      retaliations: maxRet, maxRetaliations: maxRet,
      status: { defending: false }, buffs: [],
      alive: count > 0, pos: null,
      moved: false, acted: false, waited: false,
      special: makeSpecial(factionKey, lv)
    };
  }

  function makeHero(def, side) {
    var maxMana = def.roleCode === 'tactic' ? 20 : 16;
    return {
      side: side, id: def.id, name: def.name, faction: def.faction,
      role: def.role || '', roleCode: def.roleCode || '', specialty: def.specialty || '',
      specialtyDesc: def.specialtyDesc || '',
      mana: maxMana, maxMana: maxMana, regen: 3,
      spellbook: SPELL_ORDER.slice(), spellsCast: 0
    };
  }

  // ---------------------------------------------------------------------------
  // Movement and pathfinding
  // ---------------------------------------------------------------------------

  function occupied(state, x, y, ignoreUid) {
    if (!inBounds(x, y)) return true;
    return !!unitAt(state, { x: x, y: y }, ignoreUid);
  }

  function reconstructPath(prev, startIdx, endIdx) {
    var out = [];
    var cur = endIdx;
    var guard = 0;
    while (cur !== -1 && cur !== undefined && guard++ < N + 2) {
      out.push({ x: cur % COLS, y: Math.floor(cur / COLS) });
      if (cur === startIdx) break;
      cur = prev[cur];
    }
    out.reverse();
    return out;
  }

  function reachable(state, unitRef) {
    var unit = getUnit(state, unitRef);
    if (!unit || !unit.alive || !unit.pos) return [];
    if (!state || !state.grid) return [];
    var startIdx = unit.pos.y * COLS + unit.pos.x;
    var budget = effectiveMovement(unit);
    var dist = new Array(N).fill(Infinity);
    var prev = new Array(N).fill(-1);
    dist[startIdx] = 0;
    var open = [{ idx: startIdx, cost: 0 }];
    while (open.length) {
      open.sort(function (a, b) { return a.cost - b.cost || a.idx - b.idx; });
      var cur = open.shift();
      if (cur.cost !== dist[cur.idx]) continue;
      var cx = cur.idx % COLS, cy = Math.floor(cur.idx / COLS);
      var ns = neighbors(cx, cy);
      for (var i = 0; i < ns.length; i++) {
        var nx = ns[i].x, ny = ns[i].y, ni = ny * COLS + nx;
        var tile = state.grid.tiles[ni];
        if (!tile || tile.blocked) continue;
        if (occupied(state, nx, ny, unit.uid)) continue;
        var nc = cur.cost + tile.cost;
        if (nc > budget) continue;
        if (nc < dist[ni]) {
          dist[ni] = nc;
          prev[ni] = cur.idx;
          open.push({ idx: ni, cost: nc });
        }
      }
    }
    var result = [];
    for (var idx = 0; idx < N; idx++) {
      if (dist[idx] === Infinity) continue;
      result.push({
        x: idx % COLS, y: Math.floor(idx / COLS), cost: dist[idx],
        path: reconstructPath(prev, startIdx, idx)
      });
    }
    result.sort(function (a, b) { return a.cost - b.cost || a.y - b.y || a.x - b.x; });
    return result;
  }

  // A* to one destination (unbounded). Occupancy blocks paths; the target tile must be free.
  function findPath(state, unitRef, target) {
    var unit = getUnit(state, unitRef);
    var dst = normPos(target);
    if (!unit || !unit.alive || !unit.pos || !inBounds(dst.x, dst.y)) return null;
    var dstTile = tileAt(state, dst);
    if (!dstTile || dstTile.blocked) return null;
    if (occupied(state, dst.x, dst.y, unit.uid)) return null;
    var startIdx = unit.pos.y * COLS + unit.pos.x;
    var goalIdx = dst.y * COLS + dst.x;
    if (startIdx === goalIdx) return [{ x: dst.x, y: dst.y }];
    var g = new Array(N).fill(Infinity);
    var prev = new Array(N).fill(-1);
    g[startIdx] = 0;
    var open = [{ idx: startIdx, f: hexDistance(unit.pos, dst) }];
    while (open.length) {
      open.sort(function (a, b) { return a.f - b.f || a.idx - b.idx; });
      var cur = open.shift();
      if (cur.idx === goalIdx) return reconstructPath(prev, startIdx, goalIdx);
      var cx = cur.idx % COLS, cy = Math.floor(cur.idx / COLS);
      var ns = neighbors(cx, cy);
      for (var i = 0; i < ns.length; i++) {
        var nx = ns[i].x, ny = ns[i].y, ni = ny * COLS + nx;
        var tile = state.grid.tiles[ni];
        if (!tile || tile.blocked) continue;
        if (occupied(state, nx, ny, unit.uid)) continue;
        var ng = g[cur.idx] + tile.cost;
        if (ng < g[ni]) {
          g[ni] = ng; prev[ni] = cur.idx;
          open.push({ idx: ni, f: ng + hexDistance({ x: nx, y: ny }, dst) });
        }
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Combat preview and resolution
  // ---------------------------------------------------------------------------

  function attackModesFor(attacker, target) {
    if (!attacker || !target || !attacker.alive || !target.alive || !attacker.pos || !target.pos) return [];
    if (attacker.side === target.side) return [];
    var d = hexDistance(attacker.pos, target.pos);
    var modes = [];
    if (d === 1) modes.push('melee');
    if (attacker.ranged && attacker.ammo > 0 && d >= 1 && d <= attacker.range) modes.push('ranged');
    return modes;
  }

  function getAttackModes(state, attackerUid, targetUid) {
    return attackModesFor(getUnit(state, attackerUid), getUnit(state, targetUid));
  }

  function unitCombatMods(state, attacker, target, mode, opts) {
    opts = opts || {};
    var aTile = attacker.pos ? tileAt(state, attacker.pos) : null;
    var dTile = target.pos ? tileAt(state, target.pos) : null;
    var ac = aTile ? aTile.combat : { atkPct: 0, defMod: 0, rangedPct: 0 };
    var dc = dTile ? dTile.combat : { atkPct: 0, defMod: 0, rangedPct: 0 };
    var atkPct = ac.atkPct + (mode === 'ranged' ? ac.rangedPct : 0) + sumBuff(attacker, 'atkPct');
    var defFlat = dc.defMod + sumBuff(target, 'defFlat') + (target.status && target.status.defending ? 3 : 0);
    var atkFlat = sumBuff(attacker, 'atkFlat');
    var diff = (attacker.atk + atkFlat) - (target.def + defFlat);
    var diffMult = diff >= 0 ? Math.min(2, 1 + 0.05 * diff) : Math.max(0.3, 1 / (1 + 0.05 * (-diff)));
    var dmgMult = Math.max(0.2, 1 + atkPct);
    if (target.status && target.status.defending) dmgMult *= 0.75;
    dmgMult *= Math.max(0.2, 1 + sumBuff(target, 'damageTakenPct'));
    if (mode === 'ranged' && hexDistance(attacker.pos, target.pos) > 1) {
      dmgMult *= Math.max(0.8, 1 - Math.min(0.2, Math.max(0, target.dodge) * 0.01));
    }
    var mult = opts.multiplier || (opts.special && attacker.special ? attacker.special.mult : 1);
    var min = Math.max(1, Math.round(attacker.count * attacker.minDmg * mult * diffMult * dmgMult));
    var max = Math.max(1, Math.round(attacker.count * attacker.maxDmg * mult * diffMult * dmgMult));
    if (max < min) max = min;
    return {
      min: min, max: max, diffMult: diffMult, dmgMult: dmgMult, atkPct: atkPct,
      defFlat: defFlat, attackerTile: aTile, defenderTile: dTile
    };
  }

  function _killsFor(hpBefore, hpAfter, hpPerUnit) {
    return Math.max(0, countFromHp(hpBefore, hpPerUnit) - countFromHp(Math.max(0, hpAfter), hpPerUnit));
  }

  function previewDamage(state, attackerRef, targetRef, options) {
    options = options || {};
    var attacker = getUnit(state, attackerRef), target = getUnit(state, targetRef);
    if (!attacker || !target || !attacker.alive || !target.alive) return { ok: false, error: '单位不存在或已阵亡', valid: false };
    if (attacker.side === target.side) return { ok: false, error: '只能攻击敌方单位', valid: false };
    var d = hexDistance(attacker.pos, target.pos);
    var requested = options.mode || 'auto';
    var mode = requested;
    if (mode === 'auto') mode = attacker.ranged && attacker.ammo > 0 ? 'ranged' : 'melee';
    if (mode !== 'melee' && mode !== 'ranged') return { ok: false, error: '未知攻击方式', valid: false };
    if (mode === 'ranged' && (!attacker.ranged || attacker.ammo <= 0)) {
      return { ok: false, error: attacker.ranged ? '弹药已经耗尽' : '该单位无法远程攻击', valid: false, mode: mode };
    }
    var inRange = mode === 'melee' ? d === 1 : (d >= 1 && d <= attacker.range);
    var bounds = unitCombatMods(state, attacker, target, mode, options);
    var hpAfterMin = Math.max(0, target.hpTotal - bounds.min);
    var hpAfterMax = Math.max(0, target.hpTotal - bounds.max);
    var retalPossible = mode === 'melee' && !options.noRetaliation && target.retaliations > 0 && target.hpTotal > bounds.min;
    var retalPreview = null;
    if (retalPossible) {
      var surviveHp = target.hpTotal - Math.round((bounds.min + bounds.max) / 2);
      if (surviveHp > 0) {
        var temp = Object.assign({}, target, { hpTotal: surviveHp, count: countFromHp(surviveHp, target.hpPerUnit) });
        var rb = unitCombatMods(state, temp, attacker, 'melee', {});
        retalPreview = {
          min: rb.min, max: rb.max,
          killsMin: _killsFor(attacker.hpTotal, attacker.hpTotal - rb.min, attacker.hpPerUnit),
          killsMax: _killsFor(attacker.hpTotal, attacker.hpTotal - rb.max, attacker.hpPerUnit)
        };
      }
    }
    return {
      ok: true, valid: inRange, inRange: inRange, mode: mode, distance: d,
      min: bounds.min, max: bounds.max, damageMin: bounds.min, damageMax: bounds.max,
      killsMin: _killsFor(target.hpTotal, hpAfterMin, target.hpPerUnit),
      killsMax: _killsFor(target.hpTotal, hpAfterMax, target.hpPerUnit),
      hpAfterMin: hpAfterMin, hpAfterMax: hpAfterMax,
      retaliation: retalPossible, retaliationPreview: retalPreview,
      diffMult: bounds.diffMult, dmgMult: bounds.dmgMult,
      attackPct: bounds.atkPct, defenseFlat: bounds.defFlat
    };
  }

  function previewSpecial(state, unitRef, targetRef) {
    var unit = getUnit(state, unitRef), target = getUnit(state, targetRef);
    if (!unit || !target || !unit.alive || !target.alive || unit.side === target.side) {
      return { ok: false, error: '需要选择一名存活的敌方单位', valid: false };
    }
    if (!unit.special) return { ok: false, error: '该单位没有特殊技能', valid: false };
    var d = hexDistance(unit.pos, target.pos);
    var bounds = unitCombatMods(state, unit, target, 'special', { special: true, multiplier: unit.special.mult });
    var hpAfterMin = Math.max(0, target.hpTotal - bounds.min);
    var hpAfterMax = Math.max(0, target.hpTotal - bounds.max);
    return {
      ok: true, valid: d <= unit.special.range && unit.special.usesLeft > 0, inRange: d <= unit.special.range,
      distance: d, min: bounds.min, max: bounds.max, killsMin: _killsFor(target.hpTotal, hpAfterMin, target.hpPerUnit),
      killsMax: _killsFor(target.hpTotal, hpAfterMax, target.hpPerUnit), retaliation: false, mode: 'special'
    };
  }

  function rollValue(state, min, max, roll) {
    if (roll === 'min') return min;
    if (roll === 'max') return max;
    if (roll === 'avg') return Math.round((min + max) / 2);
    return randInt(state, min, max);
  }

  function incomingMultiplier(target) {
    var m = Math.max(0.2, 1 + sumBuff(target, 'damageTakenPct'));
    if (target.status && target.status.defending) m *= 0.75;
    return m;
  }

  function applyDamage(state, target, amount, events) {
    var before = { hpTotal: target.hpTotal, count: target.count };
    var hpLoss = Math.min(target.hpTotal, amount);
    target.hpTotal = Math.max(0, target.hpTotal - amount);
    target.count = countFromHp(target.hpTotal, target.hpPerUnit);
    var kills = before.count - target.count;
    var died = false;
    if (target.hpTotal <= 0) {
      target.hpTotal = 0; target.count = 0; target.alive = false; died = true;
      target.buffs = [];
      if (target.status) target.status.defending = false;
      events.push({ type: 'death', unitUid: target.uid, pos: target.pos ? { x: target.pos.x, y: target.pos.y } : null });
    }
    return { hpBefore: before.hpTotal, hpAfter: target.hpTotal, countBefore: before.count, countAfter: target.count, kills: kills, hpLoss: hpLoss, died: died };
  }

  function basicActionError(state, uid) {
    if (!state || state.ended) return '战斗已经结束';
    var unit = getUnit(state, uid);
    if (!unit || !unit.alive) return '单位不存在或已阵亡';
    if (state.activeUid !== unit.uid) return '尚未轮到该单位行动';
    if (unit.acted) return '该单位本回合已经行动';
    return null;
  }

  function checkEnd(state, events) {
    events = events || [];
    if (state.ended) return true;
    var p = 0, e = 0;
    for (var i = 0; i < state.units.length; i++) {
      if (!state.units[i].alive) continue;
      if (state.units[i].side === 'player') p++; else e++;
    }
    if (p > 0 && e > 0) return false;
    var result = (p > 0 && e === 0) ? 'win' : 'lose';
    state.ended = true; state.result = result; state.phase = 'ended';
    state.activeUid = null; state.activeSide = null; state.queue = [];
    log(state, result === 'win' ? '敌方全军覆没，汐海战棋获胜！' : '我方全军覆没，战斗失败。', result === 'win' ? 'good' : 'bad');
    events.push({ type: 'end', result: result });
    return true;
  }

  function attack(state, attackerUid, targetUid, options) {
    options = options || {};
    var err = basicActionError(state, attackerUid);
    if (err) return { ok: false, error: err };
    var attacker = getUnit(state, attackerUid), target = getUnit(state, targetUid);
    if (!target || !target.alive) return { ok: false, error: '目标不存在或已阵亡' };
    if (target.side === attacker.side) return { ok: false, error: '不能攻击友军' };
    var available = attackModesFor(attacker, target);
    if (!available.length) {
      var dist = hexDistance(attacker.pos, target.pos);
      if (attacker.ranged && attacker.ammo <= 0) return { ok: false, error: '弹药已经耗尽，无法远程攻击' };
      return { ok: false, error: dist > 1 ? '目标超出攻击范围，请先移动到合适位置' : '无法攻击该目标' };
    }
    var mode = options.mode || 'auto';
    if (mode === 'auto') mode = available.indexOf('ranged') !== -1 ? 'ranged' : available[0];
    if (mode !== 'melee' && mode !== 'ranged') return { ok: false, error: '未知攻击方式' };
    if (available.indexOf(mode) === -1) {
      return { ok: false, error: mode === 'ranged' ? '目标不在射程内或弹药不足' : '目标不相邻，无法近战攻击' };
    }
    var bounds = unitCombatMods(state, attacker, target, mode, {});
    var damage = rollValue(state, bounds.min, bounds.max, options.roll);
    var events = [];
    if (mode === 'ranged') attacker.ammo = Math.max(0, attacker.ammo - 1);
    var hit = applyDamage(state, target, damage, events);
    events.unshift({
      type: 'attack', attackerUid: attacker.uid, targetUid: target.uid, mode: mode,
      damage: damage, damageMin: bounds.min, damageMax: bounds.max,
      hpBefore: hit.hpBefore, hpAfter: hit.hpAfter, countBefore: hit.countBefore, countAfter: hit.countAfter,
      kills: hit.kills, killed: hit.died
    });
    log(state, attacker.name + ' 对 ' + target.name + ' 发动' + (mode === 'ranged' ? '远程' : '近战') + '攻击，造成 ' + damage + ' 点伤害，击杀 ' + hit.kills + '。', 'attack');

    var retalInfo = null;
    if (target.alive && mode === 'melee' && !options.noRetaliation && target.retaliations > 0) {
      var rb = unitCombatMods(state, target, attacker, 'melee', {});
      var rdmg = rollValue(state, rb.min, rb.max, options.roll);
      target.retaliations--;
      var rHit = applyDamage(state, attacker, rdmg, events);
      retalInfo = {
        damage: rdmg, damageMin: rb.min, damageMax: rb.max, hpBefore: rHit.hpBefore, hpAfter: rHit.hpAfter,
        countBefore: rHit.countBefore, countAfter: rHit.countAfter, kills: rHit.kills, killed: rHit.died
      };
      events.push({
        type: 'retaliation', attackerUid: target.uid, targetUid: attacker.uid, sourceUid: target.uid, victimUid: attacker.uid,
        damage: rdmg, damageMin: rb.min, damageMax: rb.max, hpBefore: rHit.hpBefore, hpAfter: rHit.hpAfter,
        countBefore: rHit.countBefore, countAfter: rHit.countAfter, kills: rHit.kills, killed: rHit.died,
        remaining: target.retaliations
      });
      log(state, target.name + ' 反击 ' + attacker.name + '，造成 ' + rdmg + ' 点伤害。', 'attack');
    }
    attacker.acted = true;
    var endedNow = checkEnd(state, events);
    if (!endedNow) finishTurn(state, events);
    return {
      ok: true, mode: mode, damage: damage, damageMin: bounds.min, damageMax: bounds.max,
      kills: hit.kills, targetKilled: hit.died, hpAfter: target.hpTotal, targetHpAfter: target.hpTotal,
      retaliation: retalInfo, retaliationKills: retalInfo ? retalInfo.kills : 0, attackerDied: !attacker.alive,
      events: events, ended: state.ended, result: state.result
    };
  }

  function moveUnit(state, uid, to) {
    var err = basicActionError(state, uid);
    if (err) return { ok: false, error: err };
    var unit = getUnit(state, uid);
    if (unit.moved) return { ok: false, error: '该单位本回合已经移动过' };
    var dst = normPos(to);
    if (!inBounds(dst.x, dst.y)) return { ok: false, error: '目标格超出战场' };
    if (dst.x === unit.pos.x && dst.y === unit.pos.y) return { ok: false, error: '已在该格，无需移动' };
    var cells = reachable(state, uid);
    var dest = null;
    for (var i = 0; i < cells.length; i++) {
      if (cells[i].x === dst.x && cells[i].y === dst.y) { dest = cells[i]; break; }
    }
    if (!dest || dest.cost <= 0) return { ok: false, error: '该格不在可到达范围内' };
    var from = { x: unit.pos.x, y: unit.pos.y };
    unit.pos = { x: dst.x, y: dst.y };
    unit.moved = true;
    var events = [{ type: 'move', unitUid: unit.uid, from: from, to: { x: dst.x, y: dst.y }, path: dest.path, cost: dest.cost }];
    log(state, unit.name + ' 移动到 (' + dst.x + ',' + dst.y + ')，消耗 ' + dest.cost + ' 点移动力。', 'move');
    return { ok: true, events: events, cost: dest.cost, remaining: Math.max(0, effectiveMovement(unit) - dest.cost) };
  }

  function activate(state, uid, events) {
    var unit = getUnit(state, uid);
    if (!unit) return;
    state.activeUid = uid;
    state.activeSide = unit.side;
    state.phase = unit.side + '-turn';
    unit.moved = false;
    unit.acted = false;
    if (unit.status) unit.status.defending = false;
    events.push({ type: 'turn', unitUid: uid, side: unit.side, round: state.round });
  }

  function sortedAlive(state) {
    return state.units.filter(function (u) { return u.alive; }).slice().sort(function (a, b) {
      return effectiveSpeed(b) - effectiveSpeed(a) || a.index - b.index || sideOrder(a.side) - sideOrder(b.side) || (a.uid < b.uid ? -1 : 1);
    });
  }

  function startNextRound(state, events) {
    if (state.ended) return;
    state.round += 1;
    log(state, '—— 第 ' + state.round + ' 回合 ——', 'turn');
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (!u.alive) continue;
      u.moved = false; u.acted = false; u.waited = false;
      u.retaliations = u.maxRetaliations;
      if (u.status) u.status.defending = false;
      var kept = [];
      for (var j = 0; j < u.buffs.length; j++) {
        var b = u.buffs[j];
        b.rounds -= 1;
        if (b.rounds > 0) kept.push(b);
        else {
          events.push({ type: 'buffExpired', unitUid: u.uid, buffId: b.id, name: b.name });
          log(state, u.name + ' 的「' + b.name + '」效果消退。', 'info');
        }
      }
      u.buffs = kept;
    }
    SIDES.forEach(function (side) {
      var h = state.heroes[side];
      if (h) h.mana = Math.min(h.maxMana, h.mana + h.regen);
    });
    events.push({ type: 'round', round: state.round });
    var queue = sortedAlive(state).map(function (u) { return u.uid; });
    state.queue = queue;
    if (!queue.length) { checkEnd(state, events); return; }
    activate(state, queue[0], events);
  }

  function finishTurn(state, events) {
    if (state.ended) return;
    var rest = state.queue.slice(1).filter(function (uid) {
      var u = getUnit(state, uid);
      return u && u.alive;
    });
    if (!rest.length) {
      state.queue = [];
      startNextRound(state, events);
      return;
    }
    state.queue = rest;
    activate(state, rest[0], events);
  }

  function defendUnit(state, uid) {
    var err = basicActionError(state, uid);
    if (err) return { ok: false, error: err };
    var unit = getUnit(state, uid);
    if (unit.moved) return { ok: false, error: '移动后只能攻击或结束行动，无法防御' };
    unit.status.defending = true;
    unit.acted = true;
    var events = [{ type: 'defend', unitUid: unit.uid }];
    log(state, unit.name + ' 原地据守：本回合防御 +3，受到的伤害 -25%。', 'move');
    finishTurn(state, events);
    return { ok: true, events: events, ended: state.ended, result: state.result };
  }

  function waitUnit(state, uid) {
    var err = basicActionError(state, uid);
    if (err) return { ok: false, error: err };
    var unit = getUnit(state, uid);
    if (unit.moved) return { ok: false, error: '移动后无法待机，请攻击或结束行动' };
    if (unit.waited) return { ok: false, error: '该单位本回合已经待机过一次' };
    unit.waited = true;
    var events = [{ type: 'wait', unitUid: unit.uid }];
    log(state, unit.name + ' 待机，退到本回合行动序列末尾。', 'move');
    var rest = state.queue.slice(1).filter(function (id) {
      var u = getUnit(state, id);
      return u && u.alive;
    });
    if (!rest.length) {
      state.queue = [];
      startNextRound(state, events);
      return { ok: true, events: events, ended: state.ended, result: state.result };
    }
    rest.push(unit.uid);
    state.queue = rest;
    activate(state, rest[0], events);
    return { ok: true, events: events, ended: state.ended, result: state.result };
  }

  function skipUnit(state, uid) {
    var err = basicActionError(state, uid);
    if (err) return { ok: false, error: err };
    var unit = getUnit(state, uid);
    if (!unit.moved) return { ok: false, error: '请先选择移动、攻击、防御、待机或技能' };
    unit.acted = true;
    var events = [{ type: 'skip', unitUid: unit.uid }];
    log(state, unit.name + ' 结束行动。', 'move');
    finishTurn(state, events);
    return { ok: true, events: events, ended: state.ended, result: state.result };
  }

  // ---------------------------------------------------------------------------
  // Hero spells and unit specials
  // ---------------------------------------------------------------------------

  function spellCheck(state, uid, spellId) {
    var err = basicActionError(state, uid);
    if (err) return { error: err };
    var unit = getUnit(state, uid);
    if (unit.moved) return { error: '移动后无法施法，请先攻击或结束行动' };
    var spell = SPELLS[spellId];
    if (!spell) return { error: '未知法术' };
    var hero = getHero(state, unit.side);
    if (!hero) return { error: '该方没有英雄' };
    if (!hero.spellbook || hero.spellbook.indexOf(spellId) === -1) return { error: '英雄的魔法书中没有这个法术' };
    if (hero.mana < spell.cost) return { error: '魔力不足：' + spell.name + ' 需要 ' + spell.cost + ' 点，当前仅有 ' + hero.mana + ' 点' };
    return { unit: unit, hero: hero, spell: spell };
  }

  function spellTargetAllowed(state, caster, hero, spell, target) {
    if (!target || !target.alive) return false;
    if (hexDistance(caster.pos, target.pos) > spell.range) return false;
    if (spell.target === 'enemy') {
      if (target.side === caster.side) return false;
    } else {
      if (target.side !== caster.side) return false;
    }
    if ((spell.id === 'ward' || spell.id === 'slow' || spell.id === 'haste') && target.buffs.some(function (b) { return b.id === spell.id; })) return false;
    if (spell.kind === 'heal' && target.hpTotal >= target.maxHpTotal) return false;
    return true;
  }

  function getSpellTargets(state, uid, spellId) {
    var chk = spellCheck(state, uid, spellId);
    if (chk.error) return [];
    var out = [];
    for (var i = 0; i < state.units.length; i++) {
      var t = state.units[i];
      if (spellTargetAllowed(state, chk.unit, chk.hero, chk.spell, t)) out.push(t.uid);
    }
    return out;
  }

  function useSpell(state, uid, spellId, targetUid, options) {
    options = options || {};
    var chk = spellCheck(state, uid, spellId);
    if (chk.error) return { ok: false, error: chk.error };
    var unit = chk.unit, hero = chk.hero, spell = chk.spell;
    var target = getUnit(state, targetUid);
    if (!target || !target.alive) return { ok: false, error: '目标不存在或已阵亡' };
    if (spell.target === 'enemy' && target.side === unit.side) return { ok: false, error: spell.name + ' 只能以敌方单位为目标' };
    if (spell.target === 'ally' && target.side !== unit.side) return { ok: false, error: spell.name + ' 只能以友方单位为目标' };
    var dist = hexDistance(unit.pos, target.pos);
    if (dist > spell.range) return { ok: false, error: '目标超出射程：' + spell.name + ' 的施法距离为 ' + spell.range + ' 格（从当前行动单位计算）' };
    if (spell.kind === 'heal' && target.hpTotal >= target.maxHpTotal) return { ok: false, error: '目标生命已满，无需治疗' };
    if ((spell.id === 'ward' || spell.id === 'slow' || spell.id === 'haste') && target.buffs.some(function (b) { return b.id === spell.id; })) {
      return { ok: false, error: '目标已带有「' + spell.name + '」效果，不能叠加' };
    }

    var events = [];
    hero.mana -= spell.cost;
    hero.spellsCast += 1;
    var ev = { type: 'spell', spellId: spell.id, spellName: spell.name, kind: spell.kind, casterUid: unit.uid, heroSide: unit.side, heroName: hero.name, targetUid: target.uid, cost: spell.cost, events: [] };
    var result = { ok: true, spellId: spell.id, targetUid: target.uid, cost: spell.cost, events: events, ended: false, result: state.result };

    if (spell.kind === 'damage') {
      var raw = rollValue(state, spell.min, spell.max, options.roll);
      var dmg = Math.max(1, Math.round(raw * incomingMultiplier(target)));
      var hit = applyDamage(state, target, dmg, events);
      ev.damage = dmg; ev.rawDamage = raw; ev.hpBefore = hit.hpBefore; ev.hpAfter = hit.hpAfter;
      ev.countBefore = hit.countBefore; ev.countAfter = hit.countAfter; ev.kills = hit.kills; ev.killed = hit.died;
      result.damage = dmg; result.kills = hit.kills; result.targetKilled = hit.died;
      log(state, hero.name + ' 施放「' + spell.name + '」，对 ' + target.name + ' 造成 ' + dmg + ' 点伤害，击杀 ' + hit.kills + '。', 'spell');
    } else if (spell.kind === 'heal') {
      var healed = rollValue(state, spell.healMin, spell.healMax, options.roll);
      var hpBefore = target.hpTotal, countBefore = target.count;
      var actual = Math.min(healed, target.maxHpTotal - target.hpTotal);
      target.hpTotal = Math.min(target.maxHpTotal, target.hpTotal + healed);
      target.count = countFromHp(target.hpTotal, target.hpPerUnit);
      ev.heal = actual; ev.roll = healed; ev.hpBefore = hpBefore; ev.hpAfter = target.hpTotal;
      ev.countBefore = countBefore; ev.countAfter = target.count; ev.revived = target.count - countBefore;
      result.heal = actual; result.revived = ev.revived;
      log(state, hero.name + ' 施放「' + spell.name + '」，为 ' + target.name + ' 恢复 ' + actual + ' 点生命' + (ev.revived > 0 ? '，补回 ' + ev.revived + ' 名兵员' : '') + '。', 'heal');
    } else {
      var buff = { id: spell.id, name: spell.name, source: 'spell', rounds: spell.duration, mods: JSON.parse(JSON.stringify(spell.mods)) };
      target.buffs.push(buff);
      ev.buff = { id: buff.id, name: buff.name, rounds: buff.rounds, mods: buff.mods };
      result.buff = buff;
      var fx = spell.id === 'ward' ? '获得海礁结界' : (spell.id === 'slow' ? '被潮水束缚' : '乘上顺流');
      log(state, hero.name + ' 施放「' + spell.name + '」，' + target.name + fx + '（持续 ' + spell.duration + ' 回合）。', 'spell');
    }
    events.unshift(ev);
    unit.acted = true;
    var endedNow = checkEnd(state, events);
    if (!endedNow) finishTurn(state, events);
    result.ended = state.ended; result.result = state.result; result.mana = hero.mana;
    return result;
  }

  function getSpecialTargets(state, uid) {
    var unit = getUnit(state, uid);
    if (!unit || !unit.alive || !unit.special || state.ended) return [];
    if (state.activeUid !== unit.uid || unit.acted || unit.moved || unit.special.usesLeft <= 0) return [];
    var out = [];
    for (var i = 0; i < state.units.length; i++) {
      var t = state.units[i];
      if (t.alive && t.side !== unit.side && hexDistance(unit.pos, t.pos) <= unit.special.range) out.push(t.uid);
    }
    return out;
  }

  function useSpecial(state, uid, targetUid, options) {
    options = options || {};
    var err = basicActionError(state, uid);
    if (err) return { ok: false, error: err };
    var unit = getUnit(state, uid);
    if (!unit.special) return { ok: false, error: '该单位没有特殊技能' };
    if (unit.moved) return { ok: false, error: '移动后无法发动特殊技能' };
    if (unit.special.usesLeft <= 0) return { ok: false, error: '「' + unit.special.name + '」每战只能使用一次，已耗尽' };
    var target = getUnit(state, targetUid);
    if (!target || !target.alive) return { ok: false, error: '目标不存在或已阵亡' };
    if (target.side === unit.side) return { ok: false, error: '特殊技能只能对敌方单位使用' };
    var dist = hexDistance(unit.pos, target.pos);
    if (dist > unit.special.range) return { ok: false, error: '目标超出「' + unit.special.name + '」的 ' + unit.special.range + ' 格范围' };
    var bounds = unitCombatMods(state, unit, target, 'special', { special: true, multiplier: unit.special.mult });
    var damage = rollValue(state, bounds.min, bounds.max, options.roll);
    var events = [];
    var hit = applyDamage(state, target, damage, events);
    var ev = {
      type: 'special', unitUid: unit.uid, specialId: unit.special.id, name: unit.special.name, targetUid: target.uid,
      damage: damage, damageMin: bounds.min, damageMax: bounds.max, hpBefore: hit.hpBefore, hpAfter: hit.hpAfter,
      countBefore: hit.countBefore, countAfter: hit.countAfter, kills: hit.kills, killed: hit.died, buff: null
    };
    events.unshift(ev);
    unit.special.usesLeft -= 1;
    log(state, unit.name + ' 发动「' + unit.special.name + '」，对 ' + target.name + ' 造成 ' + damage + ' 点伤害，击杀 ' + hit.kills + '。', 'special');
    if (target.alive && unit.special.buff) {
      var b = JSON.parse(JSON.stringify(unit.special.buff));
      b.source = 'special';
      target.buffs.push(b);
      ev.buff = { id: b.id, name: b.name, rounds: b.rounds, mods: b.mods };
      log(state, target.name + ' 陷入「' + b.name + '」（持续 ' + b.rounds + ' 回合）。', 'special');
    }
    unit.acted = true;
    var endedNow = checkEnd(state, events);
    if (!endedNow) finishTurn(state, events);
    return { ok: true, specialId: unit.special.id, damage: damage, kills: hit.kills, targetKilled: hit.died, events: events, ended: state.ended, result: state.result };
  }

  // ---------------------------------------------------------------------------
  // Retreat and results
  // ---------------------------------------------------------------------------

  function retreat(state) {
    if (!state || state.ended) return { ok: false, error: '战斗已经结束' };
    state.ended = true; state.result = 'retreat'; state.phase = 'ended';
    state.activeUid = null; state.activeSide = null; state.queue = [];
    var events = [{ type: 'end', result: 'retreat' }];
    log(state, '我方选择撤退，残部脱离战场。', 'system');
    return { ok: true, result: 'retreat', events: events };
  }

  function getResult(state) {
    if (!state) return null;
    var playerCounts = new Array(7).fill(0), enemyCounts = new Array(7).fill(0);
    for (var i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      var c = u.alive ? countFromHp(u.hpTotal, u.hpPerUnit) : 0;
      (u.side === 'player' ? playerCounts : enemyCounts)[u.index] = c;
    }
    var initialEnemy = 0, currentEnemy = 0;
    for (var j = 0; j < 7; j++) {
      initialEnemy += (state.initial && state.initial.enemyCounts ? state.initial.enemyCounts[j] : 0);
      currentEnemy += enemyCounts[j];
    }
    return {
      result: state.result || null, playerCounts: playerCounts, enemyCounts: enemyCounts,
      rounds: state.round, killedEnemy: Math.max(0, initialEnemy - currentEnemy)
    };
  }

  // ---------------------------------------------------------------------------
  // createBattle
  // ---------------------------------------------------------------------------

  function placeUnits(state, side, counts, faction) {
    var prefs = [
      { col: 2, row: 5 }, { col: 2, row: 3 }, { col: 2, row: 7 },
      { col: 1, row: 4 }, { col: 1, row: 6 }, { col: 1, row: 2 }, { col: 0, row: 5 }
    ];
    for (var i = 0; i < 7; i++) {
      if (counts[i] <= 0) continue;
      var col = side === 'player' ? prefs[i].col : (COLS - 1 - prefs[i].col);
      var row = prefs[i].row;
      var cell = chooseCell(state, col, row);
      var unit = state.units.find(function (u) { return u.uid === side + '-' + i; });
      unit.pos = cell;
    }
  }

  function chooseCell(state, col, row) {
    function freeAndPassable(x, y) {
      var t = tileAt(state, x, y);
      return t && !t.blocked && !unitAt(state, { x: x, y: y });
    }
    if (freeAndPassable(col, row)) return { x: col, y: row };
    // Deterministic nearest-cell fallback.
    var best = null, bestD = Infinity;
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < 7; x++) {
        if (!freeAndPassable(x, y)) continue;
        var d = Math.abs(y - row) * 3 + Math.abs(x - col);
        if (d < bestD) { bestD = d; best = { x: x, y: y }; }
      }
    }
    return best || { x: col, y: row };
  }

  function createBattle(options) {
    options = options || {};
    var factionKey = options.faction || 'tide';
    var enemyKey = options.enemyFaction || factionKey;
    var fDef = factionDef(factionKey);
    var eDef = factionDef(enemyKey);
    var pCounts = normalizeCounts(options.playerCounts);
    var eCounts = normalizeCounts(options.enemyCounts);
    var theme = normalizeTheme(options.terrainTheme);
    var difficulty = normalizeDifficulty(options.difficulty);
    var seed = options.seed === undefined || options.seed === null ? 1 : options.seed;
    var pHeroDef = heroDef(options.heroId, factionKey, false);
    var eHeroDef = heroDef(null, enemyKey, true);
    var tiles = generateGrid(seed, theme);
    var state = {
      version: VERSION, seed: seed, terrainTheme: theme, difficulty: difficulty, round: 1,
      grid: { cols: COLS, rows: ROWS, tiles: tiles },
      units: [], heroes: { player: makeHero(pHeroDef, 'player'), enemy: makeHero(eHeroDef, 'enemy') },
      activeUid: null, activeSide: null, queue: [], phase: 'setup',
      ended: false, result: null, rngState: hashSeed('battle|' + seed), log: [],
      initial: { playerCounts: pCounts.slice(), enemyCounts: eCounts.slice() }
    };
    for (var i = 0; i < 7; i++) {
      state.units.push(makeUnit(fDef.units[i], factionKey, i, 'player', pCounts[i]));
      state.units.push(makeUnit(eDef.units[i], enemyKey, i, 'enemy', eCounts[i]));
    }
    state.units.sort(function (a, b) { return sideOrder(a.side) - sideOrder(b.side) || a.index - b.index; });
    placeUnits(state, 'player', pCounts, fDef);
    placeUnits(state, 'enemy', eCounts, eDef);
    // Optional carry-over from the hero pack / guild progression. Plain callers omit these and get
    // the baseline battle. Stats are applied before any turn starts and never mutate HT_DATA.
    var hb = options.heroBonus || {};
    var bAtk = Math.max(0, Math.floor(Number(hb.attack) || 0));
    var bDef = Math.max(0, Math.floor(Number(hb.defense) || 0));
    var bHp = Math.max(0, Math.floor(Number(hb.hp) || 0));
    var bMana = Math.max(0, Math.floor(Number(hb.mana) || 0));
    var bSpeed = Math.max(0, Math.floor(Number(hb.speed) || 0));
    if (bMana) { state.heroes.player.maxMana += bMana; state.heroes.player.mana += bMana; }
    if (bAtk || bDef || bHp || bSpeed) for (var bi = 0; bi < state.units.length; bi++) {
      var bu = state.units[bi]; if (bu.side !== 'player' || !bu.alive) continue;
      bu.atk += bAtk; bu.def += bDef; bu.speed += bSpeed; bu.movement += bSpeed;
      if (bHp) { bu.hpTotal += bHp; bu.maxHpTotal += bHp; }
    }
    state.heroBonus = { attack: bAtk, defense: bDef, hp: bHp, mana: bMana, speed: bSpeed };
    if (Array.isArray(options.playerSpells)) {
      var allowedSpells = options.playerSpells.filter(function (id) { return SPELL_ORDER.indexOf(id) >= 0; });
      state.heroes.player.spellbook = allowedSpells;
    }
    log(state, '第 1 回合 · 战斗开始：' + fDef.name + ' 对阵 ' + eDef.name + '。', 'system');

    var initEvents = [];
    state.queue = sortedAlive(state).map(function (u) { return u.uid; });
    if (state.queue.length) {
      var noBattle = checkEnd(state, initEvents);
      if (!noBattle) activate(state, state.queue[0], initEvents);
    } else {
      checkEnd(state, initEvents);
    }
    return state;
  }

  // ---------------------------------------------------------------------------
  // Generic action application (used by AI simulation and optional callers)
  // ---------------------------------------------------------------------------

  function applyAction(state, action, options) {
    options = options || {};
    if (!state || !action) return { ok: false, error: '无效行动' };
    if (state.ended) return { ok: false, error: '战斗已经结束' };
    var uid = state.activeUid;
    if (!uid) return { ok: false, error: '当前没有可行动单位' };
    var roll = options.roll;
    switch (action.type) {
      case 'attack':
        return attack(state, uid, action.targetUid, { mode: action.mode, roll: roll });
      case 'spell':
        return useSpell(state, uid, action.spellId, action.targetUid, { roll: roll });
      case 'special':
        return useSpecial(state, uid, action.targetUid, { roll: roll });
      case 'defend':
        return defendUnit(state, uid);
      case 'wait':
        return waitUnit(state, uid);
      case 'skip':
        return skipUnit(state, uid);
      case 'move': {
        var m = moveUnit(state, uid, action.to);
        if (!m.ok) return m;
        var s = skipUnit(state, uid);
        if (!s.ok) return { ok: false, error: s.error, events: m.events };
        return { ok: true, events: m.events.concat(s.events), ended: state.ended, result: state.result };
      }
      case 'move-attack': {
        var attacker = getUnit(state, uid);
        if (!attacker || attacker.acted) return { ok: false, error: '当前单位无法行动' };
        if (attacker.moved) return { ok: false, error: '已经移动过，不能再次移动' };
        var dest = normPos(action.to);
        var cells = reachable(state, uid);
        var reachableCell = cells.find(function (c) { return c.x === dest.x && c.y === dest.y && c.cost > 0; });
        if (!reachableCell) return { ok: false, error: '该格不在可到达范围内' };
        var target = getUnit(state, action.targetUid);
        if (!target || !target.alive || target.side === attacker.side) return { ok: false, error: '目标无效' };
        var temp = Object.assign({}, attacker, { pos: { x: dest.x, y: dest.y } });
        var modes = attackModesFor(temp, target);
        var mode = action.mode || 'auto';
        if (mode === 'auto') mode = modes.indexOf('ranged') !== -1 ? 'ranged' : (modes[0] || null);
        if (!mode || modes.indexOf(mode) === -1) return { ok: false, error: '移动后目标不在攻击范围内' };
        var mv = moveUnit(state, uid, dest);
        if (!mv.ok) return mv;
        var atk = attack(state, uid, action.targetUid, { mode: mode, roll: roll });
        if (!atk.ok) return { ok: false, error: atk.error, events: mv.events };
        return Object.assign({}, atk, { events: mv.events.concat(atk.events || []), moveCost: mv.cost });
      }
      default:
        return { ok: false, error: '未知行动类型' };
    }
  }

  // ---------------------------------------------------------------------------
  // AI: public-board candidate generation, evaluation and limited lookahead
  // ---------------------------------------------------------------------------

  function cloneForSim(state) {
    var c = JSON.parse(JSON.stringify(state));
    c.log = [];
    return c;
  }

  function cloneAction(a) { return JSON.parse(JSON.stringify(a)); }
  function actionKey(a) { return JSON.stringify(a); }

  function generateCandidateActions(state) {
    var out = [], seen = {};
    if (!state || state.ended) return out;
    var unit = getActiveUnit(state);
    if (!unit || unit.acted) return out;
    function add(a) { var k = actionKey(a); if (!seen[k]) { seen[k] = 1; out.push(a); } }
    var foes = state.units.filter(function (u) { return u.alive && u.side !== unit.side; });
    if (unit.moved) {
      for (var fi = 0; fi < foes.length; fi++) {
        var fm = attackModesFor(unit, foes[fi]);
        for (var mi = 0; mi < fm.length; mi++) add({ type: 'attack', targetUid: foes[fi].uid, mode: fm[mi] });
      }
      add({ type: 'skip' });
      return out;
    }
    for (var i = 0; i < foes.length; i++) {
      var modes = attackModesFor(unit, foes[i]);
      for (var j = 0; j < modes.length; j++) add({ type: 'attack', targetUid: foes[i].uid, mode: modes[j] });
    }
    add({ type: 'defend' });
    if (!unit.waited) add({ type: 'wait' });
    var hero = getHero(state, unit.side);
    if (hero && hero.spellbook) {
      for (var si = 0; si < hero.spellbook.length; si++) {
        var spellId = hero.spellbook[si];
        if (!SPELLS[spellId] || hero.mana < SPELLS[spellId].cost) continue;
        var targets = getSpellTargets(state, unit.uid, spellId);
        for (var st = 0; st < targets.length; st++) add({ type: 'spell', spellId: spellId, targetUid: targets[st] });
      }
    }
    var specialTargets = getSpecialTargets(state, unit.uid);
    for (var ti = 0; ti < specialTargets.length; ti++) add({ type: 'special', targetUid: specialTargets[ti] });
    var cells = reachable(state, unit.uid);
    for (var c = 0; c < cells.length; c++) {
      if (cells[c].cost <= 0) continue;
      var to = { x: cells[c].x, y: cells[c].y };
      add({ type: 'move', to: to });
      for (var k = 0; k < foes.length; k++) {
        var d = hexDistance(to, foes[k].pos);
        if (d === 1) add({ type: 'move-attack', to: to, targetUid: foes[k].uid, mode: 'melee' });
        if (unit.ranged && unit.ammo > 0 && d >= 1 && d <= unit.range) add({ type: 'move-attack', to: to, targetUid: foes[k].uid, mode: 'ranged' });
      }
    }
    return out;
  }

  function evaluateState(state, perspectiveSide) {
    perspectiveSide = perspectiveSide === 'enemy' ? 'enemy' : 'player';
    if (!state) return 0;
    if (state.ended) {
      var playerWon = state.result === 'win';
      var perspectiveWins = perspectiveSide === 'player' ? playerWon : !playerWon;
      return perspectiveWins ? WIN_SCORE : -WIN_SCORE;
    }
    var score = 0;
    var enemies = { player: [], enemy: [] };
    var i;
    for (i = 0; i < state.units.length; i++) {
      var u = state.units[i];
      if (!u.alive) continue;
      enemies[u.side].push(u);
      var sign = u.side === perspectiveSide ? 1 : -1;
      var value = u.hpTotal * (1 + u.atk * 0.075 + u.def * 0.055 + (u.ranged ? 0.03 : 0));
      value += u.ammo * 2 + Math.max(0, u.retaliations) * 3;
      if (u.special && u.special.usesLeft > 0) value += Math.min(80, u.count * u.atk * 0.45 + 8);
      var tile = u.pos ? tileAt(state, u.pos) : null;
      if (tile) value += u.hpTotal * tile.combat.defMod * 0.025;
      score += sign * value;
    }
    SIDES.forEach(function (side) {
      var h = getHero(state, side);
      if (h) score += (side === perspectiveSide ? 1 : -1) * h.mana * 2.5;
    });
    // Positional pressure and present-turn threats, all from public unit stats.
    for (var s = 0; s < SIDES.length; s++) {
      var side = SIDES[s];
      var foes = enemies[otherSide(side)];
      for (var a = 0; a < enemies[side].length; a++) {
        var au = enemies[side][a];
        var sign2 = side === perspectiveSide ? 1 : -1;
        if (!foes.length) continue;
        var nearest = 99;
        for (var t = 0; t < foes.length; t++) {
          var tu = foes[t];
          var dist = hexDistance(au.pos, tu.pos);
          if (dist < nearest) nearest = dist;
          var modes = attackModesFor(au, tu);
          if (!modes.length) continue;
          var pv = previewDamage(state, au.uid, tu.uid, { mode: modes.indexOf('ranged') !== -1 ? 'ranged' : modes[0] });
          if (pv.ok && pv.valid) {
            var expected = Math.min(tu.hpTotal, (pv.min + pv.max) / 2);
            var avgKills = (pv.killsMin + pv.killsMax) / 2;
            score += sign2 * (expected * 0.32 + avgKills * (tu.hpPerUnit * 0.55 + 3));
          }
        }
        if (au.ranged && nearest === 1) score += sign2 * -au.hpTotal * 0.025; // ranged units dislike being pinned
        if (!au.ranged) score += sign2 * Math.max(0, 4 - nearest) * au.hpTotal * 0.002;
      }
    }
    return score;
  }

  function shuffleWith(rng, arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(nextRandom(rng) * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  // Keep non-"move-only" actions first when reducing the branching factor: attacks and
  // spells are the tactically meaningful replies, while move-only candidates fill the remainder.
  function limitCandidates(candidates, limit, rng) {
    if (!limit || candidates.length <= limit) return candidates.slice();
    var priority = [], filler = [];
    for (var i = 0; i < candidates.length; i++) {
      (candidates[i].type === 'move' ? filler : priority).push(candidates[i]);
    }
    shuffleWith(rng, priority); shuffleWith(rng, filler);
    return priority.concat(filler).slice(0, limit);
  }

  function aiRng(state, difficulty, salt) {
    return { rngState: hashSeed(['ai', state.seed, state.round, state.activeUid || '-', difficulty, salt || ''].join('|')) };
  }

  function simulateForAi(state, action, ctx) {
    var c = cloneForSim(state);
    var res = applyAction(c, cloneAction(action), { roll: 'avg' });
    if (ctx) ctx.simulated += 1;
    if (!res.ok) return null;
    return c;
  }

  function minimaxNode(state, aiSide, depth, cfg, ctx) {
    if (state.ended || depth <= 0) return { value: evaluateState(state, aiSide), action: null };
    var actor = getActiveUnit(state);
    if (!actor) return { value: evaluateState(state, aiSide), action: null };
    var maximizing = actor.side === aiSide;
    var all = generateCandidateActions(state);
    if (!all.length) return { value: evaluateState(state, aiSide), action: null };
    var cap = maximizing ? cfg.allyCap : cfg.replyCap;
    var rng = aiRng(state, cfg.key, 'd' + depth + '|' + (ctx.nodes++));
    var candidates = limitCandidates(all, cap, rng);
    var bestValue = maximizing ? -Infinity : Infinity;
    var bestAction = null;
    for (var i = 0; i < candidates.length; i++) {
      var next = simulateForAi(state, candidates[i], ctx);
      if (!next) continue;
      var value = depth <= 1 ? evaluateState(next, aiSide) : minimaxNode(next, aiSide, depth - 1, cfg, ctx).value;
      if (maximizing ? value > bestValue : value < bestValue) {
        bestValue = value; bestAction = candidates[i];
      }
    }
    if (bestAction === null) return { value: evaluateState(state, aiSide), action: null };
    return { value: bestValue, action: bestAction };
  }

  function aiSearch(state, difficulty) {
    var empty = { action: null, difficulty: normalizeDifficulty(difficulty), evaluated: 0, candidates: 0, searched: 0 };
    if (!state || state.ended) return empty;
    var actor = getActiveUnit(state);
    if (!actor) return empty;
    var diff = normalizeDifficulty(difficulty || state.difficulty);
    var cfg = DIFFICULTIES[diff];
    var aiSide = actor.side;
    var all = generateCandidateActions(state);
    if (!all.length) return empty;
    var rootRng = aiRng(state, diff, 'root');
    var rootCandidates = diff === 'easy' ? limitCandidates(all, cfg.sample, rootRng) : all.slice();
    var ctx = { simulated: 0, nodes: 0 };
    var results = [];
    for (var i = 0; i < rootCandidates.length; i++) {
      var next = simulateForAi(state, rootCandidates[i], ctx);
      if (!next) continue;
      var value = evaluateState(next, aiSide);
      results.push({ action: rootCandidates[i], next: next, staticValue: value, value: value });
    }
    if (!results.length) return Object.assign({}, empty, { difficulty: diff, candidates: all.length });
    if (cfg.lookahead > 0) {
      results.sort(function (a, b) { return b.staticValue - a.staticValue; });
      var top = results.slice(0, cfg.topK);
      for (var t = 0; t < top.length; t++) {
        if (top[t].next.ended) { top[t].value = top[t].staticValue; continue; }
        top[t].value = minimaxNode(top[t].next, aiSide, cfg.lookahead, cfg, ctx).value;
      }
      results = top;
    }
    if (diff === 'easy') {
      var noiseRng = aiRng(state, diff, 'noise');
      for (var n = 0; n < results.length; n++) {
        var scale = Math.max(20, Math.abs(results[n].staticValue));
        results[n].value = results[n].staticValue + (nextRandom(noiseRng) * 2 - 1) * cfg.noise * scale;
      }
    }
    var best = results[0];
    for (var b = 1; b < results.length; b++) if (results[b].value > best.value) best = results[b];
    return {
      action: best.action, difficulty: diff, aiSide: aiSide, value: best.value,
      evaluated: ctx.simulated, candidates: all.length, searched: results.length,
      search: { sample: cfg.sample, topK: cfg.topK, lookahead: cfg.lookahead, replyCap: cfg.replyCap, allyCap: cfg.allyCap }
    };
  }

  function aiChooseAction(state, difficulty) {
    return aiSearch(state, difficulty).action;
  }

  function aiTakeTurn(state, difficulty) {
    var info = aiSearch(state, difficulty);
    if (!info.action) return { ok: false, error: 'AI 没有可执行的行动', action: null, evaluated: info.evaluated };
    var res = applyAction(state, info.action);
    if (!res.ok) {
      // Defensive fallback: generated candidates should always be legal.
      var uid = state.activeUid;
      var fallback = uid ? defendUnit(state, uid) : null;
      if (fallback && fallback.ok) {
        return Object.assign({}, fallback, { action: { type: 'defend' }, difficulty: info.difficulty, evaluated: info.evaluated, fallback: true });
      }
      return Object.assign({}, res, { action: info.action, difficulty: info.difficulty, evaluated: info.evaluated });
    }
    return Object.assign({}, res, { action: info.action, difficulty: info.difficulty, evaluated: info.evaluated, search: info.search });
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  return {
    version: VERSION,
    COLS: COLS, ROWS: ROWS, TYPES: TYPES, TERRAIN: TERRAIN, THEMES: THEMES, THEME_ORDER: THEME_ORDER,
    SPELLS: SPELLS, SPELL_ORDER: SPELL_ORDER, SPECIALS: SPECIALS, DIFFICULTIES: DIFFICULTIES,
    hexDistance: hexDistance, neighbors: neighbors, keyOf: keyOf, hashSeed: hashSeed,
    normalizeTheme: normalizeTheme, normalizeDifficulty: normalizeDifficulty,
    generateGrid: generateGrid, createBattle: createBattle, tileAt: tileAt, getUnit: getUnit, getActiveUnit: getActiveUnit,
    getHero: getHero, effectiveSpeed: effectiveSpeed, effectiveMovement: effectiveMovement,
    reachable: reachable, findPath: findPath, getAttackModes: getAttackModes,
    previewDamage: previewDamage, previewSpecial: previewSpecial, attack: attack, moveUnit: moveUnit,
    defendUnit: defendUnit, defend: defendUnit, waitUnit: waitUnit, wait: waitUnit, skipUnit: skipUnit,
    useSpell: useSpell, getSpellTargets: getSpellTargets, useSpecial: useSpecial, getSpecialTargets: getSpecialTargets,
    retreat: retreat, getResult: getResult, applyAction: applyAction,
    generateCandidateActions: generateCandidateActions, generateCandidates: generateCandidateActions,
    evaluateState: evaluateState, aiSearch: aiSearch, aiChooseAction: aiChooseAction, aiTakeTurn: aiTakeTurn,
    _internals: { countFromHp: countFromHp, sumBuff: sumBuff }
  };
});
