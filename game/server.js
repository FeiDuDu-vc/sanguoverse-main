'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { spawn } = require('child_process');
const { CATALOG, HEROES, HERO_BY_ID, CIVS, QUICK_CHAT, SHOP_CONFIG, FOLLOWER_BY_ID, GAUNTLET } = require('./lib/catalog');
const { Game, GameError } = require('./lib/engine');
const { buildHistoryEntry, addMatchToBucket } = require('./lib/history');
const { normalizeCollection, drawItems, ShopError, setLoadout, resolveShowcase, collectionSummary } = require('./lib/shop');
const {
  normalizeDecks, saveDeck, deleteDeck, recommendDeck, resolveDeckForGame, deckBuilderCatalog, DeckError
} = require('./lib/decks');
const {
  normalizeProgression, computeMatchStars, unlockAchievements, equipCosmetic, publicAchievements, COSMETICS, STAR_RULES
} = require('./lib/progression');
const { isHiddenAdminTestAccount, normalizeAdminCoins } = require('./lib/admin-users');
const { normalizeSpireProgress, applySpireRunResult, spireWinRecords } = require('./lib/spire-progress');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
const AVATARS_DIR = path.join(DATA_DIR, 'avatars');
const FRIEND_CHATS_FILE = path.join(DATA_DIR, 'friend-chats.json');
const AVATAR_MAX_BYTES = 1.5 * 1024 * 1024;
const FRIEND_CHAT_MAX_LENGTH = 300;
const AVATAR_MIME_BY_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const AVATAR_EXT_BY_MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const OPEN_BROWSER = process.argv.includes('--open') || process.env.DSH_GAME_OPEN === '1';
const START_PORT = parseInt(process.env.PORT || '3000', 10);
const ONLINE_TIMEOUT_MS = 75000;
const AFK_VOTE_WINDOW_MS = 30000;
const AI_PACE_MS = 1900;
const ROOKIE_AI_GAMES = 3;
const REGISTER_COIN_BONUS = 10000;
const HISTORY_LIMIT = 50;
let serverPort = START_PORT;
const QUICK_CHAT_LIMIT = 12;
const QUICK_CHAT_TEXT_LIMIT = 16;
function defaultQuickChat() {
  return QUICK_CHAT.map(item => ({ ...item }));
}
function isEmojiText(text) {
  try {
    const stripped = String(text || '').replace(/[\p{Extended_Pictographic}\u200d\ufe0f\u20e3]/gu, '').replace(/\s+/g, '');
    return stripped === '';
  } catch (_) { return false; }
}
function normalizeQuickChatInput(input) {
  if (!Array.isArray(input)) throw new HttpError(400, '快捷短语格式不正确');
  if (input.length > QUICK_CHAT_LIMIT) throw new HttpError(400, `快捷短语最多保存 ${QUICK_CHAT_LIMIT} 条`);
  const out = [];
  const usedKeys = new Set();
  for (const raw of input) {
    const entry = raw && typeof raw === 'object' ? raw : { text: raw };
    const text = String(entry.text == null ? '' : entry.text).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (Array.from(text).length > QUICK_CHAT_TEXT_LIMIT) throw new HttpError(400, `每条快捷短语最多 ${QUICK_CHAT_TEXT_LIMIT} 个字`);
    let key = entry.key ? String(entry.key) : '';
    if (!/^[a-z0-9_-]{1,32}$/i.test(key) || usedKeys.has(key)) key = 'qc_' + crypto.randomBytes(3).toString('hex');
    while (usedKeys.has(key)) key = 'qc_' + crypto.randomBytes(3).toString('hex');
    usedKeys.add(key);
    out.push({ key, text, emoji: !!entry.emoji || isEmojiText(text) });
  }
  if (!out.length) throw new HttpError(400, '至少保留 1 条快捷短语');
  return out;
}
function userQuickChat(u) {
  if (u && Array.isArray(u.quickChat) && u.quickChat.length) {
    return u.quickChat.map(item => ({ key: item.key, text: item.text, emoji: !!item.emoji }));
  }
  return defaultQuickChat();
}
function getQuickChatForUser(u, key) {
  const item = userQuickChat(u).find(x => x.key === String(key || ''));
  if (!item) throw new HttpError(400, '只能发送自己保存的快捷短语');
  return item;
}
const CHAT_TEXT_LIMIT = 120;
function cleanFreeComment(value) {
  const text = String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) throw new HttpError(400, '评论内容不能为空');
  if (Array.from(text).length > CHAT_TEXT_LIMIT) throw new HttpError(400, `评论最多 ${CHAT_TEXT_LIMIT} 个字`);
  return text;
}
function chatItemFromBody(u, body) {
  if (body && body.text != null) {
    const text = cleanFreeComment(body.text);
    return { key: 'free', text, emoji: isEmojiText(text) };
  }
  return getQuickChatForUser(u, body && body.key);
}
const FEEDBACK_TYPES = new Set(['bug', 'suggestion', 'content', 'other']);
const feedbackTimes = new Map();
function cleanFeedbackMessage(value) {
  return String(value == null ? '' : value)
    .replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
}
function readFeedbackItems() {
  try {
    if (!fs.existsSync(FEEDBACK_FILE)) return [];
    const raw = JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf8'));
    return Array.isArray(raw) ? raw : (Array.isArray(raw.items) ? raw.items : []);
  } catch (e) {
    console.error('读取反馈失败：', e.message);
    return [];
  }
}
function appendFeedbackItem(entry) {
  const items = readFeedbackItems();
  items.unshift(entry);
  if (items.length > 1000) items.length = 1000;
  fs.writeFileSync(FEEDBACK_FILE, JSON.stringify({ items }, null, 2), 'utf8');
}
function ensureFeedbackFile() {
  try {
    if (!fs.existsSync(FEEDBACK_FILE)) fs.writeFileSync(FEEDBACK_FILE, JSON.stringify({ items: [] }, null, 2), 'utf8');
  } catch (e) {
    console.error('初始化反馈文件失败：', e.message);
  }
}

function emptyStats() {
  return {
    games: 0, wins: 0, losses: 0, draws: 0,
    damageDealt: 0, damageTaken: 0, maxHit: 0, healing: 0, fullHpKills: 0, cardsPlayed: 0, skillsUsed: 0,
    resourcesGained: 0, mummiesSummoned: 0, kills: 0, defenses: 0, rounds: 0,
    tomatoesThrown: 0, tomatoesReceived: 0, eggsThrown: 0, eggsReceived: 0,
    ratingSum: 0, ratingCount: 0, starSum: 0, starCount: 0, threeStarGames: 0
  };
}
function emptyGauntletStats() {
  return { runs: 0, clears: 0, battles: 0, wins: 0, losses: 0, draws: 0, bestStreak: 0, maxClearedCount: 0, totalCoins: 0 };
}
function emptyBuckets() {
  const byCiv = {}, byHero = {};
  for (const id of Object.keys(CIVS)) byCiv[id] = emptyStats();
  for (const h of HEROES) byHero[h.id] = emptyStats();
  return { byCiv, byHero };
}
function normalizeBuckets(u) {
  const base = emptyBuckets();
  const hadBuckets = !!(u.byCiv && typeof u.byCiv === 'object' && u.byHero && typeof u.byHero === 'object');
  const oldCiv = u.byCiv && typeof u.byCiv === 'object' ? u.byCiv : {};
  const oldHero = u.byHero && typeof u.byHero === 'object' ? u.byHero : {};
  u.byCiv = {};
  for (const [id, stats] of Object.entries(base.byCiv)) {
    u.byCiv[id] = { ...stats, ...(oldCiv[id] || {}) };
  }
  u.byHero = {};
  for (const [id, stats] of Object.entries(base.byHero)) {
    u.byHero[id] = { ...stats, ...(oldHero[id] || {}) };
  }
  // 旧存档没有阵营/主角分栏时，至少把现有对局历史迁移进去，避免刚升级时全为 0。
  if (!hadBuckets && Array.isArray(u.history)) {
    for (const entry of u.history) {
      if (!entry) continue;
      if (u.byCiv[entry.civ]) addMatchToBucket(u.byCiv[entry.civ], entry);
      if (u.byHero[entry.heroId]) addMatchToBucket(u.byHero[entry.heroId], entry);
    }
  }
}

// ------------------------------------------------------------------ storage
fs.mkdirSync(DATA_DIR, { recursive: true });
let users = [];
/** @type {Map<string, any>} */
const usersById = new Map();
const usersByName = new Map(); // exact username -> user（用于区分 vc / VC）
const usersByLowerName = new Map(); // lowercase username -> [user...]（唯一时用于兼容旧的大小写不敏感登录）
const sessions = new Map();              // token -> { token, userId }
const connsByUser = new Map();           // userId -> Set<conn>
const rooms = new Map();                 // code -> room
const soloGames = new Map();             // gameId -> { game, ownerId, config, resultHandled }
const friendChats = new Map();           // pairKey -> friend message[]
let roomCounter = 0;

let usersLoadFailed = false;
function snapshotUsersOnStartup() {
  try {
    if (!fs.existsSync(USERS_FILE)) return;
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed && parsed.users);
    if (!Array.isArray(arr) || !arr.length) return;
    const snapDir = path.join(ROOT, '..', 'ops', 'backups', 'users-startup');
    fs.mkdirSync(snapDir, { recursive: true });
    const files = fs.readdirSync(snapDir).filter(f => f.endsWith('.json')).sort();
    const latest = files[files.length - 1];
    if (latest) {
      try { if (fs.readFileSync(path.join(snapDir, latest), 'utf8') === raw) return; } catch (_) {}
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(snapDir, `users-${stamp}.json`), raw, 'utf8');
    const all = fs.readdirSync(snapDir).filter(f => f.endsWith('.json')).sort();
    for (const f of all.slice(0, Math.max(0, all.length - 60))) {
      try { fs.unlinkSync(path.join(snapDir, f)); } catch (_) {}
    }
  } catch (e) {
    console.error('保存启动前用户快照失败：', e.message);
  }
}

function indexUserName(user) {
  usersByName.set(user.username, user);
  const key = user.username.toLowerCase();
  if (!usersByLowerName.has(key)) usersByLowerName.set(key, []);
  usersByLowerName.get(key).push(user);
}

function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
      const arr = Array.isArray(raw) ? raw : (raw.users || []);
      for (const u of arr) {
        if (!u || !u.id || !u.username) continue;
        u.guest = false;
        u.admin = !!u.admin;
        u.stats = { ...emptyStats(), ...(u.stats || {}) };
        u.history = Array.isArray(u.history) ? u.history.filter(h => h && typeof h === 'object').slice(0, HISTORY_LIMIT) : [];
        normalizeBuckets(u);
        u.tutorialDone = !!u.tutorialDone;
        u.starterCiv = CIVS[u.starterCiv] ? u.starterCiv : null;
        u.gauntlet = { ...emptyGauntletStats(), ...(u.gauntlet || {}) };
        if (Array.isArray(u.quickChat) && u.quickChat.length) {
          try { u.quickChat = normalizeQuickChatInput(u.quickChat); } catch (_) { u.quickChat = null; }
        } else {
          u.quickChat = null;
        }
        normalizeCollection(u, { backfillCoins: true });
        normalizeDecks(u);
        normalizeProgression(u);
        normalizeSpireProgress(u);
        u.roomCode = null; u.gameId = null;
        users.push(u);
        usersById.set(u.id, u);
        indexUserName(u);
      }
    }
  } catch (e) {
    usersLoadFailed = true;
    console.error('读取存档失败：', e.message);
  }
}
function normalizeFriendBooks() {
  for (const u of users) {
    const friends = new Set((Array.isArray(u.friends) ? u.friends : []).filter(id =>
      typeof id === 'string' && id !== u.id && usersById.has(id) && !usersById.get(id).guest));
    u.friends = [...friends];
    const seen = new Set();
    u.friendRequests = (Array.isArray(u.friendRequests) ? u.friendRequests : []).filter(r => {
      if (!r || typeof r.fromId !== 'string' || r.fromId === u.id || !usersById.has(r.fromId)) return false;
      if (u.friends.includes(r.fromId) || seen.has(r.fromId)) return false;
      seen.add(r.fromId);
      return true;
    }).map(r => ({ fromId: r.fromId, at: Number(r.at) || Date.now() }));
    if (typeof u.avatar !== 'string' || !/^(?:[A-Za-z0-9_-]+)\.(?:png|jpe?g|webp)$/i.test(u.avatar)
      || !fs.existsSync(path.join(AVATARS_DIR, path.basename(u.avatar)))) {
      u.avatar = null;
    }
    u.avatarVersion = Number(u.avatarVersion) || 0;
  }
}
function loadFriendChats() {
  try {
    if (!fs.existsSync(FRIEND_CHATS_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(FRIEND_CHATS_FILE, 'utf8'));
    for (const [key, list] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
      if (Array.isArray(list)) friendChats.set(key, list.filter(m => m && m.text).slice(-200));
    }
  } catch (e) {
    console.error('读取好友聊天记录失败：', e.message);
  }
}
function persistFriendChats() {
  try {
    fs.writeFileSync(FRIEND_CHATS_FILE, JSON.stringify(Object.fromEntries(friendChats)), 'utf8');
  } catch (e) {
    console.error('保存好友聊天记录失败：', e.message);
  }
}
snapshotUsersOnStartup();
loadUsers();
if (usersLoadFailed) {
  console.error('账号存档未能读取，已停止保存以避免覆盖原文件。请先修复或恢复 users.json。');
  process.exit(1);
}
fs.mkdirSync(AVATARS_DIR, { recursive: true });
normalizeFriendBooks();
persistUsers();
ensureFeedbackFile();
loadFriendChats();

function backupUsersFile() {
  try {
    if (!fs.existsSync(USERS_FILE)) return;
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed && parsed.users);
    // 只备份“可解析且至少有一个真实账号”的版本，避免把空文件/损坏文件覆盖成备份。
    if (Array.isArray(arr) && arr.length) fs.writeFileSync(USERS_FILE + '.bak', raw, 'utf8');
  } catch (_) {}
}
function persistUsers() {
  try {
    backupUsersFile();
    const arr = [...usersById.values()].filter(u => !u.guest).map(u => ({
      id: u.id, username: u.username, admin: !!u.admin, salt: u.salt, hash: u.hash,
      tutorialDone: !!u.tutorialDone, starterCiv: u.starterCiv || null,
      coins: Number(u.coins) || 0,
      collection: u.collection && typeof u.collection === 'object' ? u.collection : { cards: {}, followers: {} },
      showcase: u.showcase && typeof u.showcase === 'object' ? u.showcase : { cards: [], follower: null },
      decks: Array.isArray(u.decks) ? u.decks : [],
      decksRevision: Number(u.decksRevision) || 0,
      achievements: u.achievements && typeof u.achievements === 'object' ? u.achievements : {},
      cosmetics: u.cosmetics && typeof u.cosmetics === 'object' ? u.cosmetics : { frame: null, followerSkin: null },
      quickChat: Array.isArray(u.quickChat) && u.quickChat.length ? u.quickChat : null,
      gauntlet: { ...emptyGauntletStats(), ...(u.gauntlet || {}) },
      spireClears: Number(u.spireClears) || 0, spireRuns: u.spireRuns && typeof u.spireRuns === 'object' ? u.spireRuns : {},
      stats: u.stats, history: u.history || [], followerPitySpent: Number(u.followerPitySpent) || 0, byCiv: u.byCiv || {}, byHero: u.byHero || {}, createdAt: u.createdAt,
      friends: Array.isArray(u.friends) ? u.friends : [], friendRequests: Array.isArray(u.friendRequests) ? u.friendRequests : [],
      avatar: u.avatar || null, avatarVersion: Number(u.avatarVersion) || 0
    }));
    const tmp = USERS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ users: arr }, null, 2), 'utf8');
    fs.renameSync(tmp, USERS_FILE);
  } catch (e) {
    console.error('保存用户数据失败：', e.message);
  }
}

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 32).toString('hex');
}
function makeUser(username, password, guest = false) {
  const id = (guest ? 'g_' : 'u_') + crypto.randomBytes(6).toString('hex');
  const salt = guest ? null : crypto.randomBytes(12).toString('hex');
  const user = {
    id, username, admin: false, guest, salt,
    hash: guest ? null : hashPassword(password, salt),
    tutorialDone: false, starterCiv: null,
    coins: guest ? 0 : REGISTER_COIN_BONUS, collection: { cards: {}, followers: {} }, showcase: { cards: [], follower: null },
    decks: undefined, achievements: {}, cosmetics: { frame: null, followerSkin: null },
    quickChat: null, gauntlet: emptyGauntletStats(), spireClears: 0, spireRuns: {},
    stats: emptyStats(), history: [], followerPitySpent: 0, ...emptyBuckets(),
    friends: [], friendRequests: [], avatar: null, avatarVersion: 0,
    createdAt: Date.now(), roomCode: null, gameId: null
  };
  normalizeCollection(user);
  normalizeDecks(user);
  normalizeProgression(user);
  normalizeSpireProgress(user);
  return user;
}
function avatarUrl(u) {
  if (!u || !u.avatar) return '';
  return `/api/avatar/${encodeURIComponent(u.id)}?v=${Number(u.avatarVersion) || 0}`;
}
function publicUser(u) {
  return {
    id: u.id, username: u.username, admin: !!u.admin, guest: !!u.guest,
    tutorialDone: !!u.tutorialDone, starterCiv: u.starterCiv || null,
    coins: Number(u.coins) || 0,
    spireClears: Math.max(0, Math.floor(Number(u.spireClears) || 0)),
    spireWins: spireWinRecords(u),
    collection: { cards: { ...(u.collection && u.collection.cards) }, followers: { ...(u.collection && u.collection.followers) } },
    showcase: {
      cards: Array.isArray(u.showcase && u.showcase.cards) ? u.showcase.cards.slice(0, 3) : [],
      follower: (u.showcase && u.showcase.follower) || null
    },
    decks: Array.isArray(u.decks) ? u.decks.map(d => ({ ...d, cards: (d.cards || []).map(c => [c[0], c[1]]) })) : [],
    achievements: { ...(u.achievements || {}) },
    cosmetics: { frame: (u.cosmetics && u.cosmetics.frame) || null, followerSkin: (u.cosmetics && u.cosmetics.followerSkin) || null },
    stats: { ...emptyStats(), ...u.stats }, history: Array.isArray(u.history) ? u.history : [],
    followerPitySpent: Math.max(0, Math.floor(Number(u.followerPitySpent) || 0)),
    quickChat: userQuickChat(u), gauntlet: { ...emptyGauntletStats(), ...(u.gauntlet || {}) },
    byCiv: u.byCiv || {}, byHero: u.byHero || {}, createdAt: u.createdAt,
    avatar: avatarUrl(u)
  };
}
function publicProfile(u) {
  normalizeCollection(u);
  const stats = { ...emptyStats(), ...(u.stats || {}) };
  const rating = stats.ratingCount ? Math.round(stats.ratingSum / stats.ratingCount) : null;
  return {
    id: u.id, username: u.username, guest: !!u.guest, createdAt: u.createdAt, avatar: avatarUrl(u),
    online: isOnline(u.id), stats, rating,
    gauntlet: { ...emptyGauntletStats(), ...(u.gauntlet || {}) },
    spireClears: Math.max(0, Math.floor(Number(u.spireClears) || 0)),
    spireWins: spireWinRecords(u),
    byCiv: u.byCiv || {}, byHero: u.byHero || {},
    history: Array.isArray(u.history) ? u.history.slice(0, 10) : [],
    showcase: { cards: (u.showcase && Array.isArray(u.showcase.cards) ? u.showcase.cards : []).slice(0, 3), follower: (u.showcase && u.showcase.follower) || null },
    achievements: { ...(u.achievements || {}) },
    cosmetics: { frame: (u.cosmetics && u.cosmetics.frame) || null, followerSkin: (u.cosmetics && u.cosmetics.followerSkin) || null },
    collectionSummary: collectionSummary(u)
  };
}
function adminUserView(u) {
  normalizeCollection(u);
  normalizeProgression(u);
  const base = publicUser(u);
  return {
    ...base,
    admin: !!u.admin,
    online: isOnline(u.id),
    roomCode: u.roomCode || null,
    gameId: u.gameId || null,
    collectionSummary: collectionSummary(u)
  };
}
function removeUserAccount(target) {
  if (!target) return { ok: false, status: 404, error: '找不到这个账号' };
  if (target.admin) return { ok: false, status: 400, error: '管理员账号不能被删除' };
  if (target.roomCode) {
    const room = rooms.get(target.roomCode);
    if (room && room.status === 'playing') return { ok: false, status: 409, error: '该玩家正在进行联机对局，暂时不能删除账号' };
    if (room) leaveRoomInternal(target, room);
  }
  clearSolo(target, true);
  for (const [token, sess] of [...sessions]) if (sess && sess.userId === target.id) sessions.delete(token);
  const connSet = connsByUser.get(target.id);
  if (connSet) {
    for (const c of [...connSet]) { try { c.res.end(); } catch (_) {} }
    connsByUser.delete(target.id);
  }
  for (const u of usersById.values()) {
    if (u.id === target.id) continue;
    if (Array.isArray(u.friends)) u.friends = u.friends.filter(id => id !== target.id);
    if (Array.isArray(u.friendRequests)) u.friendRequests = u.friendRequests.filter(r => r && r.fromId !== target.id);
  }
  let chatsChanged = false;
  for (const key of [...friendChats.keys()]) {
    if (String(key).split('|').includes(target.id)) { friendChats.delete(key); chatsChanged = true; }
  }
  if (chatsChanged) persistFriendChats();
  usersById.delete(target.id);
  if (usersByName.get(target.username) === target) usersByName.delete(target.username);
  const lower = String(target.username || '').toLowerCase();
  const sameLower = (usersByLowerName.get(lower) || []).filter(u => u.id !== target.id);
  if (sameLower.length) usersByLowerName.set(lower, sameLower); else usersByLowerName.delete(lower);
  persistUsers();
  return { ok: true };
}
function createSession(user) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { token, userId: user.id, createdAt: Date.now() });
  return token;
}
function isOnline(userId) { return connsByUser.has(userId) && connsByUser.get(userId).size > 0; }
function friendPairKey(a, b) { return [a, b].sort().join('|'); }
function friendMessagesFor(a, b) { return friendChats.get(friendPairKey(a, b)) || []; }
function cleanFriendMessage(value) {
  const text = String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) throw new HttpError(400, '聊天内容不能为空');
  if (Array.from(text).length > FRIEND_CHAT_MAX_LENGTH) throw new HttpError(400, `聊天消息最多 ${FRIEND_CHAT_MAX_LENGTH} 个字`);
  return text;
}
function findUserByNameInput(value) {
  const name = sanitizeText(value, 24);
  if (!name) return null;
  const exact = usersByName.get(name);
  if (exact) return exact;
  const candidates = usersByLowerName.get(name.toLowerCase()) || [];
  return candidates.length === 1 ? candidates[0] : null;
}
function friendGameForSpectate(friend) {
  if (!friend || !isOnline(friend.id)) return null;
  if (friend.roomCode) {
    const room = rooms.get(friend.roomCode);
    if (room && room.game) return room.game;
  }
  if (friend.gameId) {
    const sg = soloGames.get(friend.gameId);
    if (sg && sg.game) return sg.game;
  }
  return null;
}
function friendActivityOf(u) {
  if (!u || !isOnline(u.id)) return { online: false, kind: 'offline', text: '离线', spectatable: false };
  const game = friendGameForSpectate(u);
  if (game) {
    const ended = !!game.ended;
    const solo = !u.roomCode;
    return {
      online: true, kind: ended ? 'ended' : 'game', text: ended ? '对局已结束' : (solo ? '单人征战中' : '对局中'),
      mode: game.mode || null, spectatable: !ended
    };
  }
  if (u.roomCode) return { online: true, kind: 'room', text: '在房间里', spectatable: false };
  return { online: true, kind: 'idle', text: '在线', spectatable: false };
}
function friendSnapshot(u) {
  const friends = (u.friends || []).map(id => {
    const f = usersById.get(id);
    if (!f) return null;
    return { id: f.id, username: f.username, avatar: avatarUrl(f), ...friendActivityOf(f) };
  }).filter(Boolean).sort((a, b) => Number(b.online) - Number(a.online) || a.username.localeCompare(b.username, 'zh'));
  const incoming = (u.friendRequests || []).map(r => {
    const f = usersById.get(r.fromId);
    return f ? { fromId: f.id, username: f.username, avatar: avatarUrl(f), at: Number(r.at) || 0 } : null;
  }).filter(Boolean);
  const outgoing = [...usersById.values()].filter(x => !x.guest && (x.friendRequests || []).some(r => r.fromId === u.id))
    .map(x => ({ id: x.id, username: x.username, avatar: avatarUrl(x) }));
  return { friends, incoming, outgoing, onlineCount: friends.filter(f => f.online).length };
}
function notifyFriendStates(userId) {
  const u = usersById.get(userId);
  if (!u || !Array.isArray(u.friends)) return;
  for (const id of u.friends) pushUser(id);
}
function pushFriendMessage(userId, payload) {
  const set = connsByUser.get(userId);
  if (!set) return;
  for (const conn of [...set]) sseSend(conn.res, 'friendMessage', payload);
}

// ------------------------------------------------------------------ sse
function sseSend(res, event, data) {
  try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch (e) { /* closed */ }
}
function pushUser(userId) {
  const set = connsByUser.get(userId);
  if (!set || !set.size) return;
  const user = usersById.get(userId);
  if (!user) return;
  let state;
  try { state = buildState(user); } catch (e) { console.error('buildState', e); return; }
  for (const conn of [...set]) sseSend(conn.res, 'state', state);
}
function pushRoomAll(room) {
  const ids = new Set();
  for (const s of room.seats) if (s.userId) ids.add(s.userId);
  for (const id of ids) pushUser(id);
}
function lobbyList() {
  return [...rooms.values()].filter(r => r.status === 'waiting').map(roomSummary).sort((a, b) => b.createdAt - a.createdAt);
}
function broadcastLobby() {
  const list = lobbyList();
  for (const set of connsByUser.values()) {
    for (const conn of [...set]) sseSend(conn.res, 'lobby', { rooms: list });
  }
}
function markPresence(userId, online) {
  const user = usersById.get(userId);
  if (!user) return;
  if (user.roomCode) {
    const room = rooms.get(user.roomCode);
    if (room) {
      if (room.game) {
        const p = room.game.players.find(x => x.userId === userId || x.id === userId);
        if (p) p.connected = online;
      }
      pushRoomAll(room);
      if (room.status === 'waiting') broadcastLobby();
    }
  } else if (user.gameId) {
    const sg = soloGames.get(user.gameId);
    if (sg) {
      const p = sg.game.players.find(x => x.userId === userId || x.id === userId);
      if (p) p.connected = online;
    }
  }
  notifyFriendStates(userId);
}

// ------------------------------------------------------------------ room helpers
function roomSummary(room) {
  return {
    code: room.code, name: room.name, mode: room.mode,
    hostName: room.hostName || (room.seats.find(s => s.userId) ? (usersById.get(room.seats.find(s => s.userId).userId)?.username || '') : ''),
    humans: room.seats.filter(s => s.userId).length,
    ais: room.seats.filter(s => s.isAI).length,
    openSeats: room.seats.filter(s => !s.userId && !s.isAI).length,
    capacity: room.seats.length,
    createdAt: room.createdAt
  };
}
function roomView(room, user) {
  const seatOf = room.seats.findIndex(s => s.userId === user.id);
  return {
    code: room.code, name: room.name, mode: room.mode, status: room.status,
    hostId: room.hostId, hostName: room.hostName || '',
    capacity: room.seats.length,
    roleConfig: room.mode === 'lord' ? (room.roleConfig || null) : null,
    yourSeat: seatOf,
    isHost: room.hostId === user.id,
    seats: room.seats.map((s, i) => {
      const u = s.userId ? usersById.get(s.userId) : null;
      return {
        seat: i, occupied: !!(s.userId || s.isAI), isAI: !!s.isAI, aiDifficulty: s.isAI ? (s.aiDifficulty || 'expert') : null,
        userId: s.userId || null, aiId: s.aiId || null,
        name: s.isAI ? s.aiName : (u ? u.username : null),
        connected: s.isAI ? true : (s.userId ? (s.userId === user.id ? true : isOnline(s.userId)) : false),
        isHost: s.userId != null && s.userId === room.hostId,
        isYou: s.userId === user.id,
        pick: s.pick ? { civ: s.pick.civ, heroId: s.pick.heroId, deckId: s.pick.deckId || null, deckName: s.pick.deckName || null } : null
      };
    }),
    chat: room.chat.filter(m => !m.toId || m.from === user.id || m.toId === user.id).slice(-50),
    gameId: room.game ? room.game.id : null,
    createdAt: room.createdAt
  };
}
function generateRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 100; tries++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += alphabet[crypto.randomInt(alphabet.length)];
    if (!rooms.has(code)) return code;
  }
  return 'R' + crypto.randomBytes(4).toString('hex').toUpperCase();
}
function makeAIPick(room, preferredCiv) {
  const usedHeroes = new Set(room.seats.filter(s => s.isAI && s.pick).map(s => s.pick.heroId));
  const usedNames = new Set(room.seats.filter(s => s.isAI).map(s => s.aiName));
  const allCivs = Object.keys(CIVS);
  const civs = preferredCiv
    ? [preferredCiv, ...allCivs.filter(c => c !== preferredCiv).sort(() => Math.random() - 0.5)]
    : allCivs.slice().sort(() => Math.random() - 0.5);
  let chosen = null;
  for (const civ of civs) {
    const heroes = HEROES.filter(h => h.civ === civ && !usedHeroes.has(h.id));
    if (heroes.length) { chosen = { civ, heroId: heroes[crypto.randomInt(heroes.length)].id }; break; }
  }
  if (!chosen) {
    const h = HEROES[crypto.randomInt(HEROES.length)];
    chosen = { civ: h.civ, heroId: h.id };
  }
  const names = CATALOG.aiNames[chosen.civ].filter(n => !usedNames.has(n));
  const fallbackName = chosen.civ === 'cn' ? '无名机关师' : (chosen.civ === 'eg' ? '无名祭司' : (chosen.civ === 'tide' ? '无名汐使' : (chosen.civ === 'chrono' ? '无名巡刻者' : (chosen.civ === 'ember' ? '无名守火者' : '无名技师'))));
  const aiName = names.length ? names[crypto.randomInt(names.length)] : fallbackName;
  return { pick: chosen, aiName };
}
function fillAISeat(room, seatIndex, preferredCiv) {
  const s = room.seats[seatIndex];
  if (!s || s.userId || s.isAI) return false;
  const { pick, aiName } = makeAIPick(room, preferredCiv);
  s.isAI = true;
  s.aiId = 'ai_' + room.code + '_' + seatIndex + '_' + crypto.randomBytes(2).toString('hex');
  s.aiName = aiName;
  s.pick = pick;
  s.connected = true;
  return true;
}
function resetRoomDraft(room) {
  room.status = 'waiting';
  for (const s of room.seats) {
    if (!s.isAI) { s.pick = null; s.userId = s.userId || null; }
  }
}
function leaveRoomInternal(user, room) {
  if (!room) return;
  const idx = room.seats.findIndex(s => s.userId === user.id);
  if (idx >= 0) {
    const s = room.seats[idx];
    s.userId = null; s.pick = null;
    user.roomCode = null;
  }
  const humans = room.seats.filter(s => s.userId);
  if (room.status === 'draft') resetRoomDraft(room);
  if (!humans.length) {
    rooms.delete(room.code);
    broadcastLobby();
    return;
  }
  if (!humans.some(s => s.userId === room.hostId)) {
    room.hostId = humans[0].userId;
    room.hostName = usersById.get(room.hostId)?.username || '';
  }
  if (room.status === 'waiting') {
    // 空位清理
  }
  pushRoomAll(room);
  broadcastLobby();
}
function clearSolo(user, abandon = true) {
  if (!user || !user.gameId) return;
  const sg = soloGames.get(user.gameId);
  if (sg) {
    const g = sg.game;
    if (!g.ended) {
      if (g.pendingTimer) clearTimeout(g.pendingTimer);
      g.pending = null;
      g.ended = true;
    }
    if (abandon) soloGames.delete(user.gameId);
  }
  user.gameId = null;
}
function stopGameForUser(user) { clearSolo(user, true); }

// ------------------------------------------------------------------ game state view
function buildGameView(game, user) {
  normalizeCollection(user);
  const view = game.getView(user.id);
  view.room = user.roomCode || null;
  view.historyCount = game.logSeq;
  view.isRoomGame = !!user.roomCode;
  view.ornaments = {
    cards: (user.showcase && Array.isArray(user.showcase.cards) ? user.showcase.cards : []).slice(0, 3),
    follower: (user.showcase && user.showcase.follower) || null
  };
  if (game.ended) {
    view.coinReward = view.winnerTeam == null ? SHOP_CONFIG.coins.draw
      : (view.won ? SHOP_CONFIG.coins.win : SHOP_CONFIG.coins.loss);
    if (!game.isTutorial) {
      const result = game.getResult();
      const me = [...(result.teamA || []), ...(result.teamB || []), ...(result.teamC || [])].find(p => p.userId === user.id);
      if (me) {
        const summary = computeMatchStars(result, me);
        const entry = (user.history || []).find(h => h && h.id === game.id);
        summary.achievementsUnlocked = entry && Array.isArray(entry.achievementsUnlocked) ? entry.achievementsUnlocked : [];
        view.matchSummary = summary;
      }
    }
  }
  return view;
}
function buildState(user) {
  let room = null, game = null;
  if (user.roomCode) {
    const r = rooms.get(user.roomCode);
    if (r) {
      room = roomView(r, user);
      if (r.game) game = buildGameView(r.game, user);
    } else user.roomCode = null;
  } else if (user.gameId) {
    const sg = soloGames.get(user.gameId);
    if (sg) {
      game = buildGameView(sg.game, user);
      if (sg.campaign) {
        game.campaign = gauntletCampaignView(sg.campaign);
        if (sg.game.ended && sg.campaign.lastReward != null) game.coinReward = sg.campaign.lastReward;
      }
    } else user.gameId = null;
  }
  return { user: publicUser(user), room, game, lobby: lobbyList(), friends: friendSnapshot(user) };
}
function buildSpectateView(game, viewer, friend) {
  const view = game.getView('spectate_' + viewer.id);
  view.isSpectator = true;
  view.room = friend.roomCode || null;
  view.isRoomGame = !!friend.roomCode;
  view.spectatorOwner = { id: friend.id, username: friend.username, avatar: avatarUrl(friend) };
  return view;
}
function pushAllForRoomGame(room) {
  pushRoomAll(room);
}

// ------------------------------------------------------------------ stats / end handling
function applyGameResultToUser(u, result, isTutorial, online = false, options = {}) {
  if (!u) return;
  if (isTutorial) {
    if (result.humanWonTutorial) {
      u.tutorialDone = true;
      if (!u.starterCiv) u.starterCiv = result.tutorialCiv || null;
    }
    persistUsers();
    return;
  }
  const me = [...(result.teamA || []), ...(result.teamB || []), ...(result.teamC || [])].find(p => p.userId === u.id);
  if (!me) return;
  if (!Array.isArray(u.history)) u.history = [];
  if (result.gameId && u.history.some(h => h && h.id === result.gameId)) return;
  u.stats = { ...emptyStats(), ...(u.stats || {}) };
  if (!u.byCiv || typeof u.byCiv !== 'object') u.byCiv = emptyBuckets().byCiv;
  if (!u.byHero || typeof u.byHero !== 'object') u.byHero = emptyBuckets().byHero;
  const entry = buildHistoryEntry(result, me, { online });
  const stars = computeMatchStars(result, me);
  entry.stars = stars.stars;
  entry.starDetail = stars;
  if (options.gauntletStage != null) {
    entry.gauntletStage = Number(options.gauntletStage) || 0;
    entry.gauntletTotal = Number(options.gauntletTotal) || 0;
  }
  addMatchToBucket(u.stats, entry);
  u.byCiv[me.civ] = { ...emptyStats(), ...(u.byCiv[me.civ] || {}) };
  u.byHero[me.heroId] = { ...emptyStats(), ...(u.byHero[me.heroId] || {}) };
  addMatchToBucket(u.byCiv[me.civ], entry);
  addMatchToBucket(u.byHero[me.heroId], entry);
  normalizeProgression(u);
  unlockAchievements(u, result, me, entry, options);
  const coinReward = options.coinReward != null ? Math.max(0, Math.round(Number(options.coinReward) || 0)) : (SHOP_CONFIG.coins[entry.result] || 0);
  entry.coinsEarned = coinReward;
  normalizeCollection(u);
  u.coins = Math.max(0, (Number(u.coins) || 0) + coinReward);
  u.history.unshift(entry);
  if (u.history.length > HISTORY_LIMIT) u.history.length = HISTORY_LIMIT;
  persistUsers();
}
function handleRoomGameEnd(room, result) {
  room.status = 'ended';
  const resultUserIds = new Set(room.seats.map(s => s.userId).filter(Boolean));
  if (room.game) for (const p of room.game.players) if (p.userId) resultUserIds.add(p.userId);
  for (const uid of resultUserIds) {
    const u = usersById.get(uid);
    if (u) applyGameResultToUser(u, result, false, true);
  }
  // finishGame 会触发 notify，onUpdate 会把新状态推给玩家
}
function handleSoloGameEnd(sg, result) {
  if (sg.resultHandled) return;
  sg.resultHandled = true;
  const u = usersById.get(sg.ownerId);
  if (!u) return;
  if (sg.campaign) {
    handleGauntletGameEnd(sg, result);
    return;
  }
  applyGameResultToUser(u, result, result.isTutorial, false);
  if (result.isTutorial && result.humanWonTutorial) {
    pushUser(u.id);
  }
}
function handleGauntletGameEnd(sg, result) {
  const u = usersById.get(sg.ownerId);
  const campaign = sg.campaign;
  if (!u || !campaign) return;
  const human = [...(result.teamA || []), ...(result.teamB || []), ...(result.teamC || [])].find(p => p.userId === u.id);
  if (!human) return;
  const won = result.winnerTeam != null && human.team === result.winnerTeam;
  const draw = result.winnerTeam == null;
  const stage = campaign.stageIndex + 1;
  const total = campaign.total;
  const final = stage >= total;
  if (won) {
    campaign.streak = (campaign.streak || 0) + 1;
    campaign.awaitingNext = !final;
    campaign.cleared = final;
    campaign.finished = final;
  } else {
    campaign.streak = 0;
    campaign.awaitingNext = false;
    campaign.cleared = false;
    campaign.finished = true;
  }
  const reward = won ? gauntletStageReward(campaign.stageIndex) : (draw ? SHOP_CONFIG.coins.draw : SHOP_CONFIG.coins.loss);
  campaign.lastReward = reward;
  campaign.coinsEarned = (Number(campaign.coinsEarned) || 0) + reward;
  const g = { ...emptyGauntletStats(), ...(u.gauntlet || {}) };
  g.battles += 1;
  if (won) g.wins += 1;
  else if (draw) g.draws += 1;
  else g.losses += 1;
  if (won) g.bestStreak = Math.max(g.bestStreak, campaign.streak);
  if (won && final) {
    g.clears += 1;
    g.maxClearedCount = Math.max(g.maxClearedCount, total);
  }
  g.totalCoins += reward;
  u.gauntlet = g;
  applyGameResultToUser(u, result, false, false, {
    coinReward: reward,
    gauntletStage: stage,
    gauntletTotal: total,
    gauntletCleared: !!campaign.cleared
  });
  persistUsers();
}

// ------------------------------------------------------------------ game creation
function validPick(civ, heroId) {
  const hero = HERO_BY_ID[heroId];
  return !!(hero && hero.civ === civ && CIVS[civ]);
}
function normalizeLordRoleConfig(input) {
  const src = input && typeof input === 'object' ? input : {};
  const read = (key, fallback) => {
    const value = src[key] === undefined || src[key] === null || src[key] === '' ? fallback : src[key];
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) throw new GameError('身份配比必须是整数');
    return n;
  };
  const loyalist = read('loyalist', 1);
  const rebel = read('rebel', 2);
  const renegade = read('renegade', 1);
  if (renegade > 1) throw new GameError('内奸最多只能有 1 名');
  if (loyalist > 6 || rebel > 8) throw new GameError('忠臣或反贼数量超过上限');
  const total = 1 + loyalist + rebel + renegade;
  if (total < 2) throw new GameError('身份局至少需要 2 名角色');
  if (total > 10) throw new GameError('身份局最多支持 10 名角色');
  if (!rebel && !renegade) throw new GameError('身份局至少需要 1 名反贼或内奸');
  return {
    total,
    counts: { lord: 1, loyalist, rebel, renegade, total },
    roles: ['lord', ...Array.from({ length: loyalist }, () => 'loyalist'), ...Array.from({ length: rebel }, () => 'rebel'), ...Array.from({ length: renegade }, () => 'renegade')]
  };
}
function effectiveSoloAiDifficulty(user, difficulty) {
  if (difficulty === 'hard' || difficulty === 'expert') return difficulty;
  const games = Math.max(0, Number(user && user.stats && user.stats.games) || 0);
  return games < ROOKIE_AI_GAMES ? 'easy' : difficulty;
}
function makeSoloPlayers(user, body) {
  if (body.mode === 'tutorial') {
    const tutorialCiv = body.tutorialCiv === 'eg' ? 'eg' : 'cn';
    const humanHero = tutorialCiv === 'cn' ? 'machao' : 'ramesses';
    const aiCiv = tutorialCiv === 'cn' ? 'eg' : 'cn';
    const aiHero = aiCiv === 'cn' ? 'machao' : 'ramesses';
    return {
      mode: 'tutorial', tutorialCiv, difficulty: 'easy',
      config: { mode: 'tutorial', tutorialCiv },
      players: [
        { id: user.id, userId: user.id, name: user.username, isAI: false, civ: tutorialCiv, heroId: humanHero, seat: 0, team: 'A' },
        { id: 'ai_tutorial_' + crypto.randomBytes(3).toString('hex'), name: tutorialCiv === 'cn' ? '试炼·法老' : '试炼·马超', isAI: true, difficulty: 'easy', civ: aiCiv, heroId: aiHero, seat: 1, team: 'B' }
      ]
    };
  }
  const mode = body.mode === '2v2' ? '2v2' : (body.mode === 'lord' ? 'lord' : '1v1');
  const difficulty = ['easy', 'normal', 'hard', 'expert'].includes(body.difficulty) ? body.difficulty : 'normal';
  const aiDifficulty = effectiveSoloAiDifficulty(user, difficulty);
  if (!validPick(body.civ, body.heroId)) throw new GameError('请选择合法的文明与武将');
  const roleSetup = mode === 'lord' ? normalizeLordRoleConfig(body.roleConfig) : null;
  const selectedDeck = resolveDeckForGame(user, body.deckId, body.civ);
  const n = mode === '2v2' ? 4 : (mode === 'lord' ? roleSetup.total : 2);
  const picks = [{ civ: body.civ, heroId: body.heroId }];
  const usedHeroes = new Set([body.heroId]);
  const usedNames = new Set();
  function pickAI() {
    const order = Object.keys(CIVS).sort(() => Math.random() - 0.5);
    let chosen = null;
    for (const civ of order) {
      const hs = HEROES.filter(h => h.civ === civ && !usedHeroes.has(h.id));
      if (hs.length) { const h = hs[crypto.randomInt(hs.length)]; chosen = { civ, heroId: h.id }; break; }
    }
    if (!chosen) { const h = HEROES.filter(h => !usedHeroes.has(h.id))[0] || HEROES[0]; chosen = { civ: h.civ, heroId: h.id }; }
    usedHeroes.add(chosen.heroId);
    const names = CATALOG.aiNames[chosen.civ].filter(x => !usedNames.has(x));
    const name = names.length ? names[crypto.randomInt(names.length)] : '时空旅者';
    usedNames.add(name);
    return { ...chosen, name };
  }
  const players = [{ id: user.id, userId: user.id, name: user.username, isAI: false, civ: body.civ, heroId: body.heroId, seat: 0, team: 'A', deck: selectedDeck ? selectedDeck.cards : null, deckId: selectedDeck ? selectedDeck.id : null, deckName: selectedDeck ? selectedDeck.name : null }];
  for (let seat = 1; seat < n; seat++) {
    const ai = pickAI();
    players.push({
      id: 'ai_' + crypto.randomBytes(4).toString('hex'), name: ai.name, isAI: true, difficulty: aiDifficulty,
      civ: ai.civ, heroId: ai.heroId, seat,
      team: mode === '2v2' ? (seat % 2 === 0 ? 'A' : 'B') : (mode === 'lord' ? 'A' : 'B')
    });
  }
  return {
    mode, difficulty,
    config: { mode, difficulty, civ: body.civ, heroId: body.heroId, roleConfig: roleSetup ? roleSetup.counts : null, deckId: selectedDeck ? selectedDeck.id : null, deckName: selectedDeck ? selectedDeck.name : null },
    roleConfig: roleSetup ? roleSetup.counts : null,
    roleList: roleSetup ? roleSetup.roles : null,
    deckId: selectedDeck ? selectedDeck.id : null,
    players
  };
}
function attachGameCallbacks(game, onUpdate, onEnd) {
  game.onUpdate = onUpdate;
  game.onEnd = onEnd;
}
function startSolo(user, body) {
  if (body && body.mode === 'gauntlet') return startGauntlet(user, body);
  if (body && body.mode === 'lord' && !user.tutorialDone) throw new HttpError(403, '先完成 2 人新手教学，再解锁身份局');
  if (user.roomCode) {
    const r = rooms.get(user.roomCode);
    if (r && r.status === 'playing') throw new GameError('你正在联机对局中，请先完成当前对局');
    if (r) leaveRoomInternal(user, r);
  }
  clearSolo(user, true);
  const setup = makeSoloPlayers(user, body);
  const sg = { game: null, ownerId: user.id, config: setup.config, resultHandled: false };
  const game = new Game({
    id: 'solo_' + crypto.randomBytes(5).toString('hex'),
    mode: setup.mode, difficulty: setup.difficulty, isTutorial: setup.mode === 'tutorial', tutorialCiv: setup.tutorialCiv,
    roleConfig: setup.roleConfig, roleList: setup.roleList,
    startingSeat: setup.mode === 'tutorial' ? 0 : crypto.randomInt(0, setup.players.length),
    isOnline: false, actionTimeoutMs: 0, aiPaceMs: AI_PACE_MS, players: setup.players
  });
  sg.game = game;
  attachGameCallbacks(game,
    () => { pushUser(user.id); },
    (result) => { handleSoloGameEnd(sg, result); }
  );
  soloGames.set(game.id, sg);
  user.gameId = game.id;
  // 让首次 notify 时对局已经挂到 user 上
  Promise.resolve().then(() => game.start()).catch(err => handleGameFatal(game, err, 'solo', user));
  return game;
}
function handleGameFatal(game, err, kind, user) {
  console.error('[GAME FATAL]', err);
  if (game.ended) return;
  try {
    game.addLog('info', '对局出现异常，已安全结束。', {});
    game.finishGame(null, '系统异常');
  } catch (e) {
    game.ended = true;
    try { game.onEnd(game.getResult()); } catch (_) {}
    try { game.onUpdate(game); } catch (_) {}
  }
}
function gauntletStageReward(stageIndex) {
  return GAUNTLET.baseReward + Math.max(0, Number(stageIndex) || 0) * GAUNTLET.rewardStep;
}
function gauntletCampaignView(campaign) {
  if (!campaign) return null;
  const current = campaign.lineup[campaign.stageIndex] || null;
  const next = campaign.lineup[campaign.stageIndex + 1] || null;
  const opp = (o) => o ? {
    name: o.name, civ: o.civ, heroId: o.heroId,
    difficulty: o.difficulty, bonusHp: o.bonusHp, reward: o.reward
  } : null;
  return {
    id: campaign.id,
    total: campaign.total,
    stage: campaign.stageIndex + 1,
    stageIndex: campaign.stageIndex,
    reward: gauntletStageReward(campaign.stageIndex),
    coinsEarned: campaign.coinsEarned || 0,
    streak: campaign.streak || 0,
    awaitingNext: !!campaign.awaitingNext,
    finished: !!campaign.finished,
    cleared: !!campaign.cleared,
    lastReward: campaign.lastReward == null ? null : campaign.lastReward,
    opponent: opp(current),
    nextOpponent: opp(next)
  };
}
function makeGauntletCampaign(user, body) {
  if (!validPick(body.civ, body.heroId)) throw new GameError('请选择合法的文明与武将');
  let count = Math.floor(Number(body.count));
  if (!Number.isFinite(count)) count = GAUNTLET.defaultCount;
  count = Math.max(GAUNTLET.minCount, Math.min(GAUNTLET.maxCount, count));
  const usedHeroes = new Set([body.heroId]);
  const usedNames = new Set([user.username]);
  const selectedDeck = resolveDeckForGame(user, body.deckId, body.civ);
  const earlyDifficulty = effectiveSoloAiDifficulty(user, 'normal');
  const lineup = [];
  for (let index = 0; index < count; index++) {
    const pool = HEROES.filter(h => !usedHeroes.has(h.id));
    const h = pool[crypto.randomInt(pool.length)];
    usedHeroes.add(h.id);
    const names = (CATALOG.aiNames[h.civ] || []).filter(n => !usedNames.has(n));
    const name = names.length ? names[crypto.randomInt(names.length)] : `守关人${index + 1}`;
    usedNames.add(name);
    lineup.push({
      civ: h.civ, heroId: h.id, name,
      difficulty: index === count - 1 ? 'hard' : earlyDifficulty,
      bonusHp: index,
      reward: gauntletStageReward(index)
    });
  }
  return {
    id: 'gauntlet_' + crypto.randomBytes(4).toString('hex'),
    civ: body.civ, heroId: body.heroId, deckId: selectedDeck ? selectedDeck.id : null, deck: selectedDeck ? selectedDeck.cards : null, deckName: selectedDeck ? selectedDeck.name : null,
    total: count, stageIndex: 0, lineup,
    streak: 0, coinsEarned: 0, lastReward: null,
    awaitingNext: false, finished: false, cleared: false, startedAt: Date.now()
  };
}
function startGauntletStage(user, campaign, stageIndex) {
  if (!campaign || stageIndex < 0 || stageIndex >= campaign.total) throw new GameError('闯关进度无效');
  clearSolo(user, true);
  campaign.stageIndex = stageIndex;
  campaign.awaitingNext = false;
  campaign.finished = false;
  campaign.cleared = false;
  campaign.lastReward = null;
  const opp = campaign.lineup[stageIndex];
  const players = [
    { id: user.id, userId: user.id, name: user.username, isAI: false, civ: campaign.civ, heroId: campaign.heroId, seat: 0, team: 'A', deck: campaign.deck || null, deckId: campaign.deckId || null, deckName: campaign.deckName || null },
    { id: 'ai_' + crypto.randomBytes(4).toString('hex'), name: opp.name, isAI: true, difficulty: opp.difficulty, civ: opp.civ, heroId: opp.heroId, seat: 1, team: 'B', bonusHp: opp.bonusHp }
  ];
  const sg = {
    game: null, ownerId: user.id, resultHandled: false, campaign,
    config: { mode: 'gauntlet', civ: campaign.civ, heroId: campaign.heroId, count: campaign.total, stage: stageIndex + 1, deckId: campaign.deckId || null, deckName: campaign.deckName || null }
  };
  const game = new Game({
    id: 'solo_' + crypto.randomBytes(5).toString('hex'),
    mode: 'gauntlet', difficulty: opp.difficulty,
    startingSeat: crypto.randomInt(0, 2),
    isOnline: false, actionTimeoutMs: 0, aiPaceMs: AI_PACE_MS, players
  });
  sg.game = game;
  attachGameCallbacks(game,
    () => { pushUser(user.id); },
    (result) => { handleSoloGameEnd(sg, result); }
  );
  soloGames.set(game.id, sg);
  user.gameId = game.id;
  Promise.resolve().then(() => game.start()).catch(err => handleGameFatal(game, err, 'gauntlet', user));
  return game;
}
function startGauntlet(user, body) {
  if (user.roomCode) {
    const r = rooms.get(user.roomCode);
    if (r && r.status === 'playing') throw new GameError('你正在联机对局中，请先完成当前对局');
    if (r) leaveRoomInternal(user, r);
  }
  const campaign = makeGauntletCampaign(user, body);
  const gauntlet = { ...emptyGauntletStats(), ...(user.gauntlet || {}) };
  gauntlet.runs += 1;
  user.gauntlet = gauntlet;
  persistUsers();
  return startGauntletStage(user, campaign, 0);
}

function startRoomGame(room) {
  const teamFor = (i) => (room.mode === '2v2' ? (i % 2 === 0 ? 'A' : 'B') : (room.mode === 'lord' ? 'A' : (i === 0 ? 'A' : 'B')));
  let roleConfig = null, roleList = null;
  if (room.mode === 'lord') {
    const parsed = normalizeLordRoleConfig(room.roleConfig);
    if (parsed.total !== room.seats.length) throw new GameError('身份配比与座位数不一致，请房主重新调整身份配比');
    roleConfig = parsed.counts;
    roleList = parsed.roles;
    room.roleConfig = roleConfig;
  }
  const players = room.seats.map((s, i) => {
    if (s.isAI) {
      return {
        id: s.aiId, userId: null, name: s.aiName, isAI: true, filledAI: true, difficulty: s.aiDifficulty || 'expert',
        civ: s.pick.civ, heroId: s.pick.heroId, seat: i, team: teamFor(i)
      };
    }
    const u = usersById.get(s.userId);
    let selectedDeck = null;
    if (s.pick && s.pick.deckId) {
      try { selectedDeck = resolveDeckForGame(u, s.pick.deckId, s.pick.civ); }
      catch (_) { selectedDeck = null; }
    }
    return {
      id: u.id, userId: u.id, name: u.username, isAI: false, difficulty: 'normal',
      civ: s.pick.civ, heroId: s.pick.heroId, seat: i, team: teamFor(i),
      deck: selectedDeck ? selectedDeck.cards : null, deckId: selectedDeck ? selectedDeck.id : null, deckName: selectedDeck ? selectedDeck.name : null
    };
  });
  const game = new Game({
    id: 'room_' + room.code + '_' + crypto.randomBytes(3).toString('hex'),
    mode: room.mode === '2v2' ? '2v2' : (room.mode === 'lord' ? 'lord' : '1v1'), difficulty: 'normal',
    roleConfig, roleList,
    startingSeat: crypto.randomInt(0, players.length),
    isOnline: true, actionTimeoutMs: ONLINE_TIMEOUT_MS, afkVoteWindowMs: AFK_VOTE_WINDOW_MS, aiPaceMs: AI_PACE_MS, difficulty: room.mode === '2v2' && room.seats.some(s => s.isAI) ? 'expert' : 'normal', players
  });
  attachGameCallbacks(game,
    () => pushRoomAll(room),
    (result) => handleRoomGameEnd(room, result)
  );
  room.game = game;
  game.onAfkVotedOut = (target) => {
    const user = target && target.userId ? usersById.get(target.userId) : null;
    if (!user) return;
    const roomRef = user.roomCode ? rooms.get(user.roomCode) : null;
    if (roomRef && roomRef.game === game) {
      target.connected = false;
      leaveRoomInternal(user, roomRef);
      pushUser(user.id);
    }
  };
  room.status = 'playing';
  room.gameStartedAt = Date.now();
  pushRoomAll(room);
  Promise.resolve().then(() => game.start()).catch(err => handleGameFatal(game, err, 'room', null));
  return game;
}

// ------------------------------------------------------------------ http utilities
function isPrivateIpv4(addr) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(addr || '');
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
function getNetworkInfo() {
  const urls = [];
  try {
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      for (const n of list || []) {
        if (n.family !== 'IPv4' || n.internal || String(n.address).startsWith('169.254.')) continue;
        urls.push({
          name, address: n.address, url: `http://${n.address}:${serverPort}`,
          private: isPrivateIpv4(n.address), kind: isPrivateIpv4(n.address) ? 'lan' : 'other'
        });
      }
    }
  } catch (e) {}
  // 优先普通家庭/办公室局域网地址，其次才是 Radmin 等虚拟局域网
  urls.sort((a, b) => Number(b.private) - Number(a.private));
  return { port: serverPort, localUrl: `http://localhost:${serverPort}`, urls, primaryUrl: urls[0] ? urls[0].url : null };
}
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}
function readJson(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, '请求内容过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const obj = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(obj && typeof obj === 'object' ? obj : {});
      } catch (e) { reject(new HttpError(400, 'JSON 格式错误')); }
    });
    req.on('error', (e) => reject(new HttpError(400, e.message)));
  });
}
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function parseAuth(req, urlObj) {
  let token = null;
  const h = req.headers['authorization'];
  if (h && /^Bearer\s+/i.test(h)) token = h.replace(/^Bearer\s+/i, '').trim();
  if (!token && urlObj) token = urlObj.searchParams.get('token');
  if (!token) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  const user = usersById.get(sess.userId);
  if (!user) return null;
  return { user, token };
}
function requireUser(req, urlObj) {
  const auth = parseAuth(req, urlObj);
  if (!auth) throw new HttpError(401, '请先登录');
  return auth;
}
function requireAccount(auth) {
  if (auth.user.guest) throw new HttpError(403, '联机功能需要注册并登录账号');
}
function requireAdmin(auth) {
  if (!auth || !auth.user || !auth.user.admin) throw new HttpError(403, '仅管理员可访问该功能');
}
function sanitizeText(s, max = 200) {
  return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// ------------------------------------------------------------------ static files
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8'
};
function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method Not Allowed'); return; }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); res.end('Bad Request'); return; }
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel.includes('\0')) { res.writeHead(400); res.end('Bad Request'); return; }
  const filePath = path.resolve(PUBLIC_DIR, '.' + rel);
  const relCheck = path.relative(PUBLIC_DIR, filePath);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      // 单页应用：文件不存在时仅在非资源请求上回退 index.html
      if (!path.extname(rel)) {
        const idx = path.join(PUBLIC_DIR, 'index.html');
        return fs.readFile(idx, (e2, buf) => {
          if (e2) { res.writeHead(404); res.end('Not Found'); return; }
          res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
          res.end(req.method === 'HEAD' ? undefined : buf);
        });
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not Found'); return;
    }
    const ext = path.extname(filePath).toLowerCase();
    // 保留 no-cache（替换素材后刷新即可更新），但提供 ETag / Last-Modified 让浏览器缓存可以命中 304，
    // 这样后台预载过的卡牌、头像与脚本不用在对局开始前重新下载一遍大文件。
    const etag = `"${st.size}-${Math.floor(st.mtimeMs)}"`;
    const lastModified = st.mtime.toUTCString();
    const cacheHeaders = { 'Cache-Control': 'no-cache', ETag: etag, 'Last-Modified': lastModified };
    const ifNoneMatch = req.headers['if-none-match'];
    const ifModifiedSince = req.headers['if-modified-since'];
    const mtimeSecond = Math.floor(st.mtimeMs / 1000) * 1000;
    const notModified = (ifNoneMatch && ifNoneMatch.split(',').map(v => v.trim()).includes(etag))
      || (!ifNoneMatch && ifModifiedSince && Number.isFinite(Date.parse(ifModifiedSince)) && Date.parse(ifModifiedSince) >= mtimeSecond);
    if (notModified) { res.writeHead(304, cacheHeaders); res.end(); return; }
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, ...cacheHeaders };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filePath).on('error', () => { try { res.destroy(); } catch (_) {} }).pipe(res);
  });
}

// ------------------------------------------------------------------ API handlers
async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;
  try {
    if (pathname === '/api/catalog' && method === 'GET') return sendJson(res, 200, {
    ...CATALOG,
    deckBuilder: deckBuilderCatalog(),
    achievements: publicAchievements(),
    cosmetics: COSMETICS,
    starRules: STAR_RULES
  });
    if (pathname.startsWith('/api/avatar/') && (method === 'GET' || method === 'HEAD')) {
      let targetId = '';
      try { targetId = decodeURIComponent(pathname.slice('/api/avatar/'.length)); } catch (e) { throw new HttpError(400, '头像地址不正确'); }
      const target = usersById.get(targetId);
      if (!target || !target.avatar) throw new HttpError(404, '还没有上传头像');
      const filePath = path.join(AVATARS_DIR, path.basename(target.avatar));
      let st;
      try { st = fs.statSync(filePath); } catch (e) { throw new HttpError(404, '头像文件不存在'); }
      const mime = AVATAR_MIME_BY_EXT[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': mime, 'Content-Length': st.size, 'Cache-Control': 'no-cache',
        ETag: `"avatar-${st.size}-${Math.floor(st.mtimeMs)}"`
      });
      if (method === 'HEAD') { res.end(); return; }
      fs.createReadStream(filePath).on('error', () => { try { res.destroy(); } catch (_) {} }).pipe(res);
      return;
    }
    if (pathname === '/api/network' && method === 'GET') return sendJson(res, 200, getNetworkInfo());
    if (pathname === '/api/register' && method === 'POST') {
      const body = await readJson(req);
      const username = sanitizeText(body.username, 24);
      const password = String(body.password || '');
      if (!/^[\u4e00-\u9fa5A-Za-z0-9_·\-]{2,14}$/.test(username)) throw new HttpError(400, '用户名需为 2-14 位中文、字母、数字、下划线或短横线');
      if (password.length < 4 || password.length > 40) throw new HttpError(400, '密码长度需为 4-40 位');
      const lowerName = username.toLowerCase();
      if (usersByName.has(username) || (usersByLowerName.get(lowerName) || []).length) throw new HttpError(409, '这个用户名已经被使用了');
      const user = makeUser(username, password, false);
      usersById.set(user.id, user);
      indexUserName(user);
      persistUsers();
      const token = createSession(user);
      return sendJson(res, 200, { token, state: buildState(user) });
    }
    if (pathname === '/api/login' && method === 'POST') {
      const body = await readJson(req);
      const username = sanitizeText(body.username, 24);
      const password = String(body.password || '');
      let user = usersByName.get(username);
      if (!user) {
        const candidates = usersByLowerName.get(username.toLowerCase()) || [];
        if (candidates.length === 1) user = candidates[0];
        else if (candidates.length > 1) throw new HttpError(401, '用户名区分大小写，请输入完整的大小写');
      }
      if (!user || user.guest) throw new HttpError(401, '用户名或密码不正确');
      const hash = hashPassword(password, user.salt);
      const a = Buffer.from(hash, 'hex'), b = Buffer.from(user.hash, 'hex');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpError(401, '用户名或密码不正确');
      const token = createSession(user);
      return sendJson(res, 200, { token, state: buildState(user) });
    }
    if (pathname === '/api/guest' && method === 'POST') {
      let name;
      do { name = '游客' + String(crypto.randomInt(1000, 10000)); } while ([...usersById.values()].some(u => u.username === name));
      const user = makeUser(name, null, true);
      usersById.set(user.id, user);
      const token = createSession(user);
      return sendJson(res, 200, { token, state: buildState(user) });
    }
    if (pathname === '/api/events' && method === 'GET') {
      const auth = parseAuth(req, urlObj);
      if (!auth) { res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Unauthorized'); return; }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('retry: 2000\n\n');
      const conn = { res, token: auth.token, userId: auth.user.id };
      if (!connsByUser.has(auth.user.id)) connsByUser.set(auth.user.id, new Set());
      connsByUser.get(auth.user.id).add(conn);
      const wasOnline = connsByUser.get(auth.user.id).size > 1;
      const heartbeat = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 18000);
      const cleanup = () => {
        clearInterval(heartbeat);
        const set = connsByUser.get(auth.user.id);
        if (set) { set.delete(conn); if (!set.size) connsByUser.delete(auth.user.id); }
        if (!connsByUser.has(auth.user.id)) markPresence(auth.user.id, false);
      };
      req.on('close', cleanup);
      res.on('error', cleanup);
      // 首次同步
      try { sseSend(res, 'state', buildState(auth.user)); } catch (e) {}
      try { sseSend(res, 'lobby', { rooms: lobbyList() }); } catch (e) {}
      if (!wasOnline) markPresence(auth.user.id, true);
      return;
    }
    if (pathname === '/api/me' && method === 'GET') {
      const auth = requireUser(req, urlObj);
      return sendJson(res, 200, buildState(auth.user));
    }
    if (pathname === '/api/spire/result' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const applied = applySpireRunResult(auth.user, body);
      if (!applied.ok) throw new HttpError(applied.status || 400, applied.error || '爬塔结算失败');
      normalizeProgression(auth.user);
      normalizeSpireProgress(auth.user);
      if (!auth.user.guest) persistUsers();
      pushUser(auth.user.id);
      return sendJson(res, 200, {
        ok: true, duplicate: !!applied.duplicate, addedCoins: applied.duplicate ? 0 : (applied.coins || 0),
        record: applied.record, coins: applied.coins || 0,
        spireClears: auth.user.spireClears, firstClear: !!applied.firstClear,
        achievement: applied.firstClear ? 'spire_clear' : null,
        user: publicUser(auth.user)
      });
    }
    if (pathname === '/api/admin/overview' && method === 'GET') {
      const auth = requireUser(req, urlObj);
      requireAdmin(auth);
      const allUsers = [...usersById.values()].filter(Boolean);
      const hiddenTestCount = allUsers.filter(isHiddenAdminTestAccount).length;
      const usersList = allUsers.filter(u => !isHiddenAdminTestAccount(u)).map(adminUserView);
      return sendJson(res, 200, {
        feedback: readFeedbackItems(),
        users: usersList,
        hiddenTestCount,
        generatedAt: Date.now()
      });
    }
    if (pathname === '/api/admin/users/coins' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      requireAdmin(auth);
      const body = await readJson(req);
      const target = usersById.get(String(body.userId || ''));
      if (!target) throw new HttpError(404, '找不到这个账号');
      if (target.admin) throw new HttpError(400, '不能修改管理员账号的金币');
      const checked = normalizeAdminCoins(body.coins);
      if (!checked.ok) throw new HttpError(400, checked.error);
      target.coins = checked.coins;
      persistUsers();
      pushUser(target.id);
      return sendJson(res, 200, { ok: true, userId: target.id, username: target.username, coins: target.coins });
    }
    if (pathname === '/api/admin/users/delete' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      requireAdmin(auth);
      const body = await readJson(req);
      const target = usersById.get(String(body.userId || ''));
      if (!target) throw new HttpError(404, '找不到这个账号');
      if (target.id === auth.user.id) throw new HttpError(400, '不能在后台删除当前登录的管理员账号');
      const removed = removeUserAccount(target);
      if (!removed.ok) throw new HttpError(removed.status || 400, removed.error || '删除账号失败');
      return sendJson(res, 200, { ok: true, deletedId: target.id, username: target.username });
    }
    if (pathname === '/api/admin/cleanup-test-accounts' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      requireAdmin(auth);
      const candidates = [...usersById.values()].filter(isHiddenAdminTestAccount);
      let deleted = 0; const skipped = [];
      for (const target of candidates) {
        const removed = removeUserAccount(target);
        if (removed.ok) deleted++; else skipped.push({ id: target.id, username: target.username, error: removed.error });
      }
      return sendJson(res, 200, { ok: true, deleted, skipped });
    }
    if (pathname === '/api/shop/draw' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const kind = body.kind === 'follower' ? 'follower' : (body.kind === 'card' ? 'card' : null);
      if (!kind) throw new HttpError(400, '请选择角色卡匣或随从盲盒');
      const count = kind === 'follower' ? (Number(body.count) === 5 ? 5 : 1) : (Number(body.count) === 10 ? 10 : 1);
      const result = drawItems(auth.user, kind, count);
      persistUsers();
      return sendJson(res, 200, { ...result, state: buildState(auth.user) });
    }
    if (pathname === '/api/profile/cosmetics' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      try {
        if (body && body.frame !== undefined) equipCosmetic(auth.user, 'frame', body.frame);
        if (body && body.followerSkin !== undefined) equipCosmetic(auth.user, 'followerSkin', body.followerSkin);
      } catch (e) { throw new HttpError(400, e.message || '外观设置失败'); }
      if (!auth.user.guest) persistUsers();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/profile/loadout' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      setLoadout(auth.user, body);
      persistUsers();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/decks/save' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const deck = saveDeck(auth.user, body);
      if (!auth.user.guest) persistUsers();
      return sendJson(res, 200, { deck, state: buildState(auth.user) });
    }
    if (pathname === '/api/decks/delete' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      deleteDeck(auth.user, body && body.id);
      if (!auth.user.guest) persistUsers();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/decks/recommend' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const deck = recommendDeck(auth.user, body && body.civ);
      if (!auth.user.guest) persistUsers();
      return sendJson(res, 200, { deck, state: buildState(auth.user) });
    }
    if (pathname === '/api/profile/quick-chat' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const u = auth.user;
      u.quickChat = body && body.reset ? null : normalizeQuickChatInput(body && body.quickChat);
      if (!u.guest) persistUsers();
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/profile/avatar' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      requireAccount(auth);
      const u = auth.user;
      const body = await readJson(req, 3 * 1024 * 1024);
      if (body && body.clear) {
        if (u.avatar) { try { fs.unlinkSync(path.join(AVATARS_DIR, path.basename(u.avatar))); } catch (_) {} }
        u.avatar = null;
        u.avatarVersion = Date.now();
        persistUsers();
        pushUser(u.id);
        notifyFriendStates(u.id);
        return sendJson(res, 200, { state: buildState(u), avatar: '' });
      }
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(String(body && body.dataUrl || ''));
      const mime = match ? match[1].toLowerCase() : '';
      const ext = AVATAR_EXT_BY_MIME[mime];
      if (!ext) throw new HttpError(400, '仅支持上传 PNG / JPG / WebP 图片');
      const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (!buf.length) throw new HttpError(400, '头像图片为空');
      if (buf.length > AVATAR_MAX_BYTES) throw new HttpError(413, '头像图片不能超过 1.5 MB');
      let magicOk = false;
      if (mime === 'image/png') magicOk = buf.length >= 8 && buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
      else if (mime === 'image/jpeg') magicOk = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      else if (mime === 'image/webp') magicOk = buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
      if (!magicOk) throw new HttpError(400, '头像文件格式不正确');
      const filename = u.id + '.' + ext;
      if (u.avatar && u.avatar !== filename) { try { fs.unlinkSync(path.join(AVATARS_DIR, path.basename(u.avatar))); } catch (_) {} }
      fs.writeFileSync(path.join(AVATARS_DIR, filename), buf);
      u.avatar = filename;
      u.avatarVersion = Date.now();
      persistUsers();
      pushUser(u.id);
      notifyFriendStates(u.id);
      return sendJson(res, 200, { state: buildState(u), avatar: avatarUrl(u) });
    }
    if (pathname === '/api/friends' && method === 'GET') {
      const auth = requireUser(req, urlObj);
      return sendJson(res, 200, { friends: friendSnapshot(auth.user) });
    }
    if (pathname === '/api/friends/request' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const u = auth.user;
      const body = await readJson(req);
      const target = findUserByNameInput(body && body.username);
      if (!target || target.guest) throw new HttpError(404, '找不到这位注册玩家');
      if (target.id === u.id) throw new HttpError(400, '不能添加自己为好友');
      if (!Array.isArray(u.friends)) u.friends = [];
      if (!Array.isArray(target.friends)) target.friends = [];
      if (u.friends.includes(target.id)) throw new HttpError(400, '你们已经是好友了');
      if (!Array.isArray(target.friendRequests)) target.friendRequests = [];
      if (!Array.isArray(u.friendRequests)) u.friendRequests = [];
      if (target.friendRequests.some(r => r && r.fromId === u.id)) throw new HttpError(400, '已发送过好友申请，请等待对方确认');
      const reciprocal = u.friendRequests.findIndex(r => r && r.fromId === target.id);
      if (reciprocal >= 0) {
        u.friendRequests.splice(reciprocal, 1);
        if (!u.friends.includes(target.id)) u.friends.push(target.id);
        if (!target.friends.includes(u.id)) target.friends.push(u.id);
        persistUsers();
        pushUser(target.id);
        return sendJson(res, 200, { state: buildState(u), message: `你和 ${target.username} 已成为好友` });
      }
      target.friendRequests.push({ fromId: u.id, at: Date.now() });
      persistUsers();
      pushUser(target.id);
      return sendJson(res, 200, { state: buildState(u), message: '好友申请已发送' });
    }
    if (pathname === '/api/friends/respond' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const u = auth.user;
      const body = await readJson(req);
      const fromId = String(body && body.fromId || '');
      const idx = (u.friendRequests || []).findIndex(r => r && r.fromId === fromId);
      if (idx < 0) throw new HttpError(404, '这份好友申请已失效');
      u.friendRequests.splice(idx, 1);
      const from = usersById.get(fromId);
      if (body && body.accept && from) {
        if (!Array.isArray(u.friends)) u.friends = [];
        if (!Array.isArray(from.friends)) from.friends = [];
        if (!u.friends.includes(from.id)) u.friends.push(from.id);
        if (!from.friends.includes(u.id)) from.friends.push(u.id);
      }
      persistUsers();
      if (from) pushUser(from.id);
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/friends/remove' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const u = auth.user;
      const body = await readJson(req);
      const otherId = String(body && body.userId || '');
      if (!Array.isArray(u.friends) || !u.friends.includes(otherId)) throw new HttpError(404, '你们还不是好友');
      u.friends = u.friends.filter(id => id !== otherId);
      const other = usersById.get(otherId);
      if (other && Array.isArray(other.friends)) other.friends = other.friends.filter(id => id !== u.id);
      persistUsers();
      if (other) pushUser(other.id);
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/friends/messages' && method === 'GET') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const u = auth.user;
      const withId = String(urlObj.searchParams.get('with') || '');
      if (!Array.isArray(u.friends) || !u.friends.includes(withId)) throw new HttpError(403, '只能查看好友之间的聊天');
      return sendJson(res, 200, { messages: friendMessagesFor(u.id, withId).slice(-150) });
    }
    if (pathname === '/api/friends/message' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const u = auth.user;
      const body = await readJson(req);
      const toId = String(body && body.toId || '');
      const to = usersById.get(toId);
      if (!to || !Array.isArray(u.friends) || !u.friends.includes(toId)) throw new HttpError(403, '只能给好友发送消息');
      const text = cleanFriendMessage(body && body.text);
      const key = friendPairKey(u.id, to.id);
      const list = friendChats.get(key) || [];
      const message = { id: 'fm_' + crypto.randomBytes(5).toString('hex'), fromId: u.id, toId: to.id, text, at: Date.now() };
      list.push(message);
      friendChats.set(key, list.slice(-180));
      persistFriendChats();
      pushFriendMessage(to.id, { message, fromName: u.username });
      return sendJson(res, 200, { message });
    }
    if (pathname === '/api/friends/spectate' && method === 'GET') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      if (auth.user.roomCode || auth.user.gameId) throw new HttpError(400, '请先结束自己的对局再观战');
      const friendId = String(urlObj.searchParams.get('friendId') || '');
      if (!Array.isArray(auth.user.friends) || !auth.user.friends.includes(friendId)) throw new HttpError(403, '只能观战好友的对局');
      const friend = usersById.get(friendId);
      if (!friend) throw new HttpError(404, '找不到这位好友');
      if (!isOnline(friend.id)) throw new HttpError(409, '好友现在不在线');
      const game = friendGameForSpectate(friend);
      if (!game) throw new HttpError(409, '好友当前没有可观战的对局');
      return sendJson(res, 200, {
        friend: { id: friend.id, username: friend.username, avatar: avatarUrl(friend) },
        game: buildSpectateView(game, auth.user, friend)
      });
    }
    if (pathname.startsWith('/api/profile/') && method === 'GET') {
      const auth = requireUser(req, urlObj);
      let targetId = '';
      try { targetId = decodeURIComponent(pathname.slice('/api/profile/'.length)); } catch (e) { targetId = ''; }
      const target = usersById.get(targetId);
      if (!target) throw new HttpError(404, '找不到这位玩家');
      return sendJson(res, 200, { profile: publicProfile(target), isSelf: target.id === auth.user.id });
    }
    if (pathname === '/api/logout' && method === 'POST') {
      const auth = parseAuth(req, urlObj);
      if (auth) {
        const user = auth.user;
        if (user.roomCode) {
          const room = rooms.get(user.roomCode);
          if (room && room.status !== 'playing') leaveRoomInternal(user, room);
        }
        clearSolo(user, true);
        sessions.delete(auth.token);
        const set = connsByUser.get(user.id);
        if (set) for (const c of [...set]) { try { c.res.end(); } catch (e) {} }
        if (user.guest) usersById.delete(user.id);
      }
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/profile' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const u = auth.user;
      if (CIVS[body.starterCiv]) u.starterCiv = body.starterCiv;
      if (body.starterCiv === null) u.starterCiv = null;
      if (!u.guest) persistUsers();
      pushUser(u.id);
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/solo' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const game = startSolo(auth.user, body);
      // 对局对象已经挂到 user 上；推迟一点确保 start 中的首个 notify 在响应前/后都能 Sync
      setImmediate(() => pushUser(auth.user.id));
      return sendJson(res, 200, { gameId: game.id, state: buildState(auth.user) });
    }
    if (pathname === '/api/solo/leave' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const u = auth.user;
      if (u.roomCode) throw new HttpError(400, '你当前在联机房间中');
      clearSolo(u, true);
      pushUser(u.id);
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/solo/gauntlet/next' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const u = auth.user;
      const sg = u.gameId ? soloGames.get(u.gameId) : null;
      if (!sg || !sg.campaign || !sg.campaign.awaitingNext) throw new HttpError(400, '当前没有可以继续的闯关');
      const campaign = sg.campaign;
      const nextIndex = campaign.stageIndex + 1;
      if (nextIndex >= campaign.total) throw new HttpError(400, '本次闯关已经结束');
      startGauntletStage(u, campaign, nextIndex);
      setImmediate(() => pushUser(u.id));
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/rooms/create' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      if (auth.user.roomCode) {
        const old = rooms.get(auth.user.roomCode);
        if (old && old.status === 'playing') throw new HttpError(400, '请先完成当前联机对局');
        if (old) leaveRoomInternal(auth.user, old);
      }
  clearSolo(auth.user, true);
  const body = await readJson(req);
  const mode = body.mode === '2v2' ? '2v2' : (body.mode === 'lord' ? 'lord' : '1v1');
  if (mode === 'lord' && !auth.user.tutorialDone) throw new HttpError(403, '先完成 2 人新手教学，再解锁身份局');
  const name = sanitizeText(body.name, 24) || '时空牌局';
      const code = generateRoomCode();
      const capacity = mode === '2v2' ? 4 : (mode === 'lord' ? 5 : 2);
      const seats = Array.from({ length: capacity }, () => ({ userId: null, isAI: false, aiId: null, aiName: null, pick: null, connected: false }));
      seats[0].userId = auth.user.id;
      const roleConfig = mode === 'lord' ? normalizeLordRoleConfig({}).counts : null;
      const room = {
        code, name, mode, roleConfig, status: 'waiting', hostId: auth.user.id, hostName: auth.user.username,
        seats, chat: [], createdAt: Date.now(), game: null
      };
      rooms.set(code, room);
      auth.user.roomCode = code;
      pushUser(auth.user.id);
      broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/join' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const body = await readJson(req);
  const code = String(body.code || '').trim().toUpperCase();
  const room = rooms.get(code);
  if (!room) throw new HttpError(404, '没有找到这个房间');
  if (room.mode === 'lord' && !auth.user.tutorialDone) throw new HttpError(403, '先完成 2 人新手教学，再解锁身份局');
  if (room.status !== 'waiting') throw new HttpError(400, '这个房间已经开始了，暂时不能加入');
      const existing = room.seats.find(s => s.userId === auth.user.id);
      if (existing) return sendJson(res, 200, { state: buildState(auth.user) });
      if (auth.user.roomCode) {
        const old = rooms.get(auth.user.roomCode);
        if (old && old.status === 'playing') throw new HttpError(400, '请先完成当前联机对局');
        if (old) leaveRoomInternal(auth.user, old);
      }
      clearSolo(auth.user, true);
      const idx = room.seats.findIndex(s => !s.userId && !s.isAI);
      if (idx < 0) throw new HttpError(409, '房间已经坐满了');
      room.seats[idx].userId = auth.user.id;
      room.seats[idx].connected = true;
      auth.user.roomCode = code;
      pushUser(auth.user.id);
      pushRoomAll(room);
      broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/leave' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const u = auth.user;
      if (!u.roomCode) return sendJson(res, 200, { state: buildState(u) });
      const room = rooms.get(u.roomCode);
      if (!room) { u.roomCode = null; return sendJson(res, 200, { state: buildState(u) }); }
      if (room.status === 'playing') {
        const gp = room.game && room.game.players.find(p => p.userId === u.id);
        if (!gp || gp.alive) throw new HttpError(400, '对局进行中，请先认输或完成对局');
        gp.connected = false; // 已出局的玩家可以提前离开；留下的人继续对局。
      }
      leaveRoomInternal(u, room);
      pushUser(u.id);
      return sendJson(res, 200, { state: buildState(u) });
    }
    if (pathname === '/api/rooms/fill-ai' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const body = await readJson(req);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以补 AI');
      if (room.status !== 'waiting') throw new HttpError(400, '现在不能调整房间');
      if (!(room.mode === '2v2' || (room.mode === 'lord' && room.seats.length > 2))) throw new HttpError(400, '只有 2v2 组队房或超过 2 人的主公身份局可以补 AI；1v1 仍只匹配真人');
      const empty = room.seats.map((s, i) => (!s.userId && !s.isAI ? i : -1)).filter(i => i >= 0);
      if (!empty.length) throw new HttpError(409, '房间已经坐满了');
      let seat;
      if (body.seat === undefined || body.seat === null || body.seat === '') {
        // No seat supplied: fill the host's own team first (an AI teammate), otherwise any vacancy.
        if (room.mode === '2v2') {
          const hostSeat = room.seats.findIndex(s => s.userId === auth.user.id);
          const hostTeam = hostSeat % 2 === 0 ? 'A' : 'B';
          seat = empty.find(i => ((i % 2 === 0 ? 'A' : 'B') === hostTeam)) ?? empty[0];
        } else seat = empty[0];
      } else {
        seat = Number(body.seat);
        if (!Number.isInteger(seat) || room.seats[seat] == null) throw new HttpError(400, '无效的座位号');
        if (room.seats[seat].userId) throw new HttpError(409, '这个座位已有真人玩家');
        if (room.seats[seat].isAI) throw new HttpError(409, '这个座位已经是 AI');
      }
      const difficulty = ['easy', 'normal', 'hard', 'expert'].includes(body.difficulty) ? body.difficulty : 'expert';
      if (!fillAISeat(room, seat)) throw new HttpError(400, '这个座位不能补 AI');
      room.seats[seat].aiDifficulty = difficulty;
      pushRoomAll(room); broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/remove-ai' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以调整房间');
      if (room.status !== 'waiting') throw new HttpError(400, '现在不能调整房间');
      const body = await readJson(req);
      const seatIdx = Number(body.seat);
      const s = room.seats[seatIdx];
      if (!s || !s.isAI) throw new HttpError(400, '这个座位不是 AI');
      s.isAI = false; s.aiId = null; s.aiName = null; s.pick = null; s.connected = false; s.aiDifficulty = null;
      pushRoomAll(room); broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/kick' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以请出玩家');
      if (room.status !== 'waiting') throw new HttpError(400, '选将开始后不能请出玩家');
      const body = await readJson(req);
      const seatIdx = Number(body.seat);
      const s = room.seats[seatIdx];
      if (!s || !s.userId) throw new HttpError(400, '这个座位没有玩家');
      if (s.userId === auth.user.id) throw new HttpError(400, '不能请出自己');
      const target = usersById.get(s.userId);
      s.userId = null; s.pick = null; s.isAI = false;
      if (target) { target.roomCode = null; pushUser(target.id); }
      pushRoomAll(room);
      broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/role-config' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以调整身份配比');
      if (room.mode !== 'lord') throw new HttpError(400, '只有主公身份局可以调整身份配比');
      if (room.status !== 'waiting') throw new HttpError(400, '选将开始后不能调整身份配比');
      const body = await readJson(req);
      const parsed = normalizeLordRoleConfig(body.roleConfig);
      for (let i = parsed.total; i < room.seats.length; i++) {
        if (room.seats[i] && room.seats[i].userId) throw new HttpError(409, '有玩家坐在将被移除的座位上，请先请出后再缩减人数');
      }
      room.seats = room.seats.slice(0, parsed.total);
      while (room.seats.length < parsed.total) room.seats.push({ userId: null, isAI: false, aiId: null, aiName: null, pick: null, connected: false });
      room.roleConfig = parsed.counts;
      pushRoomAll(room); broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/start' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以开始对局');
      if (room.status !== 'waiting') throw new HttpError(400, '当前房间状态不能开始');
      const aiCount = room.seats.filter(s => s.isAI).length;
      if (aiCount && !(room.mode === '2v2' || (room.mode === 'lord' && room.seats.length > 2))) throw new HttpError(400, '只有 2v2 组队房或超过 2 人的主公身份局可以带 AI；1v1 仍只匹配真人');
      const emptySeats = room.seats.filter(s => !s.userId && !s.isAI).length;
      if (emptySeats > 0) throw new HttpError(400, room.mode === '2v2' || room.mode === 'lord' ? `还有 ${emptySeats} 个空位：可等待真人加入，或由房主点「AI 补位」` : `还有 ${emptySeats} 个空位：请等待真人玩家加入`);
      const humans = room.seats.filter(s => s.userId).length;
      const minHumans = (room.mode === '2v2' || room.mode === 'lord') && aiCount ? 1 : 2;
      if (humans < minHumans) throw new HttpError(400, (room.mode === '2v2' || room.mode === 'lord') && aiCount ? `${room.mode === 'lord' ? '主公身份局' : '2v2'} 至少需要 1 名真人房主与 AI 一起开始` : '联机房间至少需要 2 名真人玩家（单人请使用「单人征战」）');
      room.status = 'draft';
      const used = new Set();
      for (let i = 0; i < room.seats.length; i++) {
        const s = room.seats[i];
        if (s.isAI) {
          // 重新为 AI 选将，增加重开的变化
          const fresh = makeAIPick({ seats: room.seats.map((x, j) => ({ ...x, pick: j === i ? null : x.pick })) }, null);
          s.pick = fresh.pick; s.aiName = fresh.aiName;
        } else s.pick = null;
      }
      // 若 AI 之间出现重复英雄，尽量去重
      const seen = new Set();
      for (const s of room.seats) {
        if (s.isAI && s.pick) {
          if (seen.has(s.pick.heroId)) {
            const fresh = makeAIPick({ seats: room.seats.map(x => ({ ...x })) }, null);
            s.pick = fresh.pick;
          }
          seen.add(s.pick.heroId);
        }
      }
      pushRoomAll(room); broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/pick' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.status !== 'draft') throw new HttpError(400, '现在不是选将阶段');
      const body = await readJson(req);
      const seat = room.seats.find(s => s.userId === auth.user.id);
      if (!seat) throw new HttpError(400, '你不在这个房间');
      if (!validPick(body.civ, body.heroId)) throw new HttpError(400, '请选择合法的文明与武将');
      const selectedDeck = resolveDeckForGame(auth.user, body.deckId, body.civ);
      seat.pick = { civ: body.civ, heroId: body.heroId, deckId: selectedDeck ? selectedDeck.id : null, deckName: selectedDeck ? selectedDeck.name : null };
      if (room.seats.every(s => s.pick)) {
        startRoomGame(room);
      } else {
        pushRoomAll(room);
      }
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/cancel-draft' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以取消选将');
      if (room.status !== 'draft') throw new HttpError(400, '当前不是选将阶段');
      resetRoomDraft(room);
      pushRoomAll(room); broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/rooms/rematch' && method === 'POST') {
      const auth = requireUser(req, urlObj); requireAccount(auth);
      const room = rooms.get(auth.user.roomCode);
      if (!room) throw new HttpError(400, '你不在任何房间里');
      if (room.hostId !== auth.user.id) throw new HttpError(403, '只有房主可以发起再来一局');
      if (room.status !== 'ended') throw new HttpError(400, '当前不能再来一局');
      room.game = null; room.status = 'waiting'; room.gameStartedAt = null;
      for (const s of room.seats) if (!s.isAI) s.pick = null;
      pushRoomAll(room); broadcastLobby();
      return sendJson(res, 200, { state: buildState(auth.user) });
    }
    if (pathname === '/api/chat' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const u = auth.user;
      if (!u.roomCode) throw new HttpError(400, '当前不在联机房间中');
      const room = rooms.get(u.roomCode);
      if (!room) throw new HttpError(400, '房间不存在');
      const body = await readJson(req);
      const item = chatItemFromBody(u, body);
      let privateTarget = null;
      const toRaw = body && body.to != null ? String(body.to) : '';
      if (toRaw) {
        if (toRaw === u.id) throw new HttpError(400, '不能私聊自己');
        const targetSeat = room.seats.find(s => s.userId === toRaw && !s.isAI);
        const targetUser = targetSeat && usersById.get(targetSeat.userId);
        if (!targetUser) throw new HttpError(400, '私聊对象必须是房间里的真人玩家');
        privateTarget = { toId: targetUser.id, toName: targetUser.username };
      }
      if (!room.chatTimes) room.chatTimes = new Map();
      const last = room.chatTimes.get(u.id) || 0;
      if (Date.now() - last < 2500) throw new HttpError(429, '评论发送太快了，稍等片刻再发');
      room.chatTimes.set(u.id, Date.now());
      room.chat.push({ from: u.id, name: u.username, text: item.text, key: item.key, emoji: !!item.emoji, ts: Date.now(), ...(privateTarget || {}) });
      if (room.chat.length > 80) room.chat.splice(0, room.chat.length - 80);
      pushRoomAll(room);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/game/action' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const target = findGameForUser(auth.user);
      if (!target) throw new HttpError(404, '没有正在进行的对局');
      if (body.gameId && target.game.id !== body.gameId) throw new HttpError(409, '对局已经变化，请刷新');
      target.game.act(auth.user.id, body.action);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/game/afk-vote' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const target = findGameForUser(auth.user);
      if (!target) throw new HttpError(404, '没有正在进行的对局');
      if (body.gameId && target.game.id !== body.gameId) throw new HttpError(409, '对局已经变化，请刷新');
      if (!target.room) throw new HttpError(400, '挂机投票仅用于真人对局');
      const result = target.game.castAfkVote(auth.user.id, body.approve === true || body.approve === 'yes');
      return sendJson(res, 200, { ok: true, ...result });
    }
    if (pathname === '/api/game/interact' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const target = findGameForUser(auth.user);
      if (!target) throw new HttpError(404, '没有正在进行的对局');
      if (body.gameId && target.game.id !== body.gameId) throw new HttpError(409, '对局已经变化，请刷新');
      target.game.throwItem(auth.user.id, body.targetId, body.kind);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/game/surrender' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const target = findGameForUser(auth.user);
      if (!target) throw new HttpError(404, '没有正在进行的对局');
      target.game.surrender(auth.user.id);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/game/quickchat' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const target = findGameForUser(auth.user);
      if (!target) throw new HttpError(404, '没有正在进行的对局');
      if (body.gameId && target.game.id !== body.gameId) throw new HttpError(409, '对局已经变化，请刷新');
      const item = chatItemFromBody(auth.user, body);
      target.game.quickChat(auth.user.id, item, body && body.to ? String(body.to) : null);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/api/feedback' && method === 'POST') {
      const auth = requireUser(req, urlObj);
      const body = await readJson(req);
      const u = auth.user;
      const message = cleanFeedbackMessage(body.message);
      const length = Array.from(message).length;
      if (length < 2) throw new HttpError(400, '请先写下反馈内容');
      if (length > 1200) throw new HttpError(400, '反馈内容最多 1200 个字');
      const type = FEEDBACK_TYPES.has(body.type) ? body.type : 'other';
      const contact = sanitizeText(body.contact, 80);
      const now = Date.now();
      if (now - (feedbackTimes.get(u.id) || 0) < 4000) throw new HttpError(429, '反馈提交太快了，请稍等几秒再试');
      feedbackTimes.set(u.id, now);
      const entry = {
        id: 'fb_' + crypto.randomBytes(4).toString('hex'),
        at: now, userId: u.id, username: u.username, guest: !!u.guest,
        type, contact, message, version: CATALOG.version
      };
      try {
        appendFeedbackItem(entry);
      } catch (e) {
        console.error('保存反馈失败：', e.message);
        throw new HttpError(500, '反馈保存失败，请稍后再试');
      }
      console.log(`[反馈] #${entry.id} ${u.username} (${type}) ${message.replace(/\s+/g, ' ').slice(0, 120)}`);
      return sendJson(res, 200, { ok: true, id: entry.id });
    }
    throw new HttpError(404, '接口不存在');
  } catch (e) {
    if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message });
    if (e instanceof GameError) return sendJson(res, 400, { error: e.message });
    if (e instanceof ShopError) return sendJson(res, 400, { error: e.message });
    if (e instanceof DeckError) return sendJson(res, 400, { error: e.message });
    console.error('[API ERROR]', req.method, pathname, e);
    return sendJson(res, 500, { error: '服务器开小差了，请稍后重试' });
  }
}

function findGameForUser(user) {
  if (user.roomCode) {
    const room = rooms.get(user.roomCode);
    if (room && room.game) return { game: room.game, room };
    return null;
  }
  if (user.gameId) {
    const sg = soloGames.get(user.gameId);
    if (sg) return { game: sg.game, room: null, solo: sg };
  }
  return null;
}

// ------------------------------------------------------------------ server
async function main() {
  const server = http.createServer((req, res) => {
    let urlObj;
    try { urlObj = new URL(req.url, 'http://localhost'); } catch (e) { res.writeHead(400); res.end('Bad Request'); return; }
    if (urlObj.pathname.startsWith('/api/')) {
      handleApi(req, res, urlObj).catch(e => {
        console.error('[API UNCAUGHT]', e);
        if (!res.headersSent) sendJson(res, 500, { error: '服务器异常' });
        else { try { res.end(); } catch (_) {} }
      });
      return;
    }
    serveStatic(req, res, urlObj.pathname);
  });
  let port = START_PORT;
  let bound = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      await new Promise((resolve, reject) => {
        const onError = (err) => { server.removeListener('listening', onListening); reject(err); };
        const onListening = () => { server.removeListener('error', onError); resolve(); };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '0.0.0.0');
      });
      bound = true; break;
    } catch (err) {
      if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && process.env.STRICT_PORT === '1') {
        console.error(`端口 ${port} 不可用（${err.code}）；STRICT_PORT 已开启，不自动换端口。`);
        process.exit(1);
      }
      if (err.code === 'EADDRINUSE' || err.code === 'EACCES') { port++; continue; }
      throw err;
    }
  }
  if (!bound) { console.error('无法找到可用的端口'); process.exit(1); }
  serverPort = port;
  const localUrl = `http://localhost:${port}`;
  const nets = getNetworkInfo().urls.map(u => u.url);
  console.log('====================================================');
  console.log('  跨时空三国杀 · 网页版 已启动');
  console.log(`  本机地址：${localUrl}`);
  if (nets.length) console.log('  局域网地址：' + nets.join('  '));
  console.log('  同一局域网内的朋友可通过局域网地址加入房间；公网联机需做端口映射。');
  console.log('  按 Ctrl+C 停止服务器。');
  console.log('====================================================');
  if (OPEN_BROWSER) {
    try {
      if (process.platform === 'win32') {
        const child = spawn('cmd', ['/c', 'start', '', localUrl], { detached: true, stdio: 'ignore' });
        child.unref();
      } else if (process.platform === 'darwin') spawn('open', [localUrl], { detached: true, stdio: 'ignore' }).unref();
      else spawn('xdg-open', [localUrl], { detached: true, stdio: 'ignore' }).unref();
    } catch (e) { /* ignore */ }
  }
  server.on('error', (e) => console.error('服务器错误', e));
}

main().catch(e => { console.error('启动失败', e); process.exit(1); });
