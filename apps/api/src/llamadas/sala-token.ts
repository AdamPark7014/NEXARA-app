/**
 * Pase a una sala de video. Las llamadas corren en un servidor de video de código abierto (LiveKit) instalado
 * en nuestro propio servidor: nada pasa por servicios de terceros (Adam rechaza voz y video de fuera).
 *
 * El pase es un JWT HS256 con la forma que LiveKit espera (`video.room`, `video.roomJoin`…), firmado con la llave
 * del servidor de video. Vale poco tiempo: solo sirve para entrar; ya dentro, la conexión sigue sola.
 * Variables: `LIVEKIT_URL` (wss://…), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
 */
import * as jwt from 'jsonwebtoken';

export type ConfigVideo = { url: string; llave: string; secreto: string };

export function configVideo(env: NodeJS.ProcessEnv = process.env): ConfigVideo | null {
  const url = (env.LIVEKIT_URL ?? '').trim();
  const llave = (env.LIVEKIT_API_KEY ?? '').trim();
  const secreto = (env.LIVEKIT_API_SECRET ?? '').trim();
  if (!url || !llave || secreto.length < 32) return null;
  return { url, llave, secreto };
}

export type PaseSala = {
  sala: string;
  /** Único por persona: `u:12` personal, `c:5` cliente del portal, `g:<código>` invitado. */
  identidad: string;
  nombre: string;
  /** Lo que la sala muestra de cada quien (rol, foto). Sin datos privados. */
  metadatos?: Record<string, string | number | boolean | null>;
  /** Un invitado espera en la sala de espera sin publicar hasta que lo dejan pasar. */
  puedePublicar?: boolean;
};

export const VIGENCIA_PASE_S = 10 * 60;

export function firmarPase(cfg: ConfigVideo, p: PaseSala, ahoraS = Math.floor(Date.now() / 1000)): string {
  const publicar = p.puedePublicar !== false;
  return jwt.sign(
    {
      iss: cfg.llave,
      sub: p.identidad,
      name: p.nombre.slice(0, 80),
      nbf: ahoraS - 5,
      exp: ahoraS + VIGENCIA_PASE_S,
      metadata: p.metadatos ? JSON.stringify(p.metadatos) : undefined,
      video: {
        room: p.sala,
        roomJoin: true,
        canSubscribe: true,
        canPublish: publicar,
        canPublishData: publicar,
      },
    },
    cfg.secreto,
    { algorithm: 'HS256', noTimestamp: false },
  );
}

/** Nombre de sala que no se adivina: el link de un invitado no debe dar pistas de otras salas. */
export function nombreSala(aleatorio: () => string): string {
  return `nx-${aleatorio()}`;
}

/** Código corto para el link de invitados: sin letras que se confunden (0/O, 1/I/L). `K7P-42Q`. */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function codigoInvitados(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < 6; i += 1) s += ALFABETO[bytes[i] % ALFABETO.length];
  return `${s.slice(0, 3)}-${s.slice(3)}`;
}
