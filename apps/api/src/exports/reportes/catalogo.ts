/**
 * Los once reportes de la pantalla «Reportes» (maqueta aprobada el 24-12-2026) y a quién le toca cada uno.
 *
 * «Cada quien descarga solo lo que su puesto puede ver»: el permiso de un reporte es el mismo del módulo de donde sale,
 * no uno aparte. Aquí viven las reglas en limpio; la consulta de cada uno vuelve a recortar las filas.
 * Módulo puro: sin Nest ni Prisma.
 */

export const CLAVES_REPORTE = [
  'actividades',
  'asistencia',
  'indicadores',
  'evidencias',
  'viaticos',
  'vehiculos',
  'cotizaciones',
  'proyectos',
  'facturas',
  'clientes',
  'usuarios',
] as const;
export type ClaveReporte = (typeof CLAVES_REPORTE)[number];

export type FormatoReporte = 'xlsx' | 'pdf';

export type FichaReporte = {
  clave: ClaveReporte;
  titulo: string;
  descripcion: string;
  formatos: readonly FormatoReporte[];
  /** `false`: es un padrón, sale como está hoy y no depende de las fechas elegidas. */
  conPeriodo: boolean;
  /** Tope de días del periodo cuando el archivo pesa (fotos). */
  topeDias?: number;
};

/** Un año y un día: «Este año» siempre cabe, también en bisiesto. */
export const TOPE_DIAS = 366;
/** Las fotos pesan: un trimestre por archivo. */
export const TOPE_DIAS_EVIDENCIAS = 93;

export const REPORTES: readonly FichaReporte[] = [
  { clave: 'actividades', titulo: 'Actividades y órdenes de trabajo', descripcion: 'Por persona, proyecto y tipo, con sus horas.', formatos: ['xlsx', 'pdf'], conPeriodo: true },
  { clave: 'asistencia', titulo: 'Asistencia', descripcion: 'Entradas, salidas, retardos y justificaciones.', formatos: ['xlsx'], conPeriodo: true },
  { clave: 'indicadores', titulo: 'Indicadores del equipo', descripcion: 'Retardos, uniforme y horas productivas.', formatos: ['xlsx', 'pdf'], conPeriodo: true },
  { clave: 'evidencias', titulo: 'Evidencias', descripcion: 'Fotos antes, durante y después por actividad.', formatos: ['pdf', 'xlsx'], conPeriodo: true, topeDias: TOPE_DIAS_EVIDENCIAS },
  { clave: 'viaticos', titulo: 'Viáticos', descripcion: 'Lo pedido, lo comprobado y a qué proyecto fue.', formatos: ['xlsx', 'pdf'], conPeriodo: true },
  { clave: 'vehiculos', titulo: 'Vehículos', descripcion: 'Uso, kilómetros, gasolina y fotos.', formatos: ['xlsx'], conPeriodo: true },
  { clave: 'cotizaciones', titulo: 'Cotizaciones', descripcion: 'Estado, margen y a dónde se mandó.', formatos: ['xlsx'], conPeriodo: true },
  { clave: 'proyectos', titulo: 'Proyectos', descripcion: 'Avance, costo contra presupuesto y cierre.', formatos: ['xlsx', 'pdf'], conPeriodo: true },
  { clave: 'facturas', titulo: 'Facturas', descripcion: 'Emitidas, cobradas y por cobrar.', formatos: ['xlsx'], conPeriodo: true },
  { clave: 'clientes', titulo: 'Clientes y prospectos', descripcion: 'De proyecto, de servicio, finales y prospectos.', formatos: ['xlsx'], conPeriodo: false },
  { clave: 'usuarios', titulo: 'Usuarios', descripcion: 'Cuentas, puestos y último acceso.', formatos: ['xlsx'], conPeriodo: false },
];

export function fichaDe(clave: unknown): FichaReporte | null {
  return REPORTES.find((r) => r.clave === clave) ?? null;
}

/** Lo que cada quien puede hacer en los módulos, ya resuelto por el servicio. */
export type AlcanceReportes = {
  /** Hay gente a la que ve en la pizarra además de sí mismo (o ve a toda la empresa). */
  tieneEquipo: boolean;
  /** El arquitecto (Adam, 29-12-2026): de asistencia, solo la suya. */
  soloSuAsistencia?: boolean;
  /** RH ve a todos, pero la evidencia es de quien la mandó y sus jefes. */
  esRh: boolean;
  /** Recursos Humanos y la gestora: sin cotizaciones, ventas ni proyectos con dinero. */
  externa: boolean;
  gestionaViaticos: boolean;
  gestionaVehiculos: boolean;
  cotiza: boolean;
  /** Entra al padrón de clientes o vende. */
  clientes: boolean;
  /** Dirección, contabilidad, el supervisor general o quien lleva al menos un proyecto. */
  llevaProyectos: boolean;
  factura: boolean;
  administraPersonal: boolean;
};

export function puedeDescargar(clave: ClaveReporte, a: AlcanceReportes): boolean {
  switch (clave) {
    case 'actividades':
      return a.tieneEquipo;
    case 'asistencia':
    case 'indicadores':
      return a.tieneEquipo && !a.soloSuAsistencia;
    case 'evidencias':
      return a.tieneEquipo && !a.esRh;
    case 'viaticos':
      return a.gestionaViaticos;
    case 'vehiculos':
      return a.gestionaVehiculos;
    case 'cotizaciones':
      return a.cotiza && !a.externa;
    case 'proyectos':
      return a.llevaProyectos && !a.externa;
    case 'facturas':
      return a.factura;
    case 'clientes':
      return a.clientes && !a.externa;
    case 'usuarios':
      return a.administraPersonal;
  }
}

export function reportesPara(a: AlcanceReportes): FichaReporte[] {
  return REPORTES.filter((r) => puedeDescargar(r.clave, a));
}

// ── Periodo ───────────────────────────────────────────────────────────────────

export type Periodo = { desde: string; hasta: string };

const DIA = /^\d{4}-\d{2}-\d{2}$/;

function esDia(v: unknown): v is string {
  if (typeof v !== 'string' || !DIA.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function diasDe(p: Periodo): number {
  return Math.round((Date.parse(`${p.hasta}T00:00:00Z`) - Date.parse(`${p.desde}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Las fechas pedidas, comprobadas. Lanza un Error con el texto para la persona. */
export function leerPeriodo(desde: unknown, hasta: unknown, tope = TOPE_DIAS): Periodo {
  if (!esDia(desde) || !esDia(hasta)) throw new Error('Elige desde qué día y hasta qué día.');
  if (desde > hasta) throw new Error('La primera fecha va antes que la segunda.');
  const p = { desde, hasta };
  if (diasDe(p) > tope) {
    throw new Error(tope >= TOPE_DIAS ? 'El periodo puede ser de hasta un año.' : 'Este reporte lleva fotos: elige hasta tres meses por archivo.');
  }
  return p;
}

/** «Del 01/12/2026 al 31/12/2026», o un solo día. */
export function periodoLegible(p: Periodo): string {
  const f = (v: string) => v.split('-').reverse().join('/');
  return p.desde === p.hasta ? f(p.desde) : `Del ${f(p.desde)} al ${f(p.hasta)}`;
}

export function nombreDeArchivo(clave: ClaveReporte, formato: FormatoReporte, p: Periodo | null, hoy: string): string {
  const cuando = !p ? hoy : p.desde === p.hasta ? p.desde : `${p.desde}-a-${p.hasta}`;
  return `${clave}-${cuando}.${formato}`;
}
