/* 1.62.0 · 时隙尖塔平衡、敌死消失/护盾到期、图鉴、保存栏、远征式退出与主公局AI补位 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const dataSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike-data.js'), 'utf8');
const rlSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(dataSrc + '\nglobalThis.__RL_CARDS = RL_CARDS; globalThis.__RL_HEROES = RL_HEROES; globalThis.__RL_ENEMIES = RL_ENEMIES;', sandbox);
const RC = sandbox.__RL_CARDS, RH = sandbox.__RL_HEROES;

// 图二：1.62 的攻击牌翻倍基准保持；1.77扩池、1.80新增1费普通攻击后共23张攻击。
const attacks = Object.values(RC).filter(c => c.kind === 'attack');
assert.equal(attacks.length, 23, '1.80 加入普通攻击后攻击牌数量 23');
assert(attacks.every(c => [1, 2, 3, 4].includes(c.cost)), '攻击牌耗能为 1/2/3/4（1费为普通攻击）');
assert.equal(RC.rl_strike.cost, 2); assert.equal(RC.rl_strike.desc, '造成 12 点伤害。');
assert.equal(RC.rl_md.cost, 3); assert.equal(RC.rl_md.desc, '造成 18 点伤害。'); // 1.78：16–18伤的4费攻击降为3费
assert.equal(RC.rl_strike_7.cost, 2); assert.equal(RC.rl_strike_7.desc, '造成 14 点伤害。');
assert.equal(RC.rl_jxyj.cost, 4); assert.equal(RC.rl_jxyj.desc, '造成 20 点伤害。');
assert(rlSrc.includes('rlAttackValue(inst, base * 2, firstAtk)'), '实际攻击结算基础值也要×2');
console.log('  ✓ 攻击牌耗能与基础伤害全阵营×2（实际结算与卡面文案同步）');

// 图三：1.62 的计谋牌1费基准保持；1.77 战术部署降0费，1.79 新增0费引火与2费星潮，1.86 供能校准降0费。
const skills = Object.values(RC).filter(c => c.kind === 'skill');
assert(skills.length >= 12);
assert(skills.filter(c => !['战术部署', '引火', '星潮', '供能校准'].includes(c.name)).every(c => c.cost === 1), '例外以外的计谋牌仍为1费');
assert.equal(RC.rl_gn.cost, 0, '1.86 供能校准降为0费'); assert.equal(RC.rl_js.cost, 1); assert.equal(RC.rl_kz.cost, 1);
assert.equal(RC.rl_zsb.cost, 0, '1.77 战术部署降为0费');
assert.equal(RC.rl_yinhuo.cost, 0, '1.79 引火0费'); assert.equal(RC.rl_xingchao.cost, 2, '1.79 星潮2费');
console.log('  ✓ 计谋牌基准1费，战术部署/引火/供能校准0费、星潮2费（' + skills.length + ' 张）');

// 图四：易伤改为每层 +5%，不再平加 2。
assert(rlSrc.includes('Math.round(dmg * (1 + e.vulnerable * 0.05))'));
assert(rlSrc.includes('Math.round(dmg * (1 + b.vulnerable * 0.05))'));
assert(!rlSrc.includes('vulnerable * 2'));
assert(rlSrc.includes('每层使它受到的伤害 +5%') && rlSrc.includes('每层使你受到的伤害 +5%'));
assert(!dataSrc.includes('易伤：受到伤害 +2'));
assert(dataSrc.includes('易伤：每层受到的伤害 +5%'));
console.log('  ✓ 易伤改为每层 +5%（敌我双方统一百分比，详情/意图文案同步）');

// 图六：已死亡敌人从战斗渲染中过滤；护盾持续一回合后清空。
assert(rlSrc.includes('const enemyHtml = b.enemies.filter(e => e.hp > 0).map'));
assert(rlSrc.includes('const expiredEnemyBlock = b.enemies.filter(e => e.hp > 0 && (e.block || 0) > 0);'));
assert(rlSrc.includes('for (const e of expiredEnemyBlock) e.block = 0;'));
console.log('  ✓ 敌人 hp<=0 即从敌方战位消失；敌方护盾在下个敌方回合前消散');

// 图五：不再出现主菜单按钮，替换为远征式退出确认与战前保存栏、图鉴/专属卡组。
assert(!rlSrc.includes('主菜单'), '时隙尖塔内不再出现主菜单字样');
assert(!rlSrc.includes('data-rl="home"'), '不再渲染主菜单按钮');
assert(rlSrc.includes('function rlExitModalHtml') && rlSrc.includes('退出时隙尖塔？') && rlSrc.includes('保存并退出'));
assert(rlSrc.includes('htw-modal-bg rl-exit-layer'), '退出弹窗沿用远征的确认界面视觉');
assert(rlSrc.includes('function rlSaveBarHtml') && rlSrc.includes('战前保存栏') && rlSrc.includes('rlSaveBarHtml(st)'));
assert(rlSrc.includes('function rlCodexView') && rlSrc.includes('时隙尖塔专属卡组'));
assert.equal(Object.keys(RC).length, 54, '1.80 加入普通攻击后时隙尖塔专属卡池 54 张全部进图鉴');
assert.equal(RH.length, 15, '15 位登塔者及其初始卡组均进专属卡组图鉴');
assert(rlSrc.includes('if (st.screen === \'codex\') return rlCodexView(st);'));
console.log('  ✓ 移除主菜单按钮，加入远征式退出确认、战前保存栏、54 卡/15 初始卡组时隙尖塔图鉴');

// 图一：客户端旧 2v2-only toast 已修正；主公局超过 2 人可补 AI（1v1 与 2 席主公局不允许）。
assert(appSrc.includes("S.room.mode === 'lord' && (S.room.seats || []).length > 2"));
assert(appSrc.includes("const aiFillMode = room.mode === '2v2' || (room.mode === 'lord' && room.seats.length > 2);"));
assert(serverSrc.includes("room.mode === 'lord' && room.seats.length > 2"));
assert(!serverSrc.includes('只有 2v2 组队房可以补 AI'));
assert(!appSrc.includes('只有 2v2 组队房可以补 AI'));
console.log('  ✓ 主公身份局 >2 人可补 AI，客户端旧拦截 toast 已修正，1v1/2席身份局仍不允许');

console.log('全部 6 组 1.62.0 时隙尖塔/身份局修订测试通过。');
