import { BadRequestException } from '@nestjs/common';
import { MotivosAvisoService } from './motivos-aviso.service';
import { limpiarJustificacion, peticionJustificacion, respuestaExcusa, avisoADireccion } from './justificacion-ia';

const DETALLE_LIBRE = 'Tuve que llevar a mi hija al hospital por una fiebre muy alta esta mañana';

function armar(lectura: unknown, opts: { falla?: boolean; disponible?: boolean } = {}) {
  const creadas: any[] = [];
  const prisma = {
    motivoAviso: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(async ({ data }: any) => {
        const f = { id: 50, estado: 'pendiente', decididoPorId: null, decididoAt: null, nota: null, createdAt: new Date(), ...data };
        creadas.push(f);
        return f;
      }),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ nombre: 'Persona Prueba', managerId: 3 }),
      findFirst: jest.fn().mockResolvedValue({ id: 3 }),
      findMany: jest.fn().mockResolvedValue([{ id: 1 }, { id: 3 }]),
    },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const notifications = { createNotification: jest.fn().mockResolvedValue({ id: 1 }) };
  const claude = {
    disponible: jest.fn().mockReturnValue(opts.disponible ?? true),
    json: opts.falla ? jest.fn().mockRejectedValue(new Error('caída')) : jest.fn().mockResolvedValue({ datos: lectura }),
  };
  const service = new MotivosAvisoService(prisma as never, notifications as never, claude as never);
  return { service, prisma, notifications, claude, creadas };
}

const pedido = (detalle = DETALLE_LIBRE, aviso = 'sin_entrada') => ({ aviso, categoria: 'otro', detalle });

describe('justificaciones con IA (Adam, 16-12-2026)', () => {
  it('motivo libre real: se guarda, va al jefe y también a dirección con el resumen', async () => {
    const { service, notifications, creadas } = armar({ veredicto: 'real', resumen: 'Llevó a su hija al hospital.', respuesta: '' });
    await service.registrar({ id: 7 }, pedido(), 1, new Date());
    expect(creadas).toHaveLength(1);
    const a = notifications.createNotification.mock.calls.map((c) => c[0]);
    expect(a.map((n) => n.userId).sort()).toEqual([1, 3]);
    expect(a.find((n) => n.userId === 1)).toMatchObject({ message: 'Llevó a su hija al hospital.' });
  });

  it('excusa: 400 EXCUSA con la respuesta de la IA y no se guarda (los avisos siguen)', async () => {
    const { service, creadas } = armar({ veredicto: 'excusa', resumen: 'x', respuesta: 'Inicia tu actividad ahora.' });
    const e = await service.registrar({ id: 7 }, pedido('Andaba resolviendo unas cosas personales por la mañana, nada grave'), 1, new Date()).catch((x) => x);
    expect(e).toBeInstanceOf(BadRequestException);
    expect(e.getResponse()).toMatchObject({ code: 'EXCUSA', message: 'Inicia tu actividad ahora.' });
    expect(creadas).toHaveLength(0);
  });

  it('«sin asignar» en sin actividad responde como «no me asignan nada»', async () => {
    const { service, creadas } = armar({ veredicto: 'sin_asignar', resumen: 'x', respuesta: '' });
    const e = await service.registrar({ id: 7 }, pedido('Estoy esperando que alguien me diga qué hacer el día de hoy', 'sin_actividad'), 1, new Date()).catch((x) => x);
    expect(e.getResponse()).toMatchObject({ code: 'SIN_ASIGNAR' });
    expect(creadas).toHaveLength(0);
  });

  it('si la IA falla o no está, el motivo sigue el camino de siempre (solo el jefe)', async () => {
    for (const o of [{ falla: true }, { disponible: false }]) {
      const { service, notifications, creadas } = armar(null, o);
      await service.registrar({ id: 7 }, pedido(), 1, new Date());
      expect(creadas).toHaveLength(1);
      expect(notifications.createNotification.mock.calls.map((c) => c[0].userId)).toEqual([3]);
    }
  });

  it('la lista cerrada no pasa por la IA', async () => {
    const { service, claude } = armar({ veredicto: 'excusa', resumen: '', respuesta: '' });
    await service.registrar({ id: 7 }, { aviso: 'sin_entrada', categoria: 'turno_nocturno', detalle: 'Hoy entro a las 22:00 en el IPADE' }, 1, new Date());
    expect(claude.json).not.toHaveBeenCalled();
  });

  it('limpia lo que devuelve la IA y arma textos de respaldo', () => {
    expect(limpiarJustificacion({ veredicto: 'quizá' as never })).toBeNull();
    expect(limpiarJustificacion({ veredicto: 'real', resumen: '  a   b ' })).toEqual({ veredicto: 'real', resumen: 'a b', respuesta: '' });
    expect(respuestaExcusa({ veredicto: 'excusa', resumen: '', respuesta: '' }, 'sin_entrada')).toMatch(/Registra tu entrada/);
    expect(avisoADireccion({ nombre: 'Ana', aviso: 'sin_actividad', resumen: '', detalle: 'Sin material' }).message).toBe('Sin material');
    const p = peticionJustificacion({ aviso: 'sin_entrada', detalle: 'x'.repeat(900) });
    expect(p.modelo).toBe('claude-haiku-5-5');
    expect(p.usuario.length).toBeLessThan(700);
  });
});
