'use strict';
/* 1.84.0 · 管理员玩家信息自动隐藏AI测试号 + 修改金币 + 删除账号 + 清理AI测试号 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isHiddenAdminTestAccount, normalizeAdminCoins } = require('../lib/admin-users');
const root = path.join(__dirname, '..');
const serverSrc = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');

// 截图里的 AI 测试账号全部命中隐藏规则；普通玩家/管理员不隐藏。
for (const name of ['AIMock862391', 'AI162815409', 'AI161125818', 'AI160522272', 'AI159396190', 'AI159305955', 'AITUI84799305', 'AIT84773223', 'aitestmxzdpey9']) {
  assert.equal(isHiddenAdminTestAccount({ username: name, admin: false }), true, name + ' 应隐藏');
}
for (const name of ['VC', '老大的ID', 'TigerSAYHiQwQ', '望东枝', 'tttttt', 'Jin', 'Aimer', 'AIven', '玩家1']) {
  assert.equal(isHiddenAdminTestAccount({ username: name, admin: false }), false, name + ' 不应被误隐藏');
}
assert.equal(isHiddenAdminTestAccount({ username: 'AI123456', admin: true }), false, '管理员不隐藏');

// 金币校验：只接受 0..999999999 的整数（也接受 input 传来的数字字符串）。
assert.deepEqual(normalizeAdminCoins(0), { ok: true, coins: 0 });
assert.deepEqual(normalizeAdminCoins('123456'), { ok: true, coins: 123456 });
for (const bad of ['', ' ', '-1', '1.5', 'abc', null, undefined, true, '1000000000', 'Infinity']) {
  const r = normalizeAdminCoins(bad); assert.equal(r.ok, false, '非法金币应拒绝: ' + String(bad));
}

// 服务端：overview只返回非隐藏账号并给出hiddenTestCount；有改金币/删号/清理端点。
assert(serverSrc.includes("const { isHiddenAdminTestAccount, normalizeAdminCoins } = require('./lib/admin-users');"));
assert(serverSrc.includes('const hiddenTestCount = allUsers.filter(isHiddenAdminTestAccount).length;'));
assert(serverSrc.includes('const usersList = allUsers.filter(u => !isHiddenAdminTestAccount(u)).map(adminUserView);'));
assert(serverSrc.includes("pathname === '/api/admin/users/coins' && method === 'POST'"));
assert(serverSrc.includes("pathname === '/api/admin/users/delete' && method === 'POST'"));
assert(serverSrc.includes("pathname === '/api/admin/cleanup-test-accounts' && method === 'POST'"));
assert(serverSrc.includes('target.coins = checked.coins;') && serverSrc.includes('pushUser(target.id)'));
assert(serverSrc.includes('if (!removed.ok) throw new HttpError(removed.status || 400, removed.error || \'删除账号失败\');'));
assert(serverSrc.includes('const candidates = [...usersById.values()].filter(isHiddenAdminTestAccount);'));
assert(serverSrc.includes('for (const [token, sess] of [...sessions])') && serverSrc.includes('sessions.delete(token)'));
assert(serverSrc.includes('u.friends = u.friends.filter(id => id !== target.id);'));
assert(serverSrc.includes('if (target.admin) return { ok: false, status: 400, error: \'管理员账号不能被删除\' };'));

// 客户端：只渲染非隐藏数据；管理员信息页面有金币输入、保存、删除、清理按钮及确认。
assert(appSrc.includes('hiddenTestCount: Number(data.hiddenTestCount) || 0'));
assert(appSrc.includes('class="admin-user-actions"'));
assert(appSrc.includes('data-admin-coin-input="${esc(p.id)}"'));
assert(appSrc.includes("'admin-save-coins': async (el) =>"));
assert(appSrc.includes("'admin-delete-user': (el) =>"));
assert(appSrc.includes("'admin-cleanup-test': () =>"));
assert(appSrc.includes('已自动隐藏 ${hiddenTestCount} 个 AI 测试账号'));
assert(appSrc.includes("api('/api/admin/users/coins'") && appSrc.includes("api('/api/admin/users/delete'") && appSrc.includes("api('/api/admin/cleanup-test-accounts'"));
assert(appSrc.includes('该操作不可恢复，会同时解除好友关系并让其退出登录'));
assert(cssSrc.includes('.admin-user-actions') && cssSrc.includes('.admin-coin-edit') && cssSrc.includes('.admin-hidden-note'));

console.log('  ✓ 1.84 管理员隐藏AI测试号 / 修改金币 / 删除账号 / 清理AI测试号 测试通过。');
