/**
 * Perfil único de instaladores y soporte (punto 6.6).
 *
 * Adam, 13-12-2026: «todos los que son instaladores y de soporte pues ven todos de un perfil único… Como si fuera una
 * escuela y ellos son estudiantes». Lista: «perfil único con sus actividades, viáticos, vehículo, herramienta, kit y
 * rendimiento». Aquí se arma ese resumen con lo que ya calcula cada módulo: no se inventa otra regla.
 */
import { armarPerfilUnico, type DatosPerfil } from './perfil-unico.js';

const AHORA = new Date('2026-12-16T18:00:00.000Z'); // 12:00 en México

const persona = { id: 9, nombre: 'Joan Sánchez', puesto: 'Instalador', avatarUrl: null };

const actividad = (id: number, cambios: Record<string, unknown> = {}) => ({
  id,
  anNumber: `AN-00${id}`,
  titulo: `Actividad ${id}`,
  estatus: 'Asignada',
  fechaEntregaEsperada: new Date('2026-12-16T23:00:00.000Z'),
  projectId: null,
  clientId: null,
  coreKind: null,
  cotizacionId: null,
  cctvDisenoId: null,
  project: null,
  client: null,
  ...cambios,
});

const completo: DatosPerfil = {
  persona,
  actividades: [
    actividad(1, { estatus: 'En Proceso', projectId: 4, project: { title: 'IPADE' } }),
    actividad(2, { fechaEntregaEsperada: new Date('2026-12-15T23:00:00.000Z') }),
    actividad(3, { fechaEntregaEsperada: null }),
  ],
  viaticos: {
    filas: [
      { etapa: 'POR_COMPROBAR', monto: 500 },
      { etapa: 'POR_COMPROBAR', monto: 250.5 },
      { etapa: 'POR_APROBAR', monto: 300 },
      { etapa: 'POR_PAGAR', monto: 100 },
      { etapa: 'CERRADO', monto: 900 },
      { etapa: 'RECHAZADO', monto: 80 },
    ],
    prestamo: { nombreVehiculo: 'Nissan NP300', placasVehiculo: 'TXY-12-34', entregaEstatus: 'En uso', fechaFinAprobada: new Date('2026-12-17T00:00:00.000Z') },
  },
  vehiculoAsignado: null,
  herramientas: [
    { id: 30, toolName: 'Rotomartillo', expectedReturnDate: new Date('2026-12-15T18:00:00.000Z') },
    { id: 31, toolName: 'Escalera', expectedReturnDate: new Date('2026-12-20T18:00:00.000Z') },
  ],
  kit: [
    { inventoryItem: { toolName: 'Pinzas de corte' }, proximaInspeccion: new Date('2026-12-10T12:00:00.000Z') },
    { inventoryItem: { toolName: 'Multímetro' }, proximaInspeccion: new Date('2027-01-10T12:00:00.000Z') },
  ],
  rendimiento: {
    desde: '2026-12-14',
    hasta: '2026-12-20',
    resumen: { indice: 96, nivel: 'EN_TIEMPO', medidas: 6, alto: 1, enTiempo: 4, bajo: 1, noCumplidas: 1, sinMedir: 2, horasPlan: 30, horasReales: 31 },
  },
};

describe('armarPerfilUnico', () => {
  it('lleva a la persona tal cual', () => {
    expect(armarPerfilUnico(completo, AHORA).persona).toEqual(persona);
  });

  it('actividades: cuántas trae abiertas, cuántas ya vencieron, la que corre y las que siguen con su lugar', () => {
    const { actividades } = armarPerfilUnico(completo, AHORA);
    expect(actividades).toEqual({
      abiertas: 3,
      vencidas: 1,
      enCurso: { id: 1, folio: 'AN-001', titulo: 'Actividad 1', estatus: 'En Proceso', entrega: '2026-12-16T23:00:00.000Z', vencida: false, lugar: 'Proyecto IPADE' },
      proximas: [
        { id: 2, folio: 'AN-002', titulo: 'Actividad 2', estatus: 'Asignada', entrega: '2026-12-15T23:00:00.000Z', vencida: true, lugar: 'Operativo' },
        { id: 3, folio: 'AN-003', titulo: 'Actividad 3', estatus: 'Asignada', entrega: null, vencida: false, lugar: 'Operativo' },
      ],
    });
  });

  it('actividades: las que siguen van por fecha de entrega (sin fecha al final) y no pasan de cinco', () => {
    const muchas = [7, 6, 5, 4, 3, 2, 1].map((n) =>
      actividad(n, { fechaEntregaEsperada: n === 7 ? null : new Date(`2026-12-${10 + n}T23:00:00.000Z`) }),
    );
    const { actividades } = armarPerfilUnico({ ...completo, actividades: muchas }, AHORA);
    expect(actividades?.abiertas).toBe(7);
    expect(actividades?.enCurso).toBeNull();
    expect(actividades?.proximas.map((a) => a.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('actividades: la ya entregada no cuenta como abierta ni como vencida; se dice que está en revisión', () => {
    const lista = [
      actividad(1, { enRevision: true, estatus: 'En Proceso', fechaEntregaEsperada: new Date('2026-12-01T00:00:00.000Z') }),
      actividad(2, { fechaEntregaEsperada: null }),
    ];
    const { actividades } = armarPerfilUnico({ ...completo, actividades: lista }, AHORA);
    expect(actividades).toMatchObject({ abiertas: 1, vencidas: 0, enCurso: null, enRevision: 1 });
    expect(actividades?.proximas.map((a) => a.id)).toEqual([2]);
  });

  it('viáticos: lo que falta comprobar (monto y cuántos) y lo que sigue en trámite', () => {
    expect(armarPerfilUnico(completo, AHORA).viaticos).toEqual({ porComprobar: 750.5, porComprobarCuantos: 2, enTramite: 2, enTramiteMonto: 400 });
  });

  it('vehículo: el préstamo vivo, con hasta cuándo', () => {
    expect(armarPerfilUnico(completo, AHORA).vehiculo).toEqual({
      nombre: 'Nissan NP300',
      placas: 'TXY-12-34',
      estado: 'EN_USO',
      hasta: '2026-12-17T00:00:00.000Z',
    });
  });

  it('vehículo: aprobado sin recoger todavía dice «por recoger»', () => {
    const datos = { ...completo, viaticos: { filas: [], prestamo: { nombreVehiculo: 'Versa', placasVehiculo: null, entregaEstatus: 'Pendiente', fechaFinAprobada: null } } };
    expect(armarPerfilUnico(datos, AHORA).vehiculo).toEqual({ nombre: 'Versa', placas: null, estado: 'POR_RECOGER', hasta: null });
  });

  it('vehículo: pedido y sin aprobar lo dice aparte, y el estado de siempre no cambia', () => {
    const prestamo = { nombreVehiculo: 'Versa', placasVehiculo: null, estatusAprobacion: 'Pendiente', entregaEstatus: 'Pendiente', fechaFinAprobada: null };
    const leer = (p: typeof prestamo) => armarPerfilUnico({ ...completo, viaticos: { filas: [], prestamo: p } }, AHORA).vehiculo;
    expect(leer(prestamo)).toEqual({ nombre: 'Versa', placas: null, estado: 'POR_RECOGER', hasta: null, porAutorizar: true });
    expect(leer({ ...prestamo, estatusAprobacion: 'Aprobado' })?.porAutorizar).toBeUndefined();
  });

  it('vehículo: sin préstamo, el que tiene asignado del inventario; sin ninguno, nada', () => {
    const sinPrestamo = { ...completo, viaticos: { filas: [], prestamo: null } };
    expect(armarPerfilUnico({ ...sinPrestamo, vehiculoAsignado: { nombre: 'Hilux', placas: 'ABC-1' } }, AHORA).vehiculo).toEqual({
      nombre: 'Hilux',
      placas: 'ABC-1',
      estado: 'ASIGNADO',
      hasta: null,
    });
    expect(armarPerfilUnico(sinPrestamo, AHORA).vehiculo).toBeNull();
  });

  it('herramienta: lo que trae prestado, con lo que ya debía devolver primero', () => {
    expect(armarPerfilUnico(completo, AHORA).herramienta).toEqual({
      enMiPoder: 2,
      vencidas: 1,
      piezas: [
        { id: 30, nombre: 'Rotomartillo', devolverEl: '2026-12-15T18:00:00.000Z', vencida: true },
        { id: 31, nombre: 'Escalera', devolverEl: '2026-12-20T18:00:00.000Z', vencida: false },
      ],
    });
  });

  it('kit: cuántas piezas, cuáles y si ya le toca inspección', () => {
    expect(armarPerfilUnico(completo, AHORA).kit).toEqual({
      piezas: 2,
      nombres: ['Pinzas de corte', 'Multímetro'],
      proximaInspeccion: '2026-12-10T12:00:00.000Z',
      inspeccionVencida: true,
    });
  });

  it('kit: sin piezas asignadas no hay kit', () => {
    expect(armarPerfilUnico({ ...completo, kit: [] }, AHORA).kit).toBeNull();
  });

  it('rendimiento: el resumen del periodo tal como lo calcula Desempeño', () => {
    expect(armarPerfilUnico(completo, AHORA).rendimiento).toEqual({
      desde: '2026-12-14',
      hasta: '2026-12-20',
      nivel: 'EN_TIEMPO',
      indice: 96,
      medidas: 6,
      noCumplidas: 1,
    });
  });

  it('dice si la persona es de campo (instaladores y soporte): a ellos se les enseña como su perfil', () => {
    expect(armarPerfilUnico(completo, AHORA).campo).toBe(false);
    expect(armarPerfilUnico({ ...completo, campo: true }, AHORA).campo).toBe(true);
  });

  it('con todo leído no falta nada', () => {
    expect(armarPerfilUnico(completo, AHORA).sinLeer).toEqual([]);
  });

  it('lo que no se pudo leer se dice, y lo demás sale igual', () => {
    const perfil = armarPerfilUnico({ persona, actividades: completo.actividades, herramientas: [], kit: [] }, AHORA);
    expect(perfil.sinLeer).toEqual(['viaticos', 'vehiculo', 'rendimiento']);
    expect(perfil.viaticos).toBeNull();
    expect(perfil.vehiculo).toBeNull();
    expect(perfil.rendimiento).toBeNull();
    expect(perfil.actividades?.abiertas).toBe(3);
    expect(perfil.herramienta).toEqual({ enMiPoder: 0, vencidas: 0, piezas: [] });
    expect(perfil.kit).toBeNull();
  });

  it('si los viáticos no se leyeron pero sí el vehículo del inventario, el vehículo no falta', () => {
    const perfil = armarPerfilUnico({ persona, vehiculoAsignado: { nombre: 'Hilux', placas: null } }, AHORA);
    expect(perfil.vehiculo?.estado).toBe('ASIGNADO');
    expect(perfil.sinLeer).toEqual(['actividades', 'viaticos', 'herramienta', 'kit', 'rendimiento']);
  });
});
