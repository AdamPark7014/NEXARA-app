import {
  botonDeCorreo,
  conSaltos,
  correoNexara,
  despedida,
  escaparHtml,
  ligaDeRespaldo,
  parrafo,
  parrafoTenue,
  recuadro,
  saludo,
} from '../common/email/correo-nexara.js';
import type { MotivoDeFalla } from '../common/email/brevo-envio.js';

export interface DatosDelCorreoDeCotizacion {
  cliente?: string | null;
  folio: string;
  /** Lo que escribió quien la envía. Texto libre: se escapa aquí. */
  mensaje?: string | null;
  ligaParaFirmar: string;
}

/**
 * El correo con el que la cotización le llega al cliente. Es lo primero que ve de la propuesta:
 * llegaba como cuatro renglones sin formato, con el asunto «Cotizacion» y la dirección larga a la vista.
 */
export function correoDeCotizacion(datos: DatosDelCorreoDeCotizacion): { subject: string; html: string; text: string } {
  const folio = String(datos.folio ?? '').trim();
  const mensaje = datos.mensaje?.trim();
  const cuerpo = [
    saludo(datos.cliente),
    parrafo(`Te compartimos la cotización <strong>${escaparHtml(folio)}</strong>. Va adjunta en PDF.`),
    mensaje ? recuadro(conSaltos(mensaje)) : '',
    parrafo('Puedes revisarla y firmarla en línea:'),
    botonDeCorreo('Revisar y firmar la cotización', datos.ligaParaFirmar),
    ligaDeRespaldo(datos.ligaParaFirmar),
    parrafoTenue('Si tienes dudas, responde a este correo y te atendemos.'),
    despedida(),
  ]
    .filter(Boolean)
    .join('\n');

  const nombre = String(datos.cliente ?? '').trim();
  const text = [
    nombre ? `Hola ${nombre},` : 'Hola,',
    `Te compartimos la cotización ${folio}. Va adjunta en PDF.`,
    mensaje ?? '',
    `Puedes revisarla y firmarla en línea: ${datos.ligaParaFirmar}`,
    'Si tienes dudas, responde a este correo y te atendemos.',
    'Saludos,\nEquipo NEXARA',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    subject: `Cotización ${folio}`,
    html: correoNexara({
      etiqueta: 'Cotización',
      avance: `Cotización ${folio}, adjunta en PDF. Puedes revisarla y firmarla en línea.`,
      cuerpo,
    }),
    text,
  };
}

/** De quién sale la cotización. El dominio tiene que estar autenticado en Brevo. */
export function remitenteDeCotizacion(): { email: string; name: string } {
  return { email: (process.env['BREVO_SENDER_EMAIL'] || '').trim() || 'ventas@nexara.com.mx', name: 'NEXARA' };
}

/**
 * A quién le llega la respuesta del cliente: a quien la envió, no a un buzón que nadie atiende. Solo con correo de la
 * empresa (el mismo dominio del que sale): una cuenta interna sin buzón o un correo personal no se le dan al cliente.
 */
export function responderAQuienEnvia(
  persona: { email?: string | null; nombre?: string | null } | null | undefined,
  remitente: string,
): { email: string; name?: string } | null {
  const email = String(persona?.email ?? '').trim();
  const dominio = remitente.split('@')[1]?.toLowerCase();
  if (!dominio || !/^[^\s<>"@,;]+@[^\s<>"@,;]+$/.test(email) || email.split('@')[1].toLowerCase() !== dominio) return null;
  const nombre = String(persona?.nombre ?? '').trim();
  return nombre ? { email, name: nombre } : { email };
}

/** Lo que lee quien cotiza cuando el correo no sale: qué pasó, cómo quedó la cotización y qué puede hacer. */
export const MENSAJE_SI_NO_SALE: Record<MotivoDeFalla, string> = {
  SIN_CONFIGURAR:
    'El correo de la plataforma no está configurado. La cotización sigue en borrador: avisa a soporte o manda el PDF por fuera y marca «¿Ya la enviaste?».',
  DIRECCION: 'El correo del cliente o el de una copia no es válido. Corrígelo y vuelve a enviar; la cotización sigue en borrador.',
  TAMANO:
    'El PDF pesa demasiado para mandarlo por correo. La cotización sigue en borrador: quita anexos o mándalo por fuera y marca «¿Ya la enviaste?».',
  SIN_RESPUESTA:
    'El servicio de correo no contestó y no sabemos si salió. La cotización sigue en borrador: pregunta al cliente si le llegó antes de volver a enviarla.',
  SERVICIO:
    'El correo no salió por una falla del servicio de correo. La cotización sigue en borrador: intenta más tarde o manda el PDF por fuera y marca «¿Ya la enviaste?».',
};
