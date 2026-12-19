/**
 * Nexi hace cosas, no solo contesta (Adam, 19-12-2026): «arroben a Nexi y le digan haz un PDF de resumen de lo que se ha
 * trabajado en IPADE y compártelo por este medio, o en privado, o en tal chat, o déjamelo en Mis documentos».
 *
 * Aquí se lee el pedido con reglas, sin IA: de qué (el tema), de cuándo (el periodo) y a dónde va (los destinos). Así
 * el pedido no gasta tokens; la IA solo escribe el párrafo de arriba del informe. Puro: sin Nest ni Prisma.
 */
import { normalizarTexto } from '../texto.js';

export type DestinoPdf =
  | { tipo: 'aqui' }
  | { tipo: 'privado' }
  | { tipo: 'mis-documentos' }
  | { tipo: 'canal'; nombre: string }
  | { tipo: 'persona'; nombre: string };

export type Periodo = { desde: Date | null; hasta: Date; texto: string };

export type PedidoDocumento = {
  /** Lo que se resume: un cliente, proyecto o sitio («IPADE»). */
  tema: string;
  periodo: Periodo;
  destinos: DestinoPdf[];
};

/** «Compártelo en #obras», «déjalo en mis documentos»: lo pide sobre el último PDF que le hizo Nexi. */
export type PedidoCompartir = { destinos: DestinoPdf[] };

const DIA = 24 * 3600 * 1000;

const VERBO = /\b(?:haz|hazme|hagas|genera|generame|arma|armame|prepara|preparame|saca|sacame|crea|creame|elabora|dame|mandame|necesito|quiero)\b/;
const OBJETO = /\b(?:pdf|resumen|informe|reporte)\b/;

const DESTINO_TEXTO = /\b(?:y\s+)?(?:compart\w*|manda\w*|envia\w*|pas[ae](?!d)\w*|dej\w*|guard\w*|sub[ei]\w*|pon\w*)\b/;

/** El periodo en palabras de la persona. Sin periodo: los últimos 90 días (lo que «se ha trabajado»). */
export function periodoDe(n: string, ahora: Date = new Date()): Periodo {
  const hoy0 = inicioDelDiaMx(ahora);
  const ultimos = /\bultim[oa]s?\s+(\d{1,3})\s+(dias|semanas|meses)\b/.exec(n);
  if (ultimos) {
    const k = Number(ultimos[1]);
    const dias = ultimos[2] === 'dias' ? k : ultimos[2] === 'semanas' ? k * 7 : k * 30;
    return { desde: new Date(hoy0.getTime() - (dias - 1) * DIA), hasta: ahora, texto: `últimos ${k} ${ultimos[2] === 'dias' ? 'días' : ultimos[2]}` };
  }
  if (/\bhoy\b/.test(n)) return { desde: hoy0, hasta: ahora, texto: 'hoy' };
  if (/\bayer\b/.test(n)) return { desde: new Date(hoy0.getTime() - DIA), hasta: hoy0, texto: 'ayer' };
  if (/\bsemana pasada\b/.test(n)) {
    const lunes = lunesDe(hoy0);
    return { desde: new Date(lunes.getTime() - 7 * DIA), hasta: lunes, texto: 'la semana pasada' };
  }
  if (/\b(?:esta|la) semana\b/.test(n)) return { desde: lunesDe(hoy0), hasta: ahora, texto: 'esta semana' };
  if (/\bmes pasado\b/.test(n)) {
    const inicio = inicioDeMes(hoy0);
    const anterior = inicioDeMes(new Date(inicio.getTime() - DIA));
    return { desde: anterior, hasta: inicio, texto: 'el mes pasado' };
  }
  if (/\b(?:este|el) mes\b/.test(n)) return { desde: inicioDeMes(hoy0), hasta: ahora, texto: 'este mes' };
  if (/\b(?:este|el) ano\b/.test(n)) {
    const y = Number(fechaMx(hoy0).slice(0, 4));
    return { desde: new Date(`${y}-01-01T06:00:00Z`), hasta: ahora, texto: `${y}` };
  }
  if (/\b(?:todo|siempre|desde el inicio|historico|completo)\b/.test(n)) return { desde: null, hasta: ahora, texto: 'todo el historial' };
  return { desde: new Date(hoy0.getTime() - 89 * DIA), hasta: ahora, texto: 'últimos 90 días' };
}

/**
 * Los destinos, en el orden en que se piden. «aquí / por este medio / en este chat» es el canal donde se pidió;
 * «en privado» es su chat con Nexi; «en #obras» o «en el chat de Obras» es un canal suyo; «a Raúl» o «en privado a
 * Raúl» es un mensaje directo.
 */
export function destinosDe(original: string): DestinoPdf[] {
  const n = normalizarTexto(original);
  const salida: DestinoPdf[] = [];
  const agregar = (d: DestinoPdf) => {
    if (!salida.some((x) => JSON.stringify(x) === JSON.stringify(d))) salida.push(d);
  };
  if (/\bmis documentos\b|\bmodulo de documentos\b|\ben documentos\b|\bdocumentos\b.*\bmios?\b/.test(n)) agregar({ tipo: 'mis-documentos' });
  // Canal escrito con #: se toma tal cual del texto original (respeta mayúsculas y acentos).
  for (const m of original.matchAll(/#([\p{L}\p{N}_-]{2,40})/gu)) agregar({ tipo: 'canal', nombre: m[1]! });
  const canal = /\b(?:en|al|por)\s+(?:el\s+)?(?:chat|grupo|canal)\s+(?:de\s+(?:la\s+|los\s+|las\s+|el\s+)?)?([a-z0-9][a-z0-9 _-]{1,38}?)(?=\s+(?:y|tambien|porfa|por favor)\b|$)/.exec(n);
  if (canal && !/^(?:este|esta|aqui|privado)$/.test(canal[1]!.trim())) agregar({ tipo: 'canal', nombre: canal[1]!.trim() });
  const persona =
    /\b(?:en privado|por privado|por inbox|por dm|directo|mandaselo|enviaselo|pasaselo|compartelo|compartelos|mandalo|envialo|pasalo)\s+(?:a|con)\s+([a-z][a-z ]{1,40}?)(?=\s+(?:y|tambien|porfa|por favor|en|por)\b|$)/.exec(
      n,
    );
  if (persona && !/^(?:mi|mis|este|todos|el grupo|nadie)\b/.test(persona[1]!)) agregar({ tipo: 'persona', nombre: persona[1]!.trim() });
  else if (/\b(?:en privado|por privado|solo a mi|a mi privado|mandamelo|enviamelo|pasamelo|para mi)\b/.test(n)) agregar({ tipo: 'privado' });
  if (/\b(?:aqui|por este medio|en este chat|en este grupo|en el grupo|al grupo|con el grupo|con todos|a todos)\b/.test(n)) agregar({ tipo: 'aqui' });
  return salida;
}

/** «Haz un PDF de resumen de lo que se ha trabajado en IPADE y compártelo aquí». `null` si no es un pedido de PDF. */
export function detectarPedidoDocumento(original: string, ahora: Date = new Date()): PedidoDocumento | null {
  const n = normalizarTexto(original);
  if (!OBJETO.test(n) || !VERBO.test(n)) return null;
  // Lo que va después de «de lo trabajado en / sobre / del proyecto…» hasta el destino o el periodo.
  const corte = n.search(DESTINO_TEXTO);
  const cabeza = corte > 0 ? n.slice(0, corte) : n;
  const m =
    /\b(?:trabajad[oa]s?|hecho|avance|avances|actividades|pendientes|trabajo)\s+(?:en|con|para|de|del|de la)\s+(?:el\s+|la\s+|los\s+|las\s+)?(?:proyecto\s+|cliente\s+|sitio\s+|sucursal\s+)?(.+)$/.exec(
      cabeza,
    ) ?? /\b(?:sobre|acerca de|del proyecto|del cliente|de la sucursal|del sitio)\s+(?:el\s+|la\s+)?(.+)$/.exec(cabeza);
  const tema = limpiarTema(m?.[1] ?? '');
  if (!tema) return null;
  return { tema, periodo: periodoDe(n, ahora), destinos: destinosDe(original) };
}

/** «Compártelo en #obras», «déjalo también en mis documentos», «mándaselo a Raúl» (sobre el último PDF). */
export function detectarPedidoCompartir(original: string): PedidoCompartir | null {
  const n = normalizarTexto(original);
  if (!/^(?:y\s+)?(?:tambien\s+)?(?:compart|mand|envi|pas|dej|guard|sub)\w*(?:lo|la|los|melo|mela|selo|sela)\b/.test(n)) return null;
  const destinos = destinosDe(original);
  return destinos.length ? { destinos } : null;
}

function limpiarTema(crudo: string): string {
  return crudo
    .replace(
      /\s*\b(?:(?:de|del|en|durante|para)\s+)?(?:(?:los|las|el|la)\s+)?(?:(?:esta|la|este|el)\s+(?:semana|mes|ano)|semana pasada|mes pasado|ultim[oa]s?\s+\d+\s+\w+|hoy|ayer|todo el historial)\b.*$/,
      '',
    )
    .replace(/\b(?:en pdf|pdf|porfa|por favor|gracias)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

// ── fechas en el día de México (sin depender del huso del servidor) ──

function fechaMx(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** México sin horario de verano desde 2022: UTC−6. */
function inicioDelDiaMx(d: Date): Date {
  return new Date(`${fechaMx(d)}T06:00:00Z`);
}

function lunesDe(dia0: Date): Date {
  const dow = new Date(`${fechaMx(dia0)}T12:00:00Z`).getUTCDay();
  return new Date(dia0.getTime() - ((dow + 6) % 7) * DIA);
}

function inicioDeMes(dia0: Date): Date {
  return new Date(`${fechaMx(dia0).slice(0, 7)}-01T06:00:00Z`);
}
