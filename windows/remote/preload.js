'use strict'

const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('lifeswitch', {
  snapshot: () => ipcRenderer.invoke('remote:view'),
  subscribe: callback => ipcRenderer.on('remote:view', (_event, view) => callback(view)),
  pair: (host, code) => ipcRenderer.invoke('remote:pair', host, code),
  command: (action, value) => ipcRenderer.invoke('remote:command', action, value),
  disarm: () => ipcRenderer.invoke('remote:disarm'),
})
