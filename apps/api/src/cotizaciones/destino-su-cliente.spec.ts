import 'reflect-metadata';
import { DestinoCotizacionService } from './destino-cotizacion.service.js';

/** El cliente que ya trae la cotización no se vuelve a pedir: si no está entre los clientes finales, se da de alta al mandarla. */
function armar(cot: Record<string, unknown> | null, ya: Record<string, unknown> | null = null) {
  let guardado = ya;
  const prisma: any = {
    cotizacion: { findFirst: jest.fn(async () => cot), update: jest.fn(async () => ({})) },
    clienteFinal: {
      findFirst: jest.fn(async (_consulta: any) => guardado),
      create: jest.fn(async ({ data }: any) => (guardado = { id: 31, nombre: data.nombre, archivadoAt: null })),
      update: jest.fn(async ({ data }: any) => (guardado = { ...guardado, ...data })),
    },
  };
  return { prisma, service: new DestinoCotizacionService(prisma) };
}
const actor = { id: 15, role: 'CEO' } as any;
const cot = { id: 4, salesClientId: null, clientCompany: ' Colegio Montebello ', clientName: 'Laura', clientPhone: null, clientEmail: 'compras@montebello.example' };

describe('mandar al propio cliente de la cotización', () => {
  it('lo da de alta con los datos que ya trae', async () => {
    const { prisma, service } = armar(cot);
    const r = await service.mandar(actor, 1, 4, { destino: 'OPERATIVO', suCliente: true });
    expect(prisma.clienteFinal.create.mock.calls[0][0].data).toMatchObject({
      companyId: 1, nombre: 'Colegio Montebello', contacto: 'Laura', correo: 'compras@montebello.example', createdById: 15,
    });
    expect(prisma.cotizacion.update.mock.calls[0][0].data).toMatchObject({ destino: 'OPERATIVO', clienteFinalId: 31, area: null });
    expect(r).toMatchObject({ a: 'Colegio Montebello', clienteFinalId: 31 });
  });

  it('si ya existía no lo duplica, y si estaba archivado lo reactiva', async () => {
    const { prisma, service } = armar(cot, { id: 9, nombre: 'Colegio Montebello', archivadoAt: new Date() });
    const r = await service.mandar(actor, 1, 4, { destino: 'OPERATIVO', suCliente: true });
    expect(prisma.clienteFinal.create).not.toHaveBeenCalled();
    expect(prisma.clienteFinal.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { archivadoAt: null } });
    expect(prisma.clienteFinal.findFirst.mock.calls[0][0].where.companyId).toBe(1);
    expect(r.clienteFinalId).toBe(9);
  });

  it('sin nombre de cliente, o una cotización que no ve, no crea nada', async () => {
    const sinNombre = armar({ ...cot, clientCompany: ' ', clientName: null });
    await expect(sinNombre.service.mandar(actor, 1, 4, { destino: 'OPERATIVO', suCliente: true })).rejects.toThrow('Elige el cliente final.');
    const ajena = armar(null);
    await expect(ajena.service.mandar(actor, 1, 4, { destino: 'OPERATIVO', suCliente: true })).rejects.toThrow('Cotización no encontrada');
    for (const x of [sinNombre, ajena]) expect(x.prisma.clienteFinal.create).not.toHaveBeenCalled();
  });
});
