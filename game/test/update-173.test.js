'use strict';
/* 1.73.0 · 古华夏其余19张卡牌插画（从太极步起按序）+ 破阵槊/铁骑冲锋插画改为充满卡框 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { CARDS } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const ids = ['taijibu', 'shennongdan', 'weiweijiuzhao', 'taijinizhuan', 'jiedongfeng', 'bazhentu', 'shengdongjixi', 'fanjianji', 'qingxinling', 'jiguangliannu', 'yinyangjing', 'muyuan', 'sinan', 'liaoyuandongfeng', 'yinyangdaoxuan', 'yinghuoshouxin', 'beipingjunling', 'muniuliuma', 'xueshi'];
assert.deepEqual(ids, CARDS.filter(c => c.civ === 'cn' && c.kind !== 'unit').slice(2).map(c => c.id), '19张图严格按古华夏 catalog 从太极步开始到血食祭祀结束的顺序（不含1.85新增的玄枢阵盘单位卡）');
assert.equal(new Set(ids).size, 19);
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.73-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 19);
assert.deepEqual(mapping.map(m => m.id), ids);
assert.deepEqual(mapping.map(m => m.name), ['太极步', '神农丹', '围魏救赵', '太极逆转', '借东风', '八阵图', '声东击西', '反间计', '清心令', '机关连弩', '阴阳镜', '木鸢', '司南', '燎原东风', '阴阳倒悬', '荧惑守心', '北平军令', '木牛流马', '血食祭祀']);
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画等比例适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}
// 1.72 的两张插画：从 contain+模糊条改为 cover 充满卡框
const refit = JSON.parse(fs.readFileSync(path.join(backupRoot, 'refit-1.72.json'), 'utf8'));
assert.deepEqual(refit.ids, ['pozhensuo', 'tieqichongzhen']);
for (const id of refit.ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 });
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 });
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' 已从带模糊条的1.72版本改为满幅');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 满幅完整卡图已重制');
}
assert.match(mapping[0].desc, /太极架势/);
assert.equal(mapping[9].name, '机关连弩');
assert.equal(mapping[17].name, '木牛流马');
assert.match(mapping[18].desc, /青铜鼎/);
console.log('  ✓ 古华夏其余19张（太极步→血食祭祀）按序换上新插画；破阵槊/铁骑冲锋改为满幅铺满卡框。');
console.log('全部 1 组 1.73.0 古华夏卡牌插画更新测试通过。');
