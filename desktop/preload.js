// Gives the page the computer's id, for the one-device activation. Nothing else is exposed.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('Desktop', { deviceId: () => ipcRenderer.sendSync('device-id') });
