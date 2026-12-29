'use strict';

/**
 * 卡组收藏：校验、保存、预设与一键推荐。
 * 每个文明只能使用本文明卡牌 + 通用牌；卡组固定 35 张。
 */
const crypto = require('crypto');
const { CARD_BY_ID, HERO_BY_ID, CIVS } = require('./catalog');

const DECK_SIZE = 35;
const BASE_MAX_COPIES = 4;
const WEAPON_CAP = 2;
const RESOURCE_CAP = 2;
const EQUIP_CAP = 2;
const TRICK_CAP = 3;
const EVENT_CAP = 3;
const UNIVERSAL_CAP = 3;
const UNIVERSAL_TOTAL_CAP = 4;
const MIN_ATTACK = 4;
const MIN_DEFENSE = 4;
const MIN_HEAL = 3;
const TRICK_TYPE_COUNT = 3;
const TRICK_MIN_COPIES = 2;
const EVENT_TYPE_COUNT = 3;
const EVENT_MIN_COPIES = 1;
const RESOURCE_TYPE_COUNT = 2;
const RESOURCE_MIN_COPIES = 1;
// v6：装备 / 计谋 / 事件数量上限调整，加入全卡组合规最低配置与两种通用牌。
const DECKS_REVISION = 6;
const MAX_SAVED_DECKS = 12;
const DECK_NAME_MAX = 20;

/** 客户端卡组页展示与校验使用的规则表。 */
const DECK_RULES = {
  total: DECK_SIZE,
  baseMaxCopies: BASE_MAX_COPIES,
  weaponTotalMax: WEAPON_CAP,
  attackMin: MIN_ATTACK,
  defenseMin: MIN_DEFENSE,
  healMin: MIN_HEAL,
  trickTypes: TRICK_TYPE_COUNT,
  trickMin: TRICK_MIN_COPIES,
  trickMax: TRICK_CAP,
  equipTypes: 'all',
  equipMin: 1,
  equipMax: EQUIP_CAP,
  eventTypes: EVENT_TYPE_COUNT,
  eventMin: EVENT_MIN_COPIES,
  eventMax: EVENT_CAP,
  resourceTypes: RESOURCE_TYPE_COUNT,
  resourceMin: RESOURCE_MIN_COPIES,
  resourceMax: RESOURCE_CAP,
  universalTypes: 2,
  universalMin: 1,
  universalMax: UNIVERSAL_CAP,
  universalTotalMax: UNIVERSAL_TOTAL_CAP
};

class DeckError extends Error {}

/** 预设卡组与开局设置里“一键推荐”使用的模板。全部模板都符合 DECK_RULES。 */
const STARTER_DECKS = [
  {
    id: 'pre_tide_master',
    name: '潮汐套',
    civ: 'tide',
    heroId: 'lanxi',
    cards: [
      ['langji', 6], ['xizhang', 5], ['yongxi', 3], ['anliu', 2], ['chaoxun', 2],
      ['luoxi', 2], ['sanchaji', 1], ['beilinkai', 1], ['fanyingzhou', 1], ['yuexiluo', 1],
      ['dachaohangjiang', 1], ['haiwulongzhao', 1], ['yuanwo', 1],
      ['xihe', 2], ['yuezhichaijing', 2], ['wanwubuqin', 2], ['chuniwuqi', 2]
    ]
  },
  {
    id: 'pre_cn_mirror',
    name: '镜像控制套',
    civ: 'cn',
    heroId: 'wolong',
    cards: [
      ['pozhensuo', 4], ['taijibu', 5], ['shennongdan', 4],
      ['weiweijiuzhao', 2], ['taijinizhuan', 3], ['bazhentu', 2],
      ['jiguangliannu', 1], ['yinyangjing', 1], ['muyuan', 1], ['sinan', 1],
      ['liaoyuandongfeng', 1], ['yinyangdaoxuan', 1], ['beipingjunling', 1],
      ['muniuliuma', 2], ['xueshi', 2], ['wanwubuqin', 2], ['chuniwuqi', 2]
    ]
  },
  {
    id: 'pre_cn_rush',
    name: '快攻爆发套',
    civ: 'cn',
    heroId: 'machao',
    cards: [
      ['pozhensuo', 6], ['tieqichongzhen', 1], ['taijibu', 4], ['shennongdan', 4],
      ['weiweijiuzhao', 2], ['taijinizhuan', 2], ['jiedongfeng', 2],
      ['jiguangliannu', 2], ['yinyangjing', 1], ['muyuan', 1], ['sinan', 1],
      ['liaoyuandongfeng', 1], ['yinyangdaoxuan', 1], ['yinghuoshouxin', 1],
      ['muniuliuma', 1], ['xueshi', 1], ['wanwubuqin', 2], ['chuniwuqi', 2]
    ]
  },
  {
    id: 'pre_eg_ritual',
    name: '圣仪续航套',
    civ: 'eg',
    heroId: 'ramesses',
    cards: [
      ['mingji', 5], ['fangfan', 5], ['yongshengdao', 4],
      ['wangji', 2], ['tianping', 2], ['shamu', 2],
      ['minglangquanzhang', 1], ['niebuhujia', 1], ['shengtuo', 1], ['yongshengshangguan', 1],
      ['niluohelanfan', 1], ['mingjiekaimen', 1], ['zhushenchenmian', 1],
      ['jingsixianghuo', 2], ['xunzangyongzhao', 2], ['wanwubuqin', 2], ['chuniwuqi', 2]
    ]
  },
  {
    id: 'pre_ind_steam',
    name: '蒸汽机械套',
    civ: 'ind',
    heroId: 'watt',
    cards: [
      ['dundazuoye', 6], ['fanbudangban', 5], ['maizhoubuji', 3],
      ['bagongtinggong', 2], ['jixiejianxiu', 2], ['dawufengsuo', 2],
      ['zhengqichui', 1], ['zhutiebanjia', 1], ['yunmeichexiang', 1], ['guolu', 1],
      ['gongchangmaoyan', 1], ['tielutongche', 1], ['jingjijieji', 1],
      ['meikuangkaicai', 2], ['gaoyaxiefang', 2], ['wanwubuqin', 2], ['chuniwuqi', 2]
    ]
  },
  {
    id: 'pre_chrono_time',
    name: '时墟套',
    civ: 'chrono',
    heroId: 'kelvren',
    cards: [
      ['shici', 5], ['shizhi', 4], ['shiyu', 3], ['shixi', 4],
      ['liexiyin', 2], ['chijuan', 2], ['shizhuan', 2],
      ['kezhui', 1], ['xuwendoupeng', 1], ['shifa', 1], ['jingshijing', 1],
      ['shichaoyong', 1], ['wangguning', 1], ['canpianfenluo', 1],
      ['xuhe', 1], ['gukeshi', 1], ['wanwubuqin', 2], ['chuniwuqi', 2]
    ]
  },
  {
    id: 'pre_ember_ash',
    name: '余烬套',
    civ: 'ember',
    heroId: 'fenxinzhe',
    cards: [
      ['jinren', 4], ['xinhuozhan', 4], ['jindun', 4], ['fenshenliaoyu', 3],
      ['fenxinzhiren', 1], ['yuwenhufu', 1], ['jinguzhanma', 1], ['jinherongqi', 1],
      ['luxinguozai', 1], ['huijinlangchao', 1], ['morifenge', 1],
      ['quxin', 1], ['yujinhuishou', 2],
      ['zonghuo', 2], ['fenji', 2], ['huoshimanyan', 2],
      ['chuniwuqi', 2], ['wanwubuqin', 2]
    ]
  }
];
const RECOMMENDED_BY_CIV = {
  cn: 'pre_cn_mirror',
  eg: 'pre_eg_ritual',
  ind: 'pre_ind_steam',
  tide: 'pre_tide_master',
  chrono: 'pre_chrono_time',
  ember: 'pre_ember_ash'
};

function cloneCards(cards) {
  return (cards || []).map(([id, count]) => [String(id), Number(count)]);
}
function cloneDeck(deck) {
  return {
    id: deck.id,
    name: deck.name,
    civ: deck.civ,
    heroId: deck.heroId || null,
    cards: cloneCards(deck.cards),
    createdAt: Number(deck.createdAt) || Date.now(),
    updatedAt: Number(deck.updatedAt) || Number(deck.createdAt) || Date.now(),
    preset: !!deck.preset
  };
}
function starterDecks() {
  return STARTER_DECKS.map(d => cloneDeck({
    ...d,
    cards: d.cards,
    createdAt: 0,
    updatedAt: 0,
    preset: true
  }));
}
function isWeaponCard(card) {
  return !!(card && card.kind === 'equip' && card.slot === 'weapon');
}
function isResourceCard(card) {
  return !!(card && card.kind === 'resource');
}
function isUniversalCard(card) {
  return !!(card && card.civ === 'universal');
}
function isCardAvailable(card) {
  return !!(card && (Number(card.count) > 0 || card.deckable === true));
}
function deckMaxCopies(card) {
  if (!card) return 0;
  let max;
  if (Number(card.maxCopies) > 0) max = Number(card.maxCopies);
  else max = card.civ === 'universal' ? Math.max(BASE_MAX_COPIES, Number(card.count) || 0) : Math.max(BASE_MAX_COPIES, Number(card.count) || 0);
  if (isWeaponCard(card)) max = Math.min(max, WEAPON_CAP);
  if (card.kind === 'equip') max = Math.min(max, EQUIP_CAP);
  if (card.kind === 'trick') max = Math.min(max, TRICK_CAP);
  if (card.kind === 'event') max = Math.min(max, EVENT_CAP);
  if (isResourceCard(card)) max = Math.min(max, RESOURCE_CAP);
  if (isUniversalCard(card)) max = Math.min(max, UNIVERSAL_CAP);
  return max;
}
function deckPoolForCiv(civ) {
  return Object.values(CARD_BY_ID)
    .filter(c => c.civ === civ || c.civ === 'universal')
    .filter(c => Number(c.count) > 0 || c.deckable === true);
}
function cleanDeckName(value) {
  const name = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name) throw new DeckError('请给卡组起个名字');
  if (Array.from(name).length > DECK_NAME_MAX) throw new DeckError(`卡组名称最多 ${DECK_NAME_MAX} 个字`);
  return name;
}
function validateDeckCards(civ, input) {
  if (!CIVS[civ]) throw new DeckError('请选择合法的文明');
  if (!Array.isArray(input)) throw new DeckError('卡组内容格式不正确');
  const counts = new Map();
  let weapons = 0;
  for (const raw of input) {
    const id = Array.isArray(raw) ? String(raw[0]) : (raw && typeof raw === 'object' ? String(raw.id) : '');
    const count = Array.isArray(raw) ? Number(raw[1]) : (raw && typeof raw === 'object' ? Number(raw.count) : NaN);
    if (!id || !Number.isInteger(count) || count < 0) throw new DeckError('卡组内容中存在无效的数量');
    if (!count) continue;
    const card = CARD_BY_ID[id];
    if (!card) throw new DeckError('卡组中存在无法识别的卡牌');
    if ((card.civ !== civ && card.civ !== 'universal') || !(Number(card.count) > 0 || card.deckable === true)) throw new DeckError(`【${card.name}】不能用于这套文明卡组`);
    const max = deckMaxCopies(card);
    const next = (counts.get(id) || 0) + count;
    if (next > max) throw new DeckError(`【${card.name}】最多只能放 ${max} 张`);
    if (isWeaponCard(card)) {
      weapons += count;
      if (weapons > WEAPON_CAP) throw new DeckError(`卡组中的武器牌总数最多 ${WEAPON_CAP} 张`);
    }
    counts.set(id, next);
  }
  let total = 0;
  for (const n of counts.values()) total += n;
  if (total !== DECK_SIZE) throw new DeckError(`卡组必须正好 ${DECK_SIZE} 张（当前 ${total} 张）`);

  const entries = Array.from(counts.entries()).map(([id, count]) => ({ id, count, card: CARD_BY_ID[id] }));
  let attackTotal = 0, defenseTotal = 0, healTotal = 0;
  const factionTricks = [];
  const factionEvents = [];
  const factionResources = [];
  for (const entry of entries) {
    const card = entry.card;
    if (card.kind === 'attack') attackTotal += entry.count;
    if (card.kind === 'defense') defenseTotal += entry.count;
    if (card.kind === 'heal') healTotal += entry.count;
    if (card.civ === civ && card.kind === 'trick') factionTricks.push(entry);
    if (card.civ === civ && card.kind === 'event') factionEvents.push(entry);
    if (card.civ === civ && card.kind === 'resource') factionResources.push(entry);
  }
  if (attackTotal < MIN_ATTACK) throw new DeckError(`攻击牌总计至少需要 ${MIN_ATTACK} 张（当前 ${attackTotal} 张）`);
  if (defenseTotal < MIN_DEFENSE) throw new DeckError(`防御牌总计至少需要 ${MIN_DEFENSE} 张（当前 ${defenseTotal} 张）`);
  if (healTotal < MIN_HEAL) throw new DeckError(`恢复牌总计至少需要 ${MIN_HEAL} 张（当前 ${healTotal} 张）`);
  if (factionTricks.length !== TRICK_TYPE_COUNT) throw new DeckError(`本文明计谋牌必须恰好选择 ${TRICK_TYPE_COUNT} 种（当前 ${factionTricks.length} 种）`);
  for (const entry of factionTricks) {
    if (entry.count < TRICK_MIN_COPIES) throw new DeckError(`计谋牌【${entry.card.name}】至少需要 ${TRICK_MIN_COPIES} 张`);
  }
  if (factionEvents.length !== EVENT_TYPE_COUNT) throw new DeckError(`本文明事件牌必须恰好选择 ${EVENT_TYPE_COUNT} 种（当前 ${factionEvents.length} 种）`);
  if (factionResources.length !== RESOURCE_TYPE_COUNT) throw new DeckError(`本文明资源牌必须恰好选择 ${RESOURCE_TYPE_COUNT} 种（当前 ${factionResources.length} 种）`);
  const equipmentCards = Object.values(CARD_BY_ID).filter(card => card.civ === civ && card.kind === 'equip' && isCardAvailable(card));
  for (const card of equipmentCards) {
    if (!counts.get(card.id)) throw new DeckError(`装备牌【${card.name}】至少需要带 1 张`);
  }
  const universalCards = Object.values(CARD_BY_ID).filter(card => isUniversalCard(card) && isCardAvailable(card));
  let universalTotal = 0;
  for (const card of universalCards) {
    const n = counts.get(card.id) || 0;
    if (n < 1) throw new DeckError(`通用牌【${card.name}】必须至少带 1 张`);
    universalTotal += n;
  }
  if (universalTotal > UNIVERSAL_TOTAL_CAP) throw new DeckError(`通用牌总计最多 ${UNIVERSAL_TOTAL_CAP} 张（当前 ${universalTotal} 张）`);
  return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}
function preserveDeckCards(civ, input) {
  if (!Array.isArray(input)) return [];
  const counts = new Map();
  for (const raw of input) {
    const id = Array.isArray(raw) ? String(raw[0]) : (raw && typeof raw === 'object' ? String(raw.id) : '');
    const count = Array.isArray(raw) ? Number(raw[1]) : (raw && typeof raw === 'object' ? Number(raw.count) : NaN);
    if (!id || !Number.isInteger(count) || count <= 0) continue;
    const card = CARD_BY_ID[id];
    if (!card) continue;
    if ((card.civ !== civ && card.civ !== 'universal') || !isCardAvailable(card)) continue;
    counts.set(id, (counts.get(id) || 0) + count);
  }
  return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

function normalizeDecks(user) {
  if (!user) return user;
  const hadDecks = Array.isArray(user.decks);
  const previousRevision = Number(user.decksRevision || 0);
  const needsDeckMigration = previousRevision < DECKS_REVISION;
  let list = hadDecks ? user.decks : starterDecks();
  if (!Array.isArray(list)) list = [];
  const out = [];
  const usedIds = new Set();
  for (const rawInput of list) {
    if (!rawInput || typeof rawInput !== 'object') continue;
    let raw = rawInput;
    // 未改动过的预设卡组始终跟随当前模板。
    if (raw.preset) {
      const starter = STARTER_DECKS.find(d => d.id === String(raw.id || ''));
      if (starter) raw = { ...raw, ...starter, cards: starter.cards, preset: true };
    }
    const civ = CIVS[raw.civ] ? raw.civ : null;
    if (!civ) continue;
    let cards;
    let needsFix = false;
    try { cards = validateDeckCards(civ, raw.cards); }
    catch (_) {
      // 新规则更严格后，不直接删除自定义卡组；保留可识别内容并在卡组页提示调整。
      cards = preserveDeckCards(civ, raw.cards);
      needsFix = true;
    }
    let id = raw.id ? String(raw.id) : '';
    if (!id || usedIds.has(id)) id = 'dk_' + crypto.randomBytes(4).toString('hex');
    while (usedIds.has(id)) id = 'dk_' + crypto.randomBytes(4).toString('hex');
    usedIds.add(id);
    const name = String(raw.name || '未命名卡组').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, DECK_NAME_MAX) || '未命名卡组';
    const hero = raw.heroId && HERO_BY_ID[raw.heroId] && HERO_BY_ID[raw.heroId].civ === civ ? raw.heroId : null;
    const preset = !!raw.preset && STARTER_DECKS.some(d => d.id === id);
    out.push({
      id, name, civ, heroId: hero, cards,
      createdAt: Number(raw.createdAt) || Date.now(),
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now(),
      preset, needsFix
    });
    if (out.length >= MAX_SAVED_DECKS) break;
  }
  // 1.21.0 的武器上限迁移曾让旧版「快攻爆发套」在验证中落选；仅对更早版本一次性补回。
  if (needsDeckMigration && previousRevision < 5 && !out.some(d => d.id === 'pre_cn_rush') && out.length < MAX_SAVED_DECKS) {
    const starter = STARTER_DECKS.find(d => d.id === 'pre_cn_rush');
    if (starter) {
      const now = Date.now();
      out.push(cloneDeck({ ...starter, createdAt: now, updatedAt: now, preset: true }));
    }
  }
  // 1.23.0 新增「巡刻者」时，仅给当时尚未升级到 v5 的旧账号补发时墟套；已删除预设的账号不重复补发。
  if (needsDeckMigration && previousRevision < 5 && !out.some(d => d.id === 'pre_chrono_time') && out.length < MAX_SAVED_DECKS) {
    const starter = STARTER_DECKS.find(d => d.id === 'pre_chrono_time');
    if (starter) {
      const now = Date.now();
      out.push(cloneDeck({ ...starter, createdAt: now, updatedAt: now, preset: true }));
    }
  }
  user.decksRevision = DECKS_REVISION;
  user.decks = out;
  return user;
}
function findDeck(user, id) {
  return (user.decks || []).find(d => d.id === id) || null;
}
function saveDeck(user, input) {
  normalizeDecks(user);
  if (!input || typeof input !== 'object') throw new DeckError('卡组设置无效');
  const civ = CIVS[input.civ] ? input.civ : null;
  if (!civ) throw new DeckError('请选择合法的文明');
  const name = cleanDeckName(input.name);
  const cards = validateDeckCards(civ, input.cards);
  const wantedId = input.id ? String(input.id) : '';
  let deck = wantedId ? findDeck(user, wantedId) : null;
  if (wantedId && !deck) throw new DeckError('找不到要修改的卡组');
  if (!deck && user.decks.length >= MAX_SAVED_DECKS) throw new DeckError(`最多保存 ${MAX_SAVED_DECKS} 套卡组`);
  const duplicate = user.decks.find(d => d.id !== (deck && deck.id) && d.name.toLowerCase() === name.toLowerCase());
  if (duplicate) throw new DeckError('已有同名卡组，请换一个名字');
  const heroId = input.heroId && HERO_BY_ID[input.heroId] && HERO_BY_ID[input.heroId].civ === civ ? input.heroId : null;
  const now = Date.now();
  if (!deck) {
    deck = {
      id: 'dk_' + crypto.randomBytes(5).toString('hex'),
      name, civ, heroId, cards, createdAt: now, updatedAt: now, preset: false, needsFix: false
    };
    user.decks.push(deck);
  } else {
    deck.name = name; deck.civ = civ; deck.heroId = heroId; deck.cards = cards; deck.updatedAt = now;
    deck.preset = false; deck.needsFix = false;
  }
  return deck;
}
function deleteDeck(user, id) {
  normalizeDecks(user);
  const before = user.decks.length;
  user.decks = user.decks.filter(d => d.id !== String(id || ''));
  if (user.decks.length === before) throw new DeckError('找不到要删除的卡组');
  return true;
}
function recommendDeck(user, civ) {
  if (!CIVS[civ]) throw new DeckError('请选择合法的文明');
  normalizeDecks(user);
  const presetId = RECOMMENDED_BY_CIV[civ];
  let deck = presetId ? findDeck(user, presetId) : null;
  if (deck) return deck;
  if (user.decks.length >= MAX_SAVED_DECKS) throw new DeckError(`最多保存 ${MAX_SAVED_DECKS} 套卡组，请先删除一套旧卡组`);
  const preset = STARTER_DECKS.find(d => d.id === presetId && d.civ === civ);
  if (!preset) throw new DeckError('这个文明暂时没有推荐卡组');
  const now = Date.now();
  deck = { ...cloneDeck(preset), createdAt: now, updatedAt: now };
  user.decks.push(deck);
  return deck;
}
function resolveDeckForGame(user, deckId, civ) {
  normalizeDecks(user);
  if (!deckId) return null;
  const deck = findDeck(user, String(deckId));
  if (!deck) throw new DeckError('找不到这套卡组，请重新选择');
  if (deck.civ !== civ) throw new DeckError('卡组与选择的文明不一致');
  if (deck.needsFix) throw new DeckError('这套卡组不符合最新的组牌规则，请先到卡组页调整并保存');
  validateDeckCards(civ, deck.cards);
  return deck;
}
function deckBuilderCatalog() {
  return {
    size: DECK_SIZE,
    baseMaxCopies: BASE_MAX_COPIES,
    weaponCap: WEAPON_CAP,
    resourceCap: RESOURCE_CAP,
    maxSaved: MAX_SAVED_DECKS,
    nameMax: DECK_NAME_MAX,
    rules: { ...DECK_RULES },
    presets: STARTER_DECKS.map(d => ({ ...cloneDeck({ ...d, cards: d.cards, createdAt: 0, updatedAt: 0 }), cards: cloneCards(d.cards) })),
    recommendedByCiv: { ...RECOMMENDED_BY_CIV }
  };
}
module.exports = {
  DECK_SIZE, BASE_MAX_COPIES, WEAPON_CAP, RESOURCE_CAP, EQUIP_CAP, TRICK_CAP, EVENT_CAP, UNIVERSAL_CAP, UNIVERSAL_TOTAL_CAP,
  MAX_SAVED_DECKS, DECK_NAME_MAX, DECK_RULES,
  STARTER_DECKS, RECOMMENDED_BY_CIV, DeckError,
  isWeaponCard, isResourceCard, isUniversalCard, isCardAvailable, deckMaxCopies, deckPoolForCiv, validateDeckCards, normalizeDecks, saveDeck,
  deleteDeck, recommendDeck, resolveDeckForGame, deckBuilderCatalog, findDeck
};
