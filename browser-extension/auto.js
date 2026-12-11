(() => {
  if (globalThis.__riskPetAutoScan) return;
  globalThis.__riskPetAutoScan = true;
  console.info('[riskpet] auto.js 已加载 @ ' + location.host + location.pathname);

  const state = {
    keywords: [],
    byWord: new Map(),
    regex: null,
    badge: null,
    total: 0,
    timer: null,
    scrollTimer: null,
    retryTimer: null,
    bootTimer: null,
    observer: null,
    lastAnalyzed: '',
    lastText: '',
    analyzing: false,
    level: 0,
    root: null,
    recognitionOn: true
  };
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'BUTTON', 'CODE', 'PRE']);
  // 与能正常识别公司平台的版本保持一致：只跳过插件自己的元素。
  // 输入框/可编辑区由下面的 SKIP_TAGS 和 parent.isContentEditable 负责，
  // 不要再加 [contenteditable]/[role=textbox] 这类容器选择器——会把只读容器整块跳过。
  const SKIP_SELECTOR = '.rp-mark,.rp-badge,#risk-alert-extension-root';

  function buildMatcher() {
    const words = [...new Set(state.keywords.map(item => item.word).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    state.byWord = new Map(state.keywords.map(item => [item.word.toLowerCase(), item]));
    const escaped = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    state.regex = escaped.length ? new RegExp('(' + escaped.join('|') + ')', 'gi') : null;
  }

  function ensureBadge() {
    if (state.badge) return state.badge;
    const badge = document.createElement('div');
    badge.className = 'rp-badge';
    badge.hidden = true;
    badge.setAttribute('role', 'status');
    badge.addEventListener('click', () => {
      const first = document.querySelector('.rp-mark');
      if (first) first.scrollIntoView({behavior: 'smooth', block: 'center'});
    });
    document.documentElement.append(badge);
    state.badge = badge;
    return badge;
  }

  function updateBadge(total, level = 0, detail = '点击定位') {
    const badge = ensureBadge();
    state.total = total;
    if (!total) { badge.hidden = true; return; }
    badge.hidden = false;
    badge.className = 'rp-badge' + (level ? ' rp-l' + level : '');
    badge.replaceChildren();
    const strong = document.createElement('b');
    strong.textContent = level ? '疑似' + ['', '一级', '二级', '三级'][level] + '风险 · ' + total + ' 处' : '风险词 ' + total + ' 处';
    const span = document.createElement('span');
    span.textContent = detail;
    badge.append(strong, span);
  }

  // 直接扫整页：公司平台的页面结构特殊、框选不了，不再依赖“启用网站 + 选正文区域”。
  function resolveRoot() {
    return document.body || null;
  }

  function resetMarks() {
    const marks = document.querySelectorAll('.rp-mark');
    if (!marks.length) return;
    marks.forEach(mark => mark.replaceWith(document.createTextNode(mark.textContent)));
    state.total = 0;
    state.level = 0;
    if (state.badge) state.badge.hidden = true;
  }

  function scan() {
    if (!state.recognitionOn) return;
    const root = state.root;
    if (!state.regex || !root || !root.isConnected) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let node;
    while ((node = walker.nextNode())) nodes.push(node);
    state.observer?.disconnect();
    for (const textNode of nodes) {
      const parent = textNode.parentElement;
      if (!parent || parent.closest(SKIP_SELECTOR)) continue;
      if (SKIP_TAGS.has(parent.tagName) || parent.isContentEditable) continue;
      if (!textNode.nodeValue || !textNode.nodeValue.trim()) continue;
      if (!parent.getClientRects().length) continue;
      const text = textNode.nodeValue;
      let match;
      let last = 0;
      let matched = false;
      const fragment = document.createDocumentFragment();
      state.regex.lastIndex = 0;
      while ((match = state.regex.exec(text))) {
        const keyword = state.byWord.get(match[0].toLowerCase());
        if (!keyword) continue;
        const mark = document.createElement('span');
        mark.className = 'rp-mark rp-l' + keyword.level;
        mark.dataset.rpWord = keyword.word;
        mark.title = keyword.category + ' · ' + keyword.level + '级';
        mark.textContent = match[0];
        fragment.append(document.createTextNode(text.slice(last, match.index)), mark);
        last = match.index + match[0].length;
        matched = true;
        if (match[0].length === 0) state.regex.lastIndex += 1;
      }
      if (!matched) continue;
      fragment.append(document.createTextNode(text.slice(last)));
      textNode.parentNode.replaceChild(fragment, textNode);
    }
    state.observer?.observe(root, {childList: true, subtree: true, characterData: true});
    const total = root.querySelectorAll('.rp-mark').length;
    const sentences = [...root.querySelectorAll('.rp-mark')]
      .map(mark => (mark.parentElement?.textContent || '').trim())
      .filter(Boolean);
    updateBadge(total, state.level, state.analyzing ? '正在检查' : '点击定位');
    if (total > 0) scheduleAnalyze([...new Set(sentences)].join('\n'));
  }

  function scheduleAnalyze(text) {
    state.lastText = text.slice(0, 24000);
    clearTimeout(state.timer);
    if (!state.lastText || state.lastText === state.lastAnalyzed) return;
    state.timer = setTimeout(runAnalyze, 1100);
  }

  function scheduleRetry() {
    if (!state.recognitionOn) return;
    clearTimeout(state.retryTimer);
    state.retryTimer = setTimeout(() => {
      state.retryTimer = null;
      state.lastAnalyzed = '';
      if (state.total && state.lastText) scheduleAnalyze(state.lastText);
    }, 15000);
  }

  async function runAnalyze() {
    if (!state.recognitionOn) return;
    if (state.analyzing || !state.lastText) return;
    const clipped = state.lastText;
    state.analyzing = true;
    updateBadge(state.total, state.level, '正在检查');
    try {
      const response = await chrome.runtime.sendMessage({type: 'ANALYZE_RISK_TEXT', text: clipped, generation: Date.now()});
      if (!state.recognitionOn) return;
      if (!response?.ok) {
        const reason = String(response?.error || '').slice(0, 28);
        state.lastAnalyzed = '';
        updateBadge(state.total, 0, reason ? '连接失败：' + reason : '桌宠未连接');
        scheduleRetry();
        return;
      }
      state.lastAnalyzed = clipped;
      clearTimeout(state.retryTimer);
      state.retryTimer = null;
      const level = response.data?.level || 0;
      state.level = level;
      updateBadge(state.total, level, '点击定位');
    } catch (error) {
      if (!state.recognitionOn) return;
      state.lastAnalyzed = '';
      updateBadge(state.total, 0, '连接失败：' + String(error?.message || '').slice(0, 24));
      scheduleRetry();
    } finally {
      state.analyzing = false;
    }
  }

  function scheduleScan() {
    clearTimeout(state.scrollTimer);
    state.scrollTimer = setTimeout(scan, 900);
  }

  function attach() {
    if (!state.recognitionOn) return;
    const root = resolveRoot();
    if (!root) return;
    if (root === state.root && state.observer) { scan(); return; }
    state.root = root;
    state.observer?.disconnect();
    state.observer = new MutationObserver(scheduleScan);
    state.observer.observe(root, {childList: true, subtree: true, characterData: true});
    scan();
    console.info('[riskpet] 已开始整页扫描，命中 ' + root.querySelectorAll('.rp-mark').length + ' 处');
  }

  function checkRoot() {
    if (!state.recognitionOn) return;
    if (!state.root || !state.root.isConnected) { attach(); return; }
    const root = resolveRoot();
    if (root && root !== state.root) attach();
  }

  function pause() {
    state.observer?.disconnect();
    state.observer = null;
    clearTimeout(state.timer);
    clearTimeout(state.scrollTimer);
    clearTimeout(state.retryTimer);
    state.analyzing = false;
    resetMarks();
    if (state.badge) state.badge.hidden = true;
  }

  function applyRecognition(on) {
    if (on === state.recognitionOn) return;
    state.recognitionOn = on;
    console.info('[riskpet] 自动识别' + (on ? '已开启' : '已关闭'));
    if (on) boot(); else pause();
  }

  async function pollRecognition() {
    try {
      const response = await chrome.runtime.sendMessage({type: 'GET_RECOGNITION'});
      if (response?.ok) applyRecognition(response.data?.enabled !== false);
    } catch { /* 桌宠没运行：维持当前状态 */ }
  }

  async function boot() {
    if (!state.recognitionOn) { pause(); return; }
    state.observer?.disconnect();
    state.observer = null;
    resetMarks();
    state.lastAnalyzed = '';
    state.lastText = '';
    if (!state.keywords.length) {
      try {
        const response = await chrome.runtime.sendMessage({type: 'GET_RISK_KEYWORDS'});
        if (response?.ok && Array.isArray(response.data)) state.keywords = response.data;
      } catch (error) {
        console.info('[riskpet] 读取风险词失败：' + (error.message || error) + '（如果刚更新过扩展，请刷新页面）');
        return;
      }
    }
    if (!state.keywords.length) return;
    buildMatcher();
    state.root = null;
    attach();
  }

  if (globalThis.chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (!sender || sender.id !== chrome.runtime.id) return;
      if (msg && msg.type === 'RELOAD') boot();
    });
  }

  window.addEventListener('scroll', scheduleScan, {passive: true});
  window.addEventListener('resize', scheduleScan, {passive: true});
  setInterval(checkRoot, 2500);
  setInterval(pollRecognition, 2500);

  async function start() {
    await pollRecognition();
    if (state.recognitionOn) boot();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, {once: true});
  } else {
    start();
  }
})();
