const {app, BrowserWindow, ipcMain, dialog, shell, screen} = require('electron');
const {spawn} = require('node:child_process');
const {existsSync, mkdirSync, writeFileSync, readFileSync, statfsSync} = require('node:fs');
const {stat} = require('node:fs/promises');
const path = require('node:path');
const preview = process.argv.includes('--preview');
const smoke = process.argv.includes('--smoke-installer');
let win, busy = false, installedPath = '', confirmedDirectory = '';
const manifest = JSON.parse(readFileSync(path.join(__dirname, 'assets', 'install-manifest.json'), 'utf8'));
const requiredBytes = Math.ceil(manifest.totalBytes * 1.1);
const payload = () => app.isPackaged ? path.join(process.resourcesPath, 'RiskPet-install.exe') : path.join(__dirname, '..', 'release-build', 'RiskPet-0.9.6-win.exe');
function validDirectory(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z]:[\\/]/.test(value) || value.length > 180 || /["<>|?*\x00-\x1f]/.test(value) || value.slice(2).includes(':')) return false;
  const resolved = path.win32.resolve(value);
  const parts = resolved.slice(3).split(/[\\/]/);
  return resolved !== path.win32.parse(resolved).root && !parts.some(part => /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}
function spaceFor(directory) {
  if (!validDirectory(directory)) return {available: null, required: requiredBytes};
  try {
    let parent = directory;
    while (!existsSync(parent)) { const next = path.dirname(parent); if (next === parent) return {available: null, required: requiredBytes}; parent = next; }
    const disk = statfsSync(parent);
    return {available: disk.bavail * disk.bsize, required: requiredBytes};
  } catch { return {available: null, required: requiredBytes}; }
}
function sendProgress(value) { if (!win.isDestroyed()) win.webContents.send('setup-progress', value); }
app.whenReady().then(() => {
  const area = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({width: Math.min(1080, area.width), height: Math.min(712, area.height),
    minWidth: 740, minHeight: 560, frame: false, resizable: false, show: false,
    backgroundColor: '#0e4aa2', title: '工单风险桌宠 · 安装',
    webPreferences: {preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true}});
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.on('close', event => {
    if (busy) { event.preventDefault(); dialog.showMessageBox(win, {type: 'info', message: '正在安装，请稍候', detail: '安装结束后即可关闭此窗口。', buttons: ['知道了']}); }
  });
  ipcMain.handle('setup-state', () => ({directory: path.join(app.getPath('home'), 'AppData', 'Local', 'Programs', 'risk-pet-app'), version: '0.9.6', preview: preview || smoke}));
  ipcMain.handle('setup-space', (_event, directory) => spaceFor(directory));
  ipcMain.handle('choose-directory', async () => {
    if (busy) return null;
    const result = await dialog.showOpenDialog(win, {title: '选择安装位置（将自动创建桌宠文件夹）', properties: ['openDirectory', 'createDirectory']});
    return result.canceled ? null : path.join(result.filePaths[0], '工单风险桌宠');
  });
  ipcMain.handle('setup-minimize', () => win.minimize());
  ipcMain.handle('setup-close', () => win.close());
  ipcMain.handle('setup-install', async (_event, options) => {
    if (preview || smoke) throw Error('当前是预览模式，不会写入系统。');
    if (busy) throw Error('安装正在进行。');
    if (!options || options.accepted !== true) throw Error('请先阅读并同意使用说明与隐私说明。');
    const directory = options.directory;
    if (!validDirectory(directory)) throw Error('请填写完整的安装文件夹，例如 D:\\Applications\\工单风险桌宠。');
    const disk = spaceFor(directory);
    if (disk.available === null) throw Error('无法读取所选磁盘，请选择已连接且可写入的磁盘。');
    if (disk.available < requiredBytes) throw Error('所选磁盘剩余空间不足，请更换安装位置。');
    if (!existsSync(payload())) throw Error('安装文件不完整，请重新下载安装包。');
    busy = true;
    const target = path.win32.resolve(directory);
    try {
      sendProgress({phase: 'installing', percent: null, message: '正在解压并写入应用文件…'});
      await new Promise((resolve, reject) => {
        // /D must be last. spawn passes a single directory argument including spaces.
        const child = spawn(payload(), ['/S', '/currentuser', '/D=' + target], {windowsHide: true, windowsVerbatimArguments: true});
        child.once('error', reject);
        child.once('exit', code => code === 0 ? resolve() : reject(Error(`安装未完成（代码 ${code ?? '未知'}），请检查目录权限后重试。`)));
      });
      const exe = path.join(target, 'RiskPet.exe');
      if (!existsSync(exe) || !existsSync(path.join(target, 'resources', 'app.asar'))) throw Error('未能在所选目录确认安装结果，请重试或使用标准安装向导。');
      let checked = 0;
      for (const file of manifest.files) {
        const item = await stat(path.join(target, file.path));
        if (item.size !== file.size) throw Error('安装文件校验未通过，请重新安装。');
        checked += file.size;
        sendProgress({phase: 'verifying', percent: Math.round(checked / manifest.totalBytes * 100), message: '正在校验已安装文件…'});
      }
      installedPath = exe;
      confirmedDirectory = target;
      sendProgress({phase: 'complete', percent: 100, message: '安装完成'});
      return {directory: target};
    } finally { busy = false; }
  });
  ipcMain.handle('setup-launch', async () => {
    if (!installedPath) throw Error('请先完成安装。');
    const error = await shell.openPath(installedPath);
    if (error) throw Error(error);
    win.close();
  });
  ipcMain.handle('setup-finish', async (_event, options) => {
    if (!installedPath || !confirmedDirectory) throw Error('请先完成安装。');
    if (options?.autoStart === true) {
      await new Promise((resolve, reject) => {
        const reg = spawn('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'RiskPet', '/t', 'REG_SZ', '/d', '"' + installedPath + '"', '/f'], {windowsHide: true});
        reg.once('error', reject); reg.once('exit', code => code === 0 ? resolve() : reject(Error('开机启动设置未保存，可取消勾选后继续。')));
      });
    } else {
      // An unchecked option also removes a startup entry left by an older install.
      const present = await new Promise((resolve, reject) => {
        const query = spawn('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'RiskPet'], {windowsHide: true});
        query.once('error', reject); query.once('exit', code => code === 0 ? resolve(true) : code === 1 ? resolve(false) : reject(Error('无法读取开机启动设置。')));
      });
      if (present) await new Promise((resolve, reject) => {
        const remove = spawn('reg.exe', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'RiskPet', '/f'], {windowsHide: true});
        remove.once('error', reject); remove.once('exit', code => code === 0 ? resolve() : reject(Error('无法取消开机启动，请重试。')));
      });
    }
    if (options?.launch === true) {
      const error = await shell.openPath(installedPath); if (error) throw Error(error);
    }
    win.close();
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
  if (smoke) win.webContents.once('did-finish-load', async () => {
    try {
      const shots = path.join(__dirname, 'preview'); mkdirSync(shots, {recursive: true});
      await new Promise(r => setTimeout(r, 600));
      const results = [];
      for (const state of ['welcome', 'installing', 'complete', 'error']) {
        await win.webContents.executeJavaScript(`window.previewStage('${state}')`);
        await new Promise(r => setTimeout(r, 450));
        writeFileSync(path.join(shots, state + '.png'), (await win.webContents.capturePage()).toPNG());
        results.push(await win.webContents.executeJavaScript(`({state:'${state}',overflow:[...document.querySelectorAll('.install-panel *')].some(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.bottom>innerHeight-35)}),missing:[...document.images].some(i=>!i.complete||!i.naturalWidth),text:document.getElementById('state-title').textContent})`));
      }
      console.log('INSTALLER_UI', JSON.stringify(results));
    } finally { app.quit(); }
  });
});
app.on('window-all-closed', () => app.quit());
