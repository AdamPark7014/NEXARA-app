import { bloqueCoincidencias, catalogoRelevante, construirPropuestas, preguntasDe, type AccionPlan, type CatalogosNexara } from './asistente-actividades.js';
import { leerTiendas, NO_ES_TIENDA, type Tienda } from './tiendas-dichas.js';

/** «Ve a Neto Lago Azul», «Neto 611» (Adam, 29-12-2026). Tiendas inventadas. */
const de = (id: number, branchNumber: string, name: string): Tienda => ({ id, clientId: 75, clientName: 'Venteks', name, branchNumber, city: 'Ciudad de prueba', address: `Calle ${id}` });
const tiendas = [
  de(1, '611', 'Lago Azul'), de(2, '7301', 'Benito Luna'), de(3, '9318', 'Benito Luna Centro'), de(4, '345', 'Benito Luna Mercado'),
  de(5, '3515', 'Ocotepa'), de(6, '648', 'Ocotepan'), de(7, '422', 'La Granada'), de(8, '777', 'Las Naranjas'), de(9, '830', 'San Telmo Norte'),
  de(10, '1200', 'Calle 5'), de(11, '555', 'Av Robledal'),
];
const nombres = (...mensajes: string[]) => leerTiendas(mensajes, tiendas)?.menciones.map((m) => m.candidatas.map((t) => t.name)) ?? null;

describe('qué tienda dijeron', () => {
  it.each([
    ['ve a Neto Lago Azul', 'Lago Azul'],
    ['Neto 611', 'Lago Azul'],
    ['Héctor va mañana a la tienda Neto de lago asul a revisar 4 cámaras', 'Lago Azul'],
    ['revisar cámaras en la tienda 422', 'La Granada'],
    ['Neto no. 422 La Granada', 'La Granada'],
    ['correctivo en Venteks Robledal', 'Av Robledal'],
    ['ir a Lago Azul, tienda Neto', 'Lago Azul'],
    ['Neto Calle 5', 'Calle 5'],
    ['Neto 611 con Benito', 'Lago Azul'],
    ['Neto 422 y Benito Luna configura el NVR', 'La Granada'],
  ])('%s', (texto, esperado) => expect(nombres(texto)).toEqual([[esperado]]));

  it('dos o más en el mismo pedido', () => expect(nombres('Neto 611 y 422')).toEqual([['Lago Azul'], ['La Granada']]));
  it('las parecidas quedan en duda', () => {
    expect(nombres('ve a Neto Benito Luna')![0]).toHaveLength(3);
    expect(nombres('ve a Neto Ocotepa')![0]!.sort()).toEqual(['Ocotepa', 'Ocotepan']);
    expect(nombres('Neto 611 La Granada')![0]!.sort()).toEqual(['La Granada', 'Lago Azul']);
  });
  it('la respuesta quita la duda, por número o por lo que la distingue', () => {
    expect(nombres('ve a Neto Benito Luna', '9318')).toEqual([['Benito Luna Centro']]);
    expect(nombres('ve a Neto Benito Luna', 'la del mercado')).toEqual([['Benito Luna Mercado']]);
    expect(nombres('ve a Neto Ocotepa', 'Ocotepan · 648')).toEqual([['Ocotepan']]);
    expect(nombres('Héctor revisa cámaras en Neto', 'Lago Azul')).toEqual([['Lago Azul']]);
  });
  it('un cliente con pocas sucursales sigue como antes', () => expect(leerTiendas(['Venteks 611'], tiendas.slice(0, 3))).toBeNull());
  it('un número que no existe no se inventa', () => expect(nombres('Neto 99999')).toEqual([[]]));
  it.each(['Neto mañana a las 9', 'Neto con Benito Luna', 'Neto y Benito Luna configura el NVR', 'revisar 611 cámaras de Neto', 'Neto a las 1200'])('«%s» no nombra ninguna', (t) => expect(nombres(t)).toEqual([]));
  it.each(['Héctor instala 611 metros de cable', 'comprar naranjas', 'junta con Benito Luna', 'el ingreso neto del mes'])('«%s» no es de una tienda', (t) =>
    expect(nombres(t) ?? []).toEqual([]));
});

const TODOS = ['tarea', 'proyecto', 'obra', 'servicio', 'comercial', 'administrativa'] as const;
const catalogos: CatalogosNexara = {
  personas: [{ id: 8, nombre: 'Héctor Zamudio Prieto', recibe: [...TODOS] }],
  clientes: [{ id: 75, name: 'Venteks', sectores: ['CORPORATIVO'] }, { id: 10, name: 'Instituto Alameda', sectores: ['PROYECTO'] }],
  sucursales: [], proyectos: [], tiendas,
};
const base: AccionPlan = {
  tipo: 'servicio', subtipo: 'CORRECTIVO', titulo: 'Revisar 4 cámaras', indicaciones: null, responsable: 'Héctor', cliente: null, sitio: null,
  fecha: '2026-12-30', hora: null, fechaLimite: null, horaLimite: null, duracionMin: null, prioridad: 'Media', encargo: null,
};
const leer = (mensajes: string[], ...acciones: Array<Partial<AccionPlan>>) => {
  const ps = construirPropuestas(acciones.map((a) => ({ ...base, ...a })), catalogos, {
    creadoPorId: 1, ahora: new Date('2026-12-29T18:00:00Z'), instruccion: mensajes.join('. '), mensajes, tiposPermitidos: TODOS as never,
    modulos: true, puedeAbrirProyecto: true, puedeCrearCliente: true, pantallaAbreProyectos: true,
  });
  return { ps, p: ps[0]!, lugar: preguntasDe(ps).find((q) => q.clave === 'lugar') };
};

describe('la tarjeta', () => {
  it('«Neto 611» sale con Venteks, la sucursal y sus datos, en Servicios', () => {
    const { p, lugar } = leer(['Héctor revisa 4 cámaras en Neto 611 mañana'], { cliente: 'Neto', sitio: 'Neto 611' });
    expect(p).toMatchObject({ cliente: { id: 75 }, sucursal: { id: 1, nombre: 'Lago Azul' }, tipoUnico: { area: 'servicios' }, payload: { branchName: 'Lago Azul', branchNumber: '611' } });
    expect(lugar).toBeUndefined();
  });
  it('aunque la IA escriba «Neto» como cliente nuevo o no ponga cliente', () => {
    expect(leer(['Héctor revisa 4 cámaras en Neto Lago Azul'], { cliente: 'Neto Lago Azul' }).p).toMatchObject({ cliente: { id: 75 }, sucursal: { id: 1 } });
    expect(leer(['Héctor revisa 4 cámaras en Neto Lago Azul'], {}).p).toMatchObject({ cliente: { id: 75 }, sucursal: { id: 1 } });
  });
  it('con dos parecidas pregunta y no escoge', () => {
    const { p, lugar } = leer(['Héctor revisa 4 cámaras en Neto Ocotepa'], { cliente: 'Neto', sitio: 'Ocotepa' });
    expect(p.sucursal).toBeNull();
    expect(lugar).toMatchObject({ obligatoria: true, opciones: expect.arrayContaining(['Ocotepa · 3515', 'Ocotepan · 648', NO_ES_TIENDA]) });
    expect(leer(['Héctor revisa 4 cámaras en Neto Ocotepa', 'Ocotepan · 648'], { cliente: 'Neto', sitio: 'Ocotepa' }).p.sucursal).toMatchObject({ id: 6 });
  });
  it('sin decir cuál, o con una que no está, la pide', () => {
    expect(leer(['Héctor revisa 4 cámaras en Neto'], { cliente: 'Neto' }).lugar).toMatchObject({ obligatoria: true, opciones: [NO_ES_TIENDA] });
    expect(leer(['Héctor revisa 4 cámaras en Neto 99999'], { cliente: 'Neto' }).lugar?.texto).toContain('No encontré «99999»');
    expect(leer(['Héctor revisa 4 cámaras en Neto', NO_ES_TIENDA], { cliente: 'Neto' }).lugar).toMatchObject({ obligatoria: false, opciones: ['Sin traslado'] });
  });
  it('en sus oficinas no pide tienda', () =>
    expect(leer(['Héctor revisa la red en las oficinas de Venteks'], { cliente: 'Venteks', sitio: 'oficinas de Venteks', titulo: 'Revisar la red' }).lugar?.obligatoria).not.toBe(true));
  it('una cotización no pide tienda', () =>
    expect(leer(['Héctor cotiza 20 cámaras para Neto'], { cliente: 'Neto', tipo: 'comercial', subtipo: null, titulo: 'Cotizar 20 cámaras' }).lugar).toBeUndefined());
  it('a la IA solo le llegan las que dijeron, no el padrón', () => {
    const texto = bloqueCoincidencias(catalogoRelevante('Héctor revisa cámaras en Neto 611', catalogos));
    expect(texto).toContain('Lago Azul');
    expect(texto).not.toContain('La Granada');
  });
  it('dos tiendas, una actividad en cada una', () => {
    const { ps } = leer(['Héctor revisa las cámaras de Neto 611 y las de Neto 422'], { cliente: 'Neto', sitio: 'Neto 611', titulo: 'Revisar cámaras en Lago Azul' }, { cliente: 'Neto', sitio: 'La Granada', titulo: 'Revisar cámaras en La Granada' });
    expect(ps.map((x) => x.sucursal?.id)).toEqual([1, 7]);
  });
  it('lo de otro cliente en el mismo pedido no se mueve a la tienda', () => {
    const { ps } = leer(['Héctor revisa cámaras en Neto 611 y luego instala 2 cámaras en Instituto Alameda'], { cliente: 'Neto', sitio: 'Neto 611' }, { cliente: 'Instituto Alameda', titulo: 'Instalar 2 cámaras', tipo: 'obra', subtipo: 'Instalación' });
    expect(ps.map((x) => x.cliente?.id)).toEqual([75, 10]);
    expect(ps[1]!.sucursal).toBeNull();
  });
});
