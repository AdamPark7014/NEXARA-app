import { armarReporte, cifrasDeViatico, mesMexico, rangoReporte, type ViaticoParaReporte } from './reporte-viaticos.js';

const v = (p: Partial<ViaticoParaReporte>): ViaticoParaReporte => ({
  id: 1, usuarioId: 1, nombre: 'Antonio', estatus: 'Pagado', fechaSolicitud: '2026-12-10T18:00:00Z',
  montoSolicitado: 1000, montoAprobado: null, montoComprobado: null, tickets: [], ...p,
});

describe('reporte de viáticos', () => {
  it('pagado con tickets: comprobado sin rechazados, en revisión y lo que falta', () => {
    const x = cifrasDeViatico(v({
      montoAprobado: 800,
      tickets: [{ estado: 'APROBADO', monto: 300 }, { estado: 'PENDIENTE', monto: 200 }, { estado: 'RECHAZADO', monto: 999 }],
    }));
    expect(x).toMatchObject({ solicitado: 100000, aprobado: 80000, noAprobado: 20000, comprobado: 50000, enRevision: 20000, porComprobar: 30000, excedente: 0 });
  });

  it('sin tickets usa la comprobación vieja; el excedente no se resta de lo que falta', () => {
    expect(cifrasDeViatico(v({ montoComprobado: 1200 }))).toMatchObject({ comprobado: 120000, porComprobar: 0, excedente: 20000 });
  });

  it('pendiente y rechazado no cuentan como entregados', () => {
    expect(cifrasDeViatico(v({ estatus: 'Pendiente' }))).toMatchObject({ aprobado: 0, enTramite: 100000, porComprobar: 0 });
    expect(cifrasDeViatico(v({ estatus: 'Rechazado' }))).toMatchObject({ aprobado: 0, noAprobado: 100000, enTramite: 0 });
  });

  it('suma por persona y por mes (día de México) y ordena por lo que falta', () => {
    const r = armarReporte([
      v({ id: 1, usuarioId: 1, nombre: 'Antonio', montoSolicitado: 1000, tickets: [{ estado: 'APROBADO', monto: 500 }] }),
      v({ id: 2, usuarioId: 2, nombre: 'Luis', montoSolicitado: 470, fechaSolicitud: '2026-12-01T05:00:00Z', tickets: [{ estado: 'APROBADO', monto: 470 }] }),
      v({ id: 3, usuarioId: 1, nombre: 'Antonio', montoSolicitado: 200, estatus: 'Pendiente' }),
    ], '2026-11-01', '2026-12-31');
    expect(r.totales).toMatchObject({ viaticos: 3, solicitado: 1670, aprobado: 1470, comprobado: 970, porComprobar: 500, enTramite: 200, porcentaje: 66 });
    expect(r.personas.map((p) => [p.nombre, p.porComprobar])).toEqual([['Antonio', 500], ['Luis', 0]]);
    // 01-12 05:00 UTC es todavía 30-11 en México.
    expect(r.meses.map((m) => [m.mes, m.viaticos])).toEqual([['2026-11', 1], ['2026-12', 2]]);
    expect(mesMexico('2026-12-01T05:00:00Z')).toBe('2026-11');
  });

  it('rango: mes en curso por omisión, un mes entero o fechas, con el día de México', () => {
    const hoy = new Date('2026-12-19T03:00:00Z'); // 18-12 en México
    expect(rangoReporte({}, hoy)).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-18' });
    const feb = rangoReporte({ mes: '2026-02' }, hoy);
    expect([feb.desde, feb.hasta]).toEqual(['2026-02-01', '2026-02-28']);
    const r = rangoReporte({ desde: '2026-12-10', hasta: '2026-12-01' }, hoy);
    expect([r.desde, r.hasta]).toEqual(['2026-12-01', '2026-12-10']);
    expect(r.inicio.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(r.fin.toISOString()).toBe('2026-12-11T06:00:00.000Z');
    expect(() => rangoReporte({ desde: '2020-01-01', hasta: '2026-12-01' }, hoy)).toThrow('2 años');
  });
});
