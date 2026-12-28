import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { MeController } from './me.controller.js';
import { MyActivitiesService } from './my-activities.service.js';
import {
  ANTERIORES_DIAS_MAXIMOS,
  ANTERIORES_LIMITE_MAXIMO,
  ANTERIORES_SALTO_MAXIMO,
  anterioresEnRango,
  leerRangoAnteriores,
  pideAnteriores,
} from './anteriores-rango.js';

/**
 * «Mis anteriores»: GET /me/activities?from=&to=&page=&limit=. Lo que la persona ya cerró, por rango (días de la
 * empresa), paginado hasta 100. Sin `from` ni `to` la ruta no cambia.
 */
const AHORA = new Date('2026-12-20T15:00:00Z'); // 09:00 en México, sábado 20
const TECNICO = { id: 13, email: 'soporte@nexara.com.mx' };
const CEO = { id: 1, email: 'gerencia@nexara.com.mx' };

describe('leerRangoAnteriores', () => {
  it('con from y to: los usa y arma el rango por días de la empresa', () => {
    const r = leerRangoAnteriores({ from: '2026-12-01', to: '2026-12-15', page: '2', limit: '30' }, AHORA);
    expect(r).toMatchObject({ from: '2026-12-01', to: '2026-12-15', page: 2, limit: 30 });
    // 1 dic 00:00 México (UTC−6) y 15 dic 23:59:59.999 México.
    expect(r.desde.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(r.hasta.toISOString()).toBe('2026-12-16T05:59:59.999Z');
  });

  it('solo from: termina hoy (día de la empresa); solo to: empieza 29 días antes', () => {
    expect(leerRangoAnteriores({ from: '2026-12-10' }, AHORA)).toMatchObject({ from: '2026-12-10', to: '2026-12-20' });
    expect(leerRangoAnteriores({ to: '2026-12-31' }, AHORA)).toMatchObject({ from: '2026-12-02', to: '2026-12-31' });
  });

  it('el «hoy» es el de México: a las 22:00 de México (04:00 UTC del día siguiente) sigue siendo el mismo día', () => {
    const tarde = new Date('2026-12-21T04:00:00Z');
    expect(leerRangoAnteriores({ from: '2026-12-01' }, tarde).to).toBe('2026-12-20');
  });

  it('por omisión: página 1 y 20 por página; el límite se recorta a 100', () => {
    expect(leerRangoAnteriores({ from: '2026-12-01' }, AHORA)).toMatchObject({ page: 1, limit: 20 });
    expect(leerRangoAnteriores({ from: '2026-12-01', limit: '500' }, AHORA).limit).toBe(ANTERIORES_LIMITE_MAXIMO);
    expect(leerRangoAnteriores({ from: '2026-12-01', limit: '100' }, AHORA).limit).toBe(100);
  });

  it.each([
    ['from con otro formato', { from: '01/12/2026' }],
    ['from que no existe', { from: '2026-02-30' }],
    ['to que no existe', { from: '2026-12-01', to: '2026-13-01' }],
    ['from después de to', { from: '2026-12-10', to: '2026-12-01' }],
    ['rango de más de un año', { from: '2025-01-01', to: '2026-12-20' }],
    ['page cero', { from: '2026-12-01', page: '0' }],
    ['page con letras', { from: '2026-12-01', page: 'abc' }],
    ['limit cero', { from: '2026-12-01', limit: '0' }],
    ['limit con decimales', { from: '2026-12-01', limit: '2.5' }],
    ['una página que salta más de 10,000', { from: '2026-12-01', page: '102', limit: '100' }],
    ['una página absurda', { from: '2026-12-01', page: '99999999999999' }],
    ['una página que no cabe ni como número', { from: '2026-12-01', page: '9'.repeat(400) }],
  ])('%s: 400 con el motivo, no una lista vacía', (_n, q) => {
    expect(() => leerRangoAnteriores(q, AHORA)).toThrow(BadRequestException);
  });

  it('el salto máximo de la lista es 10,000: la página que llega justo ahí sí; la siguiente no', () => {
    expect(ANTERIORES_SALTO_MAXIMO).toBe(10_000);
    // (101 - 1) * 100 = 10,000 → entra; (102 - 1) * 100 = 10,100 → no.
    expect(leerRangoAnteriores({ from: '2026-12-01', page: '101', limit: '100' }, AHORA)).toMatchObject({ page: 101, limit: 100 });
    expect(() => leerRangoAnteriores({ from: '2026-12-01', page: '102', limit: '100' }, AHORA)).toThrow('demasiado lejos');
    // El tope va por salto, no por número de página: con 20 por página llega mucho más lejos.
    expect(leerRangoAnteriores({ from: '2026-12-01', page: '501' }, AHORA)).toMatchObject({ page: 501, limit: 20 });
    expect(() => leerRangoAnteriores({ from: '2026-12-01', page: '502' }, AHORA)).toThrow(BadRequestException);
  });

  it('exactamente 366 días sí; 367 no', () => {
    expect(() => leerRangoAnteriores({ from: '2025-12-20', to: '2026-12-20' }, AHORA)).not.toThrow();
    const dias = Math.round((Date.parse('2026-12-20') - Date.parse('2025-12-20')) / 86_400_000) + 1;
    expect(dias).toBeLessThanOrEqual(ANTERIORES_DIAS_MAXIMOS);
    expect(() => leerRangoAnteriores({ from: '2025-12-19', to: '2026-12-20' }, AHORA)).toThrow(BadRequestException);
  });

  it('pideAnteriores: solo si trae from o to con algo', () => {
    expect(pideAnteriores({})).toBe(false);
    expect(pideAnteriores({ from: '', to: undefined })).toBe(false);
    expect(pideAnteriores({ from: '2026-12-01' })).toBe(true);
    expect(pideAnteriores({ to: '2026-12-01' })).toBe(true);
  });
});

describe('anterioresEnRango (el filtro que va a la base)', () => {
  it('pide solo lo cerrado, sin borradas, cuyo día de cierre cae en el rango', () => {
    const desde = new Date('2026-12-01T06:00:00Z');
    const hasta = new Date('2026-12-16T05:59:59.999Z');
    const where = anterioresEnRango(desde, hasta) as { deletedAt: null; AND: Array<{ OR: unknown[] }> };
    expect(where.deletedAt).toBeNull();
    const [cerrada, cierre] = where.AND;
    const palabras = (cerrada!.OR as Array<{ estatus: { contains: string } }>).map((c) => c.estatus.contains);
    expect(palabras).toEqual(expect.arrayContaining(['finalizada', 'completada', 'cancelada', 'no cumplida', 'cumplid']));
    expect(cierre!.OR).toEqual([
      { fechaFinalizacion: { gte: desde, lte: hasta } },
      { fechaFinalizacion: null, fechaInicio: { gte: desde, lte: hasta } },
      { fechaFinalizacion: null, fechaInicio: null, fechaAsignacion: { gte: desde, lte: hasta } },
    ]);
  });
});

function actividad(id: number, over: Record<string, unknown> = {}) {
  return {
    id,
    anNumber: `AN-${id}`,
    titulo: `Actividad ${id}`,
    descripcion: null,
    estatus: 'Finalizada',
    prioridad: 'MEDIA',
    coreKind: 'tarea',
    ticketTypeCustom: null,
    assignmentCharge: 'ejecucion',
    fechaInicio: null,
    fechaMaxima: null,
    fechaAsignacion: new Date('2026-11-20T15:00:00Z'),
    fechaFinalizacion: new Date('2026-12-05T20:00:00Z'),
    periodoInicio: null,
    periodoFin: null,
    tiempoEstimadoMin: null,
    tiempoMaximoMin: null,
    creadoPorId: 8,
    creador: { id: 8, nombre: 'David' },
    project: null,
    client: null,
    activityEvidences: [],
    scheduleChanges: [],
    assignees: [],
    ...over,
  };
}

function fila(a: ReturnType<typeof actividad>) {
  return {
    rol: 'LEAD',
    asignadoAt: a.fechaAsignacion,
    indicaciones: null,
    ordenEjecucion: null,
    ordenJustificacion: null,
    ordenActualizadoAt: null,
    aceptadaAt: null,
    rechazadaAt: null,
    motivoRechazo: null,
    inicioRealAt: null,
    finRealAt: null,
    horasPlan: null,
    saltoPrioridad: false,
    asignadoPor: { id: 8, nombre: 'David' },
    activity: a,
  };
}

function armar(filas: unknown[], total = filas.length) {
  const prisma = {
    activityAssignee: {
      findMany: jest.fn().mockResolvedValue(filas),
      count: jest.fn().mockResolvedValue(total),
    },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = new MyActivitiesService(prisma as any, {} as any, {} as any, {} as any, {} as any, {} as any);
  return { service, prisma };
}

describe('MyActivitiesService.listAnteriores', () => {
  const rango = leerRangoAnteriores({ from: '2026-12-01', to: '2026-12-15', page: '2', limit: '10' }, AHORA);

  it('pide a la base solo lo de esta persona y su empresa, con salto y tope de la página', async () => {
    const { service, prisma } = armar([fila(actividad(1))], 25);
    await service.listAnteriores(TECNICO, 1, rango);

    const q = prisma.activityAssignee.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ userId: TECNICO.id, retiradoAt: null, companyId: 1 });
    expect(q.where.activity.deletedAt).toBeNull();
    expect(q.skip).toBe(10);
    expect(q.take).toBe(10);
    // El total sale de la misma condición, para que las páginas cuadren con lo que se cuenta.
    expect(prisma.activityAssignee.count).toHaveBeenCalledWith({ where: q.where });
    // Nunca se piden las «huérfanas» ni nada por fuera de lo asignado.
    expect(prisma.activity.findMany).not.toHaveBeenCalled();
  });

  it('responde la misma fila de siempre dentro de `anteriores`, con el total y las páginas', async () => {
    const { service } = armar([fila(actividad(1)), fila(actividad(2))], 25);
    const res = await service.listAnteriores(TECNICO, 1, rango);

    expect(res.anteriores).toMatchObject({ from: '2026-12-01', to: '2026-12-15', page: 2, limit: 10, total: 25, totalPages: 3 });
    expect(res.anteriores!.data.map((a) => a.id)).toEqual([1, 2]);
    expect(res.anteriores!.data[0]).toEqual(
      expect.objectContaining({ titulo: 'Actividad 1', estatus: 'Finalizada', rol: 'LEAD', autoAsignada: false }),
    );
    // La cola de hoy va vacía: no se mezcla con lo anterior.
    expect([res.open, res.seguimiento, res.doneToday, res.noCumplidas]).toEqual([[], [], [], []]);
    expect(res.canSelfAssign).toBe(true);
  });

  it('sin resultados: una página vacía con total 0 y una sola página (no 0)', async () => {
    const { service } = armar([], 0);
    const res = await service.listAnteriores(TECNICO, 1, rango);
    expect(res.anteriores).toMatchObject({ total: 0, totalPages: 1, data: [] });
  });

  it('la misma forma que la cola de hoy: cada fila trae los mismos campos que `open`', async () => {
    const a = actividad(7, { estatus: 'Pendiente', fechaFinalizacion: null });
    const { service } = armar([fila(a)]);
    const hoy = await service.list(TECNICO, 1);
    const { service: otro } = armar([fila(actividad(7))]);
    const ant = await otro.listAnteriores(TECNICO, 1, rango);
    expect(Object.keys(ant.anteriores!.data[0]!).sort()).toEqual(Object.keys(hoy.open[0]!).sort());
  });

  it('el CEO no tiene «Mis actividades»: 403, también en anteriores', async () => {
    const { service, prisma } = armar([]);
    await expect(service.listAnteriores(CEO, 1, rango)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.activityAssignee.findMany).not.toHaveBeenCalled();
  });
});

describe('GET /me/activities: con o sin rango', () => {
  function controlador() {
    const myActivities = {
      list: jest.fn().mockResolvedValue({ open: [] }),
      listAnteriores: jest.fn().mockResolvedValue({ anteriores: {} }),
    };
    const ctrl = new MeController(
      {} as never, {} as never, myActivities as never, {} as never, {} as never, {} as never,
      {} as never, {} as never, {} as never, {} as never, {} as never, {} as never,
    );
    return { ctrl, myActivities };
  }
  const user = { id: 13, email: 'soporte@nexara.com.mx' };

  it('sin from ni to: la cola de siempre, intacta (y sin tocar «anteriores»)', () => {
    const { ctrl, myActivities } = controlador();
    ctrl.activities(user, 1);
    ctrl.activities(user, 1, undefined, undefined, '3', '50');
    expect(myActivities.list).toHaveBeenCalledTimes(2);
    expect(myActivities.list).toHaveBeenCalledWith({ id: 13, email: 'soporte@nexara.com.mx' }, 1);
    expect(myActivities.listAnteriores).not.toHaveBeenCalled();
  });

  it('con from o to: «mis anteriores», con el rango ya validado', () => {
    const { ctrl, myActivities } = controlador();
    ctrl.activities(user, 1, '2026-12-01', '2026-12-15', '2', '25');
    expect(myActivities.listAnteriores).toHaveBeenCalledWith(
      { id: 13, email: 'soporte@nexara.com.mx' },
      1,
      expect.objectContaining({ from: '2026-12-01', to: '2026-12-15', page: 2, limit: 25 }),
    );
    expect(myActivities.list).not.toHaveBeenCalled();
  });

  it('un rango inválido es 400 y no llega al servicio', () => {
    const { ctrl, myActivities } = controlador();
    expect(() => ctrl.activities(user, 1, '2026-12-15', '2026-12-01')).toThrow(BadRequestException);
    expect(myActivities.listAnteriores).not.toHaveBeenCalled();
  });

  it('un cliente o una sucursal no entra, con rango o sin él', () => {
    const { ctrl } = controlador();
    expect(() => ctrl.activities({ id: 5, isClient: true }, 1, '2026-12-01')).toThrow(UnauthorizedException);
    expect(() => ctrl.activities({ id: 5, isBranchUser: true }, 1)).toThrow(UnauthorizedException);
  });
});
