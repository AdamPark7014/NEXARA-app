import { enVentanaDeCierre, salidaDeLaPersona, textoAvisoCierre } from './recordatorio-cierre';
import { RecordatorioCierreService } from './recordatorio-cierre.service';
import { buscarPorCerrar } from './por-cerrar';
import { salidaMasTarde } from './incumplimiento';

// Lunes 30-11-2026, 17:35 en México.
const AHORA = new Date('2026-11-30T23:35:00Z');

describe('aviso antes del cierre · reglas', () => {
  it('la ventana es la media hora previa a la salida de cada quien', () => {
    const oficina = salidaDeLaPersona(null);
    expect(oficina).toBe(18 * 60);
    expect([17 * 60 + 29, 17 * 60 + 30, 18 * 60, 18 * 60 + 1].map((m) => enVentanaDeCierre(m, oficina))).toEqual([false, true, true, false]);
    const temprano = salidaDeLaPersona({ entrada: '08:00', salida: '16:00' });
    expect([15 * 60 + 29, 15 * 60 + 30, 16 * 60].map((m) => enVentanaDeCierre(m, temprano))).toEqual([false, true, true]);
  });

  it('la salida es la misma que usa el cierre «No cumplida»: su horaSalida tal cual, o las 18:00', () => {
    // Solo entrada (hereda el resto): el cierre usa 18:00, no entrada + 9 h.
    expect(salidaDeLaPersona({ entrada: '08:00', salida: null })).toBe(18 * 60);
    // Solo salida, sin entrada: se respeta (antes se ignoraba y quedaban las 18:00).
    expect(salidaDeLaPersona({ entrada: null, salida: '16:00' })).toBe(16 * 60);
    expect(salidaDeLaPersona({ entrada: '08:00', salida: '17:00' })).toBe(17 * 60);
    // Sin horario, o con una hora que no es válida: 18:00.
    for (const salida of [undefined, null, '', 'tarde', '25:99']) {
      expect(salidaDeLaPersona({ entrada: '09:00', salida })).toBe(18 * 60);
    }
    // Es la misma regla, no una parecida: coincide con `salidaMasTarde` del cierre para cada caso.
    for (const salida of [null, '14:00', '16:30', '18:00', '22:00', '16:00:00', 'x']) {
      expect(salidaDeLaPersona({ entrada: '07:00', salida })).toBe(salidaMasTarde([salida]));
    }
  });

  it('el texto dice qué pasa y qué hacer, con 1, 3 y 5 folios', () => {
    const f = (n: number) => Array.from({ length: n }, (_, i) => ({ folio: `AN-040${i + 1}` }));
    expect(textoAvisoCierre(f(1)).message).toContain('AN-0401 sigue sin entregar');
    expect(textoAvisoCierre(f(3)).message).toContain('(AN-0401, AN-0402 y AN-0403)');
    expect(textoAvisoCierre(f(5)).message).toContain('AN-0401, AN-0402, AN-0403 y 2 más');
    for (const n of [1, 3, 5]) {
      expect(textoAvisoCierre(f(n)).message).toContain('«No cumplida»');
      expect(textoAvisoCierre(f(n)).message).toMatch(/Termínala/);
    }
  });
});

const actividad = (id: number, extra: Record<string, unknown> = {}) => ({
  id, anNumber: `AN-0${id}`, titulo: 'Instalar cámara', responsableId: 3, assignmentCharge: 'ejecucion',
  fechaInicio: null, fechaMaxima: new Date('2026-12-01T05:59:59Z'), fechaEntregaEsperada: null, periodoInicio: null, periodoFin: null,
  assignees: [], activityEvidences: [], ...extra,
});

describe('buscarPorCerrar', () => {
  it('reparte por persona lo abierto con límite de hoy, sin lo ya entregado ni lo de mañana', async () => {
    const findMany = jest.fn(async () => [
      actividad(401),
      actividad(402, { activityEvidences: [{ userId: 3, status: 'COMPLETED' }] }),
      actividad(403, { fechaMaxima: new Date('2026-12-02T05:59:59Z') }),
      actividad(404, { responsableId: 4 }),
    ]);
    const r = await buscarPorCerrar({ activity: { findMany } }, { userIds: [3, 4, 5], ahora: AHORA });
    expect(r.get(3)?.map((a) => a.folio)).toEqual(['AN-0401']);
    expect(r.get(4)?.map((a) => a.folio)).toEqual(['AN-0404']);
    expect(r.has(5)).toBe(false);
    const where = (findMany.mock.calls[0] as any)[0].where;
    expect(where.OR[0]).toEqual({ responsableId: { in: [3, 4, 5] } });
    expect(where.companyId).toBeUndefined();
    expect((await buscarPorCerrar({ activity: { findMany } }, { userIds: [], ahora: AHORA })).size).toBe(0);
  });

  it('el corte por tope es determinista y se queda con lo más reciente (id descendente)', async () => {
    const findMany = jest.fn(async () => []);
    await buscarPorCerrar({ activity: { findMany } }, { userIds: [3], ahora: AHORA });
    await buscarPorCerrar({ activity: { findMany } }, { userIds: [3, 4], ahora: AHORA, tope: 500 });
    const [uno, varios] = findMany.mock.calls.map((c) => (c as any)[0]);
    expect(uno.orderBy).toEqual({ id: 'desc' });
    expect(varios.orderBy).toEqual({ id: 'desc' });
    expect([uno.take, varios.take]).toEqual([50, 500]);
    // El `where` no cambió: sigue sin cota inferior de fecha (el descarte por 22-10 sigue en memoria).
    expect(JSON.stringify(uno.where)).not.toContain('gte');
  });

  it('lo vencido antes del 22-10-2026 sigue sin contarse', async () => {
    const findMany = jest.fn(async () => [
      actividad(410, { fechaMaxima: new Date('2026-10-21T05:59:59Z') }),
      actividad(411),
    ]);
    const r = await buscarPorCerrar({ activity: { findMany } }, { userIds: [3], ahora: AHORA });
    expect(r.get(3)?.map((a) => a.folio)).toEqual(['AN-0411']);
  });
});

describe('RecordatorioCierreService', () => {
  function armar(
    modo: 'apagada' | 'aprendizaje' | 'activa',
    opciones: {
      reclamoPerdido?: boolean;
      yaAvisado?: boolean;
      salida?: string;
      horario?: { horaEntrada: string | null; horaSalida: string | null };
    } = {},
  ) {
    const dia = (userId: number, email = `u${userId}@nexara.com.mx`) => ({
      userId, companyId: 1,
      user: {
        email, isActive: true,
        horario: opciones.horario ?? (opciones.salida ? { horaEntrada: '08:00', horaSalida: opciones.salida } : null),
      },
    });
    const prisma: any = {
      attendanceDay: { findMany: jest.fn(async () => [dia(3), dia(4), dia(9, 'developer@nexara.com.mx')]) },
      activity: { findMany: jest.fn(async () => [actividad(401), actividad(402)]) },
      userPreference: {
        findMany: jest.fn(async () => (opciones.yaAvisado ? [{ userId: 3, value: '2026-11-30' }] : [])),
        create: jest.fn(async () => {
          if (opciones.reclamoPerdido) throw Object.assign(Object.create(require('@prisma/client').Prisma.PrismaClientKnownRequestError.prototype), { code: 'P2002' });
          return {};
        }),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const notifications = { createNotification: jest.fn(async () => ({ id: 1 })) };
    const reglas = {
      modo: jest.fn(async () => modo),
      decidir: jest.fn(async (_c: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })),
    };
    const svc = new RecordatorioCierreService(prisma, notifications as never, reglas as never);
    return { svc, prisma, notifications, reglas };
  }

  it('apagada: ninguna consulta', async () => {
    const { svc, prisma } = armar('apagada');
    expect(await svc.revisar(AHORA)).toMatchObject({ enJornada: 0, avisados: 0 });
    expect(prisma.attendanceDay.findMany).not.toHaveBeenCalled();
  });

  it('aprendizaje: no manda nada y cuenta una vez por persona aunque pase seis veces', async () => {
    const { svc, notifications, reglas, prisma } = armar('aprendizaje');
    const primera = await svc.revisar(AHORA);
    expect(primera).toMatchObject({ enJornada: 2, enVentana: 2, conPendientes: 1, avisados: 0, habrianRecibido: 1 });
    for (let i = 1; i < 6; i += 1) await svc.revisar(new Date(AHORA.getTime() + i * 5 * 60_000));
    expect(notifications.createNotification).not.toHaveBeenCalled();
    expect(prisma.userPreference.create).not.toHaveBeenCalled();
    // Una evaluación por persona en ventana: la 3 (con pendientes) y la 4 (sin).
    expect(reglas.decidir.mock.calls.map((c) => c[1].chocaria).sort()).toEqual([false, true]);
  });

  it('activa: un aviso solo a quien tiene pendientes, reclamando el día', async () => {
    const { svc, notifications, prisma } = armar('activa');
    expect(await svc.revisar(AHORA)).toMatchObject({ conPendientes: 1, avisados: 1 });
    const [aviso] = notifications.createNotification.mock.calls[0] as any[];
    expect(aviso).toMatchObject({ userId: 3, type: 'ACTIVITY_OVERDUE', entityType: 'User', companyId: 1 });
    expect(aviso.message).toContain('AN-0401 y AN-0402');
    expect(prisma.userPreference.create).toHaveBeenCalledWith({ data: { userId: 3, key: 'recordatorio_cierre', value: '2026-11-30' } });
  });

  it('activa: si otra instancia ganó el reclamo o ya se avisó hoy, no manda', async () => {
    const perdido = armar('activa', { reclamoPerdido: true });
    expect((await perdido.svc.revisar(AHORA)).avisados).toBe(0);
    expect(perdido.notifications.createNotification).not.toHaveBeenCalled();
    const repetido = armar('activa', { yaAvisado: true });
    expect((await repetido.svc.revisar(AHORA)).avisados).toBe(0);
    expect(repetido.prisma.userPreference.create).not.toHaveBeenCalled();
  });

  it('horario con solo la entrada: sale a las 18:00 como para el cierre, así que a las 17:35 sí está en ventana', async () => {
    // Antes se estimaba entrada + 9 h = 17:00 y el aviso había salido a las 16:30, una hora y media antes del cierre.
    const { svc } = armar('activa', { horario: { horaEntrada: '08:00', horaSalida: null } });
    expect(await svc.revisar(AHORA)).toMatchObject({ enJornada: 2, enVentana: 2, conPendientes: 1, avisados: 1 });
  });

  it('horario con solo la salida (16:00): usa esa salida y a las 17:35 ya no está en ventana', async () => {
    // Antes se ignoraba sin horaEntrada y quedaban las 18:00.
    const { svc } = armar('activa', { horario: { horaEntrada: null, horaSalida: '16:00' } });
    expect(await svc.revisar(AHORA)).toMatchObject({ enJornada: 2, enVentana: 0, avisados: 0 });
    // A las 15:45 sí: dentro de la media hora previa a su salida.
    const aLas1545 = new Date('2026-11-30T21:45:00Z');
    const { svc: otro } = armar('activa', { horario: { horaEntrada: null, horaSalida: '16:00' } });
    expect(await otro.revisar(aLas1545)).toMatchObject({ enVentana: 2 });
  });

  it('fuera de su ventana (sale a las 16:00 y son las 17:35) no se le avisa', async () => {
    const { svc, prisma } = armar('activa', { salida: '16:00' });
    expect(await svc.revisar(AHORA)).toMatchObject({ enJornada: 2, enVentana: 0, avisados: 0 });
    expect(prisma.activity.findMany).not.toHaveBeenCalled();
  });
});
