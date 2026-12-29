'use strict';
/* 余烬国度：3 名英雄、焚烧/余烬/烬墟体系、AI 与界面接入（规则随 Excel 更新） */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, HEROES, CARDS, CARD_BY_ID, CIVS, CIV_ORDER, RULES, DECK_IDS } = require('../lib/catalog');
const { validateDeckCards, STARTER_DECKS, RECOMMENDED_BY_CIV } = require('../lib/decks');
const { ACHIEVEMENTS, MASTER_ACHIEVEMENTS, COSMETICS, progressOf } = require('../lib/progression');
const root = path.join(__dirname, '..');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const styleSrc = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1600) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(2); } return !!fn(); };
function spec(hero, seat, isAI = false) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : (seat === 1 ? 'B' : seat === 2 ? 'B' : 'A'), difficulty: 'normal' }; }
function mk(h0 = HERO_BY_ID.jinwu, h1 = HERO_BY_ID.ramesses, ai0 = true, ai1 = false) {
  const g = new Game({ mode: '1v1', players: [spec(h0, 0, ai0), spec(h1, 1, ai1)] });
  g.turnSeat = 0;
  const p = g.players[0], e = g.players[1];
  p.hp = p.maxHp = 8; e.hp = e.maxHp = 20; e.hand = [];
  return { g, p, e };
}

(async () => {
  // ---- 目录、编号素材与组牌 ----
  const map = { luxinguozai:'炉心过载', huozhongzhishi:'火中之誓', huijinlangchao:'灰烬浪潮', xinhuopuzhao:'薪火普照', morifenge:'末日焚歌', huozhongzhishi2:'火中之誓', quxin:'取薪', huijinjiansuo:'灰烬检索', xinhubuji:'薪火补给', yujinhuishou:'余烬回收', jinren:'烬刃', xinhuozhan:'薪火斩', fenhuochanshen:'焚火缠身', jindun:'烬盾', bihuojue:'避火诀', sihuifuyan:'死灰复燃', fenxinzhiren:'焚薪之刃', yuwenhufu:'余温护符', jinguzhanma:'烬骨战马', jinherongqi:'烬核容器', zonghuo:'纵火', fenji:'焚祭', huoshimanyan:'火势蔓延', huijinjiansuo2:'灰烬检索', chongran:'重燃', fenjinzhishi:'焚尽之时', jinxubaoran:'烬墟爆燃', yujinfenshen:'余烬焚身', fenshenliaoyu:'焚身疗愈', yuwenhuichun:'余温回春', jinwei:'烬卫' };
  assert.equal(Object.keys(CIVS).length, 6); assert.equal(CIV_ORDER.at(-1), 'ember');
  assert.equal(CIVS.ember.name, '余烬国度'); assert.equal(CIVS.ember.resourceName, '余烬');
  assert.equal(HEROES.filter(h => h.civ === 'ember').length, 3);
  assert.equal(CARDS.filter(c => c.civ === 'ember').length, 31);
  let separateShortDescCount = 0;
  for (const [id, name] of Object.entries(map)) {
    const c = CARD_BY_ID[id]; assert(c && c.civ === 'ember', '缺少余烬国度卡牌：' + id); assert.equal(c.name, name);
    assert(c.shortDesc && c.desc, '卡面短描述与完整详细描述都必须存在：' + id);
    if (c.shortDesc.length < c.desc.length) separateShortDescCount++;
    assert(fs.existsSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg')), '缺少卡面插画：' + id);
    assert(fs.existsSync(path.join(root, 'public', 'assets', 'cards', id + '.png')), '缺少完整卡面：' + id);
  }
  assert(separateShortDescCount >= 18, '复杂卡牌应在卡面显示短效果、在详细描述中保留完整规则');
  for (const id of ['fenxinzhe', 'luxinjiang', 'jinwu']) {
    const h = HERO_BY_ID[id]; assert.equal(h.civ, 'ember'); assert(h.hp >= 3);
    assert(fs.existsSync(path.join(root, 'public', 'assets', 'heroes', id + '.png')) && fs.existsSync(path.join(root, 'public', 'assets', 'avatars', id + '.png')));
  }
  assert(fs.existsSync(path.join(root, 'public', 'assets', 'home-diorama', 'ember.jpg')));
  assert.equal(CARDS.filter(c => c.civ === 'ember' && c.deckable).length, 15);
  assert.equal(DECK_IDS.ember.reduce((s, [, n]) => s + n, 0), 35);
  assert.equal(validateDeckCards('ember', DECK_IDS.ember).reduce((s, [, n]) => s + n, 0), 35);
  const starter = STARTER_DECKS.find(d => d.id === 'pre_ember_ash');
  assert(starter && starter.civ === 'ember' && RECOMMENDED_BY_CIV.ember === 'pre_ember_ash');
  assert.equal(validateDeckCards('ember', starter.cards).reduce((s, [, n]) => s + n, 0), 35);
  assert.equal(MASTER_ACHIEVEMENTS.ember_master, 'ember'); assert.equal(ACHIEVEMENTS.length, 17);
  assert(COSMETICS.frames.some(f => f.id === 'ember_ash'));
  assert.equal(progressOf({ achievements: {}, cosmetics: { frame: null, followerSkin: null }, byCiv: { ember: { wins: 7 } } }, 'ember_master'), 7);
  assert(JSON.stringify(RULES).includes('余烬国度 · 焚烧、余烬与烬墟'));
  assert(appSrc.includes("if (p.civ === 'ember')") && appSrc.includes('本轮已焚') && appSrc.includes('fireVulnerable'));
  assert(appSrc.includes('data-act="setup-civ" data-civ="ember"') && appSrc.includes('data-act="roompick-civ" data-civ="ember"'), '单人设置与房间选将都必须出现余烬国度入口');
  assert(!styleSrc.includes('.hv-faction:nth-of-type(5)'), '六族手机布局不能保留旧第五项独占整行的规则');
  // 旧图 2–32 仍按牌名匹配；新增两张牌使用用户单独提供的图片。
  const b2 = fs.readFileSync(path.join(root, 'public', 'assets', 'heroes', 'fenxinzhe.png'));
  const src2 = fs.readFileSync(path.join(root, '..', '余烬国度', '2.png'));
  assert(b2.length > 1000 && src2.length > 1000, '2.png 应作为焚薪者的源图导入');

  // ---- 焚薪者：烬感、以身燃牌 ----
  {
    const { g, p, e } = mk(HERO_BY_ID.fenxinzhe, HERO_BY_ID.ramesses, true, true);
    p.drawPile = [g.makeCard('taijibu')];
    p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.burnCards(p, [p.hand.pop()], '测试');
    assert.equal(p.resource, 1, '焚烧自己的牌获得1余烬'); assert.equal(p.hand.length, 2, '首次焚烧额外摸1张');
    await g.burnCards(p, [p.hand.pop()], '测试');
    assert.equal(p.resource, 2); assert.equal(p.hand.length, 1, '同回合第二次焚烧不再摸牌');
    p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu'), g.makeCard('jinren')];
    let act = g.getPlayActions(p).find(a => a.skillId === 'yishenranpai'); assert(act);
    await g.executeSkill(p, act, { type: 'useSkill', skillId: 'yishenranpai' });
    assert.equal(p.flags.emberAttackBonus, 2, '焚烧2张，下一张攻击牌伤害+2');
    assert(!g.getPlayActions(p).some(a => a.skillId === 'yishenranpai'), '每回合1次');
    e.hp = 20; e.hand = [];
    await g.resolveAttack(p, CARD_BY_ID.jinren, g.makeCard('jinren'), e, {});
    assert.equal(e.hp, 15, '烬刃1 + 本回合已焚2 + 以身燃牌2 = 5点');
    assert.equal(p.flags.emberAttackBonus, 0, '攻击伤害加成用后清空');
  }
  // ---- 炉心匠：余温、回炉 ----
  {
    const { g, p, e } = mk(HERO_BY_ID.luxinjiang, HERO_BY_ID.ramesses, true, true);
    p.hp = 2; p.shield = 0; p.hand = [g.makeCard('taijibu'), g.makeCard('taijibu')];
    await g.burnCards(p, [p.hand.pop()], '测试'); assert.equal(p.shield, 1, '体力≤2时焚烧后获得1护盾');
    await g.burnCards(p, [p.hand.pop()], '测试'); assert.equal(p.shield, 1, '余温每回合1次');
    p.resource = 2; const before = p.burnPile.length;
    const act = g.getPlayActions(p).find(a => a.skillId === 'huilu'); assert(act, '2余烬且有烬墟牌可回炉');
    await g.executeSkill(p, act, { type: 'useSkill', skillId: 'huilu' });
    assert.equal(p.resource, 0); assert.equal(p.burnPile.length, before - 1); assert.equal(p.hand.length, 1);
  }
  // ---- 烬巫：引烬、燃命祭 ----
  {
    const { g, p, e } = mk(HERO_BY_ID.jinwu, HERO_BY_ID.ramesses, true, true);
    e.hp = 20;
    await g.burnCards(p, [g.makeCard('zonghuo')], '测试');
    assert.equal(e.flags.emberFireVuln, 1, '焚烧计谋牌后引烬令一名角色火伤+1');
    await g.dealDamage(p, e, 1, { fire: true }); assert.equal(e.hp, 18, '1点火伤被引烬+1');
    await g.dealDamage(p, e, 1, {}); assert.equal(e.hp, 17, '非火焰伤害不受引烬影响');
    const skill = g.getPlayActions(p).find(a => a.skillId === 'ranmingji'); assert(skill);
    const res = p.resource; await g.executeSkill(p, skill, { type: 'useSkill', skillId: 'ranmingji', mode: 'default' });
    assert.equal(p.resource, res + 2); assert(!g.getPlayActions(p).some(a => a.skillId === 'ranmingji'));
  }
  // ---- 事件与焚烧计数 ----
  {
    let { g, p, e } = mk();
    p.hand = ['huozhongzhishi', 'taijibu', 'taijibu'].map(id => g.makeCard(id));
    const card = p.hand.find(c => c.id === 'huozhongzhishi'); p.hand = p.hand.filter(c => c !== card);
    await g.useCardInstance(p, card, null, {});
    assert.equal(p.maxHp, 9); assert.equal(p.emberOathUsed, true); assert(!p.burnPile.some(c => c.id === 'huozhongzhishi'), '新版 Excel 不再自动焚烧自身');
    assert(p.discard.some(c => c.id === 'huozhongzhishi')); assert(p.burnPile.filter(c => c.id === 'taijibu').length === 2);
    // 炉心过载：本回合获得余烬 +1，余烬上限变为 5
    ({ g, p, e } = mk()); p.resource = 0; await g.useCardInstance(p, g.makeCard('luxinguozai'), null, {});
    assert.equal(g.resourceCapOf(p), 5, '炉心过载令本回合余烬上限变为 5');
    await g.gainResource(p, 1, '测试'); assert.equal(p.resource, 2, '本回合获得余烬 +1');
    await g.gainResource(p, 1, '测试'); await g.gainResource(p, 1, '测试'); assert.equal(p.resource, 5, '不超过本回合上限 5');
    p.flags = {}; g.turnSeat = 1; assert.equal(g.resourceCapOf(p), 3, '炉心过载的 5 上限只在当前回合');
  }
  {
    let { g, p, e } = mk();
    p.hand = ['xinhuopuzhao'].map(id => g.makeCard(id)); const ev = p.hand.shift(); await g.useCardInstance(p, ev, null, {});
    for (let i = 0; i < 3; i++) {
      p.hand = [g.makeCard('taijibu')]; const hp = e.hp;
      await g.useCardInstance(p, g.makeCard('zonghuo'), null, {});
      if (i < 2) assert.equal(e.hp, hp - 1, '薪火普照每次焚烧手牌触发1点火伤'); else assert.equal(e.hp, hp, '本回合最多触发2次');
    }
    assert.equal(p.flags.emberSunlightUsed, 2);
  }
  {
    let { g, p, e } = mk(); await g.useCardInstance(p, g.makeCard('morifenge'), null, {});
    e.hp = 20; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 19, '每回合首次焚烧对全体其他角色1点火伤');
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 19, '同一回合后续焚烧不再触发');
    p.flags = {}; g.turnSeat = 1; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 18, '下回合首次焚烧再次触发');
    p.emberBurnedTotal = 10; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 17, '累计≥10后每次焚烧都触发');
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 16);
  }
  {
    let { g, p, e } = mk(); p.emberBurnedTotal = 3; await g.burnCards(p, [g.makeCard('taijibu')], '测试');
    assert.equal(p.emberFlameLevel, 1, '本局累计每焚烧4张获得1层烬火');
    p.emberBurnedTotal = 11; await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(p.emberFlameLevel, 3, '烬火最多叠到3层');
  }
  {
    let { g, p, e } = mk();
    await g.useCardInstance(p, g.makeCard('huozhongzhishi2'), null, {});
    assert.equal(p.emberOathFirstPending, true);
    p.hand = [g.makeCard('taijibu')]; await g.burnCards(p, [p.hand.pop()], '测试');
    assert.equal(p.resource, 1, '火中之誓让本局首次焚烧额外获得1余烬');
    p.hand = [g.makeCard('taijibu')]; await g.burnCards(p, [p.hand.pop()], '测试');
    assert.equal(p.resource, 1, '额外余烬只触发一次');
  }
  {
    let { g, p, e } = mk(); p.resource = 2;
    await g.resolveAttack(p, CARD_BY_ID.xinhuozhan, g.makeCard('xinhuozhan'), e, {});
    assert.equal(e.hp, 18, '薪火斩消耗2余烬后伤害1+1');
    assert.equal(p.resource, 0); assert.equal(g.attackRangeOf(p), 3, '本回合攻击距离+2');
  }
  {
    let { g, p, e } = mk(); p.resource = 2;
    await g.resolveAttack(p, CARD_BY_ID.fenhuochanshen, g.makeCard('fenhuochanshen'), e, {});
    assert.equal(p.resource, 1); assert.equal(e.hp, 19);
    const burn = e.buffs.find(b => b.stat === 'emberSearing'); assert(burn && burn.value === 2, '焚火缠身标记持续2个回合');
    e.hand = []; await g.triggerEmberSearing(e); assert.equal(e.hp, 18);
    await g.triggerEmberSearing(e); assert.equal(e.hp, 17); assert(!e.buffs.some(b => b.stat === 'emberSearing'));
    assert(g.log.some(l => /焚火缠身/.test(l.text)));
  }
  {
    let { g, p, e } = mk(); p.emberBurnedTotal = 0; await g.useCardInstance(p, g.makeCard('huijinlangchao'), null, {});
    assert.equal(e.hp, 19, '灰烬浪潮基础1点');
    ({ g, p, e } = mk()); p.emberBurnedTotal = 5; await g.useCardInstance(p, g.makeCard('huijinlangchao'), null, {}); assert.equal(e.hp, 18, '已焚≥5改为2点');
  }
  {
    let { g, p, e } = mk(); p.resource = 3; await g.useCardInstance(p, g.makeCard('huoshimanyan'), null, {}); assert.equal(e.hp, 17, '火势蔓延1+余烬3=4（上限+2）');
    ({ g, p, e } = mk()); p.resource = 0; await g.useCardInstance(p, g.makeCard('huoshimanyan'), null, {}); assert.equal(e.hp, 19);
    ({ g, p, e } = mk()); p.burnPile = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('huijinjiansuo2'), null, {}); assert.equal(p.burnPile.length, 0); assert.equal(p.hand.length, 1);
  }
  // ---- 资源、检索、重燃、焚尽、治疗 ----
  {
    let { g, p, e } = mk(); p.drawPile = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('quxin'), null, {}); assert.equal(p.hand.length, 1);
    ({ g, p, e } = mk()); p.burnPile = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('huijinjiansuo'), null, {}); assert.equal(p.burnPile.length, 0); assert.equal(p.hand.length, 1);
    ({ g, p, e } = mk()); p.drawPile = [g.makeCard('taijibu'), g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('xinhubuji'), null, {}); assert.equal(p.burnPile.length, 1); assert.equal(p.hand.length, 1, '摸2张后焚1张，留1张');
    ({ g, p, e } = mk()); p.resource = 0; await g.useCardInstance(p, g.makeCard('yujinhuishou'), null, {}); assert.equal(p.resource, 2);
    ({ g, p, e } = mk()); p.resource = 1; const tr = g.makeCard('zonghuo'); tr.resolved = true; p.discard = [tr]; await g.useCardInstance(p, g.makeCard('chongran'), null, {}); assert.equal(p.resource, 0); assert.equal(p.hand[0], tr); assert.equal(tr.resolved, false);
    ({ g, p, e } = mk()); p.maxHp = 5; p.hp = 3; e.hp = 2; p.resource = 3; await g.useCardInstance(p, g.makeCard('fenjinzhishi'), e.id, {}); assert.equal(e.alive, false); assert.equal(p.resource, 0); assert.equal(p.hp, 5, '击杀后回复3点体力');
    ({ g, p, e } = mk()); p.hp = 5; p.emberBurnedTotal = 3; p.hand = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('fenshenliaoyu'), null, {}); assert.equal(p.hp, 7, '可焚1手牌，已焚≥3改为回复2点'); assert.equal(p.burnPile.length, 1);
    ({ g, p, e } = mk()); p.hp = 5; p.resource = 2; p.emberFlameLevel = 3; p.drawPile = [g.makeCard('taijibu')]; await g.useCardInstance(p, g.makeCard('yuwenhuichun'), null, {}); assert.equal(p.hp, 7); assert.equal(p.resource, 0); assert.equal(p.hand.length, 1);
  }
  // ---- 装备 ----
  {
    let { g, p, e } = mk(); p.equips.treasure = g.makeCard('jinherongqi'); e.hp = 20; p.hp = 8; p.hand = [g.makeCard('taijibu')];
    assert.equal(g.resourceCapOf(p), 3, '烬核容器不再改变余烬上限');
    await g.burnCards(p, [p.hand.pop()], '测试'); assert.equal(e.hp, 19, '每回合首次焚烧时对选择的一名角色造成1点火伤'); assert.equal(p.hp, 8, '然后回复1点体力');
    await g.burnCards(p, [g.makeCard('taijibu')], '测试'); assert.equal(e.hp, 19, '烬核容器每回合仅首次焚烧触发');
    p.flags = {}; g.turnSeat = 1; p.emberBurnedTotal = 5; p.hp = 6; await g.burnCards(p, [g.makeCard('taijibu')], '测试');
    assert.equal(e.hp, 18); assert.equal(p.hp, 8, '自己不再受到伤害，累计≥6时回复2点体力');
    ({ g, p, e } = mk()); p.equips.armor = g.makeCard('yuwenhufu'); g.gainShield(p, 2, '测试'); assert.equal(p.shield, 3, '第一次获得护盾额外+1'); g.gainShield(p, 2, '测试'); assert.equal(p.shield, 5, '同回合第二次不再额外+1');
    ({ g, p, e } = mk()); p.equips.weapon = g.makeCard('fenxinzhiren'); e.hp = 20; e.hand = []; p.hand = [g.makeCard('taijibu')]; await g.burnCards(p, [p.hand.pop()], '测试');
    assert.equal(p.flags.emberBladeBonus, 1); await g.resolveAttack(p, CARD_BY_ID.jinren, g.makeCard('jinren'), e, {}); assert.equal(e.hp, 17, '烬刃基础1 + 已焚1 + 焚薪之刃1');
    assert.equal(p.flags.emberBladeBonus, 0);
    ({ g, p, e } = mk()); p.equips.mount = g.makeCard('jinguzhanma'); assert.equal(g.attackRangeOf(p), 1); p.hand = [g.makeCard('taijibu')]; await g.burnCards(p, [p.hand.pop()], '测试'); assert.equal(g.attackRangeOf(p), 2, '焚烧牌后本回合攻击距离额外+1');
  }
  // ---- 防御与濒死 ----
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.ramesses, 0, true), spec(HERO_BY_ID.ramesses, 1, false)] }); let a = g.players[0], t = g.players[1];
    t.hand = [g.makeCard('jindun')]; g.turnSeat = 0; let fight = g.resolveAttack(a, CARD_BY_ID.jinren, g.makeCard('jinren'), t, {});
    assert(await waitFor(() => g.pending && g.pending.kind === 'defend')); assert(g.pending.options.some(o => o.cardId === 'jindun'));
    g.act(t.id, { type: 'defend', cardUid: g.pending.options.find(o => o.cardId === 'jindun').cardUid }); await fight;
    assert.equal(t.shield, 1); assert.equal(t.hp, 5, '烬盾2抵消1点攻击伤害');
  }
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.ramesses, 0, true), spec(HERO_BY_ID.ramesses, 1, false)] }); let a = g.players[0], t = g.players[1]; a.hp = 5;
    t.hand = [g.makeCard('bihuojue'), g.makeCard('taijibu'), g.makeCard('taijibu')]; g.turnSeat = 0;
    await g.burnCards(t, [t.hand.pop()], '测试');
    let fight = g.resolveAttack(a, CARD_BY_ID.jinren, g.makeCard('jinren'), t, {});
    assert(await waitFor(() => g.pending && g.pending.kind === 'defend')); g.act(t.id, { type: 'defend', cardUid: g.pending.options.find(o => o.cardId === 'bihuojue').cardUid });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'bihuojue')); g.act(t.id, { type: 'choose', choice: 'pay' });
    assert(await waitFor(() => g.pending && g.pending.choiceType === 'bihuojueCard')); g.act(t.id, { type: 'choose', choice: g.pending.options[0].value });
    await fight; assert.equal(t.hp, 5); assert.equal(a.hp, 4, '避火诀弃1张牌反击伤害来源1点火焰伤害');
  }
  {
    let g = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.ramesses, 0, true), spec(HERO_BY_ID.jinwu, 1, true)] }); let a = g.players[0], t = g.players[1];
    t.hp = 1; t.maxHp = 3; t.hand = ['sihuifuyan', 'taijibu', 'taijibu', 'taijibu'].map(id => g.makeCard(id)); await g.dealDamage(a, t, 2, {});
    assert.equal(t.alive, true); assert.equal(t.hp, 2); assert.equal(t.burnPile.length, 2, '死灰复燃焚烧2张后回至2体力');
  }
  // ---- 纯余烬国度 AI 对局 ----
  for (let i = 0; i < 4; i++) {
    const mode = i % 2 ? '2v2' : '1v1'; const n = mode === '2v2' ? 4 : 2; const hs = HEROES.filter(h => h.civ === 'ember');
    const players = Array.from({ length: n }, (_, s) => ({ id: 'p' + s, name: 'AI' + s, isAI: true, civ: 'ember', heroId: hs[(i + s) % hs.length].id, seat: s, team: mode === '2v2' ? (s < 2 ? 'A' : 'B') : (s === 0 ? 'A' : 'B'), difficulty: ['easy', 'normal', 'hard'][i % 3] }));
    const g = new Game({ mode, difficulty: ['easy', 'normal', 'hard'][i % 3], players }); await g.start();
    assert(g.ended, '纯余烬国度 AI 对局应正常结束'); assert(g.winnerTeam === 'A' || g.winnerTeam === 'B');
  }
  console.log('余烬国度基础规则测试全部通过');
})().catch(e => { console.error(e); process.exit(1); });
