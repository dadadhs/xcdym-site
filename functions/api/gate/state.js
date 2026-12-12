/* ============================================================
   门禁管理接口的转发口

   为什么需要这一层：
     门禁小程序跑在 workers.dev 上，而 workers.dev 在国内被 DNS 污染，
     上位机（本机）连不上。主站 xcdym.com 是通的，所以由主站转发一次。

   安全性：
     这里不存也不校验任何密码。管理员密钥原样转给门禁小程序，
     由它比对 —— 所以公开仓库里依然没有任何秘密。
   ============================================================ */

const GATE_API = 'https://xcdym-gate.1250204914.workers.dev';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization,content-type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-max-age': '86400'
};

function reply(body, status) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS }
  });
}

export async function onRequest(context) {
  const { request, env } = context;
  const api = (env && env.GATE_API) || GATE_API;

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET' && request.method !== 'POST') return reply(JSON.stringify({ error: '不支持的请求方法。' }), 405);

  try {
    const response = await fetch(api + '/state', {
      method: request.method,
      headers: {
        'content-type': 'application/json',
        authorization: request.headers.get('Authorization') || '',
        'user-agent': 'xcdym-gate/1.0'
      },
      body: request.method === 'POST' ? await request.text() : undefined,
      signal: AbortSignal.timeout(8000)
    });
    return reply(await response.text(), response.status);
  } catch (error) {
    return reply(JSON.stringify({ error: '门禁服务暂时连不上，请稍后再试。' }), 503);
  }
}
