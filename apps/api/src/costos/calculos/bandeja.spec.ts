import { diasDe, rangoDe, relojPorActividad } from './bandeja';

const sesion = (id: number, activityId: number, userId: number, de: string, a: string, endReason = 'FIN') => ({
  id, activityId, userId, startedAt: new Date(de), endedAt: new Date(a), endReason,
});

describe('el periodo de la bandeja', () => {
  it('«Este mes» va del día 1 a medianoche de México al último instante del mes', () => {
    const r = rangoDe('este-mes', new Date('2026-12-24T13:00:00Z'));
    expect(r.desde?.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(r.hasta?.toISOString()).toBe('2027-01-01T05:59:59.999Z');
    expect(r.mes).toEqual({ anio: 2026, mes: 12 });
  });

  it('la tarde del 31 sigue siendo su mes aunque en el servidor ya sea el siguiente', () => {
    expect(rangoDe('este-mes', new Date('2026-12-01T03:00:00Z')).mes).toEqual({ anio: 2026, mes: 11 });
  });

  it('«Mes anterior» de enero es diciembre del año pasado', () => {
    const r = rangoDe('mes-anterior', new Date('2027-01-05T18:00:00Z'));
    expect(r.mes).toEqual({ anio: 2026, mes: 12 });
    expect(r.hasta?.toISOString()).toBe('2027-01-01T05:59:59.999Z');
  });

  it('«Todo» no recorta nada', () => {
    expect(rangoDe('todo', new Date())).toEqual({ desde: null, hasta: null, mes: null });
  });
});

describe('el reloj de una actividad', () => {
  it('junta a quienes la trabajaron, de quien más horas puso a quien menos', () => {
    const r = relojPorActividad([
      sesion(1, 50, 7, '2026-12-15T15:00:00Z', '2026-12-15T16:00:00Z'),
      sesion(2, 50, 8, '2026-12-15T15:00:00Z', '2026-12-15T18:00:00Z'),
    ]).get(50)!;
    expect(r).toMatchObject({ horas: 4, personas: [8, 7], dias: 1, costo: null });
    expect(r.inicio.toISOString()).toBe('2026-12-15T15:00:00.000Z');
    expect(r.fin.toISOString()).toBe('2026-12-15T18:00:00.000Z');
  });

  it('la que el sistema cerró sola termina a la hora que se le cuenta, no a medianoche', () => {
    const r = relojPorActividad([sesion(1, 50, 7, '2026-12-15T15:00:00Z', '2026-12-16T05:59:00Z', 'CORTE_DIA')]).get(50)!;
    expect(r.horas).toBe(8);
    expect(r.fin.toISOString()).toBe('2026-12-15T23:00:00.000Z');
  });

  it('con tarifas dice lo que cuesta y cuántas horas valen cero por falta de sueldo', () => {
    const r = relojPorActividad(
      [sesion(1, 50, 7, '2026-12-15T15:00:00Z', '2026-12-15T17:00:00Z'), sesion(2, 50, 8, '2026-12-15T15:00:00Z', '2026-12-15T16:00:00Z')],
      (userId) => (userId === 7 ? 125.5 : 0),
    ).get(50)!;
    expect(r).toMatchObject({ costo: 251, horasSinTarifa: 1 });
  });

  it('dice de qué día a qué día fue', () => {
    const uno = relojPorActividad([sesion(1, 50, 7, '2026-12-16T01:00:00Z', '2026-12-16T03:00:00Z')]).get(50)!;
    // Las 7 de la noche del 15 en México.
    expect(diasDe(uno)).toEqual({ dia: '2026-12-15', ultimoDia: '2026-12-15' });
    const dos = relojPorActividad([
      sesion(1, 50, 7, '2026-12-15T15:00:00Z', '2026-12-15T17:00:00Z'),
      sesion(2, 50, 7, '2026-12-18T15:00:00Z', '2026-12-18T17:00:00Z'),
    ]).get(50)!;
    expect(diasDe(dos)).toEqual({ dia: '2026-12-15', ultimoDia: '2026-12-18' });
  });
});
