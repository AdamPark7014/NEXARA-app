/**
 * Paleta de búsqueda (Ctrl K) · reglas puras de presentación (dirección visual v2, 04-12-2026).
 * Fichas por tipo de resultado, cómo se recorren con Tab y cómo se resalta lo que se escribió. Sin React,
 * para probarlas solas. Nada de aquí inventa resultados: solo ordena y rotula lo que la búsqueda ya trajo.
 */

export type TipoResultado = "modulo" | "cliente" | "cotizacion" | "actividad" | "otro" | "accion";
export type FiltroPaleta = "todo" | TipoResultado;

/** El tipo de un resultado según su id (`mod:…`, `entity:<tipo>:<id>`, `act:…`). */
export function tipoDeResultado(id: string): TipoResultado {
  if (id.startsWith("mod:")) return "modulo";
  if (id.startsWith("entity:")) {
    const tipo = id.split(":")[1] ?? "";
    if (tipo === "sales-client") return "cliente";
    if (tipo === "cotizacion") return "cotizacion";
    if (tipo === "activity") return "actividad";
    return "otro";
  }
  return "accion";
}

/** Título del grupo y de la ficha de cada tipo. */
export const ROTULO_TIPO: Readonly<Record<TipoResultado, string>> = {
  modulo: "Módulos",
  cliente: "Clientes",
  cotizacion: "Cotizaciones",
  actividad: "Actividades",
  otro: "Otros",
  accion: "Acciones",
};

const ORDEN_FICHAS: readonly TipoResultado[] = ["modulo", "cliente", "cotizacion", "actividad", "otro", "accion"];

export type Ficha = { id: FiltroPaleta; etiqueta: string; cuantos: number };

/**
 * «Todo» y una ficha por cada tipo que sí tiene resultados (nunca una ficha vacía: sería un callejón sin salida).
 * Si el filtro puesto se quedó sin resultados tras escribir más, su ficha sigue a la vista para poder quitarlo.
 */
export function fichasDe(ids: readonly string[], filtroPuesto: FiltroPaleta = "todo"): Ficha[] {
  const cuentas = new Map<TipoResultado, number>();
  for (const id of ids) {
    const t = tipoDeResultado(id);
    cuentas.set(t, (cuentas.get(t) ?? 0) + 1);
  }
  const fichas: Ficha[] = [{ id: "todo", etiqueta: "Todo", cuantos: ids.length }];
  for (const t of ORDEN_FICHAS) {
    const n = cuentas.get(t) ?? 0;
    if (n > 0 || filtroPuesto === t) fichas.push({ id: t, etiqueta: ROTULO_TIPO[t], cuantos: n });
  }
  return fichas;
}

/** Tab pasa a la ficha siguiente y Shift+Tab a la anterior, dando la vuelta. Con una sola ficha no hay nada que cambiar. */
export function fichaVecina(fichas: readonly Ficha[], actual: FiltroPaleta, paso: 1 | -1): FiltroPaleta {
  if (fichas.length < 2) return actual;
  const i = Math.max(0, fichas.findIndex((f) => f.id === actual));
  return fichas[(i + paso + fichas.length) % fichas.length]!.id;
}

export type Trozo = { texto: string; marca: boolean };

function sinAcentos(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * Parte `texto` en trozos y marca los que coinciden con lo escrito, sin distinguir mayúsculas ni acentos
 * («santa el» marca «Santa El» en «Clínica Santa Elena»). Cada palabra escrita marca su primera aparición.
 */
export function resaltar(texto: string, consulta: string): Trozo[] {
  const palabras = sinAcentos(consulta.toLowerCase())
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (!texto || palabras.length === 0) return [{ texto, marca: false }];
  // `normalize("NFD")` puede cambiar el largo; se compara letra por letra con una versión de igual largo.
  const base = sinAcentos(texto.toLowerCase());
  if (base.length !== texto.length) return [{ texto, marca: false }];
  const rangos: Array<[number, number]> = [];
  for (const p of palabras) {
    const i = base.indexOf(p);
    if (i >= 0) rangos.push([i, i + p.length]);
  }
  if (!rangos.length) return [{ texto, marca: false }];
  rangos.sort((a, b) => a[0] - b[0]);
  const unidos: Array<[number, number]> = [];
  for (const r of rangos) {
    const ultimo = unidos[unidos.length - 1];
    if (ultimo && r[0] <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], r[1]);
    else unidos.push([r[0], r[1]]);
  }
  const trozos: Trozo[] = [];
  let desde = 0;
  for (const [a, b] of unidos) {
    if (a > desde) trozos.push({ texto: texto.slice(desde, a), marca: false });
    trozos.push({ texto: texto.slice(a, b), marca: true });
    desde = b;
  }
  if (desde < texto.length) trozos.push({ texto: texto.slice(desde), marca: false });
  return trozos;
}
