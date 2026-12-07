/* ============================================================
   付费取件页逻辑 · AI 漫剧制作
   ------------------------------------------------------------
   设计前提：客户全程不填任何东西。
     1. 点「扫码付款」→ POST /api/order 建单，拿到订单号
     2. 弹收款码，客户扫码付款（这是客户唯一的动作）
     3. 页面每 5 秒 GET /api/order/<id> 查状态
     4. 站主收到到账通知，在 /pay/admin/ 点「已收款 · 放行」
     5. 页面看到 paid → 下载按钮自动出现，走 /api/dl/<id>
        —— 文件不在静态目录，未付订单请求这个接口会拿到 402

   没有备注码、没有提取码：个人收款码不会向网页回报到账，
   所以中间那一下对账由站主在后台完成，客户端零操作。
   订单号存在本机 localStorage，关页面再进来还是同一单。
   ============================================================ */
(function () {
  'use strict';

  var API = '/api/';
  var KEY = 'xcdym.pay.ai-drama.order';
  var POLL_MS = 5000;

  var $start = document.getElementById('startPanel');
  var $wait = document.getElementById('waitPanel');
  var $unlocked = document.getElementById('unlockedPanel');

  var $openQr = document.getElementById('openQr');
  var $qrLabel = document.getElementById('qrLabel');
  var $err = document.getElementById('errMsg');

  var $waitTitle = document.getElementById('waitTitle');
  var $track2 = document.getElementById('track2');
  var $track3 = document.getElementById('track3');
  var $pollState = document.getElementById('pollState');
  var $reopenQr = document.getElementById('reopenQr');
  var $giveUp = document.getElementById('giveUp');

  var $dlList = document.getElementById('dlList');

  var $modal = document.getElementById('qrModal');
  var $qrClose = document.getElementById('qrClose');
  var $qrDone = document.getElementById('qrDone');

  var order = null;   /* { id, code, status, amount, created, saidPaid } */
  var timer = null;   /* 轮询 */
  var tick = null;    /* 计时 */
  var lastOkAt = 0;
  var busy = false;

  var BTN_TEXT = '扫码付款 ¥29.90';

  /* ------------------------------------------------------------
     信任模式（当前开启）
     客户点「付好了 · 关闭」就直接给出下载按钮，服务端不再核对。
     防君子不防小人：谁都能白拿，好处是站点不需要配 KV、不需要
     站主守着后台点放行。
     要回到「站主在后台确认到账才放行」的严格模式：
       把下面 true 改成 false，并配好 Cloudflare KV(PAY_KV) + ADMIN_PASS
     ------------------------------------------------------------ */
  var TRUST_MODE = true;
  var STATIC_FILE = 'dl/xcdym-pack.zip';
  var STATIC_SIZE = '1.1 MB';

  /* ---------- 本地存储 ---------- */

  function loadOrder() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.id) return null;
      return o;
    } catch (e) { return null; }
  }

  function saveOrder(o) {
    try {
      if (o) localStorage.setItem(KEY, JSON.stringify(o));
      else localStorage.removeItem(KEY);
    } catch (e) { /* 隐私模式可能禁写，本次仍能用 */ }
  }

  /* ---------- 请求 ---------- */

  function get(path) {
    return fetch(API + path, { headers: { accept: 'application/json' } })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          return { ok: r.ok, status: r.status, data: j };
        });
      });
  }

  function post(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { ok: r.ok, status: r.status, data: j };
      });
    });
  }

  function showErr(msg) {
    if (!$err) return;
    if (!msg) { $err.hidden = true; $err.textContent = ''; return; }
    $err.hidden = false;
    $err.textContent = msg;
  }

  function apiFailHint(res) {
    var e = res && res.data && (res.data.error || '');
    if (e === 'kv_not_bound' || e === 'admin_pass_not_set') {
      return '服务端还没配置好（KV 或后台密码），暂时不能在线交付。请联系站主。';
    }
    return '服务暂时不可用，稍后刷新页面再试。';
  }

  /* ---------- 收款码弹层 ---------- */

  function openQr() {
    if (!$modal) return;
    $modal.hidden = false;
    document.body.style.overflow = 'hidden';
    /* 焦点放到弹层本身，别给关闭按钮画一圈焦点框 */
    var box = $modal.querySelector('.modal-box');
    if (box) { box.setAttribute('tabindex', '-1'); box.focus({ preventScroll: true }); }
  }

  function closeQr() {
    if (!$modal) return;
    $modal.hidden = true;
    document.body.style.overflow = '';
  }

  if ($openQr) $openQr.addEventListener('click', function () { startOrder(); });
  if ($qrClose) $qrClose.addEventListener('click', closeQr);
  if ($reopenQr) $reopenQr.addEventListener('click', openQr);
  if ($modal) {
    $modal.addEventListener('click', function (e) {
      if (e.target.hasAttribute('data-close')) closeQr();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $modal && !$modal.hidden) closeQr();
  });

  /* ---------- 等待进度 ---------- */

  function renderWait() {
    var said = !!(order && order.saidPaid);
    if ($waitTitle) {
      $waitTitle.textContent = said
        ? (TRUST_MODE ? '就差你点一下「付好了」' : '正在等站主确认')
        : '等你扫码付款';
    }
    if ($track2) {
      $track2.textContent = said ? '已付款' : '扫码付 ¥29.90';
      $track2.className = said ? 'done' : 'cur';
    }
    if ($track3) {
      $track3.textContent = said
        ? (TRUST_MODE ? '点「付好了」解锁' : '站主确认后自动解锁')
        : '付完点「付好了」';
      $track3.className = said ? 'cur' : '';
    }
    /* 还没付款时，「打开收款码」才是主操作 */
    if ($reopenQr) $reopenQr.classList.toggle('solid', !said);
  }

  function fmtSpan(sec) {
    if (sec < 60) return sec + ' 秒';
    if (sec < 3600) return Math.floor(sec / 60) + ' 分 ' + (sec % 60) + ' 秒';
    return Math.floor(sec / 3600) + ' 小时 ' + Math.floor((sec % 3600) / 60) + ' 分';
  }

  function updateTick() {
    if (!order || order.status !== 'pending') { stopTick(); return; }
    if (!$pollState) return;
    var now = Date.now();
    if (lastOkAt && now - lastOkAt > 16000) {
      $pollState.textContent = '网络有点不稳，仍在重试…';
      return;
    }
    var sec = Math.max(0, Math.floor((now - (order.created || now)) / 1000));
    $pollState.textContent = '已等待 ' + fmtSpan(sec) + ' · 每 ' + (POLL_MS / 1000) + ' 秒自动检查一次，关掉页面也不影响';
  }

  function startTick() {
    stopTick();
    updateTick();
    tick = setInterval(updateTick, 1000);
  }

  function stopTick() {
    if (tick) { clearInterval(tick); tick = null; }
  }

  /* ---------- 界面切换 ---------- */

  function render() {
    var st = order ? order.status : 'none';

    $start.hidden = !(st === 'none' || st === 'closed');
    $wait.hidden = !(st === 'pending');
    $unlocked.hidden = !(st === 'paid');

    if (st === 'pending') {
      renderWait();
      startTick();
    } else {
      stopTick();
    }

    if (st === 'paid') {
      renderDownload();
      stopPoll();
      closeQr();
    }
  }

  function renderDownload() {
    var url = TRUST_MODE ? STATIC_FILE : (API + 'dl/' + order.id);
    $dlList.innerHTML = '<li class="dl-item">' +
      '<a class="dl-row" href="' + url + '" download="无线积分lovart.zip">' +
        '<span class="dl-name">无线积分lovart.zip<span class="dl-note">解压即用</span></span>' +
        '<span class="dl-size">' + (TRUST_MODE ? STATIC_SIZE : '1.1 MB') + '</span>' +
        '<span class="dl-go">' + ICON + '</span>' +
      '</a></li>';
  }

  var ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M12 3v11m0 0l-4.2-4.2M12 14l4.2-4.2M4 19h16" stroke="currentColor" ' +
    'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  /* ---------- 建单 ---------- */

  function startOrder(silent) {
    if (busy) return;
    if (order && order.status === 'pending') { openQr(); return; }

    /* 信任模式：不建单，纯本地走一遍 UI，服务端完全不参与 */
    if (TRUST_MODE) {
      order = {
        id: 'local',
        code: '',
        status: 'pending',
        amount: 29.9,
        created: Date.now(),
        saidPaid: false
      };
      saveOrder(order);
      showErr('');
      render();
      openQr();
      return;
    }

    busy = true;
    if (!silent) {
      showErr('');
      $qrLabel.textContent = '正在打开收款码…';
    }

    post('order', { note: location.href }).then(function (res) {
      busy = false;
      $qrLabel.textContent = BTN_TEXT;

      if (!res.ok || !res.data.ok) {
        if (!silent) showErr(apiFailHint(res));
        return;
      }
      order = {
        id: res.data.id,
        code: res.data.code,
        status: 'pending',
        amount: res.data.amount,
        created: res.data.created || Date.now(),
        saidPaid: false
      };
      saveOrder(order);
      render();
      openQr();
      startPoll();
    }).catch(function () {
      busy = false;
      $qrLabel.textContent = BTN_TEXT;
      if (!silent) showErr('建单失败，检查网络后重试。');
    });
  }

  /* ---------- 轮询 ---------- */

  function startPoll() {
    stopPoll();
    timer = setInterval(check, POLL_MS);
    check();
  }

  function stopPoll() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  function check() {
    if (TRUST_MODE) return;
    if (!order || !order.id) return;
    /* 页面在后台时不用一直查，切回来会立刻补一次 */
    if (document.hidden && order.status === 'pending') return;

    get('order/' + order.id).then(function (res) {
      if (!res.ok) {
        if (res.status === 404) {
          saveOrder(null);
          order = null;
          stopPoll();
          stopTick();
          render();
          showErr('这一单在服务端找不到了，重新点一次「扫码付款」即可。');
          return;
        }
        return;
      }
      lastOkAt = Date.now();
      order.status = res.data.status;
      if (res.data.code) order.code = res.data.code;
      saveOrder(order);
      render();
    }).catch(function () { /* 网络抖动交给 tick 提示 */ });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && order && order.status === 'pending') check();
  });

  /* ---------- 付好了：只关弹层，剩下交给轮询 ---------- */

  if ($qrDone) {
    $qrDone.addEventListener('click', function () {
      if (order) {
        order.saidPaid = true;
        /* 信任模式：点一下就算付了，直接解锁 */
        if (TRUST_MODE) order.status = 'paid';
        saveOrder(order);
      }
      closeQr();
      render();
      if (order && !TRUST_MODE && order.status === 'pending') startPoll();
    });
  }

  if ($giveUp) {
    $giveUp.addEventListener('click', function () {
      if (!window.confirm('这一单会作废，重新开始？已经付过的款不会自动退回。')) return;
      saveOrder(null);
      order = null;
      stopPoll();
      stopTick();
      showErr('');
      render();
    });
  }

  /* ---------- 两张收款码：有图显示，无图占位 ---------- */

  Array.prototype.forEach.call(document.querySelectorAll('.qr-img'), function (img) {
    var box = img.closest('.qr-wrap');
    var ph = box ? box.querySelector('[data-ph]') : null;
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

  /* ---------- 收款码：微信 / 支付宝 切换 ---------- */

  var $qrTabs = document.querySelectorAll('.qr-tab');
  var $qrWraps = document.querySelectorAll('.qr-stage .qr-wrap');

  function pickQr(which) {
    Array.prototype.forEach.call($qrTabs, function (b) {
      var on = b.getAttribute('data-qr') === which;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    Array.prototype.forEach.call($qrWraps, function (w) {
      w.hidden = w.getAttribute('data-qr') !== which;
    });
  }

  Array.prototype.forEach.call($qrTabs, function (b) {
    b.addEventListener('click', function () { pickQr(b.getAttribute('data-qr')); });
  });

  /* ---------- 初始化 ---------- */

  order = loadOrder();
  if (!order) {
    render();
    /* 进页面就把收款码推出来：客户不用先点一下按钮才能开始付款 */
    startOrder(true);
  } else if (TRUST_MODE) {
    /* 本地单：状态只看 localStorage，不跟服务端打交道 */
    render();
  } else {
    render();
    get('order/' + order.id).then(function (res) {
      if (res.ok && res.data.ok) {
        lastOkAt = Date.now();
        order.status = res.data.status;
        order.code = res.data.code || order.code;
        saveOrder(order);
        render();
        if (order.status === 'pending') startPoll();
      } else if (res.status === 404) {
        saveOrder(null);
        order = null;
        render();
      } else {
        showErr(apiFailHint(res));
      }
    }).catch(function () {
      showErr('暂时连不上服务，稍后刷新页面。');
    });
  }

  window.__pay = { order: function () { return order; }, check: check };
})();
