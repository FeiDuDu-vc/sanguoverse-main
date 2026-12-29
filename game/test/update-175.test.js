'use strict';
/* 1.75.0 · 古埃及前20张卡牌插画（按用户顺序）替换 card-face 并重制完整卡图 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { CARDS } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const ids = ['mingji', 'fangfan', 'yongshengdao', 'wangji', 'tianping', 'shamu', 'wangzhezhisheng', 'shiguanchenmian', 'wangzhexingjun', 'jingzuixiang', 'minglangquanzhang', 'niebuhujia', 'yongshengshangguan', 'shengtuo', 'niluohelanfan', 'mingjiekaimen', 'zhushenchenmian', 'falaozhaoling', 'jingsixianghuo', 'xunzangyongzhao'];
assert.deepEqual(ids, CARDS.filter(c => c.civ === 'eg').slice(0, 20).map(c => c.id), '20张图严格对应古埃及 catalog 前20张（从冥击开始，至殉葬俑召）');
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
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.75-art');
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 20);
assert.deepEqual(mapping.map(m => m.id), ids);
assert.deepEqual(mapping.map(m => m.name), ['冥击', '防反', '永生祷', '亡祭反噬', '天平裁决', '沙幕封陵', '亡者之秤', '石棺沉眠', '亡者行军', '净罪香', '冥狼权杖', '涅布护甲', '永生圣棺', '圣驼坐骑', '尼罗河泛滥', '冥界开门', '诸神沉眠', '法老诏令', '净祀香火', '殉葬俑召']);
for (const id of ids) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' 插画满幅适配卡框为 720×550');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图为 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' card-face 已替换旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}
assert.match(mapping[0].desc, /阿努比斯/);
assert.equal(mapping[11].name, '涅布护甲');
assert.equal(mapping[19].name, '殉葬俑召');
assert.match(mapping[18].desc, /香炉/);
console.log('  ✓ 古埃及前20张（冥击→殉葬俑召）新插画已满幅放入卡框，完整卡图同步替换。');
console.log('全部 1 组 1.75.0 古埃及卡牌插画更新测试通过。');
