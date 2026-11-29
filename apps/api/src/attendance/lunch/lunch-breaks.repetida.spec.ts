import { BadRequestException } from '@nestjs/common';
import { esRepetida, esSalidaRepetida, horaDesfasada, mismaHoraCapturada } from '../checada-repetida';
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

describe('esSalidaRepetida', () => {
  const base = { horaGuardada: hace(2), guardadoAt: hace(2), ahora: AHORA, mismoContenido: true };

  it('horaDesfasada: más de 10 min de diferencia con el servidor, hacia cualquier lado', () => {
    expect(horaDesfasada(hace(10).toISOString(), AHORA)).toBe(false);
    expect(horaDesfasada(hace(11).toISOString(), AHORA)).toBe(true);
    expect(horaDesfasada(new Date(AHORA.getTime() + 11 * 60_000).toISOString(), AHORA)).toBe(true);
    expect(horaDesfasada('basura', AHORA)).toBe(false);
    expect(horaDesfasada(undefined, AHORA)).toBe(false);
  });

  it('misma hora capturada: repetido; hora reciente y distinta: corrección, aunque se guardara hace un momento', () => {
    expect(esSalidaRepetida({ ...base, horaCapturada: hace(2).toISOString() })).toBe(true);
    expect(esSalidaRepetida({ ...base, horaCapturada: AHORA.toISOString() })).toBe(false);
  });

  it('hora capturada desfasada (la guardada es la del servidor): repetido solo si se guardó hace menos de 10 min', () => {
    expect(esSalidaRepetida({ ...base, horaCapturada: hace(180).toISOString() })).toBe(true);
    expect(esSalidaRepetida({ ...base, horaCapturada: hace(180).toISOString(), guardadoAt: hace(15) })).toBe(false);
  });

  it('con contenido distinto (otra foto, motivo o justificación) nunca es repetido', () => {
    expect(esSalidaRepetida({ ...base, horaCapturada: hace(2).toISOString(), mismoContenido: false })).toBe(false);
    expect(esSalidaRepetida({ ...base, horaCapturada: hace(180).toISOString(), mismoContenido: false })).toBe(false);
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

  describe('qué cuenta como el mismo envío', () => {
    const conFoto = { ...enCurso, checkinPhotoUrl: 'https://f.nexara/1.jpg', checkinFotoTipo: 'escritorio', checkinMotivoFuera: null, checkinJustificacion: null };
    const envio = (extra: Record<string, unknown> = {}) => ({ checkinTime: enCurso.checkinTime.toISOString(), checkinPhotoUrl: 'https://f.nexara/1.jpg', fotoTipo: 'escritorio', ...extra }) as any;

    it('misma hora, misma foto y mismo tipo: repetido', async () => {
      const { service, prisma, avisos } = build(conFoto, 'activa');
      await expect(service.createCheckin(3, envio(), 1)).resolves.toMatchObject({ id: 9 });
      expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
      expect(avisos.notifyLunchBreakChange).not.toHaveBeenCalled();
    });

    it('misma hora pero OTRA foto es una corrección: se actualiza aunque la regla esté activa', async () => {
      const { service, prisma } = build(conFoto, 'activa');
      await service.createCheckin(3, envio({ checkinPhotoUrl: 'https://f.nexara/2.jpg' }), 1);
      expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
      expect(prisma.lunchBreak.update.mock.calls[0][0].data.checkinPhotoUrl).toBe('https://f.nexara/2.jpg');
    });

    it('misma hora pero otro tipo de foto o motivo es una corrección', async () => {
      const { service, prisma } = build(conFoto, 'activa');
      await service.createCheckin(3, envio({ fotoTipo: 'personal', motivoFuera: 'Estoy en obra' }), 1);
      expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
      expect(prisma.lunchBreak.update.mock.calls[0][0].data).toMatchObject({ checkinFotoTipo: 'personal', checkinMotivoFuera: 'Estoy en obra' });
    });

    it('misma hora pero otra justificación es una corrección', async () => {
      const { service, prisma } = build({ ...conFoto, checkinJustificacion: 'Cita médica' }, 'activa');
      await service.createCheckin(3, envio({ justificacion: 'Otra razón distinta' }), 1);
      expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
    });

    it('a tiempo y sin justificación guardada, el texto que mande el teléfono no lo vuelve una corrección', async () => {
      const { service, prisma, avisos } = build(conFoto, 'activa');
      await expect(service.createCheckin(3, envio({ justificacion: 'Texto que la web manda siempre' }), 1)).resolves.toMatchObject({ id: 9 });
      expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
      expect(avisos.notifyLunchBreakChange).not.toHaveBeenCalled();
    });
  });

  describe('el envío llegó tarde de una cola sin conexión (el servidor guardó su propia hora)', () => {
    // La salida se capturó hace tres horas y se entregó hace 2 min: se guardó la hora del servidor, no la capturada.
    const entregada = { checkinTime: hace(2), checkoutTime: null, updatedAt: hace(2), status: 'IN_PROGRESS', checkinPhotoUrl: 'https://f.nexara/1.jpg' };
    const duplicado = (extra: Record<string, unknown> = {}) => ({ checkinTime: hace(180).toISOString(), checkinPhotoUrl: 'https://f.nexara/1.jpg', ...extra }) as any;

    it('el duplicado con la hora original no pisa la hora ni repite el aviso a los jefes', async () => {
      const { service, prisma, avisos } = build(entregada, 'activa');
      await expect(service.createCheckin(3, duplicado(), 1)).resolves.toMatchObject({ id: 9, status: 'IN_PROGRESS' });
      expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
      expect(avisos.notifyLunchBreakChange).not.toHaveBeenCalled();
    });

    it('si el duplicado no trae foto nueva, también es repetido', async () => {
      const { service, prisma } = build(entregada, 'activa');
      await service.createCheckin(3, { checkinTime: hace(180).toISOString() } as any, 1);
      expect(prisma.lunchBreak.update).not.toHaveBeenCalled();
    });

    it('con otra foto es una corrección y actualiza', async () => {
      const { service, prisma } = build(entregada, 'activa');
      await service.createCheckin(3, duplicado({ checkinPhotoUrl: 'https://f.nexara/2.jpg' }), 1);
      expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
    });

    it('pasada la ventana de 10 min de lo guardado ya no se reconoce y actualiza como siempre', async () => {
      const { service, prisma } = build({ ...entregada, checkinTime: hace(15), updatedAt: hace(15) }, 'activa');
      await service.createCheckin(3, duplicado(), 1);
      expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
    });

    it('en aprendizaje se cuenta como choque pero se actualiza como siempre', async () => {
      const { service, prisma, reglas } = build(entregada, 'aprendizaje');
      await service.createCheckin(3, duplicado(), 1);
      expect(reglas!.decidir).toHaveBeenCalledWith('idempotencia_comida', { companyId: 1, chocaria: true });
      expect(prisma.lunchBreak.update).toHaveBeenCalledTimes(1);
    });
  });
});
