/* 汐渊五城 · 全屏城镇浮层 UI
 * 依赖：tide-courts-core.js、tide-courts.css，以及先加载的 hongtu-data.js（英杰名来自 HT_DATA.heroes）。
 * 仅接管 #tidec-root 浮层，不读取/不调用 HT 大世界内部状态；唯一入口 TideCourts.open(options)。
 */
(function (root) {
  'use strict';
  if (!root || !root.document) return;
  var doc = root.document;
  var C = root.TideCourtsCore;
  if (!C) { if (root.console) root.console.error('TideCourts: 需要先加载 tide-courts-core.js'); return; }

  var SCRIPT_SRC = doc.currentScript && doc.currentScript.src ? doc.currentScript.src : '';
  var active = null;

  var TYPE_LABEL = { hall: '一城中枢', recruit: '征募建筑', tavern: '英杰酒馆', guild: '魔法行会', gate: '城门', landmark: '城镇地标', special: '功能设施' };
  var TYPE_GLYPH = { hall: '殿', recruit: '兵', tavern: '英', guild: '法', gate: '门', landmark: '地', special: '设' };
  var UNIT_NUM = ['壹', '贰', '叁', '肆', '伍', '陆', '柒'];
  var RES_MARK = { gold: '金', wood: '木', stone: '石', gem: '宝', alch: '炼' };

  function ensureStyles() {
    if (doc.querySelector && doc.querySelector('link[data-tide-courts-css], link[href*="tide-courts.css"], style[data-tide-courts-css]')) return;
    var href = '/css/tide-courts.css';
    if (SCRIPT_SRC) {
      if (/\/js\/tide-courts\.js(?:\?.*)?$/.test(SCRIPT_SRC)) href = SCRIPT_SRC.replace(/\/js\/tide-courts\.js(?:\?.*)?$/, '/css/tide-courts.css');
      else { try { href = new URL('../css/tide-courts.css', SCRIPT_SRC).href; } catch (e) { /* keep default */ } }
    }
    var link = doc.createElement('link');
    link.rel = 'stylesheet'; link.href = href; link.setAttribute('data-tide-courts-css', '');
    (doc.head || doc.documentElement).appendChild(link);
  }
  ensureStyles();

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]); });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? Math.floor(n) : 0; }
  function fmt(v) { return String(num(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function sum(arr) { return (arr || []).reduce(function (a, b) { return a + num(b); }, 0); }
  function nowDay(project) { return Math.max(1, num(project && project.day) || 1); }
  function greenWeek(project) { return C.weekInfo(nowDay(project)); }
  function byId(arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i]; return null; }
  function allHeroes() {
    if (root.HT_DATA && Array.isArray(root.HT_DATA.heroes)) return root.HT_DATA.heroes;
    var out = [];
    C.getTownDefs().forEach(function (t) { out = out.concat(t.heroes); });
    return out;
  }
  function heroById(id) { return byId(allHeroes(), id); }

  /* ── 场景建筑插画：全部是内联 SVG 程序化几何，不依赖外部图片 ───────────── */
  function ib(x, base, w, h, depth, face, top, side) {
    face = face || 'tc-f1'; top = top || 'tc-fl'; side = side || 'tc-fd';
    var t = base - h, dx = depth * 0.5, dy = depth * 0.42;
    return '<polygon class="tc-o ' + top + '" points="' + x + ',' + t + ' ' + (x + w) + ',' + t + ' ' + (x + w + dx) + ',' + (t - dy) + ' ' + (x + dx) + ',' + (t - dy) + '"/>' +
      '<polygon class="tc-o ' + face + '" points="' + x + ',' + t + ' ' + (x + w) + ',' + t + ' ' + (x + w) + ',' + base + ' ' + x + ',' + base + '"/>' +
      '<polygon class="tc-o ' + side + '" points="' + (x + w) + ',' + t + ' ' + (x + w + dx) + ',' + (t - dy) + ' ' + (x + w + dx) + ',' + (base - dy) + ' ' + (x + w) + ',' + base + '"/>';
  }
  function box(x, y, w, h, cls) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1" class="tc-o ' + (cls || 'tc-f1') + '"/>';
  }
  function archDoor(x, base, w, h, cls) {
    return '<path class="tc-o ' + (cls || 'tc-fd') + '" d="M' + x + ' ' + base + ' L' + x + ' ' + (base - h + 5) + ' Q' + (x + w / 2) + ' ' + (base - h - 3) + ' ' + (x + w) + ' ' + (base - h + 5) + ' L' + (x + w) + ' ' + base + ' Z"/>';
  }
  function win(x, y, w, h, cls) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="1.2" class="' + (cls || 'tc-fg') + ' tc-win"/>';
  }
  function flag(x, y, w, h, cls, poleH) {
    return '<path class="tc-pole" d="M' + x + ' ' + y + ' v' + (poleH || (h + 15)) + '"/>' +
      '<path class="tc-anim-flag tc-o ' + (cls || 'tc-fa') + '" d="M' + x + ' ' + y + ' L' + (x + w) + ' ' + (y + 2.5) + ' L' + (x + w - 3) + ' ' + (y + h * 0.5) + ' L' + (x + w) + ' ' + (y + h) + ' L' + x + ' ' + (y + h - 2) + ' Z"/>';
  }
  function flame(x, y, s, cls) {
    return '<path class="tc-anim-flame ' + (cls || 'tc-fg') + '" transform="translate(' + x + ' ' + y + ') scale(' + s + ')" d="M0 0 C-7 -6 -3 -14 1 -19 C1 -12 7 -10 6 -3 C5 2 1 3 0 0 Z"/>';
  }
  function smoke(x, y, s, delay) {
    return '<g class="tc-anim-smoke" style="animation-delay:-' + (delay || 0) + 's">' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + (7 * s) + '" fill="#dfe5e3" opacity=".45"/>' +
      '<circle cx="' + (x + 7 * s) + '" cy="' + (y - 7 * s) + '" r="' + (10 * s) + '" fill="#b9c1c3" opacity=".38"/>' +
      '<circle cx="' + (x + 13 * s) + '" cy="' + (y - 16 * s) + '" r="' + (12 * s) + '" fill="#cfd5d3" opacity=".3"/></g>';
  }
  function bubble(x, y, r, rise, delay) {
    return '<circle class="tc-anim-bubble" cx="' + x + '" cy="' + y + '" r="' + r + '" fill="none" stroke="var(--tc-glow)" stroke-width="1.3" style="--tc-rise:' + (rise || -32) + 'px;animation-delay:-' + (delay || 0) + 's"/>';
  }
  function star(x, y, r, cls) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.43 : r;
      pts.push((x + Math.cos(a) * rr).toFixed(1) + ',' + (y + Math.sin(a) * rr).toFixed(1));
    }
    return '<polygon class="' + (cls || 'tc-fg') + '" points="' + pts.join(' ') + '"/>';
  }
  function gear(cx, cy, r, teeth, cls, opts) {
    opts = opts || {};
    var pts = [], inner = r * 0.72, step = Math.PI * 2 / teeth;
    for (var i = 0; i < teeth; i++) {
      var a = i * step;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      pts.push([cx + Math.cos(a + step * 0.22) * r, cy + Math.sin(a + step * 0.22) * r]);
      pts.push([cx + Math.cos(a + step * 0.5) * inner, cy + Math.sin(a + step * 0.5) * inner]);
      pts.push([cx + Math.cos(a + step * 0.72) * inner, cy + Math.sin(a + step * 0.72) * inner]);
    }
    var d = 'M' + pts.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L') + ' Z';
    return '<g class="tc-anim-gear' + (opts.slow ? ' tc-gear-slow' : '') + (opts.reverse ? ' tc-gear-rev' : '') + '" style="--tc-origin:' + cx + 'px ' + cy + 'px">' +
      '<path class="tc-o ' + (cls || 'tc-fmetal') + '" d="' + d + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.3).toFixed(1) + '" class="tc-o tc-fd"/></g>';
  }
  function ankh(x, y, s, cls) {
    return '<g class="tc-anim-pulse" transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<path class="' + (cls || 'tc-fg') + '" d="M0 -20 C-10 -20 -11 -8 0 1 C11 -8 10 -20 0 -20 Z M-2 -2 H2 V15 H-2 Z M-8 3 H8 V6 H-8 Z" fill-rule="evenodd"/></g>';
  }
  function svgWrap(inner) {
    return '<svg class="tc-art" viewBox="0 0 120 124" aria-hidden="true" focusable="false">' +
      '<ellipse cx="60" cy="115" rx="46" ry="8.5" fill="#020711" opacity=".28"/>' + inner + '</svg>';
  }

  function egArt(art) {
    var s = '';
    switch (art) {
      case 'palace':
        s = ib(13, 111, 30, 19, 15, 'tc-f2') + ib(77, 111, 30, 22, 15, 'tc-f1') + ib(42, 111, 34, 28, 17, 'tc-f1', 'tc-fl', 'tc-fd') +
          '<rect x="41" y="80" width="36" height="5" rx="1" class="tc-o tc-fmetal"/>' + archDoor(52, 111, 16, 22, 'tc-fd') + win(49, 86, 4, 7) + win(68, 86, 4, 7) +
          '<circle cx="59" cy="69" r="8" class="tc-o tc-fa tc-anim-pulse"/><path class="tc-anim-pulse tc-fmetal" d="M45 70 Q31 66 26 78 Q40 75 49 76 Z M73 70 Q87 66 92 78 Q78 75 69 76 Z"/>' +
          '<path class="tc-line" d="M27 99 H43 M27 104 H43 M78 100 H100 M78 105 H100"/>' + win(80, 95, 5, 8) + win(93, 97, 5, 8) + win(21, 97, 5, 7) + win(34, 98, 4, 6) +
          flag(17, 83, 10, 11, 'tc-fa', 18) + flag(101, 88, 9, 10, 'tc-fa', 17) + flame(51, 80, .42, 'tc-fa') + flame(69, 80, .42, 'tc-fa');
        break;
      case 'scales-shrine':
        s = ib(13, 113, 94, 8, 19, 'tc-f2') + ib(25, 105, 70, 10, 16, 'tc-f1') + ib(36, 95, 48, 10, 13, 'tc-f2') + ib(49, 85, 22, 8, 9) +
          '<path class="tc-pole" d="M60 83 V42"/><path class="tc-o tc-fmetal" d="M31 48 H89 V52 H31 Z"/><circle cx="60" cy="39" r="6" class="tc-o tc-fg tc-anim-pulse"/>' +
          '<path class="tc-pole" d="M36 50 L27 66 M84 50 L93 66"/>' +
          '<path class="tc-o tc-fa tc-anim-sway" d="M17 78 Q30 88 43 78 L40 65 H20 Z"/><path class="tc-o tc-fa tc-anim-sway" d="M77 78 Q90 88 103 78 L100 65 H80 Z"/>' +
          '<path class="tc-line" d="M50 84 V68 M70 84 V68"/>' + flame(32, 88, .55, 'tc-fa') + flame(88, 88, .55, 'tc-fa') +
          '<path class="tc-line-gold" d="M35 56 H85" opacity=".5"/>' + '<circle cx="21" cy="84" r="2" class="tc-fg tc-anim-pulse"/><circle cx="99" cy="84" r="2" class="tc-fg tc-anim-pulse"/>';
        break;
      case 'obelisks': {
        var ob = function (cx, base, h, w) {
          var top = base - h;
          return '<polygon class="tc-o tc-f1" points="' + (cx - w / 2) + ',' + base + ' ' + (cx - w * 0.33) + ',' + (top + 12) + ' ' + cx + ',' + top + ' ' + (cx + w * 0.33) + ',' + (top + 12) + ' ' + (cx + w / 2) + ',' + base + '"/>' +
            '<polygon class="tc-o tc-fmetal" points="' + cx + ',' + top + ' ' + (cx + w * 0.33) + ',' + (top + 12) + ' ' + cx + ',' + (top + 5) + '"/>' +
            '<path class="tc-anim-pulse tc-rune-line" d="M' + cx + ' ' + (top + 20) + ' v' + (h * 0.18) + ' M' + cx + ' ' + (top + 28) + ' l5 -4 M' + cx + ' ' + (top + 37) + ' l-5 -4 M' + cx + ' ' + (top + 49) + ' v' + (h * 0.14) + '"/>';
        };
        s = ib(20, 113, 82, 6, 16, 'tc-f3') + ob(34, 107, 45, 13) + ob(61, 108, 73, 17) + ob(86, 107, 43, 12) +
          flame(30, 107, .45, 'tc-fa') + flame(92, 107, .45, 'tc-fa') + bubble(48, 46, 2, -18, .2) + bubble(74, 38, 1.6, -18, 1.1);
        break;
      }
      case 'colossus':
        s = ib(22, 113, 76, 10, 16, 'tc-f2') + ib(32, 104, 56, 5, 10, 'tc-f1') +
          '<path class="tc-o tc-f1" d="M41 101 L38 80 Q39 71 48 70 L50 62 L48 47 L57 54 L63 44 L70 55 L76 61 Q82 68 80 81 L83 101 Z"/>' +
          '<path class="tc-line" d="M51 80 L52 97 M70 80 L70 97 M58 86 L65 86 M50 75 L41 80 M78 75 L86 80"/>' +
          '<circle cx="55" cy="66" r="2" class="tc-fa tc-anim-pulse"/><circle cx="68" cy="66" r="2" class="tc-fa tc-anim-pulse"/>' +
          '<path class="tc-pole" d="M91 105 V43"/><circle cx="91" cy="39" r="7" fill="none" stroke="var(--tc-glow)" stroke-width="2.5" class="tc-anim-pulse"/>' +
          '<path class="tc-fmetal" d="M84 45 H98 V48 H84 Z"/>' + ankh(60, 101, .42, 'tc-fa') +
          '<path class="tc-anim-flame" d="M25 108 C22 99 28 97 28 91 C35 98 30 105 25 108 Z" fill="var(--tc-glow)" opacity=".7"/>';
        break;
      case 'archer-tower':
        s = ib(45, 112, 28, 48, 15, 'tc-f1') + ib(38, 65, 42, 6, 17, 'tc-f2') + ib(43, 59, 32, 7, 14) +
          '<rect x="44" y="54" width="9" height="8" class="tc-o tc-f1"/><rect x="56" y="54" width="9" height="8" class="tc-o tc-f1"/><rect x="68" y="54" width="9" height="8" class="tc-o tc-f1"/>' +
          archDoor(53, 112, 12, 21) + win(49, 76, 4, 9) + win(65, 76, 4, 9) + win(56, 88, 5, 7) +
          '<path class="tc-pole" d="M75 54 Q94 54 95 75 M85 75 H91 M79 55 L93 70 M93 55 L79 70"/>' +
          flag(42, 40, 12, 12, 'tc-fa', 22) + '<path class="tc-line" d="M46 104 H72 M44 108 H74"/>' + flame(60, 56, .35, 'tc-fa');
        break;
      case 'ibis-guild':
        s = ib(24, 112, 70, 27, 18, 'tc-f2') + ib(44, 87, 28, 32, 12, 'tc-f1') + ib(39, 57, 39, 5, 15, 'tc-f2') + ib(44, 53, 29, 7, 11) +
          archDoor(49, 111, 18, 27, 'tc-fd') + win(32, 96, 6, 9) + win(80, 96, 6, 9) + win(87, 97, 5, 8) +
          '<circle cx="58" cy="38" r="9" class="tc-o tc-fa tc-anim-pulse"/><circle cx="58" cy="38" r="4" fill="var(--tc-glow)"/>' +
          '<path class="tc-anim-float tc-fmetal" d="M28 45 Q39 32 47 37 Q40 44 30 50 Z M31 42 L45 37"/><path class="tc-line" d="M82 44 l7 -5 M82 48 l7 -5 M82 52 l7 -5"/>' +
          flag(42, 28, 10, 10, 'tc-fa', 20) + flame(26, 108, .5, 'tc-fa') + flame(88, 109, .5, 'tc-fa');
        break;
      case 'pylon-gate':
        s = '<polygon class="tc-o tc-f1" points="10,112 15,51 33,43 39,112"/><polygon class="tc-o tc-f2" points="81,112 87,43 105,51 110,112"/>' +
          '<path class="tc-o tc-f2" d="M30 55 H90 V70 H30 Z"/><path class="tc-o tc-fd" d="M47 112 V82 Q60 70 73 82 V112 Z"/>' +
          '<circle cx="60" cy="62" r="7" class="tc-o tc-fa tc-anim-pulse"/><path class="tc-fmetal" d="M38 63 Q48 56 60 62 Q72 56 82 63 Q72 65 60 64 Q48 65 38 63 Z"/>' +
          '<path class="tc-rune-line" d="M18 62 v13 l5 -4 v7 M22 77 v15 M97 62 v13 l-5 -4 v7 M92 77 v15 M58 76 l6 0 M58 82 l6 0"/>' +
          '<path class="tc-line-gold" d="M15 51 L33 43 M87 43 L105 51 M45 73 H75"/>' + flame(27, 49, .42, 'tc-fa') + flame(93, 49, .42, 'tc-fa') + flag(18, 30, 11, 12, 'tc-fa', 18);
        break;
      case 'vault':
        s = '<path class="tc-o tc-f1" d="M12 112 Q18 70 60 59 Q102 70 108 112 Z"/><path class="tc-fl" d="M18 112 Q27 80 58 65 Q44 84 43 112 Z" opacity=".55"/>' +
          '<path class="tc-o tc-f2" d="M24 112 Q28 87 45 78 Q67 68 89 88 Q100 97 102 112 Z" opacity=".8"/>' +
          archDoor(47, 112, 24, 25, 'tc-fd') + '<path class="tc-line" d="M53 104 H66 M53 108 H66"/>' +
          '<circle cx="60" cy="83" r="7" class="tc-o tc-fa tc-anim-pulse"/><path class="tc-line-gold" d="M60 78 V88 M56 83 H64"/>' +
          '<path class="tc-o tc-f3" d="M17 113 Q11 100 20 92 Q25 103 29 113 Z M92 113 Q96 97 105 93 Q106 105 102 113 Z"/>' +
          '<path class="tc-anim-pulse tc-rune-line" d="M74 81 h7 M72 88 h10 M70 95 h8"/>' +
          '<g class="tc-anim-dust"><circle cx="35" cy="74" r="1.4" fill="var(--tc-glow)"/><circle cx="82" cy="68" r="1.2" fill="var(--tc-glow)"/><circle cx="25" cy="66" r="1" fill="var(--tc-glow)"/></g>';
        break;
      case 'chariot-shop':
        s = '<path class="tc-pole" d="M19 113 V66 M101 113 V66 M19 67 L101 67"/><path class="tc-o tc-fa" d="M12 68 Q60 51 108 68 L104 74 L60 60 L16 74 Z"/>' +
          '<path class="tc-line" d="M28 102 H94 M25 106 H97"/>' + ib(26, 111, 18, 13, 10, 'tc-f2') +
          '<path class="tc-o tc-fmetal" d="M46 101 L80 101 L86 88 L53 88 Z"/><path class="tc-pole" d="M80 94 L100 89"/>' +
          '<circle cx="51" cy="104" r="10" class="tc-o tc-f2"/><circle cx="51" cy="104" r="4.5" class="tc-o tc-fmetal"/><path class="tc-line" d="M51 94 V114 M41 104 H61 M44 97 L58 111 M58 97 L44 111"/>' +
          '<circle cx="89" cy="104" r="10" class="tc-o tc-f2"/><circle cx="89" cy="104" r="4.5" class="tc-o tc-fmetal"/><path class="tc-line" d="M89 94 V114 M79 104 H99 M82 97 L96 111 M96 97 L82 111"/>' +
          '<path class="tc-o tc-f1" d="M58 88 L58 77 L66 70 L71 77 L70 88 Z"/><path class="tc-line" d="M62 75 V66 M67 75 V67"/>' +
          flag(95, 57, 10, 10, 'tc-fa', 17) + flame(30, 93, .38, 'tc-fa');
        break;
      case 'sarcophagus':
        s = ib(21, 113, 78, 8, 17, 'tc-f2') + ib(31, 105, 58, 12, 13, 'tc-f1') +
          '<path class="tc-o tc-fmetal" d="M41 105 V76 Q43 59 60 52 Q77 59 79 76 V105 Z"/>' +
          '<path class="tc-o tc-f1" d="M47 86 Q47 65 60 60 Q73 65 73 86 L71 101 H49 Z"/>' +
          '<path class="tc-line-gold" d="M47 72 L73 72 M46 82 L74 82 M48 92 L72 92 M60 62 V100"/>' +
          '<path class="tc-o tc-fa" d="M52 78 Q60 72 68 78 L66 86 Q60 90 54 86 Z"/>' +
          '<circle cx="55" cy="77" r="2" class="tc-fd"/><circle cx="65" cy="77" r="2" class="tc-fd"/>' +
          '<path class="tc-line" d="M57 88 H63 M29 103 V90 M93 103 V90 M25 95 H33 M89 95 H97"/>' +
          flag(88, 67, 10, 10, 'tc-fa', 18) + ankh(26, 78, .5, 'tc-fa');
        break;
      case 'mausoleum':
        s = ib(13, 113, 94, 7, 17, 'tc-f2') + '<rect x="20" y="55" width="80" height="8" rx="1" class="tc-o tc-fmetal"/>' +
          '<path class="tc-o tc-f1" d="M22 55 L60 42 L98 55 Z"/>' +
          '<rect x="25" y="62" width="8" height="42" class="tc-o tc-f1"/><rect x="43" y="62" width="8" height="42" class="tc-o tc-f1"/><rect x="69" y="62" width="8" height="42" class="tc-o tc-f1"/><rect x="87" y="62" width="8" height="42" class="tc-o tc-f1"/>' +
          '<path class="tc-o tc-fd" d="M55 104 V78 Q60 68 65 78 V104 Z"/>' + flame(61, 93, .55, 'tc-fa') + flame(34, 99, .34, 'tc-fa') + flame(77, 99, .34, 'tc-fa') +
          '<path class="tc-fmetal" d="M46 51 H74 L70 47 H50 Z"/><circle cx="60" cy="47" r="4" class="tc-fa tc-anim-pulse"/>' +
          flag(28, 38, 10, 10, 'tc-fa', 18) + flame(94, 109, .28, 'tc-fa');
        break;
      case 'barracks':
        s = ib(18, 111, 72, 29, 19, 'tc-f1') + ib(78, 111, 23, 22, 13, 'tc-f2') + ib(14, 79, 78, 6, 18, 'tc-f2') +
          archDoor(31, 111, 15, 21) + win(54, 91, 8, 9) + win(68, 91, 8, 9) + win(86, 96, 6, 8) +
          '<path class="tc-pole" d="M19 73 L14 45 M24 72 L23 41 M30 73 L33 42 M37 74 L43 46"/><path class="tc-fmetal" d="M13 45 L9 36 L16 41 Z M22 41 L19 31 L27 37 Z M33 42 L32 32 L39 39 Z M43 46 L44 36 L48 44 Z"/>' +
          '<path class="tc-line" d="M92 94 V111 M104 94 V111"/>' + flag(88, 66, 11, 11, 'tc-fa', 19);
        break;
      case 'granary':
        s = ib(10, 113, 100, 5, 16, 'tc-f2') +
          '<path class="tc-o tc-f1" d="M21 111 V83 Q21 64 34 58 Q47 64 47 83 V111 Z"/><path class="tc-fmetal" d="M21 83 H47 M21 96 H47"/>' +
          '<path class="tc-o tc-f1" d="M48 111 V74 Q48 55 61 49 Q74 55 74 74 V111 Z"/><path class="tc-fmetal" d="M48 73 H74 M48 89 H74"/>' +
          '<path class="tc-o tc-f2" d="M75 111 V86 Q75 68 88 63 Q101 68 101 86 V111 Z"/><path class="tc-fmetal" d="M75 87 H101 M75 99 H101"/>' +
          '<path class="tc-o tc-fa" d="M21 111 V104 H47 V111 Z M48 111 V102 H74 V111 Z"/>' +
          '<path class="tc-line-gold" d="M27 88 h14 M54 80 h14 M80 92 h14"/>' + '<circle cx="61" cy="44" r="5" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-o tc-fmetal" d="M31 72 L40 66 M55 62 L67 55" />' +
          '<path class="tc-pole" d="M107 111 Q102 92 108 79"/><path class="tc-fa" d="M108 79 Q95 75 94 85 Q102 87 108 82 Z M108 79 Q120 73 122 83 Q114 86 108 82 Z"/>';
        break;
      case 'revival':
        s = ib(18, 113, 84, 8, 17, 'tc-f2') + ib(31, 105, 58, 29, 14, 'tc-f1') + ib(44, 76, 32, 16, 10, 'tc-f2') + ib(39, 72, 42, 5, 12) +
          archDoor(48, 105, 24, 25, 'tc-fd') + ankh(60, 88, .78, 'tc-fg') +
          '<path class="tc-anim-rune tc-rune-line" d="M35 95 v12 l5 -4 v6 M82 95 v12 l-5 -4 v6 M37 75 l-7 -7 M83 75 l7 -7"/>' +
          '<path class="tc-anim-pulse tc-fmetal" d="M60 67 L63 73 L69 74 L64 78 L65 84 L60 81 L55 84 L56 78 L51 74 L57 73 Z"/>' +
          flame(27, 108, .3, 'tc-fa') + flame(93, 108, .3, 'tc-fa') + bubble(50, 66, 1.8, -20, .4) + bubble(70, 63, 2.2, -24, 1.1);
        break;
      case 'tavern':
        s = ib(24, 112, 68, 29, 17, 'tc-f1') + ib(17, 86, 82, 6, 18, 'tc-f2') +
          '<path class="tc-o tc-fa" d="M17 86 Q18 69 33 66 H86 Q98 69 101 86 Z"/><path class="tc-line" d="M31 75 Q59 68 88 75"/>' +
          archDoor(40, 112, 18, 24) + win(66, 94, 10, 10) + '<path class="tc-pole" d="M30 113 V99 M30 101 H42"/>' +
          '<path class="tc-o tc-fmetal" d="M52 103 Q48 97 54 92 Q60 98 56 103 Z M58 103 Q55 96 62 90 Q68 96 63 103 Z"/>' +
          '<path class="tc-pole" d="M89 84 V107"/><path class="tc-o tc-fg tc-anim-sway" d="M84 88 H94 V97 Q89 103 84 97 Z"/>' +
          '<path class="tc-anim-pulse tc-fmetal" d="M75 70 H79 V77 H75 Z M72 77 H82 V80 H72 Z"/>' + flag(87, 57, 11, 10, 'tc-fa', 16) +
          '<path class="tc-line" d="M30 72 H52 M64 72 H76"/>';
        break;
      default:
        s = ib(24, 111, 72, 30, 18, 'tc-f1') + ib(20, 82, 80, 6, 18, 'tc-f2') + archDoor(50, 111, 20, 24) + win(30, 94, 7, 8) + win(80, 94, 7, 8) + flag(26, 64, 12, 11, 'tc-fa', 20);
    }
    return svgWrap(s);
  }

  function cnRoof(x, y, w, h, over, cls) {
    over = over == null ? 8 : over;
    return '<path class="tc-o ' + (cls || 'tc-f2') + '" d="M' + (x - over) + ' ' + (y + h) + ' Q' + (x + w * .08) + ' ' + (y + h - 1) + ' ' + (x + w * .22) + ' ' + (y + h - 5) + ' L' + (x + w * .4) + ' ' + y + ' L' + (x + w * .6) + ' ' + y + ' L' + (x + w * .78) + ' ' + (y + h - 5) + ' Q' + (x + w * .92) + ' ' + (y + h - 1) + ' ' + (x + w + over) + ' ' + (y + h) + ' Q' + (x + w * .8) + ' ' + (y + h + 3) + ' ' + (x + w / 2) + ' ' + (y + h + 2) + ' Q' + (x + w * .2) + ' ' + (y + h + 3) + ' ' + (x - over) + ' ' + (y + h) + ' Z"/>' +
      '<path class="tc-line" d="M' + (x + w * .35) + ' ' + (y + h - 1) + ' H' + (x + w * .65) + '"/>';
  }
  function post(x, y, h, cls) { return '<rect x="' + x + '" y="' + y + '" width="5" height="' + h + '" class="tc-o ' + (cls || 'tc-woodfill') + '"/>'; }

  function cnArt(art) {
    var s = '';
    switch (art) {
      case 'review-platform':
        s = ib(8, 113, 104, 8, 18, 'tc-f2') + ib(22, 106, 76, 10, 18, 'tc-f1') +
          '<path class="tc-o tc-f3" d="M47 113 H73 V108 H47 Z M42 108 H78 V103 H42 Z"/>' +
          post(28, 62, 34) + post(87, 62, 34) + post(40, 59, 37) + post(75, 59, 37) +
          cnRoof(24, 39, 72, 14, 12, 'tc-f2') + '<path class="tc-line" d="M60 35 V43"/>' + '<circle cx="60" cy="34" r="5" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-o tc-fa" d="M48 72 H72 V91 H66 L63 95 L60 91 L57 95 L54 91 H48 Z"/>' +
          '<path class="tc-line" d="M52 77 H68 M52 82 H68 M60 76 V88"/>' +
          flag(17, 36, 13, 14, 'tc-fa', 30) + flag(91, 36, 13, 14, 'tc-fa', 30) +
          '<path class="tc-line" d="M30 92 H44 M76 92 H90"/>' +
          '<path class="tc-o tc-fmetal" d="M54 58 H66 V54 H54 Z"/>';
        break;
      case 'observatory':
        s = ib(31, 113, 58, 18, 19, 'tc-f2') + cnRoof(21, 84, 78, 11, 10, 'tc-f2') +
          ib(39, 86, 42, 12, 15, 'tc-f1') + cnRoof(30, 64, 60, 10, 9, 'tc-f2') +
          ib(48, 68, 24, 10, 11, 'tc-f1') + cnRoof(41, 49, 38, 9, 8, 'tc-f2') +
          '<path class="tc-line" d="M60 48 V31"/><circle cx="60" cy="31" r="12" fill="none" stroke="var(--tc-glow)" stroke-width="2.2" class="tc-anim-pulse"/>' +
          '<ellipse cx="60" cy="31" rx="19" ry="5.5" fill="none" stroke="var(--tc-fmetal)" stroke-width="2" class="tc-anim-spin"/>' +
          '<path class="tc-line" d="M60 19 V43 M49 31 H71"/>' + star(60, 30, 4.5, 'tc-fg') +
          archDoor(52, 113, 16, 22) + win(42, 98, 5, 8) + win(73, 98, 5, 8) + win(56, 75, 8, 6) +
          flag(24, 57, 12, 11, 'tc-fa', 27) + flag(85, 57, 12, 11, 'tc-fa', 27);
        break;
      case 'arcane-academy':
        s = ib(16, 113, 88, 25, 18, 'tc-f1') + cnRoof(10, 60, 100, 15, 12, 'tc-f2') +
          post(22, 76, 34) + post(90, 76, 34) + archDoor(49, 113, 22, 27) + win(31, 93, 8, 10) + win(81, 93, 8, 10) +
          '<circle cx="60" cy="44" r="15" fill="none" stroke="var(--tc-fmetal)" stroke-width="2.5" class="tc-anim-pulse"/>' +
          '<circle cx="60" cy="44" r="9" fill="none" stroke="var(--tc-glow)" stroke-width="1.6" class="tc-anim-spin"/>' +
          '<path class="tc-line" d="M60 30 V58 M46 44 H74 M50 34 L70 54 M70 34 L50 54"/>' +
          '<circle cx="60" cy="44" r="3" class="tc-fa"/>' + '<path class="tc-anim-spin tc-rune-line" d="M60 24 v5 M60 59 v5 M40 44 h5 M75 44 h5"/>' +
          flag(20, 44, 12, 11, 'tc-fa', 26) + flag(87, 44, 12, 11, 'tc-fa', 26);
        break;
      case 'beacon':
        s = ib(41, 113, 38, 13, 16, 'tc-f2') + ib(48, 102, 24, 50, 13, 'tc-f1') + ib(43, 56, 34, 6, 14, 'tc-f2') +
          '<path class="tc-line" d="M52 96 H68 M50 86 H70 M50 74 H70 M45 62 H76"/>' + win(55, 91, 9, 8) + archDoor(54, 113, 12, 16) +
          '<path class="tc-o tc-fd" d="M47 56 L51 47 H69 L73 56 Z"/>' + flame(60, 50, 1.15, 'tc-fa') + smoke(61, 28, .95, 1.3) + smoke(66, 20, .75, 2.4) +
          flag(74, 46, 13, 11, 'tc-fa', 24) + '<path class="tc-anim-pulse tc-line-gold" d="M52 49 Q60 43 68 49" opacity=".7"/>';
        break;
      case 'stable':
        s = ib(13, 112, 47, 25, 15, 'tc-f2') + cnRoof(10, 68, 55, 12, 9, 'tc-f2') +
          archDoor(21, 111, 16, 19) + post(51, 78, 33) + post(67, 80, 31) + '<path class="tc-o tc-f2" d="M49 79 L59 71 L69 80 L65 85 H52 Z"/>' +
          '<path class="tc-o tc-f1" d="M71 111 L72 96 Q74 86 82 84 L85 75 L91 78 L97 74 L100 86 Q105 93 101 101 L98 111 H92 L93 99 L83 100 L79 111 Z"/>' +
          '<path class="tc-line" d="M85 76 L86 61 M99 84 Q106 89 108 99"/><circle cx="88" cy="87" r="1.5" class="tc-fd"/>' +
          '<path class="tc-pole" d="M107 112 V91 M107 92 H71 M91 111 V97"/>' +
          flag(17, 55, 13, 11, 'tc-fa', 22) + flame(53, 92, .32, 'tc-fg');
        break;
      case 'shield-yard':
        s = ib(14, 112, 92, 7, 16, 'tc-f2') + post(20, 65, 30) + post(95, 65, 30) + '<path class="tc-o tc-f2" d="M15 68 Q60 54 104 68 L98 75 H20 Z"/>' +
          '<path class="tc-line" d="M31 83 L26 49 M43 83 L45 46 M82 83 L86 47 M95 83 L97 51"/>' +
          '<path class="tc-fmetal" d="M24 49 L22 39 L29 45 Z M43 46 L44 35 L48 43 Z M86 47 L88 36 L91 45 Z M97 51 L101 41 L102 49 Z"/>' +
          '<circle cx="40" cy="93" r="10" class="tc-o tc-fmetal"/><circle cx="40" cy="93" r="5" class="tc-o tc-fa"/><path class="tc-line" d="M32 93 H48"/>' +
          '<circle cx="60" cy="94" r="10" class="tc-o tc-fmetal"/><circle cx="60" cy="94" r="5" class="tc-o tc-fa"/><path class="tc-line" d="M52 94 H68"/>' +
          '<circle cx="80" cy="93" r="10" class="tc-o tc-fmetal"/><circle cx="80" cy="93" r="5" class="tc-o tc-fa"/><path class="tc-line" d="M72 93 H88"/>' +
          flag(92, 48, 13, 12, 'tc-fa', 24) + '<path class="tc-line" d="M18 106 H102"/>';
        break;
      case 'tiger-cavalry':
        s = '<path class="tc-o tc-f1" d="M15 111 Q17 85 37 83 H84 Q102 86 105 111 Z"/>' +
          '<path class="tc-o tc-fa" d="M15 91 L37 74 L60 63 L83 74 L105 91 L95 94 L60 82 L25 94 Z"/>' +
          '<path class="tc-pole" d="M60 63 V28"/><path class="tc-o tc-fg tc-anim-flag" d="M61 29 Q78 25 88 35 Q78 36 73 43 Q69 37 61 40 Z"/>' +
          '<path class="tc-line" d="M36 91 V106 M47 88 V106 M73 88 V106 M85 91 V106"/><path class="tc-o tc-fd" d="M76 111 V95 H88 V111 Z"/>' +
          '<path class="tc-o tc-fmetal" d="M20 100 H40 V103 H20 Z"/><path class="tc-line" d="M26 110 h68"/>' +
          flag(17, 74, 12, 10, 'tc-fa', 22) + flag(96, 76, 11, 10, 'tc-fa', 21);
        break;
      case 'barracks-cn':
        s = ib(15, 112, 66, 26, 17, 'tc-f1') + cnRoof(11, 70, 75, 11, 9, 'tc-f2') +
          ib(79, 112, 25, 18, 13, 'tc-f2') + cnRoof(75, 81, 33, 8, 7, 'tc-f2') +
          archDoor(35, 112, 17, 22) + win(22, 94, 6, 8) + win(60, 93, 7, 8) + win(88, 99, 5, 6) +
          '<path class="tc-o tc-f2" d="M22 92 H36 V83 H48 V92 H60 V83 H70 V92 H80 V112 H77 V98 H62 V112 H22 Z" opacity=".85"/>' +
          '<path class="tc-line" d="M24 107 H59"/>' + flag(86, 68, 14, 12, 'tc-fa', 22) + flag(12, 66, 11, 10, 'tc-fa', 20);
        break;
      case 'crossbow-pavilion':
        s = ib(41, 112, 36, 16, 15, 'tc-f2') + post(40, 73, 40) + post(75, 73, 40) +
          cnRoof(33, 49, 54, 13, 11, 'tc-f2') + ib(36, 112, 46, 5, 16, 'tc-f1') + archDoor(52, 112, 14, 16) +
          '<path class="tc-line" d="M43 85 H77 M43 92 H77"/><path class="tc-line-gold" d="M31 77 Q60 90 89 77"/>' +
          '<path class="tc-o tc-fmetal" d="M15 75 Q60 61 105 75 L105 79 Q60 66 15 79 Z"/>' +
          '<path class="tc-line" d="M60 69 L14 78 M60 69 L106 78 M64 72 L111 82"/><path class="tc-o tc-fa" d="M107 79 L114 86 L105 85 Z"/>' +
          flag(34, 36, 11, 10, 'tc-fa', 22) + flag(78, 36, 11, 10, 'tc-fa', 22);
        break;
      case 'gear-hall':
        s = ib(14, 112, 90, 28, 18, 'tc-f1') + cnRoof(9, 64, 100, 14, 12, 'tc-f2') +
          archDoor(26, 112, 17, 24) + win(51, 93, 10, 10) + win(72, 93, 8, 9) + win(86, 94, 7, 8) +
          gear(61, 73, 17, 10, 'tc-fmetal') + gear(82, 85, 10, 8, 'tc-fa', { slow: true, reverse: true }) +
          '<path class="tc-line" d="M16 82 H32 M88 81 H101"/><path class="tc-pole" d="M15 112 V91 M15 92 H26"/>' +
          flag(88, 44, 12, 11, 'tc-fa', 18);
        break;
      case 'ox-platform':
        s = ib(15, 113, 90, 7, 17, 'tc-f2') + ib(22, 106, 76, 5, 12, 'tc-f1') +
          '<path class="tc-o tc-woodfill" d="M33 96 H82 V108 H33 Z"/><path class="tc-o tc-f2" d="M27 70 L43 61 H78 L94 70 V91 H27 Z"/>' +
          '<path class="tc-o tc-f1" d="M84 80 L98 76 L104 88 L94 101 L84 96 Z"/>' +
          '<path class="tc-line" d="M91 78 L86 68 M98 77 L104 68"/><path class="tc-o tc-fa" d="M84 85 H95 V88 H84 Z"/>' +
          '<path class="tc-line" d="M36 92 V106 M48 92 V106 M70 92 V106 M82 92 V106"/>' +
          '<circle cx="43" cy="104" r="9" class="tc-o tc-f2"/><circle cx="43" cy="104" r="3.5" class="tc-o tc-fmetal"/>' +
          '<circle cx="77" cy="104" r="9" class="tc-o tc-f2"/><circle cx="77" cy="104" r="3.5" class="tc-o tc-fmetal"/>' +
          gear(59, 76, 10, 8, 'tc-fmetal') + '<path class="tc-line-gold" d="M43 61 H78 M32 71 H92"/>' + flag(22, 55, 12, 11, 'tc-fa', 20);
        break;
      case 'tavern-cn':
        s = '<path class="tc-o tc-f1" d="M10 112 L27 76 H72 L82 112 Z"/><path class="tc-o tc-fa" d="M24 79 Q47 61 74 79 L69 83 Q48 70 28 83 Z"/>' +
          '<path class="tc-o tc-f2" d="M62 112 L76 67 H103 L112 112 Z"/><path class="tc-o tc-fa" d="M72 70 Q89 57 106 70 L103 74 Q89 64 76 74 Z"/>' +
          '<path class="tc-line" d="M30 86 V112 M44 82 V112 M56 86 V112 M82 82 V112 M95 80 V112"/>' +
          archDoor(35, 112, 14, 19) + win(51, 99, 6, 7) + win(85, 95, 8, 8) +
          '<path class="tc-pole" d="M22 105 V65 M22 66 H37"/><path class="tc-o tc-fg tc-anim-sway" d="M26 84 H34 V92 Q30 98 26 92 Z"/>' +
          '<path class="tc-o tc-fg tc-anim-sway" d="M91 82 H100 V91 Q95 97 91 91 Z"/><path class="tc-pole" d="M97 112 V67"/>' +
          '<path class="tc-o tc-fmetal" d="M17 106 Q13 100 19 95 Q25 101 22 106 Z M24 106 Q21 99 28 94 Q34 100 29 106 Z"/>' +
          flag(46, 42, 12, 11, 'tc-fa', 21) + flame(16, 57, .35, 'tc-fg');
        break;
      case 'champion-camp':
        s = '<path class="tc-o tc-f1" d="M15 112 L60 39 L105 112 Z"/><path class="tc-o tc-fa" d="M60 39 L105 112 L78 112 Z" opacity=".72"/>' +
          '<path class="tc-o tc-f2" d="M29 112 L60 63 L91 112 Z"/><path class="tc-o tc-fd" d="M51 112 V90 L60 79 L69 90 V112 Z"/>' +
          '<path class="tc-line" d="M33 95 L60 50 L87 95 M42 77 L60 44 L78 77"/>' +
          '<path class="tc-pole" d="M60 39 V18"/><circle cx="60" cy="16" r="4" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-o tc-fmetal" d="M46 84 H74 V100 H68 L64 105 L60 100 L56 105 L52 100 H46 Z"/>' +
          '<path class="tc-line" d="M51 89 H69 M60 87 V98"/>' +
          flag(13, 65, 16, 13, 'tc-fa', 32) + flag(91, 65, 16, 13, 'tc-fa', 32) +
          '<path class="tc-line" d="M22 112 H98"/>';
        break;
      case 'city-gate':
        s = ib(4, 113, 112, 12, 16, 'tc-f2') + ib(8, 103, 104, 34, 14, 'tc-f1', 'tc-fl', 'tc-f3') +
          '<path class="tc-o tc-f2" d="M8 70 H28 V64 H43 V70 H55 V105 H8 Z M112 70 H92 V64 H77 V70 H65 V105 H112 Z"/>' +
          '<path class="tc-o tc-fd" d="M42 103 V77 Q60 64 78 77 V103 Z"/><path class="tc-line" d="M42 84 H78 M60 76 V103"/>' +
          '<path class="tc-line-gold" d="M45 91 H57 M63 91 H75 M50 84 l-3 4 3 4 M70 84 l3 4 -3 4"/>' +
          '<path class="tc-o tc-fmetal" d="M54 104 H66 V99 H54 Z"/>' + cnRoof(36, 46, 48, 11, 10, 'tc-f2') +
          '<rect x="45" y="60" width="30" height="7" rx="1" class="tc-o tc-fa"/><path class="tc-line-gold" d="M49 63 H71"/>' +
          '<path class="tc-line" d="M15 83 H32 M88 83 H104 M15 92 H32 M88 92 H104"/>' +
          flag(11, 48, 12, 12, 'tc-fa', 27) + flag(97, 48, 12, 12, 'tc-fa', 27) + flame(26, 66, .3, 'tc-fg');
        break;
      default:
        s = ib(24, 111, 72, 26, 18, 'tc-f1') + cnRoof(15, 69, 90, 12, 10, 'tc-f2') + archDoor(51, 111, 18, 23) + win(30, 92, 7, 8) + win(78, 92, 7, 8) + flag(22, 54, 12, 10, 'tc-fa', 20);
    }
    return svgWrap(s);
  }

  function railLines(y) {
    var ties = '';
    for (var x = 14; x < 110; x += 13) ties += '<path class="tc-line" d="M' + x + ' ' + (y - 3) + ' v10"/>';
    return '<path class="tc-line-gold" d="M6 ' + y + ' H114 M10 ' + (y + 5) + ' H110"/>' + ties;
  }

  function indArt(art) {
    var s = '';
    switch (art) {
      case 'central-boiler':
        s = ib(13, 113, 94, 15, 18, 'tc-f2') +
          '<rect x="74" y="24" width="14" height="47" rx="2" class="tc-o tc-f2"/><rect x="71" y="21" width="20" height="6" rx="2" class="tc-o tc-fmetal"/>' +
          smoke(81, 17, 1.05, 1.4) + smoke(88, 8, .8, 2.7) +
          '<rect x="30" y="55" width="52" height="52" rx="15" class="tc-o tc-f1"/><ellipse cx="56" cy="56" rx="26" ry="8" class="tc-o tc-fl"/>' +
          '<path class="tc-line" d="M30 72 H82 M30 93 H82"/><path class="tc-pole" d="M34 78 H78 M34 87 H78"/>' +
          '<circle cx="39" cy="65" r="1.6" class="tc-fmetal"/><circle cx="55" cy="64" r="1.6" class="tc-fmetal"/><circle cx="72" cy="65" r="1.6" class="tc-fmetal"/>' +
          '<circle cx="56" cy="75" r="9" class="tc-o tc-fmetal"/><circle cx="56" cy="75" r="6.5" fill="var(--tc-glass)" class="tc-o"/><path class="tc-line" d="M56 75 L61 70"/>' +
          '<path class="tc-o tc-fd" d="M41 111 V98 Q56 88 71 98 V111 Z"/>' + flame(56, 105, .75, 'tc-fg') +
          '<path class="tc-pole" d="M30 88 H18 V110 M82 81 H96 V104"/><circle cx="18" cy="92" r="3" class="tc-o tc-fa"/>' +
          '<rect x="14" y="100" width="7" height="13" class="tc-o tc-f3"/><circle cx="17.5" cy="97" r="3" class="tc-fa"/>' +
          '<path class="tc-line" d="M20 57 H29 M84 66 H103" />' + gear(97, 85, 9, 8, 'tc-fmetal', { slow: true });
        break;
      case 'rail-hub':
        s = railLines(106) + '<rect x="14" y="92" width="48" height="20" rx="1" class="tc-o tc-f2"/>' +
          '<rect x="19" y="88" width="38" height="7" rx="1" class="tc-o tc-fmetal"/>' + win(21, 97, 8, 7) + win(34, 97, 8, 7) + win(48, 95, 6, 8) +
          '<path class="tc-pole" d="M28 88 V43 M92 92 V40 M28 47 H94"/><path class="tc-pole" d="M72 47 V36"/>' +
          '<rect x="77" y="49" width="16" height="32" rx="3" class="tc-o tc-fd"/><circle cx="85" cy="58" r="4.5" class="tc-fa tc-anim-pulse"/><circle cx="85" cy="70" r="4.5" class="tc-fg" opacity=".7"/>' +
          '<path class="tc-pole" d="M85 81 V99"/><rect x="34" y="36" width="28" height="10" rx="2" class="tc-o tc-fmetal"/><path class="tc-line" d="M40 41 H56"/>' +
          gear(66, 75, 13, 10, 'tc-fmetal') + '<path class="tc-o tc-f2" d="M62 99 L87 99 L96 108 L58 108 Z"/><path class="tc-line-gold" d="M66 102 H89"/>' +
          smoke(85, 16, .8, 1.1) + flag(17, 59, 10, 9, 'tc-fa', 17);
        break;
      case 'rail-hub-small':
        s = railLines(108) + '<path class="tc-pole" d="M30 108 V53 M30 57 H45 M58 108 V66 M58 69 H96"/><rect x="47" y="42" width="17" height="17" rx="2" class="tc-o tc-f1"/>' +
          '<path class="tc-o tc-fmetal" d="M41 42 L55 32 L70 42 Z"/>' + post(28, 65, 22) + post(38, 65, 22) +
          '<path class="tc-o tc-f1" d="M27 67 H45 V84 Q36 94 27 84 Z"/><path class="tc-line-gold" d="M27 76 H45"/>' +
          '<rect x="78" y="69" width="25" height="31" rx="2" class="tc-o tc-f2"/>' + win(82, 75, 7, 8) + archDoor(88, 100, 10, 16) +
          '<rect x="75" y="65" width="31" height="6" class="tc-o tc-fmetal"/>' + '<circle cx="39" cy="54" r="5" class="tc-fa tc-anim-pulse"/><path class="tc-pole" d="M39 54 V108"/>' +
          '<path class="tc-line" d="M69 60 H100"/><path class="tc-o tc-f1" d="M96 65 L96 95 M96 69 l8 4 M96 80 l8 4"/>' + smoke(35, 28, .65, 1.6);
        break;
      case 'rail-beast':
        s = railLines(108) + '<path class="tc-o tc-f2" d="M78 46 H103 V93 H78 Z"/><rect x="83" y="51" width="15" height="13" rx="2" class="tc-o tc-glassfill"/>' +
          '<rect x="68" y="25" width="15" height="28" rx="2" class="tc-o tc-f2"/><rect x="64" y="22" width="23" height="6" rx="2" class="tc-o tc-fmetal"/>' +
          smoke(77, 17, 1.05, 1.2) + smoke(89, 7, .9, 2.3) +
          '<rect x="26" y="55" width="62" height="39" rx="13" class="tc-o tc-f1"/><ellipse cx="88" cy="74" rx="8" ry="18" class="tc-o tc-fl"/>' +
          '<path class="tc-line" d="M40 57 V93 M59 56 V94"/><path class="tc-line-gold" d="M28 73 H88"/>' +
          '<circle cx="50" cy="73" r="6" class="tc-o tc-fmetal"/><circle cx="50" cy="73" r="2.5" class="tc-fd"/>' +
          '<path class="tc-o tc-fmetal" d="M24 92 L101 92 L112 105 H19 Z"/><path class="tc-line" d="M31 96 L104 96 M27 100 H108"/>' +
          '<circle cx="41" cy="100" r="11" class="tc-o tc-f2"/><circle cx="41" cy="100" r="5" class="tc-o tc-fmetal"/><path class="tc-line" d="M41 89 V111 M30 100 H52"/>' +
          '<circle cx="66" cy="101" r="12" class="tc-o tc-f2"/><circle cx="66" cy="101" r="5.5" class="tc-o tc-fmetal"/><path class="tc-line" d="M66 89 V113 M54 101 H78"/>' +
          '<circle cx="91" cy="100" r="11" class="tc-o tc-f2"/><circle cx="91" cy="100" r="5" class="tc-o tc-fmetal"/><path class="tc-line" d="M91 89 V111 M80 100 H102"/>' +
          '<circle cx="88" cy="72" r="6" class="tc-o tc-glowfill"/><path class="tc-o tc-fa" d="M97 76 L107 78 L104 84 L96 82 Z"/>' + flag(84, 32, 12, 9, 'tc-fa', 13);
        break;
      case 'worker-dorm':
        s = ib(10, 113, 100, 44, 18, 'tc-f1') + '<path class="tc-o tc-f2" d="M8 68 L60 51 L112 68 L106 73 L60 60 L14 73 Z"/>' +
          '<path class="tc-line" d="M8 86 H110 M8 102 H110"/>' + win(18, 74, 8, 8) + win(32, 74, 8, 8) + win(46, 74, 8, 8) + win(60, 74, 8, 8) + win(74, 74, 8, 8) + win(88, 74, 8, 8) +
          win(18, 92, 8, 9) + win(32, 92, 8, 9) + archDoor(47, 113, 14, 20) + win(70, 92, 9, 9) + win(87, 92, 9, 9) +
          '<path class="tc-line" d="M105 78 V108 M102 84 H108 M102 91 H108 M102 98 H108"/>' +
          '<rect x="84" y="58" width="14" height="7" class="tc-o tc-f2"/><path class="tc-pole" d="M91 58 V22"/>' + smoke(92, 17, .7, 1.5) +
          '<path class="tc-o tc-f3" d="M12 111 H30 V101 H18 V111 Z"/>';
        break;
      case 'rivet-workshop':
        s = ib(14, 113, 92, 35, 17, 'tc-f1') + '<path class="tc-o tc-f2" d="M9 79 L19 62 L35 62 L45 79 L57 79 L67 62 L83 62 L93 79 L105 79 L103 85 H11 Z"/>' +
          '<path class="tc-line" d="M28 85 V111 M40 85 V111 M75 85 V111"/><rect class="tc-o tc-glassfill" x="28" y="90" width="9" height="11" rx="1"/><rect class="tc-o tc-glassfill" x="44" y="90" width="9" height="11" rx="1"/>' +
          '<rect x="70" y="35" width="10" height="29" class="tc-o tc-f2"/><rect x="67" y="33" width="16" height="5" rx="2" class="tc-o tc-fmetal"/>' + smoke(75, 28, .75, 1.2) +
          gear(56, 96, 12, 9, 'tc-fmetal') + '<path class="tc-pole" d="M93 56 V71"/><path class="tc-o tc-fmetal" d="M88 71 Q93 81 98 71 M93 75 v7"/>' +
          '<path class="tc-anim-sparks tc-line-gold" d="M45 107 l-6 8 M79 105 l7 9 M63 104 l0 12"/><rect x="15" y="99" width="13" height="7" class="tc-o tc-fa"/>';
        break;
      case 'firing-range':
        s = ib(9, 112, 102, 12, 14, 'tc-f2') + '<path class="tc-o tc-f1" d="M16 100 L24 72 H40 L46 100 Z M47 100 L54 66 H74 L80 100 Z M82 100 L88 75 H101 L108 100 Z" opacity=".28"/>' +
          '<circle cx="34" cy="78" r="11" class="tc-o tc-milkfill"/><circle cx="34" cy="78" r="6" fill="none" stroke="var(--tc-accent)" stroke-width="2"/><circle cx="34" cy="78" r="2" class="tc-fa"/>' +
          '<circle cx="65" cy="73" r="12" class="tc-o tc-milkfill"/><circle cx="65" cy="73" r="7" fill="none" stroke="var(--tc-accent)" stroke-width="2.3"/><circle cx="65" cy="73" r="2.4" class="tc-fa"/>' +
          '<circle cx="95" cy="80" r="10" class="tc-o tc-milkfill"/><circle cx="95" cy="80" r="5.5" fill="none" stroke="var(--tc-accent)" stroke-width="2"/><circle cx="95" cy="80" r="2" class="tc-fa"/>' +
          '<path class="tc-pole" d="M24 100 V86 M47 100 V86 M54 100 V86 M82 100 V86 M88 100 V86"/><path class="tc-line-gold" d="M10 104 H112"/>' +
          '<path class="tc-anim-smoke" d="M16 57 Q29 52 34 45 Q24 47 20 49 Q26 41 20 39 Q13 47 16 57 Z" fill="#cfd7da" opacity=".4"/>' +
          flag(16, 45, 12, 10, 'tc-fa', 23) + smoke(62, 40, .7, .7);
        break;
      case 'locomotive-shed':
        s = '<path class="tc-o tc-f1" d="M12 113 V72 Q12 39 60 39 Q108 39 108 72 V113 Z"/><path class="tc-o tc-fd" d="M26 113 V75 Q26 53 60 53 Q94 53 94 75 V113 Z"/>' +
          '<path class="tc-o tc-f2" d="M8 73 Q12 42 60 35 Q108 42 112 73 L103 79 Q60 49 17 79 Z"/>' +
          '<path class="tc-line" d="M20 86 V108 M100 86 V108 M14 82 Q60 54 106 82"/>' +
          '<circle cx="60" cy="86" r="19" class="tc-o tc-f1"/><circle cx="60" cy="86" r="12" class="tc-o tc-fmetal"/><circle cx="60" cy="86" r="5" class="tc-fd"/>' +
          '<rect x="54" y="58" width="12" height="20" class="tc-o tc-f2"/><rect x="51" y="55" width="18" height="5" rx="2" class="tc-o tc-fmetal"/>' +
          '<path class="tc-o tc-fa" d="M33 104 H88 L96 113 H25 Z"/><path class="tc-line" d="M44 105 V113 M60 104 V113 M76 105 V113"/>' +
          smoke(60, 44, .85, 1.1) + flag(96, 53, 10, 9, 'tc-fa', 17) + gear(99, 95, 8, 8, 'tc-fmetal', { reverse: true });
        break;
      case 'armor-forge':
        s = ib(14, 113, 92, 40, 18, 'tc-f2') + '<path class="tc-o tc-f1" d="M21 73 Q22 53 60 49 Q98 53 99 73 Z"/>' +
          '<rect x="72" y="26" width="14" height="38" class="tc-o tc-f2"/><rect x="69" y="23" width="20" height="6" rx="2" class="tc-o tc-fmetal"/>' + smoke(79, 17, .9, 1.5) +
          '<path class="tc-o tc-fmetal" d="M38 68 Q37 53 52 48 L60 57 L68 48 Q83 53 82 68 L86 94 L74 101 L68 96 H52 L46 101 L34 94 Z"/>' +
          '<path class="tc-line" d="M60 57 V96 M42 70 H78 M45 84 H75"/><circle cx="60" cy="74" r="8" class="tc-o tc-f3"/><circle cx="60" cy="74" r="3" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-o tc-fd" d="M36 111 V101 Q60 90 84 101 V111 Z"/>' + flame(60, 108, .68, 'tc-fg') +
          '<path class="tc-pole" d="M14 79 H29 M92 81 H106 V107"/><rect x="96" y="102" width="8" height="11" class="tc-o tc-fa"/>' + gear(98, 97, 7, 7, 'tc-fmetal', { slow: true });
        break;
      case 'cannon-foundry':
        s = ib(9, 113, 102, 31, 16, 'tc-f2') + '<path class="tc-o tc-f1" d="M16 85 L22 64 H52 L58 85 Z M62 85 L66 57 H87 L90 85 Z"/>' +
          '<rect x="72" y="22" width="12" height="38" class="tc-o tc-f2"/>' + smoke(78, 15, .9, 1.4) + smoke(90, 9, .65, 2.5) +
          '<path class="tc-line" d="M26 69 H48 M70 65 H85"/>' + win(29, 73, 7, 7) + win(41, 73, 7, 7) + win(72, 72, 6, 7) +
          '<g transform="rotate(-18 59 78)"><rect x="22" y="68" width="66" height="23" rx="11" class="tc-o tc-f1"/><ellipse cx="89" cy="79" rx="7" ry="12" class="tc-o tc-fl"/>' +
          '<rect x="18" y="67" width="13" height="25" rx="4" class="tc-o tc-fmetal"/><path class="tc-line" d="M38 69 V90 M55 68 V91"/></g>' +
          '<circle cx="50" cy="101" r="12" class="tc-o tc-f2"/><circle cx="50" cy="101" r="5" class="tc-o tc-fmetal"/>' +
          '<circle cx="76" cy="101" r="12" class="tc-o tc-f2"/><circle cx="76" cy="101" r="5" class="tc-o tc-fmetal"/>' +
          '<path class="tc-line" d="M28 106 H100 M40 101 H88"/><path class="tc-o tc-fa" d="M14 103 H31 V112 H14 Z"/>' + flame(22, 100, .4, 'tc-fg');
        break;
      case 'assembly-line':
        s = ib(10, 113, 100, 31, 18, 'tc-f2') + '<path class="tc-o tc-f1" d="M14 82 L14 58 L33 40 V82 Z M38 82 V58 L57 40 V82 Z M62 82 V58 L81 40 V82 Z"/><path class="tc-o tc-f3" d="M82 82 V49 H105 V82 Z"/>' +
          '<rect x="89" y="24" width="9" height="26" class="tc-o tc-f2"/>' + smoke(93, 16, .8, 1.2) + '<path class="tc-line" d="M17 64 V78 M41 64 V78 M65 64 V78"/>' +
          '<path class="tc-pole" d="M13 98 H105 M20 98 V113 M36 98 V113 M52 98 V113 M68 98 V113 M84 98 V113 M100 98 V113"/>' +
          '<path class="tc-o tc-fa" d="M26 90 H36 V99 H26 Z M47 89 H58 V99 H47 Z M68 90 H79 V99 H68 Z M89 88 H100 V99 H89 Z"/>' +
          gear(16, 92, 8, 8, 'tc-fmetal') + gear(100, 104, 7, 7, 'tc-fmetal', { reverse: true }) + '<path class="tc-line-gold" d="M41 90 L41 82 M62 90 L62 82 M83 90 L83 82"/>';
        break;
      case 'inspection-bench':
        s = ib(12, 113, 96, 14, 15, 'tc-f2') + '<rect x="24" y="86" width="72" height="14" rx="2" class="tc-o tc-woodfill"/><path class="tc-line" d="M30 100 V113 M90 100 V113 M34 93 H86"/>' +
          '<rect x="35" y="68" width="44" height="19" rx="5" class="tc-o tc-f1"/><ellipse cx="77" cy="78" rx="6" ry="9" class="tc-o tc-fl"/>' +
          '<rect x="39" y="60" width="9" height="13" class="tc-o tc-fmetal"/><rect x="53" y="58" width="9" height="14" class="tc-o tc-fmetal"/><path class="tc-line" d="M43 69 V81 M57 68 V81"/>' +
          '<circle cx="27" cy="65" r="11" class="tc-o tc-fmetal"/><circle cx="27" cy="65" r="7.5" fill="var(--tc-glass)" class="tc-o"/><path class="tc-line" d="M27 65 L32 60"/>' +
          '<circle cx="93" cy="61" r="10" class="tc-o tc-fmetal"/><circle cx="93" cy="61" r="6.5" fill="var(--tc-glass)" class="tc-o"/><path class="tc-line" d="M93 61 L89 57"/>' +
          '<path class="tc-pole" d="M78 52 V29 H59"/><path class="tc-line" d="M59 29 V42 M54 42 H64"/><path class="tc-o tc-fa" d="M58 42 Q63 48 66 44 L63 52 L58 48 Z"/>' +
          '<rect x="36" y="52" width="20" height="5" class="tc-o tc-fmetal"/><path class="tc-line" d="M16 94 H22 M95 90 H105"/>';
        break;
      case 'workers-club':
        s = ib(11, 113, 98, 38, 18, 'tc-f2') + '<path class="tc-o tc-f1" d="M12 72 Q60 44 108 72 Q108 79 101 78 Q60 59 19 78 Q12 79 12 72 Z"/>' +
          '<path class="tc-line" d="M14 86 H106 M14 102 H106"/><path class="tc-line-gold" d="M22 64 Q60 47 98 64"/>' +
          archDoor(51, 113, 18, 24) + win(21, 82, 10, 10) + win(36, 82, 10, 10) + win(74, 82, 10, 10) + win(89, 82, 10, 10) +
          '<path class="tc-o tc-fa" d="M44 58 H76 V68 H44 Z"/><circle cx="53" cy="63" r="3" class="tc-fg"/><circle cx="60" cy="63" r="3" class="tc-fg"/><circle cx="67" cy="63" r="3" class="tc-fg"/>' +
          '<rect x="82" y="24" width="10" height="26" class="tc-o tc-f2"/><rect x="79" y="22" width="16" height="5" class="tc-o tc-fmetal"/>' + smoke(87, 15, .8, 1.5) +
          '<circle cx="92" cy="94" r="8" fill="none" stroke="var(--tc-accent)" stroke-width="3"/><path class="tc-pole" d="M92 102 V88"/>' +
          '<path class="tc-o tc-fmetal" d="M98 80 H103 V90 Q100 94 98 90 Z"/>';
        break;
      case 'institute':
        s = ib(13, 113, 94, 24, 18, 'tc-f2') + '<path class="tc-o tc-f1" d="M22 90 V77 Q22 44 60 41 Q98 44 98 77 V90 Z"/>' +
          '<path class="tc-o tc-glassfill" d="M30 88 V78 Q30 51 60 48 Q90 51 90 78 V88 Z" opacity=".65"/><path class="tc-line" d="M42 88 V49 M60 88 V48 M78 88 V49 M30 68 H90 M28 78 H92"/>' +
          '<path class="tc-pole" d="M72 42 L94 20"/><circle cx="96" cy="18" r="5" class="tc-o tc-fmetal"/><path class="tc-line" d="M88 26 L97 34"/>' +
          gear(85, 68, 14, 10, 'tc-fmetal') + gear(64, 49, 8, 8, 'tc-fa', { reverse: true, slow: true }) +
          archDoor(50, 113, 16, 20) + win(24, 96, 8, 8) + win(88, 96, 8, 8) +
          '<path class="tc-line-gold" d="M18 92 H25 M92 92 H104"/><circle cx="24" cy="67" r="7" class="tc-o tc-fa"/><path class="tc-line" d="M24 67 L28 62"/>' + flag(25, 39, 12, 10, 'tc-fa', 21);
        break;
      case 'iron-gate':
        s = ib(5, 113, 110, 10, 15, 'tc-f2') + ib(8, 104, 24, 38, 13, 'tc-f1', 'tc-fl', 'tc-f3') + ib(88, 104, 24, 38, 13, 'tc-f1', 'tc-fl', 'tc-f3') +
          ib(30, 104, 60, 22, 12, 'tc-f2') + '<path class="tc-o tc-fd" d="M42 113 V82 Q60 65 78 82 V113 Z"/>' +
          '<path class="tc-line-gold" d="M60 78 V113 M46 90 H74 M46 101 H74"/><path class="tc-line" d="M46 91 L51 96 L46 101 M74 91 L69 96 L74 101"/>' +
          gear(60, 66, 12, 10, 'tc-fmetal') + '<rect x="36" y="50" width="48" height="7" class="tc-o tc-fmetal"/><path class="tc-line" d="M42 51 V104 M78 51 V104"/>' +
          '<path class="tc-line" d="M15 78 H29 M15 88 H29 M91 78 H105 M91 88 H105"/>' + railLines(112) +
          flag(12, 40, 12, 10, 'tc-fa', 20) + flag(96, 40, 12, 10, 'tc-fa', 20);
        break;
      default:
        s = ib(22, 111, 76, 30, 18, 'tc-f1') + '<path class="tc-o tc-f2" d="M18 82 L28 64 H92 L102 82 Z"/>' + archDoor(52, 111, 16, 22) + win(30, 92, 8, 8) + win(82, 92, 8, 8) + gear(60, 60, 10, 8, 'tc-fmetal');
    }
    return svgWrap(s);
  }

  function kelp(x, base, h, lean, cls) {
    var l = lean || 0;
    return '<path class="tc-kelp tc-anim-sway ' + (cls || '') + '" style="--tc-origin:' + x + 'px ' + base + 'px" d="M' + x + ' ' + base + ' C' + (x - 10 + l) + ' ' + (base - h * .28) + ' ' + (x + 12 - l) + ' ' + (base - h * .55) + ' ' + (x + l) + ' ' + (base - h) + '"/>';
  }
  function seaNote(x, y, s, cls) {
    return '<g class="tc-anim-float ' + (cls || 'tc-fa') + '" transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><ellipse cx="0" cy="0" rx="4.5" ry="3" transform="rotate(-18)"/><path d="M4 -1 V-14 Q10 -10 10 -4" fill="none" stroke="currentColor" stroke-width="2"/></g>';
  }

  function tideArt(art) {
    var s = '';
    switch (art) {
      case 'lighthouse':
        s = ib(20, 113, 80, 10, 18, 'tc-f2') +
          '<path class="tc-anim-beacon" d="M60 32 L4 5 V57 Z M60 32 L116 5 V57 Z" fill="var(--tc-glow)" opacity=".12"/>' +
          '<path class="tc-o tc-f1" d="M40 108 Q46 75 51 43 H69 Q74 75 80 108 Z"/>' +
          '<path class="tc-o tc-fa" d="M46 82 Q60 89 75 82 L78 92 Q60 99 43 92 Z"/><path class="tc-o tc-fa" d="M50 56 Q60 62 70 56 L71 63 Q60 69 49 63 Z"/>' +
          archDoor(53, 108, 14, 22, 'tc-fd') + '<rect x="46" y="39" width="28" height="6" rx="2" class="tc-o tc-fmetal"/>' +
          '<rect x="51" y="25" width="18" height="15" rx="4" class="tc-o tc-fmetal"/><circle cx="60" cy="32" r="6.5" class="tc-glowfill tc-anim-beacon tc-o"/>' +
          '<path class="tc-o tc-fa" d="M53 25 L60 13 L67 25 Z"/><path class="tc-pole" d="M60 13 V7"/>' +
          '<path class="tc-line" d="M45 51 Q54 54 60 52 Q69 54 76 50 M47 70 Q60 73 74 69"/>' +
          '<path class="tc-o tc-fa" d="M31 108 Q24 97 30 89 Q36 99 40 108 Z M80 108 Q85 94 93 93 Q92 103 88 108 Z"/>' +
          '<path class="tc-kelp" d="M23 111 Q17 98 25 86" style="--tc-origin:23px 111px"/>' + bubble(37, 60, 3, -41, .3) + bubble(82, 72, 2.2, -35, 1.2) + bubble(69, 47, 2, -28, 2.1) +
          '<path class="tc-fmetal tc-anim-pulse" d="M42 62 l3 3 l-3 3 M80 62 l-3 3 l3 3"/>';
        break;
      case 'abyss-rift':
        s = '<path class="tc-o tc-f3" d="M5 110 Q15 88 38 92 L43 78 L52 86 L59 59 L66 84 L75 71 L83 94 Q106 89 114 114 Z"/>' +
          '<path class="tc-o tc-f1" d="M16 113 Q26 98 45 98 L47 87 L55 92 L59 65 L66 90 L77 82 L82 100 Q97 99 104 113 Z" opacity=".9"/>' +
          '<path class="tc-anim-rift tc-glowfill" d="M58 51 L63 74 L58 83 L62 111 L67 84 L63 74 L68 50 Z"/>' +
          '<path class="tc-line-gold tc-anim-pulse" d="M59 62 L62 73 L58 82 M63 74 L66 86 M20 102 l8 4 M91 94 l10 -7 M32 87 l6 -5"/>' +
          '<g class="tc-anim-float" transform="translate(80 57)"><path class="tc-o tc-f1" d="M0 0 L14 -5 L21 6 L10 13 L-2 9 Z"/><path class="tc-line" d="M0 0 L10 6 L21 6 M10 6 L10 13"/></g>' +
          '<g class="tc-anim-float" style="animation-delay:-2.2s" transform="translate(27 60)"><path class="tc-o tc-f2" d="M0 0 L12 -3 L17 6 L7 11 Z"/></g>' +
          '<path class="tc-anim-glow" d="M22 59 Q33 53 39 59 Q33 65 22 59 Z" fill="var(--tc-f1)" opacity=".7"/><path class="tc-line" d="M39 59 l7 -4 M39 59 l7 4"/>' +
          bubble(48, 71, 3.2, -42, .3) + bubble(73, 61, 2.4, -30, 1.1) + bubble(69, 49, 1.7, -24, 2.2) + kelp(20, 113, 38, 4) + kelp(100, 113, 30, -4);
        break;
      case 'reef-post':
        s = '<path class="tc-o tc-f1" d="M12 113 Q12 94 30 89 Q28 70 45 66 Q52 48 65 55 Q81 50 86 71 Q103 80 106 113 Z"/>' +
          '<path class="tc-fl" d="M30 89 Q44 83 54 98 Q43 105 30 108 Z M66 88 Q79 83 86 95 Q80 105 71 110 Z" opacity=".55"/>' +
          post(35, 37, 35) + post(84, 37, 35) + '<path class="tc-o tc-f2" d="M29 48 H92 L87 57 H33 Z"/><path class="tc-o tc-fa" d="M28 37 L61 22 L93 37 L89 43 H31 Z"/>' +
          '<circle cx="59" cy="67" r="8" class="tc-o tc-fd"/><circle cx="59" cy="67" r="4" class="tc-glassfill tc-anim-pulse"/>' +
          '<path class="tc-pole" d="M89 45 L101 39"/><circle cx="103" cy="38" r="4" fill="none" stroke="var(--tc-fmetal)" stroke-width="2.5"/>' +
          flag(35, 26, 13, 10, 'tc-fa', 15) + '<path class="tc-line" d="M43 111 V74 M74 112 V79"/>' +
          '<path class="tc-o tc-fa" d="M46 112 q4 -15 10 -11 q8 4 1 11 Z M90 112 q2 -13 9 -11 q7 3 0 11 Z"/>' +
          '<path class="tc-kelp" d="M21 113 Q17 97 23 85" style="--tc-origin:21px 113px"/>' + bubble(43, 68, 2, -24, .2) + bubble(82, 75, 2.6, -30, 1.3);
        break;
      case 'crab-beach':
        s = '<ellipse cx="62" cy="111" rx="54" ry="10" class="tc-f2" opacity=".55"/><ellipse cx="39" cy="111" rx="28" ry="6" class="tc-winfill" opacity=".5"/>' +
          '<path class="tc-line" d="M51 94 l-18 -6 l-7 7 M50 100 l-24 1 l-5 8 M71 94 l18 -6 l7 7 M73 100 l23 1 l6 8 M36 106 l-12 8 M87 106 l12 8" stroke-width="3.5"/>' +
          '<path class="tc-o tc-fa" d="M34 94 Q27 83 17 85 Q21 94 30 96 Z M88 94 Q96 82 105 84 Q102 94 92 96 Z"/>' +
          '<path class="tc-o tc-f1" d="M33 95 Q30 77 52 74 Q60 69 71 76 Q93 79 88 96 Q79 108 60 107 Q42 108 33 95 Z"/>' +
          '<path class="tc-o tc-fa" d="M43 79 Q60 71 76 80 Q62 85 43 79 Z" opacity=".7"/>' +
          '<circle cx="50" cy="86" r="3.5" class="tc-fd"/><circle cx="70" cy="86" r="3.5" class="tc-fd"/><circle cx="50" cy="85" r="1.2" class="tc-glowfill"/><circle cx="70" cy="85" r="1.2" class="tc-glowfill"/>' +
          '<path class="tc-line" d="M57 96 Q60 99 64 96 M35 84 l-7 -7 M85 84 l7 -7"/>' + flag(53, 63, 13, 9, 'tc-fa', 13) +
          bubble(23, 81, 2.3, -23, .5) + bubble(96, 72, 2, -25, 1.4) + '<path class="tc-o tc-fa" d="M18 111 q3 -10 10 -9 q4 8 -3 10 Z"/>';
        break;
      case 'coral-nest':
        s = ib(23, 113, 74, 7, 15, 'tc-f2') +
          '<path class="tc-o tc-fa" d="M59 110 Q45 91 45 69 L49 60 L45 46 L53 50 L57 34 L62 50 L70 43 L67 59 L75 68 L89 67 L88 74 L70 77 Q67 94 67 110 Z"/>' +
          '<path class="tc-o tc-f1" d="M63 110 Q52 95 53 79 L47 71 L52 66 L58 72 L60 54 L66 65 L74 54 L76 66 L84 61 L82 73 Q75 91 70 110 Z" opacity=".85"/>' +
          '<path class="tc-o tc-f2" d="M19 112 Q15 92 24 82 L20 68 L29 72 L34 55 L39 72 L50 67 L47 81 Q52 92 46 112 Z"/>' +
          '<path class="tc-line" d="M28 81 L44 76 L51 66 L69 64 L77 74 L84 72"/><path class="tc-line-gold" d="M37 79 L76 58"/><path class="tc-o tc-fa" d="M74 56 L84 53 L79 61 Z"/>' +
          '<path class="tc-o tc-fmetal" d="M36 80 Q72 68 84 73 M36 83 Q63 94 79 80"/><circle cx="57" cy="86" r="4" class="tc-o tc-fg tc-anim-pulse"/>' +
          '<path class="tc-fa" d="M21 88 q2 -11 8 -11 q4 10 -2 11 Z M86 91 q2 -9 7 -8 q3 7 -2 8 Z"/>' + bubble(39, 63, 2.2, -31, .6) + bubble(88, 77, 2, -22, 1.5) + seaNote(86, 54, .55);
        break;
      case 'merfolk-harbor':
        s = ib(15, 113, 90, 8, 17, 'tc-f2') + ib(22, 105, 76, 6, 14, 'tc-f1') +
          '<rect x="26" y="63" width="8" height="43" class="tc-o tc-f1"/><rect x="42" y="63" width="8" height="43" class="tc-o tc-f1"/><rect x="70" y="63" width="8" height="43" class="tc-o tc-f1"/><rect x="86" y="63" width="8" height="43" class="tc-o tc-f1"/>' +
          '<path class="tc-o tc-fd" d="M47 106 V84 Q60 70 73 84 V106 Z"/>' +
          '<path class="tc-o tc-fa" d="M12 66 Q20 45 34 51 Q36 27 60 36 Q84 27 86 51 Q100 45 108 66 Q84 57 60 64 Q36 57 12 66 Z"/>' +
          '<path class="tc-line" d="M34 51 Q42 40 60 36 Q78 40 86 51 M47 80 Q60 88 73 80"/>' +
          '<circle cx="60" cy="52" r="5" class="tc-glowfill tc-anim-pulse"/><path class="tc-pole" d="M60 31 V17 M53 21 H67 M56 17 V26 M64 17 V26"/>' +
          '<path class="tc-o tc-fa" d="M18 106 q3 -14 11 -12 q6 4 -1 12 Z M92 106 q3 -13 10 -11 q5 4 -1 11 Z"/>' +
          kelp(16, 110, 28, 3) + kelp(102, 109, 25, -3) + bubble(37, 77, 2.2, -30, .4) + bubble(82, 70, 2.7, -36, 1.4) + bubble(64, 44, 2, -20, 2.4);
        break;
      case 'deep-altar':
        s = ib(16, 113, 88, 8, 18, 'tc-f2') + ib(26, 105, 68, 8, 15, 'tc-f1') + ib(38, 97, 44, 6, 12, 'tc-f1') +
          '<path class="tc-o tc-fa" d="M15 96 Q15 59 34 58 Q58 63 59 96 Z"/><path class="tc-o tc-fa" d="M61 96 Q61 63 87 58 Q106 60 106 96 Z"/>' +
          '<path class="tc-line" d="M24 92 Q27 67 43 66 M97 92 Q93 67 76 66 M28 80 L52 86 M31 71 L48 79 M92 80 L68 86 M89 71 L72 79"/>' +
          '<circle cx="60" cy="82" r="10" class="tc-o tc-glowfill tc-anim-pulse"/><circle cx="56" cy="78" r="2.5" fill="#fff" opacity=".7"/>' +
          '<path class="tc-line" d="M18 109 H102 M28 102 H92"/>' +
          '<path class="tc-o tc-f1" d="M31 73 Q22 59 28 48 Q37 57 36 70 Z M90 73 Q98 56 89 47 Q82 58 85 71 Z"/>' +
          kelp(15, 112, 31, 4) + kelp(105, 111, 28, -4) + bubble(41, 66, 2.3, -28, .3) + bubble(82, 60, 2.7, -32, 1.3) + seaNote(70, 45, .48);
        break;
      case 'turtle-cave':
        s = '<path class="tc-o tc-f1" d="M12 105 Q4 91 21 85 Q10 64 37 59 Q47 35 71 43 Q94 35 103 60 Q118 76 103 94 Q101 108 85 113 H25 Q17 112 12 105 Z"/>' +
          '<path class="tc-o tc-fa" d="M29 78 Q38 53 61 54 Q86 53 94 76 Q82 95 60 96 Q39 95 29 78 Z"/><path class="tc-line" d="M47 57 L41 84 M61 54 V95 M76 56 L81 85 M35 72 H89 M60 56 L60 74 M46 77 L40 87 M76 76 L82 86"/>' +
          '<path class="tc-o tc-fd" d="M45 112 V96 Q60 82 75 96 V112 Z"/>' + '<circle cx="60" cy="69" r="4" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-o tc-f1" d="M99 91 Q111 86 114 94 Q111 103 100 103 Z"/><circle cx="108" cy="93" r="1.8" class="tc-fd"/>' +
          '<path class="tc-o tc-f2" d="M21 97 Q5 101 8 111 Q21 114 31 108 Z M90 104 Q102 113 111 108 Q107 99 98 97 Z"/>' +
          '<path class="tc-o tc-f1" d="M32 56 Q24 44 39 40 Q48 33 59 42 Q48 50 32 56 Z"/>' +
          '<path class="tc-line" d="M32 77 Q24 73 22 80 M32 86 Q22 88 24 95"/><circle cx="28" cy="73" r="2.2" class="tc-fg tc-anim-pulse"/>' +
          bubble(21, 69, 2.4, -30, .5) + bubble(100, 68, 2, -25, 1.5) + kelp(18, 113, 30, 4) + kelp(104, 112, 25, -3);
        break;
      case 'shipwreck':
        s = ib(12, 113, 96, 8, 16, 'tc-f2') +
          '<g transform="rotate(-12 58 83)"><path class="tc-o tc-woodfill" d="M17 78 Q50 95 96 82 L88 105 Q52 113 27 101 Z"/><path class="tc-line" d="M29 91 Q56 99 88 91 M38 83 Q54 89 77 86"/>' +
          '<path class="tc-line" d="M61 79 L46 29"/><path class="tc-o tc-fa" d="M48 37 Q69 36 79 54 Q64 50 55 63 Z M49 48 Q37 52 34 68 Q46 63 53 68 Z" opacity=".85"/>' +
          '<path class="tc-line" d="M42 27 L72 36 M36 18 L74 28"/></g>' +
          '<path class="tc-line" d="M74 87 Q86 88 92 97 M86 98 Q92 106 83 109 M82 109 q-8 2 -6 -6 q5 -5 11 -1"/>' +
          '<path class="tc-o tc-fa" d="M23 111 q2 -13 11 -12 q8 4 1 12 Z M79 111 q4 -13 12 -10 q5 7 -2 10 Z"/>' +
          kelp(101, 113, 31, -3) + kelp(18, 112, 28, 3) + bubble(31, 67, 2.2, -25, .4) + bubble(86, 47, 2.5, -32, 1.4);
        break;
      case 'coral-nursery':
        s = ib(10, 113, 100, 7, 16, 'tc-f2') + '<ellipse cx="60" cy="109" rx="49" ry="8" class="tc-f1" opacity=".7"/>' +
          '<path class="tc-line" d="M17 108 H103 M17 77 H103 M29 77 V108 M50 77 V108 M72 77 V108 M93 77 V108"/>' +
          '<path class="tc-o tc-fa" d="M26 101 Q25 88 19 84 L22 80 L28 85 L31 73 L35 84 L43 80 L39 91 L34 101 Z"/>' +
          '<path class="tc-o tc-f2" d="M49 101 Q48 89 43 84 L47 80 L52 85 L57 77 L60 87 L68 83 L65 94 L60 101 Z"/>' +
          '<path class="tc-o tc-fa" d="M77 101 Q75 87 71 83 L74 79 L82 85 L86 72 L90 84 L98 82 L94 94 L90 101 Z"/>' +
          '<path class="tc-o tc-f2" d="M31 101 Q31 94 39 91 Q42 98 34 101 Z M56 101 Q57 95 64 93 Q65 99 59 101 Z M84 101 Q86 95 95 94 Q94 101 87 101 Z"/>' +
          '<path class="tc-pole" d="M100 88 V54"/><path class="tc-o tc-fa" d="M71 54 H101 V68 H71 L66 61 Z"/><path class="tc-line" d="M76 58 H96 M76 62 H91"/>' +
          bubble(36, 69, 2.2, -24, .3) + bubble(70, 68, 2.7, -28, 1.2) + bubble(93, 66, 2, -21, 2.1);
        break;
      case 'song-gallery':
        s = ib(13, 113, 92, 7, 16, 'tc-f2') +
          '<path class="tc-o tc-fa" d="M12 77 Q13 52 35 51 Q58 54 62 77 L54 79 Q51 61 35 61 Q21 62 20 79 Z"/>' +
          '<path class="tc-o tc-f2" d="M41 79 Q42 49 64 48 Q87 51 92 79 L84 81 Q81 59 64 58 Q49 59 49 81 Z"/>' +
          '<path class="tc-o tc-f1" d="M67 82 Q68 55 90 55 Q105 60 106 82 L99 84 Q95 67 86 66 Q76 66 75 84 Z"/>' +
          '<path class="tc-line" d="M20 78 V109 M39 79 V109 M49 81 V109 M70 82 V109 M89 84 V109 M100 84 V109 M15 94 H105"/>' +
          '<path class="tc-line-gold" d="M24 73 Q35 55 50 69 M46 76 Q64 51 80 72 M72 79 Q89 59 100 77" opacity=".8"/>' +
          '<circle cx="36" cy="45" r="4" class="tc-fg tc-anim-pulse"/><circle cx="66" cy="40" r="3.6" class="tc-fg tc-anim-pulse"/><circle cx="91" cy="49" r="3" class="tc-fg tc-anim-pulse"/>' +
          seaNote(15, 43, .55) + seaNote(104, 43, .48) + bubble(28, 62, 2, -20, .4) + bubble(79, 34, 2.3, -20, 1.3) +
          '<path class="tc-o tc-fa" d="M16 112 q3 -12 10 -10 q5 4 -1 10 Z M91 112 q3 -12 10 -10 q5 4 -1 10 Z"/>';
        break;
      case 'harbor-tavern':
        s = ib(13, 113, 94, 8, 17, 'tc-f2') +
          '<path class="tc-o tc-fa" d="M25 105 Q12 92 22 75 Q24 56 43 52 Q51 36 67 45 Q87 42 94 66 Q108 80 99 104 Q64 115 25 105 Z"/>' +
          '<path class="tc-o tc-f1" d="M32 103 Q23 91 34 78 Q37 63 51 60 Q59 48 68 54 Q84 54 87 72 Q96 83 91 103 Z"/>' +
          '<path class="tc-line" d="M36 82 Q50 62 66 57 M40 92 Q56 71 76 64 M55 102 Q69 82 82 78"/>' +
          archDoor(51, 109, 17, 25) + win(34, 85, 8, 8) + win(77, 86, 7, 8) +
          '<path class="tc-pole" d="M26 73 V49"/><path class="tc-o tc-fg tc-anim-sway" d="M19 52 H38 L34 60 L30 55 L26 61 L22 55 Z"/>' +
          '<path class="tc-pole" d="M89 72 V93"/><path class="tc-o tc-fg tc-anim-sway" d="M84 93 H94 V100 Q89 106 84 100 Z"/>' +
          '<path class="tc-o tc-fmetal" d="M67 86 H79 V96 Q73 101 67 96 Z M79 88 Q84 88 84 92 Q84 96 79 95"/>' +
          bubble(20, 66, 2.4, -25, .6) + bubble(96, 57, 2, -24, 1.6) + kelp(100, 112, 22, -2);
        break;
      case 'song-hall':
        s = ib(14, 113, 92, 8, 17, 'tc-f2') +
          '<path class="tc-o tc-fa" d="M16 96 Q18 64 60 28 Q102 64 104 96 Q82 88 60 89 Q38 88 16 96 Z"/>' +
          '<path class="tc-o tc-f1" d="M28 95 Q30 70 60 43 Q90 70 92 95 Q77 89 60 90 Q43 89 28 95 Z"/>' +
          '<path class="tc-line" d="M60 31 V89 M40 84 Q44 58 60 43 M80 84 Q76 58 60 43 M22 88 Q33 55 60 33 M98 88 Q87 55 60 33" opacity=".7"/>' +
          '<circle cx="60" cy="60" r="11" class="tc-o tc-glowfill tc-anim-pulse"/><path class="tc-line" d="M60 66 V80"/>' +
          '<path class="tc-o tc-fd" d="M49 109 V94 Q60 83 71 94 V109 Z"/>' +
          '<path class="tc-o tc-f2" d="M23 108 Q18 88 26 80 L24 67 L32 73 L37 57 L42 76 L51 73 L47 89 L45 108 Z M97 108 Q100 89 93 81 L98 67 L90 74 L86 59 L80 75 L73 74 L78 89 L77 108 Z"/>' +
          seaNote(20, 47, .58) + seaNote(103, 52, .5) + bubble(32, 55, 2.3, -24, .6) + bubble(88, 42, 2, -25, 1.4) + bubble(70, 75, 2.1, -20, 2.3);
        break;
      case 'coral-gate':
        s = ib(14, 113, 92, 8, 17, 'tc-f2') + ib(22, 105, 76, 6, 14, 'tc-f1') +
          '<path class="tc-o tc-fa" d="M18 107 Q12 85 25 80 L18 63 L29 67 L30 45 L40 64 L52 56 L49 76 Q52 92 44 107 Z"/>' +
          '<path class="tc-o tc-fa" d="M102 107 Q108 86 95 80 L102 63 L91 67 L90 45 L80 64 L68 56 L71 76 Q68 92 76 107 Z"/>' +
          '<path class="tc-o tc-fa" d="M30 57 Q33 26 60 21 Q87 26 90 57 Q76 47 60 51 Q44 47 30 57 Z"/>' +
          '<path class="tc-o tc-f1" d="M42 57 Q46 36 60 33 Q74 36 78 57 Q69 51 60 54 Q51 51 42 57 Z"/>' +
          '<circle cx="60" cy="57" r="8" class="tc-o tc-glowfill tc-anim-pulse"/>' +
          '<path class="tc-o tc-f2" d="M31 107 Q19 92 27 85 Q36 100 38 107 Z M89 107 Q101 92 93 85 Q84 100 82 107 Z"/>' +
          '<path class="tc-line" d="M28 80 L41 76 M32 70 L42 69 M92 80 L79 76 M88 70 L78 69 M48 107 V94 Q60 81 72 94 V107 Z" />' +
          '<path class="tc-o tc-fd" d="M50 107 V94 Q60 84 70 94 V107 Z"/>' +
          bubble(27, 53, 2.2, -23, .5) + bubble(92, 48, 2.5, -27, 1.4) + kelp(18, 112, 24, 3) + kelp(101, 112, 22, -3);
        break;
      default:
        s = ib(24, 111, 72, 30, 18, 'tc-f1') + '<path class="tc-o tc-fa" d="M14 83 Q20 60 60 60 Q100 60 106 83 Q84 78 60 80 Q36 78 14 83 Z"/>' + archDoor(51, 111, 18, 23) + bubble(36, 60, 2, -20, .5) + bubble(83, 54, 2, -20, 1.4);
    }
    return svgWrap(s);
  }

  function clockFace(cx, cy, r) {
    var ticks = '';
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6, r1 = r - 2.5, r2 = r - (i % 3 === 0 ? 6 : 4.5);
      ticks += '<path class="tc-clock-tick" d="M' + (cx + Math.cos(a) * r1).toFixed(1) + ' ' + (cy + Math.sin(a) * r1).toFixed(1) + ' L' + (cx + Math.cos(a) * r2).toFixed(1) + ' ' + (cy + Math.sin(a) * r2).toFixed(1) + '"/>';
    }
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" class="tc-o tc-fd"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 1.5) + '" fill="none" stroke="var(--tc-glow)" stroke-width="1.6" class="tc-anim-pulse"/>' + ticks +
      '<g class="tc-anim-hand" style="--tc-origin:' + cx + 'px ' + cy + 'px"><path class="tc-pole" d="M' + cx + ' ' + cy + ' V' + (cy - r * .55) + ' M' + cx + ' ' + cy + ' L' + (cx + r * .42) + ' ' + (cy + r * .15) + '"/></g>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="2.3" class="tc-fg"/>';
  }
  function floatBlock(x, y, s, rot, cls) {
    return '<g class="tc-anim-float" transform="translate(' + x + ' ' + y + ') rotate(' + (rot || 0) + ') scale(' + s + ')"><path class="tc-o ' + (cls || 'tc-f1') + '" d="M-12 5 L-5 -8 L9 -11 L17 1 L6 11 Z"/><path class="tc-line" d="M-12 5 L4 3 L17 1 M4 3 L6 11"/></g>';
  }
  function bookFly(x, y, s, rot) {
    return '<g class="tc-anim-float" transform="translate(' + x + ' ' + y + ') rotate(' + (rot || 0) + ') scale(' + s + ')"><path class="tc-o tc-fl" d="M-11 -7 L0 -10 L11 -7 L11 7 L0 4 L-11 7 Z"/><path class="tc-line" d="M0 -10 V4 M-8 -4 L-3 -5 M3 -5 L8 -4 M-8 0 L-3 -1"/></g>';
  }

  function chronoArt(art) {
    var s = '';
    switch (art) {
      case 'clock-tower':
        s = ib(10, 113, 100, 8, 18, 'tc-f2') + ib(14, 106, 28, 34, 14, 'tc-f1') + ib(78, 106, 28, 35, 14, 'tc-f1') +
          ib(40, 107, 40, 65, 16, 'tc-f1', 'tc-fl', 'tc-fd') + '<path class="tc-o tc-fa" d="M35 43 L60 15 L85 43 Z"/>' +
          '<rect x="34" y="40" width="52" height="6" rx="1" class="tc-o tc-fmetal"/>' + clockFace(60, 64, 13) +
          archDoor(52, 107, 16, 24, 'tc-fd') + win(22, 80, 6, 10) + win(91, 80, 6, 10) + win(48, 93, 5, 8) + win(67, 93, 5, 8) +
          gear(88, 70, 8, 8, 'tc-fmetal', { slow: true }) + '<path class="tc-pole" d="M60 15 V6"/><circle cx="60" cy="5" r="4" class="tc-glowfill tc-anim-pulse"/>' +
          '<path class="tc-line" d="M18 67 H30 M90 67 H102 M20 94 H30 M90 94 H101"/>' + flag(18, 52, 11, 10, 'tc-fa', 18) +
          '<path class="tc-anim-rift tc-rune-line" d="M35 55 l0 11 l4 -3 v6 M85 55 v11 l-4 -3 v6"/>';
        break;
      case 'end-pendulum':
        s = ib(26, 113, 68, 8, 16, 'tc-f2') + '<path class="tc-o tc-f1" d="M28 105 V72 Q28 51 41 42 H79 Q92 51 92 72 V105 Z" opacity=".5"/>' +
          '<circle cx="60" cy="43" r="31" fill="none" stroke="var(--tc-fmetal)" stroke-width="5" class="tc-o"/><circle cx="60" cy="43" r="25" fill="none" stroke="var(--tc-glow)" stroke-width="2" class="tc-anim-pulse"/>' +
          gear(60, 43, 21, 12, 'tc-fa', { slow: true }) + '<circle cx="60" cy="43" r="10" class="tc-o tc-fd"/>' +
          '<g class="tc-anim-pendulum" style="--tc-origin:60px 43px"><path class="tc-pole" d="M60 43 V88"/><circle cx="60" cy="92" r="9" class="tc-o tc-fg"/><path class="tc-line-gold" d="M54 92 Q60 86 66 92"/></g>' +
          '<g transform="rotate(-14 60 43)"><path class="tc-line-gold" d="M33 60 Q60 83 87 60 M31 23 Q60 4 89 23"/></g>' +
          floatBlock(16, 44, .65, -16, 'tc-f2') + floatBlock(105, 63, .55, 21, 'tc-f1') + floatBlock(102, 22, .42, 8, 'tc-fa') +
          '<circle cx="21" cy="25" r="2" class="tc-fg tc-anim-pulse"/><circle cx="96" cy="40" r="1.6" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-rune-line tc-anim-pulse" d="M34 104 h12 M45 99 v11 M74 104 h12 M80 99 v11"/>';
        break;
      case 'dust-corridor':
        s = ib(10, 113, 100, 7, 16, 'tc-f2') +
          '<rect x="20" y="48" width="13" height="58" class="tc-o tc-f1"/><rect x="87" y="53" width="13" height="53" class="tc-o tc-f1"/>' +
          '<path class="tc-o tc-f1" d="M17 48 L27 36 L36 48 Z M84 53 L93 43 L102 53 Z M33 54 Q44 34 60 38 Q76 34 88 54 L82 58 Q73 44 60 46 Q47 44 39 58 Z"/>' +
          '<path class="tc-o tc-fd" d="M49 110 V78 Q51 60 60 57 Q72 60 72 78 V110 Z"/><circle cx="60" cy="82" r="8" class="tc-glowfill tc-anim-pulse" opacity=".65"/>' +
          '<path class="tc-line" d="M26 68 H31 M24 80 H32 M26 92 H31 M94 73 H99 M92 86 H101 M94 98 H99 M38 108 h14 M68 108 h17"/>' +
          '<path class="tc-anim-dust" d="M42 65 l3 2 M78 53 l3 -2 M35 42 l3 2 M85 31 l2 2" stroke="var(--tc-glow)" stroke-width="2" stroke-linecap="round"/>' +
          '<circle cx="45" cy="76" r="1.4" class="tc-fg tc-anim-pulse"/><circle cx="81" cy="71" r="1.6" class="tc-fg tc-anim-pulse"/><circle cx="73" cy="41" r="1.2" class="tc-fg tc-anim-pulse"/>' +
          floatBlock(10, 90, .35, 14, 'tc-f2') + '<path class="tc-kelp-none" d="M0 0"/>';
        break;
      case 'engraver-post':
        s = ib(12, 113, 94, 8, 17, 'tc-f2') + ib(20, 105, 62, 34, 15, 'tc-f1') + '<path class="tc-o tc-f2" d="M18 74 L50 61 L84 74 L80 81 H22 Z"/>' +
          archDoor(33, 105, 17, 23) + win(57, 88, 8, 9) + win(70, 90, 6, 7) +
          '<rect x="78" y="57" width="25" height="47" rx="3" class="tc-o tc-f2" transform="rotate(5 90 80)"/>' +
          '<path class="tc-rune-line tc-anim-pulse" d="M83 68 h14 M85 74 l10 0 M85 79 l10 0 M84 84 l6 2 M84 91 l12 0 M83 97 l8 0"/>' +
          '<path class="tc-o tc-fmetal" d="M84 57 L88 25 L96 57 Z" transform="rotate(12 90 50)"/><path class="tc-pole" d="M92 25 V10"/>' +
          '<path class="tc-line" d="M20 100 h40 M20 105 h40 M20 107 h40"/>' + flag(22, 55, 13, 11, 'tc-fa', 18) +
          '<path class="tc-anim-spin tc-line-gold" d="M27 86 l4 4 l-4 4 l4 4" opacity=".7"/>' + floatBlock(102, 41, .38, 20, 'tc-fa');
        break;
      case 'reverse-arch':
        s = ib(10, 113, 100, 7, 16, 'tc-f2') + ib(22, 106, 20, 47, 13, 'tc-f1') + ib(78, 106, 20, 47, 13, 'tc-f1') +
          '<path class="tc-o tc-f2" d="M23 48 Q27 22 60 23 Q93 22 97 48 L86 54 Q82 36 60 36 Q38 36 34 54 Z"/>' +
          '<g class="tc-anim-spin" style="--tc-origin:60px 58px"><circle cx="60" cy="58" r="19" fill="none" stroke="var(--tc-fmetal)" stroke-width="3"/><circle cx="60" cy="58" r="13" fill="none" stroke="var(--tc-glow)" stroke-width="2"/><path class="tc-line" d="M60 40 V76 M42 58 H78 M48 46 L72 70 M72 46 L48 70"/></g>' +
          '<path class="tc-line-gold" d="M25 62 Q60 86 95 62 M26 68 Q60 92 94 68"/>' +
          '<path class="tc-o tc-fa" d="M23 72 Q61 94 99 72 L99 78 Q61 100 23 78 Z"/><path class="tc-line" d="M27 77 Q60 96 95 77"/>' +
          '<path class="tc-o tc-fg" d="M93 72 L110 65 L99 77 L109 87 Z"/><path class="tc-pole" d="M31 106 V86 M90 106 V86"/>' +
          '<path class="tc-rune-line" d="M27 92 h9 M84 92 h9"/><circle cx="60" cy="24" r="5" class="tc-fg tc-anim-pulse"/>' + flag(22, 34, 11, 10, 'tc-fa', 17);
        break;
      case 'rift-hunt':
        s = '<g class="tc-anim-float"><path class="tc-o tc-f1" d="M14 103 L27 81 L45 78 L55 66 L77 70 L89 84 L107 105 L80 113 L46 112 Z"/>' +
          '<path class="tc-line" d="M27 81 L44 96 L55 66 M44 96 L82 103 L77 70 M82 103 L107 105"/>' +
          '<path class="tc-o tc-fa" d="M29 78 L35 43 L43 65 L50 37 L56 68 L68 49 L63 78 Z"/>' +
          '<path class="tc-o tc-f2" d="M69 81 L81 61 L90 85 L79 97 Z"/><path class="tc-line-gold" d="M44 112 L44 93 M44 93 L86 73"/><path class="tc-o tc-fa" d="M83 73 L91 70 L86 79 Z"/></g>' +
          '<ellipse cx="62" cy="39" rx="18" ry="32" fill="var(--tc-rift)" stroke="var(--tc-glow)" stroke-width="2.5" class="tc-anim-rift"/>' +
          '<ellipse cx="62" cy="39" rx="8" ry="21" fill="var(--tc-glow)" opacity=".32" class="tc-anim-pulse"/>' +
          '<path class="tc-anim-rift tc-rune-line" d="M51 22 l5 8 l-5 7 l5 9 M73 27 l-4 7 l4 7 l-4 8"/>' +
          floatBlock(18, 48, .42, -20, 'tc-f2') + floatBlock(100, 54, .5, 16, 'tc-fa') + '<circle cx="29" cy="62" r="1.6" class="tc-fg tc-anim-pulse"/><circle cx="90" cy="31" r="2" class="tc-fg tc-anim-pulse"/>';
        break;
      case 'seal-sanctuary':
        s = ib(13, 113, 94, 8, 17, 'tc-f2') + ib(22, 106, 76, 9, 15, 'tc-f1') +
          '<path class="tc-o tc-f1" d="M28 97 Q24 54 60 39 Q96 54 92 97 Z"/><path class="tc-o tc-f2" d="M35 97 Q33 62 60 49 Q87 62 85 97 Z" opacity=".9"/>' +
          '<rect x="25" y="73" width="10" height="33" class="tc-o tc-f1"/><rect x="85" y="73" width="10" height="33" class="tc-o tc-f1"/>' +
          '<path class="tc-o tc-fd" d="M48 105 V86 Q60 74 72 86 V105 Z"/>' +
          '<g class="tc-anim-sway" style="--tc-origin:60px 40px"><path class="tc-pole" d="M60 39 V76"/><path class="tc-o tc-glowfill" d="M50 55 H70 L65 68 L70 81 H50 L55 68 Z"/><path class="tc-line" d="M53 58 H67 M56 76 H64"/></g>' +
          '<path class="tc-line-gold" d="M29 62 Q18 45 37 45 M91 62 Q102 45 83 45"/><path class="tc-pole" d="M24 100 V94 M96 100 V94"/>' +
          '<path class="tc-o tc-fa" d="M39 95 L36 82 L43 88 L47 78 L51 89 L58 83 L55 97 Z M80 95 L82 82 L75 88 L71 78 L67 89 L62 83 L65 97 Z"/>' +
          '<path class="tc-rune-line tc-anim-pulse" d="M41 69 h8 M72 69 h8 M60 34 v-8 M52 24 l8 6 l8 -6"/>' + floatBlock(16, 29, .38, -18, 'tc-fa') + floatBlock(104, 38, .42, 16, 'tc-f1');
        break;
      case 'tower-workshop':
        s = ib(10, 113, 100, 8, 17, 'tc-f2') + ib(19, 106, 72, 28, 16, 'tc-f1') + '<path class="tc-o tc-f2" d="M15 80 L30 61 H88 L98 80 Z"/>' +
          archDoor(26, 106, 17, 24) + win(51, 85, 10, 10) + win(70, 85, 8, 9) + win(86, 91, 6, 8) +
          ib(75, 65, 24, 31, 12, 'tc-f1') + '<path class="tc-o tc-fa" d="M71 35 L87 17 L103 35 Z"/>' + clockFace(87, 48, 8) +
          '<path class="tc-line" d="M18 98 H36 M58 101 H72"/><path class="tc-pole" d="M16 63 V45"/>' + gear(56, 103, 10, 8, 'tc-fmetal') + gear(93, 83, 7, 7, 'tc-fa', { reverse: true }) +
          '<path class="tc-o tc-woodfill" d="M48 106 L58 106 L54 94 Z"/><path class="tc-line" d="M60 106 l14 -18 M77 85 l5 5"/>' +
          floatBlock(13, 38, .34, -12, 'tc-f2') + flag(16, 48, 11, 10, 'tc-fa', 16);
        break;
      case 'scar-workshop':
        s = ib(10, 113, 101, 7, 16, 'tc-f2') + '<path class="tc-o tc-f1" d="M28 111 L22 72 L38 51 H84 L96 75 L91 111 Z"/>' +
          '<path class="tc-o tc-f2" d="M37 61 H84 L90 76 H32 Z"/>' +
          '<rect x="35" y="86" width="54" height="16" rx="2" class="tc-o tc-f2"/>' +
          '<path class="tc-rune-line tc-anim-pulse" d="M41 91 h8 l4 5 l-4 5 h-8 M56 92 v10 M64 91 l8 10 M72 91 l-8 10 M82 92 v9"/>' +
          '<g class="tc-anim-pendulum" style="--tc-origin:60px 32px"><path class="tc-pole" d="M68 28 L76 78"/><path class="tc-o tc-fmetal" d="M73 65 L83 69 L81 82 L70 80 Z"/></g>' +
          gear(28, 93, 11, 9, 'tc-fmetal') + '<path class="tc-anim-sparks tc-line-gold" d="M81 83 l10 -5 M83 89 l11 4 M76 88 l4 11"/>' +
          '<path class="tc-line" d="M56 111 V101 M66 111 V104 M50 111 h34"/>' + floatBlock(103, 44, .38, 18, 'tc-fa') + flag(28, 46, 11, 9, 'tc-fa', 16);
        break;
      case 'echo-pool':
        s = ib(9, 113, 102, 6, 15, 'tc-f2') + '<ellipse cx="60" cy="100" rx="49" ry="15" class="tc-o tc-f1"/><ellipse cx="60" cy="98" rx="42" ry="11" fill="var(--tc-water)" class="tc-o"/>' +
          '<ellipse cx="60" cy="97" rx="34" ry="8" fill="none" stroke="var(--tc-glow)" class="tc-anim-ripple"/><ellipse cx="60" cy="97" rx="21" ry="4.6" fill="none" stroke="var(--tc-glow)" class="tc-anim-ripple tc-delay-1"/>' +
          '<g class="tc-anim-float"><path class="tc-o tc-a" d="M56 92 L60 53 L66 92 Z" fill="var(--tc-fa)"/><path class="tc-o tc-fmetal" d="M63 92 L84 68 L68 98 Z"/></g>' +
          clockFace(45, 78, 10) + '<path class="tc-o tc-f1" d="M21 88 L27 68 L38 72 L33 94 Z M85 95 L91 77 L101 83 L98 103 Z"/>' +
          '<path class="tc-rune-line tc-anim-pulse" d="M24 79 l4 4 l-4 4 M95 88 l4 4 l-4 4"/>' +
          floatBlock(22, 42, .38, -17, 'tc-f2') + '<circle cx="97" cy="50" r="1.8" class="tc-fg tc-anim-pulse"/>' + bubble(37, 69, 2.2, -20, .4);
        break;
      case 'ruin-library':
        s = ib(11, 113, 98, 7, 16, 'tc-f2') + '<path class="tc-o tc-f1" d="M24 111 V48 L38 38 L61 46 L84 34 L98 55 V111 Z"/>' +
          '<path class="tc-o tc-f2" d="M18 54 L36 26 L66 37 L96 38 L104 62 L88 55 L58 52 L38 61 Z"/>' +
          '<path class="tc-line" d="M32 67 H91 M32 80 H91 M32 93 H91 M32 104 H91 M45 59 V110 M70 59 V110"/>' +
          '<path class="tc-o tc-fd" d="M33 70 h8 v8 h-8 Z M49 70 h17 v8 h-17 Z M74 70 h12 v8 h-12 Z M33 84 h8 v8 h-8 Z M47 84 h19 v8 h-19 Z M76 84 h12 v8 h-12 Z M33 97 h8 v7 h-8 Z M51 97 h17 v7 h-17 Z M75 97 h14 v7 h-14 Z"/>' +
          '<path class="tc-line-gold" d="M35 73 H40 M52 73 H63 M77 73 H84 M35 87 H40 M50 87 H63 M79 87 H85 M35 100 H40 M54 100 H65 M78 100 H86"/>' +
          '<path class="tc-o tc-fd" d="M65 111 V87 Q74 77 83 87 V111 Z"/>' +
          bookFly(18, 43, .7, -17) + bookFly(100, 44, .6, 15) + bookFly(55, 23, .52, 8) +
          '<circle cx="20" cy="67" r="1.5" class="tc-fg tc-anim-pulse"/><circle cx="102" cy="73" r="1.8" class="tc-fg tc-anim-pulse"/>' +
          '<path class="tc-line" d="M39 111 l9 -11 M62 112 l8 -11"/>';
        break;
      case 'time-inn':
        s = ib(12, 113, 96, 7, 16, 'tc-f2') + '<path class="tc-o tc-f1" d="M23 112 V67 L36 55 L47 61 L59 42 L74 55 L88 48 L100 68 V112 Z"/>' +
          '<path class="tc-o tc-f2" d="M18 67 L35 46 L47 51 L59 30 L74 45 L88 38 L104 68 L90 66 L78 56 L61 59 L45 74 Z"/>' +
          '<path class="tc-line" d="M28 77 H92 M28 98 H92"/><path class="tc-pole" d="M70 70 V108"/>' +
          archDoor(32, 112, 16, 23) + win(61, 74, 10, 11) + win(78, 76, 9, 10) + win(62, 98, 10, 9) + win(80, 99, 8, 8) +
          '<rect x="45" y="44" width="14" height="14" rx="3" class="tc-o tc-fd"/><g class="tc-anim-sway" style="--tc-origin:45px 58px"><path class="tc-pole" d="M45 58 V72"/><circle cx="45" cy="74" r="5" class="tc-o tc-fg"/></g>' +
          '<path class="tc-line-gold" d="M47 48 H57 L54 51 L57 54 H47 L50 51 Z"/>' +
          '<path class="tc-pole" d="M99 72 V87"/><path class="tc-o tc-fg tc-anim-sway" d="M95 87 H103 V94 Q99 99 95 94 Z"/>' +
          '<path class="tc-o tc-f3" d="M20 111 L24 99 L37 103 L33 113 Z"/>' + flag(22, 50, 11, 9, 'tc-fa', 16);
        break;
      case 'chrono-guild':
        s = ib(13, 113, 94, 7, 16, 'tc-f2') + ib(27, 108, 66, 22, 15, 'tc-f1') + '<path class="tc-o tc-f2" d="M20 94 Q32 61 60 48 Q88 61 100 94 Q82 86 60 88 Q38 86 20 94 Z"/>' +
          ib(49, 92, 22, 43, 11, 'tc-f1') + '<path class="tc-o tc-fa" d="M46 49 L60 26 L74 49 Z"/>' +
          archDoor(53, 108, 14, 21) + win(35, 95, 7, 9) + win(79, 95, 7, 9) +
          '<circle cx="60" cy="58" r="21" fill="none" stroke="var(--tc-fmetal)" stroke-width="2.6" class="tc-anim-spin"/>' +
          '<ellipse cx="60" cy="58" rx="29" ry="9" fill="none" stroke="var(--tc-glow)" stroke-width="2" class="tc-anim-spin" style="--tc-origin:60px 58px"/>' +
          '<ellipse cx="60" cy="58" rx="12" ry="28" fill="none" stroke="var(--tc-fa)" stroke-width="1.8" transform="rotate(-28 60 58)"/>' +
          star(60, 58, 9, 'tc-fg') + '<circle cx="60" cy="58" r="3" class="tc-fa"/>' +
          floatBlock(17, 46, .4, -15, 'tc-f2') + floatBlock(104, 56, .42, 20, 'tc-fa') + '<circle cx="27" cy="26" r="1.7" class="tc-fg tc-anim-pulse"/><circle cx="95" cy="28" r="2" class="tc-fg tc-anim-pulse"/>';
        break;
      case 'space-gate':
        s = ib(10, 113, 100, 8, 17, 'tc-f2') + ib(22, 106, 76, 8, 15, 'tc-f1') + ib(23, 99, 17, 43, 12, 'tc-f1') + ib(80, 99, 17, 43, 12, 'tc-f1') +
          '<path class="tc-o tc-fa" d="M26 55 L35 36 L51 44 L58 30 L69 44 L85 36 L94 55 L83 59 L74 49 L60 54 L48 49 L37 59 Z"/>' +
          '<ellipse cx="60" cy="73" rx="21" ry="31" fill="var(--tc-rift)" stroke="var(--tc-glow)" stroke-width="3.5" class="tc-o tc-anim-rift"/>' +
          '<ellipse cx="60" cy="73" rx="14" ry="24" fill="none" stroke="var(--tc-fa)" stroke-width="2" class="tc-anim-spin" style="--tc-origin:60px 73px"/>' +
          '<path class="tc-line-gold" d="M60 51 L64 65 L77 69 L64 75 L60 91 L55 76 L43 70 L55 65 Z" class="tc-anim-pulse"/>' +
          star(60, 72, 6, 'tc-fg') + '<path class="tc-line" d="M31 95 H41 M79 95 H89 M29 88 H39 M81 88 H91"/>' +
          '<path class="tc-o tc-f3" d="M38 113 Q31 101 41 96 Q49 102 48 113 Z M72 113 Q73 99 82 101 Q90 106 84 113 Z"/>' +
          floatBlock(12, 68, .45, -12, 'tc-f2') + floatBlock(110, 72, .4, 18, 'tc-fa') + '<circle cx="15" cy="39" r="1.6" class="tc-fg tc-anim-pulse"/><circle cx="105" cy="43" r="1.6" class="tc-fg tc-anim-pulse"/>';
        break;
      default:
        s = ib(24, 111, 72, 33, 18, 'tc-f1') + '<path class="tc-o tc-fa" d="M22 78 L60 42 L98 78 Z"/>' + clockFace(60, 79, 10) + archDoor(52, 111, 16, 22) + win(32, 92, 7, 7) + win(81, 92, 7, 7);
    }
    return svgWrap(s);
  }

  var ART = { eg: egArt, cn: cnArt, ind: indArt, tide: tideArt, chrono: chronoArt };
  function artSvg(building) {
    var fn = ART[building.faction];
    return fn ? fn(building.art) : svgWrap(ib(24, 111, 72, 30, 18, 'tc-f1') + archDoor(51, 111, 18, 23));
  }

  /* ── 16:9 场景底图：沙海 / 云山 / 工业 / 海底 / 时墟 ─────────────────── */
  function ringDiamond(s) {
    var cx = 800, cy = 497, rx = 735 * s, ry = 390 * s;
    return '<polygon points="' + cx + ',' + (cy - ry) + ' ' + (cx + rx) + ',' + cy + ' ' + cx + ',' + (cy + ry) + ' ' + (cx - rx) + ',' + cy + '"/>';
  }
  function bgGround(road, extra) {
    var rings = [0.94, 0.82, 0.70, 0.58, 0.46, 0.34, 0.22].map(function (s) { return ringDiamond(s); }).join('');
    return '<polygon points="800,105 1535,496 800,868 65,496" fill="var(--tc-ground)"/>' +
      '<polygon points="800,170 1420,496 800,797 180,496" fill="var(--tc-ground2)" opacity=".62"/>' +
      '<g fill="none" stroke="var(--tc-grid)" stroke-width="2.2" opacity=".34">' + rings + '</g>' +
      '<path d="M800 110 V860 M72 496 H1528" fill="none" stroke="var(--tc-grid)" stroke-width="1.6" opacity=".2"/>' +
      (road || '') + (extra || '');
  }
  function bgRoad(main) {
    if (main === false) return '';
    return '<path d="M800 862 C800 760 795 694 800 560 M800 734 C655 690 485 646 335 606 M800 734 C965 686 1140 630 1302 588" fill="none" stroke="var(--tc-road)" stroke-width="36" stroke-linecap="round" opacity=".32"/>' +
      '<path d="M800 862 C800 760 795 694 800 560 M800 734 C655 690 485 646 335 606 M800 734 C965 686 1140 630 1302 588" fill="none" stroke="var(--tc-glow)" stroke-width="2" stroke-dasharray="7 14" opacity=".28"/>';
  }
  function bgStars(list) {
    return list.map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="' + (p[3] || 'var(--tc-glow)') + '" opacity="' + (p[4] || '.6') + '"/>'; }).join('');
  }
  function bgCloud(x, y, s, opacity) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')" fill="var(--tc-cloud)" opacity="' + (opacity == null ? .17 : opacity) + '">' +
      '<ellipse cx="0" cy="0" rx="74" ry="19"/><ellipse cx="-44" cy="-10" rx="42" ry="24"/><ellipse cx="20" cy="-17" rx="55" ry="29"/><ellipse cx="70" cy="-5" rx="43" ry="19"/></g>';
  }
  function bgPalm(x, y, s, flip) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + (flip ? -s : s) + ' ' + s + ')" fill="none" stroke="var(--tc-ink)" stroke-linecap="round">' +
      '<path d="M0 0 C-7 -34 1 -62 15 -84" stroke-width="8"/><path d="M15 -84 Q-23 -115 -48 -86 Q-11 -95 15 -84" fill="var(--tc-bg-palm)" stroke="none"/>' +
      '<path d="M15 -84 Q54 -117 83 -87 Q47 -94 15 -84" fill="var(--tc-bg-palm)" stroke="none"/><path d="M15 -84 Q-8 -114 8 -131 Q10 -102 15 -84" fill="var(--tc-bg-palm)" stroke="none"/>' +
      '<path d="M15 -84 Q28 -118 57 -122 Q30 -100 15 -84" fill="var(--tc-bg-palm)" stroke="none"/><path d="M15 -84 Q44 -78 70 -57 Q36 -67 15 -84" fill="var(--tc-bg-palm)" stroke="none"/>' +
      '<circle cx="20" cy="-81" r="4" fill="var(--tc-fmetal)" stroke="none"/></g>';
  }
  function bgKelp(x, base, h, lean, w) {
    return '<path d="M' + x + ' ' + base + ' C' + (x - 18 + lean) + ' ' + (base - h * .3) + ' ' + (x + 18 - lean) + ' ' + (base - h * .58) + ' ' + (x + lean) + ' ' + (base - h) + '" fill="none" stroke="var(--tc-bg-kelp)" stroke-width="' + (w || 8) + '" stroke-linecap="round" opacity=".55"/>';
  }
  function bgFish(x, y, s, flip) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + (flip ? -s : s) + ' ' + s + ')" fill="var(--tc-far2)" opacity=".55"><path d="M0 0 Q18 -14 38 0 Q18 13 0 0 Z"/><path d="M0 0 L-15 -10 L-12 0 L-15 10 Z"/><circle cx="27" cy="-2" r="2" fill="var(--tc-ink)"/></g>';
  }

  function backdropSvg(townId) {
    var out = '';
    if (townId === 'eg') {
      out = '<circle cx="1260" cy="137" r="104" fill="var(--tc-glow)" opacity=".08"/><circle cx="1260" cy="137" r="67" fill="var(--tc-glow)" opacity=".14"/><circle cx="1260" cy="137" r="38" fill="var(--tc-glow)" opacity=".26"/>' +
        '<path d="M0 430 C225 359 338 394 512 426 C715 461 858 396 1090 415 C1295 434 1444 375 1600 415 L1600 900 L0 900 Z" fill="var(--tc-far)" opacity=".72"/>' +
        '<path d="M0 475 C240 433 408 454 600 466 C810 480 1020 424 1210 451 C1385 475 1500 447 1600 459 L1600 900 L0 900 Z" fill="var(--tc-far2)" opacity=".55"/>' +
        '<g opacity=".7"><polygon points="145,447 300,232 463,447" fill="var(--tc-far2)"/><polygon points="300,232 344,447 463,447" fill="var(--tc-far)" opacity=".7"/><polygon points="1290,432 1426,265 1568,432" fill="var(--tc-far2)"/><polygon points="1426,265 1460,432 1568,432" fill="var(--tc-far)" opacity=".7"/></g>' +
        '<g fill="none" stroke="var(--tc-glow)" stroke-width="2" opacity=".2"><path d="M300 232 L300 447 M1426 265 L1426 432"/></g>' +
        bgGround(bgRoad(), '') +
        '<path d="M60 505 C280 531 252 660 428 711 C565 751 637 822 878 875" fill="none" stroke="var(--tc-water)" stroke-width="78" opacity=".88"/>' +
        '<path d="M80 493 C290 530 263 650 444 700 C579 740 652 812 892 862" fill="none" stroke="var(--tc-glow)" stroke-width="3" opacity=".38"/>' +
        '<path d="M130 540 C270 560 300 630 378 678" fill="none" stroke="var(--tc-glow)" stroke-width="2" stroke-dasharray="10 15" opacity=".3"/>' +
        bgPalm(210, 430, .75) + bgPalm(1480, 462, .62, true) + bgPalm(1270, 468, .42, true) +
        '<g fill="none" stroke="var(--tc-glow)" stroke-width="2" opacity=".26"><path d="M380 145 l8 8 M370 156 l14 -14 M1160 205 l8 8 M1150 216 l14 -14 M1020 90 l6 6 M1014 98 l11 -11"/></g>' +
        '<path d="M0 690 Q80 640 160 690 T320 686" fill="none" stroke="var(--tc-fog)" stroke-width="18" opacity=".1"/>';
    } else if (townId === 'cn') {
      out = bgStars([[1130, 110, 2.2], [1210, 157, 1.6], [1292, 86, 1.3], [1018, 188, 2.1], [1380, 180, 1.5], [1460, 102, 1.8], [925, 142, 1.3], [1110, 63, 1.2]]) +
        '<g fill="none" stroke="var(--tc-fog)" stroke-width="1.4" opacity=".35"><path d="M1018 188 L1080 150 L1130 110 L1210 157 L1292 86 M1210 157 L1275 205 L1380 180"/></g>' +
        bgCloud(250, 170, 1.3, .15) + bgCloud(1300, 205, 1.05, .12) + bgCloud(720, 110, .8, .11) +
        '<path d="M0 450 L120 310 L230 402 L350 286 L470 410 L580 332 L690 452 L800 376 L930 450 L1060 316 L1170 398 L1290 273 L1405 401 L1510 320 L1600 427 V900 H0 Z" fill="var(--tc-far)" opacity=".58"/>' +
        '<path d="M0 485 Q210 427 400 470 T800 465 T1180 446 T1600 470 V900 H0 Z" fill="var(--tc-far2)" opacity=".68"/>' +
        bgGround(bgRoad(), '') +
        '<path d="M1225 438 C1350 500 1278 592 1406 657 C1495 703 1488 792 1600 835" fill="none" stroke="var(--tc-water)" stroke-width="64" opacity=".86"/>' +
        '<path d="M1235 431 C1358 492 1293 583 1418 647 C1506 692 1500 782 1600 822" fill="none" stroke="var(--tc-glow)" stroke-width="2.5" opacity=".34"/>' +
        '<g transform="rotate(-21 1372 692)"><rect x="1249" y="667" width="242" height="24" rx="3" fill="var(--tc-bg-wood)" stroke="var(--tc-ink)" stroke-width="2"/><path d="M1262 667 V691 M1284 667 V691 M1306 667 V691 M1328 667 V691 M1350 667 V691 M1372 667 V691 M1394 667 V691 M1416 667 V691 M1438 667 V691 M1460 667 V691 M1478 667 V691" stroke="var(--tc-ink)" stroke-width="2" opacity=".5"/><path d="M1250 657 H1490 M1250 701 H1490 M1258 657 V701 M1482 657 V701" fill="none" stroke="var(--tc-bg-wood)" stroke-width="4"/></g>' +
        '<g fill="none" stroke="var(--tc-fog)" stroke-width="16" opacity=".12"><path d="M0 690 Q210 640 400 686 T800 672 T1200 690 T1600 670"/><path d="M0 760 Q270 720 520 760 T1060 750 T1600 770"/></g>' +
        bgPine(160, 470, .75) + bgPine(1480, 500, .68, true);
    } else if (townId === 'ind') {
      out = '<circle cx="1180" cy="270" r="170" fill="var(--tc-bg-accent)" opacity=".07"/><circle cx="1180" cy="270" r="92" fill="var(--tc-bg-accent)" opacity=".1"/>' +
        '<g fill="var(--tc-far)" opacity=".78"><rect x="24" y="304" width="96" height="153"/><rect x="132" y="350" width="78" height="108"/><rect x="218" y="265" width="42" height="192"/><rect x="272" y="324" width="96" height="133"/><rect x="395" y="368" width="64" height="90"/><rect x="1270" y="315" width="112" height="142"/><rect x="1208" y="244" width="40" height="212"/><rect x="1390" y="286" width="56" height="172"/><rect x="1460" y="338" width="114" height="118"/></g>' +
        '<g fill="var(--tc-far2)" opacity=".72"><rect x="38" y="318" width="15" height="25"/><rect x="60" y="318" width="15" height="25"/><rect x="38" y="355" width="15" height="25"/><rect x="60" y="355" width="15" height="25"/><rect x="1324" y="330" width="17" height="26"/><rect x="1350" y="330" width="17" height="26"/><rect x="1324" y="370" width="17" height="26"/><rect x="1350" y="370" width="17" height="26"/></g>' +
        smoke(242, 253, 2.2, 1.4) + smoke(1228, 232, 1.9, 2.2) + smoke(1420, 275, 1.5, .7) +
        '<path d="M0 470 Q220 440 430 466 T860 452 T1260 466 T1600 447 V900 H0 Z" fill="var(--tc-far)" opacity=".48"/>' +
        bgGround(bgRoad(), '') +
        '<g fill="none" stroke="var(--tc-rail)" stroke-width="5" opacity=".58"><path d="M798 904 C770 760 700 640 592 532"/><path d="M806 904 C812 780 850 654 928 552"/><path d="M782 904 C700 806 556 722 420 676"/><path d="M830 904 C936 806 1076 702 1230 652"/></g>' +
        '<g fill="none" stroke="var(--tc-bg-wood)" stroke-width="9" opacity=".38"><path d="M798 904 C770 760 700 640 592 532" stroke-dasharray="3 20"/><path d="M806 904 C812 780 850 654 928 552" stroke-dasharray="3 20"/></g>' +
        '<g fill="none" stroke="var(--tc-bg-accent)" stroke-width="3" opacity=".22"><path d="M43 446 H208 V421 H331 V455 H470"/><path d="M1220 447 H1362 V418 H1500"/><circle cx="208" cy="446" r="8"/><circle cx="1362" cy="447" r="8"/></g>' +
        '<g opacity=".25" fill="none" stroke="var(--tc-fog)" stroke-width="2"><circle cx="118" cy="510" r="29"/><circle cx="118" cy="510" r="17"/><circle cx="1445" cy="545" r="24"/><circle cx="1445" cy="545" r="13"/></g>';
    } else if (townId === 'tide') {
      out = '<g fill="var(--tc-glow)" opacity=".055"><polygon points="440,0 520,0 300,900 80,900"/><polygon points="720,0 780,0 720,900 570,900"/><polygon points="980,0 1040,0 1220,900 1090,900"/><polygon points="1280,0 1340,0 1600,900 1460,900"/></g>' +
        '<g fill="none" stroke="var(--tc-bg-kelp)" stroke-width="10" opacity=".55">' +
        '<path d="M50 900 C95 760 20 660 74 532 C96 476 55 414 82 360"/><path d="M112 900 C140 790 80 680 148 610 C170 575 138 505 168 452"/>' +
        '<path d="M1500 900 C1456 770 1530 654 1486 543 C1460 478 1510 422 1480 355"/><path d="M1568 900 C1520 798 1584 704 1550 624 C1526 566 1568 512 1540 460"/></g>' +
        bgFish(1120, 195, 1.0) + bgFish(1210, 235, .65, true) + bgFish(296, 222, .72) + bgFish(1330, 156, .45, true) + bgFish(205, 300, .55) +
        '<g fill="none" stroke="var(--tc-glow)" stroke-width="2" opacity=".37"><circle cx="240" cy="210" r="22"/><circle cx="262" cy="188" r="14"/><circle cx="221" cy="180" r="9"/><circle cx="1350" cy="264" r="18"/><circle cx="1372" cy="240" r="10"/></g>' +
        '<path d="M0 455 Q160 360 350 408 Q520 300 760 390 Q980 290 1210 388 Q1400 330 1600 432 V900 H0 Z" fill="var(--tc-far)" opacity=".55"/>' +
        '<path d="M0 515 Q220 440 420 490 Q630 410 860 480 Q1080 430 1300 492 Q1460 460 1600 500 V900 H0 Z" fill="var(--tc-far2)" opacity=".6"/>' +
        bgGround(bgRoad(false), '') +
        '<g fill="var(--tc-bg-accent)" opacity=".38"><path d="M48 592 Q70 545 88 586 L108 538 L122 581 L138 548 L157 598 Q100 613 48 592 Z"/><path d="M1410 594 Q1444 544 1462 584 L1488 538 L1502 579 L1530 536 L1548 600 Q1478 612 1410 594 Z"/></g>' +
        '<g fill="none" stroke="var(--tc-glow)" stroke-width="2" opacity=".36"><path d="M256 344 Q284 374 314 344 Q348 379 390 344"/><path d="M1210 334 Q1239 363 1272 333 Q1300 361 1334 332"/></g>' +
        bubble(340, 550, 8, -100, .4) + bubble(356, 610, 4, -80, 1.5) + bubble(1320, 548, 6, -90, 1) + bubble(1294, 588, 3, -70, 2.2) + bubble(270, 300, 4, -60, 1.2);
    } else {
      out = bgStars([[142, 111, 2.4], [268, 182, 1.4], [392, 90, 1.9], [590, 148, 1.3], [1018, 88, 2], [1110, 154, 1.4], [1238, 102, 2.5], [1440, 173, 1.6], [1494, 98, 1.6], [88, 293, 1.4], [1512, 307, 2], [658, 215, 1.4], [916, 218, 1.2], [72, 540, 1.5], [1536, 700, 1.5]]) +
        '<g fill="none" stroke="var(--tc-fog)" opacity=".19">' +
        '<circle cx="800" cy="435" r="333" stroke-width="3"/><circle cx="800" cy="435" r="292" stroke-width="1.2"/><circle cx="800" cy="435" r="247" stroke-width="2" stroke-dasharray="3 15"/><circle cx="800" cy="435" r="215" stroke-width="1.2"/>' +
        '<path d="M800 102 V768 M467 435 H1133 M564 199 L1036 671 M1036 199 L564 671" stroke-width="2"/></g>' +
        '<g fill="none" stroke="var(--tc-glow)" opacity=".34" stroke-width="3" stroke-linecap="round"><path d="M800 435 L650 285"/><path d="M800 435 L920 370"/><circle cx="800" cy="435" r="12" fill="var(--tc-glow)" opacity=".55"/></g>' +
        '<path d="M1224 240 L1254 271 L1236 284 L1258 316 L1221 303 L1203 333 L1188 299 L1155 284 L1188 264 L1193 229 L1220 251 Z" fill="var(--tc-rift)" stroke="var(--tc-glow)" stroke-width="2.4" class="tc-anim-rift" opacity=".8"/>' +
        '<path d="M312 310 L343 331 L318 348 L333 382 L298 359 L275 376 L285 340 L258 318 L295 311 L312 280 Z" fill="var(--tc-rift)" stroke="var(--tc-fa)" stroke-width="2" class="tc-anim-rift" opacity=".6"/>' +
        '<g opacity=".42"><path d="M81 760 L105 706 L135 732 L154 793 L117 820 Z" fill="var(--tc-far)"/><path d="M1475 421 L1502 365 L1530 397 L1549 452 L1510 471 Z" fill="var(--tc-far)"/><path d="M1301 109 L1318 76 L1340 99 L1338 128 L1312 137 Z" fill="var(--tc-far2)"/></g>' +
        '<path d="M0 470 Q210 430 420 465 T850 450 T1280 463 T1600 444 V900 H0 Z" fill="var(--tc-far)" opacity=".33"/>' +
        bgGround(bgRoad(), '') +
        floatBlock(141, 172, .8, -22, 'tc-far2') + floatBlock(1432, 258, .65, 15, 'tc-far') + floatBlock(1092, 224, .45, 13, 'tc-far2') + floatBlock(270, 421, .42, 8, 'tc-far') +
        '<g fill="none" stroke="var(--tc-glow)" stroke-width="2" opacity=".28"><path d="M420 660 l25 -24 l9 19 M1178 659 l22 20 l3 -20 M165 536 l20 7 l-6 18"/></g>';
    }
    return '<svg class="tc-backdrop" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' + out + '</svg>';
  }
  function bgPine(x, y, s, flip) {
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + (flip ? -s : s) + ' ' + s + ')" fill="var(--tc-ink)" opacity=".62">' +
      '<path d="M0 0 V-18" stroke="var(--tc-ink)" stroke-width="7"/><path d="M0 -108 L-28 -65 H-16 L-38 -30 H-20 L-47 0 H47 L20 0 L38 -30 H16 L28 -65 Z"/></g>';
  }

  /* ── 浮层 HTML 拼装 ────────────────────────────────────────────────── */
  function resBarHtml(project) {
    return '<div class="tc-resbar" role="group" aria-label="资源">' + C.RESOURCE_DEFS.map(function (r) {
      return '<span class="tc-res tc-res--' + r.key + '" title="' + esc(r.name) + '"><span class="tc-res-mark">' + (RES_MARK[r.key] || r.short) + '</span><span class="tc-res-name">' + esc(r.name) + '</span><b class="tc-res-val">' + fmt(project.resources[r.key]) + '</b></span>';
    }).join('') + '</div>';
  }
  function hudHtml(inst) {
    var project = inst.project, wi = greenWeek(project);
    return '<header class="tc-hud">' +
      '<div class="tc-hud-left"><div class="tc-brand"><span class="tc-brand-seal">五城</span><span class="tc-brand-copy"><b>宏图 · 五城城镇</b><small>TIDE COURTS</small></span></div>' + resBarHtml(project) + '</div>' +
      '<div class="tc-hud-right"><div class="tc-daybox" title="游戏日只来自 project.day；周产只由 game-day 计算"><span class="tc-day-main">第 <b>' + fmt(wi.day) + '</b> 日</span><span class="tc-day-sub">第 ' + fmt(wi.week) + ' 周 · 周' + wi.dayOfWeek + ' · 下次周产第 ' + wi.nextWeekDay + ' 日</span></div>' +
      '<button type="button" class="tc-close" data-tc-action="close" aria-label="返回世界" title="关闭城镇浮层并返回世界">✕ <span>返回世界</span></button></div></header>';
  }
  function travelHtml(inst) {
    var project = inst.project, ui = inst.ui, day = nowDay(project);
    var visibleIds = C.TOWN_IDS.filter(function (id) {
      if (id === ui.townId) return true;
      var st = project.courts[id] || {};
      var occupied = id === project.faction || !!st.owned || (Array.isArray(project.ownedTowns) && project.ownedTowns.indexOf(id) >= 0) || (Array.isArray(st.built) && st.built.length > 0) || (project.player && project.player.townId === id);
      if (occupied) return true;
      return C.TOWNS[id].buildings.some(function (b) { var bs = C.getBuildingState(project, id, b.id, day); return bs.canUpgrade; });
    });
    return '<nav class="tc-travel" aria-label="已占领或可营造的城镇">' + visibleIds.map(function (id) {
      var t = C.TOWNS[id], info = C.FACTION_INFO[id], on = id === ui.townId;
      return '<button type="button" class="tc-tab' + (on ? ' is-active' : '') + '" data-tc-action="town" data-town="' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '" style="--tc-tab-accent:' + esc(info.accent) + '" title="前往' + esc(t.factionName) + ' · ' + esc(t.name) + '">' +
        '<span class="tc-tab-emblem">' + esc(info.emblem || '✦') + '</span><span class="tc-tab-copy"><small>' + esc(info.name) + '</small><b>' + esc(t.name) + '</b></span></button>';
    }).join('') + '</nav>';
  }
  function statusText(bs) {
    if (bs.status === 'unbuilt') return '未建造';
    if (bs.status === 'building') return '营造中';
    if (bs.status === 'built') return 'Lv.' + bs.level + ' · 已满级';
    return 'Lv.' + bs.level + ' · 可升级';
  }
  function statusBadge(bs) { return '<span class="tc-status tc-status--' + bs.status + '">' + esc(statusText(bs)) + '</span>'; }
  function typeName(b) { return TYPE_LABEL[b.type] || b.type; }
  function noticeHtml(inst) {
    var n = inst.ui.notice;
    if (!n) return '';
    return '<div class="tc-notice tc-notice--' + (n.kind === 'ok' ? 'ok' : 'err') + '" role="status" aria-live="polite"><span class="tc-notice-mark">' + (n.kind === 'ok' ? '✓' : '!') + '</span><span class="tc-notice-text">' + esc(n.text) + '</span><button type="button" class="tc-notice-x" data-tc-action="dismiss-notice" aria-label="关闭提示">×</button></div>';
  }

  function sceneHtml(inst) {
    var project = inst.project, ui = inst.ui, town = C.TOWNS[ui.townId], st = project.courts[ui.townId], day = nowDay(project);
    var buildings = town.buildings.map(function (b) {
      var bs = C.getBuildingState(project, town.id, b.id, day);
      var label = b.name + '，' + typeName(b) + '，' + statusText(bs) + '，点击查看';
      var mark = bs.status === 'unbuilt' ? '＋' : (bs.status === 'upgradable' ? '↑' : (bs.status === 'building' ? '…' : '✓'));
      return '<button type="button" class="tc-bld tc-bld--' + bs.status + (ui.selectedId === b.id ? ' is-selected' : '') + '" data-tc-action="building" data-building-id="' + esc(b.id) + '" aria-pressed="' + (ui.selectedId === b.id ? 'true' : 'false') + '" aria-label="' + esc(label) + '" title="' + esc(b.name + ' · ' + statusText(bs)) + '" style="--tc-x:' + (b.x * 100).toFixed(2) + '%;--tc-y:' + (b.y * 100).toFixed(2) + '%;--tc-bcolor:' + esc(b.color) + ';--tc-z:' + Math.round(12 + b.y * 88) + '">' +
        '<span class="tc-bld-art" aria-hidden="true">' + artSvg(b) + '</span>' +
        '<span class="tc-bld-mark" aria-hidden="true">' + mark + '</span>' +
        '<span class="tc-bld-tag"><span class="tc-bld-name">' + esc(b.name) + '</span><span class="tc-bld-meta">' + esc(statusText(bs)) + '</span></span>' +
        '</button>';
    }).join('');
    var controls = '';
    if (town.id === 'tide') {
      var high = ui.tide === 'high';
      controls += '<button type="button" class="tc-modebtn tc-modebtn--tide" data-tc-action="toggle-tide" aria-pressed="' + (high ? 'false' : 'true') + '" title="切换珊瑚礁堡城的潮位（只改变场景外观）"><span class="tc-mode-orb" aria-hidden="true"></span><span class="tc-mode-copy"><b>' + (high ? '退潮' : '涨潮') + '</b><small>当前：' + (high ? '涨潮' : '退潮') + '</small></span></button>';
    }
    if (town.id === 'chrono') {
      var flow = ui.chrono === 'flow';
      controls += '<button type="button" class="tc-modebtn tc-modebtn--chrono" data-tc-action="toggle-chrono" aria-pressed="' + (flow ? 'false' : 'true') + '" title="封时 / 流时：暂停或恢复时墟的流动动画"><span class="tc-mode-orb" aria-hidden="true"></span><span class="tc-mode-copy"><b>' + (flow ? '封时' : '流时') + '</b><small>当前：' + (flow ? '流时' : '封时') + '</small></span></button>';
    }
    var built = town.buildings.filter(function (b) { return (st.levels[b.id] || 0) > 0; }).length;
    return '<div class="tc-scene tc-scene--' + town.id + '" data-faction="' + town.id + '" data-tide="' + ui.tide + '" data-chrono="' + ui.chrono + '">' +
      backdropSvg(town.id) +
      '<div class="tc-ambient" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      (town.id === 'tide' ? '<div class="tc-tide-sheet" aria-hidden="true"><span class="tc-tide-crest"></span></div>' : '') +
      (town.id === 'chrono' ? '<div class="tc-frost" aria-hidden="true"></div>' : '') +
      '<div class="tc-buildings">' + buildings + '</div>' +
      '<div class="tc-caption"><span class="tc-caption-kicker"><i>' + esc(town.emblem || C.FACTION_INFO[town.id].emblem || '✦') + '</i>' + esc(town.factionName) + ' · ' + esc(town.theme) + '</span><h1>' + esc(town.name) + '</h1><p>' + esc(town.tagline) + '</p></div>' +
      '<div class="tc-scene-controls">' + controls + '</div>' +
      '<div class="tc-scene-hint"><span class="tc-hint-dot"></span>点击建筑 · 已建成 ' + built + ' / ' + town.buildings.length + '</div>' +
      '</div>';
  }

  function costRowHtml(project, cost) {
    if (!cost) return '';
    var keys = C.RESOURCE_KEYS.filter(function (k) { return num(cost[k]) > 0; });
    if (!keys.length) return '<div class="tc-costrow"><span class="tc-free">无需资源</span></div>';
    return '<div class="tc-costrow" aria-label="所需资源">' + keys.map(function (k) {
      var need = num(cost[k]), have = num(project.resources[k]), short = have < need;
      return '<span class="tc-cost' + (short ? ' is-short' : '') + '" title="现有 ' + fmt(have) + '"><i>' + (RES_MARK[k] || k) + '</i><b>' + fmt(need) + '</b>' + (short ? '<em>差 ' + fmt(need - have) + '</em>' : '') + '</span>';
    }).join('') + '</div>';
  }

  function upgradeSectionHtml(inst, b, bs) {
    var project = inst.project, townId = inst.ui.townId;
    var isRecruit = b.type === 'recruit';
    var h = '<section class="tc-card tc-buildcard" aria-label="营造与升级">';
    if (bs.level <= 0) {
      h += '<div class="tc-buildline"><div><small>' + esc(typeName(b)) + ' · 初始 Lv.1</small><h3>' + (bs.canBuild ? '可以营造' : '暂不可营造') + '</h3></div>' + statusBadge(bs) + '</div>';
      h += '<div class="tc-effect">' + (isRecruit ? '建成后解锁「' + esc(bs.unit ? bs.unit.name : '') + '」，每周为库存补充 <b>' + b.weeklyBase + '</b>（上限 ' + b.stockCap + '）' : esc(b.function)) + '</div>';
      h += '<div class="tc-req"><span>解锁条件</span><b>' + esc(C.unlockRequirementText(townId, b.id)) + '</b></div>';
      h += costRowHtml(project, b.cost);
      if (bs.buildReason) h += '<p class="tc-reason">' + esc(bs.buildReason) + '</p>';
      h += '<button type="button" class="tc-btn tc-btn--primary tc-btn--wide" data-tc-action="build"' + (bs.canBuild ? '' : ' disabled') + '>' + (bs.canBuild ? '营造「' + esc(b.name) + '」' : '暂不可营造') + '</button>';
    } else if (bs.level < b.maxLevel) {
      var next = bs.level + 1;
      h += '<div class="tc-buildline"><div><small>当前 Lv.' + bs.level + ' → Lv.' + next + '</small><h3>升级营造</h3></div>' + statusBadge(bs) + '</div>';
      if (isRecruit) h += '<div class="tc-effect">周产 <b>' + bs.weeklyProduction + '</b> → <b class="tc-up">' + C.yieldForLevel(b, next) + '</b> · 库存上限 ' + b.stockCap + '</div>';
      else if (b.type === 'hall') h += '<div class="tc-effect">主殿等级 <b>' + bs.level + '</b> → <b class="tc-up">' + next + '</b>；高阶兵种建筑将逐步开放。</div>';
      else h += '<div class="tc-effect">建筑等级 <b>' + bs.level + '</b> → <b class="tc-up">' + next + '</b>，继续强化：' + esc(b.function) + '</div>';
      h += costRowHtml(project, bs.upgradeCost);
      if (bs.upgradeReason) h += '<p class="tc-reason">' + esc(bs.upgradeReason) + '</p>';
      h += '<button type="button" class="tc-btn tc-btn--primary tc-btn--wide" data-tc-action="upgrade"' + (bs.canUpgrade ? '' : ' disabled') + '>' + (bs.canUpgrade ? '升级至 Lv.' + next : '暂不可升级') + '</button>';
    } else {
      h += '<div class="tc-buildline"><div><small>建筑等级</small><h3>Lv.' + bs.level + ' · 已满级</h3></div>' + statusBadge(bs) + '</div>';
      h += '<div class="tc-effect">' + (isRecruit ? '每周产出 <b>' + bs.weeklyProduction + '</b> · 库存上限 ' + b.stockCap : esc(b.function)) + '</div>';
    }
    return h + '</section>';
  }

  function recruitListHtml(inst) {
    var project = inst.project, townId = inst.ui.townId, town = C.TOWNS[townId], day = nowDay(project), st = project.courts[townId];
    var selected = inst.ui.selectedId;
    var selDef = selected ? C.getBuildingDef(townId, selected) : null;
    var rows = town.units.map(function (unit, i) {
      var info = C.getRecruitInfo(project, townId, i, day);
      var bs = info.building, unlocked = info.unlocked;
      var isCurrent = selDef && selDef.type === 'recruit' && selDef.unitIndex === i;
      var lockReason = '';
      if (!unlocked) lockReason = bs.unlockReason || ('需先营造「' + bs.name + '」');
      else if (info.maxRecruitable <= 0) lockReason = info.reason || C.getRecruitReason(project, townId, i, 1, day);
      var canOne = unlocked && info.maxRecruitable >= 1;
      var lv = unit.levels[0] || {};
      return '<article class="tc-unitrow ' + (unlocked ? 'is-unlocked' : 'is-locked') + (isCurrent ? ' is-current' : '') + '">' +
        '<div class="tc-unit-head"><span class="tc-unit-index">' + UNIT_NUM[i] + '</span><div class="tc-unit-title"><b>' + esc(unit.name) + '</b><small>' + esc(unit.tier) + ' · ' + esc(unit.role) + '</small></div><span class="tc-chip ' + (unlocked ? 'is-on' : 'is-off') + '">' + (unlocked ? '已解锁' : '未解锁') + '</span></div>' +
        '<div class="tc-unit-stats"><span><small>兵源库存</small><b>' + info.stock + ' / ' + info.stockCap + '</b></span><span><small>每周产出</small><b>' + (unlocked ? '+' + info.weekly : '—') + '</b></span><span><small>征募单价</small><b>' + esc(C.costText(info.cost)) + '</b></span></div>' +
        '<div class="tc-unit-meta"><span>' + esc(bs.name) + (info.level > 1 ? ' Lv.' + info.level : '') + '</span><span>生命 ' + lv.hp + ' · 攻 ' + lv.atk + ' · 防 ' + lv.def + ' · 速 ' + lv.spd + '</span></div>' +
        (lockReason ? '<p class="tc-reason">' + esc(lockReason) + '</p>' : '') +
        '<div class="tc-unit-actions"><button type="button" class="tc-btn tc-btn--small tc-btn--primary" data-tc-action="recruit" data-unit="' + i + '" data-count="1"' + (canOne ? '' : ' disabled') + ' aria-label="征募 ' + esc(unit.name) + ' 一个">征募 +1</button>' +
        '<button type="button" class="tc-btn tc-btn--small" data-tc-action="recruit" data-unit="' + i + '" data-count="max"' + (canOne ? '' : ' disabled') + ' aria-label="征募 ' + esc(unit.name) + ' 最大数量">最大 ×' + info.maxRecruitable + '</button>' +
        '<span class="tc-unit-army">在军 ' + fmt(project.counts[i]) + ' · 驻军 ' + fmt(st.garrison[i]) + '</span></div></article>';
    }).join('');
    return '<section class="tc-section tc-recruits"><div class="tc-sectionhead"><div><small>RECRUITMENT</small><h3>七兵种征募</h3></div><span class="tc-sectioncount">' + town.units.length + ' 兵种</span></div>' +
      '<p class="tc-section-note">每座征募建筑独占一个兵种。已解锁的兵种可在此直接征募；新兵进入<b>本城驻军</b>，不会直接进入英雄的 project.counts。</p>' +
      '<div class="tc-unitlist">' + rows + '</div></section>';
  }

  function transferHtml(inst) {
    var project = inst.project, townId = inst.ui.townId, town = C.TOWNS[townId], st = project.courts[townId];
    var atTown = C.isHeroAtTown(project, townId);
    var heroTotal = sum(project.counts), garrisonTotal = sum(st.garrison);
    var rows = town.units.map(function (unit, i) {
      var hc = num(project.counts[i]), gc = num(st.garrison[i]);
      var canIn = atTown && gc > 0, canOut = atTown && hc > 0;
      return '<div class="tc-transfer-row"><div class="tc-transfer-name"><b>' + esc(unit.name) + '</b><small>军团 <em>' + fmt(hc) + '</em> · 驻军 <em>' + fmt(gc) + '</em></small></div>' +
        '<div class="tc-transfer-actions">' +
        '<button type="button" class="tc-btn tc-btn--tiny" data-tc-action="transfer" data-dir="toHero" data-unit="' + i + '" data-count="1"' + (canIn ? '' : ' disabled') + ' title="从本城驻军调 1 个' + esc(unit.name) + '到英雄军团">入军 +1</button>' +
        '<button type="button" class="tc-btn tc-btn--tiny" data-tc-action="transfer" data-dir="toHero" data-unit="' + i + '" data-count="all"' + (canIn ? '' : ' disabled') + ' title="把本城驻军中的' + esc(unit.name) + '全部调入英雄军团">入军全部</button>' +
        '<button type="button" class="tc-btn tc-btn--tiny" data-tc-action="transfer" data-dir="toTown" data-unit="' + i + '" data-count="1"' + (canOut ? '' : ' disabled') + ' title="把英雄军团里的 1 个' + esc(unit.name) + '存回本城驻军">归城 +1</button>' +
        '<button type="button" class="tc-btn tc-btn--tiny" data-tc-action="transfer" data-dir="toTown" data-unit="' + i + '" data-count="all"' + (canOut ? '' : ' disabled') + ' title="把英雄军团里的' + esc(unit.name) + '全部存回本城驻军">归城全部</button>' +
        '</div></div>';
    }).join('');
    return '<section class="tc-card tc-transfer" aria-label="军团调拨"><div class="tc-sectionhead"><div><small>ARMY TRANSFER</small><h3>军团调拨</h3></div><span class="tc-chip ' + (atTown ? 'is-on' : 'is-off') + '">' + (atTown ? '英雄在本城' : '英雄在外') + '</span></div>' +
      '<p class="tc-transfer-hint' + (atTown ? '' : ' is-warn') + '">' + (atTown ? '英雄必须在本城驻军，才可把驻军调入军团，或把军团存回城镇。' : '英雄必须返回此城驻军，才能调拨兵力。') + '</p>' +
      (!atTown && inst.opts.allowStation !== false ? '<button type="button" class="tc-btn tc-btn--primary tc-btn--wide" data-tc-action="station">返回王城/驻军</button>' : '') +
      '<div class="tc-transfer-totals"><span>英雄军团 <b>' + fmt(heroTotal) + '</b></span><span>本城驻军 <b>' + fmt(garrisonTotal) + '</b></span></div>' +
      '<div class="tc-transfer-list">' + rows + '</div></section>';
  }

  function heroCardHtml(inst) {
    var project = inst.project, townId = inst.ui.townId, town = C.TOWNS[townId];
    var hero = heroById(project.heroId);
    var heroName = hero ? hero.name : (project.heroId || '无名英雄');
    var role = hero ? [hero.role, hero.specialty].filter(Boolean).join(' · ') : '当前主将';
    var atTown = C.isHeroAtTown(project, townId);
    return '<section class="tc-card tc-herocard"><div class="tc-hero-current"><div class="tc-hero-avatar tc-hero-avatar--lg"><span>' + esc(heroName.slice(0, 1)) + '</span><i>' + esc(town.emblem || '◈') + '</i></div>' +
      '<div class="tc-hero-current-info"><small>当前主将 · 英雄军团</small><h3>' + esc(heroName) + '</h3><p>' + esc(role) + '</p></div>' +
      '<div class="tc-hero-total"><b>' + fmt(sum(project.counts)) + '</b><small>随军总兵力</small></div></div>' +
      '<div class="tc-locline"><span class="tc-chip ' + (atTown ? 'is-on' : 'is-off') + '">' + (atTown ? '英雄正驻本城 · 可调拨' : '英雄正在远征 · 需回城') + '</span>' + (!atTown ? (inst.opts.allowStation !== false ? '<button type="button" class="tc-btn tc-btn--small tc-btn--primary" data-tc-action="station">返回王城/驻军</button>' : '<span class="tc-hint">回到大世界地图上的城池格，按 E 进入本城后才可调拨驻军。</span>') : '<span class="tc-hint">英雄军团与驻军分别存放在 project.counts 与 town.garrison。</span>') + '</div>' +
      '</section>';
  }

  function overviewHtml(inst) {
    var project = inst.project, townId = inst.ui.townId, town = C.TOWNS[townId], st = project.courts[townId], day = nowDay(project), wi = C.weekInfo(day);
    var built = town.buildings.filter(function (b) { return (st.levels[b.id] || 0) > 0; }).length;
    var garrisonTotal = sum(st.garrison);
    var groups = {}, actionableCount = 0;
    town.buildings.forEach(function (b) {
      var bs = C.getBuildingState(project, townId, b.id, day);
      if (!(bs.canBuild || bs.canUpgrade)) return;
      var actionLabel = bs.canBuild ? '可建造' : ('可升级至 Lv.' + (bs.level + 1));
      var cost = bs.canBuild ? bs.buildCost : bs.upgradeCost;
      var detail = b.name + ' · ' + typeName(b) + '\n' + b.function + '\n' + actionLabel + ' · 消耗：' + C.costText(cost) + '\n条件：' + C.unlockRequirementText(townId, b.id) + '\n点击查看详情与营造管理。';
      var row = '<button type="button" class="tc-bldrow tc-bldrow--' + bs.status + '" data-tc-action="building" data-building-id="' + esc(b.id) + '" title="' + esc(detail) + '"><span class="tc-bldrow-icon">' + (TYPE_GLYPH[b.type] || '◆') + '</span><span class="tc-bldrow-copy"><b>' + esc(b.name) + '</b><small>' + esc(actionLabel) + ' · ' + esc(C.costText(cost)) + '</small></span><span class="tc-bldrow-arrow">›</span></button>';
      (groups[b.type] = groups[b.type] || []).push(row); actionableCount++;
    });
    var groupHtml = Object.keys(TYPE_LABEL).filter(function (t) { return groups[t] && groups[t].length; }).map(function (t) {
      return '<div class="tc-bldgroup"><div class="tc-bldgroup-head"><span>' + (TYPE_GLYPH[t] || '◆') + ' ' + TYPE_LABEL[t] + '</span><em>' + groups[t].length + '</em></div><div class="tc-bldgroup-list">' + groups[t].join('') + '</div></div>';
    }).join('');
    if (!groupHtml) groupHtml = '<div class="tc-empty"><b>本城暂无可以建造或升级的建筑</b><p>资源不足、前置未满足、今日营造次数已用或全部已满级。等到下一天或资源充足后再来查看。</p></div>';
    return '<div class="tc-overview"><div class="tc-panel-head tc-panel-head--overview"><div class="tc-kicker"><i>' + esc(town.emblem || '◈') + '</i> ' + esc(town.factionName) + ' · TOWN HUB</div>' +
      '<h2>' + esc(town.name) + '</h2><p class="tc-theme">' + esc(town.theme) + '</p><p class="tc-lore">' + esc(town.lore) + '</p></div>' +
      '<div class="tc-statgrid"><div><small>已建成</small><b>' + built + '<i>/' + town.buildings.length + '</i></b></div><div><small>本城驻军</small><b>' + fmt(garrisonTotal) + '</b></div><div><small>累计征募</small><b>' + fmt(st.totalRecruited) + '</b></div><div><small>已学秘术</small><b>' + st.spells.length + '<i>/5</i></b></div></div>' +
      '<section class="tc-card tc-weekcard"><div class="tc-weekline"><span class="tc-week-num">W' + wi.week + '</span><div><small>本周军务</small><b>第 ' + fmt(wi.day) + ' 日 · 周' + wi.dayOfWeek + '</b></div><span class="tc-weekleft">下次周产：第 ' + wi.nextWeekDay + ' 日</span></div><p>跨周时，已建征募建筑按周产把兵源累加到库存（不超过兵种 cap，不清空旧库存）；同一周重复计算不会重复发放。每日只能建造或升级 1 座建筑，升级与建造共用本日次数。</p></section>' +
      heroCardHtml(inst) + transferHtml(inst) +
      '<section class="tc-card tc-quickbuild"><div class="tc-sectionhead"><div><small>TOWN BUILDINGS</small><h3>城镇建筑</h3></div><span class="tc-sectioncount">' + actionableCount + ' 处可营造</span></div><p class="tc-section-note">当前仅列出可以建造或升级的建筑，按类型分组；鼠标悬停可看详情和建造条件，点击可进入管理。锁定、资源不足、今日已用过营造次数或已满级的建筑不再列出。</p><div class="tc-bldlist">' + groupHtml + '</div></section></div>';
  }

  function extraInfoHtml(inst, b, bs) {
    var project = inst.project, townId = inst.ui.townId, town = C.TOWNS[townId], st = project.courts[townId], day = nowDay(project);
    if (b.type === 'hall') {
      var rBuildings = town.buildings.filter(function (x) { return x.type === 'recruit'; });
      var opened = rBuildings.filter(function (x) { return (st.levels[x.id] || 0) > 0; }).length;
      var locked = rBuildings.filter(function (x) { return (st.levels[x.id] || 0) <= 0; }).slice(0, 4);
      var lockedText = locked.map(function (x) { return x.name + (x.unlock.hall > 0 ? '（主殿 ' + x.unlock.hall + ' 级）' : ''); }).join('、');
      return '<section class="tc-card tc-infocard"><div class="tc-sectionhead"><div><small>SEAT OF THE TOWN</small><h3>主殿营造</h3></div></div><p>已解锁征募建筑 <b>' + opened + ' / 7</b>。升级主殿可提高高阶兵种建筑的解锁等级。</p>' + (locked.length ? '<p class="tc-infomuted">尚未营造：' + esc(lockedText) + (rBuildings.length > locked.length ? '…' : '') + '</p>' : '') + '</section>';
    }
    if (b.type === 'gate') {
      return '<section class="tc-card tc-infocard"><div class="tc-sectionhead"><div><small>THE WAY OUT</small><h3>城门与远征</h3></div></div><p>城门是五城与宏图大世界的连接处。离开城镇浮层不会改变世界坐标；只有英雄在本城驻军时，军团调拨才被核心规则允许。</p></section>';
    }
    return '<section class="tc-card tc-infocard"><div class="tc-sectionhead"><div><small>TOWN RECORD</small><h3>建筑档案</h3></div></div><p><b>' + esc(b.name) + '</b> · ' + esc(typeName(b)) + ' · ' + esc(town.factionName) + '</p><p class="tc-infomuted">' + esc(b.function) + ' 世界侧结算时可读取此建筑的当前等级（Lv.' + bs.level + '）。</p></section>';
  }

  function tavernHtml(inst, b, bs) {
    var project = inst.project, townId = inst.ui.townId, town = C.TOWNS[townId], st = project.courts[townId];
    var items = town.heroes.map(function (h) {
      var hired = st.heroes.indexOf(h.id) >= 0;
      var current = project.heroId === h.id;
      var reason = '';
      var action = '';
      if (current) {
        action = '<span class="tc-chip is-on">当前主将</span>';
      } else if (hired) {
        action = '<button type="button" class="tc-btn tc-btn--small tc-btn--primary" data-tc-action="activate-hero" data-hero="' + esc(h.id) + '">设为当前主将</button>';
      } else {
        if (bs.level <= 0) reason = '需先营造「' + b.name + '」';
        else reason = C.missingResourcesText(project, C.HERO_COST);
        action = '<button type="button" class="tc-btn tc-btn--small tc-btn--primary" data-tc-action="hire-hero" data-hero="' + esc(h.id) + '"' + (reason ? ' disabled' : '') + '>招募英杰 · ' + esc(C.costText(C.HERO_COST)) + '</button>';
      }
      return '<article class="tc-heroitem' + (current ? ' is-current' : '') + (hired ? ' is-hired' : '') + '"><div class="tc-hero-top"><div class="tc-hero-avatar"><span>' + esc(h.name.slice(0, 1)) + '</span><i>' + esc(town.emblem || '✦') + '</i></div><div class="tc-hero-identity"><small>' + esc(h.role) + ' · ' + esc(h.specialty) + '</small><h3>' + esc(h.name) + (h.title ? '<em>' + esc(h.title) + '</em>' : '') + '</h3></div><div class="tc-hero-state">' + (current ? '<span class="tc-chip is-on">当前主将</span>' : hired ? '<span class="tc-chip is-on">已入本城</span>' : '<span class="tc-chip is-off">未招募</span>') + '</div></div>' +
        '<p class="tc-hero-specialty"><b>' + esc(h.specialty) + '</b>' + esc(h.specialtyDesc) + '</p><p class="tc-hero-bio">' + esc(h.bio) + '</p>' +
        (reason ? '<p class="tc-reason">' + esc(reason) + '</p>' : '') + '<div class="tc-hero-actions">' + action + '</div></article>';
    }).join('');
    return '<section class="tc-section tc-tavern"><div class="tc-sectionhead"><div><small>THREE HEROES</small><h3>本城英杰</h3></div><span class="tc-sectioncount">3 位</span></div>' +
      '<p class="tc-section-note">酒馆里的三位英杰来自本阵营。招募英杰花费 ' + esc(C.costText(C.HERO_COST)) + '，随后可设为当前主将；切换主将不会改写英雄军团计数。</p><div class="tc-herolist">' + items + '</div></section>' + transferHtml(inst);
  }

  function guildHtml(inst, b, bs) {
    var project = inst.project, townId = inst.ui.townId, day = nowDay(project);
    var spells = C.getSpells(townId).map(function (sp, idx) {
      var info = C.getSpellInfo(project, townId, sp.id, day);
      var learned = info.learned;
      var reason = learned ? '' : info.reason;
      return '<article class="tc-spell' + (learned ? ' is-learned' : '') + '"><span class="tc-spell-num">' + ('0' + (idx + 1)).slice(-2) + '</span><div class="tc-spell-body"><div class="tc-spell-head"><h3>' + esc(sp.name) + '</h3>' + (learned ? '<span class="tc-chip is-on">已研习</span>' : '<span class="tc-spell-cost">' + esc(C.costText(sp.cost)) + '</span>') + '</div><p>' + esc(sp.desc) + '</p>' +
        (reason ? '<p class="tc-reason">' + esc(reason) + '</p>' : '') +
        (!learned ? '<div class="tc-spell-actions"><button type="button" class="tc-btn tc-btn--small tc-btn--primary" data-tc-action="learn-spell" data-spell="' + esc(sp.id) + '"' + (reason ? ' disabled' : '') + '>研习 · ' + esc(C.costText(sp.cost)) + '</button></div>' : '') +
        '</div></article>';
    }).join('');
    return '<section class="tc-section tc-spells"><div class="tc-sectionhead"><div><small>FIVE SPELLS</small><h3>本城五项秘术</h3></div><span class="tc-sectioncount">' + inst.project.courts[townId].spells.length + ' / 5 已学</span></div>' +
      '<p class="tc-section-note">魔法行会建成后，方可用金币研习本阵营秘术；学习结果写入本城 spells 并随 project 存档。</p><div class="tc-spelllist">' + spells + '</div></section>';
  }

  function buildingPanelHtml(inst, town, st, b, bs) {
    var project = inst.project, day = nowDay(project);
    var h = '<div class="tc-panel-head"><button type="button" class="tc-back" data-tc-action="panel-back">← 城镇总览</button><div class="tc-kicker"><i>' + esc(town.emblem || '◈') + '</i> ' + esc(typeName(b)) + ' · ' + esc(town.factionName) + '</div>' +
      '<div class="tc-title-row"><h2>' + esc(b.name) + '</h2>' + statusBadge(bs) + '</div><p class="tc-desc">' + esc(b.desc) + '</p></div>' +
      '<div class="tc-fnline"><span>功能</span><p>' + esc(b.function) + '</p></div>' + upgradeSectionHtml(inst, b, bs);
    if (b.type === 'recruit') h += recruitListHtml(inst);
    else if (b.type === 'tavern') h += tavernHtml(inst, b, bs);
    else if (b.type === 'guild') h += guildHtml(inst, b, bs);
    else h += extraInfoHtml(inst, b, bs);
    return h;
  }

  function panelHtml(inst) {
    var town = C.TOWNS[inst.ui.townId], st = inst.project.courts[inst.ui.townId];
    if (!inst.ui.selectedId) return overviewHtml(inst);
    var b = C.getBuildingDef(inst.ui.townId, inst.ui.selectedId);
    if (!b) return overviewHtml(inst);
    var bs = C.getBuildingState(inst.project, inst.ui.townId, b.id, nowDay(inst.project));
    return buildingPanelHtml(inst, town, st, b, bs);
  }

  function renderSideOnly(inst, opts) {
    opts = opts || {};
    var rootEl = inst.root, oldSide = rootEl.querySelector('.tc-side');
    var oldScroll = oldSide ? oldSide.scrollTop : 0;
    var inner = oldSide ? oldSide.querySelector('.tc-side-inner') : null;
    if (!inner) { render(inst, opts); return; }
    inner.innerHTML = panelHtml(inst);
    var newSide = rootEl.querySelector('.tc-side');
    if (newSide) newSide.scrollTop = opts.resetScroll ? 0 : oldScroll;
    var sel = inst.ui.selectedId || '';
    Array.prototype.forEach.call(rootEl.querySelectorAll('.tc-scene [data-tc-action="building"]'), function (el) {
      var on = el.getAttribute('data-building-id') === sel;
      el.classList.toggle('is-selected', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function render(inst, opts) {
    opts = opts || {};
    var rootEl = inst.root, oldSide = rootEl.querySelector('.tc-side');
    var oldScroll = oldSide ? oldSide.scrollTop : 0;
    rootEl.innerHTML = hudHtml(inst) + noticeHtml(inst) +
      '<div class="tc-workspace"><div class="tc-scene-col">' + travelHtml(inst) + '<div class="tc-scene-frame">' + sceneHtml(inst) + '</div></div>' +
      '<aside class="tc-side" aria-label="城镇管理面板"><div class="tc-side-inner">' + panelHtml(inst) + '</div></aside></div>';
    rootEl.setAttribute('aria-label', '五城城镇 · ' + C.TOWNS[inst.ui.townId].name + '（可通过巡游切换）');
    var newSide = rootEl.querySelector('.tc-side');
    if (newSide) newSide.scrollTop = opts.resetScroll ? 0 : oldScroll;
  }

  /* ── 运行时：打开 / 关闭 / 事件委托 / 持久化回调 ───────────────────── */
  function notifyChange(inst) {
    if (typeof inst.opts.onChange !== 'function') return;
    try { inst.opts.onChange(); }
    catch (err) {
      inst.ui.notice = { kind: 'err', text: '世界保存回调出错：' + (err && err.message ? err.message : String(err)) };
      if (root.console) root.console.error('[TideCourts] onChange failed', err);
    }
  }
  function applyResult(inst, res) {
    var ok = !!(res && res.ok);
    inst.ui.notice = { kind: ok ? 'ok' : 'err', text: res ? (ok ? (res.message || '操作完成。') : (res.reason || '操作未完成。')) : '操作未完成。' };
    if (ok) notifyChange(inst);
    render(inst, { preserveScroll: true });
  }
  function showNotice(inst, kind, text) {
    inst.ui.notice = { kind: kind, text: text };
    render(inst, { preserveScroll: true });
  }
  function pickTown(project, explicit) {
    if (explicit && C.TOWNS[explicit]) return explicit;
    if (project.inTownId && C.TOWNS[project.inTownId]) return project.inTownId;
    if (project.player && project.player.townId && C.TOWNS[project.player.townId]) return project.player.townId;
    if (project.faction && C.TOWNS[project.faction]) return project.faction;
    return 'eg';
  }

  function handleClick(inst, ev) {
    var target = ev.target;
    var el = target && target.closest ? target.closest('[data-tc-action]') : null;
    if (!el || !inst.root.contains(el)) return;
    var action = el.getAttribute('data-tc-action');
    var project = inst.project, ui = inst.ui, townId = ui.townId, town = C.TOWNS[townId], st = project.courts[townId], day = nowDay(project);
    switch (action) {
      case 'close':
        closeInstance(inst, true);
        break;
      case 'town':
        var nextTown = el.getAttribute('data-town');
        if (nextTown && C.TOWNS[nextTown] && nextTown !== ui.townId) {
          ui.townId = nextTown; ui.selectedId = null; ui.notice = null;
          render(inst, { resetScroll: true });
        }
        break;
      case 'building':
        var bid = el.getAttribute('data-building-id');
        if (bid && C.getBuildingDef(townId, bid)) {
          ui.selectedId = bid; ui.notice = null;
          renderSideOnly(inst, { resetScroll: true });
        }
        break;
      case 'panel-back':
        ui.selectedId = null; ui.notice = null;
        renderSideOnly(inst, { resetScroll: true });
        break;
      case 'dismiss-notice':
        ui.notice = null; render(inst, { preserveScroll: true });
        break;
      case 'toggle-tide':
        ui.tide = ui.tide === 'high' ? 'low' : 'high';
        render(inst, { preserveScroll: true });
        break;
      case 'toggle-chrono':
        ui.chrono = ui.chrono === 'flow' ? 'frozen' : 'flow';
        render(inst, { preserveScroll: true });
        break;
      case 'build':
        applyResult(inst, C.build(project, townId, ui.selectedId, day));
        break;
      case 'upgrade':
        applyResult(inst, C.upgrade(project, townId, ui.selectedId, day));
        break;
      case 'recruit':
        var rIdx = Number(el.getAttribute('data-unit'));
        var rCount = el.getAttribute('data-count') === 'max' ? C.getMaxRecruitable(project, townId, rIdx, day) : 1;
        if (rCount <= 0) { showNotice(inst, 'err', C.getRecruitReason(project, townId, rIdx, 1, day) || '没有可征募的兵源。'); break; }
        applyResult(inst, C.recruit(project, townId, rIdx, rCount, day));
        break;
      case 'learn-spell':
        applyResult(inst, C.learnSpell(project, townId, el.getAttribute('data-spell')));
        break;
      case 'hire-hero':
        applyResult(inst, C.hireHero(project, townId, el.getAttribute('data-hero')));
        break;
      case 'activate-hero':
        applyResult(inst, C.activateHero(project, townId, el.getAttribute('data-hero')));
        break;
      case 'transfer': {
        var tIdx = Number(el.getAttribute('data-unit')), dir = el.getAttribute('data-dir');
        var tCount = el.getAttribute('data-count') === 'all' ? (dir === 'toHero' ? num(st.garrison[tIdx]) : num(project.counts[tIdx])) : 1;
        if (tCount <= 0) { showNotice(inst, 'err', '可调拨的兵力为 0。'); break; }
        applyResult(inst, C.heroTransfer(project, townId, dir, tIdx, tCount));
        break;
      }
      case 'station':
        if (inst.opts.allowStation === false) {
          showNotice(inst, 'err', '英雄正在远征：请回到大世界地图的城池格，按 E 进入本城后才可调拨驻军。');
          break;
        }
        project.inTownId = townId;
        ui.notice = { kind: 'ok', text: '英雄已返回「' + town.name + '」驻军，现在可以调拨兵力。' };
        notifyChange(inst);
        render(inst, { preserveScroll: true });
        break;
      default:
        break;
    }
  }

  function handleKeydown(inst, ev) {
    if (!active || active !== inst) return;
    if (ev.key === 'Escape') {
      ev.preventDefault(); ev.stopPropagation();
      closeInstance(inst, true);
      return;
    }
    if (ev.key === 'Tab') {
      var f = Array.prototype.filter.call(inst.root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'), function (el) { return el.getClientRects().length > 0; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1], current = doc.activeElement;
      if (!inst.root.contains(current)) { first.focus(); ev.preventDefault(); return; }
      if (ev.shiftKey && current === first) { last.focus(); ev.preventDefault(); }
      else if (!ev.shiftKey && current === last) { first.focus(); ev.preventDefault(); }
    }
  }

  function closeInstance(inst, callOnClose) {
    if (!inst || inst.closed) return;
    inst.closed = true;
    inst.root.removeEventListener('click', inst.onClick);
    doc.removeEventListener('keydown', inst.onKeydown);
    if (inst.root.parentNode) inst.root.parentNode.removeChild(inst.root);
    if (doc.body) doc.body.classList.remove('tidec-open');
    if (active === inst) active = null;
    try { if (inst.prevFocus && inst.prevFocus.focus && doc.contains(inst.prevFocus)) inst.prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    if (callOnClose && typeof inst.opts.onClose === 'function') {
      try { inst.opts.onClose(); } catch (err) { if (root.console) root.console.error('[TideCourts] onClose failed', err); }
    }
  }

  function open(opts) {
    if (!opts || !isObjProject(opts.project)) throw new TypeError('TideCourts.open({ project, townId, onChange, onClose }) 需要 project 对象');
    if (active) closeInstance(active, true);
    var project = opts.project;
    C.ensureState(project);
    var day = nowDay(project);
    var roll = C.rollover(project, day);
    var initialNotice = null;
    if (roll.changed && roll.produced > 0) initialNotice = { kind: 'ok', text: '第 ' + roll.week + ' 周开始：已建征募建筑共补充 ' + fmt(roll.produced) + ' 名兵源。' };
    var cbError = null;
    if (typeof opts.onChange === 'function') {
      try { opts.onChange(); } catch (err) { cbError = err; if (root.console) root.console.error('[TideCourts] onChange failed', err); }
    }
    if (!initialNotice && cbError) initialNotice = { kind: 'err', text: '世界保存回调出错：' + (cbError.message || String(cbError)) };
    var rootEl = doc.createElement('div');
    rootEl.id = 'tidec-root'; rootEl.className = 'tc-overlay';
    rootEl.setAttribute('role', 'dialog'); rootEl.setAttribute('aria-modal', 'true');
    rootEl.setAttribute('data-tide-courts', 'v1');
    var inst = {
      project: project, opts: opts, root: rootEl, closed: false,
      prevFocus: doc.activeElement,
      ui: { townId: pickTown(project, opts.townId), selectedId: null, tide: 'high', chrono: 'flow', notice: initialNotice }
    };
    rootEl.setAttribute('aria-label', '五城城镇 · ' + C.TOWNS[inst.ui.townId].name + '（可通过巡游切换）');
    inst.onClick = function (ev) { handleClick(inst, ev); };
    inst.onKeydown = function (ev) { handleKeydown(inst, ev); };
    rootEl.addEventListener('click', inst.onClick);
    doc.addEventListener('keydown', inst.onKeydown);
    doc.body.appendChild(rootEl);
    doc.body.classList.add('tidec-open');
    active = inst;
    render(inst, { resetScroll: true });
    var focusEl = rootEl.querySelector('[data-tc-action="close"]');
    if (focusEl) { try { focusEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    return {
      element: rootEl,
      close: function () { closeInstance(inst, true); },
      refresh: function () { if (!inst.closed) { render(inst, { preserveScroll: true }); } },
      switchTown: function (townId) {
        if (!inst.closed && C.TOWNS[townId]) { inst.ui.townId = townId; inst.ui.selectedId = null; inst.ui.notice = null; render(inst, { resetScroll: true }); }
      }
    };
  }
  function isObjProject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  root.TideCourts = {
    open: open,
    close: function () { if (active) closeInstance(active, true); },
    getActive: function () { return active ? { project: active.project, townId: active.ui.townId, selectedId: active.ui.selectedId, tide: active.ui.tide, chrono: active.ui.chrono } : null; }
  };
})(typeof window !== 'undefined' ? window : this);
