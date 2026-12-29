'use strict';
/* 1.67.0 · 14 张工业卡牌新插画已按卡框比例替换 card-face，并同步重制完整卡图 cards/*.png */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ids = ['tielutongche', 'dundazuoye', 'bagongtinggong', 'fanbudangban', 'zhengqitiaosu', 'jixiejianxiu', 'meikuangkaicai', 'gaoyaxiefang', 'gongchangmaoyan', 'jingjijieji', 'guolu', 'yunmeichexiang', 'meiyanbiri', 'liushuixian'];
assert.equal(new Set(ids).size, 14);

function pngSize(buf) {
  assert.equal(buf.readUInt32BE(0), 0x89504e47);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Error('no JPEG SOF marker');
}
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex');
const mapping = JSON.parse(fs.readFileSync(path.join(root, '..', 'ops', 'backups', 'before-1.67-art', 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 14);
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画按 .pc-art 比例等比例适配为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图按 300×420 卡框3倍渲染为900×1260');
  const beforeFace = fs.readFileSync(path.join(root, '..', 'ops', 'backups', 'before-1.67-art', 'card-face', id + '.jpg'));
  const beforeFull = fs.readFileSync(path.join(root, '..', 'ops', 'backups', 'before-1.67-art', 'cards', id + '.png'));
  assert.notEqual(hash(face), hash(beforeFace), id + ' card-face 已替换旧插画');
  assert.notEqual(hash(full), hash(beforeFull), id + ' 完整卡图也已同步替换');
}
assert.equal(mapping.find(m => m.id === 'dundazuoye').desc, 'blacksmith hammering on an anvil');
assert.equal(mapping.find(m => m.id === 'tielutongche').desc, 'train station with steam locomotive and luggage porters');
assert.equal(mapping.find(m => m.id === 'liushuixian').desc, 'automated factory assembly line with robotic arms');
console.log('  ✓ 14 张工业卡新插画已识别并替换：card-face 720×550 等比例适配卡框图像位；cards 900×1260 完整卡图同步换新。');
console.log('全部 1 组 1.67.0 工业卡牌插画更新测试通过。');
