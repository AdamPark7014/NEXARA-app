/**
 * «¿Qué hizo sola?»: lo que Nexara cerró, avisó o acomodó sin que nadie se lo pidiera en las últimas 24 horas, contado de
 * los registros que dejó cada tarea. Solo de la empresa de quien mira (los enlaces abren SUS pantallas) y sin nombres.
 *
 * Una cosa nueva entra con su consulta en `contarLoQueHizo` y su frase en `cosasHechas`. Aquí no se actúa sobre nada.
 */
import type { PrismaService } from '../../prisma/prisma.service.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import { lecturaGuardada } from '../../ai/revision/prerevision-evidencia.js';

export const HORAS_DE_LO_HECHO = 24;

export type CosaHecha = {
  clave: string;
  cuantas: number;
  titulo: string;
  detalle: string;
  /** La pantalla donde se ve; null si no hay una sola. */
  ruta: string | null;
};
export type LoQueHizo = { desde: string; horas: number; cosas: CosaHecha[] };

export type ConteoDeLoHecho = {
  actividadesCerradas: number;
  jornadasCerradas: number;
  avisosJornada: number;
  personasAvisadas: number;
  motivosRecibidos: number;
  recordatoriosPlan: number;
  recordatoriosCierre: number;
  evidenciasMiradas: number;
  evidenciasConDuda: number;
  incidencias: number;
  cotizacionesArchivadas: number;
  proyectosArchivados: number;
};

const s = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-MX')} ${n === 1 ? uno : varios}`;

/** Lo contado, en palabras. Lo que no pasó no se enseña. Primero lo que le cambia algo a la gente. */
export function cosasHechas(c: ConteoDeLoHecho): CosaHecha[] {
  const recordatorios = c.recordatoriosPlan + c.recordatoriosCierre;
  const todas: CosaHecha[] = [
    {
      clave: 'actividades-cerradas',
      cuantas: c.actividadesCerradas,
      titulo: `Cerró ${s(c.actividadesCerradas, 'actividad sin entregar', 'actividades sin entregar')}`,
      detalle: `${c.actividadesCerradas === 1 ? 'Quedó' : 'Quedaron'} como «No cumplida» al terminar el día.`,
      ruta: '/erp/actividades',
    },
    {
      clave: 'jornadas-cerradas',
      cuantas: c.jornadasCerradas,
      titulo: `Cerró ${s(c.jornadasCerradas, 'jornada sin salida', 'jornadas sin salida')}`,
      detalle: 'Alguien olvidó registrar su salida. RH puede corregir la hora.',
      ruta: '/erp/asistencias',
    },
    {
      clave: 'incidencias',
      cuantas: c.incidencias,
      titulo: `Levantó ${s(c.incidencias, 'incidencia', 'incidencias')}`,
      detalle: 'Desde Asistencia, Almacén y Actividades. Qué procede lo decide RH.',
      ruta: '/erp/hr/incidencias',
    },
    {
      clave: 'avisos-jornada',
      cuantas: c.avisosJornada,
      titulo: `Mandó ${s(c.avisosJornada, 'aviso', 'avisos')} de asistencia y actividad`,
      detalle: `A ${s(c.personasAvisadas, 'persona', 'personas')}. ${c.motivosRecibidos ? `Recibió ${s(c.motivosRecibidos, 'motivo', 'motivos')}, que decide el jefe de cada quien.` : 'Nadie mandó un motivo.'}`,
      ruta: '/erp/asistencias',
    },
    {
      clave: 'recordatorios-supervision',
      cuantas: recordatorios,
      titulo: `Recordó ${[
        c.recordatoriosPlan ? s(c.recordatoriosPlan, 'plan del día', 'planes del día') : '',
        c.recordatoriosCierre ? s(c.recordatoriosCierre, 'cierre del día', 'cierres del día') : '',
      ].filter(Boolean).join(' y ')}`,
      detalle: 'A los encargados que todavía no lo mandaban.',
      ruta: '/erp/supervision',
    },
    {
      clave: 'evidencias-miradas',
      cuantas: c.evidenciasMiradas,
      titulo: `Miró ${s(c.evidenciasMiradas, 'evidencia', 'evidencias')} antes que el jefe`,
      detalle: c.evidenciasConDuda ? `En ${c.evidenciasConDuda} encontró una foto borrosa o que no corresponde. Aprueba el jefe.` : 'No encontró fotos con problema. Aprueba el jefe.',
      ruta: null,
    },
    {
      clave: 'cotizaciones-archivadas',
      cuantas: c.cotizacionesArchivadas,
      titulo: `Archivó ${s(c.cotizacionesArchivadas, 'cotización vencida', 'cotizaciones vencidas')}`,
      detalle: 'Se ven y se reactivan desde «Archivo».',
      ruta: '/erp/cotizaciones/archivo',
    },
    {
      clave: 'proyectos-archivados',
      cuantas: c.proyectosArchivados,
      titulo: `Archivó ${s(c.proyectosArchivados, 'proyecto vencido', 'proyectos vencidos')}`,
      detalle: 'Pasaron su fecha sin estar en curso. Se reactivan desde «Archivo».',
      ruta: '/erp/proyectos/archivo',
    },
  ];
  return todas.filter((x) => x.cuantas > 0);
}

/** Los avisos de asistencia y actividad que salen de una tarea programada, no de una persona. */
const AVISOS_DE_TAREA = [
  { entityType: { in: ['RecordatorioEntrada', 'SinEntradaJefe', 'SinActividadJefe', 'AvisoComida'] } },
  { type: 'SLA_ALERT' as const, entityType: 'User' },
  { type: 'ACTIVITY_OVERDUE' as const },
];

export async function contarLoQueHizo(prisma: PrismaService, companyId: number, desde: Date): Promise<ConteoDeLoHecho> {
  const enEmpresa = { companyMemberships: { some: { companyId } } };
  // Una de cada cuatro notificaciones se guarda sin empresa (las crean tareas sin sesión): se cuentan por su dueño.
  const suya = { OR: [{ companyId }, { companyId: null, user: enEmpresa }] };
  return withTenantBypassAsync(async () => {
    const [actividadesCerradas, jornadasCerradas, avisos, motivosRecibidos, recordatoriosPlan, recordatoriosCierre, miradas, incidencias, cotizacionesArchivadas, proyectosArchivados] =
      await Promise.all([
        prisma.activityNonCompliance.count({ where: { companyId, origen: 'CIERRE_JORNADA', registradoAt: { gte: desde } } }),
        prisma.attendance.count({ where: { companyId, type: 'salida', cierreAutomatico: true, timestamp: { gte: desde } } }),
        prisma.notification.groupBy({
          by: ['userId'],
          where: { createdAt: { gte: desde }, AND: [suya, { OR: AVISOS_DE_TAREA }] },
          _count: { _all: true },
        }),
        prisma.motivoAviso.count({ where: { companyId, createdAt: { gte: desde } } }),
        // «Recordar» también lo puede tocar una persona; ese texto dice quién espera el plan.
        prisma.notification.count({
          where: { createdAt: { gte: desde }, AND: [suya], entityType: 'PlanDiario', title: { in: ['Falta tu plan del día', 'Falta tu plan de mañana'] }, NOT: { message: { contains: 'espera saber' } } },
        }),
        prisma.notification.count({ where: { createdAt: { gte: desde }, AND: [suya], entityType: 'CierreDiario', title: 'Falta el cierre del día' } }),
        prisma.activityEvidence.findMany({ where: { companyId, prerevisionAt: { gte: desde } }, select: { prerevision: true }, take: 500 }),
        prisma.incidenciaPersonal.count({ where: { companyId, creadoPorId: null, createdAt: { gte: desde } } }),
        prisma.cotizacion.count({ where: { companyId, deletedAt: null, archivadaAt: { gte: desde }, archivadaMotivo: { in: ['VENCIDA', 'BORRADOR_VIEJO'] } } }),
        prisma.operationalProject.count({ where: { companyId, deletedAt: null, archivadoAt: { gte: desde }, archivadoMotivo: 'VENCIDO' } }),
      ]);
    return {
      actividadesCerradas,
      jornadasCerradas,
      avisosJornada: avisos.reduce((t, a) => t + a._count._all, 0),
      personasAvisadas: avisos.length,
      motivosRecibidos,
      recordatoriosPlan,
      recordatoriosCierre,
      evidenciasMiradas: miradas.length,
      evidenciasConDuda: miradas.filter((m) => lecturaGuardada(m.prerevision)?.fotos.some((f) => f.borrosa || f.noCorresponde)).length,
      incidencias,
      cotizacionesArchivadas,
      proyectosArchivados,
    };
  });
}

export async function loQueHizoSola(prisma: PrismaService, companyId: number | null, ahora: Date): Promise<LoQueHizo> {
  const desde = new Date(ahora.getTime() - HORAS_DE_LO_HECHO * 3_600_000);
  const cosas = companyId ? cosasHechas(await contarLoQueHizo(prisma, companyId, desde)) : [];
  return { desde: desde.toISOString(), horas: HORAS_DE_LO_HECHO, cosas };
}
