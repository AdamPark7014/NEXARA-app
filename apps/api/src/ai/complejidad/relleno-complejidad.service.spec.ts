import { ConflictException, ForbiddenException } from '@nestjs/common';
import { reiniciarCachePiloto } from '../../common/piloto/interruptor-piloto';
import { PROCESO_RELLENO, RellenoComplejidadService } from './relleno-complejidad.service';

type Fila = { id: number; companyId: number; anNumber: string; titulo: string; complejidadSugerida: string | null; complejidad: string | null };

function armar(modo: string | null, filas: Fila[], sugerir?: jest.Mock) {
  const coincide = (f: Fila, where: any) =>
    f.companyId === where.companyId &&
    f.complejidadSugerida === null &&
    (typeof where.id === 'number' ? f.id === where.id : f.id >= where.id.gte && (where.id.lte == null || f.id <= where.id.lte));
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
});
