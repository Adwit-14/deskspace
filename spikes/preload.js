const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('spike', {
  list: () => ipcRenderer.invoke('list'),
  minimize: (s) => ipcRenderer.invoke('minimize', s),
  restore: (s) => ipcRenderer.invoke('restore', s),
  cameraStatus: () => ipcRenderer.invoke('cameraStatus'),
  pickImage: () => ipcRenderer.invoke('pickImage'),
});
