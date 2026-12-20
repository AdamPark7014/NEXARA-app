import { BadRequestException } from '@nestjs/common';
import { PREF_AVISOS } from '../notifications/avisos-preferencias.js';
import { UserPreferencesController } from './user-preferences.controller';
import { rechazarLlaveReservada, UserPreferencesService } from './user-preferences.service';

function armar() {
  const prisma: any = {
    userPreference: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({ value: '{"x":1}' }),
      upsert: jest.fn().mockImplementation(async ({ create }: any) => create),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const service = new UserPreferencesService(prisma);
  return { prisma, service, controller: new UserPreferencesController(service) };
}

describe('user-preferences genérico · la llave de los avisos tiene su propio endpoint', () => {
  it('PUT de avisos.preferencias se rechaza con 400 y no escribe nada (el valor no pasó por el validador)', async () => {
    const { prisma, controller } = armar();
    const intento = controller.upsert({ id: 9 }, { key: PREF_AVISOS, value: '{"version":1,"categorias":{}}' });
    await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    await expect(intento).rejects.toMatchObject({ response: { code: 'PREFERENCIA_RESERVADA' } });
    expect(prisma.userPreference.upsert).not.toHaveBeenCalled();
  });

  it('el mensaje manda a Perfil → Avisos (PATCH /api/me/avisos)', async () => {
    const { controller } = armar();
    await expect(controller.upsert({ id: 9 }, { key: PREF_AVISOS, value: 'x' })).rejects.toThrow('/api/me/avisos');
  });

  it('tampoco por el lote: si una llave del lote es esa no se escribe ninguna (todo o nada)', async () => {
    const { prisma, controller } = armar();
    await expect(
      controller.upsertMany({ id: 9 }, [
        { key: 'tema', value: 'oscuro' },
        { key: PREF_AVISOS, value: '{}' },
        { key: 'idioma', value: 'es' },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userPreference.upsert).not.toHaveBeenCalled();
  });

  it('ni borrarla por aquí: DELETE dejaría la caché de 30 s con lo anterior; se restablece con PATCH /me/avisos', async () => {
    const { prisma, controller } = armar();
    await expect(controller.remove({ id: 9 }, PREF_AVISOS)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.userPreference.deleteMany).not.toHaveBeenCalled();
  });

  it('con otra capitalización o espacios tampoco pasa (se normaliza antes de comparar)', () => {
    for (const llave of ['Avisos.Preferencias', ' avisos.preferencias ', 'AVISOS.PREFERENCIAS']) {
      expect(() => rechazarLlaveReservada(llave)).toThrow(BadRequestException);
    }
  });

  it('las demás preferencias (tema, idioma, columnas de tablas…) siguen funcionando igual', async () => {
    const { prisma, controller } = armar();
    await expect(controller.upsert({ id: 9 }, { key: 'tema', value: 'oscuro' })).resolves.toMatchObject({ userId: 9, key: 'tema', value: 'oscuro' });
    await expect(
      controller.upsertMany({ id: 9 }, [
        { key: 'idioma', value: 'es' },
        { key: 'avisos.tono', value: 'suave' }, // mismo prefijo, otra llave: no está reservada
      ]),
    ).resolves.toHaveLength(2);
    await expect(controller.remove({ id: 9 }, 'tema')).resolves.toEqual({ count: 1 });
    expect(prisma.userPreference.upsert).toHaveBeenCalledTimes(3);
    expect(prisma.userPreference.deleteMany).toHaveBeenCalledWith({ where: { userId: 9, key: 'tema' } });
  });

  it('leerla sí se puede (GET de una llave y de todas)', async () => {
    const { controller, prisma } = armar();
    await expect(controller.findOne({ id: 9 }, PREF_AVISOS)).resolves.toBe('{"x":1}');
    await controller.findAll({ id: 9 });
    expect(prisma.userPreference.findMany).toHaveBeenCalled();
  });

  it('un lote que no es un arreglo no truena por la revisión de llaves (sigue fallando donde fallaba)', async () => {
    const { service } = armar();
    await expect(service.upsertMany(9, {} as any)).rejects.toBeInstanceOf(TypeError);
  });
});
