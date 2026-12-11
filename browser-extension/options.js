import {endpointURL, hostPattern} from './api.js';
import {DEFAULT_MODE, DEFAULT_DESKTOP_TOKEN} from './pairing-default.js';
import {send, showResult, element} from './view.js';
const $ = id => document.getElementById(id);
const ids = ['mode', 'endpoint', 'apiFormat', 'model', 'apiKey', 'desktopToken'];
function status(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }
async function notify() {
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(tabs.map(t => chrome.tabs.sendMessage(t.id, {type: 'RELOAD'})));
}
async function save() {
  const s = Object.fromEntries(ids.map(id => [id, $(id).value.trim()]));
  if (s.mode === 'desktop' && s.desktopToken) {
    if (!await chrome.permissions.request({origins: ['http://127.0.0.1/*']})) throw new Error('未授予本机桌宠地址权限。');
  }
  if (s.mode === 'api' && s.endpoint) {
    const url = endpointURL(s.endpoint);
    if (!await chrome.permissions.request({origins: [hostPattern(url)]})) throw new Error('未授予API域名权限，设置未保存。');
  }
  if (s.mode === 'api') {
    if (!s.endpoint) throw new Error('API模式需要填写完整请求地址。');
    if (!$('consent').checked) throw new Error('请确认允许向该接口发送所选工单文字。');
    if (s.apiFormat === 'openai' && !s.model) throw new Error('请填写服务商提供的模型名称。');
  }
  const {apiKey, ...publicSettings} = s;
  await chrome.storage.session.set({apiKey});
  await chrome.storage.local.remove('apiKey');
  await chrome.storage.local.set(publicSettings);
  await notify();
}
$('form').onsubmit = async e => { e.preventDefault(); try { await save(); status('设置已保存，已启用的工单页面将重新识别。'); } catch (err) { status(err.message, true); } };
$('test').onclick = async () => {
  if (!['api', 'desktop'].includes($('mode').value)) { status('请先选择桌宠模式或 API 模式。', true); return; }
  $('test').disabled = true; $('test-result').replaceChildren();
  try {
    await save(); status('设置已保存，正在用模拟文字测试接口…');
    const result = await send('ANALYZE_TEXT', {text: '不处理我就去Twitter曝光你们。'});
    showResult($('test-result'), result); status('接口已返回有效结果。测试文字为模拟案例，请核对等级。');
  } catch (e) { status(e.message, true); } finally { $('test').disabled = false; }
};
async function init() {
  const s = {...await chrome.storage.local.get([...ids.filter(x => x !== 'apiKey'), 'sites']), ...await chrome.storage.session.get('apiKey')};
  ids.forEach(id => { $(id).value = s[id] || ({mode: DEFAULT_MODE, apiFormat: 'custom'}[id] || ''); });
  if (!$('desktopToken').value) $('desktopToken').value = DEFAULT_DESKTOP_TOKEN;
  if (!$('mode').value) $('mode').value = DEFAULT_MODE;
  $('consent').checked = s.mode === 'api';
  const sites = Object.entries(s.sites || {});
  if (!sites.length) element('p', '尚未启用网站。打开工单网页后，从插件菜单启用。', $('sites'), 'muted');
  for (const [origin, site] of sites) {
    const wrap = element('div', '', $('sites'), 'rule');
    element('h3', origin + (site.enabled ? ' · 已启用' : ' · 已停用'), wrap);
    const label1 = element('label', '客户正文 CSS 选择器', wrap);
    const selector = element('input', '', label1); selector.value = site.selector || '';
    const label2 = element('label', '工单编号 CSS 选择器（选填）', wrap);
    const ticket = element('input', '', label2); ticket.value = site.ticketSelector || '';
    const button = element('button', '保存区域配置', wrap); button.type = 'button';
    button.onclick = async () => {
      try {
        if (!selector.value.trim()) throw new Error('正文选择器不能为空。');
        document.createDocumentFragment().querySelector(selector.value);
        if (ticket.value.trim()) document.createDocumentFragment().querySelector(ticket.value);
        const fresh = await chrome.storage.local.get('sites');
        fresh.sites[origin] = {...fresh.sites[origin], selector: selector.value.trim(), ticketSelector: ticket.value.trim()};
        await chrome.storage.local.set({sites: fresh.sites}); await notify(); status('区域配置已保存。');
      } catch { status('保存失败，请检查CSS选择器是否有效。', true); }
    };
  }
  const catalog = await fetch('rules.json').then(r => r.json());
  for (const item of catalog.unresolved) { const p = element('p', item.id + '：' + item.issue + '。' + item.handling, $('rules')); p.className = 'muted'; }
  for (const r of catalog.riskRules) {
    const d = element('details', '', $('rules'), 'rule');
    element('summary', r.id + ' · ' + r.level + ' · ' + r.category, d);
    element('p', r.criteria, d);
    element('p', '来源：' + r.source.sheet + '!' + r.source.range, d, 'muted');
  }
}
init().catch(e => status(e.message, true));
