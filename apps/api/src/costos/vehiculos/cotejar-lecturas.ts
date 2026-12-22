/**
 * Dos lecturas del mismo ticket, frente a frente (Adam, 22-12-2026: «que en serio lo lea muy bien»).
 *
 * La IA no avisa cuando lee mal un dígito: un 7 deslavado sale como 1 con toda seguridad. Por eso la foto se lee dos veces,
 * cada una preparada distinto (recortada en gris y entera a color), y aquí se comparan. Lo que coincide se da por leído; lo
 * que no, se guarda marcado como dudoso para que una persona lo compare con la foto. Nunca se adivina cuál de las dos acertó.
 *
 * Funciones puras: ni red ni base de datos.
 */
import { TOTAL_DUDOSO, type DatoDudoso, type TicketLeido } from './lectura-ia.js';

const pesos = (n: number) => `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const letras = (v: string | null | undefined) =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const junto = (v: string | null | undefined) => letras(v).replace(/[^a-z0-9]/g, '');
const numero = (v: string | null | undefined) => junto(v).replace(/^0+/, '');
const minutos = (h: string) => Number(h.split(':')[0]) * 60 + Number(h.split(':')[1]);

const NIVEL = { alta: 2, media: 1, baja: 0 } as const;
const puntos = (t: TicketLeido) => (t.esTicket ? 100 : 0) + (t.importe != null ? 10 : 0) + NIVEL[t.confianza];

/** El mismo negocio escrito distinto: «Fonda Ana» y «FONDA ANA SA DE CV», o con una letra mal leída. */
function mismoNombre(a: string, b: string): boolean {
  const [ja, jb] = [junto(a), junto(b)];
  if (!ja || !jb || ja.includes(jb) || jb.includes(ja)) return true;
  const palabras = new Set(letras(a).split(/[^a-z0-9]+/).filter((p) => p.length >= 4));
  return letras(b).split(/[^a-z0-9]+/).some((p) => palabras.has(p));
}

export function cotejarLecturas(a: TicketLeido, b: TicketLeido): TicketLeido {
  const [base, otra] = puntos(b) > puntos(a) ? [b, a] : [a, b];
  if (!base.esTicket) return base;
  const dudosos = new Set<DatoDudoso>();
  /** La IA misma dijo, las dos veces, que ese dato no se ve bien. */
  const niegan = (d: DatoDudoso) => !!base.dudosos?.includes(d) && !!otra.dudosos?.includes(d);

  let motivo: string | null = null;
  if (!otra.esTicket) motivo = 'Una de dos lecturas dice que la foto no es un ticket de compra.';
  if (base.importe != null) {
    if (otra.importe == null) {
      if (base.confianza !== 'alta') motivo ??= 'El total no se lee con seguridad: solo salió en una de dos lecturas.';
    } else if (Math.abs(base.importe - otra.importe) > 0.01) {
      // Un total que otra cifra del ticket confirma le gana a uno que ni la otra lectura sostiene.
      if (!(base.confianza === 'alta' && otra.confianza === 'baja')) {
        motivo ??= `El total no se lee con seguridad: puede ser ${pesos(base.importe)} o ${pesos(otra.importe)}.`;
      }
    } else if (niegan('total')) motivo ??= TOTAL_DUDOSO;
  }
  // Si las dos coinciden, la duda que solo una declaró sobre el total se quita.
  const coincide = base.importe != null && otra.importe != null && Math.abs(base.importe - otra.importe) <= 0.01;
  const propio = coincide && base.motivoRevision === TOTAL_DUDOSO ? null : base.motivoRevision;
  if (motivo) dudosos.add('total');

  let folio = base.folio ?? otra.folio;
  const [na, nb] = [numero(base.folio), numero(otra.folio)];
  if (folio && (na !== nb || niegan('folio'))) {
    dudosos.add('folio');
    // Una lo leyó cortado: se guarda el más completo.
    if (na && nb.length > na.length && nb.includes(na)) folio = otra.folio;
  }

  const fecha = base.fecha ?? otra.fecha;
  if (fecha && (base.fecha !== otra.fecha || niegan('fecha'))) dudosos.add('fecha');

  const comercio = base.comercio ?? otra.comercio;
  if (comercio && ((base.comercio && otra.comercio && !mismoNombre(base.comercio, otra.comercio)) || niegan('comercio'))) dudosos.add('comercio');

  // La hora y el RFC solo sirven para reconocer un ticket repetido: si no coinciden, es como si no se hubieran leído.
  const hora = base.hora && otra.hora && Math.abs(minutos(base.hora) - minutos(otra.hora)) > 1 ? null : (base.hora ?? otra.hora);
  const rfc = base.rfc && otra.rfc && base.rfc !== otra.rfc ? null : (base.rfc ?? otra.rfc);

  const motivoRevision = motivo ?? propio;
  return {
    ...base,
    folio, fecha, comercio, hora, rfc,
    iva: base.iva ?? otra.iva,
    webFacturacion: base.webFacturacion ?? otra.webFacturacion,
    concepto: base.concepto ?? otra.concepto,
    documento: base.documento ?? otra.documento ?? null,
    dudosos: [...dudosos],
    revisar: !!motivo || (base.revisar && propio != null),
    confianza: motivo ? 'baja' : propio == null && base.motivoRevision != null ? 'media' : base.confianza,
    motivoRevision,
  };
}
