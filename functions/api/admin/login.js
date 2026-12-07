import { json, isAdmin } from '../../_lib.js';

/* POST /api/admin/login
   只做一次密码校验，密码本身不落地、不返回、不在前端保存到 cookie。
   前端拿到 ok 之后把密码放在内存里，后续请求带 x-admin-pass 头。 */
export async function onRequestPost({ request, env }) {
  if (!env.ADMIN_PASS) {
    return json({ error: 'admin_pass_not_set', hint: '请在 Pages 项目设置环境变量 ADMIN_PASS' }, 503);
  }
  if (!isAdmin(request, env)) return json({ error: 'bad_pass' }, 401);
  return json({ ok: true });
}
