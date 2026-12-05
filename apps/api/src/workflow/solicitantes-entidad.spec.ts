import { solicitantesDe, solicitantesDeEntidad } from './solicitantes-entidad.js';

/** Cada tipo lee su modelo; el doble devuelve la fila que se le entregue. */
function prismaCon(filas: Record<string, any[]>) {
  const prisma: any = {};
  for (const [modelo, rows] of Object.entries(filas)) {
    prisma[modelo] = { findMany: jest.fn(async () => rows) };
  }
  return prisma;
}

describe('solicitantesDe', () => {
  it('toma a todas las personas de cada tipo, incluidas las de relaciones', async () => {
    const prisma = prismaCon({
      cotizacion: [{ id: 1, createdById: 10, asignadoAId: 11 }],
      purchaseOrder: [{ id: 2, createdById: 20, requisition: { requestedById: 21 } }],
      expense: [{ id: 3, usuarioId: 30, createdById: 31 }],
      viatico: [{ id: 4, usuarioId: 40, asignadoPorId: 41 }],
      salesProject: [{ id: 5, opportunity: { ownerId: 50 } }],
      activity: [{ id: 6, responsableId: 60, creadoPorId: 61, assignees: [{ userId: 62 }, { userId: 63 }] }],
    });
    const refs = [
      { entityType: 'COTIZACION_MONTO', entityId: 1 },
      { entityType: 'PURCHASE_ORDER', entityId: 2 },
      { entityType: 'EXPENSE', entityId: 3 },
      { entityType: 'VIATICS', entityId: 4 },
      { entityType: 'SALES_PROJECT', entityId: 5 },
      { entityType: 'ACTIVITY_CLOSURE', entityId: 6 },
    ];
    const mapa = await solicitantesDe(prisma, refs, 7);
    expect(solicitantesDeEntidad(mapa, 'COTIZACION_MONTO', 1)).toEqual([10, 11]);
    expect(solicitantesDeEntidad(mapa, 'PURCHASE_ORDER', 2)).toEqual([20, 21]);
    expect(solicitantesDeEntidad(mapa, 'EXPENSE', 3)).toEqual([30, 31]);
    expect(solicitantesDeEntidad(mapa, 'VIATIC', 4)).toEqual([40, 41]);
    expect(solicitantesDeEntidad(mapa, 'SALES_PROJECT', 5)).toEqual([50]);
    expect(solicitantesDeEntidad(mapa, 'ACTIVITY_CLOSURE', 6)).toEqual([60, 61, 62, 63]);
  });

  it('siempre acota a la empresa y pide a las personas de las relaciones', async () => {
    const prisma = prismaCon({ purchaseOrder: [], salesProject: [], activity: [] });
    await solicitantesDe(
      prisma,
      [
        { entityType: 'PURCHASE_ORDER', entityId: 2 },
        { entityType: 'SALES_PROJECT', entityId: 5 },
        { entityType: 'ACTIVITY_CLOSURE', entityId: 6 },
      ],
      7,
    );
    expect(prisma.purchaseOrder.findMany.mock.calls[0][0]).toMatchObject({ where: { id: { in: [2] }, companyId: 7 } });
    expect(prisma.purchaseOrder.findMany.mock.calls[0][0].select).toMatchObject({ requisition: { select: { requestedById: true } } });
    expect(prisma.salesProject.findMany.mock.calls[0][0].select).toMatchObject({ opportunity: { select: { ownerId: true } } });
    expect(prisma.activity.findMany.mock.calls[0][0].select).toMatchObject({ assignees: { select: { userId: true } } });
  });

  it('una sola consulta por tipo aunque haya varias entidades', async () => {
    const prisma = prismaCon({ expense: [{ id: 1, usuarioId: 1, createdById: null }, { id: 2, usuarioId: 2, createdById: 2 }] });
    await solicitantesDe(prisma, [{ entityType: 'EXPENSE', entityId: 1 }, { entityType: 'EXPENSE', entityId: 2 }], 7);
    expect(prisma.expense.findMany).toHaveBeenCalledTimes(1);
  });

  it('lo que no se encuentra o es de un tipo desconocido da null (no se sabe de quién es), no una lista vacía', async () => {
    const prisma = prismaCon({ expense: [] });
    const mapa = await solicitantesDe(prisma, [{ entityType: 'EXPENSE', entityId: 9 }, { entityType: 'TIPO_NUEVO', entityId: 1 }], 7);
    expect(solicitantesDeEntidad(mapa, 'EXPENSE', 9)).toBeNull();
    expect(solicitantesDeEntidad(mapa, 'TIPO_NUEVO', 1)).toBeNull();
  });

  it('un error de la base sube (quien llama cierra el paso)', async () => {
    const prisma: any = { expense: { findMany: jest.fn(async () => { throw new Error('base caída'); }) } };
    await expect(solicitantesDe(prisma, [{ entityType: 'EXPENSE', entityId: 1 }], 7)).rejects.toThrow('base caída');
  });
});
