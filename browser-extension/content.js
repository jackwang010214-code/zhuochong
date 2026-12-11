(() => {
  if (globalThis.__riskAlertLoaded) return;
  globalThis.__riskAlertLoaded = true;
  let site = null, mode = 'local', generation = 0, lastKey = '', timer, picking = false, picked = null, pickedStyle = '';
  let lastResult = null, minimized = false, pendingKey = null;
  const cache = new Map();
  const host = document.createElement('div');
  host.id = 'risk-alert-extension-root';
  host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483646;display:block;';
  const root = host.attachShadow({mode: 'closed'});
  const style = document.createElement('style');
  style.textContent = ':host{color-scheme:light}*{box-sizing:border-box}section{width:340px;max-width:calc(100vw - 32px);max-height:65vh;overflow:auto;background:#fff;color:#192c38;border:1px solid #bac8ce;border-radius:12px;font:14px/1.6 system-ui,"Microsoft YaHei",sans-serif;padding:18px}header{display:flex;align-items:center;justify-content:space-between;gap:12px}h2{font-size:17px;margin:0}h3{font-size:15px;margin:16px 0 6px}p{margin:8px 0;color:#405965}button{font:inherit;border:1px solid #bac8ce;background:#f2f6f7;color:#233d49;border-radius:6px;cursor:pointer;padding:4px 9px}button:hover{background:#e1ebee}button:focus-visible{outline:3px solid #006b75;outline-offset:2px}.level{font-size:21px;font-weight:700;margin:14px 0 8px}.l1{color:#15558a}.l2{color:#975006}.l3{color:#b02234}blockquote{margin:8px 0;padding:10px;background:#f1f5f6;white-space:pre-wrap;overflow-wrap:anywhere}ul{padding-left:20px;color:#405965}.meta{font-size:12px;color:#526773}.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}[hidden]{display:none}';
  style.textContent += 'section{padding:0;width:352px;max-height:70vh;border-color:#c4d3df;font-family:"Segoe UI","Microsoft YaHei UI","Microsoft YaHei",sans-serif;border-radius:14px;box-shadow:0 12px 40px #16344b20}header{background:#152e43;color:#f4fbff;padding:16px 18px}header h2{font-size:15px;font-weight:650;letter-spacing:.02em}header button{background:#ffffff10;color:#d8edf3;border-color:#6a8192;font-size:11px;padding:4px 9px;border-radius:6px}header button:hover{background:#ffffff23}section>p,section>h3,section>blockquote,section>ul,section>.level,section>.actions{margin-left:18px;margin-right:18px}section>.meta{font-size:11px;margin-top:14px;color:#536d7f}.level{font-size:23px;line-height:1.5;letter-spacing:-.02em;padding:11px 13px;border-radius:9px;background:#f0f5f8;margin-top:15px!important}.level.l1{background:#eef5fc;color:#175a92}.level.l2{background:#fff3e2;color:#925009}.level.l3{background:#fff0f1;color:#ad263b}section>h3{font-size:13px;margin-top:18px}section>p{font-size:12px;line-height:1.85}blockquote{background:#f2f6fa;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.85}ul{font-size:12px;line-height:1.9;padding-left:18px}.actions{padding:14px 0 17px;border-top:1px solid #e2eaf0;gap:7px;margin-top:16px!important}.actions button{font-size:12px;padding:6px 11px;border-color:#c4d3df;border-radius:7px;background:#f7fafc}.actions button:first-child{background:#087b85;border-color:#087b85;color:#fff}button:focus-visible{outline:3px solid #087b85;outline-offset:3px}::selection{background:#b8e4e5;color:#16343c}';
  root.append(style);
  const section = document.createElement('section');
  section.setAttribute('aria-label', '工单风险提醒');
  section.setAttribute('aria-live', 'polite');
  root.append(section);
  function el(tag, text, parent, cls) { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; parent.append(n); return n; }
  function button(text, fn, parent) { const n = el('button', text, parent); n.type = 'button'; n.addEventListener('click', fn); return n; }
  function shell() {
    if (mode === 'desktop' && !picking) { host.remove(); section.replaceChildren(); return; }
    if (!host.isConnected) document.documentElement.append(host);
    section.replaceChildren();
    const header = el('header', '', section);
    el('h2', '工单风险提醒', header);
    button(minimized ? '展开' : '收起', () => { minimized = !minimized; if (lastResult) render(lastResult); else status('等待工单正文', ''); }, header);
    el('p', mode === 'desktop' ? '桌宠连接 · 仅选定正文' : mode === 'api' ? 'API识别 · 仅选定正文' : '本地试跑 · 规则覆盖有限', section, 'meta');
  }
  function status(title, detail) {
    shell();
    if (minimized) return;
    el('div', title, section, 'level');
    el('p', detail, section);
  }
  function render(result) {
    lastResult = result;
    shell();
    el('div', result.level ? '疑似' + ['','一级','二级','三级'][result.level] + '风险' : '待人工核查', section, 'level l' + (result.level || 0));
    if (minimized) return;
    el('p', result.summary, section);
    for (const f of result.findings) {
      el('h3', f.category + ' · ' + f.ruleId, section);
      el('blockquote', f.evidence, section);
      el('p', f.reason, section);
    }
    if (result.missing?.length) {
      el('h3', '需要核实', section);
      const list = el('ul', '', section);
      result.missing.forEach(x => el('li', x, list));
    }
    el('p', '仅辅助预警；未识别图片和历史工单。', section, 'meta');
    const actions = el('div', '', section, 'actions');
    button('已查看', () => { minimized = true; render(result); }, actions);
    button('重新识别', () => { lastKey = ''; cache.clear(); check(); }, actions);
    button('标记误报', () => { status('已在本次页面标记误报', '此操作只收起当前提示，不修改规则或自动训练模型。'); }, actions);
  }
  async function send(type, extra = {}) {
    const result = await chrome.runtime.sendMessage({type, ...extra});
    if (!result?.ok) throw new Error(result?.error || '插件连接中断，请刷新工单网页。');
    return result.data;
  }
  function snapshot() {
    if (!site?.enabled || !site.selector) return null;
    const elements = document.querySelectorAll(site.selector);
    if (elements.length !== 1) throw new Error('正文区域匹配到' + elements.length + '个位置，请重新选择或在设置中修正选择器。');
    const node = elements[0];
    if (node === document.body || node === document.documentElement) throw new Error('请选择工单客户正文，不要选择整页。');
    if (!node.getClientRects().length) throw new Error('正文区域当前不可见，等待工单加载或重新选择。');
    const clone = node.cloneNode(true);
    clone.querySelectorAll('script,style,noscript,input,textarea,select,button,iframe,' +
      '[contenteditable],[role="textbox"],[aria-multiline="true"],' +
      '.ql-editor,.ProseMirror,.public-DraftEditor-content,[data-lexical-editor],[data-slate-editor],.ck-editor,.tox-edit-area').forEach(n => n.remove());
    const text = clone.textContent.replace(/\r/g, '').trim();
    let identity = location.pathname + location.search + location.hash;
    if (site.ticketSelector) {
      const ids = document.querySelectorAll(site.ticketSelector);
      if (ids.length !== 1 || !ids[0].textContent.trim()) throw new Error('工单编号未读取到，暂停识别以免串单。');
      identity += '|' + ids[0].textContent.trim();
    }
    return {text, identity, key: identity + '\n' + text};
  }
  async function check() {
    pendingKey = null;
    if (picking || !site?.enabled || !site.selector) return;
    let shot;
    try { shot = snapshot(); } catch (e) { generation++; lastKey = ''; lastResult = null; console.warn('[riskpet] 未读取到工单：' + e.message); status('未读取到工单', e.message); return; }
    if (!shot || shot.key === lastKey) return;
    const token = ++generation;
    lastKey = shot.key; lastResult = null; minimized = false;
    if (!shot.text) { status('等待工单正文', '正文尚未加载，不代表没有风险。'); return; }
    if (shot.text.length > 24000) { status('正文区域过大', '超过24000字，请缩小到当前工单客户内容。'); return; }
    if (cache.has(shot.key)) { render(cache.get(shot.key)); return; }
    status('正在识别当前工单…', '切换工单后，旧结果会自动作废。');
    try {
      const result = await send('ANALYZE_PAGE', {text: shot.text, generation: token, identity: shot.identity});
      if (token !== generation || snapshot()?.key !== shot.key || picking) return;
      cache.set(shot.key, result);
      if (cache.size > 10) cache.delete(cache.keys().next().value);
      render(result);
    } catch (e) {
      if (token === generation) { lastResult = null; status('本次识别未完成', e.message + ' 点击重试。'); button('重试', () => { lastKey = ''; check(); }, section); }
    }
  }
  function schedule() {
    if (picking || !site?.enabled || !site.selector) return;
    try {
      const next = snapshot();
      if (next?.key === lastKey) return;
      if (next?.key !== pendingKey) {
        generation++; lastResult = null; minimized = false; lastKey = '';
        pendingKey = next.key;
        status('工单内容更新', '等待正文加载稳定后自动识别。');
        if (mode === 'desktop') send('CLEAR_PAGE', {generation, identity: next.identity}).catch(() => {});
        clearTimeout(timer); timer = setTimeout(check, 900);
      }
    } catch (e) {
      generation++; lastResult = null; lastKey = ''; pendingKey = null; clearTimeout(timer);
      status('未读取到当前工单', e.message);
    }
  }
  function selectorFor(node) {
    const parts = [];
    for (let n = node; n && n !== document.body; n = n.parentElement) {
      if (n.id && document.querySelectorAll('#' + CSS.escape(n.id)).length === 1) {
        parts.unshift('#' + CSS.escape(n.id)); return parts.join(' > ');
      }
      const testid = n.getAttribute('data-testid');
      if (testid) {
        const s = '[data-testid="' + CSS.escape(testid) + '"]';
        if (document.querySelectorAll(s).length === 1) { parts.unshift(s); return parts.join(' > '); }
      }
      const siblings = [...n.parentElement.children].filter(x => x.tagName === n.tagName);
      parts.unshift(n.localName + (siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(n) + 1) + ')' : ''));
    }
    return 'body > ' + parts.join(' > ');
  }
  function unique(selector) {
    try { return document.querySelectorAll(selector).length === 1; } catch { return false; }
  }
  function selectorByChild(node) {
    const parts = [];
    for (let n = node; n && n !== document.documentElement; n = n.parentElement) {
      const parent = n.parentElement;
      const index = parent ? [...parent.children].indexOf(n) + 1 : 0;
      parts.unshift(n.localName + (index ? ':nth-child(' + index + ')' : ''));
    }
    return parts.length ? 'html > ' + parts.join(' > ') : '';
  }
  function restorePick() { if (picked) { picked.style.outline = pickedStyle; picked = null; } }
  function move(e) {
    if (!picking || e.composedPath().includes(host)) return;
    restorePick(); picked = e.target;
    pickedStyle = picked.style.outline; picked.style.outline = '2px solid #006b75';
  }
  function stopPick() {
    picking = false; restorePick();
    document.removeEventListener('mouseover', move, true);
    document.removeEventListener('click', pick, true);
    document.removeEventListener('keydown', cancel, true);
  }
  function cancel(e) { if (e.key === 'Escape') { stopPick(); status('已取消选择', '可从插件菜单重新选择客户正文区域。'); } }
  async function pick(e) {
    if (e.composedPath().includes(host)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const node = e.target;
    if (node === document.body || node === document.documentElement) return;
    let selector = selectorFor(node);
    if (!unique(selector)) selector = selectorByChild(node);
    stopPick();
    if (!unique(selector)) {
      console.warn('[riskpet] 选择器无法唯一定位：', selector);
      status('这块区域选不出来', '换一块试试：往外选大一点的容器，或选页面上稳定显示的区域。');
      return;
    }
    try { const data = await send('SAVE_SELECTION', {selector}); site = data.site; lastKey = ''; cache.clear(); check(); }
    catch (error) { status('区域保存失败', error.message); }
  }
  function startPick() {
    generation++; lastResult = null; picking = true; minimized = false;
    status('请选择客户正文区域', '鼠标移到正文上，点击保存。请避免导航栏、客服回复及历史列表。Esc取消。');
    document.addEventListener('mouseover', move, true);
    document.addEventListener('click', pick, true);
    document.addEventListener('keydown', cancel, true);
  }
  async function reload() {
    generation++; lastKey = ''; lastResult = null; pendingKey = null; clearTimeout(timer); cache.clear();
    const data = await send('GET_SITE'); site = data.site; mode = data.mode;
    if (!site?.enabled) { stopPick(); host.remove(); return; }
    if (!site.selector) status('尚未选择工单正文', '点击插件图标，再点“选择正文区域”。');
    else check();
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.type === 'PICK') { startPick(); respond({ok: true}); }
    if (message.type === 'RELOAD') { reload().then(() => respond({ok: true})).catch(e => respond({ok: false, error: e.message})); return true; }
    if (message.type === 'SELECTION') respond({ok: true, text: window.getSelection()?.toString() || ''});
  });
  const observer = new MutationObserver(records => {
    if (records.every(r => r.target === host || host.contains(r.target))) return;
    schedule();
  });
  observer.observe(document.documentElement, {subtree: true, childList: true, characterData: true});
  window.addEventListener('popstate', schedule);
  window.addEventListener('hashchange', schedule);
  setInterval(() => { if (site?.enabled && site.selector && !picking) schedule(); }, 1500);
  reload().catch(() => {});
})();
