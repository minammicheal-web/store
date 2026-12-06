// What the page can use from the computer. Nothing else is exposed.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('Desktop', {
  deviceId: () => ipcRenderer.sendSync('device-id'),
  getSize: () => ipcRenderer.sendSync('ui-size-get'),
  setSize: n => ipcRenderer.send('ui-size-set', n),
  saveFile: (name, b64, reveal) => ipcRenderer.invoke('save-file', name, b64, !!reveal),
  setShop: (n, png) => ipcRenderer.send('shop-name', n, png || ''),
  onLock: cb => ipcRenderer.on('os-lock', () => { try { cb(); } catch (e) {} }),
  copyImage: b64 => ipcRenderer.invoke('copy-image', b64)
});
// the same update bridge the phone app has, so the page shows the same "Update" banner
contextBridge.exposeInMainWorld('M3U', {
  check: () => ipcRenderer.send('upd-check'),
  install: () => ipcRenderer.send('upd-install'),
  info: () => JSON.stringify({ version: ipcRenderer.sendSync('app-ver'), canInstall: true })
});
