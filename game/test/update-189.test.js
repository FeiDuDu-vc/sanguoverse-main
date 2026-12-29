'use strict';
/* 1.89.0 · 评论未读数量角标 / 图鉴与战报阅读位置保持 / 破隙可选自己 / 对局只读牌组 / 汐潮虚影1血 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../lib/engine');
const { HERO_BY_ID, CARD_BY_ID, SUMMONS, RULES } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
const catalogSrc = fs.readFileSync(path.join(root, 'lib', 'catalog.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms = 1200) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(2); } return !!fn(); };
function spec(hero, seat, isAI) { return { id: 'p' + seat, name: 'P' + seat, isAI: !!isAI, civ: hero.civ, heroId: hero.id, seat, team: seat === 0 ? 'A' : 'B', difficulty: 'normal' }; }

(async () => {
  // ---- 汐潮虚影：模板、单位卡和说明全部统一为 1 血，汐核实战召唤也为 1 血 ----
  assert.equal(SUMMONS.tidewraith.hp, 1);
  assert.equal(SUMMONS.tidewraith.maxHp, 1);
  assert.equal(CARD_BY_ID.chaoxuying.hp, 1);
  assert(CARD_BY_ID.chaoxuying.desc.includes('1 点生命'));
  assert(CARD_BY_ID.xihe.desc.includes('1 个 1 点体力的【汐潮虚影】'));
  assert(CARD_BY_ID.xihe.desc.includes('2 个 1 点体力的【汐潮虚影】'));
  assert(JSON.stringify(RULES).includes('涨潮召唤 1 个 1 体力【汐潮虚影】'));
  assert(JSON.stringify(RULES).includes('退潮改为 2 个 1 体力虚影'));
  assert(!catalogSrc.includes('2 点体力的【汐潮虚影】') && !catalogSrc.includes('hp: 2, maxHp: 2,\n    img: \'/assets/tide/wraith.png\''));
  assert(appSrc.includes('涨潮 1 个 1 体力虚影 / 退潮 2 个 1 体力虚影'));
  assert(appSrc.includes('涨潮 1 个 1 血 / 退潮 2 个 1 血'));
  const gTide = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.lanxi, 0, true), spec(HERO_BY_ID.machao, 1, true)] });
  const tideOwner = gTide.players[0];
  gTide.global.tide = 'low'; tideOwner.hand = [gTide.makeCard('xihe')];
  await gTide.useCardInstance(tideOwner, tideOwner.hand.pop(), null);
  assert.deepEqual(tideOwner.summons.map(s => [s.hp, s.maxHp]), [[1, 1], [1, 1]], '退潮汐核召唤2个1血虚影');
  gTide.global.tide = 'high'; tideOwner.hand = [gTide.makeCard('xihe')];
  await gTide.useCardInstance(tideOwner, tideOwner.hand.pop(), null);
  assert.deepEqual(tideOwner.summons.map(s => s.hp), [1, 1, 1], '涨潮汐核召唤1血虚影，三只上限仍成立');
  assert(tideOwner.summons.every(s => s.type === 'tidewraith' && s.hp === 1 && s.maxHp === 1));

  // ---- 破隙：说明明确可以选自己；1v1 的自选手牌目标必须合法 ----
  const poxiDesc = HERO_BY_ID.kelvren.skills.find(s => s.id === 'poxi').desc;
  assert(poxiDesc.includes('（可以选自己）'), '破隙技能文本明确可以选自己');
  assert(JSON.stringify(RULES).includes('破隙') && JSON.stringify(RULES).includes('可以选自己'));
  assert(engineSrc.includes('选择一名同阵营角色的一张手牌（可以选自己）'));
  const gPoxi = new Game({ mode: '1v1', players: [spec(HERO_BY_ID.kelvren, 0, false), spec(HERO_BY_ID.machao, 1, true)] });
  gPoxi.turnSeat = 0;
  const poxiUser = gPoxi.players[0];
  const poxiCard = gPoxi.makeCard('shici'); poxiCard.marks = 1; poxiUser.hand = [poxiCard];
  const poxiAction = gPoxi.getPlayActions(poxiUser).find(a => a.type === 'useSkill' && a.skillId === 'poxi');
  assert(poxiAction, '破隙应出现在可用动作中');
  assert(poxiAction.targets.valid.includes(poxiUser.id), '破隙的合法目标列表应包含自己');
  const poxiRun = gPoxi.executeSkill(poxiUser, poxiAction, { type: 'useSkill', skillId: 'poxi', targetId: poxiUser.id });
  assert(await waitFor(() => gPoxi.pending && gPoxi.pending.choiceType === 'poxiCard'), '选自己后应进入自己的手牌选择');
  gPoxi.act(poxiUser.id, { type: 'choose', choice: poxiCard.uid });
  await poxiRun;
  assert.equal(poxiCard.marks, 2, '选择自己的一张手牌后刻痕翻倍');

  // ---- 对局内只读牌组按钮：顶栏入口 + 弹窗只展示，不提供任何编辑按钮 ----
  assert(appSrc.includes('data-act="open-game-deck"'), '对局顶栏加查看牌组按钮');
  assert(appSrc.includes("case 'gameDeck': return modalGameDeckHtml();"));
  assert(appSrc.includes("'open-game-deck': () => { delete modalScrollMemo['game-deck-grid']; openModal({ type: 'gameDeck' }); }"));
  const gameDeckFnStart = appSrc.indexOf('function modalGameDeckHtml()');
  const gameDeckFnEnd = appSrc.indexOf('const SHOP_SPECIAL_DURATION', gameDeckFnStart);
  const gameDeckFn = appSrc.slice(gameDeckFnStart, gameDeckFnEnd);
  assert(gameDeckFn.includes('只读 · 对局中不能修改牌组'));
  assert(gameDeckFn.includes('game-deck-row') && gameDeckFn.includes('tcardWrapSimple(id)'));
  assert(!gameDeckFn.includes('deck-card-inc') && !gameDeckFn.includes('deck-card-dec') && !gameDeckFn.includes('deck-save'), '牌组弹窗不能有修改/保存控件');
  const deckFnStart = appSrc.indexOf('function gameDeckForViewer()');
  const deckFn = appSrc.slice(deckFnStart, gameDeckFnStart);
  assert(deckFn.includes('C.decks') && deckFn.includes('C.tutorialDecks') && deckFn.includes('deckById(me.deckId)'));
  assert(deckFn.includes('data-preserve-scroll="game-deck-grid"') || gameDeckFn.includes('data-preserve-scroll="game-deck-grid"'));

  // ---- 未读评论数量角标与战报/图鉴阅读位置保持 ----
  assert(appSrc.includes('function chatUnreadBadgeHtml(n, opts = {})'));
  assert(appSrc.includes('class="chat-unread-badge'));
  assert(appSrc.includes("S.gameUI.unreadChat = Math.min(999, (Number(S.gameUI.unreadChat) || 0) + gameArrivals.length);"));
  assert(appSrc.includes("S.roomUnread = Math.min(999, (Number(S.roomUnread) || 0) + roomArrivals.length);"));
  assert(appSrc.includes("id: 'room-chat-unread'"));
  assert(appSrc.includes('${chatUnreadBadgeHtml(S.gameUI.unreadChat)}'));
  assert(appSrc.includes("if (S.gameUI.sideTab === 'chat') S.gameUI.unreadChat = 0;"));
  assert(appSrc.includes('function captureModalScrollMemo(root)') && appSrc.includes('function restoreModalScrollMemo(root)'));
  assert(appSrc.includes('captureModalScrollMemo(root)') && appSrc.includes('restoreModalScrollMemo(root)'));
  assert(appSrc.includes('data-preserve-scroll="battle-gallery-body"'));
  assert(appSrc.includes('function captureGameLogScrollSnapshot()') && appSrc.includes('function restoreGameLogScrollSnapshot(snapshot)'));
  assert(appSrc.includes('const gameLogScroll = captureGameLogScrollSnapshot()'));
  assert(appSrc.includes('restoreGameLogScrollSnapshot(gameLogScroll)'));
  assert(appSrc.includes('!snapshot.body.atBottom') && appSrc.includes('!snapshot.list.atBottom'));
  assert(appSrc.includes('gameLogScroll'));

  console.log('  ✓ 1.89 未读评论角标/图鉴与战报滚动保持/破隙可选自己/只读牌组/汐潮虚影1血测试通过。');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
