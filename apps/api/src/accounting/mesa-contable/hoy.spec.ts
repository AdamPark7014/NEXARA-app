import {
  atajosDeHoy,
  cuandoVence,
  nombreDeNomina,
  nombreDePeriodo,
  pendientesDeHoy,
  sumaPorMoneda,
  type AccesoHoy,
  type DatosHoy,
  type FacturaHoy,
} from './hoy.js';
import { accesoDeLaPortada } from './mesa-contable.controller.js';
import { PERMISSIONS } from '../../common/permissions.js';

const HOY = '2026-12-24';
const TODO: AccesoHoy = { facturar: true, verBanco: true, cuadrar: true, cerrar: true, nomina: true };
const factura = (id: number, extra: Partial<FacturaHoy> = {}): FacturaHoy => ({
  id,
  tipo: 'COBRAR',
  folio: `F-${id}`,
  quien: 'Cliente',
  proyecto: null,
  pendiente: 1000,
  moneda: 'MXN',
  vence: '2026-12-18',
  porCotejar: false,
  ...extra,
});
const datos = (extra: Partial<DatosHoy> = {}): DatosHoy => ({
  hoy: HOY,
  acceso: TODO,
  facturas: [],
  nomina: [],
  banco: [],
  sinTimbrar: { cuantas: 0, importe: 0 },
  porFacturarTarde: { cuantos: 0, importe: 0, diasHabiles: 0 },
  periodos: [],
  ...extra,
});

describe('Portada de Contabilidad · las palabras', () => {
  it('el vencimiento se dice en días, no con fechas', () => {
    expect(cuandoVence('2026-12-18', HOY)).toBe('Venció hace 6 días');
    expect(cuandoVence('2026-12-23', HOY)).toBe('Venció ayer');
    expect(cuandoVence(HOY, HOY)).toBe('Vence hoy');
    expect(cuandoVence('2026-12-25', HOY)).toBe('Vence mañana');
    expect(cuandoVence(null, HOY)).toBe('Sin fecha de vencimiento');
  });

  it('la nómina se nombra por quincena o mes si cae exacta; si no, con sus días', () => {
    expect(nombreDeNomina('2026-12-16', '2026-12-31')).toBe('Nómina de la 2.ª quincena de diciembre');
    expect(nombreDeNomina('2026-02-16', '2026-02-28')).toBe('Nómina de la 2.ª quincena de febrero');
    expect(nombreDeNomina('2026-12-01', '2026-12-15')).toBe('Nómina de la 1.ª quincena de diciembre');
    expect(nombreDeNomina('2026-11-01', '2026-11-30')).toBe('Nómina de noviembre');
    expect(nombreDeNomina('2026-12-14', '2026-12-20')).toBe('Nómina del 14 al 20 dic');
    expect(nombreDeNomina('2026-11-30', '2026-12-06')).toBe('Nómina del 30 nov al 6 dic');
  });

  it('un mes completo se llama por su mes', () => {
    expect(nombreDePeriodo({ nombre: 'PER-11', inicio: '2026-11-01', fin: '2026-11-30' })).toBe('Noviembre');
    expect(nombreDePeriodo({ nombre: 'Ejercicio 2026', inicio: '2026-01-01', fin: '2026-12-31' })).toBe('Ejercicio 2026');
  });
});

describe('Portada de Contabilidad · lo que no puede esperar', () => {
  it('cobra lo vencido y paga desde el día en que vence', () => {
    const filas = pendientesDeHoy(
      datos({
        facturas: [
          factura(1, { quien: 'IPADE', proyecto: 'Migración Centro de monitoreo' }),
          factura(2, { vence: HOY }), // al cliente todavía no se le cobra hoy
          factura(3, { tipo: 'PAGAR', quien: 'Proveedor', vence: HOY }),
          factura(4, { tipo: 'PAGAR', vence: '2026-12-30' }),
        ],
      }),
    );
    expect(filas.map((f) => f.clave)).toEqual(['COBRAR:1', 'PAGAR:3']);
    expect(filas[0]).toMatchObject({
      titulo: 'IPADE · factura F-1',
      detalle: 'Venció hace 6 días · Migración Centro de monitoreo',
      accion: 'Cobrar',
      href: '/erp/contabilidad/cuentas-por-cobrar?factura=1&registrar=1',
    });
    expect(filas[1]).toMatchObject({ accion: 'Pagar', detalle: 'Vence hoy' });
  });

  it('sin permiso para registrar, el botón solo deja ver', () => {
    const [f] = pendientesDeHoy(datos({ acceso: { ...TODO, facturar: false }, facturas: [factura(1)] }));
    expect(f).toMatchObject({ accion: 'Ver', href: '/erp/contabilidad/cuentas-por-cobrar?factura=1' });
  });

  it('una compra sin cotejar no ofrece pagar: el servidor no lo dejaría', () => {
    const [f] = pendientesDeHoy(datos({ facturas: [factura(9, { tipo: 'PAGAR', porCotejar: true })] }));
    expect(f).toMatchObject({ accion: 'Cotejar', href: '/erp/invoicing/9' });
    expect(f.detalle).toContain('falta cotejarla con su orden de compra');
  });

  it('muestra las más viejas y junta el resto sin sumar otras monedas', () => {
    const facturas = [1, 2, 3, 4, 5, 6].map((id) => factura(id, { vence: `2026-12-1${id}`, moneda: id === 6 ? 'USD' : 'MXN' }));
    const filas = pendientesDeHoy(datos({ facturas }));
    expect(filas.map((f) => f.clave)).toEqual(['COBRAR:1', 'COBRAR:2', 'COBRAR:3', 'COBRAR:resto']);
    expect(filas[3]).toMatchObject({ titulo: '3 facturas más vencidas', importe: 2000, accion: 'Ver todas' });
  });

  it('con una sola de más la enseña en vez de juntar una', () => {
    expect(pendientesDeHoy(datos({ facturas: [1, 2, 3, 4].map((id) => factura(id)) })).map((f) => f.clave)).not.toContain('COBRAR:resto');
  });

  it('la nómina y el banco solo salen a quien los puede abrir', () => {
    const d = {
      nomina: [{ desde: '2026-12-16', hasta: '2026-12-31', importe: 238600, personas: 1 }],
      banco: [{ cuentaId: 3, cuenta: 'Banorte operativa', movimientos: 14, desde: '2026-12-09', hasta: '2026-12-15' }],
    };
    const todas = pendientesDeHoy(datos(d));
    expect(todas.map((f) => f.titulo)).toEqual(['Nómina de la 2.ª quincena de diciembre', '14 movimientos del banco sin cuadrar']);
    expect(todas[0].detalle).toBe('En borrador · 1 persona');
    expect(todas[1]).toMatchObject({ detalle: 'Banorte operativa · del 9 al 15 dic', accion: 'Cuadrar banco' });
    expect(pendientesDeHoy(datos({ ...d, acceso: { ...TODO, nomina: false, verBanco: false } }))).toEqual([]);
    expect(pendientesDeHoy(datos({ ...d, acceso: { ...TODO, cuadrar: false } }))[1].accion).toBe('Ver');
  });

  it('reclama el mes abierto después de cinco días y solo a quien lo puede cerrar', () => {
    const periodos = [
      { id: 12, nombre: 'Dic', inicio: '2026-12-01', fin: '2026-12-31', cerrado: false },
      { id: 11, nombre: 'Nov', inicio: '2026-11-01', fin: '2026-11-30', cerrado: false },
    ];
    expect(pendientesDeHoy(datos({ periodos }))[0]).toMatchObject({ titulo: 'Noviembre sigue abierto', accion: 'Cerrar el mes' });
    expect(pendientesDeHoy(datos({ periodos, hoy: '2026-12-04' }))).toEqual([]);
    expect(pendientesDeHoy(datos({ periodos, acceso: { ...TODO, cerrar: false } }))).toEqual([]);
    expect(pendientesDeHoy(datos({ periodos: periodos.map((p) => ({ ...p, cerrado: p.id === 11 })) }))).toEqual([]);
  });
});

describe('Portada de Contabilidad · atajos y cifras', () => {
  const base = { hoy: HOY, acceso: TODO, facturas: [], movimientosSinCuadrar: 0, cuentasDeBanco: 1, porFacturar: 0, borradores: 0, polizas: { delPeriodo: 0, enBorrador: 0 }, periodos: [] };
  const detalle = (d: Partial<Parameters<typeof atajosDeHoy>[0]>, clave: string) => atajosDeHoy({ ...base, ...d }).find((a) => a.clave === clave)?.detalle;

  it('cada atajo dice lo que hay detrás', () => {
    expect(detalle({ facturas: [factura(1), factura(2)] }, 'cobrar')).toBe('2 facturas por cobrar');
    expect(detalle({ facturas: [factura(1, { tipo: 'PAGAR' }), factura(2, { tipo: 'PAGAR', vence: '2026-12-31' }), factura(3, { tipo: 'PAGAR', vence: '2027-01-15' })] }, 'pagar')).toBe('2 por pagar esta semana');
    expect(detalle({ facturas: [factura(3, { tipo: 'PAGAR', vence: '2027-01-15' })] }, 'pagar')).toBe('1 para más adelante');
    expect(detalle({ polizas: { delPeriodo: 22, enBorrador: 3 } }, 'polizas')).toBe('22 del periodo · 3 en borrador');
    expect(detalle({ periodos: [{ id: 1, nombre: 'Nov', inicio: '2026-11-01', fin: '2026-11-30', cerrado: true }] }, 'cierre')).toBe('Noviembre ya cerrado');
    expect(detalle({ cuentasDeBanco: 0 }, 'banco')).toBe('Falta dar de alta la cuenta');
    expect(atajosDeHoy({ ...base, acceso: { ...TODO, verBanco: false } }).map((a) => a.clave)).not.toContain('banco');
  });

  it('no suma dólares como si fueran pesos', () => {
    expect(sumaPorMoneda([{ importe: 100, moneda: 'MXN' }, { importe: 50.5, moneda: null }, { importe: 20, moneda: 'USD' }])).toEqual({ total: 150.5, otras: [{ moneda: 'USD', total: 20 }] });
  });
});

describe('Portada de Contabilidad · quién ve la nómina', () => {
  const con = (...permissions: string[]) => ({ id: 1, roleKey: 'contabilidad', permissions });
  it('no basta con ver la Mesa: hace falta administrar contabilidad y que la empresa lo permita', () => {
    expect(accesoDeLaPortada(con(PERMISSIONS.CONTABILIDAD_VIEW, PERMISSIONS.ACCOUNTING_MANAGE), true).nomina).toBe(false);
    expect(accesoDeLaPortada(con(PERMISSIONS.CONTABILIDAD_MANAGE), true).nomina).toBe(true);
    expect(accesoDeLaPortada(con(PERMISSIONS.CONTABILIDAD_MANAGE), false).nomina).toBe(false);
  });
  it('coordinación administrativa administra contabilidad y aun así no ve sueldos', () => {
    expect(accesoDeLaPortada({ id: 1, roleKey: 'coord_admin', permissions: [PERMISSIONS.CONTABILIDAD_MANAGE] }, true).nomina).toBe(false);
  });
  it('el super admin tiene todos los botones', () => {
    expect(accesoDeLaPortada({ id: 1, isSuperAdmin: true }, true)).toEqual(TODO);
  });
});
