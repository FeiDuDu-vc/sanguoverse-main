'use strict';
/* 1.90.0 · 玄枢阵盘主动承伤 / 大雾封锁红色随机出牌上限2–4 / 工业取消回合开始自动1蒸汽 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID, SUMMONS, RULES, CIVS } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const aiSrc = fs.readFileSync(path.join(root, 'lib', 'ai.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1600) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(2); } return !!fn(); };
function spec(hero, seat, isAI = false) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' }; }
async function summonXz(g, p) {
  p.resource = 2;
  const legal = g.getPlayActions(p).find(a => a.type === 'useSkill' && a.skillId === 'xuanzu');
  assert(legal, '2机括、未布阵且有空召唤位应可布设玄枢阵盘');
  await g.executeSkill(p, legal, { type: 'useSkill', skillId: 'xuanzu', mode: 'summon' });
  p.resource = 0;
  const x = g.getXuanzu(p);
  assert(x && x.hp === 2 && x.maxHp === 2);
  return x;
}

(async () => {
  // ---- 玄枢阵盘：可主动选择替持有者承受伤害，按当前耐久抵扣并清除被毁阵盘 ----------
  assert(CARD_BY_ID.xuanzu.desc.includes('主动令阵盘承受至多等于其当前耐久的伤害'));
  assert(CARD_BY_ID.xuanzu.shortDesc.includes('可主动替持有者承伤'));
  assert(SUMMONS.xuanzu.desc.includes('主动令玄枢阵盘承受至多等于其当前耐久的伤害'));
  assert(JSON.stringify(RULES).includes('可主动令阵盘承受最多等于当前耐久的伤害'));
  assert(engineSrc.includes("askChoice(target, 'xuanzuAbsorb'") && aiSrc.includes("payload.choiceType === 'xuanzuAbsorb'"));
  assert(appSrc.includes("p.choiceType === 'xuanzuAbsorb' ? '技能 · 玄枢阵盘'"));

  const g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.zhudi, 0), spec(HERO_BY_ID.machao, 1)] });
  g.turnSeat = 0;
  const p = g.players[0], e = g.players[1]; p.hp = p.maxHp = 5;
  const x = await summonXz(g, p);
  let fight = g.dealDamage(e, p, 1, { attack: true });
  assert(await waitFor(() => g.pending && g.pending.choiceType === 'xuanzuAbsorb'), '阵盘在场时受伤前应弹出主动承伤选择');
  assert.equal(g.pending.meta.absorb, 1);
  assert(g.pending.options.some(o => o.value === 'absorb') && g.pending.options.some(o => o.value === 'take'));
  g.act(p.id, { type: 'choose', choice: 'absorb' });
  let taken = await fight;
  assert.equal(taken, 0, '本次1点伤害由阵盘完全承受');
  assert.equal(p.hp, 5); assert.equal(x.hp, 1); assert(g.getXuanzu(p) === x, '阵盘仍存活');
  assert(g.log.some(l => /主动替其抵挡 1 点伤害/.test(l.text)), '必须写入主动承伤战报');

  // 剩余1耐久面对2点伤害：只挡1点，阵盘被毁，剩余1点继续打中持有者。
  fight = g.dealDamage(e, p, 2, { attack: true });
  assert(await waitFor(() => g.pending && g.pending.choiceType === 'xuanzuAbsorb'));
  assert.equal(g.pending.meta.absorb, 1, '承伤提示必须按剩余耐久1而非满耐久2计算');
  g.act(p.id, { type: 'choose', choice: 'absorb' });
  taken = await fight;
  assert.equal(taken, 1); assert.equal(p.hp, 4);
  assert.equal(g.getXuanzu(p), null); assert(!p.summons.some(s => s.type === 'xuanzu'));
  assert.equal(x.hp, 0);
  assert(g.log.some(l => /玄枢阵盘.*被摧毁/.test(l.text)));

  // 玩家选择“自己承受”时不消耗阵盘。
  const gt = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.zhudi, 0), spec(HERO_BY_ID.machao, 1)] });
  gt.turnSeat = 0;
  const tp = gt.players[0], te = gt.players[1]; tp.hp = tp.maxHp = 5;
  const tx = await summonXz(gt, tp);
  fight = gt.dealDamage(te, tp, 1, { attack: true });
  assert(await waitFor(() => gt.pending && gt.pending.choiceType === 'xuanzuAbsorb'));
  gt.act(tp.id, { type: 'choose', choice: 'take' });
  taken = await fight;
  assert.equal(taken, 1); assert.equal(tp.hp, 4); assert.equal(tx.hp, 2); assert(gt.getXuanzu(tp) === tx);

  // 致命伤害也能由阵盘完全挡住（满耐久2对2点），持有者不会进入濒死。
  const gh = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.zhudi, 0), spec(HERO_BY_ID.machao, 1)] });
  gh.turnSeat = 0;
  const hpP = gh.players[0], hpE = gh.players[1]; hpP.hp = 1; hpP.maxHp = 5;
  const hx = await summonXz(gh, hpP);
  fight = gh.dealDamage(hpE, hpP, 2, { attack: true });
  assert(await waitFor(() => gh.pending && gh.pending.choiceType === 'xuanzuAbsorb'));
  gh.act(hpP.id, { type: 'choose', choice: 'absorb' });
  taken = await fight;
  assert.equal(taken, 0); assert.equal(hpP.alive, true); assert.equal(hpP.hp, 1); assert.equal(gh.getXuanzu(hpP), null);
  assert.equal(hx.hp, 0);

  // AI 也能自动处理该承伤选择，不挂起；普通难度会选承伤。
  const ga = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.zhudi, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  ga.turnSeat = 0;
  const pa = ga.players[0], ea = ga.players[1]; pa.hp = pa.maxHp = 5;
  const xa = await summonXz(ga, pa);
  await ga.dealDamage(ea, pa, 1, { attack: true });
  assert.equal(ga.pending, null, 'AI 承伤选择应即时自动结算');
  assert.equal(pa.hp, 5); assert.equal(xa.hp, 1);

  // ---- 大雾封锁：红色不再跳过出牌阶段，而是随机2–4张出牌上限并公开数值 ----
  assert(CARD_BY_ID.dawufengsuo.desc.includes('最多使用 2～4 张牌（随机，翻牌后显示数量）'));
  assert(!CARD_BY_ID.dawufengsuo.desc.includes('跳过出牌阶段'));
  assert(appSrc.includes('本回合出牌阶段随机最多使用 2–4 张牌（翻牌后显示数量）'));
  assert(engineSrc.includes('rollDawuLimit() { return crypto.randomInt(2, 5); }'));
  const gd = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.zhudi, 0), spec(HERO_BY_ID.machao, 1)] });
  gd.turnSeat = 0;
  const dTarget = gd.players[0], dOwner = gd.players[1]; dTarget.hand = [];
  const fog = gd.makeCard('dawufengsuo');
  dTarget.delayed.push({ uid: fog.uid, id: 'dawufengsuo', ownerId: dOwner.id, card: fog });
  gd.judgeColor = async () => 'red'; gd.rollDawuLimit = () => 3;
  await gd.resolveDelayed(dTarget);
  assert.equal(dTarget.flags.skipPlayPhase, undefined, '红色不再设置跳过出牌阶段');
  assert.equal(dTarget.flags.playLimitRemaining, 3, '翻牌后按随机结果3写入本出牌阶段上限');
  assert.equal(dTarget.flags.playLimitSourceCard, 'dawufengsuo');
  assert.equal(gd.getView(dTarget.id).players.find(v => v.id === dTarget.id).playLimitRemaining, 3, '前端可读取已翻出的数量并显示');
  assert(gd.log.some(l => l.cardId === 'dawufengsuo' && l.amount === 3 && /翻牌随机数 3/.test(l.text)), '翻牌后战报公开随机数量');
  assert(appSrc.includes('本阶段限出 ${me.playLimitRemaining} 张') && appSrc.includes('本阶段限出 ${p.playLimitRemaining} 张'), '玩家与对手面板都会显示本阶段限出数量');
  // 卡面 PNG 用真实卡框重新生成（旧文字图已备份）。
  for (const id of ['dawufengsuo', 'xuanzu']) {
    const art = path.join(root, 'public', 'assets', 'cards', id + '.png');
    const oldArt = path.join(__dirname, '..', '..', 'ops', 'backups', 'before-1.90-text', id + '.png');
    assert(fs.existsSync(art), `${id} 卡面存在`);
    assert(!fs.readFileSync(art).equals(fs.readFileSync(oldArt)), `${id} 卡面应已按新文本重新生成`);
  }

  // 随机范围必须限于整数2、3、4；测试桩可替换的 rollDawuLimit 也验证上下界。
  delete gd.rollDawuLimit;
  let saw2 = false, saw3 = false, saw4 = false;
  for (let i = 0; i < 200; i++) { const n = gd.rollDawuLimit(); assert(Number.isInteger(n) && n >= 2 && n <= 4); if (n === 2) saw2 = true; if (n === 3) saw3 = true; if (n === 4) saw4 = true; }
  assert(saw2 && saw3 && saw4, '随机范围应覆盖2–4');

  // 红色限牌会实际阻止超过上限的出牌（用战斗引擎的 playLimitRemaining 消费路径验证）。
  const gf = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.machao, 0), spec(HERO_BY_ID.zhudi, 1)] });
  gf.turnSeat = 0;
  const fTarget = gf.players[0]; fTarget.hp = 17; fTarget.maxHp = 20; fTarget.hand = [0, 1, 2, 3].map(() => gf.makeCard('shennongdan'));
  const fog2 = gf.makeCard('dawufengsuo'); fTarget.delayed.push({ uid: fog2.uid, id: 'dawufengsuo', ownerId: gf.players[1].id, card: fog2 });
  gf.judgeColor = async () => 'red'; gf.rollDawuLimit = () => 3; gf.isAI = false;
  // resolveDelayed 只做判定；接着直接走引擎的单次出牌执行，验证额度从3→2→1→0并按上限封锁。
  await gf.resolveDelayed(fTarget);
  for (let i = 3; i >= 1; i--) {
    assert.equal(fTarget.flags.playLimitRemaining, i);
    const play = gf.getPlayActions(fTarget).find(a => a.type === 'playCard' && a.cardId === 'shennongdan');
    assert(play, '额度未耗尽时仍可继续出牌');
    await gf.executePlayAction(fTarget, { type: 'playCard', cardUid: play.cardUid });
  }
  assert.equal(fTarget.flags.playLimitRemaining, 0, '用满随机上限后额度归零');
  assert(!gf.getPlayActions(fTarget).some(a => a.cardId === 'shennongdan'), '达到大雾封锁上限后不能再出牌');

  // 与静滞牢笼的下一出牌阶段上限叠加时取更严格值；源代码保留合并分支。
  assert(engineSrc.includes('existingLimit == null || nextLimit < existingLimit'));
  assert(engineSrc.includes('const limit = priorLimit == null ? rolledLimit : Math.min(priorLimit, rolledLimit);'));

  // ---- 工业：取消回合开始稳定自动1蒸汽；卡牌/技能仍可获得 ----
  assert(!engineSrc.includes("if (p.civ === 'ind') await this.gainResource(p, 1, '工业锅炉');"));
  assert(CIVS.ind.mechanics.join('\n').includes('工业角色不会在回合开始时自动获得蒸汽'));
  assert(JSON.stringify(RULES).includes('工业角色不会在回合开始时自动获得蒸汽'));
  assert(appSrc.includes('工业角色不会在回合开始时自动获得蒸汽，需通过卡牌与技能获得'));
  const gi = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.stephenson, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  const ind = gi.players[0]; ind.resource = 0; ind.hand = []; ind.drawPile = []; ind.discard = [];
  await gi.playTurn(ind);
  assert.equal(ind.resource, 0, '工业角色回合开始不再固定获得1点蒸汽');
  assert(!gi.log.some(l => l.text && l.text.includes('工业锅炉')), '不再出现工业锅炉开局加蒸汽战报');
  // 卡牌来源的蒸汽仍正常：煤矿开采 +1。
  const gi2 = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.stephenson, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  const steamUser = gi2.players[0]; steamUser.resource = 0; steamUser.hand = [gi2.makeCard('meikuangkaicai')];
  await gi2.useCardInstance(steamUser, steamUser.hand[0], null, {});
  assert.equal(steamUser.resource, 1, '煤矿开采仍可获得1点蒸汽');

  console.log('  ✓ 1.90 玄枢阵盘主动承伤 / 大雾封锁随机2–4限牌 / 工业取消回合开始自动1蒸汽 测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
