'use strict';
/* 1.77.0 · 时隙尖塔扩池 35→50、战术部署0费、新卡功能实现、图鉴功能筛选/费用排序 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const dataSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike-data.js'), 'utf8');
const rlSrc = fs.readFileSync(path.join(root, 'public', 'js', 'roguelike.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'public', 'css', 'roguelike.css'), 'utf8');
const sb = {};
vm.createContext(sb);
vm.runInContext(dataSrc + '\n;globalThis.OUT={RL_CARDS,RL_HEROES,RL_CODEX_KINDS,RL_CODEX_ROLES,RL_CODEX_SORTS};', sb);
const { RL_CARDS, RL_HEROES, RL_CODEX_KINDS, RL_CODEX_ROLES, RL_CODEX_SORTS } = sb.OUT;
const RC = RL_CARDS;
assert.equal(Object.keys(RC).length, 54, '1.80 加普通攻击后全卡牌图鉴54张');
assert.equal(Object.values(RC).filter(c => c.kind === 'attack').length, 23);
assert.equal(Object.values(RC).filter(c => c.kind === 'defend').length, 6);
assert.equal(Object.values(RC).filter(c => c.kind === 'skill').length, 22);
assert.equal(Object.values(RC).filter(c => c.kind === 'resource').length, 3);
assert.deepEqual([...new Set(Object.values(RC).map(c => c.cost))].sort((a, b) => a - b), [0, 1, 2, 3, 4], '费用覆盖0–4用于排序');
assert.equal(RC.rl_zsb.cost, 0, '战术部署降为0费');
assert.equal(RC.rl_zsb.desc, '本回合下一张攻击牌费用 -1。');
assert.equal(Object.values(RC).filter(c => c.kind === 'skill' && c.cost === 0).length, 3, '1.86供能校准降0费后，0费计谋为战术部署/引火/供能校准');
assert.equal(RC.rl_yinhuo.cost, 0); assert.equal(RC.rl_xingchao.cost, 2);
assert.equal(RC.rl_gn.cost, 0, '1.86 供能校准降为0费');
assert.equal(Object.values(RC).filter(c => c.kind === 'skill' && !['战术部署', '引火', '星潮', '供能校准'].includes(c.name)).every(c => c.cost === 1), true);

const newCards = {
  rl_liehen: ['裂痕斩', 'attack', 3, '造成 16 点伤害。若目标带有易伤，额外造成 4 点伤害。'],
  rl_xueya: ['血牙斩', 'attack', 2, '造成 10 点伤害，回复 3 点生命。'],
  rl_duanyue: ['断岳', 'attack', 3, '造成 18 点伤害。此伤害无视护盾。'],
  rl_hengjiang: ['横扫千军', 'attack', 3, '对所有敌人造成 8 点伤害。'],
  rl_liuxing: ['流星赶月', 'attack', 3, '造成 16 点伤害。若这是你本回合使用的第一张攻击牌，抽 1 张牌。'],
  rl_tiebi: ['铁壁', 'defend', 1, '获得 8 点护盾。'],
  rl_shouwang: ['守望', 'defend', 2, '获得 10 点护盾。下回合额外获得 1 点临时能量。'],
  rl_junxin: ['振军', 'skill', 1, '回复 4 点生命。'],
  rl_poshi: ['破势', 'skill', 1, '令当前目标获得 3 层易伤（每层使其受到的伤害 +5%）。'],
  rl_lingxi: ['灵犀', 'skill', 1, '抽 1 张牌；若你当前没有护盾，再抽 1 张牌。'],
  rl_chongneng: ['聚能', 'skill', 1, '下回合额外获得 2 点临时能量。'],
  rl_xieli: ['卸力', 'skill', 1, '所有敌人下一次攻击伤害 -4。'],
  rl_chongzheng: ['重整旗鼓', 'skill', 1, '将弃牌堆洗回抽牌堆，然后抽 2 张牌。'],
  rl_xingmai: ['星脉', 'resource', 0, '获得 1 点临时能量并抽 1 张牌。'],
  rl_dimai: ['地脉', 'resource', 1, '获得 1 点临时能量，获得 3 点护盾。']
};
assert.equal(Object.keys(newCards).length, 15, '新增15张（35+15=50）');
for (const [id, [name, kind, cost, desc]] of Object.entries(newCards)) {
  const c = RC[id]; assert(c, '缺少新卡 ' + id);
  assert.equal(c.name, name); assert.equal(c.kind, kind); assert.equal(c.cost, cost); assert.equal(c.desc, desc);
  assert(fs.existsSync(path.join(root, 'public', 'assets', 'card-face', c.faceId + '.jpg')), '插画存在 ' + id + ' → ' + c.faceId);
  assert(rlSrc.includes(`case '${id}':`), '新卡效果已实现：' + id);
}
assert(rlSrc.includes("if (inst.id === 'rl_liehen')"), '裂痕斩的易伤增伤分支');
// 弱势4费纯伤害牌略微上调，其他牌保留原设计。
for (const id of ['rl_ct', 'rl_mf', 'rl_tj']) assert(RC[id].desc === '造成 18 点伤害。', '4费纯伤害牌基准18：' + id);
assert.equal(RC.rl_jn.desc, '造成 18 点伤害。'); assert.equal(RC.rl_wq.desc, '造成 18 点伤害，有 50% 的概率回复 1 点能量。'); assert.equal(RC.rl_jxyj.desc, '造成 20 点伤害。');
// 新卡均进入非初始牌奖励池
const rewardPool = Object.keys(RC).filter(id => !/^rl_strike|^rl_defend/.test(id));
assert.equal(rewardPool.length, 49);
for (const id of Object.keys(newCards)) assert(rewardPool.includes(id), '新卡进入奖励池 ' + id);
// 没有悬空引用：15英雄初始卡组仍在卡池
for (const h of RL_HEROES) for (const id of h.deck) assert(RC[id], '英雄牌组引用存在：' + h.id + ' ' + id);

// 图鉴筛选与费用排序的实现/接线
assert.deepEqual(Array.from(RL_CODEX_KINDS, o => o.id), ['all', 'attack', 'defend', 'skill', 'resource']);
assert.deepEqual(Array.from(RL_CODEX_ROLES, o => o.id), ['all', 'damage', 'guard', 'draw', 'energy', 'heal', 'debuff', 'marks', 'combo']);
assert.deepEqual(Array.from(RL_CODEX_SORTS, o => o.id), ['costAsc', 'costDesc', 'name']);
for (const s of ['function rlCodexRoleTags', 'function rlCodexQueryCards', 'function rlCodexView', "id=\"rl-codex-kind\"", "id=\"rl-codex-role\"", "id=\"rl-codex-sort\"", "act === 'codex-reset'", "addEventListener('change', rlCodexChange)", "sort === 'costDesc' ? cb - ca : ca - cb", 'codexQueryCards: rlCodexQueryCards']) assert(rlSrc.includes(s), '筛选/排序接线缺少：' + s);
assert(cssSrc.includes('.rl-codex-tools') && cssSrc.includes('.rl-codex-result') && cssSrc.includes('.rl-codex-reset'));
console.log('  ✓ 时隙尖塔1.77的15张新卡仍在池中（1.80共54张）：战术部署0费；图鉴类型/功能筛选+费用升降序已接线。');
console.log('全部 1 组 1.77.0 时隙尖塔扩池与图鉴筛选测试通过。');
