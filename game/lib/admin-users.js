'use strict';

// 管理员后台自动隐藏的 AI/自动化测试账号：账号名以 AI 开头并带数字，
// 或使用 AIMock / AItest / AITUI 之类测试前缀（当前数据里的小写 aitest... 也匹配）。
const ADMIN_HIDDEN_TEST_NAME_RE = /^ai(?:mock|test|tui|[a-z0-9_-]*\d)/i;
const ADMIN_COIN_MAX = 999999999;

function isHiddenAdminTestAccount(user) {
  return !!(user && !user.admin && ADMIN_HIDDEN_TEST_NAME_RE.test(String(user.username || '')));
}

function normalizeAdminCoins(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return { ok: false, error: '请输入要设置的金币数' };
  if (typeof value === 'string' && !value.trim()) return { ok: false, error: '请输入要设置的金币数' };
  const coins = Number(value);
  if (!Number.isFinite(coins) || !Number.isInteger(coins) || coins < 0 || coins > ADMIN_COIN_MAX) {
    return { ok: false, error: `金币必须是 0 到 ${ADMIN_COIN_MAX} 之间的整数` };
  }
  return { ok: true, coins };
}

module.exports = { isHiddenAdminTestAccount, normalizeAdminCoins, ADMIN_HIDDEN_TEST_NAME_RE, ADMIN_COIN_MAX };
