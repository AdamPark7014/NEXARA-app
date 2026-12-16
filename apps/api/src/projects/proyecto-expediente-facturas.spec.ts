import { ProyectoExpedienteService } from './proyecto-expediente.service.js';

/**
 * «Factura de un proyecto se liga al proyecto» (Adam, lista del 14-12-2026, punto 3.15): el expediente
 * del proyecto trae sus facturas a clientes, solo para quien ya puede ver facturas.
 */

const EMPRESA = 7;

function build() {
  const prisma = {
    operationalProject: {
      findFirst: jest.fn().mockResolvedValue({ id: 9, companyId: EMPRESA, clientId: 2, cotizacionId: 3 }),
    },
    salesClient: { findMany: jest.fn().mockResolvedValue([]) },
    activity: {
      findMany: jest.fn().mockResolvedValue([
        { id: 4, titulo: 'Instalación día 1', estatus: 'En Proceso', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 60, assignees: [] },
      ]),
    },
    cotizacion: {
      findMany: jest.fn().mockResolvedValue([
        { id: 3, status: 'APPROVED', folioEnviado: 'COT-3', projectName: 'CCTV', subtotal: '1000', total: '1160', currency: 'MXN', createdAt: new Date(0), updatedAt: new Date(0), createdById: 1, proyectoId: 9, destino: 'PROYECTO' },
        { id: 8, status: 'DRAFT', folioEnviado: null, projectName: 'Otra', subtotal: '1', total: '1', currency: 'MXN', createdAt: new Date(0), updatedAt: new Date(0), createdById: 1, proyectoId: null, destino: null },
      ]),
    },
    projectDocument: { findMany: jest.fn().mockResolvedValue([]) },
    cctvDiseno: { findMany: jest.fn().mockResolvedValue([]) },
    viatico: { findMany: jest.fn().mockResolvedValue([]) },
    vehicleControl: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Daniela' }]) },
    activityWorkSession: {
      findMany: jest.fn().mockResolvedValue([
        { userId: 1, activityId: 4, startedAt: new Date('2026-12-15T15:00:00Z'), endedAt: new Date('2026-12-15T17:00:00Z') },
      ]),
    },
    activityTrayecto: { findMany: jest.fn().mockResolvedValue([]) },
    attendance: { findMany: jest.fn().mockResolvedValue([]) },
    toolRequest: {
      findMany: jest.fn().mockResolvedValue([
        { id: 30, toolName: 'Ponchadora RJ45', model: 'PRO-2', serialNumber: 'SN-42', status: 'IN_USE', usuarioId: 1, activityId: null, proyectoId: 9, startDate: new Date('2026-12-15T18:00:00Z'), expectedReturnDate: new Date('2026-12-17T18:00:00Z'), returnDate: null },
      ]),
    },
    invoice: {
      findMany: jest.fn().mockResolvedValue([
        { id: 20, invoiceNumber: 'FAC-20', status: 'SENT', issueDate: new Date('2026-12-01T00:00:00Z'), totalAmount: '1160', paidAmount: '0', currency: 'MXN', esAnticipo: false, cfdiUuid: 'U', proyectoId: null, cotizacionId: 3, activityId: null },
      ]),
    },
  };
  return { service: new ProyectoExpedienteService(prisma as any), prisma };
}

describe('facturas en el expediente del proyecto', () => {
  it('quien ve facturas recibe las del proyecto: directas, de sus cotizaciones y de sus actividades', async () => {
    const { service, prisma } = build();
    const r = await service.expediente(9, EMPRESA, { permissions: ['invoicing.view'] });

    const where = prisma.invoice.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ companyId: EMPRESA, deletedAt: null, type: 'ACCOUNTS_RECEIVABLE' });
    expect(where.OR).toEqual(
      expect.arrayContaining([{ proyectoId: 9 }, { cotizacionId: { in: [3] } }, { activityId: { in: [4] } }]),
    );
    expect(r.facturas?.filas).toEqual([expect.objectContaining({ id: 20, folio: 'FAC-20', liga: 'cotizacion', total: 1160 })]);
    expect(r.facturas?.resumen).toEqual({ emitidas: 1, facturado: 1160, cobrado: 0, porCobrar: 1160 });
  });

  it('las cotizaciones del cliente que no son de este proyecto no jalan sus facturas', async () => {
    const { service, prisma } = build();
    await service.expediente(9, EMPRESA, { permissions: ['invoicing.view'] });
    const or = prisma.invoice.findMany.mock.calls[0][0].where.OR;
    expect(JSON.stringify(or)).not.toContain('8');
  });

  it('quien no ve facturas no las recibe, y ni siquiera se consultan', async () => {
    const { service, prisma } = build();
    const r = await service.expediente(9, EMPRESA, { permissions: ['console.access'] });
    expect(r.facturas).toBeNull();
    expect(prisma.invoice.findMany).not.toHaveBeenCalled();
  });

  it('sin decir quién mira (llamada vieja) tampoco salen', async () => {
    const { service } = build();
    const r = await service.expediente(9, EMPRESA);
    expect(r.facturas).toBeNull();
  });
});

/** Punto 3.12: «por modulitos: … vehículos y préstamos … quién entró o salió … asistencias». */
describe('asistencias y herramienta prestada en el expediente', () => {
  it('trae quién trabajó cada día en las actividades del proyecto', async () => {
    const { service, prisma } = build();
    const r = await service.expediente(9, EMPRESA);

    expect(prisma.activityWorkSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ companyId: EMPRESA, activityId: { in: [4] } }) }),
    );
    expect(r.asistencias).toEqual([
      expect.objectContaining({ dia: '2026-12-15', nombre: 'Daniela', minutos: 120, actividades: 1 }),
    ]);
  });

  it('trae la herramienta pedida para el proyecto o para sus actividades', async () => {
    const { service, prisma } = build();
    const r = await service.expediente(9, EMPRESA);

    const where = prisma.toolRequest.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe(EMPRESA);
    expect(where.OR).toEqual(expect.arrayContaining([{ proyectoId: 9 }, { activityId: { in: [4] } }]));
    expect(r.herramientas).toEqual([
      expect.objectContaining({ id: 30, herramienta: 'Ponchadora RJ45', persona: 'Daniela', estatus: 'IN_USE', actividad: null }),
    ]);
  });
});
