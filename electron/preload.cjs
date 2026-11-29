const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('electronAPI', {
  quit: () => ipcRenderer.send('quit'),
  // Real composited window screenshot (works with WebGL, unlike toDataURL).
  capture: async () => ipcRenderer.invoke('tlwo-capture')
})
