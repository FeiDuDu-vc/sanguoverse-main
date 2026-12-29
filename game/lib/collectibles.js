'use strict';

/**
 * 收藏、商店与桌面摆件的静态目录。
 * 这里只放纯数据，服务端抽卡和客户端展示共用同一份。
 */

/** 旧版 5 只随从（已被 21 只新随从替换，读档时一次性转为金币）。 */
const LEGACY_FOLLOWERS = {
  mummy: { tier: 1, refund: 12 },
  muyuan: { tier: 2, refund: 40 },
  spinner: { tier: 3, refund: 120 },
  ironcart: { tier: 4, refund: 400 },
  ballista: { tier: 5, refund: 1000 }
};

const CARD_QUALITIES = [
  { id: 'bronze', name: '普卡', label: '普卡', rate: 0.55, duplicateCoins: 12, order: 1 },
  { id: 'silver', name: '银', label: '银卡', rate: 0.04, duplicateCoins: 40, order: 2 },
  { id: 'gold', name: '金', label: '金卡', rate: 0.01, duplicateCoins: 200, order: 3 }
];

/**
 * 五档随从。普通 / 精良 / 稀有 / 史诗 / 传说。
 * 每档有 6 / 6 / 4 / 3 / 2 只，抽取时先按档位概率命中，再在该档内均匀抽取。
 */
const FOLLOWER_TIERS = [
  { tier: 1, name: '普通', rate: 0.35, duplicateCoins: 12, color: '#c9b69b' },
  { tier: 2, name: '精良', rate: 0.04, duplicateCoins: 40, color: '#8bc7d8' },
  { tier: 3, name: '稀有', rate: 0.008, duplicateCoins: 120, color: '#bc90e8' },
  { tier: 4, name: '史诗', rate: 0.005, duplicateCoins: 400, color: '#f0bd72' },
  { tier: 5, name: '传说', rate: 0.001, duplicateCoins: 1000, color: '#ff8d88' }
];

const FOLLOWERS = [
  // ------------------------- 普通（6）｜只有待机、走路 -------------------------
  {
    id: 'xunwei', name: '巡卫', tier: 1, img: '/assets/followers/xunwei.png',
    desc: '披着旧披风的狐耳斥候，耳朵和视线总在警觉地转。',
    ability: '本分的斥候随从，优先帮你探路，稳定基础挡伤。',
    idleName: '警觉张望', walkName: '轻步探路', sitName: '原地警戒', specialName: '标记敌踪'
  },
  {
    id: 'shiguzhe', name: '拾骨者', tier: 1, img: '/assets/followers/shiguzhe.png',
    desc: '背着骨篓的小小拾荒者，专在残局里捡拾被遗忘的碎片。',
    ability: '战后拾取碎片，小幅补充资源，能力简单。',
    idleName: '翻找骨片', walkName: '背篓跟随', sitName: '清点骨片', specialName: '战后拾取'
  },
  {
    id: 'zayi', name: '杂役学徒', tier: 1, img: '/assets/followers/zayi.png',
    desc: '认真、安静的小学徒，挎包里装着修补锤和针线包。',
    ability: '听话跟随，无战斗能力，单纯陪伴型随从。',
    idleName: '整理工具', walkName: '小步跟随', sitName: '靠着打盹', specialName: '安静相伴'
  },
  {
    id: 'shijiaxiyi', name: '石甲蜥蜴', tier: 1, img: '/assets/followers/shijiaxiyi.png',
    desc: '伏在礁石上的岩甲蜥蜴，背甲会随着呼吸缓缓起伏。',
    ability: '皮厚，用来承受单次攻击，行动迟缓。',
    idleName: '甲片起伏', walkName: '缓慢爬行', sitName: '伏地晒太阳', specialName: '进入防御姿态'
  },
  {
    id: 'fengyuchuniao', name: '风羽雏鸟', tier: 1, img: '/assets/followers/fengyuchuniao.png',
    desc: '羽毛蓬松的小鸟，飞起来却比谁都快。',
    ability: '轻盈，移动快，只能传递简单信号。',
    idleName: '蓬羽轻颤', walkName: '蹦跳前进', sitName: '蹲下理羽', specialName: '振翅传信'
  },
  {
    id: 'jiudunbing', name: '旧盾兵', tier: 1, img: '/assets/followers/jiudunbing.png',
    desc: '一面旧圆盾，一身旧盔甲，站得比谁都稳。',
    ability: '标准基础护卫，稳定抵挡伤害，机制单一。',
    idleName: '盾墙站岗', walkName: '沉稳迈步', sitName: '放下圆盾', specialName: '举盾致意'
  },

  // ------------------------- 精良（6）｜待机、走路、坐下、少量简单互动 -------------------------
  {
    id: 'duanluxuetu', name: '锻炉学徒', tier: 2, img: '/assets/followers/duanluxuetu.png',
    desc: '脸蛋被炉火烤得红扑扑的小工匠。',
    ability: '坐下时缓慢修复你的装备，小幅减伤。',
    idleName: '擦拭工具', walkName: '扛锤小跑', sitName: '守着炉火', specialName: '敲敲护甲'
  },
  {
    id: 'xunjihu', name: '寻迹狐', tier: 2, img: '/assets/followers/xunjihu.png',
    desc: '耳朵雷达似的小狐狸，什么气味都逃不过它。',
    ability: '可以标记一名敌人，让你对其伤害小幅提高。',
    idleName: '竖耳倾听', walkName: '轻快绕行', sitName: '伏地嗅探', specialName: '尾尖标记'
  },
  {
    id: 'mushaoyouxia', name: '木哨游侠', tier: 2, img: '/assets/followers/mushaoyouxia.png',
    desc: '披着叶斗篷的林中游侠，木哨不离手。',
    ability: '坐下吹响哨声，短暂扩大你的视野范围。',
    idleName: '整理叶披风', walkName: '林间轻步', sitName: '吹响木哨', specialName: '哨声指路'
  },
  {
    id: 'yanduangui', name: '岩盾龟', tier: 2, img: '/assets/followers/yanduangui.png',
    desc: '背甲像一块长满青苔的礁石。',
    ability: '坐下进入固守姿态，获得临时护盾。',
    idleName: '沉稳步点', walkName: '背甲慢行', sitName: '缩入岩甲', specialName: '甲壳轻碰'
  },
  {
    id: 'xinshiya', name: '信使鸦', tier: 2, img: '/assets/followers/xinshiya.png',
    desc: '戴着蓝围巾的乌鸦，脚边总挂着邮包。',
    ability: '互动时传递一张手牌给队友。',
    idleName: '打理邮包', walkName: '昂首阔步', sitName: '停枝理羽', specialName: '低头递信'
  },
  {
    id: 'tieqiangongbing', name: '铁钳工兵', tier: 2, img: '/assets/followers/tieqiangongbing.png',
    desc: '背着工具箱，走两步就要停下来检查地面。',
    ability: '坐下布置简易陷阱，敌人靠近触发小额伤害。',
    idleName: '拨弄工具', walkName: '重踏巡逻', sitName: '蹲下布置', specialName: '亮出铁钳'
  },

  // ------------------------- 稀有（4）｜全套动画 + 随从设定 -------------------------
  {
    id: 'yingshi', name: '影侍', tier: 3, img: '/assets/followers/yingshi.png',
    desc: '紫色的斗篷拖在地上，像一缕会走路的身影。',
    ability: '和玩家互动时，同步分担一次你将要受到的伤害。',
    idleName: '暗影沉浮', walkName: '无声滑行', sitName: '融入阴影', specialName: '残影贴靠'
  },
  {
    id: 'lingluyinzhe', name: '灵鹿引者', tier: 3, img: '/assets/followers/lingluyinzhe.png',
    desc: '角上挂着微光树枝的鹿灵，总在雾里提灯。',
    ability: '坐下可以引导，让你下一抽多摸一张牌。',
    idleName: '提灯静立', walkName: '踏雾而行', sitName: '衔灯引导', specialName: '鹿角微光'
  },
  {
    id: 'tongmiandoushi', name: '铜面斗士', tier: 3, img: '/assets/followers/tongmiandoushi.png',
    desc: '戴着青铜面具的小小斗士，圆盾一响就进入战斗状态。',
    ability: '互动发起协同攻击，和你一同出击。',
    idleName: '持盾站立', walkName: '甲片作响', sitName: '擦拭铜面', specialName: '举盾请战'
  },
  {
    id: 'wuyinyou', name: '雾隐鼬', tier: 3, img: '/assets/followers/wuyinyou.png',
    desc: '围着蓝披风的鼬，喜欢躲在雾里露出两只眼睛。',
    ability: '坐下潜伏，敌方不容易优先选中它为目标。',
    idleName: '东嗅西嗅', walkName: '贴地急行', sitName: '雾中潜伏', specialName: '探头眨眼'
  },

  // ------------------------- 史诗（3）｜丰富多段互动 -------------------------
  {
    id: 'duanfengweishi', name: '断锋卫士', tier: 4, img: '/assets/followers/duanfengweishi.png',
    desc: '黑甲上布满旧战痕，盾牌却擦得很亮。',
    ability: '你被攻击时，它可以牺牲自身血量替你承担，互动可以恢复它。',
    idleName: '黑甲肃立', walkName: '重甲行进', sitName: '驻剑休整', specialName: '举盾挡锋'
  },
  {
    id: 'huixianggeling', name: '回响歌伶', tier: 4, img: '/assets/followers/huixianggeling.png',
    desc: '紫色的光冠绕着她的长发，怀里抱着一把小琴。',
    ability: '坐下吟唱，持续给全队小额增益；互动切换增益类型。',
    idleName: '光环流转', walkName: '踏光而行', sitName: '坐下吟唱', specialName: '拨弦回响'
  },
  {
    id: 'suiyanjuxi', name: '碎岩巨犀', tier: 4, img: '/assets/followers/suiyanjuxi.png',
    desc: '皮肤像风化岩石的巨犀，每次呼吸都带着碎屑。',
    ability: '互动发起冲撞，直线冲击敌人，可打乱敌方站位。',
    idleName: '低首喘气', walkName: '踏地闷行', sitName: '伏地歇息', specialName: '碎岩冲撞'
  },

  // ------------------------- 传说（2）｜专属登场、独有交互 -------------------------
  {
    id: 'wanxiangshouwangzhe', name: '万相守望者', tier: 5, img: '/assets/followers/wanxiangshouwangzhe.png',
    desc: '披着镜面长袍的守望者，身后悬着无数光的切面。',
    ability: '多形态切换，坐下开启领域，改变全场判定规则；互动可选择领域效果。',
    idleName: '万相流转', walkName: '踏光巡行', sitName: '展开领域', specialName: '相位切换'
  },
  {
    id: 'suguangxianqu', name: '溯光先驱', tier: 5, img: '/assets/followers/suguangxianqu.png',
    desc: '由一圈光轮托起的白衣身影，像从已发生的时间里走出。',
    ability: '登场自带光效，互动可以回溯一次刚刚结算完毕的效果，一局仅一次。',
    idleName: '光轮悬停', walkName: '回溯步', sitName: '闭目回望', specialName: '溯光回溯'
  }
];

const SHOP_CONFIG = {
  coins: { win: 100, draw: 15, loss: 5 },
  card: {
    name: '角色卡匣', cost: 50, tenCost: 450, missRefundMin: 10, missRefundMax: 40, guaranteeMulti: true,
    poolLabel: '十五名角色 × 普 / 银 / 金三档'
  },
  follower: {
    name: '随从盲盒', cost: 60, fiveCost: 270, missRefundMin: 10, missRefundMax: 40, guaranteeMulti: true, pityCost: 3000, pityTier: 5,
    poolLabel: '普通 6 / 精良 6 / 稀有 4 / 史诗 3 / 传说 2'
  }
};

/** 短句 / 表情快捷轮盘。只允许从这张表里发送，不能自由打字。 */
const QUICK_CHAT = [
  { key: 'nice', text: '打得不错' },
  { key: 'interesting', text: '有意思' },
  { key: 'thinking', text: '我在思考' },
  { key: 'good', text: '好牌！' },
  { key: 'wait', text: '稍等一下' },
  { key: 'continue', text: '继续吧' },
  { key: 'smile', text: '😊', emoji: true },
  { key: 'thumb', text: '👍', emoji: true },
  { key: 'think', text: '🤔', emoji: true },
  { key: 'relax', text: '😌', emoji: true },
  { key: 'salute', text: '🫡', emoji: true },
  { key: 'party', text: '🎉', emoji: true }
];

const QUALITY_BY_ID = Object.fromEntries(CARD_QUALITIES.map(q => [q.id, q]));
const TIER_BY_NUMBER = Object.fromEntries(FOLLOWER_TIERS.map(t => [t.tier, t]));
const FOLLOWER_BY_ID = Object.fromEntries(FOLLOWERS.map(f => [f.id, f]));

module.exports = {
  LEGACY_FOLLOWERS,
  CARD_QUALITIES,
  FOLLOWER_TIERS,
  FOLLOWERS,
  QUALITY_BY_ID,
  TIER_BY_NUMBER,
  FOLLOWER_BY_ID,
  SHOP_CONFIG,
  QUICK_CHAT
};
