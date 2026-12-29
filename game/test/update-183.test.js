'use strict';
/* 1.83.0 · 古华夏【玄枢阵盘】阵纹/开阵三式；汐潮虚影改为每只单选目标，不再范围攻击 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID, SUMMONS, RULES } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const aiSrc = fs.readFileSync(path.join(root, 'lib', 'ai.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 2000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(4); } return !!fn(); };
function spec(hero, seat, isAI, team = seat % 2 ? 'B' : 'A') {
  return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team, difficulty: 'normal' };
}
function zhudiGame(ai = true) {
  return new Game({ mode: '1v1', players: [spec(HERO_BY_ID.zhudi, 0, ai), spec(HERO_BY_ID.machao, 1, ai)] });
}
async function summonXz(g, p, resourceAfter = 0) {
  p.resource = 2;
  const legal = g.getPlayActions(p).find(a => a.type === 'useSkill' && a.skillId === 'xuanzu');
  assert(legal, '2机括且未布设时应出现布设玄枢阵盘动作');
  await g.executeSkill(p, legal, { type: 'useSkill', skillId: 'xuanzu', mode: 'summon' });
  p.resource = resourceAfter;
  return g.getXuanzu(p);
}
async function xzWithStance(mode) {
  const g = zhudiGame(true); const p = g.players[0]; g.turnSeat = p.seat;
  const x = await summonXz(g, p, 3);
  assert(x && x.signets === 0);
  assert.equal(g.chargeXuanzu(p, 'trick'), 1); // 用测试钩子充1枚，省去真实计谋牌前置
  const legal = g.getPlayActions(p).find(a => a.type === 'useSkill' && a.skillId === 'kaizhen' && a.mode === mode);
  assert(legal, '有1机括+1阵纹时应可开阵：' + mode);
  await g.executeSkill(p, legal, { type: 'useSkill', skillId: 'kaizhen', mode });
  return { g, p, x };
}

(async () => {
  // ---- 数据/渲染素材 ----
  assert(SUMMONS.xuanzu, '存在玄枢阵盘召唤物');
  assert.equal(SUMMONS.xuanzu.name, '玄枢阵盘'); assert.equal(SUMMONS.xuanzu.hp, 2); assert.equal(SUMMONS.xuanzu.maxHp, 2);
  assert.equal(SUMMONS.xuanzu.cardId, 'xuanzu'); // 1.85：召唤物同步有华夏单位卡可查
  assert(fs.existsSync(path.join(root, 'public', SUMMONS.xuanzu.tokenImg.replace(/^\//, ''))), '玄枢阵盘素材存在');
  assert(SUMMONS.xuanzu.desc.includes('阵纹')); assert(SUMMONS.xuanzu.desc.includes('开阵'));
  assert(SUMMONS.tidewraith.desc.includes('选择距离 1 的一名敌方角色'));
  assert(JSON.stringify(RULES).includes('每只汐潮虚影') && JSON.stringify(RULES).includes('一名敌方角色'));
  assert(engineSrc.includes("skillId: 'xuanzu'") && engineSrc.includes("skillId: 'kaizhen'"));
  assert(engineSrc.includes('chargeXuanzu') && engineSrc.includes('XUANZU_SIGNET_CAP = 3'));
  assert(appSrc.includes('cn-summon-zone') && appSrc.includes('xuanzu-stances') && appSrc.includes('阵纹 ${Number(s.signets) || 0}/3'));
  assert(aiSrc.includes("case 'xuanzu'") && aiSrc.includes("payload.choiceType === 'tidewraithTarget'"));

  // ---- 布设玄枢：2机括、2耐久、唯一、占召唤位 ----
  const g0 = zhudiGame(true); const p0 = g0.players[0]; g0.turnSeat = p0.seat;
  assert(!g0.getPlayActions(p0).some(a => a.skillId === 'xuanzu'), '机括不足不出现布设');
  p0.resource = 2;
  const x0 = await summonXz(g0, p0, 2);
  assert(x0 && x0.type === 'xuanzu' && x0.hp === 2 && x0.maxHp === 2 && x0.signets === 0);
  assert(p0.summons.filter(s => s.type === 'xuanzu').length === 1);
  assert(!g0.getPlayActions(p0).some(a => a.skillId === 'xuanzu'), '场上已有阵盘时不能再布设第二座');
  assert.equal(p0.resource, 2, '保留资源用于后续开阵');

  // ---- 蓄阵：每回合首次护甲 +1、首次计谋 +1，各只一次，最多3 ----
  assert.equal(g0.chargeXuanzu(p0, 'armor'), 1); assert.equal(x0.signets, 1);
  assert.equal(g0.chargeXuanzu(p0, 'armor'), 0); assert.equal(x0.signets, 1, '同回合第二次获得护甲不重复蓄阵');
  const jd = g0.makeCard('jiedongfeng');
  await g0.useCardInstance(p0, jd, null, {});
  assert.equal(x0.signets, 2, '首次使用计谋后蓄阵+1');
  assert.equal(g0.chargeXuanzu(p0, 'trick'), 0); assert.equal(x0.signets, 2, '同回合第二次计谋不重复蓄阵');
  x0.signets = 2; delete p0.flags.xuanzuTrickChargeKey;
  assert.equal(g0.chargeXuanzu(p0, 'trick'), 1); assert.equal(x0.signets, 3);
  delete p0.flags.xuanzuTrickChargeKey;
  assert.equal(g0.chargeXuanzu(p0, 'trick'), 0); assert.equal(x0.signets, 3, '阵纹封顶3');

  // ---- 开阵·锋矢：1机括+1阵纹，下一张攻击伤害/距离+1，消耗后清除 ----
  const { g, p, x } = await xzWithStance('fengshi');
  assert.equal(p.resource, 2); assert.equal(x.signets, 0); assert(p.flags.xuanzuFengshi);
  const rangeBefore = 2; // 开阵后立即检查（此时基础攻击距离应为2；见下方相对检查）
  const baseRange = 1;
  assert.equal(g.attackRangeOf(p), rangeBefore, '锋矢增加1点攻击距离');
  const viewS = g.getView(p.id).players.find(v => v.id === p.id).summons.find(s => s.type === 'xuanzu');
  assert.equal(viewS.signets, 0); assert.equal(viewS.stance, 'fengshi');
  assert.equal(g.estimateAttackDamage(p, 'pozhensuo', g.players[1]), 3, '破阵槊首牌+1 + 锋矢+1 = 3');
  p.hand = [g.makeCard('pozhensuo')]; p.cardsUsedThisTurn = 0; p.attackUsed = 0;
  const enemy = g.players[1]; enemy.hp = enemy.maxHp = 20; enemy.hand = []; enemy.armor = enemy.shield = enemy.tempShield = 0;
  const eh = enemy.hp;
  await g.useCardInstance(p, p.hand[0], enemy.id, {});
  assert.equal(eh - enemy.hp, 3, '破阵槊首牌+1 + 锋矢+1 共3点');
  assert(!p.flags.xuanzuFengshi, '锋矢在下一张攻击牌结算时消耗');
  assert.equal(g.attackRangeOf(p), baseRange, '锋矢消耗后攻击距离恢复');
  assert(!g.getPlayActions(p).some(a => a.skillId === 'kaizhen'), '开阵每回合限一次');

  // ---- 开阵·玄甲：得1护甲，护甲抵消伤害时反震1 ----
  const xa = await xzWithStance('xuanjia'); const ga = xa.g, pa = xa.p;
  assert.equal(pa.armor, 1); assert(pa.flags.xuanzuReflect);
  assert.equal(xa.x.signets, 1, '玄甲获得的护甲触发本回合首次蓄阵');
  const ea = ga.players[1]; ea.hp = ea.maxHp = 10; pa.hp = 5; pa.armor = 1; pa.shield = pa.tempShield = 0;
  const pahp = pa.hp, eahp = ea.hp;
  xa.x.hp = 0; pa.summons = pa.summons.filter(s => s !== xa.x); // 本段只验证玄甲反震，暂时关闭阵盘的主动承伤
  await ga.dealDamage(ea, pa, 2, { attack: true });
  assert.equal(pa.armor, 0); assert.equal(pa.hp, pahp - 1, '护甲挡1后受到1点伤害');
  assert.equal(ea.hp, eahp - 1, '玄甲阵反震伤害来源1点');
  assert(!pa.flags.xuanzuReflect, '玄甲反震只触发一次');

  // ---- 开阵·奇门：下一张计谋牌返还1机括 ----
  const xq = await xzWithStance('qimen'); const gq = xq.g, pq = xq.p;
  assert(pq.flags.xuanzuQimen); assert.equal(pq.resource, 2); assert.equal(xq.x.signets, 0);
  pq.hand = [gq.makeCard('jiedongfeng')];
  const beforeQ = pq.resource;
  await gq.useCardInstance(pq, pq.hand[0], null, {});
  assert.equal(pq.resource, beforeQ + 1, '奇门阵返还1点机括');
  assert(!pq.flags.xuanzuQimen, '奇门只作用于下一张计谋牌');

  // ---- 阵盘被摧毁：清掉未使用阵式；不能从已毁阵盘获益 ----
  const xd = await xzWithStance('qimen'); const gd = xd.g, pd = xd.p;
  await gd.damageSummon(gd.players[1], xd.x, 2, { attack: true });
  assert(!pd.summons.some(s => s.type === 'xuanzu'));
  assert(!pd.flags.xuanzuQimen, '阵盘被毁后清除未用阵式');
  pd.resource = 2; pd.hand = [gd.makeCard('jiedongfeng')];
  const pr = pd.resource; await gd.useCardInstance(pd, pd.hand[0], null, {});
  assert.equal(pd.resource, pr, '阵盘被毁后奇门不再返还机括');

  // ---- 沧岩/汐潮：多名距离1敌人时，每只虚影单独选一人攻击，不再全员 AOE ----
  const gt = new Game({ mode: '2v2', players: [spec(HERO_BY_ID.lanxi, 0, false, 'A'), spec(HERO_BY_ID.machao, 1, false, 'B'), spec(HERO_BY_ID.zhudi, 2, false, 'A'), spec(HERO_BY_ID.anubis, 3, false, 'B')] });
  const tp = gt.players[0]; gt.turnSeat = tp.seat;
  for (let i = 0; i < 2; i++) { const w = gt.makeSummon(tp, 'tidewraith'); w.hp = w.maxHp = 1; }
  for (const q of gt.players) { q.hp = q.maxHp = 20; q.hand = []; q.armor = q.shield = q.tempShield = 0; }
  const wraithRun = gt.triggerTideWraiths(tp);
  assert(await waitFor(() => gt.pending && gt.pending.kind === 'choose' && gt.pending.choiceType === 'tidewraithTarget'), '多敌时应让汐潮虚影选择单体目标');
  const op1 = gt.pending.options.map(o => o.value);
  assert.deepEqual(op1.slice().sort(), ['p1', 'p3'], '只列距离1的敌人，不含队友');
  gt.act(tp.id, { type: 'choose', choice: 'p1' });
  assert(await waitFor(() => gt.pending && gt.pending.kind === 'choose' && gt.pending.choiceType === 'tidewraithTarget'));
  assert.deepEqual(gt.pending.options.map(o => o.value).sort(), ['p1', 'p3'], '第二只虚影重新选择当前存活目标');
  gt.act(tp.id, { type: 'choose', choice: 'p3' });
  await wraithRun;
  assert.equal(gt.players[1].hp, 19, '第一只虚影按选择打p1 1点');
  assert.equal(gt.players[2].hp, 20, '队友没有被波及');
  assert.equal(gt.players[3].hp, 19, '第二只虚影按选择打p3 1点');
  assert.equal(gt.pending, null);
  const targetLogs = gt.log.filter(l => l.summonType === 'tidewraith' && l.summonAction === 'attack').slice(-2).map(l => l.targetId);
  assert.deepEqual(targetLogs, ['p1', 'p3'], '战报two只虚影各只打选中一名');

  console.log('  ✓ 1.83 华夏玄枢阵盘（阵纹/三式/唯一/被毁清式）与汐潮虚影单体目标选择测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
