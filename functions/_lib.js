/* ============================================================
   Pages Functions 公共工具
   ------------------------------------------------------------
   注意：仓库是公开的，这里绝对不能出现任何密码 / 密钥。
   所有敏感值一律从环境变量读（Cloudflare 项目 Settings → Variables）：
     ADMIN_PASS  站长后台密码（必填，自己定，12 位以上）
   KV 绑定名：PAY_KV
   ============================================================ */

export const AMOUNT = 29.9;
export const KEEP_DAYS = 30;

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow'
    }
  });
}

/** 随机十六进制串（默认 16 字节 = 32 位十六进制，不可猜） */
export function rand(bytes = 16) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** 6 位人类可读单号：去掉 0/O/1/I 这类容易看错的字符 */
export function shortCode(len = 6) {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => A[x % A.length]).join('');
}

/** 等长比较，避免按字符提前返回泄露信息 */
export function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a || ''));
  const y = new TextEncoder().encode(String(b || ''));
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

/** 管理端鉴权：密码放在请求头 x-admin-pass 里（全站 HTTPS） */
export function isAdmin(request, env) {
  if (!env || !env.ADMIN_PASS) return false;
  return safeEqual(request.headers.get('x-admin-pass') || '', env.ADMIN_PASS);
}

/** 统一检查 KV 是否已绑定，未绑定给出可读错误 */
export function needKv(env) {
  if (!env || !env.PAY_KV) {
    return json({ error: 'kv_not_bound', hint: '请在 Cloudflare Pages 项目里绑定 KV，变量名 PAY_KV' }, 503);
  }
  return null;
}

export const orderKey = (id) => 'order:' + id;
export const codeKey = (c) => 'code:' + String(c).toUpperCase();
export const TTL = 60 * 60 * 24 * KEEP_DAYS;
