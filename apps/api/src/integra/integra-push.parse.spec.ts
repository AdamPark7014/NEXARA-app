import {
  enmascararTokenEnUrl,
  moverAlOrigenPublico,
  normalizeAlert,
  parseActivePostCount,
  parseEventState,
} from './integra-push.parse';

/**
 * `eventState` y `activePostCount`: dos campos que el equipo manda en CADA
 * aviso y que el parser tiraba a la basura.
 *
 * Ambos están **documentados** por el fabricante en el Apéndice A.49 del
 * `API_Developer Guide_V1.8.0_20250109` (`JSON_EventNotificationAlert_
 * fielddetection`), los dos como campos requeridos:
 *
 * - `eventState` — «Durative alarm/event status: "active"-valid, "inactive"-
 *   invalid, e.g., when a moving target is detected, the alarm/event
 *   information will be uploaded continuously until the status is set to
 *   "inactive"».
 * - `activePostCount` — «Number of times that the same alarm has been
 *   triggered».
 *
 * El payload de abajo es el **mensaje de ejemplo del propio manual**, recortado
 * a lo que toca este parseo. No es un payload inventado.
 */
const MUESTRA_FABRICANTE = {
  EventNotificationAlert: {
    channelID: '1',
    dateTime: '2026-09-05T12:50:39-06:00',
    activePostCount: 1,
    eventType: 'fielddetection',
    eventState: 'active',
    eventDescription: '',
    channelName: 'Ipdome',
    ipAddress: '192.168.9.171',
    normalizedScreenSize: { normalizedScreenWidth: 1000, normalizedScreenHeight: 1000 },
    DetectionRegionList: {
      DetectionRegionEntry: {
        regionID: '1',
        sensitivityLevel: 50,
        detectionTarget: 'human',
        TargetRect: { X: 0.2, Y: 0.3, width: 0.1, height: 0.25 },
      },
    },
  },
};

describe('parseEventState', () => {
  it('acepta los dos valores documentados, en cualquier caja', () => {
    expect(parseEventState('active')).toBe('active');
    expect(parseEventState('inactive')).toBe('inactive');
    expect(parseEventState('ACTIVE')).toBe('active');
    expect(parseEventState(' Inactive ')).toBe('inactive');
  });

  it('descarta lo que no está en el enum: mejor null que inventar', () => {
    expect(parseEventState('activo')).toBeNull();
    expect(parseEventState('')).toBeNull();
    expect(parseEventState(undefined)).toBeNull();
    expect(parseEventState(null)).toBeNull();
    expect(parseEventState(1)).toBeNull();
  });
});

describe('parseActivePostCount', () => {
  it('lee el entero que manda el equipo, venga número o cadena', () => {
    expect(parseActivePostCount(1)).toBe(1);
    expect(parseActivePostCount('7')).toBe(7);
    expect(parseActivePostCount(0)).toBe(0);
  });

  it('no revienta el INSERT con basura ni con desbordes', () => {
    expect(parseActivePostCount(undefined)).toBeNull();
    expect(parseActivePostCount('')).toBeNull();
    expect(parseActivePostCount('nueve')).toBeNull();
    expect(parseActivePostCount(-3)).toBeNull();
    expect(parseActivePostCount(9_999_999_999)).toBe(2_147_483_647);
    expect(parseActivePostCount(2.9)).toBe(2);
  });
});

describe('normalizeAlert · estado durativo', () => {
  it('lee eventState y activePostCount del ejemplo del fabricante', () => {
    const ev = normalizeAlert(MUESTRA_FABRICANTE, '10.0.0.1');
    expect(ev).not.toBeNull();
    expect(ev?.eventType).toBe('fielddetection');
    expect(ev?.eventState).toBe('active');
    expect(ev?.activePostCount).toBe(1);
    // Y no se rompió nada de lo que ya funcionaba.
    expect(ev?.deviceIp).toBe('192.168.9.171');
    expect(ev?.label).toBe('Intrusión en zona');
    expect(ev?.targets).toEqual([{ type: 'human', x: 0.2, y: 0.3, w: 0.1, h: 0.25 }]);
  });

  it('el aviso de cierre llega con inactive: el objetivo se fue', () => {
    const ev = normalizeAlert(
      {
        EventNotificationAlert: {
          eventType: 'fielddetection',
          dateTime: '2026-09-05T12:51:10-06:00',
          ipAddress: '192.168.9.171',
          activePostCount: 12,
          eventState: 'inactive',
        },
      },
      '10.0.0.1',
    );
    expect(ev?.eventState).toBe('inactive');
    expect(ev?.activePostCount).toBe(12);
    // Sin cajas: el equipo ya no está viendo nada.
    expect(ev?.targets).toBeNull();
  });

  it('un firmware que no los manda deja null, no rompe el evento', () => {
    const ev = normalizeAlert(
      {
        EventNotificationAlert: {
          eventType: 'linedetection',
          dateTime: '2026-09-05T12:52:00-06:00',
          ipAddress: '192.168.9.172',
        },
      },
      '10.0.0.1',
    );
    expect(ev).not.toBeNull();
    expect(ev?.eventState).toBeNull();
    expect(ev?.activePostCount).toBeNull();
  });

  it('la envoltura también los trae en los avisos de control de acceso', () => {
    const ev = normalizeAlert(
      {
        EventNotificationAlert: {
          eventType: 'AccessControllerEvent',
          dateTime: '2026-09-05T08:02:11-06:00',
          ipAddress: '192.168.9.160',
          activePostCount: 1,
          eventState: 'active',
          AccessControllerEvent: {
            majorEventType: 5,
            subEventType: 1,
            employeeNoString: '1042',
            name: 'Adam',
            doorNo: 1,
          },
        },
      },
      '10.0.0.1',
    );
    expect(ev?.eventState).toBe('active');
    expect(ev?.activePostCount).toBe(1);
    expect(ev?.personId).toBe('1042');
    expect(ev?.major).toBe(5);
  });
});

/**
 * El token de empuje va dentro de la URL que se escribe en cada equipo. Los
 * scripts de operación leen esas URLs y nada de lo que imprimen puede llevarlo.
 */
const TOKEN = '0123456789abcdef01234567';

describe('enmascararTokenEnUrl', () => {
  it('tapa el token de una URL de aviso y deja el resto', () => {
    const out = enmascararTokenEnUrl(`https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`);
    expect(out).toBe('https://integra.nexara.com.mx:443/api/integra/hik/1/***');
    expect(out.endsWith('/hik/1/***')).toBe(true);
    expect(out).not.toContain(TOKEN);
  });

  it('una ruta sin token queda igual', () => {
    expect(enmascararTokenEnUrl('http://192.168.9.34:80/api/integra/hik/1')).toBe(
      'http://192.168.9.34:80/api/integra/hik/1',
    );
    expect(enmascararTokenEnUrl('http://192.168.9.34:80/api/integra/hik/1/')).toBe(
      'http://192.168.9.34:80/api/integra/hik/1/',
    );
    expect(enmascararTokenEnUrl('https://api.nexara.com.mx/api/health')).toBe(
      'https://api.nexara.com.mx/api/health',
    );
  });

  it('un texto vacío o sin valor devuelve cadena vacía y no lanza', () => {
    expect(enmascararTokenEnUrl('')).toBe('');
    expect(enmascararTokenEnUrl(null)).toBe('');
    expect(enmascararTokenEnUrl(undefined)).toBe('');
  });

  it('tapa todas las ocurrencias de un mismo texto', () => {
    const otro = 'fedcba9876543210fedcba98';
    const texto = `antes http://a/api/integra/hik/1/${TOKEN} y después https://b/api/integra/hik/12/${otro}?x=1 fin`;
    const out = enmascararTokenEnUrl(texto);
    expect(out).toBe('antes http://a/api/integra/hik/1/*** y después https://b/api/integra/hik/12/***?x=1 fin');
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain(otro);
  });

  it('tapa el token también en mayúsculas', () => {
    const out = enmascararTokenEnUrl(`https://x/api/integra/hik/1/${TOKEN.toUpperCase()}`);
    expect(out).toBe('https://x/api/integra/hik/1/***');
    expect(/[0-9a-f]{24}/i.test(out)).toBe(false);
  });

  it('tapa un token suelto aunque el texto ya no traiga la ruta', () => {
    const out = enmascararTokenEnUrl(`El equipo respondió con ${TOKEN} en el cuerpo`);
    expect(out).toBe('El equipo respondió con *** en el cuerpo');
  });

  it('no toca cadenas cortas ni números normales', () => {
    expect(enmascararTokenEnUrl('puerto 443, id 1042, mac 00:1a:2b')).toBe('puerto 443, id 1042, mac 00:1a:2b');
  });

  it('puede usarse varias veces seguidas con el mismo resultado (la expresión es global)', () => {
    const url = `https://x/api/integra/hik/1/${TOKEN}`;
    expect(enmascararTokenEnUrl(url)).toBe(enmascararTokenEnUrl(url));
    expect(enmascararTokenEnUrl(url)).toBe('https://x/api/integra/hik/1/***');
  });
});

describe('moverAlOrigenPublico', () => {
  const BASE = 'https://api.nexara.com.mx';

  it('lleva la URL al origen público con el token intacto', () => {
    const out = moverAlOrigenPublico(`https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`, BASE);
    expect(out).toBe(`https://api.nexara.com.mx/api/integra/hik/1/${TOKEN}`);
  });

  it('una base con barra final da lo mismo', () => {
    expect(moverAlOrigenPublico(`https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`, `${BASE}/`)).toBe(
      `https://api.nexara.com.mx/api/integra/hik/1/${TOKEN}`,
    );
  });

  it('conserva el querystring', () => {
    expect(moverAlOrigenPublico(`https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}?a=1&b=dos`, BASE)).toBe(
      `https://api.nexara.com.mx/api/integra/hik/1/${TOKEN}?a=1&b=dos`,
    );
  });

  it('la URL http:80 del grabador pasa al origen de la base (el equipo decide su protocolo al escribirla)', () => {
    expect(moverAlOrigenPublico(`http://integra.nexara.com.mx:80/api/integra/hik/1/${TOKEN}`, BASE)).toBe(
      `https://api.nexara.com.mx/api/integra/hik/1/${TOKEN}`,
    );
    expect(moverAlOrigenPublico(`http://5.78.215.109:80/api/integra/hik/1/${TOKEN}`, 'http://api.nexara.com.mx')).toBe(
      `http://api.nexara.com.mx/api/integra/hik/1/${TOKEN}`,
    );
  });

  it('una URL que no se puede leer devuelve la original', () => {
    expect(moverAlOrigenPublico('esto no es una url', BASE)).toBe('esto no es una url');
    expect(moverAlOrigenPublico('', BASE)).toBe('');
  });

  it('una base que no se puede leer devuelve la URL original', () => {
    const url = `https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`;
    expect(moverAlOrigenPublico(url, 'no-es-url')).toBe(url);
    expect(moverAlOrigenPublico(url, '')).toBe(url);
  });

  it('no mueve hacia ni desde un esquema que no es web', () => {
    const url = `https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`;
    expect(moverAlOrigenPublico(url, 'mailto:alguien@nexara.com.mx')).toBe(url);
    expect(moverAlOrigenPublico(`ftp://x/api/integra/hik/1/${TOKEN}`, BASE)).toBe(`ftp://x/api/integra/hik/1/${TOKEN}`);
  });

  it('mover dos veces es lo mismo que mover una (se puede repetir sobre los equipos que ya se movieron)', () => {
    const una = moverAlOrigenPublico(`https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`, BASE);
    expect(moverAlOrigenPublico(una, BASE)).toBe(una);
  });
});
