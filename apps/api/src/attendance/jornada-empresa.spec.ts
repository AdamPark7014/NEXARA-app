import { expectedEndHm, expectedStartHm, graciaMinGuardada, isLateVsSchedule } from './attendance-hybrid.match';
import { horarioDePersona, horarioDePlantilla } from '../me/kpis-equipo';

/** Ola 2: la jornada de la empresa es el respaldo de quien no tiene horario propio. */
describe('jornada de la empresa', () => {
  const jornada = { entrada: '09:00', salida: '17:00', graciaMin: 10 };

  it('sin jornada de empresa todo sigue igual (10:00, 18:00, 15 min)', () => {
    expect(expectedStartHm('office_hours')).toBe('10:00');
    expect(expectedEndHm('office_hours')).toBe('18:00');
    expect(graciaMinGuardada(null)).toBe(15);
  });

  it('la jornada de la empresa manda sobre la de fábrica', () => {
    expect(expectedStartHm('office_hours', null, jornada)).toBe('09:00');
    expect(expectedEndHm('office_hours', jornada)).toBe('17:00');
    expect(graciaMinGuardada(null, jornada)).toBe(10);
  });

  it('el horario propio de la persona manda sobre la empresa', () => {
    expect(expectedStartHm('office_hours', '08:00', jornada)).toBe('08:00');
    expect(horarioDePersona('office_hours', { horaEntrada: '08:30' }, jornada).entrada).toBe('08:30');
  });

  it('24/7 y visitante siguen sin horario', () => {
    expect(expectedStartHm('24_7', null, jornada)).toBeNull();
  });

  it('el retardo se mide contra la entrada y la tolerancia de la empresa', () => {
    // 09:12 de México = 15:12 UTC (diciembre, UTC-6).
    expect(isLateVsSchedule('2026-12-07T15:12:00.000Z', 'office_hours', { jornada })).toBe(true);
    expect(isLateVsSchedule('2026-12-07T15:08:00.000Z', 'office_hours', { jornada })).toBe(false);
    expect(isLateVsSchedule('2026-12-07T15:12:00.000Z', 'office_hours')).toBe(false);
  });

  it('la plantilla de KPIs usa la jornada de la empresa', () => {
    const h = horarioDePlantilla('office_hours', jornada);
    expect(h).toMatchObject({ entrada: '09:00', salida: '17:00', graciaMin: 10 });
  });
});
