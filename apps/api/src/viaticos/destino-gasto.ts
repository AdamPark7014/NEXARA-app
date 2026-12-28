/**
 * Reglas de destino y rubros de viáticos y gastos operativos (Adam, 13-12-2026):
 * «en viáticos vendría igual separado proyecto, servicio, o por ejemplo operativo»; rubros por omisión
 * hospedaje, herramienta, comidas y casetas, y sin casetas ni hospedaje si no es foráneo.
 * La regla vive aquí; web y apps la consumen por `GET /viatics/panel/rubros`.
 */
import { BadRequestException } from '@nestjs/common';

export const DESTINOS_GASTO = ['PROYECTO', 'SERVICIO', 'OPERATIVO'] as const;
export type DestinoGasto = (typeof DESTINOS_GASTO)[number];

export const ETIQUETA_DESTINO: Record<DestinoGasto, string> = {
  PROYECTO: 'Proyecto',
  SERVICIO: 'Servicio',
  OPERATIVO: 'Operativo',
};

export type RubroGasto = { clave: string; etiqueta: string; soloForaneo: boolean };

/** Rubros por omisión, en el orden en que se ofrecen. Las claves son las que ya guarda `viaticos.categoria`. */
export const RUBROS_GASTO: readonly RubroGasto[] = [
  { clave: 'ALIMENTACION', etiqueta: 'Comidas', soloForaneo: false },
  { clave: 'COMBUSTIBLE', etiqueta: 'Gasolina', soloForaneo: false },
  { clave: 'HERRAMIENTA', etiqueta: 'Herramienta y material', soloForaneo: false },
  { clave: 'TRANSPORTE', etiqueta: 'Transporte', soloForaneo: false },
  { clave: 'HOSPEDAJE', etiqueta: 'Hospedaje', soloForaneo: true },
  { clave: 'CASETA', etiqueta: 'Casetas', soloForaneo: true },
  { clave: 'OTROS', etiqueta: 'Otros', soloForaneo: false },
];

export function rubrosPara(foraneo: boolean): RubroGasto[] {
  return RUBROS_GASTO.filter((r) => foraneo || !r.soloForaneo);
}

export function esDestino(v: unknown): v is DestinoGasto {
  return typeof v === 'string' && (DESTINOS_GASTO as readonly string[]).includes(v);
}

export type DestinoEntrada = {
  destino?: unknown;
  proyectoId?: unknown;
  servicioClienteId?: unknown;
  foraneo?: unknown;
  categoria?: unknown;
};

export type DestinoLimpio = {
  destino: DestinoGasto;
  proyectoId: number | null;
  servicioClienteId: number | null;
  foraneo: boolean;
};

function entero(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function booleano(v: unknown): boolean {
  return v === true || v === 'true' || v === '1' || v === 1;
}

/**
 * Valida a qué se carga un gasto. Devuelve null si no trae destino (flujo viejo por actividad).
 * Proyecto exige proyecto; servicio exige cliente de servicio; operativo no lleva liga.
 */
export function limpiarDestino(e: DestinoEntrada): DestinoLimpio | null {
  if (e.destino == null || e.destino === '') return null;
  const destino = String(e.destino).toUpperCase();
  if (!esDestino(destino)) throw new BadRequestException('El destino es proyecto, servicio u operativo');
  const proyectoId = destino === 'PROYECTO' ? entero(e.proyectoId) : null;
  const servicioClienteId = destino === 'SERVICIO' ? entero(e.servicioClienteId) : null;
  if (destino === 'PROYECTO' && !proyectoId) throw new BadRequestException('Elige el proyecto');
  if (destino === 'SERVICIO' && !servicioClienteId) throw new BadRequestException('Elige el cliente de servicio');
  const foraneo = booleano(e.foraneo);
  const categoria = e.categoria == null ? '' : String(e.categoria).toUpperCase();
  const rubro = RUBROS_GASTO.find((r) => r.clave === categoria);
  if (rubro?.soloForaneo && !foraneo) {
    throw new BadRequestException(`${rubro.etiqueta} solo aplica fuera de la ciudad: marca «Foráneo»`);
  }
  return { destino, proyectoId, servicioClienteId, foraneo };
}

/** Sin destino (la actividad ya dice a qué se carga) sigue haciendo falta saber si es fuera de la ciudad. */
export function esForaneo(e: DestinoEntrada): boolean {
  const categoria = e.categoria == null ? '' : String(e.categoria).toUpperCase();
  return booleano(e.foraneo) || Boolean(RUBROS_GASTO.find((r) => r.clave === categoria)?.soloForaneo);
}

/** Etapa del viático para el panel de Liz, en el orden en que ella lo trabaja. */
export type EtapaViatico = 'POR_APROBAR' | 'POR_PAGAR' | 'POR_COMPROBAR' | 'CERRADO' | 'RECHAZADO';

/**
 * Un viático pagado sigue «por comprobar» hasta que los tickets cubren lo entregado. Adam, 18-12-2026: a Antonio le
 * dieron 1,000 y subió 500 de gasolina; el primer ticket lo cerraba y Liz veía «Por comprobar 0».
 */
export function etapaDe(v: {
  estatus: string;
  montoComprobado?: unknown;
  montoAprobado?: unknown;
  montoSolicitado?: unknown;
}): EtapaViatico {
  if (v.estatus === 'Rechazado') return 'RECHAZADO';
  if (v.estatus === 'Pendiente') return 'POR_APROBAR';
  if (v.estatus === 'Aprobado') return 'POR_PAGAR';
  if (v.estatus === 'Pagado') return faltaPorComprobar(v) > 0 ? 'POR_COMPROBAR' : 'CERRADO';
  return 'CERRADO';
}

/** Lo entregado que aún no se comprueba, en pesos (nunca negativo). Sin monto conocido, lo comprobado lo cierra. */
export function faltaPorComprobar(v: { montoComprobado?: unknown; montoAprobado?: unknown; montoSolicitado?: unknown }): number {
  const cent = (x: unknown) => Math.round((Number(x) || 0) * 100);
  const entregado = cent(v.montoAprobado ?? v.montoSolicitado);
  if (v.montoComprobado == null) return entregado > 0 ? entregado / 100 : 0.01;
  return Math.max(0, entregado - cent(v.montoComprobado)) / 100;
}

/**
 * Los pagados cuyos tickets aún no cubren lo entregado, sin importar su fecha. Con uno a medias y más de 60 días el panel
 * dejaba de pedirlo (24-12-2026). Prisma no compara contra «aprobado o, si no, solicitado»: se piden los números y decide `etapaDe`.
 */
export async function pagadosSinCubrir(prisma: any, companyId: number, usuarioId?: number): Promise<number[]> {
  const filas: Array<{ id: number; montoComprobado: unknown; montoAprobado: unknown; montoSolicitado: unknown }> = await prisma.viatico.findMany({
    where: { companyId, deletedAt: null, estatus: 'Pagado', ...(usuarioId ? { usuarioId } : {}) },
    select: { id: true, montoComprobado: true, montoAprobado: true, montoSolicitado: true },
    orderBy: { fechaSolicitud: 'desc' },
    take: 5000,
  });
  return filas.filter((v) => faltaPorComprobar(v) > 0).map((v) => v.id);
}

/** Lo que el personal ve de sus viáticos: cuánto trae para gastar y qué sigue en trámite. */
export type SaldoViaticos = {
  /** Dinero ya entregado que aún no comprueba. */
  paraGastar: number;
  /** Cuántos viáticos le falta comprobar. */
  porComprobar: number;
  /** Aprobado, todavía sin entregar: aún no lo puede gastar. */
  porRecibir: number;
  porRecibirCuantos: number;
  /** Lo que pidió y nadie ha aprobado. */
  porAprobar: number;
  porAprobarCuantos: number;
};

/**
 * Adam, 13-12-2026: «ahí les aparece cuánto tienen para gastar. Si no tienen para gastar, pues van y lo ponen y se les
 * aprueba». Se suma en centavos enteros para que el total cuadre con lo que ve Liz.
 */
export function saldoDelPersonal(
  filas: Array<{ etapa: EtapaViatico; monto: number; comprobado?: number | null }>,
): SaldoViaticos {
  // Para gastar: lo entregado menos lo que ya comprobó con tickets.
  const resto = (f: { etapa: EtapaViatico; monto: number; comprobado?: number | null }) =>
    f.etapa === 'POR_COMPROBAR' ? Math.max(0, Number(f.monto) || 0) - (Number(f.comprobado) || 0) : Number(f.monto) || 0;
  const centavos = (etapa: EtapaViatico) =>
    filas.filter((f) => f.etapa === etapa).reduce((s, f) => s + Math.max(0, Math.round(resto(f) * 100)), 0);
  const cuantos = (etapa: EtapaViatico) => filas.filter((f) => f.etapa === etapa).length;
  return {
    paraGastar: centavos('POR_COMPROBAR') / 100,
    porComprobar: cuantos('POR_COMPROBAR'),
    porRecibir: centavos('POR_PAGAR') / 100,
    porRecibirCuantos: cuantos('POR_PAGAR'),
    porAprobar: centavos('POR_APROBAR') / 100,
    porAprobarCuantos: cuantos('POR_APROBAR'),
  };
}
