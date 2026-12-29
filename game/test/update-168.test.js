'use strict';
/* 1.68.0 · 余下 6 张工业卡新插画：麦粥补给/大雾封锁/轨道突进/蒸汽锻锤/铸铁板甲/流水作业 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ids = ['maizhoubuji', 'dawufengsuo', 'guidaotujin', 'zhengqichui', 'zhutiebanjia', 'liushuizuoye'];
assert.equal(new Set(ids).size, 6);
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.68-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 6);
assert.deepEqual(mapping.map(m => m.id), ids, '用户上传顺序：麦粥补给→大雾封锁→铁轨突进→蒸汽顿锤→铸板铁甲→流水作业（标准卡名/ID 映射）');
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画等比例适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}
assert.equal(mapping[0].desc, '工人在锅炉房端着一碗热麦粥');
assert.match(mapping[2].desc, /雪中工业城街道/);
assert.match(mapping[4].desc, /铸铁路甲/);
console.log('  ✓ 6 张工业卡（麦粥补给/大雾封锁/轨道突进/蒸汽锻锤/铸铁板甲/流水作业）新插画已等比例放入卡框，完整卡图同步替换。');
console.log('全部 1 组 1.68.0 工业卡牌插画更新（第二轮6张）测试通过。');
