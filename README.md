# xcdym.com — 静态站点

纯前端，无后端、无构建步骤。上传即用。

## 目录

```
xcdym-site/
├── index.html          首页（面读 + 年历 + 小游戏）
├── style.css           全站深色主题
├── 2048.html / snake.html
├── 404.html
├── life/               我们的一生（照片指纹 → 双人年历）
├── face/               面读（MediaPipe 真读脸 → 年历）
│   ├── index.html
│   ├── face.css / face.js
│   ├── js/engine.js        年历引擎（与 life/ 同源）
│   ├── vendor/             Medipe 运行时（19MB，按需加载）
│   └── models/             人脸模型 3.6MB（按需加载）
├── _headers            Cloudflare Pages 用：长缓存 + wasm MIME
├── .nojekyll           防止 GitHub Pages 走 Jekyll
└── robots.txt
```

## 部署

### 方案 A：Cloudflare Pages（当前站点大概率是这个）

1. 把本目录内容推到仓库 `dadadhs/xcdym-site` 的**生产分支**（通常 `main`）。
2. Cloudflare Dashboard → Workers & Pages → 该项目 → 确认 Build output directory 为 `/`（或留空），框架预设选 None。
3. 推送后 1～2 分钟自动上线。推到其他分支只会生成预览链接，正式站不动。

### 方案 B：GitHub Pages

1. 推到 `main`，仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支 `main` / 目录 `/ (root)`。
2. 根目录的 `.nojekyll` 已就位，不用再处理。

### 顺带

- 首次部署后建议自检这两个地址返回 200 且 `Content-Type: application/wasm`：
  `https://xcdym.com/face/vendor/wasm/vision_wasm_internal.wasm`
  `https://xcdym.com/face/models/face_landmarker.task`
- 只改文案时，改 `face/face.js` 里的 `SHAPES`、`palaces`、`DIMS` 三处即可。
- 年历引擎 `js/engine.js` 与 `life/engine.js` 是同一份，改一处要同步另一处。
