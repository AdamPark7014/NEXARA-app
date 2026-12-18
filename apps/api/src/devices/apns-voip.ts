import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { connect } from 'node:http2';

/**
 * Aviso VoIP de APNs para que el iPhone muestre la llamada con CallKit aunque la app esté cerrada (18-12-2026).
 * FCM no manda avisos de PushKit, por eso va directo a Apple con la llave .p8 de APNs (la misma sirve para todo
 * el equipo de Apple). Sin las variables `APNS_VOIP_KEY`, `APNS_KEY_ID` y `APNS_TEAM_ID` no hace nada y las
 * llamadas siguen llegando por el aviso normal de FCM.
 */

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** JWT ES256 que pide APNs (`iss` = equipo, `kid` = llave). Vale una hora; se renueva a los 50 min. */
export function jwtApns(llave: KeyObject, keyId: string, teamId: string, ahoraMs = Date.now()): string {
  const cabeza = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const cuerpo = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(ahoraMs / 1000) }));
  const firma = sign('sha256', Buffer.from(`${cabeza}.${cuerpo}`), { key: llave, dsaEncoding: 'ieee-p1363' });
  return `${cabeza}.${cuerpo}.${b64url(firma)}`;
}

/** Lo que lee la app (`CallKitReglas.aviso`). `aps` vacío: el aviso VoIP no muestra nada por sí mismo. */
export function cuerpoVoip(d: { llamadaId: number; de: string; nota: string | null; video: boolean; origen: string }) {
  return {
    aps: {},
    event: 'llamada-entrante',
    llamadaId: String(d.llamadaId),
    de: d.de.slice(0, 80),
    nota: d.nota ? d.nota.slice(0, 160) : null,
    video: d.video,
    origen: d.origen,
  };
}

/** Respuestas de APNs que significan que el token ya no sirve (app borrada, otro teléfono, otro ambiente). */
export function tokenMuerto(status: number, razon: string | undefined): boolean {
  return status === 410 || razon === 'BadDeviceToken' || razon === 'Unregistered' || razon === 'DeviceTokenNotForTopic';
}

export type ResultadoVoip = { status: number; razon?: string };

export class ApnsVoip {
  private llave: KeyObject | null = null;
  private probado = false;
  private jwt: { valor: string; hecho: number } | null = null;

  private get keyId() {
    return process.env.APNS_KEY_ID?.trim() || '';
  }
  private get teamId() {
    return process.env.APNS_TEAM_ID?.trim() || '';
  }
  get topic() {
    return (process.env.APNS_VOIP_TOPIC?.trim() || 'mx.nexara.mobile.NexaraApp') + '.voip';
  }

  /** ¿Hay llave? La llave va en PEM o en base64 del PEM (como la de Firebase). */
  disponible(): boolean {
    if (this.probado) return this.llave != null;
    this.probado = true;
    const crudo = process.env.APNS_VOIP_KEY?.trim();
    if (!crudo || !this.keyId || !this.teamId) return false;
    try {
      const pem = crudo.includes('BEGIN') ? crudo.replace(/\\n/g, '\n') : Buffer.from(crudo, 'base64').toString('utf8');
      this.llave = createPrivateKey(pem);
    } catch {
      this.llave = null;
    }
    return this.llave != null;
  }

  private token(): string {
    const ahora = Date.now();
    if (!this.jwt || ahora - this.jwt.hecho > 50 * 60_000) {
      this.jwt = { valor: jwtApns(this.llave!, this.keyId, this.teamId, ahora), hecho: ahora };
    }
    return this.jwt.valor;
  }

  /** Un aviso a un teléfono. Prioridad 10 y caduca en 30 s: una llamada vieja ya no debe sonar. */
  enviar(deviceToken: string, sandbox: boolean, cuerpo: object, timeoutMs = 8000): Promise<ResultadoVoip> {
    const host = sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
    return new Promise((resolve) => {
      const cliente = connect(host);
      const terminar = (r: ResultadoVoip) => {
        clearTimeout(reloj);
        cliente.close();
        resolve(r);
      };
      const reloj = setTimeout(() => terminar({ status: 0, razon: 'timeout' }), timeoutMs);
      cliente.on('error', (e) => terminar({ status: 0, razon: (e as Error).message }));
      const req = cliente.request({
        ':method': 'POST',
        ':path': `/3/device/${deviceToken}`,
        authorization: `bearer ${this.token()}`,
        'apns-topic': this.topic,
        'apns-push-type': 'voip',
        'apns-priority': '10',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + 30),
      });
      let status = 0;
      let texto = '';
      req.on('response', (h) => {
        status = Number(h[':status'] ?? 0);
      });
      req.setEncoding('utf8');
      req.on('data', (c: string) => (texto += c));
      req.on('end', () => {
        let razon: string | undefined;
        try {
          razon = texto ? (JSON.parse(texto) as { reason?: string }).reason : undefined;
        } catch {
          razon = undefined;
        }
        terminar({ status, razon });
      });
      req.on('error', (e) => terminar({ status: 0, razon: (e as Error).message }));
      req.end(JSON.stringify(cuerpo));
    });
  }
}
