import {
  conSaltos,
  correoNexara,
  dato,
  despedida,
  escaparHtml,
  parrafo,
  parrafoTenue,
  recuadro,
  saludo,
} from '../../common/email/correo-nexara.js';
import type { MotivoDeFalla } from '../../common/email/brevo-envio.js';

export interface DatosDelCorreoDeFactura {
  que: 'factura' | 'nota' | 'complemento';
  cliente?: string | null;
  folio: string;
  uuid: string;
  total: string;
  vence?: string | null;
  mensaje?: string | null;
}

const NOMBRE = {
  factura: { titulo: 'Factura', la: 'la factura' },
  nota: { titulo: 'Nota de crédito', la: 'la nota de crédito' },
  complemento: { titulo: 'Complemento de pago', la: 'el complemento de pago de la factura' },
} as const;

/** El correo con el que el PDF y el XML le llegan al cliente. Todo lo que escribe una persona va escapado. */
export function correoDeFactura(d: DatosDelCorreoDeFactura): { subject: string; html: string; text: string } {
  const n = NOMBRE[d.que];
  const mensaje = d.mensaje?.trim();
  const cuerpo = [
    saludo(d.cliente),
    parrafo(`Te compartimos ${n.la} <strong>${escaparHtml(d.folio)}</strong>. Van adjuntos el PDF y el XML.`),
    mensaje ? recuadro(conSaltos(mensaje)) : '',
    `<div style="margin:0 0 14px;">${dato(d.que === 'complemento' ? 'Pago' : 'Total', escaparHtml(d.total))}${
      d.vence ? dato('Vence', escaparHtml(d.vence)) : ''
    }${dato('Folio fiscal', escaparHtml(d.uuid), true)}</div>`,
    parrafoTenue('Si algún dato no es correcto, responde a este correo y te atendemos.'),
    despedida(),
  ]
    .filter(Boolean)
    .join('\n');
  const nombre = String(d.cliente ?? '').trim();
  return {
    subject: `${n.titulo} ${d.folio}`,
    html: correoNexara({ etiqueta: n.titulo, avance: `${n.titulo} ${d.folio}, con su PDF y su XML.`, cuerpo }),
    text: [
      nombre ? `Hola ${nombre},` : 'Hola,',
      `Te compartimos ${n.la} ${d.folio}. Van adjuntos el PDF y el XML.`,
      mensaje ?? '',
      `${d.que === 'complemento' ? 'Pago' : 'Total'}: ${d.total}${d.vence ? `\nVence: ${d.vence}` : ''}\nFolio fiscal: ${d.uuid}`,
      'Si algún dato no es correcto, responde a este correo y te atendemos.',
      'Saludos,\nEquipo NEXARA',
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
}

export const FACTURA_NO_SALIO: Record<MotivoDeFalla, string> = {
  SIN_CONFIGURAR: 'El correo de la plataforma no está configurado: avisa a soporte. Mientras, descarga el PDF y el XML y mándalos por fuera.',
  DIRECCION: 'El correo del cliente o el de una copia no es válido. Corrígelo y vuelve a enviar.',
  TAMANO: 'Los archivos pesan demasiado para el correo. Descarga el PDF y el XML y mándalos por fuera.',
  SIN_RESPUESTA: 'El servicio de correo no contestó: puede que sí haya salido. Confírmalo con el cliente antes de reenviar.',
  SERVICIO: 'El servicio de correo no aceptó el envío. Reintenta en unos minutos; si sigue igual, avisa a soporte.',
};
