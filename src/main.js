import {app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, clipboard, safeStorage, screen, session, dialog, shell} from 'electron';
import {createServer} from 'node:http';
import {randomBytes, timingSafeEqual, createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, renameSync, appendFileSync, mkdirSync, copyFileSync} from 'node:fs';
import {join, dirname, basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {prepareText, localAnalyze} from '../shared/core.js';
import {analyzeAPI, endpointURL} from '../shared/api.js';
import {defaultState, normalizeState, applyDecay, care as carePet, awardWork, viewOf, ACTIONS, dayKey} from './growth.js';
import {clampToArea, planWalk, positionVisible, MARGIN} from './roam.js';
import {parseRuleDocument, customAnalyze, docxToText} from './rules.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const shotsRoot = app.isPackaged ? process.cwd() : root;
const catalog = JSON.parse(readFileSync(join(root, 'shared', 'rules.json'), 'utf8'));
const PORT = Number(process.env.RISKPET_PORT) || 8765;
const IDLE_SIZE = {width: 236, height: 304};
const ALERT_SIZE = {width: 300, height: 380};
const SETTINGS_VIEWS = new Set(['overview', 'growth', 'rules', 'connect', 'settings']);
const SMOKE = process.argv.some(value => value.startsWith('--smoke'));
// 旧 userData 在强制结束后可能残留 Chromium 单实例锁；打包版迁移到新目录并保留设置。
if (app.isPackaged && !process.env.RISKPET_USER_DATA) {
  startupLog('migration-start');
  try {
    const appData = process.env.APPDATA || app.getPath('appData');
    const fresh = join(appData, 'risk-pet-app-v2');
    const legacy = join(appData, 'risk-pet-app');
    mkdirSync(fresh, {recursive: true});
    for (const name of ['settings.json', 'pet-state.json', 'custom-rules.json']) {
      if (!existsSync(join(fresh, name)) && existsSync(join(legacy, name))) {
        copyFileSync(join(legacy, name), join(fresh, name));
      }
    }
    app.setPath('userData', fresh);
    startupLog('migration-ok ' + fresh);
  } catch (error) {
    startupLog('migration-fail ' + (error?.stack || error));
  }
}
function startupLog(message) {
  try {
    appendFileSync(join(process.env.TEMP || '.', 'riskpet-startup.log'), `${new Date().toISOString()} ${message}\n`, 'utf8');
  } catch {}
}
process.on('uncaughtException', error => startupLog('uncaught ' + (error?.stack || error)));
process.on('unhandledRejection', error => startupLog('unhandled ' + (error?.stack || error)));
// 仅用于开发/冒烟测试的隔离存档目录，避免和已安装版本争用单实例锁。
if (process.env.RISKPET_USER_DATA) app.setPath('userData', process.env.RISKPET_USER_DATA);
const defaults = {mode: 'local', apiFormat: 'custom', endpoint: '', model: '', voiceEnabled: true, volume: 0.7, petScale: 1, roaming: true, chatter: true, recognitionEnabled: true, petX: null, petY: null, theme: 'day', ruleMode: 'builtin', skin: 'golden', apiKeyEncrypted: '', pairingToken: ''};
let config;
let petWin;
let settingsWin;
let tray;
let server;
let voiceProcess;
let pet = null;
let ruleLibrary = {source: '', importedAt: 0, rules: []};
let petSaveTimer = null;
let pendingSettingsView = null;
let manualController = null;
let scanGuard = null;
let currentSourceTab = null;
let bridgeRetryTimer = null;
let bridgeBusy = false;
let bridgeHealthTimer = null;
let petHover = false;
let dragState = null;
let pendingResize = null;
let roamState = null;
let roamInterval = null;
let roamTimeout = null;
let positionTimer = null;
const ROAM_SPEED = 92;
let current = {status: 'idle', result: null, ticketLabel: '', sourceMode: 'local', eventId: 0};
const latest = new Map();
// 每次“清空/作废”都让对应来源的纪元 +1，用来丢弃清除之前发出的在途结果。
const epochs = new Map();
function epochOf(tab) { return epochs.get(tab) || 0; }

function configFile() { return join(app.getPath('userData'), 'settings.json'); }
function loadConfig() {
  let saved = {};
  if (existsSync(configFile())) {
    try { saved = JSON.parse(readFileSync(configFile(), 'utf8')); } catch { saved = {}; }
  }
  config = {...defaults, ...(saved && typeof saved === 'object' ? saved : {})};
  config.mode = config.mode === 'api' ? 'api' : 'local';
  config.apiFormat = config.apiFormat === 'openai' ? 'openai' : 'custom';
  config.endpoint = typeof config.endpoint === 'string' ? config.endpoint.slice(0, 2000) : '';
  config.model = typeof config.model === 'string' ? config.model.slice(0, 200) : '';
  config.voiceEnabled = config.voiceEnabled !== false;
  config.recognitionEnabled = config.recognitionEnabled !== false;
  config.roaming = config.roaming !== false;
  config.chatter = config.chatter !== false;
  config.theme = config.theme === 'night' ? 'night' : 'day';
  config.ruleMode = config.ruleMode === 'custom' ? 'custom' : 'builtin';
  config.skin = config.skin === 'keyword' ? 'keyword' : 'golden';
  config.petX = typeof config.petX === 'number' && Number.isFinite(config.petX) ? config.petX : null;
  config.petY = typeof config.petY === 'number' && Number.isFinite(config.petY) ? config.petY : null;
  config.volume = normalizeVolume(config.volume);
  config.petScale = normalizeScale(config.petScale);
  config.apiKeyEncrypted = typeof config.apiKeyEncrypted === 'string' ? config.apiKeyEncrypted : '';
  config.pairingToken = typeof config.pairingToken === 'string' && config.pairingToken.length >= 16 ? config.pairingToken : '';
  if (!config.pairingToken) { config.pairingToken = randomBytes(24).toString('base64url'); persist(); }
}
function persist(next = config) {
  const target = configFile();
  try {
    writeFileSync(target + '.tmp', JSON.stringify(next, null, 2), {encoding: 'utf8', mode: 0o600});
    renameSync(target + '.tmp', target);
    config = next;
  } catch (error) { throw new Error('保存设置失败，请检查用户数据目录是否可写。', {cause: error}); }
}
function normalizeVolume(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(Math.max(0, Math.min(1, number)) * 100) / 100 : 0.7;
}
function petFile() { return join(app.getPath('userData'), 'pet-state.json'); }
function loadPetState() {
  let saved = null;
  try { if (existsSync(petFile())) saved = JSON.parse(readFileSync(petFile(), 'utf8')); }
  catch (error) { console.error('读取养成存档失败，将使用新的存档：', error); }
  pet = applyDecay(normalizeState(saved, Date.now()), Date.now());
}
function savePetState() {
  if (SMOKE || !pet) return;
  try {
    const file = petFile();
    const temp = file + '.tmp';
    writeFileSync(temp, JSON.stringify(pet, null, 2), {encoding: 'utf8', mode: 0o600});
    renameSync(temp, file);
  } catch (error) { console.error('保存养成数据失败：', error); }
}
function schedulePetSave() {
  if (SMOKE) return;
  clearTimeout(petSaveTimer);
  petSaveTimer = setTimeout(() => { petSaveTimer = null; savePetState(); }, 600);
}
function petView() {
  if (!pet) pet = defaultState();
  pet = applyDecay(pet, Date.now());
  return viewOf(pet, Date.now());
}
function statePayload() {
  return {current, config: publicConfig(), pet: petView()};
}
function noteWork() {
  const result = awardWork(pet, Date.now());
  pet = result.state;
  schedulePetSave();
  return result;
}
function performCare(action) {
  const result = carePet(pet, action, Date.now());
  pet = result.state;
  if (result.ok) schedulePetSave();
  if (!result.ok) {
    return {ok: false, reason: result.reason, remaining: result.remaining || 0,
      message: result.message || '', pet: petView()};
  }
  return {ok: true, xpGain: result.xpGain, capped: result.capped, leveledUp: result.leveledUp,
    level: result.level, message: result.message, unlocked: result.unlocked, pet: petView()};
}
function renamePet(name) {
  const clean = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12);
  if (!clean) throw new Error('名字不能为空。');
  pet.name = clean;
  pet.updatedAt = Date.now();
  schedulePetSave();
  emit();
  return petView();
}
function ruleFile() { return join(app.getPath('userData'), 'custom-rules.json'); }
function loadRuleLibrary() {
  try {
    if (!existsSync(ruleFile())) return;
    const saved = JSON.parse(readFileSync(ruleFile(), 'utf8'));
    const rules = Array.isArray(saved.rules) ? saved.rules.filter(rule =>
      rule && [1, 2, 3].includes(rule.level) && typeof rule.id === 'string' && typeof rule.category === 'string') : [];
    ruleLibrary = {source: typeof saved.source === 'string' ? saved.source : '', importedAt: Number(saved.importedAt) || 0, rules};
  } catch (error) {
    console.error('读取规则库失败：', error);
  }
}
function saveRuleLibrary() {
  try {
    writeFileSync(ruleFile(), JSON.stringify(ruleLibrary, null, 2), {encoding: 'utf8', mode: 0o600});
  } catch (error) {
    console.error('保存规则库失败：', error);
  }
}
function activeRules() {
  if (config.ruleMode === 'custom' && ruleLibrary.rules.length) return ruleLibrary.rules;
  return catalog.riskRules;
}
function applyRuleDocument(text, name) {
  const rules = parseRuleDocument(text, name);
  if (!rules.length) throw new Error('没有从文档中识别出规则，请检查格式或改用模板。');
  ruleLibrary = {source: String(name || '粘贴文本').slice(0, 120), importedAt: Date.now(), rules};
  saveRuleLibrary();
  config.ruleMode = 'custom';
  persist();
  emit();
  return ruleLibrary;
}
function normalizeScale(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(Math.max(0.5, Math.min(2, number)) * 100) / 100 : 1;
}
function isPetExpanded() {
  return current.status === 'scanning' || current.status === 'error'
    || (current.status === 'result' && !!current.result?.level);
}
function changePetScale(value) {
  config.petScale = normalizeScale(value);
  resizePet(isPetExpanded());
  persist();
  emit();
  return config.petScale;
}
function setRoaming(enabled) {
  config.roaming = !!enabled;
  if (!config.roaming) cancelRoaming();
  else scheduleRoam(3000);
  persist();
  emit();
  return config.roaming;
}
function apiKey() {
  if (!config.apiKeyEncrypted || !safeStorage.isEncryptionAvailable()) return '';
  try { return safeStorage.decryptString(Buffer.from(config.apiKeyEncrypted, 'base64')); } catch { return ''; }
}
function publicConfig() {
  return {version: app.getVersion(), mode: config.mode, apiFormat: config.apiFormat, endpoint: config.endpoint, model: config.model,
    voiceEnabled: config.voiceEnabled, volume: config.volume, petScale: config.petScale,
    effectivePetScale: petWin && !petWin.isDestroyed() ? petWin.getContentBounds().width / (isPetExpanded() ? ALERT_SIZE.width : IDLE_SIZE.width) : config.petScale,
    roaming: config.roaming, chatter: config.chatter, theme: config.theme,
    ruleMode: config.ruleMode, customRuleCount: ruleLibrary.rules.length, customSource: ruleLibrary.source, skin: config.skin,
    recognitionEnabled: config.recognitionEnabled !== false,
    bridgeMessage: current.status === 'error' ? String(current.message || '') : '', hasApiKey: !!config.apiKeyEncrypted,
    pairingToken: config.pairingToken, bridgeUrl: 'http://127.0.0.1:' + PORT + '/api/risk/analyze', bridgeReady: !!server?.listening};
}
function emit() {
  const payload = statePayload();
  for (const win of [petWin, settingsWin]) if (win && !win.isDestroyed()) win.webContents.send('state', payload);
}
function emitPetVisibility() {
  const visible = !!petWin && !petWin.isDestroyed() && petWin.isVisible();
  for (const win of [petWin, settingsWin]) if (win && !win.isDestroyed()) win.webContents.send('pet-visibility', visible);
}
function setCurrent(next) {
  clearTimeout(scanGuard);
  scanGuard = null;
  if (next.status === 'scanning' || next.status === 'error') stopVoice();
  current = {...next, eventId: current.eventId + 1};
  currentSourceTab = next.sourceTab || null;
  const expanded = isPetExpanded();
  if (dragState) pendingResize = expanded;
  else if (petWin && !petWin.isDestroyed()) resizePet(expanded);
  emit();
  if (next.status === 'result' && next.result?.level && config.voiceEnabled) speakLevel(next.result.level);
  if (!isIdleStatus()) {
    cancelRoaming();
  } else if (!SMOKE) {
    scheduleRoam(6000);
  }
  // 兜底：扫描态最多停留 25 秒（识别本身 20 秒超时），任何异常都不能让桌宠永远卡在“正在识别”。
  if (next.status === 'scanning') {
    scanGuard = setTimeout(() => {
      scanGuard = null;
      if (current.status !== 'scanning') return;
      setCurrent({status: 'error', result: null, ticketLabel: current.ticketLabel,
        sourceMode: current.sourceMode, message: '识别超时，请重试。', sourceTab: currentSourceTab});
    }, 25000);
  }
}
function isRecognitionOn() {
  return config.recognitionEnabled !== false;
}
function toggleRecognition() {
  config.recognitionEnabled = !isRecognitionOn();
  persist();
  emit();
  // 关掉时把桌宠当前的风险提醒一起撤掉，否则气泡会一直停在上一单。
  if (!config.recognitionEnabled) clearCurrent();
}
function clearCurrent() {
  clearTimeout(scanGuard);
  scanGuard = null;
  stopVoice();
  cancelRoaming();
  if (currentSourceTab) epochs.set(currentSourceTab, epochOf(currentSourceTab) + 1);
  currentSourceTab = null;
  setCurrent({status: 'idle', result: null, ticketLabel: '', sourceMode: config.mode});
}
function stopVoice() {
  if (voiceProcess && !voiceProcess.killed) voiceProcess.kill();
  voiceProcess = null;
}
function speakLevel(level, sample = false, volumeOverride = null) {
  if (!config.voiceEnabled && !sample) return;
  const phrases = {
    1: '这张工单有一条需要留意的线索，我们一起核对一下吧。',
    2: '这张工单可能需要优先处理，我已经帮你标好了重点。',
    3: '这张工单风险较高，先按流程核实，我陪你一起看。'
  };
  const phrase = sample ? '你好，我会在接单时提醒你核实风险等级。' : phrases[level];
  if (!phrase) return;
  stopVoice();
  const volume = Math.round((volumeOverride == null ? config.volume : Math.max(0, Math.min(1, Number(volumeOverride) || 0))) * 100);
  const script = 'Add-Type -AssemblyName System.Speech; ' +
    '$s=New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
    '$vs=$s.GetInstalledVoices([cultureinfo]"zh-CN") | Where-Object {$_.VoiceInfo.Gender -eq "Female"}; ' +
    '$v=$vs | Where-Object {$_.VoiceInfo.Name -eq "Microsoft Yaoyao"} | Select-Object -First 1; ' +
    'if(-not $v){$v=$vs | Select-Object -First 1}; ' +
    'if($v){$s.SelectVoice($v.VoiceInfo.Name)}; ' +
    '$s.Rate=-1; $s.Volume=' + volume + '; $s.Speak("' + phrase + '"); $s.Dispose()';
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    {windowsHide: true, stdio: 'ignore'});
  voiceProcess = child;
  child.on('error', () => { if (voiceProcess === child) voiceProcess = null; });
  child.on('exit', () => { if (voiceProcess === child) voiceProcess = null; });
}
function resizePet(expanded) {
  const win = petWin;
  if (!win || win.isDestroyed()) return;
  const base = expanded ? ALERT_SIZE : IDLE_SIZE;
  const bounds = win.getContentBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const scale = Math.min(config.petScale, area.width / base.width, area.height / base.height);
  const next = {width: Math.round(base.width * scale), height: Math.round(base.height * scale)};
  if (bounds.width !== next.width || bounds.height !== next.height) {
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    const position = clampToArea(centerX - next.width / 2, centerY - next.height / 2, area, next);
    win.setContentBounds({...position, ...next}, false);
  }
  applyPetShape();
}
function petMotion(payload) {
  if (petWin && !petWin.isDestroyed()) petWin.webContents.send('pet-motion', payload);
}
function petBounds() {
  return petWin.getContentBounds();
}
function setPetBounds(bounds) {
  petWin.setContentBounds(bounds, false);
  applyPetShape();
}
function applyPetShape() {
  if (!petWin || petWin.isDestroyed() || typeof petWin.setShape !== 'function') return;
  try {
    const bounds = petWin.getContentBounds();
    if (isPetExpanded() || petHover) {
      petWin.setShape([{x: 0, y: 0, width: bounds.width, height: bounds.height}]);
      return;
    }
    const scale = bounds.width / IDLE_SIZE.width;
    const region = {x: 14, y: 44, width: 208, height: 230};
    petWin.setShape([{
      x: Math.round(region.x * scale),
      y: Math.round(region.y * scale),
      width: Math.round(region.width * scale),
      height: Math.round(region.height * scale)
    }]);
  } catch {}
}
function petArea() {
  return screen.getDisplayMatching(petBounds()).workArea;
}
function areaForPoint(x, y) {
  return screen.getDisplayNearestPoint({x, y}).workArea;
}
function confineBounds(bounds, area = screen.getDisplayMatching(bounds).workArea) {
  const size = {width: bounds.width, height: bounds.height};
  return {...clampToArea(bounds.x, bounds.y, area, size), ...size};
}
function confinePet() {
  if (!petWin || petWin.isDestroyed()) return false;
  const bounds = petBounds();
  const next = confineBounds(bounds);
  if (next.x === bounds.x && next.y === bounds.y) return false;
  setPetBounds(next);
  return true;
}
function scaledSize(expanded = false) {
  const base = expanded ? ALERT_SIZE : IDLE_SIZE;
  const area = screen.getPrimaryDisplay().workArea;
  const scale = Math.min(config.petScale, area.width / base.width, area.height / base.height);
  return {width: Math.round(base.width * scale), height: Math.round(base.height * scale)};
}
function isIdleStatus() {
  return current.status === 'idle' || (current.status === 'result' && !current.result?.level);
}
function canRoam() {
  if (!config.roaming) return false;
  if (SMOKE && !process.argv.includes('--smoke-roam') && !process.argv.includes('--smoke-skin')) return false;
  if (!petWin || petWin.isDestroyed() || !petWin.isVisible()) return false;
  if (petHover || dragState) return false;
  return isIdleStatus();
}
function stopWalking(notify = true) {
  if (roamInterval) { clearInterval(roamInterval); roamInterval = null; }
  roamState = null;
  if (notify) petMotion({walking: false});
}
function cancelRoaming() {
  stopWalking();
  clearTimeout(roamTimeout);
  roamTimeout = null;
}
function savePetPosition() {
  if (!petWin || petWin.isDestroyed()) return;
  confinePet();
  const bounds = petBounds();
  config.petX = bounds.x;
  config.petY = bounds.y;
  persist();
}
function rememberPosition() {
  clearTimeout(positionTimer);
  positionTimer = setTimeout(() => { positionTimer = null; savePetPosition(); }, 400);
}
function scheduleRoam(delay = 7000) {
  clearTimeout(roamTimeout);
  roamTimeout = null;
  if (!canRoam()) return;
  roamTimeout = setTimeout(() => { roamTimeout = null; beginWalk(); }, Math.max(1500, delay));
}
function beginWalk() {
  roamTimeout = null;
  if (roamState) return;
  if (!canRoam()) { scheduleRoam(6000); return; }  const bounds = petBounds();
  const plan = planWalk({x: bounds.x, area: petArea(), size: {width: bounds.width, height: bounds.height}});
  if (!plan) { scheduleRoam(9000); return; }
  const distance = Math.abs(plan.targetX - bounds.x);
  roamState = {fromX: bounds.x, toX: plan.targetX, y: bounds.y, startedAt: Date.now(),
    duration: Math.max(450, Math.round(distance / ROAM_SPEED * 1000))};
  petMotion({walking: true, direction: plan.direction});
  clearInterval(roamInterval);
  roamInterval = setInterval(() => {
    if (!roamState) return;
    if (!canRoam()) { stopWalking(); scheduleRoam(5000); return; }
    // 起步和停下时缓入缓出，避免突然启动、突然停住。
    const linear = Math.min(1, (Date.now() - roamState.startedAt) / roamState.duration);
    const progress = linear * linear * (3 - 2 * linear);
    const x = Math.round(roamState.fromX + (roamState.toX - roamState.fromX) * progress);
    const bounds = petBounds();
    const position = clampToArea(x, roamState.y, screen.getDisplayMatching(bounds).workArea, bounds);
    setPetBounds({...bounds, x: position.x, y: position.y});
    if (progress >= 1) {
      stopWalking();
      rememberPosition();
      scheduleRoam(7000 + Math.random() * 9000);
    }
  }, 16);
}
function startWalkNow() {
  petHover = false;
  cancelRoaming();
  beginWalk();
}
function resetPetPosition() {
  if (!petWin || petWin.isDestroyed()) return;
  cancelRoaming();
  const bounds = petBounds();
  const area = screen.getPrimaryDisplay().workArea;
  const size = {width: bounds.width, height: bounds.height};
  const position = clampToArea(area.x + area.width - size.width - MARGIN, area.y + area.height - size.height - MARGIN, area, size);
  setPetBounds({...position, ...size});
  savePetPosition();
}
function makeWindow(page, options) {
  const win = new BrowserWindow({...options, webPreferences: {preload: join(here, 'preload.cjs'),
    contextIsolation: true, nodeIntegration: false, sandbox: true}});
  const html = join(root, 'dist-renderer', page);
  if (!existsSync(html)) throw new Error(`渲染层未构建：${html}`);
  win.loadFile(html);
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.once('did-finish-load', emit);
  return win;
}
function createPet() {
  const area = screen.getPrimaryDisplay().workArea;
  const size = scaledSize(false);
  let x = area.x + area.width - size.width - MARGIN;
  let y = area.y + area.height - size.height - MARGIN;
  if (config.petX !== null && config.petY !== null) {
    const display = screen.getDisplayNearestPoint({x: config.petX, y: config.petY});
    if (positionVisible(config.petX, config.petY, display.workArea, size)) {
      const position = clampToArea(config.petX, config.petY, display.workArea, size);
      x = position.x;
      y = position.y;
    }
  }
  petWin = makeWindow('pet.html', {width: size.width, height: size.height,
    x, y,
    frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, resizable: false,
    maximizable: false, minimizable: false, hasShadow: false, backgroundColor: '#00000000', show: true});
  petWin.on('close', event => { if (!app.isQuitting) { event.preventDefault(); petWin.hide(); } });
  petWin.on('show', () => { emitPetVisibility(); scheduleRoam(4000); });
  petWin.on('hide', () => { emitPetVisibility(); cancelRoaming(); });
  petWin.webContents.once('did-finish-load', () => {
    // 连接服务如果在页面加载完成前就失败了，桌宠此时已处于“识别未完成”的提醒状态。
    // 这里必须按当前状态定窗口大小；一律按待机尺寸会把窗口缩小，裁掉角色下半身和气泡。
    resizePet(isPetExpanded());
    if (!SMOKE) scheduleRoam(6000);
  });
}
function openSettings(view = 'overview') {
  const target = SETTINGS_VIEWS.has(view) ? view : 'overview';
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    settingsWin.webContents.send('navigate', target);
    return;
  }
  pendingSettingsView = target;
  settingsWin = makeWindow('settings.html', {width: 900, height: 700, minWidth: 700, minHeight: 580,
    title: '工单风险桌宠 · 设置', backgroundColor: '#f5f7f8', show: false});
  settingsWin.once('ready-to-show', () => {
    if (!settingsWin || settingsWin.isDestroyed()) return;
    settingsWin.show();
    settingsWin.focus();
  });
  settingsWin.on('closed', () => { settingsWin = null; });
  settingsWin.webContents.on('did-fail-load', (_event, code, description) => {
    startupLog(`settings-load-failed ${code} ${description}`);
    if (code !== -3) setTimeout(() => { if (settingsWin && !settingsWin.isDestroyed()) settingsWin.reload(); }, 400);
  });
  settingsWin.webContents.on('render-process-gone', (_event, details) => {
    startupLog('settings-renderer-gone ' + (details?.reason || ''));
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.reload();
  });
  settingsWin.webContents.once('did-finish-load', () => {
    if (!pendingSettingsView) return;
    settingsWin?.webContents.send('navigate', pendingSettingsView);
    pendingSettingsView = null;
  });
}
function showPet() {
  if (!petWin || petWin.isDestroyed()) return;
  petWin.show();
  petWin.focus();
}
function openPetMenu() {
  if (!petWin || petWin.isDestroyed()) return;
  const care = action => () => { performCare(action); emit(); };
  const menu = Menu.buildFromTemplate([
    {label: isRecognitionOn() ? '关闭自动识别' : '开启自动识别', click: toggleRecognition},
    {type: 'separator'},
    {label: '清除当前提醒', enabled: !isIdleStatus(), click: clearCurrent},
    {label: '查看工单详情', click: () => openSettings('overview')},
    {type: 'separator'},
    {label: '摸摸头', click: care('pet')},
    {label: '投喂', click: care('feed')},
    {label: '陪它玩', click: care('play')},
    {type: 'separator'},
    {label: `桌宠大小 ${Math.round(config.petScale * 100)}%`, enabled: false},
    {label: '放大一点', click: () => changePetScale(config.petScale + 0.1)},
    {label: '缩小一点', click: () => changePetScale(config.petScale - 0.1)},
    {label: '恢复 100%', click: () => changePetScale(1)},
    {type: 'separator'},
    {label: '让它走走', enabled: config.roaming && isIdleStatus() && !dragState, click: startWalkNow},
    {label: config.roaming ? '固定在当前位置' : '允许自由走动', click: () => setRoaming(!config.roaming)},
    {label: '回到右下角', click: resetPetPosition},
    {type: 'separator'},
    {label: '养成陪伴', click: () => openSettings('growth')},
    {label: '设置', click: () => openSettings('settings')},
    {type: 'separator'},
    {label: '隐藏桌宠', click: () => petWin.hide()},
    {label: '退出', click: () => { app.isQuitting = true; app.quit(); }}
  ]);
  menu.popup({window: petWin});
}
function createTray() {
  try {
    const source = nativeImage.createFromPath(join(root, 'assets', 'ui', 'tray-icon.png'));
    const icon = source.isEmpty() ? nativeImage.createEmpty() : source.resize({width: 32, height: 32});
    tray = new Tray(icon);
    tray.setToolTip('工单风险桌宠');
    tray.setContextMenu(Menu.buildFromTemplate([
      {label: '显示桌宠', click: showPet},
      {label: '清除当前提醒', click: clearCurrent},
      {label: '养成与照顾', click: () => openSettings('growth')},
      {label: '回到右下角', click: resetPetPosition},
      {label: '设置与接入', click: () => openSettings('settings')},
      {type: 'separator'},
      {label: '退出', click: () => { app.isQuitting = true; app.quit(); }}
    ]));
    tray.on('double-click', showPet);
  } catch (error) {
    console.error('托盘创建失败，桌宠仍可从窗口打开设置：', error);
    tray = null;
  }
}
function json(res, code, body) {
  if (res.destroyed || res.headersSent) return;
  const wire = JSON.stringify(body);
  res.writeHead(code, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(wire)});
  res.end(wire);
}
function authorized(req) {
  const candidate = req.headers.authorization?.replace(/^Bearer\s+/i, '') || '';
  const a = Buffer.from(candidate); const b = Buffer.from(config.pairingToken);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function bodyOf(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) throw new Error('请求必须是 JSON。');
  let size = 0; const parts = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 150000) throw new Error('请求正文过大。');
    parts.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); }
  catch { throw new Error('请求 JSON 无效。'); }
}
function sourceOf(ticket) {
  const tab = Number.isSafeInteger(ticket?.tabId) ? String(ticket.tabId) : 'manual';
  const generation = Number.isSafeInteger(ticket?.generation) ? ticket.generation : Date.now();
  const label = typeof ticket?.identity === 'string' ? ticket.identity.slice(0, 120) : '当前工单';
  return {tab, generation, label};
}
async function classify(text, controller) {
  if (config.mode === 'local') {
    if (config.ruleMode === 'custom' && ruleLibrary.rules.length) return customAnalyze(text, ruleLibrary.rules);
    return localAnalyze(text, catalog.riskRules);
  }
  return analyzeAPI(text, {...config, apiKey: apiKey()}, {riskRules: activeRules()}, controller.signal);
}
async function handleAnalyze(req, res) {
  const payload = await bodyOf(req);
  const ticket = payload?.ticket || {};
  // 自动识别关闭时只放行手动检查；已经在路上的自动请求直接丢弃（不落状态、不弹气泡）。
  if (!isRecognitionOn() && String(ticket.identity || '') !== '手动检查') {
    res.writeHead(204);
    res.end();
    return;
  }
  const text = prepareText(ticket.text);
  const source = sourceOf(ticket);
  if (source.generation < (latest.get(source.tab) || -1)) { json(res, 409, {error: '旧工单请求已作废。'}); return; }
  latest.set(source.tab, source.generation);
  const epoch = epochOf(source.tab);
  setCurrent({status: 'scanning', result: null, ticketLabel: source.label, sourceMode: config.mode, sourceTab: source.tab});
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });
  try {
    const result = await classify(text, controller);
    if (source.generation !== latest.get(source.tab) || controller.signal.aborted || epochOf(source.tab) !== epoch) {
      json(res, 409, {error: '工单已切换，本次结果作废。'}); return;
    }
    noteWork();
    setCurrent({status: 'result', result, ticketLabel: source.label, sourceMode: config.mode, sourceTab: source.tab});
    json(res, 200, result);
  } catch (error) {
    const aborted = controller.signal.aborted;
    const message = aborted ? '识别已超时，请重试。' : (error.message || '识别失败，请重试。');
    // 客户端已经断开（关标签页、插件超时）时也要落到错误态，否则桌宠永远停在“正在识别”。
    if (source.generation === latest.get(source.tab) && epochOf(source.tab) === epoch)
      setCurrent({status: 'error', result: null, ticketLabel: source.label, sourceMode: config.mode,
        message, sourceTab: source.tab});
    if (!res.destroyed) json(res, aborted ? 504 : 500, {error: message});
  } finally { clearTimeout(timeout); }
}
async function handleClear(req, res) {
  const ticket = await bodyOf(req);
  const source = sourceOf(ticket);
  if (source.generation >= (latest.get(source.tab) || -1)) {
    latest.set(source.tab, source.generation);
    // 作废这张工单的在途结果，避免清掉之后又被旧响应重新弹出来。
    epochs.set(source.tab, epochOf(source.tab) + 1);
    // 只清自己那张工单的提醒，别把另一个标签页正在显示的提醒顺手清掉。
    if (!currentSourceTab || currentSourceTab === source.tab) clearCurrent();
  }
  json(res, 200, {ok: true});
}
function closeQuietly(target) {
  if (!target) return;
  try { target.removeAllListeners(); target.close(() => {}); } catch {}
}
function startBridge(attempt = 0) {
  if (server?.listening || bridgeBusy) return;
  bridgeBusy = true;
  closeQuietly(server);
  server = null;
  const instance = createServer(async (req, res) => {
    const host = String(req.headers.host || '').toLowerCase();
    if (host && host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) {
      json(res, 403, {error: 'Host 不被允许。'}); return;
    }
    if (/^https?:\/\//i.test(String(req.headers.origin || ''))) {
      json(res, 403, {error: '来源不被允许。'}); return;
    }
    if (req.method === 'GET' && req.url === '/api/pair') {
      const origin = String(req.headers.origin || '');
      if (origin && !/^(chrome|moz)-extension:\/\//i.test(origin)) { json(res, 403, {error: '来源不被允许。'}); return; }
      json(res, 200, {token: config.pairingToken, version: app.getVersion()}); return;
    }
    if (req.url === '/api/recognition') {
      if (!authorized(req)) { json(res, 401, {error: '配对码无效。'}); return; }
      if (req.method === 'GET') { json(res, 200, {enabled: isRecognitionOn()}); return; }
      if (req.method === 'POST') {
        try {
          const body = await bodyOf(req);
          config.recognitionEnabled = body.enabled !== false;
          persist();
          emit();
          json(res, 200, {enabled: isRecognitionOn()});
        } catch (error) { json(res, 400, {error: error.message || '请求无效。'}); }
        return;
      }
    }
    if (req.method === 'POST' && req.url === '/api/clear-current') {
      if (!authorized(req)) { json(res, 401, {error: '配对码无效。'}); return; }
      clearCurrent();
      json(res, 200, {cleared: true});
      return;
    }
    if (req.method !== 'POST' || !['/api/risk/analyze', '/api/risk/clear'].includes(req.url)) {
      json(res, 404, {error: '未找到接口。'}); return;
    }
    if (!authorized(req)) { json(res, 401, {error: '配对码无效。'}); return; }
    try {
      if (req.url === '/api/risk/clear') await handleClear(req, res);
      else await handleAnalyze(req, res);
    } catch (error) { json(res, 400, {error: error.message || '请求无效。'}); }
  });
  server = instance;
  const fail = (message, retryable) => {
    bridgeBusy = false;
    if (server === instance) { closeQuietly(instance); server = null; }
    // 同样的错误只刷一次状态，避免端口一直被占时每 15 秒把桌宠打回错误态。
    if (current.status !== 'error' || current.message !== message) {
      setCurrent({status: 'error', result: null, ticketLabel: '', sourceMode: config.mode, message});
    }
    if (retryable && attempt < 5) {
      clearTimeout(bridgeRetryTimer);
      bridgeRetryTimer = setTimeout(() => startBridge(attempt + 1), 1500 * (attempt + 1));
    }
  };
  instance.once('error', error => {
    const busy = error.code === 'EADDRINUSE';
    fail(busy ? `本机端口 ${PORT} 被占用，正在自动重试…` : '桌宠连接服务启动失败：' + error.message, busy);
  });
  try {
    instance.listen(PORT, '127.0.0.1', () => {
      bridgeBusy = false;
      if (current.status === 'error' && String(current.message || '').includes('端口')) {
        setCurrent({status: 'idle', result: null, ticketLabel: '', sourceMode: config.mode});
      } else {
        emit();
      }
    });
  } catch (error) {
    // 端口号非法（如 70000）时 listen 会同步抛错：不能把 bridgeBusy 卡死，也不能让整个应用退出。
    fail('桌宠连接服务启动失败：' + (error.message || error), false);
  }
}
function startBridgeHealth() {
  clearInterval(bridgeHealthTimer);
  bridgeHealthTimer = setInterval(() => {
    // 健康检查每轮只试一次；失败就等下一轮，不在 15 秒里连环重试。
    if (!server?.listening) startBridge(5);
  }, 15000);
}
function validSender(event) {
  return [petWin?.webContents.id, settingsWin?.webContents.id].includes(event.sender.id)
    && event.sender.getURL().startsWith('file://');
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!validSender(event)) throw new Error('界面来源无效。');
    return fn(...args);
  });
}
function registerIpc() {
  handle('get-state', () => statePayload());
  handle('open-settings', view => { openSettings(view); return true; });
  handle('show-pet', () => { showPet(); return true; });
  handle('hide-pet', () => { if (petWin && !petWin.isDestroyed()) petWin.hide(); return true; });
  handle('clear-current', () => { clearCurrent(); return true; });
  handle('is-pet-visible', () => !!petWin && !petWin.isDestroyed() && petWin.isVisible());
  handle('copy-pairing', () => { clipboard.writeText(config.pairingToken); return true; });
  handle('care', action => {
    if (!Object.hasOwn(ACTIONS, action)) throw new Error('无效的互动。');
    cancelRoaming();
    const result = performCare(action);
    emit();
    return result;
  });
  handle('pet-hover', hovering => {
    petHover = !!hovering;
    applyPetShape();
    if (petHover) cancelRoaming();
    else scheduleRoam(4000);
    return true;
  });
  handle('drag-start', point => {
    const screenX = Number(point?.screenX);
    const screenY = Number(point?.screenY);
    if (!Number.isFinite(screenX) || !Number.isFinite(screenY)) throw new Error('拖动位置无效。');
    cancelRoaming();
    const bounds = petBounds();
    const cursor = screen.getCursorScreenPoint();
    dragState = {cursorX: cursor.x, cursorY: cursor.y, baseX: bounds.x, baseY: bounds.y};
    return {x: bounds.x, y: bounds.y};
  });
  handle('drag-move', delta => {
    if (!dragState || !petWin || petWin.isDestroyed()) return null;
    let dx = Number(delta?.dx);
    let dy = Number(delta?.dy);
    let pointer;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      pointer = screen.getCursorScreenPoint();
      dx = pointer.x - dragState.cursorX;
      dy = pointer.y - dragState.cursorY;
    } else {
      pointer = {x: dragState.cursorX + dx, y: dragState.cursorY + dy};
    }
    const targetX = dragState.baseX + dx;
    const targetY = dragState.baseY + dy;
    const bounds = petBounds();
    const position = clampToArea(targetX, targetY, areaForPoint(pointer.x, pointer.y), bounds);
    setPetBounds({...bounds, x: position.x, y: position.y});
    return position;
  });
  handle('drag-end', () => {
    dragState = null;
    if (pendingResize !== null) {
      const expanded = pendingResize;
      pendingResize = null;
      resizePet(expanded);
    }
    rememberPosition();
    scheduleRoam(5000);
    return true;
  });
  handle('pet-menu', () => { openPetMenu(); return true; });
  handle('set-theme', theme => {
    if (!['day', 'night'].includes(theme)) throw new Error('无效的主题。');
    config.theme = theme;
    persist();
    emit();
    return theme;
  });
  handle('get-rule-library', () => ({...ruleLibrary, mode: config.ruleMode, builtinCount: catalog.riskRules.length}));
  handle('pick-rules-file', async () => {
    const result = await dialog.showOpenDialog(settingsWin || petWin, {
      title: '选择规则文档',
      properties: ['openFile'],
      filters: [{name: '规则文档', extensions: ['txt', 'md', 'csv', 'json', 'docx']}]
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    const buffer = readFileSync(filePath);
    const text = filePath.toLowerCase().endsWith('.docx') ? docxToText(buffer) : buffer.toString('utf8');
    const library = applyRuleDocument(text, basename(filePath));
    return {...library, mode: config.ruleMode, builtinCount: catalog.riskRules.length};
  });
  handle('import-rules-text', text => {
    const library = applyRuleDocument(String(text || ''), '粘贴文本');
    return {...library, mode: config.ruleMode, builtinCount: catalog.riskRules.length};
  });
  handle('set-rule-mode', mode => {
    if (!['builtin', 'custom'].includes(mode)) throw new Error('无效的规则模式。');
    if (mode === 'custom' && !ruleLibrary.rules.length) throw new Error('请先导入一份规则文档。');
    config.ruleMode = mode;
    persist();
    emit();
    return mode;
  });
  handle('clear-rule-library', () => {
    ruleLibrary = {source: '', importedAt: 0, rules: []};
    try { if (existsSync(ruleFile())) writeFileSync(ruleFile(), JSON.stringify(ruleLibrary), 'utf8'); } catch {}
    config.ruleMode = 'builtin';
    persist();
    emit();
    return true;
  });
  handle('open-keyword-extension', async () => {
    const target = app.isPackaged
      ? join(process.resourcesPath, 'keyword-extension')
      : join(root, 'keyword-extension');
    const error = await shell.openPath(target);
    if (error) throw new Error('无法打开插件目录：' + error);
    return true;
  });
  handle('retry-bridge', () => {
    if (!server?.listening) startBridge(0);
    return publicConfig();
  });
  handle('open-browser-extension', async () => {
    const target = app.isPackaged
      ? join(process.resourcesPath, 'browser-extension')
      : join(root, 'browser-extension');
    const error = await shell.openPath(target);
    if (error) throw new Error('无法打开工单插件目录：' + error);
    return true;
  });
  handle('set-skin', skin => {
    if (!['golden', 'keyword'].includes(skin)) throw new Error('无效的皮肤。');
    config.skin = skin;
    persist();
    emit();
    return skin;
  });
  handle('roam-now', () => { startWalkNow(); return true; });
  handle('set-roaming', enabled => setRoaming(enabled));
  handle('rename-pet', name => renamePet(name));
  handle('save-settings', values => {
    if (!values || !['local', 'api'].includes(values.mode)) throw new Error('识别模式无效。');
    if (!['custom', 'openai'].includes(values.apiFormat)) throw new Error('接口格式无效。');
    if (values.mode === 'api') {
      endpointURL(values.endpoint);
      if (values.apiFormat === 'openai' && !String(values.model || '').trim()) throw new Error('请输入模型名称。');
    }
    const next = {...config};
    next.mode = values.mode;
    next.apiFormat = values.apiFormat;
    next.endpoint = String(values.endpoint || '').trim().slice(0, 2000);
    next.model = String(values.model || '').trim().slice(0, 200);
    next.voiceEnabled = !!values.voiceEnabled;
    next.volume = normalizeVolume(values.volume);
    next.petScale = normalizeScale(values.petScale);
    if (values.skin === 'keyword' || values.skin === 'golden') next.skin = values.skin;
    if (typeof values.roaming === 'boolean') next.roaming = values.roaming;
    if (typeof values.chatter === 'boolean') next.chatter = values.chatter;
    if (values.clearApiKey) next.apiKeyEncrypted = '';
    else if (values.apiKey) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('系统加密存储不可用，暂不能保存 API Key。');
      next.apiKeyEncrypted = safeStorage.encryptString(String(values.apiKey)).toString('base64');
    }
    persist(next);
    if (!config.voiceEnabled) stopVoice();
    resizePet(isPetExpanded());
    if (!config.roaming) cancelRoaming();
    else scheduleRoam(3000);
    emit(); return publicConfig();
  });
  handle('set-pet-scale', value => {
    config.petScale = normalizeScale(value);
    resizePet(isPetExpanded());
    persist(); emit(); return config.petScale;
  });
  handle('adjust-pet-scale', delta => {
    config.petScale = normalizeScale(config.petScale + (Number(delta) > 0 ? 0.1 : -0.1));
    resizePet(isPetExpanded());
    persist(); emit(); return config.petScale;
  });
  handle('set-voice', enabled => { config.voiceEnabled = !!enabled; if (!enabled) stopVoice(); persist(); emit(); return config.voiceEnabled; });
  handle('test-voice', volume => { speakLevel(null, true, volume); return true; });
  handle('analyze-manual', async text => {
    const clean = prepareText(text);
    const source = {tab: 'manual', generation: Date.now(), label: '手动检查'};
    latest.set(source.tab, source.generation);
    // 打断上一次手动检查前先推进纪元，避免被中断的那次把状态改成“识别异常”。
    if (manualController) {
      epochs.set(source.tab, epochOf(source.tab) + 1);
      manualController.abort();
    }
    const controller = new AbortController();
    manualController = controller;
    const epoch = epochOf(source.tab);
    setCurrent({status: 'scanning', result: null, ticketLabel: source.label,
      sourceMode: config.mode, sourceTab: source.tab});
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const result = await classify(clean, controller);
      if (source.generation === latest.get(source.tab) && !controller.signal.aborted && epochOf(source.tab) === epoch) {
        noteWork();
        setCurrent({status: 'result', result, ticketLabel: source.label, sourceMode: config.mode, sourceTab: source.tab});
      }
      return result;
    } catch (error) {
      const aborted = controller.signal.aborted;
      const message = aborted ? '识别已超时，请重试。' : (error.message || '识别失败，请重试。');
      if (source.generation === latest.get(source.tab) && epochOf(source.tab) === epoch) {
        setCurrent({status: 'error', result: null, ticketLabel: source.label,
          sourceMode: config.mode, message, sourceTab: source.tab});
      }
      throw new Error(message);
    } finally {
      clearTimeout(timer);
      if (manualController === controller) manualController = null;
    }
  });
}

function seedDemoPet() {
  const now = Date.now();
  pet = {
    ...defaultState(now),
    name: '小金', level: 6, xp: 35, bond: 42,
    hunger: 86, mood: 74, energy: 63,
    careCount: 26, workCount: 19, feedCount: 9, petCount: 12, playCount: 5,
    streak: 3, lastCareDay: dayKey(now),
    createdAt: now - 12 * 86400000, updatedAt: now,
    daily: {day: dayKey(now), care: 4, work: 5, xp: 68},
    achievements: {
      first: now - 12 * 86400000,
      feed5: now - 5 * 86400000,
      level5: now - 2 * 86400000,
      streak3: now - 86400000,
      work10: now - 3 * 86400000
    },
    cooldowns: {},
    log: [
      {at: now - 4 * 60000, action: 'feed', text: '吃掉一份小饼干，饱食度 +18。'},
      {at: now - 26 * 60000, action: 'pet', text: '被摸了摸头，心情 +7。'},
      {at: now - 95 * 60000, action: 'play', text: '一起玩了会儿小游戏，心情 +12，精力 -14。'},
      {at: now - 26 * 3600000, action: 'feed', text: '吃掉一份小饼干，饱食度 +18。'}
    ]
  };
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
startupLog('boot packaged=' + app.isPackaged + ' argv=' + process.argv.join(' '));
if (!app.requestSingleInstanceLock()) {
  startupLog('single-instance-lock-failed');
  app.quit();
} else {
  startupLog('single-instance-lock-ok');
  app.on('second-instance', showPet);
  app.whenReady().then(() => {
    startupLog('ready');
    app.setAppUserModelId('com.riskpet.desktop');
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    loadConfig();
    startupLog('config loaded');
    loadPetState();
    loadRuleLibrary();
    startupLog('states loaded');
    if (SMOKE) {
      config.voiceEnabled = false;
      config.roaming = true;
      seedDemoPet();
    }
    if (process.argv.includes('--smoke-size')) config.petScale = 1.6;
    registerIpc();
    createPet();
    const keepVisible = () => { if (confinePet()) savePetPosition(); };
    screen.on('display-metrics-changed', keepVisible);
    screen.on('display-added', keepVisible);
    screen.on('display-removed', keepVisible);
    startupLog('pet created');
    createTray();
    startBridge();
    startBridgeHealth();
    startupLog('bridge started');
    if (process.argv.includes('--smoke-bridge')) {
      petWin.webContents.once('did-finish-load', async () => {
        let mock;
        try {
          const base = `http://127.0.0.1:${PORT}`;
          const headers = {'Content-Type':'application/json', Authorization:'Bearer '+config.pairingToken};
          const send = (route, body, customHeaders=headers) => fetch(base+route,{method:'POST',headers:customHeaders,body:JSON.stringify(body)});
          const pair = await fetch(base+'/api/pair');
          const unauthorized = await send('/api/risk/analyze',{ticket:{text:'我要向12315投诉。'}},{'Content-Type':'application/json'});
          const origin = await fetch(base+'/api/pair',{headers:{Origin:'https://example.test'}});
          const ticket = {text:'我要向12315投诉。',tabId:42,generation:100,identity:'演示工单'};
          const analyzed = await send('/api/risk/analyze',{ticket}); const result=await analyzed.json();
          const stale = await send('/api/risk/analyze',{ticket:{...ticket,generation:99}});
          await send('/api/risk/clear',{...ticket,generation:101});
          const cleared = current.status === 'idle';
          await send('/api/recognition',{enabled:false});
          const disabled = await send('/api/risk/analyze',{ticket:{...ticket,generation:102}});
          await send('/api/recognition',{enabled:true});
          mock=createServer((_req,res)=>{res.writeHead(500);res.end('mock failure');});
          await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));
          config.mode='api';config.endpoint=`http://127.0.0.1:${mock.address().port}/analyze`;config.apiFormat='custom';
          const errorResponse=await send('/api/risk/analyze',{ticket:{...ticket,generation:103}});
          const apiError = current.status === 'error' && current.message.includes('500');
          const checks={pair:pair.status,unauthorized:unauthorized.status,origin:origin.status,analyze:analyzed.status,level:result.level,stale:stale.status,cleared,disabled:disabled.status,apiStatus:errorResponse.status,apiError};
          console.log('SMOKE_BRIDGE',JSON.stringify(checks));
          if(pair.status!==200||unauthorized.status!==401||origin.status!==403||analyzed.status!==200||!result.level||stale.status!==409||!cleared||disabled.status!==204||!apiError) process.exitCode=1;
        } catch(error) {console.error('SMOKE_BRIDGE_ERROR',error);process.exitCode=1;}
        finally { mock?.close(); app.isQuitting=true; app.exit(process.exitCode || 0); }
      });
    }
    if (process.argv.includes('--smoke-ui')) {
      petWin.webContents.once('did-finish-load', () => {
        openSettings('overview');
        settingsWin.webContents.once('did-finish-load', async () => {
          const win = settingsWin;
          const results = [];
          win.webContents.on('console-message', (_event, details) => { if (details.level === 'error') console.log('UI_ERROR', details.message); });
          await new Promise(resolve => setTimeout(resolve, 500));
          for (const width of [900, 700]) {
            win.setContentSize(width, 650);
            for (const view of ['overview', 'growth', 'rules', 'connect', 'settings']) {
              await win.webContents.executeJavaScript(`document.querySelector('[data-view="${view}"]').click()`);
              await new Promise(resolve => setTimeout(resolve, 400));
              const metrics = await win.webContents.executeJavaScript(`(() => {
                const workspace = document.querySelector('.workspace'); workspace.scrollTop = 0;
                return {view:'${view}', width:innerWidth, overflow:workspace.scrollWidth > workspace.clientWidth + 1,
                  brokenImages:[...document.images].filter(x => x.getBoundingClientRect().width && (!x.complete || !x.naturalWidth)).map(x=>x.src),
                  bootError:document.getElementById('boot-error')?.textContent || ''};
              })()`);
              results.push(metrics);
              const shot = await win.webContents.capturePage();
              writeFileSync(join(shotsRoot, `ui-${width}-${view}.png`), shot.toPNG());
            }
          }
          await win.webContents.executeJavaScript(`document.querySelector('[data-view="growth"]').click(); document.getElementById('rename-pet').click()`);
          await new Promise(resolve => setTimeout(resolve, 80));
          const renameFocused = await win.webContents.executeJavaScript("document.activeElement.id === 'rename-input'");
          await win.webContents.executeJavaScript("document.getElementById('rename-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
          await win.webContents.executeJavaScript(`window.riskPet.setSkin('keyword')`);
          await new Promise(resolve => setTimeout(resolve, 100));
          const growthSkin = await win.webContents.executeJavaScript("document.querySelector('.hero-orbit img').getAttribute('src')");
          await win.webContents.executeJavaScript(`document.querySelector('[data-view="settings"]').click(); document.getElementById('endpoint').value='https://draft.example/api'; document.getElementById('endpoint').dispatchEvent(new Event('input',{bubbles:true})); window.riskPet.setTheme('night')`);
          await new Promise(resolve => setTimeout(resolve, 500));
          const draftPreserved = await win.webContents.executeJavaScript("document.getElementById('endpoint').value === 'https://draft.example/api'");
          win.webContents.setZoomFactor(1.25);
          await new Promise(resolve => setTimeout(resolve, 400));
          const zoomOverflow = await win.webContents.executeJavaScript("document.querySelector('.workspace').scrollWidth > document.querySelector('.workspace').clientWidth + 1");
          writeFileSync(join(shotsRoot, 'ui-settings-night-125.png'), (await win.webContents.capturePage()).toPNG());
          console.log('UI_BEHAVIOR', JSON.stringify({renameFocused,growthSkin,draftPreserved,zoomOverflow}));
          console.log('UI_AUDIT', JSON.stringify(results));
          app.isQuitting = true; app.quit();
        });
      });
    }
    setInterval(savePetState, 5 * 60 * 1000);
    const wantsPetShot = process.argv.includes('--smoke') || process.argv.includes('--smoke-alert') || process.argv.includes('--smoke-tier3') || process.argv.includes('--smoke-size');
    if (wantsPetShot) {
      petWin.webContents.once('did-finish-load', async () => {
        if (process.argv.includes('--smoke-tier3'))
          setCurrent({status: 'result', sourceMode: 'local', ticketLabel: '演示工单',
            result: localAnalyze('我已经在楼顶，想结束生命。', catalog.riskRules)});
        else if (process.argv.includes('--smoke-alert') || process.argv.includes('--smoke-size'))
          setCurrent({status: 'result', sourceMode: 'local', ticketLabel: '演示工单',
            result: localAnalyze('不处理我就去Twitter曝光你们。', catalog.riskRules)});
        setTimeout(async () => {
          const file = process.argv.includes('--smoke-size') ? 'smoke-pet-large.png' : process.argv.includes('--smoke-tier3') ? 'smoke-pet-tier3.png' : process.argv.includes('--smoke-alert') ? 'smoke-pet-alert.png' : 'smoke-pet.png';
          const image = await petWin.webContents.capturePage();
          writeFileSync(join(shotsRoot, file), image.toPNG());
          app.isQuitting = true;
          app.quit();
        }, process.argv.includes('--smoke-tier3') ? 400 : 900);
      });
    }
    if (process.argv.includes('--smoke-growth')) {
      petWin.webContents.once('did-finish-load', () => {
        openSettings('growth');
        const win = settingsWin;
        win.webContents.once('did-finish-load', async () => {
          await new Promise(resolve => setTimeout(resolve, 1400));
          const image = await win.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-growth.png'), image.toPNG());
          await win.webContents.executeJavaScript("document.querySelector('.workspace').scrollTop = document.querySelector('.workspace').scrollHeight");
          await new Promise(resolve => setTimeout(resolve, 400));
          const bottom = await win.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-growth-bottom.png'), bottom.toPNG());
          const careCheck = await win.webContents.executeJavaScript(`(async () => {
            document.querySelector('.care[data-care="feed"]').click();
            await new Promise(resolve => setTimeout(resolve, 600));
            return {
              cooldown: document.getElementById('care-cd-feed').textContent,
              xp: document.getElementById('growth-xp-text').textContent,
              hunger: document.getElementById('stat-hunger').textContent,
              notice: document.getElementById('notice').textContent
            };
          })()`);
          console.log('SMOKE_GROWTH_CARE', JSON.stringify(careCheck));
          await win.webContents.executeJavaScript("document.querySelector('.workspace').scrollTop = 0");
          await new Promise(resolve => setTimeout(resolve, 300));
          const active = await win.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-growth-active.png'), active.toPNG());
          const renamed = await win.webContents.executeJavaScript(`(async () => {
            document.getElementById('rename-pet').click();
            const input = document.getElementById('rename-input');
            input.value = '阿金';
            input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
            await new Promise(resolve => setTimeout(resolve, 400));
            return document.getElementById('growth-name').textContent;
          })()`);
          console.log('SMOKE_RENAME', JSON.stringify(renamed));
          await win.webContents.executeJavaScript("document.querySelector('.nav-item[data-view=\"settings\"]').click()");
          await win.webContents.executeJavaScript("document.getElementById('roaming-enabled').scrollIntoView({block: 'center'})");
          await new Promise(resolve => setTimeout(resolve, 300));
          const settingsShot = await win.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-settings.png'), settingsShot.toPNG());
          await win.webContents.executeJavaScript("document.querySelector('[data-theme-choice=\"night\"]').click()");
          await new Promise(resolve => setTimeout(resolve, 400));
          const nightShot = await win.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-settings-night.png'), nightShot.toPNG());
          app.isQuitting = true;
          app.quit();
        });
      });
    }
    if (process.argv.includes('--smoke-care')) {
      petWin.webContents.once('did-finish-load', async () => {
        petWin.webContents.sendInputEvent({type: 'mouseMove', x: 22, y: 226});
        setTimeout(async () => {
          const clicked = await petWin.webContents.executeJavaScript("(() => { const button = document.querySelector('.care-action[data-care=\"pet\"]'); if (!button) return 'missing'; if (button.disabled) return 'disabled'; button.click(); return 'clicked'; })()");
          console.log('SMOKE_CLICK', clicked);
          await new Promise(resolve => setTimeout(resolve, 700));
          const debug = await petWin.webContents.executeJavaScript("({toast: !document.getElementById('care-toast').hidden, text: document.getElementById('care-toast-text').textContent, scene: document.getElementById('scene').className, hearts: document.querySelectorAll('.heart-bit').length})");
          console.log('SMOKE_DOM', JSON.stringify(debug));
          const image = await petWin.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-pet-care.png'), image.toPNG());
          app.isQuitting = true;
          app.quit();
        }, 600);
      });
    }
    if (process.argv.includes('--smoke-roam')) {
      petWin.webContents.once('did-finish-load', async () => {
        const originalSkin = config.skin;
        await petWin.webContents.executeJavaScript("window.riskPet.setSkin('golden')");
        await new Promise(resolve => setTimeout(resolve, 900));
        const before = petWin.getBounds();
        startWalkNow();
        await new Promise(resolve => setTimeout(resolve, 500));
        const frameA = await petWin.webContents.executeJavaScript("document.querySelector('#avatar img.is-active').src");
        await new Promise(resolve => setTimeout(resolve, 140));
        const frameB = await petWin.webContents.executeJavaScript("document.querySelector('#avatar img.is-active').src");
        await new Promise(resolve => setTimeout(resolve, 210));
        const mid = petWin.getBounds();
        const walking = await petWin.webContents.executeJavaScript("document.getElementById('scene').classList.contains('walking')");
        console.log('SMOKE_FRAMES', JSON.stringify({a: frameA.split('/').pop(), b: frameB.split('/').pop()}));
        const image = await petWin.webContents.capturePage();
        writeFileSync(join(shotsRoot, 'smoke-pet-walk.png'), image.toPNG());
        console.log('SMOKE_ROAM', JSON.stringify({beforeX: before.x, midX: mid.x, moved: before.x !== mid.x, walking}));
        if (originalSkin !== 'golden') await petWin.webContents.executeJavaScript(`window.riskPet.setSkin('${originalSkin}')`);
        app.isQuitting = true;
        app.quit();
      });
    }
    if (process.argv.includes('--smoke-drag')) {
      petWin.webContents.once('did-finish-load', async () => {
        await new Promise(resolve => setTimeout(resolve, 800));
        const before = petWin.getBounds();
        await petWin.webContents.executeJavaScript("window.riskPet.dragStart(100, 100).then(() => window.riskPet.dragMove(70, 25)).then(() => window.riskPet.dragEnd())");
        await new Promise(resolve => setTimeout(resolve, 300));
        const after = petWin.getBounds();
        console.log('SMOKE_DRAG', JSON.stringify({beforeX: before.x, beforeY: before.y, afterX: after.x, afterY: after.y,
          moved: before.x !== after.x || before.y !== after.y}));
        app.isQuitting = true;
        app.quit();
      });
    }
    if (process.argv.includes('--smoke-tap')) {
      petWin.webContents.once('did-finish-load', async () => {
        await new Promise(resolve => setTimeout(resolve, 900));
        petWin.webContents.sendInputEvent({type: 'mouseMove', x: 118, y: 180});
        await new Promise(resolve => setTimeout(resolve, 100));
        petWin.webContents.sendInputEvent({type: 'mouseDown', x: 118, y: 180, button: 'left', clickCount: 1});
        await new Promise(resolve => setTimeout(resolve, 120));
        petWin.webContents.sendInputEvent({type: 'mouseUp', x: 118, y: 180, button: 'left', clickCount: 1});
        await new Promise(resolve => setTimeout(resolve, 800));
        const debug = await petWin.webContents.executeJavaScript("({toast: !document.getElementById('care-toast').hidden, text: document.getElementById('care-toast-text').textContent, scene: document.getElementById('scene').className})");
        console.log('SMOKE_TAP', JSON.stringify(debug));
        const image = await petWin.webContents.capturePage();
        writeFileSync(join(shotsRoot, 'smoke-pet-tap.png'), image.toPNG());
        app.isQuitting = true;
        app.quit();
      });
    }
    if (process.argv.includes('--smoke-zoom')) {
      petWin.webContents.once('did-finish-load', async () => {
        await new Promise(resolve => setTimeout(resolve, 800));
        const before = petWin.getBounds();
        const scale = await petWin.webContents.executeJavaScript("window.riskPet.setPetScale(1.5)");
        await new Promise(resolve => setTimeout(resolve, 500));
        const after = petWin.getBounds();
        console.log('SMOKE_ZOOM', JSON.stringify({scale, before: {width: before.width, height: before.height}, after: {width: after.width, height: after.height}}));
        await petWin.webContents.executeJavaScript("window.riskPet.setPetScale(1)");
        await new Promise(resolve => setTimeout(resolve, 350));
        const beforeWheel = petWin.getBounds();
        await petWin.webContents.executeJavaScript("window.dispatchEvent(new WheelEvent('wheel', {deltaY: -120, cancelable: true}))");
        await new Promise(resolve => setTimeout(resolve, 450));
        const afterWheel = petWin.getBounds();
        console.log('SMOKE_WHEEL', JSON.stringify({before: beforeWheel.width, after: afterWheel.width, zoomed: afterWheel.width > beforeWheel.width}));
        app.isQuitting = true;
        app.quit();
      });
    }
    if (process.argv.includes('--smoke-anim')) {
      petWin.webContents.once('did-finish-load', async () => {
        await new Promise(resolve => setTimeout(resolve, 1200));
        const first = await petWin.webContents.capturePage();
        await new Promise(resolve => setTimeout(resolve, 320));
        const second = await petWin.webContents.capturePage();
        const hash = buffer => createHash('sha1').update(buffer).digest('hex');
        const animated = hash(first.toPNG()) !== hash(second.toPNG());
        console.log('SMOKE_ANIM', JSON.stringify({animated, src: await petWin.webContents.executeJavaScript("document.querySelector('#avatar img').src.split('/').pop()")}));
        writeFileSync(join(shotsRoot, 'smoke-pet-anim.png'), second.toPNG());
        app.isQuitting = true;
        app.quit();
      });
    }
    if (process.argv.includes('--smoke-clear')) {
      petWin.webContents.once('did-finish-load', async () => {
        await new Promise(resolve => setTimeout(resolve, 600));
        setCurrent({status: 'result', sourceMode: 'local', ticketLabel: '演示工单',
          result: localAnalyze('我已经在楼顶，想结束生命。', catalog.riskRules)});
        await new Promise(resolve => setTimeout(resolve, 800));
        const expanded = petWin.getBounds();
        const cleared = await petWin.webContents.executeJavaScript('window.riskPet.clearCurrent()');
        await new Promise(resolve => setTimeout(resolve, 800));
        const idle = petWin.getBounds();
        const status = await petWin.webContents.executeJavaScript('window.riskPet.getState().then(value => value.current.status)');
        console.log('SMOKE_CLEAR', JSON.stringify({cleared, expanded: expanded.width, idle: idle.width,
          shrank: idle.width < expanded.width, status}));
        app.isQuitting = true;
        app.quit();
      });
    }
    if (process.argv.includes('--smoke-rules')) {
      petWin.webContents.once('did-finish-load', () => {
        openSettings('rules');
        const win = settingsWin;
        win.webContents.once('did-finish-load', async () => {
          await new Promise(resolve => setTimeout(resolve, 900));
          const check = await win.webContents.executeJavaScript(`(async () => {
            const text = '一级\\n关键词：投诉，监管\\n条件：客户明确表示要向监管投诉。';
            document.getElementById('rules-text').value = text;
            document.getElementById('rules-text').dispatchEvent(new Event('input', {bubbles:true}));
            document.getElementById('import-rules-text').click();
            await new Promise(resolve => setTimeout(resolve, 800));
            return {
              count: document.getElementById('rules-count').textContent,
              summary: document.getElementById('rules-summary').textContent
            };
          })()`);
          const analysis = await win.webContents.executeJavaScript("window.riskPet.analyzeManual('我要向监管投诉，还要去12315。')");
          console.log('SMOKE_RULES', JSON.stringify({...check, level: analysis?.level, source: analysis?.sourceMode}));
          await new Promise(resolve => setTimeout(resolve, 250));
          const image = await win.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-rules.png'), image.toPNG());
          app.isQuitting = true;
          app.quit();
        });
      });
    }
    if (process.argv.includes('--smoke-skin')) {
      petWin.webContents.once('did-finish-load', async () => {
        const original = (await petWin.webContents.executeJavaScript('window.riskPet.getState()')).config.skin;
        openSettings('settings');
        settingsWin.webContents.once('did-finish-load', async () => {
          const select = async skin => {
            await settingsWin.webContents.executeJavaScript(`document.querySelector('input[name="skin"][value="${skin}"]').click()`);
            await new Promise(resolve => setTimeout(resolve, 600));
            return petWin.webContents.executeJavaScript("({skin: document.getElementById('scene').dataset.skin, src: document.querySelector('#avatar img.is-active')?.getAttribute('src'), loaded: document.querySelector('#avatar img.is-active')?.naturalWidth > 0})");
          };
          const first = await select('keyword');
          await petWin.webContents.executeJavaScript('window.riskPet.roamNow()');
          await new Promise(resolve => setTimeout(resolve, 360));
          const walk = await petWin.webContents.executeJavaScript("document.querySelector('#avatar img.is-active')?.getAttribute('src')");
          stopWalking();
          await petWin.webContents.executeJavaScript("markAction('wave', 1)");
          await new Promise(resolve => setTimeout(resolve, 350));
          const action = await petWin.webContents.executeJavaScript("document.querySelector('#avatar img.is-active')?.getAttribute('src')");
          const image = await petWin.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-pet-skin.png'), image.toPNG());
          const second = await select('golden');
          const third = await select('keyword');
          await petWin.webContents.executeJavaScript("(async () => { await window.riskPet.setSkin('golden'); await window.riskPet.setSkin('keyword'); await window.riskPet.setSkin('golden'); await window.riskPet.setSkin('keyword'); })()");
          await new Promise(resolve => setTimeout(resolve, 500));
          const rapid = await petWin.webContents.executeJavaScript("({skin: document.getElementById('scene').dataset.skin, src: document.querySelector('#avatar img.is-active')?.getAttribute('src'), loaded: document.querySelector('#avatar img.is-active')?.naturalWidth > 0})");
          setCurrent({status: 'result', sourceMode: 'local', ticketLabel: '演示工单',
            result: localAnalyze('我已经在楼顶，想结束生命。', catalog.riskRules)});
          await new Promise(resolve => setTimeout(resolve, 450));
          const alertClip = await petWin.webContents.executeJavaScript("document.querySelector('#avatar img.is-active')?.getAttribute('src')");
          const alertImage = await petWin.webContents.capturePage();
          writeFileSync(join(shotsRoot, 'smoke-pet-robot-alert.png'), alertImage.toPNG());
          await petWin.webContents.executeJavaScript(`window.riskPet.setSkin('${original}')`);
          console.log('SMOKE_SKIN', JSON.stringify({first, walk, action, second, third, rapid, alertClip}));
          app.isQuitting = true;
          app.quit();
        });
      });
    }
  }).catch(error => {
    startupLog('startup-error ' + (error?.stack || error));
    console.error('启动失败：', error);
    app.quit();
  });
}
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  clearTimeout(scanGuard);
  stopVoice();
  cancelRoaming();
  clearInterval(bridgeHealthTimer);
  clearTimeout(petSaveTimer);
  clearTimeout(positionTimer);
  clearTimeout(bridgeRetryTimer);
  if (manualController) manualController.abort();
  savePetPosition();
  savePetState();
  if (server?.listening) server.close();
});

