/**
 * El chat de «Asignar con IA» (Adam, 21-12-2026: «que si necesita más información se la solicite y se lo puedan escribir
 * en el chat»). Lo que falta se pregunta junto, se contesta en la misma caja y las tarjetas se rehacen sin perder lo ya
 * creado ni lo que se corrigió a mano. Puro: la pantalla solo pinta lo que sale de aquí.
 */
import {
  camposEfectivos,
  clienteCambiado,
  clienteDePropuesta,
  dudaPendiente,
  nombreComparable,
  type Ajustes,
  type MensajeChat,
  type PreguntaAsistente,
  type PropuestaActividad,
  type RespuestaAsistente,
} from "@/lib/asistente-ia-api";
import { expandirPropuestasMultiDia } from "@/lib/asistente-desglose-dias";

/** Lo que acepta la API por pedido. */
export const MAX_CONVERSACION = 24;
const MAX_MENSAJE = 2000;

/** Agrega un mensaje; si ya son muchos, se queda el pedido original y lo más reciente. */
export function sumarMensaje(conversacion: readonly MensajeChat[], de: MensajeChat["de"], texto: string | null | undefined): MensajeChat[] {
  const limpio = (texto ?? "").trim().slice(0, MAX_MENSAJE);
  const todos = limpio ? [...conversacion, { de, texto: limpio }] : [...conversacion];
  return todos.length <= MAX_CONVERSACION ? todos : [todos[0], ...todos.slice(1 - MAX_CONVERSACION)];
}

/** Las preguntas como se leen en el chat: una sola, o todas numeradas. */
export function mensajeDePreguntas(preguntas: readonly PreguntaAsistente[]): string | null {
  if (!preguntas.length) return null;
  if (preguntas.length === 1) return preguntas[0].texto;
  return ["Me falta esto para dejarlas completas:", ...preguntas.map((q, i) => `${i + 1}. ${q.texto}`)].join("\n");
}

/** La respuesta lista para pintarse: si una propuesta se reparte en varios días, sus preguntas siguen a cada día. */
export function prepararRespuesta(r: RespuestaAsistente): RespuestaAsistente {
  const propuestas: PropuestaActividad[] = [];
  const nuevos = (r.propuestas ?? []).map((p) => {
    const partes = expandirPropuestasMultiDia([p]);
    const desde = propuestas.length;
    propuestas.push(...partes);
    return partes.map((_, k) => desde + k);
  });
  if (!Array.isArray(r.preguntas)) return { ...r, propuestas };
  return { ...r, propuestas, preguntas: r.preguntas.map((q) => ({ ...q, indices: q.indices.flatMap((i) => nuevos[i] ?? []) })) };
}

/** ¿Lo que pregunta ya se resolvió a mano en la tarjeta? */
export function preguntaResuelta(q: Pick<PreguntaAsistente, "clave" | "texto">, p: PropuestaActividad, aj: Ajustes): boolean {
  switch (q.clave) {
    case "que":
      return dudaPendiente({ duda: q.texto, titulo: p.titulo }, aj) === null;
    case "quien":
      return Boolean(aj.responsableId);
    case "cliente":
      return Boolean(aj.clientId || aj.clienteNuevo);
    // El proyecto y la sucursal que se preguntan son del cliente que venía: con otro cliente mandan las reglas de siempre.
    case "proyecto":
      return Boolean(aj.projectId || aj.proyectoNuevo?.trim()) || clienteCambiado(p, aj);
    case "lugar":
      return Boolean(aj.lugar?.trim()) || clienteCambiado(p, aj);
    case "dias":
      return Boolean(aj.hasta || aj.duracionMin);
    default:
      return false;
  }
}

/** Las preguntas que impiden crear esta tarjeta. */
export function preguntasQueBloquean(preguntas: readonly PreguntaAsistente[], i: number, p: PropuestaActividad, aj: Ajustes): PreguntaAsistente[] {
  return preguntas.filter((q) => q.obligatoria && q.indices.includes(i) && !preguntaResuelta(q, p, aj));
}

/** Las que todavía hay que contestar: de alguna tarjeta por crear y sin resolver a mano. */
export function preguntasVigentes(
  preguntas: readonly PreguntaAsistente[],
  propuestas: readonly PropuestaActividad[],
  ajustes: Readonly<Record<number, Ajustes | undefined>>,
  cerrada: (i: number) => boolean,
): PreguntaAsistente[] {
  return preguntas.flatMap((q) => {
    const indices = q.indices.filter((i) => propuestas[i] && !cerrada(i) && !preguntaResuelta(q, propuestas[i], ajustes[i] ?? {}));
    return indices.length ? [{ ...q, indices }] : [];
  });
}

/** Avisos generales que sobran cuando la pregunta ya dice lo mismo con sus datos. */
const LO_DICE_LA_PREGUNTA: Partial<Record<PreguntaAsistente["clave"], string[]>> = {
  quien: ["Elige a quién se le asigna."],
  cliente: ["Un servicio necesita un cliente registrado."],
  proyecto: ["Elige el proyecto.", "Elige de qué proyecto es esta actividad."],
};

/** Por qué no se puede crear, con las palabras de cada pregunta por delante y sin decirlo dos veces. */
export function motivosConPreguntas(motivos: readonly string[], bloquean: readonly PreguntaAsistente[]): string[] {
  const sobran = new Set(bloquean.flatMap((q) => LO_DICE_LA_PREGUNTA[q.clave] ?? []));
  return [...new Set([...bloquean.map((q) => q.texto), ...motivos.filter((m) => !sobran.has(m))])];
}

/** El renglón que deja una opción en el texto; si dos preguntas ofrecen lo mismo («Sin traslado»), dice de cuál es. */
export function lineaDeOpcion(preguntas: readonly PreguntaAsistente[], n: number, opcion: string): string {
  const repetida = preguntas.filter((q) => q.opciones.includes(opcion)).length > 1;
  return repetida ? `En la ${n + 1}: ${opcion}` : opcion;
}

const renglones = (texto: string) => texto.split("\n").map((x) => x.trim()).filter(Boolean);

/** ¿Esa opción ya está puesta en el texto? */
export function opcionPuesta(texto: string, preguntas: readonly PreguntaAsistente[], n: number, opcion: string): boolean {
  return renglones(texto).includes(lineaDeOpcion(preguntas, n, opcion));
}

/** Pone la opción en el texto en lugar de otra de la misma pregunta; tocarla otra vez la quita. */
export function alternarOpcion(texto: string, preguntas: readonly PreguntaAsistente[], n: number, opcion: string): string {
  const deEsta = new Set((preguntas[n]?.opciones ?? []).map((o) => lineaDeOpcion(preguntas, n, o)));
  const puesta = opcionPuesta(texto, preguntas, n, opcion);
  const resto = renglones(texto).filter((x) => !deEsta.has(x));
  return (puesta ? resto : [...resto, lineaDeOpcion(preguntas, n, opcion)]).join("\n");
}

/** Con una sola pregunta la opción se manda sola, junto con lo que ya estuviera escrito. */
export function respuestaConOpcion(texto: string, opcion: string): string {
  return [...renglones(texto).filter((x) => x !== opcion), opcion].join("\n").slice(0, MAX_MENSAJE);
}

/** Una tarjeta que ya estaba en pantalla cuando llegó la respuesta nueva. */
export type TarjetaPrevia = {
  propuesta: PropuestaActividad;
  ajustes: Ajustes;
  /** Ya se creó (o va a medias en una serie): se queda como está. */
  creada?: boolean;
  descartada?: boolean;
  /** Fechas y etapa que puso el sistema por el proyecto: no son un ajuste a mano. */
  automatico?: Pick<Ajustes, "dia" | "hasta" | "etapaId">;
};

export type Reemplazo = {
  propuestas: PropuestaActividad[];
  preguntas: PreguntaAsistente[];
  ajustes: Record<number, Ajustes>;
  /** De qué tarjeta anterior viene cada una (null = nueva), para conservar su estado. */
  origen: Array<number | null>;
};

const llave = (persona: number | string | null | undefined, titulo: string, dia: string | null | undefined) =>
  `${persona ?? ""}|${nombreComparable(titulo)}|${dia ?? ""}`;

/** Misma persona, mismo título y mismo día: como la propuso la IA y como quedó corregida. */
function llavesDe(p: PropuestaActividad, aj: Ajustes): string[] {
  const persona = p.responsable?.id ?? nombreComparable(p.textoResponsable);
  const dia = p.agenda?.dia ?? null;
  return [
    ...new Set([
      llave(persona, p.titulo, dia),
      llave(aj.responsableId ?? persona, aj.titulo ?? p.titulo, aj.dia !== undefined ? aj.dia || null : dia),
    ]),
  ];
}

/** Lo que se corrigió a mano y sigue valiendo: se suelta solo el dato que la respuesta nueva trae distinto. */
export function ajustesQueSiguen(antes: TarjetaPrevia, nueva: PropuestaActividad): Ajustes {
  const { propuesta: vieja, automatico } = antes;
  const aj: Ajustes = { ...antes.ajustes };
  const soltar = (...claves: Array<keyof Ajustes>) => claves.forEach((k) => delete aj[k]);
  for (const k of ["dia", "hasta", "etapaId"] as const) if (automatico && k in automatico && aj[k] === automatico[k]) soltar(k);

  const cambio = <T,>(a: T, b: T) => Boolean(b) && a !== b;
  const proyecto = (p: PropuestaActividad) => Number(p.payload.projectId ?? p.proyecto?.id ?? 0) || null;
  if (cambio(vieja.responsable?.id, nueva.responsable?.id)) soltar("responsableId");
  if (cambio(clienteDePropuesta(vieja), clienteDePropuesta(nueva))) soltar("clientId", "clienteNuevo", "clienteNuevoConfirmado");
  if (cambio(proyecto(vieja), proyecto(nueva))) soltar("projectId", "proyectoNuevo", "etapaId");
  if (cambio(vieja.payload.branchName, nueva.payload.branchName)) soltar("lugar");
  if (vieja.tipo !== nueva.tipo || (vieja.tipoClave ?? null) !== (nueva.tipoClave ?? null)) soltar("tipo", "subtipo", "otroNombre");
  if (nueva.duracionOrigen === "dicha" && vieja.duracionMin !== nueva.duracionMin) soltar("duracionMin", "estandarCambiadoMotivo");
  if (vieja.agenda?.dia !== nueva.agenda?.dia) soltar("dia", "hasta");
  if (nueva.agenda?.horaDicha && vieja.agenda?.hora !== nueva.agenda.hora) soltar("hora");
  if (cambio(vieja.agenda?.compromiso, nueva.agenda?.compromiso)) soltar("compromiso");
  const nombres = (p: PropuestaActividad) => camposEfectivos(p, {}).map((c) => c.nombre).join("|");
  if (nombres(vieja) !== nombres(nueva)) soltar("campos");
  for (const k of Object.keys(aj) as Array<keyof Ajustes>) if (aj[k] === undefined) delete aj[k];
  return aj;
}

/**
 * Las tarjetas nuevas en lugar de las anteriores. Lo creado se queda (al final) y no se vuelve a proponer; lo descartado
 * sigue descartado; lo corregido a mano se conserva en la tarjeta que es de la misma persona, título y día.
 */
export function reemplazarTarjetas(previas: readonly TarjetaPrevia[], nuevas: readonly PropuestaActividad[], preguntas: readonly PreguntaAsistente[] = []): Reemplazo {
  const libres = new Set(nuevas.map((_, i) => i));
  const pareja = new Map<number, number>();
  const orden = previas.map((_, i) => i).sort((a, b) => Number(Boolean(previas[b].creada)) - Number(Boolean(previas[a].creada)));
  const conPareja = new Set<number>();
  // Primero como las propuso la IA; después, como quedaron corregidas.
  for (const vuelta of [0, 1]) {
    for (const i of orden) {
      const suya = conPareja.has(i) ? undefined : llavesDe(previas[i].propuesta, previas[i].ajustes)[vuelta];
      const k = suya === undefined ? undefined : [...libres].find((n) => llavesDe(nuevas[n], {})[0] === suya);
      if (k === undefined) continue;
      libres.delete(k);
      conPareja.add(i);
      pareja.set(k, i);
    }
  }

  // Los días que faltan de una serie empezada siguen siendo de esa serie.
  const series = new Map<unknown, unknown>();
  for (const [k, i] of pareja) {
    const vieja = previas[i].propuesta.payload.serieClave;
    if (previas[i].creada && vieja && nuevas[k].payload.serieClave) series.set(nuevas[k].payload.serieClave, vieja);
  }

  const propuestas: PropuestaActividad[] = [];
  const ajustes: Record<number, Ajustes> = {};
  const origen: Array<number | null> = [];
  const lugar = new Map<number, number>();
  nuevas.forEach((p, k) => {
    const i = pareja.get(k);
    if (i !== undefined && previas[i].creada) return;
    lugar.set(k, propuestas.length);
    if (i !== undefined) ajustes[propuestas.length] = ajustesQueSiguen(previas[i], p);
    origen.push(i ?? null);
    const serie = series.get(p.payload.serieClave);
    propuestas.push(serie ? { ...p, payload: { ...p.payload, serieClave: serie } } : p);
  });
  previas.forEach((t, i) => {
    if (!t.creada) return;
    ajustes[propuestas.length] = t.ajustes;
    origen.push(i);
    propuestas.push(t.propuesta);
  });
  return {
    propuestas,
    ajustes,
    origen,
    preguntas: preguntas.flatMap((q) => {
      const indices = q.indices.flatMap((k) => lugar.get(k) ?? []);
      return indices.length ? [{ ...q, indices }] : [];
    }),
  };
}

export type PorCrear = { persona: string | null | undefined; titulo: string; motivos: readonly string[] };

/** El botón que las crea todas: cuántas están listas y qué le falta a cada una de las otras. */
export function resumenDeCrear(tarjetas: readonly PorCrear[]): { texto: string; listas: number; faltan: Array<{ quien: string; motivo: string }> } {
  const listas = tarjetas.filter((t) => !t.motivos.length).length;
  const nombre = (t: PorCrear) => t.persona?.trim() || "Sin persona";
  return {
    listas,
    texto: listas === tarjetas.length ? `Asignar ${listas}` : `Asignar ${listas} de ${tarjetas.length}`,
    faltan: tarjetas
      .filter((t) => t.motivos.length)
      .map((t) => ({
        // Con dos tarjetas de la misma persona, el nombre solo no dice de cuál se habla.
        quien: tarjetas.filter((x) => nombre(x) === nombre(t)).length > 1 ? `${nombre(t)}, «${t.titulo}»` : nombre(t),
        motivo: t.motivos.join(" "),
      })),
  };
}
