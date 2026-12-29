/* 汐渊五城 · 城镇营造 / 周产征募 / 驻军调拨 — 纯数据与规则（UMD）
 *
 * 浏览器：<script src="/js/hongtu-data.js"></script> 之后加载本文件，使用 TideCourtsCore。
 * Node：  const TideCourtsCore = require('../public/js/tide-courts-core.js');
 *
 * 规则边界：
 *   - 所有产出只由 rollover(project, gameDay) 的“第几周”推进；不读取系统时钟。
 *   - 城镇驻军 state.garrison 与英雄军团 project.counts 互相独立。
 *   - 所有持久化内容都写入调用方传入的 project.courts（英雄军团仍写 project.counts）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.TideCourtsCore = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var VERSION = 1;
  var TOWN_IDS = ['eg', 'cn', 'ind', 'tide', 'chrono'];
  var RESOURCE_DEFS = [
    { key: 'gold', name: '金币', short: '金', glyph: '🪙' },
    { key: 'wood', name: '木材', short: '木', glyph: '▥' },
    { key: 'stone', name: '石料', short: '石', glyph: '⬟' },
    { key: 'gem', name: '宝石', short: '宝', glyph: '◆' },
    { key: 'alch', name: '炼金', short: '炼', glyph: '⚗' }
  ];
  var RESOURCE_KEYS = RESOURCE_DEFS.map(function (r) { return r.key; });
  var HERO_COST = { gold: 300 };
  var MAX_BUILDING_LEVEL = 3;

  /* 与 game/public/js/hongtu-data.js 的 HT_DATA.factions[].units 保持同源；
     浏览器里 HT_DATA 先加载时优先采用 HT_DATA，Node 测试/独立加载时使用此回退。 */
  var FALLBACK_UNITS = {"eg":[{"id":"eg_0","name":"骸骨兵","tier":"低阶","role":"低级肉盾，无被动","weekly":60,"cap":120,"levels":[{"hp":9,"atk":3,"def":1,"spd":4,"cost":{"gold":130,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":24,"atk":10,"def":5,"spd":4,"cost":{"gold":210,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"eg_1","name":"木乃伊卫士","tier":"低阶进阶","role":"低阶高血量","weekly":40,"cap":90,"levels":[{"hp":18,"atk":3,"def":3,"spd":3,"cost":{"gold":290,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":33,"atk":10,"def":7,"spd":3,"cost":{"gold":450,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"eg_2","name":"亡灵祭司","tier":"中阶","role":"远程法术射手，法术伤害；可近战，近战攻击力低","weekly":25,"cap":60,"levels":[{"hp":13,"atk":5,"def":1,"spd":5,"cost":{"gold":480,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":28,"atk":12,"def":5,"spd":5,"cost":{"gold":720,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"eg_3","name":"胡狼战车","tier":"中阶机动","role":"高速机动，冲锋先手","weekly":16,"cap":40,"levels":[{"hp":18,"atk":7,"def":2,"spd":7,"cost":{"gold":420,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":33,"atk":14,"def":6,"spd":7,"cost":{"gold":620,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"eg_4","name":"尼罗河矛卫","tier":"中坚","role":"中坚盾卫，稳定前排","weekly":12,"cap":30,"levels":[{"hp":28,"atk":6,"def":5,"spd":4,"cost":{"gold":540,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":43,"atk":13,"def":9,"spd":4,"cost":{"gold":780,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"eg_5","name":"天平守卫","tier":"高阶","role":"高阶精英","weekly":8,"cap":20,"levels":[{"hp":34,"atk":9,"def":6,"spd":5,"cost":{"gold":770,"wood":2,"stone":4,"gem":1,"alch":1}},{"hp":49,"atk":16,"def":10,"spd":5,"cost":{"gold":1120,"wood":3,"stone":6,"gem":2,"alch":2}}]},{"id":"eg_6","name":"阿努比斯巨像","tier":"终极","role":"终极亡灵单位，审判光环","weekly":5,"cap":10,"levels":[{"hp":50,"atk":12,"def":8,"spd":5,"cost":{"gold":900,"wood":3,"stone":7,"gem":2,"alch":2}},{"hp":65,"atk":19,"def":12,"spd":5,"cost":{"gold":1300,"wood":4,"stone":9,"gem":3,"alch":3}}]}],"cn":[{"id":"cn_0","name":"斥候","tier":"低阶","role":"高速侦察","weekly":60,"cap":120,"levels":[{"hp":9,"atk":3,"def":1,"spd":6,"cost":{"gold":145,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":24,"atk":10,"def":5,"spd":6,"cost":{"gold":225,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"cn_1","name":"汉军枪盾","tier":"低阶进阶","role":"盾墙前排，防御均衡","weekly":40,"cap":90,"levels":[{"hp":15,"atk":3,"def":3,"spd":4,"cost":{"gold":220,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":30,"atk":10,"def":7,"spd":4,"cost":{"gold":340,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"cn_2","name":"木弩兵","tier":"中阶","role":"远程射手，弩箭攻击；可近战，近战攻击力低","weekly":25,"cap":60,"levels":[{"hp":13,"atk":5,"def":2,"spd":5,"cost":{"gold":270,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":28,"atk":12,"def":6,"spd":5,"cost":{"gold":430,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"cn_3","name":"机关兵","tier":"中阶机动","role":"稳定前排","weekly":16,"cap":40,"levels":[{"hp":22,"atk":6,"def":4,"spd":4,"cost":{"gold":510,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":37,"atk":13,"def":8,"spd":4,"cost":{"gold":750,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"cn_4","name":"虎豹重骑","tier":"中坚","role":"中坚突击骑兵","weekly":12,"cap":30,"levels":[{"hp":24,"atk":8,"def":3,"spd":7,"cost":{"gold":540,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":39,"atk":15,"def":7,"spd":7,"cost":{"gold":780,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"cn_5","name":"虎符骁骑","tier":"高阶","role":"高阶突击骑兵","weekly":8,"cap":20,"levels":[{"hp":30,"atk":10,"def":4,"spd":7,"cost":{"gold":830,"wood":4,"stone":3,"gem":1,"alch":1}},{"hp":45,"atk":17,"def":8,"spd":7,"cost":{"gold":1200,"wood":5,"stone":5,"gem":2,"alch":2}}]},{"id":"cn_6","name":"木牛流马巨械","tier":"终极","role":"终极机关巨兽，攻城利器","weekly":5,"cap":10,"levels":[{"hp":46,"atk":11,"def":7,"spd":4,"cost":{"gold":900,"wood":3,"stone":7,"gem":2,"alch":2}},{"hp":61,"atk":18,"def":11,"spd":4,"cost":{"gold":1300,"wood":4,"stone":9,"gem":3,"alch":3}}]}],"ind":[{"id":"ind_0","name":"蒸汽杂役","tier":"低阶","role":"廉价炮灰","weekly":60,"cap":120,"levels":[{"hp":10,"atk":3,"def":1,"spd":4,"cost":{"gold":160,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":25,"atk":10,"def":5,"spd":4,"cost":{"gold":240,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"ind_1","name":"焊枪工兵","tier":"低阶进阶","role":"维修机械单位","weekly":40,"cap":90,"levels":[{"hp":15,"atk":3,"def":2,"spd":4,"cost":{"gold":320,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":30,"atk":10,"def":6,"spd":4,"cost":{"gold":480,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"ind_2","name":"蒸汽炮士","tier":"中阶","role":"远程蒸汽炮射手；可近战，近战攻击力低","weekly":25,"cap":60,"levels":[{"hp":14,"atk":6,"def":2,"spd":4,"cost":{"gold":580,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":29,"atk":13,"def":6,"spd":4,"cost":{"gold":850,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"ind_3","name":"机车冲锋队","tier":"中阶机动","role":"高速机械冲锋","weekly":16,"cap":40,"levels":[{"hp":19,"atk":7,"def":2,"spd":7,"cost":{"gold":420,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":34,"atk":14,"def":6,"spd":7,"cost":{"gold":620,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"ind_4","name":"锅炉装甲兵","tier":"中坚","role":"中坚重甲前排","weekly":12,"cap":30,"levels":[{"hp":28,"atk":6,"def":5,"spd":3,"cost":{"gold":540,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":43,"atk":13,"def":9,"spd":3,"cost":{"gold":780,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"ind_5","name":"巨构傀儡","tier":"高阶","role":"高阶重型","weekly":8,"cap":20,"levels":[{"hp":36,"atk":8,"def":6,"spd":3,"cost":{"gold":880,"wood":3,"stone":8,"gem":1,"alch":1}},{"hp":51,"atk":15,"def":10,"spd":3,"cost":{"gold":1280,"wood":4,"stone":11,"gem":2,"alch":2}}]},{"id":"ind_6","name":"铁轨巨兽","tier":"终极","role":"终极蒸汽巨兽，碾压战场","weekly":5,"cap":10,"levels":[{"hp":50,"atk":11,"def":8,"spd":4,"cost":{"gold":900,"wood":3,"stone":7,"gem":2,"alch":2}},{"hp":65,"atk":18,"def":12,"spd":4,"cost":{"gold":1300,"wood":4,"stone":9,"gem":3,"alch":3}}]}],"tide":[{"id":"tide_0","name":"潮汐游民","tier":"低阶","role":"水域高速","weekly":60,"cap":120,"levels":[{"hp":9,"atk":3,"def":1,"spd":6,"cost":{"gold":145,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":24,"atk":10,"def":5,"spd":6,"cost":{"gold":225,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"tide_1","name":"礁石守卫","tier":"低阶进阶","role":"低阶甲壳盾兵","weekly":40,"cap":90,"levels":[{"hp":15,"atk":3,"def":3,"spd":3,"cost":{"gold":220,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":30,"atk":10,"def":7,"spd":3,"cost":{"gold":340,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"tide_2","name":"珊瑚弓手","tier":"中阶","role":"远程弓射手；可近战，近战攻击力低","weekly":25,"cap":60,"levels":[{"hp":12,"atk":5,"def":2,"spd":5,"cost":{"gold":290,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":27,"atk":12,"def":6,"spd":5,"cost":{"gold":450,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"tide_3","name":"鲛鳞卫士","tier":"中阶机动","role":"均衡前排","weekly":16,"cap":40,"levels":[{"hp":21,"atk":6,"def":3,"spd":5,"cost":{"gold":530,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":36,"atk":13,"def":7,"spd":5,"cost":{"gold":770,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"tide_4","name":"深海祭司","tier":"中坚","role":"中坚水系辅助，治疗与束缚","weekly":12,"cap":30,"levels":[{"hp":22,"atk":6,"def":3,"spd":5,"cost":{"gold":540,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":37,"atk":13,"def":7,"spd":5,"cost":{"gold":780,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"tide_5","name":"鳌甲督军","tier":"高阶","role":"高阶精英","weekly":8,"cap":20,"levels":[{"hp":32,"atk":9,"def":5,"spd":5,"cost":{"gold":860,"wood":2,"stone":5,"gem":1,"alch":1}},{"hp":47,"atk":16,"def":9,"spd":5,"cost":{"gold":1230,"wood":3,"stone":7,"gem":2,"alch":2}}]},{"id":"tide_6","name":"深渊利维坦","tier":"终极","role":"终极深海巨兽","weekly":5,"cap":10,"levels":[{"hp":48,"atk":12,"def":7,"spd":5,"cost":{"gold":900,"wood":3,"stone":7,"gem":2,"alch":2}},{"hp":63,"atk":19,"def":11,"spd":5,"cost":{"gold":1300,"wood":4,"stone":9,"gem":3,"alch":3}}]}],"chrono":[{"id":"chrono_0","name":"时序残影","tier":"低阶","role":"脆、高机动","weekly":60,"cap":120,"levels":[{"hp":8,"atk":3,"def":1,"spd":7,"cost":{"gold":175,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":23,"atk":10,"def":5,"spd":7,"cost":{"gold":255,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"chrono_1","name":"镌刻卫士","tier":"低阶进阶","role":"低阶刻纹盾卫","weekly":40,"cap":90,"levels":[{"hp":14,"atk":3,"def":3,"spd":4,"cost":{"gold":220,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":29,"atk":10,"def":7,"spd":4,"cost":{"gold":340,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"chrono_2","name":"刻痕法师","tier":"中阶","role":"时序远程法术射手；可近战，近战攻击力低","weekly":25,"cap":60,"levels":[{"hp":12,"atk":5,"def":1,"spd":5,"cost":{"gold":335,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":27,"atk":12,"def":5,"spd":5,"cost":{"gold":510,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"chrono_3","name":"断柱卫士","tier":"中阶机动","role":"重甲稳定","weekly":16,"cap":40,"levels":[{"hp":22,"atk":6,"def":4,"spd":3,"cost":{"gold":545,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":37,"atk":13,"def":8,"spd":3,"cost":{"gold":800,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"chrono_4","name":"封时祭司","tier":"中坚","role":"中坚时间辅助，减速与封时","weekly":12,"cap":30,"levels":[{"hp":22,"atk":6,"def":3,"spd":5,"cost":{"gold":540,"wood":0,"stone":0,"gem":0,"alch":0}},{"hp":37,"atk":13,"def":7,"spd":5,"cost":{"gold":780,"wood":0,"stone":0,"gem":0,"alch":0}}]},{"id":"chrono_5","name":"时序行者","tier":"高阶","role":"高阶时序单位","weekly":8,"cap":20,"levels":[{"hp":30,"atk":9,"def":4,"spd":6,"cost":{"gold":890,"wood":2,"stone":6,"gem":1,"alch":1}},{"hp":45,"atk":16,"def":8,"spd":6,"cost":{"gold":1310,"wood":3,"stone":8,"gem":2,"alch":2}}]},{"id":"chrono_6","name":"无尽钟摆","tier":"终极","role":"终极时序单位，时间掌控","weekly":5,"cap":10,"levels":[{"hp":46,"atk":12,"def":7,"spd":6,"cost":{"gold":900,"wood":3,"stone":7,"gem":2,"alch":2}},{"hp":61,"atk":19,"def":11,"spd":6,"cost":{"gold":1300,"wood":4,"stone":9,"gem":3,"alch":3}}]}]};

  var FALLBACK_FACTION_INFO = [
    { key: 'eg', name: '冥河圣殿', sub: '古埃及', accent: '#c9a6e8', emblem: '☥' },
    { key: 'cn', name: '天机幕府', sub: '古中国', accent: '#dfb36b', emblem: '☯' },
    { key: 'ind', name: '蒸汽纪元', sub: '工业革命', accent: '#e0a561', emblem: '⚙' },
    { key: 'tide', name: '汐渊', sub: '海洋潮汐', accent: '#6fd5d6', emblem: '◈' },
    { key: 'chrono', name: '时墟', sub: '时间残墟', accent: '#b7b4e7', emblem: '⧗' }
  ];

  var FALLBACK_HEROES = [
    { id: 'anubis', name: '阿努比斯', title: '', role: '攻坚主战', faction: 'eg', specialty: '秤心', specialtyDesc: '开战时己方首回合受到的伤害 -1，敌方首回合伤害 +1；守序审判风格的前排核心。', bio: '冥界引路人，用天平称量每一颗心，战场上只负责判生死、不负责谈条件。' },
    { id: 'ramesses', name: '拉美西斯', title: '', role: '经济运营', faction: 'eg', specialty: '尼罗统御', specialtyDesc: '城镇税收与祭祀周产提升，本城额外一次低阶亡灵招募。', bio: '法老即神权即国库，把神庙、粮仓与陵墓工程都算进战争预算里。' },
    { id: 'thoth', name: '托特', title: '', role: '魔法战术', faction: 'eg', specialty: '录灵', specialtyDesc: '己方每有一组亡灵存活，每回合额外恢复 1 点魔力；魔法书可多带一格。', bio: '月神与书记官，记录亡者之名，也顺手把名字改成自己的兵。' },
    { id: 'machao', name: '马超', title: '', role: '攻坚主战', faction: 'cn', specialty: '铁骑', specialtyDesc: '骑兵类首击伤害 +，冲锋距离额外 +1 格。', bio: '西凉铁骑踏尘而来，把战场从谋士的棋盘改写成一条直线。' },
    { id: 'zhudi', name: '朱棣', title: '虎符将军', role: '经济运营', faction: 'cn', specialty: '调兵', specialtyDesc: '英雄间转运部队不消耗移动力，副将接力零损耗，城镇招募位 +1。', bio: '手里只有半枚虎符，却能让三路兵马按同一刻钟抵达。' },
    { id: 'wolong', name: '卧龙军师', title: '', role: '魔法战术', faction: 'cn', specialty: '观星', specialtyDesc: '战前可预知敌方一组部署，并免费调整己方初始站位；计谋类法术可结算两次（每战一次）。', bio: '羽扇未动，天象已先改；他不召兵，他改的是兵该怎么站。' },
    { id: 'stephenson', name: '斯蒂芬森', title: '', role: '攻坚主战', faction: 'ind', specialty: '轨道延伸', specialtyDesc: '大地图移动力 +，首战攻击距离与冲锋伤害提升。', bio: '铁路修到哪里，兵就压到哪里；他是用铁轨丈量战场的人。' },
    { id: 'arkwright', name: '阿克莱特', title: '', role: '经济运营', faction: 'ind', specialty: '流水线', specialtyDesc: '兵种周产与建筑效率提升，低级兵招募成本下降。', bio: '他不打胜仗，他让胜仗按班次、按定额、按产量稳定出厂。' },
    { id: 'watt', name: '瓦特', title: '', role: '魔法战术', faction: 'ind', specialty: '调速器', specialtyDesc: '蒸汽上限 +1，过载冷却缩短，机械单位可额外获得一次校准（免疫一次负面法术）。', bio: '别人给蒸汽加煤，他给蒸汽加秩序；效率本身就是他最强的法术。' },
    { id: 'lanxi', name: '澜汐', title: '', role: '攻坚主战', faction: 'tide', specialty: '驭潮', specialtyDesc: '掌控全场潮位走向，涨潮时己方移动与速度 +，突袭距离 +1。', bio: '潮水由她下令涨落，敌军的阵线只是被浪推开的一道浅痕。' },
    { id: 'cangyan', name: '沧岩', title: '', role: '经济运营', faction: 'tide', specialty: '固礁', specialtyDesc: '城镇与守军防御提升，受击累积「汐痕」可换取资源或部队补充。', bio: '守礁者把损失当存款；礁石不动，城便不破。' },
    { id: 'jiaoge', name: '鲛歌', title: '', role: '魔法战术', faction: 'tide', specialty: '海谣', specialtyDesc: '每战首次施法后可再免费施放一次同级水系法术；为友军补血或回魔。', bio: '一支歌就能让海面变阵；她唱的不是曲，是水文与军令。' },
    { id: 'kelvren', name: '刻旅人', title: '', role: '攻坚主战', faction: 'chrono', specialty: '深镌', specialtyDesc: '己方单位每战获得刻印额外 +1，达阈值更快触发「重刻」爆发。', bio: '锋行镌刻者，用刻锥在时间里划开口子，替队友把爆发提前三刻钟。' },
    { id: 'linuo', name: '莉诺', title: '', role: '经济运营', faction: 'chrono', specialty: '抚痕', specialtyDesc: '溢出的刻印转化为城镇资源或部队恢复，手牌、资源循环更顺。', bio: '她抚平失控的时间伤痕，把副作用折算成补给，再分给每一个人。' },
    { id: 'ainuoer', name: '艾诺尔', title: '', role: '魔法战术', faction: 'chrono', specialty: '静墟', specialtyDesc: '己方每回合首次受伤 -1，可自由切换全场封时、流时；切换后己方单位获得 1 层刻印。', bio: '封时守望者，稳住时间秩序；她让全队在最合适的节拍上出手。' }
  ];

  var SPELLS = {
    eg: [
      { id: 'eg-spell-1', name: '亡灵低语', cost: { gold: 120 }, desc: '让亡者替你探路：揭示附近区域的阴影与陷阱。' },
      { id: 'eg-spell-2', name: '天平裁决', cost: { gold: 180 }, desc: '审判一名敌人，按其罪业削弱其防御。' },
      { id: 'eg-spell-3', name: '尼罗赐福', cost: { gold: 260 }, desc: '以河水祝福友军，恢复生命并净化异常。' },
      { id: 'eg-spell-4', name: '沙暴之幕', cost: { gold: 380 }, desc: '掀起沙幕遮蔽战场，降低敌方远程命中。' },
      { id: 'eg-spell-5', name: '复生秘仪', cost: { gold: 540 }, desc: '在战场上重燃亡者之火，召回一队倒下的单位。' }
    ],
    cn: [
      { id: 'cn-spell-1', name: '草船借箭', cost: { gold: 120 }, desc: '借敌方齐射之势，将一部分远程伤害化为己用。' },
      { id: 'cn-spell-2', name: '八阵图', cost: { gold: 180 }, desc: '布下石阵，强化己方站位并迟滞敌军穿行。' },
      { id: 'cn-spell-3', name: '观星借风', cost: { gold: 260 }, desc: '观星借风，让远程部队获得额外射程与命中。' },
      { id: 'cn-spell-4', name: '虎符调令', cost: { gold: 380 }, desc: '调动一支友军立即再行动一次，并恢复士气。' },
      { id: 'cn-spell-5', name: '火计连营', cost: { gold: 540 }, desc: '点燃敌阵，造成持续灼烧并蔓延至相邻单位。' }
    ],
    ind: [
      { id: 'ind-spell-1', name: '蒸汽过载', cost: { gold: 120 }, desc: '让机械单位短时过载，获得额外行动与攻击。' },
      { id: 'ind-spell-2', name: '铆钉暴雨', cost: { gold: 180 }, desc: '向敌军倾泻铆钉，造成范围伤害并降低护甲。' },
      { id: 'ind-spell-3', name: '铁轨冲锋', cost: { gold: 260 }, desc: '沿直线发起蒸汽冲锋，撞退路径上的敌人。' },
      { id: 'ind-spell-4', name: '锅炉增压', cost: { gold: 380 }, desc: '提高全队气压，强化下一次攻击的伤害。' },
      { id: 'ind-spell-5', name: '齿轮律令', cost: { gold: 540 }, desc: '以齿轮律令重置一队机械单位的技能冷却。' }
    ],
    tide: [
      { id: 'tide-spell-1', name: '潮汐回响', cost: { gold: 120 }, desc: '记录此刻潮位，回合结束时再触发一次潮汐效果。' },
      { id: 'tide-spell-2', name: '珊瑚壁垒', cost: { gold: 180 }, desc: '召出珊瑚壁垒，为友军提供护盾并阻挡远程攻击。' },
      { id: 'tide-spell-3', name: '鲛歌疗愈', cost: { gold: 260 }, desc: '海谣抚过伤口，为范围内友军持续恢复生命。' },
      { id: 'tide-spell-4', name: '深海呼唤', cost: { gold: 380 }, desc: '从深海峡缝中召来海兽冲击敌军阵线。' },
      { id: 'tide-spell-5', name: '利维坦之怒', cost: { gold: 540 }, desc: '召唤深渊巨兽掀起巨浪，对全体敌人造成伤害并击退。' }
    ],
    chrono: [
      { id: 'chrono-spell-1', name: '时滞', cost: { gold: 120 }, desc: '令一名敌人的行动条延后，并降低其速度。' },
      { id: 'chrono-spell-2', name: '刻痕爆发', cost: { gold: 180 }, desc: '引爆目标身上的刻印，按层数造成额外伤害。' },
      { id: 'chrono-spell-3', name: '逆流', cost: { gold: 260 }, desc: '将本回合的状态倒回一步，恢复己方位置与生命。' },
      { id: 'chrono-spell-4', name: '封时圣域', cost: { gold: 380 }, desc: '冻结一片区域的时光，使敌军无法行动一回合。' },
      { id: 'chrono-spell-5', name: '重刻', cost: { gold: 540 }, desc: '抹去并重新刻写目标的时间线，刷新其全部技能。' }
    ]
  };

  function b(id, name, type, art, x, y, unitIndex, desc, fn, opt) {
    opt = opt || {};
    return {
      id: id, name: name, type: type, art: art, x: x, y: y,
      unitIndex: unitIndex, desc: desc, fn: fn,
      cost: opt.cost || [120, 4, 2, 0, 0],
      landmark: !!opt.landmark, hall: opt.hall, anim: opt.anim || 'ambient-glow',
      variant: opt.variant || ''
    };
  }

  var TOWN_SPECS = [
    {
      id: 'eg', name: '往生天平城', faction: 'eg', factionName: '冥河圣殿',
      theme: '审判与亡者 · 沙海神权', tagline: '天秤称心，亡者复生',
      lore: '沙海尽头，天秤与亡者共治的古城。尼罗河在城墙外拐弯，方尖碑把月光切成一条通往冥界的路。',
      palette: { sky: '#2a1b2f', ground: '#8f6b3f', accent: '#c9a6e8', buildingColors: ['#d4a45a', '#c39452', '#b8894c', '#cfa25f', '#a27a47'] },
      buildings: [
        b('eg-hall', '称心殿', 'hall', 'palace', .50, .56, -1,
          '审判之城的心脏。天秤垂在殿门前，称量每一颗归来的心。',
          '一城中枢。升级主殿可解锁高阶兵种建筑，并提高全城营造等级上限。',
          { cost: [240, 8, 8, 0, 0], landmark: true, anim: 'sun-disc-aura', variant: 'gilded-pylon' }),
        b('eg-balance', '天平神坛', 'recruit', 'scales-shrine', .50, .26, 5,
          '两边托盘一端放羽毛，一端放人心；守卫只服从称量结果。',
          '招募「天平守卫」；每周为兵源库补充 8 名（上限 20）。',
          { cost: [420, 12, 12, 1, 1], landmark: true, anim: 'scales-glow-runes', variant: 'violet-altar' }),
        b('eg-obelisks', '方尖碑群', 'landmark', 'obelisks', .22, .28, -1,
          '三座刻满亡灵经文的方尖碑，把星光折射成淡紫色的护城结界。',
          '地标 · 提升城邦威仪；升级可点亮更多符文。',
          { cost: [220, 6, 10, 1, 0], landmark: true, anim: 'rune-pulse', variant: 'lapis-spire' }),
        b('eg-colossus', '阿努比斯巨像', 'recruit', 'colossus', .81, .28, 6,
          '胡狼首的巨像俯瞰全城，秤砣每一次轻响，都会有一尊石像睁开眼睛。',
          '招募「阿努比斯巨像」；每周为兵源库补充 5 名（上限 10）。',
          { cost: [520, 14, 16, 2, 1], landmark: true, anim: 'eye-flare-purple', variant: 'sandstone-idol' }),
        b('eg-arrow', '尼罗箭台', 'special', 'archer-tower', .09, .45, -1,
          '河岸高台上的射手哨位，紫旗指向芦苇深处。',
          '城防哨塔 · 为尼罗河岸提供警戒；升级可强化哨戒范围。',
          { cost: [170, 5, 4, 0, 0], landmark: true, anim: 'flag-river-wind', variant: 'river-watch' }),
        b('eg-guild', '托特魔法行会', 'guild', 'ibis-guild', .28, .43, -1,
          '鹭首神托特的书记官们在这里抄写经文，也把经文变成法术。',
          '魔法行会 · 可用金币研习本阵营 5 项秘术。',
          { cost: [280, 8, 6, 1, 0], anim: 'floating-glyph', variant: 'scroll-violet' }),
        b('eg-gate', '亡灵经文城门', 'gate', 'pylon-gate', .91, .46, -1,
          '双塔城门刻满通往来世的经文，翼日盘在门楣上守望商旅。',
          '城门 · 远征的起点与归途；升级可强化城防。',
          { cost: [180, 6, 8, 0, 0], landmark: true, anim: 'winged-sun-halo', variant: 'pylon-entry' }),
        b('eg-vault', '尘沙窖', 'recruit', 'vault', .13, .63, 0,
          '半埋沙丘之下的地窖，干燥、阴凉，是骸骨兵列队醒来的地方。',
          '招募「骸骨兵」；每周为兵源库补充 60 名（上限 120）。',
          { cost: [120, 4, 2, 0, 0], anim: 'dust-mote-shimmer', variant: 'buried-silo' }),
        b('eg-chariot', '胡狼战车坊', 'recruit', 'chariot-shop', .29, .62, 3,
          '木轮与金饰在棚下排成一列，胡狼首的旗旒等着迎风。',
          '招募「胡狼战车」；每周为兵源库补充 16 名（上限 40）。',
          { cost: [230, 8, 4, 0, 0], anim: 'banners-nickel', variant: 'canopy-workshop' }),
        b('eg-sarcophagus', '石棺陵寝', 'recruit', 'sarcophagus', .83, .59, 1,
          '金纹石棺一层层码入陵寝，木乃伊卫士在香油与绷带间起身。',
          '招募「木乃伊卫士」；每周为兵源库补充 40 名（上限 90）。',
          { cost: [180, 5, 4, 0, 0], landmark: true, anim: 'gold-stripe-glint', variant: 'gilded-tomb' }),
        b('eg-mausoleum', '亡者祭堂', 'recruit', 'mausoleum', .71, .68, 2,
          '列柱之间燃着不灭的紫焰，亡灵祭司在香烟里诵读名字。',
          '招募「亡灵祭司」；每周为兵源库补充 25 名（上限 60）。',
          { cost: [220, 7, 5, 0, 0], anim: 'purple-flame', variant: 'columned-rites' }),
        b('eg-barracks', '矛卫营房', 'recruit', 'barracks', .11, .81, 4,
          '土坯营房前竖着一排长矛，尼罗河矛卫在这里磨亮盾缘。',
          '招募「尼罗河矛卫」；每周为兵源库补充 12 名（上限 30）。',
          { cost: [300, 9, 8, 0, 0], anim: 'spear-glint', variant: 'mudbrick-barracks' }),
        b('eg-granary', '尼罗河粮仓', 'special', 'granary', .30, .82, -1,
          '三座圆顶粮仓守着河运来的麦子，是新城第一口饱饭。',
          '粮仓 · 保障民生与驻军补给；升级可扩充仓廪。',
          { cost: [160, 5, 4, 0, 0], landmark: true, anim: 'grain-dust', variant: 'nile-silo' }),
        b('eg-revival', '复生石室', 'special', 'revival', .51, .82, -1,
          '石室中央的安卡在幽光里缓缓旋转，传说死者只是在此暂歇。',
          '圣地 · 为阵亡单位保留复生仪式；升级可强化复生祝福。',
          { cost: [210, 6, 6, 1, 0], landmark: true, anim: 'ankh-halo', variant: 'ankh-chamber' }),
        b('eg-tavern', '祭司酒馆', 'tavern', 'tavern', .72, .84, -1,
          '祭司卸下仪仗，在这里用椰枣酒换远征故事。',
          '英杰酒馆 · 可招募本阵营三位英杰，并设为当前主将。',
          { cost: [160, 6, 4, 0, 0], anim: 'lantern-sway', variant: 'purple-awning' })
      ]
    },
    {
      id: 'cn', name: '观星虎符城', faction: 'cn', factionName: '天机幕府',
      theme: '谋略与机变 · 观星点将', tagline: '观星借风，虎符点将',
      lore: '云海之下，蓝灰夯土围成的军机之城。观星台问天，点将台聚将，半枚虎符可调三路兵。',
      palette: { sky: '#152b3a', ground: '#465e68', accent: '#dfb36b', flag: '#d94d3a', buildingColors: ['#718896', '#8297a0', '#607885', '#8e9d9c', '#7c907d'] },
      buildings: [
        b('cn-hall', '虎符点将台', 'hall', 'review-platform', .50, .56, -1,
          '点将台居中而立，虎符落案，三军屏息。',
          '一城中枢。升级主殿可解锁高阶兵种建筑，并提高全城营造等级上限。',
          { cost: [240, 8, 8, 0, 0], landmark: true, anim: 'tiger-tally-pulse', variant: 'red-review' }),
        b('cn-observatory', '观星台', 'landmark', 'observatory', .50, .22, -1,
          '全城最高的木构高台，夜夜有人在这里校准星图与兵符。',
          '地标 · 观星问天，为军机提供星象加成；升级可望得更远。',
          { cost: [300, 10, 8, 1, 0], landmark: true, anim: 'armillary-spin', variant: 'star-terrace' }),
        b('cn-guild', '奇门术院', 'guild', 'arcane-academy', .20, .30, -1,
          '奇门遁甲与机关术同院研习，檐下悬着八阵铜镜。',
          '魔法行会 · 可用金币研习本阵营 5 项秘术。',
          { cost: [280, 8, 6, 1, 0], anim: 'bagua-rotate', variant: 'bagua-hall' }),
        b('cn-beacon', '烽燧哨塔', 'special', 'beacon', .80, .29, -1,
          '狼烟一起，百里可见；塔上永远留着一束不熄的火。',
          '城防哨塔 · 为幕府提供烽火预警；升级可延长烽火距离。',
          { cost: [170, 5, 6, 0, 0], landmark: true, anim: 'beacon-smoke', variant: 'rammed-earth-beacon' }),
        b('cn-stable', '西凉马厩', 'special', 'stable', .09, .48, -1,
          '西凉来的高头大马在槽前喷着白气，马夫说它们听得懂鼓点。',
          '马厩 · 为骑兵提供精料与调养；升级可提升骑军士气。',
          { cost: [180, 8, 3, 0, 0], anim: 'banner-wave', variant: 'wooden-stable' }),
        b('cn-shield', '枪盾坞', 'recruit', 'shield-yard', .28, .47, 1,
          '盾牌挂满一侧木架，长枪在另一侧排成密密的林。',
          '招募「汉军枪盾」；每周为兵源库补充 40 名（上限 90）。',
          { cost: [180, 6, 4, 0, 0], anim: 'flag-wave', variant: 'red-rack' }),
        b('cn-ram', '冲车工坊', 'special', 'siege-shop', .71, .45, -1,
          '带顶棚的冲车与云梯摆在工棚前，木屑落在墨线旁。',
          '器械工坊 · 制造攻城冲车与云梯；升级可提高破门能力。',
          { cost: [210, 8, 4, 0, 0], anim: 'rope-winch', variant: 'siege-canopy' }),
        b('cn-post', '军中驿站', 'special', 'post-station', .91, .47, -1,
          '换马的驿卒在门口匆匆喝完一碗热汤，红灯笼从夜里亮到天明。',
          '驿站 · 接待往来的信使与英雄；升级可增加驿马。',
          { cost: [160, 5, 4, 0, 0], anim: 'lantern-sway', variant: 'post-house' }),
        b('cn-cavalry', '虎豹骑营', 'recruit', 'tiger-cavalry', .84, .64, 4,
          '帐前立着虎豹旗，重骑的铁甲在暮色里泛着冷光。',
          '招募「虎豹重骑」；每周为兵源库补充 12 名（上限 30）。',
          { cost: [300, 9, 8, 0, 0], anim: 'tiger-banner-wave', variant: 'tiger-tent' }),
        b('cn-village', '乡勇营', 'recruit', 'barracks-cn', .12, .64, 0,
          '夯土墙围着几间营房，乡勇们白日在田里，夜里在营里。',
          '招募「斥候」；每周为兵源库补充 60 名（上限 120）。',
          { cost: [120, 4, 2, 0, 0], anim: 'pennant-wave', variant: 'mudbarrack' }),
        b('cn-crossbow', '强弩阁', 'recruit', 'crossbow-pavilion', .30, .64, 2,
          '阁楼上架着一张比人还高的强弩，箭槽擦得发亮。',
          '招募「木弩兵」；每周为兵源库补充 25 名（上限 60）。',
          { cost: [220, 7, 5, 0, 0], anim: 'gear-turn-crossbow', variant: 'crossbow-pavilion' }),
        b('cn-gears', '机括总坊', 'recruit', 'gear-hall', .69, .66, 3,
          '总坊里木轮与铜齿日夜咬合，机关兵在墨家图谱前受训。',
          '招募「机关兵」；每周为兵源库补充 16 名（上限 40）。',
          { cost: [260, 8, 7, 0, 0], anim: 'gear-turn', variant: 'gear-workshop' }),
        b('cn-ox', '木牛台', 'recruit', 'ox-platform', .50, .81, 6,
          '木牛流马停在石台上，腹中藏着齿轮与粮匣，鼻端还系着红绸。',
          '招募「木牛流马巨械」；每周为兵源库补充 5 名（上限 10）。',
          { cost: [520, 14, 16, 2, 1], anim: 'gear-turn-slow', variant: 'wooden-ox' }),
        b('cn-inn', '军帐酒馆', 'tavern', 'tavern-cn', .30, .83, -1,
          '军帐里挂着红灯笼，酒碗碰响时，连帐外的旗都像在听故事。',
          '英杰酒馆 · 可招募本阵营三位英杰，并设为当前主将。',
          { cost: [160, 6, 4, 0, 0], anim: 'lantern-sway', variant: 'red-field-inn' }),
        b('cn-champion', '虎符骁骑营', 'recruit', 'champion-camp', .11, .82, 5,
          '半枚虎符悬在主帐，骁骑的披风与旌旗同样鲜红。',
          '招募「虎符骁骑」；每周为兵源库补充 8 名（上限 20）。',
          { cost: [420, 12, 12, 1, 1], anim: 'tiger-tally-wave', variant: 'champion-tent' }),
        b('cn-gate', '军事城门', 'gate', 'city-gate', .90, .82, -1,
          '蓝灰城墙与重檐门楼扼住要道，红缨在垛口上像一排火。',
          '城门 · 远征的起点与归途；升级可强化城防。',
          { cost: [180, 6, 8, 0, 0], landmark: true, anim: 'gate-lantern-glow', variant: 'rammed-city-gate' })
      ]
    },
    {
      id: 'ind', name: '熔炉轨道城', faction: 'ind', factionName: '蒸汽纪元',
      theme: '蒸汽与齿轮 · 熔炉轨道', tagline: '炉火不熄，铁轨无尽',
      lore: '煤烟与蒸汽托起的钢铁之城。轨道从中央锅炉一直铺到天边，工厂的汽笛就是这里的晨钟。',
      palette: { sky: '#211f25', ground: '#3c4148', accent: '#e5a24b', buildingColors: ['#74767b', '#5d626b', '#8d806e', '#6b717a', '#9b7650'] },
      buildings: [
        b('ind-hall', '中央锅炉房', 'hall', 'central-boiler', .50, .55, -1,
          '全城的心脏。炉膛里火舌翻滚，蒸汽顺着铜管送往每一条街巷。',
          '一城中枢。升级主殿可解锁高阶兵种建筑，并提高全城营造等级上限。',
          { cost: [250, 9, 10, 0, 0], landmark: true, anim: 'furnace-fire-pressure', variant: 'brass-boiler' }),
        b('ind-mainhub', '主线枢纽', 'landmark', 'rail-hub', .50, .25, -1,
          '主干线的道岔与信号楼都在这里，汽笛一响，半城的人都抬头。',
          '铁路枢纽 · 连通主线的客货调度；升级可提高线路吞吐。',
          { cost: [230, 8, 8, 0, 0], landmark: true, anim: 'signal-blink', variant: 'signal-gantry' }),
        b('ind-railhub', '铁路枢纽', 'special', 'rail-hub-small', .27, .31, -1,
          '水塔、道班房与扳道器挤在岔口，铁轨从屋后伸向地平线。',
          '铁路枢纽 · 调度支线与补给列车；升级可提高线路吞吐。',
          { cost: [210, 7, 8, 0, 0], landmark: true, anim: 'signal-blink', variant: 'switch-tower' }),
        b('ind-railbeast', '铁轨巨兽停靠区', 'recruit', 'rail-beast', .80, .27, 6,
          '专为铁轨巨兽修建的停靠棚，地板会随着它的锅炉一起震动。',
          '招募「铁轨巨兽」；每周为兵源库补充 5 名（上限 10）。',
          { cost: [520, 14, 16, 2, 1], landmark: true, anim: 'steam-puff-slow', variant: 'titan-depot' }),
        b('ind-dorm', '工棚宿舍', 'recruit', 'worker-dorm', .10, .47, 0,
          '红砖工棚整齐排开，窗台晾着工装，下工的钟声一响就热闹起来。',
          '招募「蒸汽杂役」；每周为兵源库补充 60 名（上限 120）。',
          { cost: [120, 5, 3, 0, 0], anim: 'lantern-flicker', variant: 'brick-dorm' }),
        b('ind-rivet', '铆工车间', 'recruit', 'rivet-workshop', .28, .45, 1,
          '铆钉枪的哒哒声从清晨响到黄昏，吊钩在梁下缓缓摆动。',
          '招募「焊枪工兵」；每周为兵源库补充 40 名（上限 90）。',
          { cost: [180, 7, 5, 0, 0], anim: 'sparks-fall', variant: 'tin-workshop' }),
        b('ind-firing', '火枪列阵场', 'recruit', 'firing-range', .09, .66, 2,
          '一排草靶立在土堤前，火枪列阵的硝烟顺着风压得很低。',
          '招募「蒸汽炮士」；每周为兵源库补充 25 名（上限 60）。',
          { cost: [230, 7, 5, 0, 0], anim: 'smoke-wisp', variant: 'target-range' }),
        b('ind-loco', '机车车库', 'recruit', 'locomotive-shed', .29, .65, 3,
          '拱形车库停着随时待发的机车，烟囱里已经积起薄薄的白汽。',
          '招募「机车冲锋队」；每周为兵源库补充 16 名（上限 40）。',
          { cost: [250, 9, 8, 0, 0], anim: 'steam-puff', variant: 'roundhouse' }),
        b('ind-armor', '锅炉装甲坊', 'recruit', 'armor-forge', .71, .58, 4,
          '炉火把装甲片的边缘烧得通红，压力表在墙上轻轻颤动。',
          '招募「锅炉装甲兵」；每周为兵源库补充 12 名（上限 30）。',
          { cost: [300, 9, 8, 0, 0], anim: 'furnace-glow', variant: 'boiler-armor' }),
        b('ind-cannon', '重炮铸造厂', 'recruit', 'cannon-foundry', .90, .61, 5,
          '巨大的炮管仰向天空，铁水包在轨道上缓缓滑过。',
          '招募「巨构傀儡」；每周为兵源库补充 8 名（上限 20）。',
          { cost: [420, 12, 12, 1, 1], anim: 'smoke-stack-glow', variant: 'foundry' }),
        b('ind-line', '流水线厂房', 'special', 'assembly-line', .12, .82, -1,
          '传送带一刻不停地转动，齿轮、钢盔和炮壳排着队流向下一道工序。',
          '流水线 · 提高工业产能；升级可加快生产节拍。',
          { cost: [240, 10, 8, 0, 0], landmark: true, anim: 'conveyor-run', variant: 'sawtooth-line' }),
        b('ind-inspect', '军械校验台', 'special', 'inspection-bench', .31, .82, -1,
          '每一门炮出厂前都要在这里过一遍压力与准星，校验员只认表针。',
          '校验台 · 检验军械质量；升级可提升装备可靠性。',
          { cost: [190, 6, 6, 0, 0], anim: 'gauge-needle', variant: 'test-rig' }),
        b('ind-club', '工人俱乐部', 'tavern', 'workers-club', .50, .82, -1,
          '铜管、木桌与一杯带泡沫的麦酒，工人们在这里交换班次和消息。',
          '英杰酒馆 · 可招募本阵营三位英杰，并设为当前主将。',
          { cost: [160, 6, 4, 0, 0], anim: 'lantern-flicker', variant: 'brass-club' }),
        b('ind-institute', '工程研究所', 'guild', 'institute', .70, .82, -1,
          '图纸铺满长桌，玻璃穹顶下摆着尚未命名的机器与一只巨大的齿轮。',
          '魔法行会 · 可用金币研习本阵营 5 项秘术。',
          { cost: [280, 8, 6, 1, 0], anim: 'gear-turn-slow', variant: 'glass-institute' }),
        b('ind-gate', '铸铁城门', 'gate', 'iron-gate', .90, .82, -1,
          '铆钉密布的铸铁城门沿着轨道洞开，门楣上的齿轮昼夜咬合。',
          '城门 · 远征的起点与归途；升级可强化城防。',
          { cost: [180, 6, 8, 0, 0], landmark: true, anim: 'gear-turn-slow', variant: 'iron-entry' })
      ]
    },
    {
      id: 'tide', name: '珊瑚礁堡城', faction: 'tide', factionName: '汐渊',
      theme: '潮汐与海谣 · 珊瑚深蓝', tagline: '潮起成歌，礁石成城',
      lore: '潮线之下的珊瑚都城。灯塔把潮声折成光，鲛歌在贝壳回廊里涨落，舰队枕着洋流入眠。',
      palette: { sky: '#062b3d', ground: '#14526a', accent: '#ffb7ca', buildingColors: ['#2c98a3', '#de7f9c', '#73c8c5', '#e7d8cb', '#57a782'] },
      buildings: [
        b('tide-hall', '潮汐灯塔', 'hall', 'lighthouse', .50, .55, -1,
          '高耸的珊瑚灯塔，塔顶的珍珠随潮汐明灭，为归航的舰队指路。',
          '一城中枢。升级主殿可解锁高阶兵种建筑，并提高全城营造等级上限。',
          { cost: [240, 8, 8, 0, 0], landmark: true, anim: 'beacon-sweep-bubbles', variant: 'pearl-lighthouse' }),
        b('tide-rift', '深渊裂谷', 'recruit', 'abyss-rift', .50, .24, 6,
          '海床最深处的发光裂隙，利维坦的阴影在蓝光里缓缓游过。',
          '招募「深渊利维坦」；每周为兵源库补充 5 名（上限 10）。',
          { cost: [520, 14, 16, 2, 1], landmark: true, anim: 'rift-glow', variant: 'abyss-trench' }),
        b('tide-reef', '礁岩哨所', 'recruit', 'reef-post', .29, .32, 1,
          '礁石垒成的哨台，哨兵举着螺号，盯着每一道不属于潮汐的波纹。',
          '招募「礁石守卫」；每周为兵源库补充 40 名（上限 90）。',
          { cost: [180, 5, 4, 0, 0], anim: 'kelp-sway', variant: 'reef-watch' }),
        b('tide-harbor', '鲛人港湾', 'recruit', 'merfolk-harbor', .86, .35, 3,
          '贝壳穹顶下的港湾，鲛人卫士列队跃入水中，鳞光连成一道弧。',
          '招募「鲛鳞卫士」；每周为兵源库补充 16 名（上限 40）。',
          { cost: [250, 8, 7, 0, 0], anim: 'bubble-rise', variant: 'shell-harbor' }),
        b('tide-crab', '潮蟹滩', 'recruit', 'crab-beach', .10, .46, 0,
          '退潮后的滩涂上，巨钳潮蟹与潮汐游民一同在礁石间穿行。',
          '招募「潮汐游民」；每周为兵源库补充 60 名（上限 120）。',
          { cost: [120, 4, 2, 0, 0], anim: 'bubble-rise', variant: 'crab-shallows' }),
        b('tide-altar', '深海祭台', 'recruit', 'deep-altar', .70, .45, 4,
          '巨蚌张开，珍珠照彻深蓝；深海祭司的歌声让海流慢了下来。',
          '招募「深海祭司」；每周为兵源库补充 12 名（上限 30）。',
          { cost: [300, 9, 8, 0, 0], anim: 'pearl-glow', variant: 'clam-altar' }),
        b('tide-crossbow', '珊瑚弩巢', 'recruit', 'coral-nest', .27, .58, 2,
          '粉色珊瑚枝杈间架着弩机，珊瑚弓手藏在花丛后瞄准。',
          '招募「珊瑚弓手」；每周为兵源库补充 25 名（上限 60）。',
          { cost: [220, 7, 5, 0, 0], anim: 'coral-pulse', variant: 'coral-nest' }),
        b('tide-turtle', '巨鳌洞窟', 'recruit', 'turtle-cave', .88, .54, 5,
          '巨鳌的背甲像一座小岛，洞窟深处是督军们议事的中庭。',
          '招募「鳌甲督军」；每周为兵源库补充 8 名（上限 20）。',
          { cost: [420, 12, 12, 1, 1], anim: 'bubble-big-slow', variant: 'turtle-hollow' }),
        b('tide-wreck', '沉船坞', 'special', 'shipwreck', .11, .70, -1,
          '折断的桅杆斜插在珊瑚里，船舱中的宝箱早已空了一半。',
          '沉船坞 · 修复并拆解沉船；升级可打捞更多海料。',
          { cost: [180, 7, 3, 0, 0], anim: 'kelp-sway', variant: 'broken-hull' }),
        b('tide-nursery', '珊瑚苗圃', 'special', 'coral-nursery', .30, .75, -1,
          '一株株新生珊瑚绑在木桩上，像海底的苗圃。',
          '珊瑚苗圃 · 培育建房用的珊瑚；升级可提高产量。',
          { cost: [150, 6, 4, 0, 0], anim: 'coral-pulse', variant: 'coral-garden' }),
        b('tide-corridor', '海谣回廊', 'landmark', 'song-gallery', .68, .61, -1,
          '贝壳拱门一道接一道，潮声经过时会自己哼出旋律。',
          '回廊 · 让鲛歌传遍全城；升级可增加海谣的余韵。',
          { cost: [200, 6, 6, 0, 0], landmark: true, anim: 'note-float', variant: 'shell-gallery' }),
        b('tide-tavern', '海港酒馆', 'tavern', 'harbor-tavern', .68, .79, -1,
          '海螺壳改成的酒馆里，水手们把今日的潮位写满墙壁。',
          '英杰酒馆 · 可招募本阵营三位英杰，并设为当前主将。',
          { cost: [160, 6, 4, 0, 0], anim: 'lantern-glow', variant: 'conch-tavern' }),
        b('tide-guild', '海谣法殿', 'guild', 'song-hall', .88, .76, -1,
          '海谣法殿的穹顶是一枚巨大的珍珠贝，潮汐的乐声在这里汇成法术。',
          '魔法行会 · 可用金币研习本阵营 5 项秘术。',
          { cost: [280, 8, 6, 1, 0], anim: 'wave-glow', variant: 'song-dome' }),
        b('tide-gate', '珊瑚城门', 'gate', 'coral-gate', .50, .84, -1,
          '珊瑚枝与贝壳搭成的拱门，珠光照亮进出珊瑚礁堡的每一条路。',
          '城门 · 远征的起点与归途；升级可强化城防。',
          { cost: [180, 6, 8, 0, 0], landmark: true, anim: 'gate-pearl-pulse', variant: 'coral-arch' })
      ]
    },
    {
      id: 'chrono', name: '钟塔刻痕城', faction: 'chrono', factionName: '时墟',
      theme: '时刻与残墟 · 银灰时隙', tagline: '钟摆悬停，刻痕成史',
      lore: '被时间遗忘的银灰城邦。钟面停在最辉煌的一刻，断裂的石阶与残墟悬浮在秒针之间。',
      palette: { sky: '#191831', ground: '#545572', accent: '#bfa6ff', buildingColors: ['#989eb6', '#b0b4cb', '#7e84a1', '#c5bbdf', '#8d79c8'] },
      buildings: [
        b('chrono-hall', '主钟塔', 'hall', 'clock-tower', .50, .55, -1,
          '全城最高的钟楼，钟面上的指针总在同一刻微微颤动。',
          '一城中枢。升级主殿可解锁高阶兵种建筑，并提高全城营造等级上限。',
          { cost: [240, 8, 8, 0, 0], landmark: true, anim: 'clock-hand-tick', variant: 'main-clock' }),
        b('chrono-pendulum', '终焉摆轮', 'landmark', 'end-pendulum', .50, .21, -1,
          '悬在残墟上空的巨大摆轮，后端系着一截断掉的时间。',
          '地标 · 终焉摆轮缓慢摆动，为全城提供时间锚点；升级可稳定裂隙。',
          { cost: [320, 10, 10, 1, 0], landmark: true, anim: 'pendulum-swing', variant: 'end-wheel' }),
        b('chrono-engraver', '镌刻卫所', 'recruit', 'engraver-post', .27, .32, 1,
          '石砌卫所外立着刻满誓文的石碑，镌刻卫士的甲片上也刻着同样的纹。',
          '招募「镌刻卫士」；每周为兵源库补充 40 名（上限 90）。',
          { cost: [180, 6, 5, 0, 0], anim: 'glyph-pulse', variant: 'rune-barracks' }),
        b('chrono-rifthunt', '裂隙猎场', 'recruit', 'rift-hunt', .79, .31, 3,
          '浮空岩台上裂开一道紫蓝色的缝，断柱卫士在裂隙边缘狩猎时间碎片。',
          '招募「断柱卫士」；每周为兵源库补充 16 名（上限 40）。',
          { cost: [250, 8, 8, 0, 0], anim: 'rift-float', variant: 'rift-island' }),
        b('chrono-dust', '尘埃回廊', 'recruit', 'dust-corridor', .10, .44, 0,
          '断柱与半截拱门之间飘着发光的尘埃，时序残影在光里时隐时现。',
          '招募「时序残影」；每周为兵源库补充 60 名（上限 120）。',
          { cost: [120, 4, 2, 0, 0], anim: 'dust-drift', variant: 'broken-colonnade' }),
        b('chrono-seal', '封时圣所', 'recruit', 'seal-sanctuary', .69, .45, 4,
          '锁链悬着沙漏与冰晶，圣所内的秒针一动不动。',
          '招募「封时祭司」；每周为兵源库补充 12 名（上限 30）。',
          { cost: [300, 9, 8, 0, 0], anim: 'hourglass-glow', variant: 'sealed-dome' }),
        b('chrono-reverse', '逆流箭廊', 'recruit', 'reverse-arch', .28, .55, 2,
          '箭廊里悬着反向转动的钟环，刻痕法师的箭矢沿着弧线倒飞。',
          '招募「刻痕法师」；每周为兵源库补充 25 名（上限 60）。',
          { cost: [220, 7, 5, 0, 0], anim: 'ring-spin-reverse', variant: 'reverse-arcade' }),
        b('chrono-workshop', '钟塔工坊', 'recruit', 'tower-workshop', .88, .58, 5,
          '小钟楼与工坊连成一体，齿轮、刻刀和未完成的零件堆满窗台。',
          '招募「时序行者」；每周为兵源库补充 8 名（上限 20）。',
          { cost: [420, 12, 12, 1, 1], anim: 'gear-turn-slow', variant: 'gear-workshop' }),
        b('chrono-scar', '刻痕工坊', 'recruit', 'scar-workshop', .69, .64, 6,
          '巨大的刻锥与石砧立在断墙上，无尽钟摆的第一道刻痕就在这里落下。',
          '招募「无尽钟摆」；每周为兵源库补充 5 名（上限 10）。',
          { cost: [520, 14, 16, 2, 1], anim: 'glyph-pulse', variant: 'scar-workshop' }),
        b('chrono-library', '残墟藏书阁', 'special', 'ruin-library', .12, .65, -1,
          '倾斜的书架悬在断墙之间，发光的书页绕着残柱缓缓飞旋。',
          '藏书阁 · 收藏残存的时序典籍；升级可解锁更多书页。',
          { cost: [200, 6, 6, 0, 0], landmark: true, anim: 'pages-float', variant: 'ruined-library' }),
        b('chrono-pool', '伤痕回响池', 'special', 'echo-pool', .11, .81, -1,
          '池水像一面打碎的钟面，投入一枚石子，会听见三年前的潮声。',
          '回响池 · 沉淀战斗留下的伤痕；升级可加快回响恢复。',
          { cost: [180, 5, 5, 0, 0], anim: 'ripple-glow', variant: 'echo-basin' }),
        b('chrono-inn', '时隙旅店', 'tavern', 'time-inn', .31, .82, -1,
          '歪斜的木楼里挂着沙漏招牌，旅人总说在这里睡一觉，醒来还是同一天。',
          '英杰酒馆 · 可招募本阵营三位英杰，并设为当前主将。',
          { cost: [160, 6, 4, 0, 0], anim: 'hourglass-sway', variant: 'crooked-inn' }),
        b('chrono-gate', '空间城门', 'gate', 'space-gate', .50, .84, -1,
          '椭圆形传送门嵌在城门中央，门外不是道路，而是折叠的星空。',
          '城门 · 远征的起点与归途；升级可强化空间通道。',
          { cost: [180, 6, 8, 0, 0], landmark: true, anim: 'portal-swirl', variant: 'space-portal' }),
        b('chrono-guild', '时序魔法行会', 'guild', 'chrono-guild', .88, .77, -1,
          '环形的时序塔上，星盘与钟环交错旋转，魔法行会在这里研习时间秘术。',
          '魔法行会 · 可用金币研习本阵营 5 项秘术。',
          { cost: [280, 8, 6, 1, 0], anim: 'orbit-rings', variant: 'arcane-tower' })
      ]
    }
  ];

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function toInt(v, def) { var n = Number(v); return isFinite(n) ? Math.floor(n) : (def || 0); }
  function toNonNegInt(v, def) { var n = toInt(v, def || 0); return n > 0 ? n : 0; }
  function toPositiveInt(v, def) { var n = toInt(v, def || 1); return n > 0 ? n : (def || 1); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function roundUp5(n) { return Math.ceil(Number(n) / 5) * 5; }

  function makeCost(gold, wood, stone, gem, alch) {
    return {
      gold: toNonNegInt(gold), wood: toNonNegInt(wood), stone: toNonNegInt(stone),
      gem: toNonNegInt(gem), alch: toNonNegInt(alch)
    };
  }
  function normalizeCost(c) {
    c = c || {};
    return makeCost(c.gold, c.wood, c.stone, c.gem, c.alch);
  }
  function normalizeUnit(raw) {
    var u = clone(raw);
    u.levels = (u.levels || []).map(function (lv) {
      return Object.assign({}, lv, { cost: normalizeCost(lv.cost) });
    });
    if (!u.levels.length) u.levels = [{ hp: 1, atk: 1, def: 1, spd: 1, cost: makeCost(100, 0, 0, 0, 0) }];
    u.weekly = toNonNegInt(u.weekly);
    u.cap = toNonNegInt(u.cap);
    return u;
  }
  function upgradeCostsFor(base, index) {
    var c2 = makeCost(
      roundUp5(base.gold * 1.55),
      base.wood + Math.max(2, Math.ceil(base.wood * 0.5)),
      base.stone + Math.max(2, Math.ceil(base.stone * 0.5)),
      base.gem + (index >= 3 ? 1 : 0),
      base.alch + (index >= 4 ? 1 : 0)
    );
    var c3 = makeCost(
      roundUp5(base.gold * 2.2),
      base.wood * 2 + 2,
      base.stone * 2 + 2,
      base.gem + 1,
      base.alch + 1
    );
    return [c2, c3];
  }
  function unlockHallFor(type, unitIndex) {
    if (type === 'recruit') return unitIndex >= 5 ? 2 : (unitIndex >= 3 ? 1 : 0);
    if (type === 'guild') return 1;
    return 0;
  }

  function externalFactions() {
    try { return root && root.HT_DATA && Array.isArray(root.HT_DATA.factions) ? root.HT_DATA.factions : null; }
    catch (e) { return null; }
  }
  function externalHeroes() {
    try { return root && root.HT_DATA && Array.isArray(root.HT_DATA.heroes) ? root.HT_DATA.heroes : null; }
    catch (e) { return null; }
  }

  var EXT_FACTIONS = externalFactions();
  var EXT_HEROES = externalHeroes();
  var FACTION_INFO = {};
  FALLBACK_FACTION_INFO.forEach(function (f) { FACTION_INFO[f.key] = Object.assign({}, f); });

  var TOWNS = {};
  var TOWN_LIST = [];
  TOWN_SPECS.forEach(function (spec) {
    var extFaction = null;
    if (EXT_FACTIONS) {
      for (var i = 0; i < EXT_FACTIONS.length; i++) if (EXT_FACTIONS[i].key === spec.id) { extFaction = EXT_FACTIONS[i]; break; }
    }
    if (extFaction) {
      FACTION_INFO[spec.id] = Object.assign({}, FACTION_INFO[spec.id], {
        key: spec.id, name: extFaction.name || spec.factionName,
        sub: extFaction.sub || FACTION_INFO[spec.id].sub,
        accent: extFaction.accent || FACTION_INFO[spec.id].accent,
        emblem: extFaction.emblem || FACTION_INFO[spec.id].emblem
      });
    }
    var info = FACTION_INFO[spec.id];
    var units = [];
    if (extFaction && Array.isArray(extFaction.units) && extFaction.units.length >= 7) {
      units = extFaction.units.slice(0, 7).map(normalizeUnit);
    } else {
      units = FALLBACK_UNITS[spec.id].map(normalizeUnit);
    }
    var heroSource = (EXT_HEROES || FALLBACK_HEROES).filter(function (h) { return h.faction === spec.id; }).slice(0, 3);
    var heroes = heroSource.map(function (h) {
      return {
        id: h.id, name: h.name, title: h.title || '', role: h.role || '',
        faction: h.faction, specialty: h.specialty || '', specialtyDesc: h.specialtyDesc || '',
        bio: h.bio || ''
      };
    });
    var buildings = spec.buildings.map(function (raw, index) {
      var unit = raw.unitIndex >= 0 ? units[raw.unitIndex] : null;
      var base = normalizeCost({ gold: raw.cost[0], wood: raw.cost[1], stone: raw.cost[2], gem: raw.cost[3], alch: raw.cost[4] });
      var upgrades = upgradeCostsFor(base, index);
      var reqHall = raw.hall == null ? unlockHallFor(raw.type, raw.unitIndex) : raw.hall;
      var weeklyLevels = unit ? [unit.weekly, Math.round(unit.weekly * 1.5), unit.weekly * 2] : [];
      return {
        id: raw.id, name: raw.name, faction: spec.id, type: raw.type, art: raw.art,
        level: 0, status: 'unbuilt', maxLevel: MAX_BUILDING_LEVEL,
        unlock: { hall: reqHall, day: 1, requires: {} },
        cost: base, costs: { build: base, upgrades: upgrades }, upgradeCosts: upgrades,
        function: raw.fn, desc: raw.desc,
        x: raw.x, y: raw.y,
        color: spec.palette.buildingColors[index % spec.palette.buildingColors.length],
        colorVariant: raw.variant || (spec.id + '-' + raw.type + '-' + (index + 1)),
        anim: raw.anim, animationHint: raw.anim,
        landmark: !!raw.landmark,
        unitIndex: raw.unitIndex >= 0 ? raw.unitIndex : null,
        unitId: unit ? unit.id : null,
        weeklyBase: unit ? unit.weekly : 0,
        stockCap: unit ? unit.cap : 0,
        yieldLevels: weeklyLevels
      };
    });
    var town = {
      id: spec.id, name: spec.name, faction: spec.id, factionName: info.name,
      theme: spec.theme, tagline: spec.tagline, lore: spec.lore,
      palette: clone(spec.palette),
      landmarks: buildings.filter(function (b) { return b.landmark; }).map(function (b) { return b.id; }),
      buildings: buildings, units: units, heroes: heroes,
      accent: info.accent, emblem: info.emblem
    };
    TOWNS[spec.id] = town;
    TOWN_LIST.push(town);
  });

  function getTownDef(townId) { return TOWNS[townId] || null; }
  function getTownDefs() { return TOWN_LIST.slice(); }
  function getFactionInfo(townId) { return FACTION_INFO[townId] || null; }
  function getBuildingDef(townId, buildingId) {
    var town = TOWNS[townId]; if (!town) return null;
    for (var i = 0; i < town.buildings.length; i++) if (town.buildings[i].id === buildingId) return town.buildings[i];
    return null;
  }
  function getSpells(townId) { return (SPELLS[townId] || []).slice(); }
  function getHeroes(townId) { return TOWNS[townId] ? TOWNS[townId].heroes.slice() : []; }
  function getRecruitBuildingDef(townId, unitIndex) {
    var town = TOWNS[townId]; if (!town) return null;
    for (var i = 0; i < town.buildings.length; i++) {
      var b = town.buildings[i];
      if (b.type === 'recruit' && b.unitIndex === unitIndex) return b;
    }
    return null;
  }
  function getHallDef(townId) {
    var town = TOWNS[townId]; if (!town) return null;
    for (var i = 0; i < town.buildings.length; i++) if (town.buildings[i].type === 'hall') return town.buildings[i];
    return null;
  }
  function getGuildDef(townId) {
    var town = TOWNS[townId]; if (!town) return null;
    for (var i = 0; i < town.buildings.length; i++) if (town.buildings[i].type === 'guild') return town.buildings[i];
    return null;
  }
  function getTavernDef(townId) {
    var town = TOWNS[townId]; if (!town) return null;
    for (var i = 0; i < town.buildings.length; i++) if (town.buildings[i].type === 'tavern') return town.buildings[i];
    return null;
  }

  function weekInfo(gameDay) {
    var raw = Number(gameDay);
    if (!isFinite(raw) || raw < 1) raw = 1;
    var day = Math.floor(raw);
    var week = Math.floor((day - 1) / 7) + 1;
    var dayOfWeek = ((day - 1) % 7) + 1;
    return {
      day: day, week: week, dayOfWeek: dayOfWeek, weekday: dayOfWeek,
      weekStartDay: (week - 1) * 7 + 1, weekEndDay: week * 7,
      nextWeekDay: week * 7 + 1, daysLeft: Math.max(0, week * 7 - day)
    };
  }
  function normalizeDay(gameDay) { return weekInfo(gameDay).day; }

  function ensureResources(project) {
    if (!isObj(project.resources)) project.resources = {};
    RESOURCE_KEYS.forEach(function (k) { project.resources[k] = toNonNegInt(project.resources[k], 0); });
  }
  function ensureCounts(project) {
    if (!Array.isArray(project.counts)) project.counts = [];
    for (var i = 0; i < 7; i++) project.counts[i] = toNonNegInt(project.counts[i], 0);
    if (project.counts.length > 7) project.counts.length = 7;
  }
  function sortedBuiltIds(town, levels) {
    var out = [];
    town.buildings.forEach(function (b) { if (toNonNegInt(levels[b.id], 0) > 0) out.push(b.id); });
    return out;
  }
  function sortedLevels(town, levels) {
    var out = {};
    town.buildings.forEach(function (b) {
      var lv = toNonNegInt(levels[b.id], 0);
      if (lv > 0) out[b.id] = Math.min(lv, b.maxLevel);
    });
    return out;
  }

  function ensureState(project) {
    if (!isObj(project)) throw new TypeError('TideCourtsCore.ensureState 需要传入 project 对象');
    ensureResources(project);
    ensureCounts(project);
    if (!isObj(project.courts)) project.courts = {};
    var defaultWeek = weekInfo(project.day == null ? 1 : project.day).week;
    TOWN_IDS.forEach(function (id) {
      var town = TOWNS[id];
      var st = isObj(project.courts[id]) ? project.courts[id] : (project.courts[id] = {});
      st.name = town.name;

      var srcLevels = isObj(st.levels) ? st.levels : {};
      var levels = {};
      town.buildings.forEach(function (b) {
        var lv = toNonNegInt(srcLevels[b.id], 0);
        if (lv > b.maxLevel) lv = b.maxLevel;
        if (lv > 0) levels[b.id] = lv;
      });
      st.levels = levels;

      var built = sortedBuiltIds(town, levels);
      st.built = built;

      if (!isObj(st.builtWeek)) st.builtWeek = {};
      built.forEach(function (bid) {
        if (st.builtWeek[bid] == null) st.builtWeek[bid] = 1;
      });

      var lw = toNonNegInt(st.lastWeek, 0);
      st.lastWeek = lw > 0 ? lw : defaultWeek;
      st.lastBuildDay = toNonNegInt(st.lastBuildDay, 0);

      var stock = Array.isArray(st.stock) ? st.stock : [];
      var garrison = Array.isArray(st.garrison) ? st.garrison : [];
      st.stock = [0, 0, 0, 0, 0, 0, 0].map(function (_, i) { return toNonNegInt(stock[i], 0); });
      st.garrison = [0, 0, 0, 0, 0, 0, 0].map(function (_, i) { return toNonNegInt(garrison[i], 0); });

      if (!Array.isArray(st.recruited)) st.recruited = [];
      st.totalRecruited = toNonNegInt(st.totalRecruited, 0);
      if (!Array.isArray(st.heroes)) st.heroes = [];
      if (project.heroId && st.heroes.indexOf(project.heroId) < 0) {
        for (var hi = 0; hi < town.heroes.length; hi++) {
          if (town.heroes[hi].id === project.heroId) { st.heroes.push(project.heroId); break; }
        }
      }
      if (!Array.isArray(st.spells)) st.spells = [];
      if (st.construction != null && !isObj(st.construction)) st.construction = {};
    });
    return project.courts;
  }

  function costValue(cost, key) { return cost && cost[key] != null ? cost[key] : 0; }
  function missingResources(project, cost) {
    var out = [];
    if (!cost) return out;
    RESOURCE_KEYS.forEach(function (k) {
      var need = toNonNegInt(cost[k], 0);
      var have = toNonNegInt(project.resources[k], 0);
      if (have < need) out.push({ key: k, need: need, have: have, missing: need - have });
    });
    return out;
  }
  function missingResourcesText(project, cost) {
    var miss = missingResources(project, cost);
    if (!miss.length) return '';
    return '资源不足：' + miss.map(function (m) {
      var def = RESOURCE_DEFS.filter(function (r) { return r.key === m.key; })[0];
      return (def ? def.name : m.key) + '还差 ' + m.missing;
    }).join('、');
  }
  function canAfford(project, cost) { return missingResources(project, cost).length === 0; }
  function payCost(project, cost) {
    if (!canAfford(project, cost)) return false;
    RESOURCE_KEYS.forEach(function (k) { project.resources[k] = toNonNegInt(project.resources[k], 0) - toNonNegInt(cost[k], 0); });
    return true;
  }
  function multiplyCost(cost, count) {
    var out = {};
    RESOURCE_KEYS.forEach(function (k) { out[k] = toNonNegInt(cost[k], 0) * toNonNegInt(count, 0); });
    return out;
  }
  function addCosts(a, b) {
    var out = {};
    RESOURCE_KEYS.forEach(function (k) { out[k] = toNonNegInt(a && a[k], 0) + toNonNegInt(b && b[k], 0); });
    return out;
  }
  function costText(cost) {
    if (!cost) return '';
    return RESOURCE_KEYS.filter(function (k) { return toNonNegInt(cost[k], 0) > 0; }).map(function (k) {
      var def = RESOURCE_DEFS.filter(function (r) { return r.key === k; })[0];
      return (def ? def.short : k) + ' ' + toNonNegInt(cost[k], 0);
    }).join(' · ');
  }

  function yieldForLevel(b, level) {
    if (!b || b.type !== 'recruit' || level <= 0) return 0;
    var idx = Math.min(level, b.maxLevel) - 1;
    return toNonNegInt(b.yieldLevels[idx], 0);
  }
  function weeklyFor(townId, buildingId, level) {
    var b = getBuildingDef(townId, buildingId);
    return b ? yieldForLevel(b, toNonNegInt(level, 0)) : 0;
  }
  function buildingLevel(st, buildingId) { return toNonNegInt(st && st.levels ? st.levels[buildingId] : 0, 0); }

  function unlockReasonFor(st, town, def, day) {
    var u = def.unlock || {};
    if (toNonNegInt(u.day, 1) > day) return '第 ' + toNonNegInt(u.day, 1) + ' 日开放';
    if (toNonNegInt(u.hall, 0) > 0) {
      var hall = null;
      for (var i = 0; i < town.buildings.length; i++) if (town.buildings[i].type === 'hall') { hall = town.buildings[i]; break; }
      var hallLv = hall ? buildingLevel(st, hall.id) : 0;
      if (hallLv < u.hall) {
        return '需先建造「' + (hall ? hall.name : '主殿') + '」并达到 ' + u.hall + ' 级（现 ' + hallLv + ' 级）';
      }
    }
    if (isObj(u.requires)) {
      for (var bid in u.requires) {
        if (!Object.prototype.hasOwnProperty.call(u.requires, bid)) continue;
        var needLv = toNonNegInt(u.requires[bid], 0);
        if (buildingLevel(st, bid) < needLv) {
          var rd = getBuildingDef(town.id, bid);
          return '需「' + (rd ? rd.name : bid) + '」达到 ' + needLv + ' 级';
        }
      }
    }
    return null;
  }
  function getUnlockReason(project, townId, buildingId, gameDay) {
    ensureState(project);
    var town = TOWNS[townId], def = getBuildingDef(townId, buildingId);
    if (!town || !def) return '未知建筑';
    return unlockReasonFor(project.courts[townId], town, def, normalizeDay(gameDay == null ? project.day : gameDay));
  }
  function unlockRequirementText(townId, buildingId) {
    var town = TOWNS[townId], def = getBuildingDef(townId, buildingId);
    if (!def) return '';
    var parts = [];
    if (def.unlock.hall > 0) {
      var hall = getHallDef(townId);
      parts.push('「' + (hall ? hall.name : '主殿') + '」' + def.unlock.hall + ' 级');
    }
    if (def.unlock.day > 1) parts.push('第 ' + def.unlock.day + ' 日');
    return parts.length ? parts.join(' · ') : '无前置条件';
  }

  function buildingStatus(st, def) {
    var level = buildingLevel(st, def.id);
    if (st.construction && st.construction[def.id]) return 'building';
    if (level <= 0) return 'unbuilt';
    if (level >= def.maxLevel) return 'built';
    return 'upgradable';
  }

  function buildFailureReason(st, town, def, project, day) {
    var level = buildingLevel(st, def.id);
    if (level > 0) return { code: 'already-built', reason: '「' + def.name + '」已经建造。' };
    var ur = unlockReasonFor(st, town, def, day);
    if (ur) return { code: 'locked', reason: ur };
    if (toNonNegInt(st.lastBuildDay, 0) === day) return { code: 'daily-build-used', reason: '今日已经建造或升级过一座建筑，请等到下一天。' };
    var mr = missingResourcesText(project, def.cost);
    if (mr) return { code: 'insufficient-resources', reason: mr };
    return null;
  }
  function upgradeFailureReason(st, def, project, day) {
    var level = buildingLevel(st, def.id);
    if (level <= 0) return { code: 'not-built', reason: '尚未建造「' + def.name + '」，请先建造。' };
    if (level >= def.maxLevel) return { code: 'max-level', reason: '「' + def.name + '」已达最高等级。' };
    if (toNonNegInt(st.lastBuildDay, 0) === day) return { code: 'daily-build-used', reason: '今日已经建造或升级过一座建筑，请等到下一天。' };
    var cost = def.upgradeCosts[level - 1];
    var mr = missingResourcesText(project, cost);
    if (mr) return { code: 'insufficient-resources', reason: mr };
    return null;
  }

  function getBuildingState(project, townId, buildingId, gameDay) {
    ensureState(project);
    var town = TOWNS[townId], def = getBuildingDef(townId, buildingId);
    if (!town || !def) return null;
    var st = project.courts[townId];
    var day = normalizeDay(gameDay == null ? project.day : gameDay);
    var level = buildingLevel(st, def.id);
    var status = buildingStatus(st, def);
    var unlockReason = unlockReasonFor(st, town, def, day);
    var dailyUsed = toNonNegInt(st.lastBuildDay, 0) === day;
    var dailyReason = dailyUsed ? '今日已经建造或升级过一座建筑，请等到下一天。' : null;
    var buildReason = level > 0 ? null : (unlockReason || missingResourcesText(project, def.cost) || dailyReason || null);
    var nextCost = level > 0 && level < def.maxLevel ? def.upgradeCosts[level - 1] : null;
    var upgradeReason;
    if (level <= 0) upgradeReason = '尚未建造';
    else if (level >= def.maxLevel) upgradeReason = '已达最高等级';
    else upgradeReason = missingResourcesText(project, nextCost) || dailyReason || null;
    var unit = def.type === 'recruit' && def.unitIndex != null ? town.units[def.unitIndex] : null;
    return Object.assign({}, def, {
      level: level, status: status, unit: unit,
      unlockReason: unlockReason,
      buildReason: buildReason, canBuild: level <= 0 && !buildReason,
      buildCost: def.cost,
      upgradeCost: nextCost, upgradeReason: upgradeReason, canUpgrade: !!nextCost && !upgradeReason,
      weeklyProduction: yieldForLevel(def, level),
      stock: def.type === 'recruit' && def.unitIndex != null ? st.stock[def.unitIndex] : null,
      stockCap: def.stockCap || 0,
      builtWeek: st.builtWeek ? st.builtWeek[def.id] : undefined
    });
  }

  function getTownState(project, townId) {
    ensureState(project);
    var town = TOWNS[townId]; if (!town) return null;
    var st = project.courts[townId];
    return {
      id: town.id, name: town.name, faction: town.faction, factionName: town.factionName,
      theme: town.theme, state: st, buildings: town.buildings.map(function (b) { return getBuildingState(project, townId, b.id); }),
      stock: st.stock.slice(), garrison: st.garrison.slice(), totalRecruited: st.totalRecruited
    };
  }

  function rollover(project, gameDay) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var wi = weekInfo(gameDay == null ? project.day : gameDay);
    var changedTowns = [], gains = {}, total = 0;
    TOWN_IDS.forEach(function (townId) {
      var town = TOWNS[townId], st = project.courts[townId];
      if (wi.week <= st.lastWeek) return;
      var g = [0, 0, 0, 0, 0, 0, 0];
      town.buildings.forEach(function (b) {
        if (b.type !== 'recruit' || b.unitIndex == null) return;
        var lv = buildingLevel(st, b.id); if (lv <= 0) return;
        var amount = yieldForLevel(b, lv);
        if (amount <= 0) return;
        var before = toNonNegInt(st.stock[b.unitIndex], 0);
        var after = Math.min(toNonNegInt(b.stockCap, 0), before + amount);
        var added = Math.max(0, after - before);
        st.stock[b.unitIndex] = after;
        g[b.unitIndex] += added; total += added;
      });
      st.lastWeek = wi.week;
      changedTowns.push(townId); gains[townId] = g;
    });
    return { ok: true, code: 'rollover', week: wi.week, changed: changedTowns.length > 0, towns: changedTowns, gains: gains, produced: total };
  }

  function build(project, townId, buildingId, gameDay) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var town = TOWNS[townId], def = getBuildingDef(townId, buildingId);
    if (!town || !def) return { ok: false, code: 'not-found', reason: '未找到该城镇建筑。' };
    var st = project.courts[townId], day = normalizeDay(gameDay == null ? project.day : gameDay);
    var fail = buildFailureReason(st, town, def, project, day);
    if (fail) return { ok: false, code: fail.code, reason: fail.reason };
    rollover(project, day);
    if (!payCost(project, def.cost)) return { ok: false, code: 'insufficient-resources', reason: missingResourcesText(project, def.cost) };
    st.levels[def.id] = 1;
    st.levels = sortedLevels(town, st.levels);
    st.built = sortedBuiltIds(town, st.levels);
    st.lastBuildDay = day;
    st.builtWeek[def.id] = weekInfo(day).week;
    if (st.construction) delete st.construction[def.id];
    return {
      ok: true, code: 'built', townId: townId, buildingId: def.id, level: 1,
      weeklyProduction: yieldForLevel(def, 1), message: '「' + def.name + '」落成。'
    };
  }

  function upgrade(project, townId, buildingId, gameDay) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var town = TOWNS[townId], def = getBuildingDef(townId, buildingId);
    if (!town || !def) return { ok: false, code: 'not-found', reason: '未找到该城镇建筑。' };
    var st = project.courts[townId], day = normalizeDay(gameDay == null ? project.day : gameDay);
    var fail = upgradeFailureReason(st, def, project, day);
    if (fail) return { ok: false, code: fail.code, reason: fail.reason };
    var before = buildingLevel(st, def.id);
    var cost = def.upgradeCosts[before - 1];
    rollover(project, day);
    if (!payCost(project, cost)) return { ok: false, code: 'insufficient-resources', reason: missingResourcesText(project, cost) };
    st.levels[def.id] = before + 1;
    st.levels = sortedLevels(town, st.levels);
    st.built = sortedBuiltIds(town, st.levels);
    st.lastBuildDay = day;
    return {
      ok: true, code: 'upgraded', townId: townId, buildingId: def.id, from: before, level: before + 1,
      weeklyProduction: yieldForLevel(def, before + 1), message: '「' + def.name + '」升至 ' + (before + 1) + ' 级。'
    };
  }

  function getRecruitBuildingLevel(project, townId, unitIndex) {
    var def = getRecruitBuildingDef(townId, unitIndex);
    if (!def) return 0;
    ensureState(project);
    return buildingLevel(project.courts[townId], def.id);
  }
  function recruitCostFor(townId, unitIndex, count) {
    var town = TOWNS[townId];
    if (!town || !town.units[unitIndex]) return null;
    return multiplyCost(town.units[unitIndex].levels[0].cost, count == null ? 1 : count);
  }
  function projectedStock(project, townId, unitIndex, gameDay) {
    var town = TOWNS[townId], st = project.courts[townId];
    var b = getRecruitBuildingDef(townId, unitIndex); if (!b) return 0;
    var lv = buildingLevel(st, b.id);
    var stock = toNonNegInt(st.stock[unitIndex], 0);
    var wi = weekInfo(gameDay == null ? project.day : gameDay);
    if (wi.week > st.lastWeek && lv > 0) stock = Math.min(b.stockCap, stock + yieldForLevel(b, lv));
    return stock;
  }

  function recruitFailureReason(project, townId, unitIndex, count, gameDay) {
    var town = TOWNS[townId];
    if (!town) return { code: 'invalid-town', reason: '未知城镇。' };
    if (!Number.isInteger(unitIndex) || unitIndex < 0 || unitIndex > 6 || !town.units[unitIndex]) {
      return { code: 'invalid-unit', reason: '无效的兵种编号。' };
    }
    var b = getRecruitBuildingDef(townId, unitIndex), st = project.courts[townId];
    var lv = buildingLevel(st, b.id);
    if (lv <= 0) {
      var uReason = unlockReasonFor(st, town, b, normalizeDay(gameDay == null ? project.day : gameDay));
      return { code: 'locked', reason: uReason ? uReason : '需先建造「' + b.name + '」后才可征募「' + town.units[unitIndex].name + '」。' };
    }
    if (!Number.isInteger(count) || count <= 0) return { code: 'invalid-amount', reason: '征募数量必须为正整数。' };
    var stock = projectedStock(project, townId, unitIndex, gameDay);
    if (stock < count) return { code: 'insufficient-stock', reason: '兵源不足：需要 ' + count + '，可用 ' + stock + '。' };
    var cost = multiplyCost(town.units[unitIndex].levels[0].cost, count);
    var mr = missingResourcesText(project, cost);
    if (mr) return { code: 'insufficient-resources', reason: mr };
    return null;
  }

  function getMaxRecruitable(project, townId, unitIndex, gameDay) {
    ensureState(project);
    var town = TOWNS[townId]; if (!town || !town.units[unitIndex]) return 0;
    var b = getRecruitBuildingDef(townId, unitIndex);
    if (buildingLevel(project.courts[townId], b.id) <= 0) return 0;
    var stock = projectedStock(project, townId, unitIndex, gameDay);
    var cost = town.units[unitIndex].levels[0].cost;
    var affordable = stock;
    RESOURCE_KEYS.forEach(function (k) {
      var need = toNonNegInt(cost[k], 0);
      if (need > 0) affordable = Math.min(affordable, Math.floor(toNonNegInt(project.resources[k], 0) / need));
    });
    return Math.max(0, affordable);
  }
  function getRecruitReason(project, townId, unitIndex, count, gameDay) {
    ensureState(project);
    var fail = recruitFailureReason(project, townId, unitIndex, count == null ? 1 : count, gameDay);
    return fail ? fail.reason : '';
  }

  function recruit(project, townId, unitIndex, count, gameDay) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var amount = Number(count);
    var fail = recruitFailureReason(project, townId, unitIndex, amount, gameDay);
    if (fail) return { ok: false, code: fail.code, reason: fail.reason };
    var town = TOWNS[townId], st = project.courts[townId];
    var day = normalizeDay(gameDay == null ? project.day : gameDay);
    var cost = multiplyCost(town.units[unitIndex].levels[0].cost, amount);
    rollover(project, day);
    // rollover 的周产可能把库存补到足够；扣款前以实际库存再校验一次。
    if (toNonNegInt(st.stock[unitIndex], 0) < amount) {
      return { ok: false, code: 'insufficient-stock', reason: '兵源不足：需要 ' + amount + '，可用 ' + st.stock[unitIndex] + '。' };
    }
    if (!payCost(project, cost)) return { ok: false, code: 'insufficient-resources', reason: missingResourcesText(project, cost) };
    st.stock[unitIndex] = toNonNegInt(st.stock[unitIndex], 0) - amount;
    st.garrison[unitIndex] = toNonNegInt(st.garrison[unitIndex], 0) + amount;
    st.totalRecruited = toNonNegInt(st.totalRecruited, 0) + amount;
    st.recruited.push({ day: day, week: weekInfo(day).week, unitIndex: unitIndex, count: amount });
    if (st.recruited.length > 240) st.recruited.splice(0, st.recruited.length - 240);
    return {
      ok: true, code: 'recruited', townId: townId, unitIndex: unitIndex, count: amount,
      stock: st.stock[unitIndex], garrison: st.garrison[unitIndex], totalRecruited: st.totalRecruited,
      cost: cost, message: '征募 ' + town.units[unitIndex].name + ' ×' + amount + '，已编入本城驻军。'
    };
  }

  function isHeroAtTown(project, townId) {
    if (!isObj(project) || !TOWNS[townId]) return false;
    if (project.player && project.player.townId == townId) return true;
    return project.inTownId == townId;
  }

  function heroTransfer(project, townId, direction, unitIndex, count) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var town = TOWNS[townId];
    if (!town) return { ok: false, code: 'invalid-town', reason: '未知城镇。' };
    var index = Number(unitIndex), amount = Number(count);
    if (!Number.isInteger(index) || index < 0 || index > 6 || !town.units[index]) return { ok: false, code: 'invalid-unit', reason: '无效的兵种编号。' };
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, code: 'invalid-amount', reason: '调拨数量必须为正整数。' };
    if (direction !== 'toHero' && direction !== 'toTown') return { ok: false, code: 'invalid-direction', reason: '调拨方向只能是 toHero 或 toTown。' };
    if (!isHeroAtTown(project, townId)) {
      return { ok: false, code: 'not-at-town', reason: '英雄不在本城。必须返回王城驻军后，才能调拨兵力。' };
    }
    var st = project.courts[townId];
    if (direction === 'toHero') {
      var haveG = toNonNegInt(st.garrison[index], 0);
      if (haveG < amount) return { ok: false, code: 'insufficient-garrison', reason: '本城驻军不足：需要 ' + amount + '，可用 ' + haveG + '。' };
      st.garrison[index] = haveG - amount;
      project.counts[index] = toNonNegInt(project.counts[index], 0) + amount;
      return { ok: true, code: 'toHero', townId: townId, unitIndex: index, count: amount, garrison: st.garrison[index], heroCount: project.counts[index], message: '从本城驻军调出 ' + town.units[index].name + ' ×' + amount + '。' };
    }
    var haveH = toNonNegInt(project.counts[index], 0);
    if (haveH < amount) return { ok: false, code: 'insufficient-army', reason: '英雄军团不足：需要 ' + amount + '，可用 ' + haveH + '。' };
    project.counts[index] = haveH - amount;
    st.garrison[index] = toNonNegInt(st.garrison[index], 0) + amount;
    return { ok: true, code: 'toTown', townId: townId, unitIndex: index, count: amount, garrison: st.garrison[index], heroCount: project.counts[index], message: '将 ' + town.units[index].name + ' ×' + amount + ' 存回本城驻军。' };
  }

  function getSpellInfo(project, townId, spellId, gameDay) {
    var town = TOWNS[townId]; if (!town) return null;
    var list = SPELLS[townId] || [];
    var spell = list.filter(function (s) { return s.id === spellId; })[0]; if (!spell) return null;
    ensureState(project);
    var st = project.courts[townId], guild = getGuildDef(townId);
    var guildLevel = guild ? buildingLevel(st, guild.id) : 0;
    var learned = st.spells.indexOf(spellId) >= 0;
    var reason = learned ? '已研习' : (!guildLevel ? '需先建造「' + (guild ? guild.name : '魔法行会') + '」' : (missingResourcesText(project, spell.cost) || ''));
    return Object.assign({}, spell, { learned: learned, guildLevel: guildLevel, guild: guild ? getBuildingState(project, townId, guild.id, gameDay) : null, reason: reason });
  }

  function learnSpell(project, townId, spellId) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var town = TOWNS[townId]; if (!town) return { ok: false, code: 'invalid-town', reason: '未知城镇。' };
    var spell = (SPELLS[townId] || []).filter(function (s) { return s.id === spellId; })[0];
    if (!spell) return { ok: false, code: 'not-found', reason: '未找到该秘术。' };
    var st = project.courts[townId], guild = getGuildDef(townId);
    if (buildingLevel(st, guild.id) <= 0) return { ok: false, code: 'locked', reason: '需先建造「' + guild.name + '」后才可研习秘术。' };
    if (st.spells.indexOf(spellId) >= 0) return { ok: false, code: 'already-learned', reason: '「' + spell.name + '」已经研习过了。' };
    var mr = missingResourcesText(project, spell.cost);
    if (mr) return { ok: false, code: 'insufficient-resources', reason: mr };
    payCost(project, spell.cost);
    st.spells.push(spellId);
    return { ok: true, code: 'spell-learned', spellId: spellId, message: '已研习「' + spell.name + '」。' };
  }

  function hireHero(project, townId, heroId) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var town = TOWNS[townId]; if (!town) return { ok: false, code: 'invalid-town', reason: '未知城镇。' };
    var hero = town.heroes.filter(function (h) { return h.id === heroId; })[0];
    if (!hero) return { ok: false, code: 'not-found', reason: '此城没有这位英杰。' };
    var st = project.courts[townId], tavern = getTavernDef(townId);
    if (buildingLevel(st, tavern.id) <= 0) return { ok: false, code: 'locked', reason: '需先建造「' + tavern.name + '」后才可招募英杰。' };
    if (project.heroId === heroId) return { ok: false, code: 'already-current', reason: '「' + hero.name + '」已是当前主将。' };
    if (st.heroes.indexOf(heroId) >= 0) return { ok: false, code: 'already-hired', reason: '「' + hero.name + '」已在本城英杰录中。' };
    var mr = missingResourcesText(project, HERO_COST);
    if (mr) return { ok: false, code: 'insufficient-resources', reason: mr };
    payCost(project, HERO_COST);
    st.heroes.push(heroId);
    return { ok: true, code: 'hero-hired', heroId: heroId, message: '「' + hero.name + '」加入本城英杰录；可设为当前主将。' };
  }

  function activateHero(project, townId, heroId) {
    if (!isObj(project)) return { ok: false, code: 'invalid-project', reason: '缺少 project。' };
    ensureState(project);
    var town = TOWNS[townId]; if (!town) return { ok: false, code: 'invalid-town', reason: '未知城镇。' };
    var hero = town.heroes.filter(function (h) { return h.id === heroId; })[0];
    if (!hero) return { ok: false, code: 'not-found', reason: '此城没有这位英杰。' };
    if (project.heroId === heroId) return { ok: true, code: 'already-current', message: '「' + hero.name + '」已是当前主将。' };
    if (project.courts[townId].heroes.indexOf(heroId) < 0) return { ok: false, code: 'not-hired', reason: '需先在酒馆招募「' + hero.name + '」。' };
    project.heroId = heroId;
    return { ok: true, code: 'hero-activated', heroId: heroId, message: '「' + hero.name + '」已设为当前主将。' };
  }

  return {
    VERSION: VERSION,
    TOWN_IDS: TOWN_IDS,
    RESOURCE_DEFS: RESOURCE_DEFS,
    RESOURCE_KEYS: RESOURCE_KEYS,
    HERO_COST: HERO_COST,
    TOWNS: TOWNS,
    FACTION_INFO: FACTION_INFO,
    SPELLS: SPELLS,
    weekInfo: weekInfo,
    getTownDef: getTownDef,
    getTownDefs: getTownDefs,
    getFactionInfo: getFactionInfo,
    getBuildingDef: getBuildingDef,
    getBuildingState: getBuildingState,
    getTownState: getTownState,
    getUnlockReason: getUnlockReason,
    unlockRequirementText: unlockRequirementText,
    getRecruitBuildingDef: getRecruitBuildingDef,
    getRecruitBuildingLevel: getRecruitBuildingLevel,
    getRecruitInfo: function (project, townId, unitIndex, gameDay) {
      ensureState(project);
      var town = TOWNS[townId]; if (!town || !town.units[unitIndex]) return null;
      var b = getRecruitBuildingDef(townId, unitIndex);
      var bs = getBuildingState(project, townId, b.id, gameDay);
      var st = project.courts[townId];
      var cost = town.units[unitIndex].levels[0].cost;
      var max = getMaxRecruitable(project, townId, unitIndex, gameDay);
      var reason = max <= 0 ? getRecruitReason(project, townId, unitIndex, 1, gameDay) : '';
      return {
        townId: townId, unitIndex: unitIndex, unit: town.units[unitIndex], building: bs,
        buildingId: b.id, buildingName: b.name, level: bs.level, unlocked: bs.level > 0,
        stock: st.stock[unitIndex], stockCap: b.stockCap, weekly: bs.weeklyProduction,
        cost: cost, maxRecruitable: max, reason: reason
      };
    },
    getMaxRecruitable: getMaxRecruitable,
    getRecruitReason: getRecruitReason,
    recruitCostFor: recruitCostFor,
    getSpells: getSpells,
    getHeroes: getHeroes,
    getSpellInfo: getSpellInfo,
    getHallDef: getHallDef,
    getGuildDef: getGuildDef,
    getTavernDef: getTavernDef,
    weeklyFor: weeklyFor,
    yieldForLevel: yieldForLevel,
    ensureState: ensureState,
    rollover: rollover,
    build: build,
    upgrade: upgrade,
    recruit: recruit,
    heroTransfer: heroTransfer,
    isHeroAtTown: isHeroAtTown,
    learnSpell: learnSpell,
    hireHero: hireHero,
    activateHero: activateHero,
    canAfford: canAfford,
    missingResources: missingResources,
    missingResourcesText: missingResourcesText,
    costText: costText,
    multiplyCost: multiplyCost,
    addCosts: addCosts
  };
});
