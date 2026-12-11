const $ = id => document.getElementById(id);
const api = window.setup;
let preview = !api, stage = 'welcome', spaceRequest = 0;
const copy = {
  welcome: ['准备相伴', '让陪伴住进你的桌面', '接单时帮你留意风险，<br>忙碌时陪你稳稳向前。'],
  installing: ['正在安装', '正在为你<br>布置新伙伴', '小金正在赶来，<br>很快就能和你一起接单。'],
  complete: ['安装完成', '准备好，一起出发', '工单风险桌宠已成功安装，<br>现在就开启专属的桌面陪伴吧！'],
  error: ['需要再试一次', '还差一步，<br>我们再试一次', '这次安装没有完成，<br>请检查安装位置和文件权限。']
};
function showStage(next) {
  stage = next;
  document.body.dataset.stage = next;
  const [step, title, description] = copy[next];
  $('step-label').textContent = step;
  $('state-title').innerHTML = title;
  $('state-description').innerHTML = description;
  for (const name of ['welcome', 'installing', 'complete', 'error']) $(name + '-controls').hidden = next !== name;
  $('close').disabled = next === 'installing';
  $('notice').hidden = true;
  document.querySelectorAll('[data-preview]').forEach(button => button.classList.toggle('active', button.dataset.preview === next));
}
function notice(text) { $('notice').textContent = text; $('notice').hidden = false; }
function errorMessage(error) { return String(error?.message || error).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, ''); }
function formatSize(bytes) { return bytes >= 1073741824 ? (bytes / 1073741824).toFixed(1) + ' GB' : Math.ceil(bytes / 1048576) + ' MB'; }
async function refreshSpace() {
  const request = ++spaceRequest;
  if (!api) { $('disk-space').textContent = '可用空间：预览未读取'; return; }
  try {
    const value = await api.space($('install-path').value.trim());
    if (request !== spaceRequest) return;
    $('disk-space').textContent = value.available === null ? '无法读取磁盘' : '可用空间：' + formatSize(value.available);
    $('required-space').textContent = formatSize(value.required);
    $('disk-space').title = '应用所需空间：' + formatSize(value.required);
  } catch { if (request === spaceRequest) $('disk-space').textContent = '无法读取磁盘'; }
}
let pathTimer;
$('install-path').addEventListener('input', () => { clearTimeout(pathTimer); pathTimer = setTimeout(refreshSpace, 250); });
$('accept').addEventListener('change', () => { $('install').disabled = !$('accept').checked; });
$('browse').addEventListener('click', async () => {
  if (preview && !api) { notice('浏览目录功能在 Windows 安装程序中可用；这里可直接编辑路径。'); return; }
  try { const directory = await api.chooseDirectory(); if (directory) { $('install-path').value = directory; refreshSpace(); } }
  catch (error) { notice(errorMessage(error)); }
});
$('install').addEventListener('click', async () => {
  if (!$('accept').checked) { notice('请先阅读并勾选使用说明与隐私说明。'); return; }
  if (preview) { showStage('installing'); return; }
  showStage('installing');
  try { await api.install({directory: $('install-path').value.trim(), accepted: $('accept').checked}); showStage('complete'); }
  catch (error) { $('error-message').textContent = errorMessage(error); showStage('error'); }
});
$('retry').addEventListener('click', () => showStage('welcome'));
$('minimize').addEventListener('click', () => api?.minimize());
$('close').addEventListener('click', () => { if (stage !== 'installing') api?.close(); });
async function finish(launch) {
  if (preview) { notice('这是动画预览；正式安装后将按所选选项完成。'); return; }
  $('launch').disabled = $('finish').disabled = true;
  try { await api.finish({launch, autoStart: $('auto-start').checked}); } catch (error) { notice(errorMessage(error)); }
  finally { $('launch').disabled = $('finish').disabled = false; }
}
$('finish').addEventListener('click', () => finish(false));
$('launch-now').addEventListener('change', () => { $('launch').firstChild.textContent = $('launch-now').checked ? '立即启动 ' : '完成安装 '; });
$('launch').addEventListener('click', async () => {
  await finish($('launch-now').checked);
});
function renderProgress(value) {
  const known = Number.isFinite(value.percent);
  $('progress-track').classList.toggle('indeterminate', !known);
  $('progress-percent').textContent = known ? value.percent + '%' : '安装中';
  $('progress-message').textContent = value.message;
  if (known) { $('progress-fill').style.width = value.percent + '%'; $('progress-track').setAttribute('aria-valuenow', value.percent); }
  else { $('progress-fill').style.removeProperty('width'); $('progress-track').removeAttribute('aria-valuenow'); }
}
api?.onProgress(renderProgress);
const policies = {
  terms: ['使用说明', '工单风险桌宠 0.9.6\n\n本工具用于辅助客服查看工单风险线索，自动识别结果需要人工复核。未命中关键词不代表工单没有风险。\n\n本地规则可直接使用；接口模式会向你配置的地址发送所选工单文字和风险规则。请根据所在单位的使用要求配置和处理工单。\n\n安装会创建桌面及开始菜单快捷方式，保留已有设置和养成记录。安装完成后可自行选择是否立即启动，以及是否开机启动。可从 Windows 设置中的“应用”卸载。\n\n本说明是当前版本的功能说明，不代表腾讯或其他第三方的产品授权。'],
  privacy: ['隐私说明', '本机处理\n本地规则识别在电脑上处理。设置、养成记录、自定义规则保存在当前 Windows 用户的数据目录。\n\n接口模式\n启用后，选定工单文字和风险规则会发送到你填写的接口地址。请确认该地址由你信任的服务方提供。密钥使用 Windows 提供的加密能力保存。\n\n网页读取\n网页文字由用户安装的浏览器伴侣读取并发送到本机连接服务；浏览器的网页访问权限由浏览器独立管理。\n\n语音\n仅播报固定提醒语，不朗读客户原文。\n\n安装向导\n读取所选磁盘剩余空间以判断是否可以安装；开机启动选项默认关闭，仅在你勾选并完成安装后写入。']
};
document.querySelectorAll('[data-policy]').forEach(button => button.addEventListener('click', () => {
  const [title, text] = policies[button.dataset.policy]; $('policy-title').textContent = title; $('policy-text').textContent = text; $('policy-dialog').showModal();
}));
$('policy-close').addEventListener('click', () => $('policy-dialog').close());
$('policy-done').addEventListener('click', () => $('policy-dialog').close());
document.querySelectorAll('[data-preview]').forEach(button => button.addEventListener('click', () => { if (preview) { $('error-message').textContent = '示例：所选目录无法写入，请更换目录后重试。'; showStage(button.dataset.preview); } }));
async function initialize() {
  if (api) {
    try { const state = await api.getState(); preview = state.preview; $('install-path').value = state.directory; $('version').textContent = state.version; }
    catch (error) { $('install').disabled = true; notice(errorMessage(error)); }
  }
  $('preview-label').hidden = !preview;
  $('preview-nav').hidden = !preview;
  refreshSpace();
  if (preview) window.previewStage = next => { $('error-message').textContent = '示例：所选目录无法写入，请更换目录后重试。'; showStage(next); if(next === 'installing') renderProgress({percent:72,message:'正在写入应用文件…（预览）'}); };
}
initialize();
