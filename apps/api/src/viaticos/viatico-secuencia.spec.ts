import 'reflect-metadata';
import { destinoDeFila } from './panel-gastos.service.js';
import { ViaticosController } from './viaticos.controller.js';
import { ViaticosService } from './viaticos.service.js';

/** 24-12-2026: pedir → autorizar → depositar → comprobar. Se pedía el ticket antes de tener el dinero, y quien firma no veía todo. */
const servicio = (prisma: any) =>
  new ViaticosService(prisma, {} as any, { subscribe: jest.fn(), publishEntityLifecycle: jest.fn() } as any, {} as any, { log: jest.fn(async () => undefined) } as any);
const donde = (s: ViaticosService, quien: object) => (s as any).buildListWhere({ id: 5, departmentId: 2, permissions: ['viatics.manage'], ...quien }, 7);

describe('pedir un viático', () => {
  it('no exige el ticket: todavía no se gasta', async () => {
    const create = jest.fn(async ({ data }: any) => ({ id: 1, ...data }));
    const s = servicio({ viatico: { create } });
    const c = new (ViaticosController as any)(s);
    await c.create({ id: 5, permissions: ['viatics.create'], roleKey: 'ing_campo' }, 7, { destino: 'OPERATIVO', categoria: 'COMBUSTIBLE', montoSolicitado: 500, motivo: 'Gasolina' });
    expect(create.mock.calls[0]![0].data).toMatchObject({ usuarioId: 5, destino: 'OPERATIVO', ticketEvidenciaUrl: null, estatus: 'Pendiente' });
  });

  it('la asignación en grupo lleva el destino que eligió la gestora', async () => {
    const assignLote = jest.fn();
    const c = new (ViaticosController as any)({ assignLote });
    await c.assignLote({ id: 5 }, 7, { usuarioIds: [1, 2], categoria: 'ALIMENTACION', montoPorPersona: 500, motivo: 'Comidas', destino: 'SERVICIO', servicioClienteId: 4, foraneo: true });
    expect(assignLote.mock.calls[0]![0]).toMatchObject({ destino: 'SERVICIO', servicioClienteId: 4, foraneo: true });
  });

  it('se corrige aunque se cargue a un servicio u operativo, sin actividad ni proyecto comercial', async () => {
    const actual = { id: 1, companyId: 7, estatus: 'Pendiente', destino: 'OPERATIVO', categoria: 'COMBUSTIBLE', actividadId: null, projectId: null, montoSolicitado: 500 };
    const update = jest.fn(async ({ data }: any) => ({ ...actual, ...data }));
    const s = servicio({ viatico: { findFirst: jest.fn(async () => actual), update }, viaticoReparto: { findMany: jest.fn(async () => []) } });
    await s.update(1, { motivo: 'Gasolina de dos días' }, 7, 5);
    await s.update(1, { destino: 'SERVICIO', servicioClienteId: 4 }, 7, 5);
    expect(update.mock.calls[1]![0].data).toMatchObject({ destino: 'SERVICIO', servicioClienteId: 4, proyectoId: null });
  });
});

describe('quién ve qué en la lista', () => {
  const s = servicio({});
  it('la gestora ve los de todas las áreas, porque los paga todos', () => {
    expect(donde(s, { roleKey: 'coord_admin' })).not.toHaveProperty('User');
  });
  it('el project manager ve lo pendiente de cualquier área, porque lo firma', () => {
    const w = donde(s, { roleKey: 'coord_operaciones' });
    expect(w.OR).toEqual(expect.arrayContaining([{ estatus: 'Pendiente' }, { usuarioId: 5 }]));
    expect(w).toMatchObject({ companyId: 7, deletedAt: null });
  });
  it('los demás mandos siguen viendo solo su área, y el personal solo lo suyo', () => {
    expect(donde(s, { roleKey: 'rh' })).toHaveProperty('User');
    expect(donde(s, { roleKey: 'ing_campo', permissions: ['viatics.create'] })).toMatchObject({ usuarioId: 5 });
  });
});

describe('la lista completa', () => {
  const fila = (id: number) => ({ id, companyId: 7, usuarioId: 5, estatus: 'Rechazado', montoSolicitado: 1, categoria: 'OTROS', tickets: [], servicioCliente: { nombre: 'Tekserve' }, destino: 'SERVICIO' });
  it('además de los 200 recientes trae los viejos que siguen abiertos', async () => {
    const findMany = jest.fn()
      .mockResolvedValueOnce(Array.from({ length: 200 }, (_, i) => fila(i + 100)))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([fila(3)]);
    const r = (await servicio({ viatico: { findMany } }).findAll({ id: 1, isSuperAdmin: true }, undefined, 7)) as any[];
    expect(r).toHaveLength(201);
    expect(r[200]).toMatchObject({ id: 3, cargo: { destino: 'SERVICIO', nombre: 'Tekserve' } });
  });
  it('un servicio sin cliente guardado dice «Servicio»', () => {
    expect(destinoDeFila({ destino: 'SERVICIO' }).nombre).toBe('Servicio');
  });
});
