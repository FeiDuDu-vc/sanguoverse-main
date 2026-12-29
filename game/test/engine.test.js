'use strict';
/* 跨时空三国杀 · 引擎回归测试
 * 运行：node test/engine.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { Game } = require('../lib/engine');
const { decideAI } = require('../lib/ai');
const { CATALOG, HEROES, HERO_BY_ID, CARD_BY_ID, CARDS, buildDeck } = require('../lib/catalog');
const { FOLLOWERS, FOLLOWER_TIERS, CARD_QUALITIES } = require('../lib/collectibles');
const { computeMatchRating, buildHistoryEntry, addMatchToBucket } = require('../lib/history');
const { normalizeCollection, drawItems, setLoadout, ShopError } = require('../lib/shop');
const { validateDeckCards, normalizeDecks, saveDeck, resolveDeckForGame, STARTER_DECKS, deckPoolForCiv, WEAPON_CAP, RESOURCE_CAP, isWeaponCard, isResourceCard, deckMaxCopies } = require('../lib/decks');
const { computeMatchStars, unlockAchievements, equipCosmetic, progressOf, ACHIEVEMENTS, COSMETICS } = require('../lib/progression');
const crypto = require('crypto');

const sleep = (ms = 0) => new Promise(r => setTimeout(r, ms));
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n' + (e.stack || e)); process.exitCode = 1; throw e; }
}

function makePlayers(picks, mode, difficulty) {
  return picks.map((h, s) => ({
    id: 'p' + s, name: h.name + '#' + s, isAI: true, civ: h.civ, heroId: h.id, seat: s,
    team: mode === '2v2' ? (s < 2 ? 'A' : 'B') : (s === 0 ? 'A' : 'B'), difficulty
  }));
}

async function simulateAIGame(mode, difficulty, picks) {
  const players = makePlayers(picks, mode, difficulty);
  const g = new Game({ mode, difficulty, players });
  await g.start();
  assert(g.ended, 'AI 对局应当正常结束');
  return g;
}

async function simulateHumanPendingGame(mode, difficulty, picks) {
  const players = picks.map((h, s) => ({
    id: 'p' + s, name: h.name + '#' + s, isAI: false, civ: h.civ, heroId: h.id, seat: s,
    team: mode === '2v2' ? (s < 2 ? 'A' : 'B') : (s === 0 ? 'A' : 'B'), difficulty
  }));
  const g = new Game({ mode, difficulty, players });
  const done = g.start();
  let guard = 0, actions = 0;
  while (!g.ended && guard++ < 50000) {
    await sleep(0);
    if (g.pending) {
      const pl = g.getPlayer(g.pending.playerId);
      const decision = decideAI(g, pl, g._pendingPayload(g.pending));
      g.act(g.pending.playerId, decision);
      actions++;
    }
  }
  assert(g.ended, '待响应模式对局应当结束');
  await done;
  return { g, actions };
}

async function simulateTutorial(civ) {
  const humanHero = civ === 'cn' ? HERO_BY_ID.machao : HERO_BY_ID.ramesses;
  const aiHero = civ === 'cn' ? HERO_BY_ID.ramesses : HERO_BY_ID.machao;
  const g = new Game({
    mode: 'tutorial', tutorialCiv: civ, difficulty: 'easy',
    players: [
      { id: 'h', name: '玩家', isAI: false, civ: humanHero.civ, heroId: humanHero.id, seat: 0, team: 'A', difficulty: 'normal' },
      { id: 'a', name: '试炼对手', isAI: true, civ: aiHero.civ, heroId: aiHero.id, seat: 1, team: 'B', difficulty: 'easy' }
    ]
  });
  const done = g.start();
  let guard = 0;
  while (!g.ended && guard++ < 20000) {
    await sleep(1);
    if (g.pending && g.pending.playerId === 'h') {
      const human = g.getPlayer('h');
      const decision = decideAI(g, human, g._pendingPayload(g.pending));
      g.act('h', decision);
    }
  }
  await done;
  return g;
}

const TEST_ROLES = ['lord', 'loyalist', 'rebel', 'rebel', 'renegade'];
const TEST_ROLE_TEAMS = { lord: 'A', loyalist: 'A', rebel: 'B', renegade: 'C' };
function makeLordGame(roles = TEST_ROLES) {
  const picks = [HERO_BY_ID.zhudi, HERO_BY_ID.machao, HERO_BY_ID.wolong, HERO_BY_ID.anubis, HERO_BY_ID.ramesses];
  const g = new Game({ mode: 'lord', difficulty: 'normal', players: makePlayers(picks, 'lord', 'normal') });
  g.players.forEach((p, i) => {
    p.role = roles[i];
    p.team = TEST_ROLE_TEAMS[roles[i]];
    p.roleRevealed = roles[i] === 'lord';
    if (roles[i] === 'lord') { p.maxHp += 1; p.hp = p.maxHp; }
  });
  const lord = g.players.find(p => p.role === 'lord');
  g.startingSeat = lord.seat;
  return g;
}

(async () => {
  console.log('【数据与素材】');
  await test('文明、武将、卡牌数量完整', () => {
    assert.strictEqual(Object.keys(CATALOG.civs).length, 6);
    assert.strictEqual(HEROES.length, 18);
    assert.deepStrictEqual(CATALOG.civOrder, ['cn', 'eg', 'ind', 'tide', 'chrono', 'ember']);
    assert.strictEqual(HEROES.filter(h => h.civ === 'cn').length, 3);
    assert.strictEqual(HEROES.filter(h => h.civ === 'eg').length, 3);
    assert.strictEqual(HEROES.filter(h => h.civ === 'ind').length, 3);
    assert.strictEqual(HEROES.filter(h => h.civ === 'tide').length, 3);
    assert.strictEqual(HEROES.filter(h => h.civ === 'chrono').length, 3);
    assert.strictEqual(HEROES.filter(h => h.civ === 'ember').length, 3);
    assert.strictEqual(HERO_BY_ID.machao.hp, 4, '马超体力应为 4');
    assert.strictEqual(CARDS.filter(c => c.kind !== 'unit').length, 139);
    assert.strictEqual(CARDS.filter(c => c.deckable).length, 45);
    const deckableByCiv = { cn: 6, eg: 7, ind: 6, tide: 6, chrono: 5, ember: 15 };
    for (const [civ, n] of Object.entries(deckableByCiv)) assert.strictEqual(CARDS.filter(c => c.civ === civ && c.deckable).length, n, '可选牌数量检查：' + civ);
    assert.strictEqual(CARDS.filter(c => c.civ === 'universal' && c.deckable).length, 0, '两种通用牌都已成为默认必带牌');
    assert(['cn', 'eg', 'ind', 'tide', 'chrono', 'ember'].every(civ => buildDeck(civ).length === 35), '六大文明完整卡组都应有 35 张牌');
    for (const civ of ['cn', 'eg', 'ind', 'tide', 'chrono', 'ember']) {
      assert.strictEqual(buildDeck(civ).filter(id => id === 'wanwubuqin').length, 2, '每个完整卡组都应有 2 张万物不侵');
      assert.strictEqual(buildDeck(civ).filter(id => id === 'chuniwuqi').length, 2, '每个完整卡组都应有 2 张别想要了');
      assert(buildDeck(civ).every(id => !CARDS.find(c => c.id === id).deckable), '可选牌不应进入默认牌组：' + civ);
    }
    assert.strictEqual(new Set(CARDS.map(c => c.id)).size, CARDS.length);
    assert.strictEqual(new Set(HEROES.map(h => h.id)).size, HEROES.length);
    assert.strictEqual(FOLLOWERS.length, 21);
    const tierCounts = FOLLOWER_TIERS.map(t => FOLLOWERS.filter(f => f.tier === t.tier).length);
    assert.deepStrictEqual(tierCounts, [6, 6, 4, 3, 2]);
    assert.deepStrictEqual(FOLLOWER_TIERS.map(t => t.rate), [0.35, 0.04, 0.008, 0.005, 0.001]);
    assert(Math.abs(FOLLOWER_TIERS.reduce((sum, t) => sum + t.rate, 0) - 0.404) < 1e-12, '史诗 / 传说调高后五档总概率应为 40.4%');
    assert.strictEqual(CARD_QUALITIES.length, 3);
    assert.strictEqual(CARD_QUALITIES.find(q => q.id === 'gold').rate, 0.01, '金卡出率应为 1%');
    assert.strictEqual(CARD_QUALITIES.find(q => q.id === 'bronze').name, '普卡', '最低档角色卡应显示为普卡');
    assert(Math.abs(CARD_QUALITIES.reduce((sum, q) => sum + q.rate, 0) - 0.6) < 1e-12, '角色卡三档总出率应为 60%');
  });
  await test('所有卡牌与武将素材存在', () => {
    const root = path.join(__dirname, '..', 'public');
    for (const c of CARDS) assert(fs.existsSync(path.join(root, 'assets', 'cards', c.id + '.png')), '缺少卡图 ' + c.id);
    for (const h of HEROES) {
      assert(fs.existsSync(path.join(root, 'assets', 'heroes', h.id + '.png')), '缺少武将图 ' + h.id);
      if (h.pickImg) assert(fs.existsSync(path.join(root, h.pickImg.replace(/^\/assets\//, 'assets/'))), '缺少选将卡图 ' + h.id);
      assert(fs.existsSync(path.join(root, 'assets', 'avatars', h.id + '.png')), '缺少头像 ' + h.id);
      assert(fs.existsSync(path.join(root, 'assets', 'ui', 'bg-hall.jpg')), '缺少背景图');
    }
    for (const f of FOLLOWERS) {
      const followerPath = path.join(root, f.img.replace(/^\/assets\//, 'assets/'));
      assert(fs.existsSync(followerPath), '缺少随从图 ' + f.id);
      const png = fs.readFileSync(followerPath);
      assert.strictEqual(png[25], 6, '随从图必须是带透明通道的 RGBA PNG：' + f.id);
    }
    assert(fs.existsSync(path.join(root, 'assets', 'tide', 'wraith.png')), '缺少汐潮虚影图标');
    assert(fs.existsSync(path.join(root, 'assets', 'chrono', 'timewraith.png')), '缺少时墟虚影图标');
    assert(fs.existsSync(path.join(root, 'assets', 'heroes', 'kelvren_pick.png')), '缺少刻旅人选将图');
    assert(fs.existsSync(path.join(root, 'assets', 'heroes', 'ainuoer_pick.png')), '缺少艾诺尔选将图');
    assert(fs.existsSync(path.join(root, 'assets', 'heroes', 'linuo_pick.png')), '缺少莉诺选将图');
    for (const file of ['LanaPixel.ttf', 'LanaPixel_OpenFontLicense.txt', 'LanaPixel.md']) {
      assert(fs.existsSync(path.join(root, 'assets', 'fonts', file)), '缺少像素字体文件 ' + file);
    }
    const siteCss = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert(siteCss.includes('@font-face') && siteCss.includes('LanaPixel.ttf'), '全站样式应引用 LanaPixel 像素字体');
    assert(siteCss.includes('--font-body:"LanaPixel"') && siteCss.includes('--font-title:"LanaPixel"'), '正文与标题字体变量应优先使用 LanaPixel');
    assert(siteCss.includes('1.28.6 像素风按钮与边框') && siteCss.includes('*,*::before,*::after{border-radius:0 !important}'), '应启用全站像素风按钮与方角边框');
    assert(siteCss.includes('button:not(.ht-ow-tile):not(.profile-link)') && siteCss.includes('--px-bevel-hi'), '应包含像素按钮的阶梯高光与硬阴影规则，透明地图覆盖层按钮除外');
  });

  console.log('【核心机制】');
  await test('护甲上限为 5 点', async () => {
    const g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    const p = g.players[0];
    g.gainArmor(p, 2);
    g.gainArmor(p, 5);
    assert.strictEqual(p.armor, 5);
  });
  await test('木乃伊每个承受 1 点伤害并退场', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses], '1v1', 'hard') });
    const src = g.players[0], tgt = g.players[1];
    g.summonMummies(tgt, 2, '测试');
    assert.strictEqual(tgt.minions.length, 2);
    await g.dealDamage(src, tgt, 3, { sourceType: 'attack' });
    assert.strictEqual(tgt.minions.length, 0, '两个木乃伊应各挡 1 点后退场');
    assert.strictEqual(tgt.hp, tgt.maxHp - 1, '剩余 1 点伤害进入体力');
  });
  await test('铁骑强化每回合第一张攻击牌，破阵槊仅本回合首张牌伤害 +1', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.zhudi], '1v1', 'normal') });
    const attacker = g.players[0], target = g.players[1];
    g.turnSeat = attacker.seat;
    attacker.hand = [];
    target.hand = [];
    target.maxHp = 12; target.hp = 12; // 拉高体力上限以便测试连续两次攻击而不进入濒死
    const card = g.makeCard('pozhensuo');
    attacker.equips = { weapon: null, armor: null, mount: null, treasure: null };
    target.equips = { weapon: null, armor: null, mount: null, treasure: null };
    await g.useCardInstance(attacker, card, target.id, {});
    // 1（牌面）+ 1（本回合使用的首张牌）+ 1（铁骑）= 3
    assert.strictEqual(target.hp, 12 - 3);
    const second = g.makeCard('pozhensuo');
    target.hp = 12;
    await g.useCardInstance(attacker, second, target.id, {});
    // 第二张不再是本回合首张牌，也不再有铁骑加成，只造成 1 点伤害
    assert.strictEqual(target.hp, 12 - 1);
  });
  await test('冥击消耗 1 点祭祀值令普通防御不能抵消', async () => {
    async function run(hasResource) {
      const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.anubis, HERO_BY_ID.zhudi], '1v1', 'hard') });
      const atk = g.players[0], def = g.players[1];
      g.turnSeat = atk.seat; atk.resource = hasResource ? 1 : 0;
      def.hand = [g.makeCard('fangfan')];
      def.equips = { weapon: null, armor: null, mount: null, treasure: null };
      const card = g.makeCard('mingji');
      await g.useCardInstance(atk, card, def.id, {});
      return { hp: def.hp, maxHp: def.maxHp, hand: def.hand.map(c => c.id), resource: atk.resource };
    }
    const r1 = await run(1);
    assert.strictEqual(r1.hp, r1.maxHp - 1, '有祭祀值时消耗 1 点，冥击造成 1 点伤害且普通防御不能抵消');
    assert.strictEqual(r1.resource, 0, '应消耗 1 点祭祀值');
    assert.deepStrictEqual(r1.hand, ['fangfan']);
    const r0 = await run(0);
    assert.strictEqual(r0.hp, r0.maxHp, '没有祭祀值时防反可以抵消');
    assert.deepStrictEqual(r0.hand, []);
  });
  await test('亡祭反噬消耗 1 点祭祀值造成 1 点伤害，不再清空全部祭祀值', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.anubis, HERO_BY_ID.zhudi], '1v1', 'normal') });
    const atk = g.players[0], def = g.players[1];
    atk.resource = 3; atk.equips = { weapon: null, armor: null, mount: null, treasure: null };
    def.hand = []; def.equips = { weapon: null, armor: null, mount: null, treasure: null };
    await g.useCardInstance(atk, g.makeCard('wangji'), def.id, {});
    assert.strictEqual(atk.resource, 2, '只消耗 1 点祭祀值');
    assert.strictEqual(def.hp, def.maxHp - 1, '目标受到 1 点伤害');
  });
  await test('弃牌堆统计全场弃牌并按弃牌先后排序', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.anubis, HERO_BY_ID.zhudi], '1v1', 'normal') });
    const atk = g.players[0], def = g.players[1];
    g.discardCard(atk, g.makeCard('fangfan'));
    g.discardCard(def, g.makeCard('mingji'));
    g.discardCard(atk, g.makeCard('taijibu'));
    const view = g.getView(atk.id);
    assert.strictEqual(view.discardPile.length, 3);
    assert.deepStrictEqual(view.discardPile.map(c => c.id), ['taijibu', 'mingji', 'fangfan']);
    assert.strictEqual(view.discardPile[1].ownerId, def.id);
  });
  await test('古埃及祭祀值上限为 3，溢出部分不会获得', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.thoth, HERO_BY_ID.zhudi], '1v1', 'normal') });
    const eg = g.players[0], cn = g.players[1];
    eg.resource = 2;
    const got = await g.gainResource(eg, 5, '测试');
    assert.strictEqual(eg.resource, 3, '祭祀值不能超过 3');
    assert.strictEqual(got, 1, '只实际获得 1 点');
    assert.strictEqual(eg.stats.resourcesGained, 1);
    const more = await g.gainResource(eg, 1, '测试');
    assert.strictEqual(more, 0, '满 3 点后无法继续获得');
    assert.strictEqual(eg.resource, 3);
    assert.strictEqual(g.getView(eg.id).players[0].resourceCap, 3);
    // 机括不受祭祀值上限影响
    cn.resource = 4;
    await g.gainResource(cn, 2, '测试');
    assert.strictEqual(cn.resource, 6, '古华夏机括没有 3 点上限');
  });
  await test('太极逆转在仅一人有护甲时令其获得 2 点护甲；多人时倒序交换', async () => {
    const g = new Game({ mode: '2v2', difficulty: 'normal', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.wolong, HERO_BY_ID.anubis, HERO_BY_ID.machao], '2v2', 'normal') });
    const u = g.players[0];
    g.players[1].armor = 2;
    await g.useCardInstance(u, g.makeCard('taijinizhuan'), null, {});
    assert.strictEqual(g.players[1].armor, 4, '仅一人有护甲时 +2');
    g.players[0].armor = 1; g.players[2].armor = 3; g.players[3].armor = 0;
    await g.useCardInstance(u, g.makeCard('taijinizhuan'), null, {});
    assert.deepStrictEqual(g.players.map(p => p.armor), [0, 3, 4, 1]);
  });

  console.log('【新手教程】');
  await test('古华夏教程可完成', async () => {
    const g = await simulateTutorial('cn');
    assert.strictEqual(g.winnerTeam, 'A');
    assert.strictEqual(g.tutorial.steps.win, true);
    assert.strictEqual(g.tutorial.steps.attack, true);
  });
  await test('古埃及教程可完成', async () => {
    const g = await simulateTutorial('eg');
    assert.strictEqual(g.winnerTeam, 'A');
    assert.strictEqual(g.tutorial.steps.win, true);
  });

  console.log('【战绩与综合评分】');
  await test('单局评分按胜负与个人统计计算，封顶 100 / 下限 0', () => {
    assert.strictEqual(computeMatchRating('win', {}), 60);
    assert.strictEqual(computeMatchRating('draw', {}), 45);
    assert.strictEqual(computeMatchRating('loss', {}), 35);
    const huge = { damageDealt: 999, kills: 99, healing: 99, defenses: 99, cardsPlayed: 999, skillsUsed: 99, resourcesGained: 99, damageTaken: 999, mummiesSummoned: 99 };
    assert.strictEqual(computeMatchRating('win', huge), 100);
    assert.strictEqual(computeMatchRating('loss', huge), 75);
    const mixed = { damageDealt: 8, kills: 1, healing: 2, defenses: 1, cardsPlayed: 12, skillsUsed: 2, resourcesGained: 3, damageTaken: 4, mummiesSummoned: 1 };
    const expected = Math.round(60 + Math.min(40, 8 * 1.3 + 1 * 3 + 2 * 0.8 + 1 * 1 + 12 * 0.3 + 2 * 0.8 + 3 * 0.4 + 4 * 0.3 + 1));
    assert.strictEqual(computeMatchRating('win', mixed), expected);
  });
  await test('历史条目包含胜负、对手/队友、用时与单局评分', () => {
    const statsA = { damageDealt: 8, kills: 1, healing: 2, defenses: 1, cardsPlayed: 12, skillsUsed: 2, resourcesGained: 3, damageTaken: 4, mummiesSummoned: 1 };
    const result = {
      gameId: 'g_history', mode: '2v2', winnerTeam: 'A', round: 7, startedAt: 1000, endedAt: 6000,
      teamA: [
        { id: 'p0', userId: 'u1', name: '玩家甲', isAI: false, heroId: 'zhudi', civ: 'cn', team: 'A', alive: true, stats: statsA },
        { id: 'p1', userId: 'u2', name: '队友', isAI: false, heroId: 'wolong', civ: 'cn', team: 'A', alive: false, stats: {} }
      ],
      teamB: [
        { id: 'p2', userId: 'u3', name: '敌人甲', isAI: false, heroId: 'ramesses', civ: 'eg', team: 'B', alive: false, stats: {} },
        { id: 'p3', userId: null, name: '敌人乙', isAI: true, heroId: 'thoth', civ: 'eg', team: 'B', alive: false, stats: {} }
      ]
    };
    const entry = buildHistoryEntry(result, result.teamA[0], { online: true });
    assert.strictEqual(entry.id, 'g_history');
    assert.strictEqual(entry.mode, '2v2');
    assert.strictEqual(entry.online, true);
    assert.strictEqual(entry.result, 'win');
    assert.strictEqual(entry.rounds, 7);
    assert.strictEqual(entry.durationMs, 5000);
    assert.deepStrictEqual(entry.allies.map(p => p.name), ['队友']);
    assert.deepStrictEqual(entry.enemies.map(p => p.name), ['敌人甲', '敌人乙']);
    assert.strictEqual(entry.allies[0].userId, 'u2');
    assert.strictEqual(entry.enemies[0].userId, 'u3');
    assert.strictEqual(entry.enemies[1].isAI, true);
    assert.strictEqual(entry.rating, computeMatchRating('win', statsA));
    const loss = buildHistoryEntry({ ...result, winnerTeam: 'B' }, result.teamA[0], { online: false });
    assert.strictEqual(loss.result, 'loss');
    assert.strictEqual(loss.online, false);
    assert.strictEqual(loss.rating, computeMatchRating('loss', statsA));
  });

  await test('过五关斩六将：对手额外体力与闯关历史模式', () => {
    const players = [
      { id: 'p0', name: '闯关者', isAI: false, civ: 'cn', heroId: 'machao', seat: 0, team: 'A' },
      { id: 'p1', name: '守关人', isAI: true, civ: 'eg', heroId: 'ramesses', seat: 1, team: 'B', difficulty: 'hard', bonusHp: 3 }
    ];
    const g = new Game({ mode: 'gauntlet', difficulty: 'normal', players });
    assert.strictEqual(g.mode, 'gauntlet');
    assert.strictEqual(g.players[1].maxHp, HERO_BY_ID.ramesses.hp + 3);
    assert.strictEqual(g.players[1].hp, g.players[1].maxHp);
    const result = {
      gameId: 'g_gauntlet', mode: 'gauntlet', winnerTeam: 'A', round: 3, startedAt: 1000, endedAt: 4000,
      teamA: [{ id: 'p0', userId: 'u1', name: '闯关者', isAI: false, heroId: 'machao', civ: 'cn', team: 'A', alive: true, stats: { damageDealt: 5 } }],
      teamB: [{ id: 'p1', userId: null, name: '守关人', isAI: true, heroId: 'ramesses', civ: 'eg', team: 'B', alive: false, stats: {} }]
    };
    const entry = buildHistoryEntry(result, result.teamA[0], { online: false });
    assert.strictEqual(entry.mode, 'gauntlet');
    assert.strictEqual(entry.result, 'win');
  });

  await test('工业：蒸汽上限、调速器额外蒸汽与默认上限', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.stephenson], '1v1', 'normal') });
    const watt = g.players[0];
    const stephenson = g.players[1];
    watt.resource = 0;
    stephenson.resource = 0;
    await g.gainResource(watt, 1, '测试');
    assert.strictEqual(watt.resource, 2, '瓦特每回合首次获得蒸汽应额外 +1');
    await g.gainResource(watt, 1, '测试');
    await g.gainResource(watt, 1, '测试');
    assert.strictEqual(watt.resource, 4, '瓦特的蒸汽上限应为 4');
    await g.gainResource(watt, 1, '测试');
    assert.strictEqual(watt.resource, 4, '超过上限不增加');
    await g.gainResource(stephenson, 3, '测试');
    assert.strictEqual(stephenson.resource, 3, '其他工业角色的蒸汽上限应为 3');
  });

  await test('工业：蒸汽机械上限 3 个，可被攻击并摧毁', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.watt], '1v1', 'normal') });
    const attacker = g.players[0];
    const owner = g.players[1];
    for (let i = 0; i < 3; i++) g.summonMachine(owner, i === 0 ? 'ballista' : (i === 1 ? 'ironcart' : 'spinner'));
    assert.strictEqual(owner.summons.length, 3);
    assert.strictEqual(g.summonMachine(owner, 'ballista'), null, '第 4 个机械应受上限限制');
    const targetSummon = owner.summons[0];
    assert.strictEqual(targetSummon.hp, 2);
    assert.strictEqual(targetSummon.maxHp, 2);
    assert(g.getAttackTargets(attacker, 'dundazuoye').some(t => t.id === targetSummon.id), '攻击牌应能选择敌方机械');
    await g.resolveAttack(attacker, CARD_BY_ID.dundazuoye, g.makeCard('dundazuoye'), targetSummon, {});
    assert.strictEqual(targetSummon.hp, 1);
    await g.resolveAttack(attacker, CARD_BY_ID.dundazuoye, g.makeCard('dundazuoye'), targetSummon, {});
    assert.strictEqual(owner.summons.length, 2, '体力归零的机械应退场');
    assert(!owner.summons.includes(targetSummon));
  });

  await test('工业判定：二选一翻牌返回所选卡面的颜色', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.machao], '1v1', 'normal') });
    const player = g.players[0];
    player.isAI = false;
    const done = g.judgeColor(player, '测试判定');
    for (let i = 0; i < 100 && !g.pending; i++) await sleep(0);
    assert(g.pending && g.pending.kind === 'judgment');
    assert.strictEqual(g.pending.cards.length, 2);
    const chosen = g.pending.cards[1];
    g.act(player.id, { type: 'judgment', slot: chosen.slot });
    assert.strictEqual(await done, chosen.color);
  });

  await test('工业：蒸汽弩炮在持有者回合结束开火', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.anubis], '1v1', 'normal') });
    const owner = g.players[0];
    const target = g.players[1];
    g.summonMachine(owner, 'ballista');
    const before = target.hp;
    await g.triggerBallistaSummons(owner);
    assert.strictEqual(target.hp, before - 1, '弩炮应对射程内的敌人造成 1 点伤害');
  assert(g.log.some(l => l.type === 'summon' && l.summonType === 'ballista' && l.summonAction === 'attack' && l.targetId === target.id), '弩炮攻击日志应带主题特效元数据');
  });

  await test('工业：自动纺纱机在持有者回合开始转移蒸汽', async () => {
    const g = new Game({ mode: '2v2', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.machao, HERO_BY_ID.anubis, HERO_BY_ID.ramesses], '2v2', 'normal') });
    const owner = g.players[0];
    const ally = g.players[1];
    owner.resource = 1;
    ally.resource = 0;
    g.summonMachine(owner, 'spinner');
    await g.triggerSpinnerSummons(owner);
    assert.strictEqual(owner.resource, 0);
    assert.strictEqual(ally.resource, 1, '纺纱机应把 1 点资源转给队友');
  assert(g.log.some(l => l.type === 'summon' && l.summonType === 'spinner' && l.summonAction === 'grant' && l.targetId === ally.id), '纺纱机转移日志应带主题特效元数据');
  });

  await test('工业：铁甲推车在攻击被抵消后可弃牌重攻', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    const attacker = g.players[0];
    const target = g.players[1];
    g.summonMachine(attacker, 'ironcart');
    attacker.hand = [g.makeCard('shennongdan')];
    target.hand = [];
    target.hp = target.maxHp;
    const before = target.hp;
    await g.maybeCartRetry(attacker, CARD_BY_ID.dundazuoye, g.makeCard('dundazuoye'), target, {});
    assert.strictEqual(attacker.hand.length, 0, '应弃掉 1 张手牌');
    assert.strictEqual(target.hp, before - 1, '重攻应造成 1 点伤害');
  });

  await test('工业：机械检修让受损机械回复满血', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    const owner = g.players[0];
    const summon = g.summonMachine(owner, 'ballista');
    summon.hp = 1;
    await g.useCardInstance(owner, g.makeCard('jixiejianxiu'), null, {});
    assert.strictEqual(summon.hp, summon.maxHp);
  });

  await test('工业：斯蒂芬森轨道延伸 + 蒸汽冲锋追加攻击', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.stephenson, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = g.players[0].seat;
    const p = g.players[0], target = g.players[1];
    target.hp = target.maxHp = 20;
    assert.strictEqual(g.attackRangeOf(p), 2, '轨道延伸应使攻击距离 +1');
    p.resource = 1; p.attackUsed = 0;
    p.hand = [g.makeCard('dundazuoye'), g.makeCard('dundazuoye')];
    const legal = g.getPlayActions(p).find(a => a.skillId === 'zhengqi');
    assert(legal, '蒸汽冲锋应可发动');
    await g.executeSkill(p, legal, { type: 'useSkill', skillId: 'zhengqi', mode: 'default' });
    await g.executePlayAction(p, { type: 'playCard', cardUid: p.hand[0].uid, targetId: target.id });
    assert.strictEqual(p.attackUsed, 0, '第一张攻击牌造成伤害后应返还一次攻击机会');
    assert(p.flags.zhengqiTriggered);
    assert(g.getPlayActions(p).some(a => a.type === 'playCard' && a.cardId === 'dundazuoye'), '应可再追加一次攻击');
  });

  await test('工业：瓦特重制取回已结算计谋牌', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = g.players[0].seat;
    const p = g.players[0];
    p.resource = 1;
    p.discard = [{ uid: 'tr1', id: 'taijinizhuan', resolved: true }];
    p.hand = [];
    const legal = g.getPlayActions(p).find(a => a.skillId === 'chongzhi');
    assert(legal, '重制应可发动');
    await g.executeSkill(p, legal, { type: 'useSkill', skillId: 'chongzhi', mode: 'default' });
    assert.strictEqual(p.resource, 0);
    assert(p.hand.some(c => c.id === 'taijinizhuan'), '已结算计谋牌应回到手牌');
    assert.strictEqual(p.discard.length, 0);
    assert(p.skillUsed.chongzhi);
  });

  await test('工业：阿克蒙特流水线在基础牌后摸牌', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = g.players[0].seat;
    const p = g.players[0], target = g.players[1];
    target.hp = target.maxHp = 20;
    p.hand = []; p.discard = [];
    p.drawPile = [g.makeCard('dundazuoye')];
    await g.useCardInstance(p, g.makeCard('dundazuoye'), target.id, {});
    assert.strictEqual(p.hand.length, 1);
    assert.strictEqual(p.hand[0].id, 'dundazuoye');
  });

  await test('工业：阿克蒙特雇工调度新流程可使用（不能攻击的角色也可接牌）', async () => {
    const g = new Game({ mode: '2v2', difficulty: 'normal', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.machao, HERO_BY_ID.anubis, HERO_BY_ID.ramesses], '2v2', 'normal') });
    g.turnSeat = g.players[0].seat;
    const p = g.players[0], ally = g.players[1];
    p.resource = 1;
    const card = g.makeCard('dundazuoye');
    p.hand = [card];
    ally.flags.cannotAttackThisTurn = true;
    const legal = g.getPlayActions(p).find(a => a.skillId === 'gugong');
    assert(legal, '雇工调度应可发动');
    await g.executeSkill(p, legal, { type: 'useSkill', skillId: 'gugong', mode: 'default', targetId: ally.id, costCardUid: card.uid });
    assert.strictEqual(p.resource, 0);
    assert(ally.hand.some(c => c.id === 'dundazuoye'), '手牌应交给目标角色');
    assert(p.skillUsed.gugong);
  });

  await test('万物不侵：计谋牌与事件牌都可被抵消', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0], p1 = g.players[1];
    p0.hand = []; p1.hand = [g.makeCard('wanwubuqin')];
    p0.drawPile = [g.makeCard('dundazuoye')]; p1.drawPile = [g.makeCard('dundazuoye')];
    await g.useCardInstance(p0, g.makeCard('tielutongche'), null, {});
    assert.strictEqual(p1.hand.length, 0, '对手应打出万物不侵');
    assert.strictEqual(p0.hand.length, 0, '被抵消的事件不应让任何角色摸牌');
    assert(g.log.some(l => l.type === 'negate' && l.text.includes('效果未生效')));

    const h = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    h.turnSeat = 0;
    const q0 = h.players[0], q1 = h.players[1];
    q0.hand = []; q1.hand = [h.makeCard('wanwubuqin')];
    await h.useCardInstance(q0, h.makeCard('weiweijiuzhao'), q1.id, {});
    assert.strictEqual(q0.armor, 0, '被抵消的计谋不应产生护甲');
    assert.strictEqual(q1.hand.length, 0);
    assert(h.log.some(l => l.type === 'negate' && l.text.includes('效果未生效')));
  });

  await test('万物不侵：连锁反制后，原牌恢复结算', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0], p1 = g.players[1];
    p0.hand = [g.makeCard('wanwubuqin')]; p1.hand = [g.makeCard('wanwubuqin')];
    p0.drawPile = [g.makeCard('dundazuoye')]; p1.drawPile = [g.makeCard('dundazuoye')];
    await g.useCardInstance(p0, g.makeCard('tielutongche'), null, {});
    assert.strictEqual(g.log.filter(l => l.type === 'play' && l.cardId === 'wanwubuqin').length, 2, '双方应各打出 1 张万物不侵');
    assert(g.log.some(l => l.text.includes('恢复结算')), '反制后原牌应恢复结算');
    assert.strictEqual(p0.hand.length, 1, '原牌恢复后应摸 1 张牌');
    assert.strictEqual(p1.hand.length, 1, '原牌恢复后应摸 1 张牌');
  });

  await test('万物不侵：不能主动使用，也不能抵消资源牌或自己的牌', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.watt, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0], p1 = g.players[1];
    p0.hand = [g.makeCard('wanwubuqin')]; p1.hand = [];
    p0.drawPile = [g.makeCard('dundazuoye')]; p1.drawPile = [g.makeCard('dundazuoye')];
    await g.useCardInstance(p0, g.makeCard('tielutongche'), null, {});
    assert.strictEqual(p0.hand.filter(c => c.id === 'wanwubuqin').length, 1, '使用者不会抵消自己刚使用的牌');
    assert.strictEqual(p0.hand.length, 2, '铁路通车结算后，使用者保留万物不侵并摸 1 张');
    assert.strictEqual(p1.hand.length, 1, '铁路通车结算后，对手摸 1 张');
    assert(!g.getPlayActions(p0).some(a => a.type === 'playCard' && a.cardId === 'wanwubuqin'), '万物不侵不能主动打出');

    const r = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    r.turnSeat = 0;
    const a = r.players[0], b = r.players[1];
    a.hand = []; b.hand = [r.makeCard('wanwubuqin')];
    await r.useCardInstance(a, r.makeCard('jingsixianghuo'), null, {});
    assert.strictEqual(a.resource, 1, '净祀香火现在只获得 1 点祭祀值');
    assert.strictEqual(b.hand.length, 1, '万物不侵不能抵消资源牌');
  });

  await test('工业 AI 对战：纯工业 1v1 / 2v2 均能结束', async () => {
    const ind = HEROES.filter(h => h.civ === 'ind');
    for (let i = 0; i < 8; i++) {
      const mode = i % 2 ? '2v2' : '1v1';
      const n = mode === '2v2' ? 4 : 2;
      const picks = Array.from({ length: n }, (_, s) => ind[(i + s) % ind.length]);
      const g = await simulateAIGame(mode, ['easy', 'normal', 'hard'][i % 3], picks);
      assert(g.winnerTeam === 'A' || g.winnerTeam === 'B');
    }
  });

  await test('阵营 / 主角分栏累计场次、胜负、数据与评分', () => {
    const bucket = { games: 0, wins: 0, losses: 0, draws: 0, ratingSum: 0, ratingCount: 0 };
    addMatchToBucket(bucket, { result: 'win', rating: 85, rounds: 7, stats: { damageDealt: 8, kills: 1, cardsPlayed: 12 } });
    addMatchToBucket(bucket, { result: 'loss', rating: 40, rounds: 3, stats: { damageDealt: 2, healing: 1 } });
    assert.strictEqual(bucket.games, 2);
    assert.strictEqual(bucket.wins, 1);
    assert.strictEqual(bucket.losses, 1);
    assert.strictEqual(bucket.draws, 0);
    assert.strictEqual(bucket.ratingSum, 125);
    assert.strictEqual(bucket.ratingCount, 2);
    assert.strictEqual(bucket.rounds, 10);
    assert.strictEqual(bucket.damageDealt, 10);
    assert.strictEqual(bucket.kills, 1);
    assert.strictEqual(bucket.cardsPlayed, 12);
    assert.strictEqual(bucket.healing, 1);
  });

  await test('收藏：旧存档补胜场金币和旧随从折算，初始不赠送随从', () => {
    const old = { username: 'old', stats: { wins: 3 }, collection: undefined, showcase: undefined };
    normalizeCollection(old, { backfillCoins: true });
    assert.strictEqual(old.coins, 300);
    assert.deepStrictEqual(old.collection.followers, {});
    assert.strictEqual(old.showcase.follower, null);
    const withCoins = { username: 'new', coins: 5, stats: { wins: 3 }, collection: { cards: {}, followers: { mummy: 1, muyuan: 1 } }, showcase: { cards: [], follower: 'mummy' } };
    normalizeCollection(withCoins, { backfillCoins: true });
    assert.strictEqual(withCoins.coins, 57);
    assert.deepStrictEqual(withCoins.collection.followers, {});
    assert.strictEqual(withCoins.showcase.follower, null);
    const newGuest = { username: 'guest', stats: { wins: 0 } };
    normalizeCollection(newGuest);
    assert.strictEqual(newGuest.coins, 0);
    assert.deepStrictEqual(newGuest.collection.followers, {});
    assert.strictEqual(newGuest.showcase.follower, null);
  });

  await test('商店：抽卡十连/随从五连扣费、返还金币、重复转化与保底', () => {
    const oldRandom = crypto.randomInt;
    let highRefund = false;
    crypto.randomInt = (min, max) => (max === 1000000 ? 999999 : (max === 41 ? (highRefund ? 40 : 10) : 0));
    try {
      const u = { username: 'draw', stats: { wins: 0 } };
      normalizeCollection(u);
      u.coins = 1000;
      const single = drawItems(u, 'card', 1);
      assert.strictEqual(single.cost, 50);
      assert.strictEqual(single.results.length, 1);
      assert.strictEqual(single.results[0].type, 'coins');
      assert.strictEqual(single.results[0].refund, 10, '抽空最低应返还 10 金币');
      assert.strictEqual(u.coins, 960);

      const ten = drawItems(u, 'card', 10);
      assert.strictEqual(ten.cost, 450);
      assert.strictEqual(ten.results.length, 10);
      assert.strictEqual(ten.results.filter(r => r.type === 'card').length, 1);
      assert.strictEqual(ten.results[9].guaranteed, true);
      assert.strictEqual(u.collection.cards[ten.results[9].key], 1);
      assert.strictEqual(u.coins, 960 - 450 + 9 * 10);

      u.coins = 600;
      const followers = drawItems(u, 'follower', 5);
      assert.strictEqual(followers.results.length, 5);
      assert.strictEqual(followers.cost, 270);
      assert.strictEqual(followers.results[4].guaranteed, true);
      assert.strictEqual(followers.results[4].type, 'follower');
      assert.strictEqual(followers.results[4].tier, 1);
      assert.strictEqual(followers.results[4].duplicate, false);
      assert.strictEqual(u.coins, 600 - 270 + 4 * 10);

      highRefund = true;
      u.coins = 500;
      const highCard = drawItems(u, 'card', 1);
      assert.strictEqual(highCard.results[0].refund, 40, '抽空最高应返还 40 金币');
      assert.strictEqual(u.coins, 490);
      u.coins = 400;
      const highFollower = drawItems(u, 'follower', 1);
      assert.strictEqual(highFollower.results[0].refund, 40, '随从抽空最高也应返还 40 金币');
      assert.strictEqual(u.coins, 380);
      highRefund = false;
      assert.throws(() => drawItems({ ...u, coins: 0 }, 'card', 1), ShopError);
      assert.throws(() => drawItems({ ...u, coins: 1000 }, 'follower', 10), /每次只能开 1 次或 5 次/);
    } finally { crypto.randomInt = oldRandom; }
  });

  await test('展柜：最多 3 张已拥有角色卡，随从必须是已收藏随从', () => {
    const u = { username: 'loadout', stats: { wins: 0 } };
    normalizeCollection(u);
    for (const key of ['zhudi:bronze', 'machao:silver', 'wolong:gold']) u.collection.cards[key] = 1;
    u.collection.followers.jiudunbing = 1;
    setLoadout(u, { cards: ['zhudi:bronze', 'machao:silver', 'wolong:gold'], follower: 'jiudunbing' });
    assert.deepStrictEqual(u.showcase.cards, ['zhudi:bronze', 'machao:silver', 'wolong:gold']);
    assert.strictEqual(u.showcase.follower, 'jiudunbing');
    u.collection.cards['anubis:bronze'] = 1;
    assert.throws(() => setLoadout(u, { cards: ['zhudi:bronze', 'machao:silver', 'wolong:gold', 'anubis:bronze'] }), /最多只能展示 3 张/);
    assert.throws(() => setLoadout(u, { cards: ['ramesses:gold'] }), /还没有拥有/);
    assert.throws(() => setLoadout(u, { follower: 'xunwei' }), /还没有拥有/);
  });

  await test('汐渊：潮汐/洋流/驭潮与潮汐重置', async () => {
    const g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    const [a, b] = g.players;
    assert.strictEqual(g.global.tide, 'low');
    assert.strictEqual(g.resourceCapOf(a), 3);
    await g.gainResource(a, 1, '洋流');
    assert.strictEqual(a.resource, 1);
    a.hand = [g.makeCard('langji')];
    await g.triggerYuchao(a);
    assert.strictEqual(g.global.tide, 'high');
    assert.strictEqual(a.flags.tideHighDistance, true);
    assert.strictEqual(g.attackDistance(a, b), 0);
    g.toggleTide('测试');
    assert.strictEqual(g.global.tide, 'low');
    assert.strictEqual(g.attackDistance(a, b), 1);
    g.global.tide = 'high';
    g.beginNewRound();
    assert.strictEqual(g.global.tide, 'low');
  });

  await test('汐渊：汐核的涨潮/退潮召唤与汐潮虚影回合结束伤害', async () => {
    const g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    const [a, b] = g.players;
    g.global.tide = 'low';
    a.hand = [g.makeCard('xihe')];
    await g.useCardInstance(a, a.hand.pop(), null);
    assert.strictEqual(a.summons.length, 2);
    assert.deepStrictEqual(a.summons.map(s => s.hp), [1, 1]);
    g.global.tide = 'high';
    a.hand = [g.makeCard('xihe')];
    await g.useCardInstance(a, a.hand.pop(), null);
    assert.strictEqual(a.summons.length, 3);
    assert.deepStrictEqual(a.summons.map(s => s.hp).sort(), [1, 1, 1]);
    b.hp = 10;
    await g.triggerTideWraiths(a);
    assert.strictEqual(b.hp, 7);
    assert(g.log.some(l => l.type === 'summon' && l.summonType === 'tidewraith' && l.summonAction === 'attack' && l.targetId === b.id), '汐潮虚影攻击日志应带主题特效元数据');
  });

  await test('汐渊：浪击不可被普通防御响应，汐障可响应并在退潮摸牌', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'hard') });
    let [a, b] = g.players;
    g.global.tide = 'high';
    a.tideMarks = 1;
    b.hand = [g.makeCard('fangfan')];
    a.hand = [g.makeCard('langji')];
    const hp0 = b.hp;
    await g.useCardInstance(a, a.hand.pop(), b.id);
    assert.strictEqual(b.hp, hp0 - 1);
    assert.strictEqual(b.hand.length, 1);
    assert.strictEqual(a.tideMarks, 0, '涨潮时浪击应消耗 1 枚汐痕');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    g.global.tide = 'low';
    b.hand = [g.makeCard('fangfan')];
    a.hand = [g.makeCard('langji')];
    const hp1 = b.hp;
    await g.useCardInstance(a, a.hand.pop(), b.id);
    assert.strictEqual(b.hp, hp1);
    assert.strictEqual(b.hand.length, 0);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    g.global.tide = 'low';
    b.hand = [g.makeCard('xizhang')];
    b.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    a.hand = [g.makeCard('langji')];
    const hp2 = b.hp;
    await g.useCardInstance(a, a.hand.pop(), b.id);
    assert.strictEqual(b.hp, hp2);
    assert.strictEqual(b.hand.length, 1);
    assert(g.log.some(l => l.text && l.text.includes('汐障')));
  });

  await test('汐渊：固礁、沉驻与杀额外弃牌', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.cangyan], '1v1', 'normal') });
    let [a, b] = g.players;
    b.hp = 3;
    await g.dealDamage(a, b, 2, { attack: true });
    assert.strictEqual(b.tideMarks, 2);
    assert.strictEqual(b.hp, 1);
    a.hand = [g.makeCard('langji'), g.makeCard('taijibu')];
    b.hand = [];
    await g.useCardInstance(a, a.hand.shift(), b.id);
    assert.strictEqual(a.hand.length, 0);
    assert.strictEqual(b.hp, 1, '沧岩进濒死时会用汐痕发动沉驻自救回到1血');
    assert.strictEqual(b.tideMarks, 1, '濒死沉驻消耗1枚汐痕');
    assert.equal(b.skillUsed.chenzhu, true);
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.cangyan], '1v1', 'normal') });
    [a, b] = g.players;
    b.hp = 1; b.maxHp = 3; b.tideMarks = 2;
    const legal = g.getPlayActions(b).find(x => x.type === 'useSkill' && x.skillId === 'chenzhu');
    assert(legal, '沉驻应出现在可用动作中');
    await g.executeSkill(b, legal, { type: 'useSkill', skillId: 'chenzhu' });
    assert.strictEqual(b.tideMarks, 0);
    assert.strictEqual(b.hp, 3);
  });

  await test('汐渊：汐回置顶、回响摸牌与引浪代摸', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    let [a, b] = g.players;
    a.hand = [g.makeCard('langji'), g.makeCard('taijibu')];
    a.drawPile = [g.makeCard('fangfan')];
    await g.dealDamage(b, a, 1, { attack: true });
    assert.strictEqual(a.hand.length, 1);
    assert(g.log.some(l => l.text && l.text.includes('汐回')));
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.jiaoge, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = [g.makeCard('langji'), g.makeCard('langji')];
    await g.promptDiscardFor(a, 1, '测试', '');
    assert(g.log.some(l => l.text && l.text.includes('回响')));
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.jiaoge, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    b.drawPile = Array.from({ length: 8 }, () => g.makeCard('langji'));
    const legal = g.getPlayActions(a).find(x => x.type === 'useSkill' && x.skillId === 'yinlang');
    assert(legal, '引浪应出现在可用动作中');
    await g.executeSkill(a, legal, { type: 'useSkill', skillId: 'yinlang', targetId: b.id });
    assert.strictEqual(b.yinlangBy, a.id);
    await g.resolveYinlangDraw(a, b);
    assert.strictEqual(a.hand.length, 0, '引浪删除了“其余归你”，余牌不应进入发动者手牌');
    assert.strictEqual(b.hand.length, 2);
    assert.strictEqual(b.drawPile.length, 6, '未交给目标的 2 张牌应留在其牌堆');
  });

  await test('汐渊：三叉戟、月之潮晶、潮汛与落汐', async () => {
    let g = new Game({ mode: '2v2', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.jiaoge, HERO_BY_ID.machao, HERO_BY_ID.ramesses], '2v2', 'normal') });
    let [a, ally, b, c] = g.players;
    a.equips.weapon = g.makeCard('sanchaji');
    a.hand = [g.makeCard('langji')];
    b.hand = []; c.hand = [];
    const [hb, hc] = [b.hp, c.hp];
    await g.useCardInstance(a, a.hand.pop(), b.id);
    assert.strictEqual(a.flags.tridentUsed, true);
    assert.strictEqual(b.hp, hb - 1);
    assert.strictEqual(c.hp, hc - 1);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.resource = 2;
    a.hand = [g.makeCard('chaoxun'), g.makeCard('luoxi'), g.makeCard('yuezhichaijing')];
    a.drawPile = [g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan')];
    b.delayed.push({ uid: 'test-delay', id: 'tianping', ownerId: a.id });
    await g.useCardInstance(a, a.hand.shift(), null);
    await g.useCardInstance(a, a.hand.shift(), null);
    await g.useCardInstance(a, a.hand.pop(), null);
    assert.strictEqual(g.global.delayed.length, 0);
    assert.strictEqual(b.delayed.length, 0);
    assert.strictEqual(a.resource, 1);
    assert.strictEqual(a.hand.length, 0, '月之潮晶不再摸 2 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = [g.makeCard('chaoxun')];
    await g.useCardInstance(a, a.hand.pop(), null);
    assert.strictEqual(g.global.delayed[0].id, 'chaoxun');
    g.round = 2;
    await g.triggerTurnStartDelayed(a);
    assert.strictEqual(g.global.tide, 'high');
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = [g.makeCard('luoxi')];
    await g.useCardInstance(a, a.hand.pop(), null);
    b.hand = [g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan')];
    g.round = 2;
    await g.triggerTurnEndDelayed(b);
    assert.strictEqual(b.hand.length, 2, '落汐：手牌不足 4 张时只弃 1 张');
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = [g.makeCard('luoxi')];
    await g.useCardInstance(a, a.hand.pop(), null);
    b.hand = [g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan')];
    g.round = 2;
    await g.triggerTurnEndDelayed(b);
    assert.strictEqual(b.hand.length, 2, '落汐：手牌 ≥ 4 张时改为弃 2 张');
  });

  await test('汐渊：海雾、大潮、月汐螺与帆影舟', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    let [a, b] = g.players;
    await g.useCardInstance(a, g.makeCard('haiwulongzhao'), null);
    assert.strictEqual(g.distance(a, b), 2);
    g = new Game({ mode: '2v2', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.jiaoge, HERO_BY_ID.machao, HERO_BY_ID.ramesses], '2v2', 'normal') });
    [a, , b] = g.players;
    assert.strictEqual(g.inAttackRange(a, b), false);
    await g.useCardInstance(a, g.makeCard('dachaohangjiang'), null);
    assert.strictEqual(g.global.tide, 'high');
    assert.strictEqual(g.inAttackRange(a, b), true);
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.equips.treasure = g.makeCard('yuexiluo');
    a.hand = [g.makeCard('langji'), g.makeCard('langji'), g.makeCard('langji')];
    g.global.tide = 'low';
    await g.triggerYuexiluo(a);
    assert.strictEqual(g.global.tide, 'high');
    assert.strictEqual(a.hand.length, 2);
    a.equips.mount = g.makeCard('fanyingzhou');
    assert.strictEqual(g.attackDistance(a, b), 0);
  });

  await test('汐渊：暗流、涌息、渊涡与贝鳞铠', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    let [a, b] = g.players;
    a.hand = [g.makeCard('anliu'), g.makeCard('langji')];
    b.hand = [g.makeCard('fangfan')];
    await g.useCardInstance(a, a.hand.shift(), b.id);
    assert.strictEqual(a.hand.length, 1);
    assert.strictEqual(b.hand.length, 1);
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    g.global.tide = 'high'; a.hp = 2; b.hp = 2; a.hand = [g.makeCard('yongxi')];
    await g.useCardInstance(a, a.hand.pop(), null);
    assert.strictEqual(a.hp, 3);
    assert.strictEqual(b.hp, 3);
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.machao], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = [g.makeCard('yuanwo'), g.makeCard('langji'), g.makeCard('langji'), g.makeCard('langji')];
    b.hand = [g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan'), g.makeCard('fangfan')];
    await g.useCardInstance(a, a.hand.shift(), null);
    assert.strictEqual(a.hand.length, 2, '渊涡改为每名角色随机弃置 1 张手牌');
    assert.strictEqual(b.hand.length, 3);
    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.lanxi], '1v1', 'normal') });
    [a, b] = g.players;
    b.equips.armor = g.makeCard('beilinkai'); b.hand = [g.makeCard('langji')]; b.hp = 4; b.maxHp = 4;
    await g.dealDamage(a, b, 2, { attack: true });
    assert.strictEqual(b.hp, 3);
    assert.strictEqual(b.hand.length, 0);
  });

  await test('刻痕新规：所有人上限 3 层，满刻痕打出额外 1 点伤害', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.kelvren, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0], p1 = g.players[1];
    p1.maxHp = 20; p1.hp = 20;
    const shici = g.makeCard('shici');
    await g.useCardInstance(p0, shici, p1.id, {});
    assert.strictEqual(shici.marks, 1);
    assert.strictEqual(p1.hp, 18, '时刺打出后先获得 1 层刻痕，刻痕面伤加成最高为 +1');
    await g.useCardInstance(p0, shici, p1.id, {});
    assert.strictEqual(shici.marks, 3, '深镌 + 时刺自身应叠到 3 层');
    assert.strictEqual(p1.hp, 15, '时刺满 3 层：1 基础 + 1 刻痕加成（封顶）+ 1 满痕额外伤害');
    p0.equips.weapon = g.makeCard('kezhui');
    p0.flags = {};
    await g.useCardInstance(p0, shici, p1.id, {});
    assert.strictEqual(shici.marks, 3, '巡刻者的牌也最多 3 层刻痕');
    assert.strictEqual(p1.hp, 12, '刻痕面伤加成仍封顶 +1，满刻痕额外伤害每张牌每次只触发 1 点');
    assert.strictEqual(p0.flags.kezhuiUsed, true);
    const capCard = g.makeCard('xueshi');
    assert.strictEqual(g.addMarks(capCard, 4, p0, '上限测试'), 3);
    assert.strictEqual(capCard.marks, 3);
    assert.strictEqual(g.addMarks(capCard, 1, p0, '上限测试'), 0);
    assert.strictEqual(g.cardValueBonus(capCard), 0, '满刻痕不再提高伤害、恢复、摸牌等面值');
    p0.flags = {};
    p0.equips.weapon = null;
    p0.hp = 1; p0.maxHp = 4;
    const heal = g.makeCard('shennongdan'); heal.marks = 3;
    await g.useCardInstance(p0, heal, null, {});
    assert.strictEqual(p0.maxHp, 4, '神农丹不增加体力上限');
    assert.strictEqual(p0.hp, 2, '神农丹只回复 1 点体力，满3层不再靠满层多回1点');
    assert.strictEqual(p1.hp, 11, '非巡刻者的神农丹满 3 层打出，也会额外对指定角色造成 1 点伤害');
  });

  await test('巡刻者：时潮涌 / 万古凝切换时态并持续到下一轮结束', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.kelvren, HERO_BY_ID.machao], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0];
    await g.useCardInstance(p0, g.makeCard('shichaoyong'), null, {});
    assert.strictEqual(g.global.time, 'flow');
    assert.strictEqual(g.global.timeMarkBonusUntilRound, 2);
    assert(g.timeMarkBonusActive());
    const handCard = g.makeCard('shixi');
    p0.hand = [handCard];
    await g.useCardInstance(p0, g.makeCard('shixi'), null, {});
    assert.strictEqual(handCard.marks, 2, '时潮涌期间时息获得 1 + 1 层刻痕');
    g.round = 2; g.beginNewRound();
    assert(g.timeMarkBonusActive(), '下一轮结束前时潮涌加成仍应生效');
    g.round = 3; g.beginNewRound();
    assert(!g.timeMarkBonusActive(), '下一轮结束后时潮涌加成应失效');
    await g.useCardInstance(p0, g.makeCard('wangguning'), null, {});
    assert.strictEqual(g.global.time, 'seal');
    assert(g.timeDamageMinusActive());
    assert.strictEqual(g.timeIsSeal(), true, '时态本身不会被自动还原');
  });

  await test('巡刻者：静墟、护盾先于护甲与时墟虚影挡伤', async () => {
    let g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ainuoer], '1v1', 'normal') });
    g.turnSeat = 0;
    let p0 = g.players[0], p1 = g.players[1];
    p1.maxHp = 6; p1.hp = 6; p1.armor = 2; p1.shield = 2;
    await g.dealDamage(p0, p1, 3, {});
    assert.strictEqual(p1.shield, 0, '护盾应先于护甲承伤');
    assert.strictEqual(p1.armor, 1);
    assert.strictEqual(p1.hp, 6);
    p1.armor = 0; p1.shield = 0; p1.tempShield = 0; p1.hp = 6;
    g.setTimeState('seal', '测试');
    await g.dealDamage(p0, p1, 1, {});
    assert.strictEqual(p1.hp, 6, '封时下静墟使伤害 -1');
    const h = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    h.turnSeat = 0;
    const [a, b] = h.players;
    b.maxHp = 4; b.hp = 4;
    h.global.timeDamageMinusUntilRound = h.round;
    await h.dealDamage(a, b, 2, {});
    assert.strictEqual(b.hp, 3, '万古凝使伤害 -1');
    const w = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.kelvren], '1v1', 'normal') });
    w.turnSeat = 0;
    const [x, y] = w.players;
    y.maxHp = 4; y.hp = 4;
    await w.useCardInstance(y, w.makeCard('xuhe'), null, {});
    assert.strictEqual(y.summons.filter(s => s.type === 'timewraith').length, 1);
    await w.useCardInstance(x, w.makeCard('shici'), y.id, {});
    assert.strictEqual(y.hp, 4, '时墟虚影应承受整次伤害');
    assert.strictEqual(y.summons.length, 0, '时墟虚影承伤后应退场');
  });

  await test('巡刻者：定刻、破隙、归润与抚痕', async () => {
    let g = new Game({ mode: '2v2', difficulty: 'normal', players: makePlayers([HERO_BY_ID.ainuoer, HERO_BY_ID.kelvren, HERO_BY_ID.machao, HERO_BY_ID.ramesses], '2v2', 'normal') });
    g.turnSeat = 0;
    let p0 = g.players[0], ally = g.players[1];
    const c0 = g.makeCard('shici'), c1 = g.makeCard('shixi');
    p0.hand = [c0]; ally.hand = [c1];
    await g.executeSkill(p0, { skillId: 'dingke' }, { targetId: null });
    assert.strictEqual(g.global.time, 'seal');
    assert.strictEqual(c0.marks, 1);
    assert.strictEqual(c1.marks, 1, '定刻应让同阵营队友也能获得刻痕');

    g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.kelvren, HERO_BY_ID.machao], '1v1', 'normal') });
    g.turnSeat = 0;
    p0 = g.players[0];
    const poxiCard = g.makeCard('shici'); poxiCard.marks = 2;
    p0.hand = [poxiCard];
    p0.drawPile = [g.makeCard('mummy')];
    await g.executeSkill(p0, { skillId: 'poxi' }, { targetId: p0.id });
    assert.strictEqual(poxiCard.marks, 3, '破隙翻倍后仍不得超过所有人的 3 层刻痕上限');
    assert(g.timeIsFlow());
    assert.strictEqual(p0.hand.length, 2, '流时下破隙应额外摸 1 张牌');

    g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.linuo, HERO_BY_ID.machao], '1v1', 'normal') });
    g.turnSeat = 0;
    p0 = g.players[0];
    const guirunCard = g.makeCard('shici'); guirunCard.marks = 3;
    p0.hand = [guirunCard];
    await g.executeSkill(p0, { skillId: 'guirun' }, { targetId: p0.id });
    assert.strictEqual(guirunCard.marks, 0);
    assert.strictEqual(p0.tempShield, 3, '归润应把刻痕转化为等量临时护盾');
    assert.strictEqual(p0.shield, 0);

    g = new Game({ mode: '2v2', difficulty: 'normal', players: makePlayers([HERO_BY_ID.linuo, HERO_BY_ID.kelvren, HERO_BY_ID.machao, HERO_BY_ID.ramesses], '2v2', 'normal') });
    g.turnSeat = 0;
    p0 = g.players[0];
    p0.hand = [];
    p0.drawPile = [g.makeCard('mummy')];
    const oldRandom = Math.random;
    Math.random = () => 0;
    try {
      g.addMarks(g.makeCard('shici'), 1, g.players[1], '抚痕测试');
    } finally {
      Math.random = oldRandom;
    }
    assert.strictEqual(p0.hand.length, 1, '抚痕触发后莉诺应摸 1 张牌');
  });

  await test('巡刻者：裂隙引、时转、时息、古刻石与时祭徽', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0], p1 = g.players[1];
    const targetCard = g.makeCard('shici');
    p1.hand = [targetCard];
    await g.useCardInstance(p0, g.makeCard('liexiyin'), p1.id, {});
    assert.strictEqual(targetCard.marks, 2);
    const src = g.makeCard('shici'); src.marks = 2;
    const dst = g.makeCard('shixi');
    p1.hand = [src, dst];
    await g.useCardInstance(p0, g.makeCard('shizhuan'), p1.id, {});
    assert.strictEqual(src.marks, 0);
    assert.strictEqual(dst.marks, 2);
    const handCard = g.makeCard('shici');
    p0.hand = [handCard];
    await g.useCardInstance(p0, g.makeCard('shixi'), null, {});
    assert.strictEqual(handCard.marks, 1);
    const handCard2 = g.makeCard('shici');
    p0.hand = [handCard2];
    await g.useCardInstance(p0, g.makeCard('gukeshi'), null, {});
    assert.strictEqual(handCard2.marks, 2, '古刻石改为使一张手牌获得 2 层刻痕');
    const marked = g.makeCard('shici'); marked.marks = 2;
    p0.hand = [marked];
    p1.maxHp = 4; p1.hp = 4; p1.armor = 0; p1.shield = 0;
    await g.useCardInstance(p0, g.makeCard('shijihui'), p1.id, {});
    assert.strictEqual(p0.shijihuiMarkBonus, true, '时祭徽改为获得刻痕强化效果');
    assert.strictEqual(marked.marks, 2, '时祭徽不再清除刻痕');
    assert.strictEqual(p1.hp, 4, '时祭徽不再造成伤害');
    const emblemTest = g.makeCard('xueshi'); emblemTest.marks = 1;
    g.applyPlayMarkEffects(p0, emblemTest, CARD_BY_ID.xueshi);
    const afterEmblem = emblemTest.marks;
    assert(afterEmblem > 1, '时祭徽应让首次打出带刻痕的牌额外 +1 层');
    g.applyPlayMarkEffects(p0, emblemTest, CARD_BY_ID.xueshi);
    assert.strictEqual(emblemTest.marks, afterEmblem, '时祭徽每回合只额外 +1 次刻痕');
  });

  await test('巡刻者：迟镌、残片纷落与刻痕共振', async () => {
    let g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    let p0 = g.players[0];
    const handCard = g.makeCard('shici');
    p0.hand = [handCard];
    const delayed = g.makeCard('chijuan'); delayed.marks = 2;
    await g.useCardInstance(p0, delayed, null, {});
    assert(p0.delayed.some(d => d.id === 'chijuan' && d.card === delayed));
    g.judgeColor = async () => 'black';
    await g.resolveDelayed(p0);
    assert.strictEqual(handCard.marks, 1, '迟镌判定为黑，所有手牌应 +1 刻痕');
    assert(p0.discard.some(c => c.id === 'chijuan' && c.marks === 2), '延迟牌进入弃牌堆时应保留刻痕');
    g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    p0 = g.players[0]; let p1 = g.players[1];
    const c0 = g.makeCard('shici'); c0.marks = 2;
    const c1 = g.makeCard('shici'); c1.marks = 2;
    p0.hand = [c0]; p1.hand = [c1];
    p0.drawPile = [g.makeCard('mummy')]; p1.drawPile = [g.makeCard('mummy')];
    await g.useCardInstance(p0, g.makeCard('canpianfenluo'), null, {});
    assert.strictEqual(c0.marks, 3);
    assert.strictEqual(c1.marks, 3);
    g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    g.turnSeat = 0;
    p0 = g.players[0]; p1 = g.players[1];
    const k0 = g.makeCard('shici'); k0.marks = 2;
    const k1 = g.makeCard('shici'); k1.marks = 1;
    p0.hand = [k0, g.makeCard('shixi')]; p1.hand = [k1];
    await g.useCardInstance(p0, g.makeCard('kehengongzhen'), null, {});
    assert.strictEqual(k0.marks, 3);
    assert.strictEqual(k1.marks, 2);
  });

  await test('巡刻者：时愈、时滞与时筏', async () => {
      let g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.linuo, HERO_BY_ID.machao], '1v1', 'normal') });
      g.turnSeat = 0;
      let p0 = g.players[0];
      p0.maxHp = 3; p0.hp = 1;
      const shiyu = g.makeCard('shiyu'); shiyu.marks = 2;
      await g.useCardInstance(p0, shiyu, null, {});
      assert.strictEqual(shiyu.marks, 3);
      assert.strictEqual(p0.hp, 2, '时愈在 3 层刻痕时不再额外回复 1 点');
      g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.kelvren], '1v1', 'normal') });
      g.turnSeat = 0;
      p0 = g.players[0];
      const p1 = g.players[1];
      p1.maxHp = 4; p1.hp = 4;
      const dz = g.makeCard('shizhi'); dz.marks = 2;
      p1.hand = [dz];
      p1.drawPile = [g.makeCard('mummy'), g.makeCard('mummy')];
      await g.useCardInstance(p0, g.makeCard('shici'), p1.id, {});
      assert.strictEqual(p1.hp, 4, '时滞应抵消攻击');
      assert.strictEqual(dz.marks, 3, '深镌 + 时滞自身各 +1 层，但上限为 3');
      assert.strictEqual(p1.hand.length, 0, '时滞抵消后不再按旧规则摸牌');
      const raft = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
      raft.turnSeat = 0;
      const r0 = raft.players[0];
      r0.equips.mount = raft.makeCard('shifa');
      r0.drawPile = [raft.makeCard('mummy')];
      await raft.playTurn(r0);
      assert(raft.log.some(l => l.type === 'draw' && l.reason === '时筏' && l.actorId === r0.id), '流时下时筏应在回合结束摸 1 张牌');
    });

  await test('巡刻者：静时晶与墟纹斗篷', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.ainuoer, HERO_BY_ID.machao], '1v1', 'normal') });
    g.turnSeat = 0;
    const p0 = g.players[0];
    p0.equips.treasure = g.makeCard('jingshijing');
    p0.hand = [g.makeCard('shici'), g.makeCard('shixi')];
    g.setTimeState('seal', '测试');
    await g.triggerJingshijing(p0);
    assert.strictEqual(p0.hand.length, 1, '静时晶改为只弃置 1 张牌');
    assert.strictEqual(g.global.time, 'flow', '静时晶应切换封时 / 流时');
    const h = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.machao], '1v1', 'normal') });
    h.turnSeat = 0;
    const [a, b] = h.players;
    b.equips.armor = h.makeCard('xuwendoupeng');
    const marked = h.makeCard('shici'); marked.marks = 3;
    b.hand = [marked];
    b.hp = 4; b.maxHp = 4;
    await h.dealDamage(a, b, 2, {});
    assert.strictEqual(b.hand.length, 0);
    assert.strictEqual(b.tempShield, 2, '墟纹斗篷弃刻痕牌获得 3 点临时护盾，抵消 1 点后剩 2 点');
    assert.strictEqual(b.hp, 4);
  });

  await test('巡刻者 AI 对战：1v1 / 2v2 正常结束', async () => {
    const chrono = HEROES.filter(h => h.civ === 'chrono');
    const singles = [[chrono[0], chrono[1]], [chrono[2], chrono[0]], [chrono[1], chrono[2]]];
    // 巡刻者只有 3 名武将：2v2 加一名马超补足第 4 席，避免同一名武将跨队重复导致双方都常驻静墟的测试假象。
    const doubles = [
      [chrono[0], chrono[1], chrono[2], HERO_BY_ID.machao],
      [chrono[2], chrono[0], chrono[1], HERO_BY_ID.machao],
      [chrono[1], chrono[2], chrono[0], HERO_BY_ID.machao]
    ];
    for (let i = 0; i < 6; i++) {
      const mode = i % 2 ? '2v2' : '1v1';
      const picks = mode === '2v2' ? doubles[i % 3] : singles[i % 3];
      const g = await simulateAIGame(mode, ['easy', 'normal', 'hard'][i % 3], picks);
      assert(g.winnerTeam === 'A' || g.winnerTeam === 'B');
    }
  });

  await test('自由评论：文字进入聊天/日志并限制冷却与长度', () => {
    const g = makeLordGame();
    const p = g.players[0];
    g.quickChat(p.id, { text: '这一手打得漂亮' });
    assert.strictEqual(g.chat.length, 1);
    assert.strictEqual(g.chat[0].text, '这一手打得漂亮');
    assert.strictEqual(g.chat[0].key, 'free');
    assert.strictEqual(g.chat[0].emoji, false);
    assert(g.log.some(l => l.type === 'chat' && l.actorId === p.id && l.message === '这一手打得漂亮'));
    assert.throws(() => g.quickChat(p.id, { text: '再补一句' }), /冷却/);
    assert.throws(() => g.quickChat(p.id, { text: '字'.repeat(121) }), /最多 120/);
    g.chatLastAt.set(p.id, 0);
    g.quickChat(p.id, { text: '😊', emoji: true });
    assert.strictEqual(g.chat[1].emoji, true);
    assert.strictEqual(g.chat.length, 2);
  });

  await test('主公模式：5 人身份分配、主公先手/体力与暗牌视图', () => {
    const picks = [HERO_BY_ID.zhudi, HERO_BY_ID.machao, HERO_BY_ID.wolong, HERO_BY_ID.anubis, HERO_BY_ID.ramesses];
    const g = new Game({ mode: 'lord', difficulty: 'normal', players: makePlayers(picks, 'lord', 'normal') });
    g.assignLordRoles();
    const counts = { lord: 0, loyalist: 0, rebel: 0, renegade: 0 };
    for (const p of g.players) counts[p.role]++;
    assert.deepStrictEqual(counts, { lord: 1, loyalist: 1, rebel: 2, renegade: 1 });
    const lord = g.players.find(p => p.role === 'lord');
    assert.strictEqual(lord.maxHp, HERO_BY_ID[lord.heroId].hp + 1, '主公应额外 +1 体力上限');
    assert.strictEqual(g.startingSeat, lord.seat, '主公应先手');
    const viewer = g.players.find(p => p.role !== 'lord');
    const view = g.getView(viewer.id);
    for (const original of g.players) {
      const vp = view.players.find(p => p.id === original.id);
      const visible = original.id === viewer.id || original.role === 'lord';
      assert.strictEqual(vp.role, visible ? original.role : null);
      assert.strictEqual(vp.team, visible ? original.team : null);
    }
    assert(view.players.filter(p => !p.role).length >= 3, '至少 3 名非主公角色的身份应为暗牌');
    assert.strictEqual(g.enemiesOf(viewer).length, 4, '身份局中可选目标不能按真实队伍过滤');
    assert.deepStrictEqual(g.alliesOf(viewer).map(p => p.id), [viewer.id], '身份局中友方增益只作用于自己，避免泄露暗牌');
  });

  await test('主公模式：身份胜负条件与击杀反贼/误杀忠臣奖惩', async () => {
    let g = makeLordGame();
    await g.eliminatePlayer(g.players[2], null, '测试');
    assert(!g.ended, '击杀一名反贼后仍有反贼/内奸时不应结束');
    await g.eliminatePlayer(g.players[3], null, '测试');
    await g.eliminatePlayer(g.players[4], null, '测试');
    assert(g.ended && g.winnerTeam === 'A', '主公方消灭反贼与内奸后获胜');

    g = makeLordGame();
    await g.eliminatePlayer(g.players[0], null, '测试');
    assert(g.ended && g.winnerTeam === 'B', '主公出局且非仅剩内奸时反贼获胜');

    g = makeLordGame();
    await g.eliminatePlayer(g.players[1], null, '测试');
    await g.eliminatePlayer(g.players[2], null, '测试');
    await g.eliminatePlayer(g.players[3], null, '测试');
    assert(!g.ended, '主公+内奸残局应继续');
    await g.eliminatePlayer(g.players[0], null, '测试');
    assert(g.ended && g.winnerTeam === 'C', '主公出局且仅剩内奸时内奸获胜');

    g = makeLordGame();
    const lord = g.players[0];
    lord.hand = [];
    lord.drawPile = [g.makeCard('dundazuoye'), g.makeCard('dundazuoye'), g.makeCard('dundazuoye')];
    await g.eliminatePlayer(g.players[2], lord, '测试');
    assert.strictEqual(lord.hand.length, 3, '击杀反贼应摸 3 张牌');
    assert(g.players[2].roleRevealed, '阵亡角色应揭示身份');
    assert(g.log.some(l => l.type === 'reveal' && l.actorId === g.players[2].id));
    lord.equips.weapon = g.makeCard('jiguangliannu');
    await g.eliminatePlayer(g.players[1], lord, '测试');
    assert.strictEqual(lord.hand.length, 0, '主公误杀忠臣后应弃掉所有手牌');
    assert.strictEqual(lord.equips.weapon, null, '主公误杀忠臣后应弃掉装备');
  });

  await test('弃牌阶段：可以返回出牌阶段（返回操作生效）', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    const p = g.players[0];
    p.isAI = false; p.hp = 1; g.turnSeat = p.seat;
    p.hand = [g.makeCard('dundazuoye'), g.makeCard('dundazuoye'), g.makeCard('dundazuoye')];
    const pending = g.discardPhase(p, true);
    assert.strictEqual(g.pending.kind, 'discard');
    assert.strictEqual(g.pending.allowBack, true);
    g.act(p.id, { type: 'discardBack' });
    assert.strictEqual(await pending, true);
    assert.strictEqual(p.hand.length, 3, '返回出牌阶段时不应弃牌');
    assert(!g.ended);
  });

  await test('选择牌：定位标注、返回出牌阶段与预选出牌', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.kelvren, HERO_BY_ID.machao], '1v1', 'normal') });
    const p = g.players[0], target = g.players[1];
    p.isAI = false;
    const shixi = g.makeCard('shixi'), handCard = g.makeCard('shici');
    p.hand = [shixi, handCard];
    let done = g.executePlayAction(p, { type: 'playCard', cardUid: shixi.uid });
    for (let i = 0; i < 100 && !g.pending; i++) await sleep(0);
    assert(g.pending && g.pending.kind === 'choose', '时息应先进入选择卡牌弹窗');
    assert(g.pending.options.some(o => o.value === 'back'), '选择卡牌弹窗应提供返回选项');
    const handOpt = g.pending.options.find(o => o.value === handCard.uid);
    assert(handOpt && /基础 · 攻击/.test(handOpt.label), '选牌弹窗应在卡名旁标注卡牌定位');
    g.act(p.id, { type: 'choose', choice: 'back' });
    await done;
    assert(p.hand.some(c => c.uid === shixi.uid), '返回出牌阶段时时息应仍在手牌中');
    assert.strictEqual(handCard.marks, 0, '返回时不应结算刻痕');

    done = g.executePlayAction(p, { type: 'playCard', cardUid: shixi.uid });
    for (let i = 0; i < 100 && !g.pending; i++) await sleep(0);
    assert(g.pending && g.pending.choiceType === 'shixiCard');
    g.act(p.id, { type: 'choose', choice: handCard.uid });
    await done;
    assert(!p.hand.some(c => c.uid === shixi.uid), '确认后时息应进入弃牌堆');
    assert.strictEqual(handCard.marks, 1, '预选牌应获得时息刻痕');
  });

  await test('大雾封锁：出牌时额外弃 1 张牌才能使用', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.akmonte], '1v1', 'normal') });
    const p = g.players[0], target = g.players[1];
    p.isAI = false; target.hand = [];
    const fog = g.makeCard('dawufengsuo');
    p.hand = [fog];
    assert(!g.getPlayActions(p).some(a => a.cardId === 'dawufengsuo'), '没有额外牌时不能使用大雾封锁');
    const extra = g.makeCard('shixi');
    p.hand.push(extra);
    assert(g.getPlayActions(p).some(a => a.cardId === 'dawufengsuo'), '有额外牌时应能使用大雾封锁');
    const done = g.executePlayAction(p, { type: 'playCard', cardUid: fog.uid, targetId: target.id });
    for (let i = 0; i < 100 && !g.pending; i++) await sleep(0);
    assert(g.pending && g.pending.choiceType === 'dawufengsuoCost', '大雾封锁出牌时应先选择额外弃牌');
    g.act(p.id, { type: 'choose', choice: extra.uid });
    await done;
    assert.strictEqual(p.hand.length, 0, '大雾封锁与额外弃牌都应离开手牌');
    assert(p.discard.some(c => c.uid === extra.uid), '额外弃牌应进入弃牌堆');
    assert(target.delayed.some(d => d.id === 'dawufengsuo'), '大雾封锁应放置到目标判定区');
  });

  await test('战斗互动：番茄/鸡蛋有本局统计与日志', () => {
    const g = makeLordGame();
    const a = g.players[0], b = g.players[1];
    g.throwItem(a.id, b.id, 'tomato');
    g.throwItem(b.id, a.id, 'egg');
    assert.strictEqual(a.stats.tomatoesThrown, 1);
    assert.strictEqual(b.stats.tomatoesReceived, 1);
    assert.strictEqual(b.stats.eggsThrown, 1);
    assert.strictEqual(a.stats.eggsReceived, 1);
    assert(g.log.some(l => l.type === 'interaction' && l.actorId === a.id && l.targetId === b.id && l.kind === 'tomato'));
    assert.throws(() => g.throwItem(a.id, a.id, 'tomato'), /不能向自己/);
  });

  await test('主公模式：历史条目包含内奸队伍与身份', () => {
    const result = {
      gameId: 'lord_history', mode: 'lord', winnerTeam: 'C', round: 5, startedAt: 1000, endedAt: 2000,
      teamA: [
        { id: 'p0', name: '主公', isAI: false, heroId: 'zhudi', civ: 'cn', team: 'A', role: 'lord', alive: true, stats: {} },
        { id: 'p1', name: '忠臣', isAI: true, heroId: 'machao', civ: 'cn', team: 'A', role: 'loyalist', alive: false, stats: {} }
      ],
      teamB: [
        { id: 'p2', name: '反贼甲', isAI: false, heroId: 'anubis', civ: 'eg', team: 'B', role: 'rebel', alive: false, stats: {} },
        { id: 'p3', name: '反贼乙', isAI: true, heroId: 'ramesses', civ: 'eg', team: 'B', role: 'rebel', alive: false, stats: {} }
      ],
      teamC: [{ id: 'p4', name: '内奸', isAI: false, heroId: 'watt', civ: 'ind', team: 'C', role: 'renegade', alive: true, stats: { tomatoesThrown: 2, eggsReceived: 1 } }]
    };
    const entry = buildHistoryEntry(result, result.teamC[0], { online: true });
    assert.strictEqual(entry.mode, 'lord');
    assert.strictEqual(entry.role, 'renegade');
    assert.strictEqual(entry.result, 'win');
    assert.strictEqual(entry.allies.length, 0);
    assert.strictEqual(entry.enemies.length, 4);
    assert.strictEqual(entry.stats.tomatoesThrown, 2);
    assert.strictEqual(entry.stats.eggsReceived, 1);
  });

  console.log('【AI 与完整对局】');
  await test('汐渊 AI 对战：1v1 / 2v2 正常结束', async () => {
    await simulateAIGame('1v1', 'normal', [HERO_BY_ID.lanxi, HERO_BY_ID.cangyan]);
    await simulateAIGame('2v2', 'normal', [HERO_BY_ID.jiaoge, HERO_BY_ID.lanxi, HERO_BY_ID.cangyan, HERO_BY_ID.watt]);
  });

  await test('AI 对战 5 人主公身份局正常结束', async () => {
    for (let i = 0; i < 3; i++) {
      const picks = [...HEROES.keys()].sort(() => Math.random() - 0.5).slice(0, 5).map(x => HEROES[x]);
      const g = await simulateAIGame('lord', ['easy', 'normal', 'hard'][i], picks);
      assert(g.ended, '5 人身份局应正常结束');
      assert(['A', 'B', 'C'].includes(g.winnerTeam), '应有主公方/反贼/内奸之一获胜');
    }
  });
  await test('AI 对战 12 局（1v1 / 2v2）全部正常结束', async () => {
    for (let i = 0; i < 12; i++) {
      const mode = i % 3 === 2 ? '2v2' : '1v1';
      const diff = ['easy', 'normal', 'hard'][i % 3];
      const n = mode === '2v2' ? 4 : 2;
      const picks = [...HEROES.keys()].sort(() => Math.random() - 0.5).slice(0, n).map(x => HEROES[x]);
      const g = await simulateAIGame(mode, diff, picks);
      assert(g.winnerTeam === 'A' || g.winnerTeam === 'B');
    }
  });
  await test('所有决策都经过 act/校验的完整对局 8 局', async () => {
    for (let i = 0; i < 8; i++) {
      const mode = i % 2 === 0 ? '1v1' : '2v2';
      const diff = ['easy', 'normal', 'hard'][i % 3];
      const n = mode === '2v2' ? 4 : 2;
      const picks = [...HEROES.keys()].sort(() => Math.random() - 0.5).slice(0, n).map(x => HEROES[x]);
      const { g } = await simulateHumanPendingGame(mode, diff, picks);
      assert(g.ended);
    }
  });

  await test('身份局：自定义身份配比与可变人数', () => {
    const picks = HEROES.slice(0, 7);
    const players = makePlayers(picks, 'lord', 'normal');
    const roleList = ['lord', 'loyalist', 'loyalist', 'rebel', 'rebel', 'rebel', 'renegade'];
    const g = new Game({ mode: 'lord', players, roleList });
    g.assignLordRoles();
    const counts = {};
    for (const p of g.players) counts[p.role] = (counts[p.role] || 0) + 1;
    assert.deepStrictEqual(counts, { lord: 1, loyalist: 2, rebel: 3, renegade: 1 });
    const lord = g.players.find(p => p.role === 'lord');
    assert.strictEqual(g.startingSeat, lord.seat);
    assert.strictEqual(lord.maxHp, HERO_BY_ID[lord.heroId].hp + 1);
    const noRenegade = new Game({ mode: 'lord', players: makePlayers(HEROES.slice(0, 4), 'lord', 'normal'), roleList: ['lord', 'loyalist', 'rebel', 'rebel'] });
    noRenegade.assignLordRoles();
    assert.strictEqual(noRenegade.players.filter(p => p.role === 'renegade').length, 0);
  });

  await test('卡组：预设收藏、保存校验与自定义牌堆', () => {
    const user = { username: 'decktest', stats: { wins: 0 } };
    normalizeDecks(user);
    assert.strictEqual(user.decks.length, STARTER_DECKS.length);
    assert(user.decks.some(d => d.name === '潮汐套'));
    assert(user.decks.some(d => d.name === '镜像控制套'));
    assert(user.decks.some(d => d.name === '快攻爆发套'));
    assert(user.decks.some(d => d.name === '时墟套'), '新账号应获得巡刻者时墟套预设');
    const chronoPreset = STARTER_DECKS.find(d => d.id === 'pre_chrono_time');
    assert(chronoPreset, '应存在巡刻者时墟套预设');
    assert.strictEqual(validateDeckCards('chrono', chronoPreset.cards).reduce((sum, [, n]) => sum + n, 0), 35);
    const cnMirror = STARTER_DECKS.find(d => d.id === 'pre_cn_mirror');
    assert.strictEqual(validateDeckCards('cn', cnMirror.cards).reduce((sum, [, n]) => sum + n, 0), 35);
    assert.strictEqual(WEAPON_CAP, 2);
    const weaponTotal = deck => (deck.cards || []).reduce((sum, [id, n]) => sum + (isWeaponCard(CARD_BY_ID[id]) ? n : 0), 0);
    for (const d of STARTER_DECKS) assert(weaponTotal(d) <= WEAPON_CAP, '预设卡组的武器牌超过上限：' + d.name);
    for (const d of STARTER_DECKS) assert.strictEqual(validateDeckCards(d.civ, d.cards).reduce((sum, [, n]) => sum + n, 0), 35, '预设卡组应符合新组牌规则：' + d.name);
    for (const civ of ['cn', 'eg', 'ind', 'tide', 'chrono', 'ember']) assert.strictEqual(validateDeckCards(civ, CATALOG.decks[civ]).reduce((sum, [, n]) => sum + n, 0), 35, '默认卡组应符合新组牌规则：' + civ);
    assert.strictEqual(weaponTotal(STARTER_DECKS.find(d => d.id === 'pre_cn_rush')), 2);
    const oldRushCards = [
      ['pozhensuo', 6], ['jiguangliannu', 4], ['jiedongfeng', 1], ['liaoyuandongfeng', 1],
      ['yinghuoshouxin', 1], ['taijibu', 4], ['shennongdan', 3], ['muniuliuma', 2],
      ['xueshi', 2], ['sinan', 2], ['muyuan', 2], ['yinyangdaoxuan', 1],
      ['taijinizhuan', 2], ['wanwubuqin', 4]
    ];
    assert.throws(() => validateDeckCards('cn', oldRushCards), /机关连弩.*最多只能放 2 张/);
    const oldPresetUser = {
      username: 'oldpreset',
      decks: [{ id: 'pre_cn_rush', name: '快攻爆发套', civ: 'cn', heroId: 'machao', cards: oldRushCards, preset: true, createdAt: 1, updatedAt: 1 }]
    };
    normalizeDecks(oldPresetUser);
    assert.strictEqual(oldPresetUser.decks.length, 2);
    assert(oldPresetUser.decks.some(d => d.id === 'pre_chrono_time'), '旧存档应补入新的时墟套预设');
    assert.strictEqual(weaponTotal(oldPresetUser.decks[0]), 2, '旧预设应在读档时迁移到武器上限 2 张');
    assert.strictEqual(oldPresetUser.decks[0].preset, true);
    const v5User = {
      username: 'v5user', decksRevision: 5,
      decks: [{ id: 'pre_cn_rush', name: '快攻爆发套', civ: 'cn', heroId: 'machao', cards: oldRushCards, preset: true, createdAt: 1, updatedAt: 1 }]
    };
    normalizeDecks(v5User);
    assert.strictEqual(v5User.decksRevision, 6);
    assert(v5User.decks.some(d => d.id === 'pre_cn_rush'), 'v5 账号已有预设应保留并更新');
    assert(!v5User.decks.some(d => d.id === 'pre_chrono_time'), 'v5 账号已删掉的时墟套不应在 v6 重复补发');
    assert.strictEqual(validateDeckCards('cn', v5User.decks.find(d => d.id === 'pre_cn_rush').cards).reduce((sum, [, n]) => sum + n, 0), 35);
    const repairedUser = {
      username: 'repairpreset',
      decks: STARTER_DECKS.filter(d => d.id !== 'pre_cn_rush').map(d => ({
        ...d, cards: d.cards.map(pair => pair.slice()), preset: true, createdAt: 1, updatedAt: 1
      }))
    };
    normalizeDecks(repairedUser);
    const restoredRush = repairedUser.decks.find(d => d.id === 'pre_cn_rush');
    assert(restoredRush, '旧存档缺少的快攻爆发套应被补回');
    assert.strictEqual(weaponTotal(restoredRush), 2);
    assert.strictEqual(restoredRush.preset, true);
    const testSecondWeaponId = '__test_second_weapon';
    CARD_BY_ID[testSecondWeaponId] = {
      id: testSecondWeaponId, name: '测试副武器', civ: 'cn', kind: 'equip', slot: 'weapon',
      typeLabel: '装备 · 武器', count: 0, deckable: true, maxCopies: 2, desc: '测试用武器。'
    };
    try {
      const twoWeaponTypes = cnMirror.cards.filter(([id]) => id !== 'shennongdan').concat([[testSecondWeaponId, 2]]);
      assert.throws(() => validateDeckCards('cn', twoWeaponTypes), /武器牌总数最多 2 张/);
    } finally {
      delete CARD_BY_ID[testSecondWeaponId];
    }
    assert.strictEqual(RESOURCE_CAP, 2);
    for (const c of CARDS.filter(c => isResourceCard(c))) assert(deckMaxCopies(c) <= RESOURCE_CAP, '资源牌上限应为 2 张：' + c.id);
    assert.throws(() => validateDeckCards('cn', [['xueshi', 3]]), /最多只能放 2 张/);
    const legacyResourceUser = {
      username: 'legacyresources',
      decksRevision: 2,
      decks: [{
        id: 'dk_legacy_res', name: '侯爷', civ: 'ind', heroId: null, preset: false, createdAt: 1, updatedAt: 1,
        cards: [
          ['bagongtinggong', 4], ['dawufengsuo', 4], ['dundazuoye', 4], ['fanbudangban', 5],
          ['gaoyaxiefang', 3], ['gongchangmaoyan', 4], ['maizhoubuji', 4], ['wanwubuqin', 2],
          ['zhengqitiaosu', 4], ['zhutiebanjia', 1]
        ]
      }]
    };
    normalizeDecks(legacyResourceUser);
    const repairedResourceDeck = legacyResourceUser.decks.find(d => d.id === 'dk_legacy_res');
    assert(repairedResourceDeck, '旧自定义卡组不应因旧规则不兼容被静默删除');
    assert.strictEqual(repairedResourceDeck.needsFix, true, '不符合新规则的旧自定义卡组应保留并标记待调整');
    assert.strictEqual(repairedResourceDeck.cards.reduce((sum, [, n]) => sum + n, 0), 35, '旧卡组保留原始可识别牌张');
    assert(repairedResourceDeck.cards.some(([id]) => id === 'gaoyaxiefang'), '旧卡组中的资源牌应保留，等待玩家调整');
    assert.throws(() => validateDeckCards('ind', repairedResourceDeck.cards), /最多只能放 \d+ 张/, '保留的旧卡组仍需满足新规则');
    assert.throws(() => resolveDeckForGame(legacyResourceUser, 'dk_legacy_res', 'ind'), /不符合最新的组牌规则/, '未调整的旧卡组不能直接用于开局');
    assert.throws(() => validateDeckCards('cn', [['pozhensuo', 4]]), /正好 35 张/);
    assert.throws(() => validateDeckCards('cn', [['mummy', 1]]), /不能用于这套文明卡组/);
    const cnNewDeck = STARTER_DECKS.find(d => d.id === 'pre_cn_rush').cards;
    assert.strictEqual(validateDeckCards('cn', cnNewDeck).reduce((sum, [, n]) => sum + n, 0), 35);
    assert(deckPoolForCiv('cn').some(c => c.id === 'tieqichongzhen'));
    assert(deckPoolForCiv('cn').some(c => c.id === 'chuniwuqi'), '通用牌【别想要了】应进入所有文明的卡组池');
    assert(!deckPoolForCiv('cn').some(c => c.id === 'wangzhezhisheng'), '卡池不能混入其他阵容的新卡');
    const crossCiv = cnNewDeck.map(([id, n]) => [id === 'tieqichongzhen' ? 'wangzhezhisheng' : id, n]);
    assert.throws(() => validateDeckCards('cn', crossCiv), /不能用于这套文明卡组/);
    const saved = saveDeck(user, { name: '测试卡组', civ: 'cn', cards: cnMirror.cards });
    assert.strictEqual(saved.name, '测试卡组');
    assert.throws(() => saveDeck(user, { name: '测试卡组', civ: 'cn', cards: cnMirror.cards }), /已有同名卡组/);
    const picks = [HERO_BY_ID.machao, HERO_BY_ID.ramesses];
    const players = makePlayers(picks, '1v1', 'normal');
    players[0].deck = saved.cards;
    const g = new Game({ mode: '1v1', players });
    g._buildDeck(g.players[0]);
    assert.strictEqual(g.players[0].drawPile.length, 35);
    assert.strictEqual(g.players[0].drawPile.filter(c => c.id === 'wanwubuqin').length, 2);
    assert.strictEqual(g.players[0].drawPile.filter(c => c.id === 'chuniwuqi').length, 2);
    const newPlayers = makePlayers(picks, '1v1', 'normal');
    newPlayers[0].deck = cnNewDeck;
    const newGame = new Game({ mode: '1v1', players: newPlayers });
    newGame._buildDeck(newGame.players[0]);
    assert.strictEqual(newGame.players[0].drawPile.length, 35);
    assert.strictEqual(newGame.players[0].drawPile.filter(c => c.id === 'tieqichongzhen').length, 1);
  });

  await test('卡组：装备 / 计谋 / 事件 / 通用上限与所有卡组配额校验', () => {
    const byId = id => STARTER_DECKS.find(d => d.id === id);
    const cnMirror = byId('pre_cn_mirror').cards;
    const cnRush = byId('pre_cn_rush').cards;
    const chrono = byId('pre_chrono_time').cards;
    const mutate = (cards, changes) => {
      const m = new Map(cards.map(([id, n]) => [id, n]));
      for (const [id, delta] of Object.entries(changes)) {
        const n = (m.get(id) || 0) + delta;
        if (n > 0) m.set(id, n); else m.delete(id);
      }
      return [...m.entries()];
    };
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.yinyangjing), 2, '每张装备最多 2 张');
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.weiweijiuzhao), 3, '每张计谋最多 3 张');
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.liaoyuandongfeng), 3, '每张事件最多 3 张');
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.xueshi), 2, '每张资源最多 2 张');
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.wanwubuqin), 3, '每张通用最多 3 张');
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.chuniwuqi), 3, '通用计谋同样受 3 张上限');
    assert.strictEqual(deckMaxCopies(CARD_BY_ID.pozhensuo), 6, '攻击牌沿用原数量上限');
    for (const [id, count, re] of [
      ['yinyangjing', 3, /最多只能放 2 张/],
      ['weiweijiuzhao', 4, /最多只能放 3 张/],
      ['liaoyuandongfeng', 4, /最多只能放 3 张/],
      ['wanwubuqin', 4, /最多只能放 3 张/]
    ]) assert.throws(() => validateDeckCards('cn', [[id, count]]), re, `数量上限应拦截 ${id}`);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { pozhensuo: -1, liaoyuandongfeng: 1 })), /攻击牌总计至少需要 4 张/);
    assert.throws(() => validateDeckCards('cn', mutate(cnRush, { taijibu: -1, liaoyuandongfeng: 1 })), /防御牌总计至少需要 4 张/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { shennongdan: -2, weiweijiuzhao: 1, liaoyuandongfeng: 1 })), /恢复牌总计至少需要 3 张/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { chuniwuqi: -2, jiedongfeng: 2 })), /计谋牌必须恰好选择 3 种/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { weiweijiuzhao: -1, liaoyuandongfeng: 1 })), /计谋牌【围魏救赵】至少需要 2 张/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { taijinizhuan: -1, yinghuoshouxin: 1 })), /事件牌必须恰好选择 3 种/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { yinyangjing: -1, pozhensuo: 1 })), /装备牌【阴阳镜】至少需要带 1 张/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { chuniwuqi: -2, pozhensuo: 2 })), /通用牌【别想要了】必须至少带 1 张/);
    assert.throws(() => validateDeckCards('cn', mutate(cnMirror, { wanwubuqin: 1, taijinizhuan: -1 })), /通用牌总计最多 4 张/);
    assert.throws(() => validateDeckCards('chrono', mutate(chrono, { shixi: -1, shijihui: 1 })), /资源牌必须恰好选择 2 种/);
  });

  await test('可选牌：30 张均已加入卡池，其中 28 张可直接进入出牌动作', () => {
    const groups = {
      cn: [HERO_BY_ID.zhudi, HERO_BY_ID.ramesses, ['tieqichongzhen', 'bazhentu', 'beipingjunling', 'fanjianji', 'qingxinling']],
      eg: [HERO_BY_ID.anubis, HERO_BY_ID.zhudi, ['wangzhezhisheng', 'falaozhaoling', 'yueshenyushi', 'laishixianji', 'shiguanchenmian', 'wangzhexingjun', 'jingzuixiang']],
      ind: [HERO_BY_ID.akmonte, HERO_BY_ID.zhudi, ['zhengqitiaosu', 'liushuizuoye', 'guidaotujin', 'liushuixian', 'meiyanbiri', 'fangqimen']],
      tide: [HERO_BY_ID.lanxi, HERO_BY_ID.zhudi, ['chaoxigongming', 'jiaoshibaolei', 'jinggehuiqi', 'shenyuanhuixiang', 'tuichaoqingsha']],
      chrono: [HERO_BY_ID.kelvren, HERO_BY_ID.zhudi, ['kehengongzhen', 'shijihui', 'kehenboli', 'jingzhilaolong', 'huike']]
    };
    for (const [civ, [hero, other, ids]] of Object.entries(groups)) {
      const g = new Game({ mode: '1v1', players: makePlayers([hero, other], '1v1', 'normal') });
      const a = g.players[0];
      a.hand = ids.map(id => g.makeCard(id));
      a.hand.push(g.makeCard('taijibu'));
      if (civ === 'eg') a.minions.push({ id: 'test-mummy' });
      if (civ === 'chrono') { const marked = g.makeCard('shici'); marked.marks = 1; a.hand.push(marked); }
      // 1.60 解控牌：给测试角色同时准备费用、可移除状态和判定位，验证五张都可进入出牌动作。
      a.resource = 2; a.tideMarks = 1;
      a.playLimitNext = 2;
      a.delayed.push({ uid: g.nextUid(), id: 'tianping', ownerId: other.id, ephemeral: true });
      a.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu')];
      const actions = g.getPlayActions(a);
      for (const id of ids) assert(actions.some(x => x.cardId === id), `缺少可选牌的出牌动作：${civ} ${id}`);
    }
  });

  await test('可选新卡：铁骑冲锋、八阵图与轨道突进', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses], '1v1', 'normal') });
    let [a, b] = g.players;
    a.hand = []; b.hand = []; b.maxHp = 12; b.hp = 12; b.armor = 0;
    a.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('tieqichongzhen'), b.id, {});
    assert.strictEqual(b.hp, 11, '铁骑冲锋造成 1 点伤害');
    assert.strictEqual(a.hand.length, 1, '目标无护甲时铁骑冲锋摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; b.maxHp = 12; b.hp = 12; b.armor = 1;
    a.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('tieqichongzhen'), b.id, {});
    assert.strictEqual(b.armor, 0);
    assert.strictEqual(b.hp, 12, '1 点护甲会抵消铁骑冲锋的 1 点伤害');
    assert.strictEqual(a.hand.length, 0, '目标有护甲时铁骑冲锋不摸牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = [];
    a.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('bazhentu'), null, {});
    assert.strictEqual(a.hand.length, 1, '八阵图观牌后应摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.ramesses], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; a.drawPile = [g.makeCard('taijibu')];
    const rangeBefore = g.attackRangeOf(a);
    await g.useCardInstance(a, g.makeCard('guidaotujin'), null, {});
    assert.strictEqual(g.attackRangeOf(a), rangeBefore + 1, '轨道突进应令到下一回合开始为止攻击距离 +1');
    assert.strictEqual(a.hand.length, 1, '轨道突进应摸 1 张牌');
  });

  await test('可选新卡：资源、事件与亡者之秤', async () => {
    for (const [hero, cardId] of [
      [HERO_BY_ID.thoth, 'yueshenyushi'], [HERO_BY_ID.akmonte, 'zhengqitiaosu'], [HERO_BY_ID.cangyan, 'jinggehuiqi']
    ]) {
      const g = new Game({ mode: '1v1', players: makePlayers([hero, HERO_BY_ID.zhudi], '1v1', 'normal') });
      const [a, b] = g.players;
      a.hand = []; b.hand = []; a.resource = 0; a.drawPile = [g.makeCard('taijibu')];
      await g.useCardInstance(a, g.makeCard(cardId), null, {});
      assert.strictEqual(a.resource, 1, cardId + ' 应获得 1 点资源');
      assert.strictEqual(a.hand.length, 1, cardId + ' 应摸 1 张牌');
    }

    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.anubis, HERO_BY_ID.zhudi], '1v1', 'normal') });
    let [a, b] = g.players;
    a.hand = []; b.hand = []; b.maxHp = 12; b.hp = 12;
    await g.useCardInstance(a, g.makeCard('wangzhezhisheng'), b.id, {});
    assert.strictEqual(b.hp, 11, '亡者之秤应让无手牌目标失去 1 点体力');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.thoth, HERO_BY_ID.ramesses], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; a.resource = 0; b.resource = 0;
    g.summonMummies(a, 1, '测试'); a.drawPile = [g.makeCard('taijibu')]; b.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('falaozhaoling'), null, {});
    assert.strictEqual(a.resource, 1, '法老诏令在有木乃伊时应获得 1 点祭祀值');
    assert.strictEqual(a.hand.length, 1);
    assert.strictEqual(b.hand.length, 1);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.wolong], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; a.resource = 0; b.resource = 0; a.hp = a.maxHp - 1;
    a.drawPile = [g.makeCard('taijibu')]; b.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('beipingjunling'), null, {});
    assert.strictEqual(a.resource, 1, '北平军令在已受伤时应获得 1 枚机括');
    assert.strictEqual(a.hand.length, 1);
    assert.strictEqual(b.hand.length, 1);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.stephenson], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; a.resource = 0; b.resource = 0;
    g.makeSummon(a, 'ballista'); a.drawPile = [g.makeCard('taijibu')]; b.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('liushuizuoye'), null, {});
    assert.strictEqual(a.resource, 1, '流水作业应让工业角色获得 1 点蒸汽');
    assert.strictEqual(b.resource, 1);
    assert.strictEqual(a.hand.length, 1, '拥有机械造物的工业角色应摸 1 张牌');
    assert.strictEqual(b.hand.length, 0, '没有机械造物的工业角色不摸牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.cangyan], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; g.global.tide = 'high'; a.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('chaoxigongming'), null, {});
    assert.strictEqual(g.global.tide, 'low', '潮汐共鸣应进入退潮');
    assert.strictEqual(a.hand.length, 1);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.cangyan], '1v1', 'normal') });
    [a, b] = g.players;
    a.hand = []; b.hand = []; a.armor = 0; b.armor = 0; g.global.tide = 'low'; a.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('jiaoshibaolei'), null, {});
    assert.strictEqual(a.armor, 1, '礁石壁垒应让汐渊角色获得 1 点护甲');
    assert.strictEqual(b.armor, 1);
    assert.strictEqual(a.hand.length, 1, '退潮时使用礁石壁垒应摸 1 张牌');
  });

  await test('通用牌：别想要了可弃置敌人的任意一件装备', async () => {
    const g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.akmonte], '1v1', 'normal') });
    const [a, b] = g.players;
    a.hand = [g.makeCard('chuniwuqi')]; b.hand = [];
    assert.strictEqual(CARD_BY_ID.chuniwuqi.civ, 'universal');
    assert.strictEqual(CARD_BY_ID.chuniwuqi.name, '别想要了');
    assert(!g.getPlayActions(a).some(x => x.cardId === 'chuniwuqi'), '敌人没有装备时不能使用别想要了');
    b.equips.armor = g.makeCard('zhutiebanjia');
    assert(g.getPlayActions(a).some(x => x.cardId === 'chuniwuqi'), '敌人只有护甲时也应可使用别想要了');
    await g.useCardInstance(a, g.makeCard('chuniwuqi'), b.id, {});
    assert.strictEqual(b.equips.armor, null, '别想要了应能弃置敌人的护甲');
    assert(b.discard.some(c => c.id === 'zhutiebanjia'), '被弃置的护甲应进入弃牌堆');
  });

  await test('一击击败满血角色：引擎记录 fullHpKills', async () => {
    const g = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    const [a, b] = g.players;
    b.maxHp = 4; b.hp = 4; b.hand = []; b.armor = 0; b.shield = 0; b.tempShield = 0; b.summons = [];
    await g.dealDamage(a, b, 4, {});
    assert.strictEqual(a.stats.fullHpKills, 1, '满体力目标被一次伤害击败时应记录 fullHpKills');
    const h = new Game({ mode: '1v1', difficulty: 'normal', players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.ramesses], '1v1', 'normal') });
    const [x, y] = h.players;
    y.hp = 2; y.hand = []; y.armor = 0; y.shield = 0; y.tempShield = 0; y.summons = [];
    await h.dealDamage(x, y, 1, {});
    assert.strictEqual(x.stats.fullHpKills || 0, 0, '非满体力目标不应计入 fullHpKills');
  });

  await test('星级评价、六阵营大师、身份局与高难成就', () => {
    assert.strictEqual(ACHIEVEMENTS.length, 17, '1.91 新增余烬大师成就');
    const winResult = { mode: 'lord', winnerTeam: 'A', round: 5 };
    const winMe = { team: 'A', alive: true, hp: 10, maxHp: 10, role: 'renegade', stats: { damageTaken: 0, fullHpKills: 1, damageDealt: 20, healing: 10 } };
    const stars = computeMatchStars(winResult, winMe);
    assert.strictEqual(stars.stars, 3);
    const lossStars = computeMatchStars({ mode: '1v1', winnerTeam: 'B', round: 12 }, { team: 'A', alive: false, hp: 0, maxHp: 5, stats: { damageTaken: 8 } });
    assert.strictEqual(lossStars.stars, 1);
    const user = {
      achievements: {}, cosmetics: { frame: null, followerSkin: null },
      byCiv: { cn: { wins: 10 }, eg: { wins: 9 }, ind: { wins: 10 }, tide: { wins: 10 }, chrono: { wins: 10 }, ember: { wins: 10 } }
    };
    const entry = {};
    const unlocked = unlockAchievements(user, winResult, winMe, entry, { gauntletCleared: true });
    for (const id of ['cn_master', 'ind_master', 'tide_master', 'chrono_master', 'ember_master', 'one_hit_win', 'damage_20', 'heal_10', 'renegade_win', 'no_damage_win', 'fast_win', 'gauntlet_clear']) assert(unlocked.includes(id), '应解锁成就：' + id);
    assert(!unlocked.includes('eg_master'), '9 胜不应解锁 10 胜大师成就');
    assert(!unlocked.includes('spire_clear'), '普通正式对局不应解锁时隙尖塔成就');
    for (const [role, id, team, winnerTeam] of [
      ['lord', 'lord_win', 'A', 'A'], ['loyalist', 'loyalist_win', 'A', 'A'],
      ['rebel', 'rebel_win', 'B', 'B'], ['renegade', 'renegade_win', 'C', 'C']
    ]) {
      const roleUser = { achievements: {}, cosmetics: { frame: null, followerSkin: null }, byCiv: {} };
      const identity = unlockAchievements(roleUser, { mode: 'lord', winnerTeam, round: 5 }, { ...winMe, role, team, stats: {} }, {}, {});
      assert(identity.includes(id), `应解锁身份局成就：${id}`);
      for (const other of ['lord_win', 'loyalist_win', 'rebel_win', 'renegade_win']) {
        if (other !== id) assert(!identity.includes(other), `以 ${role} 获胜不应解锁其他身份成就：${other}`);
      }
      assert.strictEqual(roleUser.achievements[id] > 0, true, `${id} 应写入账号成就`);
    }
    assert.strictEqual(unlockAchievements({ achievements: {}, cosmetics: { frame: null, followerSkin: null }, byCiv: {} }, { mode: 'lord', winnerTeam: 'B', round: 5 }, { ...winMe, role: 'lord', team: 'A', stats: {} }, {}, {}).includes('lord_win'), false, '主公方落败不应解锁主公成就');
    assert.strictEqual(user.cosmetics.frame, 'cn_dragon', '按成就顺序首次领取的卡框');
    assert.strictEqual(user.cosmetics.followerSkin, 'ember');
    assert.strictEqual(progressOf(user, 'cn_master'), 10);
    assert.strictEqual(progressOf(user, 'eg_master'), 9);
    assert.strictEqual(progressOf(user, 'tide_master'), 10);
    const noFullHp = {
      achievements: {}, cosmetics: { frame: null, followerSkin: null }, byCiv: {}
    };
    const noFullUnlocked = unlockAchievements(noFullHp, winResult, { ...winMe, stats: { ...winMe.stats, fullHpKills: 0, maxHit: 99 } }, {}, {});
    assert(!noFullUnlocked.includes('one_hit_win'), '仅 maxHit 很高但没有击败满血角色时不应解锁一击致命');
    const lowerResult = unlockAchievements({ achievements: {}, cosmetics: { frame: null, followerSkin: null }, byCiv: {} }, winResult, { ...winMe, stats: { ...winMe.stats, fullHpKills: 1, damageDealt: 19, healing: 9 } }, {}, {});
    assert(!lowerResult.includes('damage_20') && !lowerResult.includes('heal_10'), '伤害 19 / 治疗 9 不应解锁');
    for (const a of ACHIEVEMENTS) {
      if (!a.reward) continue; // 1.86：尖塔通关成就的奖励是随从通关徽章与次数，不是外观皮肤
      const pool = a.reward.kind === 'frame' ? COSMETICS.frames : COSMETICS.followerSkins;
      assert(pool.some(item => item.id === a.reward.id), `成就奖励应有对应皮肤预览：${a.reward.id}`);
    }
    for (const [kind, list] of [['frame', COSMETICS.frames], ['followerSkin', COSMETICS.followerSkins]]) {
      for (const item of list) assert(ACHIEVEMENTS.some(a => a.reward && a.reward.kind === kind && a.reward.id === item.id), `皮肤预览应有解锁来源：${item.id}`);
    }
    assert.throws(() => equipCosmetic(user, 'frame', 'missing'), /还没有解锁/);
    equipCosmetic(user, 'followerSkin', 'jade');
    assert.strictEqual(user.cosmetics.followerSkin, 'jade');
    equipCosmetic(user, 'frame', null);
    assert.strictEqual(user.cosmetics.frame, null);
  });

  await test('新计谋牌：石棺沉眠、亡者行军与反间计', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.machao], '1v1', 'hard') });
    let [a, b] = g.players;
    a.hand = [g.makeCard('shiguanchenmian'), g.makeCard('taijibu')];
    b.hand = []; b.maxHp = 12; b.hp = 12;
    const act = g.getPlayActions(a).find(x => x.cardId === 'shiguanchenmian');
    assert(act, '石棺沉眠应在满足弃牌费用时可用');
    await g.executePlayAction(a, { type: 'playCard', cardUid: act.cardUid, targetId: b.id });
    assert(b.delayed.some(d => d.id === 'shiguanchenmian'), '石棺沉眠应进入目标判定区');
    assert.strictEqual(a.hand.length, 0, '石棺沉眠应额外弃置一张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    b.hand = []; b.maxHp = 12; b.hp = 12; b.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    b.delayed.push({ uid: 'test-coffin', id: 'shiguanchenmian', ownerId: a.id, card: g.makeCard('shiguanchenmian') });
    g.turnSeat = b.seat;
    await g.playTurn(b);
    assert(!g.log.some(l => l.type === 'draw' && l.actorId === b.id && l.reason === '摸牌阶段'), '石棺沉眠应让下个摸牌阶段少摸 2 张（基础 2 张归零）');
    assert(g.log.some(l => l.cardId === 'shiguanchenmian' && l.type === 'debuff'), '石棺沉眠应记录少摸牌效果');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    g.summonMummies(a, 1, '测试');
    a.hand = [g.makeCard('wangzhexingjun')];
    await g.executePlayAction(a, { type: 'playCard', cardUid: a.hand[0].uid, targetId: null });
    assert.strictEqual(a.minions.length, 2, '亡者行军献祭 1 个木乃伊后应召唤 2 个');
    assert.strictEqual(a.resource, 0, '有木乃伊可献祭时不应消耗祭祀值');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    a.resource = 2; a.minions = [];
    assert(g.getPlayActions(a).some(x => x.cardId === 'wangzhexingjun') === false, '没有木乃伊与 2 点祭祀值时不应生成亡者行军动作');
    a.hand = [g.makeCard('wangzhexingjun')];
    const wz = g.getPlayActions(a).find(x => x.cardId === 'wangzhexingjun');
    await g.executePlayAction(a, { type: 'playCard', cardUid: wz.cardUid, targetId: null });
    assert.strictEqual(a.minions.length, 1, '无木乃伊时改为消耗 2 点祭祀值召唤 1 个');
    assert.strictEqual(a.resource, 0);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    a.hand = [g.makeCard('fanjianji')];
    b.hand = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    a.maxHp = 12; a.hp = 12; b.maxHp = 12; b.hp = 12;
    await g.executePlayAction(a, { type: 'playCard', cardUid: a.hand[0].uid, targetId: b.id });
    assert.strictEqual(b.hp, 12, '反间计中交出牌的一方不应受伤');
    assert.strictEqual(a.hp, 11, '反间计中手牌不足的一方应受到 1 点伤害');
    assert.strictEqual(b.hand.length, 2, '反间计应把 1 张手牌交给对方');
    assert.strictEqual(a.hand.length, 1, '反间计应把 1 张手牌交给对方');
  });

  await test('新计谋牌：声东击西、潜潮、流水线与煤烟蔽日', async () => {
    let g = new Game({ mode: '2v2', players: makePlayers([HERO_BY_ID.ramesses, HERO_BY_ID.anubis, HERO_BY_ID.thoth, HERO_BY_ID.machao], '2v2', 'hard') });
    const p = g.players;
    p[2].maxHp = 12; p[2].hp = 12; p[3].maxHp = 12; p[3].hp = 12;
    p[0].hand = [g.makeCard('pozhensuo'), g.makeCard('shengdongjixi')];
    await g.executePlayAction(p[0], { type: 'playCard', cardUid: p[0].hand[0].uid, targetId: p[3].id });
    assert.strictEqual(p[3].hp, 10, '声东击西不应影响原攻击目标的结算（破阵槊作为首张牌伤害 2）');
    assert.strictEqual(p[2].hp, 10, '声东击西应让攻击额外指定一名目标');
    assert(g.log.some(l => l.cardId === 'shengdongjixi' && l.text.includes('追加目标')));

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.ramesses, HERO_BY_ID.zhudi], '1v1', 'hard') });
    let [a, b] = g.players;
    a.hand = [g.makeCard('langji')]; b.hand = [g.makeCard('qianchao')];
    b.drawPile = [g.makeCard('taijibu')];
    a.maxHp = 12; a.hp = 12; b.maxHp = 12; b.hp = 12;
    g.global.tide = 'low';
    await g.executePlayAction(a, { type: 'playCard', cardUid: a.hand[0].uid, targetId: b.id });
    assert.strictEqual(b.hp, 12, '潜潮应抵消攻击');
    assert.strictEqual(a.hp, 11, '潜潮应把 1 点伤害反弹给攻击者');
    assert.strictEqual(b.hand.length, 1, '退潮时潜潮应额外摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    g.makeSummon(a, 'ballista'); g.makeSummon(a, 'spinner');
    a.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('liushuixian'), null, {});
    await g.triggerLiushuixian(a);
    assert.strictEqual(a.hand.length, 2, '流水线有召唤物时应最多摸 2 张牌');
    assert(!a.buffs.some(x => x.stat === 'liushuixianNext'));

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    a.drawPile = [g.makeCard('taijibu')];
    await g.useCardInstance(a, g.makeCard('liushuixian'), null, {});
    await g.triggerLiushuixian(a);
    assert.strictEqual(a.resource, 1, '流水线没有召唤物时改为获得 1 点蒸汽');
    assert.strictEqual(a.hand.length, 1, '流水线没有召唤物时改为摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.akmonte, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    await g.useCardInstance(a, g.makeCard('meiyanbiri'), null, {});
    assert(g.summonBlocked(b), '煤烟蔽日应封锁敌方召唤，直到你的下个回合开始');
    assert(!g.summonBlocked(a), '煤烟蔽日不应封锁使用者自己的召唤');
    assert(!g.summonEffectsSuppressed(), '煤烟蔽日不再压制场上已有召唤物的效果');
    assert.strictEqual(g.summonMummies(b, 1, '煤烟蔽日'), 0);
    assert.strictEqual(g.summonMachine(b, 'ballista', '煤烟蔽日'), null);
    g.removeExpiredBuffs(a.seat);
    assert(!g.summonBlocked(b), '煤烟蔽日的召唤封锁应在使用者的下个回合开始解除');
  });

  await test('新计谋牌：刻痕剥离、静滞牢笼与深渊回响', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.kelvren, HERO_BY_ID.ramesses], '1v1', 'hard') });
    let [a, b] = g.players;
    const marked = g.makeCard('shici'); marked.marks = 3;
    b.hand = [marked]; a.hand = [g.makeCard('kehenboli')];
    a.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.executePlayAction(a, { type: 'playCard', cardUid: a.hand[0].uid, targetId: null });
    assert.strictEqual(marked.marks, 0, '刻痕剥离应移除所选牌的全部刻痕');
    assert.strictEqual(a.hand.length, 1, '移除 3 层刻痕应摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.kelvren, HERO_BY_ID.ramesses], '1v1', 'hard') });
    [a, b] = g.players;
    await g.useCardInstance(a, g.makeCard('jingzhilaolong'), b.id, {});
    assert.strictEqual(b.playLimitNext, 3, '常规时静滞牢笼应限制下个出牌阶段最多使用 3 张牌');
    a.hand = [];
    g.global.time = 'seal';
    await g.useCardInstance(a, g.makeCard('jingzhilaolong'), b.id, {});
    assert.strictEqual(b.playLimitNext, 2, '封时下静滞牢笼应改为最多使用 2 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.machao], '1v1', 'hard') });
    [a, b] = g.players;
    b.playLimitNext = 2;
    b.hand = [g.makeCard('shennongdan'), g.makeCard('shennongdan'), g.makeCard('shennongdan'), g.makeCard('shennongdan')];
    b.drawPile = []; b.discard = [];
    g.turnSeat = b.seat;
    await g.playTurn(b);
    assert.strictEqual(g.log.filter(l => l.type === 'play' && l.actorId === b.id && l.cardId === 'shennongdan').length, 2, '静滞牢笼应实际限制下个出牌阶段的用牌数量');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.lanxi, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    b.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    g.global.tide = 'low';
    await g.useCardInstance(a, g.makeCard('shenyuanhuixiang'), b.id, {});
    const echo = b.buffs.find(x => x.stat === 'abyssEcho');
    assert(echo && echo.value === 2, '退潮时深渊回响应延长到 2 个回合');
    await g.triggerAbyssEcho(b);
    assert.strictEqual(b.hand.length, 1, '深渊回响应弃 1 张手牌');
    await g.triggerAbyssEcho(b);
    assert.strictEqual(b.hand.length, 0);
    assert(!b.buffs.some(x => x.stat === 'abyssEcho'), '深渊回响结算两轮后应结束');
  });

  await test('月神录灵与永生祷调整', async () => {
    let g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.ramesses, HERO_BY_ID.thoth], '1v1', 'hard') });
    let [a, b] = g.players;
    b.hand = []; b.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    g.turnSeat = b.seat;
    await g.playTurn(b);
    assert(!g.log.some(l => l.skillId === 'luling'), '月神没有木乃伊时不应再额外摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.ramesses, HERO_BY_ID.thoth], '1v1', 'hard') });
    [a, b] = g.players;
    b.hand = []; g.summonMummies(b, 1, '测试');
    b.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('taijibu')];
    g.turnSeat = b.seat;
    await g.playTurn(b);
    assert(g.log.some(l => l.skillId === 'luling'), '月神有木乃伊时仍应保留额外摸 1 张牌');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.thoth, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    a.hand = [g.makeCard('yongshengdao')]; a.hp = a.maxHp - 1; a.resource = 0;
    assert(!g.getPlayActions(a).some(x => x.cardId === 'yongshengdao'), '没有祭祀值时不应生成永生祷动作');
    a.resource = 1;
    assert(g.getPlayActions(a).some(x => x.cardId === 'yongshengdao'), '有 1 点祭祀值时永生祷应可用');
    const hpBefore = a.hp;
    await g.useCardInstance(a, g.makeCard('yongshengdao'), null, {});
    assert.strictEqual(a.resource, 0);
    assert.strictEqual(a.hp, hpBefore + 1);

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.thoth, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    a.hp = 0; a.resource = 0; a.hand = [g.makeCard('yongshengdao')];
    await g.handleDying(a, null, '测试');
    assert.strictEqual(a.alive, false, '没有祭祀值时永生祷不能在濒死时自救');

    g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.thoth, HERO_BY_ID.zhudi], '1v1', 'hard') });
    [a, b] = g.players;
    a.hp = 0; a.resource = 1; a.hand = [g.makeCard('yongshengdao')];
    await g.handleDying(a, null, '测试');
    assert.strictEqual(a.alive, true, '有祭祀值时永生祷应可自救');
    assert.strictEqual(a.hp, 1);
    assert.strictEqual(a.resource, 0);
  });

  await test('古华夏护甲两轮后归零，其他文明护甲保留', async () => {
    const g = new Game({ mode: '1v1', players: makePlayers([HERO_BY_ID.zhudi, HERO_BY_ID.ramesses], '1v1', 'hard') });
    const [cn, eg] = g.players;
    g.gainArmor(cn, 2);
    g.gainArmor(eg, 2);
    assert.strictEqual(cn.armorExpireRound, 3, '古华夏护甲应在第 3 轮开始归零');
    assert.strictEqual(eg.armorExpireRound, 0, '其他文明护甲不套用古华夏到期规则');
    assert.strictEqual(g.getView(cn.id).players.find(p => p.id === cn.id).armorExpiresIn, 2, '古华夏护甲视图应显示剩余两轮');
    g.round = 3;
    g.beginNewRound();
    assert.strictEqual(cn.armor, 0, '古华夏护甲经过两轮后应归零');
    assert.strictEqual(eg.armor, 2, '非古华夏护甲应保留');
  });

  await test('所有武器和坐骑装备各使计算与其他角色的距离 -1', async () => {
    const equips = CARDS.filter(c => c.kind === 'equip' && (c.slot === 'weapon' || c.slot === 'mount'));
    assert(equips.length >= 9, '应有足够的武器与坐骑用于距离规则测试');
    for (const def of equips) {
      const g = new Game({ mode: '2v2', players: makePlayers([HERO_BY_ID.ramesses, HERO_BY_ID.anubis, HERO_BY_ID.thoth, HERO_BY_ID.machao], '2v2', 'hard') });
      const [a, b] = [g.players[0], g.players[2]];
      assert.strictEqual(g.distance(a, b), 2, '2v2 对角座位基础距离应为 2');
      a.equips[def.slot] = g.makeCard(def.id);
      assert.strictEqual(g.distance(a, b), 1, `${def.name} 应使距离 -1`);
    }
    const g = new Game({ mode: '2v2', players: makePlayers([HERO_BY_ID.ramesses, HERO_BY_ID.anubis, HERO_BY_ID.thoth, HERO_BY_ID.machao], '2v2', 'hard') });
    const [a, b] = [g.players[0], g.players[2]];
    a.equips.weapon = g.makeCard('jiguangliannu');
    a.equips.mount = g.makeCard('muyuan');
    assert.strictEqual(g.distance(a, b), 0, '武器与坐骑的距离 -1 应叠加');
  });

  await test('联机大厅：起始手牌爆发估算控制在 3 点左右', async () => {
    const g = new Game({ mode: '1v1', isOnline: true, players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.zhudi], '1v1', 'normal') });
    const p = g.players[0];
    g._buildDeck(p);
    p.hand = ['jiguangliannu', 'pozhensuo', 'pozhensuo', 'wangzhezhisheng'].map(id => g.makeCard(id));
    assert.strictEqual(g.openingHandThreat(p), 5, '马超铁骑 + 连弩两张破阵槊 + 补伤害牌应算作 5 点爆发');
    const info = g._balanceOnlineOpeningHands();
    assert(info.redraws > 0, '超过预算的联机起始手牌应重新发牌');
    assert(g.openingHandThreat(p) <= 3, '平衡后起始手牌估算单回合伤害应 ≤3');
    assert.strictEqual(info.maxThreat <= 3, true);
    assert.strictEqual(p.hand.length, 4, '重发不应改变起始手牌数量');

    for (let round = 0; round < 40; round++) {
      const online = new Game({ mode: '1v1', isOnline: true, players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.zhudi], '1v1', 'normal') });
      for (const q of online.players) { online._buildDeck(q); online.drawCards(q, 4, '起始手牌'); }
      const out = online._balanceOnlineOpeningHands();
      assert(out.maxThreat <= 3, '40 次随机联机开局中每名玩家的起始伤害估算都不超过 3');
      for (const q of online.players) assert(online.openingHandThreat(q) <= 3);
    }

    const solo = new Game({ mode: '1v1', isOnline: false, players: makePlayers([HERO_BY_ID.machao, HERO_BY_ID.zhudi], '1v1', 'normal') });
    solo._buildDeck(solo.players[0]);
    solo.players[0].hand = ['jiguangliannu', 'pozhensuo', 'pozhensuo', 'wangzhezhisheng'].map(id => solo.makeCard(id));
    const before = solo.players[0].hand.map(c => c.uid).join(',');
    assert.strictEqual(solo._balanceOnlineOpeningHands().players, 0, '非联机对局不触发联机平衡发牌');
    assert.strictEqual(solo.players[0].hand.map(c => c.uid).join(','), before, '单人起始手牌不应被联机规则改动');
  });

  if (process.exitCode) { console.error(`\n通过 ${passed} 项，存在失败项。`); process.exit(1); }
  console.log(`\n全部 ${passed} 项测试通过。`);
})();
