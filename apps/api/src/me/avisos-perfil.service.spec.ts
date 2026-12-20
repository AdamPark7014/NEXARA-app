import { BadRequestException } from '@nestjs/common';
import { leerPreferenciasDe, olvidarPreferenciasAvisos, PREF_AVISOS, PREFERENCIAS_DE_FABRICA } from '../notifications/avisos-preferencias.js';
import { AvisosPerfilService, respuestaDeAvisos } from './avisos-perfil.service.js';

/** Una tabla `user_preferences` en memoria con lo que usa el servicio. */
function armar(inicial: Record<number, string> = {}) {
  const guardado = new Map<string, { value: string; updatedAt: Date }>(
    Object.entries(inicial).map(([u, v]) => [`${u}:${PREF_AVISOS}`, { value: v, updatedAt: new Date('2026-12-18T10:00:00Z') }]),
  );
  const prisma: any = {
    userPreference: {
      findUnique: jest.fn(async ({ where }: any) => guardado.get(`${where.userId_key.userId}:${where.userId_key.key}`) ?? null),
      upsert: jest.fn(async ({ where, update, create }: any) => {
        const k = `${where.userId_key.userId}:${where.userId_key.key}`;
        const fila = { value: guardado.has(k) ? update.value : create.value, updatedAt: new Date('2026-12-20T09:00:00Z') };
        guardado.set(k, fila);
        return { updatedAt: fila.updatedAt };
      }),
    },
  };
  return { prisma, guardado, service: new AvisosPerfilService(prisma) };
}

const AHORA = new Date('2026-12-20T15:00:00Z'); // 09:00 en México

describe('AvisosPerfilService.leer', () => {
  beforeEach(() => olvidarPreferenciasAvisos());

  it('sin nada guardado: las 8 categorías encendidas, No molestar apagado con el horario de la propuesta', async () => {
    const { service } = armar();
    const r = await service.leer(9, AHORA);
    expect(r.version).toBe(1);
    expect(r.categorias).toHaveLength(8);
    expect(r.categorias.every((c) => c.activo)).toBe(true);
    expect(r.categorias[0]).toEqual({
      clave: 'actividad_asignada',
      grupo: 'actividades',
      grupoTitulo: 'Actividades',
      titulo: 'Nueva actividad asignada',
      descripcion: expect.any(String),
      activo: true,
    });
    expect(r.noMolestar).toEqual({ activo: false, desde: '21:00', hasta: '07:00', ahoraActivo: false });
    expect(r.siempre.map((s) => s.clave)).toEqual(['llamadas', 'seguridad']);
    expect(r.zonaHoraria).toBe('America/Mexico_City');
    expect(r.actualizadoEl).toBeNull();
  });

  it('agrupa como la pantalla: Actividades, Chat y Aprobaciones y pagos', async () => {
    const { service } = armar();
    const r = await service.leer(9, AHORA);
    expect([...new Set(r.categorias.map((c) => c.grupoTitulo))]).toEqual(['Actividades', 'Chat', 'Aprobaciones y pagos']);
  });

  it('dice si ahora mismo está en silencio', () => {
    const r = respuestaDeAvisos({ ...PREFERENCIAS_DE_FABRICA, noMolestar: { activo: true, desde: '21:00', hasta: '07:00' } }, new Date('2026-12-21T04:00:00Z'));
    // 04:00 UTC = 22:00 del 20 en México.
    expect(r.noMolestar.ahoraActivo).toBe(true);
    expect(respuestaDeAvisos({ ...PREFERENCIAS_DE_FABRICA, noMolestar: { activo: true, desde: '21:00', hasta: '07:00' } }, AHORA).noMolestar.ahoraActivo).toBe(false);
  });

  it('cada quien lee solo lo suyo', async () => {
    const { service } = armar({ 1: JSON.stringify({ apagadas: ['pagos'] }) });
    expect((await service.leer(1, AHORA)).categorias.find((c) => c.clave === 'pagos')!.activo).toBe(false);
    expect((await service.leer(2, AHORA)).categorias.find((c) => c.clave === 'pagos')!.activo).toBe(true);
  });
});

describe('AvisosPerfilService.guardar', () => {
  beforeEach(() => olvidarPreferenciasAvisos());

  it('guarda solo las diferencias y responde lo mismo que GET', async () => {
    const { service, guardado } = armar();
    const r = await service.guardar(9, { categorias: { chat_canal: false }, noMolestar: { activo: true, desde: '22:00', hasta: '06:30' } }, AHORA);
    expect(r.categorias.find((c) => c.clave === 'chat_canal')!.activo).toBe(false);
    expect(r.categorias.filter((c) => !c.activo)).toHaveLength(1);
    expect(r.noMolestar).toMatchObject({ activo: true, desde: '22:00', hasta: '06:30' });
    expect(r.actualizadoEl).toBe('2026-12-20T09:00:00.000Z');
    expect(JSON.parse(guardado.get(`9:${PREF_AVISOS}`)!.value)).toEqual({
      v: 1,
      apagadas: ['chat_canal'],
      noMolestar: { activo: true, desde: '22:00', hasta: '06:30' },
    });
    expect(await service.leer(9, AHORA)).toEqual(r);
  });

  it('es parcial: un segundo parche no pisa lo del primero', async () => {
    const { service } = armar();
    await service.guardar(9, { categorias: { pagos: false } });
    const r = await service.guardar(9, { noMolestar: { activo: true } });
    expect(r.categorias.find((c) => c.clave === 'pagos')!.activo).toBe(false);
    expect(r.noMolestar).toMatchObject({ activo: true, desde: '21:00', hasta: '07:00' });
  });

  it('un parche inválido es 400 y no escribe nada', async () => {
    const { service, prisma } = armar();
    for (const parche of [{ categorias: { inventada: true } }, { noMolestar: { desde: '25:00' } }, {}, null, 'texto']) {
      await expect(service.guardar(9, parche)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.userPreference.upsert).not.toHaveBeenCalled();
  });

  it('lo que guarda rige de inmediato para el envío (se olvida la caché)', async () => {
    const { service, prisma } = armar();
    expect((await leerPreferenciasDe(prisma, 9)).apagadas).toEqual([]);
    await service.guardar(9, { categorias: { chat_directo: false } });
    expect((await leerPreferenciasDe(prisma, 9)).apagadas).toEqual(['chat_directo']);
  });

  it('la llave guardada es solo de esa persona', async () => {
    const { service, prisma } = armar();
    await service.guardar(9, { categorias: { pagos: false } });
    expect(prisma.userPreference.upsert.mock.calls[0][0].where).toEqual({ userId_key: { userId: 9, key: PREF_AVISOS } });
  });
});
