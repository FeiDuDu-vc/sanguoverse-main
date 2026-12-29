'use strict';
/* 1.76.0 · 剩余3张古埃及卡：来世献祭 / 月神谕示 / 木乃伊（木乃伊透明抠图，无背景） */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { CARDS, CARD_BY_ID } = require('../lib/catalog');
const root = path.join(__dirname, '..');
const backupRoot = path.join(root, '..', 'ops', 'backups', 'before-1.76-art');
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex');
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
// Tiny 8-bit non-interlaced RGBA PNG reader, just enough to verify alpha transparency in the committed assets.
function decodeRGBA(buf) {
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  assert.equal(buf[24], 8); assert.equal(buf[25], 6, 'PNG color type must be RGBA'); assert.equal(buf[28], 0, 'non-interlaced');
  let pos = 8; const idats = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    if (type === 'IDAT') idats.push(buf.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idats)); const bpp = 4, stride = w * 4, out = Buffer.alloc(h * stride); let rp = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[rp++];
    for (let x = 0; x < stride; x++) {
      const v = raw[rp++];
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? out[(y - 1) * stride + x - bpp] : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else assert.equal(filter, 0);
      out[y * stride + x] = (v + pred) & 255;
    }
  }
  return { w, h, alphaAt: (x, y) => out[y * stride + x * 4 + 3] };
}

assert.deepEqual(CARDS.filter(c => c.civ === 'eg').map(c => c.id), ['mingji', 'fangfan', 'yongshengdao', 'wangji', 'tianping', 'shamu', 'wangzhezhisheng', 'shiguanchenmian', 'wangzhexingjun', 'jingzuixiang', 'minglangquanzhang', 'niebuhujia', 'yongshengshangguan', 'shengtuo', 'niluohelanfan', 'mingjiekaimen', 'zhushenchenmian', 'falaozhaoling', 'jingsixianghuo', 'xunzangyongzhao', 'laishixianji', 'yueshenyushi', 'mummy']);
const mapping = JSON.parse(fs.readFileSync(path.join(backupRoot, 'mapping.json'), 'utf8'));
assert.equal(mapping.length, 3);
assert.deepEqual(mapping.map(m => m.id), ['laishixianji', 'yueshenyushi', 'mummy']);
assert.equal(mapping[0].name, '来世献祭');
assert.equal(mapping[1].name, '月神谕示');
assert.equal(mapping[2].name, '木乃伊');

for (const id of ['laishixianji', 'yueshenyushi']) {
  const face = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', id + '.jpg'));
  assert.deepEqual(jpegSize(face), { w: 720, h: 550 }, id + ' card-face 720×550 满幅');
  const full = fs.readFileSync(path.join(root, 'public', 'assets', 'cards', id + '.png'));
  assert.deepEqual(pngSize(full), { w: 900, h: 1260 }, id + ' 完整卡图 900×1260');
  assert.notEqual(hash(face), hash(fs.readFileSync(path.join(backupRoot, 'card-face', id + '.jpg'))), id + ' 新插画不同于旧图');
  assert.notEqual(hash(full), hash(fs.readFileSync(path.join(backupRoot, 'cards', id + '.png'))), id + ' 完整卡图已同步替换');
}

// 木乃伊：card-face 是 720×550 透明 PNG；cards/mummy.png 是紧裁透明立绘，用于木乃伊槽与随从渲染
const mArt = decodeRGBA(fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', 'mummy.png')));
assert.deepEqual({ w: mArt.w, h: mArt.h }, { w: 720, h: 550 });
assert.equal(mArt.alphaAt(0, 0), 0, '木乃伊卡框插画背景透明（不是矩形底色）');
assert.equal(mArt.alphaAt(360, 275) > 200, true, '木乃伊主体不透明');
const mCut = decodeRGBA(fs.readFileSync(path.join(root, 'public', 'assets', 'cards', 'mummy.png')));
assert.deepEqual({ w: mCut.w, h: mCut.h }, { w: 251, h: 511 });
assert.equal(mCut.alphaAt(0, 0), 0, '立绘外角透明');
assert.equal(mCut.alphaAt(132, 428), 0, '双腿之间的封闭背景也已扣除（不是白洞）');
assert.equal(mCut.alphaAt(50, 250), 255, '主体绷带仍为不透明');
assert.ok(mCut.alphaAt(80, 250) > 0, '主体边缘保留抗锯齿/绿光半透明过渡');
const mummyFallback = fs.readFileSync(path.join(root, 'public', 'assets', 'card-face', 'mummy.jpg'));
assert.deepEqual(jpegSize(mummyFallback), { w: 720, h: 550 });
assert.notEqual(hash(mummyFallback), hash(fs.readFileSync(path.join(backupRoot, 'card-face', 'mummy.jpg'))), '旧jpg已换成新构图/不放旧图');
assert.equal(CARD_BY_ID.mummy.faceExt, 'png', '木乃伊卡框读取透明PNG');
assert.equal(CARD_BY_ID.mummy.img, '/assets/cards/mummy.png');
const app = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
assert.match(app, /c\.faceExt \|\| 'jpg'/, 'tcardFaceInnerHtml 支持透明 PNG 扩展名');
assert.match(app, /mummy-slot filled[\s\S]{0,200}assets\/cards\/mummy\.png/, '木乃伊槽直接使用透明立绘');
const css = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
assert.match(css, /\.mummy-slot img\{[^}]*object-fit:contain/, '立绘槽用 contain 完整显示透明立绘');
console.log('  ✓ 来世献祭/月神谕示新图满幅替换；木乃伊透明抠图完成（外背景+封闭空隙都透明），木乃伊槽与图鉴改用透明PNG。');
console.log('全部 1 组 1.76.0 古埃及最后3张及木乃伊透明立绘测试通过。');
