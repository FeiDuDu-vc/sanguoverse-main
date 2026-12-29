'use strict';
/* 1.86.0 · 时隙尖塔平衡：供能校准0费 / 战术部署可见生效 / Boss必掉高阶遗物 / 物价随层 / 小怪每层+7% /
 * 血盘代价×3 / 死亡按层发账号金币 / 通关成就与展柜·收藏随从徽章通关次数 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const dataSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike-data.js'), 'utf8');
const rlSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const prog = require('../lib/progression');
const spire = require('../lib/spire-progress');
const style = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
const rlCss = fs.readFileSync(path.join(root, 'public', 'css', 'roguelike.css'), 'utf8');

const sb = {}; vm.createContext(sb);
vm.runInContext(dataSrc + '\n;globalThis.OUT={RL_CARDS,RL_EVENT_POOL,RL_RELICS,RL_GENERIC_RELICS};', sb);
const { RL_CARDS: RC, RL_EVENT_POOL, RL_RELICS, RL_GENERIC_RELICS } = sb.OUT;

// 1) 供能校准 0 费；战术部署0费，文本与效果一直保持。
assert.equal(RC.rl_gn.name, '供能校准'); assert.equal(RC.rl_gn.cost, 0, '供能校准降为0费');
assert.equal(RC.rl_gn.desc, '下一张攻击牌费用 -1，最低 0 费。');
assert.equal(RC.rl_zsb.cost, 0); assert.equal(RC.rl_zsb.desc, '本回合下一张攻击牌费用 -1。');
assert(rlSrc.includes('case \'rl_zsb\': b.turnFlags.nextAttackDiscount = (b.turnFlags.nextAttackDiscount || 0) + 1;'));
assert(rlSrc.includes('c -= (b.nextAttackDiscount || 0) + (b.turnFlags.nextAttackDiscount || 0);'), '攻击牌费用读取两种折扣');
assert(rlSrc.includes('if (def.kind === \'attack\') { if (b.nextAttackFree) b.nextAttackFree = false; b.nextAttackDiscount = 0; b.turnFlags.nextAttackDiscount = 0;'), '下一张攻击牌后消耗折扣');
assert(rlSrc.includes("statuses += '<span class=\"rl-status attackcut\">下一张攻击牌 −' + nextAtkCut + ' 费</span>';"), '战斗HUD显示下次攻击优惠');

// 2) 小怪每层+7%：只作用 kind=battle 的小怪；第1层基准，ceil 保证每层确实变强。
assert(rlSrc.includes('return 1 + Math.max(0, Math.floor(Number(floor) || 0)) * 0.07;'));
assert(rlSrc.includes('const e = kind === \'battle\' ? rlScaleNormalEnemyTemplate(raw, floor) : raw;'));
const hs = {}; vm.createContext(hs);
vm.runInContext(rlSrc.slice(rlSrc.indexOf('function rlSpireEnemyScale'), rlSrc.indexOf('function rlEnemiesFor')), hs);
assert.equal(hs.rlSpireEnemyScale(0), 1);
assert.equal(Math.round(hs.rlSpireEnemyScale(6) * 100), 142);
const template = { name: '测试小怪', hp: 100, intents: ['打击 14 伤害', '硬化：获得 8 护盾', '蓄力：下回合伤害 +4', '蓄力聚灵：自身 +3 力量', '消音 18 伤害 + 封印 2 张手牌', '星罚 20 伤害（无视护盾）', '20 伤害（无视 3 护盾）'] };
const scaled = hs.rlScaleNormalEnemyTemplate(template, 6);
assert.equal(scaled.hp, 142);
assert.deepEqual(Array.from(scaled.intents), ['打击 20 伤害', '硬化：获得 12 护盾', '蓄力：下回合伤害 +6', '蓄力聚灵：自身 +5 力量', '消音 26 伤害 + 封印 2 张手牌', '星罚 29 伤害（无视护盾）', '29 伤害（无视 3 护盾）']);
assert.equal(hs.rlScaleNormalEnemyTemplate(template, 0), template, '第1层不缩放');
assert.equal(hs.rlSpireScaleIntent('蛊刺 6 伤害 + 1 层缠蛊', 1.07), '蛊刺 7 伤害 + 1 层缠蛊', '状态层数不跟着缩放');
assert.equal(hs.rlSpireScaleIntent('虚页斩 13 伤害（无视 3 护盾）', 1.07), '虚页斩 14 伤害（无视 3 护盾）');

// 3) 商店越深越贵：每层+10%，第一层基准；卡牌、遗物、移除服务都用该倍率。
assert(rlSrc.includes('function rlShopPriceForFloor(base, floor) { return Math.max(1, Math.round((Number(base) || 0) * (1 + Math.max(0, Math.floor(Number(floor) || 0)) * 0.1))); }'));
const psrc = rlSrc.slice(rlSrc.indexOf('function rlShopPriceForFloor'), rlSrc.indexOf('function rlGrantRandomRelic'));
const hs2 = {}; vm.createContext(hs2); vm.runInContext(psrc, hs2);
assert.deepEqual([0, 1, 3, 6].map(f => hs2.rlShopPriceForFloor(100, f)), [100, 110, 130, 160]);
assert.equal(hs2.rlShopPriceForFloor(45, 3), 59); assert.equal(hs2.rlShopPriceForFloor(24, 3), 31);
assert(rlSrc.includes('price: rlShopPriceForFloor(base, floor)'));
assert(rlSrc.includes('price: rlShopPriceForFloor(45, floor)'));
assert(rlSrc.includes('removePrice: rlShopPriceForFloor(24, floor), removeUsed: false, floor, markupPct: floor * 10'));
assert(rlSrc.includes('class="rl-shop-inflation"') && rlSrc.includes('每层 +10%'));

// 4) Boss 必出高阶遗物（罕见/稀有）：每只Boss即使玩家已拿完7张高阶，也仍从高阶池掉落，不会变普通。
const relicFn = rlSrc.slice(rlSrc.indexOf('function rlGrantRandomRelic'), rlSrc.indexOf('function rlGoldAfterRelic'));
const hb = {}; vm.createContext(hb);
hb.RL_GENERIC_RELICS = RL_GENERIC_RELICS; hb.rlRelic = id => RL_RELICS[id] || { rarity: '' }; hb.rlPick = a => a[0]; hb.S = { rl: { run: { relics: [] } } };
vm.runInContext(relicFn, hb);
const bossDrops = []; for (let i = 0; i < 9; i++) bossDrops.push(hb.rlGrantRandomRelic('boss'));
for (const id of bossDrops) assert(['罕见', '稀有'].includes(RL_RELICS[id].rarity), 'Boss遗物必须为罕见/稀有：' + id);
assert.equal(new Set(bossDrops.slice(0, 7)).size, 7, '前7次Boss先给完7张未拥有的高阶遗物');
assert.equal(bossDrops.length, 9, '高阶拿完后Boss也仍掉高阶（可重复）');
assert(rlSrc.includes("if (b.kind === 'boss') relic = rlGrantRandomRelic('boss'); else if (b.kind === 'elite') relic = rlGrantRandomRelic();"));
assert(rlSrc.includes("if (o.relic) { const rid = rlGrantRandomRelic('normal');"), '“普通遗物”事件按普通池给');

// 5) 无面神像滴血石盘：失去5 → 失去15（3倍），真实 hp -15。
const statue = RL_EVENT_POOL.find(e => e.id === 'statue'); const bless = statue.choices.find(c => c.id === 'bless');
assert.equal(bless.hp, -15); assert(bless.hint.includes('失去 15 点生命')); assert(!bless.hint.includes('失去 5 点'));

// 6) 账号级结算（纯逻辑）：死亡金币1层0、每+1层+200；通关解锁成就并累计次数；同runId去重。
assert.equal(spire.spireDeathCoins(1), 0); assert.equal(spire.spireDeathCoins(2), 200);
assert.equal(spire.spireDeathCoins(3), 400); assert.equal(spire.spireDeathCoins(7), 1200);
let u = { coins: 50, achievements: {} };
let a = spire.applySpireRunResult(u, { runId: 'run_loss_1', result: 'loss', floor: 1 });
assert.equal(a.ok, true); assert.equal(a.coins, 0); assert.equal(u.coins, 50); assert.equal(u.spireClears, 0);
a = spire.applySpireRunResult(u, { runId: 'run_loss_2', result: 'loss', floor: 4 });
assert.equal(a.coins, 600); assert.equal(u.coins, 650);
const dup = spire.applySpireRunResult(u, { runId: 'run_loss_2', result: 'loss', floor: 4 });
assert.equal(dup.duplicate, true); assert.equal(u.coins, 650, '同runId重试不重复发金币');
assert.equal(spire.applySpireRunResult(u, { runId: 'run_loss_2', result: 'loss', floor: 5 }).status, 409);
assert.equal(u.coins, 650);
assert.equal(spire.applySpireRunResult(u, { runId: 'run_bad', result: 'loss', floor: 0 }).status, 400);
assert.equal(spire.applySpireRunResult(u, { runId: 'run_bad', result: 'win', floor: 6 }).status, 400);
assert.equal(spire.applySpireRunResult(u, { runId: 'run_bad', result: 'loss', floor: 8 }).status, 400);
assert.equal(spire.applySpireRunResult(u, { runId: 'x', result: 'loss', floor: 2 }).status, 400);
let w = { coins: 0, achievements: {}, spireClears: 0 };
let win1 = spire.applySpireRunResult(w, { runId: 'run_win_1', result: 'win', floor: 7 });
assert.equal(win1.firstClear, true); assert.equal(w.spireClears, 1); assert(w.achievements.spire_clear > 0);
let win2 = spire.applySpireRunResult(w, { runId: 'run_win_2', result: 'win', floor: 7 });
assert.equal(win2.firstClear, false); assert.equal(w.spireClears, 2);
const winDup = spire.applySpireRunResult(w, { runId: 'run_win_1', result: 'win', floor: 7 });
assert.equal(winDup.duplicate, true); assert.equal(w.spireClears, 2, '同runId不重复加通关次数');
assert(spire.normalizeSpireProgress({}).spireClears === 0);
assert(prog.ACHIEVEMENTS.some(x => x.id === 'spire_clear' && x.name === '尖塔登顶'));
assert(typeof prog.ACHIEVEMENT_BY_ID.spire_clear.desc === 'string' && prog.ACHIEVEMENT_BY_ID.spire_clear.desc.includes('时隙尖塔'));

// 7) 服务端接线：新接口鉴权、响应含 user/coins/spireClears、落盘，公有用户带spireClears。
assert(serverSrc.includes("const { normalizeSpireProgress, applySpireRunResult, spireWinRecords } = require('./lib/spire-progress');"));
assert(serverSrc.includes("pathname === '/api/spire/result' && method === 'POST'"));
assert(serverSrc.includes('const applied = applySpireRunResult(auth.user, body);'));
assert(serverSrc.includes('if (!auth.user.guest) persistUsers();'));
assert(serverSrc.includes('spireClears: auth.user.spireClears, firstClear: !!applied.firstClear'));
assert(serverSrc.includes('user: publicUser(auth.user)'));
assert(serverSrc.includes('spireClears: Number(u.spireClears) || 0, spireRuns:'));
assert(serverSrc.includes('spireClears: Math.max(0, Math.floor(Number(u.spireClears) || 0))'));
assert(serverSrc.includes('normalizeSpireProgress(u);') && serverSrc.includes('normalizeSpireProgress(user);'));

// 8) 前端接线：死亡/通关调用结算，失败可重试，结算块在双结局显示。
assert(rlSrc.includes("if (st.run) rlSubmitSpireResult(st, 'loss');"));
assert(rlSrc.includes("st.screen = 'victory'; rlSubmitSpireResult(st, 'win');"));
assert(rlSrc.includes("api('/api/spire/result'"));
assert(rlSrc.includes('data-rl="spire-result-retry"'));
assert(rlSrc.includes('rl-account-result') && rlSrc.includes('rlSpireResultHtml(st)'));
assert(rlSrc.includes('${rlSpireResultHtml(st)}'));
assert(rlSrc.includes('第 1 层陨落不发放死亡金币'));
assert(rlSrc.includes('每多 1 层 +200'));

// 9) 展柜和收藏：徽章仅通关>0显示，下写次数；成就牌、分类已加。
assert(appSrc.includes('function spireClearBadgeHtml(clears, opts = {})'));
assert(appSrc.includes('爬塔通关 <b>${n}</b> 次'));
assert(appSrc.includes('${showcaseFollowerHtml(shot, { preview: true, spireClears: u.spireClears, spireInteractive: true })}'));
assert(appSrc.includes('${showcaseFollowerHtml(u.showcase, { preview: true, spireClears: u.spireClears, spireInteractive: true })}'));
assert(appSrc.includes("const badge = owned ? spireClearBadgeHtml(spireClears, { compact: true, interactive: true }) : '';"));
assert(appSrc.includes("id: 'spire', title: '时隙尖塔'") && appSrc.includes("ids: ['spire_clear']"));
assert(appSrc.includes('✦ 随从旁佩戴「爬塔通关」徽章，徽章下记录通关次数'));
assert(style.includes('.spire-clear-badge') && style.includes('.spire-clear-count b'));
assert(rlCss.includes('.rl-account-result') && rlCss.includes('.rl-shop-inflation'));

console.log('  ✓ 1.86 时隙尖塔平衡/死亡金币/Boss罕见遗物/物价/小怪成长/通关成就与随从徽章测试通过。');
