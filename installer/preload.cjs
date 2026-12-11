const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('setup', {
  getState: () => ipcRenderer.invoke('setup-state'),
  chooseDirectory: () => ipcRenderer.invoke('choose-directory'),
  minimize: () => ipcRenderer.invoke('setup-minimize'),
  close: () => ipcRenderer.invoke('setup-close'),
  install: options => ipcRenderer.invoke('setup-install', options),
  space: directory => ipcRenderer.invoke('setup-space', directory),
  finish: options => ipcRenderer.invoke('setup-finish', options),
  onProgress: callback => { const listener = (_event, value) => callback(value); ipcRenderer.on('setup-progress', listener); return () => ipcRenderer.removeListener('setup-progress', listener); },
  launch: () => ipcRenderer.invoke('setup-launch')
});
