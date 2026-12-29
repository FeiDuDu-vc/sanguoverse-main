/* 潮藏 · 英雄行囊 — pure rules and data shared by the browser UI and Node tests.
   No DOM access lives here. UMD wrapper exposes window.TideInventoryCore / module.exports. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TideInventoryCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const VERSION = 1;
  const EQUIPMENT_SLOTS = Object.freeze(['helmet', 'weapon', 'armor', 'shield', 'boots', 'cloak', 'necklace', 'ring', 'special']);
  const SLOTS = Object.freeze([
    Object.freeze({ key: 'helmet', name: '头盔', glyph: '盔', empty: '待戴之盔' }),
    Object.freeze({ key: 'weapon', name: '武器', glyph: '刃', empty: '待持之兵' }),
    Object.freeze({ key: 'armor', name: '护甲', glyph: '甲', empty: '待披之甲' }),
    Object.freeze({ key: 'shield', name: '盾牌', glyph: '盾', empty: '待举之盾' }),
    Object.freeze({ key: 'boots', name: '战靴', glyph: '靴', empty: '待踏之靴' }),
    Object.freeze({ key: 'cloak', name: '披风', glyph: '氅', empty: '待曳之氅' }),
    Object.freeze({ key: 'necklace', name: '项链', glyph: '坠', empty: '待悬之坠' }),
    Object.freeze({ key: 'ring', name: '指环', glyph: '戒', empty: '待扣之戒' }),
    Object.freeze({ key: 'special', name: '神装', glyph: '神', empty: '待请之神' })
  ]);
  const SLOT_NAMES = Object.freeze(SLOTS.reduce((out, s) => { out[s.key] = s.name; return out; }, {}));
  const TYPES = Object.freeze(['equip', 'artifact', 'potion', 'scroll', 'material', 'quest']);
  const TYPE_NAMES = Object.freeze({ equip: '装备', artifact: '神器', potion: '药剂', scroll: '卷轴', material: '材料', quest: '任务物品' });
  const TYPE_ORDER = Object.freeze({ equip: 0, artifact: 1, potion: 2, scroll: 3, material: 4, quest: 5 });
  const SORT_KEYS = Object.freeze(['type', 'rarity', 'name']);
  const RARITY = Object.freeze({
    1: Object.freeze({ id: 1, name: '普通', color: '#9bafae' }),
    2: Object.freeze({ id: 2, name: '优良', color: '#79c79b' }),
    3: Object.freeze({ id: 3, name: '稀有', color: '#76b9ed' }),
    4: Object.freeze({ id: 4, name: '史诗', color: '#c59aee' }),
    5: Object.freeze({ id: 5, name: '传说', color: '#f2c774' })
  });
  const RARITY_NAMES = Object.freeze({ 1: '普通', 2: '优良', 3: '稀有', 4: '史诗', 5: '传说' });
  const STAT_KEYS = Object.freeze(['attack', 'defense', 'hp', 'mana', 'speed']);
  const STAT_NAMES = Object.freeze({ attack: '攻击', defense: '防御', hp: '生命', mana: '魔力', speed: '速度' });
  const DEFAULT_BASE = Object.freeze({ attack: 5, defense: 5, hp: 50, mana: 20, speed: 5 });

  /* Artifact sets are deliberately spread over different slots, so a 2-piece
     threshold can always be reached without touching another hero's gear. */
  const SETS = Object.freeze({
    tide_regalia: Object.freeze({
      name: '沧溟王权',
      lore: '王冠、胸甲与潮心同鸣，方能让万顷碧潮俯首。',
      thresholds: Object.freeze([
        Object.freeze({ count: 2, name: '潮声共鸣', effect: Object.freeze({ attack: 4, defense: 4 }), text: '攻击 +4，防御 +4' }),
        Object.freeze({ count: 3, name: '万潮来朝', effect: Object.freeze({ hp: 30, mana: 15, speed: 2 }), text: '生命 +30，魔力 +15，速度 +2' })
      ])
    }),
    bronze_guard: Object.freeze({
      name: '青铜守望',
      lore: '沉船上的最后两名守卫，仍背靠背守着同一道门。',
      thresholds: Object.freeze([
        Object.freeze({ count: 2, name: '不沉壁垒', effect: Object.freeze({ defense: 5, hp: 15 }), text: '防御 +5，生命 +15' })
      ])
    }),
    abyss_covenant: Object.freeze({
      name: '渊海契约',
      lore: '戟、氅、戒与心同契，向深渊借来一刻不灭的潮怒。',
      thresholds: Object.freeze([
        Object.freeze({ count: 2, name: '回响低语', effect: Object.freeze({ mana: 8, defense: 2 }), text: '魔力 +8，防御 +2' }),
        Object.freeze({ count: 4, name: '深渊加冕', effect: Object.freeze({ attack: 6, defense: 4, speed: 2, hp: 20 }), text: '攻击 +6，防御 +4，速度 +2，生命 +20' })
      ])
    })
  });

  const ITEMS = [
    /* ---- regular equipment: at least one item for every one of the 9 slots ---- */
    { id: 'rusted_helm', name: '盐蚀铁盔', type: 'equip', rarity: 1, slot: 'helmet', stats: { defense: 1, hp: 4 }, value: 18, icon: '锈', desc: '被海风啃出盐花的旧头盔，挡得住碎石，挡不住潮气。' },
    { id: 'pearl_diadem', name: '鲛珠额冠', type: 'equip', rarity: 3, slot: 'helmet', stats: { defense: 2, mana: 8, hp: 6 }, value: 120, icon: '珠', desc: '鲛人珠光在额前流转，照见潮汐将往何处去。' },
    { id: 'harbor_saber', name: '潮港弯刀', type: 'equip', rarity: 1, slot: 'weapon', stats: { attack: 2, speed: 1 }, value: 24, icon: '刀', desc: '潮港护卫的制式弯刀，刃口不新，却从未卷过。' },
    { id: 'coral_spear', name: '珊瑚长矛', type: 'equip', rarity: 2, slot: 'weapon', stats: { attack: 4, speed: 1 }, value: 55, icon: '矛', desc: '以赤珊瑚枝削成的长矛，轻得能听见浪的回声。' },
    { id: 'deepwhale_harpoon', name: '鲸骨鱼叉', type: 'equip', rarity: 4, slot: 'weapon', stats: { attack: 8, speed: 2 }, value: 280, icon: '叉', desc: '老捕鲸人留下的鱼叉，骨刺上仍缠着深海的水压。' },
    { id: 'kelp_tunic', name: '海藻短甲', type: 'equip', rarity: 1, slot: 'armor', stats: { defense: 2, hp: 5 }, value: 20, icon: '藻', desc: '晒干、压叠、再浸入桐油的海藻短甲，意外地坚韧。' },
    { id: 'barnacle_plate', name: '藤壶鳞甲', type: 'equip', rarity: 2, slot: 'armor', stats: { defense: 4, hp: 8, speed: -1 }, value: 62, icon: '鳞', desc: '沉船残片上长满的藤壶壳，被老匠人拼成了一副鳞甲。' },
    { id: 'tide_shell_shield', name: '潮贝圆盾', type: 'equip', rarity: 1, slot: 'shield', stats: { defense: 2, hp: 3 }, value: 22, icon: '贝', desc: '巨贝的半个壳，轻巧圆润，恰好能护住心口。' },
    { id: 'bronze_bulwark', name: '青铜壁垒', type: 'equip', rarity: 3, slot: 'shield', stats: { defense: 5, hp: 8, speed: -1 }, value: 135, icon: '壁', desc: '古代潮卫的塔盾，青铜绿锈下藏着不退的誓言。' },
    { id: 'reef_striders', name: '礁行靴', type: 'equip', rarity: 1, slot: 'boots', stats: { speed: 2, defense: 1 }, value: 26, icon: '礁', desc: '靴底嵌着细碎礁石，踩过湿滑的甲板也稳稳当当。' },
    { id: 'current_boots', name: '逐流长靴', type: 'equip', rarity: 2, slot: 'boots', stats: { speed: 3, mana: 4 }, value: 64, icon: '流', desc: '靴筒绣着逆流的银线，脚步会不自觉地快上半拍。' },
    { id: 'mist_cloak', name: '海雾斗篷', type: 'equip', rarity: 2, slot: 'cloak', stats: { defense: 1, speed: 2, mana: 5 }, value: 58, icon: '雾', desc: '浸过海雾的薄氅，披上后连呼吸都轻了几分。' },
    { id: 'sharktooth_necklace', name: '鲨齿项链', type: 'equip', rarity: 2, slot: 'necklace', stats: { attack: 2, defense: 1 }, value: 48, icon: '鲨', desc: '用最大那颗鲨齿磨成的坠子，据说能分走敌人的一点胆气。' },
    { id: 'nacre_necklace', name: '珠母项链', type: 'equip', rarity: 3, slot: 'necklace', stats: { hp: 10, mana: 10 }, value: 128, icon: '母', desc: '温润珠母映着柔光，稳住呼吸，也稳住体内的魔力。' },
    { id: 'barnacle_ring', name: '藤壶指环', type: 'equip', rarity: 1, slot: 'ring', stats: { defense: 1 }, value: 15, icon: '藤', desc: '一枚被海水磨圆的藤壶壳，不值钱，却比铜环更贴身。' },
    { id: 'tidecaller_ring', name: '唤潮戒', type: 'equip', rarity: 3, slot: 'ring', stats: { attack: 2, mana: 8 }, value: 132, icon: '潮', desc: '戒面刻着一弯极细的月牙，靠近海水时会微微发亮。' },
    { id: 'diving_bell', name: '深海铜钟', type: 'equip', rarity: 2, slot: 'special', stats: { defense: 2, mana: 4 }, value: 72, icon: '钟', desc: '潜水铜钟的迷你复制品，摇响时能听见远处的潮音。' },
    { id: 'storm_compass', name: '风暴罗盘', type: 'equip', rarity: 3, slot: 'special', stats: { speed: 2, attack: 2 }, value: 140, icon: '罗', desc: '指针不指北，只在风暴将至时指向敌军最薄弱的一侧。' },

    /* ---- artifacts (神装备): three collectible sets ---- */
    { id: 'abyss_crown', name: '沧溟王冠', type: 'artifact', rarity: 5, slot: 'helmet', setKey: 'tide_regalia', stats: { defense: 4, mana: 12, hp: 10 }, value: 680, icon: '冕', desc: '沉入海底的旧王朝王冠，潮水至今仍在向它行礼。' },
    { id: 'tide_aegis', name: '镇潮胸甲', type: 'artifact', rarity: 5, slot: 'armor', setKey: 'tide_regalia', stats: { defense: 8, hp: 20 }, value: 700, icon: '镇', desc: '甲片由退潮后留下的玄铁铸成，海兽的撞击也只能留下一道白痕。' },
    { id: 'tideheart_pendant', name: '潮心坠', type: 'artifact', rarity: 5, slot: 'necklace', setKey: 'tide_regalia', stats: { hp: 18, mana: 14 }, value: 620, icon: '心', desc: '凝成水滴形的潮心，贴近胸口时会与佩戴者的心跳同频。' },
    { id: 'bronze_wall_shield', name: '青铜守望盾', type: 'artifact', rarity: 4, slot: 'shield', setKey: 'bronze_guard', stats: { defense: 6, hp: 12 }, value: 340, icon: '铜', desc: '两名无名潮卫的盾，边缘的缺口与另一面严丝合缝。' },
    { id: 'watcher_greaves', name: '守望胫甲', type: 'artifact', rarity: 4, slot: 'boots', setKey: 'bronze_guard', stats: { defense: 3, speed: 3, hp: 6 }, value: 320, icon: '望', desc: '甲缝里嵌着已经石化的海盐，踏上战场便再没退过半步。' },
    { id: 'abyssal_trident', name: '渊海三叉戟', type: 'artifact', rarity: 5, slot: 'weapon', setKey: 'abyss_covenant', stats: { attack: 11, mana: 6 }, value: 760, icon: '戟', desc: '三根戟刃像是从深渊里伸出的獠牙，握柄永远带着刺骨凉意。' },
    { id: 'tideveil_cloak', name: '雾潮披风', type: 'artifact', rarity: 4, slot: 'cloak', setKey: 'abyss_covenant', stats: { defense: 3, speed: 4, mana: 8 }, value: 380, icon: '纱', desc: '雾气织成的披风，远看只像海面上一抹将散未散的潮痕。' },
    { id: 'echo_ring', name: '回响之戒', type: 'artifact', rarity: 4, slot: 'ring', setKey: 'abyss_covenant', stats: { attack: 3, mana: 10, speed: 1 }, value: 360, icon: '回', desc: '每一次潮响都会在戒中重复三遍，第三遍才化作可用的魔力。' },
    { id: 'leviathan_heart', name: '利维坦之心', type: 'artifact', rarity: 5, slot: 'special', setKey: 'abyss_covenant', stats: { hp: 25, attack: 5, defense: 3 }, value: 720, icon: '渊', desc: '一颗仍在缓慢搏动的巨兽之心，令人敬畏，也令人清醒。' },

    /* ---- consumables ---- */
    { id: 'minor_healing_potion', name: '潮露药剂', type: 'potion', rarity: 1, stats: {}, value: 15, icon: '露', effect: { type: 'heal', amount: 15, label: '潮露' }, desc: '一小瓶带着咸味的澄清潮露，饮下后伤口会慢慢收拢。' },
    { id: 'guard_brew', name: '镇海护心饮', type: 'potion', rarity: 2, stats: {}, value: 32, icon: '护', effect: { type: 'buff', stat: 'defense', amount: 2, duration: 3, label: '镇海' }, desc: '喝下去像吞了一小口稳重的海，接下来三回合防御 +2。' },
    { id: 'mana_tonic', name: '深海魔力饮', type: 'potion', rarity: 3, stats: {}, value: 70, icon: '魔', effect: { type: 'mana', amount: 20, label: '回魔' }, desc: '深蓝色气泡在瓶中缓缓上升，饮下后恢复 20 点魔力。' },
    { id: 'tide_elixir', name: '潮汐灵药', type: 'potion', rarity: 4, stats: {}, value: 160, icon: '灵', effect: { type: 'buff', stat: 'attack', amount: 4, duration: 3, label: '涨潮' }, desc: '潮汐最盛时封入瓶中的灵药，接下来三回合攻击 +4。' },
    { id: 'scroll_repair', name: '船骸修补卷', type: 'scroll', rarity: 1, stats: {}, value: 26, icon: '修', effect: { type: 'heal', amount: 25, label: '修补' }, desc: '绘着修补符文的旧卷轴，展开后恢复 25 点生命。' },
    { id: 'scroll_wave', name: '逐浪阵图', type: 'scroll', rarity: 2, stats: {}, value: 58, icon: '浪', effect: { type: 'buff', stat: 'speed', amount: 2, duration: 2, label: '逐浪' }, desc: '阵图上的浪线会在展开时自行游动，接下来两回合速度 +2。' },
    { id: 'scroll_iron_tide', name: '铁潮阵图', type: 'scroll', rarity: 3, stats: {}, value: 118, icon: '铁', effect: { type: 'book', skill: '铁潮阵', stat: 'defense', amount: 4, label: '铁潮阵' }, desc: '记录了铁潮阵的演练卷轴。交给英雄研习，可提升防御 4 点。' },
    { id: 'scroll_starfall', name: '星落秘卷', type: 'scroll', rarity: 5, stats: {}, value: 400, icon: '星', effect: { type: 'book', skill: '星落术', stat: 'mana', amount: 8, label: '星落术' }, desc: '星屑在卷轴上的字缝间闪烁。交给英雄研习，可提升魔力 8 点。' },

    /* ---- materials & quest items ---- */
    { id: 'pearl', name: '海珠', type: 'material', rarity: 1, stats: {}, value: 8, icon: '珠', desc: '潮间带最常见的炼金材料，圆润、微凉，仍带着海的气味。' },
    { id: 'coral_branch', name: '珊瑚枝', type: 'material', rarity: 2, stats: {}, value: 20, icon: '珊', desc: '赤红的分枝珊瑚，是炼金术士制作活血药剂的常用材料。' },
    { id: 'whale_bone', name: '鲸骨', type: 'material', rarity: 2, stats: {}, value: 24, icon: '骨', desc: '沉重而洁白的鲸骨，可以打磨成符文刻针。' },
    { id: 'abyss_ink', name: '渊墨', type: 'material', rarity: 3, stats: {}, value: 65, icon: '墨', desc: '取自深渊海沟的浓墨，写在羊皮纸上也不会被海水化开。' },
    { id: 'star_sand', name: '星砂', type: 'material', rarity: 4, stats: {}, value: 180, icon: '砂', desc: '只有退潮后的月夜才能淘到的细砂，每粒都像一小点坠落的星。' },
    { id: 'lost_logbook', name: '失踪者航海日志', type: 'quest', rarity: 2, stats: {}, value: 40, icon: '志', desc: '被海水泡得发胀的日志，最后一页只写着“它还在下面”。' },
    { id: 'map_fragment', name: '残潮海图', type: 'quest', rarity: 3, stats: {}, value: 90, icon: '图', desc: '绘着半条航线的海图残片，边缘恰好被潮水咬去一块。' },
    { id: 'sunken_seal', name: '沉王印', type: 'quest', rarity: 4, stats: {}, value: 320, icon: '印', desc: '刻着旧王朝徽记的沉重王印，是开启潮汐王庭密藏的凭信。' },
    { id: 'tide_key', name: '潮汐密匙', type: 'quest', rarity: 5, stats: {}, value: 500, icon: '钥', desc: '由潮心凝结成的钥匙，贴近海水时会自行转动。' }
  ];

  const ITEM_BY_ID = Object.create(null);
  for (const item of ITEMS) {
    if (ITEM_BY_ID[item.id]) throw new Error('重复的物品 id: ' + item.id);
    ITEM_BY_ID[item.id] = item;
  }

  let uidSeq = 0;
  function newUid(heroId) {
    uidSeq = (uidSeq + 1) % 0x7fffffff;
    return 'tci_' + String(heroId) + '_' + Date.now().toString(36) + '_' + uidSeq.toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }
  function fail(reason, message) {
    return { ok: false, reason: reason, message: message || reason };
  }
  function clone(value) {
    if (value == null || typeof value !== 'object') return value;
    return JSON.parse(JSON.stringify(value));
  }
  function positiveInt(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : 0;
  }
  function zeroStats() {
    const out = {};
    for (const key of STAT_KEYS) out[key] = 0;
    return out;
  }

  /**
   * Ensure and return the hero's own inventory. The equipment map always has
   * exactly the nine slots; every hero receives fresh arrays and equipment.
   */
  function ensureInventory(project, heroId) {
    if (!project || typeof project !== 'object') throw new TypeError('project 不能为空');
    if (heroId === undefined || heroId === null || heroId === '') throw new TypeError('heroId 不能为空');
    if (!project.inventories || typeof project.inventories !== 'object' || Array.isArray(project.inventories)) project.inventories = {};
    const key = String(heroId);
    let inv = project.inventories[key];
    if (!inv || typeof inv !== 'object' || Array.isArray(inv)) {
      inv = { equipment: {}, bag: [], storage: [], version: VERSION };
      project.inventories[key] = inv;
    }
    if (!inv.equipment || typeof inv.equipment !== 'object' || Array.isArray(inv.equipment)) inv.equipment = {};
    for (const slot of EQUIPMENT_SLOTS) {
      const value = inv.equipment[slot];
      if (typeof value !== 'string' || !value) inv.equipment[slot] = null;
    }
    for (const keyName of Object.keys(inv.equipment)) {
      if (!EQUIPMENT_SLOTS.includes(keyName)) delete inv.equipment[keyName];
    }
    if (!Array.isArray(inv.bag)) inv.bag = [];
    if (!Array.isArray(inv.storage)) inv.storage = [];
    if (!Number.isFinite(inv.version) || inv.version < 1) inv.version = VERSION;
    return inv;
  }

  function getItem(itemId) {
    return ITEM_BY_ID[itemId] || null;
  }

  function addStack(inv, heroId, itemId, qty) {
    let entry = inv.bag.find(e => e && e.itemId === itemId);
    if (entry) {
      entry.qty = (Number(entry.qty) || 0) + qty;
      return entry;
    }
    entry = { uid: newUid(heroId), itemId: itemId, qty: qty };
    inv.bag.push(entry);
    return entry;
  }

  /** Add an item stack to the hero's bag. */
  function addItem(project, heroId, itemId, qty) {
    const inv = ensureInventory(project, heroId);
    const amount = positiveInt(qty, 1);
    if (!amount) return fail('invalid-count', '数量必须是正整数');
    if (!ITEM_BY_ID[itemId]) return fail('unknown-item', '未知的物品 id: ' + itemId);
    const entry = addStack(inv, heroId, itemId, amount);
    return { ok: true, uid: entry.uid, entry: entry, qty: entry.qty };
  }

  /** True when the hero owns anything equipped or stored in either container. */
  function hasAnyItems(project, heroId) {
    const inv = ensureInventory(project, heroId);
    return inv.bag.length > 0 || inv.storage.length > 0 || EQUIPMENT_SLOTS.some(slot => !!inv.equipment[slot]);
  }

  /**
   * Equip one item from the bag. A successful equip replaces the current
   * occupant and returns it to the bag. Invalid slots/items do not mutate.
   */
  function equip(project, heroId, uid, slot) {
    const inv = ensureInventory(project, heroId);
    const index = inv.bag.findIndex(e => e && e.uid === uid);
    if (index < 0) return fail('not-found', '背包里没有这件物品');
    const entry = inv.bag[index];
    const item = ITEM_BY_ID[entry.itemId];
    if (!item) return fail('unknown-item', '未知的物品定义');
    if (item.type !== 'equip' && item.type !== 'artifact') return fail('not-equippable', '这件物品不能装备');
    const targetSlot = slot === undefined || slot === null || slot === '' ? item.slot : slot;
    if (!EQUIPMENT_SLOTS.includes(targetSlot)) return fail('invalid-slot', '没有这个装备槽位');
    if (item.slot !== targetSlot) return fail('slot-mismatch', '「' + item.name + '」只能装备在' + (SLOT_NAMES[item.slot] || '对应槽位'));
    const previous = inv.equipment[targetSlot] || null;
    if (Number(entry.qty) <= 1) inv.bag.splice(index, 1);
    else entry.qty = Number(entry.qty) - 1;
    inv.equipment[targetSlot] = item.id;
    if (previous) addStack(inv, heroId, previous, 1);
    return { ok: true, slot: targetSlot, itemId: item.id, previous: previous, uid: uid };
  }

  /** Unequip a slot into the hero's bag. */
  function unequip(project, heroId, slot) {
    const inv = ensureInventory(project, heroId);
    if (!EQUIPMENT_SLOTS.includes(slot)) return fail('invalid-slot', '没有这个装备槽位');
    const itemId = inv.equipment[slot];
    if (!itemId) return fail('empty', '这个槽位没有装备');
    inv.equipment[slot] = null;
    const entry = addStack(inv, heroId, itemId, 1);
    return { ok: true, slot: slot, itemId: itemId, uid: entry.uid };
  }

  /** Use one potion or scroll. Its effect object is returned for the caller. */
  function useItem(project, heroId, uid) {
    const inv = ensureInventory(project, heroId);
    const index = inv.bag.findIndex(e => e && e.uid === uid);
    if (index < 0) return fail('not-found', '背包里没有这件物品');
    const entry = inv.bag[index];
    const item = ITEM_BY_ID[entry.itemId];
    if (!item) return fail('unknown-item', '未知的物品定义');
    if ((item.type !== 'potion' && item.type !== 'scroll') || !item.effect) return fail('not-usable', '这件物品不能直接使用');
    const qty = Number(entry.qty) || 0;
    if (qty <= 1) inv.bag.splice(index, 1);
    else entry.qty = qty - 1;
    return { ok: true, uid: uid, itemId: item.id, effect: clone(item.effect), remaining: Math.max(0, qty - 1) };
  }

  /** Discard items from a bag stack. */
  function discard(project, heroId, uid, count) {
    const inv = ensureInventory(project, heroId);
    const amount = positiveInt(count, 1);
    if (!amount) return fail('invalid-count', '数量必须是正整数');
    const index = inv.bag.findIndex(e => e && e.uid === uid);
    if (index < 0) return fail('not-found', '背包里没有这件物品');
    const entry = inv.bag[index];
    const qty = Number(entry.qty) || 0;
    if (amount > qty) return fail('invalid-count', '丢弃数量超过了持有数量');
    const remaining = qty - amount;
    if (remaining === 0) inv.bag.splice(index, 1);
    else entry.qty = remaining;
    return { ok: true, uid: uid, itemId: entry.itemId, removed: amount, remaining: remaining };
  }

  function removeEntry(array, entry) {
    const i = array.indexOf(entry);
    if (i >= 0) array.splice(i, 1);
  }
  function moveStack(project, heroId, fromKey, toKey, uid, count) {
    const inv = ensureInventory(project, heroId);
    const amount = positiveInt(count, 1);
    if (!amount) return fail('invalid-count', '数量必须是正整数');
    const source = inv[fromKey];
    const target = inv[toKey];
    const entry = source.find(e => e && e.uid === uid);
    if (!entry) return fail('not-found', '没有找到要转移的物品');
    const qty = Number(entry.qty) || 0;
    if (amount > qty) return fail('invalid-count', '转移数量超过了持有数量');
    const existing = target.find(e => e && e.itemId === entry.itemId);
    let resultUid;
    if (existing) {
      existing.qty = (Number(existing.qty) || 0) + amount;
      resultUid = existing.uid;
      if (amount === qty) removeEntry(source, entry);
      else entry.qty = qty - amount;
    } else if (amount === qty) {
      removeEntry(source, entry);
      target.push(entry);
      resultUid = entry.uid;
    } else {
      entry.qty = qty - amount;
      const moved = { uid: newUid(heroId), itemId: entry.itemId, qty: amount };
      target.push(moved);
      resultUid = moved.uid;
    }
    return { ok: true, uid: resultUid, sourceUid: uid, itemId: entry.itemId, moved: amount };
  }

  /** Move part or all of a bag stack into storage. */
  function store(project, heroId, uid, count) {
    return moveStack(project, heroId, 'bag', 'storage', uid, count);
  }

  /** Move part or all of a storage stack back into the bag. */
  function takeFromStorage(project, heroId, uid, count) {
    return moveStack(project, heroId, 'storage', 'bag', uid, count);
  }

  function compareEntries(a, b, key) {
    const ia = ITEM_BY_ID[a.itemId] || {}, ib = ITEM_BY_ID[b.itemId] || {};
    let diff = 0;
    if (key === 'rarity') {
      diff = (ib.rarity || 0) - (ia.rarity || 0);
      if (diff) return diff;
      diff = (TYPE_ORDER[ia.type] || 0) - (TYPE_ORDER[ib.type] || 0);
      if (diff) return diff;
    } else if (key === 'name') {
      diff = String(ia.name || '').localeCompare(String(ib.name || ''), 'zh-CN');
      if (diff) return diff;
      diff = (ib.rarity || 0) - (ia.rarity || 0);
      if (diff) return diff;
    } else {
      diff = (TYPE_ORDER[ia.type] || 0) - (TYPE_ORDER[ib.type] || 0);
      if (diff) return diff;
      diff = (ib.rarity || 0) - (ia.rarity || 0);
      if (diff) return diff;
      diff = String(ia.name || '').localeCompare(String(ib.name || ''), 'zh-CN');
      if (diff) return diff;
    }
    return String(a.uid).localeCompare(String(b.uid));
  }

  /** Sort the bag in place (type / rarity / name); returns inv.bag. */
  function sortBag(project, heroId, sortKey) {
    const inv = ensureInventory(project, heroId);
    const key = SORT_KEYS.includes(sortKey) ? sortKey : 'type';
    inv.bag.sort((a, b) => compareEntries(a, b, key));
    return inv.bag;
  }

  function readHeroBase(hero) {
    if (!hero) return null;
    const candidates = [hero.baseStats, hero.stats, hero.attributes];
    for (const source of candidates) {
      if (!source || typeof source !== 'object') continue;
      let found = false;
      const out = {};
      for (const key of STAT_KEYS) {
        if (source[key] !== undefined && Number.isFinite(Number(source[key]))) { out[key] = Number(source[key]); found = true; }
      }
      if (found) return out;
    }
    let found = false;
    const out = {};
    for (const key of STAT_KEYS) {
      if (hero[key] !== undefined && Number.isFinite(Number(hero[key]))) { out[key] = Number(hero[key]); found = true; }
    }
    return found ? out : null;
  }

  function getHero(heroId) {
    const data = root && root.HT_DATA;
    const heroes = data && Array.isArray(data.heroes) ? data.heroes : [];
    return heroes.find(h => h && String(h.id) === String(heroId)) || null;
  }

  function getBaseStats(heroId, base) {
    const out = Object.assign({}, DEFAULT_BASE);
    if (base && typeof base === 'object') {
      for (const key of STAT_KEYS) {
        if (base[key] !== undefined && Number.isFinite(Number(base[key]))) out[key] = Number(base[key]);
      }
      return out;
    }
    const fromHero = readHeroBase(getHero(heroId));
    if (fromHero) for (const key of STAT_KEYS) if (fromHero[key] !== undefined) out[key] = fromHero[key];
    return out;
  }

  function setStatusesFor(inv) {
    return Object.keys(SETS).map(setKey => {
      const def = SETS[setKey];
      const members = ITEMS.filter(item => item.setKey === setKey).map(item => ({
        id: item.id, name: item.name, slot: item.slot, icon: item.icon,
        equipped: inv.equipment[item.slot] === item.id
      }));
      const count = members.filter(m => m.equipped).length;
      const thresholds = def.thresholds.map(t => ({
        count: t.count, name: t.name, effect: Object.assign({}, t.effect), text: t.text,
        active: count >= t.count
      }));
      return {
        key: setKey, name: def.name, lore: def.lore, count: count, total: members.length,
        members: members, memberIds: members.map(m => m.id), equippedIds: members.filter(m => m.equipped).map(m => m.id),
        thresholds: thresholds, activeEffects: thresholds.filter(t => t.active),
        next: thresholds.find(t => !t.active) || null
      };
    });
  }

  /** Set progress for every artifact set (equipped pieces only). */
  function getSetStatus(project, heroId) {
    const inv = ensureInventory(project, heroId);
    return setStatusesFor(inv);
  }

  /**
   * Aggregate base -> equipment -> active set bonuses -> total.
   * `base` (optional) overrides/augments HT_DATA.heroes hero stats.
   */
  function computeStats(project, heroId, base) {
    const inv = ensureInventory(project, heroId);
    const baseStats = getBaseStats(heroId, base);
    const equipmentBonus = zeroStats();
    for (const slot of EQUIPMENT_SLOTS) {
      const item = ITEM_BY_ID[inv.equipment[slot]];
      if (!item || !item.stats) continue;
      for (const key of STAT_KEYS) {
        if (item.stats[key] !== undefined && Number.isFinite(Number(item.stats[key]))) equipmentBonus[key] += Number(item.stats[key]);
      }
    }
    const sets = setStatusesFor(inv);
    const setBonus = zeroStats();
    for (const status of sets) {
      for (const threshold of status.thresholds) {
        if (!threshold.active) continue;
        for (const key of STAT_KEYS) {
          if (threshold.effect[key] !== undefined && Number.isFinite(Number(threshold.effect[key]))) setBonus[key] += Number(threshold.effect[key]);
        }
      }
    }
    const bonus = zeroStats();
    const total = zeroStats();
    for (const key of STAT_KEYS) {
      bonus[key] = equipmentBonus[key] + setBonus[key];
      total[key] = baseStats[key] + bonus[key];
    }
    return { heroId: String(heroId), base: baseStats, equipmentBonus: equipmentBonus, setBonus: setBonus, bonus: bonus, total: total, sets: sets };
  }

  function effectText(effect) {
    if (!effect) return '';
    if (effect.type === 'heal') return '恢复 ' + effect.amount + ' 点生命';
    if (effect.type === 'mana') return '恢复 ' + effect.amount + ' 点魔力';
    if (effect.type === 'buff') return (effect.label || '增益') + '：' + (STAT_NAMES[effect.stat] || effect.stat) + ' +' + effect.amount + '，持续 ' + (effect.duration || 1) + ' 回合';
    if (effect.type === 'book') return '研习「' + (effect.skill || '秘术') + '」：' + (STAT_NAMES[effect.stat] || effect.stat) + ' +' + effect.amount;
    return JSON.stringify(effect);
  }

  const STARTER_KIT = Object.freeze([
    Object.freeze(['harbor_saber', 1]), Object.freeze(['tide_shell_shield', 1]), Object.freeze(['kelp_tunic', 1]),
    Object.freeze(['reef_striders', 1]), Object.freeze(['minor_healing_potion', 2]),
    Object.freeze(['scroll_repair', 1]), Object.freeze(['pearl', 2])
  ]);

  /** Add the starter kit once per hero. Calling it again is a safe no-op. */
  function giveStarterKit(project, heroId) {
    const inv = ensureInventory(project, heroId);
    if (inv.starterKit) return { ok: true, alreadyGiven: true, added: [] };
    const added = [];
    for (const pair of STARTER_KIT) {
      const entry = addStack(inv, heroId, pair[0], pair[1]);
      added.push({ uid: entry.uid, itemId: pair[0], qty: pair[1] });
    }
    inv.starterKit = true;
    return { ok: true, alreadyGiven: false, added: added };
  }

  return {
    VERSION: VERSION,
    EQUIPMENT_SLOTS: EQUIPMENT_SLOTS, SLOTS: SLOTS, SLOT_NAMES: SLOT_NAMES,
    TYPES: TYPES, TYPE_NAMES: TYPE_NAMES, SORT_KEYS: SORT_KEYS,
    RARITY: RARITY, RARITY_NAMES: RARITY_NAMES,
    STAT_KEYS: STAT_KEYS, STAT_NAMES: STAT_NAMES, DEFAULT_BASE: DEFAULT_BASE,
    SETS: SETS, ITEMS: ITEMS, ITEM_BY_ID: ITEM_BY_ID, STARTER_KIT: STARTER_KIT,
    ensureInventory: ensureInventory, addItem: addItem, hasAnyItems: hasAnyItems,
    giveStarterKit: giveStarterKit, equip: equip, unequip: unequip,
    useItem: useItem, discard: discard, store: store, takeFromStorage: takeFromStorage,
    sortBag: sortBag, computeStats: computeStats, getSetStatus: getSetStatus,
    getBaseStats: getBaseStats, getItem: getItem, effectText: effectText
  };
});
