import { distanciaM, puntoReal, RADIO_ACTIVIDAD_M } from '../activities/geofence/geocerca.js';
import { workDateKey } from '../common/time/workday.js';

/**
 * Servicios (vertiente 2, 14-12-2026): reglas puras, sin base de datos.
 *
 * Adam: «el cliente tiene un panel, desde el cual cada sucursal tiene un panel… te levantan un
 * ticket»; «tenemos que tener [un folio] por cliente… para que se lleve un conteo de cuántos
 * tickets llevan»; «el único que puede borrar un cliente o cambiarle sus credenciales… Luis,
 * David y Christian». Todo lo que decide quién puede qué y cómo avanza un ticket vive aquí.
 */

/** Christian (1), Adam (2, dueño de la plataforma), Luis (7) y David (8). */
export const ADMINISTRAN_ACCESOS_IDS: ReadonlySet<number> = new Set([1, 2, 7, 8]);

/** Ven y llevan todos los clientes y tickets de servicio. */
const ROLES_GESTION = new Set([
  'ceo',
  'director_admin',
  'director_ops',
  'dir_admin',
  'dir_operaciones',
  'coord_operaciones',
  'coord_admin',
  'administrativo',
  'enc_soporte',
  'super_admin',
]);

/** Técnicos: solo ven los tickets que atienden (y pueden registrar entrada, salida y fotos). */
const ROLES_TECNICOS = new Set(['ing_soporte', 'ing_campo', 'field_engineer', 'support_agent']);

export type UsuarioServicio = {
  id?: number | null;
  isSuperAdmin?: boolean;
  orgRoleKey?: string | null;
  roleKey?: string | null;
};

export type NivelServicio = 'gestion' | 'tecnico' | 'ninguno';

export function nivelServicio(u: UsuarioServicio | null | undefined): NivelServicio {
  if (!u?.id) return 'ninguno';
  if (u.isSuperAdmin) return 'gestion';
  const claves = [u.orgRoleKey, u.roleKey].map((x) => String(x ?? '').toLowerCase()).filter(Boolean);
  if (claves.some((c) => ROLES_GESTION.has(c))) return 'gestion';
  if (claves.some((c) => ROLES_TECNICOS.has(c))) return 'tecnico';
  return 'ninguno';
}

export function administraAccesos(u: UsuarioServicio | null | undefined): boolean {
  const id = Number(u?.id);
  return Number.isInteger(id) && ADMINISTRAN_ACCESOS_IDS.has(id);
}

// ── Folio por cliente ─────────────────────────────────────────────────────────

/** «TASK US» → «TUS»; «SE» → «SE»; «Grupo Soriana» → «GSO». Siempre 2 a 5 letras. */
export function prefijoSugerido(nombre: string): string {
  const limpio = String(nombre ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    // «S.A. de C.V.» → «SA de CV»: los puntos de la razón social no parten palabras.
    .replace(/\b([A-Z])\.(?=[A-Z]\.)/g, '$1')
    .replace(/[^A-Z0-9 ]/g, ' ')
    .trim();
  const palabras = limpio.split(/\s+/).filter((p) => p.length > 1 && !['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'Y', 'SA', 'CV', 'SC'].includes(p));
  if (!palabras.length) return 'SRV';
  if (palabras.length === 1) return palabras[0].slice(0, 3);
  if (palabras.length === 2) {
    const [a, b] = palabras;
    return (a.slice(0, 1) + b.slice(0, 2)).slice(0, 5);
  }
  return palabras.slice(0, 4).map((p) => p[0]).join('');
}

export function normalizarPrefijo(entrada: string | null | undefined, nombre: string): string {
  const p = String(entrada ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  return p.length >= 2 ? p : prefijoSugerido(nombre);
}

export function folioTexto(prefijo: string, numero: number): string {
  return `${prefijo}-${String(numero).padStart(4, '0')}`;
}

// ── Clasificación por reglas (antes que la IA) ────────────────────────────────

export const CATEGORIAS = ['POS', 'CCTV', 'RED', 'COMPUTO', 'ACCESO', 'ELECTRICO', 'OTRO'] as const;
export type Categoria = (typeof CATEGORIAS)[number];
export const CATEGORIA_ETIQUETA: Record<Categoria, string> = {
  POS: 'Punto de venta',
  CCTV: 'Cámaras',
  RED: 'Red y cableado',
  COMPUTO: 'Equipo de cómputo',
  ACCESO: 'Control de acceso',
  ELECTRICO: 'Eléctrico',
  OTRO: 'Otro',
};

export const PRIORIDADES = ['BAJA', 'NORMAL', 'ALTA', 'URGENTE'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

const PALABRAS: Array<[Categoria, RegExp]> = [
  ['POS', /\b(pos|punto de venta|caja|terminal|ticketera|impresora de tickets|lector de codigo|escaner|bascula)\b/],
  ['CCTV', /\b(camara|camaras|cctv|nvr|dvr|videovigilancia|grabador|monitor de camaras)\b/],
  ['ACCESO', /\b(control de acceso|lector|huella|torniquete|chapa|cerradura|biometrico|tarjeta de acceso)\b/],
  ['RED', /\b(red|internet|wifi|switch|router|cable|cableado|nodo|rack|access point|ap|fibra|sin conexion)\b/],
  ['COMPUTO', /\b(computadora|pc|laptop|disco duro|formatear|imagen|windows|teclado|mouse|pantalla|equipo nuevo)\b/],
  ['ELECTRICO', /\b(no prende|corto|ups|no bre|nobreak|regulador|contacto|electric[oa]|apagon)\b/],
];

function sinAcentos(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function categoriaPorReglas(titulo: string, descripcion?: string | null): Categoria {
  const t = sinAcentos(`${titulo ?? ''} ${descripcion ?? ''}`);
  for (const [cat, re] of PALABRAS) if (re.test(t)) return cat;
  return 'OTRO';
}

export function prioridadPorReglas(titulo: string, descripcion?: string | null): Prioridad {
  const t = sinAcentos(`${titulo ?? ''} ${descripcion ?? ''}`);
  if (/\b(urgente|caid[oa]|sin servicio|no podemos vender|no cobra|robo|incendio|emergencia)\b/.test(t)) return 'URGENTE';
  if (/\b(no funciona|falla|se cayo|no enciende|no prende|dejo de|averi)\w*/.test(t)) return 'ALTA';
  if (/\b(preventivo|cuando puedan|programar|sin prisa)\b/.test(t)) return 'BAJA';
  return 'NORMAL';
}

// ── Estados del ticket ────────────────────────────────────────────────────────

export type EstadoTicket = 'ABIERTO' | 'ASIGNADO' | 'EN_SITIO' | 'RESUELTO' | 'CERRADO' | 'CANCELADO';

export const ESTADO_ETIQUETA: Record<EstadoTicket, string> = {
  ABIERTO: 'Sin asignar',
  ASIGNADO: 'Asignado',
  EN_SITIO: 'En sitio',
  RESUELTO: 'Resuelto',
  CERRADO: 'Cerrado',
  CANCELADO: 'Cancelado',
};

export const ESTADOS_ABIERTOS: readonly EstadoTicket[] = ['ABIERTO', 'ASIGNADO', 'EN_SITIO'];

export type AccionTicket = 'asignar' | 'entrada' | 'salida' | 'resolver' | 'cerrar' | 'reabrir' | 'cancelar';

const PERMITIDAS: Record<EstadoTicket, readonly AccionTicket[]> = {
  ABIERTO: ['asignar', 'cancelar'],
  ASIGNADO: ['asignar', 'entrada', 'resolver', 'cancelar'],
  EN_SITIO: ['salida', 'resolver'],
  RESUELTO: ['cerrar', 'reabrir'],
  CERRADO: ['reabrir'],
  CANCELADO: [],
};

export function accionPermitida(estado: EstadoTicket, accion: AccionTicket): boolean {
  return PERMITIDAS[estado]?.includes(accion) ?? false;
}

/** Para resolver hacen falta las dos fotos: Adam pidió el antes y el después. */
export function faltaParaResolver(fotos: { antes: number; despues: number }): string | null {
  if (fotos.antes < 1 && fotos.despues < 1) return 'Sube al menos una foto de antes y una de después.';
  if (fotos.antes < 1) return 'Falta la foto de antes.';
  if (fotos.despues < 1) return 'Falta la foto de después.';
  return null;
}

// ── Estancias foráneas: viáticos diarios o semanales ─────────────────────────

const DIA_MS = 24 * 60 * 60 * 1000;

/** Días naturales incluidos (del 1 al 3 = 3 días). */
export function diasDeEstancia(desde: Date, hasta: Date): number {
  const a = Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate());
  const b = Date.UTC(hasta.getUTCFullYear(), hasta.getUTCMonth(), hasta.getUTCDate());
  if (b < a) return 0;
  return Math.round((b - a) / DIA_MS) + 1;
}

/** Periodos que se pagan: días, o semanas completas e iniciadas. */
export function periodosDeEstancia(desde: Date, hasta: Date, periodicidad: 'DIARIO' | 'SEMANAL'): number {
  const dias = diasDeEstancia(desde, hasta);
  return periodicidad === 'SEMANAL' ? Math.ceil(dias / 7) : dias;
}

export function montoPorPersona(desde: Date, hasta: Date, periodicidad: 'DIARIO' | 'SEMANAL', montoPorPeriodo: number): number {
  return Math.round(periodosDeEstancia(desde, hasta, periodicidad) * montoPorPeriodo * 100) / 100;
}

// ── Duraciones ────────────────────────────────────────────────────────────────

export function minutosEntre(a: Date, b: Date | null | undefined): number {
  if (!b) return 0;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 60000));
}

export function correoValido(c: string | null | undefined): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(c ?? '').trim());
}

export function contrasenaValida(c: string | null | undefined): string | null {
  const s = String(c ?? '');
  if (s.length < 10) return 'La contraseña lleva al menos 10 caracteres.';
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'La contraseña lleva letras y números.';
  return null;
}

/**
 * Tiempo límite para resolver un ticket según su prioridad (auditoría 19-12: los tickets no tenían SLA ni avisos).
 * Horas corridas desde que se levantó; se fijan aquí hasta que haya parámetro por cliente.
 */
export const HORAS_LIMITE_POR_PRIORIDAD: Record<'URGENTE' | 'ALTA' | 'NORMAL' | 'BAJA', number> = {
  URGENTE: 4,
  ALTA: 24,
  NORMAL: 48,
  BAJA: 120,
};

export function limiteDeTicket(t: { prioridad: string; createdAt: Date | string }): Date {
  const horas = HORAS_LIMITE_POR_PRIORIDAD[t.prioridad as keyof typeof HORAS_LIMITE_POR_PRIORIDAD] ?? HORAS_LIMITE_POR_PRIORIDAD.NORMAL;
  return new Date(new Date(t.createdAt).getTime() + horas * 3_600_000);
}

/** Un ticket va tarde si sigue abierto (sin resolver) después de su límite. */
export function ticketVencido(t: { prioridad: string; createdAt: Date | string; estado: string }, ahora = new Date()): boolean {
  return (ESTADOS_ABIERTOS as readonly string[]).includes(t.estado) && limiteDeTicket(t).getTime() < ahora.getTime();
}

/** Vence hoy (día de México) y todavía está a tiempo. */
export function ticketVenceHoy(t: { prioridad: string; createdAt: Date | string; estado: string }, ahora = new Date()): boolean {
  if (!(ESTADOS_ABIERTOS as readonly string[]).includes(t.estado)) return false;
  const limite = limiteDeTicket(t);
  return limite.getTime() >= ahora.getTime() && workDateKey(limite) === workDateKey(ahora);
}

/** Días hacia atrás que cuentan para el tiempo medio de cierre. */
export const DIAS_CIERRE_MEDIO = 90;

/** Tiempo medio, en minutos, desde que se levantó el ticket hasta que quedó resuelto; `null` si no hay ninguno. */
export function cierreMedioMin(tickets: ReadonlyArray<{ createdAt: Date; resueltoEn: Date | null }>): number | null {
  const tiempos = tickets.filter((t) => t.resueltoEn).map((t) => minutosEntre(t.createdAt, t.resueltoEn));
  return tiempos.length ? Math.round(tiempos.reduce((s, m) => s + m, 0) / tiempos.length) : null;
}

/** Lo que queda escrito cuando la salida la cierra el sistema y no la persona. */
export const NOTA_SALIDA_SOLA = 'Salida registrada sola al checar la salida de la jornada.';

export type UbicacionDeVisita = { estado: 'en_sitio' | 'lejos' | 'sin_referencia'; distanciaM: number | null };

/**
 * Qué dice el GPS de la entrada o la salida contra la dirección de la sucursal: `null` si el teléfono no mandó
 * ubicación, «sin referencia» si la sucursal no tiene sus coordenadas.
 */
export function ubicacionDeVisita(
  lat: unknown,
  lng: unknown,
  sucursal: { latitud: unknown; longitud: unknown } | null | undefined,
): UbicacionDeVisita | null {
  const punto = puntoReal(lat, lng);
  if (!punto) return null;
  const sitio = puntoReal(sucursal?.latitud, sucursal?.longitud);
  if (!sitio) return { estado: 'sin_referencia', distanciaM: null };
  const metros = distanciaM(sitio, punto);
  return { estado: metros <= RADIO_ACTIVIDAD_M ? 'en_sitio' : 'lejos', distanciaM: metros };
}
