'use strict';

/**
 * 星级评价、成就与纯外观奖励。
 * 星级只使用对局公开结果与个人统计；成就不改变任何卡牌数值。
 */
const ACHIEVEMENTS = [
  {
    id: 'cn_master', name: '华夏大师', icon: '☯',
    desc: '使用古华夏阵营累计赢得 10 场正式对局',
    reward: { kind: 'frame', id: 'cn_dragon', name: '龙纹卡框' }
  },
  {
    id: 'eg_master', name: '尼罗大师', icon: '☥',
    desc: '使用古埃及阵营累计赢得 10 场正式对局',
    reward: { kind: 'frame', id: 'eg_sun', name: '日轮卡框' }
  },
  {
    id: 'ind_master', name: '蒸汽大师', icon: '⚙️',
    desc: '使用工业阵营累计赢得 10 场正式对局',
    reward: { kind: 'frame', id: 'ind_gear', name: '齿轮卡框' }
  },
  {
    id: 'tide_master', name: '潮汐大师', icon: '🌊',
    desc: '使用汐渊阵营累计赢得 10 场正式对局',
    reward: { kind: 'frame', id: 'tide_wave', name: '潮汐卡框' }
  },
  {
    id: 'chrono_master', name: '时墟大师', icon: '⧗',
    desc: '使用巡刻者阵营累计赢得 10 场正式对局',
    reward: { kind: 'frame', id: 'chrono_rune', name: '刻痕卡框' }
  },
  {
    id: 'ember_master', name: '余烬大师', icon: '🔥',
    desc: '使用余烬国度阵营累计赢得 10 场正式对局',
    reward: { kind: 'frame', id: 'ember_ash', name: '余烬卡框' }
  },
  {
    id: 'one_hit_win', name: '一击致命', icon: '💥',
    desc: '单局获胜，且一击击败满血角色',
    reward: { kind: 'followerSkin', id: 'ember', name: '赤焰随从皮肤' }
  },
  {
    id: 'damage_20', name: '破军', icon: '🔥',
    desc: '单局获胜，且单局造成 20 点伤害',
    reward: { kind: 'frame', id: 'crimson', name: '破军卡框' }
  },
  {
    id: 'heal_10', name: '回春', icon: '🌿',
    desc: '单局获胜，且单局恢复 10 点体力',
    reward: { kind: 'frame', id: 'verdant', name: '回春卡框' }
  },
  {
    id: 'lord_win', name: '定鼎天下', icon: '👑',
    desc: '在身份局以「主公」身份获胜',
    reward: { kind: 'frame', id: 'sovereign', name: '王权卡框' }
  },
  {
    id: 'loyalist_win', name: '忠义护主', icon: '🛡',
    desc: '在身份局以「忠臣」身份获胜',
    reward: { kind: 'frame', id: 'loyal', name: '忠义卡框' }
  },
  {
    id: 'rebel_win', name: '星火燎原', icon: '🔥',
    desc: '在身份局以「反贼」身份获胜',
    reward: { kind: 'frame', id: 'rebel_flame', name: '逆焰卡框' }
  },
  {
    id: 'renegade_win', name: '内奸翻盘', icon: '🎭',
    desc: '在身份局以「内奸」身份获胜',
    reward: { kind: 'frame', id: 'shadow', name: '暗影卡框' }
  },
  {
    id: 'no_damage_win', name: '无伤通关', icon: '🛡',
    desc: '单局获胜且没有受到任何伤害',
    reward: { kind: 'followerSkin', id: 'jade', name: '翡翠随从皮肤' }
  },
  {
    id: 'fast_win', name: '闪电战', icon: '⚡',
    desc: '在 8 轮内赢得一场正式对局',
    reward: { kind: 'frame', id: 'starlight', name: '星辉卡框' }
  },
  {
    id: 'gauntlet_clear', name: '过关斩将', icon: '🏆',
    desc: '完整通过一次「过五关斩六将」',
    reward: { kind: 'followerSkin', id: 'gold', name: '流金随从皮肤' }
  },
  {
    id: 'spire_clear', name: '尖塔登顶', icon: '⏳',
    desc: '完整通关一次「时隙尖塔」的七层试炼，随从旁会佩戴爬塔通关徽章'
  }
];
const ACHIEVEMENT_BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
const MASTER_ACHIEVEMENTS = { cn_master: 'cn', eg_master: 'eg', ind_master: 'ind', tide_master: 'tide', chrono_master: 'chrono', ember_master: 'ember' };
const MASTER_WIN_GOAL = 10;
const COSMETICS = {
  frames: [
    { id: 'cn_dragon', name: '龙纹卡框', icon: '🐉' },
    { id: 'eg_sun', name: '日轮卡框', icon: '☀️' },
    { id: 'ind_gear', name: '齿轮卡框', icon: '⚙️' },
    { id: 'tide_wave', name: '潮汐卡框', icon: '🌊' },
    { id: 'chrono_rune', name: '刻痕卡框', icon: '⧗' },
    { id: 'ember_ash', name: '余烬卡框', icon: '🔥' },
    { id: 'crimson', name: '破军卡框', icon: '🔥' },
    { id: 'verdant', name: '回春卡框', icon: '🌿' },
    { id: 'shadow', name: '暗影卡框', icon: '🎭' },
    { id: 'starlight', name: '星辉卡框', icon: '✨' },
    { id: 'sovereign', name: '王权卡框', icon: '👑' },
    { id: 'loyal', name: '忠义卡框', icon: '🛡' },
    { id: 'rebel_flame', name: '逆焰卡框', icon: '🔥' }
  ],
  followerSkins: [
    { id: 'ember', name: '赤焰随从皮肤', icon: '🔥' },
    { id: 'jade', name: '翡翠随从皮肤', icon: '💚' },
    { id: 'gold', name: '流金随从皮肤', icon: '🏆' }
  ]
};
const STAR_RULES = {
  maxStars: 3,
  labels: [
    '完成对局得 1 星',
    '获胜再得 1 星',
    '胜利、存活，并达成「余力（剩余体力≥50%）/ 速战（≤8 轮）/ 无伤」中至少两项，再得 1 星'
  ]
};

function emptyProgression() {
  return { achievements: {}, cosmetics: { frame: null, followerSkin: null } };
}
function rewardSet(user) {
  const frames = new Set(), followerSkins = new Set();
  for (const id of Object.keys((user && user.achievements) || {})) {
    const a = ACHIEVEMENT_BY_ID[id];
    if (!a || !a.reward) continue;
    if (a.reward.kind === 'frame') frames.add(a.reward.id);
    else if (a.reward.kind === 'followerSkin') followerSkins.add(a.reward.id);
  }
  return { frames, followerSkins };
}
function normalizeProgression(user) {
  if (!user) return user;
  if (!user.achievements || typeof user.achievements !== 'object' || Array.isArray(user.achievements)) user.achievements = {};
  for (const id of Object.keys(user.achievements)) if (!ACHIEVEMENT_BY_ID[id]) delete user.achievements[id];
  const old = user.cosmetics && typeof user.cosmetics === 'object' ? user.cosmetics : {};
  const unlocked = rewardSet(user);
  user.cosmetics = {
    frame: old.frame && unlocked.frames.has(old.frame) ? old.frame : null,
    followerSkin: old.followerSkin && unlocked.followerSkins.has(old.followerSkin) ? old.followerSkin : null
  };
  return user;
}
function computeMatchStars(result, me) {
  const stats = (me && me.stats) || {};
  const won = !!(me && result.winnerTeam != null && me.team === result.winnerTeam);
  const alive = !!(me && me.alive);
  const highHp = !!(alive && me.maxHp > 0 && me.hp >= me.maxHp / 2);
  const fast = Number(result.round) <= 8;
  const noDamage = (Number(stats.damageTaken) || 0) === 0;
  const perfCount = [highHp, fast, noDamage].filter(Boolean).length;
  const third = won && alive && perfCount >= 2;
  const stars = Math.min(STAR_RULES.maxStars, 1 + (won ? 1 : 0) + (third ? 1 : 0));
  return {
    stars, won, draw: result.winnerTeam == null, alive, highHp, fast, noDamage, perfCount, third,
    rounds: Number(result.round) || 0,
    labels: [
      won ? '胜利' : (result.winnerTeam == null ? '平局' : '落败'),
      alive ? '存活' : '阵亡',
      highHp ? '余力充足' : '体力不足',
      fast ? '速战' : '持久战',
      noDamage ? '无伤' : '有承伤'
    ]
  };
}
function unlockAchievements(user, result, me, entry, options = {}) {
  normalizeProgression(user);
  const before = new Set(Object.keys(user.achievements));
  const added = [];
  const grant = (id) => {
    if (before.has(id) || user.achievements[id]) return;
    user.achievements[id] = Date.now();
    const def = ACHIEVEMENT_BY_ID[id];
    if (!def) return;
    added.push(id);
    if (def.reward && def.reward.kind === 'frame' && !user.cosmetics.frame) user.cosmetics.frame = def.reward.id;
    if (def.reward && def.reward.kind === 'followerSkin' && !user.cosmetics.followerSkin) user.cosmetics.followerSkin = def.reward.id;
  };
  const won = result.winnerTeam != null && me.team === result.winnerTeam;
  const stats = me.stats || {};
  for (const [id, civ] of Object.entries(MASTER_ACHIEVEMENTS)) {
    const wins = Number(user.byCiv && user.byCiv[civ] && user.byCiv[civ].wins) || 0;
    if (wins >= MASTER_WIN_GOAL) grant(id);
  }
  if (won && (Number(stats.fullHpKills) || 0) >= 1) grant('one_hit_win');
  if (won && (Number(stats.damageDealt) || 0) >= 20) grant('damage_20');
  if (won && (Number(stats.healing) || 0) >= 10) grant('heal_10');
  if (won && result.mode === 'lord') {
    const identityAchievement = { lord: 'lord_win', loyalist: 'loyalist_win', rebel: 'rebel_win', renegade: 'renegade_win' }[me.role];
    if (identityAchievement) grant(identityAchievement);
  }
  if (won && (Number(stats.damageTaken) || 0) <= 0) grant('no_damage_win');
  if (won && (Number(result.round) || 0) <= 8 && (Number(result.round) || 0) > 0) grant('fast_win');
  if (options.gauntletCleared) grant('gauntlet_clear');
  if (entry) entry.achievementsUnlocked = added;
  normalizeProgression(user);
  return added;
}
function equipCosmetic(user, kind, id) {
  normalizeProgression(user);
  if (kind !== 'frame' && kind !== 'followerSkin') throw new Error('未知的外观类型');
  const unlocked = rewardSet(user);
  if (id == null || id === '') {
    user.cosmetics[kind] = null;
    return user.cosmetics;
  }
  const set = kind === 'frame' ? unlocked.frames : unlocked.followerSkins;
  if (!set.has(String(id))) throw new Error('这个外观还没有解锁');
  user.cosmetics[kind] = String(id);
  return user.cosmetics;
}
function publicAchievements() {
  return ACHIEVEMENTS.map(({ id, name, icon, desc, reward }) => ({ id, name, icon, desc, reward }));
}
function progressOf(user, id) {
  normalizeProgression(user);
  if (MASTER_ACHIEVEMENTS[id]) {
    const civ = MASTER_ACHIEVEMENTS[id];
    return Math.min(MASTER_WIN_GOAL, Math.max(0, Number(user.byCiv && user.byCiv[civ] && user.byCiv[civ].wins) || 0));
  }
  if (id === 'gauntlet_clear') return user.achievements.gauntlet_clear ? 1 : 0;
  return user.achievements[id] ? 1 : 0;
}
module.exports = {
  ACHIEVEMENTS, ACHIEVEMENT_BY_ID, MASTER_ACHIEVEMENTS, MASTER_WIN_GOAL, COSMETICS, STAR_RULES,
  emptyProgression, normalizeProgression, rewardSet, computeMatchStars,
  unlockAchievements, equipCosmetic, publicAchievements, progressOf
};
