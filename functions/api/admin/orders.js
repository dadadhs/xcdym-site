import { json, isAdmin, needKv, codeKey, orderKey } from '../../_lib.js';

/* GET /api/admin/orders?status=pending|paid|all
   列出最近订单。KV 没有前缀扫描以外的查询能力，靠 list 拿键再逐个读。 */
export async function onRequestGet({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'unauthorized' }, 401);
  const kvErr = needKv(env);
  if (kvErr) return kvErr;

  const url = new URL(request.url);
  const want = url.searchParams.get('status') || 'pending';
  const limit = Math.min(Number(url.searchParams.get('limit') || 50), 200);

  const listed = await env.PAY_KV.list({ prefix: 'order:', limit: 1000 });
  const ids = listed.keys.map((k) => k.name.slice(6));

  const orders = [];
  for (const id of ids) {
    const raw = await env.PAY_KV.get(orderKey(id));
    if (!raw) continue;
    const o = JSON.parse(raw);
    if (want !== 'all' && o.status !== want) continue;
    orders.push(o);
  }
  orders.sort((a, b) => (b.created || 0) - (a.created || 0));

  const shown = orders.slice(0, limit);

  // 顺手把资源包元信息带回去，后台显示「已上传 / 未上传」
  const metaRaw = await env.PAY_KV.get('file:meta');
  const meta = metaRaw ? JSON.parse(metaRaw) : null;

  return json({
    ok: true,
    total: orders.length,
    file: meta,
    orders: shown.map((o) => ({
      id: o.id,
      code: o.code,
      status: o.status,
      amount: o.amount,
      created: o.created,
      paidAt: o.paidAt,
      firstDl: o.firstDl || null,
      note: o.note || ''
    }))
  });
}

/* POST /api/admin/orders  body: { code | id, action }
   action = paid | pending | closed
   站长收到到账通知后，按「下单时间」对上那一单点放行；
   买家页面几秒内自动变成下载按钮，客户侧不需要任何输入。 */
export async function onRequestPost({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'unauthorized' }, 401);
  const kvErr = needKv(env);
  if (kvErr) return kvErr;

  let body = {};
  try { body = await request.json(); } catch (e) { return json({ error: 'bad_body' }, 400); }

  const action = String(body.action || '');
  if (!['paid', 'pending', 'closed'].includes(action)) return json({ error: 'bad_action' }, 400);

  let id = String(body.id || '');
  if (!id) {
    const c = String(body.code || '').toUpperCase().replace(/\s/g, '');
    if (!c) return json({ error: 'no_target' }, 400);
    const mapped = await env.PAY_KV.get(codeKey(c));
    if (!mapped) return json({ error: 'code_not_found' }, 404);
    id = mapped;
  }

  const raw = await env.PAY_KV.get(orderKey(id));
  if (!raw) return json({ error: 'not_found' }, 404);

  const o = JSON.parse(raw);
  o.status = action;
  o.paidAt = action === 'paid' ? Date.now() : (o.paidAt || null);
  await env.PAY_KV.put(orderKey(id), JSON.stringify(o), { expirationTtl: 60 * 60 * 24 * 30 });

  return json({ ok: true, id, status: o.status });
}
