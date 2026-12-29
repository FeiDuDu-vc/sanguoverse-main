/* 潮藏 · 英雄行囊 — full-screen overlay UI.
   Pure rules live in tide-inventory-core.js; this file only renders and dispatches actions. */
(function (root) {
  'use strict';
  if (!root || !root.document) return;
  const doc = root.document;

  const TYPE_SHORT = { equip: '装', artifact: '器', potion: '药', scroll: '卷', material: '材', quest: '任' };
  const STAT_ICONS = { attack: '⚔', defense: '◇', hp: '♥', mana: '✦', speed: '»' };
  const SORT_LABELS = { type: '类型', rarity: '品质', name: '名称' };
  const REASON_TEXT = {
    'not-found': '行囊中已经没有这件物品了。',
    'unknown-item': '这件物品的图鉴记录缺失。',
    'not-equippable': '这件物品不能穿戴。',
    'invalid-slot': '没有这个装备部位。',
    'slot-mismatch': '物品与装备部位不匹配。',
    'not-usable': '这件物品不能直接使用。',
    'invalid-count': '数量无效，请重新选择。',
    'empty': '这个部位没有装备。'
  };

  let session = null;
  let noticeSeq = 0;

  function core() {
    const api = root.TideInventoryCore;
    if (!api) throw new Error('潮藏行囊：请先加载 tide-inventory-core.js');
    return api;
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function safeColor(value) {
    return /^#[0-9a-f]{3,8}$/i.test(String(value || '')) ? String(value) : '#c9a25e';
  }
  function heroData() {
    const data = root.HT_DATA;
    return data && Array.isArray(data.heroes) ? data.heroes : [];
  }
  function heroById(id) {
    return heroData().find(h => h && String(h.id) === String(id)) || null;
  }
  function factionByKey(key) {
    const data = root.HT_DATA;
    const factions = data && Array.isArray(data.factions) ? data.factions : [];
    return factions.find(f => f && String(f.key) === String(key)) || null;
  }
  function fmtNum(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0';
    return String(Math.round(n * 100) / 100);
  }
  function signed(value) {
    const n = Number(value) || 0;
    if (n > 0) return '+' + fmtNum(n);
    if (n < 0) return fmtNum(n);
    return '+0';
  }
  function totalQty(entries) {
    return entries.reduce((sum, entry) => sum + (Number(entry && entry.qty) || 0), 0);
  }
  function reasonText(result) {
    return (result && (result.message || REASON_TEXT[result.reason])) || '操作未完成。';
  }
  function ensureStyles() {
    if (doc.querySelector('link[href*="tide-inventory.css"]')) return;
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/css/tide-inventory.css';
    link.setAttribute('data-tci-style', 'true');
    (doc.head || doc.documentElement).appendChild(link);
  }

  function getSessionView(s) {
    const C = core();
    const project = s.project;
    const hero = heroById(s.heroId) || { id: s.heroId, name: s.heroId, faction: project.faction || '', role: '', specialty: '', specialtyDesc: '' };
    const fac = factionByKey(hero.faction) || factionByKey(project.faction) || { key: hero.faction || '', name: '无阵营', sub: '', accent: '#c9a25e', emblem: '◆', units: [] };
    const armyFac = factionByKey(project.faction) || fac;
    const inv = C.ensureInventory(project, s.heroId);
    const stats = C.computeStats(project, s.heroId);
    return { C, project, heroId: s.heroId, hero, fac, armyFac, inv, stats, sets: stats.sets };
  }

  function panelHead(kicker, title, meta) {
    return '<header class="tci-panel-head"><div class="tci-panel-heading"><span class="tci-kicker">' + esc(kicker) + '</span><h2 class="tci-panel-title">' + title + '</h2></div>' +
      (meta ? '<div class="tci-panel-meta">' + meta + '</div>' : '') + '</header>';
  }

  function portraitHtml(hero, fac) {
    const sources = [];
    if (hero.artId) sources.push('/assets/heroes/' + encodeURIComponent(hero.artId) + '.png');
    if (hero.id) sources.push('/assets/heroes/' + encodeURIComponent(hero.id) + '.png');
    if (fac && fac.key) sources.push('/assets/hongtu/stacks/hero_' + encodeURIComponent(fac.key) + '.png');
    const unique = Array.from(new Set(sources));
    const initial = String(hero.name || '?').slice(0, 1) || '?';
    return '<span class="tci-portrait-frame">' +
      '<span class="tci-portrait-fallback" aria-hidden="true">' + esc(initial) + '</span>' +
      (unique.length ? '<img class="tci-portrait-img" src="' + esc(unique[0]) + '" alt="' + esc(hero.name || '英雄') + ' 立绘" draggable="false" data-tci-img data-fallbacks="' + esc(unique.slice(1).join('|')) + '" data-fallback-index="0">' : '') +
      '</span>';
  }

  function topbarHtml(v, s) {
    const all = heroData();
    let tabs = s.showAllHeroes ? all.slice() : all.filter(h => h && h.faction === v.hero.faction);
    if (!tabs.length) tabs = all.slice();
    if (!tabs.some(h => String(h.id) === String(s.heroId))) tabs = [v.hero].concat(tabs.filter(h => String(h.id) !== String(s.heroId)));
    const tabsHtml = tabs.map(h => {
      const f = factionByKey(h.faction) || v.fac;
      const active = String(h.id) === String(s.heroId);
      return '<button type="button" class="tci-hero-tab' + (active ? ' is-active' : '') + '" data-tci-action="hero" data-hero="' + esc(h.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="' + esc((h.name || h.id) + ' · ' + (h.role || '')) + '">' +
        '<i class="tci-tab-dot" style="--tci-tab-accent:' + safeColor(f.accent) + '"></i>' +
        '<span class="tci-hero-tab-copy"><b>' + esc(h.name || h.id) + '</b><small>' + esc(f.name || h.faction || '') + '</small></span>' +
        '</button>';
    }).join('');
    return '<header class="tci-topbar">' +
      '<div class="tci-brand"><span class="tci-brandmark" aria-hidden="true">潮</span><div class="tci-brand-copy"><span class="tci-kicker">TIDE INVENTORY</span><b>潮藏 · 英雄行囊</b></div></div>' +
      '<nav class="tci-hero-tabs" aria-label="切换英雄" role="tablist">' + tabsHtml + '</nav>' +
      '<div class="tci-top-actions">' +
        '<div class="tci-scope-switch" role="group" aria-label="英雄名册范围">' +
          '<button type="button" class="tci-scope-btn' + (!s.showAllHeroes ? ' is-active' : '') + '" data-tci-action="scope" data-scope="faction" aria-pressed="' + (!s.showAllHeroes ? 'true' : 'false') + '">本阵营</button>' +
          '<button type="button" class="tci-scope-btn' + (s.showAllHeroes ? ' is-active' : '') + '" data-tci-action="scope" data-scope="all" aria-pressed="' + (s.showAllHeroes ? 'true' : 'false') + '">全部</button>' +
        '</div>' +
        '<button type="button" class="tci-close" data-tci-action="close" aria-label="关闭行囊" title="关闭 (Esc)">×</button>' +
      '</div>' +
      '</header>';
  }

  function heroCardHtml(v) {
    const h = v.hero;
    const fac = v.fac;
    return '<section class="tci-card tci-hero-card" aria-label="英雄档案">' +
      portraitHtml(h, fac) +
      '<div class="tci-hero-copy">' +
        '<span class="tci-kicker">' + esc(fac.name || '英雄') + (fac.sub ? ' · ' + esc(fac.sub) : '') + '</span>' +
        '<h1 class="tci-hero-name" id="tci-hero-name">' + esc(h.name || v.heroId) + '</h1>' +
        '<div class="tci-hero-tags">' +
          (h.title ? '<span class="tci-tag tci-tag--gold">' + esc(h.title) + '</span>' : '') +
          (h.role ? '<span class="tci-tag">' + esc(h.role) + '</span>' : '') +
          (h.specialty ? '<span class="tci-tag tci-tag--teal">' + esc(h.specialty) + '</span>' : '') +
        '</div>' +
        '<p class="tci-hero-bio">' + esc(h.specialtyDesc || h.bio || '这位英雄尚未留下行囊记录。') + '</p>' +
      '</div>' +
      '<span class="tci-hero-crest" aria-hidden="true" title="' + esc(fac.name || '') + '">' + esc(fac.emblem || '◆') + '</span>' +
      '</section>';
  }

  function miniSetsHtml(C, sets) {
    const active = sets.filter(st => st.count > 0);
    if (!active.length) return '<div class="tci-set-mini is-idle"><span class="tci-set-mini-name">神器套装</span><span class="tci-set-mini-text">同套 2 件起共鸣 · 当前未激活</span></div>';
    return active.map(st => {
      const named = st.activeEffects.map(t => t.name).join(' · ');
      const text = named
        ? named + (st.next ? ' · 还需 ' + (st.next.count - st.count) + ' 件' : ' · 已圆满')
        : '尚未共鸣 · 还需 ' + Math.max(0, (st.next ? st.next.count : st.total) - st.count) + ' 件';
      return '<div class="tci-set-mini is-active" title="' + esc(st.lore) + '"><span class="tci-set-mini-name">' + esc(st.name) + '</span><b>' + st.count + '/' + st.total + '</b><span class="tci-set-mini-text">' + esc(text) + '</span></div>';
    }).join('');
  }

  function statsCardHtml(v) {
    const C = v.C;
    const rows = C.STAT_KEYS.map(key => {
      const base = v.stats.base[key];
      const bonus = v.stats.bonus[key];
      const total = v.stats.total[key];
      const bonusClass = bonus > 0 ? 'is-plus' : bonus < 0 ? 'is-minus' : 'is-zero';
      return '<div class="tci-stat-row" data-tci-stat="' + key + '">' +
        '<span class="tci-stat-name"><i aria-hidden="true">' + (STAT_ICONS[key] || '·') + '</i>' + esc(C.STAT_NAMES[key]) + '</span>' +
        '<span class="tci-stat-cell"><small>基础</small><b>' + fmtNum(base) + '</b></span>' +
        '<span class="tci-stat-arrow" aria-hidden="true">›</span>' +
        '<span class="tci-stat-cell tci-stat-bonus ' + bonusClass + '"><small>加成</small><b>' + signed(bonus) + '</b></span>' +
        '<span class="tci-stat-arrow" aria-hidden="true">›</span>' +
        '<span class="tci-stat-cell tci-stat-total"><small>总计</small><b>' + fmtNum(total) + '</b></span>' +
        '</div>';
    }).join('');
    return '<section class="tci-card tci-stat-card" aria-label="属性总览">' +
      panelHead('ATTRIBUTES', '属性总览', '基础 → 加成 → 总计') +
      '<div class="tci-stat-list">' + rows + '</div>' +
      '<div class="tci-set-mini-list" aria-label="神器套装概览">' + miniSetsHtml(C, v.sets) + '</div>' +
      '</section>';
  }

  function equipmentCardHtml(v) {
    const C = v.C;
    const eq = v.inv.equipment;
    const count = C.EQUIPMENT_SLOTS.filter(slot => eq[slot]).length;
    const slots = C.SLOTS.map(meta => {
      const id = eq[meta.key];
      const item = id ? C.getItem(id) : null;
      if (!item) {
        return '<button type="button" class="tci-slot is-empty" data-tci-action="slot" data-slot="' + meta.key + '" data-equip-drop="' + meta.key + '" aria-label="' + esc(meta.name) + '槽位，空置。拖拽对应装备可穿戴" title="' + esc(meta.name) + ' · ' + esc(meta.empty) + '">' +
          '<span class="tci-slot-head"><span class="tci-slot-label">' + esc(meta.name) + '</span><span class="tci-slot-rarity">空置</span></span>' +
          '<span class="tci-slot-glyph tci-slot-glyph--empty" aria-hidden="true">' + esc(meta.glyph) + '</span>' +
          '<span class="tci-slot-name">' + esc(meta.empty) + '</span>' +
          '</button>';
      }
      const rarity = C.RARITY[item.rarity] || C.RARITY[1];
      return '<button type="button" class="tci-slot tci-r' + item.rarity + ' is-filled' + (item.type === 'artifact' ? ' is-artifact' : '') + '" data-tci-action="slot" data-slot="' + meta.key + '" data-equip-drop="' + meta.key + '" aria-label="' + esc(meta.name + '：' + item.name + '，' + rarity.name + '。点击卸下') + '" title="' + esc(item.name) + ' · 点击卸下">' +
        '<span class="tci-slot-head"><span class="tci-slot-label">' + esc(meta.name) + '</span><span class="tci-slot-rarity">' + (item.type === 'artifact' ? '<span class="tci-slot-mark">神装</span>' : '') + esc(rarity.name) + '</span></span>' +
        '<span class="tci-slot-glyph" aria-hidden="true">' + esc(item.icon) + '</span>' +
        '<span class="tci-slot-name">' + esc(item.name) + '</span>' +
        '</button>';
    }).join('');
    return '<section class="tci-card tci-equipment-card" aria-label="装备栏">' +
      panelHead('ARMORY', '神兵与护甲', '已装备 <b>' + count + '</b> / 9') +
      '<div class="tci-equipment-grid">' + slots + '</div>' +
      '<p class="tci-drag-hint"><span aria-hidden="true">✦</span> 拖拽行囊装备至点亮槽位穿戴 · 点击已装备槽位卸下</p>' +
      '</section>';
  }

  function armyCardHtml(v) {
    const fac = v.armyFac || v.fac;
    const units = Array.isArray(fac.units) ? fac.units : [];
    const counts = Array.isArray(v.project.counts) ? v.project.counts : [];
    const total = counts.reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0);
    let rows = '';
    if (!units.length) {
      rows = '<div class="tci-army-empty">尚未取得该阵营的兵种名册。</div>';
    } else {
      rows = units.map((unit, index) => {
        const count = Math.max(0, Number(counts[index]) || 0);
        const sprite = '/assets/hongtu/stacks/' + encodeURIComponent(unit.id) + '.png';
        const fallback = '/assets/hongtu/stacks/hero_' + encodeURIComponent(fac.key || '') + '.png';
        return '<li class="tci-unit' + (count > 0 ? '' : ' is-empty') + '" title="' + esc((unit.name || unit.id) + (unit.role ? '：' + unit.role : '')) + '">' +
          '<span class="tci-unit-art"><span class="tci-unit-initial" aria-hidden="true">' + esc(String(unit.name || '兵').slice(0, 1)) + '</span>' +
          '<img src="' + esc(sprite) + '" alt="" draggable="false" loading="lazy" data-tci-img data-fallbacks="' + esc(fallback) + '" data-fallback-index="0"></span>' +
          '<span class="tci-unit-copy"><b>' + esc(unit.name || unit.id) + '</b><small>' + esc(unit.tier || '兵种') + (unit.ranged ? ' · 远程' : '') + '</small></span>' +
          '<span class="tci-unit-count"><small>统率</small><b>×' + count + '</b></span>' +
          '</li>';
      }).join('');
    }
    return '<section class="tci-card tci-army-card" aria-label="统率部队">' +
      panelHead('ARMY', '统率部队', '总兵力 <b>' + total + '</b>') +
      '<ul class="tci-army-list" data-tci-scroll="army">' + rows + '</ul>' +
      '<p class="tci-army-note">来自当前远征世界的 7 组编制 · ' + esc(fac.name || '') + '</p>' +
      '</section>';
  }

  function itemTileHtml(C, entry, scope, s) {
    const item = C.getItem(entry.itemId);
    if (!item) return '';
    const qty = Number(entry.qty) || 0;
    const selected = s.selected && s.selected.scope === scope && s.selected.uid === entry.uid;
    const canDrag = scope === 'bag' && (item.type === 'equip' || item.type === 'artifact');
    const rarity = C.RARITY[item.rarity] || C.RARITY[1];
    return '<button type="button" class="tci-item tci-r' + item.rarity + (selected ? ' is-selected' : '') + (item.type === 'artifact' ? ' is-artifact' : '') + '" data-tci-action="select" data-scope="' + scope + '" data-uid="' + esc(entry.uid) + '" draggable="' + (canDrag ? 'true' : 'false') + '" aria-pressed="' + (selected ? 'true' : 'false') + '" aria-label="' + esc(item.name + '，' + rarity.name + '，' + C.TYPE_NAMES[item.type] + (qty > 1 ? '，数量 ' + qty : '') + (canDrag ? '，可拖拽至装备槽' : '')) + '" title="' + esc(item.name + ' · ' + rarity.name + ' · ' + C.TYPE_NAMES[item.type]) + '">' +
      '<span class="tci-item-top"><span class="tci-item-type">' + (TYPE_SHORT[item.type] || '物') + '</span></span>' +
      '<span class="tci-item-glyph" aria-hidden="true">' + esc(item.icon) + '</span>' +
      '<span class="tci-item-name">' + esc(item.name) + '</span>' +
      (qty > 1 ? '<span class="tci-item-qty">×' + qty + '</span>' : '') +
      '</button>';
  }

  function bagCardHtml(v, s) {
    const C = v.C;
    const inv = v.inv;
    const bagQty = totalQty(inv.bag);
    const storageQty = totalQty(inv.storage);
    const isStorage = s.tab === 'storage';
    const list = isStorage ? inv.storage : inv.bag;
    let grid;
    if (list.length) {
      grid = list.map(entry => itemTileHtml(C, entry, isStorage ? 'storage' : 'bag', s)).join('');
    } else {
      const claimed = !!inv.starterKit;
      let emptyAction = '';
      if (!isStorage && !claimed) {
        emptyAction = '<button type="button" class="tci-btn tci-btn--gold" data-tci-action="starter">领取初始行囊</button>';
      } else if (!isStorage) {
        emptyAction = '<span class="tci-empty-note">初始补给已领取 · 远征中获得的战利品会出现在这里。</span>';
      } else if (inv.bag.length) {
        emptyAction = '<button type="button" class="tci-btn tci-btn--small" data-tci-action="tab" data-tab="bag">返回行囊</button>';
      } else if (inv.starterKit) {
        emptyAction = '<span class="tci-empty-note">仓库空置 · 可在行囊中点击「存入仓库」保留暂时不用的物品。</span>';
      } else {
        emptyAction = '<button type="button" class="tci-btn tci-btn--small" data-tci-action="starter">领取初始行囊</button>';
      }
      grid = '<div class="tci-empty"><div class="tci-empty-glyph" aria-hidden="true">' + (isStorage ? '匣' : '囊') + '</div>' +
        '<b>' + (isStorage ? '秘藏仓库空无一物' : '行囊里还没有战利品') + '</b>' +
        '<p>' + (isStorage ? '暂时用不上的装备、材料与药剂，可以存入这里。' : '领取初始行囊，或从远征中带回新的收藏。') + '</p>' +
        emptyAction + '</div>';
    }
    const sortTools = isStorage
      ? '<span class="tci-sort-hint">仓库不排序 · 取回行囊后整理</span>'
      : '<div class="tci-sort-chips" role="group" aria-label="排序依据">' +
          C.SORT_KEYS.map(key => '<button type="button" class="tci-sort-chip' + (s.sortKey === key ? ' is-active' : '') + '" data-tci-action="sort-key" data-sort="' + key + '" aria-pressed="' + (s.sortKey === key ? 'true' : 'false') + '">' + SORT_LABELS[key] + '</button>').join('') +
        '</div>' +
        '<button type="button" class="tci-btn tci-btn--small tci-btn--gold" data-tci-action="sort">整理背包</button>';
    return '<section class="tci-card tci-bag-card" aria-label="行囊与仓库">' +
      '<div class="tci-bag-head">' +
        panelHead('SATCHEL', '行囊收藏', '共 <b>' + (bagQty + storageQty) + '</b> 件') +
        '<div class="tci-bag-controls">' +
          '<div class="tci-tabs" role="tablist" aria-label="容器切换">' +
            '<button type="button" role="tab" class="tci-tab' + (!isStorage ? ' is-active' : '') + '" aria-selected="' + (!isStorage ? 'true' : 'false') + '" data-tci-action="tab" data-tab="bag">行囊 <b>' + bagQty + '</b></button>' +
            '<button type="button" role="tab" class="tci-tab' + (isStorage ? ' is-active' : '') + '" aria-selected="' + (isStorage ? 'true' : 'false') + '" data-tci-action="tab" data-tab="storage">仓库 <b>' + storageQty + '</b></button>' +
          '</div>' +
          '<div class="tci-sort-tools">' + sortTools + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="tci-bag-grid" data-tci-scroll="bag" role="group" aria-label="' + (isStorage ? '仓库物品' : '行囊物品') + '">' + grid + '</div>' +
      '</section>';
  }

  function setPipsHtml(status) {
    return status.members.map(m => '<span class="tci-set-pip' + (m.equipped ? ' is-on' : '') + '" title="' + esc(m.name) + (m.equipped ? ' · 已装备' : ' · 未装备') + '"></span>').join('');
  }

  function setPanelHtml(C, status, detailed) {
    const thresholds = status.thresholds.map(t => {
      const isNext = status.next && t.count === status.next.count;
      return '<li class="tci-set-threshold' + (t.active ? ' is-active' : isNext ? ' is-next' : '') + '">' +
        '<span class="tci-set-badge">' + (t.active ? '已激活' : isNext ? '下一阶段' : '未达成') + '</span>' +
        '<div><b>' + t.count + ' 件 · ' + esc(t.name) + '</b><small>' + esc(t.text) + '</small></div>' +
        '</li>';
    }).join('');
    const next = status.next
      ? '<div class="tci-set-next">下一阶段还需 <b>' + Math.max(0, status.next.count - status.count) + '</b> 件：' + esc(status.next.text) + '</div>'
      : '<div class="tci-set-next is-complete">套装效果已全部激活</div>';
    const members = detailed
      ? '<div class="tci-set-members">' + status.members.map(m => '<span class="' + (m.equipped ? 'is-on' : '') + '">' + (m.equipped ? '◆' : '◇') + ' ' + esc(m.name) + ' <small>' + esc(C.SLOT_NAMES[m.slot] || '') + '</small></span>').join('') + '</div>'
      : '';
    return '<div class="tci-setbox' + (status.count > 0 ? ' is-lit' : '') + '">' +
      '<div class="tci-setbox-head"><div><span class="tci-kicker">ARTIFACT SET</span><h3>' + esc(status.name) + '</h3></div><b>' + status.count + ' / ' + status.total + '</b></div>' +
      '<div class="tci-set-pips" aria-label="已装备 ' + status.count + ' / ' + status.total + ' 件">' + setPipsHtml(status) + '</div>' +
      '<p class="tci-set-lore">' + esc(status.lore) + '</p>' +
      '<ul class="tci-set-thresholds">' + thresholds + '</ul>' +
      next + members +
      '</div>';
  }

  function resolveSelected(s, v) {
    const C = v.C;
    const sel = s.selected;
    if (!sel) return null;
    if (sel.scope === 'equipment') {
      if (!C.EQUIPMENT_SLOTS.includes(sel.slot)) return null;
      const item = C.getItem(v.inv.equipment[sel.slot]);
      if (!item) return null;
      return { scope: 'equipment', slot: sel.slot, item: item, qty: 1, uid: null, entry: null };
    }
    const list = sel.scope === 'storage' ? v.inv.storage : sel.scope === 'bag' ? v.inv.bag : null;
    if (!list) return null;
    const entry = list.find(e => e && e.uid === sel.uid);
    if (!entry) return null;
    const item = C.getItem(entry.itemId);
    if (!item) return null;
    return { scope: sel.scope, uid: entry.uid, entry: entry, item: item, qty: Number(entry.qty) || 0, slot: item.slot || null };
  }

  function emptyDetailHtml(v) {
    const C = v.C;
    return '<div class="tci-detail-empty">' +
      '<div class="tci-ornament" aria-hidden="true">◈</div>' +
      '<h3>选择一件物品</h3>' +
      '<p>点击行囊、仓库或装备栏里的物品，查看品质、属性与神器套装进度。</p>' +
      '<ul class="tci-detail-tips"><li>拖拽行囊中的装备到发亮的槽位即可穿戴</li><li>点击已装备的槽位可快速卸下</li><li>药剂与卷轴在行囊中使用一次，消耗一件</li></ul>' +
      '</div>' +
      '<div class="tci-detail-section">' +
      '<h3 class="tci-section-title">神器套装进度 <small>SET BOND</small></h3>' +
      '<div class="tci-set-stack">' + v.sets.map(st => setPanelHtml(C, st, false)).join('') + '</div>' +
      '</div>';
  }

  function actionQty(s, max) {
    const n = Math.floor(Number(s.actionQty) || 1);
    return Math.max(1, Math.min(Math.max(1, Number(max) || 1), n));
  }

  function qtyControlHtml(s, qty) {
    const n = actionQty(s, qty);
    return '<div class="tci-qty" aria-label="操作数量">' +
      '<span class="tci-qty-label">数量</span>' +
      '<button type="button" class="tci-qty-btn" data-tci-action="qty-step" data-step="-1" aria-label="减少数量">−</button>' +
      '<input class="tci-qty-input" type="number" inputmode="numeric" min="1" max="' + qty + '" step="1" value="' + n + '" data-tci-qty-input aria-label="操作数量">' +
      '<button type="button" class="tci-qty-btn" data-tci-action="qty-step" data-step="1" aria-label="增加数量">+</button>' +
      '<button type="button" class="tci-qty-btn tci-qty-all" data-tci-action="qty-max">全部</button>' +
      '</div>';
  }

  function detailActionsHtml(v, s, sel, n) {
    const C = v.C;
    const inv = v.inv;
    if (sel.scope === 'equipment') {
      return '<div class="tci-detail-actions"><button type="button" class="tci-btn tci-btn--gold" data-tci-action="unequip" data-slot="' + sel.slot + '">卸下装备</button><span class="tci-action-note">卸下后会放回行囊，属性即时重新计算。</span></div>';
    }
    if (sel.scope === 'storage') {
      return '<div class="tci-detail-actions">' +
        (sel.qty > 1 ? qtyControlHtml(s, sel.qty) : '') +
        '<div class="tci-action-row"><button type="button" class="tci-btn tci-btn--gold" data-tci-action="take" data-uid="' + esc(sel.uid) + '">取回行囊</button></div>' +
        '<span class="tci-action-note">先取回行囊，再穿戴、使用或整理。</span>' +
        '</div>';
    }
    if (s.confirmDiscard === sel.uid) {
      return '<div class="tci-discard-confirm" role="alert">' +
        '<b>确定丢弃「' + esc(sel.item.name) + '」×' + n + '？</b>' +
        '<p>丢弃后无法撤回，剩余 ' + Math.max(0, sel.qty - n) + ' 件。</p>' +
        '<div class="tci-action-row">' +
          '<button type="button" class="tci-btn tci-btn--danger" data-tci-action="discard-confirm" data-uid="' + esc(sel.uid) + '">确认丢弃</button>' +
          '<button type="button" class="tci-btn" data-tci-action="discard-cancel">取消</button>' +
        '</div>' +
        '</div>';
    }
    const isGear = sel.item.type === 'equip' || sel.item.type === 'artifact';
    const isUsable = sel.item.type === 'potion' || sel.item.type === 'scroll';
    let primary = '';
    if (isGear) {
      const occupied = !!(sel.item.slot && inv.equipment[sel.item.slot]);
      primary = '<button type="button" class="tci-btn tci-btn--gold" data-tci-action="equip" data-uid="' + esc(sel.uid) + '">' + (occupied ? '替换装备' : '装备') + '</button>';
    } else if (isUsable) {
      primary = '<button type="button" class="tci-btn tci-btn--gold" data-tci-action="use" data-uid="' + esc(sel.uid) + '">使用 ×1</button>';
    }
    return '<div class="tci-detail-actions">' +
      (sel.qty > 1 ? qtyControlHtml(s, sel.qty) : '') +
      '<div class="tci-action-row">' + primary +
        '<button type="button" class="tci-btn" data-tci-action="store" data-uid="' + esc(sel.uid) + '">存入仓库</button>' +
        '<button type="button" class="tci-btn tci-btn--danger-ghost" data-tci-action="discard-ask" data-uid="' + esc(sel.uid) + '">丢弃</button>' +
      '</div>' +
      '<span class="tci-action-note">' + (isGear ? '装备后替换下的旧物会自动放回行囊。' : isUsable ? '使用后消耗一件，效果会返回给远征结算。' : '可存入仓库保留，丢弃前会再次确认。') + '</span>' +
      '</div>';
  }

  function selectedDetailHtml(v, s, sel) {
    const C = v.C;
    const item = sel.item;
    const rarity = C.RARITY[item.rarity] || C.RARITY[1];
    const n = actionQty(s, sel.qty);
    const place = sel.scope === 'equipment' ? '已装备 · ' + (C.SLOT_NAMES[sel.slot] || '') : sel.scope === 'storage' ? '秘藏仓库 · 持有 ' + sel.qty : '行囊 · 持有 ' + sel.qty;
    const stats = C.STAT_KEYS.filter(key => item.stats && item.stats[key] !== undefined && Number(item.stats[key]) !== 0).map(key => {
      const value = Number(item.stats[key]) || 0;
      return '<div class="tci-detail-stat"><span><i aria-hidden="true">' + (STAT_ICONS[key] || '·') + '</i>' + esc(C.STAT_NAMES[key]) + '</span><b class="' + (value > 0 ? 'is-plus' : value < 0 ? 'is-minus' : '') + '">' + signed(value) + '</b></div>';
    }).join('');
    const set = item.setKey ? v.sets.find(st => st.key === item.setKey) : null;
    const effectHtml = item.effect
      ? '<div class="tci-detail-section"><h3 class="tci-section-title">使用效果</h3><div class="tci-effect-box"><span class="tci-effect-glyph" aria-hidden="true">✦</span><p>' + esc(C.effectText(item.effect)) + '</p></div></div>'
      : '';
    return '<div class="tci-detail-item tci-r' + item.rarity + '">' +
      '<div class="tci-detail-glyph" aria-hidden="true">' + esc(item.icon) + '</div>' +
      '<div class="tci-detail-headcopy">' +
        '<div class="tci-detail-chips"><span class="tci-chip tci-chip--rarity">' + esc(rarity.name) + '</span><span class="tci-chip">' + esc(C.TYPE_NAMES[item.type] || item.type) + '</span>' + (item.slot ? '<span class="tci-chip">' + esc(C.SLOT_NAMES[item.slot] || item.slot) + '</span>' : '') + '</div>' +
        '<h2 class="tci-detail-name">' + esc(item.name) + '</h2>' +
        '<p class="tci-detail-place">' + esc(place) + '<span class="tci-detail-value">估值 ◈ ' + fmtNum(item.value) + '</span></p>' +
      '</div>' +
      '</div>' +
      '<p class="tci-detail-desc">' + esc(item.desc) + '</p>' +
      (stats ? '<div class="tci-detail-section"><h3 class="tci-section-title">装备属性</h3><div class="tci-detail-stats">' + stats + '</div></div>' : '') +
      effectHtml +
      (set ? '<div class="tci-detail-section"><h3 class="tci-section-title">神器套装 <small>' + esc(set.name) + '</small></h3>' + setPanelHtml(C, set, true) + '</div>' : '') +
      detailActionsHtml(v, s, sel, n);
  }

  function detailCardHtml(v, s) {
    const sel = resolveSelected(s, v);
    const meta = sel ? esc(v.C.TYPE_NAMES[sel.item.type] || sel.item.type) : '未选择';
    return '<aside class="tci-card tci-detail-card" aria-label="物品详情">' +
      panelHead('RELIC DETAIL', '物品详情', meta) +
      '<div class="tci-detail-scroll" data-tci-scroll="detail">' +
      (sel ? selectedDetailHtml(v, s, sel) : emptyDetailHtml(v)) +
      '</div>' +
      '</aside>';
  }

  function footerHtml() {
    return '<footer class="tci-footer">' +
      '<span class="tci-footer-status"><i aria-hidden="true"></i>英雄独立行囊 · 每次改动都会写入当前远征存档</span>' +
      '<span class="tci-footer-hint">拖拽穿戴 · 点击已装备槽位卸下 · <kbd>Esc</kbd> 关闭</span>' +
      '</footer>';
  }

  function buildShellHtml(s) {
    const v = getSessionView(s);
    s.root.style.setProperty('--tci-accent', safeColor(v.fac.accent));
    s.root.style.setProperty('--tci-faction', safeColor(v.fac.accent));
    return '<div class="tci-window" role="document">' +
      topbarHtml(v, s) +
      '<main class="tci-main" data-tci-scroll="main">' +
        heroCardHtml(v) +
        statsCardHtml(v) +
        equipmentCardHtml(v) +
        armyCardHtml(v) +
        bagCardHtml(v, s) +
        detailCardHtml(v, s) +
      '</main>' +
      footerHtml() +
      '</div>' +
      '<div class="tci-notice" data-tci-notice role="status" aria-live="polite"></div>';
  }

  function paintNotice(s) {
    const el = s.root.querySelector('[data-tci-notice]');
    if (!el) return;
    const notice = s.notice;
    el.className = 'tci-notice' + (notice ? ' is-show tci-notice--' + (notice.kind || 'info') : '');
    el.textContent = notice ? notice.text : '';
  }

  function notify(s, text, kind) {
    if (!s || !s.root) return;
    if (s.noticeTimer) clearTimeout(s.noticeTimer);
    const notice = { text: String(text || ''), kind: kind || 'info', id: ++noticeSeq };
    s.notice = notice;
    paintNotice(s);
    s.noticeTimer = setTimeout(() => {
      if (session === s && s.notice === notice) {
        s.notice = null;
        s.noticeTimer = null;
        paintNotice(s);
      }
    }, 3600);
  }

  function emitChange(s, meta) {
    if (typeof s.onChange !== 'function') return true;
    try {
      s.onChange(meta || {});
      return true;
    } catch (error) {
      console.error('[TideInventory] onChange 保存回调失败', error);
      notify(s, '改动已生效，但保存回调失败：' + (error && error.message ? error.message : String(error)), 'error');
      return false;
    }
  }

  function render(s, focusRoot) {
    if (!s || session !== s) return;
    const scroll = {};
    s.root.querySelectorAll('[data-tci-scroll]').forEach(el => { scroll[el.getAttribute('data-tci-scroll')] = el.scrollTop; });
    s.root.innerHTML = buildShellHtml(s);
    s.root.dataset.hero = s.heroId;
    for (const key of Object.keys(scroll)) {
      const el = s.root.querySelector('[data-tci-scroll="' + key + '"]');
      if (el) el.scrollTop = scroll[key];
    }
    paintNotice(s);
    if (focusRoot) {
      const close = s.root.querySelector('.tci-close');
      if (close) close.focus({ preventScroll: true });
    }
  }

  function revealDetailIfCompact(s) {
    if (typeof root.matchMedia !== 'function' || !root.matchMedia('(max-width: 1120px)').matches) return;
    const detail = s.root.querySelector('.tci-detail-card');
    if (!detail || typeof detail.scrollIntoView !== 'function') return;
    const reduce = typeof root.matchMedia === 'function' && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    detail.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }

  function prepareHero(s, heroId, allowStarterKit) {
    const C = core();
    s.heroId = String(heroId);
    s.tab = 'bag';
    s.selected = null;
    s.actionQty = 1;
    s.confirmDiscard = null;
    s.drag = null;
    const inv = C.ensureInventory(s.project, s.heroId);
    let kitGiven = false;
    if (allowStarterKit && !inv.starterKit && !C.hasAnyItems(s.project, s.heroId)) {
      const result = C.giveStarterKit(s.project, s.heroId);
      if (result.ok && !result.alreadyGiven) {
        kitGiven = true;
        emitChange(s, { type: 'starter-kit', heroId: s.heroId });
      }
    }
    return { kitGiven: kitGiven };
  }

  function switchHero(s, heroId) {
    if (String(heroId) === String(s.heroId)) return;
    const previous = s.heroId;
    const result = prepareHero(s, heroId, true);
    render(s);
    const main = s.root.querySelector('.tci-main');
    if (main) main.scrollTop = 0;
    if (result.kitGiven) {
      const hero = heroById(heroId);
      notify(s, '已为「' + (hero ? hero.name : heroId) + '」备好初始行囊。', 'success');
    } else if (previous !== s.heroId) {
      const hero = heroById(heroId);
      notify(s, '已切换到「' + (hero ? hero.name : heroId) + '」的行囊。', 'info');
    }
  }

  function doEquip(s, uid, slot) {
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const entry = inv.bag.find(e => e && e.uid === uid);
    const item = entry ? C.getItem(entry.itemId) : null;
    const result = C.equip(s.project, s.heroId, uid, slot);
    if (!result.ok) {
      notify(s, reasonText(result), 'warn');
      return;
    }
    emitChange(s, { type: 'equip', heroId: s.heroId, slot: result.slot, itemId: result.itemId, previous: result.previous || null });
    s.tab = 'bag';
    s.selected = { scope: 'equipment', slot: result.slot };
    s.actionQty = 1;
    s.confirmDiscard = null;
    render(s);
    let message = '已装备「' + (item ? item.name : result.itemId) + '」';
    if (result.previous) {
      const old = C.getItem(result.previous);
      message += '，替换下的「' + (old ? old.name : result.previous) + '」已放回行囊';
    }
    notify(s, message + '。', 'success');
  }

  function doUnequip(s, slot) {
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const old = C.getItem(inv.equipment[slot]);
    const result = C.unequip(s.project, s.heroId, slot);
    if (!result.ok) {
      notify(s, reasonText(result), 'warn');
      return;
    }
    emitChange(s, { type: 'unequip', heroId: s.heroId, slot: result.slot, itemId: result.itemId });
    s.tab = 'bag';
    s.selected = { scope: 'bag', uid: result.uid };
    s.actionQty = 1;
    s.confirmDiscard = null;
    render(s);
    notify(s, '已卸下「' + (old ? old.name : result.itemId) + '」，放回行囊。', 'success');
  }

  function doUse(s, uid) {
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const entry = inv.bag.find(e => e && e.uid === uid);
    const item = entry ? C.getItem(entry.itemId) : null;
    const result = C.useItem(s.project, s.heroId, uid);
    if (!result.ok) {
      notify(s, reasonText(result), 'warn');
      return;
    }
    emitChange(s, { type: 'use', heroId: s.heroId, itemId: result.itemId, effect: result.effect });
    const stillThere = C.ensureInventory(s.project, s.heroId).bag.some(e => e && e.uid === uid);
    if (!stillThere) s.selected = null;
    s.actionQty = 1;
    s.confirmDiscard = null;
    render(s);
    notify(s, '已使用「' + (item ? item.name : result.itemId) + '」：' + C.effectText(result.effect) + '。', 'success');
  }

  function doStore(s, uid) {
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const entry = inv.bag.find(e => e && e.uid === uid);
    const item = entry ? C.getItem(entry.itemId) : null;
    const amount = actionQty(s, entry ? entry.qty : 1);
    const result = C.store(s.project, s.heroId, uid, amount);
    if (!result.ok) {
      notify(s, reasonText(result), 'warn');
      return;
    }
    emitChange(s, { type: 'store', heroId: s.heroId, itemId: result.itemId, count: result.moved });
    s.tab = 'storage';
    s.selected = { scope: 'storage', uid: result.uid };
    s.actionQty = 1;
    s.confirmDiscard = null;
    render(s);
    notify(s, '已将「' + (item ? item.name : result.itemId) + '」×' + result.moved + ' 存入仓库。', 'success');
  }

  function doTake(s, uid) {
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const entry = inv.storage.find(e => e && e.uid === uid);
    const item = entry ? C.getItem(entry.itemId) : null;
    const amount = actionQty(s, entry ? entry.qty : 1);
    const result = C.takeFromStorage(s.project, s.heroId, uid, amount);
    if (!result.ok) {
      notify(s, reasonText(result), 'warn');
      return;
    }
    emitChange(s, { type: 'take-from-storage', heroId: s.heroId, itemId: result.itemId, count: result.moved });
    s.tab = 'bag';
    s.selected = { scope: 'bag', uid: result.uid };
    s.actionQty = 1;
    s.confirmDiscard = null;
    render(s);
    notify(s, '已将「' + (item ? item.name : result.itemId) + '」×' + result.moved + ' 取回行囊。', 'success');
  }

  function doDiscard(s, uid) {
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const entry = inv.bag.find(e => e && e.uid === uid);
    const item = entry ? C.getItem(entry.itemId) : null;
    const amount = actionQty(s, entry ? entry.qty : 1);
    const result = C.discard(s.project, s.heroId, uid, amount);
    if (!result.ok) {
      notify(s, reasonText(result), 'warn');
      return;
    }
    emitChange(s, { type: 'discard', heroId: s.heroId, itemId: result.itemId, count: result.removed });
    s.confirmDiscard = null;
    if (result.remaining <= 0) s.selected = null;
    s.actionQty = 1;
    render(s);
    notify(s, '已丢弃「' + (item ? item.name : result.itemId) + '」×' + result.removed + '。', 'info');
  }

  function doSort(s, key) {
    const C = core();
    const sortKey = C.SORT_KEYS.includes(key) ? key : s.sortKey;
    const inv = C.ensureInventory(s.project, s.heroId);
    s.sortKey = sortKey;
    if (!inv.bag.length) {
      notify(s, '行囊是空的，先放些物品再整理吧。', 'info');
      render(s);
      return;
    }
    C.sortBag(s.project, s.heroId, sortKey);
    emitChange(s, { type: 'sort', heroId: s.heroId, sortKey: sortKey });
    s.tab = 'bag';
    render(s);
    notify(s, '已按「' + (SORT_LABELS[sortKey] || sortKey) + '」整理行囊。', 'info');
  }

  function doStarter(s) {
    const C = core();
    const result = C.giveStarterKit(s.project, s.heroId);
    if (result.ok && !result.alreadyGiven) {
      emitChange(s, { type: 'starter-kit', heroId: s.heroId });
      s.tab = 'bag';
      s.selected = null;
      s.actionQty = 1;
      render(s);
      notify(s, '初始行囊已备好：四件护具、药剂、卷轴与炼金材料。', 'success');
    } else if (result.alreadyGiven) {
      s.tab = 'bag';
      s.actionQty = 1;
      render(s);
      notify(s, '这位英雄已经领取过初始行囊了。', 'info');
    } else {
      notify(s, reasonText(result), 'warn');
    }
  }

  function cleanupDrag(s) {
    s.drag = null;
    if (!s.root) return;
    s.root.classList.remove('tci-is-dragging');
    s.root.querySelectorAll('.tci-drop-ready, .tci-drop-other, .tci-drop-hover, .tci-drop-bad').forEach(el => {
      el.classList.remove('tci-drop-ready', 'tci-drop-other', 'tci-drop-hover', 'tci-drop-bad');
    });
  }

  function handleImageError(event) {
    const img = event.target;
    if (!img || img.tagName !== 'IMG' || !img.hasAttribute('data-tci-img')) return;
    const fallbacks = (img.getAttribute('data-fallbacks') || '').split('|').filter(Boolean);
    let index = Number(img.getAttribute('data-fallback-index')) || 0;
    if (index < fallbacks.length) {
      img.setAttribute('data-fallback-index', String(index + 1));
      img.src = fallbacks[index];
    } else {
      img.classList.add('is-broken');
      img.removeAttribute('src');
    }
  }

  function handleDragStart(s, event) {
    const tile = event.target && event.target.closest ? event.target.closest('.tci-item[draggable="true"]') : null;
    if (!tile || !s.root.contains(tile)) return;
    const uid = tile.getAttribute('data-uid');
    if (tile.getAttribute('data-scope') !== 'bag') { event.preventDefault(); return; }
    const C = core();
    const inv = C.ensureInventory(s.project, s.heroId);
    const entry = inv.bag.find(e => e && e.uid === uid);
    const item = entry ? C.getItem(entry.itemId) : null;
    if (!item || (item.type !== 'equip' && item.type !== 'artifact')) { event.preventDefault(); return; }
    s.drag = { uid: uid, itemId: item.id, slot: item.slot };
    try {
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', uid);
        event.dataTransfer.setData('application/x-tci-item', uid);
      }
    } catch (error) { /* Some browsers restrict custom drag data; the state fallback still works. */ }
    s.root.classList.add('tci-is-dragging');
    s.root.querySelectorAll('[data-equip-drop]').forEach(el => {
      el.classList.add(el.getAttribute('data-equip-drop') === item.slot ? 'tci-drop-ready' : 'tci-drop-other');
    });
  }

  function handleDragOver(s, event) {
    if (!s.drag) return;
    const slotEl = event.target && event.target.closest ? event.target.closest('[data-equip-drop]') : null;
    if (!slotEl || !s.root.contains(slotEl)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    s.root.querySelectorAll('.tci-drop-hover, .tci-drop-bad').forEach(el => el.classList.remove('tci-drop-hover', 'tci-drop-bad'));
    slotEl.classList.add('tci-drop-hover');
    if (slotEl.getAttribute('data-equip-drop') !== s.drag.slot) slotEl.classList.add('tci-drop-bad');
  }

  function handleDragLeave(s, event) {
    const slotEl = event.target && event.target.closest ? event.target.closest('[data-equip-drop]') : null;
    if (!slotEl) return;
    if (event.relatedTarget && slotEl.contains(event.relatedTarget)) return;
    slotEl.classList.remove('tci-drop-hover', 'tci-drop-bad');
  }

  function handleDrop(s, event) {
    const slotEl = event.target && event.target.closest ? event.target.closest('[data-equip-drop]') : null;
    if (!slotEl || !s.drag) return;
    event.preventDefault();
    let uid = s.drag.uid;
    try { uid = event.dataTransfer.getData('text/plain') || uid; } catch (error) { /* use state fallback */ }
    const slot = slotEl.getAttribute('data-equip-drop');
    cleanupDrag(s);
    doEquip(s, uid, slot);
  }

  function handleClick(s, event) {
    if (event.target === s.root) { close(); return; }
    const el = event.target && event.target.closest ? event.target.closest('[data-tci-action]') : null;
    if (!el || !s.root.contains(el)) return;
    const action = el.getAttribute('data-tci-action');
    if (action === 'close') { close(); return; }
    if (action === 'select') {
      s.selected = { scope: el.getAttribute('data-scope'), uid: el.getAttribute('data-uid') };
      s.actionQty = 1;
      s.confirmDiscard = null;
      render(s);
      revealDetailIfCompact(s);
      return;
    }
    if (action === 'slot') {
      const slot = el.getAttribute('data-slot');
      const inv = core().ensureInventory(s.project, s.heroId);
      if (inv.equipment[slot]) doUnequip(s, slot);
      else notify(s, '这个槽位空置：把行囊里对应部位的装备拖到这里即可穿戴。', 'info');
      return;
    }
    if (action === 'unequip') { doUnequip(s, el.getAttribute('data-slot')); return; }
    if (action === 'equip') { doEquip(s, el.getAttribute('data-uid'), ''); return; }
    if (action === 'use') { doUse(s, el.getAttribute('data-uid')); return; }
    if (action === 'store') { doStore(s, el.getAttribute('data-uid')); return; }
    if (action === 'take') { doTake(s, el.getAttribute('data-uid')); return; }
    if (action === 'discard-ask') { s.confirmDiscard = el.getAttribute('data-uid'); render(s); return; }
    if (action === 'discard-cancel') { s.confirmDiscard = null; render(s); return; }
    if (action === 'discard-confirm') { doDiscard(s, el.getAttribute('data-uid')); return; }
    if (action === 'sort') { doSort(s, s.sortKey); return; }
    if (action === 'sort-key') { doSort(s, el.getAttribute('data-sort')); return; }
    if (action === 'tab') {
      s.tab = el.getAttribute('data-tab') === 'storage' ? 'storage' : 'bag';
      s.selected = null;
      s.actionQty = 1;
      s.confirmDiscard = null;
      render(s);
      return;
    }
    if (action === 'hero') { switchHero(s, el.getAttribute('data-hero')); return; }
    if (action === 'scope') { s.showAllHeroes = el.getAttribute('data-scope') === 'all'; render(s); return; }
    if (action === 'starter') { doStarter(s); return; }
    if (action === 'qty-step') {
      const sel = resolveSelected(s, getSessionView(s));
      if (!sel) return;
      const step = Number(el.getAttribute('data-step')) || 0;
      s.actionQty = actionQty(s, sel.qty) + step;
      s.actionQty = actionQty(s, sel.qty);
      render(s);
      return;
    }
    if (action === 'qty-max') {
      const sel = resolveSelected(s, getSessionView(s));
      if (!sel) return;
      s.actionQty = sel.qty;
      render(s);
    }
  }

  function handleInput(s, event) {
    const input = event.target;
    if (!input || !input.hasAttribute || !input.hasAttribute('data-tci-qty-input')) return;
    const sel = resolveSelected(s, getSessionView(s));
    if (!sel) return;
    if (input.value === '') { s.actionQty = 1; return; }
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) { s.actionQty = 1; return; }
    const value = Math.floor(raw);
    s.actionQty = Math.max(1, Math.min(sel.qty, value));
    if (raw !== s.actionQty) input.value = String(s.actionQty);
  }

  function bindSession(s) {
    s.listeners = [];
    const add = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      s.listeners.push([target, type, handler, options]);
    };
    add(s.root, 'click', event => handleClick(s, event));
    add(s.root, 'input', event => handleInput(s, event));
    add(s.root, 'error', event => handleImageError(event), true);
    add(s.root, 'dragstart', event => handleDragStart(s, event));
    add(s.root, 'dragover', event => handleDragOver(s, event));
    add(s.root, 'dragleave', event => handleDragLeave(s, event));
    add(s.root, 'drop', event => handleDrop(s, event));
    add(s.root, 'dragend', () => cleanupDrag(s));
    add(doc, 'keydown', event => {
      if (session !== s) return;
      if (event.key === 'Escape' || event.key === 'Esc') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }, true);
  }

  function cleanupSession(s) {
    if (s.noticeTimer) clearTimeout(s.noticeTimer);
    if (s.listeners) {
      for (const [target, type, handler, options] of s.listeners) target.removeEventListener(type, handler, options);
    }
    if (s.root && s.root.parentNode) s.root.parentNode.removeChild(s.root);
    if (doc.documentElement) doc.documentElement.classList.remove('tci-scroll-lock');
  }

  function close() {
    const old = session;
    if (!old) return;
    session = null;
    cleanupSession(old);
    if (typeof old.onClose === 'function') {
      try { old.onClose(); } catch (error) { console.error('[TideInventory] onClose 回调失败', error); }
    }
  }

  function isOpen() {
    return !!session;
  }

  function open(options) {
    if (!root.document) throw new Error('TideInventory.open 只能在浏览器中使用');
    const C = core();
    const opts = options || {};
    const project = opts.project;
    if (!project || typeof project !== 'object') throw new TypeError('TideInventory.open 需要 project');
    let heroId = opts.heroId || project.heroId || (heroData()[0] && heroData()[0].id);
    if (heroId === undefined || heroId === null || heroId === '') throw new TypeError('TideInventory.open 需要 heroId');
    heroId = String(heroId);
    ensureStyles();
    if (session) close();

    const overlay = doc.createElement('div');
    overlay.className = 'tci-overlay';
    overlay.id = 'tci-overlay';
    overlay.tabIndex = -1;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '潮藏 · 英雄行囊');
    doc.body.appendChild(overlay);
    doc.documentElement.classList.add('tci-scroll-lock');

    const s = {
      project: project, heroId: heroId, root: overlay,
      onChange: typeof opts.onChange === 'function' ? opts.onChange : null,
      onClose: typeof opts.onClose === 'function' ? opts.onClose : null,
      showAllHeroes: false, tab: 'bag', sortKey: 'type', selected: null,
      actionQty: 1, confirmDiscard: null, notice: null, noticeTimer: null, drag: null
    };
    session = s;
    bindSession(s);
    const prep = prepareHero(s, s.heroId, opts.autoStarterKit !== false);
    render(s, true);
    if (prep.kitGiven) {
      const hero = heroById(s.heroId);
      notify(s, '已为「' + (hero ? hero.name : s.heroId) + '」备好初始行囊，可拖拽穿戴装备。', 'success');
    }
    return {
      close: close,
      refresh: function () { if (session === s) render(s); }
    };
  }

  root.TideInventory = {
    open: open,
    close: close,
    isOpen: isOpen
  };
})(typeof window !== 'undefined' ? window : globalThis);
