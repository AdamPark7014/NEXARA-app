import { ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { reiniciarCachePiloto } from '../../common/piloto/interruptor-piloto';
import { ID_MAXIMO_INT4, PROCESO_RELLENO, RellenoComplejidadDto, RellenoComplejidadService } from './relleno-complejidad.service';

type Fila = { id: number; companyId: number; anNumber: string; titulo: string; complejidadSugerida: string | null; complejidad: string | null };

function armar(modo: string | null, filas: Fila[], sugerir?: jest.Mock) {
  const coincide = (f: Fila, where: any) =>
    f.companyId === where.companyId &&
    f.complejidadSugerida === null &&
    (typeof where.id === 'number'
      ? f.id === where.id
      : f.id >= where.id.gte && (where.id.gt == null || f.id > where.id.gt) && (where.id.lte == null || f.id <= where.id.lte));
  const prisma = {
    systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) },
    activity: {
      findMany: jest.fn(async ({ where, take }: any) =>
        filas.filter((f) => coincide(f, where)).slice(0, take).map((f) => ({ ...f, indicaciones: null, coreKind: 'tarea', ticketType: null, ticketTypeCustom: 'Instalación' }))),
      count: jest.fn(async ({ where }: any) => filas.filter((f) => coincide(f, where)).length),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const tocadas = filas.filter((f) => coincide(f, where));
        tocadas.forEach((f) => Object.assign(f, data));
        return { count: tocadas.length };
      }),
    },
  };
  const complejidad = {
    sugerir: sugerir ?? jest.fn(async () => ({ sugerencia: { complejidad: 'ALTA', motivo: '', cantidad: null, destino: null }, disponible: true })),
  };
  const svc = new RellenoComplejidadService(prisma as never, complejidad as never);
  svc.pausaMs = 0;
  return { svc, prisma, complejidad };
}

const fila = (id: number, extra: Partial<Fila> = {}): Fila => ({
  id, companyId: 1, anNumber: `AN-0${id}`, titulo: 'Instalar cámara en bodega', complejidadSugerida: null, complejidad: 'MEDIA', ...extra,
});

describe('relleno de la complejidad sugerida', () => {
  beforeEach(() => reiniciarCachePiloto());

  it('sin fila queda en observar: cuenta, no llama a la IA ni escribe aunque pidan aplicar', async () => {
    const { svc, prisma, complejidad } = armar(null, [fila(713), fila(714)]);
    const r = await svc.correr(1, { desdeId: 713, aplicar: true });
    expect(r).toMatchObject({ modo: 'observar', aplicado: false, candidatas: 2, sugeridas: 0, quedan: 2 });
    expect(complejidad.sugerir).not.toHaveBeenCalled();
    expect(prisma.activity.updateMany).not.toHaveBeenCalled();
  });

  it('activo sin `aplicar` tampoco escribe; apagado responde 403', async () => {
    const activo = armar('activo', [fila(713)]);
    expect((await activo.svc.correr(1, { desdeId: 713 })).aplicado).toBe(false);
    expect(activo.prisma.activity.updateMany).not.toHaveBeenCalled();
    reiniciarCachePiloto();
    await expect(armar('apagado', [fila(713)]).svc.correr(1, { desdeId: 713, aplicar: true })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('activo y aplicar: escribe UNA sola columna, solo donde está vacía y de la empresa', async () => {
    const filas = [fila(713), fila(714, { complejidadSugerida: 'BAJA' }), fila(715, { companyId: 2 }), fila(716, { titulo: 'x' })];
    const { svc, prisma, complejidad } = armar('activo', filas);
    const r = await svc.correr(1, { desdeId: 713, hastaId: 840, aplicar: true });
    expect(r).toMatchObject({ aplicado: true, candidatas: 2, revisadas: 2, sugeridas: 1, saltadas: 1, quedan: 1, porNivel: { ALTA: 1 } });
    expect(r.actividades).toEqual([{ id: 713, anNumber: 'AN-0713', nivel: 'ALTA' }]);
    expect(JSON.stringify(r)).not.toContain('Instalar');
    for (const [args] of prisma.activity.updateMany.mock.calls as any[]) {
      expect(Object.keys(args.data)).toEqual(['complejidadSugerida']);
      expect(args.where).toMatchObject({ companyId: 1, complejidadSugerida: null });
    }
    // No tocó lo que una persona puso, ni la otra empresa, ni la complejidad real.
    expect(filas.map((f) => [f.complejidadSugerida, f.complejidad])).toEqual([['ALTA', 'MEDIA'], ['BAJA', 'MEDIA'], [null, 'MEDIA'], [null, 'MEDIA']]);
    expect(complejidad.sugerir.mock.calls[0][2]).toEqual({ proceso: PROCESO_RELLENO });
    expect(complejidad.sugerir.mock.calls[0][1]).toMatchObject({ coreKind: 'tarea', tipo: 'Instalación' });
  });

  it('se detiene en cuanto la IA no está, y si otra vía ya la llenó la cuenta como saltada', async () => {
    const sugerir = jest
      .fn()
      .mockResolvedValueOnce({ sugerencia: { complejidad: 'BAJA' }, disponible: true })
      .mockResolvedValueOnce({ sugerencia: null, disponible: false, motivo: 'ia_no_disponible' });
    const caida = armar('activo', [fila(713), fila(714), fila(715)], sugerir);
    expect(await caida.svc.correr(1, { desdeId: 713, aplicar: true })).toMatchObject({ revisadas: 1, sugeridas: 1, detenida: 'ia_no_disponible', quedan: 2 });
    expect(sugerir).toHaveBeenCalledTimes(2);

    reiniciarCachePiloto();
    const carrera = armar('activo', [fila(713)]);
    carrera.prisma.activity.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await carrera.svc.correr(1, { desdeId: 713, aplicar: true })).toMatchObject({ sugeridas: 0, saltadas: 1 });
  });

  it('respeta el límite (tope 40), es idempotente y no deja correr dos a la vez', async () => {
    const filas = Array.from({ length: 60 }, (_, i) => fila(713 + i));
    const { svc, prisma } = armar('activo', filas);
    const r1 = await svc.correr(1, { desdeId: 713, limite: 999, aplicar: true });
    expect(r1).toMatchObject({ candidatas: 40, sugeridas: 40, quedan: 20 });
    expect(prisma.activity.findMany.mock.calls[0][0].take).toBe(40);
    expect(await svc.correr(1, { desdeId: 713, aplicar: true })).toMatchObject({ sugeridas: 20, quedan: 0 });
    expect(await svc.correr(1, { desdeId: 713, aplicar: true })).toMatchObject({ candidatas: 0, sugeridas: 0, quedan: 0 });

    reiniciarCachePiloto();
    let soltar!: () => void;
    const lenta = armar('activo', [fila(900)], jest.fn(() => new Promise((res) => { soltar = () => res({ sugerencia: { complejidad: 'ALTA' }, disponible: true }); })));
    const primera = lenta.svc.correr(1, { desdeId: 900, aplicar: true });
    await new Promise((r) => setImmediate(r));
    await expect(lenta.svc.correr(1, { desdeId: 900, aplicar: true })).rejects.toBeInstanceOf(ConflictException);
    soltar();
    expect((await primera).sugeridas).toBe(1);
  });

  describe('cursor (`ultimoId` y `despuesDeId`)', () => {
    it('las que se saltan no se vuelven a elegir al frente: la tanda siguiente sigue donde quedó la anterior', async () => {
      // 713 y 715 tienen título corto (se saltan siempre); 714, 716, 717 y 718 sí se pueden sugerir.
      const filas = [fila(713, { titulo: 'x' }), fila(714), fila(715, { titulo: 'y' }), fila(716), fila(717), fila(718)];
      const { svc, prisma, complejidad } = armar('activo', filas);

      const t1 = await svc.correr(1, { desdeId: 713, limite: 3, aplicar: true });
      expect(t1).toMatchObject({ candidatas: 3, revisadas: 3, sugeridas: 1, saltadas: 2, ultimoId: 715 });
      // Siguen vacías las dos saltadas y las tres que no se alcanzaron: `quedan` las cuenta todas, `porIntentar` solo las de adelante.
      expect(t1).toMatchObject({ quedan: 5, porIntentar: 3 });

      const t2 = await svc.correr(1, { desdeId: 713, limite: 3, despuesDeId: t1.ultimoId!, aplicar: true });
      expect(prisma.activity.findMany.mock.calls[1][0].where.id).toEqual({ gte: 713, gt: 715 });
      expect(t2.actividades.map((a) => a.id)).toEqual([716, 717, 718]);
      expect(t2).toMatchObject({ candidatas: 3, sugeridas: 3, ultimoId: 718, quedan: 2, porIntentar: 0 });
      // Las saltadas del frente (713 y 715) no volvieron a elegirse ni a costar una llamada a la IA.
      expect(complejidad.sugerir).toHaveBeenCalledTimes(4);

      // Sin nada por delante, la tanda no encuentra candidatas: se terminó.
      expect(await svc.correr(1, { desdeId: 713, despuesDeId: 718, aplicar: true })).toMatchObject({
        candidatas: 0, revisadas: 0, ultimoId: null, quedan: 2, porIntentar: 0,
      });
    });

    it('sin cursor las saltadas sí vuelven a quedar al frente (el comportamiento que el cursor evita)', async () => {
      const filas = [fila(713, { titulo: 'x' }), fila(714), fila(715)];
      const { svc, complejidad } = armar('activo', filas);
      const t1 = await svc.correr(1, { desdeId: 713, limite: 2, aplicar: true });
      expect(t1).toMatchObject({ saltadas: 1, sugeridas: 1, ultimoId: 714 });
      const t2 = await svc.correr(1, { desdeId: 713, limite: 2, aplicar: true });
      expect(t2.candidatas).toBe(2); // 713 (otra vez) y 715
      expect(complejidad.sugerir).toHaveBeenCalledTimes(2);
    });

    it('si la IA no está, la actividad donde se paró no entra al cursor y la siguiente tanda la reintenta', async () => {
      const sugerir = jest
        .fn()
        .mockResolvedValueOnce({ sugerencia: { complejidad: 'BAJA' }, disponible: true })
        .mockResolvedValueOnce({ sugerencia: null, disponible: false, motivo: 'ia_no_disponible' })
        .mockResolvedValue({ sugerencia: { complejidad: 'ALTA' }, disponible: true });
      const { svc } = armar('activo', [fila(713), fila(714), fila(715)], sugerir);
      const t1 = await svc.correr(1, { desdeId: 713, aplicar: true });
      expect(t1).toMatchObject({ detenida: 'ia_no_disponible', revisadas: 1, ultimoId: 713, porIntentar: 2 });
      const t2 = await svc.correr(1, { desdeId: 713, despuesDeId: t1.ultimoId!, aplicar: true });
      expect(t2.actividades.map((a) => a.id)).toEqual([714, 715]);

      // Si se para en la primera, no hay nada revisado todavía.
      reiniciarCachePiloto();
      const sinIa = armar('activo', [fila(713)], jest.fn(async () => ({ sugerencia: null, disponible: false })));
      expect(await sinIa.svc.correr(1, { desdeId: 713, aplicar: true })).toMatchObject({ revisadas: 0, ultimoId: null, porIntentar: 1 });
    });

    it('en observar o sin `aplicar` no se revisa nada: `ultimoId` es null y `porIntentar` cuenta lo que hay después del cursor', async () => {
      const { svc } = armar(null, [fila(713), fila(714), fila(715)]);
      expect(await svc.correr(1, { desdeId: 713, aplicar: true })).toMatchObject({ ultimoId: null, quedan: 3, porIntentar: 3 });
      reiniciarCachePiloto();
      const activo = armar('activo', [fila(713), fila(714), fila(715)]);
      expect(await activo.svc.correr(1, { desdeId: 713, despuesDeId: 713 })).toMatchObject({ aplicado: false, candidatas: 2, ultimoId: null, quedan: 3, porIntentar: 2 });
    });

    it('un cursor en el tope del INT4 no revienta la consulta (no se le suma 1)', async () => {
      const { svc, prisma } = armar('activo', [fila(713)]);
      await svc.correr(1, { desdeId: 713, despuesDeId: ID_MAXIMO_INT4 });
      for (const [args] of prisma.activity.findMany.mock.calls as any[]) {
        expect(Object.values(args.where.id).every((v) => (v as number) <= ID_MAXIMO_INT4)).toBe(true);
      }
    });
  });

  describe('validación de ids (el INT4 de la base)', () => {
    const errores = async (cuerpo: object) => (await validate(plainToInstance(RellenoComplejidadDto, cuerpo))).map((e) => e.property);

    it('un id mayor al INT4 es 400 (validación), no un 500 de la base', async () => {
      expect(await errores({ desdeId: 3_000_000_000 })).toEqual(['desdeId']);
      expect(await errores({ desdeId: 713, hastaId: 3_000_000_000 })).toEqual(['hastaId']);
      expect(await errores({ desdeId: 713, despuesDeId: 3_000_000_000 })).toEqual(['despuesDeId']);
      expect(await errores({ desdeId: ID_MAXIMO_INT4 + 1 })).toEqual(['desdeId']);
    });

    it('el tope exacto y los ids de siempre pasan; cero, negativos y decimales no', async () => {
      expect(await errores({ desdeId: ID_MAXIMO_INT4, hastaId: ID_MAXIMO_INT4, despuesDeId: ID_MAXIMO_INT4 })).toEqual([]);
      expect(await errores({ desdeId: 713, hastaId: 840, limite: 40, aplicar: true })).toEqual([]);
      expect(await errores({ desdeId: '713', hastaId: '840' })).toEqual([]); // el cuerpo puede traer números como texto
      expect(await errores({ desdeId: 0 })).toEqual(['desdeId']);
      expect(await errores({ desdeId: 713, despuesDeId: -1 })).toEqual(['despuesDeId']);
      expect(await errores({ desdeId: 7.5 })).toEqual(['desdeId']);
    });
  });
});
