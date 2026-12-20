/**
 * «Escribe el atajo» (Adam, 20-12-2026): en lugar de elegir un formato, se escribe lo que se quiere asignar y la IA
 * (`POST ai/asistente/interpretar`, la misma de «Asignar con IA») lo interpreta para la persona elegida. Se enseña
 * «Entendí: …» y, con «Aplicar», se crea lo que no necesita revisión. Lo que sí la necesita (una duda, un cliente o
 * proyecto por dar de alta, varios días, un bloqueo) no se crea aquí: se manda a «Asignar con IA».
 *
 * Es lógica pura y sus pasos de red entran por `DEPS`, para probarla sin servidor. No duplica el asistente: usa sus
 * mismas reglas (`payloadFinal`, `bloqueos`, `pasosEquipo`) con la secuencia mínima de «crear».
 */
import {
  agendaFinal,
  ayudantesEfectivos,
  bloqueos,
  camposEfectivos,
  clientePendiente,
  conProyecto,
  crearActividad,
  cupoEfectivo,
  dudaPendiente,
  herramientasEfectivas,
  pasosEquipo,
  payloadFinal,
  proyectoNuevoEfectivo,
  sumarAlEquipo,
  textoCuando,
  tipoEfectivo,
  type Agenda,
  type Ajustes,
  type PropuestaActividad,
  type RespuestaAsistente,
} from "@/lib/asistente-ia-api";
import { campoVacio, definirCamposEvidencia, type Momento } from "@/lib/evidencia-campos";
import { definirRequisitos } from "@/lib/herramientas-checklist";
import { ligarActividad } from "@/lib/ligar-actividad-api";
import { formatApiError } from "@/lib/erp-api";
import type { RoleKey } from "@/lib/rbac/roles";

export const MENSAJE_SIN_PERSONA = "Elige primero a quién se la asignas";
export const MENSAJE_ATAJO_CORTO = "Escribe qué quieres asignar, por ejemplo: instalación de 6 cámaras en Toks el lunes";
export const MIN_LARGO_ATAJO = 6;
export const MAX_LARGO_ATAJO = 600;

export type PersonaAtajo = {
  id: number;
  nombre: string;
  email?: string | null;
  /** `HH:MM` de su entrada; sin hora dicha la actividad empieza a esa hora. */
  horaEntrada?: string | null;
};

/** Lo que se le manda a la IA: la persona elegida va por delante, como en «¿Curso de qué?» (`textoAclarado`). */
export function textoParaPersona(nombre: string | null | undefined, texto: string | null | undefined): string | null {
  const quien = (nombre ?? "").trim();
  const dicho = (texto ?? "").trim().replace(/\s+/g, " ");
  if (!quien || !dicho) return null;
  return `Que ${quien}: ${dicho}`.slice(0, 2000);
}

/** ¿Ya se puede interpretar? Devuelve lo que falta, en palabras sencillas, o null. */
export function faltaParaInterpretar(persona: PersonaAtajo | null | undefined, texto: string): string | null {
  if (!persona) return MENSAJE_SIN_PERSONA;
  if (texto.trim().length < MIN_LARGO_ATAJO) return MENSAJE_ATAJO_CORTO;
  return null;
}

export type ContextoAtajo = {
  persona: PersonaAtajo;
  creadorEmail?: string | null;
  isSuperAdmin?: boolean;
  v2Role?: RoleKey | null;
  opciones?: RespuestaAsistente["opciones"];
};

export type RevisionAtajo = {
  payload: Record<string, unknown>;
  agenda: Agenda;
  /** Por qué no se puede crear aquí. Vacío = lista para aplicar. */
  motivos: string[];
  lista: boolean;
};

const TIPOS_SERVICIO_SIN_PROYECTO = ["CORRECTIVO", "PREVENTIVO", "GARANTIA", "SERVICIO"];

/** Qué cuerpo se mandaría para esta propuesta y si hay algo que revisar antes. Siempre a nombre de la persona elegida. */
export function revisarPropuesta(p: PropuestaActividad, ctx: ContextoAtajo): RevisionAtajo {
  const { persona, opciones } = ctx;
  const destinoEmail = persona.email ?? null;
  const entrada = persona.horaEntrada ?? null;
  const tipo = tipoEfectivo(p, {});
  const clienteId = Number(p.payload.clientId ?? p.cliente?.id);
  const proyectosCliente = (opciones?.proyectos ?? []).filter((x) => x.clientId === clienteId);
  const lleva = tipo === "servicio" || conProyecto(tipo);
  // Como «Asignar con IA»: si el cliente tiene un solo proyecto, es ese.
  const unico = !proyectoNuevoEfectivo(p, {}) && proyectosCliente.length === 1 && lleva;
  const ajustes: Ajustes = { responsableId: persona.id, ...(unico ? { projectId: proyectosCliente[0].id } : {}) };

  const payload = payloadFinal(p, ajustes, { destinoEmail, proyectos: opciones?.proyectos, sucursales: opciones?.sucursales, entrada });
  const agenda = agendaFinal(p, ajustes, entrada);
  const pendiente = clientePendiente(p, ajustes);
  const proyectoNuevo = proyectoNuevoEfectivo(p, ajustes);
  const motivos = bloqueos(p, payload, {
    creadorEmail: ctx.creadorEmail,
    destinoEmail,
    v2Role: ctx.v2Role,
    isSuperAdmin: ctx.isSuperAdmin,
    agenda,
    clienteNuevo: pendiente,
    proyectoNuevo,
  });

  const duda = dudaPendiente(p, {});
  if (duda) motivos.unshift(`La IA pregunta: ${duda}`);
  for (const f of p.faltantes ?? []) if (f.trim()) motivos.push(f.trim());
  if (pendiente) motivos.push(`Falta dar de alta al cliente «${pendiente}».`);
  if (proyectoNuevo && !payload.projectId) motivos.push(`Falta crear el proyecto «${proyectoNuevo}».`);
  if (agenda.dia && agenda.hasta && agenda.hasta > agenda.dia) {
    motivos.push("Dura varios días: se reparte día por día en «Asignar con IA».");
  }
  if (
    proyectosCliente.length &&
    !payload.projectId &&
    !proyectoNuevo &&
    lleva &&
    !TIPOS_SERVICIO_SIN_PROYECTO.includes(String(payload.ticketType))
  ) {
    motivos.push("Elige de qué proyecto es esta actividad.");
  }
  const unicos = [...new Set(motivos)];
  return { payload, agenda, motivos: unicos, lista: unicos.length === 0 };
}

/** «Entendí: …»: lo que dijo la IA de una propuesta, en una línea y lo de dónde y cuándo en otra. */
export function lineaEntendida(p: PropuestaActividad, rev: Pick<RevisionAtajo, "agenda">, hoy: string): { titulo: string; detalle: string } {
  const titulo = (p.resumen ?? "").trim() || [p.titulo, p.tipoEtiqueta].filter((x) => x && x.trim()).join(" · ");
  const detalle = [p.destinoEtiqueta?.trim(), textoCuando(rev.agenda, hoy)].filter(Boolean).join(" · ");
  return { titulo, detalle };
}

/** Los pasos de red de «crear»; en las pruebas se sustituyen. */
export type DepsAplicar = {
  crearActividad: typeof crearActividad;
  sumarAlEquipo: typeof sumarAlEquipo;
  ligarActividad: typeof ligarActividad;
  definirCamposEvidencia: typeof definirCamposEvidencia;
  definirRequisitos: typeof definirRequisitos;
};

export const DEPS: DepsAplicar = { crearActividad, sumarAlEquipo, ligarActividad, definirCamposEvidencia, definirRequisitos };

export type ActividadAplicada = { id: number; folio?: string; avisos: string[] };

/**
 * Crea la actividad y lo que le cuelga (cliente comercial, campos de evidencia, herramientas y equipo), igual que
 * «Asignar con IA». Si el alta falla, lanza; si falla algo de después, la actividad ya existe y queda dicho en `avisos`.
 */
export async function aplicarPropuesta(
  token: string,
  p: PropuestaActividad,
  rev: RevisionAtajo,
  persona: PersonaAtajo,
  deps: DepsAplicar = DEPS,
): Promise<ActividadAplicada> {
  const { payload } = rev;
  const creada = await deps.crearActividad(token, payload);
  const avisos: string[] = [];

  if (p.clienteComercial && !payload.clientId && !payload.projectId) {
    try {
      await deps.ligarActividad(token, creada.id, { destino: "COMERCIAL", clienteFinalId: p.clienteComercial.id });
    } catch (e) {
      avisos.push(`No quedó a nombre de ${p.clienteComercial.nombre}: ${formatApiError(e, "error de conexión")}. Lígala desde la actividad.`);
    }
  }

  const campos = camposEfectivos(p, {});
  if (campos.length) {
    try {
      await deps.definirCamposEvidencia(
        token,
        creada.id,
        campos.map((c) => ({ ...campoVacio(c.nombre, c.momentos as Momento[]), notas: (c.notas ?? "").slice(0, 500) })),
      );
    } catch (e) {
      avisos.push(`No se guardaron los campos de evidencia: ${formatApiError(e, "error de conexión")}. Agrégalos desde la actividad.`);
    }
  }

  const ayudantes = ayudantesEfectivos(p, {});
  const herramientas = herramientasEfectivas(p, {});
  if (herramientas.length) {
    try {
      await deps.definirRequisitos(
        token,
        creada.id,
        herramientas.map((h) => ({ descripcion: h.descripcion.trim(), cantidad: h.cantidad })),
        [persona.id, ...ayudantes.map((a) => a.id)].filter((id) => id > 0),
        false,
      );
    } catch (e) {
      avisos.push(`No se guardaron las herramientas: ${formatApiError(e, "error de conexión")}. Agrégalas desde la actividad.`);
    }
  }

  const pasos = pasosEquipo(p, payload, persona.email ?? null, { cupo: cupoEfectivo(p, {}), ayudantes });
  for (const paso of pasos) {
    try {
      await deps.sumarAlEquipo(token, creada.id, paso);
    } catch (e) {
      avisos.push(`No se guardó el equipo: ${formatApiError(e, "error de conexión")}. Ponlo desde la actividad.`);
      break;
    }
  }
  return { id: creada.id, folio: creada.anNumber, avisos };
}
