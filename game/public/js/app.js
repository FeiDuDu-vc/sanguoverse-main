'use strict';
/* ==========================================================================
   跨时空三国杀 · 文明对决 — 前端应用（原生 JS）
   ========================================================================== */

const TOKEN_KEY = 'dsh_sg_token';
const SOUND_KEY = 'dsh_sg_sound';
const LAYOUT_KEY = 'dsh_sg_layout';
const LAYOUT_VIEWPORT_MOBILE = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
const LAYOUT_VIEWPORT_DESKTOP = 'width=1100';
let commentComposing = false;
let modalScrollMemo = {};

const S = {
  catalog: null,
  token: null,
  state: null,
  user: null,
  room: null,
  roomUnread: 0,
  game: null,
  lobby: [],
  view: 'loading',
  nav: 'home',
  authMode: 'login',
  authError: '',
  modal: null,
  busy: false,
  es: null,
  sseErrorShown: false,
  setup: null,
  setupMoreOpen: false,
  quickChatDraft: null,
  gallery: { tab: 'cards', civ: 'all', kind: 'all' },
  battleGallery: { tab: 'cards', civ: 'all', kind: 'all' },
  profileFilter: 'all',
  shopUI: { tab: 'draw' },
  shopReveal: null,
  navExpanded: false,
  friendData: null,
  friendChat: null,
  friendBusy: false,
  spectate: null,
  publicProfile: null,
  publicProfileId: null,
  roomPick: null,
  deckUI: null,
  network: null,
  pendingRoomCode: null,
  sound: localStorage.getItem(SOUND_KEY) !== 'off',
  gameUI: null,
  logOpenGroups: new Set(),
  ornamentSpawn: null,
  battlePreload: null,
  assetCache: new Map(),
  assetPromises: new Map(),
  assetWarmup: null,
  adminData: null,
  adminUI: { tab: 'feedback', loading: false, tried: false, error: '' },
  loading: true
};

const C = {
  cards: {}, heroes: {}, civs: {}, cardsList: [], heroesList: [], rules: [], slots: {}, summons: {},
  aiNames: {}, tutorialDecks: {}, decks: {}, version: '',
  cardQualities: [], cardQualitiesById: {}, followerTiers: [], followers: [], followersById: {},
  shop: null, quickChat: [], gauntlet: null,
  deckBuilder: { size: 35, baseMaxCopies: 4, weaponCap: 2, resourceCap: 2, maxSaved: 12, nameMax: 20, presets: [], recommendedByCiv: {} },
  achievements: [], cosmetics: { frames: [], followerSkins: [] }, starRules: null
};

// ------------------------------------------------------------------ tiny utils
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtTime(ts) {
  try {
    const d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  } catch (e) { return ''; }
}
function heroOf(id) { return C.heroes[id] || { name: id, title: '', hp: 0, civ: 'cn', skills: [], img: '', avatar: '' }; }
function cardOf(id) { return C.cards[id] || { name: id, typeLabel: '', desc: '', civ: 'cn', kind: 'unknown', img: `/assets/cards/${id}.png`, flavor: '' }; }
function civOf(id) {
  if (id === 'universal') return { name: '通用', short: '通用', resourceName: '通用', resourceIcon: '✦', emblem: '✦', deckName: '通用牌', color: '#e7c27a', dark: '#2a2417' };
  return C.civs[id] || { name: id, short: '', resourceName: '资源', resourceIcon: '✦', emblem: '✦' };
}
function cardTypeLine(c) {
  return c.civ === 'universal' ? c.typeLabel : `${civOf(c.civ).name} · ${c.typeLabel}`;
}
function galleryCivFilterHtml(selected, act) {
  const order = (C.civOrder && C.civOrder.length) ? C.civOrder : Object.keys(C.civs || {});
  const pairs = [['all', '全部文明']];
  for (const id of order) if (C.civs && C.civs[id]) pairs.push([id, C.civs[id].name]);
  pairs.push(['universal', '通用']);
  return pairs.map(([k, label]) => `<button type="button" class="filter-chip ${selected === k ? 'active' : ''}" data-act="${act}" data-civ="${k}">${esc(label)}</button>`).join('');
}
function followerOf(id) { return (C.followersById && C.followersById[id]) || null; }
function qualityOf(id) { return (C.cardQualitiesById && C.cardQualitiesById[id]) || { id, name: id, label: id, order: 0 }; }
function collectibleKey(heroId, qualityId) { return heroId + ':' + qualityId; }
function parseCollectibleKey(key) {
  const parts = String(key || '').split(':');
  return { heroId: parts[0] || '', quality: parts[1] || '' };
}
function sortCollectibleKeysByRarity(keys) {
  const heroOrder = new Map((C.heroesList || []).map((h, i) => [h.id, i]));
  return (keys || []).slice().sort((a, b) => {
    const ka = parseCollectibleKey(a), kb = parseCollectibleKey(b);
    const rarity = (qualityOf(kb.quality).order || 0) - (qualityOf(ka.quality).order || 0);
    if (rarity) return rarity;
    const ha = heroOrder.has(ka.heroId) ? heroOrder.get(ka.heroId) : 9999;
    const hb = heroOrder.has(kb.heroId) ? heroOrder.get(kb.heroId) : 9999;
    if (ha !== hb) return ha - hb;
    return String(a).localeCompare(String(b));
  });
}
function achievementOf(id) { return (C.achievements || []).find(a => a.id === id) || null; }
function activeCardFrame() { return (S.user && S.user.cosmetics && S.user.cosmetics.frame) || null; }
function activeFollowerSkin() { return (S.user && S.user.cosmetics && S.user.cosmetics.followerSkin) || null; }
const SKIN_PREVIEW_CARD_KEY = 'zhudi:gold';
const SKIN_PREVIEW_FOLLOWER_ID = 'huixianggeling';
function sortFollowerIdsByRarity(ids) {
  const followerOrder = new Map((C.followers || []).map((f, i) => [f.id, i]));
  return (ids || []).slice().sort((a, b) => {
    const ta = (followerOf(a) || {}).tier || 0;
    const tb = (followerOf(b) || {}).tier || 0;
    if (ta !== tb) return tb - ta;
    const ia = followerOrder.has(a) ? followerOrder.get(a) : 9999;
    const ib = followerOrder.has(b) ? followerOrder.get(b) : 9999;
    if (ia !== ib) return ia - ib;
    return String(a).localeCompare(String(b));
  });
}
function collectibleSparkHtml(quality, key, count) {
  if (quality !== 'silver' && quality !== 'gold') return '';
  let seed = 2166136261 >>> 0;
  for (const ch of String(key || '')) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619) >>> 0;
  let out = '';
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const sx = (6 + seed % 88).toFixed(1);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const sy = (5 + seed % 86).toFixed(1);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const dur = (2.2 + (seed % 1900) / 1000).toFixed(2);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const delay = (-(seed % 3500) / 1000).toFixed(2);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const size = 3 + (seed % 3);
    out += `<i style="--sx:${sx}%;--sy:${sy}%;--sd:${dur}s;--sdelay:${delay}s;--ss:${size}px"></i>`;
  }
  return out;
}
function collectibleCardHtml(key, opts = {}) {
  const { heroId, quality } = parseCollectibleKey(key);
  const h = heroOf(heroId), q = qualityOf(quality);
  const frame = opts.owned === false ? null : (opts.frame !== undefined ? opts.frame : activeCardFrame());
  const cls = ['collectible-card', `quality-${quality}`, opts.owned === false ? 'locked' : 'owned', frame ? `has-frame frame-${frame}` : '', opts.cls || ''].filter(Boolean).join(' ');
  const metalFx = opts.owned !== false && (quality === 'silver' || quality === 'gold')
    ? `<span class="metal-coat" aria-hidden="true"></span><span class="pixel-sparks" aria-hidden="true">${collectibleSparkHtml(quality, key, quality === 'gold' ? 10 : 8)}</span>`
    : '';
  return `<div class="${cls}" title="${esc(h.name)} · ${esc(q.label || q.name)}${opts.owned === false ? '（未拥有）' : ''}">
    <div class="cc-art"><img src="${esc(h.cardImg || h.img)}" alt="${esc(h.name)}" loading="lazy" draggable="false"></div>
    <div class="cc-quality">${esc(q.name)}</div>
    <div class="cc-name">${esc(h.name)}</div>
    ${opts.owned === false ? '<div class="cc-locked">未拥有</div>' : ''}
    ${metalFx}
  </div>`;
}
function followerFigureHtml(id, opts = {}) {
  const f = followerOf(id);
  if (!f) return '';
  const skin = opts.skin !== undefined ? opts.skin : activeFollowerSkin();
  const cls = ['follower-figure', `tier-${f.tier}`, `follower-${f.id}`, opts.idle ? 'is-idle' : '', skin ? `skin-${skin}` : '', opts.cls || ''].filter(Boolean).join(' ');
  return `<div class="${cls}" data-follower="${esc(f.id)}" title="${esc(f.name)} · ${esc(f.ability || f.desc || '')}">
    <div class="ff-pedestal"></div>
    <img class="ff-art" src="${esc(f.img)}" alt="${esc(f.name)}" draggable="false">
    <div class="ff-glow"></div>
    ${opts.showName === false ? '' : `<div class="ff-name">${esc(f.name)}</div>`}
  </div>`;
}
function followerActionAllowed(f, action) {
  if (!f) return false;
  if (action === 'walk') return true;
  if (action === 'sit' || action === 'interact') return f.tier >= 2;
  return false;
}
function followerActionLabel(f, action) {
  if (!f) return '';
  if (action === 'walk') return f.walkName || '走路';
  if (action === 'sit') return f.sitName || '坐下';
  if (action === 'interact') return f.specialName || '互动';
  return f.idleName || '待机';
}
function followerActionsHtml(f, cls = '') {
  if (!f) return '';
  const parts = [];
  if (followerActionAllowed(f, 'walk')) parts.push(`<button type="button" class="ff-action ${cls}" data-act="follower-action" data-action="walk" title="${esc(followerActionLabel(f, 'walk'))}">走</button>`);
  if (followerActionAllowed(f, 'sit')) parts.push(`<button type="button" class="ff-action ${cls}" data-act="follower-action" data-action="sit" title="${esc(followerActionLabel(f, 'sit'))}">坐</button>`);
  if (followerActionAllowed(f, 'interact')) parts.push(`<button type="button" class="ff-action ${cls}" data-act="follower-action" data-action="interact" title="${esc(followerActionLabel(f, 'interact'))}">互动</button>`);
  return parts.join('');
}
// 每个随从都能说话：对局动作栏在原有走 / 坐 / 互动之外固定提供「说」。
function combatFollowerActionsHtml(f, cls = '') {
  if (!f) return '';
  return `<button type="button" class="ff-action ${cls} follower-say-btn" data-act="follower-talk" title="让${esc(f.name)}说句话">说</button>${followerActionsHtml(f, cls)}`;
}
function tierOfNumber(t) { return (C.followerTiers || []).find(x => x.tier === t) || { tier: t, name: '等级 ' + t }; }
function showcaseCardsHtml(showcase, opts = {}) {
  const cards = showcase && Array.isArray(showcase.cards) ? showcase.cards : [];
  return [0, 1, 2].map(i => {
    if (cards[i]) return `<div class="showcase-card-slot ${opts.compact ? 'compact' : ''}">${collectibleCardHtml(cards[i], { cls: opts.compact ? 'mini' : '', owned: true, frame: opts.frame })}</div>`;
    return `<div class="showcase-card-slot empty ${opts.compact ? 'compact' : ''}"><span>${opts.emptyLabel || '未选择'}</span></div>`;
  }).join('');
}
function spireClearBadgeHtml(clears, opts = {}) {
  const n = Math.max(0, Math.floor(Number(clears) || 0));
  if (!n) return '';
  const interactive = !!opts.interactive;
  const tag = interactive ? 'button' : 'span';
  const attrs = interactive ? ' type="button" data-act="open-spire-clears"' : '';
  const title = `时隙尖塔已通关 ${n} 次${interactive ? ' · 点击查看详细通关信息' : ''}`;
  const label = `爬塔通关 ${n} 次${interactive ? '，点击查看详细通关信息' : ''}`;
  return `<${tag}${attrs} class="spire-clear-badge${opts.compact ? ' compact' : ''}${interactive ? ' interactive' : ''}" title="${title}" aria-label="${label}"><span class="spire-clear-medal" aria-hidden="true">✦</span><span class="spire-clear-count">爬塔通关 <b>${n}</b> 次</span></${tag}>`;
}
function spireStarsHtml(clears, opts = {}) {
  const n = Math.max(0, Math.floor(Number(clears) || 0));
  if (!n) return '';
  const cls = `spire-star-count${opts.variant ? ' ' + opts.variant : ''}`;
  const inner = `<span class="spire-star-glyph" aria-hidden="true">★</span><b>${n}</b>`;
  if (opts.interactive) return `<button type="button" class="${cls}" data-act="open-spire-clears" title="时隙尖塔通关星数 ${n} · 点击查看详细通关信息" aria-label="时隙尖塔通关星数 ${n}，点击查看详细通关信息">${inner}</button>`;
  return `<span class="${cls}" title="时隙尖塔通关星数 ${n}">${inner}</span>`;
}
function spireDateLabel(ts) {
  const n = Number(ts); if (!n) return '—';
  try { return new Date(n).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return '—'; }
}
function spireDurationLabel(ms) {
  let sec = Math.round((Number(ms) || 0) / 1000); if (sec <= 0) return '—';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return h + '时' + m + '分';
  if (m) return m + '分' + s + '秒';
  return s + '秒';
}
function modalSpireClearsHtml() {
  const u = S.user || {};
  const clears = Math.max(0, Math.floor(Number(u.spireClears) || 0));
  const wins = (Array.isArray(u.spireWins) ? u.spireWins : []).filter(w => w && typeof w === 'object').slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
  const timed = wins.filter(w => (Number(w.durationMs) || 0) > 0).sort((a, b) => Number(a.durationMs) - Number(b.durationMs));
  const best = timed[0] || null;
  const totalKills = wins.reduce((n, w) => n + (Number(w.kills) || 0), 0);
  const totalCards = wins.reduce((n, w) => n + (Number(w.cardsPlayed) || 0), 0);
  const rows = wins.slice(0, 12).map((w, i) => {
    const details = [];
    if (Number(w.durationMs) > 0) details.push('用时 ' + spireDurationLabel(w.durationMs));
    if (Number(w.kills) > 0) details.push('击败 ' + Number(w.kills));
    if (Number(w.cardsPlayed) > 0) details.push('出牌 ' + Number(w.cardsPlayed));
    if (Number(w.turns) > 0) details.push(Number(w.turns) + ' 回合');
    if (!details.length) details.push(w.heroName ? '七层全通' : '早期通关档：仅保留时间记录');
    return `<li class="spire-clear-row"><span class="scr-star" aria-hidden="true">★</span><div class="scr-main"><b>${esc(w.heroName || '时隙尖塔通关')}${w.runName ? ' · 「' + esc(w.runName) + '」' : ''}</b><small>${esc(details.join(' · '))}</small></div><time>${esc(spireDateLabel(w.at))}</time></li>`;
  }).join('');
  const summary = `<div class="spire-clear-summary">
    <div><span>通关次数</span><b>${clears}</b></div>
    <div><span>通关星数</span><b class="scs-star">★ ${clears}</b></div>
    <div><span>最近通关</span><b>${esc(spireDateLabel(wins[0] && wins[0].at))}</b></div>
    <div><span>最快用时</span><b>${esc(best ? spireDurationLabel(best.durationMs) : '—')}</b></div>
  </div>`;
  const recordNote = wins.length ? `<p class="spire-clear-record-note">最近记录内共击败 <b>${totalKills}</b> 名敌人、打出 <b>${totalCards}</b> 张牌${wins.length > 12 ? '（这里展示最近 12 次通关，服务器最多保留 20 次通关摘要）' : ''}。</p><ol class="spire-clear-list">${rows}</ol>` : '<div class="empty-note">已有通关记录，但这几次通关来自旧版本，未保存英雄、用时与战斗数据。下一次通关起会自动补充详细记录。</div>';
  return `<div class="modal spire-clears-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="card-kicker">THE SPIRE IS SILENT · 七层试炼</div>
    <h2>时隙尖塔 · 通关详情</h2>
    <p class="spire-clears-lead">完整通过七层试炼的存档已自动清除，并转化为时隙尖塔旁的 <b>★ 通关星数</b>。</p>
    ${summary}
    ${recordNote}
    <div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close">关闭</button></div>
  </div>`;
}
function showcaseFollowerHtml(showcase, opts = {}) {
  const f = showcase && showcase.follower ? followerOf(showcase.follower) : null;
  if (!f) return `<div class="showcase-follower-slot empty"><span>未携带随从</span></div>`;
  const badge = spireClearBadgeHtml(opts.spireClears, { interactive: !!opts.spireInteractive });
  return `<div class="showcase-follower-slot${badge ? ' has-spire-badge' : ''}" data-act="open-follower-detail" data-id="${esc(f.id)}" title="点击查看 ${esc(f.name)} 的设定与动作">${followerFigureHtml(f.id, { idle: opts.preview !== false, showName: false, skin: opts.skin })}${badge}</div>`;
}
const HERO_ACTOR_ART = { anubis: 'anubis', wolong: 'strategist', zhudi: 'ancient_general', machao: 'armored_spearman', stephenson: 'lantern_guard' };
const ROLE_META = {
  lord: { name: '主公', icon: '♛', team: 'A' },
  loyalist: { name: '忠臣', icon: '🛡', team: 'A' },
  rebel: { name: '反贼', icon: '⚔', team: 'B' },
  renegade: { name: '内奸', icon: '🎭', team: 'C' }
};
function isLordGame(game) { return !!(game && game.mode === 'lord'); }
function modeName(mode) {
  return mode === 'lord' ? '主公 · 身份局' : mode === '2v2' ? '2v2 组队' : mode === 'tutorial' ? '新手教程' : mode === 'gauntlet' ? '过五关斩六将' : '1v1 单挑';
}
function identityModeUnlocked() {
  return !!(S.user && S.user.tutorialDone);
}
function gauntletStageReward(index) {
  const g = C.gauntlet || { baseReward: 100, rewardStep: 25 };
  return (Number(g.baseReward) || 100) + Math.max(0, Number(index) || 0) * (Number(g.rewardStep) || 25);
}
function gauntletTotalReward(count) {
  let total = 0;
  const n = Math.max(0, Number(count) || 0);
  for (let i = 0; i < n; i++) total += gauntletStageReward(i);
  return total;
}
function gauntletDifficultyFor(index, total) {
  return Number(index) === Number(total) - 1 ? 'hard' : 'normal';
}
function quickChatItems() {
  if (S.user && Array.isArray(S.user.quickChat) && S.user.quickChat.length) return S.user.quickChat;
  return C.quickChat || [];
}
function defaultQuickChatItems() {
  return (C.quickChat || []).map(item => ({ ...item }));
}
function roleCardHtml(p, opts = {}) {
  const compact = opts.compact ? ' compact' : '';
  if (!p || !p.role) {
    return `<span class="role-card back${compact}" data-act="dark-card-info" data-kind="identity" role="button" tabindex="0" title="身份暗牌 · 点击查看说明"><i>暗</i></span>`;
  }
  const meta = ROLE_META[p.role] || { name: p.role, icon: '✦' };
  return `<span class="role-card ${esc(p.role)}${compact}" title="身份：${esc(meta.name)}"><i>${esc(meta.icon)}</i><b>${esc(meta.name)}</b></span>`;
}
function profileNameHtml(p, cls = 'pp-name') {
  if (p && p.userId && !p.isAI) {
    return `<button type="button" class="${esc(cls)} profile-link" data-act="open-profile" data-uid="${esc(p.userId)}" title="查看 ${esc(p.name || '')} 的主页">${esc(p.name || '')}</button>`;
  }
  return `<span class="${esc(cls)}">${esc(p && p.name || '')}</span>`;
}
function accountAvatarHtml(u, cls = 'avatar-mini') {
  const name = (u && u.username) || '?';
  const url = u && u.avatar;
  return `<span class="${esc(cls)} account-avatar${url ? ' has-image' : ''}">${url
    ? `<img src="${esc(url)}" alt="${esc(name)} 的头像" loading="lazy" draggable="false">`
    : esc(name.slice(0, 1))}</span>`;
}
function resourceCapFor(civId, heroId) {
  if (civId === 'eg') return 3;
  if (civId === 'ind') return heroId === 'watt' ? 4 : 3;
  if (civId === 'tide') return 3;
  if (civId === 'ember') return 3;
  return null;
}
function playerOf(game, id) { return game && game.players ? game.players.find(p => p.id === id) : null; }
function meOf(game) { return game ? playerOf(game, game.viewerId) : null; }
function safeUrlTitle(s) { return esc(s).replace(/\n/g, '&#10;'); }

function toast(text, type = '') {
  const root = document.getElementById('toasts');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = text;
  root.appendChild(el);
  setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 260); }, type === 'error' ? 3400 : 2300);
}

// ------------------------------------------------------------------ sound (WebAudio, no external files)
let audioCtx = null;
const SFX = {
  play: [[420, 0.06, 'triangle', 0.05], [620, 0.1, 'triangle', 0.04]],
  toss: [[280, 0.05, 'square', 0.03], [150, 0.14, 'sawtooth', 0.045]],
  defend: [[300, 0.05, 'sine', 0.06], [520, 0.08, 'sine', 0.04]],
  damage: [[150, 0.16, 'sawtooth', 0.07], [80, 0.2, 'square', 0.045]],
  heal: [[520, 0.08, 'sine', 0.05], [780, 0.12, 'sine', 0.04]],
  resource: [[660, 0.07, 'sine', 0.045], [990, 0.1, 'sine', 0.035]],
  summon: [[220, 0.12, 'triangle', 0.05], [330, 0.14, 'sine', 0.04]],
  equip: [[500, 0.05, 'square', 0.03], [700, 0.07, 'triangle', 0.035]],
  turn: [[392, 0.08, 'sine', 0.035], [523, 0.12, 'sine', 0.03]],
  prompt: [[700, 0.06, 'sine', 0.04], [880, 0.08, 'sine', 0.03]],
  chat: [[600, 0.03, 'sine', 0.03]],
  win: [[523, 0.12, 'triangle', 0.06], [659, 0.12, 'triangle', 0.06], [784, 0.18, 'triangle', 0.06], [1046, 0.35, 'triangle', 0.06]],
  lose: [[330, 0.18, 'sine', 0.05], [247, 0.22, 'sine', 0.05], [165, 0.35, 'sine', 0.05]],
  click: [[800, 0.025, 'sine', 0.022]],
  summonTide: [[196, 0.18, 'sine', 0.045], [294, 0.22, 'sine', 0.035], [588, 0.16, 'triangle', 0.028]],
  summonCannon: [[120, 0.18, 'sawtooth', 0.05], [70, 0.26, 'square', 0.035]],
  summonSteam: [[480, 0.07, 'sine', 0.03], [380, 0.16, 'sine', 0.025]],
  summonIron: [[150, 0.1, 'square', 0.04], [105, 0.16, 'sawtooth', 0.03]],
  summonSelect: [[720, 0.05, 'sine', 0.022], [940, 0.08, 'sine', 0.018]],
  revealRare: [[620, 0.08, 'triangle', 0.045], [830, 0.14, 'triangle', 0.04], [1240, 0.18, 'sine', 0.03]],
  revealEpic: [[523, 0.1, 'triangle', 0.05], [784, 0.12, 'triangle', 0.05], [1046, 0.18, 'triangle', 0.05], [1318, 0.22, 'sine', 0.035]],
  revealLegend: [[392, 0.12, 'triangle', 0.055], [523, 0.12, 'triangle', 0.055], [784, 0.14, 'triangle', 0.06], [1046, 0.22, 'triangle', 0.065], [1318, 0.28, 'triangle', 0.06], [1568, 0.4, 'sine', 0.045]]
};
function sfx(name) {
  if (!S.sound) return;
  const seq = SFX[name];
  if (!seq) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    let t = audioCtx.currentTime;
    for (const [freq, dur, type, gain] of seq) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t); o.stop(t + dur + 0.02);
      t += dur * 0.9;
    }
  } catch (e) { /* audio unavailable */ }
}

// ------------------------------------------------------------------ API
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (S.token) headers['Authorization'] = 'Bearer ' + S.token;
  let res;
  try {
    res = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body != null ? JSON.stringify(opts.body) : undefined });
  } catch (e) {
    const err = new Error('无法连接服务器，请确认服务器仍在运行'); err.network = true; throw err;
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok) {
    const err = new Error(data.error || `请求失败（${res.status}）`);
    err.status = res.status;
    if (res.status === 401 && !opts.noAuthRedirect) authExpired();
    throw err;
  }
  return data;
}

function authExpired() {
  if (S.token) {
    localStorage.removeItem(TOKEN_KEY);
    S.token = null;
  }
  closeSSE();
  S.user = null; S.state = null; S.room = null; S.game = null; S.view = 'auth'; S.nav = 'home';
  S.friendData = null; S.friendChat = null; S.friendBusy = false; S.spectate = null; S.navExpanded = false; S.homeStage = 'root'; S.homeWheel = null; S.homeWheelTurn = false; S.homeSelectedCiv = null; S.homeDialAngle = '0deg';
  stopSpectatePolling(); friendPollBusy = false; spectatePollBusy = false;
  S.profileFilter = 'all';
  S.busy = false; S.modal = null; S.authMode = 'login'; S.authError = '';
  render();
}
function closeSSE() {
  if (S.es) { try { S.es.close(); } catch (e) {} S.es = null; }
}
function connectSSE() {
  closeSSE();
  if (!S.token) return;
  const es = new EventSource('/api/events?token=' + encodeURIComponent(S.token));
  S.es = es;
  es.addEventListener('state', ev => {
    S.sseErrorShown = false;
    try { onServerState(JSON.parse(ev.data)); } catch (e) { console.error('SSE state error', e); }
  });
  es.addEventListener('lobby', ev => {
    try {
      const data = JSON.parse(ev.data);
      S.lobby = data.rooms || [];
      if (S.view === 'home' || S.view === 'lobby') render();
    } catch (e) { /* ignore */ }
  });
  es.addEventListener('friendMessage', ev => {
    try {
      const data = JSON.parse(ev.data), msg = data && data.message;
      if (!msg || !S.user || msg.fromId === S.user.id) return;
      if (S.friendChat && S.friendChat.withId === msg.fromId) {
        if (!S.friendChat.messages.some(m => m.id === msg.id)) S.friendChat.messages.push(msg);
        if (S.view === 'friends') render();
      } else {
        toast(`${data.fromName || '好友'}：${String(msg.text || '').slice(0, 80)}`);
      }
    } catch (e) { /* ignore */ }
  });
  es.onopen = () => { S.sseErrorShown = false; };
  es.onerror = () => {
    if (!S.sseErrorShown) {
      S.sseErrorShown = true;
      toast('与服务器的实时连接中断，正在自动重连…', 'error');
      setTimeout(async () => {
        if (!S.token) return;
        try { await api('/api/me', { noAuthRedirect: true }); }
        catch (e) { if (e.status === 401) authExpired(); }
      }, 1200);
    }
  };
}

// ------------------------------------------------------------------ state handling
function freshGameUI(gameId = null) {
  return {
    gameId, pendingId: null, selectedActionIndex: null, selectedTargetId: null, selectedCostCardUid: null,
    skillMenu: null, tempDiscard: [], reorder: null, sideTab: 'log', sideOpen: false, logHidden: false, lastLogSeq: 0,
    deadDismissed: false, turnClockKey: null, turnClockStart: null, lastTurnSeconds: null,
    sending: false, showFullLog: false, unreadChat: 0,
    followerComments: [], followerTalkNextAt: 0, followerTalkSeq: 0, followerTalkCycle: 0, followerTalkLastAt: 0
  };
}
function maxLogSeq(game) {
  if (!game || !game.log || !game.log.length) return 0;
  return game.log[game.log.length - 1].seq || 0;
}
function syncGameUI(game, prevGameId, prevPendingId) {
  if (!game) { S.gameUI = freshGameUI(null); return; }
  if (!S.gameUI || S.gameUI.gameId !== game.id) {
    S.gameUI = freshGameUI(game.id);
    if (S.logOpenGroups instanceof Set) S.logOpenGroups.clear();
    S.gameUI.lastLogSeq = maxLogSeq(game);
    S.gameUI.followerTalkSeq = S.gameUI.lastLogSeq;
    S.gameUI.followerTalkNextAt = Date.now() + 5000;
    S.gameUI.pendingId = game.pending ? game.pending.id : null;
    if (game.pending && game.pending.kind === 'reorder') S.gameUI.reorder = game.pending.cards.map(c => c.uid);
    return;
  }
  const newPendingId = game.pending ? game.pending.id : null;
  if (newPendingId !== S.gameUI.pendingId) {
    S.gameUI.pendingId = newPendingId;
    S.gameUI.selectedActionIndex = null;
    S.gameUI.selectedTargetId = null;
    S.gameUI.selectedCostCardUid = null;
    S.gameUI.skillMenu = null;
    S.gameUI.tempDiscard = [];
    S.gameUI.reorder = (game.pending && game.pending.kind === 'reorder') ? game.pending.cards.map(c => c.uid) : null;
  }
  S.gameUI.sending = false;
}
function determineView() {
  if (!S.user || !S.token) return 'auth';
  if (S.spectate) return 'spectate';
  if (S.room) {
    if (S.game && (S.room.status === 'playing' || S.room.status === 'ended' || S.room.status === 'draft')) return 'game';
    return 'room';
  }
  if (S.game) return 'game';
  const nav = S.nav || 'home';
  if (nav === 'admin' && !(S.user && S.user.admin)) return 'home';
  return nav;
}
function chatMessageKey(m) {
  return [m && m.from || '', m && m.ts || '', m && m.text || '', m && m.toId || ''].join('|');
}
function incomingChatMessages(prevChat, nextChat, viewerId) {
  if (!Array.isArray(prevChat) || !Array.isArray(nextChat)) return [];
  const seen = new Set(prevChat.map(chatMessageKey));
  return nextChat.filter(m => m && m.from !== viewerId && !seen.has(chatMessageKey(m)));
}
function isGameChatVisible() {
  if (S.view !== 'game' || !S.gameUI || S.modal) return false;
  if (S.gameUI.logHidden || S.gameUI.sideTab !== 'chat') return false;
  return window.innerWidth > 1180 || !!S.gameUI.sideOpen;
}
function isRoomChatVisible() {
  return S.view === 'room' && !S.modal;
}
function chatUnreadBadgeHtml(n, opts = {}) {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  if (!count) return '';
  const label = count > 99 ? '99+' : String(count);
  return `<span${opts.id ? ` id="${esc(opts.id)}"` : ''} class="chat-unread-badge${opts.cls ? ' ' + opts.cls : ''}" aria-label="${count} 条未读评论" title="${count} 条未读评论">${label}</span>`;
}
function notifyIncomingComments(st) {
  const oldGame = S.game, oldRoom = S.room;
  const nextGame = st && st.game, nextRoom = st && st.room;
  const gameArrivals = [], roomArrivals = [];
  if (oldGame && nextGame && oldGame.id === nextGame.id) {
    gameArrivals.push(...incomingChatMessages(oldGame.chat, nextGame.chat, nextGame.viewerId).map(m => ({ ...m, _kind: 'game' })));
  }
  const uid = (st && st.user && st.user.id) || (S.user && S.user.id) || '';
  if (oldRoom && nextRoom && oldRoom.code === nextRoom.code) {
    roomArrivals.push(...incomingChatMessages(oldRoom.chat, nextRoom.chat, uid).map(m => ({ ...m, _kind: 'room' })));
  }
  if (gameArrivals.length && !isGameChatVisible() && S.gameUI) {
    S.gameUI.unreadChat = Math.min(999, (Number(S.gameUI.unreadChat) || 0) + gameArrivals.length);
  }
  if (roomArrivals.length && !isRoomChatVisible()) {
    S.roomUnread = Math.min(999, (Number(S.roomUnread) || 0) + roomArrivals.length);
  }
  const arrivals = [...gameArrivals, ...roomArrivals];
  arrivals.slice(-3).forEach(m => {
    const text = Array.from(String(m.text || '')).slice(0, 36).join('') + (Array.from(String(m.text || '')).length > 36 ? '…' : '');
    toast((m.toId ? '🔒 收到私聊评论 · ' : '💬 收到评论 · ') + (m.name || '玩家') + '：' + text, 'info');
  });
}
function normalizeState(st) {
  if (!st) return;
  const previousRoomCode = S.room && S.room.code;
  notifyIncomingComments(st);
  S.state = st;
  S.user = st.user || S.user;
  S.room = st.room || null;
  if (previousRoomCode !== (S.room && S.room.code)) S.roomUnread = 0;
  S.game = st.game || null;
  if (st.lobby) S.lobby = st.lobby;
  if (st.friends) S.friendData = st.friends;
}
function isStaleHttpState(st) {
  if (!st || !S.state) return false;
  // SSE 可能比 HTTP 响应更早送达新状态；不要让较旧的 HTTP 响应把界面倒回去
  if (S.game && st.game && S.game.id === st.game.id && (S.game.version || 0) > (st.game.version || 0)) return true;
  if (S.room && st.room && S.room.code === st.room.code) {
    if (S.room.status === 'playing' && st.room.status !== 'ended' && st.room.status !== 'playing') return true;
    if (S.room.status === 'draft' && st.room.status === 'waiting') return true;
  }
  return false;
}
function applyState(st, opts = {}) {
  if (isStaleHttpState(st)) { S.busy = false; return false; }
  normalizeState(st);
  S.busy = false;
  syncGameUI(S.game);
  S.view = determineView();
  if (!opts.keepModal) { cancelShopReveal(); S.modal = null; }
  if (S.view === 'game' && S.game) startBattlePreloadIfNeeded(S.game);
  else releaseBattlePreload();
  if (deferRenderForComment()) return true;
  render();
  if (S.user) startBattleAssetWarmup();
  return true;
}
function onServerState(newState) {
  const oldGame = S.game;
  const newGame = newState.game;
  const sameGame = oldGame && newGame && oldGame.id === newGame.id;
  const sameVersion = sameGame && oldGame.version === newGame.version;
  if (S.view === 'game' && sameGame && sameVersion) {
    // 只有聊天、在线状态等非对局版本信息变化：不重绘整个游戏界面
    normalizeState(newState);
    S.busy = false;
    if (deferRenderForComment()) return;
    updateChatOnlyInGame();
    return;
  }
  const newLogs = sameGame && newState.game.log ? newState.game.log.filter(l => l.seq > (S.gameUI.lastLogSeq || 0)) : [];
  normalizeState(newState);
  S.busy = false;
  if (!newState.user) { return; }
  syncGameUI(newGame);
  S.view = determineView();
  if (!S.modal) { /* keep user modal open (card detail etc.) */ }
  if (S.view === 'game' && S.game) startBattlePreloadIfNeeded(S.game);
  else releaseBattlePreload();
  if (deferRenderForComment()) return;
  render();
  if (newGame && newLogs.length) {
    S.gameUI.lastLogSeq = Math.max(S.gameUI.lastLogSeq || 0, ...newLogs.map(l => l.seq));
    handleLogFx(newLogs);
    requestAnimationFrame(scrollGameLogToBottom);
  } else if (newGame) {
    S.gameUI.lastLogSeq = Math.max(S.gameUI.lastLogSeq || 0, maxLogSeq(newGame));
  }
  if (newGame && newGame.ended && newGame.endedAt) maybePlayEndSound(newGame);
}

// ------------------------------------------------------------------ init & global events
const CARD_KIND_SORT = { attack: 0, defense: 1, heal: 2, basic: 3, trick: 4, equip: 5, event: 6, resource: 7, universal: 8, unit: 9 };
function factionSortedList(list, getId, getIdCiv) {
  const order = (C.civOrder && C.civOrder.length) ? C.civOrder : Object.keys(C.civs || {});
  const civIndex = new Map(order.map((id, i) => [id, i]));
  const original = new Map((list || []).map((item, i) => [item.id, i]));
  return (list || []).slice().sort((a, b) => {
    const ac = civIndex.has(getIdCiv(a)) ? civIndex.get(getIdCiv(a)) : (getIdCiv(a) === 'universal' ? order.length : order.length + 1);
    const bc = civIndex.has(getIdCiv(b)) ? civIndex.get(getIdCiv(b)) : (getIdCiv(b) === 'universal' ? order.length : order.length + 1);
    if (ac !== bc) return ac - bc;
    const ak = CARD_KIND_SORT[a.kind] != null ? CARD_KIND_SORT[a.kind] : 99;
    const bk = CARD_KIND_SORT[b.kind] != null ? CARD_KIND_SORT[b.kind] : 99;
    if (ak !== bk) return ak - bk;
    return (original.get(a.id) || 0) - (original.get(b.id) || 0);
  });
}
function initCatalog(cat) {
  S.catalog = cat;
  C.version = cat.version;
  C.civs = cat.civs;
  C.civOrder = Array.isArray(cat.civOrder) ? cat.civOrder.slice() : Object.keys(cat.civs || {});
  C.cardsList = factionSortedList(cat.cards.slice(), c => c.id, c => c.civ);
  C.heroesList = factionSortedList(cat.heroes.slice(), h => h.id, h => h.civ);
  C.rules = cat.rules || [];
  C.slots = cat.slots || {};
  C.aiNames = cat.aiNames || {};
  C.summons = cat.summons || {};
  C.cardQualities = cat.cardQualities || [];
  C.cardQualitiesById = {}; for (const q of C.cardQualities) C.cardQualitiesById[q.id] = q;
  C.followerTiers = cat.followerTiers || [];
  C.followers = cat.followers || [];
  C.followersById = {}; for (const f of C.followers) C.followersById[f.id] = f;
  C.shop = cat.shop || null;
  C.quickChat = cat.quickChat || [];
  C.gauntlet = cat.gauntlet || { minCount: 1, maxCount: 10, defaultCount: 6, baseReward: 100, rewardStep: 25 };
  C.cards = {}; for (const c of C.cardsList) C.cards[c.id] = c;
  C.heroes = {}; for (const h of C.heroesList) C.heroes[h.id] = h;
  C.decks = cat.decks || {};
  C.tutorialDecks = cat.tutorialDecks || {};
  C.deckBuilder = cat.deckBuilder || { size: 35, baseMaxCopies: 4, weaponCap: 2, resourceCap: 2, maxSaved: 12, nameMax: 20, presets: [], recommendedByCiv: {} };
  C.achievements = cat.achievements || [];
  C.cosmetics = cat.cosmetics || { frames: [], followerSkins: [] };
  C.starRules = cat.starRules || null;
}

// ------------------------------------------------------------------ mobile battle preload
function isMobileBattlePerformanceMode() {
  const ua = navigator.userAgent || '';
  if ((navigator.userAgentData && navigator.userAgentData.mobile) || /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|OpenHarmony/i.test(ua)) return true;
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 1180) return true;
  return window.innerWidth <= 760;
}
function syncMobilePerformanceClass() {
  document.documentElement.classList.toggle('mobile-perf', isMobileBattlePerformanceMode());
}
function battlePreloadUrls(game) {
  const urls = new Set();
  const add = (url) => { if (url) urls.add(url); };
  const deckSource = game.isTutorial ? (C.tutorialDecks || {}) : (C.decks || {});
  for (const p of game.players || []) {
    const pairs = deckSource[p.civ] || [];
    for (const pair of pairs) {
      const id = Array.isArray(pair) ? pair[0] : pair;
      const card = C.cards[id];
      if (card) add(card.img);
    }
    const h = C.heroes[p.heroId];
    if (h) add(h.avatar);
  }
  // 非牌库单位（木乃伊 / 汐潮虚影 / 机械造物）也会在战斗中直接出场。
  for (const card of C.cardsList) if (!card.count) add(card.img);
  for (const s of Object.values(C.summons || {})) { add(s.img); add(s.tokenImg); }
  const fid = S.user && S.user.showcase && S.user.showcase.follower;
  if (fid) { const f = C.followersById && C.followersById[fid]; if (f) add(f.img); }
  add('/assets/ui/bg-game.jpg');
  add('/assets/ui/card-back.svg');
  add('/assets/ui/brand-emblem.png');
  return Array.from(urls);
}
const BATTLE_PREP_TIPS = [
  '长按手牌或技能，可以放大查看完整说明。',
  '手牌上限等于当前体力，受伤后别留太多牌。',
  '护盾先于护甲承受伤害，有些护盾只持续到回合结束。',
  '身份局里主公身份公开，其他身份阵亡时才会揭示。',
  '点战场 ⓘ 可以随时查看装备、状态与回合顺序。',
  '对手行动时，携带来的随从会自动待机；轮到你时会给出建议。',
  '结束出牌后，超出当前体力上限的手牌会被弃掉。',
  '每回合默认只能使用 1 张攻击牌；【机关连弩】【蒸汽锻锤】可以增加使用次数。',
  '选择攻击牌后，亮起的敌人能攻击到，变暗的敌人攻击距离不够。',
  '【太极步】既能响应攻击，也能在出牌阶段主动叠护甲，护甲上限是 5 点。',
  '【神农丹】回复 1 点体力；若体力值已满，则改为摸 1 张牌。',
  '【万物不侵】可以抵消一张计谋或事件，也可能被另一张【万物不侵】反制。',
  '【声东击西】能让攻击牌额外指定一名目标；额外目标可弃 1 张手牌令攻击无效。',
  '【借东风】先放进判定区，要到你的下个回合开始才生效，别等急了。',
  '【围魏救赵】会降低敌人的攻击距离，并给你方角色补上护甲。',
  '【反间计】让两名角色二选一：把 1 张手牌交给对方，或受到 1 点伤害。',
  '【八阵图】可以观看牌堆顶 2 张牌，按任意顺序放回，再摸 1 张。',
  '装备【机关连弩】后攻击距离 +1，并且每回合可以额外使用 1 张攻击牌。',
  '【马超·铁骑】每回合第一张攻击牌伤害 +1；目标与你同文明时再 +1。',
  '【朱棣·调兵】可以把 1 张手牌交给队友，并让其立即使用 1 张攻击牌。',
  '【阿努比斯·冥引】可以消耗祭祀值召唤木乃伊，或献祭木乃伊摸 2 张牌。',
  '【瓦特·调速器】让蒸汽上限变为 4，并且每回合首次获得蒸汽时额外 +1。',
  '有些技能能在别人的回合触发，别急着把手牌打空。'
];
function compactBattlePrepTip(text, max = 118) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}
function battlePrepTips() {
  const tips = BATTLE_PREP_TIPS.slice();
  for (const h of (C.heroesList || [])) {
    for (const s of (h.skills || [])) {
      if (s && s.name && s.desc) tips.push(`武将技能 · ${h.name}【${s.name}】：${compactBattlePrepTip(s.desc)}`);
    }
  }
  for (const card of (C.cardsList || [])) {
    if (card && card.name && card.desc) tips.push(`卡牌 · 【${card.name}】：${compactBattlePrepTip(card.desc)}`);
  }
  return tips.length ? tips : BATTLE_PREP_TIPS;
}
function renderBattlePrepTip(state) {
  const el = document.getElementById('battle-preload');
  if (!el || !state) return;
  const tips = battlePrepTips();
  if (!Number.isInteger(state.tipIndex) || state.tipIndex < 0 || state.tipIndex >= tips.length) {
    state.tipIndex = Math.floor(Math.random() * tips.length);
  }
  const textEl = el.querySelector('.bp-tip-text');
  const indexEl = el.querySelector('.bp-tip-index');
  if (textEl) textEl.textContent = tips[state.tipIndex];
  if (indexEl) indexEl.textContent = `${state.tipIndex + 1} / ${tips.length}`;
  const tipEl = el.querySelector('.bp-tip');
  if (tipEl) tipEl.setAttribute('aria-label', `小贴士 ${state.tipIndex + 1} / ${tips.length}：${tips[state.tipIndex]}。点击切换下一条`);
}
function nextBattlePrepTip() {
  const state = S.battlePreload;
  if (!state) return;
  const tips = battlePrepTips();
  state.tipIndex = ((Number.isInteger(state.tipIndex) ? state.tipIndex : -1) + 1) % tips.length;
  renderBattlePrepTip(state);
}
function battleWarmupUrls() {
  const urls = new Set();
  const add = (url) => { if (url) urls.add(url); };
  // 预载所有可能进入对局的卡牌，以及武将立绘和召唤物，开局即使遇到没预选过的组合也不用等图。
  for (const card of C.cardsList || []) add(card.img);
  for (const hero of C.heroesList || []) add(hero.avatar);
  for (const s of Object.values(C.summons || {})) { add(s.img); add(s.tokenImg); }
  const fid = S.user && S.user.showcase && S.user.showcase.follower;
  if (fid) { const f = C.followersById && C.followersById[fid]; if (f) add(f.img); }
  add('/assets/ui/bg-game.jpg');
  add('/assets/ui/card-back.svg');
  add('/assets/ui/brand-emblem.png');
  return Array.from(urls);
}
function preloadBattleImage(url) {
  if (!url) return Promise.resolve(null);
  if (S.assetCache && S.assetCache.has(url)) return Promise.resolve(S.assetCache.get(url));
  if (S.assetPromises && S.assetPromises.has(url)) return S.assetPromises.get(url);
  const promise = new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      if (S.assetPromises) S.assetPromises.delete(url);
      const ok = !!(img.naturalWidth && img.naturalHeight);
      if (ok && S.assetCache) S.assetCache.set(url, img);
      resolve(ok ? img : null);
    };
    img.onload = done;
    img.onerror = done;
    img.src = url;
  });
  if (S.assetPromises) S.assetPromises.set(url, promise);
  return promise;
}
function startBattleAssetWarmup() {
  if (S.assetWarmup || !C.cardsList || !C.cardsList.length) return;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || ''))) return;
  const urls = battleWarmupUrls();
  if (!urls.length) return;
  const state = { urls, index: 0, active: 0, loaded: 0, total: urls.length, done: false };
  S.assetWarmup = state;
  const pump = () => {
    if (S.assetWarmup !== state) return;
    while (state.active < 2 && state.index < state.urls.length) {
      const url = state.urls[state.index++];
      state.active++;
      preloadBattleImage(url).then(img => {
        if (S.assetWarmup !== state) return;
        state.active--;
        if (img) state.loaded++;
        if (state.index >= state.urls.length && state.active === 0) state.done = true;
        if (!state.done) pump();
      });
    }
    if (state.index >= state.urls.length && state.active === 0) state.done = true;
  };
  // 先让首页完成首帧与交互，再在后台慢慢加载；即使用户马上开局，也会和开局预载共用同一个请求。
  setTimeout(pump, 800);
}
function updateBattlePreloadUi(state) {
  const el = document.getElementById('battle-preload');
  if (!el) return;
  const total = Math.max(0, state.total || 0);
  const loaded = Math.min(total, state.loaded || 0);
  const pct = total ? Math.round((loaded / total) * 100) : 100;
  const bar = el.querySelector('.bp-bar i');
  if (bar) bar.style.width = pct + '%';
  const count = el.querySelector('.bp-count');
  if (count) count.textContent = `${loaded} / ${total}`;
  const pctEl = el.querySelector('.bp-percent');
  if (pctEl) pctEl.textContent = pct + '%';
}
function showBattlePreloadUi(state) {
  let el = document.getElementById('battle-preload');
  if (!el) {
    el = document.createElement('div');
    el.id = 'battle-preload';
    el.className = 'battle-preload';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `<div class="bp-panel">
      <div class="bp-seal"><img src="/assets/ui/brand-emblem.png" alt=""></div>
      <div class="bp-kicker">MOBILE BATTLE READY</div>
      <h2>正在准备本局卡牌</h2>
      <p>先把本局会用到的卡牌、英雄头像和随从图加载好，再进入战斗。</p>
      <div class="bp-bar"><i></i></div>
      <div class="bp-meta"><span class="bp-count">0 / ${Math.max(0, state.total || 0)}</span><span class="bp-percent">0%</span></div>
      <div class="bp-tip" data-act="battle-tip-next" role="button" tabindex="0" title="点击切换下一条小贴士">
        <div class="bp-tip-head"><b>小贴士</b><span class="bp-tip-index"></span></div>
        <span class="bp-tip-text"></span>
        <span class="bp-tip-tap">点击切换下一条 →</span>
      </div>
      <div class="bp-note">进入游戏后已在后台悄悄加载，首次之后会更快</div>
    </div>`;
    document.body.appendChild(el);
  }
  el.classList.remove('is-done');
  document.documentElement.classList.add('battle-preloading');
  updateBattlePreloadUi(state);
  // 小贴士只在玩家点击后切换，不再自动轮播。
  if (state.tipTimer) { clearInterval(state.tipTimer); state.tipTimer = null; }
  const tips = battlePrepTips();
  if (!Number.isInteger(state.tipIndex)) state.tipIndex = Math.floor(Math.random() * tips.length);
  state.tipIndex %= tips.length;
  renderBattlePrepTip(state);
}
function hideBattlePreloadUi(state) {
  if (S.battlePreload !== state) return;
  if (state.tipTimer) { clearInterval(state.tipTimer); state.tipTimer = null; }
  const el = document.getElementById('battle-preload');
  if (!el) { document.documentElement.classList.remove('battle-preloading'); return; }
  el.classList.add('is-done');
  setTimeout(() => {
    if (S.battlePreload !== state) return;
    const cur = document.getElementById('battle-preload');
    if (cur) cur.remove();
    document.documentElement.classList.remove('battle-preloading');
  }, 260);
}
function releaseBattlePreload() {
  if (S.battlePreload && S.battlePreload.tipTimer) { clearInterval(S.battlePreload.tipTimer); S.battlePreload.tipTimer = null; }
  S.battlePreload = null;
  const el = document.getElementById('battle-preload');
  if (el) el.remove();
  document.documentElement.classList.remove('battle-preloading');
}
function startBattlePreloadIfNeeded(game) {
  if (!game || game.ended || !isMobileBattlePerformanceMode()) return;
  if (S.battlePreload && S.battlePreload.gameId === game.id) return;
  const urls = battlePreloadUrls(game);
  // 进入游戏后已经在后台预载过的资源直接复用，真正需要展示准备页时才显示进度与 tip。
  const missing = urls.filter(url => !(S.assetCache && S.assetCache.has(url)));
  const state = { gameId: game.id, urls, total: missing.length, loaded: 0, images: [], complete: false, promise: null };
  S.battlePreload = state;
  if (!missing.length) { state.complete = true; return; }
  showBattlePreloadUi(state);
  state.promise = Promise.all(missing.map(url => preloadBattleImage(url).then(img => {
    if (S.battlePreload === state) {
      state.loaded += 1;
      updateBattlePreloadUi(state);
    }
    return img;
  }))).then(images => {
    if (S.battlePreload !== state) return;
    state.images = images;
    state.complete = true;
    updateBattlePreloadUi(state);
    hideBattlePreloadUi(state);
  }).catch(() => {
    if (S.battlePreload === state) { state.complete = true; hideBattlePreloadUi(state); }
  });
}

// ------------------------------------------------------------------ 长按悬停卡牌预览（停留 1 秒放大并展示功能）
const CARD_HOVER_DELAY = 1000;
const TOUCH_CARD_HOLD_MS = 600;
const TOUCH_TIP_HOLD_MS = 600;
let cardHoverTimer = null;
let cardHoverTarget = null;
let cardHoverPreview = null;
let cardHoverBackdrop = null;
let touchTip = null;
let touchHold = null;
let mouseHold = null;
let lastTouchAt = 0;
let suppressClickUntil = 0;
let heroHoverTimer = null;
let heroHoverTarget = null;
let collectibleHoverCell = null;
let shopCardHover = null;
let collectibleZoomState = null;
let friendPollTimer = null;
let friendPollBusy = false;
let spectatePollTimer = null;
let spectatePollBusy = false;

function hideCardHoverPreview() {
  if (cardHoverPreview) {
    const el = cardHoverPreview;
    cardHoverPreview = null;
    el.remove();
  }
  if (cardHoverBackdrop) {
    cardHoverBackdrop.remove();
    cardHoverBackdrop = null;
  }
}
function hideTouchTip() {
  if (touchTip) {
    const { backdrop, bubble } = touchTip;
    touchTip = null;
    if (bubble) bubble.remove();
    if (backdrop) backdrop.remove();
  }
}
function cancelTouchHold() {
  if (touchHold) {
    if (touchHold.timer) clearTimeout(touchHold.timer);
    touchHold = null;
  }
}
function cancelMouseHold() {
  if (mouseHold) {
    if (mouseHold.timer) clearTimeout(mouseHold.timer);
    mouseHold = null;
  }
}
function clearHeroHoverTimer() {
  if (heroHoverTimer) { clearTimeout(heroHoverTimer); heroHoverTimer = null; }
  heroHoverTarget = null;
}
function resetCardHover() {
  if (cardHoverTimer) { clearTimeout(cardHoverTimer); cardHoverTimer = null; }
  cardHoverTarget = null;
  clearHeroHoverTimer();
  cancelTouchHold();
  cancelMouseHold();
  hideCardHoverPreview();
  hideTouchTip();
  if (shopCardHover) { clearCollectibleTilt(shopCardHover.querySelector('.shop-card-tilt')); shopCardHover = null; }
}
function closestCardWrap(e) {
  if (!e || !e.target || typeof e.target.closest !== 'function') return null;
  // 只有真正悬停/按住图三那种卡牌实体（.tcard-wrap）才查看详情；
  // 卡组条目的大字标题、类型说明与空白区域不再触发预览。
  return e.target.closest('.tcard-wrap[data-card-id]');
}
function cardMechanicTips(cardId) {
  const c = cardOf(cardId), tx = String(c.desc || '');
  const tips = [];
  const add = (label, text) => { if (tips.length < 4 && !tips.some(x => x.label === label)) tips.push({ label, text }); };
  if (c.civ === 'chrono') add('刻痕新规', '所有角色所有牌最多3层刻痕；满3层的牌打出后，再指定一名角色额外受到1点伤害（每次打出只触发一次，刻痕随牌保留）。');
  if (tx.includes('封时') || tx.includes('流时')) add('封时 / 流时', '全场共用的时间状态，默认流时；由定刻、静时晶、时潮涌、万古凝等牌或技能切换。');
  if (c.civ === 'eg') add('祭祀值', '古埃及专属资源，上限3点；摸牌阶段额外摸1张（2v2再+3）。');
  if (c.civ === 'ind') add('蒸汽', '工业专属资源，上限3点（瓦特4点）；机械造物最多同时存在3个，可被攻击牌或蒸汽弩炮选为目标。');
  if (c.civ === 'tide') add('潮汐', '全场共用；每轮开始自动退潮，涨潮/退潮会改变部分卡牌的效果与响应方式。潮晶上限3。');
  if (c.civ === 'cn') add('机括', '古华夏专属资源，由资源牌获得，用来发动需要机括的技能；具体消耗看牌面或技能。');
  if (c.civ === 'ember') add('焚烧 / 余烬 / 烬墟', '焚烧会把牌移入你的烬墟并累计次数；余烬基础上限3（炉心过载本回合变为5），用于技能与卡牌；烬墟中的牌可被灰烬检索或回炉取回。');
  if (c.civ === 'ember' && tx.includes('烬火')) add('烬火强化', '本版按本局每累计焚烧4张获得1层【烬火】，最多3层；余温回春在≥3层时额外回复1点体力。');
  if (tx.includes('木乃伊')) add('木乃伊', '1点生命，最多同时存在2个；可替主人承受1点伤害并退场，也可被献祭。');
  if (tx.includes('护盾')) add('护盾', '护盾先于护甲承受伤害；临时护盾在获得它的回合结束时消失。');
  if (tx.includes('护甲')) add('护甲', '护甲先于体力承伤，上限5点；古华夏护甲保留两轮后归零。');
  if (tx.includes('判定')) add('判定', '按牌面说明翻开或选择判定牌，再按结果结算；未写明的判定以当前规则为准。');
  if (tx.includes('抵消') || tx.includes('响应')) add('响应', '响应牌只能按牌面写明的时机使用；有的攻击不能被普通防御牌抵消。');
  if (c.kind === 'attack') add('攻击限制', '每回合通常只能使用1张攻击牌；机关连弩、蒸汽锻锤可让你额外使用1张，距离不足则不能选中目标。');
  if (c.kind === 'equip') add('装备', '进入对应装备槽，不占手牌；同一槽位换上新装备后，旧装备进入弃牌堆。');
  if (c.kind === 'trick') add(c.timing === 'delayed' ? '延迟计谋' : '即时计谋', c.timing === 'delayed' ? '放入判定区，等待下个回合开始时的判定或结算。' : '结算前可以被【万物不侵】等响应牌抵消。');
  if (c.kind === 'event') add('全局事件', '对符合条件的所有角色生效，结算前可以被【万物不侵】抵消。');
  if (c.kind === 'unit') add('场上单位', '有独立体力，不是手牌或装备；会受召唤、攻击、献祭等对应规则影响。');
  if (c.kind === 'heal') add('濒死自救', '体力降至0后可先使用恢复牌自救；【永生祷】需要1点祭祀值。');
  if (c.kind === 'universal') add('通用牌', '六族完整牌组都可携带；【万物不侵】能抵消计谋或事件，且可被另一张【万物不侵】反制。');
  if (!tips.length) add('结算提示', '以牌面效果和当前战场状态为准；可长按或点击卡牌查看完整牌面。');
  return tips.slice(0, 4);
}
function cardHoverPreviewHtml(cardId, touch = false, opts = {}) {
  const c = cardOf(cardId); const cv = civOf(c.civ);
  const detailLabel = c.kind === 'attack' ? '攻击详解' : c.kind === 'defense' ? '防御详解' : c.kind === 'heal' ? '恢复详解' : '技能 / 效果详解';
  const infoHtml = `<div class="chp-info">
      <div class="chp-kicker">${esc(cardTypeLine(c))}</div>
      <div class="chp-name">${esc(c.name)}</div>
      <div class="chp-label">${opts.deckDetail ? detailLabel : '功能'}</div>
      <div class="chp-desc">${esc(c.desc)}</div>
      <div class="chp-flavor">“${esc(c.flavor || '')}”</div>
      <div class="chp-meta">
        ${cardCopyChipHtml(c)}
        <span class="chip">${esc(cv.resourceIcon)} ${esc(cv.resourceName)}</span>
      </div>
      ${touch ? '<div class="chp-touch-note">轻触空白处关闭</div>' : ''}
    </div>`;
  const cardHtml = `<div class="chp-card tcard pixcard ${c.civ} card-${c.id}">${tcardFaceInnerHtml(c)}</div>`;
  if (!opts.deckDetail) return cardHtml + infoHtml;
  const tips = cardMechanicTips(cardId);
  return `${cardHtml}${infoHtml}<aside class="chp-mechanic-tips" aria-label="特殊机制提示">
    <div class="chp-tips-title"><span>✦</span> 特殊机制 TIPS</div>
    <div class="chp-tips-list">${tips.map(t => `<div class="chp-tip"><b>${esc(t.label)}</b><span>${esc(t.text)}</span></div>`).join('')}</div>
  </aside>`;
}
function showCardHoverPreview(cardId, wrap, opts = {}) {
  const touch = !!opts.touch;
  hideCardHoverPreview();
  hideTouchTip();
  if (!C.cards[cardId] || !wrap || !document.body.contains(wrap)) return;
  const deckCenter = !!wrap.closest('.deck-card-grid');
  if (touch) {
    const bd = document.createElement('div');
    bd.id = 'card-hover-backdrop';
    bd.className = 'chp-backdrop';
    document.body.appendChild(bd);
    cardHoverBackdrop = bd;
    bd.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation(); resetCardHover();
    });
  }
  const el = document.createElement('div');
  el.id = 'card-hover-preview';
  el.className = 'card-hover-preview' + (touch ? ' touch' : '') + (deckCenter ? ' deck-center' : '');
  el.setAttribute('role', 'tooltip');
  el.innerHTML = cardHoverPreviewHtml(cardId, touch, { deckDetail: deckCenter });
  document.body.appendChild(el);
  cardHoverPreview = el;
  const r = wrap.getBoundingClientRect();
  const pw = el.offsetWidth, ph = el.offsetHeight;
  const margin = 12;
  let left = 0;
  let top = 0;
  if (!deckCenter) {
    left = r.left + r.width / 2 - pw / 2;
    left = Math.min(Math.max(left, margin), window.innerWidth - pw - margin);
    top = r.top - ph - 14;
    if (top < margin) {
      top = r.bottom + 14;
      if (top + ph > window.innerHeight - margin) top = Math.max(margin, Math.min(window.innerHeight - ph - margin, r.top - ph - 14));
    }
  }
  el.style.left = Math.round(left) + 'px';
  el.style.top = Math.round(Math.max(margin, top)) + 'px';
  requestAnimationFrame(() => {
    el.classList.add('visible');
    const cardEl = el.querySelector('.chp-card');
    const infoEl = el.querySelector('.chp-info');
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (cardEl && cardEl.animate && !reduceMotion) {
      const from = wrap.getBoundingClientRect();
      const to = cardEl.getBoundingClientRect();
      const scale = Math.max(0.18, Math.min(1, from.width / Math.max(1, to.width)));
      const dx = (from.left + from.width / 2) - (to.left + to.width / 2);
      const dy = (from.top + from.height / 2) - (to.top + to.height / 2);
      const growFrames = deckCenter
        ? [
            { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.55, filter: 'brightness(.88) saturate(.86)' },
            { transform: 'translate(0px, 0px) scale(1)', opacity: 1, filter: 'none' }
          ]
        : [
            { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.6, filter: 'brightness(.88) saturate(.86)' },
            { transform: 'translate(0px, 0px) scale(1.035)', opacity: 1, filter: 'brightness(1.04) saturate(1)', offset: 0.74 },
            { transform: 'translate(0px, 0px) scale(1)', opacity: 1, filter: 'none' }
          ];
      cardEl.animate(growFrames, { duration: deckCenter ? 960 : 460, easing: deckCenter ? 'ease-in-out' : 'cubic-bezier(.16,.84,.24,1)', fill: 'both' });
    }
    if (infoEl && infoEl.animate && !reduceMotion && !deckCenter) {
      infoEl.animate([
        { opacity: 0, transform: 'translateX(14px)' },
        { opacity: 1, transform: 'translateX(0)' }
      ], { duration: 320, delay: 170, easing: 'ease-out', fill: 'both' });
    }
  });
}
function showTouchTip(text) {
  hideTouchTip();
  hideCardHoverPreview();
  if (!text) return;
  const backdrop = document.createElement('div');
  backdrop.className = 'touch-tip-backdrop';
  const bubble = document.createElement('div');
  bubble.className = 'touch-tip-bubble';
  bubble.setAttribute('role', 'tooltip');
  const body = document.createElement('div');
  body.className = 'tt-text';
  body.textContent = text;
  const hint = document.createElement('div');
  hint.className = 'tt-hint';
  hint.textContent = '轻触空白处关闭';
  bubble.append(body, hint);
  document.body.append(backdrop, bubble);
  touchTip = { backdrop, bubble };
  backdrop.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation(); hideTouchTip();
  });
}
function onCardHoverIn(e) {
  if (Date.now() - lastTouchAt < 1000) return;
  const wrap = closestCardWrap(e);
  if (wrap === cardHoverTarget) return;
  resetCardHover();
  if (!wrap) return;
  if (wrap.closest('.modal-card-layout')) return; // 大图弹窗本身已经把功能放在旁边
  const cardId = wrap.dataset.cardId;
  if (!C.cards[cardId]) return;
  cardHoverTarget = wrap;
  const deckCard = !!wrap.closest('.deck-card-grid');
  cardHoverTimer = setTimeout(() => {
    if (cardHoverTarget === wrap && document.body.contains(wrap)) showCardHoverPreview(cardId, wrap);
  }, deckCard ? 240 : CARD_HOVER_DELAY);
}
function onCardHoverOut(e) {
  if (Date.now() - lastTouchAt < 1000) return;
  const wrap = closestCardWrap(e);
  if (!wrap) return;
  if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
  if (cardHoverTarget === wrap) resetCardHover();
}
function heroHoverButton(e) {
  if (!e || !e.target || typeof e.target.closest !== 'function') return null;
  return e.target.closest('.sq-hero[data-hero]');
}
function openHeroPreview(heroId) {
  if (!heroId || !C.heroes || !C.heroes[heroId]) return;
  openModal({ type: 'hero', heroId });
}
function onHeroHoverIn(e) {
  if (S.modal || Date.now() - lastTouchAt < 1000) return;
  const btn = heroHoverButton(e);
  if (!btn || btn === heroHoverTarget || !C.heroes || !C.heroes[btn.dataset.hero]) return;
  if (heroHoverTimer) { clearTimeout(heroHoverTimer); heroHoverTimer = null; }
  heroHoverTarget = btn;
  const heroId = btn.dataset.hero;
  heroHoverTimer = setTimeout(() => {
    heroHoverTimer = null;
    if (heroHoverTarget !== btn || S.modal || !document.body.contains(btn)) return;
    heroHoverTarget = null;
    openHeroPreview(heroId);
  }, CARD_HOVER_DELAY);
}
function onHeroHoverOut(e) {
  const btn = heroHoverButton(e);
  if (!btn) return;
  if (e.relatedTarget && btn.contains(e.relatedTarget)) return;
  if (heroHoverTarget === btn) clearHeroHoverTimer();
}

// 触屏：长按卡牌 / 角色或带 title 的元素查看放大预览；轻触保持原有出牌 / 选择行为。
function onMouseCardHoldDown(e) {
  if (!e || e.pointerType !== 'mouse' || e.button !== 0) return;
  if (Date.now() - lastTouchAt < 1000) return;
  const wrap = closestCardWrap(e);
  if (!wrap || wrap.closest('.modal-card-layout')) return;
  if (wrap.closest('.deck-card-grid')) return; // 牌组卡牌由悬停放大接管，长按不再重复触发
  const cardId = wrap.dataset.cardId;
  if (!C.cards[cardId]) return;
  cancelMouseHold();
  const hold = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, wrap, cardId, fired: false, timer: null };
  hold.timer = setTimeout(() => {
    if (mouseHold !== hold) return;
    if (!document.body.contains(wrap)) { mouseHold = null; return; }
    hold.fired = true;
    showCardHoverPreview(cardId, wrap);
  }, TOUCH_CARD_HOLD_MS);
  mouseHold = hold;
}
function onMouseCardHoldMove(e) {
  if (!mouseHold || e.pointerType !== 'mouse' || e.pointerId !== mouseHold.pointerId) return;
  if (!mouseHold.fired && Math.hypot(e.clientX - mouseHold.x, e.clientY - mouseHold.y) > 10) cancelMouseHold();
}
function onMouseCardHoldUp(e) {
  if (!mouseHold || (e.pointerType && e.pointerType !== 'mouse') || (e.pointerId != null && e.pointerId !== mouseHold.pointerId)) return;
  const fired = mouseHold.fired;
  cancelMouseHold();
  if (fired) suppressClickUntil = Date.now() + 350;
}
function clearCollectibleTilt(el) {
  if (!el) return;
  for (const prop of ['--ct-rx', '--ct-ry', '--ct-x', '--ct-y']) el.style.removeProperty(prop);
  el.classList.remove('is-tilting');
}
function applyCollectibleTilt(el, rect, clientX, clientY, opts = {}) {
  if (!el || !rect || !rect.width || !rect.height) return;
  const nx = Math.max(-1, Math.min(1, (clientX - rect.left - rect.width / 2) / (rect.width / 2)));
  const ny = Math.max(-1, Math.min(1, (clientY - rect.top - rect.height / 2) / (rect.height / 2)));
  const maxRx = opts.rx == null ? 8 : opts.rx;
  const maxRy = opts.ry == null ? 12 : opts.ry;
  const shift = opts.shift == null ? 7 : opts.shift;
  el.style.setProperty('--ct-rx', (-ny * maxRx).toFixed(2) + 'deg');
  el.style.setProperty('--ct-ry', (nx * maxRy).toFixed(2) + 'deg');
  el.style.setProperty('--ct-x', (nx * shift).toFixed(2) + 'px');
  el.style.setProperty('--ct-y', (ny * shift).toFixed(2) + 'px');
  el.classList.add('is-tilting');
}
function spawnCollectibleDragGhost(state) {
  if (!state || !state.zoomCard) return;
  const inner = state.zoomCard.querySelector('.collectible-card');
  if (!inner) return;
  const cardRect = state.zoomCard.getBoundingClientRect();
  const w = inner.offsetWidth, h = inner.offsetHeight;
  const ghost = document.createElement('div');
  ghost.className = 'collectible-drag-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.width = w + 'px';
  ghost.style.height = h + 'px';
  ghost.style.left = (cardRect.left + cardRect.width / 2 - w / 2).toFixed(1) + 'px';
  ghost.style.top = (cardRect.top + cardRect.height / 2 - h / 2).toFixed(1) + 'px';
  const copy = inner.cloneNode(true);
  copy.classList.remove('is-tilting');
  for (const prop of ['--ct-rx', '--ct-ry', '--ct-x', '--ct-y']) copy.style.removeProperty(prop);
  ghost.appendChild(copy);
  state.layer.appendChild(ghost);
  setTimeout(() => ghost.remove(), 430);
}
function onCollectiblePointerMove(e) {
  const st = collectibleZoomState;
  if (st && st.drag && e.pointerId === st.drag.id) {
    const drag = st.drag;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    st.tx = drag.baseX + dx;
    st.ty = drag.baseY + dy;
    st.float.style.setProperty('--drag-x', st.tx.toFixed(1) + 'px');
    st.float.style.setProperty('--drag-y', st.ty.toFixed(1) + 'px');
    if (Math.hypot(dx, dy) > 3) drag.moved = true;
    const now = performance.now();
    if (now - drag.lastGhost >= 42) {
      drag.lastGhost = now;
      spawnCollectibleDragGhost(st);
    }
    return;
  }
  if (e.pointerType === 'touch') return;
  if (st && st.zoomCard && st.zoomCard.contains(e.target)) {
    if (st.goldFocus && !st.goldFocus.faceUp) return;
    applyCollectibleTilt(st.zoomCard, st.float.getBoundingClientRect(), e.clientX, e.clientY, { rx: 8, ry: 13, shift: 10 });
    st.layer.classList.add('is-hovering');
    return;
  }
  if (st) st.layer.classList.remove('is-hovering');
  const shopHost = e.target && e.target.closest ? e.target.closest('.draw-result.revealed[data-shop-index]') : null;
  const shopTilt = shopHost ? shopHost.querySelector('.shop-card-tilt') : null;
  if (shopHost && shopTilt) {
    if (shopCardHover && shopCardHover !== shopHost) clearCollectibleTilt(shopCardHover.querySelector('.shop-card-tilt'));
    shopCardHover = shopHost;
    applyCollectibleTilt(shopTilt, shopTilt.getBoundingClientRect(), e.clientX, e.clientY, { rx: 7, ry: 11, shift: 8 });
    return;
  }
  if (shopCardHover) { clearCollectibleTilt(shopCardHover.querySelector('.shop-card-tilt')); shopCardHover = null; }
  const cell = e.target && e.target.closest ? e.target.closest('.collect-card-cell[data-collectible-key]') : null;
  if (cell) {
    if (collectibleHoverCell && collectibleHoverCell !== cell) clearCollectibleTilt(collectibleHoverCell.querySelector('.collectible-card'));
    collectibleHoverCell = cell;
    applyCollectibleTilt(cell.querySelector('.collectible-card'), cell.getBoundingClientRect(), e.clientX, e.clientY);
  } else if (collectibleHoverCell) {
    clearCollectibleTilt(collectibleHoverCell.querySelector('.collectible-card'));
    collectibleHoverCell = null;
  }
}
function onCollectiblePointerOut(e) {
  const st = collectibleZoomState;
  if (st && !st.drag && st.zoomCard && st.zoomCard.contains(e.target) && !(e.relatedTarget && st.zoomCard.contains(e.relatedTarget))) {
    clearCollectibleTilt(st.zoomCard);
    st.layer.classList.remove('is-hovering');
  }
  if (shopCardHover && shopCardHover.contains(e.target) && !(e.relatedTarget && shopCardHover.contains(e.relatedTarget))) {
    clearCollectibleTilt(shopCardHover.querySelector('.shop-card-tilt'));
    shopCardHover = null;
  }
  if (collectibleHoverCell && collectibleHoverCell.contains(e.target) && !(e.relatedTarget && collectibleHoverCell.contains(e.relatedTarget))) {
    clearCollectibleTilt(collectibleHoverCell.querySelector('.collectible-card'));
    collectibleHoverCell = null;
  }
}
function onCollectiblePointerUp(e) {
  const st = collectibleZoomState;
  if (!st || !st.drag || e.pointerId !== st.drag.id) return;
  st.drag = null;
  st.layer.classList.remove('is-dragging');
}
function closeCollectibleZoom(instant = false) {
  const st = collectibleZoomState;
  if (!st) return;
  collectibleZoomState = null;
  st.drag = null;
  document.documentElement.classList.remove('collectible-zoom-open');
  if (instant) { st.layer.remove(); return; }
  st.layer.classList.add('is-closing');
  setTimeout(() => st.layer.remove(), 240);
}
function openCollectibleZoom(key) {
  if (!key) return;
  if (collectibleZoomState) closeCollectibleZoom(true);
  document.querySelectorAll('.collectible-zoom-layer.is-closing').forEach(el => el.remove());
  const { heroId, quality } = parseCollectibleKey(key);
  const hero = heroOf(heroId), q = qualityOf(quality);
  if (!C.heroes[heroId] || !C.cardQualitiesById[quality]) return;
  if (collectibleHoverCell) {
    clearCollectibleTilt(collectibleHoverCell.querySelector('.collectible-card'));
    collectibleHoverCell = null;
  }
  const owned = !!(S.user && S.user.collection && S.user.collection.cards && S.user.collection.cards[key]);
  const metalAura = owned && (quality === 'silver' || quality === 'gold')
    ? `<span class="pixel-sparks zoom-aura" aria-hidden="true">${collectibleSparkHtml(quality, key + '|zoom', quality === 'gold' ? 24 : 18)}</span>`
    : '';
  const layer = document.createElement('div');
  layer.className = 'collectible-zoom-layer' + (owned && (quality === 'silver' || quality === 'gold') ? ` metal-tint-${quality}` : '');
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', `${hero.name} · ${q.label || q.name}`);
  layer.innerHTML = `<div class="collectible-zoom-float">
      <div class="collectible-zoom-pop">
        <div class="collectible-zoom-sway">
          <div class="collectible-zoom-card">
            ${collectibleCardHtml(key, { owned })}
            ${metalAura}
          </div>
        </div>
      </div>
    </div>
    <div class="collectible-zoom-hint" aria-hidden="true">按住拖动卡牌留下拖影 · 点击空白处缩小</div>`;
  document.body.appendChild(layer);
  document.documentElement.classList.add('collectible-zoom-open');
  const zoomCard = layer.querySelector('.collectible-zoom-card');
  const state = { key, layer, float: layer.querySelector('.collectible-zoom-float'), zoomCard, tx: 0, ty: 0, drag: null };
  collectibleZoomState = state;
  layer.addEventListener('click', (ev) => {
    if (ev.target.closest && ev.target.closest('.collectible-zoom-card')) return;
    closeCollectibleZoom();
  });
  zoomCard.addEventListener('pointerdown', (ev) => {
    const st = collectibleZoomState;
    if (!st || st.drag) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    st.drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, baseX: st.tx, baseY: st.ty, moved: false, lastGhost: 0 };
    st.layer.classList.add('is-dragging');
    st.layer.classList.remove('is-hovering');
    clearCollectibleTilt(st.zoomCard);
    try { st.zoomCard.setPointerCapture(ev.pointerId); } catch (_) {}
  });
}
function openGoldFocusCard(index) {
  const rv = S.shopReveal;
  if (!rv || rv.mode !== 'flip' || !rv.goldStage) return;
  const result = rv.results[index];
  if (!result || result.type !== 'card' || result.quality !== 'gold' || !result.key) return;
  const { heroId, quality } = parseCollectibleKey(result.key);
  const hero = heroOf(heroId), q = qualityOf(quality);
  if (!C.heroes[heroId] || !C.cardQualitiesById[quality]) return;
  if (collectibleZoomState) closeCollectibleZoom(true);
  document.querySelectorAll('.collectible-zoom-layer.is-closing').forEach(el => el.remove());
  if (collectibleHoverCell) {
    clearCollectibleTilt(collectibleHoverCell.querySelector('.collectible-card'));
    collectibleHoverCell = null;
  }
  const owned = !!(S.user && S.user.collection && S.user.collection.cards && S.user.collection.cards[result.key]);
  const metalAura = owned && quality === 'gold'
    ? `<span class="pixel-sparks zoom-aura" aria-hidden="true">${collectibleSparkHtml(quality, result.key + '|zoom', 24)}</span>`
    : '';
  const layer = document.createElement('div');
  layer.className = 'collectible-zoom-layer gold-focus-layer metal-tint-gold';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', `${hero.name} · 金卡背面，点击翻开`);
  layer.innerHTML = `<div class="collectible-zoom-float">
      <div class="collectible-zoom-pop gold-focus-pop">
        <div class="gold-focus-sway">
          <div class="collectible-zoom-card gold-focus-card">
            <div class="gold-focus-flip">
              <div class="gold-focus-face gold-focus-front">
                ${collectibleCardHtml(result.key, { owned: true })}
                ${metalAura}
              </div>
              <div class="gold-focus-face gold-focus-back" aria-hidden="true"><span class="dr-back-rune">✦</span><small>角色卡匣</small><em class="dr-back-cue">点击翻开</em></div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="collectible-zoom-hint" aria-hidden="true">点击金卡翻开 · 点击空白处复位</div>`;
  document.body.appendChild(layer);
  document.documentElement.classList.add('collectible-zoom-open');
  const zoomCard = layer.querySelector('.collectible-zoom-card');
  const hint = layer.querySelector('.collectible-zoom-hint');
  const state = { key: result.key, layer, float: layer.querySelector('.collectible-zoom-float'), zoomCard, tx: 0, ty: 0, drag: null, goldFocus: { index, faceUp: false } };
  collectibleZoomState = state;
  layer.addEventListener('click', (ev) => {
    if (ev.target.closest && ev.target.closest('.collectible-zoom-card')) {
      if (!state.goldFocus.faceUp) {
        state.goldFocus.faceUp = true;
        zoomCard.classList.add('is-flipped');
        state.layer.classList.add('is-flipped');
        state.layer.classList.remove('is-hovering');
        if (hint) hint.textContent = '点击空白处复位 · 可悬停查看金卡';
        layer.setAttribute('aria-label', `${hero.name} · 金卡已翻开`);
        if (S.shopReveal === rv) {
          rv.goldSeen.add(index);
          rv.revealedCards.add(index);
          rv.revealedCount = rv.revealedCards.size;
          syncShopRevealDom();
          const gridEl = document.querySelector(`.draw-result[data-shop-index="${index}"]`);
          if (gridEl) {
            gridEl.setAttribute('aria-label', `已翻开：${hero.name} · ${(q && (q.label || q.name)) || '金卡'}，点击放大查看`);
            gridEl.title = '点击放大查看';
          }
        }
      }
      return;
    }
    closeCollectibleZoom();
  });
  zoomCard.addEventListener('pointerdown', (ev) => {
    const st = collectibleZoomState;
    if (!st || st !== state || st.drag) return;
    if (!st.goldFocus.faceUp) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    st.drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, baseX: st.tx, baseY: st.ty, moved: false, lastGhost: 0 };
    st.layer.classList.add('is-dragging');
    st.layer.classList.remove('is-hovering');
    clearCollectibleTilt(st.zoomCard);
    try { st.zoomCard.setPointerCapture(ev.pointerId); } catch (_) {}
  });
}
function onTouchStart(e) {
  lastTouchAt = Date.now();
  if (e.touches && e.touches.length !== 1) { cancelTouchHold(); return; }
  const target = e.target;
  if (!target || typeof target.closest !== 'function') return;
  const t = e.touches && e.touches[0];
  cancelTouchHold();
  const wrap = closestCardWrap(e);
  const heroBtn = target.closest('.sq-hero[data-hero]');
  let kind = null, cardId = null, heroId = null, titleText = null;
  if (heroBtn && C.heroes && C.heroes[heroBtn.dataset.hero]) {
    kind = 'hero'; heroId = heroBtn.dataset.hero;
  } else if (wrap && C.cards[wrap.dataset.cardId] && !wrap.closest('.modal-card-layout')) {
    kind = 'card'; cardId = wrap.dataset.cardId;
  } else {
    const titleEl = target.closest('[title]');
    if (titleEl) {
      const text = (titleEl.getAttribute('title') || '').trim();
      if (text) { kind = 'tip'; titleText = text; }
    }
  }
  if (!kind || !t) return;
  const hold = {
    identifier: t.identifier, x: t.clientX, y: t.clientY, kind, cardId, heroId, wrap, titleText,
    fired: false, timer: null
  };
  const holdMs = (kind === 'card' || kind === 'hero')
    ? (kind === 'card' && wrap && wrap.closest('.deck-card-grid') ? 260 : TOUCH_CARD_HOLD_MS)
    : TOUCH_TIP_HOLD_MS;
  hold.timer = setTimeout(() => {
    if (touchHold !== hold) return;
    hold.fired = true;
    lastTouchAt = Date.now();
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (_) {}
    if (kind === 'card') showCardHoverPreview(cardId, wrap, { touch: true });
    else if (kind === 'hero') openHeroPreview(heroId);
    else showTouchTip(titleText);
  }, holdMs);
  touchHold = hold;
}
function onTouchMove(e) {
  lastTouchAt = Date.now();
  if (!touchHold) return;
  const touch = Array.from(e.touches || []).find(t => t.identifier === touchHold.identifier);
  if (!touch) { if (!touchHold.fired) cancelTouchHold(); return; }
  if (!touchHold.fired && Math.hypot(touch.clientX - touchHold.x, touch.clientY - touchHold.y) > 10) cancelTouchHold();
}
function onTouchEnd(e) {
  lastTouchAt = Date.now();
  if (!touchHold) return;
  const fired = touchHold.fired;
  cancelTouchHold();
  if (fired) {
    if (e.cancelable) e.preventDefault();
    suppressClickUntil = Date.now() + 350;
  }
}
function onTouchCancel() {
  lastTouchAt = Date.now();
  cancelTouchHold();
}
function onCaptureClick(e) {
  if (Date.now() < suppressClickUntil) {
    e.preventDefault(); e.stopPropagation();
    suppressClickUntil = 0;
  }
}
function onTouchContextMenu(e) {
  if (Date.now() - lastTouchAt > 1500) return;
  if (e.target && typeof e.target.closest === 'function' && (e.target.closest('.tcard-wrap[data-card-id]') || e.target.closest('.sq-hero[data-hero]') || e.target.closest('[title]'))) {
    e.preventDefault();
  }
}
function onSummonPointerDown(e) {
  if (!S.game || !e.target || typeof e.target.closest !== 'function') return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const token = e.target.closest('.summon-token');
  if (!token || token.classList.contains('dead')) return;
  const type = token.dataset.summonType;
  if (type) playSummonSelectFx(type, token);
}
function onQuickChatInput(e) {
  if (!S.modal || S.modal.type !== 'quickChatSettings') return;
  const el = e.target;
  if (!el || !el.dataset || el.dataset.qcIdx == null) return;
  const idx = Number(el.dataset.qcIdx);
  if (!Number.isInteger(idx) || !Array.isArray(S.quickChatDraft) || !S.quickChatDraft[idx]) return;
  S.quickChatDraft[idx].text = el.value;
}
function onDeckNameInput(e) {
  if (e.target && e.target.id === 'deck-name-input' && S.deckUI) S.deckUI.name = e.target.value;
}
function onChange(e) {
  const el = e.target;
  if (!el) return;
  if (el.id === 'avatar-file-input') {
    const file = el.files && el.files[0];
    if (file) uploadAvatarFile(file);
    try { el.value = ''; } catch (_) {}
    return;
  }
  if (el.id === 'room-deck-select') {
    if (!S.roomPick) return;
    const id = el.value;
    const deck = id ? deckById(id) : null;
    S.roomPick.deckId = deck && deck.civ === S.roomPick.civ ? deck.id : null;
    render();
    return;
  }
  if (el.id !== 'setup-deck-select') return;
  if (!S.setup) return;
  const id = el.value;
  if (!id) { S.setup.deckId = null; render(); return; }
  const deck = deckById(id);
  if (!deck) { S.setup.deckId = null; render(); return; }
  const sameCiv = S.setup.civ === deck.civ;
  S.setup.deckId = deck.id;
  S.setup.civ = deck.civ;
  const hs = C.heroesList.filter(h => h.civ === deck.civ);
  const keepHero = sameCiv && hs.some(h => h.id === S.setup.heroId) ? S.setup.heroId : null;
  S.setup.heroId = deck.heroId && hs.some(h => h.id === deck.heroId) ? deck.heroId : (keepHero || (hs[0] ? hs[0].id : S.setup.heroId));
  render();
}

function bindGlobalEvents() {
  document.addEventListener('click', onCaptureClick, true);
  document.addEventListener('click', onClick);
  document.addEventListener('click', onOutsideNavMoreClick);
  document.addEventListener('pointerdown', onSummonPointerDown, true);
  document.addEventListener('pointerdown', onMouseCardHoldDown);
  document.addEventListener('pointermove', onMouseCardHoldMove);
  document.addEventListener('pointermove', onCollectiblePointerMove);
  document.addEventListener('pointerout', onCollectiblePointerOut);
  document.addEventListener('pointerup', onMouseCardHoldUp);
  document.addEventListener('pointerup', onCollectiblePointerUp);
  document.addEventListener('pointercancel', onMouseCardHoldUp);
  document.addEventListener('pointercancel', onCollectiblePointerUp);
  document.addEventListener('input', onQuickChatInput);
  document.addEventListener('input', onDeckNameInput);
  document.addEventListener('focusin', e => {
    if (e.target && e.target.id === 'room-chat-input' && S.roomUnread) {
      S.roomUnread = 0;
      const badge = document.getElementById('room-chat-unread');
      if (badge) badge.remove();
    }
  });
  document.addEventListener('change', onChange);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('toggle', onAchievementGroupToggle, true);
  document.addEventListener('toggle', onLogDrawToggle, true);
  document.addEventListener('mouseover', onCardHoverIn);
  document.addEventListener('mouseout', onCardHoverOut);
  document.addEventListener('mouseover', onHeroHoverIn);
  document.addEventListener('mouseout', onHeroHoverOut);
  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchmove', onTouchMove, { passive: true });
  document.addEventListener('touchend', onTouchEnd, { passive: false });
  document.addEventListener('touchcancel', onTouchCancel, { passive: true });
  document.addEventListener('contextmenu', onTouchContextMenu);
  document.addEventListener('scroll', resetCardHover, true);
  window.addEventListener('resize', resetCardHover);
  window.addEventListener('resize', syncMobilePerformanceClass);
  document.addEventListener('compositionstart', e => {
    if (e.target && (e.target.id === 'game-chat-input' || e.target.id === 'room-chat-input')) commentComposing = true;
  });
  document.addEventListener('compositionend', e => {
    if (e.target && (e.target.id === 'game-chat-input' || e.target.id === 'room-chat-input')) {
      commentComposing = false;
      setTimeout(flushPendingCommentRender, 0);
    }
  });
  document.addEventListener('focusout', e => {
    if (e.target && (e.target.id === 'game-chat-input' || e.target.id === 'room-chat-input')) {
      commentComposing = false;
      setTimeout(flushPendingCommentRender, 0);
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      const zoomTarget = e.target && e.target.closest ? e.target.closest('[data-act="zoom-collectible"]') : null;
      if (zoomTarget && e.target === zoomTarget) {
        e.preventDefault();
        openCollectibleZoom(zoomTarget.dataset.collectibleKey);
        return;
      }
      const flipTarget = e.target && e.target.closest ? e.target.closest('[data-act="shop-card-flip"]') : null;
      if (flipTarget && e.target === flipTarget) {
        e.preventDefault();
        flipTarget.click();
        return;
      }
      const tipTarget = e.target && e.target.closest ? e.target.closest('[data-act="battle-tip-next"]') : null;
      if (tipTarget) {
        e.preventDefault();
        tipTarget.click();
        return;
      }
    }
    if (e.key === 'Escape') {
      if (collectibleZoomState) { closeCollectibleZoom(); return; }
      if (S.navExpanded) {
        S.navExpanded = false;
        syncNavExpandedDom(false);
        return;
      }
      if (cardHoverPreview || touchTip) { resetCardHover(); return; }
      if (document.getElementById('gold-spotlight')) { closeGoldSpotlight(); return; }
      if (S.modal && !S.modal.locked) { closeModal(); return; }
      if (S.view === 'game' && S.gameUI && (S.gameUI.selectedActionIndex != null || S.gameUI.skillMenu)) {
        resetSelection(); renderApp();
      }
    }
  });
  setInterval(updateDeadlines, 500);
  setInterval(maybeFollowerTalkTick, 1500);
}

function syncNavExpandedDom(open) {
  const more = document.getElementById('nav-more');
  if (more) {
    more.classList.toggle('open', open);
    if (open) { more.removeAttribute('inert'); more.removeAttribute('aria-hidden'); }
    else { more.setAttribute('inert', ''); more.setAttribute('aria-hidden', 'true'); }
  }
  const toggle = document.querySelector('.nav-expand-toggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? '收起更多导航' : '展开更多导航');
    toggle.setAttribute('title', open ? '收起更多导航' : '展开更多导航');
  }
}

function onOutsideNavMoreClick(e) {
  if (!S.navExpanded) return;
  if (e.target && e.target.closest && e.target.closest('.nav')) return;
  S.navExpanded = false;
  syncNavExpandedDom(false);
}

function onAchievementGroupToggle(e) {
  const group = e.target;
  if (!group || !group.matches || !group.matches('.ach-group[data-ach-accordion]') || !group.open) return;
  document.querySelectorAll('.ach-group[data-ach-accordion][open]').forEach(other => {
    if (other !== group) other.open = false;
  });
}
function onLogDrawToggle(e) {
  const group = e.target;
  if (!group || !group.matches || !group.matches('details.log-draw-group')) return;
  if (!(S.logOpenGroups instanceof Set)) S.logOpenGroups = new Set();
  const key = group.dataset.logGroup || 'draw-all';
  if (group.open) S.logOpenGroups.add(key);
  else S.logOpenGroups.delete(key);
}
function onClick(e) {
  if (S.sound) ensureAudioFromGesture();
  resetCardHover();
  const deckCardHit = e.target.closest && e.target.closest('.deck-card-grid .tcard-wrap[data-card-id]');
  if (deckCardHit) {
    e.preventDefault();
    cardHoverTarget = deckCardHit;
    showCardHoverPreview(deckCardHit.dataset.cardId, deckCardHit);
    return;
  }
  const el = e.target.closest('[data-act]');
  // 背景点击关闭弹窗
  const backdrop = e.target.closest('.modal-backdrop');
  if (backdrop && e.target === backdrop) {
    if (S.modal && !S.modal.locked) { closeModal(); return; }
    return;
  }
  if (el) {
    e.preventDefault();
    const act = el.dataset.act;
    if (act !== 'game-skill' && act !== 'throw-item' && !e.target.closest('.skill-menu') && S.gameUI && S.gameUI.skillMenu) {
      S.gameUI.skillMenu = null;
      // 继续执行当前动作，执行完通常会有重绘；若不是游戏动作也顺手重绘
    }
    if (act.startsWith('game-') && act === 'game-skill') { /* handled by action */ }
    const fn = ACTIONS[act];
    if (fn) {
      try { fn(el, e); } catch (err) { console.error(err); toast(err.message || '操作失败', 'error'); }
    }
    return;
  }
}
function onSubmit(e) {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  if (form.dataset.form === 'auth') submitAuth();
  else if (form.dataset.form === 'join-code') submitJoinCode(form);
  else if (form.dataset.form === 'chat') sendFreeComment(form.dataset.context || (S.game ? 'game' : 'room'), form);
  else if (form.dataset.form === 'friend-add') submitFriendAdd(form);
  else if (form.dataset.form === 'friend-chat') submitFriendChat(form);
}

function openModal(obj) { S.modal = obj; renderModals(); }
function closeModal() { cancelShopReveal(); if (S.modal && S.modal.fromBattleGallery) { S.modal = { type: 'battleGallery' }; renderModals(); return; } S.modal = null; renderModals(); }
function resetSelection() {
  if (!S.gameUI) return;
  S.gameUI.selectedActionIndex = null;
  S.gameUI.selectedTargetId = null;
  S.gameUI.selectedCostCardUid = null;
  S.gameUI.skillMenu = null;
}

function capturePreserved() {
  const list = [];
  $$('[data-preserve]').forEach(el => {
    if (!el.id) return;
    list.push({ id: el.id, value: el.value, start: el.selectionStart, end: el.selectionEnd, focused: document.activeElement === el });
  });
  return list;
}
function restorePreserved(list) {
  for (const p of list) {
    const el = document.getElementById(p.id);
    if (!el) continue;
    el.value = p.value;
    if (p.focused) {
      try { el.focus({ preventScroll: true }); if (p.start != null) el.setSelectionRange(p.start, p.end); } catch (e) {}
    }
  }
}
function activeCommentInput() {
  const el = document.activeElement;
  if (!el || el.tagName !== 'INPUT') return null;
  return el.id === 'game-chat-input' || el.id === 'room-chat-input' ? el : null;
}
function deferRenderForComment() {
  const el = activeCommentInput();
  if (!el || (!commentComposing && !String(el.value || '').length)) return false;
  S.pendingChatRender = true;
  return true;
}
function flushPendingCommentRender() {
  if (!S.pendingChatRender || deferRenderForComment()) return;
  S.pendingChatRender = false;
  render();
}
function capturePreservedScrolls() {
  return $$('[data-preserve-scroll]').map(el => ({
    key: el.dataset.preserveScroll,
    top: el.scrollTop,
    left: el.scrollLeft
  }));
}
function restorePreservedScrolls(list) {
  for (const p of list || []) {
    const key = p.key && (window.CSS && CSS.escape ? CSS.escape(p.key) : p.key);
    const el = key ? document.querySelector(`[data-preserve-scroll="${key}"]`) : null;
    if (!el) continue;
    el.scrollTop = p.top;
    el.scrollLeft = p.left;
  }
}

function captureModalScrollMemo(root) {
  root.querySelectorAll('[data-preserve-scroll]').forEach(el => {
    modalScrollMemo[el.dataset.preserveScroll] = { top: el.scrollTop, left: el.scrollLeft };
  });
}
function restoreModalScrollMemo(root) {
  root.querySelectorAll('[data-preserve-scroll]').forEach(el => {
    const p = modalScrollMemo[el.dataset.preserveScroll];
    if (!p) return;
    el.scrollTop = p.top;
    el.scrollLeft = p.left;
  });
}

function scrollPageToTop() {
  try { window.scrollTo(0, 0); } catch (e) {}
}

// ------------------------------------------------------------------ battle motion layer
// Compare consecutive authoritative game snapshots so visual feedback follows real rule changes.
let battleMotionSnapshot = null;
function animateBattleTransitions(game) {
  if (!game || game.ended) { battleMotionSnapshot = null; return; }
  const players = Array.isArray(game.players) ? game.players : [];
  const current = {
    id: game.id,
    turn: game.turnPlayerId,
    players: players.map(p => ({
      id: p.id, hp: Number(p.hp) || 0, hand: (p.hand || []).map(c => c.uid),
      equips: Object.fromEntries(Object.entries(p.equips || {}).map(([k,v]) => [k, v && v.uid || null])),
      alive: p.alive
    }))
  };
  const prev = battleMotionSnapshot;
  battleMotionSnapshot = current;
  if (!prev || prev.id !== current.id) return;
  const oldById = new Map(prev.players.map(p => [p.id, p]));
  const newById = new Map(current.players.map(p => [p.id, p]));
  const panel = id => panelElForPlayer(id);
  const pulse = (el, cls, ms = 760) => {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), ms);
  };
  const floatText = (el, text, cls) => {
    if (!el) return;
    const node = document.createElement('span');
    node.className = `battle-float ${cls}`;
    node.textContent = text;
    el.appendChild(node);
    window.setTimeout(() => node.remove(), 1050);
  };
  for (const p of current.players) {
    const old = oldById.get(p.id);
    if (!old) continue;
    const el = panel(p.id);
    const delta = p.hp - old.hp;
    if (delta < 0) {
      pulse(el, 'battle-damage-hit');
      floatText(el, `-${Math.abs(delta)}`, 'damage');
      const attacker = panel(prev.turn);
      if (attacker && prev.turn !== p.id) pulse(attacker, 'battle-attack-lunge');
    } else if (delta > 0) {
      pulse(el, 'battle-heal-hit');
      floatText(el, `+${delta}`, 'heal');
    }
    if (Object.keys(p.equips || {}).some(k => p.equips[k] !== old.equips[k])) {
      pulse(el, 'battle-equip-hit');
      floatText(el, '装备就绪', 'equip');
    }
    const oldSet = new Set(old.hand || []);
    const added = (p.hand || []).filter(uid => !oldSet.has(uid));
    if (added.length && p.id === game.viewerId) {
      for (const uid of added) {
        const card = document.querySelector(`.hand-row [data-uid="${CSS.escape(String(uid))}"]`);
        if (card) pulse(card, 'battle-draw-pop', 900);
      }
    }
  }
  if (prev.turn !== current.turn) {
    const active = panel(current.turn);
    pulse(active, 'battle-turn-enter', 650);
  }
}

function render() {
  if (deferRenderForComment()) return;
  closeCollectibleZoom(true);
  resetCardHover();
  const app = document.getElementById('app');
  const prevView = app.dataset.renderedView || '';
  const preserved = capturePreserved();
  const scrolls = capturePreservedScrolls();
  const gameLogScroll = captureGameLogScrollSnapshot();
  const view = S.view || 'auth';
  if (cardPlaybackGameId && (view !== 'game' || !S.game || S.game.id !== cardPlaybackGameId)) clearCardPlayback();
  document.body.className = 'view-' + view;
  app.innerHTML = viewHtml(view);
  restorePreserved(preserved);
  restorePreservedScrolls(scrolls);
  renderModals();
  afterRender(view);
  restoreGameLogScrollSnapshot(gameLogScroll);
  syncLayoutSwitch();
  app.dataset.renderedView = view;
  if (prevView && prevView !== view) scrollPageToTop();
}
function renderApp() {
  if (deferRenderForComment()) return;
  closeCollectibleZoom(true);
  resetCardHover();
  const app = document.getElementById('app');
  const prevView = app.dataset.renderedView || '';
  const view = S.view || 'auth';
  const preserved = capturePreserved();
  const scrolls = capturePreservedScrolls();
  const gameLogScroll = captureGameLogScrollSnapshot();
  app.innerHTML = viewHtml(view);
  restorePreserved(preserved);
  restorePreservedScrolls(scrolls);
  renderModals();
  afterRender(view);
  restoreGameLogScrollSnapshot(gameLogScroll);
  syncLayoutSwitch();
  app.dataset.renderedView = view;
  if (prevView && prevView !== view) scrollPageToTop();
}
function renderModals(opts = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  if (opts.preserveScroll !== false) captureModalScrollMemo(root);
  if (S.shopReveal && (!S.modal || S.modal.type !== 'shopResult' || S.shopReveal.data !== S.modal.data)) cancelShopReveal();
  if (S.modal) {
    root.innerHTML = `<div class="modal-backdrop">${uiModalHtml(S.modal)}</div>`;
    restoreModalScrollMemo(root);
    syncShopRevealDom();
    return;
  }
  if (S.view === 'game' && S.game && !S.game.ended) {
    const viewer = (S.game.players || []).find(p => p.id === S.game.viewerId);
    if (viewer && viewer.alive === false) { root.innerHTML = ''; return; }
    const p = S.game.pending;
    if (p && p.playerId === S.game.viewerId && p.kind !== 'play') {
      root.innerHTML = promptModalHtml(p);
      restoreModalScrollMemo(root);
      return;
    }
  }
  root.innerHTML = '';
  restoreModalScrollMemo(root);
}
function afterRender(view) {
  if (view === 'friends') {
    if (!friendPollTimer) friendPollTimer = setInterval(() => {
      if (S.view === 'friends') refreshFriendsData(true);
    }, 4500);
    const log = document.getElementById('friend-chat-log'); if (log) log.scrollTop = log.scrollHeight;
  } else if (friendPollTimer) {
    clearInterval(friendPollTimer); friendPollTimer = null;
  }
  if (view !== 'game') battleMotionSnapshot = null;
  if (view === 'spectate' && S.spectate && !S.spectate.error && !spectatePollTimer) startSpectatePolling();
  if (view === 'auth') {
    const u = document.getElementById('auth-username'); if (u && !S.user) { /* don't autofocus on mobile to avoid keyboard */ }
    return;
  }
  if (view === 'game') {
    animateBattleTransitions(S.game);
    scrollGameLogToBottom();
    const chat = document.getElementById('game-chat-log'); if (chat) chat.scrollTop = chat.scrollHeight;
    const hand = document.getElementById('hand-row'); if (hand) hand.scrollLeft = 0;
    maybeSpawnOrnaments(S.game);
  }
  if (view === 'room') {
    const chat = document.getElementById('room-chat-log'); if (chat) chat.scrollTop = chat.scrollHeight;
  }
  if (view === 'admin') ensureAdminData();
  if (view === 'rl' && window.rlAfterRender) rlAfterRender(view);
  if (window.rlPixelAfterRender) rlPixelAfterRender(view);
}

// ------------------------------------------------------------------ auth
function viewAuth() {
  const isReg = S.authMode === 'register';
  return `<div class="auth-screen">
    ${handheldLayoutSwitchButton('auth-layout-toggle auth-layout-to-desktop')}
    ${handheldLayoutReturnButton('auth-layout-toggle auth-layout-to-mobile')}
    <div class="auth-content">
      <div class="auth-brand">
        <div class="brand-kicker">CHRONO · CIVILIZATION DUEL</div>
        <h1 class="auth-title">跨时空<span>三国杀</span></h1>
        <p class="auth-tagline">古华夏的机关阵法，古埃及的祭祀亡灵，工业时代的蒸汽机械，汐渊的潮汐与深海虚影，巡刻者的时墟刻痕，在崩裂的时空裂隙中狭路相逢。<br>同一套规则，五种文明，一场智谋与胆识的对决。</p>
        <div class="auth-feature-list">
          <div class="auth-feature"><b>☯</b> 古华夏 · 机括与护甲</div>
          <div class="auth-feature"><b>☥</b> 古埃及 · 祭祀与木乃伊</div>
          <div class="auth-feature"><b>⚙</b> 工业 · 蒸汽与机械造物</div>
          <div class="auth-feature"><b>◈</b> 汐渊 · 潮汐与深海虚影</div>
          <div class="auth-feature"><b>⧗</b> 巡刻者 · 刻痕与封时流时</div>
          <div class="auth-feature"><b>⚔</b> 1v1 / 2v2 / 主公身份局</div>
          <div class="auth-feature"><b>◉</b> 单人 AI 与实时联机</div>
          <div class="auth-feature"><b>✦</b> 完整规则与卡牌图鉴</div>
        </div>
      </div>
      <div class="auth-card">
        <div class="auth-card-head">
          <h2>${isReg ? '创建账户' : '进入时空'}</h2>
          <div class="auth-tabs">
            <button type="button" class="auth-tab ${!isReg ? 'active' : ''}" data-act="auth-tab" data-mode="login">登录</button>
            <button type="button" class="auth-tab ${isReg ? 'active' : ''}" data-act="auth-tab" data-mode="register">注册</button>
          </div>
        </div>
        ${S.pendingRoomCode ? `<div class="auth-invite">你正在通过联机邀请加入房间 <b>${esc(S.pendingRoomCode)}</b>。登录或注册成功后会自动加入。</div>` : ''}
        ${isReg ? '<div class="auth-notice">新注册账号赠送 10000 金币。</div>' : ''}
        <form data-form="auth" autocomplete="off">
          <div class="field">
            <label for="auth-username">账户 ID</label>
            <input id="auth-username" type="text" maxlength="24" placeholder="2-14 位中文、字母、数字或下划线" autocomplete="username" required>
          </div>
          <div class="field">
            <label for="auth-password">密码</label>
            <input id="auth-password" type="password" maxlength="40" placeholder="至少 4 位" autocomplete="${isReg ? 'new-password' : 'current-password'}" required>
          </div>
          ${isReg ? `<div class="field">
            <label for="auth-password2">确认密码</label>
            <input id="auth-password2" type="password" maxlength="40" placeholder="再次输入密码" autocomplete="new-password" required>
          </div>` : ''}
          <div class="auth-error" id="auth-error">${esc(S.authError || '')}</div>
          <button type="submit" class="btn btn-gold btn-wide auth-submit">${isReg ? '注册并开始' : '登录'}</button>
        </form>
        <div class="auth-guest">
          <button type="button" class="btn btn-ghost btn-wide" data-act="guest">以游客身份试玩单人模式</button>
          <small>游客可以体验教程、人机对战与图鉴，但无法进入联机大厅；注册账户可保存战绩并解锁联机。</small>
        </div>
      </div>
    </div>
    <div class="auth-foot">跨时空三国杀 · 文明对决　|　本地服务器运行，数据保存在当前电脑</div>
  </div>`;
}

async function doAuthSubmit() {
  const username = ($('#auth-username') || {}).value || '';
  const password = ($('#auth-password') || {}).value || '';
  const password2 = ($('#auth-password2') || {}).value || '';
  const isReg = S.authMode === 'register';
  S.authError = '';
  if (!username.trim() || !password) { S.authError = '请输入账户 ID 和密码'; updateAuthError(); return; }
  if (isReg) {
    if (password.length < 4) { S.authError = '密码至少需要 4 位'; updateAuthError(); return; }
    if (password !== password2) { S.authError = '两次输入的密码不一致'; updateAuthError(); return; }
  }
  if (S.busy) return;
  S.busy = true;
  try {
    const data = await api(isReg ? '/api/register' : '/api/login', { method: 'POST', body: { username: username.trim(), password }, noAuthRedirect: true });
    S.token = data.token;
    localStorage.setItem(TOKEN_KEY, S.token);
    S.nav = 'home';
    S.authError = '';
    sfx('prompt');
    applyState(data.state);
    connectSSE();
    setTimeout(maybeJoinPendingRoom, 0);
  } catch (e) {
    S.authError = e.message || '操作失败';
    updateAuthError();
  } finally { S.busy = false; }
}
function parseInviteCodeFromUrl() {
  try {
    const code = new URL(location.href).searchParams.get('room');
    return code ? code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : null;
  } catch (e) { return null; }
}
async function maybeJoinPendingRoom() {
  const code = S.pendingRoomCode;
  if (!code) return;
  if (!S.user) return;
  if (S.busy) { setTimeout(maybeJoinPendingRoom, 300); return; }
  S.pendingRoomCode = null;
  try { history.replaceState({}, '', location.pathname + location.hash); } catch (e) {}
  if (S.user.guest) { toast('加入邀请房间需要注册并登录账号', 'error'); return; }
  if (S.room || S.game) return;
  await joinRoom(code);
}
function updateAuthError() {
  const el = document.getElementById('auth-error');
  if (el) el.textContent = S.authError || '';
}
async function submitAuth() { await doAuthSubmit(); }
async function startGuest() {
  if (S.busy) return;
  S.busy = true;
  try {
    const data = await api('/api/guest', { method: 'POST', noAuthRedirect: true });
    S.token = data.token; localStorage.setItem(TOKEN_KEY, S.token);
    S.nav = 'home';
    applyState(data.state);
    connectSSE();
    if (S.pendingRoomCode) { S.pendingRoomCode = null; toast('加入邀请房间需要注册并登录账号', 'error'); }
    toast('已进入游客模式：可单人征战与学习教程', 'success');
  } catch (e) { toast(e.message || '无法进入游客模式', 'error'); }
  finally { S.busy = false; }
}
async function doLogout() {
  const token = S.token;
  closeSSE();
  S.token = null; S.user = null; S.state = null; S.room = null; S.game = null; S.modal = null;
  S.assetWarmup = null;
  S.adminData = null;
  S.friendData = null; S.friendChat = null; S.friendBusy = false; S.spectate = null; S.navExpanded = false; S.homeStage = 'root'; S.homeWheel = null; S.homeWheelTurn = false; S.homeSelectedCiv = null; S.homeDialAngle = '0deg';
  stopSpectatePolling(); friendPollBusy = false; spectatePollBusy = false;
  S.adminUI = { tab: 'feedback', loading: false, tried: false, error: '' };
  S.profileFilter = 'all';
  localStorage.removeItem(TOKEN_KEY);
  try { await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (token || '') } }); } catch (e) {}
  S.view = 'auth'; S.nav = 'home'; S.gameUI = null; S.busy = false; S.authMode = 'login'; S.authError = '';
  render();
}

// ------------------------------------------------------------------ shell / topbar
function isHandheldLayoutDevice() {
  if (window.__DSH_LAYOUT__ && typeof window.__DSH_LAYOUT__.handheld === 'boolean') return window.__DSH_LAYOUT__.handheld;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|OpenHarmony|Tablet/i.test(ua) || (navigator.maxTouchPoints > 1 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}
function currentLayoutMode() {
  const mode = document.documentElement.dataset.layout;
  return mode === 'desktop' || mode === 'mobile' ? mode : 'desktop';
}
function syncLayoutMode() {
  const handheld = isHandheldLayoutDevice();
  let mode = handheld ? currentLayoutMode() : 'desktop';
  if (!handheld) {
    document.documentElement.dataset.layout = 'desktop';
    mode = 'desktop';
  } else if (!document.documentElement.dataset.layout) {
    let saved = null;
    try { saved = localStorage.getItem(LAYOUT_KEY); } catch (e) {}
    const shortest = Math.min(Number(window.screen && window.screen.width) || 9999, Number(window.screen && window.screen.height) || 9999);
    mode = saved === 'desktop' || saved === 'mobile' ? saved : (shortest <= 700 ? 'mobile' : 'desktop');
    document.documentElement.dataset.layout = mode;
  }
  window.__DSH_LAYOUT__ = { handheld, mode };
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta) {
    const fitScale = Math.min(1, (Number(window.screen && window.screen.width) || 1100) / 1100);
    meta.setAttribute('content', handheld && mode === 'desktop' ? `${LAYOUT_VIEWPORT_DESKTOP}, initial-scale=${fitScale}` : LAYOUT_VIEWPORT_MOBILE);
  }
}
function handheldLayoutSwitchButton(cls = '') {
  if (!isHandheldLayoutDevice()) return '';
  return `<button type="button" class="layout-toggle layout-switch-to-desktop ${cls}" data-act="layout-toggle" title="切换到电脑/平板版" aria-label="切换到电脑/平板版">电脑/平板</button>`;
}
function handheldLayoutReturnButton(cls = '') {
  if (!isHandheldLayoutDevice()) return '';
  return `<button type="button" class="layout-toggle layout-switch-to-mobile ${cls}" data-act="layout-toggle" title="返回手机版" aria-label="返回手机版">手机版</button>`;
}
function syncLayoutSwitch() {
  // 布局开关已整合进导航（关于本站旁）与各页面的小按钮，不再悬浮占用对局/主界面。
  const root = document.getElementById('layout-float-root');
  if (root && root.firstChild) root.innerHTML = '';
}
function toggleLayoutMode() {
  if (!isHandheldLayoutDevice()) return;
  const next = currentLayoutMode() === 'desktop' ? 'mobile' : 'desktop';
  document.documentElement.dataset.layout = next;
  try { localStorage.setItem(LAYOUT_KEY, next); } catch (e) {}
  syncLayoutMode();
  syncLayoutSwitch();
  window.scrollTo(0, 0);
  setTimeout(() => { try { window.scrollTo(0, 0); } catch (e) {} }, 60);
}
function topbarHtml(active, hideNav = false) {
  const u = S.user || {};
  const mainNavItems = [['home', '首页'], ['lobby', '联机大厅']];
  const moreNavItems = [['friends', '好友'], ['setup', '单人征战'], ['shop', '收藏商店'], ['decks', '卡组'], ['achievements', '成就'], ['gallery', '卡牌图鉴'], ['rules', '规则'], ['about', '关于本站']];
  const adminNav = u.admin ? `<button type="button" class="topbar-admin-btn${active === 'admin' ? ' active' : ''}" data-act="nav" data-view="admin">意见反馈</button>` : '';
  const fdata = S.friendData || { friends: [], incoming: [], outgoing: [], onlineCount: 0 };
  const onlineFriends = Number(fdata.onlineCount) || (fdata.friends || []).filter(f => f.online).length;
  const incomingCount = (fdata.incoming || []).length;
  const isMoreActive = moreNavItems.some(([k]) => active === k || (k === 'friends' && active === 'spectate'));
  const mainButtons = mainNavItems.map(([k, label]) => `<button type="button" class="${active === k ? 'active' : ''}" data-act="nav" data-view="${k}">${label}</button>`).join('');
  const moreButtons = moreNavItems.map(([k, label]) => {
    if (k === 'friends') {
      const title = `好友${onlineFriends ? ` · ${onlineFriends} 位在线` : ''}${incomingCount ? ` · ${incomingCount} 条好友申请待处理` : ''}`;
      return `<button type="button" class="${active === 'friends' || active === 'spectate' ? 'active' : ''}" data-act="nav" data-view="friends" title="${esc(title)}">好友${incomingCount ? `<span class="nav-notice" aria-label="${incomingCount} 条好友申请待处理">${incomingCount}</span>` : ''}</button>`;
    }
    return `<button type="button" class="${active === k ? 'active' : ''}" data-act="nav" data-view="${k}">${label}</button>`;
  }).join('');
  return `<header class="topbar">
    <div class="brand" data-act="nav" data-view="home">
      <div class="brand-seal"><img src="/assets/ui/brand-emblem.png" alt=""></div>
      <div class="brand-text"><b>跨时空三国杀</b><span>文明对决 · CHRONO DUEL</span></div>
    </div>
    ${hideNav ? '' : `<nav class="nav" data-preserve-scroll="primary-nav">${mainButtons}<button type="button" class="nav-expand-toggle${isMoreActive ? ' has-active' : ''}" data-act="toggle-nav-expand" aria-expanded="${S.navExpanded ? 'true' : 'false'}" aria-controls="nav-more" aria-label="${S.navExpanded ? '收起更多导航' : '展开更多导航'}" title="${S.navExpanded ? '收起更多导航' : '展开更多导航'}"><span class="nav-expand-arrow" aria-hidden="true">→</span></button><span class="nav-more${S.navExpanded ? ' open' : ''}" id="nav-more"${S.navExpanded ? '' : ' inert aria-hidden="true"'}>${moreButtons}</span>${handheldLayoutReturnButton('nav-layout-back')}</nav>`}
    <div class="topbar-right">
      ${hideNav ? '' : adminNav}
      <button type="button" class="icon-btn" data-act="toggle-sound" title="${S.sound ? '关闭音效' : '开启音效'}">${S.sound ? '🔊' : '🔇'}</button>
      ${handheldLayoutSwitchButton()}
      ${hideNav ? handheldLayoutReturnButton('topbar-layout-return') : ''}
      <button type="button" class="coin-chip" data-act="nav" data-view="shop" title="金币：胜利 +${(C.shop && C.shop.coins && C.shop.coins.win) || 100}，可在收藏商店抽卡"><span>🪙</span><b>${Number(u.coins) || 0}</b></button>
      <button type="button" class="user-chip" data-act="nav" data-view="profile" title="个人中心">
        ${accountAvatarHtml(u, 'avatar-mini')}
        <span class="uc-name">${esc(u.username || '')}</span>
        ${u.guest ? '<span class="uc-tag">游客</span>' : ''}
      </button>
    </div>
  </header>`;
}
function shellHtml(active, content, hideNav = false, cls = '') {
  return `<div class="shell ${cls}">${topbarHtml(active, hideNav)}<main class="shell-main">${content}</main></div>`;
}

// ------------------------------------------------------------------ modal rendering (UI initiated)
function modalCardHtml(cardId) {
  const c = cardOf(cardId);
  const cv = civOf(c.civ);
  const back = S.modal && S.modal.fromBattleGallery ? '<button class="modal-close modal-back" type="button" data-act="battle-gallery-back" title="返回战斗图鉴">← 图鉴</button>' : '';
  return `<div class="modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    ${back}
    <div class="modal-card-layout">
      <div class="modal-card-img">${tcardWrapStatic(cardId)}</div>
      <div class="modal-card-info">
        <div class="card-kicker">${esc(cardTypeLine(c))}</div>
        <h2>${esc(c.name)}</h2>
        <div class="card-desc">${esc(c.desc)}</div>
        <div class="card-flavor">“${esc(c.flavor || '')}”</div>
        ${c.count > 0 || c.deckable === true ? `<div class="mt8">${cardCopyChipHtml(c)}</div>` : ''}
      </div>
    </div>
  </div>`;
}
function modalHeroHtml(heroId) {
  const h = heroOf(heroId); const cv = civOf(h.civ);
  const back = S.modal && S.modal.fromBattleGallery ? '<button class="modal-close modal-back" type="button" data-act="battle-gallery-back" title="返回战斗图鉴">← 图鉴</button>' : '';
  return `<div class="modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    ${back}
    <div class="modal-card-layout">
      <div class="modal-card-img"><div class="tcard eg" style="aspect-ratio:3/4"><img src="${esc(h.img)}" alt="${esc(h.name)}"></div></div>
      <div class="modal-card-info">
        <div class="card-kicker">${esc(cv.name)} · ${esc(h.title)} · ${esc(h.position || '')}</div>
        <h2>${esc(h.name)}</h2>
        <div class="flex gap8 wrap mb8"><span class="chip danger">体力 ${h.hp}</span><span class="chip gold">${esc(cv.resourceIcon)} ${esc(cv.resourceName)}${resourceCapFor(h.civ, h.id) ? `（上限 ${resourceCapFor(h.civ, h.id)}）` : ''}</span></div>
        <div class="card-desc">${esc(h.quote || '')}</div>
        ${h.skills.length ? '<div class="hero-skill-title">技能</div>' : ''}
        <div>${h.skills.map(s => `<div style="margin-bottom:10px"><b class="gold" style="font-family:var(--font-title);font-size:18px">${esc(s.name)}</b> <span class="pill">${s.type === 'active' ? '主动' : s.type === 'triggered' ? '触发' : '被动'}</span><div style="font-size:13px;line-height:1.75;color:#bcc6d8;margin-top:3px">${esc(s.desc)}</div></div>`).join('')}</div>
      </div>
    </div>
  </div>`;
}
function modalTutorialHtml() {
  const u = S.user || {};
  return `<div class="modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick" style="font-size:11px;letter-spacing:3px;color:var(--gold);margin-bottom:6px">新手教程</div>
    <h2>选择你的教程文明</h2>
    <div class="modal-text">先完成一局 <b>2 人基础教学</b>：只用攻击 / 防御 / 恢复基础牌，加 1 个简单武将技能，不包含召唤物、延时计谋和全局事件。熟悉卡牌机制后，会解锁主公身份局。选一个文明开始吧：</div>
    <div class="starter-grid">
      <button type="button" class="starter-option" data-act="start-tutorial" data-civ="cn">
        <b>☯ 古华夏 · 铁骑突击</b><span>马超（仅【铁骑】）＋ 破阵槊、太极步、神农丹。学会攻击、防御和回复。</span>
      </button>
      <button type="button" class="starter-option" data-act="start-tutorial" data-civ="eg">
        <b>☥ 古埃及 · 尼罗祭祀</b><span>法老拉美西斯（仅【圣仪】）＋ 冥击、防反、永生祷。开局自带 1 点祭祀值，学会攻击、防御与资源循环。</span>
      </button>
    </div>
    ${u.tutorialDone ? '<div class="mt8"><span class="chip jade">你已完成过教程，可随时重温</span></div>' : ''}
    <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="modal-close">先不学</button></div>
  </div>`;
}
function modalConfirmHtml(m) {
  return `<div class="modal narrow">
    <h2>${esc(m.title || '请确认')}</h2>
    <div class="modal-text">${esc(m.text || '')}</div>
    <div class="modal-actions"><button type="button" class="btn btn-ghost" data-act="modal-close">取消</button><button type="button" class="btn ${m.danger ? 'btn-danger' : 'btn-gold'}" data-act="modal-confirm">${esc(m.confirmLabel || '确认')}</button></div>
  </div>`;
}
function modalLogHtml(m) {
  const logs = m.logs || [];
  return `<div class="modal wide">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <h2>完整战报</h2>
    <div class="full-log" data-preserve-scroll="full-log">${logs.map(l => logItemHtml(l, false)).join('') || '<div class="empty-note">暂无战报</div>'}</div>
  </div>`;
}
function showDarkCardInfo(kind) {
  if (kind === 'deck') {
    openModal({
      type: 'info',
      title: '牌堆暗牌',
      confirmLabel: '知道了',
      text: '这是还没摸到的牌堆，牌背朝上。\n\n牌堆里的牌不能直接打出或使用；只能通过摸牌阶段、技能或卡牌效果加入手牌后，再按手牌规则使用。\n\n如果你想出牌，请点下方“你的手牌”里的牌。'
    });
    return;
  }
  openModal({
    type: 'info',
    title: '身份暗牌',
    confirmLabel: '知道了',
    text: '这是主公身份局里其他玩家的身份暗牌。\n\n身份牌只决定阵营和胜负条件，不是手牌，所以不能被打出或使用。主公身份公开；其余身份阵亡时才会揭示，在此之前无法通过点击查看。\n\n公开的武将、体力、手牌数量、装备和战场信息仍然可以看到。'
  });
}
function modalInfoHtml(m) {
  return `<div class="modal narrow">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <h2>${esc(m.title || '提示')}</h2>
    <div class="modal-text" style="white-space:pre-line">${esc(m.text || '')}</div>
    <div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close">${esc(m.confirmLabel || '知道了')}</button></div>
  </div>`;
}
function qrSvgFor(text) {
  try {
    if (typeof qrcode !== 'function') return '<div class="qr-error">二维码组件未加载，请刷新页面。</div>';
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += `M${c},${r}h1v1h-1z`;
    }
    return `<svg viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="联机邀请二维码" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${d}" fill="#07101d"/></svg>`;
  } catch (e) { return `<div class="qr-error">二维码生成失败：${esc(e.message || '')}</div>`; }
}
function modalLanInviteHtml(m) {
  const code = String(m.code || '').toUpperCase();
  const net = S.network || {};
  const urls = Array.isArray(net.urls) ? net.urls : [];
  const cards = urls.map((u, i) => {
    const link = `${u.url}/${code ? `?room=${encodeURIComponent(code)}` : ''}`;
    const kind = u.private ? '同一 Wi-Fi / 局域网' : '虚拟局域网 / 其他网络';
    return `<div class="lan-card ${i === 0 ? 'primary' : ''}">
      <div class="lan-kind">${esc(kind)}<span>${esc(u.name || '')}</span></div>
      <div class="lan-qr">${qrSvgFor(link)}</div>
      <div class="lan-url" title="${esc(link)}">${esc(link)}</div>
      <button type="button" class="btn btn-sm" data-act="copy-lan-link" data-url="${esc(link)}">复制邀请链接</button>
    </div>`;
  }).join('');
  return `<div class="modal wide lan-invite-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick" style="font-size:11px;letter-spacing:3px;color:var(--gold);margin-bottom:6px">本地联机 · 同一网络</div>
    <h2>${code ? '扫码加入房间' : '本地联机邀请'}</h2>
    ${code ? `<div class="lan-code-row"><span>房间号</span><b class="room-code-big">${esc(code)}</b><button type="button" class="btn btn-sm" data-act="copy-code" data-code="${esc(code)}">复制房间号</button></div>` : ''}
    <div class="modal-text" style="margin-bottom:12px">${code
      ? '朋友扫码或打开下面的链接，登录/注册后会自动加入房间。'
      : '朋友扫码或打开下面的链接，登录后在联机大厅即可创建或加入房间。'}</div>
    ${cards ? `<div class="lan-invite-grid">${cards}</div>` : '<div class="empty-note">暂时没有检测到局域网地址。请确认电脑已连接 Wi-Fi 或网线，然后刷新页面重试。</div>'}
    <div class="lan-help">
      <div>• 朋友需要连接同一个 Wi-Fi / 局域网；如果你们使用 Radmin VPN，请选择「虚拟局域网 / 其他网络」对应的二维码。</div>
      <div>• 主机需要保持开机并运行服务器；每个朋友需要注册并登录一个账号。</div>
      <div>• 如果朋友打不开：在主机上双击游戏目录里的「启用局域网端口.bat」放行防火墙，或参考 README 的「本地联机」说明。</div>
    </div>
  </div>`;
}
function modalBattleInfoHtml() {
  const game = S.game;
  if (!game) return '<div class="modal narrow"><button class="modal-close" type="button" data-act="modal-close">✕</button><h2>战场信息</h2><div class="modal-text">当前没有进行中的对局。</div></div>';
  const bySeat = game.players.slice().sort((a, b) => a.seat - b.seat);
  const n = bySeat.length;
  let startIdx = bySeat.findIndex(p => p.seat === game.startingSeat);
  if (startIdx < 0) startIdx = 0;
  const dir = game.direction >= 0 ? 1 : -1;
  const order = [];
  for (let i = 0; i < n; i++) order.push(bySeat[((startIdx + dir * i) % n + n) % n]);
  const orderHtml = order.map((p, i) => {
    const h = heroOf(p.heroId);
    const cls = [p.id === game.turnPlayerId && !game.ended ? 'bi-cur' : '', !p.alive ? 'bi-dead' : ''].filter(Boolean).join(' ');
    return `<span class="${cls}">${i === 0 ? '<b>先手</b> ' : ''}${p.id === game.viewerId ? '你 · ' : ''}${esc(p.name)}（${esc(h.name)}）${p.id === game.turnPlayerId && !game.ended ? ' · 当前回合' : ''}${!p.alive ? ' · 已出局' : ''}</span>${i < order.length - 1 ? '<span class="bi-arrow">' + (dir > 0 ? '→' : '←') + '</span>' : ''}`;
  }).join('');
  const gl = game.global || {};
  const delayedNames = (gl.delayed || []).map(d => cardOf(d.id).name).filter(Boolean);
  const worldHtml = gl.tideSensitive ? `<div class="bi-global">
    <span class="chip ${gl.tide === 'high' ? 'tide-high' : 'tide-low'}">◈ 潮汐：${gl.tide === 'high' ? '涨潮（浪涌）' : '退潮（深海）'}</span>
    ${gl.fog ? `<span class="chip">海雾笼罩 · 距离 +1</span>` : ''}
    ${gl.noAttackRange ? '<span class="chip">大潮横江 · 杀无距离限制</span>' : ''}
    ${delayedNames.length ? `<span class="chip">场上延迟 · ${delayedNames.map(esc).join(' / ')}</span>` : ''}
  </div>` : '';
  const timeHtml = gl.timeSensitive ? `<div class="bi-global">
    <span class="chip time-chip ${gl.time === 'seal' ? 'time-seal' : 'time-flow'}">⧗ 时间状态：${gl.time === 'seal' ? '封时' : '流时'}</span>
    ${gl.timeMarkBonus ? '<span class="chip">时潮涌 · 打出牌获得刻痕额外 +1</span>' : ''}
    ${gl.timeDamageMinus ? '<span class="chip">万古凝 · 所有角色受到伤害 -1</span>' : ''}
  </div>` : '';
  const slotName = { weapon: '武器', armor: '护甲', mount: '坐骑', treasure: '宝物' };
  const cardsHtml = bySeat.map(p => {
    const h = heroOf(p.heroId), civ = civOf(p.civ);
    const isMe = p.id === game.viewerId;
    const lordMode = isLordGame(game);
    const isAlly = !lordMode && p.team === game.viewerTeam && !isMe;
    const role = isMe ? ['你', ''] : isAlly ? ['队友', 'ally'] : ['敌方', 'enemy'];
    const roleHtml = lordMode ? roleCardHtml(p, { compact: true }) : `<span class="bi-role ${role[1]}">${role[0]}</span>`;
    const ts = p.stats || {};
    const equips = Object.entries(p.equips || {}).filter(([, inst]) => inst);
    const delayed = (p.delayed || []).map(d => cardOf(d.id)).filter(Boolean);
    const equipHtml = equips.map(([slot, inst]) => {
      const def = cardOf(inst.id);
      const markText = inst.marks ? `（刻痕 ${inst.marks}）` : '';
      return `<div class="bi-line"><b>${esc(slotName[slot] || '装备')} · ${esc(def.name)}${markText}</b>　${esc(def.desc)}</div>`;
    }).join('');
    const delayedHtml = (p.delayed || []).map(d => {
      const def = cardOf(d.id);
      const markText = d.marks ? `（刻痕 ${d.marks}）` : '';
      return `<div class="bi-line"><b>判定区 · ${esc(def.name)}${markText}</b>　${esc(def.desc)}</div>`;
    }).join('');
    const buffs = buffChipsHtml(p.buffs);
    const chips = [
      `<span class="pp-stat">体力 ${Math.max(0, p.hp)}/${p.maxHp}</span>`,
      `<span class="pp-stat armor">护甲 ${p.armor || 0}</span>`,
      p.shield ? `<span class="pp-stat shield">护盾 ${p.shield}</span>` : '',
      p.tempShield ? `<span class="pp-stat shield temp">临时护盾 ${p.tempShield}</span>` : '',
      p.civ === 'chrono' ? `<span class="pp-stat">刻痕 ${p.markTotal || 0}</span>` : '',
      `<span class="pp-stat">手牌 ${p.handCount}</span>`,
      p.tideMarks ? `<span class="pp-stat tide-mark">◈ 汐痕 ${p.tideMarks}/2</span>` : '',
      p.yinlangBy ? '<span class="pp-stat tide-mark">引浪</span>' : '',
      p.cannotAttack ? '<span class="pp-stat warn">本回合不能攻击</span>' : '',
      p.isAI ? '<span class="pp-ai">AI</span>' : '',
      p.connected === false ? '<span class="pp-ai">离线</span>' : '',
      p.afk ? '<span class="pp-ai afk">挂机</span>' : ''
    ].filter(Boolean).join('');
    return `<div class="bi-card ${isMe ? 'me' : ''} ${!p.alive ? 'dead' : ''}">
      <div class="bi-head"><b>${esc(p.name)}</b>${roleHtml}<span class="bi-role">${esc(civ.name)} · ${esc(h.name)}</span>${!p.alive ? '<span class="bi-role enemy">已出局</span>' : ''}</div>
      <div class="bi-line">${chips}</div>
      <div class="bi-line bi-interactions"><b>互动</b>　丢 🍅 ${ts.tomatoesThrown || 0} · 🥚 ${ts.eggsThrown || 0}　被砸 🍅 ${ts.tomatoesReceived || 0} · 🥚 ${ts.eggsReceived || 0}</div>
      <div class="bi-line bi-faction"><b>阵营专属</b>　${factionBoxHtml(p, { compact: true })}</div>
      ${Array.isArray(p.summons) && p.summons.length ? `<div class="bi-line bi-summons"><b>召唤物</b>　${p.summons.map(s => `<span class="bi-summon">${esc(summonDef(s.type).name)} <b>${s.hp}/${s.maxHp}</b></span>`).join(' ')}</div>` : ''}
      ${p.resourceLocked ? '<div class="bi-line"><b>资源封锁</b>　本轮无法使用资源牌</div>' : ''}
      ${equipHtml || '<div class="bi-line bi-empty">装备：无</div>'}
      ${delayedHtml || ''}
      ${buffs ? `<div class="bi-line"><b>状态</b>　${buffs}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="modal wide battle-info-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick" style="font-size:11px;letter-spacing:3px;color:var(--gold);margin-bottom:6px">全桌公开信息</div>
    <h2>战场信息</h2>
    <div class="modal-text" style="margin-bottom:10px">这里汇总了行动顺序、各角色的装备、判定区与状态；手机窄屏看不全的面板信息可在这里查看。</div>
    <div class="battle-info-wrap">
      <div class="bi-order">${orderHtml}</div>
      ${worldHtml}
      ${timeHtml}
      <div class="bi-grid">${cardsHtml}</div>
    </div>
  </div>`;
}
function modalDiscardHtml() {
  const game = S.game;
  const pile = game && Array.isArray(game.discardPile) ? game.discardPile : [];
  const items = pile.map(item => {
    const c = cardOf(item.id);
    const owner = game ? playerOf(game, item.ownerId) : null;
    return `<div class="discard-item">
      ${tcardWrapHtml(item.id, { cls: 'clickable', act: 'open-card', marks: item.marks, extra: `data-card="${esc(item.id)}"` })}
      <div class="di-meta"><b>${esc(c.name)}</b><span>${owner ? esc(owner.name) : ''}</span></div>
    </div>`;
  }).join('');
  return `<div class="modal wide">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick" style="font-size:11px;letter-spacing:3px;color:var(--gold);margin-bottom:6px">全场公共信息</div>
    <h2>弃牌堆</h2>
    <div class="modal-text" style="margin-bottom:14px">最新弃掉的牌排在最上面，共 ${pile.length} 张。点击任意卡牌可查看大图。</div>
    ${items ? `<div class="discard-grid">${items}</div>` : '<div class="empty-note">弃牌堆还是空的。</div>'}
  </div>`;
}
function modalBattleGalleryHtml() {
  const g = S.battleGallery || (S.battleGallery = { tab: 'cards', civ: 'all', kind: 'all' });
  const kinds = [['all', '全部'], ['attack', '攻击'], ['defense', '防御'], ['heal', '恢复'], ['basic', '基础'], ['trick', '计谋'], ['equip', '装备'], ['event', '事件'], ['resource', '资源'], ['universal', '响应'], ['unit', '随从']];
  let cards = C.cardsList.slice();
  if (g.civ !== 'all') cards = cards.filter(c => c.civ === g.civ);
  if (g.kind !== 'all') cards = cards.filter(c => c.kind === g.kind);
  const cardsHtml = cards.length ? `<div class="gallery-grid">${cards.map(c => `<div class="gallery-card">${tcardWrapSimple(c.id)}</div>`).join('')}</div>` : '<div class="empty-note">这个筛选条件下没有卡牌。</div>';
  const heroesHtml = `<div class="hero-gallery">${C.heroesList.map(h => `<div class="hero-gallery-card" data-act="battle-gallery-hero" data-hero="${esc(h.id)}"><img class="hg-art" src="${esc(h.avatar)}" alt="${esc(h.name)}" loading="lazy"><div class="hg-info"><h3>${esc(h.name)}</h3><div class="hg-title">${esc(civOf(h.civ).name)} · ${esc(h.title)} · ♥ ${h.hp}</div><div class="hg-skills">${h.skills.map(s => `<div class="hg-skill"><b>${esc(s.name)}</b>${esc(s.desc)}</div>`).join('')}</div></div></div>`).join('')}</div>`;
  return `<div class="modal wide battle-gallery-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick" style="font-size:11px;letter-spacing:3px;color:var(--gold);margin-bottom:6px">战斗内图鉴</div>
    <h2>卡牌与武将图鉴</h2>
    <div class="modal-text" style="margin-bottom:12px">对局中随时查阅。鼠标悬停在卡牌上（触屏则长按）即可查看详情与完整效果；武将仍可点击查看技能详情。</div>
    <div class="filter-row">
      <button type="button" class="filter-chip ${g.tab === 'cards' ? 'active' : ''}" data-act="battle-gallery-tab" data-tab="cards">卡牌（${C.cardsList.length}）</button>
      <button type="button" class="filter-chip ${g.tab === 'heroes' ? 'active' : ''}" data-act="battle-gallery-tab" data-tab="heroes">武将（${C.heroesList.length}）</button>
      ${g.tab === 'cards' ? '<span class="muted" style="font-size:11px;align-self:center">可筛选文明与类型</span>' : ''}
    </div>
    ${g.tab === 'cards' ? `<div class="filter-row" style="margin-top:-2px">${galleryCivFilterHtml(g.civ, 'battle-gallery-civ')}</div><div class="filter-row" style="margin-top:-2px">${kinds.map(([k, label]) => `<button type="button" class="filter-chip ${g.kind === k ? 'active' : ''}" data-act="battle-gallery-kind" data-kind="${k}">${label}</button>`).join('')}</div>` : ''}
    <div class="battle-gallery-body" data-preserve-scroll="battle-gallery-body">${g.tab === 'cards' ? cardsHtml : heroesHtml}</div>
  </div>`;
}
function gameDeckForViewer() {
  const game = S.game;
  if (!game) return null;
  const me = (game.players || []).find(p => p.id === game.viewerId);
  if (!me) return null;
  const saved = me.deckId ? deckById(me.deckId) : null;
  const source = saved && Array.isArray(saved.cards)
    ? saved.cards
    : (game.isTutorial ? ((C.tutorialDecks || {})[me.civ]) : ((C.decks || {})[me.civ]));
  if (!Array.isArray(source) || !source.length) return null;
  const counts = new Map();
  for (const item of source) {
    const id = Array.isArray(item) ? item[0] : item;
    const n = Array.isArray(item) ? Math.max(0, Number(item[1]) || 0) : 1;
    if (!id || !n || !C.cards[id]) continue;
    counts.set(id, (counts.get(id) || 0) + n);
  }
  if (!counts.size) return null;
  const order = new Map(C.cardsList.map((card, i) => [card.id, i]));
  const cards = Array.from(counts, ([id, count]) => ({ id, count }))
    .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
  const civ = civOf(me.civ);
  const customName = me.deckName || (saved && saved.name) || '';
  const name = customName || (game.isTutorial ? '新手教学牌组' : (civ.deckName || `${civ.name}标准牌组`));
  return { name, civ: me.civ, cards, total: cards.reduce((n, card) => n + card.count, 0), custom: !!(customName || saved) };
}
function modalGameDeckHtml() {
  const info = gameDeckForViewer();
  if (!info) {
    return `<div class="modal narrow">
      <button class="modal-close" type="button" data-act="modal-close">✕</button>
      <h2>本局出战牌组</h2>
      <div class="modal-text">当前对局没有可查看的牌组信息。</div>
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close">关闭</button></div>
    </div>`;
  }
  const civ = civOf(info.civ);
  const rows = info.cards.map(({ id, count }) => {
    const card = cardOf(id);
    return `<div class="game-deck-row" title="${esc(card.desc || '')}">
      <span class="game-deck-qty">×${count}</span>
      <div class="game-deck-art">${tcardWrapSimple(id)}</div>
      <div class="game-deck-info"><b>${esc(card.name)}</b><small>${esc(card.typeLabel || '')}</small></div>
    </div>`;
  }).join('');
  return `<div class="modal wide game-deck-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick" style="font-size:11px;letter-spacing:3px;color:var(--gold);margin-bottom:6px">只读牌组预览</div>
    <h2>${esc(info.name)}</h2>
    <div class="game-deck-meta"><span class="chip">${esc(civ.emblem || '')} ${esc(civ.name)}</span><span class="chip">${info.total} 张</span><span class="chip">${info.cards.length} 种</span><span class="game-deck-ro">只读 · 对局中不能修改牌组</span></div>
    <div class="game-deck-grid" data-preserve-scroll="game-deck-grid">${rows}</div>
    <div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close">关闭</button></div>
  </div>`;
}
const SHOP_SPECIAL_DURATION = { 3: 2000, 4: 2800, 5: 3800 };
const SHOP_SPECIAL_FLIP_COUNT = { 3: 1, 4: 2, 5: 3 };
const SHOP_SPECIAL_FLIP_MS = { 3: 520, 4: 960, 5: 1450 };
const SHOP_CARD_TUMBLE_MS = 2400;
const SHOP_AUTO_FLIP_START_MS = 120;
const SHOP_AUTO_FLIP_GAP_MS = 280;
const SHOP_CARD_FLIP_SETTLE_MS = 680;
function shopRarityOfResult(r) {
  return r && r.type === 'follower' && Number(r.tier) >= 3 ? Number(r.tier) : 0;
}
function goldGachaFxHtml() {
  const particles = Array.from({ length: 28 }, (_, i) => {
    const x = (i * 37 + 11) % 100;
    const y = (i * 53 + 7) % 100;
    const size = 2 + (i % 4);
    const delay = ((i * 19) % 30) / 10;
    const duration = (2.1 + (i % 5) * 0.38).toFixed(2);
    return `<i style="--x:${x}%;--y:${y}%;--s:${size}px;--delay:${delay}s;--dur:${duration}s"></i>`;
  }).join('');
  return `<div class="card-gold-fx" aria-hidden="true"><span class="cgf-aura"></span><span class="cgf-particles">${particles}</span></div>`;
}
function shopMultiCount(kind) { return kind === 'follower' ? 5 : 10; }
function shopMultiCost(kind) {
  const cfg = C.shop[kind];
  return kind === 'follower' ? cfg.fiveCost : cfg.tenCost;
}
function goldSpotlightHtml(result) {
  const sparkles = Array.from({ length: 30 }, (_, i) => {
    const angle = (i / 30) * Math.PI * 2 + i * 0.41;
    const radius = 26 + ((i * 17) % 34);
    const x = Math.round(50 + Math.cos(angle) * radius);
    const y = Math.round(48 + Math.sin(angle) * radius);
    const size = 4 + (i % 5) * 2;
    const delay = ((i * 13) % 17) / 10;
    const duration = (1.7 + (i % 4) * 0.35).toFixed(2);
    return `<i class="${i % 4 === 0 ? 'mote' : 'star'}" style="--x:${x}%;--y:${y}%;--s:${size}px;--delay:${delay}s;--dur:${duration}s"></i>`;
  }).join('');
  const h = heroOf(result.heroId);
  const detail = result.duplicate ? `重复 · 已转化为 ${Number(result.refund) || 0} 金币` : '新收藏';
  return `<div class="gold-spotlight" id="gold-spotlight" role="dialog" aria-label="金卡展示，点击空白处收起">
    <div class="gs-backdrop" data-act="gold-spotlight-close"></div>
    <div class="gs-stage">
      <div class="gs-card">
        <div class="gs-aura" aria-hidden="true"></div>
        <div class="gs-rays" aria-hidden="true"></div>
        <div class="gs-halo" aria-hidden="true"></div>
        <div class="gs-flash" aria-hidden="true"></div>
        <div class="gs-sparkles" aria-hidden="true">${sparkles}</div>
        ${collectibleCardHtml(result.key, { owned: true })}
        <div class="gs-caption"><b>${esc(h ? h.name : (result.heroId || '金色角色卡'))}</b><span>金色角色卡 · ${esc(detail)}</span><small>点击空白处收起</small></div>
      </div>
    </div>
  </div>`;
}
function showGoldSpotlight(result, rv) {
  if (!result || !result.key) return;
  if (document.getElementById('gold-spotlight')) return;
  const r = rv || S.shopReveal;
  const stage = document.createElement('div');
  stage.innerHTML = goldSpotlightHtml(result);
  const el = stage.firstElementChild;
  document.body.appendChild(el);
  if (r) r.goldSpotlight = el;
  const card = el.querySelector('.gs-card');
  const source = document.querySelector('.shop-result-modal .draw-result.quality-gold .collectible-card');
  if (card && source && typeof card.animate === 'function') {
    card.style.animation = 'none';
    const target = card.getBoundingClientRect();
    const src = source.getBoundingClientRect();
    if (src.width > 0 && target.width > 0) {
      const scale = src.width / target.width;
      const dx = (src.left + src.width / 2) - (target.left + target.width / 2);
      const dy = (src.top + src.height / 2) - (target.top + target.height / 2);
      const anim = card.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: .3 },
        { offset: .62, transform: 'translate(0px, 0px) scale(1.06)', opacity: 1 },
        { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }
      ], { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
      card._gsOpenAnim = anim;
      anim.onfinish = () => { try { anim.cancel(); } catch (_) {} card._gsOpenAnim = null; };
    }
  }
}
function closeGoldSpotlight() {
  const el = document.getElementById('gold-spotlight');
  const rv = S.shopReveal;
  if (!el) { if (rv) rv.goldSpotlight = null; return; }
  if (el.dataset.closing === '1') return;
  el.dataset.closing = '1';
  const card = el.querySelector('.gs-card');
  const source = document.querySelector('.shop-result-modal .draw-result.quality-gold .collectible-card');
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (document.getElementById('gold-spotlight') === el) el.remove();
    if (rv) rv.goldSpotlight = null;
  };
  if (card && card._gsOpenAnim) { try { card._gsOpenAnim.cancel(); } catch (_) {} card._gsOpenAnim = null; }
  el.classList.add('is-closing');
  if (card && source && typeof card.animate === 'function') {
    const from = card.getBoundingClientRect();
    const to = source.getBoundingClientRect();
    if (from.width > 0 && to.width > 0) {
      const scale = to.width / from.width;
      const dx = (to.left + to.width / 2) - (from.left + from.width / 2);
      const dy = (to.top + to.height / 2) - (from.top + from.height / 2);
      card.style.animation = 'none';
      const anim = card.animate([
        { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: .55 }
      ], { duration: 300, easing: 'cubic-bezier(.22,.75,.24,1)', fill: 'forwards' });
      let done = false;
      const finishAnim = () => { if (done) return; done = true; finish(); };
      anim.onfinish = finishAnim;
      anim.oncancel = finishAnim;
      setTimeout(finishAnim, 360);
      return;
    }
  }
  setTimeout(finish, 120);
}
function modalShopResultHtml(m) {
  const data = m.data || {};
  const kind = data.kind === 'follower' ? 'follower' : 'card';
  const isFollower = kind === 'follower';
  const cfg = C.shop[kind];
  const count = Math.max(1, Number(data.count) || 1);
  const isMulti = count > 1;
  const title = isFollower
    ? `${cfg.name} · ${isMulti ? '五连开箱' : '单抽开箱'}`
    : `${cfg.name} · ${isMulti ? '十连结果' : '单抽结果'}`;
  const items = (data.results || []).map((r, i) => {
    let inner = '';
    let qualityClass = '';
    if (r.type === 'coins') {
      inner = `<div class="draw-result-coin" aria-hidden="true">🪙</div><b>金币返还</b><span>+${Number(r.refund) || 0} 金币</span>`;
    } else if (r.type === 'card') {
      qualityClass = ` quality-${r.quality}`;
      const cardHtml = collectibleCardHtml(r.key, { owned: true });
      const cardView = isFollower ? cardHtml : `<div class="shop-card-sway"><div class="shop-card-tilt">${cardHtml}</div></div>`;
      inner = cardView + `<b>${r.duplicate ? '重复' : '新收藏'}</b><span>${r.duplicate ? `已转化为 ${Number(r.refund) || 0} 金币` : '已加入我的收藏'}</span>`;
    } else {
      const f = followerOf(r.followerId);
      inner = followerFigureHtml(r.followerId, { idle: true, showName: false }) + `<b>${esc(f ? f.name : r.followerId)}</b><span>${r.duplicate ? `重复 · 已转化为 ${Number(r.refund) || 0} 金币` : '已加入我的收藏'}</span>`;
    }
    const rarity = shopRarityOfResult(r);
    const goldBack = !isFollower && r.type === 'card' && r.quality === 'gold';
    const flipAttrs = !isFollower ? ` data-act="shop-card-flip" data-shop-index="${i}" role="button" tabindex="0" aria-label="${goldBack ? '金卡背面，等待放大后点击翻开' : '角色卡背面，翻滚中'}"` : '';
    return `<div class="draw-result ${r.type} ${r.duplicate ? 'duplicate' : ''}${qualityClass}${rarity ? ` rarity-${rarity}` : ''}" data-shop-result="${i}"${flipAttrs}>
      <div class="dr-front">${r.guaranteed ? `<em class="draw-guarantee">${isFollower ? '五连保底' : '十连保底'}</em>` : ''}${inner}</div>
      <div class="dr-back" aria-hidden="true"><span class="dr-back-rune">✦</span><small>${isFollower ? '随从盲盒' : '角色卡匣'}</small>${goldBack ? '<em class="dr-back-cue">点击翻开</em>' : ''}</div>
    </div>`;
  }).join('');
  const reelWindow = (attrs) => `<div class="cs2-reel-window" ${attrs}>
        <div class="cs2-reel-track"></div>
        <div class="cs2-reel-fade" aria-hidden="true"></div>
        <div class="cs2-reel-pointer" aria-hidden="true"></div>
      </div>`;
  const reelBody = isMulti
    ? `<div class="cs2-reel-stack" id="cs2-reel-stack">${Array.from({ length: count }, (_, i) => `<div class="cs2-reel-row"><span class="cs2-reel-index">${i + 1}</span>${reelWindow(`data-reel-window="${i}"`)}</div>`).join('')}</div>`
    : reelWindow('id="cs2-reel-window" data-reel-window="0"');
  const reel = isFollower ? `<div class="cs2-reel-zone" id="cs2-reel-zone">
      <div class="cs2-reel-head"><span>随从盲盒 · 开箱滚轮</span><span id="cs2-reel-progress">0 / ${count}</span></div>
      ${reelBody}
      <div class="cs2-reel-caption" id="cs2-reel-caption">${isMulti ? '五个滚轮准备中…' : '准备开箱…'}</div>
    </div>` : '';
  const gridClass = `${isFollower && isMulti ? 'five' : (count === 10 ? 'ten' : 'single')}${isFollower ? ' cs2-final-grid' : ' card-final-grid'}`;
  return `<div class="modal wide shop-result-modal ${isFollower ? `cs2-mode ${isMulti ? 'cs2-multi' : 'cs2-single'}` : 'card-mode'}">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick">收藏商店 · ${isFollower ? '开箱' : '抽取结果'}</div>
    <h2>${esc(title)}</h2>
    <div class="modal-text">抽取花费 ${Number(data.cost) || 0} 金币 · 当前金币 🪙 ${Number(data.coins) || Number(S.user && S.user.coins) || 0}</div>
    ${reel}
    <div class="draw-result-grid ${gridClass}">${isFollower ? '' : goldGachaFxHtml()}${items}</div>
    <div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close" disabled aria-disabled="true">收下</button><button type="button" class="btn" data-act="shop-again" data-kind="${kind}" data-count="${count}" disabled aria-disabled="true">再来一次</button></div>
  </div>`;
}
function cancelShopReveal() {
  const rv = S.shopReveal;
  if (!rv) return;
  rv.timers.forEach(id => clearTimeout(id));
  rv.timers = [];
  if (rv.overlay) { rv.overlay.remove(); rv.overlay = null; }
  if (rv.goldSpotlight) { rv.goldSpotlight.remove(); rv.goldSpotlight = null; }
  S.shopReveal = null;
}
function shopCardsAllRevealed(rv) {
  if (!rv || rv.mode !== 'flip' || !(rv.revealedCards instanceof Set)) return false;
  const goldSeen = rv.goldSeen instanceof Set ? rv.goldSeen : new Set();
  return rv.results.every((r, i) => {
    const gold = r && r.type === 'card' && r.quality === 'gold';
    return gold ? goldSeen.has(i) : rv.revealedCards.has(i);
  });
}
function syncShopActionButtons(rv) {
  const enabled = rv && rv.mode === 'flip' ? shopCardsAllRevealed(rv) : !!(rv && rv.done);
  document.querySelectorAll('.shop-result-modal .modal-actions [data-act="modal-close"], .shop-result-modal .modal-actions [data-act="shop-again"]').forEach(btn => {
    btn.disabled = !enabled;
    btn.setAttribute('aria-disabled', enabled ? 'false' : 'true');
  });
  if (rv && rv.mode === 'flip') rv.done = enabled;
  return enabled;
}
function syncShopRevealDom() {
  const rv = S.shopReveal;
  if (!rv) return;
  if (!S.modal || S.modal.type !== 'shopResult' || S.modal.data !== rv.data) { cancelShopReveal(); return; }
  if (rv.mode === 'flip' && rv.revealedCards instanceof Set) {
    document.querySelectorAll('.draw-result[data-shop-result]').forEach((el, i) => {
      const shown = rv.revealedCards.has(i);
      const result = rv.results[i];
      const isGold = !!(result && result.type === 'card' && result.quality === 'gold');
      el.classList.toggle('revealed', shown);
      el.classList.toggle('gold-special', !!(isGold && !shown && rv.goldStage));
      el.classList.toggle('card-ready', !shown && !!rv.tumbleDone && (!isGold || !!rv.goldStage));
      el.classList.toggle('card-tumbling', !shown && !rv.tumbleDone);
    });
    const modal = document.querySelector('.shop-result-modal.card-mode');
    if (modal) modal.classList.remove('gold-active', 'silver-active');
    if (rv.results.some((r, i) => r.type === 'card' && r.quality === 'gold' && rv.revealedCards.has(i))) activateCardGoldFx();
    else if (rv.results.some((r, i) => r.type === 'card' && r.quality === 'silver' && rv.revealedCards.has(i))) activateCardSilverFx();
    syncShopActionButtons(rv);
    return;
  }
  document.querySelectorAll('.draw-result[data-shop-result]').forEach((el, i) => {
    if (rv.done || i < rv.revealedCount) el.classList.add('revealed');
  });
  if (rv.mode === 'cs2' && rv.done) document.querySelectorAll('.shop-result-modal.cs2-mode').forEach(el => el.classList.remove('cs2-mode'));
  if (rv.mode === 'flip') {
    if (rv.results.some((r, i) => r.type === 'card' && r.quality === 'gold' && (rv.done || i < rv.revealedCount))) activateCardGoldFx();
    else if (rv.results.some((r, i) => r.type === 'card' && r.quality === 'silver' && (rv.done || i < rv.revealedCount))) activateCardSilverFx();
  }
  const bar = document.querySelector('.shop-reveal-bar');
  if (bar) bar.hidden = !!rv.done;
  syncShopActionButtons(rv);
}
function finishShopReveal(rv, skipped = false) {
  if (S.shopReveal !== rv) return;
  rv.timers.forEach(id => clearTimeout(id));
  rv.timers = [];
  if (rv.overlay) { rv.overlay.remove(); rv.overlay = null; }
  rv.revealedCount = rv.results.length;
  rv.done = true;
  rv.skipped = !!skipped;
  if (rv.mode === 'cs2') document.querySelectorAll('.shop-result-modal.cs2-mode').forEach(el => el.classList.remove('cs2-mode'));
  if (rv.mode === 'flip') {
    if (rv.results.some(r => r.type === 'card' && r.quality === 'gold')) activateCardGoldFx();
    else if (rv.results.some(r => r.type === 'card' && r.quality === 'silver')) activateCardSilverFx();
  }
  document.querySelectorAll('.draw-result[data-shop-result]').forEach(el => el.classList.add('revealed'));
  document.querySelectorAll('.shop-reveal-bar').forEach(el => { el.hidden = true; });
  if (rv.mode === 'flip' && !skipped && !rv.goldSpotlightScheduled) {
    const gold = rv.results.find(r => r.type === 'card' && r.quality === 'gold');
    if (gold && gold.key) {
      rv.goldSpotlightScheduled = true;
      const openId = setTimeout(() => {
        if (S.shopReveal !== rv || !S.modal || S.modal.type !== 'shopResult') return;
        showGoldSpotlight(gold, rv);
      }, 380);
      rv.timers.push(openId);
    }
  }
  syncShopActionButtons(rv);
}
function activateCardGoldFx() {
  if (!S.modal || S.modal.type !== 'shopResult' || S.modal.data.kind !== 'card') return;
  const modal = document.querySelector('.shop-result-modal.card-mode');
  if (modal) { modal.classList.remove('silver-active'); modal.classList.add('gold-active'); }
}
function activateCardSilverFx() {
  if (!S.modal || S.modal.type !== 'shopResult' || S.modal.data.kind !== 'card') return;
  const modal = document.querySelector('.shop-result-modal.card-mode');
  if (modal && !modal.classList.contains('gold-active')) modal.classList.add('silver-active');
}
function skipShopReveal() {
  const rv = S.shopReveal;
  if (rv) { finishShopReveal(rv, true); return; }
  document.querySelectorAll('.shop-result-modal.cs2-mode').forEach(el => el.classList.remove('cs2-mode'));
  document.querySelectorAll('.draw-result[data-shop-result]').forEach(el => el.classList.add('revealed'));
  document.querySelectorAll('.shop-reveal-bar').forEach(el => { el.hidden = true; });
}
function shopSpecialOverlayHtml(result, flips = 1) {
  const f = followerOf(result.followerId);
  if (!f) return '';
  const tier = tierOfNumber(f.tier);
  const particleCount = f.tier === 5 ? 32 : f.tier === 4 ? 22 : 14;
  const particles = Array.from({ length: particleCount }, (_, i) => {
    const angle = (i / particleCount) * Math.PI * 2 + i * 0.37;
    const dist = 145 + ((i * 53) % 175);
    const dx = Math.round(Math.cos(angle) * dist);
    const dy = Math.round(Math.sin(angle) * dist);
    const size = 2 + (i % 4);
    const delay = (i % 9) * 35;
    return `<i style="--dx:${dx}px;--dy:${dy}px;--delay:${delay}ms;--size:${size}px"></i>`;
  }).join('');
  const detail = result.duplicate ? `重复 · 已转化为 ${Number(result.refund) || 0} 金币` : '已加入我的收藏';
  return `<div class="rs-backdrop"></div>
    <div class="rs-rays" aria-hidden="true"></div>
    <div class="rs-flipback flips-${Number(flips) || 1}" aria-hidden="true"></div>
    <div class="rs-rings" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="rs-particles" aria-hidden="true">${particles}</div>
    <div class="rs-content">
      <div class="rs-kicker">${esc(tier.name)}随从</div>
      <div class="rs-art">${followerFigureHtml(f.id, { idle: true, showName: false })}</div>
      <div class="rs-name">${esc(f.name)}</div>
      <div class="rs-meta">${esc(detail)}</div>
    </div>
    <button type="button" class="btn btn-sm rs-skip" data-act="shop-reveal-skip">跳过演出</button>`;
}
function showShopSpecial(sp, rv, duration) {
  if (S.shopReveal !== rv) return;
  if (rv.overlay) { rv.overlay.remove(); rv.overlay = null; }
  const flips = SHOP_SPECIAL_FLIP_COUNT[sp.tier] || 1;
  const flipMs = SHOP_SPECIAL_FLIP_MS[sp.tier] || 520;
  const html = shopSpecialOverlayHtml(sp.r, flips);
  if (!html) return;
  const stage = document.createElement('div');
  stage.className = `rarity-stage rarity-${sp.tier}`;
  stage.style.setProperty('--rs-duration', `${duration}ms`);
  stage.style.setProperty('--rs-flip-duration', `${flipMs}ms`);
  stage.style.setProperty('--rs-content-delay', `${flipMs}ms`);
  stage.setAttribute('role', 'dialog');
  stage.setAttribute('aria-label', `${tierOfNumber(sp.tier).name}随从出场`);
  stage.innerHTML = html;
  rv.overlay = stage;
  document.body.appendChild(stage);
  if (sp.tier === 3) sfx('revealRare');
  else if (sp.tier === 4) sfx('revealEpic');
  else sfx('revealLegend');
}
function cs2RandomFollower() {
  const weights = [0.52, 0.27, 0.13, 0.06, 0.02];
  let roll = Math.random();
  let tier = 1;
  for (let i = 0; i < weights.length; i++) { roll -= weights[i]; if (roll <= 0) { tier = i + 1; break; } }
  const pool = (C.followers || []).filter(f => f.tier === tier);
  if (!pool.length) return (C.followers || [])[0] || null;
  return pool[Math.floor(Math.random() * pool.length)];
}
function cs2ReelItemHtml(item) {
  if (item.type === 'coins') {
    return `<div class="cs2-reel-item coin"><span class="cs2-reel-coin">🪙</span><span>金币返还</span></div>`;
  }
  const f = followerOf(item.followerId);
  if (!f) return '';
  return `<div class="cs2-reel-item tier-${f.tier}"><img src="${esc(f.img)}" alt="" draggable="false"><span>${esc(f.name)}</span></div>`;
}
function cs2ResultText(r) {
  if (r.type === 'coins') return `金币返还 +${Number(r.refund) || 0}`;
  if (r.type === 'card') {
    const h = heroOf(r.heroId), q = qualityOf(r.quality);
    return `${h ? h.name : r.heroId} · ${q ? q.name : r.quality}`;
  }
  const f = followerOf(r.followerId), tier = f ? tierOfNumber(f.tier) : null;
  return `${f ? f.name : r.followerId}${tier ? ` · ${tier.name}` : ''}`;
}
function startCs2Reveal(rv, schedule) {
  const modal = document.querySelector('.shop-result-modal.cs2-mode');
  const windows = modal ? Array.from(modal.querySelectorAll('.cs2-reel-window')) : [];
  const captionEl = modal && modal.querySelector('#cs2-reel-caption');
  const progressEl = modal && modal.querySelector('#cs2-reel-progress');
  const total = rv.results.length;
  const isMulti = total > 1;
  if (!modal || windows.length !== total) { finishShopReveal(rv, true); return; }

  const addReelFillers = (items, n) => {
    for (let i = 0; i < n; i++) {
      const f = cs2RandomFollower();
      if (f) items.push({ type: 'follower', followerId: f.id });
    }
  };
  const reelStates = windows.map((windowEl, i) => {
    const track = windowEl.querySelector('.cs2-reel-track');
    if (!track) return null;
    const items = [];
    addReelFillers(items, isMulti ? 18 : 26);
    const targetIndex = items.length;
    const r = rv.results[i];
    items.push(r.type === 'coins' ? { type: 'coins', refund: r.refund } : { type: 'follower', followerId: r.followerId });
    addReelFillers(items, isMulti ? 12 : 18);
    track.innerHTML = items.map(cs2ReelItemHtml).join('');
    track.style.setProperty('--cs2-spin-ms', '0ms');
    track.style.transform = 'translate3d(0px, 0, 0)';
    return { windowEl, track, target: track.children[targetIndex] };
  });
  if (reelStates.some(st => !st || !st.target)) { finishShopReveal(rv, true); return; }
  void modal.offsetWidth;

  // 1.80：随从盲盒滚轮每个额外延长 1.5 秒，给玩家看清滚动过程。
  const durations = (isMulti ? [5500, 5800, 5300, 6000, 5600] : [5100]).map(ms => ms + 1500);
  const setCaption = (text) => { if (captionEl) captionEl.textContent = text; };
  const setProgress = (n) => { if (progressEl) progressEl.textContent = `${n} / ${total}`; };
  setProgress(0);
  setCaption(isMulti ? '五个滚轮准备中…' : '准备开箱…');

  let landed = 0;
  const runSpecials = () => {
    const specials = rv.results.map((r, i) => {
      const tier = shopRarityOfResult(r);
      return tier ? { r, i, tier } : null;
    }).filter(Boolean);
    if (!specials.length) {
      schedule(isMulti ? 650 : 450, () => finishShopReveal(rv, false));
      return;
    }
    let t = isMulti ? 500 : 300;
    specials.forEach(sp => {
      const duration = SHOP_SPECIAL_DURATION[sp.tier] || 2000;
      schedule(t, () => showShopSpecial(sp, rv, duration));
      schedule(t + duration, () => {
        if (rv.overlay) { rv.overlay.remove(); rv.overlay = null; }
      });
      t += duration + 160;
    });
    schedule(t + 100, () => finishShopReveal(rv, false));
  };

  schedule(420, () => {
    if (S.shopReveal !== rv) return;
    setCaption(isMulti ? '五个滚轮一起滚动中…' : '滚动中…');
    reelStates.forEach((st, i) => {
      const spinMs = durations[i] || 3000;
      st.track.style.setProperty('--cs2-spin-ms', `${spinMs}ms`);
      const offset = st.target.offsetLeft + st.target.offsetWidth / 2 - st.windowEl.clientWidth / 2;
      st.track.style.transform = `translate3d(${-offset}px, 0, 0)`;
      schedule(spinMs + 100, () => {
        st.target.classList.add('is-hit');
        landed += 1;
        setProgress(landed);
        if (landed === total) {
          if (isMulti) setCaption('五个滚轮都停好了，正在整理开出的随从…');
          else setCaption(`第 1/1 抽：${cs2ResultText(rv.results[0])}`);
          schedule(300, runSpecials);
        }
      });
    });
  });
}
function startShopReveal() {
  cancelShopReveal();
  if (!S.modal || S.modal.type !== 'shopResult') return;
  const results = (S.modal.data && S.modal.data.results) || [];
  if (!results.length) return;
  const mode = S.modal.data.kind === 'follower' ? 'cs2' : 'flip';
  const rv = { data: S.modal.data, results, revealedCount: 0, timers: [], overlay: null, done: false, skipped: false, mode };
  S.shopReveal = rv;
  // 抽卡演出不跟随系统“减少动态效果”跳过：玩家需要看到翻牌 / 开箱与稀有度出场；仍可随时一键跳过。
  const schedule = (delay, fn) => {
    const id = setTimeout(() => { if (S.shopReveal !== rv) return; fn(); }, Math.max(0, delay));
    rv.timers.push(id);
  };
  if (mode === 'cs2') { startCs2Reveal(rv, schedule); return; }
  startShopCardReveal(rv, schedule);
}
function startShopCardReveal(rv, schedule) {
  const modal = document.querySelector('.shop-result-modal.card-mode');
  const cards = modal ? Array.from(modal.querySelectorAll('.draw-result[data-shop-result]')) : [];
  if (!modal || cards.length !== rv.results.length) { finishShopReveal(rv, true); return; }
  rv.revealedCards = new Set();
  rv.tumbleDone = false;
  rv.goldStage = false;
  rv.goldSeen = new Set();
  rv.revealedCount = 0;
  rv.done = false;
  syncShopActionButtons(rv);
  cards.forEach((el, i) => {
    el.style.setProperty('--tumble-ms', `${SHOP_CARD_TUMBLE_MS}ms`);
    el.classList.remove('card-ready', 'revealed');
    el.classList.add('card-tumbling');
    el.setAttribute('aria-label', `第 ${i + 1} 张结果，卡牌翻滚中`);
  });
  // 银卡、普卡与金币返还结果从翻滚开始后便按原顺序自动翻面，不再等全部停下。
  const autoQueue = rv.results
    .map((r, i) => ({ r, i }))
    .filter(x => !(x.r && x.r.type === 'card' && x.r.quality === 'gold'))
    .map(x => x.i);
  autoQueue.forEach((idx, step) => {
    schedule(SHOP_AUTO_FLIP_START_MS + step * SHOP_AUTO_FLIP_GAP_MS, () => {
      if (S.shopReveal !== rv || rv.revealedCards.has(idx)) return;
      revealShopCard(idx, null, true);
    });
  });
  const tumbleAt = SHOP_CARD_TUMBLE_MS + 30;
  const autoSettledAt = autoQueue.length
    ? SHOP_AUTO_FLIP_START_MS + (autoQueue.length - 1) * SHOP_AUTO_FLIP_GAP_MS + SHOP_CARD_FLIP_SETTLE_MS
    : 0;
  schedule(tumbleAt, () => {
    if (S.shopReveal !== rv) return;
    rv.tumbleDone = true;
    syncShopRevealDom();
    cards.forEach((el, i) => {
      if (rv.revealedCards.has(i)) return;
      const r = rv.results[i];
      if (r && r.type === 'card' && r.quality === 'gold') el.setAttribute('aria-label', `第 ${i + 1} 张金卡背面，等待放大`);
    });
  });
  // 金卡要等自动翻开的银 / 普 / 金币结果也停下后，才开始慢慢放大。
  schedule(Math.max(tumbleAt, autoSettledAt), () => {
    if (S.shopReveal !== rv) return;
    rv.goldStage = true;
    syncShopRevealDom();
    cards.forEach((el, i) => {
      if (rv.revealedCards.has(i)) return;
      const r = rv.results[i];
      if (r && r.type === 'card' && r.quality === 'gold') el.setAttribute('aria-label', `第 ${i + 1} 张金卡背面，点击翻开`);
    });
    const firstGold = rv.results.findIndex(r => r && r.type === 'card' && r.quality === 'gold');
    if (firstGold >= 0 && !collectibleZoomState) openGoldFocusCard(firstGold);
  });
}
function revealShopCard(index, el, auto = false) {
  const rv = S.shopReveal;
  if (!rv || rv.mode !== 'flip' || !(rv.revealedCards instanceof Set)) return;
  if (!Number.isInteger(index) || index < 0 || index >= rv.results.length) return;
  const cardEl = el || document.querySelector(`.draw-result[data-shop-result="${index}"]`);
  const result = rv.results[index];
  if (result && result.type === 'card' && result.quality === 'gold') {
    if (!auto && rv.goldStage) {
      if (rv.revealedCards.has(index)) openCollectibleZoom(result.key);
      else openGoldFocusCard(index);
    }
    return;
  }
  if (rv.revealedCards.has(index)) {
    if (!auto) {
      const opened = rv.results[index];
      if (opened && opened.type === 'card' && opened.key) openCollectibleZoom(opened.key);
    }
    return;
  }
  if (!cardEl) return;
  if (auto) {
    if (!result || (result.type === 'card' && result.quality === 'gold')) return;
  } else if (!rv.tumbleDone || !cardEl.classList.contains('card-ready')) return;
  rv.revealedCards.add(index);
  rv.revealedCount = rv.revealedCards.size;
  rv.done = rv.revealedCount >= rv.results.length;
  syncShopRevealDom();
  const h = result && result.type === 'card' ? heroOf(result.heroId) : null;
  const q = result && result.type === 'card' ? qualityOf(result.quality) : null;
  cardEl.setAttribute('aria-label', result && result.type === 'card' ? `已翻开：${(h && h.name) || '角色卡'} · ${(q && q.name) || ''}，点击放大查看` : '已翻开抽取结果');
  if (result && result.type === 'card' && result.key) cardEl.title = '点击放大查看';
}
function modalFollowerPickerHtml(m) {
  const u = S.user || {};
  const owned = sortFollowerIdsByRarity(Object.keys((u.collection && u.collection.followers) || {}));
  const current = (u.showcase && u.showcase.follower) || null;
  return `<div class="modal wide follower-picker-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick">开局前准备 · 携带随从</div>
    <h2>选择携带的随从</h2>
    <div class="modal-text">随从会出现在对局中你的角色面板旁（手机版在角色血量右侧）；对手行动时待机，轮到你可以点按钮让它说话 / 走路 / 坐下 / 互动。所有随从都可以点「说」或点击随从说话；普通随从只有待机与走路，精良以上解锁坐下与互动。这里选择的随从也会成为主页展柜中的随从。</div>
    <div class="follower-picker-grid modal-picker">${owned.map(id => {
      const f = followerOf(id), selected = current === id;
      return `<button type="button" class="follower-pick ${selected ? 'selected' : ''}" data-act="pick-follower" data-id="${esc(id)}">${followerFigureHtml(id, { idle: true, showName: false })}<span>${esc(f ? f.name : id)}</span><em>${f ? esc(tierOfNumber(f.tier).name) : ''}${selected ? ' · 当前携带' : ''}</em></button>`;
    }).join('')}</div>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">关闭</button>${!S.room && !S.game ? '<button type="button" class="btn btn-ghost" data-act="nav" data-view="shop">去收藏商店 →</button>' : ''}</div>
  </div>`;
}
function modalFollowerDetailHtml(m) {
  const f = followerOf(m.id);
  if (!f) return '';
  const tier = tierOfNumber(f.tier);
  const u = S.user || {};
  const owned = !!(u.collection && u.collection.followers && u.collection.followers[f.id]);
  const animationNote = f.tier === 1 ? '普通随从：待机、走路' : '可播放：待机、走路、坐下、互动';
  return `<div class="modal wide follower-detail-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick">随从设定 · ${esc(tier.name)}</div>
    <h2>${esc(f.name)}</h2>
    <div class="follower-detail-layout">
      <div class="follower-detail-art">
        ${followerFigureHtml(f.id, { idle: true, showName: false })}
      </div>
      <div class="follower-detail-info">
        <p class="follower-detail-flavor">${esc(f.desc || '')}</p>
        <div class="follower-detail-ability"><b>随从技能文案</b><p>${esc(f.ability || '暂无设定')}</p></div>
        <div class="follower-detail-anims">
          <span class="chip">待机 · ${esc(f.idleName || '待机')}</span>
          ${followerActionAllowed(f, 'walk') ? `<span class="chip">走路 · ${esc(f.walkName || '走路')}</span>` : ''}
          ${followerActionAllowed(f, 'sit') ? `<span class="chip">坐下 · ${esc(f.sitName || '坐下')}</span>` : ''}
          ${followerActionAllowed(f, 'interact') ? `<span class="chip">互动 · ${esc(f.specialName || '互动')}</span>` : ''}
        </div>
        <div class="follower-detail-actions">${followerActionsHtml(f, 'detail')}</div>
        <div class="follower-detail-talk"><button type="button" class="ff-action detail" data-act="follower-preview-talk" data-id="${esc(f.id)}">说句话</button><span class="follower-preview-talk-text" data-follower-preview hidden></span></div>
        <div class="follower-detail-note">${esc(animationNote)}。${owned ? '你已收藏这只随从。' : '尚未收藏，可在随从盲盒中抽取。'}<br>当前版本随从能力作为收藏设定与动画文案展示，不直接改变对局数值。</div>
      </div>
    </div>
    <div class="modal-actions"><button type="button" class="btn" data-act="modal-close">关闭</button>${owned ? `<button type="button" class="btn btn-gold" data-act="pick-follower" data-id="${esc(f.id)}">设为携带随从</button>` : ''}</div>
  </div>`;
}
function modalQuickWheelHtml(m) {
  const items = quickChatItems();
  const radius = 128;
  const buttons = items.map((item, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, items.length);
    const x = Math.round(Math.cos(angle) * radius), y = Math.round(Math.sin(angle) * radius);
    return `<button type="button" class="wheel-item ${item.emoji ? 'emoji' : 'phrase'}" style="left:calc(50% + ${x}px);top:calc(50% + ${y}px)" data-act="quick-send" data-key="${esc(item.key)}" data-context="${esc(m.context || 'game')}" title="发送：${esc(item.text)}">${esc(item.text)}</button>`;
  }).join('');
  return `<div class="modal quick-wheel-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick">快捷交流 · 我的短语与表情</div>
    <h2>${m.context === 'room' ? '房间快捷轮盘' : '对局快捷轮盘'}</h2>
    <div class="modal-text">不能在对局中自由打字；可以点下方按钮配置自己的快捷短语。轻点一项即可发送，对手行动时也可以发，服务端会限制发送频率防刷屏。</div>
    <div class="quick-wheel">
      <div class="wheel-ring"></div>
      ${buttons}
      <button type="button" class="wheel-center" data-act="modal-close" title="关闭">✕</button>
    </div>
    <div class="quick-wheel-hint">${m.context === 'room' ? '发给房间里的所有人' : '发给对局中的所有人'}</div>
    <div class="quick-wheel-settings"><button type="button" class="btn btn-ghost btn-sm" data-act="open-quick-chat-settings" data-context="${esc(m.context || 'game')}">设置快捷短语</button></div>
  </div>`;
}
function modalQuickChatSettingsHtml() {
  const draft = Array.isArray(S.quickChatDraft) ? S.quickChatDraft : [];
  const rows = draft.map((item, i) => `<div class="qc-row">
    <span class="qc-index">${i + 1}</span>
    <input type="text" class="qc-input" data-qc-idx="${i}" value="${esc(item.text || '')}" maxlength="16" placeholder="输入快捷短语（最多 16 字）" autocomplete="off">
    <button type="button" class="btn btn-sm btn-ghost" data-act="quick-chat-move-up" data-idx="${i}" ${i === 0 ? 'disabled' : ''} title="上移">↑</button>
    <button type="button" class="btn btn-sm btn-ghost" data-act="quick-chat-move-down" data-idx="${i}" ${i === draft.length - 1 ? 'disabled' : ''} title="下移">↓</button>
    <button type="button" class="btn btn-sm btn-ghost" data-act="quick-chat-remove" data-idx="${i}" title="删除">✕</button>
  </div>`).join('');
  return `<div class="modal quick-chat-settings-modal">
    <button class="modal-close" type="button" data-act="quick-chat-cancel">✕</button>
    <div class="kick">快捷短语设置</div>
    <h2>我的快捷短语</h2>
    <div class="modal-text">最多 12 条，每条最多 16 个字。这里不能发送消息，只用于调整自己的快捷短语库；保存后会在房间和对局轮盘中生效。按下方顺序显示。</div>
    <div class="quick-chat-rows" id="quick-chat-rows">${rows || '<div class="empty-note">还没有快捷短语。点击“添加一条”开始。</div>'}</div>
    <div class="quick-chat-actions">
      <button type="button" class="btn btn-sm" data-act="quick-chat-add" ${draft.length >= 12 ? 'disabled' : ''}>＋ 添加一条</button>
      <button type="button" class="btn btn-sm btn-ghost" data-act="quick-chat-reset">恢复默认</button>
      <span class="muted">${draft.length}/12</span>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn" data-act="quick-chat-cancel">取消</button>
      <button type="button" class="btn btn-gold" data-act="quick-chat-save" ${draft.length ? '' : 'disabled'}>保存快捷短语</button>
    </div>
  </div>`;
}
function openQuickChatSettings(context) {
  S.quickChatDraft = quickChatItems().map(item => ({ key: item.key || '', text: item.text || '', emoji: !!item.emoji }));
  S.quickChatContext = context || (S.game ? 'game' : 'room');
  openModal({ type: 'quickChatSettings' });
}
function backToQuickWheelFromSettings() {
  const context = S.quickChatContext || (S.game ? 'game' : 'room');
  S.quickChatDraft = null;
  S.quickChatContext = null;
  openModal({ type: 'quickWheel', context });
}
function syncQuickChatDraftInputs() {
  if (!Array.isArray(S.quickChatDraft)) return;
  for (const el of document.querySelectorAll('#quick-chat-rows .qc-input')) {
    const idx = Number(el.dataset.qcIdx);
    if (Number.isInteger(idx) && S.quickChatDraft[idx]) S.quickChatDraft[idx].text = el.value;
  }
}
async function saveQuickChatSettings() {
  if (S.busy) return;
  syncQuickChatDraftInputs();
  const draft = Array.isArray(S.quickChatDraft) ? S.quickChatDraft.map(x => ({ ...x })) : [];
  const list = draft.map(item => ({
    key: item.key || undefined,
    text: String(item.text || '').replace(/\s+/g, ' ').trim(),
    emoji: !!item.emoji
  })).filter(item => item.text);
  if (!list.length) { toast('至少保留 1 条快捷短语', 'error'); return; }
  if (list.length > 12) { toast('快捷短语最多保存 12 条', 'error'); return; }
  if (list.some(item => Array.from(item.text).length > 16)) { toast('每条快捷短语最多 16 个字', 'error'); return; }
  const context = S.quickChatContext || (S.game ? 'game' : 'room');
  S.busy = true;
  try {
    const data = await api('/api/profile/quick-chat', { method: 'POST', body: { quickChat: list } });
    S.busy = false;
    applyState(data.state);
    S.quickChatDraft = null;
    S.quickChatContext = null;
    openModal({ type: 'quickWheel', context });
    toast('快捷短语已保存', 'success');
  } catch (e) { toast(e.message || '保存快捷短语失败', 'error'); S.busy = false; }
}
function modalPublicProfileHtml(m) {
  const p = m.profile;
  if (!p) return '';
  const stats = normalizeStats(p.stats);
  const pubGauntlet = normalizeGauntletStats(p.gauntlet || {});
  const pubBestDeck = bestDeckInfo(p);
  const avg = stats.ratingCount ? stats.ratingSum / stats.ratingCount : null;
  const tier = ratingTier(avg);
  const wr = stats.games ? Math.round((stats.wins / stats.games) * 100) : 0;
  const score = Number.isFinite(Number(p.rating)) ? Math.round(Number(p.rating)) : null;
  const recent = Array.isArray(p.history) ? p.history.slice(0, 6) : [];
  const historyHtml = recent.length ? recent.map(h => {
    const hero = heroOf(h.heroId);
    const resultLabel = h.result === 'win' ? '胜利' : h.result === 'loss' ? '失败' : '平局';
    return `<div class="pp-history-row ${h.result || 'draw'}"><span class="pph-result">${resultLabel}</span><span class="pph-hero">${esc(hero.name)}</span><span class="pph-mode">${esc(h.mode === 'lord' ? '主公身份局' : h.mode === '2v2' ? '2v2' : h.mode === 'gauntlet' ? '过五关斩六将' : '1v1')}</span><span class="pph-date">${fmtMatchTime(h.at)}</span>${h.stars != null ? `<span class="pph-stars" title="${Number(h.stars) || 0} 星">${'★'.repeat(Math.max(0, Math.min(3, Number(h.stars) || 0)))}</span>` : ''}<span class="pph-rating">${Number.isFinite(Number(h.rating)) ? Math.round(Number(h.rating)) : '—'}</span></div>`;
  }).join('') : '<div class="empty-note">还没有对局记录。</div>';
  const civSummary = Object.keys(C.civs).map(id => {
    const cs = normalizeStats((p.byCiv && p.byCiv[id]) || {});
    const cwr = cs.games ? Math.round(cs.wins / cs.games * 100) : 0;
    return `<div class="pp-civ"><b>${esc(civOf(id).name)}</b><span>${cs.games} 局 · ${cs.wins} 胜 · ${cwr}%</span></div>`;
  }).join('');
  return `<div class="modal wide public-profile-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="kick">玩家主页 ${p.guest ? '· 游客' : ''}${m.isSelf ? '· 这是你' : ''}</div>
    <div class="pp-head">
      ${accountAvatarHtml(p, 'profile-avatar')}
      <div class="pp-head-info"><h2>${esc(p.username || '')}</h2><div class="pc-sub">${p.online ? '<span class="online-dot"></span>在线' : '离线'}${p.createdAt ? ' · 加入于 ' + new Date(p.createdAt).toLocaleDateString('zh-CN') : ''}</div></div>
      <div class="profile-rating tier-${tier.key}"><div class="pr-score">${score == null ? '—' : score}</div><div class="pr-info"><span>综合评分</span><b>${tier.name}</b><small>${stats.games} 场 · ${stats.wins} 胜</small></div></div>
    </div>
    <div class="profile-stats pp-stats"><div class="stat-box"><b>${stats.games}</b><span>总对局</span></div><div class="stat-box"><b>${stats.wins}</b><span>胜场</span></div><div class="stat-box"><b>${stats.losses}</b><span>负场</span></div><div class="stat-box"><b>${wr}%</b><span>胜率</span></div></div>
    <div class="pp-section">
      <div class="collection-section-title"><h3>拿手卡组与闯关</h3><span>个人数据</span></div>
      ${pubBestDeck ? `<div class="best-deck-card compact"><div class="best-deck-emblem">${esc(civOf(pubBestDeck.civId).emblem)}</div><div class="best-deck-info"><b>${esc(civOf(pubBestDeck.civId).deckName)}</b><span>${pubBestDeck.stats.wins} 胜 / ${pubBestDeck.stats.games} 场 · 胜率 ${pubBestDeck.pct}%</span></div><span class="chip gold">胜场最多</span></div>` : '<div class="empty-note">暂无拿手卡组数据。</div>'}
      <div class="pp-gauntlet-line">过五关斩六将 · 挑战 ${pubGauntlet.runs} 次 · 通关 ${pubGauntlet.clears} 次 · 最高连斩 ${pubGauntlet.bestStreak} · 累计金币 ${pubGauntlet.totalCoins}</div>
    </div>
    <div class="pp-section">
      <div class="collection-section-title"><h3>展柜</h3><span>3 张角色卡 + 1 只随从 · 收藏 ${p.collectionSummary ? p.collectionSummary.ownedCards : 0}/${p.collectionSummary ? p.collectionSummary.totalCards : 0} 卡</span></div>
<div class="showcase-display compact-profile">${showcaseCardsHtml(p.showcase, { emptyLabel: '未选择角色卡', frame: p.cosmetics && p.cosmetics.frame })}${showcaseFollowerHtml(p.showcase, { preview: true, skin: p.cosmetics && p.cosmetics.followerSkin, spireClears: p.spireClears })}</div>
    </div>
    <div class="pp-section"><div class="collection-section-title"><h3>阵营战绩</h3><span>全部对局</span></div><div class="pp-civ-row">${civSummary}</div></div>
    <div class="pp-section"><div class="collection-section-title"><h3>最近对局</h3><span>最近 ${recent.length} 场</span></div><div class="pp-history">${historyHtml}</div></div>
  </div>`;
}
function cosmeticPreviewModalHtml(m) {
  const kind = m.kind === 'followerSkin' ? 'followerSkin' : 'frame';
  const id = String(m.id || '');
  const u = S.user || {};
  const isFrame = kind === 'frame';
  const typeName = isFrame ? '卡牌边框' : '随从展示皮肤';
  const pool = isFrame ? ((C.cosmetics && C.cosmetics.frames) || []) : ((C.cosmetics && C.cosmetics.followerSkins) || []);
  const item = id ? pool.find(x => x.id === id) : null;
  if (id && !item) {
    return `<div class="modal narrow"><button class="modal-close" type="button" data-act="modal-close">✕</button><h2>找不到这套外观</h2><div class="modal-text">它可能已经下架或数据不完整。</div><div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close">关闭</button></div></div>`;
  }
  const name = item ? item.name : (isFrame ? '默认无框' : '默认随从');
  const icon = item ? (item.icon || '') : '▢';
  const unlocked = !id || cosmeticUnlocked(u, kind, id);
  const active = (((isFrame ? (u.cosmetics && u.cosmetics.frame) : (u.cosmetics && u.cosmetics.followerSkin)) || '') === id);
  const source = id ? cosmeticSourceAchievement(kind, id) : null;
  const showCompare = !!id;
  const selectedArt = isFrame
    ? collectibleCardHtml(SKIN_PREVIEW_CARD_KEY, { owned: true, frame: id || null, cls: 'skin-preview-card' })
    : followerFigureHtml(SKIN_PREVIEW_FOLLOWER_ID, { idle: true, showName: false, skin: id || null, cls: 'skin-preview-figure' });
  const defaultArt = isFrame
    ? collectibleCardHtml(SKIN_PREVIEW_CARD_KEY, { owned: true, frame: null, cls: 'skin-preview-card' })
    : followerFigureHtml(SKIN_PREVIEW_FOLLOWER_ID, { idle: true, showName: false, skin: null, cls: 'skin-preview-figure' });
  const compareHtml = showCompare
    ? `<div class="sps-sample"><span class="sps-label">默认</span>${defaultArt}</div>`
    : '';
  const stageHtml = `<div class="skin-preview-stage ${isFrame ? 'frame-stage' : 'follower-stage'}">${compareHtml}<div class="sps-sample"><span class="sps-label">${showCompare ? '预览' : '默认'}</span>${selectedArt}</div></div>
    <div class="skin-preview-caption">效果示意：${isFrame ? '金色角色卡「朱棣」' : '随从「回响歌伶」'}</div>`;
  const statusChip = id
    ? (active ? '<span class="chip jade">使用中</span>' : (unlocked ? '<span class="chip gold">已解锁</span>' : '<span class="chip danger">未解锁</span>'))
    : (active ? '<span class="chip jade">使用中</span><span class="chip">默认外观</span>' : '<span class="chip">默认外观</span>');
  const sourceHtml = source
    ? `<div class="skin-preview-source"><span class="sps-label">${unlocked ? '奖励来源' : '解锁条件'}</span><b>${esc(source.icon || '🏅')} ${esc(source.name)}</b><p>${esc(source.desc || '')}</p></div>`
    : '';
  let actionHtml;
  if (active) actionHtml = '<button type="button" class="btn btn-ghost" disabled>当前使用中</button>';
  else if (unlocked) actionHtml = `<button type="button" class="btn btn-gold" data-act="equip-cosmetic" data-kind="${esc(kind)}" data-id="${esc(id)}">${id ? '装备这套外观' : '使用默认外观'}</button>`;
  else actionHtml = '<button type="button" class="btn btn-ghost" disabled>完成成就后解锁</button>';
  return `<div class="modal wide skin-preview-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="skin-preview-layout">
      <div class="skin-preview-visual">${stageHtml}</div>
      <div class="skin-preview-info">
        <div class="kick">${esc(typeName)}预览</div>
        <h2>${esc(icon)} ${esc(name)}</h2>
        <div class="flex gap8 wrap">${statusChip}${id ? '<span class="chip">纯外观</span>' : ''}</div>
        <p class="skin-preview-desc">${id ? (unlocked ? '只改变展示样式，不会影响卡牌数值、技能或对局结果。' : '可以先预览效果；解锁后即可装备，不会影响任何数值。') : '不使用额外外观，恢复默认显示。'}</p>
        ${sourceHtml}
        <div class="modal-actions" style="justify-content:flex-start">${actionHtml}<button type="button" class="btn btn-ghost" data-act="modal-close">关闭</button></div>
      </div>
    </div>
  </div>`;
}
function modalHomeSettingsHtml() {
  const u = S.user || {};
  const hasLayoutSwitch = isHandheldLayoutDevice();
  return `<div class="modal narrow hv-settings-modal">
    <button class="modal-close" type="button" data-act="modal-close">✕</button>
    <div class="card-kicker">SANGUOVERSE · SETTINGS</div>
    <h2>设置</h2>
    <div class="hv-settings-row"><div><b>音效</b><small>${S.sound ? '音效已开启，点击按钮可关闭。' : '音效已关闭，点击按钮可开启。'}</small></div><button type="button" class="btn btn-sm ${S.sound ? 'btn-gold' : ''}" data-act="toggle-sound">${S.sound ? '🔊 已开启' : '🔇 已关闭'}</button></div>
    <div class="hv-settings-row"><div><b>五族轮盘</b><small>每次进入首页时随机布置六个阵营区域；重新洗牌会立即换一批位置。</small></div><button type="button" class="btn btn-sm" data-act="home-reshuffle">重新洗牌</button></div>
    <div class="hv-settings-row"><div><b>账号</b><small>${esc(u.username || '时空旅者')} · ${u.guest ? '游客' : '已注册'} · 🪙 ${Number(u.coins) || 0}</small></div><button type="button" class="btn btn-sm" data-act="nav" data-view="profile">个人中心</button></div>
    <div class="hv-settings-row"><div><b>规则与帮助</b><small>查看玩法规则、操作说明与新手教程。</small></div><div class="flex gap8 wrap"><button type="button" class="btn btn-sm" data-act="nav" data-view="rules">玩法规则</button><button type="button" class="btn btn-sm" data-act="open-tutorial">新手教程</button></div></div>
    ${hasLayoutSwitch ? '<div class="hv-settings-row"><div><b>显示布局</b><small>在手机版与电脑 / 平板布局之间切换。</small></div><button type="button" class="btn btn-sm" data-act="layout-toggle">切换布局</button></div>' : ''}
    <div class="modal-actions"><button type="button" class="btn btn-gold" data-act="modal-close">完成</button></div>
  </div>`;
}
function uiModalHtml(m) {
  switch (m.type) {
    case 'card': return modalCardHtml(m.cardId);
    case 'hero': return modalHeroHtml(m.heroId);
    case 'battleGallery': return modalBattleGalleryHtml();
    case 'gameDeck': return modalGameDeckHtml();
    case 'tutorial': return modalTutorialHtml();
    case 'confirm': return modalConfirmHtml(m);
    case 'info': return modalInfoHtml(m);
    case 'battleInfo': return modalBattleInfoHtml();
    case 'log': return modalLogHtml(m);
    case 'discard': return modalDiscardHtml();
    case 'lan-invite': return modalLanInviteHtml(m);
    case 'shopResult': return modalShopResultHtml(m);
    case 'followerPicker': return modalFollowerPickerHtml(m);
    case 'followerDetail': return modalFollowerDetailHtml(m);
    case 'quickWheel': return modalQuickWheelHtml(m);
    case 'quickChatSettings': return modalQuickChatSettingsHtml(m);
    case 'publicProfile': return modalPublicProfileHtml(m);
    case 'cosmeticPreview': return cosmeticPreviewModalHtml(m);
    case 'homeSettings': return modalHomeSettingsHtml();
    case 'spireClears': return modalSpireClearsHtml();
    default: return '';
  }
}
// ------------------------------------------------------------------ view router
function viewHtml(view) {
  switch (view) {
    case 'auth': return viewAuth();
    case 'rl': return rlView();
    case 'ht': return window.HTWorldApp ? window.HTWorldApp.view() : HTView();
    case 'home': return viewHome();
  case 'setup': return viewSetup();
  case 'lobby': return viewLobby();
  case 'friends': return viewFriends();
  case 'spectate': return viewSpectate();
  case 'room': return viewRoom();
    case 'game': return viewGame();
    case 'shop': return viewShop();
    case 'decks': return viewDecks();
    case 'achievements': return viewAchievements();
  case 'gallery': return viewGallery();
    case 'rules': return viewRules();
    case 'about': return viewAbout();
    case 'admin': return viewAdmin();
    case 'profile': return viewProfile();
    case 'loading': return viewLoading();
    default: return viewHome();
  }
}
function viewLoading() {
  return `<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:16px;background:radial-gradient(ellipse at 50% 40%,#14213e,#050912 70%);color:#e7c07a"><div class="brand-seal" style="width:62px;height:62px;font-size:32px;border-radius:16px"><img src="/assets/ui/brand-emblem.png" alt=""></div><div style="font-family:var(--font-title);font-size:24px;letter-spacing:4px">时空裂隙开启中…</div><div style="color:#8f9ab1;font-size:12px">正在读取卡牌与文明档案</div></div>`;
}

// ------------------------------------------------------------------ home
function hvRgba(hex, a) {
  const h = String(hex || '#e7c07a').replace('#', '');
  const n = h.length === 3 ? h.split('').map(x => x + x).join('') : h.padEnd(6, '0').slice(0, 6);
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  return `rgba(${Number.isFinite(r) ? r : 231},${Number.isFinite(g) ? g : 192},${Number.isFinite(b) ? b : 122},${a})`;
}
function hvWheelState() {
  // The homepage presents the first five realms only; the sixth realm remains untouched in game data.
  const homeOrder = ['cn', 'eg', 'ind', 'tide', 'chrono'];
  const order = homeOrder.filter(id => C.civs && C.civs[id]);
  const owner = (S.user && S.user.id) || 'anon';
  const orderKey = order.join(',');
  if (!S.homeWheel || S.homeWheel.owner !== owner || S.homeWheel.orderKey !== orderKey) {
    S.homeWheel = { owner, orderKey, order };
    S.homeSelectedCiv = null;
    S.homeDialAngle = '0deg';
    S.homeStage = 'root';
  }
  return S.homeWheel;
}
function hvSwapClan(civ) {
  const wheel = hvWheelState();
  if (!civ || !wheel.order.includes(civ) || S.homeSelectedCiv === civ) return;
  const wheelEl = document.querySelector('.hv-wheel');
  if (wheelEl) S.homeDialAngle = getComputedStyle(wheelEl).getPropertyValue('--hv-dial-turn').trim() || '0deg';
  S.homeSelectedCiv = civ;
  render();
}function hvCivMeta(id) {
  const c = (C.civs && C.civs[id]) || {};
  const extra = {
    cn: ['机关术', '八卦阵', '护甲'],
    eg: ['祭祀值', '木乃伊', '审判'],
    ind: ['蒸汽', '机械造物', '红黑判定'],
    tide: ['潮汐', '汐痕', '深海虚影'],
    chrono: ['刻痕', '封时 / 流时', '时墟'],
    ember: ['余烬', '焚烧', '烬墟']
  }[id] || [];
  return { id, name: c.name || id, short: c.short || c.name || id, emblem: c.emblem || '✦', color: c.color || '#e7c07a', dark: c.dark || '#1c1b2d', tagline: c.tagline || '', extra };
}
function hvCivVars(id) {
  const m = hvCivMeta(id);
  return `--hv-accent:${m.color};--hv-glow:${hvRgba(m.color, .42)};--hv-glow-soft:${hvRgba(m.color, .16)};--hv-deep:${m.dark};`;
}
function hvBuildingSvg(civ) {
  const a = 'var(--hv-accent)', a2 = 'var(--hv-accent2, #f7e0b0)', main = 'var(--hv-main, #62415f)', deep = 'var(--hv-deep, #1b142a)';
  if (civ === 'cn') return `<svg class="hv-building-art hv-bld-cn" viewBox="0 0 320 190" aria-hidden="true">
    <circle cx="252" cy="42" r="22" fill="${a}" opacity=".85" class="hv-cn-sun"/><circle cx="252" cy="42" r="31" fill="none" stroke="${a}" stroke-width="1.5" stroke-dasharray="2 7" opacity=".55"/>
    <path d="M0 158 Q42 112 82 146 T156 131 T238 141 T320 126 V190 H0Z" fill="#101724" opacity=".9"/>
    <g class="hv-cn-cloud" fill="#dce7ee" opacity=".23"><ellipse cx="63" cy="51" rx="34" ry="7"/><ellipse cx="85" cy="43" rx="22" ry="6"/><ellipse cx="210" cy="66" rx="30" ry="6"/></g>
    <path d="M11 175 Q160 157 309 175 L314 190 H6Z" fill="${deep}"/>
    <g stroke="${a}" stroke-width="2.2" stroke-linejoin="round">
      <path d="M46 169 L62 155 L78 169Z" fill="${main}"/><path d="M249 170 L266 153 L283 170Z" fill="${main}"/>
      <rect x="92" y="145" width="136" height="27" rx="1.5" fill="${main}"/>
      <rect x="108" y="119" width="104" height="27" fill="${deep}"/>
      <rect x="123" y="94" width="74" height="26" fill="${main}"/>
      <path d="M110 122 Q160 110 210 122 L202 101 Q160 93 118 101Z" fill="${a}"/>
      <path d="M126 98 Q160 87 194 98 L187 79 Q160 71 133 79Z" fill="${a}"/>
      <path d="M139 77 Q160 67 181 77 L174 58 Q160 51 146 58Z" fill="${a}"/>
      <path d="M65 150 Q160 163 255 150 L246 162 Q160 177 74 162Z" fill="${main}"/>
      <rect x="72" y="128" width="10" height="37" fill="${deep}"/><rect x="238" y="128" width="10" height="37" fill="${deep}"/>
      <path d="M147 172 V154 Q160 140 173 154 V172Z" fill="${deep}"/>
      <path d="M131 130 h13 v14 h-13z M176 130 h13 v14 h-13z" fill="#ffd780" stroke="none" opacity=".82"/>
      <path d="M124 147 h-12 v-17 l12 5z M196 147 h12 v-17 l-12 5z" fill="${a}"/>
    </g>
    <g fill="${a}" opacity=".9"><circle class="hv-cn-lantern" cx="112" cy="151" r="3"/><circle class="hv-cn-lantern" cx="208" cy="151" r="3"/><circle cx="160" cy="44" r="2.5"/></g>
    <g opacity=".5" stroke="${a}" fill="none"><path d="M52 100 h22 M246 105 h22"/></g>
    <g transform="translate(60 125)" fill="none" stroke="${a}" stroke-width="2.3"><g class="hv-cn-mechanism"><circle r="9" stroke-dasharray="3 2.7"/><circle r="2.4"/><path d="M0 -12 V12 M-12 0 H12"/></g></g>
  </svg>`;
  if (civ === 'eg') return `<svg class="hv-building-art hv-bld-eg" viewBox="0 0 320 190" aria-hidden="true">
    <circle cx="252" cy="43" r="25" fill="${a2}" opacity=".86" class="hv-eg-sun"/><circle cx="252" cy="43" r="35" fill="none" stroke="${a}" stroke-width="1.5" stroke-dasharray="2 8" class="hv-eg-rays"/>
    <path d="M0 163 Q60 141 120 156 T220 151 T320 157 V190 H0Z" fill="${deep}"/>
    <path d="M14 162 L70 90 L126 162Z" fill="${main}" stroke="${a}" stroke-width="1.8" opacity=".82"/>
    <path d="M195 165 L252 76 L309 165Z" fill="${main}" stroke="${a}" stroke-width="1.8" opacity=".9"/>
    <g stroke="${a}" stroke-width="2.1" stroke-linejoin="round">
      <path d="M97 161 L108 88 H132 L141 161Z" fill="${main}"/><path d="M179 161 L188 88 H212 L223 161Z" fill="${main}"/>
      <rect x="101" y="75" width="118" height="15" rx="1.5" fill="${a}"/>
      <rect x="110" y="91" width="100" height="7" fill="${deep}"/>
      <rect x="136" y="105" width="48" height="56" fill="${deep}"/>
      <path d="M160 151 V126 Q137 126 137 111 Q160 110 160 96 Q160 110 183 111 Q183 126 160 126Z" fill="${a}" opacity=".88"/>
      <path d="M130 102 V160 M190 102 V160" stroke="${a2}" stroke-width="3"/>
      <path d="M45 165 L52 104 L59 165Z" fill="${a}" opacity=".86"/><path d="M258 164 L264 111 L270 164Z" fill="${a}" opacity=".86"/>
      <path d="M52 116 h7 M264 121 h6" stroke="${deep}" stroke-width="2"/>
    </g>
    <g fill="${a2}" opacity=".8"><circle class="hv-eg-dust" cx="65" cy="100" r="2"/><circle class="hv-eg-dust" cx="91" cy="70" r="1.4"/><circle class="hv-eg-dust" cx="226" cy="82" r="1.6"/><circle class="hv-eg-dust" cx="278" cy="112" r="1.5"/></g>
    <g aria-hidden="true"><path class="hv-eg-flame" d="M64 161 Q56 149 64 136 Q64 146 72 148 Q80 140 77 132 Q89 147 80 161Z" fill="#ffc16b" opacity=".9"/><path class="hv-eg-flame hv-f2" d="M247 161 Q239 150 246 137 Q247 146 254 148 Q262 140 259 131 Q271 146 261 161Z" fill="#ffc16b" opacity=".9"/></g>
  </svg>`;
  if (civ === 'ind') return `<svg class="hv-building-art hv-bld-ind" viewBox="0 0 320 190" aria-hidden="true">
    <rect x="47" y="97" width="225" height="70" fill="#1d1a22"/>
    <g fill="#342b33" stroke="${a}" stroke-width="1.8">
      <rect x="206" y="55" width="24" height="91"/><rect x="242" y="78" width="17" height="68"/>
      <path d="M60 121 V94 L94 109 V121 L128 94 V109 L162 121 V102 L197 117 V121Z" fill="${main}"/>
      <rect x="57" y="121" width="150" height="42" rx="2" fill="${main}"/>
    </g>
    <g class="hv-ind-smoke" fill="#b9c3c5"><circle class="hv-sm1" cx="218" cy="48" r="8" opacity=".45"/><circle class="hv-sm2" cx="229" cy="37" r="10" opacity=".3"/><circle class="hv-sm3" cx="214" cy="28" r="7" opacity=".22"/><circle class="hv-sm4" cx="251" cy="70" r="6" opacity=".28"/><circle class="hv-sm5" cx="257" cy="59" r="8" opacity=".18"/></g>
    <g class="hv-ind-gear hv-gear-big" fill="none" stroke="${a}" stroke-width="6" stroke-dasharray="6 5"><circle cx="244" cy="119" r="20"/><circle cx="244" cy="119" r="8" fill="${deep}" stroke-width="3"/></g>
    <g class="hv-ind-gear hv-gear-small" fill="none" stroke="${a2}" stroke-width="4" stroke-dasharray="4 5"><circle cx="273" cy="139" r="12"/></g>
    <g fill="#ffd27c" opacity=".9"><rect x="76" y="135" width="14" height="13"/><rect x="105" y="135" width="14" height="13"/><rect x="134" y="135" width="14" height="13"/><rect x="163" y="135" width="14" height="13"/></g>
    <g stroke="${a}" fill="none"><path d="M69 123 H197" opacity=".6"/><path class="hv-ind-belt" d="M73 162 H206" stroke="${a2}" stroke-width="3" stroke-dasharray="5 7"/></g>
    <rect x="63" y="158" width="153" height="7" rx="3" fill="#2c1b17" stroke="${a}" stroke-width="1.5"/>
    <g class="hv-ind-piston" stroke="${a2}" stroke-width="2.5" fill="none"><path d="M94 126 v14 h14 v-14 M126 126 v14 h14 v-14"/></g>
  </svg>`;
  if (civ === 'tide') return `<svg class="hv-building-art hv-bld-tide" viewBox="0 0 320 190" aria-hidden="true">
    <circle cx="247" cy="42" r="24" fill="${a2}" opacity=".75" class="hv-tide-moon"/><circle cx="257" cy="34" r="25" fill="${deep}" opacity=".7"/>
    <path d="M0 154 Q40 137 82 150 T166 147 T253 152 T320 144 V190 H0Z" fill="#0a2c3b"/>
    <g stroke="${a}" stroke-width="2.2" stroke-linejoin="round">
      <path d="M97 163 Q82 111 160 76 Q238 111 223 163Z" fill="${main}"/>
      <path d="M118 163 Q106 124 160 97 Q214 124 202 163Z" fill="${deep}" opacity=".72"/>
      <path d="M145 163 V139 Q160 119 175 139 V163Z" fill="#f5dca3" opacity=".85"/>
      <rect x="151" y="49" width="18" height="24" rx="2" fill="${a}" opacity=".86"/>
      <path d="M160 30 L171 53 H149Z" fill="${a2}"/>
      <path d="M72 163 Q64 130 82 113 Q92 137 87 163Z M248 163 Q240 130 257 110 Q268 136 262 163Z" fill="${a}" opacity=".66"/>
      <path d="M62 127 q-11 -17 0 -29 q13 12 0 29Z M267 128 q-10 -15 0 -27 q10 13 0 27Z" fill="none"/>
    </g>
    <g fill="none" stroke="${a}" stroke-width="2" opacity=".55"><path class="hv-tide-wave hv-w1" d="M16 169 q16 -9 32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0"/><path class="hv-tide-wave hv-w2" d="M0 179 q16 -8 32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0 t32 0"/></g>
    <g fill="${a2}" opacity=".75"><circle class="hv-tide-bubble hv-bb1" cx="108" cy="122" r="2.5"/><circle class="hv-tide-bubble hv-bb2" cx="222" cy="119" r="1.8"/><circle class="hv-tide-bubble hv-bb3" cx="192" cy="94" r="2"/><circle class="hv-tide-bubble hv-bb4" cx="129" cy="95" r="1.4"/></g>
    <g fill="${a}" opacity=".65"><circle cx="159" cy="56" r="2.2"/><circle cx="139" cy="67" r="1.3"/><circle cx="182" cy="69" r="1.6"/></g>
  </svg>`;
  if (civ === 'ember') return `<svg class="hv-building-art hv-bld-ember" viewBox="0 0 320 190" aria-hidden="true">
    <path d="M0 172 Q55 150 108 167 T215 158 T320 169 V190 H0Z" fill="${deep}"/>
    <circle cx="160" cy="82" r="71" fill="${a}" opacity=".12"/>
    <g stroke="${a}" stroke-width="2.2" stroke-linejoin="round">
      <path d="M76 171 L90 96 H230 L244 171Z" fill="${main}"/>
      <path d="M106 170 V124 Q160 91 214 124 V170Z" fill="${deep}"/>
      <rect x="91" y="86" width="138" height="16" fill="${a}" opacity=".82"/>
      <path d="M146 171 V135 Q160 117 174 135 V171Z" fill="${a2}" opacity=".86"/>
      <path d="M58 171 L67 127 L76 171Z M244 171 L254 122 L265 171Z" fill="${main}"/>
    </g>
    <g class="hv-ember-flame" fill="${a2}">
      <path d="M160 22 Q146 48 158 61 Q153 43 166 30 Q173 49 182 44 Q178 62 168 67 Q183 74 177 91 Q161 105 146 90 Q139 75 154 64 Q142 52 160 22Z"/>
      <circle cx="123" cy="70" r="3" opacity=".72"/><circle cx="203" cy="62" r="2.4" opacity=".65"/><circle cx="220" cy="101" r="2" opacity=".5"/>
    </g>
    <g fill="${a}" opacity=".66"><circle cx="85" cy="112" r="2"/><circle cx="238" cy="127" r="1.6"/><circle cx="105" cy="58" r="1.5"/><circle cx="226" cy="43" r="1.4"/></g>
  </svg>`;
  return `<svg class="hv-building-art hv-bld-chrono" viewBox="0 0 420 300" aria-hidden="true">
    <defs>
      <linearGradient id="hvChronoStone" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a2}"/><stop offset=".28" stop-color="${main}"/><stop offset="1" stop-color="${deep}"/></linearGradient>
      <radialGradient id="hvChronoGlass"><stop stop-color="#d9c6ff" stop-opacity=".26"/><stop offset=".72" stop-color="#9c8bd8" stop-opacity=".08"/><stop offset="1" stop-color="#111426" stop-opacity=".82"/></radialGradient>
      <filter id="hvChronoGlow"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <ellipse cx="210" cy="272" rx="166" ry="15" fill="#03050a" opacity=".8"/>
    <path d="M42 258 L70 235 H350 L378 258 L365 277 H55Z" fill="${deep}" stroke="${a}" stroke-width="3"/>
    <path d="M61 244 H359 L346 258 H74Z" fill="url(#hvChronoStone)" stroke="${a2}" stroke-width="1.5"/>
    <path d="M82 232 L101 218 H319 L338 232 L327 245 H93Z" fill="${main}" stroke="${a}" stroke-width="2.5"/>
    <path d="M102 218 V194 H318 V218" fill="${deep}" stroke="${a}" stroke-width="2"/>
    <path d="M119 218 V174 H145 V218 M275 218 V174 H301 V218" fill="url(#hvChronoStone)" stroke="${a}" stroke-width="2"/>
    <path d="M126 183 V212 M138 183 V212 M282 183 V212 M294 183 V212" stroke="${a2}" stroke-width="2" opacity=".75"/>
    <path d="M145 218 V160 H275 V218" fill="${deep}" stroke="${a}" stroke-width="3"/>
    <path d="M155 216 V176 Q210 142 265 176 V216" fill="#111629" stroke="${a2}" stroke-width="2"/>
    <path d="M165 216 V184 Q210 157 255 184 V216" fill="url(#hvChronoGlass)" stroke="${a}" stroke-width="1.5"/>
    <g class="hv-chrono-gear" transform="translate(210 201)" fill="none" stroke="${a2}" stroke-width="3">
      <circle r="17" stroke-dasharray="5 3"/><circle r="7"/><path d="M0 -23 V-16 M0 16 V23 M-23 0 H-16 M16 0 H23 M-16 -16 L-11 -11 M16 16 L11 11 M16 -16 L11 -11 M-16 16 L-11 11"/>
    </g>
    <path d="M148 164 L210 117 L272 164" fill="url(#hvChronoStone)" stroke="${a}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M166 151 L210 126 L254 151" fill="none" stroke="${a2}" stroke-width="2" opacity=".75"/>
    <path d="M178 147 L210 93 L242 147Z" fill="${deep}" stroke="${a}" stroke-width="2.5"/>
    <path d="M192 133 L210 103 L228 133Z" fill="${main}" stroke="${a2}" stroke-width="1.5"/>
    <path d="M199 111 L210 84 L221 111Z" fill="${a2}" stroke="${a}" stroke-width="1.5"/>
    <path d="M204 84 L210 65 L216 84Z" fill="${a}" />
    <g class="hv-chrono-orbit" fill="none" stroke="${a}" opacity=".72">
      <circle cx="210" cy="86" r="75" stroke-dasharray="3 8"/>
      <circle cx="210" cy="86" r="88" stroke-dasharray="1 10" stroke-width="2"/>
    </g>
    <g transform="translate(210 86)" filter="url(#hvChronoGlow)">
      <circle r="66" fill="#0a1020" stroke="${a2}" stroke-width="5"/>
      <circle r="58" fill="url(#hvChronoGlass)" stroke="${a}" stroke-width="2"/>
      <circle r="49" fill="none" stroke="${a2}" stroke-width="2" stroke-dasharray="2 4"/>
      <circle r="42" fill="none" stroke="${a}" stroke-width="1" opacity=".5"/>
      <g stroke="${a2}" stroke-width="2.5" stroke-linecap="round"><path d="M0 -54 V-47 M0 47 V54 M-54 0 H-47 M47 0 H54 M-38 -38 L-33 -33 M38 38 L33 33 M38 -38 L33 -33 M-38 38 L-33 33"/></g>
      <g fill="${a2}" font-size="8" text-anchor="middle" font-family="serif"><text x="0" y="-31">Ⅻ</text><text x="31" y="3">Ⅲ</text><text x="0" y="38">Ⅵ</text><text x="-31" y="3">Ⅸ</text></g>
      <path class="hv-chrono-hand" d="M0 0 V-31 M0 0 L25 15" fill="none" stroke="#f4d79a" stroke-width="4" stroke-linecap="round"/>
      <circle r="6" fill="${a2}" stroke="${a}" stroke-width="2"/>
    </g>
    <g class="hv-chrono-pendulum" transform="translate(210 161)"><path d="M0 0 V57" stroke="${a2}" stroke-width="3"/><circle cy="61" r="11" fill="url(#hvChronoStone)" stroke="${a2}" stroke-width="3"/><path d="M-5 61 H5 M0 56 V66" stroke="${a}" stroke-width="1.5"/></g>
    <g fill="${a2}" opacity=".9"><circle cx="91" cy="170" r="3"/><circle cx="329" cy="170" r="3"/><path d="M83 154 l7 -12 l7 12Z M323 154 l7 -12 l7 12Z"/></g>
    <path d="M91 178 H112 M308 178 H329 M108 230 H312" stroke="${a2}" stroke-width="1.5" opacity=".6"/>
  </svg>`;
}
function hvFactionHtml(id, i, selected) {
  const m = hvCivMeta(id);
  const heroes = (C.heroesList || []).filter(h => h.civ === id).slice(0, 3);
  const runeSets = { cn: ['☯', '⚙', '✦'], eg: ['☥', '☀', '⚖'], ind: ['⚙', '♨', '⚒'], tide: ['◈', '≋', '☽'], chrono: ['⧗', '✦', '⏳'], ember: ['🔥', '✹', '✦'] };
  return `<button type="button" class="hv-faction hv-civ-${id}${selected ? ' is-selected' : ''}" style="--i:${i};${hvCivVars(id)}" data-act="home-clan-pick" data-civ="${id}" aria-pressed="${selected ? 'true' : 'false'}" aria-label="选择${esc(m.name)}文明">
    <span class="hv-medallion" aria-hidden="true"><span class="hv-medal-halo"></span><span class="hv-medal-emblem">${esc(m.emblem)}</span><b class="hv-medal-name">${esc(m.short || m.name)}</b><span class="hv-medal-spark"></span></span>
    <span class="hv-faction-inner">
      <span class="hv-zone-map" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="hv-zone-art" aria-hidden="true">${hvBuildingSvg(id)}</span>
      <span class="hv-zone-copy"><span class="hv-zone-emblem">${esc(m.emblem)}</span><span><b>${esc(m.name)}</b><small>${esc(m.tagline)}</small></span></span>
      <span class="hv-zone-cast">${heroes.map(h => `<img src="${esc(h.avatar)}" alt="${esc(h.name)}" title="${esc(h.name)}">`).join('')}</span>
      <span class="hv-faction-symbols" aria-hidden="true">${(runeSets[id] || []).map(s => `<i>${s}</i>`).join('')}</span>
      <span class="hv-zone-hint">点击选择</span>
      <span class="hv-faction-picked">✓ 已选</span>
      <span class="hv-faction-flash" aria-hidden="true"></span>
    </span>
  </button>`;
}
function hvRuneRingHtml() {
  const glyphs = ['✦', '☥', '✧', '☯', '◆', '⚙', '✶', '◈', '⧗', '✧', '☥', '✦', '🔥'];
  return `<div class="hv-rune-ring" aria-hidden="true">${Array.from({ length: 44 }, (_, i) => `<i style="--r:${i * (360 / 44)}deg">${glyphs[i % glyphs.length]}</i>`).join('')}</div>`;
}
function hvCoreHtml(selected) {
  if (!selected) return '<div class="hv-dial-core" aria-hidden="true"><span class="hv-core-sigil">✦</span><b>SANGUOVERSE</b><small>点击地标 · 选择文明</small></div>';
  const m = hvCivMeta(selected);
  return `<div class="hv-dial-core hv-civ-${selected}" style="${hvCivVars(selected)}" aria-hidden="true"><span class="hv-core-sigil">${esc(m.emblem)}</span><b>${esc(m.name)}</b><small>已锁定 · 开始你的征途</small></div>`;
}function hvSymbolsFor(id) {
  return ({ cn: ['☯', '⚙', '✦'], eg: ['☥', '☀', '⚖'], ind: ['⚙', '♨', '⚒'], tide: ['◈', '≋', '☽'], chrono: ['⧗', '✦', '⏳'], ember: ['🔥', '✹', '✦'] }[id] || []);
}
function hvShowcaseLayer(id, current) {
  const m = hvCivMeta(id);
  const heroes = (C.heroesList || []).filter(h => h.civ === id).slice(0, 3);
  const symbols = hvSymbolsFor(id);
  return `<div class="hv-showcase-layer hv-civ-${id} is-current" style="${hvCivVars(id)}" aria-label="${esc(m.name)}主城">
    <div class="hv-show-scene" aria-hidden="true">
      <span class="hv-show-sky"></span><span class="hv-show-horizon"></span>
      <span class="hv-show-ruins"></span><span class="hv-show-ground"></span>
      <span class="hv-show-building">${hvBuildingSvg(id)}</span>
      <span class="hv-show-atmosphere"></span>
      <span class="hv-show-particles"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
    </div>
    <span class="hv-show-vignette" aria-hidden="true"></span>
    <span class="hv-show-rimlight" aria-hidden="true"></span>
    <span class="hv-show-runes" aria-hidden="true">${symbols.map(s => `<i>${s}</i>`).join('')}</span>
  </div>`;
}
function hvWorldHtml(wheel, current) {
  return `<div class="hv-diorama-world" aria-hidden="true">${wheel.order.map(id => `<i class="hv-world-layer hv-civ-${id}${current === id ? ' is-current' : ''}" style="background-image:url('/assets/home-diorama/${id}.jpg')"></i>`).join('')}</div>`;
}
function hvMenuHtml(isMap) {
  const rows = [
    ['home-start', '▶', '开始', 'start'],
    ['nav', '🂠', '卡牌', 'gallery'],
    ['nav', '🪙', '商店', 'shop'],
    ['nav', '♧', '好友', 'friends'],
    ['nav', 'ⓘ', '关于', 'about'],
    ['home-settings', '⚙', '设置', 'settings']
  ];
  return `<nav class="hv-left" aria-label="主菜单">${rows.map(([act, ico, label, key]) => {
    const attr = act === 'nav' ? ` data-act="nav" data-view="${key}"` : ` data-act="${act}"`;
    return `<button type="button" class="hv-tab ${key === 'start' ? 'hv-tab-start' : ''} ${key === 'start' && isMap ? 'active' : ''}"${attr}><span class="hv-tab-ico">${ico}</span><b>${label}</b><span class="hv-tab-arrow">›</span></button>`;
  }).join('')}</nav>`;
}
function hvLogoHtml() {
  return `<div class="hv-logo"><span class="hv-logo-rune" aria-hidden="true">✦</span><h1><span>Sanguo</span><em>verse</em></h1><small>跨时空三国杀 <i>◆</i> 六界纪元</small></div>`;
}
function hvAccountHtml(u) {
  return `<div class="hv-account"><button type="button" class="hv-account-user" data-act="nav" data-view="profile" title="个人中心"><span class="hv-account-dot"></span>${esc(u.username || '时空旅者')}${u.guest ? ' · 游客' : ''}</button><button type="button" class="hv-account-coin" data-act="nav" data-view="shop" title="收藏商店">🪙 <b>${Number(u.coins) || 0}</b></button></div>`;
}
function hvWheelHtml(wheel) {
  const selected = S.homeSelectedCiv && wheel.order.includes(S.homeSelectedCiv) ? S.homeSelectedCiv : null;
  const current = selected || wheel.order[0];
  const currentIndex = Math.max(0, wheel.order.indexOf(current));
  const orbiting = Array.from({ length: wheel.order.length - 1 }, (_, i) => wheel.order[(currentIndex + i + 1) % wheel.order.length]);
  return `<section class="hv-stage-wrap" aria-label="五大阵营主城">
    <div class="hv-wheel hv-architecture-wheel ${selected ? 'has-selection' : ''}" style="--hv-dial-turn:0deg;--hv-step:90deg">
      ${hvRuneRingHtml()}
      ${hvWorldHtml(wheel, current)}
      <div class="hv-showcase">${hvShowcaseLayer(current, true)}</div>
      ${orbiting.map((id, i) => hvFactionHtml(id, i, false)).join('')}
      <div class="hv-wheel-orbit" aria-hidden="true"><span></span></div>
    </div>
    <div class="hv-wheel-hint">${selected ? `✦ 当前主城：${esc(hvCivMeta(selected).name)} · 点击其他阵营建筑切换` : '五大阵营 · 悬停建筑查看 · 点击建筑切换中央主城'}</div>
  </section>`;
}
function hvMapHtml(firstGuide = !(S.user && S.user.tutorialDone)) {
  return `<main class="hv-map-stage ${firstGuide ? 'is-first-guide' : ''}">
    ${firstGuide ? '<div class="hv-guide-callout" role="note"><span class="hv-guide-arrow" aria-hidden="true">↗</span><span><b>第一次来到五族征途</b><small>其他选项暂未解锁 · 请先点右上角「新手教程」</small></span></div>' : ''}
    <div class="hv-map-topline"><button type="button" class="hv-map-back" data-act="home-map-back">← 返回五族轮盘</button><span>战略卷轴 · 选择出征方式</span><button type="button" class="hv-map-back hv-map-tutorial" data-act="open-tutorial">✦ 新手教程</button></div>
    <div class="hv-scroll">
      <div class="hv-rod hv-rod-top"><i></i><i></i></div>
      <div class="hv-parchment">
        <svg class="hv-map-svg" viewBox="0 0 1000 560" preserveAspectRatio="none" aria-hidden="true">
          <defs><pattern id="hvMapGrid" width="42" height="42" patternUnits="userSpaceOnUse"><path d="M42 0H0V42" fill="none" stroke="rgba(82,52,25,.17)" stroke-width="1"/></pattern></defs>
          <rect width="1000" height="560" fill="url(#hvMapGrid)"/>
          <g fill="none" stroke="rgba(75,48,25,.32)" stroke-width="2"><path d="M0 448 Q155 384 221 427 T445 431 T699 399 T1000 443"/><path d="M0 477 Q182 419 312 464 T620 457 T1000 470"/><path d="M78 0 Q138 97 83 170 T125 311 T54 402 T60 560"/><path d="M918 0 Q856 82 910 164 T870 282 T938 388 T884 560"/><path d="M173 142 Q202 115 225 141 T280 139 T322 160"/><path d="M650 315 Q699 276 745 302 T828 299 T900 329"/></g>
          <g fill="rgba(53,34,18,.38)"><path d="M35 84 l37 -40 l45 40Z"/><path d="M70 100 l42 -47 l49 47Z"/><path d="M805 390 l45 -55 l52 55Z"/><path d="M852 403 l36 -42 l45 42Z"/></g>
          <g fill="none" stroke="rgba(37,24,17,.45)" stroke-width="2" stroke-dasharray="5 9"><path d="M120 372 C250 307 289 246 419 246 S541 290 619 222 S771 152 908 186"/><path d="M155 381 C246 416 343 398 425 359"/></g>
          <g fill="rgba(79,44,19,.34)"><circle cx="419" cy="246" r="5"/><circle cx="619" cy="222" r="5"/><circle cx="908" cy="186" r="5"/><circle cx="120" cy="372" r="5"/><circle cx="425" cy="359" r="5"/></g>
          <g fill="rgba(255,235,174,.28)"><path d="M415 230 l4 -11 l4 11 l11 4 l-11 4 l-4 11 l-4 -11 l-11 -4Z"/><path d="M903 170 l4 -11 l4 11 l11 4 l-11 4 l-4 11 l-4 -11 l-11 -4Z"/></g>
        </svg>
        <div class="hv-map-verse" aria-hidden="true">Sanguo<em>verse</em></div>
        <div class="hv-map-heading"><div class="hv-map-seal">战</div><div><h2>五族征途</h2><p>THE CHRONO CAMPAIGN · 选择你的下一场对决</p></div><span class="hv-map-compass">✦</span></div>
        <div class="hv-map-modes">
          <button type="button" class="hv-mode hv-mode-pvp" data-act="nav" data-view="lobby"><span class="hv-mode-orb" aria-hidden="true"></span><span class="hv-mode-copy"><small>真人联机 · 创建 / 加入房间</small><b>竞技大厅</b><em>JOIN THE REALM</em></span><span class="hv-mode-mark">PvP</span></button>
          <button type="button" class="hv-mode hv-mode-solo" data-act="nav" data-view="setup"><span class="hv-mode-orb" aria-hidden="true">♜</span><span class="hv-mode-copy"><small>单人演武 · 1v1 / 2v2 / 身份局</small><b>单人征战</b><em>CHOOSE YOUR HERO</em></span><span class="hv-mode-mark">Solo</span></button>
          <button type="button" class="hv-mode hv-mode-tower" data-act="open-gauntlet-setup"><span class="hv-mode-orb" aria-hidden="true">⌂</span><span class="hv-mode-copy"><small>过五关斩六将 · 逐层征战</small><b>征战魔塔</b><em>CLIMB THE TOWER</em></span><span class="hv-mode-mark">Tower</span></button>
          <button type="button" class="hv-mode hv-mode-rl" data-act="rl" data-rl="enter"><span class="hv-mode-orb" aria-hidden="true">⧗</span><span class="hv-mode-copy"><small>Roguelike · 七层随机地图 · 15 英雄 · 3 能量卡牌战斗</small><span class="hv-mode-title-row"><b>时隙尖塔</b>${spireStarsHtml(S.user && S.user.spireClears, { variant: 'home' })}</span><em>ENTER THE SPIRE</em></span><span class="hv-mode-mark">Rogue</span></button><button type="button" class="hv-mode hv-mode-ht" data-act="ht" data-ht="enter"><span class="hv-mode-orb" aria-hidden="true">♜</span><span class="hv-mode-copy"><small>回合战略 · 五族十五英雄 · 六角行棋与军团战</small><b>宏图远征</b><em>THE GRAND CAMPAIGN</em></span><span class="hv-mode-mark">Campaign</span></button>
        </div>
        <div class="hv-map-tokens" aria-hidden="true"><span class="tk-cn">☯</span><span class="tk-eg">☥</span><span class="tk-ind">⚙</span><span class="tk-tide">◈</span><span class="tk-chrono">⧗</span><span class="tk-ember">🔥</span></div>
        <div class="hv-map-foot"><span>五族争锋，文明在此交汇</span><button type="button" data-act="nav" data-view="rules">卷轴规则</button><button type="button" data-act="home-map-back">收起卷轴</button></div>
      </div>
      <div class="hv-rod hv-rod-bottom"><i></i><i></i></div>
    </div>
  </main>`;
}
function viewHome() {
  const u = S.user || {};
  const wheel = hvWheelState();
  const isMap = S.homeStage === 'map';
  const firstGuide = isMap && !u.tutorialDone;
  const activeCiv = (S.homeSelectedCiv && wheel.order.includes(S.homeSelectedCiv)) ? S.homeSelectedCiv : wheel.order[0];
  return `<div class="hv-home ${isMap ? 'hv-home-map' : ''} ${firstGuide ? 'is-first-guide' : ''}" data-active="${activeCiv}">
    <div class="hv-backdrop" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    ${hvLogoHtml()}
    ${hvMenuHtml(isMap)}
    ${isMap ? hvMapHtml(firstGuide) : hvWheelHtml(wheel)}
    ${hvAccountHtml(u)}
  </div>`;
}// ------------------------------------------------------------------ setup
function aiNewbieProtectionActive() {
  const games = Number(S.user && S.user.stats && S.user.stats.games) || 0;
  return games < 3;
}
function defaultRoleConfig() { return { loyalist: 1, rebel: 2, renegade: 1 }; }
function roleConfigTotal(rc) { return 1 + (Number(rc.loyalist) || 0) + (Number(rc.rebel) || 0) + (Number(rc.renegade) || 0); }
function normalizeSetupRoleConfig(input) {
  const rc = input && typeof input === 'object' ? input : {};
  const read = (key, fallback, max) => {
    let n = Math.floor(Number(rc[key]));
    if (!Number.isFinite(n)) n = fallback;
    return Math.max(0, Math.min(max, n));
  };
  const out = { loyalist: read('loyalist', 1, 6), rebel: read('rebel', 2, 8), renegade: read('renegade', 1, 1) };
  if (!out.rebel && !out.renegade) out.rebel = 1;
  while (roleConfigTotal(out) > 10) {
    if (out.loyalist) out.loyalist--;
    else if (out.rebel > 1) out.rebel--;
    else if (out.renegade) out.renegade = 0;
    else break;
  }
  return out;
}
function roleConfigText(rc) {
  return `1 主公 · ${Number(rc.loyalist) || 0} 忠臣 · ${Number(rc.rebel) || 0} 反贼 · ${Number(rc.renegade) || 0} 内奸`;
}
function roleAdjustAllowed(rc, role, delta) {
  if (!['loyalist', 'rebel', 'renegade'].includes(role)) return false;
  const next = { ...rc, [role]: (Number(rc[role]) || 0) + delta };
  if (next[role] < 0) return false;
  if (role === 'loyalist' && next[role] > 6) return false;
  if (role === 'rebel' && next[role] > 8) return false;
  if (role === 'renegade' && next[role] > 1) return false;
  const total = roleConfigTotal(next);
  if (total < 2 || total > 10) return false;
  if (!next.rebel && !next.renegade) return false;
  return true;
}
function isWeaponCard(card) {
  return !!(card && card.kind === 'equip' && card.slot === 'weapon');
}
function isResourceCard(card) {
  return !!(card && card.kind === 'resource');
}
function deckRules() {
  const db = C.deckBuilder || {};
  const r = db.rules || {};
  return {
    total: Number(r.total) || Number(db.size) || 35,
    baseMaxCopies: Number(r.baseMaxCopies) || Number(db.baseMaxCopies) || 4,
    weaponTotalMax: Number(r.weaponTotalMax) || Number(db.weaponCap) || 2,
    attackMin: Number(r.attackMin) || 4,
    defenseMin: Number(r.defenseMin) || 4,
    healMin: Number(r.healMin) || 3,
    trickTypes: Number(r.trickTypes) || 3,
    trickMin: Number(r.trickMin) || 2,
    trickMax: Number(r.trickMax) || 3,
    equipMin: Number(r.equipMin) || 1,
    equipMax: Number(r.equipMax) || 2,
    eventTypes: Number(r.eventTypes) || 3,
    eventMin: Number(r.eventMin) || 1,
    eventMax: Number(r.eventMax) || 3,
    resourceTypes: Number(r.resourceTypes) || 2,
    resourceMin: Number(r.resourceMin) || 1,
    resourceMax: Number(r.resourceMax) || Number(db.resourceCap) || 2,
    universalTypes: Number(r.universalTypes) || 2,
    universalMin: Number(r.universalMin) || 1,
    universalMax: Number(r.universalMax) || 3,
    universalTotalMax: Number(r.universalTotalMax) || 4
  };
}
function deckMaxCopyLimit(card) {
  const rules = deckRules();
  let max;
  if (Number(card.maxCopies) > 0) max = Number(card.maxCopies);
  else max = Math.max(rules.baseMaxCopies, Number(card.count) || 0);
  if (isWeaponCard(card)) max = Math.min(max, rules.weaponTotalMax);
  if (card.kind === 'equip') max = Math.min(max, rules.equipMax);
  if (card.kind === 'trick') max = Math.min(max, rules.trickMax);
  if (card.kind === 'event') max = Math.min(max, rules.eventMax);
  if (isResourceCard(card)) max = Math.min(max, rules.resourceMax);
  if (card.civ === 'universal') max = Math.min(max, rules.universalMax);
  return max;
}
function deckCategoryOf(card) {
  if (!card) return 99;
  if (card.civ === 'universal') return 8;
  return { attack: 0, defense: 1, heal: 2, basic: 3, trick: 4, equip: 5, event: 6, resource: 7 }[card.kind] ?? 50;
}
function deckQuotaReport(civ, counts) {
  const rules = deckRules();
  const map = counts || {};
  const entries = Object.keys(map).map(id => ({ id, count: Number(map[id]) || 0, card: C.cards[id] }))
    .filter(e => e.count > 0 && e.card && (e.card.civ === civ || e.card.civ === 'universal'));
  let total = 0, attack = 0, defense = 0, heal = 0, basic = 0, weaponCount = 0, capOk = true;
  const factionTricks = [], factionEvents = [], factionResources = [];
  for (const entry of entries) {
    const card = entry.card;
    total += entry.count;
    if (card.kind === 'attack') attack += entry.count;
    if (card.kind === 'defense') defense += entry.count;
    if (card.kind === 'heal') heal += entry.count;
    if (card.kind === 'basic') basic += entry.count;
    if (isWeaponCard(card)) weaponCount += entry.count;
    if (card.civ === civ && card.kind === 'trick') factionTricks.push(entry);
    if (card.civ === civ && card.kind === 'event') factionEvents.push(entry);
    if (card.civ === civ && card.kind === 'resource') factionResources.push(entry);
    if (entry.count > deckMaxCopyLimit(card)) capOk = false;
  }
  const factionEquip = C.cardsList.filter(card => card.civ === civ && card.kind === 'equip' && (Number(card.count) > 0 || card.deckable === true));
  const equipHave = factionEquip.filter(card => (Number(map[card.id]) || 0) >= 1).length;
  const universals = C.cardsList.filter(card => card.civ === 'universal' && (Number(card.count) > 0 || card.deckable === true));
  const universalTotal = universals.reduce((sum, card) => sum + (Number(map[card.id]) || 0), 0);
  const universalHave = universals.filter(card => (Number(map[card.id]) || 0) >= rules.universalMin).length;
  const trickMinOk = factionTricks.every(entry => entry.count >= rules.trickMin);
  const totalOk = total === rules.total;
  const attackOk = attack >= rules.attackMin;
  const defenseOk = defense >= rules.defenseMin;
  const healOk = heal >= rules.healMin;
  const trickOk = factionTricks.length === rules.trickTypes && trickMinOk;
  const equipOk = equipHave === factionEquip.length && factionEquip.length > 0;
  const eventOk = factionEvents.length === rules.eventTypes;
  const resourceOk = factionResources.length === rules.resourceTypes;
  const universalOk = universalHave === universals.length && universalTotal <= rules.universalTotalMax && universals.length > 0;
  const weaponOk = weaponCount <= rules.weaponTotalMax;
  const ok = totalOk && attackOk && defenseOk && healOk && trickOk && equipOk && eventOk && resourceOk && universalOk && weaponOk && capOk;
  return {
    rules, total, attack, defense, heal, basic, weaponCount, capOk,
    factionTricks, factionEvents, factionResources,
    trickTypes: factionTricks.length, eventTypes: factionEvents.length, resourceTypes: factionResources.length,
    equipHave, equipNeed: factionEquip.length, universalHave, universalNeed: universals.length, universalTotal,
    totalOk, attackOk, defenseOk, healOk, trickOk, equipOk, eventOk, resourceOk, universalOk, weaponOk, ok
  };
}
function deckWeaponCount(counts) {
  let total = 0;
  for (const id of Object.keys(counts || {})) {
    const card = C.cards[id];
    if (isWeaponCard(card)) total += Number(counts[id]) || 0;
  }
  return total;
}
function deckPoolForCiv(civ) {
  return C.cardsList.filter(c => (c.civ === civ || c.civ === 'universal') && (Number(c.count) > 0 || c.deckable === true));
}
function cardCopyChipHtml(c) {
  if (Number(c.count) > 0) return `<span class="chip gold">默认卡组 × ${c.count}</span>`;
  if (c.deckable === true) return `<span class="chip gold">可选卡牌 · 最多 ${deckMaxCopyLimit(c)} 张</span>`;
  return '<span class="chip">随从单位</span>';
}
function deckCountsMap(cards) {
  const out = {};
  for (const pair of cards || []) {
    if (!pair) continue;
    const id = Array.isArray(pair) ? pair[0] : pair.id;
    const count = Array.isArray(pair) ? pair[1] : pair.count;
    if (id && Number(count) > 0) out[id] = Number(count) || 0;
  }
  return out;
}
function deckPairsFromCounts(counts) { return Object.keys(counts || {}).filter(id => Number(counts[id]) > 0).sort().map(id => [id, Number(counts[id])]); }
function deckTotalCount(counts) { return Object.values(counts || {}).reduce((sum, n) => sum + (Number(n) || 0), 0); }
function deckById(id) { return ((S.user && S.user.decks) || []).find(d => d.id === id) || null; }
function deckCivLabel(civ) { return `${civOf(civ).emblem || ''} ${civOf(civ).name || civ}`; }
function ensureDeckUI() {
  const decks = (S.user && S.user.decks) || [];
  if (!S.deckUI) {
    const first = decks[0];
    S.deckUI = first
      ? { civ: first.civ, editingId: first.id, name: first.name, cards: deckCountsMap(first.cards) }
      : { civ: (S.setup && S.setup.civ) || 'cn', editingId: null, name: '新卡组', cards: {} };
  }
  if (!C.civs[S.deckUI.civ]) S.deckUI.civ = 'cn';
  if (S.deckUI.editingId && !decks.some(d => d.id === S.deckUI.editingId)) {
    S.deckUI.editingId = null; S.deckUI.name = '新卡组'; S.deckUI.cards = {};
  }
}
function loadDeckEditor(deck) {
  if (!deck) { S.deckUI = { civ: (S.deckUI && S.deckUI.civ) || 'cn', editingId: null, name: '新卡组', cards: {} }; return; }
  S.deckUI = { civ: deck.civ, editingId: deck.id, name: deck.name, cards: deckCountsMap(deck.cards) };
}
function deckOptionsHtml(selectedId, civFilter = null) {
  const decks = (S.user && S.user.decks ? S.user.decks : []).filter(d => !civFilter || d.civ === civFilter);
  const standardLabel = civFilter && C.civs[civFilter] ? `标准牌组（${civOf(civFilter).name}默认）` : '标准牌组（使用当前文明默认牌组）';
  if (!decks.length) return `<option value="">${esc(standardLabel)} · 还没有保存自定义卡组</option>`;
  return `<option value="" ${!selectedId ? 'selected' : ''}>${esc(standardLabel)}</option>` + decks.map(d => {
    const h = d.heroId ? heroOf(d.heroId) : null;
    const warn = d.needsFix ? ' · ⚠ 需调整' : '';
    return `<option value="${esc(d.id)}" ${selectedId === d.id ? 'selected' : ''} ${d.needsFix ? 'disabled' : ''}>${esc(civOf(d.civ).name)} · ${esc(d.name)}${h ? ' · ' + esc(h.name) : ''}${warn}</option>`;
  }).join('');
}
function setupDeckOptionsHtml(su) { return deckOptionsHtml(su.deckId); }
function roomRoleAdjustAllowed(room, rc, role, delta) {
  if (!roleAdjustAllowed(rc, role, delta)) return false;
  const next = { ...rc, [role]: (Number(rc[role]) || 0) + delta };
  const nextTotal = roleConfigTotal(next);
  const highestHuman = (room.seats || []).reduce((m, s, i) => s.userId ? i : m, -1);
  return nextTotal > highestHuman;
}
function ensureSetup() {
  const gcfg = C.gauntlet || { minCount: 1, maxCount: 10, defaultCount: 6 };
  if (!S.setup) {
    const starter = (S.user && S.user.starterCiv) || 'cn';
    const starterHero = (C.heroesList.find(h => h.civ === starter) || C.heroesList[0] || {}).id || null;
    S.setup = { mode: '1v1', difficulty: 'normal', civ: starter, heroId: starterHero, gauntletCount: Number(gcfg.defaultCount) || 6, roleConfig: defaultRoleConfig(), deckId: null };
  }
  S.setup.roleConfig = normalizeSetupRoleConfig(S.setup.roleConfig);
  const list = C.heroesList.filter(h => h.civ === S.setup.civ);
  if (!list.some(h => h.id === S.setup.heroId)) S.setup.heroId = list[0] ? list[0].id : null;
  if (!['1v1', '2v2', 'lord', 'gauntlet'].includes(S.setup.mode)) S.setup.mode = '1v1';
  const chosenDeck = S.setup.deckId ? deckById(S.setup.deckId) : null;
  if (S.setup.deckId && (!chosenDeck || chosenDeck.civ !== S.setup.civ)) S.setup.deckId = null;
  if (S.setup.mode === 'lord' && !identityModeUnlocked()) S.setup.mode = '1v1';
  let n = Math.floor(Number(S.setup.gauntletCount));
  if (!Number.isFinite(n)) n = Number(gcfg.defaultCount) || 6;
  S.setup.gauntletCount = Math.max(Number(gcfg.minCount) || 1, Math.min(Number(gcfg.maxCount) || 10, n));
}
function heroPickCardHtml(h, selected, act = 'setup-hero') {
  return `<button type="button" class="hero-pick ${selected ? 'selected' : ''}" data-act="${act}" data-hero="${h.id}">
    <div class="hp-art"><img src="${esc(h.pickImg || h.img)}" alt="${esc(h.name)}" loading="lazy"><span class="hero-hp">♥ ${h.hp}</span><span class="hero-pos">${esc(h.position || '')}</span></div>
    <div class="hp-body"><div class="hp-name">${esc(h.name)}</div><div class="hp-skills">${h.skills.map(s => `<div class="hp-skill-row"><div class="hp-skill-head"><b>${esc(s.name)}</b><span class="hp-skill-type">${s.type === 'active' ? '主动' : s.type === 'triggered' ? '触发' : '被动'}</span></div><div class="hp-skill-desc">${esc(s.desc)}</div></div>`).join('')}</div><div class="hp-quote">${esc(h.quote || h.title || '')}</div></div>
  </button>`;
}
function setupQuickModeButtonsHtml(su) {
  const modes = [['1v1', '1v1', '1v1 · 单挑'], ['2v2', '2v2', '2v2 · 组队'], ['lord', '身份', '主公身份局'], ['gauntlet', '闯关', '过五关斩六将']];
  const locked = !identityModeUnlocked();
  return modes.map(([mode, label, title]) => {
    const blocked = mode === 'lord' && locked;
    return `<button type="button" class="sq-mode ${su.mode === mode ? 'active' : ''} ${blocked ? 'is-locked' : ''}" data-act="setup-mode" data-mode="${mode}" title="${blocked ? '先完成 2 人新手教学，再解锁身份局' : title}" aria-pressed="${su.mode === mode ? 'true' : 'false'}" ${blocked ? 'disabled aria-disabled="true"' : ''}>${label}${blocked ? ' 🔒' : ''}</button>`;
  }).join('');
}
function setupMobileQuickHtml(su, heroes, hero, civ, roleTotal) {
  const civs = (C.civOrder && C.civOrder.length ? C.civOrder : Object.keys(C.civs || {})).filter(id => C.civs && C.civs[id]);
  const civButtons = civs.map(id => {
    const c = C.civs[id];
    return `<button type="button" class="sq-civ ${id} ${su.civ === id ? 'selected' : ''}" data-act="setup-civ" data-civ="${id}" title="${esc(c.name)}" aria-pressed="${su.civ === id ? 'true' : 'false'}"><em>${esc(c.emblem || '✦')}</em>${esc(c.name)}</button>`;
  }).join('');
  const heroButtons = heroes.map(h => `<button type="button" class="sq-hero ${h.id === su.heroId ? 'selected' : ''}" data-act="setup-hero" data-hero="${esc(h.id)}" aria-label="${esc(h.name)}，${h.skills.length} 个技能，长按或悬停预览" aria-pressed="${h.id === su.heroId ? 'true' : 'false'}"><img src="${esc(h.avatar || h.pickImg || h.img)}" alt="" loading="lazy" draggable="false"><span class="sq-hero-text"><b>${esc(h.name)}</b><small>♥ ${h.hp}</small></span></button>`).join('');
  const modeText = su.mode === '2v2' ? '2v2 组队' : su.mode === 'lord' ? `主公身份局 · ${roleTotal} 人` : su.mode === 'gauntlet' ? `闯关 · ${su.gauntletCount} 关` : '1v1 单挑';
  const diffText = su.mode === 'gauntlet' ? '' : ({ easy: '简单 AI', normal: '普通 AI', hard: '困难 AI', expert: '专家 AI' }[su.difficulty] || '普通 AI');
  return `<section class="setup-quick" aria-label="快速开始">
    <div class="sq-head">
      <div><b>快速开始</b><small>选好阵营和角色，直接开局</small></div>
      <span class="sq-hint" title="长按角色或鼠标悬停 1 秒，放大预览角色卡与技能">长按 / 悬停预览</span>
    </div>
    <div class="sq-row">
      <span class="sq-label">模式</span>
      <div class="sq-modes">${setupQuickModeButtonsHtml(su)}</div>
    </div>
    <div class="sq-row">
      <span class="sq-label">阵营</span>
      <div class="sq-civs">${civButtons}</div>
    </div>
    <div class="sq-row">
      <span class="sq-label">角色</span>
      <div class="sq-heroes">${heroButtons}</div>
    </div>
    <div class="sq-start-row">
      <div class="sq-picked"><b>${esc(civ.name)} · ${esc(hero.name)}</b><small>${esc(modeText)}${diffText ? ' · ' + diffText : ''}${aiNewbieProtectionActive() && (su.mode === 'gauntlet' || !['hard', 'expert'].includes(su.difficulty)) ? ' · 新手保护' : ''}</small></div>
      <button type="button" class="btn btn-gold sq-start-btn" data-act="setup-start" ${S.busy ? 'disabled' : ''}>⚔ 开始游戏</button>
    </div>
    <div class="sq-tools">
      <button type="button" class="sq-tool" data-act="open-follower-picker">携带随从</button>
      <button type="button" class="sq-tool" data-act="open-tutorial">新手教程</button>
    </div>
  </section>`;
}
function viewSetup() {
  ensureSetup();
  const su = S.setup;
  const rc = su.roleConfig;
  const roleTotal = roleConfigTotal(rc);
  const identityUnlocked = identityModeUnlocked();
  const heroes = C.heroesList.filter(h => h.civ === su.civ);
  const hero = heroOf(su.heroId); const civ = civOf(su.civ);
  const content = `
    <div class="page-head">
      <div><h1>单人征战</h1><p>选择对局模式、文明与武将，然后开始一局完整的规则对局；过五关斩六将可自行选择对手数量。</p></div>
      <button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button>
    </div>
    <div class="setup-layout">
      <div class="setup-controls">
        ${setupMobileQuickHtml(su, heroes, hero, civ, roleTotal)}
        <div class="panel-card setup-advanced-card" style="padding:18px 20px">
          <div class="setup-more-head">
            <div><b>更多设置</b><small>难度 · 卡组${su.mode === 'lord' ? ' · 身份配比' : su.mode === 'gauntlet' ? ' · 关卡数量' : ''}</small></div>
            <button type="button" class="setup-more-toggle" data-act="setup-more-toggle" aria-expanded="${S.setupMoreOpen ? 'true' : 'false'}">${S.setupMoreOpen ? '收起 ▲' : '展开 ▼'}</button>
          </div>
          <div class="setup-more-body ${S.setupMoreOpen ? '' : 'is-collapsed'}">
          <div class="option-row mode-row" style="margin-bottom:12px">
            <span class="opt-label">模式</span>
            <div class="seg wrap">
              <button type="button" class="${su.mode === '1v1' ? 'active' : ''}" data-act="setup-mode" data-mode="1v1">1v1 · 单挑</button>
              <button type="button" class="${su.mode === '2v2' ? 'active' : ''}" data-act="setup-mode" data-mode="2v2">2v2 · 组队</button>
              <button type="button" class="${su.mode === 'lord' ? 'active' : ''} ${!identityUnlocked ? 'is-locked' : ''}" data-act="setup-mode" data-mode="lord" ${!identityUnlocked ? 'disabled aria-disabled="true" title="先完成 2 人新手教学，再解锁身份局"' : ''}>主公 · 身份局${!identityUnlocked ? ' 🔒' : ''}</button>
              <button type="button" class="${su.mode === 'gauntlet' ? 'active' : ''}" data-act="setup-mode" data-mode="gauntlet">过五关斩六将</button>
            </div>
            <span class="muted" style="font-size:12px">${su.mode === 'lord' ? '身份配比由你决定：主公固定 1 名，其余身份可自由增减。主公身份公开，其余为暗牌，阵亡时揭示；主公先手。' : su.mode === '2v2' ? '你与随机 AI 队友坐在对家（隔一个座位），对抗分列两侧的两名 AI 敌人。' : su.mode === 'gauntlet' ? '连续挑战多名 AI，每关一名对手，一个比一个强。每关胜利后金币立即到账并逐步叠加；任意一关落败或平局则本次挑战结束。' : '与一名 AI 对手单挑，先击败对方者获胜。'}</span>
          </div>
          ${!identityUnlocked ? `<div class="identity-lock-note"><span>🔒 身份局尚未解锁：先完成 2 人新手教学，熟悉卡牌机制后再来。</span><button type="button" class="btn btn-sm btn-ghost" data-act="open-tutorial">去学教程</button></div>` : ''}
          ${su.mode === 'lord' ? `<div class="option-row role-config-row">
            <span class="opt-label">身份配比</span>
            <div class="role-config-grid">
              <span class="role-count fixed">主公 <b>1</b></span>
              ${[
                ['loyalist', '忠臣', rc.loyalist],
                ['rebel', '反贼', rc.rebel],
                ['renegade', '内奸', rc.renegade]
              ].map(([key, label, value]) => `<span class="role-count ${key}">
                <span>${label}</span>
                <button type="button" data-act="setup-role" data-role="${key}" data-delta="-1" aria-label="减少${label}" ${roleAdjustAllowed(rc, key, -1) ? '' : 'disabled'}>−</button>
                <b>${value}</b>
                <button type="button" data-act="setup-role" data-role="${key}" data-delta="1" aria-label="增加${label}" ${roleAdjustAllowed(rc, key, 1) ? '' : 'disabled'}>+</button>
              </span>`).join('')}
            </div>
            <span class="muted role-config-total">共 <b>${roleTotal}</b> 人（你 + ${roleTotal - 1} 名 AI）· 内奸最多 1 名，至少 1 名反贼或内奸</span>
          </div>` : ''}
          ${su.mode === 'gauntlet' ? `<div class="option-row">
            <span class="opt-label">对手数量</span>
            <div class="gauntlet-count">
              <button type="button" data-act="setup-gauntlet-dec" aria-label="减少对手数量" ${su.gauntletCount <= (C.gauntlet.minCount || 1) ? 'disabled' : ''}>−</button>
              <b>${su.gauntletCount}</b>
              <button type="button" data-act="setup-gauntlet-inc" aria-label="增加对手数量" ${su.gauntletCount >= (C.gauntlet.maxCount || 10) ? 'disabled' : ''}>+</button>
            </div>
            <span class="muted" style="font-size:12px">最后一关固定困难 AI，${aiNewbieProtectionActive() ? '前三局的普通关卡会启用新手保护期为简单 AI' : '其余关卡为普通 AI'}；第 1 关不额外加体力，之后每关对手体力上限 +1。每关胜利奖励从 ${gauntletStageReward(0)} 金币开始、每关 +${C.gauntlet.rewardStep || 25}，全通累计 ${gauntletTotalReward(su.gauntletCount)} 金币。</span>
          </div>` : `<div class="option-row">
            <span class="opt-label">AI 难度</span>
            <div class="seg">
              <button type="button" class="${su.difficulty === 'easy' ? 'active' : ''}" data-act="setup-diff" data-diff="easy">简单</button>
              <button type="button" class="${su.difficulty === 'normal' ? 'active' : ''}" data-act="setup-diff" data-diff="normal">普通</button>
              <button type="button" class="${su.difficulty === 'hard' ? 'active' : ''}" data-act="setup-diff" data-diff="hard">困难</button>
              <button type="button" class="${su.difficulty === 'expert' ? 'active' : ''}" data-act="setup-diff" data-diff="expert">专家</button>
            </div>
            <span class="muted" style="font-size:12px">${su.difficulty === 'easy' ? 'AI 会犹豫、空过和漏防，适合熟悉规则。' : su.difficulty === 'normal' ? 'AI 会正常出牌，但偶尔失误，适合轻松对战。' : su.difficulty === 'hard' ? 'AI 更少失误，更倾向于抓住斩杀与关键技能时机。' : '专家 AI：评估公开威胁、集火残血与高价值目标，并保留关键响应。'}${aiNewbieProtectionActive() && !['hard', 'expert'].includes(su.difficulty) ? ' <span style="color:var(--gold-soft)">新手保护：前三局 AI 会再放水一些。</span>' : ''}</span>
          </div>`}
          <div class="option-row deck-setup-row">
            <span class="opt-label">出战卡组</span>
            <select id="setup-deck-select" class="deck-select">${setupDeckOptionsHtml(su)}</select>
            <button type="button" class="btn btn-sm" data-act="setup-recommend-deck">✦ 一键推荐</button>
            <button type="button" class="btn btn-sm btn-ghost" data-act="nav" data-view="decks">管理卡组</button>
            <span class="muted" style="font-size:11.5px">选择已保存卡组会同时切换文明 / 武将；标准牌组按当前文明默认牌组出战。</span>
          </div>
          </div>
        </div>
        <div class="section-title">选择文明</div>
        <div class="civ-select-grid">
          <button type="button" class="civ-card ${su.civ === 'cn' ? 'selected' : ''}" data-act="setup-civ" data-civ="cn">
            <span class="cc-check">✓</span><span class="cc-emblem">☯</span><b>古华夏</b><small>机关、阵法与护甲。以机括驱动奇技，用破阵槊与连弩压制对手。</small>
            <span class="cc-res">⚙ 专属资源：机括</span>
          </button>
          <button type="button" class="civ-card eg ${su.civ === 'eg' ? 'selected' : ''}" data-act="setup-civ" data-civ="eg">
            <span class="cc-check">✓</span><span class="cc-emblem">☥</span><b>古埃及</b><small>祭祀、木乃伊与审判。积累祭祀值，用亡者之躯消耗对手。</small>
            <span class="cc-res">☥ 专属资源：祭祀值</span>
          </button>
          <button type="button" class="civ-card ind ${su.civ === 'ind' ? 'selected' : ''}" data-act="setup-civ" data-civ="ind">
            <span class="cc-check">✓</span><span class="cc-emblem">⚙</span><b>工业</b><small>蒸汽、机械造物与颜色判定。用锅炉与齿轮建立自己的生产线。</small>
            <span class="cc-res">♨ 专属资源：蒸汽</span>
          </button>
          <button type="button" class="civ-card tide ${su.civ === 'tide' ? 'selected' : ''}" data-act="setup-civ" data-civ="tide">
            <span class="cc-check">✓</span><span class="cc-emblem">◈</span><b>汐渊</b><small>涨潮、退潮、洋流与潮汐召唤。随潮汐方向改变距离与攻防。</small>
            <span class="cc-res">◈ 专属资源：潮晶</span>
          </button>
          <button type="button" class="civ-card chrono ${su.civ === 'chrono' ? 'selected' : ''}" data-act="setup-civ" data-civ="chrono">
            <span class="cc-check">✓</span><span class="cc-emblem">⧗</span><b>巡刻者</b><small>刻痕、封时与流时、时墟虚影。在牌上累积刻痕，借时间状态积蓄爆发的力量。</small>
            <span class="cc-res">⧗ 核心机制：刻痕</span>
          </button>
          <button type="button" class="civ-card ember ${su.civ === 'ember' ? 'selected' : ''}" data-act="setup-civ" data-civ="ember">
            <span class="cc-check">✓</span><span class="cc-emblem">🔥</span><b>余烬国度</b><small>焚烧、余烬与烬墟。焚烧手牌积蓄余烬，用烬刃、引烬与末日焚歌烧尽对手。</small>
            <span class="cc-res">🔥 专属资源：余烬</span>
          </button>
        </div>
        <div class="section-title">选择武将</div>
        <div class="hero-pick-grid">${heroes.map(h => heroPickCardHtml(h, h.id === su.heroId)).join('')}</div>
        <div class="flex gap8 wrap mt14 setup-start-row">
          <button type="button" class="btn btn-gold btn-lg" data-act="setup-start" ${S.busy ? 'disabled' : ''}>⚔ ${su.mode === 'gauntlet' ? `开始连续挑战 · ${su.gauntletCount} 关` : `开始对局 · ${esc(su.mode === 'lord' ? '主公模式' : su.mode)}`}</button>
          <button type="button" class="btn btn-lg" data-act="open-tutorial">✦ 先学教程</button>
        </div>
      </div>
      <aside class="setup-aside">
        <div class="panel-card aside-card">
          <h3>${esc(civ.emblem)} ${esc(civ.name)} · ${esc(hero.name)}</h3>
          <p>${esc(hero.quote || '')}</p>
          <div class="flex gap8 wrap mb8"><span class="chip danger">体力 ${hero.hp}</span><span class="chip gold">${esc(civ.resourceIcon)} ${esc(civ.resourceName)}${resourceCapFor(civ.id, hero.id) ? `（上限 ${resourceCapFor(civ.id, hero.id)}）` : ''}</span><span class="chip">${esc(hero.position || '')}</span></div>
          ${hero.skills.map(s => `<div style="margin-top:8px;font-size:12px;line-height:1.65;color:#c6cfe0"><b class="gold">${esc(s.name)}</b> <span class="pill">${s.type === 'active' ? '主动' : s.type === 'triggered' ? '触发' : '被动'}</span><br>${esc(s.desc)}</div>`).join('')}
        </div>
        <div class="panel-card aside-card">
          <h3>${su.mode === 'lord' ? '本局身份' : su.mode === 'gauntlet' ? '闯关顺序' : '本局座位'}</h3>
          <div class="team-preview">
            <div class="tp-row"><span class="tp-tag self">你</span><span class="tp-name">${esc(hero.name)} · ${esc(civ.short)}</span><span class="muted" style="margin-left:auto">${su.mode === 'lord' ? '身份随机' : su.mode === 'gauntlet' ? `连续 ${su.gauntletCount} 关` : '队伍 A'}</span></div>
            ${su.mode === 'lord' ? Array.from({ length: Math.max(0, roleTotal - 1) }).map((_, i) => `<div class="tp-row"><span class="tp-tag enemy">AI ${i + 1}</span><span class="tp-name">随机武将</span><span class="muted" style="margin-left:auto">身份随机 · 暗牌</span></div>`).join('') : su.mode === '2v2' ? '<div class="tp-row"><span class="tp-tag">队友</span><span class="tp-name">随机 AI 队友</span><span class="muted" style="margin-left:auto">队伍 A</span></div><div class="tp-row"><span class="tp-tag enemy">敌人</span><span class="tp-name">随机 AI</span><span class="muted" style="margin-left:auto">队伍 B</span></div><div class="tp-row"><span class="tp-tag enemy">敌人</span><span class="tp-name">随机 AI</span><span class="muted" style="margin-left:auto">队伍 B</span></div>' : su.mode === 'gauntlet' ? Array.from({ length: su.gauntletCount }).map((_, i) => `<div class="tp-row"><span class="tp-tag enemy">第 ${i + 1} 关</span><span class="tp-name">随机 AI · ${gauntletDifficultyFor(i, su.gauntletCount) === 'hard' ? '困难' : '普通'}</span><span class="muted" style="margin-left:auto">+${i} 体力 · +${gauntletStageReward(i)} 金币</span></div>`).join('') : '<div class="tp-row"><span class="tp-tag enemy">对手</span><span class="tp-name">随机 AI</span><span class="muted" style="margin-left:auto">队伍 B</span></div>'}
          </div>
          ${su.mode === 'lord' ? `<p class="muted" style="font-size:11.5px;line-height:1.6;margin:10px 0 0">本局共 ${roleTotal} 人，配置：${roleConfigText(rc)}。你的身份也会随机分配；主公身份公开并额外 +1 体力、先手。其余身份为暗牌，阵亡时揭示。</p>` : su.mode === 'gauntlet' ? '<p class="muted" style="font-size:11.5px;line-height:1.6;margin:10px 0 0">每场重新满体力、重新洗牌；通过一关后可以继续下一关或结束挑战。已到账的闯关金币不会因后面落败而倒扣。</p>' : ''}
        </div>
        <div class="panel-card aside-card setup-showcase">
          <h3>携带随从 / 展柜</h3>
<div class="showcase-display compact-setup">${showcaseCardsHtml(S.user && S.user.showcase, { emptyLabel: '未选择角色卡' })}${showcaseFollowerHtml(S.user && S.user.showcase, { preview: true, spireClears: S.user && S.user.spireClears, spireInteractive: true })}</div>
          <div class="flex gap8 wrap" style="margin-top:10px"><button type="button" class="btn btn-gold btn-sm" data-act="open-follower-picker">🐾 选择携带随从</button><button type="button" class="btn btn-ghost btn-sm" data-act="nav" data-view="shop">去收藏商店</button></div>
          <p class="muted" style="font-size:11px;line-height:1.6;margin:8px 0 0">随从会在对局你座位旁出现，对手行动时待机；轮到你时可在桌边点「走 / 坐 / 互动」。胜利后获得金币，可在商店抽取更多角色卡与随从。</p>
        </div>
        <div class="panel-card aside-card">
          <h3>小提示</h3>
          <ul class="aside-list">
            <li>攻击牌每回合通常只能用一张，记得留防御牌。</li>
            <li>手牌上限等于当前体力，必要时弃牌。</li>
            <li>被动与触发技能不需要手动点击，会自动生效。</li>
            <li>选定卡牌后再点击高亮目标；按 <kbd>Esc</kbd> 取消当前选择。</li>
          </ul>
        </div>
      </aside>
    </div>`;
  return shellHtml('setup', content);
}

// ------------------------------------------------------------------ decks
function viewDecks() {
  ensureDeckUI();
  const ui = S.deckUI;
  const decks = (S.user && S.user.decks) || [];
  const civInfo = civOf(ui.civ);
  const editing = ui.editingId ? deckById(ui.editingId) : null;
  const rules = deckRules();
  const size = rules.total;
  const maxSaved = Number(C.deckBuilder.maxSaved) || 12;
  const weaponCap = rules.weaponTotalMax;
  const total = deckTotalCount(ui.cards);
  const quota = deckQuotaReport(ui.civ, ui.cards);
  const pool = deckPoolForCiv(ui.civ);
  const catalogOrder = new Map(C.cardsList.map((c, i) => [c.id, i]));
  const sortedPool = pool.slice().sort((a, b) => deckCategoryOf(a) - deckCategoryOf(b) || (catalogOrder.get(a.id) || 0) - (catalogOrder.get(b.id) || 0));
  const groupMeta = {
    attack: { label: '攻击牌', note: `至少 ${rules.attackMin} 张`, ok: quota.attackOk, value: `${quota.attack} 张` },
    defense: { label: '防御牌', note: `至少 ${rules.defenseMin} 张`, ok: quota.defenseOk, value: `${quota.defense} 张` },
    heal: { label: '恢复牌', note: `至少 ${rules.healMin} 张`, ok: quota.healOk, value: `${quota.heal} 张` },
    basic: { label: '基础牌', note: '无数量下限', ok: true, value: `${quota.basic} 张` },
    trick: { label: '计谋牌', note: `恰好 ${rules.trickTypes} 种 · 每种 ${rules.trickMin}–${rules.trickMax} 张`, ok: quota.trickOk, value: `${quota.trickTypes} 种` },
    equip: { label: '装备牌', note: `每种 ${rules.equipMin}–${rules.equipMax} 张`, ok: quota.equipOk, value: `已带 ${quota.equipHave}/${quota.equipNeed} 种` },
    event: { label: '事件牌', note: `恰好 ${rules.eventTypes} 种 · 每种 ${rules.eventMin}–${rules.eventMax} 张`, ok: quota.eventOk, value: `${quota.eventTypes} 种` },
    resource: { label: '资源牌', note: `恰好 ${rules.resourceTypes} 种 · 每种 ${rules.resourceMin}–${rules.resourceMax} 张`, ok: quota.resourceOk, value: `${quota.resourceTypes} 种` },
    universal: { label: '通用牌', note: `两种通用各 ${rules.universalMin}–${rules.universalMax} 张，合计 ≤ ${rules.universalTotalMax} 张`, ok: quota.universalOk, value: `${quota.universalTotal} 张` }
  };
  const groups = ['attack', 'defense', 'heal', 'basic', 'trick', 'equip', 'event', 'resource', 'universal']
    .map(key => ({ key, ...groupMeta[key], cards: sortedPool.filter(c => (c.civ === 'universal' ? 'universal' : c.kind) === key) }))
    .filter(g => g.cards.length);
  const listHtml = decks.length ? decks.map(d => {
    const hero = d.heroId ? heroOf(d.heroId) : null;
    const dTotal = deckTotalCount(deckCountsMap(d.cards));
    return `<button type="button" class="deck-saved-card ${ui.editingId === d.id ? 'selected' : ''} ${d.needsFix ? 'needs-fix' : ''}" data-act="deck-select" data-id="${esc(d.id)}">
      <span class="dsc-civ">${esc(civOf(d.civ).emblem || '')} ${esc(civOf(d.civ).name)}</span>
      <b>${esc(d.name)}</b>
      <small>${hero ? esc(hero.name) : '未指定武将'} · ${dTotal}/${size} 张</small>
      ${d.needsFix ? '<small class="deck-fix-warning">⚠ 规则已更新，需调整后保存</small>' : ''}
    </button>`;
  }).join('') : '<div class="empty-note">还没有保存的卡组。</div>';
  const cardsHtml = groups.map(group => {
    const rows = group.cards.map(c => {
      const n = Number(ui.cards[c.id]) || 0;
      const max = deckMaxCopyLimit(c);
      const weaponBlocked = isWeaponCard(c) && quota.weaponCount >= weaponCap;
      let typeBlocked = false;
      if (n === 0 && c.civ === ui.civ) {
        if (c.kind === 'trick' && quota.trickTypes >= rules.trickTypes) typeBlocked = true;
        if (c.kind === 'event' && quota.eventTypes >= rules.eventTypes) typeBlocked = true;
        if (c.kind === 'resource' && quota.resourceTypes >= rules.resourceTypes) typeBlocked = true;
      }
      const universalBlocked = c.civ === 'universal' && quota.universalTotal + 1 > rules.universalTotalMax;
      return `<div class="deck-card-row ${n ? 'picked' : ''}" data-card-id="${esc(c.id)}">
        <div class="dcr-art">${tcardWrapSimple(c.id)}</div>
        <div class="dcr-info">
          <b>${esc(c.name)}</b>
          <small>${esc(c.typeLabel)} · 最多 ${max} 张${isWeaponCard(c) ? ` · 整套武器上限 ${weaponCap} 张` : ''}</small>
          <div class="dcr-stepper">
            <button type="button" data-act="deck-card-dec" data-card="${esc(c.id)}" ${n <= 0 ? 'disabled' : ''} aria-label="减少${esc(c.name)}">−</button>
            <b>${n}</b>
            <button type="button" data-act="deck-card-inc" data-card="${esc(c.id)}" ${n >= max || total >= size || weaponBlocked || typeBlocked || universalBlocked ? 'disabled' : ''} aria-label="增加${esc(c.name)}">+</button>
          </div>
        </div>
      </div>`;
    }).join('');
    return `<div class="deck-group-head ${group.ok ? 'ok' : 'bad'}"><div><b>${group.label}</b><small>${group.note}</small></div><span>${group.value}</span></div>${rows}`;
  }).join('');
  const ruleItem = (icon, label, value, ok, short, detail) => `<div class="deck-rule-item ${ok ? 'ok' : 'bad'}" tabindex="0" role="group" aria-label="${esc(label)}：${esc(value)}。${esc(detail)}">
    <span class="dr-icon" aria-hidden="true">${icon}</span>
    <div class="dr-main"><b>${esc(label)}</b><small>${esc(short)}</small></div>
    <em>${esc(value)}</em>
    <div class="dr-pop" role="tooltip"><b>${esc(label)}</b><span>${esc(detail)}</span></div>
  </div>`;
  const ruleItemsHtml = [
    ruleItem('🎴', '总张数', `${quota.total} / ${rules.total}`, quota.totalOk, '正好带满', `整副卡组必须正好 ${rules.total} 张，当前 ${quota.total} 张。`),
    ruleItem('⚔', '攻击牌', `${quota.attack} / ≥${rules.attackMin}`, quota.attackOk, `至少 ${rules.attackMin} 张`, `攻击牌至少 ${rules.attackMin} 张，当前 ${quota.attack} 张。`),
    ruleItem('🛡', '防御牌', `${quota.defense} / ≥${rules.defenseMin}`, quota.defenseOk, `至少 ${rules.defenseMin} 张`, `防御牌至少 ${rules.defenseMin} 张，当前 ${quota.defense} 张。`),
    ruleItem('✚', '恢复牌', `${quota.heal} / ≥${rules.healMin}`, quota.healOk, `至少 ${rules.healMin} 张`, `恢复牌至少 ${rules.healMin} 张，当前 ${quota.heal} 张。`),
    ruleItem('✦', '计谋', `${quota.trickTypes} / ${rules.trickTypes} 种`, quota.trickOk, `恰好 ${rules.trickTypes} 种`, `计谋牌必须恰好 ${rules.trickTypes} 种，每种 ${rules.trickMin}–${rules.trickMax} 张；当前 ${quota.trickTypes} 种。`),
    ruleItem('⚙', '装备', `${quota.equipHave} / ${quota.equipNeed} 种`, quota.equipOk, `${rules.equipMin}–${rules.equipMax} 张 / 种`, `全部 ${rules.equipNeed} 种装备都要带，每种 ${rules.equipMin}–${rules.equipMax} 张；当前 ${quota.equipHave} 种。`),
    ruleItem('❖', '事件', `${quota.eventTypes} / ${rules.eventTypes} 种`, quota.eventOk, `恰好 ${rules.eventTypes} 种`, `事件牌必须恰好 ${rules.eventTypes} 种，每种 ${rules.eventMin}–${rules.eventMax} 张；当前 ${quota.eventTypes} 种。`),
    ruleItem('◈', '资源', `${quota.resourceTypes} / ${rules.resourceTypes} 种`, quota.resourceOk, `恰好 ${rules.resourceTypes} 种`, `资源牌必须恰好 ${rules.resourceTypes} 种，每种 ${rules.resourceMin}–${rules.resourceMax} 张；当前 ${quota.resourceTypes} 种。`),
    ruleItem('✧', '通用', `${quota.universalTotal} / ≤${rules.universalTotalMax}`, quota.universalOk, `两种合计 ≤${rules.universalTotalMax} 张`, `两种通用牌各 ${rules.universalMin}–${rules.universalMax} 张，合计不超过 ${rules.universalTotalMax} 张；当前合计 ${quota.universalTotal} 张。`),
    ruleItem('🗡', '武器总数', `${quota.weaponCount} / ≤${rules.weaponTotalMax}`, quota.weaponOk, `合计 ≤${rules.weaponTotalMax} 张`, `整套卡组的武器牌合计不超过 ${rules.weaponTotalMax} 张；当前 ${quota.weaponCount} 张。`)
  ].concat(quota.capOk ? [] : [ruleItem('⚠', '同名上限', '有超出', false, '请减回上限', '有卡牌超过单张同名携带上限，请把多出的张数减回来。')]).join('');
  const civTabs = Object.keys(C.civs).map(id => `<button type="button" class="${ui.civ === id ? 'active' : ''}" data-act="deck-civ" data-civ="${id}">${esc(civOf(id).emblem || '')} ${esc(civOf(id).name)}</button>`).join('');
  const statusText = !quota.totalOk
    ? (total < size ? `还差 ${Math.max(0, size - total)} 张` : `超出 ${Math.max(0, total - size)} 张`)
    : (!quota.ok ? '规则尚未全部满足，达标后才能保存' : '所有规则已满足，可以保存');
  const content = `
    <div class="page-head">
      <div><h1>卡组收藏</h1><p>保存多套卡组，单人开局时可一键切换；每套固定 ${size} 张，只能使用本文明卡牌与两种通用牌。攻击 / 防御 / 恢复有数量下限，计谋、事件、资源按种类精确搭配，全部装备都要带；所有卡组都按这张规则表校验。</p></div>
      <div class="flex gap8 wrap"><button type="button" class="btn btn-ghost" data-act="nav" data-view="setup">单人征战 →</button><button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button></div>
    </div>
    <div class="deck-layout">
      <aside class="deck-side">
        <div class="panel-card">
          <div class="collection-section-title"><h3>我的卡组</h3><span>${decks.length} / ${maxSaved}</span></div>
          <div class="deck-saved-list">${listHtml}</div>
          <button type="button" class="btn btn-ghost btn-wide" style="margin-top:10px" data-act="deck-new">＋ 新建空白卡组</button>
        </div>
        <div class="panel-card deck-rule-note">
          <div class="deck-rule-head"><h3>组牌规则</h3><span>实时检查</span></div>
          <div class="deck-rule-intro">图标看进度，悬停 / 点按条目展开完整规则。</div>
          <div class="deck-rule-grid">${ruleItemsHtml}</div>
        </div>
      </aside>
      <section class="panel-card deck-editor">
        <div class="deck-editor-head">
          <div class="deck-editor-title"><div class="kick">${editing ? 'EDIT DECK' : 'NEW DECK'}</div><h2>${esc(civInfo.emblem || '')} ${esc(editing ? editing.name : (ui.name || '新卡组'))}</h2><span>${esc(civInfo.name)} · ${esc(civInfo.deckName || '')}${editing && editing.heroId && heroOf(editing.heroId) ? ` · 推荐武将 ${esc(heroOf(editing.heroId).name)}` : ''}</span></div>
          <div class="flex gap8 wrap"><button type="button" class="btn btn-gold btn-sm" data-act="deck-recommend">✦ 一键推荐</button>${editing ? '<button type="button" class="btn btn-danger btn-sm" data-act="deck-delete">删除卡组</button>' : ''}</div>
        </div>
        ${editing && editing.needsFix ? '<div class="deck-fix-banner">这套卡组是在旧规则下保存的，牌面与内容已保留；请按左侧新规则调整，保存后即可再次出战。</div>' : ''}
        ${editing ? '' : `<div class="seg wrap deck-civ-tabs">${civTabs}</div>`}
        <div class="field"><label for="deck-name-input">卡组名称</label><input id="deck-name-input" type="text" maxlength="${Number(C.deckBuilder.nameMax) || 20}" value="${esc(ui.name || '')}" placeholder="例如：潮汐套"></div>
        <div class="deck-build-status">
          <span class="chip ${quota.totalOk ? 'jade' : (total > size ? 'danger' : 'gold')}">${total} / ${size} 张</span>
          <span class="chip ${quota.weaponOk ? 'jade' : 'danger'}">武器 ${quota.weaponCount} / ${weaponCap}</span>
          <span class="chip ${quota.trickOk ? 'jade' : 'gold'}">计谋 ${quota.trickTypes}/${rules.trickTypes} 种</span>
          <span class="chip ${quota.equipOk ? 'jade' : 'gold'}">装备 ${quota.equipHave}/${quota.equipNeed} 种</span>
          <span class="chip ${quota.eventOk ? 'jade' : 'gold'}">事件 ${quota.eventTypes}/${rules.eventTypes} 种</span>
          <span class="chip ${quota.resourceOk ? 'jade' : 'gold'}">资源 ${quota.resourceTypes}/${rules.resourceTypes} 种</span>
          <span class="chip ${quota.universalOk ? 'jade' : 'gold'}">通用 ${quota.universalTotal}/${rules.universalTotalMax} 张</span>
          <span class="deck-save-state ${quota.ok ? 'ready' : 'pending'}" aria-live="polite"><i class="dss-icon" aria-hidden="true">${quota.ok ? '✓' : '!'}</i><span>${esc(statusText)}</span></span>
        </div>
        <div class="deck-hover-tip">鼠标悬停任意牌组条目，或触屏长按卡面：卡牌右侧展开攻击 / 技能详解，下方列出特殊机制 TIPS。</div>
        <div class="deck-card-grid" data-preserve-scroll="deck-card-grid">${cardsHtml}</div>
        <div class="deck-editor-actions">
          <button type="button" class="btn btn-gold btn-lg" data-act="deck-save" ${!quota.ok || S.busy ? 'disabled' : ''} title="${quota.ok ? '保存卡组' : '请先满足左侧全部组牌规则'}">保存卡组</button>
          <span class="muted">保存后开局可在「出战卡组」中一键切换；同名卡组只能保存一套。卡牌按类型分组，同类型不再分散。</span>
        </div>
      </section>
    </div>`;
  return shellHtml('decks', content);
}

// ------------------------------------------------------------------ lobby
function lanBannerHtml() {
  const net = S.network || {};
  const urls = Array.isArray(net.urls) ? net.urls : [];
  const primary = urls[0] || null;
  const more = urls.length > 1 ? ` <small>另 ${urls.length - 1} 个网络</small>` : '';
  return `<div class="panel-card lan-banner">
    <div class="lb-main">
      <div class="lb-kicker">本地联机</div>
      <div class="lb-title">同一 Wi-Fi 即可开桌</div>
      <div class="lb-desc">朋友连接同一个 Wi-Fi / 局域网（或同一个 Radmin VPN 网络），用浏览器打开你的地址，注册或登录后就能进入联机大厅。</div>
    </div>
    <div class="lb-actions">
      ${primary ? `<div class="lb-address" title="${esc(primary.url)}">${esc(primary.url)}${more}</div>` : '<div class="lb-address">未检测到局域网地址</div>'}
      <div class="flex gap8 wrap">
        ${primary ? `<button type="button" class="btn btn-sm" data-act="copy-lan-link" data-url="${esc(primary.url)}/">复制地址</button>` : ''}
        <button type="button" class="btn btn-gold btn-sm" data-act="open-lan-invite">${urls.length ? '二维码邀请' : '联机说明'}</button>
      </div>
    </div>
  </div>`;
}
function friendStatusText(f) {
  if (!f || !f.online) return '离线';
  const text = f.text || '在线';
  return f.kind === 'game' && f.mode ? `${text} · ${modeName(f.mode)}` : text;
}
function friendChatHtml(f) {
  if (!S.friendChat || S.friendChat.withId !== f.id) return '';
  const chat = S.friendChat;
  let body = '';
  if (chat.loading) body = '<div class="friend-chat-empty">正在加载聊天记录…</div>';
  else if (chat.error) body = `<div class="friend-chat-empty error">${esc(chat.error)}</div>`;
  else if (!chat.messages.length) body = '<div class="friend-chat-empty">还没有消息，打个招呼吧。</div>';
  else body = chat.messages.map(m => `<div class="friend-msg ${m.fromId === (S.user && S.user.id) ? 'mine' : 'theirs'}"><span>${esc(m.text)}</span><small>${fmtTime(m.at)}</small></div>`).join('');
  return `<div class="friend-chat" data-friend-chat="${esc(f.id)}">
    <div class="friend-chat-title"><b>与 ${esc(f.username)} 的聊天</b><span class="muted">好友私聊 · 记录保存在服务器</span></div>
    <div class="friend-chat-log" id="friend-chat-log">${body}</div>
    <form class="friend-chat-form" data-form="friend-chat" data-to="${esc(f.id)}" autocomplete="off">
      <input id="friend-chat-input-${esc(f.id)}" data-preserve type="text" maxlength="300" placeholder="给 ${esc(f.username)} 发消息…" aria-label="给好友发消息">
      <button type="submit" class="btn btn-gold btn-sm" ${S.friendBusy ? 'disabled' : ''}>发送</button>
    </form>
  </div>`;
}
function viewFriends() {
  const u = S.user || {};
  const head = `<div class="page-head">
    <div><h1>好友</h1><p>查看好友是否在线、发送消息，或实时观战好友当前的对局。</p></div>
    <div class="flex gap8 wrap"><button type="button" class="btn btn-sm" data-act="friends-refresh">刷新</button><button type="button" class="btn btn-ghost" data-act="nav" data-view="lobby">← 返回联机大厅</button></div>
  </div>`;
  if (u.guest) return shellHtml('friends', `${head}<div class="guest-lock">你正在以游客身份游览。注册并登录账号后才能添加好友、聊天与观战。</div>`);
  const fd = S.friendData || { friends: [], incoming: [], outgoing: [], onlineCount: 0 };
  const friends = fd.friends || [];
  const friendsHtml = friends.map(f => {
    const online = !!f.online;
    const chatOpen = S.friendChat && S.friendChat.withId === f.id;
    return `<div class="friend-entry">
      <div class="friend-row ${online ? 'online' : 'offline'}">
        ${accountAvatarHtml(f, 'friend-avatar')}
        <div class="friend-main">
          <div class="friend-name-row"><button type="button" class="profile-link friend-name" data-act="open-profile" data-uid="${esc(f.id)}" title="查看 ${esc(f.username)} 的主页">${esc(f.username)}</button><span class="friend-status ${online ? 'online' : 'offline'}">${online ? '●' : '○'} ${esc(friendStatusText(f))}</span></div>
          <div class="friend-meta">${online ? (f.spectatable ? '当前对局可实时观战' : '在线，可以聊天') : '离线，可以留言'}</div>
        </div>
        <div class="friend-actions">
          ${f.spectatable ? `<button type="button" class="btn btn-sm btn-purple" data-act="spectate-friend" data-id="${esc(f.id)}">▶ 观战</button>` : ''}
          <button type="button" class="btn btn-sm" data-act="friend-chat-toggle" data-id="${esc(f.id)}">${chatOpen ? '收起聊天' : '💬 聊天'}</button>
          <button type="button" class="btn btn-sm btn-danger" data-act="friend-remove" data-id="${esc(f.id)}">移除</button>
        </div>
      </div>
      ${chatOpen ? friendChatHtml(f) : ''}
    </div>`;
  }).join('');
  const incoming = fd.incoming || [];
  const incomingHtml = incoming.map(r => `<div class="friend-request-row">
    ${accountAvatarHtml(r, 'friend-avatar small')}
    <div class="friend-main"><b>${esc(r.username)}</b><small>请求添加你为好友</small></div>
    <div class="friend-actions"><button type="button" class="btn btn-jade btn-sm" data-act="friend-respond" data-from="${esc(r.fromId)}" data-accept="1">接受</button><button type="button" class="btn btn-ghost btn-sm" data-act="friend-respond" data-from="${esc(r.fromId)}" data-accept="0">拒绝</button></div>
  </div>`).join('');
  const outgoing = fd.outgoing || [];
  const outgoingHtml = outgoing.length ? `<div class="friend-outgoing"><span class="muted">已发送申请：</span>${outgoing.map(o => `<span class="chip">${esc(o.username)}</span>`).join('')}</div>` : '';
  const content = `${head}
    <div class="friends-grid">
      <div class="panel-card friends-main">
        <div class="friends-head"><h3>我的好友</h3><span class="chip ${fd.onlineCount ? 'jade' : ''}">${fd.onlineCount || 0} 在线 / ${friends.length} 位</span></div>
        ${friendsHtml || '<div class="empty-note">还没有好友。在右侧输入对方的完整用户名发送好友申请，对方同意后即可在这里看到在线状态并聊天、观战。</div>'}
      </div>
      <div class="friends-side">
        <div class="panel-card friends-panel">
          <h3>添加好友</h3>
          <form data-form="friend-add" class="friend-add-form" autocomplete="off">
            <input id="friend-add-name" type="text" maxlength="24" placeholder="输入完整用户名" aria-label="好友用户名">
            <button type="submit" class="btn btn-gold" ${S.friendBusy ? 'disabled' : ''}>发送申请</button>
          </form>
          <p class="muted friend-note">输入对方完整的用户名（区分大小写）。对方同意后即成为好友。</p>
        </div>
        <div class="panel-card friends-panel">
          <h3>好友申请 ${incoming.length ? `<span class="chip gold">${incoming.length}</span>` : ''}</h3>
          ${incomingHtml || '<div class="empty-note">暂时没有收到新的好友申请。</div>'}
          ${outgoingHtml}
        </div>
      </div>
    </div>`;
  return shellHtml('friends', content);
}
async function refreshFriendsData(redraw = true) {
  if (!S.user || S.user.guest || friendPollBusy) return;
  friendPollBusy = true;
  try {
    const data = await api('/api/friends');
    if (!data || !data.friends) return;
    const changed = JSON.stringify(data.friends) !== JSON.stringify(S.friendData);
    S.friendData = data.friends;
    if (changed && redraw && S.view === 'friends') render();
  } catch (e) { /* background refresh is best-effort */ }
  finally { friendPollBusy = false; }
}
async function toggleFriendChat(friendId) {
  if (!friendId) return;
  if (S.friendChat && S.friendChat.withId === friendId) { S.friendChat = null; render(); return; }
  S.friendChat = { withId: friendId, messages: [], loading: true, error: '' };
  render();
  try {
    const data = await api('/api/friends/messages?with=' + encodeURIComponent(friendId));
    if (!S.friendChat || S.friendChat.withId !== friendId) return;
    S.friendChat.messages = data.messages || [];
    S.friendChat.loading = false;
    render();
  } catch (e) {
    if (!S.friendChat || S.friendChat.withId !== friendId) return;
    S.friendChat.loading = false;
    S.friendChat.error = e.message || '聊天加载失败';
    render();
  }
}
async function submitFriendAdd(form) {
  if (S.friendBusy) return;
  const input = form.querySelector('#friend-add-name');
  const username = String(input && input.value || '').trim();
  if (!username) { toast('请输入好友的完整用户名', 'error'); return; }
  S.friendBusy = true;
  try {
    const data = await api('/api/friends/request', { method: 'POST', body: { username } });
    S.friendBusy = false;
    if (input) input.value = '';
    if (data.state) applyState(data.state);
    toast(data.message || '好友申请已发送', 'success');
  } catch (e) { S.friendBusy = false; toast(e.message || '发送好友申请失败', 'error'); }
}
async function submitFriendChat(form) {
  if (S.friendBusy) return;
  const input = form.querySelector('input');
  const toId = form.dataset.to;
  const text = String(input && input.value || '').trim();
  if (!toId || !text) return;
  S.friendBusy = true;
  try {
    const data = await api('/api/friends/message', { method: 'POST', body: { toId, text } });
    S.friendBusy = false;
    if (S.friendChat && S.friendChat.withId === toId && data.message && !S.friendChat.messages.some(m => m.id === data.message.id)) S.friendChat.messages.push(data.message);
    if (input) input.value = '';
    render();
  } catch (e) { S.friendBusy = false; toast(e.message || '消息发送失败', 'error'); }
}
async function uploadAvatarFile(file) {
  if (!file || !S.user) return;
  if (S.user.guest) { toast('注册并登录账号后才能上传头像', 'error'); return; }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { toast('仅支持 PNG / JPG / WebP 图片', 'error'); return; }
  if (file.size > 1.5 * 1024 * 1024) { toast('头像图片不能超过 1.5 MB', 'error'); return; }
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取头像图片失败'));
      reader.readAsDataURL(file);
    });
    const data = await api('/api/profile/avatar', { method: 'POST', body: { dataUrl } });
    if (data.state) applyState(data.state);
    toast('头像已更新', 'success');
  } catch (e) { toast(e.message || '上传头像失败', 'error'); }
}
function stopSpectatePolling() {
  if (spectatePollTimer) { clearInterval(spectatePollTimer); spectatePollTimer = null; }
  spectatePollBusy = false;
}
function startSpectatePolling() {
  if (spectatePollTimer) return;
  spectatePollTimer = setInterval(async () => {
    const sp = S.spectate;
    if (!sp || S.view !== 'spectate' || spectatePollBusy) return;
    spectatePollBusy = true;
    try {
      const data = await api('/api/friends/spectate?friendId=' + encodeURIComponent(sp.friendId));
      if (S.spectate !== sp) return;
      const changed = !sp.game || data.game.version !== sp.game.version || !!data.game.ended !== !!sp.game.ended;
      sp.game = data.game; sp.friend = data.friend; sp.error = '';
      if (changed && S.view === 'spectate') render();
    } catch (e) {
      if (S.spectate !== sp) return;
      sp.error = e.message || '好友当前已离开对局';
      stopSpectatePolling();
      if (S.view === 'spectate') render();
    } finally { spectatePollBusy = false; }
  }, 900);
}
async function openSpectate(friendId) {
  if (!S.user || S.user.guest) { toast('注册并登录账号后才能观战好友', 'error'); return; }
  if (S.room || S.game) { toast('请先结束当前对局再观战', 'error'); return; }
  if (!friendId) return;
  try {
    const data = await api('/api/friends/spectate?friendId=' + encodeURIComponent(friendId));
    stopSpectatePolling();
    S.spectate = { friendId, friend: data.friend, game: data.game, error: '' };
    S.navExpanded = false;
    S.view = determineView();
    render();
  } catch (e) { toast(e.message || '暂时无法观战这位好友', 'error'); }
}
function spectatorPlayerHtml(p, game) {
  const h = heroOf(p.heroId), civ = civOf(p.civ);
  const equips = Object.values(p.equips || {}).map(inst => inst && cardOf(inst.id).name).filter(Boolean);
  const role = p.role ? ((ROLE_META[p.role] && ROLE_META[p.role].name) || p.role) : '';
  return `<div class="panel-card spectator-player ${!p.alive ? 'dead' : ''} ${!game.ended && game.turnPlayerId === p.id ? 'current' : ''}">
    <img class="spectator-portrait" src="${esc(h.avatar)}" alt="${esc(h.name)}">
    <div class="spectator-info">
      <div class="spectator-name"><b>${esc(p.name)}</b><span>${esc(civ.name)} · ${esc(h.name)}</span>${role ? `<span class="chip gold">${esc(role)}</span>` : ''}${!p.alive ? '<span class="chip danger">已出局</span>' : ''}</div>
      <div class="spectator-hp">${hpGemsHtml(p)}<span>${Math.max(0, p.hp)}/${p.maxHp}</span><span class="chip">手牌 ${Number(p.handCount) || 0}</span>${p.armor ? `<span class="chip">护甲 ${p.armor}</span>` : ''}${p.shield ? `<span class="chip">护盾 ${p.shield}</span>` : ''}${p.resource != null ? `<span class="chip gold">${esc(civ.resourceIcon || '')} ${Number(p.resource) || 0}</span>` : ''}</div>
      <div class="spectator-equips">${equips.length ? equips.map(name => `<span class="chip">${esc(name)}</span>`).join('') : '<span class="muted">无装备</span>'}</div>
    </div>
  </div>`;
}
function viewSpectate() {
  const sp = S.spectate;
  if (!sp || !sp.game) return shellHtml('friends', '<div class="empty-note">没有正在观战的对局。</div>');
  const game = sp.game;
  const current = (game.players || []).find(p => p.id === game.turnPlayerId);
  const logs = Array.isArray(game.log) ? game.log.slice(-40) : [];
  const content = `<div class="page-head">
    <div><h1>观战 · ${esc((sp.friend && sp.friend.username) || '好友')}</h1><p>只读观战：仅显示公开的体力、装备、手牌数量与战报，不显示选手手牌；观战者不能出牌、互动或发送对局消息，也不会改变选手的房间与对局。</p></div>
    <button type="button" class="btn btn-ghost" data-act="leave-spectate">← 返回好友列表</button>
  </div>
  ${sp.error ? `<div class="panel-card spectate-error">${esc(sp.error)}</div>` : ''}
  <div class="panel-card spectate-bar">
    <span class="chip gold">${esc(modeName(game.mode || '1v1'))}</span>
    <span class="chip">${game.ended ? '对局结束' : `第 ${Number(game.round) || 0} 轮 · ${esc(phaseName(game))}`}</span>
    <span class="chip">当前回合：${esc(current ? current.name : '—')}</span>
    <span class="chip purple">只读 · 不可干扰选手</span>
    ${game.ended ? '<span class="chip jade">已结束</span>' : '<span class="chip jade">实时观战 · 自动刷新</span>'}
  </div>
  <div class="spectator-grid">${(game.players || []).map(p => spectatorPlayerHtml(p, game)).join('')}</div>
  <div class="panel-card spectator-log"><h3>战报</h3><div class="spectator-log-list">${logs.length ? logFeedHtml(logs) : '<div class="empty-note">等待对局开始。</div>'}</div></div>`;
  return shellHtml('friends', content);
}
function viewLobby() {
  const u = S.user || {};
  const identityUnlocked = identityModeUnlocked();
  const rooms = S.lobby;
  const content = `
    <div class="page-head">
      <div><h1>联机大厅</h1><p>创建房间或输入房间号加入，与朋友实时对战。1v1 为 2 名真人；2v2 为 4 人并可由房主补陪练 AI；主公身份局默认 5 人，房主可调整身份配比和人数（2–10 人）；超过 2 人时也可由房主补陪练 AI。陪练 AI 不致命、对真人全局最多 2 点伤害。1v1 只匹配真人。</p></div>
      <div class="flex gap8 wrap"><button type="button" class="btn" data-act="nav" data-view="friends">👥 好友</button><button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button></div>
    </div>
    ${lanBannerHtml()}
    <div class="lobby-grid">
      <div>
        ${u.guest ? '<div class="guest-lock">你正在以游客身份游览。联机大厅需要注册并登录账号后才能创建或加入房间。</div>' : ''}
        <div class="panel-card lobby-panel">
          <h3>创建房间</h3>
          <div class="field"><label for="lobby-mode">对局模式</label><select id="lobby-mode" data-preserve><option value="1v1">1v1 · 单挑（2 名真人）</option><option value="2v2">2v2 · 组队（4 席，房内可补 AI）</option><option value="lord" ${!identityUnlocked ? 'disabled' : ''}>${identityUnlocked ? '主公 · 身份局（默认 5 席，可调配比 / AI）' : '🔒 主公 · 身份局（完成 2 人新手教学后解锁）'}</option></select></div>
          ${!identityUnlocked ? '<p class="identity-lock-inline">🔒 身份局需要先完成 2 人新手教学；点击上方「新手教程」即可开始。</p>' : ''}
          <div class="field"><label for="lobby-name">房间名称</label><input id="lobby-name" data-preserve type="text" maxlength="24" placeholder="例如：时空牌局"></div>
          <button type="button" class="btn btn-gold btn-wide" data-act="room-create" ${u.guest ? 'disabled' : ''}>＋ 创建房间</button>
        </div>
        <div class="panel-card lobby-panel">
          <h3>使用房间号加入</h3>
          <form data-form="join-code" autocomplete="off">
            <div class="quick-code">
              <input id="join-code" data-preserve type="text" maxlength="8" placeholder="输入 4 位房间号" style="text-transform:uppercase;letter-spacing:3px;font-family:var(--font-mono)">
              <button type="submit" class="btn btn-purple" ${u.guest ? 'disabled' : ''}>加入</button>
            </div>
          </form>
          <p class="muted" style="font-size:11.5px;line-height:1.65;margin:10px 0 0">房间号不区分大小写。创建后可把房间号发给同一局域网或同一服务器地址上的朋友。</p>
        </div>
        <div class="panel-card lobby-panel">
          <h3>联机说明</h3>
          <ul class="aside-list">
            <li><b>1v1 只匹配真人；2v2 与超过 2 人的主公身份局房主可在空位补陪练 AI。（陪练会开智判断战术，但全局对真人最多造成 2 点伤害，且不会打出致命一击。）</b>1v1 需要 2 名真人；2v2 坐满 4 位（真人或 AI）即可；超过 2 人的主公身份局可让真人或 AI 坐满配置人数（至少 1 名真人）。房主可在等待房调整。</li>
            <li>人数不足时请邀请好友或复制房间号等待真人加入；2v2 与超过 2 人的主公身份局也可由房主补陪练 AI。</li>
            <li>房主可以请出等待中的玩家并开始选将；选将完成后自动开局。刷新页面不会退出房间与对局。</li>
            <li>真人对局不再用 AI 托管玩家。若有人在整回合内超时且本回合还没出过任何牌，其余真人玩家会看到投票界面；赞成票大于其余玩家人数的半数时，该玩家会被请出对局。</li>
          </ul>
        </div>
      </div>
      <div class="panel-card lobby-panel">
        <div class="flex between center gap8 wrap" style="margin-bottom:6px"><h3 style="margin:0">等待中的房间</h3><span class="chip">${rooms.length} 桌</span></div>
        <div class="room-list">
          ${rooms.length ? rooms.map(r => `<div class="room-card">
            <div class="rc-main"><div class="rc-title">${esc(r.name)} <span class="chip ${r.mode === '2v2' ? 'purple' : r.mode === 'lord' ? 'jade' : 'gold'}">${esc(modeName(r.mode))}</span></div><div class="rc-meta">房主 ${esc(r.hostName || '—')} · ${r.ais ? `${r.humans} 真人 + ${r.ais} AI` : `${r.humans}/${r.capacity} 人`} · 房间号 <span class="rc-code">${esc(r.code)}</span></div></div>
            <button type="button" class="btn btn-sm ${r.mode === '2v2' ? 'btn-purple' : r.mode === 'lord' ? 'btn-jade' : 'btn-gold'}" data-act="room-join-by-code" data-code="${esc(r.code)}" ${u.guest || (r.mode === 'lord' && !identityUnlocked) || r.openSeats === 0 ? 'disabled' : ''} title="${r.openSeats === 0 ? '房间已满（房主可移除 AI 后再加入）' : (r.mode === 'lord' && !identityUnlocked ? '先完成 2 人新手教学，再解锁身份局' : '')}">${r.mode === 'lord' && !identityUnlocked ? '🔒 需完成教程' : (r.openSeats === 0 ? '已满' : '加入')}</button>
          </div>`).join('') : '<div class="empty-note">暂时没有等待中的房间。<br>创建一个房间，或让朋友先开一桌吧。</div>'}
        </div>
      </div>
    </div>`;
  return shellHtml('lobby', content);
}
async function submitJoinCode(form) {
  const input = form.querySelector('#join-code');
  const code = (input ? input.value : '').trim().toUpperCase();
  if (!code) { toast('请输入房间号', 'error'); return; }
  await joinRoom(code);
}
async function joinRoom(code) {
  if (S.user && S.user.guest) { toast('联机需要注册并登录账号', 'error'); return; }
  if (S.busy) return;
  S.busy = true;
  try {
    const data = await api('/api/rooms/join', { method: 'POST', body: { code } });
    applyState(data.state);
    toast('已加入房间', 'success');
  } catch (e) { toast(e.message || '加入房间失败', 'error'); }
  finally { S.busy = false; }
}

// ------------------------------------------------------------------ room
function ensureRoomPick(room) {
  const seat = room.seats.find(s => s.isYou);
  if (!S.roomPick || S.roomPick.roomCode !== room.code) {
    const civ = (seat && seat.pick && seat.pick.civ) || (S.user && S.user.starterCiv) || 'cn';
    S.roomPick = { roomCode: room.code, civ, heroId: seat && seat.pick ? seat.pick.heroId : null, deckId: seat && seat.pick ? seat.pick.deckId || null : null };
  }
  if (!C.civs[S.roomPick.civ]) S.roomPick.civ = 'cn';
  const hs = C.heroesList.filter(h => h.civ === S.roomPick.civ);
  if (!hs.some(h => h.id === S.roomPick.heroId)) S.roomPick.heroId = hs[0] ? hs[0].id : null;
  const roomDeck = S.roomPick.deckId ? deckById(S.roomPick.deckId) : null;
  if (S.roomPick.deckId && (!roomDeck || roomDeck.civ !== S.roomPick.civ)) S.roomPick.deckId = null;
}
function viewRoom() {
  const room = S.room; if (!room) return '';
  ensureRoomPick(room);
  const capacity = room.capacity;
  const lordRoom = room.mode === 'lord';
  const isHost = room.isHost;
  const draft = room.status === 'draft';
  const roleCfg = lordRoom ? normalizeSetupRoleConfig(room.roleConfig || {}) : null;
  const roleTotal = roleCfg ? roleConfigTotal(roleCfg) : 0;
  const canEditRoles = lordRoom && isHost && !draft;
  const humans = room.seats.filter(s => s.userId && !s.isAI).length;
  const hasAI = room.seats.some(s => s.isAI);
  const filled = room.seats.every(s => s.occupied);
  const allHumans = filled && !hasAI;
  const emptySeats = room.seats.filter(s => !s.occupied).length;
  const mySeat = room.seats.find(s => s.isYou);
  const aiCount = room.seats.filter(s => s.isAI).length;
  const aiFillMode = room.mode === '2v2' || (room.mode === 'lord' && room.seats.length > 2);
  const canAddAI = isHost && aiFillMode && !draft && emptySeats > 0;
  const canStart = isHost && filled && (hasAI ? (aiFillMode && humans >= 1) : humans >= 2);
  const content = `
    <div class="room-wrap">
      <div class="room-head">
        <div class="room-title"><h1>${esc(room.name)}</h1><span class="chip ${room.mode === '2v2' ? 'purple' : room.mode === 'lord' ? 'jade' : 'gold'}">${esc(modeName(room.mode))}</span><span class="room-code-big" data-act="copy-code" data-code="${esc(room.code)}" title="点击复制房间号">${esc(room.code)}</span><span class="chip ${draft ? 'gold' : ''}">${draft ? '选将阶段' : '等待玩家'}</span></div>
        <div class="flex gap8 wrap"><button type="button" class="btn btn-ghost" data-act="room-leave">← 离开房间</button><button type="button" class="btn btn-jade" data-act="open-lan-invite" data-code="${esc(room.code)}">局域网 / 扫码邀请</button><button type="button" class="btn btn-purple" data-act="room-invite" data-code="${esc(room.code)}">复制房间号邀请好友</button></div>
      </div>
      ${draft ? `<div class="panel-card draft-box">
        <div class="draft-head"><div><h3>选择你的文明与武将</h3><p>${mySeat && mySeat.pick ? '你已锁定武将，等待其他玩家选择…' : '所有玩家选择完成后自动开局。六大文明各 3 名武将。'}</p></div>${isHost ? `<button type="button" class="btn btn-sm" data-act="room-cancel-draft">取消选将，返回房间</button>` : ''}</div>
        ${mySeat && mySeat.pick ? `<div class="draft-locked"><img src="${esc(heroOf(mySeat.pick.heroId).avatar)}" alt=""><div><b>${esc(heroOf(mySeat.pick.heroId).name)}</b><span>${esc(civOf(mySeat.pick.civ).name)} · ${esc(heroOf(mySeat.pick.heroId).title)} · 已锁定</span></div><span class="chip jade">等待其他玩家选择…</span></div>` : `<div class="civ-select-grid" style="max-width:760px">
            <button type="button" class="civ-card ${S.roomPick.civ === 'cn' ? 'selected' : ''}" data-act="roompick-civ" data-civ="cn"><span class="cc-check">✓</span><span class="cc-emblem">☯</span><b>古华夏</b><small>机关、护甲与攻击距离</small></button>
            <button type="button" class="civ-card eg ${S.roomPick.civ === 'eg' ? 'selected' : ''}" data-act="roompick-civ" data-civ="eg"><span class="cc-check">✓</span><span class="cc-emblem">☥</span><b>古埃及</b><small>祭祀、木乃伊与审判</small></button>
            <button type="button" class="civ-card ind ${S.roomPick.civ === 'ind' ? 'selected' : ''}" data-act="roompick-civ" data-civ="ind"><span class="cc-check">✓</span><span class="cc-emblem">⚙</span><b>工业</b><small>蒸汽、机械造物与颜色判定</small></button>
            <button type="button" class="civ-card tide ${S.roomPick.civ === 'tide' ? 'selected' : ''}" data-act="roompick-civ" data-civ="tide"><span class="cc-check">✓</span><span class="cc-emblem">◈</span><b>汐渊</b><small>潮汐涨落、洋流与深海虚影</small></button>
            <button type="button" class="civ-card chrono ${S.roomPick.civ === 'chrono' ? 'selected' : ''}" data-act="roompick-civ" data-civ="chrono"><span class="cc-check">✓</span><span class="cc-emblem">⧗</span><b>巡刻者</b><small>刻痕、封时流时与时墟虚影</small></button>
            <button type="button" class="civ-card ember ${S.roomPick.civ === 'ember' ? 'selected' : ''}" data-act="roompick-civ" data-civ="ember"><span class="cc-check">✓</span><span class="cc-emblem">🔥</span><b>余烬国度</b><small>焚烧、余烬与烬墟</small></button>
          </div>
          <div class="hero-pick-grid" style="max-width:900px;margin-top:4px">${C.heroesList.filter(h => h.civ === S.roomPick.civ).map(h => heroPickCardHtml(h, h.id === S.roomPick.heroId, 'roompick-hero')).join('')}</div>
          <div class="option-row deck-setup-row"><span class="opt-label">出战卡组</span><select id="room-deck-select" class="deck-select">${deckOptionsHtml(S.roomPick.deckId, S.roomPick.civ)}</select><button type="button" class="btn btn-sm" data-act="room-recommend-deck">✦ 一键推荐</button><span class="muted" style="font-size:11.5px">可选用自己的卡组；不选则使用当前文明标准牌组。</span></div>
          <div class="draft-actions"><button type="button" class="btn btn-gold btn-lg" data-act="roompick-confirm" ${!S.roomPick.heroId || S.busy ? 'disabled' : ''}>锁定 ${esc(heroOf(S.roomPick.heroId).name)} · ${esc(civOf(S.roomPick.civ).short)}</button><span class="muted" style="font-size:12px">锁定后不可更改，直到本局结束。</span></div>`}
      </div>` : ''}
      <div class="room-panels">
        <div>
          <div class="seat-grid">
            ${room.seats.map((s, i) => {
              const team = room.mode === '2v2' ? (i % 2 === 0 ? 'A' : 'B') : (i === 0 ? 'A' : 'B');
              if (!s.occupied) return `<div class="seat-card empty"><div style="font-family:var(--font-title);font-size:20px;color:var(--faint);letter-spacing:2px">${i + 1} 号位</div><div>${draft ? '等待玩家' : (aiFillMode ? '等待真人 / 可补 AI' : '等待真人加入…')}</div>${!draft ? `<div class="muted" style="font-size:11px;margin-top:6px">${aiFillMode ? (canAddAI ? `<button type="button" class="btn btn-sm btn-purple" data-act="room-fill-ai" data-seat="${i}">${room.mode === '2v2' ? '🤖 补 AI 到 ' + team + ' 队' : '🤖 补 AI 到此位'}</button>` : '等待真人加入…') : '1v1 只匹配真人'}</div>` : ''}</div>`;
              const hp = s.pick ? heroOf(s.pick.heroId) : null;
              return `<div class="seat-card ${lordRoom ? '' : (team === 'A' ? 'team-a' : 'team-b')} ${s.isYou ? 'you' : ''} ${s.pick ? 'ready' : ''}">
                <div class="sc-top"><span class="sc-seat">${i + 1} 号位${lordRoom ? ' · 身份随机（暗牌）' : ` · 队伍 ${team}`}</span>${s.isHost ? '<span class="chip gold">房主</span>' : ''}${s.isYou ? '<span class="chip jade">你</span>' : ''}${s.isAI ? `<span class="chip">${s.aiDifficulty === 'expert' ? '陪练 AI' : s.aiDifficulty === 'hard' ? '困难 AI' : s.aiDifficulty === 'easy' ? '简单 AI' : s.aiDifficulty === 'normal' ? '普通 AI' : 'AI'}</span>` : ''}${!s.isAI && !s.connected ? '<span class="chip danger">重连中</span>' : ''}</div>
                ${s.userId && !s.isAI ? `<button type="button" class="sc-name profile-link" data-act="open-profile" data-uid="${esc(s.userId)}" title="查看 ${esc(s.name || '')} 的主页">${esc(s.name || '—')}</button>` : `<div class="sc-name">${esc(s.name || '—')}</div>`}
                ${hp ? `<div class="sc-pick"><img src="${esc(hp.avatar)}" alt=""><span>${esc(civOf(s.pick.civ).name)} · ${esc(hp.name)}${s.pick.deckName ? `<br><small class="sc-deck-name">${esc(s.pick.deckName)}</small>` : ''}<br>${draft ? (s.pick ? '已锁定' : '选将中…') : '已就绪'}</span></div>` : `<div class="sc-tags">${s.isAI ? '<span class="chip">自动选将</span>' : '<span class="chip">等待选将</span>'}</div>`}
                ${isHost && !draft && (s.isAI || (!s.isYou && s.occupied)) ? `<div class="sc-actions">${s.isAI ? `<button type="button" class="btn btn-sm btn-ghost" data-act="room-kick" data-seat="${i}">移除 AI</button>` : `<button type="button" class="btn btn-sm btn-danger" data-act="room-kick" data-seat="${i}">请出</button>`}</div>` : ''}
              </div>`;
            }).join('')}
          </div>
          ${lordRoom ? `<div class="panel-card room-role-card" style="padding:14px 16px;margin-top:14px">
            <div class="flex between center wrap gap8">
              <div><b style="color:#f2e4c7;font-size:14px">身份配比</b><div class="muted" style="font-size:12px;margin-top:4px">${esc(roleConfigText(roleCfg))}${roleTotal ? ` · 共 ${roleTotal} 人` : ''}${canEditRoles ? ' · 房主可调整，座位数会同步变化' : ' · 房主在等待房间中调整'}</div></div>
              ${canEditRoles ? `<div class="role-config-grid">
                ${[['loyalist', '忠臣', roleCfg.loyalist], ['rebel', '反贼', roleCfg.rebel], ['renegade', '内奸', roleCfg.renegade]].map(([key, label, value]) => `<span class="role-count ${key}"><span>${label}</span><button type="button" data-act="room-role" data-role="${key}" data-delta="-1" ${roomRoleAdjustAllowed(room, roleCfg, key, -1) ? '' : 'disabled'}>−</button><b>${value}</b><button type="button" data-act="room-role" data-role="${key}" data-delta="1" ${roomRoleAdjustAllowed(room, roleCfg, key, 1) ? '' : 'disabled'}>+</button></span>`).join('')}
              </div>` : ''}
            </div>
          </div>` : ''}
          ${!draft ? `<div class="panel-card" style="padding:16px 18px;margin-top:14px">
            <div class="flex between center wrap gap8">
              <div><b style="color:#f2e4c7;font-size:14px">房主操作</b><div class="muted" style="font-size:12px;margin-top:4px">${isHost ? (hasAI ? (aiFillMode ? (filled ? `已有 ${aiCount} 个陪练 AI 补位、${humans} 名真人；席位已满，可以开始选将。` : `已有 ${aiCount} 个陪练 AI 补位、${humans} 名真人；空位可继续补 AI，也可等真人加入。`) : '1v1 只匹配真人，请移除 AI 座位。') : (aiFillMode ? (filled ? `${room.mode === 'lord' ? '主公局' : '2v2'} 已满：可以开始选将。` : `${room.mode === 'lord' ? '主公局' : '2v2'} 还有 ${emptySeats} 个空位：可等真人，或点空位 / 下方按钮补陪练 AI。`) : (allHumans ? (humans >= 2 ? '所有座位已由真人就绪，可以开始选将。' : '联机至少需要 2 名真人玩家，请等待朋友加入。') : `还有 ${emptySeats} 个空位：请等待真人玩家加入。`))) : '等待房主邀请真人或补 AI 后开始选将。'}</div></div>
              <div class="flex gap8 wrap">
                
                ${isHost && aiFillMode && !draft && emptySeats > 0 ? `<button type="button" class="btn btn-purple" data-act="room-fill-ai" data-seat="">🤖 补 1 个陪练 AI</button>` : ''}
                ${isHost ? `<button type="button" class="btn btn-gold" data-act="room-start" ${!canStart || S.busy ? 'disabled' : ''}>开始选将 →</button>` : `<span class="chip"><span class="spinner" style="display:inline-block;width:10px;height:10px;border:2px solid rgba(231,192,122,.3);border-top-color:var(--gold);border-radius:50%;vertical-align:-1px;margin-right:5px"></span>等待房主开始</span>`}
              </div>
            </div>
            <div class="muted" style="font-size:11.5px;margin-top:10px;line-height:1.6">1v1 只匹配真人；2v2 组队房与超过 2 人的主公身份局均可由房主点「AI 补位」加入陪练 AI（2v2 优先补同队队友；陪练会开智，但全局对真人最多造成 2 点伤害且不致命）。AI 入座后仍可「移除 AI」换真人；空位全部补齐后即可开始选将。</div>
          </div>` : ''}
        </div>
        <div class="panel-card room-chat">
          <h3>自由评论 <small>输入文字发送</small>${chatUnreadBadgeHtml(S.roomUnread, { id: 'room-chat-unread', cls: 'room-chat-unread-badge' })}</h3>
          <div class="chat-log" id="room-chat-log">${chatMessagesHtml(room.chat || [], S.user ? S.user.id : null)}</div>
          <form class="chat-form" data-form="chat" data-context="room">
            ${chatRecipientsHtml('room')}
            <input id="room-chat-input" data-preserve type="text" maxlength="120" placeholder="说点什么…" autocomplete="off">
            <button type="submit" class="btn btn-gold">发送</button>
          </form>
          <p class="muted" style="font-size:11px;line-height:1.6;margin:8px 0 0">房间和对局都可以自由输入评论，每条最多 120 字，冷却 2.5 秒。</p>
          <div class="room-loadout-line"><span>携带随从：${esc(S.user && S.user.showcase && S.user.showcase.follower ? ((followerOf(S.user.showcase.follower) || {}).name || '已选择') : '未选择')}</span><button type="button" class="btn btn-sm" data-act="open-follower-picker">更换</button></div>
        </div>
      </div>
    </div>`;
  return shellHtml('lobby', content, true);
}
function chatRecipientsHtml(context) {
  const myId = context === 'room' ? (S.user && S.user.id) : (S.game && S.game.viewerId);
  let targets = [];
  if (context === 'room') targets = ((S.room && S.room.seats) || []).filter(s => s.userId && !s.isAI && s.userId !== myId).map(s => ({ value: s.userId, label: s.name || '真人玩家' }));
  else if (S.game) targets = (S.game.players || []).filter(p => !p.isAI && p.id !== myId).map(p => ({ value: p.id, label: p.name || '真人玩家' }));
  const id = context === 'room' ? 'room-chat-to' : 'game-chat-to';
  if (!targets.length) return `<select class="chat-to" id="${id}" data-chat-to aria-label="评论发送对象" title="暂无其他真人可私聊" disabled><option value="">公开评论 · 所有人可见（暂无其他真人可私聊）</option></select>`;
  return `<select class="chat-to" id="${id}" data-preserve data-chat-to aria-label="评论发送对象" title="默认公开；选择真人后仅对方和你可见"><option value="">公开评论 · 所有人可见</option>${targets.map(t => `<option value="${esc(t.value)}">私聊 · ${esc(t.label)}（仅对方可见）</option>`).join('')}</select>`;
}
function chatMessagesHtml(chat, myId) {
  if (!chat || !chat.length) return '<div class="empty-note" style="margin:auto">还没有评论，来说一句吧。</div>';
  return chat.map(m => { const mine = m.from === myId; const isPrivate = !!m.toId; const privateTag = isPrivate ? `<span class="cm-private">${mine ? `私聊 → ${esc(m.toName || '对方')}` : '私聊 · 仅你可见'}</span>` : ''; return `<div class="chat-msg ${mine ? 'me' : ''} ${m.emoji ? 'emoji-only' : ''} ${isPrivate ? 'is-private' : ''}">${privateTag}<span class="cm-name">${esc(m.name)}</span>${esc(m.text)}<span class="cm-time">${fmtTime(m.ts)}</span></div>`; }).join('');
}

async function createRoom() {
  if (S.user && S.user.guest) { toast('联机需要注册并登录账号', 'error'); return; }
  if (S.busy) return;
  const mode = ($('#lobby-mode') || {}).value || '1v1';
  if (mode === 'lord' && !identityModeUnlocked()) {
    toast('先完成 2 人新手教学，再解锁身份局', 'error');
    return;
  }
  const name = (($('#lobby-name') || {}).value || '').trim() || '时空牌局';
  S.busy = true;
  try {
    const data = await api('/api/rooms/create', { method: 'POST', body: { mode, name } });
    applyState(data.state);
    toast('房间创建成功，复制房间号邀请好友吧', 'success');
  } catch (e) { toast(e.message || '创建房间失败', 'error'); }
  finally { S.busy = false; }
}
async function roomAction(path, body, okMsg) {
  if (S.busy) return;
  S.busy = true;
  try {
    const data = await api(path, { method: 'POST', body: body || {} });
    if (data.state) applyState(data.state);
    if (okMsg) toast(okMsg, 'success');
  } catch (e) { toast(e.message || '操作失败', 'error'); }
  finally { S.busy = false; }
}

// ------------------------------------------------------------------ collection shop / showcase
function pctText(rate) {
  const v = Number(rate) * 100;
  if (!Number.isFinite(v)) return '0%';
  if (Math.abs(v - Math.round(v)) < 1e-6) return Math.round(v) + '%';
  if (v >= 1) return Number(v.toFixed(1)) + '%';
  return Number(v.toFixed(2)) + '%';
}
function shopCoinLine(coins) {
  return `<span class="shop-coin-pill" title="正式对局胜利 +${(C.shop && C.shop.coins && C.shop.coins.win) || 100} 金币">🪙 <b>${Number(coins) || 0}</b></span>`;
}
function shopTabsHtml(tab) {
  const tabs = [['draw', '抽卡 / 随从'], ['collection', '我的收藏'], ['showcase', '展柜与携带']];
  return `<div class="shop-tabs">${tabs.map(([k, label]) => `<button type="button" class="shop-tab ${tab === k ? 'active' : ''}" data-act="shop-tab" data-tab="${k}">${label}</button>`).join('')}</div>`;
}
function gachaCardPanelHtml(u) {
  const cfg = C.shop.card, qs = C.cardQualities, heroCount = C.heroesList.length;
  const miss = 1 - qs.reduce((s, q) => s + q.rate, 0);
  const disabled = S.busy || (Number(u.coins) || 0) < cfg.cost;
  const tiers = qs.map(q => `<span class="rate-dot quality-${q.id}">${esc(q.name)} ${pctText(q.rate)}</span>`).join('');
  const specifics = qs.map(q => `${esc(q.name)}单张 ${pctText(q.rate / heroCount)}`).join(' · ');
  return `<div class="gacha-panel card-gacha">
    <div class="gacha-ribbon">角色卡 · 低概率</div>
    <div class="gacha-head"><div><h3>${esc(cfg.name)}</h3><p>十五名角色的普 / 银 / 金三档收藏卡；每一档都可以在收藏中查看。</p></div><div class="gacha-cost">🪙 ${cfg.cost}<small>/次</small></div></div>
    <div class="gacha-showcase">${C.heroesList.slice(0, 3).map(h => `<div class="gacha-hero-card"><img src="${esc(h.img)}" alt="${esc(h.name)}"><span>${esc(h.name)}</span></div>`).join('')}<span class="gacha-more">+ ${C.heroesList.length - 3} 名角色</span></div>
    <div class="gacha-rates"><span class="rate-dot quality-bronze">${esc(qs[0].name)} ${pctText(qs[0].rate)}</span><span class="rate-dot quality-silver">银 ${pctText(qs[1].rate)}</span><span class="rate-dot quality-gold">金 ${pctText(qs[2].rate)}</span><span class="rate-dot miss">金币返还 ${pctText(miss)}</span></div>
    <div class="gacha-fine">单张掉率：${specifics}；未抽中收藏品时随机返还 ${cfg.missRefundMin}–${cfg.missRefundMax} 金币。十连消耗 ${cfg.tenCost} 金币，十连全部落空时保底一张普卡。</div>
    <div class="gacha-actions"><button type="button" class="btn btn-gold" data-act="shop-draw" data-kind="card" data-count="1" ${disabled ? 'disabled' : ''}>单抽 · ${cfg.cost} 金币</button><button type="button" class="btn btn-sm" data-act="shop-draw" data-kind="card" data-count="10" ${disabled || (Number(u.coins) || 0) < cfg.tenCost ? 'disabled' : ''}>十连 · ${cfg.tenCost} 金币</button></div>
  </div>`;
}
function gachaFollowerPanelHtml(u) {
  const cfg = C.shop.follower, tiers = C.followerTiers;
  const countInTier = t => Math.max(1, C.followers.filter(f => f.tier === t).length);
  const miss = 1 - tiers.reduce((s, t) => s + t.rate, 0);
  const pityCost = Math.max(1, Number(cfg.pityCost) || 3000);
  const pitySpent = Math.max(0, Math.min(pityCost, Number(u.followerPitySpent) || 0));
  const pityLeft = Math.max(0, pityCost - pitySpent), pityPct = Math.min(100, Math.round(100 * pitySpent / pityCost));
  const pityText = pitySpent >= pityCost ? '下一抽必出传说及以上，出传说后保底清零。' : `累计已花费 ${pitySpent} / ${pityCost} 金币；再花费 ${pityLeft} 金币内必出传说及以上，出传说后立即清零。`;
  const disabled = S.busy || (Number(u.coins) || 0) < cfg.cost;
  const tierChips = tiers.map(t => `<span class="rate-dot tier-${t.tier}" title="${countInTier(t.tier)} 只，每只约 ${pctText(t.rate / countInTier(t.tier))}">${esc(t.name)} ${pctText(t.rate)} · ${countInTier(t.tier)}只</span>`).join('');
  const perFollower = tiers.map(t => `${esc(t.name)}每只 ${pctText(t.rate / countInTier(t.tier))}`).join(' · ');
  return `<div class="gacha-panel follower-gacha">
    <div class="gacha-ribbon">随从 · 五档 21 只</div>
    <div class="gacha-head"><div><h3>${esc(cfg.name)}</h3><p>普通 6 / 精良 6 / 稀有 4 / 史诗 3 / 传说 2；每只随从都有独立设定与等级对应的待机、走路、坐下、互动动画。</p></div><div class="gacha-cost">🪙 ${cfg.cost}<small>/次</small></div></div>
    <div class="gacha-followers">${C.followers.map(f => `<div class="gacha-follower-mini" title="${safeUrlTitle(f.name + ' · ' + (f.ability || f.desc || ''))}">${followerFigureHtml(f.id, { idle: true, showName: false })}<span>${esc(f.name)}</span><em>${esc(tierOfNumber(f.tier).name)}</em></div>`).join('')}</div>
    <div class="gacha-rates">${tierChips}<span class="rate-dot miss">金币返还 ${pctText(miss)}</span></div>
    <div class="gacha-pity" title="随从盲盒累计花费达到 ${pityCost} 金币后，下一只随从必定为传说及以上；自然抽到传说时立即清零。"><div><b>传说保底</b><span>${pityText}</span></div><div class="gacha-pity-bar"><i style="width:${pityPct}%"></i></div></div>
    <div class="gacha-fine">单只掉率：${perFollower}；未抽中收藏品时随机返还 ${cfg.missRefundMin}–${cfg.missRefundMax} 金币。五连消耗 ${cfg.fiveCost} 金币，五连全部落空时保底一只普通随从。每累计花费 ${pityCost} 金币必出传说及以上，抽到传说后保底清零。</div>
    <div class="gacha-actions"><button type="button" class="btn btn-gold" data-act="shop-draw" data-kind="follower" data-count="1" ${disabled ? 'disabled' : ''}>单抽 · ${cfg.cost} 金币</button><button type="button" class="btn btn-sm" data-act="shop-draw" data-kind="follower" data-count="5" ${disabled || (Number(u.coins) || 0) < cfg.fiveCost ? 'disabled' : ''}>五连 · ${cfg.fiveCost} 金币</button></div>
  </div>`;
}
function viewShop() {
  const u = S.user || {};
  let tab = S.shopUI && S.shopUI.tab ? S.shopUI.tab : 'draw';
  if (!['draw', 'collection', 'showcase'].includes(tab)) tab = 'draw';
  const collection = u.collection || { cards: {}, followers: {} };
  const ownedCardKeys = sortCollectibleKeysByRarity(Object.keys(collection.cards || {}));
  const ownedFollowerIds = sortFollowerIdsByRarity(Object.keys(collection.followers || {}));
  const shot = u.showcase || { cards: [], follower: null };
  const spireClears = Math.max(0, Math.floor(Number(u.spireClears) || 0));
  const cardRows = C.heroesList.map((h, index) => {
    const qualities = C.cardQualities.slice().sort((a, b) => (b.order || 0) - (a.order || 0)).sort((a, b) => {
      const ownedA = collection.cards[collectibleKey(h.id, a.id)] ? 1 : 0;
      const ownedB = collection.cards[collectibleKey(h.id, b.id)] ? 1 : 0;
      if (ownedA !== ownedB) return ownedB - ownedA;
      return (b.order || 0) - (a.order || 0);
    });
    const cells = qualities.map(q => {
      const key = collectibleKey(h.id, q.id);
      const owned = !!collection.cards[key];
      return `<div class="collect-card-cell ${owned ? 'owned' : 'locked'}" data-act="zoom-collectible" data-collectible-key="${esc(key)}" role="button" tabindex="0" title="点击放大查看：${esc(h.name)} · ${esc(q.label || q.name)}" aria-label="${esc(h.name)} · ${esc(q.label || q.name)}，点击放大">${collectibleCardHtml(key, { owned })}</div>`;
    }).join('');
    const ownedCount = C.cardQualities.filter(q => !!collection.cards[collectibleKey(h.id, q.id)]).length;
    return {
      index, ownedCount,
      html: `<div class="collect-hero-row"><div class="chr-hero"><img src="${esc(h.avatar)}" alt=""><b>${esc(h.name)}</b><small>${esc(civOf(h.civ).short)}</small></div><div class="chr-cards">${cells}</div></div>`
    };
  });
  const unlockedCardRows = cardRows.filter(row => row.ownedCount > 0);
  const lockedCardRows = cardRows.filter(row => row.ownedCount === 0);
  const allCardsHtml = [...unlockedCardRows, ...lockedCardRows].map(row => row.html).join('');
  const followerRows = sortFollowerIdsByRarity(C.followers.map(f => f.id)).map(id => {
    const f = followerOf(id) || { id, tier: 1, name: id, desc: '' };
    const tier = tierOfNumber(f.tier);
    const owned = !!collection.followers[f.id];
    const badge = owned ? spireClearBadgeHtml(spireClears, { compact: true, interactive: true }) : '';
    return {
      owned,
      html: `<div class="collect-follower ${owned ? 'owned' : 'locked'}">
      <div class="cf-art${badge ? ' has-spire-badge' : ''}" data-act="open-follower-detail" data-id="${esc(f.id)}" title="点击查看 ${esc(f.name)} 的设定与动作">${followerFigureHtml(f.id, { idle: true, showName: false })}${badge}</div>
      <div class="cf-meta"><b>${esc(f.name)}</b><span class="cf-tier tier-${f.tier}">${esc(tier.name)}</span><span class="cf-desc">${esc(f.desc)}</span><em>${owned ? '已收藏' : '未拥有'}</em></div>
    </div>`
    };
  });
  const unlockedFollowerRows = followerRows.filter(row => row.owned);
  const lockedFollowerRows = followerRows.filter(row => !row.owned);
  const unlockedFollowersHtml = unlockedFollowerRows.map(row => row.html).join('');
  const lockedFollowersHtml = lockedFollowerRows.map(row => row.html).join('');
  const lockedFollowersFold = lockedFollowerRows.length ? `<details class="collection-fold">
    <summary class="collection-fold-head"><span class="fold-copy"><b>未解锁随从</b><small>${lockedFollowerRows.length} 只 · 点击展开</small></span><span class="collection-fold-chevron" aria-hidden="true">⌄</span></summary>
    <div class="collection-fold-body"><div class="collect-follower-grid">${lockedFollowersHtml}</div></div>
  </details>` : '';
  const selectedCards = Array.isArray(shot.cards) ? shot.cards : [];
  const selectedFollower = shot.follower || null;
  const pickCards = ownedCardKeys.length ? ownedCardKeys.map(key => {
    const selected = selectedCards.includes(key);
    return `<button type="button" class="collect-pick ${selected ? 'selected' : ''}" data-act="loadout-card" data-key="${esc(key)}" title="${selected ? '点击从展柜移除' : '点击放入展柜'}">${collectibleCardHtml(key, { cls: 'pick-card' })}${selected ? '<span class="pick-tick">✓</span>' : ''}</button>`;
  }).join('') : '<div class="empty-note">还没有角色卡。去「抽卡 / 随从」抽取，或赢下对局攒金币吧。</div>';
  const pickFollowers = ownedFollowerIds.length ? ownedFollowerIds.map(id => {
    const f = followerOf(id), selected = selectedFollower === id;
    return `<button type="button" class="follower-pick ${selected ? 'selected' : ''}" data-act="loadout-follower" data-id="${esc(id)}" title="${selected ? '当前携带' : '设为携带随从'}">${followerFigureHtml(id, { idle: true, showName: false })}<span>${esc(f ? f.name : id)}</span>${selected ? '<em>携带中</em>' : ''}</button>`;
  }).join('') : '<div class="empty-note">没有可用随从。</div>';
  let body = '';
  if (tab === 'draw') {
    body = `<div class="shop-coins-line">${shopCoinLine(u.coins)}<span>胜利 +${(C.shop && C.shop.coins && C.shop.coins.win) || 100} · 平局 +${(C.shop && C.shop.coins && C.shop.coins.draw) || 15} · 失败 +${(C.shop && C.shop.coins && C.shop.coins.loss) || 5}</span>${u.guest ? '<span class="chip danger">游客收藏仅本次会话有效</span>' : ''}</div>
      <div class="gacha-grid">${gachaCardPanelHtml(u)}${gachaFollowerPanelHtml(u)}</div>
      <div class="panel-card shop-rule-card"><h3>关于收藏与展柜</h3><ul class="aside-list"><li>普 / 银 / 金是同一名角色的三个收藏版本；每张角色卡、每个随从只需要收藏一次，重复抽到会自动转化为金币。</li><li>抽到的收藏会立即进入「我的收藏」。角色卡展示 3 张、随从携带 1 只；在「展柜与携带」里可以随时更换。</li><li>携带随从会出现在对局中你的桌面旁；对手行动时待机，轮到你时可在桌边点「走 / 坐 / 互动」。普通只待机与走路，精良以上解锁坐下与互动，史诗与传说拥有更丰富的多段动作与登场特效。</li></ul></div>`;
  } else if (tab === 'collection') {
    body = `<div class="shop-collection-head"><div><b>角色卡收藏</b><span>${ownedCardKeys.length} / ${C.heroesList.length * C.cardQualities.length}</span></div><div><b>随从收藏</b><span>${ownedFollowerIds.length} / ${C.followers.length}</span></div></div>
      <div class="panel-card collection-panel"><div class="collection-section-title"><h3>角色卡</h3><span>${C.heroesList.length} 名角色 · 已解锁在前 · 未解锁在后 · 宽屏两列</span></div>
        <div class="collect-hero-list">${allCardsHtml}</div>
      </div>
      <div class="panel-card collection-panel"><div class="collection-section-title"><h3>随从</h3><span>${C.followers.length} 只 · 已解锁优先 · 按稀有度从高到低 · 点击查看</span></div>
        ${unlockedFollowersHtml ? `<div class="collect-follower-grid">${unlockedFollowersHtml}</div>` : '<div class="empty-note">还没有解锁的随从；下方可展开查看全部随从。</div>'}
        ${lockedFollowersFold}
      </div>`;
  } else {
    body = `<div class="showcase-editor">
      <div class="panel-card showcase-display-card">
        <div class="collection-section-title"><h3>我的展柜</h3><span>3 张角色卡 + 1 只携带随从（对局中只显示随从）</span></div>
<div class="showcase-display">${showcaseCardsHtml(shot, { emptyLabel: '未选择角色卡' })}${showcaseFollowerHtml(shot, { preview: true, spireClears: u.spireClears, spireInteractive: true })}</div>
        <p class="muted" style="font-size:11.5px;line-height:1.7;margin:12px 0 0">这里同时决定你的主页展柜和进入对局后带在桌边的随从。点击下方拥有的角色卡 / 随从即可更换；修改会立即保存。</p>
      </div>
      <div class="panel-card showcase-picker-card">
        <div class="collection-section-title showcase-pick-title">
          <h3>选择角色卡</h3>
          <span class="showcase-pick-count">已选 ${selectedCards.length} / 3</span>
          <span class="showcase-pick-hint">按稀有度从高到低 · 点击已选中的角色卡可移出展柜</span>
        </div>
        <div class="showcase-pick-grid">${pickCards}</div>
      </div>
      <div class="panel-card showcase-picker-card">
        <div class="collection-section-title"><h3>选择携带随从</h3><span>按稀有度从高到低 · 从已收藏的随从中选 1 只</span></div>
        <div class="follower-pick-grid">${pickFollowers}</div>
      </div>
    </div>`;
  }
  const content = `
    <div class="page-head">
      <div><h1>收藏商店</h1><p>对局胜利获得金币，抽取角色卡与随从；搭配三张角色卡和一只随从，展示在主页并带到对局桌边。</p></div>
      <div class="flex gap8 wrap">${shopCoinLine(u.coins)}<button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button></div>
    </div>
    ${shopTabsHtml(tab)}
    ${body}
  `;
  return shellHtml('shop', content);
}

// ------------------------------------------------------------------ gallery/rules/profile
function viewGallery() {
  const g = S.gallery;
  const kinds = [['all', '全部'], ['attack', '攻击'], ['defense', '防御'], ['heal', '恢复'], ['basic', '基础'], ['trick', '计谋'], ['equip', '装备'], ['event', '事件'], ['resource', '资源'], ['universal', '响应'], ['unit', '随从']];
  let cards = C.cardsList.slice();
  if (g.civ !== 'all') cards = cards.filter(c => c.civ === g.civ);
  if (g.kind !== 'all') cards = cards.filter(c => c.kind === g.kind);
  const content = `
    <div class="page-head">
      <div><h1>卡牌与武将图鉴</h1><p>每张卡牌按像素卡框排布：顶部牌名、居中插画、底部功能摘要。鼠标悬停卡牌查看完整规则；武将可点击查看技能详情。</p></div>
      <button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button>
    </div>
    <div class="filter-row">
      <button type="button" class="filter-chip ${g.tab === 'cards' ? 'active' : ''}" data-act="gallery-tab" data-tab="cards">卡牌（${C.cardsList.length}）</button>
      <button type="button" class="filter-chip ${g.tab === 'heroes' ? 'active' : ''}" data-act="gallery-tab" data-tab="heroes">武将（${C.heroesList.length}）</button>
      <span style="width:1px;height:22px;background:var(--line-soft);margin:0 4px"></span>
      ${g.tab === 'cards' ? galleryCivFilterHtml(g.civ, 'gallery-civ') : ''}
    </div>
    ${g.tab === 'cards' ? `<div class="filter-row" style="margin-top:-8px">${kinds.map(([k, label]) => `<button type="button" class="filter-chip ${g.kind === k ? 'active' : ''}" data-act="gallery-kind" data-kind="${k}">${label}</button>`).join('')}</div>` : ''}
    ${g.tab === 'cards' ? (cards.length ? `<div class="gallery-grid">${cards.map(c => `<div class="gallery-card">${tcardWrapSimple(c.id)}</div>`).join('')}</div>` : '<div class="empty-note">这个筛选条件下没有卡牌。</div>')
      : `<div class="hero-gallery">${C.heroesList.map(h => `<div class="hero-gallery-card" data-act="open-hero" data-hero="${h.id}"><img class="hg-art" src="${esc(h.avatar)}" alt="${esc(h.name)}" loading="lazy"><div class="hg-info"><h3>${esc(h.name)}</h3><div class="hg-title">${esc(civOf(h.civ).name)} · ${esc(h.title)} · ♥ ${h.hp}</div><div class="hg-skills">${h.skills.map(s => `<div class="hg-skill"><b>${esc(s.name)}</b>${esc(s.desc)}</div>`).join('')}</div></div></div>`).join('')}</div>`}
  `;
  return shellHtml('gallery', content);
}
function viewRules() {
  const content = `
    <div class="page-head">
      <div><h1>规则与操作</h1><p>一套统一的底层规则，承载六个文明的特色机制。读完即可上手。</p></div>
      <div class="flex gap8 wrap"><button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button><button type="button" class="btn btn-gold" data-act="open-tutorial">✦ 新手教程</button></div>
    </div>
    <div class="rules-layout">
      <div class="panel-card rules-intro">
        <div><h2>用统一规则，承载不同文明</h2><p>跨时空三国杀采用类似三国杀的回合骨架：准备、判定、摸牌、出牌、弃牌、结束。古华夏、古埃及、工业、汐渊、巡刻者与余烬国度共享基础规则，只在资源、距离、召唤物、判定、刻痕、时间状态与焚烧烬墟等少量关键词上产生差异。每张牌只做一件事，所有卡面都可在图鉴中查看。</p></div>
        <div><div class="rule-flow"><span>准备</span><span>→</span><span>判定</span><span>→</span><span>摸牌</span><span>→</span><span>出牌</span><span>→</span><span>弃牌</span><span>→</span><span>结束</span></div><p style="margin-top:12px;color:#b8c3d5;font-size:12.5px">1v1 击败唯一对手；2v2 与队友协力击败敌方全队；主公身份局默认按 1 主公、1 忠臣、2 反贼、1 内奸的隐藏身份与阵营条件定胜负，单人设置和联机房间都可以自定义身份配比与人数（2–10 人）。</p></div>
      </div>
      ${C.rules.map((r, i) => `<details class="panel-card rules-card" ${i === 0 ? 'open' : ''}><summary>${esc(r.title)}</summary><div class="rule-items">${(r.items || []).map(t => `<p>${esc(t)}</p>`).join('')}</div></details>`).join('')}
      <div class="panel-card" style="padding:18px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div><b style="font-family:var(--font-title);font-size:20px;color:#f0dfbd;letter-spacing:1px">准备好了吗？</b><div class="muted" style="font-size:12.5px;margin-top:4px">先用教程熟悉流程，或直接进入单人征战。</div></div>
        <div class="flex gap8 wrap"><button type="button" class="btn btn-gold" data-act="open-tutorial">新手教程</button><button type="button" class="btn" data-act="nav" data-view="setup">单人征战</button></div>
      </div>
    </div>`;
  return shellHtml('rules', content);
}
function setFeedbackStatus(text, error = false) {
  const el = document.getElementById('feedback-status');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('error', !!error);
}
async function submitFeedback() {
  if (S.busy) return;
  const typeEl = document.getElementById('feedback-type');
  const contactEl = document.getElementById('feedback-contact');
  const messageEl = document.getElementById('feedback-message');
  const button = document.querySelector('[data-act="submit-feedback"]');
  const message = String((messageEl && messageEl.value) || '').trim();
  if (message.length < 2) {
    setFeedbackStatus('请先写下反馈内容。', true);
    if (messageEl) messageEl.focus();
    return;
  }
  if (Array.from(message).length > 1200) {
    setFeedbackStatus('反馈内容最多 1200 个字。', true);
    return;
  }
  S.busy = true;
  if (button) button.disabled = true;
  setFeedbackStatus('正在提交…');
  try {
    const data = await api('/api/feedback', {
      method: 'POST',
      body: {
        type: (typeEl && typeEl.value) || 'other',
        contact: String((contactEl && contactEl.value) || '').trim(),
        message
      }
    });
    if (messageEl) messageEl.value = '';
    if (contactEl) contactEl.value = '';
    if (typeEl) typeEl.value = 'other';
    setFeedbackStatus(data.id ? `反馈已记录（编号 ${data.id}），谢谢！` : '反馈已记录，谢谢！');
    toast('反馈已提交', 'success');
  } catch (e) {
    setFeedbackStatus(e.message || '反馈提交失败，请稍后再试。', true);
    toast(e.message || '反馈提交失败', 'error');
  } finally {
    S.busy = false;
    if (button) button.disabled = false;
  }
}
const ADMIN_FEEDBACK_TYPE_LABELS = { bug: '问题 / Bug', suggestion: '建议', content: '内容 / 平衡', other: '其他' };
function adminFeedbackTypeLabel(type) { return ADMIN_FEEDBACK_TYPE_LABELS[type] || '其他'; }
function ensureAdminData(force = false) {
  if (!S.user || !S.user.admin) return;
  if (S.view !== 'admin' && !force) return;
  if (!S.adminUI) S.adminUI = { tab: 'feedback', loading: false, tried: false, error: '' };
  const ui = S.adminUI;
  if (ui.loading) return;
  if (!force && ui.tried) return;
  ui.tried = true; ui.loading = true; ui.error = '';
  if (S.view === 'admin') render();
  api('/api/admin/overview').then(data => {
    if (!S.user || !S.user.admin) return;
    S.adminData = {
      feedback: Array.isArray(data.feedback) ? data.feedback : [],
      users: Array.isArray(data.users) ? data.users : [],
      hiddenTestCount: Number(data.hiddenTestCount) || 0,
      generatedAt: Number(data.generatedAt) || Date.now()
    };
    ui.error = '';
  }).catch(e => {
    ui.error = e.message || '读取管理员数据失败';
  }).finally(() => {
    ui.loading = false;
    if (S.user && S.user.admin && S.view === 'admin') render();
  });
}
function adminFeedbackCardHtml(f) {
  const contact = f.contact ? `联系方式：${esc(f.contact)}` : '未留联系方式';
  return `<article class="panel-card admin-feedback-card">
    <div class="admin-feedback-head">
      <span class="chip">${esc(adminFeedbackTypeLabel(f.type))}</span>
      <b>${esc(f.username || '未知玩家')}</b>
      ${f.guest ? '<span class="chip">游客</span>' : ''}
      <span class="admin-feedback-id">${esc(f.id || '')}</span>
      <time>${esc(fmtMatchTime(f.at))}</time>
    </div>
    <div class="admin-feedback-contact">${contact}</div>
    <div class="admin-feedback-message">${esc(f.message || '')}</div>
    <div class="admin-feedback-foot"><span>账号 ID：${esc(f.userId || '—')}</span><span>版本 ${esc(f.version || '—')}</span></div>
  </article>`;
}
function adminUserCardHtml(p) {
  const stats = normalizeStats(p.stats || {});
  const games = stats.games || 0;
  const wins = stats.wins || 0;
  const losses = stats.losses || 0;
  const draws = stats.draws || 0;
  const wr = games ? Math.round((wins / games) * 100) : 0;
  const cs = p.collectionSummary || { ownedCards: 0, ownedFollowers: 0 };
  const decks = Array.isArray(p.decks) ? p.decks : [];
  const history = Array.isArray(p.history) ? p.history : [];
  const achievements = Object.keys(p.achievements || {});
  const badges = [
    p.admin ? '<span class="chip gold">管理员</span>' : '<span class="chip">玩家</span>',
    p.guest ? '<span class="chip">游客</span>' : '<span class="chip">注册账号</span>',
    `<span class="chip ${p.online ? 'jade' : ''}">${p.online ? '在线' : '离线'}</span>`,
    p.tutorialDone ? '<span class="chip">教程已完成</span>' : ''
  ].filter(Boolean).join(' ');
  const deckNames = decks.map(d => `${esc(d.name || '未命名卡组')}（${(Array.isArray(d.cards) ? d.cards : []).reduce((n, c) => n + (Number(c && c[1]) || 0), 0)} 张）`).join('、') || '暂无卡组';
  const achNames = achievements.map(id => { const a = achievementOf(id); return esc(a ? a.name : id); }).join('、') || '暂无成就';
  const historyRows = history.map(h => {
    const hero = heroOf(h.heroId);
    const result = h.result === 'win' ? '胜' : (h.result === 'loss' ? '负' : '平');
    const mode = h.mode === 'lord' ? '身份局' : (h.mode === '2v2' ? '2v2' : (h.mode === 'gauntlet' ? '闯关' : '1v1'));
    const role = h.role ? ({ lord: '主公', loyalist: '忠臣', rebel: '反贼', renegade: '内奸' }[h.role] || h.role) : '';
    return `<div class="admin-history-row ${esc(h.result || 'draw')}"><span class="ahr-result">${result}</span><span class="ahr-hero">${esc(hero.name)}</span><span class="ahr-mode">${esc(mode)}${role ? ' · ' + esc(role) : ''}${h.rounds ? ' · ' + (Number(h.rounds) || 0) + ' 轮' : ''}</span><span class="ahr-date">${esc(fmtMatchTime(h.at))}</span></div>`;
  }).join('') || '<div class="empty-note">暂无历史记录</div>';
  const location = [p.roomCode ? `房间 ${p.roomCode}` : '', p.gameId ? `对局 ${p.gameId}` : ''].filter(Boolean).join(' · ') || '无';
  return `<details class="panel-card admin-user-card">
    <summary class="admin-user-summary">
      <span class="admin-user-name"><b>${esc(p.username || '未知玩家')}</b>${badges}</span>
      <span class="admin-user-quick">金币 ${Number(p.coins) || 0} · 对局 ${games} · 胜率 ${wr}%</span>
    </summary>
    <div class="admin-user-body">
      <div class="admin-kv-grid">
        <div class="admin-kv"><span>账号 ID</span><b>${esc(p.id || '—')}</b></div>
        <div class="admin-kv"><span>账号类型</span><b>${p.guest ? '游客会话' : '注册玩家'}${p.admin ? ' · 管理员' : ''}</b></div>
        <div class="admin-kv"><span>金币</span><b>${Number(p.coins) || 0}</b></div>
        <div class="admin-kv"><span>在线状态</span><b>${p.online ? '在线' : '离线'}</b></div>
        <div class="admin-kv"><span>总对局 / 胜 / 负 / 平</span><b>${games} / ${wins} / ${losses} / ${draws}</b></div>
        <div class="admin-kv"><span>胜率 / 平均评分</span><b>${wr}% / ${p.rating != null ? p.rating : '—'}</b></div>
        <div class="admin-kv"><span>角色卡 / 随从</span><b>${Number(cs.ownedCards) || 0} / ${Number(cs.ownedFollowers) || 0}</b></div>
        <div class="admin-kv"><span>卡组 / 成就</span><b>${decks.length} 套 / ${achievements.length} 项</b></div>
        <div class="admin-kv"><span>教程 / 起步文明</span><b>${p.tutorialDone ? '已完成' : '未完成'} / ${p.starterCiv ? esc(civOf(p.starterCiv).name) : '—'}</b></div>
        <div class="admin-kv"><span>当前房间 / 对局</span><b>${esc(location)}</b></div>
        <div class="admin-kv"><span>账号创建</span><b>${esc(p.createdAt ? fmtMatchTime(p.createdAt) : '—')}</b></div>
        <div class="admin-kv"><span>最近对局记录</span><b>${history.length} 条</b></div>
      </div>
      <div class="admin-detail-line"><b>卡组</b><span>${deckNames}</span></div>
      <div class="admin-detail-line"><b>成就</b><span>${achNames}</span></div>
      ${!p.guest ? `<div class="admin-detail-line"><button type="button" class="btn btn-sm" data-act="open-profile" data-uid="${esc(p.id)}">查看玩家主页</button></div>` : ''}
      ${!p.admin ? `<div class="admin-user-actions">
        <label class="admin-coin-edit"><span>修改金币数</span><input type="number" min="0" max="999999999" step="1" inputmode="numeric" value="${Number(p.coins) || 0}" data-admin-coin-input="${esc(p.id)}" aria-label="设置 ${esc(p.username || '玩家')} 的金币数"></label>
        <button type="button" class="btn btn-gold btn-sm" data-act="admin-save-coins" data-uid="${esc(p.id)}" ${S.busy ? 'disabled' : ''}>保存金币</button>
        <button type="button" class="btn btn-danger btn-sm" data-act="admin-delete-user" data-uid="${esc(p.id)}" data-username="${esc(p.username || '玩家')}" ${S.busy ? 'disabled' : ''}>删除账号</button>
      </div><div class="admin-manage-note">删除账号不可恢复，会同时解除好友关系并退出登录；正在联机对局的账号需等对局结束后再删除。</div>` : '<div class="admin-manage-note">管理员账号受保护，不能在这里修改金币或删除。</div>'}
      <div class="admin-history-head"><span>对局历史（共 ${history.length} 条）</span><span>最新在前</span></div>
      <div class="admin-history-list">${historyRows}</div>
      <details class="admin-json-box"><summary>完整账号数据（JSON，不含密码）</summary><pre>${esc(JSON.stringify(p, null, 2))}</pre></details>
    </div>
  </details>`;
}
function viewAdmin() {
  const u = S.user || {};
  if (!u.admin) return shellHtml('home', `<div class="panel-card" style="padding:18px"><div class="empty-note">仅管理员可以查看意见反馈和玩家信息。</div></div>`);
  const ui = S.adminUI || { tab: 'feedback', loading: false, tried: false, error: '' };
  const data = S.adminData;
  const feedback = data && Array.isArray(data.feedback) ? data.feedback.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)) : [];
  const users = data && Array.isArray(data.users) ? data.users.slice() : [];
  const tab = ui.tab === 'users' ? 'users' : 'feedback';
  const registered = users.filter(x => !x.guest).length;
  const guests = users.length - registered;
  const online = users.filter(x => x.online).length;
  const hiddenTestCount = Number(data && data.hiddenTestCount) || 0;
  const rank = x => (x.admin ? 16 : 0) + (!x.guest ? 8 : 0) + (x.online ? 4 : 0);
  users.sort((a, b) => (rank(b) - rank(a)) || ((Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)));
  let body = '';
  if (!data) {
    if (ui.error) {
      body = `<div class="panel-card admin-error"><b>管理员数据读取失败</b><p>${esc(ui.error)}</p><button type="button" class="btn btn-gold btn-sm" data-act="admin-refresh">重新加载</button></div>`;
    } else {
      body = `<div class="panel-card admin-loading"><div class="empty-note">正在读取意见反馈与玩家信息…</div></div>`;
    }
  } else {
    const feedbackHtml = feedback.length ? feedback.map(adminFeedbackCardHtml).join('') : '<div class="empty-note">还没有玩家提交反馈。</div>';
    const usersHtml = users.length ? users.map(adminUserCardHtml).join('') : '<div class="empty-note">还没有玩家账号信息。</div>';
    const hiddenNotice = hiddenTestCount ? `<div class="admin-hidden-note"><span>已自动隐藏 ${hiddenTestCount} 个 AI 测试账号（不显示在玩家信息列表）</span><button type="button" class="btn btn-danger btn-sm" data-act="admin-cleanup-test" ${ui.loading || S.busy ? 'disabled' : ''}>清理 AI 测试号</button></div>` : '';
    const typeCounts = { bug: 0, suggestion: 0, content: 0, other: 0 };
    for (const f of feedback) typeCounts[f.type in typeCounts ? f.type : 'other'] += 1;
    body = `<div class="admin-summary-grid">
      <div class="stat-box"><b>${feedback.length}</b><span>反馈记录</span></div>
      <div class="stat-box"><b>${registered}</b><span>注册玩家</span></div>
      <div class="stat-box"><b>${guests}</b><span>游客会话</span></div>
      <div class="stat-box"><b>${online}</b><span>当前在线</span></div>
    </div>
    ${ui.error ? `<div class="panel-card admin-error"><b>刷新失败</b><p>${esc(ui.error)}</p></div>` : ''}
    <div class="shop-tabs admin-tabs">
      <button type="button" class="shop-tab ${tab === 'feedback' ? 'active' : ''}" data-act="admin-tab" data-tab="feedback">意见反馈 ${feedback.length}</button>
      <button type="button" class="shop-tab ${tab === 'users' ? 'active' : ''}" data-act="admin-tab" data-tab="users">玩家信息 ${users.length}</button>
    </div>
    ${tab === 'feedback' ? `<div class="admin-feedback-meta"><span>问题 / Bug ${typeCounts.bug}</span><span>建议 ${typeCounts.suggestion}</span><span>内容 / 平衡 ${typeCounts.content}</span><span>其他 ${typeCounts.other}</span><span class="admin-refreshed">读取于 ${esc(fmtMatchTime(data.generatedAt))}</span></div>${feedbackHtml}` : `${hiddenNotice}${usersHtml}`}`;
  }
  const content = `<div class="page-head">
    <div><h1>意见反馈</h1><p>管理员后台 · 查看玩家反馈与账号信息；AI 测试账号已自动隐藏，可在玩家信息中修改金币或删除账号。普通玩家不会看到这一栏。</p></div>
    <div class="flex gap8 wrap"><span class="chip">仅管理员可见</span><button type="button" class="btn btn-sm" data-act="admin-refresh" ${ui.loading ? 'disabled' : ''}>↻ ${ui.loading ? '读取中…' : '刷新'}</button></div>
  </div>${body}`;
  return shellHtml('admin', content);
}
function viewAbout() {
  const u = S.user || {};
  const content = `
    <div class="page-head">
      <div><h1>关于本站</h1><p>认识作者、提交意见反馈，以及查看打赏方式。</p></div>
      <button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button>
    </div>
    <div class="about-grid">
      <section class="panel-card about-intro">
        <div class="kick">ABOUT · 跨时空三国杀</div>
        <h2>把不同文明放进同一张牌桌</h2>
        <p>跨时空三国杀是一款把古华夏、古埃及、工业、汐渊与巡刻者放在同一套回合规则下的卡牌对战游戏。这里有 15 名武将、5 套文明牌组、1v1 / 2v2 / 主公身份局、过五关斩六将连续挑战，以及可以慢慢收集的角色卡与随从。</p>
        <p>如果玩得开心，欢迎在下方留下反馈；如果有问题或建议，也可以直接告诉作者。</p>
        <div class="flex gap8 wrap"><span class="chip">版本 ${esc(C.version)}</span><span class="chip">${esc(u.guest ? '游客模式' : '已注册账户')}</span></div>
      </section>
      <section class="panel-card about-section">
        <div class="profile-panel-head"><h3>作者介绍</h3><span class="chip">2 位作者</span></div>
        <div class="author-grid">
          <article class="author-card">
            <img class="author-avatar" src="/assets/ui/author-vc.jpg" alt="肥嘟嘟vc 的头像" loading="lazy">
            <div class="author-info"><h3>肥嘟嘟vc</h3><p>双子&amp;esfj，自由之上，脑洞超大</p></div>
          </article>
          <article class="author-card">
            <img class="author-avatar" src="/assets/ui/author-tiger.jpg" alt="Tigerwu 的头像" loading="lazy">
            <div class="author-info"><h3>Tigerwu</h3><p>游戏界最卡之人</p></div>
          </article>
        </div>
      </section>
      <section class="panel-card about-section" id="about-feedback">
        <div class="profile-panel-head"><h3>意见反馈</h3><span class="chip">给作者留言</span></div>
        <p>遇到卡牌或界面问题，或者对玩法、平衡、内容有任何建议，都可以在这里告诉作者。反馈会保存在服务器上供作者查看，不会公开展示；请不要填写密码等敏感信息。</p>
        <div class="feedback-form">
          <div class="field"><label for="feedback-type">反馈类型</label><select id="feedback-type"><option value="bug">问题 / Bug</option><option value="suggestion">建议</option><option value="content">内容 / 平衡</option><option value="other">其他</option></select></div>
          <div class="field"><label for="feedback-contact">联系方式（可选）</label><input id="feedback-contact" type="text" maxlength="80" placeholder="QQ / 微信 / 邮箱，方便作者回复" autocomplete="off"></div>
          <div class="field"><label for="feedback-message">反馈内容</label><textarea id="feedback-message" rows="5" maxlength="1200" placeholder="请描述发生了什么、在哪个页面、能否复现……"></textarea></div>
          <div class="feedback-actions"><button type="button" class="btn btn-gold" data-act="submit-feedback">提交反馈</button><span id="feedback-status" class="feedback-status"></span></div>
        </div>
      </section>
      <section class="panel-card about-section about-donation">
        <div class="profile-panel-head"><h3>给作者的打赏</h3><span class="chip">完全自愿</span></div>
        <div class="about-donation-grid">
          <div>
            <p>如果愿意支持作者，可以查看下方的赞赏码。是否支持完全由你决定；不打赏也可以完整游玩全部内容。</p>
            <div class="appreciation-note">赞赏不会解锁游戏内容、金币、概率或任何对局优势，也不会影响对局与奖励。页面不会自动弹窗，或在游玩过程中提醒你赞赏。</div>
          </div>
          <div class="appreciation-qr-wrap"><img class="appreciation-qr" src="/assets/ui/appreciation.jpg" alt="作者赞赏码"></div>
        </div>
        <div class="appreciation-caption">图片为作者提供的赞赏码，仅作展示；是否支持完全由你决定。</div>
      </section>
    </div>`;
  return shellHtml('about', content);
}
function ratingTier(score) {
  if (score === null || score === undefined || score === '' || !Number.isFinite(Number(score))) {
    return { key: 'none', short: '—', name: '暂无评分' };
  }
  const n = Number(score);
  if (n >= 90) return { key: 's', short: 'S', name: 'S · 时空统帅' };
  if (n >= 80) return { key: 'a', short: 'A', name: 'A · 一代名将' };
  if (n >= 68) return { key: 'b', short: 'B', name: 'B · 沙场宿将' };
  if (n >= 55) return { key: 'c', short: 'C', name: 'C · 新锐战将' };
  return { key: 'd', short: 'D', name: 'D · 初入战场' };
}
function normalizeStats(raw) {
  const s = raw || {};
  const num = key => Number(s[key]) || 0;
  return {
    games: num('games'), wins: num('wins'), losses: num('losses'), draws: num('draws'),
    ratingSum: num('ratingSum'), ratingCount: num('ratingCount'),
    starSum: num('starSum'), starCount: num('starCount'), threeStarGames: num('threeStarGames'),
    damageDealt: num('damageDealt'), damageTaken: num('damageTaken'), maxHit: num('maxHit'), healing: num('healing'),
    cardsPlayed: num('cardsPlayed'), skillsUsed: num('skillsUsed'), kills: num('kills'),
    defenses: num('defenses'), mummiesSummoned: num('mummiesSummoned'), resourcesGained: num('resourcesGained'), rounds: num('rounds'),
    tomatoesThrown: num('tomatoesThrown'), tomatoesReceived: num('tomatoesReceived'), eggsThrown: num('eggsThrown'), eggsReceived: num('eggsReceived')
  };
}
function bestDeckInfo(u) {
  const byCiv = (u && u.byCiv) || {};
  let best = null;
  for (const id of Object.keys(C.civs || {})) {
    const st = normalizeStats(byCiv[id] || {});
    if (!st.games) continue;
    const rate = st.wins / st.games;
    if (!best
      || st.wins > best.stats.wins
      || (st.wins === best.stats.wins && rate > best.rate)
      || (st.wins === best.stats.wins && rate === best.rate && st.games > best.stats.games)) {
      best = { civId: id, stats: st, rate, pct: Math.round(rate * 100) };
    }
  }
  return best;
}
function normalizeGauntletStats(raw) {
  const g = raw || {};
  const num = key => Number(g[key]) || 0;
  return {
    runs: num('runs'), clears: num('clears'), battles: num('battles'),
    wins: num('wins'), losses: num('losses'), draws: num('draws'),
    bestStreak: num('bestStreak'), maxClearedCount: num('maxClearedCount'), totalCoins: num('totalCoins')
  };
}
function profileFilterLabel(key) {
  if (!key || key === 'all') return '全部';
  if (C.civs && C.civs[key]) return C.civs[key].name;
  if (C.heroes && C.heroes[key]) return C.heroes[key].name;
  return '全部';
}
function breakdownCardHtml(kind, id, raw) {
  const stats = normalizeStats(raw);
  const avg = stats.ratingCount ? stats.ratingSum / stats.ratingCount : null;
  const tier = ratingTier(avg);
  const wr = stats.games ? Math.round((stats.wins / stats.games) * 100) : null;
  let title, sub, civId, avatarHtml;
  if (kind === 'civ') {
    const civ = civOf(id);
    civId = id; title = civ.name; sub = '阵营战绩';
    avatarHtml = `<span class="bc-emblem ${esc(id)}">${esc(civ.emblem || civ.resourceIcon || '✦')}</span>`;
  } else {
    const hero = heroOf(id);
    civId = hero.civ; title = hero.name; sub = `${civOf(hero.civ).name} · ${hero.title || '主角'}`;
    avatarHtml = `<img class="bc-avatar" src="${esc(hero.avatar || '')}" alt="${esc(hero.name)}" loading="lazy">`;
  }
  const cells = [
    ['伤害', stats.damageDealt], ['承伤', stats.damageTaken], ['治疗', stats.healing], ['出牌', stats.cardsPlayed],
    ['技能', stats.skillsUsed], ['击杀', stats.kills], ['防御', stats.defenses]
  ];
  if (civId === 'eg') cells.push(['木乃伊', stats.mummiesSummoned], ['祭祀', stats.resourcesGained]);
  else if (civId === 'ind') cells.push(['蒸汽', stats.resourcesGained]);
  else if (civId === 'tide') cells.push(['潮晶', stats.resourcesGained]);
  else if (civId !== 'chrono') cells.push(['机括', stats.resourcesGained]);
  const statHtml = cells.map(([label, value]) => `<span class="bc-cell">${label} <b>${Number(value) || 0}</b></span>`).join('');
  const active = (S.profileFilter || 'all') === id;
  return `<div class="breakdown-card ${kind} ${esc(civId)}${stats.games ? '' : ' empty'}">
    <div class="bc-head">
      ${avatarHtml}
      <div class="bc-title"><b>${esc(title)}</b><small>${esc(sub)}</small></div>
      <span class="history-rating tier-${tier.key}" title="${esc(tier.name)}"><b>${avg == null ? '—' : avg.toFixed(1)}</b><small>${tier.short}</small></span>
    </div>
    <div class="bc-summary"><span>场次 <b>${stats.games}</b></span><span>胜/负 <b>${stats.wins}/${stats.losses}</b></span>${stats.draws ? `<span>平 <b>${stats.draws}</b></span>` : ''}<span>胜率 <b>${wr == null ? '—' : wr + '%'}</b></span></div>
    <div class="bc-stats">${statHtml}</div>
    ${stats.games ? `<button type="button" class="bc-link${active ? ' active' : ''}" data-act="profile-filter" data-filter="${esc(id)}">${active ? '正在查看此历史' : '查看专属历史 →'}</button>` : '<span class="bc-link disabled">暂无对局</span>'}
  </div>`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function fmtMatchTime(ts) {
  const d = new Date(Number(ts) || 0);
  if (!Number.isFinite(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function fmtMatchDuration(ms) {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  const m = Math.floor(total / 60), s = total % 60;
  return m > 0 ? `${m}分${pad2(s)}秒` : `${s}秒`;
}
function historyPeopleHtml(list, label) {
  const items = (Array.isArray(list) ? list : []).map(p => {
    const hero = heroOf(p.heroId);
    const nameHtml = p.userId && !p.isAI
      ? `<button type="button" class="profile-inline" data-act="open-profile" data-uid="${esc(p.userId)}" title="查看 ${esc(p.name || '')} 的主页">${esc(p.name || '未知')}</button>`
      : esc(p.name || '未知');
    return `<span class="history-person"><b>${nameHtml}</b>${p.isAI ? '<em>AI</em>' : ''}<small>· ${esc(hero.name)}</small></span>`;
  });
  return items.length ? `<div class="history-meta">${label}：${items.join('<span class="history-sep">/</span>')}</div>` : '';
}
function historyEntryHtml(h) {
  const hero = heroOf(h.heroId), civ = civOf(h.civ), tier = ratingTier(h.rating);
  const stats = h.stats || {};
  const resultKey = h.result === 'win' || h.result === 'loss' ? h.result : 'draw';
  const resultLabel = resultKey === 'win' ? '胜利' : resultKey === 'loss' ? '失败' : '平局';
  const rating = Number.isFinite(Number(h.rating)) ? Math.round(Number(h.rating)) : null;
  const stars = Number.isFinite(Number(h.stars)) ? Number(h.stars) : null;
  const meta = [];
  if (h.deckName) meta.push(`卡组 ${h.deckName}`);
  if (h.rounds) meta.push(`第 ${h.rounds} 轮`);
  if (h.durationMs) meta.push(`用时 ${fmtMatchDuration(h.durationMs)}`);
  if (h.online === true) meta.push('联机');
  else if (h.online === false) meta.push('单人');
  if (h.mode === 'lord' && h.role && ROLE_META[h.role]) meta.push(`身份 ${ROLE_META[h.role].name}`);
  const pair = (label, value) => `<span class="history-stat">${label} <b>${Number(value) || 0}</b></span>`;
  const mummyStat = h.civ === 'eg' ? pair('木乃伊', stats.mummiesSummoned) : '';
  const resourceLabel = h.civ === 'eg' ? '祭祀' : (h.civ === 'ind' ? '蒸汽' : (h.civ === 'tide' ? '潮晶' : (h.civ === 'chrono' ? '刻痕' : (h.civ === 'ember' ? '余烬' : '机括'))));
  const resourceStat = h.civ === 'chrono' ? '' : pair(resourceLabel, stats.resourcesGained);
  return `<div class="history-card ${resultKey}">
    <div class="history-top">
      <span class="history-result">${resultLabel}</span>
      <span class="history-mode">${h.mode === 'gauntlet' ? `过五关斩六将${h.gauntletStage ? ` · 第 ${h.gauntletStage}/${h.gauntletTotal || '?'} 关` : ''}` : (h.mode === 'lord' ? '主公 · 身份局' : (h.mode === '2v2' ? '2v2 组队' : '1v1 单挑'))}</span>
      <span class="history-hero">${esc(civ.emblem || '')} ${esc(hero.name)}</span>
      <span class="history-date">${fmtMatchTime(h.at)}</span>
      <span class="history-rating tier-${tier.key}" title="${esc(tier.name)}"><b>${rating == null ? '—' : rating}</b><small>${tier.short}</small></span>
    </div>
    <div class="history-meta">${meta.length ? meta.join(' · ') : ''}</div>
    ${stars == null ? '' : `<div class="history-stars">${matchStarsHtml(stars, { cls: 'sm' })}${starDetailTagsHtml(h.starDetail)}</div>`}
    ${historyPeopleHtml(h.enemies, '对手')}
    ${historyPeopleHtml(h.allies, '队友')}
    <div class="history-stats">${pair('伤害', stats.damageDealt)}${pair('承伤', stats.damageTaken)}${pair('治疗', stats.healing)}${pair('出牌', stats.cardsPlayed)}${pair('技能', stats.skillsUsed)}${pair('击杀', stats.kills)}${pair('防御', stats.defenses)}${mummyStat}${resourceStat}${(stats.tomatoesThrown || stats.eggsThrown || stats.tomatoesReceived || stats.eggsReceived) ? `${pair('丢🍅', stats.tomatoesThrown)}${pair('丢🥚', stats.eggsThrown)}${pair('被🍅', stats.tomatoesReceived)}${pair('被🥚', stats.eggsReceived)}` : ''}</div>
  </div>`;
}
function spireHistoryEntryHtml(h) {
  const win = h.result === 'win', heroName = h.heroName || heroOf(h.heroId).name || '未知登塔者';
  const floor = Math.max(1, Number(h.floor) || 1), maxFloor = Math.max(floor, Number(h.maxFloor) || 7);
  const stat = (label, value) => `<span class="history-stat">${label} <b>${Number(value) || 0}</b></span>`;
  const time = h.at ? fmtMatchTime(h.at) : '';
  const duration = h.durationMs ? fmtMatchDuration(h.durationMs) : '';
  return `<div class="history-card ${win ? 'win' : 'loss'} spire-history-card">
    <div class="history-top"><span class="history-result">${win ? '通关' : '止步'}</span><span class="history-mode">时隙尖塔</span><span class="history-hero">${esc(heroName)}</span><span class="history-date">${esc(time)}</span></div>
    <div class="history-meta">旅程「${esc(h.name || '无名之旅')}」 · ${win ? '七层全通' : `第 ${floor} / ${maxFloor} 层`}${duration ? ` · 用时 ${esc(duration)}` : ''}</div>
    <div class="history-stats">${stat('击杀', h.kills)}${stat('出牌', h.cardsPlayed)}${stat('回合', h.turns)}${stat('战斗', h.battles)}${stat('能量槽', h.energyCap)}</div>
  </div>`;
}
function viewProfile() {
  const u = S.user || { stats: {} };
  const stats = normalizeStats(u.stats);
  const gauntlet = normalizeGauntletStats(u.gauntlet || {});
  const bestDeck = bestDeckInfo(u);
  const allHistory = Array.isArray(u.history) ? u.history.filter(h => h && typeof h === 'object') : [];
  const spireHistory = typeof window.rlHistoryList === 'function' ? window.rlHistoryList() : [];
  const spireHistoryHtml = `<div class="panel-card profile-panel profile-history spire-history" id="spire-history">
    <div class="profile-panel-head"><h3>时隙尖塔 · 爬塔历史</h3><span class="chip">最近 ${spireHistory.length} 次</span></div>
    <p>独立保存本机此账号最近的爬塔旅程：英雄、旅程名、止步层数、击杀与出牌数据。最多保留最近 30 次。</p>
    ${spireHistory.length ? `<div class="history-list">${spireHistory.map(spireHistoryEntryHtml).join('')}</div>` : '<div class="empty-note">还没有爬塔记录。进入时隙尖塔、给新旅程命名并完成一次战斗，就会在这里留下足迹。</div>'}
  </div>`;
  let filter = S.profileFilter || 'all';
  if (filter !== 'all' && !(C.civs && C.civs[filter]) && !(C.heroes && C.heroes[filter])) filter = 'all';
  const isCivFilter = !!(C.civs && C.civs[filter]);
  const history = filter === 'all' ? allHistory : allHistory.filter(h => isCivFilter ? h.civ === filter : h.heroId === filter);
  const filterLabel = profileFilterLabel(filter);
  const byCiv = u.byCiv || {};
  const byHero = u.byHero || {};
  const civCardsHtml = Object.keys(C.civs).map(id => breakdownCardHtml('civ', id, byCiv[id])).join('');
  const heroCardsHtml = C.heroesList.map(h => breakdownCardHtml('hero', h.id, byHero[h.id])).join('');
  const historyFiltersHtml = `<div class="history-filters">
    <button type="button" class="filter-chip ${filter === 'all' ? 'active' : ''}" data-act="profile-filter" data-filter="all">全部</button>
    ${Object.keys(C.civs).map(id => `<button type="button" class="filter-chip ${filter === id ? 'active' : ''}" data-act="profile-filter" data-filter="${esc(id)}">${esc(civOf(id).name)}</button>`).join('')}
    <span class="hf-sep"></span>
    ${C.heroesList.map(h => `<button type="button" class="filter-chip ${filter === h.id ? 'active' : ''}" data-act="profile-filter" data-filter="${esc(h.id)}">${esc(h.name)}</button>`).join('')}
  </div>`;
  const wr = stats.games ? Math.round((stats.wins / stats.games) * 100) : 0;
  const ratingAvg = stats.ratingCount ? stats.ratingSum / stats.ratingCount : null;
  const ratingText = ratingAvg != null ? ratingAvg.toFixed(1) : '—';
  const tier = ratingTier(ratingAvg);
  const ratingNote = stats.ratingCount
    ? `已计入 ${stats.ratingCount} 局${stats.draws ? ` · 平局 ${stats.draws}` : ''}`
    : '完成一局后生成';
  const detailCount = stats.ratingCount;
  const legacyCount = Math.max(0, stats.games - detailCount);
  const dataCells = [
    ['平均星级', stats.starCount ? (stats.starSum / stats.starCount).toFixed(2) : '—', '已计入星级评价的对局平均星数'],
    ['三星对局', stats.threeStarGames || 0, '获得三星评价的正式对局数'],
    ['累计星数', stats.starSum || 0, '所有已记录对局的星数合计'],
    ['总伤害', stats.damageDealt, '累计对敌方造成的伤害'],
    ['总承伤', stats.damageTaken, '累计承受的伤害'],
    ['总治疗', stats.healing, '累计恢复的体力'],
    ['总出牌', stats.cardsPlayed, '累计使用卡牌次数'],
    ['总技能', stats.skillsUsed, '累计发动技能次数'],
    ['总击杀', stats.kills, '累计击败的角色数'],
    ['总防御', stats.defenses, '累计使用防御响应的次数'],
    ['木乃伊', stats.mummiesSummoned, '累计召唤的木乃伊数'],
    ['丢番茄', stats.tomatoesThrown, '累计丢出的番茄数'],
    ['丢鸡蛋', stats.eggsThrown, '累计丢出的鸡蛋数'],
    ['被砸番茄', stats.tomatoesReceived, '累计被砸的番茄数'],
    ['被砸鸡蛋', stats.eggsReceived, '累计被砸的鸡蛋数']
  ];
  const dataHtml = dataCells.map(([label, value, tip]) => `<div class="pd-item" title="${esc(tip)}"><b>${value}</b><span>${label}</span></div>`).join('');
  const historyHtml = history.length
    ? `<div class="history-list">${history.map(historyEntryHtml).join('')}</div>`
    : `<div class="empty-note">${filter !== 'all' ? '这个筛选条件下还没有对局记录。' : legacyCount ? '本版本开始保存对局明细。旧版本的对局只保留总场次与胜负；完成一局新对局后这里会出现记录。' : '还没有对局记录。完成一局单人征战或联机对局后，这里会记录胜负、个人数据和综合评分。'}</div>`;
  const content = `
    <div class="page-head">
      <div><h1>个人中心</h1><p>管理你的账户、拿手卡组与战绩。</p></div>
      <button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button>
    </div>
    <div class="profile-grid">
      <div class="panel-card profile-card">
        ${accountAvatarHtml(u, 'profile-avatar')}
        <h2>${esc(u.username || '')}</h2>
        <div class="pc-sub">${u.guest ? '游客账号（刷新或重启服务器后不保留）' : '已注册账户 · 战绩自动保存到本机'}${u.createdAt ? '<br>加入时间：' + new Date(u.createdAt).toLocaleDateString('zh-CN') : ''}</div>
        ${u.guest ? '' : `<div class="profile-avatar-actions">
          <button type="button" class="btn btn-sm" data-act="pick-avatar" title="支持 PNG / JPG / WebP，最大 1.5 MB">上传头像</button>
          ${u.avatar ? '<button type="button" class="btn btn-sm btn-ghost" data-act="clear-avatar">恢复默认头像</button>' : ''}
        </div>
        <input type="file" id="avatar-file-input" class="avatar-file-input" accept="image/png,image/jpeg,image/webp" tabindex="-1">`}
        <div class="profile-rating tier-${tier.key}" title="综合评分 = 已记录对局单局评分的平均值">
          <div class="pr-score">${ratingText}</div>
          <div class="pr-info"><span>综合评分</span><b>${tier.name}</b><small>${ratingNote}</small></div>
        </div>
        <div class="profile-stats">
          <div class="stat-box"><b>${stats.games}</b><span>总对局</span></div>
          <div class="stat-box"><b>${stats.wins}</b><span>胜场</span></div>
          <div class="stat-box"><b>${stats.losses}</b><span>负场</span></div>
          <div class="stat-box"><b>${wr}%</b><span>胜率</span></div>
        </div>
        <div class="profile-coin-line">${shopCoinLine(u.coins)}<span class="muted" style="font-size:11px">对局胜利获得金币</span></div>
        <div class="flex gap8" style="flex-direction:column">
          <button type="button" class="btn ${u.tutorialDone ? 'btn-jade' : 'btn-gold'} btn-wide" data-act="open-tutorial">${u.tutorialDone ? '✓ 教程已完成 · 重温教程' : '✦ 开始新手教程'}</button>
          <button type="button" class="btn btn-danger btn-wide" data-act="logout">${u.guest ? '退出游客模式' : '退出登录'}</button>
        </div>
      </div>
      <div>
        <div class="panel-card profile-panel showcase-self-panel">
          <div class="profile-panel-head"><h3>我的展柜与携带随从</h3><span class="chip">3 张角色卡 + 1 只随从</span></div>
          <p>展示你的角色卡收藏，并选择对局中伴随你的随从。其他玩家点击你的名字即可看到这套展柜战绩。</p>
<div class="showcase-display">${showcaseCardsHtml(u.showcase, { emptyLabel: '未选择角色卡' })}${showcaseFollowerHtml(u.showcase, { preview: true, spireClears: u.spireClears, spireInteractive: true })}</div>
          <div class="flex gap8 wrap" style="margin-top:12px"><button type="button" class="btn btn-gold" data-act="nav" data-view="shop">进入收藏商店 / 调整展柜</button><button type="button" class="btn btn-ghost" data-act="open-follower-picker">只更换携带随从</button></div>
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <div class="profile-panel-head"><h3>我的拿手卡组</h3><span class="chip gold">胜场最多</span></div>
          <p>根据已记录对局选出胜场最多的文明卡组；胜场相同时优先胜率更高，再比较场次。</p>
          ${bestDeck ? `<div class="best-deck-card">
            <div class="best-deck-emblem">${esc(civOf(bestDeck.civId).emblem)}</div>
            <div class="best-deck-info"><b>${esc(civOf(bestDeck.civId).deckName)}</b><span>${esc(civOf(bestDeck.civId).name)} · ${bestDeck.stats.wins} 胜 / ${bestDeck.stats.games} 场${bestDeck.stats.draws ? ` · 平 ${bestDeck.stats.draws}` : ''} · 胜率 ${bestDeck.pct}%</span></div>
            <span class="chip gold">${bestDeck.stats.wins} 胜</span>
          </div>` : `<div class="empty-note">还没有可统计的卡组战绩。完成一局对战后，这里会选出你胜场最多的卡组。</div>`}
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <div class="profile-panel-head"><h3>过五关斩六将</h3><span class="chip gold">连续挑战数据</span></div>
          <p>连续 1v1 闯关的专属统计；每场闯关也会计入总体、阵营和主角战绩。</p>
          <div class="profile-stats">
            <div class="stat-box"><b>${gauntlet.runs}</b><span>挑战次数</span></div>
            <div class="stat-box"><b>${gauntlet.clears}</b><span>完整通关</span></div>
            <div class="stat-box"><b>${gauntlet.bestStreak}</b><span>最高连斩</span></div>
            <div class="stat-box"><b>${gauntlet.totalCoins}</b><span>累计金币</span></div>
          </div>
          <p class="profile-data-note">累计战斗 ${gauntlet.battles} 场 · 胜 ${gauntlet.wins} · 负 ${gauntlet.losses}${gauntlet.draws ? ' · 平 ' + gauntlet.draws : ''}；最高完整通关 ${gauntlet.maxClearedCount} 将。</p>
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <div class="profile-panel-head"><h3>阵营专属战绩</h3><span class="chip">按阵营累计</span></div>
          <p>每个阵营单独累计场次、胜负、胜率、综合评分与个人数据。点击卡片下方的“查看专属历史”可以只看该阵营的对局。</p>
          <div class="breakdown-grid civ">${civCardsHtml}</div>
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <div class="profile-panel-head"><h3>主角专属战绩</h3><span class="chip">${C.heroesList.length} 位主角</span></div>
          <p>每位主角单独累计；没有出场的场次为 0。所有数字只统计使用该主角的对局。</p>
          <div class="breakdown-grid hero">${heroCardsHtml}</div>
          ${legacyCount ? `<p class="profile-data-note">旧版本有 ${legacyCount} 场对局只计入总览，无法拆分到具体阵营或主角。</p>` : ''}
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <div class="profile-panel-head"><h3>总体数据</h3><span class="chip">全部合计</span></div>
          <p>所有阵营、所有主角的合计数据；分阵营与分主角的专属战绩见上方。对局明细从本版本开始统计。</p>
          <div class="profile-data-grid">${dataHtml}</div>
          <p class="profile-data-note">单局评分 = 胜负基础分（胜 60 / 平 45 / 负 35）+ 表现分（输出、承伤、治疗、防御、出牌、技能、资源、木乃伊，封顶 40）；综合评分取已记录对局的平均值。</p>
          ${legacyCount ? `<p class="profile-data-note">另有 ${legacyCount} 场旧版本对局只计入总场次与胜负，不含明细和评分。</p>` : ''}
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <h3>状态</h3>
          <div class="flex gap8 wrap"><span class="chip ${u.tutorialDone ? 'jade' : ''}">${u.tutorialDone ? '教程已完成' : '教程未完成'}</span><span class="chip ${u.guest ? 'danger' : 'gold'}">${u.guest ? '游客模式：仅可单人游玩' : '联机已解锁'}</span></div>
          <p style="margin-top:12px">${u.guest ? '注册并登录账户后，你可以进入联机大厅创建或加入房间，并让战绩永久保存在这台电脑上。' : '你可以在联机大厅创建房间，邀请同一局域网或同一服务器地址上的朋友加入。'}</p>
        </div>
        <div class="panel-card profile-panel" style="margin-top:14px">
          <h3>卡牌数据</h3>
          <p>全部卡牌与武将数据均来自本地游戏目录，界面与规则文字统一维护；对局逻辑由服务器统一裁决，联机时所有玩家看到同一份权威状态。</p>
          <div class="flex gap8 wrap"><span class="chip">卡牌 ${C.cardsList.length} 种</span><span class="chip">武将 ${C.heroesList.length} 名</span><span class="chip">规则章节 ${C.rules.length} 节</span><span class="chip">版本 ${esc(C.version)}</span></div>
        </div>
      </div>
    </div>
    <div class="panel-card profile-panel profile-history" id="profile-history">
      <div class="profile-panel-head"><h3>对局历史</h3><span class="chip ${u.guest ? 'danger' : ''}">${u.guest ? '游客记录仅本次有效' : (filter === 'all' ? `最近 ${allHistory.length} 局` : `${esc(filterLabel)} · ${history.length} 局`)}</span></div>
      <p>按最新对局在前排列，最多保留最近 50 局；胜负、对手、个人数据和单局评分都会记录在这里。可按阵营或主角筛选。</p>
      ${historyFiltersHtml}
      ${historyHtml}
      ${legacyCount && filter === 'all' && allHistory.length ? `<p class="profile-data-note">旧版本另有 ${legacyCount} 场对局未包含明细。</p>` : ''}
    </div>
    ${spireHistoryHtml}`;
  return shellHtml('profile', content);
}

// ------------------------------------------------------------------ achievements / cosmetics
function matchStarsHtml(stars, opts = {}) {
  const max = Math.max(1, Number(opts.max) || 3);
  const value = Math.max(0, Math.min(max, Number(stars) || 0));
  const cells = [];
  for (let i = 1; i <= max; i++) {
    const fill = Math.max(0, Math.min(1, value - (i - 1)));
    if (fill >= 0.999) cells.push('<i class="on">★</i>');
    else if (fill <= 0.001) cells.push('<i class="off">★</i>');
    else cells.push(`<i class="partial" style="--fill:${(fill * 100).toFixed(1)}%">★</i>`);
  }
  const label = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return `<span class="star-rating ${opts.cls || ''}" aria-label="${label} 星" title="${label} / ${max} 星">${cells.join('')}</span>`;
}
function starDetailTagsHtml(detail) {
  if (!detail) return '';
  const resultLabel = detail.won ? '胜利' : (detail.draw ? '平局' : '落败');
  const traits = [[resultLabel, detail.won || detail.draw], ['存活', detail.alive]];
  if (detail.won) {
    traits.push(['余力', detail.highHp], ['速战', detail.fast], ['无伤', detail.noDamage]);
  }
  return traits.map(([label, ok]) => `<span class="star-trait ${ok ? 'ok' : 'no'}">${ok ? '✓' : '×'} ${label}</span>`).join('');
}
function cosmeticUnlocked(u, kind, id) {
  return (C.achievements || []).some(a => a.reward && a.reward.kind === kind && a.reward.id === id && u.achievements && u.achievements[a.id]);
}
function cosmeticSourceAchievement(kind, id) {
  return (C.achievements || []).find(a => a.reward && a.reward.kind === kind && a.reward.id === id) || null;
}
function cosmeticItemsForDisplay(kind, items, u) {
  const unlockedItems = [];
  const lockedItems = [];
  for (const item of items) {
    if (cosmeticUnlocked(u, kind, item.id)) unlockedItems.push(item);
    else lockedItems.push(item);
  }
  return [...unlockedItems, ...lockedItems];
}
function cosmeticPreviewTileHtml(kind, item, u) {
  const isFrame = kind === 'frame';
  const id = item.id || '';
  const has = !id || cosmeticUnlocked(u, kind, id);
  const equipped = isFrame ? ((u.cosmetics && u.cosmetics.frame) || '') : ((u.cosmetics && u.cosmetics.followerSkin) || '');
  const active = equipped === id;
  const art = isFrame
    ? collectibleCardHtml(SKIN_PREVIEW_CARD_KEY, { owned: true, frame: id || null, cls: 'cpt-card' })
    : followerFigureHtml(SKIN_PREVIEW_FOLLOWER_ID, { idle: true, showName: false, skin: id || null, cls: 'cpt-figure' });
  return `<button type="button" class="cosmetic-preview-tile ${isFrame ? 'frame-tile' : 'skin-tile'} ${active ? 'active' : ''} ${has ? '' : 'locked'}" data-act="preview-cosmetic" data-kind="${esc(kind)}" data-id="${esc(id)}" title="点击查看预览：${esc(item.name)}">
    <span class="cpt-art">${art}</span>
    <span class="cpt-meta"><b>${esc(item.icon || '')} ${esc(item.name)}</b><small>${active ? '使用中' : has ? (id ? '已解锁' : '默认外观') : '未解锁 · 可预览'}</small></span>
  </button>`;
}
function viewAchievements() {
  const u = S.user || {};
  const stats = normalizeStats(u.stats || {});
  const ach = C.achievements || [];
  const unlocked = u.achievements || {};
  const cosmetics = C.cosmetics || { frames: [], followerSkins: [] };
  const unlockedCount = ach.filter(a => unlocked[a.id]).length;
  const starAvg = stats.starCount ? (stats.starSum / stats.starCount).toFixed(2) : '—';
  const starHtml = matchStarsHtml(stats.starCount ? stats.starSum / stats.starCount : 0);
  const gauntlet = normalizeGauntletStats(u.gauntlet || {});
  const starRules = (C.starRules && Array.isArray(C.starRules.labels)) ? C.starRules.labels : [];
  const frameItems = [{ id: '', name: '默认无框', icon: '▢' }, ...cosmeticItemsForDisplay('frame', cosmetics.frames || [], u)];
  const skinItems = [{ id: '', name: '默认随从', icon: '▢' }, ...cosmeticItemsForDisplay('followerSkin', cosmetics.followerSkins || [], u)];
  const frameTiles = frameItems.map(item => cosmeticPreviewTileHtml('frame', item, u)).join('');
  const skinTiles = skinItems.map(item => cosmeticPreviewTileHtml('followerSkin', item, u)).join('');
  const masterCivById = { cn_master: 'cn', eg_master: 'eg', ind_master: 'ind', tide_master: 'tide', chrono_master: 'chrono', ember_master: 'ember' };
  const masterWinGoal = 10;
  const achCardHtml = (a) => {
    const has = !!unlocked[a.id];
    const reward = a.reward || {};
    const masterCiv = masterCivById[a.id];
    const progress = masterCiv
      ? `${Math.min(masterWinGoal, Math.max(0, Number(u.byCiv && u.byCiv[masterCiv] && u.byCiv[masterCiv].wins) || 0))} / ${masterWinGoal}`
      : (has ? '已达成' : '');
    const rewardHtml = reward.kind
      ? `<button type="button" class="ach-reward ach-reward-preview" data-act="preview-cosmetic" data-kind="${esc(reward.kind)}" data-id="${esc(reward.id || '')}" title="点击查看皮肤预览">🎁 ${esc(reward.name || '外观奖励')} <span>预览</span></button>`
      : a.id === 'spire_clear'
        ? '<div class="ach-reward spire-ach-reward">✦ 随从旁佩戴「爬塔通关」徽章，徽章下记录通关次数</div>'
        : '';
    return `<div class="ach-card ${has ? 'unlocked' : ''}">
      <div class="ach-icon">${esc(a.icon || '🏅')}</div>
      <div class="ach-body"><h3>${esc(a.name)}</h3><p>${esc(a.desc)}</p>${rewardHtml}${progress ? `<small>${esc(progress)}</small>` : ''}</div>
      <span class="chip ${has ? 'jade' : ''}">${has ? '已解锁' : '未解锁'}</span>
    </div>`;
  };
  const achById = new Map(ach.map(a => [a.id, a]));
  const achCategories = [
    { id: 'master', title: '阵营大师', sub: '六阵营 · 各累计 10 胜', icon: '♛', ids: ['cn_master', 'eg_master', 'ind_master', 'tide_master', 'chrono_master', 'ember_master'] },
    { id: 'combat', title: '战斗高难', sub: '极限爆发 · 满血斩杀 · 巨额恢复', icon: '⚔', ids: ['one_hit_win', 'damage_20', 'heal_10'] },
    { id: 'identity', title: '身份局', sub: '主公 · 忠臣 · 反贼 · 内奸，各赢一局', icon: '🎭', ids: ['lord_win', 'loyalist_win', 'rebel_win', 'renegade_win'] },
    { id: 'challenge', title: '对局挑战', sub: '无伤速战 · 闯关', icon: '◈', ids: ['no_damage_win', 'fast_win', 'gauntlet_clear'] },
    { id: 'spire', title: '时隙尖塔', sub: '七层试炼 · 随从通关徽章', icon: '⏳', ids: ['spire_clear'] }
  ];
  const usedAchIds = new Set(achCategories.flatMap(group => group.ids));
  const restAch = ach.filter(a => !usedAchIds.has(a.id));
  if (restAch.length) achCategories.push({ id: 'other', title: '其他成就', sub: '更多挑战', icon: '✦', ids: restAch.map(a => a.id) });
  const achGroupsHtml = achCategories.map((group, index) => {
    const items = group.ids.map(id => achById.get(id)).filter(Boolean);
    if (!items.length) return '';
    const groupUnlocked = items.filter(a => unlocked[a.id]).length;
    return `<details class="ach-group" name="achievement-group" data-ach-accordion ${index === 0 ? 'open' : ''}>
      <summary class="ach-group-head">
        <span class="ag-icon">${group.icon}</span>
        <span class="ag-copy"><b>${esc(group.title)}</b><small>${esc(group.sub)}</small></span>
        <span class="ag-progress">${groupUnlocked} / ${items.length}</span>
        <span class="ag-chevron" aria-hidden="true">⌄</span>
      </summary>
      <div class="ach-grid">${items.map(achCardHtml).join('')}</div>
    </details>`;
  }).join('');
  const content = `
    <div class="page-head">
    <div><h1>成就与外观</h1><p>每局结算星级，解锁成就；成就只奖励卡牌边框、随从展示皮肤与随从通关徽章，不增加任何数值。点击任意外观可查看大图预览。</p></div>
      <button type="button" class="btn btn-ghost" data-act="nav" data-view="home">← 返回首页</button>
    </div>
    <div class="ach-summary">
      <div class="stat-box"><b>${unlockedCount} / ${ach.length}</b><span>已解锁成就</span></div>
      <div class="stat-box"><b>${starHtml}</b><span>平均星级 ${starAvg}</span></div>
      <div class="stat-box"><b>${stats.starSum || 0}</b><span>累计星数</span></div>
      <div class="stat-box"><b>${stats.threeStarGames || 0}</b><span>三星对局</span></div>
    </div>
    <div class="panel-card achievement-panel">
      <div class="collection-section-title"><h3>成就</h3><span>共 ${ach.length} 项 · 每次只展开一个分类</span></div>
      <div class="ach-groups">${achGroupsHtml || '<div class="empty-note">暂无成就。</div>'}</div>
    </div>
    <div class="panel-card achievement-panel">
      <div class="collection-section-title"><h3>外观奖励</h3><span>点击查看大图预览，预览中可装备</span></div>
      <details class="cosmetic-collapse">
        <summary class="cosmetic-summary"><span class="cs-copy"><b>卡牌边框</b><small>点击展开 ${frameItems.length - 1} 款卡框（含默认）</small></span><span class="cs-chevron" aria-hidden="true">⌄</span></summary>
        <div class="cosmetic-preview-grid">${frameTiles}</div>
      </details>
      <details class="cosmetic-collapse">
        <summary class="cosmetic-summary"><span class="cs-copy"><b>随从展示皮肤</b><small>点击展开 ${skinItems.length - 1} 款皮肤（含默认）</small></span><span class="cs-chevron" aria-hidden="true">⌄</span></summary>
        <div class="cosmetic-preview-grid">${skinTiles}</div>
      </details>
      <p class="cosmetic-preview-hint">未解锁的外观也可以先预览效果；实际装备仍需先达成对应成就。所有外观只改变展示，不影响对局数值。</p>
    </div>
    <div class="panel-card achievement-panel">
      <div class="collection-section-title"><h3>关卡挑战</h3><span>过五关斩六将</span></div>
      <p>挑战 ${gauntlet.runs} 次 · 通关 ${gauntlet.clears} 次 · 最高连斩 ${gauntlet.bestStreak} · 累计金币 ${gauntlet.totalCoins}</p>
      <div class="flex gap8 wrap"><button type="button" class="btn btn-gold btn-sm" data-act="open-gauntlet-setup">前往关卡挑战</button></div>
    </div>
    <div class="panel-card achievement-panel">
      <div class="collection-section-title"><h3>星级规则</h3><span>每局最多 ${(C.starRules && C.starRules.maxStars) || 3} 星</span></div>
      <ul class="aside-list">${starRules.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    </div>`;
  return shellHtml('achievements', content);
}

// ------------------------------------------------------------------ game rendering
function logItemHtml(l, short = true) {
  const key = logKeyKind(l);
  const icons = { skill: '✦', damage: '⚔', reveal: '◈', death: '☠' };
  const cls = `log-item type-${esc(l.type || 'info')}${key ? ` log-key log-key-${key}` : ''}`;
  const playedCard = l && l.cardId && C.cards && C.cards[l.cardId] ? C.cards[l.cardId] : null;
  const textHtml = playedCard
    ? `<span class="li-text li-card-link" role="button" tabindex="0" data-act="open-card" data-card="${esc(l.cardId)}" title="查看【${esc(playedCard.name)}】详情">${esc(l.text || '')}</span>`
    : `<span class="li-text">${esc(l.text || '')}</span>`;
  return `<div class="${cls}"><span class="li-seq">#${l.seq || ''}</span>${key ? `<span class="log-key-icon" aria-hidden="true">${icons[key]}</span>` : ''}${textHtml}</div>`;
}
function logKeyKind(l) {
  if (!l) return '';
  if (l.type === 'skill') return 'skill';
  if (l.type === 'damage' || l.type === 'losehp') return 'damage';
  if (l.type === 'reveal') return 'reveal';
  if (l.type === 'death') return 'death';
  return '';
}
function logFeedHtml(logs) {
  const list = Array.isArray(logs) ? logs : [];
  const draws = list.filter(l => l && l.type === 'draw');
  const rest = list.filter(l => !l || l.type !== 'draw');
  const main = rest.map(l => logItemHtml(l)).join('');
  if (!draws.length) return main;
  if (!(S.logOpenGroups instanceof Set)) S.logOpenGroups = new Set();
  const open = S.logOpenGroups.has('draw-all');
  const totalCards = draws.reduce((n, l) => n + (Number(l.count) || 0), 0);
  const summary = `摸牌记录 · ${draws.length} 条${totalCards ? ` · 共 ${totalCards} 张` : ''}`;
  return `${main}<details class="log-draw-group" data-log-group="draw-all"${open ? ' open' : ''}><summary><span class="ldg-label">${summary}</span><span class="ldg-toggle">展开 / 收起</span></summary><div class="log-draw-items">${draws.map(l => logItemHtml(l)).join('')}</div></details>`;
}
function battleOrnamentsHtml(game, me) {
  const orn = game.ornaments || { follower: null };
  const followerId = orn.follower || null;
  const f = followerId ? followerOf(followerId) : null;
  const opponentActing = !game.ended && !!(game.pending ? game.pending.playerId !== game.viewerId : (game.turnPlayerId && game.turnPlayerId !== game.viewerId));
  const spawnKey = game.id + '|' + (followerId || '');
  const latestComment = S.gameUI && S.gameUI.gameId === game.id && S.gameUI.followerComments && S.gameUI.followerComments.length
    ? S.gameUI.followerComments[S.gameUI.followerComments.length - 1] : null;
  return `<div class="battle-ornaments ${opponentActing ? 'opponent-acting' : ''}" data-spawn-key="${esc(spawnKey)}" data-follower="${esc(f ? f.id : '')}">
    <div class="bo-head"><span>桌边随从</span><small>${opponentActing ? '随从待机中' : '你的回合'}</small></div>
    <div class="bo-stage">
      <div class="bo-follower-wrap">
        ${f ? `<button type="button" class="bo-follower-btn" data-act="follower-special" title="点击 ${esc(f.name)}：${esc(f.tier >= 2 ? (f.specialName || '互动') : (f.walkName || '走路'))}">${followerFigureHtml(f.id, { idle: opponentActing, showName: false })}</button>` : `<div class="bo-empty-follower">未携带随从</div>`}
      </div>
    </div>
    ${f ? `<div class="bo-comment" id="bo-follower-comment" role="status"${latestComment ? '' : ' hidden'}>${esc(latestComment ? latestComment.text : '')}</div>` : ''}
    <div class="bo-caption">${f ? `${esc(f.name)} · ${esc(f.tier >= 2 ? (f.specialName || '互动') : (f.walkName || '走路'))}` : '在收藏商店选择随从'}</div>
    ${f ? `<div class="bo-follower-actions">${combatFollowerActionsHtml(f, 'bo-action')}</div>` : ''}
  </div>`;
}
// 手机版把携带随从收进角色面板右侧，不再单独占一行；说话气泡也在角色面板旁显示。
function mobileFollowerAsideHtml(game) {
  const followerId = game.ornaments && game.ornaments.follower;
  const f = followerId ? followerOf(followerId) : null;
  const ui = S.gameUI;
  const latestComment = ui && ui.gameId === game.id && ui.followerComments && ui.followerComments.length
    ? ui.followerComments[ui.followerComments.length - 1] : null;
  const freshComment = latestComment && (Date.now() - (Number(latestComment.ts) || 0) < 8000) ? latestComment : null;
  const opponentActing = !game.ended && !!(game.pending ? game.pending.playerId !== game.viewerId : (game.turnPlayerId && game.turnPlayerId !== game.viewerId));
  if (!f) return `<div class="sh-follower-aside is-empty"><button type="button" class="sh-follower-empty" data-act="open-follower-picker" title="选择携带随从">+ 随从</button></div>`;
  return `<div class="sh-follower-aside" data-follower="${esc(f.id)}">
    <button type="button" class="sh-follower-btn" data-act="follower-special" title="点击${esc(f.name)}：说话 / ${esc(f.tier >= 2 ? (f.specialName || '互动') : (f.walkName || '走路'))}">${followerFigureHtml(f.id, { idle: opponentActing, showName: false })}</button>
    <div class="sh-follower-btns">${combatFollowerActionsHtml(f, 'sh-action')}</div>
    <div class="sh-follower-comment" data-follower-comment role="status"${freshComment ? '' : ' hidden'}>${esc(freshComment ? freshComment.text : '')}</div>
  </div>`;
}
function followerTalkNextEvent() {
  const game = S.game, ui = S.gameUI;
  if (!game || !ui) return '';
  const logs = (game.log || []).filter(l => Number(l.seq) > (Number(ui.followerTalkSeq) || 0) && l.type !== 'chat');
  if (!logs.length) return '';
  ui.followerTalkSeq = logs.reduce((m, l) => Math.max(m, Number(l.seq) || 0), Number(ui.followerTalkSeq) || 0);
  const important = logs.filter(l => ['damage', 'death', 'summon', 'skill', 'attack', 'heal', 'equip'].includes(l.type));
  const chosen = important.length ? important[important.length - 1] : logs[logs.length - 1];
  let text = String(chosen && chosen.text || '').replace(/\s+/g, ' ').trim();
  if (Array.from(text).length > 72) text = Array.from(text).slice(0, 72).join('') + '…';
  return text;
}
function followerTalkAttackAvailable() {
  return legalActions().some(a => a.type === 'playCard' && a.cardId && cardOf(a.cardId).kind === 'attack');
}
function refreshFollowerCommentBubble(comment) {
  const bubbles = Array.from(document.querySelectorAll('#bo-follower-comment, [data-follower-comment]'));
  if (!bubbles.length) return;
  if (!comment) {
    for (const bubble of bubbles) { bubble.hidden = true; bubble.textContent = ''; }
    return;
  }
  for (const bubble of bubbles) {
    bubble.hidden = false;
    bubble.textContent = comment.text;
    bubble.classList.remove('is-fresh');
    void bubble.offsetWidth;
    bubble.classList.add('is-fresh');
  }
  // 手机版角色面板的说话气泡只短暂停留，避免一直遮住战斗信息。
  clearTimeout(refreshFollowerCommentBubble._mobileTimer);
  refreshFollowerCommentBubble._mobileTimer = setTimeout(() => {
    document.querySelectorAll('[data-follower-comment]').forEach(bubble => { bubble.hidden = true; });
  }, 7000);
}
function addFollowerComment(kind, options = {}) {
  const game = S.game, ui = S.gameUI;
  if (!game || !ui || S.view !== 'game' || game.ended) return null;
  const followerId = game.ornaments && game.ornaments.follower;
  const f = followerId ? followerOf(followerId) : null;
  if (!f || !window.FollowerTalk) return null;
  const text = window.FollowerTalk.generate(followerId, {
    kind,
    event: options.event || '',
    attackHint: !!options.attackHint
  });
  if (!text) return null;
  const comment = { from: `follower:${followerId}`, name: `${f.name} · 随从`, text, kind: 'follower', followerId, ts: Date.now() };
  ui.followerComments.push(comment);
  if (ui.followerComments.length > 30) ui.followerComments.shift();
  ui.followerTalkLastAt = Date.now();
  refreshFollowerCommentBubble(comment);
  return comment;
}
function maybeFollowerTalkTick() {
  const game = S.game, ui = S.gameUI;
  if (S.view !== 'game' || !game || !ui || game.ended) return;
  if (!(game.ornaments && game.ornaments.follower)) return;
  if (!ui.followerTalkNextAt) {
    ui.followerTalkNextAt = Date.now() + 5000;
    if (!ui.followerTalkSeq) ui.followerTalkSeq = maxLogSeq(game);
    return;
  }
  if (Date.now() < ui.followerTalkNextAt) return;
  let category = ['report', 'hint', 'interact'][(Number(ui.followerTalkCycle) || 0) % 3];
  ui.followerTalkCycle = ((Number(ui.followerTalkCycle) || 0) + 1) % 3;
  let event = '';
  if (category === 'report') {
    event = followerTalkNextEvent();
    if (!event) category = 'hint';
  }
  addFollowerComment(category, { event, attackHint: category === 'hint' && followerTalkAttackAvailable() });
  ui.followerTalkNextAt = Date.now() + 10000 + Math.floor(Math.random() * 6000);
}
function followerTalkOnClick() {
  const game = S.game, ui = S.gameUI;
  if (S.view !== 'game' || !game || !ui || game.ended) return;
  if (Date.now() - (Number(ui.followerTalkLastAt) || 0) < 2500) return;
  addFollowerComment('interact');
  ui.followerTalkNextAt = Math.max(Number(ui.followerTalkNextAt) || 0, Date.now() + 8000);
}
function maybeSpawnOrnaments(game) {
  const el = document.querySelector('.battle-ornaments');
  if (!el || !game) return;
  const key = el.dataset.spawnKey || '';
  if (!S.ornamentSpawn || S.ornamentSpawn.key !== key) {
    S.ornamentSpawn = { key, until: Date.now() + 1500 };
  }
  if (Date.now() < S.ornamentSpawn.until) {
    el.classList.add('is-spawning');
  } else {
    el.classList.remove('is-spawning');
  }
}

function buffChipsHtml(buffs) {
  if (!buffs || !buffs.length) return '';
  const order = { attackDamage: 1, attackRange: 2, defenseRange: 3, nextDealt: 4, nextTaken: 5 };
  const sorted = buffs.slice().sort((a, b) => (order[a.stat] || 9) - (order[b.stat] || 9));
  const seen = new Map();
  for (const b of sorted) {
    const key = b.label || b.stat;
    if (['noSummon', 'noGainResource'].includes(b.stat)) {
      if (!seen.has('block')) seen.set('block', { label: b.stat === 'noSummon' ? '无法召唤' : '无法获得资源', count: 1, harmful: true });
      continue;
    }
    if (b.stat === 'attackDamage') { const cur = seen.get('atk') || { label: '攻击伤害', val: 0 }; cur.val += b.value; seen.set('atk', cur); }
    else if (b.stat === 'attackRange') { const cur = seen.get('range') || { label: '攻击距离', val: 0 }; cur.val += b.value; seen.set('range', cur); }
    else if (b.stat === 'defenseRange') { const cur = seen.get('def') || { label: '防御距离', val: 0 }; cur.val += b.value; seen.set('def', cur); }
    else if (b.stat === 'nextDealt') { const cur = seen.get('nd') || { label: '下次伤害+', val: 0 }; cur.val += b.value; seen.set('nd', cur); }
    else if (b.stat === 'nextTaken') { const cur = seen.get('nt') || { label: '下次受伤', val: 0 }; cur.val += b.value; seen.set('nt', cur); }
    else if (!seen.has(key)) seen.set(key, { label: b.label || b.stat, count: 1, harmful: b.harmful });
  }
  return [...seen.values()].map(v => `<span class="pp-buff">${esc(v.label)}${v.val != null ? (v.val >= 0 ? ' +' : ' ') + v.val : ''}</span>`).join('');
}
function equipChipsHtml(p) {
  const out = [];
  for (const [slot, inst] of Object.entries(p.equips || {})) {
    if (!inst) continue;
    const def = cardOf(inst.id);
    const marks = Number(inst.marks) || 0;
    out.push(`<span class="pp-equip${marks ? ' marked' : ''}" title="${safeUrlTitle(def.name + (marks ? ' · 刻痕 ' + marks : '') + ' · ' + def.desc)}">${esc(def.name)}${marks ? `<span class="pp-mark-num">✦ ${marks}</span>` : ''}</span>`);
  }
  return out.join('');
}
function delayedChipsHtml(p) {
  return (p.delayed || []).map(d => { const def = cardOf(d.id); const marks = Number(d.marks) || 0; return `<span class="pp-delayed-chip${marks ? ' marked' : ''}" title="${safeUrlTitle(def.name + (marks ? ' · 刻痕 ' + marks : '') + ' · ' + def.desc)}">${esc(def.name)}${marks ? ` <i class="pp-mark-num">✦ ${marks}</i>` : ''}</span>`; }).join('');
}
function mummySlotsHtml(count, compact = false) {
  const n = Math.max(0, Math.min(2, Number(count) || 0));
  return `<span class="mummy-slots${compact ? ' compact' : ''}">${[0, 1].map(i => i < n
    ? '<span class="mummy-slot filled"><img src="/assets/cards/mummy.png" alt="木乃伊"></span>'
    : '<span class="mummy-slot" aria-hidden="true"></span>').join('')}</span>`;
}
function factionBoxHtml(p, opts = {}) {
  const compact = !!opts.compact;
  const resource = Math.max(0, Number(p.resource) || 0);
  if (p.civ === 'eg') {
    const cap = Number(p.resourceCap) || 3;
    const minions = Math.max(0, Math.min(2, Number(p.minions) || 0));
    return `<div class="faction-box eg${compact ? ' compact' : ''}" title="古埃及专属机制：祭祀值与木乃伊（每个木乃伊可承受 1 点伤害）">
      <span class="fb-label"><span class="fb-icon">☥</span>祭祀值</span><span class="fb-number"><b>${resource}</b>/${cap}</span>
      <span class="fb-sep"></span>
      <span class="fb-label">木乃伊</span>${mummySlotsHtml(minions, compact)}<span class="fb-number"><b>${minions}</b>/2</span>
    </div>`;
  }
  if (p.civ === 'ind') {
    const cap = Number(p.resourceCap) || 3;
    const machines = Array.isArray(p.summons) ? p.summons.length : 0;
    return `<div class="faction-box ind${compact ? ' compact' : ''}" title="工业专属机制：蒸汽与机械造物（攻击牌和蒸汽弩炮可以攻击敌方机械；机械体力归零时退场）">
      <span class="fb-label"><span class="fb-icon">♨</span>蒸汽</span><span class="fb-number"><b>${resource}</b>/${cap}</span>
      <span class="fb-sep"></span>
      <span class="fb-label">机械</span><span class="fb-number"><b>${machines}</b>/3</span>
    </div>`;
  }
  if (p.civ === 'tide') {
    const cap = Number(p.resourceCap) || 3;
    const wraiths = Array.isArray(p.summons) ? p.summons.length : 0;
    const marks = Number(p.tideMarks) || 0;
    return `<div class="faction-box tide${compact ? ' compact' : ''}" title="汐渊专属机制：潮晶由洋流获得；汐核召唤汐潮虚影；沧岩的汐痕可在受伤害后累积（上限2枚）">
      <span class="fb-label"><span class="fb-icon">◈</span>潮晶</span><span class="fb-number"><b>${resource}</b>/${cap}</span>
      <span class="fb-sep"></span>
      <span class="fb-label">虚影</span><span class="fb-number"><b>${wraiths}</b>/3</span>
      ${p.heroId === 'cangyan' || marks > 0 ? `<span class="fb-sep"></span><span class="fb-label">汐痕</span><span class="fb-number"><b>${marks}/2</b></span>` : ''}
    </div>`;
  }
  if (p.civ === 'ember') {
    const cap = Number(p.resourceCap) || 3;
    const burnCount = Math.max(0, Number(p.burnCount) || 0);
    const burnedRound = Math.max(0, Number(p.burnedThisRound != null ? p.burnedThisRound : p.burnedThisTurn) || 0);
    const fireVuln = Math.max(0, Number(p.fireVulnerable) || 0);
    const flame = Math.max(0, Number(p.emberFlameLevel) || 0);
    return `<div class="faction-box ember${compact ? ' compact' : ''}" title="余烬国度机制：焚烧牌会进入烬墟并累计焚烧数；火焰伤害可被引烬增幅；本局已焚烧 ${Number(p.burnedTotal) || 0} 张">
      <span class="fb-label"><span class="fb-icon">🔥</span>余烬</span><span class="fb-number"><b>${resource}</b>/${cap}</span>
      <span class="fb-sep"></span>
      <span class="fb-label">烬墟</span><span class="fb-number"><b>${burnCount}</b></span>
      ${burnedRound > 0 ? `<span class="fb-sep"></span><span class="fb-label">本轮已焚</span><span class="fb-number"><b>${burnedRound}</b></span>` : ''}
      ${fireVuln > 0 ? `<span class="fb-sep"></span><span class="fb-label">火伤 +${fireVuln}</span>` : ''}
      ${flame > 0 ? `<span class="fb-sep"></span><span class="fb-label">烬火</span><span class="fb-number"><b>${flame}</b></span>` : ''}
    </div>`;
  }
  if (p.civ === 'chrono') {
    const gl = (S.game && S.game.global) || {};
    const seal = gl.time === 'seal';
    const wraiths = Array.isArray(p.summons) ? p.summons.filter(s => s.type === 'timewraith').length : 0;
    const marks = Number(p.markTotal) || 0;
    return `<div class="faction-box chrono${compact ? ' compact' : ''}" title="巡刻者机制：刻痕记录在牌上；时间状态默认流时；墟核召唤时墟虚影；非巡刻者牌最多 3 层刻痕，满层强化">
      <span class="fb-label"><span class="fb-icon">⧗</span>刻痕</span><span class="fb-number"><b>${marks}</b></span>
      <span class="fb-sep"></span>
      <span class="fb-label">时态</span><span class="fb-time ${seal ? 'seal' : 'flow'}">${seal ? '封时' : '流时'}</span>
      <span class="fb-sep"></span>
      <span class="fb-label">虚影</span><span class="fb-number"><b>${wraiths}</b>/3</span>
    </div>`;
  }
  return `<div class="faction-box cn${compact ? ' compact' : ''}" title="古华夏专属机制：机括（用于发动部分机关与武将技能）">
    <span class="fb-label"><span class="fb-icon">⚙</span>机括</span><span class="fb-number"><b>${resource}</b></span>
  </div>`;
}
function summonDef(type) {
  if (C.summons && C.summons[type]) return C.summons[type];
  const c = C.cards && C.cards[type];
  if (c) return { id: type, name: c.name, hp: c.hp || 1, maxHp: c.hp || 1, img: c.img, tokenImg: c.img, desc: c.desc || '' };
  return { id: type, name: type, hp: 1, maxHp: 1, img: '/assets/cards/mummy.png', tokenImg: '/assets/cards/mummy.png', desc: '' };
}
function summonTokenHtml(s, opts = {}) {
  if (!s) return '';
  const def = summonDef(s.type);
  const compact = !!opts.compact;
  const targetable = !!opts.targetable;
  const stanceName = s.type === 'xuanzu' ? ({ fengshi: '锋矢阵', xuanjia: '玄甲阵', qimen: '奇门阵' }[s.stance] || '未开阵') : '';
  const title = `${def.name} · 体力 ${s.hp}/${s.maxHp}${opts.ownerName ? ' · ' + opts.ownerName : ''}${s.type === 'xuanzu' ? ` · 阵纹 ${Number(s.signets) || 0}/3 · ${stanceName}` : ''}\n${def.desc || ''}\n点击可激发【${def.fxSelect || def.fxName || def.name}】主题特效`;
  return `<div class="summon-token ${esc(s.type)}${compact ? ' compact' : ''}${targetable ? ' targetable' : ''}${s.hp <= 0 ? ' dead' : ''}" data-summon-id="${esc(s.uid)}" data-summon-type="${esc(s.type)}" title="${safeUrlTitle(title)}" ${targetable ? `data-act="game-pick-target" data-id="${esc(s.uid)}"` : ''}>
    <img src="${esc(def.tokenImg || def.img)}" alt="${esc(def.name)}" draggable="false" loading="lazy">
    <div class="st-meta"><span>${esc(def.name)}</span><b>${s.hp}/${s.maxHp}</b></div>
    ${s.type === 'xuanzu' ? `<div class="st-xuanzu"><span>◈ 阵纹 ${Number(s.signets) || 0}/3</span><em>${esc(stanceName)}</em></div>` : ''}
  </div>`;
}
function summonZoneHtml(me, actionIndex, xuanzuInfo = null) {
  if (!me || !['ind', 'tide', 'chrono', 'cn', 'ember'].includes(me.civ)) return '';
  const isTide = me.civ === 'tide';
  const isChrono = me.civ === 'chrono';
  const isEmber = me.civ === 'ember';
  const summons = Array.isArray(me.summons) ? me.summons : [];
  if (isEmber) {
    const guard = summons.find(s => s.type === 'jinwei');
    return `<div class="summon-zone ember-summon-zone${guard ? '' : ' is-empty'}">
      <div class="sz-head"><span>场上烬卫</span><small>${guard ? '1/1' : '0/1'}</small></div>
      <div class="sz-tokens">${guard ? summonTokenHtml(guard) : '<div class="summon-slot empty" title="空的烬卫召唤位"><span>空</span></div>'}</div>
      <div class="sz-note">每名角色最多拥有 1 个烬卫。资源牌【烬卫】：消耗 3 余烬召唤 2 体力烬卫；持有者受伤时可令其承受 1 点伤害，每回合限 1 次。</div>
    </div>`;
  }
  if (me.civ === 'cn') {
    const xz = summons.find(s => s.type === 'xuanzu');
    const info = xuanzuInfo || {};
    const stanceName = xz ? ({ fengshi: '锋矢阵', xuanjia: '玄甲阵', qimen: '奇门阵' }[xz.stance] || '未开阵') : '';
    const stanceButtons = xz && info.stances && info.stances.length
      ? `<div class="xuanzu-stances">${info.stances.map(s => `<button type="button" class="btn btn-sm" data-act="game-select-action" data-index="${s.index}" ${S.busy ? 'disabled' : ''} title="${esc(s.hint || '')}">${esc(s.label)}</button>`).join('')}</div>`
      : '';
    const summonButton = xz ? ''
      : `<button type="button" class="summon-trigger ${info.summonIndex != null && info.summonIndex >= 0 ? '' : 'disabled'}" ${info.summonIndex != null && info.summonIndex >= 0 ? `data-act="game-select-action" data-index="${info.summonIndex}"` : 'disabled'} title="消耗 2 点机括，布设玄枢阵盘（2 耐久，场上最多 1 座；可主动替持有者承伤）">布设玄枢阵盘 <small>2⚙</small></button>`;
    return `<div class="summon-zone cn-summon-zone${xz ? '' : ' is-empty'}">
      <div class="sz-head"><span>玄枢阵盘</span><small>${xz ? `阵纹 ${Number(xz.signets) || 0}/3${xz.stance ? ' · ' + stanceName : ''}` : '未布设 · 上限 1 座'}</small></div>
      <div class="sz-tokens">${xz ? summonTokenHtml(xz) : '<div class="summon-slot empty"><span>未布设</span></div>'}</div>
      <div class="sz-note">持有者受到伤害时可主动令阵盘承担最多等于当前耐久的伤害。每回合首次获得护甲、使用计谋牌各蓄 1 枚阵纹（最多 3）。开阵消耗 1 机括 + 1 阵纹：锋矢＝下一张攻击牌伤害/距离 +1；玄甲＝+1 护甲且护甲承伤时反震1；奇门＝下一张计谋牌返还 1 机括。</div>
      ${summonButton}${stanceButtons}
    </div>`;
  }
  const slots = [];
  for (let i = 0; i < 3; i++) {
    if (summons[i]) slots.push(summonTokenHtml(summons[i]));
    else slots.push(`<div class="summon-slot empty" title="${isTide ? '空的汐潮虚影召唤位' : (isChrono ? '空的时墟虚影召唤位' : (isEmber ? '空的烬卫召唤位' : '空的机械召唤位'))}"><span>空</span></div>`);
  }
  const hasAction = actionIndex != null && actionIndex >= 0;
  const zoneClass = isTide ? ' tide-summon-zone' : (isChrono ? ' chrono-summon-zone' : (isEmber ? ' ember-summon-zone' : ''));
  return `<div class="summon-zone${zoneClass}${summons.length ? '' : ' is-empty'}">
    <div class="sz-head"><span>${isTide || isChrono ? '场上虚影' : (isEmber ? '场上烬卫' : '场上机械')}</span><small>${summons.map(s => summonDef(s.type).name).join(' / ') || '—'} · ${summons.length}/3</small></div>
    <div class="sz-tokens">${slots.join('')}</div>
    ${isTide ? '<div class="sz-note">汐核：涨潮 1 个 1 体力虚影 / 退潮 2 个 1 体力虚影；回合结束每只虚影各选择距离 1 的一名敌人造成 1 点伤害。</div>'
      : isChrono ? '<div class="sz-note">墟核：召唤 1 个 1 体力时墟虚影；可替持有者承受一次伤害并退场；最多同时存在 3 个。</div>'
        : isEmber ? '<div class="sz-note">资源牌【烬卫】：消耗 3 余烬召唤 2 体力烬卫。持有者受伤时可令一个烬卫承受 1 点伤害，每回合限 1 次。</div>'
          : `<button type="button" class="summon-trigger ${hasAction ? '' : 'disabled'}" ${hasAction ? `data-act="game-select-action" data-index="${actionIndex}"` : 'disabled'} title="消耗 2 点蒸汽，选择召唤蒸汽弩炮、铁甲推车或自动纺纱机（场上最多 3 个机械造物）">蒸汽召唤机械 <small>2♨</small></button>`}
  </div>`;
}
function armorTitle(p) {
  if (p && p.civ === 'cn') {
    return p.armorExpiresIn != null
      ? `护甲（上限 5）；古华夏护甲两轮后归零，还剩 ${p.armorExpiresIn} 轮`
      : '护甲（上限 5）；古华夏护甲两轮后归零';
  }
  return '护甲（上限 5）';
}
function hpGemsHtml(p, size = '') {
  let s = '';
  for (let i = 1; i <= p.maxHp; i++) s += `<span class="hp-gem ${i <= Math.max(0, p.hp) ? '' : 'off'}">♥</span>`;
  return `<span class="hp-gems">${s}</span>`;
}
function panelHtml(p, opts = {}) {
  const game = S.game;
  const my = meOf(game);
  const isMe = p.id === game.viewerId;
  const lordMode = isLordGame(game);
  const isAlly = !lordMode && p.team === (my ? my.team : null) && !isMe;
  const hero = heroOf(p.heroId); const civ = civOf(p.civ);
  const current = game.turnPlayerId === p.id && !game.ended;
  const targetable = opts.targetable || false;
  const targetDim = !!opts.targetDim;
  const reactFocus = !!opts.reactFocus;
  const targetableIds = opts.targetableIds || new Set();
  const seatLabel = opts.seatLabel || '';
  const seatRelClass = !seatLabel ? '' : (/^下/.test(seatLabel) ? ' next' : (/^上/.test(seatLabel) ? ' prev' : ' across'));
  const classes = ['player-panel', lordMode ? 'lord-panel' : ('team-' + p.team), current ? 'current' : '', !p.alive ? 'dead' : '', targetable ? 'targetable' : '', targetDim ? 'target-dim' : '', reactFocus ? 'react-focus' : ''].filter(Boolean).join(' ');
  const h = heroOf(p.heroId);
  const ts = p.stats || {};
  const tossButtons = !isMe && !game.ended
    ? `<button type="button" class="toss-btn tomato" data-act="throw-item" data-kind="tomato" data-target="${esc(p.id)}" title="向 ${esc(p.name)} 丢番茄（本局被砸 ${ts.tomatoesReceived || 0} 次）">🍅<span>${ts.tomatoesReceived || 0}</span></button><button type="button" class="toss-btn egg" data-act="throw-item" data-kind="egg" data-target="${esc(p.id)}" title="向 ${esc(p.name)} 丢鸡蛋（本局被砸 ${ts.eggsReceived || 0} 次）">🥚<span>${ts.eggsReceived || 0}</span></button>`
    : (isMe ? '' : `<span class="toss-static">被砸 🍅 ${ts.tomatoesReceived || 0} · 🥚 ${ts.eggsReceived || 0}</span>`);
  return `<div class="${classes}" data-pid="${esc(p.id)}" ${targetable ? `data-act="game-pick-target" data-id="${esc(p.id)}"` : ''}>
    <div class="pp-art"><img src="${esc(h.avatar)}" alt="${esc(h.name)}" draggable="false"><span class="pp-civ">${esc(civ.short)} · ${esc(hero.title || '')}</span></div>
    <div class="pp-info">
      <div class="pp-head">${seatLabel ? `<span class="seat-rel${seatRelClass}" title="按出牌顺序：${seatLabel === '下家' ? '你之后的玩家' : (seatLabel === '上家' ? '你之前的玩家' : seatLabel)}">${esc(seatLabel)}</span>` : ''}${profileNameHtml(p, 'pp-name')}${lordMode ? roleCardHtml(p, { compact: true }) : (isMe ? '<span class="pp-you">你</span>' : isAlly ? '<span class="pp-ally">队友</span>' : '<span class="pp-enemy">敌方</span>')}${p.isAI ? '<span class="pp-ai">AI</span>' : ''}${!p.isAI && p.connected === false ? '<span class="pp-ai" title="该玩家可能暂时掉线">离线</span>' : ''}${p.afk ? '<span class="pp-ai afk" title="该玩家已超过挂机时间">挂机</span>' : ''}</div>
      <div class="pp-hero"><span>${esc(civ.name)} · ${esc(h.name)}${p.id === (game.pending && game.pending.playerId) ? ' · 操作中' : ''}</span><button type="button" class="skill-link" data-act="open-hero" data-hero="${esc(h.id)}" title="查看${esc(h.name)}的技能说明">技能</button></div>
      <div class="pp-hprow">${hpGemsHtml(p)}<span class="pp-hpnum">${Math.max(0, p.hp)}/${p.maxHp}</span>${p.armor ? `<span class="pp-stat armor" title="${armorTitle(p)}">🛡 ${p.armor}</span>` : ''}${p.shield ? `<span class="pp-stat shield" title="护盾：先于护甲承受伤害">◈ 护盾 ${p.shield}</span>` : ''}${p.tempShield ? `<span class="pp-stat shield temp" title="临时护盾：先于护甲承受伤害，本回合结束时消散">✦ 临时护盾 ${p.tempShield}</span>` : ''}</div>
      <div class="pp-faction">${factionBoxHtml(p, { compact: true })}</div>
      ${p.tideMarks || p.yinlangBy ? `<div class="pp-tide-marks">${p.tideMarks ? `<span class="pp-marker" title="汐痕：上限2枚；可用于沉驻回复体力；有汐痕时别人对你使用杀需额外弃 1 张牌">◈ 汐痕 ${p.tideMarks}/2</span>` : ''}${p.yinlangBy ? '<span class="pp-marker" title="引浪标记：下个摸牌阶段由鲛歌代摸 4 张并分配">引浪</span>' : ''}</div>` : ''}
      ${Array.isArray(p.summons) && p.summons.length ? `<div class="pp-summons">${p.summons.map(s => summonTokenHtml(s, { compact: true, targetable: targetableIds.has(s.uid), ownerName: p.name })).join('')}</div>` : ''}
      <div class="pp-equips">${equipChipsHtml(p)}</div>
      ${delayedChipsHtml(p) ? `<div class="pp-delayed">${delayedChipsHtml(p)}</div>` : ''}
      <div class="pp-footer"><span class="pp-hand-count">手牌 ${p.handCount}</span>${p.resourceLocked ? '<span class="pp-stat warn" title="经济危机：本轮无法使用资源牌">资源封锁</span>' : ''}${p.cannotAttack ? '<span class="pp-stat warn" title="本回合不能使用攻击牌">禁攻</span>' : ''}${game.turnPlayerId === p.id && p.playLimitRemaining != null ? `<span class="pp-stat warn" title="本回合出牌阶段最多还能使用 ${p.playLimitRemaining} 张牌">本阶段限出 ${p.playLimitRemaining} 张</span>` : ''}${p.skillUsed && p.skillUsed.jieshi ? '' : ''}${tossButtons}</div>
      <div class="pp-buffs">${buffChipsHtml(p.buffs)}</div>
    </div>
    ${!p.alive ? '<div class="pp-dead-overlay">已出局</div>' : ''}
  </div>`;
}

function legalActions() {
  const game = S.game;
  if (!game || !game.pending || game.pending.playerId !== game.viewerId || game.pending.kind !== 'play') return [];
  return game.pending.legalActions || [];
}
function currentSelectedAction() {
  const acts = legalActions();
  const i = S.gameUI ? S.gameUI.selectedActionIndex : null;
  return i != null && acts[i] ? acts[i] : null;
}
function pendingIsMine() {
  return !!(S.game && S.game.pending && S.game.pending.playerId === S.game.viewerId);
}
function myPlayPending() {
  return !!(S.game && S.game.pending && S.game.pending.playerId === S.game.viewerId && S.game.pending.kind === 'play' && !S.game.ended);
}
function computeTargetableIds() {
  const action = currentSelectedAction();
  return action && action.targets ? action.targets.valid : [];
}
function pendingCardUidSet() {
  const a = currentSelectedAction();
  return new Set(a && a.costCards ? a.costCards.valid : []);
}

function phaseName(game) {
  if (!game) return '';
  if (game.ended) return '对局结束';
  return ({ prepare: '准备阶段', judge: '判定阶段', draw: '摸牌阶段', play: '出牌阶段', discard: '弃牌阶段', end: '结束阶段', ended: '回合结束', waiting: '准备中' })[game.phase] || '进行中';
}
function afkVotePanelHtml(game) {
  const v = game && game.afkVote; if (!v || game.ended) return '';
  const yes = Number(v.yesCount) || 0, required = Math.max(1, Number(v.requiredVotes) || 1);
  const voted = Object.keys(v.votes || {}).length, eligible = (v.eligibleIds || []).length;
  let controls = '<span class="afk-vote-result">观战/非真人玩家不参与本票。</span>';
  if (v.viewerIsTarget) controls = '<span class="afk-vote-result">你因超过挂机时间且本回合未出牌被投票；其余真人玩家正在表决。</span>';
  else if (v.canVote) controls = `<button type="button" class="btn btn-sm ${v.myVote === true ? 'btn-gold' : ''}" data-act="afk-vote" data-choice="yes">${v.myVote === true ? '已投赞成' : '赞成请出'}</button><button type="button" class="btn btn-sm ${v.myVote === false ? 'btn-gold' : ''}" data-act="afk-vote" data-choice="no">${v.myVote === false ? '已投反对' : '反对'}</button>`;
  const pct = Math.min(100, Math.round(100 * yes / required));
  return `<section class="afk-vote-panel" role="alert" aria-live="assertive" aria-label="挂机投票">
    <div class="afk-vote-icon" aria-hidden="true">🗳</div>
    <div class="afk-vote-main"><div class="afk-vote-title"><b>挂机投票 · ${esc(v.targetName)}</b><span class="chip">超过挂机时间且本回合未出牌</span></div>
      <p>其余 ${eligible} 位真人玩家投票，赞成票大于半数才能请出该玩家：至少需要 <b>${required}</b> 票。当前已投 ${voted}/${eligible} 人 · 赞成 ${yes} 票。</p>
      <div class="afk-vote-bar" aria-hidden="true"><i style="width:${pct}%"></i></div></div>
    <div class="afk-vote-actions">${controls}<span class="deadline" data-deadline="${Number(v.expiresAt) || 0}" title="挂机投票剩余时间">⏱</span></div>
  </section>`;
}
function turnWaitingHtml(game) {
  if (game.ended) return '';
  const cur = game.turnPlayerId ? playerOf(game, game.turnPlayerId) : null;
  if (game.afkVote) return `<div class="waiting-banner afk-banner"><span class="spinner"></span>挂机投票进行中：等待其余真人玩家表决是否请出 ${esc(game.afkVote.targetName)}…</div>`;
  const p = game.pending;
  if (!p) return `<div class="waiting-banner"><span class="spinner"></span>正在结算…</div>`;
  if (p.playerId === game.viewerId) {
    if (p.kind === 'play') return '';
    return `<div class="waiting-banner"><span class="spinner"></span>正在等待你的选择…</div>`;
  }
  const pl = playerOf(game, p.playerId);
  return `<div class="waiting-banner"><span class="spinner"></span>等待 ${esc(pl ? pl.name : '其他玩家')} 操作…</div>`;
}
function sidePanelHtml() {
  const game = S.game;
  if (!game) return '';
  const hasChat = !game.isTutorial;
  const tab = hasChat && S.gameUI.sideTab === 'chat' ? 'chat' : 'log';
  return `<aside class="game-side ${S.gameUI.sideOpen ? 'open' : ''} ${S.gameUI.logHidden ? 'is-log-hidden' : ''}" id="game-side">
    <div class="side-tabs">
      <button type="button" class="${tab === 'log' ? 'active' : ''}" data-act="side-tab" data-tab="log">战报</button>
      ${hasChat ? `<button type="button" class="${tab === 'chat' ? 'active' : ''}" data-act="side-tab" data-tab="chat">评论${chatUnreadBadgeHtml(S.gameUI.unreadChat)}</button>` : ''}
      <button type="button" class="icon-btn side-close" data-act="side-close" title="收起">✕</button>
    </div>
    ${tab === 'log' ? `<div class="side-body"><div class="log-legend"><span>精简战报</span><em>技能 / 伤害 / 身份揭示高亮</em></div><div class="log-list" id="log-list">${game.log && game.log.length ? logFeedHtml(game.log) : '<div class="empty-note">战斗刚刚开始。</div>'}</div></div>` : `<div class="side-body"><div class="side-hint">自由评论：可以输入文字；随从会在桌边气泡里汇报和互动，不占用评论区。每 2.5 秒最多一条。</div><div class="chat-panel"><div class="chat-log" id="game-chat-log">${chatMessagesHtml(game.chat || [], game.viewerId)}</div><form class="chat-form" data-form="chat" data-context="game">${chatRecipientsHtml('game')}<input id="game-chat-input" data-preserve type="text" maxlength="120" placeholder="说点什么…" autocomplete="off"><button type="submit" class="btn btn-gold">发送</button></form></div></div>`}
  </aside>`;
}
function scrollGameLogToBottom() {
  const log = document.getElementById('log-list');
  if (!log) return;
  log.scrollTop = log.scrollHeight;
  const box = log.closest('.side-body');
  if (box) box.scrollTop = box.scrollHeight;
}
function captureGameLogScrollSnapshot() {
  if (S.view !== 'game' || !S.gameUI || S.gameUI.sideTab !== 'log') return null;
  const side = document.getElementById('game-side');
  if (!side) return null;
  const screen = side.closest('.game-screen');
  if (!screen || screen.classList.contains('log-hidden')) return null;
  if (window.innerWidth <= 1180 && !side.classList.contains('open')) return null;
  const body = side.querySelector('.side-body');
  const list = document.getElementById('log-list');
  if (!body || !list) return null;
  const part = el => ({ top: el.scrollTop, atBottom: el.scrollHeight - el.scrollTop - el.clientHeight <= 10 });
  return { gameId: S.game && S.game.id, body: part(body), list: part(list) };
}
function restoreGameLogScrollSnapshot(snapshot) {
  if (!snapshot || !S.game || snapshot.gameId !== S.game.id || S.view !== 'game' || !S.gameUI || S.gameUI.sideTab !== 'log') return;
  const body = document.querySelector('#game-side .side-body');
  const list = document.getElementById('log-list');
  if (body && snapshot.body && !snapshot.body.atBottom) body.scrollTop = snapshot.body.top;
  if (list && snapshot.list && !snapshot.list.atBottom) list.scrollTop = snapshot.list.top;
}
function updateChatOnlyInGame() {
  // 仅更新战报 / 快捷消息侧栏，避免正在选择牌时整个游戏界面被重置
  const side = document.getElementById('game-side');
  if (!side) { renderApp(); return; }
  const preserved = capturePreserved();
  side.outerHTML = sidePanelHtml();
  restorePreserved(preserved);
  scrollGameLogToBottom();
  const chat = document.getElementById('game-chat-log'); if (chat) chat.scrollTop = chat.scrollHeight;
}

function deadPlayerModalHtml(game) {
  const me = meOf(game), role = game.mode === 'lord' && me && me.role ? (ROLE_META[me.role] || {}).name || '' : '';
  return `<div class="modal-backdrop dead-choice-backdrop" role="dialog" aria-modal="true" aria-label="你已出局">
    <div class="modal dead-choice-modal">
      <div class="dead-choice-mark">✦</div>
      <div class="kick">OUT OF THE FRAY</div>
      <h2>你已出局</h2>
      <p>${role ? `你的身份是「${esc(role)}」。` : ''}本局还没有结束：可以留下观战，看其他玩家决出最后的胜负；也可以现在就退出对局。</p>
      <div class="dead-choice-actions">
        <button type="button" class="btn btn-ghost" data-act="dead-stay">留下继续观看</button>
        <button type="button" class="btn btn-gold" data-act="game-exit">退出对局</button>
      </div>
      <small>退出只会离开这一局，其他玩家会继续对局。</small>
    </div>
  </div>`;
}
function deadPlayerBarHtml() {
  return `<div class="dead-spectator-bar"><span>你已出局 · 正在观战</span><button type="button" class="btn btn-sm btn-ghost" data-act="game-exit">退出对局</button></div>`;
}
function viewGame() {
  const game = S.game;
  if (!game) return shellHtml('home', '<div class="empty-note">没有进行中的对局。</div>');
  if (!S.gameUI.turnClockKey || S.gameUI.turnClockKey !== game.id + ':' + game.round + ':' + game.turnPlayerId) { S.gameUI.turnClockKey = game.id + ':' + game.round + ':' + game.turnPlayerId; S.gameUI.turnClockStart = Date.now(); if (game.turnPlayerId === game.viewerId) S.gameUI.lastTurnSeconds = null; }
  const me = meOf(game); const myPending = pendingIsMine() ? game.pending : null; const acts = legalActions();
  const selAction = currentSelectedAction();
  const targetable = computeTargetableIds();
  const targetableSet = new Set(targetable);
  const myPlay = myPlayPending();
  const modeLabel = game.isTutorial ? '新手教程' : modeName(game.mode);
  const discardPile = Array.isArray(game.discardPile) ? game.discardPile : [];
  const discardTotal = discardPile.length;
  const topDiscard = discardPile[0] || null;
  const opponents = game.players.filter(p => p.id !== game.viewerId);
  const isTargeting = !!(selAction && selAction.targets);
  // 出牌目标选择时亮起可选目标；进入响应窗口后，亮起当前被询问是否响应的玩家。
  const responseFocusId = (game.pending && !game.ended && game.pending.kind !== 'play') ? game.pending.playerId : null;
  const isResponseFocus = !!responseFocusId;
  const targetDimFor = (p) => (isTargeting && !targetableSet.has(p.id) && !((p.summons || []).some(s => targetableSet.has(s.uid))))
    || (isResponseFocus && p.id !== responseFocusId);
  const opponentPanelHtml = (p) => panelHtml(p, {
    targetable: targetableSet.has(p.id),
    targetableIds: targetableSet,
    seatLabel: opponentSeatLabel(game, me, p),
    targetDim: targetDimFor(p),
    reactFocus: isResponseFocus && p.id === responseFocusId
  });
  let opponentsHtml = '';
  if (opponents.length === 1) {
    opponentsHtml = `<div class="opponents">${opponentPanelHtml(opponents[0])}</div>`;
  } else if (opponents.length) {
    // 按实际出牌方向从自己之后排起：下家（左）→ … → 上家（最右 / 末位）。
    const posOrder = opponents.slice().sort((a, b) => {
      const relA = relativeSeatStep(game, me.seat, a.seat);
      const relB = relativeSeatStep(game, me.seat, b.seat);
      return relA - relB;
    });
    const countClass = opponents.length === 4 ? 'count-4' : `count-${Math.min(3, posOrder.length)}`;
    opponentsHtml = `<div class="opponents ${countClass}">${posOrder.map(p => `<div class="opp-slide">${opponentPanelHtml(p)}</div>`).join('')}</div>`;
  }
  const hero = heroOf(me.heroId); const civ = civOf(me.civ);
  const heroActorArt = HERO_ACTOR_ART[me.heroId] || '';
  const canInteract = myPlay && !S.busy;
  const skillGroupsByHero = {};
  if (myPlay) for (let i = 0; i < acts.length; i++) { const a = acts[i]; if (a.type === 'useSkill') { (skillGroupsByHero[a.skillId] = skillGroupsByHero[a.skillId] || []).push(i); } }
  const isSkillSelected = (sid) => selAction && selAction.type === 'useSkill' && selAction.skillId === sid;
  const skillMenu = S.gameUI.skillMenu && skillGroupsByHero[S.gameUI.skillMenu] && skillGroupsByHero[S.gameUI.skillMenu].length > 1 ? S.gameUI.skillMenu : null;
  const tutorialSkillId = hero.civ === 'cn' ? 'tieqi' : 'shengyi';
  const tutorialSkills = game.isTutorial ? hero.skills.filter(s => s.id === tutorialSkillId) : [];
  const visibleHeroSkills = game.isTutorial ? (tutorialSkills.length ? tutorialSkills : hero.skills.slice(0, 1)) : hero.skills;
  const skillsHtml = visibleHeroSkills.map(s => {
    const indexes = skillGroupsByHero[s.id] || [];
    if (s.type === 'active') {
      const disabled = !myPlay || !indexes.length;
      const selected = isSkillSelected(s.id) || S.gameUI.skillMenu === s.id;
      return `<button type="button" class="skill-chip active ${disabled ? 'disabled' : ''} ${selected ? 'skill-selected' : ''}" ${disabled ? 'disabled' : ''} data-act="game-skill" data-skill="${esc(s.id)}" title="${safeUrlTitle(s.name + ' · ' + s.desc)}"><b>${esc(s.name)}</b>${selected && !disabled ? ' · 选择中' : ''}</button>`;
    }
    return `<span class="skill-chip ${s.type}" title="${safeUrlTitle(s.name + ' · ' + s.desc)}"><b>${esc(s.name)}</b>${s.type === 'triggered' ? '触发' : '被动'}</span>`;
  }).join('');
  const sinanIndexes = skillGroupsByHero['sinan'] || [];
  const sinanAction = sinanIndexes.length ? acts[sinanIndexes[0]] : null;
  const sinanHtml = sinanAction ? `<button type="button" class="skill-chip active ${isSkillSelected('sinan') || S.gameUI.skillMenu === 'sinan' ? 'skill-selected' : ''}" data-act="game-skill" data-skill="sinan" title="${safeUrlTitle(sinanAction.label + ' · ' + sinanAction.hint)}"><b>${esc(sinanAction.skillName || '司南')}</b> · 观星</button>` : '';
  const skillMenuHtml = skillMenu ? `<div class="skill-menu">${(skillGroupsByHero[skillMenu] || []).map(i => `<button type="button" data-act="game-select-action" data-index="${i}">${esc(acts[i].label)}<small style="display:block;color:var(--muted);font-size:10.5px;margin-top:2px">${esc(acts[i].hint || '')}</small></button>`).join('')}</div>` : '';

  // hand cards
  const cardActionByUid = {};
  if (myPlay) for (let i = 0; i < acts.length; i++) { if (acts[i].type === 'playCard') cardActionByUid[acts[i].cardUid] = i; }
  const costSet = pendingCardUidSet();
  const costMode = !!(selAction && selAction.costCards);
  const cardSelectMode = !!(selAction && selAction.targets && !selAction.costCards);
  const handHtml = me.hand && me.hand.length ? me.hand.map(inst => {
    const def = cardOf(inst.id);
    const hasAction = cardActionByUid[inst.uid] != null;
    const isCostEligible = costSet.has(inst.uid);
    const isSelected = (selAction && selAction.type === 'playCard' && selAction.cardUid === inst.uid) || (costMode && S.gameUI.selectedCostCardUid === inst.uid);
    let cls = '';
    let clickable = false;
    let badge = '';
    if (myPlay) {
      if (costMode) {
        if (isCostEligible) { cls += ' playable'; clickable = true; badge = '可交/弃'; }
        else cls += ' unplayable';
      } else if (hasAction && !cardSelectMode) { cls += ' playable'; clickable = true; }
      else if (hasAction && cardSelectMode) { cls += ' unplayable'; }
      else cls += ' unplayable';
    } else { cls += ' unplayable'; }
    if (isSelected) cls += ' selected';
    const tooltip = `${def.name} · ${def.typeLabel}\n${def.desc}`;
    return tcardWrapHtml(inst.id, { cls, badge, clickable, title: tooltip, act: clickable ? 'game-pick-card' : '', uid: inst.uid, marks: inst.marks, extra: '' });
  }).join('') : `<div class="hand-empty"><span>手牌为空</span>回合结束前总会摸到新的牌。</div>`;

  // selection hint
  let hint = '';
  if (myPlay) {
    if (!selAction) hint = '点击一张可用的手牌或主动技能。';
    else if (selAction.costCards && selAction.targets) {
      const costDone = !!S.gameUI.selectedCostCardUid; const targetDone = !!S.gameUI.selectedTargetId;
      hint = `${esc(selAction.label)}：${costDone ? '已选费用牌，' : '请选择 1 张手牌作为费用，'}${targetDone ? '目标已选。' : '再选择目标。'}`;
    } else if (selAction.costCards) hint = '请选择 1 张手牌作为费用。';
    else if (selAction.targets) hint = `已选择 ${esc(selAction.label)}<br>请点击亮起的可选目标：亮 = 可攻击 / 可响应，暗 = 本次无法选中。`;
    else hint = '';
  } else if (game.ended) hint = '';
  else if (myPending) hint = '请完成上方的选择。';
  else hint = '等待其他玩家行动…';

  // self targetable
  const selfTargetable = targetableSet.has(me.id);
  const selfResponseFocus = isResponseFocus && responseFocusId === me.id;
  const selfTargetDim = (isTargeting && !selfTargetable && !((me.summons || []).some(s => targetableSet.has(s.uid))))
    || (isResponseFocus && !selfResponseFocus);
  const equipArr = [['weapon', '武器'], ['armor', '护甲'], ['mount', '坐骑'], ['treasure', '圣物']];
  const loadoutHtml = equipArr.map(([slot, label]) => {
    const inst = me.equips ? me.equips[slot] : null;
    if (!inst) return `<div class="equip-slot" title="空的${label}槽"><span>${label}</span></div>`;
    const def = cardOf(inst.id);
    const marks = Number(inst.marks) || 0;
    return `<div class="equip-slot filled${marks ? ' marked' : ''}" title="${safeUrlTitle(def.name + (marks ? ' · 刻痕 ' + marks : '') + ' · ' + def.desc)}"><img src="${def.img}" alt="${esc(def.name)}"><span class="es-name">${esc(def.name)}${marks ? ` <i class="pp-mark-num">✦ ${marks}</i>` : ''}</span></div>`;
  }).join('');
  const tutorialHtml = game.isTutorial && game.tutorial ? tutorialCoachHtml(game) : '';
  const summonActionIndex = myPlay ? acts.findIndex(a => a.type === 'useSkill' && a.skillId === 'steamSummon') : -1;
  const xuanzuSummonIndex = myPlay ? acts.findIndex(a => a.type === 'useSkill' && a.skillId === 'xuanzu') : -1;
  const xuanzuStanceActions = [];
  if (myPlay) for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.type === 'useSkill' && a.skillId === 'kaizhen') xuanzuStanceActions.push({ index: i, label: a.label, hint: a.hint || '' });
  }
  const myTossTotal = me.stats ? ((me.stats.tomatoesThrown || 0) + (me.stats.tomatoesReceived || 0) + (me.stats.eggsThrown || 0) + (me.stats.eggsReceived || 0)) : 0;
  const ornamentsHtml = battleOrnamentsHtml(game, me);

  const mainHtml = `
    <div class="game-screen ${S.gameUI.logHidden ? 'log-hidden' : ''}">
      <header class="game-topbar">
        <div class="gt-brand"><div class="gt-seal"><img src="/assets/ui/brand-emblem.png" alt=""></div><b>跨时空三国杀</b></div>
        <div class="gt-turn"><span class="gt-round">${game.isTutorial ? '教程' : modeLabel} · 第 ${game.round} 轮</span>${game.campaign ? `<span class="chip gauntlet-chip" title="过五关斩六将：当前第 ${game.campaign.stage}/${game.campaign.total} 关；本关胜利奖励 +${game.campaign.reward} 金币，累计已获得 +${game.campaign.coinsEarned} 金币">第 ${game.campaign.stage}/${game.campaign.total} 关 · +${game.campaign.reward} 金币</span>` : ''}<span class="chip">${esc(phaseName(game))}</span>${game.global && game.global.tideSensitive ? `<span class="chip tide-chip ${game.global.tide === 'high' ? 'tide-high' : 'tide-low'}" title="汐渊潮汐：全场共用；海雾/大潮等会改变距离">◈ ${game.global.tide === 'high' ? '涨潮·浪涌' : '退潮·深海'}</span>` : ''}${game.global && game.global.timeSensitive ? `<span class="chip time-chip ${game.global.time === 'seal' ? 'time-seal' : 'time-flow'}" title="巡刻者时间状态：流时偏向进攻与额外摸牌，封时偏向防护${game.global.timeMarkBonus ? '；时潮涌：打出牌获得刻痕时额外 +1' : ''}${game.global.timeDamageMinus ? '；万古凝：所有角色受到的伤害 -1' : ''}">⧗ ${game.global.time === 'seal' ? '封时' : '流时'}${game.global.timeMarkBonus ? ' · 刻痕+1' : ''}${game.global.timeDamageMinus ? ' · 减伤1' : ''}</span>` : ''}${game.global && game.global.fog ? '<span class="chip" title="海雾笼罩：所有角色之间距离 +1">🌫 海雾</span>' : ''}${game.global && game.global.noAttackRange ? '<span class="chip" title="大潮横江：所有角色使用杀无距离限制">🌊 无距</span>' : ''}<span class="gt-turn-name">${game.turnPlayerId && !game.ended ? esc((playerOf(game, game.turnPlayerId) || {}).name || '') + ' 的回合' : (game.ended ? '对局结束' : '')}</span>${game.turnPlayerId && !game.ended && game.afkVote ? `<span class="chip afk-chip" title="正在投票请出挂机玩家">🗳 投票请出 ${esc(game.afkVote.targetName)}</span>` : ''}${game.pending && game.pending.deadline && !game.ended ? `<span class="deadline" data-deadline="${game.pending.deadline}" title="本回合剩余时间；超时将自动结束当前操作；若本回合未出过牌，其余真人玩家可投票请出">⏱</span>` : ''}</div>
        <span class="turn-watch" data-turn-clock="${S.gameUI.turnClockStart || 0}" data-turn-live="${myPlay ? '1' : '0'}" data-turn-last="${S.gameUI.lastTurnSeconds == null ? '' : S.gameUI.lastTurnSeconds}">⏱ 本回合</span>
        <div class="gt-actions">
          <button type="button" class="icon-btn ${!S.gameUI.logHidden && S.gameUI.sideTab === 'log' ? 'is-active' : ''}" data-act="game-toggle-log" title="${S.gameUI.logHidden ? '显示战报' : '隐藏战报'}" aria-expanded="${S.gameUI.logHidden ? 'false' : 'true'}" aria-controls="game-side">📜</button>
          ${!game.isTutorial ? `<button type="button" class="icon-btn" data-act="open-free-chat" title="自由评论">💬${chatUnreadBadgeHtml(S.gameUI.unreadChat)}</button>` : ''}
          <button type="button" class="icon-btn" data-act="open-battle-gallery" title="卡牌与武将图鉴">📖</button>
          <button type="button" class="icon-btn" data-act="open-game-deck" title="查看本局自己的牌组（只读）">🃏</button>
          <button type="button" class="icon-btn" data-act="open-battle-info" title="战场信息：查看所有角色的装备、状态与回合顺序">ⓘ</button>
          ${isLordGame(game) ? '<button type="button" class="identity-tip-btn icon-btn" data-act="identity-help" title="身份信息提示 · 点击查看各身份胜利条件">❗</button>' : ''}
          <button type="button" class="icon-btn" data-act="open-rules-quick" title="规则速查">❔</button>
          ${!game.ended ? `<button type="button" class="icon-btn" data-act="surrender" title="认输">🏳</button>` : ''}
          ${handheldLayoutReturnButton('game-layout-toggle')}
        </div>
      </header>
      ${afkVotePanelHtml(game)}
      <div class="game-board">
        <div class="game-main">
          ${tutorialHtml}
          <div class="opponents-area">${opponentsHtml}</div>
          <div class="table-center">
            <div class="arena-mark" aria-hidden="true"><span>☯</span><em>时空裂隙</em><span>☥</span></div>
            <div class="turn-order">${turnOrderHtml(game)}</div>
            ${mobileTurnOrderHtml(game)}
            <div class="table-info"><div class="table-phase">${esc(phaseName(game))}</div><div class="table-sub">${game.ended ? '对局已经结束' : (game.pending && game.pending.playerId ? `等待 ${esc((playerOf(game, game.pending.playerId) || {}).name || '')} ${game.pending.kind === 'play' ? '出牌' : '响应'}` : '时空流转中')}</div></div>
            <div class="table-piles">
              <button type="button" class="pile deck" data-act="dark-card-info" data-kind="deck" title="牌堆暗牌 · 点击查看说明"><span class="pile-stack"><span class="card-back"></span></span><span>牌堆 <b>${me.deckCount}</b></span></button>
              <button type="button" class="pile discard" data-act="open-discard-pile" title="查看弃牌堆">
                <span class="pile-stack ${discardTotal ? 'has-cards' : ''}">${topDiscard ? `<img class="discard-top" src="${esc(cardOf(topDiscard.id).img)}" alt="${esc(cardOf(topDiscard.id).name)}" draggable="false">` : '∅'}</span>
                <span>弃牌堆 <b>${discardTotal}</b></span>
              </button>
            </div>
            <div class="global-chips">
              ${game.global && game.global.skillLockRemaining ? `<span class="global-chip">技能封锁 · 剩 ${game.global.skillLockRemaining} 轮</span>` : ''}
              ${game.global && game.global.trickLockRemaining ? `<span class="global-chip">计谋封锁 · 剩 ${game.global.trickLockRemaining} 轮</span>` : ''}
              ${game.global && game.global.basicOnlyRemaining ? `<span class="global-chip">仅基础牌 · 剩 ${game.global.basicOnlyRemaining} 轮</span>` : ''}
            </div>
          </div>
          <div class="self-area">
            <div class="self-top">
              <div class="self-hero-panel ${selfTargetable ? 'targetable' : ''} ${selfTargetDim ? 'target-dim' : ''} ${selfResponseFocus ? 'react-focus' : ''}" data-pid="${esc(me.id)}" ${selfTargetable ? `data-act="game-pick-target" data-id="${esc(me.id)}"` : ''}>
                <div class="sh-art ${heroActorArt ? 'has-cutout' : ''}">${heroActorArt ? `<canvas class="sh-actor-canvas" data-ht-actor="${heroActorArt}" data-ht-clip="idle" role="img" aria-label="${esc(hero.name)} 人物待机"></canvas>` : `<img src="${esc(hero.avatar)}" alt="${esc(hero.name)}">`}</div>
                <div class="sh-info">
                  <div class="sh-name-row">${me.userId && !me.isAI ? `<button type="button" class="sh-name profile-link" data-act="open-profile" data-uid="${esc(me.userId)}" title="查看我的主页">${esc(me.name)}</button>` : `<span class="sh-name" title="${esc(hero.name)}">${esc(me.name)}</span>`}<span class="chip gold" style="font-size:10px;padding:1px 6px">${esc(hero.name)}</span>${isLordGame(game) ? roleCardHtml(me) : ''}${game.afkVote && game.afkVote.viewerIsTarget ? '<span class="pp-ai afk" title="其余真人玩家正在投票表决">正在被挂机投票</span>' : ''}</div>
                  <div class="sh-hero-sub"><span>${esc(civ.name)} · ${esc(hero.title)}</span><button type="button" class="skill-link" data-act="open-hero" data-hero="${esc(hero.id)}" title="查看${esc(hero.name)}的技能说明">技能</button></div>
                  <div class="sh-stats">${hpGemsHtml(me)}<span class="sh-hpnum">${Math.max(0, me.hp)}/${me.maxHp}</span><span class="pp-stat armor" title="${armorTitle(me)}">🛡 ${me.armor || 0}</span>${me.shield ? `<span class="pp-stat shield" title="护盾：先于护甲承受伤害">◈ 护盾 ${me.shield}</span>` : ''}${me.tempShield ? `<span class="pp-stat shield temp" title="临时护盾：先于护甲承受伤害，本回合结束时消散">✦ 临时护盾 ${me.tempShield}</span>` : ''}</div>
                  <div class="sh-badges"><span class="pp-stat" title="当前手牌 / 手牌上限">手牌 ${me.handCount}/${Math.max(0, me.hp)}</span>${me.tideMarks ? `<span class="pp-stat tide-mark" title="汐痕：上限2枚；可用于沉驻回复体力；有汐痕时别人对你使用杀需额外弃 1 张牌">◈ 汐痕 ${me.tideMarks}/2</span>` : ''}${me.yinlangBy ? '<span class="pp-stat tide-mark" title="引浪标记：下个摸牌阶段由鲛歌代摸 4 张并分配">引浪</span>' : ''}${me.resourceLocked ? '<span class="pp-stat warn" title="经济危机：本轮无法使用资源牌">资源封锁</span>' : ''}${me.cannotAttack ? '<span class="pp-stat warn">本回合不能攻击</span>' : ''}${game.turnPlayerId === me.id && me.playLimitRemaining != null ? `<span class="pp-stat warn" title="本回合出牌阶段最多还能使用 ${me.playLimitRemaining} 张牌">本阶段限出 ${me.playLimitRemaining} 张</span>` : ''}${me.buffs && me.buffs.length ? `<span class="pp-stat">状态 ${me.buffs.length}</span>` : ''}${myTossTotal ? `<span class="pp-stat toss-stat" title="本局丢出 / 被砸番茄">🍅 ${me.stats.tomatoesThrown || 0}/${me.stats.tomatoesReceived || 0}</span><span class="pp-stat toss-stat" title="本局丢出 / 被砸鸡蛋">🥚 ${me.stats.eggsThrown || 0}/${me.stats.eggsReceived || 0}</span>` : ''}</div>
                  <div class="sh-buffs">${buffChipsHtml(me.buffs)}</div>
                </div>
                ${mobileFollowerAsideHtml(game)}
              </div>
              <div class="self-skills">
                <div class="skill-row">${skillsHtml}${sinanHtml}</div>
                ${skillMenuHtml}
                <div class="self-loadout">
                  <div class="equip-row">${loadoutHtml}</div>
                  <div class="loadout-tokens">
                    ${factionBoxHtml(me)}
                    ${me.delayed && me.delayed.length ? `<div class="token-row">${me.delayed.map(d => `<span class="pp-delayed-chip" title="${safeUrlTitle(cardOf(d.id).desc)}">${esc(cardOf(d.id).name)}</span>`).join('')}</div>` : ''}
                  </div>
                </div>
              </div>
              ${summonZoneHtml(me, summonActionIndex, { summonIndex: xuanzuSummonIndex, stances: xuanzuStanceActions })}
              ${ornamentsHtml}
            </div>
            <div class="self-bottom">
              <div class="hand-zone">
                <div class="hand-head"><span class="hh-title">你的手牌</span><span>${me.handCount} 张${myPlay && selAction ? ' · <b style="color:var(--gold-soft)">选择中</b>' : ''}</span></div>
                <div class="hand-touch-hint touch-hint">长按卡牌放大 · 长按技能看说明 · 点 ⓘ 看战况</div>
                <div class="hand-row" id="hand-row">${handHtml}</div>
              </div>
              <div class="play-controls">
                <div class="play-hint">${hint}</div>
                <div class="play-btns">
                  ${(myPlay && (selAction || S.gameUI.skillMenu)) ? `<button type="button" class="btn btn-ghost" data-act="game-cancel">取消</button>` : ''}
                  ${myPlay ? `<button type="button" class="btn btn-gold" data-act="game-end-play" ${S.busy ? 'disabled' : ''}>结束出牌</button>` : ''}
                </div>
                ${!myPlay && !game.ended ? turnWaitingHtml(game) : ''}
              </div>
            </div>
          </div>
        </div>
        ${sidePanelHtml()}
      </div>
      ${game.ended ? gameOverHtml(game) : ''}
      ${!game.ended && me.alive === false ? (S.gameUI.deadDismissed ? deadPlayerBarHtml() : deadPlayerModalHtml(game)) : ''}
    </div>`;
  setTimeout(function () { if (window.HTActorAnim) window.HTActorAnim.scan(document); }, 0);
  return mainHtml;
}
function turnOrderHtml(game) {
  const players = game.players.slice().sort((a, b) => a.seat - b.seat);
  const curIdx = Math.max(0, players.findIndex(p => p.id === game.turnPlayerId));
  const ordered = game.direction >= 0 ? players : players.slice().reverse();
  return ordered.map((p, i) => {
    const h = heroOf(p.heroId);
    return `<span class="turn-node ${p.id === game.turnPlayerId && !game.ended ? 'current' : ''} ${!p.alive ? 'dead' : ''} ${p.id === game.viewerId ? 'you' : ''}" title="${esc(p.name)} · ${esc(h.name)}"><img src="${esc(h.avatar)}" alt=""></span>${i < ordered.length - 1 ? `<span class="turn-arrow">${game.direction >= 0 ? '→' : '←'}</span>` : ''}`;
  }).join('');
}
function relativeSeatStep(game, fromSeat, toSeat) {
  const n = Math.max(1, game.players.length || 1);
  const dir = game.direction >= 0 ? 1 : -1;
  return (((toSeat - fromSeat) * dir % n) + n) % n;
}
function seatStepLabel(n, step) {
  if (n <= 2) return '对手';
  if (step === 1) return '下家';
  if (step === n - 1) return '上家';
  if (n % 2 === 0 && step === n / 2) return '对家';
  return step < n / 2 ? `下${step}家` : `上${n - step}家`;
}
function opponentSeatLabel(game, me, p) {
  return seatStepLabel(game.players.length, relativeSeatStep(game, me.seat, p.seat));
}
function mobileTurnOrderHtml(game) {
  const me = meOf(game);
  const n = game.players.length;
  const ordered = game.players.map(p => ({ p, step: relativeSeatStep(game, me.seat, p.seat) }))
    .sort((a, b) => a.step - b.step);
  const labels = ordered.map(x => x.step === 0 ? '你' : seatStepLabel(n, x.step));
  const steps = ordered.map(({ p, step }, i) => `${i ? '<span class="mto-arrow" aria-hidden="true">→</span>' : ''}<span class="mto-step${step === 0 ? ' you' : ''}${p.id === game.turnPlayerId && !game.ended ? ' current' : ''}${p.alive === false ? ' dead' : ''}" title="${esc(p.name)}">${step === 0 ? '你' : esc(seatStepLabel(n, step))}</span>`).join('');
  return `<div class="mobile-turn-order" role="group" aria-label="出牌顺序：${esc(labels.join('，'))}"><b>出牌顺序</b>${steps}</div>`;
}
function tutorialCoachHtml(game) {
  const steps = game.tutorial.steps || {};
  const defs = [
    ['play', '打出任意一张牌'], ['attack', '使用攻击牌'], ['defense', '使用防御牌'], ['heal', '使用恢复牌'],
    ['win', '击败对手']
  ];
  const skillName = game.tutorialCiv === 'cn' ? '铁骑' : '圣仪';
  return `<div class="tutorial-coach"><b>基础教学 · 2 人</b><div class="tutorial-steps">${defs.map(([k, label]) => `<span class="tutorial-step ${steps[k] ? 'done' : ''}">${steps[k] ? '✓ ' : ''}${label}</span>`).join('')}</div><span class="tc-tip">本局只启用 1 个简单技能【${skillName}】；不用召唤物、延时计谋或全局事件，试试基础牌吧。</span></div>`;
}

function tcardFaceInnerHtml(c) {
  const cv = civOf(c.civ) || {};
  const shortType = String(c.typeLabel || '').replace(/\s*·\s*/g, '·');
  return `<span class="pc-orn" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    <span class="pc-namebar"><span class="pc-name">${esc(c.name)}</span><span class="pc-type">${esc(shortType)}</span></span>
    <span class="pc-art"><img src="/assets/card-face/${esc(c.faceId || c.id)}.${esc(c.faceExt || 'jpg')}" alt="${esc(c.name)} 插画" loading="lazy" draggable="false"><span class="pc-art-mark" aria-hidden="true">${esc(cv.emblem || '◆')}</span></span>
    <span class="pc-desc"><span class="pc-desc-text">${esc(c.shortDesc || c.desc || '')}</span></span>`;
}
function tcardWrapStatic(cardId) {
  const c = cardOf(cardId);
  return `<div class="tcard pixcard ${c.civ} card-${c.id}">${tcardFaceInnerHtml(c)}</div>`;
}
function cardMarkInfo(c, marks) {
  const n = Math.max(0, Math.floor(Number(marks) || 0));
  return { n, marked: n > 0, enhanced: n >= 3 && c.civ !== 'chrono' };
}
function cardMarkBadgeHtml(c, marks) {
  const m = cardMarkInfo(c, marks);
  if (!m.n) return '';
  return `<span class="tc-mark-badge${m.enhanced ? ' enhanced' : ''}" title="${m.enhanced ? `${m.n} 层刻痕 · 数值已强化` : `${m.n} 层刻痕`}">✦ ${m.n}${m.enhanced ? ' 强化' : ''}</span>`;
}
function tcardWrapSimple(cardId, marks = 0) {
  const c = cardOf(cardId);
  const m = cardMarkInfo(c, marks);
  return `<div class="tcard-wrap" data-card-id="${esc(c.id)}"><div class="tcard pixcard ${c.civ} card-${c.id}${m.marked ? ' marked' : ''}${m.enhanced ? ' enhanced' : ''}">${tcardFaceInnerHtml(c)}</div>${cardMarkBadgeHtml(c, marks)}</div>`;
}
function tcardWrapHtml(cardId, opts = {}) {
  const c = cardOf(cardId);
  const m = cardMarkInfo(c, opts.marks);
  const wrapCls = ['tcard-wrap', opts.cls || '', opts.clickable ? 'clickable' : ''].filter(Boolean).join(' ');
  const data = `${opts.act ? `data-act="${opts.act}"` : ''} ${opts.uid ? `data-uid="${esc(opts.uid)}"` : ''} ${opts.extra || ''}`;
  return `<div class="${wrapCls}" data-card-id="${esc(c.id)}" aria-label="${esc(opts.title || (c.name + ' · ' + c.typeLabel))}" ${data}>
    <div class="tcard pixcard ${c.civ} card-${c.id}${m.marked ? ' marked' : ''}${m.enhanced ? ' enhanced' : ''}">${tcardFaceInnerHtml(c)}</div>
    ${cardMarkBadgeHtml(c, opts.marks)}
    ${opts.badge ? `<span class="tc-badge">${esc(opts.badge)}</span>` : ''}
  </div>`;
}

// ------------------------------------------------------------------ prompt modals
function deadlineHtml(p) {
  if (!p || !p.deadline) return '';
  return `<span class="deadline" data-deadline="${p.deadline}" title="本回合剩余操作时间；超时将按保底选项自动处理，不会由 AI 托管">⏱ 计算中</span>`;
}
function promptSourceCardHtml(cardId, label = '即将被抵消的牌') {
  const def = cardId ? C.cards[cardId] : null;
  if (!def) return '';
  return `<div class="wanwu-source-box">
    <div class="wanwu-source-art">${tcardWrapHtml(def.id, { title: def.name + ' · ' + def.desc, extra: 'style="width:92px"' })}</div>
    <div class="wanwu-source-info">
      <div class="prompt-kicker">${esc(label)}</div>
      <div class="wanwu-source-head"><b>${esc(def.name)}</b><span class="chip">${esc(def.typeLabel || '')}</span></div>
      <div class="wanwu-source-desc">${esc(def.desc || '')}</div>
      ${def.flavor ? `<div class="wanwu-source-flavor">“${esc(def.flavor)}”</div>` : ''}
    </div>
  </div>`;
}
function judgmentOutcomeHtml(title) {
  const outcomes = {
    '锅炉': { red: '获得 1 点蒸汽', black: '本次不获得蒸汽' },
    '大雾封锁': { red: '本回合出牌阶段随机最多使用 2–4 张牌（翻牌后显示数量）', black: '此牌原持有者摸 1 张牌（若存活）' },
    '迟镌': { red: '本次不获得刻痕', black: '该角色所有手牌各获得 1 层刻痕' },
    '经济危机': { red: '摸 1 张牌', black: '本轮无法使用资源牌' }
  };
  const result = outcomes[title] || { red: '按当前牌面效果结算', black: '按当前牌面效果结算' };
  return `<div class="judgment-outcomes" aria-label="翻牌后果"><div class="jo-item red"><b>红</b><span>${esc(result.red)}</span></div><div class="jo-item black"><b>黑</b><span>${esc(result.black)}</span></div></div>`;
}
function promptModalHtml(p) {
  const title = p.title || '请做出选择';
  let body = '';
  if (p.kind === 'defend') {
    const atk = p.attack || {}; const attacker = playerOf(S.game, atk.attackerId); const atkCard = cardOf(atk.cardId);
    body = `<div class="prompt-kicker">响应攻击</div><h2>${esc(title)}</h2>
      <div class="prompt-text">${esc(atk.attackerId === S.game.viewerId ? '你' : (attacker ? attacker.name : '对手'))} 使用【${esc(atkCard.name)}】${atkCard.kind === 'attack' ? `，预计造成 ${atk.damage} 点伤害` : ''}。<br>${esc(p.text || '')}${atk.ignoreShadun ? '<br><span style="color:#ffcb8b">对方拥有祭祀值，本张【冥击】不能被【防反】抵消。</span>' : ''}</div>
      <div class="prompt-cards">${(p.options || []).map(o => `<div data-act="prompt-defend" data-uid="${esc(o.cardUid)}">${tcardWrapHtml(o.cardId, { cls: 'clickable', marks: o.marks, title: cardOf(o.cardId).name + ' · ' + cardOf(o.cardId).desc, extra: 'style="width:118px"' })}</div>`).join('')}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} 不出牌将直接结算伤害。</div><div class="right"><button type="button" class="btn btn-ghost" data-act="prompt-pass" ${S.busy ? 'disabled' : ''}>不出牌</button></div></div>`;
  } else if (p.kind === 'dying') {
    const dyingOptions = p.options || [];
    const dyingCards = dyingOptions.filter(o => !o.skillId);
    const canChenzhu = dyingOptions.some(o => o.skillId === 'chenzhu');
    body = `<div class="prompt-kicker">濒死救援</div><h2>${esc(title)}</h2><div class="prompt-text">${esc(p.text || '')}</div>
      <div class="prompt-cards">${dyingCards.map(o => `<div data-act="prompt-heal" data-uid="${esc(o.cardUid)}">${tcardWrapHtml(o.cardId, { cls: 'clickable', marks: o.marks, title: cardOf(o.cardId).name + ' · ' + cardOf(o.cardId).desc, extra: 'style="width:118px"' })}</div>`).join('')}${canChenzhu ? `<button type="button" class="btn btn-gold dying-chenzhu" data-act="prompt-dying-chenzhu" ${S.busy ? 'disabled' : ''} title="消耗1枚汐痕发动沉驻，回复1点体力；每回合濒死自救限一次">◈ 沉驻 <small>消耗 1 汐痕 · 回 1 血</small></button>` : ''}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} 使用恢复牌或【沉驻】可将体力回复到 0 以上。</div><div class="right"><button type="button" class="btn btn-ghost" data-act="prompt-pass" ${S.busy ? 'disabled' : ''}>放弃自救</button></div></div>`;
  } else if (p.kind === 'judgment') {
    body = `<div class="prompt-kicker">工业判定 · ${esc(title)}</div><h2>${esc(title)}</h2>
      <div class="prompt-text">${esc(p.text || '')}</div>
      ${judgmentOutcomeHtml(title)}
      <div class="judgment-picker">${(p.cards || []).map(c => `<button type="button" class="judgment-card" data-act="prompt-judgment" data-slot="${c.slot}" data-color="${esc(c.color)}" ${S.busy ? 'disabled' : ''} aria-label="翻开一张工业判定牌">
        <span class="judgment-inner">
          <span class="judgment-back"><img src="/assets/ind/judge-back.svg" alt="工业判定卡背" draggable="false"></span>
          <span class="judgment-face ${esc(c.color)}"><b>${c.color === 'red' ? '红' : '黑'}</b><small>${c.color === 'red' ? 'RED' : 'BLACK'}</small></span>
        </span>
      </button>`).join('')}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} 选择一张卡背翻开，红色或黑色会决定结果。</div><div class="right"></div></div>`;
  } else if (p.kind === 'choose' && p.choiceType === 'wanwu') {
    const meta = p.meta || {};
    const playOpt = (p.options || []).find(o => o.value === 'play') || { label: '使用【万物不侵】' };
    const sourceInfo = promptSourceCardHtml(meta.cardId, meta.canceled ? '当前被抵消的牌' : '即将被抵消的牌');
    body = `<div class="prompt-kicker">通用牌 · 响应</div><h2>${esc(title)}</h2>
      <div class="prompt-text">${esc(p.text || '')}</div>
      ${sourceInfo}
      <div class="prompt-cards"><div data-act="prompt-choose" data-value="play">${tcardWrapHtml('wanwubuqin', { cls: 'clickable', title: cardOf('wanwubuqin').name + ' · ' + cardOf('wanwubuqin').desc, extra: 'style="width:118px"' })}</div></div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} ${meta.canceled ? '反制后原牌恢复结算；每打出一张都会反转结果。' : '打出后原牌效果将被抵消；也可以被另一张【万物不侵】反制。'}</div><div class="right"><button type="button" class="btn btn-ghost" data-act="prompt-choose" data-value="skip" ${S.busy ? 'disabled' : ''}>不使用</button><button type="button" class="btn btn-gold" data-act="prompt-choose" data-value="play" ${S.busy ? 'disabled' : ''}>${esc(playOpt.label || '使用【万物不侵】')}</button></div></div>`;
  } else if (p.kind === 'choose') {
    const backOpt = (p.options || []).find(o => o.value === 'back');
    const normalOptions = (p.options || []).filter(o => o.value !== 'back');
    body = `<div class="prompt-kicker">${esc(p.choiceType === 'gugongTarget' ? '技能 · 雇工调度' : p.choiceType === 'hengcheng' ? '技能 · 衡秤' : p.choiceType === 'jieshi' ? '技能 · 借势' : p.choiceType === 'absorb' ? '木乃伊' : p.choiceType === 'summon' ? '工业 · 蒸汽召唤' : p.choiceType === 'spinner' ? '自动纺纱机' : p.choiceType === 'ballista' ? '蒸汽弩炮' : p.choiceType === 'ironcart' ? '铁甲推车' : p.choiceType === 'chongzhi' ? '技能 · 重制' : p.choiceType === 'jixie' ? '机械检修' : p.choiceType === 'tidewraithTarget' ? '汐潮虚影 · 攻击目标' : p.choiceType === 'bagong' ? '罢工停工' : p.choiceType === 'gaoya' || p.choiceType === 'gaoyaTarget' ? '高压泄放' : p.choiceType === 'yuchao' ? '技能 · 驭潮' : p.choiceType === 'yuexiluo' ? '装备 · 月汐螺' : p.choiceType === 'xihui' ? '技能 · 汐回' : p.choiceType === 'huixiang' ? '技能 · 回响' : p.choiceType === 'yinlang' ? '技能 · 引浪' : p.choiceType === 'chenzhu' ? '技能 · 沉驻' : p.choiceType === 'trident' ? '装备 · 三叉戟·破浪' : p.choiceType === 'beilinkai' ? '装备 · 贝鳞铠' : p.choiceType === 'anliu' ? '计谋 · 暗流' : p.choiceType === 'yongxi' ? '基础牌 · 涌息' : p.choiceType === 'jingshijing' ? '装备 · 静时晶' : p.choiceType === 'jingshijingCard' ? '装备 · 静时晶' : p.choiceType === 'dawufengsuoCost' ? '计谋 · 大雾封锁' : p.choiceType === 'xuwendoupeng' ? '装备 · 墟纹斗篷' : p.choiceType === 'timewraith' ? '召唤物 · 时墟虚影' : p.choiceType === 'xuanzuAbsorb' ? '技能 · 玄枢阵盘' : p.choiceType === 'poxiCard' ? '技能 · 破隙' : p.choiceType === 'dingkeCard' ? '技能 · 定刻' : p.choiceType === 'guirunCard' ? '技能 · 归润' : p.choiceType === 'shixiCard' ? '基础牌 · 时息' : p.choiceType === 'liexiyinCard' ? '计谋 · 裂隙引' : p.choiceType === 'shizhuanSource' || p.choiceType === 'shizhuanDest' ? '计谋 · 时转' : p.choiceType === 'canpianCard' ? '事件 · 残片纷落' : p.choiceType === 'gukeshiCard' ? '资源 · 古刻石' : p.choiceType === 'shijihuiCard' ? '资源 · 时祭徽' : p.choiceType === 'chuniwuqiTarget' ? '通用 · 别想要了' : p.choiceType === 'chronoMarkDamage' ? '刻痕 · 时伤' : p.choiceType === 'jinwei' ? '召唤物 · 烬卫' : p.choiceType === 'emberCore' ? '装备 · 烬核容器' : p.choiceType === 'emberBurnPick' ? '焚烧' : p.choiceType === 'emberYinjin' ? '技能 · 引烬' : p.choiceType === 'emberSunlight' || p.choiceType === 'emberSunlightTarget' ? '事件 · 薪火普照' : p.choiceType === 'emberRetrieve' ? '烬墟' : p.choiceType === 'emberSearing' ? '后续 · 焚火缠身' : p.choiceType === 'emberReignite' ? '计谋 · 重燃' : '请选择')}</div><h2>${esc(title)}</h2><div class="prompt-text">${esc(p.text || '')}</div>
      <div class="prompt-options">${normalOptions.map(o => `<button type="button" class="prompt-option" data-act="prompt-choose" data-value="${esc(o.value)}" ${S.busy ? 'disabled' : ''}><span>${esc(o.label)}${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span><span class="arrow">→</span></button>`).join('')}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)}</div><div class="right">${backOpt ? `<button type="button" class="btn btn-ghost" data-act="prompt-choose" data-value="back" ${S.busy ? 'disabled' : ''}>← ${esc(backOpt.label || '返回出牌阶段')}</button>` : ''}</div></div>`;
  } else if (p.kind === 'forcedAttack') {
    body = `<div class="prompt-kicker">${esc(p.title || '立即出牌')}</div><h2>${esc(p.title || '')}</h2><div class="prompt-text">${esc(p.text || '')}</div>
      <div class="prompt-options">${(p.options || []).map(o => `<button type="button" class="prompt-option" data-act="prompt-forced" data-option="${esc(o.id)}" ${S.busy ? 'disabled' : ''}><span>${esc(o.label)}</span><span class="arrow">使用 →</span></button>`).join('')}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} 也可以放弃这次机会。</div><div class="right"><button type="button" class="btn btn-ghost" data-act="prompt-pass" ${S.busy ? 'disabled' : ''}>放弃</button></div></div>`;
  } else if (p.kind === 'discard') {
    const me = meOf(S.game); const chosen = new Set(S.gameUI.tempDiscard || []);
    body = `<div class="prompt-kicker">弃牌阶段</div><h2>${esc(title)}</h2><div class="prompt-text">${esc(p.text || '')}</div><div class="discard-count">已选择 ${chosen.size} / ${p.need} 张</div>
      <div class="prompt-cards" style="justify-content:flex-start">${(me.hand || []).map(inst => {
        const isSel = chosen.has(inst.uid);
        return `<div data-act="prompt-discard-card" data-uid="${esc(inst.uid)}">${tcardWrapHtml(inst.id, { cls: 'clickable ' + (isSel ? 'selected' : ''), marks: inst.marks, title: cardOf(inst.id).name + ' · ' + cardOf(inst.id).desc, extra: 'style="width:98px"' })}</div>`;
      }).join('')}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} 请选择要弃掉的牌。长按或悬停卡牌可查看详情。${p.allowBack ? ' 未确认前可以返回出牌阶段继续出牌。' : ''}</div><div class="right">${p.allowBack ? `<button type="button" class="btn btn-ghost" data-act="prompt-discard-back" ${S.busy ? 'disabled' : ''}>返回出牌阶段</button>` : ''}<button type="button" class="btn btn-gold" data-act="prompt-discard-confirm" ${chosen.size !== p.need || S.busy ? 'disabled' : ''}>确认弃牌（${chosen.size}/${p.need}）</button></div></div>`;
  } else if (p.kind === 'reorder') {
    const order = (S.gameUI.reorder || (p.cards || []).map(c => c.uid));
    const cardByUid = {}; for (const c of p.cards || []) cardByUid[c.uid] = c.id;
    body = `<div class="prompt-kicker">${esc(p.title || '观星')}</div><h2>${esc(p.title || '观星')}</h2><div class="prompt-text">${esc(p.text || '')}</div><div class="reorder-note">从左到右即牌堆顶到牌堆底：最左边会最先被摸到。用箭头调整顺序。</div>
      <div class="reorder-cards">${order.map((uid, i) => { const cid = cardByUid[uid]; const c = cardOf(cid); return `<div class="tcard-wrap" data-uid="${esc(uid)}" data-card-id="${esc(cid)}"><span class="reorder-order">${i + 1}</span><div class="tcard pixcard ${c.civ} card-${c.id}">${tcardFaceInnerHtml(c)}</div><div class="tc-actions" style="position:static;background:none;padding:5px 0 0"><button type="button" data-act="reorder-move" data-uid="${esc(uid)}" data-dir="-1" ${i === 0 ? 'disabled' : ''}>◀</button><button type="button" data-act="reorder-move" data-uid="${esc(uid)}" data-dir="1" ${i === order.length - 1 ? 'disabled' : ''}>▶</button></div></div>`; }).join('')}</div>
      <div class="prompt-actions"><div class="left">${deadlineHtml(p)} 排序完成后确认。</div><div class="right"><button type="button" class="btn btn-gold" data-act="prompt-reorder-confirm" ${S.busy ? 'disabled' : ''}>确认排序</button></div></div>`;
  } else {
    body = `<h2>${esc(title)}</h2><div class="prompt-text">${esc(p.text || '')}</div>`;
  }
  return `<div class="modal-backdrop"><div class="modal prompt-modal" role="dialog" aria-modal="true">${body}</div></div>`;
}

function turnClockText(seconds) { const v = Math.max(0, Math.round(Number(seconds) || 0)); return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }
function updateDeadlines() {
  $$('[data-turn-clock]').forEach(el => { const live = el.dataset.turnLive === '1', last = el.dataset.turnLast; if (live) el.textContent = '⏱ 本回合 ' + turnClockText((Date.now() - Number(el.dataset.turnClock || Date.now())) / 1000); else if (last !== '') el.textContent = '⏱ 出牌用时 ' + turnClockText(last); else el.textContent = '⏱ 等待你的回合'; });
  $$('[data-deadline]').forEach(el => {
    const t = Number(el.dataset.deadline);
    if (!t) return;
    const left = Math.max(0, Math.ceil((t - Date.now()) / 1000));
    el.textContent = left > 0 ? `⏱ ${left} 秒` : '⏱ 即将超时';
    el.classList.toggle('urgent', left <= 12);
  });
}

// ------------------------------------------------------------------ game interaction logic
function selectGameAction(index) {
  const acts = legalActions(); const action = acts[index]; if (!action) return;
  if (S.busy) return;
  S.gameUI.selectedActionIndex = index;
  S.gameUI.selectedTargetId = null;
  S.gameUI.selectedCostCardUid = null;
  S.gameUI.skillMenu = null;
  const needT = !!action.targets, needC = !!action.costCards;
  if (!needT && !needC) {
    // 无需选择目标或费用，立即提交
    S.gameUI.selectedActionIndex = null; S.gameUI.selectedTargetId = null; S.gameUI.selectedCostCardUid = null;
    submitSelectedAction(action, null, null);
    renderApp();
    return;
  }
  sfx('click');
  renderApp();
}
function submitSelectedAction(action, targetId, costUid) {
  const payload = { type: action.type };
  if (action.type === 'playCard') payload.cardUid = action.cardUid;
  else { payload.skillId = action.skillId; payload.mode = action.mode || 'default'; }
  if (action.targets) payload.targetId = targetId;
  if (action.costCards) payload.costCardUid = costUid;
  sendGameAction(payload);
}
function checkSelectionAndSend() {
  const action = currentSelectedAction(); if (!action) return;
  const ui = S.gameUI;
  const needT = !!action.targets, needC = !!action.costCards;
  if ((needT && !ui.selectedTargetId) || (needC && !ui.selectedCostCardUid)) return;
  const targetId = needT ? ui.selectedTargetId : null;
  const costUid = needC ? ui.selectedCostCardUid : null;
  ui.selectedActionIndex = null; ui.selectedTargetId = null; ui.selectedCostCardUid = null; ui.skillMenu = null;
  submitSelectedAction(action, targetId, costUid);
  renderApp();
}
async function sendGameAction(action) {
  if (S.busy) return;
  if (!S.game) return;
  S.busy = true; S.gameUI.sending = true;
  try {
    await api('/api/game/action', { method: 'POST', body: { gameId: S.game.id, action } });
    // 服务器会通过 SSE 推送新状态；如果对手/系统没有立即推送，短暂保险
    setTimeout(() => {
      if (S.busy && S.gameUI && S.gameUI.sending) { S.busy = false; S.gameUI.sending = false; }
    }, 1500);
  } catch (e) {
    S.busy = false; S.gameUI.sending = false;
    toast(e.message || '操作失败', 'error');
    refreshMe();
    renderApp();
  }
}
async function sendInteraction(kind, targetId) {
  // 丢番茄 / 丢鸡蛋是独立的表情互动：不占用 S.busy，不清空选牌 / 技能菜单，
  // 也不会进入对局动作队列。即使正在选牌或等待目标时也能照常丢。
  if (!S.game || S.game.ended || S.interactionBusy) return;
  if (!['tomato', 'egg'].includes(kind) || !targetId) return;
  S.interactionBusy = true;
  try {
    await api('/api/game/interact', { method: 'POST', body: { gameId: S.game.id, targetId, kind } });
  } catch (e) {
    toast(e.message || '互动失败', 'error');
  } finally {
    S.interactionBusy = false;
  }
}
function refreshMe() {
  if (!S.token) return;
  api('/api/me').then(st => { if (st && st.user) applyState(st, { keepModal: true }); }).catch(() => {});
}

function onPickCard(uid) {
  if (!myPlayPending() || S.busy) return;
  const action = currentSelectedAction();
  const costSet = pendingCardUidSet();
  if (action && action.costCards) {
    if (!costSet.has(uid)) { toast('请选择高亮的费用牌', 'error'); return; }
    S.gameUI.selectedCostCardUid = S.gameUI.selectedCostCardUid === uid ? null : uid;
    if (action.targets && !S.gameUI.selectedTargetId) renderApp();
    else if (!action.targets) checkSelectionAndSend();
    else checkSelectionAndSend();
    return;
  }
  const acts = legalActions();
  const idx = acts.findIndex(a => a.type === 'playCard' && a.cardUid === uid);
  if (idx >= 0) {
    if (currentSelectedAction() && currentSelectedAction().targets) {
      const cur = currentSelectedAction();
      if (cur.type === 'playCard' && cur.cardUid === uid) { resetSelection(); renderApp(); return; }
    }
    selectGameAction(idx);
  } else {
    toast('这张牌现在不能使用', 'error');
  }
}
function onPickTarget(pid) {
  if (!myPlayPending() || S.busy) return;
  const action = currentSelectedAction(); if (!action || !action.targets) return;
  if (!action.targets.valid.includes(pid)) return;
  S.gameUI.selectedTargetId = pid;
  if (action.costCards && !S.gameUI.selectedCostCardUid) { renderApp(); return; }
  checkSelectionAndSend();
}
function onSkillClick(skillId) {
  if (!myPlayPending() || S.busy) return;
  const idxs = legalActions().map((a, i) => ({ a, i })).filter(x => x.a.type === 'useSkill' && x.a.skillId === skillId).map(x => x.i);
  if (!idxs.length) { toast('这个技能现在无法发动', 'error'); return; }
  if (idxs.length === 1) { selectGameAction(idxs[0]); return; }
  S.gameUI.skillMenu = S.gameUI.skillMenu === skillId ? null : skillId;
  S.gameUI.selectedActionIndex = null; S.gameUI.selectedTargetId = null; S.gameUI.selectedCostCardUid = null;
  renderApp();
}
function onSkillAction(index) {
  const a = legalActions()[index]; if (!a) return;
  S.gameUI.skillMenu = null;
  selectGameAction(index);
}

async function doSurrender() {
  if (S.busy) return;
  closeModal();
  if (!S.game) return;
  S.busy = true;
  try {
    await api('/api/game/surrender', { method: 'POST', body: {} });
  } catch (e) { toast(e.message || '操作失败', 'error'); S.busy = false; refreshMe(); }
}

// ------------------------------------------------------------------ game over
function gameOverHtml(game) {
  const me = meOf(game); const won = game.winnerTeam && game.winnerTeam === game.viewerTeam;
  const draw = !game.winnerTeam;
  const gauntlet = game.mode === 'gauntlet' && game.campaign ? game.campaign : null;
  const title = draw ? '平局' : (won ? (gauntlet && gauntlet.cleared ? '通关' : '胜利') : '惜败');
  const lordMode = isLordGame(game);
  const teamHtml = (team, label) => {
    const members = game.players.filter(p => p.team === team).sort((a, b) => a.seat - b.seat);
    const isWin = game.winnerTeam === team;
    return `<div class="go-team ${isWin ? 'win' : ''}"><h4>${label} ${isWin ? '· 获胜' : ''}</h4><div class="go-members">${members.map(p => { const h = heroOf(p.heroId); return `<div class="go-member"><img src="${esc(h.avatar)}" alt=""><div><div class="gm-name">${esc(p.name)}${p.id === game.viewerId ? '（你）' : ''}</div><div style="color:var(--muted);font-size:10.5px">${lordMode ? roleCardHtml(p, { compact: true }) + ' ' : ''}${esc(h.name)} · ${esc(civOf(p.civ).short)}${p.alive ? '' : ' · 已出局'}</div></div><span class="gm-sub">伤害 ${p.stats ? p.stats.damageDealt : 0}<br>出牌 ${p.stats ? p.stats.cardsPlayed : 0}</span></div>`; }).join('')}</div></div>`;
  };
  const myStats = (me && me.stats) || { damageDealt: 0, cardsPlayed: 0, skillsUsed: 0, healing: 0 };
  const summary = game.matchSummary || null;
  const unlockedAch = summary && Array.isArray(summary.achievementsUnlocked) ? summary.achievementsUnlocked.map(achievementOf).filter(Boolean) : [];
  const starBlock = summary && !game.isTutorial ? `<div class="match-star-block">
    <div class="match-star-head"><span>本局星级</span>${matchStarsHtml(summary.stars, { cls: 'lg' })}<b>${summary.stars} / 3</b></div>
    <div class="match-star-traits">${starDetailTagsHtml(summary)}</div>
    ${unlockedAch.length ? `<div class="match-achievements"><span>成就解锁</span>${unlockedAch.map(a => `<span class="chip gold" title="${esc(a.desc)}">${esc(a.icon || '🏅')} ${esc(a.name)}</span>`).join('')}</div>` : ''}
  </div>` : '';
  const canRematch = !game.isTutorial || true;
  let actions = '';
  let note = '';
  if (game.isTutorial) {
    if (won) {
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="game-exit">返回大厅</button><button type="button" class="btn btn-lg" data-act="tutorial-again" data-civ="${esc(game.tutorialCiv)}">再练一局</button>`;
      note = '教程完成！你已掌握基础流程，去单人征战或联机大厅试试吧。';
    } else {
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="tutorial-again" data-civ="${esc(game.tutorialCiv)}">再来一次</button><button type="button" class="btn btn-lg" data-act="game-exit">返回大厅</button>`;
      note = '别灰心！记得使用防御牌与恢复牌，并尽量让手牌发挥作用。';
    }
  } else if (gauntlet) {
    const stageReward = Number(game.coinReward) || 0;
    if (gauntlet.awaitingNext) {
      const next = gauntlet.nextOpponent;
      const nextNote = next ? `下一关对手体力 +${next.bonusHp}，${next.difficulty === 'hard' ? '困难' : '普通'} AI。` : '';
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="gauntlet-next">继续第 ${gauntlet.stage + 1} 关</button><button type="button" class="btn btn-lg" data-act="game-exit">结束挑战</button>`;
      note = `第 ${gauntlet.stage}/${gauntlet.total} 关已通过，获得 +${stageReward} 金币；本次累计 +${Number(gauntlet.coinsEarned) || 0} 金币。${nextNote}`;
    } else if (gauntlet.cleared) {
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="game-rematch">再闯一次</button><button type="button" class="btn btn-lg" data-act="game-exit">返回大厅</button>`;
      note = `完整通过 ${gauntlet.total} 关，共击败 ${gauntlet.total} 名对手；本次累计获得 +${Number(gauntlet.coinsEarned) || 0} 金币。`;
    } else {
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="game-rematch">重新挑战</button><button type="button" class="btn btn-lg" data-act="game-exit">返回大厅</button>`;
      note = `止步第 ${gauntlet.stage}/${gauntlet.total} 关；本次累计获得 +${Number(gauntlet.coinsEarned) || 0} 金币。`;
    }
  } else if (game.isRoomGame) {
    if (S.room && S.room.isHost) {
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="room-rematch">返回房间 · 再来一局</button><button type="button" class="btn btn-lg" data-act="room-leave-after">离开房间</button>`;
      note = '你可以在房间里调整座位并再次开始。';
    } else {
      actions = `<button type="button" class="btn btn-gold btn-lg" data-act="room-leave-after">离开房间</button>`;
      note = '等待房主发起再来一局，或先离开房间。';
    }
  } else {
    actions = `<button type="button" class="btn btn-gold btn-lg" data-act="game-rematch">再来一局</button><button type="button" class="btn btn-lg" data-act="game-exit">返回大厅</button>`;
    note = '再来一局会重新洗牌，并让 AI 重新选择武将。';
  }
  const confetti = (won && !game.isTutorial) ? Array.from({ length: 34 }).map((_, i) => {
    const colors = ['#f2d08d', '#c99a51', '#7a6bd8', '#5ac6ab', '#e6e8f0'];
    const left = (i * 31 + 7) % 100, dx = ((i * 53) % 240) - 120, dur = 2.4 + ((i * 37) % 17) / 10, delay = (i * 13 % 14) / 10;
    return `<span class="confetti" style="left:${left}%;background:${colors[i % colors.length]};--dx:${dx}px;animation-duration:${dur}s;animation-delay:${delay}s"></span>`;
  }).join('') : '';
  const firstTeam = (game.players || []).find(p => p.seat === game.startingSeat)?.team || 'A';
  const teamLabel = (team) => lordMode ? (team === 'A' ? '主公方' : team === 'B' ? '反贼' : team === 'C' ? '内奸' : `队伍 ${team}`) : (game.mode === '2v2' ? `队伍 ${team}` : (team === firstTeam ? '先手方' : '后手方'));
  const teamCodes = lordMode ? ['A', 'B', 'C'].filter(t => game.players.some(p => p.team === t)) : ['A', 'B'];
  const teamsHtml = lordMode
    ? `<div class="gameover-teams ${teamCodes.length === 3 ? 'lord-teams' : ''}">${teamCodes.map(t => teamHtml(t, teamLabel(t))).join('<div class="go-vs">VS</div>')}</div>`
    : `<div class="gameover-teams">${teamCodes.map(t => teamHtml(t, teamLabel(t))).join('<div class="go-vs">VS</div>')}</div>`;
  const subtitle = gauntlet
    ? (draw ? '这次连续挑战止步于此，调整后可以再闯一次。' : won ? (gauntlet.cleared ? '你完成了整段过五关斩六将。' : '你赢下了这一关，下一关的对手更强。') : '这次连续挑战到此为止，调整后再来。')
    : (draw ? '双方势均力敌，时空裂隙暂时闭合。' : won ? (game.isTutorial ? '你成功掌握了这场文明对决的基础节奏。' : lordMode ? '你的身份阵营赢得了这局时空身份战。' : '你的策略压过了对手，赢得了这场时空对决。') : (game.isTutorial ? '这次差一点，再试一次吧。' : lordMode ? '这局你的身份阵营没能取胜，调整判断后再战一场。' : '对手略胜一筹，调整策略后再战一场。'));
  return `<div class="gameover-backdrop"><div class="gameover-card ${won ? 'win' : 'lose'}">
    ${confetti ? `<div class="confetti-wrap">${confetti}</div>` : ''}
    <div class="gameover-kicker">${gauntlet ? `过五关斩六将 · 第 ${gauntlet.stage}/${gauntlet.total} 关` : game.isTutorial ? '新手教程 · 完成' : lordMode ? '主公身份局 · 结算' : game.isRoomGame ? '联机对局 · 结算' : '对局结算'}</div>
    <div class="gameover-title">${title}</div>
    <div class="gameover-sub">${subtitle}</div>
    ${starBlock}
    ${teamsHtml}
    ${!game.isTutorial ? `<div class="gameover-coin">🪙 ${gauntlet ? '本关金币奖励' : '本局金币奖励'} <b>+${Number(game.coinReward) || 0}</b>${draw ? ' · 平局' : won ? ' · 胜利' : ' · 参与'}</div>` : ''}
    <div class="gameover-stats">
      <div class="stat-box"><b>${myStats.damageDealt || 0}</b><span>造成伤害</span></div>
      <div class="stat-box"><b>${myStats.cardsPlayed || 0}</b><span>使用卡牌</span></div>
      <div class="stat-box"><b>${myStats.skillsUsed || 0}</b><span>发动技能</span></div>
      <div class="stat-box"><b>${myStats.healing || 0}</b><span>回复体力</span></div>
    </div>
    <div class="gameover-actions">${actions}</div>
    ${note ? `<div class="gameover-note">${esc(note)}</div>` : ''}
  </div></div>`;
}
function maybePlayEndSound(game) {
  if (!game || !game.ended) return;
  const won = game.winnerTeam && game.winnerTeam === game.viewerTeam;
  setTimeout(() => sfx(won ? 'win' : 'lose'), 180);
}
// ------------------------------------------------------------------ log fx
let cardPlaybackQueue = [];
let cardPlaybackRunning = false;
let cardPlaybackToken = 0;
let cardPlaybackGameId = null;

function clearCardPlayback() {
  cardPlaybackToken++;
  cardPlaybackQueue = [];
  cardPlaybackRunning = false;
  cardPlaybackGameId = null;
  const fxRoot = document.getElementById('fx-root');
  if (fxRoot) fxRoot.querySelectorAll('.ai-play-reveal').forEach(el => el.remove());
  document.querySelectorAll('.ai-play-target').forEach(el => el.classList.remove('ai-play-target'));
}
function queueCardPlayback(items) {
  if (!items || !items.length || !S.game) return;
  if (cardPlaybackGameId && cardPlaybackGameId !== S.game.id) clearCardPlayback();
  cardPlaybackGameId = S.game.id;
  cardPlaybackQueue.push(...items);
  if (cardPlaybackQueue.length > 16) cardPlaybackQueue = cardPlaybackQueue.slice(-16);
  if (!cardPlaybackRunning) runCardPlayback();
}
async function runCardPlayback() {
  if (cardPlaybackRunning) return;
  cardPlaybackRunning = true;
  const token = cardPlaybackToken;
  while (cardPlaybackQueue.length) {
    if (token !== cardPlaybackToken) return;
    const item = cardPlaybackQueue.shift();
    if (!S.game || S.game.id !== item.gameId || S.view !== 'game') { if (token === cardPlaybackToken) clearCardPlayback(); return; }
    await showCardPlayback(item);
    if (token !== cardPlaybackToken) return;
  }
  if (token === cardPlaybackToken) cardPlaybackRunning = false;
}
function showCardPlayback(item) {
  return new Promise((resolve) => {
    const game = S.game;
    const fxRoot = document.getElementById('fx-root');
    const card = C.cards[item.cardId];
    if (!game || !fxRoot || !card) { resolve(); return; }
    const actor = playerOf(game, item.actorId);
    const target = item.targetId ? playerOf(game, item.targetId) : null;
    const actorHero = actor ? heroOf(actor.heroId) : null;
    const isAIPlay = !!(actor && actor.isAI);
    const sideLabel = isLordGame(game) ? (actor && actor.isAI ? 'AI 出牌' : '角色出牌') : (actor && actor.isAI ? 'AI 出牌' : (actor && actor.team === game.viewerTeam ? '队友出牌' : '对手出牌'));
    const verb = item.logType === 'equip' ? '装备了' : '使用了';
    let targetChip = '';
    if (target) {
      const tLabel = target.id === game.viewerId ? '你' : (actor && target.id === actor.id ? '自己' : target.name);
      targetChip = `<span class="chip gold">目标 · ${esc(tLabel)}</span>`;
    }
    const el = document.createElement('div');
    el.className = 'ai-play-reveal' + (card.civ === 'tide' ? ' tide-play' : '');
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="aipr-banner">
        ${actorHero ? `<img src="${esc(actorHero.avatar)}" alt="">` : ''}
        <span class="aipr-tag">${esc(sideLabel)}</span>
        <span class="aipr-actor">${esc(actor ? actor.name : '')}</span>
      </div>
      <div class="aipr-panel">
        <div class="tcard chp-card pixcard ${card.civ} card-${card.id}">${tcardFaceInnerHtml(card)}</div>
        <div class="chp-info">
          <div class="chp-kicker">${esc(sideLabel)} · ${esc(card.typeLabel)}</div>
          <div class="chp-name">${esc(card.name)}</div>
          <div class="chp-label">${esc(actor ? actor.name : '')} ${verb}</div>
          <div class="chp-desc">${esc(card.desc)}</div>
          <div class="chp-meta">${targetChip}<span class="chip">${esc(card.typeLabel)}</span></div>
        </div>
      </div>`;
    fxRoot.appendChild(el);
    const panelEl = el.querySelector('.aipr-panel');
    const bannerEl = el.querySelector('.aipr-banner');
    const actorEl = panelElForPlayer(item.actorId);
    let dx = 0, dy = 0;
    if (actorEl && panelEl) {
      const actorRect = actorEl.getBoundingClientRect();
      const panelRect = panelEl.getBoundingClientRect();
      dx = (actorRect.left + actorRect.width / 2) - (panelRect.left + panelRect.width / 2);
      dy = (actorRect.top + actorRect.height / 2) - (panelRect.top + panelRect.height / 2);
    }
    if (panelEl && panelEl.animate) {
      panelEl.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(.2) rotate(-8deg)`, opacity: 0 },
        { transform: 'translate(0px, 0px) scale(1.035) rotate(0deg)', opacity: 1, offset: .7 },
        { transform: 'translate(0px, 0px) scale(1) rotate(0deg)', opacity: 1 }
      ], { duration: 360, easing: 'cubic-bezier(.18,.8,.24,1)', fill: 'both' });
    }
    if (bannerEl && bannerEl.animate) {
      bannerEl.animate([
        { transform: 'translateY(8px)', opacity: 0 },
        { transform: 'translateY(0)', opacity: 1 }
      ], { duration: 280, delay: 110, easing: 'ease-out', fill: 'both' });
    }
    if (target && item.targetId) {
      const tEl = panelElForPlayer(item.targetId);
      if (tEl) {
        tEl.classList.remove('ai-play-target'); void tEl.offsetWidth; tEl.classList.add('ai-play-target');
        setTimeout(() => tEl.classList.remove('ai-play-target'), isAIPlay ? 1550 : 1150);
      }
    }
    sfx('play');
    // AI 出牌展示放慢一些，让玩家看清牌名、目标与效果；在线真人对手仍保持较快节奏。
    const shownAt = isAIPlay ? 1750 : 1220;
    setTimeout(() => {
      if (panelEl && panelEl.animate) {
        panelEl.animate([
          { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
          { transform: 'translate(0px, -18px) scale(.97)', opacity: 0 }
        ], { duration: 160, easing: 'ease-in', fill: 'both' });
      }
      setTimeout(() => { el.remove(); resolve(); }, 170);
    }, shownAt);
  });
}

function handleLogFx(newLogs) {
  if (!newLogs || !newLogs.length) return;
  const fxRoot = document.getElementById('fx-root');
  if (!fxRoot) return;
  const viewerId = S.game ? S.game.viewerId : null;
  const events = [];
  const reveals = [];
  for (const l of newLogs) {
    if (S.game && (l.type === 'play' || l.type === 'equip') && l.actorId && l.cardId && C.cards[l.cardId] && l.actorId !== viewerId) {
      reveals.push({ gameId: S.game.id, actorId: l.actorId, cardId: l.cardId, targetId: l.targetId || null, logType: l.type });
      continue;
    }
    if (['play', 'damage', 'heal', 'resource', 'armor', 'summon', 'turn', 'defend', 'equip', 'end', 'interaction', 'chat', 'death'].includes(l.type)) events.push(l);
  }
  if (reveals.length) queueCardPlayback(reveals);
  const subset = events.slice(-9);
  let idx = 0;
  for (const l of subset) {
    setTimeout(() => playLogFx(l), idx * 140);
    idx++;
  }
  // 声音与结束音单独处理，避免延迟过久
  const types = new Set(newLogs.map(l => l.type));
  if (types.has('defend')) sfx('defend');
  if (types.has('equip')) sfx('equip');
}
function playLogFx(l) {
  const fxRoot = document.getElementById('fx-root'); if (!fxRoot) return;
  if (l.type === 'death' && l.summonExplode) {
    floatForPlayer(l.actorId, '💥 机械爆裂', 'explode');
    sfx('damage');
    return;
  }
  if (l.type === 'turn') {
    const el = document.createElement('div'); el.className = 'turn-banner'; el.textContent = l.text.replace(/[—\s]+/g, ' ').trim(); fxRoot.appendChild(el);
    setTimeout(() => el.remove(), 1800); sfx('turn'); return;
  }
  if (l.type === 'play' && l.cardId && C.cards[l.cardId]) {
    const c = C.cards[l.cardId];
    const el = document.createElement('div'); el.className = 'fx-card-pop' + (c.civ === 'tide' ? ' tide-card-pop' : '');
    el.innerHTML = `<img src="${esc(c.img)}" alt=""><div class="fx-card-name">${esc(c.name)}</div>`;
    fxRoot.appendChild(el); setTimeout(() => el.remove(), 1100); sfx('play'); return;
  }
  if (l.type === 'damage') {
    const el = floatForPlayer(l.targetId, `-${l.amount}`, 'damage');
    if (el) { shakeForPlayer(l.targetId); sfx('damage'); }
    return;
  }
  if (l.type === 'heal') { if (l.actorId) floatForPlayer(l.actorId, `+${l.amount}`, 'heal'); sfx('heal'); return; }
  if (l.type === 'resource') { if (l.actorId) floatForPlayer(l.actorId, `${l.amount > 0 ? '+' : ''}${l.amount} 资源`, 'resource'); sfx('resource'); return; }
  if (l.type === 'armor') { if (l.actorId) floatForPlayer(l.actorId, `+${l.amount} 护甲`, 'armor'); return; }
  if (l.type === 'summon') {
    if (l.targetId) {
      if (!playSummonActionFx(l) && l.actorId) {
        const def = (C.summons && C.summons[summonTypeFromLog(l)]) || null;
        floatForPlayer(l.actorId, `【${def ? def.name : '召唤物'}】行动`, 'summon');
        sfx('summon');
      }
      return;
    }
    const type = summonTypeFromLog(l);
    const def = type && C.summons && C.summons[type];
    if (def) {
      if (l.actorId) {
        const label = l.amount ? `+${l.amount} ${def.name}` : `召唤 ${def.name}`;
        floatForPlayer(l.actorId, label, 'summon');
      }
      sfx('summon');
      return;
    }
    if (l.actorId) floatForPlayer(l.actorId, `+${l.amount || 1} 木乃伊`, 'summon');
    sfx('summon');
    return;
  }
  if (l.type === 'interaction') { playTossFx(l); sfx('toss'); return; }
  if (l.type === 'chat') { playChatBubbleFx(l); sfx('chat'); return; }
  if (l.type === 'end') { /* 结算音由 maybePlayEndSound 处理 */ }
}
function panelElForPlayer(id) {
  return document.querySelector(`.player-panel[data-pid="${cssEscape(id)}"], .self-hero-panel[data-pid="${cssEscape(id)}"]`);
}
function playChatBubbleFx(log) {
  const fxRoot = document.getElementById('fx-root');
  if (!fxRoot) return;
  const el = panelElForPlayer(log.actorId);
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble-fx' + (S.game && log.actorId === S.game.viewerId ? ' me' : '');
  bubble.textContent = log.message || log.text || '';
  if (el) {
    const r = el.getBoundingClientRect();
    bubble.style.left = Math.max(12, Math.min(window.innerWidth - 190, r.left + r.width / 2)) + 'px';
    bubble.style.top = Math.max(70, r.top - 12) + 'px';
  } else {
    bubble.style.left = '50%';
    bubble.style.top = '90px';
  }
  fxRoot.appendChild(bubble);
  setTimeout(() => bubble.remove(), 3000);
}
function playTossFx(log) {
  const fxRoot = document.getElementById('fx-root');
  if (!fxRoot) return;
  const emoji = log.kind === 'egg' ? '🥚' : '🍅';
  const sourceEl = panelElForPlayer(log.actorId);
  const targetEl = panelElForPlayer(log.targetId);
  if (!targetEl) return;
  const tr = targetEl.getBoundingClientRect();
  const sr = sourceEl ? sourceEl.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight - 120, width: 0, height: 0 };
  const sx = sr.left + sr.width / 2, sy = sr.top + sr.height / 2;
  const tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
  const projectile = document.createElement('div');
  projectile.className = 'toss-projectile';
  projectile.textContent = emoji;
  projectile.style.left = sx + 'px';
  projectile.style.top = sy + 'px';
  fxRoot.appendChild(projectile);
  const dx = tx - sx, dy = ty - sy;
  const anim = projectile.animate([
    { transform: 'translate(-50%,-50%) scale(.85) rotate(0deg)', opacity: 1 },
    { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - 110}px)) scale(1.25) rotate(220deg)`, offset: 0.52, opacity: 1 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1) rotate(420deg)`, opacity: 1 }
  ], { duration: 620, easing: 'cubic-bezier(.22,.8,.2,1)', fill: 'forwards' });
  const finish = () => {
    projectile.remove();
    targetEl.classList.remove('toss-hit');
    void targetEl.offsetWidth;
    targetEl.classList.add('toss-hit');
    const splat = document.createElement('div');
    splat.className = 'toss-splat ' + (log.kind === 'egg' ? 'egg' : 'tomato');
    splat.innerHTML = `<span>${emoji}</span><i></i><i></i>`;
    splat.style.left = tx + 'px';
    splat.style.top = ty + 'px';
    fxRoot.appendChild(splat);
    setTimeout(() => splat.remove(), 900);
    setTimeout(() => targetEl.classList.remove('toss-hit'), 680);
  };
  if (anim && anim.finished) anim.finished.then(finish).catch(finish); else setTimeout(finish, 640);
}
const SUMMON_FX_STYLE = {
  tidewraith: { color: '#7ee8f7', color2: '#f1cf87', sound: 'summonTide' },
  ballista: { color: '#ffb35d', color2: '#ff6a3b', sound: 'summonCannon' },
  spinner: { color: '#b9ddeb', color2: '#7ce4da', sound: 'summonSteam' },
  ironcart: { color: '#e5c58f', color2: '#ffe0a4', sound: 'summonIron' },
  xuanzu: { color: '#f1c16e', color2: '#7ee7e3', sound: 'summon' }
};
function summonFxInfo(type) {
  const def = type && C.summons ? C.summons[type] : null;
  const theme = SUMMON_FX_STYLE[type] || { color: '#e7c07a', color2: '#ffe0a4', sound: 'summon' };
  return { def, theme };
}
function summonTypeFromLog(log) {
  if (log && log.summonType) return log.summonType;
  if (log && log.summonId && S.game && Array.isArray(S.game.players)) {
    for (const p of S.game.players) {
      const found = (p.summons || []).find(s => s.uid === log.summonId);
      if (found) return found.type;
    }
  }
  return null;
}
function summonTokenEl(uid) {
  if (!uid) return null;
  return document.querySelector(`.summon-token[data-summon-id="${cssEscape(String(uid))}"]`);
}
function summonTargetEl(id) {
  if (!id) return null;
  return summonTokenEl(id) || panelElForPlayer(id);
}
function summonFxBits(count, spread) {
  let html = '';
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i / count) + (Math.random() * 0.5);
    const d = spread * (0.55 + Math.random() * 0.8);
    html += `<span class="sfx-bit" style="--dx:${(Math.cos(angle) * d).toFixed(1)}px;--dy:${(Math.sin(angle) * d).toFixed(1)}px;--s:${(4 + Math.random() * 6).toFixed(1)}px;--d:${(Math.random() * 0.14).toFixed(2)}s"></span>`;
  }
  return html;
}
function playSummonSelectFx(type, tokenEl) {
  const fxRoot = document.getElementById('fx-root');
  if (!fxRoot || !tokenEl) return;
  const { def, theme } = summonFxInfo(type);
  if (!def) return;
  const now = Date.now();
  if (tokenEl._summonFxAt && now - tokenEl._summonFxAt < 280) return;
  tokenEl._summonFxAt = now;
  const r = tokenEl.getBoundingClientRect();
  const root = document.createElement('div');
  root.className = `summon-select-fx ${type}`;
  root.style.left = `${r.left + r.width / 2}px`;
  root.style.top = `${r.top + r.height / 2}px`;
  root.style.setProperty('--sfx', theme.color);
  root.style.setProperty('--sfx2', theme.color2);
  root.innerHTML = `<span class="ssf-aura"></span><span class="ssf-ring"></span><span class="ssf-ring r2"></span><img class="ssf-crest" src="${esc(def.tokenImg || def.img)}" alt=""><span class="ssf-label">${esc(def.name)} · ${esc(def.fxSelect || def.fxName || '主题特效')}</span>${summonFxBits(8, 58)}`;
  fxRoot.appendChild(root);
  tokenEl.style.setProperty('--sfx', theme.color);
  tokenEl.classList.remove('summon-selected'); void tokenEl.offsetWidth; tokenEl.classList.add('summon-selected');
  sfx('summonSelect');
  setTimeout(() => tokenEl.classList.remove('summon-selected'), 1100);
  setTimeout(() => root.remove(), 1350);
}
function playSummonActionFx(log) {
  const fxRoot = document.getElementById('fx-root');
  if (!fxRoot) return false;
  const type = summonTypeFromLog(log);
  const { def, theme } = summonFxInfo(type);
  if (!def) return false;
  const targetEl = summonTargetEl(log.targetId);
  if (!targetEl) return false;
  const tr = targetEl.getBoundingClientRect();
  if (tr.width <= 0 || tr.height <= 0) return false;
  const sourceToken = log.summonId ? summonTokenEl(log.summonId) : null;
  const sourcePanel = panelElForPlayer(log.actorId);
  let srcRect = sourceToken ? sourceToken.getBoundingClientRect() : null;
  if (!srcRect || srcRect.width <= 0) srcRect = sourcePanel ? sourcePanel.getBoundingClientRect() : null;
  if (!srcRect || srcRect.width <= 0) srcRect = tr;
  const sx = srcRect.left + srcRect.width / 2, sy = srcRect.top + srcRect.height / 2;
  const tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
  const isGrant = log.summonAction === 'grant';
  const travelMs = isGrant ? 470 : 560;
  const root = document.createElement('div');
  root.className = `summon-action-fx ${type}${isGrant ? ' grant' : ' attack'}`;
  root.style.setProperty('--sfx', theme.color);
  root.style.setProperty('--sfx2', theme.color2);
  const labelText = `${def.name} · ${def.fxName || (isGrant ? '召唤物共鸣' : '召唤物出击')}`;
  const labelX = Math.max(96, Math.min(window.innerWidth - 96, tx));
  const labelY = Math.max(72, Math.min(window.innerHeight - 72, ty - 76));
  root.innerHTML = `<span class="saf-source" style="left:${sx}px;top:${sy}px"><img src="${esc(def.tokenImg || def.img)}" alt=""></span><span class="saf-label" style="left:${labelX}px;top:${labelY}px" title="${esc(def.desc || '')}">${esc(labelText)}</span>`;
  fxRoot.appendChild(root);
  const projectile = document.createElement('span');
  projectile.className = `saf-projectile${type === 'ballista' ? ' shell' : ' crest'}`;
  if (type !== 'ballista') projectile.innerHTML = `<img src="${esc(def.tokenImg || def.img)}" alt="">`;
  projectile.style.left = `${sx}px`;
  projectile.style.top = `${sy}px`;
  root.appendChild(projectile);
  const dx = tx - sx, dy = ty - sy;
  const lift = isGrant ? -28 : (type === 'ballista' ? -78 : -48);
  const anim = projectile.animate([
    { transform: 'translate(-50%,-50%) scale(.55) rotate(0deg)', opacity: 0 },
    { transform: `translate(calc(-50% + ${dx * .48}px), calc(-50% + ${dy * .48 + lift}px)) scale(1.06) rotate(126deg)`, opacity: 1, offset: .5 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.86) rotate(240deg)`, opacity: 1 }
  ], { duration: travelMs, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
  sfx(theme.sound || 'summon');
  const hit = () => {
    const impact = document.createElement('div');
    impact.className = `saf-impact${isGrant ? ' grant' : ''}`;
    impact.style.left = `${tx}px`;
    impact.style.top = `${ty}px`;
    impact.innerHTML = `<span class="saf-impact-aura"></span>${type === 'ballista' ? '' : `<img class="saf-impact-crest" src="${esc(def.tokenImg || def.img)}" alt="">`}<span class="saf-wave"></span><span class="saf-ring"></span><span class="saf-ring r2"></span>${summonFxBits(isGrant ? 6 : 11, isGrant ? 36 : 62)}`;
    root.appendChild(impact);
    if (targetEl.classList.contains('summon-token')) {
      targetEl.classList.remove('summon-struck'); void targetEl.offsetWidth; targetEl.classList.add('summon-struck');
      setTimeout(() => targetEl.classList.remove('summon-struck'), 520);
    }
  };
  setTimeout(hit, travelMs - 40);
  setTimeout(() => { try { anim.cancel(); } catch (_) {} root.remove(); }, travelMs + 1250);
  return true;
}

function cssEscape(s) { if (window.CSS && CSS.escape) return CSS.escape(s); return String(s).replace(/["\\]/g, '\\$&'); }
function floatForPlayer(id, text, cls) {
  if (!id) return null;
  const el = panelElForPlayer(id); if (!el) return null;
  const r = el.getBoundingClientRect(); const fxRoot = document.getElementById('fx-root'); if (!fxRoot) return null;
  const f = document.createElement('div'); f.className = 'fx-float ' + cls; f.textContent = text;
  f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top + Math.min(70, r.height * 0.35)) + 'px';
  fxRoot.appendChild(f); setTimeout(() => f.remove(), 1000);
  return f;
}
function shakeForPlayer(id) {
  const el = panelElForPlayer(id); if (!el) return;
  el.classList.remove('fx-shake'); void el.offsetWidth; el.classList.add('fx-shake');
  setTimeout(() => el.classList.remove('fx-shake'), 480);
}

// ------------------------------------------------------------------ quick chat / public profile / shop
async function sendFreeComment(context, form) {
  if (S.busy) return;
  const input = form && form.querySelector('input');
  const text = input ? input.value.trim() : '';
  if (!text) { if (input) input.focus(); return; }
  if (Array.from(text).length > 120) { toast('评论最多 120 个字', 'error'); return; }
  const ctx = context || (S.room && !S.game ? 'room' : 'game');
  if (ctx === 'room') S.roomUnread = 0;
  else if (S.gameUI) S.gameUI.unreadChat = 0;
  const toEl = form && form.querySelector('[data-chat-to]');
  const to = toEl ? toEl.value : '';
  S.busy = true;
  if (input) input.value = '';
  try {
    if (ctx === 'room') {
      if (!S.room) throw new Error('当前不在房间中');
      await api('/api/chat', { method: 'POST', body: to ? { text, to } : { text } });
    } else {
      if (!S.game) throw new Error('当前没有对局');
      await api('/api/game/quickchat', { method: 'POST', body: to ? { text, gameId: S.game.id, to } : { text, gameId: S.game.id } });
    }
    sfx('chat');
    if (to) toast('已发送私聊 · 仅对方和你可见', 'success');
  } catch (e) {
    const current = input && input.id ? document.getElementById(input.id) : input;
    if (current && !current.value) current.value = text;
    toast(e.message || '发送失败', 'error');
  } finally {
    S.busy = false;
  }
}
async function sendQuickChatKey(key, context) {
  if (!key || S.busy) return;
  const ctx = context || (S.room && !S.game ? 'room' : 'game');
  S.busy = true;
  try {
    if (ctx === 'room') {
      if (!S.room) throw new Error('当前不在房间中');
      await api('/api/chat', { method: 'POST', body: { key } });
    } else {
      if (!S.game) throw new Error('当前没有对局');
      await api('/api/game/quickchat', { method: 'POST', body: { key, gameId: S.game.id } });
    }
    sfx('chat');
    if (S.modal && S.modal.type === 'quickWheel') closeModal();
  } catch (e) { toast(e.message || '发送失败', 'error'); }
  finally { S.busy = false; }
}
async function openPublicProfile(uid) {
  if (!uid || S.busy) return;
  S.busy = true;
  try {
    const data = await api('/api/profile/' + encodeURIComponent(uid));
    S.busy = false;
    openModal({ type: 'publicProfile', profile: data.profile, isSelf: data.isSelf });
  } catch (e) {
    S.busy = false;
    toast(e.message || '读取主页失败', 'error');
  }
}
async function shopDraw(kind, count) {
  if (S.busy || !C.shop || !C.shop[kind]) return;
  const multi = shopMultiCount(kind);
  const n = count === multi ? multi : 1;
  const cfg = C.shop[kind];
  const cost = n === multi ? shopMultiCost(kind) : cfg.cost;
  if ((Number(S.user && S.user.coins) || 0) < cost) { toast(`金币不足，还差 ${cost - (Number(S.user && S.user.coins) || 0)} 金币`, 'error'); return; }
  S.busy = true;
  try {
    const data = await api('/api/shop/draw', { method: 'POST', body: { kind, count: n } });
    S.busy = false;
    applyState(data.state);
    S.modal = { type: 'shopResult', data: { kind, count: n, results: data.results, cost: data.cost, coins: data.coins } };
    sfx('resource');
    renderModals();
    startShopReveal();
  } catch (e) {
    S.busy = false;
    toast(e.message || '抽取失败', 'error');
    render();
  }
}
async function updateLoadout(body) {
  if (S.busy) return false;
  S.busy = true;
  try {
    const data = await api('/api/profile/loadout', { method: 'POST', body });
    applyState(data.state);
    return true;
  } catch (e) { toast(e.message || '展柜保存失败', 'error'); return false; }
  finally { S.busy = false; }
}
async function toggleLoadoutCard(key) {
  const cards = (S.user && S.user.showcase && Array.isArray(S.user.showcase.cards)) ? S.user.showcase.cards.slice() : [];
  const idx = cards.indexOf(key);
  if (idx >= 0) cards.splice(idx, 1);
  else {
    if (cards.length >= 3) { toast('展柜最多展示 3 张角色卡，先移除一张吧', 'error'); return; }
    cards.push(key);
  }
  const ok = await updateLoadout({ cards });
  if (!ok) return;
  S.shopUI.tab = 'showcase';
  render();
}
async function setCarriedFollower(id) {
  const ok = await updateLoadout({ follower: id });
  if (!ok) return;
  if (S.modal && (S.modal.type === 'followerPicker' || S.modal.type === 'followerDetail')) closeModal();
  toast(`已携带：${(followerOf(id) || {}).name || id}`, 'success');
}
function triggerFollowerAction(el, action) {
  if (!el) return;
  const fig = (el.querySelector && el.querySelector('.follower-figure'))
    || (el.closest ? el.closest('.follower-figure') : null)
    || (el.closest ? (el.closest('.battle-ornaments, .follower-detail-modal, .follower-picker-modal, .showcase-display, .shop-result-modal') || {}).querySelector?.('.follower-figure') : null);
  if (!fig) return;
  const f = followerOf(fig.dataset.follower);
  if (!followerActionAllowed(f, action)) return;
  const hadIdle = fig.classList.contains('is-idle');
  const classes = ['is-walk', 'is-sit', 'is-interact', 'is-special', 'is-idle'];
  for (const c of classes) fig.classList.remove(c);
  fig.classList.add(action === 'walk' ? 'is-walk' : action === 'sit' ? 'is-sit' : 'is-interact');
  if (action === 'interact') sfx('toss');
  clearTimeout(fig._actionTimer);
  const duration = action === 'walk' ? 2300 : action === 'sit' ? 3000 : 1100;
  fig._actionTimer = setTimeout(() => {
    fig.classList.remove('is-walk', 'is-sit', 'is-interact');
    if (hadIdle) fig.classList.add('is-idle');
  }, duration);
}
function triggerFollowerSpecial(el) {
  if (!el) return;
  const fig = (el.querySelector && el.querySelector('.follower-figure')) || (el.closest ? el.closest('.follower-figure') : null);
  if (!fig) return;
  const f = followerOf(fig.dataset.follower);
  triggerFollowerAction(el, f && f.tier >= 2 ? 'interact' : 'walk');
  followerTalkOnClick();
}

// ------------------------------------------------------------------ actions table
const ACTIONS = {
  'auth-tab': (el) => { S.authMode = el.dataset.mode; S.authError = ''; render(); },
  'guest': () => startGuest(),
  'battle-tip-next': () => nextBattlePrepTip(),
  'logout': () => doLogout(),
  'layout-toggle': () => toggleLayoutMode(),
  'setup-more-toggle': () => { S.setupMoreOpen = !S.setupMoreOpen; render(); },
  'toggle-sound': () => { S.sound = !S.sound; localStorage.setItem(SOUND_KEY, S.sound ? 'on' : 'off'); if (S.sound) { ensureAudioFromGesture(); sfx('prompt'); } render(); },
  'home-start': () => {
    if (S.homeStage === 'map') return;
    const go = () => { S.homeLeaving = false; S.homeStage = 'map'; S.homeWheelTurn = false; render(); scrollPageToTop(); };
    const root = document.querySelector('.hv-home');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!root || reduce) { go(); return; }
    if (S.homeLeaving) return;
    S.homeLeaving = true;
    root.classList.add('hv-leaving');
    setTimeout(() => { if (S.view === 'home') go(); else S.homeLeaving = false; }, 310);
  },
  'home-map-back': () => { S.homeStage = 'root'; render(); scrollPageToTop(); },
  'home-clan-pick': (el) => hvSwapClan(el.dataset.civ),
  'home-settings': () => openModal({ type: 'homeSettings' }),
  'home-reshuffle': () => { S.homeWheel = null; S.homeStage = 'root'; S.homeWheelTurn = false; S.homeSelectedCiv = null; S.homeDialAngle = '0deg'; S.modal = null; render(); toast('五族轮盘已重新布置', 'success'); },
  'rl': (el) => rlAction(el),
  'ht': (el) => { if (window.HTWorldApp && window.HTWorldApp.action(el)) return; HTAction(el); },
  'nav': (el) => {
    const view = el.dataset.view;
    if (view === 'home') { S.homeStage = 'root'; S.homeSelectedCiv = null; S.homeLeaving = false; }
    if (['friends', 'setup', 'shop', 'decks', 'achievements', 'gallery', 'rules', 'about'].includes(view)) S.navExpanded = true;
    if (S.spectate) { S.spectate = null; stopSpectatePolling(); }
    if (view === 'setup') ensureSetup();
    // 每次进入管理员「意见反馈」时刷新一次数据，避免看到旧反馈。
    if (view === 'admin' && S.user && S.user.admin && S.adminUI && !S.adminUI.loading) S.adminUI.tried = false;
    S.nav = view; S.modal = null;
    if (S.room || S.game) { determineView(); }
    S.view = determineView();
    render();
    if (view === 'friends') setTimeout(() => refreshFriendsData(true), 0);
    // 顶部导航切换页面后回到最上方（横向导航自身的滚动位置仍由 data-preserve-scroll 保留）。
    scrollPageToTop();
  },
  'toggle-nav-expand': (el) => {
    S.navExpanded = !S.navExpanded;
    syncNavExpandedDom(S.navExpanded);
    if (S.navExpanded) {
      refreshFriendsData(false);
      setTimeout(() => {
        const active = document.querySelector('#nav-more .active');
        if (active) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }, 320);
    }
  },
  'friends-refresh': async () => {
    await refreshFriendsData(true);
    toast('好友状态已刷新', 'success');
  },
  'friend-chat-toggle': (el) => toggleFriendChat(el.dataset.id),
  'friend-respond': async (el) => {
    if (S.friendBusy) return;
    S.friendBusy = true;
    try {
      const data = await api('/api/friends/respond', { method: 'POST', body: { fromId: el.dataset.from, accept: el.dataset.accept === '1' } });
      S.friendBusy = false;
      if (data.state) applyState(data.state);
      toast(el.dataset.accept === '1' ? '已接受好友申请' : '已拒绝好友申请', 'success');
    } catch (e) { S.friendBusy = false; toast(e.message || '处理好友申请失败', 'error'); }
  },
  'friend-remove': async (el) => {
    if (S.friendBusy) return;
    S.friendBusy = true;
    try {
      const data = await api('/api/friends/remove', { method: 'POST', body: { userId: el.dataset.id } });
      S.friendBusy = false;
      if (S.friendChat && S.friendChat.withId === el.dataset.id) S.friendChat = null;
      if (data.state) applyState(data.state);
      toast('已移除好友', 'success');
    } catch (e) { S.friendBusy = false; toast(e.message || '移除好友失败', 'error'); }
  },
  'spectate-friend': (el) => openSpectate(el.dataset.id),
  'leave-spectate': () => {
    stopSpectatePolling();
    S.spectate = null;
    S.nav = 'friends';
    S.view = determineView();
    render();
    refreshFriendsData(true);
  },
  'pick-avatar': () => {
    const input = document.getElementById('avatar-file-input');
    if (input) input.click();
  },
  'clear-avatar': async () => {
    if (S.busy) return;
    S.busy = true;
    try {
      const data = await api('/api/profile/avatar', { method: 'POST', body: { clear: true } });
      S.busy = false;
      if (data.state) applyState(data.state);
      toast('已恢复默认头像', 'success');
    } catch (e) { S.busy = false; toast(e.message || '恢复默认头像失败', 'error'); }
  },
  'admin-tab': (el) => {
    if (!S.user || !S.user.admin) return;
    S.adminUI.tab = el.dataset.tab === 'users' ? 'users' : 'feedback';
    render();
  },
  'admin-refresh': () => {
    if (!S.user || !S.user.admin || !S.adminUI || S.adminUI.loading) return;
    S.adminUI.tried = false;
    ensureAdminData();
  },
  'admin-save-coins': async (el) => {
    if (!S.user || !S.user.admin || S.busy) return;
    const uid = el.dataset.uid || '';
    const target = ((S.adminData && S.adminData.users) || []).find(u => u.id === uid);
    if (!target) return;
    const input = Array.from(document.querySelectorAll('[data-admin-coin-input]')).find(i => i.dataset.adminCoinInput === uid);
    const raw = input ? String(input.value).trim() : '';
    if (raw === '' || !/^\d+$/.test(raw)) { toast('金币必须是 0 到 999999999 之间的整数', 'error'); if (input) input.focus(); return; }
    const coins = Number(raw);
    if (!Number.isSafeInteger(coins) || coins < 0 || coins > 999999999) { toast('金币必须是 0 到 999999999 之间的整数', 'error'); if (input) input.focus(); return; }
    S.busy = true;
    try {
      const data = await api('/api/admin/users/coins', { method: 'POST', body: { userId: uid, coins } });
      target.coins = Number(data.coins) || 0;
      S.busy = false;
      toast(`已将 ${target.username || '该玩家'} 的金币改为 ${target.coins}`, 'success');
      ensureAdminData(true);
    } catch (e) { S.busy = false; toast(e.message || '修改金币失败', 'error'); }
  },
  'admin-delete-user': (el) => {
    if (!S.user || !S.user.admin || S.busy) return;
    const uid = el.dataset.uid || '';
    const username = el.dataset.username || '该玩家';
    openModal({
      type: 'confirm', title: '删除账号', danger: true, confirmLabel: '删除账号',
      text: `确定永久删除玩家「${username}」的账号吗？该操作不可恢复，会同时解除好友关系并让其退出登录。`,
      onConfirm: async () => {
        if (S.busy) return;
        S.busy = true;
        try {
          await api('/api/admin/users/delete', { method: 'POST', body: { userId: uid } });
          S.busy = false;
          if (S.adminData) { S.adminData.users = (S.adminData.users || []).filter(u => u.id !== uid); S.adminData.hiddenTestCount = Number(S.adminData.hiddenTestCount) || 0; }
          toast(`已删除账号「${username}」`, 'success');
          ensureAdminData(true);
        } catch (e) { S.busy = false; toast(e.message || '删除账号失败', 'error'); }
      }
    });
  },
  'admin-cleanup-test': () => {
    if (!S.user || !S.user.admin || S.busy) return;
    const count = Number(S.adminData && S.adminData.hiddenTestCount) || 0;
    if (!count) return;
    openModal({
      type: 'confirm', title: '清理 AI 测试账号', danger: true, confirmLabel: '清理测试号',
      text: `将永久删除当前已隐藏的 ${count} 个 AI 测试账号（正在联机对局的会被跳过）。该操作不可恢复，确定继续吗？`,
      onConfirm: async () => {
        if (S.busy) return;
        S.busy = true;
        try {
          const data = await api('/api/admin/cleanup-test-accounts', { method: 'POST', body: {} });
          S.busy = false;
          const skipped = Array.isArray(data.skipped) ? data.skipped.length : 0;
          toast(skipped ? `已清理 ${data.deleted} 个 AI 测试账号，${skipped} 个因正在对局跳过` : `已清理 ${data.deleted} 个 AI 测试账号`, skipped ? 'error' : 'success');
          ensureAdminData(true);
        } catch (e) { S.busy = false; toast(e.message || '清理测试账号失败', 'error'); }
      }
    });
  },
  'open-tutorial': () => openModal({ type: 'tutorial' }),
  'open-gauntlet-setup': () => { ensureSetup(); S.setup.mode = 'gauntlet'; S.nav = 'setup'; S.modal = null; S.view = determineView(); render(); },
  'preview-cosmetic': (el) => {
  const kind = el.dataset.kind;
  if (kind !== 'frame' && kind !== 'followerSkin') return;
  openModal({ type: 'cosmeticPreview', kind, id: el.dataset.id || '' });
  },
  'zoom-collectible': (el) => openCollectibleZoom(el.dataset.collectibleKey),
  'equip-cosmetic': async (el) => {
    if (S.busy) return;
    const kind = el.dataset.kind, id = el.dataset.id || null;
    if (kind !== 'frame' && kind !== 'followerSkin') return;
    S.busy = true;
    try {
      const data = await api('/api/profile/cosmetics', { method: 'POST', body: { [kind]: id } });
      S.nav = 'achievements';
      applyState(data.state);
      toast(id ? '外观已装备' : '已恢复默认外观', 'success');
    } catch (e) { toast(e.message || '外观设置失败', 'error'); S.busy = false; }
  },
  'submit-feedback': () => submitFeedback(),
  'dark-card-info': (el) => showDarkCardInfo(el.dataset.kind || 'identity'),
  'start-tutorial': async (el) => {
    if (S.busy) return; closeModal(); if (!S.token) return;
    S.busy = true;
    try {
      const data = await api('/api/solo', { method: 'POST', body: { mode: 'tutorial', tutorialCiv: el.dataset.civ || 'cn' } });
      applyState(data.state); sfx('prompt');
    } catch (e) { toast(e.message || '无法开始教程', 'error'); S.busy = false; }
  },
  'modal-close': () => closeModal(),
  'modal-confirm': () => {
    const m = S.modal;
    if (m && typeof m.onConfirm === 'function') { const fn = m.onConfirm; closeModal(); fn(); }
    else closeModal();
  },
  'open-card': (el) => openModal({ type: 'card', cardId: el.dataset.card }),
  'open-profile': (el) => openPublicProfile(el.dataset.uid),
  'open-follower-picker': () => openModal({ type: 'followerPicker' }),
  'pick-follower': (el) => setCarriedFollower(el.dataset.id),
  'open-quick-wheel': (el) => openModal({ type: 'quickWheel', context: el.dataset.context || (S.game ? 'game' : 'room') }),
  'open-quick-chat-settings': (el) => openQuickChatSettings(el.dataset.context || (S.game ? 'game' : 'room')),
  'quick-chat-cancel': () => backToQuickWheelFromSettings(),
  'quick-chat-add': () => {
    if (!Array.isArray(S.quickChatDraft) || S.quickChatDraft.length >= 12) return;
    syncQuickChatDraftInputs();
    S.quickChatDraft.push({ key: '', text: '', emoji: false });
    renderModals();
  },
  'quick-chat-reset': () => { S.quickChatDraft = defaultQuickChatItems(); renderModals(); },
  'quick-chat-remove': (el) => {
    if (!Array.isArray(S.quickChatDraft)) return;
    syncQuickChatDraftInputs();
    const idx = Number(el.dataset.idx);
    if (Number.isInteger(idx)) { S.quickChatDraft.splice(idx, 1); renderModals(); }
  },
  'quick-chat-move-up': (el) => {
    if (!Array.isArray(S.quickChatDraft)) return;
    syncQuickChatDraftInputs();
    const idx = Number(el.dataset.idx);
    if (!Number.isInteger(idx) || idx <= 0) return;
    [S.quickChatDraft[idx - 1], S.quickChatDraft[idx]] = [S.quickChatDraft[idx], S.quickChatDraft[idx - 1]];
    renderModals();
  },
  'quick-chat-move-down': (el) => {
    if (!Array.isArray(S.quickChatDraft)) return;
    syncQuickChatDraftInputs();
    const idx = Number(el.dataset.idx);
    if (!Number.isInteger(idx) || idx < 0 || idx >= S.quickChatDraft.length - 1) return;
    [S.quickChatDraft[idx], S.quickChatDraft[idx + 1]] = [S.quickChatDraft[idx + 1], S.quickChatDraft[idx]];
    renderModals();
  },
  'quick-chat-save': () => saveQuickChatSettings(),
  'quick-send': (el) => sendQuickChatKey(el.dataset.key, el.dataset.context),
  'shop-tab': (el) => { S.shopUI.tab = el.dataset.tab; render(); },
  'shop-draw': (el) => shopDraw(el.dataset.kind, Number(el.dataset.count) || 1),
  'shop-reveal-skip': () => skipShopReveal(),
  'shop-card-flip': (el) => revealShopCard(Number(el.dataset.shopIndex), el),
  'shop-again': (el) => { closeModal(); shopDraw(el.dataset.kind, Number(el.dataset.count) || 1); },
  'loadout-card': (el) => toggleLoadoutCard(el.dataset.key),
  'loadout-follower': (el) => setCarriedFollower(el.dataset.id),
  'follower-special': (el) => triggerFollowerSpecial(el),
  'follower-talk': () => followerTalkOnClick(),
  'follower-preview-talk': (el) => {
    const f = followerOf(el.dataset.id);
    const out = document.querySelector('[data-follower-preview]');
    if (!f || !out || !window.FollowerTalk) return;
    out.textContent = window.FollowerTalk.generate(f.id, { kind: 'interact' });
    out.hidden = false;
  },
  'follower-action': (el) => { triggerFollowerAction(el, el.dataset.action); if (el.dataset.action === 'interact') followerTalkOnClick(); },
  'open-follower-detail': (el) => openModal({ type: 'followerDetail', id: el.dataset.id }),
  'open-spire-clears': () => openModal({ type: 'spireClears' }),
  'open-battle-gallery': () => { delete modalScrollMemo['battle-gallery-body']; openModal({ type: 'battleGallery' }); },
  'open-game-deck': () => { delete modalScrollMemo['game-deck-grid']; openModal({ type: 'gameDeck' }); },
  'battle-gallery-tab': (el) => { delete modalScrollMemo['battle-gallery-body']; S.battleGallery.tab = el.dataset.tab; renderModals({ preserveScroll: false }); },
  'battle-gallery-civ': (el) => { delete modalScrollMemo['battle-gallery-body']; S.battleGallery.civ = el.dataset.civ; renderModals({ preserveScroll: false }); },
  'battle-gallery-kind': (el) => { delete modalScrollMemo['battle-gallery-body']; S.battleGallery.kind = el.dataset.kind; renderModals({ preserveScroll: false }); },
  'battle-gallery-card': (el) => openModal({ type: 'card', cardId: el.dataset.card, fromBattleGallery: true }),
  'battle-gallery-hero': (el) => openModal({ type: 'hero', heroId: el.dataset.hero, fromBattleGallery: true }),
  'battle-gallery-back': () => openModal({ type: 'battleGallery' }),
  'open-lan-invite': (el) => openModal({ type: 'lan-invite', code: el.dataset.code || null }),
  'copy-lan-link': async (el) => { await copyText(el.dataset.url, '联机地址已复制'); },
  'open-discard-pile': () => openModal({ type: 'discard' }),
  'open-hero': (el) => openModal({ type: 'hero', heroId: el.dataset.hero }),
  'open-battle-info': () => openModal({ type: 'battleInfo' }),
  'identity-help': () => openModal({ type: 'info', title: '身份信息 · 胜利条件', confirmLabel: '明白了', text: '主公：公开身份，消灭所有反贼与内奸。\n忠臣：保护主公，帮助主公消灭反贼与内奸。\n反贼：击杀主公；主公倒下则反贼胜利。\n内奸：先让其他人出局，最后与主公单挑并击败主公。\n\n身份暗牌不是手牌，不能打出或使用；主公身份公开，其余身份在阵亡或对局结束时揭示。看清阵亡玩家翻开的身份，再判断谁是敌人。' }),
  'open-rules-quick': () => openRulesQuick(),
  'profile-filter': (el) => {
    S.profileFilter = el.dataset.filter || 'all';
    render();
    requestAnimationFrame(() => {
      const target = document.getElementById('profile-history');
      if (target) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
  },
  'setup-mode': (el) => {
    ensureSetup();
    if (el.dataset.mode === 'lord' && !identityModeUnlocked()) {
      toast('先完成 2 人新手教学，再解锁身份局', 'error');
      return;
    }
    S.setup.mode = el.dataset.mode; render();
  },
  'setup-role': (el) => {
    ensureSetup();
    const role = el.dataset.role, delta = Number(el.dataset.delta);
    if (!roleAdjustAllowed(S.setup.roleConfig, role, delta)) return;
    S.setup.roleConfig[role] = (Number(S.setup.roleConfig[role]) || 0) + delta;
    render();
  },
  'setup-diff': (el) => { ensureSetup(); S.setup.difficulty = el.dataset.diff; render(); },
  'setup-gauntlet-dec': () => { ensureSetup(); const min = Number((C.gauntlet && C.gauntlet.minCount) || 1); S.setup.gauntletCount = Math.max(min, (S.setup.gauntletCount || 1) - 1); render(); },
  'setup-gauntlet-inc': () => { ensureSetup(); const max = Number((C.gauntlet && C.gauntlet.maxCount) || 10); S.setup.gauntletCount = Math.min(max, (S.setup.gauntletCount || 1) + 1); render(); },
  'setup-civ': (el) => {
    ensureSetup(); const civ = el.dataset.civ; if (S.setup.civ === civ) return;
    S.setup.civ = civ; S.setup.deckId = null; const hs = C.heroesList.filter(h => h.civ === civ); S.setup.heroId = hs[0] ? hs[0].id : null; render();
  },
  'setup-recommend-deck': async () => {
    ensureSetup();
    if (S.busy) return;
    S.busy = true;
    try {
      const data = await api('/api/decks/recommend', { method: 'POST', body: { civ: S.setup.civ } });
      const deck = data.deck;
      S.setup.deckId = deck.id;
      S.setup.civ = deck.civ;
      const hs = C.heroesList.filter(h => h.civ === deck.civ);
      S.setup.heroId = deck.heroId && hs.some(h => h.id === deck.heroId) ? deck.heroId : (hs[0] ? hs[0].id : S.setup.heroId);
      applyState(data.state);
      toast(`已选择推荐卡组：${deck.name}`, 'success');
    } catch (e) { toast(e.message || '推荐卡组失败', 'error'); S.busy = false; }
  },
  'setup-hero': (el) => { ensureSetup(); S.setup.heroId = el.dataset.hero; render(); },
  'deck-select': (el) => { ensureDeckUI(); const deck = deckById(el.dataset.id); if (deck) loadDeckEditor(deck); render(); },
  'deck-new': () => { ensureDeckUI(); S.deckUI = { civ: S.deckUI.civ, editingId: null, name: '新卡组', cards: {} }; render(); },
  'deck-civ': (el) => {
    ensureDeckUI();
    if (S.deckUI.editingId) { toast('请先点「新建空白卡组」再切换文明', 'error'); return; }
    const civ = el.dataset.civ;
    if (!C.civs[civ]) return;
    S.deckUI.civ = civ; S.deckUI.name = '新卡组'; S.deckUI.cards = {};
    render();
  },
  'deck-card-inc': (el) => {
    ensureDeckUI(); const card = cardOf(el.dataset.card); if (!card) return;
    const total = deckTotalCount(S.deckUI.cards);
    if (total >= (Number(C.deckBuilder.size) || 35)) return;
    const current = Number(S.deckUI.cards[card.id]) || 0;
    if (current >= deckMaxCopyLimit(card)) return;
    if (isWeaponCard(card) && deckWeaponCount(S.deckUI.cards) >= (Number(C.deckBuilder.weaponCap) || 2)) {
      toast('整套卡组最多带 2 张武器牌', 'error');
      return;
    }
    S.deckUI.cards[card.id] = current + 1;
    render();
  },
  'deck-card-dec': (el) => {
    ensureDeckUI(); const id = el.dataset.card; const current = Number(S.deckUI.cards[id]) || 0;
    if (!current) return;
    if (current <= 1) delete S.deckUI.cards[id]; else S.deckUI.cards[id] = current - 1;
    render();
  },
  'deck-save': async () => {
    ensureDeckUI();
    if (S.busy) return;
    S.busy = true;
    try {
      const existing = S.deckUI.editingId ? deckById(S.deckUI.editingId) : null;
      const heroId = existing && existing.heroId ? existing.heroId : ((S.setup && S.setup.civ === S.deckUI.civ) ? S.setup.heroId : null);
      const data = await api('/api/decks/save', { method: 'POST', body: { id: S.deckUI.editingId || undefined, name: S.deckUI.name, civ: S.deckUI.civ, heroId, cards: deckPairsFromCounts(S.deckUI.cards) } });
      S.deckUI = { civ: data.deck.civ, editingId: data.deck.id, name: data.deck.name, cards: deckCountsMap(data.deck.cards) };
      S.nav = 'decks';
      applyState(data.state);
      toast('卡组已保存', 'success');
    } catch (e) { toast(e.message || '保存卡组失败', 'error'); S.busy = false; }
  },
  'deck-delete': () => {
    if (!S.deckUI || !S.deckUI.editingId) return;
    const deck = deckById(S.deckUI.editingId);
    openModal({
      type: 'confirm', title: '删除卡组', text: `确定删除卡组「${deck ? deck.name : ''}」吗？删除后无法恢复。`, confirmLabel: '删除卡组', danger: true,
      onConfirm: async () => {
        if (S.busy) return;
        S.busy = true;
        try {
          const id = S.deckUI.editingId;
          const data = await api('/api/decks/delete', { method: 'POST', body: { id } });
          if (S.setup && S.setup.deckId === id) S.setup.deckId = null;
          const next = (data.state.user && data.state.user.decks && data.state.user.decks[0]) || null;
          if (next) loadDeckEditor(next); else S.deckUI = { civ: S.deckUI.civ, editingId: null, name: '新卡组', cards: {} };
          S.nav = 'decks';
          applyState(data.state);
          toast('卡组已删除', 'success');
        } catch (e) { toast(e.message || '删除卡组失败', 'error'); S.busy = false; }
      }
    });
  },
  'deck-recommend': async () => {
    ensureDeckUI();
    if (S.busy) return;
    S.busy = true;
    try {
      const data = await api('/api/decks/recommend', { method: 'POST', body: { civ: S.deckUI.civ } });
      loadDeckEditor(data.deck);
      S.nav = 'decks';
      applyState(data.state);
      toast(`已选择推荐卡组：${data.deck.name}`, 'success');
    } catch (e) { toast(e.message || '推荐卡组失败', 'error'); S.busy = false; }
  },
  'setup-start': async () => {
    ensureSetup();
    if (S.busy) return;
    if (S.setup.mode === 'lord' && !identityModeUnlocked()) {
      toast('先完成 2 人新手教学，再解锁身份局', 'error');
      return;
    }
    S.busy = true;
    try {
      const body = S.setup.mode === 'gauntlet'
        ? { mode: 'gauntlet', civ: S.setup.civ, heroId: S.setup.heroId, count: S.setup.gauntletCount, deckId: S.setup.deckId || null }
        : { mode: S.setup.mode, difficulty: S.setup.difficulty, civ: S.setup.civ, heroId: S.setup.heroId, roleConfig: S.setup.mode === 'lord' ? S.setup.roleConfig : null, deckId: S.setup.deckId || null };
      const data = await api('/api/solo', { method: 'POST', body });
      applyState(data.state); sfx('prompt');
    } catch (e) { toast(e.message || '无法开始对局', 'error'); S.busy = false; }
  },
  'room-create': () => createRoom(),
  'room-join-by-code': async (el) => { await joinRoom(el.dataset.code); },
  'copy-code': async (el) => { await copyText(el.dataset.code, '房间号已复制：' + el.dataset.code); },
  'room-invite': async (el) => { await copyText(el.dataset.code, '房间号已复制：' + el.dataset.code); },
  'room-leave': () => {
    openModal({
      type: 'confirm', title: '离开房间', text: '确定要离开这个房间吗？如果是房主离开，房主会自动转交给下一位玩家。', confirmLabel: '离开房间', danger: true,
      onConfirm: async () => {
        try { const data = await api('/api/rooms/leave', { method: 'POST', body: {} }); S.nav = 'lobby'; applyState(data.state); toast('已离开房间', 'success'); }
        catch (e) { toast(e.message || '离开失败', 'error'); }
      }
    });
  },
  'room-fill-ai': (el) => {
    if (!S.room || !(S.room.mode === '2v2' || (S.room.mode === 'lord' && (S.room.seats || []).length > 2))) { toast('只有 2v2 组队房或超过 2 人的主公身份局可以补 AI', 'error'); return; }
    const body = { difficulty: 'expert' };
    if (el && el.dataset && el.dataset.seat) body.seat = Number(el.dataset.seat);
    roomAction('/api/rooms/fill-ai', body, '已补入一位陪练 AI（会思考但留手）');
  },
  'room-start': () => roomAction('/api/rooms/start', {}, '选将阶段开始'),
  'room-kick': (el) => {
    const seat = Number(el.dataset.seat); const room = S.room; const s = room.seats[seat];
    if (!s) return;
    if (s.isAI) { roomAction('/api/rooms/remove-ai', { seat }, '已移除 AI'); return; }
    openModal({ type: 'confirm', title: '请出玩家', text: `确定将 ${s.name || '该玩家'} 请出房间吗？`, confirmLabel: '请出', danger: true, onConfirm: () => roomAction('/api/rooms/kick', { seat }, '已请出玩家') });
  },
  'room-join-ai-seat': (el) => { const b = { difficulty: 'expert' }; if (el && el.dataset && el.dataset.seat) b.seat = Number(el.dataset.seat); roomAction('/api/rooms/fill-ai', b, '已补入一位陪练 AI（会思考但留手）'); },
  'roompick-civ': (el) => { ensureRoomPick(S.room); if (S.roomPick.civ === el.dataset.civ) return; S.roomPick.civ = el.dataset.civ; S.roomPick.deckId = null; const hs = C.heroesList.filter(h => h.civ === S.roomPick.civ); S.roomPick.heroId = hs[0] ? hs[0].id : null; render(); },
  'room-role': (el) => {
    if (S.busy || !S.room || S.room.hostId !== S.user.id || S.room.mode !== 'lord' || S.room.status !== 'waiting') return;
    const role = el.dataset.role, delta = Number(el.dataset.delta);
    const rc = normalizeSetupRoleConfig(S.room.roleConfig || {});
    if (!roomRoleAdjustAllowed(S.room, rc, role, delta)) return;
    rc[role] = (Number(rc[role]) || 0) + delta;
    roomAction('/api/rooms/role-config', { roleConfig: rc }, '身份配比已更新');
  },
  'roompick-hero': (el) => { ensureRoomPick(S.room); S.roomPick.heroId = el.dataset.hero; render(); },
  'room-recommend-deck': async () => {
    if (S.busy || !S.roomPick || !S.room) return;
    S.busy = true;
    try {
      const data = await api('/api/decks/recommend', { method: 'POST', body: { civ: S.roomPick.civ } });
      S.roomPick.deckId = data.deck.id;
      applyState(data.state);
      toast(`已选择推荐卡组：${data.deck.name}`, 'success');
    } catch (e) { toast(e.message || '推荐卡组失败', 'error'); S.busy = false; }
  },
  'roompick-confirm': async () => {
    if (S.busy || !S.roomPick) return;
    S.busy = true;
    try { const data = await api('/api/rooms/pick', { method: 'POST', body: { civ: S.roomPick.civ, heroId: S.roomPick.heroId, deckId: S.roomPick.deckId || null } }); applyState(data.state); sfx('prompt'); toast('武将已锁定', 'success'); }
    catch (e) { toast(e.message || '锁定失败', 'error'); S.busy = false; refreshMe(); }
  },
  'room-cancel-draft': () => roomAction('/api/rooms/cancel-draft', {}, '已取消选将，回到等待房间'),
  'room-rematch': () => roomAction('/api/rooms/rematch', {}, '已返回房间'),
  'room-leave-after': () => {
    openModal({
      type: 'confirm', title: '离开房间', text: '离开后可以再创建或加入其他房间。', confirmLabel: '离开', danger: true,
      onConfirm: async () => { try { const data = await api('/api/rooms/leave', { method: 'POST', body: {} }); S.nav = 'home'; applyState(data.state); } catch (e) { toast(e.message || '离开失败', 'error'); } }
    });
  },
  'gallery-tab': (el) => { S.gallery.tab = el.dataset.tab; render(); },
  'gallery-civ': (el) => { S.gallery.civ = el.dataset.civ; render(); },
  'gallery-kind': (el) => { S.gallery.kind = el.dataset.kind; render(); },
  // game
  'game-pick-card': (el) => onPickCard(el.dataset.uid),
  'game-pick-target': (el) => onPickTarget(el.dataset.id),
  'game-skill': (el) => onSkillClick(el.dataset.skill),
  'game-select-action': (el) => onSkillAction(Number(el.dataset.index)),
  'game-cancel': () => { resetSelection(); renderApp(); },
  'dead-stay': () => { if (S.gameUI) { S.gameUI.deadDismissed = true; renderApp(); } },
  'afk-vote': async (el) => {
    if (S.busy || !S.game || !S.game.afkVote) return;
    S.busy = true;
    try { await api('/api/game/afk-vote', { method: 'POST', body: { gameId: S.game.id, approve: el.dataset.choice === 'yes' } }); }
    catch (e) { S.busy = false; toast(e.message || '投票失败', 'error'); }
  },
  'game-end-play': async () => {
    if (!myPlayPending() || S.busy) return;
    if (S.gameUI.turnClockStart) S.gameUI.lastTurnSeconds = Math.max(0, Math.round((Date.now() - S.gameUI.turnClockStart) / 1000));
    resetSelection(); S.busy = true; S.gameUI.sending = true;
    try { await api('/api/game/action', { method: 'POST', body: { gameId: S.game.id, action: { type: 'endPlay' } } }); renderApp(); }
    catch (e) { toast(e.message || '操作失败', 'error'); S.busy = false; refreshMe(); }
  },
  'game-toggle-log': () => {
    if (!S.game || !S.gameUI) return;
    const visibleLog = !S.gameUI.logHidden && S.gameUI.sideTab === 'log';
    S.gameUI.logHidden = visibleLog;
    if (!visibleLog) { S.gameUI.sideTab = 'log'; if (window.innerWidth <= 1180) S.gameUI.sideOpen = true; }
    renderApp();
  },
  'side-tab': (el) => {
    const tab = el.dataset.tab;
    if (S.view === 'game') {
      S.gameUI.sideTab = tab === 'chat' && S.game && !S.game.isTutorial ? 'chat' : 'log';
      if (S.gameUI.sideTab === 'chat') S.gameUI.unreadChat = 0;
      S.gameUI.logHidden = false;
      S.gameUI.sideOpen = window.innerWidth <= 1180 ? true : S.gameUI.sideOpen;
      renderApp();
    }
  },
  'gold-spotlight-close': () => closeGoldSpotlight(),
  'open-free-chat': () => {
    if (!S.game || !S.gameUI || S.game.isTutorial) return;
    S.gameUI.sideTab = 'chat';
    S.gameUI.unreadChat = 0;
    S.gameUI.logHidden = false;
    S.gameUI.sideOpen = true;
    renderApp();
    requestAnimationFrame(() => { const input = document.getElementById('game-chat-input'); if (input) input.focus(); });
  },
  'side-close': () => { if (S.gameUI) { S.gameUI.sideOpen = false; S.gameUI.logHidden = true; renderApp(); } },
  'prompt-pass': () => {
    const p = S.game && S.game.pending; if (!p || p.playerId !== S.game.viewerId) return;
    if (S.busy) return;
    if (p.kind === 'defend') sendGameAction({ type: 'pass' });
    else if (p.kind === 'dying') sendGameAction({ type: 'pass' });
    else if (p.kind === 'forcedAttack') sendGameAction({ type: 'pass' });
  },
    'prompt-defend': (el) => { if (!S.busy) sendGameAction({ type: 'defend', cardUid: el.dataset.uid }); },
    'prompt-heal': (el) => { if (!S.busy) sendGameAction({ type: 'heal', cardUid: el.dataset.uid }); },
    'prompt-dying-chenzhu': () => { if (!S.busy) sendGameAction({ type: 'heal', skillId: 'chenzhu' }); },
  'prompt-choose': (el) => { if (!S.busy) sendGameAction({ type: 'choose', choice: el.dataset.value }); },
  'prompt-judgment': (el) => {
    const p = S.game && S.game.pending;
    if (!p || p.kind !== 'judgment' || p.playerId !== S.game.viewerId || S.busy) return;
    const slot = Number(el.dataset.slot);
    if (!Number.isInteger(slot)) return;
    S.busy = true;
    el.classList.add('revealed');
    setTimeout(() => {
      S.busy = false;
      sendGameAction({ type: 'judgment', slot });
    }, 720);
  },
  'prompt-forced': (el) => { if (!S.busy) sendGameAction({ type: 'forcedAttack', option: el.dataset.option }); },
  'prompt-discard-card': (el) => {
    const p = S.game && S.game.pending; if (!p || p.kind !== 'discard') return;
    const uid = el.dataset.uid; const arr = S.gameUI.tempDiscard || [];
    const i = arr.indexOf(uid);
    if (i >= 0) arr.splice(i, 1); else if (arr.length < p.need) arr.push(uid); else { toast(`只需要弃掉 ${p.need} 张牌`, 'error'); return; }
    S.gameUI.tempDiscard = arr; renderModals();
  },
  'prompt-discard-confirm': () => {
    const p = S.game && S.game.pending; if (!p || p.kind !== 'discard' || S.busy) return;
    if ((S.gameUI.tempDiscard || []).length !== p.need) return;
    sendGameAction({ type: 'discard', cardUids: S.gameUI.tempDiscard.slice() });
  },
  'prompt-discard-back': () => {
    const p = S.game && S.game.pending; if (!p || p.kind !== 'discard' || !p.allowBack || S.busy) return;
    sendGameAction({ type: 'discardBack' });
  },
  'throw-item': (el) => sendInteraction(el.dataset.kind, el.dataset.target),
  'reorder-move': (el) => {
    const uid = el.dataset.uid; const dir = Number(el.dataset.dir); const arr = (S.gameUI.reorder || []).slice();
    const i = arr.indexOf(uid); const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; S.gameUI.reorder = arr; renderModals();
  },
  'prompt-reorder-confirm': () => {
    const p = S.game && S.game.pending; if (!p || p.kind !== 'reorder' || S.busy) return;
    // 验证顺序
    const uids = p.cards.map(c => c.uid);
    let order = (S.gameUI.reorder || []).filter(u => uids.includes(u));
    for (const u of uids) if (!order.includes(u)) order.push(u);
    if (order.length !== uids.length) order = uids;
    sendGameAction({ type: 'reorder', order });
  },
  'surrender': () => {
    if (!S.game || S.game.ended) return;
    openModal({ type: 'confirm', title: '认输', text: S.room ? '认输会让你的队伍输掉本局对局，确定吗？' : '认输会直接结束本局对局，确定吗？', confirmLabel: '确认认输', danger: true, onConfirm: () => doSurrender() });
  },
  'game-rematch': async () => {
    if (S.busy || !S.game) return; S.busy = true;
    const game = S.game; const me = meOf(game);
    const body = game.isTutorial ? { mode: 'tutorial', tutorialCiv: game.tutorialCiv } : game.mode === 'gauntlet'
      ? { mode: 'gauntlet', civ: me.civ, heroId: me.heroId, count: game.campaign ? game.campaign.total : ((S.setup && S.setup.gauntletCount) || 6), deckId: me.deckId || null }
      : { mode: game.mode === 'lord' ? 'lord' : (game.mode === '2v2' ? '2v2' : '1v1'), difficulty: game.difficulty, civ: me.civ, heroId: me.heroId, roleConfig: game.mode === 'lord' ? (game.roleConfig || (S.setup && S.setup.roleConfig)) : null, deckId: me.deckId || null };
    try { const data = await api('/api/solo', { method: 'POST', body }); applyState(data.state); sfx('prompt'); }
    catch (e) { toast(e.message || '无法开始新对局', 'error'); S.busy = false; }
  },
  'gauntlet-next': async () => {
    if (S.busy) return; S.busy = true;
    try { const data = await api('/api/solo/gauntlet/next', { method: 'POST', body: {} }); applyState(data.state); sfx('prompt'); }
    catch (e) { toast(e.message || '无法继续闯关', 'error'); S.busy = false; refreshMe(); }
  },
  'tutorial-again': async (el) => {
    if (S.busy) return; S.busy = true;
    try { const data = await api('/api/solo', { method: 'POST', body: { mode: 'tutorial', tutorialCiv: el.dataset.civ || 'cn' } }); applyState(data.state); sfx('prompt'); }
    catch (e) { toast(e.message || '无法重新开始教程', 'error'); S.busy = false; }
  },
  'game-exit': async () => {
    if (S.busy) return; S.busy = true;
    try {
      if (S.room) { const data = await api('/api/rooms/leave', { method: 'POST', body: {} }); S.nav = 'home'; applyState(data.state); }
      else { const data = await api('/api/solo/leave', { method: 'POST', body: {} }); S.nav = 'home'; applyState(data.state); }
    } catch (e) { toast(e.message || '返回失败', 'error'); S.busy = false; refreshMe(); }
  },
  'quick-chat': (el) => sendQuickChatKey(el.dataset.key, el.dataset.context)
};

function ensureAudioFromGesture() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch (e) {}
}
async function copyText(text, okMsg) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast(okMsg || '已复制', 'success');
  } catch (e) { toast('复制失败，请手动记录：' + text, 'error'); }
}
function openRulesQuick() {
  openModal({ type: 'info', title: '规则速查', confirmLabel: '知道了', text: '回合：准备 → 判定 → 摸牌（2 张）→ 出牌 → 弃牌（手牌上限 = 当前体力）→ 结束。\n每回合通常只能使用 1 张攻击牌；【机关连弩】【蒸汽锻锤】可 +1。受到攻击时可使用【太极步】【防反】【帆布挡板】【汐障】或【时滞】响应；体力降至 0 时可用恢复牌或沧岩的【沉驻】汐痕自救（每回合限一次；【永生祷】需 1 点祭祀值）。\n古华夏使用机括，古埃及使用祭祀值（上限 3 点），工业使用蒸汽（上限 3 点，瓦特 4 点），汐渊使用潮晶（上限 3 点）；巡刻者没有独立资源池，刻痕记录在牌上。木乃伊最多 2 个，每个可承受 1 点伤害；护甲上限 5 点（古华夏角色护甲保留两轮后归零），武器与坐骑装备各使计算与其他角色距离 -1，护盾先于护甲承伤。\n工业：拥有至少 2 点蒸汽时可发动【蒸汽召唤机械】，最多同时 3 个机械造物；机械可被攻击牌与蒸汽弩炮选为目标，不能使用防御牌。工业角色不会在回合开始时自动获得蒸汽，需通过卡牌与技能获得。工业判定会翻开两张工业卡背之一，红色 / 黑色决定结果。\n通用牌【万物不侵】与【别想要了】：五套完整牌组各带 2 张，共 4 张通用牌（每套 35 张）；【万物不侵】可在计谋或事件牌结算前打出抵消，可被另一张【万物不侵】反制，连锁中每张反转一次结果；不能抵消基础 / 装备 / 资源牌，也不能取消已经进入判定区的延迟计谋。【别想要了】可选择一名拥有装备的敌人，弃置其任意一件装备；两种通用牌合计最多带 4 张。\n古埃及摸牌阶段额外摸 1 张（2v2 再 +3），工业额外摸 1 张（2v2 再 +1）；\n汐渊：潮汐为全场状态（涨潮·浪涌 / 退潮·深海），每轮开始自动退潮；澜汐【驭潮】、月汐螺、大潮横江、潮汛可以改变潮汐。每个汐渊角色回合开始由【洋流】获得 1 点潮晶。浪击涨潮时不能被普通防御牌响应（汐障例外）；汐障退潮时抵消攻击后摸 1 张；沧岩的汐痕最多 2 枚（任意失去体力均可累计），可在出牌阶段【沉驻】回血，每回合限一次，濒死时也能消耗 1 枚汐痕回复 1 点体力；汐核召唤汐潮虚影（涨潮 1 个 1 血 / 退潮 2 个 1 血）；月之潮晶消耗 1 潮晶清除全场延迟标记并摸 2 张。\n巡刻者：刻痕记录在牌上，带刻痕的牌打出后保留刻痕；所有角色、所有牌最多累计 3 层刻痕。已满 3 层的牌打出后，先结算卡面原有效果，再额外指定一名角色受到 1 点伤害，每张牌每次打出只触发一次。全场时间状态默认流时，【定刻】【静时晶】【时潮涌】【万古凝】可切换封时 / 流时；静时晶改为弃置 1 张牌，时潮涌、万古凝的额外效果持续到下一轮结束。护盾先于护甲承伤，临时护盾在回合结束消失；时墟虚影可以替持有者承受一次伤害。1v1 / 2v2 的先手由系统随机决定，先手首回合不摸牌、后手队伍每人起始手牌 +1。\n主公身份局：身份配比可自定义（1 主公，忠臣 / 反贼 / 内奸数量可调；内奸最多 1 名，至少 1 名反贼或内奸；单人 2–10 人，联机房主可在等待房间调整并同步改变座位数）；主公身份公开并额外 +1 体力、先手，其余身份为暗牌、阵亡时揭示；所有人起始手牌 4 张，主公首回合正常摸牌；击杀反贼摸 3 张，主公误杀忠臣弃全部手牌与装备。暗牌适配：单体目标可选任意其他角色，不按真实队伍筛选；以「友方」为范围的牌 / 技能只作用于自己，以「敌方」为范围的效果作用于所有其他角色。\n战斗内：点顶栏 📖 看战斗内图鉴，🃏 只读查看本局出战牌组；点角色面板「技能」看对方技能；🍅 / 🥚 可向对手丢番茄或鸡蛋，不影响对局且会记录本局与账号统计；弃牌阶段确认前可点「返回出牌阶段」继续出牌。\n金币 / 收藏：正式对局胜利 +100、平局 +15、失败 +5 金币；收藏商店抽取角色卡（普 55% / 银 4% / 金 1%，抽空随机返还 10–40）与五档 21 只随从（35% / 4% / 0.8% / 0.5% / 0.1%，抽空随机返还 10–40），角色卡匣十连、随从盲盒五连有最低档保底；抽卡 / 随从价格见商店。每次抽取可能抽空，具体概率在商店内公示。展柜可选择 3 张角色卡 + 1 只携带随从；完整展柜显示在个人主页/收藏商店，进入对局后只显示携带随从，不重复显示三张角色卡，随从会在对手行动时待机；它显示在角色面板旁（手机版在角色血量右侧），所有随从都能点「说」或点击随从说话；普通随从只有待机与走路，精良以上解锁坐下与互动，随从技能在本版本只作收藏设定展示。\n自由评论：房间与对局都可以输入文字评论（每条最多 120 字，每人 2.5 秒冷却、每局最多 20 条）；点顶栏 💬 可打开评论栏。携带的随从会根据战况自动汇报战果、给出提示或与玩家互动，点击随从、点“说”或点“互动”也会回应；提示只作建议，不是命令。\n触屏：轻触选择/出牌；长按卡牌、技能等查看说明；点顶栏 ⓘ 看装备、状态和回合顺序。\n个人中心会记录最近 50 局的对局历史、个人数据、综合评分、互动累计、金币与收藏，并按阵营 / 主角分别统计专属战绩；点击对手 / 队友名字可查看对方主页。卡组固定 35 张：攻击≥4、防御≥4、恢复≥3；本文明计谋恰好 3 种（每种 2–3 张）；本文明装备每种至少 1 张、最多 2 张；本文明事件恰好 3 种（每种 1–3 张）；本文明资源恰好 2 种（每种 1–2 张）；两种通用牌都要带，各 1–3 张且合计≤4 张；武器合计最多 2 张。预设与默认卡组中两种通用牌各 2 张。\n完整规则见首页「规则」。' });
}

// ------------------------------------------------------------------ boot
async function init() {
  bindGlobalEvents();
  syncLayoutMode();
  syncMobilePerformanceClass();
  document.body.className = 'view-loading';
  document.getElementById('app').innerHTML = viewLoading();
  try {
    const cat = await fetch('/api/catalog').then(r => r.json());
    initCatalog(cat);
  } catch (e) {
    document.getElementById('app').innerHTML = `<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;color:#ffd0d0;padding:30px;text-align:center;line-height:1.8">无法读取游戏数据，请确认服务器已启动后刷新页面。<br><small style="color:#9aa6bc">${esc(e.message || '')}</small></div>`;
    return;
  }
  S.loading = false;
  S.pendingRoomCode = parseInviteCodeFromUrl();
  try {
    const net = await fetch('/api/network').then(r => r.json());
    S.network = net;
  } catch (e) { S.network = { port: null, localUrl: '', urls: [], primaryUrl: null }; }
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    S.token = token;
    try {
      const st = await api('/api/me', { noAuthRedirect: true });
      S.nav = 'home';
      applyState(st);
      connectSSE();
      setTimeout(maybeJoinPendingRoom, 0);
      return;
    } catch (e) {
      S.token = null; localStorage.removeItem(TOKEN_KEY);
    }
  }
  S.view = 'auth'; S.nav = 'home'; S.gameUI = null; render();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
