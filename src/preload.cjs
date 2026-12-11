const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('riskPet', {
  getState: () => ipcRenderer.invoke('get-state'),
  onState: callback => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('state', listener);
    return () => ipcRenderer.removeListener('state', listener);
  },
  onNavigate: callback => {
    const listener = (_event, view) => callback(view);
    ipcRenderer.on('navigate', listener);
    return () => ipcRenderer.removeListener('navigate', listener);
  },
  onPetMotion: callback => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('pet-motion', listener);
    return () => ipcRenderer.removeListener('pet-motion', listener);
  },
  onPetVisibility: callback => {
    const listener = (_event, visible) => callback(visible);
    ipcRenderer.on('pet-visibility', listener);
    return () => ipcRenderer.removeListener('pet-visibility', listener);
  },
  setHover: hovering => ipcRenderer.invoke('pet-hover', hovering),
  dragStart: (screenX, screenY) => ipcRenderer.invoke('drag-start', {screenX, screenY}),
  dragMove: (dx, dy) => ipcRenderer.invoke('drag-move', {dx, dy}),
  dragEnd: () => ipcRenderer.invoke('drag-end'),
  openPetMenu: () => ipcRenderer.invoke('pet-menu'),
  setTheme: theme => ipcRenderer.invoke('set-theme', theme),
  getRuleLibrary: () => ipcRenderer.invoke('get-rule-library'),
  pickRulesFile: () => ipcRenderer.invoke('pick-rules-file'),
  importRulesText: text => ipcRenderer.invoke('import-rules-text', text),
  setRuleMode: mode => ipcRenderer.invoke('set-rule-mode', mode),
  clearRuleLibrary: () => ipcRenderer.invoke('clear-rule-library'),
  openKeywordExtension: () => ipcRenderer.invoke('open-keyword-extension'),
  retryBridge: () => ipcRenderer.invoke('retry-bridge'),
  openBrowserExtension: () => ipcRenderer.invoke('open-browser-extension'),
  setSkin: skin => ipcRenderer.invoke('set-skin', skin),
  roamNow: () => ipcRenderer.invoke('roam-now'),
  setRoaming: enabled => ipcRenderer.invoke('set-roaming', enabled),
  openSettings: view => ipcRenderer.invoke('open-settings', view),
  showPet: () => ipcRenderer.invoke('show-pet'),
  hidePet: () => ipcRenderer.invoke('hide-pet'),
  isPetVisible: () => ipcRenderer.invoke('is-pet-visible'),
  clearCurrent: () => ipcRenderer.invoke('clear-current'),
  copyPairing: () => ipcRenderer.invoke('copy-pairing'),
  saveSettings: values => ipcRenderer.invoke('save-settings', values),
  setVoice: enabled => ipcRenderer.invoke('set-voice', enabled),
  setPetScale: value => ipcRenderer.invoke('set-pet-scale', value),
  adjustPetScale: delta => ipcRenderer.invoke('adjust-pet-scale', delta),
  testVoice: volume => ipcRenderer.invoke('test-voice', volume),
  analyzeManual: text => ipcRenderer.invoke('analyze-manual', text),
  care: action => ipcRenderer.invoke('care', action),
  renamePet: name => ipcRenderer.invoke('rename-pet', name)
});
