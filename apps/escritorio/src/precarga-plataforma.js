'use strict';
// Corre junto a la plataforma. No le da acceso a la computadora: solo cubre lo que Electron no trae y un
// navegador sí (avisos por service worker y contador de pendientes) y avisa a la ventana cuando algo se toca.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.executeInMainWorld({
  func: (mostrar, llegoAviso, pendientes) => {
    const Original = window.Notification;
    if (Original) {
      window.Notification = class Notification extends Original {
        constructor(titulo, opciones) {
          super(titulo, opciones);
          this.addEventListener('click', () => mostrar());
          llegoAviso();
        }
      };
    }
    if (window.ServiceWorkerRegistration && Original) {
      window.ServiceWorkerRegistration.prototype.showNotification = async function (titulo, opciones = {}) {
        const { actions: _a, vibrate: _v, renotify: _r, ...resto } = opciones;
        const aviso = new window.Notification(titulo, resto);
        const ruta = opciones.data?.url;
        aviso.addEventListener('click', () => {
          if (typeof ruta === 'string') window.location.assign(new URL(ruta, window.location.origin).href);
        });
      };
    }
    // La web pide el permiso de push al entrar; aquí no existe y los avisos llegan por la conexión en vivo.
    navigator.setAppBadge = async (n) => pendientes(Number(n) || 0);
    navigator.clearAppBadge = async () => pendientes(0);
  },
  args: [
    () => ipcRenderer.send('mostrar'),
    () => ipcRenderer.send('aviso'),
    (n) => ipcRenderer.send('pendientes', n),
  ],
});

// La barra de la ventana toma el tema de la plataforma (`body.dark`).
window.addEventListener('DOMContentLoaded', () => {
  let ultimo;
  const revisar = () => {
    const oscuro = document.body.classList.contains('dark');
    if (oscuro !== ultimo) ipcRenderer.send('tema', (ultimo = oscuro));
  };
  revisar();
  new MutationObserver(revisar).observe(document.body, { attributes: true, attributeFilter: ['class'] });
});
