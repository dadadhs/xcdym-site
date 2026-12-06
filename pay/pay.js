/* ============================================================
   付费取件页逻辑 · AI 漫剧制作
   ------------------------------------------------------------
   流程：扫码付款 → 点「我已付款」→ 直接列出下载文件。
   没有任何提取码，也不做数学校验。

   ⚠️ 已知限度，写在这里免得以后误以为「有校验」：
   个人收款码不会向网页回报到账，纯静态站也没有服务端，
   所以「是否付过款」只能由用户自己点一下按钮来声明。
   页面只在 localStorage 记一个时间戳，清掉缓存或换设备就要重点一次。
   真要卡住，请走平台代收（SHOP.platformUrl），或把文件放到 R2 +
   Pages Functions 校验订单后再发临时链接。

   ⚠️ 文件体积：本站单文件上限 25 MiB，所以资源包只能做成 1 MB 级；
   超过这个体积的东西（比如 41 MB 的安装包）只能在外链里给。
   ============================================================ */
(function () {
  'use strict';

  /* ================= 配置区：只改这里 ================= */
  var SHOP = {
    id: 'ai-drama',

    // —— 平台代收（可选）。填了之后页面主按钮就走平台，自动交付 ——
    platformName: '爱发电',
    platformUrl: '',

    // 下载清单：name 下载时的文件名 / path 站点内相对路径 / size 展示用
    files: [
      { name: '无线积分lovart.zip', path: 'dl/xcdym-pack.zip', size: '1.1 MB', note: '解压即用' }
    ],

    rememberDays: 7   // 本机记住多少天
  };
  /* ================= 配置区结束 ================= */


  var KEY = 'xcdym.pay.' + SHOP.id;

  var $gate = document.getElementById('gatePanel');
  var $unlocked = document.getElementById('unlockedPanel');
  var $dlList = document.getElementById('dlList');
  var $keepDays = document.getElementById('keepDays');
  var $paidBtn = document.getElementById('paidBtn');

  var $buyBtn = document.getElementById('buyBtn');
  var $buyLabel = document.getElementById('buyLabel');
  var $payUnder = document.getElementById('payUnder');

  var $modal = document.getElementById('qrModal');
  var $openQr = document.getElementById('openQr');
  var $qrClose = document.getElementById('qrClose');
  var $qrDone = document.getElementById('qrDone');

  /* ---------- 收款码弹层 ---------- */

  function openQr() {
    if (!$modal) return;
    $modal.hidden = false;
    document.body.style.overflow = 'hidden';
    if ($qrClose) $qrClose.focus();
  }

  function closeQr() {
    if (!$modal) return;
    $modal.hidden = true;
    document.body.style.overflow = '';
  }

  if ($openQr) $openQr.addEventListener('click', openQr);
  if ($qrClose) $qrClose.addEventListener('click', closeQr);
  if ($modal) {
    $modal.addEventListener('click', function (e) {
      if (e.target.hasAttribute('data-close')) closeQr();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $modal && !$modal.hidden) closeQr();
  });

  /* ---------- 平台按钮 ---------- */

  if (SHOP.platformUrl) {
    $buyBtn.setAttribute('href', SHOP.platformUrl);
    $buyBtn.hidden = false;
    $buyLabel.textContent = '去 ' + SHOP.platformName + ' 购买';
  } else {
    $buyBtn.hidden = true;
    if ($payUnder) $payUnder.textContent = '微信 / 支付宝 均可 · 点开显示收款码';
  }

  /* ---------- 本机解锁标记 ---------- */

  function readUnlock() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return 0;
      var o = JSON.parse(raw);
      if (!o || !o.t) return 0;
      if (Date.now() - o.t > SHOP.rememberDays * 86400000) {
        localStorage.removeItem(KEY);
        return 0;
      }
      return o.t;
    } catch (e) {
      return 0;
    }
  }

  function writeUnlock() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ t: Date.now() }));
    } catch (e) { /* 隐私模式可能禁写，不影响本次下载 */ }
  }

  /* ---------- 渲染下载清单 ---------- */

  var ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M12 3v11m0 0l-4.2-4.2M12 14l4.2-4.2M4 19h16" stroke="currentColor" ' +
    'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function renderFiles() {
    var html = '';
    SHOP.files.forEach(function (f) {
      html += '<li class="dl-item">' +
        '<a class="dl-row" href="' + f.path + '" download="' + f.name + '">' +
          '<span class="dl-name">' + f.name +
            (f.note ? '<span class="dl-note">' + f.note + '</span>' : '') +
          '</span>' +
          '<span class="dl-size">' + f.size + '</span>' +
          '<span class="dl-go">' + ICON + '</span>' +
        '</a></li>';
    });
    $dlList.innerHTML = html;
  }

  function applyUnlocked() {
    renderFiles();
    if ($keepDays) $keepDays.textContent = SHOP.rememberDays;
    $gate.hidden = true;
    $unlocked.hidden = false;
  }

  /* ---------- 确认付款 ---------- */

  function confirmPaid() {
    writeUnlock();
    closeQr();
    applyUnlocked();
    $unlocked.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  if ($paidBtn) $paidBtn.addEventListener('click', confirmPaid);
  if ($qrDone) $qrDone.addEventListener('click', confirmPaid);

  /* ---------- 两张收款码：有图就显示，没图留占位 ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.qr-img'), function (img) {
    var ph = img.parentNode.querySelector('[data-ph]');
    function ok() {
      img.hidden = false;
      if (ph) ph.hidden = true;
    }
    function bad() {
      img.hidden = true;
      if (ph) ph.hidden = false;
    }
    img.addEventListener('load', ok);
    img.addEventListener('error', bad);
    if (img.complete) {
      if (img.naturalWidth > 0) ok(); else bad();
    }
  });

  /* ---------- 初始化 ---------- */
  if (readUnlock()) {
    applyUnlocked();
  } else {
    $gate.hidden = false;
    // 没配平台链接时，进来就直接弹码；配了平台则先让用户走平台
    if (!SHOP.platformUrl) setTimeout(openQr, 380);
  }

  // 便于在控制台核对配置是否生效
  window.__pay = { shop: SHOP, openQr: openQr, closeQr: closeQr, confirmPaid: confirmPaid };
})();
