import { administraAusencias, chocan, diasQueCuentan, esFechaReal, horasDePermiso, puedeConAusenciaDe, rangosDeFechas } from './ausencias-reglas.js';

describe('vacaciones y permisos: reglas', () => {
  it('junta días sueltos en tramos seguidos, sin repetir y cruzando el año', () => {
    expect(rangosDeFechas(['2027-01-01', '2026-12-31', '2026-12-24', '2026-12-24'])).toEqual([
      { desde: '2026-12-24', hasta: '2026-12-24' },
      { desde: '2026-12-31', hasta: '2027-01-01' },
    ]);
  });
  it('descuenta solo sus días de trabajo, sin festivos', () => {
    // vie 25 (festivo) a mar 29: lunes y martes
    const f = ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'];
    expect(diasQueCuentan(f, [1, 2, 3, 4, 5], new Set(['2026-12-25']))).toBe(2);
    expect(diasQueCuentan(['2026-12-26'], [1, 2, 3, 4, 5], new Set())).toBe(1);
  });
  it('administran los perfiles altos y RH; RH no lo suyo', () => {
    expect(administraAusencias({ id: 1, roleKey: 'ceo' })).toBe(true);
    expect(administraAusencias({ id: 69, roleKey: 'rh' })).toBe(true);
    expect(administraAusencias({ id: 8, roleKey: 'coord_operaciones' })).toBe(false);
    expect(administraAusencias(null)).toBe(false);
    expect(puedeConAusenciaDe({ id: 69, roleKey: 'rh' }, 69)).toBe(false);
    expect(puedeConAusenciaDe({ id: 69, roleKey: 'rh' }, 5)).toBe(true);
    expect(puedeConAusenciaDe({ id: 1, roleKey: 'ceo' }, 1)).toBe(true);
  });
  it('fechas y horas', () => {
    expect(esFechaReal('2026-02-30')).toBe(false);
    expect(horasDePermiso(null, '')).toEqual({ horas: null, error: null });
    expect(horasDePermiso('15:00', '13:00').error).toMatch(/después/);
    expect(chocan({ horaDesde: '10:00', horaHasta: '12:00' }, { horaDesde: '12:00', horaHasta: '13:00' })).toBe(false);
    expect(chocan({ horaDesde: '10:00', horaHasta: '12:00' }, {})).toBe(true);
  });
});
