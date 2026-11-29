/**
 * Expediente de un registro: quién cambió qué, con su antes y su después.
 *
 * La bitácora general guarda cada petición, pero no el valor anterior (en producción, 0 renglones lo traen) y la mitad
 * son escrituras masivas sin id. Por eso no sirve para contestar «¿quién le cambió la fecha a esta actividad?» ni para
 * deshacer. El expediente guarda SOLO los campos que cada tipo declara como seguidos (`tipos-registro.ts`), y solo
 * cuando de verdad cambiaron.
 *
 * Este archivo es puro: compara y da forma. Guardar y leer lo hace `expediente.service.ts`.
 */
import { TIPOS_REGISTRO, normalizarTipo, type ClaveTipo } from '../registros/tipos-registro.js';

export type ClaseExpediente = 'cambio' | 'alta' | 'comentario' | 'sistema';
/** De dónde vino el cambio. `regla` e `ia` son los motores automáticos. */
export type OrigenExpediente = 'web' | 'app' | 'regla' | 'ia' | 'sistema';

export type CambioDeCampo = { antes: ValorSeguido; despues: ValorSeguido };
export type ValorSeguido = string | number | boolean | null;

/** Largo máximo de un texto guardado. */
export const MAX_TEXTO_SEGUIDO = 300;
/** Nombres de campo que jamás se guardan aunque alguien los declare por error. */
const NUNCA = /pass|secret|token|hash|mfa|clabe|cuenta|tarjeta|card|curp|nss/i;

/** Un valor comparable y guardable: fechas a ISO, decimales a número o texto, objetos a JSON corto. */
export function valorSeguido(valor: unknown): ValorSeguido {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'boolean') return valor;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  if (typeof valor === 'bigint') return valor.toString();
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString();
  if (typeof valor === 'string') return valor.length > MAX_TEXTO_SEGUIDO ? `${valor.slice(0, MAX_TEXTO_SEGUIDO)}…` : valor;
  // Decimal de Prisma y parecidos: se guardan por su texto.
  const texto = typeof (valor as { toFixed?: unknown }).toFixed === 'function' || typeof (valor as { toNumber?: unknown }).toNumber === 'function'
    ? String(valor)
    : (() => {
        try {
          return JSON.stringify(valor) ?? '';
        } catch {
          return '';
        }
      })();
  return texto.length > MAX_TEXTO_SEGUIDO ? `${texto.slice(0, MAX_TEXTO_SEGUIDO)}…` : texto;
}

/**
 * Qué campos seguidos cambiaron entre `antes` y `despues`. Solo compara los campos que vienen en LOS DOS objetos: si
 * quien llama no leyó un campo, no se inventa un cambio. Devuelve `null` si no cambió nada que se siga.
 */
export function diffSeguido(
  tipo: unknown,
  antes: Record<string, unknown> | null | undefined,
  despues: Record<string, unknown> | null | undefined,
): Record<string, CambioDeCampo> | null {
  const clave = normalizarTipo(tipo);
  if (!clave || !antes || !despues) return null;
  const cambios: Record<string, CambioDeCampo> = {};
  for (const campo of TIPOS_REGISTRO[clave].camposSeguidos as readonly string[]) {
    if (NUNCA.test(campo)) continue;
    if (!(campo in antes) || !(campo in despues)) continue;
    const a = valorSeguido(antes[campo]);
    const d = valorSeguido(despues[campo]);
    if (a !== d) cambios[campo] = { antes: a, despues: d };
  }
  return Object.keys(cambios).length ? cambios : null;
}

/** Lo que se guarda en la fila (columna `changes`). `v` permite cambiar la forma más adelante sin romper lo viejo. */
export type FilaExpediente = {
  v: 1;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  campos?: Record<string, CambioDeCampo>;
  nota?: string;
  /** Qué regla o función automática lo hizo, si aplica. */
  motor?: string;
};

export type EntradaExpediente = {
  id: number;
  at: string;
  tipo: ClaveTipo;
  registroId: number;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  autor: { id: number; nombre: string } | null;
  campos: Array<{ campo: string; antes: ValorSeguido; despues: ValorSeguido }>;
  nota: string | null;
  motor: string | null;
};

const CLASES: readonly ClaseExpediente[] = ['cambio', 'alta', 'comentario', 'sistema'];
const ORIGENES: readonly OrigenExpediente[] = ['web', 'app', 'regla', 'ia', 'sistema'];

/** Una fila guardada → una entrada para mostrar. Tolera basura: lo que no tiene la forma v1 da `null`. */
export function leerFilaExpediente(fila: {
  id: number;
  createdAt: Date;
  entityType: string;
  entityId: number;
  changes: unknown;
  user?: { id: number; nombre: string } | null;
}): EntradaExpediente | null {
  const tipo = normalizarTipo(fila.entityType);
  const c = fila.changes as Partial<FilaExpediente> | null;
  if (!tipo || !c || typeof c !== 'object' || c.v !== 1) return null;
  if (!CLASES.includes(c.clase as ClaseExpediente)) return null;
  const campos: EntradaExpediente['campos'] = [];
  if (c.campos && typeof c.campos === 'object') {
    for (const [campo, cambio] of Object.entries(c.campos)) {
      if (!cambio || typeof cambio !== 'object') continue;
      campos.push({ campo, antes: valorSeguido((cambio as CambioDeCampo).antes), despues: valorSeguido((cambio as CambioDeCampo).despues) });
    }
  }
  return {
    id: fila.id,
    at: fila.createdAt.toISOString(),
    tipo,
    registroId: fila.entityId,
    clase: c.clase as ClaseExpediente,
    origen: ORIGENES.includes(c.origen as OrigenExpediente) ? (c.origen as OrigenExpediente) : 'sistema',
    autor: fila.user ? { id: fila.user.id, nombre: fila.user.nombre } : null,
    campos,
    nota: typeof c.nota === 'string' && c.nota ? c.nota : null,
    motor: typeof c.motor === 'string' && c.motor ? c.motor : null,
  };
}

/** El valor que tenía un campo ANTES del último cambio registrado (para deshacer). `undefined` si no hay cambio. */
export function valorAnterior(entradas: readonly EntradaExpediente[], campo: string): ValorSeguido | undefined {
  // `entradas` viene de la más reciente a la más vieja.
  for (const e of entradas) {
    const c = e.campos.find((x) => x.campo === campo);
    if (c) return c.antes;
  }
  return undefined;
}
