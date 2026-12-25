'use strict';
const {
  app, BrowserWindow, WebContentsView, Menu, Notification, Tray, desktopCapturer, dialog, ipcMain, nativeImage,
  clipboard, nativeTheme, net, powerMonitor, screen, session, shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const reglas = require('./reglas');

const ALTO_BARRA = 40;
const WINDOWS = process.platform === 'win32';
const MAC = process.platform === 'darwin';
const ORIGEN = (!app.isPackaged && process.env.NEXARA_ORIGEN) || reglas.ORIGEN;
// Mismo nombre que escribe el instalador (instalador/Instalacion.cs).
const ALENCENDER = { name: 'Nexara', args: ['--oculto'] };
const PAGINAS = path.join(__dirname, 'paginas');
const COLORES = {
  claro: { fondo: '#f6f8fa', barra: '#ffffff', simbolo: '#5b6675' },
  oscuro: { fondo: '#0a0f1a', barra: '#111827', simbolo: '#a8b3c3' },
};

if (!app.requestSingleInstanceLock()) app.exit(0);

app.setAppUserModelId('mx.nexara.escritorio');
if (app.isPackaged) app.setAsDefaultProtocolClient('nexara');
// La plataforma reconoce el equipo por el navegador: se presenta como el Chrome que es, más su propio nombre.
app.userAgentFallback = `${app.userAgentFallback.replace(/ (Electron|Nexara|nexara-escritorio)\/\S+/g, '')} NexaraEscritorio/${app.getVersion()}`;

// ─── Preferencias de esta computadora ───────────────────────────────────────
const ARCHIVO_AJUSTES = path.join(app.getPath('userData'), 'ajustes.json');
let ajustes = { seguirAlCerrar: true };
try {
  ajustes = { ...ajustes, ...JSON.parse(fs.readFileSync(ARCHIVO_AJUSTES, 'utf8')) };
} catch {
  /* primera vez */
}
function guardar(cambios) {
  ajustes = { ...ajustes, ...cambios };
  try {
    fs.writeFileSync(ARCHIVO_AJUSTES, JSON.stringify(ajustes));
  } catch (e) {
    console.error('No se guardaron los ajustes:', e.message);
  }
}

// ─── Estado ─────────────────────────────────────────────────────────────────
let ventana = null;
let vista = null; // la plataforma
let bandeja = null;
let saliendo = false;
let ultimaDireccion = null;
let intento = 0;
let reintento = null;
let falloEstaCarga = false;
const estado = { oscuro: ajustes.oscuro ?? nativeTheme.shouldUseDarkColors, falla: null, actualizacion: false };

const colores = () => COLORES[estado.oscuro ? 'oscuro' : 'claro'];
const web = () => (vista && !vista.webContents.isDestroyed() ? vista.webContents : null);

function pintar() {
  if (!ventana || ventana.isDestroyed()) return;
  const historial = web()?.navigationHistory;
  ventana.webContents.send('estado', {
    ...estado,
    atras: Boolean(historial?.canGoBack()),
    adelante: Boolean(historial?.canGoForward()),
  });
}

function mostrar() {
  if (!ventana) return;
  if (ventana.isMinimized()) ventana.restore();
  ventana.show();
  ventana.focus();
  web()?.focus();
}

function abrir(direccion) {
  ultimaDireccion = direccion;
  web()?.loadURL(direccion).catch(() => undefined); // la falla se atiende en did-fail-load
}

function abrirFuera(direccion) {
  if (reglas.destino(direccion, ORIGEN) === 'fuera') void shell.openExternal(direccion);
}

// ─── Ventana ────────────────────────────────────────────────────────────────
function acomodar(completa = ventana.isFullScreen() && vista.pantallaCompleta) {
  const { width, height } = ventana.getContentBounds();
  const alto = completa ? 0 : ALTO_BARRA;
  vista.setBounds({ x: 0, y: alto, width, height: Math.max(0, height - alto) });
}

function crearVentana() {
  const lugar = reglas.ventanaVisible(ajustes.ventana, screen.getAllDisplays().map((d) => d.workArea));
  ventana = new BrowserWindow({
    width: 1320, height: 860, ...lugar, minWidth: 420, minHeight: 520,
    show: false,
    title: 'Nexara',
    backgroundColor: colores().fondo,
    titleBarStyle: 'hidden',
    ...(MAC ? { trafficLightPosition: { x: 14, y: 13 } } : { titleBarOverlay: overlay() }),
    icon: WINDOWS || MAC ? undefined : path.join(PAGINAS, 'marca.png'),
    webPreferences: { preload: path.join(__dirname, 'precarga-ventana.js'), sandbox: true },
  });
  if (ajustes.maximizada) ventana.maximize();
  vista = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, 'precarga-plataforma.js'),
      sandbox: true, plugins: true, spellcheck: true, backgroundThrottling: false,
    },
  });
  vista.setBackgroundColor(colores().fondo);
  vista.setVisible(false);
  ventana.contentView.addChildView(vista);
  acomodar();
  void ventana.loadFile(path.join(PAGINAS, 'ventana.html'));
  const alEncender = process.argv.includes('--oculto') || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
  if (alEncender) ventana.hide();
  else ventana.once('ready-to-show', () => ventana.show());

  ventana.on('resize', () => acomodar());
  const recordar = () => {
    if (!ventana.isMinimized()) guardar({ ventana: ventana.getNormalBounds(), maximizada: ventana.isMaximized() });
  };
  ventana.on('close', (e) => {
    recordar();
    if (saliendo) return;
    e.preventDefault();
    if (ajustes.seguirAlCerrar || MAC) {
      ventana.hide();
      if (WINDOWS && !ajustes.avisoCerrar) {
        guardar({ avisoCerrar: true });
        avisar('Nexara sigue abierta', 'Te van a seguir llegando avisos y llamadas. Para cerrarla del todo, usa el ícono junto al reloj.');
      }
    } else salir();
  });
  // Al apagar o cerrar sesión de Windows nadie pregunta nada.
  ventana.on('session-end', () => { saliendo = true; });
  ventana.on('focus', () => {
    ventana.flashFrame(false);
    web()?.focus();
  });

  vigilarPlataforma(vista.webContents);
}

const overlay = () => ({ color: colores().barra, symbolColor: colores().simbolo, height: ALTO_BARRA - 1 });

function vigilarPlataforma(contenido) {
  contenido.on('did-start-navigation', (d) => {
    if (d.isMainFrame && !d.isSameDocument) falloEstaCarga = false;
  });
  contenido.on('did-navigate', (_e, direccion, codigo) => {
    ultimaDireccion = direccion;
    if (codigo >= 500) fallar('servidor');
    pintar();
  });
  contenido.on('did-navigate-in-page', (_e, direccion, principal) => {
    if (principal) ultimaDireccion = direccion;
    pintar();
  });
  contenido.on('did-fail-load', (_e, codigo, _texto, direccion, principal) => {
    if (!principal || codigo === -3) return; // -3: la misma página cambió de rumbo
    if (reglas.esPlataforma(direccion, ORIGEN)) ultimaDireccion = direccion;
    fallar(net.isOnline() ? 'servidor' : 'red');
  });
  contenido.on('dom-ready', () => {
    if (falloEstaCarga) return;
    clearTimeout(reintento);
    intento = 0;
    estado.falla = null;
    vista.setVisible(true);
    contenido.setZoomLevel(ajustes.zoom ?? 0);
    pintar();
  });
  contenido.on('render-process-gone', (_e, d) => {
    if (d.reason !== 'clean-exit' && !saliendo) setTimeout(() => abrir(ultimaDireccion), 1000);
  });
  contenido.on('enter-html-full-screen', () => { vista.pantallaCompleta = true; acomodar(true); });
  contenido.on('leave-html-full-screen', () => { vista.pantallaCompleta = false; acomodar(false); });
}

function fallar(motivo) {
  falloEstaCarga = true;
  estado.falla = motivo;
  vista.setVisible(false);
  pintar();
  clearTimeout(reintento);
  reintento = setTimeout(() => abrir(ultimaDireccion), reglas.esperaReintento(intento++));
}

// ─── Todo contenido web, también las ventanas que abre la plataforma ────────
app.on('web-contents-created', (_e, contenido) => {
  contenido.setWindowOpenHandler(({ url }) => {
    const a = reglas.destino(url, ORIGEN);
    if (a === 'fuera') abrirFuera(url);
    if (a !== 'dentro' && a !== 'archivo') return { action: 'deny' };
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 1100, height: 800, title: 'Nexara', autoHideMenuBar: true, backgroundColor: colores().fondo,
        webPreferences: { preload: path.join(__dirname, 'precarga-plataforma.js'), sandbox: true, plugins: true },
      },
    };
  });
  const cuidar = (e) => {
    if (!e.isMainFrame) return;
    const propia = e.url.startsWith('file:') && contenido.getURL().startsWith('file:');
    const a = reglas.destino(e.url, ORIGEN);
    if (propia || a === 'dentro' || a === 'archivo') return;
    e.preventDefault();
    abrirFuera(e.url);
    // Una pestaña que se abrió vacía solo para salir al navegador ya no hace falta.
    const suya = BrowserWindow.fromWebContents(contenido);
    if (suya && suya !== ventana && ['', 'about:blank'].includes(contenido.getURL())) suya.close();
  };
  contenido.on('will-navigate', cuidar);
  contenido.on('will-redirect', cuidar);
  contenido.on('will-attach-webview', (e) => e.preventDefault());
  contenido.on('will-prevent-unload', (e) => {
    const r = dialog.showMessageBoxSync(ventana, {
      type: 'warning', title: 'Nexara', message: 'Hay cambios sin guardar',
      detail: 'Si sales de esta pantalla ahora, se pierden.',
      buttons: ['Quedarme', 'Salir sin guardar'], defaultId: 0, cancelId: 0, noLink: true,
    });
    if (r === 1) e.preventDefault(); // deja salir
  });
  contenido.on('context-menu', (_ev, p) => menuContextual(contenido, p));
});

function menuContextual(contenido, p) {
  const partes = [];
  for (const s of p.dictionarySuggestions.slice(0, 4)) partes.push({ label: s, click: () => contenido.replaceMisspelling(s) });
  if (p.misspelledWord) {
    partes.push({ label: 'Agregar al diccionario', click: () => contenido.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
    partes.push({ type: 'separator' });
  }
  if (p.isEditable) {
    partes.push({ role: 'cut', label: 'Cortar', enabled: p.editFlags.canCut });
    partes.push({ role: 'copy', label: 'Copiar', enabled: p.editFlags.canCopy });
    partes.push({ role: 'paste', label: 'Pegar', enabled: p.editFlags.canPaste });
    partes.push({ role: 'selectAll', label: 'Seleccionar todo' });
  } else if (p.selectionText.trim()) partes.push({ role: 'copy', label: 'Copiar' });
  if (/^https?:/.test(p.linkURL)) {
    partes.push({ label: 'Copiar enlace', click: () => clipboard.writeText(p.linkURL) });
  }
  if (p.mediaType === 'image') {
    partes.push({ label: 'Copiar imagen', click: () => contenido.copyImageAt(p.x, p.y) });
    partes.push({ label: 'Guardar imagen', click: () => contenido.downloadURL(p.srcURL) });
  }
  if (partes.length) Menu.buildFromTemplate(partes).popup();
}

// ─── Permisos, descargas y pantalla compartida ──────────────────────────────
const PERMISOS = new Set([
  'media', 'notifications', 'geolocation', 'fullscreen', 'pointerLock', 'clipboard-sanitized-write', 'clipboard-read',
  'display-capture', 'speaker-selection', 'persistent-storage',
]);

function prepararSesion() {
  const s = session.defaultSession;
  s.setPermissionRequestHandler((_c, permiso, responder, d) =>
    responder(PERMISOS.has(permiso) && reglas.esPlataforma(d.requestingUrl, ORIGEN)));
  s.setPermissionCheckHandler((_c, permiso, origen) => PERMISOS.has(permiso) && reglas.esPlataforma(origen, ORIGEN));
  if (!MAC) s.setSpellCheckerLanguages(['es-MX']);
  s.setDisplayMediaRequestHandler((pedido, responder) => {
    if (reglas.esPlataforma(pedido.securityOrigin, ORIGEN)) void elegirPantalla(pedido.audioRequested, responder);
    else responder({});
  }, { useSystemPicker: true });
  s.on('will-download', (_e, descarga) => {
    const carpeta = app.getPath('downloads');
    const { name, ext } = path.parse(path.basename(descarga.getFilename()) || 'archivo');
    let ruta = path.join(carpeta, name + ext);
    for (let i = 1; fs.existsSync(ruta); i++) ruta = path.join(carpeta, `${name} (${i})${ext}`);
    descarga.setSavePath(ruta);
    descarga.once('done', (_ev, fin) => {
      if (fin === 'completed') avisar('Descarga lista', path.basename(ruta), () => shell.showItemInFolder(ruta));
      else if (fin === 'interrupted') avisar('No se pudo descargar', `${path.basename(ruta)}. Vuelve a intentarlo.`);
    });
  });
}

let compartiendo = null;
async function elegirPantalla(conAudio, responder) {
  compartiendo?.ventana.close();
  let respondido = false;
  const contestar = (r) => {
    if (respondido) return;
    respondido = true;
    try {
      responder(r);
    } catch {
      /* sin pantalla elegida, Electron rechaza la petición y la plataforma lo muestra como cancelado */
    }
  };
  const elegir = new BrowserWindow({
    parent: ventana, modal: true, width: 760, height: 540, resizable: false, minimizable: false, maximizable: false,
    title: 'Compartir pantalla', autoHideMenuBar: true, backgroundColor: colores().fondo, show: false,
    webPreferences: { preload: path.join(__dirname, 'precarga-compartir.js'), sandbox: true },
  });
  elegir.setMenu(null);
  compartiendo = { ventana: elegir, contestar, conAudio: conAudio && WINDOWS, fuentes: [] };
  const esta = compartiendo;
  elegir.once('ready-to-show', () => elegir.show());
  elegir.on('closed', () => {
    contestar({});
    if (compartiendo === esta) compartiendo = null;
  });
  await elegir.loadFile(path.join(PAGINAS, 'compartir.html'));
}
ipcMain.handle('compartir:fuentes', async (e) => {
  if (e.sender !== compartiendo?.ventana.webContents) return null;
  const esta = compartiendo;
  const nuestras = [ventana.getMediaSourceId(), esta.ventana.getMediaSourceId()];
  const todas = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 440, height: 275 } });
  esta.fuentes = todas.filter((f) => !nuestras.includes(f.id) && !f.thumbnail.isEmpty());
  const pantallas = esta.fuentes.filter((f) => f.id.startsWith('screen')).length;
  let n = 0;
  return {
    oscuro: estado.oscuro,
    audio: esta.conAudio,
    fuentes: esta.fuentes.map((f) => ({
      id: f.id,
      nombre: f.id.startsWith('screen') ? (pantallas > 1 ? `Pantalla ${++n}` : 'Toda la pantalla') : f.name,
      imagen: f.thumbnail.toDataURL(),
    })),
  };
});
ipcMain.on('compartir:elegir', (e, id, audio) => {
  if (e.sender !== compartiendo?.ventana.webContents) return;
  const fuente = compartiendo.fuentes.find((f) => f.id === id);
  if (fuente) compartiendo.contestar({ video: fuente, ...(audio && compartiendo.conAudio ? { audio: 'loopback' } : {}) });
  compartiendo.ventana.close();
});

// ─── Avisos ─────────────────────────────────────────────────────────────────
const avisosVivos = new Set(); // si se sueltan, el clic deja de funcionar
function avisar(title, body, alTocar) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body });
  avisosVivos.add(n);
  n.on('click', () => { avisosVivos.delete(n); (alTocar ?? mostrar)(); });
  n.on('close', () => avisosVivos.delete(n));
  n.show();
}

function pendientes(n) {
  const texto = reglas.textoPendientes(n);
  if (WINDOWS) {
    const imagen = texto ? nativeImage.createFromPath(path.join(PAGINAS, 'pendientes', `${texto.replace('+', 'mas')}.png`)) : null;
    ventana.setOverlayIcon(imagen, texto ? `${texto} pendientes` : '');
  } else app.setBadgeCount(Math.max(0, Math.floor(Number(n)) || 0));
  bandeja?.setToolTip(texto ? `Nexara · ${texto} pendientes` : 'Nexara');
}

const dePlataforma = (e) => reglas.esPlataforma(e.senderFrame?.url, ORIGEN);
ipcMain.on('mostrar', (e) => dePlataforma(e) && mostrar());
ipcMain.on('aviso', (e) => dePlataforma(e) && !ventana.isFocused() && ventana.flashFrame(true));
ipcMain.on('pendientes', (e, n) => dePlataforma(e) && pendientes(n));
ipcMain.on('tema', (e, oscuro) => {
  if (e.sender !== web() || !dePlataforma(e) || falloEstaCarga) return; // una página de error no trae tema
  estado.oscuro = Boolean(oscuro);
  guardar({ oscuro: estado.oscuro });
  ventana.setBackgroundColor(colores().fondo);
  vista.setBackgroundColor(colores().fondo);
  if (!MAC) ventana.setTitleBarOverlay(overlay());
  pintar();
});

// ─── Acciones y menú ────────────────────────────────────────────────────────
function zoom(paso) {
  const nivel = paso === 0 ? 0 : Math.max(-3, Math.min(4, (ajustes.zoom ?? 0) + paso));
  guardar({ zoom: nivel });
  web()?.setZoomLevel(nivel);
}

const acciones = {
  lista: pintar,
  atras: () => web()?.navigationHistory.goBack(),
  adelante: () => web()?.navigationHistory.goForward(),
  recargar: () => (estado.falla ? acciones.reintentar() : web()?.reload()),
  reintentar: () => { intento = 0; abrir(ultimaDireccion); },
  actualizar: () => salir(() => actualizador.quitAndInstall(true, true)),
  menu: () => {
    const { width } = ventana.getContentBounds();
    Menu.buildFromTemplate(plantilla()).popup({ window: ventana, x: Math.max(0, width - (MAC ? 240 : 380)), y: ALTO_BARRA });
  },
};
ipcMain.on('accion', (e, nombre) => {
  if (e.sender === ventana?.webContents && Object.hasOwn(acciones, nombre)) acciones[nombre]();
});

function plantilla() {
  return [
    { label: 'Ir al inicio', accelerator: 'Alt+Home', click: () => abrir(ORIGEN + reglas.INICIO) },
    { label: 'Volver a cargar', accelerator: 'CmdOrCtrl+R', click: acciones.recargar },
    { label: 'Imprimir…', accelerator: 'CmdOrCtrl+P', click: () => web()?.print() },
    { type: 'separator' },
    { label: 'Agrandar', accelerator: 'CmdOrCtrl+Plus', click: () => zoom(0.5) },
    { label: 'Achicar', accelerator: 'CmdOrCtrl+-', click: () => zoom(-0.5) },
    { label: 'Tamaño normal', accelerator: 'CmdOrCtrl+0', click: () => zoom(0) },
    { label: 'Pantalla completa', accelerator: MAC ? 'Ctrl+Cmd+F' : 'F11', click: () => ventana.setFullScreen(!ventana.isFullScreen()) },
    { type: 'separator' },
    { label: 'Abrir la carpeta de descargas', click: () => void shell.openPath(app.getPath('downloads')) },
    ...(app.isPackaged ? [{
      label: 'Abrir Nexara al encender la computadora', type: 'checkbox', checked: app.getLoginItemSettings(ALENCENDER).openAtLogin,
      click: (m) => app.setLoginItemSettings({ ...ALENCENDER, openAtLogin: m.checked }),
    }] : []),
    ...(MAC ? [] : [{
      label: 'Seguir recibiendo avisos al cerrar la ventana', type: 'checkbox', checked: ajustes.seguirAlCerrar,
      click: (m) => guardar({ seguirAlCerrar: m.checked }),
    }]),
    { type: 'separator' },
    ...(actualizador ? [{ label: 'Buscar actualizaciones', click: () => void buscarActualizacion(true) }] : []),
    { label: `Acerca de Nexara (${app.getVersion()})`, click: acercaDe },
    { label: 'Salir de Nexara', accelerator: 'CmdOrCtrl+Q', click: () => salir() },
  ];
}

function acercaDe() {
  void dialog.showMessageBox(ventana, {
    type: 'none', title: 'Nexara', message: 'Nexara para computadora',
    detail: `Versión ${app.getVersion()}`, buttons: ['Listo'], noLink: true,
    icon: nativeImage.createFromPath(path.join(PAGINAS, 'marca.png')),
  });
}

/** Cierra de verdad; si hay cambios sin guardar, la plataforma pregunta antes. */
function salir(despues = () => app.quit()) {
  const contenido = web();
  const fin = () => { saliendo = true; despues(); };
  if (!contenido) return fin();
  contenido.once('destroyed', fin);
  if (!ventana.isVisible()) return contenido.close();
  contenido.close({ waitForBeforeUnload: true });
  setTimeout(() => contenido.isDestroyed() || contenido.removeListener('destroyed', fin), 5000);
}

function crearBandeja() {
  if (MAC) return;
  bandeja = new Tray(path.join(PAGINAS, WINDOWS ? 'bandeja.ico' : 'marca.png'));
  bandeja.setToolTip('Nexara');
  bandeja.on('click', mostrar);
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Nexara', click: mostrar },
    { label: 'Salir', click: () => salir() },
  ]));
}

// ─── Actualizaciones ────────────────────────────────────────────────────────
let actualizador = null;
async function buscarActualizacion(preguntada) {
  try {
    const r = await actualizador.checkForUpdates();
    if (preguntada) {
      const nueva = Boolean(r?.isUpdateAvailable);
      void dialog.showMessageBox(ventana, {
        type: 'info', title: 'Nexara', buttons: ['Listo'], noLink: true,
        message: nueva ? `Hay una versión nueva: ${r.updateInfo.version}` : 'Tienes la versión más reciente',
        detail: nueva ? 'Se está descargando. Cuando esté lista, arriba verás «Actualizar y reiniciar».' : `Versión ${app.getVersion()}`,
      });
    }
  } catch (e) {
    console.error('Actualización:', e.message);
    if (preguntada) {
      void dialog.showMessageBox(ventana, {
        type: 'warning', title: 'Nexara', message: 'No se pudo buscar la actualización',
        detail: 'Revisa tu conexión e inténtalo más tarde.', buttons: ['Listo'], noLink: true,
      });
    }
  }
}
function prepararActualizaciones() {
  if (!app.isPackaged || !WINDOWS) return;
  actualizador = require('electron-updater').autoUpdater;
  actualizador.on('error', () => undefined); // ya se registra en buscarActualizacion
  actualizador.on('update-downloaded', () => { estado.actualizacion = true; pintar(); });
  void buscarActualizacion(false);
  setInterval(() => void buscarActualizacion(false), 4 * 60 * 60 * 1000);
}

// ─── Arranque ───────────────────────────────────────────────────────────────
app.on('second-instance', (_e, argumentos) => {
  const enlace = reglas.enlaceEnArgumentos(argumentos, ORIGEN);
  if (enlace) abrir(enlace);
  mostrar();
});
let enlaceInicial = null;
app.on('open-url', (e, enlace) => { // Mac
  e.preventDefault();
  const direccion = reglas.rutaDeEnlace(enlace, ORIGEN);
  if (!direccion) return;
  if (vista) { abrir(direccion); mostrar(); } else enlaceInicial = direccion;
});
app.on('activate', mostrar);
app.on('before-quit', () => { saliendo = true; });
app.on('window-all-closed', () => app.quit());

void app.whenReady().then(() => {
  prepararSesion();
  prepararActualizaciones();
  crearVentana();
  crearBandeja();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Nexara', submenu: plantilla() },
    ...(MAC ? [{ role: 'editMenu', label: 'Edición' }] : []),
  ]));
  abrir(enlaceInicial ?? reglas.enlaceEnArgumentos(process.argv, ORIGEN) ?? ORIGEN + reglas.INICIO);
  powerMonitor.on('resume', () => { if (estado.falla) acciones.reintentar(); });
});
