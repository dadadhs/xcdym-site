import { json, needKv, orderKey } from '../../_lib.js';

/* GET /api/order/:id
   买家页面轮询用。只回状态，不泄露任何文件信息。 */
export async function onRequestGet({ params, env }) {
  const kvErr = needKv(env);
  if (kvErr) return kvErr;

  const id = String(params.id || '');
  if (!/^[a-f0-9]{32}$/.test(id)) return json({ error: 'bad_id' }, 400);

  const raw = await env.PAY_KV.get(orderKey(id));
  if (!raw) return json({ error: 'not_found' }, 404);

  const o = JSON.parse(raw);
  return json({
    ok: true,
    status: o.status,      // pending | paid | closed
    amount: o.amount,
    code: o.code,
    created: o.created,
    paidAt: o.paidAt
  });
}
