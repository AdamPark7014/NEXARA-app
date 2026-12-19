import { estandarDeLectura } from '../../activities/tiempo-entrega';
import { limpiarComplejidad } from '../complejidad/complejidad-ia';
import { complejidadPorRegla } from '../complejidad/regla-complejidad';
import { estandarPorPartidas, limpiarPartidas, usarPartidas } from './partidas-trabajo';

// Adam, 18-12-2026: «que no les dé 10 minutos para pintar paredes y ponchar nodos de red».
describe('tiempo de varios trabajos en una actividad', () => {
  // Lo que capturó la cuadrilla en IPADE y salió en 10 min («2 metros de tubería × 4 min»).
  const ipade = {
    coreKind: 'tarea',
    ticketTypeCustom: 'Instalación',
    titulo: 'pintado y ponchado de nodos',
    indicaciones:
      'pintado de muro de una superficie de 7 mts de alto x 2.5 ancho y peinado,rematado y testeo de 2 nodos en site y ponchado de 2 Jack con la colocación de dos faceplate',
  };
  const leidas = [
    { trabajo: 'pintura_m2', cantidad: 17.5, detalle: 'Pintar muro 7 × 2.5 m' },
    { trabajo: 'rematado', cantidad: 4, detalle: 'Rematar y probar 2 nodos y 2 jacks' },
    { trabajo: 'faceplate', cantidad: 2, detalle: 'Colocar faceplates' },
  ];

  it('el caso de IPADE suma cada trabajo: casi 4 h, no 10 min', () => {
    const r = estandarDeLectura(ipade, { complejidad: 'ESTANDAR', cantidad: 2, partidas: leidas }, { quedaDeJornadaMin: 10 });
    expect(r.totalMin).toBe(235);
    expect(r.desglose.map((d) => d.minutos)).toEqual([30, 105, 80, 20]);
    expect(r.supuestos).toEqual([]);
  });

  it('sin la lectura por trabajos sigue como antes (para comparar)', () => {
    const r = estandarDeLectura(ipade, { complejidad: 'ESTANDAR', cantidad: 2 }, {});
    expect(r.totalMin).toBe(10);
  });

  it('lo vago se supone y queda escrito: «pintura y rematado de nodos»', () => {
    const r = estandarPorPartidas([
      { trabajo: 'pintura_muro', cantidad: null, detalle: 'Pintura' },
      { trabajo: 'rematado', cantidad: null, detalle: 'Rematado de nodos' },
    ]);
    expect(r.totalMin).toBe(110);
    expect(r.supuestos).toHaveLength(2);
    expect(r.supuestos[0]).toContain('se cuenta 1 muro');
  });

  it('el ejemplo de Adam: 4 paredes y 5 nodos ponchados y rematados', () => {
    const r = estandarPorPartidas([
      { trabajo: 'pintura_muro', cantidad: 4, detalle: '' },
      { trabajo: 'rematado', cantidad: 5, detalle: '' },
    ]);
    expect(r.totalMin).toBe(30 + 240 + 100);
  });

  it('más de 12 h se topa y avisa que conviene en varios días', () => {
    const r = estandarPorPartidas([{ trabajo: 'pintura_m2', cantidad: 200, detalle: 'Bodega' }]);
    expect(r.totalMin).toBe(720);
    expect(r.topado).toBe(true);
  });

  it('una sola partida que la tabla del tipo ya mide sigue con la tabla', () => {
    expect(usarPartidas([{ trabajo: 'dispositivo', cantidad: 4, detalle: '' }], ['dispositivos', 'jornadas'])).toBe(false);
    expect(usarPartidas([{ trabajo: 'pintura_m2', cantidad: 4, detalle: '' }], ['dispositivos'])).toBe(true);
    expect(usarPartidas([], ['dispositivos'])).toBe(false);
  });

  it('limpia lo que devuelve la IA: trabajos desconocidos fuera, medidas con decimales', () => {
    expect(
      limpiarPartidas([
        { trabajo: 'pintura_m2', cantidad: 17.54, detalle: '  muro  ' },
        { trabajo: 'volar', cantidad: 3, detalle: 'x' },
        { trabajo: 'rematado', cantidad: -1, detalle: 'nodos' },
      ]),
    ).toEqual([
      { trabajo: 'pintura_m2', cantidad: 17.5, detalle: 'muro' },
      { trabajo: 'rematado', cantidad: null, detalle: 'nodos' },
    ]);
    expect(limpiarComplejidad({ complejidad: 'ESTANDAR', motivo: 'x', cantidad: null, destino: null, partidas: leidas })?.partidas).toHaveLength(3);
  });

  it('pintar o ponchar nunca es rutina: lo lee la IA', () => {
    expect(complejidadPorRegla({ coreKind: 'tarea', titulo: 'Limpieza y pintura de site' })).toBeNull();
  });
});
