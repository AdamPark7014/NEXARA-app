import { IncidenciasSolasService } from './incidencias-solas.service.js';

/** Jueves 24-12-2026, 10:25 en México. */
const AHORA = new Date('2026-12-24T16:25:00.000Z');
const diaKpi = (d: object) => ({ sinChecada: false, faltaJustificada: false, conJornada: true, retardo: false, minutosTarde: 0, uniformeOk: null, ...d });

function crear(o: { dias?: Array<{ id: number; dias: any[] }>; previas?: any[]; anteriores?: number; herramientas?: any[]; ajuste?: string; abiertas?: any[]; justificadas?: any[] } = {}) {
  const prisma: any = {
    systemSetting: { findFirst: jest.fn().mockResolvedValue(o.ajuste == null ? null : { value: o.ajuste }) },
    incidenciaPersonal: {
      findMany: jest.fn((a: any) => Promise.resolve(a.where.decision === null ? o.abiertas ?? [] : o.previas ?? [])),
      count: jest.fn().mockResolvedValue(o.anteriores ?? 0),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    attendanceJustification: { findMany: jest.fn().mockResolvedValue(o.justificadas ?? []) },
    toolRequest: { findMany: jest.fn().mockResolvedValue(o.herramientas ?? []) },
    activityNonCompliance: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 5, nombre: 'Persona Prueba' }]) },
  };
  const kpis: any = { getEquipo: jest.fn().mockResolvedValue({ personas: (o.dias ?? []).map((p) => ({ persona: { id: p.id }, dias: p.dias })) }) };
  const aprobaciones: any = { idsRh: jest.fn().mockResolvedValue([24]) };
  const avisos: any = { createNotification: jest.fn().mockResolvedValue({}) };
  return { prisma, kpis, avisos, servicio: new IncidenciasSolasService(prisma, kpis, aprobaciones, avisos) };
}

describe('las incidencias llegan solas', () => {
  it('levanta la falta de ayer, la deja por decidir y avisa una vez a RH', async () => {
    const { servicio, prisma, kpis, avisos } = crear({ dias: [{ id: 5, dias: [diaKpi({ fecha: '2026-12-23', sinChecada: true, conJornada: false })] }] });
    await expect(servicio.revisar(2, AHORA)).resolves.toEqual({ nuevas: 1, porDecidir: 1, cerradas: 0 });
    expect(kpis.getEquipo.mock.calls[0][2]).toEqual({ desde: '2026-12-23', hasta: '2026-12-24' });
    expect(prisma.incidenciaPersonal.createMany.mock.calls[0][0]).toMatchObject({ skipDuplicates: true, data: [{ clave: 'SIN_CHECADA:5:2026-12-23', decision: null, semanaNomina: '2026-12-21' }] });
    expect(avisos.createNotification).toHaveBeenCalledTimes(1);
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({ userId: 24, type: 'INCIDENCIAS_POR_DECIDIR', message: 'Persona Prueba: sin checada de entrada.' });
  });

  it('un primer retardo queda como registro y no molesta a nadie; el tercero sí', async () => {
    const dias = [{ id: 5, dias: [diaKpi({ fecha: '2026-12-24', retardo: true, minutosTarde: 12 })] }];
    const uno = crear({ dias });
    await uno.servicio.revisar(2, AHORA);
    expect(uno.prisma.incidenciaPersonal.createMany.mock.calls[0][0].data[0]).toMatchObject({ decision: 'SOLO_REGISTRO' });
    expect(uno.avisos.createNotification).not.toHaveBeenCalled();
    const tres = crear({ dias, anteriores: 2 });
    await tres.servicio.revisar(2, AHORA);
    expect(tres.prisma.incidenciaPersonal.createMany.mock.calls[0][0].data[0]).toMatchObject({ decision: null });
    expect(tres.avisos.createNotification).toHaveBeenCalledTimes(1);
  });

  it('no repite la que ya está ni toca la que alguien decidió', async () => {
    const dias = [{ id: 5, dias: [diaKpi({ fecha: '2026-12-24', retardo: true, minutosTarde: 12 })] }];
    const previa = { id: 1, clave: 'RETARDO:5:2026-12-24', userId: 5, asunto: 'RETARDO', origen: 'ASISTENCIA', fecha: new Date('2026-12-24'), concepto: 'Retardo de 30 minutos', estado: 'REGISTRADA', decision: 'LLAMADA_ATENCION', decididaPorId: 24 };
    const { servicio, prisma } = crear({ dias, previas: [previa] });
    await servicio.revisar(2, AHORA);
    expect(prisma.incidenciaPersonal.createMany).not.toHaveBeenCalled();
    expect(prisma.incidenciaPersonal.updateMany).not.toHaveBeenCalled();
  });

  it('cierra la que se corrigió en Asistencia, pero no la de quien ya no se mide', async () => {
    const previa = { id: 1, clave: 'SIN_CHECADA:5:2026-12-23', userId: 5, asunto: 'SIN_CHECADA', origen: 'ASISTENCIA', fecha: new Date('2026-12-23'), concepto: 'Sin checada de entrada', estado: 'REGISTRADA', decision: null, decididaPorId: null };
    const si = crear({ dias: [{ id: 5, dias: [diaKpi({ fecha: '2026-12-23' })] }], previas: [previa] });
    await expect(si.servicio.revisar(2, AHORA)).resolves.toMatchObject({ cerradas: 1 });
    expect(si.prisma.incidenciaPersonal.updateMany.mock.calls[0][0].data).toMatchObject({ decision: 'SIN_EFECTO', estado: 'CANCELADA', decisionNota: 'Se corrigió en Asistencia.' });
    const no = crear({ dias: [], previas: [previa] });
    await expect(no.servicio.revisar(2, AHORA)).resolves.toMatchObject({ cerradas: 0 });
  });

  it('si se cerró sola y vuelve a faltar la checada, se abre otra vez', async () => {
    const previa = { id: 1, clave: 'SIN_CHECADA:5:2026-12-23', userId: 5, asunto: 'SIN_CHECADA', origen: 'ASISTENCIA', fecha: new Date('2026-12-23'), concepto: 'Sin checada de entrada', estado: 'CANCELADA', decision: 'SIN_EFECTO', decididaPorId: null };
    const { servicio, prisma } = crear({ dias: [{ id: 5, dias: [diaKpi({ fecha: '2026-12-23', sinChecada: true, conJornada: false })] }], previas: [previa] });
    await servicio.revisar(2, AHORA);
    expect(prisma.incidenciaPersonal.updateMany.mock.calls[0][0].data).toMatchObject({ estado: 'REGISTRADA', decision: null });
  });

  it('una falta justificada días después se cierra con su motivo', async () => {
    const { servicio, prisma } = crear({
      abiertas: [{ id: 8, userId: 5, fecha: new Date('2026-12-18') }],
      justificadas: [{ userId: 5, date: new Date('2026-12-18T00:00:00Z'), reason: 'Cita médica con receta' }],
    });
    await expect(servicio.revisar(2, AHORA)).resolves.toMatchObject({ cerradas: 1 });
    expect(prisma.incidenciaPersonal.updateMany.mock.calls[0][0].data).toMatchObject({ decision: 'JUSTIFICADA', tipo: 'FALTA_JUSTIFICADA', decisionNota: 'Cita médica con receta' });
  });

  it('solo levanta herramienta que venció hace poco', async () => {
    const { servicio, prisma } = crear({ herramientas: [{ id: 3, usuarioId: 5, toolName: 'Escalera', expectedReturnDate: new Date('2026-12-22T18:00:00Z') }] });
    await servicio.revisar(2, AHORA);
    const { expectedReturnDate } = prisma.toolRequest.findMany.mock.calls[0][0].where;
    expect([expectedReturnDate.gte.toISOString(), expectedReturnDate.lt.toISOString()]).toEqual(['2026-12-17T06:00:00.000Z', '2026-12-24T06:00:00.000Z']);
    expect(prisma.incidenciaPersonal.createMany.mock.calls[0][0].data[0]).toMatchObject({ asunto: 'HERRAMIENTA_TARDE', origen: 'ALMACEN', decision: null });
  });

  it('con el ajuste en 0 no levanta nada', async () => {
    const { servicio, kpis } = crear({ ajuste: '0' });
    await expect(servicio.revisar(2, AHORA)).resolves.toEqual({ nuevas: 0, porDecidir: 0, cerradas: 0 });
    expect(kpis.getEquipo).not.toHaveBeenCalled();
  });
});
