'use strict';
/* 1.71.0 · 余下 2 张汐渊卡新插画：鲸歌回响（用户写“鲸鱼回响”）/ 汐潮虚影 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ids = ['jinggehuiqi', 'chaoxuying'];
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.71-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.deepEqual(mapping.map(m => m.id), ids);
assert.equal(mapping[0].userName, '鲸鱼回响（游戏内“鲸歌回响”）');
assert.equal(mapping[1].userName, '汐潮虚影');
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画等比例适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}
assert.match(mapping[0].desc, /海兽/);
assert.match(mapping[1].desc, /潮灵/);
console.log('  ✓ 鲸歌回响、汐潮虚影的新插画已等比例放入卡框，完整卡图同步替换。');
console.log('全部 1 组 1.71.0 汐渊卡牌插画更新（最后2张）测试通过。');
