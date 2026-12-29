'use strict';

/**
 * 战绩系统：单局评分与历史条目。
 * 评分只依赖本局结果和个人统计，便于在服务器与客户端之间保持一致。
 */
const RATING_BASE = { win: 60, draw: 45, loss: 35 };
const RATING_PERFORMANCE_CAP = 40;
const RATING_STAT_PARTS = [
  // [统计字段, 每点换算, 该项封顶]
  ['damageDealt', 1.3, 18],
  ['kills', 3, 6],
  ['healing', 0.8, 6],
  ['defenses', 1, 4],
  ['cardsPlayed', 0.3, 6],
  ['skillsUsed', 0.8, 4],
  ['resourcesGained', 0.4, 4],
  ['damageTaken', 0.3, 4],
  ['mummiesSummoned', 1, 2]
];

const HISTORY_STAT_FIELDS = [
  'damageDealt', 'damageTaken', 'maxHit', 'healing', 'fullHpKills', 'cardsPlayed', 'skillsUsed',
  'resourcesGained', 'mummiesSummoned', 'kills', 'defenses',
  'tomatoesThrown', 'tomatoesReceived', 'eggsThrown', 'eggsReceived'
];

function computeMatchRating(outcome, stats) {
  const s = stats || {};
  const base = RATING_BASE[outcome] != null ? RATING_BASE[outcome] : RATING_BASE.loss;
  let performance = 0;
  for (const [field, weight, cap] of RATING_STAT_PARTS) {
    const value = Math.max(0, Number(s[field]) || 0);
    performance += Math.min(cap, value * weight);
  }
  performance = Math.min(RATING_PERFORMANCE_CAP, performance);
  return Math.max(0, Math.min(100, Math.round(base + performance)));
}

function pickPlayer(p) {
  return {
    userId: p.userId || null,
    name: p.name,
    heroId: p.heroId,
    civ: p.civ,
    isAI: !!p.isAI
  };
}

/**
 * 根据游戏结果（engine.getResult()）生成某位玩家的历史条目。
 * 该函数不修改用户对象，只返回可持久化的纯数据。
 */
function buildHistoryEntry(result, me, options = {}) {
  const players = [...(result.teamA || []), ...(result.teamB || []), ...(result.teamC || [])];
  const outcome = result.winnerTeam == null ? 'draw' : (me.team === result.winnerTeam ? 'win' : 'loss');
  const stats = { ...(me.stats || {}) };
  const endedAt = Number(result.endedAt) || Date.now();
  const startedAt = Number(result.startedAt) || 0;
  return {
    id: result.gameId,
    at: endedAt,
    mode: result.mode === 'lord' ? 'lord' : (result.mode === '2v2' ? '2v2' : (result.mode === 'gauntlet' ? 'gauntlet' : '1v1')),
    online: !!options.online,
    result: outcome,
    team: me.team,
    role: result.mode === 'lord' ? (me.role || null) : null,
    heroId: me.heroId,
    civ: me.civ,
    deckId: me.deckId || null,
    deckName: me.deckName || null,
    rounds: Number(result.round) || 0,
    durationMs: startedAt ? Math.max(0, endedAt - startedAt) : 0,
    alive: !!me.alive,
    stats,
    rating: computeMatchRating(outcome, stats),
    allies: players.filter(p => p.team === me.team && p.id !== me.id).map(pickPlayer),
    enemies: players.filter(p => p.team !== me.team).map(pickPlayer)
  };
}

function addMatchToBucket(bucket, entry) {
  if (!bucket || !entry) return bucket;
  bucket.games = (bucket.games || 0) + 1;
  if (entry.result === 'win') bucket.wins = (bucket.wins || 0) + 1;
  else if (entry.result === 'loss') bucket.losses = (bucket.losses || 0) + 1;
  else bucket.draws = (bucket.draws || 0) + 1;
  const stats = entry.stats || {};
  for (const field of HISTORY_STAT_FIELDS) {
    bucket[field] = (bucket[field] || 0) + (Number(stats[field]) || 0);
  }
  bucket.rounds = (bucket.rounds || 0) + (Number(entry.rounds) || 0);
  bucket.ratingSum = (bucket.ratingSum || 0) + (Number(entry.rating) || 0);
  bucket.ratingCount = (bucket.ratingCount || 0) + 1;
  if (entry.stars != null) {
    bucket.starSum = (bucket.starSum || 0) + (Number(entry.stars) || 0);
    bucket.starCount = (bucket.starCount || 0) + 1;
    if (Number(entry.stars) >= 3) bucket.threeStarGames = (bucket.threeStarGames || 0) + 1;
  }
  return bucket;
}

module.exports = {
  computeMatchRating,
  buildHistoryEntry,
  addMatchToBucket,
  HISTORY_STAT_FIELDS,
  RATING_BASE,
  RATING_PERFORMANCE_CAP
};
