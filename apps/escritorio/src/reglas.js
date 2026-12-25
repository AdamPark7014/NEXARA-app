'use strict';
// Decisiones de la app que no dependen de Electron; se prueban en test/reglas.spec.js.

const ORIGEN = 'https://app.nexara.com.mx';
const INICIO = '/erp/inicio';

function url(texto, base) {
  try {
    return new URL(texto, base);
  } catch {
    return null;
  }
}

/** ¿Esta dirección es de la plataforma? Solo ella tiene permisos y se queda dentro de la ventana. */
function esPlataforma(texto, origen = ORIGEN) {
  return url(texto)?.origin === origen;
}

/** Qué hacer con una dirección que pide abrirse: 'dentro', 'archivo' (PDF en su ventana), 'fuera' o 'no'. */
function destino(texto, origen = ORIGEN) {
  if (!texto || texto === 'about:blank') return 'archivo';
  const u = url(texto);
  if (!u) return 'no';
  if (u.protocol === 'blob:') return u.origin === origen ? 'archivo' : 'no';
  if (u.origin === origen) return 'dentro';
  return ['https:', 'http:', 'mailto:', 'tel:'].includes(u.protocol) ? 'fuera' : 'no';
}

/** `nexara://erp/chat?x=1` → la misma ruta en la plataforma. Cualquier otra cosa → null. */
function rutaDeEnlace(texto, origen = ORIGEN) {
  const m = /^nexara:\/\/([^\s\\]*)$/i.exec(String(texto ?? ''));
  if (!m) return null;
  const u = url(`/${m[1].replace(/^\/+/, '')}`, origen);
  return u && u.origin === origen ? u.href : null;
}

/** El enlace nexara:// que Windows pasa al abrir la app, si viene alguno. */
function enlaceEnArgumentos(argumentos, origen = ORIGEN) {
  for (const a of argumentos ?? []) {
    const r = rutaDeEnlace(a, origen);
    if (r) return r;
  }
  return null;
}

/** La posición guardada solo sirve si esa pantalla sigue conectada. */
function ventanaVisible(guardada, pantallas) {
  if (!guardada || !(guardada.width >= 400) || !(guardada.height >= 300)) return null;
  const cabe = (pantallas ?? []).some((p) => {
    const ancho = Math.min(guardada.x + guardada.width, p.x + p.width) - Math.max(guardada.x, p.x);
    const barraALaVista = guardada.y >= p.y - 10 && guardada.y < p.y + p.height - 40;
    return ancho >= 120 && barraALaVista;
  });
  return cabe ? guardada : null;
}

/** Texto del globo de pendientes. */
function textoPendientes(n) {
  const v = Math.floor(Number(n));
  if (!(v > 0)) return '';
  return v > 9 ? '9+' : String(v);
}

/** Espera antes de reintentar la conexión: 3, 6, 12, 24 y de ahí cada 30 segundos. */
function esperaReintento(intento) {
  return Math.min(30, 3 * 2 ** Math.max(0, intento)) * 1000;
}

module.exports = {
  ORIGEN, INICIO, esPlataforma, destino, rutaDeEnlace, enlaceEnArgumentos, ventanaVisible, textoPendientes, esperaReintento,
};
