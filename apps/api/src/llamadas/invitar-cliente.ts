import { ADMINISTRAN_ACCESOS_IDS } from '../servicios/servicios-reglas.js';
import {
  aTextoPlano,
  botonDeCorreo,
  correoNexara,
  despedida,
  escaparHtml,
  ligaDeRespaldo,
  parrafo,
  parrafoTenue,
  saludo,
} from '../common/email/correo-nexara.js';

/**
 * Invitar a un cliente a una videollamada (Adam, 18-12-2026):
 * - «las invitaciones jerarquizadas… un instalador o un ingeniero de campo, no»: invita quien ya le habla al cliente
 *   en su sala (carril «Cliente directo»), quien lleva la cuenta, quien administra los accesos de Servicios o dirección.
 * - «tiene que ser la cuenta principal del cliente… no los grupos»: se invita a la cuenta principal (no a cada
 *   sucursal), una por una, y nunca llamando a un grupo del chat donde hay gente de fuera.
 * Reglas puras: el servicio (`invitar-cliente.service.ts`) carga los datos y las aplica.
 */

export type PermisoCliente = {
  direccion: boolean;
  actorId: number;
  encargadoId: number | null;
  /** Está en el carril «Cliente directo» de la sala de ese cliente. */
  enCarrilDelCliente: boolean;
};

export function puedeInvitarCliente(p: PermisoCliente): boolean {
  if (p.direccion) return true;
  if (ADMINISTRAN_ACCESOS_IDS.has(p.actorId)) return true;
  if (p.encargadoId != null && p.encargadoId === p.actorId) return true;
  return p.enCarrilDelCliente;
}

/** Quien invita a TODOS los clientes (sin revisar carril por carril). */
export function invitaATodos(p: Pick<PermisoCliente, 'direccion' | 'actorId'>): boolean {
  return p.direccion || ADMINISTRAN_ACCESOS_IDS.has(p.actorId);
}

/** El id del cliente de una sala (`servicio-12` → 12). */
export function clienteDeSlug(slug: string | null | undefined): number | null {
  const m = typeof slug === 'string' ? /^servicio-(\d+)$/.exec(slug) : null;
  return m ? Number(m[1]) : null;
}

function sitio(): string {
  return (process.env['PUBLIC_WEB_URL'] || process.env['WEB_URL'] || 'https://nexara.com.mx').trim().replace(/\/+$/, '');
}

/** El enlace de invitado: el mismo que copia la pantalla de Reuniones. */
export function ligaDeSala(codigo: string): string {
  return `${sitio()}/sala/${encodeURIComponent(codigo)}`;
}

const DIA = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * «hoy a las 16:30», «mañana a las 9:00», «el viernes 19 de diciembre a las 10:00». `fecha` es la columna @db.Date
 * (medianoche UTC) y `hoy` la llave del día laboral (AAAA-MM-DD en México).
 */
export function cuandoEs(fecha: Date, hora: string | null, hoy: string): string {
  const dia = fecha.toISOString().slice(0, 10);
  const manana = new Date(`${hoy}T00:00:00Z`);
  manana.setUTCDate(manana.getUTCDate() + 1);
  const cual = dia === hoy ? 'hoy' : dia === manana.toISOString().slice(0, 10) ? 'mañana' : `el ${DIA.format(fecha).replace(',', '')}`;
  const h = hora && /^\d{1,2}:\d{2}$/.test(hora) ? hora.replace(/^0(\d)/, '$1') : null;
  return h ? `${cual} a las ${h}` : cual;
}

/** Lo que lee el cliente en su sala. Sin título si el título trae algo que el guardia no deja salir. */
export function mensajeDeInvitacion(p: { titulo: string | null; cuando: string; liga: string }): string {
  const que = p.titulo ? `a la videollamada «${p.titulo}»` : 'a una videollamada';
  return (
    `Te invito ${que} ${p.cuando}. Entra con el botón «Entrar a la videollamada» de tu portal o con este enlace: ` +
    `${p.liga}. El enlace sirve solo ese día.`
  );
}

/** El correo a la cuenta principal del cliente. */
export function correoDeInvitacion(p: {
  nombre: string;
  titulo: string;
  cuando: string;
  liga: string;
  invita: string;
}): { subject: string; html: string; text: string } {
  const cuerpo = [
    saludo(p.nombre),
    parrafo(
      `${escaparHtml(p.invita)}, de NEXARA, te invita a la videollamada <strong>«${escaparHtml(p.titulo)}»</strong> ` +
        `${escaparHtml(p.cuando)}.`,
    ),
    botonDeCorreo('Entrar a la videollamada', p.liga),
    ligaDeRespaldo(p.liga),
    parrafoTenue(
      'Abre el enlace a la hora de la reunión desde tu computadora o tu celular; no necesitas instalar nada. ' +
        'El enlace sirve solo ese día. También puedes entrar desde tu portal de NEXARA.',
    ),
    despedida(),
  ].join('\n');
  return {
    subject: `Invitación a videollamada: ${p.titulo}`.slice(0, 160),
    html: correoNexara({ etiqueta: 'Videollamada', avance: `${p.invita} te invita ${p.cuando}`, cuerpo }),
    text: aTextoPlano(cuerpo),
  };
}
