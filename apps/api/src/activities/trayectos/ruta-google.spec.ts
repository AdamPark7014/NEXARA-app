import { planearRuta } from './ruta-google';

const OFICINA = { lat: 19.0433, lng: -98.1981 };
const SITIO = { lat: 19.0712, lng: -98.2309 };

const respuesta = (cuerpo: unknown, ok = true) => ({ ok, status: ok ? 200 : 403, json: async () => cuerpo }) as unknown as Response;

const RUTA_GOOGLE = {
  routes: [
    {
      duration: '2100s',
      distanceMeters: 8400,
      polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
      travelAdvisory: { transitFare: { currencyCode: 'MXN', units: '17' } },
      legs: [
        {
          steps: [
            { travelMode: 'WALK', staticDuration: '300s', distanceMeters: 350 },
            {
              travelMode: 'TRANSIT',
              staticDuration: '1500s',
              distanceMeters: 7800,
              transitDetails: { stopDetails: { departureStop: { name: 'Paseo Bravo' }, arrivalStop: { name: 'CAPU' } }, transitLine: { nameShort: 'L2' }, stopCount: 9 },
            },
            { travelMode: 'WALK', staticDuration: '300s', distanceMeters: 250 },
          ],
        },
      ],
    },
  ],
};

const OSRM = { code: 'Ok', routes: [{ legs: [{ duration: 900, distance: 6000 }, { duration: 960, distance: 6100 }] }] };

describe('planearRuta · la ruta con sus pasos', () => {
  it('en transporte pide a Google los pasos, la línea y la tarifa, y los entrega listos', async () => {
    const pedir = jest.fn().mockResolvedValue(respuesta(RUTA_GOOGLE));
    const plan = await planearRuta(OFICINA, SITIO, 'TRANSPORTE', { googleKey: 'llave-de-prueba', pedir });

    expect(pedir).toHaveBeenCalledTimes(1);
    const [url, peticion] = pedir.mock.calls[0];
    expect(url).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
    expect(peticion.headers['X-Goog-Api-Key']).toBe('llave-de-prueba');
    expect(peticion.headers['X-Goog-FieldMask']).toContain('routes.legs.steps.transitDetails');
    expect(peticion.headers['X-Goog-FieldMask']).toContain('routes.travelAdvisory.transitFare');
    expect(peticion.headers['X-Goog-FieldMask']).toContain('routes.polyline.encodedPolyline');
    const cuerpo = JSON.parse(peticion.body);
    expect(cuerpo.travelMode).toBe('TRANSIT');
    expect(cuerpo.languageCode).toBe('es-MX');
    expect(cuerpo.routingPreference).toBeUndefined();

    expect(plan).toMatchObject({ minutos: 35, km: 8.4, fuente: 'google', modo: 'TRANSPORTE', abordajes: 1, polilinea: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' });
    expect(plan.pasos.map((p) => p.tipo)).toEqual(['CAMINAR', 'CAMION', 'CAMINAR']);
    expect(plan.tarifaGoogle).toEqual({ currencyCode: 'MXN', units: '17' });
  });

  it('en auto pide con tráfico y no hay camiones', async () => {
    const pedir = jest.fn().mockResolvedValue(
      respuesta({ routes: [{ duration: '900s', distanceMeters: 6000, polyline: { encodedPolyline: 'abc' }, legs: [{ steps: [{ travelMode: 'DRIVE', staticDuration: '900s', distanceMeters: 6000 }] }] }] }),
    );
    const plan = await planearRuta(OFICINA, SITIO, 'AUTO', { googleKey: 'llave-de-prueba', pedir });
    expect(JSON.parse(pedir.mock.calls[0][1].body)).toMatchObject({ travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE' });
    expect(plan).toMatchObject({ minutos: 15, fuente: 'google', abordajes: 0 });
  });

  it('si Google rechaza la llave cae en la ruta de calles, sin pasos ni camiones conocidos', async () => {
    const pedir = jest.fn().mockResolvedValueOnce(respuesta({ error: { status: 'PERMISSION_DENIED' } }, false)).mockResolvedValue(respuesta(OSRM));
    const plan = await planearRuta(OFICINA, SITIO, 'TRANSPORTE', { googleKey: 'llave-de-prueba', pedir });
    expect(plan.fuente).toBe('osrm');
    expect(plan.pasos).toEqual([]);
    expect(plan.polilinea).toBeNull();
    expect(plan.abordajes).toBeNull();
    // 15 min en auto → transporte estimado (×2.2 + 10 de espera).
    expect(plan.minutos).toBe(43);
  });

  it('sin llave ni siquiera le pregunta a Google', async () => {
    const pedir = jest.fn().mockResolvedValue(respuesta(OSRM));
    const plan = await planearRuta(OFICINA, SITIO, 'AUTO', { googleKey: '', pedir });
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(String(pedir.mock.calls[0][0])).toContain('/route/v1/driving/');
    expect(plan).toMatchObject({ fuente: 'osrm', minutos: 15, abordajes: 0 });
  });

  it('si nada contesta, da el aproximado en línea recta', async () => {
    const pedir = jest.fn().mockRejectedValue(new Error('sin red'));
    const plan = await planearRuta(OFICINA, SITIO, 'TRANSPORTE', { googleKey: 'llave-de-prueba', pedir });
    expect(plan.fuente).toBe('aproximado');
    expect(plan.minutos).toBeGreaterThan(0);
    expect(plan.abordajes).toBeNull();
  });
});
