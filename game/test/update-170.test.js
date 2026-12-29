'use strict';
/* 1.70.0 · 20 张汐渊卡牌新插画（按用户图片顺序）替换 card-face 并重制完整卡图 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const ids = ['langji', 'xizhang', 'yongxi', 'anliu', 'chaoxun', 'luoxi', 'shenyuanhuixiang', 'qianchao', 'tuichaoqingsha', 'sanchaji', 'beilinkai', 'fanyingzhou', 'yuexiluo', 'dachaohangjiang', 'haiwulongzhao', 'yuanwo', 'chaoxigongming', 'jiaoshibaolei', 'xihe', 'yuezhichaijing'];
assert.equal(new Set(ids).size, 20);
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.70-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 20);
assert.deepEqual(mapping.map(m => m.id), ids, '图片顺序严格对应 20 个汐渊卡牌 ID');
assert.deepEqual(mapping.map(m => m.userName), ['浪击', '鳞障（游戏内“汐障”）', '涌息', '暗流', '潮汛', '落汐', '深渊回响', '潜潮', '退潮清沙', '三叉戟破浪（游戏内“三叉戟·破浪”）', '贝鳞铠', '帆影舟', '月汐螺', '大潮横江', '海雾笼罩', '渊涡', '潮汐共鸣', '礁石壁垒', '汐核', '月之潮晶']);
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画等比例适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}
assert.match(mapping[0].desc, /巨浪/);
assert.match(mapping[1].desc, /鱼鳞甲壳/);
assert.match(mapping[6].desc, /深海怪兽/);
assert.match(mapping[9].desc, /三叉戟/);
assert.match(mapping[15].desc, /涡/);
assert.match(mapping[19].desc, /潮晶/);
console.log('  ✓ 20 张汐渊卡（浪击…月之潮晶）新插画已等比例放入卡框，完整卡图同步替换。');
console.log('全部 1 组 1.70.0 汐渊卡牌插画更新测试通过。');
