/**
 * «Ve a Neto Lago Azul», «Neto 611»: qué sucursal de un cliente de servicio dijeron, por número o por nombre (Adam,
 * 29-12-2026: «sucursales del cliente Venteks, de tiendas Neto»). Se resuelve aquí, sin IA: a la IA solo se le mandan las
 * que se nombraron, no las 257. Si dos se parecen no se adivina: se pregunta. Puro.
 */
import { distancia, normalizar, PALABRAS_VACIAS, sonido } from './nombres.js';

export type Tienda = {
  id: number;
  clientId: number;
  clientName: string;
  name: string;
  branchNumber?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  lat?: number | null;
  lng?: number | null;
};

/** Lo que dijeron de una tienda. Sin candidatas: nombraron una que no está registrada. */
export type MencionDeTienda<T extends Tienda = Tienda> = { dicho: string; candidatas: T[] };
export type LecturaDeTiendas<T extends Tienda = Tienda> = {
  dueno: { id: number; name: string };
  /** Dijeron la marca o el cliente, no solo «tienda 611». */
  conMarca: boolean;
  menciones: Array<MencionDeTienda<T>>;
};

/** Cómo le dicen al cliente en la calle cuando no es su nombre. */
const MARCAS: ReadonlyArray<{ marca: string; dueno: string }> = [{ marca: 'neto', dueno: 'venteks' }];

/** Las sucursales de Servicios viven en otra tabla: su id se corre para que no choque con las del padrón de clientes. */
export const BASE_ID_TIENDA = 1_000_000_000;

/** Con pocas sucursales el asistente ya sabe elegir como siempre; esto es para los padrones grandes. */
const MIN_TIENDAS = 7;
/** «En las oficinas de Venteks», «en el cedis»: es del cliente, pero no en una tienda. */
const FUERA_DE_TIENDA = /\b(oficinas?|corporativo|cedis|bodega|almacen)\b/;

export const NO_ES_TIENDA = 'No es en una tienda';
export const dijeronQueNoEsTienda = (textos: readonly string[]) => textos.some((t) => /\bno es en una tienda\b/.test(normalizar(t)));

/** «Lago Azul · 611»: con el número no hay dos iguales, y al contestar se reconoce sin duda. */
export const etiquetaDeTienda = (t: Pick<Tienda, 'name' | 'branchNumber'>) => (t.branchNumber ? `${t.name} · ${t.branchNumber}` : t.name);

type Palabra = { original: string; norm: string };
const trozos = (texto: string): Palabra[] => (texto.match(/[\p{L}\p{N}]+/gu) ?? []).map((original) => ({ original, norm: normalizar(original).replace(/ /g, '') })).filter((p) => p.norm);

const ANTES_DEL_NUMERO = new Set(['tienda', 'tiendas', 'sucursal', 'sucursales', 'eco', 'numero', 'num', 'no']);
/** Entre la marca y la tienda: «Neto de la sucursal número 611». */
const DE_PASO = new Set([...PALABRAS_VACIAS, ...ANTES_DEL_NUMERO]);
/** Se dicen o no: «Av Robledal», «Col Las Naranjas». */
const OPCIONALES = new Set([...PALABRAS_VACIAS, 'av', 'avenida', 'col', 'colonia', 'p', 'v', 'jj', 'cdm']);
/** Lo que sigue ya no es el nombre de la tienda: «Neto 611 con Lourdes», «Neto y Miguel instala». */
const CORTE = new Set(['con', 'y', 'e', 'para', 'por']);
/** Solas no dicen cuál tienda es. */
const COMUNES = new Set(['san', 'santa', 'calle', 'norte', 'sur', 'oriente', 'poniente', 'centro', 'villa', 'plaza', 'parque', 'mercado', 'valle', 'ciudad', 'zona', 'rio']);
/** «Neto 16 cámaras» cuenta cámaras, no es la tienda 16. */
const UNIDAD = /^(camaras?|nodos?|metros?|mts?|m|piezas?|pzas?|equipos?|bocinas?|sensores|lectores|pesos|minutos|min|horas?|hrs|cables?|puntos?)$/;
const ES_NUMERO = /^\d{3,6}$/;

/** 3 igual · 2 suena igual · 1 una letra distinta en una palabra larga · 0 otra palabra. */
function empata(dicha: string, suya: string): number {
  if (dicha === suya) return 3;
  if (/\d/.test(dicha + suya) || dicha.length < 3 || suya.length < 3) return 0;
  const [a, b] = [sonido(dicha), sonido(suya)];
  if (a === b) return 2;
  return a.length >= 6 && b.length >= 6 && a[0] === b[0] && distancia(a, b) === 1 ? 1 : 0;
}

const PALABRAS = new Map<string, string[]>();
function palabrasDeTienda(nombre: string): string[] {
  let suyas = PALABRAS.get(nombre);
  if (!suyas) {
    const todas = trozos(nombre).map((p) => p.norm);
    const propias = todas.filter((w) => !OPCIONALES.has(w));
    suyas = propias.length ? propias : todas;
    if (PALABRAS.size > 5000) PALABRAS.clear();
    PALABRAS.set(nombre, suyas);
  }
  return suyas;
}

type Casadas<T> = { candidatas: T[]; dicho: string; nivel: number; completas: boolean };

/** Las tiendas cuyo nombre empieza a decirse en `desde`: gana la que más palabras seguidas tiene. */
function porNombre<T extends Tienda>(palabras: Palabra[], desde: number, tiendas: readonly T[]): Casadas<T> | null {
  const tramo = palabras.slice(desde, desde + 10);
  const corte = tramo.findIndex((p) => CORTE.has(p.norm));
  const dichas = (corte < 0 ? tramo : tramo.slice(0, corte)).filter((p) => !OPCIONALES.has(p.norm));
  if (!dichas.length) return null;
  const vistas: Array<{ t: T; n: number; nivel: number; completa: boolean }> = [];
  for (const t of tiendas) {
    const suyas = palabrasDeTienda(t.name);
    let mejor = { n: 0, nivel: 0, completa: false };
    for (let j = 0; j < suyas.length; j++) {
      let n = 0;
      let nivel = 3;
      while (n < dichas.length && j + n < suyas.length) {
        const c = empata(dichas[n]!.norm, suyas[j + n]!);
        if (!c) break;
        nivel = Math.min(nivel, c);
        n++;
      }
      const completa = n === suyas.length;
      if (!n || (!completa && suyas.slice(j, j + n).every((w) => COMUNES.has(w) || /^\d+$/.test(w)))) continue;
      if (n > mejor.n || (n === mejor.n && nivel > mejor.nivel)) mejor = { n, nivel, completa };
    }
    if (mejor.n) vistas.push({ t, ...mejor });
  }
  if (!vistas.length) return null;
  const largo = Math.max(...vistas.map((v) => v.n));
  const deEseLargo = vistas.filter((v) => v.n === largo);
  const claras = deEseLargo.filter((v) => v.nivel >= 2);
  const quedan = (claras.length ? claras : deEseLargo).sort((a, b) => Number(b.completa) - Number(a.completa) || b.nivel - a.nivel);
  const candidatas = quedan.map((v) => v.t);
  // Ocotepa y Ocotepan son dos tiendas: con una letra de diferencia el dictado no alcanza a distinguirlas.
  if (candidatas.length === 1) candidatas.push(...tiendas.filter((t) => t.id !== candidatas[0]!.id && casiIguales(t.name, candidatas[0]!.name)));
  return { candidatas, dicho: dichas.slice(0, largo).map((p) => p.original).join(' '), nivel: quedan[0]!.nivel, completas: quedan.every((v) => v.completa) };
}

function casiIguales(a: string, b: string): boolean {
  const [x, y] = [palabrasDeTienda(a), palabrasDeTienda(b)];
  return x.length === y.length && x.every((w, i) => empata(w, y[i]!) > 0);
}

/** El número dicho en `i`, si es de una tienda y no una cantidad ni una hora. */
function esNumeroDeTienda(palabras: Palabra[], i: number): boolean {
  if (!ES_NUMERO.test(palabras[i]?.norm ?? '') || UNIDAD.test(palabras[i + 1]?.norm ?? '')) return false;
  return !(palabras[i - 1]?.norm === 'las' && palabras[i - 2]?.norm === 'a');
}

/** Los números seguidos desde `i`: «611», «611 y 7301», «611, 7301 y 9318». */
function numerosDesde(palabras: Palabra[], i: number): number[] {
  const salida: number[] = [];
  for (let k = i; esNumeroDeTienda(palabras, k); ) {
    salida.push(k);
    k += 1;
    while (['y', 'la', 'e'].includes(palabras[k]?.norm ?? '')) k += 1;
  }
  return salida;
}

/** «Tekserve», «Textiles Marie Lou»: dónde termina el nombre del cliente si se dijo completo desde `i`. */
function finDelNombre(palabras: Palabra[], i: number, nombre: string): number | null {
  const suyas = trozos(nombre).map((p) => p.norm);
  return suyas.length && suyas.every((w, k) => palabras[i + k]?.norm === w) ? i + suyas.length : null;
}

/** Lo que dijeron de tiendas en un texto. `contesta`: es la respuesta a «¿a qué tienda van?» y puede ser solo «611». */
function leerTexto<T extends Tienda>(texto: string, tiendas: readonly T[], dueno: { id: number; name: string }, contesta: boolean, yaConMarca: boolean, sinResolver: boolean) {
  const palabras = trozos(texto);
  const marcas = MARCAS.filter((m) => normalizar(dueno.name).split(' ').includes(m.dueno)).map((m) => m.marca);
  const menciones: Array<MencionDeTienda<T>> = [];
  const agregar = (m: MencionDeTienda<T>) => {
    const ids = m.candidatas.map((t) => t.id).sort().join();
    if (ids && menciones.some((x) => x.candidatas.map((t) => t.id).sort().join() === ids)) return;
    menciones.push(m);
  };
  const conNumero = (n: string) => tiendas.filter((t) => t.branchNumber != null && t.branchNumber.replace(/^0+/, '') === n.replace(/^0+/, ''));
  const usados = new Set<number>();
  /** Desde la marca (o el inicio de una respuesta): número, nombre o los dos. */
  const leerDesde = (inicio: number): boolean => {
    let i = inicio;
    while (i < palabras.length && DE_PASO.has(palabras[i]!.norm) && !CORTE.has(palabras[i]!.norm)) i++;
    const numeros = numerosDesde(palabras, i);
    if (numeros.length) {
      for (const k of numeros) {
        if (usados.has(k)) continue;
        usados.add(k);
        const suya = conNumero(palabras[k]!.norm);
        // «611 Benito Luna»: el número es de Lago Azul. No se escoge por la persona.
        const nombre = numeros.length === 1 ? porNombre(palabras, k + 1, tiendas) : null;
        const otra = nombre && nombre.nivel >= 2 && nombre.completas && !nombre.candidatas.some((t) => suya.includes(t)) ? nombre.candidatas : [];
        agregar({ dicho: palabras[k]!.original, candidatas: [...suya, ...otra] });
      }
      return true;
    }
    const nombre = porNombre(palabras, i, tiendas);
    if (!nombre) return false;
    agregar({ dicho: nombre.dicho, candidatas: nombre.candidatas });
    return true;
  };

  let conMarca = false;
  let anclada = false;
  for (let i = 0; i < palabras.length; i++) {
    const fin = marcas.includes(palabras[i]!.norm) ? i + 1 : finDelNombre(palabras, i, dueno.name);
    if (fin == null) continue;
    conMarca = true;
    anclada = leerDesde(fin) || anclada;
  }
  // «La tienda 611»: con esa palabra antes el número basta, aunque no digan de qué cliente.
  for (let i = 1; i < palabras.length; i++) {
    if (!ANTES_DEL_NUMERO.has(palabras[i - 1]!.norm) || (palabras[i - 1]!.norm === 'no' && !conMarca)) continue;
    for (const k of numerosDesde(palabras, i)) {
      if (usados.has(k) || !conNumero(palabras[k]!.norm).length) continue;
      usados.add(k);
      anclada = true;
      agregar({ dicho: palabras[k]!.original, candidatas: conNumero(palabras[k]!.norm) });
    }
  }
  // «En Lago Azul, tienda Neto»: el nombre completo antes de la marca, después de decir a dónde.
  if (!anclada && (conMarca || (contesta && yaConMarca))) {
    for (let i = 1; i < palabras.length; i++) {
      const antes = palabras[i - 1]!.norm;
      const deLugar = ['en', 'de', 'tienda', 'sucursal'].includes(antes) || (antes === 'a' && /^(ve|vayan?|van?|ir|vamos|visitar?|traslad\w+)$/.test(palabras[i - 2]?.norm ?? ''));
      if (!deLugar) continue;
      const nombre = porNombre(palabras, i, tiendas);
      if (nombre && nombre.completas && nombre.nivel >= 2) {
        anclada = true;
        agregar({ dicho: nombre.dicho, candidatas: nombre.candidatas });
      }
    }
  }
  if (!anclada && contesta && yaConMarca && sinResolver && palabras.length <= 6) leerDesde(0);
  return { menciones, conMarca };
}

/** Entre las que estaban en duda, las que señala la respuesta («9318», «Benito Luna Centro · 9318», «la del centro»). */
function acotar<T extends Tienda>(respuesta: string, candidatas: readonly T[]): T[] {
  const palabras = trozos(respuesta);
  const porNumero = candidatas.filter((t) => t.branchNumber && palabras.some((p) => p.norm === t.branchNumber));
  if (porNumero.length) return porNumero;
  const comunes = palabrasDeTienda(candidatas[0]!.name).filter((w) => candidatas.every((t) => palabrasDeTienda(t.name).includes(w)));
  const puntos = candidatas.map((t) => ({ t, n: palabrasDeTienda(t.name).filter((w) => !comunes.includes(w) && palabras.some((p) => empata(p.norm, w) >= 2)).length }));
  const mejor = Math.max(...puntos.map((p) => p.n));
  return mejor ? puntos.filter((p) => p.n === mejor).map((p) => p.t) : [];
}

/**
 * Lo que el pedido completo dice de tiendas: el primer mensaje y lo que se contestó después. null si no habla de ninguna.
 * Con varios clientes de servicio, el que nombraron.
 */
export function leerTiendas<T extends Tienda>(mensajes: readonly string[], tiendas: readonly T[] | null | undefined): LecturaDeTiendas<T> | null {
  if (!tiendas?.length || !mensajes.length) return null;
  const porDueno = new Map<number, T[]>();
  for (const t of tiendas) porDueno.set(t.clientId, [...(porDueno.get(t.clientId) ?? []), t]);
  const lecturas: Array<LecturaDeTiendas<T>> = [];
  for (const [id, suyas] of porDueno) {
    if (suyas.length < MIN_TIENDAS) continue;
    const dueno = { id, name: suyas[0]!.clientName };
    let menciones: Array<MencionDeTienda<T>> = [];
    let conMarca = false;
    // Una respuesta puede traer varias, una por renglón («Lago Azul · 611», «Mañana»).
    const partes = mensajes.flatMap((m, orden) => (orden ? m.split('\n').filter((l) => l.trim()) : [m]).map((mensaje) => ({ mensaje, contesta: orden > 0 })));
    partes.forEach(({ mensaje, contesta }) => {
      if (contesta && menciones.length) {
        let acotada = false;
        menciones = menciones.map((m) => {
          if (m.candidatas.length < 2) return m;
          const quedan = acotar(mensaje, m.candidatas);
          if (!quedan.length || quedan.length === m.candidatas.length) return m;
          acotada = true;
          return { ...m, candidatas: quedan };
        });
        if (acotada) return;
      }
      const leido = leerTexto(mensaje, suyas, dueno, contesta, conMarca, !menciones.length || menciones.some((m) => m.candidatas.length !== 1));
      conMarca = conMarca || leido.conMarca;
      if (!leido.menciones.length) return;
      // «No, mejor a Benito Luna»: lo último corrige. Con varias tiendas en el pedido no se sabe cuál, y se conservan.
      menciones = contesta && menciones.length > 1 ? [...menciones.filter((m) => m.candidatas.length), ...leido.menciones] : leido.menciones;
    });
    if (menciones.length || conMarca) lecturas.push({ dueno, conMarca, menciones });
  }
  return lecturas.sort((a, b) => Number(b.conMarca) - Number(a.conMarca) || b.menciones.length - a.menciones.length)[0] ?? null;
}

/** ¿Este texto nombra al cliente de esas tiendas, por su nombre o por su marca? */
export function nombraAlDueno(texto: string | null | undefined, dueno: string): boolean {
  const suyo = normalizar(dueno).split(' ');
  const dichas = normalizar(texto).split(' ');
  return suyo.every((w) => dichas.includes(w)) || MARCAS.some((m) => suyo.includes(m.dueno) && dichas.includes(m.marca));
}

/**
 * La tienda de una actividad. null: no es de una tienda. `elegida`: sin duda. Si no, `entre` son las posibles (vacío: no
 * dijeron cuál o la que dijeron no está) y se pregunta.
 */
export function tiendaDeAccion<T extends Tienda>(
  accion: { cliente: string | null; sitio: string | null; titulo: string },
  lectura: LecturaDeTiendas<T> | null,
  unSoloTrabajo: boolean,
): { dueno: { id: number; name: string }; elegida: T | null; entre: T[]; dicho: string | null; fuera: boolean } | null {
  if (!lectura) return null;
  const { dueno, menciones } = lectura;
  const suya = [accion.cliente, accion.sitio, accion.titulo].some((t) => nombraAlDueno(t, dueno.name));
  if (accion.cliente && !nombraAlDueno(accion.cliente, dueno.name) && !suya) {
    // La IA a veces pone la tienda como cliente («Lago Azul»).
    const enCliente = menciones.some((m) => m.candidatas.some((t) => porNombre(trozos(accion.cliente!), 0, [t])));
    if (!enCliente) return null;
  }
  const todas = [...new Map(menciones.flatMap((m) => m.candidatas).map((t) => [t.id, t])).values()];
  let cual = menciones.length === 1 && (unSoloTrabajo || suya) ? menciones[0]! : null;
  if (!cual) {
    for (const texto of [accion.sitio, accion.cliente, accion.titulo]) {
      if (!texto) continue;
      const palabras = trozos(texto);
      const dichas = todas.filter((t) => palabras.some((p, i) => p.norm === t.branchNumber || (!OPCIONALES.has(p.norm) && porNombre(palabras, i, [t])?.completas)));
      const suyas = menciones.filter((m) => m.candidatas.some((t) => dichas.includes(t)));
      if (suyas.length === 1) cual = suyas[0]!;
      if (suyas.length) break;
    }
  }
  if (!cual && !suya && !unSoloTrabajo) return null;
  if (!cual && !menciones.length && !suya) return null;
  const entre = cual ? cual.candidatas : todas;
  const fuera = !menciones.length && FUERA_DE_TIENDA.test(normalizar(accion.sitio));
  return { dueno, fuera, elegida: entre.length === 1 ? entre[0]! : null, entre: entre.length === 1 ? [] : entre, dicho: cual?.dicho ?? null };
}
