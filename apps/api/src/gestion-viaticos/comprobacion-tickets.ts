/**
 * Comprobar un viático ticket por ticket (Adam, 18-12-2026: «que la IA interprete los tickets y haga el match de lo que
 * aparece en el ticket versus lo que pidieron y les diga te falta tanto por comprobar… hasta que acaben… y cuando ya
 * quede, les diga que has comprobado todos tus gastos, gracias»).
 *
 * Todo aquí es código, sin IA: la IA solo lee la foto (`LecturaVehiculoService.leerTicket`). Un ticket dudoso no se
 * rechaza: se sube igual, con sus dudas en `notas`, y la gestora lo revisa a mano.
 */
import type { TicketLeido } from '../costos/vehiculos/lectura-ia.js';
import { dudaDeLectura, EN_OTRO_VIATICO, ESTADOS_QUE_NO_SUMAN } from './mismo-gasto.js';

const num = (v: unknown): number => {
  if (v && typeof v === 'object' && 'toNumber' in (v as object)) return (v as { toNumber: () => number }).toNumber();
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const centavos = (v: unknown) => Math.round(num(v) * 100);
export const pesos = (n: number) =>
  `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type AvanceComprobacion = {
  /** Lo entregado: el monto aprobado o, si nadie lo recortó, el solicitado. */
  entregado: number;
  /** Suma de los tickets subidos que no fueron rechazados. */
  comprobado: number;
  /** Parte de lo comprobado que la gestora ya aprobó. */
  aprobado: number;
  /** Tickets que esperan revisión de la gestora. */
  enRevision: number;
  falta: number;
  /** Lo gastado de más (lo comprobado pasa de lo entregado). */
  excedente: number;
  tickets: number;
  /** Tickets por el mismo importe que otro que no suman hasta que una persona diga si son otro gasto. */
  sinConfirmar: number;
  completo: boolean;
  /** 0 a 100, para la barra. */
  porcentaje: number;
  /** La frase que se le enseña a quien comprueba. */
  mensaje: string;
};

/**
 * Cuánto lleva y cuánto le falta. No cuentan los rechazados (hay que subir otro en su lugar), los retirados ni los
 * papeles de respaldo de otro ticket. `repetidos` (`repetidosSinConfirmar`): los tickets que podrían ser el mismo gasto
 * que otro; no suman hasta que alguien lo confirme, y se dice cuántos son.
 */
export function avanceComprobacion(
  entregadoRaw: unknown,
  tickets: ReadonlyArray<{ id?: number; estado: string; monto: unknown }>,
  repetidos: ReadonlyMap<number, number> = new Map(),
  /** Quien lee es quien gastó. A quien revisa no se le dice «gastaste». */
  esDeQuienGasto = true,
): AvanceComprobacion {
  const entregadoC = Math.max(0, centavos(entregadoRaw));
  let comprobadoC = 0;
  let aprobadoC = 0;
  let enRevision = 0;
  let cuantos = 0;
  let sinConfirmar = 0;
  for (const t of tickets) {
    const estado = String(t.estado || '').toUpperCase();
    if (ESTADOS_QUE_NO_SUMAN.has(estado)) continue;
    const c = centavos(t.monto);
    if (c <= 0) continue;
    if (t.id != null && repetidos.has(t.id)) {
      sinConfirmar++;
      continue;
    }
    cuantos++;
    comprobadoC += c;
    if (estado === 'PENDIENTE') enRevision++;
    else aprobadoC += c;
  }
  const faltaC = Math.max(0, entregadoC - comprobadoC);
  const excedenteC = Math.max(0, comprobadoC - entregadoC);
  const completo = entregadoC > 0 && faltaC === 0;
  const entregado = entregadoC / 100;
  const comprobado = comprobadoC / 100;
  const falta = faltaC / 100;
  const excedente = excedenteC / 100;
  let mensaje: string;
  if (entregadoC <= 0) mensaje = 'Este viático no tiene monto entregado que comprobar.';
  else if (!esDeQuienGasto && !cuantos) mensaje = `Todavía no hay tickets: faltan ${pesos(falta)} por comprobar.`;
  else if (!esDeQuienGasto && !completo) mensaje = `Van ${pesos(comprobado)} de ${pesos(entregado)}: faltan ${pesos(falta)} por comprobar.`;
  else if (!esDeQuienGasto && excedenteC > 0)
    mensaje = `Los tickets suman ${pesos(comprobado)}, ${pesos(excedente)} más que lo entregado.`;
  else if (!esDeQuienGasto) mensaje = 'Los tickets ya cubren lo entregado.';
  else if (!cuantos) mensaje = `Te faltan ${pesos(falta)} por comprobar. Sube la foto de cada ticket.`;
  else if (!completo) mensaje = `Llevas ${pesos(comprobado)} de ${pesos(entregado)}. Te faltan ${pesos(falta)} por comprobar.`;
  else if (excedenteC > 0)
    mensaje = `Ya comprobaste todos tus gastos, gracias. Gastaste ${pesos(excedente)} de más: administración lo revisa.`;
  else mensaje = 'Ya comprobaste todos tus gastos, gracias.';
  if (entregadoC > 0 && sinConfirmar > 0) {
    mensaje += sinConfirmar === 1
      ? ' Hay otro ticket que parece repetido y no se suma hasta confirmar si es otro gasto.'
      : ` Hay otros ${sinConfirmar} tickets que parecen repetidos y no se suman hasta confirmar si son otros gastos.`;
  }
  return {
    entregado,
    comprobado,
    aprobado: aprobadoC / 100,
    enRevision,
    falta,
    excedente,
    tickets: cuantos,
    sinConfirmar,
    completo,
    porcentaje: entregadoC > 0 ? Math.min(100, Math.round((comprobadoC / entregadoC) * 100)) : 0,
    mensaje,
  };
}

/** Qué tipos de ticket caben en cada categoría de viático. OTRO cabe en todas. */
const TIPOS_POR_CATEGORIA: Record<string, readonly string[]> = {
  COMBUSTIBLE: ['GASOLINA'],
  CASETA: ['CASETA'],
  HOSPEDAJE: ['HOSPEDAJE', 'COMIDA'],
  ALIMENTACION: ['COMIDA'],
  TRANSPORTE: ['GASOLINA', 'CASETA', 'ESTACIONAMIENTO'],
};
const NOMBRE_TIPO: Record<string, string> = {
  GASOLINA: 'gasolina',
  CASETA: 'caseta',
  COMIDA: 'comida',
  HOSPEDAJE: 'hotel',
  ESTACIONAMIENTO: 'estacionamiento',
};
const NOMBRE_CATEGORIA: Record<string, string> = {
  COMBUSTIBLE: 'gasolina',
  CASETA: 'casetas',
  HOSPEDAJE: 'hospedaje',
  ALIMENTACION: 'comida',
  TRANSPORTE: 'transporte',
};

const plano = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Día AAAA-MM-DD de un instante en México. */
const diaMx = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(d);
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/**
 * Un 06/10 puede ser 6 de octubre o 10 de junio. Si la fecha leída cae fuera del viático (de una semana antes de
 * pedirlo a hoy) y al voltear día y mes cae dentro, se voltea. Código, no tokens: la IA ya leyó los números.
 */
export function corregirDiaMes(fecha: string | null, fechaSolicitud: Date | string, hoy = diaMx(new Date())): string | null {
  const m = fecha && /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return fecha;
  const [, a, mes, dia] = m;
  if (Number(dia) > 12 || mes === dia) return fecha;
  const pedido = diaMx(new Date(fechaSolicitud));
  const dentro = (f: string) => diasEntre(f, hoy) <= 0 && diasEntre(pedido, f) <= 7;
  const volteada = `${a}-${dia}-${mes}`;
  return !dentro(fecha) && dentro(volteada) ? volteada : fecha;
}

/**
 * Las dudas de un ticket contra su viático. Ninguna rechaza: el ticket se guarda y va a revisión de la gestora.
 * `leido` es nulo si la IA no estaba disponible (se confía en lo capturado).
 */
export function dudasDelTicket(args: {
  leido: TicketLeido | null;
  monto: number;
  /** El monto lo escribió la persona (no salió de la lectura). */
  montoCapturado: boolean;
  tipo: string;
  /** El tipo que la IA leyó en el ticket (GASOLINA, CASETA, COMIDA…), normalizado; null si no hubo lectura. */
  tipoLeido?: string | null;
  fechaTicket: string | null;
  viatico: { categoria?: string | null; foraneo?: boolean | null; fechaSolicitud: Date | string };
  otros: ReadonlyArray<{ monto: unknown; fechaHora: Date | string; estacionComercio?: string | null; folioTicket?: string | null; estado: string }>;
  hoy?: string;
}): string[] {
  const { leido, monto, viatico } = args;
  const dudas: string[] = [];
  if (leido) {
    if (!leido.esTicket) dudas.push('La foto no parece un ticket de compra.');
    else if (leido.importe == null) dudas.push('No se pudo leer el total en la foto.');
    else if (args.montoCapturado && Math.abs(leido.importe - monto) > 0.5)
      dudas.push(`Se capturó ${pesos(monto)} y el ticket dice ${pesos(leido.importe)}.`);
    else if (leido.motivoRevision && leido.esTicket) dudas.push(leido.motivoRevision);
    const sinSeguridad = leido.esTicket ? dudaDeLectura(leido.dudosos) : null;
    if (sinSeguridad) dudas.push(sinSeguridad);
  }
  // Fecha: desde una semana antes de pedirlo (se pide a veces ya en camino) hasta hoy.
  const hoy = args.hoy ?? diaMx(new Date());
  if (args.fechaTicket && /^\d{4}-\d{2}-\d{2}$/.test(args.fechaTicket)) {
    const pedido = diaMx(new Date(viatico.fechaSolicitud));
    if (diasEntre(args.fechaTicket, hoy) > 0) dudas.push(`La fecha del ticket (${args.fechaTicket}) es posterior a hoy.`);
    else if (diasEntre(pedido, args.fechaTicket) > 7)
      dudas.push(`La fecha del ticket (${args.fechaTicket}) es anterior al viático (${pedido}).`);
  } else if (leido?.esTicket) {
    dudas.push('No se leyó la fecha del ticket.');
  }
  // Adam, 18-12-2026: «si el viático dice gasolina, que el ticket tenga que ver con gasolina». Manda lo que la IA leyó
  // en el ticket; lo que la persona eligió solo cuenta si la lectura no dijo nada.
  const categoria = String(viatico.categoria ?? '').toUpperCase();
  const admitidos = TIPOS_POR_CATEGORIA[categoria];
  const leidoTipo = args.tipoLeido && args.tipoLeido !== 'OTRO' ? args.tipoLeido : null;
  const real = leidoTipo ?? args.tipo;
  if (admitidos && real !== 'OTRO' && !admitidos.includes(real)) {
    dudas.push(`Es un ticket de ${NOMBRE_TIPO[real] ?? real.toLowerCase()} y el viático es de ${NOMBRE_CATEGORIA[categoria] ?? categoria.toLowerCase()}.`);
  } else if (admitidos && leido?.esTicket && !leidoTipo && args.tipoLeido === 'OTRO') {
    dudas.push(`El ticket no parece de ${NOMBRE_CATEGORIA[categoria] ?? categoria.toLowerCase()}.`);
  }
  if (leidoTipo && args.tipo !== 'OTRO' && args.tipo !== leidoTipo) {
    dudas.push(`Se marcó como ${NOMBRE_TIPO[args.tipo] ?? args.tipo.toLowerCase()} y el ticket parece de ${NOMBRE_TIPO[leidoTipo] ?? leidoTipo.toLowerCase()}.`);
  }
  if ((args.tipo === 'HOSPEDAJE' || args.tipo === 'CASETA') && viatico.foraneo === false) {
    dudas.push(`${args.tipo === 'HOSPEDAJE' ? 'Hotel' : 'Caseta'} en un viático que no es foráneo.`);
  }
  const folio = plano(leido?.folio);
  const comercio = plano(leido?.comercio);
  const repetido = args.otros.some((o) => {
    if (ESTADOS_QUE_NO_SUMAN.has(String(o.estado).toUpperCase())) return false;
    if (folio && plano(o.folioTicket) === folio && (!comercio || plano(o.estacionComercio) === comercio)) return true;
    return (
      centavos(o.monto) === Math.round(monto * 100) &&
      !!args.fechaTicket &&
      diaMx(new Date(o.fechaHora)) === args.fechaTicket &&
      !!comercio &&
      plano(o.estacionComercio) === comercio
    );
  });
  if (repetido) dudas.push('Parece repetido: ya hay un ticket igual en este viático.');
  return dudas;
}

const PREFIJO = 'Revisar: ';

/** Las dudas van al principio de `notas` (sin migración), y la nota de quien sube después. Máximo 400. */
export function notasConDudas(dudas: readonly string[], nota?: string | null): string | null {
  const partes = [dudas.length ? PREFIJO + dudas.join(' ') : '', (nota ?? '').trim()].filter(Boolean);
  return partes.length ? partes.join(' · ').slice(0, 400) : null;
}

/** Lee de regreso las dudas guardadas en `notas`. */
export function dudasDeNotas(notas: string | null | undefined): string[] {
  if (!notas || !notas.startsWith(PREFIJO)) return [];
  const texto = notas.slice(PREFIJO.length).split(' · ')[0];
  return texto
    .split(/(?<=\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Las mismas notas, con la duda de que ya está en otro viático puesta al día (o sin ella). */
export function notasConRepetido(notas: string | null | undefined, repetido: string | null): string | null {
  const previas = dudasDeNotas(notas);
  const nota = previas.length ? (notas ?? '').split(' · ').slice(1).join(' · ') : notas;
  const otras = previas.filter((d) => !d.startsWith(EN_OTRO_VIATICO));
  return notasConDudas(repetido ? [repetido, ...otras] : otras, nota);
}

/** Fecha y hora del ticket como instante (hora de México, −06:00). Nulo si no se leyó la fecha. */
export function instanteDelTicket(fecha: string | null, hora: string | null): Date | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const h = hora && /^\d{1,2}:\d{2}$/.test(hora) ? hora.padStart(5, '0') : '12:00';
  const d = new Date(`${fecha}T${h}:00-06:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}
