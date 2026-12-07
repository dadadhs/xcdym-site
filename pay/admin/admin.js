/* ============================================================
   收款后台逻辑
   ------------------------------------------------------------
   密码只放在这个标签页的 sessionStorage 里（关标签即失效），
   每次请求带 x-admin-pass 头。密码本身从未写进代码。
   ============================================================ */
(function () {
  'use strict';

  var PW_KEY = 'xcdym.adm.pw';
  var api = function (p) { return '/api/' + p; };

  var $loginCard = document.getElementById('loginCard');
  var $loginForm = document.getElementById('loginForm');
  var $pass = document.getElementById('pass');
  var $loginMsg = document.getElementById('loginMsg');
  var $panel = document.getElementById('panel');

  var $tabs = document.querySelectorAll('.adm-tab');
  var $cntPending = document.getElementById('cntPending');
  var $refresh = document.getElementById('refresh');
  var $list = document.getElementById('orderList');
  var $empty = document.getElementById('empty');
  var $hint = document.getElementById('hint');
  var $fileNow = document.getElementById('fileNow');
  var $upForm = document.getElementById('upForm');
  var $upFile = document.getElementById('upFile');
  var $upName = document.getElementById('upName');
  var $upMsg = document.getElementById('upMsg');
  var $logout = document.getElementById('logout');

  var tab = 'pending';
  var timer = null;

  function getPass() {
    try { return sessionStorage.getItem(PW_KEY) || ''; } catch (e) { return ''; }
  }
  function setPass(v) {
    try { if (v) sessionStorage.setItem(PW_KEY, v); else sessionStorage.removeItem(PW_KEY); } catch (e) {}
  }

  function req(path, opts) {
    opts = opts || {};
    var h = opts.headers || {};
    h['x-admin-pass'] = getPass();
    return fetch(api(path), {
      method: opts.method || 'GET',
      headers: h,
      body: opts.body || undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { ok: r.ok, status: r.status, data: j };
      });
    });
  }

  /* ---------- 登录 ---------- */

  function showPanel() {
    $loginCard.hidden = true;
    $panel.hidden = false;
    load();
    if (timer) clearInterval(timer);
    timer = setInterval(function () { load(true); }, 10000);
  }

  function doLogin(pw) {
    return fetch(api('admin/login'), {
      method: 'POST',
      headers: { 'x-admin-pass': pw }
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        return { ok: r.ok, data: j };
      });
    });
  }

  $loginForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var pw = $pass.value;
    if (!pw) return;
    $loginMsg.textContent = '校验中…';
    $loginMsg.className = 'adm-msg';
    doLogin(pw).then(function (res) {
      if (res.ok && res.data.ok) {
        setPass(pw);
        $loginMsg.textContent = '';
        showPanel();
      } else if (res.data.error === 'admin_pass_not_set') {
        $loginMsg.textContent = '站上还没设置 ADMIN_PASS 环境变量，先在 Cloudflare 项目设置里加一个再回来。';
      } else {
        $loginMsg.textContent = '密码不对。';
      }
    }).catch(function () {
      $loginMsg.textContent = '连不上服务，检查网络或稍后再试。';
    });
  });

  $logout.addEventListener('click', function () {
    setPass('');
    if (timer) clearInterval(timer);
    $panel.hidden = true;
    $loginCard.hidden = false;
    $pass.value = '';
  });

  /* ---------- 列表 ---------- */

  function fmtTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* 对账主要看这个：到账通知几点几分，就找几分钟前那一单 */
  function fmtAgo(ts) {
    if (!ts) return '';
    var s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return '刚刚';
    if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
    return Math.floor(s / 86400) + ' 天前';
  }

  function render(orders) {
    if (!orders.length) {
      $list.innerHTML = '';
      $empty.hidden = false;
      return;
    }
    $empty.hidden = true;

    var html = '';
    orders.forEach(function (o) {
      var paid = o.status === 'paid';
      html += '<li class="adm-item' + (paid ? ' paid' : '') + '">' +
        '<div class="adm-row1">' +
          '<span class="adm-code">' + o.code + '</span>' +
          '<span class="adm-amt">¥' + Number(o.amount).toFixed(2) + '</span>' +
        '</div>' +
        '<div class="adm-row2">' +
          '<span class="adm-tag' + (paid ? ' ok' : '') + '">' + (paid ? '已收款' : '待确认') + '</span>' +
          '<span class="adm-ago">' + fmtAgo(o.created) + '</span>' +
          '<span>' + fmtTime(o.created) + ' 下单</span>' +
          (paid ? '<span>· ' + fmtTime(o.paidAt) + ' 放行</span>' : '') +
          (o.firstDl ? '<span>· 已下载</span>' : '') +
        '</div>' +
        '<div class="adm-acts">' +
          (paid
            ? '<button class="adm-act undo" data-act="pending" data-id="' + o.id + '" type="button">撤销放行</button>'
            : '<button class="adm-act pay" data-act="paid" data-id="' + o.id + '" type="button">已收款 · 放行</button>') +
        '</div>' +
      '</li>';
    });
    $list.innerHTML = html;
  }

  function load(silent) {
    if (!silent) $hint.textContent = '读取中…';
    req('admin/orders?status=' + tab + '&limit=60').then(function (res) {
      if (res.status === 401) {
        setPass('');
        if (timer) clearInterval(timer);
        $panel.hidden = true;
        $loginCard.hidden = false;
        $loginMsg.textContent = '登录已失效，重新输一次密码。';
        return;
      }
      if (!res.ok) {
        $hint.textContent = '读取失败：' + (res.data.hint || res.data.error || res.status);
        return;
      }
      render(res.data.orders || []);
      $hint.textContent = '每 10 秒自动刷新。收到到账通知后，看下单时间对不对得上，点「已收款 · 放行」——买家页面几秒内自己变成下载按钮。';

      var f = res.data.file;
      $fileNow.innerHTML = f
        ? '已上传：<b>' + f.name + '</b> · ' + (f.size / 1048576).toFixed(2) + ' MB · ' + fmtTime(f.uploadedAt)
        : '还没有上传资源包。上传之前，即使确认了收款，买家点了也下不到东西。';

      // 待确认数量单独算一次，切到别的 tab 也能看到提醒
      if (tab !== 'pending') countPending();
    }).catch(function () {
      $hint.textContent = '连不上服务，稍后再试。';
    });
  }

  function countPending() {
    req('admin/orders?status=pending&limit=200').then(function (res) {
      if (res.ok) $cntPending.textContent = (res.data.total || 0);
    }).catch(function () {});
  }

  $tabs.forEach(function (b) {
    b.addEventListener('click', function () {
      $tabs.forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      tab = b.getAttribute('data-tab');
      load();
    });
  });

  $refresh.addEventListener('click', function () { load(); });

  $list.addEventListener('click', function (e) {
    var btn = e.target.closest('.adm-act');
    if (!btn) return;
    var id = btn.getAttribute('data-id');
    var act = btn.getAttribute('data-act');
    btn.disabled = true;
    btn.textContent = '处理中…';
    req('admin/orders', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: id, action: act })
    }).then(function (res) {
      if (res.ok && res.data.ok) {
        load(true);
        countPending();
      } else {
        btn.disabled = false;
        btn.textContent = '失败，重试';
      }
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = '失败，重试';
    });
  });

  /* ---------- 上传 ---------- */

  $upForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = $upFile.files && $upFile.files[0];
    if (!f) { $upMsg.textContent = '先选一个 zip。'; return; }
    if (f.size > 24 * 1024 * 1024) {
      $upMsg.textContent = '超过 24 MB，KV 存不下。';
      return;
    }
    var fd = new FormData();
    fd.append('file', f);
    fd.append('name', ($upName.value || f.name || '').trim());
    $upMsg.textContent = '上传中…';
    $upMsg.className = 'adm-msg';
    req('admin/upload', { method: 'POST', body: fd }).then(function (res) {
      if (res.ok && res.data.ok) {
        $upMsg.textContent = '上传成功：' + res.data.name + ' · ' + (res.data.size / 1048576).toFixed(2) + ' MB';
        $upMsg.className = 'adm-msg ok';
        $upForm.reset();
        load(true);
      } else {
        $upMsg.textContent = '上传失败：' + (res.data.hint || res.data.error || res.status);
        $upMsg.className = 'adm-msg';
      }
    }).catch(function () {
      $upMsg.textContent = '上传中断，重试一次。';
      $upMsg.className = 'adm-msg';
    });
  });

  /* ---------- 初始化：有密码就直接进 ---------- */

  if (getPass()) showPanel();
  else $loginCard.hidden = false;

  window.__adm = { load: load, getPass: getPass };
})();
