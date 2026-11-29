import { FRASES_QUE_LAS_APPS_LEEN } from './mensajes-checada';
import {
  criteriosDeChecadaRepetida,
  esChecadaRepetida,
  esDeLaJornada,
  mensajeChecadaRepetida,
} from './checada-ya-guardada';

const AHORA = new Date('2026-12-01T21:30:00Z'); // 15:30 en México
const hace = (ms: number) => new Date(AHORA.getTime() - ms);
const MIN = 60_000;

describe('esChecadaRepetida', () => {
  it('guardada hace 2 minutos: es el doble toque', () => {
    expect(esChecadaRepetida({ timestamp: hace(2 * MIN) }, { ahora: AHORA })).toBe(true);
  });

  it('justo a los 10 minutos todavía; a los 10 minutos y 1 segundo, ya no', () => {
    expect(esChecadaRepetida({ timestamp: hace(10 * MIN) }, { ahora: AHORA })).toBe(true);
    expect(esChecadaRepetida({ timestamp: hace(10 * MIN + 1000) }, { ahora: AHORA })).toBe(false);
  });

  it('la misma hora capturada (±1,9 s) es el mismo toque aunque llegue tres horas después (la cola sin señal)', () => {
    const capturada = hace(3 * 60 * MIN);
    const guardada = { timestamp: capturada, clientCapturedAt: capturada };
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: new Date(capturada.getTime() + 1900) })).toBe(true);
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: new Date(capturada.getTime() - 1900) })).toBe(true);
  });

  it('a ±2,1 s de la hora capturada ya es otro toque (y tres horas después no cuenta el doble toque)', () => {
    const capturada = hace(3 * 60 * MIN);
    const guardada = { timestamp: capturada, clientCapturedAt: capturada };
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: new Date(capturada.getTime() + 2100) })).toBe(false);
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: new Date(capturada.getTime() - 2100) })).toBe(false);
  });

  it('la hora capturada se compara con la que el teléfono mandó, no con la del servidor', () => {
    // Guardada hace 3 h con la hora del servidor; el teléfono la había capturado 40 s antes.
    const guardada = { timestamp: hace(180 * MIN), clientCapturedAt: hace(180 * MIN + 40_000) };
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: hace(180 * MIN + 40_000) })).toBe(true);
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: hace(180 * MIN) })).toBe(false);
  });

  it('sin hora capturada guardada, la del registro hace de capturada', () => {
    const guardada = { timestamp: hace(180 * MIN), clientCapturedAt: null };
    expect(esChecadaRepetida(guardada, { ahora: AHORA, capturedAt: hace(180 * MIN) })).toBe(true);
  });

  it('una guardada en el futuro (más allá de la hora de este toque) no es repetida', () => {
    expect(esChecadaRepetida({ timestamp: new Date(AHORA.getTime() + 60 * MIN) }, { ahora: AHORA })).toBe(false);
    expect(esChecadaRepetida({ timestamp: new Date(AHORA.getTime() + 1000) }, { ahora: AHORA })).toBe(false);
  });

  it('la salida inventada por el cierre automático nunca es el toque de la persona', () => {
    expect(esChecadaRepetida({ timestamp: hace(1 * MIN), cierreAutomatico: true }, { ahora: AHORA })).toBe(false);
  });

  it('sin fechas válidas no hay nada que repetir', () => {
    expect(esChecadaRepetida({ timestamp: undefined as unknown as Date }, { ahora: AHORA })).toBe(false);
    expect(esChecadaRepetida({ timestamp: new Date('basura') }, { ahora: AHORA })).toBe(false);
  });
});

describe('criteriosDeChecadaRepetida', () => {
  it('sin hora capturada solo mira los últimos 10 minutos (hasta este toque)', () => {
    const c = criteriosDeChecadaRepetida(AHORA, null);
    expect(c).toEqual([{ timestamp: { gte: hace(10 * MIN), lte: AHORA } }]);
  });

  it('con hora capturada agrega la ventana de ±2 s sobre la hora capturada guardada', () => {
    const capturada = hace(3 * 60 * MIN);
    const c = criteriosDeChecadaRepetida(AHORA, capturada);
    expect(c).toHaveLength(2);
    expect(c[1]).toEqual({
      clientCapturedAt: { gte: new Date(capturada.getTime() - 2000), lte: new Date(capturada.getTime() + 2000) },
    });
  });

  it('una hora capturada inválida se ignora', () => {
    expect(criteriosDeChecadaRepetida(AHORA, new Date('basura'))).toHaveLength(1);
  });
});

describe('esDeLaJornada', () => {
  const lunes = new Date('2026-11-30T00:00:00Z');
  const martes = new Date('2026-12-01T00:00:00Z');
  const miercoles = new Date('2026-12-02T00:00:00Z');

  it('solo si el día de la guardada es uno de los aceptados', () => {
    expect(esDeLaJornada(martes, [martes, miercoles])).toBe(true);
    expect(esDeLaJornada(new Date(martes), [martes])).toBe(true);
    expect(esDeLaJornada(lunes, [martes, miercoles])).toBe(false);
  });

  it('sin día guardado no se puede afirmar nada', () => {
    expect(esDeLaJornada(null, [martes])).toBe(false);
    expect(esDeLaJornada(undefined, [martes])).toBe(false);
    expect(esDeLaJornada(martes, [])).toBe(false);
  });
});

describe('mensajeChecadaRepetida', () => {
  it('dice la hora en que quedó registrada, en hora de México', () => {
    const msg = mensajeChecadaRepetida('entrada', new Date('2026-12-01T15:02:00Z'));
    expect(msg).toMatch(/^Tu entrada ya estaba registrada a las 9:02 a\. m\.$/);
    expect(mensajeChecadaRepetida('salida', new Date('2026-12-01T23:30:00Z'))).toMatch(
      /^Tu salida ya estaba registrada a las 5:30 p\. m\.$/,
    );
  });

  it('a la una es «a la»; y no termina con dos puntos', () => {
    const msg = mensajeChecadaRepetida('salida', new Date('2026-12-01T19:05:00Z'));
    expect(msg).toBe('Tu salida ya estaba registrada a la 1:05 p. m.');
    expect(msg).not.toMatch(/\.\.$/);
  });

  it('no contiene ninguna frase que las apps lean para elegir el diálogo', () => {
    for (const tipo of ['entrada', 'salida'] as const) {
      const msg = mensajeChecadaRepetida(tipo, new Date('2026-12-01T15:02:00Z')).toLowerCase();
      for (const frase of FRASES_QUE_LAS_APPS_LEEN) expect(msg).not.toContain(frase);
    }
  });
});
