import { CLAVE_MAX, CLAVE_MIN, huellaDeClave, validarClaveIdempotencia } from './clave-idempotencia';
import {
  CUERPO_MAX_BYTES,
  RESPUESTA_MAX_CARACTERES,
  RUTA_MAX,
  cuerpoDemasiadoGrande,
  esMultipart,
  huellaDePeticion,
  leerRespuestaGuardada,
  partirUrl,
  rutaCubierta,
  serializarRespuesta,
  traeSecretos,
} from './idempotencia-reglas';

describe('clave de idempotencia · validación', () => {
  it('acepta UUID, y claves de 8 a 120 caracteres seguros, sin los espacios de los lados', () => {
    expect(validarClaveIdempotencia('a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60')).toBe('a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60');
    expect(validarClaveIdempotencia('  a3f1c2d4-5b6e  ')).toBe('a3f1c2d4-5b6e');
    expect(validarClaveIdempotencia('x'.repeat(CLAVE_MIN))).not.toBeNull();
    expect(validarClaveIdempotencia('x'.repeat(CLAVE_MAX))).not.toBeNull();
    expect(validarClaveIdempotencia('ios:nota_12.3~a@b+c=d/e-f')).not.toBeNull();
  });

  it.each([
    [undefined],
    [null],
    [''],
    ['   '],
    ['corta'],
    ['x'.repeat(CLAVE_MIN - 1)],
    ['x'.repeat(CLAVE_MAX + 1)],
    ['con espacio en medio'],
    ['coma,coma-coma'],
    ['punto;y;coma'],
    ['comilla"doble-12345'],
    ['<script>alert(1)</script>'],
    ['línea1\nlínea2-1234'],
    ['ñandú-clave-12345'],
    ['😀😀😀😀😀😀😀😀'],
    [12345678],
    [['a'.repeat(10)]],
    [{ k: 'a'.repeat(10) }],
  ])('rechaza %p (se ignora, no rompe el envío)', (cruda) => {
    expect(validarClaveIdempotencia(cruda)).toBeNull();
  });

  it('la huella es SHA-256 en hexadecimal, estable y distinta por clave', () => {
    expect(huellaDeClave('a3f1c2d4-5b6e')).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeClave('a3f1c2d4-5b6e')).toBe(huellaDeClave('a3f1c2d4-5b6e'));
    expect(huellaDeClave('a3f1c2d4-5b6e')).not.toBe(huellaDeClave('a3f1c2d4-5b6f'));
  });
});

describe('rutas que cubre el interceptor', () => {
  it.each([
    ['/api/expediente/Activity/5'],
    ['/api/activities/12'],
    ['/api/attendance/check-in'],
    ['/api/cotizaciones/7/enviar'],
  ])('cubre %s', (ruta) => expect(rutaCubierta(ruta)).toBe(true));

  it.each([
    ['/api/expediente/Activity/5/notas'],
    ['/api/expediente/actividades/12/notas/'],
    ['/api/auth/login'],
    ['/api/auth/refresh'],
    ['/api/auth/mfa/verify'],
    ['/api/users/5/password'],
    ['/api/users/5/reset-password'],
    ['/api/portal/login'],
    ['/api/portal/pedidos'],
    ['/api/company/api-keys'],
    ['/api/scim/v2/Users'],
    ['/api/webhooks/brevo'],
    ['/api/integra/hik/evento'],
    ['/api/health/live'],
    ['/api/sso/callback'],
    ['/health'],
    ['/uploads/foto.jpg'],
    [''],
    ['/api/' + 'x'.repeat(RUTA_MAX)],
  ])('no cubre %s', (ruta) => expect(rutaCubierta(ruta)).toBe(false));

  it('parte la URL en ruta y consulta', () => {
    expect(partirUrl('/api/x?a=1&b=2')).toEqual({ ruta: '/api/x', consulta: '?a=1&b=2' });
    expect(partirUrl('/api/x')).toEqual({ ruta: '/api/x', consulta: '' });
    expect(partirUrl(undefined)).toEqual({ ruta: '', consulta: '' });
  });

  it('archivos y cuerpos grandes se dejan pasar', () => {
    expect(esMultipart('multipart/form-data; boundary=abc')).toBe(true);
    expect(esMultipart('MULTIPART/MIXED')).toBe(true);
    expect(esMultipart('application/json')).toBe(false);
    expect(esMultipart(undefined)).toBe(false);
    expect(cuerpoDemasiadoGrande(String(CUERPO_MAX_BYTES + 1))).toBe(true);
    expect(cuerpoDemasiadoGrande(String(CUERPO_MAX_BYTES))).toBe(false);
    expect(cuerpoDemasiadoGrande(undefined)).toBe(false);
    expect(cuerpoDemasiadoGrande('no-es-numero')).toBe(false);
  });
});

describe('huella de la petición', () => {
  it('es la misma para la misma consulta y el mismo cuerpo, y cambia con cualquiera de los dos', () => {
    const base = huellaDePeticion('?a=1', { nota: 'hola' });
    expect(huellaDePeticion('?a=1', { nota: 'hola' })).toBe(base);
    expect(huellaDePeticion('?a=2', { nota: 'hola' })).not.toBe(base);
    expect(huellaDePeticion('?a=1', { nota: 'hola!' })).not.toBe(base);
    // El mismo cuerpo con las llaves en otro orden es el mismo envío, también por dentro.
    expect(huellaDePeticion('', { a: 1, b: { c: 2, d: [1, 2] } })).toBe(huellaDePeticion('', { b: { d: [1, 2], c: 2 }, a: 1 }));
    expect(huellaDePeticion('', { d: [1, 2] })).not.toBe(huellaDePeticion('', { d: [2, 1] }));
    // La marca que la cola le agrega al mismo envío no lo vuelve otro; cualquier otro valor sí cuenta.
    expect(huellaDePeticion('?a=1', { nota: 'hola', offline: true })).toBe(base);
    expect(huellaDePeticion('?a=1', { nota: 'hola', offline: false })).not.toBe(base);
    expect(huellaDePeticion('', undefined)).toBe(huellaDePeticion('', {}));
    expect(huellaDePeticion('', 'texto')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('un cuerpo que no se puede serializar no rompe', () => {
    const circular: Record<string, unknown> = {};
    circular['yo'] = circular;
    expect(huellaDePeticion('', circular)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('qué respuestas se guardan', () => {
  it('detecta llaves de secreto a cualquier profundidad', () => {
    expect(traeSecretos({ ok: true, lista: [{ usuario: { passwordHash: 'x' } }] })).toBe(true);
    expect(traeSecretos({ accessToken: 'a' })).toBe(true);
    expect(traeSecretos({ data: { client_secret: 'a' } })).toBe(true);
    expect(traeSecretos({ id: 1, nota: 'hola', autor: { id: 5, nombre: 'Marco' } })).toBe(false);
    expect(traeSecretos([1, 2, 3])).toBe(false);
    expect(traeSecretos('texto')).toBe(false);
  });

  it('un árbol enorme se asume con secretos (no se guarda)', () => {
    const ancho = { lista: Array.from({ length: 30_000 }, (_, i) => ({ i })) };
    expect(traeSecretos(ancho)).toBe(true);
    let hondo: Record<string, unknown> = {};
    const raiz = hondo;
    for (let i = 0; i < 40; i += 1) {
      const hijo: Record<string, unknown> = {};
      hondo['h'] = hijo;
      hondo = hijo;
    }
    expect(traeSecretos(raiz)).toBe(true);
  });

  it('guarda una copia JSON simple y la lee igual', () => {
    const s = serializarRespuesta({ id: 3, fecha: new Date('2026-11-29T00:00:00.000Z'), nada: undefined });
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(leerRespuestaGuardada(JSON.parse(s.json))).toEqual({ v: 1, vacio: false, cuerpo: { id: 3, fecha: '2026-11-29T00:00:00.000Z' } });
    expect(leerRespuestaGuardada(s.json)).toEqual({ v: 1, vacio: false, cuerpo: { id: 3, fecha: '2026-11-29T00:00:00.000Z' } });
  });

  it('una respuesta vacía se guarda como vacía; textos y números también', () => {
    for (const dato of [undefined, null]) {
      const s = serializarRespuesta(dato);
      expect(s.ok && leerRespuestaGuardada(s.json)).toEqual({ v: 1, vacio: true });
    }
    for (const dato of ['listo', 0, false, 12.5]) {
      const s = serializarRespuesta(dato);
      expect(s.ok && (leerRespuestaGuardada(s.json) as { cuerpo: unknown }).cuerpo).toBe(dato);
    }
  });

  it.each([
    ['un archivo', Buffer.from('x'), 'no-json'],
    ['un flujo', { pipe: () => undefined }, 'no-json'],
    ['un StreamableFile', { getStream: () => undefined }, 'no-json'],
    ['una función', () => 1, 'no-json'],
    ['un BigInt', BigInt(5), 'no-json'],
    ['algo circular', (() => { const o: Record<string, unknown> = {}; o['o'] = o; return o; })(), 'no-json'],
    ['algo con token', { token: 'x' }, 'secretos'],
    ['un secreto que no se le quita a nadie', { usuario: { claveSecreta: 'x', password: 'x' } }, 'secretos'],
    ['algo muy largo', { t: 'x'.repeat(RESPUESTA_MAX_CARACTERES) }, 'grande'],
  ])('no guarda %s', (_n, dato, motivo) => {
    expect(serializarRespuesta(dato)).toEqual({ ok: false, motivo });
  });

  it('una respuesta con el usuario completo sí se guarda, ya sin su contraseña', () => {
    const usuario = { id: 5, nombre: 'Marco', passwordHash: 'x', mfaSecret: null, passwordChangedAt: null };
    const r = serializarRespuesta({ id: 8, estatusPago: 'Aprobado', usuario, createdBy: usuario });
    expect(r.ok).toBe(true);
    const limpio = { id: 5, nombre: 'Marco', passwordChangedAt: null };
    expect(leerRespuestaGuardada((r as { json: string }).json)?.cuerpo).toEqual({ id: 8, estatusPago: 'Aprobado', usuario: limpio, createdBy: limpio });
  });

  it('una forma que no se conoce no se lee', () => {
    expect(leerRespuestaGuardada(null)).toBeNull();
    expect(leerRespuestaGuardada({ v: 2, vacio: false })).toBeNull();
    expect(leerRespuestaGuardada({ v: 1 })).toBeNull();
    expect(leerRespuestaGuardada('no es json')).toBeNull();
    expect(leerRespuestaGuardada(5)).toBeNull();
  });
});
