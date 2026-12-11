import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {EventEmitter} from 'node:events';
import path from 'node:path';

// Run the real installer main process against an in-memory Electron/OS boundary.
// This checks installation choices without touching the user's installed version.
async function harness({exitCode = 0, available = 1e12, corrupt = false, startupPresent = false} = {}) {
  const handlers = new Map(), calls = [], progress = [], opened = [];
  class Window {
    constructor() { this.webContents = {setWindowOpenHandler() {}, on() {}, send: (_channel, value) => progress.push(value)}; }
    removeMenu() {} on() {} once() {} loadFile() {} show() {} close() {} minimize() {} isDestroyed() { return false; }
  }
  const app = {isPackaged: false, whenReady: () => Promise.resolve(), on() {}, quit() {}, getPath: () => 'C:\\Users\\Example'};
  const context = vm.createContext({console, Buffer, setTimeout, clearTimeout, __dirname: path.resolve('installer'),
    process: {argv: []}, require(name) {
      if (name === 'electron') return {app, BrowserWindow: Window, ipcMain: {handle: (key, fn) => handlers.set(key, fn)},
        dialog: {}, screen: {getPrimaryDisplay: () => ({workArea: {width: 1920, height: 1080}})},
        shell: {openPath: async file => { opened.push(file); return ''; }}};
      if (name === 'node:fs') return {existsSync: () => true, mkdirSync() {}, writeFileSync() {},
        readFileSync: () => JSON.stringify({totalBytes: 30, files: [{path: 'RiskPet.exe', size: 10}, {path: 'resources/app.asar', size: 20}]}),
        statfsSync: () => ({bavail: available, bsize: 1})};
      if (name === 'node:fs/promises') return {stat: async file => ({size: corrupt ? 0 : file.endsWith('.exe') ? 10 : 20})};
      if (name === 'node:child_process') return {spawn: (exe, args, options) => {
        calls.push({exe,args,options}); const child = new EventEmitter();
        queueMicrotask(() => child.emit('exit', exe === 'reg.exe' && args[0] === 'query' ? (startupPresent ? 0 : 1) : exitCode)); return child;
      }};
      if (name === 'node:path') return path;
      throw Error('Unexpected boundary: ' + name);
    }});
  vm.runInContext(readFileSync('installer/main.cjs', 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  return {invoke: (name, ...args) => handlers.get(name)({}, ...args), calls, progress, opened};
}
const choices = {directory: 'D:\\Apps With Spaces\\工单风险桌宠', accepted: true};
test('安装必须由用户同意说明，且拒绝根目录和畸形路径', async () => {
  const h = await harness();
  await assert.rejects(h.invoke('setup-install', {...choices, accepted: false}), /阅读/);
  for (const directory of ['D:\\', 'relative', 'D:\\Apps"bad', 'D:\\Apps:bad', 'D:\\nul', 'D:\\Apps.']) await assert.rejects(h.invoke('setup-install', {...choices, directory}), /完整/);
  assert.equal(h.calls.length, 0);
});
test('磁盘空间不足时不会启动安装进程', async () => {
  const h = await harness({available: 1});
  await assert.rejects(h.invoke('setup-install', choices), /空间不足/);
  assert.equal(h.calls.length, 0);
});
test('含空格/中文目录保留为最后的原始 /D 参数，校验后才完成', async () => {
  const h = await harness(); await h.invoke('setup-install', choices);
  assert.equal(h.calls[0].args.at(-1), '/D=' + choices.directory);
  assert.equal(h.calls[0].options.windowsVerbatimArguments, true);
  assert.equal(h.progress[0].percent, null);
  assert.equal(h.progress.at(-1).phase, 'complete');
  await h.invoke('setup-finish', {launch: false, autoStart: false});
  assert.equal(h.calls.length, 2); assert.equal(h.calls[1].args[0], 'query'); assert.equal(h.opened.length, 0);
});
test('安装退出失败或文件大小不符时不能显示成功', async () => {
  for (const options of [{exitCode: 2}, {corrupt: true}]) {
    const h = await harness(options);
    await assert.rejects(h.invoke('setup-install', choices));
    await assert.rejects(h.invoke('setup-finish', {launch: true}), /先完成安装/);
    assert.equal(h.progress.some(p => p.phase === 'complete'), false);
  }
});
test('仅在完成后勾选开机启动才写入 Run，并按用户选择启动应用', async () => {
  const h = await harness(); await h.invoke('setup-install', choices);
  await h.invoke('setup-finish', {launch: true, autoStart: true});
  assert.equal(h.calls[1].exe, 'reg.exe');
  assert.equal(h.calls[1].args.includes('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'), true);
  assert.equal(h.opened[0], path.join(choices.directory, 'RiskPet.exe'));
});
test('取消开机启动会移除旧的 RiskPet 启动项', async () => {
  const h = await harness({startupPresent: true}); await h.invoke('setup-install', choices);
  await h.invoke('setup-finish', {launch: false, autoStart: false});
  assert.equal(h.calls.at(-1).args[0], 'delete');
  assert.equal(h.calls.at(-1).args.includes('RiskPet'), true);
  assert.equal(h.opened.length, 0);
});
