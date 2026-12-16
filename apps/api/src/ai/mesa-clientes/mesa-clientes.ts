/**
 * Mesa de clientes dentro del Chat (Adam, 16-12-2026): cada prospecto que deja sus datos en el asistente del sitio
 * abre un hilo privado en un solo chat, «Prospectos». Lo lleva gerencia; al hilo solo entra quien gerencia agregue.
 * Desde el hilo se le escribe al prospecto por WhatsApp. Aquí van las reglas puras; nada toca la base.
 */

/** Slug del canal: uno por empresa. */
export const SLUG_MESA = 'mesa-clientes';
/** «Clientes» ya es la sección del chat que junta las salas de cada cliente: este canal va ahí como «Prospectos». */
export const NOMBRE_MESA = 'Prospectos';

/**
 * En este canal no existe el mensaje suelto: cada uno va en el hilo de un prospecto (o contesta un mensaje de ese
 * hilo, que lo hereda). Lo revisa el servidor al guardar, porque una app que aún no trae la vista por prospecto abre
 * el canal como cualquier otro y un mensaje suelto lo leerían quienes atienden a otros prospectos.
 */
export const exigeHilo = (slug: string | null | undefined): boolean => slug === SLUG_MESA;

export const SIN_HILO_EN_MESA =
  'En Prospectos cada mensaje va dentro del hilo de un prospecto, para que solo lo vean quienes lo atienden. Responde al mensaje de ese prospecto o ábrelo desde la web.';

/** Clave de la audiencia (hilo) de un prospecto dentro del canal. */
export const claveDeLead = (leadId: number) => `lead:${leadId}`;

export function leadDeClave(clave: string): number | null {
  const m = /^lead:(\d+)$/.exec(clave);
  return m ? Number(m[1]) : null;
}

const SALUDO = 'Te escribo de NEXARA por lo que preguntaste en nuestro sitio.';

/** Solo dígitos, listos para wa.me: México sale con 52 (y sin el 1 viejo de celular); otro país, con su lada. */
function numeroParaWhatsApp(telefono: string | null | undefined): string | null {
  const d = String(telefono ?? '').replace(/\D/g, '');
  if (d.length === 10) return `52${d}`;
  if (d.length === 13 && d.startsWith('521')) return `52${d.slice(3)}`;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

const primerNombre = (nombre: string | null | undefined) => {
  const p = String(nombre ?? '').trim().split(/\s+/)[0] ?? '';
  return p ? p.charAt(0).toLocaleUpperCase('es-MX') + p.slice(1).toLocaleLowerCase('es-MX') : '';
};

/** Enlace para abrir WhatsApp con el prospecto y un saludo ya escrito; `null` si su teléfono no alcanza para marcar. */
export function whatsappDe(telefono: string | null | undefined, nombre: string | null | undefined): string | null {
  const numero = numeroParaWhatsApp(telefono);
  if (!numero) return null;
  const quien = primerNombre(nombre);
  return `https://wa.me/${numero}?text=${encodeURIComponent(`${quien ? `Hola, ${quien}.` : 'Hola.'} ${SALUDO}`)}`;
}

/** 10 dígitos de México como se dictan (222 123 4567); lo demás, tal como llegó. */
export function telefonoLegible(telefono: string | null | undefined): string | null {
  const t = String(telefono ?? '').trim();
  if (!t) return null;
  const d = t.replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : t;
}

const MAXIMO_MENSAJE = 8000;

/** El primer mensaje del hilo (o el aviso de que volvió a escribir), firmado por el Asistente NEXARA. */
export function fichaDeProspecto(d: {
  nombre: string;
  telefono: string | null;
  correo: string | null;
  pagina: string | null;
  notas: string;
  nuevo: boolean;
}): string {
  const notas = d.notas.trim();
  if (!d.nuevo) return `${d.nombre} volvió a escribir desde el sitio.\n\n${notas}`.slice(0, MAXIMO_MENSAJE);
  const tel = telefonoLegible(d.telefono);
  const lineas = [
    `Prospecto nuevo desde el sitio: ${d.nombre}`,
    ...(tel ? [`WhatsApp: ${tel}`] : []),
    ...(d.correo ? [`Correo: ${d.correo}`] : []),
    ...(d.pagina ? [`Llegó desde: ${d.pagina === '/' ? 'Inicio' : d.pagina}`] : []),
  ];
  return `${lineas.join('\n')}\n\n${notas}`.slice(0, MAXIMO_MENSAJE);
}
