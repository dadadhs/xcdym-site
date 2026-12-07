import { json, needKv, orderKey } from '../../_lib.js';

/* GET / HEAD /api/dl/:id
   只有订单状态为 paid 才吐出文件。文件本体存在 KV 的 file:pack，
   静态目录里没有这个 zip，所以绕过前端也拿不到。 */
async function build(params, env, headOnly) {
  const kvErr = needKv(env);
  if (kvErr) return kvErr;

  const id = String(params.id || '');
  if (!/^[a-f0-9]{32}$/.test(id)) return json({ error: 'bad_id' }, 400);

  const raw = await env.PAY_KV.get(orderKey(id));
  if (!raw) return json({ error: 'not_found' }, 404);

  const o = JSON.parse(raw);
  if (o.status !== 'paid') {
    return json({ error: 'unpaid', status: o.status }, 402);
  }

  const metaRaw = await env.PAY_KV.get('file:meta');
  const meta = metaRaw ? JSON.parse(metaRaw) : null;
  if (!meta || !meta.name) {
    return json({ error: 'file_missing', hint: '站长还没上传资源包' }, 503);
  }

  const asciiName = 'xcdym-pack.zip';
  const utf8Name = encodeURIComponent(meta.name);

  // HEAD 只回头，不读文件体，浏览器和下载器探测时也拿不到内容
  if (headOnly) {
    return new Response(null, {
      headers: {
        'content-type': 'application/zip',
        'content-length': String(meta.size || 0),
        'content-disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
        'cache-control': 'private, no-store, max-age=0',
        'x-robots-tag': 'noindex, nofollow'
      }
    });
  }

  const buf = await env.PAY_KV.get('file:pack', 'arrayBuffer');
  if (!buf) return json({ error: 'file_missing' }, 503);

  // 记一笔下载，站长后台能看到（同一订单只记首次）
  if (!o.firstDl) {
    o.firstDl = Date.now();
    await env.PAY_KV.put(orderKey(id), JSON.stringify(o), { expirationTtl: 60 * 60 * 24 * 30 });
  }

  return new Response(buf, {
    headers: {
      'content-type': 'application/zip',
      'content-length': String(buf.byteLength),
      'content-disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
      'cache-control': 'private, no-store, max-age=0',
      'x-robots-tag': 'noindex, nofollow'
    }
  });
}

export async function onRequestGet({ params, env }) {
  return build(params, env, false);
}

export async function onRequestHead({ params, env }) {
  return build(params, env, true);
}
