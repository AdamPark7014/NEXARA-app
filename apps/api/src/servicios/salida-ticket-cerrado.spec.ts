import { ServiciosService } from './servicios.service';

describe('salida de un ticket', () => {
  function armar(estado: string) {
    const prisma: any = {
      servicioVisita: { findFirst: jest.fn(async () => ({ id: 3 })), update: jest.fn() },
      servicioTicket: { update: jest.fn() },
      $transaction: jest.fn(async (x: unknown[]) => x),
    };
    const s = Object.create(ServiciosService.prototype) as any;
    Object.assign(s, { prisma, empresa: () => 1, ticketVisible: async () => ({ t: { id: 9, estado } }), contarFotos: async () => ({ antes: 5, despues: 5, total: 10 }), autorInterno: async () => ({}), evento: jest.fn() });
    return { s, prisma };
  }

  it('ya cerrado, registra la salida y el ticket no vuelve a «Resuelto»', async () => {
    const { s, prisma } = armar('CERRADO');
    await s.salida({ id: 5 }, 1, 9, { resuelto: true, nota: 'Quedó' });
    expect(prisma.servicioVisita.update).toHaveBeenCalled();
    expect(prisma.servicioTicket.update).toHaveBeenCalledWith({ where: { id: 9 }, data: { estado: 'CERRADO' } });
    expect(s.evento).toHaveBeenCalledTimes(1);
  });
});
