import { destinosDe, detectarPedidoCompartir, detectarPedidoDocumento, periodoDe } from './pedido-documento.js';
import { detectarIntencion } from '../intenciones.js';
import { preguntaLimpia } from '../texto.js';

const AHORA = new Date('2026-12-19T20:00:00Z'); // sábado 19-dic, 14:00 en México

describe('Nexi: pedido de PDF (sin IA)', () => {
  it('el pedido de Adam: tema, periodo por omisión y «por este medio»', () => {
    const p = detectarPedidoDocumento('Haz un PDF de resumen de lo que se ha trabajado en IPADE y compártelo por este medio', AHORA);
    expect(p?.tema).toBe('ipade');
    expect(p?.periodo.texto).toBe('últimos 90 días');
    expect(p?.destinos).toEqual([{ tipo: 'aqui' }]);
  });

  it('en privado, a una persona, en un chat y en mis documentos', () => {
    expect(detectarPedidoDocumento('hazme un resumen de lo trabajado en IPADE y compártelo en privado', AHORA)?.destinos).toEqual([{ tipo: 'privado' }]);
    expect(detectarPedidoDocumento('hazme un informe de lo trabajado en IPADE y mándaselo en privado a Raúl', AHORA)?.destinos).toEqual([
      { tipo: 'persona', nombre: 'raul' },
    ]);
    expect(detectarPedidoDocumento('arma un pdf de lo trabajado en IPADE y compártelo en el chat de obras', AHORA)?.destinos).toEqual([
      { tipo: 'canal', nombre: 'obras' },
    ]);
    expect(detectarPedidoDocumento('arma un pdf de lo trabajado en IPADE y compártelo en #Obras-Puebla', AHORA)?.destinos).toEqual([
      { tipo: 'canal', nombre: 'Obras-Puebla' },
    ]);
    expect(
      detectarPedidoDocumento('haz un pdf de lo trabajado en IPADE y déjamelo en el módulo de documentos en mis documentos', AHORA)?.destinos,
    ).toEqual([{ tipo: 'mis-documentos' }]);
  });

  it('periodo en palabras, sin pegarse al tema', () => {
    const p = detectarPedidoDocumento('genera un reporte de lo trabajado en IPADE Santa Fe del mes pasado', AHORA);
    expect(p?.tema).toBe('ipade santa fe');
    expect(p?.periodo.texto).toBe('el mes pasado');
    expect(p?.periodo.desde?.toISOString()).toBe('2026-11-01T06:00:00.000Z');
    expect(p?.periodo.hasta.toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(periodoDe('esta semana', AHORA).desde?.toISOString()).toBe('2026-12-14T06:00:00.000Z');
    expect(periodoDe('ultimos 7 dias', AHORA).desde?.toISOString()).toBe('2026-12-13T06:00:00.000Z');
    expect(periodoDe('de todo el historial', AHORA).desde).toBeNull();
  });

  it('no confunde preguntas comunes con un pedido de PDF', () => {
    expect(detectarPedidoDocumento('¿cómo saco el pdf de una cotización?', AHORA)).toBeNull();
    expect(detectarPedidoDocumento('mis pendientes de hoy', AHORA)).toBeNull();
    expect(detectarPedidoDocumento('haz un pdf', AHORA)).toBeNull();
  });

  it('compartir el último PDF', () => {
    expect(detectarPedidoCompartir('Compártelo aquí')?.destinos).toEqual([{ tipo: 'aqui' }]);
    expect(detectarPedidoCompartir('Guárdalo en mis documentos')?.destinos).toEqual([{ tipo: 'mis-documentos' }]);
    expect(detectarPedidoCompartir('mándaselo a Luis Pérez')?.destinos).toEqual([{ tipo: 'persona', nombre: 'luis perez' }]);
    expect(detectarPedidoCompartir('compartir pantalla')).toBeNull();
  });

  it('destinos que no son personas', () => {
    expect(destinosDe('compártelo con todos')).toEqual([{ tipo: 'aqui' }]);
    expect(destinosDe('mándamelo')).toEqual([{ tipo: 'privado' }]);
  });

  it('@Nexi y la mención vieja se quitan de la pregunta', () => {
    expect(preguntaLimpia('[@Nexi](user:0) haz un PDF de lo trabajado en IPADE')).toBe('haz un PDF de lo trabajado en IPADE');
    expect(preguntaLimpia('@nexi, mis pendientes')).toBe('mis pendientes');
    expect(preguntaLimpia('[@Asistente](user:0) hola')).toBe('hola');
  });

  it('la intención va antes que la guía y la IA', () => {
    expect(detectarIntencion('haz un PDF de lo trabajado en IPADE y compártelo aquí').tipo).toBe('documento');
    expect(detectarIntencion('compártelo en #obras').tipo).toBe('compartir');
    expect(detectarIntencion('Me puedes dar el pdf de ejemplo de una cotización').tipo).toBe('ejemplo-cotizacion');
    expect(detectarIntencion('Dame un ejemplo en pdf').tipo).toBe('ejemplo-cotizacion');
  });
  it('el tema no se come «en los últimos 90 días» (caso real del 19-12)', () => {
    const p = detectarPedidoDocumento('@Nexi haz un pdf de resumen de lo que se ha trabajado en IPADE en los últimos 90 días', AHORA)!;
    expect(p.tema).toBe('ipade');
    expect(p.periodo.texto).toBe('últimos 90 días');
    expect(detectarPedidoDocumento('haz un informe de lo trabajado en IPADE durante la semana pasada', AHORA)!.tema).toBe('ipade');
  });
});
