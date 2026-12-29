'use strict';

const crypto = require('crypto');
const { CARD_BY_ID, HERO_BY_ID, CIVS, SUMMONS, buildDeck } = require('./catalog');
const { decideAI } = require('./ai');

class GameError extends Error {}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
function newStats() {
  return {
    damageDealt: 0, damageTaken: 0, maxHit: 0, healing: 0, fullHpKills: 0, cardsPlayed: 0, skillsUsed: 0,
    resourcesGained: 0, mummiesSummoned: 0, kills: 0, defenses: 0,
    tomatoesThrown: 0, tomatoesReceived: 0, eggsThrown: 0, eggsReceived: 0
  };
}

const ACTIVE_SKILLS = new Set(['diaobing', 'dujun', 'chongzhen', 'buzhen', 'mingyin', 'nile', 'jingsi']);
const REPEATABLE_TRICKS = new Set(['jiedongfeng', 'weiweijiuzhao', 'taijinizhuan', 'wangji']);
const ARMOR_CAP = 5;
const RESOURCE_CAP_EG = 3;
const RESOURCE_CAP_IND = 3;
const RESOURCE_CAP_WATT = 4;
const RESOURCE_CAP_TIDE = 3;
const SUMMON_CAP = 3;
const TIDE_MARK_CAP = 2;
const XUANZU_SIGNET_CAP = 3;
const EMBER_CAP_BASE = 3;
const CN_ARMOR_ROUNDS = 2;
const LORD_ROLES = ['lord', 'loyalist', 'rebel', 'rebel', 'renegade'];
const ROLE_NAMES = { lord: '主公', loyalist: '忠臣', rebel: '反贼', renegade: '内奸' };
const ROLE_TEAMS = { lord: 'A', loyalist: 'A', rebel: 'B', renegade: 'C' };
const NEGATE_KINDS = new Set(['trick', 'event']);
const NEGATE_CARD_ID = 'wanwubuqin';
const HARMFUL_DELAYED_IDS = new Set(['tianping', 'shiguanchenmian', 'dawufengsuo', 'chijuan']);

class Game {
  constructor(opts) {
    this.id = opts.id || crypto.randomBytes(6).toString('hex');
    this.mode = opts.mode || '1v1';
    this.roleList = Array.isArray(opts.roleList) ? opts.roleList.slice() : null;
    this.roleConfig = opts.roleConfig || null;
    this.difficulty = opts.difficulty || 'normal';
    this.isTutorial = this.mode === 'tutorial';
    this.tutorialCiv = opts.tutorialCiv || null;
    this.isOnline = !!opts.isOnline;
    this.actionTimeoutMs = opts.actionTimeoutMs != null ? opts.actionTimeoutMs : (this.isOnline ? 75000 : 0);
    this.afkVoteWindowMs = opts.afkVoteWindowMs != null ? Number(opts.afkVoteWindowMs) : 30000;
    this.afkVote = null;
    this.afkVoteSeq = 0;
    this.afkVoteTimer = null;
    this.onAfkVotedOut = null;
    // 服务端对局可以设置 AI 行动节奏；测试默认 0，不额外等待
    this.aiPaceMs = opts.aiPaceMs || 0;
    this.onUpdate = opts.onUpdate || (() => {});
    this.onEnd = opts.onEnd || (() => {});
    this.createdAt = Date.now();
    this.uidCounter = 0;
    this.pendingSeq = 0;
    this.logSeq = 0;
    this.discardSeq = 0;
    this.pending = null;
    this.pendingTimer = null;
    this.turnDeadline = null;
    this.version = 0;
    this.ended = false;
    this.winnerTeam = null;
    this.round = 1;
    this.turnsInRound = 0;
    this.direction = 1;
    this.startingSeat = opts.startingSeat != null ? opts.startingSeat : 0;
    this.turnSeat = null;
    this.phase = 'waiting';
    this.global = {
      skillLockUntilRound: 0, trickLockUntilRound: 0, basicOnlyUntilRound: 0, resourceLockRound: 0, resourceLockedIds: [],
      tide: 'low', tideLogRound: 0, noAttackRangeRound: 0, fog: null, delayed: [],
      time: 'flow', timeMarkBonusUntilRound: 0, timeDamageMinusUntilRound: 0,
      summonBlockRound: 0, summonQuietRound: 0
    };
    this.tutorial = this.isTutorial
      ? { civ: this.tutorialCiv, steps: { play: false, attack: false, defense: false, heal: false, win: false } }
      : null;
    this.chat = [];
    this.chatLastAt = new Map();
    this.chatCounts = new Map();
    this.log = [];
    this.players = (opts.players || []).map((cfg, i) => this._createPlayer(cfg, i));
    this.playersById = new Map(this.players.map(p => [p.id, p]));
    this.playersBySeat = new Map(this.players.map(p => [p.seat, p]));
    this.skillWhitelist = null;
    if (this.isTutorial) {
      this.skillWhitelist = {};
      for (const p of this.players) {
        this.skillWhitelist[p.id] = p.civ === 'cn' ? ['tieqi'] : ['shengyi'];
      }
    }
    this.startedAt = null;
    this.endedAt = null;
  }

  _createPlayer(cfg, index) {
    const hero = HERO_BY_ID[cfg.heroId];
    if (!hero) throw new Error(`Unknown hero ${cfg.heroId}`);
    const seat = cfg.seat != null ? cfg.seat : index;
    const bonusHp = Math.max(0, Number(cfg.bonusHp) || 0);
    const baseHp = hero.hp + bonusHp;
    return {
      id: cfg.id,
      userId: cfg.userId || null,
      name: cfg.name || hero.name,
      seat,
      team: cfg.team || (this.mode === '2v2' ? (seat % 2 === 0 ? 'A' : 'B') : (seat === 0 ? 'A' : 'B')),
      role: cfg.role || null,
      roleRevealed: !!cfg.roleRevealed,
      isAI: !!cfg.isAI,
      filledAI: !!cfg.filledAI,
      difficulty: cfg.difficulty || this.difficulty,
      civ: cfg.civ || hero.civ,
      heroId: cfg.heroId,
      deck: Array.isArray(cfg.deck) ? cfg.deck.map(pair => [String(pair[0]), Math.max(0, Number(pair[1]) || 0)]) : null,
      deckId: cfg.deckId || null,
      deckName: cfg.deckName || null,
      hp: baseHp, maxHp: baseHp,
      armor: 0, armorExpireRound: 0, shield: 0, tempShield: 0, resource: 0,
      hand: [], drawPile: [], discard: [],
      equips: { weapon: null, armor: null, mount: null, treasure: null },
      delayed: [], minions: [], summons: [],
      alive: true,
      skillUsed: {},
      attackUsed: 0,
      cardsUsedThisTurn: 0,
      buffs: [],
      flags: {},
      tideMarks: 0,
      yinlangBy: null,
      playLimitNext: null,
      burnPile: [],
      emberBurnedTotal: 0,
      emberFlameLevel: 0,
      emberElegy: false,
      emberOathUsed: false,
      emberOathFirstPending: false,
      stats: newStats(),
      connected: true,
      afk: false,
      lastDamageReductionRound: 0,
      surrendered: false
    };
  }

  // ------------------------------ basic helpers ------------------------------
  nextUid() { return 'c' + (++this.uidCounter); }
  makeCard(id) { return { uid: this.nextUid(), id, marks: 0 }; }
  // “本回合使用过的首张牌”按玩家在本回合使用过的牌数计数：
  // 包含出牌阶段的牌、响应牌与濒死自救；新回合开始时统一归零。
  noteCardUsed(p) {
    p.stats.cardsPlayed++;
    p.cardsUsedThisTurn = (p.cardsUsedThisTurn || 0) + 1;
  }
  getPlayer(id) { return this.playersById.get(id); }
  playerBySeat(seat) { return this.playersBySeat.get(seat); }
  alivePlayers() { return this.players.filter(p => p.alive).sort((a, b) => a.seat - b.seat); }
  enemiesOf(p) {
    // 身份局中队友是暗牌：不能把“敌人范围”当作公开队伍信息，所有其他角色都可成为目标。
    if (this.mode === 'lord') return this.othersOf(p);
    return this.players.filter(x => x.alive && x.team !== p.team);
  }
  alliesOf(p) {
    // 身份局中无法确认队友；以“友方”为范围的牌 / 技能只作用于自己，避免通过治疗效果泄露暗牌。
    if (this.mode === 'lord') return p.alive ? [p] : [];
    return this.players.filter(x => x.alive && x.team === p.team);
  }
  othersOf(p) { return this.players.filter(x => x.alive && x.id !== p.id); }
  areAllies(a, b) {
    if (!a || !b || !a.alive || !b.alive) return false;
    if (a.id === b.id) return true;
    // 身份局隐藏队友：沿用 alliesOf 的规则，只把玩家自己当作已知同阵营。
    if (this.mode === 'lord') return false;
    return a.team === b.team;
  }
  resourceName(p) { return CIVS[p.civ].resourceName; }
  hero(p) { return HERO_BY_ID[p.heroId]; }
  currentTurnPlayer() { return this.turnSeat == null ? null : this.playerBySeat(this.turnSeat); }

  resourceCapOf(p) {
    if (!p) return 0;
    if (p.civ === 'eg') return RESOURCE_CAP_EG;
    if (p.civ === 'ind') return p.heroId === 'watt' ? RESOURCE_CAP_WATT : RESOURCE_CAP_IND;
    if (p.civ === 'tide') return RESOURCE_CAP_TIDE;
    if (p.civ === 'ember') {
      return p.flags && p.flags.emberCapFiveTurnKey === this.emberTurnKey() ? 5 : EMBER_CAP_BASE;
    }
    return Infinity;
  }

  emberTurnKey() { return this.round + ':' + this.turnSeat; }
  emberBurnedThisTurn(p) {
    return p && p.flags && p.flags.emberBurnTurnKey === this.emberTurnKey()
      ? Math.max(0, Number(p.flags.emberBurnedThisTurn) || 0)
      : 0;
  }
  emberBurnedThisRound(p) {
    return p && p.flags && p.flags.emberBurnedRoundNo === this.round
      ? Math.max(0, Number(p.flags.emberBurnedThisRound) || 0)
      : 0;
  }

  tideIsHigh() { return this.global.tide === 'high'; }
  tideIsLow() { return this.global.tide === 'low'; }
  tideLabel() { return this.tideIsHigh() ? '涨潮（浪涌）' : '退潮（深海）'; }
  rollDawuLimit() { return crypto.randomInt(2, 5); }
  fogIsActive() {
    const fog = this.global.fog;
    if (!fog) return false;
    const owner = this.getPlayer(fog.ownerId);
    return !!(owner && owner.alive);
  }
  attackNoRangeActive() { return this.global.noAttackRangeRound === this.round; }
  setTide(state, reason, actorId = null) {
    const next = state === 'high' ? 'high' : 'low';
    const prev = this.global.tide;
    this.global.tide = next;
    if (prev !== next) {
      this.addLog('tide', `潮汐转为${this.tideLabel()}${reason ? `（${reason}）` : ''}`, { actorId, tide: next, from: prev });
    } else if (reason) {
      this.addLog('tide', `潮汐仍为${this.tideLabel()}${reason ? `（${reason}）` : ''}`, { actorId, tide: next, from: prev });
    }
    return next;
  }
  toggleTide(reason, actorId = null) {
    return this.setTide(this.tideIsHigh() ? 'low' : 'high', reason, actorId);
  }
  tideSensitive() {
    return this.global.tide === 'high' || this.global.delayed.length > 0
      || this.players.some(p => p.civ === 'tide' && p.alive)
      || this.global.fog;
  }
  addTideMarks(p, amount, reason) {
    if (!p || !p.alive || amount <= 0) return 0;
    const before = Math.max(0, Number(p.tideMarks) || 0);
    p.tideMarks = Math.min(TIDE_MARK_CAP, before + amount);
    const gained = p.tideMarks - before;
    if (gained > 0) this.addLog('tide', `${p.name} 获得 ${gained} 枚汐痕（共 ${p.tideMarks}/${TIDE_MARK_CAP} 枚）${reason ? `（${reason}）` : ''}`, { actorId: p.id, targetId: p.id, amount: gained, tideMarks: p.tideMarks, tideMarkCap: TIDE_MARK_CAP });
    else this.addLog('tide', `${p.name} 的汐痕已达上限（${TIDE_MARK_CAP} 枚）`, { actorId: p.id, targetId: p.id, amount: 0, tideMarks: p.tideMarks, tideMarkCap: TIDE_MARK_CAP });
    return gained;
  }
  getXuanzu(p) {
    return p && Array.isArray(p.summons) ? (p.summons.find(s => s.type === 'xuanzu' && s.hp > 0) || null) : null;
  }
  xuanzuStanceOf(p) {
    if (!this.getXuanzu(p)) return '';
    if (p.flags.xuanzuFengshi) return 'fengshi';
    if (p.flags.xuanzuReflect) return 'xuanjia';
    if (p.flags.xuanzuQimen) return 'qimen';
    return '';
  }
  clearXuanzuStances(p) {
    if (!p || !p.flags) return;
    delete p.flags.xuanzuFengshi; delete p.flags.xuanzuReflect; delete p.flags.xuanzuQimen;
  }
  chargeXuanzu(p, source) {
    const x = this.getXuanzu(p); if (!x) return 0;
    const turnKey = this.round + ':' + this.turnSeat;
    const usedKey = source === 'armor' ? 'xuanzuArmorChargeKey' : 'xuanzuTrickChargeKey';
    if (p.flags[usedKey] === turnKey) return 0;
    p.flags[usedKey] = turnKey;
    const before = Math.max(0, Number(x.signets) || 0);
    if (before >= XUANZU_SIGNET_CAP) {
      this.addLog('skill', `${p.name} 的【玄枢阵盘】阵纹已达上限（${XUANZU_SIGNET_CAP} 枚）`, { actorId: p.id, skillId: 'xuanzu', signets: before });
      return 0;
    }
    x.signets = before + 1;
    this.addLog('skill', `${p.name} 的【玄枢阵盘】蓄阵：${source === 'armor' ? '获得护甲' : '使用计谋牌'}，阵纹 ${x.signets}/${XUANZU_SIGNET_CAP}`, { actorId: p.id, skillId: 'xuanzu', signets: x.signets, chargeSource: source });
    return 1;
  }
  timeIsFlow() { return this.global.time !== 'seal'; }
  timeIsSeal() { return this.global.time === 'seal'; }
  timeLabel() { return this.timeIsSeal() ? '封时' : '流时'; }
  setTimeState(state, reason, actorId = null) {
    const next = state === 'seal' ? 'seal' : 'flow';
    const prev = this.global.time;
    this.global.time = next;
    this.addLog('time', `${prev === next ? '时间仍为' : '时间切换为'}【${this.timeLabel()}】${reason ? `（${reason}）` : ''}`, { actorId, time: next, from: prev });
    return next;
  }
  toggleTimeState(reason, actorId = null) {
    return this.setTimeState(this.timeIsSeal() ? 'flow' : 'seal', reason, actorId);
  }
  timeMarkBonusActive() { return this.round <= (Number(this.global.timeMarkBonusUntilRound) || 0); }
  timeDamageMinusActive() { return this.round <= (Number(this.global.timeDamageMinusUntilRound) || 0); }
  timeSensitive() {
    return this.players.some(p => p.alive && p.civ === 'chrono')
      || this.timeIsSeal() || this.timeMarkBonusActive() || this.timeDamageMinusActive();
  }
  isResourceLocked(p) {
    return !!(p && this.global.resourceLockRound === this.round && (this.global.resourceLockedIds || []).includes(p.id));
  }
  lockResourceThisRound(p) {
    if (!p) return;
    if (this.global.resourceLockRound !== this.round) {
      this.global.resourceLockRound = this.round;
      this.global.resourceLockedIds = [];
    }
    if (!this.global.resourceLockedIds.includes(p.id)) this.global.resourceLockedIds.push(p.id);
  }
  summonBlocked(p) { return !!(p && (this.hasBuff(p, 'noSummon') || this.global.summonBlockRound === this.round)); }
  summonEffectsSuppressed() { return this.global.summonQuietRound === this.round; }
  isSummon(target) { return !!(target && target.isSummon); }
  getSummon(uid) {
    for (const p of this.players) {
      const s = p.summons.find(x => x.uid === uid || x.id === uid);
      if (s) return s;
    }
    return null;
  }
  getTargetEntity(id) { return this.getPlayer(id) || this.getSummon(id); }
  summonOwner(summon) { return summon ? this.getPlayer(summon.ownerId) : null; }
  summonAlive(summon) {
    const owner = this.summonOwner(summon);
    return !!(summon && summon.isSummon && summon.hp > 0 && owner && owner.alive);
  }
  makeSummon(p, type) {
    const def = SUMMONS[type];
    if (!p || !def) return null;
    const uid = 'sm' + this.nextUid();
    const summon = {
      id: uid, uid, isSummon: true, type,
      name: def.name, hp: def.hp, maxHp: def.maxHp, ownerId: p.id
    };
    p.summons.push(summon);
    return summon;
  }
  summonMachine(p, type, reason) {
    if (!p || !p.alive || !SUMMONS[type]) return null;
    if (this.summonBlocked(p)) {
      this.addLog('blocked', `${p.name} 受到召唤封锁，无法召唤机械造物`, { actorId: p.id });
      return null;
    }
    if (p.summons.length >= SUMMON_CAP) {
      this.addLog('info', `${p.name} 的机械造物已达上限（${SUMMON_CAP} 个），无法继续召唤`, { actorId: p.id });
      return null;
    }
    const summon = this.makeSummon(p, type);
    this.addLog('summon', `${p.name} 召唤了【${summon.name}】（体力 ${summon.hp}/${summon.maxHp}）${reason ? ` · ${reason}` : ''}`, { actorId: p.id, summonId: summon.uid, summonType: type, summonAction: 'spawn' });
    return summon;
  }
  async damageSummon(source, summon, amount, meta = {}) {
    if (this.ended || !summon || !summon.isSummon || summon.hp <= 0) return 0;
    const owner = this.summonOwner(summon);
    if (!owner || !owner.alive) return 0;
    const dmg = Math.max(0, Number(amount) || 0);
    if (dmg <= 0) return 0;
    summon.hp = Math.max(0, summon.hp - dmg);
    owner.summons = owner.summons.filter(s => s.uid !== summon.uid || s.hp > 0);
    if (source && source.alive) source.stats.damageDealt += dmg;
    this.addLog('damage', `${source ? source.name + ' 对 ' : ''}${owner.name} 的【${summon.name}】造成 ${dmg} 点伤害（剩余体力 ${summon.hp}/${summon.maxHp}）`, {
      actorId: source ? source.id : null, targetId: owner.id, summonId: summon.uid, amount: dmg, cardId: meta.cardId || null, sourceType: meta.sourceType || (meta.attack ? 'attack' : 'effect')
    });
    if (summon.hp <= 0) {
      const mechanical = ['ballista', 'ironcart', 'spinner'].includes(summon.type);
      this.addLog('death', mechanical ? `${owner.name} 的【${summon.name}】体力归零，爆裂退场` : `${owner.name} 的【${summon.name}】被摧毁`, {
        actorId: owner.id, summonId: summon.uid, summonType: summon.type, summonAction: mechanical ? 'explode' : 'death', summonExplode: mechanical, reason: '机械造物被摧毁'
      });
      if (summon.type === 'xuanzu') this.clearXuanzuStances(owner);
    }
    this.triggerZhengqiAfterDamage(source, meta, dmg);
    return dmg;
  }
  triggerZhengqiAfterDamage(source, meta, dealt) {
    if (this.ended || !source || !source.alive || !dealt || !meta.attack) return;
    if (!source.flags || !source.flags.zhengqiArmed || source.flags.zhengqiTriggered) return;
    if (!this.hasSkill(source, 'zhengqi')) return;
    source.flags.zhengqiTriggered = true;
    source.flags.zhengqiArmed = false;
    source.attackUsed = Math.max(0, (source.attackUsed || 0) - 1);
    this.addLog('skill', `${source.name} 的【蒸汽冲锋】生效：追加一次攻击机会`, { actorId: source.id, skillId: 'zhengqi' });
  }

  hasSkill(p, skillId) {
    if (!p.alive) return false;
    const hero = HERO_BY_ID[p.heroId];
    if (!hero || !hero.skills.some(s => s.id === skillId)) return false;
    if (this.skillLocked()) return false;
    if (p.buffs.some(b => b.stat === 'zhushenSleep') && hero.skills.some(s => s.id === skillId && s.type === 'active')) return false;
    if (this.skillWhitelist && this.skillWhitelist[p.id] && !this.skillWhitelist[p.id].includes(skillId)) return false;
    return true;
  }
  skillLocked() { return this.round <= this.global.skillLockUntilRound; }
  trickLocked(p = null) { return this.round <= this.global.trickLockUntilRound || this.zhushenSleepActive(p); }
  basicOnlyActive() { return this.round <= this.global.basicOnlyUntilRound; }
  zhushenSleepActive(p = null) {
    if (p) return p.buffs.some(b => b.stat === 'zhushenSleep');
    return this.players.some(x => x.buffs.some(b => b.stat === 'zhushenSleep'));
  }
  lockRemaining(until) { return Math.max(0, until - this.round + 1); }

  // ------------------------------ 刻痕 / 护盾 / 封时流时 ------------------------------
  cardMarks(cardInst) {
    return cardInst ? Math.max(0, Math.floor(Number(cardInst.marks) || 0)) : 0;
  }
  cardMarkCap(cardInst) {
    const def = cardInst ? CARD_BY_ID[cardInst.id] : null;
    if (!def) return Infinity;
    return 3;
  }
  cardValueBonus(cardInst) {
    return 0;
  }
  markedCardsOf(p) {
    if (!p) return [];
    const cards = [];
    for (const c of p.hand || []) if (this.cardMarks(c) > 0) cards.push(c);
    for (const c of Object.values(p.equips || {})) if (c && this.cardMarks(c) > 0) cards.push(c);
    return cards;
  }
  cardsOfPlayer(p, includeEquip = true) {
    const cards = [];
    for (const c of (p && p.hand) || []) cards.push(c);
    if (includeEquip) for (const c of Object.values((p && p.equips) || {})) if (c) cards.push(c);
    return cards;
  }
  takeOwnCard(p, uid) {
    if (!p || !uid) return null;
    const handIdx = p.hand.findIndex(c => c.uid === uid);
    if (handIdx >= 0) return p.hand.splice(handIdx, 1)[0];
    for (const slot of Object.keys(p.equips || {})) {
      if (p.equips[slot] && p.equips[slot].uid === uid) {
        const card = p.equips[slot];
        p.equips[slot] = null;
        return card;
      }
    }
    return null;
  }
  markTotalOf(p) {
    if (!p) return 0;
    let total = 0;
    for (const c of this.cardsOfPlayer(p, true)) total += this.cardMarks(c);
    for (const d of p.delayed || []) if (d.card) total += this.cardMarks(d.card);
    return total;
  }
  triggerFuhen(owner, cardInst, reason) {
    if (this.ended || !owner) return;
    for (const q of this.players) {
      if (!q.alive || !this.hasSkill(q, 'fuhen')) continue;
      if (!this.areAllies(q, owner)) continue;
      if (Math.random() < 0.5) {
        this.drawCards(q, 1, '抚痕');
        this.addLog('skill', `${q.name} 的【抚痕】触发：${owner.name} 的【${CARD_BY_ID[cardInst.id] ? CARD_BY_ID[cardInst.id].name : '牌'}】获得刻痕，摸 1 张牌`, { actorId: q.id, skillId: 'fuhen', targetId: owner.id, cardId: cardInst ? cardInst.id : null });
      }
    }
  }
  addMarks(cardInst, amount, owner, reason, opts = {}) {
    if (!cardInst || this.ended) return 0;
    let incoming = Math.max(0, Math.floor(Number(amount) || 0));
    if (incoming <= 0) return 0;
    if (opts.playBonus && this.timeMarkBonusActive()) incoming += 1;
    const cap = this.cardMarkCap(cardInst);
    const before = this.cardMarks(cardInst);
    const after = Math.min(cap, before + incoming);
    const actual = Math.max(0, after - before);
    if (actual <= 0) {
      const def = CARD_BY_ID[cardInst.id];
      if (def && Number.isFinite(cap)) this.addLog('mark', `${owner ? owner.name + ' 的' : ''}【${def.name}】刻痕已达上限（${cap} 层）`, { actorId: owner ? owner.id : null, cardId: cardInst.id });
      return 0;
    }
    cardInst.marks = after;
    const def = CARD_BY_ID[cardInst.id];
    this.addLog('mark', `${owner ? owner.name + ' 的' : ''}【${def ? def.name : '牌'}】获得 ${actual} 层刻痕（现 ${after} 层）${reason ? ` · ${reason}` : ''}`, { actorId: owner ? owner.id : null, targetId: owner ? owner.id : null, cardId: cardInst.id, amount: actual, marks: after });
    this.triggerFuhen(owner, cardInst, reason);
    return actual;
  }
  applyPlayMarkEffects(owner, cardInst, def) {
    if (!owner || !owner.alive || !cardInst || !def) return;
    const before = this.cardMarks(cardInst);
    if (before > 0) {
      if (this.hasSkill(owner, 'shenjuan')) {
        this.addMarks(cardInst, 1, owner, '深镌', { playBonus: true });
      }
      if (owner.equips && owner.equips.weapon && owner.equips.weapon.id === 'kezhui' && !owner.flags.kezhuiUsed) {
        owner.flags.kezhuiUsed = true;
        this.addMarks(cardInst, 1, owner, '刻锥', { playBonus: true });
      }
      if (owner.shijihuiMarkBonus && !owner.flags.shijihuiMarkUsed) {
        owner.flags.shijihuiMarkUsed = true;
        this.addMarks(cardInst, 1, owner, '时祭徽', { playBonus: true });
      }
    }
    if (['shici', 'shizhi', 'shiyu'].includes(def.id)) {
      this.addMarks(cardInst, 1, owner, def.name, { playBonus: true });
    }
  }
  async triggerChronoMarkDamage(owner, cardInst, def) {
    if (this.ended || !owner || !owner.alive || !cardInst || !def) return 0;
    const marks = this.cardMarks(cardInst);
    if (marks < 3) return 0;
    const targets = this.alivePlayers().filter(t => t.id !== owner.id);
    if (!targets.length) return 0;
    let chosenId = targets[0].id;
    if (targets.length > 1) {
      const options = targets.map(t => ({
        value: t.id,
        label: `${t.name}（体力 ${t.hp}/${t.maxHp}${t.armor ? ` · 护甲 ${t.armor}` : ''}${(Number(t.shield) || 0) + (Number(t.tempShield) || 0) > 0 ? ` · 护盾 ${(Number(t.shield) || 0) + (Number(t.tempShield) || 0)}` : ''}）`
      }));
      chosenId = await this.askChoice(owner, 'chronoMarkDamage', '刻痕 · 满痕', `【${def.name}】已积满 3 层刻痕：请指定一名角色，额外受到 1 点伤害。`, options, { cardId: def.id, marks, trigger: 1, triggers: 1, amount: 1 });
      if (this.ended) return 0;
    }
    const target = this.getPlayer(chosenId);
    if (!target || !target.alive) return 0;
    this.addLog('mark', `【${def.name}】满刻痕触发：${owner.name} 指定 ${target.name} 受到 1 点额外伤害`, { actorId: owner.id, targetId: target.id, cardId: def.id, amount: 1, marks });
    return this.dealDamage(owner, target, 1, { cardId: def.id, sourceType: 'mark' });
  }
  gainShield(p, amount, reason, opts = {}) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (!p || !p.alive || !n) return 0;
    const field = opts.temporary ? 'tempShield' : 'shield';
    let total = n;
    let amuletExtra = 0;
    const amuletKey = this.emberTurnKey();
    if (p.equips && p.equips.armor && p.equips.armor.id === 'yuwenhufu' && p.flags.emberAmuletTurnKey !== amuletKey) {
      p.flags.emberAmuletTurnKey = amuletKey;
      amuletExtra = 1;
      total += amuletExtra;
    }
    p[field] = Math.max(0, Number(p[field]) || 0) + total;
    this.addLog('shield', `${p.name} 获得 ${total} 点${opts.temporary ? '临时' : ''}护盾${reason ? `（${reason}）` : ''}${amuletExtra ? '（余温护符额外 +1）' : ''}（当前 ${p[field]}）`, { actorId: p.id, targetId: p.id, amount: total, temporary: !!opts.temporary });
    return total;
  }
  hasAllyPassive(target, skillId) {
    if (!target || !target.alive) return false;
    if (this.hasSkill(target, skillId)) return true;
    if (this.mode === 'lord') return false;
    return this.players.some(q => q.alive && q.id !== target.id && q.team === target.team && this.hasSkill(q, skillId));
  }

  addLog(type, text, data = {}) {
    const entry = { seq: ++this.logSeq, type, text, t: Date.now(), ...data };
    this.log.push(entry);
    if (this.log.length > 400) this.log.splice(0, this.log.length - 400);
    return entry;
  }

  discardCard(p, card) {
    if (!p || !card) return;
    card.discardSeq = ++this.discardSeq;
    p.discard.push(card);
  }

  notify() {
    this.version = (this.version || 0) + 1;
    try { this.onUpdate(this); } catch (e) { console.error('[notify]', e); }
  }

  // ------------------------------ buffs & distances ------------------------------
  addBuff(p, buff) {
    if (!p) return;
    p.buffs.push({ harmful: false, ...buff });
  }
  sumBuff(p, stat) {
    return p.buffs.reduce((sum, b) => b.stat === stat ? sum + b.value : sum, 0);
  }
  hasBuff(p, stat) { return p.buffs.some(b => b.stat === stat); }
  takeBuffSum(p, stat) {
    const matched = p.buffs.filter(b => b.stat === stat);
    if (!matched.length) return 0;
    p.buffs = p.buffs.filter(b => b.stat !== stat);
    return matched.reduce((s, b) => s + b.value, 0);
  }
  removeExpiredBuffs(seat) {
    for (const p of this.players) {
      p.buffs = p.buffs.filter(b => b.expireSeat !== seat);
    }
  }
  attackRangeOf(p) {
    let r = 1;
    if (p.equips.weapon && p.equips.weapon.id === 'jiguangliannu') r += 1;
    if (p.equips.weapon && p.equips.weapon.id === 'zhengqichui') r += 1;
    if (p.equips.mount && p.equips.mount.id === 'jinguzhanma') {
      // 坐骑本身已在 distance() 中提供 -1 距离；这里只结算焚烧后的额外攻击距离。
      if (p.flags.emberMountTurnKey === this.emberTurnKey()) r += Math.max(0, Number(p.flags.emberMountBonus) || 0);
    }
    if (this.hasSkill(p, 'guidao') && !p.flags.guidaoUsedTurn) r += 1;
    if (p.flags.xuanzuFengshi) r += 1;
    r += this.sumBuff(p, 'attackRange');
    return Math.max(1, r);
  }
  defenseRangeOf(p) {
    let d = 0;
    if (p.equips.mount && (p.equips.mount.id === 'muyuan' || (p.equips.mount.id === 'yunmeichexiang' && p.equips.mount.mode === 'defense'))) d += 1;
    d += this.sumBuff(p, 'defenseRange');
    return d;
  }
  baseDistance(a, b) {
    if (a.id === b.id) return 0;
    const alive = this.alivePlayers();
    const ia = alive.findIndex(x => x.id === a.id);
    const ib = alive.findIndex(x => x.id === b.id);
    if (ia < 0 || ib < 0) return Infinity;
    const n = alive.length;
    return Math.min(Math.abs(ia - ib), n - Math.abs(ia - ib));
  }
  distance(a, b) {
    let d = this.baseDistance(a, b);
    if (a && a.equips) {
      if (a.equips.weapon) d = Math.max(0, d - 1);
      if (a.equips.mount) d = Math.max(0, d - 1);
    }
    if (this.fogIsActive()) d += 1;
    return d;
  }
  attackDistance(attacker, target) {
    let actual = target;
    if (this.isSummon(target)) {
      const owner = this.summonOwner(target);
      if (!owner || !owner.alive) return Infinity;
      actual = owner;
    }
    let d = this.distance(attacker, actual);
    if (!isFinite(d)) return d;
    if (this.hasSkill(attacker, 'hewei') && attacker.civ !== actual.civ) d = Math.max(1, d - 1);
    if (attacker.flags.tideHighDistance && this.tideIsHigh()) d = Math.max(0, d - 1);
    if (actual.flags.tideLowAura && this.tideIsLow() && attacker.id !== actual.id) d += 1;
    d += this.defenseRangeOf(actual);
    return d;
  }
  inAttackRange(attacker, target) {
    if (!attacker || !attacker.alive) return false;
    if (this.isSummon(target)) {
      if (!this.summonAlive(target)) return false;
      if (this.attackNoRangeActive()) return true;
      return this.attackDistance(attacker, target) <= this.attackRangeOf(attacker);
    }
    if (!target || !target.alive) return false;
    if (this.attackNoRangeActive()) return true;
    return this.attackDistance(attacker, target) <= this.attackRangeOf(attacker);
  }
  maxAttacks(p) {
    let n = 1;
    if (p.equips.weapon && (p.equips.weapon.id === 'jiguangliannu' || p.equips.weapon.id === 'zhengqichui')) n += 1;
    return n;
  }
  attackSteamCost(p) {
    if (p && p.equips.weapon && p.equips.weapon.id === 'zhengqichui' && p.attackUsed >= 1) return 1;
    return 0;
  }
  getAttackTargets(user, cardId) {
    if (user.flags.cannotAttackThisTurn) return [];
    let enemies = this.enemiesOf(user);
    if (user.flags.attackBanSourceId) enemies = enemies.filter(e => e.id !== user.flags.attackBanSourceId);
    const enemySummons = enemies.flatMap(e => e.summons.filter(s => s.hp > 0));
    const tauntSummons = enemySummons.filter(s => s.type === 'tidewraith');
    if (tauntSummons.length) return tauntSummons;
    if (cardId === 'pozhensuo') return [...enemies, ...enemySummons];
    return [...enemies, ...enemySummons].filter(t => this.inAttackRange(user, t));
  }
  estimateAttackDamage(user, cardId, target, cardInst = null) {
    if (!target) return 0;
    const targetIsSummon = this.isSummon(target);
    const targetOwner = targetIsSummon ? this.summonOwner(target) : null;
    const targetCiv = targetIsSummon ? (targetOwner ? targetOwner.civ : null) : target.civ;
    let dmg = cardId === 'pozhensuo' ? 1 + ((user.cardsUsedThisTurn || 0) === 0 ? 1 : 0) : 1;
    if (cardId === 'shici') dmg = cardInst ? 1 + Math.min(1, this.cardMarks(cardInst)) : 1;
    else if (cardInst) dmg += this.cardValueBonus(cardInst);
    if (this.turnSeat === user.seat && this.hasSkill(user, 'tieqi') && !user.flags.tieqiUsed) {
      dmg += 1;
    }
    if (user.equips.weapon && user.equips.weapon.id === 'minglangquanzhang' && user.resource > 0) dmg += 1;
    dmg += this.sumBuff(user, 'attackDamage');
    if (cardId === 'jinren') dmg += Math.min(2, this.emberBurnedThisTurn(user));
    if (cardId === 'xinhuozhan' && user.resource >= 2) dmg += 1;
    if (user.flags.emberAttackBonusTurnKey === this.emberTurnKey()) dmg += Math.max(0, Number(user.flags.emberAttackBonus) || 0);
    if (user.flags.xuanzuFengshi && CARD_BY_ID[cardId] && CARD_BY_ID[cardId].kind === 'attack') dmg += 1;
    return dmg;
  }

  canRepeatTrick(cardId, originalUser, target, ctx) {
    if (!REPEATABLE_TRICKS.has(cardId)) return false;
    if (cardId === 'weiweijiuzhao') return !!(target && target.alive);
    if (cardId === 'wangji') return !!(target && target.alive && ctx.wangjiDamage > 0);
    return true;
  }
  hasRemovableNegative(p) {
    return p.delayed.some(d => d.id === 'tianping') || p.buffs.some(b => b.harmful && b.undiscardable !== true) || !!p.flags.cannotAttackThisTurn;
  }

  // 1.60.0 五张“解控”牌：把当前引擎里各种负面状态做成可枚举、可移除的一项。
  // 保留旧 hasRemovableNegative/removeNegatives 给“净祀”，新卡只移除选中的 1 项。
  bodyNegativeOptions(p) {
    if (!p) return [];
    const out = [];
    for (let i = 0; i < p.buffs.length; i++) {
      const b = p.buffs[i];
      if (!b) continue;
      const negative = b.harmful || (b.stat === 'takenModThisTurn' && Number(b.value) > 0);
      if (!negative) continue;
      let label = b.label || b.stat;
      if (b.stat === 'noSummon') label = '不能召唤 · ' + label;
      else if (b.stat === 'noGainResource') label = '不能获得资源 · ' + label;
      else if (b.stat === 'zhushenSleep') label = '技能与计谋被封印 · ' + label;
      else if (b.stat === 'abyssEcho') label = '深渊回响（' + (b.value || 1) + ' 回合）';
      else if (b.stat === 'takenModThisTurn') label = '受到伤害 +' + Math.abs(Number(b.value) || 0) + ' · ' + (b.label || '');
      out.push({ value: 'buff:' + i, label, sourceCard: b.sourceCard || null, stat: b.stat });
    }
    if (p.flags.cannotAttackThisTurn) out.push({ value: 'flag:cannotAttack', label: '本回合不能使用攻击牌', sourceCard: 'tianping' });
    if (Number(p.flags.drawPenalty) > 0) out.push({ value: 'flag:drawPenalty', label: '本回合摸牌阶段少摸 ' + p.flags.drawPenalty + ' 张', sourceCard: 'shiguanchenmian' });
    if (p.flags.skipPlayPhase) out.push({ value: 'flag:skipPlayPhase', label: '本回合跳过出牌阶段', sourceCard: 'dawufengsuo' });
    if (p.playLimitNext != null) out.push({ value: 'flag:playLimitNext', label: '下个出牌阶段最多使用 ' + p.playLimitNext + ' 张牌', sourceCard: p.playLimitSourceCard || 'jingzhilaolong' });
    if (p.flags.playLimitRemaining != null) out.push({ value: 'flag:playLimitRemaining', label: '本出牌阶段还能使用 ' + p.flags.playLimitRemaining + ' 张牌', sourceCard: p.flags.playLimitSourceCard || null });
    if (p.flags.attackBanSourceId) out.push({ value: 'flag:attackBan', label: '本回合不能对指定角色使用攻击牌' });
    if (this.isResourceLocked(p)) out.push({ value: 'global:resourceLock', label: '本轮不能使用资源牌', sourceCard: 'jingjijieji' });
    if (this.global.noHealTurnKey === this.round + ':' + this.turnSeat) out.push({ value: 'global:noHeal', label: '本回合不能使用恢复牌', sourceCard: 'yinghuoshouxin' });
    if (this.basicOnlyActive()) out.push({ value: 'global:basicOnly', label: '本回合只能使用基础牌' });
    return out;
  }
  delayedNegativeOptions(p) {
    if (!p) return [];
    return (p.delayed || []).filter(d => HARMFUL_DELAYED_IDS.has(d.id)).map(d => {
      const def = CARD_BY_ID[d.id];
      return { value: 'delayed:' + d.uid, label: '判定区【' + (def ? def.name : d.id) + '】', sourceCard: d.id };
    });
  }
  selfNegativeOptions(p) {
    return [...this.bodyNegativeOptions(p), ...this.delayedNegativeOptions(p)];
  }
  blockOptions(p) {
    return this.bodyNegativeOptions(p).filter(o => {
      if (['flag:skipPlayPhase', 'flag:playLimitNext', 'flag:playLimitRemaining', 'global:resourceLock'].includes(o.value)) return true;
      return o.value.startsWith('buff:') && ['noSummon', 'noGainResource'].includes(o.stat);
    });
  }
  sealOptions(p) {
    const out = this.bodyNegativeOptions(p).filter(o => {
      if (['flag:cannotAttack', 'flag:playLimitNext', 'flag:playLimitRemaining', 'global:resourceLock', 'global:noHeal', 'global:basicOnly'].includes(o.value)) return true;
      return o.value.startsWith('buff:') && o.stat === 'zhushenSleep';
    });
    if (this.skillLocked()) out.push({ value: 'global:skillLock', label: '所有主动技能被封锁' });
    if (this.round <= this.global.trickLockUntilRound) out.push({ value: 'global:trickLock', label: '本回合不能使用计谋牌' });
    return out;
  }
  removeNegativeOption(p, opt) {
    if (!p || !opt) return false;
    const token = typeof opt === 'string' ? opt : opt.value;
    if (token.startsWith('buff:')) {
      const idx = Number(token.slice(5));
      if (!Number.isInteger(idx) || !p.buffs[idx]) return false;
      p.buffs.splice(idx, 1);
      return true;
    }
    if (token.startsWith('delayed:')) {
      const uid = token.slice(8);
      const idx = p.delayed.findIndex(d => d.uid === uid);
      if (idx < 0) return false;
      const d = p.delayed.splice(idx, 1)[0];
      if (!d.ephemeral) {
        const owner = this.getPlayer(d.ownerId) || p;
        this.discardCard(owner, d.card ? { ...d.card, resolved: true } : { uid: d.uid, id: d.id, resolved: true });
      }
      return true;
    }
    switch (token) {
      case 'flag:cannotAttack': p.flags.cannotAttackThisTurn = false; return true;
      case 'flag:drawPenalty': p.flags.drawPenalty = 0; return true;
      case 'flag:skipPlayPhase': p.flags.skipPlayPhase = false; return true;
      case 'flag:playLimitNext': p.playLimitNext = null; return true;
      case 'flag:playLimitRemaining': delete p.flags.playLimitRemaining; return true;
      case 'flag:attackBan': p.flags.attackBanSourceId = null; return true;
      case 'global:resourceLock':
        this.global.resourceLockedIds = (this.global.resourceLockedIds || []).filter(id => id !== p.id); return true;
      case 'global:noHeal':
        if (this.global.noHealTurnKey === this.round + ':' + this.turnSeat) this.global.noHealTurnKey = null; return true;
      case 'global:basicOnly': this.global.basicOnlyUntilRound = 0; return true;
      case 'global:skillLock': this.global.skillLockUntilRound = 0; return true;
      case 'global:trickLock': this.global.trickLockUntilRound = 0; return true;
      default: return false;
    }
  }

  // ------------------------------ card piles ------------------------------
  _buildDeck(p) {
    let ids;
    if (Array.isArray(p.deck) && p.deck.length) {
      ids = [];
      for (const pair of p.deck) {
        const id = pair && pair[0];
        const count = Math.max(0, Math.floor(Number(pair && pair[1]) || 0));
        if (!CARD_BY_ID[id]) continue;
        for (let i = 0; i < count; i++) ids.push(id);
      }
      if (!ids.length) ids = buildDeck(p.civ, this.isTutorial);
    } else {
      ids = buildDeck(p.civ, this.isTutorial);
    }
    shuffle(ids);
    p.drawPile = ids.map(id => this.makeCard(id));
    if (this.isTutorial) {
      const wanted = p.isAI
        ? (p.civ === 'cn' ? ['pozhensuo', 'taijibu', 'taijibu', 'shennongdan'] : ['mingji', 'fangfan', 'yongshengdao', 'mingji'])
        : (p.civ === 'cn' ? ['pozhensuo', 'taijibu', 'taijibu', 'shennongdan'] : ['mingji', 'fangfan', 'yongshengdao', 'mingji']);
      for (const id of wanted) {
        const idx = p.drawPile.findIndex(c => c.id === id);
        if (idx >= 0) p.hand.push(p.drawPile.splice(idx, 1)[0]);
      }
    }
  }
  _reshuffle(p) {
    if (!p.discard.length) return false;
    const shuffled = shuffle(p.discard.splice(0, p.discard.length));
    p.drawPile = shuffled.concat(p.drawPile);
    return true;
  }
  drawCards(p, count, reason, opts = {}) {
    if (!p.alive) return 0;
    if (this._markBonusCard && !opts.noMarkBonus && Number(count) > 0) count = Number(count) + 1;
    let drawn = 0;
    for (let i = 0; i < count; i++) {
      if (!p.drawPile.length) {
        if (!this._reshuffle(p)) break;
        if (!opts.noReshuffleLog) this.addLog('info', `${p.name} 的牌堆耗尽，弃牌堆重新洗入牌堆`, { actorId: p.id });
      }
      if (!p.drawPile.length) break;
      const drawnCard = p.drawPile.pop();
      if (drawnCard) { delete drawnCard.resolved; p.hand.push(drawnCard); }
      drawn++;
    }
    if (drawn > 0) {
      this.addLog('draw', `${p.name} 摸了 ${drawn} 张牌${reason ? `（${reason}）` : ''}`, { actorId: p.id, count: drawn, reason: reason || '' });
    } else {
      this.addLog('info', `${p.name} 无牌可摸`, { actorId: p.id });
    }
    return drawn;
  }
  ensureDrawPile(p, needed) {
    if (p.drawPile.length < needed && p.discard.length) {
      this._reshuffle(p);
      this.addLog('info', `${p.name} 将弃牌堆重新洗入牌堆`, { actorId: p.id });
    }
  }
  topCards(p, n) {
    this.ensureDrawPile(p, n);
    const k = Math.min(n, p.drawPile.length);
    return p.drawPile.slice(-k).reverse();
  }
  setTopCards(p, ordered) {
    const n = ordered.length;
    if (!n) return;
    p.drawPile.splice(p.drawPile.length - n, n);
    for (let i = ordered.length - 1; i >= 0; i--) p.drawPile.push(ordered[i]);
  }

  // ------------------------------ online opening-hand balance ------------------------------
  // Online rooms only: estimate the maximum direct damage an opening hand can produce in one
  // turn (with the normal one-attack limit, or two attacks when an extra-attack weapon is held).
  // Keep that estimate around 3 points so a lucky opening hand should not delete a full-health
  // hero before they get a turn. This is a soft deal-balancing rule, not a change to combat rules.
  openingHandThreat(p) {
    if (!p || !Array.isArray(p.hand)) return 0;
    const defs = p.hand.map(c => c && CARD_BY_ID[c.id]).filter(Boolean);
    const extraDamageCards = new Set(['wangzhezhisheng', 'fanjianji', 'liaoyuandongfeng', 'yinghuoshouxin', 'bagongtinggong', 'gaoyaxiefang', 'wangji', 'ballista']);
    const attacks = p.hand.filter(c => c && CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'attack');
    const extras = defs.filter(d => extraDamageCards.has(d.id)).length;
    const extraAttackWeapon = defs.some(d => d.id === 'jiguangliannu' || d.id === 'zhengqichui');
    const allowed = extraAttackWeapon ? 2 : 1;
    const singleDamage = (inst, first) => {
      const id = inst.id;
      let dmg = id === 'pozhensuo' ? (first ? 2 : 1) : (id === 'tieqichongzhen' ? 2 : (id === 'shici' ? 2 : 1));
      if (first && this.hasSkill(p, 'tieqi')) dmg += 1;
      return dmg;
    };
    let attackDamage = 0;
    if (allowed === 1) {
      for (const a of attacks) attackDamage = Math.max(attackDamage, singleDamage(a, true));
    } else {
      for (let i = 0; i < attacks.length; i++) for (let j = 0; j < attacks.length; j++) {
        if (i === j) continue;
        attackDamage = Math.max(attackDamage, singleDamage(attacks[i], true) + singleDamage(attacks[j], false));
      }
    }
    return attackDamage + extras;
  }
  _redrawOpeningHand(p) {
    const count = p.hand.length;
    if (!count) return;
    for (const c of p.hand) p.drawPile.push(c);
    p.hand = [];
    shuffle(p.drawPile);
    for (let i = 0; i < count && p.drawPile.length; i++) p.hand.push(p.drawPile.pop());
  }
  openingHandShapeOk(p) {
    const defs = (p.hand || []).map(c => c && CARD_BY_ID[c.id]).filter(Boolean);
    const hasSupport = defs.some(d => d.kind === 'defense' || d.kind === 'heal');
    const attacks = defs.filter(d => d.kind === 'attack').length;
    const hasCrossbow = defs.some(d => d.id === 'jiguangliannu');
    return hasSupport && !(hasCrossbow && attacks >= 2);
  }
  _repairOpeningShape(p) {
    if (!p || !Array.isArray(p.hand)) return;
    const defOf = c => c && CARD_BY_ID[c.id];
    if (!(p.hand.some(c => { const d = defOf(c); return d && (d.kind === 'defense' || d.kind === 'heal'); }))) {
      const supportIdx = p.drawPile.findIndex(c => { const d = defOf(c); return d && (d.kind === 'defense' || d.kind === 'heal'); });
      const dropIdx = p.hand.findIndex(c => { const d = defOf(c); return d && d.kind !== 'defense' && d.kind !== 'heal'; });
      if (supportIdx >= 0 && dropIdx >= 0) {
        const incoming = p.drawPile[supportIdx]; p.drawPile[supportIdx] = p.hand[dropIdx]; p.hand[dropIdx] = incoming;
      }
    }
    const defs = p.hand.map(defOf);
    if (defs.some(d => d && d.id === 'jiguangliannu') && defs.filter(d => d && d.kind === 'attack').length >= 2) {
      const crossbowIdx = p.hand.findIndex(c => defOf(c) && defOf(c).id === 'jiguangliannu');
      const attackIdx = p.hand.findIndex(c => defOf(c) && defOf(c).kind === 'attack');
      const swapIdx = crossbowIdx >= 0 ? crossbowIdx : attackIdx;
      const safeIdx = p.drawPile.findIndex(c => { const d = defOf(c); return d && d.kind !== 'attack' && d.id !== 'jiguangliannu'; });
      if (swapIdx >= 0 && safeIdx >= 0) {
        const outgoing = p.hand[swapIdx]; p.hand[swapIdx] = p.drawPile[safeIdx]; p.drawPile[safeIdx] = outgoing;
      }
    }
  }
  _shapeOpeningHand(p) {
    let tries = 0;
    while (!this.openingHandShapeOk(p) && tries++ < 48) this._redrawOpeningHand(p);
    if (!this.openingHandShapeOk(p)) this._repairOpeningShape(p);
  }
  _shapeOpeningHands() {
    for (const p of this.players) if (p.hand && p.hand.length) this._shapeOpeningHand(p);
  }
  _balanceOnlineOpeningHands() {
    const budget = 3;
    const info = { budget, players: 0, redraws: 0, maxThreat: 0 };
    if (!this.isOnline) return info;
    for (const p of this.players) {
      info.players++;
      let threat = this.openingHandThreat(p);
      let tries = 0;
      while ((threat > budget || !this.openingHandShapeOk(p)) && tries < 48) {
        this._redrawOpeningHand(p);
        tries++; info.redraws++;
        threat = this.openingHandThreat(p);
      }
      if (!this.openingHandShapeOk(p)) this._repairOpeningShape(p);
      // Deterministic safety net for the rare tail where random redraws keep a dangerous hand:
      // swap an offending card for a non-damaging card from the same draw pile.
      const extraIds = new Set(['wangzhezhisheng', 'fanjianji', 'liaoyuandongfeng', 'yinghuoshouxin', 'bagongtinggong', 'gaoyaxiefang', 'wangji', 'ballista']);
      for (let guard = 0; threat > budget && guard < 12; guard++) {
        const badIdx = p.hand.findIndex(c => c && CARD_BY_ID[c.id] && (CARD_BY_ID[c.id].kind === 'attack' || extraIds.has(c.id)));
        const safeIdx = p.drawPile.findIndex(c => c && CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind !== 'attack' && !extraIds.has(c.id));
        if (badIdx < 0 || safeIdx < 0) break;
        const bad = p.hand[badIdx];
        p.hand[badIdx] = p.drawPile[safeIdx];
        p.drawPile[safeIdx] = bad;
        threat = this.openingHandThreat(p);
      }
      if (!this.openingHandShapeOk(p)) this._repairOpeningShape(p);
      info.maxThreat = Math.max(info.maxThreat, threat);
    }
    this.openingBalance = info;
    return info;
  }

  // ------------------------------ lord / identity mode helpers ------------------------------
  assignLordRoles() {
    const custom = this.roleList && this.roleList.length;
    if (!custom && this.players.length !== 5) throw new Error('主公模式默认需要 5 名玩家');
    if (custom && this.roleList.length !== this.players.length) throw new Error('身份配比与玩家人数不一致');
    const roles = shuffle(custom ? this.roleList.slice() : LORD_ROLES.slice());
    const lordCount = roles.filter(r => r === 'lord').length;
    const renegadeCount = roles.filter(r => r === 'renegade').length;
    if (lordCount !== 1) throw new Error('身份局必须有且只有一名主公');
    if (renegadeCount > 1) throw new Error('身份局最多只能有一名内奸');
    if (roles.some(r => !ROLE_TEAMS[r])) throw new Error('身份配比中存在无法识别的身份');
    this.players.forEach((p, i) => {
      p.role = roles[i];
      p.team = ROLE_TEAMS[p.role];
      p.roleRevealed = p.role === 'lord';
      if (p.role === 'lord') { p.maxHp += 1; p.hp = p.maxHp; }
    });
    const lord = this.players.find(p => p.role === 'lord');
    this.startingSeat = lord.seat;
    const counts = {};
    for (const r of roles) counts[r] = (counts[r] || 0) + 1;
    this.roleConfig = this.roleConfig || { lord: 1, loyalist: counts.loyalist || 0, rebel: counts.rebel || 0, renegade: counts.renegade || 0 };
    this.addLog('info', `身份局开始：本局的主公是 ${lord.name}（配置：${counts.lord || 1} 主 / ${counts.loyalist || 0} 忠 / ${counts.rebel || 0} 反 / ${counts.renegade || 0} 内）`, { actorId: lord.id, role: 'lord' });
  }

  isRoleVisibleTo(p, viewerId) {
    if (this.mode !== 'lord') return true;
    if (this.ended || p.id === viewerId) return true;
    if (p.role === 'lord' || p.roleRevealed || !p.alive) return true;
    return false;
  }

  checkLordVictory(reason) {
    if (this.ended || this.mode !== 'lord') return false;
    const lord = this.players.find(p => p.role === 'lord');
    const alive = this.alivePlayers();
    if (!lord || !lord.alive) {
      const onlyRenegade = alive.length === 1 && alive[0].role === 'renegade';
      this.finishGame(onlyRenegade ? 'C' : 'B', onlyRenegade ? '内奸独存' : (reason || '主公陨落'));
      return true;
    }
    const threats = alive.filter(p => p.role === 'rebel' || p.role === 'renegade');
    if (!threats.length) {
      this.finishGame('A', reason || '反贼与内奸尽数出局');
      return true;
    }
    return false;
  }

  // ------------------------------ game start / turn loop ------------------------------
  async start() {
    if (!this.players.length) throw new Error('No players');
    this.startedAt = Date.now();
    this.phase = 'prepare';
    this.addLog('info', '时空裂隙开启，对局开始！');
    if (this.mode === 'lord') this.assignLordRoles();
    const startTeam = this.playerBySeat(this.startingSeat).team;
    for (const p of this.players) {
      this._buildDeck(p);
      if (this.isTutorial && p.civ === 'eg') p.resource = 1;
      if (!this.isTutorial) this.drawCards(p, this.mode === 'lord' ? 4 : (p.team !== startTeam ? 5 : 4), '起始手牌');
    }
    if (!this.isTutorial) this._shapeOpeningHands();
    if (this.isOnline) {
      const balance = this._balanceOnlineOpeningHands();
      this.addLog('info', `联机平衡发牌：起始手牌按单回合估算伤害 ${balance.budget} 点校准。`);
    }
    if (this.isTutorial) this.addLog('info', '新手教程：使用你的第一项武将技能，击败对手吧！');
    if (!this.isTutorial) {
      const first = this.playerBySeat(this.startingSeat);
      if (this.mode === 'lord') {
        this.addLog('info', `本局由主公先手：${first ? first.name : '—'}（所有角色起始手牌 4 张）`, { actorId: first ? first.id : null });
      } else {
        this.addLog('info', `本局先手：${first ? first.name : '—'}（先手首回合不摸牌；后手队伍起始手牌 +1）`, { actorId: first ? first.id : null });
      }
    }
    if (!this.isTutorial && (this.players.some(p => p.civ === 'tide') || this.global.tide === 'high')) {
      this.addLog('tide', `本轮开始，潮汐为${this.tideLabel()}`, { tide: this.global.tide });
    }
    let seat = this.startingSeat;
    let guard = 0;
    while (!this.ended && guard++ < 20000) {
      let p = this.playerBySeat(seat);
      if (!p || !p.alive) {
        const next = this.nextAlivePlayer(seat);
        if (!next) break;
        seat = next.seat; continue;
      }
      this.turnSeat = p.seat;
      await this.playTurn(p);
      if (this.ended) break;
      const alive = this.alivePlayers();
      if (this.mode === 'lord') {
        if (this.checkLordVictory('对局结算')) break;
      } else if (alive.length <= 1) {
        if (alive.length === 1) this.finishGame(alive[0].team, '仅剩一方存活');
        else this.finishGame(null, '无人存活');
        break;
      }
      this.turnsInRound++;
      if (this.turnsInRound >= alive.length) {
        this.round++;
        this.turnsInRound = 0;
        await this.expireRoundDelayedMarkers();
        this.beginNewRound();
      }
      const next = this.nextAlivePlayer(seat);
      if (!next || next.seat === seat) break;
      seat = next.seat;
    }
    if (!this.ended) {
      if (this.mode === 'lord') {
        this.checkLordVictory('对局结算');
      } else {
        const alive = this.alivePlayers();
        if (alive.length && alive.every(p => p.team === alive[0].team)) this.finishGame(alive[0].team, '对局结算');
        else if (!alive.length) this.finishGame(null, '无人存活');
      }
    }
  }

  async expireRoundDelayedMarkers() {
    if (!this.global.delayed.length) return;
    const keep = [];
    for (const d of this.global.delayed) {
      if (d.triggerRound < this.round) {
        const owner = this.getPlayer(d.ownerId);
        if (d.card && !d.ephemeral) this.discardCard(owner || this.players[0], { ...d.card, resolved: true });
      } else keep.push(d);
    }
    this.global.delayed = keep;
  }

  beginNewRound() {
    for (const p of this.players) {
      if (p.civ === 'cn' && p.armor > 0 && p.armorExpireRound && this.round >= p.armorExpireRound) {
        const lost = p.armor;
        p.armor = 0;
        p.armorExpireRound = 0;
        this.addLog('debuff', `${p.name} 的古华夏护甲经过两轮后归零（-${lost}）`, { actorId: p.id, amount: lost, expired: true, armor: true });
      } else if (p.civ === 'cn' && p.armor <= 0) {
        p.armorExpireRound = 0;
      }
    }
    const prev = this.global.tide;
    this.global.tide = 'low';
    if (prev === 'high') this.addLog('tide', '洋流回落：本轮开始时潮汐自然退潮（深海）', { tide: 'low', from: 'high' });
    else if (this.players.some(p => p.civ === 'tide')) this.addLog('tide', '洋流：本轮开始，潮汐为退潮（深海）', { tide: 'low' });
    if (this.global.timeMarkBonusUntilRound && this.round > this.global.timeMarkBonusUntilRound) {
      this.global.timeMarkBonusUntilRound = 0;
      this.addLog('time', '【时潮涌】的额外刻痕效果结束', { time: this.timeIsSeal() ? 'seal' : 'flow' });
    }
    if (this.global.timeDamageMinusUntilRound && this.round > this.global.timeDamageMinusUntilRound) {
      this.global.timeDamageMinusUntilRound = 0;
      this.addLog('time', '【万古凝】的全体减伤效果结束', { time: this.timeIsSeal() ? 'seal' : 'flow' });
    }
  }

  async triggerTurnStartDelayed(p) {
    if (this.ended || !p || !p.alive) return;
    const remaining = [];
    for (const d of this.global.delayed) {
      if (d.triggerOn === 'ownerTurnStart' && d.ownerId === p.id && d.triggerRound <= this.round) {
        if (d.id === 'chaoxun') {
          this.setTide('high', '潮汛', p.id);
          this.addLog('tide', `${p.name} 的【潮汛】触发：全场进入涨潮（浪涌）`, { actorId: p.id, cardId: 'chaoxun' });
        }
        if (d.card) this.discardCard(this.getPlayer(d.ownerId) || p, { ...d.card, resolved: true });
        continue;
      }
      remaining.push(d);
    }
    this.global.delayed = remaining;
  }

  async triggerTurnEndDelayed(p) {
    if (this.ended || !p) return;
    for (const d of this.global.delayed) {
      if (this.ended) break;
      if (d.triggerOn !== 'enemyTurnEnd' || d.triggerRound > this.round) continue;
      const owner = this.getPlayer(d.ownerId);
      if (!owner) continue;
      if (!this.enemiesOf(owner).some(x => x.id === p.id)) continue;
      if (d.id === 'luoxi' && p.alive) {
        const luoxiN = p.hand.length >= 4 ? 2 : 1;
        this.addLog('tide', `${owner.name} 的【落汐】触发：${p.name} 的回合结束，需弃 ${luoxiN} 张手牌${p.hand.length >= 4 ? '（手牌 ≥ 4）' : ''}`, { actorId: owner.id, targetId: p.id, cardId: 'luoxi' });
        await this.promptDiscardFor(p, Math.min(luoxiN, p.hand.length), '落汐', `【落汐】触发：弃 ${luoxiN} 张手牌。`);
      }
    }
  }

  nextAlivePlayer(fromSeat) {
    const n = this.players.length;
    for (let step = 1; step <= n; step++) {
      const seat = ((fromSeat + this.direction * step) % n + n) % n;
      const p = this.playerBySeat(seat);
      if (p && p.alive) return p;
    }
    return null;
  }

  async playTurn(p) {
    this.phase = 'prepare';
    this.turnDeadline = null;
    const startedAfk = !!p.afk;
    this.addLog('turn', `— 第 ${this.round} 轮 · ${p.name} 的回合 —`, { actorId: p.id, round: this.round });
    this.removeExpiredBuffs(p.seat);
    p.attackUsed = 0;
    for (const q of this.players) q.cardsUsedThisTurn = 0;
    p.skillUsed = {};
    p.flags = {};
    if (p.buffs.some(b => b.stat === 'emberSearing' && Number(b.value) > 0)) {
      await this.triggerEmberSearing(p);
      if (this.ended || !p.alive) return;
    }
    if (p.pendingAttackBanSourceId) {
      p.flags.attackBanSourceId = p.pendingAttackBanSourceId;
      p.pendingAttackBanSourceId = null;
      this.addLog('debuff', `${p.name} 受到【围魏救赵】影响：本回合不能对 ${this.getPlayer(p.flags.attackBanSourceId)?.name || '该角色'} 使用攻击牌`, { actorId: p.id, cardId: 'weiweijiuzhao' });
    }
    // 汐渊：雾在施放者的下个回合开始时散去
    if (this.global.fog && this.global.fog.ownerId === p.id) {
      this.global.fog = null;
      this.addLog('tide', `${p.name} 的【海雾笼罩】散去`, { actorId: p.id });
    }
    if (this.global.fog && !this.fogIsActive()) this.global.fog = null;
    if (p.civ === 'tide') await this.gainResource(p, 1, '洋流');
    if (this.ended || !p.alive) return;
    await this.triggerLiushuixian(p);
    if (this.ended || !p.alive) return;
    await this.triggerAbyssEcho(p);
    if (this.ended || !p.alive) return;
    await this.triggerTurnStartDelayed(p);
    if (this.ended || !p.alive) return;
    await this.triggerYuexiluo(p);
    if (this.ended || !p.alive) return;
    await this.triggerYuchao(p);
    if (this.ended || !p.alive) return;
    await this.triggerJingshijing(p);
    if (this.ended || !p.alive) return;
    // 准备阶段
    if (p.equips.treasure && p.equips.treasure.id === 'sinan') await this.triggerSinan(p);
    if (this.ended || !p.alive) return;
    if (this.hasSkill(p, 'guanxing')) await this.triggerGuanxingPick(p);
    if (this.ended || !p.alive) return;
    await this.triggerSpinnerSummons(p);
    if (this.ended || !p.alive) return;
    // 判定阶段
    this.phase = 'judge';
    await this.resolveDelayed(p);
    if (this.ended || !p.alive) return;
    if (p.equips.treasure && p.equips.treasure.id === 'guolu') {
      const color = await this.judgeColor(p, '锅炉');
      if (this.ended || !p.alive) return;
      if (color === 'red') await this.gainResource(p, 1, '锅炉');
      else this.addLog('info', `${p.name} 的【锅炉】判定为黑色，没有获得蒸汽`, { actorId: p.id, cardId: 'guolu' });
      if (this.ended || !p.alive) return;
    }
    // 摸牌阶段
    this.phase = 'draw';
    let drawN = 2;
    // 排位平衡：先手第一回合少摸牌；古埃及通过额外摸牌弥补卡牌强度差
    if (!this.isTutorial && this.mode !== 'lord' && this.round === 1 && p.seat === this.startingSeat) drawN = 0;
    if (!this.isTutorial) {
      if (p.civ === 'eg') drawN += 1;
      if (this.mode === '2v2' && p.civ === 'eg') drawN += 3;
      if (p.civ === 'ind') drawN += 1;
      if (this.mode === '2v2' && p.civ === 'ind') drawN += 1;
    }
    if (this.hasSkill(p, 'luling') && p.minions.length > 0) {
      drawN += 1;
      this.addLog('skill', `${p.name} 的【录灵】生效：额外摸 1 张牌`, { actorId: p.id, skillId: 'luling' });
    }
    const drawPenalty = Math.max(0, Number(p.flags.drawPenalty) || 0);
    if (drawPenalty > 0) {
      drawN = Math.max(0, drawN - drawPenalty);
      this.addLog('debuff', `${p.name} 受到【石棺沉眠】影响：本回合摸牌阶段少摸 ${drawPenalty} 张牌`, { actorId: p.id, cardId: 'shiguanchenmian' });
    }
    let yinlangUsed = false;
    if (p.yinlangBy) {
      const source = this.getPlayer(p.yinlangBy);
      p.yinlangBy = null;
      if (source && source.alive && !this.ended) {
        yinlangUsed = await this.resolveYinlangDraw(source, p);
        if (this.ended || !p.alive) return;
      }
    }
    if (!yinlangUsed) this.drawCards(p, drawN, '摸牌阶段');
    // 出牌阶段（弃牌阶段点“返回”会回到这里继续出牌）
    let skipPlayPhase = !!p.flags.skipPlayPhase;
    if (skipPlayPhase) {
      this.addLog('info', `${p.name} 受【大雾封锁】影响，跳过出牌阶段`, { actorId: p.id });
    }
    for (;;) {
      if (this.ended || !p.alive) return;
      if (!skipPlayPhase) {
        this.phase = 'play';
        if (p.playLimitNext != null) {
          const nextLimit = Math.max(0, Number(p.playLimitNext) || 0);
          const existingLimit = p.flags.playLimitRemaining == null ? null : Math.max(0, Number(p.flags.playLimitRemaining) || 0);
          if (existingLimit == null || nextLimit < existingLimit) {
            p.flags.playLimitRemaining = nextLimit;
            p.flags.playLimitSourceCard = p.playLimitSourceCard || 'jingzhilaolong';
          }
          p.playLimitNext = null;
          p.playLimitSourceCard = null;
          this.addLog('debuff', `${p.name} 受【静滞牢笼】影响：本出牌阶段最多使用 ${nextLimit} 张牌`, { actorId: p.id, cardId: 'jingzhilaolong' });
        }
        while (!this.ended && p.alive) {
          const pending = { kind: 'play', phase: 'play' };
          const action = await this.ask(p, pending, () => ({ legalActions: this.getPlayActions(p) }));
          if (this.ended || !p.alive) break;
          if (action.type === 'endPlay') break;
          await this.executePlayAction(p, action);
          if (!startedAfk && p.afk) break;
        }
        if (this.ended || !p.alive) return;
      }
      // 弃牌阶段
      this.phase = 'discard';
      const returned = await this.discardPhase(p, !skipPlayPhase);
      if (this.ended || !p.alive) return;
      if (returned) {
        skipPlayPhase = false;
        this.addLog('info', `${p.name} 从弃牌阶段返回到出牌阶段`, { actorId: p.id });
        continue;
      }
      break;
    }
    // 结束阶段
    this.phase = 'end';
    await this.triggerBallistaSummons(p);
    if (this.ended || !p.alive) return;
    if (p.equips.treasure && p.equips.treasure.id === 'yongshengshangguan' && p.resource >= 2 && p.minions.length < 2 && !this.summonBlocked(p)) {
      const ysChoice = await this.askChoice(p, 'yongsheng', '永生圣棺', '回合结束：是否消耗 2 点祭祀值，召唤 1 个侍仆？', [
        { value: 'summon', label: '消耗 2 点祭祀值，召唤 1 个侍仆' },
        { value: 'skip', label: '不发动' }
      ]);
      if (this.ended || !p.alive) return;
      if (ysChoice === 'summon') {
        this.loseResource(p, 2, '永生圣棺');
        this.summonMummies(p, 1, '永生圣棺');
        this.addLog('summon', `${p.name} 的【永生圣棺】消耗 2 点祭祀值，召唤了 1 个侍仆`, { actorId: p.id, cardId: 'yongshengshangguan' });
      }
    }
    if (this.ended || !p.alive) return;
    await this.triggerTideWraiths(p);
    if (this.ended || !p.alive) return;
    await this.triggerTurnEndDelayed(p);
    if (this.ended || !p.alive) return;
    if (p.equips.mount && p.equips.mount.id === 'fanyingzhou' && this.tideIsLow()) {
      this.drawCards(p, 1, '帆影舟');
    }
    if (p.equips.mount && (p.equips.mount.id === 'muyuan' || (p.equips.mount.id === 'yunmeichexiang' && p.equips.mount.mode === 'draw'))) {
      this.drawCards(p, 1, p.equips.mount.id === 'muyuan' ? '木鸢' : '运煤车厢');
    }
    if (p.equips.mount && p.equips.mount.id === 'shifa' && this.timeIsFlow()) {
      this.drawCards(p, 1, '时筏');
    }
    for (const x of this.players) {
      if (x.tempShield > 0) {
        const lost = x.tempShield;
        x.tempShield = 0;
        this.addLog('shield', `${x.name} 的 ${lost} 点临时护盾在本回合结束时消散`, { targetId: x.id, amount: lost, expired: true });
      }
    }
    delete p.flags.tideHighDistance;
    this.clearXuanzuStances(p);
    this.addLog('phase', `${p.name} 结束了回合`, { actorId: p.id });
    this.phase = 'ended';
    this.turnDeadline = null;
  }

  async resolveDelayed(p) {
    const queue = [...p.delayed].reverse();
    for (const d of queue) {
      if (this.ended || !p.alive) return;
      const idx = p.delayed.findIndex(x => x.uid === d.uid);
      if (idx < 0) continue;
      p.delayed.splice(idx, 1);
      const def = CARD_BY_ID[d.id];
      this.addLog('judge', `【${def.name}】在 ${p.name} 的判定区结算`, { actorId: p.id, cardId: d.id });
      if (d.id === 'jiedongfeng') {
        const owner = this.getPlayer(d.ownerId);
        if (owner && owner.alive) {
          for (const ally of this.alliesOf(owner)) {
            this.addBuff(ally, { stat: 'attackDamage', value: 1, expireSeat: owner.seat, label: '借东风', sourceSkill: 'jiedongfeng' });
          }
          this.addLog('buff', this.mode === 'lord'
            ? `东风已至：${owner.name} 的攻击牌伤害 +1（直到 ${owner.name} 的下回合开始）`
            : `东风已至：${owner.name} 一方的攻击牌伤害 +1（直到 ${owner.name} 的下回合开始）`, { actorId: owner.id, cardId: 'jiedongfeng' });
        }
      } else if (d.id === 'tianping') {
        let payOff = false;
        if (p.hand.length >= 2) {
          const tpChoice = await this.askChoice(p, 'tianping', '天平裁决', '是否弃置 2 张手牌，提前解除【天平裁决】？', [
            { value: 'skip', label: '不弃牌，本回合不能使用攻击牌' },
            { value: 'pay', label: '弃置 2 张手牌，提前解除' }
          ], { sourceId: d.ownerId });
          if (this.ended) return;
          if (tpChoice === 'pay') {
            const paid = await this.promptDiscardFor(p, 2, '天平裁决', '弃置 2 张手牌，提前解除【天平裁决】。');
            if (this.ended) return;
            if (paid.length === 2) {
              payOff = true;
              this.addLog('info', `${p.name} 弃置 2 张手牌，提前解除了【天平裁决】`, { actorId: p.id, cardId: 'tianping' });
            }
          }
        }
        if (!payOff) {
          p.flags.cannotAttackThisTurn = true;
          this.addLog('debuff', `${p.name} 受到【天平裁决】影响，本回合不能使用攻击牌`, { actorId: p.id, cardId: 'tianping' });
        }
      } else if (d.id === 'shiguanchenmian') {
        p.flags.drawPenalty = Math.max(Number(p.flags.drawPenalty) || 0, 2);
        this.addLog('debuff', `${p.name} 受到【石棺沉眠】影响：本回合摸牌阶段少摸 2 张牌`, { actorId: p.id, cardId: 'shiguanchenmian' });
      } else if (d.id === 'dawufengsuo') {
        const owner = this.getPlayer(d.ownerId);
        const color = await this.judgeColor(p, '大雾封锁');
        if (this.ended || !p.alive) return;
        if (color === 'red') {
          const stopped = await this.maybePreemptWithFangqimen(p, '大雾封锁', 'dawufengsuo');
          if (this.ended || !p.alive) return;
          if (!stopped) {
            const rolledLimit = this.rollDawuLimit();
            const priorLimit = p.flags.playLimitRemaining == null ? null : Math.max(0, Number(p.flags.playLimitRemaining) || 0);
            const limit = priorLimit == null ? rolledLimit : Math.min(priorLimit, rolledLimit);
            p.flags.playLimitRemaining = limit;
            p.flags.playLimitSourceCard = 'dawufengsuo';
            this.addLog('debuff', `【大雾封锁】判定为红色：${p.name} 本回合出牌阶段只能使用最多 ${limit} 张牌（翻牌随机数 ${rolledLimit}，范围 2～4）`, { actorId: p.id, cardId: 'dawufengsuo', amount: limit, rolledLimit });
          }
        } else {
          this.drawCards(p, 1, '大雾封锁');
          if (owner && owner.alive) this.drawCards(owner, 1, '大雾封锁');
          this.addLog('info', `【大雾封锁】判定为黑色：${p.name} 摸 1 张牌，${owner ? owner.name : '你'} 也摸 1 张牌`, { actorId: owner ? owner.id : p.id, targetId: p.id, cardId: 'dawufengsuo' });
        }
      } else if (d.id === 'chijuan') {
        const color = await this.judgeColor(p, '迟镌');
        if (this.ended || !p.alive) return;
        if (color === 'black') {
          for (const card of p.hand) this.addMarks(card, 1, p, '迟镌', { playBonus: false });
          this.addLog('judge', `【迟镌】判定为黑色：${p.name} 的所有手牌各获得 1 层刻痕`, { actorId: p.id, cardId: 'chijuan' });
        } else {
          this.addLog('judge', `【迟镌】判定为红色：${p.name} 本次没有获得刻痕`, { actorId: p.id, cardId: 'chijuan' });
        }
      }
      const owner = this.getPlayer(d.ownerId);
      if (!d.ephemeral) this.discardCard(owner || p, d.card ? { ...d.card, resolved: true } : { uid: d.uid, id: d.id, resolved: true });
    }
  }

  // ------------------------------ asking / pending ------------------------------
  _pendingPayload(payload) {
    const out = { ...payload };
    delete out.resolve;
    delete out.playerId;
    return out;
  }

  async ask(player, payload, extraFactory) {
    const extra = extraFactory ? extraFactory() : {};
    const full = { ...payload, ...extra };
    if (player.isAI) {
      // 只给 AI 自己回合里的连续出牌/弃牌动作留“思考节奏”。AI 的防御、濒死、
      // 指定目标等响应不等待，否则玩家刚打出一张攻击牌，还要等 1.9 秒才看到结算。
      const paceAITurnAction = this._shouldPaceAI(player, full);
      if (paceAITurnAction) {
        // 先把上一个动作的结果推给玩家，再让 AI 思考下一步，形成逐张出牌的节奏
        this.notify();
        await new Promise((resolve) => {
          const t = setTimeout(resolve, this.aiPaceMs);
          if (t.unref) t.unref();
        });
        if (this.ended) return this._fallbackDecision(full);
      }
      const decision = decideAI(this, player, this._pendingPayload(full));
      if (!decision) throw new Error(`AI returned no decision for ${full.kind}`);
      return decision;
    }
    return new Promise((resolve) => {
      const id = ++this.pendingSeq;
      const timeout = this.actionTimeoutMs > 0 ? this.actionTimeoutMs : 0;
      // 联机玩家在每个出牌阶段只有一个整回合倒计时；出牌动作不会把倒计时重置回满。
      if (timeout && full.kind === 'play' && this.turnSeat === player.seat && !player.afk && !this.turnDeadline) {
        this.turnDeadline = Date.now() + timeout;
      }
      let deadline = timeout ? Date.now() + timeout : null;
      if (timeout && this.turnDeadline && this.turnSeat === player.seat && !player.afk) deadline = this.turnDeadline;
      const pending = {
        ...full,
        id, playerId: player.id,
        deadline,
        resolve
      };
      this.pending = pending;
      if (timeout) {
        this.pendingTimer = setTimeout(() => this._autoResolve(id), Math.max(0, deadline - Date.now()));
        if (this.pendingTimer.unref) this.pendingTimer.unref();
      }
      this.notify();
    });
  }

  _shouldPaceAI(player, payload) {
    return !!(player && player.isAI && this.aiPaceMs > 0 && this.turnSeat === player.seat
      && payload && (payload.kind === 'play' || payload.kind === 'discard'));
  }

  _clearPendingTimer() {
    if (this.pendingTimer) { clearTimeout(this.pendingTimer); this.pendingTimer = null; }
  }

  _autoResolve(id) {
    const pending = this.pending;
    if (!pending || pending.id !== id || this.ended) return;
    const player = this.getPlayer(pending.playerId);
    if (!player) return;
    this.pendingTimer = null;
    const turnTimeout = !!(this.turnDeadline && pending.deadline === this.turnDeadline && this.turnSeat === player.seat);
    let decision;
    if (turnTimeout) {
      this.turnDeadline = null;
      decision = pending.kind === 'play' ? { type: 'endPlay' } : this._fallbackDecision(pending);
      if (this.isOnline && !player.isAI) {
        const noCards = (Number(player.cardsUsedThisTurn) || 0) === 0;
        if (noCards) {
          if (this.afkVote) {
            this.addLog('info', `${player.name} 超出挂机时间且本回合未出牌；已有挂机投票进行中`, { actorId: player.id });
          } else {
            const openedVote = this.startAfkVote(player, { silent: true });
            if (openedVote) this.addLog('info', `${player.name} 超出挂机时间且本回合未出牌，本回合自动结束并发起挂机投票（不启用 AI 托管）`, { actorId: player.id, afkVote: true });
            else this.addLog('info', `${player.name} 超出挂机时间且本回合未出牌，本回合自动结束；没有其他真人玩家可投票（不启用 AI 托管）`, { actorId: player.id });
          }
        } else {
          this.addLog('info', `${player.name} 本回合操作超时，自动结束本回合（本回合已出过牌，不发起投票；不启用 AI 托管）`, { actorId: player.id });
        }
      } else {
        this.addLog('info', `${player.name} 操作超时，本回合自动结束`, { actorId: player.id });
      }
    } else {
      decision = this._fallbackDecision(pending);
      if (this.isOnline && !player.isAI) this.addLog('info', `${player.name} 响应超时，系统按保底选项处理（不启用 AI 托管）`, { actorId: player.id });
    }
    this.pending = null;
    this.notify();
    pending.resolve(decision);
  }

  // ------------------------------ 真人对局：挂机投票 ------------------------------
  startAfkVote(target, opts = {}) {
    if (!this.isOnline || this.ended || !target || target.isAI || !target.alive) return null;
    if (this.afkVote) return this.afkVote;
    const eligible = this.players.filter(p => p.alive && !p.isAI && p.id !== target.id);
    if (!eligible.length) return null;
    const now = Date.now();
    this.afkVote = {
      id: 'afk' + (++this.afkVoteSeq), targetId: target.id, targetName: target.name,
      openedAt: now, expiresAt: now + Math.max(1000, Number(this.afkVoteWindowMs) || 30000),
      eligibleIds: eligible.map(p => p.id), votes: {},
      requiredVotes: Math.floor(eligible.length / 2) + 1
    };
    this.addLog('info', `发起挂机投票：请其余 ${eligible.length} 位真人玩家投票请出 ${target.name}（赞成票超过半数，即至少 ${this.afkVote.requiredVotes} 票）`, { actorId: target.id, afkVote: true, requiredVotes: this.afkVote.requiredVotes });
    this._scheduleAfkVoteTimer();
    if (!opts.silent) this.notify();
    return this.afkVote;
  }
  _scheduleAfkVoteTimer() {
    if (this.afkVoteTimer) { clearTimeout(this.afkVoteTimer); this.afkVoteTimer = null; }
    const vote = this.afkVote; if (!vote) return;
    const wait = Math.max(0, Number(vote.expiresAt) - Date.now());
    this.afkVoteTimer = setTimeout(() => this._expireAfkVote(vote.id), wait);
    if (this.afkVoteTimer.unref) this.afkVoteTimer.unref();
  }
  _expireAfkVote(id) {
    const vote = this.afkVote; if (!vote || vote.id !== id) return;
    this._finishAfkVote(false, 'expired');
  }
  castAfkVote(voterId, approve) {
    const vote = this.afkVote;
    if (!vote || this.ended) throw new GameError('当前没有挂机投票');
    if (!vote.eligibleIds.includes(voterId)) throw new GameError('你不能参与这次投票');
    const voter = this.getPlayer(voterId);
    if (!voter || !voter.alive) throw new GameError('你不能参与这次投票');
    const yes = approve === true || approve === 'yes';
    vote.votes[voterId] = yes;
    const yesCount = Object.values(vote.votes).filter(v => v === true).length;
    const noCount = Object.values(vote.votes).filter(v => v === false).length;
    this.addLog('info', `${voter.name} 在挂机投票中投了${yes ? '赞成' : '反对'}票（当前赞成 ${yesCount}/${vote.requiredVotes}）`, { actorId: voterId, targetId: vote.targetId, afkVote: true });
    if (yesCount >= vote.requiredVotes) {
      this._finishAfkVote(true, 'passed');
      return { passed: true, pending: false };
    }
    const remaining = vote.eligibleIds.length - Object.keys(vote.votes).length;
    if (yesCount + remaining < vote.requiredVotes) {
      this._finishAfkVote(false, 'rejected');
      return { passed: false, pending: false };
    }
    this.notify();
    return { passed: false, pending: true, yesCount, noCount, requiredVotes: vote.requiredVotes };
  }
  _finishAfkVote(passed, reason) {
    const vote = this.afkVote; if (!vote) return;
    this.afkVote = null;
    if (this.afkVoteTimer) { clearTimeout(this.afkVoteTimer); this.afkVoteTimer = null; }
    const target = this.getPlayer(vote.targetId);
    if (!passed) {
      this.addLog('info', `对 ${vote.targetName} 的挂机投票未通过${reason === 'expired' ? '（已到期）' : '（赞成票不可能过半）'}，玩家留在对局`, { actorId: vote.targetId, afkVote: true });
      this.notify();
      return;
    }
    if (!target || !target.alive) { this.notify(); return; }
    target.votedOut = true;
    const yesCount = Object.values(vote.votes).filter(v => v === true).length;
    this.addLog('info', `挂机投票通过：${target.name} 被请出对局（${yesCount}/${vote.eligibleIds.length} 赞成，超过半数）`, { actorId: target.id, targetId: target.id, afkVote: true });
    const waiting = this.pending && this.pending.playerId === target.id ? this.pending : null;
    if (waiting) {
      this._clearPendingTimer(); this.pending = null; this.turnDeadline = null;
    }
    Promise.resolve(this.eliminatePlayer(target, null, '挂机投票通过')).catch(() => {});
    try { if (this.onAfkVotedOut) this.onAfkVotedOut(target, vote); } catch (e) { console.error('[afkVotedOut]', e); }
    if (waiting) waiting.resolve(this._fallbackDecision(waiting));
    this.notify();
  }

  _fallbackDecision(pending) {
    switch (pending.kind) {
      case 'play': return { type: 'endPlay' };
      case 'discard': return { type: 'discard', cardUids: (pending.options || []).slice(0, pending.need) };
      case 'defend': return { type: 'pass' };
      case 'dying': return { type: 'pass' };
      case 'reorder': return { type: 'reorder', order: pending.cards.map(c => c.uid) };
      case 'choose': return { type: 'choose', choice: pending.options[0].value };
      case 'forcedAttack': return { type: 'pass' };
      case 'judgment': return { type: 'judgment', slot: 0 };
      default: return { type: 'pass' };
    }
  }

  validateClientAction(pending, action) {
    if (!action || typeof action !== 'object') throw new GameError('无效的操作');
    const p = this.getPlayer(pending.playerId);
    switch (pending.kind) {
      case 'play': {
        if (action.type === 'endPlay') return { type: 'endPlay' };
        const legal = this.getPlayActions(p);
        let found;
        if (action.type === 'playCard') {
          found = legal.find(a => a.type === 'playCard' && a.cardUid === action.cardUid);
          if (!found) throw new GameError('这张牌现在不能使用');
        } else if (action.type === 'useSkill') {
          const mode = action.mode || 'default';
          found = legal.find(a => a.type === 'useSkill' && a.skillId === action.skillId && (a.mode || 'default') === mode);
          if (!found) throw new GameError('这个技能现在不能发动');
        } else throw new GameError('无效的出牌操作');
        let targetId = null;
        if (found.targets) {
          if (!found.targets.valid.includes(action.targetId)) throw new GameError('请选择合法的目标');
          targetId = action.targetId;
        }
        let costCardUid = null;
        if (found.costCards) {
          if (!found.costCards.valid.includes(action.costCardUid)) throw new GameError('请选择合法的卡牌');
          costCardUid = action.costCardUid;
        }
        const decision = { type: found.type, targetId, costCardUid };
        if (found.type === 'playCard') decision.cardUid = found.cardUid;
        if (found.type === 'useSkill') { decision.skillId = found.skillId; decision.mode = found.mode || 'default'; }
        return decision;
      }
      case 'discard': {
        if (action.type === 'discardBack' && pending.allowBack) return { type: 'discardBack' };
        if (action.type !== 'discard' || !Array.isArray(action.cardUids)) throw new GameError('请选择要弃掉的牌');
        const uids = [...new Set(action.cardUids)];
        if (uids.length !== pending.need) throw new GameError(`需要弃掉 ${pending.need} 张牌`);
        for (const uid of uids) if (!p.hand.some(c => c.uid === uid)) throw new GameError('弃牌不在手牌中');
        return { type: 'discard', cardUids: uids };
      }
      case 'defend': {
        if (action.type === 'pass') return { type: 'pass' };
        if (action.type !== 'defend' || !pending.options.some(o => o.cardUid === action.cardUid)) throw new GameError('不能使用这张防御牌');
        return { type: 'defend', cardUid: action.cardUid };
      }
      case 'dying': {
        if (action.type === 'pass') return { type: 'pass' };
        if (action.type !== 'heal') throw new GameError('不能使用这张牌自救');
        if (action.skillId === 'chenzhu') {
          if (!pending.options.some(o => o.skillId === 'chenzhu')) throw new GameError('现在不能发动【沉驻】自救');
          return { type: 'heal', skillId: 'chenzhu' };
        }
        if (!pending.options.some(o => o.cardUid === action.cardUid)) throw new GameError('不能使用这张牌自救');
        return { type: 'heal', cardUid: action.cardUid };
      }
      case 'reorder': {
        const uids = pending.cards.map(c => c.uid);
        if (action.type !== 'reorder' || !Array.isArray(action.order)) throw new GameError('请重新排序');
        if (action.order.length !== uids.length || new Set(action.order).size !== uids.length) throw new GameError('排序无效');
        if (!action.order.every(u => uids.includes(u))) throw new GameError('排序无效');
        return { type: 'reorder', order: action.order };
      }
      case 'choose': {
        if (action.type !== 'choose' || !pending.options.some(o => o.value === action.choice)) throw new GameError('请选择一个选项');
        return { type: 'choose', choice: action.choice };
      }
      case 'forcedAttack': {
        if (action.type === 'pass') return { type: 'pass' };
        if (action.type !== 'forcedAttack' || !pending.options.some(o => o.id === action.option)) throw new GameError('请选择一项或放弃');
        return { type: 'forcedAttack', option: action.option };
      }
      case 'judgment': {
        const slot = Number(action.slot);
        if (action.type !== 'judgment' || !Number.isInteger(slot) || !(pending.cards || []).some(c => c.slot === slot)) throw new GameError('请选择一张判定牌');
        return { type: 'judgment', slot };
      }
      default:
        throw new GameError('当前无法操作');
    }
  }

  act(playerId, action) {
    if (this.ended) throw new GameError('对局已经结束');
    const pending = this.pending;
    if (!pending) throw new GameError('现在没有等待你的操作');
    if (pending.playerId !== playerId) throw new GameError('现在不是你的操作时机');
    const decision = this.validateClientAction(pending, action);
    this._clearPendingTimer();
    this.pending = null;
    pending.resolve(decision);
    return decision;
  }

  serializePending(pending) {
    const { resolve, ...rest } = pending;
    return rest;
  }

  getView(viewerId) {
    const viewer = this.getPlayer(viewerId);
    const viewerTeam = viewer ? viewer.team : null;
    const roleConfig = this.mode === 'lord' ? (this.roleConfig || null) : null;
    const aliveTeams = new Set(this.alivePlayers().map(p => p.team));
    const players = this.players.map(p => {
      const roleVisible = this.isRoleVisibleTo(p, viewerId);
      const xuanzuStance = this.xuanzuStanceOf(p);
      return {
        id: p.id, userId: p.userId, name: p.name, seat: p.seat,
        team: this.mode === 'lord' ? (roleVisible ? p.team : null) : p.team,
        role: this.mode === 'lord' && roleVisible ? p.role : null,
        isAI: p.isAI, difficulty: p.difficulty || null,
        civ: p.civ, heroId: p.heroId, alive: p.alive, deckId: p.deckId || null, deckName: p.deckName || null,
        hp: p.hp, maxHp: p.maxHp, armor: p.armor, armorExpiresIn: p.civ === 'cn' && p.armor > 0 && p.armorExpireRound ? Math.max(0, p.armorExpireRound - this.round) : null,
        shield: p.shield || 0, tempShield: p.tempShield || 0,
        markTotal: this.markTotalOf(p), resource: p.resource, resourceCap: Number.isFinite(this.resourceCapOf(p)) ? this.resourceCapOf(p) : null,
        resourceLocked: this.isResourceLocked(p),
        handCount: p.hand.length, deckCount: p.drawPile.length, discardCount: p.discard.length,
        hand: p.id === viewerId ? p.hand : null,
        equips: { ...p.equips },
        delayed: p.delayed.map(d => ({ uid: d.uid, id: d.id, ownerId: d.ownerId, marks: d.card ? this.cardMarks(d.card) : 0 })),
        minions: p.minions.length,
        summons: p.summons.map(s => ({ id: s.id, uid: s.uid, type: s.type, name: s.name, hp: s.hp, maxHp: s.maxHp, ownerId: s.ownerId, ...(s.type === 'xuanzu' ? { signets: Number(s.signets) || 0, stance: xuanzuStance } : {}) })),
        buffs: p.buffs.map(b => ({ stat: b.stat, value: b.value, label: b.label, harmful: b.harmful })),
        tideMarks: p.tideMarks || 0,
        yinlangBy: p.yinlangBy || null,
        skillUsed: { ...p.skillUsed },
        attackUsed: p.attackUsed,
        cardsUsedThisTurn: p.cardsUsedThisTurn || 0,
        maxAttacks: this.maxAttacks(p),
        cannotAttack: !!p.flags.cannotAttackThisTurn,
        playLimitRemaining: p.flags.playLimitRemaining != null ? Math.max(0, Number(p.flags.playLimitRemaining) || 0) : null,
        playLimitNext: p.playLimitNext != null ? Math.max(0, Number(p.playLimitNext) || 0) : null,
        burnCount: Array.isArray(p.burnPile) ? p.burnPile.length : 0,
        burnedTotal: Number(p.emberBurnedTotal) || 0,
        burnedThisTurn: this.emberBurnedThisTurn(p),
        burnedThisRound: this.emberBurnedThisRound(p),
        emberFlameLevel: Number(p.emberFlameLevel) || 0,
        emberElegy: !!p.emberElegy,
        fireVulnerable: p.flags.emberFireVulnTurnKey === this.emberTurnKey() ? Math.max(0, Number(p.flags.emberFireVuln) || 0) : 0,
        emberNextAttackBonus: p.flags.emberAttackBonusTurnKey === this.emberTurnKey() ? Math.max(0, Number(p.flags.emberAttackBonus) || 0) : 0,
        connected: p.connected,
        afk: !!p.afk,
        isYou: p.id === viewerId,
        stats: { ...p.stats }
      };
    });
    let pendingView = null;
    if (this.pending) {
      const owner = this.getPlayer(this.pending.playerId);
      const isOwner = this.pending.playerId === viewerId;
      pendingView = isOwner
        ? this.serializePending(this.pending)
        : { id: this.pending.id, playerId: this.pending.playerId, playerName: owner ? owner.name : '玩家', kind: this.pending.kind, waiting: true, deadline: this.pending.deadline };
    }
    // 全场弃牌堆（公共信息）：最新弃掉的牌排在最前面，供弃牌堆弹窗查看
    const discardPile = [];
    for (const p of this.players) {
      for (const c of p.discard) discardPile.push({ id: c.id, ownerId: p.id, marks: this.cardMarks(c), _seq: c.discardSeq || 0 });
    }
    discardPile.sort((a, b) => b._seq - a._seq);
    for (const item of discardPile) delete item._seq;
    const av = this.afkVote;
    const afkVoteView = av ? {
      id: av.id, targetId: av.targetId, targetName: av.targetName,
      openedAt: av.openedAt, expiresAt: av.expiresAt, eligibleIds: av.eligibleIds.slice(),
      votes: { ...av.votes },
      yesCount: Object.values(av.votes).filter(v => v === true).length,
      noCount: Object.values(av.votes).filter(v => v === false).length,
      requiredVotes: av.requiredVotes, canVote: av.eligibleIds.includes(viewerId),
      myVote: Object.prototype.hasOwnProperty.call(av.votes, viewerId) ? !!av.votes[viewerId] : null,
      viewerIsTarget: av.targetId === viewerId
    } : null;
    return {
      id: this.id,
      version: this.version,
      mode: this.mode,
      isTutorial: this.isTutorial,
      tutorialCiv: this.tutorialCiv,
      difficulty: this.difficulty,
      round: this.round,
      direction: this.direction,
      phase: this.phase,
      turnSeat: this.turnSeat,
      turnPlayerId: this.currentTurnPlayer() ? this.currentTurnPlayer().id : null,
      startingSeat: this.startingSeat,
      ended: this.ended,
      winnerTeam: this.winnerTeam,
      roleConfig,
      viewerId,
      viewerTeam,
      won: this.ended ? (this.winnerTeam != null && this.winnerTeam === viewerTeam) : null,
      pending: pendingView,
      players,
      discardPile,
      log: this.log.slice(-160),
      chat: this.chat.filter(m => !m.toId || m.from === viewerId || m.toId === viewerId).slice(-40),
      global: {
        skillLockRemaining: this.lockRemaining(this.global.skillLockUntilRound),
        trickLockRemaining: this.lockRemaining(this.global.trickLockUntilRound),
        basicOnlyRemaining: this.lockRemaining(this.global.basicOnlyUntilRound),
        tide: this.global.tide,
        tideLabel: this.tideLabel(),
        tideSensitive: this.tideSensitive(),
        time: this.timeIsSeal() ? 'seal' : 'flow',
        timeLabel: this.timeLabel(),
        timeSensitive: this.timeSensitive(),
        timeMarkBonus: this.timeMarkBonusActive(),
        timeDamageMinus: this.timeDamageMinusActive(),
        fog: this.fogIsActive() ? { ownerId: this.global.fog.ownerId, label: '海雾笼罩' } : null,
        noAttackRange: this.attackNoRangeActive(),
        delayed: this.global.delayed.map(d => ({
          uid: d.uid, id: d.id, ownerId: d.ownerId, triggerRound: d.triggerRound, triggerOn: d.triggerOn
        }))
      },
      tutorial: this.tutorial,
      summonCap: SUMMON_CAP,
      actionTimeoutMs: this.actionTimeoutMs,
      turnDeadline: this.turnDeadline || null,
      afkVote: afkVoteView,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      aliveTeams: this.mode === 'lord' ? [] : [...aliveTeams]
    };
  }

  getResult() {
    const team = (side) => this.players.filter(p => p.team === side).map(p => ({
      id: p.id, userId: p.userId, name: p.name, isAI: p.isAI, heroId: p.heroId, civ: p.civ, team: p.team,
      role: p.role || null, alive: p.alive, hp: p.hp, maxHp: p.maxHp, deckId: p.deckId || null, deckName: p.deckName || null, stats: { ...p.stats }
    }));
    return {
      gameId: this.id,
      mode: this.mode,
      isTutorial: this.isTutorial,
      winnerTeam: this.winnerTeam,
      roleConfig: this.mode === 'lord' ? this.roleConfig : null,
      round: this.round,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      teamA: team('A'),
      teamB: team('B'),
      teamC: team('C'),
      tutorialCiv: this.tutorialCiv,
      humanWonTutorial: this.isTutorial ? this.players.some(p => !p.isAI && p.team === this.winnerTeam) : false
    };
  }

  // ------------------------------ resource / hp / armor / summons ------------------------------
  async gainResource(p, amount, reason) {
    if (!p.alive || amount <= 0 || this.ended) return 0;
    if (this._markBonusCard) amount = Number(amount) + 1;
    if (this.hasBuff(p, 'noGainResource')) {
      this.addLog('blocked', `${p.name} 受到【沙幕封陵】封锁，无法获得${this.resourceName(p)}`, { actorId: p.id });
      return 0;
    }
    const cap = this.resourceCapOf(p);
    const diaosuKey = `${this.round}:${this.turnSeat}`;
    const hasDiaosuBonus = p.civ === 'ind' && this.hasSkill(p, 'diaosu') && p.flags.diaosuGainKey !== diaosuKey;
    let total = amount + (hasDiaosuBonus ? 1 : 0);
    const emberGainPlus = p.civ === 'ember' && p.flags.emberGainPlusOneTurnKey === this.emberTurnKey()
      ? Math.max(0, Number(p.flags.emberGainPlusAmount) || 0)
      : 0;
    if (emberGainPlus > 0) total += emberGainPlus;
    const before = p.resource;
    p.resource = Math.min(cap, before + total);
    const gained = p.resource - before;
    if (gained <= 0) {
      this.addLog('info', `${p.name} 的${this.resourceName(p)}已达上限 ${cap}，未能继续获得`, { actorId: p.id });
      return 0;
    }
    p.stats.resourcesGained += gained;
    if (hasDiaosuBonus && gained > amount) p.flags.diaosuGainKey = diaosuKey;
    const notes = [];
    if (hasDiaosuBonus && gained > amount) notes.push('调速器额外 +1');
    if (emberGainPlus > 0 && gained > amount) notes.push(`炉心过载：获得余烬 +${emberGainPlus}`);
    this.addLog('resource', `${p.name} 获得 ${gained} 点${this.resourceName(p)}${reason ? `（${reason}）` : ''}${notes.length ? `（${notes.join('，')}）` : ''}${Number.isFinite(cap) && p.resource >= cap ? `（已达上限 ${cap}）` : ''}`, { actorId: p.id, amount: gained });
    if (this.hasSkill(p, 'hengcheng')) await this.triggerHengcheng(p);
    return gained;
  }
  loseResource(p, amount, reason) {
    if (!p || amount <= 0) return 0;
    const lost = Math.min(p.resource, amount);
    if (lost <= 0) return 0;
    p.resource -= lost;
    this.addLog('resource', `${p.name} 消耗了 ${lost} 点${this.resourceName(p)}${reason ? `（${reason}）` : ''}`, { actorId: p.id, amount: -lost });
    return lost;
  }

  async burnCards(owner, cards, reason = '焚烧', opts = {}) {
    if (this.ended || !owner || !Array.isArray(cards)) return [];
    const burned = [];
    for (const card of cards) {
      if (!card || !CARD_BY_ID[card.id] || this.ended) continue;
      let fromHand = false;
      const handIdx = owner.hand.findIndex(c => c.uid === card.uid);
      if (handIdx >= 0) {
        owner.hand.splice(handIdx, 1);
        fromHand = true;
      } else {
        for (const slot of ['weapon', 'armor', 'mount', 'treasure']) {
          if (owner.equips[slot] && owner.equips[slot].uid === card.uid) { owner.equips[slot] = null; break; }
        }
      }
      if (!Array.isArray(owner.burnPile)) owner.burnPile = [];
      owner.burnPile.push(card);
      owner.emberBurnedTotal = (Number(owner.emberBurnedTotal) || 0) + 1;
      const key = this.emberTurnKey();
      if (owner.flags.emberBurnTurnKey !== key) {
        owner.flags.emberBurnTurnKey = key;
        owner.flags.emberBurnedThisTurn = 0;
      }
      owner.flags.emberBurnedThisTurn = (Number(owner.flags.emberBurnedThisTurn) || 0) + 1;
      if (owner.flags.emberBurnedRoundNo !== this.round) {
        owner.flags.emberBurnedRoundNo = this.round;
        owner.flags.emberBurnedThisRound = 0;
      }
      owner.flags.emberBurnedThisRound = (Number(owner.flags.emberBurnedThisRound) || 0) + 1;
      burned.push(card);
      await this.triggerEmberAfterBurn(owner, card, { ...opts, fromHand, reason });
      if (this.ended) break;
    }
    return burned;
  }

  async chooseBurnCardsFromHand(p, count, title, opts = {}) {
    const chosen = [];
    for (let step = 0; step < count; step++) {
      const pool = p.hand.filter(c => !chosen.some(x => x.uid === c.uid) && (!opts.excludeUid || c.uid !== opts.excludeUid) && (!opts.filter || opts.filter(c)));
      if (!pool.length) break;
      if (p.isAI) {
        pool.sort((a, b) => {
          const da = CARD_BY_ID[a.id] || {}, db = CARD_BY_ID[b.id] || {};
          const rank = d => ({ resource: 0, event: 1, trick: 2, defense: 3, equip: 4, heal: 5, attack: 6 }[d.kind] || 0);
          return rank(da) - rank(db);
        });
        chosen.push(pool[0]);
        continue;
      }
      const picked = await this.chooseCardFrom(p, pool, 'emberBurnPick', title, `${title}：选择第 ${step + 1}/${count} 张要焚烧的手牌。`, { allowSkip: !!opts.allowSkip, skipLabel: '不选了', meta: { cardId: opts.cardId || null } });
      if (this.ended || !p.alive || !picked || picked.skip || picked.back) break;
      chosen.push(picked);
    }
    return chosen;
  }

  async chooseBurnCardsFromPool(p, pool, count, title, opts = {}) {
    const source = Array.isArray(pool) ? pool : [];
    const chosen = [];
    for (let step = 0; step < count; step++) {
      const avail = source.filter(c => c && !chosen.some(x => x.uid === c.uid));
      if (!avail.length) break;
      if (p.isAI) { chosen.push(avail[0]); continue; }
      const picked = await this.chooseCardFrom(p, avail, 'emberBurnPick', title, `${title}：选择第 ${step + 1}/${count} 张要焚烧的牌。`, { meta: { cardId: opts.cardId || null } });
      if (this.ended || !p.alive || !picked || picked.skip || picked.back) break;
      chosen.push(picked);
    }
    return chosen;
  }

  async retrieveFromBurnPile(p, reason = '灰烬检索') {
    if (this.ended || !p || !p.alive || !Array.isArray(p.burnPile) || !p.burnPile.length) return 0;
    let picked = p.burnPile[0];
    if (!p.isAI) {
      const choice = await this.askChoice(p, 'emberRetrieve', '烬墟', '从你的烬墟选择 1 张牌，放回手牌。',
        p.burnPile.map(c => ({ value: c.uid, label: `【${(CARD_BY_ID[c.id] || {}).name || '牌'}】` })),
        { cardId: 'huijinjiansuo' });
      if (this.ended || !p.alive) return 0;
      picked = p.burnPile.find(c => c.uid === choice) || null;
    }
    if (!picked) return 0;
    const idx = p.burnPile.findIndex(c => c.uid === picked.uid);
    if (idx < 0) return 0;
    p.burnPile.splice(idx, 1);
    picked.resolved = false;
    p.hand.push(picked);
    this.addLog('skill', `${p.name} 从烬墟取回了【${(CARD_BY_ID[picked.id] || {}).name || '牌'}】${reason ? `（${reason}）` : ''}`, { actorId: p.id, cardId: picked.id });
    return 1;
  }

  async triggerEmberAfterBurn(p, card, info = {}) {
    if (!p || !card) return;
    const def = CARD_BY_ID[card.id] || {};
    const key = this.emberTurnKey();
    this.addLog('burn', `${p.name} 焚烧了【${def.name || '牌'}】${info.reason ? `（${info.reason}）` : ''}`, { actorId: p.id, cardId: card.id, amount: 1, burnReason: info.reason || '焚烧' });
    if (this.ended) return;
    if (p.emberOathFirstPending) {
      p.emberOathFirstPending = false;
      await this.gainResource(p, 1, '火中之誓');
      this.addLog('event', `${p.name} 的【火中之誓】触发：本局首次焚烧额外获得 1 点余烬`, { actorId: p.id, cardId: 'huozhongzhishi2' });
      if (this.ended) return;
    }
    if (this.hasSkill(p, 'jingan')) {
      await this.gainResource(p, 1, '烬感');
      if (!this.ended && p.alive && p.flags.emberSenseFirstTurnKey !== key) {
        p.flags.emberSenseFirstTurnKey = key;
        this.drawCards(p, 1, '烬感');
      }
      if (this.ended) return;
    }
    if (this.hasSkill(p, 'yuwen') && p.hp <= 2 && p.flags.emberWarmTurnKey !== key) {
      p.flags.emberWarmTurnKey = key;
      this.gainShield(p, 1, '余温');
    }
    if (this.hasSkill(p, 'yinjin') && def.kind === 'trick' && !this.ended) {
      await this.triggerYinjin(p);
      if (this.ended) return;
    }
    const nextFlameLevel = Math.min(3, Math.floor((Number(p.emberBurnedTotal) || 0) / 4));
    if (nextFlameLevel > (Number(p.emberFlameLevel) || 0)) {
      p.emberFlameLevel = nextFlameLevel;
      this.addLog('skill', `${p.name} 本局累计焚烧 ${p.emberBurnedTotal} 张牌，获得 ${p.emberFlameLevel} 层【烬火】`, { actorId: p.id, emberFlameLevel: p.emberFlameLevel });
    }
    if (p.equips.treasure && p.equips.treasure.id === 'jinherongqi' && this.emberBurnedThisTurn(p) === 1 && !this.ended && p.alive) {
      await this.triggerEmberCore(p);
      if (this.ended || !p.alive) return;
    }
    if (p.equips.weapon && p.equips.weapon.id === 'fenxinzhiren') {
      if (p.flags.emberBladeTurnKey !== key) {
        p.flags.emberBladeTurnKey = key;
        p.flags.emberBladeTriggers = 0;
        p.flags.emberBladeBonus = 0;
      }
      if ((Number(p.flags.emberBladeTriggers) || 0) < 1) {
        p.flags.emberBladeTriggers = (Number(p.flags.emberBladeTriggers) || 0) + 1;
        p.flags.emberBladeBonus = (Number(p.flags.emberBladeBonus) || 0) + 1;
        this.addLog('equip', `${p.name} 的【焚薪之刃】蓄势：本回合下一张造成伤害的牌 +${p.flags.emberBladeBonus}`, { actorId: p.id, cardId: 'fenxinzhiren' });
      }
    }
    if (p.equips.mount && p.equips.mount.id === 'jinguzhanma') {
      if (p.flags.emberMountTurnKey !== key) {
        p.flags.emberMountTurnKey = key;
        p.flags.emberMountBonus = 0;
      }
      p.flags.emberMountBonus = (Number(p.flags.emberMountBonus) || 0) + 1;
      this.addLog('equip', `${p.name} 的【烬骨战马】奔袭：本回合攻击距离额外 +1`, { actorId: p.id, cardId: 'jinguzhanma' });
    }
    if (p.emberElegy && p.alive && !this.ended) {
      const active = p.emberBurnedTotal >= 10 || this.emberBurnedThisTurn(p) === 1;
      if (active) {
        for (const t of this.othersOf(p)) {
          if (this.ended) break;
          if (t.alive) await this.dealDamage(p, t, 1, { cardId: 'morifenge', sourceType: 'event', fire: true, noEmberBlade: true });
        }
      }
    }
    if (p.alive && !this.ended && info.fromHand && p.flags.emberSunlightTurnKey === key && (Number(p.flags.emberSunlightUsed) || 0) < 2) {
      await this.triggerEmberSunlight(p);
    }
  }

  async triggerYinjin(p) {
    if (this.ended || !p || !p.alive) return;
    const enemies = this.enemiesOf(p).filter(t => t.alive).sort((a, b) => a.hp - b.hp || b.handCount - a.handCount);
    const ordered = [...enemies, ...this.alivePlayers().filter(t => t.alive && !enemies.some(e => e.id === t.id))];
    if (!ordered.length) return;
    let chosen = ordered[0].id;
    if (!p.isAI) {
      chosen = await this.askChoice(p, 'emberYinjin', '引烬', '选择一名角色：其本回合受到的火焰伤害 +1。', ordered.map(t => ({ value: t.id, label: t.name })), { cardId: 'yinjin' });
      if (this.ended || !p.alive) return;
    }
    const target = this.getPlayer(chosen);
    if (!target || !target.alive) return;
    if (target.flags.emberFireVulnTurnKey !== this.emberTurnKey()) {
      target.flags.emberFireVulnTurnKey = this.emberTurnKey();
      target.flags.emberFireVuln = 0;
    }
    target.flags.emberFireVuln = (Number(target.flags.emberFireVuln) || 0) + 1;
    this.addLog('debuff', `${p.name} 的【引烬】令 ${target.name} 本回合受到的火焰伤害 +${target.flags.emberFireVuln}`, { actorId: p.id, targetId: target.id, skillId: 'yinjin', amount: target.flags.emberFireVuln });
  }

  async triggerEmberSunlight(p) {
    const key = this.emberTurnKey();
    if (this.ended || !p || !p.alive || p.flags.emberSunlightTurnKey !== key || (Number(p.flags.emberSunlightUsed) || 0) >= 2) return;
    const enemies = this.enemiesOf(p).filter(t => t.alive).sort((a, b) => a.hp - b.hp);
    const others = this.alivePlayers().filter(t => t.id !== p.id);
    let mode = '', targetId = '';
    if (p.isAI) {
      if (enemies.length) { mode = 'damage'; targetId = enemies[0].id; }
      else if (others.length) { mode = 'shield'; targetId = others.slice().sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0].id; }
    } else {
      mode = await this.askChoice(p, 'emberSunlight', '薪火普照', '选择本次焚烧手牌的触发效果（本回合最多2次）。', [
        { value: 'damage', label: '对1名其他角色造成1点火焰伤害' },
        { value: 'shield', label: '给1名其他角色添加1点护盾' },
        { value: 'skip', label: '不发动' }
      ], { cardId: 'xinhuopuzhao' });
      if (this.ended || !p.alive) return;
      if (mode === 'skip') return;
      if (!others.length) return;
      targetId = await this.askChoice(p, 'emberSunlightTarget', '薪火普照', mode === 'damage' ? '选择除自己外受到1点火焰伤害的角色。' : '选择除自己外获得1点护盾的角色。', others.map(t => ({ value: t.id, label: `${t.name}（${t.hp}/${t.maxHp}）` })), { cardId: 'xinhuopuzhao' });
      if (this.ended || !p.alive) return;
    }
    const target = this.getPlayer(targetId);
    if (!target || !target.alive) return;
    p.flags.emberSunlightUsed = (Number(p.flags.emberSunlightUsed) || 0) + 1;
    if (mode === 'damage') {
      this.addLog('event', `${p.name} 的【薪火普照】触发：对 ${target.name} 造成 1 点火焰伤害（${p.flags.emberSunlightUsed}/2）`, { actorId: p.id, targetId: target.id, cardId: 'xinhuopuzhao' });
      await this.dealDamage(p, target, 1, { cardId: 'xinhuopuzhao', sourceType: 'event', fire: true, noEmberBlade: true });
    } else {
      this.gainShield(target, 1, '薪火普照');
      this.addLog('event', `${p.name} 的【薪火普照】触发：令 ${target.name} 获得 1 点护盾（${p.flags.emberSunlightUsed}/2）`, { actorId: p.id, targetId: target.id, cardId: 'xinhuopuzhao' });
    }
  }

  async triggerEmberCore(p) {
    if (this.ended || !p || !p.alive) return;
    const key = this.emberTurnKey();
    if (this.emberBurnedThisTurn(p) !== 1) return;
    if (p.flags.emberCoreResolvedTurnKey === key) return;
    p.flags.emberCoreResolvedTurnKey = key;
    let target = null;
    if (p.isAI) {
      target = this.enemiesOf(p).filter(t => t.alive).sort((a, b) => a.hp - b.hp)[0] || null;
    } else {
      const alive = this.alivePlayers();
      const choice = await this.askChoice(p, 'emberCore', '烬核容器',
        '本回合首次焚烧牌：可选择一名角色，对其造成1点火焰伤害，然后你回复1点体力。',
        [...alive.map(t => ({ value: t.id, label: `对${t.name}造成1点火焰伤害` })), { value: 'skip', label: '不发动' }],
        { cardId: 'jinherongqi' });
      if (this.ended || !p.alive) return;
      target = choice && choice !== 'skip' ? this.getPlayer(choice) : null;
    }
    if (!target || !target.alive) return;
    this.addLog('equip', `${p.name} 触发【烬核容器】：对 ${target.name} 造成1点火焰伤害`, { actorId: p.id, targetId: target.id, cardId: 'jinherongqi' });
    await this.dealDamage(p, target, 1, { cardId: 'jinherongqi', sourceType: 'equip', fire: true, noEmberBlade: true });
    if (p.alive) {
      const bonus = p.emberBurnedTotal >= 6 ? 1 : 0;
      this.heal(p, 1 + bonus, '烬核容器');
      this.addLog('equip', `${p.name} 的【烬核容器】回复 ${1 + bonus} 点体力${bonus ? '（累计焚烧≥6，额外回复1点）' : ''}`, { actorId: p.id, cardId: 'jinherongqi', amount: 1 + bonus });
    }
  }

  async triggerEmberSearing(p) {
    const buff = p && p.buffs ? p.buffs.find(b => b.stat === 'emberSearing' && Number(b.value) > 0) : null;
    if (!buff || this.ended || !p.alive) return;
    let choice = 'take';
    const discardable = this.cardsOfPlayer(p, true);
    if (discardable.length > 0) {
      choice = await this.askChoice(p, 'emberSearing', '焚火缠身',
        `【焚火缠身】还在灼烧：弃 1 张牌可以解除，否则受到 1 点伤害（还剩 ${Number(buff.value)} 回合）。`,
        [{ value: 'pay', label: '弃 1 张牌，解除焚火缠身' }, { value: 'take', label: '受到 1 点伤害' }],
        { cardId: 'fenhuochanshen' });
      if (this.ended || !p.alive) return;
    }
    if (choice === 'pay') {
      const picked = await this.chooseCardFrom(p, discardable, 'emberSearingDiscard', '焚火缠身', '选择1张牌弃置，解除焚火缠身。', { meta: { cardId: 'fenhuochanshen' } });
      if (this.ended) return;
      if (picked && !picked.skip && !picked.back) {
        const paid = this.takeOwnCard(p, picked.uid);
        if (paid) {
          this.discardCard(p, paid);
          p.buffs = p.buffs.filter(b => b !== buff);
          this.addLog('info', `${p.name} 弃掉【${CARD_BY_ID[paid.id].name}】，解除了【焚火缠身】`, { actorId: p.id, cardId: 'fenhuochanshen' });
          return;
        }
      }
    }
    await this.loseHp(p, 1, '焚火缠身');
    if (!this.ended && p.alive) {
      buff.value = Math.max(0, (Number(buff.value) || 0) - 1);
      if (buff.value <= 0) p.buffs = p.buffs.filter(b => b !== buff);
    }
  }

  gainArmor(p, amount, reason) {
    if (!p.alive || amount <= 0) return;
    if (this._markBonusCard) amount = Number(amount) + 1;
    const before = p.armor;
    p.armor = Math.min(ARMOR_CAP, p.armor + amount);
    const got = p.armor - before;
    if (got > 0) {
      this.addLog('armor', `${p.name} 获得 ${got} 点护甲${reason ? `（${reason}）` : ''}${p.armor >= ARMOR_CAP ? '（已达上限 5）' : ''}`, { actorId: p.id, amount: got });
      this.chargeXuanzu(p, 'armor');
    }
    this.refreshArmorExpiry(p);
  }
  refreshArmorExpiry(p) {
    if (!p) return;
    p.armorExpireRound = p.civ === 'cn' && p.armor > 0 ? this.round + CN_ARMOR_ROUNDS : 0;
  }
  heal(p, amount, reason) {
    if (!p.alive || amount <= 0) return 0;
    if (this._markBonusCard) amount = Number(amount) + 1;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + amount);
    const actual = p.hp - before;
    if (actual > 0) {
      p.stats.healing += actual;
      this.addLog('heal', `${p.name} 回复了 ${actual} 点体力${reason ? `（${reason}）` : ''}`, { actorId: p.id, amount: actual });
    }
    return actual;
  }
  applyShennongdan(p) {
    if (!p || !p.alive) return;
    if (p.hp >= p.maxHp) {
      this.addLog('info', `${p.name} 体力值已满，【神农丹】改为摸 1 张牌`, { actorId: p.id, cardId: 'shennongdan' });
      this.drawCards(p, 1, '神农丹');
    } else this.heal(p, 1, '神农丹');
  }
  async loseHp(p, amount, reason) {
    if (!p.alive || amount <= 0 || this.ended) return;
    if (this._markBonusCard) amount = Number(amount) + 1;
    p.hp -= amount;
    p.stats.damageTaken += amount;
    this.addLog('losehp', `${p.name} 失去了 ${amount} 点体力${reason ? `（${reason}）` : ''}`, { actorId: p.id, amount });
    // 固礁看的是“实际掉血”，不仅是战斗伤害：献祭/技能等直接失去体力也要累计汐痕。
    if (this.hasSkill(p, 'gujiao')) this.addTideMarks(p, amount, '固礁');
    if (p.hp <= 0) await this.handleDying(p, null, reason);
  }
  summonMummies(p, count, reason) {
    let made = 0;
    for (let i = 0; i < count; i++) {
      if (this.summonBlocked(p)) {
        this.addLog('blocked', `${p.name} 受到召唤封锁，无法召唤木乃伊`, { actorId: p.id });
        break;
      }
      if (p.minions.length >= 2) break;
      p.minions.push({ id: 'm' + this.nextUid() });
      made++;
    }
    if (made > 0) {
      p.stats.mummiesSummoned += made;
      this.addLog('summon', `${p.name} 召唤了 ${made} 个木乃伊${reason ? `（${reason}）` : ''}`, { actorId: p.id, amount: made });
      if (this.tutorial && this.tutorial.steps && !p.isAI) this.tutorial.steps.summon = true;
    } else if (!this.summonBlocked(p)) {
      this.addLog('info', `${p.name} 的木乃伊已达上限（2 个），召唤没有生效`, { actorId: p.id });
    }
    return made;
  }
  sacrificeMummy(p, reason) {
    if (!p.minions.length) return false;
    p.minions.pop();
    this.addLog('sacrifice', `${p.name} 献祭了 1 个木乃伊${reason ? `（${reason}）` : ''}`, { actorId: p.id });
    return true;
  }

  // ------------------------------ choices & special prompts ------------------------------
  async askChoice(player, choiceType, title, text, options, meta = {}) {
    const resp = await this.ask(player, {
      kind: 'choose', choiceType, title, text, options, meta
    });
    if (resp.type !== 'choose') throw new Error('Choice error');
    return resp.choice;
  }
  async chooseCardFrom(player, cards, choiceType, title, text, opts = {}) {
    const list = (cards || []).filter(Boolean);
    if (!list.length) return null;
    const sorted = list.slice().sort((a, b) => {
      const diff = (this.cardMarks(b) - this.cardMarks(a)) * (opts.ascending ? -1 : 1);
      if (diff) return diff;
      return a.uid.localeCompare(b.uid);
    });
    const options = sorted.map(c => {
      const def = CARD_BY_ID[c.id];
      const marks = this.cardMarks(c);
      const markText = marks > 0 ? ` · 刻痕 ${marks}` : '';
      const typeText = def && def.typeLabel ? ` · ${def.typeLabel}` : '';
      return { value: c.uid, label: `【${def ? def.name : '牌'}】${typeText}${markText}` };
    });
    if (opts.allowSkip) options.push({ value: 'skip', label: opts.skipLabel || '不选择' });
    if (opts.allowBack) options.push({ value: 'back', label: opts.backLabel || '返回出牌阶段' });
    const choice = await this.askChoice(player, choiceType, title, text, options, { ...(opts.meta || {}), allowSkip: !!opts.allowSkip, allowBack: !!opts.allowBack });
    if (this.ended) return null;
    if (choice === 'skip') return { skip: true };
    if (choice === 'back') return { back: true };
    return list.find(c => c.uid === choice) || null;
  }

  async judgeColor(player, title = '判定', meta = {}) {
    if (this.ended || !player || !player.alive) return 'black';
    const cards = [0, 1].map(slot => ({
      slot,
      color: crypto.randomInt(2) === 0 ? 'red' : 'black'
    }));
    const resp = await this.ask(player, {
      kind: 'judgment', title: title || '判定',
      text: `${player.name} 进行判定：选择一张工业卡背翻开。`,
      cards, meta
    });
    if (this.ended) return 'black';
    const chosen = cards.find(c => c.slot === Number(resp && resp.slot)) || cards[0];
    const colorName = chosen.color === 'red' ? '红色' : '黑色';
    this.addLog('judge', `${player.name} 翻开了${colorName}判定牌（${title}）`, { actorId: player.id, color: chosen.color, judgment: title });
    return chosen.color;
  }

  async promptDiscardFor(player, need, title, text) {
    if (!player || !player.alive || !player.hand.length || need <= 0 || this.ended) return [];
    const askNeed = Math.min(need, player.hand.length);
    const resp = await this.ask(player, {
      kind: 'discard', need: askNeed, title, text,
      options: player.hand.map(c => c.uid)
    });
    if (this.ended) return [];
    const uids = Array.isArray(resp && resp.cardUids) ? resp.cardUids : [];
    const out = [];
    for (const uid of uids) {
      if (out.length >= askNeed) break;
      const idx = player.hand.findIndex(c => c.uid === uid);
      if (idx >= 0) out.push(player.hand.splice(idx, 1)[0]);
    }
    while (out.length < askNeed && player.hand.length) out.push(player.hand.pop());
    for (const card of out) this.discardCard(player, card);
    if (out.length) this.addLog('discard', `${player.name} 弃掉了 ${out.length} 张牌（${title}）`, { actorId: player.id, amount: out.length });
    if (out.length && !this.ended) await this.triggerHuixiang(player, title);
    return out;
  }

  maybeLiushuixian(player, reason = '流水线') {
    if (this.ended || !player || !player.alive || !this.hasSkill(player, 'liushuixian')) return;
    const key = this.round + ':' + this.turnSeat;
    if (player.flags.liushuixianTurnKey !== key) {
      player.flags.liushuixianTurnKey = key;
      player.flags.liushuixianTurnCount = 0;
    }
    if (player.flags.liushuixianTurnCount >= 2) return;
    player.flags.liushuixianTurnCount++;
    this.addLog('skill', `${player.name} 的【流水线】生效：摸 1 张牌`, { actorId: player.id, skillId: 'liushuixian' });
    this.drawCards(player, 1, reason);
  }
  async triggerLiushuixian(p) {
    if (this.ended || !p || !p.alive) return;
    const buffs = p.buffs.filter(b => b.stat === 'liushuixianNext');
    if (!buffs.length) return;
    p.buffs = p.buffs.filter(b => b.stat !== 'liushuixianNext');
    const summonCount = p.summons.filter(s => s.hp > 0).length;
    for (let i = 0; i < buffs.length; i++) {
      if (this.ended || !p.alive) break;
      if (summonCount > 0) {
        const draw = Math.min(2, summonCount);
        this.addLog('trick', `${p.name} 的【流水线】生效：场上有 ${summonCount} 个召唤物，摸 ${draw} 张牌`, { actorId: p.id, cardId: 'liushuixian', amount: draw });
        this.drawCards(p, draw, '流水线');
      } else {
        this.addLog('trick', `${p.name} 的【流水线】生效：没有召唤物，获得 1 点蒸汽并摸 1 张牌`, { actorId: p.id, cardId: 'liushuixian' });
        await this.gainResource(p, 1, '流水线');
        this.drawCards(p, 1, '流水线');
      }
    }
  }
  async triggerAbyssEcho(p) {
    if (this.ended || !p || !p.alive) return;
    const echoes = p.buffs.filter(b => b.stat === 'abyssEcho' && Number(b.value) > 0);
    for (const echo of echoes) {
      if (this.ended || !p.alive) break;
      const source = this.getPlayer(echo.sourceId);
      let choice = 'damage';
      if (p.hand.length > 0) {
        choice = await this.askChoice(p, 'abyssEcho', '深渊回响', `${source ? source.name : '深渊'}的【深渊回响】：选择弃 1 张手牌，或受到 1 点伤害。`, [
          { value: 'discard', label: '弃 1 张手牌' },
          { value: 'damage', label: '受到 1 点伤害' }
        ], { sourceId: echo.sourceId, cardId: 'shenyuanhuixiang' });
        if (this.ended || !p.alive) break;
      }
      if (choice === 'discard' && p.hand.length > 0) {
        const cards = await this.promptDiscardFor(p, 1, '深渊回响', '弃 1 张手牌。');
        if (this.ended || !p.alive) break;
        if (cards.length) {
          this.addLog('trick', `${p.name} 面对【深渊回响】弃置了 1 张手牌`, { actorId: p.id, cardId: 'shenyuanhuixiang' });
        } else {
          await this.dealDamage(source && source.alive ? source : null, p, 1, { cardId: 'shenyuanhuixiang', sourceType: 'trick' });
        }
      } else {
        await this.dealDamage(source && source.alive ? source : null, p, 1, { cardId: 'shenyuanhuixiang', sourceType: 'trick' });
      }
      echo.value = Math.max(0, Number(echo.value) - 1);
    }
    p.buffs = p.buffs.filter(b => !(b.stat === 'abyssEcho' && Number(b.value) <= 0));
  }

  async triggerYuchao(p) {
    if (!this.hasSkill(p, 'yuchao') || this.ended) return;
    const choice = await this.askChoice(p, 'yuchao', '驭潮', '潮汐随你而转。选择本回合的潮汐方向：', [
      { value: 'high', label: '涨潮（浪涌）：本回合你计算与其他角色的距离 -1' },
      { value: 'low', label: '退潮（深海）：其他角色计算到你的距离 +1' }
    ]);
    if (this.ended || !p.alive) return;
    if (choice === 'high') {
      this.setTide('high', '驭潮', p.id);
      p.flags.tideHighDistance = true;
      this.addLog('skill', `${p.name} 发动【驭潮】，本回合进入涨潮（浪涌）`, { actorId: p.id, skillId: 'yuchao', tide: 'high' });
    } else {
      this.setTide('low', '驭潮', p.id);
      p.flags.tideLowAura = true;
      this.addLog('skill', `${p.name} 发动【驭潮】，本回合进入退潮（深海）`, { actorId: p.id, skillId: 'yuchao', tide: 'low' });
    }
    p.stats.skillsUsed++;
  }

  async triggerYuexiluo(p) {
    if (this.ended || !p || !p.alive) return;
    if (!p.equips.treasure || p.equips.treasure.id !== 'yuexiluo' || !p.hand.length) return;
    const options = p.hand.map(c => ({ value: c.uid, label: `弃掉【${CARD_BY_ID[c.id] ? CARD_BY_ID[c.id].name : '手牌'}】，切换潮汐` }));
    options.push({ value: 'skip', label: '不切换' });
    const choice = await this.askChoice(p, 'yuexiluo', '月汐螺', '回合开始：可以弃 1 张手牌，切换当前潮汐状态（涨潮↔退潮）。', options);
    if (this.ended || !p.alive || choice === 'skip') return;
    const idx = p.hand.findIndex(c => c.uid === choice);
    if (idx < 0) return;
    const card = p.hand.splice(idx, 1)[0];
    this.discardCard(p, card);
    this.addLog('equip', `${p.name} 的【月汐螺】切换了潮汐状态`, { actorId: p.id, cardId: 'yuexiluo' });
    await this.triggerHuixiang(p, '月汐螺');
    if (!this.ended) this.toggleTide('月汐螺', p.id);
  }

  async triggerJingshijing(p) {
    if (this.ended || !p || !p.alive) return;
    const treasure = p.equips.treasure;
    if (!treasure || treasure.id !== 'jingshijing') return;
    const available = this.cardsOfPlayer(p, true).filter(c => c.uid !== treasure.uid);
    if (!available.length) return;
    const choice = await this.askChoice(p, 'jingshijing', '静时晶', '回合开始：可以弃置 1 张牌（手牌或装备），切换全场【封时】与【流时】状态。', [
      { value: 'use', label: '弃置 1 张牌，切换时态' },
      { value: 'skip', label: '不切换' }
    ]);
    if (this.ended || !p.alive || choice !== 'use') return;
    const picked = await this.chooseCardFrom(p, available, 'jingshijingCard', '静时晶', '选择 1 张牌弃置，切换全场时态。', { allowSkip: true, skipLabel: '不切换', ascending: true, meta: { cardId: 'jingshijing' } });
    if (!picked || picked.skip || picked.back || this.ended || !p.alive) return;
    const card = this.takeOwnCard(p, picked.uid);
    if (!card) return;
    this.discardCard(p, card);
    this.addLog('discard', `${p.name} 为【静时晶】弃置了【${CARD_BY_ID[card.id] ? CARD_BY_ID[card.id].name : '牌'}】`, { actorId: p.id, cardId: 'jingshijing', discardedCardId: card.id });
    await this.triggerHuixiang(p, '静时晶');
    if (this.ended || !p.alive) return;
    this.toggleTimeState('静时晶', p.id);
    this.addLog('equip', `${p.name} 的【静时晶】切换了全场时间状态`, { actorId: p.id, cardId: 'jingshijing' });
  }

  drawFromPileInto(deckOwner, receiver, count, reason) {
    const drawn = [];
    let reshuffled = false;
    for (let i = 0; i < count; i++) {
      if (!deckOwner.drawPile.length) {
        if (!this._reshuffle(deckOwner)) break;
        if (!reshuffled) {
          reshuffled = true;
          this.addLog('info', `${deckOwner.name} 的牌堆耗尽，弃牌堆重新洗入牌堆`, { actorId: deckOwner.id });
        }
      }
      const card = deckOwner.drawPile.pop();
      if (!card) break;
      delete card.resolved;
      receiver.hand.push(card);
      drawn.push(card);
    }
    if (drawn.length) {
      this.addLog('draw', `${receiver.name} 从 ${deckOwner.name} 的牌堆摸了 ${drawn.length} 张牌${reason ? `（${reason}）` : ''}`, {
        actorId: receiver.id, targetId: deckOwner.id, count: drawn.length, reason: reason || ''
      });
    }
    return drawn;
  }

  async resolveYinlangDraw(source, target) {
    if (!source || !source.alive || !target) return false;
    const cards = this.drawFromPileInto(target, source, 4, '引浪');
    if (this.ended) return true;
    if (!cards.length) {
      this.addLog('info', `${source.name} 的【引浪】没有从 ${target.name} 的牌堆摸到牌`, { actorId: source.id, targetId: target.id, skillId: 'yinlang' });
      return true;
    }
    const chosen = [];
    const want = Math.min(2, cards.length);
    for (let i = 0; i < want; i++) {
      if (this.ended || !source.alive) break;
      const left = cards.filter(c => !chosen.includes(c));
      if (!left.length) break;
      const choice = await this.askChoice(source, 'yinlang', '引浪', `选择 1 张交给 ${target.name}（还需选 ${want - i} 张，其余归你）：`, left.map(c => {
        const def = CARD_BY_ID[c.id];
        return { value: c.uid, label: def ? `【${def.name}】` : '手牌' };
      }), { targetId: target.id });
      if (this.ended || !source.alive) break;
      const card = left.find(c => c.uid === choice);
      if (card) chosen.push(card);
    }
    for (const card of chosen) {
      const idx = source.hand.findIndex(c => c.uid === card.uid);
      if (idx >= 0) {
        const c = source.hand.splice(idx, 1)[0];
        target.hand.push(c);
      }
    }
    const rest = cards.filter(c => !chosen.includes(c) && source.hand.includes(c));
    for (const c of rest) {
      const idx = source.hand.findIndex(x => x.uid === c.uid);
      if (idx >= 0) source.hand.splice(idx, 1);
      target.drawPile.unshift(c);
    }
    if (rest.length) shuffle(target.drawPile);
    this.addLog('skill', `${source.name} 发动【引浪】，替 ${target.name} 摸了 ${cards.length} 张牌并交给其 ${chosen.length} 张，其余牌留在其牌堆`, {
      actorId: source.id, targetId: target.id, skillId: 'yinlang', count: chosen.length
    });
    return true;
  }

  async triggerHuixiang(p, reason = '') {
    if (this.ended || !p || !p.alive || !this.hasSkill(p, 'huixiang')) return;
    const options = this.alivePlayers().map(t => ({
      value: t.id, label: `${t.name}${t.id === p.id ? '（自己）' : ''} · 摸 1 张牌`
    }));
    options.push({ value: 'skip', label: '不发动【回响】' });
    const choice = await this.askChoice(p, 'huixiang', '回响', `你弃置了牌${reason ? `（${reason}）` : ''}，可以令一名角色摸 1 张牌。`, options);
    if (this.ended || !p.alive) return;
    if (!choice || choice === 'skip') return;
    const target = this.getPlayer(choice);
    if (target && target.alive) {
      this.drawCards(target, 1, '回响');
      this.addLog('skill', `${p.name} 的【回响】令 ${target.name} 摸 1 张牌`, { actorId: p.id, targetId: target.id, skillId: 'huixiang' });
    }
  }

  summonTideWraith(p, count, hp, reason) {
    if (!p || !p.alive) return 0;
    if (this.summonBlocked(p)) {
      this.addLog('blocked', `${p.name} 受到召唤封锁，无法召唤汐潮虚影`, { actorId: p.id });
      return 0;
    }
    let made = 0;
    for (let i = 0; i < count; i++) {
      if (p.summons.length >= SUMMON_CAP) break;
      const summon = this.makeSummon(p, 'tidewraith');
      summon.hp = hp;
      summon.maxHp = hp;
      made++;
    }
    if (made > 0) {
      this.addLog('summon', `${p.name} 召唤了 ${made} 个【汐潮虚影】（体力 ${hp}）${reason ? `（${reason}）` : ''}`, { actorId: p.id, amount: made, summonType: 'tidewraith', summonAction: 'spawn' });
    } else {
      this.addLog('info', `${p.name} 的召唤物已达上限（${SUMMON_CAP} 个），【汐潮虚影】未能出现`, { actorId: p.id });
    }
    return made;
  }

  async triggerTideWraiths(p) {
    if (this.ended || !p || !p.alive || this.summonEffectsSuppressed()) return;
    const wraiths = p.summons.filter(s => s.type === 'tidewraith' && s.hp > 0);
    for (const wraith of wraiths) {
      if (this.ended || !p.alive) return;
      if (!p.summons.some(s => s.uid === wraith.uid && s.hp > 0)) continue;
      const targets = this.enemiesOf(p).filter(t => t.alive && this.distance(p, t) === 1);
      if (!targets.length) continue;
      let target = targets[0];
      if (targets.length > 1) {
        const chosen = await this.askChoice(p, 'tidewraithTarget', '汐潮虚影 · 选择攻击目标',
          `${p.name} 的【汐潮虚影】可选择距离 1 的一名敌方角色攻击（每只虚影只攻击 1 人）。`,
          targets.map(t => ({ value: t.id, label: `${t.name}（体力 ${t.hp}/${t.maxHp}）` })));
        if (this.ended || !p.alive) return;
        target = targets.find(t => t.id === chosen && t.alive);
        if (!target) continue;
      }
      this.addLog('summon', `${p.name} 的【汐潮虚影】涌向 ${target.name}`, { actorId: p.id, targetId: target.id, summonId: wraith.uid, summonType: 'tidewraith', summonAction: 'attack' });
      await this.dealDamage(p, target, 1, { sourceType: 'summon', cardId: 'xihe' });
    }
  }

  async clearFieldDelayedMarkers(actor, reason) {
    let cleared = 0;
    for (const d of this.global.delayed) {
      const owner = this.getPlayer(d.ownerId) || actor;
      if (!d.ephemeral) this.discardCard(owner, { ...(d.card || { uid: d.uid, id: d.id }), resolved: true });
      cleared++;
    }
    this.global.delayed = [];
    for (const p of this.players) {
      for (const d of p.delayed) {
        if (!d.ephemeral) this.discardCard(this.getPlayer(d.ownerId) || p, d.card ? { ...d.card, resolved: true } : { uid: d.uid, id: d.id, resolved: true });
        cleared++;
      }
      p.delayed = [];
    }
    if (cleared) this.addLog('tide', `${actor.name} 的【${reason}】清除了场上 ${cleared} 个延迟计谋标记`, { actorId: actor.id, amount: cleared });
    return cleared;
  }

  async triggerSpinnerSummons(p) {
    if (this.ended || !p || !p.alive || this.summonEffectsSuppressed()) return;
    const spinners = p.summons.filter(s => s.type === 'spinner' && s.hp > 0);
    for (const spinner of spinners) {
      if (this.ended || !p.alive) return;
      if (!p.summons.some(s => s.uid === spinner.uid && s.hp > 0)) continue;
      if (p.flags.spinnerTurnKey === `${this.round}:${this.turnSeat}`) break;
      if (p.resource < 1) {
        this.addLog('info', `${p.name} 的【自动纺纱机】因蒸汽不足而跳过`, { actorId: p.id, summonId: spinner.uid });
        continue;
      }
      const targets = this.alivePlayers();
      if (!targets.length) continue;
      const options = targets.map(t => ({
        value: t.id,
        label: `${t.name} · 获得 1 点${this.resourceName(t)}`
      }));
      const choice = await this.askChoice(p, 'spinner', '自动纺纱机', '选择一名角色，接收 1 点蒸汽。', options, { summonId: spinner.uid });
      if (this.ended || !p.alive) return;
      if (p.resource < 1) continue;
      const target = this.getPlayer(choice);
      if (!target || !target.alive) continue;
      this.loseResource(p, 1, '自动纺纱机');
      p.flags.spinnerTurnKey = `${this.round}:${this.turnSeat}`;
      await this.gainResource(target, 1, '自动纺纱机');
      this.addLog('summon', `${p.name} 的【自动纺纱机】将 1 点蒸汽交给 ${target.name}`, { actorId: p.id, targetId: target.id, summonId: spinner.uid, summonType: 'spinner', summonAction: 'grant' });
    }
  }

  ballistaTargets(p) {
    const enemies = this.enemiesOf(p);
    const candidates = [...enemies, ...enemies.flatMap(e => e.summons.filter(s => s.hp > 0))];
    return candidates.filter(t => this.inAttackRange(p, t));
  }

  async triggerBallistaSummons(p) {
    if (this.ended || !p || !p.alive || this.summonEffectsSuppressed()) return;
    const ballistas = p.summons.filter(s => s.type === 'ballista' && s.hp > 0);
    for (const ballista of ballistas) {
      if (this.ended || !p.alive) return;
      if (!p.summons.some(s => s.uid === ballista.uid && s.hp > 0)) continue;
      const targets = this.ballistaTargets(p);
      if (!targets.length) {
        this.addLog('info', `${p.name} 的【蒸汽弩炮】没有可攻击的目标`, { actorId: p.id, summonId: ballista.uid });
        continue;
      }
      const options = targets.map(t => {
        const tOwner = this.isSummon(t) ? this.summonOwner(t) : null;
        return { value: t.id, label: this.isSummon(t) ? `${tOwner ? tOwner.name + ' · ' : ''}${t.name}（体力 ${t.hp}/${t.maxHp}）` : t.name };
      });
      const choice = await this.askChoice(p, 'ballista', '蒸汽弩炮', '选择攻击范围内的一名目标，造成 1 点伤害。', options, { summonId: ballista.uid });
      if (this.ended || !p.alive) return;
      const target = this.getTargetEntity(choice);
      if (!target) continue;
      if (this.isSummon(target) ? !this.summonAlive(target) : !target.alive) continue;
      this.addLog('summon', `${p.name} 的【蒸汽弩炮】开火，目标 ${target.name}`, { actorId: p.id, targetId: target.id, summonId: ballista.uid, summonType: 'ballista', summonAction: 'attack' });
      if (this.isSummon(target)) await this.damageSummon(p, target, 1, { cardId: 'ballista', sourceType: 'summon' });
      else await this.dealDamage(p, target, 1, { cardId: 'ballista', sourceType: 'summon' });
      ballista.hp = Math.max(0, ballista.hp - 1);
      this.addLog('summon', `${p.name} 的【蒸汽弩炮】开火过热，自身 -1 点生命（剩余 ${ballista.hp}）`, { actorId: p.id, summonId: ballista.uid, summonType: 'ballista', summonAction: 'overheat' });
      if (ballista.hp <= 0) {
        p.summons = p.summons.filter(s => s.uid !== ballista.uid || s.hp > 0);
        this.addLog('death', `${p.name} 的【蒸汽弩炮】过热，体力归零，爆裂退场`, {
          actorId: p.id, summonId: ballista.uid, summonType: 'ballista', summonAction: 'explode', summonExplode: true, reason: '蒸汽弩炮过热爆裂'
        });
      }
    }
  }

  async triggerHengcheng(anubis) {
    if (!this.hasSkill(anubis, 'hengcheng') || this.ended) return;
    const turnKey = this.round + ':' + this.turnSeat;
    if (anubis.flags.hengchengTurnKey === turnKey) return;
    const targets = this.alivePlayers();
    const options = [];
    for (const t of targets) {
      options.push({ value: 'taken:+:' + t.id, label: `${t.name} · 本回合受到伤害 +1` });
      options.push({ value: 'taken:-:' + t.id, label: `${t.name} · 本回合受到伤害 -1` });
    }
    options.push({ value: 'skip', label: '不发动【衡秤】' });
    const choice = await this.askChoice(anubis, 'hengcheng', '衡秤', '你本回合首次获得祭祀值，是否称量一名角色的命运？', options, {});
    if (!choice || choice === 'skip' || this.ended) return;
    const [type, sign, targetId] = choice.split(':');
    const target = this.getPlayer(targetId);
    if (!target || !target.alive) return;
    anubis.flags.hengchengTurnKey = turnKey;
    anubis.skillUsed.hengcheng = true;
    const value = sign === '+' ? 1 : -1;
    const expireSeat = (this.nextAlivePlayer(this.turnSeat) || anubis).seat;
    this.addBuff(target, { stat: 'takenModThisTurn', value, expireSeat, label: `衡秤 · 本回合受伤${value > 0 ? '+1' : '-1'}` });
    this.addLog('skill', `${anubis.name} 发动【衡秤】：${target.name} 本回合受到伤害 ${value > 0 ? '+1' : '-1'}`, { actorId: anubis.id, skillId: 'hengcheng', targetId: target.id });
  }
  async triggerJieshi(wolong, originalUser, def, target, ctx) {
    if (this.ended || !this.hasSkill(wolong, 'jieshi') || wolong.resource < 1 || wolong.skillUsed.jieshi) return;
    if (!this.canRepeatTrick(def.id, originalUser, target, ctx)) return;
    const choice = await this.askChoice(wolong, 'jieshi', '借势',
      `${originalUser.name} 使用了【${def.name}】。是否消耗 1 枚机括，令其额外结算一次？`,
      [{ value: 'yes', label: '发动【借势】（消耗 1 枚机括）' }, { value: 'no', label: '不发动' }],
      { cardId: def.id, userName: originalUser.name, userId: originalUser.id, targetId: target ? target.id : null });
    if (choice !== 'yes' || this.ended) return;
    if (wolong.resource < 1) return;
    wolong.skillUsed.jieshi = true;
    wolong.stats.skillsUsed++;
    this.loseResource(wolong, 1, '借势');
    this.addLog('skill', `${wolong.name} 发动【借势】：【${def.name}】额外结算一次！`, { actorId: wolong.id, skillId: 'jieshi', cardId: def.id });
    await this.repeatTrickEffect(wolong, def, originalUser, target, ctx);
  }

  async repeatTrickEffect(wolong, def, originalUser, target, ctx) {
    if (this.ended) return;
    switch (def.id) {
      case 'weiweijiuzhao':
        await this.resolveWeiweiJiuzhao(originalUser, target, true);
        break;
      case 'taijinizhuan':
        await this.effectTaijiSwap(originalUser);
        break;
      case 'jiedongfeng': {
        // 额外结算 = 额外触发一次东风，但不复制实体牌，避免牌堆膨胀
        originalUser.delayed.push({ uid: this.nextUid(), id: 'jiedongfeng', ownerId: originalUser.id, ephemeral: true });
        this.addLog('info', `【借东风】额外部署了一份（借势）`, { actorId: originalUser.id, cardId: 'jiedongfeng' });
        break;
      }
      case 'wangji':
        if (target && target.alive && ctx.wangjiDamage > 0) {
          await this.dealDamage(originalUser, target, ctx.wangjiDamage, { cardId: 'wangji', sourceType: 'trick', repeated: true });
        }
        break;
      default: break;
    }
  }

  async triggerSinan(p) {
    if (this.ended || !p || !p.alive) return;
    const cards = this.topCards(p, 3);
    if (!cards.length) return;
    const options = cards.map(c => {
      const def = CARD_BY_ID[c.id];
      return { value: c.uid, label: def ? `【${def.name}】· ${def.typeLabel || def.kind || ''}` : '牌' };
    });
    const choice = await this.askChoice(p, 'sinan', '司南', `回合开始：你观看了牌堆顶的 ${cards.length} 张牌，选择 1 张加入手牌。`, options);
    if (this.ended || !p.alive) return;
    const picked = cards.find(c => c.uid === choice) || cards[0];
    const idx = p.drawPile.findIndex(c => c.uid === picked.uid);
    if (idx >= 0) {
      p.drawPile.splice(idx, 1);
      p.hand.push(picked);
      this.addLog('skill', `${p.name} 的【司南】观看牌堆顶 ${cards.length} 张牌，取了【${CARD_BY_ID[picked.id] ? CARD_BY_ID[picked.id].name : '牌'}】`, { actorId: p.id, skillId: 'sinan' });
    }
  }

  async triggerGuanxingPick(p) {
    if (this.ended || !p || !p.alive) return;
    const cards = this.topCards(p, 2);
    if (!cards.length) return;
    let picked = cards[0];
    if (cards.length > 1) {
      const choice = await this.askChoice(p, 'guanxingPick', '观星', '回合开始：观看牌堆顶 2 张牌，二选一：获得其中 1 张，另一张置于牌堆底。', cards.map(c => {
        const def = CARD_BY_ID[c.id];
        return { value: c.uid, label: def ? `【${def.name}】· ${def.typeLabel || def.kind || ''}` : '牌' };
      }));
      if (this.ended || !p.alive) return;
      picked = cards.find(c => c.uid === choice) || cards[0];
    }
    const other = cards.find(c => c.uid !== picked.uid);
    p.drawPile = p.drawPile.filter(c => c.uid !== picked.uid && (!other || c.uid !== other.uid));
    p.hand.push(picked);
    if (other) p.drawPile.unshift(other);
    this.addLog('skill', `${p.name} 发动【观星】，从牌堆顶 2 张牌中选择并获得了【${CARD_BY_ID[picked.id] ? CARD_BY_ID[picked.id].name : '牌'}】`, { actorId: p.id, skillId: 'guanxing' });
  }
  async resolveWeiweiJiuzhao(user, target, repeated = false) {
    if (this.ended || !user || !user.alive || !target || !target.alive) return;
    let mode = 'draw';
    if (target.id !== user.id) {
      mode = await this.askChoice(user, 'weiwei', '围魏救赵', `选择对 ${target.name} 生效的效果（可再结算）。`, [
        { value: 'ban', label: `其下回合不能对你使用攻击牌` },
        { value: 'draw', label: '令其摸 1 张牌' }
      ], { targetId: target.id });
      if (this.ended) return;
    }
    if (mode === 'ban' && target.id !== user.id) {
      target.pendingAttackBanSourceId = user.id;
      this.addLog('debuff', `${user.name} 的【围魏救赵】：${target.name} 下回合不能对 ${user.name} 使用攻击牌`, { actorId: user.id, targetId: target.id, cardId: 'weiweijiuzhao', repeated });
    } else {
      this.drawCards(target, 1, repeated ? '围魏救赵·再结算' : '围魏救赵');
      this.addLog('trick', `${user.name} 的【围魏救赵】：令 ${target.name} 摸 1 张牌`, { actorId: user.id, targetId: target.id, cardId: 'weiweijiuzhao', repeated });
    }
  }
  async doForetell(p, n, title) {
    if (this.ended || !p.alive) return;
    const cards = this.topCards(p, n);
    if (cards.length <= 1) return;
    let order;
    const payload = { kind: 'reorder', title, text: `${p.name} 正在观看牌堆顶的 ${cards.length} 张牌。`, cards: cards.map(c => ({ uid: c.uid, id: c.id })) };
    const resp = await this.ask(p, payload);
    if (resp.type !== 'reorder') order = cards.map(c => c.uid); else order = resp.order;
    if (this.ended) return;
    const map = new Map(cards.map(c => [c.uid, c]));
    const ordered = order.map(uid => map.get(uid)).filter(Boolean);
    if (ordered.length === cards.length) {
      this.setTopCards(p, ordered);
      this.addLog('skill', `${p.name} 发动【${title}】，调整了牌堆顶的 ${cards.length} 张牌`, { actorId: p.id, skillId: title === '观星' ? 'guanxing' : 'sinan' });
    }
  }

  // ------------------------------ legal actions ------------------------------
  markedCardsEverywhere() {
    const out = [];
    for (const owner of this.alivePlayers()) {
      for (const card of owner.hand) if (this.cardMarks(card) > 0) out.push({ owner, card });
      for (const card of Object.values(owner.equips || {})) if (card && this.cardMarks(card) > 0) out.push({ owner, card });
      for (const d of owner.delayed || []) if (d.card && this.cardMarks(d.card) > 0) out.push({ owner, card: d.card });
    }
    return out;
  }
  getPlayActions(p) {
    const actions = [];
    const basicAllowed = ['attack', 'defense', 'heal', 'basic'];
    const basicOnly = this.basicOnlyActive();
    const trickLocked = this.trickLocked(p);
    const playLimitReached = p.flags.playLimitRemaining != null && Number(p.flags.playLimitRemaining) <= 0;
    const cardAllowed = (def) => {
      // 解掉自身“出牌阶段限 N 张 / 封印”的牌，本身必须能在限额用尽或被封印时打出。
      const emergency = def.id === 'huike' || def.id === 'fangqimen' || def.id === 'tuichaoqingsha';
      if (playLimitReached && !emergency) return false;
      if (this.isTutorial && (def.kind === 'trick' || def.kind === 'event' || /召唤/.test((def.typeLabel || '') + ' ' + (def.desc || '')))) return false;
      if (basicOnly && !basicAllowed.includes(def.kind) && !emergency) return false;
      if (def.kind === 'heal' && this.global.noHealTurnKey === this.round + ':' + this.turnSeat) return false;
      if (trickLocked && def.kind === 'trick' && def.id !== 'huike') return false;
      if (def.kind === 'resource' && this.isResourceLocked(p)) return false;
      return true;
    };
    const push = (desc) => actions.push({ targets: null, costCards: null, mode: 'default', ...desc });

    for (const card of p.hand) {
      const def = CARD_BY_ID[card.id];
      if (!def || !cardAllowed(def)) continue;
      const base = { type: 'playCard', cardUid: card.uid, cardId: card.id, label: `使用【${def.name}】`, hint: def.desc };
      switch (def.kind) {
        case 'attack': {
          if (p.attackUsed >= this.maxAttacks(p) || p.flags.cannotAttackThisTurn) break;
          const targets = this.getAttackTargets(p, def.id).map(t => t.id);
          if (!targets.length) break;
          const steamCost = this.attackSteamCost(p);
          if (steamCost > p.resource) break;
          push({
            ...base,
            targets: { valid: targets },
            steamCost,
            hint: steamCost ? `${def.desc}（本次额外攻击消耗 ${steamCost} 点蒸汽）` : def.desc
          });
          break;
        }
        case 'defense': {
          break;
        }
        case 'heal': {
          if (def.id === 'shennongdan') push({ ...base });
          else if (def.id === 'yongshengdao' && p.hp < p.maxHp && p.resource > 0) push({ ...base });
          else if (def.id === 'maizhoubuji') {
            const targets = this.alivePlayers().filter(t => t.hp < t.maxHp).map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'yongxi') {
            const adjacentHurt = this.othersOf(p).some(t => this.baseDistance(p, t) === 1 && t.hp < t.maxHp);
            if (p.hp < p.maxHp || (this.tideIsHigh() && adjacentHurt)) push({ ...base });
          } else if (def.id === 'shiyu') {
            if (p.hp < p.maxHp) push({ ...base });
          } else if (def.id === 'fenshenliaoyu') {
            if (p.hp < p.maxHp) push({ ...base });
          } else if (def.id === 'yuwenhuichun') {
            if (p.hp < p.maxHp && p.resource >= 2) push({ ...base });
          }
          break;
        }
        case 'basic': {
          if (def.id === 'shixi' && this.cardsOfPlayer(p, true).some(c => c.uid !== card.uid)) push({ ...base });
          break;
        }
        case 'trick': {
          if (def.id === 'weiweijiuzhao') {
            const targets = this.alivePlayers().map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'taijinizhuan') {
            // 响应牌：只在成为攻击 / 计谋目标时提供转移选项。
          } else if (def.id === 'jiedongfeng') {
            if (p.flags.jiedongfengTurnKey !== `${this.round}:${this.turnSeat}`) push({ ...base });
          } else if (def.id === 'wangji') {
            const targets = this.enemiesOf(p).map(t => t.id);
            if (p.resource > 0 && targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'shiguanchenmian') {
            const targets = this.alivePlayers().map(t => t.id);
            const hasExtraCard = this.cardsOfPlayer(p, true).some(c => c.uid !== card.uid);
            if (targets.length && hasExtraCard) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'wangzhexingjun') {
            if (!this.summonBlocked(p) && (p.minions.length > 0 || p.resource >= 2)) push({ ...base });
          } else if (def.id === 'tianping') {
            const targets = this.alivePlayers().filter(t => t.id !== p.id).map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'shamu') {
            if (this.enemiesOf(p).length) push({ ...base });
          } else if (def.id === 'bagongtinggong') {
            const targets = this.othersOf(p).map(t => t.id);
            if (targets.length && p.hand.some(c => c.uid !== card.uid)) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'jixiejianxiu') {
            const damaged = this.players.flatMap(t => t.summons.filter(s => s.hp < s.maxHp));
            if (!p.flags.jixieUsed && damaged.length) push({ ...base });
          } else if (def.id === 'dawufengsuo') {
            const targets = this.alivePlayers().map(t => t.id);
            const hasExtraCard = this.cardsOfPlayer(p, true).some(c => c.uid !== card.uid);
            if (targets.length && hasExtraCard) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'anliu') {
            if (p.hand.length >= 2) {
              const targets = this.othersOf(p).filter(t => t.hand.length > 0).map(t => t.id);
              if (targets.length) push({ ...base, targets: { valid: targets } });
            }
          } else if (def.id === 'chaoxun' || def.id === 'luoxi') {
            if (!this.basicOnlyActive()) push({ ...base });
          } else if (def.id === 'bazhentu') {
            if (p.drawPile.length + p.discard.length > 0) push({ ...base });
          } else if (def.id === 'guidaotujin') {
            push({ ...base });
          } else if (def.id === 'wangzhezhisheng') {
            const targets = this.othersOf(p).map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'fanjianji') {
            const targets = this.alivePlayers().map(t => t.id);
            if (targets.length >= 2) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'liushuixian') {
            push({ ...base });
          } else if (def.id === 'meiyanbiri') {
            push({ ...base });
          } else if (def.id === 'shenyuanhuixiang') {
            const targets = this.alivePlayers().map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'jingzhilaolong') {
            const targets = this.alivePlayers().map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'kehenboli') {
            if (this.markedCardsEverywhere().length) push({ ...base });
          } else if (def.id === 'chuniwuqi') {
            const targets = this.enemiesOf(p).filter(t => t.equips && Object.values(t.equips).some(Boolean)).map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'liexiyin') {
            const targets = this.alivePlayers().filter(t => t.hand.length > 0).map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'chijuan') {
            push({ ...base });
          } else if (def.id === 'shizhuan') {
            const targets = this.alivePlayers().filter(t => t.hand.length >= 2).map(t => t.id);
            if (targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'qingxinling') {
            if (p.resource >= 1 && p.delayed.length > 0) push({ ...base });
          } else if (def.id === 'jingzuixiang') {
            const targets = this.alivePlayers().filter(t => this.bodyNegativeOptions(t).length > 0).map(t => t.id);
            if (p.resource >= 1 && targets.length) push({ ...base, targets: { valid: targets } });
          } else if (def.id === 'fangqimen') {
            if (p.resource >= 1 && this.blockOptions(p).length > 0) push({ ...base });
          } else if (def.id === 'tuichaoqingsha') {
            if (p.tideMarks >= 1 && this.selfNegativeOptions(p).length > 0) push({ ...base });
          } else if (def.id === 'huike') {
            const marked = p.hand.filter(c => c.uid !== card.uid && this.cardMarks(c) > 0);
            if (marked.length > 0 && this.sealOptions(p).length > 0) push({ ...base });
          } else if (def.id === 'zonghuo') {
            if (p.hand.some(c => c.uid !== card.uid)) push({ ...base });
          } else if (def.id === 'fenji') {
            if (p.hand.filter(c => c.uid !== card.uid).length >= 2) push({ ...base });
          } else if (def.id === 'huoshimanyan') {
            if (this.enemiesOf(p).length) push({ ...base });
          } else if (def.id === 'huijinjiansuo2') {
            if ((p.burnPile || []).length) push({ ...base });
          } else if (def.id === 'chongran') {
            if (p.resource >= 1 && p.discard.some(c => CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'trick' && c.resolved)) push({ ...base });
          } else if (def.id === 'fenjinzhishi') {
            if (p.resource >= 1) {
              const ordered = [...this.enemiesOf(p), ...this.alivePlayers().filter(t => !this.enemiesOf(p).some(e => e.id === t.id))];
              if (ordered.length) push({ ...base, targets: { valid: ordered.map(t => t.id) } });
            }
          } else if (def.id === 'jinxubaoran') {
            if (p.resource >= 3 && (p.burnPile || []).length && !p.flags.emberDetonateUsed) {
              const ordered = [...this.enemiesOf(p), ...this.alivePlayers().filter(t => !this.enemiesOf(p).some(e => e.id === t.id))];
              if (ordered.length) push({ ...base, targets: { valid: ordered.map(t => t.id) } });
            }
          } else if (def.id === 'yujinfenshen') {
            if (p.resource >= 3) {
              const ordered = [...this.enemiesOf(p), ...this.alivePlayers().filter(t => !this.enemiesOf(p).some(e => e.id === t.id))];
              if (ordered.length) push({ ...base, targets: { valid: ordered.map(t => t.id) } });
            }
          }
          break;
        }
        case 'equip': {
          push({ ...base });
          break;
        }
        case 'event': {
          if (def.id === 'niluohelanfan') push({ ...base });
          else if (def.id === 'mingjiekaimen') {
            if (this.alivePlayers().some(x => x.civ === 'eg' && x.minions.length < 2 && !this.summonBlocked(x))) push({ ...base });
          } else if (def.id === 'zhushenchenmian') {
            if (!this.basicOnlyActive()) push({ ...base });
          } else if (def.id === 'liaoyuandongfeng') {
            if (this.enemiesOf(p).length) push({ ...base });
          } else if (def.id === 'yinyangdaoxuan') {
            if (this.alivePlayers().length > 1) push({ ...base });
          } else if (def.id === 'yinghuoshouxin') {
            push({ ...base });
          } else if (def.id === 'gongchangmaoyan' || def.id === 'tielutongche' || def.id === 'jingjijieji') {
            push({ ...base });
          } else if (def.id === 'dachaohangjiang' || def.id === 'haiwulongzhao' || def.id === 'yuanwo') {
            if (!this.basicOnlyActive()) push({ ...base });
          } else if (def.id === 'beipingjunling' || def.id === 'falaozhaoling' || def.id === 'liushuizuoye' || def.id === 'chaoxigongming' || def.id === 'jiaoshibaolei') {
            push({ ...base });
          } else if (def.id === 'shichaoyong' || def.id === 'wangguning') {
            push({ ...base });
          } else if (def.id === 'canpianfenluo') {
            if (this.alivePlayers().some(x => x.hand.length > 0)) push({ ...base });
          } else if (def.id === 'kehengongzhen') {
            if (this.alivePlayers().some(x => x.hand.length > 0)) push({ ...base });
          } else if (def.id === 'luxinguozai' || def.id === 'huijinlangchao' || def.id === 'xinhuopuzhao' || def.id === 'morifenge') {
            push({ ...base });
          } else if (def.id === 'huozhongzhishi') {
            if (!p.emberOathUsed && p.hand.filter(c => c.uid !== card.uid).length >= 2) push({ ...base });
          } else if (def.id === 'huozhongzhishi2') {
            if (Number(p.emberBurnedTotal) === 0) push({ ...base });
          }
          break;
        }
        case 'resource': {
          if (def.id === 'muniuliuma' || def.id === 'jingsixianghuo') {
            if (!this.hasBuff(p, 'noGainResource')) push({ ...base });
          } else if (def.id === 'xueshi') {
            if (p.hp >= 2 && !this.hasBuff(p, 'noGainResource')) push({ ...base });
          } else if (def.id === 'laishixianji') {
            if (p.hp >= 2 && !this.hasBuff(p, 'noGainResource')) push({ ...base });
          } else if (def.id === 'xunzangyongzhao') {
            if (p.minions.length < 2 && !this.summonBlocked(p)) push({ ...base });
          } else if (def.id === 'meikuangkaicai') {
            if (!this.hasBuff(p, 'noGainResource')) push({ ...base });
          } else if (def.id === 'gaoyaxiefang') {
            if (p.hp >= 2 || (p.resource >= 2 && this.othersOf(p).length)) push({ ...base });
          } else if (def.id === 'xihe') {
            if (p.summons.length < SUMMON_CAP && !this.summonBlocked(p)) push({ ...base });
          } else if (def.id === 'yuezhichaijing') {
            if (p.resource >= 1) push({ ...base });
          } else if (def.id === 'yueshenyushi' || def.id === 'zhengqitiaosu' || def.id === 'jinggehuiqi') {
            if (!this.hasBuff(p, 'noGainResource')) push({ ...base });
          } else if (def.id === 'xuhe') {
            if (p.summons.length < SUMMON_CAP && !this.summonBlocked(p)) push({ ...base });
          } else if (def.id === 'gukeshi') {
            if (p.hand.some(c => c.uid !== card.uid)) push({ ...base });
          } else if (def.id === 'shijihui') {
            if (!p.shijihuiMarkBonus) push({ ...base });
          } else if (def.id === 'quxin' || def.id === 'xinhubuji' || def.id === 'yujinhuishou') {
            push({ ...base });
          } else if (def.id === 'huijinjiansuo') {
            if ((p.burnPile || []).length) push({ ...base });
          } else if (def.id === 'jinwei') {
            if (p.resource >= 3 && p.summons.length < SUMMON_CAP && !p.summons.some(s => s.type === 'jinwei') && !this.summonBlocked(p)) push({ ...base });
          }
          break;
        }
        default: break;
      }
    }

    if (!this.skillLocked()) {
      const others = this.othersOf(p);
      const allAlive = this.alivePlayers();
      if (this.hasSkill(p, 'diaobing') && !p.skillUsed.diaobing && p.hand.length > 0 && others.length > 0) {
        push({ type: 'useSkill', skillId: 'diaobing', skillName: '调兵', mode: 'default', label: '发动【调兵】', hint: '将 1 张手牌交给一名其他角色，然后其可以立即使用 1 张攻击牌。', targets: { valid: others.map(t => t.id) }, costCards: { valid: p.hand.map(c => c.uid) } });
      }
      if (this.hasSkill(p, 'dujun') && !p.skillUsed.dujun && p.hp >= 2 && others.length > 0) {
        push({ type: 'useSkill', skillId: 'dujun', skillName: '督军', mode: 'default', label: '发动【督军】', hint: '失去 1 点体力，令一名其他角色立即使用 1 张攻击牌。', targets: { valid: others.map(t => t.id) } });
      }
      if (this.hasSkill(p, 'chongzhen') && !p.skillUsed.chongzhen && p.resource >= 1) {
        push({ type: 'useSkill', skillId: 'chongzhen', skillName: '冲阵', mode: 'default', label: '发动【冲阵】', hint: '消耗 1 枚机括，本回合你的攻击距离 +2。' });
      }
      if (this.hasSkill(p, 'buzhen') && !p.skillUsed.buzhen && p.hand.length > 0 && allAlive.length > 0) {
        push({ type: 'useSkill', skillId: 'buzhen', skillName: '布阵', mode: 'default', label: '发动【布阵】', hint: '弃 1 张手牌，令一名角色防御距离 +1 且摸 1 张牌，持续到你的下回合开始。', targets: { valid: allAlive.map(t => t.id) }, costCards: { valid: p.hand.map(c => c.uid) } });
      }
      if (this.hasSkill(p, 'mingyin') && !p.skillUsed.mingyin) {
        if (p.resource >= 2 && p.minions.length < 2 && !this.summonBlocked(p)) {
          push({ type: 'useSkill', skillId: 'mingyin', skillName: '冥引', mode: 'summon', label: '发动【冥引】· 召唤侍仆', hint: '消耗 2 点祭祀值，召唤 1 个侍仆。', modeLabel: '召唤侍仆' });
        }
        if (p.minions.length > 0) {
          push({ type: 'useSkill', skillId: 'mingyin', skillName: '冥引', mode: 'sacrifice', label: '发动【冥引】· 献祭摸牌', hint: '已有侍仆时，献祭 1 个侍仆，摸 1 张牌。', modeLabel: '献祭侍仆摸 1 张' });
        }
      }
      if (this.hasSkill(p, 'nile') && !p.skillUsed.nile && p.resource >= 3 && p.minions.length < 2 && !this.summonBlocked(p)) {
        push({ type: 'useSkill', skillId: 'nile', skillName: '尼罗统御', mode: 'default', label: '发动【尼罗统御】', hint: '消耗 3 点祭祀值，召唤 2 个木乃伊（受上限 2 个限制）。' });
      }
      if (this.hasSkill(p, 'jingsi') && !p.skillUsed.jingsi && p.resource >= 1) {
        const targets = allAlive.filter(t => this.hasRemovableNegative(t)).map(t => t.id);
        if (targets.length) push({ type: 'useSkill', skillId: 'jingsi', skillName: '净祀', mode: 'default', label: '发动【净祀】', hint: '消耗 1 点祭祀值，移除一名角色身上的所有负面效果。', targets: { valid: targets } });
      }
      if (this.hasSkill(p, 'chongzhi') && !p.skillUsed.chongzhi && p.resource >= 1) {
        const resolvedTricks = p.discard.filter(c => CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'trick' && c.resolved);
        if (resolvedTricks.length) {
          push({ type: 'useSkill', skillId: 'chongzhi', skillName: '重制', mode: 'default', label: '发动【重制】', hint: '消耗 1 点蒸汽，将一张已经结算完毕的计谋牌从弃牌堆放回手牌。每回合限一次。' });
        }
      }
      if (this.hasSkill(p, 'gugong') && !p.skillUsed.gugong && p.resource >= 1 && p.hand.length > 0) {
        push({ type: 'useSkill', skillId: 'gugong', skillName: '雇工调度', mode: 'default', label: '发动【雇工调度】', hint: '消耗 1 点蒸汽，将 1 张手牌交给一名角色并选择一名要打击的角色；然后其可以立即使用 1 张攻击牌攻击该角色。', targets: { valid: allAlive.map(t => t.id) }, costCards: { valid: p.hand.map(c => c.uid) } });
      }
      if (this.hasSkill(p, 'zhengqi') && !p.skillUsed.zhengqi && !p.flags.zhengqiArmed && p.resource >= 1 && p.attackUsed === 0) {
        push({ type: 'useSkill', skillId: 'zhengqi', skillName: '蒸汽冲锋', mode: 'default', label: '发动【蒸汽冲锋】', hint: '消耗 1 点蒸汽；本回合你的第一张攻击牌造成伤害后，可以再追加一次攻击。' });
      }
      if (this.hasSkill(p, 'chenzhu') && !p.skillUsed.chenzhu && p.tideMarks > 0 && p.hp < p.maxHp) {
        push({ type: 'useSkill', skillId: 'chenzhu', skillName: '沉驻', mode: 'default', label: '发动【沉驻】', hint: '移除任意数量汐痕，等量回复体力。' });
      }
      if (this.hasSkill(p, 'yinlang') && !p.skillUsed.yinlang && others.length > 0) {
        push({ type: 'useSkill', skillId: 'yinlang', skillName: '引浪', mode: 'default', label: '发动【引浪】', hint: '指定一名其他角色；其下回合摸牌阶段改为由你从其牌堆摸 4 张牌，选择 2 张交给其。', targets: { valid: others.map(t => t.id) } });
      }
      if (this.hasSkill(p, 'poxi') && !p.skillUsed.poxi) {
        const targets = this.alliesOf(p).filter(t => t.alive && t.hand.length > 0).map(t => t.id);
        if (targets.length) push({ type: 'useSkill', skillId: 'poxi', skillName: '破隙', mode: 'default', label: '发动【破隙】', hint: '选择一名同阵营角色的一张手牌（可以选自己），使其刻痕数量翻倍；若当前为【流时】，该角色额外摸 1 张牌。', targets: { valid: targets } });
      }
      if (this.hasSkill(p, 'dingke') && !p.skillUsed.dingke) {
        push({ type: 'useSkill', skillId: 'dingke', skillName: '定刻', mode: 'default', label: '发动【定刻】', hint: '切换全场时间状态（封时↔流时）；随后所有同阵营角色可以选择一张手牌获得 1 层刻痕。' });
      }
      if (this.hasSkill(p, 'guirun') && !p.skillUsed.guirun) {
        const targets = this.alliesOf(p).filter(t => t.alive && this.markedCardsOf(t).length > 0).map(t => t.id);
        if (targets.length) push({ type: 'useSkill', skillId: 'guirun', skillName: '归润', mode: 'default', label: '发动【归润】', hint: '选择一名同阵营角色（包括自己），将其一张牌上的全部刻痕转化为最多 3 点临时护盾。', targets: { valid: targets } });
      }
      if (this.hasSkill(p, 'yishenranpai') && !p.skillUsed.yishenranpai && p.hand.length > 0) {
        push({ type: 'useSkill', skillId: 'yishenranpai', skillName: '以身燃牌', mode: 'default', label: '发动【以身燃牌】', hint: '焚烧至多2张手牌；每焚烧1张，本回合下一张攻击牌伤害+1。' });
      }
      if (this.hasSkill(p, 'huilu') && p.resource >= 2 && (p.burnPile || []).length > 0) {
        push({ type: 'useSkill', skillId: 'huilu', skillName: '回炉', mode: 'default', label: '发动【回炉】', hint: '消耗2余烬，从烬墟取回1张牌。' });
      }
      if (this.hasSkill(p, 'ranmingji') && !p.skillUsed.ranmingji) {
        push({ type: 'useSkill', skillId: 'ranmingji', skillName: '燃命祭', mode: 'default', label: '发动【燃命祭】', hint: '每回合1次：获得2余烬。' });
      }
    }
    if (p.civ === 'cn' && !this.skillLocked()) {
      const xuanzu = this.getXuanzu(p);
      if (!xuanzu && p.resource >= 2 && p.summons.length < SUMMON_CAP && !this.summonBlocked(p)) {
        push({ type: 'useSkill', skillId: 'xuanzu', skillName: '玄枢阵盘', mode: 'summon', label: '布设【玄枢阵盘】', hint: '消耗 2 点机括，布设玄枢阵盘（2 耐久，场上最多 1 座；可主动替持有者抵挡伤害）。' });
      }
      if (xuanzu && !p.flags.xuanzuOpened && p.resource >= 1 && (Number(xuanzu.signets) || 0) >= 1) {
        push({ type: 'useSkill', skillId: 'kaizhen', skillName: '开阵', mode: 'fengshi', label: '开阵 · 锋矢', hint: '消耗 1 机括 + 1 阵纹：本回合下一张攻击牌伤害 +1、攻击距离 +1。' });
        push({ type: 'useSkill', skillId: 'kaizhen', skillName: '开阵', mode: 'xuanjia', label: '开阵 · 玄甲', hint: '消耗 1 机括 + 1 阵纹：获得 1 点护甲；本回合护甲抵消伤害时，反震伤害来源 1 点。' });
        push({ type: 'useSkill', skillId: 'kaizhen', skillName: '开阵', mode: 'qimen', label: '开阵 · 奇门', hint: '消耗 1 机括 + 1 阵纹：本回合下一张计谋牌使用时返还 1 点机括。' });
      }
    }
    if (p.civ === 'ind' && !this.skillLocked() && p.resource >= 2 && p.summons.length < SUMMON_CAP && !this.summonBlocked(p)) {
      push({
        type: 'useSkill', skillId: 'steamSummon', skillName: '蒸汽召唤机械', mode: 'default',
        label: '发动【蒸汽召唤机械】', hint: `消耗 2 点蒸汽，选择召唤蒸汽弩炮、铁甲推车或自动纺纱机；最多同时拥有 ${SUMMON_CAP} 个机械造物。`,
        factionAction: true
      });
    }
    return actions;
  }

  findLegalAction(p, action) {
    const legal = this.getPlayActions(p);
    if (action.type === 'playCard') {
      const a = legal.find(x => x.type === 'playCard' && x.cardUid === action.cardUid);
      if (!a) return null;
      if (a.targets && !a.targets.valid.includes(action.targetId)) return null;
      if (!a.targets && action.targetId) return null;
      if (a.costCards && !a.costCards.valid.includes(action.costCardUid)) return null;
      if (!a.costCards && action.costCardUid) return null;
      return a;
    }
    if (action.type === 'useSkill') {
      const mode = action.mode || 'default';
      const a = legal.find(x => x.type === 'useSkill' && x.skillId === action.skillId && (x.mode || 'default') === mode);
      if (!a) return null;
      if (a.targets && !a.targets.valid.includes(action.targetId)) return null;
      if (!a.targets && action.targetId) return null;
      if (a.costCards && !a.costCards.valid.includes(action.costCardUid)) return null;
      if (!a.costCards && action.costCardUid) return null;
      return a;
    }
    return null;
  }

  // ------------------------------ play phase actions ------------------------------
  async preSelectPlayCard(p, card, def) {
    const isAI = !!p.isAI;
    const meta = { cardId: def.id };
    const choose = (cards, choiceType, title, text, opts = {}) => this.chooseCardFrom(
      p, cards, choiceType, title, text, { allowBack: !isAI, meta, ...opts }
    );
    if (def.id === 'shixi') {
      const cards = this.cardsOfPlayer(p, true).filter(c => c.uid !== card.uid);
      if (!cards.length) return {};
      const picked = await choose(cards, 'shixiCard', '时息', '选择你的一张牌，使其获得 1 层刻痕。');
      if (!picked || picked.back) return null;
      return picked.skip ? {} : { preselectedCardUid: picked.uid };
    }
    if (def.id === 'gukeshi') {
      const cards = p.hand.filter(c => c.uid !== card.uid);
      if (!cards.length) return {};
      const picked = await choose(cards, 'gukeshiCard', '古刻石', '选择一张手牌，使其获得 3 层刻痕。');
      if (!picked || picked.back) return null;
      return picked.skip ? {} : { preselectedCardUid: picked.uid };
    }
    if (def.id === 'bagongtinggong') {
      const cards = p.hand.filter(c => c.uid !== card.uid);
      if (!cards.length) return null;
      const picked = await choose(cards, 'bagongCost', '罢工停工', '弃置一张手牌，选择一名其他角色。');
      if (!picked || picked.back) return null;
      return picked.skip ? null : { discardCostUid: picked.uid };
    }
    if (def.id === 'dawufengsuo') {
      const cards = this.cardsOfPlayer(p, true).filter(c => c.uid !== card.uid);
      if (!cards.length) return null;
      const picked = await choose(cards, 'dawufengsuoCost', '大雾封锁', '出牌时需要额外弃置 1 张牌（手牌或装备）。', { ascending: true });
      if (!picked || picked.back) return null;
      return picked.skip ? null : { discardCostUid: picked.uid };
    }
    if (def.id === 'shiguanchenmian') {
      const cards = this.cardsOfPlayer(p, true).filter(c => c.uid !== card.uid);
      if (!cards.length) return null;
      const picked = await choose(cards, 'shiguanchenmianCost', '石棺沉眠', '弃置一张牌，并将【石棺沉眠】放置在一名角色的判定区。', { ascending: true });
      if (!picked || picked.back) return null;
      return picked.skip ? null : { discardCostUid: picked.uid };
    }
    if (def.id === 'huike') {
      const cards = p.hand.filter(c => c.uid !== card.uid && this.cardMarks(c) > 0);
      if (!cards.length) return null;
      const picked = await choose(cards, 'huikeCost', '回刻', '弃 1 张带刻痕的手牌，取消自己身上的 1 个封印效果。', { ascending: true });
      if (!picked || picked.back) return null;
      return picked.skip ? null : { discardCostUid: picked.uid };
    }
    if (def.id === 'jixiejianxiu') {
      // 在扣牌/计费前先选机械，才能无副作用地“取消使用”。
      const damaged = this.players.flatMap(owner => owner.summons.filter(s => s.hp > 0 && s.hp < s.maxHp).map(s => ({ owner, summon: s })));
      if (!damaged.length) return {};
      const options = damaged.map(({ owner, summon }) => ({ value: summon.uid, label: `${owner.name} · ${summon.name}（${summon.hp}/${summon.maxHp}）` }));
      if (!isAI) options.push({ value: 'back', label: '取消使用' });
      const chosen = await this.askChoice(p, 'jixie', '机械检修', '收回并检修一个机械造物，使其回复至满血。', options, { cardId: def.id });
      if (this.ended) return null;
      if (chosen === 'back') return null;
      return { jixieTargetUid: chosen };
    }
    return {};
  }
  async executePlayAction(p, action) {
    const legal = this.findLegalAction(p, action);
    if (!legal) throw new GameError('这个操作现在不可用');
    if (action.type === 'playCard') {
      const idx = p.hand.findIndex(c => c.uid === legal.cardUid);
      if (idx < 0) throw new GameError('手牌不存在');
      const cardInHand = p.hand[idx];
      const def = CARD_BY_ID[cardInHand.id];
      let pre = {};
      if (['shixi', 'gukeshi', 'dawufengsuo', 'shiguanchenmian', 'bagongtinggong', 'huike', 'jixiejianxiu'].includes(def.id)) {
        pre = await this.preSelectPlayCard(p, cardInHand, def);
        if (!pre) return;
      }
      const steamCost = Number(legal.steamCost) || 0;
      if (steamCost > 0 && p.resource < steamCost) throw new GameError('蒸汽不足，无法使用这次额外攻击');
      if (steamCost > 0) this.loseResource(p, steamCost, '蒸汽锻锤');
      if (p.flags.playLimitRemaining != null) p.flags.playLimitRemaining = Math.max(0, Number(p.flags.playLimitRemaining) - 1);
      const card = p.hand.splice(idx, 1)[0];
      if (pre.discardCostUid) {
        const costCard = this.takeOwnCard(p, pre.discardCostUid);
        if (!costCard) throw new GameError('额外弃置的牌不存在');
        this.addLog('play', `${p.name} 为【${def.name}】额外弃置了【${CARD_BY_ID[costCard.id] ? CARD_BY_ID[costCard.id].name : '牌'}】`, { actorId: p.id, cardId: def.id, discardedCardId: costCard.id });
        this.discardCard(p, costCard);
        if (!this.ended) await this.triggerHuixiang(p, def.name);
        if (this.ended) return;
      }
      await this.useCardInstance(p, card, legal.targets ? action.targetId : null, { steamCost, preselectedCardUid: pre.preselectedCardUid, jixieTargetUid: pre.jixieTargetUid });
      return;
    }
    if (action.type === 'useSkill') await this.executeSkill(p, legal, action);
  }

  async executeSkill(p, legal, action) {
    const target = action.targetId ? this.getPlayer(action.targetId) : null;
    let costCard = null;
    if (legal.costCards) {
      const idx = p.hand.findIndex(c => c.uid === action.costCardUid);
      if (idx < 0) throw new GameError('手牌不存在');
      costCard = p.hand.splice(idx, 1)[0];
    }
    const skillId = legal.skillId;
    const mode = legal.mode || 'default';
    if (skillId === 'xuanzu') {
      if (p.civ !== 'cn' || this.getXuanzu(p) || p.resource < 2 || p.summons.length >= SUMMON_CAP || this.summonBlocked(p)) return;
      this.loseResource(p, 2, '玄枢阵盘');
      const summon = this.makeSummon(p, 'xuanzu');
      if (!summon) return;
      summon.signets = 0;
      p.stats.skillsUsed++;
      this.addLog('summon', `${p.name} 消耗 2 点机括，布设【玄枢阵盘】（耐久 ${summon.hp}/${summon.maxHp}）`, {
        actorId: p.id, skillId: 'xuanzu', summonId: summon.uid, summonType: 'xuanzu', summonAction: 'spawn'
      });
      return;
    }
    if (skillId === 'kaizhen') {
      const xuanzu = this.getXuanzu(p);
      if (!xuanzu || p.flags.xuanzuOpened || p.resource < 1 || (Number(xuanzu.signets) || 0) < 1 || !['fengshi', 'xuanjia', 'qimen'].includes(mode)) return;
      p.flags.xuanzuOpened = true;
      this.loseResource(p, 1, '玄枢·开阵');
      xuanzu.signets = Math.max(0, (Number(xuanzu.signets) || 1) - 1);
      const stanceName = mode === 'fengshi' ? '锋矢阵' : (mode === 'xuanjia' ? '玄甲阵' : '奇门阵');
      if (mode === 'fengshi') p.flags.xuanzuFengshi = true;
      else if (mode === 'xuanjia') p.flags.xuanzuReflect = true;
      else p.flags.xuanzuQimen = true;
      p.stats.skillsUsed++;
      this.addLog('skill', `${p.name} 消耗 1 点机括与 1 枚阵纹，开【${stanceName}】（剩余阵纹 ${xuanzu.signets}/${XUANZU_SIGNET_CAP}）`, { actorId: p.id, skillId: 'kaizhen', mode, signets: xuanzu.signets });
      if (mode === 'xuanjia') await this.gainArmor(p, 1, '玄枢·玄甲阵');
      return;
    }
    if (skillId === 'sinan') {
      p.skillUsed.sinan = true;
      this.addLog('skill', `${p.name} 发动了【司南】`, { actorId: p.id, skillId: 'sinan' });
      await this.doForetell(p, 3, '司南');
      return;
    }
    if (skillId === 'diaobing') {
      p.skillUsed.diaobing = true; p.stats.skillsUsed++;
      this.addLog('skill', `${p.name} 发动【调兵】，将一张手牌交给 ${target.name}`, { actorId: p.id, skillId: 'diaobing', targetId: target.id });
      target.hand.push(costCard);
      this.notify();
      await this.promptForcedAttack(target, p, '调兵');
      return;
    }
    if (skillId === 'dujun') {
      p.skillUsed.dujun = true; p.stats.skillsUsed++;
      this.addLog('skill', `${p.name} 发动【督军】，失去 1 点体力，令 ${target.name} 立即使用攻击牌`, { actorId: p.id, skillId: 'dujun', targetId: target.id });
      await this.loseHp(p, 1, '督军');
      if (!this.ended) await this.promptForcedAttack(target, p, '督军');
      return;
    }
    if (skillId === 'chongzhen') {
      p.skillUsed.chongzhen = true; p.stats.skillsUsed++;
      this.loseResource(p, 1, '冲阵');
      this.addBuff(p, { stat: 'attackRange', value: 2, expireSeat: p.seat, label: '冲阵' });
      this.addLog('skill', `${p.name} 发动【冲阵】，本回合攻击距离 +2`, { actorId: p.id, skillId: 'chongzhen' });
      return;
    }
    if (skillId === 'buzhen') {
      p.skillUsed.buzhen = true; p.stats.skillsUsed++;
      this.discardCard(p, costCard);
      this.addBuff(target, { stat: 'defenseRange', value: 1, expireSeat: p.seat, label: '布阵' });
      this.drawCards(target, 1, '布阵');
      this.addLog('skill', `${p.name} 发动【布阵】，令 ${target.name} 的防御距离 +1 且摸 1 张牌`, { actorId: p.id, skillId: 'buzhen', targetId: target.id });
      return;
    }
    if (skillId === 'mingyin') {
      p.skillUsed.mingyin = true; p.stats.skillsUsed++;
      if (mode === 'summon') {
        this.loseResource(p, 2, '冥引');
        this.addLog('skill', `${p.name} 发动【冥引】· 召唤木乃伊`, { actorId: p.id, skillId: 'mingyin' });
        this.summonMummies(p, 1, '冥引');
      } else {
        this.addLog('skill', `${p.name} 发动【冥引】· 献祭木乃伊`, { actorId: p.id, skillId: 'mingyin' });
        if (this.sacrificeMummy(p, '冥引')) this.drawCards(p, 1, '冥引');
      }
      return;
    }
    if (skillId === 'nile') {
      p.skillUsed.nile = true; p.stats.skillsUsed++;
      this.loseResource(p, 3, '尼罗统御');
      this.addLog('skill', `${p.name} 发动【尼罗统御】，召唤木乃伊`, { actorId: p.id, skillId: 'nile' });
      this.summonMummies(p, 2, '尼罗统御');
      return;
    }
    if (skillId === 'jingsi') {
      p.skillUsed.jingsi = true; p.stats.skillsUsed++;
      this.loseResource(p, 1, '净祀');
      const removed = this.removeNegatives(target);
      this.addLog('skill', `${p.name} 发动【净祀】，为 ${target.name} 移除 ${removed} 个负面效果`, { actorId: p.id, skillId: 'jingsi', targetId: target.id, amount: removed });
      return;
    }
    if (skillId === 'chongzhi') {
      p.skillUsed.chongzhi = true; p.stats.skillsUsed++;
      this.loseResource(p, 1, '重制');
      const candidates = p.discard.filter(c => CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'trick' && c.resolved);
      if (!candidates.length) {
        this.addLog('info', `${p.name} 的弃牌堆里没有可重制的计谋牌`, { actorId: p.id, skillId: 'chongzhi' });
        return;
      }
      const options = candidates.map(c => ({ value: c.uid, label: `【${CARD_BY_ID[c.id].name}】` }));
      const choice = await this.askChoice(p, 'chongzhi', '重制', '选择一张已经结算完毕的计谋牌，放回手牌。', options);
      if (this.ended || !p.alive) return;
      const idx = p.discard.findIndex(c => c.uid === choice);
      if (idx < 0) return;
      const card = p.discard.splice(idx, 1)[0];
      card.resolved = false;
      p.hand.push(card);
      this.addLog('skill', `${p.name} 发动【重制】：将【${CARD_BY_ID[card.id].name}】放回手牌`, { actorId: p.id, skillId: 'chongzhi', cardId: card.id });
      return;
    }
    if (skillId === 'gugong') {
      p.skillUsed.gugong = true; p.stats.skillsUsed++;
      this.loseResource(p, 1, '雇工调度');
      this.addLog('skill', `${p.name} 发动【雇工调度】，消耗 1 点蒸汽，将【${CARD_BY_ID[costCard.id].name}】交给 ${target.name}`, { actorId: p.id, skillId: 'gugong', targetId: target.id, cardId: costCard.id });
      target.hand.push(costCard);
      this.notify();
      const victimIds = new Set();
      for (const c of target.hand) {
        const d = CARD_BY_ID[c.id];
        if (!d || d.kind !== 'attack') continue;
        for (const t of this.getAttackTargets(target, c.id)) {
          if (!t || t.isSummon || !t.alive) continue;
          victimIds.add(t.id);
        }
      }
      if (!victimIds.size) {
        this.addLog('info', `${target.name} 手中没有可对玩家使用的攻击牌，【雇工调度】的立即攻击未能生效`, { actorId: target.id, skillId: 'gugong' });
        return;
      }
      const victimOptions = [...victimIds].map(id => {
        const t = this.getPlayer(id);
        return { value: t.id, label: `${t.name}（${Math.max(0, t.hp)}/${t.maxHp}）` };
      });
      const victimId = await this.askChoice(p, 'gugongTarget', '雇工调度', `选择 1 名要打击的角色；${target.name} 可以立即使用 1 张攻击牌攻击该角色。`, victimOptions, { targetId: target.id });
      if (this.ended || !p.alive) return;
      const victim = this.getPlayer(victimId);
      if (!victim || !victim.alive || !victimIds.has(victim.id)) return;
      this.addLog('info', `${p.name} 的【雇工调度】选择打击 ${victim.name}`, { actorId: p.id, skillId: 'gugong', targetId: victim.id });
      await this.promptForcedAttack(target, p, '雇工调度', victim.id);
      return;
    }
    if (skillId === 'zhengqi') {
      p.skillUsed.zhengqi = true; p.stats.skillsUsed++;
      this.loseResource(p, 1, '蒸汽冲锋');
      p.flags.zhengqiArmed = true;
      p.flags.zhengqiTriggered = false;
      this.addLog('skill', `${p.name} 发动【蒸汽冲锋】：本回合第一张攻击牌造成伤害后，可以再追加一次攻击`, { actorId: p.id, skillId: 'zhengqi' });
      return;
    }
    if (skillId === 'steamSummon') {
      if (p.resource < 2 || p.summons.length >= SUMMON_CAP || this.summonBlocked(p)) {
        this.addLog('info', `${p.name} 当前无法发动【蒸汽召唤机械】`, { actorId: p.id, skillId: 'steamSummon' });
        return;
      }
      this.loseResource(p, 2, '蒸汽召唤机械');
      p.stats.skillsUsed++;
      const options = ['ballista', 'ironcart', 'spinner'].map(type => {
        const def = SUMMONS[type];
        return { value: type, label: `${def.name}（体力 ${def.hp}）`, desc: def.desc };
      });
      const choice = await this.askChoice(p, 'summon', '蒸汽召唤机械', '选择要召唤的机械造物。', options, { summonCap: SUMMON_CAP });
      if (this.ended || !p.alive) return;
      if (!SUMMONS[choice]) return;
      const summon = this.summonMachine(p, choice, '蒸汽召唤机械');
      if (!summon) {
        this.addLog('info', `${p.name} 的【蒸汽召唤机械】未能生成造物`, { actorId: p.id, skillId: 'steamSummon' });
      }
      return;
    }
    if (skillId === 'chenzhu') {
      p.skillUsed.chenzhu = true;
      const max = Math.min(p.tideMarks, Math.max(0, p.maxHp - p.hp));
      if (max <= 0) return;
      const options = Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: `移除 ${i + 1} 枚汐痕，回复 ${i + 1} 点体力` }));
      options.push({ value: 'skip', label: '不发动' });
      const choice = await this.askChoice(p, 'chenzhu', '沉驻', '移除任意数量汐痕，等量回复体力。', options);
      if (this.ended || !p.alive) return;
      if (choice === 'skip') return;
      const n = Math.max(0, Math.min(max, Number(choice) || 0));
      if (n <= 0) return;
      p.tideMarks -= n;
      this.heal(p, n, '沉驻');
      p.stats.skillsUsed++;
      this.addLog('skill', `${p.name} 发动【沉驻】，移除 ${n} 枚汐痕并回复体力（剩余汐痕 ${p.tideMarks}）`, { actorId: p.id, skillId: 'chenzhu', amount: n });
      return;
    }
    if (skillId === 'yinlang') {
      if (!target || target.id === p.id || !target.alive) return;
      p.skillUsed.yinlang = true;
      target.yinlangBy = p.id;
      p.stats.skillsUsed++;
      this.addLog('skill', `${p.name} 发动【引浪】，指定 ${target.name}：其下个摸牌阶段将由 ${p.name} 代为摸牌与分配`, { actorId: p.id, skillId: 'yinlang', targetId: target.id });
      return;
    }
    if (skillId === 'poxi') {
      if (!target || !target.alive || !target.hand.length) return;
      p.skillUsed.poxi = true;
      p.stats.skillsUsed++;
      const picked = await this.chooseCardFrom(target, target.hand, 'poxiCard', '破隙', `${p.name} 发动【破隙】：选择你的一张手牌，使其刻痕数量翻倍。`, { meta: { actorId: p.id, skillId: 'poxi' } });
      if (!picked || picked.skip || this.ended) return;
      const before = this.cardMarks(picked);
      if (before > 0) this.addMarks(picked, before, target, '破隙', { playBonus: false });
      this.addLog('skill', `${p.name} 发动【破隙】，令 ${target.name} 的【${CARD_BY_ID[picked.id].name}】刻痕数量翻倍（${before} → ${this.cardMarks(picked)}）`, { actorId: p.id, skillId: 'poxi', targetId: target.id, cardId: picked.id, marks: this.cardMarks(picked) });
      if (!this.ended && target.alive && this.timeIsFlow()) {
        this.drawCards(target, 1, '破隙');
        this.addLog('skill', `当前为【流时】：${target.name} 额外摸 1 张牌`, { actorId: p.id, skillId: 'poxi', targetId: target.id });
      }
      return;
    }
    if (skillId === 'dingke') {
      p.skillUsed.dingke = true;
      p.stats.skillsUsed++;
      this.toggleTimeState('定刻', p.id);
      const allies = this.alliesOf(p).filter(a => a.alive);
      for (const ally of allies) {
        if (this.ended) return;
        if (!ally.alive || !ally.hand.length) continue;
        const picked = await this.chooseCardFrom(ally, ally.hand, 'dingkeCard', '定刻', `全场时间已切换为【${this.timeLabel()}】。你可以选择一张手牌，获得 1 层刻痕。`, { allowSkip: true, skipLabel: '不选择', meta: { actorId: p.id, skillId: 'dingke' } });
        if (this.ended) return;
        if (picked && !picked.skip) this.addMarks(picked, 1, ally, '定刻', { playBonus: false });
      }
      return;
    }
    if (skillId === 'guirun') {
      if (!target || !target.alive) return;
      p.skillUsed.guirun = true;
      p.stats.skillsUsed++;
      const marked = this.markedCardsOf(target);
      if (!marked.length) return;
      const picked = await this.chooseCardFrom(target, marked, 'guirunCard', '归润', `${p.name} 发动【归润】：选择你的一张牌，将其上全部刻痕转化为等量护盾。`, { meta: { actorId: p.id, skillId: 'guirun' } });
      if (!picked || picked.skip || this.ended) return;
      const marks = this.cardMarks(picked);
      if (marks <= 0) return;
      picked.marks = 0;
      this.gainShield(target, Math.min(3, marks), '归润', { temporary: true });
      this.addLog('skill', `${p.name} 发动【归润】：${target.name} 的【${CARD_BY_ID[picked.id].name}】上 ${marks} 层刻痕转化为最多 3 点临时护盾`, { actorId: p.id, skillId: 'guirun', targetId: target.id, cardId: picked.id, amount: Math.min(3, marks) });
      return;
    }
    if (skillId === 'yishenranpai') {
      const picked = await this.chooseBurnCardsFromHand(p, 2, '以身燃牌', { allowSkip: true, cardId: 'yishenranpai' });
      if (!picked.length || this.ended || !p.alive) return;
      p.skillUsed.yishenranpai = true;
      p.stats.skillsUsed++;
      await this.burnCards(p, picked, '以身燃牌');
      if (this.ended || !p.alive) return;
      const key = this.emberTurnKey();
      if (p.flags.emberAttackBonusTurnKey !== key) {
        p.flags.emberAttackBonusTurnKey = key;
        p.flags.emberAttackBonus = 0;
      }
      p.flags.emberAttackBonus = (Number(p.flags.emberAttackBonus) || 0) + picked.length;
      this.addLog('skill', `${p.name} 发动【以身燃牌】：焚烧 ${picked.length} 张手牌，本回合下一张攻击牌伤害 +${p.flags.emberAttackBonus}`, { actorId: p.id, skillId: 'yishenranpai', amount: picked.length });
      return;
    }
    if (skillId === 'huilu') {
      if (p.resource < 2 || !(p.burnPile || []).length) return;
      this.loseResource(p, 2, '回炉');
      p.stats.skillsUsed++;
      await this.retrieveFromBurnPile(p, '回炉');
      this.addLog('skill', `${p.name} 发动【回炉】：消耗 2 点余烬，从烬墟取回 1 张牌`, { actorId: p.id, skillId: 'huilu' });
      return;
    }
    if (skillId === 'ranmingji') {
      p.skillUsed.ranmingji = true;
      p.stats.skillsUsed++;
      await this.gainResource(p, 2, '燃命祭');
      this.addLog('skill', `${p.name} 发动【燃命祭】：获得 2 点余烬`, { actorId: p.id, skillId: 'ranmingji' });
      return;
    }
    throw new GameError('未知技能');
  }

  getForcedAttackOptions(p) {
    if (!p.alive || p.flags.cannotAttackThisTurn) return [];
    const options = [];
    for (const c of p.hand) {
      const def = CARD_BY_ID[c.id];
      if (!def || def.kind !== 'attack') continue;
      for (const t of this.getAttackTargets(p, c.id)) {
        options.push({ id: 'f' + options.length, cardUid: c.uid, cardId: c.id, targetId: t.id, label: `使用【${def.name}】→ ${t.name}` });
      }
    }
    return options;
  }

  async promptForcedAttack(target, source, reason, forcedTargetId = null) {
    if (this.ended || !target.alive) return;
    const allOptions = this.getForcedAttackOptions(target);
    const options = forcedTargetId ? allOptions.filter(o => o.targetId === forcedTargetId) : allOptions;
    if (!options.length) {
      const forcedName = forcedTargetId && this.getPlayer(forcedTargetId) ? this.getPlayer(forcedTargetId).name : '';
      this.addLog('info', `${target.name} 手中没有可用的攻击牌${forcedTargetId ? `可打击 ${forcedName}` : ''}，${reason}未能生效`, { actorId: target.id });
      return;
    }
    const forcedName = forcedTargetId && this.getPlayer(forcedTargetId) ? this.getPlayer(forcedTargetId).name : '';
    const resp = await this.ask(target, {
      kind: 'forcedAttack', title: `【${reason}】`,
      text: forcedTargetId ? `${source.name} 令你立即使用 1 张攻击牌打击 ${forcedName}，是否执行？` : `${source.name} 令你立即使用 1 张攻击牌，是否执行？`,
      options: options.map(o => ({ ...o }))
    });
    if (this.ended || !target.alive) return;
    if (!resp || resp.type !== 'forcedAttack') {
      this.addLog('info', `${target.name} 放弃了这次出牌机会`, { actorId: target.id });
      return;
    }
    const opt = options.find(o => o.id === resp.option);
    if (!opt) return;
    const idx = target.hand.findIndex(c => c.uid === opt.cardUid);
    if (idx < 0) return;
    const victim = this.getTargetEntity(opt.targetId);
    if (!victim || (this.isSummon(victim) ? !this.summonAlive(victim) : !victim.alive)) return;
    const card = target.hand.splice(idx, 1)[0];
    const def = CARD_BY_ID[card.id];
    this.applyPlayMarkEffects(target, card, def);
    this.addLog('play', `${target.name} 响应【${reason}】，对 ${victim.name} 使用【${def.name}】`, { actorId: target.id, cardId: def.id, targetId: victim.id, kind: def.kind });
    const firstCardThisTurn = (target.cardsUsedThisTurn || 0) === 0;
    this.noteCardUsed(target);
    await this.resolveAttack(target, def, card, victim, { forced: true, countAttackUse: false, firstCardThisTurn });
    if (!this.ended) await this.triggerChronoMarkDamage(target, card, def);
    this.discardCard(target, card);
    this.maybeLiushuixian(target, def.name);
  }

  // ------------------------------ using cards ------------------------------
  async applyShengyi(user, def) {
    if (!(def.kind === 'heal' || def.kind === 'resource')) return;
    if (this.hasSkill(user, 'shengyi') && user.alive && !this.ended) {
      if (user.flags.shengyiTurnKey === this.round + ':' + this.turnSeat) return;
      user.flags.shengyiTurnKey = this.round + ':' + this.turnSeat;
      await this.gainResource(user, 1, '圣仪');
      this.drawCards(user, 1, '圣仪');
    }
  }

  // ------------------------------ 通用牌：万物不侵 ------------------------------
  negateResponderOrder(fromSeat) {
    const n = this.players.length;
    const out = [];
    for (let step = 0; step < n; step++) {
      const seat = ((fromSeat + this.direction * step) % n + n) % n;
      const p = this.playerBySeat(seat);
      if (p && p.alive) out.push(p);
    }
    return out;
  }

  // 返回 true 表示原牌的效果被抵消。每次【万物不侵】都会反转当前连锁结果。
  async maybeWanwubuqin(user, cardInst, def, target) {
    if (this.ended || !user || !def || !NEGATE_KINDS.has(def.kind)) return false;
    const order = this.negateResponderOrder(user.seat);
    let canceled = false;
    let chain = 0;
    while (!this.ended) {
      let playedThisPass = false;
      for (const responder of order) {
        if (this.ended) return canceled;
        if (!responder.alive) continue;
        // 第一轮不让原使用者抵消自己刚打出的牌；连锁开始后可以反制。
        if (!canceled && responder.id === user.id) continue;
        if (!responder.hand.some(c => c.id === NEGATE_CARD_ID)) continue;
        const meta = {
          cardId: def.id, cardName: def.name,
          sourceId: user.id, sourceName: user.name,
          targetId: target ? target.id : null, targetName: target ? target.name : null,
          canceled
        };
        const options = [
          { value: 'play', label: canceled ? '使用【万物不侵】反制' : '使用【万物不侵】抵消' },
          { value: 'skip', label: '不使用' }
        ];
        const text = canceled
          ? `【${def.name}】当前已被抵消。是否使用【万物不侵】反制上一张【万物不侵】，让【${def.name}】恢复结算？`
          : `${user.name} 使用了【${def.name}】。是否使用【万物不侵】抵消它？`;
        const reply = await this.askChoice(responder, 'wanwu', '万物不侵', text, options, meta);
        if (this.ended) return canceled;
        if (!reply || reply !== 'play') continue;
        const idx = responder.hand.findIndex(c => c.id === NEGATE_CARD_ID);
        if (idx < 0) continue;
        const card = responder.hand.splice(idx, 1)[0];
        this.noteCardUsed(responder);
        this.addLog('play', `${responder.name} 打出【万物不侵】，${canceled ? '反制了上一张【万物不侵】' : `抵消【${def.name}】`}`, {
          actorId: responder.id, cardId: NEGATE_CARD_ID, negatedCardId: def.id, sourceId: user.id, chain: chain + 1
        });
        this.discardCard(responder, card);
        canceled = !canceled;
        chain++;
        playedThisPass = true;
      }
      if (!playedThisPass) break;
    }
    if (chain > 0) {
      this.addLog('negate', canceled
        ? `${user.name} 的【${def.name}】被【万物不侵】抵消，效果未生效`
        : `【万物不侵】连锁结束，${user.name} 的【${def.name}】恢复结算`, {
        actorId: user.id, cardId: def.id, canceled, chain
      });
    }
    return canceled;
  }

  // 放汽门的“在封锁生效前”时机：在【大雾封锁】【沙幕封陵】【煤烟蔽日】【静滞牢笼】
  // 给目标加上限制之前，先给持有者一次消耗 1 蒸汽取消该次限制的机会。
  async maybePreemptWithFangqimen(p, sourceLabel, sourceCardId) {
    if (!p || !p.alive || p.resource < 1) return false;
    const handIdx = p.hand.findIndex(c => c.id === 'fangqimen');
    if (handIdx < 0) return false;
    const reply = await this.askChoice(p, 'fangqimenReply', '放汽门',
      `【${sourceLabel}】即将封锁你。是否消耗 1 点蒸汽打出【放汽门】，取消这次封锁并弃掉来源牌？`,
      [{ value: 'use', label: '消耗 1 点蒸汽，打出【放汽门】' }, { value: 'skip', label: '不用，承受封锁' }],
      { sourceCardId });
    if (this.ended || !p.alive || reply !== 'use') return false;
    const idx = p.hand.findIndex(c => c.id === 'fangqimen');
    if (idx < 0) return false;
    const card = p.hand.splice(idx, 1)[0];
    const def = CARD_BY_ID.fangqimen;
    this.noteCardUsed(p);
    this.applyPlayMarkEffects(p, card, def);
    this.loseResource(p, 1, '放汽门');
    const canceled = await this.maybeWanwubuqin(p, card, def, p);
    if (this.ended) return false;
    card.resolved = true;
    this.discardCard(p, card);
    if (canceled) return false;
    this.addLog('trick', `${p.name} 在【${sourceLabel}】生效前消耗 1 点蒸汽打出【放汽门】，取消封锁并弃掉来源牌`, {
      actorId: p.id, cardId: 'fangqimen', targetId: p.id, sourceCard: sourceCardId || null
    });
    await this.triggerChronoMarkDamage(p, card, def);
    return true;
  }

  async useCardInstance(user, cardInst, targetId, ctx = {}) {
    const previousBonus = this._markBonusCard || null;
    try {
      return await this._useCardInstance(user, cardInst, targetId, ctx);
    } finally {
      this._markBonusCard = previousBonus;
    }
  }

  async _useCardInstance(user, cardInst, targetId, ctx = {}) {
    const def = CARD_BY_ID[cardInst.id];
    if (!def) throw new Error('Unknown card ' + cardInst.id);
    const firstCardThisTurn = (user.cardsUsedThisTurn || 0) === 0;
    ctx = { ...ctx, firstCardThisTurn };
    this.applyPlayMarkEffects(user, cardInst, def);
    if (def.kind !== 'attack' && this.cardValueBonus(cardInst)) this._markBonusCard = cardInst;
    let target = targetId ? (def.kind === 'attack' ? this.getTargetEntity(targetId) : this.getPlayer(targetId)) : null;
    this.addLog('play', `${user.name} 使用了【${def.name}】${target ? ' → ' + target.name : ''}`, { actorId: user.id, cardId: def.id, targetId: targetId || null, kind: def.kind });
    this.noteCardUsed(user);
    if (def.kind === 'trick') {
      this.chargeXuanzu(user, 'trick');
      if (user.flags.xuanzuQimen) {
        delete user.flags.xuanzuQimen;
        await this.gainResource(user, 1, '奇门阵');
      }
    }
    if (def.kind === 'attack' && user.flags.xuanzuFengshi) {
      delete user.flags.xuanzuFengshi;
      ctx = { ...ctx, xuanzuFengshiBonus: true };
      this.addLog('skill', `${user.name} 的【玄枢·锋矢阵】生效：本张攻击牌伤害 +1、攻击距离 +1`, { actorId: user.id, skillId: 'xuanzu' });
    }
    if (this.tutorial && !user.isAI) {
      this.tutorial.steps.play = true;
      if (def.kind === 'attack') this.tutorial.steps.attack = true;
      if (def.kind === 'resource') this.tutorial.steps.resource = true;
      if (def.kind === 'heal') this.tutorial.steps.heal = true;
    }
    if (def.kind === 'trick' && target && target.alive && target.id !== user.id && target.hand.some(c => c.id === 'taijinizhuan')) {
      const use = await this.askChoice(target, 'taijiTrickUse', '太极逆转', `${user.name} 对你使用【${def.name}】。是否打出【太极逆转】抵消它并将其目标转移给另一名角色？`, [
        { value: 'use', label: '使用【太极逆转】，转移目标' },
        { value: 'skip', label: '不使用' }
      ], { sourceId: user.id, cardId: def.id });
      if (this.ended) return;
      if (use === 'use') {
        const idx = target.hand.findIndex(c => c.id === 'taijinizhuan');
        if (idx >= 0) {
          const taijiCard = target.hand.splice(idx, 1)[0];
          this.discardCard(target, taijiCard);
          const candidates = this.alivePlayers().filter(t => t.id !== target.id);
          if (candidates.length) {
            const chosen = await this.askChoice(target, 'taijiRedirect', '太极逆转', `选择将【${def.name}】转移给另一名角色。`, candidates.map(t => ({ value: t.id, label: t.name })), { sourceId: user.id, targetId: target.id, cardId: def.id });
            if (this.ended) return;
            const other = this.getPlayer(chosen);
            if (other && other.alive) {
              this.addLog('trick', `${target.name} 使用【太极逆转】，将【${def.name}】的目标转移给 ${other.name}`, { actorId: target.id, targetId: other.id, cardId: 'taijinizhuan' });
              target = other;
            }
          }
        }
      }
    }
    if (NEGATE_KINDS.has(def.kind)) {
      const canceled = await this.maybeWanwubuqin(user, cardInst, def, target);
      if (this.ended) return;
      if (canceled) {
        if (def.kind === 'trick') cardInst.resolved = true;
        this.discardCard(user, cardInst);
        return;
      }
    }
    if (def.kind === 'equip') {
      const old = user.equips[def.slot];
      if (old) this.discardCard(user, old);
      user.equips[def.slot] = cardInst;
      this.addLog('equip', `${user.name} 装备了【${def.name}】`, { actorId: user.id, cardId: def.id });
      if (def.id === 'yongshengshangguan' && !this.ended) await this.gainResource(user, 1, '永生圣棺');
      if (def.id === 'yunmeichexiang' && !this.ended) {
        const ym = await this.askChoice(user, 'yunmei', '运煤车厢', '二选一：选择【运煤车厢】生效的一项效果。', [
          { value: 'defense', label: '其他角色计算与你的距离时 +1' },
          { value: 'draw', label: '你的回合结束时摸 1 张牌' }
        ]);
        if (this.ended) return;
        cardInst.mode = ym === 'draw' ? 'draw' : 'defense';
        this.addLog('equip', `${user.name} 的【运煤车厢】选择了${cardInst.mode === 'draw' ? '回合结束摸 1 张牌' : '其他角色计算与其距离 +1'}`, { actorId: user.id, cardId: 'yunmeichexiang' });
      }
      if (!this.ended) await this.triggerChronoMarkDamage(user, cardInst, def);
      return;
    }
    if (def.kind === 'attack') {
      if (ctx.countAttackUse !== false) user.attackUsed++;
      if (this.hasSkill(user, 'guidao') && !user.flags.guidaoUsedTurn) {
        user.flags.guidaoUsedTurn = true;
        this.addLog('skill', `${user.name} 的【轨道延伸】在首次攻击后恢复`, { actorId: user.id, skillId: 'guidao' });
      }
      let extraTargets = [];
      if (!ctx.forced && !ctx.tridentSecond && !ctx.extraTargetActive) {
        const primaryId = target && !this.isSummon(target) ? target.id : null;
        const shengdongCandidates = this.getAttackTargets(user, def.id)
          .filter(t => !this.isSummon(t) && t.alive && t.id !== primaryId);
        const sdIndex = user.hand.findIndex(c => c.id === 'shengdongjixi');
        if (sdIndex >= 0 && shengdongCandidates.length && !this.trickLocked(user) && !this.basicOnlyActive()) {
          const useShengdong = await this.askChoice(user, 'shengdongUse', '声东击西',
            '是否同时使用【声东击西】，让本次攻击额外指定一名目标？',
            [{ value: 'use', label: '使用【声东击西】' }, { value: 'skip', label: '不使用' }],
            { cardId: def.id, targetId: primaryId });
          if (this.ended || !user.alive) return;
          if (useShengdong === 'use') {
            const sd = user.hand.splice(sdIndex, 1)[0];
            const sdDef = CARD_BY_ID[sd.id];
            this.applyPlayMarkEffects(user, sd, sdDef);
            this.noteCardUsed(user);
            this.addLog('play', `${user.name} 同时使用了【声东击西】`, { actorId: user.id, cardId: 'shengdongjixi', targetId: primaryId });
            const canceled = await this.maybeWanwubuqin(user, sd, sdDef, target && !this.isSummon(target) ? target : null);
            if (this.ended || !user.alive) return;
            if (!canceled) {
              const options = shengdongCandidates.map(t => ({ value: t.id, label: `额外目标：${t.name}（距离 ${this.distance(user, t)}）` }));
              options.push({ value: 'skip', label: '不额外指定' });
              const extra = await this.askChoice(user, 'shengdongTarget', '声东击西',
                '选择本次攻击额外指定的 1 名目标；该目标可以弃 1 张手牌，令此次攻击对其无效。',
                options, { cardId: def.id });
              if (this.ended || !user.alive) return;
              if (extra !== 'skip') {
                const t = this.getPlayer(extra);
                if (t && t.alive) {
                  extraTargets.push({ target: t, shengdong: true });
                  this.addLog('trick', `${user.name} 的【声东击西】追加目标 ${t.name}`, { actorId: user.id, targetId: t.id, cardId: 'shengdongjixi' });
                }
              }
            }
            sd.resolved = true;
            this.discardCard(user, sd);
            if (this.ended || !user.alive) return;
          }
        }
      }
      if (user.equips.weapon && user.equips.weapon.id === 'sanchaji' && !user.flags.tridentUsed && !ctx.tridentSecond && !ctx.forced) {
        const primaryId = target && !this.isSummon(target) ? target.id : null;
        const taken = new Set(extraTargets.map(x => x.target.id));
        const candidates = this.getAttackTargets(user, def.id)
          .filter(t => !this.isSummon(t) && t.alive && t.id !== primaryId && !taken.has(t.id));
        if (candidates.length) {
          const options = candidates.map(t => ({ value: t.id, label: `追加目标：${t.name}（距离 ${this.distance(user, t)}）` }));
          options.push({ value: 'skip', label: '只攻击当前目标' });
          const extra = await this.askChoice(user, 'trident', '三叉戟·破浪', '是否再指定 1 名攻击距离内的其他敌人，使用同一张【杀】同时攻击？', options, { cardId: def.id });
          if (this.ended || !user.alive) return;
          if (extra !== 'skip') {
            const t = this.getPlayer(extra);
            if (t && t.alive) {
              extraTargets.push({ target: t, shengdong: false });
              user.flags.tridentUsed = true;
              this.addLog('equip', `${user.name} 的【三叉戟·破浪】追加攻击目标 ${t.name}`, { actorId: user.id, targetId: t.id, cardId: 'sanchaji' });
            }
          }
        }
      }
      // 圣驼坐骑：每次普通使用攻击牌时，可弃 1 张牌（手牌或装备），再额外选择 1 个目标。
      if (user.equips.mount && user.equips.mount.id === 'shengtuo' && !ctx.tridentSecond && !ctx.forced) {
        const primaryId = target && !this.isSummon(target) ? target.id : null;
        const taken = new Set(extraTargets.map(x => x.target.id));
        const candidates = this.getAttackTargets(user, def.id)
          .filter(t => !this.isSummon(t) && t.alive && t.id !== primaryId && !taken.has(t.id));
        if (candidates.length && this.cardsOfPlayer(user, true).length) {
          const useCamel = await this.askChoice(user, 'shengtuoUse', '圣驼坐骑',
            '是否弃置 1 张牌，令本次攻击额外指定 1 个目标？',
            [{ value: 'use', label: '弃 1 张牌并追加目标' }, { value: 'skip', label: '不发动' }],
            { cardId: def.id });
          if (this.ended || !user.alive) return;
          if (useCamel === 'use') {
            const pool = this.cardsOfPlayer(user, true);
            if (pool.length) {
              const paid = await this.chooseCardFrom(user, pool, 'shengtuoCost', '圣驼坐骑',
                '选择弃置 1 张牌，以额外指定 1 个攻击目标。', { ascending: true });
              if (this.ended || !user.alive) return;
              if (paid && !paid.skip && !paid.back) {
                const costCard = this.takeOwnCard(user, paid.uid);
                if (costCard) {
                  const paidName = CARD_BY_ID[costCard.id] ? CARD_BY_ID[costCard.id].name : '牌';
                  this.addLog('equip', `${user.name} 的【圣驼坐骑】弃置了【${paidName}】`, { actorId: user.id, cardId: 'shengtuo', discardedCardId: costCard.id });
                  this.discardCard(user, costCard);
                  if (!this.ended) await this.triggerHuixiang(user, '圣驼坐骑');
                  if (this.ended || !user.alive) return;
                  const targetIds = this.getAttackTargets(user, def.id)
                    .filter(t => !this.isSummon(t) && t.alive && t.id !== primaryId && !taken.has(t.id) && t.id !== user.id);
                  if (targetIds.length) {
                    const options = targetIds.map(t => ({ value: t.id, label: `额外目标：${t.name}（距离 ${this.distance(user, t)}）` }));
                    options.push({ value: 'skip', label: '不额外指定' });
                    const extra = await this.askChoice(user, 'shengtuoTarget', '圣驼坐骑',
                      '选择本次攻击额外指定的 1 名目标。', options, { cardId: def.id });
                    if (this.ended || !user.alive) return;
                    if (extra !== 'skip') {
                      const t = this.getPlayer(extra);
                      if (t && t.alive) {
                        extraTargets.push({ target: t, shengdong: false });
                        this.addLog('equip', `${user.name} 的【圣驼坐骑】追加攻击目标 ${t.name}`, { actorId: user.id, targetId: t.id, cardId: 'shengtuo' });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      await this.resolveAttack(user, def, cardInst, target, ctx);
      for (const item of extraTargets) {
        if (this.ended) break;
        const t = item.target;
        if (!t.alive) continue;
        await this.resolveAttack(user, def, cardInst, t, { ...ctx, tridentSecond: true, countAttackUse: false, shengdongExtra: item.shengdong });
      }
      if (!this.ended) await this.triggerChronoMarkDamage(user, cardInst, def);
      this.discardCard(user, cardInst);
      this.maybeLiushuixian(user, def.name);
      return;
    }
    let placed = false;
    switch (def.id) {
      case 'qingxinling': {
        if (!user.delayed.length) break;
        const choices = user.delayed.slice().sort((a, b) => (HARMFUL_DELAYED_IDS.has(b.id) ? 1 : 0) - (HARMFUL_DELAYED_IDS.has(a.id) ? 1 : 0));
        let chosen = choices[0];
        if (choices.length > 1) {
          const picked = await this.askChoice(user, 'qingxinlingPick', '清心令', '选择弃置自己判定区的 1 张延时计谋牌（该牌不结算）。', choices.map(d => ({ value: d.uid, label: '【' + (CARD_BY_ID[d.id] ? CARD_BY_ID[d.id].name : d.id) + '】' })));
          if (this.ended) break;
          chosen = choices.find(d => d.uid === picked) || null;
        }
        if (!chosen) break;
        const didx = user.delayed.findIndex(d => d.uid === chosen.uid);
        if (didx < 0) break;
        user.delayed.splice(didx, 1);
        if (!chosen.ephemeral) {
          const owner = this.getPlayer(chosen.ownerId) || user;
          this.discardCard(owner, chosen.card ? { ...chosen.card, resolved: true } : { uid: chosen.uid, id: chosen.id, resolved: true });
        }
        this.loseResource(user, 1, '清心令');
        this.addLog('trick', `${user.name} 使用【清心令】：弃置判定区【${CARD_BY_ID[chosen.id] ? CARD_BY_ID[chosen.id].name : chosen.id}】，该牌不结算`, { actorId: user.id, cardId: 'qingxinling', targetId: user.id, removedCardId: chosen.id });
        break;
      }
      case 'jingzuixiang': {
        if (!target || !target.alive) break;
        const options = this.bodyNegativeOptions(target);
        if (!options.length) break;
        let chosen = options[0];
        if (options.length > 1) {
          const picked = await this.askChoice(user, 'jingzuixiangPick', '净罪香', `选择移除 ${target.name} 的 1 个负面状态。`, options.map((o, i) => ({ value: String(i), label: o.label })), { targetId: target.id });
          if (this.ended) break;
          chosen = options[Number(picked)] || options[0];
        }
        this.loseResource(user, 1, '净罪香');
        this.removeNegativeOption(target, chosen);
        this.addLog('trick', `${user.name} 使用【净罪香】，为 ${target.name} 移除了【${chosen.label}】`, { actorId: user.id, targetId: target.id, cardId: 'jingzuixiang' });
        break;
      }
      case 'fangqimen': {
        const options = this.blockOptions(user);
        if (!options.length) break;
        let chosen = options[0];
        if (options.length > 1) {
          const picked = await this.askChoice(user, 'fangqimenPick', '放汽门', '选择取消自己身上的 1 个封锁效果。', options.map((o, i) => ({ value: String(i), label: o.label })));
          if (this.ended) break;
          chosen = options[Number(picked)] || options[0];
        }
        this.loseResource(user, 1, '放汽门');
        this.removeNegativeOption(user, chosen);
        this.addLog('trick', `${user.name} 使用【放汽门】：消耗 1 点蒸汽，取消【${chosen.label}】${chosen.sourceCard ? '并弃掉来源牌' : ''}`, { actorId: user.id, cardId: 'fangqimen', targetId: user.id, removedEffect: chosen.label, sourceCard: chosen.sourceCard || null });
        break;
      }
      case 'tuichaoqingsha': {
        const options = this.selfNegativeOptions(user);
        if (!options.length) break;
        let chosen = options[0];
        if (options.length > 1) {
          const picked = await this.askChoice(user, 'tuichaoqingshaPick', '退潮清沙', '选择移除自己的 1 个负面状态。', options.map((o, i) => ({ value: String(i), label: o.label })));
          if (this.ended) break;
          chosen = options[Number(picked)] || options[0];
        }
        user.tideMarks = Math.max(0, (Number(user.tideMarks) || 0) - 1);
        this.removeNegativeOption(user, chosen);
        this.addLog('trick', `${user.name} 使用【退潮清沙】：消耗 1 枚汐痕，移除【${chosen.label}】${chosen.value.startsWith('delayed:') ? '，并弃掉来源牌' : ''}`, { actorId: user.id, cardId: 'tuichaoqingsha', targetId: user.id, removedEffect: chosen.label, sourceCard: chosen.sourceCard || null });
        break;
      }
      case 'huike': {
        const options = this.sealOptions(user);
        if (!options.length) break;
        let chosen = options[0];
        if (options.length > 1) {
          const picked = await this.askChoice(user, 'huikePick', '回刻', '选择取消自己身上的 1 个封印效果。', options.map((o, i) => ({ value: String(i), label: o.label })));
          if (this.ended) break;
          chosen = options[Number(picked)] || options[0];
        }
        this.removeNegativeOption(user, chosen);
        this.addLog('trick', `${user.name} 使用【回刻】：弃掉带刻痕的手牌，取消【${chosen.label}】${chosen.sourceCard ? '并弃掉来源牌' : ''}`, { actorId: user.id, cardId: 'huike', targetId: user.id, removedEffect: chosen.label, sourceCard: chosen.sourceCard || null });
        break;
      }
      case 'taijibu': {
        const bonus = 2 + (user.armor > 0 ? 1 : 0);
        this.gainArmor(user, bonus, '太极步');
        break;
      }
      case 'shennongdan': {
        this.applyShennongdan(user);
        break;
      }
      case 'yongshengdao': {
        if (user.resource < 1) {
          this.addLog('blocked', `${user.name} 没有祭祀值，无法使用【永生祷】`, { actorId: user.id, cardId: 'yongshengdao' });
          break;
        }
        this.loseResource(user, 1, '永生祷');
        this.heal(user, 1, '永生祷');
        break;
      }
      case 'maizhoubuji': {
        if (target && target.alive) this.heal(target, 1, '麦粥补给');
        else if (user.alive) this.heal(user, 1, '麦粥补给');
        break;
      }
      case 'shiyu': {
        this.heal(user, 1, '时愈');
        break;
      }
      case 'shixi': {
        let picked = ctx.preselectedCardUid ? this.cardsOfPlayer(user, true).find(c => c.uid === ctx.preselectedCardUid) : null;
        if (!picked && !ctx.preselectedCardUid) {
          const choices = this.cardsOfPlayer(user, true);
          if (choices.length) picked = await this.chooseCardFrom(user, choices, 'shixiCard', '时息', '选择你的一张牌，使其获得 1 层刻痕。', { meta: { cardId: 'shixi' } });
        }
        if (picked && !picked.skip && !picked.back && !this.ended) {
          this.addMarks(picked, 1, user, '时息', { playBonus: true });
          this.addLog('mark', `${user.name} 的【时息】为【${CARD_BY_ID[picked.id] ? CARD_BY_ID[picked.id].name : '牌'}】留下 1 层刻痕`, { actorId: user.id, cardId: 'shixi', targetCardId: picked.id });
        }
        break;
      }
      case 'weiweijiuzhao': {
        await this.resolveWeiweiJiuzhao(user, target);
        break;
      }
      case 'taijinizhuan': {
        await this.effectTaijiSwap(user);
        break;
      }
      case 'jiedongfeng': {
        user.flags.jiedongfengTurnKey = `${this.round}:${this.turnSeat}`;
        user.delayed.push({ uid: cardInst.uid, id: 'jiedongfeng', ownerId: user.id, card: cardInst });
        ctx.placedInZone = true; placed = true;
        this.addLog('info', `${user.name} 将【借东风】部署于判定区`, { actorId: user.id, cardId: 'jiedongfeng' });
        break;
      }
      case 'wangji': {
        const spent = this.loseResource(user, 1, '亡祭反噬');
        const dmg = spent ? 1 : 0;
        ctx.wangjiDamage = dmg;
        if (dmg > 0) {
          this.addLog('info', `【亡祭反噬】以 1 点祭祀之力反击 ${target ? target.name : '敌人'}`, { actorId: user.id, targetId: target ? target.id : null, cardId: 'wangji', amount: dmg });
          if (target && target.alive) await this.dealDamage(user, target, 1, { cardId: 'wangji', sourceType: 'trick' });
        }
        break;
      }
      case 'shiguanchenmian': {
        if (target) {
          target.delayed.push({ uid: cardInst.uid, id: 'shiguanchenmian', ownerId: user.id, card: cardInst });
          ctx.placedInZone = true; placed = true;
          this.addLog('info', `${target.name} 的判定区被部署了【石棺沉眠】`, { actorId: user.id, targetId: target.id, cardId: 'shiguanchenmian' });
        }
        break;
      }
      case 'wangzhexingjun': {
        if (this.summonBlocked(user)) {
          this.addLog('blocked', `${user.name} 受到召唤封锁，【亡者行军】无法召唤`, { actorId: user.id, cardId: 'wangzhexingjun' });
          break;
        }
        if (user.minions.length > 0) {
          const sacrificed = this.sacrificeMummy(user, '亡者行军');
          if (sacrificed) {
            this.addLog('trick', `${user.name} 使用【亡者行军】：献祭 1 个木乃伊，召唤 2 个木乃伊`, { actorId: user.id, cardId: 'wangzhexingjun' });
            this.summonMummies(user, 2, '亡者行军');
          }
        } else if (user.resource >= 2) {
          this.loseResource(user, 2, '亡者行军');
          this.addLog('trick', `${user.name} 使用【亡者行军】：没有可献祭的木乃伊，消耗 2 点祭祀值召唤 1 个木乃伊`, { actorId: user.id, cardId: 'wangzhexingjun' });
          this.summonMummies(user, 1, '亡者行军');
        } else {
          this.addLog('info', `${user.name} 既没有可献祭的木乃伊，也没有 2 点祭祀值，【亡者行军】没有生效`, { actorId: user.id, cardId: 'wangzhexingjun' });
        }
        break;
      }
      case 'tianping': {
        if (target) {
          target.delayed.push({ uid: cardInst.uid, id: 'tianping', ownerId: user.id, card: cardInst });
          ctx.placedInZone = true; placed = true;
          this.addLog('info', `${target.name} 的判定区被部署了【天平裁决】`, { actorId: user.id, targetId: target.id, cardId: 'tianping' });
        }
        break;
      }
      case 'shamu': {
        for (const enemy of this.enemiesOf(user)) {
          if (await this.maybePreemptWithFangqimen(enemy, '沙幕封陵', 'shamu')) continue;
          this.addBuff(enemy, { stat: 'noSummon', value: 1, expireSeat: user.seat, label: '沙幕封陵', harmful: true, sourceCard: 'shamu' });
          this.addBuff(enemy, { stat: 'noGainResource', value: 1, expireSeat: user.seat, label: '沙幕封陵', harmful: true, sourceCard: 'shamu' });
        }
        this.addLog('debuff', `${user.name} 的【沙幕封陵】封锁了${this.mode === 'lord' ? '所有其他角色' : '所有敌人'}的召唤与祭祀获取`, { actorId: user.id, cardId: 'shamu' });
        break;
      }
      case 'liushuixian': {
        this.addBuff(user, { stat: 'liushuixianNext', value: 1, label: '流水线', sourceCard: 'liushuixian' });
        this.addLog('info', `${user.name} 使用【流水线】：下个回合开始时根据召唤物数量摸牌或获得蒸汽`, { actorId: user.id, cardId: 'liushuixian' });
        break;
      }
      case 'shenyuanhuixiang': {
        if (!target || !target.alive) break;
        const turns = this.tideIsLow() ? 2 : 1;
        this.addBuff(target, { stat: 'abyssEcho', value: turns, label: '深渊回响', harmful: true, undiscardable: true, sourceId: user.id, sourceCard: 'shenyuanhuixiang' });
        this.addLog('debuff', `${user.name} 对 ${target.name} 施加【深渊回响】（${turns} 个回合${turns > 1 ? '，退潮延长一轮' : ''}）`, { actorId: user.id, targetId: target.id, cardId: 'shenyuanhuixiang' });
        break;
      }
      case 'meiyanbiri': {
        for (const enemy of this.enemiesOf(user)) {
          if (await this.maybePreemptWithFangqimen(enemy, '煤烟蔽日', 'meiyanbiri')) continue;
          this.addBuff(enemy, { stat: 'noSummon', value: 1, expireSeat: user.seat, label: '煤烟蔽日', harmful: true, sourceCard: 'meiyanbiri' });
        }
        this.addLog('debuff', `${user.name} 使用【煤烟蔽日】：直到其下个回合开始，敌方角色不能召唤新单位`, { actorId: user.id, cardId: 'meiyanbiri' });
        break;
      }
      case 'jingzhilaolong': {
        if (!target || !target.alive) break;
        if (await this.maybePreemptWithFangqimen(target, '静滞牢笼', 'jingzhilaolong')) break;
        const limit = this.timeIsSeal() ? 2 : 3;
        const prior = Number(target.playLimitNext);
        target.playLimitNext = Number.isFinite(prior) && prior > 0 ? Math.min(prior, limit) : limit;
        target.playLimitSourceCard = 'jingzhilaolong';
        this.addLog('debuff', `${user.name} 的【静滞牢笼】指定 ${target.name}：下个出牌阶段最多使用 ${target.playLimitNext} 张牌${limit === 2 ? '（封时）' : ''}`, { actorId: user.id, targetId: target.id, cardId: 'jingzhilaolong' });
        break;
      }
      case 'kehenboli': {
        let candidates = this.markedCardsEverywhere();
        if (!candidates.length) {
          this.addLog('info', '场上没有带刻痕的牌，【刻痕剥离】没有生效', { actorId: user.id, cardId: 'kehenboli' });
          break;
        }
        candidates = candidates.slice().sort((a, b) => this.cardMarks(b.card) - this.cardMarks(a.card) || (a.owner.id === user.id ? 1 : 0) - (b.owner.id === user.id ? 1 : 0) || a.card.uid.localeCompare(b.card.uid));
        const options = candidates.map(({ owner, card }) => ({
          value: owner.id + '|' + card.uid,
          label: `${owner.name} · 【${CARD_BY_ID[card.id] ? CARD_BY_ID[card.id].name : '牌'}】 · 刻痕 ${this.cardMarks(card)} 层`
        }));
        const choice = await this.askChoice(user, 'kehenboli', '刻痕剥离', '选择一张牌，移除全部刻痕；每移除 2 层你摸 1 张牌。', options, { cardId: 'kehenboli' });
        if (this.ended || !user.alive) break;
        const picked = candidates.find(x => x.owner.id + '|' + x.card.uid === choice);
        if (!picked) break;
        const marks = this.cardMarks(picked.card);
        picked.card.marks = 0;
        const draw = Math.floor(marks / 2);
        this.addLog('trick', `${user.name} 使用【刻痕剥离】：移除 ${picked.owner.name} 的【${CARD_BY_ID[picked.card.id] ? CARD_BY_ID[picked.card.id].name : '牌'}】上 ${marks} 层刻痕${draw > 0 ? `，摸 ${draw} 张牌` : ''}`, { actorId: user.id, targetId: picked.owner.id, cardId: 'kehenboli', amount: marks });
        if (draw > 0) this.drawCards(user, draw, '刻痕剥离');
        break;
      }
      case 'fanjianji': {
        if (!target || !target.alive) break;
        const secondChoices = this.alivePlayers().filter(t => t.id !== target.id);
        if (!secondChoices.length) break;
        let second = null;
        if (secondChoices.length === 1) second = secondChoices[0];
        else {
          const chosenId = await this.askChoice(user, 'fanjianTarget', '反间计', `选择与 ${target.name} 配对的另一名角色。`,
            secondChoices.map(t => ({ value: t.id, label: t.name })), { cardId: 'fanjianji', firstTargetId: target.id });
          if (this.ended || !user.alive) break;
          second = this.getPlayer(chosenId);
        }
        if (!second || !second.alive) break;
        const pair = [target, second];
        this.addLog('trick', `${user.name} 使用【反间计】，指定 ${target.name} 与 ${second.name}`, { actorId: user.id, cardId: 'fanjianji', targetId: target.id, target2Id: second.id });
        for (let i = 0; i < pair.length; i++) {
          if (this.ended) break;
          const actor = pair[i], other = pair[1 - i];
          if (!actor.alive) continue;
          let mode = 'damage';
          if (actor.hand.length > 0 && other.alive) {
            mode = await this.askChoice(actor, 'fanjian', '反间计', `${user.name} 的【反间计】：选择把 1 张手牌交给 ${other.name}，或受到 1 点伤害。`, [
              { value: 'give', label: '把 1 张手牌交给对方' },
              { value: 'damage', label: '受到 1 点伤害' }
            ], { sourceId: user.id, targetId: other.id, cardId: 'fanjianji' });
            if (this.ended) break;
            if (!actor.alive) continue;
          }
          if (mode === 'give' && actor.hand.length > 0 && other.alive) {
            const picked = await this.chooseCardFrom(actor, actor.hand, 'fanjianCard', '反间计', `选择 1 张手牌交给 ${other.name}。`, { meta: { actorId: user.id, cardId: 'fanjianji', targetId: other.id } });
            if (this.ended) break;
            if (picked && !picked.skip && !picked.back) {
              const idx = actor.hand.findIndex(c => c.uid === picked.uid);
              if (idx >= 0) {
                const card = actor.hand.splice(idx, 1)[0];
                other.hand.push(card);
                this.addLog('trick', `${actor.name} 面对【反间计】把【${CARD_BY_ID[card.id] ? CARD_BY_ID[card.id].name : '手牌'}】交给了 ${other.name}`, { actorId: actor.id, targetId: other.id, cardId: 'fanjianji' });
                continue;
              }
            }
          }
          this.addLog('trick', `${actor.name} 面对【反间计】选择受到 1 点伤害`, { actorId: actor.id, targetId: actor.id, cardId: 'fanjianji' });
          await this.dealDamage(user, actor, 1, { cardId: 'fanjianji', sourceType: 'trick' });
        }
        break;
      }
      case 'bagongtinggong': {
        if (target && target.alive) {
          if (target.hand.length >= 2) {
            const choice = await this.askChoice(target, 'bagong', '罢工停工', '选择一项：弃置 2 张手牌，或受到 1 点伤害。', [
              { value: 'discard', label: '弃置 2 张手牌' }, { value: 'damage', label: '受到 1 点伤害' }
            ], { sourceId: user.id });
            if (this.ended || !target.alive) break;
            if (choice === 'discard') {
              await this.promptDiscardFor(target, 2, '罢工停工', '弃置 2 张手牌。');
            } else {
              await this.dealDamage(user, target, 1, { cardId: 'bagongtinggong', sourceType: 'trick' });
            }
          } else {
            this.addLog('info', `${target.name} 手牌不足 2 张，【罢工停工】改为造成 1 点伤害`, { actorId: user.id, targetId: target.id, cardId: 'bagongtinggong' });
            await this.dealDamage(user, target, 1, { cardId: 'bagongtinggong', sourceType: 'trick' });
          }
        }
        break;
      }
      case 'jixiejianxiu': {
        user.flags.jixieUsed = true;
        const damaged = this.players.flatMap(owner => owner.summons.filter(s => s.hp > 0 && s.hp < s.maxHp).map(s => ({ owner, summon: s })));
        if (!damaged.length) {
          this.addLog('info', '场上没有需要检修的蒸汽机械造物', { actorId: user.id, cardId: 'jixiejianxiu' });
          break;
        }
        let chosen = ctx.jixieTargetUid;
        if (!chosen) {
          const choices = damaged.map(({ owner, summon }) => ({
            value: summon.uid, label: `${owner.name} · ${summon.name}（${summon.hp}/${summon.maxHp}）`
          }));
          chosen = await this.askChoice(user, 'jixie', '机械检修', '收回并检修一个机械造物，使其回复至满血。', choices);
          if (this.ended || !user.alive) break;
        }
        const summon = this.getSummon(chosen);
        if (!summon) break;
        summon.hp = summon.maxHp;
        this.addLog('skill', `${user.name} 的【机械检修】收回并检修了 ${this.summonOwner(summon).name} 的【${summon.name}】，回复至满血`, { actorId: user.id, cardId: 'jixiejianxiu', summonId: summon.uid });
        break;
      }
      case 'dawufengsuo': {
        if (target) {
          target.delayed.push({ uid: cardInst.uid, id: 'dawufengsuo', ownerId: user.id, card: cardInst });
          ctx.placedInZone = true; placed = true;
          this.addLog('info', `${target.name} 的判定区被部署了【大雾封锁】`, { actorId: user.id, targetId: target.id, cardId: 'dawufengsuo' });
        }
        break;
      }
      case 'mingjiekaimen': {
        for (const p of this.alivePlayers()) {
          if (p.civ === 'eg') this.summonMummies(p, 1, '冥界开门');
        }
        break;
      }
      case 'gongchangmaoyan': {
        let discarded = 0;
        for (const p of this.alivePlayers()) {
          if (this.ended) break;
          const cards = await this.promptDiscardFor(p, 1, '工厂冒烟', '所有角色各弃 1 张手牌。');
          discarded += cards.length;
        }
        if (!this.ended) {
          this.addLog('event', `${user.name} 使用【工厂冒烟】：所有角色共弃掉 ${discarded} 张手牌，${user.name} 摸 ${Math.min(2, discarded)} 张牌`, { actorId: user.id, cardId: 'gongchangmaoyan', amount: discarded });
          this.drawCards(user, Math.min(2, discarded), '工厂冒烟');
        }
        break;
      }
      case 'tielutongche': {
        this.addLog('event', `${user.name} 使用【铁路通车】：所有角色各摸 1 张牌`, { actorId: user.id, cardId: 'tielutongche' });
        for (const p of this.alivePlayers()) this.drawCards(p, 1, '铁路通车');
        break;
      }
      case 'jingjijieji': {
        this.addLog('event', `${user.name} 使用【经济危机】：所有角色依次进行工业判定`, { actorId: user.id, cardId: 'jingjijieji' });
        const order = this.alivePlayers();
        for (const p of order) {
          if (this.ended) break;
          const color = await this.judgeColor(p, '经济危机');
          if (this.ended) break;
          if (color === 'black') {
            this.lockResourceThisRound(p);
            this.addLog('debuff', `${p.name} 的【经济危机】判定为黑色：本轮无法使用资源牌`, { actorId: p.id, cardId: 'jingjijieji' });
          } else {
            this.drawCards(p, 1, '经济危机');
          }
        }
        break;
      }
      case 'zhushenchenmian': {
        for (const t of this.alivePlayers()) {
          this.addBuff(t, { stat: 'zhushenSleep', value: 1, expireSeat: user.seat, label: '诸神沉眠', harmful: true, sourceCard: 'zhushenchenmian' });
        }
        this.addLog('debuff', `${user.name} 发动【诸神沉眠】：直到 ${user.name} 的下个回合开始，所有角色不能发动主动技能，也不能使用计谋牌，其余牌仍然生效`, { actorId: user.id, cardId: 'zhushenchenmian' });
        break;
      }
      case 'niluohelanfan': {
        for (const p of this.alivePlayers()) this.heal(p, 1, '尼罗河泛滥');
        for (const p of this.alivePlayers()) {
          if (p.civ === 'eg' && !this.ended) await this.gainResource(p, 1, '尼罗河泛滥');
        }
        this.addLog('event', '尼罗河泛滥，万物复苏', { actorId: user.id, cardId: 'niluohelanfan' });
        break;
      }
      case 'liaoyuandongfeng': {
        for (const enemy of this.enemiesOf(user)) {
          if (this.ended) break;
          if (enemy.alive) await this.dealDamage(user, enemy, 1, { cardId: 'liaoyuandongfeng', sourceType: 'event' });
        }
        for (const ally of this.alivePlayers()) {
          if (ally.civ === 'cn' && !this.ended) await this.gainResource(ally, 1, '燎原东风');
        }
        this.addLog('event', '东风骤起，烈焰燎原', { actorId: user.id, cardId: 'liaoyuandongfeng' });
        break;
      }
      case 'yinyangdaoxuan': {
        this.direction *= -1;
        this.addLog('event', `${user.name} 发动【阴阳倒悬】：回合顺序反转，所有角色各摸 1 张牌`, { actorId: user.id, cardId: 'yinyangdaoxuan' });
        for (const p of this.alivePlayers()) this.drawCards(p, 1, '阴阳倒悬');
        break;
      }
      case 'yinghuoshouxin': {
        this.global.noHealTurnKey = `${this.round}:${this.turnSeat}`;
        this.addLog('debuff', `${user.name} 发动【荧惑守心】：本回合所有角色不能使用恢复牌，每名角色失去 1 点体力`, { actorId: user.id, cardId: 'yinghuoshouxin' });
        for (const t of [...this.alivePlayers()]) {
          if (this.ended) break;
          if (t.alive) await this.loseHp(t, 1, '荧惑守心');
        }
        break;
      }
      case 'muniuliuma': {
        await this.gainResource(user, 1, '木牛流马');
        if (!this.ended) this.drawCards(user, 1, '木牛流马');
        break;
      }
      case 'xueshi': {
        await this.loseHp(user, 1, '血食祭祀');
        if (this.ended) break;
        await this.gainResource(user, 2, '血食祭祀');
        if (!this.ended) this.drawCards(user, 1, '血食祭祀');
        break;
      }
      case 'jingsixianghuo': {
        await this.gainResource(user, 1, '净祀香火');
        break;
      }
      case 'xunzangyongzhao': {
        this.summonMummies(user, 1, '殉葬俑召');
        break;
      }
      case 'laishixianji': {
        await this.loseHp(user, 1, '来世献祭');
        if (this.ended) break;
        await this.gainResource(user, 2, '来世献祭');
        break;
      }
      case 'meikuangkaicai': {
        await this.gainResource(user, 1, '煤矿开采');
        break;
      }
      case 'gaoyaxiefang': {
        const canSteam = user.resource >= 2 && this.othersOf(user).length > 0;
        const options = [{ value: 'hp', label: '失去 1 点体力，获得 1 点蒸汽' }];
        if (canSteam) options.push({ value: 'steam', label: '消耗 2 点蒸汽，对一名角色造成 1 点伤害（无法用防御牌抵消）' });
        const modeChoice = await this.askChoice(user, 'gaoya', '高压泄放', '选择一种泄放方式。', options);
        if (this.ended || !user.alive) break;
        if (modeChoice === 'hp') {
          await this.loseHp(user, 1, '高压泄放');
          if (!this.ended && user.alive) await this.gainResource(user, 1, '高压泄放');
        } else if (modeChoice === 'steam') {
          if (user.resource < 2) break;
          const targets = this.alivePlayers().filter(t => t.id !== user.id);
          if (!targets.length) break;
          const targetChoice = await this.askChoice(user, 'gaoyaTarget', '高压泄放', '选择一名角色，造成 1 点伤害。', targets.map(t => ({ value: t.id, label: t.name })));
          if (this.ended || !user.alive) break;
          const targetPlayer = this.getPlayer(targetChoice);
          if (!targetPlayer || !targetPlayer.alive) break;
          this.loseResource(user, 2, '高压泄放');
          this.addLog('info', `${user.name} 的【高压泄放】对 ${targetPlayer.name} 造成 1 点无法被防御牌抵消的伤害`, { actorId: user.id, targetId: targetPlayer.id, cardId: 'gaoyaxiefang' });
          await this.dealDamage(user, targetPlayer, 1, { cardId: 'gaoyaxiefang', sourceType: 'resource', unpreventable: true });
        }
        break;
      }
      case 'yongxi': {
        this.heal(user, 1, '涌息');
        if (!this.ended && this.tideIsHigh()) {
          const adj = this.othersOf(user).filter(t => this.baseDistance(user, t) === 1);
          if (adj.length) {
            const choices = adj.map(t => ({ value: t.id, label: `${t.name} · 回复 1 点体力` }));
            choices.push({ value: 'skip', label: '不额外回复' });
            const picked = await this.askChoice(user, 'yongxi', '涌息', '涨潮中：可以额外令一名相邻角色回复 1 点体力。', choices);
            if (this.ended || !user.alive) break;
            if (picked !== 'skip') {
              const ally = this.getPlayer(picked);
              if (ally && ally.alive) this.heal(ally, 1, '涌息');
            }
          }
        }
        break;
      }
      case 'anliu': {
        const other = target && target.id !== user.id ? target : null;
        if (!other || !other.alive) {
          this.addLog('info', '【暗流】没有可选择的目标', { actorId: user.id, cardId: 'anliu' });
          break;
        }
        if (other.hand.length > 0) {
          const cancel = await this.askChoice(other, 'anliuCancel', '暗流', `${user.name} 对你使用【暗流】：可弃 1 张牌取消，否则你与对方各弃 1 张手牌，然后各摸 1 张。`, [
            { value: 'proceed', label: '不取消，结算【暗流】' },
            { value: 'cancel', label: '弃 1 张手牌，取消【暗流】' }
          ], { sourceId: user.id, cardId: 'anliu' });
          if (this.ended) break;
          if (cancel === 'cancel') {
            const paid = await this.promptDiscardFor(other, 1, '暗流', '弃 1 张手牌，取消【暗流】。');
            if (this.ended) break;
            if (paid.length) {
              this.addLog('trick', `${other.name} 弃 1 张手牌，取消了【暗流】`, { actorId: other.id, targetId: user.id, cardId: 'anliu' });
              break;
            }
          }
        }
        if (!this.ended && other.alive) await this.promptDiscardFor(user, 1, '暗流', '你与对方各弃 1 张手牌。');
        if (!this.ended && other.alive) await this.promptDiscardFor(other, 1, '暗流', '你与对方各弃 1 张手牌。');
        if (this.ended) break;
        this.drawCards(user, 1, '暗流');
        if (!this.ended && other.alive) this.drawCards(other, 1, '暗流');
        this.addLog('trick', `${user.name} 与 ${other.name} 通过【暗流】各弃 1 张手牌，然后各摸 1 张`, { actorId: user.id, targetId: other.id, cardId: 'anliu' });
        break;
      }      case 'chaoxun': {
        this.global.delayed.push({
          uid: cardInst.uid, id: 'chaoxun', ownerId: user.id, triggerRound: this.round + 1, triggerOn: 'ownerTurnStart', card: cardInst
        });
        placed = true;
        this.addLog('tide', `${user.name} 将【潮汛】放置在场上（下一轮你的回合开始时触发）`, { actorId: user.id, cardId: 'chaoxun' });
        break;
      }
      case 'luoxi': {
        this.global.delayed.push({
          uid: cardInst.uid, id: 'luoxi', ownerId: user.id, triggerRound: this.round + 1, triggerOn: 'enemyTurnEnd', card: cardInst
        });
        placed = true;
        this.addLog('tide', `${user.name} 将【落汐】放置在场上（下一轮每个敌方角色的回合结束时触发）`, { actorId: user.id, cardId: 'luoxi' });
        break;
      }
      case 'dachaohangjiang': {
        this.setTide('high', '大潮横江', user.id);
        this.global.noAttackRangeRound = this.round;
        this.addLog('event', `${user.name} 使用【大潮横江】：本回合进入涨潮（浪涌），所有角色使用【杀】无距离限制`, { actorId: user.id, cardId: 'dachaohangjiang' });
        break;
      }
      case 'haiwulongzhao': {
        this.global.fog = { ownerId: user.id, ownerSeat: user.seat };
        this.addLog('event', `${user.name} 使用【海雾笼罩】：直到你的下回合开始，所有角色之间互相计算距离 +1`, { actorId: user.id, cardId: 'haiwulongzhao' });
        break;
      }
      case 'yuanwo': {
        const targets = [...this.alivePlayers()];
        let total = 0;
        for (const t of targets) {
          if (this.ended) break;
          if (!t.alive) continue;
          if (t.hand.length > 0) {
            const idx = crypto.randomInt(t.hand.length);
            const card = t.hand.splice(idx, 1)[0];
            this.discardCard(t, card);
            total++;
            if (!this.ended) await this.triggerHuixiang(t, '渊涡');
          }
        }
        this.addLog('event', `${user.name} 使用【渊涡】：每名角色随机弃置 1 张手牌，共弃掉 ${total} 张`, { actorId: user.id, cardId: 'yuanwo', amount: total });
        break;
      }      case 'xihe': {
        if (this.summonBlocked(user)) {
          this.addLog('blocked', `${user.name} 的【汐核】被召唤封锁挡住`, { actorId: user.id, cardId: 'xihe' });
          break;
        }
        const count = this.tideIsLow() ? 2 : 1;
        const hp = 1;
        this.summonTideWraith(user, count, hp, '汐核');
        break;
      }
      case 'yuezhichaijing': {
        if (user.resource < 1) {
          this.addLog('info', `${user.name} 没有潮晶，【月之潮晶】未能发动`, { actorId: user.id, cardId: 'yuezhichaijing' });
          break;
        }
        this.loseResource(user, 1, '月之潮晶');
        const cleared = await this.clearFieldDelayedMarkers(user, '月之潮晶');
        this.addLog('tide', `${user.name} 发动【月之潮晶】：清除所有玩家的判定区与场上所有延迟计谋（共 ${cleared} 个）`, { actorId: user.id, cardId: 'yuezhichaijing', amount: cleared });
        break;
      }
      case 'bazhentu': {
        await this.doForetell(user, 2, '八阵图');
        if (this.ended || !user.alive) break;
        this.drawCards(user, 1, '八阵图');
        this.addLog('trick', `${user.name} 发动【八阵图】，观阵后摸 1 张牌`, { actorId: user.id, cardId: 'bazhentu' });
        break;
      }
      case 'guidaotujin': {
        this.addBuff(user, { stat: 'attackRange', value: 1, expireSeat: user.seat, label: '轨道突进' });
        this.drawCards(user, 1, '轨道突进');
        this.addLog('trick', `${user.name} 发动【轨道突进】：攻击距离 +1（直到下回合开始），摸 1 张牌`, { actorId: user.id, cardId: 'guidaotujin' });
        break;
      }
      case 'wangzhezhisheng': {
        if (!target || !target.alive) break;
        const options = [{ value: 'hp', label: '失去 1 点体力' }];
        if (target.hand.length) options.push({ value: 'discard', label: '弃置 1 张手牌' });
        const choice = await this.askChoice(target, 'wangzhe', '亡者之秤', `${user.name} 发动【亡者之秤】：选择失去 1 点体力，或弃置 1 张手牌。`, options, { sourceId: user.id });
        if (this.ended || !target.alive) break;
        if (choice === 'discard' && target.hand.length) {
          const cards = await this.promptDiscardFor(target, 1, '亡者之秤', '弃置 1 张手牌。');
          if (this.ended || !target.alive) break;
          if (cards.length) {
            this.addLog('trick', `${target.name} 面对【亡者之秤】弃置了 1 张手牌`, { actorId: user.id, targetId: target.id, cardId: 'wangzhezhisheng' });
            break;
          }
        }
        await this.loseHp(target, 1, '亡者之秤');
        this.addLog('trick', `${target.name} 面对【亡者之秤】失去了 1 点体力`, { actorId: user.id, targetId: target.id, cardId: 'wangzhezhisheng' });
        break;
      }
      case 'beipingjunling': {
        for (const p of this.alivePlayers()) {
          if (this.ended) break;
          if (p.civ === 'cn') this.drawCards(p, 1, '北平军令');
        }
        if (!this.ended && user.alive && user.hp < user.maxHp) await this.gainResource(user, 1, '北平军令');
        this.addLog('event', `${user.name} 发动【北平军令】：古华夏角色各摸 1 张牌`, { actorId: user.id, cardId: 'beipingjunling' });
        break;
      }
      case 'falaozhaoling': {
        for (const p of this.alivePlayers()) {
          if (this.ended) break;
          if (p.civ === 'eg') this.drawCards(p, 1, '法老诏令');
        }
        if (!this.ended && user.alive && user.minions.length) await this.gainResource(user, 1, '法老诏令');
        this.addLog('event', `${user.name} 发动【法老诏令】：古埃及角色各摸 1 张牌`, { actorId: user.id, cardId: 'falaozhaoling' });
        break;
      }
      case 'yueshenyushi': {
        await this.gainResource(user, 1, '月神谕示');
        if (!this.ended) this.drawCards(user, 1, '月神谕示');
        break;
      }
      case 'zhengqitiaosu': {
        await this.gainResource(user, 1, '蒸汽调律');
        if (!this.ended) this.drawCards(user, 1, '蒸汽调律');
        break;
      }
      case 'liushuizuoye': {
        for (const p of this.alivePlayers()) {
          if (this.ended) break;
          if (p.civ !== 'ind') continue;
          await this.gainResource(p, 1, '流水作业');
          if (!this.ended && p.summons.length) this.drawCards(p, 1, '流水作业');
        }
        this.addLog('event', `${user.name} 发动【流水作业】：工业角色获得蒸汽`, { actorId: user.id, cardId: 'liushuizuoye' });
        break;
      }
      case 'chaoxigongming': {
        this.setTide('low', '潮汐共鸣', user.id);
        if (!this.ended) this.drawCards(user, 1, '潮汐共鸣');
        this.addLog('event', `${user.name} 发动【潮汐共鸣】：本回合进入退潮（深海）`, { actorId: user.id, cardId: 'chaoxigongming' });
        break;
      }
      case 'jiaoshibaolei': {
        for (const p of this.alivePlayers()) {
          if (p.civ === 'tide') this.gainArmor(p, 1, '礁石壁垒');
        }
        if (!this.ended && this.tideIsLow()) this.drawCards(user, 1, '礁石壁垒');
        this.addLog('event', `${user.name} 发动【礁石壁垒】：汐渊角色获得 1 点护甲`, { actorId: user.id, cardId: 'jiaoshibaolei' });
        break;
      }
      case 'jinggehuiqi': {
        await this.gainResource(user, 1, '鲸歌回响');
        if (!this.ended) this.drawCards(user, 1, '鲸歌回响');
        break;
      }
      case 'chuniwuqi': {
        if (!target || !target.alive) break;
        const equips = Object.values(target.equips || {}).filter(Boolean);
        if (!equips.length) break;
        let chosen = equips[0];
        if (equips.length > 1) {
          chosen = await this.chooseCardFrom(user, equips, 'chuniwuqiTarget', '别想…了', `选择 ${target.name} 的 1 张装备弃置。`, { meta: { actorId: user.id, cardId: 'chuniwuqi', targetId: target.id } });
          if (!chosen || chosen.skip || chosen.back || this.ended) break;
        }
        let removed = null;
        for (const slot of Object.keys(target.equips || {})) {
          if (target.equips[slot] && target.equips[slot].uid === chosen.uid) {
            removed = target.equips[slot];
            target.equips[slot] = null;
            break;
          }
        }
        if (!removed) break;
        this.discardCard(target, removed);
        const removedName = CARD_BY_ID[removed.id] ? CARD_BY_ID[removed.id].name : '装备';
        this.addLog('trick', `${user.name} 使用【${def.name}】：弃置了 ${target.name} 的【${removedName}】`, { actorId: user.id, targetId: target.id, cardId: 'chuniwuqi', discardedCardId: removed.id });
        break;
      }
      case 'liexiyin': {
        if (!target || !target.alive || !target.hand.length) break;
        const picked = await this.chooseCardFrom(target, target.hand, 'liexiyinCard', '裂隙引', `${user.name} 使用【裂隙引】：选择你的一张手牌，使其获得 2 层刻痕。`, { meta: { actorId: user.id, cardId: 'liexiyin' } });
        if (!picked || picked.skip || this.ended) break;
        this.addMarks(picked, 2, target, '裂隙引', { playBonus: true });
        this.addLog('trick', `${user.name} 的【裂隙引】令 ${target.name} 的【${CARD_BY_ID[picked.id].name}】获得刻痕`, { actorId: user.id, targetId: target.id, cardId: 'liexiyin', targetCardId: picked.id });
        break;
      }
      case 'chijuan': {
        user.delayed.push({ uid: cardInst.uid, id: 'chijuan', ownerId: user.id, card: cardInst });
        ctx.placedInZone = true; placed = true;
        this.addLog('info', `${user.name} 将【迟镌】部署于判定区`, { actorId: user.id, cardId: 'chijuan' });
        break;
      }
      case 'shizhuan': {
        if (!target || !target.alive || target.hand.length < 2) break;
        const marked = target.hand.filter(c => this.cardMarks(c) > 0);
        if (!marked.length) {
          this.addLog('info', `${target.name} 的手牌上没有可转移的刻痕`, { actorId: user.id, targetId: target.id, cardId: 'shizhuan' });
          break;
        }
        const source = await this.chooseCardFrom(target, marked, 'shizhuanSource', '时转', `${user.name} 使用【时转】：选择要移出刻痕的手牌。`, { meta: { actorId: user.id, cardId: 'shizhuan' } });
        if (!source || source.skip || this.ended) break;
        const destChoices = target.hand.filter(c => c.uid !== source.uid);
        const dest = await this.chooseCardFrom(target, destChoices, 'shizhuanDest', '时转', `将【${CARD_BY_ID[source.id].name}】上的全部刻痕转移到另一张手牌。`, { meta: { actorId: user.id, cardId: 'shizhuan' } });
        if (!dest || dest.skip || this.ended) break;
        const moved = this.cardMarks(source);
        source.marks = 0;
        const got = this.addMarks(dest, moved, target, '时转', { playBonus: true });
        this.addLog('trick', `${user.name} 的【时转】将 ${target.name} 的【${CARD_BY_ID[source.id].name}】上 ${moved} 层刻痕转移到【${CARD_BY_ID[dest.id].name}】（实际 ${got} 层）`, { actorId: user.id, targetId: target.id, cardId: 'shizhuan', sourceCardId: source.id, targetCardId: dest.id, amount: moved });
        break;
      }
      case 'shichaoyong': {
        this.setTimeState('flow', '时潮涌', user.id);
        this.global.timeMarkBonusUntilRound = Math.max(Number(this.global.timeMarkBonusUntilRound) || 0, this.round + 1);
        this.addLog('time', `${user.name} 使用【时潮涌】：全场时间切换为【流时】，直到下一轮结束，期间所有角色打出牌获得刻痕时额外 +1`, { actorId: user.id, cardId: 'shichaoyong', time: 'flow', untilRound: this.global.timeMarkBonusUntilRound });
        break;
      }
      case 'wangguning': {
        this.setTimeState('seal', '万古凝', user.id);
        this.global.timeDamageMinusUntilRound = Math.max(Number(this.global.timeDamageMinusUntilRound) || 0, this.round + 1);
        this.addLog('time', `${user.name} 使用【万古凝】：全场时间切换为【封时】，直到下一轮结束，期间所有角色受到的伤害 -1`, { actorId: user.id, cardId: 'wangguning', time: 'seal', untilRound: this.global.timeDamageMinusUntilRound });
        break;
      }
      case 'canpianfenluo': {
        const alive = this.alivePlayers();
        for (const t of alive) {
          if (this.ended) break;
          if (t.alive) this.drawCards(t, 1, '残片纷落');
        }
        for (const t of alive) {
          if (this.ended) break;
          if (!t.alive || !t.hand.length) continue;
          const picked = await this.chooseCardFrom(t, t.hand, 'canpianCard', '残片纷落', `${user.name} 使用【残片纷落】：选择一张手牌，获得 1 层刻痕。`, { meta: { actorId: user.id, cardId: 'canpianfenluo' } });
          if (this.ended) break;
          if (picked && !picked.skip) this.addMarks(picked, 1, t, '残片纷落', { playBonus: true });
        }
        this.addLog('event', `${user.name} 使用【残片纷落】：所有角色各摸 1 张牌，然后各选择一张手牌获得 1 层刻痕`, { actorId: user.id, cardId: 'canpianfenluo' });
        break;
      }
      case 'kehengongzhen': {
        for (const t of this.alivePlayers()) {
          if (this.ended) break;
          if (!t.alive || !t.hand.length) continue;
          const best = t.hand.slice().sort((a, b) => this.cardMarks(b) - this.cardMarks(a) || a.uid.localeCompare(b.uid))[0];
          if (best) this.addMarks(best, 1, t, '刻痕共振', { playBonus: true });
        }
        this.addLog('event', `${user.name} 使用【刻痕共振】：每名角色手牌上刻痕最多的一张牌额外 +1 刻痕`, { actorId: user.id, cardId: 'kehengongzhen' });
        break;
      }
      case 'xuhe': {
        if (this.summonBlocked(user)) {
          this.addLog('blocked', `${user.name} 的【墟核】被封锁，无法召唤`, { actorId: user.id, cardId: 'xuhe' });
          break;
        }
        if (user.summons.length >= SUMMON_CAP) {
          this.addLog('info', `${user.name} 的召唤物已达上限（${SUMMON_CAP}）`, { actorId: user.id, cardId: 'xuhe' });
          break;
        }
        this.makeSummon(user, 'timewraith');
        break;
      }
      case 'gukeshi': {
        let picked = ctx.preselectedCardUid ? user.hand.find(c => c.uid === ctx.preselectedCardUid) : null;
        if (!picked && !ctx.preselectedCardUid) {
          if (!user.hand.length) break;
          picked = await this.chooseCardFrom(user, user.hand, 'gukeshiCard', '古刻石', '选择一张手牌，使其获得 3 层刻痕。', { meta: { actorId: user.id, cardId: 'gukeshi' } });
        }
        if (!picked || picked.skip || picked.back || this.ended) break;
        this.addMarks(picked, 2, user, '古刻石', { playBonus: true });
        break;
      }
      case 'shijihui': {
        user.shijihuiMarkBonus = true;
        this.addLog('resource', `${user.name} 使用【时祭徽】：获得效果“每回合首次打出带刻痕的牌时，额外 +1 层刻痕”`, { actorId: user.id, cardId: 'shijihui' });
        break;
      }
      case 'luxinguozai': {
        const key = this.emberTurnKey();
        if (user.flags.emberGainPlusOneTurnKey !== key) {
          user.flags.emberGainPlusOneTurnKey = key;
          user.flags.emberGainPlusAmount = 0;
        }
        user.flags.emberGainPlusAmount = (Number(user.flags.emberGainPlusAmount) || 0) + 1;
        user.flags.emberCapFiveTurnKey = key;
        this.addLog('event', `${user.name} 使用【炉心过载】：本回合获得的余烬 +${user.flags.emberGainPlusAmount}，余烬上限变为 5`, { actorId: user.id, cardId: def.id });
        break;
      }
      case 'huozhongzhishi': {
        if (user.emberOathUsed) { this.addLog('info', `${user.name} 的【火中之誓】每局战斗仅限一次`, { actorId: user.id, cardId: def.id }); break; }
        const picked = await this.chooseBurnCardsFromHand(user, 2, '火中之誓', { cardId: def.id });
        if (picked.length < 2) { this.addLog('info', '【火中之誓】需要焚烧2张手牌，当前不足，未生效', { actorId: user.id, cardId: def.id }); break; }
        await this.burnCards(user, picked, '火中之誓');
        if (this.ended) break;
        user.emberOathUsed = true;
        user.maxHp += 1;
        this.addLog('event', `${user.name} 使用【火中之誓】：焚烧2张手牌，本局最大体力 +1`, { actorId: user.id, cardId: def.id, maxHpBonus: 1 });
        break;
      }
      case 'huijinlangchao': {
        const wide = user.emberBurnedTotal >= 5;
        const victims = (wide ? this.othersOf(user) : this.enemiesOf(user)).slice();
        for (const victim of victims) {
          if (this.ended) break;
          if (victim.alive) await this.dealDamage(user, victim, wide ? 2 : 1, { cardId: def.id, sourceType: 'event', fire: true });
        }
        this.addLog('event', `${user.name} 使用【灰烬浪潮】：${wide ? '已焚烧≥5张，对所有其他角色' : '对所有敌方角色'}造成 ${wide ? 2 : 1} 点火焰伤害`, { actorId: user.id, cardId: def.id, amount: wide ? 2 : 1 });
        break;
      }
      case 'xinhuopuzhao': {
        user.flags.emberSunlightTurnKey = this.emberTurnKey();
        user.flags.emberSunlightUsed = 0;
        this.addLog('event', `${user.name} 使用【薪火普照】：本回合每焚烧1张手牌，可造成1点火焰伤害或给予1点护盾（最多2次）`, { actorId: user.id, cardId: def.id });
        break;
      }
      case 'morifenge': {
        user.emberElegy = true;
        this.addLog('event', `${user.name} 使用【末日焚歌】：本局每回合首次焚烧对全体其他角色造成1点火焰伤害；本局累计焚烧≥10后每次焚烧都触发`, { actorId: user.id, cardId: def.id });
        break;
      }
      case 'huozhongzhishi2': {
        if (Number(user.emberBurnedTotal) === 0) {
          user.emberOathFirstPending = true;
          this.addLog('event', `${user.name} 使用【火中之誓】：本局首次焚烧额外获得1点余烬`, { actorId: user.id, cardId: def.id });
        } else {
          this.addLog('info', `${user.name} 已在本局焚烧过牌，【火中之誓】的首焚效果没有生效`, { actorId: user.id, cardId: def.id });
        }
        break;
      }
      case 'quxin': {
        this.drawCards(user, 1, '取薪');
        break;
      }
      case 'huijinjiansuo':
      case 'huijinjiansuo2': {
        await this.retrieveFromBurnPile(user, def.name);
        break;
      }
      case 'xinhubuji': {
        this.drawCards(user, 2, '薪火补给');
        if (this.ended) break;
        const picked = await this.chooseBurnCardsFromHand(user, 1, '薪火补给', { cardId: def.id });
        if (picked.length) await this.burnCards(user, picked, '薪火补给');
        break;
      }
      case 'yujinhuishou': {
        await this.gainResource(user, 2, '余烬回收');
        break;
      }
      case 'jinwei': {
        if (user.resource < 3) break;
        if (user.summons.some(s => s.type === 'jinwei')) {
          this.addLog('info', `${user.name} 已拥有【烬卫】，每名角色最多只能有 1 个`, { actorId: user.id, cardId: def.id });
          break;
        }
        if (this.summonBlocked(user) || user.summons.length >= SUMMON_CAP) {
          this.addLog('blocked', `${user.name} 的召唤位已满或被封锁，【烬卫】未能召唤`, { actorId: user.id, cardId: def.id });
          break;
        }
        this.loseResource(user, 3, '烬卫');
        const guard = this.makeSummon(user, 'jinwei');
        this.addLog('summon', `${user.name} 使用【烬卫】，召唤了 1 个【烬卫】（体力 ${guard.hp}/${guard.maxHp}）`, { actorId: user.id, cardId: def.id, summonId: guard.uid, summonType: 'jinwei', summonAction: 'spawn' });
        break;
      }
      case 'zonghuo': {
        const picked = await this.chooseBurnCardsFromHand(user, 1, '纵火', { cardId: def.id });
        if (picked.length) {
          await this.burnCards(user, picked, '纵火');
          if (!this.ended && user.alive) await this.gainResource(user, 1, '纵火');
        }
        break;
      }
      case 'fenji': {
        const picked = await this.chooseBurnCardsFromHand(user, 2, '焚祭', { cardId: def.id });
        if (picked.length === 2) {
          await this.burnCards(user, picked, '焚祭');
          if (!this.ended && user.alive) {
            await this.gainResource(user, 3, '焚祭');
            this.drawCards(user, 1, '焚祭');
          }
        }
        break;
      }
      case 'huoshimanyan': {
        const dmg = 1 + Math.min(2, Math.max(0, Number(user.resource) || 0));
        const victims = this.enemiesOf(user).slice();
        for (const victim of victims) {
          if (this.ended) break;
          if (victim.alive) await this.dealDamage(user, victim, dmg, { cardId: def.id, sourceType: 'trick', fire: true });
        }
        this.addLog('trick', `${user.name} 使用【火势蔓延】：对所有敌方角色造成 ${dmg} 点火焰伤害`, { actorId: user.id, cardId: def.id, amount: dmg });
        break;
      }
      case 'chongran': {
        if (user.resource < 1) break;
        const candidates = user.discard.filter(c => CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'trick' && c.resolved);
        if (!candidates.length) { this.addLog('info', '弃牌堆中没有已结算的计谋牌可供【重燃】', { actorId: user.id, cardId: def.id }); break; }
        const choice = await this.askChoice(user, 'emberReignite', '重燃', '消耗1余烬，选择1张已结算的计谋牌放回手牌。', candidates.map(c => ({ value: c.uid, label: `【${CARD_BY_ID[c.id].name}】` })), { cardId: def.id });
        if (this.ended || !user.alive) break;
        const idx = user.discard.findIndex(c => c.uid === choice);
        if (idx < 0) break;
        this.loseResource(user, 1, '重燃');
        const card = user.discard.splice(idx, 1)[0];
        card.resolved = false;
        user.hand.push(card);
        this.addLog('trick', `${user.name} 使用【重燃】：将【${CARD_BY_ID[card.id].name}】放回手牌`, { actorId: user.id, cardId: def.id, targetCardId: card.id });
        break;
      }
      case 'fenjinzhishi': {
        if (!target || !target.alive || user.resource <= 0) break;
        const spent = user.resource;
        const dmg = Math.min(3, spent);
        this.loseResource(user, spent, '焚尽之时');
        this.addLog('trick', `${user.name} 使用【焚尽之时】：耗尽${spent}余烬，对 ${target.name} 造成 ${dmg} 点伤害`, { actorId: user.id, targetId: target.id, cardId: def.id });
        await this.dealDamage(user, target, dmg, { cardId: def.id, sourceType: 'trick' });
        if (user.alive && target && !target.alive) this.heal(user, 3, '焚尽之时');
        break;
      }
      case 'jinxubaoran': {
        if (user.resource < 3 || !Array.isArray(user.burnPile) || !user.burnPile.length || user.flags.emberDetonateUsed || !target || !target.alive) break;
        user.flags.emberDetonateUsed = true;
        this.loseResource(user, 3, '烬墟爆燃');
        const pickIndex = crypto.randomInt(user.burnPile.length);
        const fuel = user.burnPile.splice(pickIndex, 1)[0];
        const fuelDef = CARD_BY_ID[fuel.id] || {};
        const fuelDamage = fuelDef.kind === 'attack' ? 2 : 1;
        this.addLog('trick', `${user.name} 使用【烬墟爆燃】：从烬墟随机抽到【${fuelDef.name || '牌'}】（${fuelDamage}点火焰伤害）`, { actorId: user.id, targetId: target.id, cardId: def.id, fuelCardId: fuel.id, amount: fuelDamage });
        this.discardCard(user, fuel);
        await this.dealDamage(user, target, fuelDamage, { cardId: def.id, sourceType: 'trick', fire: true });
        break;
      }
      case 'yujinfenshen': {
        if (user.resource < 3 || !target || !target.alive) break;
        this.loseResource(user, 3, '余烬焚身');
        this.addLog('trick', `${user.name} 使用【余烬焚身】：对 ${target.name} 造成2点火焰伤害`, { actorId: user.id, targetId: target.id, cardId: def.id, amount: 2 });
        await this.dealDamage(user, target, 2, { cardId: def.id, sourceType: 'trick', fire: true });
        break;
      }
      case 'fenshenliaoyu': {
        if (user.hand.length > 0) {
          const choice = await this.askChoice(user, 'emberHealBurn', '焚身疗愈', '是否先焚烧1张手牌，再回复体力？', [
            { value: 'burn', label: '焚烧1张手牌' }, { value: 'skip', label: '不焚烧' }
          ], { cardId: def.id });
          if (this.ended || !user.alive) break;
          if (choice === 'burn') {
            const picked = await this.chooseBurnCardsFromHand(user, 1, '焚身疗愈', { cardId: def.id });
            if (picked.length) await this.burnCards(user, picked, '焚身疗愈');
          }
        }
        if (!this.ended && user.alive) this.heal(user, user.emberBurnedTotal >= 3 ? 2 : 1, '焚身疗愈');
        break;
      }
      case 'yuwenhuichun': {
        this.loseResource(user, 2, '余温回春');
        this.heal(user, 1, '余温回春');
        this.drawCards(user, 1, '余温回春');
        if (Number(user.emberFlameLevel) >= 3) this.heal(user, 1, '余温回春·烬火');
        this.addLog('heal', `${user.name} 使用【余温回春】：回复体力并摸1张牌${Number(user.emberFlameLevel) >= 3 ? '（3层烬火额外回复1点体力）' : ''}`, { actorId: user.id, cardId: def.id });
        break;
      }
      default:
        throw new Error('未实现的卡牌效果：' + def.id);
    }
    if (def.kind === 'trick' && !placed) cardInst.resolved = true;
    if (!placed) this.discardCard(user, cardInst);
    if (!this.ended && def.kind === 'trick') await this.maybeJieshi(user, def, target, ctx);
    if (!this.ended) await this.applyShengyi(user, def);
    if (!this.ended && ['defense', 'heal', 'basic'].includes(def.kind)) this.maybeLiushuixian(user, def.name);
    if (!this.ended) await this.triggerChronoMarkDamage(user, cardInst, def);
  }

  async effectTaijiSwap(user) {
    const alive = this.alivePlayers();
    const withArmor = alive.filter(p => p.armor > 0);
    if (withArmor.length === 0) {
      this.addLog('info', '场上没有任何护甲，【太极逆转】没有生效', { actorId: user.id });
      return;
    }
    if (withArmor.length === 1) {
      this.gainArmor(withArmor[0], 2, '太极逆转');
      return;
    }
    const vals = alive.map(p => p.armor);
    alive.forEach((p, i) => { p.armor = vals[vals.length - 1 - i]; });
    alive.forEach(p => this.refreshArmorExpiry(p));
    this.addLog('armor', '【太极逆转】：所有角色的护甲按座位倒序互换', { actorId: user.id });
  }

  async maybeJieshi(originalUser, def, target, ctx) {
    if (this.ended) return;
    const wolongs = this.players.filter(p => p.id === originalUser.id && p.alive && this.hasSkill(p, 'jieshi') && p.resource >= 1 && !p.skillUsed.jieshi);
    for (const w of wolongs) {
      if (this.ended) return;
      if (!this.canRepeatTrick(def.id, originalUser, target, ctx)) return;
      await this.triggerJieshi(w, originalUser, def, target, ctx);
    }
  }

  async maybeCartRetry(attacker, def, cardInst, target, ctx) {
    if (ctx.cartRetryUsed) return false;
    if (this.ended || !attacker || !attacker.alive || !target || this.summonEffectsSuppressed()) return false;
    if (this.isSummon(target) ? !this.summonAlive(target) : !target.alive) return false;
    if (!attacker.summons.some(s => s.type === 'ironcart' && s.hp > 0)) return false;
    if (!attacker.hand.length) return false;
    const options = attacker.hand.map(c => {
      const d = CARD_BY_ID[c.id];
      return { value: c.uid, label: `弃掉【${d ? d.name : '手牌'}】，重新发起本次攻击` };
    });
    options.push({ value: 'skip', label: '不弃牌，结束本次攻击' });
    const choice = await this.askChoice(attacker, 'ironcart', '铁甲推车', `本次攻击被抵消。是否弃 1 张手牌，重新发起对 ${target.name} 的攻击？`, options, { targetId: target.id });
    if (this.ended || !attacker.alive) return false;
    if (choice === 'skip') return false;
    const idx = attacker.hand.findIndex(c => c.uid === choice);
    if (idx < 0) return false;
    const card = attacker.hand.splice(idx, 1)[0];
    this.discardCard(attacker, card);
    this.addLog('skill', `${attacker.name} 的【铁甲推车】触发：弃掉【${CARD_BY_ID[card.id].name}】，重新发起攻击`, { actorId: attacker.id, cardId: def.id, targetId: target.id });
    await this.resolveAttack(attacker, def, cardInst, target, { ...ctx, cartRetry: true, cartRetryUsed: true });
    return true;
  }

  async requireGujiaoAttackCost(attacker, target) {
    if (!attacker || !target) return true;
    if (target.isSummon || !target.alive || target.id === attacker.id) return true;
    if (!(target.tideMarks > 0)) return true;
    if (!attacker.alive) return false;
    if (!attacker.hand.length) {
      this.addLog('blocked', `${target.name} 有汐痕：${attacker.name} 无牌可额外弃置，本次攻击中止`, { actorId: attacker.id, targetId: target.id });
      return false;
    }
    const cards = await this.promptDiscardFor(attacker, 1, '固礁', `${target.name} 有汐痕：额外弃 1 张手牌后才能继续本次攻击。`);
    if (this.ended) return false;
    if (!cards.length) {
      this.addLog('blocked', `${attacker.name} 未能支付【固礁】的额外弃牌，本次攻击中止`, { actorId: attacker.id, targetId: target.id });
      return false;
    }
    return true;
  }

  async resolveAttack(user, def, cardInst, target, ctx = {}) {
    if (this.ended || !target) return;
    const targetIsSummon = this.isSummon(target);
    if (targetIsSummon ? !this.summonAlive(target) : !target.alive) return;
    if (ctx.shengdongExtra && !targetIsSummon) {
      if (target.hand.length > 0) {
        const reply = await this.askChoice(target, 'shengdongDefend', '声东击西',
          `${user.name} 的【声东击西】额外指定了你。弃 1 张手牌可以令此次攻击对你无效。`,
          [{ value: 'discard', label: '弃 1 张手牌，令此次攻击无效' }, { value: 'take', label: '不弃牌，正常结算' }],
          { sourceId: user.id, cardId: def.id });
        if (this.ended) return;
        if (reply === 'discard') {
          const cards = await this.promptDiscardFor(target, 1, '声东击西', '弃 1 张手牌，令此次攻击对你无效。');
          if (this.ended) return;
          if (cards.length > 0) {
            this.addLog('info', `${target.name} 弃 1 张手牌，令【声东击西】的额外攻击对其无效`, { actorId: target.id, targetId: user.id, cardId: 'shengdongjixi' });
            return;
          }
        }
      }
    }
    if (!targetIsSummon && !(await this.requireGujiaoAttackCost(user, target))) {
      return;
    }
    const targetOwner = targetIsSummon ? this.summonOwner(target) : null;
    const targetCiv = targetIsSummon ? (targetOwner ? targetOwner.civ : null) : target.civ;
    let damage = def.id === 'pozhensuo' ? 1 + (ctx.firstCardThisTurn ? 1 : 0) : 1;
    if (def.id === 'shici') damage = 1 + Math.min(1, this.cardMarks(cardInst));
    else damage += this.cardValueBonus(cardInst);
    if (ctx.xuanzuFengshiBonus) damage += 1;
    let tieqi = 0;
    if (this.turnSeat === user.seat && this.hasSkill(user, 'tieqi') && !user.flags.tieqiUsed) {
      user.flags.tieqiUsed = true;
      tieqi = 1;
      if (tieqi > 0) this.addLog('skill', `${user.name} 的【铁骑】生效：本回合首张攻击牌伤害 +${tieqi}`, { actorId: user.id, skillId: 'tieqi' });
    }
    damage += tieqi;
    if (user.equips.weapon && user.equips.weapon.id === 'minglangquanzhang' && user.resource > 0) damage += 1;
    damage += this.sumBuff(user, 'attackDamage');
    if (def.id === 'jinren') damage += Math.min(2, this.emberBurnedThisTurn(user));
    if (user.flags.emberAttackBonusTurnKey === this.emberTurnKey() && Number(user.flags.emberAttackBonus) > 0) {
      const emberAtkBonus = Math.max(0, Number(user.flags.emberAttackBonus) || 0);
      damage += emberAtkBonus;
      user.flags.emberAttackBonus = 0;
      this.addLog('skill', `${user.name} 的【以身燃牌】令本次攻击伤害 +${emberAtkBonus}`, { actorId: user.id, skillId: 'yishenranpai', amount: emberAtkBonus });
    }
    // 新手试炼的对手只造成 1 点攻击伤害，确保教程可稳定完成
    if (this.isTutorial && user.isAI) damage = 1;
    if (targetIsSummon) {
      await this.damageSummon(user, target, damage, { cardId: def.id, attack: true });
      return;
    }
    if (def.id === 'xinhuozhan' && user.resource >= 2) {
      const pay = await this.askChoice(user, 'emberXinhuoPay', '薪火斩', '是否消耗2余烬：本次伤害+1，且本回合攻击距离+2？', [
        { value: 'yes', label: '消耗2余烬，伤害+1且本回合攻击距离+2' },
        { value: 'no', label: '不消耗' }
      ], { cardId: def.id });
      if (this.ended) return;
      if (pay === 'yes') {
        this.loseResource(user, 2, '薪火斩');
        damage += 1;
        this.addBuff(user, { stat: 'attackRange', value: 2, expireSeat: user.seat, label: '薪火斩' });
        this.addLog('play', `${user.name} 的【薪火斩】消耗2余烬：本次伤害+1，本回合攻击距离+2`, { actorId: user.id, cardId: def.id });
      }
    }
    let paidMingji = false;
    if (def.id === 'mingji' && user.resource > 0) {
      paidMingji = true;
      this.loseResource(user, 1, '冥击');
      this.addLog('skill', `${user.name} 消耗 1 点祭祀值，令【冥击】不能被普通防御抵消`, { actorId: user.id, cardId: 'mingji' });
    }
    let paidLangji = false;
    if (def.id === 'langji' && this.tideIsHigh() && user.tideMarks > 0) {
      const paid = await this.askChoice(user, 'langji', '浪击', '涨潮：是否消耗 1 枚汐痕，令此【杀】不能被普通防御响应？', [
        { value: 'yes', label: '消耗 1 枚汐痕，令普通防御不能响应' },
        { value: 'no', label: '不消耗，正常结算' }
      ], { targetId: target.id || target.uid });
      if (this.ended) return;
      if (paid === 'yes') {
        user.tideMarks -= 1;
        paidLangji = true;
        this.addLog('skill', `${user.name} 的【浪击】消耗 1 枚汐痕，令此【杀】不能被普通防御响应`, { actorId: user.id, cardId: 'langji' });
      }
    }
    const ignoreShadun = false;
    const cannotOrdinaryDodge = paidMingji || paidLangji;
    const options = [];
    for (const c of target.hand) {
      if (c.id === 'taijinizhuan') options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      else if (c.id === 'qianchao') {
        if (!this.trickLocked(target) && !this.basicOnlyActive()) options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      }
      // 献祭冥击：任何阵营的“基础·防御”都不能响应（含汐障/时滞），
      // 只保留太极逆转、潜潮这类计谋反制。浪击仍是“基础防御不能响应，
      // 但汐障是例外”，所以不能把 paidLangji 和 paidMingji 一律同样处理。
      else if (paidMingji) continue;
      else if (c.id === 'xizhang') options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      else if (cannotOrdinaryDodge) continue;
      else if (c.id === 'taijibu') options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      else if (c.id === 'jindun' || c.id === 'bihuojue' || c.id === 'sihuifuyan') options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      else if (c.id === 'fangfan' && !ignoreShadun) options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      else if (c.id === 'fanbudangban') options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
      else if (c.id === 'shizhi') options.push({ cardUid: c.uid, cardId: c.id, marks: this.cardMarks(c) });
    }
    if (options.length) {
      const resp = await this.ask(target, {
        kind: 'defend', title: `${user.name} 使用了【${def.name}】`,
        text: `${target.name}，是否打出防御牌来应对这次攻击？`,
        attack: { cardId: def.id, attackerId: user.id, damage, ignoreShadun },
        options
      });
      if (this.ended || !target.alive) return;
      if (resp.type === 'defend') {
        const idx = target.hand.findIndex(c => c.uid === resp.cardUid);
        if (idx >= 0) {
          const dcard = target.hand.splice(idx, 1)[0];
          const ddef = CARD_BY_ID[dcard.id];
          this.applyPlayMarkEffects(target, dcard, ddef);
          const defenseBonus = this.cardValueBonus(dcard);
          this.discardCard(target, dcard);
          target.stats.defenses++;
          this.addLog('defend', `${target.name} 打出了【${ddef.name}】`, { actorId: target.id, cardId: ddef.id, targetId: user.id });
          if (this.tutorial && !target.isAI) {
            this.tutorial.steps.defense = true;
            this.tutorial.steps.play = true;
          }
          let canceled = false;
          if (dcard.id === 'taijinizhuan') {
            const candidates = this.alivePlayers().filter(t => t.id !== target.id && t.id !== user.id);
            if (!candidates.length) {
              this.addLog('info', `${target.name} 使用【太极逆转】，但没有可转移的另一名角色`, { actorId: target.id, cardId: 'taijinizhuan' });
            } else {
              const choice = await this.askChoice(target, 'taijiRedirect', '太极逆转', `选择将【${def.name}】转移给另一名角色。`, candidates.map(t => ({ value: t.id, label: t.name })), { sourceId: user.id, targetId: target.id, cardId: def.id });
              if (this.ended) return;
              const other = this.getPlayer(choice);
              if (other && other.alive) {
                this.addLog('trick', `${target.name} 使用【太极逆转】，将【${def.name}】的目标转移给 ${other.name}`, { actorId: target.id, targetId: other.id, cardId: 'taijinizhuan' });
                this.maybeLiushuixian(target, ddef.name);
                await this.resolveAttack(user, def, cardInst, other, { ...ctx, taijiRedirected: true });
                return;
              }
            }
          } else if (dcard.id === 'fangfan') {
            this.addLog('info', `${target.name} 抵消了【${def.name}】`, { actorId: target.id, targetId: user.id });
            canceled = true;
          } else if (dcard.id === 'fanbudangban') {
            const fromSummon = this.isSummon(user);
            this.addLog('info', `${target.name} 用【帆布挡板】抵消了【${def.name}】${fromSummon ? `，摸 ${1 + defenseBonus} 张牌` : ''}`, { actorId: target.id, targetId: user.id, cardId: 'fanbudangban' });
            if (fromSummon) this.drawCards(target, 1 + defenseBonus, '帆布挡板');
            canceled = true;
          } else if (dcard.id === 'xizhang') {
            this.addLog('info', `${target.name} 用【汐障】抵消了【${def.name}】`, { actorId: target.id, targetId: user.id, cardId: 'xizhang' });
            canceled = true;
            if (this.tideIsLow()) {
              this.addLog('info', `【汐障】在退潮（深海）中生效：${target.name} 摸 ${1 + defenseBonus} 张牌`, { actorId: target.id, cardId: 'xizhang' });
              this.drawCards(target, 1 + defenseBonus, '汐障');
            }
          } else if (dcard.id === 'taijibu') {
            const reduced = Math.min(1, damage);
            damage = Math.max(0, damage - 1);
            this.addLog('defend', `${target.name} 使用【太极步】抵挡了 ${reduced} 点伤害`, { actorId: target.id, targetId: user.id, cardId: 'taijibu' });
            const turnKey = this.round + ':' + this.turnSeat;
            if (target.flags.dealtDamageTurnKey !== turnKey) this.drawCards(target, 1, '太极步');
          } else if (dcard.id === 'jindun') {
            const shieldN = 2 + (this.emberBurnedThisRound(target) > 0 ? 1 : 0);
            this.gainShield(target, shieldN, '烬盾');
            this.addLog('defend', `${target.name} 使用【烬盾】：获得 ${shieldN} 点护盾`, { actorId: target.id, targetId: user.id, cardId: 'jindun', amount: shieldN });
          } else if (dcard.id === 'bihuojue') {
            canceled = true;
            this.addLog('defend', `${target.name} 使用【避火诀】抵消了【${def.name}】`, { actorId: target.id, targetId: user.id, cardId: 'bihuojue' });
            const pool = this.cardsOfPlayer(target, true);
            if (this.emberBurnedThisRound(target) > 0 && pool.length) {
              const choice = await this.askChoice(target, 'bihuojue', '避火诀', '本回合焚烧过牌：可以弃1张牌，对伤害来源造成1点火焰伤害。', [
                { value: 'pay', label: '弃1张牌，对伤害来源造成1点火焰伤害' }, { value: 'skip', label: '不弃牌' }
              ], { cardId: 'bihuojue', sourceId: user.id });
              if (this.ended) return;
              if (choice === 'pay') {
                const picked = await this.chooseCardFrom(target, pool, 'bihuojueCard', '避火诀', '选择1张牌弃置，对伤害来源造成1点火焰伤害。', { meta: { cardId: 'bihuojue' } });
                if (this.ended) return;
                if (picked && !picked.skip && !picked.back) {
                  const paid = this.takeOwnCard(target, picked.uid);
                  if (paid) {
                    this.discardCard(target, paid);
                    this.addLog('trick', `${target.name} 的【避火诀】弃置【${CARD_BY_ID[paid.id].name}】，对 ${user.name} 造成1点火焰伤害`, { actorId: target.id, targetId: user.id, cardId: 'bihuojue' });
                    if (user && user.alive) await this.dealDamage(target, user, 1, { cardId: 'bihuojue', sourceType: 'defense', fire: true });
                  }
                }
              }
            }
          } else if (dcard.id === 'sihuifuyan') {
            canceled = true;
            this.addLog('defend', `${target.name} 使用【死灰复燃】抵消了【${def.name}】`, { actorId: target.id, targetId: user.id, cardId: 'sihuifuyan' });
      } else if (dcard.id === 'shizhi') {
        canceled = true;
        const marks = this.cardMarks(dcard);
        this.addLog('info', `${target.name} 用【时滞】抵消了【${def.name}】（刻痕 ${marks} 层）`, { actorId: target.id, targetId: user.id, cardId: 'shizhi', marks });
      } else if (dcard.id === 'qianchao') {
            canceled = true;
            this.addLog('trick', `${target.name} 使用【潜潮】，将 ${user.name} 的攻击反弹回去`, { actorId: target.id, targetId: user.id, cardId: 'qianchao' });
            let reply = 'damage';
            if (user.hand.length > 0) {
              reply = await this.askChoice(user, 'qianchao', '潜潮', `${target.name} 的【潜潮】将攻击反弹给你。选择弃 1 张手牌，或受到 1 点伤害。`, [
                { value: 'discard', label: '弃 1 张手牌' },
                { value: 'damage', label: '受到 1 点伤害' }
              ], { targetId: target.id, sourceId: target.id });
              if (this.ended) return;
            }
            if (reply === 'discard' && user.hand.length > 0) {
              const cards = await this.promptDiscardFor(user, 1, '潜潮', '弃 1 张手牌，令【潜潮】的反弹无效。');
              if (this.ended) return;
              if (cards.length > 0) {
                this.addLog('info', `${user.name} 弃 1 张手牌，化解了【潜潮】的反弹`, { actorId: user.id, targetId: target.id, cardId: 'qianchao' });
              } else {
                await this.dealDamage(target, user, 1, { cardId: 'qianchao', sourceType: 'trick' });
              }
            } else {
              this.addLog('trick', `【潜潮】反弹：${user.name} 受到 1 点伤害`, { actorId: target.id, targetId: user.id, cardId: 'qianchao' });
              await this.dealDamage(target, user, 1, { cardId: 'qianchao', sourceType: 'trick' });
            }
            if (!this.ended && target.alive && this.tideIsLow()) {
              this.addLog('info', `【潜潮】在退潮（深海）中生效：${target.name} 摸 ${1 + defenseBonus} 张牌`, { actorId: target.id, cardId: 'qianchao' });
              this.drawCards(target, 1 + defenseBonus, '潜潮');
            }
          }
          this.maybeLiushuixian(target, ddef.name);
          if (!this.ended) await this.triggerChronoMarkDamage(target, dcard, ddef);
          if (canceled) {
            await this.maybeCartRetry(user, def, cardInst, target, ctx);
            return;
          }
        }
      }
    }
    if (this.ended || !target.alive) return;
    const noArmorAtDamage = target.armor === 0;
    const attackDealt = await this.dealDamage(user, target, damage, { cardId: def.id, attack: true });
    if (def.id === 'tieqichongzhen' && noArmorAtDamage && attackDealt > 0 && !this.ended && user.alive) {
      this.drawCards(user, 1 + this.cardValueBonus(cardInst), '铁骑冲锋');
    }
    if (def.id === 'fenhuochanshen' && !this.ended && user.alive && user.resource >= 1) {
      const enemies = this.enemiesOf(user).filter(t => t.alive).sort((a, b) => a.hp - b.hp);
      const ordered = [...enemies, ...this.alivePlayers().filter(t => !enemies.some(e => e.id === t.id))];
      if (ordered.length) {
        const pay = await this.askChoice(user, 'emberSearingPay', '焚火缠身', '是否消耗1余烬，选择一名玩家施加焚火缠身？', [
          { value: 'yes', label: '消耗1余烬，施加焚火缠身' }, { value: 'no', label: '不消耗' }
        ], { cardId: def.id });
        if (this.ended) return;
        if (pay === 'yes') {
          const chosen = await this.askChoice(user, 'emberSearingTarget', '焚火缠身', '选择目标：其下两回合开始时，每回合受到1点伤害；可弃1张手牌解除。', ordered.map(t => ({ value: t.id, label: `${t.name}（${t.hp}/${t.maxHp}）` })), { cardId: def.id });
          if (this.ended) return;
          const marked = this.getPlayer(chosen);
          if (marked && marked.alive) {
            this.loseResource(user, 1, '焚火缠身');
            const existing = marked.buffs.find(b => b.stat === 'emberSearing');
            if (existing) existing.value = (Number(existing.value) || 0) + 2;
            else this.addBuff(marked, { stat: 'emberSearing', value: 2, label: '焚火缠身', harmful: true, sourceId: user.id, sourceCard: def.id });
            this.addLog('debuff', `${user.name} 的【焚火缠身】缠上 ${marked.name}：下两回合每回合开始受到1点伤害，可弃1张手牌解除`, { actorId: user.id, targetId: marked.id, cardId: def.id });
          }
        }
      }
    }
  }

  async dealDamage(source, target, amount, meta = {}) {
    if (this.ended || !target || !target.alive) return 0;
    const wasFullHp = target.hp >= target.maxHp;
    let dmg = Math.max(0, amount);
    if (this._markBonusCard) dmg += 1;
    let dealtBonus = 0;
    if (source && source.alive) dealtBonus = this.takeBuffSum(source, 'nextDealt');
    const takenMod = this.takeBuffSum(target, 'nextTaken');
    const turnTakenMod = this.sumBuff(target, 'takenModThisTurn');
    dmg = dmg + dealtBonus + takenMod + turnTakenMod;
    if (meta.fire && target.flags.emberFireVulnTurnKey === this.emberTurnKey()) {
      const fireVuln = Math.max(0, Number(target.flags.emberFireVuln) || 0);
      if (fireVuln > 0) {
        dmg += fireVuln;
        this.addLog('info', `${target.name} 的【引烬】使本次火焰伤害 +${fireVuln}`, { targetId: target.id, skillId: 'yinjin', amount: fireVuln });
      }
    }
    if (source && source.alive && source.equips.weapon && source.equips.weapon.id === 'fenxinzhiren' && Number(source.flags.emberBladeBonus) > 0 && !meta.noEmberBlade) {
      const bladeBonus = Math.max(0, Number(source.flags.emberBladeBonus) || 0);
      source.flags.emberBladeBonus = 0;
      dmg += bladeBonus;
      this.addLog('equip', `${source.name} 的【焚薪之刃】使本次伤害 +${bladeBonus}`, { actorId: source.id, cardId: 'fenxinzhiren', amount: bladeBonus });
    }
    if (turnTakenMod !== 0) this.addLog('info', `${target.name} 的【衡秤】使本回合受到的伤害 ${turnTakenMod > 0 ? '+' : ''}${turnTakenMod}`, { targetId: target.id });
    if (dealtBonus !== 0) this.addLog('info', `${source.name} 的【衡秤】使伤害 +${dealtBonus}`, { actorId: source.id });
    if (takenMod !== 0) this.addLog('info', `${target.name} 的【衡秤】使伤害 ${takenMod}`, { targetId: target.id });
    if (target.equips.armor && target.equips.armor.id === 'zhutiebanjia' && !target.flags.tiebanUsed) {
      target.flags.tiebanUsed = true;
      dmg = Math.max(0, dmg - 1);
      this.addLog('info', `${target.name} 的【铸铁板甲】抵消了 1 点伤害`, { targetId: target.id, cardId: 'zhutiebanjia' });
    }
    if (target.equips.armor && target.equips.armor.id === 'yinyangjing' && target.lastDamageReductionRound !== this.round) {
      target.lastDamageReductionRound = this.round;
      const before = dmg;
      dmg = Math.max(0, dmg - 1);
      this.addLog('info', `${target.name} 的【阴阳镜】抵消了 1 点伤害`, { targetId: target.id });
    }
    if (target.equips.armor && target.equips.armor.id === 'beilinkai' && dmg > 0 && target.hand.length > 0 && target.flags.beilinkaiTurnKey !== this.round + ':' + this.turnSeat) {
      target.flags.beilinkaiTurnKey = this.round + ':' + this.turnSeat;
      const choice = await this.askChoice(target, 'beilinkai', '贝鳞铠', '每回合首次受到伤害时，是否弃 1 张手牌，令本次伤害 -1？', [
        { value: 'discard', label: '弃 1 张手牌，伤害 -1' },
        { value: 'skip', label: '不发动' }
      ], { amount: dmg });
      if (this.ended) return 0;
      if (choice === 'discard') {
        const cards = await this.promptDiscardFor(target, 1, '贝鳞铠', '弃 1 张手牌，令本次伤害 -1。');
        if (this.ended) return 0;
        if (cards.length) {
          dmg = Math.max(0, dmg - 1);
          this.addLog('info', `${target.name} 的【贝鳞铠】弃掉 1 张手牌，抵消了 1 点伤害`, { targetId: target.id, cardId: 'beilinkai' });
        }
      }
    }
    if (target.equips.armor && target.equips.armor.id === 'xuwendoupeng' && dmg > 0 && target.hand.length > 0) {
      const choice = await this.askChoice(target, 'xuwendoupeng', '墟纹斗篷', '是否弃 1 张手牌，令本次伤害 -1？', [
        { value: 'discard', label: '弃 1 张手牌，伤害 -1' },
        { value: 'skip', label: '不发动' }
      ], { amount: dmg });
      if (this.ended) return 0;
      if (choice === 'discard') {
        const cards = await this.promptDiscardFor(target, 1, '墟纹斗篷', '弃 1 张手牌，令本次伤害 -1。');
        if (this.ended) return 0;
        if (cards.length) {
          dmg = Math.max(0, dmg - 1);
          const marks = this.cardMarks(cards[0]);
          if (marks > 0) this.gainShield(target, marks, '墟纹斗篷', { temporary: true });
          this.addLog('info', `${target.name} 的【墟纹斗篷】弃掉 1 张手牌，令本次伤害 -1${marks > 0 ? `，并获得 ${marks} 点临时护盾` : ''}`, { targetId: target.id, cardId: 'xuwendoupeng', amount: marks });
        }
      }
    }
    if (dmg > 0 && this.timeDamageMinusActive()) {
      dmg = Math.max(0, dmg - 1);
      this.addLog('info', `【万古凝】使 ${target.name} 受到的伤害 -1`, { targetId: target.id, cardId: 'wangguning' });
    }
    if (dmg > 0 && this.timeIsSeal() && this.hasAllyPassive(target, 'jingxu')) {
      const jxKey = this.round + ':' + this.turnSeat;
      if (target.flags.jingxuTurnKey !== jxKey) {
        target.flags.jingxuTurnKey = jxKey;
        dmg = Math.max(0, dmg - 1);
        this.addLog('info', `【静墟】使 ${target.name} 本回合首次受到的伤害 -1`, { targetId: target.id, skillId: 'jingxu' });
      }
    }
    if (dmg <= 0) {
      this.addLog('info', `${target.name} 免疫了这次伤害`, { targetId: target.id });
      return 0;
    }
    if (dmg > 0 && !this.summonEffectsSuppressed() && target.summons.some(s => s.type === 'timewraith' && s.hp > 0)) {
      const choice = await this.askChoice(target, 'timewraith', '时墟虚影', '是否让一个时墟虚影替你承受本次伤害并退场？', [
        { value: 'absorb', label: `让时墟虚影承受 ${dmg} 点伤害并退场` },
        { value: 'take', label: '自己承受' }
      ], { amount: dmg });
      if (this.ended) return 0;
      if (choice === 'absorb') {
        const wraith = target.summons.find(s => s.type === 'timewraith' && s.hp > 0);
        if (wraith) {
          target.summons = target.summons.filter(s => s.uid !== wraith.uid);
          this.addLog('absorb', `${target.name} 的【时墟虚影】替其承受了 ${dmg} 点伤害并退场`, { actorId: target.id, targetId: target.id, amount: dmg, summonId: wraith.uid });
          return 0;
        }
      }
    }
    if (dmg > 0 && !this.summonEffectsSuppressed()) {
      const guard = target.summons.find(s => s.type === 'jinwei' && s.hp > 0);
      if (guard && target.flags.emberJinweiGuardTurnKey !== this.emberTurnKey()) {
        const choice = await this.askChoice(target, 'jinwei', '烬卫', `是否让【烬卫】替 ${target.name} 承受 1 点伤害？（每回合限 1 次）`, [
          { value: 'absorb', label: '让烬卫替你承受 1 点伤害' },
          { value: 'take', label: '自己承受本次伤害' }
        ], { amount: dmg, summonId: guard.uid, cardId: 'jinwei' });
        if (this.ended) return 0;
        if (choice === 'absorb') {
          const current = target.summons.find(s => s.uid === guard.uid && s.type === 'jinwei' && s.hp > 0) || guard;
          target.flags.emberJinweiGuardTurnKey = this.emberTurnKey();
          this.addLog('absorb', `${target.name} 的【烬卫】替其承受了 1 点伤害`, { actorId: target.id, targetId: target.id, amount: 1, summonId: current.uid, summonType: 'jinwei' });
          await this.damageSummon(source, current, 1, meta);
          dmg -= 1;
          if (dmg <= 0) return 0;
        }
      }
    }
    if (dmg > 0 && !this.summonEffectsSuppressed()) {
      const guard = target.summons.find(s => s.type === 'xuanzu' && s.hp > 0);
      if (guard) {
        const canBlock = Math.min(dmg, Math.max(0, Number(guard.hp) || 0));
        if (canBlock > 0) {
          const choice = await this.askChoice(target, 'xuanzuAbsorb', '玄枢阵盘',
            `是否让玄枢阵盘主动为 ${target.name} 抵挡本次伤害？（最多抵挡 ${canBlock} 点，当前耐久 ${guard.hp}/${guard.maxHp}）`,
            [
              { value: 'absorb', label: `让玄枢阵盘抵挡 ${canBlock} 点伤害` },
              { value: 'take', label: '自己承受本次伤害' }
            ], { amount: dmg, absorb: canBlock, summonId: guard.uid });
          if (this.ended) return 0;
          if (choice === 'absorb') {
            const current = target.summons.find(s => s.uid === guard.uid && s.type === 'xuanzu' && s.hp > 0) || guard;
            const blocked = Math.min(dmg, Math.max(0, Number(current.hp) || 0));
            if (blocked > 0) {
              this.addLog('absorb', `${target.name} 的【玄枢阵盘】主动替其抵挡 ${blocked} 点伤害，剩余耐久 ${Math.max(0, current.hp - blocked)}/${current.maxHp}`, { actorId: target.id, targetId: target.id, amount: blocked, summonId: current.uid, summonType: 'xuanzu' });
              await this.damageSummon(source, current, blocked, meta);
              dmg -= blocked;
              if (dmg <= 0) return 0;
            }
          }
        }
      }
    }
    if (target.minions.length > 0) {
      const maxAbsorb = Math.min(target.minions.length, dmg);
      const choice = await this.askChoice(target, 'absorb', '木乃伊替主',
        `是否让木乃伊替 ${target.name} 承受伤害？每个木乃伊可承受 1 点（当前 ${target.minions.length} 个，本次最多可挡 ${maxAbsorb} 点），其余伤害仍会结算。`,
        [{ value: 'absorb', label: `让木乃伊承伤（最多挡 ${maxAbsorb} 点）` }, { value: 'take', label: '不使用木乃伊' }], { amount: dmg, maxAbsorb });
      if (this.ended) return 0;
      if (choice === 'absorb') {
        const n = Math.min(target.minions.length, dmg);
        target.minions.splice(target.minions.length - n, n);
        dmg -= n;
        this.addLog('absorb', `${target.name} 的 ${n} 个木乃伊承受了 ${n} 点伤害并退场`, { actorId: target.id, amount: n });
        if (dmg <= 0) return 0;
      }
    }
    let incoming = dmg;
    let tempShieldLoss = 0;
    let shieldLoss = 0;
    if (target.tempShield > 0) {
      tempShieldLoss = Math.min(target.tempShield, dmg);
      target.tempShield -= tempShieldLoss;
      dmg -= tempShieldLoss;
    }
    if (target.shield > 0 && dmg > 0) {
      shieldLoss = Math.min(target.shield, dmg);
      target.shield -= shieldLoss;
      dmg -= shieldLoss;
    }
    if (tempShieldLoss > 0) this.addLog('shield', `${target.name} 的临时护盾抵消了 ${tempShieldLoss} 点伤害`, { targetId: target.id, amount: tempShieldLoss });
    if (shieldLoss > 0) this.addLog('shield', `${target.name} 的护盾抵消了 ${shieldLoss} 点伤害`, { targetId: target.id, amount: shieldLoss });
    let armorLoss = 0;
    let xuanzuReflect = false;
    if (target.armor > 0 && dmg > 0) {
      armorLoss = Math.min(target.armor, dmg);
      target.armor -= armorLoss;
      dmg -= armorLoss;
    }
    let hpLoss = dmg;
    // 补位 AI 是陪练：整局对所有真人的实际伤害总量最多 2 点，并且永远留 1 点体力，
    // 不主动打出致命一击。只限制在线房间明确标记 filledAI 的机器，不影响普通 AI 对战。
    if (source && source.isAI && source.filledAI && target && !target.isAI) {
      const already = Number(source.filledAIDamageToHumans) || 0;
      const budget = Math.max(0, 2 - already);
      const safe = Math.max(0, target.hp - 1);
      const allowed = Math.min(hpLoss, budget, safe);
      if (allowed < hpLoss) {
        this.addLog('info', `${source.name} 是 2v2 补位陪练 AI：本局对真人最多造成 2 点伤害，且不会打出致命一击，本次收手。`, { actorId: source.id, targetId: target.id, aiMercy: true });
        hpLoss = allowed;
        incoming = tempShieldLoss + shieldLoss + armorLoss + hpLoss;
      }
      source.filledAIDamageToHumans = already + hpLoss;
    }
    if (armorLoss > 0) this.addLog('armor', `${target.name} 的护甲抵消了 ${armorLoss} 点伤害`, { targetId: target.id, amount: armorLoss });
    if (armorLoss > 0 && target.flags.xuanzuReflect) {
      delete target.flags.xuanzuReflect;
      xuanzuReflect = true;
      this.addLog('skill', `${target.name} 的【玄枢·玄甲阵】借护甲反震，将对伤害来源造成 1 点伤害`, { actorId: target.id, skillId: 'xuanzu', cardId: 'xuanzu', amount: 1 });
    }
    if (hpLoss > 0) target.hp -= hpLoss;
    target.stats.damageTaken += incoming;
    if (source) {
      source.stats.damageDealt += incoming;
      source.stats.maxHit = Math.max(Number(source.stats.maxHit) || 0, incoming);
      if (incoming > 0) source.flags.dealtDamageTurnKey = this.round + ':' + this.turnSeat;
    }
    const parts = [];
    if (tempShieldLoss + shieldLoss > 0) parts.push(`护盾 -${tempShieldLoss + shieldLoss}`);
    if (armorLoss > 0) parts.push(`护甲 -${armorLoss}`);
    if (hpLoss > 0) parts.push(`体力 -${hpLoss}`);
    this.addLog('damage', `${source ? source.name + ' 对 ' : ''}${target.name} 造成 ${incoming} 点伤害${parts.length ? `（${parts.join('，')}）` : ''}`, {
      actorId: source ? source.id : null, targetId: target.id, amount: incoming, hpLoss, armorLoss, cardId: meta.cardId || null, sourceType: meta.sourceType || (meta.attack ? 'attack' : 'effect')
    });
    this.triggerZhengqiAfterDamage(source, meta, incoming);
    // after-damage triggers
    if (hpLoss > 0 && this.hasSkill(target, 'gujiao')) {
      this.addTideMarks(target, hpLoss, '固礁');
    }
    if (hpLoss > 0 && target.hp > 0 && this.hasSkill(target, 'xihui') && target.hand.length && !this.ended) {
      const options = target.hand.map(c => ({ value: c.uid, label: `将【${CARD_BY_ID[c.id] ? CARD_BY_ID[c.id].name : '手牌'}】置于牌堆顶` }));
      options.push({ value: 'skip', label: '不发动【汐回】' });
      const choice = await this.askChoice(target, 'xihui', '汐回', '你受到了伤害，可以将 1 张手牌置于牌堆顶。', options);
      if (!this.ended && target.alive && choice !== 'skip') {
        const idx = target.hand.findIndex(c => c.uid === choice);
        if (idx >= 0) {
          const card = target.hand.splice(idx, 1)[0];
          target.drawPile.push(card);
          this.addLog('skill', `${target.name} 发动【汐回】，将 1 张手牌置于牌堆顶`, { actorId: target.id, skillId: 'xihui' });
        }
      }
    }
    if (target.equips.armor && target.equips.armor.id === 'niebuhujia' && target.alive) {
      const nbKey = this.round + ':' + this.turnSeat;
      if (target.flags.niebuTurnKey !== nbKey) {
        target.flags.niebuTurnKey = nbKey;
        target.flags.niebuTurnCount = 0;
      }
      if ((Number(target.flags.niebuTurnCount) || 0) < 2) {
        target.flags.niebuTurnCount++;
        await this.gainResource(target, 1, '涅布护甲');
      }
    }
    if (source && source.alive && this.hasSkill(source, 'duoqi') && target.alive && !source.flags.duoqiUsed) {
      source.flags.duoqiUsed = true;
      this.drawCards(source, 1, '夺旗');
    }
    if (target.hp <= 0) await this.handleDying(target, source, '伤害');
    if (wasFullHp && !target.alive && source && source.stats) {
      source.stats.fullHpKills = (Number(source.stats.fullHpKills) || 0) + 1;
      this.addLog('info', `${source.name} 一击击败了满体力的 ${target.name}`, { actorId: source.id, targetId: target.id, fullHpKill: true });
    }
    if (xuanzuReflect && !this.ended && source && source.alive) {
      await this.dealDamage(target, source, 1, { sourceType: 'skill', cardId: 'xuanzu' });
    }
    return incoming;
  }

  async handleDying(p, source, reason) {
    if (this.ended || !p.alive) return;
    const resolvedHealCards = [];
    while (p.hp <= 0 && !this.ended) {
      const noHeal = this.global.noHealTurnKey === this.round + ':' + this.turnSeat;
      const rebornPool = this.cardsOfPlayer(p, true);
      const options = noHeal ? [] : p.hand.filter(c => c.id === 'shennongdan' || (c.id === 'yongshengdao' && p.resource > 0) || c.id === 'maizhoubuji' || c.id === 'shiyu'
        || (c.id === 'sihuifuyan' && rebornPool.filter(x => x.uid !== c.uid).length >= 2));
      // 濒死时可消耗汐痕发动【沉驻】自救（1枚→回复1点体力）；该濒死自救每回合限一次。
      const chenzhuKey = this.round + ':' + this.turnSeat;
      const canChenzhu = !noHeal && this.hasSkill(p, 'chenzhu') && p.tideMarks > 0 && p.flags.chenzhuDyingTurnKey !== chenzhuKey;
      if (canChenzhu) options.push({ skillId: 'chenzhu', label: '沉驻：消耗 1 枚汐痕，回复 1 点体力' });
      if (!options.length) {
        await this.eliminatePlayer(p, source, '体力耗尽');
        return;
      }
      const resp = await this.ask(p, {
        kind: 'dying', title: '濒死',
        text: `${p.name} 体力降至 ${p.hp}，是否使用恢复牌或消耗汐痕发动【沉驻】自救？${source ? `（来自 ${source.name} 的伤害）` : ''}`,
        options: options.map(o => o.skillId === 'chenzhu' ? { skillId: 'chenzhu', label: o.label } : ({ cardUid: o.uid, cardId: o.id, marks: this.cardMarks(o) }))
      });
      if (this.ended) return;
      if (!resp || resp.type !== 'heal') {
        await this.eliminatePlayer(p, source, '未获救治');
        return;
      }
      if (resp.skillId === 'chenzhu') {
        if (!this.hasSkill(p, 'chenzhu') || p.tideMarks <= 0 || p.flags.chenzhuDyingTurnKey === chenzhuKey) continue;
        p.tideMarks -= 1;
        p.flags.chenzhuDyingTurnKey = chenzhuKey;
        p.skillUsed.chenzhu = true;
        p.stats.skillsUsed++;
        this.heal(p, 1, '沉驻');
        this.addLog('skill', `${p.name} 在濒死状态发动【沉驻】，消耗 1 枚汐痕并回复 1 点体力（剩余汐痕 ${p.tideMarks}）`, { actorId: p.id, skillId: 'chenzhu', amount: 1, tideMarks: p.tideMarks });
        continue;
      }
      const idx = p.hand.findIndex(c => c.uid === resp.cardUid);
      if (idx < 0) continue;
      const card = p.hand.splice(idx, 1)[0];
      const def = CARD_BY_ID[card.id];
      this.applyPlayMarkEffects(p, card, def);
      this.addLog('play', `${p.name} 使用【${def.name}】自救`, { actorId: p.id, cardId: def.id, kind: def.kind });
      this.noteCardUsed(p);
      if (this.tutorial && !p.isAI) { this.tutorial.steps.heal = true; this.tutorial.steps.play = true; }
      const previousBonus = this._markBonusCard || null;
      if (this.cardValueBonus(card)) this._markBonusCard = card;
      if (card.id === 'shennongdan') {
        this.applyShennongdan(p);
      } else if (card.id === 'maizhoubuji') {
        this.heal(p, 1, '麦粥补给');
      } else if (card.id === 'shiyu') {
        this.heal(p, 1, '时愈');
      } else if (card.id === 'sihuifuyan') {
        const pool = this.cardsOfPlayer(p, true).filter(x => x.uid !== card.uid);
        const pickedBurn = await this.chooseBurnCardsFromPool(p, pool, 2, '死灰复燃');
        if (this.ended) return;
        if (pickedBurn.length === 2) {
          await this.burnCards(p, pickedBurn, '死灰复燃');
          if (this.ended) return;
          this.heal(p, Math.max(0, 2 - p.hp), '死灰复燃');
          this.addLog('heal', `${p.name} 在濒死状态发动【死灰复燃】：焚烧2张牌，回至2点体力`, { actorId: p.id, cardId: 'sihuifuyan' });
        }
      } else {
        this.loseResource(p, 1, '永生祷');
        this.heal(p, 1, '永生祷');
      }
      this._markBonusCard = previousBonus;
      this.discardCard(p, card);
      await this.applyShengyi(p, def);
      this.maybeLiushuixian(p, def.name);
      resolvedHealCards.push({ card, def });
    }
    if (p.alive && !this.ended) {
      for (const item of resolvedHealCards) {
        if (this.ended) break;
        await this.triggerChronoMarkDamage(p, item.card, item.def);
      }
    }
  }

  async eliminatePlayer(p, source, reason) {
    if (!p.alive) return;
    if (this.afkVote && this.afkVote.targetId === p.id) {
      if (this.afkVoteTimer) { clearTimeout(this.afkVoteTimer); this.afkVoteTimer = null; }
      this.afkVote = null;
    }
    p.alive = false;
    p.hp = Math.min(p.hp, 0);
    this.addLog('death', `${p.name} 出局${reason ? `（${reason}）` : ''}`, { actorId: p.id, targetId: p.id, sourceId: source ? source.id : null });
    if (source && source.id !== p.id) source.stats.kills++;
    if (this.mode === 'lord' && p.role) {
      p.roleRevealed = true;
      this.addLog('reveal', `${p.name} 的身份揭示：${ROLE_NAMES[p.role]}`, { actorId: p.id, targetId: p.id, role: p.role });
    }
    for (const c of p.hand) this.discardCard(p, c);
    p.hand = [];
    for (const slot of Object.keys(p.equips)) {
      if (p.equips[slot]) { this.discardCard(p, p.equips[slot]); p.equips[slot] = null; }
    }
    for (const d of p.delayed) if (!d.ephemeral) this.discardCard(p, d.card ? { ...d.card, resolved: true } : { uid: d.uid, id: d.id });
    p.delayed = [];
    p.minions = [];
    p.summons = [];
    p.buffs = [];
    this.removeExpiredBuffs(p.seat);
    this.addLog('discard', `${p.name} 的牌与装备进入了弃牌堆`, { actorId: p.id });
    if (this.mode === 'lord') {
      // 三国杀经典身份局奖惩：击杀反贼摸 3 张；主公误杀忠臣需弃掉全部手牌与装备。
      if (p.role === 'rebel' && source && source.alive && source.id !== p.id) {
        this.drawCards(source, 3, '击杀反贼');
        this.addLog('info', `${source.name} 击杀了反贼 ${p.name}，摸 3 张牌`, { actorId: source.id, targetId: p.id });
      } else if (p.role === 'loyalist' && source && source.alive && source.role === 'lord' && source.id !== p.id) {
        const hand = source.hand.splice(0);
        for (const c of hand) this.discardCard(source, c);
        for (const slot of Object.keys(source.equips)) {
          if (source.equips[slot]) { this.discardCard(source, source.equips[slot]); source.equips[slot] = null; }
        }
        this.addLog('info', `${source.name} 误杀了忠臣 ${p.name}，弃置全部手牌与装备`, { actorId: source.id, targetId: p.id });
      }
      this.checkLordVictory('身份对局结算');
    } else {
      const alive = this.alivePlayers();
      const teams = new Set(alive.map(x => x.team));
      if (alive.length === 0) {
        this.finishGame(null, '无人存活');
      } else if (teams.size === 1) {
        this.finishGame(alive[0].team, '敌方全员出局');
      }
    }
  }

  removeNegatives(target) {
    let removed = 0;
    const kept = [];
    for (const d of target.delayed) {
      if (d.id === 'tianping') {
        removed++;
        const owner = this.getPlayer(d.ownerId);
        this.discardCard(owner || target, d.card ? { ...d.card, resolved: true } : { uid: d.uid, id: d.id });
      } else kept.push(d);
    }
    target.delayed = kept;
    const buffsBefore = target.buffs.length;
    target.buffs = target.buffs.filter(b => !b.harmful || b.undiscardable === true);
    removed += buffsBefore - target.buffs.length;
    if (target.flags.cannotAttackThisTurn) { target.flags.cannotAttackThisTurn = false; removed++; }
    return removed;
  }

  async discardPhase(p, allowBack = false) {
    const limit = Math.max(0, p.hp);
    const need = p.hand.length - limit;
    if (need <= 0) return false;
    const resp = await this.ask(p, {
      kind: 'discard', need, title: '弃牌阶段', allowBack: !!allowBack,
      text: `${p.name} 需要弃掉 ${need} 张手牌（手牌上限 ${limit}）。`,
      options: p.hand.map(c => c.uid)
    });
    if (this.ended) return false;
    if (resp && resp.type === 'discardBack' && allowBack) return true;
    const uids = Array.isArray(resp.cardUids) ? resp.cardUids : [];
    let discarded = 0;
    for (const uid of uids) {
      if (discarded >= need) break;
      const idx = p.hand.findIndex(c => c.uid === uid);
      if (idx >= 0) { this.discardCard(p, p.hand.splice(idx, 1)[0]); discarded++; }
    }
    // safety: if for some reason not enough were discarded, discard from the end
    while (discarded < need && p.hand.length > limit) {
      this.discardCard(p, p.hand.pop()); discarded++;
    }
    if (discarded > 0) this.addLog('discard', `${p.name} 弃掉了 ${discarded} 张牌`, { actorId: p.id, amount: discarded });
    if (discarded > 0 && !this.ended) await this.triggerHuixiang(p, '弃牌阶段');
    return false;
  }

  // ------------------------------ preset quick chat / emoji ------------------------------
  quickChat(playerId, item, toPlayerId = null) {
    const p = this.getPlayer(playerId);
    if (!p) throw new GameError('你不在当前对局中');
    if (!item || !item.text) throw new GameError('评论内容不能为空');
    if (!item.key) item = { ...item, key: 'free' };
    const text = String(item.text);
    if (!text.trim()) throw new GameError('评论内容不能为空');
    if (Array.from(text).length > 120) throw new GameError('评论最多 120 个字');
    const now = Date.now();
    if (now - (this.chatLastAt.get(playerId) || 0) < 2500) {
      throw new GameError('评论冷却中，稍等片刻再发');
    }
    const count = this.chatCounts.get(playerId) || 0;
    if (count >= 20) throw new GameError('本局评论已达上限');
    let privateTarget = null;
    if (toPlayerId) {
      const q = this.getPlayer(String(toPlayerId));
      if (!q || q.isAI) throw new GameError('私聊对象必须是对局中的真人玩家');
      if (q.id === p.id) throw new GameError('不能私聊自己');
      privateTarget = { toId: q.id, toName: q.name };
    }
    this.chatLastAt.set(playerId, now);
    this.chatCounts.set(playerId, count + 1);
    const msg = { from: p.id, name: p.name, text: item.text, key: item.key, emoji: !!item.emoji, ts: now, ...(privateTarget || {}) };
    this.chat.push(msg);
    if (this.chat.length > 120) this.chat.shift();
    if (!privateTarget) this.addLog('chat', `${p.name}：${item.text}`, { actorId: p.id, chatKey: item.key, emoji: !!item.emoji, message: item.text });
    this.notify();
  }

  // ------------------------------ harmless battle interactions ------------------------------
  throwItem(senderId, targetId, kind) {
    if (this.ended) throw new GameError('对局已经结束');
    if (!['tomato', 'egg'].includes(kind)) throw new GameError('只能丢番茄或鸡蛋');
    const sender = this.getPlayer(senderId);
    const target = this.getPlayer(targetId);
    if (!sender || !target) throw new GameError('目标不在对局中');
    if (sender.id === target.id) throw new GameError('不能向自己丢东西');
    const now = Date.now();
    if (!this.lastThrowAt) this.lastThrowAt = Object.create(null);
    if (now - (this.lastThrowAt[senderId] || 0) < 250) throw new GameError('慢一点，东西还在飞呢');
    this.lastThrowAt[senderId] = now;
    if (kind === 'tomato') {
      sender.stats.tomatoesThrown = (sender.stats.tomatoesThrown || 0) + 1;
      target.stats.tomatoesReceived = (target.stats.tomatoesReceived || 0) + 1;
    } else {
      sender.stats.eggsThrown = (sender.stats.eggsThrown || 0) + 1;
      target.stats.eggsReceived = (target.stats.eggsReceived || 0) + 1;
    }
    const itemName = kind === 'tomato' ? '番茄' : '鸡蛋';
    this.addLog('interaction', `${sender.name} 向 ${target.name} 丢了一个${itemName}`, {
      actorId: sender.id, targetId: target.id, kind
    });
    this.notify();
    return { senderId: sender.id, targetId: target.id, kind };
  }

  // ------------------------------ finish / surrender ------------------------------
  finishGame(winnerTeam, reason) {
    if (this.ended) return;
    this.ended = true;
    this.endedAt = Date.now();
    this.winnerTeam = winnerTeam;
    this._clearPendingTimer();
    this.turnDeadline = null;
    if (this.afkVoteTimer) { clearTimeout(this.afkVoteTimer); this.afkVoteTimer = null; }
    this.afkVote = null;
    let winner = '平局';
    if (winnerTeam) {
      winner = this.mode === 'lord'
        ? ({ A: '主公方', B: '反贼', C: '内奸' }[winnerTeam] || `队伍 ${winnerTeam}`) + ' 获胜'
        : `队伍 ${winnerTeam} 获胜`;
    }
    this.addLog('end', `对局结束：${winner}${reason ? `（${reason}）` : ''}`, { winnerTeam });
    if (this.tutorial && winnerTeam && this.players.some(p => !p.isAI && p.team === winnerTeam)) {
      this.tutorial.steps.win = true;
    }
    try { this.onEnd(this.getResult()); } catch (e) { console.error('[onEnd]', e); }
    this.notify();
  }

  surrender(playerId) {
    if (this.ended) throw new GameError('对局已经结束');
    const p = this.getPlayer(playerId);
    if (!p || !p.alive) throw new GameError('你已不在对局中');
    this._clearPendingTimer();
    if (this.pending) { this.pending = null; }
    this.addLog('info', `${p.name} 选择认输`, { actorId: p.id });
    for (const q of this.players.filter(x => x.alive && x.team === p.team)) {
      if (this.ended) break;
      q.surrendered = true;
      this.eliminatePlayer(q, null, '认输');
    }
    if (!this.ended) {
      if (this.mode === 'lord') this.checkLordVictory('认输');
      else {
        const alive = this.alivePlayers();
        if (alive.length) this.finishGame(alive[0].team, '认输');
      }
    }
  }
}

module.exports = { Game, GameError };
