/* 宏图远征 · 大世界随机探索 UI
   Pure world generation lives in hongtu-world-core.js. This file renders data, handles
   exploration/interaction, and reuses the existing hongtu hex battle interface for encounters. */
(function () {
  'use strict';
  const C = window.HTWorldCore;
  const D = window.HT_DATA;
  const LEGACY_VIEW = window.HTView;
  const LEGACY_ACTION = window.HTAction;
  const HT = () => window.HT_DEBUG;
  const SIZES = C.SIZES;
  const SIZE_NAME = { 64: '小型世界', 128: '中型世界', 256: '大型世界', 512: '超大型世界' };
  const HOSTILE = { camp: 1, lair: 1, world_boss: 1 };
  const MAP_TILE = 32;
  const worldCache = new Map();
  const ui = { zoom: 1, selected: null, modal: null, moving: false, draft: null, saveName: '', notice: '', noticeTitle: '', hover: null, intro: null, route: null, lastPlanIndex: -1, lastPlanAt: 0 };
  let animating = false;

  function H(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function say(msg, kind) { if (window.toast) window.toast(msg, kind || 'info'); }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  function hero(id) { return D.heroes.find(h => h.id === id) || D.heroes[0]; }
  function faction(id) { return D.factions.find(f => f.key === id) || D.factions[0]; }
  function activeConfig() { const st = HT().getState(); if (!st.world) st.world = { version: 1, activeId: null, projects: [], battle: null }; return st; }
  function projectOf(st) { const w = st.world; if (!w || !w.projects) return null; return w.projects.find(p => p.id === w.activeId) || null; }
  function siteFlag(p, site) { return p.siteState && p.siteState[site.id] ? p.siteState[site.id] : null; }
  function ensureFlag(p, site) { if (!p.siteState) p.siteState = {}; if (!p.siteState[site.id]) p.siteState[site.id] = { visited: false, done: false, owned: false }; return p.siteState[site.id]; }
  function maxAp(p) { return 7 + (p.heroBonus && p.heroBonus.mp || 0); }
  function resLine(res) { return C.RESOURCES.filter(r => Number(res[r[0]]) > 0).map(r => r[1] + ' +' + Number(res[r[0]])).join(' · '); }
  function addResources(p, reward) { if (!reward) return []; const parts = []; for (const [key, value] of Object.entries(reward)) { const n = Math.max(0, Math.floor(Number(value) || 0)); if (!n) continue; p.resources[key] = (Number(p.resources[key]) || 0) + n; parts.push((C.RESOURCES.find(r => r[0] === key) || [key, key])[1] + ' +' + n); } return parts; }
  function log(p, text) { p.log.push(text); if (p.log.length > 90) p.log.shift(); }
  function save(st, p) { if (p) p.updatedAt = Date.now(); if (st) st.world.updatedAt = Date.now(); HT().save(); }
  function getWorld(p) {
    let world = worldCache.get(p.id);
    if (world && (world.seed !== p.seed || world.size !== p.size)) { worldCache.delete(p.id); world = null; }
    if (!world) {
      world = C.generateWorld({ seed: p.seed, size: p.size });
      world.explored = C.deserializeBits(p.exploredBits, world.tiles.length);
      for (const s of world.sites) { const f = p.siteState && p.siteState[s.id]; s.done = !!(f && (f.done || f.owned)); s.visited = !!(f && f.visited); s.owned = !!(f && f.owned); }
      worldCache.set(p.id, world);
    }
    return world;
  }
  function updateVision(p, world) {
    if (!world.explored) world.explored = C.deserializeBits(p.exploredBits, world.tiles.length);
    const vis = new Uint8Array(world.tiles.length);
    const seen = C.revealFor(world, p.player.x, p.player.y, world.explored);
    for (const i of seen) vis[i] = 1;
    world.visible = vis;
    if (!p.siteState) p.siteState = {};
    for (const s of world.sites) if (vis[s.i]) { const f = p.siteState[s.id] || (p.siteState[s.id] = { visited: false, done: false, owned: false }); if (!f.visited) { f.visited = true; f.visitedDay = p.day || 1; } if (s.owned || (f && f.owned)) s.owned = true; if ((f && f.done) || (f && f.owned)) s.done = true; }
    p.exploredBits = C.serializeBits(world.explored);
    return vis;
  }
  function createProject(st, opts) {
    const size = SIZES.includes(Number(opts.size)) ? Number(opts.size) : 128;
    const seed = String(opts.seed == null || opts.seed === '' ? String(Math.floor(Math.random() * 1e9)).padStart(9, '7').slice(-9) : opts.seed).trim();
    const hp = hero(opts.heroId || st.heroId || 'zhudi'), fac = faction(hp.faction);
    const world = C.generateWorld({ seed, size });
    const id = 'hw_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
    const p = { id, name: String(opts.name || '').trim() || ('远征世界 ' + (st.world.projects.length + 1) + ' · ' + seed.slice(-4)), seed, size, createdAt: Date.now(), updatedAt: Date.now(), heroId: hp.id, faction: fac.key,
      player: { x: world.spawn.c, y: world.spawn.r }, mp: 7, day: 1, heroBonus: { atk: 0, def: 0, mp: 0 }, resources: { gold: 2000, wood: 20, stone: 20, gem: 2, alch: 1 }, counts: [8, 3, 1, 0, 0, 0, 0], stats: { battles: 0, kills: 0, moves: 0, defeats: 0 }, artifacts: [], items: [], log: ['你在【' + (world.sites.find(s => s.kind === 'city') || { name: '远征营地' }).name + '】启程，世界种子 ' + seed + ' · ' + size + '×' + size + '。'], siteState: {}, exploredBits: '' };
    world.explored = new Uint8Array(world.tiles.length);
    C.revealFor(world, p.player.x, p.player.y, world.explored);
    p.exploredBits = C.serializeBits(world.explored);
    worldCache.set(id, world);
    st.world.projects.push(p); st.world.activeId = id;
    return p;
  }
  function createDefault(st) { const p = createProject(st, { name: '', seed: '', size: 128, heroId: st.heroId || 'zhudi' }); save(st, p); return p; }
  function fmtTime(t) { try { return new Date(t).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function siteKindName(s) { return (C.SITE_KINDS[s.kind] && C.SITE_KINDS[s.kind].name) || s.kind; }
  function siteGlyph(s) { return (C.SITE_KINDS[s.kind] && C.SITE_KINDS[s.kind].glyph) || s.glyph || '◆'; }
  function interactLabel(s) { return ({ chest: '开启宝箱', harvest: '采集物资', mine: '占领矿场', village: '休整与补给', merchant: '与商人交易', barracks: '征募兵种', altar: '祭坛祝福', city: '进入城池', temple: '探索神庙', ancient_ruin: '探索古代遗迹', ruin_small: '搜索小型废墟', hidden_realm: '进入隐藏秘境', ancient_site: '解读远古遗址', portal: '进入传送门', world_boss: '挑战世界首领', lair: '清剿大型巢穴', camp: '迎战野怪营地' }[s.kind] || '互动'); }

  function topHtml(st, p) {
    return `<header class="htw-topbar"><div class="htw-brand"><span class="htw-brandmark">◈</span><div><b>宏图远征</b><small>大世界随机探索 · GRAND CAMPAIGN</small></div></div>
      <div class="htw-saveinfo"><span>当前世界</span><b>${H(p.name)}</b><small>SEED ${H(p.seed)} · ${p.size}×${p.size} · ${fmtTime(p.updatedAt)} 已保存</small></div>
      <div class="htw-res">${C.RESOURCES.map(r => `<span title="${r[1]}"><i>${r[2]}</i><b>${Number(p.resources[r[0]] || 0)}</b></span>`).join('')}</div>
      <div class="htw-topacts"><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-open-save">保存 / 命名</button><button type="button" class="htw-btn" data-act="ht" data-ht="w-projects">存档 / 新世界</button><button type="button" class="htw-btn htw-btn-exit" data-act="ht" data-ht="w-exit">退出</button></div></header>`;
  }
  function apbarHtml(p) {
    const mx = maxAp(p), mp = Math.max(0, Math.min(mx, Number(p.mp) || 0)); let pips = '';
    for (let i = 0; i < mx; i++) pips += `<i class="${i < mp ? 'is-on' : ''}"></i>`;
    return `<section class="htw-card htw-apcard"><div class="htw-cardhead"><b>行动条</b><span>${mp} / ${mx}</span></div><div class="htw-apbar" role="img" aria-label="行动条 ${mp}/${mx}">${pips}</div><p>除山脉外，每走一格消耗 1 格行动力 · 每日恢复 ${mx}</p></section>`;
  }
  function questsHtml(p, world) {
    const exp = world.explored.reduce((a, b) => a + b, 0), pct = Math.round(exp / world.tiles.length * 1000) / 10;
    const mines = world.sites.filter(s => s.kind === 'mine'), owned = mines.filter(s => (siteFlag(p, s) || {}).owned).length;
    const boss = world.sites.find(s => s.kind === 'world_boss'), bossDone = !!(boss && (siteFlag(p, boss) || {}).done);
    return `<section class="htw-card htw-quests"><div class="htw-cardhead"><b>当前任务</b><span>${pct}%</span></div>
      <div class="htw-quest"><i>◈</i><span>探索世界 <em>${pct}%</em></span></div>
      <div class="htw-quest"><i>◆</i><span>占领矿场 <em>${owned}/${mines.length}</em></span></div>
      <div class="htw-quest"><i>☠</i><span>击败世界首领 <em>${bossDone ? '已完成' : '未完成'}</em></span></div>
      <div class="htw-progress"><i style="width:${pct}%"></i></div></section>`;
  }
  function leftHtml(st, p, world) {
    const h = hero(p.heroId), f = faction(p.faction);
    const owned = world.sites.filter(s => (siteFlag(p, s) || {}).owned).length;
    const diffInfo = window.TideBattleCore && window.TideBattleCore.DIFFICULTIES && window.TideBattleCore.DIFFICULTIES[p.aiDifficulty || 'normal'];
    return `<aside class="htw-side">
      <section class="htw-card htw-herop"><div class="htw-heroart"><span>◈</span></div><div><small>${H(f.name)} · ${H(h.role)}</small><h1>${H(h.name)}</h1><p>${H(h.specialty || '')} · ${H(h.tendency || '')}</p></div></section>
      ${apbarHtml(p)}
      <section class="htw-card htw-statcard"><div><small>世界</small><b>${p.size}×${p.size}</b><em>${SIZE_NAME[p.size] || ''}</em></div><div><small>已探索</small><b>${world.explored.reduce((a, b) => a + b, 0)}</b><em>格</em></div><div><small>已占领</small><b>${owned}</b><em>地点</em></div><div><small>战斗</small><b>${p.stats.battles || 0}</b><em>胜利/${p.stats.kills || 0} 歼敌</em></div></section>
      ${questsHtml(p, world)}
      <div class="htw-sidebtns"><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-town">🏯 五城 · 建设 / 征募</button><button type="button" class="htw-btn" data-act="ht" data-ht="w-bag">🎒 背包</button><button type="button" class="htw-btn" data-act="ht" data-ht="w-end-day">🌙 结束本日</button></div>
      <button type="button" class="htw-btn" style="width:100%" data-act="ht" data-ht="w-ai-cycle">🤖 战术 AI：${H(diffInfo ? diffInfo.label : (p.aiDifficulty || 'normal'))} · 点击切换</button>
      <div class="htw-help"><b>探索操作</b><span>WASD / 方向键：立即移动一格</span><span>单击地面 / 地点：只显示路线</span><span>双击（同格500ms内再点）：开始行军</span><span>实线＝今日到达 · 虚线＝行动不足，需先结束本日</span><span>E：交互 · Ctrl+滚轮：缩放</span></div>
    </aside>`;
  }
  function markerHtml(p, world, s) {
    const f = siteFlag(p, s) || {}, x = s.c - p.player.x, y = s.r - p.player.y, ts = MAP_TILE * ui.zoom;
    if (!world.explored[s.i] || Math.abs(x) > 15 || Math.abs(y) > 11) return '';
    return `<span class="htw-marker htw-tier${s.tier}${f.done ? ' is-done' : ''}" role="button" tabindex="0" data-act="ht" data-ht="w-site" data-i="${s.i}" title="${H(s.name)} · ${H(siteKindName(s))}" style="left:calc(50% + ${(x * ts).toFixed(1)}px);top:calc(50% + ${(y * ts).toFixed(1)}px);--htw-ts:${ts}px">${H(siteGlyph(s))}</span>`;
  }
  function detailHtml(st, p, world) {
    const curIdx = p.player.y * world.width + p.player.x, t = world.tiles[curIdx], selIdx = ui.selected != null ? ui.selected : curIdx, s = world.tiles[selIdx] ? world.tiles[selIdx].site : null;
    const f = s ? (siteFlag(p, s) || {}) : {}, hereSite = t.site, hereFlag = hereSite ? (siteFlag(p, hereSite) || {}) : {};
    let body = '';
    if (hereSite) body += `<div class="htw-here"><small>你所在的地点</small><b>${H(hereSite.name)}</b><span>${H(siteKindName(hereSite))} · ${H(hereFlag.done || hereFlag.owned ? '已完成' : '待探索')}</span>${hereFlag.done || hereFlag.owned ? '' : `<button type="button" class="htw-btn htw-btn-gold htw-act" data-act="ht" data-ht="w-interact" ${ui.moving ? 'disabled' : ''}>${H(interactLabel(hereSite))} · E</button>`}</div>`;
    if (s) body += `<div class="htw-siteinfo"><div class="htw-sitehead"><span class="htw-siteglyph">${H(siteGlyph(s))}</span><div><small>${H(C.SITE_TIERS[s.tier])}地点${s.rank === 'boss' ? ' · 世界级' : s.rank === 'elite' ? ' · 精锐' : ''}</small><b>${H(s.name)}</b></div></div><div class="htw-tags"><span>${H(siteKindName(s))}</span><span>${H((C.TERRAIN[s.biome] || {}).name || s.biome)}</span><span>${s.tier >= 4 ? '稀有' : s.tier === 3 ? '高级' : s.tier === 2 ? '中级' : '普通'}</span></div><p><b>生成条件</b> ${H(s.rule || '')}</p>${s.reward ? `<p><b>奖励</b> ${H(resLine(s.reward)) || '未知'}</p>` : ''}${s.effect ? '<p><b>祭坛效果</b> 随机永久强化（攻击/防御/行动上限）</p>' : ''}<p class="htw-detailnote">${selIdx === curIdx ? '点击右侧「交互」或按 E 可进行调查。' : '单击显示路线，双击开始行军。'}</p></div>`;
    else body += `<div class="htw-tileinfo"><div class="htw-tilelabel"><span>${H(C.TERRAIN[t.terrain].name)}</span><em>${(t.terrain === 'M' && !t.pass) ? '山脉·不可通行' : '可通行 · 每格1行动'}${t.road ? ' · 道路' : ''}${t.bridge ? ' · 桥梁' : ''}${t.river ? ' · 河流' : ''}</em></div><p>坐标 (${t.c}, ${t.r}) · 海拔 ${Math.round(t.elevation * 100)} · 湿度 ${Math.round(t.moisture * 100)} · 温度 ${Math.round(t.temperature * 100)}</p><p>${t.terrain === 'M' && !t.pass ? '山脉无法直接通行；山间隘口除外。' : '新行军规则：除山脉外，所有地形每格统一消耗 1 格行动力。'}</p></div>`;
    const near = world.sites.filter(x => world.explored[x.i] && x.i !== curIdx).sort((a, b) => Math.hypot(a.c - t.c, a.r - t.r) - Math.hypot(b.c - t.c, b.r - t.r)).slice(0, 5);
    return `<aside class="htw-detail"><section class="htw-card htw-detail-card"><div class="htw-cardhead"><b>地点情报</b><span>${H(C.TERRAIN[t.terrain].name)} (${t.c},${t.r})</span></div>${body}${near.length ? `<div class="htw-near"><small>已发现的地点</small>${near.map(x => `<button type="button" data-act="ht" data-ht="w-site" data-i="${x.i}"><i>${H(siteGlyph(x))}</i><span>${H(x.name)}</span><em>${Math.hypot(x.c - t.c, x.r - t.r) | 0}格</em></button>`).join('')}</div>` : ''}</section><section class="htw-card htw-logcard"><div class="htw-cardhead"><b>探索记录</b><span>最近 5 条</span></div>${p.log.slice(-5).reverse().map(x => `<div class="htw-logline">· ${H(x)}</div>`).join('')}</section></aside>`;
  }
  function modalsHtml(st, p) {
    if (!ui.modal) return '';
    if (ui.modal === 'exit') return '<div class="htw-modal-bg"><div class="htw-modal"><div class="htw-kick">LEAVE THE EXPEDITION</div><h2>退出宏图远征？</h2><p>你的世界和当前进度会自动保存。只有在确认后才会返回主界面。</p><div class="htw-modbtns"><button type="button" class="htw-btn" data-act="ht" data-ht="w-close-modal">继续探索</button><button type="button" class="htw-btn htw-btn-exit" data-act="ht" data-ht="w-confirm-exit">保存并退出</button></div></div></div>';
    if (ui.modal === 'save') return `<div class="htw-modal-bg"><div class="htw-modal"><div class="htw-kick">SAVE THE WORLD</div><h2>保存并命名当前地图</h2><p>每一张世界地图都是独立项目。自动保存始终开启，也可以在这里给地图起名。</p><label class="htw-field">地图名称<input id="htw-save-name" maxlength="24" value="${H(ui.saveName || p.name)}" autocomplete="off"></label><div class="htw-modbtns"><button type="button" class="htw-btn" data-act="ht" data-ht="w-close-modal">取消</button><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-save-confirm">保存名称</button></div></div></div>`;
    if (ui.modal === 'projects') return `<div class="htw-modal-bg"><div class="htw-modal htw-modal-wide"><div class="htw-kick">WORLD SAVES</div><h2>世界项目</h2><p>每个项目独立保存；切换或新建世界不会覆盖其他地图。</p><div class="htw-projects">${st.world.projects.map(x => `<div class="htw-project${x.id === st.world.activeId ? ' active' : ''}"><div><b>${H(x.name)}</b><small>SEED ${H(x.seed)} · ${x.size}×${x.size} · 第 ${x.day} 日 · ${fmtTime(x.updatedAt)}</small></div><div><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-project-load" data-id="${H(x.id)}">载入</button><button type="button" class="htw-btn htw-btn-exit" data-act="ht" data-ht="w-project-delete" data-id="${H(x.id)}">删除</button></div></div>`).join('')}</div><div class="htw-modbtns"><button type="button" class="htw-btn" data-act="ht" data-ht="w-close-modal">关闭</button><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-new-open">✦ 新建随机世界</button></div></div></div>`;
    if (ui.modal === 'new') return `<div class="htw-modal-bg"><div class="htw-modal"><div class="htw-kick">NEW WORLD</div><h2>生成新的随机大世界</h2><p>同一种子与尺寸会生成同一张地图；不同种子会生成不同的地形、地点与道路。</p><div class="htw-sizegrid">${SIZES.map(n => `<button type="button" class="htw-sizebtn${(ui.draft && ui.draft.size) === n ? ' active' : ''}" data-act="ht" data-ht="w-new-size" data-size="${n}"><b>${n}×${n}</b><small>${SIZE_NAME[n]}</small></button>`).join('')}</div><label class="htw-field">世界名称<input id="htw-new-name" maxlength="24" value="${H(ui.draft && ui.draft.name || '')}" placeholder="例如：我的新大陆"></label><label class="htw-field">世界种子<input id="htw-new-seed" maxlength="40" value="${H(ui.draft && ui.draft.seed || '')}" placeholder="留空则随机"></label><label class="htw-field">主将<select id="htw-new-hero">${D.heroes.map(h => `<option value="${H(h.id)}"${(ui.draft && ui.draft.heroId) === h.id ? ' selected' : ''}>${H(h.name)} · ${H(h.role)}</option>`).join('')}</select></label><div class="htw-modbtns"><button type="button" class="htw-btn" data-act="ht" data-ht="w-close-modal">取消</button><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-create">生成世界</button></div></div></div>`;
    if (ui.modal === 'bag') return `<div class="htw-modal-bg"><div class="htw-modal"><div class="htw-kick">TRAVEL PACK</div><h2>背包</h2><div class="htw-bagres">${C.RESOURCES.map(r => `<span><i>${r[2]}</i>${H(r[1])}<b>${p.resources[r[0]] || 0}</b></span>`).join('')}</div><h3>物品</h3>${p.items && p.items.length ? `<ul>${p.items.map(x => `<li>${H(x)}</li>`).join('')}</ul>` : '<p>还没有物品。宝箱、祭坛和遗迹会留下纪念。</p>'}<p>主将：${H(hero(p.heroId).name)} · 军团 ${p.counts.reduce((a, b) => a + (Number(b) || 0), 0)} 人</p><div class="htw-modbtns"><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-close-modal">收起背包</button></div></div></div>`;
    if (ui.modal === 'notice') return `<div class="htw-modal-bg"><div class="htw-modal"><div class="htw-kick">WORLD EVENT</div><h2>${H(ui.noticeTitle || '世界事件')}</h2><p>${H(ui.notice)}</p><div class="htw-modbtns"><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-close-modal">继续探索</button></div></div></div>`;
    return '';
  }
  function routeTipHtml(p, world) {
    const r = ui.route; if (!r || r.projectId !== p.id) return '';
    const t = world.tiles[r.goal]; if (!t) return '';
    if (!r.reachable) return `<div class="htw-route-tip is-blocked"><b>到不了 · (${t.c}, ${t.r}) ${H(C.TERRAIN[t.terrain].name)}</b><span>虚线 · 无法到达</span><small>山脉或其他阻挡物隔断了道路（山间隘口除外）</small><i>红线虚线为示意，不是实际路径</i></div>`;
    if (!r.cost) return `<div class="htw-route-tip is-solid"><b>你就在这里 (${t.c}, ${t.r})</b><span>选择其他格规划路线</span><small>单机显示路线 · 双击开始行走</small></div>`;
    const enough = r.cost <= p.mp, days = enough ? 0 : Math.ceil((r.cost - p.mp) / Math.max(1, maxAp(p)));
    return `<div class="htw-route-tip ${enough ? 'is-solid' : 'is-dashed'}"><b>${enough ? '实线路线 · 今日到达' : '虚线路线 · 行动不足（至少还需 ' + days + ' 日）'}</b><span>前往 (${t.c}, ${t.r}) ${H(C.TERRAIN[t.terrain].name)}</span><small>全程 ${r.cost} 格 · 每格 1 行动 · 当前 ${p.mp}/${maxAp(p)}</small><i>${enough ? '单击只规划 · 同一格 500ms 内再点一次（双击）开始行军' : '双击不会强行跨日；请先点「结束本日」，等行动恢复后再出发'}</i></div>`;
  }
  function worldView(st, p) {
    const world = getWorld(p); updateVision(p, world);
    if (ui.selected == null || !world.tiles[ui.selected]) ui.selected = p.player.y * world.width + p.player.x;
    const visSites = world.sites.filter(s => world.visible[s.i]).length;
    const markers = world.sites.map(s => markerHtml(p, world, s)).join('');
    return `<div class="htw-root" data-htw-world="1">
      ${topHtml(st, p)}
      <div class="htw-body">
        ${leftHtml(st, p, world)}
        <section class="htw-mapcol"><div class="htw-maphead"><div><b>${H(SIZE_NAME[p.size] || '')} · ${p.size}×${p.size}</b><span>视口裁剪 · 32×32 区块加载 · 种子决定地形</span></div><div class="htw-zoomers"><span>视野内 ${visSites} 个地点</span><button type="button" class="htw-btn htw-btn-sm" data-act="ht" data-ht="w-zoom-out" title="缩小">−</button><b>${ui.zoom}×</b><button type="button" class="htw-btn htw-btn-sm" data-act="ht" data-ht="w-zoom-in" title="放大">+</button><button type="button" class="htw-btn htw-btn-sm" data-act="ht" data-ht="w-center">⌖ 居中</button></div></div>
          <div class="htw-mapwrap" id="htw-mapwrap"><canvas id="htw-canvas" tabindex="0" aria-label="可探索的大世界地图，单击规划路线，双击开始移动"></canvas><div class="htw-markers">${markers}</div><div class="htw-coords" id="htw-coords">坐标 ${p.player.x}, ${p.player.y} · ${H(C.TERRAIN[world.tiles[p.player.y * world.width + p.player.x].terrain].name)}</div>${routeTipHtml(p, world)}<div class="htw-maphelp">单击显示路线（实线/虚线+还需天数）· 双击开始行走 · WASD/方向键可单步 · E 交互 · Ctrl+滚轮缩放</div><div class="htw-hover" id="htw-hover"></div><div class="htw-minimap"><canvas id="htw-mini" width="180" height="180"></canvas><span>小地图 · 全图探索 ${Math.round(world.explored.reduce((a, b) => a + b, 0) / world.tiles.length * 100)}%</span></div></div>
        </section>
        ${detailHtml(st, p, world)}
      </div>
      <footer class="htw-footer"><span>宏图远征 · 大世界探索</span><span>行动条 ${p.mp}/${maxAp(p)} · 第 ${p.day} 日</span><span>自动保存已开启 · 关闭页面不会丢失这张地图</span></footer>
      ${modalsHtml(st, p)}
    </div>`;
  }
  function createView(st) {
    const d = ui.draft || (ui.draft = { size: 128, name: '', seed: '', heroId: st.heroId || 'zhudi' });
    return `<div class="htw-root htw-create-root"><header class="htw-topbar"><div class="htw-brand"><span class="htw-brandmark">◈</span><div><b>宏图远征</b><small>大世界随机探索 · GRAND CAMPAIGN</small></div></div><div class="htw-saveinfo"><span>新世界</span><b>尚未进入世界</b><small>完成后会自动生成一张随机大世界地图</small></div></header><main class="htw-create"><div class="htw-kick">PROCEDURAL WORLD</div><h1>开辟你的大世界</h1><p>地形由 Perlin 噪声、多层高度/湿度/温度、生态约束与平滑算法生成；相同种子与尺寸可复现同一张地图。</p><div class="htw-sizegrid">${SIZES.map(n => `<button type="button" class="htw-sizebtn${d.size === n ? ' active' : ''}" data-act="ht" data-ht="w-new-size" data-size="${n}"><b>${n}×${n}</b><small>${SIZE_NAME[n]}</small></button>`).join('')}</div><label class="htw-field">世界名称<input id="htw-new-name" maxlength="24" value="${H(d.name)}" placeholder="我的新大陆"></label><label class="htw-field">世界种子<input id="htw-new-seed" maxlength="40" value="${H(d.seed)}" placeholder="留空则随机"></label><label class="htw-field">主将<select id="htw-new-hero">${D.heroes.map(h => `<option value="${H(h.id)}"${d.heroId === h.id ? ' selected' : ''}>${H(h.name)} · ${H(h.role)}</option>`).join('')}</select></label><div class="htw-modbtns"><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-create">✦ 生成随机大世界</button></div></main></div>`;
  }

  // ---------- entry hub: load a save or create a new world ----------
  function hubView(st) {
    const d = ui.draft || (ui.draft = { size: 128, name: '', seed: '', heroId: st.heroId || 'zhudi' });
    const saves = st.world.projects.map(x => {
      const bits = C.deserializeBits(x.exploredBits, x.size * x.size); let seen = 0; for (const b of bits) seen += b ? 1 : 0;
      const pct = Math.round(seen / (x.size * x.size) * 1000) / 10;
      const h = hero(x.heroId);
      return `<article class="htw-save-row${x.id === st.world.activeId ? ' is-current' : ''}"><div class="htw-save-crest">${H(pct >= 50 ? '✦' : '◇')}</div><div class="htw-save-main"><b>${H(x.name)}</b><small>${H(h.name)} · ${x.size}×${x.size} ${H(SIZE_NAME[x.size] || '')} · 第 ${x.day || 1} 日</small><span>SEED ${H(x.seed)} · 探索 ${pct}% · ${fmtTime(x.updatedAt)}</span></div><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-project-load" data-id="${H(x.id)}">加载存档</button></article>`;
    }).join('');
    return `<div class="htw-root htw-hub-root"><header class="htw-topbar"><div class="htw-brand"><span class="htw-brandmark">◈</span><div><b>宏图远征</b><small>大世界随机探索 · GRAND CAMPAIGN</small></div></div><div class="htw-saveinfo"><span>世界档案</span><b>选择一段宏图</b><small>读取已有世界，或从新的种子开始</small></div><div class="htw-topacts"><button type="button" class="htw-btn htw-btn-exit" data-act="ht" data-ht="w-exit">退出</button></div></header>
      <main class="htw-hub"><div class="htw-hubhead"><div class="htw-kick">THE GRAND CAMPAIGN · 世界档案</div><h1>你的宏图，从哪一张开始？</h1><p>每一张世界地图都是独立项目：地形、迷雾、资源、主城和战斗进度都会保存。读取旧存档继续征途，或选择尺寸与种子，生成一张全新的世界。</p></div>
      <div class="htw-hubgrid"><section class="htw-hubpanel htw-saves"><div class="htw-paneltitle"><span>加载存档</span><small>LOAD SAVE</small></div>${saves || '<div class="htw-empty"><b>还没有世界存档</b><span>在右侧创建一个新地图，写下第一段传奇。</span></div>'}</section>
      <section class="htw-hubpanel htw-newsave"><div class="htw-paneltitle"><span>创建新地图</span><small>NEW WORLD</small></div><p class="htw-newdesc">程序化生成：Perlin 多层噪声 · 高度/湿度/温度 · 10 种生态 · 17 类地点 · A* 道路 · 32×32 Chunk。</p><div class="htw-sizegrid">${SIZES.map(n => `<button type="button" class="htw-sizebtn${d.size === n ? ' active' : ''}" data-act="ht" data-ht="w-new-size" data-size="${n}"><b>${n}×${n}</b><small>${SIZE_NAME[n]}</small></button>`).join('')}</div><label class="htw-field">世界名称<input id="htw-new-name" maxlength="24" value="${H(d.name)}" placeholder="我的新大陆"></label><label class="htw-field">世界种子<input id="htw-new-seed" maxlength="40" value="${H(d.seed)}" placeholder="留空则随机"></label><label class="htw-field">主将<select id="htw-new-hero">${D.heroes.map(h => `<option value="${H(h.id)}"${d.heroId === h.id ? ' selected' : ''}>${H(h.name)} · ${H(h.role)}</option>`).join('')}</select></label><div class="htw-modbtns"><button type="button" class="htw-btn htw-btn-gold" data-act="ht" data-ht="w-create">✦ 创建新地图</button></div></section></div>
      <div class="htw-hubfoot">每张地图有自己的世界观序章 · 进入后序章以打字机缓缓展开 · 序章结束后开始战斗</div></main>${modalsHtml(st, projectOf(st) || { name: '', resources: {}, items: [], heroId: 'zhudi' })}</div>`;
  }

  // ---------- per-world lore + typewriter before gameplay ----------
  function worldLore(p, world) {
    if (p.lore && p.lore.paragraphs) return p.lore;
    const city = world.sites.find(s => s.kind === 'city') || { name: '无名王城' };
    const hp = hero(p.heroId), fac = faction(p.faction), rng = C.rng32(C.hashSeed(String(p.seed) + '|lore|' + p.size));
    const pick = arr => arr[Math.floor(rng() * arr.length)];
    const count = {}; for (const t of world.tiles) count[t.terrain] = (count[t.terrain] || 0) + 1;
    const biomeNames = C.TERRAIN_ORDER.filter(k => k !== 'W' && k !== 'S').sort((a, b) => (count[b] || 0) - (count[a] || 0)).slice(0, 3).map(k => C.TERRAIN[k].name);
    const ruin = world.sites.find(s => s.kind === 'ancient_ruin'), boss = world.sites.find(s => s.kind === 'world_boss');
    const village = world.sites.find(s => s.kind === 'village'), mine = world.sites.find(s => s.kind === 'mine'), altar = world.sites.find(s => s.kind === 'altar');
    const epochs = ['潮生纪', '灰烬纪', '残星纪', '长河纪', '双月纪', '铸钟纪'], legends = ['失落的星轨', '潮下旧王', '没有尽头的商路', '沉睡的地脉', '第五座王冠', '被风抹去的名字'];
    const wa = pick(['微光', '古盐', '霜白', '铜锈', '晨雾', '琥珀', '星屑']), wb = pick(['潮声', '麦浪', '长路', '余烬', '月痕', '铁马', '云帆']);
    const p1 = `${pick(epochs)}的最后一场大雾散去，${wa}${wb}之地重新显出轮廓。${city.name}的旧钟在晨光里敲了三下，城墙上的旗帜换了颜色——它的新主人，是${hp.name}。`;
    const p2 = `这片大陆有${biomeNames.join('、')}与沉默的水脉。${village ? village.name + '的炊烟' : '远村的炊烟'}沿着古道升起，${mine ? mine.name : '山腹的矿脉'}在地下等待锤声，而${ruin ? ruin.name : '古代遗迹'}的门缝里，还留着前一个纪元的回响。`;
    const p3 = `传说中，${legends[Math.floor(rng() * legends.length)]}正藏在探索迷雾之外；${boss ? boss.name : '世界深处'}的守军也在等待一个足够勇敢的名字。${fac.name}的旌旗在城头展开，${altar ? altar.name + '的火光' : '古老祭坛的火光'}为你指路。`;
    const lore = { kicker: '序章 · ' + wa + wb, title: p.name, paragraphs: [p1, p2, p3], closing: '战斗的号角已经响起。' };
    p.lore = lore; return lore;
  }
  function introView(st) {
    const p = projectOf(st); if (!p) return hubView(st);
    const world = getWorld(p), lore = worldLore(p, world), hp = hero(p.heroId);
    return `<div class="htw-root htw-intro-root"><div class="htw-intro-sky" aria-hidden="true"></div><header class="htw-topbar"><div class="htw-brand"><span class="htw-brandmark">◈</span><div><b>宏图远征</b><small>大世界随机探索 · GRAND CAMPAIGN</small></div></div><div class="htw-saveinfo"><span>世界正在加载</span><b>${H(p.name)}</b><small>SEED ${H(p.seed)} · ${p.size}×${p.size} · ${H(hp.name)}</small></div><div class="htw-topacts"><button type="button" class="htw-btn htw-btn-exit" data-act="ht" data-ht="w-exit">退出</button></div></header>
      <main class="htw-intro"><div class="htw-intro-kicker">${H(lore.kicker)}</div><h1>${H(lore.title)}</h1><div class="htw-intro-rule">✦ ── 世界序章 ── ✦</div><div class="htw-intro-scroll"><div id="htw-intro-type" class="htw-intro-type" aria-live="polite"></div><span class="htw-intro-caret" aria-hidden="true">▌</span></div><div class="htw-intro-foot"><span id="htw-intro-status">世界正在缓缓展开…</span><button type="button" class="htw-btn htw-btn-sm" data-act="ht" data-ht="w-skip-intro">跳过序章 ›</button></div></main>${modalsHtml(st, p)}</div>`;
  }
  function introStart(p) {
    const world = getWorld(p), lore = worldLore(p, world);
    if (ui.intro && ui.intro.id === p.id) { const node = document.getElementById('htw-intro-type'); if (node && !node.textContent) node.textContent = ui.intro.text.slice(0, ui.intro.pos); return; }
    if (ui.intro) { clearInterval(ui.intro.timer); clearTimeout(ui.intro.pause); }
    ui.intro = { id: p.id, text: lore.paragraphs.join('\n\n') + '\n\n—— ' + lore.closing + ' ——', pos: 0, done: false, timer: null, pause: null, started: false };
    const el = document.getElementById('htw-intro-type'); if (!el) return;
    el.textContent = '';
    const intro = ui.intro;
    intro.timer = setInterval(() => {
      const node = document.getElementById('htw-intro-type');
      if (!node || !ui.intro || ui.intro !== intro) { clearInterval(intro.timer); return; }
      intro.pos = Math.min(intro.text.length, intro.pos + 1); node.textContent = intro.text.slice(0, intro.pos);
      if (intro.pos >= intro.text.length) {
        clearInterval(intro.timer); intro.timer = null; intro.done = true;
        const status = document.getElementById('htw-intro-status'); if (status) status.textContent = '序章已毕 · 停顿片刻 · 即将开始战斗';
        document.querySelector('.htw-intro-caret')?.classList.add('is-paused');
        intro.pause = setTimeout(finishIntro, 1500);
      }
    }, 32);
  }
  function finishIntro() {
    const intro = ui.intro; if (intro) { clearInterval(intro.timer); clearTimeout(intro.pause); intro.timer = null; intro.pause = null; intro.done = true; }
    const st = activeConfig(); if (S.view !== 'ht' || st.world.page !== 'intro') return;
    if (!projectOf(st)) return;
    st.world.page = 'world'; ui.modal = null; HT().save(); say('序章结束 · 远征与战斗开始！', 'success'); render();
  }
  function enterIntro(p) {
    const st = activeConfig(), world = getWorld(p); worldLore(p, world);
    if (ui.intro) { clearInterval(ui.intro.timer); clearTimeout(ui.intro.pause); }
    ui.intro = null;
    st.world.activeId = p.id; st.world.page = 'intro'; ui.modal = null; ui.selected = null; ui.zoom = 1; ui.route = null; ui.lastPlanIndex = -1; HT().save(); render();
  }

  // ---------- canvas tilemap renderer (generator data stays separate) ----------
  let atlas = null, atlasCtx = null;
  function buildAtlas() {
    if (atlas) return atlas;
    atlas = document.createElement('canvas'); atlas.width = 128; atlas.height = 320; atlasCtx = atlas.getContext('2d'); atlasCtx.imageSmoothingEnabled = false;
    C.TERRAIN_ORDER.forEach((code, row) => {
      const b = C.TERRAIN[code], pal = b.palette;
      for (let v = 0; v < 4; v++) {
        const x0 = v * 32, y0 = row * 32, rd = C.rng32(C.hashSeed(code + '|' + v));
        atlasCtx.fillStyle = pal[0]; atlasCtx.fillRect(x0, y0, 32, 32);
        const px = (x, y, w, h, color) => { atlasCtx.fillStyle = color; atlasCtx.fillRect(x0 + x, y0 + y, w, h); };
        if (code === 'G') { for (let k = 0; k < 26; k++) { const x = 1 + Math.floor(rd() * 29), y = 3 + Math.floor(rd() * 27); if (rd() < .58) px(x, y, 1, 2, pal[2]); else px(x, y, 2, 1, pal[1]); } px(9 + v * 2, 22, 1, 4, pal[3]); px(10, 20, 1, 4, pal[3]); px(8, 24, 2, 1, pal[2]); }
        if (code === 'F') { for (let k = 0; k < 10; k++) { const x = 2 + Math.floor(rd() * 24), y = 5 + Math.floor(rd() * 23); px(x, y + 4, 2, 6, pal[3]); px(x - 2, y + 2, 6, 5, pal[2]); px(x, y, 3, 4, pal[1]); px(x + 1, y, 1, 2, pal[3]); } px(22, 4, 2, 2, pal[3]); }
        if (code === 'D') { for (let k = 0; k < 6; k++) { const x = 2 + Math.floor(rd() * 22), y = 4 + Math.floor(rd() * 24); px(x, y, 8, 1, pal[2]); px(x + 2, y - 1, 4, 1, pal[1]); } px(4, 24, 2, 1, pal[3]); px(25, 8, 1, 1, pal[3]); }
        if (code === 'H') { for (let k = 0; k < 4; k++) { const x = 1 + Math.floor(rd() * 16), y = 8 + Math.floor(rd() * 18); px(x, y + 3, 14, 2, pal[2]); px(x + 2, y, 10, 3, pal[1]); px(x + 4, y - 2, 6, 2, pal[3]); px(x + 2, y + 5, 12, 1, pal[0]); } }
        if (code === 'M') { for (let k = 0; k < 3; k++) { const x = 1 + k * 10, base = 23 - (k % 2) * 3; px(x + 5, base - 13, 1, 13, pal[2]); px(x + 3, base - 8, 5, 8, pal[1]); px(x + 1, base - 4, 9, 4, pal[0]); px(x + 3, base - 10, 3, 3, pal[3]); px(x + 1, base, 10, 2, pal[2]); } }
        if (code === 'S') { for (let k = 0; k < 7; k++) { const x = 1 + Math.floor(rd() * 23), y = 2 + Math.floor(rd() * 25); px(x, y, 6, 1, pal[1]); px(x + 2, y + 1, 4, 1, pal[3]); } px(3, 27, 16, 1, pal[2]); }
        if (code === 'W') { for (let k = 0; k < 7; k++) { const x = 1 + Math.floor(rd() * 24), y = 2 + Math.floor(rd() * 25); px(x, y, 5, 1, pal[1]); px(x + 2, y + 1, 3, 1, pal[2]); } px(16, 25, 9, 1, pal[3]); }
        if (code === 'B') { for (let k = 0; k < 10; k++) { const x = 2 + Math.floor(rd() * 27), y = 4 + Math.floor(rd() * 25); px(x, y, 2, 2, pal[2]); if (rd() < .5) px(x + 1, y - 1, 2, 1, pal[3]); } for (let k = 0; k < 3; k++) { const x = 5 + Math.floor(rd() * 21), y = 8 + Math.floor(rd() * 16); px(x, y, 5, 2, pal[1]); px(x + 1, y - 1, 2, 1, pal[3]); } }
        if (code === 'A') { px(3, 7, 13, 1, pal[2]); px(12, 8, 2, 3, pal[2]); px(14, 10, 10, 1, pal[2]); px(9, 21, 1, 4, pal[3]); px(10, 24, 8, 1, pal[3]); for (let k = 0; k < 5; k++) px(2 + Math.floor(rd() * 26), 1 + Math.floor(rd() * 28), 2, 1, pal[2]); }
        if (code === 'R') { for (let y = 0; y < 32; y += 8) for (let x = (y / 8 % 2) * 6; x < 32; x += 12) px(x, y, 11, 7, pal[1]); px(13 + v * 2, 5, 4, 18, pal[2]); px(11 + v * 2, 4, 8, 3, pal[2]); px(15, 10, 1, 3, pal[3]); px(17, 14, 1, 3, pal[3]); px(3, 25, 26, 1, pal[2]); }
        for (let k = 0; k < 12; k++) px(Math.floor(rd() * 32), Math.floor(rd() * 32), 1, 1, rd() < .5 ? pal[2] : pal[3]);
      }
    });
    return atlas;
  }
  function terrainTransition(ctx, world, t, dx, dy, ts, v) {
    const cells = Math.max(4, Math.round(ts / 6)), step = ts / cells, pal0 = C.TERRAIN;
    const edge = (nb, side) => { if (!nb || nb.terrain === t.terrain) return; ctx.globalAlpha = .55; ctx.fillStyle = pal0[nb.terrain].palette[0]; for (let k = 0; k < cells; k++) { const depth = step * (1.2 + (1 + ((k + v + t.i) % 3 === 0 ? 2 : (k + t.i) % 2)) * .3); if (side === 0) ctx.fillRect(dx + k * step, dy, step + .4, depth); else if (side === 1) ctx.fillRect(dx + ts - depth, dy + k * step, depth, step + .4); else if (side === 2) ctx.fillRect(dx + k * step, dy + ts - depth, step + .4, depth); else ctx.fillRect(dx, dy + k * step, depth, step + .4); } ctx.globalAlpha = 1; };
    const N = t.r > 0 ? world.tiles[t.i - world.width] : null, E = t.c < world.width - 1 ? world.tiles[t.i + 1] : null, S = t.r < world.height - 1 ? world.tiles[t.i + world.width] : null, W = t.c > 0 ? world.tiles[t.i - 1] : null;
    edge(N, 0); edge(E, 1); edge(S, 2); edge(W, 3);
    const corner = (diag, n1, n2, x, y) => { if (!diag || diag.terrain === t.terrain || !n1 || !n2 || n1.terrain !== t.terrain || n2.terrain !== t.terrain) return; ctx.globalAlpha = .65; ctx.fillStyle = pal0[diag.terrain].palette[0]; ctx.fillRect(x, y, Math.max(3, ts * .17), Math.max(3, ts * .17)); ctx.globalAlpha = 1; };
    corner(t.r > 0 && t.c < world.width - 1 ? world.tiles[t.i - world.width + 1] : null, N, E, dx + ts * .79, dy + 1);
    corner(t.r < world.height - 1 && t.c < world.width - 1 ? world.tiles[t.i + world.width + 1] : null, S, E, dx + ts * .79, dy + ts * .79);
    corner(t.r < world.height - 1 && t.c > 0 ? world.tiles[t.i + world.width - 1] : null, S, W, dx + 1, dy + ts * .79);
    corner(t.r > 0 && t.c > 0 ? world.tiles[t.i - world.width - 1] : null, N, W, dx + 1, dy + 1);
  }
  function drawDecor(ctx, t, dx, dy, ts) {
    const de = t.decor; if (!de) return; ctx.save(); ctx.translate(dx, dy); ctx.scale(ts / 32, ts / 32);
    ctx.fillStyle = { flower: '#f4a8db', grass: '#8bd277', pebble: '#b6b49c', rock: '#9ba6aa', cave: '#1c2b30', dune: '#f4d695', bones: '#e5dbc0', ruin: '#bdb8a0', pillar: '#c8d0c2', rubble: '#747f80', glyph: '#e7cf77', peak: '#d4dedd', snow: '#f0f7f3', reed: '#a2ba6d', pool: '#3a8a92', mushroom: '#d78e8a', crack: '#302c2c', deadbush: '#9d815b', ripple: '#89d2d2', wave: '#65a7bc', glint: '#a5e3e5' }[de] || '#ddd';
    if (de === 'flower') { ctx.fillRect(15, 12, 2, 8); ctx.fillRect(12, 9, 8, 3); ctx.fillRect(13, 14, 6, 2); ctx.fillStyle = '#ffe6a0'; ctx.fillRect(15, 10, 2, 2); }
    else if (de === 'grass') { for (let k = 0; k < 3; k++) ctx.fillRect(8 + k * 5, 20 - k % 2 * 3, 1, 6 - k % 2 * 2); }
    else if (de === 'pebble') { ctx.fillRect(10, 20, 5, 3); ctx.fillRect(18, 13, 3, 2); }
    else if (de === 'rock') { ctx.fillRect(8, 18, 12, 8); ctx.fillRect(11, 14, 6, 5); ctx.fillStyle = '#606b70'; ctx.fillRect(12, 17, 3, 2); }
    else if (de === 'cave') { ctx.fillRect(8, 17, 14, 10); ctx.fillStyle = '#080c10'; ctx.beginPath(); ctx.arc(15, 24, 4, Math.PI, 0); ctx.fill(); }
    else if (de === 'dune') { ctx.fillStyle = '#e1c486'; ctx.fillRect(4, 21, 16, 2); ctx.fillRect(7, 19, 9, 2); ctx.fillRect(20, 10, 8, 2); }
    else if (de === 'bones') { ctx.fillRect(12, 18, 8, 1); ctx.fillRect(19, 16, 1, 5); ctx.fillRect(21, 17, 1, 4); }
    else if (de === 'ruin' || de === 'pillar') { ctx.fillRect(12, 9, 4, 16); ctx.fillRect(10, 8, 8, 2); ctx.fillRect(11, 24, 6, 2); ctx.fillStyle = '#87999d'; ctx.fillRect(15, 13, 1, 3); }
    else if (de === 'rubble') { ctx.fillRect(7, 23, 5, 4); ctx.fillRect(16, 18, 3, 3); ctx.fillRect(21, 24, 4, 2); }
    else if (de === 'glyph') { ctx.fillRect(14, 10, 2, 2); ctx.fillRect(17, 14, 2, 2); ctx.fillRect(13, 17, 2, 2); ctx.fillRect(18, 20, 2, 2); }
    else if (de === 'reed') { for (let k = 0; k < 4; k++) { ctx.fillRect(7 + k * 5, 17 - k % 2 * 2, 1, 9); ctx.fillRect(6 + k * 5, 16, 3, 1); } }
    else if (de === 'pool') { ctx.fillStyle = '#3a8a92'; ctx.fillRect(8, 20, 11, 5); ctx.fillStyle = '#6bb8ae'; ctx.fillRect(10, 21, 6, 1); }
    else if (de === 'mushroom') { ctx.fillStyle = '#d58a8a'; ctx.fillRect(14, 15, 8, 3); ctx.fillRect(16, 18, 3, 5); ctx.fillStyle = '#f2e1b0'; ctx.fillRect(17, 16, 1, 1); }
    else if (de === 'crack' || de === 'deadbush') { ctx.fillRect(8, 21, 2, 2); ctx.fillRect(10, 19, 2, 2); ctx.fillRect(13, 18, 2, 1); ctx.fillRect(16, 21, 2, 2); ctx.fillRect(20, 17, 1, 4); }
    else if (de === 'peak' || de === 'snow') { ctx.fillRect(14, 7, 2, 4); ctx.fillRect(12, 10, 6, 2); ctx.fillStyle = '#b3c3c3'; ctx.fillRect(11, 12, 8, 2); }
    else if (de === 'ripple') { ctx.fillStyle = '#9de1dd'; ctx.fillRect(7, 18, 9, 1); ctx.fillRect(19, 25, 7, 1); ctx.fillRect(11, 8, 5, 1); }
    else if (de === 'wave' || de === 'glint') { ctx.fillStyle = de === 'glint' ? '#7fbfd0' : '#3d86a3'; ctx.fillRect(6, 11 + (t.i % 5), 8, 1); ctx.fillRect(19, 23, 6, 1); }
    ctx.restore();
  }
  function drawWorldCanvas(p, world) {
    const cv = document.getElementById('htw-canvas'); if (!cv) return;
    const rect = cv.getBoundingClientRect(), W = Math.max(300, rect.width | 0), Hh = Math.max(260, rect.height | 0), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(Hh * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.imageSmoothingEnabled = false; ctx.fillStyle = '#06101a'; ctx.fillRect(0, 0, W, Hh);
    const ts = MAP_TILE * ui.zoom, ox = W / 2 - (p.player.x + .5) * ts, oy = Hh / 2 - (p.player.y + .5) * ts;
    const x0 = Math.max(0, Math.floor(-ox / ts)), y0 = Math.max(0, Math.floor(-oy / ts)), x1 = Math.min(world.width - 1, Math.ceil((W - ox) / ts)), y1 = Math.min(world.height - 1, Math.ceil((Hh - oy) / ts));
    const at = buildAtlas(), phase = Math.floor(performance.now() / 420);
    const visibleChunkTiles = [];
    for (let cy = Math.floor(y0 / C.CHUNK); cy <= Math.floor(y1 / C.CHUNK); cy++) for (let cx = Math.floor(x0 / C.CHUNK); cx <= Math.floor(x1 / C.CHUNK); cx++) { const chunk = C.getChunk(world, cx, cy); if (!chunk) continue; for (const ct of chunk.tiles) if (ct.c >= x0 && ct.c <= x1 && ct.r >= y0 && ct.r <= y1) visibleChunkTiles.push(ct); }
    // Only viewport-intersecting 32×32 chunks are visited; off-screen chunks keep their data but are never drawn.
    for (const t of visibleChunkTiles) {
      const i = t.i, x = t.c, y = t.r, dx = Math.round(ox + x * ts), dy = Math.round(oy + y * ts);
      if (!world.explored[i]) { ctx.fillStyle = ((x + y) & 1) ? '#08111a' : '#060d15'; ctx.fillRect(dx, dy, Math.ceil(ts), Math.ceil(ts)); continue; }
      const variant = (Math.imul(i + 3, 2654435761) >>> 0) % 4, row = C.TERRAIN_ORDER.indexOf(t.terrain);
      ctx.drawImage(at, variant * 32, row * 32, 32, 32, dx, dy, Math.ceil(ts), Math.ceil(ts));
      if (ts >= 18) terrainTransition(ctx, world, t, dx, dy, ts, variant);
      if (ts >= 20 && t.decor) drawDecor(ctx, t, dx, dy, ts);
      if ((t.terrain === 'S' || t.terrain === 'W') && ((t.i + phase) % 7 === 0)) { ctx.fillStyle = t.terrain === 'W' ? '#5da0bd55' : '#b2e5e055'; ctx.fillRect(dx + ts * .18, dy + ts * .42, ts * .22, Math.max(1, ts * .04)); }
      if (t.road) {
        ctx.fillStyle = t.bridge ? '#81694f' : '#c4aa78'; const pw = Math.max(4, ts * .25), cx = dx + ts / 2, cy = dy + ts / 2;
        ctx.fillRect(cx - pw / 2, cy - pw / 2, pw, pw);
        for (const [ddx, ddy, ni] of [[1, 0, i + 1], [-1, 0, i - 1], [0, 1, i + world.width], [0, -1, i - world.width]]) { if (ni < 0 || ni >= world.tiles.length || !world.tiles[ni].road) continue; if (ddx === 1 && x === world.width - 1 || ddx === -1 && x === 0 || ddy === 1 && y === world.height - 1 || ddy === -1 && y === 0) continue; ctx.fillRect(ddx ? (ddx > 0 ? cx : dx) : cx - pw / 2, ddy ? (ddy > 0 ? cy : dy) : cy - pw / 2, ddx ? ts / 2 : pw, ddy ? ts / 2 : pw); }
        if (t.bridge) { ctx.fillStyle = '#4a392c'; for (let k = 0; k < 4; k++) ctx.fillRect(dx + 2, dy + 4 + k * ts / 4, ts - 4, 1); }
        if (t.pass) { ctx.fillStyle = '#b39a75'; ctx.fillRect(dx + ts * .36, dy + ts * .2, ts * .28, ts * .6); }
      }
      if (world.visible[i]) { ctx.fillStyle = 'rgba(255,255,255,.025)'; ctx.fillRect(dx, dy, Math.ceil(ts), Math.ceil(ts)); }
      else { ctx.fillStyle = 'rgba(4,10,20,.56)'; ctx.fillRect(dx, dy, Math.ceil(ts), Math.ceil(ts)); }
    }
    const route = ui.route && ui.route.projectId === p.id ? ui.route : null;
    if (route) {
      const centers = route.path || [p.player.y * world.width + p.player.x, route.goal];
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.5, ts * .14);
      ctx.setLineDash(route.reachable && route.cost <= p.mp ? [] : [Math.max(7, ts * .28), Math.max(5, ts * .2)]);
      ctx.strokeStyle = route.reachable ? (route.cost <= p.mp ? '#ffe596' : '#e9b260') : '#e7655e';
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 8; ctx.globalAlpha = route.reachable ? .92 : .8; ctx.beginPath();
      for (let k = 0; k < centers.length; k++) { const ci = centers[k], cx2 = ox + (ci % world.width + .5) * ts, cy2 = oy + (Math.floor(ci / world.width) + .5) * ts; if (k) ctx.lineTo(cx2, cy2); else ctx.moveTo(cx2, cy2); }
      ctx.stroke(); ctx.restore();
      const gx = ox + (route.goal % world.width + .5) * ts, gy = oy + (Math.floor(route.goal / world.width) + .5) * ts;
      ctx.save(); ctx.strokeStyle = route.reachable ? '#fff0b3' : '#ff8f86'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(gx, gy, Math.max(7, ts * .34), 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    const px = ox + (p.player.x + .5) * ts, py = oy + (p.player.y + .5) * ts, rr = Math.max(8, ts * .32);
    ctx.fillStyle = 'rgba(255,219,130,.16)'; ctx.beginPath(); ctx.arc(px, py, rr + 6 + Math.sin(performance.now() / 420) * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffda7e'; ctx.strokeStyle = '#271a0b'; ctx.lineWidth = Math.max(2, ts * .07); ctx.beginPath(); ctx.arc(px, py, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1c160f'; ctx.font = `bold ${Math.round(ts * .38)}px "LanaPixel","Microsoft YaHei",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('旅', px, py + 1);
    const si = ui.selected != null ? ui.selected : p.player.y * world.width + p.player.x;
    if (si >= 0 && world.visible[si]) { const sx = ox + (si % world.width) * ts, sy = oy + Math.floor(si / world.width) * ts; ctx.strokeStyle = '#ffe7a1'; ctx.lineWidth = 2; ctx.strokeRect(sx + 1.5, sy + 1.5, ts - 3, ts - 3); }
  }
  function drawMinimap(p, world) {
    const cv = document.getElementById('htw-mini'); if (!cv) return; const ctx = cv.getContext('2d'), W = cv.width, n = world.width; ctx.fillStyle = '#050a12'; ctx.fillRect(0, 0, W, W); const step = Math.max(1, Math.ceil(n / 180));
    for (let y = 0; y < n; y += step) for (let x = 0; x < n; x += step) { const t = world.tiles[y * n + x]; if (!world.explored[t.i]) continue; ctx.fillStyle = C.TERRAIN[t.terrain].palette[0]; ctx.fillRect(Math.floor(x / step * W / n * step), Math.floor(y / step * W / n * step), Math.ceil(step * W / n), Math.ceil(step * W / n)); }
    ctx.fillStyle = '#ffe2a0'; ctx.fillRect(Math.floor(p.player.x / n * W) - 2, Math.floor(p.player.y / n * W) - 2, 5, 5);
  }
  let scheduled = false;
  function scheduleDraw() { if (scheduled) return; scheduled = true; requestAnimationFrame(() => { scheduled = false; const st = activeConfig(), p = projectOf(st); if (!p || st.world.battle || !document.getElementById('htw-canvas')) return; const w = getWorld(p); updateVision(p, w); drawWorldCanvas(p, w); drawMinimap(p, w); }); }

  function tileIndexAtCanvasEvent(e) {
    const cv = e.target.closest && e.target.closest('#htw-canvas'); if (!cv) return -1;
    const st = activeConfig(), p = projectOf(st), w = getWorld(p), rect = cv.getBoundingClientRect(), ts = MAP_TILE * ui.zoom;
    const ox = rect.width / 2 - (p.player.x + .5) * ts, oy = rect.height / 2 - (p.player.y + .5) * ts;
    const x = Math.floor((e.clientX - rect.left - ox) / ts), y = Math.floor((e.clientY - rect.top - oy) / ts);
    return x >= 0 && y >= 0 && x < w.width && y < w.height ? y * w.width + x : -1;
  }
  // New movement rule: everything except mountains costs exactly 1 action per tile.
  // Pass tiles (mountain passes) are the only mountains you can cross. Buildings are terminal-only.
  function findTravelPath(world, start, goal) {
    const goalTile = world.tiles[goal]; if (goalTile && goalTile.terrain === 'M' && !goalTile.pass) return null;
    return C.aStar(world, start, goal, { allow: t => { if (t.terrain === 'M' && !t.pass) return false; if (t.i !== goal && t.site && t.site.blocked) return false; return t.i === start || world.explored[t.i] === 1 || world.explored[t.i] === true; }, cost: () => 1 });
  }
  function advanceWorldDay(p, world) {
    let inc = {}, total = 0;
    for (const s of world.sites) if (s.kind === 'mine' && (siteFlag(p, s) || {}).owned) { p.resources[s.res] = (Number(p.resources[s.res]) || 0) + s.income; inc[s.res] = (inc[s.res] || 0) + s.income; total += s.income; }
    p.day += 1; p.mp = maxAp(p);
    let weekNote = '';
    try { if (window.TideCourtsCore && window.TideCourtsCore.rollover) { const r = window.TideCourtsCore.rollover(p, p.day); if (r && r.changed && r.produced) weekNote = ` · 城镇新周产兵 ${r.produced}`; } } catch (e) {}
    log(p, `第 ${p.day} 日：行动条已回满${total ? '，矿场收入 ' + resLine(inc) : ''}${weekNote}。`); updateVision(p, world); return total;
  }
  function planRoute(goalIndex) {
    const st = activeConfig(), p = projectOf(st); if (!p) return;
    const w = getWorld(p), cur = p.player.y * w.width + p.player.x;
    if (goalIndex === cur) { ui.route = { projectId: p.id, goal: goalIndex, path: [cur], cost: 0, reachable: true }; ui.selected = cur; render(); return; }
    if (!w.explored[goalIndex]) { say('那里还在探索迷雾之中。', 'info'); return; }
    const res = findTravelPath(w, cur, goalIndex);
    if (res) { const cost = res.path.length - 1; ui.route = { projectId: p.id, goal: goalIndex, path: res.path, cost, reachable: true }; }
    else ui.route = { projectId: p.id, goal: goalIndex, path: null, cost: Infinity, reachable: false };
    ui.selected = goalIndex; render();
  }
  function tileClick(index) {
    const st = activeConfig(), p = projectOf(st); if (!p || ui.moving || st.world.battle) return;
    const now = Date.now(), same = ui.lastPlanIndex === index && now - ui.lastPlanAt <= 520 && ui.route && ui.route.goal === index;
    if (same && ui.route.reachable) { ui.lastPlanIndex = -1; moveTo(index); return; }
    if (same && !ui.route.reachable) { say('山脉隔断了路，无法到达这一格。', 'error'); }
    ui.lastPlanIndex = index; ui.lastPlanAt = now; planRoute(index);
  }
  async function moveTo(goalIndex) {
    const st = activeConfig(), p = projectOf(st); if (!p || ui.moving || st.world.battle) return false;
    const w = getWorld(p), cur = p.player.y * w.width + p.player.x;
    if (goalIndex === cur) { ui.selected = cur; render(); return false; }
    if (!w.explored[goalIndex]) { say('那里还在探索迷雾之中。', 'info'); return false; }
    const res = findTravelPath(w, cur, goalIndex);
    if (!res) { say('没有可走的路线：山脉阻挡了去路（山间隘口除外）。', 'error'); return false; }
    const routeCost = res.path.length - 1;
    if (routeCost > p.mp) {
      ui.selected = goalIndex; render();
      say(`行动不足：本段需要 ${routeCost} 点行动，当前只有 ${p.mp}。不能强制跨日行军，请先点右侧「结束本日」，等行动恢复后再出发。`, 'info');
      return false;
    }
    if (p.player && p.player.townId) delete p.player.townId;
    ui.route = null; ui.lastPlanIndex = -1; ui.moving = true; ui.selected = goalIndex; animating = true;
    try {
      for (const idx of res.path.slice(1)) {
        const t = w.tiles[idx];
        p.mp = Math.max(0, Math.round((p.mp - 1) * 100) / 100); p.player = { x: t.c, y: t.r }; p.stats.moves = (p.stats.moves || 0) + 1; ui.selected = idx;
        updateVision(p, w); HT().save(); render(); await sleep(95);
      }
    } finally { ui.moving = false; animating = false; }
    const t = w.tiles[goalIndex], s = t.site;
    if (s) { const f = ensureFlag(p, s); if (!f.done && HOSTILE[s.kind]) { await sleep(120); startBattle(p, w, s); return true; } if (!f.done) say(`抵达【${s.name}】：点击右侧「${interactLabel(s)}」或按 E 交互。`, 'success'); }
    log(p, `行至 (${t.c}, ${t.r}) · ${C.TERRAIN[t.terrain].name}。`); save(st, p); render(); return true;
  }
  async function quickMove(dx, dy) {
    const st = activeConfig(), p = projectOf(st); if (!p) return; const w = getWorld(p), x = p.player.x + dx, y = p.player.y + dy; if (x < 0 || y < 0 || x >= w.width || y >= w.height) return;
    const t = w.tiles[y * w.width + x]; if ((t.terrain === 'M' && !t.pass) || (t.site && t.site.blocked)) { say('这一格不可通行：' + C.TERRAIN[t.terrain].name, 'info'); return; }
    if (!w.explored[t.i]) { say('迷雾中，先靠近探索。', 'info'); return; }
    await moveTo(t.i);
  }
  const TIDE_DIFFICULTIES = ['easy', 'normal', 'hard', 'expert'];
  function tideEnemyCounts(rank) { return rank === 'boss' ? [9, 6, 4, 2, 1, 1, 0] : rank === 'elite' ? [7, 4, 2, 1, 0, 0, 0] : [5, 2, 1, 0, 0, 0, 0]; }
  function tideBattleDone(p, world, site, res) {
    const st = activeConfig(); if (!st.world.battle) return;
    p.counts = (res.playerCounts || p.counts).map(n => Math.max(0, Math.floor(Number(n) || 0)));
    p.stats.battles = (p.stats.battles || 0) + 1;
    const gained = [];
    if (res.result === 'win') {
      p.stats.kills = (p.stats.kills || 0) + (Number(res.killedEnemy) || 0);
      const f = ensureFlag(p, site); f.done = true; f.visited = true; f.owned = f.owned || false; site.done = true;
      const reward = site.reward || (site.kind === 'camp' ? { gold: 120 } : site.kind === 'lair' ? { gold: 260, gem: 1 } : { gold: 300, gem: 2 });
      for (const x of addResources(p, reward)) gained.push(x);
      p.items.push(site.name + ' · 战利品');
      if (site.kind === 'world_boss') { p.worldBossDefeated = true; p.items.push('世界首领战利品'); }
      log(p, `【${site.name}】战术胜利（${res.rounds || 0} 回合）：${gained.join(' · ') || '击溃守军'}。`);
      ui.noticeTitle = '⚔ 战术胜利 · ' + site.name; ui.notice = `经过 ${res.rounds || 0} 回合鏖战，守军溃退。战利品：${gained.join(' · ') || '荣耀'}。幸存军团已返回大世界。`; ui.modal = 'notice';
      say('战术胜利！' + gained.join(' · '), 'success');
    } else if (res.result === 'lose') {
      p.stats.defeats = (p.stats.defeats || 0) + 1;
      p.resources.gold = Math.max(0, Math.floor((p.resources.gold || 0) * .85));
      p.player = { x: world.spawn.c, y: world.spawn.r }; advanceWorldDay(p, world); p.mp = maxAp(p);
      if (p.counts.reduce((a, b) => a + b, 0) < 1) p.counts[0] = 1;
      log(p, `【${site.name}】战术失利：残部退回初始营地，损失部分金币并休整一日。`);
      ui.noticeTitle = '✧ 战术失利 · ' + site.name; ui.notice = '守军击退了你。残部退回初始营地，部分金币遗失，并度过了一日。'; ui.modal = 'notice';
      say('战术失利，残部退回营地。', 'error');
    } else { log(p, `从【${site.name}】撤离，保留现有军团。`); say('已撤离战场。', 'info'); }
    p.updatedAt = Date.now(); clearBattle(st); HT().save(); render();
  }
  function startBattle(p, world, site) {
    const st = activeConfig(); if (st.world.battle || st.run) return;
    const tile = world.tiles[site.i]; tile.site = site;
    if (window.TideBattle && window.TideBattleCore) {
      const theme = ({ flat: 'reef', D: 'storm', H: 'wrecks', M: 'ruins', R: 'ruins', B: 'storm', A: 'wrecks', W: 'reef', S: 'reef', G: 'reef', F: 'reef' })[tile.terrain === 'D' ? 'D' : tile.terrain === 'H' ? 'H' : tile.terrain === 'R' ? 'R' : tile.terrain === 'B' ? 'B' : tile.terrain === 'A' ? 'A' : 'reef'] || 'reef';
      st.world.battle = { projectId: p.id, siteId: site.id, siteIndex: site.i }; st.screen = 'battle';
      p.aiDifficulty = TIDE_DIFFICULTIES.includes(p.aiDifficulty) ? p.aiDifficulty : 'normal';
      let heroBonus = {}, playerSpells = ['bolt'];
      try { if (window.TideInventoryCore) heroBonus = window.TideInventoryCore.computeStats(p, p.heroId).bonus || {}; } catch (e) {}
      try {
        const ct = p.courts && p.courts[p.faction || 'tide'];
        if (ct && Array.isArray(ct.spells) && ct.spells.length) {
          const order = window.TideBattleCore.SPELL_ORDER || ['bolt', 'ward', 'heal', 'slow', 'haste'];
          playerSpells = ct.spells.map(id => { const m = /-(\d+)$/.exec(String(id)); return m ? order[Math.max(0, Math.min(order.length - 1, Number(m[1]) - 1))] : null; }).filter(Boolean);
          if (!playerSpells.length) playerSpells = ['bolt'];
        }
      } catch (e) {}
      try {
        window.TideBattle.open({ heroId: p.heroId, faction: p.faction, enemyFaction: site.civ || 'tide', enemyName: site.name, enemyRank: site.rank || 'normal', playerCounts: p.counts.slice(), enemyCounts: tideEnemyCounts(site.rank), seed: (C.hashSeed(String(p.id) + '|' + site.id + '|' + p.day)) >>> 0, terrainTheme: theme, difficulty: p.aiDifficulty, heroBonus, playerSpells, onFinish: res => { try { tideBattleDone(p, world, site, res || {}); } catch (e) { clearBattle(st); HT().save(); render(); say('战斗结算异常：' + (e.message || e), 'error'); } } });
      } catch (e) { st.world.battle = null; st.screen = 'map'; say('战术战斗无法开始：' + (e.message || e), 'error'); }
      return;
    }
    // Fallback to the legacy hongtu battle if a new tactical module failed to load.
    const run = { heroId: p.heroId, faction: p.faction, chapter: 0, day: p.day, mp: p.mp, heroBonus: { ...p.heroBonus }, counts: p.counts.slice(), res: { ...p.resources }, artifacts: (p.artifacts || []).slice(), log: (p.log || []).slice(-70), stats: { battles: 0, kills: 0, ...(p.stats || {}) }, selected: `${p.player.x},${p.player.y}`, battle: null, map: { w: world.width, h: world.height, owVersion: 5, hero: { c: p.player.x, r: p.player.y }, tiles: [tile] } };
    st.world.battle = { projectId: p.id, siteId: site.id, siteIndex: site.i }; st.run = run; st.screen = 'battle';
    try { HT().startBattle(st, tile, { c: p.player.x, r: p.player.y }, 0); } catch (e) { st.world.battle = null; st.run = null; st.screen = 'map'; say('遭遇战无法开始：' + (e.message || e), 'error'); }
  }
  function clearBattle(st) { st.world.battle = null; st.run = null; st.screen = 'map'; }
  function afterWin(st, p, world) {
    const ctx = st.world.battle, site = ctx ? world.sites.find(s => s.id === ctx.siteId) : null; if (!ctx) return;
    const run = st.run, f = site ? ensureFlag(p, site) : null;
    if (run) { p.counts = run.counts.slice(); p.resources = run.res; p.heroBonus = { ...run.heroBonus }; p.artifacts = (run.artifacts || []).slice(); p.stats = Object.assign({ battles: 0, kills: 0, moves: 0, defeats: 0 }, run.stats); p.log = (run.log || []).slice(-75); }
    if (site) { f.done = true; f.visited = true; f.owned = f.owned || false; site.done = true; if (site.kind === 'world_boss') { p.worldBossDefeated = true; log(p, `世界首领【${site.name}】已被击败，这片大地的终局威胁解除。`); p.items.push('世界首领战利品'); } }
    p.updatedAt = Date.now(); clearBattle(st); HT().save();
    if (site) say(`凯旋：${site.name} 已被肃清，战利品已入背包。`, 'success'); render();
  }
  function afterLoss(st, p, world) {
    const ctx = st.world.battle, site = ctx ? world.sites.find(s => s.id === ctx.siteId) : null;
    p.stats.defeats = (p.stats.defeats || 0) + 1; p.counts = p.counts.map(n => Math.max(0, Math.floor((Number(n) || 0) * .7))); p.resources.gold = Math.max(0, Math.floor((p.resources.gold || 0) * .85));
    p.player = { x: world.spawn.c, y: world.spawn.r }; p.day += 1; p.mp = maxAp(p);
    log(p, `远征败退：${site ? site.name : '遭遇战'}的守军击退了你。残部退回初始营地，损失约三成兵力与部分金币。`); p.updatedAt = Date.now();
    clearBattle(st); updateVision(p, world); HT().save(); say('战斗失败：残部退回初始营地，已休整一日。', 'error'); render();
  }
  function afterRetreat(st, p) {
    const run = st.run; if (run) { p.counts = run.counts.slice(); p.resources = run.res; p.stats = Object.assign({}, p.stats, run.stats); p.log = (run.log || []).slice(-75); p.mp = run.mp; }
    clearBattle(st); p.updatedAt = Date.now(); HT().save(); render();
  }
  function closeModal() { ui.modal = null; render(); }
  function captureDraft() { const a = document.getElementById('htw-new-name'), b = document.getElementById('htw-new-seed'), c = document.getElementById('htw-new-hero'); if (!a && !b && !c) return; ui.draft = { ...(ui.draft || { size: 128 }), name: a ? a.value : ui.draft && ui.draft.name || '', seed: b ? b.value : ui.draft && ui.draft.seed || '', heroId: c ? c.value : ui.draft && ui.draft.heroId || 'zhudi' }; }
  function interactSite(p, world, site) {
    if (!site) return; const f = ensureFlag(p, site), st = activeConfig();
    if (f.done && site.kind !== 'mine' && site.kind !== 'city') { say('这个地点已经处理过了。', 'info'); return; }
    if (HOSTILE[site.kind]) { if (f.done) { say('这里的守军已经被击败。', 'info'); return; } startBattle(p, world, site); return; }
    if (site.kind === 'city') {
      f.visited = true;
      if (!f.owned) { f.owned = true; f.done = true; p.respawn = site.i; const gift = addResources(p, { gold: 160, gem: 1 }); log(p, `【${site.name}】占领了城池，设为主城并打开主城营造界面。获得 ${gift.join(' · ')}。`); say('你占领了城池，主城营造与征募已开放。', 'success'); }
      p.capitalSite = site.id; p.updatedAt = Date.now(); HT().save(); tideCourtOpen(p, world, site); return;
    }
    let gained = [], note = '';
    switch (site.kind) {
      case 'chest': gained = addResources(p, site.reward || { gold: 100 }); f.done = true; f.visited = true; p.items.push(site.name + '的记忆'); note = '宝箱打开，获得了 ' + gained.join(' · '); break;
      case 'harvest': gained = addResources(p, site.reward || { wood: 2 }); f.done = true; f.visited = true; note = '采集完成：' + gained.join(' · '); break;
      case 'mine': if (!f.owned) { f.owned = true; f.done = true; note = `已占领矿场。每日可产出 ${site.income} 单位【${(C.RESOURCES.find(r => r[0] === site.res) || [site.res, site.res])[1]}】。`; } else note = '矿场正在为你持续生产资源。'; break;
      case 'village': if (f.lastRest !== p.day) { f.lastRest = p.day; p.mp = maxAp(p); gained = addResources(p, { gold: 40, wood: 2 }); } f.visited = true; note = '村民送来地图情报与补给，行动条已回满，并获得 ' + (gained.join(' · ') || '休整'); break;
      case 'city': if (!f.owned) { f.owned = true; f.done = true; p.respawn = site.i; gained = addResources(p, { gold: 160, gem: 1 }); note = '你占领了城池，设此城为复活点，获得补给 ' + gained.join(' · '); } else { p.respawn = site.i; p.mp = maxAp(p); note = '你在城池中休整，行动条已回满。'; } break;
      case 'merchant': if (f.lastDay !== p.day) { f.lastDay = p.day; if (p.resources.gold >= 50) { p.resources.gold -= 50; gained = addResources(p, { wood: 5, stone: 4, gem: 1 }); note = '花费 50 金币，购得 ' + gained.join(' · '); } else note = '金币不足 50，商人没有成交。'; } else note = '商人今日已经做过一次交易了。'; break;
      case 'barracks': if (f.lastDay !== p.day) { f.lastDay = p.day; if (p.resources.gold >= 120) { p.resources.gold -= 120; p.counts[0] = (p.counts[0] || 0) + 1; gained = ['基础兵 +1']; note = '花费 120 金币，征募了一名基础兵。'; } else note = '金币不足 120，无法征募。'; } else note = '兵营今日已经征募过了。'; break;
      case 'altar': if (!f.done) { f.done = true; const key = site.effect || ['atk', 'def', 'mp'][p.day % 3]; p.heroBonus[key] = (p.heroBonus[key] || 0) + 1; if (key === 'mp') p.mp = maxAp(p); const label = { atk: '攻击 +1', def: '防御 +1', mp: '行动条上限 +1' }[key]; gained = [label]; note = '祭坛回应了你：永久' + label + '。'; } break;
      case 'temple': if (!f.done) { f.done = true; gained = addResources(p, { gold: 220, gem: 1, alch: 1 }); p.items.push('神庙的祝福'); note = '神庙的试炼通过，获得 ' + gained.join(' · '); } break;
      case 'ancient_ruin': if (!f.done) { f.done = true; gained = addResources(p, { gold: 260, gem: 1, alch: 1 }); p.items.push('远古铭文'); note = '遗迹的石门打开，获得 ' + gained.join(' · '); } break;
      case 'ancient_site': if (!f.done) { f.done = true; gained = addResources(p, { gem: 2, alch: 2, gold: 320 }); p.items.push('远古星轨拓片'); note = '远古遗址解开了星轨秘密，获得 ' + gained.join(' · '); } break;
      case 'hidden_realm': if (!f.done) { f.done = true; gained = addResources(p, { gold: 500, gem: 2, alch: 2 }); p.items.push('秘境宝藏'); note = '隐藏秘境中藏着丰厚的宝藏：' + gained.join(' · '); } break;
      case 'ruin_small': if (!f.done) { f.done = true; gained = addResources(p, site.reward || { gold: 60 }); note = '废墟中翻找出了：' + (gained.join(' · ') || '一些旧物'); } break;
      case 'portal': { const pair = site.pair ? world.sites.find(s => s.id === site.pair) : null; if (pair) { p.player = { x: pair.c, y: pair.r }; ui.selected = pair.i; f.visited = true; ensureFlag(p, pair).visited = true; updateVision(p, world); note = `你穿过传送门，来到【${pair.name}】。`; } else note = '传送门黯淡无光。'; break; }
      default: note = '你端详着这里，暂时没有更多发现。';
    }
    f.visited = true; log(p, `【${site.name}】${note}`); p.updatedAt = Date.now(); HT().save(); ui.modal = 'notice'; ui.noticeTitle = site.name; ui.notice = note;
    if (gained.length) say(note, 'success'); render();
  }
  function interactHere() { const st = activeConfig(), p = projectOf(st); if (!p) return; const w = getWorld(p), t = w.tiles[p.player.y * w.width + p.player.x]; if (t.site) interactSite(p, w, t.site); else say('当前格没有可交互的地点。', 'info'); }

  // ---- 主城：沿用之前 hongtu 的城镇界面、TOWN_BUILDINGS 与 htBuildTown / htRecruit 规则 ----
  // The old town screen is rendered from st.run. We expose the current world project through a
  // temporary legacy-compatible run whose arrays/objects are kept in sync after every build.
  function townOpen(p, world, city) {
    const st = activeConfig();
    if (st.world.battle || !city) return;
    if (!p.town) p.town = { levels: {}, builtDay: 0 };
    const run = {
      heroId: p.heroId, faction: p.faction, chapter: 0, day: p.day, mp: p.mp,
      heroBonus: p.heroBonus, counts: p.counts, res: p.resources, artifacts: p.artifacts,
      log: p.log, stats: p.stats, town: p.town, _townName: city.name,
      selected: `${p.player.x},${p.player.y}`, battle: null,
      map: { w: world.width, h: world.height, owVersion: 5, hero: { c: p.player.x, r: p.player.y }, tiles: [world.tiles[city.i]] }
    };
    const town = HT().townInit(run);
    p.town = town; run.town = town;
    st.world.town = { projectId: p.id, siteId: city.id };
    st.run = run; st.screen = 'town'; ui.modal = null; HT().save(); render();
  }
  function townSync(st, p) {
    const run = st.run; if (!run || !p) return;
    p.counts = run.counts; p.resources = run.res; p.heroBonus = run.heroBonus; p.day = run.day; p.mp = run.mp;
    p.artifacts = run.artifacts; p.log = run.log; p.stats = run.stats; p.town = run.town; p.updatedAt = Date.now();
  }
  function townClose(st) {
    const p = projectOf(st);
    if (st.run) townSync(st, p);
    st.world.town = null; st.run = null; st.screen = 'map'; ui.modal = null;
    if (p) { updateVision(p, getWorld(p)); save(st, p); }
    render();
  }

  function tideOverlayOpen() { return !!(document.getElementById('tide-battle-root') || document.getElementById('tci-overlay') || document.getElementById('tidec-root')); }
  function tideCourtOpen(p, world, city) {
    if (!window.TideCourts || !window.TideCourtsCore) { if (city) townOpen(p, world, city); return; }
    const atCity = !!city && p.player.x === city.c && p.player.y === city.r;
    if (atCity) p.player.townId = p.faction || 'tide'; else delete p.player.townId;
    delete p.inTownId;
    try { window.TideCourtsCore.ensureState(p); } catch (e) {}
    try {
      if (p.town && !p.legacyTownMerged && window.TideCourtsCore.TOWNS) {
        const tid = p.faction || 'tide', td = window.TideCourtsCore.TOWNS[tid], cs = p.courts && p.courts[tid];
        if (td && cs && cs.levels) {
          const old = p.town.levels || {}, keep = Math.max(1, Number(old.keep) || 1), barracks = Number(old.barracks) || 0;
          const hall = td.buildings.find(b => b.type === 'hall'); if (hall) cs.levels[hall.id] = Math.max(cs.levels[hall.id] || 0, Math.min(keep, hall.maxLevel || 3));
          if (barracks > 0) for (const b of td.buildings) if (b.unitIndex != null) cs.levels[b.id] = Math.max(cs.levels[b.id] || 0, Math.min(barracks, b.maxLevel || 1));
          p.legacyTownMerged = true; window.TideCourtsCore.ensureState(p);
        }
      }
    } catch (e) {}
    try {
      window.TideCourts.open({ project: p, townId: p.faction || 'tide', allowStation: false,
        onChange: () => { p.updatedAt = Date.now(); HT().save(); },
        onClose: () => { if (p.player) delete p.player.townId; delete p.inTownId; p.updatedAt = Date.now(); HT().save(); render(); } });
    } catch (e) { say('五城界面无法打开：' + (e.message || e), 'error'); }
  }

  function action(el) {
    const st = activeConfig(), act = el.dataset.ht || '';
    if (act === 'enter') { S.view = 'ht'; S.nav = 'ht'; S.modal = null; if (!st.world) st.world = { version: 1, activeId: null, projects: [], battle: null }; st.world.page = 'hub'; ui.draft = { size: 128, name: '', seed: '', heroId: st.heroId || 'zhudi' }; ui.modal = null; ui.selected = null; HT().save(); render(); window.scrollTo(0, 0); return true; }
    if (act === 'w-skip-intro') { finishIntro(); return true; }
    if (st.world.battle && st.run && st.run.battle) {
      if (act === 'home' || act === 'w-exit') { ui.modal = 'exit'; render(); return true; }
      if (act === 'w-close-modal') { ui.modal = null; render(); return true; }
      if (act === 'w-confirm-exit') { HT().save(); ui.modal = null; S.view = 'home'; S.nav = 'home'; S.homeStage = 'map'; S.modal = null; render(); window.scrollTo(0, 0); return true; }
      if (act === 'battle-claim') { const result = st.run.battle.result, p = projectOf(st), w = p ? getWorld(p) : null; if (result === 'lost') { afterLoss(st, p, w); return true; } if (result === 'won') { LEGACY_ACTION(el); afterWin(st, p, w); return true; } return true; }
      if (act === 'battle-retreat') { LEGACY_ACTION(el); const p = projectOf(st); afterRetreat(st, p); return true; }
      return false;
    }
    if (st.world.town && st.run && st.screen === 'town') {
      if (act === 'home' || act === 'w-exit') { ui.modal = 'exit'; render(); return true; }
      if (act === 'w-close-modal') { ui.modal = null; render(); return true; }
      if (act === 'w-confirm-exit') { townSync(st, projectOf(st)); st.world.town = null; st.run = null; st.screen = 'map'; HT().save(); ui.modal = null; S.view = 'home'; S.nav = 'home'; S.homeStage = 'map'; S.modal = null; render(); window.scrollTo(0, 0); return true; }
      if (act === 'town-back' || act === 'to-select') { townClose(st); return true; }
      if (act === 'build' || act === 'recruit') { LEGACY_ACTION(el); townSync(st, projectOf(st)); HT().save(); return true; }
      return false;
    }
    if (act === 'home' || act === 'w-exit') { ui.modal = 'exit'; render(); return true; }
    if (act === 'w-close-modal') { closeModal(); return true; }
    if (act === 'w-confirm-exit') { HT().save(); ui.modal = null; S.view = 'home'; S.nav = 'home'; S.homeStage = 'map'; S.modal = null; render(); window.scrollTo(0, 0); return true; }
    if (act === 'w-open-save') { const p = projectOf(st); ui.saveName = p ? p.name : ''; ui.modal = 'save'; render(); return true; }
    if (act === 'w-save-confirm') { const p = projectOf(st), inp = document.getElementById('htw-save-name'), name = (inp && inp.value || '').trim(); if (!name) { say('请先给这张地图起个名字。', 'error'); return true; } p.name = name; p.updatedAt = Date.now(); HT().save(); ui.modal = null; say('地图已保存为「' + name + '」。', 'success'); render(); return true; }
    if (act === 'w-projects') { ui.modal = 'projects'; render(); return true; }
    if (act === 'w-project-load') { const p = st.world.projects.find(x => x.id === el.dataset.id); if (p) { enterIntro(p); say('正在加载「' + p.name + '」的世界存档。', 'success'); } return true; }
    if (act === 'w-project-delete') { const p = st.world.projects.find(x => x.id === el.dataset.id); if (!p) return true; if (!window.confirm('确定删除世界「' + p.name + '」？此操作不可恢复。')) return true; st.world.projects = st.world.projects.filter(x => x.id !== p.id); worldCache.delete(p.id); if (st.world.activeId === p.id) { st.world.activeId = st.world.projects[0] ? st.world.projects[0].id : null; } if (!st.world.projects.length) st.world.page = 'hub'; ui.modal = null; HT().save(); render(); return true; }
    if (act === 'w-new-open') { ui.draft = { size: 128, name: '', seed: '', heroId: st.heroId || 'zhudi' }; ui.modal = 'new'; render(); return true; }
    if (act === 'w-new-size') { captureDraft(); ui.draft.size = Number(el.dataset.size) || 128; render(); return true; }
    if (act === 'w-create') { captureDraft(); const d = ui.draft; const p = createProject(st, { name: d.name, seed: d.seed, size: d.size, heroId: d.heroId }); save(st, p); ui.modal = null; ui.selected = null; ui.zoom = 1; ui.intro = null; enterIntro(p); say('新的世界已生成：' + p.name + ' (' + p.size + '×' + p.size + ')', 'success'); return true; }
    if (act === 'w-bag') { const p = projectOf(st); if (window.TideInventory && p) { window.TideInventory.open({ project: p, heroId: p.heroId, onChange: () => { p.updatedAt = Date.now(); HT().save(); }, onClose: () => { p.updatedAt = Date.now(); HT().save(); render(); } }); return true; } ui.modal = 'bag'; render(); return true; }
    if (act === 'w-town') { const p = projectOf(st); if (!p) return true; const w = getWorld(p), city = w.sites.find(s => s.kind === 'city') || w.sites.find(s => s.id === p.capitalSite); if (city) tideCourtOpen(p, w, city); return true; }
    if (act === 'w-ai-cycle') { const p = projectOf(st); if (p) { const arr = TIDE_DIFFICULTIES, cur = arr.indexOf(p.aiDifficulty || 'normal'), nxt = arr[(cur + 1) % arr.length]; p.aiDifficulty = nxt; save(st, p); say('战术 AI 难度：' + ((window.TideBattleCore && window.TideBattleCore.DIFFICULTIES[nxt] && window.TideBattleCore.DIFFICULTIES[nxt].label) || nxt), 'info'); render(); } return true; }
    if (act === 'w-zoom-in' || act === 'w-zoom-out') { const p = projectOf(st); if (p) { ui.zoom = Math.min(4, Math.max(.5, ui.zoom * (act === 'w-zoom-in' ? 2 : .5))); render(); } return true; }
    if (act === 'w-center') { const p = projectOf(st); if (p) { ui.selected = p.player.y * getWorld(p).width + p.player.x; scheduleDraw(); } return true; }
    if (act === 'w-end-day') { const p = projectOf(st); if (!p) return true; const w = getWorld(p); advanceWorldDay(p, w); save(st, p); say(`新的一天：行动条恢复为 ${maxAp(p)}。`, 'success'); render(); return true; }
    if (act === 'w-interact') { interactHere(); return true; }
    if (act === 'w-site') { const p = projectOf(st); if (!p) return true; const w = getWorld(p), i = Number(el.dataset.i), t = w.tiles[i]; if (!t) return true; ui.selected = i; if (!w.explored[i]) { say('那里还在探索迷雾之中。', 'info'); render(); return true; } tileClick(i); return true; }
    return false;
  }
  function view() {
    const st = activeConfig();
    if (st.world.battle && st.run && st.run.battle) return LEGACY_VIEW() + (ui.modal === 'exit' ? modalsHtml(st, projectOf(st) || {}) : '');
    if (st.world.town && st.run && st.screen === 'town') return LEGACY_VIEW() + (ui.modal === 'exit' ? modalsHtml(st, projectOf(st) || {}) : '');
    if (st.world.page === 'hub') return hubView(st);
    if (st.world.page === 'intro') { const p = projectOf(st); if (p) { setTimeout(() => introStart(p), 0); return introView(st); } }
    if (!st.world || !st.world.projects || !st.world.projects.length) return hubView(st);
    const p = projectOf(st) || (st.world.activeId = st.world.projects[0].id, st.world.projects[0]);
    const out = worldView(st, p); setTimeout(() => { if (S.view === 'ht' && document.getElementById('htw-canvas')) scheduleDraw(); }, 0); return out;
  }

  document.addEventListener('click', e => { const cv = e.target && e.target.closest && e.target.closest('#htw-canvas'); if (!cv || S.view !== 'ht' || activeConfig().world.battle) return; const st = activeConfig(); if (st.world.page === 'hub' || st.world.page === 'intro' || st.world.town) return; const i = tileIndexAtCanvasEvent(e); if (i >= 0) tileClick(i); });
  document.addEventListener('mousemove', e => { const cv = e.target && e.target.closest && e.target.closest('#htw-canvas'), box = document.getElementById('htw-hover'); if (!box) return; if (!cv || S.view !== 'ht') { box.textContent = ''; return; } const st = activeConfig(), p = projectOf(st); if (!p) return; const w = getWorld(p), i = tileIndexAtCanvasEvent(e); if (i < 0) { box.textContent = ''; return; } const t = w.tiles[i], blocked = t.terrain === 'M' && !t.pass; box.textContent = w.explored[i] ? `${C.TERRAIN[t.terrain].name} (${t.c},${t.r})${t.site ? ' · ' + t.site.name : ''} · ${blocked ? '山脉不可通行' : '每格 1 行动'}` : '未探索'; });
  document.addEventListener('keydown', e => {
    if (S.view !== 'ht') return; if (tideOverlayOpen()) return; const tag = (e.target && e.target.tagName) || ''; if (/INPUT|TEXTAREA|SELECT/.test(tag)) return; const st = activeConfig(); if (st.world.battle) return; if (ui.modal) { if (e.key === 'Escape') { ui.modal = null; render(); } return; } if (st.world.town && st.run && st.screen === 'town') return; if (st.world.page === 'hub' || st.world.page === 'intro') return;
    const k = e.key.toLowerCase(), dirs = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
    if (dirs[k]) { e.preventDefault(); quickMove(dirs[k][0], dirs[k][1]); return; }
    if (k === 'e') { e.preventDefault(); interactHere(); return; }
    if (k === '+' || k === '=') { if (projectOf(st)) { ui.zoom = Math.min(4, ui.zoom * 2); render(); } e.preventDefault(); }
    if (k === '-') { if (projectOf(st)) { ui.zoom = Math.max(.5, ui.zoom / 2); render(); } e.preventDefault(); }
  });
  document.addEventListener('wheel', e => { if (S.view !== 'ht') return; if (tideOverlayOpen()) return; const st = activeConfig(); if ((st.world.town && st.run && st.screen === 'town') || st.world.page === 'hub' || st.world.page === 'intro' || st.world.battle) return; e.preventDefault(); if (e.ctrlKey) { if (projectOf(st)) { ui.zoom = Math.min(4, Math.max(.5, ui.zoom * (e.deltaY < 0 ? 2 : .5))); render(); } } }, { passive: false });
  window.addEventListener('resize', () => { if (S.view === 'ht') scheduleDraw(); });
  setInterval(() => { if (S.view === 'ht' && !activeConfig().world.battle && document.getElementById('htw-canvas')) scheduleDraw(); }, 700);
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.view === 'ht') { try { HT().save(); } catch (e) {} } });

  window.HTWorldApp = { view, action, debug: { getState: activeConfig, getWorld, ui, moveTo, planRoute, tileClick, interactHere } };
})();
