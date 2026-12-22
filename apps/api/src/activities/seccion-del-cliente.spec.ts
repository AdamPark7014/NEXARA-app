import { dondeEsta, lugarDelCliente, porQueNoVa, seccionIndicada, seccionesDelCliente, type SeccionesDelCliente } from './seccion-del-cliente.js';

const cliente = (x: Partial<SeccionesDelCliente> = {}): SeccionesDelCliente => ({
  id: 58, nombre: 'Museo del Valle', servicios: false, proyectos: false, comercial: false, proyectosVigentes: [], ...x,
});
const DE_PROYECTO = cliente({ proyectos: true, proyectosVigentes: [21] });
const DE_SERVICIO = cliente({ id: 90, nombre: 'Cadena Sur', servicios: true });
const COMERCIAL = cliente({ id: 70, nombre: 'Tienda Centro', comercial: true });

describe('cada actividad usa los clientes de su sección (Adam, 22-12-2026)', () => {
  it('un servicio no toma al cliente de un proyecto: dice dónde está y qué hacer', () => {
    for (const a of [{ coreKind: 'servicio' }, { coreKind: 'tarea', tipoClave: 'servicios.documentacion' }, { coreKind: 'administrativa', tipoClave: 'servicios.cotizacion' }]) {
      expect(() => lugarDelCliente(a, DE_PROYECTO)).toThrow(
        '«Museo del Valle» no está en Servicios: es cliente de Proyectos. Elige un cliente de Servicios o cambia la actividad a Proyectos. Si también le van a dar servicio, primero dalo de alta en Servicios.',
      );
    }
    expect(lugarDelCliente({ coreKind: 'servicio' }, DE_SERVICIO)).toEqual({ queda: 'cliente' });
  });

  it('Proyectos y Comercial tampoco toman al de otra sección', () => {
    expect(() => lugarDelCliente({ coreKind: 'proyecto' }, DE_SERVICIO)).toThrow('«Cadena Sur» no está en Proyectos: es cliente de Servicios.');
    expect(() => lugarDelCliente({ coreKind: 'comercial', tipoClave: 'comercial.visita' }, DE_PROYECTO)).toThrow('«Museo del Valle» no es cliente comercial: es cliente de Proyectos.');
    expect(lugarDelCliente({ coreKind: 'comercial', tipoClave: 'comercial.visita' }, COMERCIAL)).toEqual({ queda: 'comercial' });
  });

  it('una tarea o administrativa que no dice su sección toma la de su cliente', () => {
    for (const coreKind of ['tarea', 'administrativa']) {
      expect(lugarDelCliente({ coreKind }, DE_SERVICIO)).toEqual({ queda: 'cliente' });
      // Con un solo proyecto abierto queda en él; con varios, queda con el cliente y falta decir cuál.
      expect(lugarDelCliente({ coreKind }, DE_PROYECTO)).toEqual({ queda: 'proyecto', projectId: 21 });
      expect(lugarDelCliente({ coreKind }, cliente({ proyectos: true, proyectosVigentes: [21, 22] }))).toEqual({ queda: 'cliente' });
      expect(lugarDelCliente({ coreKind }, COMERCIAL)).toEqual({ queda: 'comercial' });
    }
  });

  it('si quitaron el proyecto a propósito no se vuelve a poner', () => {
    expect(lugarDelCliente({ coreKind: 'tarea', sinProyecto: true }, DE_PROYECTO)).toEqual({ queda: 'cliente' });
  });

  it('un cliente que está a propósito en Servicios y en Proyectos sirve en las dos', () => {
    const ambos = cliente({ servicios: true, proyectos: true, proyectosVigentes: [21] });
    expect(lugarDelCliente({ coreKind: 'servicio' }, ambos)).toEqual({ queda: 'cliente' });
    expect(lugarDelCliente({ coreKind: 'tarea', tipoClave: 'proyectos.preparacion' }, ambos)).toEqual({ queda: 'proyecto', projectId: 21 });
  });

  it('una cotización comercial de un cliente que es de proyecto y comercial queda con su cliente comercial', () => {
    expect(lugarDelCliente({ coreKind: 'comercial' }, cliente({ proyectos: true, comercial: true, proyectosVigentes: [21] }))).toEqual({ queda: 'comercial' });
    expect(lugarDelCliente({ coreKind: 'comercial' }, DE_PROYECTO)).toEqual({ queda: 'proyecto', projectId: 21 });
  });

  it('un cliente que no está en ninguna sección no se usa', () => {
    expect(() => lugarDelCliente({ coreKind: 'tarea' }, cliente())).toThrow('no está en Servicios, en Proyectos ni entre los clientes comerciales');
  });

  it('la sección la dice el tipo; en las apps de antes, la clase', () => {
    expect(seccionIndicada({ tipoClave: 'servicios.traslado', coreKind: 'tarea' })).toBe('servicios');
    expect(seccionIndicada({ coreKind: 'obra' })).toBe('proyectos');
    expect(seccionIndicada({ ticketType: 'CORRECTIVO' })).toBe('servicios');
    expect(seccionIndicada({ coreKind: 'tarea', tipoClave: 'operativo.oficina' })).toBeNull();
    expect(porQueNoVa('servicios', DE_SERVICIO)).toBeNull();
    expect(dondeEsta(cliente({ proyectos: true, servicios: true, comercial: true }))).toBe('es cliente de Proyectos, de Servicios y comercial');
  });
});

describe('en qué secciones está un cliente', () => {
  const db = (fila: unknown, final: unknown = null) => ({ serviceClient: { findFirst: jest.fn().mockResolvedValue(fila) }, clienteFinal: { findFirst: jest.fn().mockResolvedValue(final) } });
  const fila = (x: Record<string, unknown> = {}) => ({ id: 58, name: 'Gobierno del Valle', servicioCliente: null, salesClients: [{ id: 41, name: 'Museo del Valle', tipo: 'CORPORATIVO', sectors: [{ sector: 'CORPORATIVO' }] }], operationalProjects: [], ...x });

  it('la marca «de servicio» del padrón no basta: tiene que estar en Servicios y sin archivar', async () => {
    expect(await seccionesDelCliente(db(fila()), 58, 7)).toMatchObject({ nombre: 'Museo del Valle', servicios: false });
    expect(await seccionesDelCliente(db(fila({ servicioCliente: { archivadoEn: new Date() } })), 58, 7)).toMatchObject({ servicios: false });
    expect(await seccionesDelCliente(db(fila({ servicioCliente: { archivadoEn: null } })), 58, 7)).toMatchObject({ servicios: true });
  });

  it('con un proyecto es de Proyectos aunque le falte la marca, y solo cuentan los abiertos', async () => {
    const r = await seccionesDelCliente(db(fila({ operationalProjects: [{ id: 1, status: 'COMPLETED' }, { id: 2, status: 'ACTIVE' }] })), 58, 7);
    expect(r).toMatchObject({ proyectos: true, proyectosVigentes: [2] });
  });

  it('el que ya es cliente final es comercial; de otra empresa, no existe', async () => {
    expect(await seccionesDelCliente(db(fila(), { id: 3 }), 58, 7)).toMatchObject({ comercial: true });
    expect(await seccionesDelCliente(db(null), 58, 7)).toBeNull();
  });
});
