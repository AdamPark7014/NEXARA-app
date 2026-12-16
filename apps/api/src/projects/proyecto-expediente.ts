/**
 * Expediente del proyecto (Adam, 13-12-2026): «todo lo del proyecto vive dentro del proyecto»:
 * cotizaciones (aprobadas o no), planos y diseños de cámaras, viáticos y gastos, préstamos de
 * vehículo y la gente con sus horas. Aquí solo va el armado puro; las consultas están en el servicio.
 */
import { workDateKey } from '../common/time/workday.js';

export type CotizacionFila = {
  id: number;
  status: string;
  folioEnviado: string | null;
  projectName: string | null;
  subtotal: unknown;
  total: unknown;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  createdById: number | null;
  /** Proyecto al que ya se mandó (`POST /cotizaciones/:id/destino`). */
  proyectoId?: number | null;
  destino?: string | null;
};

export type ActividadFila = {
  id: number;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  cotizacionId: number | null;
  /** Diseño de cámaras que esta actividad está armando (3.16, 8.6). */
  cctvDisenoId?: number | null;
  responsableId: number;
  tiempoEstimadoMin: number | null;
  assignees: { userId: number; horasPlan: unknown; horasReales: unknown }[];
};

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Una cotización es «del proyecto» si es la que lo originó o una actividad del proyecto la trabaja. */
export function cotizacionesDelProyecto(
  filas: CotizacionFila[],
  cotizacionOrigenId: number | null,
  idsPorActividad: Set<number>,
  nombres: Map<number, string>,
  proyectoId?: number,
) {
  const esDeAqui = (c: CotizacionFila) =>
    c.id === cotizacionOrigenId || idsPorActividad.has(c.id) || (proyectoId != null && c.proyectoId === proyectoId);
  return filas.map((c) => ({
    id: c.id,
    folio: c.folioEnviado || `COT-${c.id}`,
    asunto: c.projectName || null,
    status: c.status,
    aprobada: c.status === 'APPROVED',
    origen: c.id === cotizacionOrigenId,
    ligada: esDeAqui(c),
    /** Ya vive en otro proyecto, servicio o cliente final: aquí no se ofrece. */
    enOtroLado: !esDeAqui(c) && Boolean(c.destino),
    subtotal: num(c.subtotal),
    total: num(c.total),
    currency: c.currency,
    hechaPor: c.createdById ? nombres.get(c.createdById) ?? null : null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }));
}

export type FacturaFila = {
  id: number;
  invoiceNumber: string;
  status: string;
  issueDate: Date;
  totalAmount: unknown;
  paidAmount: unknown;
  currency: string;
  esAnticipo: boolean;
  cfdiUuid: string | null;
  proyectoId: number | null;
  cotizacionId: number | null;
  activityId: number | null;
};

/** Estados en que la factura ya salió al cliente: lo que cuenta como facturado. */
const FACTURA_EMITIDA = new Set(['SENT', 'PARTIALLY_PAID', 'PAID', 'OVERDUE']);

const centavos = (n: number) => Math.round(n * 100) / 100;

/**
 * Facturas a clientes del proyecto (Adam, 14-12-2026: «factura de un proyecto se liga al proyecto»).
 * Cada renglón dice por qué es de aquí: ligada directo, por su cotización o por su actividad.
 */
export function facturasDelProyecto(
  filas: FacturaFila[],
  liga: { proyectoId: number; cotizacionIds: Set<number>; actividadIds: Set<number> },
) {
  return filas.map((f) => {
    const total = num(f.totalAmount);
    const pagado = num(f.paidAmount);
    const viva = FACTURA_EMITIDA.has(f.status);
    return {
      id: f.id,
      folio: f.invoiceNumber,
      status: f.status,
      emitida: viva,
      timbrada: Boolean(f.cfdiUuid),
      esAnticipo: Boolean(f.esAnticipo),
      fecha: f.issueDate,
      liga:
        f.proyectoId === liga.proyectoId
          ? ('directa' as const)
          : f.cotizacionId != null && liga.cotizacionIds.has(f.cotizacionId)
            ? ('cotizacion' as const)
            : ('actividad' as const),
      total,
      pagado,
      saldo: viva ? centavos(Math.max(0, total - pagado)) : 0,
      currency: f.currency,
    };
  });
}

/** Lo emitido del proyecto: cuánto se facturó, cuánto entró y cuánto falta por cobrar. */
export function resumenFacturas(filas: { emitida: boolean; total: number; pagado: number }[]) {
  const emitidas = filas.filter((f) => f.emitida);
  const facturado = centavos(emitidas.reduce((s, f) => s + f.total, 0));
  const cobrado = centavos(emitidas.reduce((s, f) => s + f.pagado, 0));
  return { emitidas: emitidas.length, facturado, cobrado, porCobrar: centavos(Math.max(0, facturado - cobrado)) };
}

/** Las facturas son de Contabilidad: en el proyecto solo las ve quien ya puede verlas allá. */
export function puedeVerFacturas(
  user: { isSuperAdmin?: boolean | null; permissions?: string[] | null } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  const propios = user.permissions ?? [];
  return ['invoicing.view', 'contabilidad.view', 'console.admin'].some((p) => propios.includes(p));
}

export type SesionFila = { userId: number; activityId: number; startedAt: Date; endedAt: Date | null };

/**
 * Asistencias del proyecto (Adam, 14-12-2026: «quién participa y quién entró o salió… asistencias»):
 * un renglón por día de la empresa y por persona, armado con las sesiones de trabajo de las actividades
 * del proyecto. Dice desde cuándo, hasta cuándo, cuánto trabajó y si sigue ahí. Lo más reciente primero.
 */
export function asistenciasDelProyecto(sesiones: SesionFila[], nombres: Map<number, string>, ahora: Date = new Date()) {
  const porClave = new Map<
    string,
    { dia: string; userId: number; desde: Date; hasta: Date | null; ms: number; actividades: Set<number>; enCurso: boolean }
  >();
  for (const s of sesiones) {
    const dia = workDateKey(s.startedAt);
    const clave = `${dia}|${s.userId}`;
    const fin = s.endedAt ?? ahora;
    let f = porClave.get(clave);
    if (!f) porClave.set(clave, (f = { dia, userId: s.userId, desde: s.startedAt, hasta: null, ms: 0, actividades: new Set(), enCurso: false }));
    if (s.startedAt < f.desde) f.desde = s.startedAt;
    if (s.endedAt && (!f.hasta || s.endedAt > f.hasta)) f.hasta = s.endedAt;
    if (!s.endedAt) f.enCurso = true;
    f.ms += Math.max(0, fin.getTime() - s.startedAt.getTime());
    f.actividades.add(s.activityId);
  }
  return [...porClave.values()]
    .map((f) => ({
      dia: f.dia,
      userId: f.userId,
      nombre: nombres.get(f.userId) ?? `Persona ${f.userId}`,
      desde: f.desde,
      hasta: f.enCurso ? null : f.hasta,
      minutos: Math.round(f.ms / 60000),
      actividades: f.actividades.size,
      enCurso: f.enCurso,
    }))
    .sort((a, b) => b.dia.localeCompare(a.dia) || a.nombre.localeCompare(b.nombre));
}

export type TrayectoFila = {
  userId: number; activityId: number; tipo: string; endedAt: Date | null; finMotivo: string | null; endLat: unknown; endLng: unknown;
};
export type ChecadaFila = { userId: number; type: string; timestamp: Date; workDate: Date | null };

/** Solo estos cierres del trayecto de ida son una llegada al sitio: lo marcó, o inició la actividad al llegar. */
const LLEGO = new Set(['LLEGADA', 'INICIO']);

/**
 * Entrada y salida del proyecto, aparte de la asistencia del día (Adam, 13-12-2026, punto 3.14: «su entrada
 * a trabajar, su salida de trabajar, pero al mismo tiempo su entrada y salida del proyecto»).
 * No pide un toque más a quien está en campo: la llegada es cuando marcó que llegó al sitio (trayecto de
 * ida) y, si no hubo trayecto, el inicio de su primera actividad del proyecto; la salida, cuando dejó de
 * trabajar ahí. Al lado va la jornada general de ese día (sus checadas), para ver las dos cosas juntas.
 */
export function conEntradaYSalida<F extends ReturnType<typeof asistenciasDelProyecto>[number]>(
  filas: F[],
  trayectos: TrayectoFila[],
  checadas: ChecadaFila[],
) {
  const llegadas = new Map<string, TrayectoFila & { endedAt: Date }>();
  for (const t of trayectos) {
    if (t.tipo !== 'IDA' || !t.endedAt || !LLEGO.has(t.finMotivo ?? '')) continue;
    const clave = `${workDateKey(t.endedAt)}|${t.userId}`;
    const previa = llegadas.get(clave);
    if (!previa || t.endedAt < previa.endedAt) llegadas.set(clave, t as TrayectoFila & { endedAt: Date });
  }
  const jornadas = new Map<string, { entrada: Date | null; salida: Date | null }>();
  for (const c of checadas) {
    const dia = c.workDate ? c.workDate.toISOString().slice(0, 10) : workDateKey(c.timestamp);
    const clave = `${dia}|${c.userId}`;
    let j = jornadas.get(clave);
    if (!j) jornadas.set(clave, (j = { entrada: null, salida: null }));
    if (c.type === 'entrada' && (!j.entrada || c.timestamp < j.entrada)) j.entrada = c.timestamp;
    if (c.type === 'salida' && (!j.salida || c.timestamp > j.salida)) j.salida = c.timestamp;
  }
  return filas.map((f) => {
    const clave = `${f.dia}|${f.userId}`;
    const t = llegadas.get(clave);
    const porTrayecto = !!t && t.endedAt <= f.desde;
    const llegada = porTrayecto ? t!.endedAt : f.desde;
    const lat = t ? Number(t.endLat) : NaN;
    const lng = t ? Number(t.endLng) : NaN;
    const conGps = !!t && t.endLat != null && t.endLng != null && Number.isFinite(lat) && Number.isFinite(lng);
    return {
      ...f,
      llegada,
      llegadaPor: (porTrayecto ? 'trayecto' : 'actividad') as 'trayecto' | 'actividad',
      llegadaGps: conGps ? { lat, lng } : null,
      salida: f.hasta,
      minutosEnSitio: f.hasta ? Math.max(0, Math.round((f.hasta.getTime() - llegada.getTime()) / 60000)) : null,
      jornada: jornadas.get(clave) ?? { entrada: null, salida: null },
    };
  });
}

/** Conversión: de las cotizaciones que ya tuvieron respuesta, cuántas se aprobaron. */
export function conversion(cotizaciones: { status: string }[]) {
  const aprobadas = cotizaciones.filter((c) => c.status === 'APPROVED').length;
  const rechazadas = cotizaciones.filter((c) => c.status === 'REJECTED' || c.status === 'EXPIRED').length;
  const resueltas = aprobadas + rechazadas;
  return {
    total: cotizaciones.length,
    aprobadas,
    rechazadas,
    abiertas: cotizaciones.length - resueltas,
    porcentaje: resueltas ? Math.round((aprobadas / resueltas) * 100) : null,
  };
}

/** Campo o administrativa: cotizar, armar planos y planear son trabajo de oficina del proyecto. */
export function claseDeActividad(a: Pick<ActividadFila, 'coreKind' | 'cotizacionId' | 'cctvDisenoId'>): 'campo' | 'administrativa' {
  if (a.cotizacionId || a.cctvDisenoId || a.coreKind === 'comercial' || a.coreKind === 'tarea') return 'administrativa';
  return 'campo';
}

/** Las horas de una actividad: lo planeado y lo real de su gente; sin reparto por persona, el tiempo estimado. */
export function horasDeActividad(a: Pick<ActividadFila, 'tiempoEstimadoMin' | 'assignees'>): { horasPlan: number; horasReales: number } {
  const redondea = (n: number) => Math.round(n * 10) / 10;
  if (!a.assignees.length) return { horasPlan: redondea((a.tiempoEstimadoMin ?? 0) / 60), horasReales: 0 };
  return {
    horasPlan: redondea(a.assignees.reduce((t, x) => t + num(x.horasPlan), 0)),
    horasReales: redondea(a.assignees.reduce((t, x) => t + num(x.horasReales), 0)),
  };
}

/** La actividad de la que sale un diseño de cámaras, con su tiempo, para verla junto al plano dentro del proyecto. */
export function actividadDelDiseno(a?: Pick<ActividadFila, 'id' | 'titulo' | 'estatus' | 'tiempoEstimadoMin' | 'assignees'> | null) {
  return a ? { id: a.id, titulo: a.titulo, estatus: a.estatus, ...horasDeActividad(a) } : null;
}

/** Quién ha trabajado en el proyecto y cuántas horas (plan contra real), de más a menos. */
export function genteDelProyecto(actividades: ActividadFila[], nombres: Map<number, string>) {
  const porPersona = new Map<number, { actividades: Set<number>; abiertas: number; horasPlan: number; horasReales: number }>();
  const de = (id: number) => {
    let f = porPersona.get(id);
    if (!f) porPersona.set(id, (f = { actividades: new Set(), abiertas: 0, horasPlan: 0, horasReales: 0 }));
    return f;
  };
  for (const a of actividades) {
    const abierta = !/finaliz|cancel|rechaz/i.test(a.estatus);
    const ids = new Set<number>([a.responsableId, ...a.assignees.map((x) => x.userId)]);
    for (const id of ids) {
      const f = de(id);
      if (!f.actividades.has(a.id) && abierta) f.abiertas += 1;
      f.actividades.add(a.id);
    }
    for (const x of a.assignees) {
      const f = de(x.userId);
      f.horasPlan += num(x.horasPlan);
      f.horasReales += num(x.horasReales);
    }
    // Sin equipo capturado, el tiempo estimado es del responsable.
    if (!a.assignees.length && a.tiempoEstimadoMin) de(a.responsableId).horasPlan += a.tiempoEstimadoMin / 60;
  }
  return [...porPersona.entries()]
    .map(([userId, f]) => ({
      userId,
      nombre: nombres.get(userId) ?? `Persona ${userId}`,
      actividades: f.actividades.size,
      abiertas: f.abiertas,
      horasPlan: Math.round(f.horasPlan * 10) / 10,
      horasReales: Math.round(f.horasReales * 10) / 10,
    }))
    .sort((a, b) => b.actividades - a.actividades || a.nombre.localeCompare(b.nombre));
}
