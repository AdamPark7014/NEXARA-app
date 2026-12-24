/**
 * Reportes de la gente: actividades, asistencia e indicadores. Todos usan el alcance de la pizarra (`resolveScope`):
 * dirección ve a la empresa, cada jefe a los suyos.
 */
import type { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere } from '../../common/tenant/tenant-scope.js';
import { workDateKey, workDateRange } from '../../common/time/workday.js';
import { minutosTrabajados } from '../../activities/sessions/sesiones-trabajo.js';
import { NOMBRE_AREA, tipoPorClave } from '../../activities/tipos-actividad.js';
import { dondeVive, deQuienEs, type DeQueEs } from '../../panel-actividades/quien-hace-que.js';
import { ETIQUETA_ESTATUS_ACTIVIDAD, ETIQUETA_PRIORIDAD, ETIQUETA_TIPO_TICKET, etiquetaDe } from '../../common/excel/etiquetas.js';
import type { ColumnaReporte } from '../../common/excel/reporte-excel.js';
import { COLUMNAS_KPIS_PERSONAS } from '../../common/excel/reportes.js';
import type { KpisEquipoResponse } from '../../me/kpis-equipo.service.js';
import { pdfFecha } from '../../common/pdf/nexara-pdf-theme.js';
import { periodoLegible, type Periodo } from './catalogo.js';
import { TOPE_DETALLE_PDF, TOPE_FILAS, agrupar, avisoDeTope, horasLegibles, notaDeDetalle, type ReporteArmado } from './armado.js';

// ── Actividades ───────────────────────────────────────────────────────────────

const DE_QUE_ES: Record<DeQueEs, string> = {
  PROYECTO: 'Proyecto',
  SERVICIO: 'Servicio',
  COMERCIAL: 'Cliente comercial',
  TRASLADO: 'Traslado',
  TAREA: 'Interna',
};

const TERMINADAS = new Set(['Finalizada']);
const NO_CUENTAN = new Set(['Cancelada']);

type FilaActividad = {
  anNumber: string;
  titulo: string;
  deQueEs: string;
  /** El proyecto o el cliente; «Interna» si no es de nadie. */
  donde: string;
  area: string;
  tipo: string;
  estatus: string;
  prioridad: string;
  responsable: string;
  equipo: string;
  asignada: Date;
  entrega: Date | null;
  inicio: Date | null;
  fin: Date | null;
  aTiempo: string;
  estimado: number | null;
  minutos: number;
  evidencias: number;
};

const HORAS: Partial<ColumnaReporte<any>> = { tipo: 'duracion', total: 'suma' };

export const COLUMNAS_ACTIVIDADES_REPORTE: ColumnaReporte<FilaActividad>[] = [
  { clave: 'anNumber', titulo: 'Folio', ancho: 14 },
  { clave: 'titulo', titulo: 'Actividad', ancho: 42 },
  { clave: 'deQueEs', titulo: 'De qué es', ancho: 17 },
  { clave: 'donde', titulo: 'Proyecto o cliente', ancho: 34 },
  { clave: 'area', titulo: 'Área', ancho: 12 },
  { clave: 'tipo', titulo: 'Tipo', ancho: 22 },
  { clave: 'estatus', titulo: 'Estatus', ancho: 14 },
  { clave: 'prioridad', titulo: 'Prioridad', ancho: 11 },
  { clave: 'responsable', titulo: 'Responsable', ancho: 26 },
  { clave: 'equipo', titulo: 'Equipo', ancho: 30 },
  { clave: 'asignada', titulo: 'Asignada', tipo: 'fecha' },
  { clave: 'entrega', titulo: 'Entrega esperada', tipo: 'fechaHora' },
  { clave: 'inicio', titulo: 'Inicio real', tipo: 'fechaHora' },
  { clave: 'fin', titulo: 'Terminó', tipo: 'fechaHora' },
  { clave: 'aTiempo', titulo: 'A tiempo', ancho: 11 },
  { clave: 'estimado', titulo: 'Tiempo estimado', ...HORAS },
  { clave: 'minutos', titulo: 'Horas trabajadas', ...HORAS },
  { clave: 'evidencias', titulo: 'Evidencias', tipo: 'entero', total: 'suma', ancho: 11 },
];

const columnasDeGrupo = (titulo: string): ColumnaReporte<any>[] => [
  { clave: 'nombre', titulo, ancho: 42 },
  { clave: 'actividades', titulo: 'Actividades', tipo: 'entero', total: 'suma', ancho: 12 },
  { clave: 'terminadas', titulo: 'Terminadas', tipo: 'entero', total: 'suma', ancho: 12 },
  { clave: 'abiertas', titulo: 'Sin terminar', tipo: 'entero', total: 'suma', ancho: 12 },
  { clave: 'minutos', titulo: 'Horas trabajadas', ...HORAS },
];

export async function armarActividades(prisma: PrismaService, companyId: number, p: Periodo, gente: ReadonlyMap<number, string> | null, ahora = new Date()): Promise<ReporteArmado> {
  const ids = gente ? [...gente.keys()] : null;
  const rango = workDateRange(p.desde, p.hasta);
  const actividades = await prisma.activity.findMany({
    where: {
      ...companyWhere(companyId),
      deletedAt: null,
      fechaAsignacion: rango,
      ...(ids ? { OR: [{ responsableId: { in: ids } }, { assignees: { some: { userId: { in: ids } } } }] } : {}),
    },
    orderBy: [{ fechaAsignacion: 'desc' }, { id: 'desc' }],
    take: TOPE_FILAS,
    select: {
      anNumber: true,
      titulo: true,
      estatus: true,
      prioridad: true,
      ticketType: true,
      ticketTypeCustom: true,
      tipoClave: true,
      coreKind: true,
      cotizacionId: true,
      cctvDisenoId: true,
      projectId: true,
      clientId: true,
      clienteFinalId: true,
      fechaAsignacion: true,
      fechaEntregaEsperada: true,
      fechaInicio: true,
      fechaFinalizacion: true,
      tiempoEstimadoMin: true,
      responsableId: true,
      responsable: { select: { nombre: true } },
      project: { select: { title: true, client: { select: { id: true, name: true } } } },
      client: { select: { name: true } },
      clienteFinal: { select: { nombre: true } },
      assignees: { select: { userId: true, user: { select: { nombre: true } } } },
      workSessions: { select: { userId: true, startedAt: true, endedAt: true, user: { select: { nombre: true } } } },
      _count: { select: { activityEvidences: true } },
    },
  });

  const porPersona: Array<{ nombre: string; terminada: number; abierta: number; minutos: number }> = [];
  const filas: FilaActividad[] = actividades.map((a) => {
    const estatus = etiquetaDe(ETIQUETA_ESTATUS_ACTIVIDAD, a.estatus);
    const terminada = TERMINADAS.has(estatus) ? 1 : 0;
    const abierta = terminada || NO_CUENTAN.has(estatus) ? 0 : 1;
    // Las horas son de quien las trabajó: cada quien con sus propias sesiones. Lo de antes de las sesiones usa su intervalo.
    const quienes = new Map<number, string>([[a.responsableId, a.responsable?.nombre ?? 'Sin responsable']]);
    for (const x of a.assignees) quienes.set(x.userId, x.user?.nombre ?? 'Sin nombre');
    for (const s of a.workSessions) if (!quienes.has(s.userId)) quienes.set(s.userId, s.user?.nombre ?? 'Sin nombre');
    let minutos = 0;
    for (const [userId, nombre] of quienes) {
      const sesiones = a.workSessions.filter((s) => s.userId === userId);
      const suyo = a.workSessions.length
        ? sesiones.length
          ? minutosTrabajados({ inicio: null, fin: null, sesiones, ahora }) ?? 0
          : 0
        : userId === a.responsableId
          ? minutosTrabajados({ inicio: a.fechaInicio, fin: a.fechaFinalizacion, ahora }) ?? 0
          : 0;
      minutos += suyo;
      if (!gente || gente.has(userId)) porPersona.push({ nombre, terminada, abierta, minutos: suyo });
    }
    const lugar = dondeVive(a);
    const quien = deQuienEs(a);
    const tipo = tipoPorClave(a.tipoClave);
    return {
      anNumber: a.anNumber,
      titulo: a.titulo,
      deQueEs: DE_QUE_ES[lugar.deQueEs],
      donde: quien.proyecto ?? quien.cliente ?? 'Interna',
      area: tipo ? NOMBRE_AREA[tipo.area] : '',
      tipo: tipo?.nombre ?? (a.ticketType === 'OTRO' && a.ticketTypeCustom ? a.ticketTypeCustom : etiquetaDe(ETIQUETA_TIPO_TICKET, a.ticketType)),
      estatus,
      prioridad: etiquetaDe(ETIQUETA_PRIORIDAD, a.prioridad),
      responsable: a.responsable?.nombre ?? '',
      equipo: a.assignees.filter((x) => x.userId !== a.responsableId).map((x) => x.user?.nombre).filter(Boolean).join(', '),
      asignada: a.fechaAsignacion,
      entrega: a.fechaEntregaEsperada,
      inicio: a.fechaInicio,
      fin: a.fechaFinalizacion,
      aTiempo: !a.fechaEntregaEsperada || !a.fechaFinalizacion ? '' : a.fechaFinalizacion <= a.fechaEntregaEsperada ? 'Sí' : 'No',
      estimado: a.tiempoEstimadoMin,
      minutos,
      evidencias: a._count.activityEvidences,
    };
  });

  const cuenta = (f: { estatus: string; minutos: number }) => ({
    actividades: 1,
    terminadas: TERMINADAS.has(f.estatus) ? 1 : 0,
    abiertas: TERMINADAS.has(f.estatus) || NO_CUENTAN.has(f.estatus) ? 0 : 1,
    minutos: f.minutos,
  });
  const personas = agrupar(porPersona, (f) => f.nombre, (f) => ({ actividades: 1, terminadas: f.terminada, abiertas: f.abierta, minutos: f.minutos }), 'minutos');
  const lugares = agrupar(filas, (f) => (f.donde === 'Interna' ? 'Interna' : `${f.deQueEs === 'Traslado' ? '' : `${f.deQueEs} · `}${f.donde}`), cuenta, 'minutos');
  const tipos = agrupar(filas, (f) => f.tipo || 'Sin tipo', cuenta, 'minutos');
  const total = filas.length;
  const terminadas = filas.filter((f) => TERMINADAS.has(f.estatus)).length;
  const abiertas = filas.filter((f) => !TERMINADAS.has(f.estatus) && !NO_CUENTAN.has(f.estatus)).length;
  const subtitulo = periodoLegible(p);

  const columnasGrupoPdf = (titulo: string) => [
    { titulo, ancho: 46, valor: (f: any) => f.nombre },
    { titulo: 'Actividades', ancho: 12, alinear: 'right' as const, valor: (f: any) => String(f.actividades) },
    { titulo: 'Terminadas', ancho: 12, alinear: 'right' as const, valor: (f: any) => String(f.terminadas) },
    { titulo: 'Sin terminar', ancho: 12, alinear: 'right' as const, valor: (f: any) => String(f.abiertas) },
    { titulo: 'Horas', ancho: 14, alinear: 'right' as const, valor: (f: any) => horasLegibles(f.minutos) },
  ];
  return {
    filas: total,
    notas: [
      'Entra cada actividad por el día en que se asignó.',
      'Las horas salen del reloj de cada persona en la actividad: una sesión nunca cuenta más de 12 horas ni pasa de su día.',
      'En «Por persona», una actividad de varias personas cuenta para cada una, con sus propias horas.',
      ...avisoDeTope(total),
    ],
    hojas: [
      { hoja: 'Actividades', titulo: 'Actividades y órdenes de trabajo', subtitulo, columnas: COLUMNAS_ACTIVIDADES_REPORTE, filas },
      { hoja: 'Por persona', titulo: 'Actividades por persona', subtitulo, columnas: columnasDeGrupo('Persona'), filas: personas, totales: false },
      { hoja: 'Por proyecto o cliente', titulo: 'Actividades por proyecto o cliente', subtitulo, columnas: columnasDeGrupo('Proyecto o cliente'), filas: lugares },
      { hoja: 'Por tipo', titulo: 'Actividades por tipo', subtitulo, columnas: columnasDeGrupo('Tipo'), filas: tipos },
    ],
    pdf: {
      acento: 'ops',
      cifras: [
        { label: 'Actividades', value: String(total) },
        { label: 'Terminadas', value: String(terminadas) },
        { label: 'Sin terminar', value: String(abiertas) },
        { label: 'Horas trabajadas', value: horasLegibles(filas.reduce((s, f) => s + f.minutos, 0)) },
      ],
      secciones: [
        { titulo: 'Por persona', columnas: columnasGrupoPdf('Persona'), filas: personas },
        { titulo: 'Por proyecto o cliente', columnas: columnasGrupoPdf('Proyecto o cliente'), filas: lugares },
        { titulo: 'Por tipo', columnas: columnasGrupoPdf('Tipo'), filas: tipos },
        {
          titulo: 'Actividades',
          nota: notaDeDetalle(total),
          filas: filas.slice(0, TOPE_DETALLE_PDF),
          columnas: [
            { titulo: 'Folio', ancho: 11, valor: (f: FilaActividad) => f.anNumber },
            { titulo: 'Asignada', ancho: 10, valor: (f: FilaActividad) => pdfFecha(f.asignada) },
            { titulo: 'Actividad', ancho: 34, valor: (f: FilaActividad) => f.titulo },
            { titulo: 'Proyecto o cliente', ancho: 22, valor: (f: FilaActividad) => f.donde },
            { titulo: 'Responsable', ancho: 18, valor: (f: FilaActividad) => f.responsable },
            { titulo: 'Estatus', ancho: 12, valor: (f: FilaActividad) => f.estatus },
            { titulo: 'Horas', ancho: 11, alinear: 'right', valor: (f: FilaActividad) => horasLegibles(f.minutos) },
          ],
        },
      ],
    },
  };
}

// ── Asistencia ────────────────────────────────────────────────────────────────

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const nombreDelDia = (fecha: string) => DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()];

type DiaDeKpi = NonNullable<KpisEquipoResponse['personas'][number]['dias']>[number];

/** Qué pasó ese día, en una palabra. El orden importa: gana lo más serio. */
export function estadoDelDia(d: DiaDeKpi, hoy: string): string {
  if (d.faltaJustificada) return 'Justificado';
  if (d.sinChecada) return 'No checó';
  if (d.conJornada && d.retardo) return 'Retardo';
  if (d.conJornada && d.abierta) return 'En jornada';
  if (d.conJornada && d.sinSalida) return 'Sin salida';
  if (d.conJornada) return d.laborable ? 'A tiempo' : 'Trabajó en descanso';
  return d.fecha > hoy ? '' : 'Pendiente';
}

type FilaAsistencia = {
  fecha: string;
  dia: string;
  persona: string;
  puesto: string;
  citado: string;
  entrada: string | null;
  salida: string | null;
  estado: string;
  minutosTarde: number;
  minutosComida: number;
  minutosLaborados: number;
  minutosExtra: number;
  motivo: string;
};

export const COLUMNAS_ASISTENCIA: ColumnaReporte<FilaAsistencia>[] = [
  { clave: 'fecha', titulo: 'Fecha', tipo: 'fecha' },
  { clave: 'dia', titulo: 'Día', ancho: 11 },
  { clave: 'persona', titulo: 'Persona', ancho: 28 },
  { clave: 'puesto', titulo: 'Puesto', ancho: 24 },
  { clave: 'citado', titulo: 'Entrada esperada', ancho: 13 },
  { clave: 'entrada', titulo: 'Entrada', tipo: 'fechaHora' },
  { clave: 'salida', titulo: 'Salida', tipo: 'fechaHora' },
  { clave: 'estado', titulo: 'Cómo quedó', ancho: 18 },
  { clave: 'minutosTarde', titulo: 'Retardo', ...HORAS },
  { clave: 'minutosComida', titulo: 'Comida', ...HORAS },
  { clave: 'minutosLaborados', titulo: 'Horas laboradas', ...HORAS },
  { clave: 'minutosExtra', titulo: 'Tiempo extra', ...HORAS },
  { clave: 'motivo', titulo: 'Justificación', ancho: 40 },
];

/**
 * Desde qué día hay asistencia que contar. «Este año» empieza en enero, pero antes de la primera checada nadie faltó:
 * la plataforma todavía no la registraba. `null`: aún no hay ninguna.
 */
export async function desdeQueSeChecaEn(prisma: PrismaService, companyId: number): Promise<string | null> {
  const primera = await prisma.attendance.findFirst({ where: { ...companyWhere(companyId) }, orderBy: { timestamp: 'asc' }, select: { timestamp: true } });
  return primera ? workDateKey(primera.timestamp) : null;
}

const avisoDeInicio = (pedido: Periodo, contado: Periodo): string[] =>
  contado.desde > pedido.desde ? [`La asistencia se registra en NEXARA desde el ${contado.desde.split('-').reverse().join('/')}: antes de ese día no hay nada que contar.`] : [];

export type Justificacion = { userId: number; fecha: string; motivo: string; quien: string | null };

export async function justificacionesDe(prisma: PrismaService, companyId: number, p: Periodo, userIds: number[]): Promise<Justificacion[]> {
  if (!userIds.length) return [];
  const filas = await prisma.attendanceJustification.findMany({
    where: { ...companyWhere(companyId), userId: { in: userIds }, date: { gte: new Date(`${p.desde}T00:00:00Z`), lte: new Date(`${p.hasta}T00:00:00Z`) } },
    orderBy: [{ date: 'asc' }, { id: 'asc' }],
    select: { userId: true, date: true, reason: true, justifiedBy: { select: { nombre: true } } },
  });
  return filas.map((f) => ({ userId: f.userId, fecha: f.date.toISOString().slice(0, 10), motivo: f.reason, quien: f.justifiedBy?.nombre ?? null }));
}

/** `pedido` es lo que eligió la persona; `p`, lo que de verdad se contó. */
export function armarAsistencia(kpis: KpisEquipoResponse, justificaciones: readonly Justificacion[], p: Periodo, pedido: Periodo = p, ahora = new Date()): ReporteArmado {
  const hoy = workDateKey(ahora);
  const motivoDe = new Map(justificaciones.map((j) => [`${j.userId}:${j.fecha}`, j]));
  const filas: FilaAsistencia[] = [];
  for (const persona of kpis.personas) {
    for (const d of persona.dias ?? []) {
      if (d.fecha > hoy || (!d.laborable && !d.conJornada)) continue;
      filas.push({
        fecha: d.fecha,
        dia: nombreDelDia(d.fecha),
        persona: persona.persona.nombre,
        puesto: persona.persona.puesto ?? '',
        citado: d.citado?.entrada ?? persona.horario.entrada ?? '',
        entrada: d.entrada,
        salida: d.salida,
        estado: estadoDelDia(d, hoy),
        minutosTarde: d.minutosTarde,
        minutosComida: d.minutosComida,
        minutosLaborados: d.minutosLaborados,
        minutosExtra: d.minutosExtra ?? 0,
        motivo: motivoDe.get(`${persona.persona.id}:${d.fecha}`)?.motivo ?? '',
      });
    }
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.persona.localeCompare(b.persona, 'es'));
  const nombres = new Map(kpis.personas.map((x) => [x.persona.id, x.persona.nombre]));
  const subtitulo = periodoLegible(p);
  const total = (clave: string, titulo: string): ColumnaReporte<any> => ({ clave, titulo, tipo: 'entero', total: 'suma', ancho: 13, valor: (x) => x?.totales?.[clave] ?? 0 });
  return {
    filas: filas.length,
    notas: [
      'Un renglón por persona y por día laborable, más los días de descanso en que alguien trabajó.',
      'Entran quienes checan asistencia: dirección y el personal externo no aparecen.',
      ...avisoDeInicio(pedido, p),
    ],
    hojas: [
      { hoja: 'Día por día', titulo: 'Asistencia', subtitulo, columnas: COLUMNAS_ASISTENCIA, filas },
      {
        hoja: 'Por persona',
        titulo: 'Asistencia por persona',
        subtitulo,
        filas: kpis.personas,
        columnas: [
          { clave: 'persona', titulo: 'Persona', ancho: 28, valor: (x: any) => x?.persona?.nombre ?? '' },
          { clave: 'puesto', titulo: 'Puesto', ancho: 24, valor: (x: any) => x?.persona?.puesto ?? '' },
          total('diasConJornada', 'Días trabajados'),
          total('diasSinChecada', 'Días sin checar'),
          total('faltasJustificadas', 'Justificados'),
          total('retardos', 'Retardos'),
          { clave: 'minutosTarde', titulo: 'Tiempo de retardo', ...HORAS, valor: (x: any) => x?.totales?.minutosTarde ?? 0 } as ColumnaReporte<any>,
          { clave: 'minutosLaborados', titulo: 'Horas laboradas', ...HORAS, valor: (x: any) => x?.totales?.minutosLaborados ?? 0 } as ColumnaReporte<any>,
          total('jornadasSinSalida', 'Sin salida'),
        ],
      },
      {
        hoja: 'Justificaciones',
        titulo: 'Justificaciones',
        subtitulo,
        filas: justificaciones.map((j) => ({ ...j, persona: nombres.get(j.userId) ?? '' })),
        columnas: [
          { clave: 'fecha', titulo: 'Fecha', tipo: 'fecha' },
          { clave: 'persona', titulo: 'Persona', ancho: 28 },
          { clave: 'motivo', titulo: 'Motivo', ancho: 46 },
          { clave: 'quien', titulo: 'La justificó', ancho: 28 },
        ],
      },
    ],
  };
}

// ── Indicadores ───────────────────────────────────────────────────────────────

const pct = (v: number | null | undefined) => (v === null || v === undefined ? '-' : `${Math.round(v)} %`);

export function armarIndicadores(kpis: KpisEquipoResponse, p: Periodo, pedido: Periodo = p): ReporteArmado {
  const e = kpis.equipo.totales;
  type Fila = KpisEquipoResponse['personas'][number];
  return {
    filas: kpis.personas.length,
    notas: [...avisoDeInicio(pedido, p), ...kpis.supuestos],
    hojas: [{ hoja: 'Por persona', titulo: 'Indicadores del equipo', subtitulo: periodoLegible(p), columnas: COLUMNAS_KPIS_PERSONAS, filas: kpis.personas }],
    pdf: {
      acento: 'ops',
      cifras: [
        { label: 'Personas', value: String(kpis.personas.length) },
        { label: 'Retardos', value: String(e.retardos) },
        { label: 'Uniforme', value: pct(e.uniforme?.pct) },
        { label: 'Horas laboradas', value: horasLegibles(e.minutosLaborados) },
        { label: 'Horas productivas', value: horasLegibles(e.minutosProductivos) },
      ],
      notas: [
        'Son los mismos números de Desempeño. Dirección y el personal externo no se miden.',
        'Productividad es la parte de las horas laboradas que pasó dentro de una actividad.',
        ...avisoDeInicio(pedido, p),
        'El Excel explica cada cuenta en su hoja «Información».',
      ],
      secciones: [
        {
          titulo: 'Por persona',
          filas: kpis.personas,
          columnas: [
            { titulo: 'Persona', ancho: 24, valor: (f: Fila) => f.persona.nombre },
            { titulo: 'Puesto', ancho: 20, valor: (f: Fila) => f.persona.puesto ?? '-' },
            { titulo: 'Días', ancho: 7, alinear: 'right', valor: (f: Fila) => String(f.totales.diasConJornada) },
            { titulo: 'Sin checar', ancho: 9, alinear: 'right', valor: (f: Fila) => String(f.totales.diasSinChecada) },
            { titulo: 'Retardos', ancho: 9, alinear: 'right', valor: (f: Fila) => String(f.totales.retardos) },
            { titulo: 'Uniforme', ancho: 9, alinear: 'right', valor: (f: Fila) => pct(f.totales.uniforme?.pct) },
            { titulo: 'Laboradas', ancho: 12, alinear: 'right', valor: (f: Fila) => horasLegibles(f.totales.minutosLaborados) },
            { titulo: 'Productivas', ancho: 12, alinear: 'right', valor: (f: Fila) => horasLegibles(f.totales.minutosProductivos) },
            { titulo: 'Productividad', ancho: 11, alinear: 'right', valor: (f: Fila) => pct(f.totales.productividadPct) },
          ],
        },
      ],
    },
  };
}
