import { almacenQueAlcanza, cantidadesPorRenglon, disponibleEn, enUnaFrase, exigirEnteros, renglones, unidadDe, usoDe } from './material-reglas.js';
import { MaterialService } from './material.service.js';
import { checkUrlAccess } from '../../common/rbac/url-matrix.js';

describe('reglas del material', () => {
  it('suma repetidos y rechaza lo que no dice cuánto', () => {
    expect(renglones([{ productId: 3, cantidad: 2 }, { productId: '3', cantidad: '1' }])).toEqual([{ productId: 3, cantidad: 3 }]);
    expect(() => renglones([])).toThrow('al menos un artículo');
    expect(() => renglones([{ productId: 3, cantidad: 0 }])).toThrow('cuánto necesitas');
  });

  it('solo lo que va por metro admite fracciones', () => {
    const p = [{ id: 1, name: 'Conector', tipoArticulo: 'CONSUMIBLE' }, { id: 2, name: 'UTP', tipoArticulo: 'MEDIDA' }];
    expect(() => exigirEnteros([{ productId: 2, cantidad: 12.5 }], p)).not.toThrow();
    expect(() => exigirEnteros([{ productId: 1, cantidad: 1.5 }], p)).toThrow('Conector va por pieza completa');
  });

  it('dice la unidad de una sola forma, venga como venga del catálogo', () => {
    expect(['metro', 'MTR', 'mts.', 'Metros'].map((unitName) => unidadDe({ unitName }))).toEqual(['m', 'm', 'm', 'm']);
    expect(['pieza', 'PZA', '', null, 'H87'].map((unitName) => unidadDe({ unitName }))).toEqual(['pz', 'pz', 'pz', 'pz', 'pz']);
    expect(unidadDe({ unitName: 'Caja' })).toBe('caja');
    expect(unidadDe({ tipoArticulo: 'CONSUMIBLE', unitName: 'metro' })).toBe('pz');
    expect(() => exigirEnteros([{ productId: 1, cantidad: 2.5 }], [{ id: 1, name: 'UTP', unitName: 'metro' }])).not.toThrow();
  });

  it('sale del almacén que alcanza solo, contando lo apartado', () => {
    const n = [{ warehouseId: 1, quantity: 10, reservedQty: 9 }, { warehouseId: 2, quantity: 5, reservedQty: 0 }];
    expect(almacenQueAlcanza(n, 4)).toBe(2);
    expect(almacenQueAlcanza(n, 6)).toBeNull();
    expect(disponibleEn(n)).toBe(6);
  });

  it('lo que no se dice cuenta como usado; lo que falta es sobrante', () => {
    const items = [{ id: 1, apartada: 10, nombre: 'Conector' }, { id: 2, apartada: 0, nombre: 'No surtido' }];
    expect(usoDe(items, new Map())).toEqual({ filas: [{ id: 1, usada: 10, sobra: 0 }], sobra: false });
    expect(usoDe(items, new Map([[1, 7]])).filas[0].sobra).toBe(3);
    expect(() => usoDe(items, new Map([[1, 11]]))).toThrow('no puedes haber usado 11');
  });

  it('lee las cantidades de un formulario con fotos', () => {
    expect(cantidadesPorRenglon('[{"id":4,"cantidad":2}]').get(4)).toBe(2);
    expect(() => cantidadesPorRenglon('[{')).toThrow('no se entienden');
  });

  it('lo dice en una frase', () => {
    expect(enUnaFrase([{ cantidad: '20.0000', nombre: 'Conector' }, { cantidad: 1, nombre: 'Bobina' }])).toBe('20 pz de Conector y 1 pz de Bobina');
    expect(enUnaFrase([{ cantidad: 2, nombre: 'Taquete', unidad: 'Caja' }, { cantidad: 1, nombre: 'Cinta', unidad: 'Rollo' }])).toBe('2 cajas de Taquete y 1 rollo de Cinta');
    expect(enUnaFrase([{ cantidad: 80, nombre: 'Cable UTP', unidad: 'm' }, { cantidad: 2, nombre: 'Conector', unidad: 'pz' }])).toBe('80 m de Cable UTP y 2 pz de Conector');
  });
});

describe('quién llega a cada ruta', () => {
  const pasa = (rol: any, ruta: string, m: any) => checkUrlAccess(rol, ruta, m).allowed;
  it('el personal pide, ve lo suyo y comprueba; no asigna, aprueba ni entrega', () => {
    expect(pasa('ing_campo', '/api/stock/material', 'POST')).toBe(true);
    expect(pasa('ing_campo', '/api/stock/material/mio', 'GET')).toBe(true);
    expect(pasa('ing_campo', '/api/stock/material/catalogo', 'GET')).toBe(true);
    expect(pasa('ing_campo', '/api/stock/material/8/comprobar', 'POST')).toBe(true);
    for (const r of ['asignar', '8/aprobar', '8/entregar', '8/recibir']) expect(pasa('ing_campo', `/api/stock/material/${r}`, 'POST')).toBe(false);
  });
});

/** Una base mínima en memoria: lo que importa es qué estado queda y qué movimientos se piden. */
function build(o: { fila?: any; niveles?: any[]; pasa?: number } = {}) {
  const producto = { id: 3, name: 'Conector RJ45', sku: 'RJ', tipoArticulo: 'CONSUMIBLE', unitName: null, thumbnailUrl: null, imageUrl: null };
  const persona = { id: 9, nombre: 'Oscar', avatarUrl: null };
  const fila = {
    id: 1, companyId: 7, usuarioId: 9, usuario: persona, estatus: 'PENDIENTE', activityId: null, activity: null, proyecto: null, proyectoId: null, servicioCliente: null,
    destino: 'OPERATIVO', items: [{ id: 11, productId: 3, product: producto, pedida: 10, apartada: null, usada: null, devuelta: null, warehouseId: null, reservaId: null, salidaId: null }],
    ...o.fila,
  };
  const prisma: any = {
    user: { findFirst: jest.fn().mockResolvedValue({ id: 9, roleKey: 'ing_campo' }), findUnique: jest.fn().mockResolvedValue({ id: 5, nombre: 'Luis' }) },
    product: { findMany: jest.fn().mockResolvedValue([producto]) },
    stockLevel: { findMany: jest.fn().mockResolvedValue(o.niveles ?? [{ productId: 3, warehouseId: 2, quantity: 50, reservedQty: 0 }]) },
    stockMovement: { findFirst: jest.fn().mockResolvedValue({ unitCost: 4 }) },
    materialSolicitud: {
      findFirst: jest.fn().mockResolvedValue(fila), findUniqueOrThrow: jest.fn().mockResolvedValue(fila), create: jest.fn().mockResolvedValue(fila),
      updateMany: jest.fn().mockResolvedValue({ count: o.pasa ?? 1 }),
    },
    materialSolicitudItem: { update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  prisma.$transaction = (f: any) => f(prisma);
  const almacen: any = { createReservation: jest.fn().mockResolvedValue({ id: 70 }), releaseReservation: jest.fn(), createStockMovement: jest.fn() };
  const herramientas: any = { resolverPropositoDeSolicitud: jest.fn(async (d: any) => (d.destino ? { destino: d.destino } : null)) };
  const avisos: any = { notifyMaterial: jest.fn(), notifyMaterialRequested: jest.fn() };
  return { s: new MaterialService(prisma, almacen, herramientas, avisos), prisma, almacen, avisos };
}
const IVAN = { id: 1, nombre: 'Iván', email: 'administracion.ventas@nexara.com.mx', roleKey: 'ing_campo' };
const OSCAR = { id: 9, nombre: 'Oscar', email: 'oscar@nexara.com.mx', roleKey: 'ing_campo' };
const pide = { items: [{ productId: 3, cantidad: 10 }], destino: 'OPERATIVO' };
const foto = [{ url: '/uploads/almacen/a.jpg' }];

describe('los dos caminos', () => {
  it('pedir deja la solicitud por aprobar y no aparta nada', async () => {
    const { s, almacen, avisos } = build();
    await s.pedir(pide, OSCAR, 7);
    expect(almacen.createReservation).not.toHaveBeenCalled();
    expect(avisos.notifyMaterialRequested).toHaveBeenCalledWith(expect.objectContaining({ persona: 'Oscar', que: '10 pz de Conector RJ45' }));
  });

  it('asignar nace apartado, con su reserva y su aviso', async () => {
    const { s, prisma, almacen, avisos } = build();
    await s.asignar({ ...pide, usuarioId: 9 }, IVAN, 7);
    expect(prisma.materialSolicitud.create.mock.calls[0][0].data).toMatchObject({ estatus: 'APARTADO', asignadoPorId: 1, usuarioId: 9 });
    expect(almacen.createReservation).toHaveBeenCalledWith(expect.objectContaining({ productId: 3, warehouseId: 2, quantity: 10, referenceType: 'MATERIAL' }), 1, prisma);
    expect(avisos.notifyMaterial).toHaveBeenCalledWith(expect.objectContaining({ userId: 9, title: 'Te asignaron material' }));
  });

  it('dice cuánto hay cuando no alcanza', async () => {
    const { s } = build({ niveles: [{ productId: 3, warehouseId: 2, quantity: 8, reservedQty: 5 }] });
    await expect(s.asignar({ ...pide, usuarioId: 9 }, IVAN, 7)).rejects.toThrow('Conector RJ45: hay 3 pz libres y se necesitan 10.');
  });

  it('nadie se asigna ni se aprueba lo suyo', async () => {
    const { s } = build({ fila: { usuarioId: 1 } });
    await expect(s.asignar({ ...pide, usuarioId: 1 }, IVAN, 7)).rejects.toThrow('No puedes asignarte');
    await expect(s.aprobar(1, {}, IVAN, 7)).rejects.toThrow('tu propio material');
  });

  it('aprobar una parte aparta esa parte y lo avisa', async () => {
    const { s, almacen, avisos } = build();
    await s.aprobar(1, { items: [{ id: 11, cantidad: 6 }] }, IVAN, 7);
    expect(almacen.createReservation.mock.calls[0][0].quantity).toBe(6);
    expect(avisos.notifyMaterial.mock.calls[0][0].title).toBe('Te aprobaron parte del material');
  });

  it('ya decidido, dice que ya estaba o quién lo decidió y no aparta otra vez', async () => {
    const { s, almacen } = build({ fila: { estatus: 'ENTREGADO', decididoPorId: 5 } });
    await expect(s.aprobar(1, {}, IVAN, 7)).resolves.toMatchObject({ avisoDecision: 'Ya lo había autorizado Luis.' });
    await expect(s.rechazar(1, { motivo: 'no hay' }, IVAN, 7)).rejects.toThrow('Ya lo había autorizado Luis.');
    expect(almacen.createReservation).not.toHaveBeenCalled();
  });

  it('si alguien la movió antes, no la pasa otra vez', async () => {
    const { s, almacen } = build({ pasa: 0 });
    await expect(s.aprobar(1, {}, IVAN, 7)).rejects.toThrow('Alguien acaba de moverla');
    expect(almacen.createReservation).not.toHaveBeenCalled();
  });
});

describe('entregar, comprobar y devolver', () => {
  const item = { id: 11, productId: 3, product: { id: 3, name: 'Conector RJ45', tipoArticulo: 'CONSUMIBLE' }, pedida: 10, apartada: 10, usada: null, devuelta: null, warehouseId: 2, reservaId: 70, salidaId: null };

  it('sale con foto, consumiendo su reserva, y al reintentar no repite lo que ya salió', async () => {
    const uno = build({ fila: { estatus: 'APARTADO', items: [item] } });
    await expect(uno.s.entregar(1, { fotos: [] }, IVAN, 7)).rejects.toThrow('al menos una foto');
    await uno.s.entregar(1, { fotos: foto }, IVAN, 7);
    const [mov, , , extra] = uno.almacen.createStockMovement.mock.calls[0];
    expect(mov).toMatchObject({ type: 'DISPATCH', quantity: 10, fromWarehouseId: 2, recibidoPorId: 9 });
    expect(extra.reservaId).toBe(70);
    const dos = build({ fila: { estatus: 'APARTADO', items: [{ ...item, salidaId: 5 }] } });
    await dos.s.entregar(1, { fotos: foto }, IVAN, 7);
    expect(dos.almacen.createStockMovement).not.toHaveBeenCalled();
  });

  it('si usó todo se cierra; si sobró, espera a que lo reciban', async () => {
    const todo = build({ fila: { estatus: 'ENTREGADO', items: [item] } });
    await todo.s.comprobar(1, { fotos: foto }, OSCAR, 7);
    expect(todo.prisma.materialSolicitud.updateMany.mock.calls[0][0].data.estatus).toBe('CERRADO');
    const parte = build({ fila: { estatus: 'ENTREGADO', entregadoPorId: 1, items: [item] } });
    await parte.s.comprobar(1, { fotos: foto, items: '[{"id":11,"cantidad":7}]' }, OSCAR, 7);
    expect(parte.prisma.materialSolicitud.updateMany.mock.calls[0][0].data.estatus).toBe('POR_DEVOLVER');
    expect(parte.avisos.notifyMaterial.mock.calls[0][0].message).toBe('Oscar regresa 3 pz de Conector RJ45.');
  });

  it('nadie comprueba lo de otro', async () => {
    const { s } = build({ fila: { estatus: 'ENTREGADO', items: [item] } });
    await expect(s.comprobar(1, { fotos: foto }, { ...OSCAR, id: 8 }, 7)).rejects.toThrow('No encontramos');
  });

  it('lo que sobró vuelve a la existencia al costo con que salió', async () => {
    const { s, almacen } = build({ fila: { estatus: 'POR_DEVOLVER', items: [{ ...item, usada: 7, salidaId: 5 }] } });
    await s.recibir(1, {}, IVAN, 7);
    expect(almacen.createStockMovement.mock.calls[0][0]).toMatchObject({ type: 'RETURN', toWarehouseId: 2, quantity: 3, unitCost: 4 });
  });

  it('cancelar lo apartado libera la reserva; lo entregado ya no se cancela', async () => {
    const a = build({ fila: { estatus: 'APARTADO', items: [item] } });
    await expect(a.s.cancelar(1, OSCAR, false, 7)).rejects.toThrow('pide al almacén');
    await a.s.cancelar(1, IVAN, true, 7);
    expect(a.almacen.releaseReservation).toHaveBeenCalledWith(70, 7, { tx: a.prisma });
    const b = build({ fila: { estatus: 'ENTREGADO', items: [item] } });
    await expect(b.s.cancelar(1, OSCAR, false, 7)).rejects.toThrow('Ya se entregó');
  });
});
