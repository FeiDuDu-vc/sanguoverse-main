'use strict';

const { CARD_BY_ID, HERO_BY_ID } = require('./catalog');

function keepValue(game, p, cardId) {
  const def = CARD_BY_ID[cardId];
  if (!def) return 10;
  let v = 40;
  switch (def.kind) {
    case 'attack': v = 62; break;
    case 'defense': v = 48 + (p.hp <= 2 ? 14 : 0); break;
    case 'heal': v = 55 + (p.maxHp - p.hp) * 5; break;
    case 'basic': v = 54; break;
    case 'equip': v = 52; break;
    case 'resource': v = 60; break;
    case 'event': v = 58; break;
    case 'trick': v = 58; break;
    case 'universal': v = 56; break;
    default: v = 30;
  }
  if (cardId === 'pozhensuo') v += 8;
  if (cardId === 'fangfan' || cardId === 'taijibu') v += p.armor > 0 ? -4 : 4;
  if (cardId === 'sinan' || cardId === 'yongshengshangguan') v += 6;
  return v;
}

function knownAlly(game, p, t) {
  if (!t) return false;
  if (t.id === p.id) return true;
  if (game.mode !== 'lord') return t.team === p.team;
  // 主公身份局：AI 不应读取暗牌队友。自己始终已知；忠臣知道公开的主公；主公 / 反贼 / 内奸不认识其他同阵营角色。
  if (p.role === 'loyalist' && t.role === 'lord') return true;
  return false;
}
function targetAlive(t) {
  return !!(t && (t.isSummon ? t.hp > 0 : t.alive));
}
function targetEffectiveHp(t) {
  if (!t) return 0;
  if (t.isSummon) return t.hp;
  return t.hp + t.armor + (t.shield || 0) + (t.tempShield || 0) + (t.minions ? t.minions.length * 2 : 0);
}
function targetThreat(t) {
  if (!t) return 0;
  if (t.isSummon) return t.type === 'ballista' ? 16 : (t.type === 'spinner' ? 12 : (t.type === 'timewraith' ? 8 : 8));
  return (t.minions ? t.minions.length * 8 : 0) + (t.summons ? t.summons.filter(s => s.type === 'timewraith').length * 12 : 0) + (t.buffs ? t.buffs.filter(b => b.harmful).length * 0.1 : 0);
}

// Public-information-only threat estimate used by the expert tier. It deliberately never reads
// an opponent's hidden hand cards: only visible hp/armor/equipment/summons/hand count.
function expertThreat(game, p, t) {
  if (!t) return 0;
  let v = targetThreat(t) + (Number(t.handCount) || 0) * 1.6;
  v += (Number(t.armor) || 0) * 1.2 + (Number(t.shield) || 0) + (Number(t.tempShield) || 0);
  v += Object.values(t.equips || {}).filter(Boolean).length * 2.8;
  if (Number(t.resource) >= 1) v += 2.5;
  if (Number(t.hp) <= 2) v += 4;
  const alive = game.alivePlayers ? game.alivePlayers() : [];
  const idx = alive.findIndex(x => x.id === p.id);
  if (idx >= 0 && alive.length > 1) {
    const next = alive[(idx + 1) % alive.length];
    if (next && next.team !== p.team && game.mode !== 'lord' && next.seat != null && t.seat === next.seat) v += 3.5;
  }
  return v;
}

function enemyWithLowestEffectiveHp(game, p, targets) {
  if (!targets.length) return null;
  return targets.slice().sort((a, b) => {
    const ea = targetEffectiveHp(a);
    const eb = targetEffectiveHp(b);
    return ea - eb || a.seat - b.seat;
  })[0];
}

function attackTargetChoice(game, p, action, easy) {
  const valid = (action.targets ? action.targets.valid : []).map(id => game.getTargetEntity(id)).filter(targetAlive);
  if (!valid.length) return null;
  if (easy) return valid[Math.floor(Math.random() * valid.length)];
  const cardInst = action.cardUid ? p.hand.find(c => c.uid === action.cardUid) : null;
  return valid.slice().sort((a, b) => {
    const da = game.estimateAttackDamage(p, action.cardId, a, cardInst);
    const db = game.estimateAttackDamage(p, action.cardId, b, cardInst);
    const effectiveA = targetEffectiveHp(a);
    const effectiveB = targetEffectiveHp(b);
    const killA = da >= effectiveA ? 30 : 0;
    const killB = db >= effectiveB ? 30 : 0;
    const expert = p.difficulty === 'expert';
    const scoreA = da * 8 + killA - effectiveA * 0.6 + (expert ? expertThreat(game, p, a) * 1.5 : -targetThreat(a));
    const scoreB = db * 8 + killB - effectiveB * 0.6 + (expert ? expertThreat(game, p, b) * 1.5 : -targetThreat(b));
    return scoreB - scoreA || (a.seat || 0) - (b.seat || 0);
  })[0];
}

function pickTarget(game, p, action, easy) {
  const targets = (action.targets ? action.targets.valid : []).map(id => game.getTargetEntity(id)).filter(targetAlive);
  if (!targets.length) return null;
  const enemies = targets.filter(t => !t.isSummon && !knownAlly(game, p, t));
  const allies = targets.filter(t => !t.isSummon && knownAlly(game, p, t));
  const skillId = action.skillId;
  if (action.type === 'playCard') {
    switch (action.cardId) {
      case 'pozhensuo':
      case 'mingji':
      case 'dundazuoye':
      case 'langji':
      case 'tieqichongzhen':
      case 'shici':
      case 'jinren':
      case 'xinhuozhan':
      case 'fenhuochanshen':
        return attackTargetChoice(game, p, action, easy)?.id || null;
      case 'maizhoubuji': {
        const t = targets.slice().sort((a, b) => (a.maxHp - a.hp) - (b.maxHp - b.hp) || a.hp - b.hp)[0];
        return t ? t.id : null;
      }
      case 'bagongtinggong': {
        const t = enemies.slice().sort((a, b) => (a.hp + a.armor) - (b.hp + b.armor) || (b.handCount - a.handCount))[0];
        return t ? t.id : null;
      }
      case 'dawufengsuo': {
        const t = enemies.slice().sort((a, b) => (b.handCount + b.hp) - (a.handCount + a.hp))[0];
        return t ? t.id : null;
      }
      case 'weiweijiuzhao': {
        const t = enemies.slice().sort((a, b) => (b.handCount + b.hp) - (a.handCount + a.hp))[0];
        return t ? t.id : null;
      }
      case 'wangji': {
        const t = enemyWithLowestEffectiveHp(game, p, enemies);
        return t ? t.id : null;
      }
      case 'tianping': {
        const t = enemies.slice().sort((a, b) => (b.hp + b.handCount) - (a.hp + a.handCount))[0];
        return t ? t.id : null;
      }
      case 'shiguanchenmian':
      case 'jingzhilaolong':
      case 'shenyuanhuixiang': {
        const t = enemies.slice().sort((a, b) => (b.hp + b.handCount) - (a.hp + a.handCount))[0];
        return t ? t.id : null;
      }
      case 'fanjianji': {
        if (enemies.length < 2) return null;
        const t = enemies.slice().sort((a, b) => (a.hp + a.armor) - (b.hp + b.armor))[0];
        return t ? t.id : null;
      }
      case 'anliu': {
        const t = enemies.filter(x => x.handCount > 0).sort((a, b) => b.handCount - a.handCount)[0];
        return t ? t.id : null;
      }
      case 'liexiyin': {
        const candidates = allies.filter(t => t.hand.length > 0);
        if (!candidates.length) return null;
        candidates.sort((a, b) => (b.civ === 'chrono' ? 1 : 0) - (a.civ === 'chrono' ? 1 : 0) || game.markTotalOf(b) - game.markTotalOf(a));
        return candidates[0].id;
      }
      case 'shizhuan': {
        const candidates = allies.filter(t => t.hand.length >= 2 && game.markedCardsOf(t).length > 0);
        if (!candidates.length) return null;
        candidates.sort((a, b) => (b.civ === 'chrono' ? 1 : 0) - (a.civ === 'chrono' ? 1 : 0) || game.markTotalOf(b) - game.markTotalOf(a));
        return candidates[0].id;
      }
      case 'jingzuixiang': {
        const candidates = targets.filter(t => knownAlly(game, p, t));
        if (!candidates.length) return null;
        candidates.sort((a, b) => (a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))
          || (game.bodyNegativeOptions ? game.bodyNegativeOptions(b).length - game.bodyNegativeOptions(a).length : 0) || (a.id === p.id ? -1 : 1));
        return candidates[0].id;
      }
      case 'shijihui': {
        const t = enemyWithLowestEffectiveHp(game, p, enemies);
        return t ? t.id : null;
      }
      case 'chuniwuqi': {
        const candidates = enemies.filter(t => Object.values(t.equips || {}).some(Boolean));
        if (!candidates.length) return null;
        const value = (t) => Object.values(t.equips || {}).filter(Boolean).reduce((s, c) => s + keepValue(game, t, c.id), 0);
        candidates.sort((a, b) => value(b) - value(a));
        return candidates[0] ? candidates[0].id : null;
      }
      default:
        return targets[0] ? targets[0].id : null;
    }
  }
  if (skillId === 'diaobing' || skillId === 'dujun') {
    if (!allies.length) return null;
    return allies.sort((a, b) => b.handCount - a.handCount)[0].id;
  }
  if (skillId === 'gugong') {
    const teammates = allies.filter(a => a.id !== p.id);
    const pool = teammates.length ? teammates : allies;
    if (!pool.length) return null;
    return pool.sort((a, b) => b.handCount - a.handCount)[0].id;
  }
  if (skillId === 'buzhen') {
    // 自己或队友：优先保护血量最低者
    return allies.slice().sort((a, b) => a.hp - b.hp || b.hp - a.hp)[0]?.id || null;
  }
  if (skillId === 'jingsi') {
    const candidates = targets.filter(t => knownAlly(game, p, t));
    if (!candidates.length) return null;
    const score = t => (t.delayed.filter(d => d.id === 'tianping').length * 5 + t.buffs.filter(b => b.harmful).length * 3 + (t.flags.cannotAttackThisTurn ? 4 : 0));
    return candidates.sort((a, b) => score(b) - score(a))[0].id;
  }
  if (skillId === 'yinlang') {
    const candidates = targets.filter(t => knownAlly(game, p, t) && t.id !== p.id);
    if (!candidates.length) return null;
    return candidates.sort((a, b) => a.handCount - b.handCount)[0].id;
  }
  if (skillId === 'poxi') {
    const candidates = targets.filter(t => knownAlly(game, p, t) && t.hand.length > 0);
    if (!candidates.length) return null;
    candidates.sort((a, b) => game.markTotalOf(b) - game.markTotalOf(a));
    return candidates[0].id;
  }
  if (skillId === 'guirun') {
    const candidates = targets.filter(t => knownAlly(game, p, t) && game.markedCardsOf(t).length > 0);
    if (!candidates.length) return null;
    candidates.sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || game.markTotalOf(b) - game.markTotalOf(a));
    return candidates[0].id;
  }
  return targets[0].id;
}

function pickCostCard(game, p, action, targetId) {
  if (!action.costCards) return null;
  const cards = action.costCards.valid.map(uid => p.hand.find(c => c.uid === uid)).filter(Boolean);
  if (!cards.length) return null;
  let target = targetId ? game.getPlayer(targetId) : null;
  if ((action.skillId === 'diaobing' || action.skillId === 'gugong') && target && knownAlly(game, p, target)) {
    // 给队友一张他马上能用的攻击牌，否则给价值最低的牌
    const attacks = cards.filter(c => CARD_BY_ID[c.id]?.kind === 'attack');
    const usable = attacks.find(c => game.getAttackTargets(target, c.id).length > 0);
    if (usable) return usable.uid;
  }
  return cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id))[0].uid;
}

function scorePlayAction(game, p, action, easy) {
  const def = action.cardId ? CARD_BY_ID[action.cardId] : null;
  const targetId = pickTarget(game, p, action, easy);
  if (action.skillId === 'diaobing' || action.skillId === 'dujun' || action.skillId === 'gugong') {
    if (!targetId) return -100;
  }
  if (action.skillId === 'jingsi' && !targetId) return -100;
  if (action.targets && !targetId) return -100;
  const target = targetId ? game.getTargetEntity(targetId) : null;
  const costUid = pickCostCard(game, p, action, targetId);
  if (action.costCards && !costUid) return -100;
  let score = 10;
  const hpMissing = p.maxHp - p.hp;
  if (action.type === 'playCard' && def) {
    switch (def.id) {
      case 'pozhensuo':
      case 'mingji':
      case 'dundazuoye':
      case 'langji':
      case 'tieqichongzhen':
      case 'shici': {
        if (!target) return -100;
        const cardInst = action.cardUid ? p.hand.find(c => c.uid === action.cardUid) : null;
        const dmg = game.estimateAttackDamage(p, def.id, target, cardInst);
        const eff = targetEffectiveHp(target);
        const lethal = dmg >= eff;
        score = 44 + dmg * 7 + (lethal ? 45 : 0) - targetThreat(target);
        if (target.isSummon) score -= 10;
        if (def.id === 'mingji' && p.resource > 0) score += 6;
        break;
      }
      case 'maizhoubuji': {
        if (!target || !knownAlly(game, p, target)) return -100;
        const missing = target.maxHp - target.hp;
        score = missing >= 1 ? 44 + missing * 6 : 12;
        if (target.hp <= 2) score += 20;
        break;
      }
      case 'bagongtinggong': {
        if (!target || target.isSummon || knownAlly(game, p, target)) return -100;
        score = 42 - targetEffectiveHp(target) * 0.3 + (target.handCount >= 2 ? 8 : 12);
        break;
      }
      case 'jixiejianxiu': {
        const mine = p.summons.filter(s => s.hp < s.maxHp);
        if (!mine.length) return -100;
        score = 44 + mine.reduce((m, s) => Math.max(m, s.maxHp - s.hp), 0) * 10;
        break;
      }
      case 'dawufengsuo': {
        if (!target || target.isSummon || knownAlly(game, p, target)) return -100;
        score = 40 + (target.hp >= 3 ? 8 : 0) + (target.handCount > 2 ? 6 : 0);
        break;
      }
      case 'taijibu': {
        score = p.armor === 0 ? 44 : 26;
        if (p.hp <= 2) score += 8;
        break;
      }
      case 'shennongdan': {
        if (hpMissing >= 2) score = 66; else if (hpMissing === 1) score = 44; else score = 20;
        break;
      }
      case 'yongshengdao': {
        score = p.hp <= 2 ? 78 : 46;
        break;
      }
      case 'weiweijiuzhao': score = 46 + (game.alliesOf(p).length - 1) * 8; break;
      case 'taijinizhuan': {
        const teamArmor = game.alliesOf(p).reduce((s, x) => s + x.armor, 0);
        const enemyArmor = game.enemiesOf(p).reduce((s, x) => s + x.armor, 0);
        const holderCount = game.alivePlayers().filter(x => x.armor > 0).length;
        if (holderCount === 1) score = game.alliesOf(p).some(x => x.armor > 0) ? 24 : -20;
        else score = enemyArmor > teamArmor ? 46 : -10;
        break;
      }
      case 'jiedongfeng': score = game.alliesOf(p).some(x => x.handCount > 0) ? 48 : 25; break;
      case 'jiguangliannu': score = p.equips.weapon ? 6 : 55; break;
      case 'yinyangjing': score = p.equips.armor ? 2 : 54; break;
      case 'muyuan': score = p.equips.mount ? 8 : 47; break;
      case 'sinan': score = p.equips.treasure ? 5 : 58; break;
      case 'minglangquanzhang': score = p.equips.weapon ? 5 : (p.resource > 0 ? 52 : 30); break;
      case 'niebuhujia': score = p.equips.armor ? 5 : 52; break;
      case 'yongshengshangguan': score = p.equips.treasure ? 4 : 76; break;
      case 'liaoyuandongfeng': score = 58 + game.enemiesOf(p).length * 8 + (p.civ === 'cn' ? 12 : 0); break;
      case 'yinyangdaoxuan': score = 32; break;
      case 'yinghuoshouxin': score = (p.civ === 'cn' && game.enemiesOf(p).some(x => x.handCount > 2)) ? 25 : 8; break;
      case 'zhushenchenmian': score = (p.civ === 'eg' && p.minions.length >= 2) ? 22 : 8; break;
      case 'niluohelanfan': score = 25 + (p.civ === 'eg' ? 22 : 0) + hpMissing * 2 - game.enemiesOf(p).filter(x => x.hp < x.maxHp).length * 4; break;
      case 'mingjiekaimen': score = (p.civ === 'eg' ? 38 : 20) + (p.minions.length < 2 ? 14 : -8); break;
      case 'muniuliuma': score = p.resource < 2 ? 58 : 34; break;
      case 'xueshi': score = p.hp >= 3 ? 50 : 12; break;
      case 'jingsixianghuo': {
        const room = p.civ === 'eg' ? Math.max(0, 3 - p.resource) : 2;
        score = room >= 2 ? 60 : (room === 1 ? 26 : 2);
        break;
      }
      case 'xunzangyongzhao': score = 62 - p.minions.length * 12 + (p.heroId === 'anubis' || p.heroId === 'thoth' ? 8 : 0); break;
      case 'laishixianji': {
        const room = p.civ === 'eg' ? Math.max(0, 3 - p.resource) : 3;
        score = room >= 3 ? (p.hp >= 3 ? 56 : 14) : (room === 2 ? (p.hp >= 3 ? 44 : 8) : (room === 1 ? 12 : 0));
        break;
      }
      case 'wangji': {
        if (!target) return -100;
        if (p.resource < 1) return -100;
        const lethal = target.hp + target.armor <= 1 ? 34 : 0;
        score = p.resource >= 1 ? 30 + lethal - target.minions.length * 12 : -100;
        if (target.minions.length > 0) score = 8;
        break;
      }
      case 'tianping': {
        if (!target || knownAlly(game, p, target)) return -100;
        score = 44 + (target.handCount > 2 ? 5 : 0);
        break;
      }
      case 'shamu': {
        const enemies = game.enemiesOf(p);
        const valuable = enemies.filter(e => e.civ === 'eg' && (e.minions.length > 0 || e.resource > 0 || e.handCount > 0)).length;
        score = valuable ? 52 + valuable * 4 : 15;
        break;
      }
      case 'zhengqichui': score = p.equips.weapon ? 6 : (p.resource >= 1 ? 56 : 44); break;
      case 'zhutiebanjia': score = p.equips.armor ? 4 : 53; break;
      case 'yunmeichexiang': score = p.equips.mount ? 5 : 48; break;
      case 'guolu': score = p.equips.treasure ? 4 : 56; break;
      case 'gongchangmaoyan': score = 36 + game.alivePlayers().reduce((s, x) => s + (x.handCount > 0 ? 2 : 0), 0); break;
      case 'tielutongche': score = 44; break;
      case 'jingjijieji': score = 24 + game.enemiesOf(p).length * 2; break;
      case 'meikuangkaicai': {
        const room = Math.max(0, game.resourceCapOf(p) - p.resource);
        score = room >= 2 ? 58 : (room === 1 ? 30 : 4);
        break;
      }
      case 'gaoyaxiefang': score = p.hp >= 3 ? 44 : (p.resource >= 2 ? 34 : 8); break;
      case 'yongxi': score = hpMissing >= 1 ? 48 + hpMissing * 4 : (game.tideIsHigh() && knownAlly(game, p, target) ? 26 : 8); break;
      case 'anliu': score = target && target.handCount > 0 ? 56 : -100; break;
      case 'shiyu': score = hpMissing >= 2 ? 68 : (hpMissing === 1 ? 48 : 10); break;
      case 'shixi': score = p.hand.some(c => game.cardMarks(c) > 0) ? 30 : 22; break;
      case 'liexiyin': {
        if (!target || !knownAlly(game, p, target)) return -100;
        score = 36 + (target.civ === 'chrono' ? 8 : 0) + (target.hand.length > 1 ? 2 : 0);
        break;
      }
      case 'shiguanchenmian': {
        if (!target || target.isSummon || knownAlly(game, p, target)) return -100;
        score = 44 + (target.handCount > 2 ? 6 : 0);
        break;
      }
      case 'fanjianji': {
        if (!target || target.isSummon || knownAlly(game, p, target)) return -100;
        score = 36 + (game.enemiesOf(p).length >= 2 ? 6 : 0);
        break;
      }
      case 'wangzhexingjun': {
        if (p.minions.length > 0) score = 64 - (p.minions.length >= 2 ? 6 : 0);
        else score = p.resource >= 2 ? 52 : 8;
        break;
      }
      case 'liushuixian': score = p.summons.length > 0 ? 50 : 34; break;
      case 'meiyanbiri': {
        const enemySummons = game.enemiesOf(p).reduce((n, e) => n + e.summons.length, 0);
        const ownSummons = p.summons.length;
        score = enemySummons > 0 && ownSummons === 0 ? 50 : (ownSummons > 0 ? 4 : 8);
        break;
      }
      case 'shenyuanhuixiang': {
        if (!target || target.isSummon || knownAlly(game, p, target)) return -100;
        score = 45 + (target.handCount > 0 ? 4 : 8);
        break;
      }
      case 'jingzhilaolong': {
        if (!target || target.isSummon || knownAlly(game, p, target)) return -100;
        score = 45 + (target.handCount > 1 ? 6 : 0);
        break;
      }
      case 'kehenboli': {
        const maxMarks = game.markedCardsEverywhere().reduce((m, x) => Math.max(m, game.cardMarks(x.card)), 0);
        if (!maxMarks) return -100;
        score = 36 + Math.min(8, maxMarks) * 3;
        break;
      }
      case 'chijuan': score = p.hand.length >= 2 ? 34 : 18; break;
      case 'shizhuan': {
        if (!target || !knownAlly(game, p, target)) return -100;
        const marked = game.markedCardsOf(target).reduce((s, c) => s + game.cardMarks(c), 0);
        if (!marked) return -100;
        score = 28 + marked * 3 + (target.civ === 'chrono' ? 6 : 0);
        break;
      }
      case 'kezhui': score = p.equips.weapon ? 5 : 58; break;
      case 'xuwendoupeng': score = p.equips.armor ? 5 : 55; break;
      case 'shifa': score = p.equips.mount ? 8 : 50; break;
      case 'jingshijing': score = p.equips.treasure ? 6 : 55; break;
      case 'shichaoyong': score = game.timeMarkBonusActive() ? 25 : 52; break;
      case 'wangguning': score = game.timeDamageMinusActive() ? 25 : 48; break;
      case 'canpianfenluo': score = 38 + game.alivePlayers().filter(x => x.hand.length > 0).length * 3; break;
      case 'kehengongzhen': score = p.hand.some(c => game.cardMarks(c) > 0) || game.alliesOf(p).some(a => game.markedCardsOf(a).length > 0) ? 44 : 14; break;
      case 'xuhe': score = p.summons.length < 3 && !game.summonBlocked(p) ? 59 : -100; break;
      case 'gukeshi': score = p.hand.length >= 2 ? 46 : -100; break;
      case 'shijihui': {
        if (!target || !p.hand.some(c => c.uid !== action.cardUid && game.cardMarks(c) > 0)) return -100;
        const maxMarks = p.hand.filter(c => c.uid !== action.cardUid).reduce((m, c) => Math.max(m, game.cardMarks(c)), 0);
        const dmg = Math.min(3, maxMarks);
        const eff = targetEffectiveHp(target);
        score = 30 + dmg * 8 + (target.isSummon ? -8 : 0) - eff * 0.3;
        break;
      }
      case 'chaoxun': score = game.tideIsHigh() ? 24 : 52; break;
      case 'luoxi': score = (game.enemiesOf(p).filter(e => e.handCount > 0).length ? 46 : 18); break;
      case 'sanchaji': score = p.equips.weapon ? 8 : 56; break;
      case 'beilinkai': score = p.equips.armor ? 8 : 54; break;
      case 'fanyingzhou': score = p.equips.mount ? 10 : 48; break;
      case 'yuexiluo': score = p.equips.treasure ? 10 : 50; break;
      case 'dachaohangjiang': score = game.tideIsHigh() ? 20 : 54; break;
      case 'haiwulongzhao': score = 28 + game.enemiesOf(p).filter(e => e.handCount > 0).length * 3; break;
      case 'yuanwo': score = 26 + game.enemiesOf(p).filter(e => e.handCount >= 3).length * 8; break;
      case 'xihe': score = (p.summons.length < 3 && !game.summonBlocked(p)) ? 58 : -100; break;
      case 'yuezhichaijing': score = p.resource >= 1 ? (game.global.delayed.length ? 60 : 38) : -100; break;
      default: score = 20;
    }
  } else if (action.type === 'useSkill') {
    switch (action.skillId) {
      case 'diaobing': {
        if (!target || !knownAlly(game, p, target)) return -100;
        const ally = target;
        const attackCards = ally.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'attack');
        score = 38 + (attackCards.some(c => game.getAttackTargets(ally, c.id).length > 0) ? 18 : 0) + (attackCards.length ? 6 : 0);
        break;
      }
      case 'dujun': {
        if (!target || !knownAlly(game, p, target)) return -100;
        if (p.hp <= 1) return -100;
        const ally = target;
        const attackCards = ally.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'attack');
        score = 26 + (attackCards.some(c => game.getAttackTargets(ally, c.id).length > 0) ? 30 : 0) - (p.hp <= 2 ? 24 : 0);
        break;
      }
      case 'chongzhen': {
        if (p.resource < 1) return -100;
        const enemiesOut = game.enemiesOf(p).filter(e => !game.inAttackRange(p, e) && game.attackDistance(p, e) <= game.attackRangeOf(p) + 2);
        const attacks = p.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'attack');
        score = enemiesOut.length && attacks.length ? 56 : 12;
        break;
      }
      case 'buzhen': {
        if (!costUid) return -100;
        score = 35 + (p.hp <= 2 ? 6 : 0);
        break;
      }
      case 'mingyin': {
        if (action.mode === 'summon') score = p.minions.length < 2 ? 70 : -100;
        else score = p.minions.length > 0 ? 50 + (p.handCount <= 2 ? 10 : 0) : -100;
        break;
      }
      case 'nile': score = p.minions.length === 0 ? 82 : (p.minions.length === 1 ? 48 : -100); break;
      case 'jingsi': {
        if (!target || !knownAlly(game, p, target)) return -100;
        score = 55 + (target.delayed.filter(d => d.id === 'tianping').length * 4);
        break;
      }
      case 'sinan': score = 50; break;
      case 'chongzhi': {
        const resolved = p.discard.filter(c => CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'trick' && c.resolved);
        score = resolved.length ? 46 : -100;
        break;
      }
      case 'gugong': {
        if (!target || !knownAlly(game, p, target)) return -100;
        const ally = target;
        const attackCards = ally.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'attack');
        score = 32 + (attackCards.some(c => game.getAttackTargets(ally, c.id).length > 0) ? 22 : 0) + (attackCards.length ? 6 : 0);
        break;
      }
      case 'zhengqi': {
        const attacks = p.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'attack');
        score = attacks.length ? 54 : 5;
        if (p.hp <= 1) score -= 12;
        break;
      }
      case 'steamSummon': {
        if (p.resource < 2) return -100;
        if (p.summons.length >= 3) return -100;
        score = 62;
        if (p.difficulty === 'easy' && game.enemiesOf(p).length === 0) score = 20;
        break;
      }
      case 'xuanzu': {
        if (p.civ !== 'cn' || p.resource < 2 || game.getXuanzu(p)) return -100;
        score = 64;
        break;
      }
      case 'kaizhen': {
        if (!game.getXuanzu(p) || p.resource < 1 || p.flags.xuanzuOpened) return -100;
        if (action.mode === 'fengshi') {
          const attacks = p.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'attack' && game.getAttackTargets(p, c.id).length);
          score = attacks.length ? 58 : -100;
        } else if (action.mode === 'xuanjia') {
          score = p.hp < p.maxHp ? 54 : 40;
        } else {
          const tricks = p.hand.filter(c => CARD_BY_ID[c.id]?.kind === 'trick');
          score = tricks.length ? 54 : -100;
        }
        break;
      }
      case 'chenzhu': {
        const missing = p.maxHp - p.hp;
        if (missing <= 0 || p.tideMarks <= 0) return -100;
        score = p.hp <= 2 ? 70 : 38;
        break;
      }
      case 'yishenranpai': score = p.hand.length >= 2 ? 48 : 28; break;
      case 'huilu': score = p.resource >= 2 && p.burnPile.length ? 44 : -100; break;
      case 'ranmingji': score = p.resource < game.resourceCapOf(p) ? 54 : 8; break;
      case 'yinlang': {
        if (!target || !knownAlly(game, p, target)) return -100;
        score = 44;
        break;
      }
      case 'poxi': {
        if (!target || !knownAlly(game, p, target)) return -100;
        const maxMarks = target.hand.reduce((m, c) => Math.max(m, game.cardMarks(c)), 0);
        score = 36 + maxMarks * 4 + (game.timeIsFlow() ? 8 : 0);
        if (maxMarks <= 0) score -= 12;
        break;
      }
      case 'dingke': {
        score = 44 + game.alliesOf(p).reduce((s, a) => s + (a.hand.length ? 2 : 0), 0);
        break;
      }
      case 'guirun': {
        if (!target || !knownAlly(game, p, target)) return -100;
        const totalMarks = game.markedCardsOf(target).reduce((s, c) => s + game.cardMarks(c), 0);
        if (totalMarks <= 0) return -100;
        score = 34 + Math.min(8, totalMarks) * 3 + (target.hp <= 2 ? 8 : 0);
        break;
      }
      case 'qingxinling': {
        const harmful = game.delayedNegativeOptions ? game.delayedNegativeOptions(p).length : 0;
        score = harmful > 0 ? 52 : 10;
        break;
      }
      case 'jingzuixiang': {
        if (!target || !knownAlly(game, p, target)) return -100;
        score = 32 + (target.hp <= 2 ? 10 : 0) + (game.bodyNegativeOptions ? game.bodyNegativeOptions(target).length : 0) * 3;
        break;
      }
      case 'fangqimen': score = 55; break;
      case 'tuichaoqingsha': score = 46; break;
      case 'huike': score = 55; break;
      case 'luxinguozai': score = p.resource > 0 ? 42 : 8; break;
      case 'huozhongzhishi': score = p.hand.length >= 3 && !p.emberOathUsed ? 62 : -100; break;
      case 'huijinlangchao': score = 46 + (p.emberBurnedTotal >= 5 ? 20 : 0); break;
      case 'xinhuopuzhao': score = p.hand.length >= 2 ? 44 : 16; break;
      case 'morifenge': score = 38 + (p.emberBurnedTotal >= 5 ? 12 : 0); break;
      case 'huozhongzhishi2': score = 44; break;
      case 'quxin': score = 42; break;
      case 'huijinjiansuo': score = p.burnPile.length ? 36 : -100; break;
      case 'xinhubuji': score = 48; break;
      case 'yujinhuishou': score = p.resource < game.resourceCapOf(p) ? 48 : 6; break;
      case 'jinwei': score = p.resource >= 3 && p.summons.length < 3 ? 56 - p.summons.length * 10 : -100; break;
      case 'fenxinzhiren': score = p.equips.weapon ? 4 : 55; break;
      case 'yuwenhufu': score = p.equips.armor ? 4 : 54; break;
      case 'jinguzhanma': score = p.equips.mount ? 5 : 49; break;
      case 'jinherongqi': score = p.equips.treasure ? 5 : 57; break;
      case 'zonghuo': score = p.hand.length >= 2 ? 46 : -100; break;
      case 'fenji': score = p.hand.length >= 3 ? 52 : -100; break;
      case 'huoshimanyan': score = 44 + (1 + Math.min(2, p.resource)) * 5; break;
      case 'huijinjiansuo2': score = p.burnPile.length ? 38 : -100; break;
      case 'chongran': score = p.resource >= 1 && p.discard.some(c => CARD_BY_ID[c.id]?.kind === 'trick' && c.resolved) ? 30 : -100; break;
      case 'fenjinzhishi': score = target ? 38 + Math.min(3, p.resource) * 8 : -100; break;
      case 'jinxubaoran': {
        if (p.resource < 3 || !p.burnPile.length || p.flags.emberDetonateUsed || !target) return -100;
        const attacks = p.burnPile.filter(c => CARD_BY_ID[c.id]?.kind === 'attack').length;
        score = 45 + (p.burnPile.length ? 7 : 0) + (attacks / p.burnPile.length) * 10;
        break;
      }
      case 'yujinfenshen': score = p.resource >= 3 && target ? 48 + (target.hp <= 2 ? 20 : 0) + (target.shield > 0 ? 4 : 0) : -100; break;
      case 'fenshenliaoyu': score = hpMissing >= 1 ? 44 + hpMissing * 4 : 5; break;
      case 'yuwenhuichun': score = hpMissing >= 1 && p.resource >= 2 ? 52 : -100; break;
      default: score = 15;
    }
  }
  if (p.difficulty === 'expert' && target && !target.isSummon && !knownAlly(game, p, target)) score += expertThreat(game, p, target) * 0.9;
  if (p.difficulty !== 'hard' && p.difficulty !== 'expert') score += Math.random() * (easy ? 10 : 5);
  return { score, targetId, costCardUid: costUid };
}

function decidePlay(game, p, payload) {
  const actions = payload.legalActions || [];
  if (!actions.length) return { type: 'endPlay' };
  if (game.isTutorial && p.isAI) {
    // 新手试炼对手：只用攻击牌进攻，不叠甲、不用资源/恢复牌，也不主动防御。
    // 进一步降低出手频率，让新玩家能稳定练习攻击、防御、恢复与文明资源。
    if (Math.random() < 0.5) return { type: 'endPlay' };
    const atk = actions.find(a => a.type === 'playCard' && (a.cardId === 'pozhensuo' || a.cardId === 'mingji'));
    if (atk) {
      const targetId = atk.targets && atk.targets.valid.length ? atk.targets.valid[0] : null;
      return { type: 'playCard', cardUid: atk.cardUid, targetId, costCardUid: null };
    }
    return { type: 'endPlay' };
  }
  const easy = p.difficulty === 'easy';
  const normal = p.difficulty === 'normal';
  // 普通与简单难度都保留一定犹豫；困难维持完整判断。
  if ((easy || normal) && Math.random() < (easy ? 0.26 : 0.12)) return { type: 'endPlay' };
  let best = null;
  let bestScore = -Infinity;
  for (const action of actions) {
    let scored;
    try { scored = scorePlayAction(game, p, action, easy); } catch (e) { scored = null; }
    if (!scored) continue;
    if (scored.score > bestScore) { bestScore = scored.score; best = { action, ...scored }; }
  }
  if (!best || bestScore <= 4) return { type: 'endPlay' };
  if (easy && bestScore < 25 && Math.random() < 0.45) return { type: 'endPlay' };
  if (normal && bestScore < 18 && Math.random() < 0.22) return { type: 'endPlay' };
  const base = { type: best.action.type, targetId: best.targetId || null, costCardUid: best.costCardUid || null };
  if (best.action.type === 'playCard') return { ...base, cardUid: best.action.cardUid };
  return { ...base, skillId: best.action.skillId, mode: best.action.mode || 'default' };
}

function chooseOptionForAI(game, p, payload) {
  const options = payload.options || [];
  const values = options.map(o => o.value);
  if (payload.choiceType === 'gugongTarget') {
    const candidates = values.map(id => game.getPlayer(id)).filter(t => t && t.alive);
    if (!candidates.length) return values[0];
    const enemies = candidates.filter(t => !knownAlly(game, p, t));
    const enemy = enemyWithLowestEffectiveHp(game, p, enemies);
    return enemy ? enemy.id : candidates[0].id;
  }
  if (payload.choiceType === 'wanwu') {
    if (!values.includes('play')) return 'skip';
    const meta = payload.meta || {};
    const source = meta.sourceId ? game.getPlayer(meta.sourceId) : null;
    if (!source) return 'skip';
    const wantOriginalResolve = knownAlly(game, p, source);
    if (meta.canceled) return wantOriginalResolve ? 'play' : 'skip';
    return wantOriginalResolve ? 'skip' : 'play';
  }
  if (payload.choiceType === 'hengcheng') {
    const healKey = 'taken:-:' + p.id;
    if (p.hp <= 2 && values.includes(healKey)) return healKey;
    const plusTargets = values.filter(v => v && v.startsWith('taken:+:')).map(v => game.getPlayer(v.split(':')[2])).filter(t => t && t.alive && t.id !== p.id && !knownAlly(game, p, t));
    const plus = plusTargets[0] || null;
    if (plus) return 'taken:+:' + plus.id;
    const allyHeal = values.find(v => v && v.startsWith('taken:-:') && (() => { const t = game.getPlayer(v.split(':')[2]); return t && knownAlly(game, p, t); })());
    if (allyHeal) return allyHeal;
    return values.includes('skip') ? 'skip' : values[0];
  }
  if (payload.choiceType === 'taijiRedirect') {
    const candidates = values.map(id => game.getPlayer(id)).filter(t => t && t.alive && t.id !== p.id);
    const enemy = candidates.find(t => !knownAlly(game, p, t));
    return enemy ? enemy.id : (candidates[0] ? candidates[0].id : values[0]);
  }  if (payload.choiceType === 'jieshi') {
    const meta = payload.meta || {};
    const user = game.getPlayer(meta.userId);
    const beneficial = ['jiedongfeng', 'weiweijiuzhao', 'wangji'].includes(meta.cardId);
    if (user && beneficial) {
      if (knownAlly(game, p, user)) {
        if (meta.cardId === 'jiedongfeng') return Math.random() < 0.85 ? 'yes' : 'no';
        if (meta.cardId === 'weiweijiuzhao') return 'yes';
        if (meta.cardId === 'wangji') {
          const t = meta.targetId ? game.getPlayer(meta.targetId) : null;
          return t && !knownAlly(game, p, t) ? 'yes' : 'no';
        }
      }
    }
    return 'no';
  }
  if (payload.choiceType === 'fanjianTarget') {
    const firstId = payload.meta && payload.meta.firstTargetId;
    const candidates = values.map(id => game.getPlayer(id)).filter(t => t && t.alive);
    const enemies = candidates.filter(t => !knownAlly(game, p, t));
    const pick = enemyWithLowestEffectiveHp(game, p, enemies) || enemyWithLowestEffectiveHp(game, p, candidates.filter(t => t.id !== firstId)) || candidates[0];
    return pick ? pick.id : values[0];
  }
  if (payload.choiceType === 'fanjian') {
    if (values.includes('give') && p.hand.length > 0) {
      if (p.hp <= 1 || p.hand.length > 2) return 'give';
      if (p.difficulty === 'easy' && Math.random() < 0.5) return 'give';
      return values.includes('damage') ? 'damage' : 'give';
    }
    return values.includes('damage') ? 'damage' : values[0];
  }
  if (payload.choiceType === 'fanjianCard') {
    const cards = values.map(uid => p.hand.find(c => c.uid === uid)).filter(Boolean);
    if (!cards.length) return values[0];
    cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
    return cards[0].uid;
  }
  if (payload.choiceType === 'shengdongUse') {
    return values.includes('use') ? 'use' : (values[0] || 'skip');
  }
  if (payload.choiceType === 'shengdongTarget') {
    const candidates = values.filter(v => v !== 'skip').map(id => game.getPlayer(id)).filter(t => t && t.alive);
    if (!candidates.length) return 'skip';
    const pick = enemyWithLowestEffectiveHp(game, p, candidates) || candidates[0];
    return pick ? pick.id : 'skip';
  }
  if (payload.choiceType === 'shengdongDefend') {
    if (values.includes('discard') && p.hand.length > 0) {
      if (p.difficulty === 'easy' && p.hand.length <= 1 && p.hp >= 3 && Math.random() < 0.35) return 'take';
      return 'discard';
    }
    return values.includes('take') ? 'take' : values[0];
  }
  if (payload.choiceType === 'qianchao') {
    if (values.includes('discard') && p.hand.length > 0) return 'discard';
    return values.includes('damage') ? 'damage' : values[0];
  }
  if (payload.choiceType === 'abyssEcho') {
    if (values.includes('discard') && p.hand.length > 0) return 'discard';
    return values.includes('damage') ? 'damage' : values[0];
  }
  if (payload.choiceType === 'absorb') {
    const amount = (payload.meta && payload.meta.amount) || 1;
    if (p.hp <= amount + 1 || amount >= 2 || p.hp <= 2) return 'absorb';
    if (p.difficulty === 'easy' && Math.random() < 0.35) return 'take';
    return 'absorb';
  }
  if (payload.choiceType === 'summon') {
    // 优先弩炮输出；已有弩炮且资源紧张时补纺纱机，其余补推车。
    if (values.includes('ballista') && !p.summons.some(s => s.type === 'ballista')) return 'ballista';
    if (values.includes('spinner') && p.summons.some(s => s.type === 'ballista')) return 'spinner';
    if (values.includes('ballista')) return 'ballista';
    return values[0];
  }
  if (payload.choiceType === 'spinner') {
    const targets = options.map(o => ({ value: o.value, t: game.getPlayer(o.value) })).filter(x => x.t && x.t.alive);
    const allies = targets.filter(x => knownAlly(game, p, x.t) && x.t.id !== p.id);
    const needyAlly = allies.find(x => x.t.resource < (Number.isFinite(game.resourceCapOf(x.t)) ? game.resourceCapOf(x.t) : 99));
    if (needyAlly) return needyAlly.value;
    if (allies.length) return allies[0].value;
    const self = targets.find(x => x.t.id === p.id);
    if (self) return self.value;
    return values[0];
  }
  if (payload.choiceType === 'ballista') {
    const valid = values.map(id => game.getTargetEntity(id)).filter(targetAlive);
    const choice = attackTargetChoice(game, p, { targets: { valid: valid.map(t => t.id) }, cardId: 'ballista' }, p.difficulty === 'easy');
    return choice ? choice.id : values[0];
  }
  if (payload.choiceType === 'ironcart') {
    const cardValues = options.filter(o => o.value !== 'skip');
    if (!cardValues.length) return 'skip';
    if (p.difficulty === 'easy' && Math.random() < 0.35) return 'skip';
    const cards = cardValues.map(o => ({ value: o.value, cardId: o.value })).map(x => {
      const inst = p.hand.find(c => c.uid === x.value);
      return { uid: x.value, id: inst ? inst.id : '' };
    });
    return cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id))[0].uid;
  }
  if (payload.choiceType === 'chongzhi') {
    const cards = values.map(uid => p.discard.find(c => c.uid === uid)).filter(Boolean);
    if (!cards.length) return values[0];
    return cards.sort((a, b) => keepValue(game, p, b.id) - keepValue(game, p, a.id))[0].uid;
  }
  if (payload.choiceType === 'jixie') {
    const mine = p.summons.filter(s => s.hp < s.maxHp).slice().sort((a, b) => (b.maxHp - b.hp) - (a.maxHp - a.hp));
    const found = mine.find(s => values.includes(s.uid));
    return found ? found.uid : values[0];
  }
  if (payload.choiceType === 'bagong') {
    if (values.includes('discard') && p.hand.length >= 2) {
      if (p.difficulty === 'easy' && Math.random() < 0.5) return 'discard';
      return 'discard';
    }
    return values.includes('damage') ? 'damage' : values[0];
  }
  if (payload.choiceType === 'gaoya') {
    const room = Number.isFinite(game.resourceCapOf(p)) ? game.resourceCapOf(p) - p.resource : 99;
    if (values.includes('steam') && p.resource >= 2 && game.enemiesOf(p).some(e => e.hp <= 2)) return 'steam';
    if (values.includes('hp') && p.hp >= 3 && room > 0) return 'hp';
    return values.includes('steam') && p.resource >= 2 ? 'steam' : values[0];
  }
  if (payload.choiceType === 'gaoyaTarget') {
    const candidates = values.map(id => game.getPlayer(id)).filter(t => t && t.alive);
    const enemies = candidates.filter(t => !knownAlly(game, p, t));
    const pick = enemyWithLowestEffectiveHp(game, p, enemies) || candidates[0];
    return pick ? pick.id : values[0];
  }
  if (payload.choiceType === 'yuchao') {
    const hasAttack = p.hand.some(c => CARD_BY_ID[c.id] && CARD_BY_ID[c.id].kind === 'attack');
    if (game.tideIsHigh() && !hasAttack) return values.includes('low') ? 'low' : values[0];
    return values.includes('high') ? 'high' : values[0];
  }
  if (payload.choiceType === 'yuexiluo') {
    if (values.includes('skip')) {
      if (p.hand.length < 3) return 'skip';
      const cards = p.hand.slice().sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
      return cards.length ? cards[0].uid : 'skip';
    }
    return values[0];
  }
  if (payload.choiceType === 'yinlang') {
    const cards = values.map(uid => p.hand.find(c => c.uid === uid)).filter(Boolean);
    if (!cards.length) return values[0];
    const target = payload.meta && payload.meta.targetId ? game.getPlayer(payload.meta.targetId) : null;
    const ally = !!(target && knownAlly(game, p, target));
    const sorted = cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
    return (ally ? sorted[sorted.length - 1] : sorted[0]).uid;
  }
  if (payload.choiceType === 'huixiang') {
    if (values.includes(p.id)) return p.id;
    return values.includes('skip') ? 'skip' : values[0];
  }
  if (payload.choiceType === 'chenzhu') {
    const nums = values.map(Number).filter(n => Number.isFinite(n) && n > 0);
    const best = Math.min(Math.max(...nums, 0), p.maxHp - p.hp, p.tideMarks);
    if (best > 0 && values.includes(String(best))) return String(best);
    return values[0];
  }
  if (payload.choiceType === 'trident') {
    const ids = values.filter(v => v !== 'skip');
    const valid = ids.map(id => game.getPlayer(id)).filter(t => t && t.alive);
    if (!valid.length) return 'skip';
    if (p.difficulty === 'easy' && Math.random() < 0.25) return 'skip';
    const choice = attackTargetChoice(game, p, { targets: { valid: valid.map(t => t.id) }, cardId: (payload.meta && payload.meta.cardId) || 'langji' }, p.difficulty === 'easy');
    return choice ? choice.id : (ids[0] || 'skip');
  }
  if (payload.choiceType === 'xihui') {
    if (values.includes('skip') && p.hand.length < 2) return 'skip';
    const cards = values.filter(v => v !== 'skip').map(uid => p.hand.find(c => c.uid === uid)).filter(Boolean);
    if (!cards.length) return 'skip';
    cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
    return cards[0].uid;
  }
  if (payload.choiceType === 'beilinkai') {
    const dmg = (payload.meta && payload.meta.amount) || 1;
    if (dmg >= 2 || p.hp <= 2) return values.includes('discard') ? 'discard' : values[0];
    if (p.difficulty === 'easy' && Math.random() < 0.4) return 'skip';
    return values.includes('discard') && p.hand.length > 3 ? 'discard' : 'skip';
  }
  if (payload.choiceType === 'anliu') {
    const cards = values.map(uid => p.hand.find(c => c.uid === uid)).filter(Boolean);
    if (!cards.length) return values[0];
    cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
    return cards[0].uid;
  }
  if (payload.choiceType === 'yongxi') {
    const candidates = values.filter(v => v !== 'skip').map(id => game.getPlayer(id)).filter(t => t && t.alive);
    if (!candidates.length) return 'skip';
    const allies = candidates.filter(t => knownAlly(game, p, t));
    const pool = allies.length ? allies : candidates;
    pool.sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp));
    return pool[0].id;
  }
  if (payload.choiceType === 'jingshijing') {
    const otherEquips = Object.values(p.equips || {}).filter(c => c && c.id !== 'jingshijing').length;
    const canPay = p.hand.length > 0 || otherEquips > 0;
    if (!values.includes('use') || !canPay) return values.includes('skip') ? 'skip' : values[0];
    if (p.difficulty === 'easy') return Math.random() < 0.45 ? 'use' : 'skip';
    if (game.timeIsSeal()) return values.includes('use') ? 'use' : values[0];
    return p.hp <= 2 ? 'use' : 'skip';
  }
  if (payload.choiceType === 'jingshijingCard' || payload.choiceType === 'dawufengsuoCost' || payload.choiceType === 'shiguanchenmianCost') {
    const all = [...p.hand, ...Object.values(p.equips || {}).filter(Boolean)];
    const cards = values.filter(v => v !== 'skip' && v !== 'back').map(uid => all.find(c => c.uid === uid)).filter(Boolean);
    if (!cards.length) return values.includes('skip') ? 'skip' : values[0];
    cards.sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
    return cards[0].uid;
  }
  if (payload.choiceType === 'chronoMarkDamage') {
    const candidates = values.map(id => game.getPlayer(id)).filter(t => t && t.alive);
    if (!candidates.length) return values[0];
    const enemies = candidates.filter(t => t.id !== p.id && !knownAlly(game, p, t));
    const chosen = enemyWithLowestEffectiveHp(game, p, enemies) || enemyWithLowestEffectiveHp(game, p, candidates.filter(t => t.id !== p.id)) || candidates[0];
    return chosen ? chosen.id : values[0];
  }
  if (payload.choiceType === 'xuwendoupeng') {
    if (!values.includes('discard') || !p.hand.length) return 'skip';
    const dmg = Number((payload.meta && payload.meta.amount) || 1);
    if (p.hp <= dmg + 1 || dmg >= 2) return 'discard';
    if (p.hand.some(c => game.cardMarks(c) > 0)) return 'discard';
    if (p.difficulty === 'easy' && Math.random() < 0.35) return 'skip';
    return p.hand.length > 3 ? 'discard' : 'skip';
  }
  if (payload.choiceType === 'timewraith') {
    if (values.includes('absorb')) {
      if (p.difficulty === 'easy' && Math.random() < 0.25) return 'take';
      return 'absorb';
    }
    return values[0];
  }
  if (payload.choiceType === 'xuanzuAbsorb') {
    if (values.includes('absorb')) {
      if (p.difficulty === 'easy' && Math.random() < 0.25) return 'take';
      return 'absorb';
    }
    return values[0];
  }
  if (payload.choiceType === 'tidewraithTarget') {
    const candidates = values.map(id => game.getPlayer(id)).filter(t => t && t.alive);
    const chosen = enemyWithLowestEffectiveHp(game, p, candidates);
    return chosen ? chosen.id : values[0];
  }
  return values[0];
}

function decideAI(game, player, payload) {
  const p = player;
  switch (payload.kind) {
    case 'play':
      return decidePlay(game, p, payload);
    case 'discard': {
      const need = payload.need;
      const sorted = p.hand.slice().sort((a, b) => keepValue(game, p, a.id) - keepValue(game, p, b.id));
      return { type: 'discard', cardUids: sorted.slice(0, need).map(c => c.uid) };
    }
    case 'defend': {
      const opts = payload.options || [];
      if (!opts.length) return { type: 'pass' };
      if (game.isTutorial && p.isAI) return { type: 'pass' };
      if (p.difficulty === 'easy' && Math.random() < 0.4) return { type: 'pass' };
      const damage = payload.attack ? payload.attack.damage : 1;
      const xizhang = opts.find(o => o.cardId === 'xizhang');
      const qianchao = opts.find(o => o.cardId === 'qianchao');
      const fangfan = opts.find(o => o.cardId === 'fangfan');
      const canvas = opts.find(o => o.cardId === 'fanbudangban');
      const shizhi = opts.find(o => o.cardId === 'shizhi');
      const emberCancel = opts.find(o => o.cardId === 'bihuojue' || o.cardId === 'sihuifuyan');
      const cancel = xizhang || qianchao || canvas || fangfan || shizhi || emberCancel;
      const taiji = opts.find(o => o.cardId === 'taijibu');
      const jindun = opts.find(o => o.cardId === 'jindun');
      if (cancel && taiji) {
        if (damage >= 2 || p.hp <= 2 || p.minions.length === 0) return { type: 'defend', cardUid: cancel.cardUid };
        return { type: 'defend', cardUid: taiji.cardUid };
      }
      const pick = cancel || taiji || jindun;
      if (!pick) return { type: 'pass' };
      return { type: 'defend', cardUid: pick.cardUid };
    }
    case 'dying': {
      const opts = payload.options || [];
      if (!opts.length) return { type: 'pass' };
      if (game.isTutorial && p.isAI) return { type: 'pass' };
      if (p.difficulty === 'easy' && Math.random() < 0.2) return { type: 'pass' };
      const shen = opts.find(o => o.cardId === 'shennongdan');
      const maize = opts.find(o => o.cardId === 'maizhoubuji');
      const yong = opts.find(o => o.cardId === 'yongshengdao');
      const shiyu = opts.find(o => o.cardId === 'shiyu');
      if (shen) return { type: 'heal', cardUid: shen.cardUid };
      if (maize) return { type: 'heal', cardUid: maize.cardUid };
      if (yong) return { type: 'heal', cardUid: yong.cardUid };
      if (shiyu) return { type: 'heal', cardUid: shiyu.cardUid };
      const chenzhu = opts.find(o => o.skillId === 'chenzhu');
      if (chenzhu) return { type: 'heal', skillId: 'chenzhu' };
      if (opts[0] && opts[0].cardUid) return { type: 'heal', cardUid: opts[0].cardUid };
      return { type: 'pass' };
    }
    case 'reorder': {
      const cards = payload.cards || [];
      const ordered = cards.slice().sort((a, b) => keepValue(game, p, b.id) - keepValue(game, p, a.id));
      return { type: 'reorder', order: ordered.map(c => c.uid) };
    }
    case 'choose': {
      if (game.isTutorial && p.isAI && payload.choiceType === 'hengcheng') return { type: 'choose', choice: 'skip' };
      const choice = chooseOptionForAI(game, p, payload);
      return { type: 'choose', choice };
    }
    case 'forcedAttack': {
      const opts = payload.options || [];
      if (!opts.length) return { type: 'pass' };
      let best = opts[0], bestScore = -Infinity;
      for (const o of opts) {
        const t = game.getTargetEntity(o.targetId);
        if (!t || !targetAlive(t)) continue;
        const cardInst = p.hand.find(c => c.uid === o.cardUid) || null;
        const dmg = game.estimateAttackDamage(p, o.cardId, t, cardInst);
        const eff = targetEffectiveHp(t);
        const score = (dmg >= eff ? 50 : 0) + dmg * 8 - eff * 0.4 + (t.isSummon ? -10 : (p.difficulty === 'expert' ? expertThreat(game, p, t) * 1.3 : -targetThreat(t) * 0.5));
        if (score > bestScore) { bestScore = score; best = o; }
      }
      return { type: 'forcedAttack', option: best.id };
    }
    case 'judgment': {
      const cards = payload.cards || [];
      const slots = cards.map(c => c.slot);
      const slot = slots.length ? slots[Math.floor(Math.random() * slots.length)] : 0;
      return { type: 'judgment', slot };
    }
    default:
      return { type: 'pass' };
  }
}

module.exports = { decideAI, keepValue };
