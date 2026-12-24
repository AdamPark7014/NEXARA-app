/** «Timbrarle otra vez» y la sala de espera vistas desde Reuniones (maqueta del 24-12-2026). */
import { LlamadasService } from './llamadas.service.js';

const FACILITADOR = { id: 3, roleKey: 'coord_operaciones', nombre: 'Quien convoca' };
const DENTRO = { id: 4, roleKey: 'ing_campo', nombre: 'Quien está dentro' };
const DIRECCION = { id: 1, roleKey: 'ceo', nombre: 'Dirección' };
const AJENO = { id: 8, roleKey: 'coord_admin', nombre: 'Otra persona' };

function armar(over: { participante?: any; dentro?: number[]; estado?: string; ocupado?: boolean } = {}) {
  const llamada = { id: 90, estado: over.estado ?? 'EN_CURSO', origen: 'REUNION', video: true, meetingId: 5, carril: null, ticketFolio: null };
  const dentro = (over.dentro ?? [4]).map((userId) => ({ userId }));
  const prisma = {
    systemSetting: { findFirst: jest.fn().mockResolvedValue({ value: { activo: true } }), findUnique: jest.fn().mockResolvedValue({ value: { activo: true } }) },
    operationalMeeting: {
      findFirst: jest.fn().mockResolvedValue({ titulo: 'Avance de IPADE', facilitadorId: 3, asistentes: [{ userId: 3 }, { userId: 4 }, { userId: 6 }], llamada }),
    },
    llamada: {
      findUnique: jest.fn().mockResolvedValue({ ...llamada, meeting: { facilitadorId: 3 }, participantes: dentro }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ ...llamada, participantes: [] }),
    },
    llamadaParticipante: {
      findFirst: jest.fn().mockResolvedValue(over.participante ?? null),
      findMany: jest.fn().mockResolvedValue(over.ocupado ? [{ userId: 6 }] : []),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 6, nombre: 'Persona Demo' }), findMany: jest.fn().mockResolvedValue([]) },
  };
  const realtime = { emitToUser: jest.fn() };
  const push = { sendToUser: jest.fn().mockResolvedValue(1), sendLlamadaCancelada: jest.fn().mockResolvedValue(1), sendLlamadaVoip: jest.fn().mockResolvedValue(0) };
  const s = new LlamadasService(prisma as any, realtime as any, push as any, {} as any, {} as any, {} as any);
  jest.spyOn(s as any, 'exigirActivo').mockResolvedValue({ activo: true });
  return { s, prisma, realtime, push };
}

describe('timbrarle otra vez', () => {
  it('le vuelve a sonar al que no entró, en el mismo renglón', async () => {
    const { s, prisma, push, realtime } = armar({ participante: { id: 71, estado: 'NO_CONTESTO', updatedAt: new Date() } });
    await s.timbrar(DENTRO, 7, 5, { userId: 6 });
    expect(prisma.llamadaParticipante.update.mock.calls[0][0]).toMatchObject({ where: { id: 71 }, data: { estado: 'SONANDO' } });
    expect(prisma.llamadaParticipante.create).not.toHaveBeenCalled();
    expect(push.sendToUser.mock.calls[0]).toEqual([6, expect.objectContaining({ title: 'Te esperan: Avance de IPADE' })]);
    expect(realtime.emitToUser).toHaveBeenCalledWith(6, 'llamada:entrante', expect.objectContaining({ id: 90 }));
    s.onModuleDestroy();
  });

  it('puede quien está dentro, quien la conduce y dirección; nadie más', async () => {
    for (const quien of [DENTRO, FACILITADOR, DIRECCION]) {
      const { s } = armar();
      await expect(s.timbrar(quien as any, 7, 5, { userId: 6 })).resolves.toEqual({ ok: true });
      s.onModuleDestroy();
    }
    await expect(armar().s.timbrar(AJENO, 7, 5, { userId: 6 })).rejects.toThrow('vuelve a timbrar');
    await expect(armar({ dentro: [] }).s.timbrar(FACILITADOR, 7, 5, { userId: 6 })).rejects.toThrow('vuelve a timbrar');
  });

  it('no insiste a quien ya está, a quien le suena, a quien acaba de decir que no ni a quien está en otra llamada', async () => {
    const con = (estado: string) => armar({ participante: { id: 71, estado, updatedAt: new Date() } }).s;
    await expect(con('DENTRO').timbrar(DENTRO, 7, 5, { userId: 6 })).rejects.toThrow('ya está dentro');
    await expect(con('SONANDO').timbrar(DENTRO, 7, 5, { userId: 6 })).rejects.toThrow('le está sonando');
    await expect(con('RECHAZO').timbrar(DENTRO, 7, 5, { userId: 6 })).rejects.toThrow('acaba de decir que no');
    await expect(armar({ ocupado: true }).s.timbrar(DENTRO, 7, 5, { userId: 6 })).rejects.toThrow('está en otra llamada');
  });

  it('solo a convocados y solo si la videollamada está abierta', async () => {
    await expect(armar().s.timbrar(DENTRO, 7, 5, { userId: 99 })).rejects.toThrow('no está convocada');
    await expect(armar({ estado: 'TERMINADA' }).s.timbrar(DENTRO, 7, 5, { userId: 6 })).rejects.toThrow('no está en curso');
  });
});

describe('dejar pasar a un invitado', () => {
  const espera = { id: 80, rol: 'INVITADO', estado: 'ESPERANDO', nombre: 'Invitado Demo', empresa: 'Cliente Demo' };

  it('quien la conduce lo admite desde su pantalla si ya hay equipo dentro', async () => {
    const { s, prisma } = armar({ participante: espera });
    await s.admitir(FACILITADOR, 90, 80, false);
    expect(prisma.llamadaParticipante.update.mock.calls[0][0].data).toEqual({ estado: 'RECHAZO' });
  });

  it('sin equipo dentro no: el invitado entraría a una sala vacía', async () => {
    await expect(armar({ participante: espera, dentro: [] }).s.admitir(FACILITADOR, 90, 80, true)).rejects.toThrow('Solo quien está en la reunión');
    await expect(armar({ participante: espera }).s.admitir(AJENO, 90, 80, true)).rejects.toThrow('Solo quien está en la reunión');
  });
});

it('a quien no contesta una llamada ya empezada se le deja de timbrar', async () => {
  const { s, prisma, push, realtime } = armar();
  prisma.llamadaParticipante.findMany.mockResolvedValueOnce([{ id: 71, userId: 6 }]);
  await (s as any).apagarRezagados(90, 60);
  expect(prisma.llamadaParticipante.updateMany.mock.calls[0][0].data).toEqual({ estado: 'NO_CONTESTO' });
  expect(realtime.emitToUser).toHaveBeenCalledWith(6, 'llamada:cancelada', { id: 90, motivo: 'sin-respuesta' });
  expect(push.sendLlamadaCancelada).toHaveBeenCalledWith(6, 90, 'sin-respuesta');
});
