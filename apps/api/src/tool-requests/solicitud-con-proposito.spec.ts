import { ToolRequestsService } from './tool-requests.service.js';

/**
 * «Herramientas: el personal ve la base, pide con propósito (proyecto, servicio) y ve su kit»
 * (Adam, lista de verificación del 14-12-2026, punto 10.5).
 *
 * El propósito usa los mismos tres destinos que viáticos y vehículos: proyecto, servicio u
 * operativo. Una app vieja que no lo manda sigue pudiendo pedir.
 */

const EMPRESA = 7;
const TECNICO = 3;

const HERRAMIENTA = {
  id: 42,
  companyId: EMPRESA,
  status: 'AVAILABLE',
  toolName: 'Ponchadora RJ45',
  model: 'PRO-2',
  serialNumber: 'SN-42',
  panoramicPhotoUrl: '/uploads/tools/a.jpg',
  serialPhotoUrl: '/uploads/tools/b.jpg',
};

function build(opts: { proyecto?: unknown; cliente?: unknown } = {}) {
  const prisma = {
    toolInventoryItem: { findFirst: jest.fn().mockResolvedValue(HERRAMIENTA) },
    toolRequest: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({
        id: 5,
        ...data,
        usuario: { id: TECNICO, nombre: 'Técnico' },
      })),
    },
    activityAssignee: { findFirst: jest.fn().mockResolvedValue({ id: 50 }) },
    operationalProject: {
      findFirst: jest.fn().mockResolvedValue(opts.proyecto === undefined ? { id: 9 } : opts.proyecto),
      findMany: jest.fn().mockResolvedValue([{ id: 9, title: 'IPADE · Renovación CCTV' }]),
    },
    servicioCliente: {
      findFirst: jest.fn().mockResolvedValue(opts.cliente === undefined ? { id: 4 } : opts.cliente),
      findMany: jest.fn().mockResolvedValue([{ id: 4, nombre: 'TASK US' }]),
    },
  };
  const notificationHierarchy = {
    notifyToolRequested: jest.fn().mockResolvedValue(undefined),
  };
  const service = new ToolRequestsService(prisma as any, notificationHierarchy as any);
  return { service, prisma };
}

const SOLICITANTE = { roleKey: 'ing_campo' };

const solicitudBase = {
  usuarioId: TECNICO,
  inventoryItemId: 42,
  reason: 'Alta de cámaras',
  startDate: new Date('2026-12-20T08:00:00.000Z'),
  expectedReturnDate: new Date('2026-12-22T18:00:00.000Z'),
};

const guardado = (prisma: { toolRequest: { create: jest.Mock } }) =>
  prisma.toolRequest.create.mock.calls[0][0].data;

describe('pedir herramienta con propósito', () => {
  it('para un proyecto: guarda el destino y el proyecto, buscándolo en la empresa', async () => {
    const { service, prisma } = build();
    await service.create({ ...solicitudBase, destino: 'PROYECTO', proyectoId: 9 }, EMPRESA, SOLICITANTE);

    expect(prisma.operationalProject.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 9, companyId: EMPRESA }) }),
    );
    expect(guardado(prisma)).toMatchObject({ destino: 'PROYECTO', proyectoId: 9, servicioClienteId: null });
  });

  it('proyecto sin decir cuál no pasa', async () => {
    const { service, prisma } = build();
    await expect(
      service.create({ ...solicitudBase, destino: 'PROYECTO' }, EMPRESA, SOLICITANTE),
    ).rejects.toThrow(/Elige el proyecto/);
    expect(prisma.toolRequest.create).not.toHaveBeenCalled();
  });

  it('un proyecto que no es de la empresa no pasa', async () => {
    const { service, prisma } = build({ proyecto: null });
    await expect(
      service.create({ ...solicitudBase, destino: 'PROYECTO', proyectoId: 999 }, EMPRESA, SOLICITANTE),
    ).rejects.toThrow(/Proyecto no encontrado/);
    expect(prisma.toolRequest.create).not.toHaveBeenCalled();
  });

  it('para un servicio: guarda el cliente de servicio vigente de la empresa', async () => {
    const { service, prisma } = build();
    await service.create({ ...solicitudBase, destino: 'servicio', servicioClienteId: 4 }, EMPRESA, SOLICITANTE);

    expect(prisma.servicioCliente.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 4, companyId: EMPRESA, archivadoEn: null }),
      }),
    );
    expect(guardado(prisma)).toMatchObject({ destino: 'SERVICIO', proyectoId: null, servicioClienteId: 4 });
  });

  it('un cliente de servicio archivado o ajeno no pasa', async () => {
    const { service, prisma } = build({ cliente: null });
    await expect(
      service.create({ ...solicitudBase, destino: 'SERVICIO', servicioClienteId: 4 }, EMPRESA, SOLICITANTE),
    ).rejects.toThrow(/Cliente de servicio no encontrado/);
    expect(prisma.toolRequest.create).not.toHaveBeenCalled();
  });

  it('operativo no lleva liga, aunque manden un proyecto', async () => {
    const { service, prisma } = build();
    await service.create({ ...solicitudBase, destino: 'OPERATIVO', proyectoId: 9 }, EMPRESA, SOLICITANTE);

    expect(guardado(prisma)).toMatchObject({ destino: 'OPERATIVO', proyectoId: null, servicioClienteId: null });
    expect(prisma.operationalProject.findFirst).not.toHaveBeenCalled();
  });

  it('un destino que no existe no pasa', async () => {
    const { service, prisma } = build();
    await expect(
      service.create({ ...solicitudBase, destino: 'VACACIONES' }, EMPRESA, SOLICITANTE),
    ).rejects.toThrow(/proyecto, servicio u operativo/);
    expect(prisma.toolRequest.create).not.toHaveBeenCalled();
  });

  it('una app vieja que no manda propósito sigue pudiendo pedir', async () => {
    const { service, prisma } = build();
    await service.create({ ...solicitudBase }, EMPRESA, SOLICITANTE);

    expect(guardado(prisma)).toMatchObject({ destino: null, proyectoId: null, servicioClienteId: null });
  });

  it('el propósito convive con la actividad: se guardan los dos', async () => {
    const { service, prisma } = build();
    await service.create(
      { ...solicitudBase, activityId: 10, destino: 'PROYECTO', proyectoId: 9 },
      EMPRESA,
      SOLICITANTE,
    );

    expect(guardado(prisma)).toMatchObject({ activityId: 10, destino: 'PROYECTO', proyectoId: 9 });
  });
});

describe('opciones del propósito para el formulario', () => {
  it('da los tres destinos, los proyectos vivos y los clientes de servicio vigentes de la empresa', async () => {
    const { service, prisma } = build();
    const r = await service.destinosParaSolicitud(EMPRESA);

    expect(r.destinos.map((d) => d.clave)).toEqual(['PROYECTO', 'SERVICIO', 'OPERATIVO']);
    expect(r.proyectos).toEqual([{ id: 9, title: 'IPADE · Renovación CCTV' }]);
    expect(r.servicios).toEqual([{ id: 4, nombre: 'TASK US' }]);
    expect(prisma.operationalProject.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ companyId: EMPRESA, status: { in: ['ACTIVE', 'PLANNED'] } }),
      }),
    );
    expect(prisma.servicioCliente.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: EMPRESA, archivadoEn: null }) }),
    );
  });
});
