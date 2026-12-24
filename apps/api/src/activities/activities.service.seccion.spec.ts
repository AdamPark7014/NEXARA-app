import { ActivitiesService } from './activities.service.js';

/** Adam (24-12-2026): «que queden ligadas exclusivamente a sus clientes propios de cada sección», por cualquier camino. */
function preparar() {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
    servicioCliente: { findMany: jest.fn().mockResolvedValue([]) },
    clienteFinal: { findMany: jest.fn().mockResolvedValue([{ id: 3, nombre: 'Consultorio Norte' }]) },
    serviceClient: { findMany: jest.fn().mockResolvedValue([{ id: 90, name: 'Cadena Sur', salesClients: [{ id: 12 }] }, { id: 91, name: 'Museo del Valle', salesClients: [] }]) },
    activity: {
      create: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: 5, companyId: 7, responsableId: 8, creadoPorId: 9, estatus: 'Pendiente', coreKind: 'servicio', tipoClave: 'servicios.correctivo', clientId: 90, projectId: null, clienteFinalId: null }),
      update: jest.fn(),
    },
  };
  const parametros = { numero: jest.fn().mockResolvedValue(0) };
  const servicio = new ActivitiesService(prisma as any, {} as any, {} as any, undefined, undefined, undefined, undefined, undefined, undefined, parametros as any);
  return { servicio, prisma };
}

const base = { responsableId: 8, creadoPorId: 9, anNumber: 'AN-0902', titulo: 'Revisar cámaras del acceso' };

describe('la actividad cuadra con su sección', () => {
  it.each([
    [{ tipoClave: 'servicios.correctivo', coreKind: 'servicio' }, '¿Para qué cliente es el servicio?'],
    [{ tipoClave: 'servicios.correctivo', coreKind: 'servicio', projectId: 21 }, 'Un servicio va con un cliente de Servicios'],
    [{ tipoClave: 'proyectos.levantamiento', coreKind: 'proyecto' }, '¿De qué proyecto es?'],
    [{ tipoClave: 'comercial.visita', coreKind: 'comercial', projectId: 21 }, 'Lo comercial va con un cliente comercial'],
  ])('al crear %j se dice qué falta y no se guarda', async (dto, motivo) => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, ...dto } as any, 7)).rejects.toThrow(motivo);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it('una instalación no se guarda en Comercial, que es solo suministro (Adam, 24-12-2026)', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, titulo: 'Cotización de red con tendido de nodos', tipoClave: 'comercial.cotizacion', coreKind: 'comercial', clienteFinalId: 3 } as any, 7)).rejects.toThrow('Comercial es solo suministro');
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it('a una comercial no se le cambia el título por el de una instalación', async () => {
    const { servicio, prisma } = preparar();
    prisma.activity.findFirst.mockResolvedValue({ id: 5, companyId: 7, responsableId: 8, creadoPorId: 9, estatus: 'Pendiente', titulo: 'Cotización de 4 cámaras', coreKind: 'comercial', tipoClave: 'comercial.cotizacion', ticketType: 'OTRO', ticketTypeCustom: 'COMERCIAL', clientId: null, projectId: null, clienteFinalId: 3 } as any);
    await expect(servicio.update(5, { titulo: 'Instalar 4 cámaras' } as any, { id: 9 }, 7)).rejects.toThrow('Comercial es solo suministro');
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });

  it('al editar, a un servicio no se le puede quitar su cliente', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.update(5, { clientId: null, tipoClave: 'servicios.correctivo' } as any, { id: 9 }, 7)).rejects.toThrow('¿Para qué cliente es el servicio?');
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });
});

describe('clientes de Servicios para quien no ve el padrón', () => {
  it('solo nombre e ids, con el id de su ficha del padrón si la tiene', async () => {
    const { servicio, prisma } = preparar();
    expect(await servicio.clientesDeServicio(7)).toEqual([
      { id: 12, name: 'Cadena Sur', serviceClientId: 90 },
      { id: 91, name: 'Museo del Valle', serviceClientId: 91 },
    ]);
    expect(prisma.serviceClient.findMany.mock.calls[0][0].where).toEqual({ companyId: 7, isActive: true, servicioCliente: { is: { archivadoEn: null } } });
  });

  it('los comerciales salen por su cliente final, sin los archivados y solo con su nombre', async () => {
    const { servicio, prisma } = preparar();
    expect(await servicio.clientesComerciales(7)).toEqual([{ clienteFinalId: 3, name: 'Consultorio Norte' }]);
    expect(prisma.clienteFinal.findMany.mock.calls[0][0]).toMatchObject({ where: { companyId: 7, archivadoAt: null }, select: { id: true, nombre: true } });
  });

  it('sin empresa no devuelve nada', async () => {
    const { servicio, prisma } = preparar();
    expect(await servicio.clientesDeServicio(null)).toEqual([]);
    expect(await servicio.clientesComerciales(null)).toEqual([]);
    expect(prisma.serviceClient.findMany).not.toHaveBeenCalled();
    expect(prisma.clienteFinal.findMany).not.toHaveBeenCalled();
  });
});
