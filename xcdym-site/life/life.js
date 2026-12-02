/* ==========================================================================
   「我们的一生」· 网页精简版
   三屏：写资料 → 生成 → 相读 / 年历。全部在浏览器本地完成，无服务端、无 AI。
   ========================================================================== */

(function () {
  'use strict';

  var engine = window.LifeEngine;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function formatDate(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function formatBytes(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }
  function intOrNull(el) {
    var n = parseInt(el.value, 10);
    return isFinite(n) ? n : null;
  }
  function val(el) { return String(el.value || '').trim(); }

  if (!engine) {
    document.body.innerHTML = '<p style="padding:40px;color:#f7f1e6;font-family:sans-serif">引擎没有加载成功，请刷新页面再试一次。</p>';
    return;
  }

  var NOW = new Date().getFullYear();
  var MAX_PHOTO = 6 * 1024 * 1024;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var state = {
    photo: null,
    mode: 'couple',
    dreams: ['home', 'travel'],
    horizon: 20,
    result: null,
    run: 0,
    yearIndex: 0,
    lastFocus: null
  };

  var currentScreen = 'create';
  var timelineInView = false;
  var toastTimer = 0;
  var dragDepth = 0;
  var heroObserver = null;
  var timelineObserver = null;

  var form = $('#createForm');
  var photoBox = $('#photoBox');
  var photoEmpty = $('#photoEmpty');
  var photoFilled = $('#photoFilled');
  var photoInput = $('#photoInput');
  var photoImg = $('#photoImg');
  var photoDims = $('#photoDims');
  var photoSize = $('#photoSize');
  var photoRemove = $('#photoRemove');
  var dreamsEl = $('#dreams');
  var modeSwitch = $('#modeSwitch');
  var horizonsEl = $('#horizons');
  var agesPanel = $('#agesPanel');
  var agesToggle = $('#agesToggle');
  var agesPlus = $('#agesPlus');
  var startBtn = $('#startBtn');
  var startLabel = $('#startLabel');
  var ctaMeta = $('#ctaMeta');
  var yearDialog = $('#yearDialog');
  var yearSheet = $('#yearSheet');
  var yearClose = $('#yearClose');
  var dock = $('#resultDock');
  var dockBtn = $('#dockBtn');
  var dockLabel = $('#dockLabel');
  var dockArrow = dockBtn ? $('.arrow', dockBtn) : null;
  var progressEls = null;

  /* ------------------------------------------------------------------ */
  /* 初始化                                                              */
  /* ------------------------------------------------------------------ */

  function init() {
    fillSelects();
    buildDreams();
    bindEvents();
    setMode('couple');
    syncDreams();
    syncHorizon();
    setupObservers();
    showScreen('create', false);
    try { history.replaceState({ screen: 'create' }, '', '#create'); } catch (e) { /* file:// */ }
  }

  function fillSelects() {
    fillYearSelect($('#togetherSince'), NOW, 1980, '暂不填写');
    fillYearSelect($('#birthA'), NOW - 8, 1950, '不填写');
    fillYearSelect($('#birthB'), NOW - 8, 1950, '不填写');
  }

  function fillYearSelect(select, from, to, placeholder) {
    var html = '<option value="">' + placeholder + '</option>';
    for (var y = from; y >= to; y--) html += '<option value="' + y + '">' + y + '</option>';
    select.innerHTML = html;
  }

  function buildDreams() {
    dreamsEl.innerHTML = engine.DREAMS.map(function (d) {
      return '<button type="button" class="dream" data-id="' + esc(d.id) + '" aria-pressed="false" aria-label="' + esc(d.label) + '">' +
        '<span class="dream-char" aria-hidden="true">' + esc(d.char) + '</span>' +
        '<span class="dream-label">' + esc(d.short) + '</span>' +
        '<span class="dream-check" aria-hidden="true">✓</span>' +
        '</button>';
    }).join('');
  }

  function bindEvents() {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      startWriting();
    });

    modeSwitch.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-mode]');
      if (!btn) return;
      setMode(btn.getAttribute('data-mode'));
    });

    dreamsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('.dream');
      if (!btn) return;
      toggleDream(btn.getAttribute('data-id'));
    });

    horizonsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-horizon]');
      if (!btn) return;
      setHorizon(Number(btn.getAttribute('data-horizon')));
    });

    agesToggle.addEventListener('click', function () {
      var open = agesPanel.hidden;
      agesPanel.hidden = !open;
      agesToggle.setAttribute('aria-expanded', String(open));
      agesPlus.textContent = open ? '−' : '＋';
    });

    photoInput.addEventListener('change', function () {
      var file = this.files && this.files[0];
      this.value = '';
      if (file) handlePhoto(file);
    });

    photoBox.addEventListener('click', function (e) {
      if (e.target.closest('#photoRemove')) return;
      photoInput.click();
    });

    photoEmpty.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        photoInput.click();
      }
    });

    photoRemove.addEventListener('click', function (e) {
      e.stopPropagation();
      removePhoto();
    });

    ['dragenter', 'dragover'].forEach(function (type) {
      photoBox.addEventListener(type, function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (type === 'dragenter') dragDepth++;
        photoBox.classList.add('is-drag');
      });
    });
    photoBox.addEventListener('dragleave', function (e) {
      e.preventDefault();
      dragDepth--;
      if (dragDepth <= 0) {
        dragDepth = 0;
        photoBox.classList.remove('is-drag');
      }
    });
    photoBox.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      photoBox.classList.remove('is-drag');
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handlePhoto(file);
    });
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      if (!photoBox.contains(e.target)) e.preventDefault();
    });

    $('#cancelWrite').addEventListener('click', function () {
      if (currentScreen !== 'writing') return;
      showScreen('create', false);
      showToast('已经停下，资料还在。');
    });

    $('#rewriteBtn').addEventListener('click', goCreate);
    $('#rewrite2').addEventListener('click', goCreate);

    $('#timeline').addEventListener('click', function (e) {
      var row = e.target.closest('.year-row');
      if (!row) return;
      openYear(Number(row.getAttribute('data-year')));
    });

    dockBtn.addEventListener('click', function () {
      if (timelineInView) {
        window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      } else {
        var section = $('#timelineSection');
        if (section) section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      }
    });

    yearClose.addEventListener('click', closeYear);
    yearDialog.addEventListener('click', function (e) {
      if (e.target === yearDialog) closeYear();
    });
    yearSheet.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { closeYear(); return; }
      var action = e.target.closest('[data-action]');
      if (action) { toggleYearAction(action); return; }
      var nav = e.target.closest('[data-goto-year]');
      if (nav && !nav.disabled) openYear(Number(nav.getAttribute('data-goto-year')));
    });
    yearDialog.addEventListener('close', function () {
      document.body.classList.remove('modal-open');
      if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
        try { state.lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      }
    });
    document.addEventListener('keydown', function (e) {
      if (!yearDialog.open || !state.result) return;
      if (e.key === 'ArrowLeft' && state.yearIndex > 0) {
        e.preventDefault();
        openYear(state.result.years[state.yearIndex - 1].year);
      } else if (e.key === 'ArrowRight' && state.yearIndex < state.result.years.length - 1) {
        e.preventDefault();
        openYear(state.result.years[state.yearIndex + 1].year);
      }
    });

    window.addEventListener('popstate', function (e) {
      if (yearDialog.open) closeYear();
      var name = e.state && e.state.screen ? e.state.screen : (location.hash || '').replace('#', '');
      if (name === 'writing') name = state.result ? 'reading' : 'create';
      if (name !== 'reading' && name !== 'create') name = 'create';
      if (name === 'reading' && !state.result) name = 'create';
      showScreen(name, false);
    });

    document.addEventListener('paste', function (e) {
      if (currentScreen !== 'create') return;
      var items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image/') === 0) {
          var file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            handlePhoto(file);
            break;
          }
        }
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 表单状态                                                            */
  /* ------------------------------------------------------------------ */

  function setMode(mode) {
    state.mode = mode === 'solo' ? 'solo' : 'couple';
    var solo = state.mode === 'solo';
    form.classList.toggle('is-solo', solo);
    $$('#modeSwitch button').forEach(function (btn) {
      var on = btn.getAttribute('data-mode') === state.mode;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    $('#nameALabel').textContent = solo ? '我的名字' : '你';
    $('#birthALabel').textContent = solo ? '出生年' : '你的出生年';
    $('#nameHint').textContent = solo
      ? '不填也没关系，我们会用「你」称呼你。'
      : '不填也没关系，我们会用「你」和「TA」称呼你们。';
    updateSummary();
  }

  function toggleDream(id) {
    var index = state.dreams.indexOf(id);
    if (index >= 0) {
      state.dreams.splice(index, 1);
    } else {
      if (state.dreams.length >= 4) {
        showToast('最多选择 4 个愿望，留一点空白给未来。');
        return;
      }
      state.dreams.push(id);
    }
    syncDreams();
    updateSummary();
  }

  function syncDreams() {
    $$('#dreams .dream').forEach(function (btn) {
      var on = state.dreams.indexOf(btn.getAttribute('data-id')) >= 0;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    $('#dreamCount').textContent = '已选 ' + state.dreams.length + ' / 4';
  }

  function setHorizon(horizon) {
    if (engine.HORIZONS.indexOf(horizon) < 0) return;
    state.horizon = horizon;
    syncHorizon();
    updateSummary();
  }

  function syncHorizon() {
    $$('#horizons .horizon').forEach(function (btn) {
      var on = Number(btn.getAttribute('data-horizon')) === state.horizon;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    $('#startYear').textContent = NOW;
    $('#endYear').textContent = NOW + state.horizon - 1;
  }

  function updateSummary() {
    var ready = !!state.photo && state.dreams.length > 0;
    var label;
    if (!state.photo) label = '先选择一张照片';
    else if (!state.dreams.length) label = '选一个想过的生活';
    else label = state.mode === 'couple' ? '开始写下我们的一生' : '开始写下我的一生';

    startLabel.textContent = label;
    startBtn.classList.toggle('is-ready', ready);
    ctaMeta.textContent = state.photo
      ? '约 3 秒 · 全部本地完成'
      : '照片不会上传 · 生成后可逐页阅读';
  }

  /* ------------------------------------------------------------------ */
  /* 照片                                                                */
  /* ------------------------------------------------------------------ */

  async function handlePhoto(file) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0) {
      showToast('请选择一张图片（JPG / PNG / WebP）。');
      return;
    }
    if (file.size > MAX_PHOTO) {
      showToast('这张照片超过 6MB，请换一张或先压缩。');
      return;
    }

    photoBox.classList.add('is-busy');
    var url = URL.createObjectURL(file);
    try {
      var size = await imageSize(url);
      var digest = await fingerprint(file);
      if (state.photo && state.photo.url) URL.revokeObjectURL(state.photo.url);
      state.photo = {
        url: url,
        digest: digest,
        width: size.width,
        height: size.height,
        size: file.size
      };
      renderPhoto();
      updateSummary();
      showToast('照片已就绪，只在本地使用。');
    } catch (err) {
      URL.revokeObjectURL(url);
      showToast('这张照片读不出来，请换一张再试。');
    } finally {
      photoBox.classList.remove('is-busy');
    }
  }

  function imageSize(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve({ width: img.naturalWidth, height: img.naturalHeight }); };
      img.onerror = reject;
      img.src = url;
    });
  }

  async function fingerprint(file) {
    try {
      if (window.crypto && window.crypto.subtle && file.arrayBuffer) {
        var buffer = await file.arrayBuffer();
        var digest = await window.crypto.subtle.digest('SHA-256', buffer);
        var bytes = new Uint8Array(digest);
        var out = '';
        for (var i = 0; i < 8; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
        return out;
      }
    } catch (e) { /* 退化到轻量指纹 */ }
    return 'fp' + engine.hashString(file.name + '|' + file.size + '|' + file.lastModified).toString(16);
  }

  function renderPhoto() {
    if (state.photo) {
      photoImg.src = state.photo.url;
      photoImg.alt = '已选择的照片预览';
      photoFilled.hidden = false;
      photoEmpty.hidden = true;
      photoDims.textContent = state.photo.width + ' × ' + state.photo.height;
      photoSize.textContent = formatBytes(state.photo.size);
    } else {
      photoImg.removeAttribute('src');
      photoFilled.hidden = true;
      photoEmpty.hidden = false;
    }
  }

  function removePhoto() {
    if (state.photo && state.photo.url) URL.revokeObjectURL(state.photo.url);
    state.photo = null;
    photoInput.value = '';
    renderPhoto();
    updateSummary();
    showToast('照片已移除。');
  }

  /* ------------------------------------------------------------------ */
  /* 生成                                                                */
  /* ------------------------------------------------------------------ */

  function buildProfile() {
    var names = state.mode === 'couple'
      ? [val($('#nameA')), val($('#nameB'))]
      : [val($('#nameA'))];
    var birthYears = state.mode === 'couple'
      ? [intOrNull($('#birthA')), intOrNull($('#birthB'))]
      : [intOrNull($('#birthA')), null];

    return {
      mode: state.mode,
      names: names,
      city: val($('#city')),
      togetherSince: state.mode === 'couple' ? intOrNull($('#togetherSince')) : null,
      birthYears: birthYears,
      dreams: state.dreams.slice(0),
      horizon: state.horizon,
      currentYear: NOW
    };
  }

  function startWriting() {
    if (currentScreen !== 'create') return;

    if (!state.photo) {
      showToast('先选一张照片，让故事有一个开始。');
      nudge(photoBox);
      photoBox.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    if (!state.dreams.length) {
      showToast('至少选一个想过的生活。');
      nudge(dreamsEl);
      dreamsEl.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      return;
    }

    var profile = buildProfile();
    try {
      state.result = engine.generate(profile, { seed: state.photo.digest, engine: 'local' });
    } catch (err) {
      showToast('生成失败了，请再试一次。');
      return;
    }

    renderWritingMeta();
    showScreen('writing', true);
    animateWriting();
  }

  function renderWritingMeta() {
    var r = state.result;
    var p = r.profile;
    var range = p.startYear + ' — ' + p.endYear;
    var names = p.names.join(' & ');

    $('#writeRange').textContent = range;
    $('#writeRange2').textContent = range;
    $('#writeNames').textContent = names;
    $('#yearsTotal').textContent = r.years.length;
    $('#writeTitle').textContent = p.mode === 'couple' ? '我们的一生' : '我的一生';
    $('#writeArchLabel').textContent = p.mode === 'couple' ? 'TWO OF US' : 'ONE LIFE';
    $('#writeQuote').textContent = p.mode === 'couple'
      ? '“好的生活，不是被预测出来的，是一起商量出来的。”'
      : '“好的生活，不是被预测出来的，是一天一天过出来的。”';
    $('#writeArch').style.backgroundImage = state.photo
      ? 'url("' + state.photo.url + '")'
      : 'url("assets/veil.jpg")';
    $('#writeClock').textContent = '00:00';
  }

  function animateWriting() {
    var token = ++state.run;
    var total = state.result.years.length;
    var duration = reduceMotion ? 650 : 2600;
    var started = performance.now();

    if (!progressEls) progressEls = $$('#steps .step');
    setProgress(0, 0, 0);

    function frame(now) {
      if (token !== state.run || currentScreen !== 'writing') return;
      var raw = Math.min(1, (now - started) / duration);
      var eased = 1 - Math.pow(1 - raw, 2.4);
      var pct = Math.round(eased * 100);
      var done = Math.min(total, Math.round(eased * total));

      setProgress(pct, done, raw);

      var seconds = Math.floor((now - started) / 1000);
      $('#writeClock').textContent = pad2(Math.floor(seconds / 60)) + ':' + pad2(seconds % 60);

      if (raw < 1) {
        requestAnimationFrame(frame);
      } else {
        window.setTimeout(function () {
          if (token !== state.run) return;
          finishWriting();
        }, reduceMotion ? 120 : 340);
      }
    }

    requestAnimationFrame(frame);
  }

  function setProgress(pct, done, raw) {
    $('#pct').textContent = String(pct);
    $('#yearsDone').textContent = String(done);
    $('#barFill').style.width = pct + '%';
    $('#barDot').style.left = pct + '%';

    if (!progressEls) progressEls = $$('#steps .step');
    setStep(progressEls[0], 'done');
    setStep(progressEls[1], raw >= 0.34 ? 'done' : raw >= 0.02 ? 'on' : '');
    setStep(progressEls[2], raw >= 0.94 ? 'done' : raw >= 0.34 ? 'on' : '');
    setStep(progressEls[3], raw >= 1 ? 'done' : raw >= 0.94 ? 'on' : '');
  }

  function setStep(el, stateName) {
    if (!el) return;
    el.classList.remove('is-on', 'is-done');
    if (stateName === 'on') el.classList.add('is-on');
    if (stateName === 'done') el.classList.add('is-done');
  }

  function finishWriting() {
    if (!state.result) return;
    renderResult();
    showScreen('reading', false);
    try { history.replaceState({ screen: 'reading' }, '', '#reading'); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ */
  /* 结果页                                                              */
  /* ------------------------------------------------------------------ */

  function renderResult() {
    var r = state.result;
    var p = r.profile;
    var reading = r.reading;
    var names = p.names.join(' & ');
    var range = p.startYear + ' — ' + p.endYear;
    var startYear = p.startYear;
    var endYear = p.endYear;

    $('#resultDate').textContent = formatDate(r.createdAt);
    $('#resultEyebrow').textContent = p.mode === 'couple' ? 'TWO PEOPLE, ONE LIFE' : 'ONE PERSON, ONE LIFE';
    $('#resultTitle').textContent = reading.title;
    $('#resultSub').textContent = reading.subtitle;
    $('#resultNames').textContent = names;
    $('#resultRange').textContent = range;
    $('#scoreNum').textContent = String(reading.score);
    $('#scoreLabel').textContent = reading.scoreLabel;
    $('#scoreRing').style.setProperty('--deg', Math.round(reading.score * 3.6) + 'deg');
    $('#scoreNote').textContent = '「' + reading.scoreLabel + '」是趣味表达，不是心理测评，也不是对关系的评分。';
    $('#resultTags').innerHTML = reading.tags.map(function (tag) {
      return '<span class="rh-tag">' + esc(tag) + '</span>';
    }).join('');

    var heroPhoto = $('#heroPhoto');
    heroPhoto.style.backgroundImage = state.photo
      ? 'url("' + state.photo.url + '")'
      : 'url("assets/veil.jpg")';

    $('#overviewText').textContent = reading.overview;
    $('#overviewCite').textContent = p.mode === 'couple'
      ? '— 一段关于你们的气质侧写'
      : '— 一段关于你的气质侧写';

    $('#peopleList').innerHTML = renderPeople(reading.people);
    $('#relationSectionTitle').textContent = reading.relationship.title;
    $('#relationCard').innerHTML = renderRelation(reading.relationship);
    $('#thesisText').textContent = reading.strategy.thesis;
    $('#principles').innerHTML = reading.strategy.principles.map(function (text, i) {
      return '<li class="principle"><b>' + pad2(i + 1) + '</b><span>' + esc(text) + '</span></li>';
    }).join('');
    $('#phaseStrip').innerHTML = reading.strategy.phases.map(function (phase) {
      return '<div class="phase">' +
        '<p class="phase-years">' + phase.fromYear + ' — ' + phase.toYear + '</p>' +
        '<p class="phase-name">' + esc(phase.name) + '</p>' +
        '<p class="phase-line">' + esc(phase.line) + '</p>' +
        '</div>';
    }).join('');

    $('#totalYears').textContent = String(r.years.length);
    $('#dockTotal').textContent = String(r.years.length);
    $('#dockRange').textContent = range;
    $('#timelineNote').textContent = '从 ' + startYear + ' 写到 ' + endYear + '。点开任意一年，读那一页的完整生活。年历里的「天气」只是比喻，不是天气预报。';
    $('#timeline').innerHTML = renderTimeline(r.years);
    $('#disclaimer').textContent = reading.disclaimer;

    document.title = reading.title + ' · 我们的一生';
    window.scrollTo(0, 0);
  }

  function renderPeople(people) {
    return people.map(function (person, index) {
      var blocks = [
        { label: '气质侧写', text: person.face },
        { label: '身上的光', text: person.strengths },
        { label: '需要被看见的阴影', text: person.blindspot }
      ].map(function (block, i) {
        return '<div class="person-block' + (i === 0 ? ' first' : '') + '">' +
          '<span class="mini-label">' + esc(block.label) + '</span>' +
          '<p class="person-text">' + esc(block.text) + '</p>' +
          '</div>';
      }).join('');

      return '<article class="person">' +
        '<div class="person-top"><span>' + pad2(index + 1) + '</span><span class="person-arch">' +
        esc(person.archetype) + ' · ' + esc(person.role) + '</span></div>' +
        '<div class="person-head">' +
        '<span class="person-seal" aria-hidden="true">' + esc(person.element) + '</span>' +
        '<div><h3 class="person-name">' + esc(person.name) + '</h3>' +
        '<p class="person-title">' + esc(person.title) + '</p></div>' +
        '</div>' +
        '<div class="tags">' + person.keywords.map(function (keyword) {
          return '<span class="tag">' + esc(keyword) + '</span>';
        }).join('') + '</div>' +
        blocks +
        '<div class="love-line"><span>爱的方式</span><p>' + esc(person.love) + '</p></div>' +
        '</article>';
    }).join('');
  }

  function renderRelation(rel) {
    return '<div class="relation-inner">' +
      '<p class="relation-kicker">CHEMISTRY</p>' +
      '<h3 class="relation-title">' + esc(rel.title) + '</h3>' +
      '<div class="relation-tags">' + rel.keywords.map(function (keyword) {
        return '<span class="relation-tag">' + esc(keyword) + '</span>';
      }).join('') + '</div>' +
      '<p class="relation-chem">' + esc(rel.chemistry) + '</p>' +
      '<div class="relation-divider"></div>' +
      '<div class="rel-row"><span>磨合</span><p>' + esc(rel.friction) + '</p></div>' +
      '<div class="rel-row"><span>练习</span><ol class="rel-advice">' +
      rel.advice.map(function (item, i) {
        return '<li>' + (i + 1) + '. ' + esc(item) + '</li>';
      }).join('') + '</ol></div>' +
      '<p class="relation-line">' + esc(rel.pairLine) + '</p>' +
      '</div>';
  }

  function renderTimeline(years) {
    var sections = [];
    var map = {};

    years.forEach(function (year) {
      var id = year.phaseId || 'phase';
      if (!map[id]) {
        map[id] = {
          id: id,
          name: year.phaseName,
          line: year.phaseLine,
          fromYear: year.year,
          toYear: year.year,
          years: []
        };
        sections.push(map[id]);
      }
      map[id].toYear = year.year;
      map[id].years.push(year);
    });

    return sections.map(function (section, sectionIndex) {
      var rows = section.years.map(function (year) {
        return '<button type="button" class="year-row" data-year="' + year.year + '" aria-label="' +
          esc(year.year + ' 年，' + year.theme + '，展开这一页') + '">' +
          '<span class="year-rail"><span class="year-dot"></span></span>' +
          '<span class="year-main">' +
          '<span class="year-top"><b class="year-num">' + year.year + '</b>' +
          '<span class="year-age">' + esc(ageText(year)) + '</span>' +
          '<span class="year-focus">' + esc(year.focusLabel) + '</span></span>' +
          '<span class="year-kw">' + esc(year.keyword) + ' · ' + esc(year.weather) + '</span>' +
          '<span class="year-theme">' + esc(year.theme) + '</span>' +
          '<span class="year-summary">' + esc(year.summary) + '</span>' +
          '<span class="year-cta">展开这一页 <span aria-hidden="true">→</span></span>' +
          '</span></button>';
      }).join('');

      return '<section class="phase-group">' +
        '<header class="phase-head">' +
        '<span class="phase-no">' + pad2(sectionIndex + 1) + '</span>' +
        '<div><h3 class="phase-title">' + esc(section.name) +
        '<span class="phase-sub">' + esc(section.line) + '</span></h3></div>' +
        '<span class="phase-range">' + section.fromYear + '—' + section.toYear + '</span>' +
        '</header>' +
        '<div class="year-list">' + rows + '</div>' +
        '</section>';
    }).join('');
  }

  function ageText(year) {
    var parts = [];
    if (year.ageA !== null && year.ageA !== undefined) parts.push(year.ageA + ' 岁');
    if (year.mode === 'couple' && year.ageB !== null && year.ageB !== undefined) parts.push(year.ageB + ' 岁');
    if (parts.length) return parts.join(' / ');
    if (year.togetherYear) return '相伴第 ' + year.togetherYear + ' 年';
    return '第 ' + year.index + ' 年';
  }

  function metaAge(year, profile) {
    if (year.ageA !== null && year.ageA !== undefined) {
      var text = year.ageA + (year.mode === 'couple' && year.ageB !== null && year.ageB !== undefined
        ? ' / ' + year.ageB
        : '') + ' 岁';
      return { main: text, together: year.togetherYear ? '在一起第 ' + year.togetherYear + ' 年' : '' };
    }
    if (year.togetherYear) return { main: '在一起第 ' + year.togetherYear + ' 年', together: '' };
    if (profile.city) return { main: '在' + profile.city, together: '' };
    return { main: '第 ' + year.index + ' 年', together: '' };
  }

  /* ------------------------------------------------------------------ */
  /* 年度详情                                                            */
  /* ------------------------------------------------------------------ */

  function openYear(yearNumber) {
    if (!state.result) return;
    var index = -1;
    for (var i = 0; i < state.result.years.length; i++) {
      if (state.result.years[i].year === yearNumber) { index = i; break; }
    }
    if (index < 0) return;

    state.yearIndex = index;
    renderYearDetail(index);
    if (!yearDialog.open) {
      state.lastFocus = document.activeElement;
      document.body.classList.add('modal-open');
      try { yearDialog.showModal(); } catch (e) { yearDialog.setAttribute('open', ''); }
    }
    yearSheet.scrollTop = 0;
    try { yearClose.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }

  function renderYearDetail(index) {
    var r = state.result;
    var p = r.profile;
    var year = r.years[index];
    var total = r.years.length;
    var prev = index > 0 ? r.years[index - 1] : null;
    var next = index < total - 1 ? r.years[index + 1] : null;
    var ages = metaAge(year, p);
    var checks = loadChecks(year.year);
    var domains = [
      { key: 'career', char: '业', label: '事业与创造', en: 'CAREER', text: year.career },
      { key: 'love', char: '爱', label: '爱与相处', en: 'LOVE', text: year.love },
      { key: 'wealth', char: '财', label: '钱与日常', en: 'MONEY', text: year.wealth },
      { key: 'health', char: '身', label: '身心', en: 'BODY', text: year.health },
      { key: 'growth', char: '长', label: '成长与内心', en: 'GROWTH', text: year.growth }
    ];

    var actions = (year.action || []).map(function (text, i) {
      var checked = !!checks[i];
      return '<button type="button" class="action' + (checked ? ' is-done' : '') + '" data-action="' + i +
        '" aria-pressed="' + checked + '"><span class="action-box" aria-hidden="true">✓</span>' +
        '<span class="action-text">' + esc(text) + '</span></button>';
    }).join('');
    var checkedCount = checks.filter(Boolean).length;
    var actionPct = year.action && year.action.length
      ? Math.round((checkedCount / year.action.length) * 100)
      : 0;

    var html = '<header class="yhero">' +
      '<div class="yhero-bg"></div><span class="yhero-shade"></span>' +
      '<div class="yhero-content">' +
      '<div class="yhero-top"><span>YEAR ' + (index + 1) + ' / ' + total + '</span>' +
      '<span>' + esc(year.phaseName) + ' · ' + esc(year.phaseLine) + '</span></div>' +
      '<div class="yhero-copy">' +
      '<p class="yphase">YEAR ' + (index + 1) + ' · ' + esc(year.phaseName) + '</p>' +
      '<div class="yyear">' + year.year + '</div>' +
      '<p class="ymeta"><span>' + esc(ages.main) + '</span>' +
      (ages.together ? '<span class="rh-dot">·</span><span>' + esc(ages.together) + '</span>' : '') +
      '<span class="focus">' + esc(year.focusLabel) + '</span></p>' +
      '<p class="ytheme-label">年度主题 · ' + esc(year.keyword) + '</p>' +
      '<h2 class="ytheme">' + esc(year.theme) + '</h2>' +
      '</div></div></header>' +
      '<div class="ybody">' +
      '<div class="ysummary"><div class="ysummary-top"><span>THIS YEAR</span>' +
      '<span class="weather">' + esc(year.weather) + ' · 比喻</span></div>' +
      '<p class="ysummary-text">' + esc(year.summary) + '</p></div>' +
      '<div class="ychallenge"><span>这一年的功课</span><p>' + esc(year.challenge) + '</p></div>' +
      '<section class="ysec"><div class="ysec-head"><span class="ysec-title display">生活切片</span>' +
      '<span class="ysec-line"></span><span class="ysec-en">LIFE IN FIVE PARTS</span></div>' +
      '<div class="ydomains">' + domains.map(function (domain) {
        return '<div class="ydomain"><span class="ydomain-mark">' + esc(domain.char) + '</span>' +
          '<div><h4>' + esc(domain.label) + '<small>' + esc(domain.en) + '</small></h4>' +
          '<p>' + esc(domain.text) + '</p></div></div>';
      }).join('') + '</div></section>' +
      '<div class="ymilestone"><span>这一年，想一起完成的事</span>' +
      '<strong>' + esc(year.milestone) + '</strong><i></i>' +
      '<small>不必做到完美，先把它放进日历。</small></div>' +
      '<div class="yletter"><div class="yletter-inner">' +
      '<div class="yletter-top"><span>A LETTER TO THIS YEAR</span><b>' + year.year + '</b></div>' +
      '<p>' + esc(year.letter) + '</p>' +
      '<cite>— 写给第 ' + (index + 1) + ' 年的' + esc(p.names.join(' & ')) + '</cite>' +
      '</div></div>' +
      '<section class="yactions"><div class="ysec-head"><span class="ysec-title display">现在就能做</span>' +
      '<span class="ysec-line"></span><span class="ysec-en">THREE THINGS</span></div>' +
      '<div class="action-list">' + actions + '</div>' +
      '<div class="action-progress"><span class="ap-line"><i style="width:' + actionPct + '%"></i></span>' +
      '<span id="actionCount">' + checkedCount + ' / ' + (year.action || []).length + ' 已经放进日程</span></div>' +
      '</section>' +
      '<nav class="ynav">' +
      '<button type="button" class="ynav-card"' + (prev ? ' data-goto-year="' + prev.year + '"' : ' disabled') + '>' +
      '<span>← 上一年</span><b>' + (prev ? prev.year : '—') + '</b>' +
      '<small>' + (prev ? esc(prev.theme) : '已经是第一年') + '</small></button>' +
      '<button type="button" class="ynav-card next"' + (next ? ' data-goto-year="' + next.year + '"' : ' disabled') + '>' +
      '<span>下一年 →</span><b>' + (next ? next.year : '—') + '</b>' +
      '<small>' + (next ? esc(next.theme) : '已经是最后一年') + '</small></button>' +
      '</nav>' +
      '<div class="yfoot"><button type="button" data-close>合上这一页</button></div>' +
      '</div>';

    yearSheet.innerHTML = html;
  }

  function toggleYearAction(button) {
    var done = !button.classList.contains('is-done');
    button.classList.toggle('is-done', done);
    button.setAttribute('aria-pressed', String(done));

    var actions = $$('.action', yearSheet);
    var checks = actions.map(function (action) { return action.classList.contains('is-done'); });
    var year = state.result.years[state.yearIndex];
    saveChecks(year.year, checks);

    var count = checks.filter(Boolean).length;
    var pct = actions.length ? Math.round((count / actions.length) * 100) : 0;
    var line = $('.action-progress .ap-line i', yearSheet);
    var label = $('#actionCount', yearSheet);
    if (line) line.style.width = pct + '%';
    if (label) label.textContent = count + ' / ' + actions.length + ' 已经放进日程';
  }

  function checksKey(yearNumber) {
    return 'xcdym-life:' + state.result.id + ':' + yearNumber;
  }

  function loadChecks(yearNumber) {
    try {
      var raw = localStorage.getItem(checksKey(yearNumber));
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveChecks(yearNumber, checks) {
    try {
      localStorage.setItem(checksKey(yearNumber), JSON.stringify(checks));
    } catch (e) { /* 隐私模式或空间不足，忽略 */ }
  }

  function closeYear() {
    if (yearDialog.open) {
      yearDialog.close();
    } else {
      yearDialog.removeAttribute('open');
      document.body.classList.remove('modal-open');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 屏幕切换、观察器、提示                                              */
  /* ------------------------------------------------------------------ */

  function showScreen(name, push) {
    if (name === 'writing' && !state.result) name = 'create';
    if (name === 'reading' && !state.result) name = 'create';

    if (currentScreen === 'writing' && name !== 'writing') state.run++;

    $$('.screen').forEach(function (screen) {
      var on = screen.getAttribute('data-screen') === name;
      screen.hidden = !on;
      screen.classList.toggle('is-active', on);
    });
    document.body.setAttribute('data-screen', name);
    currentScreen = name;
    if (name === 'reading') dock.classList.remove('is-on');

    if (push) {
      try { history.pushState({ screen: name }, '', '#' + name); } catch (e) { /* ignore */ }
    } else if (name === 'create') {
      try { history.replaceState({ screen: 'create' }, '', '#create'); } catch (e) { /* ignore */ }
    }

    window.scrollTo(0, 0);

    if (name === 'reading' && state.result) {
      document.title = state.result.reading.title + ' · 我们的一生';
    } else if (name === 'writing') {
      document.title = '正在写下我们的一生 · xcdym';
    } else {
      document.title = '我们的一生 · 从一张照片，读到往后的每一年';
    }
  }

  function goCreate() {
    closeYear();
    showScreen('create', true);
  }

  function setupObservers() {
    if (!('IntersectionObserver' in window)) {
      dock.classList.add('is-on');
      return;
    }

    heroObserver = new IntersectionObserver(function (entries) {
      var entry = entries[0];
      dock.classList.toggle('is-on', !entry.isIntersecting && currentScreen === 'reading');
    }, { threshold: 0.04 });
    heroObserver.observe($('#resultHero'));

    timelineObserver = new IntersectionObserver(function (entries) {
      timelineInView = entries[0].isIntersecting;
      if (dockLabel) dockLabel.textContent = timelineInView ? '回到顶部' : '翻开年历';
      if (dockArrow) dockArrow.textContent = timelineInView ? '↑' : '↗';
    }, { threshold: 0.08 });
    timelineObserver.observe($('#timelineSection'));
  }

  function showToast(message) {
    var toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-on');
    }, 2600);
  }

  function nudge(el) {
    el.classList.remove('is-nudge');
    void el.offsetWidth;
    el.classList.add('is-nudge');
    window.setTimeout(function () { el.classList.remove('is-nudge'); }, 500);
  }

  init();
})();
