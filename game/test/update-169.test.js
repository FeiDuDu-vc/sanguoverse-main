'use strict';
/* 1.69.0 · 19 张巡刻者卡牌新插画（按用户图片顺序）替换 card-face 并重制完整卡图 cards/*.png */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ids = ['shici', 'shiyu', 'shixi', 'liexiyin', 'chijuan', 'shizhuan', 'kehenboli', 'jingzhilaolong', 'xuwendoupeng', 'shifa', 'jingshijing', 'shichaoyong', 'wangguning', 'canpianfenluo', 'kehengongzhen', 'xuhe', 'gukeshi', 'shijihui', 'shixuxuying'];
const names = ['时刺', '时愈', '时息', '裂隙引', '迟镌', '时转', '刻痕剥离', '静滞牢笼', '墟纹斗篷', '时筏', '静时晶', '时潮涌', '万古凝', '残片纷落', '刻痕共振', '墟核', '古刻石', '时祭徽', '时墟虚影'];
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.69-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 19);
assert.deepEqual(mapping.map(m => m.id), ids, '图片顺序严格对应 19 个巡刻者卡牌 ID');
assert.deepEqual(mapping.map(m => m.userName), ['时刺', '时愈', '时息', '裂隙引', '迟镌（用户写“时镌”）', '时转', '刻痕剥离', '静滞牢笼', '墟纹斗篷', '时筏', '静时晶', '时潮涌', '万古凝', '残片纷落', '刻痕共振', '墟核', '古刻石', '时祭徽', '时墟虚影']);
for (let i = 0; i < ids.length; i++) {
  const id = ids[i];
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画等比例适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
  assert.ok(names[i].length > 0);
}
assert.match(mapping[0].desc, /长枪/);
assert.match(mapping[4].desc, /时计殿/);
assert.match(mapping[11].desc, /巨浪/);
assert.match(mapping[13].desc, /纷落/);
assert.match(mapping[18].desc, /虚影/);
console.log('  ✓ 19 张巡刻者卡（时刺…时墟虚影）新插画已等比例放入卡框，完整卡图同步替换。');
console.log('全部 1 组 1.69.0 巡刻者卡牌插画更新测试通过。');
