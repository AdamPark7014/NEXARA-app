import { request } from 'node:https';
import { mensajeSeguroParaLog } from '../errors/mascara-log.js';

/**
 * Envío de un correo por la API de Brevo (`POST /v3/smtp/email`). Nunca lanza: dice si salió o por qué no.
 *
 * Va siempre por IPv4. La cuenta de Brevo solo acepta las direcciones autorizadas y la IPv6 del servidor no lo está:
 * por ahí contesta 401 con la misma llave que por IPv4 funciona (RELEVO, 20-12-2026).
 */

const SERVIDOR = 'api.brevo.com';
const RUTA = '/v3/smtp/email';
const ESPERA_MS = 30_000;
/** Tope de Brevo para el correo completo (texto y adjuntos). El adjunto viaja en base64, que pesa un tercio más. */
const TOPE_BYTES = 20 * 1024 * 1024;

export interface CorreoPorBrevo {
  remitente: { email: string; name: string };
  para: string;
  copias?: string[];
  responderA?: { email: string; name?: string } | null;
  asunto: string;
  html: string;
  texto: string;
  adjuntos?: Array<{ nombre: string; contenido: Buffer }>;
  /** Con qué se busca en el panel de Brevo. */
  etiqueta?: string;
}

/**
 * - `SIN_CONFIGURAR`: falta la llave.
 * - `DIRECCION`: Brevo no acepta el correo del destinatario o de una copia.
 * - `TAMANO`: pasa del tope.
 * - `SIN_RESPUESTA`: se le entregó completo y no contestó. Puede que sí haya salido.
 * - `SERVICIO`: cualquier otra cosa (llave o dirección IP rechazada, sin cupo, caído). No salió.
 */
export type MotivoDeFalla = 'SIN_CONFIGURAR' | 'DIRECCION' | 'TAMANO' | 'SIN_RESPUESTA' | 'SERVICIO';

export type ResultadoDeBrevo =
  | { ok: true; messageId: string | null }
  /** `detalle` es para el log del servidor: sin la llave ni correos. No se le enseña a nadie. */
  | { ok: false; motivo: MotivoDeFalla; detalle: string };

export type RespuestaHttp = { estado: number; cuerpo: string };
export type Pedir = (cuerpo: string, llave: string) => Promise<RespuestaHttp>;

/** Error de red que además dice si la petición ya se había entregado completa. */
type FallaDeRed = Error & { code?: string; entregada?: boolean };

export const pedirPorIpv4: Pedir = (cuerpo, llave) =>
  new Promise((resolve, reject) => {
    const datos = Buffer.from(cuerpo, 'utf8');
    const peticion = request(
      {
        host: SERVIDOR,
        path: RUTA,
        method: 'POST',
        family: 4,
        signal: AbortSignal.timeout(ESPERA_MS),
        headers: {
          'api-key': llave,
          'content-type': 'application/json',
          accept: 'application/json',
          'content-length': datos.length,
        },
      },
      (respuesta) => {
        const partes: Buffer[] = [];
        respuesta.on('data', (parte: Buffer) => partes.push(parte));
        respuesta.on('error', fallar);
        respuesta.on('end', () =>
          resolve({ estado: respuesta.statusCode ?? 0, cuerpo: Buffer.concat(partes).toString('utf8') }),
        );
      },
    );
    function fallar(error: Error) {
      reject(Object.assign(error, { entregada: peticion.writableFinished }));
    }
    peticion.on('error', fallar);
    peticion.end(datos);
  });

function leerJson(cuerpo: string): { code?: unknown; message?: unknown; messageId?: unknown } {
  try {
    const leido: unknown = JSON.parse(cuerpo);
    return leido && typeof leido === 'object' ? leido : {};
  } catch {
    return {};
  }
}

function motivoDelRechazo(estado: number, mensaje: string): MotivoDeFalla {
  if (estado === 413) return 'TAMANO';
  // Del 400 solo interesa separar lo que la persona puede corregir; una falla del remitente es de configuración.
  if (estado === 400 && /\b(to|cc)\b/i.test(mensaje) && /\bemail\b/i.test(mensaje) && !/\bsender\b/i.test(mensaje)) {
    return 'DIRECCION';
  }
  return 'SERVICIO';
}

export async function enviarPorBrevo(correo: CorreoPorBrevo, pedir: Pedir = pedirPorIpv4): Promise<ResultadoDeBrevo> {
  const llave = (process.env['BREVO_API_KEY'] || '').trim();
  if (!llave) return { ok: false, motivo: 'SIN_CONFIGURAR', detalle: 'BREVO_API_KEY no configurada' };

  const cuerpo = JSON.stringify({
    sender: correo.remitente,
    to: [{ email: correo.para }],
    ...(correo.copias?.length ? { cc: correo.copias.map((email) => ({ email })) } : {}),
    ...(correo.responderA ? { replyTo: correo.responderA } : {}),
    subject: correo.asunto,
    htmlContent: correo.html,
    textContent: correo.texto,
    ...(correo.adjuntos?.length
      ? { attachment: correo.adjuntos.map((a) => ({ name: a.nombre, content: a.contenido.toString('base64') })) }
      : {}),
    ...(correo.etiqueta ? { tags: [correo.etiqueta] } : {}),
  });
  const bytes = Buffer.byteLength(cuerpo);
  if (bytes > TOPE_BYTES) {
    return { ok: false, motivo: 'TAMANO', detalle: `El correo pesa ${bytes} bytes y el tope es ${TOPE_BYTES}` };
  }

  const paraLog = (texto: string) => mensajeSeguroParaLog(texto.split(llave).join('[llave]'));
  try {
    const respuesta = await pedir(cuerpo, llave);
    const json = leerJson(respuesta.cuerpo);
    if (respuesta.estado >= 200 && respuesta.estado < 300) {
      return { ok: true, messageId: typeof json.messageId === 'string' ? json.messageId : null };
    }
    const mensaje = typeof json.message === 'string' ? json.message : respuesta.cuerpo;
    const codigo = typeof json.code === 'string' ? ` ${json.code}` : '';
    return {
      ok: false,
      motivo: motivoDelRechazo(respuesta.estado, mensaje),
      detalle: paraLog(`Brevo respondió ${respuesta.estado}${codigo}: ${mensaje}`),
    };
  } catch (e) {
    const error = e as FallaDeRed;
    return {
      ok: false,
      motivo: error?.entregada ? 'SIN_RESPUESTA' : 'SERVICIO',
      detalle: paraLog(`Sin respuesta de Brevo: ${error?.code ?? error?.name ?? 'Error'} ${error?.message ?? ''}`),
    };
  }
}
