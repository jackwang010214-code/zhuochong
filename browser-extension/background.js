import {prepareText, localAnalyze, validateDesktopResult} from './core.js';
import {analyzeAPI, endpointURL, hostPattern} from './api.js';
import {DEFAULT_MODE, DEFAULT_DESKTOP_TOKEN} from './pairing-default.js';
const catalogPromise = fetch(chrome.runtime.getURL('rules.json')).then(r => r.json());
let keywordCache = null;
async function keywordList() {
  if (!keywordCache) keywordCache = await fetch(chrome.runtime.getURL('risk-keywords.json')).then(r => r.json());
  return keywordCache;
}
const lock = (async () => {
  if (typeof chrome.storage.local.setAccessLevel === 'function')
    await chrome.storage.local.setAccessLevel({accessLevel: 'TRUSTED_CONTEXTS'});
  await chrome.storage.session.setAccessLevel({accessLevel: 'TRUSTED_CONTEXTS'});
})();
const running = new Map();
// 同一标签页的所有请求共用一个递增序号：整页自动扫描、选定正文、清空都用它，
// 避免两套计数（Date.now vs 1/2/3）互相把对方判成“过期请求”。
const generations = new Map();
function nextGeneration(tabId) {
  const key = String(tabId);
  const next = Math.max(Date.now(), (generations.get(key) || 0) + 1);
  generations.set(key, next);
  return next;
}
const DESKTOP = 'http://127.0.0.1:8765';
const defaults = {mode: DEFAULT_MODE, apiFormat: 'custom', endpoint: '', apiKey: '', model: '', desktopToken: DEFAULT_DESKTOP_TOKEN, sites: {}};
async function pairToken() {
  try {
    const response = await fetch(DESKTOP + '/api/pair', {cache: 'no-store'});
    if (!response.ok) return '';
    const data = await response.json();
    if (typeof data.token === 'string' && data.token) {
      await chrome.storage.local.set({desktopToken: data.token});
      return data.token;
    }
  } catch {}
  return '';
}
async function config() {
  await lock;
  const saved = await chrome.storage.local.get(['mode', 'apiFormat', 'endpoint', 'model', 'desktopToken', 'sites']);
  const secret = await chrome.storage.session.get('apiKey');
  const merged = {...defaults, ...saved, apiKey: secret.apiKey || ''};
  if (merged.mode === 'desktop' && !merged.desktopToken) merged.desktopToken = await pairToken();
  return merged;
}
function scriptId(origin) { return 'risk-' + Array.from(new TextEncoder().encode(origin), c => c.toString(16).padStart(2, '0')).join(''); }
async function register(origin) {
  const id = scriptId(origin);
  const matches = [hostPattern(new URL(origin))];
  if (!await chrome.permissions.contains({origins: matches})) throw new Error('请先授权该工单网站。');
  const found = await chrome.scripting.getRegisteredContentScripts({ids: [id]});
  if (!found.length) await chrome.scripting.registerContentScripts([{id, matches, js: ['content.js'], runAt: 'document_idle', persistAcrossSessions: true}]);
}
async function desktopRequest(path, body, settings, signal) {
  if (!settings.desktopToken) throw new Error('请先在插件设置中填写桌宠配对码。');
  const origin = hostPattern(new URL(DESKTOP));
  if (!await chrome.permissions.contains({origins: [origin]})) throw new Error('请先在插件设置中授权本机桌宠地址。');
  let response;
  try {
    response = await fetch(DESKTOP + path, {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.desktopToken},
      body: JSON.stringify(body), signal, credentials: 'omit', redirect: 'error', cache: 'no-store'});
  } catch (error) { if (error.name === 'AbortError') throw error; throw new Error('无法连接桌宠，请确认桌宠 App 已运行。'); }
  const wire = await response.text();
  if (wire.length > 250000) throw new Error('桌宠返回内容过大。');
  let data;
  try { data = JSON.parse(wire); } catch { throw new Error('桌宠返回了无效 JSON。'); }
  if (!response.ok) throw new Error(data.error || '桌宠识别失败（HTTP ' + response.status + '）。');
  return data;
}
async function desktopGet(path, settings) {
  if (!settings.desktopToken) throw new Error('请先在插件设置中填写桌宠配对码。');
  const origin = hostPattern(new URL(DESKTOP));
  if (!await chrome.permissions.contains({origins: [origin]})) throw new Error('请先在插件设置中授权本机桌宠地址。');
  let response;
  try {
    response = await fetch(DESKTOP + path, {method: 'GET', headers: {Authorization: 'Bearer ' + settings.desktopToken},
      credentials: 'omit', redirect: 'error', cache: 'no-store'});
  } catch { throw new Error('无法连接桌宠，请确认桌宠 App 已运行。'); }
  const wire = await response.text();
  if (wire.length > 250000) throw new Error('桌宠返回内容过大。');
  let data;
  try { data = JSON.parse(wire); } catch { throw new Error('桌宠返回了无效 JSON。'); }
  if (!response.ok) throw new Error(data.error || '桌宠请求失败（HTTP ' + response.status + '）。');
  return data;
}
// 多标签页每 2.5 秒轮询一次开关，这里缓存 1.5 秒，避免把本机桥接打满。
let recognitionCache = {value: true, at: 0};
async function recognitionState() {
  if (Date.now() - recognitionCache.at < 1500) return recognitionCache.value;
  try {
    const data = await desktopGet('/api/recognition', await config());
    recognitionCache = {value: data.enabled !== false, at: Date.now()};
    return recognitionCache.value;
  } catch (error) {
    if (recognitionCache.at) return recognitionCache.value;
    throw error;
  }
}
async function analyze(text, key, meta = {}) {
  const settings = await config();
  const source = await catalogPromise;
  text = prepareText(text);
  if (settings.mode === 'local') return localAnalyze(text, source.riskRules);
  if (settings.mode === 'desktop') {
    running.get(key)?.abort();
    const controller = new AbortController(); running.set(key, controller);
    const timeout = setTimeout(() => controller.abort(), 21000);
    try {
      const raw = await desktopRequest('/api/risk/analyze', {ticket: {text, coverage: 'current_ticket_text_only', ...meta}}, settings, controller.signal);
      return validateDesktopResult(raw, text);
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('桌宠识别请求已取消或超时。');
      throw error;
    } finally { clearTimeout(timeout); if (running.get(key) === controller) running.delete(key); }
  }
  const endpoint = endpointURL(settings.endpoint);
  if (!await chrome.permissions.contains({origins: [hostPattern(endpoint)]})) throw new Error('API地址尚未授权，请在设置页重新保存。');
  if (settings.apiFormat === 'openai' && !settings.model) throw new Error('请先在设置中填写模型名称。');
  running.get(key)?.abort();
  const controller = new AbortController();
  running.set(key, controller);
  const timeout = setTimeout(() => controller.abort(), 20000);
  try { return await analyzeAPI(text, settings, source, controller.signal); }
  catch (e) { if (e.name === 'AbortError') throw new Error('识别请求已取消或超过20秒，请重试。'); throw e; }
  finally { clearTimeout(timeout); if (running.get(key) === controller) running.delete(key); }
}
function trusted(sender) { return sender.id === chrome.runtime.id && sender.url?.startsWith(chrome.runtime.getURL('')); }
async function route(message, sender) {
  if (!message || typeof message.type !== 'string') throw new Error('无效请求。');
  const s = await config();
  if (message.type === 'GET_SITE') {
    if (!sender.tab || sender.frameId !== 0) throw new Error('仅支持顶层工单页面。');
    const origin = new URL(sender.url).origin;
    return {site: s.sites[origin] || null, mode: s.mode};
  }
  if (message.type === 'ANALYZE_PAGE') {
    if (!sender.tab || sender.frameId !== 0) throw new Error('页面来源不正确。');
    const site = s.sites[new URL(sender.url).origin];
    if (!site?.enabled || !site.selector) throw new Error('请先为该网站选择工单正文区域。');
    return await analyze(message.text, 'tab:' + sender.tab.id,
      {tabId: sender.tab.id, generation: nextGeneration(sender.tab.id), identity: message.identity});
  }
  if (message.type === 'CLEAR_PAGE') {
    if (!sender.tab || sender.frameId !== 0) throw new Error('页面来源不正确。');
    const site = s.sites[new URL(sender.url).origin];
    if (s.mode !== 'desktop' || !site?.enabled) return {};
    running.get('tab:' + sender.tab.id)?.abort();
    await desktopRequest('/api/risk/clear', {tabId: sender.tab.id, generation: nextGeneration(sender.tab.id), identity: message.identity}, s);
    return {};
  }
  if (message.type === 'SAVE_SELECTION') {
    if (!sender.tab || sender.frameId !== 0) throw new Error('页面来源不正确。');
    const origin = new URL(sender.url).origin;
    if (!s.sites[origin]?.enabled) throw new Error('网站未启用。');
    if (typeof message.selector !== 'string' || message.selector.length > 2000) throw new Error('正文区域选择失败。');
    s.sites[origin] = {...s.sites[origin], selector: message.selector};
    await chrome.storage.local.set({sites: s.sites});
    return {site: s.sites[origin]};
  }
  if (message.type === 'GET_RISK_KEYWORDS') return await keywordList();
  if (message.type === 'GET_RECOGNITION') return {enabled: await recognitionState()};
  if (message.type === 'ANALYZE_RISK_TEXT') {
    if (!sender.tab || sender.frameId !== 0) throw new Error('页面来源不正确。');
    const text = prepareText(message.text);
    const generation = nextGeneration(sender.tab.id);
    if (s.mode === 'desktop') {
      const key = 'auto:' + sender.tab.id;
      running.get(key)?.abort();
      const controller = new AbortController();
      running.set(key, controller);
      const timeout = setTimeout(() => controller.abort(), 21000);
      try {
        return await desktopRequest('/api/risk/analyze', {
          ticket: {text, coverage: 'visible_page_text', tabId: sender.tab.id,
            generation, identity: '页面自动扫描'}
        }, s, controller.signal);
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('桌宠识别请求已取消或超时。');
        throw error;
      } finally {
        clearTimeout(timeout);
        if (running.get(key) === controller) running.delete(key);
      }
    }
    return await analyze(text, 'auto:' + sender.tab.id,
      {tabId: sender.tab.id, generation, identity: '页面自动扫描'});
  }
  if (!trusted(sender)) throw new Error('此操作仅允许在插件界面执行。');
  if (message.type === 'CLEAR_CURRENT') {
    await desktopRequest('/api/clear-current', {}, s);
    return {cleared: true};
  }
  if (message.type === 'SET_RECOGNITION') {
    const data = await desktopRequest('/api/recognition', {enabled: message.enabled !== false}, s);
    recognitionCache = {value: data.enabled !== false, at: Date.now()};
    return {enabled: recognitionCache.value};
  }
  if (message.type === 'ANALYZE_TEXT') return await analyze(message.text, 'manual', {identity: '手动检查'});
  if (message.type === 'ENABLE_SITE') {
    const origin = new URL(message.origin).origin;
    if (!/^https?:/.test(origin)) throw new Error('仅支持HTTP或HTTPS工单网页。');
    await register(origin);
    s.sites[origin] = {...s.sites[origin], enabled: true};
    await chrome.storage.local.set({sites: s.sites});
    return {site: s.sites[origin]};
  }
  if (message.type === 'DISABLE_SITE') {
    const origin = new URL(message.origin).origin;
    s.sites[origin] = {...s.sites[origin], enabled: false};
    await chrome.storage.local.set({sites: s.sites});
    const id = scriptId(origin);
    await chrome.scripting.unregisterContentScripts({ids: [id]}).catch(() => {});
    return {};
  }
  throw new Error('未知操作。');
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  route(message, sender).then(data => respond({ok: true, data}), e => respond({ok: false, error: e.message || '识别失败，请重试。'}));
  return true;
});
chrome.tabs.onRemoved.addListener(id => {
  running.get('tab:' + id)?.abort();
  running.delete('tab:' + id);
  const generation = nextGeneration(id);
  generations.delete(String(id));
  // 标签页关闭后桌宠不会自己回待机，这里主动通知一次（关浏览器时可能来不及送达，桌宠端仍有手动清除）。
  config().then(s => {
    if (s.mode !== 'desktop' || !s.desktopToken) return;
    desktopRequest('/api/risk/clear', {tabId: id, generation}, s).catch(() => {});
  }).catch(() => {});
});
