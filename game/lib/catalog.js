'use strict';

const { CARD_QUALITIES, FOLLOWER_TIERS, FOLLOWERS, SHOP_CONFIG, QUICK_CHAT } = require('./collectibles');

/** 过五关斩六将：连续 1v1 闯关。每关对手体力 +1、末关困难；第 i 关胜利奖励 baseReward + i × rewardStep。 */
const GAUNTLET = {
  minCount: 1,
  maxCount: 10,
  defaultCount: 6,
  baseReward: 100,
  rewardStep: 25
};

/* ------------------------------------------------------------------ *
 * 跨时空三国杀 · 数据目录
 * 规则设计来自《跨时空 游戏文案.docx》，并按照卡牌图片上的效果与
 * 可运行性做了统一化整理。所有卡牌/武将图片均由素材文件夹裁切与修正。
 * ------------------------------------------------------------------ */

const CIVS = {
  cn: {
    id: 'cn', name: '古华夏', short: '华夏', emblem: '☯', color: '#e7b866', dark: '#3a2414',
    resourceName: '机括', resourceIcon: '⚙', community: '华夏阵营',
    deckName: '华夏 · 太初机关', tagline: '机关术、阵法与连绵不绝的攻势',
    lore: '九州机关术冠绝时空：以机括驱动奇技，以护甲化解锋芒，以延时奇谋锁住战局。',
    mechanics: [
      '机括：古华夏专属资源，由资源牌获得，用来发动马超【冲阵】、卧龙【借势】等技能。',
      '护甲：抵挡伤害的屏障。古华夏的【太极步】【围魏救赵】可以叠甲，【机关连弩】还能让你多打出一张攻击牌。',
      '攻击距离：决定你能否用攻击牌够到对手；坐骑与【布阵】则能增加对手够到你的距离。'
    ]
  },
  eg: {
    id: 'eg', name: '古埃及', short: '埃及', emblem: '☥', color: '#c59cff', dark: '#2a1642',
    resourceName: '祭祀值', resourceIcon: '☥', community: '尼罗祀庭',
    deckName: '埃及 · 尼罗祀庭', tagline: '祭祀、木乃伊与审判的天平',
    lore: '尼罗祀庭以祭祀沟通众神：积累祭祀值，召唤木乃伊，用圣棺与权杖把死亡变成武器。',
    mechanics: [
      '祭祀值：古埃及专属资源，由资源牌与祭祀效果获得，可用来发动技能与部分卡牌；上限为 3 点，达到 3 点后继续获得不会超过上限。',
      '祭祀节奏：古埃及角色的摸牌阶段额外摸 1 张牌；在 2v2 模式中再额外摸 3 张牌（平衡调整，用于弥补埃及卡牌与华夏团队牌效的差距）。',
      '木乃伊：1 点生命的随从，最多同时拥有 2 个。受到伤害时，每个木乃伊可替你承受 1 点伤害并退场；也能被【冥引】献祭换取手牌。',
      '木乃伊不会攻击、不能成为卡牌目标。沙幕封陵可以暂时阻止召唤木乃伊与获得祭祀值。'
    ]
  },
  ind: {
    id: 'ind', name: '工业', short: '工业', emblem: '⚙', color: '#e19a55', dark: '#392414',
    resourceName: '蒸汽', resourceIcon: '♨', community: '蒸汽工坊', resourceCap: 3,
    factionAbility: { id: 'steamSummon', name: '蒸汽召唤机械', desc: '出牌阶段，消耗 2 点蒸汽，选择召唤蒸汽弩炮、铁甲推车或自动纺纱机；场上最多同时存在 3 个机械造物。' },
    summonCap: 3,
    deckName: '工业 · 蒸汽纪元', tagline: '蒸汽、机械与严格的时序',
    lore: '蒸汽工坊用齿轮与锅炉改写时间：以蒸汽驱动机械，以红黑判定决定命运，在严密的回合时序里累积优势。',
    mechanics: [
      '蒸汽：工业专属资源，上限 3 点（瓦特为 4 点），用来发动技能与蒸汽召唤机械。工业角色不会在回合开始时自动获得蒸汽，可通过【锅炉】【蒸汽调律】等卡牌与技能获得。',
      '机械造物：蒸汽召唤机械（消耗 2 点蒸汽）可召唤蒸汽弩炮、铁甲推车或自动纺纱机，最多同时存在 3 个。机械是场上对象，不是手牌或装备；它们有自己的体力，可被攻击牌与蒸汽弩炮选为目标，不能用防御牌响应。',
      '工业判定：进行判定时会出现两张工业卡背，由进行判定的玩家选择一张翻开；卡面全红或全黑决定结果。',
      '时机：自动纺纱机在你的回合开始生效；蒸汽弩炮在你的回合结束生效；铁甲推车只在你发起攻击被抵消时触发。'
    ]
  },
  tide: {
    id: 'tide', name: '汐渊', short: '汐渊', emblem: '◈', color: '#5ad9e6', dark: '#0a2b38',
    resourceName: '潮晶', resourceIcon: '◈', community: '汐渊', resourceCap: 3,
    deckName: '汐渊 · 月下潮汐', tagline: '涨潮、退潮与深海召唤',
    lore: '汐渊来自月影下的深海。潮汐涨落决定距离与攻防，汐核与潮晶让海中的虚影浮上桌面。',
    mechanics: [
      '潮汐：全场共用状态，分为涨潮（浪涌）与退潮（深海）。每轮开始时自然退潮；澜汐【驭潮】、月汐螺、大潮横江、潮汛等可以改变当前潮汐，通常持续到本轮结束。',
      '洋流：每个汐渊角色的回合开始时获得 1 点潮晶（上限 3）；被【沙幕封陵】封锁时无法获得。',
  '汐痕：沧岩专属标记，上限 2 枚；受到体力伤害时获得，可用于【沉驻】回复体力，也会让别人对她使用【杀】时额外弃 1 张手牌。',
      '汐核资源牌：使用后消耗牌本身，召唤【汐潮虚影】；月之潮晶则需要消耗 1 点潮晶。',
      '潮汛 / 落汐是放置在“场上”的全局延迟计谋，不在任何角色判定区；月之潮晶可以清除场上所有延迟计谋标记。',
      '浪击在涨潮时不能被普通防御牌响应；汐障是例外，仍可响应。'
    ]
  },
  chrono: {
    id: 'chrono', name: '巡刻者', short: '巡刻', emblem: '⧗', color: '#aeb8ff', dark: '#171b38',
    resourceName: '刻痕', resourceIcon: '⧗', community: '时墟巡刻者',
    deckName: '巡刻者 · 时墟回响', tagline: '刻痕、封时与流时',
    lore: '巡刻者游走在凝固的时间残墟之间，以刻锥在牌上留下纹路，借封时与流时的交替积蓄力量。',
    mechanics: [
      '刻痕：记录在牌上的刻印，随牌在牌堆、手牌、弃牌堆与装备区之间保留；带有刻痕的牌打出后，刻痕不会消失。',
      '封时 / 流时：全场共用时间状态，默认流时。流时偏向进攻与额外摸牌，封时偏向防护；艾诺尔【定刻】、静时晶、时潮涌、万古凝可以切换时态。',
      '刻痕强化：所有角色、所有卡牌最多累计 3 层刻痕。牌已满 3 层时，打出后先结算卡面原有效果，再额外指定一名角色受到 1 点伤害；每张牌每次打出只触发一次。刻痕会随牌在牌堆、手牌、弃牌堆与装备区之间保留。',
      '时墟虚影：由【墟核】召唤，每个可以替持有者承受一次伤害并退场；最多同时存在 3 个。'
    ]
  },
  ember: {
    id: 'ember', name: '余烬国度', short: '余烬', emblem: '🔥', color: '#ff8a4d', dark: '#31130e',
    resourceName: '余烬', resourceIcon: '🔥', community: '余烬国度',
    deckName: '余烬国度 · 焚世薪火', tagline: '焚烧、余烬与烬墟',
    lore: '余烬国度在冷却的熔炉与未熄的誓言间立国。他们焚烧卡牌、收拢余烬，用一簇簇薪火把旧秩序烧成新的黎明。',
    mechanics: [
      '余烬：余烬国度的专属资源，基础上限 3 点；【炉心过载】令本回合获得的余烬 +1，且本回合余烬上限变为 5。余烬不会在回合开始时自动获得。',
      '焚烧：将牌从手牌或装备区移入自己的烬墟，同时累计本局焚烧总数与本回合焚烧数；被焚烧的牌不会进入弃牌堆。',
      '烬墟：存放由你焚烧的牌；【灰烬检索】与炉心匠【回炉】可以从中取回 1 张牌加入手牌。',
      '火焰伤害：带有火焰效果的伤害；烬巫【引烬】可令一名角色本回合受到的火焰伤害 +1。',
      '烬火：Excel 未说明层数来源，本版按本局每累计焚烧 4 张牌获得 1 层（最多 3 层）；【余温回春】在拥有≥3层【烬火】时额外回复 1 点体力。',
      '烬卫：资源牌【烬卫】消耗 3 余烬召唤 1 个 2 体力烬卫；持有者受到伤害时，可令一个烬卫承受 1 点伤害，剩余的伤害继续结算；每回合限 1 次。'
    ]
  }
};
const CIV_ORDER = ['cn', 'eg', 'ind', 'tide', 'chrono', 'ember'];
const CARD_KIND_ORDER = ['attack', 'defense', 'heal', 'basic', 'trick', 'equip', 'event', 'resource', 'universal', 'unit'];

/* 卡牌目录：kind = attack | defense | heal | trick | equip | event | resource | universal | unit */
const CARDS = [
  // ------------------------- 古华夏 -------------------------
  {
    id: 'pozhensuo', name: '破阵槊', civ: 'cn', kind: 'attack', typeLabel: '基础 · 攻击', count: 6,
    desc: '造成 1 点伤害；若此张为你本回合使用过的首张牌，伤害 +1。',
    flavor: '长槊破阵，不论远近。'
  },
  {
    id: 'taijibu', name: '太极步', civ: 'cn', kind: 'defense', typeLabel: '基础 · 防御', count: 5,
    desc: '抵挡一次伤害；若你本回合未造成伤害，摸 1 张。',
    flavor: '四两拨千斤，以柔化刚。'
  },
  {
    id: 'shennongdan', name: '神农丹', civ: 'cn', kind: 'heal', typeLabel: '基础 · 恢复', count: 3,
    desc: '回复 1 点体力。若体力值已满，改为摸 1 张牌。',
    flavor: '百草炼成的青色灵丹。'
  },
  {
    id: 'weiweijiuzhao', name: '围魏救赵', civ: 'cn', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '指定一名角色：其下回合不能对你使用攻击牌；或令一名角色（可包括自己）摸 1 张。',
    flavor: '攻其必救，解围于外。'
  },
  {
    id: 'taijinizhuan', name: '太极逆转', civ: 'cn', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '抵消一次攻击或计谋，并将其目标转移给另一名角色。',
    flavor: '阴阳倒转，刚柔易位。'
  },
  {
    id: 'jiedongfeng', name: '借东风', civ: 'cn', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 2,
    desc: '每回合限一次：部署于你的判定区。你的下个回合开始时生效：直到你的再下个回合开始，你方所有角色的攻击牌伤害 +1（主公身份局中只强化自己）。',
    flavor: '万事俱备，只欠东风。'
  },
  {
    id: 'jiguangliannu', name: '机关连弩', civ: 'cn', kind: 'equip', slot: 'weapon', typeLabel: '装备 · 武器', count: 1,
    desc: '装备后，你计算与其他角色距离 -1，攻击距离 +1；你每回合可以额外使用 1 张攻击牌。',
    flavor: '机括连响，箭如飞蝗。'
  },
  {
    id: 'yinyangjing', name: '阴阳镜', civ: 'cn', kind: 'equip', slot: 'armor', typeLabel: '装备 · 护甲', count: 1,
    desc: '装备后，每轮你第一次受到伤害时，该次伤害 -1。',
    flavor: '镜分阴阳，照见虚实。'
  },
  {
    id: 'muyuan', name: '木鸢', civ: 'cn', kind: 'equip', slot: 'mount', typeLabel: '装备 · 坐骑', count: 1,
    desc: '装备后，你计算与其他角色距离 -1；你的防御距离 +1；你的回合结束时摸 1 张牌。',
    flavor: '木鸟乘风，日行千里。'
  },
  {
    id: 'sinan', name: '司南', civ: 'cn', kind: 'equip', slot: 'treasure', typeLabel: '装备 · 圣物', count: 1,
    desc: '装备后，你的回合开始时，观看牌堆顶 3 张牌并选择 1 张获得。',
    flavor: '磁石指北，观星知势。'
  },
  {
    id: 'liaoyuandongfeng', name: '燎原东风', civ: 'cn', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '所有敌人各受到 1 点伤害；古华夏角色各获得 1 枚机括（主公身份局中伤害范围为所有其他角色）。',
    flavor: '东风既起，星火燎原。'
  },
  {
    id: 'yinyangdaoxuan', name: '阴阳倒悬', civ: 'cn', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '反转回合顺序；所有角色各摸 1 张牌。',
    flavor: '乾坤倒转，阴阳易位。'
  },
  {
    id: 'yinghuoshouxin', name: '荧惑守心', civ: 'cn', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '本回合所有角色不能使用恢复牌；每名角色失去 1 点体力。',
    flavor: '荧惑守心，天下将变。'
  },
  {
    id: 'muniuliuma', name: '木牛流马', civ: 'cn', kind: 'resource', typeLabel: '资源', count: 2,
    desc: '摸 1 张牌，获得 1 点机括。',
    flavor: '机关运粮，蜀道不难。'
  },
  {
    id: 'xueshi', name: '血食祭祀', civ: 'cn', kind: 'resource', typeLabel: '资源', count: 2,
    desc: '失去 1 点体力，获得 2 枚机括并摸 1 张牌。',
    flavor: '以血为盟，以祀聚气。'
  },

  // ------------------------- 古埃及 -------------------------
  {
    id: 'mingji', name: '冥击', civ: 'eg', kind: 'attack', typeLabel: '基础 · 攻击', count: 5,
    desc: '对攻击距离内的一名敌人造成 1 点伤害。消耗 1 点祭祀值：此【杀】不能被普通防御抵消。',
    flavor: '冥河之力，穿盾而至。'
  },
  {
    id: 'fangfan', name: '防反', civ: 'eg', kind: 'defense', typeLabel: '基础 · 防御', count: 5,
    desc: '当你成为攻击牌的目标时使用：抵消本次攻击；拥有祭祀值者使用的【冥击】不可被抵消。若你有木乃伊，仍可由木乃伊代你承受伤害。',
    flavor: '盾护己身，亡者代伤。'
  },
  {
    id: 'yongshengdao', name: '永生祷', civ: 'eg', kind: 'heal', typeLabel: '基础 · 恢复', count: 4,
    desc: '消耗 1 点祭祀值，回复 1 点体力；没有祭祀值时无法使用。',
    flavor: '向众神祈求不朽。'
  },
  {
    id: 'wangji', name: '亡祭反噬', civ: 'eg', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '消耗 1 点祭祀值，对一名敌人造成 1 点伤害。',
    flavor: '祭祀中断，亡魂索偿。'
  },
  {
    id: 'tianping', name: '天平裁决', civ: 'eg', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 2,
    desc: '指定一名其他角色：其下个回合不能使用攻击牌；其可弃置 2 张手牌提前解除此效果。',
    flavor: '心脏与羽毛，孰轻孰重。'
  },
  {
    id: 'shamu', name: '沙幕封陵', civ: 'eg', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '直到你的下个回合开始，所有敌人不能召唤，也不能获得资源（主公身份局中范围为所有其他角色）。',
    flavor: '风沙掩陵，万祭俱寂。'
  },
  {
    id: 'minglangquanzhang', name: '冥狼权杖', civ: 'eg', kind: 'equip', slot: 'weapon', typeLabel: '装备 · 武器', count: 1,
    desc: '装备后，你计算与其他角色距离 -1；你使用攻击牌时若拥有祭祀值，该攻击牌伤害 +1。',
    flavor: '阿努比斯的权杖，引渡亡魂。'
  },
  {
    id: 'niebuhujia', name: '涅布护甲', civ: 'eg', kind: 'equip', slot: 'armor', typeLabel: '装备 · 护甲', count: 1,
    desc: '装备后，每当你受到伤害，获得 1 点祭祀值，每回合最多获得 2 点。',
    flavor: '金蓝交织的圣甲。'
  },
  {
    id: 'yongshengshangguan', name: '永生圣棺', civ: 'eg', kind: 'equip', slot: 'treasure', typeLabel: '装备 · 圣物', count: 1,
    desc: '装备时获得 1 点祭祀值；你的回合结束时，可消耗 2 点祭祀值召唤 1 个侍仆。',
    flavor: '黄金圣棺，通往永生。'
  },
  {
    id: 'niluohelanfan', name: '尼罗河泛滥', civ: 'eg', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '所有角色回复 1 点体力；古埃及角色额外获得 1 点祭祀值（上限 3）。',
    flavor: '河水漫过两岸，万物复苏。'
  },
  {
    id: 'mingjiekaimen', name: '冥界开门', civ: 'eg', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '所有古埃及角色各召唤 1 个木乃伊（仍受最多 2 个的上限限制）。',
    flavor: '冥界之门开启，亡者归来。'
  },
  {
    id: 'zhushenchenmian', name: '诸神沉眠', civ: 'eg', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '持续到你的下个回合开始：所有角色不能发动主动技能，也不能使用计谋牌，其余牌仍然生效。',
    flavor: '众神闭上眼睛，只余凡人的兵刃。'
  },
  {
    id: 'jingsixianghuo', name: '净祀香火', civ: 'eg', kind: 'resource', typeLabel: '资源', count: 2,
    desc: '获得 1 点祭祀值（上限 3）。',
    flavor: '香烟袅袅，祭火不熄。'
  },
  {
    id: 'xunzangyongzhao', name: '殉葬俑召', civ: 'eg', kind: 'resource', typeLabel: '资源 · 召唤', count: 2,
    desc: '无需消耗，召唤 1 个木乃伊（仍受最多 2 个的上限限制）。',
    flavor: '泥俑披麻，听候差遣。'
  },
  {
    id: 'laishixianji', name: '来世献祭', civ: 'eg', kind: 'resource', typeLabel: '资源', count: 0, deckable: true,
    desc: '失去 1 点体力，获得 2 点祭祀值（上限 3）。',
    flavor: '以今生之力，换彼岸之祭。'
  },

  // ------------------------- 工业 -------------------------
  {
    id: 'dundazuoye', name: '锻打作业', civ: 'ind', kind: 'attack', typeLabel: '基础 · 攻击', count: 6,
    desc: '对攻击范围内的一名目标造成 1 点伤害；目标可以使用防御牌响应。',
    flavor: '铁锤起落，火星四溅。'
  },
  {
    id: 'fanbudangban', name: '帆布挡板', civ: 'ind', kind: 'defense', typeLabel: '基础 · 防御', count: 5,
    desc: '抵消 1 次攻击；若该攻击来自召唤物，你摸 1 张。',
    flavor: '厚重的帆布与铁架，挡住喷涌而来的冲击。'
  },
  {
    id: 'maizhoubuji', name: '麦粥补给', civ: 'ind', kind: 'heal', typeLabel: '基础 · 恢复', count: 3,
    desc: '回复 1 点体力，可以选择自己或其他角色。',
    flavor: '一碗热粥，是蒸汽时代最踏实的补给。'
  },
  {
    id: 'bagongtinggong', name: '罢工停工', civ: 'ind', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '弃置一张手牌选择一名其他角色，其选择一项：弃置 2 张手牌，或受到 1 点伤害。手牌不足 2 张时只能受到伤害。',
    flavor: '汽笛停止，齿轮陷入沉默。'
  },
  {
    id: 'jixiejianxiu', name: '机械检修', civ: 'ind', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '每回合限一次：收回并检修场上的一个蒸汽机械造物，使其回复至满血。',
    flavor: '停下一台机器，是为了让它转得更久。'
  },
  {
    id: 'dawufengsuo', name: '大雾封锁', civ: 'ind', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 2,
    desc: '红色：该玩家本回合出牌阶段最多使用 2～4 张牌（随机，翻牌后显示数量）；黑色：该角色摸 1 张、你摸 1 张。',
    flavor: '浓雾吞没铁轨与厂房，谁也看不清前路。'
  },
  {
    id: 'zhengqichui', name: '蒸汽锻锤', civ: 'ind', kind: 'equip', slot: 'weapon', typeLabel: '装备 · 武器', count: 1,
    desc: '装备后，你计算与其他角色距离 -1，攻击距离 +1；每回合可以额外使用 1 张攻击牌，这次额外攻击需要消耗 1 点蒸汽。',
    flavor: '锅炉的咆哮化作铁锤的节拍。'
  },
  {
    id: 'zhutiebanjia', name: '铸铁板甲', civ: 'ind', kind: 'equip', slot: 'armor', typeLabel: '装备 · 护甲', count: 1,
    desc: '装备后，每回合限一次，你受到的伤害 -1。',
    flavor: '沉重、冰冷，却让人安心。'
  },
  {
    id: 'yunmeichexiang', name: '运煤车厢', civ: 'ind', kind: 'equip', slot: 'mount', typeLabel: '装备 · 坐骑', count: 1,
    desc: '二选一，其他角色计算与你的距离时 +1；你的回合结束时摸 1 张牌。',
    flavor: '满载煤块的车厢，也是一种移动的堡垒。'
  },
  {
    id: 'guolu', name: '锅炉', civ: 'ind', kind: 'equip', slot: 'treasure', typeLabel: '装备 · 圣物', count: 1,
    desc: '装备后，你的回合开始时进行判定：红色，获得 1 点蒸汽；黑色，无效果。',
    flavor: '红热的炉膛里，压力正在积聚。'
  },
  {
    id: 'gongchangmaoyan', name: '工厂冒烟', civ: 'ind', kind: 'event', typeLabel: '事件 · 全场', count: 1,
    desc: '所有角色各弃 1 张手牌；然后你摸等同于本次弃牌数量的牌（最多 2 张）。',
    flavor: '烟囱遮蔽天空，新的一天开始运转。'
  },
  {
    id: 'tielutongche', name: '铁路通车', civ: 'ind', kind: 'event', typeLabel: '事件 · 全场', count: 1,
    desc: '所有角色各摸 1 张牌。',
    flavor: '汽笛长鸣，铁路把远方拉到了眼前。'
  },
  {
    id: 'jingjijieji', name: '经济危机', civ: 'ind', kind: 'event', typeLabel: '事件 · 全场', count: 1,
    desc: '所有角色依次判定：黑色，本轮无法使用资源牌；红色，摸 1 张牌。',
    flavor: '工厂停摆，纸币在冷风中翻飞。'
  },
  {
    id: 'meikuangkaicai', name: '煤矿开采', civ: 'ind', kind: 'resource', typeLabel: '资源', count: 2,
    desc: '使用后，获得 1 点蒸汽。',
    flavor: '黑色的矿石，是蒸汽时代跳动的心脏。'
  },
  {
    id: 'gaoyaxiefang', name: '高压泄放', civ: 'ind', kind: 'resource', typeLabel: '资源 · 二选一', count: 2,
    desc: '二选一：① 自己失去 1 点体力，获得 1 点蒸汽；② 消耗 2 点蒸汽，对一名角色造成 1 点伤害（不能被防御牌抵消）。',
    flavor: '压力表指向红线，要么供热，要么伤人。'
  },

  // ------------------------- 汐渊 -------------------------
  {
    id: 'langji', name: '浪击', civ: 'tide', kind: 'attack', typeLabel: '基础 · 攻击', count: 6,
    desc: '视为【杀】，对攻击距离内的一名敌人造成 1 点伤害。涨潮时，可消耗 1 枚汐痕，令此【杀】不能被普通防御响应。',
    flavor: '浪头拍岸，闪避不及。'
  },
  {
    id: 'xizhang', name: '汐障', civ: 'tide', kind: 'defense', typeLabel: '基础 · 防御', count: 5, tideDodge: true,
    desc: '响应【杀】：抵消本次攻击；若当前为退潮（深海），你摸 1 张牌。',
    flavor: '一重汐幕，挡住来势。'
  },
  {
    id: 'yongxi', name: '涌息', civ: 'tide', kind: 'heal', typeLabel: '基础 · 恢复', count: 3,
    desc: '恢复 1 点体力；若当前为涨潮（浪涌），可额外令一名相邻的其他角色恢复 1 点体力。',
    flavor: '潮息涌入，伤口愈合。'
  },
  {
    id: 'anliu', name: '暗流', civ: 'tide', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '选择一名角色，你与其各弃 1 张手牌，然后各摸 1 张；目标可弃 1 张牌取消此牌。',
    flavor: '水面平静，暗流已至。'
  },
  {
    id: 'chaoxun', name: '潮汛', civ: 'tide', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 2,
    desc: '放置在场上。下一轮你的回合开始时触发：全场进入涨潮（浪涌），直到本轮结束。',
    flavor: '潮信有期，月满则来。'
  },
  {
    id: 'luoxi', name: '落汐', civ: 'tide', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 2,
    desc: '放置在场上。下一轮敌方角色的回合结束时触发：该角色弃 1 张手牌；若其手牌不少于 4 张，改为弃 2 张。',
    flavor: '潮落之后，礁石与人都无处躲藏。'
  },
  {
    id: 'sanchaji', name: '三叉戟·破浪', civ: 'tide', kind: 'equip', slot: 'weapon', typeLabel: '装备 · 武器', count: 1,
    desc: '装备后，你计算与其他角色距离 -1；你使用【杀】可以额外指定攻击距离内的一名其他角色，每回合限一次。',
    flavor: '一戟分三浪，同时拍向两个方向。'
  },
  {
    id: 'beilinkai', name: '贝鳞铠', civ: 'tide', kind: 'equip', slot: 'armor', typeLabel: '装备 · 护甲', count: 1,
    desc: '装备后，每回合首次受到伤害时，可弃 1 张牌，令此伤害 -1。',
    flavor: '贝片层叠，映出深海的光。'
  },
  {
    id: 'fanyingzhou', name: '帆影舟', civ: 'tide', kind: 'equip', slot: 'mount', typeLabel: '装备 · 坐骑', count: 1,
    desc: '装备后，你计算与其他角色的距离始终 -1；你的回合结束时，若当前为退潮（深海），摸 1 张牌。',
    flavor: '帆影片片，随潮而行。'
  },
  {
    id: 'yuexiluo', name: '月汐螺', civ: 'tide', kind: 'equip', slot: 'treasure', typeLabel: '装备 · 圣物', count: 1,
    desc: '装备后，你的回合开始时，你可以弃 1 张手牌，切换当前潮汐状态（涨潮↔退潮）。',
    flavor: '螺中藏着月亮的潮声。'
  },
  {
    id: 'dachaohangjiang', name: '大潮横江', civ: 'tide', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '本回合所有角色进入涨潮（浪涌）；本回合所有角色使用【杀】无距离限制。',
    flavor: '大潮横江，天地一色。'
  },
  {
    id: 'haiwulongzhao', name: '海雾笼罩', civ: 'tide', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '直到你的下回合开始，任意角色之间互相计算距离 +1。',
    flavor: '雾起海面，连自己的影子也看不真切。'
  },
  {
    id: 'yuanwo', name: '渊涡', civ: 'tide', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '每名角色随机弃置 1 张手牌。',
    flavor: '海底的旋涡只留下回声。'
  },
  {
    id: 'xihe', name: '汐核', civ: 'tide', kind: 'resource', typeLabel: '资源 · 召唤', count: 2,
    desc: '使用后消耗此牌，召唤 1 个 1 点体力的【汐潮虚影】；当前为退潮（深海）时，改为召唤 2 个 1 点体力的【汐潮虚影】。你召唤的【汐潮虚影】具有嘲讽：敌人攻击时，必须先攻击【汐潮虚影】。',
    flavor: '一枚在深海中发光的潮汐核心。'
  },
  {
    id: 'yuezhichaijing', name: '月之潮晶', civ: 'tide', kind: 'resource', typeLabel: '资源 · 祭祀', count: 2,
    desc: '清除所有玩家的判定区与场上所有延迟计谋。',
    flavor: '月亮与潮水的结晶，能平息所有尚未落下的潮信。'
  },

  // ------------------------- 通用牌（所有完整牌组各 2 张万物不侵 + 2 张别想要了） -------------------------
  {
    id: 'wanwubuqin', name: '万物不侵', civ: 'universal', kind: 'universal', typeLabel: '通用 · 响应', count: 2,
    responseOnly: true, negatesKinds: ['trick', 'event'],
    desc: '当任意角色使用计谋牌或事件牌时，在其结算前打出，抵消该牌的效果。可以被另一张【万物不侵】抵消；连锁中每张反转一次结果。',
    flavor: '万法归一，诸邪不侵。'
  },
  {
    id: 'chuniwuqi', name: '别想要了', civ: 'universal', kind: 'trick', timing: 'instant', typeLabel: '通用 · 计谋', count: 2,
    desc: '选择一名拥有装备的敌人，弃置其装备牌。',
    flavor: '别想了，把装备留下。'
  },

  // ------------------------- 随从 -------------------------
  {
    id: 'mummy', name: '木乃伊', civ: 'eg', kind: 'unit', typeLabel: '随从 · 木乃伊', count: 0, faceExt: 'png',
    desc: '1 点生命，无攻击。可替主人承受 1 点伤害并退场，也可被献祭。',
    flavor: '忠于主人的亡者侍仆。'
  },
  {
  id: 'chaoxuying', name: '汐潮虚影', civ: 'tide', kind: 'unit', typeLabel: '召唤物 · 汐潮虚影', count: 0, hp: 1,
    desc: '1 点生命。持有者回合结束时，每只虚影各选择距离 1 的一名敌方角色造成 1 点伤害。退潮时可由【汐核】召唤两个 1 点体力的虚影。',
    flavor: '从月亮照进海面的那条光里浮出来。'
  },
  {
    id: 'ballista', name: '蒸汽弩炮', civ: 'ind', kind: 'unit', typeLabel: '机械 · 召唤物', count: 0, hp: 2,
    desc: '2 点生命。持有者的回合结束时，对距离 1 内的一名目标造成 1 点伤害；每次开火后自身 -1 点生命。',
    flavor: '齿轮咬合，弩臂蓄势待发。'
  },
  {
    id: 'ironcart', name: '铁甲推车', civ: 'ind', kind: 'unit', typeLabel: '机械 · 召唤物', count: 0, hp: 3,
    desc: '3 点生命。持有者的攻击被抵消时，可弃 1 张牌重新发起攻击；每次攻击结算最多触发 1 次。',
    flavor: '装着铁板的矿车，撞开一切阻碍。'
  },
  {
    id: 'spinner', name: '自动纺纱机', civ: 'ind', kind: 'unit', typeLabel: '机械 · 召唤物', count: 0, hp: 1,
    desc: '1 点生命。持有者的回合开始时，可令自己 -1 点蒸汽、一名角色 +1 点蒸汽，每回合限一次。',
    flavor: '梭子来回穿梭，把蒸汽织成动力。'
  },
  {
    id: 'xuanzu', name: '玄枢阵盘', civ: 'cn', kind: 'unit', typeLabel: '机关 · 阵盘', count: 0, hp: 2,
    shortDesc: '2机括布设·2耐久，可主动替持有者承伤。首次护甲/计谋各+1纹（上限3）→1机括+1纹开阵：锋矢/玄甲/奇门',
    desc: '在出牌阶段消耗 2 点机括布设【玄枢阵盘】，占用 1 个召唤位（场上最多 1 座），拥有 2 点耐久；不能主动攻击，也没有嘲讽。持有者受到伤害时，可以主动令阵盘承受至多等于其当前耐久的伤害；未承受的伤害继续结算，耐久归零时阵盘摧毁。每回合首次获得护甲、首次使用计谋牌时，各获得 1 枚阵纹（最多 3 枚）。出牌阶段可再消耗 1 点机括与 1 枚阵纹开阵（每回合限一次），在锋矢阵（本回合下一张攻击牌伤害 +1、攻击距离 +1）、玄甲阵（获得 1 点护甲；本回合护甲抵消伤害时，对来源反震 1 点）、奇门阵（本回合下一张计谋牌使用时返还 1 点机括）中三选一。',
    flavor: '枢动则阵生，甲坚则锋成。'
  },

  // ------------------------- 可选牌（自定义卡组可用；默认牌组不全部携带） -------------------------
  {
    id: 'tieqichongzhen', name: '铁骑冲锋', civ: 'cn', kind: 'attack', typeLabel: '基础 · 攻击', count: 0, deckable: true, maxCopies: 4,
    desc: '对攻击范围内的一名敌人造成 1 点伤害；若目标没有护甲，你摸 1 张牌。',
    flavor: '铁骑卷尘，枪锋先至。'
  },
  {
    id: 'bazhentu', name: '八阵图', civ: 'cn', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '观看牌堆顶 2 张牌，按任意顺序放回；然后你摸 1 张牌。',
    flavor: '石阵未动，胜负已在掌中。'
  },
  {
    id: 'beipingjunling', name: '北平军令', civ: 'cn', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true, maxCopies: 2,
    desc: '所有古华夏角色各摸 1 张牌；若你已受伤，你获得 1 枚机括。',
    flavor: '军令一出，燕山皆应。'
  },
  {
    id: 'wangzhezhisheng', name: '亡者之秤', civ: 'eg', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '选择一名其他角色：其失去 1 点体力，或弃置 1 张手牌（没有手牌时只能失去体力）。',
    flavor: '心脏与羽毛，只取轻的一端。'
  },
  {
    id: 'falaozhaoling', name: '法老诏令', civ: 'eg', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true, maxCopies: 2,
    desc: '所有古埃及角色各摸 1 张牌；若你拥有木乃伊，你获得 1 点祭祀值。',
    flavor: '尼罗河的水，记住法老的每一道声音。'
  },
  {
    id: 'yueshenyushi', name: '月神谕示', civ: 'eg', kind: 'resource', typeLabel: '资源', count: 0, deckable: true, maxCopies: 4,
    desc: '获得 1 点祭祀值并摸 1 张牌。',
    flavor: '月光落下来，写成一行无人读懂的字。'
  },
  {
    id: 'zhengqitiaosu', name: '蒸汽调律', civ: 'ind', kind: 'resource', typeLabel: '资源', count: 0, deckable: true, maxCopies: 4,
    desc: '获得 1 点蒸汽并摸 1 张牌。',
    flavor: '阀门轻转，压力恰好。'
  },
  {
    id: 'liushuizuoye', name: '流水作业', civ: 'ind', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true, maxCopies: 2,
    desc: '所有工业角色各获得 1 点蒸汽；若其拥有机械造物，其摸 1 张牌。',
    flavor: '一个人只做一件事，于是所有人都更快。'
  },
  {
    id: 'guidaotujin', name: '轨道突进', civ: 'ind', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 4,
    desc: '直到你的下回合开始，你的攻击距离 +1；你摸 1 张牌。',
    flavor: '铁轨无限延伸，下一站就是战场。'
  },
  {
    id: 'chaoxigongming', name: '潮汐共鸣', civ: 'tide', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true, maxCopies: 2,
    desc: '本回合所有角色进入退潮（深海）；你摸 1 张牌。',
    flavor: '海把声音还给了每一个听见它的人。'
  },
  {
    id: 'jiaoshibaolei', name: '礁石壁垒', civ: 'tide', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true, maxCopies: 2,
    desc: '所有汐渊角色各获得 1 点护甲；若当前为退潮（深海），你摸 1 张牌。',
    flavor: '浪可以打碎船，却打不碎礁。'
  },
  {
    id: 'jinggehuiqi', name: '鲸歌回响', civ: 'tide', kind: 'resource', typeLabel: '资源', count: 0, deckable: true, maxCopies: 4,
    desc: '获得 1 点潮晶并摸 1 张牌。',
    flavor: '歌声穿过整片海，落到潮晶里。'
  },

  // ------------------------- 巡刻者（刻痕与封时 / 流时） -------------------------
  {
    id: 'shici', name: '时刺', civ: 'chrono', kind: 'attack', typeLabel: '基础 · 攻击', count: 5,
    desc: '基础伤害 1 点；本牌每有 1 层刻痕伤害 +1，最高 +1。本局每打出一次，此牌 +1 层刻痕（上限 3）；满 3 层打出后额外造成 1 点伤害。',
    flavor: '以刻锥撕开裂隙，让时间在伤口上停顿。'
  },
  {
    id: 'shizhi', name: '时滞', civ: 'chrono', kind: 'defense', typeLabel: '基础 · 防御', count: 4,
    desc: '抵消一次基础牌带来的伤害。本局每打出一次，该牌上 +1 刻痕（上限 3）。',
    flavor: '时间停滞的一瞬，足以挡下锋芒。'
  },
  {
    id: 'shiyu', name: '时愈', civ: 'chrono', kind: 'heal', typeLabel: '基础 · 恢复', count: 3,
    desc: '出牌阶段：你回复 1 点体力。本局每打出一次【时愈】，其上 +1 刻痕（上限 3）。',
    flavor: '抚平自身被时间扰动留下的创口。'
  },
  {
    id: 'shixi', name: '时息', civ: 'chrono', kind: 'basic', typeLabel: '基础', count: 4,
    desc: '出牌阶段：选择你的一张牌，使其获得 1 层刻痕。',
    flavor: '安静感受时墟流动，轻轻留下一道浅淡刻痕。'
  },
  {
    id: 'liexiyin', name: '裂隙引', civ: 'chrono', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '出牌阶段：选择一名角色，令其手牌中一张牌获得 2 层刻痕。',
    flavor: '引动时间缝隙，在卡牌上快速刻印。'
  },
  {
    id: 'chijuan', name: '迟镌', civ: 'chrono', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 2,
    desc: '放置于你的判定区；你的下一回合开始时进行判定：若为黑色，你所有手牌各获得 1 层刻痕；若为红色，则无效果。',
    flavor: '刻痕不会立刻显现，在时间流转中缓缓成型。'
  },
  {
    id: 'shizhuan', name: '时转', civ: 'chrono', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    desc: '出牌阶段：将一名角色手牌上任意一张牌的刻痕转移到另一张手牌上。',
    flavor: '移动时间刻印，把积蓄的力量换至别处。'
  },
  {
    id: 'kezhui', name: '刻锥', civ: 'chrono', kind: 'equip', slot: 'weapon', typeLabel: '装备 · 武器', count: 1,
    desc: '每回合首次打出带刻痕的牌时，额外 +1 层。',
    flavor: '巡刻者最核心的工具，镌刻一切时间纹路。'
  },
  {
    id: 'xuwendoupeng', name: '墟纹斗篷', civ: 'chrono', kind: 'equip', slot: 'armor', typeLabel: '装备 · 护甲', count: 1,
    desc: '装备后，当你受到伤害时，可以弃 1 张手牌，令此伤害 -1；若弃置的牌带有刻痕，你获得等量临时护盾。',
    flavor: '时间残片的纹路覆在肩上，替穿戴者挡下侵蚀。'
  },
  {
    id: 'shifa', name: '时筏', civ: 'chrono', kind: 'equip', slot: 'mount', typeLabel: '装备 · 坐骑', count: 1,
    desc: '装备后，你计算与其他角色距离始终 -1；回合结束时，若当前为【流时】，你摸 1 张牌。',
    flavor: '漂浮在时间碎片之上，自在穿梭残墟。'
  },
  {
    id: 'jingshijing', name: '静时晶', civ: 'chrono', kind: 'equip', slot: 'treasure', typeLabel: '装备 · 圣物', count: 1,
    desc: '装备后，你的回合开始时，你可以弃置 1 张牌（手牌或装备），切换全场【封时】与【流时】状态。',
    flavor: '一枚封存时间本源的晶体，执掌时序更迭。'
  },
  {
    id: 'shichaoyong', name: '时潮涌', civ: 'chrono', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '立即切换为【流时】，直到下一轮结束；所有角色打出牌获得刻痕时额外 +1。',
    flavor: '时间洪流奔涌，万物刻印的速度加快。'
  },
  {
    id: 'wangguning', name: '万古凝', civ: 'chrono', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '立即切换为【封时】，直到下一轮结束；所有角色受到的伤害 -1。',
    flavor: '整片时墟归于沉寂，攻击的力量被压制。'
  },
  {
    id: 'canpianfenluo', name: '残片纷落', civ: 'chrono', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    desc: '所有角色各摸 1 张牌，然后各自选择一张手牌获得 1 层刻痕。',
    flavor: '破碎的时间碎片漫天飘落，所有人都得到机遇。'
  },
  {
    id: 'kehengongzhen', name: '刻痕共振', civ: 'chrono', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true,
    desc: '每名角色将自己手牌上刻痕最多的一张牌，额外 +1 刻痕。',
    flavor: '无数刻印互相呼应，共鸣放大积蓄的力量。'
  },
  {
    id: 'xuhe', name: '墟核', civ: 'chrono', kind: 'resource', typeLabel: '资源 · 召唤', count: 1,
    desc: '出牌阶段消耗：召唤一名【时墟虚影】；虚影可以替你承受一次伤害。',
    flavor: '时墟本源凝结而成的核心，唤出时间的虚影。'
  },
  {
    id: 'gukeshi', name: '古刻石', civ: 'chrono', kind: 'resource', typeLabel: '资源', count: 1,
    desc: '使一张手牌获得 2 层刻痕。',
    flavor: '承载远古刻印的石块，蕴含厚重的时间力量。'
  },
  {
    id: 'shijihui', name: '时祭徽', civ: 'chrono', kind: 'resource', typeLabel: '资源 · 爆发', count: 0, deckable: true,
    desc: '每回合首次打出带刻痕的牌时额外 +1 层。',
    flavor: '献祭全部积攒的刻印，引爆毁灭性的时间冲击。'
  },
  {
    id: 'shixuxuying', name: '时墟虚影', civ: 'chrono', kind: 'unit', typeLabel: '召唤物 · 时墟虚影', count: 0, hp: 1,
    desc: '1 点生命。持有者受到伤害时，可以令其承受本次伤害并退场；自身不能攻击。',
    flavor: '时墟本源投下的一道影子，替持有者挡在时间之前。'
  },

  // ------------------------- 新增可选计谋牌（1.28.0） -------------------------
  {
    id: 'shengdongjixi', name: '声东击西', civ: 'cn', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '出牌阶段，该攻击牌可额外指定一名目标；额外目标可以弃 1 张手牌令此次攻击对其无效。',
    flavor: '鼓声在东，刀锋在西。'
  },
  {
    id: 'fanjianji', name: '反间计', civ: 'cn', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '选择两名角色各自二选一：把 1 张手牌交给对方，或受到 1 点伤害。',
    flavor: '一封假书，胜过三千甲士。'
  },
  {
    id: 'shiguanchenmian', name: '石棺沉眠', civ: 'eg', kind: 'trick', timing: 'delayed', typeLabel: '计谋 · 延迟', count: 0, deckable: true, maxCopies: 2,
    desc: '出牌阶段，弃置一张牌，并将此牌放置在一名角色的判定区；该角色下个回合摸牌阶段少摸 2 张牌。',
    flavor: '睡吧，梦里也有人在称你的心。'
  },
  {
    id: 'wangzhexingjun', name: '亡者行军', civ: 'eg', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '献祭 1 个木乃伊，立即召唤 2 个木乃伊；若你场上没有可献祭的单位，则改为消耗 2 点祭祀值，召唤 1 个木乃伊。',
    flavor: '尼罗河西岸的沙下，从不缺应征者。'
  },
  {
    id: 'liushuixian', name: '流水线', civ: 'ind', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '你的下个回合开始时结算：你每有 1 个召唤物，摸 1 张牌（最多 2 张）；若你没有召唤物，改为获得 1 点蒸汽并摸 1 张牌。',
    flavor: '机器不停，原料自己会走上来。'
  },
  {
    id: 'meiyanbiri', name: '煤烟蔽日', civ: 'ind', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '直到你的下个回合开始：敌方角色不能召唤新单位。',
    flavor: '天是亮的，可谁也看不见太阳。'
  },
  {
    id: 'shenyuanhuixiang', name: '深渊回响', civ: 'tide', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 持续', count: 0, deckable: true, maxCopies: 2,
    desc: '选择一名角色，该角色回合开始时须二选一：弃 1 张手牌，或受到 1 点伤害。若你当前处于退潮，此牌额外延长一轮，且不能被弃置。',
    flavor: '海底有东西在叫它的名字。'
  },
  {
    id: 'qianchao', name: '潜潮', civ: 'tide', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 响应', count: 0, deckable: true, maxCopies: 2,
    responseOnly: true,
    desc: '抵消攻击时，可将这次攻击反弹给攻击者：攻击者二选一，若选择弃 1 张手牌则无事，否则受到 1 点伤害；若当前为退潮，你额外摸 1 张牌。',
    flavor: '看不见的水面，才最会吃人。'
  },
  {
    id: 'kehenboli', name: '刻痕剥离', civ: 'chrono', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '选择一张牌，移除该牌上全部刻痕，每移除 2 层你摸 1 张牌（向下取整）。',
    flavor: '把多余的年轮削下去，木头才轻。'
  },
  {
    id: 'jingzhilaolong', name: '静滞牢笼', civ: 'chrono', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '选择一名玩家，该角色下个出牌阶段最多使用 3 张牌；若当前为【封时】，则最多使用 2 张。',
    flavor: '钟停在半空，他的手也停在半空。'
  },
  {
    id: 'qingxinling', name: '清心令', civ: 'cn', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '消耗 1 点机括；自己判定区有延时计谋时可用：弃置其中 1 张延时计谋，使其不结算。',
    flavor: '心清则令行，尘障自散。'
  },
  {
    id: 'jingzuixiang', name: '净罪香', civ: 'eg', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '消耗 1 点祭祀值；选择一名有负面状态的角色（可自己或队友），移除其 1 个负面状态。',
    flavor: '香烟上达，罪痕俱消。'
  },
  {
    id: 'fangqimen', name: '放汽门', civ: 'ind', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '消耗 1 点蒸汽；自己受到封锁时可用：取消该封锁效果并弃掉来源牌。',
    flavor: '先放掉这口气，再从炉火里争回节奏。'
  },
  {
    id: 'tuichaoqingsha', name: '退潮清沙', civ: 'tide', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '消耗 1 枚汐痕；自己判定区或身上有负面状态时可用：移除其中 1 个；若来自延时牌，一并弃掉该牌。',
    flavor: '潮退之后，砂上的尘障也该散了。'
  },
  {
    id: 'huike', name: '回刻', civ: 'chrono', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true, maxCopies: 2,
    desc: '弃置 1 张带刻痕的手牌；自己有技能被封、牌类被禁或出牌阶段被限时可用：取消其中 1 个封印效果并弃掉来源牌。',
    flavor: '把走偏的一刻，刻回原来的位置。'
  },
  {
    id: 'shengtuo', name: '圣驼坐骑', civ: 'eg', kind: 'equip', slot: 'mount', typeLabel: '装备 · 坐骑', count: 1,
    desc: '你使用攻击牌时，可弃置 1 张牌，并额外选择 1 个目标。',
    flavor: '沙海驼铃，圣翼随行。'
  },

  // ------------------------- 余烬国度 -------------------------
  {
    id: 'luxinguozai', name: '炉心过载', civ: 'ember', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    shortDesc: '本回合获得余烬+1，余烬上限变为5。',
    desc: '本回合你获得的余烬 + 1，本回合你的余烬上限变为 5 枚。',
    flavor: '锅炉轰鸣，烈焰翻涌，本回合的每一寸火力，都将化为焚尽一切的洪流。'
  },
  {
    id: 'huozhongzhishi', name: '火中之誓', civ: 'ember', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true,
    shortDesc: '焚烧2张手牌；本局最大体力+1；每局1次',
    desc: '焚烧 2 张手牌，本局游戏内你的最大体力 + 1，每局游戏限 1 次。',
    flavor: '燃尽三张手牌，换我一世炉心，此誓既立，生死不渝。'
  },
  {
    id: 'huijinlangchao', name: '灰烬浪潮', civ: 'ember', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    shortDesc: '敌方全体1点火伤；已焚≥5张时改为全体其他2点火伤',
    desc: '对所有敌方角色造成1点火焰伤害；若你本局已焚烧≥5 张牌，改为对所有其他角色造成 2 点火焰伤害。',
    flavor: '灰烬成浪，烈火成潮，所过之处，寸草不生。'
  },
  {
    id: 'xinhuopuzhao', name: '薪火普照', civ: 'ember', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true,
    shortDesc: '本回合每焚1张手牌：可对其他角色造成1点火伤或给1点护盾（至多2次）',
    desc: '本回合内，你每焚烧 1 张手牌，可选择一项：1. 对除自己外的一名角色造成 1 点火焰伤害；2. 给除自己外的一名角色添加 1 点护盾。本回合最多触发2次。',
    flavor: '薪火之光，既焚敌寇，亦护同袍，明暗之间，皆是我意。'
  },
  {
    id: 'morifenge', name: '末日焚歌', civ: 'ember', kind: 'event', typeLabel: '事件 · 全局', count: 1,
    shortDesc: '每回合首次焚牌，对全体其他角色1点火伤；累计≥10后每次焚牌均触发',
    desc: '本局游戏内，你每回合首次焚烧牌时，额外对所有其他角色造成 1 点火焰伤害；当你本局累计焚烧≥10 张牌时，改为每回合焚烧牌时都触发 1 点范围伤害。',
    flavor: '焚歌一响，万物皆烬，无人生还，唯我独存。'
  },
  {
    id: 'huozhongzhishi2', name: '火中之誓', civ: 'ember', kind: 'event', typeLabel: '事件 · 全局', count: 0, deckable: true,
    shortDesc: '本局你焚烧的第1张牌额外获得1余烬',
    desc: '本局你焚烧的第1张牌额外获得1余烬',
    flavor: '第一缕薪火，便是我焚尽一切的开端。'
  },
  {
    id: 'quxin', name: '取薪', civ: 'ember', kind: 'resource', typeLabel: '资源 · 余烬', count: 1,
    shortDesc: '摸1张牌。',
    desc: '摸1张牌。',
    flavor: '于灰烬中拾取薪柴，方能续上这焚天之火。'
  },
  {
    id: 'huijinjiansuo', name: '灰烬检索', civ: 'ember', kind: 'resource', typeLabel: '资源 · 余烬', count: 0, deckable: true,
    shortDesc: '从烬墟取回1张牌加入手牌。',
    desc: '从烬墟取回1张牌加入手牌。',
    flavor: '烬墟之中，无废牌可言，每一张都将重燃战火。'
  },
  {
    id: 'xinhubuji', name: '薪火补给', civ: 'ember', kind: 'resource', typeLabel: '资源 · 余烬', count: 0, deckable: true,
    shortDesc: '摸2张牌，焚烧其中1张。',
    desc: '摸2张牌，选择其一焚烧。',
    flavor: '摸牌择一焚，一得一失之间，火势已成。'
  },
  {
    id: 'yujinhuishou', name: '余烬回收', civ: 'ember', kind: 'resource', typeLabel: '资源 · 余烬', count: 2,
    shortDesc: '获得2枚余烬。',
    desc: '获得2枚余烬。',
    flavor: '余烬未散，火力犹存，收之入掌，以待燎原。'
  },
  {
    id: 'jinren', name: '烬刃', civ: 'ember', kind: 'attack', typeLabel: '基础 · 攻击', count: 4,
    shortDesc: '1点伤害；本回合每焚烧1张牌伤害+1（最多+2）',
    desc: '造成1点伤害；本回合你每焚烧过1张牌，伤害+1（最多+2）。',
    flavor: '刀身燃烬，刃带星火，每一次挥砍，都带着焚尽一切的决意。'
  },
  {
    id: 'xinhuozhan', name: '薪火斩', civ: 'ember', kind: 'attack', typeLabel: '基础 · 攻击', count: 4,
    shortDesc: '1点伤害；可耗2余烬：伤害+1且本回合攻击距离+2',
    desc: '造成1点伤害；消耗2余烬：额外造成1点伤害，本回合你的攻击距离+2。',
    flavor: '薪火附于刃上，一斩断山河，再斩焚万物。'
  },
  {
    id: 'fenhuochanshen', name: '焚火缠身', civ: 'ember', kind: 'attack', typeLabel: '基础 · 攻击', count: 0, deckable: true,
    shortDesc: '1点伤害；可耗1余烬：目标下两回合各受1点伤害，可弃牌解除',
    desc: '造成1点伤害；消耗1余烬：选择一名玩家，下两回合每回合扣除1滴血，可以提前弃之1张牌取消该效果',
    flavor: '火焰缠上敌身，如附骨之疽，生生不息，燃尽神魂。'
  },
  {
    id: 'jindun', name: '烬盾', civ: 'ember', kind: 'defense', typeLabel: '基础 · 防御', count: 4,
    shortDesc: '获得2点护盾；若本回合焚烧过牌，护盾+1',
    desc: '获得2点护盾；若本回合你焚烧过牌，护盾+1。',
    flavor: '以灰烬为盾，以余温为甲，火不能焚，伤不能侵。'
  },
  {
    id: 'bihuojue', name: '避火诀', civ: 'ember', kind: 'defense', typeLabel: '基础 · 防御', count: 0, deckable: true,
    shortDesc: '抵消1次伤害；若本回合焚过牌，可弃1张牌对来源造成1点火伤',
    desc: '抵消一次伤害。若你本回合焚烧过牌，可弃置 1 张牌，对伤害来源造成 1 点火焰伤害。',
    flavor: '身如游火，避其锋芒，反手一击，火上浇油。'
  },
  {
    id: 'sihuifuyan', name: '死灰复燃', civ: 'ember', kind: 'defense', typeLabel: '基础 · 防御', count: 0, deckable: true,
    shortDesc: '抵消1次伤害；濒死时可焚2张牌，回至2点体力',
    desc: '抵消一次伤害。濒死时，焚烧2张牌，回至2体力。',
    flavor: '濒死之际，燃尽残牌，死灰亦能复燃，绝境亦能逢生。'
  },
  {
    id: 'fenxinzhiren', name: '焚薪之刃', civ: 'ember', kind: 'equip', slot: 'weapon', typeLabel: '装备 · 武器', count: 1,
    shortDesc: '焚牌后下一张伤害牌+1（每回合仅限1次）',
    desc: '你焚烧牌后，本回合下一张造成伤害的牌伤害+1，每回合仅限1次',
    flavor: '此刃以薪火为材，每一次焚烧，都将让它更锋利一分。'
  },
  {
    id: 'yuwenhufu', name: '余温护符', civ: 'ember', kind: 'equip', slot: 'armor', typeLabel: '装备 · 护甲', count: 1,
    shortDesc: '每回合首次获得护盾时，额外获得1点护盾',
    desc: '你每回合第一次获得护盾时，额外获得1点护盾。',
    flavor: '炉中余温，凝为护符，护我周身，免我所伤。'
  },
  {
    id: 'jinguzhanma', name: '烬骨战马', civ: 'ember', kind: 'equip', slot: 'mount', typeLabel: '装备 · 坐骑', count: 1,
    shortDesc: '攻击距离+1；焚牌后本回合攻击距离额外+1',
    desc: '你的攻击距离+1；你焚烧牌后，本回合攻击距离额外+1。',
    flavor: '以烬骨为马，踏火而行，距离于我，皆为一步之遥。'
  },
  {
    id: 'jinherongqi', name: '烬核容器', civ: 'ember', kind: 'equip', slot: 'treasure', typeLabel: '装备 · 圣器', count: 1,
    shortDesc: '每回合首次焚牌时，可选择一名角色1火伤；你回复1点体力（累计≥6再+1）',
    desc: '你每回合第一次焚烧牌时，可选择一名角色造成 1 点火焰伤害，然后你回复 1 点体力；你本局累计焚烧≥6 张牌时，该效果不变，仅额外回复 1 点体力。',
    flavor: '此鼎纳尽世间余烬，每一缕火力，都将为我所用。'
  },
  {
    id: 'zonghuo', name: '纵火', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    shortDesc: '焚烧1张手牌，获得1余烬。',
    desc: '焚烧1张手牌，获得1余烬。',
    flavor: '随手一掷，火苗便起，一张手牌，便是燎原之始。'
  },
  {
    id: 'fenji', name: '焚祭', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    shortDesc: '焚烧2张手牌，获得3余烬，摸1张牌。',
    desc: '焚烧2张手牌，获得3余烬，摸1张牌。',
    flavor: '以双牌为祭，换火力与先机，祭祀既成，火势便不可挡。'
  },
  {
    id: 'huoshimanyan', name: '火势蔓延', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 2,
    shortDesc: '敌方全体1点火伤；每有1余烬伤害+1（最多+2）',
    desc: '对所有敌方角色造成1点火焰伤害；你每有1枚余烬，伤害+1（最多+2）。',
    flavor: '火星四溅，火势蔓延，余烬所至，皆为焦土。'
  },
  {
    id: 'huijinjiansuo2', name: '灰烬检索', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true,
    shortDesc: '从自己的烬墟取回1张牌加入手牌。',
    desc: '从你的烬墟中选择1张牌，加入手牌。',
    flavor: '烬墟之中，寻回旧牌，让它重燃战火，再赴焚敌之约。'
  },
  {
    id: 'chongran', name: '重燃', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true,
    shortDesc: '消耗1余烬，取回1张已结算的计谋牌',
    desc: '消耗1余烬，将1张已结算的计谋牌放回手牌。',
    flavor: '余烬未冷，火可重燃，已结的计谋，亦可再启锋芒。'
  },
  {
    id: 'fenjinzhishi', name: '焚尽之时', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true,
    shortDesc: '耗尽余烬：一名角色受等量伤害（上限3），击杀回复3点体力',
    desc: '消耗全部余烬，对一名角色造成等同于余烬数量的伤害，上限为3，若该角色被击杀，你回复3点体力。',
    flavor: '燃尽所有余烬，换这致命一击，若能斩敌，我亦能重获新生。'
  },
  {
    id: 'jinxubaoran', name: '烬墟爆燃', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true,
    shortDesc: '耗3余烬：随机抽烬墟1张，攻击牌2火伤，其他牌1火伤；每回合1次',
    desc: '消耗 3 枚余烬，从烬墟中随机抽取 1 张牌，对 1 名角色造成等同于该牌类型数量的火焰伤害；攻击牌造成 2 点，其他牌造成 1 点。每回合限 1 次',
    flavor: '被焚去的牌并非消失，而是化作爆燃的燃料。'
  },
  {
    id: 'yujinfenshen', name: '余烬焚身', civ: 'ember', kind: 'trick', timing: 'instant', typeLabel: '计谋 · 即时', count: 0, deckable: true,
    shortDesc: '耗3余烬：对一名角色造成2点火焰伤害；护盾先抵扣',
    desc: '消耗 3 枚余烬，对 1 名角色造成 2 点火焰伤害；若该角色有护盾，先扣除护盾，剩余伤害继续结算。',
    flavor: '灰烬附着于躯体，让火焰在伤口中继续燃烧。'
  },
  {
    id: 'fenshenliaoyu', name: '焚身疗愈', civ: 'ember', kind: 'heal', typeLabel: '基础 · 恢复', count: 3,
    shortDesc: '可焚1张手牌回复1点体力；本局已焚≥3张时改为回复2点',
    desc: '你可以焚烧 1 张手牌，然后回复 1 点体力；若你本局已焚烧的牌数≥3，改为回复 2 点体力。',
    flavor: '以自身为薪，燃尽伤痛，换得一线生机，一缕温存。'
  },
  {
    id: 'yuwenhuichun', name: '余温回春', civ: 'ember', kind: 'heal', typeLabel: '基础 · 恢复', count: 0, deckable: true,
    shortDesc: '耗2余烬：回1点体力并摸1张；有≥3层烬火则额外回复1点',
    desc: '消耗 2 枚余烬，回复 1 点体力并摸 1 张牌；若你已获得≥3 层【烬火】，额外回复 1 点体力。',
    flavor: '炉中余温未散，足以暖尽寒伤，重燃斗志，再赴战场。'
  },
  {
    id: 'jinwei', name: '烬卫', civ: 'ember', kind: 'resource', typeLabel: '资源 · 余烬', count: 0, deckable: true,
    shortDesc: '耗3余烬：召唤2体力烬卫；每回合可替主人承伤1点',
    desc: '消耗 3 枚余烬，召唤 1 个「烬卫」，血量为2，当你受到伤害时，烬卫可替你承受 1 点伤害；每回合限 1 次。',
    flavor: '灰烬凝成壁垒，替主人挡住来袭的烈焰'
  }
];

for (const c of CARDS) {
  c.img = `/assets/cards/${c.id}.png`;
}

// 图鉴与接口统一按文明 + 卡牌类型稳定排序；通用牌置后，随从放在同文明末尾。
CARDS.sort((a, b) => {
  const civRank = (c) => c.civ === 'universal' ? CIV_ORDER.length : (CIV_ORDER.includes(c.civ) ? CIV_ORDER.indexOf(c.civ) : CIV_ORDER.length + 1);
  const kindRank = (c) => {
    const i = CARD_KIND_ORDER.indexOf(c.kind);
    return i < 0 ? CARD_KIND_ORDER.length : i;
  };
  return (civRank(a) - civRank(b)) || (kindRank(a) - kindRank(b));
});

const SUMMONS = {
  ballista: {
    id: 'ballista', cardId: 'ballista', name: '蒸汽弩炮', hp: 2, maxHp: 2,
    img: '/assets/cards/ballista.png', tokenImg: '/assets/ind/ballista.svg',
    fxName: '膛火轰鸣', fxSelect: '弩炮蓄能',
    desc: '回合结束时，对攻击范围内的一名目标造成 1 点伤害。'
  },
  ironcart: {
    id: 'ironcart', cardId: 'ironcart', name: '铁甲推车', hp: 3, maxHp: 3,
    img: '/assets/cards/ironcart.png', tokenImg: '/assets/ind/ironcart.svg',
    fxName: '铁骑冲阵', fxSelect: '铁甲蓄势',
    desc: '你的攻击被抵消时，可以弃 1 张手牌，重新发起本次攻击。'
  },
  spinner: {
    id: 'spinner', cardId: 'spinner', name: '自动纺纱机', hp: 1, maxHp: 1,
    img: '/assets/cards/spinner.png', tokenImg: '/assets/ind/spinner.svg',
    fxName: '蒸汽馈赠', fxSelect: '纺机嗡鸣',
    desc: '你的回合开始时，将 1 点蒸汽交给任意一名角色。'
  },
  tidewraith: {
    id: 'tidewraith', cardId: 'chaoxuying', name: '汐潮虚影', hp: 1, maxHp: 1,
    img: '/assets/cards/chaoxuying.png', tokenImg: '/assets/tide/wraith.png',
    fxName: '海渊龙息', fxSelect: '潮汐共鸣',
    desc: '持有者回合结束时，每只汐潮虚影各选择距离 1 的一名敌方角色造成 1 点伤害；面对多名敌人时由持有者选择目标。'
  },
  timewraith: {
    id: 'timewraith', cardId: 'shixuxuying', name: '时墟虚影', hp: 1, maxHp: 1,
    img: '/assets/cards/shixuxuying.png', tokenImg: '/assets/chrono/timewraith.png',
    fxName: '时墟庇护', fxSelect: '时隙回响',
    desc: '1 点生命。持有者受到伤害时，可以令其承受本次伤害并退场；自身不能攻击。'
  },
  xuanzu: {
    id: 'xuanzu', cardId: 'xuanzu', name: '玄枢阵盘', hp: 2, maxHp: 2,
    img: '/assets/cards/xuanzu.png', tokenImg: '/assets/cn/xuanzu.svg',
    fxName: '玄枢开阵', fxSelect: '玄枢共鸣',
    desc: '2 点耐久，不能主动攻击。持有者受到伤害时，可以主动令玄枢阵盘承受至多等于其当前耐久的伤害，剩余伤害继续结算；耐久归零时阵盘摧毁。你每回合首次获得护甲、首次使用计谋牌时，各获得 1 枚阵纹（最多 3 枚）。古华夏可在出牌阶段消耗 1 机括 + 1 阵纹开阵（每回合一次）。'
  },
  jinwei: {
    id: 'jinwei', cardId: 'jinwei', name: '烬卫', hp: 2, maxHp: 2,
    img: '/assets/cards/jinwei.png', tokenImg: '/assets/ember/jinwei.png',
    fxName: '烬卫护主', fxSelect: '烬火壁垒',
    desc: '2 点生命。当你受到伤害时，可以令一个烬卫替你承受 1 点伤害，每回合限 1 次；自身不能主动攻击。'
  }
};

const HEROES = [
  {
    id: 'zhudi', name: '朱棣', civ: 'cn', hp: 5, title: '永乐大帝', position: '控场 / 辅助',
    img: '/assets/heroes/zhudi.png', avatar: '/assets/avatars/zhudi.png',
    quote: '山河为局，诸文明皆是棋子。',
    skills: [
      { id: 'diaobing', name: '调兵', type: 'active', desc: '出牌阶段限一次：将 1 张手牌交给一名其他角色，然后其可以立即使用 1 张攻击牌。' },
      { id: 'hewei', name: '合围', type: 'passive', desc: '你计算与异文明角色的攻击距离时 -1（至少为 1）。' },
      { id: 'dujun', name: '督军', type: 'active', desc: '出牌阶段限一次：失去 1 点体力，令一名其他角色立即使用 1 张攻击牌。' }
    ]
  },
  {
    id: 'machao', name: '马超', civ: 'cn', hp: 4, title: '锦衣马超', position: '爆发 / 突击',
    img: '/assets/heroes/machao.png', avatar: '/assets/avatars/machao.png',
    quote: '铁骑所至，阵线自溃。',
    skills: [
      { id: 'tieqi', name: '铁骑', type: 'passive', desc: '你每回合使用的第一张攻击牌伤害 +1。' },
      { id: 'duoqi', name: '夺旗', type: 'triggered', desc: '每回合限一次：你对一名目标造成伤害后，摸 1 张牌。' },
      { id: 'chongzhen', name: '冲阵', type: 'active', desc: '出牌阶段限一次：消耗 1 枚机括，本回合你的攻击距离 +2。' }
    ]
  },
  {
    id: 'wolong', name: '卧龙', civ: 'cn', hp: 4, title: '卧龙先生', position: '控场 / 运营',
    img: '/assets/heroes/wolong.png', avatar: '/assets/avatars/wolong.png',
    quote: '观星借势，一计可抵千军。',
    skills: [
      { id: 'guanxing', name: '观星', type: 'triggered', desc: '你的回合开始时，观看牌堆顶 2 张牌并二选一：获得其中 1 张，另一张置于牌堆底。' },
      { id: 'jieshi', name: '借势', type: 'triggered', desc: '当你自己使用计谋牌时，可消耗 1 机括，令其结算两次，每回合仅一次。' },
      { id: 'buzhen', name: '布阵', type: 'active', desc: '出牌阶段限一次：弃 1 张手牌，令一名角色防御距离 +1 且摸 1 张牌，持续到你的下回合开始。' }
    ]
  },
  {
    id: 'anubis', name: '阿努比斯', civ: 'eg', hp: 4, title: '冥界引路人', position: '均衡 / 运营',
    img: '/assets/heroes/anubis.png', avatar: '/assets/avatars/anubis.png',
    quote: '心脏与羽毛，在此称量。',
    skills: [
      { id: 'hengcheng', name: '衡秤', type: 'triggered', desc: '每回合首次获得祭祀值时，可令一名角色本回合受到伤害 +1 或 -1（每回合一次）。' },
      { id: 'mingyin', name: '冥引', type: 'active', desc: '出牌阶段限一次：消耗 2 点祭祀值召唤 1 个侍仆；或献祭 1 个侍仆，摸 1 张牌。' }
    ]
  },
  {
    id: 'ramesses', name: '法老拉美西斯', civ: 'eg', hp: 5, title: '尼罗河的法老', position: '资源 / 后期',
    img: '/assets/heroes/ramesses.png', avatar: '/assets/avatars/ramesses.png',
    quote: '尼罗河养育了王朝，也养育了不朽。',
    skills: [
      { id: 'shengyi', name: '圣仪', type: 'passive', desc: '每回合首次使用资源牌或恢复牌时，额外获得 1 点祭祀值，并摸 1 张牌。' },
      { id: 'nile', name: '尼罗统御', type: 'active', desc: '出牌阶段限一次：消耗 3 点祭祀值，召唤 2 个木乃伊（仍受最多 2 个的上限限制）。' }
    ]
  },
  {
    id: 'thoth', name: '月神托特', civ: 'eg', hp: 4, title: '月与智慧之神', position: '辅助 / 解控',
    img: '/assets/heroes/thoth.png', avatar: '/assets/avatars/thoth.png',
    quote: '月轮记录一切，也抹去不该留存的诅咒。',
    skills: [
      { id: 'luling', name: '录灵', type: 'passive', desc: '若你有木乃伊，你的摸牌阶段额外摸 1 张牌。' },
      { id: 'jingsi', name: '净祀', type: 'active', desc: '出牌阶段限一次：消耗 1 点祭祀值，移除一名角色身上的所有负面效果（延迟计谋与减益状态）。' }
    ]
  },
  {
    id: 'watt', name: '瓦特', civ: 'ind', hp: 4, title: '动力改良师', position: '资源 / 控场',
    img: '/assets/heroes/watt.png', avatar: '/assets/avatars/watt.png',
    quote: '让每一缕蒸汽都更有效率。',
    skills: [
      { id: 'diaosu', name: '调速器', type: 'passive', desc: '你的蒸汽上限变为 4；每回合首次获得蒸汽时，额外获得 1 点。' },
      { id: 'chongzhi', name: '重制', type: 'active', desc: '出牌阶段限一次：消耗 1 点蒸汽，将一张已经结算完毕的计谋牌从弃牌堆放回手牌。' }
    ]
  },
  {
    id: 'akmonte', name: '阿克蒙特', civ: 'ind', hp: 4, title: '工厂建立者', position: '生产 / 辅助',
    img: '/assets/heroes/akmonte.png', avatar: '/assets/avatars/akmonte.png',
    quote: '把每个人的双手，接上同一条流水线。',
    skills: [
      { id: 'liushuixian', name: '流水线', type: 'passive', desc: '你打出基础牌后，立刻摸 1 张牌，每回合最多 2 次。' },
      { id: 'gugong', name: '雇工调度', type: 'active', desc: '出牌阶段限一次：消耗 1 点蒸汽，将 1 张手牌交给一名角色，并选择一个角色；然后其可以立即使用 1 张攻击牌并打击选择的玩家。' }
    ]
  },
  {
    id: 'stephenson', name: '斯蒂芬森', civ: 'ind', hp: 4, title: '铁路先驱', position: '突击 / 距离',
    img: '/assets/heroes/stephenson.png', avatar: '/assets/avatars/stephenson.png',
    quote: '铁轨铺到哪里，时代就延伸到哪里。',
    skills: [
      { id: 'guidao', name: '轨道延伸', type: 'passive', desc: '攻击范围 +1，但每回合首次攻击后恢复。' },
      { id: 'zhengqi', name: '蒸汽冲锋', type: 'active', desc: '出牌阶段限一次：消耗 1 点蒸汽；本回合你的第一张攻击牌造成伤害后，可以再追加一次攻击。' }
    ]
  },
  {
    id: 'lanxi', name: '澜汐', civ: 'tide', hp: 4, title: '潮驭者', position: '控场 / 潮汐',
    img: '/assets/heroes/lanxi.png', cardImg: '/assets/heroes/lanxi_card.png', pickImg: '/assets/heroes/lanxi_pick.png', avatar: '/assets/avatars/lanxi.png',
    quote: '潮涨潮落，皆由我心。',
    skills: [
      { id: 'yuchao', name: '驭潮', type: 'triggered', desc: '回合开始，你选择：涨潮或退潮。涨潮：你本回合计算与其他角色的距离 -1；退潮：其他角色计算到你的距离 +1。' },
      { id: 'xihui', name: '汐回', type: 'triggered', desc: '当你受到伤害后，你可以将一张手牌置于牌堆顶。' }
    ]
  },
  {
  id: 'cangyan', name: '沧岩', civ: 'tide', hp: 4, title: '守礁者', position: '防守 / 续航',
    img: '/assets/heroes/cangyan.png', cardImg: '/assets/heroes/cangyan_card.png', pickImg: '/assets/heroes/cangyan_pick.png', avatar: '/assets/avatars/cangyan.png',
    quote: '潮汐不息，守此一方。',
    skills: [
    { id: 'gujiao', name: '固礁', type: 'passive', desc: '锁定技：你每失去 1 点体力（无论伤害、献祭或技能代价），获得 1 枚汐痕（最多 2 枚）；有汐痕时，别人对你使用【杀】需额外弃 1 张手牌。' },
      { id: 'chenzhu', name: '沉驻', type: 'active', desc: '出牌阶段限一次：移除任意数量的汐痕，等量回复体力。濒死时也可消耗 1 枚汐痕发动，回复 1 点体力（每回合限一次）。' }
    ]
  },
  {
    id: 'jiaoge', name: '鲛歌', civ: 'tide', hp: 3, title: '海谣者', position: '辅助 / 抽牌',
    img: '/assets/heroes/jiaoge.png', pickImg: '/assets/heroes/jiaoge_pick.png', avatar: '/assets/avatars/jiaoge.png',
    quote: '听见潮声的人，都会做同一个梦。',
    skills: [
      { id: 'yinlang', name: '引浪', type: 'active', desc: '出牌阶段限一次：指定一名其他角色。其下回合摸牌阶段改为由你从其牌堆摸 4 张牌，选择 2 张交给其。' },
      { id: 'huixiang', name: '回响', type: 'triggered', desc: '当你弃置牌时，可以令一名角色摸 1 张牌。' }
    ]
  },
  {
    id: 'kelvren', name: '刻旅人', civ: 'chrono', hp: 4, title: '锋行镌刻者', position: '团队输出 / 刻痕爆发',
    img: '/assets/heroes/kelvren.png', pickImg: '/assets/heroes/kelvren_pick.png', avatar: '/assets/avatars/kelvren.png',
    quote: '以刻锥加深时间纹路，为同伴积蓄爆发的力量。',
    skills: [
      { id: 'shenjuan', name: '深镌', type: 'passive', desc: '你打出带有【刻痕】的牌时，可以额外获得 1 层刻痕。' },
    { id: 'poxi', name: '破隙', type: 'active', desc: '出牌阶段限一次：选择一名同阵营角色的一张手牌（可以选自己），其上刻痕数量翻倍；若当前为【流时】，该角色额外摸 1 张牌。' }
    ]
  },
  {
    id: 'ainuoer', name: '艾诺尔', civ: 'chrono', hp: 4, title: '封时守望者', position: '团队防护 / 状态调控',
    img: '/assets/heroes/ainuoer.png', pickImg: '/assets/heroes/ainuoer_pick.png', avatar: '/assets/avatars/ainuoer.png',
    quote: '校准流动的时间，让同伴适应潮汐节奏，一齐积蓄力量。',
    skills: [
      { id: 'jingxu', name: '静墟', type: 'passive', desc: '封时：你首次受到的伤害 -1；同阵营其他角色每回合首次受到的伤害 -1。' },
      { id: 'dingke', name: '定刻', type: 'active', desc: '出牌阶段限一次：切换全场时间状态（封时↔流时）；切换后，所有同阵营角色可以选择一张手牌，获得 1 层刻痕。' }
    ]
  },
  {
    id: 'linuo', name: '莉诺', civ: 'chrono', hp: 3, title: '抚痕者', position: '团队辅助 / 刻痕转化',
    img: '/assets/heroes/linuo.png', pickImg: '/assets/heroes/linuo_pick.png', avatar: '/assets/avatars/linuo.png',
    quote: '疏导时间刻痕的力量，将积蓄的刻印化为守护同伴的屏障。',
    skills: [
      { id: 'fuhen', name: '抚痕', type: 'passive', desc: '每当任意同阵营角色获得刻痕，你 50% 摸一张牌。' },
      { id: 'guirun', name: '归润', type: 'active', desc: '将其一张牌上全部刻痕转化为等量的护盾。护盾为临时，上限为3。' }
    ]
  },
  {
    id: 'fenxinzhe', name: '焚薪者', civ: 'ember', hp: 4, title: '拾火行者', position: '输出 / 焚烧',
    img: '/assets/heroes/fenxinzhe.png', avatar: '/assets/avatars/fenxinzhe.png',
    quote: '燃己为薪，焚敌成烬，我于烈火中重生。',
    skills: [
      { id: 'jingan', name: '烬感', type: 'passive', desc: '每当你焚烧自己的牌，获得1余烬；每回合首次焚烧额外摸1张牌。' },
      { id: 'yishenranpai', name: '以身燃牌', type: 'active', desc: '每回合1次：焚烧至多2张手牌，每焚烧1张，本回合下一张攻击牌伤害+1。' }
    ]
  },
  {
    id: 'luxinjiang', name: '炉心匠', civ: 'ember', hp: 4, title: '余温守望者', position: '运营 / 护盾',
    img: '/assets/heroes/luxinjiang.png', avatar: '/assets/avatars/luxinjiang.png',
    quote: '炉火照我心，余温护我身，以残躯炼就不灭真火。',
    skills: [
      { id: 'yuwen', name: '余温', type: 'passive', desc: '你焚烧牌后若体力≤2，获得1点护盾（每回合1次）。' },
      { id: 'huilu', name: '回炉', type: 'active', desc: '消耗2余烬，从烬墟取回1张牌。' }
    ]
  },
  {
    id: 'jinwu', name: '烬巫', civ: 'ember', hp: 3, title: '引烬祭司', position: '控制 / 火焰',
    img: '/assets/heroes/jinwu.png', avatar: '/assets/avatars/jinwu.png',
    quote: '以血祭火，以烬引殇，燃尽世间万物，方见真章。',
    skills: [
      { id: 'yinjin', name: '引烬', type: 'passive', desc: '你焚烧计谋牌后，令一名角色本回合受到的火焰伤害+1。' },
      { id: 'ranmingji', name: '燃命祭', type: 'active', desc: '每回合1次：获得2余烬。' }
    ]
  }
];

// 武将图鉴同样按文明顺序稳定排序；同一文明内保持原有展示顺序。
HEROES.sort((a, b) => CIV_ORDER.indexOf(a.civ) - CIV_ORDER.indexOf(b.civ));

for (const h of HEROES) {
  h.skillById = Object.fromEntries(h.skills.map(s => [s.id, s]));
}

const CARD_BY_ID = Object.fromEntries(CARDS.map(c => [c.id, c]));
const HERO_BY_ID = Object.fromEntries(HEROES.map(h => [h.id, h]));

const UNIVERSAL_DEFAULT_DECK = CARDS.filter(c => c.civ === 'universal' && c.count > 0).map(c => [c.id, c.count]);
const DECK_IDS = Object.fromEntries(CIV_ORDER.map(civ => [
  civ,
  CARDS.filter(c => c.civ === civ && c.count > 0).map(c => [c.id, c.count]).concat(UNIVERSAL_DEFAULT_DECK)
]));

const TUTORIAL_DECKS = {
  cn: [['pozhensuo', 8], ['taijibu', 4], ['shennongdan', 3]],
  eg: [['mingji', 8], ['fangfan', 5], ['yongshengdao', 3]]
};

const AI_NAMES = {
  cn: ['公输班', '墨翟', '孙武', '李靖', '徐达', '常遇春', '张良', '韩信', '班超', '沈括', '秦琼', '尉迟恭'],
  eg: ['伊姆霍特普', '奈菲尔塔利', '阿蒙霍特普', '塞提一世', '图特摩斯', '哈特谢普苏特', '拉·摩斯', '巴斯特', '荷鲁斯', '塞贝克'],
  ind: ['博尔顿', '特里维西克', '富尔顿', '惠特尼', '莫兹利', '布鲁内尔', '哈格里夫斯', '克朗普顿', '纽科门', '韦奇伍德', '达比', '贝塞麦'],
  tide: ['洛潮', '岚歌', '潮生', '沧鳞', '汐音', '鸣螺', '蓝鲸', '礁守', '漉月', '海若', '汐女', '潮胥'],
  chrono: ['时砂', '刻影', '墟守', '封时', '流时', '余烬', '残响', '钟鸣', '晷影', '瞬隙', '古纹', '时渡'],
  ember: ['薪王', '灰烬使者', '熔心', '赤炉', '烟岚', '灼骨', '焚歌', '红烬', '炭行者', '炉魂', '焰衣', '余温']
};

const SLOT_NAMES = { weapon: '武器', armor: '护甲', mount: '坐骑', treasure: '圣物' };

const RULES = [
  {
    title: '对局目标',
    items: [
      '1v1：击败唯一对手。2v2：与队友协力，先让敌方两名角色全部出局的一方获胜。',
      '新手教程：只使用简化基础牌组与 1 个简单武将技能，先完成 2 人教学对局，熟悉规则后再解锁身份局。',
      '淘汰：体力降至 0 或更低时进入濒死，可使用【神农丹】或【永生祷】自救（【永生祷】需要 1 点祭祀值）；若最终未能回复到 1 点以上，则该角色出局。'
    ]
  },
  {
    title: '回合流程',
    items: [
      '准备阶段：结算回合开始时触发的效果（【观星】、永生圣棺、自动纺纱机、借东风等）。',
      '判定阶段：从后往前依次结算自己判定区里的延迟计谋（【天平裁决】【大雾封锁】等）；【锅炉】也会在这里触发颜色判定。',
      '摸牌阶段：基础摸 2 张；再结算额外摸牌（古埃及角色 +1，2v2 中再 +3；工业角色 +1，2v2 中再 +1；月神托特若拥有木乃伊，额外 +1）。',
      '出牌阶段：自由使用手牌、装备与技能。每回合通常只能使用 1 张攻击牌；【机关连弩】【蒸汽锻锤】可让此上限 +1。',
      '弃牌阶段：将手牌弃至不超过当前体力值。',
      '结束阶段：触发回合结束时效果（如【木鸢】摸牌、蒸汽弩炮开火），然后轮到下家。'
    ]
  },
  {
    title: '伤害与响应',
    items: [
      '攻击结算顺序：使用攻击牌 → 目标可使用防御牌响应 → 计算伤害增减 → 木乃伊替主承伤（可选）→ 护甲抵扣 → 扣除体力 → 触发受伤/造成伤害效果。',
      '【防反】可以直接抵消一次攻击；【太极步】则在受到攻击时获得护甲，用护甲吸收伤害。',
      '目标拥有木乃伊时，可在受到伤害前选择让木乃伊承伤：每个木乃伊承受 1 点伤害并退场，其余伤害继续由护甲与体力承担。',
      '护甲会优先于体力承受伤害，可以叠加，上限为 5 点；每轮第一次受到伤害时，【阴阳镜】还会额外减少 1 点。',
      '工业的机械造物也可以成为攻击牌与蒸汽弩炮的目标（必须在其拥有者的攻击距离内）。机械造物不能使用防御牌，受到的伤害直接扣减它的体力。',
      '【铁骑】只在你自己的回合对第一张攻击牌生效；【借东风】会强化你方随后一整个轮次的攻击牌。'
    ]
  },
  {
    title: '距离与攻击范围',
    items: [
      '攻击距离由座位距离、武器与技能共同决定；每件武器、每件坐骑装备各使装备者计算与其他角色的距离 -1，可叠加；防御距离（木鸢、布阵）会增加别人够到你的难度。',
      '2v2 中座位相邻的两名玩家距离为 1，隔一个座位距离为 2。队友坐在对家（隔一个座位），敌人分列两侧。',
      '【破阵槊】可以攻击任意敌人：造成 1 点伤害；若它为你本回合使用过的首张牌，伤害 +1。',
      '【冥击】只能攻击攻击距离内的敌人。',
      '攻击敌方机械造物时，按该机械拥有者的座位与防御距离计算射程；【破阵槊】同样可以越过射程攻击远处的机械。'
    ]
  },
  {
    title: '古华夏 · 机括与护甲',
    items: [
      '古华夏的专属资源为「机括」，由【木牛流马】【血食祭祀】等资源牌获得。',
      '机括用于马超的【冲阵】（+2 攻击距离）与卧龙的【借势】（令计谋额外结算一次）。',
      '古华夏擅长积累护甲、布置延迟计谋与利用距离差；以【太极逆转】交换护甲，以【围魏救赵】保护全队。古华夏角色的护甲在获得或刷新后保留两轮，于再下一轮开始时归零（护甲上限仍为 5）。',
      '【玄枢阵盘】占 1 个召唤位、2 点耐久。持有者受到伤害时，可主动令阵盘承受最多等于当前耐久的伤害，不足部分继续结算；阵盘被摧毁后已开阵式作废。'
    ]
  },
  {
    title: '古埃及 · 祭祀与木乃伊',
    items: [
      '古埃及的专属资源为「祭祀值」，由【净祀香火】【来世献祭】以及法老的【圣仪】等效果获得；祭祀值上限为 3 点，达到 3 点后继续获得不会超过上限。',
      '每名古埃及角色最多同时拥有 2 个木乃伊；木乃伊 1 点生命、不会攻击，也不能被选为卡牌目标。每个木乃伊可替你承受 1 点伤害并退场。',
      '阿努比斯可消耗祭祀值召唤木乃伊，或献祭木乃伊来摸牌；法老可一次召唤两个；【沙幕封陵】会暂时封锁敌人的召唤与祭祀获取。',
      '【冥击】造成 2 点伤害；拥有祭祀值时额外 +1，且无法被【防反】抵消；【亡祭反噬】消耗 1 点祭祀值，对一名敌人造成 1 点伤害。'
    ]
  },
  {
    title: '工业 · 蒸汽与机械造物',
    items: [
      '工业的专属资源为「蒸汽」，上限 3 点（瓦特的【调速器】使上限变为 4 点）。工业角色不会在回合开始时自动获得蒸汽，需通过资源牌、锅炉、自动纺纱机等获得。',
      '蒸汽召唤机械是工业阵营的通用主动能力，不占手牌：出牌阶段拥有至少 2 点蒸汽时，消耗 2 点并选择召唤蒸汽弩炮、铁甲推车或自动纺纱机；每名玩家最多同时拥有 3 个机械造物。',
      '机械造物是场上对象，不是手牌或装备。它们有自己的体力，可以被攻击牌与蒸汽弩炮选为目标，不能使用防御牌；体力降到 0 或以下时立即退场。',
      '蒸汽弩炮在你的结束阶段开火；自动纺纱机在你的准备阶段转移 1 点蒸汽；铁甲推车只在你发起攻击被抵消时触发，每次攻击被抵消最多触发一次。',
      '【机械检修】每回合限一次：收回并检修场上的一个蒸汽机械造物，使其回复至满血（不回到手牌）。',
      '工业判定：进行判定时会出现两张工业风卡背，由进行判定的玩家选择一张翻开；卡面全红或全黑决定结果。大雾封锁、锅炉与经济危机使用这套判定。',
      '【经济危机】的黑色判定使你本轮无法使用资源牌；【工厂冒烟】摸的牌数等于本次所有角色弃掉的手牌数（最多 2 张）。'
    ]
  },
  {
    title: '汐渊 · 月下潮汐',
    items: [
      '汐渊的专属资源为「潮晶」，上限 3 点；每个汐渊角色回合开始时由【洋流】自动获得 1 点潮晶（受【沙幕封陵】封锁时不能获得）。',
      '潮汐是全场共用状态：涨潮（浪涌）或退潮（深海）。每轮开始时潮汐自然退潮；【驭潮】、月汐螺、大潮横江、潮汛会改变当前潮汐（通常持续到本轮结束）。潮汐会改变距离与卡牌效果，详见卡面。',
  '汐渊人物：澜汐【驭潮】回合开始选择涨潮/退潮并改变距离、【汐回】受伤后可将手牌置顶；沧岩【固礁】每失去 1 点体力（无论伤害、献祭或技能代价）获得 1 枚汐痕（最多 2 枚）、有汐痕时别人对其用杀需额外弃牌、【沉驻】出牌阶段限一次消耗汐痕等量回复，濒死时也可消耗 1 枚汐痕回复 1 点体力（每回合限一次）；鲛歌【引浪】指定其他角色下回合由自己代摸 4 张并分配 2 张给他、【回响】弃牌后可以令一名角色摸 1 张。',
  '【汐核】消耗牌本身：涨潮召唤 1 个 1 体力【汐潮虚影】，退潮改为 2 个 1 体力虚影。每只汐潮虚影在持有者回合结束时各选择距离 1 的一名敌方角色造成 1 点伤害；最多同时 3 个召唤物。',
      '【月之潮晶】消耗 1 点潮晶，清除全场所有延迟计谋标记（包括场上的潮汛/落汐和判定区）并摸 2 张牌。',
      '【潮汛】【落汐】是放置在“场上”的全局延迟计谋：潮汛在你的下个回合开始时令全场进入涨潮；落汐在你的下一轮、每个敌方角色回合结束时令该角色弃 2 张手牌。它们不在任何角色的判定区，但仍可被【月之潮晶】清除。',
      '【浪击】是攻击牌；涨潮时普通防御牌（太极步/防反/帆布挡板）不能响应它，但【汐障】可以。【汐障】抵消攻击后若当前为退潮，你摸 1 张牌。',
      '【暗流】双方各选 1 张手牌交换；【涌息】恢复自身 1 点，涨潮时可额外令一名相邻的其他角色回复 1 点；【海雾笼罩】直到你的下回合开始所有角色间距离 +1；【大潮横江】本回合涨潮且所有杀无距离限制；【渊涡】所有角色弃一半手牌（向下取整）。',
      '【三叉戟·破浪】每回合一次可追加攻击距离内另一名角色；【贝鳞铠】受伤时可弃 1 张手牌令伤害 -1；【帆影舟】使自身计算距离 -1、退潮回合结束摸 1 张；【月汐螺】回合开始时可弃 1 张手牌切换潮汐。',
      '以上为本次补全的统一规则；汐渊与其余文明同样使用 35 张完整牌组（含 2 张万物不侵与 2 张别想要了）。'
    ]
  },
  {
    title: '巡刻者 · 刻痕与封时 / 流时',
    items: [
      '巡刻者不设独立资源池；刻痕就是这一阵营的资源，记录在每一张牌上，并随牌在牌堆、手牌、弃牌堆与装备区之间保留。',
      '带有刻痕的牌打出后不会清空刻痕，第二次、第三次回到手牌时会继续累计；被刻痕的牌会带有刻痕标记与数字。',
      '所有角色、所有卡牌最多累计 3 层刻痕。已满 3 层的牌打出后，先结算卡面原有效果，再额外指定一名角色受到 1 点伤害；每张牌每次打出只触发一次。',
      '封时 / 流时：全场共用时间状态，默认流时。流时偏向进攻与额外摸牌，封时偏向防护；【定刻】【静时晶】【时潮涌】【万古凝】可以切换时态。',
      '时潮涌与万古凝切换时态后，其额外刻痕 / 全体减伤效果持续到下一轮结束；时态本身可被其他卡牌或技能再次切换。',
      '刻痕成长：时刺、时滞、时愈每打出一次各自 +1 刻痕；刻旅人【深镌】、刻锥、时潮涌会在打出时额外加刻痕；裂隙引、古刻石、定刻等能快速叠层。',
  '刻旅人【破隙】翻倍一名同阵营角色的手牌刻痕（可以选自己），流时额外摸牌；艾诺尔【静墟】在封时让全队伤害 -1，【定刻】切换时态并让同阵营角色各选一张手牌 +1 刻痕；莉诺【抚痕】在同阵营角色获得刻痕时 50% 摸牌，【归润】把一张牌上的全部刻痕转化为护盾。',
      '护盾独立于护甲：护盾先于护甲承受伤害；护甲仍按原有规则吸收伤害且上限为 5 点。临时护盾在获得它的那个回合结束时消失。',
      '【墟核】召唤 1 个 1 体力的【时墟虚影】，时墟虚影可以替持有者承受一次伤害并退场；最多同时存在 3 个召唤物。',
      '巡刻者的三张资源牌【墟核】【古刻石】【时祭徽】都是打出即结算，不需要也不产生额外的阵营资源。'
    ]
  },
  {
    title: '余烬国度 · 焚烧、余烬与烬墟',
    items: [
      '余烬国度的专属资源为「余烬」，基础上限 3 点；【炉心过载】令本回合获得的余烬 +1，且本回合余烬上限变为 5。余烬不会在回合开始时自动获得，主要靠焚烧牌与卡牌效果获得。',
      '焚烧：把选中的牌从手牌或装备区移入你的【烬墟】，同时累计本局焚烧总数与本回合焚烧数；被焚烧的牌不进入弃牌堆。',
      '烬墟：由你焚烧的牌会留在你的烬墟；【灰烬检索】和炉心匠【回炉】可以从烬墟取回牌加入手牌。',
      '火焰伤害：灰烬浪潮、薪火普照、火势蔓延、末日焚歌等造成的是火焰伤害；烬巫【引烬】会让目标本回合受到的火焰伤害 +1。',
      '余烬国度角色：焚薪者【烬感】焚烧自己的牌时获得 1 余烬，每回合首次焚烧额外摸 1 张；【以身燃牌】每回合焚烧至多 2 张手牌，每张令本回合下一张攻击牌伤害 +1。炉心匠【余温】焚烧后若体力≤2，每回合首次获得 1 点护盾；【回炉】消耗 2 余烬从烬墟取回 1 张牌。烬巫【引烬】焚烧计谋牌后令一名角色本回合受到的火焰伤害 +1；【燃命祭】每回合获得 2 余烬。',
      '按更新后的 Excel 结算：【火中之誓】焚烧2张手牌、本局最大体力+1、每局1次；【焚火缠身】可耗1余烬施加两回合灼烧；【避火诀】只有本回合焚烧过牌时才能弃牌反击火焰伤害；【焚薪之刃】每回合仅限1次；【烬核容器】每回合首次焚烧时可选择一名角色造成1点火焰伤害并回复1点体力，本局累计焚烧≥6张时额外回复1点。',
      '【末日焚歌】每回合首次焚烧牌时对全体其他角色造成1点火焰伤害；本局累计焚烧≥10张后，每次焚烧牌都触发1点范围伤害。',
      '【烬墟爆燃】每回合限1次：消耗3余烬，从烬墟随机抽取1张牌（攻击牌造成2点、其他牌1点火焰伤害）并移出烬墟。',
      'Excel 未列明【烬火】层数的获得方式；本版按每累计焚烧4张牌获得1层、最多3层。拥有≥3层【烬火】时，【余温回春】额外回复1点体力。',
      '【烬卫】是余烬国度资源牌：出牌阶段消耗 3 余烬，召唤 1 个 2 体力烬卫（占用通用召唤位，最多同时存在 3 个召唤物）。持有者受到伤害时，可令一个烬卫承受 1 点伤害，剩余伤害继续结算；每回合限 1 次。'
    ]
  },
  {
    title: '主公 · 身份局（暗牌，可自定义配比）',
    items: [
      '身份配比可自定义：主公固定 1 名；忠臣 0–6 名、反贼 0–8 名、内奸 0–1 名，至少要有 1 名反贼或内奸；单人 2–10 人，联机房主可在等待房间调整配比并同步增减座位（2–10 人）。身份随机分配；主公身份公开，其余角色的身份牌为暗牌。主公额外获得 1 点体力上限并回到满体力，由主公先手；所有角色起始手牌均为 4 张，主公首回合正常摸牌。',
      '胜利条件：主公与忠臣获胜的条件是主公存活且所有反贼、内奸出局；反贼获胜的条件是主公出局（若此时场上只剩内奸一人，则改为内奸获胜）；内奸的胜利条件是在主公出局后成为唯一存活角色。',
      '阵亡时揭示该角色的身份牌；对局结束时所有身份牌都会翻开。击杀反贼的角色摸 3 张牌；主公误杀忠臣时，主公弃掉全部手牌与装备。',
      '身份牌只在对局中隐藏；公开的武将技能、体力、手牌数量、装备与战场信息仍然可见。点击任一角色面板上的「技能」按钮可查看其武将技能说明。',
      '暗牌适配：无法确认队友时，以「友方」为范围的牌 / 技能在身份局中只作用于自己（如【借东风】【围魏救赵】，【衡秤】也只能选择自己）；以「敌方」为范围的效果作用于所有其他角色；攻击与单体目标可选任意其他角色，系统不会按真实队伍替你筛选。',
      '主公模式支持单人 2–10 人 AI 对局与 2–10 人联机房间。联机大厅只匹配真人，不会补机器人；所有座位都必须由真人玩家坐满后才能开始（至少 2 名真人）。默认配比仍为 1 主公 / 1 忠臣 / 2 反贼 / 1 内奸。'
    ]
  },
  {
    title: '过五关斩六将（单人连续挑战）',
    items: [
      '单人征战新增【过五关斩六将】：选定自己的文明与武将后，可以自行选择 1–10 名 AI 对手，按顺序一名一名进行 1v1 连续对战。每场开始时双方恢复满体力并重新洗牌，不保留上一场的手牌、装备或体力。',
      '每场只有一名 AI 对手，但对手会越来越强：第 1 关对手不额外加体力，之后每关体力上限 +1；最后一关固定为困难 AI，其他关卡为普通 AI。',
      '每通过一关立即获得金币并叠加：第 1 关 +100，第 2 关 +125，第 3 关 +150……每关比上一关多 25 金币。失败或平局时本次挑战结束，并按普通对局发给失败 / 平局金币；已经到账的闯关金币不会倒扣。',
      '每次通过后可以选择“继续下一关”或“结束挑战”；完整击败最后一名对手会记为一次通关，并更新个人资料中的挑战次数、通关次数、最高连斩、累计战斗场次与累计金币。',
      '每场闯关对局也会写入对局历史，并在总体、阵营和主角战绩中分别统计；同一轮连续获胜的场数计入“最高连斩”。'
    ]
  },
  {
    title: '卡组收藏与一键推荐',
    items: [
      '「卡组」页面支持保存多套自定义卡组，每套固定 35 张，只能使用当前文明的卡牌与通用牌（共 2 种：【万物不侵】【别想要了】），不支持跨阵容混编。组牌规则：攻击牌总计至少 4 张、防御牌至少 4 张、恢复牌至少 3 张；本文明计谋牌恰好选 3 种，每种 2–3 张；本文明所有装备牌每种至少 1 张、最多 2 张；本文明事件牌恰好选 3 种，每种 1–3 张；本文明资源牌恰好选 2 种，每种 1–2 张；两种通用牌都必须带，每种 1–3 张且合计不超过 4 张；整套卡组最多携带 2 张武器牌。可选新卡可自由选择是否加入，也可以替代同类核心牌；全部卡组都按此规则校验。默认卡组与六套预设卡组中，两种通用牌各带 2 张。卡池现有 15 张可选牌（古华夏 3、古埃及 4、工业 3、汐渊 3、巡刻者 2），按类型上限携带。',
      '单人征战和联机选将都可以在下拉框里一键切换已保存卡组；选择带推荐武将的预设时会同步切换文明与武将。单人设置中的「一键推荐」会为当前文明选中一套稳定卡组。',
      '卡组与文明绑定，卡组内容会随对局历史记录保存卡组名；对局内仍按本局文明资源正常结算。游客的卡组仅在本次会话有效。'
    ]
  },
  {
    title: '战斗内资料、互动与弃牌返回',
    items: [
      '对局中点击顶栏的 📖 图鉴按钮，可打开战斗内卡牌与武将图鉴；可筛选文明、类型，点击卡牌 / 武将查看详情，详情页可返回图鉴。悬停或长按卡牌仍可放大查看完整效果。',
      '点击角色技能行末尾的「技能」按钮，可以在对局中查看该武将的技能说明；自己的技能也可以通过同一个按钮查看。',
      '每个对手面板底部都有 🍅 / 🥚 按钮，可向该角色丢番茄或鸡蛋。互动不影响对局数值、手牌或胜负，只产生特效与统计。',
      '互动统计分为本局与账号累计：本局内每个角色会累计丢出 / 被砸番茄、丢出 / 被砸鸡蛋次数，可在自身面板、对手按钮、战场信息中查看；正式对局结束后会写入个人对局历史与账号累计数据。',
      '弃牌阶段需要弃牌时，在确认前可以点击「返回出牌阶段」返回出牌阶段继续出牌；再次结束出牌后会重新进入弃牌阶段。该按钮只在弃牌阶段的手牌上限弃牌中出现，强制弃牌（如卡牌效果要求弃牌）不能返回。'
    ]
  },
  {
    title: '金币、收藏商店与桌边随从',
    items: [
      '正式对局结算金币：胜利 +100，平局 +15，失败 +5；教程不计入。过五关斩六将按关卡发放逐步递增的金币（第 1 关 +100，之后每关 +25），不再叠加普通胜利奖励；失败 / 平局按普通对局标准发放。旧版本账号在升级后首次读取存档时，会按已有胜场一次性补发 100/胜金币；旧版 5 只随从会一次性折算为金币。新账号初始不赠送随从，随从需要通过随从盲盒获得。',
      '角色卡匣：十五名角色 × 普 / 银 / 金 = 45 张收藏角色卡。单抽 50 金币，十连 450 金币；抽卡可能抽空并随机返还 10–40 金币，抽空概率 40%。普卡 / 银卡 / 金卡的出率分别为 55% / 4% / 1%；每张具体角色卡再按 15 名角色分摊（普约 3.67% / 银约 0.27% / 金约 0.067%）。十连若全部抽空，保底一张普卡。',
      '随从盲盒：21 只随从分为普通 6 / 精良 6 / 稀有 4 / 史诗 3 / 传说 2。单抽 60 金币，五连 270 金币；抽空并随机返还 10–40 金币，抽空概率 59.6%。五档总概率分别为 35% / 4% / 0.8% / 0.5% / 0.1%，档内按数量均分；五连若全部抽空，保底一只普通随从。',
      '重复抽到的角色卡 / 随从会自动转化为金币（普 / 普通 12，精良 40，银 40，稀有 120，金 200，史诗 400，传说 1000），每种收藏只需要拥有一次。收藏页面会分别显示已拥有与未拥有的槽位。',
      '展柜：每位玩家可以选出最多 3 张已拥有的角色卡和 1 只已收藏的随从作为「展柜 / 携带随从」。单人设置、联机房间都提供开局前选择随从的入口；修改会立即保存。三卡一随从的完整展柜显示在个人主页、他人点击你主页时看到的页面和收藏商店展柜管理页；进入对局后，桌边只显示携带随从（不再重复显示三张角色卡）。',
      '对局桌边随从：对局中只在自面板右侧显示携带随从，不重复展示三张展柜角色卡。随从出场有专属入场动画；对手行动时，随从进入缓慢待机。轮到玩家时，桌边有「走 / 坐 / 互动」按钮：普通随从只有待机与走路，精良以上解锁坐下与互动。史诗 / 传说有更丰富的多段互动与专属潮光。',
      '随从详情：点击随从图标或详情可查看设定、技能文案、动作名称与可播放动作；本版本的随从能力只作收藏设定与文案展示，不直接改变对局数值。',
      '点击其他玩家的名字（对手面板、联机房间座位、对局历史的对手 / 队友）可以打开对方主页，查看综合评分、总场次、最近对局、阵营战绩和展柜。'
    ]
  },
  {
    title: '星级评价、成就与纯外观奖励',
    items: [
      '每局正式对局（不含教程）结束后结算 0–3 星：完成对局得 1 星；获胜再得 1 星；若获胜且存活，并达成「余力（剩余体力 ≥ 50%）/ 速战（≤ 8 轮）/ 无伤」中至少两项，再得 1 星。个人的对局历史、结算界面和联机房都会显示该局星级。',
      '成就示例：使用汐渊累计赢得 3 场解锁【潮汐大师】；获胜且单次伤害达到 6 点解锁【一击制胜】；身份局以「内奸」获胜解锁【内奸翻盘】；无伤获胜解锁【无伤通关】；8 轮内获胜解锁【闪电战】；完整通过一次过五关斩六将解锁【过关斩将】。',
      '成就只奖励纯外观：卡牌边框（潮汐 / 暗影 / 星辉）与随从展示皮肤（赤焰 / 翡翠 / 流金）。「成就」页的外观卡片可点击查看大图预览；未解锁也可先看效果，解锁后可在预览弹窗中装备或恢复默认。这些外观不改变卡牌数值、概率或对局结果。',
      '房间和单人设置里都可以选择自己的已保存卡组；身份局自定义配比与卡组配置都会在对局开始时由服务器统一校验。'
    ]
  },
  {
    title: '自由评论与随从互动',
    items: [
      '房间和对局都能自由输入文字评论，每条最多 120 字；发送后会在聊天 / 评论栏和对局气泡中显示，并写入本局战报。每人 2.5 秒冷却，单局最多 20 条。',
      '对局中随身携带的随从会根据自己的设定与语气，持续汇报战况、给出操作提示或与玩家互动。随从评论只显示在桌边随从旁的气泡中，不占用玩家评论区。',
      '随从提示只会给出“可以 / 也许 / 不妨”一类建议，不会用命令口气；点击桌边随从或点“互动”按钮，它还会额外回应一句。',
      '对局中即使轮到对手行动也可以发评论；随从评论只在本机显示，不会写入服务器战报。'
    ]
  },
  {
    title: '通用牌 · 万物不侵',
    items: [
      '所有完整牌组（古华夏、古埃及、工业、汐渊、巡刻者）各加入 2 张【万物不侵】与 2 张【别想要了】，因此每套完整牌组为 35 张。新手教程使用简化牌组，不加入通用牌。',
      '【万物不侵】是响应牌，不能在出牌阶段主动使用。当任意角色使用计谋牌或事件牌时，在其效果结算前，除使用者外的其他存活角色按当前座次依次决定是否打出【万物不侵】；一旦有人打出，该牌的效果被完全抵消。',
      '【万物不侵】本身也可以被另一张【万物不侵】抵消：这会让原本被抵消的计谋牌或事件牌恢复结算；之后仍可继续连锁，直到连续一轮无人再打出。首次响应时不会询问原使用者是否抵消自己的牌；连锁开始后，原使用者也可以打出【万物不侵】来恢复自己牌的效果。',
      '每次打出一张【万物不侵】都会消耗 1 张手牌并反转一次连锁结果，不占出牌次数。它不能抵消基础牌、装备牌、资源牌、技能效果或已经放入判定区的延迟计谋；如果延迟计谋在使用时被抵消，则不会进入判定区。',
      '【万物不侵】为所有文明通用的响应牌，使用时不消耗机括、祭祀值、蒸汽或潮晶，结算后进入弃牌堆。'
    ]
  },
  {
    title: '先后手与平衡调整',
    items: [
      '对局开始随机决定先手。先手角色（队伍）的每名角色起始手牌为 4 张，先手玩家在第一个摸牌阶段不摸牌；后手角色（队伍）的每名角色起始手牌为 5 张。',
      '为了在 1v1 与 2v2 中让各文明胜率接近：古埃及角色的摸牌阶段额外摸 1 张牌，2v2 模式中再额外摸 3 张；工业角色额外摸 1 张，2v2 模式中再额外摸 1 张。',
      '古埃及的【冥击】造成 2 点伤害；若拥有祭祀值，则额外 +1 且不能被【防反】抵消。古埃及的【防反】与木乃伊承担防御职责。'
    ]
  },
  {
    title: '时间与限制',
    items: [
      '延迟计谋在判定区等待，于拥有者的下个回合判定阶段结算；同一判定区的多张延迟牌按放置顺序从后往前结算。',
      '技能标注「出牌阶段限一次」的，每回合只能发动一次；「每回合限一次」的触发技能在你的下个回合开始时重置。',
      '【诸神沉眠】持续当前轮与下一轮：所有技能失效，且只能使用基础牌。',
      '【荧惑守心】持续当前轮与下一轮：所有技能失效，且不能使用计谋牌。',
      '牌堆耗尽时，会将弃牌堆洗混后重新作为牌堆。'
    ]
  },
  {
    title: '联机与操作',
    items: [
      '顶部房间号、准备状态与实时状态通过服务器同步；刷新页面会自动回到当前房间或对局。',
      '出牌阶段点击可用的手牌或技能，再点击高亮的目标；需要弃牌或交牌的技能还需选择一张手牌后按「确认」。',
      '联机每个出牌阶段有 75 秒整回合倒计时，出牌不会重置倒计时；超时会自动结束当前操作，不会把玩家交给 AI 托管。若超时者本回合尚未打出任何牌，其余真人玩家会看到挂机投票界面：对真人玩家表决，赞成票大于其余玩家人数的半数时，该玩家会被请出对局；未通过则留在对局。响应超时按保底选项自动处理。',
      '其他玩家响应时轮到你会出现弹窗；请在选择倒计时结束前操作（超时会自动选择）。',
      '2v2 房间中，1、3 号位为一队（队友坐对家），2、4 号位为一队。联机 2v2 与超过 2 人的主公身份局可由房主补陪练 AI，1v1 只匹配真人。'
    ]
  },
  {
    title: '触屏 / 手机操作',
    items: [
      '轻触等于鼠标左键；长按（约 0.6 秒）等于鼠标悬停查看说明。长按卡牌会放大显示卡面与功能，长按技能、装备、状态、按钮等会显示说明浮层，轻触空白处关闭。',
      '手牌区可左右滑动；长按后移动手指不会触发出牌，也不会弹出系统长按菜单。',
      '手机窄屏显示的对手装备、增益、判定区与完整行动顺序，可点击顶栏的 ⓘ 按钮打开「战场信息」查看。',
      '手机横竖屏自适应；出牌、选择目标、主动技能、结束出牌、弃牌堆、图鉴、规则速查与联机操作都可直接触屏点击。'
    ]
  },
  {
    title: '战绩与综合评分',
    items: [
      '正式 1v1 / 2v2 / 主公身份局对局结束后，每名玩家都会记录一条历史；个人中心保留最近 50 局，显示时间、模式、胜负、所用武将、回合 / 用时、对手、队友、个人数据与单局评分。主公身份局的历史条目还会显示自己的身份；教程不计入战绩。',
      '个人中心按古华夏 / 古埃及 / 工业 / 汐渊 / 巡刻者以及十五名主角分别累计专属战绩（场次、胜负、胜率、综合评分和个人数据）；对局历史可以按阵营或主角筛选。',
      '单局评分（0–100）= 胜负基础分（胜 60 / 平 45 / 负 35）+ 表现分；表现分由输出（每点 1.3，封顶 18）、击杀（每点 3，封顶 6）、治疗（每点 0.8，封顶 6）、防御（每点 1，封顶 4）、出牌（每点 0.3，封顶 6）、技能（每点 0.8，封顶 4）、资源（每点 0.4，封顶 4）、承伤（每点 0.3，封顶 4）、木乃伊（每只 1，封顶 2）组成，合计封顶 40。',
      '个人综合评分 = 全部已记录对局的单局评分平均值；“个人数据”中的总伤害、总承伤、总治疗、总出牌、总技能、总击杀、总防御、木乃伊与单局评分使用同一份记录。',
      'S / A / B / C / D 段位标签分别对应综合评分 ≥ 90 / ≥ 80 / ≥ 68 / ≥ 55 / 其余，仅用于展示。',
      '旧版本对局只保留总场次与胜负，不含明细与评分；游客的对局历史仅在本次登录期间有效。'
    ]
  }
];

const CATALOG = {
version: '1.94.0',
  title: '跨时空三国杀',
  civs: CIVS,
  civOrder: CIV_ORDER,
  cards: CARDS,
  heroes: HEROES,
  rules: RULES,
  aiNames: AI_NAMES,
  summons: SUMMONS,
  slots: SLOT_NAMES,
  tutorialDecks: TUTORIAL_DECKS,
  decks: DECK_IDS,
  cardQualities: CARD_QUALITIES,
  followerTiers: FOLLOWER_TIERS,
  followers: FOLLOWERS,
  shop: SHOP_CONFIG,
  quickChat: QUICK_CHAT,
  gauntlet: GAUNTLET
};

function buildDeck(civ, tutorial) {
  const source = tutorial ? TUTORIAL_DECKS[civ] : DECK_IDS[civ];
  const list = [];
  for (const [id, count] of source) {
    for (let i = 0; i < count; i++) list.push(id);
  }
  return list;
}

module.exports = { CATALOG, CIVS, CIV_ORDER, CARDS, HEROES, CARD_BY_ID, HERO_BY_ID, SUMMONS, SLOT_NAMES, RULES, DECK_IDS, TUTORIAL_DECKS, AI_NAMES, GAUNTLET, buildDeck, CARD_QUALITIES, FOLLOWER_TIERS, FOLLOWERS, SHOP_CONFIG, QUICK_CHAT };
