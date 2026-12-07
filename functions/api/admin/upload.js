import { json, isAdmin, needKv } from '../../_lib.js';

/* POST /api/admin/upload  multipart: file=<zip> & name=<下载时显示的文件名>
   把资源包存进 KV（键 file:pack），静态目录里不再放 zip。
   KV 单值上限 25 MiB，1 MB 级的包没问题。 */
export async function onRequestPost({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'unauthorized' }, 401);
  const kvErr = needKv(env);
  if (kvErr) return kvErr;

  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('multipart/form-data')) return json({ error: 'need_multipart' }, 400);

  const form = await request.formData();
  const file = form.get('file');
  const displayName = String(form.get('name') || '').trim();

  if (!file || typeof file === 'string') return json({ error: 'no_file' }, 400);
  if (file.size > 24 * 1024 * 1024) {
    return json({ error: 'too_large', size: file.size, hint: 'KV 单值上限 25 MiB' }, 413);
  }

  const buf = await file.arrayBuffer();
  const name = displayName || file.name || 'xcdym-pack.zip';

  await env.PAY_KV.put('file:pack', buf);
  await env.PAY_KV.put('file:meta', JSON.stringify({
    name,
    size: buf.byteLength,
    uploadedAt: Date.now(),
    sha256: await sha256Hex(buf)
  }));

  return json({ ok: true, name, size: buf.byteLength });
}

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
