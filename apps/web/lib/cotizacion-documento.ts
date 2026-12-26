/**
 * El documento de la cotización en el editor de Core, y cómo se guarda.
 *
 * El editor refleja la propuesta técnica modelo (01 Objetivo · 02 Alcance · 03 Planos · 04 Cotización).
 * Aquí vive lo que no es pantalla: el formato de texto del objetivo (el mismo que lee la API en
 * `apps/api/src/cotizaciones/objetivo-plantilla.ts`), las subsecciones de alcance con sus viñetas,
 * los importes de las partidas y qué cambió desde el último guardado.
 */
import { VALORES_RESPALDO, margenModoGuardado, valoresVigentes, type MargenModo, type ValoresPorOmision } from "@/lib/cotizacion-valores";
import type { AvisoCt } from "@/lib/aviso-costo-ct";
import {
  CLAVES_TERMINO,
  TITULO_TERMINO,
  type BloqueAlcance,
  type ClaveTermino,
  type CotizacionDetalle,
  type GrupoPartida,
  type GuardarCotizacion,
  type ObjetivoPartes,
  type PartidaCotizacion,
  type ContenidoPlantilla,
  type Segmento,
  type TextosRedactados,
} from "@/lib/cotizaciones-api";
import {
  conCondicionesSugeridas,
  opcionesDesdeApi,
  opcionesParaApi,
  opcionesPorOmision,
  type CondicionesComerciales,
  type Moneda,
  type OpcionesCotizacion,
} from "@/lib/cotizacion-personalizacion";

// ─── Claves locales ───────────────────────────────────────────────────────────

let contador = 0;
/** Clave estable para listas del editor (React la necesita; la API no la ve). */
export function nuevaClave(prefijo = "k"): string {
  contador += 1;
  return `${prefijo}-${contador}`;
}

export type ItemTexto = { key: string; texto: string };

export const itemsDesdeTextos = (textos: string[] | null | undefined): ItemTexto[] =>
  (textos ?? []).map((texto) => ({ key: nuevaClave("i"), texto }));

export const textosDeItems = (items: ItemTexto[]): string[] =>
  items.map((i) => i.texto.replace(/\s+/g, " ").trim()).filter(Boolean);

/** Mueve un elemento de una lista sin mutarla. Fuera de rango, devuelve la misma lista. */
export function mover<T>(lista: T[], desde: number, hacia: number): T[] {
  if (desde === hacia || desde < 0 || hacia < 0 || desde >= lista.length || hacia >= lista.length) return lista;
  const copia = [...lista];
  const [elemento] = copia.splice(desde, 1);
  copia.splice(hacia, 0, elemento as T);
  return copia;
}

// ─── 01 Objetivo ──────────────────────────────────────────────────────────────
// Mismo formato que `leerObjetivo`/`escribirObjetivo` de la API: texto legible con las marcas
// «Beneficios:» y «Cierre:». Si cambia uno, cambia el otro (hay pruebas de los dos lados).

const MARCA_BENEFICIOS = /^\s*beneficios\s*:?\s*$/i;
const MARCA_CIERRE = /^\s*(cierre|conclusi[oó]n)\s*:?\s*$/i;
const FRASE_BENEFICIOS = /^\s*entre los principales beneficios se encuentran\s*:?\s*$/i;
const ITEM_LISTA = /^\s*(?:\d{1,2}\s*[.)-]|[-•*])\s+(.*\S)\s*$/;

function unirParrafos(lineas: string[]): string {
  return lineas
    .join("\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function leerObjetivo(texto: string | null | undefined): ObjetivoPartes {
  const lineas = String(texto ?? "").replace(/\r\n?/g, "\n").split("\n");
  const intro: string[] = [];
  const beneficios: string[] = [];
  const cierre: string[] = [];
  let fase: "intro" | "beneficios" | "cierre" = "intro";
  let huboBlanco = false;

  for (const linea of lineas) {
    if (MARCA_CIERRE.test(linea)) {
      fase = "cierre";
      continue;
    }
    if (fase !== "cierre" && (MARCA_BENEFICIOS.test(linea) || FRASE_BENEFICIOS.test(linea))) {
      fase = "beneficios";
      huboBlanco = false;
      continue;
    }
    if (fase === "cierre") {
      cierre.push(linea);
      continue;
    }
    const item = linea.match(ITEM_LISTA);
    if (fase === "intro") {
      if (item && /^\s*\d/.test(linea)) {
        fase = "beneficios";
        beneficios.push(item[1]!.trim());
        huboBlanco = false;
      } else {
        intro.push(linea);
      }
      continue;
    }
    if (item) {
      beneficios.push(item[1]!.trim());
      huboBlanco = false;
    } else if (!linea.trim()) {
      huboBlanco = true;
    } else if (huboBlanco || !beneficios.length) {
      fase = "cierre";
      cierre.push(linea);
    } else {
      beneficios[beneficios.length - 1] = `${beneficios[beneficios.length - 1]} ${linea.trim()}`;
    }
  }

  return {
    intro: unirParrafos(intro),
    beneficios: beneficios.map((b) => b.replace(/\s+/g, " ").trim()).filter(Boolean),
    cierre: unirParrafos(cierre),
  };
}

export function escribirObjetivo(partes: Partial<ObjetivoPartes>): string {
  const intro = unirParrafos([String(partes.intro ?? "")]);
  const beneficios = (partes.beneficios ?? [])
    .map((b) => String(b ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const cierre = unirParrafos([String(partes.cierre ?? "")]);
  const bloques: string[] = [];
  if (intro) bloques.push(intro);
  if (beneficios.length) bloques.push(["Beneficios:", ...beneficios.map((b, i) => `${i + 1}. ${b}`)].join("\n"));
  if (cierre) bloques.push(`Cierre:\n${cierre}`);
  return bloques.join("\n\n");
}

// ─── 02 Alcance ───────────────────────────────────────────────────────────────

export type BloqueEditor = {
  key: string;
  clave: string;
  titulo: string;
  texto: string;
  vinetas: ItemTexto[];
  parametros?: Record<string, unknown> | null;
};

export function nuevoBloque(parcial: Partial<Omit<BloqueEditor, "key" | "vinetas">> & { vinetas?: string[] } = {}): BloqueEditor {
  return {
    key: nuevaClave("b"),
    clave: parcial.clave ?? `libre-${Date.now().toString(36)}-${contador}`,
    titulo: parcial.titulo ?? "",
    texto: parcial.texto ?? "",
    vinetas: itemsDesdeTextos(parcial.vinetas ?? []),
    parametros: parcial.parametros ?? null,
  };
}

/** Bloques guardados → bloques del editor (acepta los viejos: sin viñetas, viñetas en texto). */
export function bloquesDesdeApi(crudos: unknown): BloqueEditor[] {
  if (!Array.isArray(crudos)) return [];
  return crudos
    .filter((b): b is Record<string, unknown> => Boolean(b) && typeof b === "object")
    .map((b, i) => {
      const vinetas = Array.isArray(b.vinetas)
        ? (b.vinetas as unknown[]).map((v) => String(v ?? ""))
        : typeof b.vinetas === "string"
          ? b.vinetas.split("\n")
          : [];
      return {
        key: nuevaClave("b"),
        clave: String(b.clave ?? "").trim() || `libre-${i + 1}`,
        titulo: String(b.titulo ?? ""),
        texto: String(b.texto ?? ""),
        vinetas: itemsDesdeTextos(vinetas.map((v) => v.trim()).filter(Boolean)),
        parametros:
          b.parametros && typeof b.parametros === "object" && !Array.isArray(b.parametros)
            ? (b.parametros as Record<string, unknown>)
            : null,
      };
    });
}

/** Bloques del editor → lo que se guarda. Los vacíos no se mandan: en el PDF saldrían como «3.» solo. */
export function bloquesParaApi(bloques: BloqueEditor[]): BloqueAlcance[] {
  return bloques
    .map((b) => {
      const salida: BloqueAlcance = {
        clave: b.clave,
        titulo: b.titulo.trim(),
        texto: b.texto.trim() || null,
        vinetas: textosDeItems(b.vinetas),
      };
      if (b.parametros) salida.parametros = b.parametros;
      return salida;
    })
    .filter((b) => b.titulo || b.texto || (b.vinetas?.length ?? 0) > 0);
}

/** Un bloque vino de un paquete («Cámara bala instalada ×8»): se reescribe al reaplicarlo. */
export const esBloqueDePaquete = (b: Pick<BloqueEditor, "clave">) => b.clave.startsWith("paquete:");

// ─── 04 Cotización: partidas ─────────────────────────────────────────────────

/** Unidades de la propuesta modelo, más las que se usan en obra. */
export const UNIDADES = ["Pieza", "Servicio", "Licencia", "Insumo", "Metro", "Rollo", "Caja", "Kit", "Juego", "Lote", "Hora"] as const;

const PLURAL_DE_UNIDAD: Record<string, string> = {
  pieza: "piezas",
  servicio: "servicios",
  licencia: "licencias",
  insumo: "insumos",
  metro: "metros",
  rollo: "rollos",
  caja: "cajas",
  kit: "kits",
  juego: "juegos",
  lote: "lotes",
  hora: "horas",
};

/** La unidad concordada con la cantidad, en minúsculas: «1 pieza», «6 piezas». Una unidad que no está en la lista queda como se escribió. */
export function unidadParaCantidad(unidad: string | null | undefined, cantidad: number): string {
  const texto = String(unidad ?? "").trim();
  if (!texto) return "";
  const clave = texto.toLowerCase();
  if (!(clave in PLURAL_DE_UNIDAD)) return texto;
  return cantidad === 1 ? clave : PLURAL_DE_UNIDAD[clave]!;
}

/** Porcentaje con el que abre una cotización nueva. 20 → el total con IVA × 1.20. */
export const MARGEN_INICIAL = VALORES_RESPALDO.marginPercent;

const redondeoMargen = (n: number) => Math.round(n * 100) / 100;

/**
 * 20 es 20 %. No se multiplica por 100.
 * «20,4» es 20.4: quitar la coma a ciegas lo volvía 204.
 * Un Decimal de Prisma de 20.4 llega como `{ e: 1, d: [2040000] }`; el coeficiente no es el porcentaje.
 */
export function porcentajeMargen(valor: unknown): number | null {
  const n = numeroDeMargen(valor);
  if (n == null) return null;
  return redondeoMargen(Math.min(1000, Math.max(-100, n)));
}

export function textoDePorcentaje(valor: number | null | undefined): string {
  const n = porcentajeMargen(valor);
  return n == null ? "" : String(n);
}

function numeroDeMargen(valor: unknown): number | null {
  if (valor == null || valor === "") return null;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "string") return numeroDeTexto(valor);
  if (typeof valor === "object") {
    const o = valor as { toNumber?: () => number; s?: number; e?: number; d?: number[] };
    if (typeof o.toNumber === "function") {
      const n = o.toNumber();
      return Number.isFinite(n) ? n : null;
    }
    if (Array.isArray(o.d) && typeof o.e === "number") return decimalJsANumero({ s: o.s, e: o.e, d: o.d });
  }
  return null;
}

function numeroDeTexto(texto: string): number | null {
  let t = texto.trim().replace(/%/g, "").replace(/\s/g, "");
  if (!t || t === "-" || t === "." || t === "," || t === "-." || t === "-,") return null;
  const coma = t.lastIndexOf(",");
  const punto = t.lastIndexOf(".");
  if (coma >= 0 && punto >= 0) {
    t = coma > punto ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (coma >= 0) {
    t = t.replace(",", ".");
  }
  if (t.endsWith(".")) t = t.slice(0, -1);
  if (!t || t === "-") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function decimalJsANumero(o: { s?: number; e: number; d: number[] }): number | null {
  const LOG = 7;
  let digitos = "";
  for (let i = 0; i < o.d.length; i++) {
    const trozo = String(Math.trunc(Math.abs(o.d[i] ?? 0)));
    digitos += i === 0 ? trozo : trozo.padStart(LOG, "0");
  }
  if (!digitos) return 0;
  const cientifico = digitos.length === 1 ? digitos : `${digitos[0]}.${digitos.slice(1)}`;
  const n = (o.s === -1 ? -1 : 1) * Number(cientifico) * 10 ** o.e;
  return Number.isFinite(n) ? n : null;
}

const redondeo = (n: number) => Math.round(n * 100) / 100;

/**
 * Precio al cliente a partir del costo interno y el margen de la partida: costo × (1 + margen/100).
 * `null` si falta el costo o el margen — ahí el precio se sigue escribiendo a mano, como siempre.
 */
export function precioConMargen(
  unitCost: number | null | undefined,
  marginPercent: number | null | undefined,
): number | null {
  const costo = unitCost == null ? null : Number(unitCost);
  const margen = porcentajeMargen(marginPercent);
  if (costo == null || !Number.isFinite(costo) || costo <= 0 || margen == null) return null;
  return redondeo(costo * (1 + margen / 100));
}

export type PartidaEditor = PartidaCotizacion & {
  key: string;
  /** Solo mientras se edita: no se guarda ni viaja a la API. */
  avisoCt?: AvisoCt | null;
};

export function partidaNueva(parcial: Partial<PartidaCotizacion> & Pick<PartidaEditor, "avisoCt"> = {}): PartidaEditor {
  return {
    key: nuevaClave("p"),
    name: "",
    unit: "Pieza",
    qty: 1,
    unitPrice: 0,
    discount: 0,
    tax: 16,
    ...parcial,
  };
}

/**
 * Lo que la partida guarda y el editor no enseña: liga con CT y proveedor, IEPS, retención, notas…
 * Guardar rehace todas las partidas y lo que no llegue a la API se borra, así que se devuelve tal cual.
 * Una columna nueva de `cotizacion_items` va aquí o en `partidasDesdeApi`: una prueba lo revisa contra el esquema.
 */
const CAMPOS_SIN_EDITAR = [
  "productId",
  "scope",
  "sku",
  "partNumber",
  "batchReference",
  "supplierId",
  "supplierSku",
  "productCtId",
  "supplierCode",
  "supplierWarehouseCode",
  "stockSnapshot",
  "leadTimeDays",
  "scoreReason",
  "optimizationMode",
  "ieps",
  "retention",
  "warrantyMonths",
  "deliveryTime",
  "countryOrigin",
  "notes",
] as const;

const camposSinEditar = (p: PartidaCotizacion) =>
  Object.fromEntries(CAMPOS_SIN_EDITAR.filter((campo) => p[campo] != null).map((campo) => [campo, p[campo]])) as Pick<
    PartidaCotizacion,
    (typeof CAMPOS_SIN_EDITAR)[number]
  >;

export function partidasDesdeApi(items: PartidaCotizacion[] | null | undefined): PartidaEditor[] {
  return (items ?? []).map((p) => ({
    ...camposSinEditar(p),
    key: nuevaClave("p"),
    id: p.id,
    grupo: p.grupo ?? null,
    category: p.category ?? null,
    name: p.name ?? "",
    description: p.description ?? null,
    unit: p.unit || "Pieza",
    qty: Number(p.qty || 0),
    unitPrice: Number(p.unitPrice || 0),
    discount: Number(p.discount || 0),
    tax: p.tax == null ? 16 : Number(p.tax),
    laborHours: Number(p.laborHours || 0),
    laborRate: Number(p.laborRate || 0),
    paqueteClave: p.paqueteClave ?? null,
    paqueteCantidad: p.paqueteCantidad ?? null,
    brand: p.brand ?? null,
    model: p.model ?? null,
    imagenUrl: p.imagenUrl ?? null,
    partida: p.partida ?? null,
    unitCost: p.unitCost == null || p.unitCost === ("" as unknown) ? null : Number(p.unitCost),
    marginPercent: porcentajeMargen(p.marginPercent),
  }));
}

/** Lo que se guarda: sin renglones vacíos y con números sanos (la API exige cantidad ≥ 1). */
export function partidasParaApi(partidas: PartidaEditor[]): PartidaCotizacion[] {
  return partidas
    .filter((p) => p.name.trim())
    .map(({ key: _key, id: _id, lineTotal: _total, avisoCt: _aviso, ...p }) => ({
      ...p,
      name: p.name.trim(),
      unit: p.unit?.trim() || "Pieza",
      qty: Math.max(1, Math.round(Number(p.qty) || 1)),
      unitPrice: Math.max(0, Number(p.unitPrice) || 0),
      discount: Math.min(100, Math.max(0, Number(p.discount) || 0)),
      tax: p.tax == null ? 16 : Math.min(100, Math.max(0, Number(p.tax))),
    }));
}

/** Cantidad × precio + mano de obra, antes del descuento. */
export const brutoDeLinea = (p: Pick<PartidaCotizacion, "qty" | "unitPrice" | "laborHours" | "laborRate">): number =>
  Number(p.qty || 0) * Number(p.unitPrice || 0) + Number(p.laborHours || 0) * Number(p.laborRate || 0);

/** Importe antes de IVA de un renglón (cantidad × precio + mano de obra − descuento). */
export function importeDeLinea(p: Pick<PartidaCotizacion, "qty" | "unitPrice" | "laborHours" | "laborRate" | "discount">): number {
  const base = brutoDeLinea(p);
  return base - base * (Number(p.discount || 0) / 100);
}

export type Totales = {
  /** Con `margenModo` `ANTES_IVA` ya trae el margen dentro. */
  subtotal: number;
  /** false = el cliente no requiere factura: `iva` es 0. */
  conIva: boolean;
  /** Con `margenModo` `ANTES_IVA` es el IVA de lo que ya lleva margen. */
  iva: number;
  /** Subtotal + IVA, sin margen. */
  baseConIva: number;
  /** Dónde se aplicó el margen. */
  margenModo: MargenModo;
  margenPorcentaje: number | null;
  /** Lo que el margen suma al total, con el IVA que causa. Con `ANTES_IVA` es informativo: ya va dentro de subtotal e IVA. */
  margenMonto: number;
  /** Lo que el margen suma al subtotal, antes de impuestos. 0 si el margen va después del IVA. */
  margenSubtotal: number;
  /** (subtotal + IVA sin redondear) × (1 + margen/100), el mismo número en los dos modos y el que guarda la API. Sin margen, es baseConIva. */
  total: number;
  porGrupo: Record<GrupoPartida, number>;
};

/** `round2` de la API (`cotizacion-totals.ts`), con EPSILON: solo para repartir el margen igual que ella. */
const redondeoApi = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Espejo de `conMargenAntesDelIva` de la API (`apps/api/src/cotizaciones/cotizacion-totals.ts`): subtotal, descuento
 * e IVA × (1 + margen/100), cada uno a centavos, y el total es el mismo de siempre (base × factor). Si los centavos
 * no suman ese total, la diferencia (uno o dos centavos) cae en el IVA, o en el subtotal si no hay IVA. Se parte de
 * las sumas sin redondear, como ella. El editor no captura IEPS ni retenciones: no entran aquí.
 */
function margenAntesDelIva(base: { bruto: number; descuento: number; iva: number; total: number }, pct: number) {
  const factor = 1 + pct / 100;
  const escalar = (n: number) => redondeoApi(n * factor);
  const total = redondeoApi(base.total * factor);
  let subtotal = escalar(base.bruto);
  let iva = escalar(base.iva);
  const descuento = escalar(base.descuento);
  const diferencia = redondeoApi(total - (subtotal - descuento + iva));
  if (diferencia !== 0) {
    // Igual que la API: el IVA no queda negativo por el reparto del centavo; si no alcanza, cae en el subtotal.
    if (iva > 0 && iva + diferencia >= 0) iva = redondeoApi(iva + diferencia);
    else subtotal = redondeoApi(subtotal + diferencia);
  }
  return { subtotal, descuento, iva, total };
}

/**
 * `conIva` false: el cliente no requiere factura, sin IVA (cada partida conserva su tasa).
 * `margenModo`: dónde se aplica el margen general; sin él, la forma de siempre (después del IVA). Con `ANTES_IVA` el
 * margen sube el subtotal y el IVA, y subtotal + IVA = total.
 */
export function totalesDePartidas(
  partidas: PartidaCotizacion[],
  margen?: number | null,
  conIva = true,
  margenModo?: MargenModo | null,
): Totales {
  const porGrupo: Record<GrupoPartida, number> = { EQUIPOS: 0, MATERIALES: 0, MANO_DE_OBRA: 0 };
  let subtotal = 0;
  let iva = 0;
  // Las sumas sin redondear de la API (bruto, descuento, IVA y total), con su misma aritmética por renglón.
  let bruto = 0;
  let descuento = 0;
  let totalSinRedondear = 0;
  for (const p of partidas) {
    if (!String(p.name ?? "").trim()) continue;
    const linea = importeDeLinea(p);
    const brutoLinea = brutoDeLinea(p);
    const impuesto = conIva ? linea * (Number(p.tax ?? 16) / 100) : 0;
    subtotal += linea;
    iva += impuesto;
    bruto += brutoLinea;
    descuento += brutoLinea * (Number(p.discount || 0) / 100);
    totalSinRedondear += linea + impuesto;
    const grupo = (p.grupo as GrupoPartida) || "EQUIPOS";
    porGrupo[grupo] = (porGrupo[grupo] ?? 0) + linea;
  }
  const subtotalR = redondeo(subtotal);
  const ivaR = redondeo(iva);
  const baseConIva = redondeo(subtotalR + ivaR);
  const margenPorcentaje = porcentajeMargen(margen);
  const modo = margenModoGuardado(margenModo);
  const antes =
    modo === "ANTES_IVA" && margenPorcentaje != null && margenPorcentaje !== 0
      ? margenAntesDelIva({ bruto, descuento, iva, total: totalSinRedondear }, margenPorcentaje)
      : null;
  // El total con margen sale de la suma sin redondear (como `totalConMargen` de la API), en los dos modos: así es el
  // mismo número antes o después del IVA y el mismo que guarda la API, sin el centavo que dejaba redondear antes de multiplicar.
  const total = antes
    ? antes.total
    : margenPorcentaje == null || margenPorcentaje === 0
      ? baseConIva
      : redondeoApi(totalSinRedondear * (1 + margenPorcentaje / 100));
  const subtotalFinal = antes ? redondeo(antes.subtotal - antes.descuento) : subtotalR;
  return {
    subtotal: subtotalFinal,
    conIva,
    iva: antes ? antes.iva : ivaR,
    baseConIva,
    margenModo: modo,
    margenPorcentaje,
    margenMonto: redondeo(total - baseConIva),
    margenSubtotal: redondeo(subtotalFinal - subtotalR),
    total,
    porGrupo: {
      EQUIPOS: redondeo(porGrupo.EQUIPOS),
      MATERIALES: redondeo(porGrupo.MATERIALES),
      MANO_DE_OBRA: redondeo(porGrupo.MANO_DE_OBRA),
    },
  };
}

// ─── 04 Cotización: términos y condiciones ────────────────────────────────────
// Solo se guarda lo que quien cotiza reescribió (en `note`, con sus títulos): lo demás sigue al
// segmento y al anticipo. Mismo formato que `escribirTerminosPersonalizados` de la API.

export type TerminosPropios = Partial<Record<ClaveTermino, string>>;

export function escribirTerminos(propios: TerminosPropios): string {
  return CLAVES_TERMINO.map((clave) => {
    const texto = String(propios[clave] ?? "").replace(/\r\n?/g, "\n").trim();
    if (texto) return `${TITULO_TERMINO[clave]}:\n${texto}`;
    // Vaciado a propósito: va el título solo, para que el PDF no vuelva a poner el texto del
    // segmento que la persona borró. («Otras condiciones» ya nace vacía: no hay nada que callar.)
    return propios[clave] != null && clave !== "otras" ? `${TITULO_TERMINO[clave]}:` : "";
  })
    .filter(Boolean)
    .join("\n\n");
}

/** Lo reescrito, tal como lo reporta la API (`terminos.partes[].personalizado`). */
export function terminosPropiosDeDetalle(d: Pick<CotizacionDetalle, "terminos" | "note">): TerminosPropios {
  const propios: TerminosPropios = {};
  for (const parte of d.terminos?.partes ?? []) {
    // Vigencia, entrega y garantía no se reescriben como término: salen de fechas y de Personalizar.
    if (parte.clave === "vigencia" || parte.clave === "entrega" || parte.clave === "garantia" || !parte.personalizado) continue;
    propios[parte.clave] = parte.texto;
  }
  // Un término vaciado no viene en `partes` (no se imprime): se lee de la nota, para que al reabrir
  // siga vacío en vez de enseñar el texto del segmento que el PDF ya no trae.
  const deNota = terminosPropiosDeNota(d.note);
  for (const clave of CLAVES_TERMINO) {
    if (deNota[clave] === "" && propios[clave] == null) propios[clave] = "";
  }
  return propios;
}

// ─── El documento completo ───────────────────────────────────────────────────

export type DocumentoCotizacion = {
  segmento: Segmento;
  salesClientId: number | null;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  /** Persona de atención en el membrete. */
  atencion: string;
  /** Ya no se captura ni se imprime; se conserva lo que traían las cotizaciones guardadas. */
  trabajo: string;
  projectName: string;
  /** Párrafo de entrada de 02 Alcance. */
  alcanceIntro: string;
  objetivo: { intro: string; beneficios: ItemTexto[]; cierre: string };
  bloques: BloqueEditor[];
  issueDate: string;
  validUntil: string;
  depositPercent: number;
  /**
   * Porcentaje sobre el total de las partidas ya con IVA.
   * 20 → total final = (subtotal + IVA) × 1.20. No reescribe el precio de cada partida.
   */
  marginPercent: number | null;
  /**
   * Dónde se aplica el margen: antes del IVA (sube el subtotal) o después (se suma al final). Es el mismo total.
   * Las cotizaciones nuevas nacen en `ANTES_IVA`; una guardada sin el campo es `DESPUES_IVA`.
   */
  marginMode: MargenModo;
  /** Lleva IVA: el cliente requiere factura. Apagado, la cotización sale sin IVA. */
  conIva: boolean;
  /** Tiempo de entrega legado (`Cotizacion.deliveryTime`). Si las condiciones no traen el suyo, el PDF lo usa. */
  deliveryTime: string;
  partidas: PartidaEditor[];
  /** Términos reescritos (los demás son los del segmento). */
  terminos: TerminosPropios;
  /** Personalizar: secciones, columnas, carta, condiciones y firmas. */
  opciones: OpcionesCotizacion;
  moneda: Moneda;
};

/** Lo que «Redactar con IA» cambia, para que «Deshacer» lo regrese y nada más. */
export type TextosGuardados = Pick<DocumentoCotizacion, "projectName" | "objetivo" | "bloques"> & {
  secciones: DocumentoCotizacion["opciones"]["secciones"];
};

export const textosDelDocumento = (doc: DocumentoCotizacion): TextosGuardados => ({
  projectName: doc.projectName,
  objetivo: doc.objetivo,
  bloques: doc.bloques,
  secciones: doc.opciones.secciones,
});

export const documentoConTextos = (doc: DocumentoCotizacion, { secciones, ...textos }: TextosGuardados): DocumentoCotizacion => ({
  ...doc,
  ...textos,
  opciones: { ...doc.opciones, secciones },
});

/** Sin texto escrito en el 01 ni en el 02: lo de un paquete no cuenta, lo pone el paquete. */
export const sinTextosPropios = (doc: DocumentoCotizacion): boolean =>
  !doc.objetivo.intro.trim() &&
  !doc.objetivo.cierre.trim() &&
  !doc.objetivo.beneficios.some((b) => b.texto.trim()) &&
  !doc.bloques.some((b) => !esBloqueDePaquete(b));

/**
 * Pone lo redactado en el documento: reemplaza el 01 y el 02, y enciende las dos secciones, porque
 * quien lo pidió quiere verlas. Un título ya escrito se respeta y lo de un paquete se queda, porque
 * el paquete lo reescribe al volver a aplicarlo.
 */
export function documentoConRedaccion(doc: DocumentoCotizacion, r: TextosRedactados): DocumentoCotizacion {
  return {
    ...doc,
    projectName: doc.projectName.trim() ? doc.projectName : (r.proyecto ?? ""),
    objetivo: { intro: r.objetivo.intro, beneficios: itemsDesdeTextos(r.objetivo.beneficios), cierre: r.objetivo.cierre },
    bloques: [...r.bloques.map((b) => nuevoBloque(b)), ...doc.bloques.filter(esBloqueDePaquete)],
    opciones: { ...doc.opciones, secciones: { ...doc.opciones.secciones, objetivo: true, alcance: true } },
  };
}

export const hoyISO = (hoy = new Date()) => {
  const d = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 10);
};

export function sumarDias(fechaISO: string, dias: number): string {
  const [y, m, d] = fechaISO.split("-").map(Number);
  const fecha = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

const fechaCorta = (valor?: string | null) => (valor ? String(valor).slice(0, 10) : "");

export function documentoVacio(
  segmento: Segmento = "COMERCIAL",
  hoy = new Date(),
  // Los de la API cuando ya se leyeron (`GET cotizaciones/valores-por-omision`); si no, los de siempre.
  valores: ValoresPorOmision = valoresVigentes(),
): DocumentoCotizacion {
  const emision = hoyISO(hoy);
  return {
    segmento,
    salesClientId: null,
    clientName: "",
    clientCompany: "",
    clientEmail: "",
    clientPhone: "",
    clientAddress: "",
    atencion: "",
    trabajo: "Ventas",
    projectName: "",
    alcanceIntro: "",
    objetivo: { intro: "", beneficios: [], cierre: "" },
    bloques: [],
    issueDate: emision,
    validUntil: sumarDias(emision, valores.validityDays),
    depositPercent: valores.depositPercent,
    marginPercent: valores.marginPercent,
    marginMode: valores.marginMode,
    conIva: true,
    deliveryTime: "",
    partidas: [],
    terminos: {},
    opciones: opcionesPorOmision(),
    moneda: "MXN",
  };
}

/**
 * Pone los valores de la API en un documento nuevo que nadie ha tocado: margen, anticipo y validez desde su emisión.
 * Quien llama decide cuándo vale (el editor solo lo usa mientras el documento sigue siendo el que abrió).
 */
export function documentoConValoresPorOmision(doc: DocumentoCotizacion, valores: ValoresPorOmision): DocumentoCotizacion {
  return {
    ...doc,
    validUntil: sumarDias(doc.issueDate, valores.validityDays),
    depositPercent: valores.depositPercent,
    marginPercent: valores.marginPercent,
    marginMode: valores.marginMode,
  };
}

export function documentoDesdeDetalle(d: CotizacionDetalle): DocumentoCotizacion {
  const objetivo = d.objetivoPartes ?? leerObjetivo(d.objetivo);
  return {
    segmento: d.segmento,
    salesClientId: d.salesClientId ?? null,
    clientName: d.clientName ?? "",
    clientCompany: d.clientCompany ?? "",
    clientEmail: d.clientEmail ?? "",
    clientPhone: d.clientPhone ?? "",
    clientAddress: d.clientAddress ?? "",
    atencion: d.atencion ?? "",
    trabajo: d.trabajo?.trim() || "Ventas",
    projectName: d.projectName ?? "",
    alcanceIntro: d.scope ?? "",
    objetivo: {
      intro: objetivo.intro,
      beneficios: itemsDesdeTextos(objetivo.beneficios),
      cierre: objetivo.cierre,
    },
    bloques: bloquesDesdeApi(d.alcanceBloques),
    issueDate: fechaCorta(d.issueDate) || hoyISO(),
    validUntil: fechaCorta(d.validUntil),
    depositPercent: Number(d.depositPercent ?? 50),
    marginPercent: porcentajeMargen(d.marginPercent),
    // Una cotización guardada que no trae el campo calcula como siempre: después del IVA.
    marginMode: margenModoGuardado(d.marginMode),
    conIva: d.conIva !== false,
    deliveryTime: d.deliveryTime?.trim() ?? "",
    partidas: partidasDesdeApi(d.items),
    terminos: terminosPropiosDeDetalle(d),
    opciones: opcionesDesdeApi(d.opciones),
    moneda: String(d.currency ?? "").toUpperCase() === "USD" ? "USD" : "MXN",
  };
}

/**
 * Cotización nueva desde una plantilla de la empresa: sus textos, secciones, columnas, términos y
 * partidas; el cliente y las fechas los pone quien cotiza (se conservan si ya los escribió).
 */
export function documentoDesdePlantilla(
  contenido: ContenidoPlantilla,
  actual: DocumentoCotizacion = documentoVacio(),
  sugeridas?: CondicionesComerciales | null,
): DocumentoCotizacion {
  const objetivo = leerObjetivo(contenido.objetivo);
  return {
    ...actual,
    segmento: contenido.segmento,
    projectName: contenido.projectName || actual.projectName,
    alcanceIntro: contenido.scope,
    objetivo: { intro: objetivo.intro, beneficios: itemsDesdeTextos(objetivo.beneficios), cierre: objetivo.cierre },
    bloques: bloquesDesdeApi(contenido.alcanceBloques),
    depositPercent: Number(contenido.depositPercent ?? actual.depositPercent),
    partidas: contenido.items?.length ? partidasDesdeApi(contenido.items) : actual.partidas,
    terminos: terminosPropiosDeNota(contenido.note),
    opciones: conCondicionesSugeridas(opcionesDesdeApi(contenido.opciones), sugeridas),
    // Sin partidas propias se quedan las ya capturadas, con la moneda en que se escribieron.
    moneda: !contenido.items?.length && actual.partidas.some((p) => p.name.trim()) ? actual.moneda : contenido.currency === "USD" ? "USD" : "MXN",
  };
}

/** `note` guardado («Título:» y el texto debajo, por término) → términos reescritos del editor. */
export function terminosPropiosDeNota(nota: string | null | undefined): TerminosPropios {
  const propios: TerminosPropios = {};
  let actual: ClaveTermino | null = null;
  const conTitulo = new Set<ClaveTermino>();
  const titulo = new Map(CLAVES_TERMINO.map((c) => [TITULO_TERMINO[c].toLowerCase(), c]));
  for (const linea of String(nota ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const m = linea.match(/^\s*([^:]{2,40}):\s*(.*)$/);
    const clave = m ? titulo.get(m[1]!.trim().toLowerCase()) : undefined;
    if (clave) {
      actual = clave;
      conTitulo.add(clave);
      propios[clave] = m![2]!.trim();
      continue;
    }
    if (actual) propios[actual] = `${propios[actual] ? `${propios[actual]}\n` : ""}${linea}`;
  }
  for (const clave of CLAVES_TERMINO) {
    const texto = propios[clave]?.trim();
    if (texto) propios[clave] = texto;
    // El título solo es un término vaciado a propósito (ver `escribirTerminos`): se conserva vacío.
    else if (conTitulo.has(clave) && clave !== "otras") propios[clave] = "";
    else delete propios[clave];
  }
  return propios;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const esCorreo = (valor: string) => EMAIL.test(valor.trim());

/**
 * Lo que se manda a la API. Solo campos que la API sabe guardar tal cual: un correo a medio escribir
 * o una fecha vacía no se mandan (la API los rechazaría y el autoguardado se quedaría en error).
 */
export function payloadDeDocumento(doc: DocumentoCotizacion): GuardarCotizacion {
  const payload: GuardarCotizacion = {
    segmento: doc.segmento,
    clientName: doc.clientName.trim(),
    clientCompany: doc.clientCompany.trim(),
    clientPhone: doc.clientPhone.trim(),
    clientAddress: doc.clientAddress.trim(),
    atencion: doc.atencion.trim(),
    trabajo: doc.trabajo.trim(),
    projectName: doc.projectName.trim(),
    scope: doc.alcanceIntro.trim(),
    objetivo: escribirObjetivo({
      intro: doc.objetivo.intro,
      beneficios: textosDeItems(doc.objetivo.beneficios),
      cierre: doc.objetivo.cierre,
    }),
    alcanceBloques: bloquesParaApi(doc.bloques),
    depositPercent: Math.min(100, Math.max(0, Math.round(Number(doc.depositPercent) || 0))),
    marginPercent: porcentajeMargen(doc.marginPercent),
    marginMode: margenModoGuardado(doc.marginMode),
    conIva: doc.conIva !== false,
    note: escribirTerminos(doc.terminos),
    items: partidasParaApi(doc.partidas),
    currency: doc.moneda,
    opciones: opcionesParaApi(doc.opciones),
  };
  if (doc.salesClientId) payload.salesClientId = doc.salesClientId;
  if (esCorreo(doc.clientEmail)) payload.clientEmail = doc.clientEmail.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(doc.issueDate)) payload.issueDate = doc.issueDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(doc.validUntil)) payload.validUntil = doc.validUntil;
  return payload;
}

/** Campos que cambiaron entre dos payloads (lo único que viaja en el autoguardado). */
export function cambiosEntre<T extends object>(anterior: T | null, actual: T): Partial<T> {
  const cambios: Partial<T> = {};
  for (const clave of Object.keys(actual) as Array<keyof T>) {
    const antes = anterior ? JSON.stringify(anterior[clave]) : undefined;
    if (JSON.stringify(actual[clave]) !== antes) cambios[clave] = actual[clave];
  }
  return cambios;
}

/** Qué le falta al borrador para existir (la API exige cliente para emitir el folio). */
export function faltaParaGuardar(doc: DocumentoCotizacion): string | null {
  if (doc.clientName.trim().length < 2 && !doc.salesClientId) return "Escribe para quién es (cliente) y se guarda solo.";
  return null;
}

/** Qué falta para enviarla al cliente. */
export function faltaParaEnviar(doc: DocumentoCotizacion, servidor?: { faltaDestino?: boolean | null }): string[] {
  const faltas: string[] = [];
  if (!doc.partidas.some((p) => p.name.trim())) faltas.push("al menos una partida en 04 Cotización");
  if (!doc.clientName.trim()) faltas.push("el cliente");
  else if (!doc.salesClientId) faltas.push("elegir o crear el cliente");
  // Punto 8.2: la regla (y si la empresa la tiene prendida) vive en el servidor; aquí solo se dice.
  if (servidor?.faltaDestino) faltas.push("decir para qué es con «Mandar a…» (proyecto, cliente de servicio o cliente final)");
  return faltas;
}

/** Avance del documento por sección (para el índice). */
export function seccionesCompletas(doc: DocumentoCotizacion, planos: number) {
  return {
    objetivo: Boolean(doc.objetivo.intro.trim() || textosDeItems(doc.objetivo.beneficios).length),
    alcance: bloquesParaApi(doc.bloques).length > 0,
    planos: planos > 0,
    cotizacion: doc.partidas.some((p) => p.name.trim()),
  };
}
