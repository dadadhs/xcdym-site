/* 每年一张配图：全部在浏览器里画，照片不离开这台设备
 * - prepare(): 用本地 selfie_segmenter 把人从照片里抠出来（失败则退化为柔边椭圆裁切）
 * - paint():   把人像叠到手绘场景上，配年份与一句话
 */
window.FacePortrait = (function () {
  'use strict';

  var BUNDLE = './vendor/vision_bundle.mjs';
  var WASM_DIR = './vendor/wasm';
  var MODEL = './models/selfie_segmenter.tflite';
  var BG_DIR = './bg/';

  // 以本脚本位置推算站点根，避免动态 import 按 js/ 目录解析
  (function () {
    var self = document.currentScript && document.currentScript.src;
    if (!self) return;
    var base = new URL('../', self).href;
    BUNDLE = base + 'vendor/vision_bundle.mjs';
    WASM_DIR = base + 'vendor/wasm';
    MODEL = base + 'models/selfie_segmenter.tflite';
    BG_DIR = base + 'bg/';
  })();

  /* ---------------- 风景背景 ---------------- */
  /* 按情绪分三组：顺境用开阔向上的景，平淡用日常景，低谷用安静清冷的景
     图片全部是本地资源（CC/AI 生成后压缩，无第三方请求） */
  var BG_GROUPS = {
    up: ['02_city', '03_peak', '04_road', '08_forest'],
    mix: ['01_beach', '05_roof', '06_field', '09_plane'],
    down: ['07_rain', '10_star', '11_cabin', '12_lake']
  };
  var bgCache = {};
  var bgCursor = {};

  function loadBg(name) {
    if (bgCache[name]) return bgCache[name];
    var p = new Promise(function (res) {
      var im = new Image();
      im.decoding = 'async';
      im.onload = function () { bgCache[name] = im; res(im); };
      im.onerror = function () { bgCache[name] = null; res(null); };
      im.src = BG_DIR + name + '.webp';
    });
    bgCache[name] = p;
    return p;
  }

  // 预加载全部背景；任何一张失败都不影响整体
  function warmup() {
    var all = [];
    Object.keys(BG_GROUPS).forEach(function (k) {
      BG_GROUPS[k].forEach(function (n) {
        all.push(loadBg(n).catch(function () { return null; }));
      });
    });
    return Promise.all(all);
  }

  function resetBgs() { bgCursor = {}; }

  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rngOf(num) {
    var a = num >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 按情绪组轮流取图，同组内不重复；调用前 resetBgs() 可从头开始
  function bgFor(tone) {
    var grp = BG_GROUPS[tone] || BG_GROUPS.mix;
    var key = tone || 'mix';
    var r = rngOf(hashStr(key));
    var order = grp.slice();
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var t = order[i]; order[i] = order[j]; order[j] = t;
    }
    var n = bgCursor[key] || 0;
    bgCursor[key] = n + 1;
    var name = order[n % order.length];
    var got = bgCache[name];
    return (got && got.naturalWidth) ? got : null;
  }

  // canvas 的 fill 改成 fill+描边，手绘元素叠在照片上时是线框而非色块
  function strokeProxy(ctx) {
    if (typeof Proxy === 'undefined') return ctx;
    return new Proxy(ctx, {
      get: function (t, k) {
        if (k === 'fill') {
          return function () { t.fill(); t.stroke(); };
        }
        var v = t[k];
        return typeof v === 'function' ? v.bind(t) : v;
      }
    });
  }

  var segPromise = null;
  function getSegmenter() {
    if (segPromise) return segPromise;
    segPromise = (async function () {
      var mod = await import(BUNDLE);
      var fileset = await mod.FilesetResolver.forVisionTasks(WASM_DIR);
      var opts = {
        baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true
      };
      try {
        return await mod.ImageSegmenter.createFromOptions(fileset, opts);
      } catch (e) {
        opts.baseOptions.delegate = 'CPU';
        return await mod.ImageSegmenter.createFromOptions(fileset, opts);
      }
    })();
    segPromise.catch(function () { segPromise = null; });
    return segPromise;
  }

  function mk(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  /* 上身的取景框：以脸部框为基准往外扩 */
  function bodyBox(sw, sh, box) {
    var fh = box.h * sh;
    var cx = (box.x + box.w / 2) * sw;
    var top = box.y * sh - fh * 0.85;
    var bottom = (box.y + box.h) * sh + fh * 1.7;
    var half = fh * 1.25;
    var x0 = Math.max(0, cx - half), x1 = Math.min(sw, cx + half);
    var y0 = Math.max(0, top), y1 = Math.min(sh, bottom);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  async function cutout(src, box) {
    var sw = src.width, sh = src.height;
    var seg = await getSegmenter();
    var res = seg.segment(src);
    var mask = res.confidenceMasks && res.confidenceMasks[0];
    if (!mask) throw new Error('no-mask');
    var mw = mask.width, mh = mask.height;
    var arr = mask.getAsFloat32Array();

    var md = mk(sw, sh);
    var mctx = md.getContext('2d');
    var img = mctx.createImageData(sw, sh);
    var d = img.data;
    for (var y = 0; y < sh; y++) {
      var my = Math.min(mh - 1, (y * mh / sh) | 0);
      for (var x = 0; x < sw; x++) {
        var mx = Math.min(mw - 1, (x * mw / sw) | 0);
        var v = arr[my * mw + mx];
        var a = (v - 0.22) / 0.32;              // 25%→75% 之间做过渡
        a = a < 0 ? 0 : a > 1 ? 1 : a;
        var i = (y * sw + x) * 4;
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
        d[i + 3] = (a * 255) | 0;
      }
    }
    mctx.putImageData(img, 0, 0);

    // 边缘羽化
    var soft = mk(sw, sh);
    var sctx = soft.getContext('2d');
    sctx.filter = 'blur(' + Math.max(1, Math.round(sw / 260)) + 'px)';
    sctx.drawImage(md, 0, 0);

    var out = mk(sw, sh);
    var octx = out.getContext('2d');
    octx.drawImage(src, 0, 0);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(soft, 0, 0);

    var b = bodyBox(sw, sh, box);
    var cropped = mk(b.w, b.h);
    cropped.getContext('2d').drawImage(out, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    if (res.close) res.close();
    return cropped;
  }

  /* 退化方案：不抠图，做柔边椭圆取景，仍然只在本机画 */
  function ellipsePortrait(src, box) {
    var sw = src.width, sh = src.height;
    var b = bodyBox(sw, sh, box);
    var c = mk(b.w, b.h);
    var g = c.getContext('2d');
    g.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    // 用径向渐变做柔和遮罩
    var m = mk(b.w, b.h);
    var mg = m.getContext('2d');
    var rg = mg.createRadialGradient(b.w / 2, b.h * 0.44, Math.min(b.w, b.h) * 0.26,
      b.w / 2, b.h * 0.5, Math.max(b.w, b.h) * 0.62);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.62, 'rgba(255,255,255,.96)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    mg.fillStyle = rg;
    mg.fillRect(0, 0, b.w, b.h);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(m, 0, 0);
    return c;
  }

  async function prepare(src, box) {
    if (!src || !box) return null;
    try {
      var c = await cutout(src, box);
      var probe = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      var opaque = 0;
      for (var i = 3; i < probe.length; i += 4 * 37) { if (probe[i] > 128) opaque++; }
      if (opaque < 12) throw new Error('empty-mask');
      return { canvas: c, w: c.width, h: c.height, cut: true };
    } catch (e) {
      console.warn('[face] 抠图退回椭圆取景：', e && e.message);
      var f = ellipsePortrait(src, box);
      return { canvas: f, w: f.width, h: f.height, cut: false };
    }
  }

  /* ---------------- 场景 ---------------- */
  /* 每组自绘并自行 fill，调用方只负责设定默认颜色与 beginPath */
  function dot(g, cx, cy, r) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }

  var MOTIF = {
    /* 工位：显示器 + 桌面 + 两条腿 */
    desk: function (g, cx, cy, s) {
      g.beginPath();
      g.rect(cx - s * 0.30, cy - s * 0.42, s * 0.60, s * 0.40);   // 屏幕
      g.fill();
      g.beginPath();
      g.rect(cx - s * 0.05, cy - s * 0.04, s * 0.10, s * 0.09);   // 支架
      g.rect(cx - s * 0.52, cy + s * 0.05, s * 1.04, s * 0.08);   // 桌面
      g.rect(cx - s * 0.46, cy + s * 0.13, s * 0.07, s * 0.36);   // 左腿
      g.rect(cx + s * 0.39, cy + s * 0.13, s * 0.07, s * 0.36);   // 右腿
      g.fill();
    },
    /* 台阶 + 上行箭头 */
    rise: function (g, cx, cy, s) {
      g.beginPath();
      g.rect(cx - s * 0.54, cy + s * 0.30, s * 0.36, s * 0.26);
      g.rect(cx - s * 0.18, cy + s * 0.12, s * 0.36, s * 0.44);
      g.rect(cx + s * 0.18, cy - s * 0.06, s * 0.36, s * 0.62);
      g.fill();
      g.beginPath();
      g.rect(cx + s * 0.36, cy - s * 0.16, s * 0.08, s * 0.14);   // 箭头柄
      g.moveTo(cx + s * 0.40, cy - s * 0.44);
      g.lineTo(cx + s * 0.58, cy - s * 0.16);
      g.lineTo(cx + s * 0.22, cy - s * 0.16);
      g.closePath();
      g.fill();
    },
    /* 房子：屋顶与屋身分开，屋顶更实 */
    home: function (g, cx, cy, s) {
      g.beginPath();
      g.rect(cx - s * 0.44, cy - s * 0.02, s * 0.88, s * 0.50);   // 屋身
      g.fill();
      g.beginPath();
      g.moveTo(cx, cy - s * 0.56);
      g.lineTo(cx + s * 0.58, cy + s * 0.02);
      g.lineTo(cx - s * 0.58, cy + s * 0.02);
      g.closePath();
      g.fill();
      g.save();
      g.globalAlpha = 0.55;
      g.beginPath();
      g.rect(cx - s * 0.11, cy + s * 0.18, s * 0.22, s * 0.30);   // 门
      g.fill();
      g.restore();
    },
    /* 婴儿床：栏杆 + 两个轮子 + 床铃 */
    crib: function (g, cx, cy, s) {
      g.beginPath();
      g.rect(cx - s * 0.52, cy - s * 0.02, s * 0.10, s * 0.46);
      g.rect(cx + s * 0.42, cy - s * 0.02, s * 0.10, s * 0.46);
      g.rect(cx - s * 0.52, cy - s * 0.02, s * 1.04, s * 0.08);
      g.rect(cx - s * 0.52, cy + s * 0.38, s * 1.04, s * 0.07);
      for (var i = 1; i < 5; i++) {
        g.rect(cx - s * 0.52 + i * s * 0.21, cy + s * 0.04, s * 0.05, s * 0.36);
      }
      g.fill();
      dot(g, cx - s * 0.40, cy + s * 0.52, s * 0.06);
      dot(g, cx + s * 0.40, cy + s * 0.52, s * 0.06);
      g.save();
      g.globalAlpha = 0.7;
      g.beginPath();
      g.rect(cx - s * 0.01, cy - s * 0.30, s * 0.02, s * 0.28);   // 床铃支架
      g.fill();
      dot(g, cx, cy - s * 0.30, s * 0.08);
      g.restore();
    },
    /* 圆桌 + 两把椅子 */
    table: function (g, cx, cy, s) {
      g.beginPath();
      g.moveTo(cx - s * 0.52, cy + s * 0.02);
      g.ellipse(cx, cy + s * 0.02, s * 0.52, s * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.rect(cx - s * 0.05, cy + s * 0.02, s * 0.10, s * 0.40);
      g.rect(cx - s * 0.28, cy + s * 0.40, s * 0.56, s * 0.06);
      g.rect(cx - s * 0.70, cy - s * 0.04, s * 0.16, s * 0.16);   // 左椅
      g.rect(cx - s * 0.70, cy + s * 0.12, s * 0.055, s * 0.24);
      g.rect(cx + s * 0.54, cy - s * 0.04, s * 0.16, s * 0.16);   // 右椅
      g.rect(cx + s * 0.645, cy + s * 0.12, s * 0.055, s * 0.24);
      g.fill();
    },
    /* 向远处收的路 + 太阳 */
    road: function (g, cx, cy, s) {
      g.beginPath();
      g.moveTo(cx - s * 0.62, cy + s * 0.52);
      g.lineTo(cx - s * 0.10, cy - s * 0.34);
      g.lineTo(cx + s * 0.10, cy - s * 0.34);
      g.lineTo(cx + s * 0.62, cy + s * 0.52);
      g.closePath();
      g.fill();
      g.save();
      g.globalAlpha = 0.65;
      g.beginPath();
      g.rect(cx - s * 0.02, cy - s * 0.30, s * 0.04, s * 0.20);
      g.rect(cx - s * 0.03, cy + s * 0.00, s * 0.06, s * 0.18);
      g.rect(cx - s * 0.045, cy + s * 0.24, s * 0.09, s * 0.22);
      g.fill();
      g.restore();
      dot(g, cx + s * 0.60, cy - s * 0.42, s * 0.14);
    },
    /* 一摞书 + 台灯 */
    book: function (g, cx, cy, s) {
      g.beginPath();
      g.rect(cx - s * 0.50, cy + s * 0.30, s * 0.86, s * 0.11);
      g.rect(cx - s * 0.44, cy + s * 0.17, s * 0.78, s * 0.11);
      g.rect(cx - s * 0.36, cy + s * 0.04, s * 0.66, s * 0.11);
      g.fill();
      g.save();
      g.globalAlpha = 0.8;
      g.beginPath();
      g.rect(cx + s * 0.52, cy - s * 0.06, s * 0.05, s * 0.34);   // 灯杆
      g.rect(cx + s * 0.36, cy + s * 0.26, s * 0.34, s * 0.05);   // 灯座
      g.fill();
      g.beginPath();
      g.moveTo(cx + s * 0.54, cy - s * 0.34);
      g.lineTo(cx + s * 0.74, cy - s * 0.10);
      g.lineTo(cx + s * 0.34, cy - s * 0.10);
      g.closePath();
      g.fill();
      g.restore();
    }
  };

  var PALETTE = {
    up: { a: '#22180f', b: '#0e0906', accent: '#e08a55', ink: '#fbf3e7', dim: 'rgba(251,243,231,.62)' },
    mix: { a: '#1d1a17', b: '#0d0b0a', accent: '#c6a983', ink: '#f7f1e8', dim: 'rgba(247,241,232,.6)' },
    down: { a: '#12181c', b: '#080b0d', accent: '#7fa2bb', ink: '#eef3f7', dim: 'rgba(238,243,247,.58)' }
  };

  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function wrap(g, text, maxW) {
    var out = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (g.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; }
      else cur += ch;
    }
    if (cur) out.push(cur);
    return out.slice(0, 3);
  }

  /* o: { year, age, tone, scene, line, portrait } */
  function paint(canvas, o) {
    var W = o.w || 320, H = o.h || 210;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (o.dpr) dpr = o.dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    var g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    var pal = PALETTE[o.tone] || PALETTE.mix;
    var photo = (o.bg && o.bg.naturalWidth) ? o.bg : null;

    if (photo) {
      /* 照片打底：铺满 + 虚化 + 压暗 + 统一冷暖
         背景必须虚：人像是肩部以上的特写，实景清楚会显得人比山大，虚掉才像景深 */
      var iw = photo.naturalWidth, ih = photo.naturalHeight;
      var sc = Math.max(W / iw, H / ih);
      var dw = iw * sc, dh = ih * sc;

      var bw = Math.max(6, Math.round(W / 4));
      var bh = Math.max(6, Math.round(H / 4));
      var bcv = mk(Math.round(bw * dpr), Math.round(bh * dpr));
      var bgc = bcv.getContext('2d');
      bgc.drawImage(
        photo,
        (iw - W / sc) / 2, (ih - H / sc) / 2, W / sc, H / sc,
        0, 0, bcv.width, bcv.height
      );
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bcv, 0, 0, bcv.width, bcv.height, 0, 0, W, H);

      // 左侧压暗，只压到文字区，右边留出风景
      var lg = g.createLinearGradient(0, 0, W * 0.86, 0);
      lg.addColorStop(0, 'rgba(8,10,12,.84)');
      lg.addColorStop(0.52, 'rgba(8,10,12,.38)');
      lg.addColorStop(1, 'rgba(8,10,12,0)');
      g.fillStyle = lg;
      g.fillRect(0, 0, W, H);

      // 上、下压暗
      var gtop = g.createLinearGradient(0, 0, 0, H * 0.36);
      gtop.addColorStop(0, 'rgba(8,10,12,.50)');
      gtop.addColorStop(1, 'rgba(8,10,12,0)');
      g.fillStyle = gtop;
      g.fillRect(0, 0, W, H * 0.36);

      var gbot = g.createLinearGradient(0, H * 0.58, 0, H);
      gbot.addColorStop(0, 'rgba(8,10,12,0)');
      gbot.addColorStop(1, 'rgba(8,10,12,.86)');
      g.fillStyle = gbot;
      g.fillRect(0, H * 0.58, W, H * 0.42);

      // 冷暖统一：暖色年叠橙、冷色年叠蓝，顺带压掉一点艳度
      g.save();
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = hexA(pal.accent, 0.48);
      g.fillRect(0, 0, W, H);
      g.restore();
      g.fillStyle = 'rgba(8,10,12,.05)';
      g.fillRect(0, 0, W, H);
    } else {
      // 照片缺失时退回纯渐变
      var bg = g.createLinearGradient(0, 0, W * 0.3, H);
      bg.addColorStop(0, pal.a);
      bg.addColorStop(1, pal.b);
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      // 右侧微光
      var rg = g.createRadialGradient(W * 0.68, H * 0.42, 4, W * 0.68, H * 0.42, H * 0.92);
      rg.addColorStop(0, hexA(pal.accent, 0.20));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, W, H);
    }

    // 手绘元素：照片上做线框印章，纯色底上做剪影
    var motif = MOTIF[o.scene] || MOTIF.road;
    if (photo) {
      g.save();
      g.strokeStyle = hexA(pal.accent, 0.44);
      g.lineWidth = Math.max(0.9, H * 0.0055);
      g.fillStyle = hexA(pal.accent, 0.06);
      // 让 motif 内部的 fill 顺带描出轮廓（canvas 实例允许挂 expando）
      var origFill = g.fill;
      g.fill = function () { origFill.call(g); g.stroke(); };
      try { motif(g, W * 0.155, H * 0.515, H * 0.235); }
      finally { g.fill = origFill; }
      g.restore();
    } else {
      g.save();
      g.fillStyle = hexA(pal.accent, 0.30);
      motif(g, W * 0.215, H * 0.46, H * 0.46);
      g.restore();

      // 地面：用渐变收边，避免一条硬线横穿人物
      var gb = g.createLinearGradient(0, H * 0.76, 0, H);
      gb.addColorStop(0, 'rgba(0,0,0,0)');
      gb.addColorStop(0.5, 'rgba(0,0,0,.28)');
      gb.addColorStop(1, 'rgba(0,0,0,.40)');
      g.fillStyle = gb;
      g.fillRect(0, H * 0.76, W, H * 0.24);
      g.fillStyle = hexA(pal.accent, 0.16);
      g.fillRect(0, H * 0.86, W, 1);
    }

    // 人像：底部对齐地面，按高度和宽度双向约束，避免糊满画幅
    if (o.portrait && o.portrait.canvas) {
      var p = o.portrait.canvas;
      var ph = H * (photo ? 0.70 : 0.76);
      var pw = p.width * (ph / p.height);
      var maxW = W * (photo ? 0.38 : 0.42);
      if (pw > maxW) { pw = maxW; ph = p.height * (pw / p.width); }
      var px = W * (photo ? 0.715 : 0.705) - pw / 2;
      var py = H * 0.865 - ph;

      var tmp = mk(W * dpr, H * dpr);
      var tg = tmp.getContext('2d');
      tg.setTransform(dpr, 0, 0, dpr, 0, 0);
      tg.drawImage(p, px, py, pw, ph);

      // 抠图边缘会留一圈原背景的浅色描边：用四次「与自身平移版取交集」把它收缩掉
      var ero = pw * 6 / Math.max(1, p.width);
      tg.globalCompositeOperation = 'destination-in';
      tg.drawImage(p, px - ero, py, pw, ph);
      tg.drawImage(p, px + ero, py, pw, ph);
      tg.drawImage(p, px, py - ero, pw, ph);
      tg.drawImage(p, px, py + ero, pw, ph);

      // 统一色调
      tg.globalCompositeOperation = 'source-atop';
      tg.fillStyle = hexA(pal.accent, photo ? 0.20 : 0.14);
      tg.fillRect(0, 0, W, H);
      // 底部融进背景：照片背景时留更长的一段淡出，避免肩部被硬切
      tg.globalCompositeOperation = 'destination-out';
      var fo = tg.createLinearGradient(0, py + ph * (photo ? 0.46 : 0.70), 0, py + ph);
      fo.addColorStop(0, 'rgba(0,0,0,0)');
      fo.addColorStop(1, 'rgba(0,0,0,1)');
      tg.fillStyle = fo;
      tg.fillRect(0, py + ph * (photo ? 0.46 : 0.70), W, ph * 0.56);

      g.drawImage(tmp, 0, 0, W, H);
    }

    // 年份
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = pal.ink;
    g.font = '700 ' + Math.round(H * 0.155) + 'px -apple-system,"PingFang SC","Helvetica Neue",sans-serif';
    g.globalAlpha = 0.95;
    g.fillText(String(o.year || ''), W * 0.07, H * 0.235);
    g.globalAlpha = 1;

    // 年龄 + 一句话
    if (o.age) {
      g.fillStyle = pal.dim;
      g.font = '500 ' + Math.round(H * 0.058) + 'px -apple-system,"PingFang SC",sans-serif';
      g.fillText(o.age + ' 岁', W * 0.075, H * 0.315);
    }

    if (o.line) {
      g.save();
      g.fillStyle = pal.ink;
      g.globalAlpha = 0.86;
      g.shadowColor = 'rgba(0,0,0,.6)';
      g.shadowBlur = H * 0.03;
      g.font = '500 ' + Math.round(H * 0.056) + 'px -apple-system,"PingFang SC",sans-serif';
      var lines = wrap(g, o.line, W * 0.46);
      lines.forEach(function (ln, i) {
        g.fillText(ln, W * 0.075, H * 0.80 + i * H * 0.072);
      });
      g.restore();
    }

    // 细边
    g.strokeStyle = 'rgba(255,255,255,.10)';
    g.lineWidth = 1;
    roundRect(g, 0.5, 0.5, W - 1, H - 1, 10);
    g.stroke();

    // 轻微暗角，让边缘收住
    var vg = g.createRadialGradient(W * 0.5, H * 0.45, H * 0.3, W * 0.5, H * 0.45, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.34)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  return {
    prepare: prepare,
    paint: paint,
    warmup: warmup,
    bgFor: bgFor,
    resetBgs: resetBgs
  };
})();
