import { erpFetch } from '@/lib/erp-api';

export type EstadoPlan = 'ENVIADO' | 'PROGRAMADO' | 'DEVUELTO';
export type PrioridadRenglon = 'alta' | 'media' | 'baja';

export type PlanRenglon = {
  id: string;
  personaId: number | null;
  personaNombre: string;
  actividad: string;
  como: string;
  porque: string;
  clienteId: number | null;
  clienteNombre: string;
  proyectoId: number | null;
  proyectoNombre: string;
  actividadId: number | null;
  /** «08:30». Los planes de antes pueden traer texto («en la mañana»). */
  horarioEstimado: string;
  horarioFin: string;
  prioridad: PrioridadRenglon;
  actividadCreadaId: number | null;
};

/** La persona ya está ese día en otro proyecto: solo lo mueven los responsables de los dos. */
export type Choque = {
  proyectoId: number;
  proyecto: string;
  titulo: string;
  actividadId: number | null;
  deciden: Array<{ id: number; nombre: string }>;
  resuelto: boolean;
  negado: boolean;
  decidio: string | null;
  puedoDecidir: boolean;
};

/** Un renglón ya guardado, como lo enseña el servidor. */
export type RenglonVisto = PlanRenglon & {
  personaAvatar: string | null;
  /** Se programó y luego se canceló su actividad. */
  seCancelo: boolean;
  /** Tiene permiso, vacaciones o falta justificada ese día. */
  ausente: boolean;
  choque: Choque | null;
};

export type PersonaPlan = { id: number; nombre: string; email?: string; avatarUrl?: string | null };

export type PlanDiario = {
  id: number;
  fecha: string;
  texto: string;
  estado: EstadoPlan;
  autorId: number;
  createdAt: string;
  updatedAt: string;
  notaSupervisor?: string | null;
  renglones: RenglonVisto[];
  autor?: PersonaPlan;
  supervisor?: PersonaPlan;
  /** Lo que quien mira puede hacer: los botones salen de aquí, nunca del nombre del rol. */
  acceso: { programar: boolean; devolver: boolean; retomar: boolean; editar: boolean; reenviar: boolean };
};

export type Coordinador = {
  id: number;
  nombre: string;
  puesto: string | null;
  avatarUrl: string | null;
  estado: EstadoPlan | 'FALTA';
  planId: number | null;
  renglones: number;
  programados: number;
  llegoAt: string | null;
  programadoAt: string | null;
  recordadoAt: string | null;
};

export type PorDecidir = { planId: number; autor: string; renglon: RenglonVisto };

export type IndicadoresPlan = {
  planesRecibidos: number;
  personasAsignadas: number;
  personasSinAsignacion: number;
  actividadesProgramadas: number;
  conflictosHorario: Array<{ personaId: number; personaNombre: string; horario: string; count: number }>;
};

export type PlanesResponse = {
  rol: 'supervisor' | 'autor';
  direccion: boolean;
  puedeEnviar: boolean;
  /** Falso cuando puede mandar plan, pero nadie se lo espera. La API anterior no lo trae. */
  seEspera?: boolean;
  puedeCerrar: boolean;
  fecha: string;
  /** «17:00»: cuándo se le avisa a quien no ha mandado su plan. */
  horaPlan: string;
  horaCierre: string;
  planes: PlanDiario[];
  coordinadores: Coordinador[];
  porDecidir: PorDecidir[];
  faltantes: Array<{ id: number; nombre: string; email: string }>;
  indicadores?: IndicadoresPlan | null;
  propios: PlanDiario[];
};

export type PersonaCierre = {
  userId: number;
  nombre: string;
  puesto?: string | null;
  avatarUrl?: string | null;
  programadas: number;
  terminadas: number;
  en_revision: number;
  no_cumplidas: number;
  sin_empezar: number;
  en_curso: number;
  /** De las programadas, las que salieron ese mismo día sin venir de un plan. */
  fuera_de_plan?: number;
  checo: boolean;
  retardo: boolean;
  minutosTarde: number;
  falta: boolean;
  justificado?: boolean;
  actividades?: Array<{ id: number; titulo: string; estatus: string; bucket: string; fuera?: boolean }>;
};

export type ResumenCierre = { personas: PersonaCierre[]; totales: Record<string, number> };

export type PlanVsReal = {
  planificados: number;
  conActividad: number;
  cumplidos: number;
  sinProgramar: number;
  detalle: Array<{
    planId: number;
    renglonId: string;
    personaNombre: string;
    actividad: string;
    actividadCreadaId: number | null;
    bucket: string | null;
  }>;
};

export type CierreDelSupervisor = ResumenCierre & {
  rol: 'supervisor';
  fecha: string;
  horaCierre: string;
  planVsReal?: PlanVsReal;
  cierre: { id: number; comentario?: string | null; createdAt?: string; updatedAt?: string } | null;
  /** Encargado: ve cómo cerró su gente, pero el cierre lo entrega el supervisor general. */
  soloLectura: boolean;
  puedeEntregar: boolean;
  puedeCorregir: boolean;
};

export type CierresDeDireccion = {
  rol: 'direccion';
  fecha: string;
  horaCierre: string;
  cierres: Array<{
    id: number;
    comentario?: string | null;
    createdAt?: string;
    supervisor?: { id: number; nombre: string; avatarUrl?: string | null };
    resumenJson?: ResumenCierre | null;
  }>;
  /** Los que no se han entregado, como van en este momento. */
  pendientes: Array<ResumenCierre & { supervisor: { id: number; nombre: string; avatarUrl: string | null } }>;
};

export type CierreResponse = CierreDelSupervisor | CierresDeDireccion;

export function fetchPlanes(token: string, fecha?: string) {
  const q = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
  return erpFetch<PlanesResponse>(`supervision/planes${q}`, token);
}

export function enviarPlan(
  token: string,
  body: { fecha: string; renglones: PlanRenglon[]; /** Lo anota quien lo recibe, a nombre de su coordinador. */ autorId?: number },
) {
  return erpFetch<PlanDiario>('supervision/plan', token, { method: 'POST', body: JSON.stringify(body) });
}

export function devolverPlan(token: string, id: number, nota?: string) {
  return erpFetch(`supervision/plan/${id}/devolver`, token, {
    method: 'POST',
    body: JSON.stringify({ nota }),
  });
}

export function programarRenglon(token: string, planId: number, renglonId: string) {
  return erpFetch<{ actividadId: number }>(`supervision/plan/${planId}/programar-renglon`, token, {
    method: 'POST',
    body: JSON.stringify({ renglonId }),
  });
}

export function programarTodo(token: string, planId: number) {
  return erpFetch<{ resultados: Array<{ renglonId: string; actividadId?: number; error?: string }> }>(`supervision/plan/${planId}/programar-todo`, token, { method: 'POST', body: '{}' });
}

/** Un plan devuelto por error vuelve a quedar como llegó. */
export function retomarPlan(token: string, planId: number) {
  return erpFetch(`supervision/plan/${planId}/retomar`, token, { method: 'POST', body: '{}' });
}

/** Agrega el renglón al plan ya mandado, o lo corrige si su id ya está. */
export function guardarRenglon(token: string, planId: number, renglon: PlanRenglon) {
  return erpFetch(`supervision/plan/${planId}/renglon`, token, { method: 'POST', body: JSON.stringify({ renglon }) });
}

export function quitarRenglon(token: string, planId: number, renglonId: string) {
  return erpFetch(`supervision/plan/${planId}/renglon/${encodeURIComponent(renglonId)}/quitar`, token, { method: 'POST', body: '{}' });
}

export function decidirMover(token: string, planId: number, renglonId: string, mover: boolean) {
  return erpFetch(`supervision/plan/${planId}/renglon/${encodeURIComponent(renglonId)}/mover`, token, { method: 'POST', body: JSON.stringify({ mover }) });
}

export function recordarPlan(token: string, autorId: number, fecha: string) {
  return erpFetch<{ recordadoAt: string; yaEstaba: boolean }>('supervision/recordar', token, { method: 'POST', body: JSON.stringify({ autorId, fecha }) });
}

/** Parte un texto en renglones. Propone; no guarda nada. */
export function separarTexto(token: string, texto: string, autorId?: number | null) {
  return erpFetch<{ conIa: boolean; renglones: PlanRenglon[] }>('supervision/separar', token, {
    method: 'POST',
    body: JSON.stringify({ texto, autorId: autorId ?? undefined }),
  });
}

export type PersonaEquipo = { id: number; nombre: string; puesto?: string | null; avatarUrl?: string | null };
export type EquipoSupervision = {
  equipo: PersonaEquipo[];
  /** De otras áreas, a quienes también se les puede asignar. */
  otros: PersonaEquipo[];
  proyectos: Array<{ id: number; nombre: string; cliente: string | null }>;
  clientes: Array<{ id: number; nombre: string }>;
  /** Lo que su gente ya tiene programado ese día. */
  yaTienen: Array<{ personaId: number; id: number; titulo: string; inicio: string | null }>;
};

export function fetchEquipoSupervision(token: string, fecha: string) {
  return erpFetch<EquipoSupervision>(`supervision/equipo?fecha=${encodeURIComponent(fecha)}`, token);
}

export function fetchCierre(token: string, fecha?: string) {
  const q = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
  return erpFetch<CierreResponse>(`supervision/cierre${q}`, token);
}

export function entregarCierre(token: string, body: { fecha: string; comentario?: string }) {
  return erpFetch('supervision/cierre', token, { method: 'POST', body: JSON.stringify(body) });
}

export function hoyLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function mananaLocal(): string {
  const d = new Date(hoyLocal() + 'T12:00:00Z');
  do {
    d.setUTCDate(d.getUTCDate() + 1);
  } while ([0, 6].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

export function nuevoRenglonLocal(parcial?: Partial<PlanRenglon>): PlanRenglon {
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    personaId: null,
    personaNombre: '',
    actividad: '',
    como: '',
    porque: '',
    clienteId: null,
    clienteNombre: '',
    proyectoId: null,
    proyectoNombre: '',
    actividadId: null,
    horarioEstimado: '',
    horarioFin: '',
    prioridad: 'media',
    actividadCreadaId: null,
    ...parcial,
  };
}
