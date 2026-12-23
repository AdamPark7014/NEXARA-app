/**
 * Lo que se está dibujando, antes de que quede: medidas elegidas de cada herramienta, a dónde llega el muro
 * y la vista previa de muros, figuras, puertas, escaleras y vacíos. La usan igual el dibujo 2D y la maqueta,
 * y el clic coloca exactamente lo que la vista previa enseñó.
 */
import { ALTURA_MURO_M, GROSOR_MURO_M, ajustarPunto, muroMasCercano, proponerAbertura, type HuecoNuevo, type Seleccion } from "./editor";
import { contornoLiso, puntoDentro } from "./curvas";
import { abrirCirculo, agregarFigura, agregarMarca, dibujoDeMarca, ladosDeMuroCircular, medidasDeFigura, puntosCirculo, puntosRectangulo, type FiguraComo, type FormaFigura } from "./figuras";
import { arcosPuerta, distancia, hojasPuerta, partesPuerta, type Abertura, type AperturaPuerta, type MaterialPiso, type Plano, type Punto } from "./plano";

/** Herramientas que dibujan una figura con medidas: se ponen con un clic o arrastrando. */
export type HerramientaFigura = "cuadrado" | "circulo" | "escalera" | "vacio";
export const DE_FIGURA: ReadonlySet<string> = new Set<HerramientaFigura>(["cuadrado", "circulo", "escalera", "vacio"]);
export const DE_HUECO: ReadonlySet<string> = new Set<Abertura["tipo"]>(["puerta", "ventana", "acceso"]);

/** Las medidas que se eligen en la barra de cada herramienta. */
export type OpcionesDibujo = {
  /** Largo exacto del siguiente muro. Sin dato, llega hasta donde se haga clic. */
  largoMuroM: number | null;
  figuraComo: FiguraComo;
  cuadrado: { anchoM: number; fondoM: number };
  diametroM: number;
  escalera: { anchoM: number; fondoM: number };
  vacio: { anchoM: number; fondoM: number };
  anchoHuecoM: Record<Abertura["tipo"], number>;
  apertura: AperturaPuerta;
  hojas: 1 | 2;
  piso: MaterialPiso;
};

export const OPCIONES_DIBUJO: OpcionesDibujo = {
  largoMuroM: null,
  figuraComo: "muros",
  cuadrado: { anchoM: 4, fondoM: 4 },
  diametroM: 4,
  escalera: { anchoM: 1.2, fondoM: 3.6 },
  vacio: { anchoM: 3, fondoM: 3 },
  anchoHuecoM: { puerta: 0.9, ventana: 1.2, acceso: 3 },
  apertura: "abatible",
  hojas: 1,
  piso: "concreto",
};

export const m2 = (n: number) => `${n.toFixed(2)} m`;

/**
 * A dónde llega el muro que empezó en `inicio`: al cursor, con su imán; o, si ya se escribió el largo, a esa
 * distancia exacta hacia donde apunta el cursor.
 */
export function finDeMuro(plano: Plano, inicio: Punto, cursor: Punto, o: { radio: number; libre?: boolean; largoM: number | null }): Punto {
  if (!o.largoM) return ajustarPunto(plano, cursor, { radio: o.radio, desde: inicio, libre: o.libre }).punto;
  const hacia = ajustarPunto(plano, cursor, { radio: 0, desde: inicio, libre: o.libre }).punto;
  const d = distancia(inicio, hacia);
  const largo = o.largoM / plano.escala.metrosPorPx;
  const u = d > 1e-6 ? { x: (hacia.x - inicio.x) / d, y: (hacia.y - inicio.y) / d } : { x: 1, y: 0 };
  return { x: inicio.x + u.x * largo, y: inicio.y + u.y * largo };
}

/** Menos que esto de arrastre (en px del plano, ya convertido) cuenta como clic: la figura sale con sus medidas escritas. */
const fueClic = (a: Punto, b: Punto | null, radio: number) => !b || distancia(a, b) <= radio * 0.6;

/** Los puntos de la figura: con las medidas escritas si fue un clic, o lo que se arrastró. */
export function puntosDeFigura(plano: Plano, h: HerramientaFigura, o: OpcionesDibujo, inicio: Punto, fin: Punto | null, radio: number): Punto[] {
  const k = plano.escala.metrosPorPx;
  const clic = fueClic(inicio, fin, radio);
  if (h === "circulo") {
    // El clic pone el centro; al arrastrar, el círculo crece desde ahí.
    const r = clic ? o.diametroM / 2 / k : distancia(inicio, fin!);
    return puntosCirculo(inicio, r, o.figuraComo === "muros" ? ladosDeMuroCircular(2 * r * k) : 32);
  }
  const { anchoM, fondoM } = o[h];
  return puntosRectangulo(inicio, clic ? { x: inicio.x + anchoM / k, y: inicio.y + fondoM / k } : fin!);
}

/** Pone la figura en el plano. */
export function colocarFigura(plano: Plano, h: HerramientaFigura, o: OpcionesDibujo, inicio: Punto, fin: Punto | null, radio: number): { plano: Plano; seleccion: Seleccion | null } {
  const puntos = puntosDeFigura(plano, h, o, inicio, fin, radio);
  if (h === "escalera" || h === "vacio") {
    const r = agregarMarca(plano, puntos, h);
    return { plano: r.plano, seleccion: r.marca ? { tipo: "marca", id: r.marca.id } : null };
  }
  return agregarFigura(plano, puntos, h as FormaFigura, o.figuraComo, { alturaM: o.figuraComo === "muros" ? alturaComun(plano) : 2.4, grosorM: GROSOR_MURO_M, piso: o.piso });
}

/** La altura que más se repite en los muros del plano: la figura nueva sale igual que lo ya dibujado. */
function alturaComun(plano: Plano): number {
  const cuenta = new Map<number, number>();
  for (const m of plano.muros) if (m.tipo === "muro") cuenta.set(m.alturaM, (cuenta.get(m.alturaM) ?? 0) + 1);
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ALTURA_MURO_M;
}

/**
 * Sobre qué muro caería el hueco, en qué punto y hacia qué lado abriría: el del cursor. En un muro circular,
 * `plano` ya trae el tramo recto donde cabe; en los demás es el mismo.
 */
export function lugarDeHueco(plano: Plano, tipo: Abertura["tipo"], o: OpcionesDibujo, cursor: Punto, maxPx: number): { plano: Plano; muroId: string; t: number; extra: HuecoNuevo } | null {
  const cerca = muroMasCercano(plano, cursor, maxPx);
  if (!cerca) return null;
  const { a, b } = cerca.muro;
  const lado = -(b.y - a.y) * (cursor.x - a.x) + (b.x - a.x) * (cursor.y - a.y);
  const listo = abrirCirculo(plano, cerca.muro.id, o.anchoHuecoM[tipo]);
  return { plano: listo, muroId: cerca.muro.id, t: listo === plano ? cerca.t : 0.5, extra: { anchoM: o.anchoHuecoM[tipo], apertura: o.apertura, hojas: o.hojas, sentido: lado >= 0 ? 1 : -1 } };
}

/* ── Vista previa ───────────────────────────────────────────────────────────────── */

export type TrazoPrevio = { puntos: Punto[]; cerrado?: boolean; clase: "muro" | "hueco" | "linea" | "arco" | "vidrio" };
export type Previa = { trazos: TrazoPrevio[]; textos: Array<{ en: Punto; texto: string; principal?: boolean; /** Hacia dónde se aparta del dibujo. */ hacia?: Punto }>; error?: string };

const medio = (a: Punto, b: Punto): Punto => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function arcoEnPuntos(eje: Punto, desde: Punto, hasta: Punto): Punto[] {
  const r = distancia(eje, desde);
  const a0 = Math.atan2(desde.y - eje.y, desde.x - eje.x);
  let da = Math.atan2(hasta.y - eje.y, hasta.x - eje.x) - a0;
  if (da > Math.PI) da -= 2 * Math.PI;
  if (da < -Math.PI) da += 2 * Math.PI;
  return Array.from({ length: 13 }, (_, i) => ({ x: eje.x + Math.cos(a0 + (da * i) / 12) * r, y: eje.y + Math.sin(a0 + (da * i) / 12) * r }));
}

/** El muro que se está trazando, con su largo. */
export function previaDeMuro(plano: Plano, inicio: Punto, fin: Punto): Previa {
  return { trazos: [{ puntos: [inicio, fin], clase: "muro" }], textos: [{ en: fin, texto: m2(distancia(inicio, fin) * plano.escala.metrosPorPx), principal: true }] };
}

/** La puerta, ventana o acceso sobre el muro, con su ancho y lo que queda de muro a cada lado. */
export function previaDeHueco(plano: Plano, tipo: Abertura["tipo"], o: OpcionesDibujo, cursor: Punto, maxPx: number): Previa | null {
  const lugar = lugarDeHueco(plano, tipo, o, cursor, maxPx);
  if (!lugar) return null;
  const muro = lugar.plano.muros.find((m) => m.id === lugar.muroId)!;
  const { abertura: h, error } = proponerAbertura(lugar.plano, lugar.muroId, lugar.t, tipo, lugar.extra);
  if (!h) return null;
  const k = plano.escala.metrosPorPx;
  const en = (t: number): Punto => ({ x: muro.a.x + (muro.b.x - muro.a.x) * t, y: muro.a.y + (muro.b.y - muro.a.y) * t });
  const a = en(h.desde);
  const b = en(h.hasta);
  const largoM = distancia(muro.a, muro.b) * k;
  const trazos: TrazoPrevio[] = [{ puntos: [a, b], clase: "hueco" }];
  if (tipo === "puerta") {
    const partes = partesPuerta(h, a, b);
    for (const hoja of hojasPuerta(h, a, b, (muro.grosorM * 0.8) / k)) trazos.push({ puntos: [hoja.a, hoja.b], clase: "linea" });
    for (const f of partes.fijos) trazos.push({ puntos: [f.a, f.b], clase: "vidrio" });
    for (const arco of arcosPuerta(h, a, b)) {
      // El eje es la bisagra: a un radio de las dos puntas del barrido.
      const eje = [partes.a, partes.b].find((e) => Math.abs(distancia(e, arco.desde) - arco.radio) < 1e-6 && Math.abs(distancia(e, arco.hasta) - arco.radio) < 1e-6) ?? partes.a;
      trazos.push({ puntos: arcoEnPuntos(eje, arco.desde, arco.hasta), clase: "arco" });
    }
  }
  const ancho = m2((h.hasta - h.desde) * largoM);
  // Las medidas van del lado contrario a donde abre la puerta; si ahí taparían una escalera o un mueble, del otro.
  const n = { x: -(muro.b.y - muro.a.y) / distancia(muro.a, muro.b), y: (muro.b.x - muro.a.x) / distancia(muro.a, muro.b) };
  const sitios: Previa["textos"] = [{ en: medio(a, b), texto: ancho, principal: true }];
  if (error) {
    const otra = plano.aberturas.find((o) => o.muroId === muro.id && o.desde < h.hasta && o.hasta > h.desde);
    const cual = otra?.tipo === "ventana" ? "una ventana" : otra?.tipo === "acceso" ? "un acceso" : "una puerta";
    sitios[0].texto = `${ancho} no cabe: ahí ya hay ${cual}`;
  } else if (!muro.circuloId) {
    // En un muro circular los extremos del tramo no le dicen nada a nadie.
    if (h.desde * largoM >= 0.05) sitios.push({ en: medio(muro.a, a), texto: m2(h.desde * largoM) });
    if ((1 - h.hasta) * largoM >= 0.05) sitios.push({ en: medio(b, muro.b), texto: m2((1 - h.hasta) * largoM) });
  }
  const estorbos = [...(plano.marcas ?? []), ...plano.obstaculos].map((o) => o.puntos);
  const tapados = (lado: number) => sitios.filter((t) => estorbos.some((e) => puntoDentro({ x: t.en.x + (n.x * lado * 0.6) / k, y: t.en.y + (n.y * lado * 0.6) / k }, e))).length;
  const contrario = tipo === "puerta" ? -h.sentido : -1;
  const lado = tapados(-contrario) < tapados(contrario) ? -contrario : contrario;
  const textos = sitios.map((t) => ({ ...t, hacia: { x: n.x * lado, y: n.y * lado } }));
  return { trazos, textos, ...(error ? { error } : {}) };
}

/** La figura con sus medidas: donde caería con un clic o como va quedando al arrastrar. */
export function previaDeFigura(plano: Plano, h: HerramientaFigura, o: OpcionesDibujo, inicio: Punto, fin: Punto | null, radio: number): Previa {
  const k = plano.escala.metrosPorPx;
  const puntos = puntosDeFigura(plano, h, o, inicio, fin, radio);
  const trazos: TrazoPrevio[] = [{ puntos: [...contornoLiso(puntos, h === "circulo" ? "circulo" : null)], cerrado: true, clase: (h === "cuadrado" || h === "circulo") && o.figuraComo === "muros" ? "muro" : "linea" }];
  const m = medidasDeFigura(puntos, h === "circulo" ? "circulo" : null, k);
  if (m?.tipo === "circulo") {
    const c = inicio;
    const r = m.diametroM / 2 / k;
    trazos.push({ puntos: [{ x: c.x - r, y: c.y }, { x: c.x + r, y: c.y }], clase: "arco" });
    return { trazos, textos: [{ en: c, texto: `Ø ${m2(m.diametroM)}`, principal: true }] };
  }
  if (h === "escalera" || h === "vacio") {
    const marca = agregarMarca(plano, puntos, h).marca;
    if (marca) {
      const d = dibujoDeMarca(marca, k);
      for (const [a, b] of d.lineas) trazos.push({ puntos: [a, b], clase: "arco" });
    }
  }
  if (m?.tipo !== "rectangulo") return { trazos, textos: [] };
  return {
    trazos,
    textos: [
      { en: medio(puntos[0], puntos[1]), texto: m2(m.anchoM), principal: true },
      { en: medio(puntos[1], puntos[2]), texto: m2(m.fondoM), principal: true, hacia: { x: puntos[1].x - puntos[0].x, y: puntos[1].y - puntos[0].y } },
    ],
  };
}
