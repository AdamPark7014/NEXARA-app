/**
 * Revisión previa de evidencia (Adam, 20-12-2026, maqueta «Revisión previa de evidencia con IA»: «si obvio
 * perfeccionalo»). Antes de que el jefe abra la bandeja, cada evidencia pendiente queda en «Revísalo» o «Se ve bien».
 *
 * Reparto, para gastar casi nada:
 * - La REGLA (sin IA) cuenta lo que se puede contar: fotos pedidas por campo, foto de entrada y de salida, y si se
 *   entregó dentro de la actividad (no después de su límite).
 * - La IA (Haiku, fotos chicas) solo mira lo que el código no ve: si una foto está borrosa o no corresponde a lo
 *   que se pidió. Corre una vez por envío, en segundo plano, y su lectura se guarda.
 * - La IA sugiere; la decisión y las estrellas siguen siendo del jefe. Nada se aprueba solo.
 *
 * Módulo puro (para el servicio, la bandeja y las pruebas).
 */
import { etiquetaMomento, type Momento } from '../../activities/evidence/evidence-fields.helpers.js';

export type CampoPrerevision = { nombre: string; momentos: string[]; subidos: string[] };

export type HechosPrerevision = {
  campos: CampoPrerevision[];
  tieneEntrada: boolean;
  tieneSalida: boolean;
  /** Fotos libres (actividades sin campos). */
  fotosLibres: number;
  enviadaAt: Date | null;
  limite: Date | null;
};

/** Lo que la IA dijo de cada foto que miró (guardado en `activity_evidence.prerevision`). */
export type FotoLeida = { etiqueta: string; borrosa: boolean; noCorresponde: boolean; nota: string };

export type LecturaIa = { fotos: FotoLeida[]; at: string; v?: number };

export type Prerevision = {
  estado: 'revisalo' | 'bien';
  /** Frases cortas para el jefe, en orden de importancia. Con «bien», lo que sí se revisó. */
  motivos: string[];
  /** Qué la decidió: la regla sola, o la regla más la mirada de la IA. `iaPendiente`: la IA aún no la ve. */
  fuente: 'regla' | 'regla+ia';
  iaPendiente: boolean;
};

/** Holgura antes de decir «entregó tarde»: la hora del teléfono y la del servidor no siempre cuadran. */
export const HOLGURA_TARDE_MIN = 15;

const HORA_MX = new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Mexico_City' });

function etiquetaDe(campo: string, momento: string): string {
  const m = ['ANTES', 'EN_PROGRESO', 'DESPUES'].includes(momento) ? etiquetaMomento(momento as Momento) : momento.toLowerCase();
  return `${campo} · ${m}`;
}

/** Las fotos que faltan, por campo y momento («Cámara 3 · después»). */
export function fotosFaltantes(campos: CampoPrerevision[]): string[] {
  const faltan: string[] = [];
  for (const c of campos) {
    for (const m of c.momentos) if (!c.subidos.includes(m)) faltan.push(etiquetaDe(c.nombre, m));
  }
  return faltan;
}

/** Cuántas fotos se pidieron y cuántas llegaron (campos), para la frase de «Se ve bien». */
export function conteoFotos(campos: CampoPrerevision[]): { pedidas: number; subidas: number } {
  let pedidas = 0;
  let subidas = 0;
  for (const c of campos) {
    pedidas += c.momentos.length;
    subidas += c.momentos.filter((m) => c.subidos.includes(m)).length;
  }
  return { pedidas, subidas };
}

/** La regla y, si ya la hay, la lectura de la IA, en un solo veredicto. */
export function prerevisar(h: HechosPrerevision, ia: LecturaIa | null): Prerevision {
  const motivos: string[] = [];
  const faltan = fotosFaltantes(h.campos);
  if (!h.tieneSalida) motivos.push('Falta la foto de salida.');
  if (!h.tieneEntrada) motivos.push('Falta la foto de entrada.');
  if (faltan.length === 1) motivos.push(`Falta la foto ${faltan[0]}.`);
  else if (faltan.length > 1) motivos.push(`Faltan ${faltan.length} fotos: ${faltan.slice(0, 3).join(', ')}${faltan.length > 3 ? '…' : '.'}`);
  const { pedidas, subidas } = conteoFotos(h.campos);
  if (pedidas === 0 && h.fotosLibres === 0) motivos.push('No trae fotos del trabajo.');
  if (h.enviadaAt && h.limite && h.enviadaAt.getTime() - h.limite.getTime() > HOLGURA_TARDE_MIN * 60_000) {
    motivos.push(`Se entregó a las ${HORA_MX.format(h.enviadaAt)}, después del límite (${HORA_MX.format(h.limite)}).`);
  }
  for (const f of ia?.fotos ?? []) {
    const nota = f.nota.trim();
    if (f.noCorresponde) motivos.push(nota ? `${f.etiqueta}: ${nota}` : `La foto ${f.etiqueta} no parece lo que se pidió.`);
    else if (f.borrosa) motivos.push(`La foto ${f.etiqueta} está borrosa.`);
  }
  if (motivos.length) {
    return { estado: 'revisalo', motivos, fuente: ia ? 'regla+ia' : 'regla', iaPendiente: !ia };
  }
  const bien: string[] = [];
  if (pedidas > 0) bien.push(`Están las ${subidas} fotos pedidas${ia ? ' y se ven claras' : ''}.`);
  else bien.push(`Trae ${h.fotosLibres} ${h.fotosLibres === 1 ? 'foto' : 'fotos'} del trabajo${ia ? ' y se ven claras' : ''}.`);
  bien.push(h.limite ? 'Entrada y salida registradas; hora dentro de la actividad.' : 'Entrada y salida registradas.');
  return { estado: 'bien', motivos: bien, fuente: ia ? 'regla+ia' : 'regla', iaPendiente: !ia };
}

// ── La parte de la IA ─────────────────────────────────────────────────────────────────────────────

/** A lo más 4 fotos por evidencia: la IA solo mira las de los campos (o las libres) y la de salida. */
export const MAX_FOTOS_IA = 4;
/** Ancho al que se achica cada foto antes de mandarla (barato y suficiente para ver si está borrosa). */
export const ANCHO_FOTO_IA = 512;

export const CONFIG_PRERREVISION = {
  modelo: 'claude-haiku-5-5',
  esfuerzo: 'low' as const,
  pensar: false,
  maxTokens: 400,
  timeoutMs: 20_000,
  reintentos: 0,
};

/**
 * Versión de la lectura guardada. Al cambiar el prompt o las fotos que se mandan, se sube: las lecturas de otra
 * versión cuentan como «sin lectura» y la tarea las vuelve a mirar.
 * v2 (21-12-2026): sin la foto de salida (es la selfie de asistencia) y con el trabajo de oficina en el prompt; la v1
 * marcó «Revísalo» las 16 primeras de producción.
 */
export const VERSION_PRERREVISION = 2;

/** Las fotos libres no tienen un «qué se pidió»: solo pueden salir borrosas. */
const ES_FOTO_LIBRE = /^Foto del trabajo \d+$/;

export const PROMPT_PRERREVISION = `Revisas fotos de evidencia del personal de NEXARA (empresa mexicana de seguridad electrónica: CCTV, control de acceso, redes, cableado, mantenimiento). Hay trabajo de campo (instalar, revisar, mantener equipo en sitio) y trabajo de oficina (supervisión, compras, cotizaciones, facturas, videollamadas, reportes). Cada foto llega con su etiqueta: lo que se pidió fotografiar y el momento (antes, en progreso, después), o «Foto del trabajo N» si es una foto libre.

Para cada foto, en el mismo orden, di solo tres cosas:
- borrosa: true solo si está tan movida, desenfocada u oscura que no se distingue nada. Una foto algo imperfecta pero legible NO es borrosa. Una captura de pantalla nítida nunca es borrosa.
- noCorresponde: true solo si la etiqueta pide algo concreto y la foto claramente muestra otra cosa (se pidió el rack y se ve un techo o un piso). En trabajo de oficina, capturas de pantalla, documentos, sistemas, correos, hojas de cálculo y videollamadas SÍ son evidencia válida. Una persona en la foto no la hace inválida. Con «Foto del trabajo N» siempre false. Si hay cualquier duda, false.
- nota: si alguna de las dos es true, una frase de máximo 90 caracteres que diga qué se ve («La foto muestra un techo, no el rack»). Si no, cadena vacía.

No califiques la calidad del trabajo ni inventes datos: solo si la foto sirve como evidencia de lo pedido. Lo normal es que todo esté bien.`;

export const ESQUEMA_PRERREVISION: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['fotos'],
  properties: {
    fotos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['borrosa', 'noCorresponde', 'nota'],
        properties: {
          borrosa: { type: 'boolean' },
          noCorresponde: { type: 'boolean' },
          nota: { type: 'string' },
        },
      },
    },
  },
};

export function peticionPrerevision(titulo: string, etiquetas: string[], tipo?: string | null) {
  const lista = etiquetas.map((e, i) => `${i + 1}. ${e}`).join('\n');
  const linea = tipo ? `\nTipo de actividad: ${tipo.trim().slice(0, 60)}` : '';
  return {
    sistema: [PROMPT_PRERREVISION],
    usuario: `Actividad: ${titulo.trim().slice(0, 160)}${linea}\nFotos, en orden:\n${lista}`,
    esquema: ESQUEMA_PRERREVISION,
    modelo: CONFIG_PRERREVISION.modelo,
    esfuerzo: CONFIG_PRERREVISION.esfuerzo,
    pensar: CONFIG_PRERREVISION.pensar,
    maxTokens: CONFIG_PRERREVISION.maxTokens,
    timeoutMs: CONFIG_PRERREVISION.timeoutMs,
    reintentos: CONFIG_PRERREVISION.reintentos,
  };
}

/** Solo lo válido y en el orden de las etiquetas; lo raro cuenta como «se ve bien» (la IA nunca bloquea). */
export function limpiarLecturaIa(datos: unknown, etiquetas: string[], ahora: Date = new Date()): LecturaIa {
  const crudas = Array.isArray((datos as { fotos?: unknown })?.fotos) ? ((datos as { fotos: unknown[] }).fotos) : [];
  const fotos: FotoLeida[] = etiquetas.map((etiqueta, i) => {
    const f = (crudas[i] ?? {}) as Record<string, unknown>;
    return {
      etiqueta,
      borrosa: f.borrosa === true,
      noCorresponde: f.noCorresponde === true && !ES_FOTO_LIBRE.test(etiqueta),
      nota: String(f.nota ?? '').replace(/\s+/g, ' ').trim().slice(0, 120),
    };
  });
  for (const f of fotos) if (!f.borrosa && !f.noCorresponde) f.nota = '';
  return { fotos, at: ahora.toISOString(), v: VERSION_PRERREVISION };
}

/** Lee lo guardado en la columna; algo que no tenga la forma esperada vale como «sin lectura». */
export function lecturaGuardada(valor: unknown): LecturaIa | null {
  const v = valor as { fotos?: unknown; at?: unknown; v?: unknown } | null;
  if (!v || !Array.isArray(v.fotos) || typeof v.at !== 'string' || v.v !== VERSION_PRERREVISION) return null;
  return {
    at: v.at,
    v: VERSION_PRERREVISION,
    fotos: v.fotos.map((f: any) => ({
      etiqueta: String(f?.etiqueta ?? ''),
      borrosa: f?.borrosa === true,
      noCorresponde: f?.noCorresponde === true,
      nota: String(f?.nota ?? ''),
    })),
  };
}

/**
 * Qué fotos ve la IA, con su etiqueta: primero las de los campos (de esta persona), luego las libres. Máximo
 * [MAX_FOTOS_IA]. Las fotos de entrada y salida no van: son la selfie de asistencia, no el trabajo (la regla ya
 * revisa que existan).
 */
export function fotosParaIa(
  campos: Array<{ nombre: string; fotos: Array<{ momento: string; url: string }> }>,
  libres: string[],
): Array<{ etiqueta: string; url: string }> {
  const lista: Array<{ etiqueta: string; url: string }> = [];
  for (const c of campos) for (const f of c.fotos) lista.push({ etiqueta: etiquetaDe(c.nombre, f.momento), url: f.url });
  libres.forEach((url, i) => lista.push({ etiqueta: `Foto del trabajo ${i + 1}`, url }));
  return lista.filter((x) => x.url).slice(0, MAX_FOTOS_IA);
}
