'use strict';
/* 1.85.0 · 【玄枢阵盘】成为古华夏单位卡牌（卡面简写/详情完整）；新图更新玄枢阵盘+蒸汽弩炮+铁甲推车+自动纺纱机 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { CARDS, CARD_BY_ID, SUMMONS } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.85-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));

// 新卡数据：华夏单位卡、图鉴可看、不进入牌组/奖励池；完整详情与卡面短描述分离。
const x = CARD_BY_ID.xuanzu;
assert(x, '玄枢阵盘应作为卡牌存在');
assert.equal(x.name, '玄枢阵盘'); assert.equal(x.civ, 'cn'); assert.equal(x.kind, 'unit'); assert.equal(x.hp, 2);
assert.equal(x.count, 0); assert.equal(x.deckable, undefined, '不是可组入牌组的可选牌');
assert.equal(CARDS.length, 146); assert.equal(CARDS.filter(c => c.kind === 'unit').length, 7);
assert.equal(CARDS.filter(c => c.kind !== 'unit').length, 139);
assert.equal(CARD_BY_ID.xuanzu, x);
assert.equal(x.shortDesc.includes('2机括布设'), true); assert.equal(x.shortDesc.includes('上限3'), true);
assert.equal(x.shortDesc.includes('锋矢/玄甲/奇门'), true);
assert(x.desc.includes('在出牌阶段消耗 2 点机括布设'));
for (const word of ['锋矢阵', '玄甲阵', '奇门阵', '反震', '返还 1 点机括']) assert(x.desc.includes(word), '详情应包含：' + word);
assert(x.desc.length > x.shortDesc.length * 2, '详情页应明显比卡面简写更完整');
assert(x.flavor.includes('枢动'));

// 卡牌与召唤物互相绑定：召唤物用新卡图；继续使用专属玄枢阵盘图标作为场上标记。
assert.equal(SUMMONS.xuanzu.cardId, 'xuanzu');
assert.equal(SUMMONS.xuanzu.img, '/assets/cards/xuanzu.png');
assert.equal(SUMMONS.xuanzu.tokenImg, '/assets/cn/xuanzu.svg');

// 卡面渲染取 shortDesc，详情页还是完整 desc。
assert(appSrc.includes('${esc(c.shortDesc || c.desc || \'\')}'), '卡面优先短描述');
assert(appSrc.includes('<div class="card-desc">${esc(c.desc)}</div>'), '详情页仍使用完整 desc');

// 用户提供的四张图都已经按 mapping 识别、备份并替换成卡牌素材。
assert.equal(mapping.length, 4);
assert.deepEqual(mapping.map(m => m.slot), [1, 2, 3, 4]);
assert.deepEqual(mapping.map(m => m.cardId), ['xuanzu', 'ballista', 'ironcart', 'spinner']);
assert.deepEqual(mapping.map(m => m.name), ['玄枢阵盘', '蒸汽弩炮', '铁甲推车', '自动纺纱机']);
function pngSize(buf) { assert.equal(buf.readUInt32BE(0), 0x89504e47); return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('no JPEG SOF');
}
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex');
for (const { cardId } of mapping) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', cardId + '.jpg'));
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', cardId + '.png'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, cardId + ' card-face应为720×550');
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, cardId + ' cards应为900×1260');
  if (cardId !== 'xuanzu') {
    assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', cardId + '.jpg'))), cardId + ' 新插画卡面已替换旧图');
    assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', cardId + '.png'))), cardId + ' 完整卡图已替换旧图');
  }
  assert(fs.existsSync(path.join(root, '..', 'ops', 'art-inputs', '1.85', cardId + '.png')), cardId + ' 用户原图已留存');
}
assert(fs.existsSync(path.join(root, 'public', 'assets', 'cards', 'xuanzu.png')));
assert(fs.existsSync(path.join(root, 'public', 'assets', 'card-face', 'xuanzu.jpg')));

console.log('  ✓ 1.85 玄枢阵盘华夏卡牌/卡面简写/完整详情/四张新插画素材 测试通过。');
