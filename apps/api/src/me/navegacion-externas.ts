import { esExterna } from '../common/platform-accounts.js';

type Nav = { webModuleIds: string[]; moduleKeys: string[]; hiddenModuleIds: string[] };

/** Registrar su propia comida: ninguna externa lo hace. */
const COMIDA_PROPIA = ['my-lunch-breaks'];
/** Asistencia y comidas como módulo: Liz no checa ni supervisa asistencia; Tere (RH) sí la supervisa. */
const ASISTENCIA = ['asistencias', 'attendance', 'lunch-breaks', ...COMIDA_PROPIA];
/**
 * Actividades: Liz no lleva ni supervisa actividades (Adam, 18-12-2026); su trabajo son las solicitudes. Tere sí
 * supervisa la pizarra de todos. El detalle de una actividad sigue abriendo desde un viático o un vehículo.
 */
const ACTIVIDADES = ['pizarra', 'ops-activities', 'ops-my-activities', 'ops-evidences', 'ops-my-evidences', 'mis-actividades', 'my-activities'];

/**
 * Tere «no ve precios ni cotizaciones» (Adam, 18-12-2026): fuera ventas, cotizaciones y el tablero ejecutivo.
 * Tampoco hace salidas propias, así que no lleva vehículos ni viáticos propios (Liz sí: los atiende y puede pedir los
 * suyos). Nómina y RH se quedan: el control semanal es suyo.
 */
/** Cotizaciones: ni Tere ni Liz (Adam, 18-12-2026: a Liz «Quitar solo Cotizaciones», conserva Proyectos). */
const COTIZACIONES = ['crm-quotes', 'erp-cotizaciones', 'cotizaciones'];

const DINERO_Y_SALIDAS_DE_TERE = [
  ...COTIZACIONES, 'crm-opportunities', 'crm-pipeline', 'ventas', 'gestion-vendedores', 'executive',
  'erp-vehiculos', 'ops-my-vehicles', 'ops-vehicles', 'my-vehicles', 'vehicles',
  'ops-my-viatics', 'ops-viatics', 'viatics-admin', 'my-viatics', 'viatics',
];

/**
 * Tere y Liz son externas (Adam, 17-12-2026): no checan, no registran comida ni llevan actividades
 * propias. Tere supervisa la asistencia de todos; Liz atiende viáticos, vehículos y caja chica.
 */
export function recortarExternas<T extends Nav>(nav: T, quien: { email?: string | null; roleKey?: string | null }): T {
  if (!esExterna(quien)) return nav;
  const esRh = String(quien.roleKey ?? '').trim().toLowerCase() === 'rh';
  const quitar = new Set(esRh ? [...COMIDA_PROPIA, ...DINERO_Y_SALIDAS_DE_TERE] : [...ASISTENCIA, ...ACTIVIDADES, ...COTIZACIONES]);
  return {
    ...nav,
    webModuleIds: nav.webModuleIds.filter((m) => !quitar.has(m)),
    moduleKeys: nav.moduleKeys.filter((m) => !quitar.has(m)),
    hiddenModuleIds: [...new Set([...nav.hiddenModuleIds, ...quitar])].sort(),
  };
}
