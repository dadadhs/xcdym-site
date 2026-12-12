/* ============================================================
   主站门禁（密码页）——只拦网页，不拦 /api/*

   开关和密码存在一个独立的小程序里（xcdym-gate，与收件箱完全隔离），
   上位机面板改完立刻生效，不需要重新部署这个仓库。
   仓库是公开的，这里没有任何密码——校验一律在服务端完成。

   几条硬规则：
     1) /api/* 一律放行 —— 下单、付款、下载、站长后台都不受影响；
     2) 静态资源放行 —— 拦的是页面，CSS/图片没拦的必要；
     3) 门禁关闭、或校验服务连不上时一律放行 —— 宁可少挡一次，
        也不让整站因为一个接口超时变成打不开。
   ============================================================ */

const GATE_API = 'https://xcdym-gate.1250204914.workers.dev';
const COOKIE = 'xc_gate';
const ASSET = /\.(?:css|js|mjs|json|map|txt|xml|ico|png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf|mp3|mp4|webm|zip|pdf)$/i;

function readCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

/** 问一句门禁小程序：要不要拦、这个密码对不对。失败返回 null（调用方按放行处理）。 */
async function ask(api, path, body) {
  try {
    const response = await fetch(api + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': 'xcdym-gate/1.0' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000)
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (error) {
    return null;
  }
}

function gatePage(error = '', status = 200) {
  const note = error
    ? `<p class="err">${error.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</p>`
    : '<p class="hint">这个站点暂时只对站长开放。</p>';
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>需要密码 · xcdym.com</title>
<style>
:root{--bg:#0b0d12;--panel:#141922;--line:#242c3a;--text:#e9eef6;--muted:#94a0b4;--accent:#f6821f}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;
  background:radial-gradient(900px 500px at 50% -10%,#1c2536 0%,transparent 60%),var(--bg);
  color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.card{width:100%;max-width:360px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:28px 24px}
.brand{font-size:13px;letter-spacing:.14em;color:var(--muted);text-transform:uppercase;margin:0 0 14px}
h1{font-size:20px;margin:0 0 6px;font-weight:600}
.hint{color:var(--muted);font-size:13px;margin:0 0 20px;line-height:1.6}
.err{color:#ff8c7a;font-size:13px;margin:0 0 16px}
input{width:100%;padding:12px 14px;border-radius:10px;border:1px solid var(--line);background:#0f141c;
  color:var(--text);font-size:15px;outline:none}
input:focus{border-color:var(--accent)}
button{width:100%;margin-top:14px;padding:12px 14px;border:0;border-radius:10px;cursor:pointer;
  background:var(--accent);color:#1a1206;font-size:15px;font-weight:600}
button:active{filter:brightness(.94)}
.foot{margin-top:18px;font-size:11px;color:#5d6a7d;text-align:center}
</style>
</head>
<body>
  <form class="card" method="post">
    <p class="brand">xcdym<span style="color:var(--accent)">.com</span></p>
    <h1>输入访问密码</h1>
    ${note}
    <input type="password" name="password" placeholder="密码" autocomplete="current-password" autofocus required>
    <button type="submit">进入</button>
    <p class="foot">仅站长本人可访问</p>
  </form>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      'x-frame-options': 'DENY'
    }
  });
}

export async function onRequest(context) {
  const { request, next, env } = context;
  const url = new URL(request.url);

  // 1) 接口全部放行：付款、下载、站长后台、以及网站自己的表单接口
  if (url.pathname.startsWith('/api/')) return next();
  // 2) 静态资源放行（拦页面就够了）
  if (ASSET.test(url.pathname)) return next();
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) return next();

  const api = (env && env.GATE_API) || GATE_API;
  // 3) 提交密码
  if (request.method === 'POST') {
    let form = null;
    try {
      form = await request.clone().formData();
    } catch (error) {
      form = null;
    }
    // 不是门禁这张表单（没有 password 字段）就原样放行，免得劫持站点自己的提交
    if (!form || form.get('password') === null) return next();
    const password = String(form.get('password') || '');
    const result = await ask(api, '/login', { password });
    if (!result) return gatePage('校验服务暂时连不上，请稍后再试。', 503);
    if (result.enabled === false) return next(); // 门禁刚好被关掉了
    if (result.ok) {
      return new Response(null, {
        status: 303,
        headers: {
          location: url.pathname + url.search,
          'set-cookie': `${COOKIE}=${result.token}; Path=/; Max-Age=${result.maxAge || 2592000}; HttpOnly; Secure; SameSite=Lax`,
          'cache-control': 'no-store'
        }
      });
    }
    return gatePage(result.error || '密码不对，再试一次。', result.limited ? 429 : 401);
  }

  // 4) 普通访问：问一下要不要拦
  const state = await ask(api, '/check', { token: readCookie(request, COOKIE) });
  if (!state || state.enabled === false || state.allow) return next();
  return gatePage();
}
