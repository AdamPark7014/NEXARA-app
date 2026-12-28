import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MeetingsService } from './meetings.service.js';

// `close()` relee la reunión con sus acuerdos al terminar, así que el doble
// tiene que parecerse a lo que devuelve el `include`, no sólo al `select`.
const REUNION = {
  id: 5,
  estado: 'PROGRAMADA',
  realizadaAt: null,
  notas: null,
  asistentes: [],
  acuerdos: [],
};
const ACUERDO = {
  id: 8,
  estado: 'PENDIENTE',
  tipo: 'ACUERDO',
  cumplidoAt: null,
  responsableId: 3,
  fechaCompromiso: null,
};

function build(over: Record<string, any> = {}) {
  const prisma = {
    operationalMeeting: {
      findFirst: jest.fn().mockResolvedValue(REUNION),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 5 }),
      update: jest.fn().mockResolvedValue({ id: 5 }),
    },
    meetingAgreement: {
      findFirst: jest.fn().mockResolvedValue(ACUERDO),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ ...ACUERDO }),
      update: jest.fn().mockResolvedValue({ ...ACUERDO }),
    },
    meetingAttendee: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      upsert: jest.fn().mockResolvedValue({ id: 1 }),
    },
    user: {
      findMany: jest.fn().mockImplementation(({ where }: any) => Promise.resolve(where.id.in.map((id: number) => ({ id })))),
      findUnique: jest.fn().mockResolvedValue({ roleKey: 'dir_operaciones', email: 'direccion@prueba.test' }),
    },
    activity: { findFirst: jest.fn().mockResolvedValue({ id: 10 }) },
    $transaction: jest.fn(async (fn: any) =>
      fn({
        meetingAttendee: prismaRef.meetingAttendee,
      }),
    ),
    ...over,
  };
  const prismaRef = prisma;

  return { service: new MeetingsService(prisma as any), prisma };
}

describe('convocar una reunión', () => {
  it('la diaria se convoca sin escribir nada: título, hora y agenda salen del tipo', async () => {
    const { service, prisma } = build();
    await service.create({ tipo: 'DIARIA', fecha: '2026-08-17' }, 3, 7);

    const data = prisma.operationalMeeting.create.mock.calls[0][0].data;
    expect(data.titulo).toBe('Reunión diaria');
    expect(data.horaInicio).toBe('10:00');
    expect(data.agenda).toContain('Prioridades del día');
  });

  it('la junta del viernes trae "Lecciones aprendidas" en la agenda', async () => {
    const { service, prisma } = build();
    await service.create({ tipo: 'CIERRE_SEMANAL', fecha: '2026-08-21' }, 3, 7);
    expect(prisma.operationalMeeting.create.mock.calls[0][0].data.agenda).toContain(
      'Lecciones aprendidas',
    );
  });

  it('quien convoca queda como facilitador si no se indica otro', async () => {
    const { service, prisma } = build();
    await service.create({ tipo: 'DIARIA', fecha: '2026-08-17' }, 3, 7);
    expect(prisma.operationalMeeting.create.mock.calls[0][0].data.facilitadorId).toBe(3);
  });

  it('rechaza un tipo que no es de la casa', async () => {
    const { service } = build();
    await expect(service.create({ tipo: 'CAFE' as any, fecha: '2026-08-17' }, 3, 7)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rechaza una fecha inválida', async () => {
    const { service } = build();
    await expect(service.create({ tipo: 'DIARIA', fecha: 'mañana' }, 3, 7)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('no convoca a alguien de otra empresa', async () => {
    // La lista de asistencia dejaria de ser prueba de nada.
    const { service } = build({ user: { findMany: jest.fn().mockResolvedValue([{ id: 3 }]) } });
    await expect(
      service.create({ tipo: 'DIARIA', fecha: '2026-08-17', asistentes: [3, 999] }, 3, 7),
    ).rejects.toThrow(BadRequestException);
  });

  it('una hora con formato raro no se inventa: cae al valor del tipo', async () => {
    const { service, prisma } = build();
    await service.create({ tipo: 'DIARIA', fecha: '2026-08-17', horaInicio: '99:99' }, 3, 7);
    expect(prisma.operationalMeeting.create.mock.calls[0][0].data.horaInicio).toBe('10:00');
  });
});

describe('cerrar la reunión', () => {
  it('sella estado y fecha', async () => {
    const { service, prisma } = build();
    await service.close(5, { notas: 'se acordó X' }, 7);

    const data = prisma.operationalMeeting.update.mock.calls[0][0].data;
    expect(data.estado).toBe('REALIZADA');
    expect(data.realizadaAt).toBeInstanceOf(Date);
    expect(data.notas).toBe('se acordó X');
  });

  it('una reunión cancelada no se da por realizada', async () => {
    // Seria un acta de algo que no ocurrio.
    const { service } = build({
      operationalMeeting: {
        findFirst: jest.fn().mockResolvedValue({ ...REUNION, estado: 'CANCELADA' }),
      },
    });
    await expect(service.close(5, {}, 7)).rejects.toThrow(BadRequestException);
  });

  it('no se puede devolver a "programada" una ya realizada', async () => {
    const { service } = build({
      operationalMeeting: {
        findFirst: jest.fn().mockResolvedValue({ ...REUNION, estado: 'REALIZADA' }),
        update: jest.fn(),
      },
    });
    await expect(service.update(5, { estado: 'PROGRAMADA' }, 7)).rejects.toThrow(BadRequestException);
  });
});

describe('acuerdos, lecciones y riesgos', () => {
  it('un acuerdo sin responsable se rechaza', async () => {
    const { service } = build();
    await expect(service.addAgreement(5, { descripcion: 'pedir material' }, 7)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('una lección aprendida no necesita responsable', async () => {
    const { service, prisma } = build();
    await service.addAgreement(5, { tipo: 'LECCION', descripcion: 'confirmar acceso la víspera' }, 7);

    const data = prisma.meetingAgreement.create.mock.calls[0][0].data;
    expect(data.tipo).toBe('LECCION');
    expect(data.responsableId).toBeNull();
  });

  it('un riesgo tampoco', async () => {
    const { service, prisma } = build();
    await service.addAgreement(5, { tipo: 'RIESGO', descripcion: 'lluvias la próxima semana' }, 7);
    expect(prisma.meetingAgreement.create.mock.calls[0][0].data.tipo).toBe('RIESGO');
  });

  it('el acuerdo puede colgar de la actividad de la que se habló', async () => {
    const { service, prisma } = build();
    await service.addAgreement(
      5,
      { descripcion: 'reprogramar visita', responsableId: 3, activityId: 10 },
      7,
    );
    expect(prisma.meetingAgreement.create.mock.calls[0][0].data.activityId).toBe(10);
  });

  it('no acepta una actividad de otra empresa', async () => {
    const { service } = build({ activity: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(
      service.addAgreement(5, { descripcion: 'x', responsableId: 3, activityId: 999 }, 7),
    ).rejects.toThrow(NotFoundException);
  });

  it('cumplir sella la fecha', async () => {
    const { service, prisma } = build();
    await service.updateAgreement(5, 8, { estado: 'CUMPLIDO' }, 7);
    expect(prisma.meetingAgreement.update.mock.calls[0][0].data.cumplidoAt).toBeInstanceOf(Date);
  });

  it('reabrir limpia la fecha de cumplimiento', async () => {
    const { service, prisma } = build({
      meetingAgreement: {
        findFirst: jest.fn().mockResolvedValue({ ...ACUERDO, estado: 'CUMPLIDO', cumplidoAt: new Date() }),
        update: jest.fn().mockResolvedValue(ACUERDO),
      },
    });
    await service.updateAgreement(5, 8, { estado: 'PENDIENTE' }, 7);
    expect(prisma.meetingAgreement.update.mock.calls[0][0].data.cumplidoAt).toBeNull();
  });

  it('volver a cerrar conserva la fecha original, que es la evidencia', async () => {
    const original = new Date('2026-03-02T10:00:00Z');
    const { service, prisma } = build({
      meetingAgreement: {
        findFirst: jest.fn().mockResolvedValue({ ...ACUERDO, estado: 'CUMPLIDO', cumplidoAt: original }),
        update: jest.fn().mockResolvedValue(ACUERDO),
      },
    });
    await service.updateAgreement(5, 8, { estado: 'CUMPLIDO' }, 7);
    expect(prisma.meetingAgreement.update.mock.calls[0][0].data.cumplidoAt).toBe(original);
  });

  it('un acuerdo no puede quedarse sin responsable al editarlo', async () => {
    const { service } = build();
    await expect(service.updateAgreement(5, 8, { responsableId: null }, 7)).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('mis acuerdos', () => {
  it('sólo puedo mover los míos', async () => {
    // Quien no conduce la reunion no debe cerrar el acuerdo de otro.
    const { service } = build({
      meetingAgreement: { findFirst: jest.fn().mockResolvedValue({ ...ACUERDO, responsableId: 99 }) },
    });
    await expect(service.updateMyAgreement(8, 3, { estado: 'CUMPLIDO' }, 7)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('el mío sí lo cierro', async () => {
    const { service, prisma } = build();
    await service.updateMyAgreement(8, 3, { estado: 'CUMPLIDO' }, 7);
    expect(prisma.meetingAgreement.update.mock.calls[0][0].data.estado).toBe('CUMPLIDO');
  });

  it('cuenta cuántos de los míos van tarde', async () => {
    const { service } = build({
      meetingAgreement: {
        findMany: jest.fn().mockResolvedValue([
          { estado: 'PENDIENTE', fechaCompromiso: new Date('2020-01-01T00:00:00Z') },
          { estado: 'PENDIENTE', fechaCompromiso: null },
        ]),
      },
    });

    const mios = await service.myAgreements(3, 7);
    expect(mios.total).toBe(2);
    expect(mios.vencidos).toBe(1);
  });
});

describe('el acuerdo se vuelve actividad del responsable', () => {
  const conActividades = (create = jest.fn().mockResolvedValue({ id: 77 })) => {
    const prisma = build({
      operationalMeeting: {
        findFirst: jest.fn().mockResolvedValue({ ...REUNION, titulo: 'Planeación', fecha: new Date('2026-10-12T00:00:00Z') }),
      },
    }).prisma;
    prisma.meetingAgreement.create.mockResolvedValue({
      ...ACUERDO,
      descripcion: 'Cotizar cámaras de Tox',
      activityId: null,
      fechaCompromiso: new Date('2126-10-16T00:00:00Z'),
    });
    const activities = { create };
    return { service: new MeetingsService(prisma as any, activities as any), prisma, activities };
  };

  it('con la casilla crea una tarea interna del día del compromiso y la liga', async () => {
    const { service, prisma, activities } = conActividades();
    await service.addAgreement(5, { descripcion: 'Cotizar cámaras de Tox', responsableId: 3, crearActividad: true }, 7, 1);
    const dto = activities.create.mock.calls[0][0];
    expect(dto).toMatchObject({
      titulo: 'Cotizar cámaras de Tox',
      responsableId: 3,
      creadoPorId: 1,
      activityType: 'INTERNAL',
      coreKind: 'tarea',
      periodoInicio: '2126-10-16',
      periodoFin: '2126-10-16',
    });
    expect(activities.create.mock.calls[0][1]).toBe(7);
    expect(prisma.meetingAgreement.update.mock.calls[0][0].data.activityId).toBe(77);
  });

  it('sin la casilla no crea nada', async () => {
    const { service, activities } = conActividades();
    await service.addAgreement(5, { descripcion: 'x', responsableId: 3 }, 7, 1);
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('una lección nunca crea actividad', async () => {
    const { service, activities } = conActividades();
    await service.addAgreement(5, { tipo: 'LECCION', descripcion: 'x', crearActividad: true }, 7, 1);
    expect(activities.create).not.toHaveBeenCalled();
  });

  it('si la actividad falla, el acuerdo queda guardado y avisa', async () => {
    const { service, prisma } = conActividades(jest.fn().mockRejectedValue(new Error('inactivo')));
    const r: any = await service.addAgreement(5, { descripcion: 'x', responsableId: 3, crearActividad: true }, 7, 1);
    expect(prisma.meetingAgreement.create).toHaveBeenCalled();
    expect(r.avisoActividad).toMatch(/no se pudo crear/);
  });
});

describe('quien solo agrega sus tareas (Lizeth, ventas y finanzas) la solicita', () => {
  const con = (yaPedida: { id: number } | null = null, responsableId = 3) => {
    const { prisma } = build();
    prisma.meetingAgreement.findFirst.mockResolvedValue({ ...ACUERDO, descripcion: 'Mandar plano', activityId: null, responsableId });
    prisma.meetingAgreement.findUnique = jest.fn().mockResolvedValue({ ...ACUERDO });
    prisma.operationalMeeting.findFirst.mockResolvedValue({ ...REUNION, titulo: 'Junta', fecha: new Date('2126-10-12T00:00:00Z') });
    prisma.user.findUnique.mockImplementation(({ where }: any) =>
      Promise.resolve(where.id === 1 ? { roleKey: 'administrativo', email: 'finanzas@prueba.test' } : { nombre: 'Ana Campo' }),
    );
    prisma.user.findMany.mockImplementation(({ where }: any) =>
      Promise.resolve(
        where.id
          ? where.id.in.map((id: number) => ({ id }))
          : [{ id: 9, nombre: 'David Ruiz', email: 'david@prueba.test', roleKey: 'coord_operaciones', managerId: null, puesto: null }],
      ),
    );
    (prisma as any).activityPeerRequest = { findFirst: jest.fn().mockResolvedValue(yaPedida) };
    const create = jest.fn().mockResolvedValue({ id: 77 });
    const pedir = jest.fn().mockResolvedValue({ id: 5 });
    return { s: new MeetingsService(prisma as any, { create } as any, undefined as any, { create: pedir } as any), create, pedir };
  };

  it('para otra persona no crea nada: se la pide a quien da de alta el trabajo', async () => {
    const { s, create, pedir } = con();
    const r: any = await s.actividadParaAcuerdo(5, 8, 7, 1);
    expect(create).not.toHaveBeenCalled();
    expect(pedir).toHaveBeenCalledWith({ id: 1 }, 7, expect.objectContaining({ toUserId: 9, title: 'Crear actividad: Mandar plano' }));
    expect(r).toMatchObject({ solicitada: true, avisoActividad: expect.stringMatching(/^Se la solicitamos a David/) });
  });

  it('dos toques no la piden dos veces', async () => {
    const { s, pedir } = con({ id: 4 });
    const r: any = await s.actividadParaAcuerdo(5, 8, 7, 1);
    expect(pedir).not.toHaveBeenCalled();
    expect(r.avisoActividad).toMatch(/^Ya se la solicitaste/);
  });

  it('para sí misma sí la crea', async () => {
    const { s, create, pedir } = con(null, 1);
    await s.actividadParaAcuerdo(5, 8, 7, 1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(pedir).not.toHaveBeenCalled();
  });
});

describe('«Crear actividad» en un acuerdo que se guardó sin ella', () => {
  const con = (acuerdo: Record<string, any>, create = jest.fn().mockResolvedValue({ id: 77 })) => {
    const { prisma } = build();
    prisma.meetingAgreement.findFirst.mockResolvedValue({ ...ACUERDO, descripcion: 'Mandar plano', activityId: null, ...acuerdo });
    prisma.operationalMeeting.findFirst.mockResolvedValue({ ...REUNION, titulo: 'Junta', fecha: new Date('2126-10-12T00:00:00Z') });
    return { s: new MeetingsService(prisma as any, { create } as any), prisma, create };
  };

  it('la crea y la liga', async () => {
    const { s, prisma, create } = con({});
    await s.actividadParaAcuerdo(5, 8, 7, 1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(prisma.meetingAgreement.update.mock.calls[0][0].data.activityId).toBe(77);
  });

  it('dice por qué no: ya la tiene, falta a quién, ya se cerró o no es un acuerdo', async () => {
    await expect(con({ activityId: 3 }).s.actividadParaAcuerdo(5, 8, 7, 1)).rejects.toThrow('ya tiene su actividad');
    await expect(con({ responsableId: null }).s.actividadParaAcuerdo(5, 8, 7, 1)).rejects.toThrow('a quién le toca');
    await expect(con({ estado: 'CUMPLIDO' }).s.actividadParaAcuerdo(5, 8, 7, 1)).rejects.toThrow('ya se cerró');
    await expect(con({ tipo: 'LECCION' }).s.actividadParaAcuerdo(5, 8, 7, 1)).rejects.toThrow('Solo un acuerdo');
  });

  it('si el módulo de actividades la rechaza, pasa el motivo', async () => {
    const { s } = con({}, jest.fn().mockRejectedValue(new Error('Ese día ya tiene otra actividad')));
    await expect(s.actividadParaAcuerdo(5, 8, 7, 1)).rejects.toThrow('Ese día ya tiene otra actividad');
  });
});

describe('avisos a los convocados', () => {
  const conPush = () => {
    const { prisma } = build();
    prisma.operationalMeeting.create.mockResolvedValue({ id: 5, titulo: 'Avance', fecha: new Date('2126-10-12T00:00:00Z'), horaInicio: '12:00' });
    const push = { sendToUser: jest.fn().mockResolvedValue(1) };
    return { s: new MeetingsService(prisma as any, undefined, push as any), push, prisma };
  };

  it('al convocar avisa a los demás, no a quien convoca, y dice cuándo', async () => {
    const { s, push } = conPush();
    await s.create({ tipo: 'DIARIA', fecha: '2126-10-12', asistentes: [3, 4, 9], avisar: true }, 3, 7);
    expect(push.sendToUser.mock.calls.map((c: any) => c[0])).toEqual([4, 9]);
    expect(push.sendToUser.mock.calls[0][1]).toMatchObject({ title: 'Te convocaron a una reunión', relatedUrl: '/erp/reuniones?id=5' });
    expect(push.sendToUser.mock.calls[0][1].body).toMatch(/^Avance · \S+ 12 de octubre a las 12:00$/);
  });

  it('al grabar en el momento no avisa: ya están ahí', async () => {
    const { s, push } = conPush();
    await s.create({ tipo: 'DIARIA', fecha: '2126-10-12', asistentes: [3, 4] }, 3, 7);
    expect(push.sendToUser).not.toHaveBeenCalled();
  });

  it('avisa si cambia la hora o se cancela; si solo cambia el título, no', async () => {
    const { s, push, prisma } = conPush();
    const antes = { ...REUNION, titulo: 'Avance', fecha: new Date('2126-10-12T00:00:00Z'), horaInicio: '12:00' };
    prisma.operationalMeeting.findFirst.mockResolvedValue(antes);
    prisma.meetingAttendee.findMany.mockResolvedValue([{ userId: 3 }, { userId: 4 }]);
    prisma.operationalMeeting.update.mockResolvedValueOnce({ ...antes, titulo: 'Avance 2' });
    await s.update(5, { titulo: 'Avance 2', avisar: true }, 7, 3);
    expect(push.sendToUser).not.toHaveBeenCalled();
    prisma.operationalMeeting.update.mockResolvedValueOnce({ ...antes, horaInicio: '13:00' });
    await s.update(5, { horaInicio: '13:00', avisar: true }, 7, 3);
    expect(push.sendToUser.mock.calls[0]).toEqual([4, expect.objectContaining({ title: 'La reunión cambió de hora' })]);
    prisma.operationalMeeting.update.mockResolvedValueOnce({ ...antes, estado: 'CANCELADA' });
    await s.update(5, { estado: 'CANCELADA', avisar: true } as any, 7, 3);
    expect(push.sendToUser.mock.calls[1][1].title).toBe('Se canceló la reunión');
  });

  it('a quien se suma después también le avisa; a los que ya estaban no se les repite', async () => {
    const { s, push, prisma } = conPush();
    const reunion = { ...REUNION, estado: 'PROGRAMADA', titulo: 'Avance', fecha: new Date('2126-10-12T00:00:00Z'), horaInicio: '12:00' };
    prisma.operationalMeeting.findFirst.mockResolvedValue(reunion);
    prisma.meetingAttendee.findMany.mockResolvedValue([{ userId: 3 }, { userId: 4 }]);
    const lista = [3, 4, 9].map((userId) => ({ userId }));
    await s.setAttendance(5, lista, 7, { avisar: true, actorId: 3 });
    expect(push.sendToUser.mock.calls.map((c: any) => c[0])).toEqual([9]);
    // Pasar lista de una que ya se hizo no convoca a nadie.
    prisma.operationalMeeting.findFirst.mockResolvedValue({ ...reunion, estado: 'REALIZADA' });
    await s.setAttendance(5, lista, 7, { avisar: true, actorId: 3 });
    expect(push.sendToUser).toHaveBeenCalledTimes(1);
  });
});

describe('qué botones le tocan a quien abre la reunión', () => {
  const abrir = async (viewer: any) => {
    const { service, prisma } = build();
    prisma.operationalMeeting.findFirst.mockResolvedValue({ ...REUNION, facilitadorId: 3, videollamada: false, asistentes: [{ userId: 3 }, { userId: 4 }], grabacion: null, llamada: null });
    const r: any = await service.get(5, 7, viewer);
    return r.acceso;
  };

  it('quien la conduce, todo; un jefe de área que no la conduce no la vuelve videollamada', async () => {
    expect(await abrir({ id: 3, roleKey: 'coord_operaciones' })).toEqual({ conducir: true, videollamada: true, entrar: true });
    expect(await abrir({ id: 8, roleKey: 'coord_ventas' })).toEqual({ conducir: true, videollamada: false, entrar: false });
  });

  it('quien solo asiste entra pero no conduce; dirección puede todo', async () => {
    expect(await abrir({ id: 4, roleKey: 'ing_campo' })).toEqual({ conducir: false, videollamada: false, entrar: true });
    expect(await abrir({ id: 1, roleKey: 'ceo' })).toEqual({ conducir: true, videollamada: true, entrar: true });
  });
});
