// Capture the real HTML/CSS animation in a sandbox with no installation bridge.
const {app, BrowserWindow} = require('electron');
const {mkdirSync, writeFileSync} = require('node:fs');
const path = require('node:path');
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({width:1080,height:712,frame:false,show:false,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  await win.loadFile(path.resolve('installer/index.html'));
  await new Promise(resolve => setTimeout(resolve,300));
  await win.webContents.executeJavaScript("document.getElementById('accept').checked=true; document.getElementById('accept').dispatchEvent(new Event('change')); document.getElementById('disk-space').textContent='可用空间：预览未读取'");
  const folder=path.resolve('installer/preview/motion');mkdirSync(folder,{recursive:true});
  let previous='';
  const count = process.argv.includes('--small-only') ? 0 : 192;
  for(let frame=0;frame<count;frame++) {
    const stage=frame<40?'welcome':frame<132?'installing':'complete';
    if(stage!==previous){await win.webContents.executeJavaScript(`window.previewStage('${stage}')`);previous=stage;}
    if(stage==='installing') {
      const percent=Math.round((frame-40)/92*100);
      await win.webContents.executeJavaScript(`renderProgress({percent:${percent},message:'正在写入应用文件…（预览）'})`);
    }
    const screenshot=await win.webContents.capturePage();
    writeFileSync(path.join(folder,String(frame).padStart(4,'0')+'.png'),screenshot.toPNG());
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  // Confirm the compact layout and consent/description controls as well.
  win.setSize(800,600);
  await win.webContents.executeJavaScript("window.previewStage('welcome'); document.querySelector('[data-policy=privacy]').click()");
  await new Promise(resolve=>setTimeout(resolve,100));
  const policy=await win.webContents.executeJavaScript("document.getElementById('policy-dialog').open");
  await win.webContents.executeJavaScript("document.getElementById('policy-dialog').close()");
  await new Promise(resolve=>setTimeout(resolve,200));
  const dialogClosed = await win.webContents.executeJavaScript("!document.getElementById('policy-dialog').open && getComputedStyle(document.getElementById('policy-dialog')).display === 'none'");
  writeFileSync(path.resolve('installer/preview/welcome-800.png'),(await win.webContents.capturePage()).toPNG());
  console.log('ANIMATION_CAPTURE',JSON.stringify({frames:count,policyOpened:policy,dialogClosed,consentEnabled:await win.webContents.executeJavaScript("!document.getElementById('install').disabled")}));
  app.quit();
});
