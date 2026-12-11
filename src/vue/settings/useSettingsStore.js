import {reactive} from 'vue';
import {formatDay, formatRelative} from './utils.js';
import {CARE_KEYS, LEVEL_NAMES} from '../shared/constants.js';

const VIEWS = ['overview', 'growth', 'rules', 'connect', 'settings'];

const state = reactive({
  activeView: 'overview',
  bootError: '',
  noticeText: '',
  noticeError: false,
  petVisible: true,
  config: {
    version: '',
    theme: 'day', mode: 'local', apiFormat: 'custom', endpoint: '', model: '',
    voiceEnabled: true, volume: 0.7, petScale: 1, roaming: true, chatter: true,
    skin: 'golden', bridgeUrl: '', pairingToken: '', bridgeReady: false,
    bridgeMessage: '', hasApiKey: false
  },
  risk: {
    className: 'risk-card empty', label: '等待工单', source: '本地规则',
    title: '还没有收到工单', summary: '安装并连接浏览器伴侣插件，或在下方粘贴文字进行检查。',
    findings: [], missing: []
  },
  pet: null,
  petAt: 0,
  growthReady: false,
  growth: null,
  careStates: {
    feed: {remaining: 0, disabled: false, title: '投喂 · 小饼干', reason: ''},
    pet: {remaining: 0, disabled: false, title: '摸摸头', reason: ''},
    play: {remaining: 0, disabled: false, title: '陪它玩 · 小游戏', reason: ''}
  },
  renaming: false,
  renameValue: '',
  levelUp: false,
  rulesView: {
    summary: '内置 36 类', count: '0 条',
    hint: '支持 .docx、.txt、.md、.csv、.json。导入成功后自动切换到自定义规则。',
    rules: [], custom: false
  },
  manualText: '',
  manualBusy: false,
  apiKey: '',
  clearApiKey: false,
  loadError: ''
});

let lastEvent = 0;
let levelUpTimer = null;
// 主进程最后一次下发的配置；用来判断表单里哪些字段被用户改过、不能被状态推送覆盖。
let savedConfig = {};

function notice(message, error = false) {
  state.noticeText = message || '';
  state.noticeError = !!error;
}

// Electron 的 invoke 会把异常包成 "Error invoking remote method 'x': Error: 真正的话"，这里剥掉再显示。
function messageOf(error) {
  return String(error?.message || error || '操作失败。')
    .replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '');
}

async function refreshPetVisibility() {
  try { state.petVisible = await window.riskPet.isPetVisible(); }
  catch { state.petVisible = true; }
}

async function togglePetVisibility() {
  try {
    if (state.petVisible) await window.riskPet.hidePet();
    else await window.riskPet.showPet();
    await refreshPetVisibility();
    notice(state.petVisible ? '桌宠已显示。' : '桌宠已隐藏，可从托盘或这里重新显示。');
  } catch (error) { notice(error.message, true); }
}

async function setRoaming(enabled) {
  try {
    const next = await window.riskPet.setRoaming(!!enabled);
    state.config.roaming = !!next;
    return state.config.roaming;
  } catch (error) {
    state.config.roaming = savedConfig.roaming ?? true;
    notice(error.message, true);
    return null;
  }
}

async function toggleRoaming() {
  try {
    const roaming = await setRoaming(!state.config.roaming);
    if (roaming === null) return;
    notice(roaming ? '桌宠会在桌面自由走动。' : '桌宠已固定在当前位置。');
  } catch { /* setRoaming already displays the error. */ }
}

function navigate(view) {
  if (!VIEWS.includes(view)) return;
  state.activeView = view;
  notice('');
  updateCooldowns();
}

function renderRisk(current) {
  if (current.eventId <= lastEvent && lastEvent !== 0) return;
  lastEvent = current.eventId;
  const result = current.result;
  const level = result?.level;
  state.risk.className = 'risk-card ' + (current.status === 'error' ? 'error' : level ? 'tier' + level : 'empty');
  state.risk.source = (result?.sourceMode || current.sourceMode) === 'api'
    ? '接口语义识别'
    : result?.sourceMode === 'custom' ? '自定义规则' : '本地规则';
  state.risk.findings = [];
  state.risk.missing = [];
  if (current.status === 'scanning') {
    Object.assign(state.risk, {
      label: '识别中', title: '正在检查工单', summary: '切换工单后，旧结果会自动作废。'
    });
    return;
  }
  if (current.status === 'error') {
    Object.assign(state.risk, {
      label: '识别未完成', title: '需要检查连接或接口', summary: current.message || '请检查配置并重试。'
    });
    return;
  }
  if (current.status !== 'result') {
    Object.assign(state.risk, {
      label: '等待工单', title: '还没有收到工单',
      summary: '安装并连接浏览器伴侣插件，或在下方粘贴文字进行检查。'
    });
    return;
  }
  Object.assign(state.risk, {
    label: level ? '疑似' + LEVEL_NAMES[level] + '风险' : '待人工核查',
    title: level ? '发现需要核实的风险线索' : '当前文字未发现明确线索',
    summary: result.summary || '请人工核对。',
    findings: (result.findings || []).map(item => ({
      heading: `${item.category} · ${item.ruleId} · ${LEVEL_NAMES[item.level]}`,
      evidence: item.evidence, reason: item.reason
    })),
    missing: result.missing ? [...result.missing] : []
  });
}

function renderConfig(config, initial = false) {
  if (!config) return;
  // 只回填“用户没动过”的字段：正在填的接口地址/模型/开关不会被后台状态推翻。
  for (const key of Object.keys(config)) {
    const local = state.config[key];
    const known = savedConfig[key];
    const draftKeys = ['mode', 'apiFormat', 'endpoint', 'model', 'voiceEnabled', 'volume', 'chatter'];
    const touched = !initial && draftKeys.includes(key) && key in savedConfig && local !== known && local !== config[key];
    if (initial || !touched) state.config[key] = config[key];
  }
  savedConfig = {...savedConfig, ...config};
  document.body.dataset.theme = state.config.theme === 'night' ? 'night' : 'day';
  if (initial) state.loadError = '';
}

function renderMilestones(view) {
  let unlocked = 0;
  const items = (view.achievements || []).map(item => {
    if (item.unlocked) unlocked += 1;
    return {
      unlocked: !!item.unlocked,
      title: item.title,
      detail: item.unlocked ? '已解锁 · ' + formatDay(item.at) : item.desc
    };
  });
  return {items, count: `${unlocked} / ${items.length}`};
}

function renderLog(view) {
  if (!view.logs?.length) {
    return [{empty: true, text: '还没有照顾记录。投喂一次，或摸摸头，都会记在这里。'}];
  }
  return view.logs.map(entry => ({
    empty: false, action: entry.action, text: entry.text, time: formatRelative(entry.at)
  }));
}

function renderGrowth(view) {
  if (!view) return;
  state.pet = view;
  state.petAt = Date.now();
  state.growthReady = true;
  const days = Math.max(1, Math.floor((Date.now() - view.createdAt) / 86400000) + 1);
  const milestones = renderMilestones(view);
  state.growth = {
    level: view.level,
    name: view.name,
    days,
    stage: view.stage.name,
    statusText: view.status.text,
    statusKey: view.status.key,
    streak: view.streak > 0 ? '连续陪伴 ' + view.streak + ' 天' : '今天还没互动',
    xpText: view.isMax ? '等级 ' + view.level + ' · 满级' : view.xp + ' / ' + view.xpNeeded,
    xpPercent: view.xpPercent,
    xpHint: view.isMax ? '已经是最高等级，继续一起接单就好。' : '再攒 ' + view.xpToNext + ' 点默契，升到等级 ' + (view.level + 1),
    today: `今天互动 ${view.daily.care} 次 · 并肩识别 ${view.daily.work} 单 · 今日经验 ${view.daily.xp}/${view.daily.xpCap}`,
    stats: view.stats,
    milestones: milestones.items,
    milestoneCount: milestones.count,
    logs: renderLog(view)
  };
  for (const key of CARE_KEYS) {
    const action = view.actions?.[key];
    if (!action) continue;
    Object.assign(state.careStates[key], {
      remaining: action.remaining,
      disabled: !action.available,
      title: action.available ? `${action.label} · ${action.short}` : action.reason,
      reason: action.reason || ''
    });
  }
}

function updateCooldowns() {
  if (!state.pet || state.activeView !== 'growth') return;
  const elapsed = Date.now() - state.petAt;
  for (const key of CARE_KEYS) {
    const action = state.pet.actions?.[key];
    const target = state.careStates[key];
    if (!action) continue;
    const remaining = Math.max(0, action.remaining - elapsed);
    target.remaining = remaining;
    const tired = String(action.reason).includes('精力');
    target.disabled = remaining > 0 || tired;
    target.title = target.disabled ? (tired ? action.reason : '冷却中') : `${action.label} · ${action.short}`;
  }
}

function flashLevelUp() {
  state.levelUp = false;
  clearTimeout(levelUpTimer);
  requestAnimationFrame(() => {
    state.levelUp = true;
    levelUpTimer = setTimeout(() => { state.levelUp = false; }, 1100);
  });
}

function startRename() {
  state.renameValue = state.pet?.name || '';
  state.renaming = true;
}

function commitRename(value) {
  if (!state.renaming) return;
  const name = String(value || '').trim();
  state.renaming = false;
  if (!name || name === state.pet?.name) return;
  window.riskPet.renamePet(name)
    .then(view => { renderGrowth(view); notice('名字已经改好了。'); })
    .catch(error => notice(error.message, true));
}

function cancelRename() {
  state.renaming = false;
}

function renderRules(library) {
  if (!library) return;
  const custom = library.mode === 'custom' && library.rules.length > 0;
  Object.assign(state.rulesView, {
    summary: custom ? `自定义 · ${library.source || '未命名'} · ${library.rules.length} 条` : `内置 ${library.builtinCount || 36} 类`,
    count: (library.rules.length || 0) + ' 条',
    hint: library.rules.length
      ? '自定义规则已保存。本地模式按关键词命中提醒；接口模式会把这份规则库发给接口。'
      : '支持 .docx、.txt、.md、.csv、.json。导入成功后自动切换到自定义规则。',
    custom,
    rules: (library.rules || []).map(rule => ({
      levelText: LEVEL_NAMES[rule.level],
      levelClass: 'rules-level level-' + rule.level,
      title: `${rule.id} · ${rule.category}`,
      condition: rule.criteria || '（未填写条件）',
      keywords: '关键词：' + ((rule.keywords || []).join('、') || '未识别')
    }))
  });
}

async function refreshRules() {
  try { renderRules(await window.riskPet.getRuleLibrary()); }
  catch (error) { notice(error.message, true); }
}

async function retryBridge() {
  try {
    const config = await window.riskPet.retryBridge();
    renderConfig(config);
    notice(config.bridgeReady ? '本机服务已重新连接。' : '仍未连接成功，请检查 8765 端口。', !config.bridgeReady);
  } catch (error) { notice(error.message, true); }
}

async function analyzeManual() {
  state.manualBusy = true;
  notice('正在识别手动输入的文字…');
  try {
    await window.riskPet.analyzeManual(state.manualText);
    notice('识别完成，请核实触发原文和待核实条件。');
  } catch (error) { notice(messageOf(error), true); }
  finally { state.manualBusy = false; }
}

async function clearRisk() {
  try {
    await window.riskPet.clearCurrent();
    notice('已清除这次提醒，桌宠回到待机。');
  } catch (error) { notice(messageOf(error), true); }
}

async function testVoice() {
  try { await window.riskPet.testVoice(state.config.volume); notice('已调用系统中文语音。'); }
  catch (error) { notice(error.message, true); }
}

async function changePetScale(value) {
  state.config.petScale = value;
  try { await window.riskPet.setPetScale(value); }
  catch (error) { state.config.petScale = savedConfig.petScale ?? 1; notice(error.message, true); }
}

async function saveSettings() {
  try {
    const values = {
      mode: state.config.mode,
      apiFormat: state.config.apiFormat,
      endpoint: String(state.config.endpoint).trim(),
      model: String(state.config.model).trim(),
      apiKey: state.apiKey,
      clearApiKey: state.clearApiKey,
      voiceEnabled: state.config.voiceEnabled,
      volume: Number(state.config.volume),
      petScale: Number(state.config.petScale),
      roaming: state.config.roaming,
      chatter: state.config.chatter,
      skin: state.config.skin
    };
    const saved = await window.riskPet.saveSettings(values);
    renderConfig(saved, true);
    state.apiKey = '';
    state.clearApiKey = false;
    notice('设置已保存，后续工单将使用新配置。');
  } catch (error) { notice(error.message, true); }
}

async function care(key) {
  if (state.careStates[key]?.disabled) return;
  state.careStates[key].disabled = true;
  try {
    const result = await window.riskPet.care(key);
    if (!result.ok) {
      notice(result.message || '现在还不行，等一会儿再试。', true);
      if (result.pet) renderGrowth(result.pet);
      return;
    }
    renderGrowth(result.pet);
    if (result.leveledUp) {
      flashLevelUp();
      notice('小金升到了等级 ' + result.level + ' · ' + result.pet.stage.name + '，默契又近了一步。');
    } else if (result.unlocked?.length) {
      notice('解锁里程碑：' + result.unlocked.map(item => item.title).join('、') + '。');
    } else {
      notice(result.message || '互动完成。');
    }
  } catch (error) {
    notice(error.message, true);
    state.careStates[key].disabled = false;
  }
}

async function importRulesFile() {
  try {
    const library = await window.riskPet.pickRulesFile();
    if (!library) return;
    renderRules(library);
    notice(`已识别 ${library.rules.length} 条规则，后续工单将按自定义规则提醒。`);
  } catch (error) { notice(error.message, true); }
}

async function importRulesText(text) {
  const value = String(text || '').trim();
  if (!value) { notice('请先粘贴规则文本。', true); return; }
  try {
    const library = await window.riskPet.importRulesText(value);
    renderRules(library);
    notice(`已识别 ${library.rules.length} 条规则，并切换到自定义规则库。`);
  } catch (error) { notice(error.message, true); }
}

async function setRuleMode(mode) {
  try {
    await window.riskPet.setRuleMode(mode);
    await refreshRules();
    notice(mode === 'builtin' ? '已切换回内置 36 类规则。' : '已切换到自定义规则库。');
  } catch (error) { notice(error.message, true); }
}

async function clearRules() {
  try {
    await window.riskPet.clearRuleLibrary();
    await refreshRules();
    notice('自定义规则已清除，回到内置规则。');
  } catch (error) { notice(error.message, true); }
}

async function setTheme(theme) {
  document.body.dataset.theme = theme;
  state.config.theme = theme;
  try { await window.riskPet.setTheme(theme); }
  catch (error) {
    state.config.theme = savedConfig.theme || 'day';
    document.body.dataset.theme = state.config.theme;
    notice(error.message, true);
  }
}

async function setSkin(skin) {
  try { await window.riskPet.setSkin(skin); notice('皮肤已切换。'); }
  catch (error) { state.config.skin = savedConfig.skin || 'golden'; notice(error.message, true); }
}

async function copyPairing() {
  try { await window.riskPet.copyPairing(); notice('配对码已复制。请粘贴到浏览器伴侣插件的设置页。'); }
  catch (error) { notice(error.message, true); }
}

async function openExtension(kind) {
  try {
    if (kind === 'keyword') await window.riskPet.openKeywordExtension();
    else await window.riskPet.openBrowserExtension();
    notice(kind === 'keyword'
      ? '已打开插件文件夹。请在扩展管理页选择“加载解压缩的扩展”。'
      : '已打开工单插件文件夹。加载后把配对码填进插件设置。');
  } catch (error) { notice(error.message, true); }
}

function attachBridge() {
  const onError = event => { state.bootError = '设置页加载异常：' + (event.message || '脚本错误'); };
  const onRejection = event => { state.bootError = '设置页加载异常：' + (event.reason?.message || String(event.reason || '未知错误')); };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  const offState = window.riskPet.onState(value => {
    renderRisk(value.current);
    renderConfig(value.config);
    renderGrowth(value.pet);
  });
  const offNavigate = window.riskPet.onNavigate(view => { if (view) navigate(view); });
  const offVisibility = window.riskPet.onPetVisibility(visible => { state.petVisible = !!visible; });
  refreshPetVisibility();
  window.riskPet.getState().then(value => {
    renderRisk(value.current);
    renderConfig(value.config, true);
    renderGrowth(value.pet);
    refreshRules();
  }).catch(error => {
    state.loadError = '暂时读不到养成状态，请重新打开工作台。';
    notice('读取养成状态失败：' + error.message, true);
  });
  const timer = setInterval(updateCooldowns, 1000);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    offState?.();
    offNavigate?.();
    offVisibility?.();
    clearInterval(timer);
    clearTimeout(levelUpTimer);
  };
}

export function useSettingsStore() {
  return {state, navigate, attachBridge, togglePetVisibility, setRoaming, toggleRoaming,
    startRename, commitRename, cancelRename, care, retryBridge,
    analyzeManual, clearRisk, testVoice, changePetScale, saveSettings, importRulesFile,
    importRulesText, setRuleMode, clearRules, setTheme, setSkin, copyPairing,
    openExtension};
}
