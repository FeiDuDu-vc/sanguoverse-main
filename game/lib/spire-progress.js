'use strict';
/**
 * 时隙尖塔的账号级结算数据。
 * 爬塔本身仍在本机进行；死亡/通关时由客户端上报，服务器只按层数发固定金币，
 * 并用 runId 去重，避免刷新/重试重复刷金币或通关次数。
 */
const SPIRE_MAX_FLOOR = 7;
const SPIRE_DEATH_COIN_STEP = 200;
const SPIRE_RUN_HISTORY_LIMIT = 80;
const SPIRE_RUN_ID_RE = /^[A-Za-z0-9_-]{6,80}$/;
function spireText(value, max) { return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max); }
function spireInt(value, max) { return Math.min(max, Math.max(0, Math.floor(Number(value) || 0))); }

function normalizeSpireProgress(user) {
  if (!user || typeof user !== 'object') return user;
  const clears = Number(user.spireClears);
  user.spireClears = Number.isFinite(clears) && clears > 0 ? Math.floor(clears) : 0;
  if (!user.spireRuns || typeof user.spireRuns !== 'object' || Array.isArray(user.spireRuns)) user.spireRuns = {};
  for (const [id, rec] of Object.entries(user.spireRuns)) {
    if (!rec || typeof rec !== 'object' || !rec.runId || (rec.result !== 'win' && rec.result !== 'loss')
      || !Number.isInteger(rec.floor) || rec.floor < 1 || rec.floor > SPIRE_MAX_FLOOR) delete user.spireRuns[id];
  }
  const entries = Object.entries(user.spireRuns).sort((a, b) => (Number(a[1].at) || 0) - (Number(b[1].at) || 0));
  while (entries.length > SPIRE_RUN_HISTORY_LIMIT) delete user.spireRuns[entries.shift()[0]];
  return user;
}

function spireDeathCoins(floor) {
  const f = Number(floor);
  if (!Number.isInteger(f) || f < 1 || f > SPIRE_MAX_FLOOR) return 0;
  return (f - 1) * SPIRE_DEATH_COIN_STEP;
}

/**
 * 记录一次爬塔结算。
 * 返回 {ok:true, duplicate, record, coins, spireClears, firstClear} 或 {ok:false,status,error}。
 * 掉在第1层=0金币，每多一层+200；通关则通关次数+1并解锁唯一成就 spire_clear。
 */
function applySpireRunResult(user, input, now = Date.now()) {
  if (!user || typeof user !== 'object') return { ok: false, status: 500, error: '玩家数据不存在' };
  normalizeSpireProgress(user);
  const body = input && typeof input === 'object' ? input : {};
  const runId = String(body.runId || '').trim();
  if (!SPIRE_RUN_ID_RE.test(runId)) return { ok: false, status: 400, error: '旅程编号不正确' };
  const result = body.result === 'win' || body.result === 'loss' ? body.result : '';
  if (!result) return { ok: false, status: 400, error: '结算结果不正确' };
  const floor = Number(body.floor);
  if (!Number.isInteger(floor) || floor < 1 || floor > SPIRE_MAX_FLOOR) return { ok: false, status: 400, error: '层数必须在 1 到 7 之间' };
  if (result === 'win' && floor !== SPIRE_MAX_FLOOR) return { ok: false, status: 400, error: '通关必须完成第7层' };

  const existing = user.spireRuns[runId];
  if (existing) {
    if (existing.result !== result || existing.floor !== floor) return { ok: false, status: 409, error: '这段旅程已经结算过了' };
    return {
      ok: true, duplicate: true, record: existing, coins: Number(existing.coins) || 0,
      spireClears: user.spireClears, firstClear: !!existing.firstClear
    };
  }

  const record = { runId, result, floor, coins: 0, at: Number(now) || Date.now() };
  if (result === 'loss') {
    record.coins = spireDeathCoins(floor);
    if (record.coins > 0) user.coins = Math.max(0, Math.floor(Number(user.coins) || 0) + record.coins);
  } else {
    const alreadyHadAchievement = !!(user.achievements && user.achievements.spire_clear);
    user.spireClears = Math.max(0, Math.floor(Number(user.spireClears) || 0)) + 1;
    if (!user.achievements || typeof user.achievements !== 'object') user.achievements = {};
    if (!alreadyHadAchievement) user.achievements.spire_clear = record.at;
    record.firstClear = !alreadyHadAchievement;
    record.spireClears = user.spireClears;
    const detail = body.detail && typeof body.detail === 'object' && !Array.isArray(body.detail) ? body.detail : {};
    record.heroId = spireText(detail.heroId, 32);
    record.heroName = spireText(detail.heroName, 24);
    record.runName = spireText(detail.runName, 24);
    record.durationMs = spireInt(detail.durationMs, 7 * 24 * 60 * 60 * 1000);
    record.turns = spireInt(detail.turns, 1000000);
    record.battles = spireInt(detail.battles, 1000000);
    record.kills = spireInt(detail.kills, 1000000);
    record.cardsPlayed = spireInt(detail.cardsPlayed, 1000000);
  }
  user.spireRuns[runId] = record;
  normalizeSpireProgress(user);
  return {
    ok: true, duplicate: false, record, coins: record.coins || 0,
    spireClears: user.spireClears, firstClear: !!record.firstClear
  };
}

/** 给个人资料徽章详情弹窗使用的最近通关记录（不含失败记录与其他用户数据）。 */
function spireWinRecords(user, limit = 20) {
  if (!user || typeof user !== 'object') return [];
  normalizeSpireProgress(user);
  return Object.values(user.spireRuns || {}).filter(r => r && r.result === 'win')
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))
    .slice(0, Math.max(0, Math.floor(Number(limit) || 0)))
    .map(r => ({
      at: Number(r.at) || 0, firstClear: !!r.firstClear,
      heroId: r.heroId || '', heroName: r.heroName || '', runName: r.runName || '',
      durationMs: Number(r.durationMs) || 0, turns: Number(r.turns) || 0,
      battles: Number(r.battles) || 0, kills: Number(r.kills) || 0, cardsPlayed: Number(r.cardsPlayed) || 0
    }));
}

module.exports = {
  SPIRE_MAX_FLOOR, SPIRE_DEATH_COIN_STEP, SPIRE_RUN_HISTORY_LIMIT,
  normalizeSpireProgress, spireDeathCoins, applySpireRunResult, spireWinRecords
};
