import { generateKeyPairSync, verify } from 'node:crypto';
import { ApnsVoip, cuerpoVoip, jwtApns, tokenMuerto } from './apns-voip.js';

describe('aviso VoIP de APNs (llamadas en iPhone con CallKit)', () => {
  it('firma el JWT ES256 que pide Apple, con equipo, llave y hora', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwt = jwtApns(privateKey, 'ABC123DEFG', 'TEAM987654', 1_766_000_000_000);
    const [cabeza, cuerpo, firma] = jwt.split('.');
    const leer = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
    expect(leer(cabeza)).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(leer(cuerpo)).toEqual({ iss: 'TEAM987654', iat: 1_766_000_000 });
    const ok = verify('sha256', Buffer.from(`${cabeza}.${cuerpo}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(firma, 'base64url'));
    expect(ok).toBe(true);
  });

  it('manda lo que la app lee para CallKit, recortado', () => {
    const c = cuerpoVoip({ llamadaId: 42, de: 'Ana López', nota: null, video: true, origen: 'INTERNA' });
    expect(c).toEqual({ aps: {}, event: 'llamada-entrante', llamadaId: '42', de: 'Ana López', nota: null, video: true, origen: 'INTERNA' });
    expect(cuerpoVoip({ llamadaId: 1, de: 'x'.repeat(200), nota: 'y'.repeat(300), video: false, origen: 'CLIENTE' }).nota).toHaveLength(160);
  });

  it('reconoce los tokens que ya no sirven', () => {
    expect(tokenMuerto(410, 'Unregistered')).toBe(true);
    expect(tokenMuerto(400, 'BadDeviceToken')).toBe(true);
    expect(tokenMuerto(400, 'DeviceTokenNotForTopic')).toBe(true);
    expect(tokenMuerto(429, 'TooManyRequests')).toBe(false);
    expect(tokenMuerto(0, 'timeout')).toBe(false);
  });

  it('sin llave no hace nada (las llamadas siguen por FCM)', () => {
    const antes = { ...process.env };
    delete process.env.APNS_VOIP_KEY;
    process.env.APNS_KEY_ID = 'X';
    process.env.APNS_TEAM_ID = 'Y';
    const v = new ApnsVoip();
    expect(v.disponible()).toBe(false);
    expect(v.topic).toBe('mx.nexara.mobile.NexaraApp.voip');
    process.env = antes;
  });

  it('acepta la llave en PEM o en base64', () => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const antes = { ...process.env };
    process.env.APNS_KEY_ID = 'K';
    process.env.APNS_TEAM_ID = 'T';
    process.env.APNS_VOIP_KEY = Buffer.from(pem).toString('base64');
    expect(new ApnsVoip().disponible()).toBe(true);
    process.env.APNS_VOIP_KEY = pem;
    expect(new ApnsVoip().disponible()).toBe(true);
    process.env = antes;
  });
});
