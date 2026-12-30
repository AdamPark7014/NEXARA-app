/**
 * Asistente de actividades con IA (API `ai/asistente/*`).
 *
 * La IA solo propone: cada propuesta trae el cuerpo listo para `POST /activities`, que es
 * quien crea, notifica y revisa permisos como en el alta manual. La tarjeta deja corregir
 * cada campo con las mismas reglas del formulario «Asignar» (tipo y subtipo, día y hora, último
 * día si dura varios, tiempo estimado obligatorio, encargo según la persona, etapa del proyecto).
 */
import { buildApiUrl } from "@/lib/api-base";
import { manejarErrorJornada } from "@/lib/jornada-candado";
import {
  ACTIVITY_KINDS,
  TAREA_OTRO_CHIP,
  TAREA_TIPOS,
  canOfferAssignmentCharge,
  esOtroLibre,
  forcesDespachoOnly,
  forcesEjecucionOnly,
  formatDispatchHeadcountNote,
  kindsForAssignment,
  nombreOtroLibre,
  subtipoExistentePorNombre,
  subtipoTareaVista,
  ticketTypeCustomDeOtro,
  validarNombreOtro,
  type ActivityKind,
} from "@/lib/activity-kinds";
import type { AreaClave, TipoActividad } from "@/lib/tipos-actividad";
import type { RoleKey } from "@/lib/rbac/roles";
import { HORA_INICIO_POR_OMISION, horaDeEntrada } from "@/lib/ops-activity-form";
import { createSalesClient, provisionSalesServiceClient } from "@/lib/sales-api";
import { sistemaParaGuardar } from "@/lib/sistemas-actividad";
import { motivoValido } from "@/lib/tiempo-estandar";
import type { Complejidad } from "@/lib/complejidad";
import { formatMinutes } from "@/lib/activity-labels";

export type Referencia = { id: number; nombre: string };
export type Encargo = "ejecucion" | "despacho";
export type Prioridad = "Alta" | "Media" | "Baja";
export type AyudantePropuesto = { id: number; nombre: string };
export type HerramientaPropuesta = { descripcion: string; cantidad: number };

/**
 * Día (AAAA-MM-DD), hora (HH:MM) y último día, en hora de Ciudad de México. `compromiso` es
 * «Entregar a más tardar» (HH:MM del mismo día; sin periodo).
 */
export type Agenda = {
  dia: string | null;
  hora: string | null;
  hasta: string | null;
  horaDicha: boolean;
  /** La hora es la entrada de quien ejecuta (no se dijo): cambia si se elige a otra persona. */
  horaPorEntrada?: boolean;
  /** false = no dijeron cuándo y el API propuso hoy (o el siguiente día si ya acabó la jornada). */
  diaDicho?: boolean;
  compromiso?: string | null;
};

/** Un nombre que el API corrigió («talks» → Grupo Tox), para decirlo en su campo. */
export type Correccion = {
  campo: "responsable" | "cliente" | "sucursal" | "proyecto" | "lugar";
  de: string;
  a: string;
  como: "apodo" | "parecido";
};

/** Un campo de evidencia propuesto por elemento («Cámara 1» con antes, en progreso y después). */
export type CampoPropuesto = { nombre: string; momentos: string[]; notas?: string };

/** Un mensaje del pedido: lo que escribió la persona o lo que se le preguntó. */
export type MensajeChat = { de: "persona" | "ia"; texto: string };

export type ClavePregunta = "que" | "quien" | "cliente" | "proyecto" | "lugar" | "cuando" | "sistema" | "cantidad" | "falla" | "dias";

/** Cómo se contesta una pregunta: tocando una opción, con un número o con texto. */
export type EntradaPregunta = "opciones" | "numero" | "texto";

/** Algo que falta y se contesta en el chat. `obligatoria`: sin eso la tarjeta no se crea. */
export type PreguntaAsistente = {
  clave: ClavePregunta;
  texto: string;
  opciones: string[];
  obligatoria: boolean;
  /** Tarjetas a las que les falta (posición en `propuestas`). */
  indices: number[];
  /** Para pintarla como módulo (`asistente-ia-modulos.ts`). Una API anterior no los trae. */
  titulo?: string;
  /** Sin la lista de opciones, que ya se ve abajo. */
  corta?: string;
  entrada?: EntradaPregunta;
  ejemplo?: string;
  /** Cómo se manda lo contestado; `{r}` es la respuesta. */
  frase?: string;
};

/** A dónde se trasladan; `minutos` es de ida y vuelta. */
export type Traslado = { lugar: string; direccion: string | null; lat: number | null; lng: number | null; minutos: number | null };

/** El tipo ya casado con su área: en la tarjeta solo se cambia por otro de la misma área. */
export type TipoUnico = { clave: string; nombre: string; area: AreaClave; areaNombre: string; grupo?: string | null };

/** Lo que no puede crear quien asigna, y a quién se lo pide. */
export type SolicitudDeAlta = { clase: "cliente" | "proyecto"; nombre: string; a: Referencia | null };

/** Si quien asigna puede crear clientes y proyectos, y a quién le toca en cada área si no. */
export type Altas = { cliente: boolean; proyecto: boolean; a: Partial<Record<AreaClave, Referencia | null>> };

export type PropuestaActividad = {
  /** Una API anterior al 27-12-2026 no lo trae: ahí el tipo se elige como antes. */
  tipoUnico?: TipoUnico;
  /** Tipo del catálogo («proyectos.instalacion») y cómo se lee («Proyectos · Instalación»). API anterior: no vienen. */
  tipoClave?: string | null;
  tipoNombre?: string | null;
  /** De qué sistema es el trabajo («Cámaras (CCTV)»). */
  sistema?: string | null;
  traslado?: Traslado | null;
  preguntas?: Array<Omit<PreguntaAsistente, "indices">>;
  /** Proyecto que no existe y se crea al confirmar (con el cliente de la tarjeta). */
  proyectoNuevo?: string | null;
  /** Cliente comercial al que se le abre `proyectoNuevo`: todavía no tiene cliente de operación, se crea con el proyecto. */
  proyectoNuevoCliente?: Referencia | null;
  /**
   * Pregunta cuando la actividad es ambigua («curso» → «¿De qué es el curso…?»). Mientras esté, no se crea: se responde
   * en la tarjeta (se vuelve a interpretar) o se reescribe el título (Adam, 18-12-2026). Opcional: API anterior.
   */
  duda?: string | null;
  /** Cliente comercial (Operativo › Clientes): la actividad se liga a él al crearla. */
  clienteComercial?: Referencia | null;
  /** Dónde queda: proyecto, cliente de servicio, cliente comercial o interna, y la frase para la tarjeta. */
  destino?: "PROYECTO" | "SERVICIO" | "COMERCIAL" | "INTERNO";
  /** El área de Nexara (Adam, 18-12-2026). */
  area?: "Operativo" | "Proyectos" | "Servicios" | "Comercial";
  destinoEtiqueta?: string;
  /** Campos de evidencia por elemento; se guardan al crear la actividad. */
  camposEvidencia?: CampoPropuesto[];
  tipo: ActivityKind;
  tipoEtiqueta: string;
  razonTipo: string;
  resumen: string;
  titulo: string;
  textoResponsable: string | null;
  responsable: Referencia | null;
  responsableCandidatos: Referencia[];
  textoCliente: string | null;
  cliente: Referencia | null;
  clienteCandidatos: Referencia[];
  sucursal: Referencia | null;
  proyecto: Referencia | null;
  proyectoCandidatos: Referencia[];
  fechaInicio: string | null;
  /** Opcionales solo mientras conviven una web nueva y un API anterior al despliegue. */
  agenda?: Agenda;
  duracionMin?: number | null;
  prioridad?: Prioridad;
  encargo?: Encargo | null;
  indicaciones?: string | null;
  /** De dónde salió el responsable: dicho, el más probable entre varios o sugerido porque nadie dijo quién. */
  responsableOrigen?: "dicho" | "probable" | "sugerido" | null;
  /** Cliente que no está registrado: se da de alta al confirmar («Toks»). */
  clienteNuevo?: string | null;
  /** dicha = la dijeron; estimada = la tabla de tiempos. */
  duracionOrigen?: "dicha" | "estimada";
  duracionDetalle?: string | null;
  /** Complejidad leída por la IA (`comp`). */
  complejidad?: Complejidad | null;
  /** Personas del catálogo que acompañan («con Juan y Pedro»). */
  ayudantes?: AyudantePropuesto[];
  /** Checklist inferido («lleva la escalera y el taladro»). */
  herramientas?: HerramientaPropuesta[];
  /** Cupo de personas del despacho, si lo dijeron. */
  cupo?: number | null;
  /** Por qué se propuso a esa persona o ese cliente: se lee al abrir su renglón (también va en `avisos`). */
  notaResponsable?: string | null;
  notaCliente?: string | null;
  /** Lo que no se pudo proponer: el responsable si nombraron a alguien que no existe, o el proyecto. */
  faltantes: string[];
  avisos: string[];
  /** Opcional mientras conviven una web nueva y un API anterior. */
  correcciones?: Correccion[];
  payload: Record<string, unknown>;
};

export type ProyectoOpcion = Referencia & { clientId: number; /** API anterior al 18-12: no viene. */ clienteNombre?: string | null };

/** Sucursal registrada: el lugar de la tarjeta se elige de aquí o se escribe libre. */
export type SucursalOpcion = Referencia & {
  clientId: number;
  branchNumber: string | null;
  city: string | null;
  state: string | null;
  address: string | null;
};

export type RespuestaAsistente = {
  propuestas: PropuestaActividad[];
  aclaracion: string | null;
  uso: { modelo: string; tokensEntrada: number; tokensSalida: number; usdAprox: number | null } | null;
  /** Clientes y proyectos activos, para cambiar el tipo en la tarjeta (no pasan por la IA). */
  opciones?: {
    clientes: Array<Referencia & { sectores?: string[] }>;
    proyectos: ProyectoOpcion[];
    sucursales?: SucursalOpcion[];
    /** Qué tipos puede recibir cada persona, por su id. Si viene, manda; una API anterior no la trae. */
    recibe?: Record<string, string[]>;
  };
  /** Lo que falta, junto y sin repetir. Una API anterior no lo trae: ahí se pregunta por tarjeta (`duda`). */
  preguntas?: PreguntaAsistente[];
  mensaje?: string | null;
  altas?: Altas;
  /** Solo cuando las propuestas son para quien escribe (autoasignación con IA): quién es y a qué hora entra. */
  yo?: PersonaAsignable;
};

export type PersonaAsignable = {
  id: number;
  nombre: string;
  email?: string | null;
  /** `HH:MM` de su entrada (10:00 salvo que tenga otra); null = sin horario. */
  horaEntrada?: string | null;
};

async function pedir<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    credentials: "include",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(text || `HTTP ${res.status}`);
    manejarErrorJornada(err);
    throw err;
  }
  return (await res.json()) as T;
}

/**
 * `modelo` y `mensaje` son opcionales: quien no puede usar el asistente recibe solo `{ disponible: false }`, y a quien sí
 * puede la API le manda `mensaje` (una frase en español para mostrar tal cual) cuando la IA no está.
 *
 * `paraMi`: quien no tiene gente a cargo lo usa solo para autoasignarse. Llega con `disponible: false` (así una versión
 * anterior no le enseña el panel de repartir) y las propuestas salen a su nombre.
 */
export function estadoAsistente(token: string) {
  return pedir<{ disponible: boolean; paraMi?: boolean; modelo?: string; mensaje?: string }>(token, "ai/asistente/estado");
}

/**
 * El servidor corta cada intento a los ~10 s con un reintento; aquí se espera a lo más 25 s
 * para que el botón nunca se quede girando.
 */
export const ESPERA_INTERPRETAR_MS = 25_000;

/** Una API anterior rechaza los campos que no conoce: se le vuelve a pedir solo con el texto. */
const NO_CONOCE_EL_CHAT = /(version|conversacion)\W{1,4}(no se admite|should not exist)/;

/**
 * `chat`: la pantalla enseña las preguntas y manda lo que ya se dijo (`conversacion`, sin contar `texto`). Sin él se pide
 * como siempre y lo que falta llega en `duda` por tarjeta (lo usa «Escribe el atajo»).
 */
export async function interpretar(token: string, texto: string, chat?: { conversacion?: MensajeChat[] }) {
  const llamar = (cuerpo: Record<string, unknown>) =>
    pedir<RespuestaAsistente>(token, "ai/asistente/interpretar", {
      method: "POST",
      body: JSON.stringify(cuerpo),
      signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(ESPERA_INTERPRETAR_MS) : undefined,
    });
  try {
    if (!chat) return await llamar({ texto });
    const previos = chat.conversacion ?? [];
    try {
      return await llamar({ texto, ...(previos.length ? { conversacion: previos } : {}), version: 4 });
    } catch (e) {
      if (!(e instanceof Error) || !NO_CONOCE_EL_CHAT.test(e.message)) throw e;
      const dicho = [...previos.filter((m) => m.de === "persona").map((m) => m.texto), texto].join(". ");
      return await llamar({ texto: dicho.slice(0, 2000) });
    }
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new Error("La IA tardó demasiado en contestar.");
    }
    throw e;
  }
}

/** «Solicitar»: manda las actividades completas a quien da de alta; al aprobarlas se crea lo que falta y se asignan. */
export function solicitarAlta(token: string, cuerpo: { actividades: Record<string, unknown>[]; extras?: Record<string, unknown>[] }) {
  return pedir<{ estado: string; mensaje: string }>(token, "correcciones/altas", { method: "POST", body: JSON.stringify(cuerpo) });
}

export function personasAsignables(token: string) {
  return pedir<PersonaAsignable[]>(token, "users/assignable");
}

export function crearActividad(token: string, payload: Record<string, unknown>) {
  return pedir<{ id: number; anNumber?: string }>(token, "activities", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Autoasignación: la API pone responsable y creador = quien la pide, y fija tiempo y entrega desde el título. */
export function crearMiActividad(token: string, payload: Record<string, unknown>) {
  return pedir<{ id: number; anNumber?: string }>(token, "me/activities", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** Lo que la persona cambió en la tarjeta. `""` en día/último día = quitarlo. */
export type Ajustes = {
  /** Otro tipo de la misma área, del catálogo. */
  tipoElegido?: TipoActividad;
  tipo?: ActivityKind;
  /** Subtipo de tarea (etiqueta de `TAREA_TIPOS`), `Otro…`, o tipo de servicio (`TIPOS_SERVICIO`). */
  subtipo?: string;
  /** Nombre libre cuando el subtipo es «Otro…» (se guarda como `Otro: <nombre>`). */
  otroNombre?: string;
  /** Etapa del cronograma del proyecto (la que propone «Asignar»). */
  etapaId?: number | null;
  responsableId?: number;
  clientId?: number | null;
  /** Nombre del cliente a dar de alta al confirmar (la opción «+ Agregar cliente»). */
  clienteNuevo?: string | null;
  /** Se vio el aviso de parecidos y es otro: se crea de todos modos. */
  clienteNuevoConfirmado?: boolean;
  projectId?: number | null;
  /** Nombre del proyecto a crear al confirmar; `""` = no crear (se elige uno existente). */
  proyectoNuevo?: string;
  proyectoResponsableId?: number;
  proyectoInicio?: string;
  proyectoFin?: string;
  /** Campos por elemento ya corregidos en la tarjeta. */
  campos?: CampoPropuesto[];
  titulo?: string;
  indicaciones?: string;
  /** Lugar: el nombre de una sucursal del cliente o texto libre. `""` = sin lugar. */
  lugar?: string;
  /** Sistema del trabajo (la lista de `sistemas-actividad.ts` u «Otro: …»). `""` = sin sistema. */
  sistema?: string;
  dia?: string;
  hora?: string;
  hasta?: string;
  /** «Entregar a más tardar» (HH:MM). `""` = sin hora límite (fin del día). */
  compromiso?: string;
  duracionMin?: number | null;
  prioridad?: Prioridad;
  encargo?: Encargo | null;
  complejidad?: Complejidad | null;
  ayudantes?: AyudantePropuesto[] | null;
  herramientas?: HerramientaPropuesta[] | null;
  cupo?: number | null;
  /** Motivo si se cambió el tiempo estimado respecto al estándar/estimado. */
  estandarCambiadoMotivo?: string | null;
};

/**
 * La pregunta que sigue abierta en la tarjeta. Se cierra respondiéndola (se vuelve a interpretar y llega otra propuesta)
 * o reescribiendo el título con al menos tres palabras que digan de qué es.
 */
export function dudaPendiente(p: Pick<PropuestaActividad, "duda" | "titulo">, aj: Pick<Ajustes, "titulo">): string | null {
  if (!p.duda) return null;
  const nuevo = (aj.titulo ?? "").trim();
  const palabras = nuevo.split(/\s+/).filter((w) => w.length > 2);
  if (nuevo && nuevo !== p.titulo.trim() && palabras.length >= 3) return null;
  return p.duda;
}

/** El texto que se vuelve a mandar a la IA con la respuesta a su pregunta: la misma actividad, con lo que faltaba. */
export function textoAclarado(
  p: Pick<PropuestaActividad, "titulo" | "responsable" | "textoResponsable" | "cliente" | "textoCliente">,
  respuesta: string,
  paraMi = false,
): string {
  const quien = paraMi ? null : p.responsable?.nombre ?? p.textoResponsable;
  const cliente = p.cliente?.nombre ?? p.textoCliente;
  return [quien ? `Que ${quien}:` : null, p.titulo, cliente && !p.titulo.includes(cliente) ? `de ${cliente}` : null, "—", respuesta.trim()]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}

export const TIPOS: ActivityKind[] = ["tarea", "servicio", "obra", "proyecto", "comercial", "administrativa"];
export const ETIQUETA_TIPO: Record<ActivityKind, string> = Object.fromEntries(
  TIPOS.map((t) => [t, ACTIVITY_KINDS[t].title]),
) as Record<ActivityKind, string>;

/** Tipos de servicio (mismos valores que `ticketType` del API). */
export const TIPOS_SERVICIO = [
  { id: "PREVENTIVO", label: "Preventivo" },
  { id: "CORRECTIVO", label: "Correctivo" },
  { id: "EMERGENCIA", label: "Emergencia" },
  { id: "INSTALACION", label: "Instalación" },
] as const;

/** Subtipos de tarea del catálogo (la IA no ofrece «Otro…»; la tarjeta sí). */
export const SUBTIPOS_TAREA = TAREA_TIPOS.map((t) => t.label);

/** Opciones del select de la tarjeta: catálogo + «Otro…». */
export const SUBTIPOS_TAREA_UI = [...SUBTIPOS_TAREA, TAREA_OTRO_CHIP];

export const conProyecto = (tipo: ActivityKind) => tipo === "obra" || tipo === "proyecto";

/** El tipo que va a quedar: el que eligió la persona o el que propuso la IA. */
export function tipoEfectivo(p: PropuestaActividad, aj: Ajustes): ActivityKind {
  return aj.tipoElegido?.coreKind ?? aj.tipo ?? p.tipo;
}

/** El área fija de la tarjeta; null con una API anterior. */
export function areaDe(p: PropuestaActividad): AreaClave | null {
  return p.tipoUnico?.area ?? null;
}

/** Todo lo del área de Proyectos va en un proyecto, aunque sea un traslado o una junta. */
export function llevaProyecto(p: PropuestaActividad, aj: Ajustes): boolean {
  const area = areaDe(p);
  return area ? area === "proyectos" : conProyecto(tipoEfectivo(p, aj));
}

function esOpcionOtroTarea(subtipo?: string | null): boolean {
  if (!subtipo) return false;
  if (subtipo === TAREA_OTRO_CHIP) return true;
  return esOtroLibre(subtipo);
}

/** Subtipo vigente según el tipo: el elegido, el de la IA o el de omisión del API. */
export function subtipoEfectivo(p: PropuestaActividad, aj: Ajustes): string | null {
  const tipo = tipoEfectivo(p, aj);
  if (aj.tipoElegido) return tipo === "servicio" ? aj.tipoElegido.ticketType : aj.tipoElegido.ticketTypeCustom;
  if (tipo === "tarea") {
    const ia = p.tipo === "tarea" ? String(p.payload.ticketTypeCustom ?? "") : "";
    if (aj.subtipo && SUBTIPOS_TAREA.includes(aj.subtipo)) return aj.subtipo;
    if (aj.subtipo && esOpcionOtroTarea(aj.subtipo)) {
      const nombre = (aj.otroNombre ?? nombreOtroLibre(aj.subtipo)).trim();
      return nombre ? ticketTypeCustomDeOtro(nombre) : TAREA_OTRO_CHIP;
    }
    if (SUBTIPOS_TAREA.includes(ia)) return ia;
    if (esOtroLibre(ia)) {
      const nombre = (aj.otroNombre ?? nombreOtroLibre(ia)).trim();
      return nombre ? ticketTypeCustomDeOtro(nombre) : TAREA_OTRO_CHIP;
    }
    // Sin catálogo de la IA: la tarjeta pide «Otro…» + nombre (el modelo no ofrece Otro).
    if (aj.otroNombre?.trim()) return ticketTypeCustomDeOtro(aj.otroNombre);
    return TAREA_OTRO_CHIP;
  }
  if (tipo === "servicio") {
    const validos: string[] = TIPOS_SERVICIO.map((t) => t.id);
    const ia = p.tipo === "servicio" ? String(p.payload.ticketType ?? "") : "";
    const elegido = aj.subtipo && validos.includes(aj.subtipo) ? aj.subtipo : null;
    return elegido ?? (validos.includes(ia) ? ia : "PREVENTIVO");
  }
  return null;
}

const TAREA_DE_SERVICIO: Record<string, string> = {
  CORRECTIVO: "Correctivo y diagnóstico",
  EMERGENCIA: "Correctivo y diagnóstico",
  PREVENTIVO: "Mantenimiento preventivo",
  INSTALACION: "Instalación",
};

/** La tarea que equivale a un trabajo que esa persona no puede recibir (mismo mapeo que el API). */
export function tareaEquivalente(tipo: ActivityKind, subtipo: string | null): { tipo: ActivityKind; subtipo: string } {
  if (tipo === "servicio") return { tipo: "tarea", subtipo: TAREA_DE_SERVICIO[subtipo ?? ""] ?? "Correctivo y diagnóstico" };
  return { tipo: "tarea", subtipo: tipo === "obra" ? "Instalación" : "Reporte / documentación" };
}

/** Proyecto a crear al confirmar: solo si no se eligió uno existente y el tipo lleva proyecto. */
export function proyectoNuevoEfectivo(p: PropuestaActividad, aj: Ajustes): string | null {
  if (!llevaProyecto(p, aj) || proyectoEfectivo(p, aj)) return null;
  const nombre = (aj.proyectoNuevo !== undefined ? aj.proyectoNuevo : p.proyectoNuevo ?? "").trim();
  return nombre.length >= 3 ? nombre : null;
}

/** El cliente comercial del proyecto nuevo, mientras no se elija otro cliente en la tarjeta. */
export function clienteDelProyectoNuevo(p: PropuestaActividad, aj: Ajustes): Referencia | null {
  if (!p.proyectoNuevoCliente || !proyectoNuevoEfectivo(p, aj)) return null;
  return aj.clientId === undefined && !aj.clienteNuevo ? p.proyectoNuevoCliente : null;
}

/** Campos por elemento vigentes (los de la tarjeta o los de la IA), sin renglones vacíos. */
export function camposEfectivos(p: PropuestaActividad, aj: Ajustes): CampoPropuesto[] {
  return (aj.campos ?? p.camposEvidencia ?? []).map((c) => ({ ...c, nombre: c.nombre.trim() })).filter((c) => c.nombre && c.momentos.length);
}

/** El cliente que trae la propuesta. */
export function clienteDePropuesta(p: PropuestaActividad): number | null {
  return Number(p.payload.clientId ?? p.cliente?.id ?? 0) || null;
}

/** ¿En la tarjeta se puso otro cliente (o se quitó)? Lo que la IA dedujo del cliente anterior ya no aplica. */
export function clienteCambiado(p: PropuestaActividad, aj: Ajustes): boolean {
  if (aj.clienteNuevo) return nombreComparable(aj.clienteNuevo) !== nombreComparable(p.clienteNuevo);
  if (aj.clientId === undefined) return false;
  return (aj.clientId || null) !== clienteDePropuesta(p) || Boolean(!aj.clientId && p.clienteNuevo);
}

/** ¿En la tarjeta se eligió otro tipo o subtipo? */
export function tipoCambiado(p: PropuestaActividad, aj: Ajustes): boolean {
  if (aj.tipoElegido) return aj.tipoElegido.clave !== (p.tipoClave ?? p.tipoUnico?.clave);
  if (aj.tipo !== undefined && aj.tipo !== p.tipo) return true;
  if (aj.subtipo === undefined && aj.otroNombre === undefined) return false;
  return subtipoEfectivo(p, aj) !== subtipoEfectivo(p, {});
}

/** ¿En la tarjeta se escribió otro lugar? */
export function lugarCambiado(p: PropuestaActividad, aj: Ajustes): boolean {
  return aj.lugar !== undefined && nombreComparable(aj.lugar) !== nombreComparable(lugarEfectivo(p, {}));
}

/**
 * Proyecto vigente: el elegido en la tarjeta o el de la IA mientras no se cambie de cliente. También en una tarea, una
 * comercial o una administrativa, si el proyecto es del cliente que quedó (Adam, 21-12-2026). `proyectos` = el catálogo.
 */
export function proyectoEfectivo(p: PropuestaActividad, aj: Ajustes, proyectos?: ProyectoOpcion[]): number | null {
  const elegido = aj.projectId !== undefined;
  const id = elegido ? aj.projectId || null : clienteCambiado(p, aj) ? null : Number(p.payload.projectId ?? p.proyecto?.id ?? 0) || null;
  if (!id) return null;
  const dueno = proyectos?.find((x) => x.id === id)?.clientId;
  if (!dueno) return id;
  if (aj.clientId !== undefined) return aj.clientId === dueno ? id : null;
  // En obra, proyecto y servicio el cliente de la actividad pasa a ser el del proyecto.
  const tipo = tipoEfectivo(p, aj);
  if (elegido || llevaProyecto(p, aj) || tipo === "servicio") return id;
  const cliente = clienteDePropuesta(p);
  return cliente && cliente !== dueno ? null : id;
}

/** Tiempos de la lista de la tarjeta (el formulario va de 5 en 5 minutos hasta 12 h). */
export const DURACIONES_MIN = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720];

const DESFASE_CDMX = "-06:00";

function aIso(dia: string, hora: string | null): string | null {
  const h = hora && /^\d{2}:\d{2}$/.test(hora) ? hora : HORA_INICIO_POR_OMISION;
  const d = new Date(`${dia}T${h}:00${DESFASE_CDMX}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * La agenda vigente: lo que entendió la IA con lo que se cambió en la tarjeta. Sin hora dicha ni
 * elegida, la entrada de quien ejecuta (`entrada`, la de la persona elegida en la tarjeta).
 */
export function agendaFinal(p: PropuestaActividad, aj: Ajustes, entrada?: string | null): Agenda {
  const base = p.agenda ?? { dia: null, hora: null, hasta: null, horaDicha: false };
  const dia = aj.dia !== undefined ? aj.dia || null : base.dia;
  const porEntrada = aj.hora === undefined && !base.horaDicha && (base.horaPorEntrada === true || !base.hora);
  const hora = aj.hora !== undefined ? aj.hora || null : porEntrada ? horaDeEntrada(entrada) : base.hora;
  const hasta = aj.hasta !== undefined ? aj.hasta || null : base.hasta;
  // Como el formulario: con varios días no hay hora compromiso (vence al fin del último).
  const compromiso = aj.compromiso !== undefined ? aj.compromiso || null : base.compromiso ?? null;
  return {
    dia,
    hora: dia ? hora ?? horaDeEntrada(entrada) : null,
    hasta: dia ? hasta : null,
    horaDicha: aj.hora !== undefined || base.horaDicha,
    compromiso: dia && !(hasta && hasta > dia) ? compromiso : null,
  };
}

/** «Entregar a más tardar» vale solo después de la hora de inicio (como en el formulario). */
export function compromisoValido(ag: Agenda): boolean {
  return !ag.compromiso || (/^\d{2}:\d{2}$/.test(ag.compromiso) && ag.compromiso > (ag.hora || HORA_INICIO_POR_OMISION));
}

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function etiquetaDia(dia: string, hoy: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  const manana = new Date(`${hoy}T12:00:00Z`);
  manana.setUTCDate(manana.getUTCDate() + 1);
  if (dia === hoy) return "Hoy";
  if (dia === manana.toISOString().slice(0, 10)) return "Mañana";
  return `${DIAS_CORTOS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES_CORTOS[d.getUTCMonth()]}`;
}

/** «09:30» → «9:30 a. m.», como los campos de hora del navegador. */
export function hora12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** La agenda en una línea: «Hoy, 9:30 a. m. · a más tardar 5:00 p. m.» o «Del Hoy al vie 6 nov». */
export function textoCuando(ag: Agenda, hoy: string): string {
  if (!ag.dia) return "";
  if (ag.hasta && ag.hasta > ag.dia) {
    const inicio = etiquetaDia(ag.dia, hoy);
    return `${inicio === "Hoy" ? "Desde hoy" : inicio === "Mañana" ? "Desde mañana" : `Del ${inicio}`} al ${etiquetaDia(ag.hasta, hoy).toLowerCase()}`;
  }
  const hora = ag.hora ? `, ${hora12(ag.hora)}` : "";
  const limite = ag.compromiso ? ` · a más tardar ${hora12(ag.compromiso)}` : "";
  return `${etiquetaDia(ag.dia, hoy)}${hora}${limite}`;
}

/** «Servicio · Correctivo», «Tarea · Instalación», «Comercial». «Otro: X» → «Tarea · X». */
export function textoTipo(tipo: ActivityKind, subtipo: string | null): string {
  if (tipo === "servicio") {
    const sub = TIPOS_SERVICIO.find((t) => t.id === subtipo)?.label;
    return sub ? `${ETIQUETA_TIPO[tipo]} · ${sub}` : ETIQUETA_TIPO[tipo];
  }
  if (tipo === "tarea" && subtipo) {
    if (subtipo === TAREA_OTRO_CHIP) return `${ETIQUETA_TIPO[tipo]} · ${TAREA_OTRO_CHIP}`;
    const vista = subtipoTareaVista(subtipo);
    return `${ETIQUETA_TIPO[tipo]} · ${vista.label}`;
  }
  return ETIQUETA_TIPO[tipo];
}

/** El tipo como se lee en la tarjeta: el del catálogo que mandó la API, o el de siempre si se cambió a mano. */
export function tipoVisto(p: PropuestaActividad, aj: Ajustes): string {
  if (p.tipoUnico) return `${p.tipoUnico.areaNombre} · ${aj.tipoElegido?.nombre ?? p.tipoUnico.nombre}`;
  if (p.tipoNombre && !tipoCambiado(p, aj) && !clienteCambiado(p, aj)) return p.tipoNombre;
  return textoTipo(tipoEfectivo(p, aj), subtipoEfectivo(p, aj));
}

/** El traslado de la propuesta, mientras no se cambie el lugar ni el cliente. */
export function trasladoEfectivo(p: PropuestaActividad, aj: Ajustes): Traslado | null {
  return p.traslado && !lugarCambiado(p, aj) && !clienteCambiado(p, aj) ? p.traslado : null;
}

/** «Campus Norte, Av. Las Torres 100 · 35 min ida y vuelta». */
export function textoTraslado(t: Traslado): string {
  const donde = [t.lugar, t.direccion].filter(Boolean).join(", ");
  const minutos = formatMinutes(t.minutos);
  return minutos ? `${donde} · ${minutos} ida y vuelta` : donde;
}

/** Sistema vigente (el elegido en la tarjeta o el que leyó la IA). */
export function sistemaEfectivo(p: PropuestaActividad, aj: Ajustes): string {
  return aj.sistema !== undefined ? aj.sistema : p.sistema ?? (typeof p.payload.sistema === "string" ? p.payload.sistema : "");
}

/** Los tipos que esa persona puede recibir según la API; null si no lo dijo (API anterior) y toca la lista local. */
export function tiposQueRecibe(opciones: RespuestaAsistente["opciones"], personaId: number | null | undefined): ActivityKind[] | null {
  const dichos = personaId ? opciones?.recibe?.[String(personaId)] : undefined;
  const validos = TIPOS.filter((t) => dichos?.includes(t));
  return validos.length ? validos : null;
}

/** La corrección de nombre de un campo («talks» → Grupo Tox), si la hubo. */
export function correccionDe(p: PropuestaActividad, campo: Correccion["campo"]): Correccion | null {
  return p.correcciones?.find((c) => c.campo === campo) ?? null;
}

/** Cómo se dice en la tarjeta: «Corregido de "talks"» o, con apodo, «Dijiste "Chava"». */
export function textoCorreccion(c: Correccion | null): string | undefined {
  if (!c) return undefined;
  return c.como === "apodo" ? `Dijiste «${c.de}»` : `Corregido de «${c.de}»`;
}

const CAMPOS_SUCURSAL = ["branchName", "branchNumber", "branchCity", "branchState", "branchAddress"] as const;

/** Nombre sin acentos, mayúsculas ni signos, para no duplicar clientes («Toks» = «TOKS.»). */
export function nombreComparable(s: string | null | undefined): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

/**
 * Nombre para el alta rápida de cliente desde la tarjeta: el lugar que entendió (ya corregido,
 * «Toks» por «talks») o lo que la IA dijo del cliente. null si la IA encontró al cliente (no se
 * duplica), si ese nombre ya está en la lista o si es demasiado corto.
 */
export function nombreParaAlta(p: PropuestaActividad, aj: Ajustes, clientes: Referencia[]): string | null {
  if (p.cliente) return null;
  const lugar = p.sucursal ? "" : lugarEfectivo(p, aj).trim();
  const nombre = (p.clienteNuevo || lugar || p.textoCliente || "").trim().slice(0, 200);
  const clave = nombreComparable(nombre);
  if (clave.length < 2) return null;
  return clientes.some((c) => nombreComparable(c.nombre) === clave) ? null : nombre;
}

/**
 * El cliente que se dará de alta al confirmar: el que propuso el API («Toks») o el que se eligió con
 * «+ Agregar cliente», mientras no se elija otro. Nada se crea antes de confirmar. Una obra o un
 * proyecto llevan el cliente de su proyecto; si el proyecto también es nuevo, primero se da de alta su cliente.
 */
export function clientePendiente(p: PropuestaActividad, aj: Ajustes): string | null {
  if (llevaProyecto(p, aj) && !proyectoNuevoEfectivo(p, aj) && !p.tipoUnico) return null;
  if (proyectoEfectivo(p, aj)) return null;
  if (aj.clienteNuevo !== undefined) return aj.clienteNuevo || null;
  if (aj.clientId !== undefined) return null;
  return p.clienteNuevo?.trim() || null;
}

/**
 * Lo que quien asigna no puede crear (Adam, 27-12-2026: «un usuario normal… no puede crear ni proyectos ni clientes»):
 * null si puede o si la tarjeta no abre nada nuevo.
 */
export function solicitudDe(p: PropuestaActividad, aj: Ajustes, altas: Altas | undefined): SolicitudDeAlta | null {
  const area = areaDe(p);
  if (!altas || !area) return null;
  const cliente = clientePendiente(p, aj);
  const proyecto = proyectoNuevoEfectivo(p, aj);
  const a = altas.a[area] ?? null;
  if (cliente && !altas.cliente) return { clase: "cliente", nombre: cliente, a };
  return proyecto && !altas.proyecto ? { clase: "proyecto", nombre: proyecto, a } : null;
}

/** La actividad como la recibe «Solicitar»: con lo que falta por su nombre, para crearlo al aprobar. */
export function payloadDeSolicitud(p: PropuestaActividad, aj: Ajustes, payload: Record<string, unknown>): Record<string, unknown> {
  const cliente = clientePendiente(p, aj);
  const proyecto = proyectoNuevoEfectivo(p, aj);
  const delProyecto = clienteDelProyectoNuevo(p, aj);
  return {
    ...payload,
    ...(cliente && !payload.clientId ? { clienteNuevo: cliente } : {}),
    ...(proyecto && !payload.projectId ? { proyectoNuevo: proyecto } : {}),
    ...(proyecto && delProyecto && !payload.clientId ? { proyectoNuevoClienteFinalId: delProyecto.id } : {}),
  };
}

/** La sección cuyos clientes usa la actividad: la de su tipo del catálogo o, sin él, la de su clase; null si no lo dice. */
export function seccionDeActividad(tipo?: ActivityKind | null, tipoClave?: string | null): "PROYECTO" | "CORPORATIVO" | "COMERCIAL" | null {
  if (tipoClave?.startsWith("proyectos.")) return "PROYECTO";
  if (tipoClave?.startsWith("servicios.")) return "CORPORATIVO";
  if (tipoClave?.startsWith("comercial.")) return "COMERCIAL";
  if (tipo && conProyecto(tipo)) return "PROYECTO";
  return tipo === "servicio" ? "CORPORATIVO" : tipo === "comercial" ? "COMERCIAL" : null;
}

type Seccion = "PROYECTO" | "CORPORATIVO" | "COMERCIAL";
const AREA_DE_SECCION: Record<Seccion, string> = { PROYECTO: "Proyectos", CORPORATIVO: "Servicios", COMERCIAL: "Comercial" };

/** ¿Ese cliente sirve para esa sección? Sin sección o sin saber de dónde es, sí: el servidor revisa. */
export function clienteDeSeccion(sectores: string[] | undefined, seccion: Seccion | null): boolean {
  return !seccion || !sectores?.length || sectores.includes(seccion);
}

/** En qué área queda por su cliente: la de la actividad y, si no la dice, la del cliente (como `seccionParaEtiqueta` de la API). */
export function areaPorCliente(seccion: Seccion | null, sectores: string[] | undefined): string {
  if (seccion) return AREA_DE_SECCION[seccion];
  if (!sectores?.length || sectores.includes("CORPORATIVO")) return "Servicios";
  return sectores.includes("PROYECTO") ? "Proyectos" : "Comercial";
}

/**
 * A qué sección entra un cliente nuevo. Solo un servicio lo mete a Servicios (Adam, 22-12-2026): el de una tarea o una
 * administrativa entra como comercial, no aparece en una sección que nadie pidió.
 */
export function seccionDeAlta(tipo?: ActivityKind | null, tipoClave?: string | null): "PROYECTO" | "CORPORATIVO" | "COMERCIAL" {
  return seccionDeActividad(tipo, tipoClave) ?? "COMERCIAL";
}

/**
 * Alta rápida del cliente, la misma del formulario «Asignar» (solo con el nombre; la ficha se llena
 * después en Clientes): el padrón reutiliza al cliente si el nombre ya existe y decide los
 * permisos. Entra a la sección de la actividad (`seccionDeAlta`). Devuelve el cliente de operación para la actividad.
 */
export async function altaRapidaCliente(
  token: string,
  nombre: string,
  opciones: { tipo?: ActivityKind; tipoClave?: string | null; confirmarNuevo?: boolean; reutilizarId?: number; /** Secciones del que se reutiliza. */ tipos?: string[] } = {},
): Promise<Referencia> {
  // Reutilizar en una actividad que no dice su sección: el cliente entra por una en la que ya está, no se le suma otra.
  const yaEsta = opciones.reutilizarId ? (["CORPORATIVO", "PROYECTO", "COMERCIAL"] as const).find((x) => opciones.tipos?.includes(x)) : undefined;
  const seccion = seccionDeActividad(opciones.tipo, opciones.tipoClave) ?? yaEsta ?? "COMERCIAL";
  const creado = await createSalesClient(token, {
    name: nombre.trim(),
    status: "Activo",
    ...(seccion === "PROYECTO" ? { tipo: seccion, altaProyecto: true } : { tipo: seccion, altaRapida: true }),
    ...(opciones.confirmarNuevo ? { confirmarNuevo: true } : {}),
    ...(opciones.reutilizarId ? { reutilizarId: opciones.reutilizarId } : {}),
  });
  const id = creado.serviceClientId ?? (await provisionSalesServiceClient(token, creado.id)).serviceClient.id;
  return { id, nombre: creado.name };
}

/** Lugar vigente (lo escrito en la tarjeta o el de la IA). */
export function lugarEfectivo(p: PropuestaActividad, aj: Ajustes): string {
  return aj.lugar !== undefined ? aj.lugar : typeof p.payload.branchName === "string" ? p.payload.branchName : "";
}

/**
 * Encargo con las reglas de «Asignar»: Luis o Antonio + servicio = despacho; Luis + tarea,
 * proyecto o comercial = ejecución; David, Luis, Antonio y Josué eligen; a los demás no se
 * les pone. `destinoEmail` undefined = aún no se sabe quién es: se respeta lo elegido.
 */
export function reglaEncargo(
  tipo: ActivityKind,
  destinoEmail: string | null | undefined,
  elegido: Encargo | null,
): { valor: Encargo | null; fijo: boolean; ofrecer: boolean } {
  if (destinoEmail === undefined) return { valor: elegido, fijo: false, ofrecer: false };
  if (forcesDespachoOnly(destinoEmail, tipo)) return { valor: "despacho", fijo: true, ofrecer: false };
  if (forcesEjecucionOnly(destinoEmail, tipo)) return { valor: "ejecucion", fijo: true, ofrecer: false };
  if (canOfferAssignmentCharge(destinoEmail)) return { valor: elegido, fijo: false, ofrecer: true };
  return { valor: null, fijo: false, ofrecer: false };
}

/** Encargo que propuso la IA (o el que se eligió en la tarjeta). */
export function encargoElegido(p: PropuestaActividad, aj: Ajustes): Encargo | null {
  if (aj.encargo !== undefined) return aj.encargo;
  const ia = p.encargo ?? p.payload.assignmentCharge;
  return ia === "ejecucion" || ia === "despacho" ? ia : null;
}

const CAMPOS_TRASLADO = ["destino", "trasladoMin", "trasladoModo"] as const;
const CAMPOS_FECHA = ["fechaInicio", "fechaEntregaEsperada", "fechaMaxima", "periodoInicio", "periodoFin"] as const;

/**
 * Cuerpo final para `POST /activities`: lo que mandó la API con los ajustes de la tarjeta. Lo que nadie tocó viaja tal
 * cual (tipo del catálogo, sistema, destino del traslado); lo que dependía de algo que se cambió a mano, se quita.
 */
export function payloadFinal(
  p: PropuestaActividad,
  aj: Ajustes,
  ctx: { destinoEmail?: string | null; proyectos?: ProyectoOpcion[]; sucursales?: SucursalOpcion[]; entrada?: string | null } = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...p.payload };
  if (aj.responsableId) out.responsableId = aj.responsableId;
  // Tipo y subtipo con el mismo mapeo que el API (y que «Asignar»).
  const tipo = tipoEfectivo(p, aj);
  const subtipo = subtipoEfectivo(p, aj);
  const otroCliente = clienteCambiado(p, aj);
  const otroLugar = lugarCambiado(p, aj);
  const otroTipo = tipoCambiado(p, aj);
  // Con el área fija el tipo no depende del cliente: los que se ofrecen son de esa misma área.
  if (p.tipoUnico) out.tipoClave = aj.tipoElegido?.clave ?? p.tipoUnico.clave;
  else if (otroTipo || otroCliente) delete out.tipoClave;
  // El alta la hace la tarjeta (o «Solicitar», que la vuelve a poner).
  delete out.clienteNuevo;
  if (otroCliente || otroLugar) for (const k of CAMPOS_TRASLADO) delete out[k];
  if (aj.sistema !== undefined) {
    const sistema = sistemaParaGuardar(aj.sistema);
    if (sistema) out.sistema = sistema;
    else delete out.sistema;
  }
  // Con el tipo del catálogo y sin cambiarlo a mano, los campos del tipo son los que mandó la API.
  if (aj.tipoElegido) {
    out.coreKind = tipo;
    out.activityType = conProyecto(tipo) ? "CLIENT" : "INTERNAL";
    out.ticketType = aj.tipoElegido.ticketType;
    if (aj.tipoElegido.ticketTypeCustom) out.ticketTypeCustom = aj.tipoElegido.ticketTypeCustom;
    else delete out.ticketTypeCustom;
  } else if (!p.tipoClave || otroTipo) {
    out.coreKind = tipo;
    out.activityType = conProyecto(tipo) ? "CLIENT" : "INTERNAL";
    out.ticketType = tipo === "obra" ? "INSTALACION" : tipo === "tarea" || tipo === "comercial" || tipo === "administrativa" ? "OTRO" : tipo === "servicio" ? subtipo : p.tipo === "proyecto" ? (p.payload.ticketType ?? "PREVENTIVO") : "PREVENTIVO";
    if (tipo === "comercial") out.ticketTypeCustom = "COMERCIAL";
    else if (tipo === "administrativa") out.ticketTypeCustom = "ADMINISTRATIVA";
    else if (tipo === "tarea") out.ticketTypeCustom = subtipo;
    else delete out.ticketTypeCustom;
  }
  if (aj.clientId !== undefined) {
    if (aj.clientId) out.clientId = aj.clientId;
    else delete out.clientId;
  }
  // El que se da de alta al confirmar todavía no tiene id: no se manda el de antes.
  if (clientePendiente(p, aj)) delete out.clientId;
  // La sucursal de la IA era de otro cliente: no se arrastra.
  if (otroCliente && p.sucursal && aj.lugar === undefined) for (const k of CAMPOS_SUCURSAL) delete out[k];
  if (aj.lugar !== undefined && (otroLugar || otroCliente)) {
    for (const k of CAMPOS_SUCURSAL) delete out[k];
    const lugar = aj.lugar.trim();
    const clienteId = Number(out.clientId) || null;
    // Si es una sucursal registrada (del cliente elegido), se llenan sus datos como en el formulario.
    const suc = lugar
      ? ctx.sucursales?.find((x) => (!clienteId || x.clientId === clienteId) && (x.nombre.trim().toLowerCase() === lugar.toLowerCase() || x.branchNumber?.trim() === lugar))
      : undefined;
    if (suc) {
      out.branchName = suc.nombre.slice(0, 160);
      if (!out.clientId) out.clientId = suc.clientId;
      if (suc.branchNumber) out.branchNumber = suc.branchNumber.slice(0, 60);
      if (suc.city) out.branchCity = suc.city.slice(0, 120);
      if (suc.state) out.branchState = suc.state.slice(0, 120);
      if (suc.address) out.branchAddress = suc.address.slice(0, 220);
    } else if (lugar) {
      out.branchName = lugar.slice(0, 160);
    }
  }
  const proyecto = proyectoEfectivo(p, aj, ctx.proyectos);
  if (proyecto) {
    out.projectId = proyecto;
    // Como el formulario: el cliente de una obra o proyecto es el del proyecto.
    const delProyecto = ctx.proyectos?.find((x) => x.id === proyecto)?.clientId;
    if (delProyecto && aj.clientId === undefined) out.clientId = delProyecto;
    if (aj.etapaId) out.projectMilestoneId = aj.etapaId;
    else delete out.projectMilestoneId;
  } else {
    delete out.projectId;
    delete out.projectMilestoneId;
    // «Sin proyecto» a mano: la API ya no lo mete sola al único proyecto del cliente.
    if (aj.projectId === null && out.clientId) out.projectId = null;
  }
  // El proyecto nuevo lo abre la tarjeta, con su nombre, responsable y fechas. Solo en una propuesta de tarea (la de «Escribe
  // el atajo») lo abre el servidor al crear, si nadie cambió su cliente, su tipo ni su proyecto.
  if (conProyecto(tipo) || out.projectId || aj.projectId !== undefined || otroCliente || otroTipo) {
    delete out.proyectoNuevo;
    delete out.proyectoNuevoClienteFinalId;
  }
  // Solo acompaña al proyecto que propuso la IA: si se quitó o se eligió otro, sale.
  if (!out.projectId || out.proyectoPropuestoId !== out.projectId) delete out.proyectoPropuestoId;
  // Lo escrito en la tarjeta manda; vacío no se crea («Escribe el título»).
  if (aj.titulo !== undefined) out.titulo = aj.titulo.trim().slice(0, 200);
  if (aj.indicaciones !== undefined) {
    const t = aj.indicaciones.trim();
    if (t) out.indicaciones = t.slice(0, 4000);
    else delete out.indicaciones;
  }
  if (aj.prioridad) out.prioridad = aj.prioridad;
  if (aj.duracionMin !== undefined) {
    if (aj.duracionMin && aj.duracionMin > 0) out.tiempoEstimadoMin = Math.min(720, Math.round(aj.duracionMin));
    else delete out.tiempoEstimadoMin;
  }
  const complejidad = complejidadEfectiva(p, aj);
  if (complejidad) {
    out.complejidad = complejidad;
    out.complejidadSugerida = p.complejidad ?? complejidad;
  } else if (aj.complejidad === null) {
    delete out.complejidad;
    delete out.complejidadSugerida;
  }
  if (aj.estandarCambiadoMotivo !== undefined) {
    const motivo = (aj.estandarCambiadoMotivo ?? "").trim();
    if (motivo) out.estandarCambiadoMotivo = motivo.slice(0, 500);
    else delete out.estandarCambiadoMotivo;
  }
  // Fechas como el formulario: inicio = entrega = máxima (a la hora compromiso si la hay).
  // Varios días → desglose (expandirPropuestasMultiDia); aquí no se manda periodo multi-día.
  // La hora por omisión es la entrada de quien ejecuta: si se eligió a otra persona, también cambia.
  const agendaVigente = agendaFinal(p, aj, ctx.entrada);
  const otraEntrada = Boolean(p.agenda?.dia && agendaVigente.hora !== p.agenda.hora);
  if (aj.dia !== undefined || aj.hora !== undefined || aj.hasta !== undefined || aj.compromiso !== undefined || otraEntrada) {
    const ag = agendaVigente;
    for (const k of CAMPOS_FECHA) delete out[k];
    const iso = ag.dia ? aIso(ag.dia, ag.hora) : null;
    if (ag.dia && iso) {
      const limite = ag.compromiso && compromisoValido(ag) ? aIso(ag.dia, ag.compromiso) ?? iso : iso;
      out.fechaInicio = iso;
      out.fechaEntregaEsperada = limite;
      out.fechaMaxima = limite;
      // Un solo día: si venía periodo multi en el payload de la IA, se limpia.
      delete out.periodoInicio;
      delete out.periodoFin;
    }
  }
  const encargo = reglaEncargo(tipo, ctx.destinoEmail, encargoElegido(p, aj)).valor;
  if (encargo) out.assignmentCharge = encargo;
  else delete out.assignmentCharge;
  return out;
}

/**
 * Qué impide crearla, con las reglas de «Asignar»: responsable, cliente del servicio,
 * proyecto de la obra, día del servicio u obra, tiempo estimado, encargo de quien reparte,
 * periodo al revés y tipos que esa persona no recibe.
 */
export function bloqueos(
  p: PropuestaActividad,
  payload: Record<string, unknown>,
  ctx: {
    creadorEmail?: string | null;
    destinoEmail?: string | null;
    v2Role?: RoleKey | null;
    isSuperAdmin?: boolean;
    agenda?: Agenda;
    /** Cliente que se da de alta al confirmar: cuenta como cliente del servicio. */
    clienteNuevo?: string | null;
    /** Proyecto que se crea al confirmar: cuenta como proyecto elegido. */
    proyectoNuevo?: string | null;
    /** Cliente comercial del proyecto nuevo (`clienteDelProyectoNuevo`): cuenta como cliente. */
    clienteDelProyecto?: Referencia | null;
    /** Tipos que esa persona recibe según la API (`tiposQueRecibe`). Sin dato, la lista local. */
    recibe?: ActivityKind[] | null;
    /** El cliente elegido y sus secciones: cada actividad usa los de la suya (Adam, 22-12-2026). */
    cliente?: { nombre: string; sectores?: string[] } | null;
  },
): string[] {
  const out: string[] = [];
  const tipo = (payload.coreKind as ActivityKind | undefined) ?? p.tipo;
  if (!payload.responsableId) out.push("Elige a quién se le asigna.");
  if (tipo === "servicio" && !payload.clientId && !ctx.clienteNuevo) out.push("Un servicio necesita un cliente registrado.");
  const seccion = seccionDeActividad(tipo, payload.tipoClave as string | undefined);
  if (payload.clientId && !payload.projectId && !conProyecto(tipo) && ctx.cliente && !clienteDeSeccion(ctx.cliente.sectores, seccion)) {
    out.push(`${ctx.cliente.nombre} no es cliente de ${AREA_DE_SECCION[seccion!]}, es de ${areaPorCliente(null, ctx.cliente.sectores)}: elige otro cliente o cambia el tipo.`);
  }
  if ((conProyecto(tipo) || (p.tipoUnico?.area === "proyectos" && !payload.proyectoNuevo)) && !payload.projectId) {
    if (!ctx.proyectoNuevo) out.push("Elige el proyecto.");
    else if (!payload.clientId && !ctx.clienteNuevo && !ctx.clienteDelProyecto) out.push("El proyecto nuevo necesita un cliente.");
  }
  if ((tipo === "servicio" || tipo === "obra") && !payload.fechaInicio) {
    out.push(tipo === "servicio" ? "Indica el día del servicio." : "Indica el día de la obra.");
  }
  if (!payload.tiempoEstimadoMin) out.push("Indica cuánto tiempo toma.");
  if (
    p.duracionOrigen === "estimada" &&
    p.duracionMin != null &&
    Number(payload.tiempoEstimadoMin) > 0 &&
    Number(payload.tiempoEstimadoMin) !== Number(p.duracionMin) &&
    !motivoValido((payload.estandarCambiadoMotivo as string | undefined) ?? null)
  ) {
    out.push("Indica por qué cambias el tiempo estimado.");
  }
  if (ctx.agenda?.dia && ctx.agenda.hasta && ctx.agenda.hasta < ctx.agenda.dia) {
    out.push("El último día no puede ser antes del primero.");
  }
  if (ctx.agenda && !compromisoValido(ctx.agenda)) {
    out.push("«Entregar a más tardar» tiene que ser después de la hora de inicio.");
  }
  if (!String(payload.titulo ?? "").trim()) out.push("Escribe el título.");
  // Con el tipo del catálogo la API ya sabe qué tarea es.
  if (tipo === "tarea" && !payload.tipoClave) {
    const custom = String(payload.ticketTypeCustom ?? "").trim();
    if (!custom || custom === TAREA_OTRO_CHIP || esOtroLibre(custom)) {
      const nombre = nombreOtroLibre(custom);
      if (!custom || custom === TAREA_OTRO_CHIP || !nombre) {
        out.push(validarNombreOtro(nombre || "") ?? "Escribe qué tarea es (Otro…).");
      } else {
        const err = validarNombreOtro(nombre);
        if (err) out.push(err);
        const existe = subtipoExistentePorNombre(nombre);
        if (existe) out.push(`Ya existe "${existe.label}": elígela de la lista`);
      }
    }
  }
  if (payload.responsableId && ctx.destinoEmail !== undefined && reglaEncargo(tipo, ctx.destinoEmail, null).ofrecer && !payload.assignmentCharge) {
    out.push("Elige si la hace en persona o la reparte a su equipo.");
  }
  if (payload.responsableId && (ctx.recibe || ctx.destinoEmail !== undefined)) {
    const permitidos =
      ctx.recibe ??
      kindsForAssignment({
        creatorEmail: ctx.creadorEmail,
        targetEmail: ctx.destinoEmail,
        v2Role: ctx.v2Role,
        isSuperAdmin: ctx.isSuperAdmin,
      });
    if (!permitidos.includes(tipo)) {
      out.push(`A esta persona no se le puede asignar ${ETIQUETA_TIPO[tipo].toLowerCase()}.`);
    }
  }
  return out;
}

export function complejidadEfectiva(p: PropuestaActividad, aj: Ajustes): Complejidad | null {
  if (aj.complejidad !== undefined) return aj.complejidad;
  return p.complejidad ?? null;
}

export function ayudantesEfectivos(p: PropuestaActividad, aj: Ajustes): AyudantePropuesto[] {
  if (aj.ayudantes !== undefined) return aj.ayudantes ?? [];
  return p.ayudantes ?? [];
}

export function herramientasEfectivas(p: PropuestaActividad, aj: Ajustes): HerramientaPropuesta[] {
  if (aj.herramientas !== undefined) return aj.herramientas ?? [];
  return p.herramientas ?? [];
}

export function cupoEfectivo(p: PropuestaActividad, aj: Ajustes): number | null {
  if (aj.cupo !== undefined) return aj.cupo;
  return p.cupo ?? null;
}

export type PasoEquipoAsistente = {
  userId: number;
  rol: "LEAD" | "TECNICO";
  horasPlan: number;
  indicaciones?: string;
};

/**
 * Lo que «Asignar» hace después de crear: el responsable queda como LEAD con su tiempo
 * estimado (`horasPlan`, con el que se avisa si se excede), y en el despacho de servicio a
 * Luis o Antonio, el cupo. null si no hay nada que mandar.
 */
export function pasoEquipo(
  p: PropuestaActividad,
  payload: Record<string, unknown>,
  destinoEmail?: string | null,
  cupo?: number | null,
): { userId: number; rol: "LEAD"; horasPlan: number; indicaciones?: string } | null {
  const userId = Number(payload.responsableId);
  const minutos = Number(payload.tiempoEstimadoMin);
  if (!userId || !minutos) return null;
  const horasPlan = Math.round((minutos / 60) * 100) / 100;
  const personas = Math.max(1, Math.min(50, Math.round(Number(cupo) || 1)));
  return {
    userId,
    rol: "LEAD",
    horasPlan,
    ...(forcesDespachoOnly(destinoEmail, (payload.coreKind as ActivityKind | undefined) ?? p.tipo)
      ? { indicaciones: formatDispatchHeadcountNote(personas) }
      : {}),
  };
}

/** LEAD + ayudantes (TECNICO) con el mismo tiempo estimado, como el formulario «Asignar». */
export function pasosEquipo(
  p: PropuestaActividad,
  payload: Record<string, unknown>,
  destinoEmail?: string | null,
  extras?: { cupo?: number | null; ayudantes?: AyudantePropuesto[] | null },
): PasoEquipoAsistente[] {
  const lead = pasoEquipo(p, payload, destinoEmail, extras?.cupo ?? cupoEfectivo(p, {}));
  const out: PasoEquipoAsistente[] = [];
  if (lead) out.push(lead);
  const minutos = Number(payload.tiempoEstimadoMin);
  const horasPlan = minutos > 0 ? Math.round((minutos / 60) * 100) / 100 : 0;
  const leadId = lead?.userId;
  for (const a of extras?.ayudantes ?? []) {
    if (!a?.id || a.id === leadId || !horasPlan) continue;
    if (out.some((x) => x.userId === a.id)) continue;
    out.push({ userId: a.id, rol: "TECNICO", horasPlan });
  }
  return out;
}

export function sumarAlEquipo(token: string, activityId: number, paso: PasoEquipoAsistente) {
  return pedir<unknown>(token, `activities/${activityId}/team`, {
    method: "POST",
    body: JSON.stringify(paso),
  });
}

/** «Lago Azul · 611»: con el número se comprueba que es la que dijeron. Un lugar escrito a mano queda igual. */
export const lugarConNumero = (lugar: string, payload: { branchName?: unknown; branchNumber?: unknown }): string =>
  lugar && payload.branchNumber ? `${String(payload.branchName ?? lugar)} · ${String(payload.branchNumber)}` : lugar;
