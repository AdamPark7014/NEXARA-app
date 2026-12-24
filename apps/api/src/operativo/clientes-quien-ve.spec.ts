import { fijarCompartimentada } from '../common/visibilidad/visibilidad.js';
import { OperativoService } from './operativo.service.js';

/** Con las reglas de visibilidad prendidas, la ficha del cliente no enseña cotizaciones ajenas ni sus montos. */
describe('clientes finales: quién ve cada cotización', () => {
  afterEach(() => fijarCompartimentada(false));

  const VENDEDOR = { id: 9, roleKey: 'vendedor', isSuperAdmin: false, accesos: [] };
  const DIRECCION = { id: 1, roleKey: 'ceo', isSuperAdmin: true };

  const servicio = (prisma: object) => new OperativoService(prisma as never);

  it('la ficha y la lista piden solo las que esa persona puede ver; Dirección, todas', async () => {
    fijarCompartimentada(true);
    const findFirst = jest.fn().mockResolvedValue({ id: 3, actividades: [], cotizaciones: [], documentos: [] });
    const findMany = jest.fn().mockResolvedValue([]);
    const s = servicio({ clienteFinal: { findFirst, findMany } });
    await s.cliente(VENDEDOR, 2, 3);
    await s.clientes(VENDEDOR, 2, {});
    const suyas = { OR: [{ createdById: 9 }, { asignadoAId: 9 }, { participantes: { some: { userId: 9 } } }] };
    expect(findFirst.mock.calls[0][0].include.cotizaciones.where).toEqual({ deletedAt: null, AND: [suyas] });
    expect(findMany.mock.calls[0][0].select._count.select.cotizaciones.where).toEqual({ deletedAt: null, AND: [suyas] });
    await s.cliente(DIRECCION, 2, 3);
    expect(findFirst.mock.calls[1][0].include.cotizaciones.where).toEqual({ deletedAt: null, AND: [{}] });
  });

  it('en Ventas, el folio y el total de una cotización ajena no salen', async () => {
    fijarCompartimentada(true);
    const cot = { id: 5, quoteNumber: 'NEX-1', total: 100, status: 'SENT', createdById: 1, asignadoAId: null, participantes: [] };
    const findMany = jest.fn().mockResolvedValue([
      { id: 1, estatus: 'Asignada', cotizacion: cot },
      { id: 2, estatus: 'Asignada', cotizacion: { ...cot, createdById: 9 } },
    ]);
    const filas = await servicio({ activity: { findMany } }).actividades(VENDEDOR, 2, { tipo: 'comercial' });
    expect(filas.map((f) => f.cotizacion?.total ?? null)).toEqual([null, 100]);
  });

  it('no deja dos veces al mismo cliente aunque cambien acentos o esté archivado', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 4, nombre: 'Papelería La Estrella', contacto: null, rfc: null, archivadoAt: new Date() }]);
    const create = jest.fn();
    const s = servicio({ clienteFinal: { findMany, create } });
    await expect(s.crearCliente(VENDEDOR, 2, { nombre: 'PAPELERIA LA ESTRELLA' })).rejects.toThrow('«Papelería La Estrella» ya existe y está archivado');
    expect(create).not.toHaveBeenCalled();
    expect(await s.clientesParecidos(2, { nombre: 'papeleria la estrella' })).toMatchObject([{ id: 4, archivado: true }]);
  });
});
