'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexara', {
  mac: process.platform === 'darwin',
  accion: (nombre) => ipcRenderer.send('accion', nombre),
  alCambiar: (fn) => ipcRenderer.on('estado', (_e, estado) => fn(estado)),
});
