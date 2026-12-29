'use strict';

const crypto = require('crypto');
const { HEROES, HERO_BY_ID } = require('./catalog');
const {
  LEGACY_FOLLOWERS, CARD_QUALITIES, FOLLOWER_TIERS, FOLLOWERS,
  QUALITY_BY_ID, TIER_BY_NUMBER, FOLLOWER_BY_ID, SHOP_CONFIG
} = require('./collectibles');

class ShopError extends Error {}

function roundRate(value) { return Math.round(value * 1e6) / 1e6; }

function rateTable(items, key = 'rate') {
  const total = items.reduce((sum, item) => sum + item[key], 0);
  return { total: roundRate(total), miss: roundRate(Math.max(0, 1 - total)) };
}

const CARD_RATES = rateTable(CARD_QUALITIES);
const FOLLOWER_RATES = rateTable(FOLLOWER_TIERS);

function randomFraction() {
  return crypto.randomInt(0, 1000000) / 1000000;
}
function randomHero() {
  return HEROES[crypto.randomInt(0, HEROES.length)];
}
function randomFollowerForTier(tier) {
  const list = FOLLOWERS.filter(f => f.tier === tier);
  return list[crypto.randomInt(0, list.length)];
}
function cardKey(heroId, qualityId) { return `${heroId}:${qualityId}`; }
function parseCardKey(key) {
  const [heroId, qualityId] = String(key || '').split(':');
  return { heroId, qualityId, hero: HERO_BY_ID[heroId] || null, quality: QUALITY_BY_ID[qualityId] || null };
}

function emptyCollection() {
  return { cards: {}, followers: {} };
}

/**
 * 补齐旧存档的收藏 / 金币 / 展柜字段。
 * 旧存档没有 coins 字段时，一次性按既有胜场补发 50/胜，避免升级后看到空商店。
 * 新账号 / 初始状态不赠送随从，随从只能通过收藏商店的随从盲盒获得；旧版 5 只随从会一次性折算为金币。
 */
function normalizeCollection(user, options = {}) {
  if (!user) return user;
  const oldCoins = user.coins;
  const hadCoins = typeof oldCoins === 'number' && Number.isFinite(oldCoins);
  user.coins = Math.max(0, Math.floor(Number(oldCoins) || 0));
  user.followerPitySpent = Math.max(0, Math.floor(Number(user.followerPitySpent) || 0));
  if (options.backfillCoins && !hadCoins) {
    user.coins += Math.max(0, Number(user.stats && user.stats.wins) || 0) * SHOP_CONFIG.coins.win;
  }
  const old = user.collection && typeof user.collection === 'object' ? user.collection : {};
  const collection = emptyCollection();
  const oldCards = old.cards && typeof old.cards === 'object' ? old.cards : {};
  for (const key of Object.keys(oldCards)) {
    const parsed = parseCardKey(key);
    if (parsed.hero && parsed.quality && Number(oldCards[key]) > 0) collection.cards[key] = 1;
  }
  const oldFollowers = old.followers && typeof old.followers === 'object' ? old.followers : {};
  for (const id of Object.keys(oldFollowers)) {
    if (FOLLOWER_BY_ID[id] && Number(oldFollowers[id]) > 0) {
      collection.followers[id] = 1;
    } else if (LEGACY_FOLLOWERS[id] && Number(oldFollowers[id]) > 0) {
      // 旧版 5 只随从被 21 只新随从替换；旧收藏一次性折算成金币，避免玩家损失。
      user.coins += LEGACY_FOLLOWERS[id].refund;
    }
  }
  user.collection = collection;

  const oldShowcase = user.showcase && typeof user.showcase === 'object' ? user.showcase : {};
  const cards = Array.isArray(oldShowcase.cards)
    ? [...new Set(oldShowcase.cards.filter(key => collection.cards[key]))].slice(0, 3)
    : [];
  let follower = oldShowcase.follower && collection.followers[oldShowcase.follower] ? oldShowcase.follower : null;
  if (!follower) follower = Object.keys(collection.followers)[0] || null;
  user.showcase = { cards, follower };
  return user;
}

function ownedCards(user) { return Object.keys(user.collection.cards || {}); }
function ownedFollowers(user) { return Object.keys(user.collection.followers || {}); }

function rollCard() {
  const r = randomFraction();
  let cumulative = 0;
  for (const q of CARD_QUALITIES) {
    cumulative += q.rate;
    if (r < cumulative) {
      const hero = randomHero();
      return { type: 'card', key: cardKey(hero.id, q.id), heroId: hero.id, quality: q.id };
    }
  }
  return { type: 'coins' };
}
function rollFollower() {
  const r = randomFraction();
  let cumulative = 0;
  for (const t of FOLLOWER_TIERS) {
    cumulative += t.rate;
    if (r < cumulative) {
      const follower = randomFollowerForTier(t.tier);
      return { type: 'follower', key: follower.id, followerId: follower.id, tier: t.tier };
    }
  }
  return { type: 'coins' };
}
function forcedCard() {
  const hero = randomHero();
  return { type: 'card', key: cardKey(hero.id, 'bronze'), heroId: hero.id, quality: 'bronze' };
}
function forcedFollower() {
  const follower = randomFollowerForTier(1);
  return { type: 'follower', key: follower.id, followerId: follower.id, tier: 1 };
}

function applyOutcome(user, result, kind) {
  const cfg = SHOP_CONFIG[kind];
  if (result.type === 'coins') {
    const min = Math.max(0, Math.floor(Number(cfg.missRefundMin) || 0));
    const max = Math.max(min, Math.floor(Number(cfg.missRefundMax) || min));
    const refund = crypto.randomInt(min, max + 1);
    result.refund = refund;
    user.coins += refund;
    result.coins = refund;
    return result;
  }
  if (result.type === 'card') {
    const quality = QUALITY_BY_ID[result.quality];
    const duplicate = !!user.collection.cards[result.key];
    if (!duplicate) user.collection.cards[result.key] = 1;
    result.duplicate = duplicate;
    result.refund = duplicate ? quality.duplicateCoins : 0;
    if (duplicate) user.coins += quality.duplicateCoins;
    return result;
  }
  if (result.type === 'follower') {
    const follower = FOLLOWER_BY_ID[result.followerId];
    const tier = TIER_BY_NUMBER[follower.tier];
    const duplicate = !!user.collection.followers[result.followerId];
    if (!duplicate) user.collection.followers[result.followerId] = 1;
    result.duplicate = duplicate;
    result.refund = duplicate ? tier.duplicateCoins : 0;
    if (duplicate) user.coins += tier.duplicateCoins;
    return result;
  }
  return result;
}

/**
 * 抽卡 / 抽随从。每次抽取可能抽空并返还少量金币；
 * 角色卡匣十连、随从盲盒五连如果全部抽空，会保底一件最低档收藏品。
 */
function drawItems(user, kind, count = 1) {
  if (kind !== 'card' && kind !== 'follower') throw new ShopError('不如试试角色卡匣或随从盲盒吧');
  const multiCount = kind === 'follower' ? 5 : 10;
  if (count !== 1 && count !== multiCount) throw new ShopError(kind === 'follower' ? '随从盲盒每次只能开 1 次或 5 次' : '角色卡匣每次只能抽 1 次或 10 次');
  normalizeCollection(user);
  const cfg = SHOP_CONFIG[kind];
  const cost = count === multiCount ? (kind === 'follower' ? cfg.fiveCost : cfg.tenCost) : cfg.cost;
  if (user.coins < cost) throw new ShopError(`金币不足，还差 ${cost - user.coins} 金币`);
  user.coins -= cost;
  const roll = kind === 'card' ? rollCard : rollFollower;
  const results = [];
  for (let i = 0; i < count; i++) results.push(roll());
  if (count === multiCount && cfg.guaranteeMulti && !results.some(r => r.type === kind)) {
    results[results.length - 1] = kind === 'card' ? forcedCard() : forcedFollower();
    results[results.length - 1].guaranteed = true;
  }
  if (kind === 'follower') {
    const pityCost = Math.max(1, Number(cfg.pityCost) || 3000);
    const pityTier = Math.min(5, Math.max(1, Number(cfg.pityTier) || 5));
    const spent = (Number(user.followerPitySpent) || 0) + cost;
    const hitPity = results.some(r => r.type === 'follower' && Number(r.tier) >= pityTier);
    if (hitPity) {
      // 自然出了传说（或更高）立即清零，不占用 3000 金币进度。
      user.followerPitySpent = 0;
    } else if (spent >= pityCost) {
      // 达到 3000 金币门槛：这一抽必定是传说及以上。优先把金币返还位改成保证传说，避免挤掉五连普通保底。
      let replaceAt = results.findIndex(r => r.type === 'coins');
      if (replaceAt < 0) replaceAt = results.length - 1;
      const follower = randomFollowerForTier(pityTier);
      results[replaceAt] = { type: 'follower', key: follower.id, followerId: follower.id, tier: pityTier, guaranteed: true, pity: true };
      user.followerPitySpent = 0;
    } else {
      user.followerPitySpent = spent;
    }
  }
  for (const result of results) applyOutcome(user, result, kind);
  return { kind, count, cost, results, coins: user.coins, followerPitySpent: kind === 'follower' ? user.followerPitySpent : undefined };
}

function setLoadout(user, input) {
  normalizeCollection(user);
  if (!input || typeof input !== 'object') throw new ShopError('展柜设置无效');
  let cards = user.showcase.cards.slice();
  if (input.cards !== undefined) {
    if (!Array.isArray(input.cards)) throw new ShopError('角色卡展柜需要是列表');
    cards = [...new Set(input.cards.map(String))];
    if (cards.length > 3) throw new ShopError('最多只能展示 3 张角色卡');
    for (const key of cards) {
      const parsed = parseCardKey(key);
      if (!parsed.hero || !parsed.quality) throw new ShopError('有无法识别的角色卡');
      if (!user.collection.cards[key]) throw new ShopError('还没有拥有这张角色卡');
    }
  }
  let follower = user.showcase.follower;
  if (input.follower !== undefined) {
    if (input.follower == null || input.follower === '') follower = null;
    else {
      follower = String(input.follower);
      if (!FOLLOWER_BY_ID[follower]) throw new ShopError('没有这个随从');
      if (!user.collection.followers[follower]) throw new ShopError('还没有拥有这个随从');
    }
  }
  user.showcase = { cards: cards.slice(0, 3), follower };
  return user.showcase;
}

function resolveShowcase(user) {
  normalizeCollection(user);
  return {
    cards: user.showcase.cards.map(key => {
      const parsed = parseCardKey(key);
      return { key, heroId: parsed.heroId, quality: parsed.quality, name: parsed.hero.name, img: parsed.hero.img };
    }),
    follower: user.showcase.follower ? { ...FOLLOWER_BY_ID[user.showcase.follower] } : null
  };
}

function collectionSummary(user) {
  normalizeCollection(user);
  return {
    ownedCards: ownedCards(user).length,
    totalCards: HEROES.length * CARD_QUALITIES.length,
    ownedFollowers: ownedFollowers(user).length,
    totalFollowers: FOLLOWERS.length
  };
}

module.exports = {
  ShopError,
  normalizeCollection,
  drawItems,
  setLoadout,
  resolveShowcase,
  collectionSummary,
  cardKey,
  parseCardKey,
  ownedCards,
  ownedFollowers,
  CARD_RATES,
  FOLLOWER_RATES,
  randomFraction,
  randomHero,
  randomFollowerForTier
};
