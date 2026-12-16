import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TraspasoCotizacionesService } from './traspaso-cotizaciones.service.js';

function armar(opts: { abiertas?: Array<{ id: number; quoteNumber: string; clientName: string | null; projectName: string | null }>; receptor?: any; persona?: any } = {}) {
  const abiertas = opts.abiertas ?? [
    { id: 11, quoteNumber: 'COT-011', clientName: 'Ánfora', projectName: 'CCTV planta' },
    { id: 12, quoteNumber: 'COT-012', clientName: 'IPADE', projectName: null },
  ];
  const prisma: any = {
    cotizacion: {
      findMany: jest.fn().mockResolvedValue(abiertas),
      updateMany: jest.fn().mockResolvedValue({ count: abiertas.length }),
    },
    user: {
      findFirst: jest.fn().mockImplementation(({ where }: any) => {
        if (where.id === 5) return Promise.resolve(opts.persona === undefined ? { id: 5, nombre: 'Daniela Hernández' } : opts.persona);
        if (where.id === 9) return Promise.resolve(opts.receptor === undefined ? { id: 9, nombre: 'Luis Aguilar', isActive: true } : opts.receptor);
        return Promise.resolve(null);
      }),
    },
  };
  const notificaciones: any = { createNotification: jest.fn().mockResolvedValue({}) };
  return { svc: new TraspasoCotizacionesService(prisma, notificaciones), prisma, notificaciones };
}

describe('TraspasoCotizacionesService', () => {
  it('lista las cotizaciones abiertas que le tocan a la persona: borrador o enviada, suyas o que le mandaron', async () => {
    const { svc, prisma } = armar();
    const r = await svc.abiertas(5, 2);
    expect(r.cotizaciones).toEqual([
      { id: 11, folio: 'COT-011', cliente: 'Ánfora', proyecto: 'CCTV planta' },
      { id: 12, folio: 'COT-012', cliente: 'IPADE', proyecto: null },
    ]);
    const where = prisma.cotizacion.findMany.mock.calls[0][0].where;
    expect(where.companyId).toBe(2);
    expect(where.deletedAt).toBeNull();
    expect(where.status).toEqual({ in: ['DRAFT', 'SENT'] });
    expect(where.OR).toEqual([{ asignadoAId: 5 }, { asignadoAId: null, createdById: 5 }]);
  });

  it('pasa todas a quien se elige, sin tocar al autor, y le avisa una sola vez', async () => {
    const { svc, prisma, notificaciones } = armar();
    const r = await svc.pasar(5, 9, { id: 1, nombre: 'Christian' }, 2);
    expect(r).toEqual({ pasadas: 2 });
    const upd = prisma.cotizacion.updateMany.mock.calls[0][0];
    expect(upd.where).toEqual({ id: { in: [11, 12] }, companyId: 2 });
    expect(upd.data.asignadoAId).toBe(9);
    expect(upd.data.asignadoPorId).toBe(1);
    expect(upd.data.asignadoNota).toBe('Pasó de Daniela Hernández al desactivar su cuenta.');
    expect(upd.data).not.toHaveProperty('createdById');
    expect(notificaciones.createNotification).toHaveBeenCalledTimes(1);
    expect(notificaciones.createNotification.mock.calls[0][0]).toMatchObject({ userId: 9, type: 'QUOTE_ASSIGNED', companyId: 2 });
    expect(notificaciones.createNotification.mock.calls[0][0].message).toContain('2 cotizaciones de Daniela Hernández');
  });

  it('sin cotizaciones abiertas no escribe ni avisa', async () => {
    const { svc, prisma, notificaciones } = armar({ abiertas: [] });
    expect(await svc.pasar(5, 9, { id: 1 }, 2)).toEqual({ pasadas: 0 });
    expect(prisma.cotizacion.updateMany).not.toHaveBeenCalled();
    expect(notificaciones.createNotification).not.toHaveBeenCalled();
  });

  it('no se las pasa a la misma persona', async () => {
    const { svc } = armar();
    await expect(svc.pasar(5, 5, { id: 1 }, 2)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no se las pasa a alguien inactivo o de otra empresa', async () => {
    const inactivo = armar({ receptor: { id: 9, nombre: 'Luis', isActive: false } });
    await expect(inactivo.svc.pasar(5, 9, { id: 1 }, 2)).rejects.toThrow('Elige a una persona activa de la empresa.');
    const fuera = armar({ receptor: null });
    await expect(fuera.svc.pasar(5, 9, { id: 1 }, 2)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('la persona que se desactiva debe ser de la empresa', async () => {
    const { svc } = armar({ persona: null });
    await expect(svc.abiertas(5, 2)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('si el aviso falla, el traspaso ya quedó', async () => {
    const { svc, notificaciones } = armar();
    notificaciones.createNotification.mockRejectedValue(new Error('push caído'));
    await expect(svc.pasar(5, 9, { id: 1 }, 2)).resolves.toEqual({ pasadas: 2 });
  });
});
