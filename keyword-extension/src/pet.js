/* 关键词窗宠 · 窗宠 UI（Shadow DOM，样式与页面完全隔离）
 *
 * 结构：宿主 div（position: fixed）→ shadow root → 气泡 / 宠物本体 / 小菜单
 * 对外只暴露 setBadge / react / showBubble / hideBubble / destroy 等方法。
 */
(function (root) {
  'use strict';

  var KW = root.KW;
  if (!KW) return;

  var SPRITE_W = 202;
  var SPRITE_H = 356;
  var VISOR = { x: 0.1931, y: 0.2107, w: 0.6139, h: 0.4017 };

  var CSS = [
    ':host { all: initial; }',
    '*, *::before, *::after { box-sizing: border-box; }',
    '.stage {',
    '  position: absolute; inset: 0;',
    '  font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;',
    '  -webkit-font-smoothing: antialiased;',
    '  user-select: none;',
    '}',
    '.halo {',
    '  position: absolute; left: -18%; right: -18%; top: 4%; bottom: 2%;',
    '  background: radial-gradient(closest-side, rgba(90,226,240,.42), rgba(90,226,240,.10) 62%, transparent 78%);',
    '  filter: blur(9px);',
    '  opacity: .75;',
    '  animation: halo 4.2s ease-in-out infinite;',
    '  pointer-events: none;',
    '}',
    '.figure {',
    '  position: absolute; inset: 0;',
    '  margin: 0; padding: 0; border: 0; background: none;',
    '  cursor: grab;',
    '  animation: bob 4.2s ease-in-out infinite;',
    '  transform-origin: 50% 100%;',
    '  will-change: transform;',
    '}',
    '.figure:active { cursor: grabbing; }',
    '.figure:focus-visible { outline: 2px solid #5ae2f0; outline-offset: 4px; border-radius: 12px; }',
    '.body {',
    '  display: block; width: 100%; height: 100%;',
    '  filter: drop-shadow(0 10px 14px rgba(0,0,0,.38));',
    '  -webkit-user-drag: none; user-select: none; pointer-events: none;',
    '}',
    '.visor {',
    '  position: absolute; pointer-events: none; opacity: 0;',
    '  border-radius: 26% / 30%;',
    '  background: radial-gradient(circle at 50% 34%, rgba(215,255,255,.95), rgba(120,235,255,.35) 58%, rgba(120,235,255,0) 76%);',
    '}',
    '.ring {',
    '  position: absolute; left: 13%; right: 13%; bottom: 0.5%; height: 9%;',
    '  border-radius: 50%;',
    '  border: 2px solid rgba(90,226,240,.85);',
    '  box-shadow: 0 0 16px rgba(90,226,240,.75), inset 0 0 10px rgba(90,226,240,.5);',
    '  opacity: .8;',
    '  pointer-events: none;',
    '  animation: ring 4.2s ease-in-out infinite;',
    '}',
    '.shock {',
    '  position: absolute; left: 6%; right: 6%; bottom: -2%; height: 16%;',
    '  border-radius: 50%; border: 2px solid rgba(120,240,255,.9);',
    '  opacity: 0; pointer-events: none;',
    '}',
    '.badge {',
    '  position: absolute; top: 2%; right: 2%;',
    '  min-width: 22px; height: 22px; padding: 0 6px;',
    '  display: none; align-items: center; justify-content: center;',
    '  border-radius: 999px;',
    '  background: linear-gradient(180deg, #7defff, #35c7dd);',
    '  color: #06222b; font-size: 12px; font-weight: 700; line-height: 1;',
    '  box-shadow: 0 2px 8px rgba(0,0,0,.35);',
    '  pointer-events: none;',
    '}',
    '.badge.on { display: flex; }',
    '.bubble {',
    '  position: absolute; bottom: calc(100% + 2px); right: -4px;',
    '  width: max-content; max-width: min(246px, 52vw);',
    '  padding: 10px 12px 8px;',
    '  border-radius: 14px;',
    '  background: linear-gradient(180deg, rgba(24,32,48,.97), rgba(14,20,32,.97));',
    '  border: 1px solid rgba(90,226,240,.42);',
    '  box-shadow: 0 12px 30px rgba(0,0,0,.42), 0 0 0 1px rgba(0,0,0,.18);',
    '  color: #e8f3f8;',
    '  transform-origin: 88% 100%;',
    '}',
    '.bubble::after {',
    '  content: ""; position: absolute; right: 26px; bottom: -6px;',
    '  width: 12px; height: 12px; transform: rotate(45deg);',
    '  background: rgba(14,20,32,.97);',
    '  border-right: 1px solid rgba(90,226,240,.42);',
    '  border-bottom: 1px solid rgba(90,226,240,.42);',
    '}',
    '.bubble.left { right: auto; left: -4px; transform-origin: 12% 100%; }',
    '.bubble.left::after { right: auto; left: 26px; }',
    '.bubble[hidden] { display: none; }',
    '.phrase { font-size: 13.5px; line-height: 1.5; letter-spacing: .01em; }',
    '.phrase b { color: #7defff; font-weight: 700; }',
    '.foot {',
    '  margin-top: 7px; display: flex; align-items: center; gap: 8px;',
    '  font-size: 11.5px; color: #8fa7b8;',
    '}',
    '.foot .count { flex: 1 1 auto; min-width: 0; }',
    '.next {',
    '  appearance: none; border: 0; cursor: pointer;',
    '  padding: 4px 9px; border-radius: 8px;',
    '  background: rgba(90,226,240,.16); color: #9df2ff;',
    '  font-size: 11.5px; font-weight: 600;',
    '  font-family: inherit;',
    '  flex: 0 0 auto; white-space: nowrap;',
    '}',
    '.next:hover { background: rgba(90,226,240,.28); }',
    '.next:disabled { opacity: .35; cursor: default; }',
    '.menu {',
    '  position: absolute; bottom: 6%; right: 88%;',
    '  min-width: 138px; padding: 5px;',
    '  border-radius: 12px;',
    '  background: rgba(14,20,32,.98);',
    '  border: 1px solid rgba(90,226,240,.28);',
    '  box-shadow: 0 14px 30px rgba(0,0,0,.45);',
    '  display: flex; flex-direction: column; gap: 2px;',
    '}',
    '.menu[hidden] { display: none; }',
    '.menu button {',
    '  appearance: none; border: 0; background: none; cursor: pointer;',
    '  text-align: left; padding: 7px 9px; border-radius: 8px;',
    '  color: #d7e6ef; font-size: 12px; font-family: inherit;',
    '}',
    '.menu button:hover { background: rgba(90,226,240,.14); color: #fff; }',
    '.menu .sep { height: 1px; background: rgba(255,255,255,.08); margin: 3px 4px; }',
    '@keyframes bob {',
    '  0%, 100% { transform: translateY(0) rotate(-.6deg); }',
    '  50% { transform: translateY(-4px) rotate(.6deg); }',
    '}',
    '@keyframes halo {',
    '  0%, 100% { opacity: .55; transform: scale(1); }',
    '  50% { opacity: .85; transform: scale(1.05); }',
    '}',
    '@keyframes ring {',
    '  0%, 100% { transform: scale(.96); opacity: .55; }',
    '  50% { transform: scale(1.04); opacity: .95; }',
    '}',
    '@keyframes hop {',
    '  0%   { transform: translateY(0) scale(1, 1); }',
    '  18%  { transform: translateY(2px) scale(1.09, .88); }',
    '  42%  { transform: translateY(-26px) scale(.94, 1.09) rotate(-4deg); }',
    '  62%  { transform: translateY(-6px) scale(1.04, .96) rotate(3deg); }',
    '  78%  { transform: translateY(1px) scale(1.07, .92); }',
    '  100% { transform: translateY(0) scale(1, 1); }',
    '}',
    '@keyframes shake {',
    '  0%, 100% { transform: translateX(0) rotate(0); }',
    '  20% { transform: translateX(-3px) rotate(-2deg); }',
    '  40% { transform: translateX(3px) rotate(2deg); }',
    '  60% { transform: translateX(-2px) rotate(-1.5deg); }',
    '  80% { transform: translateX(2px) rotate(1.5deg); }',
    '}',
    '@keyframes shock {',
    '  0% { transform: scale(.55); opacity: .95; }',
    '  100% { transform: scale(1.9); opacity: 0; }',
    '}',
    '@keyframes flash {',
    '  0%, 100% { opacity: 0; }',
    '  22% { opacity: .95; }',
    '  46% { opacity: .25; }',
    '  68% { opacity: .8; }',
    '}',
    '.stage.alert .figure { animation: hop .95s cubic-bezier(.3,1.3,.5,1) 1, bob 4.2s ease-in-out .95s infinite; }',
    '.stage.alert .shock { animation: shock .9s ease-out 1; }',
    '.stage.alert .visor { animation: flash .9s ease-out 1; }',
    '.stage.tap .figure { animation: shake .45s ease-in-out 1, bob 4.2s ease-in-out .45s infinite; }',
    '.stage.alert .ring { border-color: rgba(140,245,255,1); box-shadow: 0 0 26px rgba(120,240,255,.95); }',
    '@media (prefers-reduced-motion: reduce) {',
    '  .figure, .halo, .ring,.stage.alert .figure, .stage.tap .figure { animation: none !important; }',
    '}'
  ].join('\n');

  var MENU_ITEMS = [
    { act: 'next', label: '跳到下一处' },
    { act: 'pause', label: '暂停 30 分钟' },
    { act: 'site', label: '在这个网站隐藏' },
    { sep: true },
    { act: 'options', label: '关键词设置…' },
    { act: 'hide', label: '收起窗宠' }
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /**
   * @param {object} opts
   *   size       宠物宽度（px）
   *   x, y       初始位置（null = 默认右下角）
   *   onTap      点击宠物
   *   onNext     点“下一处”
   *   onMenu     (act) => void
   *   onDragEnd  (x, y) => void
   *   onDragStart() => void
   */
  function createPet(opts) {
    opts = opts || {};
    var PET_SIZE = KW.PET_SIZE || { min: 72, max: 200, def: 112 };
    var clampSize = KW.clampPetSize || function (v) {
      var n = Math.round(Number(v));
      if (!isFinite(n) || n <= 0) n = PET_SIZE.def;
      return Math.min(PET_SIZE.max, Math.max(PET_SIZE.min, n));
    };
    var size = clampSize(opts.size);
    var height = Math.round(size * SPRITE_H / SPRITE_W);

    var host = document.createElement('div');
    host.setAttribute('data-kwpet-root', '');
    host.setAttribute('data-kwpet-ignore', '');
    host.style.cssText = [
      'position:fixed', 'z-index:2147483000',
      'width:' + size + 'px', 'height:' + height + 'px',
      'pointer-events:auto', 'margin:0', 'padding:0', 'border:0',
      'background:transparent', 'contain:layout style'
    ].join(';');

    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);

    var stage = el('div', 'stage');
    var halo = el('div', 'halo');
    var figure = el('div', 'figure');
    figure.setAttribute('role', 'button');
    figure.setAttribute('tabindex', '0');
    figure.setAttribute('aria-label', '关键词窗宠');
    var img = el('img', 'body');
    img.src = KW.assetUrl;
    img.alt = '';
    img.draggable = false;
    var visor = el('span', 'visor');
    visor.style.cssText = 'left:' + (VISOR.x * 100) + '%;top:' + (VISOR.y * 100) + '%;width:' +
      (VISOR.w * 100) + '%;height:' + (VISOR.h * 100) + '%;';
    figure.appendChild(img);
    figure.appendChild(visor);

    var ring = el('div', 'ring');
    var shock = el('div', 'shock');
    var badge = el('div', 'badge');

    var bubble = el('div', 'bubble');
    bubble.hidden = true;
    var phrase = el('div', 'phrase');
    var foot = el('div', 'foot');
    var count = el('span', 'count');
    var nextBtn = el('button', 'next', '下一处');
    nextBtn.type = 'button';
    foot.appendChild(count);
    foot.appendChild(nextBtn);
    bubble.appendChild(phrase);
    bubble.appendChild(foot);

    var menu = el('div', 'menu');
    menu.hidden = true;
    MENU_ITEMS.forEach(function (item) {
      if (item.sep) { menu.appendChild(el('div', 'sep')); return; }
      var b = el('button', '', item.label);
      b.type = 'button';
      b.dataset.act = item.act;
      menu.appendChild(b);
    });

    stage.appendChild(halo);
    stage.appendChild(figure);
    stage.appendChild(ring);
    stage.appendChild(shock);
    stage.appendChild(badge);
    stage.appendChild(bubble);
    stage.appendChild(menu);
    shadow.appendChild(stage);

    // ---------- 定位 ----------
    function placeAt(x, y) {
      host.style.left = x + 'px';
      host.style.top = y + 'px';
      host.style.right = 'auto';
      host.style.bottom = 'auto';
      host.classList.toggle('on-left', x + size / 2 < root.innerWidth / 2);
      bubble.classList.toggle('left', host.classList.contains('on-left'));
    }
    function clamp(x, y) {
      var maxX = Math.max(4, root.innerWidth - size - 4);
      var maxY = Math.max(4, root.innerHeight - height - 4);
      return { x: Math.min(Math.max(4, x), maxX), y: Math.min(Math.max(4, y), maxY) };
    }
    if (opts.x != null && opts.y != null) {
      var c = clamp(opts.x, opts.y);
      placeAt(c.x, c.y);
    } else {
      host.style.right = '16px';
      host.style.bottom = '12px';
    }

    // ---------- 尺寸 ----------
    function applyBadgeSize() {
      var bs = Math.max(16, Math.min(26, Math.round(size * 0.2)));
      badge.style.minWidth = bs + 'px';
      badge.style.height = bs + 'px';
      badge.style.fontSize = Math.round(bs * 0.55) + 'px';
    }

    function setSize(next) {
      var s = clampSize(next);
      if (s === size) return size;
      size = s;
      height = Math.round(size * SPRITE_H / SPRITE_W);
      host.style.width = size + 'px';
      host.style.height = height + 'px';
      applyBadgeSize();
      // 已经拖到固定位置的，缩放后重新收进视口
      if (host.style.left) {
        var rect = host.getBoundingClientRect();
        var c = clamp(rect.left, rect.top);
        placeAt(c.x, c.y);
      }
      return size;
    }

    applyBadgeSize();

    // ---------- 拖动 ----------
    var drag = null;
    figure.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var rect = host.getBoundingClientRect();
      drag = { id: e.pointerId, dx: e.clientX - rect.left, dy: e.clientY - rect.top, moved: false, x: rect.left, y: rect.top };
      figure.setPointerCapture(e.pointerId);
      hideMenu();
      if (opts.onDragStart) opts.onDragStart();
    });
    figure.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var nx = e.clientX - drag.dx;
      var ny = e.clientY - drag.dy;
      if (Math.abs(nx - drag.x) > 3 || Math.abs(ny - drag.y) > 3) drag.moved = true;
      var c = clamp(nx, ny);
      placeAt(c.x, c.y);
    });
    function endDrag(e) {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      var moved = drag.moved;
      var x = parseFloat(host.style.left) || 0;
      var y = parseFloat(host.style.top) || 0;
      drag = null;
      if (moved && opts.onDragEnd) opts.onDragEnd(x, y);
      else if (!moved && opts.onTap) opts.onTap();
    }
    figure.addEventListener('pointerup', endDrag);
    figure.addEventListener('pointercancel', function (e) {
      if (drag && e.pointerId === drag.id) drag = null;
    });
    figure.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (opts.onTap) opts.onTap();
      }
    });
    figure.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu();
    });

    // ---------- 菜单 ----------
    var menuOpen = false;
    function toggleMenu() {
      menuOpen = !menuOpen;
      menu.hidden = !menuOpen;
    }
    function hideMenu() {
      menuOpen = false;
      menu.hidden = true;
    }
    menu.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      hideMenu();
      if (opts.onMenu) opts.onMenu(btn.dataset.act);
    });

    nextBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (opts.onNext) opts.onNext();
    });

    shadow.addEventListener('pointerdown', function (e) {
      if (menuOpen && !menu.contains(e.target)) hideMenu();
    });

    // ---------- 动效控制 ----------
    var tapTimer = 0;
    var alertTimer = 0;
    var bubbleTimer = 0;

    function react(kind) {
      stage.classList.remove('alert', 'tap');
      // 强制重排，确保同一动画可以重复触发
      void stage.offsetWidth;
      stage.classList.add(kind === 'tap' ? 'tap' : 'alert');
      clearTimeout(alertTimer);
      alertTimer = setTimeout(function () {
        stage.classList.remove('alert', 'tap');
      }, kind === 'tap' ? 500 : 1100);
    }

    function setBadge(n) {
      if (!n) { badge.classList.remove('on'); badge.textContent = ''; return; }
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.classList.add('on');
    }

    function showBubble(html, info) {
      phrase.innerHTML = html;
      count.textContent = info && info.text ? info.text : '';
      nextBtn.disabled = !(info && info.canNext);
      nextBtn.style.display = info && info.canNext ? '' : 'none';
      bubble.hidden = false;
      bubble.classList.remove('pop');
      void bubble.offsetWidth;
      bubble.classList.add('pop');
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(hideBubble, (info && info.ttl) || 9000);
    }

    function hideBubble() {
      bubble.hidden = true;
    }

    function destroy() {
      clearTimeout(alertTimer);
      clearTimeout(bubbleTimer);
      clearTimeout(tapTimer);
      host.remove();
    }

    function setVisible(v) {
      host.style.display = v ? '' : 'none';
    }

    return {
      el: host,
      react: react,
      setBadge: setBadge,
      showBubble: showBubble,
      hideBubble: hideBubble,
      setVisible: setVisible,
      hideMenu: hideMenu,
      destroy: destroy,
      placeAt: placeAt,
      clamp: clamp,
      setSize: setSize,
      getSize: function () { return size; }
    };
  }

  KW.createPet = createPet;
})(typeof globalThis !== 'undefined' ? globalThis : self);
