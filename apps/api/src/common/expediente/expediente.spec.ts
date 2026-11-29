import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { CLAVES_TIPO, TIPOS_REGISTRO, normalizarTipo, permiteEscrituraAutomatica, rutaDeRegistro } from '../registros/tipos-registro';
import { diffSeguido, leerFilaExpediente, valorAnterior, valorSeguido } from './expediente';
import { ACCION_EXPEDIENTE, ExpedienteService } from './expediente.service';

describe('catálogo de tipos de registro', () => {
  it('cualquier forma de escribirlo da la misma clave', () => {
    for (const forma of ['Activity', 'ACTIVITY', 'activity', 'actividades', ' Actividad ']) expect(normalizarTipo(forma)).toBe('Activity');
    for (const forma of ['Cotizacion', 'COTIZACION', 'cotización', 'cotizaciones']) expect(normalizarTipo(forma)).toBe('Cotizacion');
    expect(normalizarTipo('project')).toBe('OperationalProject');
    expect(normalizarTipo('cosa-rara')).toBeNull();
    expect(normalizarTipo(7)).toBeNull();
  });

  it('cada tipo tiene etiqueta, campos seguidos y ninguno sigue datos sensibles', () => {
    for (const clave of CLAVES_TIPO) {
      const t = TIPOS_REGISTRO[clave];
      expect(t.clave).toBe(clave);
      expect(t.etiqueta.length).toBeGreaterThan(2);
      expect(t.camposSeguidos.length).toBeGreaterThan(0);
      expect(t.camposSeguidos.filter((c) => /pass|token|secret|hash|clabe|curp|nss/i.test(c))).toEqual([]);
    }
  });

  it('lista roja: dinero, nómina y personas no admiten escritura automática; lo desconocido tampoco', () => {
    expect(permiteEscrituraAutomatica('activity')).toBe(true);
    expect(permiteEscrituraAutomatica('cotizacion')).toBe(true);
    for (const rojo of ['Viatico', 'gastos', 'EmployeePayment', 'user', 'inventado']) expect(permiteEscrituraAutomatica(rojo)).toBe(false);
    expect(rutaDeRegistro('actividades', 407)).toBe('/erp/actividades/407');
    expect(rutaDeRegistro('EmployeePayment', 1)).toBeNull();
  });
});

describe('expediente · piezas puras', () => {
  it('solo guarda los campos seguidos que cambiaron y que vienen en los dos lados', () => {
    const antes = { estatus: 'Pendiente', responsableId: 3, titulo: 'Instalar', fechaMaxima: new Date('2026-12-01T05:59:59Z'), notasInternas: 'a' };
    const despues = { estatus: 'En Proceso', responsableId: 3, titulo: 'Instalar', fechaMaxima: new Date('2026-12-02T05:59:59Z'), notasInternas: 'b', prioridad: 'ALTA' };
    expect(diffSeguido('ACTIVITY', antes, despues)).toEqual({
      estatus: { antes: 'Pendiente', despues: 'En Proceso' },
      fechaMaxima: { antes: '2026-12-01T05:59:59.000Z', despues: '2026-12-02T05:59:59.000Z' },
    });
    expect(diffSeguido('Activity', antes, { ...antes })).toBeNull();
    expect(diffSeguido('inventado', antes, despues)).toBeNull();
    expect(diffSeguido('Activity', null, despues)).toBeNull();
  });

  it('valores: fechas a ISO, textos largos recortados, decimales por su texto', () => {
    expect(valorSeguido(undefined)).toBeNull();
    expect(valorSeguido('x'.repeat(400))).toHaveLength(301);
    expect(valorSeguido({ toFixed: () => '', toString: () => '1500.50' })).toBe('1500.50');
    expect(valorSeguido(new Date('nope'))).toBeNull();
    expect(valorSeguido({ a: 1 })).toBe('{"a":1}');
  });

  it('lee filas v1, ignora lo demás y sabe el valor anterior de un campo', () => {
    const fila = (id: number, changes: unknown) => ({ id, createdAt: new Date('2026-11-28T18:00:00Z'), entityType: 'Activity', entityId: 407, changes, user: { id: 3, nombre: 'Ana' } });
    const buenas = [
      leerFilaExpediente(fila(2, { v: 1, clase: 'cambio', origen: 'app', campos: { estatus: { antes: 'En Proceso', despues: 'Por Validar' } } })),
      leerFilaExpediente(fila(1, { v: 1, clase: 'cambio', origen: 'raro', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' }, responsableId: { antes: 3, despues: 5 } } })),
    ];
    expect(buenas[0]).toMatchObject({ tipo: 'Activity', registroId: 407, origen: 'app', autor: { nombre: 'Ana' }, campos: [{ campo: 'estatus', antes: 'En Proceso', despues: 'Por Validar' }] });
    expect(buenas[1]!.origen).toBe('sistema');
    expect(leerFilaExpediente(fila(3, { data: { estatus: 'x' } }))).toBeNull();
    expect(leerFilaExpediente(fila(4, null))).toBeNull();
    expect(valorAnterior(buenas as never, 'estatus')).toBe('En Proceso');
    expect(valorAnterior(buenas as never, 'responsableId')).toBe(3);
    expect(valorAnterior(buenas as never, 'titulo')).toBeUndefined();
  });
});

describe('ExpedienteService', () => {
  const armar = (modo: string | null) => {
    const create = jest.fn(async () => ({}));
    const findMany = jest.fn(async () => [] as unknown[]);
    const prisma = { systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) }, auditLog: { create, findMany } };
    return { svc: new ExpedienteService(prisma as never), create, findMany };
  };
  const cambio = { tipo: 'actividades', registroId: 407, companyId: 1, autorId: 3, antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } };
  const previo = process.env.EXPEDIENTE;
  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env.EXPEDIENTE;
  });
  afterAll(() => {
    if (previo === undefined) delete process.env.EXPEDIENTE;
    else process.env.EXPEDIENTE = previo;
  });

  it('guarda una fila con el tipo canónico, la empresa, el autor y solo lo que cambió', async () => {
    const { svc, create } = armar(null);
    expect(await svc.registrar({ ...cambio, origen: 'app' })).toBe(1);
    expect((create.mock.calls[0] as any)[0].data).toEqual({
      entityType: 'Activity', entityId: 407, action: ACCION_EXPEDIENTE, source: 'expediente', companyId: 1, userId: 3,
      changes: { v: 1, clase: 'cambio', origen: 'app', campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } } },
    });
  });

  it('sin cambio seguido, tipo desconocido, apagado u observar: no guarda', async () => {
    const a = armar(null);
    expect(await a.svc.registrar({ ...cambio, despues: { estatus: 'Pendiente' } })).toBe(0);
    expect(await a.svc.registrar({ ...cambio, tipo: 'inventado' })).toBe(0);
    expect(await a.svc.registrar({ ...cambio, registroId: 0 })).toBe(0);
    expect(a.create).not.toHaveBeenCalled();
    for (const modo of ['apagado', 'observar']) {
      reiniciarCachePiloto();
      const b = armar(modo);
      expect(await b.svc.registrar(cambio)).toBe(0);
      expect(b.create).not.toHaveBeenCalled();
    }
    process.env.EXPEDIENTE = '0';
    reiniciarCachePiloto();
    const c = armar(null);
    expect(await c.svc.registrar(cambio)).toBe(0);
  });

  it('nunca lanza aunque la base falle, y un comentario necesita texto', async () => {
    const { svc, create } = armar(null);
    create.mockRejectedValueOnce(new Error('base caída'));
    await expect(svc.registrar(cambio)).resolves.toBe(0);
    expect(await svc.registrar({ tipo: 'Activity', registroId: 407, companyId: 1, clase: 'comentario', nota: '  ' })).toBe(0);
    expect(await svc.registrar({ tipo: 'Activity', registroId: 407, companyId: 1, clase: 'sistema', nota: 'La regla R7 la reasignó', origen: 'regla', motor: 'R7' })).toBe(1);
    expect((create.mock.calls.at(-1) as any)[0].data.changes).toMatchObject({ clase: 'sistema', origen: 'regla', motor: 'R7', nota: 'La regla R7 la reasignó' });
  });

  it('el historial pide solo filas del expediente, de ese registro y de esa empresa', async () => {
    const { svc, findMany } = armar(null);
    findMany.mockResolvedValueOnce([
      { id: 9, createdAt: new Date(), entityType: 'Activity', entityId: 407, changes: { v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'a', despues: 'b' } } }, user: null },
      { id: 8, createdAt: new Date(), entityType: 'Activity', entityId: 407, changes: { basura: true }, user: null },
    ]);
    const r = await svc.historial('ACTIVITY', 407, 1);
    expect(r.entradas).toHaveLength(1);
    expect((findMany.mock.calls[0] as any)[0].where).toEqual({ entityType: 'Activity', entityId: 407, action: 'EXP', companyId: 1 });
    await expect(svc.historial('inventado', 1, 1)).rejects.toThrow('no tiene expediente');
  });
});
