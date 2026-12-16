import { DOMAIN_EVENTS } from '../domain-events/domain-event.types';
import { ServiciosService } from './servicios.service';

/**
 * Punto 4.6 (Adam, 13-12-2026): «tienen que documentar todo el flujo que tienen de cada ticket, de entrada,
 * salida…». Si alguien se va sin registrar su salida de un ticket, la visita no puede quedarse abierta: al otro
 * día no podría entrar a ningún otro («Primero registra tu salida de…») y el tiempo en sitio saldría de días.
 * Al checar la salida de la jornada, la visita se cierra sola a esa hora y queda dicho en la bitácora del ticket.
 */
const AT = new Date('2026-12-16T00:05:00.000Z');

function armar(abiertas: Array<{ id: number; ticketId: number; nota?: string | null; ticket: { estado: string } }>) {
  const prisma: any = {
    servicioVisita: { findMany: jest.fn().mockResolvedValue(abiertas), update: jest.fn().mockResolvedValue({}) },
    servicioTicket: { update: jest.fn().mockResolvedValue({}) },
    servicioTicketEvento: { create: jest.fn().mockResolvedValue({}) },
    user: { findMany: jest.fn().mockResolvedValue([{ id: 39, nombre: 'José Antonio' }]) },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops)),
  };
  const suscripciones = new Map<string, (carga: any) => Promise<void>>();
  const bus: any = { subscribe: jest.fn((evento: string, fn: (carga: any) => Promise<void>) => suscripciones.set(evento, fn)) };
  const servicio = new ServiciosService(prisma, undefined, undefined, bus);
  return { servicio, prisma, bus, suscripciones };
}

describe('4.6 · la salida olvidada de un ticket se cierra con la salida de la jornada', () => {
  it('cierra la visita a la hora de la salida, regresa el ticket a «Asignado» y lo deja en la bitácora', async () => {
    const { servicio, prisma } = armar([{ id: 5, ticketId: 70, nota: null, ticket: { estado: 'EN_SITIO' } }]);
    const cerradas = await servicio.cerrarVisitasAbiertas({ userId: 39, companyId: 1, at: AT });
    expect(cerradas).toBe(1);
    expect(prisma.servicioVisita.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { usuarioId: 39, companyId: 1, salidaEn: null } }));
    expect(prisma.servicioVisita.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { salidaEn: AT, nota: 'Salida registrada sola al checar la salida de la jornada.' },
    });
    expect(prisma.servicioTicket.update).toHaveBeenCalledWith({ where: { id: 70 }, data: { estado: 'ASIGNADO' } });
    expect(prisma.servicioTicketEvento.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ ticketId: 70, tipo: 'SALIDA', autorId: 39, autorNombre: 'José Antonio', detalle: 'Salida registrada sola al checar la salida de la jornada.' }),
    });
  });

  it('no pisa la nota que ya traía ni mueve un ticket que ya no está «En sitio»', async () => {
    const { servicio, prisma } = armar([{ id: 6, ticketId: 71, nota: 'Falta refacción', ticket: { estado: 'RESUELTO' } }]);
    await servicio.cerrarVisitasAbiertas({ userId: 39, companyId: 1, at: AT });
    expect(prisma.servicioVisita.update).toHaveBeenCalledWith({ where: { id: 6 }, data: { salidaEn: AT, nota: 'Falta refacción' } });
    expect(prisma.servicioTicket.update).not.toHaveBeenCalled();
  });

  it('sin visitas abiertas no escribe nada', async () => {
    const { servicio, prisma } = armar([]);
    expect(await servicio.cerrarVisitasAbiertas({ userId: 39, companyId: 1, at: AT })).toBe(0);
    expect(prisma.servicioVisita.update).not.toHaveBeenCalled();
    expect(prisma.servicioTicketEvento.create).not.toHaveBeenCalled();
  });

  it('se entera sola de la salida de la jornada', async () => {
    const { servicio, prisma, suscripciones } = armar([{ id: 5, ticketId: 70, nota: null, ticket: { estado: 'EN_SITIO' } }]);
    servicio.onModuleInit();
    const alSalir = suscripciones.get(DOMAIN_EVENTS.ATTENDANCE_CHECKOUT);
    expect(alSalir).toBeDefined();
    await alSalir!({ userId: 39, companyId: 1, at: AT.toISOString() });
    expect(prisma.servicioVisita.update).toHaveBeenCalledWith({ where: { id: 5 }, data: expect.objectContaining({ salidaEn: AT }) });
  });

  it('sin bus de eventos (pruebas, scripts) arranca igual', () => {
    expect(() => new ServiciosService({} as any).onModuleInit()).not.toThrow();
  });
});
