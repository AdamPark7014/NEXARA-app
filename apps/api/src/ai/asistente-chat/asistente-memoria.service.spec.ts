import { AsistenteMemoriaService } from './asistente-memoria.service.js';

function armar(filas: any[] = []) {
  const prisma = {
    asistenteMensaje: {
      findMany: jest.fn().mockResolvedValue(filas),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: data.rol === 'persona' ? 10 : 11 })),
      deleteMany: jest.fn().mockResolvedValue({ count: 4 }),
    },
    $transaction: jest.fn().mockImplementation(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  } as any;
  return { svc: new AsistenteMemoriaService(prisma), prisma };
}

describe('AsistenteMemoriaService', () => {
  it('toda consulta va con la empresa y la persona de la sesión', async () => {
    const { svc, prisma } = armar();
    await svc.recientes(1, 5, 6);
    await svc.pagina(1, 5, { antesDe: 90, limite: 20 });
    await svc.borrar(1, 5);
    for (const llamada of [...prisma.asistenteMensaje.findMany.mock.calls, ...prisma.asistenteMensaje.deleteMany.mock.calls]) {
      expect(llamada[0].where).toMatchObject({ companyId: 1, userId: 5 });
    }
    expect(prisma.asistenteMensaje.findMany.mock.calls[1][0].where.id).toEqual({ lt: 90 });
  });

  it('el contexto sale del más viejo al más nuevo y solo de las últimas horas', async () => {
    const { svc, prisma } = armar([
      { rol: 'asistente', texto: 'B' },
      { rol: 'persona', texto: 'A' },
    ]);
    expect(await svc.recientes(1, 5, 6)).toEqual([
      { rol: 'persona', texto: 'A' },
      { rol: 'asistente', texto: 'B' },
    ]);
    const desde = prisma.asistenteMensaje.findMany.mock.calls[0][0].where.createdAt.gte as Date;
    expect(Date.now() - desde.getTime()).toBeLessThanOrEqual(3 * 3600 * 1000 + 1000);
  });

  it('guarda pregunta y respuesta en una transacción, con el grupo de origen si lo hubo', async () => {
    const { svc, prisma } = armar();
    const r = await svc.guardarIntercambio(1, 5, { pregunta: 'P', respuesta: 'R', fuente: 'codigo', intencion: 'pendientes', canalId: 77 });
    expect(r).toEqual({ preguntaId: 10, respuestaId: 11 });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.asistenteMensaje.create.mock.calls[0][0].data).toEqual({ companyId: 1, userId: 5, rol: 'persona', texto: 'P', canalId: 77 });
    expect(prisma.asistenteMensaje.create.mock.calls[1][0].data).toMatchObject({ rol: 'asistente', texto: 'R', fuente: 'codigo', intencion: 'pendientes', canalId: 77 });
  });

  it('la página dice si hay más y acota el límite', async () => {
    const filas = Array.from({ length: 3 }, (_, i) => ({ id: 30 - i, rol: 'persona', texto: `m${i}`, fuente: null, intencion: null, canalId: null, createdAt: new Date() }));
    const { svc, prisma } = armar(filas);
    const r = await svc.pagina(1, 5, { limite: 2 });
    expect(r.hayMas).toBe(true);
    expect(r.mensajes.map((m) => m.id)).toEqual([29, 30]);
    await svc.pagina(1, 5, { limite: 9999 });
    expect(prisma.asistenteMensaje.findMany.mock.calls[1][0].take).toBe(101);
  });
});
