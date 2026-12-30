import { RegistroIaService } from './registro-ia.service';

function armar(over: Record<string, any> = {}) {
  const ia = {
    findFirst: jest.fn(async (_: any): Promise<any> => null),
    findMany: jest.fn(async (_: any): Promise<any[]> => []),
    updateMany: jest.fn(async (_: any) => ({ count: 1 })),
    groupBy: jest.fn(async (_: any): Promise<any[]> => []),
    ...over,
  };
  const prisma: any = {
    iaInterpretacion: ia,
    activity: { findMany: jest.fn(async () => []) },
    cotizacion: { findMany: jest.fn(async () => []) },
    user: { findMany: jest.fn(async () => [{ id: 7, nombre: 'Ana' }]) },
    auditLog: { create: jest.fn(async () => ({})) },
    meetingRecordingPart: { findMany: jest.fn(async () => [{ texto: 'buenos días' }, { texto: 'quiero el addendum' }]) },
  };
  return { s: new RegistroIaService(prisma), ia, prisma };
}

describe('RegistroIaService', () => {
  const minuta = { resumen: 'a', acuerdos: [] };

  it('corregir la minuta conserva la original y guarda la corregida', async () => {
    const { s, ia } = armar({ findFirst: jest.fn(async () => ({ id: 4, veredicto: 'SIN_REVISAR', resultado: minuta, corregido: null, cambios: null })) });
    await s.minutaEditada(1, 9, { resumen: 'b', acuerdos: [] });
    const { data } = ia.updateMany.mock.calls[0]![0];
    expect(data).toMatchObject({ corregido: { minuta: { resumen: 'b' } }, cambios: ['resumen'], veredicto: 'CORREGIDA' });
    expect(data).not.toHaveProperty('resultado');
  });

  it('aprobar después de corregir no borra lo corregido; aprobar sin tocar la da por aceptada', async () => {
    const editada = armar({ findFirst: jest.fn(async () => ({ id: 4, veredicto: 'CORREGIDA', resultado: minuta, corregido: { minuta: { resumen: 'b' } }, cambios: ['resumen'] })) });
    await editada.s.minutaAprobada(1, 9, [], 7);
    expect(editada.ia.updateMany.mock.calls[0]![0].data).toMatchObject({ corregido: { minuta: { resumen: 'b' }, acuerdos: [] }, veredicto: 'CORREGIDA' });
    const igual = armar({ findFirst: jest.fn(async () => ({ id: 4, veredicto: 'SIN_REVISAR', resultado: minuta, corregido: null, cambios: null })) });
    await igual.s.minutaAprobada(1, 9, [], 7);
    expect(igual.ia.updateMany.mock.calls[0]![0].data.veredicto).toBe('ACEPTADA');
  });

  it('lo que dirección calificó a mano no lo cambia una regla', async () => {
    const { s, ia } = armar({ findFirst: jest.fn(async () => ({ id: 4, veredicto: 'MAL', resultado: minuta, corregido: null, cambios: null })) });
    await s.minutaAprobada(1, 9, [], 7);
    expect(ia.updateMany.mock.calls[0]![0].data).not.toHaveProperty('veredicto');
  });

  it('si la base falla, la reunión sigue', async () => {
    const { s } = armar({ findFirst: jest.fn(async () => { throw new Error('x'); }) });
    await expect(s.minutaEditada(1, 9, minuta)).resolves.toBeUndefined();
  });

  it('cierra una asignación sin actividad como no usada', async () => {
    const { s, ia } = armar({ findMany: jest.fn(async (a: any) => [{ id: 1, companyId: 1, userId: 7, dicho: 'x', veredicto: 'SIN_REVISAR', resultado: { propuestas: [{ titulo: 'Algo' }] }, createdAt: new Date() }]) });
    expect(await s.cerrarAsignaciones()).toBe(1);
    expect(ia.updateMany.mock.calls[0]![0]).toMatchObject({ where: { id: 1, veredicto: 'SIN_REVISAR' }, data: { veredicto: 'DESCARTADA' } });
  });

  it('la actividad es del último pedido, aunque a ese aún no le toque cerrar; y no se da dos veces', async () => {
    const pedido = (id: number, hora: string, x: object = {}) => ({ id, companyId: 1, userId: 7, dicho: `p${id}`, veredicto: 'SIN_REVISAR', resultado: { propuestas: [{ titulo: 'Revisar cámaras Neto', coreKind: 'tarea' }] }, corregido: null, entidadId: null, createdAt: new Date(`2026-12-29T${hora}:00Z`), ...x });
    const creada = { id: 50, titulo: 'Revisar cámaras Neto', coreKind: 'tarea', fechaAsignacion: new Date('2026-12-29T10:12:00Z') };
    const a = armar({ findMany: jest.fn(async (q: any) => (q.take === 300 ? [pedido(1, '10:00')] : [pedido(2, '10:10'), pedido(1, '10:00')])) });
    a.prisma.activity.findMany = jest.fn(async () => [creada]);
    await a.s.cerrarAsignaciones();
    expect(a.ia.updateMany.mock.calls.map((c) => [c[0].where.id, c[0].data.veredicto])).toEqual([[1, 'DESCARTADA']]);
    const b = armar({ findMany: jest.fn(async (q: any) => (q.take === 300 ? [pedido(2, '10:10')] : [pedido(2, '10:10'), pedido(1, '10:00', { veredicto: 'ACEPTADA', entidadId: 50 })])) });
    b.prisma.activity.findMany = jest.fn(async () => [creada]);
    await b.s.cerrarAsignaciones();
    expect(b.ia.updateMany.mock.calls[0]![0].data.veredicto).toBe('DESCARTADA');
  });

  it('borra la copia de una grabación que ya no existe', async () => {
    const { s, ia, prisma } = armar({ groupBy: jest.fn(async () => [{ entidadId: 9 }, { entidadId: 10 }]) });
    prisma.meetingRecording = { findMany: jest.fn(async () => [{ meetingId: 10 }]) };
    await s.borrarHuerfanas();
    expect(ia.updateMany.mock.calls[0]![0].where.entidadId).toEqual({ in: [9] });
  });

  it('el plazo borra lo dicho y lo interpretado, y deja el renglón', async () => {
    const { s, ia } = armar();
    await s.borrarVencidos(new Date('2027-12-31T00:00:00Z').getTime());
    const a = ia.updateMany.mock.calls[0]![0];
    expect(Object.keys(a.data).sort()).toEqual(['contenidoBorradoAt', 'corregido', 'dicho', 'entrada', 'interpretado', 'nota', 'resultado']);
    expect(a.where.OR[1]).toMatchObject({ deCliente: true, createdAt: { lt: new Date('2027-07-04T00:00:00Z') } });
  });
});
