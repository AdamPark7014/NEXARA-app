/**
 * «En espera de revisión» (Actividades): la evidencia enviada que quien mira puede aprobar o
 * devolver, y lo que ya revisó en los últimos 30 días. La regla de quién revisa a quién es la
 * misma de la vista de evidencias (`GET me/activities/:id/evidencias`), en la API.
 */
import { erpFetch } from '@/lib/erp-api';
import type { Tone } from '@/components/base';

export type PersonaRevision = {
  id: number;
  nombre: string;
  avatarUrl: string | null;
  puesto: string | null;
};

export type RevisionPendiente = {
  activityId: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  ticketTypeCustom: string | null;
  assignmentCharge: string | null;
  prioridad: string | null;
  /** Dueño de la evidencia. */
  persona: PersonaRevision;
  /** Desde cuándo espera: la corrección reenviada o, si no la hubo, el envío. */
  enviadaAt: string | null;
  /** Es una corrección de algo que se le devolvió. */
  correccion: boolean;
  /** Le toca a quien mira. `false`: va en «De otros jefes». */
  paraTi?: boolean;
  /** Lleva más de 24 h sin revisar. */
  escalada?: boolean;
  /** Su jefe directo, para decir a quién le toca. */
  jefe?: string | null;
  /** Hasta 4 fotos (entrada, sitio, salida) para revisar el lote. */
  fotos?: string[];
  /** Revisión previa (20-12-2026): «Revísalo» o «Se ve bien». Sin ella (API vieja) cuenta como «Revísalo». */
  prerevision?: Prerevision;
};

/** Lo que la regla (y la IA, si ya miró) dicen de una evidencia antes de que el jefe la abra. La IA solo sugiere. */
export type Prerevision = {
  estado: 'revisalo' | 'bien';
  motivos: string[];
  fuente: 'regla' | 'regla+ia';
  /** La IA aún no mira las fotos (pasa cada 10 minutos). */
  iaPendiente: boolean;
};

export type FiltroPrevia = 'revisalo' | 'bien' | 'todas';

/** Sin revisión previa se trata como «Revísalo»: nunca se aprueba en lote algo que nadie miró. */
export function estadoPrevio(p: RevisionPendiente): 'revisalo' | 'bien' {
  return p.prerevision?.estado === 'bien' ? 'bien' : 'revisalo';
}

export function contarPrevia(lista: RevisionPendiente[]): Record<FiltroPrevia, number> {
  const bien = lista.filter((p) => estadoPrevio(p) === 'bien').length;
  return { revisalo: lista.length - bien, bien, todas: lista.length };
}

/** El filtro de la bandeja; «Todas» pone primero lo que conviene revisar con calma. */
export function filtrarPrevia(lista: RevisionPendiente[], filtro: FiltroPrevia): RevisionPendiente[] {
  if (filtro !== 'todas') return lista.filter((p) => estadoPrevio(p) === filtro);
  return [...lista.filter((p) => estadoPrevio(p) === 'revisalo'), ...lista.filter((p) => estadoPrevio(p) === 'bien')];
}

/** Al entrar: «Revísalo primero» si hay algo ahí; si no, «Se ven bien». */
export function filtroPrevioInicial(lista: RevisionPendiente[]): FiltroPrevia {
  const n = contarPrevia(lista);
  if (n.revisalo > 0) return 'revisalo';
  return n.bien > 0 ? 'bien' : 'todas';
}

/** La frase corta de la celda; las demás van en el título (al pasar el puntero). */
export function textoPrevio(p: RevisionPendiente): { titulo: string; detalle: string; todos: string } {
  const pr = p.prerevision;
  if (!pr) return { titulo: 'Revísalo', detalle: 'Sin revisión previa', todos: 'Sin revisión previa' };
  const titulo = pr.estado === 'bien' ? 'Se ve bien' : 'Revísalo';
  const todos = [...pr.motivos, pr.iaPendiente ? 'La IA aún no mira las fotos.' : 'La IA ya miró las fotos.'].join(' ');
  return { titulo, detalle: pr.motivos[0] ?? '', todos };
}

export type RevisionHecha = {
  id: number;
  activityId: number;
  anNumber: string;
  titulo: string;
  estatus: string;
  coreKind: string | null;
  ticketTypeCustom: string | null;
  persona: PersonaRevision;
  /** APROBADA | DEVUELTA_PASOS | DEVUELTA_TODO */
  decision: string;
  calificacion: number | null;
  observaciones: string;
  at: string;
};

export type RevisionesResponse = {
  pendientes: RevisionPendiente[];
  revisadas: RevisionHecha[];
};

/** La API trae a lo más las 100 revisiones más recientes de 30 días (`take: 100`). */
export const TOPE_REVISADAS = 100;

/** Pie de «Revisadas por ti»: con el tope lleno no se sabe el total, y no se inventa. */
export function pieRevisadas(total: number): string {
  if (total >= TOPE_REVISADAS) return `Las ${TOPE_REVISADAS} más recientes de los últimos 30 días`;
  return `${total} revisi${total === 1 ? 'ón' : 'ones'} en los últimos 30 días`;
}

export type ResultadoLote = {
  aprobadas: Array<{ activityId: number; userId: number }>;
  fallidas: Array<{ activityId: number; userId: number; motivo: string }>;
};

/** Máximo que acepta la API en una sola aprobación por lote. */
export const TOPE_LOTE = 50;

/** Aprueba varias de un jalón, con la misma regla del botón «Aprobar» y un aviso por persona. */
export function aprobarLote(
  token: string,
  items: Array<{ activityId: number; userId: number }>,
  calificacion: number,
  observaciones: string,
): Promise<ResultadoLote> {
  return erpFetch<ResultadoLote>('me/revisiones/aprobar-lote', token, {
    method: 'POST',
    body: JSON.stringify({ items, calificacion, observaciones }),
  });
}

export function fetchRevisiones(token: string): Promise<RevisionesResponse> {
  return erpFetch<RevisionesResponse>('me/revisiones', token);
}

/** Cuánto lleva esperando, en minutos (null sin fecha o con fecha inválida). */
export function minutosEsperando(
  iso: string | null | undefined,
  ahora: number = Date.now(),
): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((ahora - t) / 60_000));
}

/**
 * «hace 25 min», «hace 3 h», «hace 2 días»: desde cuándo está enviada. Solo informa: lo enviado ya
 * cuenta como cumplido y revisarlo tarde no es un atraso (Adam, 29-10), así que no lleva semáforo.
 */
export function textoEspera(minutos: number | null): string {
  if (minutos == null) return 'Sin fecha de envío';
  if (minutos < 1) return 'hace un momento';
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

export const DECISION_UI: Record<string, { label: string; tone: Tone }> = {
  APROBADA: { label: 'Aprobada', tone: 'success' },
  DEVUELTA_PASOS: { label: 'Devuelta (pasos)', tone: 'warning' },
  DEVUELTA_TODO: { label: 'Devuelta completa', tone: 'warning' },
  REGRESADA: { label: 'Regresada a revisión', tone: 'neutral' },
};

/**
 * Regresar a revisión una evidencia aprobada por error (Adam, 20-12-2026). Quien la aprobó en 24 h, dirección
 * siempre; la API lo decide.
 */
export function regresarARevision(
  token: string,
  activityId: number,
  userId: number,
  motivo: string,
) {
  return erpFetch<{ message: string; actividadReabierta: boolean }>(
    `me/activities/${activityId}/evidencias/${userId}/regresar`,
    token,
    { method: 'POST', body: JSON.stringify({ motivo }) },
  );
}

/** La aprobación más reciente de cada actividad y persona que todavía no se regresó: solo esas se pueden regresar. */
export function aprobacionesRegresables(revisadas: RevisionHecha[]): Set<number> {
  const vistas = new Set<string>();
  const ids = new Set<number>();
  const ordenadas = [...revisadas].sort(
    (a, b) => new Date(b.at).getTime() - new Date(a.at).getTime(),
  );
  for (const r of ordenadas) {
    const llave = `${r.activityId}-${r.persona.id}`;
    if (vistas.has(llave)) continue;
    vistas.add(llave);
    if (r.decision === 'APROBADA') ids.add(r.id);
  }
  return ids;
}

export function decisionUi(decision: string): { label: string; tone: Tone } {
  return DECISION_UI[decision] ?? { label: decision, tone: 'neutral' };
}

/** «José Ramírez» encuentra «jose», «ramirez» o «AN-0012» sin pelear con acentos. */
function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function coincideBusqueda(
  item: { anNumber: string; titulo: string; persona: { nombre: string } },
  busqueda: string,
): boolean {
  const q = normalizar(busqueda);
  if (!q) return true;
  return normalizar(`${item.anNumber} ${item.titulo} ${item.persona.nombre}`).includes(q);
}
