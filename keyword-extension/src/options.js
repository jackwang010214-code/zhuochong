/* 关键词窗宠 · 设置页逻辑 */
(function () {
  'use strict';

  var KW = globalThis.KW;
  var settings = null;
  var listEl = document.getElementById('list');
  var metaEl = document.getElementById('kw-meta');
  var pauseMeta = document.getElementById('pause-meta');
  var sitesEl = document.getElementById('sites');
  var enabledEl = document.getElementById('enabled');
  var petMeta = document.getElementById('pet-meta');
  var petMini = document.getElementById('pet-mini');
  var petHint = document.getElementById('pet-hint');
  var petToggle = document.getElementById('pet-toggle');
  var sizeEl = document.getElementById('pet-size');
  var sizeVal = document.getElementById('pet-size-val');
  var presetsEl = document.getElementById('size-presets');
  var formEl = document.getElementById('add-form');
  var inputEl = document.getElementById('new-kw');

  function toast(text) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 250);
    }, 1800);
  }

  function save(patch) {
    return KW.saveSettings(patch).then(function (next) {
      settings = next;
      render();
    });
  }

  // 滑块 + 缩略图联动（仅预览，不改设置）
  function paintSize(size) {
    var min = KW.PET_SIZE.min;
    var max = KW.PET_SIZE.max;
    size = KW.clampPetSize(size);
    sizeEl.value = String(size);
    sizeVal.textContent = size + ' px';
    var pct = ((size - min) / (max - min)) * 100;
    sizeEl.style.setProperty('--p', pct.toFixed(1) + '%');
    var w = Math.round(30 + ((size - min) / (max - min)) * 34);
    petMini.style.width = w + 'px';
    petMini.style.height = Math.round((w * 356) / 202) + 'px';
    Array.prototype.forEach.call(presetsEl.querySelectorAll('button'), function (b) {
      b.classList.toggle('on', Number(b.dataset.size) === size);
    });
  }

  function saveSize(size) {
    size = KW.clampPetSize(size);
    var pet = Object.assign({}, settings.pet || {}, { size: size });
    save({ pet: pet }).then(function () {
      toast('窗宠大小：' + size + ' px');
    });
  }

  function render() {
    enabledEl.checked = !!settings.enabled;

    // 窗宠形象显示 / 隐藏
    var petHidden = !!(settings.pet && settings.pet.hidden);
    petMeta.textContent = petHidden ? '已隐藏' : '显示中';
    petMini.classList.toggle('off', petHidden);
    petToggle.textContent = petHidden ? '显示窗宠' : '隐藏窗宠';
    petToggle.classList.toggle('primary', petHidden);
    petHint.textContent = petHidden
      ? '形象已关掉。关键词仍然会被框出来，点右边按钮可以让它回来。'
      : '关掉形象后，关键词照样会被框出来，只是网页里不再出现这只小宇航员。';

    paintSize(settings.pet.size);

    var kws = settings.keywords || [];
    var on = kws.filter(function (k) { return k.enabled; }).length;
    metaEl.textContent = kws.length + ' 个关键词 · 启用 ' + on;

    listEl.textContent = '';
    if (!kws.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '还没有关键词，先在上面添加一个';
      listEl.appendChild(empty);
    }

    kws.forEach(function (kw) {
      var li = document.createElement('li');
      li.className = 'item' + (kw.enabled ? '' : ' off');

      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!kw.enabled;
      cb.title = kw.enabled ? '停用' : '启用';
      cb.addEventListener('change', function () {
        var next = settings.keywords.map(function (k) {
          return k.id === kw.id ? { id: k.id, text: k.text, enabled: cb.checked } : k;
        });
        save({ keywords: next });
      });

      var span = document.createElement('span');
      span.className = 'kw-text';
      span.textContent = kw.text;

      var del = document.createElement('button');
      del.className = 'kw-del';
      del.type = 'button';
      del.title = '删除';
      del.textContent = '×';
      del.addEventListener('click', function () {
        var next = settings.keywords.filter(function (k) { return k.id !== kw.id; });
        save({ keywords: next }).then(function () { toast('已删除「' + kw.text + '」'); });
      });

      li.appendChild(cb);
      li.appendChild(span);
      li.appendChild(del);
      listEl.appendChild(li);
    });

    // 暂停状态
    var until = settings.pausedUntil || 0;
    if (until > Date.now()) {
      var mins = Math.ceil((until - Date.now()) / 60000);
      pauseMeta.textContent = '已暂停，约 ' + mins + ' 分钟后恢复';
    } else {
      pauseMeta.textContent = '运行中';
    }

    // 站点黑名单
    sitesEl.textContent = '';
    var sites = settings.pausedSites || [];
    if (sites.length) {
      var head = document.createElement('p');
      head.className = 'hint';
      head.textContent = '这些网站不运行：';
      sitesEl.appendChild(head);
      sites.forEach(function (host) {
        var row = document.createElement('div');
        row.className = 'site-row';
        var s = document.createElement('span');
        s.textContent = host;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = '恢复';
        btn.addEventListener('click', function () {
          var next = (settings.pausedSites || []).filter(function (h) { return h !== host; });
          save({ pausedSites: next });
        });
        row.appendChild(s);
        row.appendChild(btn);
        sitesEl.appendChild(row);
      });
    }
  }

  function load() {
    KW.getSettings().then(function (s) {
      settings = s;
      render();
    });
  }

  enabledEl.addEventListener('change', function () {
    save({ enabled: enabledEl.checked });
  });

  petToggle.addEventListener('click', function () {
    var hidden = !(settings.pet && settings.pet.hidden);
    var pet = Object.assign({}, settings.pet || {}, { hidden: hidden });
    save({ pet: pet }).then(function () {
      toast(hidden ? '已隐藏窗宠形象' : '窗宠回来了');
    });
  });

  sizeEl.addEventListener('input', function () {
    paintSize(Number(sizeEl.value));
  });

  sizeEl.addEventListener('change', function () {
    saveSize(Number(sizeEl.value));
  });

  presetsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-size]');
    if (!btn) return;
    paintSize(Number(btn.dataset.size));
    saveSize(Number(btn.dataset.size));
  });

  formEl.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = (inputEl.value || '').trim();
    if (!text) return;
    var exists = (settings.keywords || []).some(function (k) {
      return k.text.toLowerCase() === text.toLowerCase();
    });
    if (exists) {
      toast('「' + text + '」已经在列表里了');
      inputEl.select();
      return;
    }
    var next = (settings.keywords || []).concat([{
      id: KW.newKeywordId(),
      text: text,
      enabled: true
    }]);
    save({ keywords: next }).then(function () {
      inputEl.value = '';
      inputEl.focus();
      toast('已添加「' + text + '」');
    });
  });

  document.getElementById('pause-30').addEventListener('click', function () {
    save({ pausedUntil: Date.now() + 30 * 60 * 1000 }).then(function () {
      toast('已暂停 30 分钟');
    });
  });

  document.getElementById('pause-off').addEventListener('click', function () {
    save({ pausedUntil: 0 }).then(function () { toast('已恢复提醒'); });
  });

  document.getElementById('reset').addEventListener('click', function () {
    if (!confirm('把关键词列表恢复成第一版默认的 13 个词？现有列表会被替换。')) return;
    save({ keywords: KW.defaultKeywords() }).then(function () {
      toast('已恢复默认关键词');
    });
  });

  // 设置页长时间打开时，跟着别处的改动刷新
  KW.subscribe(function (next) {
    settings = next;
    render();
  });

  load();
})();
