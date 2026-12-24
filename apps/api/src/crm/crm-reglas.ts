import { VENTAS_URL_RULES, type UrlRule } from '../common/rbac/url-matrix.js';
import { ACCESOS } from '../common/visibilidad/visibilidad.js';

/**
 * Ventas (puntos 9.1 y 9.2 de la reestructura). Adam, 13-12-2026: «hay gente que está en campo pero trae
 * clientes. Entonces es importante generarle un perfil de vendedor… podamos añadirle a algún perfil que su
 * perfil también sea de vendedor, lo cual le va a habilitar… leads, pipeline».
 *
 * Reglas puras: quién entra, qué se pide de un prospecto y de una oportunidad, y cómo se arma el embudo.
 */

/** Acceso por persona (`User.accesos`): «También vende». Se prende en Usuarios. */
export const ACCESO_VENDER = ACCESOS.VENTAS_VENDER;

export type ActorVentas = {
  id: number;
  isSuperAdmin?: boolean | null;
  roleKey?: string | null;
  accesos?: readonly string[] | null;
};

const DIRECCION = new Set(['ceo', 'dir_admin', 'dir_operaciones', 'super_admin']);
const ROLES_QUE_VENDEN = new Set(['vendedor', 'coord_ventas', ...DIRECCION]);
const ROLES_QUE_VEN_AL_EQUIPO = new Set(['coord_ventas', ...DIRECCION]);

const rol = (a: ActorVentas | null | undefined) => String(a?.roleKey ?? '').toLowerCase();

/** ¿Entra a Ventas? Por su puesto, o porque le prendieron «También vende». */
export function puedeVender(a: ActorVentas | null | undefined): boolean {
  if (!a?.id) return false;
  if (a.isSuperAdmin) return true;
  if (ROLES_QUE_VENDEN.has(rol(a))) return true;
  return Boolean(a.accesos?.includes(ACCESO_VENDER));
}

/** ¿Ve lo de todos los vendedores? Los demás solo ven lo suyo y lo que nadie ha tomado. */
export function veTodoElEquipo(a: ActorVentas | null | undefined): boolean {
  if (!a?.id) return false;
  return Boolean(a.isSuperAdmin) || ROLES_QUE_VEN_AL_EQUIPO.has(rol(a));
}

/** Estos dos puestos ya traen Ventas en su lista de rutas (`url-matrix.ts`). */
const ROLES_CON_VENTAS_EN_SU_MATRIZ = new Set(['vendedor', 'coord_ventas']);

/**
 * Las rutas de Ventas que hay que sumarle al menú de una persona: a quien vende por «También vende» (o es de
 * dirección) y su puesto no las trae ya.
 */
export function reglasDeVentasPara(a: ActorVentas | null | undefined): UrlRule[] {
  if (!puedeVender(a) || ROLES_CON_VENTAS_EN_SU_MATRIZ.has(rol(a))) return [];
  return VENTAS_URL_RULES;
}

// ── Prospectos ────────────────────────────────────────────────────────────────

export const ORIGENES_PROSPECTO = ['recomendacion', 'visita', 'llamada', 'redes', 'evento', 'cliente_actual', 'otro'] as const;
export type OrigenProspecto = (typeof ORIGENES_PROSPECTO)[number];

export const ETIQUETA_ORIGEN: Record<OrigenProspecto, string> = {
  recomendacion: 'Recomendación',
  visita: 'Visita',
  llamada: 'Llamada',
  redes: 'Redes sociales',
  evento: 'Evento',
  cliente_actual: 'Cliente actual',
  otro: 'Otro',
};

const limpio = (v: unknown, max: number): string =>
  String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const parrafo = (v: unknown, max: number): string => String(v ?? '').trim().slice(0, max);

export type DatosProspectoNuevo = {
  name: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  source: OrigenProspecto;
  notes: string | null;
};

export function limpiarProspecto(cuerpo: Record<string, unknown> | null | undefined): { datos: DatosProspectoNuevo } | { error: string } {
  const c = cuerpo ?? {};
  const name = limpio(c.nombre, 180);
  const company = limpio(c.empresa, 200);
  if (!name && !company) return { error: 'Escribe el nombre de la persona o de la empresa.' };
  const email = limpio(c.correo, 200).toLowerCase();
  const phone = limpio(c.telefono, 60);
  if (!email && !phone) return { error: 'Deja un teléfono o un correo para poder buscarlo.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: 'El correo no se ve bien escrito.' };
  if (phone && phone.replace(/\D/g, '').length < 7) return { error: 'El teléfono lleva al menos 7 dígitos.' };
  const origen = String(c.origen ?? '');
  const source = (ORIGENES_PROSPECTO as readonly string[]).includes(origen) ? (origen as OrigenProspecto) : 'otro';
  return {
    datos: { name: name || null, company: company || null, email: email || null, phone: phone || null, source, notes: parrafo(c.notas, 4000) || null },
  };
}

export type AccionProspecto = 'calificar' | 'perder' | 'reabrir';

export function siguienteEstadoProspecto(
  estado: string,
  accion: unknown,
  motivo?: unknown,
): { estado: 'QUALIFIED' | 'LOST' | 'NURTURING'; motivo?: string } | { error: string } {
  if (accion !== 'calificar' && accion !== 'perder' && accion !== 'reabrir') return { error: 'Acción desconocida.' };
  if (estado === 'CONVERTED') return { error: 'Ese prospecto ya se convirtió.' };
  if (accion === 'reabrir') return estado === 'LOST' ? { estado: 'NURTURING' } : { error: 'Solo se reabre un prospecto perdido.' };
  if (estado === 'LOST') return { error: 'Ese prospecto ya está perdido.' };
  if (accion === 'calificar') return { estado: 'QUALIFIED' };
  const porQue = limpio(motivo, 300);
  if (!porQue) return { error: 'Di por qué se perdió: sirve para vender mejor.' };
  return { estado: 'LOST', motivo: porQue };
}

// ── Oportunidades y embudo ────────────────────────────────────────────────────

export const ETAPAS_ABIERTAS = ['DISCOVERY', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION', 'CLOSING'] as const;
export const ETAPAS = [...ETAPAS_ABIERTAS, 'WON', 'LOST'] as const;
export type Etapa = (typeof ETAPAS)[number];

const ETIQUETA_ETAPA: Record<Etapa, string> = {
  DISCOVERY: 'Primer contacto',
  QUALIFICATION: 'Levantamiento',
  PROPOSAL: 'Cotización enviada',
  NEGOTIATION: 'Negociación',
  CLOSING: 'Por cerrar',
  WON: 'Ganada',
  LOST: 'Perdida',
};

/** Qué tan probable es que se cierre, de fábrica, según la etapa. */
const PROBABILIDAD_ETAPA: Record<Etapa, number> = { DISCOVERY: 10, QUALIFICATION: 25, PROPOSAL: 50, NEGOTIATION: 70, CLOSING: 90, WON: 100, LOST: 0 };

const esEtapa = (v: unknown): v is Etapa => (ETAPAS as readonly string[]).includes(String(v));

export const etiquetaEtapa = (etapa: string): string => (esEtapa(etapa) ? ETIQUETA_ETAPA[etapa] : etapa);
export const probabilidadDeEtapa = (etapa: string): number => (esEtapa(etapa) ? PROBABILIDAD_ETAPA[etapa] : 0);

/** Una fecha «AAAA-MM-DD» se guarda a mediodía UTC: así no cambia de día en ninguna zona horaria. */
function fechaDeCierre(v: unknown): Date | null | 'mala' {
  if (v === null || v === undefined || v === '') return null;
  const texto = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return 'mala';
  const f = new Date(`${texto}T12:00:00.000Z`);
  return Number.isNaN(f.getTime()) ? 'mala' : f;
}

function monto(v: unknown): number | 'malo' {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) return 'malo';
  if (n < 0) return 'malo';
  return Math.round(n * 100) / 100;
}

export type DatosOportunidad = { title: string; value: number; expectedCloseDate: Date | null; description: string | null };

export function limpiarOportunidad(cuerpo: Record<string, unknown> | null | undefined): { datos: DatosOportunidad } | { error: string } {
  const c = cuerpo ?? {};
  const title = limpio(c.titulo, 220);
  if (!title) return { error: 'Escribe de qué es la oportunidad.' };
  const value = monto(c.valor);
  if (value === 'malo') return { error: 'El monto no puede ser negativo.' };
  const cierre = fechaDeCierre(c.cierre);
  if (cierre === 'mala') return { error: 'La fecha de cierre no se entiende.' };
  return { datos: { title, value, expectedCloseDate: cierre, description: parrafo(c.descripcion, 4000) || null } };
}

export type CambioOportunidad = {
  stage?: Etapa;
  probability?: number;
  closedAt?: Date | null;
  title?: string;
  value?: number;
  expectedCloseDate?: Date | null;
};

/** Mover de etapa, o corregir título, monto y fecha. Ganar o perder la cierra; perder pide el motivo. */
export function limpiarCambioOportunidad(
  cuerpo: Record<string, unknown> | null | undefined,
  ahora = new Date(),
): { datos: CambioOportunidad; motivo?: string } | { error: string } {
  const c = cuerpo ?? {};
  const datos: CambioOportunidad = {};
  let motivo: string | undefined;

  if (c.etapa !== undefined) {
    if (!esEtapa(c.etapa)) return { error: 'Esa etapa no existe.' };
    if (c.etapa === 'LOST') {
      motivo = limpio(c.motivo, 300);
      if (!motivo) return { error: 'Di por qué se perdió: sirve para vender mejor.' };
    }
    datos.stage = c.etapa;
    datos.probability = PROBABILIDAD_ETAPA[c.etapa];
    datos.closedAt = c.etapa === 'WON' || c.etapa === 'LOST' ? ahora : null;
  }
  if (c.titulo !== undefined) {
    const title = limpio(c.titulo, 220);
    if (!title) return { error: 'Escribe de qué es la oportunidad.' };
    datos.title = title;
  }
  if (c.valor !== undefined) {
    const value = monto(c.valor);
    if (value === 'malo') return { error: 'El monto no puede ser negativo.' };
    datos.value = value;
  }
  if (c.cierre !== undefined) {
    const cierre = fechaDeCierre(c.cierre);
    if (cierre === 'mala') return { error: 'La fecha de cierre no se entiende.' };
    datos.expectedCloseDate = cierre;
  }
  if (!Object.keys(datos).length) return { error: 'No hay nada que cambiar.' };
  return motivo ? { datos, motivo } : { datos };
}

export type OportunidadEnEmbudo = { id: number; stage: string; value: number; probability: number };

/** El embudo: una columna por etapa abierta, con cuántas hay, cuánto suman y cuánto se espera cerrar. */
export function embudoDe<T extends OportunidadEnEmbudo>(oportunidades: T[]) {
  const columnas = ETAPAS_ABIERTAS.map((etapa) => {
    const suyas = oportunidades.filter((o) => o.stage === etapa);
    const total = suyas.reduce((s, o) => s + o.value, 0);
    const esperado = suyas.reduce((s, o) => s + (o.value * o.probability) / 100, 0);
    return { etapa, etiqueta: ETIQUETA_ETAPA[etapa], cuantas: suyas.length, total: Math.round(total * 100) / 100, esperado: Math.round(esperado * 100) / 100, oportunidades: suyas };
  });
  return {
    columnas,
    abierto: {
      cuantas: columnas.reduce((s, c) => s + c.cuantas, 0),
      total: Math.round(columnas.reduce((s, c) => s + c.total, 0) * 100) / 100,
      esperado: Math.round(columnas.reduce((s, c) => s + c.esperado, 0) * 100) / 100,
    },
  };
}

// ── Seguimientos ──────────────────────────────────────────────────────────────

/** Qué toca hacer con la persona. La llave viaja en español; en la base es `CrmActivityType`. */
export const TIPOS_SEGUIMIENTO = {
  llamada: { tipo: 'CALL', verbo: 'Llamar' },
  whatsapp: { tipo: 'WHATSAPP', verbo: 'Escribir por WhatsApp' },
  correo: { tipo: 'EMAIL', verbo: 'Mandar correo' },
  visita: { tipo: 'VISIT', verbo: 'Visitar' },
  reunion: { tipo: 'MEETING', verbo: 'Reunirse' },
  otro: { tipo: 'TASK', verbo: 'Dar seguimiento' },
} as const;
export type TipoSeguimiento = keyof typeof TIPOS_SEGUIMIENTO;

const esTipoSeguimiento = (v: unknown): v is TipoSeguimiento => Object.prototype.hasOwnProperty.call(TIPOS_SEGUIMIENTO, String(v));

/** De la base a la llave que ven las pantallas. Un tipo que no es de ventas (nota) cae en «otro». */
export const claveDeTipo = (tipo: string): TipoSeguimiento =>
  (Object.keys(TIPOS_SEGUIMIENTO) as TipoSeguimiento[]).find((k) => TIPOS_SEGUIMIENTO[k].tipo === tipo) ?? 'otro';

/** México no cambia de horario desde 2022: UTC-6 todo el año. */
const DESFASE_MX_MS = 6 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** El instante en que termina el día de hoy en México: hasta ahí «toca hoy». */
export function finDeHoyMx(ahora = new Date()): Date {
  const local = Math.floor((ahora.getTime() - DESFASE_MX_MS) / DIA_MS) * DIA_MS;
  return new Date(local + DIA_MS + DESFASE_MX_MS);
}

/** El primer instante del mes en curso en México (las ganadas «de diciembre»). */
export function inicioDeMesMx(ahora = new Date()): Date {
  const local = new Date(ahora.getTime() - DESFASE_MX_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + DESFASE_MX_MS);
}

export type DatosSeguimiento = { tipo: TipoSeguimiento; cuando: Date; nota: string | null };

/** Cuándo y cómo se vuelve a hablar con la persona. */
export function limpiarSeguimiento(cuerpo: Record<string, unknown> | null | undefined, ahora = new Date()): { datos: DatosSeguimiento } | { error: string } {
  const c = cuerpo ?? {};
  if (!esTipoSeguimiento(c.tipo)) return { error: 'Di cómo le vas a dar seguimiento.' };
  const cuando = typeof c.cuando === 'string' ? new Date(c.cuando) : new Date(NaN);
  if (Number.isNaN(cuando.getTime())) return { error: 'Pon el día del seguimiento.' };
  if (cuando.getTime() < finDeHoyMx(ahora).getTime() - DIA_MS) return { error: 'Ese día ya pasó.' };
  if (cuando.getTime() > ahora.getTime() + 366 * DIA_MS) return { error: 'Pon una fecha dentro del próximo año.' };
  return { datos: { tipo: c.tipo, cuando, nota: parrafo(c.nota, 1000) || null } };
}

/** Al terminarlo se anota qué dijo: la siguiente persona que abra el prospecto lo lee. */
export function limpiarResultado(cuerpo: Record<string, unknown> | null | undefined, ahora = new Date()): { resultado: string; siguiente: DatosSeguimiento | null } | { error: string } {
  const c = cuerpo ?? {};
  const resultado = parrafo(c.resultado, 1000);
  if (!resultado) return { error: 'Anota en una línea qué te dijo.' };
  if (c.siguiente === undefined || c.siguiente === null) return { resultado, siguiente: null };
  const s = limpiarSeguimiento(c.siguiente as Record<string, unknown>, ahora);
  return 'error' in s ? s : { resultado, siguiente: s.datos };
}
