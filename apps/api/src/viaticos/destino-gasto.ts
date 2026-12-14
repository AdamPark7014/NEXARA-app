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

/** Etapa del viático para el panel de Liz, en el orden en que ella lo trabaja. */
export type EtapaViatico = 'POR_APROBAR' | 'POR_PAGAR' | 'POR_COMPROBAR' | 'CERRADO' | 'RECHAZADO';

export function etapaDe(v: {
  estatus: string;
  montoComprobado?: unknown;
}): EtapaViatico {
  if (v.estatus === 'Rechazado') return 'RECHAZADO';
  if (v.estatus === 'Pendiente') return 'POR_APROBAR';
  if (v.estatus === 'Aprobado') return 'POR_PAGAR';
  if (v.estatus === 'Pagado') return v.montoComprobado == null ? 'POR_COMPROBAR' : 'CERRADO';
  return 'CERRADO';
}
