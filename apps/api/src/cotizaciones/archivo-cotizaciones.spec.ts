import { ArchivoCotizacionesService, datosDeReactivacion, motivoDeArchivo } from './archivo-cotizaciones.js';

// Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar… que los puedas ver».
const HOY = new Date('2026-12-18T15:00:00.000Z');

describe('archivo de cotizaciones', () => {
  it('va al archivo lo vencido: la marcada vencida y el borrador con la vigencia pasada', () => {
    expect(motivoDeArchivo({ status: 'EXPIRED' }, HOY)).toBe('VENCIDA');
    expect(motivoDeArchivo({ status: 'DRAFT', validUntil: '2026-12-17T00:00:00Z' }, HOY)).toBe('VENCIDA');
    // Vence hoy: todavía vale todo el día.
    expect(motivoDeArchivo({ status: 'DRAFT', validUntil: '2026-12-18T00:00:00Z' }, HOY)).toBeNull();
    expect(motivoDeArchivo({ status: 'SENT', validUntil: '2026-12-01T00:00:00Z' }, HOY)).toBeNull();
    expect(motivoDeArchivo({ status: 'APPROVED' }, HOY)).toBeNull();
    expect(motivoDeArchivo({ status: 'EXPIRED', archivadaAt: HOY }, HOY)).toBeNull();
  });

  it('reactivar: sale del archivo, la vencida vuelve a borrador y con vigencia nueva', () => {
    const d = datosDeReactivacion({ status: 'EXPIRED', validUntil: '2026-11-01T00:00:00Z', segmento: 'COMERCIAL' }, HOY);
    expect(d).toMatchObject({ archivadaAt: null, archivadaMotivo: null, status: 'DRAFT', expiredAt: null });
    expect((d.validUntil as Date).getTime()).toBeGreaterThan(HOY.getTime());
    // Un borrador con vigencia todavía buena no cambia de fecha.
    expect(datosDeReactivacion({ status: 'DRAFT', validUntil: '2027-01-10T00:00:00Z' }, HOY)).toEqual({ archivadaAt: null, archivadaMotivo: null });
  });

  it('la tarea diaria archiva con motivo y sin borrar', async () => {
    const prisma = { cotizacion: { updateMany: jest.fn().mockResolvedValue({ count: 3 }) } };
    const s = new ArchivoCotizacionesService(prisma as any);
    expect(await s.archivarVencidas(HOY)).toBe(3);
    const arg = prisma.cotizacion.updateMany.mock.calls[0][0];
    expect(arg.data).toEqual({ archivadaAt: HOY, archivadaMotivo: 'VENCIDA' });
    expect(arg.where).toMatchObject({ archivadaAt: null, deletedAt: null });
  });

  it('reactivar algo que no está archivado se rechaza', async () => {
    const prisma = { cotizacion: { findFirst: jest.fn().mockResolvedValue({ id: 1, status: 'DRAFT', archivadaAt: null }), update: jest.fn() } };
    const s = new ArchivoCotizacionesService(prisma as any);
    await expect(s.reactivar(1, 1, undefined, HOY)).rejects.toThrow(/no está en el archivo/);
    expect(prisma.cotizacion.update).not.toHaveBeenCalled();
  });

  it('reactivar una vencida la devuelve como borrador', async () => {
    const prisma = {
      cotizacion: {
        findFirst: jest.fn().mockResolvedValue({ id: 9, quoteNumber: 'NEX-9', status: 'EXPIRED', validUntil: new Date('2026-11-01'), segmento: 'COMERCIAL', archivadaAt: new Date() }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const s = new ArchivoCotizacionesService(prisma as any);
    const r = await s.reactivar(9, 1, undefined, HOY);
    expect(r).toMatchObject({ id: 9, reactivada: true, status: 'DRAFT' });
    expect(prisma.cotizacion.update.mock.calls[0][0].data).toMatchObject({ archivadaAt: null, status: 'DRAFT' });
  });
});
