import { limiteDeTicket, ticketVencido } from './servicios-reglas.js';
import { ServiciosSlaService } from './servicios-sla.service.js';

describe('tiempo límite de tickets de servicio (auditoría 19-12)', () => {
  const ahora = new Date('2026-12-19T18:00:00Z');
  const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);

  it('el límite sale de la prioridad', () => {
    expect(limiteDeTicket({ prioridad: 'URGENTE', createdAt: hace(0) }).getTime() - ahora.getTime()).toBe(4 * 3_600_000);
    expect(limiteDeTicket({ prioridad: 'BAJA', createdAt: hace(0) }).getTime() - ahora.getTime()).toBe(120 * 3_600_000);
  });

  it('solo va tarde lo abierto después de su límite', () => {
    expect(ticketVencido({ prioridad: 'URGENTE', createdAt: hace(5), estado: 'ASIGNADO' }, ahora)).toBe(true);
    expect(ticketVencido({ prioridad: 'NORMAL', createdAt: hace(5), estado: 'ASIGNADO' }, ahora)).toBe(false);
    expect(ticketVencido({ prioridad: 'URGENTE', createdAt: hace(5), estado: 'RESUELTO' }, ahora)).toBe(false);
  });

  it('avisa una vez a quien atiende y al encargado, y deja el evento', async () => {
    const eventos: any[] = [];
    const avisos: any[] = [];
    const prisma: any = {
      servicioTicket: {
        findMany: jest.fn().mockResolvedValue([
          { id: 1, companyId: 1, folioTexto: 'TUS-0001', titulo: 'Cámara', prioridad: 'URGENTE', estado: 'ASIGNADO', createdAt: hace(6), atiendeId: 7, cliente: { nombre: 'Tienda', encargadoId: 9 } },
          { id: 2, companyId: 1, folioTexto: 'TUS-0002', titulo: 'Red', prioridad: 'NORMAL', estado: 'ABIERTO', createdAt: hace(6), atiendeId: null, cliente: { nombre: 'Tienda', encargadoId: 9 } },
        ]),
      },
      servicioTicketEvento: { create: jest.fn(async (x) => eventos.push(x.data)) },
    };
    const notifications: any = { createNotification: jest.fn(async (x) => avisos.push(x)) };
    const r = await new ServiciosSlaService(prisma, notifications).revisar(ahora);
    expect(r).toEqual({ revisados: 2, avisados: 1 });
    expect(eventos).toEqual([expect.objectContaining({ ticketId: 1, tipo: 'TIEMPO_VENCIDO' })]);
    expect(avisos.map((a) => a.userId).sort()).toEqual([7, 9]);
    expect(prisma.servicioTicket.findMany.mock.calls[0][0].where.eventos).toEqual({ none: { tipo: 'TIEMPO_VENCIDO' } });
  });
});
