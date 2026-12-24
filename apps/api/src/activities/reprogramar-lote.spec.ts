import { diasDeBusqueda, fechaNueva, idsDelLote, relojEn, siguienteDiaLaborable } from './reprogramar-lote';

const TZ = 'America/Mexico_City';

describe('reprogramar no cumplidas en lote: reglas', () => {
  it('el siguiente día laborable salta el domingo', () => {
    expect(siguienteDiaLaborable('2026-12-21')).toBe('2026-12-22'); // lunes → martes
    expect(siguienteDiaLaborable('2026-12-19')).toBe('2026-12-21'); // sábado → lunes
    expect(siguienteDiaLaborable('2026-12-31')).toBe('2027-01-01');
  });

  it('también se salta los festivos en que no se trabaja, aunque se junten con el domingo', () => {
    expect(siguienteDiaLaborable('2026-12-24', ['2026-12-25'])).toBe('2026-12-26');
    expect(siguienteDiaLaborable('2026-12-24', ['2026-12-25', '2026-12-26'])).toBe('2026-12-28');
    const nueva = fechaNueva(null, new Date('2026-12-23T15:00:00Z'), new Date('2026-12-24T18:00:00Z'), TZ, ['2026-12-25'])!;
    expect(nueva.toISOString()).toBe('2026-12-26T15:00:00.000Z');
  });

  it('sin fecha: siguiente día laborable a la misma hora que tenía', () => {
    const original = new Date('2026-12-18T16:30:00Z'); // 10:30 en México
    const ahora = new Date('2026-12-20T18:00:00Z'); // domingo 12:00 en México
    const nueva = fechaNueva(null, original, ahora, TZ)!;
    expect(nueva.toISOString()).toBe('2026-12-21T16:30:00.000Z');
    expect(relojEn(nueva, TZ)).toEqual({ hora: 10, minuto: 30 });
  });

  it('de noche en México ya cuenta el día de México, no el del servidor', () => {
    const original = new Date('2026-12-18T15:00:00Z'); // 9:00
    const ahora = new Date('2026-12-23T05:00:00Z'); // martes 22, 23:00 en México
    expect(fechaNueva(undefined, original, ahora, TZ)!.toISOString()).toBe('2026-12-23T15:00:00.000Z');
  });

  it('con día: ese día a su hora; sin hora original, a las 9:00', () => {
    const ahora = new Date('2026-12-20T18:00:00Z');
    expect(fechaNueva('2026-12-24', new Date('2026-12-18T22:15:00Z'), ahora, TZ)!.toISOString()).toBe(
      '2026-12-24T22:15:00.000Z',
    );
    expect(fechaNueva('2026-12-24', null, ahora, TZ)!.toISOString()).toBe('2026-12-24T15:00:00.000Z');
  });

  it('fecha completa se respeta; basura da null', () => {
    const ahora = new Date('2026-12-20T18:00:00Z');
    expect(fechaNueva('2026-12-22T20:00:00.000Z', null, ahora, TZ)!.toISOString()).toBe('2026-12-22T20:00:00.000Z');
    expect(fechaNueva('mañana', null, ahora, TZ)).toBeNull();
    expect(fechaNueva(42, null, ahora, TZ)).toBeNull();
  });

  it('ids limpios, sin repetir; días acotados', () => {
    expect(idsDelLote([3, '3', 4, -1, 0, 'x', 2.5, 7])).toEqual([3, 4, 7]);
    expect(idsDelLote('3')).toEqual([]);
    expect(diasDeBusqueda(undefined)).toBe(14);
    expect(diasDeBusqueda('500')).toBe(60);
    expect(diasDeBusqueda('7')).toBe(7);
  });
});
