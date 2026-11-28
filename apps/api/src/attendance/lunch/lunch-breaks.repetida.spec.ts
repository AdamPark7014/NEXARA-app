import { BadRequestException } from '@nestjs/common';
import { esRepetida, mismaHoraCapturada } from '../checada-repetida';
import { LunchBreaksService } from './lunch-breaks.service';

// 15:30 en México: dentro de la ventana de comida de oficina.
const AHORA = new Date('2026-12-01T21:30:00Z');
const hace = (min: number) => new Date(AHORA.getTime() - min * 60_000);

function build(guardado: Record<string, unknown> | null, modo: 'activa' | 'aprendizaje' | null) {
  const completo = guardado && { id: 9, userId: 3, notes: null, ...guardado };
  const prisma: any = {
    lunchBreak: {
      findFirst: jest.fn().mockResolvedValue(completo),
      findUnique: jest.fn().mockResolvedValue(completo && { ...completo, user: { nombre: 'Ana', email: 'a@b.c' } }),
      update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 9, ...data, user: { nombre: 'Ana', email: 'a@b.c', id: 3 } })),
      create: jest.fn(),
    },
    user: { findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
  };
  const avisos = { notifyLunchBreakChange: jest.fn().mockResolvedValue(undefined) };
  const reglas = modo && {
    decidir: jest.fn(async (_clave: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })),
  };
  const service = new LunchBreaksService(prisma, avisos as any, (reglas || undefined) as any);
  return { service, prisma, avisos, reglas };
}

beforeEach(() => jest.useFakeTimers().setSystemTime(AHORA));
afterEach(() => jest.useRealTimers());

describe('esRepetida', () => {
  it('misma hora capturada (±2 s) aunque llegue horas después; o guardado hace menos de 10 min', () => {
    const guardada = hace(180);
    expect(esRepetida({ horaCapturada: new Date(guardada.getTime() + 1500).toISOString(), horaGuardada: guardada, guardadoAt: guardada, ahora: AHORA })).toBe(true);
    expect(esRepetida({ horaCapturada: AHORA.toISOString(), horaGuardada: guardada, guardadoAt: guardada, ahora: AHORA })).toBe(false);
    expect(esRepetida({ horaCapturada: AHORA.toISOString(), horaGuardada: hace(1), guardadoAt: hace(1), ahora: AHORA })).toBe(true);
    expect(esRepetida({ horaGuardada: hace(11), guardadoAt: hace(11), ahora: AHORA })).toBe(false);
    expect(esRepetida({ horaCapturada: 'basura', horaGuardada: null, guardadoAt: hace(1), ahora: AHORA })).toBe(false);
    expect(mismaHoraCapturada(undefined, guardada)).toBe(false);
  });
});

describe('regreso de comida repetido', () => {
  const regresada = (min: number) => ({ checkinTime: hace(min + 40), checkoutTime: hace(min), updatedAt: hace(min), status: 'COMPLETED' });

  it('regla activa y doble toque: devuelve lo guardado, sin escribir ni avisar', async () => {
    const { service, prisma, avisos } = build(regresada(1), 'activa');
    const r = await service.createCheckout(3, { checkoutTime: AHORA.toISOString() } as any, 1);
    expect(r).toMatchObject({ id: 9, status: 'COMPLETED', user: { nombre: 'Ana' } });
    expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
    expect(avisos.notifyLunchBreakChange).not.toHaveBeenCalled();
  });

  it('regla activa y reenvío de la cola con la misma hora, tres horas después: éxito', async () => {
    const guardado = regresada(180);
    const { service, prisma } = build(guardado, 'activa');
    await expect(service.createCheckout(3, { checkoutTime: guardado.checkoutTime.toISOString() } as any, 1)).resolves.toMatchObject({ id: 9 });
    expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
  });

  it('regla activa pero otro intento (30 min después y otra hora): se rechaza', async () => {
    const { service, reglas } = build(regresada(30), 'activa');
    await expect(service.createCheckout(3, { checkoutTime: AHORA.toISOString() } as any, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(reglas!.decidir).toHaveBeenCalledWith('idempotencia_comida', { companyId: 1, chocaria: false });
  });

  it('en aprendizaje se cuenta y se rechaza como siempre; sin el servicio, igual que antes', async () => {
    const aprendiendo = build(regresada(1), 'aprendizaje');
    await expect(aprendiendo.service.createCheckout(3, { checkoutTime: AHORA.toISOString() } as any, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(aprendiendo.reglas!.decidir).toHaveBeenCalledWith('idempotencia_comida', { companyId: 1, chocaria: true });
    expect(aprendiendo.prisma.lunchBreak.findUnique).not.toHaveBeenCalled();

    const sin = build(regresada(1), null);
    await expect(sin.service.createCheckout(3, { checkoutTime: AHORA.toISOString() } as any, 1)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('si la regla falla, se porta como siempre', async () => {
    const { service, reglas } = build(regresada(1), 'activa');
    reglas!.decidir.mockRejectedValue(new Error('x'));
    await expect(service.createCheckout(3, { checkoutTime: AHORA.toISOString() } as any, 1)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('salida a comer repetida', () => {
  const enCurso = { checkinTime: hace(5), checkoutTime: null, updatedAt: hace(5), status: 'IN_PROGRESS' };

  it('regla activa y misma hora capturada: no pisa la hora ni repite el aviso', async () => {
    const { service, prisma, avisos } = build(enCurso, 'activa');
    const r = await service.createCheckin(3, { checkinTime: enCurso.checkinTime.toISOString() } as any, 1);
    expect(r).toMatchObject({ id: 9, status: 'IN_PROGRESS' });
    expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
    expect(avisos.notifyLunchBreakChange).not.toHaveBeenCalled();
  });

  it('otra hora es una corrección: actualiza como siempre, también con la regla activa', async () => {
    const { service, prisma } = build(enCurso, 'activa');
    await service.createCheckin(3, { checkinTime: AHORA.toISOString() } as any, 1);
    expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
  });

  it('en aprendizaje la misma hora sigue actualizando (comportamiento de hoy)', async () => {
    const { service, prisma } = build(enCurso, 'aprendizaje');
    await service.createCheckin(3, { checkinTime: enCurso.checkinTime.toISOString() } as any, 1);
    expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
  });
});
