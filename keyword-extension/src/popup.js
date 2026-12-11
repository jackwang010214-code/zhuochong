/* 关键词窗宠 · 工具栏弹窗 */
(function () {
  'use strict';

  var KW = globalThis.KW;
  var enabledEl = document.getElementById('enabled');
  var countEl = document.getElementById('count');
  var statText = document.getElementById('stat-text');
  var subEl = document.getElementById('sub');
  var resumeEl = document.getElementById('resume');
  var petToggle = document.getElementById('pet-toggle');
  var settings = null;
  var tabId = null;

  function render() {
    enabledEl.checked = !!settings.enabled;
    var hidden = !!(settings.pet && settings.pet.hidden);
    petToggle.textContent = hidden ? '显示窗宠形象' : '隐藏窗宠形象';
    var until = settings.pausedUntil || 0;
    var paused = until > Date.now();
    if (!settings.enabled) {
      subEl.textContent = '已关闭';
      resumeEl.hidden = true;
    } else if (paused) {
      var mins = Math.ceil((until - Date.now()) / 60000);
      subEl.textContent = '暂停中（约 ' + mins + ' 分钟）';
      resumeEl.hidden = false;
    } else {
      subEl.textContent = '正在运行';
      resumeEl.hidden = true;
    }
  }

  function askTab() {
    if (tabId == null) {
      countEl.textContent = '–';
      statText.textContent = '当前页面不可用';
      return;
    }
    try {
      KW.ext.tabs.sendMessage(tabId, { type: 'kwpet:stats' }, function (res) {
        if (KW.ext.runtime.lastError || !res || !res.ok) {
          countEl.textContent = '–';
          statText.textContent = '当前页面不可用';
          return;
        }
        if (!res.active) {
          countEl.textContent = '0';
          statText.textContent = '窗宠在此页未运行';
          return;
        }
        countEl.textContent = String(res.count);
        statText.textContent = '本页命中 · ' + res.keywords + ' 个关键词生效';
      });
    } catch (e) {
      countEl.textContent = '–';
      statText.textContent = '当前页面不可用';
    }
  }

  enabledEl.addEventListener('change', function () {
    KW.saveSettings({ enabled: enabledEl.checked }).then(function (next) {
      settings = next;
      render();
    });
  });

  document.getElementById('pause').addEventListener('click', function () {
    KW.saveSettings({ pausedUntil: Date.now() + 30 * 60 * 1000 }).then(function (next) {
      settings = next;
      render();
    });
  });

  petToggle.addEventListener('click', function () {
    var hidden = !(settings.pet && settings.pet.hidden);
    var pet = Object.assign({}, settings.pet || {}, { hidden: hidden });
    KW.saveSettings({ pet: pet }).then(function (next) {
      settings = next;
      render();
    });
  });

  resumeEl.addEventListener('click', function (e) {
    e.preventDefault();
    KW.saveSettings({ pausedUntil: 0 }).then(function (next) {
      settings = next;
      render();
    });
  });

  document.getElementById('options').addEventListener('click', function () {
    try { KW.ext.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
    window.close();
  });

  try {
    KW.ext.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (tabs && tabs[0] && /^https?:|^file:/.test(tabs[0].url || '')) tabId = tabs[0].id;
      else if (tabs && tabs[0]) tabId = tabs[0].id;
      askTab();
    });
  } catch (e) {
    askTab();
  }

  KW.getSettings().then(function (s) {
    settings = s;
    render();
  });
})();
