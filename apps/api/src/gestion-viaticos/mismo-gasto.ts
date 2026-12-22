/**
 * ¿Dos papeles son del mismo gasto? (21-12-2026). El voucher de la terminal y la nota de la misma compra, la misma foto
 * enviada dos veces o el mismo ticket fotografiado otra vez no pueden sumar dos veces. Pero dos compras legítimas sí
 * pueden costar lo mismo (dos casetas), así que aquí hay tres respuestas y nunca se rechaza un papel:
 *
 * - `mismo`: no hay duda. El papel se guarda como respaldo del otro y no suma.
 * - `posible`: mismo importe, sin datos para saberlo. Se guarda, se pregunta y NO suma hasta que una persona diga que es
 *   otro gasto. Antes sumaba mientras se preguntaba, y un tercer papel igual llevó un viático de doble a triple (22-12-2026).
 * - `null`: son gastos distintos.
 *
 * Un papel que él solo ya cubre todo el anticipo y se repite al centavo se pregunta siempre, aunque la lectura diga otra
 * hora u otro día: la lectura se puede equivocar y nadie recibe dinero para la mitad de lo que gastó.
 *
 * El número impreso en el ticket (folio, comprobante, operación) es lo que mejor dice si es el mismo papel, también con otra
 * foto, otra fecha leída u otro viático (Adam, 22-12-2026: «que la ia guarde como el numero de serie del ticket para que no
 * los repitan»). Solo no basta: dos negocios pueden usar el mismo, así que se mira junto con negocio, importe y día.
 *
 * Funciones puras: ni Prisma ni IA. La IA solo dice qué clase de papel es (`documento`).
 */
import { diaMexico } from './gestion-viaticos.helpers.js';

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
  rfc?: string | null;
  documento?: string | null;
  hash?: string | null;
  respaldoDeId?: number | null;
  /** Una persona confirmó que es un gasto aparte de los que ya estaban. */
  gastoDistinto?: boolean | null;
  /** Quien gastó dijo que es otro gasto: suma, pero administración lo confirma al aprobar. */
  dichoDistinto?: boolean | null;
  /** El número o la fecha se leyeron sin seguridad: sirven para preguntar, nunca para decidir. */
  folioDudoso?: boolean | null;
  /** Está también en otro viático: no suma hasta que administración diga que es otro gasto. */
  enOtroViatico?: boolean | null;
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

/** El número impreso sin signos ni ceros a la izquierda. Sin una sola cifra no es el número de un ticket. */
const numeroDe = (v: unknown) => {
  const n = plano(v).replace(/^0+/, '');
  return /\d/.test(n) ? n : '';
};
/** Letras que en un ticket borroso son cifras: la O y el 0, la I y el 1. */
const COMO_CIFRA: Record<string, string> = { o: '0', q: '0', i: '1', l: '1', z: '2', s: '5', g: '6', b: '8' };
const enCifras = (n: string) => n.replace(/[oqilzsgb]/g, (l) => COMO_CIFRA[l]).replace(/^0+/, '');
/** Cifras que se confunden entre sí en papel térmico. */
const SE_CONFUNDEN = new Set(['17', '71', '38', '83', '56', '65', '08', '80', '06', '60', '68', '86', '49', '94', '39', '93', '89', '98']);
/** El mismo número con una sola cifra mal leída. */
function unaCifraDistinta(a: string, b: string): boolean {
  const [x, y] = [enCifras(a), enCifras(b)];
  if (x.length !== y.length || x.length < LARGO_CONFIABLE) return false;
  const otras = [...x].flatMap((c, i) => (c === y[i] ? [] : [c + y[i]]));
  return otras.length === 1 && SE_CONFUNDEN.has(otras[0]);
}
/** Un número largo puede leerse completo una vez y cortado la otra («2024-T15» y «2024»). */
const LARGO_PARA_CORTADO = 5;
/** Un número corto se repite solo: una fonda que empieza en 1 cada día. */
const LARGO_CONFIABLE = 4;
const mismaCifra = (a: string, b: string) =>
  !!a && !!b &&
  (a === b || (Math.min(a.length, b.length) >= LARGO_PARA_CORTADO && (a.startsWith(b) || b.startsWith(a) || a.endsWith(b) || b.endsWith(a))));

/** ¿El mismo negocio? `null` si a alguno le falta el dato. Basta el RFC o el nombre: la lectura puede fallar en uno. */
function mismoNegocio(a: Papel, b: Papel): boolean | null {
  const [ra, rb, ca, cb] = [plano(a.rfc), plano(b.rfc), plano(a.comercio), plano(b.comercio)];
  if (ra && ra === rb) return true;
  if (ca && cb && (ca === cb || (Math.min(ca.length, cb.length) >= LARGO_CONFIABLE && (ca.includes(cb) || cb.includes(ca))))) return true;
  return (ra && rb) || (ca && cb) ? false : null;
}

/** Lo que dice el número impreso. Con cualquier otro dato en contra se pregunta, no se decide: un dígito se lee mal. */
export function mismoNumero(a: Papel, b: Papel): Relacion {
  const [na, nb] = [numeroDe(a.folio), numeroDe(b.folio)];
  const exacto = mismaCifra(na, nb);
  if (!exacto && !(na && nb && mismaCifra(enCifras(na), enCifras(nb)))) return null;
  // Un número leído a medias, o que solo coincide si la O es un 0, pregunta: no decide.
  const seguro = exacto && !a.folioDudoso && !b.folioDudoso;
  const negocio = mismoNegocio(a, b);
  const importe = centavos(a.monto) > 0 && centavos(a.monto) === centavos(b.monto);
  const mismoDia = !!a.dia && a.dia === b.dia;
  const otroDia = !!a.dia && !!b.dia && !mismoDia;
  const [ma, mb] = [minutos(a.hora), minutos(b.hora)];
  const otraHora = mismoDia && ma != null && mb != null && Math.abs(ma - mb) > 1;
  const confiable = Math.min(na.length, nb.length) >= LARGO_CONFIABLE;
  if (importe && !otroDia && !otraHora && (negocio === true || (negocio === null && mismoDia))) return seguro ? 'mismo' : 'posible';
  if (negocio === true) return mismoDia || (importe && (!otroDia || confiable)) ? 'posible' : null;
  if (!importe) return null;
  return negocio === null ? (!otroDia || confiable ? 'posible' : null) : mismoDia && confiable ? 'posible' : null;
}

/** Dos papeles frente a frente, sin mirar a los demás del viático. */
export function compararPapeles(a: Papel, b: Papel): Relacion {
  if (a.hash && b.hash && a.hash === b.hash) return 'mismo';
  const numero = mismoNumero(a, b);
  const datos = porSusDatos(a, b);
  return numero === 'mismo' || datos === 'mismo' ? 'mismo' : (numero ?? datos);
}

/** Sin contar el número: importe, día, hora, negocio y clase de papel. */
function porSusDatos(a: Papel, b: Papel): Relacion {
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

  // Clases distintas: el voucher y la nota (o la factura) de una compra. El comercio no se compara: la terminal
  // suele imprimir la razón social y la nota, el nombre del negocio.
  if (ca && cb && ca !== cb) {
    if (separacion != null && separacion <= MINUTOS_PAREJA) return 'mismo';
    // Una factura no trae la hora de la compra; la nota o el voucher del mismo día, con una hora sin leer, tampoco la niega.
    if (mismoDia && (separacion == null || conFactura)) return 'mismo';
    return 'posible';
  }

  // Misma clase, o no se sabe cuál es: solo es el mismo papel si lo dice la hora exacta (o el número, en `mismoNumero`).
  if (separacion != null) {
    const foliosDistintos = !!fa && !!fb && fa !== fb;
    if (separacion <= 1 && comercioIgual && !foliosDistintos) return 'mismo';
    // Dos papeles de la misma clase con horas distintas son dos compras; sin saber la clase, solo si es el mismo negocio.
    if (separacion > 1 && ((ca && ca === cb) || comercioIgual)) return null;
  }
  return 'posible';
}

/**
 * ¿El mismo ticket metido en otro viático? Más estricto que dentro de uno: dos personas sí comen lo mismo el mismo día. Tiene
 * que decirlo el archivo, el número, o el mismo negocio con el mismo importe en el mismo minuto.
 */
export function mismoTicketEnOtro(a: Papel, b: Papel): boolean {
  if (a.hash && b.hash && a.hash === b.hash) return true;
  if (mismoNumero(a, b)) return true;
  const [na, nb] = [numeroDe(a.folio), numeroDe(b.folio)];
  // Dos números distintos son dos tickets, salvo que uno se haya leído mal.
  if (na && nb && !a.folioDudoso && !b.folioDudoso && !unaCifraDistinta(na, nb)) return false;
  const [ma, mb] = [minutos(a.hora), minutos(b.hora)];
  return (
    centavos(a.monto) > 0 && centavos(a.monto) === centavos(b.monto) && !!a.dia && a.dia === b.dia &&
    ma != null && mb != null && Math.abs(ma - mb) <= 1 && mismoNegocio(a, b) === true
  );
}

/** Lo mismo, sabiendo cuánto se entregó: el papel que solo ya cubre el anticipo, repetido, nunca se da por otro gasto. */
function relacionEn(a: Papel, b: Papel, entregado: unknown): Relacion {
  const r = compararPapeles(a, b);
  if (r !== null) return r;
  const c = centavos(a.monto);
  const tope = centavos(entregado);
  return tope > 0 && c >= tope && c === centavos(b.monto) ? 'posible' : null;
}

export type Pareja = { ticketId: number; relacion: Exclude<Relacion, null> };

const vivo = (p: Papel) => !ESTADOS_QUE_NO_SUMAN.has(String(p.estado || '').toUpperCase());

/**
 * A qué gasto del viático pertenece un papel nuevo. Un gasto tiene a lo más un papel de cada clase: si ya tiene su
 * voucher y su nota, otro voucher del mismo importe es otra compra (o, a lo más, una pregunta).
 */
export function parejaDe(nuevo: Papel, otros: readonly Papel[], entregado: unknown = 0): Pareja | null {
  let posible: Pareja | null = null;
  for (const principal of otros) {
    if (principal.id === nuevo.id || !vivo(principal)) continue;
    // Ya se dijo que el más reciente de los dos es un gasto aparte.
    const reciente = principal.id > nuevo.id ? principal : nuevo;
    if (reciente.gastoDistinto) continue;
    const grupo = [principal, ...otros.filter((o) => o.respaldoDeId === principal.id && String(o.estado).toUpperCase() === 'RESPALDO')];
    const relaciones = grupo.map((g) => ({ g, r: relacionEn(nuevo, g, entregado) }));
    // El mismo archivo o el mismo papel otra vez.
    const repetido = relaciones.some(({ g, r }) => r === 'mismo' && (!clase(nuevo) || !clase(g) || clase(g) === clase(nuevo)));
    if (repetido) return { ticketId: principal.id, relacion: 'mismo' };
    const lleno = grupo.some((g) => clase(g) && clase(g) === clase(nuevo));
    if (!lleno && relaciones.some(({ r }) => r === 'mismo')) return { ticketId: principal.id, relacion: 'mismo' };
    // Si alguno del grupo lo descarta (otra hora, otro día), no se pregunta; salvo que traiga el mismo número.
    if (!posible && (!relaciones.some(({ r }) => r === null) || grupo.some((g) => mismoNumero(nuevo, g))) && relaciones.some(({ r }) => r === 'posible')) {
      posible = { ticketId: principal.id, relacion: 'posible' };
    }
  }
  return posible;
}

/**
 * Las parejas que hay que preguntar entre los tickets ya guardados: cada ticket con uno anterior del que podría ser
 * el mismo gasto. Sirve también para los viáticos de antes de este cambio, que no traen la clase del papel.
 */
export function parejasPorPreguntar(papeles: readonly Papel[], entregado: unknown = 0): Map<number, number> {
  const salida = new Map<number, number>();
  const orden = [...papeles].sort((a, b) => a.id - b.id);
  orden.forEach((p, i) => {
    if (!vivo(p)) return;
    const antes = new Set(orden.slice(0, i).map((o) => o.id));
    const previos = orden.filter((o) => antes.has(o.id) || (o.respaldoDeId != null && antes.has(o.respaldoDeId)));
    const pareja = parejaDe(p, previos, entregado);
    if (pareja) salida.set(p.id, pareja.ticketId);
  });
  return salida;
}

/**
 * Los tickets en revisión que todavía no suman, cada uno con el que sí suma y del que podría ser otro papel. Se calcula al
 * leer, así que corrige también los viáticos que ya estaban duplicados, sin tocar sus datos. Primero cuentan los que
 * administración ya aprobó; entre los pendientes, el más antiguo. El que ya está en otro viático sale con 0: el otro no es
 * de aquí.
 */
export function repetidosSinConfirmar(papeles: readonly Papel[], entregado: unknown = 0): Map<number, number> {
  const pendiente = (p: Papel) => String(p.estado || '').toUpperCase() === 'PENDIENTE';
  const todos = papeles.map((p) => (p.dichoDistinto ? { ...p, gastoDistinto: true } : p));
  const orden = todos.filter(vivo).sort((a, b) => Number(pendiente(a)) - Number(pendiente(b)) || a.id - b.id);
  const suman = new Set<number>();
  const salida = new Map<number, number>();
  for (const p of orden) {
    if (p.enOtroViatico && pendiente(p)) {
      salida.set(p.id, 0);
      continue;
    }
    const conQue = todos.filter((o) => suman.has(o.id) || (o.respaldoDeId != null && suman.has(o.respaldoDeId)));
    const pareja = pendiente(p) ? parejaDe(p, conQue, entregado) : null;
    if (pareja) salida.set(p.id, pareja.ticketId);
    else suman.add(p.id);
  }
  return salida;
}

/** Lo que se lee de un ticket para saber si es otro papel de un gasto que ya está. */
export const CAMPOS_PAPEL = {
  id: true, estado: true, monto: true, fechaHora: true, createdAt: true, horaTicket: true, folioTicket: true, notas: true,
  estacionComercio: true, rfcEmisor: true, documento: true, archivoHash: true, respaldoDeId: true, gastoDistinto: true,
} as const;

export type FilaPapel = {
  id: number; estado: string; monto: unknown; fechaHora: Date | string; createdAt?: Date | string | null;
  horaTicket?: string | null; folioTicket?: string | null; estacionComercio?: string | null; rfcEmisor?: string | null; documento?: string | null;
  archivoHash?: string | null; respaldoDeId?: number | null; gastoDistinto?: boolean | null; notas?: string | null;
};

/** `repetidosSinConfirmar` con las filas de la base. Las que no traen `id` no se comparan. */
export function repetidosDeFilas(filas: ReadonlyArray<Partial<FilaPapel>> | null | undefined, entregado: unknown): Map<number, number> {
  return repetidosSinConfirmar((filas ?? []).filter((f): f is FilaPapel => f.id != null && f.estado != null).map(papelDe), entregado);
}

/** La duda que queda en el ticket cuando quien gastó dice que no es el mismo gasto. */
export const DICE_OTRO_GASTO = 'Quien gastó dice que es otro gasto.';

/** Así empieza la duda de los datos que la IA leyó sin seguridad. Se guarda en `notas`, como las demás: sin migración. */
export const LEIDO_SIN_SEGURIDAD = 'No se lee con seguridad:';
const NOMBRE_DATO = { folio: 'el número del ticket', fecha: 'la fecha', comercio: 'el negocio' } as const;
/** «No se lee con seguridad: el número del ticket y la fecha.» El total tiene su propia duda, con sus importes. */
export function dudaDeLectura(dudosos: readonly string[] | null | undefined): string | null {
  const datos = (['folio', 'fecha', 'comercio'] as const).filter((d) => dudosos?.includes(d)).map((d) => NOMBRE_DATO[d]);
  if (!datos.length) return null;
  return `${LEIDO_SIN_SEGURIDAD} ${datos.length > 1 ? `${datos.slice(0, -1).join(', ')} y ${datos[datos.length - 1]}` : datos[0]}.`;
}
const leidoSinSeguridad = (notas: string | null | undefined, dato: keyof typeof NOMBRE_DATO) => {
  const desde = notas?.indexOf(LEIDO_SIN_SEGURIDAD) ?? -1;
  return desde >= 0 && notas!.slice(desde).split('.')[0].includes(NOMBRE_DATO[dato]);
};

/** Así empieza la duda de un ticket que ya está en otro viático. Se guarda en `notas`, como las demás: sin migración. */
export const EN_OTRO_VIATICO = 'Este ticket ya está en otro viático';

/** Sin fecha leída, el ticket se guarda con la hora de subida: esa no es la fecha del gasto y no sirve para comparar. */
export function papelDe(t: FilaPapel): Papel {
  const cuando = new Date(t.fechaHora);
  const esLaDeSubida = !t.horaTicket && !!t.createdAt && Math.abs(new Date(t.createdAt).getTime() - cuando.getTime()) < 5 * 60_000;
  return {
    id: t.id, estado: t.estado, monto: t.monto, dia: esLaDeSubida || Number.isNaN(cuando.getTime()) || leidoSinSeguridad(t.notas, 'fecha') ? null : diaMexico(cuando), hora: t.horaTicket ?? null,
    folio: t.folioTicket, comercio: t.estacionComercio, rfc: t.rfcEmisor, documento: t.documento, hash: t.archivoHash,
    respaldoDeId: t.respaldoDeId, gastoDistinto: t.gastoDistinto, folioDudoso: leidoSinSeguridad(t.notas, 'folio'),
    dichoDistinto: !!t.notas?.startsWith('Revisar: ') && t.notas.includes(DICE_OTRO_GASTO),
    enOtroViatico: !t.gastoDistinto && !!t.notas?.startsWith('Revisar: ') && t.notas.includes(EN_OTRO_VIATICO),
  };
}
