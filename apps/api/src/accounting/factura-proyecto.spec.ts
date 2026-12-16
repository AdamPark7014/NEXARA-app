import { AccountingService } from './accounting.service.js';
import { resolverProyectoDeFactura } from './factura-proyecto.js';

/**
 * «Factura de un proyecto se liga al proyecto» (Adam, lista de verificación del 14-12-2026, punto 3.15).
 *
 * La factura queda ligada al proyecto de la vertiente Proyectos (`OperationalProject`): por elección
 * directa, o sola cuando su cotización o su actividad ya son de un proyecto.
 */

const EMPRESA = 7;

function prismaDe(over: { proyecto?: unknown; cotizacion?: unknown; actividad?: unknown } = {}) {
  return {
    operationalProject: {
      findFirst: jest.fn().mockResolvedValue(over.proyecto === undefined ? { id: 9 } : over.proyecto),
    },
    cotizacion: {
      findFirst: jest.fn().mockResolvedValue(over.cotizacion === undefined ? { proyectoId: 12 } : over.cotizacion),
    },
    activity: {
      findFirst: jest.fn().mockResolvedValue(over.actividad === undefined ? { projectId: 15 } : over.actividad),
    },
  };
}

describe('a qué proyecto se liga una factura', () => {
  it('el proyecto elegido a mano manda, y se busca en la empresa', async () => {
    const prisma = prismaDe();
    await expect(
      resolverProyectoDeFactura(prisma as any, { companyId: EMPRESA, proyectoId: 9, cotizacionId: 3, activityId: 4 }),
    ).resolves.toBe(9);
    expect(prisma.operationalProject.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 9, companyId: EMPRESA }) }),
    );
    expect(prisma.cotizacion.findFirst).not.toHaveBeenCalled();
  });

  it('un proyecto de otra empresa no pasa', async () => {
    const prisma = prismaDe({ proyecto: null });
    await expect(
      resolverProyectoDeFactura(prisma as any, { companyId: EMPRESA, proyectoId: 999 }),
    ).rejects.toThrow(/Proyecto no disponible en esta empresa/);
  });

  it('sin elegirlo, toma el proyecto de la cotización que se factura', async () => {
    const prisma = prismaDe();
    await expect(
      resolverProyectoDeFactura(prisma as any, { companyId: EMPRESA, cotizacionId: 3, activityId: 4 }),
    ).resolves.toBe(12);
    expect(prisma.cotizacion.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 3, companyId: EMPRESA }) }),
    );
  });

  it('si la cotización no es de un proyecto, toma el de la actividad', async () => {
    const prisma = prismaDe({ cotizacion: { proyectoId: null } });
    await expect(
      resolverProyectoDeFactura(prisma as any, { companyId: EMPRESA, cotizacionId: 3, activityId: 4 }),
    ).resolves.toBe(15);
  });

  it('una factura suelta queda sin proyecto y no consulta de más', async () => {
    const prisma = prismaDe();
    await expect(resolverProyectoDeFactura(prisma as any, { companyId: EMPRESA })).resolves.toBeNull();
    expect(prisma.operationalProject.findFirst).not.toHaveBeenCalled();
    expect(prisma.cotizacion.findFirst).not.toHaveBeenCalled();
    expect(prisma.activity.findFirst).not.toHaveBeenCalled();
  });
});

describe('al crear la factura', () => {
  function build() {
    const prisma = {
      ...prismaDe(),
      fiscalPeriod: { findFirst: jest.fn().mockResolvedValue(null) },
      companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: EMPRESA }) },
      systemSetting: { findMany: jest.fn().mockResolvedValue([]) },
      salesClient: { findMany: jest.fn().mockResolvedValue([]) },
      supplier: { findMany: jest.fn().mockResolvedValue([]) },
      product: { findMany: jest.fn().mockResolvedValue([]) },
      invoice: {
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: 1,
          invoiceNumber: data.invoiceNumber,
          currency: 'MXN',
          totalAmount: data.totalAmount,
          ...data,
        })),
      },
    };
    (prisma.cotizacion as any).findMany = jest.fn().mockResolvedValue([{ id: 3 }]);
    (prisma.activity as any).findMany = jest.fn().mockResolvedValue([]);
    const service = new AccountingService(
      prisma as any,
      { notifyInvoiceCreated: jest.fn().mockResolvedValue(undefined) } as any,
      {} as any,
      {} as any,
      { next: jest.fn().mockResolvedValue('FAC-0001') } as any,
      {} as any,
    );
    return { service, prisma };
  }

  it('la factura de una cotización de proyecto se guarda ligada a ese proyecto', async () => {
    const { service, prisma } = build();
    await service.createInvoice(
      {
        type: 'ACCOUNTS_RECEIVABLE',
        issueDate: '2026-12-16',
        dueDate: '2026-12-31',
        cotizacionId: 3,
        companyId: EMPRESA,
        items: [{ description: 'Instalación de cámaras', quantity: 1, unitPrice: 1000 }],
      } as any,
      1,
    );
    expect(prisma.invoice.create.mock.calls[0][0].data.proyectoId).toBe(12);
  });
});
