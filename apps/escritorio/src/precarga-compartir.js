'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('compartir', {
  fuentes: () => ipcRenderer.invoke('compartir:fuentes'),
  elegir: (id, audio) => ipcRenderer.send('compartir:elegir', id, audio),
});
