import { revisarParaCliente } from '../chat/guardia-cliente.js';

/**
 * Autorrevisión nocturna del portal, las salas y la caja fuerte (26-12-2026): reglas puras. Adam dejó el alcance a
 * deducir («Deduce ambas cosas tú, porfa»). Revisa lo que de verdad le duele al cliente y que nadie ve en el momento:
 *
 *  - `sin_respuesta`: el cliente escribió y nadie le ha contestado.
 *  - `delicado`: le salió al cliente algo de costos o una nota interna (alguien confirmó «Enviar así»).
 *  - `contrasena`: hay una contraseña escrita en el chat; su lugar es la caja fuerte.
 *  - `sin_carril`: un mensaje quedó sin carril, o una respuesta en otro carril que su mensaje: lo ve quien no debe.
 *  - `archivo`: el cliente ve un adjunto que ya no abre.
 *  - `caja`: una contraseña guardada en la caja fuerte ya no se puede leer.
 *
 * Solo mira y avisa: no contesta, no mueve ni borra nada. Sin IA y sin costo.
 */
export type ClaveHallazgo = 'sin_respuesta' | 'delicado' | 'contrasena' | 'sin_carril' | 'archivo' | 'caja';
export type Hallazgo = { clave: ClaveHallazgo; cuantos: number };

export const HORAS_SIN_RESPUESTA = 12;
/** Lo de antes ya se platicó por otro lado: no se insiste con conversaciones viejas. */
export const DIAS_SIN_RESPUESTA = 30;

export type MensajeRevisado = {
  audienciaId: number | null;
  externa: boolean;
  portalAutor: string | null;
  body: string;
  attachmentUrl: string | null;
  padre: { audienciaId: number | null } | null;
};

/** ¿El último mensaje de un carril del cliente lleva demasiado esperando? */
export function esperaRespuesta(ultimo: { portalAutor: string | null; createdAt: Date } | null, ahora: Date): boolean {
  if (!ultimo?.portalAutor) return false;
  const horas = (ahora.getTime() - ultimo.createdAt.getTime()) / 3_600_000;
  return horas >= HORAS_SIN_RESPUESTA && horas <= DIAS_SIN_RESPUESTA * 24;
}

/** Los mensajes de las últimas 24 horas de una sala. */
export function revisarMensajes(mensajes: MensajeRevisado[], existe: (url: string) => boolean): Hallazgo[] {
  const n: Record<'delicado' | 'contrasena' | 'sin_carril' | 'archivo', number> = { delicado: 0, contrasena: 0, sin_carril: 0, archivo: 0 };
  for (const m of mensajes) {
    if (m.audienciaId == null || (m.padre && m.padre.audienciaId !== m.audienciaId)) n.sin_carril += 1;
    const claves = new Set(revisarParaCliente(m.body).map((x) => x.clave));
    if (claves.has('contrasena')) n.contrasena += 1;
    // Un monto suelto no cuenta: se confirma a diario («son $500 de la visita») y avisar de cada uno sería ruido.
    if (m.externa && !m.portalAutor && (claves.has('margen') || claves.has('interno'))) n.delicado += 1;
    if (m.externa && m.attachmentUrl && !existe(m.attachmentUrl)) n.archivo += 1;
  }
  return (Object.keys(n) as Array<keyof typeof n>).filter((k) => n[k] > 0).map((clave) => ({ clave, cuantos: n[clave] }));
}

const ORDEN: ClaveHallazgo[] = ['contrasena', 'delicado', 'sin_carril', 'sin_respuesta', 'archivo', 'caja'];

const FRASES: Record<ClaveHallazgo, (n: number) => string> = {
  contrasena: (n) => (n === 1 ? 'hay una contraseña escrita en el chat; guárdala en la caja fuerte y bórrala de ahí' : `hay ${n} contraseñas escritas en el chat; guárdalas en la caja fuerte y bórralas de ahí`),
  delicado: (n) => (n === 1 ? 'al cliente le llegó un mensaje con costos o una nota interna' : `al cliente le llegaron ${n} mensajes con costos o notas internas`),
  sin_carril: (n) => (n === 1 ? 'un mensaje quedó fuera de su carril' : `${n} mensajes quedaron fuera de su carril`),
  sin_respuesta: (n) => (n === 1 ? 'el cliente espera respuesta' : `el cliente espera respuesta en ${n} conversaciones`),
  archivo: (n) => (n === 1 ? 'el cliente no puede abrir un archivo' : `el cliente no puede abrir ${n} archivos`),
  caja: (n) => (n === 1 ? 'una contraseña de su caja fuerte no se puede leer; vuelve a capturarla' : `${n} contraseñas de su caja fuerte no se pueden leer; vuelve a capturarlas`),
};

/** El aviso de una sala. Nunca cita el mensaje: podría llevar la contraseña que se está reportando. */
export function textoRevision(sala: string, hallazgos: Hallazgo[]): { title: string; message: string } | null {
  const frases = ORDEN.flatMap((clave) => {
    const h = hallazgos.find((x) => x.clave === clave && x.cuantos > 0);
    return h ? [FRASES[clave](h.cuantos)] : [];
  });
  if (!frases.length) return null;
  const junto = `${frases.join('; ')}.`;
  return { title: `Revisa la sala de ${sala}`.slice(0, 120), message: junto.charAt(0).toUpperCase() + junto.slice(1) };
}
