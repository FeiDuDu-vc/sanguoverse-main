/*
 * 汐海战棋 · 全屏战术 UI
 * 依赖加载顺序：/js/hongtu-data.js → /js/tide-battle-core.js → /js/tide-battle.js
 * 对外接口：window.TideBattle.open(options) / window.TideBattle.close()
 * 本文件不依赖任何前端框架或第三方库，也不改动游戏现有的全局状态。
 */
(function () {
  'use strict';

  var activeInstance = null;

  function ensureStylesheet() {
    if (document.querySelector('link[href*="tide-battle.css"]')) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/css/tide-battle.css';
    link.setAttribute('data-tide-battle-style', '1');
    document.head.appendChild(link);
  }

  function open(options) {
    if (!window.TideBattleCore) {
      throw new Error('TideBattle: 缺少 window.TideBattleCore，请先加载 /js/tide-battle-core.js');
    }
    if (!window.HT_DATA) {
      throw new Error('TideBattle: 缺少 window.HT_DATA，请先加载 /js/hongtu-data.js');
    }
    if (activeInstance) activeInstance.close();
    ensureStylesheet();
    activeInstance = createUi(options || {});
    activeInstance.start();
  }

  function close() {
    if (activeInstance) activeInstance.close();
  }

  function createUi(options) {
    var C = window.TideBattleCore;
    var DATA = window.HT_DATA;
    var seed = (options.seed === undefined || options.seed === null) ? (Date.now() % 1000000007) : options.seed;
    var state = C.createBattle({
      heroId: options.heroId,
      faction: options.faction,
      enemyFaction: options.enemyFaction,
      playerCounts: options.playerCounts,
      enemyCounts: options.enemyCounts,
      seed: seed,
      terrainTheme: options.terrainTheme,
      difficulty: options.difficulty,
      heroBonus: options.heroBonus,
      playerSpells: options.playerSpells
    });
    var onFinish = typeof options.onFinish === 'function' ? options.onFinish : null;
    var meta = {
      enemyName: options.enemyName || '',
      enemyRank: options.enemyRank || ''
    };

    var instance;
    var root = null;
    var refs = {};
    var busy = false;
    var selectedUid = null;
    var targeting = null;
    var spellMenuOpen = false;
    var retreatConfirm = false;
    var finishCalled = false;
    var disposed = false;
    var runToken = 0;
    var toastTimer = 0;
    var tooltipTrigger = null;
    var uiTimers = [];
    var failedImages = {};
    var reachCache = new Map();
    var attackableSet = new Set();
    var targetSet = new Set();
    var actionBtns = {};

    // Hex geometry, in an aspect-locked 15x11 viewBox.
    var S = 40, HW = Math.sqrt(3) * S, HH = 2 * S, STEP_Y = 1.5 * S;
    var BOARD_W = HW * (C.COLS + 0.5);
    var BOARD_H = STEP_Y * (C.ROWS - 1) + HH;
    var HEX_R = S - 1.7;
    var HEX_POINTS = [];
    for (var pk = 0; pk < 6; pk++) {
      var ang = (Math.PI / 180) * (60 * pk - 90);
      HEX_POINTS.push((Math.cos(ang) * HEX_R).toFixed(2) + ',' + (Math.sin(ang) * HEX_R).toFixed(2));
    }
    var HEX_POINT_STR = HEX_POINTS.join(' ');

    var ACTION_DEFS = [
      { id: 'defend', icon: '⛨', label: '防御', tip: '原地据守：防御 +3，受到的伤害 -25%（单位下一次行动时解除）', cls: 'tb-btn--guard' },
      { id: 'wait', icon: '⌛', label: '待机', tip: '退到本回合行动序列末尾，之后还能再行动一次（每回合一次）', cls: '' },
      { id: 'special', icon: '✦', label: '特殊技', tip: '发动当前单位的特殊技能（每战一次）', cls: 'tb-btn--special' },
      { id: 'magic', icon: '✧', label: '英雄魔法', tip: '打开英雄法术书；施法会消耗当前单位的行动', cls: 'tb-btn--magic' },
      { id: 'end', icon: '✓', label: '结束行动', tip: '移动后不再攻击时，结束当前单位行动', cls: '' },
      { id: 'retreat', icon: '⚑', label: '撤退', tip: '按当前剩余兵力撤出战斗', cls: 'tb-btn--retreat' }
    ];

    function esc(value) {
      return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, function (ch) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
      });
    }

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function reducedMotion() {
      try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
      catch (e) { return false; }
    }
    function sleep(ms) { return new Promise(function (resolve) { window.setTimeout(resolve, ms); }); }
    function later(fn, ms) {
      var id = window.setTimeout(function () {
        var at = uiTimers.indexOf(id);
        if (at >= 0) uiTimers.splice(at, 1);
        if (!disposed) { try { fn(); } catch (e) { console.error(e); } }
      }, ms);
      uiTimers.push(id);
      return id;
    }
    function clearUiTimers() {
      for (var i = 0; i < uiTimers.length; i++) window.clearTimeout(uiTimers[i]);
      uiTimers = [];
    }

    function center(x, y) {
      return { px: HW * (x + 0.5 + (y & 1 ? 0.5 : 0)), py: S + y * STEP_Y };
    }
    function centerPercent(pos) {
      var c = center(pos.x, pos.y);
      return { x: c.px / BOARD_W * 100, y: c.py / BOARD_H * 100 };
    }
    function deltaPixels(from, to) {
      var a = center(from.x, from.y), b = center(to.x, to.y);
      var rect = refs.board.getBoundingClientRect();
      if (!rect.width) return { x: 0, y: 0 };
      return { x: (b.px - a.px) / BOARD_W * rect.width, y: (b.py - a.py) / BOARD_H * rect.height };
    }
    function unitSrc(u) {
      return (u.unitId ? '/assets/hongtu/stacks/' + u.unitId + '.png' : '');
    }
    function heroSrc(hero) {
      return '/assets/hongtu/stacks/hero_' + hero.faction + '.png';
    }
    function firstChar(name) { return String(name || '?').slice(0, 1); }

    // -----------------------------------------------------------------------
    // Initial DOM
    // -----------------------------------------------------------------------

    function initDom() {
      var old = document.getElementById('tide-battle-root');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      root = document.createElement('div');
      root.id = 'tide-battle-root';
      root.className = 'tb-root';
      root.tabIndex = -1;
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-label', '汐海战棋 · 潮汐战术');
      root.innerHTML = [
        '<div class="tb-shell">',
        '  <header class="tb-top">',
        '    <div class="tb-brand">',
        '      <div class="tb-brand__sigil" aria-hidden="true"><span>⚓</span></div>',
        '      <div class="tb-brand__text"><div class="tb-brand__title">汐海战棋</div><div class="tb-brand__sub">宏图远征 · 潮汐战术</div></div>',
        '    </div>',
        '    <div class="tb-statusrow">',
        '      <span class="tb-chip tb-chip--round" data-ref="round"></span>',
        '      <span class="tb-chip tb-chip--side" data-ref="side"></span>',
        '      <span class="tb-chip tb-chip--theme" data-ref="theme"></span>',
        '      <span class="tb-chip tb-chip--diff" data-ref="diff"></span>',
        '    </div>',
        '    <div class="tb-orderwrap"><span class="tb-orderlabel">行动序</span><div class="tb-turnorder" data-ref="order" role="list" aria-label="本回合行动顺序"></div></div>',
        '  </header>',
        '  <main class="tb-main">',
        '    <aside class="tb-side tb-side--player" data-ref="sidePlayer" aria-label="我方英雄与军团"></aside>',
        '    <section class="tb-board-section" aria-label="六边形战场">',
        '      <div class="tb-board-frame">',
        '        <div class="tb-board" data-ref="board"></div>',
        '      </div>',
        '      <div class="tb-logpanel">',
        '        <div class="tb-loghead"><span class="tb-logtitle">战报</span><span class="tb-logmeta" data-ref="logMeta"></span></div>',
        '        <div class="tb-log" data-ref="log" role="log" aria-live="polite"></div>',
        '      </div>',
        '    </section>',
        '    <aside class="tb-side tb-side--enemy" data-ref="sideEnemy" aria-label="敌方英雄与军团"></aside>',
        '  </main>',
        '  <footer class="tb-bottom">',
        '    <div class="tb-hintbox"><div class="tb-hint" data-ref="hint"></div><div class="tb-subhint" data-ref="subhint"></div></div>',
        '    <div class="tb-actions" data-ref="actions" aria-label="行动按钮"></div>',
        '    <div class="tb-spellmenu" data-ref="spellMenu" role="dialog" aria-label="英雄法术书" hidden></div>',
        '  </footer>',
        '</div>',
        '<div class="tb-tooltip" data-ref="tooltip" hidden></div>',
        '<div class="tb-toast" data-ref="toast" role="status" aria-live="polite" hidden></div>',
        '<div class="tb-modal-layer" data-ref="modal" hidden></div>'
      ].join('\n');
      document.body.appendChild(root);
      var refNames = ['round', 'side', 'theme', 'diff', 'order', 'sidePlayer', 'sideEnemy', 'board', 'logMeta', 'log', 'hint', 'subhint', 'actions', 'spellMenu', 'tooltip', 'toast', 'modal'];
      for (var i = 0; i < refNames.length; i++) {
        refs[refNames[i]] = root.querySelector('[data-ref="' + refNames[i] + '"]');
      }
      // Action buttons are stable between renders so keyboard focus is preserved.
      ACTION_DEFS.forEach(function (def) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tb-btn ' + def.cls;
        btn.setAttribute('data-action', def.id);
        btn.title = def.tip;
        btn.innerHTML = '<span class="tb-btn__icon" aria-hidden="true">' + def.icon + '</span><span class="tb-btn__label">' + def.label + '</span>';
        if (def.id === 'magic') {
          btn.setAttribute('aria-haspopup', 'dialog');
          btn.setAttribute('aria-expanded', 'false');
        }
        refs.actions.appendChild(btn);
        actionBtns[def.id] = btn;
      });
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'tb-btn tb-btn--cancel';
      cancelBtn.setAttribute('data-action', 'cancel-target');
      cancelBtn.hidden = true;
      cancelBtn.innerHTML = '<span class="tb-btn__icon" aria-hidden="true">×</span><span class="tb-btn__label">取消目标</span><span class="tb-kbd">Esc</span>';
      refs.actions.appendChild(cancelBtn);
      actionBtns['cancel-target'] = cancelBtn;
    }

    // -----------------------------------------------------------------------
    // Small UI state helpers
    // -----------------------------------------------------------------------

    function hideTooltip() {
      tooltipTrigger = null;
      if (refs.tooltip) {
        refs.tooltip.hidden = true;
        refs.tooltip.innerHTML = '';
      }
    }
    function hideModal() {
      retreatConfirm = false;
      if (refs.modal) {
        refs.modal.hidden = true;
        refs.modal.innerHTML = '';
      }
    }
    function syncMenuVisibility() {
      if (!refs.spellMenu) return;
      refs.spellMenu.hidden = !spellMenuOpen;
      if (actionBtns.magic) actionBtns.magic.setAttribute('aria-expanded', spellMenuOpen ? 'true' : 'false');
      if (!spellMenuOpen) refs.spellMenu.innerHTML = '';
    }
    function toast(message) {
      if (disposed || !refs.toast) return;
      refs.toast.textContent = String(message || '');
      refs.toast.hidden = false;
      refs.toast.classList.remove('tb-toast--in');
      void refs.toast.offsetWidth;
      refs.toast.classList.add('tb-toast--in');
      if (toastTimer) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () {
        toastTimer = 0;
        if (refs.toast) {
          refs.toast.hidden = true;
          refs.toast.classList.remove('tb-toast--in');
        }
      }, 2600);
    }
    function syncSelection() {
      if (state.ended) { selectedUid = null; return; }
      var active = C.getActiveUnit(state);
      selectedUid = active && active.side === 'player' ? active.uid : null;
    }

    function actionBlockReason(id) {
      if (id === 'cancel-target') return targeting ? '' : '当前没有正在瞄准的法术或技能。';
      if (id === 'retreat') return state.ended ? '战斗已经结束。' : '';
      if (state.ended) return '战斗已经结束。';
      if (busy) return '行动结算中，请稍候…';
      var active = C.getActiveUnit(state);
      if (!active) return '当前没有可行动单位。';
      if (active.side !== 'player') return '现在是敌方回合，请等待敌方行动结束。';
      if (id === 'defend' && active.moved) return '移动后只能攻击或结束行动，无法防御。';
      if (id === 'wait' && active.moved) return '移动后无法待机，请攻击或结束行动。';
      if (id === 'wait' && active.waited) return '该单位本回合已经待机过一次。';
      if (id === 'special') {
        if (active.moved) return '移动后无法发动特殊技能。';
        if (!active.special || active.special.usesLeft <= 0) return active.special ? '「' + active.special.name + '」每战只能使用一次，已耗尽。' : '该单位没有特殊技能。';
      }
      if (id === 'magic' && active.moved) return '移动后无法施法，请先攻击或结束行动。';
      if (id === 'end' && !active.moved) return '尚未移动。请选择移动、攻击、防御、待机或技能。';
      return '';
    }

    function spellEmptyReason(spellId) {
      var spell = C.SPELLS[spellId];
      if (!spell) return '未知法术。';
      if (spellId === 'heal') return '射程内没有受伤的友军可治疗。';
      if (spellId === 'ward') return '射程内没有可施加结界的友军（或目标已有结界）。';
      if (spellId === 'slow') return '射程内没有可束缚的敌人（或目标已带有缚潮术）。';
      if (spellId === 'haste') return '射程内没有可加速的友军（或目标已带有顺流术）。';
      return '射程内没有敌方目标。';
    }

    // -----------------------------------------------------------------------
    // Rendering
    // -----------------------------------------------------------------------

    function computeHints() {
      reachCache = new Map();
      attackableSet = new Set();
      targetSet = new Set();
      var active = C.getActiveUnit(state);
      if (!active || state.ended || busy) return;
      if (targeting && active.side === 'player') {
        var ids = targeting.kind === 'spell'
          ? C.getSpellTargets(state, active.uid, targeting.spellId)
          : C.getSpecialTargets(state, active.uid);
        for (var ti = 0; ti < ids.length; ti++) targetSet.add(ids[ti]);
        return;
      }
      if (active.side !== 'player' || selectedUid !== active.uid) return;
      if (!active.moved) {
        var cells = C.reachable(state, active.uid);
        for (var i = 0; i < cells.length; i++) {
          if (cells[i].cost > 0) reachCache.set(cells[i].x + ',' + cells[i].y, cells[i]);
        }
      }
      for (var j = 0; j < state.units.length; j++) {
        var u = state.units[j];
        if (!u.alive || u.side === active.side) continue;
        if (C.getAttackModes(state, active.uid, u.uid).length) attackableSet.add(u.uid);
      }
    }

    function render() {
      if (disposed) return;
      if (targeting) {
        var a0 = C.getActiveUnit(state);
        if (!a0 || a0.side !== 'player' || state.ended) targeting = null;
      }
      computeHints();
      renderHeader();
      renderSide('player');
      renderSide('enemy');
      renderBoard();
      renderLog();
      renderActions();
      renderHint();
      if (spellMenuOpen) renderSpellMenu(); else syncMenuVisibility();
      root.classList.toggle('tb-is-busy', !!busy);
    }

    function renderHeader() {
      var active = C.getActiveUnit(state);
      refs.round.textContent = '第 ' + state.round + ' 回合';
      refs.side.className = 'tb-chip tb-chip--side ' + (!active ? 'tb-chip--neutral' : (active.side === 'player' ? 'tb-chip--player' : 'tb-chip--enemy'));
      refs.side.textContent = !active ? (state.ended ? '战斗结束' : '等待行动') : (active.side === 'player' ? '我方行动' : '敌方行动');
      refs.theme.textContent = '战场 · ' + C.THEMES[state.terrainTheme].name;
      refs.diff.textContent = 'AI · ' + C.DIFFICULTIES[state.difficulty].label + ' · 种子 ' + String(state.seed);
      var html = '';
      for (var i = 0; i < state.queue.length; i++) {
        var u = C.getUnit(state, state.queue[i]);
        if (!u || !u.alive) continue;
        var activeCls = u.uid === state.activeUid ? ' is-active' : '';
        html += '<span class="tb-order-chip tb-order-chip--' + u.side + activeCls + '" role="listitem" data-tip-uid="' + esc(u.uid) + '">' +
          '<span class="tb-order-chip__name">' + esc(u.name) + '</span>' +
          '<span class="tb-order-chip__speed" title="有效速度">' + C.effectiveSpeed(u) + '</span>' +
          '</span>';
      }
      refs.order.innerHTML = html || '<span class="tb-order-empty">—</span>';
    }

    function renderSide(side) {
      var hero = C.getHero(state, side);
      var faction = (DATA.factions || []).find(function (f) { return f.key === hero.faction; }) || { emblem: '◆', name: '' };
      var units = state.units.filter(function (u) { return u.side === side && u.initialCount > 0; });
      var aliveCount = units.filter(function (u) { return u.alive; }).length;
      var active = C.getActiveUnit(state);
      var src = heroSrc(hero);
      var heroFailed = !!failedImages[src];
      var emblem = faction.emblem || '◆';
      var displayName = (side === 'enemy' && meta.enemyName) ? meta.enemyName : hero.name;
      var roleLine;
      if (side === 'enemy' && meta.enemyName && meta.enemyName !== hero.name) {
        roleLine = '英雄 ' + hero.name + ' · ' + hero.role + ' · ' + hero.specialty;
      } else {
        roleLine = hero.role + ' · ' + hero.specialty;
      }
      var kicker = side === 'player' ? '我方英雄' : ('敌方英雄' + (meta.enemyRank ? ' · ' + meta.enemyRank : ''));
      var manaPct = hero.maxMana > 0 ? clamp(Math.round(hero.mana / hero.maxMana * 100), 0, 100) : 0;
      var html = '';
      html += '<div class="tb-side-head"><span class="tb-side-title">' + (side === 'player' ? '远征军' : '敌军') + '</span><span class="tb-side-faction">' + esc(faction.name || '') + '</span></div>';
      html += '<div class="tb-hero-card tb-hero-card--' + side + '">';
      html += '  <div class="tb-hero-portrait' + (heroFailed ? ' is-fallback' : '') + '">';
      html += '    <span class="tb-hero-emblem" aria-hidden="true">' + esc(emblem) + '</span>';
      html += '    <img class="tb-hero-img' + (heroFailed ? ' is-missing' : '') + '" src="' + esc(src) + '" alt="" draggable="false">';
      html += '  </div>';
      html += '  <div class="tb-hero-info">';
      html += '    <div class="tb-side-kicker">' + esc(kicker) + '</div>';
      html += '    <div class="tb-hero-name">' + esc(displayName) + '</div>';
      html += '    <div class="tb-hero-role">' + esc(roleLine) + '</div>';
      html += '    <div class="tb-mana-line"><span>魔力</span><b>' + hero.mana + ' / ' + hero.maxMana + '</b><span class="tb-mana-regen">+' + hero.regen + '/回合</span></div>';
      html += '    <div class="tb-mana-bar" title="每回合恢复 ' + hero.regen + ' 点魔力"><div class="tb-mana-fill" style="width:' + manaPct + '%"></div></div>';
      html += '  </div>';
      html += '</div>';
      if (hero.specialtyDesc) html += '<div class="tb-hero-desc">' + esc(hero.specialtyDesc) + '</div>';
      html += '<div class="tb-army-head"><span>军团</span><span>' + aliveCount + ' / ' + units.length + ' 支存活</span></div>';
      html += '<div class="tb-army-list">';
      for (var i = 0; i < units.length; i++) {
        var u = units[i];
        var isActive = active && active.uid === u.uid;
        var isTarget = targetSet.has(u.uid);
        var hpPct = u.maxHpTotal > 0 ? clamp(Math.round(u.hpTotal / u.maxHpTotal * 100), 0, 100) : 0;
        var cls = 'tb-army-row tb-army-row--' + side;
        if (isActive) cls += ' is-active';
        if (!u.alive) cls += ' is-dead';
        if (isTarget) cls += ' is-targetable';
        html += '<button type="button" class="' + cls + '" data-army-uid="' + esc(u.uid) + '"' + (!u.alive ? ' aria-disabled="true"' : '') + ' aria-label="' + esc(u.name + '，' + (u.alive ? '数量 ' + u.count + '，总生命 ' + u.hpTotal : '已阵亡')) + '">';
        html += '  <span class="tb-army-no">' + (u.index + 1) + '</span>';
        html += '  <span class="tb-army-main">';
        html += '    <span class="tb-army-name">' + esc(u.name) + ' <em>' + (u.ranged ? '远程' : '近战') + '</em></span>';
        html += '    <span class="tb-army-meta">' + (u.alive ? '数量 ' + u.count + ' · 生命 ' + u.hpTotal + ' / ' + u.maxHpTotal : '已阵亡') + '</span>';
        html += '    <span class="tb-hpbar"><span class="tb-hpbar__fill tb-hpbar__fill--' + side + '" style="width:' + hpPct + '%"></span></span>';
        html += '  </span>';
        html += '  <span class="tb-army-flags" aria-hidden="true">' + (u.alive && u.status.defending ? '<i title="防御姿态">⛨</i>' : '') + (u.alive && u.buffs.length ? '<i title="有增益或减益">◆</i>' : '') + '</span>';
        html += '</button>';
      }
      html += '</div>';
      refs[side === 'player' ? 'sidePlayer' : 'sideEnemy'].innerHTML = html;
    }

    function unitBadgeHtml(u) {
      var html = '';
      if (u.status && u.status.defending) html += '<span class="tb-unit__badge tb-unit__badge--guard" title="防御姿态">守</span>';
      if (u.ranged) html += '<span class="tb-unit__badge tb-unit__badge--ammo' + (u.ammo <= 0 ? ' is-empty' : '') + '" title="剩余弹药">' + u.ammo + '</span>';
      if (u.buffs && u.buffs.length) html += '<span class="tb-unit__badge tb-unit__badge--buff" title="有增益或减益">◆</span>';
      return html;
    }

    function renderBoard() {
      var occupants = new Map();
      for (var ui = 0; ui < state.units.length; ui++) {
        var uu = state.units[ui];
        if (uu.alive && uu.pos) occupants.set(uu.pos.x + ',' + uu.pos.y, uu);
      }
      var tiles = state.grid.tiles;
      var svg = ['<svg class="tb-grid" viewBox="0 0 ' + BOARD_W.toFixed(2) + ' ' + BOARD_H.toFixed(2) + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">'];
      for (var i = 0; i < tiles.length; i++) {
        var t = tiles[i];
        var c = center(t.x, t.y);
        var key = t.x + ',' + t.y;
        var occ = occupants.get(key);
        var cls = 'tb-hex tb-t--' + t.type;
        if (reachCache.has(key)) cls += ' tb-hex--reach';
        if (occ && occ.side === 'enemy' && attackableSet.has(occ.uid)) cls += ' tb-hex--attack';
        if (occ && targetSet.has(occ.uid)) cls += ' tb-hex--target';
        svg.push('<g class="tb-hexgroup">');
        svg.push('<polygon class="' + cls + '" points="' + HEX_POINT_STR + '" transform="translate(' + c.px.toFixed(2) + ' ' + c.py.toFixed(2) + ')" data-hex="' + key + '" aria-label="' + esc(t.name + '，坐标 ' + t.x + ',' + t.y) + '"></polygon>');
        svg.push('<text class="tb-hex-glyph tb-hex-glyph--' + t.type + '" x="' + c.px.toFixed(2) + '" y="' + c.py.toFixed(2) + '" text-anchor="middle" dominant-baseline="central" aria-hidden="true">' + esc(t.glyph) + '</text>');
        svg.push('</g>');
      }
      svg.push('</svg>');
      var active = C.getActiveUnit(state);
      var unitsHtml = '';
      for (var j = 0; j < state.units.length; j++) {
        var u = state.units[j];
        if (!u.alive || !u.pos) continue;
        var cp = centerPercent(u.pos);
        var src = unitSrc(u);
        var isFailed = !!failedImages[src];
        var ucls = 'tb-unit tb-unit--' + u.side;
        if (active && active.uid === u.uid) ucls += ' is-active';
        if (u.uid === selectedUid) ucls += ' is-selected';
        if (attackableSet.has(u.uid)) ucls += ' is-attackable';
        if (targetSet.has(u.uid)) ucls += ' is-targetable';
        if (u.status && u.status.defending) ucls += ' is-guarding';
        if (isFailed) ucls += ' is-fallback';
        unitsHtml += '<button type="button" class="' + ucls + '" data-unit-uid="' + esc(u.uid) + '" data-x="' + u.pos.x + '" data-y="' + u.pos.y + '" style="left:' + cp.x.toFixed(3) + '%;top:' + cp.y.toFixed(3) + '%" aria-label="' + esc(u.name + '，' + u.count + ' 人，总生命 ' + u.hpTotal) + '">' +
          '<span class="tb-unit__aura" aria-hidden="true"></span>' +
          '<span class="tb-unit__sprite">' +
            '<img class="tb-unit__img' + (isFailed ? ' is-missing' : '') + '" src="' + esc(src) + '" alt="" draggable="false">' +
            '<span class="tb-unit__fallback" aria-hidden="true">' + esc(firstChar(u.name)) + '</span>' +
          '</span>' +
          '<span class="tb-unit__count">' + u.count + '</span>' +
          unitBadgeHtml(u) +
          '</button>';
      }
      refs.board.innerHTML = svg.join('') + unitsHtml;
    }

    function renderLog() {
      var entries = state.log.slice(-60);
      var html = '';
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        html += '<div class="tb-log-line tb-log--' + esc(e.tone || 'info') + '"><span class="tb-log-round">R' + e.round + '</span><span>' + esc(e.text) + '</span></div>';
      }
      refs.log.innerHTML = html;
      refs.log.scrollTop = refs.log.scrollHeight;
      refs.logMeta.textContent = '第 ' + state.round + ' 回合 · ' + state.log.length + ' 条';
    }

    function renderActions() {
      var active = C.getActiveUnit(state);
      var playerTurn = !!active && active.side === 'player' && !busy && !state.ended;
      var base = {
        defend: playerTurn && !active.moved,
        wait: playerTurn && !active.moved && !active.waited,
        special: playerTurn && !active.moved && active.special && active.special.usesLeft > 0,
        magic: playerTurn && !active.moved,
        end: playerTurn && active.moved,
        retreat: !busy && !state.ended
      };
      for (var i = 0; i < ACTION_DEFS.length; i++) {
        var def = ACTION_DEFS[i];
        var el = actionBtns[def.id];
        if (!el) continue;
        var allowed = !!base[def.id];
        el.setAttribute('aria-disabled', allowed ? 'false' : 'true');
        el.title = def.tip + (allowed ? '' : ' · 当前不可用');
      }
      var cb = actionBtns['cancel-target'];
      if (cb) {
        cb.hidden = !targeting;
        cb.setAttribute('aria-disabled', (targeting && !busy) ? 'false' : 'true');
      }
      if (actionBtns.magic) actionBtns.magic.setAttribute('aria-expanded', spellMenuOpen ? 'true' : 'false');
    }

    function renderSpellMenu() {
      if (!refs.spellMenu) return;
      if (!spellMenuOpen) { syncMenuVisibility(); return; }
      var active = C.getActiveUnit(state);
      var hero = active ? C.getHero(state, active.side) : null;
      if (!active || !hero || active.side !== 'player' || active.moved) {
        spellMenuOpen = false;
        syncMenuVisibility();
        return;
      }
      var html = '<div class="tb-spellmenu__head"><span class="tb-spellmenu__title">英雄法术书</span><span class="tb-spellmenu__mana">魔力 ' + hero.mana + ' / ' + hero.maxMana + ' <em>+' + hero.regen + '/回合</em></span></div>';
      html += '<div class="tb-spellmenu__grid">';
      for (var i = 0; i < hero.spellbook.length; i++) {
        var id = hero.spellbook[i];
        var sp = C.SPELLS[id];
        if (!sp) continue;
        var targets = C.getSpellTargets(state, active.uid, id);
        var enough = hero.mana >= sp.cost;
        var usable = enough && targets.length > 0;
        var extra = '';
        if (!enough) extra = '魔力不足，还差 ' + (sp.cost - hero.mana) + ' 点';
        else if (!targets.length) extra = spellEmptyReason(id);
        else extra = '可用目标 ' + targets.length + ' 个';
        html += '<button type="button" class="tb-spell' + (usable ? '' : ' is-unavailable') + '" data-spell-id="' + esc(id) + '" aria-disabled="' + (usable ? 'false' : 'true') + '">' +
          '<span class="tb-spell__top"><span class="tb-spell__icon" aria-hidden="true">' + esc(sp.icon) + '</span><span class="tb-spell__name">' + esc(sp.name) + '</span><span class="tb-spell__cost">' + sp.cost + ' 魔力</span></span>' +
          '<span class="tb-spell__meta">' + spellKindLabel(sp.kind) + ' · 射程 ' + sp.range + ' 格' + (sp.duration ? ' · 持续 ' + sp.duration + ' 回合' : '') + '</span>' +
          '<span class="tb-spell__desc">' + esc(sp.desc) + '</span>' +
          '<span class="tb-spell__status">' + esc(extra) + '</span>' +
          '</button>';
      }
      html += '</div>';
      refs.spellMenu.innerHTML = html;
      refs.spellMenu.hidden = false;
    }

    function spellKindLabel(kind) {
      return ({ damage: '伤害', defense: '防御', heal: '治疗', control: '控制', support: '增益' })[kind] || kind;
    }

    function renderHint() {
      var active = C.getActiveUnit(state);
      var hint, sub;
      if (state.ended) {
        hint = '战斗已经结束。';
        sub = '正在结算战果…';
      } else if (busy) {
        if (active && active.side === 'enemy') {
          hint = '敌方 ' + active.name + ' 正在行动…';
          sub = 'AI「' + C.DIFFICULTIES[state.difficulty].label + '」正在根据公开战况推演；请稍候。';
        } else {
          hint = '行动结算中…';
          sub = active ? '当前行动：' + active.name : '';
        }
      } else if (targeting && active) {
        if (targeting.kind === 'spell') {
          var sp = C.SPELLS[targeting.spellId];
          hint = '选择「' + sp.name + '」的目标（射程 ' + sp.range + ' 格，从当前单位计算）';
          sub = '点击高亮的单位施放；点击「取消目标」或按 Esc 返回。';
        } else {
          hint = '选择「' + active.special.name + '」的目标（射程 ' + active.special.range + ' 格）';
          sub = '点击高亮的敌人施放；点击「取消目标」或按 Esc 返回。';
        }
      } else if (active && active.side === 'player') {
        if (active.moved) {
          hint = attackableSet.size ? '已移动。点击红色高亮的敌人攻击，或点击「结束行动」。' : '已移动，但当前没有可攻击的目标。点击「结束行动」交出回合。';
          sub = '当前：' + active.name + ' ×' + active.count + ' · 移动力剩余已耗尽 · 速度 ' + C.effectiveSpeed(active);
        } else {
          hint = '点击青色地块移动；点击红色敌人攻击；也可直接使用防御、待机、特殊技或英雄魔法。';
          sub = '当前：' + active.name + ' ×' + active.count + ' · 速度 ' + C.effectiveSpeed(active) + ' / 移动 ' + C.effectiveMovement(active) + ' 格 · 第 ' + state.round + ' 回合';
        }
      } else if (active && active.side === 'enemy') {
        hint = '敌方 ' + active.name + ' 正在行动…';
        sub = '请稍候，结算完成后会轮到我方。';
      } else {
        hint = '等待行动…';
        sub = '';
      }
      refs.hint.textContent = hint;
      refs.subhint.textContent = sub;
    }

    // -----------------------------------------------------------------------
    // Tooltips
    // -----------------------------------------------------------------------

    function showUnitTooltip(uid, x, y) {
      var u = C.getUnit(state, uid);
      if (!u) return;
      refs.tooltip.innerHTML = unitTooltipHtml(u);
      refs.tooltip.hidden = false;
      positionTooltip(x, y);
    }

    function showTerrainTooltip(key, x, y) {
      var parts = String(key).split(',');
      var t = C.tileAt(state, Number(parts[0]), Number(parts[1]));
      if (!t) return;
      refs.tooltip.innerHTML = terrainTooltipHtml(t);
      refs.tooltip.hidden = false;
      positionTooltip(x, y);
    }

    function positionTooltip(x, y) {
      if (!refs.tooltip || refs.tooltip.hidden) return;
      var rect = refs.tooltip.getBoundingClientRect();
      var pad = 10;
      var left = x + 18, top = y + 18;
      if (left + rect.width > window.innerWidth - pad) left = x - rect.width - 16;
      if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
      if (top < pad) top = pad;
      if (left < pad) left = pad;
      refs.tooltip.style.left = Math.round(left) + 'px';
      refs.tooltip.style.top = Math.round(top) + 'px';
    }

    function tipStatsHtml(u) {
      var effSpd = C.effectiveSpeed(u), effMov = C.effectiveMovement(u);
      var speedTxt = effSpd === u.speed ? String(u.speed) : u.speed + ' → ' + effSpd;
      var moveTxt = effMov === u.movement ? String(u.movement) : u.movement + ' → ' + effMov;
      var col = [
        ['数量', '×' + u.count], ['单兵生命', u.hpPerUnit], ['总生命', u.hpTotal + ' / ' + u.maxHpTotal],
        ['攻击', u.atk], ['防御', u.def], ['单兵伤害', u.minDmg + '–' + u.maxDmg],
        ['速度', speedTxt], ['移动力', moveTxt], ['射程', u.ranged ? u.range : 1],
        ['弹药', u.ammo + ' / ' + u.maxAmmo], ['反击', u.retaliations + ' / ' + u.maxRetaliations], ['闪避', u.dodge + '%'],
        ['阶位', u.level + ' · ' + u.tier], ['栏位', '#' + (u.index + 1)]
      ];
      var html = '<div class="tb-tip-grid">';
      for (var i = 0; i < col.length; i++) {
        html += '<span><em>' + col[i][0] + '</em><b>' + esc(col[i][1]) + '</b></span>';
      }
      html += '</div>';
      return html;
    }

    function buffModsText(mods) {
      var bits = [];
      if (mods.defFlat) bits.push('防御 ' + (mods.defFlat > 0 ? '+' : '') + mods.defFlat);
      if (mods.damageTakenPct) bits.push('受伤 ' + (mods.damageTakenPct > 0 ? '+' : '') + Math.round(mods.damageTakenPct * 100) + '%');
      if (mods.speed) bits.push('速度 ' + (mods.speed > 0 ? '+' : '') + mods.speed);
      if (mods.movement) bits.push('移动 ' + (mods.movement > 0 ? '+' : '') + mods.movement);
      if (mods.atkPct) bits.push('攻击 ' + (mods.atkPct > 0 ? '+' : '') + Math.round(mods.atkPct * 100) + '%');
      return bits.join('，') || '无';
    }

    function unitTooltipHtml(u) {
      var src = unitSrc(u);
      var isFailed = !!failedImages[src];
      var html = '<div class="tb-tip-head">' +
        '<span class="tb-tip-portrait' + (isFailed ? ' is-fallback' : '') + '"><img class="tb-tip-img' + (isFailed ? ' is-missing' : '') + '" src="' + esc(src) + '" alt=""><span>' + esc(firstChar(u.name)) + '</span></span>' +
        '<span class="tb-tip-title"><strong>' + esc(u.name) + '</strong><small>' + (u.side === 'player' ? '我方' : '敌方') + ' · ' + esc(u.role) + '</small></span>' +
        '<span class="tb-tip-count">×' + u.count + '</span>' +
        '</div>';
      html += tipStatsHtml(u);
      var t = u.pos ? C.tileAt(state, u.pos) : null;
      if (t) {
        html += '<div class="tb-tip-block"><span class="tb-tip-label">所在地形</span><b>' + esc(t.name) + '</b> <small>(' + t.x + ',' + t.y + ') · ' + (t.blocked ? '不可通行' : '移动消耗 ' + t.cost) + '</small><div class="tb-tip-small">' + esc(t.desc) + '</div></div>';
      }
      html += '<div class="tb-tip-block"><span class="tb-tip-label">状态</span><b>' + (u.status && u.status.defending ? '防御姿态（防御 +3，受伤 -25%）' : (u.moved ? '本回合已移动' : '正常')) + '</b>' +
        (u.buffs.length ? '<div class="tb-tip-buffs">' + u.buffs.map(function (b) { return '<span class="tb-tip-buff"><b>' + esc(b.name) + '</b> · 剩余 ' + b.rounds + ' 回合 · ' + esc(buffModsText(b.mods || {})) + '</span>'; }).join('') + '</div>' : '<div class="tb-tip-small">无增益或减益效果</div>') +
        '</div>';
      if (u.special) {
        html += '<div class="tb-tip-block tb-tip-special"><span class="tb-tip-label">特殊技能</span><b>' + esc(u.special.name) + '</b> <small>剩余 ' + u.special.usesLeft + ' / ' + u.special.maxUses + ' 次</small><div class="tb-tip-small">' + esc(u.special.desc) + '</div></div>';
      }
      var active = C.getActiveUnit(state);
      if (active && active.side === 'player' && u.side === 'enemy' && state.round > 0 && active.uid !== u.uid) {
        html += forecastHtml(active, u);
      }
      if (targeting && targetSet.has(u.uid)) {
        var spellName = targeting.kind === 'spell' && C.SPELLS[targeting.spellId] ? C.SPELLS[targeting.spellId].name : '特殊技能';
        html += '<div class="tb-tip-target-note">当前瞄准：点击此单位施放「' + esc(spellName) + '」。</div>';
      }
      return html;
    }

    function forecastHtml(active, target) {
      var pv = C.previewDamage(state, active.uid, target.uid);
      if (!pv || !pv.ok) {
        return '<div class="tb-tip-forecast"><div class="tb-tip-section-title">交战预估</div><div class="tb-forecast-warn">无法攻击：' + esc(pv && pv.error ? pv.error : '条件不足') + '</div></div>';
      }
      var modes = C.getAttackModes(state, active.uid, target.uid);
      var modeLabel = pv.mode === 'ranged' ? '远程射击' : '近战攻击';
      var note;
      if (pv.valid) {
        note = modeLabel + ' · 距离 ' + pv.distance + ' 格';
      } else if (active.ranged && active.ammo <= 0 && pv.mode === 'melee' && pv.distance > 1) {
        note = '弹药耗尽 · 需先移动到相邻格才能近战';
      } else if (pv.mode === 'ranged') {
        note = '超出射程（' + pv.distance + ' / ' + active.range + ' 格），需先移动靠近';
      } else {
        note = '需先移动到相邻格才能近战';
      }
      var html = '<div class="tb-tip-forecast">';
      html += '<div class="tb-tip-section-title">交战预估 <small>' + esc(active.name) + ' → ' + esc(target.name) + '</small></div>';
      html += '<div class="tb-forecast-nums"><span>预计伤害 <b>' + pv.min + '–' + pv.max + '</b></span><span>预计击杀 <b>' + pv.killsMin + '–' + pv.killsMax + '</b></span></div>';
      html += '<div class="tb-forecast-note">' + esc(note) + '</div>';
      if (pv.retaliation) {
        html += '<div class="tb-forecast-warn">⚠ 目标尚可反击（剩余 ' + target.retaliations + ' 次）';
        if (pv.retaliationPreview) {
          html += '；预计反击 ' + pv.retaliationPreview.min + '–' + pv.retaliationPreview.max + ' 伤害，损失 ' + pv.retaliationPreview.killsMin + '–' + pv.retaliationPreview.killsMax + ' 人';
        }
        html += '。</div>';
      } else if (pv.mode === 'ranged') {
        html += '<div class="tb-forecast-safe">远程攻击 · 不会触发反击</div>';
      } else {
        html += '<div class="tb-forecast-safe">目标本回合无法反击。</div>';
      }
      if (modes.length > 1) html += '<div class="tb-forecast-note">目标相邻：自动攻击会优先用远程（消耗弹药、不受反击）；近战也可用，但会触发反击。</div>';
      html += '</div>';
      return html;
    }

    function terrainTooltipHtml(t) {
      var c = t.combat;
      var html = '<div class="tb-tip-head tb-tip-head--terrain"><span class="tb-tip-terrain-glyph tb-tip-terrain-glyph--' + t.type + '">' + esc(t.glyph) + '</span>' +
        '<span class="tb-tip-title"><strong>' + esc(t.name) + '</strong><small>坐标 (' + t.x + ',' + t.y + ') · ' + (t.blocked ? '不可通行' : '移动消耗 ' + t.cost) + '</small></span></div>';
      html += '<div class="tb-tip-small">' + esc(t.desc) + '</div>';
      html += '<div class="tb-tip-grid tb-tip-grid--terrain">' +
        '<span><em>攻击修正</em><b>' + (c.atkPct ? (c.atkPct > 0 ? '+' : '') + Math.round(c.atkPct * 100) + '%' : '0%') + '</b></span>' +
        '<span><em>防御修正</em><b>' + (c.defMod ? (c.defMod > 0 ? '+' : '') + c.defMod : '0') + '</b></span>' +
        '<span><em>远程修正</em><b>' + (c.rangedPct ? (c.rangedPct > 0 ? '+' : '') + Math.round(c.rangedPct * 100) + '%' : '0%') + '</b></span>' +
        '</div>';
      var key = t.x + ',' + t.y;
      if (reachCache.has(key)) html += '<div class="tb-tip-target-note">可到达：消耗 ' + reachCache.get(key).cost + ' 点移动力。</div>';
      return html;
    }

    // -----------------------------------------------------------------------
    // Action flows
    // -----------------------------------------------------------------------

    function snapshotUnits() {
      var snap = {};
      for (var i = 0; i < state.units.length; i++) {
        var u = state.units[i];
        if (!u.pos) continue;
        snap[u.uid] = {
          uid: u.uid, unitId: u.unitId, name: u.name, side: u.side, alive: u.alive,
          pos: { x: u.pos.x, y: u.pos.y }, count: u.count, hpTotal: u.hpTotal
        };
      }
      return snap;
    }

    function eventCursor(events) {
      var cursor = 0;
      for (var i = 0; i < events.length; i++) {
        var t = events[i].type;
        if (t === 'move') cursor += 120;
        else if (t === 'attack' || t === 'retaliation') cursor += 260;
        else if (t === 'spell' || t === 'special') cursor += 280;
        else if (t === 'death') cursor += 140;
        else if (t === 'defend') cursor += 100;
        else if (t === 'wait') cursor += 70;
      }
      return cursor;
    }

    function animationDuration(events) {
      if (reducedMotion()) return 45;
      var cursor = eventCursor(events || []);
      if (!cursor) return 240;
      return Math.max(300, cursor + 320);
    }

    function playEvents(events, beforeSnapshot) {
      if (reducedMotion() || !refs.board) return;
      var cursor = 0;
      for (var i = 0; i < events.length; i++) {
        (function (ev, at) {
          var t = ev.type;
          if (t === 'move') {
            later(function () { animateMove(ev); }, at);
            cursor += 120;
          } else if (t === 'attack' || t === 'retaliation') {
            later(function () { animateStrike(ev); }, at);
            later(function () { animateHit(ev); }, at + 105);
            cursor += 260;
          } else if (t === 'death') {
            later(function () { spawnGhost(ev); }, at + 40);
            cursor += 140;
          } else if (t === 'spell') {
            later(function () { animateSpell(ev); }, at);
            later(function () { animateSpellImpact(ev); }, at + 110);
            cursor += 280;
          } else if (t === 'special') {
            later(function () { animateSpecial(ev); }, at);
            later(function () { animateSpecialImpact(ev); }, at + 110);
            cursor += 280;
          } else if (t === 'defend') {
            later(function () { flashUnit(ev.unitUid, 'tb-anim-guard', 380); }, at);
            cursor += 100;
          } else if (t === 'wait') {
            later(function () { flashUnit(ev.unitUid, 'tb-anim-wait', 320); }, at);
            cursor += 70;
          }
        })(events[i], cursor);
      }
      // keep closure from being optimized away; actual timing is mirrored in eventCursor
      void beforeSnapshot;
    }

    function boardUnit(uid) {
      if (!refs.board) return null;
      return refs.board.querySelector('.tb-unit[data-unit-uid="' + uid + '"]');
    }

    function restartAnim(el, cls, ms) {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
      later(function () { if (el) el.classList.remove(cls); }, ms);
    }

    function flashUnit(uid, cls, ms) {
      restartAnim(boardUnit(uid), cls, ms);
    }

    function animateMove(ev) {
      var el = boardUnit(ev.unitUid);
      if (!el) return;
      var delta = deltaPixels(ev.from, ev.to);
      el.style.setProperty('--tb-move-x', delta.x.toFixed(1) + 'px');
      el.style.setProperty('--tb-move-y', delta.y.toFixed(1) + 'px');
      restartAnim(el, 'tb-anim-move', 420);
    }

    function animateStrike(ev) {
      var sourceUid = ev.attackerUid || ev.sourceUid;
      var targetUid = ev.targetUid || ev.victimUid;
      var src = C.getUnit(state, sourceUid), dst = C.getUnit(state, targetUid);
      if (!src || !dst || !src.pos || !dst.pos) return;
      var el = boardUnit(sourceUid);
      if (!el) return;
      var d = deltaPixels(src.pos, dst.pos);
      el.style.setProperty('--tb-lunge-x', (d.x * 0.42).toFixed(1) + 'px');
      el.style.setProperty('--tb-lunge-y', (d.y * 0.42).toFixed(1) + 'px');
      restartAnim(el, ev.type === 'retaliation' ? 'tb-anim-counter' : 'tb-anim-attack', 420);
    }

    function animateHit(ev) {
      var targetUid = ev.targetUid || ev.victimUid;
      var u = C.getUnit(state, targetUid);
      if (!u) return;
      var el = boardUnit(targetUid);
      if (el) restartAnim(el, 'tb-anim-hit', 430);
      if (u.pos) floatText(u.pos, '-' + ev.damage, 'damage', ev.kills ? '击杀 ' + ev.kills : '');
    }

    function spawnGhost(ev) {
      var pos = ev.pos || (ev.unitUid && C.getUnit(state, ev.unitUid) ? C.getUnit(state, ev.unitUid).pos : null);
      if (!pos) return;
      var u = C.getUnit(state, ev.unitUid);
      var cp = centerPercent(pos);
      var src = u ? unitSrc(u) : '';
      var failed = !!failedImages[src];
      var ghost = document.createElement('div');
      ghost.className = 'tb-ghost tb-anim-death' + (u ? ' tb-unit--' + u.side : '') + (failed ? ' is-fallback' : '');
      ghost.style.left = cp.x.toFixed(3) + '%';
      ghost.style.top = cp.y.toFixed(3) + '%';
      ghost.innerHTML = '<span class="tb-unit__sprite"><img class="tb-unit__img' + (failed ? ' is-missing' : '') + '" src="' + esc(src) + '" alt=""><span class="tb-unit__fallback" aria-hidden="true">' + esc(u ? firstChar(u.name) : '✕') + '</span></span>';
      refs.board.appendChild(ghost);
      later(function () { if (ghost.parentNode) ghost.parentNode.removeChild(ghost); }, 820);
    }

    function floatText(pos, text, variant, sub) {
      if (!refs.board || !pos) return;
      var cp = centerPercent(pos);
      var node = document.createElement('div');
      node.className = 'tb-float tb-float--' + (variant || 'dmg');
      node.style.left = cp.x.toFixed(3) + '%';
      node.style.top = (cp.y - 3).toFixed(3) + '%';
      node.innerHTML = '<span>' + esc(text) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '');
      refs.board.appendChild(node);
      later(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1150);
    }

    function spawnBurst(pos, variant) {
      if (!refs.board || !pos) return;
      var cp = centerPercent(pos);
      var node = document.createElement('div');
      node.className = 'tb-burst tb-burst--' + (variant || 'spell');
      node.style.left = cp.x.toFixed(3) + '%';
      node.style.top = cp.y.toFixed(3) + '%';
      var sparks = '';
      for (var k = 0; k < 8; k++) sparks += '<i style="--a:' + (k * 45) + 'deg"></i>';
      node.innerHTML = sparks;
      refs.board.appendChild(node);
      later(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 800);
    }

    function heroCardEl(side) {
      var panel = refs[side === 'player' ? 'sidePlayer' : 'sideEnemy'];
      return panel ? panel.querySelector('.tb-hero-card') : null;
    }

    function animateSpell(ev) {
      var u = C.getUnit(state, ev.casterUid);
      if (u) {
        restartAnim(boardUnit(ev.casterUid), 'tb-anim-cast', 460);
        spawnBurst(u.pos, 'spell');
      }
      var hc = heroCardEl(ev.heroSide);
      if (hc) restartAnim(hc, 'tb-hero-card--casting', 520);
    }

    function animateSpellImpact(ev) {
      var target = C.getUnit(state, ev.targetUid);
      if (!target) return;
      var el = boardUnit(ev.targetUid);
      if (ev.kind === 'damage') {
        if (el) restartAnim(el, 'tb-anim-hit', 430);
        spawnBurst(target.pos, 'spell');
        floatText(target.pos, '-' + ev.damage, 'damage', ev.kills ? '击杀 ' + ev.kills : '');
      } else if (ev.kind === 'heal') {
        if (el) restartAnim(el, 'tb-anim-heal', 620);
        floatText(target.pos, '+' + ev.heal, 'heal', ev.revived ? '补回 ' + ev.revived + ' 人' : '');
      } else {
        if (el) restartAnim(el, ev.spellId === 'slow' ? 'tb-anim-slow' : 'tb-anim-buff', 560);
        spawnBurst(target.pos, 'buff');
        if (ev.buff) floatText(target.pos, '◈ ' + ev.buff.name, 'buff', '持续 ' + ev.buff.rounds + ' 回合');
      }
    }

    function animateSpecial(ev) {
      var u = C.getUnit(state, ev.unitUid);
      if (u) {
        restartAnim(boardUnit(ev.unitUid), 'tb-anim-special', 560);
        spawnBurst(u.pos, 'special');
      }
    }

    function animateSpecialImpact(ev) {
      var target = C.getUnit(state, ev.targetUid);
      if (!target) return;
      var el = boardUnit(ev.targetUid);
      if (el) restartAnim(el, 'tb-anim-hit', 440);
      spawnBurst(target.pos, 'special');
      floatText(target.pos, '-' + ev.damage, 'damage', ev.kills ? '击杀 ' + ev.kills : '');
    }

    async function runAiTurns(token) {
      var guard = 0;
      while (token === runToken && !state.ended && guard++ < 80) {
        var active = C.getActiveUnit(state);
        if (!active || active.side !== 'enemy') break;
        await sleep(reducedMotion() ? 20 : 300);
        if (token !== runToken) return;
        var before = snapshotUnits();
        var res = null;
        try { res = C.aiTakeTurn(state, state.difficulty); }
        catch (err) { console.error('TideBattle AI error:', err); res = null; }
        if (!res || !res.ok) {
          var fallbackUid = state.activeUid;
          console.error('TideBattle AI fallback:', res && res.error);
          res = null;
          var fns = [C.defendUnit, C.skipUnit, C.waitUnit];
          for (var fi = 0; fi < fns.length && !res; fi++) {
            try { var fr = fns[fi](state, fallbackUid); if (fr && fr.ok) res = fr; } catch (e2) { /* keep trying */ }
          }
          if (!res) break;
        }
        syncSelection();
        render();
        playEvents(res.events || [], before);
        await sleep(animationDuration(res.events || []));
        if (token !== runToken) return;
        if (state.ended) break;
      }
    }

    async function performAction(fn) {
      if (busy || state.ended) return;
      var token = runToken;
      busy = true;
      targeting = null;
      spellMenuOpen = false;
      hideModal();
      hideTooltip();
      syncMenuVisibility();
      render();
      var before = snapshotUnits();
      var res;
      try { res = fn(); }
      catch (err) { console.error('TideBattle action error:', err); res = { ok: false, error: '行动执行出错：' + (err && err.message ? err.message : err) }; }
      if (!res || !res.ok) {
        busy = false;
        toast(res && res.error ? res.error : '无法执行该行动。');
        render();
        return;
      }
      syncSelection();
      render();
      playEvents(res.events || [], before);
      await sleep(animationDuration(res.events || []));
      if (token !== runToken) return;
      if (state.ended) { finishBattle(); return; }
      await runAiTurns(token);
      if (token !== runToken) return;
      if (state.ended) { finishBattle(); return; }
      busy = false;
      targeting = null;
      spellMenuOpen = false;
      syncSelection();
      render();
    }

    function startPlayerAction(fn) {
      performAction(fn).catch(function (err) {
        if (disposed) return;
        console.error('TideBattle action failed:', err);
        busy = false;
        toast('结算发生错误：' + (err && err.message ? err.message : err));
        render();
      });
    }

    async function startInitialAi() {
      var token = runToken;
      busy = true;
      syncSelection();
      render();
      try { await runAiTurns(token); }
      catch (err) { console.error('TideBattle initial AI error:', err); }
      if (token !== runToken) return;
      if (state.ended) { finishBattle(); return; }
      busy = false;
      syncSelection();
      render();
    }

    function finishBattle() {
      if (finishCalled || disposed) return;
      finishCalled = true;
      var report = C.getResult(state);
      if (!report) { dispose(); return; }
      var payload = {
        result: report.result || 'retreat',
        playerCounts: report.playerCounts.slice(),
        enemyCounts: report.enemyCounts.slice(),
        rounds: report.rounds,
        killedEnemy: report.killedEnemy
      };
      var cb = onFinish;
      dispose();
      if (cb) {
        try { cb(payload); }
        catch (err) { window.setTimeout(function () { throw err; }, 0); }
      }
    }

    // -----------------------------------------------------------------------
    // Interaction handlers
    // -----------------------------------------------------------------------

    function onResourceError(e) {
      var img = e.target;
      if (!img || img.tagName !== 'IMG') return;
      var src = img.getAttribute('src') || '';
      failedImages[src] = true;
      img.classList.add('is-missing');
      var wrap = img.closest ? img.closest('.tb-unit, .tb-ghost, .tb-hero-portrait, .tb-tip-portrait') : null;
      if (wrap) wrap.classList.add('is-fallback');
    }

    function onPointerOver(e) {
      if (!e.target || !e.target.closest) return;
      var trigger = e.target.closest('[data-unit-uid],[data-army-uid],[data-tip-uid],[data-hex]');
      if (!trigger) return;
      if (trigger === tooltipTrigger && !refs.tooltip.hidden) return;
      tooltipTrigger = trigger;
      if (trigger.hasAttribute('data-hex')) {
        showTerrainTooltip(trigger.getAttribute('data-hex'), e.clientX, e.clientY);
        return;
      }
      var uid = trigger.getAttribute('data-unit-uid') || trigger.getAttribute('data-army-uid') || trigger.getAttribute('data-tip-uid');
      showUnitTooltip(uid, e.clientX, e.clientY);
    }

    function onPointerOut(e) {
      if (!e.target || !e.target.closest) return;
      var trigger = e.target.closest('[data-unit-uid],[data-army-uid],[data-tip-uid],[data-hex]');
      if (!trigger) return;
      if (e.relatedTarget && trigger.contains && trigger.contains(e.relatedTarget)) return;
      hideTooltip();
    }

    function onPointerMove(e) {
      if (refs.tooltip && !refs.tooltip.hidden) positionTooltip(e.clientX, e.clientY);
    }

    function findArmyOrUnitElement(e) {
      if (!e.target || !e.target.closest) return null;
      return e.target.closest('[data-unit-uid],[data-army-uid]');
    }

    function onKeyDown(e) {
      if (disposed || e.key !== 'Escape') return;
      if (retreatConfirm) { e.preventDefault(); handleConfirm('retreat-cancel'); return; }
      if (targeting) { e.preventDefault(); targeting = null; render(); return; }
      if (spellMenuOpen) { e.preventDefault(); spellMenuOpen = false; render(); }
    }

    function onClick(e) {
      if (!e.target || !e.target.closest) return;
      var confirmEl = e.target.closest('[data-confirm]');
      if (confirmEl) { handleConfirm(confirmEl.getAttribute('data-confirm')); return; }
      if (retreatConfirm) return;
      if (busy) {
        if (e.target.closest('[data-action],[data-spell-id],[data-unit-uid],[data-army-uid],[data-hex]')) toast('行动结算中，请稍候…');
        return;
      }
      var actionEl = e.target.closest('[data-action]');
      if (actionEl) { handleAction(actionEl.getAttribute('data-action')); return; }
      var spellEl = e.target.closest('[data-spell-id]');
      if (spellEl) { chooseSpell(spellEl.getAttribute('data-spell-id')); return; }
      if (spellMenuOpen) { spellMenuOpen = false; syncMenuVisibility(); }
      var target = findArmyOrUnitElement(e);
      if (target) {
        handleUnitClick(target.getAttribute('data-unit-uid') || target.getAttribute('data-army-uid'));
        return;
      }
      var hexEl = e.target.closest('[data-hex]');
      if (hexEl) {
        var parts = hexEl.getAttribute('data-hex').split(',');
        handleHexClick(Number(parts[0]), Number(parts[1]));
      }
    }

    function handleAction(id) {
      if (id === 'retreat') {
        if (state.ended) { toast('战斗已经结束。'); return; }
        if (busy) { toast('行动结算中，请稍候…'); return; }
        openRetreatModal();
        return;
      }
      if (busy) { toast('行动结算中，请稍候…'); return; }
      if (id === 'cancel-target') {
        if (!targeting) { toast('当前没有正在瞄准的法术或技能。'); return; }
        targeting = null; hideTooltip(); render(); return;
      }
      var reason = actionBlockReason(id);
      if (reason) { toast(reason); return; }
      var active = C.getActiveUnit(state);
      if (!active || active.side !== 'player') { toast('现在是敌方回合，请等待敌方行动结束。'); return; }
      if (id === 'magic') {
        targeting = null;
        spellMenuOpen = !spellMenuOpen;
        hideTooltip();
        render();
        return;
      }
      if (id === 'special') { enterSpecialTargeting(); return; }
      if (spellMenuOpen) { spellMenuOpen = false; syncMenuVisibility(); }
      hideTooltip();
      if (id === 'defend') { startPlayerAction(function () { return C.defendUnit(state, active.uid); }); return; }
      if (id === 'wait') { startPlayerAction(function () { return C.waitUnit(state, active.uid); }); return; }
      if (id === 'end') { startPlayerAction(function () { return C.skipUnit(state, active.uid); }); return; }
    }

    function enterSpecialTargeting() {
      var active = C.getActiveUnit(state);
      if (!active || active.side !== 'player') { toast('现在不是己方行动回合。'); return; }
      if (active.moved) { toast('移动后无法发动特殊技能。'); return; }
      if (!active.special || active.special.usesLeft <= 0) { toast('「' + (active.special ? active.special.name : '特殊技能') + '」每战只能使用一次，已耗尽。'); return; }
      var targets = C.getSpecialTargets(state, active.uid);
      if (!targets.length) {
        toast('「' + active.special.name + '」射程 ' + active.special.range + ' 格内没有敌方目标。');
        return;
      }
      targeting = { kind: 'special' };
      spellMenuOpen = false;
      selectedUid = active.uid;
      hideTooltip();
      render();
    }

    function chooseSpell(spellId) {
      var active = C.getActiveUnit(state);
      var hero = active ? C.getHero(state, active.side) : null;
      var spell = C.SPELLS[spellId];
      if (!active || active.side !== 'player' || !hero || !spell) { toast('当前无法施放该法术。'); return; }
      if (active.moved) { toast('移动后无法施法，请先攻击或结束行动。'); return; }
      if (hero.mana < spell.cost) { toast('魔力不足：「' + spell.name + '」需要 ' + spell.cost + ' 点，当前仅有 ' + hero.mana + ' 点。'); return; }
      var targets = C.getSpellTargets(state, active.uid, spellId);
      if (!targets.length) { toast(spellEmptyReason(spellId)); return; }
      targeting = { kind: 'spell', spellId: spellId };
      spellMenuOpen = false;
      selectedUid = active.uid;
      hideTooltip();
      render();
    }

    function handleUnitClick(uid) {
      var u = C.getUnit(state, uid);
      if (!u) return;
      if (!u.alive) { toast('该单位已阵亡。'); return; }
      var active = C.getActiveUnit(state);
      if (targeting) {
        if (!active || active.side !== 'player') { targeting = null; render(); return; }
        var allowed = targeting.kind === 'spell'
          ? C.getSpellTargets(state, active.uid, targeting.spellId)
          : C.getSpecialTargets(state, active.uid);
        if (allowed.indexOf(uid) === -1) {
          toast(targeting.kind === 'spell' && C.SPELLS[targeting.spellId]
            ? '该单位不是「' + C.SPELLS[targeting.spellId].name + '」的合法目标。'
            : '该单位不在「' + (active && active.special ? active.special.name : '特殊技能') + '」的合法目标范围内。');
          return;
        }
        var chosen = targeting;
        hideTooltip();
        if (chosen.kind === 'spell') {
          startPlayerAction(function () { return C.useSpell(state, active.uid, chosen.spellId, uid); });
        } else {
          startPlayerAction(function () { return C.useSpecial(state, active.uid, uid); });
        }
        return;
      }
      if (!active) { toast(state.ended ? '战斗已经结束。' : '当前没有可行动单位。'); return; }
      if (active.side !== 'player') { toast('现在是敌方回合，请等待敌方行动结束。'); return; }
      if (u.side === 'player') {
        if (uid === active.uid) {
          selectedUid = uid;
          spellMenuOpen = false;
          hideTooltip();
          render();
        } else {
          toast('只能操作当前行动单位：' + active.name + '。');
        }
        return;
      }
      var modes = C.getAttackModes(state, active.uid, uid);
      if (modes.length) {
        selectedUid = active.uid;
        spellMenuOpen = false;
        hideTooltip();
        startPlayerAction(function () { return C.attack(state, active.uid, uid, { mode: 'auto' }); });
        return;
      }
      var pv = C.previewDamage(state, active.uid, uid);
      var msg;
      if (!pv || pv.ok === false) msg = pv && pv.error ? pv.error : '当前无法攻击该目标。';
      else if (active.ranged && active.ammo <= 0 && pv.distance > 1) msg = '弹药已耗尽，无法在 ' + pv.distance + ' 格距离攻击；请移动到相邻格后近战。';
      else if (pv.mode === 'ranged' && !pv.valid) msg = '目标距离 ' + pv.distance + ' 格，超出射程 ' + active.range + ' 格；请先移动靠近。';
      else if (pv.mode === 'melee' && !pv.valid) msg = '目标不相邻。请先移动到它旁边的格子，再点击攻击。';
      else msg = '当前无法攻击该目标。';
      toast(msg);
    }

    function handleHexClick(x, y) {
      var tile = C.tileAt(state, x, y);
      if (!tile) return;
      var occ = null;
      for (var i = 0; i < state.units.length; i++) {
        var u = state.units[i];
        if (u.alive && u.pos && u.pos.x === x && u.pos.y === y) { occ = u; break; }
      }
      if (occ) { handleUnitClick(occ.uid); return; }
      var active = C.getActiveUnit(state);
      if (targeting) { toast('请选择高亮的目标单位，或点击「取消目标」。'); return; }
      if (!active) { toast(state.ended ? '战斗已经结束。' : '当前没有可行动单位。'); return; }
      if (active.side !== 'player') { toast('现在是敌方回合，请等待敌方行动结束。'); return; }
      if (tile.blocked) { toast(tile.name + '不可通行。'); return; }
      if (active.moved) { toast('该单位本回合已经移动过，不能再次移动。'); return; }
      var cell = reachCache.get(x + ',' + y);
      if (!cell) { toast('该格不可到达：可能被单位占据或超出当前移动力。'); return; }
      hideTooltip();
      startPlayerAction(function () { return C.moveUnit(state, active.uid, { x: x, y: y }); });
    }

    function openRetreatModal() {
      if (state.ended || busy) return;
      targeting = null;
      spellMenuOpen = false;
      hideTooltip();
      retreatConfirm = true;
      refs.modal.innerHTML = '<div class="tb-modal" role="dialog" aria-modal="true" aria-labelledby="tb-modal-title">' +
        '<div class="tb-modal__sigil" aria-hidden="true">⚑</div>' +
        '<h2 id="tb-modal-title">确认撤退？</h2>' +
        '<p>撤退会立即结束这场战斗，并按当前剩余兵力返回战果。当前第 ' + state.round + ' 回合，敌方已折损 ' + C.getResult(state).killedEnemy + ' 人。</p>' +
        '<div class="tb-modal__actions"><button type="button" class="tb-btn tb-btn--plain" data-confirm="retreat-cancel">继续战斗</button><button type="button" class="tb-btn tb-btn--danger" data-confirm="retreat-yes">确认撤退</button></div>' +
        '</div>';
      refs.modal.hidden = false;
      render();
      var cancel = refs.modal.querySelector('[data-confirm="retreat-cancel"]');
      if (cancel && cancel.focus) { try { cancel.focus(); } catch (e) {} }
    }

    function handleConfirm(value) {
      if (value === 'retreat-cancel') {
        hideModal();
        render();
        if (actionBtns.retreat && actionBtns.retreat.focus) { try { actionBtns.retreat.focus(); } catch (e) {} }
        return;
      }
      if (value === 'retreat-yes') {
        hideModal();
        startRetreat();
      }
    }

    async function startRetreat() {
      if (busy || state.ended) return;
      var token = runToken;
      busy = true;
      targeting = null;
      spellMenuOpen = false;
      hideTooltip();
      render();
      var before = snapshotUnits();
      var res = C.retreat(state);
      if (!res || !res.ok) {
        busy = false;
        toast(res && res.error ? res.error : '无法撤退。');
        render();
        return;
      }
      syncSelection();
      render();
      playEvents(res.events || [], before);
      await sleep(animationDuration(res.events || []));
      if (token !== runToken) return;
      finishBattle();
    }

    function bindEvents() {
      root.addEventListener('click', onClick);
      root.addEventListener('pointerover', onPointerOver);
      root.addEventListener('pointerout', onPointerOut);
      root.addEventListener('pointermove', onPointerMove);
      root.addEventListener('error', onResourceError, true);
      document.addEventListener('keydown', onKeyDown);
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      runToken += 1;
      clearUiTimers();
      if (toastTimer) { window.clearTimeout(toastTimer); toastTimer = 0; }
      document.removeEventListener('keydown', onKeyDown);
      if (root) {
        root.removeEventListener('click', onClick);
        root.removeEventListener('pointerover', onPointerOver);
        root.removeEventListener('pointerout', onPointerOut);
        root.removeEventListener('pointermove', onPointerMove);
        root.removeEventListener('error', onResourceError, true);
        if (root.parentNode) root.parentNode.removeChild(root);
      }
      root = null;
      if (activeInstance === instance) activeInstance = null;
    }

    function start() {
      initDom();
      bindEvents();
      syncSelection();
      render();
      try { if (root && root.focus) root.focus({ preventScroll: true }); } catch (e) { /* older browsers */ }
      if (state.ended) { finishBattle(); return; }
      var active = C.getActiveUnit(state);
      if (active && active.side === 'enemy') startInitialAi();
    }

    instance = { start: start, close: dispose };
    return instance;
  }

  window.TideBattle = { open: open, close: close, version: '1.0.0' };
})();
