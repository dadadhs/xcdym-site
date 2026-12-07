import { json, rand, shortCode, needKv, orderKey, codeKey, TTL, AMOUNT } from '../_lib.js';

/* POST /api/order
   创建一个待支付订单，返回订单号 id 和给站主看的短号 code。
   ------------------------------------------------------------
   客户侧不需要填任何东西：扫码付款 → 页面自动等待 → 站主确认到账 → 自动解锁。
   code 只是站主在后台对账用的内部短号，买家完全不用看见。 */
export async function onRequestPost({ request, env }) {
  const kvErr = needKv(env);
  if (kvErr) return kvErr;

  let body = {};
  try { body = await request.json(); } catch (e) { /* 允许空体 */ }

  const id = rand(16);
  const code = shortCode(6);
  const created = Date.now();
  const order = {
    id,
    code,
    status: 'pending',
    amount: AMOUNT,
    created,
    paidAt: null,
    note: String(body.note || '').slice(0, 80),
    ua: (request.headers.get('user-agent') || '').slice(0, 120)
  };

  await env.PAY_KV.put(orderKey(id), JSON.stringify(order), { expirationTtl: TTL });
  // 短号 → 订单号，后台可用短号反查
  await env.PAY_KV.put(codeKey(code), id, { expirationTtl: TTL });

  return json({ ok: true, id, code, amount: order.amount, created });
}
