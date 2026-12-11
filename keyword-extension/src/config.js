/* 关键词窗宠 · 公共配置与存储层
 *
 * 同时被 content script、设置页、弹窗加载。有 chrome.storage 就用它，
 * 没有（本地测试页）就退回 localStorage，方便在不装扩展的情况下预览效果。
 */
(function (root) {
  'use strict';

  var VERSION = 1;

  // 第一版先做这些词；用户在设置页可以随意增删
  var DEFAULT_TEXTS = [
    '自杀', '起诉', '曝光', 'Tiktok', '抖音', '微博',
    '快手', '政府', '警察', '警', '报警', '跳楼', '天台'
  ];

  function defaultKeywords() {
    return DEFAULT_TEXTS.map(function (text, i) {
      return { id: 'kw' + (i + 1), text: text, enabled: true };
    });
  }

  // 窗宠形象宽度（px）：太小看不清表情，太大会挡内容，所以给了区间
  var PET_SIZE = { min: 72, max: 200, def: 112 };

  function clampPetSize(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n <= 0) n = PET_SIZE.def;
    return Math.min(PET_SIZE.max, Math.max(PET_SIZE.min, n));
  }

  var DEFAULTS = {
    version: VERSION,
    enabled: true,        // 总开关
    pausedUntil: 0,       // 临时暂停的截止时间戳
    pausedSites: [],      // 不运行的站点 host 列表
    keywords: null,       // null 表示还没初始化
    pet: { hidden: false, x: null, y: null, size: PET_SIZE.def }
  };

  // ---------- 存储适配 -----------------------------------------------------
  var ext = (root.chrome && root.chrome.runtime && root.chrome.runtime.id)
    ? root.chrome
    : (root.browser && root.browser.runtime && root.browser.runtime.id ? root.browser : null);
  var hasExtStorage = !!(ext && ext.storage && ext.storage.local);

  var MEM_KEY = '__kwpet_store__';
  var localSubs = [];

  function localRead() {
    try {
      return JSON.parse(root.localStorage.getItem(MEM_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function localWrite(patch) {
    var next = Object.assign({}, localRead(), patch);
    try {
      root.localStorage.setItem(MEM_KEY, JSON.stringify(next));
    } catch (e) { /* 私密模式等情况下忽略 */ }
    localSubs.slice().forEach(function (fn) {
      try { fn(next); } catch (e) { /* noop */ }
    });
    return Promise.resolve();
  }

  function rawGet() {
    if (!hasExtStorage) return Promise.resolve(localRead());
    try {
      var maybe = ext.storage.local.get(null);
      if (maybe && typeof maybe.then === 'function') return maybe;
    } catch (e) { /* 老接口，走回调 */ }
    return new Promise(function (resolve) {
      ext.storage.local.get(null, function (v) { resolve(v || {}); });
    });
  }

  function rawSet(patch) {
    if (!hasExtStorage) return localWrite(patch);
    try {
      var maybe = ext.storage.local.set(patch);
      if (maybe && typeof maybe.then === 'function') return maybe;
    } catch (e) { /* 老接口，走回调 */ }
    return new Promise(function (resolve) {
      ext.storage.local.set(patch, function () { resolve(); });
    });
  }

  // ---------- 规范化 -------------------------------------------------------
  function normalize(raw) {
    var s = Object.assign({}, DEFAULTS, raw || {});
    if (!Array.isArray(s.keywords) || s.keywords.length === 0) {
      s.keywords = defaultKeywords();
    } else {
      s.keywords = s.keywords
        .filter(function (k) { return k && typeof k.text === 'string' && k.text.trim(); })
        .map(function (k, i) {
          return {
            id: k.id || ('kw' + (i + 1) + '-' + Math.random().toString(36).slice(2, 7)),
            text: k.text,
            enabled: k.enabled !== false
          };
        });
    }
    if (!Array.isArray(s.pausedSites)) s.pausedSites = [];
    var pet = (s.pet && typeof s.pet === 'object') ? s.pet : {};
    s.pet = {
      hidden: !!pet.hidden,
      x: typeof pet.x === 'number' ? pet.x : null,
      y: typeof pet.y === 'number' ? pet.y : null,
      size: clampPetSize(pet.size)
    };
    s.version = VERSION;
    return s;
  }

  function getSettings() {
    return rawGet().then(normalize);
  }

  function saveSettings(patch) {
    return getSettings().then(function (cur) {
      var next = normalize(Object.assign({}, cur, patch));
      return rawSet(next).then(function () { return next; });
    });
  }

  // ---------- 订阅 ---------------------------------------------------------
  function subscribe(fn) {
    if (hasExtStorage) {
      var listener = function (changes, area) {
        if (area !== 'local') return;
        getSettings().then(fn);
      };
      try {
        ext.storage.onChanged.addListener(listener);
        return function () { ext.storage.onChanged.removeListener(listener); };
      } catch (e) { /* 没有 onChanged 就退化成不监听 */ }
    }
    localSubs.push(fn);
    return function () {
      var i = localSubs.indexOf(fn);
      if (i >= 0) localSubs.splice(i, 1);
    };
  }

  // ---------- 杂项 ---------------------------------------------------------
  function isActive(settings) {
    if (!settings || !settings.enabled) return false;
    if (settings.pausedUntil && settings.pausedUntil > Date.now()) return false;
    var host = location.hostname;
    if (host && (settings.pausedSites || []).indexOf(host) !== -1) return false;
    return true;
  }

  function newKeywordId() {
    return 'kw-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  var assetUrl = (ext && ext.runtime && ext.runtime.getURL)
    ? ext.runtime.getURL('assets/pet-body.png')
    : 'assets/pet-body.png';

  root.KW = Object.assign(root.KW || {}, {
    VERSION: VERSION,
    DEFAULTS: DEFAULTS,
    PET_SIZE: PET_SIZE,
    clampPetSize: clampPetSize,
    defaultKeywords: defaultKeywords,
    normalize: normalize,
    getSettings: getSettings,
    saveSettings: saveSettings,
    subscribe: subscribe,
    isActive: isActive,
    newKeywordId: newKeywordId,
    assetUrl: assetUrl,
    hasExtStorage: hasExtStorage,
    ext: ext
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
