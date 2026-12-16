import {
  decodificarPolilinea,
  evaluarDesvio,
  metrosARuta,
  pasajeDe,
  pasosDeGoogle,
  resumenDeRuta,
} from './ruta-plan';

describe('ruta del traslado · polilínea y distancia a la ruta', () => {
  it('decodifica la polilínea de Google', () => {
    // Ejemplo de la documentación del formato.
    const puntos = decodificarPolilinea('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(puntos).toHaveLength(3);
    expect(puntos[0].lat).toBeCloseTo(38.5, 5);
    expect(puntos[0].lng).toBeCloseTo(-120.2, 5);
    expect(puntos[2].lat).toBeCloseTo(43.252, 5);
    expect(puntos[2].lng).toBeCloseTo(-126.453, 5);
  });

  it('una polilínea rota o vacía no truena: da lista vacía', () => {
    expect(decodificarPolilinea('')).toEqual([]);
    expect(decodificarPolilinea(null)).toEqual([]);
  });

  const linea = [
    { lat: 19.04, lng: -98.22 },
    { lat: 19.04, lng: -98.2 },
  ];

  it('sobre la ruta mide casi cero', () => {
    expect(metrosARuta({ lat: 19.04, lng: -98.21 }, linea)).toBeLessThan(5);
  });

  it('a un kilómetro al norte de la ruta mide cerca de 1,000 m', () => {
    const m = metrosARuta({ lat: 19.04 + 1 / 111.32, lng: -98.21 }, linea);
    expect(m).toBeGreaterThan(950);
    expect(m).toBeLessThan(1050);
  });

  it('pasado el final de la ruta mide contra la punta, no contra la recta infinita', () => {
    const m = metrosARuta({ lat: 19.04, lng: -98.19 }, linea);
    expect(m).toBeGreaterThan(900);
  });

  it('sin ruta no hay distancia', () => {
    expect(metrosARuta({ lat: 19, lng: -98 }, [])).toBeNull();
  });
});

describe('ruta del traslado · pasos que entiende una persona', () => {
  const RUTA = {
    legs: [
      {
        steps: [
          { travelMode: 'WALK', staticDuration: '120s', distanceMeters: 150, navigationInstruction: { instructions: 'Camina hacia 11 Sur' } },
          { travelMode: 'WALK', staticDuration: '180s', distanceMeters: 220 },
          {
            travelMode: 'TRANSIT',
            staticDuration: '900s',
            distanceMeters: 5200,
            transitDetails: {
              stopDetails: { departureStop: { name: 'Paseo Bravo' }, arrivalStop: { name: 'CAPU' } },
              headsign: 'CAPU',
              transitLine: { name: 'Línea 2 RUTA', nameShort: 'L2', vehicle: { type: 'BUS', name: { text: 'Autobús' } } },
              stopCount: 9,
            },
          },
          { travelMode: 'WALK', staticDuration: '60s', distanceMeters: 80 },
          {
            travelMode: 'TRANSIT',
            staticDuration: '600s',
            distanceMeters: 3000,
            transitDetails: { stopDetails: { departureStop: { name: 'CAPU' }, arrivalStop: { name: 'Estadio' } }, transitLine: { nameShort: '72A' }, stopCount: 1 },
          },
          { travelMode: 'WALK', staticDuration: '240s', distanceMeters: 300 },
        ],
      },
    ],
  };

  it('junta las caminatas seguidas y cuenta cada camión', () => {
    const pasos = pasosDeGoogle(RUTA);
    expect(pasos.map((p) => p.tipo)).toEqual(['CAMINAR', 'CAMION', 'CAMINAR', 'CAMION', 'CAMINAR']);
    expect(pasos[0]).toMatchObject({ minutos: 5, metros: 370, texto: 'Camina 5 min (370 m)' });
    expect(pasos[1]).toMatchObject({ linea: 'L2', sube: 'Paseo Bravo', baja: 'CAPU', paradas: 9, minutos: 15 });
    expect(pasos[1].texto).toBe('Toma L2 hacia CAPU en Paseo Bravo y baja en CAPU (9 paradas, 15 min)');
    expect(pasos[3].texto).toBe('Toma 72A en CAPU y baja en Estadio (1 parada, 10 min)');
  });

  it('el resumen dice camiones, caminata y minutos', () => {
    expect(resumenDeRuta(pasosDeGoogle(RUTA))).toEqual({ abordajes: 2, caminataMin: 10, caminataMetros: 750 });
  });

  it('una ruta sin pasos da lista vacía', () => {
    expect(pasosDeGoogle({})).toEqual([]);
    expect(pasosDeGoogle(null)).toEqual([]);
  });

  it('en auto es un solo paso', () => {
    const pasos = pasosDeGoogle({ legs: [{ steps: [{ travelMode: 'DRIVE', staticDuration: '600s', distanceMeters: 4000 }, { travelMode: 'DRIVE', staticDuration: '300s', distanceMeters: 2000 }] }] });
    expect(pasos).toHaveLength(1);
    expect(pasos[0]).toMatchObject({ tipo: 'AUTO', minutos: 15, metros: 6000 });
  });
});

describe('ruta del traslado · cuánto cuesta el pasaje', () => {
  it('si Google da la tarifa en pesos, es esa', () => {
    expect(pasajeDe({ modo: 'TRANSPORTE', abordajes: 2, tarifaGoogle: { currencyCode: 'MXN', units: '17', nanos: 500000000 }, tarifa: 8.5 })).toEqual({ monto: 17.5, fuente: 'google', abordajes: 2 });
  });

  it('sin tarifa de Google: camiones por la tarifa de Parámetros', () => {
    expect(pasajeDe({ modo: 'TRANSPORTE', abordajes: 2, tarifaGoogle: null, tarifa: 8.5 })).toEqual({ monto: 17, fuente: 'tarifa', abordajes: 2 });
  });

  it('una tarifa en otra moneda no se toma', () => {
    expect(pasajeDe({ modo: 'TRANSPORTE', abordajes: 1, tarifaGoogle: { currencyCode: 'USD', units: '2' }, tarifa: 8.5 }).fuente).toBe('tarifa');
  });

  it('sin ruta de Google se supone un camión y se dice que es aproximado', () => {
    expect(pasajeDe({ modo: 'TRANSPORTE', abordajes: null, tarifaGoogle: null, tarifa: 8.5 })).toEqual({ monto: 8.5, fuente: 'aproximado', abordajes: 1 });
  });

  it('una ruta que es pura caminata no cuesta', () => {
    expect(pasajeDe({ modo: 'TRANSPORTE', abordajes: 0, tarifaGoogle: null, tarifa: 8.5 })).toEqual({ monto: 0, fuente: 'tarifa', abordajes: 0 });
  });

  it('en auto no hay pasaje', () => {
    expect(pasajeDe({ modo: 'AUTO', abordajes: null, tarifaGoogle: null, tarifa: 8.5 })).toEqual({ monto: 0, fuente: 'tarifa', abordajes: 0 });
  });
});

describe('ruta del traslado · desvío', () => {
  const ahora = new Date('2026-12-16T18:00:00Z');
  const base = { umbralM: 300, ahora, seguidos: 0, ultimoAviso: null as Date | null };

  it('dentro de la tolerancia no pasa nada y se limpia la cuenta', () => {
    expect(evaluarDesvio({ ...base, metros: 120, seguidos: 1 })).toEqual({ fuera: false, seguidos: 0, avisar: false });
  });

  it('un solo punto fuera puede ser el GPS: todavía no avisa', () => {
    expect(evaluarDesvio({ ...base, metros: 450 })).toEqual({ fuera: true, seguidos: 1, avisar: false });
  });

  it('dos puntos seguidos fuera avisan', () => {
    expect(evaluarDesvio({ ...base, metros: 450, seguidos: 1 })).toEqual({ fuera: true, seguidos: 2, avisar: true });
  });

  it('no repite el aviso antes de diez minutos', () => {
    const hace5 = new Date(ahora.getTime() - 5 * 60_000);
    expect(evaluarDesvio({ ...base, metros: 900, seguidos: 4, ultimoAviso: hace5 }).avisar).toBe(false);
    const hace11 = new Date(ahora.getTime() - 11 * 60_000);
    expect(evaluarDesvio({ ...base, metros: 900, seguidos: 4, ultimoAviso: hace11 }).avisar).toBe(true);
  });

  it('sin distancia (no hay ruta guardada) no opina', () => {
    expect(evaluarDesvio({ ...base, metros: null, seguidos: 1 })).toEqual({ fuera: false, seguidos: 1, avisar: false });
  });
});
