import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { actividadEnComercial, cierreDelProyecto, motivoParaNoPasar, nombreComercial } from './pasar-a-comercial.js';
import { OperationalProjectsService } from './operational-projects.service.js';
import { DIRECCION_GENERAL_EMAIL } from '../common/platform-accounts.js';

const sinAmarres = { facturas: 0, viaticos: 0, prestamosVehiculo: 0, prestamosHerramienta: 0, movimientosAlmacen: 0, contratoMantenimiento: false };

describe('pasar un proyecto a Comercial (reglas)', () => {
  it('sin facturas, viáticos, préstamos, almacén ni contrato se puede pasar', () => {
    expect(motivoParaNoPasar(sinAmarres)).toBeNull();
  });

  it('con algo que es de proyectos dice qué lo amarra, en singular y plural', () => {
    const m = motivoParaNoPasar({ ...sinAmarres, facturas: 1, viaticos: 3, contratoMantenimiento: true });
    expect(m).toContain('1 factura,');
    expect(m).toContain('3 viáticos');
    expect(m).toContain('1 contrato de mantenimiento');
  });

  it('la actividad sale del proyecto y del cliente de operación y queda comercial', () => {
    expect(actividadEnComercial(9)).toEqual({ projectId: null, projectMilestoneId: null, clientId: null, clienteFinalId: 9, coreKind: 'comercial' });
  });

  it('el proyecto queda cancelado con el motivo y borrado lógico', () => {
    const ahora = new Date('2026-12-18T18:00:00Z');
    expect(cierreDelProyecto('IPADE', ahora)).toEqual({ status: 'CANCELLED', cancelReason: 'Pasó a Comercial: cliente «IPADE»', deletedAt: ahora });
  });

  it('el nombre comercial es el del padrón y, sin padrón, el del cliente de operación', () => {
    expect(nombreComercial({ name: 'IPADE' }, { name: 'IPADE Santa Fe' })).toBe('IPADE');
    expect(nombreComercial(null, { name: ' ANFORA ' })).toBe('ANFORA');
    expect(nombreComercial(null, null)).toBe('');
  });
});

describe('OperationalProjectsService.pasarAComercial', () => {
  const ceo = { id: 1, email: DIRECCION_GENERAL_EMAIL, roleKey: 'ceo' };

  function armar(opciones: { proyecto?: any; padron?: any; comercialExistente?: any } = {}) {
    const tx: any = {
      clienteFinal: {
        findFirst: jest.fn().mockResolvedValue(opciones.comercialExistente ?? null),
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 77, archivadoAt: null, ...data })),
        update: jest.fn().mockImplementation(({ where, data }) => Promise.resolve({ ...opciones.comercialExistente, id: where.id, ...data })),
      },
      salesClientSector: { upsert: jest.fn().mockResolvedValue({}) },
      activity: { updateMany: jest.fn().mockResolvedValue({ count: 4 }) },
      cotizacion: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      documento: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      operationalMeeting: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      operationalProject: { update: jest.fn().mockResolvedValue({}) },
    };
    const proyecto =
      opciones.proyecto === undefined
        ? {
            id: 16,
            title: 'Suministro de Consumibles',
            clientId: 41,
            client: { id: 41, name: 'IPADE' },
            maintenanceContract: null,
            _count: { facturas: 0, viaticosDestino: 0, prestamosVehiculo: 0, prestamosHerramienta: 0, stockMovements: 0 },
          }
        : opciones.proyecto;
    const prisma: any = {
      operationalProject: { findFirst: jest.fn().mockResolvedValue(proyecto) },
      salesClient: { findFirst: jest.fn().mockResolvedValue(opciones.padron === undefined ? { id: 24, name: 'IPADE' } : opciones.padron) },
      $transaction: jest.fn().mockImplementation((fn: any) => fn(tx)),
    };
    const service = new OperationalProjectsService(prisma, {} as any);
    return { service, prisma, tx };
  }

  it('solo Dirección General puede pasarlo', async () => {
    const { service } = armar();
    await expect(service.pasarAComercial(16, { id: 5, email: 'ing@nexara.com.mx', roleKey: 'ingeniero' } as any, 1)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('crea el cliente comercial desde el padrón y mueve todo lo del proyecto', async () => {
    const { service, tx } = armar();
    const r = await service.pasarAComercial(16, ceo as any, 1);
    expect(tx.clienteFinal.create).toHaveBeenCalledWith({ data: { companyId: 1, nombre: 'IPADE', origenSalesClientId: 24, createdById: 1 } });
    expect(tx.salesClientSector.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { salesClientId: 24, sector: 'COMERCIAL', companyId: 1 } }));
    expect(tx.activity.updateMany).toHaveBeenCalledWith({ where: { companyId: 1, projectId: 16 }, data: actividadEnComercial(77) });
    expect(tx.cotizacion.updateMany).toHaveBeenCalledWith({ where: { companyId: 1, proyectoId: 16 }, data: { proyectoId: null, clienteFinalId: 77, destino: 'OPERATIVO', area: null } });
    expect(tx.operationalProject.update).toHaveBeenCalledWith({
      where: { id: 16 },
      data: expect.objectContaining({ status: 'CANCELLED', cancelReason: 'Pasó a Comercial: cliente «IPADE»' }),
    });
    expect(r).toMatchObject({ clienteFinal: { id: 77, nombre: 'IPADE' }, movidas: { actividades: 4, cotizaciones: 1 } });
  });

  it('si el cliente ya tiene su parte comercial, usa esa (y la reactiva si estaba archivada)', async () => {
    const { service, tx } = armar({ comercialExistente: { id: 5, nombre: 'IPADE', archivadoAt: new Date() } });
    await service.pasarAComercial(16, ceo as any, 1);
    expect(tx.clienteFinal.create).not.toHaveBeenCalled();
    expect(tx.clienteFinal.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { archivadoAt: null } });
    expect(tx.activity.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: actividadEnComercial(5) }));
  });

  it('no lo pasa si tiene facturas o viáticos, y no toca nada', async () => {
    const { service, prisma } = armar({
      proyecto: {
        id: 3,
        title: 'Obra',
        clientId: 74,
        client: { id: 74, name: 'Bodega' },
        maintenanceContract: null,
        _count: { facturas: 2, viaticosDestino: 0, prestamosVehiculo: 0, prestamosHerramienta: 0, stockMovements: 0 },
      },
    });
    await expect(service.pasarAComercial(3, ceo as any, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
