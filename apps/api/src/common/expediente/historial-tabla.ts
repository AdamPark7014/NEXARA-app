/**
 * El historial en su tabla propia (`historial_registros`): piezas que usa `ExpedienteService` y que no dependen de
 * Nest ni de Prisma. Interruptor `piloto.historial_tabla` (`PUT /api/settings`, categoría `piloto`):
 *
 *   - `apagado` (fábrica): igual que siempre. Se guarda y se lee de `audit_logs` (filas `EXP`). La tabla ni se toca.
 *   - `observar`: se guarda en LOS DOS lados con la misma `createdAt`; se sigue leyendo de `audit_logs`. Sirve para
 *     comparar. Si la tabla falla, la fila de `audit_logs` ya quedó y la persona no se entera.
 *   - `activo`: se guarda y se lee SOLO de la tabla. Si la tabla no existe o falla, se avisa una vez en el log y todo
 *     sigue por `audit_logs` (esa escritura queda en la bitácora; ver `copiar-historial.ts` para pasarla a la tabla).
 *
 * Bajar de `activo` no es gratis: lo escrito en la tabla deja de verse. El procedimiento está en `copiar-historial.ts`.
 */
import { CLAVE_ENVIO_EN_CAMPOS, type CambioDeCampo, type ClaseExpediente, type OrigenExpediente } from './expediente.js';

/** Interruptor del historial en su tabla. Sin fila: `apagado`. */
export const CLAVE_HISTORIAL_TABLA = 'piloto.historial_tabla';

/** Lo que se escribe en `historial_registros` (Prisma: `historialRegistro.create({ data })`). */
export type DatosHistorial = {
  companyId: number;
  tipo: string;
  registroId: number;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  autorId: number | null;
  /** `{ campo: { antes, despues } }`; en una nota con clave de envío, `{ _claveEnvio: huella }`. Ausente = NULL. */
  campos?: Record<string, CambioDeCampo> | Record<typeof CLAVE_ENVIO_EN_CAMPOS, string>;
  nota: string | null;
  motor: string | null;
  createdAt: Date;
};

/**
 * Arma lo que va a la tabla, con la MISMA hora que la fila de `audit_logs` cuando se escribe en las dos (la copia de
 * ida y la de vuelta deduplican por empresa, tipo, registro, hora, clase y autor). Sin empresa no hay fila: la columna
 * es NOT NULL, y una fila sin empresa no la vería nadie (todas las lecturas filtran por una empresa real).
 */
export function datosParaTabla(a: {
  companyId: number | null | undefined;
  tipo: string;
  registroId: number;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  autorId?: number | null | undefined;
  campos?: Record<string, CambioDeCampo> | null | undefined;
  nota?: string | null | undefined;
  motor?: string | null | undefined;
  /** Huella de la `Idempotency-Key` de una nota. Se guarda en `campos`, nunca en una columna que se muestre. */
  claveEnvio?: string | undefined;
  createdAt: Date;
}): DatosHistorial | null {
  if (a.companyId == null || !Number.isInteger(a.companyId) || a.companyId <= 0) return null;
  const campos = a.claveEnvio && a.clase === 'comentario' ? { [CLAVE_ENVIO_EN_CAMPOS]: a.claveEnvio } : a.campos;
  return {
    companyId: a.companyId,
    tipo: a.tipo,
    registroId: a.registroId,
    clase: a.clase,
    origen: a.origen,
    autorId: a.autorId ?? null,
    ...(campos ? { campos } : {}),
    nota: a.nota ? a.nota : null,
    motor: a.motor ? String(a.motor).slice(0, 80) : null,
    createdAt: a.createdAt,
  };
}

/** Qué se estaba haciendo con la tabla cuando falló (sale en el aviso del log). */
export type OperacionDeTabla = 'escribir' | 'leer' | 'espejo';

/**
 * La tabla nueva falló (no existe todavía, la base la rechazó, se cayó la conexión…). `ExpedienteService` la atrapa
 * y sigue por `audit_logs`; ningún otro código debe verla salir. Guarda la causa, pero su mensaje no lleva texto de la
 * base (podría traer datos): solo la operación y el código.
 */
export class FallaDeTablaHistorial extends Error {
  readonly operacion: OperacionDeTabla;
  readonly codigo: string;
  readonly causa: unknown;

  constructor(operacion: OperacionDeTabla, causa: unknown) {
    const codigo = codigoDeError(causa);
    super(`historial_registros no respondió al ${operacion} (${codigo})`);
    this.name = 'FallaDeTablaHistorial';
    this.operacion = operacion;
    this.codigo = codigo;
    this.causa = causa;
  }
}

/** `P2021` (Prisma: la tabla no existe), `42P01` (Postgres, por SQL crudo), o el nombre del error. */
export function codigoDeError(e: unknown): string {
  const x = e as { code?: unknown; meta?: { code?: unknown }; name?: unknown } | null | undefined;
  const codigo = typeof x?.code === 'string' && x.code ? x.code : typeof x?.meta?.code === 'string' && x.meta.code ? x.meta.code : null;
  return codigo ?? (typeof x?.name === 'string' && x.name ? x.name : 'error');
}
