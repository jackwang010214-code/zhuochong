/* 关键词窗宠 · 内容脚本
 *
 * 职责：扫描当前页面可见文字 -> 按关键词匹配（跨节点、忽略英文大小写）
 *      -> 用覆盖层框出所有命中位置 -> 驱动窗宠做表情/气泡 -> 同步设置变更。
 * 设计约束：不改动页面原有 DOM 结构与排版，全部在本地完成。
 */
(function () {
  'use strict';

  var KW = globalThis.KW;
  if (!KW || !KW.getSettings || !KW.createPet) return;
  if (window.top !== window) return;                    // 只在顶层页面运行
  if (globalThis.__KW_PET_LOADED__) return;
  globalThis.__KW_PET_LOADED__ = true;

  var BARRIER = '\u0001';        // 块级边界，命中不得跨过
  var MAX_NODES = 24000;
  var MAX_CHARS = 400000;
  var RESCAN_DELAY = 420;
  var ALERT_GAP = 5200;          // 两轮提醒之间的间隔
  var MIN_SCAN_GAP = 900;        // 两次重扫之间的最短间隔，避免频繁重排页面把 CPU 拉满
  var BUBBLE_TTL = 9000;
  var DEBUG = /[?&]kwpetdebug=1/.test(location.search);

  var EXCLUDED_TAGS = {
    SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, TEXTAREA: 1, INPUT: 1,
    SELECT: 1, OPTION: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, CANVAS: 1,
    SVG: 1, VIDEO: 1, AUDIO: 1, HEAD: 1, META: 1, LINK: 1
  };

  var OVERLAY_CSS = [
    ':host { all: initial; }',
    '.layer { position: fixed; inset: 0; pointer-events: none; z-index: 1; }',
    '.box {',
    '  position: fixed; pointer-events: none; box-sizing: border-box;',
    '  border: 2px solid rgba(255,186,64,.95);',
    '  border-radius: 5px;',
    '  background: linear-gradient(180deg, rgba(255,205,96,.13), rgba(255,205,96,.03));',
    '  box-shadow: 0 0 0 1px rgba(0,0,0,.16), 0 0 14px rgba(255,182,54,.42);',
    '  transition: border-color .15s ease, box-shadow .15s ease;',
    '}',
    '.box.focus {',
    '  border-color: rgba(110,238,255,.98);',
    '  box-shadow: 0 0 0 2px rgba(90,226,240,.28), 0 0 24px rgba(110,238,255,.85);',
    '}',
    '@keyframes kp-pop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: scale(1); } }',
    '.box.pop { animation: kp-pop .26s ease-out 1; }'
  ].join('\n');

  var PHRASE_SINGLE = [
    '抓到「{kw}」啦！',
    '发现「{kw}」，我盯上了。',
    '「{kw}」出现在这一页。',
    '这页有「{kw}」，给你框好了。'
  ];

  var settings = null;
  var matches = [];          // [{ kw, ranges, text }]
  var boxes = [];            // 覆盖层里的框，与 paint() 的顺序一致
  var alerted = Object.create(null);
  var pet = null;
  var overlayHost = null;
  var overlayLayer = null;
  var observer = null;
  var scanTimer = 0;
  var rafId = 0;
  var alertQueue = [];
  var alertTimer = 0;
  var cursor = 0;
  var active = false;
  var styleCache = null;
  var displayCache = null;
  var lastScanAt = 0;

  // ---------- 小工具 -------------------------------------------------------
  function now() { return Date.now(); }

  // 页面带 ?kwpetdebug=1 时，把运行状态写到 <html data-kwpet>，方便自动化验收
  function debugStamp() {
    if (!DEBUG) return;
    try {
      document.documentElement.setAttribute('data-kwpet', JSON.stringify({
        matches: matches.length,
        boxes: boxes.length,
        scrollY: Math.round(window.scrollY),
        at: Date.now()
      }));
    } catch (e) { /* ignore */ }
  }

  function lowerAscii(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      out += (c >= 65 && c <= 90) ? String.fromCharCode(c + 32) : s.charAt(i);
    }
    return out;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function pickPhrase(kw, count) {
    var t = PHRASE_SINGLE[Math.floor(Math.random() * PHRASE_SINGLE.length)];
    return t.replace('{kw}', escapeHtml(kw.text));
  }

  // ---------- 可见性 / 可扫描性 -------------------------------------------
  function isScannable(el) {
    var tag = el.tagName;
    if (EXCLUDED_TAGS[tag]) return false;
    if (el.hasAttribute && el.hasAttribute('data-kwpet-ignore')) return false;

    var hit = styleCache.get(el);
    if (hit !== undefined) return hit;

    var ok = true;
    var probe = el;
    var guard = 0;
    while (probe && probe !== document.body && guard++ < 400) {
      if (probe.hasAttribute && probe.hasAttribute('data-kwpet-ignore')) { ok = false; break; }
      var cachedProbe = styleCache.get(probe);
      if (cachedProbe !== undefined) { ok = cachedProbe; break; }
      probe = probe.parentElement;
    }
    if (ok) {
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') ok = false;
      else if (el.getClientRects().length === 0) ok = false;
    }
    styleCache.set(el, ok);
    return ok;
  }

  function displayOf(el) {
    var d = displayCache.get(el);
    if (d === undefined) {
      d = getComputedStyle(el).display || '';
      displayCache.set(el, d);
    }
    return d;
  }

  // 两个文本节点之间是否要插入块级边界
  function needsBarrier(a, b) {
    var chain = new Set();
    for (var e = a.parentElement; e; e = e.parentElement) chain.add(e);
    var x = b.parentElement;
    while (x && !chain.has(x)) x = x.parentElement;
    if (!x || x === document.body || x === document.documentElement) return true;
    var d = displayOf(x);
    if (d.indexOf('inline') !== 0) return true;
    return d === 'inline-block' || d === 'inline-flex' || d === 'inline-grid' || d === 'inline-table';
  }

  // ---------- 扫描 ---------------------------------------------------------
  function collectText() {
    var body = document.body;
    if (!body) return null;
    styleCache = new WeakMap();
    displayCache = new WeakMap();

    var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var t = node.nodeValue;
        if (!t || !t.trim()) return NodeFilter.FILTER_REJECT;
        var p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        return isScannable(p) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });

    var parts = [];
    var segs = [];
    var cur = 0;
    var prev = null;
    var nodeCount = 0;

    while (true) {
      var node = walker.nextNode();
      if (!node) break;
      if (++nodeCount > MAX_NODES) break;
      var text = node.nodeValue;
      if (cur + text.length > MAX_CHARS) break;
      if (prev && needsBarrier(prev, node)) {
        parts.push(BARRIER);
        cur += 1;
      }
      segs.push({ node: node, start: cur, end: cur + text.length });
      parts.push(text);
      cur += text.length;
      prev = node;
    }

    return { text: parts.join(''), segs: segs };
  }

  function makeRanges(segs, start, end) {
    var out = [];
    var lo = 0;
    var hi = segs.length - 1;
    var idx = segs.length;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (segs[mid].end > start) { idx = mid; hi = mid - 1; } else { lo = mid + 1; }
    }
    for (var i = idx; i < segs.length && segs[i].start < end; i++) {
      var seg = segs[i];
      var s = Math.max(start, seg.start) - seg.start;
      var e = Math.min(end, seg.end) - seg.start;
      if (e <= s) continue;
      try {
        var r = document.createRange();
        r.setStart(seg.node, s);
        r.setEnd(seg.node, e);
        out.push(r);
      } catch (err) { /* 节点已失效 */ }
    }
    return out;
  }

  function findMatches(text, segs, keywords) {
    var hay = lowerAscii(text);
    var found = [];

    for (var k = 0; k < keywords.length; k++) {
      var kw = keywords[k];
      if (!kw.enabled) continue;
      var needleRaw = String(kw.text || '').trim();
      if (!needleRaw) continue;
      var needle = lowerAscii(needleRaw);
      var from = 0;
      while (true) {
        var i = hay.indexOf(needle, from);
        if (i === -1) break;
        found.push({ kw: kw, start: i, end: i + needle.length });
        from = i + 1;
      }
    }

    // 长词优先，被包含的短命中不再单独框选（例如“警察”命中后不再重复框“警”）
    found.sort(function (a, b) {
      return (b.end - b.start) - (a.end - a.start) || a.start - b.start;
    });

    var accepted = [];
    for (var j = 0; j < found.length; j++) {
      var m = found[j];
      if (text.slice(m.start, m.end).indexOf(BARRIER) !== -1) continue;
      var clash = false;
      for (var a = 0; a < accepted.length; a++) {
        if (m.start < accepted[a].end && accepted[a].start < m.end) { clash = true; break; }
      }
      if (clash) continue;
      m.ranges = makeRanges(segs, m.start, m.end);
      if (m.ranges.length) accepted.push(m);
    }
    accepted.sort(function (a, b) { return a.start - b.start; });
    return accepted;
  }

  // ---------- 覆盖层 -------------------------------------------------------
  function mountOverlay() {
    if (overlayHost) return;
    overlayHost = document.createElement('div');
    overlayHost.setAttribute('data-kwpet-root', '');
    overlayHost.setAttribute('data-kwpet-ignore', '');
    overlayHost.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147482999;';
    var shadow = overlayHost.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = OVERLAY_CSS;
    shadow.appendChild(style);
    overlayLayer = document.createElement('div');
    overlayLayer.className = 'layer';
    shadow.appendChild(overlayLayer);
    (document.body || document.documentElement).appendChild(overlayHost);
  }

  function unmountOverlay() {
    if (overlayHost) overlayHost.remove();
    overlayHost = null;
    overlayLayer = null;
    boxes = [];
  }

  function clearBoxes() {
    if (!overlayLayer) return;
    while (overlayLayer.firstChild) overlayLayer.removeChild(overlayLayer.firstChild);
    boxes = [];
  }

  function collectRects() {
    var rects = [];
    var vh = window.innerHeight;
    var MAX_RECTS = 600;
    for (var mi = 0; mi < matches.length; mi++) {
      var m = matches[mi];
      for (var ri = 0; ri < m.ranges.length; ri++) {
        var list;
        try {
          list = m.ranges[ri].getClientRects();
        } catch (e) { continue; }
        for (var i = 0; i < list.length; i++) {
          var rc = list[i];
          if (rc.width < 2 || rc.height < 2) continue;
          if (rc.bottom < -1200 || rc.top > vh + 1200) continue;
          rects.push({ r: rc, mi: mi });
          if (rects.length >= MAX_RECTS) return rects;
        }
      }
    }
    return rects;
  }

  function paint() {
    if (!overlayLayer) return;
    var rects = collectRects();
    if (rects.length !== boxes.length) {
      clearBoxes();
      var frag = document.createDocumentFragment();
      for (var i = 0; i < rects.length; i++) {
        var b = document.createElement('div');
        b.className = 'box pop';
        b.dataset.mi = String(rects[i].mi);
        boxes.push(b);
        frag.appendChild(b);
      }
      overlayLayer.appendChild(frag);
      setTimeout(function () {
        boxes.forEach(function (n) { n.classList.remove('pop'); });
      }, 320);
    }
    for (var j = 0; j < rects.length; j++) {
      var rc = rects[j].r;
      var el = boxes[j];
      el.style.left = rc.left + 'px';
      el.style.top = rc.top + 'px';
      el.style.width = Math.max(0, rc.width) + 'px';
      el.style.height = Math.max(0, rc.height) + 'px';
    }
    debugStamp();
  }

  function schedulePaint() {
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      paint();
    });
  }

  function focusMatch(mi) {
    boxes.forEach(function (b) {
      b.classList.toggle('focus', Number(b.dataset.mi) === mi);
    });
    setTimeout(function () {
      boxes.forEach(function (b) { b.classList.remove('focus'); });
    }, 1800);
  }

  function scrollToMatch(mi) {
    var m = matches[mi];
    if (!m || !m.ranges.length) return;
    var node = m.ranges[0].startContainer;
    var el = node.nodeType === 1 ? node : node.parentElement;
    if (el && el.scrollIntoView) {
      try {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      } catch (e) {
        el.scrollIntoView();
      }
    }
    schedulePaint();
    setTimeout(function () { schedulePaint(); focusMatch(mi); }, 420);
  }

  function nextMatch() {
    if (!matches.length) return;
    cursor = (cursor + 1) % matches.length;
    scrollToMatch(cursor);
    if (pet) {
      pet.showBubble('第 <b>' + (cursor + 1) + '</b> / ' + matches.length + ' 处', {
        text: '继续往下看',
        canNext: matches.length > 1,
        ttl: BUBBLE_TTL
      });
    }
  }

  // ---------- 窗宠 ---------------------------------------------------------
  function mountPet() {
    if (pet) return;
    pet = KW.createPet({
      size: settings.pet.size,
      x: settings.pet.x,
      y: settings.pet.y,
      onTap: function () {
        if (pet) pet.react('tap');
      },
      onNext: nextMatch,
      onMenu: onMenuAction,
      onDragEnd: function (x, y) {
        settings.pet.x = x;
        settings.pet.y = y;
        KW.saveSettings({ pet: settings.pet });
        if (pet) pet.hideBubble();
      }
    });
    (document.body || document.documentElement).appendChild(pet.el);
    pet.setVisible(!settings.pet.hidden);
  }

  function unmountPet() {
    if (pet) pet.destroy();
    pet = null;
  }

  function onMenuAction(act) {
    if (!pet) return;
    if (act === 'next') { nextMatch(); return; }
    if (act === 'pause') {
      settings.pausedUntil = now() + 30 * 60 * 1000;
      KW.saveSettings({ pausedUntil: settings.pausedUntil });
      showToast('已暂停 30 分钟');
      return;
    }
    if (act === 'site') {
      var host = location.hostname;
      var sites = (settings.pausedSites || []).slice();
      if (host && sites.indexOf(host) === -1) sites.push(host);
      settings.pausedSites = sites;
      KW.saveSettings({ pausedSites: sites });
      showToast('已在这个网站隐藏，可在设置页恢复');
      return;
    }
    if (act === 'options') {
      try {
        if (KW.ext && KW.ext.runtime && KW.ext.runtime.openOptionsPage) KW.ext.runtime.openOptionsPage();
      } catch (e) { /* ignore */ }
      return;
    }
    if (act === 'hide') {
      settings.pet.hidden = true;
      KW.saveSettings({ pet: settings.pet });
      if (pet) {
        pet.hideBubble();
        pet.setVisible(false);
      }
      return;
    }
  }

  function showToast(text) {
    if (!pet) return;
    pet.showBubble(escapeHtml(text), { text: '', canNext: false, ttl: 2600 });
  }

  // ---------- 提醒队列 -----------------------------------------------------
  function queueAlert(keywords) {
    if (!keywords.length) return;
    alertQueue.push(keywords);
    if (!alertTimer) runAlertQueue();
  }

  function runAlertQueue() {
    var batch = alertQueue.shift();
    if (!batch) { alertTimer = 0; return; }
    showAlert(batch);
    alertTimer = setTimeout(runAlertQueue, ALERT_GAP);
  }

  function showAlert(batch) {
    if (!pet) return;
    var total = matches.length;
    var named = batch.map(function (k) { return '「' + escapeHtml(k.text) + '」'; });
    var head;
    if (named.length === 1) {
      head = pickPhrase(batch[0], total);
    } else if (named.length === 2) {
      head = '抓到 ' + named[0] + named[1] + '！';
    } else {
      head = '抓到 ' + named.length + ' 个词：' + named.slice(0, 2).join('') + ' …';
    }
    pet.react('alert');
    pet.showBubble(head, {
      text: '共 ' + total + ' 处',
      canNext: total > 1,
      ttl: BUBBLE_TTL
    });
  }

  // ---------- 主流程 -------------------------------------------------------
  function scan() {
    if (!active) return;
    var since = now() - lastScanAt;
    if (since < MIN_SCAN_GAP) {
      scanSoon(MIN_SCAN_GAP - since);
      return;
    }
    lastScanAt = now();
    alertQueue = [];
    clearTimeout(alertTimer);
    alertTimer = 0;

    var data = collectText();
    if (!data) return;

    var keywords = (settings.keywords || []).filter(function (k) { return k.enabled; });
    matches = findMatches(data.text, data.segs, keywords);
    cursor = -1;

    paint();
    if (pet) pet.setBadge(matches.length);

    var fresh = [];
    matches.forEach(function (m) {
      if (!alerted[m.kw.id]) {
        alerted[m.kw.id] = true;
        if (fresh.indexOf(m.kw) === -1) fresh.push(m.kw);
      }
    });
    if (fresh.length) queueAlert(fresh);
    debugStamp();
  }

  function scanSoon(delay) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, delay == null ? RESCAN_DELAY : delay);
  }

  function observe() {
    if (observer || !document.body) return;
    observer = new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var t = records[i].target;
        if (t && t.closest && t.closest('[data-kwpet-ignore]')) continue;
        scanSoon();
        return;
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden']
    });
  }

  function onViewportChange() {
    if (!active) return;
    if (rafId) return;
    rafId = requestAnimationFrame(function () {
      rafId = 0;
      paint();
    });
  }

  function start() {
    if (active) return;
    active = true;
    alerted = Object.create(null);
    mountOverlay();
    mountPet();
    scan();
    observe();
    document.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
    window.addEventListener('resize', onViewportChange);
  }

  function stop() {
    if (!active) return;
    active = false;
    clearTimeout(scanTimer);
    clearTimeout(alertTimer);
    alertTimer = 0;
    alertQueue = [];
    if (observer) { observer.disconnect(); observer = null; }
    document.removeEventListener('scroll', onViewportChange, true);
    window.removeEventListener('resize', onViewportChange);
    unmountPet();
    unmountOverlay();
    matches = [];
  }

  // 被暂停/关闭时，右下角留一个很轻的入口，点一下回到设置
  var corner = null;
  function showPausedCorner() {
    if (corner || !document.body) return;
    corner = document.createElement('div');
    corner.setAttribute('data-kwpet-root', '');
    corner.setAttribute('data-kwpet-ignore', '');
    corner.textContent = '窗宠已暂停';
    corner.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:14px', 'z-index:2147483000',
      'padding:6px 10px', 'border-radius:999px',
      'background:rgba(14,20,32,.86)', 'color:#8fa7b8',
      'font:12px/1.4 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif',
      'border:1px solid rgba(255,255,255,.12)', 'cursor:pointer',
      'box-shadow:0 6px 18px rgba(0,0,0,.3)'
    ].join(';');
    corner.addEventListener('click', function () {
      try { if (KW.ext && KW.ext.runtime) KW.ext.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
    });
    document.body.appendChild(corner);
  }

  function hidePausedCorner() {
    if (corner) corner.remove();
    corner = null;
  }

  // 弹窗查询用
  if (KW.ext && KW.ext.runtime && KW.ext.runtime.onMessage) {
    KW.ext.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
      if (!msg || msg.type !== 'kwpet:stats') return;
      sendResponse({
        ok: true,
        active: active,
        count: matches.length,
        keywords: (settings && settings.keywords || []).filter(function (k) { return k.enabled; }).length
      });
    });
  }

  function boot() {
    KW.getSettings().then(function (s) {
      settings = s;
      KW.subscribe(function (next) {
        var prev = settings;
        settings = next;
        if (KW.isActive(next)) hidePausedCorner();
        if (!KW.isActive(next)) {
          if (active) { stop(); showPausedCorner(); }
          return;
        }
        if (!active) { start(); return; }
        if (pet) {
          if (next.pet.size !== prev.pet.size) pet.setSize(next.pet.size);
          pet.setVisible(!next.pet.hidden);
          if (next.pet.hidden) pet.hideBubble();
        }
        var changed = JSON.stringify(prev.keywords) !== JSON.stringify(next.keywords);
        if (changed) { alerted = Object.create(null); scanSoon(60); }
      });
      if (KW.isActive(settings)) start();
      else showPausedCorner();
    });
  }

  // 开发用探针：只在页面显式设置 __KW_PET_DEBUG__ 时暴露，正式环境不会存在
  if (globalThis.__KW_PET_DEBUG__) {
    globalThis.__kwpet = {
      stats: function () {
        return { active: active, matches: matches.length, boxes: boxes.length };
      },
      // 校验每个框与其文字当前实际位置的最大偏差（滚动后应为 0）
      verify: function () {
        var rects = collectRects();
        var n = Math.min(rects.length, boxes.length);
        var max = 0;
        for (var i = 0; i < n; i++) {
          var a = boxes[i].getBoundingClientRect();
          var b = rects[i].r;
          max = Math.max(max, Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width));
        }
        return { pairs: n, maxDelta: Math.round(max * 10) / 10 };
      },
      rescan: scan
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();

