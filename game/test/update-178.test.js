'use strict';
/* 1.78.0 · 时隙尖塔费效重排：16–18伤4费攻击→3费、横扫千军3费、图鉴默认费用升序；选将3列5行与左竖版头像右名字/技能 */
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
vm.runInContext(dataSrc + '\n;globalThis.OUT={RL_CARDS,RL_HEROES,RL_CODEX_SORTS};', sb);
const { RL_CARDS: RC, RL_HEROES: RH, RL_CODEX_SORTS: SORTS } = sb.OUT;
const attacks = Object.values(RC).filter(c => c.kind === 'attack');
assert.equal(Object.keys(RC).length, 54);
assert.equal(attacks.length, 23);

// 所有“造成16到18点伤害”的攻击牌现在都是3费，不再有16–18伤的4费攻击。
const damage16to18 = attacks.filter(c => /^造成\s*(?:16|17|18)\s*点伤害/.test(c.desc));
assert.equal(damage16to18.length, 13);
assert(damage16to18.every(c => c.cost === 3), '16–18伤牌全部3费');
for (const id of ['rl_jn', 'rl_ct', 'rl_mf', 'rl_wq', 'rl_ly', 'rl_nt', 'rl_md', 'rl_dc', 'rl_tj', 'rl_rktj', 'rl_liehen', 'rl_duanyue', 'rl_liuxing']) assert.equal(RC[id].cost, 3, id + ' 应为3费');
assert.equal(RC.rl_hengjiang.cost, 3, '图一横扫千军单独3费');
assert.equal(RC.rl_hengjiang.desc, '对所有敌人造成 8 点伤害。');
// 保留两张4费攻击：时序斩（基础14，额外抽过牌时最高18）与静墟一击20伤。
const cost4 = attacks.filter(c => c.cost === 4).map(c => c.name).sort();
assert.deepEqual(cost4, ['时序斩', '静墟一击'].sort());
assert.equal(RC.rl_sxz.cost, 4); assert.equal(RC.rl_jxyj.cost, 4);
assert.equal(RC.rl_sxz.desc, '造成 14 点伤害；若本回合额外抽过牌，伤害 +4。');
assert.equal(RC.rl_jxyj.desc, '造成 20 点伤害。');
// 费用档与旧1.77保持一致总数50，不改变伤害/效果。
assert.equal(RC.rl_zsb.cost, 0);
assert.equal(RC.rl_strike.cost, 2); assert.equal(RC.rl_strike.desc, '造成 12 点伤害。');
assert.equal(RC.rl_jn.desc, '造成 18 点伤害。');
assert.equal(RC.rl_ly.desc, '造成 16 点伤害，获得 3 点护盾。');
assert.equal(RC.rl_duanyue.desc, '造成 18 点伤害。此伤害无视护盾。');

// 默认排序=费用从低到高；默认/重置/非法旧值全部回落到costAsc。
assert.deepEqual(Array.from(SORTS, o => o.id), ['costAsc', 'costDesc', 'name']);
assert.equal(SORTS[0].label, '默认 · 费用从低到高');
assert(rlSrc.includes("codexSort: 'costAsc'"));
assert(rlSrc.includes("o.id === opts.sort) ? opts.sort : 'costAsc'"));
assert(rlSrc.includes("o.id === st.codexSort) ? st.codexSort : 'costAsc'"));
assert(rlSrc.includes("st.codexSort = 'costAsc'"));
assert(!rlSrc.includes("codexSort: 'default'"));
assert(!rlSrc.includes("o.id === opts.sort) ? opts.sort : 'default'"));
assert(rlSrc.includes("if (sort === 'name') return byName(a, b);"));
assert(rlSrc.includes("return sort === 'costDesc' ? cb - ca : ca - cb"));
assert(rlSrc.includes("return (kindOrder[RL_CARDS[a].kind] ?? 9) - (kindOrder[RL_CARDS[b].kind] ?? 9) || byName(a, b);"), '同费用仍按类型/名称稳定排序');

// 选将页：三列五行的3×5 grid；卡内先立绘，再右侧信息块（名字+技能名/说明）。
assert(rlSrc.includes('<span class="rl-hp-art"><img src="${esc(rlHeroArt(h))}" alt="" draggable="false"></span><span class="rl-hp-info"><span class="rl-hp-top">'));
assert(rlSrc.includes('<span class="rl-hp-name">${esc(h.name)}</span><span class="rl-hp-skill"><b>${esc(h.skill.type)} · ${esc(h.skill.name)}</b>'));
assert(rlSrc.includes('data-hero="${esc(h.id)}"'));
assert.equal(RH.length, 15, '15英雄 = 3列×5行');
assert(cssSrc.includes('.rl-hero-grid{grid-template-columns:repeat(3,minmax(0,1fr))}'));
assert(cssSrc.includes('.rl-hero-pick{display:flex;flex-direction:row;'));
assert(cssSrc.includes('.rl-hp-art{flex:0 0 122px;'));
assert(cssSrc.includes('.rl-hp-info{display:flex;'));
assert(cssSrc.includes('@media (max-width:620px){.rl-hero-grid{grid-template-columns:1fr}'));
console.log('  ✓ 1.78 费效重排 & 图鉴默认费用升序 & 选将3×5/左竖版角色右名字技能布局测试通过。');
