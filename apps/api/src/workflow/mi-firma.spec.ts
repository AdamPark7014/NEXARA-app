import { BadRequestException } from '@nestjs/common';
import { FIRMA_MAX_DECISIONES, FIRMA_MAX_SEMANAS, armarFirma, lunesDe, rangoDeFirma, type DecisionFirma } from './mi-firma.js';
import { MiFirmaService } from './mi-firma.service.js';

const dec = (extra: Partial<DecisionFirma> & { decididaAt: Date }): DecisionFirma => ({
  status: 'APPROVED',
  pendienteDesde: new Date(extra.decididaAt.getTime() - 3_600_000),
  enNombreDeId: null,
  solicitanteId: 20,
  monto: 1000,
  moneda: 'MXN',
  ...extra,
});

describe('lunesDe', () => {
  it('la semana empieza el lunes', () => {
    expect(lunesDe('2026-11-30')).toBe('2026-11-30'); // lunes
    expect(lunesDe('2026-12-04')).toBe('2026-11-30'); // viernes
    expect(lunesDe('2026-12-06')).toBe('2026-11-30'); // domingo
    expect(lunesDe('2026-12-07')).toBe('2026-12-07');
    expect(lunesDe('2027-01-01')).toBe('2026-12-28'); // cruza el año
  });
});

describe('rangoDeFirma', () => {
  const HOY = '2026-12-04';
  it('sin parámetros: las 8 semanas que terminan en la de hoy', () => {
    const r = rangoDeFirma({}, HOY);
    expect(r).toMatchObject({ ok: true, desde: '2026-10-12', hasta: '2026-12-06' });
    expect((r as any).semanas).toHaveLength(8);
    expect((r as any).semanas[7]).toBe('2026-11-30');
  });
  it('redondea a semanas completas, lunes a domingo', () => {
    const r = rangoDeFirma({ desde: '2026-11-25', hasta: '2026-12-02' }, HOY);
    expect(r).toMatchObject({ ok: true, desde: '2026-11-23', hasta: '2026-12-06', semanas: ['2026-11-23', '2026-11-30'] });
  });
  it('acepta una sola semana y un «hasta» futuro', () => {
    expect(rangoDeFirma({ desde: '2026-12-04', hasta: '2026-12-04' }, HOY)).toMatchObject({ ok: true, semanas: ['2026-11-30'] });
    expect(rangoDeFirma({ hasta: '2026-12-20' }, HOY)).toMatchObject({ ok: true, hasta: '2026-12-20' });
  });
  it('rechaza fechas ilegibles o al revés', () => {
    expect(rangoDeFirma({ desde: 'ayer' }, HOY)).toMatchObject({ ok: false });
    expect(rangoDeFirma({ hasta: '2026-02-30' }, HOY)).toMatchObject({ ok: false });
    expect(rangoDeFirma({ desde: '2026-12-05', hasta: '2026-12-01' }, HOY)).toMatchObject({ ok: false });
    expect(rangoDeFirma({ desde: 20261204 as any }, HOY)).toMatchObject({ ok: false });
  });
  it(`tope de ${FIRMA_MAX_SEMANAS} semanas`, () => {
    const justo = rangoDeFirma({ desde: '2026-06-08', hasta: '2026-12-06' }, HOY) as any; // 26 semanas exactas
    expect(justo.ok).toBe(true);
    expect(justo.semanas).toHaveLength(26);
    expect(rangoDeFirma({ desde: '2026-06-01', hasta: '2026-12-06' }, HOY)).toMatchObject({ ok: false });
  });
});

describe('armarFirma', () => {
  const SEMANAS = ['2026-11-23', '2026-11-30', '2026-12-07'];

  it('cuenta por semana de México: el domingo a las 23:30 sigue en su semana aunque en UTC ya sea lunes', () => {
    const domingoNoche = dec({ decididaAt: new Date('2026-12-07T05:30:00Z') }); // dom 06-12 23:30 México
    const lunesMadrugada = dec({ decididaAt: new Date('2026-12-07T06:30:00Z') }); // lun 07-12 00:30 México
    const r = armarFirma([domingoNoche, lunesMadrugada], SEMANAS);
    expect(r.semanas.map((s) => [s.semana, s.aprobadas])).toEqual([
      ['2026-11-23', 0],
      ['2026-11-30', 1],
      ['2026-12-07', 1],
    ]);
    expect(r.semanas[1].hasta).toBe('2026-12-06');
  });

  it('separa aprobadas y rechazadas con sus montos en pesos', () => {
    const t = new Date('2026-12-02T18:00:00Z');
    const r = armarFirma(
      [
        dec({ decididaAt: t, monto: 1500.5 }),
        dec({ decididaAt: t, monto: 2000 }),
        dec({ decididaAt: t, status: 'REJECTED', monto: 800.25 }),
      ],
      SEMANAS,
    );
    expect(r.semanas[1]).toMatchObject({ aprobadas: 2, rechazadas: 1, montoAprobado: 3500.5, montoRechazado: 800.25 });
    expect(r.totales).toMatchObject({ aprobadas: 2, rechazadas: 1, montoAprobado: 3500.5, montoRechazado: 800.25 });
  });

  it('lo sin importe y lo de otra moneda se cuentan aparte, sin mezclar monedas', () => {
    const t = new Date('2026-12-02T18:00:00Z');
    const r = armarFirma(
      [dec({ decididaAt: t, monto: null }), dec({ decididaAt: t, monto: 500, moneda: 'USD' }), dec({ decididaAt: t, monto: 100, moneda: 'mxn' })],
      SEMANAS,
    );
    expect(r.totales).toMatchObject({ aprobadas: 3, montoAprobado: 100, sinMonto: 1, otraMoneda: 1 });
  });

  it('personas destrabadas (solo aprobadas, sin repetir), «en nombre de» y espera promedio', () => {
    const t = new Date('2026-12-02T18:00:00Z');
    const r = armarFirma(
      [
        dec({ decididaAt: t, solicitanteId: 20, pendienteDesde: new Date(t.getTime() - 2 * 3_600_000) }),
        dec({ decididaAt: t, solicitanteId: 20, enNombreDeId: 1, pendienteDesde: new Date(t.getTime() - 4 * 3_600_000) }),
        dec({ decididaAt: t, solicitanteId: 21, pendienteDesde: new Date(t.getTime() - 3 * 3_600_000) }),
        dec({ decididaAt: t, status: 'REJECTED', solicitanteId: 22 }),
      ],
      SEMANAS,
    );
    expect(r.totales).toMatchObject({ personasDestrabadas: 2, enNombreDe: 1, esperaPromedioHoras: 2.5 });
  });

  it('las semanas sin decisiones salen en ceros y la espera en null; lo fuera del rango no cuenta', () => {
    const fuera = dec({ decididaAt: new Date('2026-09-01T18:00:00Z') });
    const r = armarFirma([fuera], SEMANAS);
    expect(r.semanas).toHaveLength(3);
    expect(r.semanas[0]).toMatchObject({ aprobadas: 0, rechazadas: 0, montoAprobado: 0, esperaPromedioHoras: null, personasDestrabadas: 0 });
    expect(r.totales.aprobadas).toBe(0);
  });

  it('una espera negativa (reloj desfasado) no resta', () => {
    const t = new Date('2026-12-02T18:00:00Z');
    const r = armarFirma([dec({ decididaAt: t, pendienteDesde: new Date(t.getTime() + 3_600_000) })], SEMANAS);
    expect(r.totales.esperaPromedioHoras).toBe(0);
  });
});

describe('MiFirmaService', () => {
  const AHORA = new Date('2026-12-04T18:00:00Z'); // viernes 04-12 12:00 México
  const fila = (id: number, status: string, decidedAt: string, entityId: number, extra: any = {}) => ({
    status,
    createdAt: new Date(new Date(decidedAt).getTime() - 2 * 3_600_000),
    decidedAt: new Date(decidedAt),
    enNombreDeId: null,
    instance: { entityType: 'EXPENSE', entityId, startedById: 20 },
    ...extra,
  });
  function crear(filas: any[]) {
    const findMany = jest.fn(async () => filas);
    const gastos = [
      { id: 1, concepto: 'Gasolina', montoSolicitado: 1200 },
      { id: 2, concepto: 'Casetas', montoSolicitado: 300 },
    ];
    const prisma: any = {
      workflowApproval: { findMany },
      expense: { findMany: jest.fn(async (args: any) => gastos.filter((g) => args.where.id.in.includes(g.id))) },
    };
    return { servicio: new MiFirmaService(prisma), findMany, prisma };
  }

  it('lee solo las decisiones de la persona, de su empresa y del rango en hora de México', async () => {
    const { servicio, findMany } = crear([]);
    await servicio.resumen(3, 7, { desde: '2026-11-30', hasta: '2026-12-06' }, AHORA);
    const args = (findMany.mock.calls[0] as any[])[0];
    expect(args.where).toMatchObject({ decidedById: 3, status: { in: ['APPROVED', 'REJECTED'] }, instance: { companyId: 7 } });
    // lunes 30-11 00:00 México = 06:00 UTC; domingo 06-12 23:59:59.999 México = lunes 07-12 05:59:59.999 UTC
    expect(args.where.decidedAt.gte.toISOString()).toBe('2026-11-30T06:00:00.000Z');
    expect(args.where.decidedAt.lte.toISOString()).toBe('2026-12-07T05:59:59.999Z');
  });

  it('arma la respuesta con montos de los gastos decididos', async () => {
    const { servicio } = crear([
      fila(1, 'APPROVED', '2026-12-02T18:00:00Z', 1),
      fila(2, 'REJECTED', '2026-12-03T18:00:00Z', 2, { enNombreDeId: 1 }),
    ]);
    const r = await servicio.resumen(3, 7, {}, AHORA);
    expect(r).toMatchObject({ desde: '2026-10-12', hasta: '2026-12-06', fuentes: ['workflow'], truncado: false });
    expect(r.semanas).toHaveLength(8);
    expect(r.semanas[7]).toMatchObject({ semana: '2026-11-30', aprobadas: 1, rechazadas: 1, montoAprobado: 1200, montoRechazado: 300, enNombreDe: 1 });
    expect(r.totales).toMatchObject({ aprobadas: 1, rechazadas: 1, esperaPromedioHoras: 2 });
  });

  it('avisa cuando hay más decisiones de las que se leen', async () => {
    const muchas = Array.from({ length: FIRMA_MAX_DECISIONES + 1 }, (_, i) => fila(i, 'APPROVED', '2026-12-02T18:00:00Z', 1));
    const { servicio } = crear(muchas);
    const r = await servicio.resumen(3, 7, {}, AHORA);
    expect(r.truncado).toBe(true);
    expect(r.totales.aprobadas).toBe(FIRMA_MAX_DECISIONES);
  });

  it('rango inválido → 400 sin consultar; sin empresa → error', async () => {
    const { servicio, findMany } = crear([]);
    await expect(servicio.resumen(3, 7, { desde: 'x' }, AHORA)).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.resumen(3, null, {}, AHORA)).rejects.toBeDefined();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('una persona sin decisiones recibe todas las semanas en ceros', async () => {
    const { servicio } = crear([]);
    const r = await servicio.resumen(3, 7, {}, AHORA);
    expect(r.semanas.every((s) => s.aprobadas === 0 && s.rechazadas === 0 && s.esperaPromedioHoras === null)).toBe(true);
    expect(r.totales.esperaPromedioHoras).toBeNull();
  });
});
