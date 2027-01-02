import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { horarioDePlantilla, type FestivoKpi, type TotalesKpi } from './kpis-equipo.js';
import { armarResumenMes, ingresoComoDia, jornadaDelMes, resolverMes, type RangoDelMes } from './resumen-mes.js';
import { ResumenMesService } from './resumen-mes.service.js';

const rangoDe = (mes: string, hoy: string): RangoDelMes => {
  const r = resolverMes(mes, hoy);
  if (!r.ok) throw new Error(r.error);
  return r.rango;
};

describe('resumen-mes · resolverMes', () => {
  it('sin parámetro es el mes de hoy, y el último día que cuenta es hoy', () => {
    expect(resolverMes(undefined, '2026-12-20')).toEqual({
      ok: true,
      rango: { mes: '2026-12', desde: '2026-12-01', hasta: '2026-12-31', enCurso: true, hastaEfectivo: '2026-12-20' },
    });
    expect(resolverMes('  ', '2026-12-20')).toMatchObject({ ok: true, rango: { mes: '2026-12' } });
  });

  it('un mes cerrado llega hasta su último día (también febrero, bisiesto y fin de año)', () => {
    expect(rangoDe('2026-11', '2026-12-20')).toEqual({ mes: '2026-11', desde: '2026-11-01', hasta: '2026-11-30', enCurso: false, hastaEfectivo: '2026-11-30' });
    expect(rangoDe('2026-02', '2026-12-20').hasta).toBe('2026-02-28');
    expect(rangoDe('2024-02', '2026-12-20').hasta).toBe('2024-02-29');
    expect(rangoDe('2025-12', '2026-12-20').hasta).toBe('2025-12-31');
  });

  it('el último día del mes todavía es «en curso»', () => {
    expect(rangoDe('2026-12', '2026-12-31')).toMatchObject({ enCurso: true, hastaEfectivo: '2026-12-31' });
  });

  it('rechaza lo que no es AAAA-MM, un mes futuro y uno anterior a los datos', () => {
    for (const mal of ['2026-13', '2026-00', '26-12', '2026-1', '2026/12', 'diciembre', '2026-12-01']) {
      const r = resolverMes(mal, '2026-12-20');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(/AAAA-MM/);
    }
    expect(resolverMes('2027-01', '2026-12-20')).toEqual({ ok: false, error: 'Ese mes todavía no llega.' });
    expect(resolverMes('2019-12', '2026-12-20').ok).toBe(false);
  });
});

describe('resumen-mes · jornadaDelMes (el «de 144 h»)', () => {
  const oficina = horarioDePlantilla('office_hours'); // L–V, 8 h netas
  const sinFestivos: Record<string, FestivoKpi> = {};

  it('noviembre 2026 (empieza en domingo) tiene 21 días laborables de 8 h = 168 h', () => {
    const j = jornadaDelMes({ rango: rangoDe('2026-11', '2026-12-20'), horario: oficina, festivos: sinFestivos, justificadas: [], ingreso: null });
    expect(j).toEqual({ planMin: 168 * 60, planAlDiaMin: 168 * 60, diasPlan: 21 });
  });

  it('un festivo que no se trabaja y un permiso aprobado quitan su día', () => {
    const festivos: Record<string, FestivoKpi> = { '2026-11-16': { nombre: 'Revolución', trabaja: false, entrada: null, salida: null } };
    const j = jornadaDelMes({ rango: rangoDe('2026-11', '2026-12-20'), horario: oficina, festivos, justificadas: ['2026-11-03', '2026-11-04'], ingreso: null });
    expect(j.diasPlan).toBe(18);
    expect(j.planMin).toBe(18 * 8 * 60);
  });

  it('un festivo con horario propio cuenta con SU jornada, no con la ordinaria', () => {
    const festivos: Record<string, FestivoKpi> = { '2026-11-16': { nombre: 'Guardia', trabaja: true, entrada: '09:00', salida: '13:00' } };
    const j = jornadaDelMes({ rango: rangoDe('2026-11', '2026-12-20'), horario: oficina, festivos, justificadas: [], ingreso: null });
    // 20 días de 8 h y el festivo con su guardia de 4 h.
    expect(j.planMin).toBe(20 * 8 * 60 + 4 * 60);
  });

  it('antes de su ingreso no le tocaba nada', () => {
    const j = jornadaDelMes({ rango: rangoDe('2026-11', '2026-12-20'), horario: oficina, festivos: sinFestivos, justificadas: [], ingreso: '2026-11-16' });
    // 16 al 30 de noviembre: 11 días laborables.
    expect(j.diasPlan).toBe(11);
  });

  it('en el mes en curso, planAlDia llega solo hasta hoy y plan cuenta el mes entero', () => {
    // Hoy es jueves 17-dic-2026: del 1 al 17 hay 13 laborables; el mes tiene 23.
    const j = jornadaDelMes({ rango: rangoDe('2026-12', '2026-12-17'), horario: oficina, festivos: sinFestivos, justificadas: [], ingreso: null });
    expect(j.diasPlan).toBe(23);
    expect(j.planAlDiaMin).toBe(13 * 8 * 60);
    expect(j.planMin).toBe(23 * 8 * 60);
  });

  it('sin horario fijo (dirección 24/7) la jornada es 0', () => {
    const j = jornadaDelMes({ rango: rangoDe('2026-11', '2026-12-20'), horario: horarioDePlantilla('always_on'), festivos: sinFestivos, justificadas: [], ingreso: null });
    expect(j).toEqual({ planMin: 0, planAlDiaMin: 0, diasPlan: 0 });
  });

  it('el ingreso `@db.Date` (medianoche UTC) es el día de calendario, no el día anterior', () => {
    expect(ingresoComoDia(new Date('2026-11-16T00:00:00Z'), new Date('2026-12-20T12:00:00Z'))).toBe('2026-11-16');
    expect(ingresoComoDia(null, new Date())).toBeNull();
  });
});

const totales = (over: Record<string, unknown> = {}) =>
  ({
    minutosLaborados: 6720, // 112 h
    retardos: 1,
    asistenciaPuntual: { esperados: 17, puntuales: 16, pct: 94 },
    entregas: { medidas: 33, aTiempo: 29, tarde: 2, sinEntregar: 2, pctATiempo: 88 },
    ...over,
  }) as unknown as Pick<TotalesKpi, 'minutosLaborados' | 'retardos' | 'asistenciaPuntual' | 'entregas'>;

describe('resumen-mes · armarResumenMes', () => {
  const ahora = new Date('2026-12-20T12:00:00Z');

  it('pone los totales de Desempeño en la forma de la tarjeta (112 de 144 h, 94 %, 31 de 33)', () => {
    const rango = rangoDe('2026-12', '2026-12-17');
    const r = armarResumenMes({ rango, seMide: true, totales: totales(), jornada: { planMin: 144 * 60, planAlDiaMin: 120 * 60, diasPlan: 18 }, ahora });
    expect(r).toMatchObject({
      mes: '2026-12',
      desde: '2026-12-01',
      hasta: '2026-12-31',
      enCurso: true,
      hastaEfectivo: '2026-12-17',
      seMide: true,
      horas: { trabajadas: 112, plan: 144, planAlDia: 120, pctDelMes: 78, pctAlDia: 93 },
      puntualidad: { pct: 94, puntuales: 16, esperados: 17, retardos: 1 },
      actividades: { medidas: 33, terminadas: 31, aTiempo: 29, tarde: 2, sinEntregar: 2, pctATiempo: 88 },
      generadoAt: ahora.toISOString(),
    });
  });

  it('redondea las horas a un decimal y no divide entre cero', () => {
    const r = armarResumenMes({
      rango: rangoDe('2026-11', '2026-12-20'),
      seMide: true,
      totales: totales({ minutosLaborados: 100 }),
      jornada: { planMin: 0, planAlDiaMin: 0, diasPlan: 0 },
      ahora,
    });
    expect(r.horas).toEqual({ trabajadas: 1.7, trabajadasMin: 100, plan: 0, planAlDia: 0, pctDelMes: null, pctAlDia: null });
  });

  it('una cuenta que no se mide vuelve sin cifras (la pantalla no inventa ceros)', () => {
    const r = armarResumenMes({ rango: rangoDe('2026-11', '2026-12-20'), seMide: false, totales: null, jornada: null, ahora });
    expect(r).toMatchObject({ seMide: false, horas: null, puntualidad: null, actividades: null, mes: '2026-11' });
  });

  it('un mes sin entregas ni días que medir deja los porcentajes en null', () => {
    const r = armarResumenMes({
      rango: rangoDe('2026-11', '2026-12-20'),
      seMide: true,
      totales: totales({
        minutosLaborados: 0,
        retardos: 0,
        asistenciaPuntual: { esperados: 0, puntuales: 0, pct: null },
        entregas: { medidas: 0, aTiempo: 0, tarde: 0, sinEntregar: 0, pctATiempo: null },
      }),
      jornada: null,
      ahora,
    });
    expect(r.puntualidad?.pct).toBeNull();
    expect(r.actividades).toMatchObject({ medidas: 0, terminadas: 0, pctATiempo: null });
  });
});

describe('ResumenMesService', () => {
  const ahora = new Date('2026-12-20T12:00:00Z');
  const viewer = { id: 20, roleKey: 'ing_campo', email: 'ana@nexara.com.mx' };
  const mios = (over: Record<string, unknown> = {}) => ({
    seMide: true,
    horario: horarioDePlantilla('office_hours'),
    totales: totales(),
    dias: [],
    festivos: {},
    justificadas: [],
    fechaIngreso: null,
    ...over,
  });

  it('pide a KpisEquipoService el mes completo y arma la tarjeta con su jornada', async () => {
    const getMios = jest.fn().mockResolvedValue(mios());
    const r = await new ResumenMesService({ getMios } as any).resumen(viewer, 7, '2026-11', ahora);
    expect(getMios).toHaveBeenCalledWith(viewer, 7, { desde: '2026-11-01', hasta: '2026-11-30' }, ahora);
    expect(r.horas).toMatchObject({ trabajadas: 112, plan: 168, planAlDia: 168 });
    expect(r.enCurso).toBe(false);
  });

  it('sin mes es el actual (en hora de México)', async () => {
    const getMios = jest.fn().mockResolvedValue(mios());
    const r = await new ResumenMesService({ getMios } as any).resumen(viewer, 7, undefined, new Date('2026-12-01T02:00:00Z'));
    // 02:00 UTC del 1-dic = 20:00 del 30-nov en México.
    expect(r.mes).toBe('2026-11');
    expect(getMios.mock.calls[0][2]).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
  });

  it('exige empresa activa y un mes válido, antes de leer nada', async () => {
    const getMios = jest.fn();
    const svc = new ResumenMesService({ getMios } as any);
    await expect(svc.resumen(viewer, null, '2026-11', ahora)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.resumen(viewer, 7, '2027-02', ahora)).rejects.toBeInstanceOf(BadRequestException);
    await expect(svc.resumen(viewer, 7, 'ayer', ahora)).rejects.toBeInstanceOf(BadRequestException);
    expect(getMios).not.toHaveBeenCalled();
  });

  it('una cuenta que no se mide responde seMide:false', async () => {
    const getMios = jest.fn().mockResolvedValue({ seMide: false });
    const r = await new ResumenMesService({ getMios } as any).resumen({ id: 30, roleKey: 'rh', email: 'rh@x.mx' }, 7, '2026-11', ahora);
    expect(r).toMatchObject({ seMide: false, horas: null, puntualidad: null, actividades: null });
  });

  it('descuenta de la jornada lo que ya sabe el cálculo: permisos y festivos', async () => {
    const getMios = jest.fn().mockResolvedValue(
      mios({
        justificadas: ['2026-11-03'],
        festivos: { '2026-11-16': { nombre: 'Revolución', trabaja: false, entrada: null, salida: null } },
      }),
    );
    const r = await new ResumenMesService({ getMios } as any).resumen(viewer, 7, '2026-11', ahora);
    // 21 laborables menos el festivo y el permiso = 19 días de 8 h.
    expect(r.horas?.plan).toBe(152);
  });
});
