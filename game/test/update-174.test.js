'use strict';
/* 1.74.0 · 通用两张牌新插画：别想要了 / 万物不侵（用户上传顺序） */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { CARDS } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const ids = ['chuniwuqi', 'wanwubuqin'];
assert.deepEqual(ids, CARDS.filter(c => c.civ === 'universal').map(c => c.id), '通用目录顺序：别想要了 → 万物不侵');
function pngSize(buf) { assert.equal(buf.readUInt32BE(0), 0x89504e47); return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.74-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 2);
assert.deepEqual(mapping.map(m => m.id), ids);
assert.deepEqual(mapping.map(m => m.name), ['别想要了', '万物不侵']);
assert.match(mapping[0].desc, /黑甲骑士/);
assert.match(mapping[1].desc, /符环/);
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画满幅适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}
console.log('  ✓ 通用两张牌已识别并按序替换：别想要了、万物不侵；新插画满幅铺满卡框。');
console.log('全部 1 组 1.74.0 通用卡牌插画更新测试通过。');
