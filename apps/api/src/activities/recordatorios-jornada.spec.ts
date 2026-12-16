import {
  avisoPorVencer,
  avisoSinActividad,
  ejecutoresDeActividad,
  horarioDeRecordatorios,
  minutosAlLimite,
  necesitaActividad,
  tocaAvisoPorVencer,
  tocaAvisoSinActividad,
  minutoDelAviso,
  TOPE_SIN_ACTIVIDAD_DIA,
  INSISTENCIA_FABRICA,
  reglasInsistenciaDesde,
  yaEntrego,
} from './recordatorios-jornada';
import { RecordatoriosJornadaService } from './recordatorios-jornada.service';

// Jueves 29-10-2026, 11:00 en México (UTC−6).
const AHORA = new Date('2026-10-29T17:00:00Z');
const minDespues = (m: number) => new Date(AHORA.getTime() + m * 60_000);

describe('reglas de los recordatorios de jornada', () => {
  it('solo de lunes a sábado, de 7:00 a 20:00 de México', () => {
    expect(horarioDeRecordatorios(AHORA)).toBe(true);
    expect(horarioDeRecordatorios(new Date('2026-10-29T12:30:00Z'))).toBe(false); // 6:30
    expect(horarioDeRecordatorios(new Date('2026-10-30T02:30:00Z'))).toBe(false); // jue 20:30
    expect(horarioDeRecordatorios(new Date('2026-11-01T17:00:00Z'))).toBe(false); // domingo
  });

  it('insiste a quien está en jornada sin reloj corriendo; no en su comida ni fuera de jornada', () => {
    expect(necesitaActividad({ enJornada: true, enComida: false, relojCorriendo: false })).toBe(true);
    expect(necesitaActividad({ enJornada: true, enComida: false, relojCorriendo: true })).toBe(false);
    expect(necesitaActividad({ enJornada: true, enComida: true, relojCorriendo: false })).toBe(false);
    expect(necesitaActividad({ enJornada: false, enComida: false, relojCorriendo: false })).toBe(false);
  });

  it('«sin actividad» (Adam, 03-12 y 16-12 «cada hora»): 5 y 10 min y luego cada hora, hasta el tope de 60 al día', () => {
    const desde = minDespues(-600);
    const ahora = (m: number) => new Date(desde.getTime() + m * 60_000);
    const tras = (...min: number[]) => min.map(ahora);
    expect([0, 1, 2, 3, 4].map(minutoDelAviso)).toEqual([5, 10, 70, 130, 190]);
    expect(tocaAvisoSinActividad({ desde, enviadosHoy: [], ahora: ahora(4) })).toBe(false);
    expect(tocaAvisoSinActividad({ desde, enviadosHoy: [], ahora: ahora(5) })).toBe(true);
    expect(tocaAvisoSinActividad({ desde, enviadosHoy: tras(5), ahora: ahora(9) })).toBe(false);
    expect(tocaAvisoSinActividad({ desde, enviadosHoy: tras(5), ahora: ahora(10) })).toBe(true);
    expect(tocaAvisoSinActividad({ desde, enviadosHoy: tras(5, 10), ahora: ahora(69) })).toBe(false);
    expect(tocaAvisoSinActividad({ desde, enviadosHoy: tras(5, 10), ahora: ahora(70) })).toBe(true);
    // Los de antes de esta racha no cuentan para el escalón, sí para el tope.
    expect(tocaAvisoSinActividad({ desde: ahora(90), enviadosHoy: tras(5, 10, 20), ahora: ahora(95) })).toBe(true);
    const tope = Array.from({ length: TOPE_SIN_ACTIVIDAD_DIA }, (_, i) => ahora(i));
    expect(tocaAvisoSinActividad({ desde: ahora(500), enviadosHoy: tope, ahora: ahora(560) })).toBe(false);
  });

  it('el texto dice si tiene algo abierto o nada', () => {
    expect(avisoSinActividad(0).title).toBe('No tienes ninguna actividad abierta');
    expect(avisoSinActividad(1).message).toContain('Tienes 1 actividad abierta');
    expect(avisoSinActividad(3).message).toContain('Tienes 3 actividades abiertas');
  });

  it('minutos al límite: positivo antes, negativo después, null sin límite', () => {
    expect(minutosAlLimite(minDespues(25), AHORA)).toBe(25);
    expect(minutosAlLimite(minDespues(-40), AHORA)).toBe(-40);
    expect(minutosAlLimite(null, AHORA)).toBeNull();
  });

  it('se insiste desde 30 min antes del límite y después, si no la entregó y el límite es de hoy', () => {
    const base = { entregada: false, enJornada: true, limiteEsDeHoy: true };
    expect(tocaAvisoPorVencer({ ...base, minutos: 31 })).toBe(false);
    expect(tocaAvisoPorVencer({ ...base, minutos: 30 })).toBe(true);
    expect(tocaAvisoPorVencer({ ...base, minutos: -90 })).toBe(true);
    expect(tocaAvisoPorVencer({ ...base, minutos: 10, entregada: true })).toBe(false);
    expect(tocaAvisoPorVencer({ ...base, minutos: 10, enJornada: false })).toBe(false);
    expect(tocaAvisoPorVencer({ ...base, minutos: -9000, limiteEsDeHoy: false })).toBe(false);
    expect(tocaAvisoPorVencer({ ...base, minutos: null })).toBe(false);
  });

  it('el aviso dice cuánto falta o cuánto se pasó', () => {
    expect(avisoPorVencer({ anNumber: 'AN-0400', titulo: 'Peinado de cable', minutos: 20 }).title).toBe(
      'AN-0400 vence en 20 min',
    );
    expect(avisoPorVencer({ anNumber: 'AN-0400', titulo: 'x', minutos: 0 }).title).toBe('AN-0400 vence ahora');
    const pasada = avisoPorVencer({ anNumber: 'AN-0400', titulo: 'x', minutos: -75 });
    expect(pasada.title).toBe('AN-0400 ya pasó su límite (1 h 15 min)');
    expect(pasada.message).toContain('antes de checar tu salida');
  });

  it('en despacho, quien solo la reparte no la ejecuta; sin equipo, el responsable', () => {
    const t = new Date('2026-10-29T15:00:00Z');
    expect(
      ejecutoresDeActividad({
        responsableId: 39,
        assignmentCharge: 'despacho',
        assignees: [
          { userId: 39, rol: 'LEAD', asignadoAt: t },
          { userId: 40, rol: 'TECNICO', asignadoAt: t },
        ],
      }),
    ).toEqual([40]);
    expect(ejecutoresDeActividad({ responsableId: 8, assignmentCharge: 'ejecucion', assignees: [] })).toEqual([8]);
  });

  it('ya entregó con su fin real o con la evidencia completa', () => {
    const a = {
      assignees: [
        { userId: 1, finRealAt: AHORA },
        { userId: 2, finRealAt: null },
        { userId: 3, finRealAt: null },
      ],
      activityEvidences: [
        { userId: 2, status: 'COMPLETED' },
        { userId: 3, status: 'EXIT_PHOTO' },
      ],
    };
    expect(yaEntrego(1, a)).toBe(true);
    expect(yaEntrego(2, a)).toBe(true);
    expect(yaEntrego(3, a)).toBe(false);
  });
});

describe('RecordatoriosJornadaService', () => {
  function armar(opts: {
    dias?: Array<{ userId: number; companyId: number; user: { email: string; isActive: boolean } }>;
    comidas?: number[];
    relojes?: number[];
    actividades?: unknown[];
    cerrados?: Array<{ userId: number; endedAt: Date }>;
    avisados?: Array<{ userId: number; createdAt: Date }>;
    motivos?: Array<{ userId: number; aviso: string; estado: string; hasta: Date | null }>;
    jefe?: number | null;
    insistencia?: Record<string, number>;
  }) {
    const prisma = {
      attendanceDay: { findMany: jest.fn().mockResolvedValue(opts.dias ?? []) },
      lunchBreak: {
        findMany: jest.fn().mockResolvedValue((opts.comidas ?? []).map((userId) => ({ userId, checkoutTime: null }))),
      },
      activityWorkSession: {
        findMany: jest
          .fn()
          .mockResolvedValue([...(opts.relojes ?? []).map((userId) => ({ userId, endedAt: null })), ...(opts.cerrados ?? [])]),
      },
      notification: {
        findMany: jest.fn().mockResolvedValue(opts.avisados ?? []),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      activity: { findMany: jest.fn().mockResolvedValue(opts.actividades ?? []) },
      motivoAviso: { findMany: jest.fn().mockResolvedValue(opts.motivos ?? []) },
      user: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Persona Prueba', managerId: opts.jefe ?? null }) },
    };
    const notifications = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) };
    const parametros = opts.insistencia
      ? { insistencia: jest.fn().mockResolvedValue({ ...INSISTENCIA_FABRICA, ...opts.insistencia }) }
      : undefined;
    return { service: new RecordatoriosJornadaService(prisma as never, notifications as never, undefined, parametros as never), prisma, notifications };
  }
  const persona = (userId: number, email = `p${userId}@nexara.com.mx`) => ({
    userId,
    companyId: 1,
    // Entró hace una hora: ya le toca el primer escalón.
    lastEntryAt: minDespues(-60),
    user: { email, isActive: true },
  });
  const actividad = (over: Record<string, unknown> = {}) => ({
    id: 400,
    companyId: 1,
    anNumber: 'AN-0400',
    titulo: 'Peinado de cable',
    responsableId: 10,
    assignmentCharge: 'ejecucion',
    fechaInicio: new Date('2026-10-29T15:00:00Z'),
    fechaMaxima: minDespues(20),
    fechaEntregaEsperada: minDespues(20),
    periodoInicio: null,
    periodoFin: null,
    assignees: [{ userId: 10, rol: 'LEAD', asignadoAt: new Date('2026-10-29T14:00:00Z'), finRealAt: null }],
    activityEvidences: [],
    ...over,
  });

  it('fuera de horario no consulta nada', async () => {
    const { service, prisma } = armar({ dias: [persona(10)] });
    expect(await service.revisar(new Date('2026-11-01T17:00:00Z'))).toEqual({ sinActividad: 0, porVencer: 0 });
    expect(prisma.attendanceDay.findMany).not.toHaveBeenCalled();
  });

  it('al jefe se le quita el «sin actividad» de quien ya trabaja o come (avisos inteligentes, 11-12)', async () => {
    const { service, prisma } = armar({ dias: [persona(7), persona(8), persona(9)], relojes: [8], comidas: [9] });
    await service.revisar(AHORA);
    expect(prisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { type: 'SLA_ALERT', entityType: 'SinActividadJefe', relatedEntityId: { notIn: [7] } },
    });
  });

  it('avisa a quien no tiene reloj; no a quien trabaja, come o no es empleado', async () => {
    const { service, notifications } = armar({
      dias: [persona(7), persona(8), persona(9), persona(2, 'developer@nexara.com.mx')],
      relojes: [8],
      comidas: [9],
    });
    const r = await service.revisar(AHORA);
    expect(r.sinActividad).toBe(1);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        type: 'SLA_ALERT',
        priority: 'high',
        title: 'No tienes ninguna actividad abierta',
        collapseKey: 'nx_sin_actividad_u7',
        entrega: 'recordatorio',
        dedupeSeconds: 240,
      }),
    );
  });

  it('a los 5 y 10 min: acaba de cerrar un reloj y todavía no le toca', async () => {
    const { service, notifications } = armar({ dias: [persona(7)], cerrados: [{ userId: 7, endedAt: minDespues(-3) }] });
    await service.revisar(AHORA);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('con 60 avisos hoy ya no insiste', async () => {
    const seis = Array.from({ length: 60 }, (_, i) => ({ userId: 7, createdAt: minDespues(-600 + i * 10) }));
    const { service, notifications } = armar({ dias: [persona(7)], avisados: seis });
    await service.revisar(AHORA);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('a quien se le vence una actividad sin entregar, cada 30 min; con lo abierto en el texto de «sin actividad»', async () => {
    const { service, notifications } = armar({ dias: [persona(10)], actividades: [actividad()] });
    const r = await service.revisar(AHORA);
    expect(r).toEqual({ sinActividad: 1, porVencer: 1 });
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 10,
        type: 'ACTIVITY_OVERDUE',
        title: 'AN-0400 vence en 20 min',
        relatedEntityId: 400,
        relatedUrl: '/erp/actividades/400',
        collapseKey: 'nx_vence_400_u10',
        entrega: 'recordatorio',
        dedupeSeconds: 1740,
      }),
    );
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 10, message: expect.stringContaining('Tienes 1 actividad abierta') }),
    );
  });

  it('no insiste por vencer si ya entregó su evidencia', async () => {
    const { service, notifications } = armar({
      dias: [persona(10)],
      relojes: [10],
      actividades: [actividad({ activityEvidences: [{ userId: 10, status: 'COMPLETED' }] })],
    });
    expect(await service.revisar(AHORA)).toEqual({ sinActividad: 0, porVencer: 0 });
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('solo busca actividades que corren plazo (sin «Por Validar» ni cerradas)', async () => {
    const { service, prisma } = armar({ dias: [persona(10)], relojes: [10] });
    await service.revisar(AHORA);
    const estatus = prisma.activity.findMany.mock.calls[0][0].where.estatus.in as string[];
    expect(estatus).toEqual(expect.arrayContaining(['En Proceso', 'Asignada']));
    expect(estatus).not.toContain('Por Validar');
    expect(estatus).not.toContain('Finalizada');
  });

  it('un motivo pendiente o aceptado calla el aviso mientras dure; objetado o vencido, no', async () => {
    const pausa = (estado: string, hasta: Date | null) => ({ userId: 7, aviso: 'sin_actividad', estado, hasta });
    for (const m of [pausa('pendiente', minDespues(30)), pausa('aceptado', minDespues(30))]) {
      const { service, notifications } = armar({ dias: [persona(7)], motivos: [m] });
      await service.revisar(AHORA);
      expect(notifications.createNotification).not.toHaveBeenCalled();
    }
    for (const m of [pausa('objetado', minDespues(30)), pausa('pendiente', minDespues(-1))]) {
      const { service, notifications } = armar({ dias: [persona(7)], motivos: [m] });
      await service.revisar(AHORA);
      expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    }
  });

  it('desde el segundo aviso ofrece dejar motivo; desde el cuarto de la racha, avisa a su jefe una vez', async () => {
    // Entró hace una hora (persona): con «cada 10 min» y 3 avisos en esta racha, a los 60 min le toca el cuarto.
    const tres = [-55, -50, -40].map((m) => ({ userId: 7, createdAt: minDespues(m) }));
    const { service, notifications } = armar({ dias: [persona(7)], avisados: tres, jefe: 3, insistencia: { cadaSinActividadMin: 10 } });
    await service.revisar(AHORA);
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7, message: expect.stringContaining('registra tu motivo') }),
    );
    expect(notifications.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 3,
        entityType: 'SinActividadJefe',
        relatedEntityId: 7,
        triggerUserId: 7,
        title: 'Persona sigue sin actividad en curso',
        relatedUrl: '/erp/pizarra/7',
      }),
    );
  });

  it('en los primeros avisos no molesta al jefe', async () => {
    const { service, notifications } = armar({ dias: [persona(7)], jefe: 3 });
    await service.revisar(AHORA);
    expect(notifications.createNotification).toHaveBeenCalledTimes(1);
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 7 }));
  });

  it('Parámetros › Avisos: si la empresa pide avisar al jefe desde el segundo aviso, no espera al cuarto', async () => {
    const uno = [{ userId: 7, createdAt: minDespues(-55) }];
    const { service, notifications } = armar({ dias: [persona(7)], avisados: uno, jefe: 3, insistencia: { jefeSinActividadDesde: 2 } });
    await service.revisar(AHORA);
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 3, entityType: 'SinActividadJefe' }));
  });

  it('Parámetros › Avisos: el tope del día de la empresa calla antes que el de fábrica', async () => {
    const dos = [-50, -40].map((m) => ({ userId: 7, createdAt: minDespues(m) }));
    const { service, notifications } = armar({ dias: [persona(7)], avisados: dos, insistencia: { topeSinActividadDia: 2 } });
    await service.revisar(AHORA);
    expect(notifications.createNotification).not.toHaveBeenCalled();
  });

  it('Parámetros › Avisos: «por vencer» se repite cada cuanto diga la empresa', async () => {
    const { service, notifications } = armar({
      dias: [persona(10)], relojes: [10], actividades: [actividad()], insistencia: { cadaPorVencerMin: 60 },
    });
    await service.revisar(AHORA);
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'ACTIVITY_OVERDUE', dedupeSeconds: 59 * 60 }));
  });

  it('si Parámetros no se puede leer, insiste con las reglas de fábrica (5, 10 y cada hora)', async () => {
    // Entró hace 200 min: avisos a los 5, 10 y 70; el cuarto toca a los 130 y con él se entera su jefe.
    const tres = [-195, -190, -130].map((m) => ({ userId: 7, createdAt: minDespues(m) }));
    const { prisma, notifications } = armar({ dias: [{ ...persona(7), lastEntryAt: minDespues(-200) }], avisados: tres, jefe: 3 });
    const roto = { insistencia: jest.fn().mockRejectedValue(new Error('sin tabla')) };
    await new RecordatoriosJornadaService(prisma as never, notifications as never, undefined, roto as never).revisar(AHORA);
    expect(notifications.createNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 3, entityType: 'SinActividadJefe' }));
  });
});

describe('reglas de insistencia ajustables (Parámetros › Avisos)', () => {
  it('sin nada guardado rigen las de fábrica', () => {
    expect(reglasInsistenciaDesde()).toEqual(INSISTENCIA_FABRICA);
    expect(INSISTENCIA_FABRICA).toEqual({
      cadaSinActividadMin: 60, topeSinActividadDia: 60, cadaPorVencerMin: 30, jefeSinActividadDesde: 4, jefeSinEntradaTrasMin: 30, cadaSinEntradaMin: 60,
    });
  });

  it('con «cada 20 min» el tercer aviso toca a los 30 min de la racha, no a los 20', () => {
    const r = reglasInsistenciaDesde({ cadaSinActividadMin: 20 });
    expect([minutoDelAviso(0, r), minutoDelAviso(1, r), minutoDelAviso(2, r), minutoDelAviso(3, r)]).toEqual([5, 10, 30, 50]);
    expect(minutoDelAviso(2)).toBe(70);
  });

  it('el tope del día de la empresa manda', () => {
    const enviadosHoy = [-300, -200, -100].map(minDespues);
    const p = { desde: minDespues(-60), enviadosHoy, ahora: AHORA };
    expect(tocaAvisoSinActividad(p)).toBe(true);
    expect(tocaAvisoSinActividad(p, reglasInsistenciaDesde({ topeSinActividadDia: 3 }))).toBe(false);
  });

  it('acota basura: nunca más seguido que cada 5 min ni sin tope', () => {
    expect(
      reglasInsistenciaDesde({ cadaSinActividadMin: 0, topeSinActividadDia: 9999, cadaPorVencerMin: 1, jefeSinActividadDesde: 0, jefeSinEntradaTrasMin: -3 }),
    ).toEqual({ cadaSinActividadMin: 5, topeSinActividadDia: 200, cadaPorVencerMin: 10, jefeSinActividadDesde: 1, jefeSinEntradaTrasMin: 5, cadaSinEntradaMin: 60 });
    expect(reglasInsistenciaDesde({ cadaSinActividadMin: NaN }).cadaSinActividadMin).toBe(60);
    expect(reglasInsistenciaDesde({ cadaSinEntradaMin: 0 }).cadaSinEntradaMin).toBe(2);
    expect(reglasInsistenciaDesde({ cadaSinEntradaMin: 500 }).cadaSinEntradaMin).toBe(120);
  });
});
