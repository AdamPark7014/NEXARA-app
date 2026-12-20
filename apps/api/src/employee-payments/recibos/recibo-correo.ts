/**
 * Correos del recibo de nómina (docs/RECIBOS-NOMINA.md): el HTML que se guarda y se enseña embebido, y el envío por
 * Brevo con el PDF adjunto. El estado (entregado, abierto, rebotado) se le pregunta a Brevo por `messageId`.
 */
import { Injectable, Logger } from '@nestjs/common';
import {
  aTextoPlano,
  botonDeCorreo,
  correoNexara,
  despedida,
  escaparHtml,
  ligaDeRespaldo,
  parrafo,
  parrafoTenue,
  recuadro,
  saludo,
  titulo,
} from '../../common/email/correo-nexara.js';
import { periodoLargo } from './recibo-reglas.js';

const MXN = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n || 0);

export type CorreoArmado = { asunto: string; html: string; texto: string };

type Base = { nombre: string; folio: string; total: number; semana: string; fin: string; url: string; emisor: string };

/** Primer nombre para el saludo: «Oscar» de «Oscar Hernández Ruiz». */
const primerNombre = (n: string) => String(n ?? '').trim().split(/\s+/)[0] ?? '';

function fila(rotulo: string, valor: string, ultimo = false) {
  return `<tr><td style="padding:${ultimo ? '8px 0 0' : '8px 0'};color:#5d6b82;font-size:13px;${ultimo ? '' : 'border-bottom:1px solid #e3e9f3;'}">${escaparHtml(rotulo)}</td><td align="right" style="padding:${ultimo ? '8px 0 0' : '8px 0'};font-size:14px;font-weight:600;color:#12233b;${ultimo ? '' : 'border-bottom:1px solid #e3e9f3;'}">${valor}</td></tr>`;
}

function resumen(b: Base, estado: string) {
  return recuadro(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr><td colspan="2" style="padding:0 0 6px;font-size:12px;letter-spacing:1px;color:#5d6b82;">RECIBO ${escaparHtml(b.folio)}</td></tr>
      <tr><td colspan="2" style="padding:0 0 10px;font-size:28px;font-weight:700;color:#12233b;">${escaparHtml(MXN(b.total))}</td></tr>
      ${fila('Periodo', escaparHtml(`Semana del ${periodoLargo(b.semana, b.fin)}`))}
      ${fila('Pagó', escaparHtml(b.emisor))}
      ${fila('Estado', estado, true)}
    </table>`,
  );
}

/** Correo 1: te pagamos, revisa y firma tu recibo. */
export function correoEmitido(b: Base): CorreoArmado {
  const asunto = `Tu pago de nómina de la semana del ${periodoLargo(b.semana, b.fin)} · firma tu recibo`;
  const cuerpo = [
    saludo(primerNombre(b.nombre)),
    titulo('Ya quedó tu pago de nómina'),
    parrafo(
      `NEXARA te pagó <strong>${escaparHtml(MXN(b.total))}</strong> de la semana del ${escaparHtml(periodoLargo(b.semana, b.fin))}. Adjuntamos tu recibo en PDF, firmado por dirección.`,
    ),
    resumen(b, '<span style="color:#b7791f;">Pendiente de tu firma</span>'),
    parrafo('Revísalo y, si estás de acuerdo, fírmalo de conformidad desde la app o la web de NEXARA. Te tomará menos de un minuto.'),
    botonDeCorreo('Revisar y firmar mi recibo', b.url),
    ligaDeRespaldo(b.url),
    parrafoTenue('Si algo no cuadra, no lo firmes: responde a este correo o avísale a dirección y lo revisamos.'),
    despedida(),
  ].join('\n');
  const html = correoNexara({
    etiqueta: 'Recibo de nómina',
    avance: `Te pagamos ${MXN(b.total)}. Revisa y firma tu recibo ${b.folio}.`,
    cuerpo,
    pie: 'Correo de nómina de NEXARA. Lo recibes porque eres parte del equipo.',
  });
  return { asunto, html, texto: aTextoPlano(cuerpo) };
}

/** Correo 2: tu recibo firmado, para tus archivos. */
export function correoFirmado(b: Base & { firmadoEl: string }): CorreoArmado {
  const asunto = `Tu recibo de nómina ${b.folio} firmado`;
  const cuerpo = [
    saludo(primerNombre(b.nombre)),
    titulo('Tu recibo quedó firmado'),
    parrafo(
      `Firmaste de conformidad tu recibo de nómina el ${escaparHtml(b.firmadoEl)}. Te adjuntamos la versión final, con tu firma y la de dirección, para tus archivos.`,
    ),
    resumen(b, '<span style="color:#2f855a;">Firmado de conformidad</span>'),
    botonDeCorreo('Ver mi recibo', b.url),
    parrafoTenue('Guarda este correo: es tu comprobante del pago. También lo encuentras siempre en «Mis recibos de nómina».'),
    despedida(),
  ].join('\n');
  const html = correoNexara({
    etiqueta: 'Recibo de nómina',
    avance: `Tu recibo ${b.folio} por ${MXN(b.total)} ya está firmado.`,
    cuerpo,
    pie: 'Correo de nómina de NEXARA. Lo recibes porque eres parte del equipo.',
  });
  return { asunto, html, texto: aTextoPlano(cuerpo) };
}

export type EnvioBrevo = { ok: true; messageId: string | null } | { ok: false; error: string };
export type EventoBrevo = { event?: string; date?: string };

/** Cliente mínimo de Brevo para los recibos (envío con adjunto y consulta de eventos). Nunca lanza. */
@Injectable()
export class ReciboBrevoClient {
  private readonly logger = new Logger('ReciboBrevo');

  private get llave() {
    return (process.env.BREVO_API_KEY || '').trim();
  }

  private get remitente() {
    return {
      email: (process.env.NOMINA_RECIBOS_REMITENTE || process.env.BREVO_SENDER_EMAIL || 'ventas@nexara.com.mx').trim(),
      name: (process.env.NOMINA_RECIBOS_REMITENTE_NOMBRE || 'NEXARA Nómina').trim(),
    };
  }

  async enviar(p: { para: string; nombre: string; asunto: string; html: string; texto: string; adjunto: { nombre: string; pdf: Buffer } }): Promise<EnvioBrevo> {
    if (!this.llave) return { ok: false, error: 'BREVO_API_KEY no configurada' };
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': this.llave, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: this.remitente,
          to: [{ email: p.para, name: p.nombre || p.para }],
          subject: p.asunto,
          htmlContent: p.html,
          textContent: p.texto,
          attachment: [{ name: p.adjunto.nombre, content: p.adjunto.pdf.toString('base64') }],
          tags: ['nomina-recibo'],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) {
        const detalle = (await r.text().catch(() => '')).slice(0, 300);
        return { ok: false, error: `Brevo respondió ${r.status}${detalle ? `: ${detalle}` : ''}` };
      }
      const j = (await r.json().catch(() => ({}))) as { messageId?: string };
      return { ok: true, messageId: j.messageId ?? null };
    } catch (e) {
      this.logger.warn(`Envío fallido: ${(e as Error)?.message ?? e}`);
      return { ok: false, error: `No se pudo hablar con Brevo: ${(e as Error)?.message ?? 'error'}`.slice(0, 300) };
    }
  }

  async eventos(messageId: string): Promise<EventoBrevo[] | null> {
    if (!this.llave || !messageId) return null;
    try {
      const q = new URLSearchParams({ messageId, limit: '50', sort: 'desc' });
      const r = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?${q}`, {
        headers: { 'api-key': this.llave, accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) return null;
      const j = (await r.json().catch(() => ({}))) as { events?: EventoBrevo[] };
      return Array.isArray(j.events) ? j.events : [];
    } catch {
      return null;
    }
  }
}
