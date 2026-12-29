/* Sanguoverse roguelike prototype data. Loaded before roguelike.js. */
const RL_HEROES = [
  { id:'zhudi', name:'朱棣', title:'永乐大帝', civ:'cn', hp:80, skill:{name:'调兵',type:'主动',cost:0,limit:'每攻击敌人5次解锁1次',desc:'每攻击敌人5次，解锁1次无需能量的【调兵】：弃置1张手牌，然后抽2张牌。'}, caveat:'', deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_jn','rl_jn','rl_cm'], relic:'rl_r_jingnan' },
  { id:'machao', name:'马超', title:'锦衣马超', civ:'cn', hp:64, skill:{name:'铁骑',type:'被动',desc:'每回合打出的第一张攻击牌伤害 +4。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_ct','rl_ct','rl_cz'], relic:'rl_r_zhuifeng' },
  { id:'wolong', name:'卧龙', title:'卧龙先生', civ:'cn', hp:64, skill:{name:'观星',type:'被动',desc:'回合开始时观看牌库顶 2 张，选 1 张拿上手，其余放回牌库底。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_bg','rl_bg','rl_js'], relic:'rl_r_xingtu' },
  { id:'anubis', name:'阿努比斯', title:'冥界引路人', civ:'eg', hp:64, skill:{name:'秤衡',type:'主动',cost:1,limit:'每回合限一次',desc:'选择敌人，使其下一次受到伤害 +4 或 -4。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_mf','rl_mf','rl_yh'], relic:'rl_r_yushi' },
  { id:'ramesses', name:'法老拉美西斯', title:'尼罗河的法老', civ:'eg', hp:80, skill:{name:'圣仪',type:'被动',desc:'每回合第一次打出资源 / 恢复牌时，额外获得 2 点护盾并抽 1 张牌。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_wq','rl_wq','rl_js2'], relic:'rl_r_shengyin' },
  { id:'thoth', name:'托特', title:'月与智慧之神', civ:'eg', hp:64, skill:{name:'录灵',type:'被动',desc:'每回合第一次获得护盾时，额外抽 1 张牌。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_zs','rl_zs','rl_js3'], relic:'rl_r_yuelun' },
  { id:'lanxi', name:'澜汐', title:'浪汐行者', civ:'tide', hp:78, skill:{name:'潮涌',type:'被动',desc:'每回合第一次获得护盾时额外获得 3 点护盾；回合结束时护盾保留一半（向下取整）。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_ly','rl_ly','rl_hl'], relic:'rl_r_chaoxin' },
  { id:'cangyan', name:'沧岩', title:'礁守卫', civ:'tide', hp:86, skill:{name:'固礁',type:'被动',desc:'每次受到攻击后获得 2 点护盾；若已有护盾，额外获得 1 层岩壳（受伤时反伤 3）。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend_6','rl_defend_6','rl_defend_6','rl_yk','rl_yk','rl_nt'], relic:'rl_r_jiaoyan' },
  { id:'jiaoge', name:'鲛歌', title:'汐谣祭司', civ:'tide', hp:70, skill:{name:'回响',type:'被动',desc:'每当你弃掉一张牌，抽 1 张牌。每回合最多触发 3 次。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_hy','rl_hy','rl_al'], relic:'rl_r_haiyin' },
  { id:'stephenson', name:'斯蒂芬森', title:'铸械技师', civ:'ind', hp:72, skill:{name:'熔锻',type:'主动',cost:1,limit:'每回合限一次',desc:'选择一张手牌中的攻击牌，本场战斗永久 +2 伤害；单张攻击牌最多 +8。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_md','rl_md','rl_gn'], relic:'rl_r_duangang' },
  { id:'watt', name:'瓦特', title:'蒸汽将军', civ:'ind', hp:74, skill:{name:'调速',type:'被动',desc:'每回合首次获得蒸汽时，额外获得 1 蒸汽。回合结束时蒸汽可转为下回合临时能量。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_dc','rl_dc','rl_yr'], relic:'rl_r_wenya' },
  { id:'akmonte', name:'阿克蒙德', title:'铁甲舰长', civ:'ind', hp:76, skill:{name:'流水线',type:'被动',desc:'每打出一张基础攻击牌，立即抽 1 张牌。每回合最多触发 3 次。'}, deck:['rl_strike_7','rl_strike_7','rl_strike_7','rl_strike_7','rl_defend','rl_defend','rl_defend','rl_tj','rl_tj','rl_zsb'], relic:'rl_r_flies' },
  { id:'kelvren', name:'刻旅人', title:'时序行者', civ:'chrono', hp:64, skill:{name:'回溯一瞥',type:'被动',desc:'每回合一次：可将一张手牌洗回牌库底，然后抽 1 张牌。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend','rl_defend','rl_defend','rl_sxz','rl_sxz','rl_kz'], relic:'rl_r_shike' },
  { id:'ainuoer', name:'艾诺尔', title:'静墟守卫', civ:'chrono', hp:60, skill:{name:'静墟',type:'被动',desc:'每回合首次受到的攻击伤害 -3；若本回合未受到攻击，回合结束时获得 3 点护盾。'}, deck:['rl_strike','rl_strike','rl_strike','rl_strike','rl_defend_6','rl_defend_6','rl_defend_6','rl_szl','rl_szl','rl_jxyj'], relic:'rl_r_xujing' },
  { id:'linuo', name:'莉诺', title:'刻纹术士', civ:'chrono', hp:62, skill:{name:'归润',type:'主动',cost:1,limit:'每回合限一次',desc:'选择一张带刻痕的手牌，将其全部刻痕转为等量护盾，再清除这些刻痕（护盾上限 12）。'}, deck:['rl_strike_mark','rl_strike_mark','rl_strike_mark','rl_strike_mark','rl_defend','rl_defend','rl_defend','rl_rktj','rl_rktj','rl_ckjx'], relic:'rl_r_zhehen' }
];
const RL_CARDS = {
  rl_strike:{name:'打击',cost:1,kind:'attack',typeLabel:'基础·攻击',desc:'造成 6 点伤害。',faceId:'pozhensuo'},
  rl_strike_7:{name:'打击',cost:1,kind:'attack',typeLabel:'基础·攻击',desc:'造成 7 点伤害。',faceId:'pozhensuo'},
  rl_strike_mark:{name:'打击',cost:1,kind:'attack',typeLabel:'基础·攻击',desc:'造成 6 点伤害，获得 1 层刻痕。',faceId:'pozhensuo'},
  rl_defend:{name:'防御',cost:1,kind:'defend',typeLabel:'基础·防御',desc:'获得 5 点护盾。',faceId:'beilinkai'},
  rl_defend_6:{name:'防御',cost:1,kind:'defend',typeLabel:'基础·防御',desc:'获得 6 点护盾。',faceId:'beilinkai'},
  rl_jn:{name:'靖难突袭',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害。',faceId:'tieqichongzhen'},
  rl_cm:{name:'筹谋',cost:1,kind:'skill',typeLabel:'计谋',desc:'本回合你的攻击牌伤害 +3。',faceId:'fanjianji'},
  rl_ct:{name:'驰突',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害。',faceId:'tieqichongzhen'},
  rl_cz:{name:'冲阵预备',cost:1,kind:'skill',typeLabel:'计谋',desc:'下一张攻击牌无需消耗能量。',faceId:'jiguangliannu'},
  rl_bg:{name:'八卦术',cost:1,kind:'attack',typeLabel:'攻击',desc:'造成 4 点伤害，抽 1 张牌。',faceId:'bazhentu'},
  rl_js:{name:'借势',cost:2,kind:'skill',typeLabel:'计谋',desc:'下一张计谋牌结算两次。',faceId:'jiedongfeng'},
  rl_mf:{name:'冥风',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害。',faceId:'mingji'},
  rl_yh:{name:'引魂',cost:1,kind:'skill',typeLabel:'固有·计谋',desc:'固有：第一回合必定在手。本关卡内，每击败一名敌人获得 5 点护盾；打出后本关卡不再出现。',faceId:'mingjiekaimen',innate:true,oncePerBattle:true},
  rl_wq:{name:'王权打击',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害，有 50% 的概率回复 1 点能量。',faceId:'falaozhaoling'},
  rl_js2:{name:'祭祀',cost:1,kind:'resource',typeLabel:'资源',desc:'回复 8 点生命。',faceId:'jingsixianghuo'},
  rl_zs:{name:'智识弹',cost:1,kind:'attack',typeLabel:'攻击',desc:'造成 5 点伤害，弃置敌人一张随机牌。',faceId:'yueshenyushi'},
  rl_js3:{name:'净祀',cost:2,kind:'skill',typeLabel:'计谋',desc:'清除自身所有负面效果。',faceId:'xunzangyongzhao'},
  rl_ly:{name:'浪涌冲击',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 8 点伤害，获得 3 点护盾。',faceId:'langji'},
  rl_hl:{name:'回流',cost:1,kind:'skill',typeLabel:'计谋',desc:'抽 1 张牌，失去 2 点护盾。',faceId:'yuexiluo'},
  rl_yk:{name:'岩铠固守',cost:1,kind:'defend',typeLabel:'防御',desc:'获得 4 点护盾，敌人下一张攻击伤害 -2。',faceId:'jiaoshibaolei'},
  rl_nt:{name:'怒涛反震',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害，每层岩壳额外 +2 伤害。',faceId:'dachaohangjiang'},
  rl_hy:{name:'海谣',cost:1,kind:'skill',typeLabel:'计谋',desc:'弃 1 张牌，抽 2 张牌。',faceId:'yuezhichaijing'},
  rl_al:{name:'暗流搅扰',cost:2,kind:'skill',typeLabel:'计谋',desc:'敌人随机弃 1 张牌，你抽 1 张牌。',faceId:'anliu'},
  rl_md:{name:'铆钉炮击',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害。',faceId:'ballista'},
  rl_gn:{name:'供能校准',cost:1,kind:'skill',typeLabel:'计谋',desc:'下一张攻击牌费用 -1，最低 0 费。',faceId:'zhengqitiaosu'},
  rl_dc:{name:'锻锤',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 8 点伤害，获得 1 点蒸汽。',faceId:'zhengqichui'},
  rl_yr:{name:'余热回收',cost:2,kind:'skill',typeLabel:'计谋',desc:'消耗 2 点蒸汽，抽 2 张牌。',faceId:'guolu'},
  rl_tj:{name:'铁甲突击',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 9 点伤害。',faceId:'ironcart'},
  rl_zsb:{name:'战术部署',cost:1,kind:'skill',typeLabel:'计谋',desc:'本回合下一张攻击牌费用 -1。',faceId:'jixiejianxiu'},
  rl_sxz:{name:'时序斩',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 7 点伤害；若本回合额外抽过牌，伤害 +4。',faceId:'shici'},
  rl_kz:{name:'空转',cost:0,kind:'skill',typeLabel:'计谋',desc:'弃 1 张牌，抽 2 张牌。',faceId:'shizhuan'},
  rl_szl:{name:'时之壁垒',cost:1,kind:'defend',typeLabel:'防御',desc:'获得 5 点护盾，敌人下一张攻击伤害 -2。',faceId:'jingshijing'},
  rl_jxyj:{name:'静墟一击',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 10 点伤害。',faceId:'shixi'},
  rl_rktj:{name:'锐刻突击',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 8 点伤害，每层刻痕 +1 伤害。',faceId:'kezhui'},
  rl_ckjx:{name:'残刻汲取',cost:1,kind:'skill',typeLabel:'计谋',desc:'抽 1 张牌，获得 2 层刻痕。',faceId:'kehenboli'}
};
// 1.62 时隙尖塔全阵营平衡：攻击牌的耗能/基础伤害均 ×2；所有计谋牌（kind:'skill'）统一 1 费。
for (const c of Object.values(RL_CARDS)) {
  if (c.kind === 'attack') {
    c.cost = (Number(c.cost) || 0) * 2;
    c.desc = c.desc.replace(/造成\s*(\d+)\s*点伤害/, (_, n) => '造成 ' + (Number(n) * 2) + ' 点伤害');
  }
  if (c.kind === 'skill') c.cost = 1;
}

// 1.77.0 时隙尖塔扩池：35 → 50 张。下列数值/费用为已经按尖塔倍率结算后的最终值。
// 新卡偏向中低费与功能互补：3费攻击、2费守势、治疗、易伤、过牌/能量与弃牌堆重整。
Object.assign(RL_CARDS, {
  rl_liehen:{name:'裂痕斩',cost:3,kind:'attack',typeLabel:'攻击',desc:'造成 16 点伤害。若目标带有易伤，额外造成 4 点伤害。',faceId:'kehenboli'},
  rl_xueya:{name:'血牙斩',cost:2,kind:'attack',typeLabel:'攻击',desc:'造成 10 点伤害，回复 3 点生命。',faceId:'wangji'},
  rl_duanyue:{name:'断岳',cost:3,kind:'attack',typeLabel:'攻击',desc:'造成 18 点伤害。此伤害无视护盾。',faceId:'dundazuoye'},
  rl_hengjiang:{name:'横扫千军',cost:3,kind:'attack',typeLabel:'攻击',desc:'对所有敌人造成 8 点伤害。',faceId:'dachaohangjiang'},
  rl_liuxing:{name:'流星赶月',cost:3,kind:'attack',typeLabel:'攻击',desc:'造成 16 点伤害。若这是你本回合使用的第一张攻击牌，抽 1 张牌。',faceId:'shici'},
  rl_tiebi:{name:'铁壁',cost:1,kind:'defend',typeLabel:'防御',desc:'获得 8 点护盾。',faceId:'zhutiebanjia'},
  rl_shouwang:{name:'守望',cost:2,kind:'defend',typeLabel:'防御',desc:'获得 10 点护盾。下回合额外获得 1 点临时能量。',faceId:'shizhi'},
  rl_junxin:{name:'振军',cost:1,kind:'skill',typeLabel:'计谋',desc:'回复 4 点生命。',faceId:'maizhoubuji'},
  rl_poshi:{name:'破势',cost:1,kind:'skill',typeLabel:'计谋',desc:'令当前目标获得 3 层易伤（每层使其受到的伤害 +5%）。',faceId:'jingshijing'},
  rl_lingxi:{name:'灵犀',cost:1,kind:'skill',typeLabel:'计谋',desc:'抽 1 张牌；若你当前没有护盾，再抽 1 张牌。',faceId:'sinan'},
  rl_chongneng:{name:'聚能',cost:1,kind:'skill',typeLabel:'计谋',desc:'下回合额外获得 2 点临时能量。',faceId:'guolu'},
  rl_xieli:{name:'卸力',cost:1,kind:'skill',typeLabel:'计谋',desc:'所有敌人下一次攻击伤害 -4。',faceId:'dawufengsuo'},
  rl_chongzheng:{name:'重整旗鼓',cost:1,kind:'skill',typeLabel:'计谋',desc:'将弃牌堆洗回抽牌堆，然后抽 2 张牌。',faceId:'shizhuan'},
  rl_xingmai:{name:'星脉',cost:0,kind:'resource',typeLabel:'资源',desc:'获得 1 点临时能量并抽 1 张牌。',faceId:'gukeshi'},
  rl_dimai:{name:'地脉',cost:1,kind:'resource',typeLabel:'资源',desc:'获得 1 点临时能量，获得 3 点护盾。',faceId:'xueshi'}
});
// 用户指定的例外：战术部署从1费降为0费；其余原有计谋仍为1费。
RL_CARDS.rl_zsb.cost = 0;
// 1.78.0 费效重排：所有“造成16到18点伤害”的4费攻击牌降为3费（含新增的断岳），横扫千军单独由4费降为3费。
// 仍保留4费的攻击：时序斩(14，额外抽牌时+4)与静墟一击(20)。
for (const id of ['rl_jn', 'rl_ct', 'rl_mf', 'rl_wq', 'rl_ly', 'rl_nt', 'rl_md', 'rl_dc', 'rl_tj', 'rl_rktj', 'rl_duanyue', 'rl_hengjiang']) RL_CARDS[id].cost = 3;

// 1.79.0 再添三张临时能量牌；1.80 加入1费6伤的【普通攻击】（现54张）；星脉降为0费。
Object.assign(RL_CARDS, {
  rl_yinhuo:{name:'引火',cost:0,kind:'skill',typeLabel:'计谋',desc:'获得 1 点临时能量；若你当前没有护盾，抽 1 张牌。',faceId:'yinghuoshouxin'},
  rl_jiehuo:{name:'借火',cost:1,kind:'skill',typeLabel:'计谋',desc:'获得 2 点临时能量。',faceId:'jiedongfeng'},
  rl_xingchao:{name:'星潮',cost:2,kind:'skill',typeLabel:'计谋',desc:'获得 2 点临时能量，抽 2 张牌。',faceId:'chaoxigongming'},
  rl_plain_strike:{name:'普通攻击',cost:1,kind:'attack',typeLabel:'基础·攻击',desc:'造成 6 点伤害。',faceId:'pozhensuo'}
});
// 1.86.0 平衡：供能校准降为0费；滴血石盘的代价为原来的3倍（5 → 15生命）。
RL_CARDS.rl_gn.cost = 0;

// 1.77.0 图鉴筛选元数据。
const RL_CODEX_KINDS = [
  { id:'all', label:'全部类型' }, { id:'attack', label:'攻击牌' }, { id:'defend', label:'防御牌' },
  { id:'skill', label:'计谋牌' }, { id:'resource', label:'资源牌' }
];
const RL_CODEX_ROLES = [
  { id:'all', label:'全部功能' }, { id:'damage', label:'伤害输出' }, { id:'guard', label:'护盾防护' },
  { id:'draw', label:'抽牌过牌' }, { id:'energy', label:'能量/费用' }, { id:'heal', label:'生命回复' },
  { id:'debuff', label:'削弱控制' }, { id:'marks', label:'刻痕体系' }, { id:'combo', label:'连携强化' }
];
const RL_CODEX_SORTS = [
  { id:'costAsc', label:'默认 · 费用从低到高' }, { id:'costDesc', label:'费用从高到低' }, { id:'name', label:'名称排序' }
];

// 1.79.0 每一章 NPC 的进入 / 章节结束台词（当前七章；传入章节索引 0..6）。
const RL_CHAPTER_NPCS = [
  { name:'守页人·阿衡', enter:'纸页翻动，风从断碑间醒来。旅人，先学会聆听脚下的路。', clear:'你踏平了原野的回声。别急着庆贺，更高的风正在等你。' },
  { name:'提灯老媪·青竹', enter:'竹影里有东西在看你，别回头——灯火会替你记住来路。', clear:'林中的啼声止了。那些没说完的话，我替你藏进下一盏灯里。' },
  { name:'炉心匠·赤砂', enter:'火脉在脚底奔涌。守炉的人，只把炉门留给有胆量伸手的客人。', clear:'炉火没吞掉你。好铁总是先经过最烫的那一程。' },
  { name:'云港引航员·高翎', enter:'云桥无岸，唯有风向诚实。抬头吧，星图正在为你改写。', clear:'天穹之门为你敞开了一线。穿过它，别忘了地面的灯火。' },
  { name:'残星卜者·洛遥', enter:'坠落的星子在说梦话。别全信，也别全不信。', clear:'星屑落尽，夜色变得很轻。真正的静默，才刚刚醒来。' },
  { name:'拾荒人·乌禾', enter:'灰里什么都能埋，也什么都能长。捡起你还愿意相信的那一点。', clear:'你把废土的风带出了尽头。剩下的路，不归尘土，也不归人。' },
  { name:'原初回声·无', enter:'这里没有路，只有你来过的声音。走过去，让它听见你。', clear:'静默终于回了你一句话。现在，轮到你回答这个世界了。' }
];
const RL_ENEMIES = {
  "1": {
    "name": "荒脊原纪",
    "normal": [
      {
        "name": "回廊杂兵",
        "hp": 28,
        "intents": [
          "打击 7 伤害",
          "蓄力：下回合伤害 +4",
          "重击 11 伤害"
        ],
        "note": "无特殊"
      },
      {
        "name": "骨哨斥候",
        "hp": 32,
        "intents": [
          "刺击 8 伤害",
          "蓄力：为目标挂 1 层易伤",
          "虚弱刺击 6 伤害"
        ],
        "note": "易伤：每层受到的伤害 +5%"
      },
      {
        "name": "锈蚀傀儡",
        "hp": 38,
        "intents": [
          "蓄力：准备硬化",
          "硬化：获得 8 护盾",
          "重击 9 伤害"
        ],
        "note": "防御偏高"
      }
    ],
    "elite": [
      {
        "name": "残响守卫",
        "hp": 75,
        "intents": [
          "横劈 12 伤害",
          "蓄力：准备破盾斩",
          "震荡斩 14 伤害（破盾）"
        ],
        "note": "破盾伤害护盾不可抵挡"
      }
    ],
    "boss": [
      {
        "name": "回廊守灵",
        "hp": 130,
        "intents": [
          "召唤 1 只回廊杂兵",
          "蓄力聚灵：自身 +3 力量",
          "灵击 16 伤害"
        ],
        "note": "血量 <40% 时再召唤第二只杂兵"
      }
    ]
  },
  "2": {
    "name": "幽篁鬼林",
    "normal": [
      {
        "name": "林蛊虫",
        "hp": 34,
        "intents": [
          "蛊刺 6 伤害 + 1 层缠蛊",
          "蓄力：积蓄蛊毒",
          "毒噬 8 伤害"
        ],
        "note": "缠蛊：每回合 -2 血，可叠 4 层"
      },
      {
        "name": "藤缚游魂",
        "hp": 38,
        "intents": [
          "缠绕：挂 1 层缠蛊",
          "蓄力：收紧藤萝",
          "勒紧 9 伤害"
        ],
        "note": "被缠绕时手牌上限 -1"
      },
      {
        "name": "守咒树苗",
        "hp": 36,
        "intents": [
          "蓄力：扎根蓄咒",
          "咒芽：获得 8 护盾",
          "瘴刺 7 伤害"
        ],
        "note": "护盾存在时受击 -1"
      }
    ],
    "elite": [
      {
        "name": "蛊母信使",
        "hp": 88,
        "intents": [
          "蛊转：把自身缠蛊转给玩家",
          "蓄力：万蛊成型",
          "万蛊 12 伤害"
        ],
        "note": "转移成功则玩家缠蛊 +2"
      }
    ],
    "boss": [
      {
        "name": "缠骨巫母",
        "hp": 160,
        "intents": [
          "蛊丝缠绕 10 伤害 + 缠蛊",
          "蓄力：蛊种绽放",
          "还愿咒 13 伤害"
        ],
        "note": "血量 <50%：吞噬玩家全部装备，每件造成 9 伤害"
      }
    ]
  },
  "3": {
    "name": "赤焰地脉",
    "normal": [
      {
        "name": "熔火爬虫",
        "hp": 42,
        "intents": [
          "灼咬 8 伤害 + 2 层灼烧",
          "蓄力：积蓄熔火",
          "熔咬 10 伤害"
        ],
        "note": "灼烧：每回合 -3 血"
      },
      {
        "name": "锻炉残魂",
        "hp": 44,
        "intents": [
          "蓄力：余热升腾",
          "余火：自身叠 2 层灼烧并 +2 力量",
          "炉锤 11 伤害"
        ],
        "note": "自我灼烧换力量"
      },
      {
        "name": "焦岩守卫",
        "hp": 48,
        "intents": [
          "蓄力：岩皮硬化",
          "硬化：获得 10 护盾",
          "岩撞 10 伤害"
        ],
        "note": "岩皮：首次受伤 -2"
      }
    ],
    "elite": [
      {
        "name": "焰脉看守",
        "hp": 100,
        "intents": [
          "蓄力：蓄热待发",
          "焰反：受击反弹 3 灼烧",
          "熔锤 15 伤害"
        ],
        "note": "蓄热期间每回合 +1 力量"
      }
    ],
    "boss": [
      {
        "name": "熔心地皇",
        "hp": 190,
        "intents": [
          "熔火锻击 13 伤害（先破护盾）",
          "蓄力：地脉开裂",
          "烈焰横扫 18 伤害"
        ],
        "note": "血量 <50%：地脉喷发 20 灼烧 + 持续灼烧 3（3 回合）"
      }
    ]
  },
  "4": {
    "name": "浮穹天邦",
    "normal": [
      {
        "name": "云翼哨兵",
        "hp": 44,
        "intents": [
          "风切 9 伤害",
          "蓄力：御风提速",
          "风刃 11 伤害"
        ],
        "note": "蓄力回合闪避率提升"
      },
      {
        "name": "断台流民",
        "hp": 42,
        "intents": [
          "借力：获得 3 护盾",
          "蓄力：准备坠击",
          "坠击 10 伤害"
        ],
        "note": "从高处落下，破盾 1 点"
      },
      {
        "name": "风蚀石像",
        "hp": 50,
        "intents": [
          "蓄力：风蚀凝聚",
          "风蚀：获得 10 护盾",
          "风蚀冲击 10 伤害"
        ],
        "note": "行动慢但防御厚"
      }
    ],
    "elite": [
      {
        "name": "风暴传令官",
        "hp": 110,
        "intents": [
          "风刃 12 伤害",
          "蓄力：复刻风刃",
          "复刻风刃 16 伤害"
        ],
        "note": "可复制上一张风刃攻击"
      }
    ],
    "boss": [
      {
        "name": "风穹僭王",
        "hp": 220,
        "intents": [
          "风刃横割 12 伤害（本回合防御牌无效）",
          "蓄力：台城崩裂",
          "坠墟 17 伤害"
        ],
        "note": "血量 <50%：弃光玩家手牌，每张弃牌造成 5 伤害"
      }
    ]
  },
  "5": {
    "name": "星陨纪",
    "normal": [
      {
        "name": "星骸游者",
        "hp": 50,
        "intents": [
          "星矢 10 伤害",
          "蓄力：校准星轨",
          "星轨斩 12 伤害"
        ],
        "note": "蓄力回合下一张攻击必中"
      },
      {
        "name": "碎星哨兵",
        "hp": 52,
        "intents": [
          "蓄力：星锁准备",
          "星锁：封印玩家 1 张装备牌",
          "碎星刺 11 伤害"
        ],
        "note": "封印持续 1 回合"
      },
      {
        "name": "航道残舰灵",
        "hp": 56,
        "intents": [
          "蓄力：舰壳凝聚",
          "星壳：获得 12 护盾",
          "舰撞 12 伤害"
        ],
        "note": "甲壳：护盾存在时受击 -2"
      }
    ],
    "elite": [
      {
        "name": "星轨守卫",
        "hp": 125,
        "intents": [
          "蓄力：星轨禁锢",
          "禁锢：封印玩家 1 张计谋牌",
          "贯星 18 伤害"
        ],
        "note": "计谋封印持续 2 回合"
      }
    ],
    "boss": [
      {
        "name": "坠星仲裁者",
        "hp": 250,
        "intents": [
          "星轨裁决 14 伤害",
          "蓄力：仲裁启动",
          "星罚 20 伤害（无视护盾）"
        ],
        "note": "血量 <50%：玩家每回合能量上限 -1（最低 2）"
      }
    ]
  },
  "6": {
    "name": "灰末废土",
    "normal": [
      {
        "name": "尘骸流民",
        "hp": 52,
        "intents": [
          "尘击 9 伤害 + 污染 1 张手牌",
          "蓄力：尘雾聚形",
          "尘雾扑击 12 伤害"
        ],
        "note": "污染：被污染手牌打出时伤害减半"
      },
      {
        "name": "锈蚀拾荒者",
        "hp": 54,
        "intents": [
          "掠夺：偷取玩家 1 层临时增益",
          "蓄力：打磨锈蚀",
          "锈蚀铲 11 伤害"
        ],
        "note": "偷取的增益转化为自身护盾"
      },
      {
        "name": "残烬幻影",
        "hp": 58,
        "intents": [
          "蓄力：残烬聚拢",
          "尘雾：获得 10 护盾",
          "残烬爆 12 伤害"
        ],
        "note": "幻影：首次受击有 30% 概率闪避"
      }
    ],
    "elite": [
      {
        "name": "执念拾荒者",
        "hp": 135,
        "intents": [
          "蓄力：执念成形",
          "夺取：拿走玩家 1 个遗物临时效果",
          "执念攫取 17 伤害"
        ],
        "note": "夺取效果持续 2 回合"
      }
    ],
    "boss": [
      {
        "name": "灰末聚合体",
        "hp": 280,
        "intents": [
          "尘蚀 11 伤害 + 污染手牌",
          "蓄力：残响同化",
          "灰葬 18 伤害"
        ],
        "note": "血量 <50%：清除玩家全部增益，每个增益造成 7 伤害"
      }
    ]
  },
  "7": {
    "name": "原初静默",
    "normal": [
      {
        "name": "褪色残影",
        "hp": 58,
        "intents": [
          "消痕：封印玩家 1 张手牌",
          "蓄力：褪去色彩",
          "褪色斩 13 伤害"
        ],
        "note": "被封印手牌本回合不可打出"
      },
      {
        "name": "失音游魂",
        "hp": 60,
        "intents": [
          "蓄力：失音聚拢",
          "褪色标记：给 1 张手牌打标记",
          "失音撕咬 14 伤害"
        ],
        "note": "标记牌回合结束有概率被移除"
      },
      {
        "name": "断页幻象",
        "hp": 64,
        "intents": [
          "蓄力：虚幕展开",
          "虚幕：获得 14 护盾",
          "虚页斩 13 伤害"
        ],
        "note": "幻象：被标记的牌无法被它击中"
      }
    ],
    "elite": [
      {
        "name": "守扉残响",
        "hp": 150,
        "intents": [
          "蓄力：抹去印记",
          "抹效：清除玩家遗物临时加成",
          "虚幕重击 16 伤害（无视 3 护盾）"
        ],
        "note": "守护回廊门户"
      }
    ],
    "boss": [
      {
        "name": "原初静默",
        "hp": 320,
        "intents": [
          "消音 18 伤害 + 封印 2 张手牌",
          "蓄力：时序褪色",
          "抹除 24 虚空伤害"
        ],
        "note": "P2：回合结束永久移除卡组 2 张牌；P3：空白归无 24 不可抵挡虚空伤害"
      }
    ]
  }
};
const RL_FLOORS = [{no:1,name:'荒脊原纪'},{no:2,name:'幽篁鬼林'},{no:3,name:'赤焰地脉'},{no:4,name:'浮穹天邦'},{no:5,name:'星陨纪'},{no:6,name:'灰末废土'},{no:7,name:'原初静默'}];

const RL_RELICS = {
  rl_r_jingnan:{name:'靖难虎符',desc:'使用【调兵】时额外多抽 1 张。',rarity:'初始',owner:'zhudi'},
  rl_r_zhuifeng:{name:'追风银槊穗',desc:'【铁骑】加成的第一张攻击牌击杀敌人后，返还 1 点能量。',rarity:'初始',owner:'machao'},
  rl_r_xingtu:{name:'白羽星图',desc:'【观星】可以额外预览牌库第三张。',rarity:'初始',owner:'wolong'},
  rl_r_yushi:{name:'冥衡羽饰',desc:'【秤衡】的伤害增减幅度提升为 ±6。',rarity:'初始',owner:'anubis'},
  rl_r_shengyin:{name:'尼罗河圣印',desc:'【圣仪】触发时，额外再获得 2 点护盾。',rarity:'初始',owner:'ramesses'},
  rl_r_yuelun:{name:'月轮石板',desc:'【录灵】获取护盾抽牌的回合上限取消。',rarity:'初始',owner:'thoth'},
  rl_r_chaoxin:{name:'潮心珠',desc:'回合结束保留护盾时，多保留 3 点护盾。',rarity:'初始',owner:'lanxi'},
  rl_r_jiaoyan:{name:'礁岩核',desc:'【岩壳】反伤数值由 3 提升至 4。',rarity:'初始',owner:'cangyan'},
  rl_r_haiyin:{name:'海音螺',desc:'【回响】弃牌抽牌的每回合触发上限从 3 提升到 4。',rarity:'初始',owner:'jiaoge'},
  rl_r_duangang:{name:'锻钢砧',desc:'【熔锻】给攻击牌增伤的叠加上限从 +8 提升到 +12。',rarity:'初始',owner:'stephenson'},
  rl_r_wenya:{name:'稳压汽阀',desc:'蒸汽转化临时能量时，每 1 点蒸汽额外转化 1 点护盾。',rarity:'初始',owner:'watt'},
  rl_r_flies:{name:'传动飞轮',desc:'【流水线】基础攻击抽牌上限由 3 次提升至 4 次。',rarity:'初始',owner:'akmonte'},
  rl_r_shike:{name:'时痕刻刀',desc:'【回溯一瞥】换牌后可额外抽 1 张牌。',rarity:'初始',owner:'kelvren'},
  rl_r_xujing:{name:'墟境玉璧',desc:'回合没有受到伤害时，【静墟】获得护盾从 3 点提升至 5 点。',rarity:'初始',owner:'ainuoer'},
  rl_r_zhehen:{name:'折痕绢',desc:'【归润】刻痕转护盾的上限由 12 提升到 18。',rarity:'初始',owner:'linuo'},
  rl_r2_bag:{name:'旧药囊',desc:'每场战斗开始时回复 5 点生命。',rarity:'普通'},
  rl_r2_weight:{name:'铜砝码',desc:'战斗金币获取 +15%。',rarity:'普通'},
  rl_r2_pad:{name:'粗布护垫',desc:'每次受到伤害 -1（最少 1）。',rarity:'普通'},
  rl_r2_bamboo:{name:'竹制筹筒',desc:'每回合第一张牌费用 -1。',rarity:'普通'},
  rl_r2_dagger:{name:'碎石匕首',desc:'攻击牌基础伤害 +1。',rarity:'普通'},
  rl_r2_scroll:{name:'薄纸卷轴',desc:'战斗开始时多抽 1 张牌。',rarity:'普通'},
  rl_r2_lamp:{name:'陶土灯盏',desc:'每回合结束时获得 1 点护盾。',rarity:'普通'},
  rl_r2_food:{name:'干粮包',desc:'休息点回血效果 +20%。',rarity:'普通'},
  rl_r2_belt:{name:'铁扣腰带',desc:'每场战斗第一回合额外获得 1 点能量。',rarity:'普通'},
  rl_r2_cloak:{name:'麻布斗篷',desc:'每场战斗第一回合受到的伤害 -2。',rarity:'普通'},
  rl_r2_whetstone:{name:'磨刀石',desc:'锻造攻击牌时额外 +1 伤害。',rarity:'普通'},
  rl_r2_echo:{name:'回音石',desc:'每回合打出第 3 张牌时抽 1 张牌。',rarity:'罕见'},
  rl_r2_bell:{name:'风鸣铃',desc:'每回合首次获得护盾，额外 +3。',rarity:'罕见'},
  rl_r2_bone:{name:'断骨锥',desc:'对生命低于一半的敌人伤害 +4。',rarity:'罕见'},
  rl_r2_pen:{name:'信使羽笔',desc:'计谋牌打出后，下一张牌费用 -1。',rarity:'罕见'},
  rl_r2_pearl:{name:'屏障贝壳',desc:'格挡高于 8 时，受到的伤害再 -2。',rarity:'罕见'},
  rl_r2_jade:{name:'破局玉',desc:'第一次生命归零时，保留 1 点生命（单局一次）。',rarity:'稀有'},
  rl_r2_ember:{name:'烬火纹章',desc:'用攻击击杀敌人时，返还 1 点能量。',rarity:'稀有'}
};
const RL_GENERIC_RELICS = ['rl_r2_bag','rl_r2_weight','rl_r2_pad','rl_r2_bamboo','rl_r2_dagger','rl_r2_scroll','rl_r2_lamp','rl_r2_food','rl_r2_belt','rl_r2_cloak','rl_r2_whetstone','rl_r2_echo','rl_r2_bell','rl_r2_bone','rl_r2_pen','rl_r2_pearl','rl_r2_jade','rl_r2_ember'];
const RL_EVENT_POOL = [
 {id:'well',title:'枯井回声',icon:'◌',text:'石缝深处传来空洞回响。井沿残留的古代刻痕似乎在回应你的呼吸。',choices:[{id:'heal',label:'俯身饮下井水',hint:'回复 10 点生命',heal:10},{id:'gold',label:'从井底摸走古钱',hint:'获得 25 金币',gold:25},{id:'leave',label:'转身离开',hint:'什么也不做'}]},
 {id:'pages',title:'遗忘书页',icon:'▤',text:'散落的书页没有风也在翻动。你想读懂它，就必须先付出一点“自己”。',choices:[{id:'take',label:'记住一页禁文',hint:'获得 1 张计谋牌；失去 4 点生命',hp:-4,card:1},{id:'gold',label:'抄录成册',hint:'获得 22 金币',gold:22},{id:'leave',label:'合上书页',hint:'离开'}]},
 {id:'statue',title:'无面神像',icon:'♜',text:'一尊被青苔覆盖的石像捧着开裂的石盘。石盘上刻着“等价交换”。',choices:[{id:'rest',label:'在神像旁短暂停留',hint:'回复 6 点生命'},{id:'bless',label:'把血滴入石盘',hint:'获得 1 件普通遗物；失去 15 点生命',hp:-15,relic:1},{id:'leave',label:'不理会它',hint:'离开'}]},
 {id:'forge',title:'余烬锻台',icon:'⚒',text:'熄灭的锻台还留有余温。你可以把一柄武器重新加热。',choices:[{id:'forge',label:'锻造一张攻击牌',hint:'选择 1 张攻击牌，伤害永久 +2',forge:2},{id:'leave',label:'离开',hint:''}]}
];
