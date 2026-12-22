/**
 * ¿Dos papeles son del mismo gasto? (21-12-2026). El voucher de la terminal y la nota de la misma compra, la misma foto
 * enviada dos veces o el mismo ticket fotografiado otra vez no pueden sumar dos veces. Pero dos compras legítimas sí
 * pueden costar lo mismo (dos casetas), así que aquí hay tres respuestas y nunca se rechaza un papel:
 *
 * - `mismo`: no hay duda. El papel se guarda como respaldo del otro y no suma.
 * - `posible`: mismo importe, sin datos para saberlo. Suma, y se pregunta antes de aprobar los dos.
 * - `null`: son gastos distintos.
 *
 * Funciones puras: ni Prisma ni IA. La IA solo dice qué clase de papel es (`documento`).
 */
export const DOCUMENTOS_TICKET = ['PAGO', 'NOTA', 'FACTURA', 'OTRO'] as const;
/** PAGO: voucher de la terminal o transferencia al negocio. NOTA: ticket del negocio. FACTURA: CFDI. */
export type DocumentoTicket = (typeof DOCUMENTOS_TICKET)[number];

/** Estados que no suman: rechazado, papel de respaldo de otro ticket y retirado por quien lo subió. */
export const ESTADOS_QUE_NO_SUMAN: ReadonlySet<string> = new Set(['RECHAZADO', 'RESPALDO', 'RETIRADO']);

export type Papel = {
  id: number;
  estado: string;
  monto: unknown;
  /** Día del ticket en México (AAAA-MM-DD); null si no se leyó. */
  dia: string | null;
  /** HH:MM impresa; null si no se leyó. */
  hora: string | null;
  folio?: string | null;
  comercio?: string | null;
  documento?: string | null;
  hash?: string | null;
  respaldoDeId?: number | null;
  /** Una persona confirmó que es un gasto aparte de los que ya estaban. */
  gastoDistinto?: boolean | null;
};

const centavos = (v: unknown) => {
  const n = v && typeof v === 'object' && 'toNumber' in (v as object) ? (v as { toNumber: () => number }).toNumber() : Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const plano = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const minutos = (h: string | null | undefined) => {
  const m = h && /^(\d{1,2}):(\d{2})/.exec(h);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const clase = (p: Papel): DocumentoTicket | null =>
  p.documento === 'PAGO' || p.documento === 'NOTA' || p.documento === 'FACTURA' ? p.documento : null;
const diasEntre = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/** Una factura se puede pedir días después de la compra. */
const DIAS_FACTURA = 35;
/** El voucher y la nota salen casi juntos; con más de esto, mejor preguntar. */
const MINUTOS_PAREJA = 60;

export type Relacion = 'mismo' | 'posible' | null;

/** Dos papeles frente a frente, sin mirar a los demás del viático. */
export function compararPapeles(a: Papel, b: Papel): Relacion {
  if (a.hash && b.hash && a.hash === b.hash) return 'mismo';
  const c = centavos(a.monto);
  if (c <= 0 || c !== centavos(b.monto)) return null;

  const ca = clase(a);
  const cb = clase(b);
  const conFactura = ca === 'FACTURA' || cb === 'FACTURA';
  if (a.dia && b.dia && diasEntre(a.dia, b.dia) > (conFactura ? DIAS_FACTURA : 0)) return null;
  const mismoDia = !!a.dia && a.dia === b.dia;
  const ma = minutos(a.hora);
  const mb = minutos(b.hora);
  const separacion = mismoDia && ma != null && mb != null ? Math.abs(ma - mb) : null;

  const fa = plano(a.folio);
  const fb = plano(b.folio);
  const comercioIgual = !!plano(a.comercio) && plano(a.comercio) === plano(b.comercio);
  const comercioDistinto = !!plano(a.comercio) && !!plano(b.comercio) && !comercioIgual;

  // Clases distintas: el voucher y la nota (o la factura) de una compra. El comercio no se compara: la terminal
  // suele imprimir la razón social y la nota, el nombre del negocio.
  if (ca && cb && ca !== cb) {
    if (separacion != null && separacion <= MINUTOS_PAREJA) return 'mismo';
    // Una factura no trae la hora de la compra; la nota o el voucher del mismo día, con una hora sin leer, tampoco la niega.
    if (mismoDia && (separacion == null || conFactura)) return 'mismo';
    return 'posible';
  }

  // Misma clase, o no se sabe cuál es: solo es el mismo papel si lo dice el folio o la hora exacta.
  if (fa && fa === fb && !comercioDistinto) return 'mismo';
  if (separacion != null) {
    const foliosDistintos = !!fa && !!fb && fa !== fb;
    if (separacion <= 1 && comercioIgual && !foliosDistintos) return 'mismo';
    // Dos papeles de la misma clase con horas distintas son dos compras; sin saber la clase, solo si es el mismo negocio.
    if (separacion > 1 && ((ca && ca === cb) || comercioIgual)) return null;
  }
  return 'posible';
}

export type Pareja = { ticketId: number; relacion: Exclude<Relacion, null> };

const vivo = (p: Papel) => !ESTADOS_QUE_NO_SUMAN.has(String(p.estado || '').toUpperCase());

/**
 * A qué gasto del viático pertenece un papel nuevo. Un gasto tiene a lo más un papel de cada clase: si ya tiene su
 * voucher y su nota, otro voucher del mismo importe es otra compra (o, a lo más, una pregunta).
 */
export function parejaDe(nuevo: Papel, otros: readonly Papel[]): Pareja | null {
  let posible: Pareja | null = null;
  for (const principal of otros) {
    if (principal.id === nuevo.id || !vivo(principal)) continue;
    // Ya se dijo que el más reciente de los dos es un gasto aparte.
    const reciente = principal.id > nuevo.id ? principal : nuevo;
    if (reciente.gastoDistinto) continue;
    const grupo = [principal, ...otros.filter((o) => o.respaldoDeId === principal.id && String(o.estado).toUpperCase() === 'RESPALDO')];
    const relaciones = grupo.map((g) => ({ g, r: compararPapeles(nuevo, g) }));
    // El mismo archivo o el mismo papel otra vez.
    const repetido = relaciones.some(({ g, r }) => r === 'mismo' && (!clase(nuevo) || !clase(g) || clase(g) === clase(nuevo)));
    if (repetido) return { ticketId: principal.id, relacion: 'mismo' };
    const lleno = grupo.some((g) => clase(g) && clase(g) === clase(nuevo));
    if (!lleno && relaciones.some(({ r }) => r === 'mismo')) return { ticketId: principal.id, relacion: 'mismo' };
    // Si alguno del grupo lo descarta (otra hora, otro día), no se pregunta.
    if (!posible && !relaciones.some(({ r }) => r === null) && relaciones.some(({ r }) => r === 'posible')) {
      posible = { ticketId: principal.id, relacion: 'posible' };
    }
  }
  return posible;
}

/**
 * Las parejas que hay que preguntar entre los tickets ya guardados: cada ticket con uno anterior del que podría ser
 * el mismo gasto. Sirve también para los viáticos de antes de este cambio, que no traen la clase del papel.
 */
export function parejasPorPreguntar(papeles: readonly Papel[]): Map<number, number> {
  const salida = new Map<number, number>();
  const orden = [...papeles].sort((a, b) => a.id - b.id);
  orden.forEach((p, i) => {
    if (!vivo(p)) return;
    const antes = new Set(orden.slice(0, i).map((o) => o.id));
    const previos = orden.filter((o) => antes.has(o.id) || (o.respaldoDeId != null && antes.has(o.respaldoDeId)));
    const pareja = parejaDe(p, previos);
    if (pareja) salida.set(p.id, pareja.ticketId);
  });
  return salida;
}
