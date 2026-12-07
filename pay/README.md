# /pay/ 付费取件的部署配置

这个目录（`pay/` + `functions/`）实现的流程：

```
买家点「扫码付款」
  → POST /api/order          服务端建单，返回 32 位订单号
  → 弹出收款码，买家扫码付款          ← 买家唯一的动作
  → 页面每 5 秒 GET /api/order/<id>   查状态
  → 站长收到到账通知，在 /pay/admin/ 点「已收款 · 放行」
  → 买家页面自动出现下载按钮（不用刷新、不用点任何东西）
  → GET /api/dl/<id>         校验 paid 后从 KV 吐出 zip
```

**买家全程不填任何东西**：没有备注码、没有提取码、没有订单号。
个人收款码不会向网页回报到账，所以中间那一下对账由站长在后台完成，
客户端保持零操作。

文件不在站点目录里，只存在 KV。所以绕过前端也拿不到。

## 三项云端配置（一次性）

都在 Cloudflare 面板 → **Workers & Pages → xcdym-site** 里做。

### 1. 建一个 KV 命名空间

Workers & Pages → **KV** → Create a namespace，名字随便（建议 `xcdym-pay`）。

### 2. 绑定到 Pages 项目

xcdym-site → **Settings → Functions → KV namespace bindings** → Add binding：

- Variable name：`PAY_KV`（必须一字不差）
- KV namespace：选刚建的那个

Production 和 Preview 各加一次。

### 3. 设后台密码

xcdym-site → **Settings → Environment variables** → Add：

- Variable name：`ADMIN_PASS`
- Value：强密码（存在仓库外的 `后台密码.txt`，别提交进仓库）
- Environment：Production

加完需要 **重新部署一次**（Deployments → Retry deployment，或再推一次代码）才生效。

## 上线后第一次要做的

1. 打开 `https://xcdym.com/pay/admin/`，输 `ADMIN_PASS`
2. 在页面底部「资源包」里上传 zip（下载时显示名写 `无线积分lovart.zip`）
3. 上传之前，就算确认了收款，买家点了也下不到东西

## 日常运营

收到微信/支付宝的到账通知 → 打开 `xcdym.com/pay/admin/` →「待确认」列表里看**下单时间**和「几分钟前」→ 跟你收到的到账时间对得上那一单，点「已收款 · 放行」。买家页面几秒内自动变成下载按钮。

对账靠时间，不靠备注码：

- 到账通知写 10:10，就找 10:10 上下那一单
- 列表按时间倒序，「刚刚」「2 分钟前」标得很明显
- 同一分钟有多单时，按顺序先后放行即可（金额都是 29.90，本来就分不出）

列表里会有一些没付款的待确认单（有人点开收款码又走了），跳过就行，
30 天后 KV 会自动过期清掉。

## 已知边界

- 个人收款码没有回调接口，所以「确认到账」这一步是人点的，不是自动的。这是个人码的物理限制，不是省了一步。
- 想连这一下都不要（付款后全自动交付），只能接第三方支付（爱发电代收、PayJS/虎皮椒这类个人可开的商户接口），届时用它们的回调直接改订单状态。
- KV 免费额度：读 10 万次/天、写 1000 次/天、存储 1 GB。这个量级完全够。
- 每次建单写 2 次 KV（订单本体 + 短号索引），所以理论上每天最多约 500 单。超过就换 D1。
- 下载是每次从 KV 现读，不是 CDN 缓存，1 MB 的包在几十毫秒级。

## 相关文件

| 文件 | 作用 |
|---|---|
| `functions/_lib.js` | 公共工具：随机号、等长比较、鉴权、KV 检查 |
| `functions/api/order.js` | 建单 |
| `functions/api/order/[id].js` | 查状态 |
| `functions/api/dl/[id].js` | 校验后下发文件 |
| `functions/api/admin/login.js` | 校验后台密码 |
| `functions/api/admin/orders.js` | 订单列表 + 确认/撤销 |
| `functions/api/admin/upload.js` | 上传资源包到 KV |
| `pay/admin/index.html` | 后台界面 |
| `_routes.json` | 限定 Functions 只接管 `/api/*` |
