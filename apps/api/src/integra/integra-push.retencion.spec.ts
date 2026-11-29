import { IntegraPushService, deteccionSinFotoDias } from './integra-push.service';

/**
 * Retención de las detecciones de rostro y de campo SIN foto y SIN persona.
 *
 * Nace APAGADA (`INTEGRA_DETECCION_DIAS` ausente o 0): con eso la poda tiene que
 * pedirle a la base exactamente lo mismo que antes. Encendida, solo suma una rama
 * que no alcanza a ningún acceso ni a ninguna fila con foto o con persona.
 */

const AHORA = Date.parse('2026-12-01T10:00:00Z');
const DIA = 86_400_000;
const RUIDO = ['heartBeat', 'duration', 'VMD', 'videoloss'];

type Fila = {
  id: number;
  eventType: string;
  photoPath: string | null;
  personId: string | null;
  occurredAt: Date;
};

const hace = (dias: number) => new Date(AHORA - dias * DIA);

/**
 * Evalúa el subconjunto de operadores de Prisma que usa la poda (OR, AND, in,
 * notIn, lt y null). Si la poda empezara a usar otro, falla en vez de adivinar.
 */
function cumple(fila: Fila, where: Record<string, unknown>): boolean {
  if (Array.isArray(where.OR)) return where.OR.some((w) => cumple(fila, w as Record<string, unknown>));
  if (Array.isArray(where.AND)) return where.AND.every((w) => cumple(fila, w as Record<string, unknown>));
  return Object.entries(where).every(([campo, cond]) => {
    const valor = (fila as Record<string, unknown>)[campo] as never;
    if (cond === null) return valor === null;
    if (cond instanceof Date || typeof cond !== 'object') return valor === cond;
    const c = cond as Record<string, unknown>;
    if ('in' in c) return (c.in as unknown[]).includes(valor);
    if ('notIn' in c) return !(c.notIn as unknown[]).includes(valor);
    if ('lt' in c) return valor < (c.lt as never);
    throw new Error(`Operador de Prisma sin soporte en la prueba: ${Object.keys(c).join(',')}`);
  });
}

function montar(filas: Fila[]) {
  const vivas = [...filas];
  const findMany = jest.fn().mockImplementation(
    async ({ where, take }: { where: Record<string, unknown>; take: number }) =>
      vivas
        .filter((f) => cumple(f, where))
        .sort((a, b) => a.id - b.id)
        .slice(0, take)
        .map((f) => ({ id: f.id, photoPath: f.photoPath })),
  );
  const deleteMany = jest.fn().mockImplementation(async ({ where }: { where: { id: { in: number[] } } }) => {
    let count = 0;
    for (const id of where.id.in) {
      const i = vivas.findIndex((f) => f.id === id);
      if (i >= 0) {
        vivas.splice(i, 1);
        count += 1;
      }
    }
    return { count };
  });
  const servicio = new IntegraPushService(
    { integraPushEvent: { findMany, deleteMany } } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { servicio, findMany, deleteMany, quedan: () => vivas.map((f) => f.id).sort((a, b) => a - b) };
}

/** El `where` que pedía la poda antes de que existiera esta retención. */
const whereDeSiempreNocturna = () => ({
  OR: [
    { eventType: { in: RUIDO } },
    { AND: [{ eventType: { notIn: RUIDO } }, { occurredAt: { lt: hace(90) } }] },
  ],
});
const whereDeSiempreCadaHora = () => ({ OR: [{ eventType: { in: RUIDO } }] });

describe('retención de detecciones sin foto', () => {
  let reloj: jest.SpyInstance<number, []>;
  let previo: string | undefined;

  beforeEach(() => {
    previo = process.env.INTEGRA_DETECCION_DIAS;
    delete process.env.INTEGRA_DETECCION_DIAS;
    reloj = jest.spyOn(Date, 'now').mockReturnValue(AHORA);
  });

  afterEach(() => {
    reloj.mockRestore();
    if (previo === undefined) delete process.env.INTEGRA_DETECCION_DIAS;
    else process.env.INTEGRA_DETECCION_DIAS = previo;
  });

  const fila = (id: number, extra: Partial<Fila>): Fila => ({
    id,
    eventType: 'facedetection',
    photoPath: null,
    personId: null,
    occurredAt: hace(20),
    ...extra,
  });

  describe('deteccionSinFotoDias', () => {
    it('ausente, vacía, 0, negativa o ilegible = apagado', () => {
      expect(deteccionSinFotoDias(undefined)).toBe(0);
      expect(deteccionSinFotoDias('')).toBe(0);
      expect(deteccionSinFotoDias('   ')).toBe(0);
      expect(deteccionSinFotoDias('0')).toBe(0);
      expect(deteccionSinFotoDias('-5')).toBe(0);
      expect(deteccionSinFotoDias('catorce')).toBe(0);
    });

    it('un número de días enciende, con tope de un año', () => {
      expect(deteccionSinFotoDias('14')).toBe(14);
      expect(deteccionSinFotoDias(' 14 ')).toBe(14);
      expect(deteccionSinFotoDias('14.9')).toBe(14);
      expect(deteccionSinFotoDias('9999')).toBe(365);
    });

    it('sin argumento lee la variable de entorno en el momento', () => {
      expect(deteccionSinFotoDias()).toBe(0);
      process.env.INTEGRA_DETECCION_DIAS = '14';
      expect(deteccionSinFotoDias()).toBe(14);
    });
  });

  describe('apagada (por omisión): la consulta es la de siempre', () => {
    it.each([['sin variable', undefined], ['vacía', ''], ['0', '0'], ['ilegible', 'abc']])(
      'poda nocturna con %s',
      async (_nombre, valor) => {
        if (valor !== undefined) process.env.INTEGRA_DETECCION_DIAS = valor;
        const { servicio, findMany } = montar([]);
        await servicio.purgeOldEvents();
        expect(JSON.stringify(findMany.mock.calls[0][0].where)).toBe(JSON.stringify(whereDeSiempreNocturna()));
      },
    );

    it('poda de cada hora', async () => {
      const { servicio, findMany } = montar([]);
      await servicio.purgeNoiseHourly();
      expect(JSON.stringify(findMany.mock.calls[0][0].where)).toBe(JSON.stringify(whereDeSiempreCadaHora()));
    });

    it('con detecciones viejas sin foto no borra nada que no borrara antes', async () => {
      const { servicio, deleteMany, quedan } = montar([
        fila(1, { occurredAt: hace(20) }),
        fila(2, { eventType: 'fielddetection', occurredAt: hace(60) }),
        fila(3, { eventType: 'AccessControllerEvent', occurredAt: hace(60) }),
      ]);
      await expect(servicio.purgeOldEvents()).resolves.toEqual({ deleted: 0, photos: 0 });
      expect(deleteMany).not.toHaveBeenCalled();
      expect(quedan()).toEqual([1, 2, 3]);
    });
  });

  describe('encendida con 14 días', () => {
    beforeEach(() => {
      process.env.INTEGRA_DETECCION_DIAS = '14';
    });

    it('la poda nocturna agrega UNA rama al where y no cambia las dos de siempre', async () => {
      const { servicio, findMany } = montar([]);
      await servicio.purgeOldEvents();
      const where = findMany.mock.calls[0][0].where as { OR: unknown[] };
      const base = whereDeSiempreNocturna();

      expect(where.OR).toHaveLength(3);
      expect(JSON.stringify(where.OR.slice(0, 2))).toBe(JSON.stringify(base.OR));
      expect(JSON.stringify(where.OR[2])).toBe(
        JSON.stringify({
          eventType: { in: ['facedetection', 'fielddetection'] },
          photoPath: null,
          personId: null,
          occurredAt: { lt: hace(14) },
        }),
      );
    });

    it('la poda de cada hora NO la lleva: sigue siendo solo de ruido', async () => {
      const { servicio, findMany } = montar([]);
      await servicio.purgeNoiseHourly();
      expect(JSON.stringify(findMany.mock.calls[0][0].where)).toBe(JSON.stringify(whereDeSiempreCadaHora()));
    });

    it('borra la detección vieja sin foto ni persona, y solo esa', async () => {
      const filas = [
        fila(1, {}), // rostro, 20 días, sin foto ni persona: se va
        fila(2, { eventType: 'fielddetection', occurredAt: hace(30) }), // campo, 30 días: se va
        fila(3, { photoPath: '/uploads/integra/1/2026-11-10/a.jpg' }), // con foto: se queda
        fila(4, { personId: '1042' }), // con persona: se queda
        fila(5, { eventType: 'AccessControllerEvent' }), // un acceso nunca entra
        fila(6, { occurredAt: hace(5) }), // reciente: se queda
        fila(7, { occurredAt: hace(14) }), // justo en el límite (no es menor): se queda
        fila(8, { eventType: 'linedetection' }), // otro tipo: no entra por esta rama
        fila(9, { eventType: 'heartBeat', occurredAt: hace(0) }), // ruido: se va como siempre
      ];
      const { servicio, deleteMany, quedan } = montar(filas);

      await expect(servicio.purgeOldEvents()).resolves.toEqual({ deleted: 3, photos: 0 });
      expect(deleteMany).toHaveBeenCalledTimes(1);
      expect(quedan()).toEqual([3, 4, 5, 6, 7, 8]);
    });

    it('las filas con foto o con persona no entran por la rama nueva, ni vistas de una en una', async () => {
      const { servicio, findMany } = montar([
        fila(1, { photoPath: '/uploads/integra/1/x.jpg' }),
        fila(2, { personId: '7' }),
        fila(3, { photoPath: '/uploads/integra/1/y.jpg', personId: '7' }),
      ]);
      await servicio.purgeOldEvents();
      const seleccionadas = await findMany.mock.results[0].value;
      expect(seleccionadas).toEqual([]);
    });

    it('un AccessControllerEvent viejo sin foto ni persona no entra por la rama nueva', async () => {
      const { servicio, quedan } = montar([fila(1, { eventType: 'AccessControllerEvent', occurredAt: hace(80) })]);
      await servicio.purgeOldEvents();
      expect(quedan()).toEqual([1]);
    });

    it('volver a ponerla en 0 deja la consulta como antes, sin tocar código', async () => {
      process.env.INTEGRA_DETECCION_DIAS = '0';
      const { servicio, findMany } = montar([]);
      await servicio.purgeOldEvents();
      expect(JSON.stringify(findMany.mock.calls[0][0].where)).toBe(JSON.stringify(whereDeSiempreNocturna()));
    });
  });
});
