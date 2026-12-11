import {send, showResult} from './view.js';
const $ = id => document.getElementById(id);
let tab;
function status(text, error = false) { $('status').textContent = text; $('status').classList.toggle('error', error); }
async function ensureContent() {
  await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['content.js']});
}
async function refresh() {
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  const settings = await chrome.storage.local.get(['mode']);
  $('mode').textContent = settings.mode === 'desktop' || !settings.mode ? '桌宠模式 · 正文发送至本机桌宠' : settings.mode === 'api' ? 'API模式 · 正文将发送至已配置接口' : '本地规则试跑 · 不发送工单内容';
  try {
    const url = new URL(tab.url);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error();
    $('site').textContent = url.origin;
    $('site-state').textContent = '自动识别已开启 · 整页扫描，不需要选择区域';
  } catch {
    $('site').textContent = '请打开工单网页';
    $('site-state').textContent = '浏览器设置页、扩展页和本地文件无法自动读取。';
    $('selection').disabled = true;
  }
}
async function refreshRecognition() {
  const stateEl = $('recognition-state');
  const button = $('recognition-toggle');
  try {
    const data = await send('GET_RECOGNITION');
    const on = data?.enabled !== false;
    stateEl.textContent = on ? '开启中 · 打开工单页自动扫描' : '已关闭 · 不再扫描网页';
    button.textContent = on ? '关闭识别' : '开启识别';
    button.dataset.on = on ? '1' : '0';
  } catch {
    stateEl.textContent = '读不到状态（桌宠没运行？）';
    button.textContent = '开启识别';
    button.dataset.on = '1';
  }
}
$('settings').onclick = () => chrome.runtime.openOptionsPage();
$('recognition-toggle').onclick = async () => {
  const on = $('recognition-toggle').dataset.on === '1';
  $('recognition-toggle').disabled = true;
  try {
    await send('SET_RECOGNITION', {enabled: !on});
    await refreshRecognition();
    status(on ? '已关闭自动识别。' : '已开启自动识别。');
    setTimeout(() => refreshRecognition().catch(() => {}), 800);
  } catch (e) { status(e.message, true); }
  finally { $('recognition-toggle').disabled = false; }
};
$('selection').onclick = async () => {
  try {
    await ensureContent();
    const data = await chrome.tabs.sendMessage(tab.id, {type: 'SELECTION'});
    if (!data?.text?.trim()) throw new Error('请先在网页中拖选客户文字。跨域iframe内的文字请复制粘贴。');
    $('text').value = data.text; status('已读取' + data.text.length + '字，请确认后识别。');
  } catch (e) { status(e.message, true); }
};
function addClearButton() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'small-button result-clear';
  button.textContent = '清除提醒';
  button.onclick = async () => {
    button.disabled = true;
    try { await send('CLEAR_CURRENT'); status('已清除提醒。'); }
    catch (e) { status(e.message, true); }
    $('result').replaceChildren();
  };
  const heading = $('result').querySelector('.result-heading');
  if (heading) heading.append(button); else $('result').prepend(button);
}
$('analyze').onclick = async () => {
  $('result').replaceChildren(); $('analyze').disabled = true; status('正在识别…');
  try { const result = await send('ANALYZE_TEXT', {text: $('text').value}); showResult($('result'), result); addClearButton(); status('识别完成，请核实触发原文与条件。'); }
  catch (e) { status(e.message, true); }
  finally { $('analyze').disabled = false; }
};
refresh().then(refreshRecognition).catch(e => status(e.message, true));
