import {
  dentroDeLaVentana,
  fechaValida,
  horaValida,
  limpiarMotivo,
  publica,
  puedeDecidirSolicitud,
  saleEnSuBandeja,
  salidaDeLaJornada,
  type OpcionInterna,
} from './correcciones-reglas';
import { deTu, estadoDe } from './correcciones.service';

const min = 60_000;
const ahora = new Date('2026-12-24T18:00:00.000Z');
const luis = { id: 7, roleKey: 'dir_operaciones', email: 'luis@prueba.test' };
const christian = { id: 1, roleKey: 'ceo', email: 'jefe@prueba.test' };
const tere = { id: 9, roleKey: 'rh', email: 'rh@prueba.test' };

describe('correcciones: reglas', () => {
  it('uno deshace solo durante 10 minutos', () => {
    expect(dentroDeLaVentana(new Date(ahora.getTime() - 9 * min), ahora)).toBe(true);
    expect(dentroDeLaVentana(new Date(ahora.getTime() - 11 * min), ahora)).toBe(false);
    expect(dentroDeLaVentana(new Date(ahora.getTime() + 30 * min), ahora)).toBe(false);
    expect(dentroDeLaVentana(null, ahora)).toBe(false);
  });

  it('lee la hora y la fecha, y rechaza lo que no existe', () => {
    expect(horaValida('9:05')).toBe('09:05');
    expect(horaValida('18:30:00')).toBe('18:30');
    expect(horaValida('24:00')).toBeNull();
    expect(horaValida('')).toBeNull();
    expect(fechaValida('2026-12-24')).toBe('2026-12-24');
    expect(fechaValida('2026-02-30')).toBeNull();
  });

  it('una salida más temprano que la entrada es del día siguiente', () => {
    const entrada = new Date('2026-12-24T04:00:00.000Z'); // 22:00 del 23 en México
    expect(salidaDeLaJornada('2026-12-23', '06:00', entrada).toISOString()).toBe('2026-12-24T12:00:00.000Z');
    expect(salidaDeLaJornada('2026-12-23', '23:00', entrada).toISOString()).toBe('2026-12-24T05:00:00.000Z');
  });

  it('nadie decide lo suyo; dirección siempre puede; RH, solo si le toca', () => {
    const s = { personaId: 20, decidenIds: [7] };
    expect(puedeDecidirSolicitud(luis, s)).toBe(true);
    expect(puedeDecidirSolicitud(christian, s)).toBe(true);
    expect(puedeDecidirSolicitud(tere, s)).toBe(false);
    expect(puedeDecidirSolicitud({ ...christian, id: 20 }, s)).toBe(false);
  });

  it('a dirección le sale lo ajeno solo si nadie contestó en 2 horas, y lo vencido a nadie', () => {
    const s = { personaId: 20, decidenIds: [7], createdAt: new Date(ahora.getTime() - 30 * min), venceAt: null };
    expect(saleEnSuBandeja(luis, s, ahora)).toBe(true);
    expect(saleEnSuBandeja(christian, s, ahora)).toBe(false);
    expect(saleEnSuBandeja(christian, { ...s, createdAt: new Date(ahora.getTime() - 121 * min) }, ahora)).toBe(true);
    expect(saleEnSuBandeja(luis, { ...s, venceAt: new Date(ahora.getTime() - 1) }, ahora)).toBe(false);
    expect(estadoDe({ estado: 'PENDIENTE', venceAt: new Date(ahora.getTime() - 1) }, ahora)).toBe('vencida');
  });

  it('lo interno no viaja al teléfono y el motivo se limpia', () => {
    const o = { clave: 'x', titulo: 'X', decidenIds: [1], tituloParaQuienDecide: 'Y', venceAt: null } as unknown as OpcionInterna;
    expect(Object.keys(publica(o))).toEqual(['clave', 'titulo']);
    expect(limpiarMotivo('  me   equivoqué ')).toBe('me equivoqué');
    expect(deTu('Reabrir su salida de «Ver su equipo»')).toBe('Reabrir tu salida de «Ver su equipo»');
  });
});
