/** Formulario moderno de OT — extraído del legacy `ActivitiesTable`. */
import { aInputFecha } from "@/lib/proyecto-plan";
import { estandarDeRegistro, payloadEstandar, type EstandarGuardado } from "@/lib/tiempo-estandar";
import { MENSAJE_UN_SOLO_DIA, validarUnSoloDia } from "@/lib/actividad-un-solo-dia";
import { sistemaParaGuardar } from "@/lib/sistemas-actividad";

export type ActivityProjectMode = 'with_project' | 'without_project';

/**
 * Hora de inicio por omisión: la entrada de quien ejecuta (`users/assignable` trae `horaEntrada`):
 * 10:00 la oficina, 08:00 la cuadrilla. Sin horario, la de la oficina.
 */
export const HORA_INICIO_POR_OMISION = "10:00";

export function horaDeEntrada(valor?: string | null): string {
  return valor && /^([01]\d|2[0-3]):[0-5]\d$/.test(valor) ? valor : HORA_INICIO_POR_OMISION;
}

const HORA_24 = /^([01]\d|2[0-3]):[0-5]\d$/;
const dos = (n: number) => String(n).padStart(2, "0");

/**
 * Mientras se escribe la hora en 24 h: solo dígitos y los dos puntos después de la hora
 * («1211» → «12:11»). El selector de 12 h dejaba «a. m.» y se guardaba la madrugada (18-11-2026).
 */
export function teclearHora24(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

/**
 * Al salir del campo: «9» → «09:00», «930» → «09:30», «1211» → «12:11». Lo que no es hora queda igual.
 * A medio borrar manda lo que se ve: «10:0» → «10:00» y «14:3» → «14:30» (se leían «01:00» y «01:43»).
 */
export function completarHora24(texto: string): string {
  const d = texto.replace(/\D/g, "");
  let h: number;
  let m: number;
  if (d.length === 0) return "";
  if (/^([01]\d|2[0-3]):\d$/.test(texto)) {
    const decena = Number(d.slice(2));
    h = Number(d.slice(0, 2));
    m = decena <= 5 ? decena * 10 : decena;
  } else if (d.length <= 2) {
    h = Number(d);
    m = 0;
  } else if (d.length === 3) {
    h = Number(d.slice(0, 1));
    m = Number(d.slice(1));
  } else {
    h = Number(d.slice(0, 2));
    m = Number(d.slice(2, 4));
  }
  if (h > 23 || m > 59) return texto;
  return `${dos(h)}:${dos(m)}`;
}

/** ¿Ya es una hora completa («14:30»)? Mientras se escribe pasa por «1», «14» y «14:3». */
export function horaCompleta(hora: string): boolean {
  return HORA_24.test(hora);
}

/**
 * El día y la hora del formulario en ISO; `null` si falta el día o la hora va a medias. Sin esto,
 * `toISOString()` lanzaba con la hora a medio escribir y se caía toda la página al cambiar la hora
 * de inicio (22-12-2026).
 */
export function instanteIso(fecha: string, hora: string, omision: string = HORA_INICIO_POR_OMISION): string | null {
  const h = hora || omision;
  if (!fecha || !horaCompleta(h)) return null;
  const d = new Date(`${fecha}T${h}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** «12:11 p. m.», para preguntar en palabras de todos los días. */
export function hora12Texto(hora: string): string {
  if (!HORA_24.test(hora)) return hora;
  const h = Number(hora.slice(0, 2));
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${hora.slice(3)} ${h < 12 ? "a. m." : "p. m."}`;
}

/**
 * ¿Quiso decir p. m.? Una hora entre 00:00 y 05:59 para una actividad de HOY, capturada de día
 * (a partir de las 7:00), casi siempre es la tarde con «a. m.». Devuelve la hora corregida
 * (+12 h) para ofrecerla, o `null`. El turno nocturno existe: solo se pregunta, no se bloquea.
 */
export function horaQuizaPm(hora: string, fecha: string, ahora: Date = new Date()): string | null {
  if (!HORA_24.test(hora) || !fecha) return null;
  const h = Number(hora.slice(0, 2));
  if (h >= 6) return null;
  const hoy = `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
  if (fecha !== hoy || ahora.getHours() < 7) return null;
  return `${dos(h + 12)}:${hora.slice(3)}`;
}

export const EMPTY_ACTIVITY_FORM = {
  titulo: "",
  indicaciones: "",
  prioridad: "Media",
  responsableId: "",
  tiempoEstimadoMin: "",
  tiempoMaximoMin: "",
  /** Día (y primer día del periodo, si lo hay). */
  fecha: "",
  hora: HORA_INICIO_POR_OMISION,
  /**
   * «Entregar a más tardar» (`HH:MM`, mismo día). Vacío = como siempre: el límite es el fin del
   * día. Con valor, la fecha máxima y la entrega esperada quedan a esa hora y el semáforo, los
   * KPI y el cierre «No cumplida» la toman como el compromiso real (28-10).
   */
  horaCompromiso: "",
  /**
   * Último día del periodo (`AAAA-MM-DD`). Vacío = actividad de un solo momento, como
   * siempre. Con valor, la actividad sigue en la pizarra cada día hasta ese día.
   */
  periodoFin: "",
  /** Etapa del cronograma del proyecto que ejecuta (id, o vacío). */
  projectMilestoneId: "",
  clientId: "",
  projectId: "",
  ticketType: "PREVENTIVO",
  ticketTypeCustom: "",
  workType: "ISSUE" as "ISSUE" | "PREVENTIVE_INVENTORY",
  branchName: "",
  branchNumber: "",
  branchCity: "",
  branchState: "",
  branchAddress: "",
  /** Cotización que respalda el trabajo (19-12, F8); vacío = ninguna. */
  cotizacionId: "",
  projectMode: 'with_project' as ActivityProjectMode,
  evidencePhotoRequired: "4",
  coreKind: "",
  assignmentCharge: "",
  /** Complejidad elegida (`BASICA`…`CRITICA`, o vacío) y la que sugirió la IA. */
  complejidad: "",
  complejidadSugerida: "",
  /**
   * Tiempo estándar (§8): lo que se cuenta, el destino, el traslado y el total con su desglose.
   * null = el tipo no tiene estándar o todavía no se calcula. Lo llena `TiempoEstandarCampo`.
   */
  estandar: null as EstandarGuardado | null,
};

export type ActivityFormState = typeof EMPTY_ACTIVITY_FORM;

export const PRIORIDAD_LIST = ["Baja", "Media", "Alta"];

export type OperationalProjectOption = {
  id: number;
  title: string;
  status: string;
  client: { id: number; name: string };
};

export type AssignableUserOption = {
  id: number;
  nombre: string;
  email?: string;
  role?: { nombre: string };
};

export function toDateInputValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * La hora compromiso de una actividad guardada: su fecha máxima, si cae el mismo día y después
 * del inicio. Igual que antes, una fecha máxima igual al inicio significa «fin del día» y se
 * deja vacía. Con periodo de varios días no aplica.
 */
export function horaCompromisoDe(record: Record<string, unknown>): string {
  if (record.periodoFin) return "";
  const inicio = record.fechaInicio ? new Date(record.fechaInicio as string) : null;
  const maxima = record.fechaMaxima ? new Date(record.fechaMaxima as string) : null;
  if (!inicio || !maxima || Number.isNaN(inicio.getTime()) || Number.isNaN(maxima.getTime())) return "";
  if (maxima.getTime() <= inicio.getTime()) return "";
  if (toDateInputValue(maxima.toISOString()) !== toDateInputValue(inicio.toISOString())) return "";
  return maxima.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/** El compromiso vale solo si es después de la hora de inicio. */
export function compromisoValido(hora: string, compromiso: string): boolean {
  return !compromiso || (horaCompleta(compromiso) && compromiso > (hora || HORA_INICIO_POR_OMISION));
}

export function formFromActivityRecord(record: Record<string, unknown>): ActivityFormState {
  const client = record.client as { id?: number; name?: string } | null | undefined;
  const projectId = record.projectId ? String(record.projectId) : "";
  return {
    titulo: String(record.titulo ?? ""),
    indicaciones: String(record.indicaciones ?? ""),
    prioridad: String(record.prioridad ?? "Media"),
    responsableId: record.responsableId ? String(record.responsableId) : "",
    tiempoEstimadoMin: record.tiempoEstimadoMin != null ? String(record.tiempoEstimadoMin) : "",
    tiempoMaximoMin: record.tiempoMaximoMin != null ? String(record.tiempoMaximoMin) : "",
    // Con periodo, el día de inicio es el del periodo (columna de fecha: se lee sin zona).
    fecha: record.periodoInicio
      ? aInputFecha(record.periodoInicio as string)
      : toDateInputValue(
          (record.fechaInicio as string) ?? (record.fechaEntregaEsperada as string) ?? (record.fechaMaxima as string),
        ),
    periodoFin: record.periodoFin ? aInputFecha(record.periodoFin as string) : "",
    projectMilestoneId: record.projectMilestoneId ? String(record.projectMilestoneId) : "",
    hora: (() => {
      const raw =
        (record.fechaInicio as string) ??
        (record.fechaEntregaEsperada as string) ??
        (record.fechaMaxima as string);
      if (!raw) return HORA_INICIO_POR_OMISION;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return HORA_INICIO_POR_OMISION;
      return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
    })(),
    horaCompromiso: horaCompromisoDe(record),
    clientId: record.clientId ? String(record.clientId) : client?.id ? String(client.id) : "",
    projectId,
    ticketType: String(record.ticketType ?? "PREVENTIVO"),
    ticketTypeCustom: String(record.ticketTypeCustom ?? ""),
    workType: (record.workType as ActivityFormState["workType"]) ?? "ISSUE",
    branchName: String(record.branchName ?? ""),
    branchNumber: String(record.branchNumber ?? ""),
    branchCity: String(record.branchCity ?? ""),
    branchState: String(record.branchState ?? ""),
    branchAddress: String(record.branchAddress ?? ""),
    cotizacionId: record.cotizacionId != null ? String(record.cotizacionId) : "",
    projectMode: record.projectId ? "with_project" : "without_project",
    evidencePhotoRequired: record.evidencePhotoRequired != null ? String(record.evidencePhotoRequired) : "4",
    coreKind: String(record.coreKind ?? ""),
    assignmentCharge: String(record.assignmentCharge ?? ""),
    complejidad: String(record.complejidad ?? ""),
    complejidadSugerida: String(record.complejidadSugerida ?? ""),
    estandar: estandarDeRegistro(record),
  };
}

function horaLimite(form: ActivityFormState): string {
  const hora = form.hora || HORA_INICIO_POR_OMISION;
  return !form.periodoFin && form.horaCompromiso && compromisoValido(hora, form.horaCompromiso) ? form.horaCompromiso : hora;
}

export function buildActivityPayload(
  form: ActivityFormState,
  project: OperationalProjectOption | undefined,
  options: {
    userId?: number;
    isEdit?: boolean;
    /** «Sistema» de la actividad (20-12): el de la lista u «Otro: texto». Vacío al editar lo quita. */
    sistema?: string | null;
  },
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    titulo: form.titulo,
    indicaciones: form.indicaciones || undefined,
    prioridad: form.prioridad,
    activityType: form.projectMode === 'with_project' ? 'CLIENT' : 'INTERNAL',
    ticketType: form.ticketType === "INVENTARIO" ? "PREVENTIVO" : form.ticketType,
    ticketTypeCustom: form.ticketType === "OTRO" ? form.ticketTypeCustom || undefined : undefined,
    workType: form.ticketType === "INVENTARIO" ? "PREVENTIVE_INVENTORY" : form.workType || "ISSUE",
    projectId: form.projectMode === 'with_project' && form.projectId ? Number(form.projectId) : undefined,
    clientId: form.projectMode === 'with_project' ? (project?.client.id ?? (form.clientId ? Number(form.clientId) : undefined)) : (form.clientId ? Number(form.clientId) : undefined),
    branchName: form.branchName || undefined,
    branchNumber: form.branchNumber || undefined,
    branchCity: form.branchCity || undefined,
    branchState: form.branchState || undefined,
    branchAddress: form.branchAddress || undefined,
    cotizacionId: form.cotizacionId ? Number(form.cotizacionId) : undefined,
    responsableId: Number(form.responsableId),
    tiempoEstimadoMin: form.tiempoEstimadoMin ? Number(form.tiempoEstimadoMin) : undefined,
    tiempoMaximoMin: form.tiempoMaximoMin ? Number(form.tiempoMaximoMin) : undefined,
    fechaInicio: instanteIso(form.fecha, form.hora) ?? undefined,
    // Sin compromiso, la fecha máxima es la de inicio y la API la lee como «fin del día».
    fechaEntregaEsperada: instanteIso(form.fecha, horaLimite(form)) ?? undefined,
    fechaMaxima: instanteIso(form.fecha, horaLimite(form)) ?? undefined,
    evidencePhotoRequired: (() => {
      const n = Math.round(Number(form.evidencePhotoRequired || 4));
      if (!Number.isFinite(n)) return 4;
      return Math.min(8, Math.max(2, n));
    })(),
    coreKind: form.coreKind || undefined,
    assignmentCharge: form.assignmentCharge || undefined,
    // Al editar, vacío la quita; al crear, solo va si se eligió.
    complejidad: form.complejidad || (options.isEdit ? null : undefined),
    complejidadSugerida: form.complejidadSugerida || undefined,
    // Tiempo estándar: solo va si el tipo lo tiene (cantidad, destino, total y motivo si se cambió).
    ...payloadEstandar(form.estandar),
  };

  // Periodo: del día elegido al día de fin. La API fija la fecha máxima y la entrega al fin
  // del último día. Al editar se manda siempre (null = quitarlo); al crear, solo si hay.
  const periodo = periodoDelFormulario(form);
  if (periodo) {
    payload.periodoInicio = periodo.inicio;
    payload.periodoFin = periodo.fin;
  } else if (options.isEdit) {
    payload.periodoInicio = null;
    payload.periodoFin = null;
  }
  if (form.projectMilestoneId && payload.projectId) {
    payload.projectMilestoneId = Number(form.projectMilestoneId);
  } else if (options.isEdit) {
    payload.projectMilestoneId = null;
  }

  if (options.sistema !== undefined) {
    const sistema = sistemaParaGuardar(options.sistema);
    if (sistema) payload.sistema = sistema;
    else if (options.isEdit) payload.sistema = null;
  }

  if (!options.isEdit) {
    payload.estatus = "Pendiente";
    if (options.userId) payload.creadoPorId = options.userId;
  }

  return payload;
}

/** Periodo que captura el formulario, o null si es de un solo momento (o va al revés). */
export function periodoDelFormulario(
  form: Pick<ActivityFormState, "fecha" | "periodoFin">,
): { inicio: string; fin: string } | null {
  if (!form.fecha || !form.periodoFin || form.periodoFin < form.fecha) return null;
  // Solo mismo día: varios días van por desglose (N actividades), no por periodo.
  if (form.periodoFin !== form.fecha) return null;
  return { inicio: form.fecha, fin: form.periodoFin };
}

/** Mensaje si el formulario pide varios días o más de una jornada sin desglose. */
export function pideVariosDiasSinDesglose(
  form: Pick<ActivityFormState, "fecha" | "periodoFin" | "tiempoEstimadoMin">,
): string | null {
  if (form.fecha && form.periodoFin && form.periodoFin > form.fecha) return MENSAJE_UN_SOLO_DIA;
  const v = validarUnSoloDia({
    periodoInicio: form.fecha && form.periodoFin === form.fecha ? form.fecha : null,
    periodoFin: form.fecha && form.periodoFin === form.fecha ? form.periodoFin : null,
    tiempoEstimadoMin: form.tiempoEstimadoMin ? Number(form.tiempoEstimadoMin) : null,
  });
  return v.ok ? null : v.error;
}

export function activitySubmitLabel(form: ActivityFormState, isEdit: boolean, tone: 'ops' | 'core' = 'ops'): string {
  if (isEdit) return 'Guardar cambios';
  if (tone === 'core') return form.responsableId ? 'Asignar actividad' : 'Crear actividad';
  if (form.responsableId) return 'Asignar OT';
  return 'Crear OT';
}