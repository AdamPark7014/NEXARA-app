import { CLAVES_REPORTE, REPORTES, diasDe, fichaDe, leerPeriodo, nombreDeArchivo, periodoLegible, reportesPara, TOPE_DIAS_EVIDENCIAS, type AlcanceReportes } from './catalogo.js';

const NADA: AlcanceReportes = {
  tieneEquipo: false,
  esRh: false,
  externa: false,
  gestionaViaticos: false,
  gestionaVehiculos: false,
  cotiza: false,
  clientes: false,
  llevaProyectos: false,
  factura: false,
  administraPersonal: false,
};
const claves = (a: Partial<AlcanceReportes>) => reportesPara({ ...NADA, ...a }).map((r) => r.clave);

describe('qué reportes le tocan a cada quien', () => {
  it('dirección los tiene todos, en el orden de la maqueta', () => {
    expect(claves({ tieneEquipo: true, gestionaViaticos: true, gestionaVehiculos: true, cotiza: true, clientes: true, llevaProyectos: true, factura: true, administraPersonal: true })).toEqual([...CLAVES_REPORTE]);
  });

  it('Recursos Humanos ve a la gente y las cuentas, sin evidencias, cotizaciones, clientes ni proyectos', () => {
    expect(claves({ tieneEquipo: true, esRh: true, externa: true, administraPersonal: true, cotiza: true, clientes: true, llevaProyectos: true })).toEqual(['actividades', 'asistencia', 'indicadores', 'usuarios']);
  });

  it('la gestora externa: viáticos y vehículos, nada de precios', () => {
    expect(claves({ externa: true, gestionaViaticos: true, gestionaVehiculos: true, cotiza: true, clientes: true, llevaProyectos: true })).toEqual(['viaticos', 'vehiculos']);
  });

  it('un encargado: su equipo con sus evidencias, sus proyectos y sus cotizaciones', () => {
    expect(claves({ tieneEquipo: true, cotiza: true, clientes: true, llevaProyectos: true })).toEqual(['actividades', 'asistencia', 'indicadores', 'evidencias', 'cotizaciones', 'proyectos', 'clientes']);
  });

  it('un técnico sin gente a cargo no tiene ninguno', () => {
    expect(claves({})).toEqual([]);
  });

  it('cada ficha dice en qué sale y ninguna se repite', () => {
    expect(new Set(REPORTES.map((r) => r.clave)).size).toBe(CLAVES_REPORTE.length);
    for (const r of REPORTES) expect(r.formatos.length).toBeGreaterThan(0);
    expect(fichaDe('nomina')).toBeNull();
  });
});

describe('el periodo', () => {
  it('acepta un año bisiesto completo y rechaza más', () => {
    expect(diasDe(leerPeriodo('2028-01-01', '2028-12-31'))).toBe(366);
    expect(() => leerPeriodo('2026-01-01', '2027-01-02')).toThrow('hasta un año');
  });

  it('las evidencias llevan un tope más corto y lo explica', () => {
    expect(() => leerPeriodo('2026-01-01', '2026-12-31', TOPE_DIAS_EVIDENCIAS)).toThrow('tres meses');
    expect(diasDe(leerPeriodo('2026-10-01', '2026-12-31', TOPE_DIAS_EVIDENCIAS))).toBe(92);
  });

  it.each([
    [undefined, '2026-12-01'],
    ['2026-02-30', '2026-12-01'],
    ['ayer', 'hoy'],
  ])('pide las fechas que faltan o no existen (%s a %s)', (desde, hasta) => {
    expect(() => leerPeriodo(desde, hasta)).toThrow('Elige desde qué día');
  });

  it('avisa si están al revés', () => {
    expect(() => leerPeriodo('2026-12-10', '2026-12-01')).toThrow('va antes');
  });

  it('se lee y nombra el archivo', () => {
    expect(periodoLegible({ desde: '2026-12-01', hasta: '2026-12-31' })).toBe('Del 01/12/2026 al 31/12/2026');
    expect(periodoLegible({ desde: '2026-12-01', hasta: '2026-12-01' })).toBe('01/12/2026');
    expect(nombreDeArchivo('viaticos', 'xlsx', { desde: '2026-12-01', hasta: '2026-12-31' }, '2026-12-24')).toBe('viaticos-2026-12-01-a-2026-12-31.xlsx');
    expect(nombreDeArchivo('usuarios', 'xlsx', null, '2026-12-24')).toBe('usuarios-2026-12-24.xlsx');
  });
});
