"use client";

/**
 * Lienzo del plano (SVG en px del croquis): croquis de fondo, muros con sus huecos, puertas con su
 * giro, ventanas, obstáculos, cotas, etiquetas, conos DORI recortados por muros, cámaras con su
 * manija para apuntar y humanoides. Rueda = zoom; arrastrar el fondo = mover la vista.
 */
import { contornoLiso } from "@/lib/cctv/curvas";
import { clasificarRueda, factorDeRueda, type EstadoRueda } from "@/lib/cctv/gestos";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MutableRefObject, type PointerEvent as ReactPointerEvent } from "react";
import { equipoPorId, modeloPorId, type ModeloCamara, type ModeloEquipo, type TipoEquipo } from "@/lib/cctv/catalogo";
import {
  agregarAbertura,
  agregarArea,
  agregarCamara,
  agregarEquipo,
  agregarMueble,
  agregarMuro,
  agregarObstaculo,
  GROSOR_MURO_M,
  agregarPersona,
  ajustarPunto,
  apuntarCamara,
  avisoDeEquipo,
  limitesEnMetros,
  mover,
  moverExtremo,
  type Seleccion,
  type TipoElemento,
  actualizarCamara,
} from "@/lib/cctv/editor";
import {
  CAPAS_INICIALES,
  alternarEnGrupo,
  estaBloqueado,
  estaVisible,
  moverVarios,
  rumboConManija,
  seleccionEnRect,
  type CapasEditor,
} from "@/lib/cctv/seleccionMultiple";
import { etiquetaCono, hfovDeg, distanciaInclinadaM, ppm } from "@/lib/cctv/optica";
import { lugarParaCamara, moverCamaraPegada, moverEquipoPegado, pegarAMuros, RADIO_PEGADO_M, type Pegado } from "@/lib/cctv/pegado";
import { dirRumbo, distancia, rumboEntre, type Abertura, type MaterialPiso, type Plano, type Punto, type Tapa, type TipoMueble } from "@/lib/cctv/plano";
import { DE_FIGURA, DE_HUECO, OPCIONES_DIBUJO, colocarFigura, finDeMuro, lugarDeHueco, m2, previaDeFigura, previaDeHueco, previaDeMuro, type HerramientaFigura, type OpcionesDibujo, type Previa } from "@/lib/cctv/trazo";
import { claveEquipo } from "@/lib/cctv/medidas";
import { reescalar } from "@/lib/cctv/niveles";
import { COLOR_CABLE, type Conexion } from "@/lib/cctv/sistema";
import { camaraEnMetros, mejorNivelEn, type CamaraM, type PoligonoCobertura } from "@/lib/cctv/visibilidad";
import { COLOR_NIVEL, OPACIDAD_NIVEL } from "./colores";
import { MarcaSvg, MuroCurvoSvg, PreviaSvg, PuertaSvg, colorDeMuro, useMurosCurvos } from "./DibujosPlano";
import Navegacion, { ICONO } from "./Navegacion";
import { NOMBRE_MUEBLE, TIPO_ARRASTRE, leerArrastre } from "./PanelEquipos";
import { SimboloEquipo, colorPlanoEquipo } from "./SimboloEquipo";
import styles from "./editor.module.css";

export type Herramienta =
  | "seleccionar"
  | "muro"
  | "puerta"
  | "ventana"
  | "acceso"
  | "cuadrado"
  | "circulo"
  | "escalera"
  | "vacio"
  | "obstaculo"
  | "area"
  | "mueble"
  | "cota"
  | "etiqueta"
  | "camara"
  | "equipo"
  | "persona";

type Vista = { x: number; y: number; w: number; h: number };

type Arrastre =
  | { modo: "pan"; inicio: { x: number; y: number }; vista: Vista }
  | { modo: "mover"; sel: Seleccion; sels: Seleccion[]; ultimo: Punto; fusion: string; movido: boolean; agarre?: Punto }
  | { modo: "rect"; inicio: Punto }
  | { modo: "extremo"; muroId: string; extremo: "a" | "b"; fusion: string }
  | { modo: "apuntar"; camaraId: string; fusion: string }
  | { modo: "rotar"; camaraId: string; fusion: string }
  | { modo: "obstaculo"; inicio: Punto }
  | { modo: "area"; inicio: Punto }
  | { modo: "figura"; herramienta: HerramientaFigura; inicio: Punto }
  /** Con el dedo no hay cursor que anuncie dónde va: la puerta se recorre por el muro y queda al soltar. */
  | { modo: "hueco" };

const MOVIBLES: ReadonlySet<TipoElemento> = new Set(["muro", "camara", "persona", "etiqueta", "obstaculo", "cota", "area", "marca", "mueble", "equipo"]);

/** Tinte de cada piso en el dibujo 2D. */
const TINTE_PISO: Readonly<Record<MaterialPiso, string>> = {
  concreto: "#c9ccd0",
  madera: "#d9b78f",
  piedra: "#e8e6df",
  tecnico: "#b9bdc2",
  asfalto: "#8c8f94",
  pasto: "#b9c7a5",
};

const f1 = (n: number) => Math.round(n * 10) / 10;
const pts = (ps: readonly Punto[]) => ps.map((p) => `${f1(p.x)},${f1(p.y)}`).join(" ");

function vistaInicial(plano: Plano): Vista {
  if (plano.croquis) return { x: 0, y: 0, w: plano.croquis.anchoPx, h: plano.croquis.altoPx };
  // Los muros, las cámaras y hasta dónde llegan sus conos (las de fuera del edificio miran hacia afuera).
  const k = plano.escala.metrosPorPx;
  const conos = plano.camaras.flatMap((c) => {
    const h = Math.min((c.lentes[0] ? hfovDeg(c.lentes[0].optica) : null) ?? 90, 179);
    const r = c.rumboDeg + (c.lentes[0]?.desfaseRumboDeg ?? 0);
    return [r - h / 2, r, r + h / 2].map((a) => {
      const d = dirRumbo(a);
      return { x: c.pos.x + (d.x * c.distanciaM) / k, y: c.pos.y + (d.y * c.distanciaM) / k };
    });
  });
  const ps = [...plano.muros.flatMap((m) => [m.a, m.b]), ...plano.camaras.map((c) => c.pos), ...(plano.equipos ?? []).map((e) => e.pos), ...conos];
  if (ps.length) {
    const minX = Math.min(...ps.map((p) => p.x));
    const minY = Math.min(...ps.map((p) => p.y));
    const maxX = Math.max(...ps.map((p) => p.x));
    const maxY = Math.max(...ps.map((p) => p.y));
    const margen = Math.max(maxX - minX, maxY - minY) * 0.04 + 10;
    return { x: minX - margen, y: minY - margen, w: maxX - minX + 2 * margen, h: maxY - minY + 2 * margen };
  }
  return { x: 0, y: 0, w: 60 / k, h: 30 / k };
}

/**
 * Vista tras pellizcar: la escala sigue a la distancia entre los dedos y el punto del plano que
 * estaba bajo el punto medio se queda bajo el punto medio (que también puede moverse).
 */
export function vistaPellizcada(
  inicio: { dist: number; enPlano: Punto; centro: Punto; u: number; vista: Vista },
  medio: Punto,
  dist: number,
): Vista {
  const w = Math.min(Math.max((inicio.vista.w * inicio.dist) / dist, 20), 200_000);
  const f = inicio.vista.w / w;
  const h = inicio.vista.h / f;
  const u1 = inicio.u / f;
  const vc = { x: inicio.enPlano.x - (medio.x - inicio.centro.x) * u1, y: inicio.enPlano.y - (medio.y - inicio.centro.y) * u1 };
  return { x: vc.x - w / 2, y: vc.y - h / 2, w, h };
}

/** Acerca (f > 1) o aleja sin mover el centro de la vista. */
function acercarAlCentro(v: Vista, f: number): Vista {
  const w = Math.min(Math.max(v.w / f, 20), 200_000);
  const h = (v.h * w) / v.w;
  return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
}

/** El largo del muro elegido, a su lado y siempre derecho para leerlo. */
function EtiquetaLargo({ a, b, metros, u }: { a: Punto; b: Punto; metros: number; u: number }) {
  const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const giro = ang > 90 || ang <= -90 ? ang + 180 : ang;
  const texto = m2(metros);
  const w = texto.length * 6.4 + 12;
  return (
    <g transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) rotate(${giro}) scale(${u}) translate(0 -18)`} style={{ pointerEvents: "none" }}>
      <rect x={-w / 2} y={-9} width={w} height={18} rx={6} fill="var(--ui-brand)" />
      <text y={4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">
        {texto}
      </text>
    </g>
  );
}

export default function Lienzo({
  plano,
  seleccion,
  seleccionGrupo = [],
  herramienta,
  capas,
  capasBloqueo = CAPAS_INICIALES,
  tapas,
  coberturas,
  modeloNuevo,
  muebleNuevo = "escritorio",
  pisoNuevo = "concreto",
  equipoNuevo = null,
  numeroEquipo,
  conexiones,
  nivelId,
  onAplicar,
  onSeleccionar,
  onSeleccionGrupo,
  onAviso,
  onPedirMedida,
  onPedirTexto,
  onHerramienta,
  numeroNuevo,
  planoAbajo,
  opciones = OPCIONES_DIBUJO,
  onOpciones,
  alEnter,
}: {
  plano: Plano;
  seleccion: Seleccion | null;
  /** Selección múltiple (Shift+clic / rectángulo). */
  seleccionGrupo?: Seleccion[];
  herramienta: Herramienta;
  capas: { croquis: boolean; etiquetas: boolean; calor: boolean; cableado?: boolean; medidas?: boolean; conos?: boolean };
  capasBloqueo?: CapasEditor;
  tapas: readonly Tapa[];
  coberturas: ReadonlyMap<string, PoligonoCobertura[]>;
  modeloNuevo: ModeloCamara;
  muebleNuevo?: TipoMueble;
  pisoNuevo?: MaterialPiso;
  equipoNuevo?: ModeloEquipo | null;
  /** El siguiente número de ese tipo, entre todos los niveles. */
  numeroEquipo?: (t: TipoEquipo) => number;
  conexiones?: readonly Conexion[];
  nivelId?: string;
  onAplicar: (plano: Plano, opciones?: { seleccion?: Seleccion | null; fusion?: string }) => void;
  onSeleccionar: (s: Seleccion | null) => void;
  onSeleccionGrupo?: (sels: Seleccion[]) => void;
  onAviso: (texto: string) => void;
  onPedirMedida: (a: Punto, b: Punto) => void;
  onPedirTexto: (pos: Punto) => void;
  onHerramienta: (h: Herramienta) => void;
  /** Número de la siguiente cámara (sigue entre niveles). */
  numeroNuevo: number;
  /** Nivel de abajo para dibujarlo en gris (artboard 5). */
  planoAbajo?: Plano | null;
  /** Medidas de lo que se va a dibujar. */
  opciones?: OpcionesDibujo;
  onOpciones?: (cambios: Partial<OpcionesDibujo>) => void;
  /** Aquí se deja lo que hace Enter en el largo del muro. */
  alEnter?: MutableRefObject<(() => void) | null>;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const planoRef = useRef(plano);
  planoRef.current = plano;
  const [vista, setVista] = useState<Vista>(() => vistaInicial(plano));
  const [anchoPantalla, setAnchoPantalla] = useState(900);
  const [altoPantalla, setAltoPantalla] = useState(600);
  const [cursor, setCursor] = useState<Punto | null>(null);
  /** El último lugar del cursor en el plano: vale aunque el ratón ya esté en el campo de la medida. */
  const ultimoCursor = useRef<Punto | null>(null);
  /**
   * De dónde sale el muro que se traza. Si sale de uno recién puesto, sigue a su extremo aunque se le cambie
   * la medida; si ese se deshizo, se regresa a donde empezaba.
   */
  const [salida, setSalida] = useState<{ punto: Punto; muroId?: string } | null>(null);
  const inicioMuro = useMemo(() => (salida ? (plano.muros.find((m) => m.id === salida.muroId)?.b ?? salida.punto) : null), [salida, plano.muros]);
  const [inicioCota, setInicioCota] = useState<Punto | null>(null);
  const arrastre = useRef<Arrastre | null>(null);
  const [arrastrando, setArrastrando] = useState<Arrastre["modo"] | null>(null);
  const croquisPrevio = useRef(plano.croquis?.url ?? null);

  // Al cambiar de croquis, la vista se ajusta al nuevo.
  useEffect(() => {
    const url = plano.croquis?.url ?? null;
    if (url !== croquisPrevio.current) {
      croquisPrevio.current = url;
      setVista(vistaInicial(plano));
    }
  }, [plano]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const medir = () => {
      const r = svg.getBoundingClientRect();
      if (r.width > 0) setAnchoPantalla(r.width);
      if (r.height > 0) setAltoPantalla(r.height);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  /** Px del plano por px de pantalla (el SVG se ajusta con «meet»). */
  const u = Math.max(vista.w / anchoPantalla, vista.h / altoPantalla);
  const k = plano.escala.metrosPorPx;

  const aPlano = useCallback((clientX: number, clientY: number): Punto => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  // Rueda: zoom alrededor del cursor (listener no pasivo para poder frenar el scroll de la página).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const estadoRueda: EstadoRueda = { dosDedosHasta: 0 };
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      const tipo = clasificarRueda(e as WheelEvent & { wheelDeltaY?: number }, estadoRueda, performance.now());
      if (tipo === "dos-dedos") {
        // Dos dedos deslizan el dibujo; pellizcar o la rueda acercan.
        const caja = svg.getBoundingClientRect();
        setVista((v) => {
          const u = Math.max(v.w / Math.max(caja.width, 1), v.h / Math.max(caja.height, 1));
          return { ...v, x: v.x + e.deltaX * u, y: v.y + e.deltaY * u };
        });
        return;
      }
      const p = aPlano(e.clientX, e.clientY);
      const f = 1 / factorDeRueda(tipo, e.deltaY);
      setVista((v) => {
        const w = Math.min(Math.max(v.w / f, 20), 200_000);
        const h = (v.h * w) / v.w;
        return { x: p.x - ((p.x - v.x) * w) / v.w, y: p.y - ((p.y - v.y) * h) / v.h, w, h };
      });
    };
    svg.addEventListener("wheel", rueda, { passive: false });
    return () => svg.removeEventListener("wheel", rueda);
  }, [aPlano]);

  // Esc cancela el trazo en curso.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSalida(null);
        setInicioCota(null);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  useEffect(() => {
    setSalida(null);
    setInicioCota(null);
  }, [herramienta]);

  /** Dónde va a quedar pegada, mientras se arrastra. */
  const [pegadoAhora, setPegadoAhora] = useState<Pegado | null>(null);
  const altKey = useRef(false);
  /** De lejos, un metro son pocos píxeles: se da más margen para pegarse. */
  const radioIman = Math.max(RADIO_PEGADO_M, 18 * u * k);

  /** A cuánto de un muro se le pone una puerta. */
  const radioHueco = 18 * u;

  const ajustar = (p: Punto, desde?: Punto | null, libre = false, exceptoMuro?: string) =>
    ajustarPunto(planoRef.current, p, { radio: 10 * u, desde, libre, exceptoMuro }).punto;

  /** Pone el muro hasta `cursor`, o con el largo escrito hacia donde apunta, y sigue desde su extremo. */
  const ponerMuro = (cursorMuro: Punto, libre = false) => {
    const actual = planoRef.current;
    if (!inicioMuro) {
      setSalida({ punto: ajustar(cursorMuro, null, libre) });
      return;
    }
    const q = finDeMuro(actual, inicioMuro, cursorMuro, { radio: 10 * u, libre, largoM: opciones.largoMuroM });
    const r = agregarMuro(actual, inicioMuro, q);
    if (!r.muro) return;
    onAplicar(r.plano, { seleccion: { tipo: "muro", id: r.muro.id } });
    setSalida({ punto: inicioMuro, muroId: r.muro.id });
    if (opciones.largoMuroM) onOpciones?.({ largoMuroM: null });
    return q;
  };
  useEffect(() => {
    if (!alEnter) return;
    alEnter.current = () => {
      if (herramienta !== "muro" || !opciones.largoMuroM) return;
      if (!inicioMuro) {
        onAviso("Primero haz clic donde empieza el muro. Luego Enter lo pone con esa medida.");
        return;
      }
      const q = ponerMuro(ultimoCursor.current ?? { x: inicioMuro.x + 1 / k, y: inicioMuro.y });
      // Mientras no se mueva el cursor, el siguiente sigue derecho en vez de regresarse sobre este.
      if (q) ultimoCursor.current = { x: 2 * q.x - inicioMuro.x, y: 2 * q.y - inicioMuro.y };
      setCursor(null);
    };
    return () => {
      alEnter.current = null;
    };
  });

  const ponerHueco = (p: Punto) => {
    const actual = planoRef.current;
    const tipo = herramienta as Abertura["tipo"];
    const lugar = lugarDeHueco(actual, tipo, opciones, p, radioHueco);
    if (!lugar) {
      onAviso("Haz clic sobre un muro para poner el hueco.");
      return;
    }
    const r = agregarAbertura(lugar.plano, lugar.muroId, lugar.t, tipo, lugar.extra);
    if (r.error || !r.abertura) {
      onAviso(r.error ?? "No cupo el hueco en ese muro.");
      return;
    }
    onAplicar(r.plano, { seleccion: { tipo: "abertura", id: r.abertura.id } });
  };

  const objetivo = (e: ReactPointerEvent): { sel: Seleccion | null; manija: string | null } => {
    const el = (e.target as Element).closest?.("[data-sel],[data-manija]");
    const manija = el?.getAttribute("data-manija") ?? null;
    const raw = el?.closest("[data-sel]")?.getAttribute("data-sel") ?? null;
    if (!raw) return { sel: null, manija };
    const [tipo, ...resto] = raw.split(":");
    return { sel: { tipo: tipo as TipoElemento, id: resto.join(":") }, manija };
  };

  // Dos dedos (celular): pellizcar acerca o aleja alrededor del punto medio y arrastrar mueve la vista.
  // Con «meet», el punto del plano bajo un punto de pantalla c es centro + (c − centro de pantalla) · u.
  const dedos = useRef(new Map<number, Punto>());
  const pellizco = useRef<{ dist: number; enPlano: Punto; centro: Punto; u: number; vista: Vista } | null>(null);
  const medioYDistancia = () => {
    const [a, b] = [...dedos.current.values()];
    return { medio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1) };
  };
  const empezarPellizco = () => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return;
    arrastre.current = null;
    setArrastrando(null);
    const { medio, dist } = medioYDistancia();
    const centro = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const u0 = Math.max(vista.w / r.width, vista.h / r.height);
    const vc = { x: vista.x + vista.w / 2, y: vista.y + vista.h / 2 };
    pellizco.current = { dist, centro, u: u0, vista, enPlano: { x: vc.x + (medio.x - centro.x) * u0, y: vc.y + (medio.y - centro.y) * u0 } };
  };
  const moverPellizco = () => {
    const p = pellizco.current;
    if (!p) return;
    const { medio, dist } = medioYDistancia();
    setVista(vistaPellizcada(p, medio, dist));
  };

  const alPresionar = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dedos.current.size >= 2) {
        if (dedos.current.size === 2) empezarPellizco();
        return;
      }
    }
    if (e.button === 2) return;
    const p = aPlano(e.clientX, e.clientY);
    const actual = planoRef.current;
    const capturar = () => svgRef.current?.setPointerCapture(e.pointerId);
    if (e.button === 1) {
      arrastre.current = { modo: "pan", inicio: { x: e.clientX, y: e.clientY }, vista };
      setArrastrando("pan");
      capturar();
      return;
    }
    const libre = e.altKey;
    switch (herramienta) {
      case "seleccionar": {
        const { sel, manija } = objetivo(e);
        if (manija && sel) {
          if (estaBloqueado(sel, actual, capasBloqueo) || !estaVisible(sel, actual, capasBloqueo)) return;
          const fusion = `${manija}-${sel.id}-${Date.now()}`;
          if (manija === "apuntar") arrastre.current = { modo: "apuntar", camaraId: sel.id, fusion };
          else if (manija === "rotar") arrastre.current = { modo: "rotar", camaraId: sel.id, fusion };
          else arrastre.current = { modo: "extremo", muroId: sel.id, extremo: manija === "extremo-a" ? "a" : "b", fusion };
          setArrastrando(arrastre.current.modo);
          capturar();
          return;
        }
        if (sel) {
          if (estaBloqueado(sel, actual, capasBloqueo) || !estaVisible(sel, actual, capasBloqueo)) return;
          if (e.shiftKey) {
            const grupo = alternarEnGrupo(seleccionGrupo, sel);
            onSeleccionGrupo?.(grupo);
            onSeleccionar(grupo.find((s) => s.tipo === sel.tipo && s.id === sel.id) ?? grupo[0] ?? null);
            return;
          }
          const yaEnGrupo = seleccionGrupo.some((s) => s.tipo === sel.tipo && s.id === sel.id);
          const grupo = yaEnGrupo && seleccionGrupo.length > 1 ? [...seleccionGrupo] : [sel];
          onSeleccionar(sel);
          onSeleccionGrupo?.(grupo);
          if (MOVIBLES.has(sel.tipo)) {
            const pieza = sel.tipo === "camara" ? actual.camaras.find((c) => c.id === sel.id) : sel.tipo === "equipo" ? actual.equipos?.find((c) => c.id === sel.id && !c.gabineteId) : null;
            const movibles = grupo.filter((s) => MOVIBLES.has(s.tipo) && !estaBloqueado(s, actual, capasBloqueo));
            arrastre.current = {
              modo: "mover",
              sel,
              sels: movibles.length ? movibles : [sel],
              ultimo: p,
              fusion: `mover-${sel.id}-${Date.now()}`,
              movido: false,
              ...(pieza && movibles.length <= 1 ? { agarre: { x: pieza.pos.x - p.x, y: pieza.pos.y - p.y } } : {}),
            };
            setArrastrando("mover");
            capturar();
          }
          return;
        }
        onSeleccionar(null);
        onSeleccionGrupo?.([]);
        arrastre.current = { modo: "rect", inicio: p };
        setArrastrando("rect");
        capturar();
        return;
      }
      case "muro":
        ponerMuro(p, libre);
        return;
      case "puerta":
      case "ventana":
      case "acceso":
        if (e.pointerType === "touch") {
          arrastre.current = { modo: "hueco" };
          setCursor(p);
          setArrastrando("hueco");
          capturar();
          return;
        }
        ponerHueco(p);
        return;
      case "cuadrado":
      case "circulo":
      case "escalera":
      case "vacio":
        arrastre.current = { modo: "figura", herramienta, inicio: ajustar(p, null, libre) };
        setCursor(p);
        setArrastrando("figura");
        capturar();
        return;
      case "obstaculo":
        arrastre.current = { modo: "obstaculo", inicio: p };
        setArrastrando("obstaculo");
        capturar();
        return;
      case "area":
        arrastre.current = { modo: "area", inicio: p };
        setArrastrando("area");
        capturar();
        return;
      case "mueble": {
        const r = agregarMueble(actual, p, muebleNuevo);
        onAplicar(r.plano, { seleccion: { tipo: "mueble", id: r.mueble.id } });
        onHerramienta("seleccionar");
        return;
      }
      case "cota": {
        const q = ajustar(p, inicioCota, libre);
        if (!inicioCota) {
          setInicioCota(q);
          return;
        }
        setInicioCota(null);
        onPedirMedida(inicioCota, q);
        return;
      }
      case "etiqueta":
        onPedirTexto(p);
        return;
      case "camara": {
        const lugar = lugarParaCamara(actual, p, { libre: e.altKey, radioM: radioIman });
        const r = agregarCamara(actual, lugar.pos, modeloNuevo, { numero: numeroNuevo, nombre: `Cámara ${numeroNuevo}`, ...lugar.extra });
        onAplicar(r.plano, { seleccion: { tipo: "camara", id: r.camara.id } });
        onHerramienta("seleccionar");
        return;
      }
      case "equipo":
        if (equipoNuevo) colocarEquipo(p, equipoNuevo);
        onHerramienta("seleccionar");
        return;
      case "persona": {
        const nuevo = agregarPersona(actual, p);
        const persona = nuevo.personas[nuevo.personas.length - 1];
        onAplicar(nuevo, { seleccion: { tipo: "persona", id: persona.id } });
        return;
      }
    }
  };

  const alMover = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch" && dedos.current.has(e.pointerId)) {
      dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pellizco.current) return moverPellizco();
    }
    const a = arrastre.current;
    if (a?.modo === "pan") {
      const dx = (e.clientX - a.inicio.x) * u;
      const dy = (e.clientY - a.inicio.y) * u;
      setVista({ ...a.vista, x: a.vista.x - dx, y: a.vista.y - dy });
      return;
    }
    const p = aPlano(e.clientX, e.clientY);
    setCursor(p);
    ultimoCursor.current = p;
    altKey.current = e.altKey;
    if (!a) return;
    const actual = planoRef.current;
    if (a.modo === "rect") {
      return;
    }
    if (a.modo === "mover") {
      const delta = { x: p.x - a.ultimo.x, y: p.y - a.ultimo.y };
      if (!a.movido && Math.hypot(delta.x, delta.y) < 3 * u) return;
      a.movido = true;
      if (a.sels.length > 1) {
        a.ultimo = p;
        onAplicar(moverVarios(actual, a.sels, delta, capasBloqueo), { fusion: a.fusion });
        return;
      }
      if (a.agarre && (a.sel.tipo === "camara" || a.sel.tipo === "equipo")) {
        const destino = { x: p.x + a.agarre.x, y: p.y + a.agarre.y };
        const r = a.sel.tipo === "camara" ? moverCamaraPegada(actual, a.sel.id, destino, { radioM: radioIman, libre: e.altKey }) : moverEquipoPegado(actual, a.sel.id, destino, { radioM: radioIman, libre: e.altKey });
        setPegadoAhora(r.pegado);
        onAplicar(r.plano, { fusion: a.fusion });
        return;
      }
      a.ultimo = p;
      onAplicar(mover(actual, a.sel, delta), { fusion: a.fusion });
    } else if (a.modo === "extremo") {
      const q = ajustar(p, null, e.altKey, a.muroId);
      onAplicar(moverExtremo(actual, a.muroId, a.extremo, q), { fusion: a.fusion });
    } else if (a.modo === "rotar") {
      const cam = actual.camaras.find((c) => c.id === a.camaraId);
      if (cam) {
        const libre = rumboEntre(cam.pos, p);
        onAplicar(actualizarCamara(actual, a.camaraId, { rumboDeg: rumboConManija(cam.rumboDeg, libre, e.shiftKey) }), { fusion: a.fusion });
      }
    } else if (a.modo === "apuntar") {
      onAplicar(apuntarCamara(actual, a.camaraId, p), { fusion: a.fusion });
    }
  };

  const alSoltar = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch") {
      dedos.current.delete(e.pointerId);
      if (pellizco.current) {
        // Al levantar un dedo termina el pellizco; el que queda no arrastra nada.
        if (dedos.current.size < 2) pellizco.current = null;
        return;
      }
    }
    const a = arrastre.current;
    arrastre.current = null;
    setArrastrando(null);
    setPegadoAhora(null);
    if (a?.modo === "rect") {
      const p = aPlano(e.clientX, e.clientY);
      const en = seleccionEnRect(planoRef.current, a.inicio, p, capasBloqueo);
      onSeleccionGrupo?.(en);
      onSeleccionar(en[0] ?? null);
      return;
    }
    if (a?.modo === "obstaculo") {
      const p = aPlano(e.clientX, e.clientY);
      const r = agregarObstaculo(planoRef.current, a.inicio, p);
      if (r.obstaculo) onAplicar(r.plano, { seleccion: { tipo: "obstaculo", id: r.obstaculo.id } });
    }
    if (a?.modo === "hueco" && e.type !== "pointercancel") {
      ponerHueco(aPlano(e.clientX, e.clientY));
      setCursor(null);
    }
    if (a?.modo === "figura" && e.type !== "pointercancel") {
      const p = aPlano(e.clientX, e.clientY);
      // Con el imán, la esquina contraria también cae en el extremo de un muro.
      const fin = a.herramienta === "circulo" || distancia(p, a.inicio) < 10 * u ? p : ajustar(p, null, e.altKey);
      const r = colocarFigura(planoRef.current, a.herramienta, opciones, a.inicio, fin, 10 * u);
      if (r.seleccion) onAplicar(r.plano, { seleccion: r.seleccion });
      if (e.pointerType === "touch") setCursor(null);
    }
    if (a?.modo === "area") {
      const r = agregarArea(planoRef.current, a.inicio, aPlano(e.clientX, e.clientY), pisoNuevo);
      if (r.area) onAplicar(r.plano, { seleccion: { tipo: "area", id: r.area.id } });
    }
  };

  const colocarEquipo = (p: Punto, modelo: ModeloEquipo) => {
    const r = agregarEquipo(planoRef.current, p, modelo, numeroEquipo?.(modelo.tipo) ?? 1);
    onAplicar(r.plano, { seleccion: { tipo: "equipo", id: r.equipo.id } });
    const texto = avisoDeEquipo(r.plano, r.equipo);
    if (texto) onAviso(texto);
  };

  /** Un equipo soltado desde el panel de la izquierda. */
  const alSoltarEquipo = (e: DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    const dato = leerArrastre(e.dataTransfer.getData(TIPO_ARRASTRE));
    if (!dato) return;
    const p = aPlano(e.clientX, e.clientY);
    if (dato.clase === "camara") {
      const m = modeloPorId(dato.id);
      if (!m) return;
      const lugar = lugarParaCamara(planoRef.current, p, { libre: e.altKey, radioM: radioIman });
      const r = agregarCamara(planoRef.current, lugar.pos, m, { numero: numeroNuevo, nombre: `Cámara ${numeroNuevo}`, ...lugar.extra });
      onAplicar(r.plano, { seleccion: { tipo: "camara", id: r.camara.id } });
    } else if (dato.clase === "equipo") {
      const m = equipoPorId(dato.id);
      if (m) colocarEquipo(p, m);
    } else {
      const r = agregarMueble(planoRef.current, p, dato.id);
      onAplicar(r.plano, { seleccion: { tipo: "mueble", id: r.mueble.id } });
    }
  };

  /* ── Lo que se dibuja ── */

  const muroDe = useMemo(() => new Map(plano.muros.map((m) => [m.id, m])), [plano.muros]);

  // Tramos llenos de cada muro (en px) para dibujar los huecos.
  const { curvos, rachas } = useMurosCurvos(plano);
  const tramos = useMemo(() => {
    const porMuro = new Map<string, Array<{ a: Punto; b: Punto }>>();
    for (const t of tapas) {
      const m = muroDe.get(t.origen);
      if (!m || t.baseM !== 0 || Math.abs(t.topeM - m.alturaM) > 1e-6) continue;
      const lista = porMuro.get(m.id) ?? [];
      lista.push({ a: { x: t.a.x / k, y: t.a.y / k }, b: { x: t.b.x / k, y: t.b.y / k } });
      porMuro.set(m.id, lista);
    }
    return porMuro;
  }, [tapas, muroDe, k]);

  const camarasM = useMemo(() => {
    const m = new Map<string, CamaraM>();
    for (const c of plano.camaras) {
      const cm = camaraEnMetros(c, plano.escala);
      if (cm) m.set(c.id, cm);
    }
    return m;
  }, [plano.camaras, plano.escala]);

  const calor = useMemo(() => {
    if (!capas.calor) return null;
    const lim = limitesEnMetros(plano);
    if (!lim) return null;
    const area = (lim.max.x - lim.min.x) * (lim.max.y - lim.min.y);
    const celda = Math.max(0.5, Math.sqrt(area / 12_000));
    const cams = [...camarasM.values()];
    const celdas: Array<{ x: number; y: number; nivel: keyof typeof COLOR_NIVEL }> = [];
    for (let y = lim.min.y; y < lim.max.y; y += celda) {
      for (let x = lim.min.x; x < lim.max.x; x += celda) {
        const n = mejorNivelEn(cams, tapas, { x: x + celda / 2, y: y + celda / 2 });
        if (n) celdas.push({ x, y, nivel: n });
      }
    }
    return { celdas, celda };
  }, [capas.calor, plano, camarasM, tapas]);

  const selId = seleccion?.id;
  const enGrupo = (tipo: TipoElemento, id: string) => seleccionGrupo.some((s) => s.tipo === tipo && s.id === id);
  const esSel = (tipo: TipoElemento, id: string) => enGrupo(tipo, id) || (seleccion?.tipo === tipo && selId === id);
  const camaraSel = seleccion?.tipo === "camara" ? plano.camaras.find((c) => c.id === selId) : undefined;
  const muroSel = seleccion?.tipo === "muro" ? muroDe.get(selId ?? "") : undefined;
  const rectPreview =
    arrastrando === "rect" && arrastre.current?.modo === "rect" && cursor
      ? {
          x: Math.min(arrastre.current.inicio.x, cursor.x),
          y: Math.min(arrastre.current.inicio.y, cursor.y),
          w: Math.abs(cursor.x - arrastre.current.inicio.x),
          h: Math.abs(cursor.y - arrastre.current.inicio.y),
        }
      : null;

  // Paso de la retícula: 1 m, o 5 m cuando 1 m queda en menos de 8 px de pantalla.
  const pasoGrid = (1 / k) / u < 8 ? 5 / k : 1 / k;
  const previa: Previa | null = (() => {
    if (herramienta === "muro") {
      // Con el largo escrito se sigue viendo aunque el ratón esté en el campo.
      const hacia = cursor ?? (opciones.largoMuroM ? ultimoCursor.current : null);
      return inicioMuro && hacia ? previaDeMuro(plano, inicioMuro, finDeMuro(plano, inicioMuro, hacia, { radio: 10 * u, libre: altKey.current, largoM: opciones.largoMuroM })) : null;
    }
    if (!cursor) return null;
    if (DE_HUECO.has(herramienta)) return previaDeHueco(plano, herramienta as Abertura["tipo"], opciones, cursor, radioHueco);
    if (!DE_FIGURA.has(herramienta)) return null;
    const enCurso = arrastrando === "figura" && arrastre.current?.modo === "figura" ? arrastre.current : null;
    if (!enCurso) return previaDeFigura(plano, herramienta as HerramientaFigura, opciones, ajustar(cursor, null, altKey.current), null, 10 * u);
    const fin = enCurso.herramienta === "circulo" || distancia(cursor, enCurso.inicio) < 10 * u ? cursor : ajustar(cursor, null, altKey.current);
    return previaDeFigura(plano, enCurso.herramienta, opciones, enCurso.inicio, fin, 10 * u);
  })();
  const imanVisible = pegadoAhora ?? (cursor && herramienta === "camara" && !altKey.current ? pegarAMuros(plano, cursor, { radioM: radioIman }) : null);
  const previewCota = cursor && inicioCota ? ajustar(cursor, inicioCota) : null;
  const ob = (arrastrando === "obstaculo" || arrastrando === "area") && (arrastre.current?.modo === "obstaculo" || arrastre.current?.modo === "area") && cursor ? arrastre.current.inicio : null;

  const cursorCss =
    arrastrando === "pan"
      ? "grabbing"
      : arrastrando === "rect"
        ? "crosshair"
        : herramienta === "seleccionar"
          ? "default"
          : herramienta === "camara" || herramienta === "persona" || herramienta === "etiqueta" || herramienta === "mueble"
            ? "copy"
            : "crosshair";

  // Barra de escala: el largo «redondo» (1, 2, 5, 10, 20, 50 m…) que ocupa entre 70 y 170 px de pantalla.
  const metrosPorPantalla = u * k;
  const largoBarra = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find((m) => m / metrosPorPantalla >= 70) ?? 1000;
  const anchoBarra = largoBarra / metrosPorPantalla;

  return (
    <>
    <div className={styles.escalaNorte} aria-hidden="true">
      <span className={styles.norte} style={{ transform: `rotate(${plano.norteDeg}deg)` }} title="Norte">
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M12 2l5 14-5-3-5 3z" fill="var(--ui-fg)" />
          <text x="12" y="23" textAnchor="middle" fontSize="7" fontWeight="700" fill="var(--ui-fg)">N</text>
        </svg>
      </span>
      <span className={styles.barraEscala}>
        <span style={{ width: anchoBarra }} />
        <b>{largoBarra < 1 ? `${largoBarra * 100} cm` : `${largoBarra} m`}</b>
      </span>
    </div>
    <Navegacion
      lugar="abajo"
      botones={[
        { etiqueta: "Alejar", icono: ICONO.menos, accion: () => setVista((v) => acercarAlCentro(v, 0.8)) },
        { etiqueta: "Acercar", icono: ICONO.mas, accion: () => setVista((v) => acercarAlCentro(v, 1.25)) },
        { etiqueta: "Encuadrar todo", icono: ICONO.encuadrar, accion: () => setVista(vistaInicial(plano)) },
      ]}
    />
    <svg
      ref={svgRef}
      data-lienzo-foco
      tabIndex={0}
      className={styles.lienzo}
      viewBox={`${vista.x} ${vista.y} ${vista.w} ${vista.h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ cursor: cursorCss }}
      onPointerDown={alPresionar}
      onPointerMove={alMover}
      onPointerUp={alSoltar}
      onPointerCancel={alSoltar}
      onPointerLeave={() => setCursor(null)}
      onDoubleClick={() => setSalida(null)}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={alSoltarEquipo}
      role="application"
      aria-label="Plano del sitio: muros, cámaras y su cobertura"
    >
      <defs>
        <pattern id="cctv-reticula" width={pasoGrid} height={pasoGrid} patternUnits="userSpaceOnUse">
          <path d={`M ${pasoGrid} 0 L 0 0 0 ${pasoGrid}`} fill="none" stroke="var(--ui-border)" strokeWidth={u} />
        </pattern>
      </defs>
      <rect x={vista.x - vista.w} y={vista.y - vista.h} width={vista.w * 3} height={vista.h * 3} fill="url(#cctv-reticula)" />

      {plano.croquis && capas.croquis ? (
        <image
          href={plano.croquis.url}
          x={0}
          y={0}
          width={plano.croquis.anchoPx}
          height={plano.croquis.altoPx}
          opacity={plano.croquis.opacidad}
          preserveAspectRatio="none"
          style={{ pointerEvents: "none", filter: plano.croquis.invertido ? "invert(1) hue-rotate(180deg)" : undefined }}
        />
      ) : null}

      {(plano.areas ?? []).map((a) => (
        <polygon
          key={a.id}
          data-sel={`area:${a.id}`}
          points={pts(contornoLiso(a.puntos, a.forma))}
          fill={TINTE_PISO[a.piso]}
          fillOpacity={0.4}
          stroke={esSel("area", a.id) ? "var(--ui-brand)" : TINTE_PISO[a.piso]}
          strokeWidth={(esSel("area", a.id) ? 2.5 : 1) * u}
        />
      ))}

      {/* El nivel de abajo, en gris, para calcar encima (los croquis comparten origen y se pasa por metros). */}
      {planoAbajo
        ? planoAbajo.muros.map((m) => {
            const a = reescalar(m.a, planoAbajo, plano);
            const b = reescalar(m.b, planoAbajo, plano);
            return (
              <line
                key={`abajo-${m.id}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--ui-fg-4)"
                strokeOpacity={0.55}
                strokeWidth={Math.max(m.grosorM / k, 2 * u)}
                strokeDasharray={`${6 * u} ${4 * u}`}
                style={{ pointerEvents: "none" }}
              />
            );
          })
        : null}

      {calor
        ? calor.celdas.map((c, i) => (
            <rect key={i} x={c.x / k} y={c.y / k} width={calor.celda / k} height={calor.celda / k} fill={COLOR_NIVEL[c.nivel]} fillOpacity={0.45} style={{ pointerEvents: "none" }} />
          ))
        : null}

      {/* Conos: los demás primero, la seleccionada encima. */}
      <g style={{ pointerEvents: "none" }}>
        {[...plano.camaras]
          .filter((c) => capas.conos !== false || c.id === selId)
          .sort((a, b) => Number(a.id === selId) - Number(b.id === selId))
          .flatMap((c) =>
            (coberturas.get(c.id) ?? []).map((pol, i) => (
              <polygon
                key={`${c.id}-${i}`}
                points={pts(pol.puntos.map((p) => ({ x: p.x / k, y: p.y / k })))}
                fill={COLOR_NIVEL[pol.nivel]}
                fillOpacity={c.id === selId ? OPACIDAD_NIVEL[pol.nivel] + 0.16 : OPACIDAD_NIVEL[pol.nivel]}
              />
            )),
          )}
      </g>

      {(plano.marcas ?? []).map((m) => (
        <g key={m.id} data-sel={`marca:${m.id}`}>
          <title>{m.nombre?.trim() || (m.tipo === "escalera" ? "Escalera" : "Vacío")}</title>
          <MarcaSvg marca={m} metrosPorPx={k} u={u} color={esSel("marca", m.id) ? "var(--ui-brand)" : "var(--ui-fg-2)"} elegida={esSel("marca", m.id)} />
        </g>
      ))}

      {plano.obstaculos.map((o) => (
        <polygon
          key={o.id}
          data-sel={`obstaculo:${o.id}`}
          points={pts(contornoLiso(o.puntos, o.forma))}
          fill="var(--ui-neutral-bg)"
          stroke={esSel("obstaculo", o.id) ? "var(--ui-brand)" : "var(--ui-neutral)"}
          strokeWidth={(esSel("obstaculo", o.id) ? 2.5 : 1.2) * u}
        />
      ))}

      {rachas.map((r) => (
        <g key={r.ids[0]} data-sel={`muro:${r.ids[0]}`}>
          <MuroCurvoSvg racha={r} grosor={Math.max(r.muro.grosorM / k, 2.5 * u)} color={muroSel && r.muro.circuloId === muroSel.circuloId ? "var(--ui-brand)" : colorDeMuro(r.muro)} u={u} punteado={r.muro.tipo !== "muro"} />
        </g>
      ))}

      {plano.muros.map((m) => {
        if (curvos.has(m.id)) return null;
        const sel = esSel("muro", m.id) || Boolean(m.circuloId && m.circuloId === muroSel?.circuloId);
        const grosor = Math.max(m.grosorM / k, 2.5 * u);
        if (m.tipo !== "muro") {
          return (
            <line
              key={m.id}
              data-sel={`muro:${m.id}`}
              x1={m.a.x}
              y1={m.a.y}
              x2={m.b.x}
              y2={m.b.y}
              stroke={sel ? "var(--ui-brand)" : m.tipo === "vidrio" ? "var(--ui-info)" : "var(--ui-neutral)"}
              strokeWidth={grosor}
              strokeDasharray={`${6 * u} ${4 * u}`}
            />
          );
        }
        return (
          <g key={m.id} data-sel={`muro:${m.id}`}>
            {/* Franja ancha invisible para que el clic atine. */}
            <line x1={m.a.x} y1={m.a.y} x2={m.b.x} y2={m.b.y} stroke="transparent" strokeWidth={Math.max(grosor, 12 * u)} />
            {(tramos.get(m.id) ?? []).map((t, i) => (
              <line
                key={i}
                x1={t.a.x}
                y1={t.a.y}
                x2={t.b.x}
                y2={t.b.y}
                stroke={sel ? "var(--ui-brand)" : m.alturaM >= 4 ? "#3a4150" : "#5b6272"}
                strokeWidth={grosor}
                strokeLinecap={m.circuloId ? "butt" : "square"}
              />
            ))}
          </g>
        );
      })}

      {plano.aberturas.map((ab) => {
        const m = muroDe.get(ab.muroId);
        if (!m) return null;
        const en = (t: number) => ({ x: m.a.x + (m.b.x - m.a.x) * t, y: m.a.y + (m.b.y - m.a.y) * t });
        const a = en(ab.desde);
        const b = en(ab.hasta);
        const sel = esSel("abertura", ab.id);
        const color = sel ? "var(--ui-brand)" : "var(--ui-fg-3)";
        if (ab.tipo === "acceso" || ab.tipo === "ventana") {
          return (
            <g key={ab.id} data-sel={`abertura:${ab.id}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={12 * u} />
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={ab.tipo === "ventana" ? (sel ? "var(--ui-brand)" : "var(--ui-info)") : color}
                strokeWidth={(ab.tipo === "ventana" ? 3 : 1.5) * u}
                strokeDasharray={ab.tipo === "acceso" ? `${4 * u} ${3 * u}` : undefined}
              />
            </g>
          );
        }
        return (
          <g key={ab.id} data-sel={`abertura:${ab.id}`}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={12 * u} />
            <PuertaSvg abertura={ab} a={a} b={b} grosorMuro={m.grosorM / k} u={u} color={color} colorBarrido="var(--ui-fg-4)" />
          </g>
        );
      })}

      {plano.cotas.map((c) => {
        const mx = (c.a.x + c.b.x) / 2;
        const my = (c.a.y + c.b.y) / 2;
        const ang = (Math.atan2(c.b.y - c.a.y, c.b.x - c.a.x) * 180) / Math.PI;
        const giro = ang > 90 || ang < -90 ? ang + 180 : ang;
        return (
          <g key={c.id} data-sel={`cota:${c.id}`}>
            <line x1={c.a.x} y1={c.a.y} x2={c.b.x} y2={c.b.y} stroke="transparent" strokeWidth={10 * u} />
            <line x1={c.a.x} y1={c.a.y} x2={c.b.x} y2={c.b.y} stroke={esSel("cota", c.id) ? "var(--ui-brand)" : "#b07a1a"} strokeWidth={1.2 * u} />
            <circle cx={c.a.x} cy={c.a.y} r={2.5 * u} fill="#b07a1a" />
            <circle cx={c.b.x} cy={c.b.y} r={2.5 * u} fill="#b07a1a" />
            {c.texto ? (
              <text x={mx} y={my - 5 * u} fontSize={12 * u} fontWeight={600} fill="#8a5a06" textAnchor="middle" transform={`rotate(${giro} ${mx} ${my})`}>
                {c.texto}
              </text>
            ) : null}
          </g>
        );
      })}

      {capas.etiquetas
        ? plano.etiquetas.map((e) => (
            <text
              key={e.id}
              data-sel={`etiqueta:${e.id}`}
              x={e.pos.x}
              y={e.pos.y}
              fontSize={(e.tamano ?? 14) * u}
              fontWeight={600}
              fill={esSel("etiqueta", e.id) ? "var(--ui-brand-text)" : "var(--ui-fg-2)"}
              textAnchor="middle"
              style={{ userSelect: "none" }}
            >
              {e.texto}
            </text>
          ))
        : null}

      {(plano.muebles ?? []).map((m) => (
        <g key={m.id} data-sel={`mueble:${m.id}`} transform={`translate(${m.pos.x} ${m.pos.y}) scale(${u})`} opacity={esSel("mueble", m.id) ? 1 : 0.55}>
          <title>{NOMBRE_MUEBLE[m.tipo]}</title>
          <rect x={-8} y={-8} width={16} height={16} rx={3} fill="var(--ui-surface)" stroke={esSel("mueble", m.id) ? "var(--ui-brand)" : "var(--ui-fg-4)"} strokeWidth={esSel("mueble", m.id) ? 2.5 : 1.4} />
          <text y={3.5} fontSize={9.5} fontWeight={700} textAnchor="middle" fill="var(--ui-fg-2)" style={{ userSelect: "none" }}>
            {NOMBRE_MUEBLE[m.tipo].charAt(0)}
          </text>
        </g>
      ))}

      {/* Por dónde corre el cable: sale de la revisión del sistema, no se dibuja a mano. */}
      {capas.cableado !== false
        ? (conexiones ?? [])
            .filter((c) => c.nivelId === nivelId)
            .map((c) => (
              <polyline
                key={c.id}
                points={c.ruta.map((q) => `${f1(q.x / k)},${f1(q.y / k)}`).join(" ")}
                fill="none"
                stroke={COLOR_CABLE[c.clase]}
                strokeWidth={1.6 * u}
                strokeLinejoin="round"
                strokeOpacity={0.85}
                style={{ pointerEvents: "none" }}
              />
            ))
        : null}

      {(plano.equipos ?? []).map((e) =>
        (e.tipo === "sirena" || e.tipo === "sismica") && e.datos.alcanceM && (capas.medidas || esSel("equipo", e.id)) ? (
          <circle key={`alc-${e.id}`} cx={e.pos.x} cy={e.pos.y} r={e.datos.alcanceM / k} fill="#d13f3f" fillOpacity={esSel("equipo", e.id) ? 0.12 : 0.05} stroke="#d13f3f" strokeOpacity={0.5} strokeWidth={1.2 * u} style={{ pointerEvents: "none" }} />
        ) : null,
      )}
      {(plano.equipos ?? [])
        .filter((e) => !e.gabineteId)
        .map((e) => {
          const color = colorPlanoEquipo(e.tipo);
          const clave = claveEquipo(e);
          return (
            <g key={e.id} data-sel={`equipo:${e.id}`} transform={`translate(${e.pos.x} ${e.pos.y}) scale(${u})`} style={{ cursor: herramienta === "seleccionar" ? "move" : undefined }}>
              <title>{`${clave} · ${e.nombre}`}</title>
              {esSel("equipo", e.id) ? <circle r={19} fill="var(--ui-brand)" opacity={0.22} /> : null}
              <SimboloEquipo tipo={e.tipo} color={color} />
              <rect x={-clave.length * 3.3 - 6} y={15} width={clave.length * 6.6 + 12} height={16} rx={8} fill={color} />
              <text y={26.6} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fff" style={{ userSelect: "none" }}>
                {clave}
              </text>
            </g>
          );
        })}

      {plano.personas.map((h) => {
        const sel = esSel("persona", h.id);
        return (
          <g key={h.id} data-sel={`persona:${h.id}`} transform={`translate(${h.pos.x} ${h.pos.y}) scale(${u})`}>
            <circle r={9} fill="var(--ui-surface)" stroke={sel ? "var(--ui-brand)" : "var(--ui-info)"} strokeWidth={sel ? 3 : 2} />
            <circle cy={-2.2} r={2.3} fill="var(--ui-info-text)" />
            <path d="M -3.4 4.4 Q 0 -0.8 3.4 4.4 Z" fill="var(--ui-info-text)" />
          </g>
        );
      })}

      {/* «14 m · 109 PPM · Observación» al final de cada cono (la seleccionada lleva la suya, más grande).
          Como en un mapa, cada etiqueta busca lugar libre a lo largo de su cono; si no cabe, cede (al
          alejar quedan menos y al acercar vuelven). Solo a pedido: con muchas cámaras tapan el plano. */}
      {capas.medidas
        ? (() => {
            type Caja = { x: number; y: number; w: number; h: number };
            const puestas: Caja[] = [];
            const choca = (r: Caja) => puestas.some((p) => Math.abs(p.x - r.x) * 2 < p.w + r.w && Math.abs(p.y - r.y) * 2 < p.h + r.h);
            if (camaraSel) {
              const d = dirRumbo(camaraSel.rumboDeg + (camaraSel.lentes[0]?.desfaseRumboDeg ?? 0));
              const largo = camaraSel.distanciaM / k + 18 * u;
              puestas.push({ x: camaraSel.pos.x + d.x * largo, y: camaraSel.pos.y + d.y * largo, w: 182 * u, h: 26 * u });
            }
            return [...plano.camaras]
              .filter((c) => c.id !== selId)
              .sort((a, b) => a.numero - b.numero)
              .map((c) => {
                const cm = camarasM.get(c.id);
                const h = c.lentes[0] ? hfovDeg(c.lentes[0].optica) : null;
                if (!cm || h == null) return null;
                const d = dirRumbo(c.rumboDeg + (c.lentes[0]?.desfaseRumboDeg ?? 0));
                const texto = etiquetaCono(c.distanciaM, ppm(cm.pxHoriz, distanciaInclinadaM(c.distanciaM, c.alturaM), h));
                const ancho = Math.round(texto.length * 5.2 + 18);
                let lugar: Caja | null = null;
                for (const f of [0.82, 0.66, 0.95, 0.52]) {
                  const largo = (c.distanciaM * f) / k;
                  const r = { x: c.pos.x + d.x * largo, y: c.pos.y + d.y * largo, w: (ancho + 8) * u, h: 22 * u };
                  if (!choca(r)) {
                    lugar = r;
                    break;
                  }
                }
                if (!lugar) return null;
                puestas.push(lugar);
                return (
                  <g key={`et-${c.id}`} transform={`translate(${lugar.x} ${lugar.y}) scale(${u})`} style={{ pointerEvents: "none" }}>
                    <rect x={-ancho / 2} y={-9} width={ancho} height={18} rx={9} fill="var(--ui-surface)" fillOpacity={0.94} stroke="var(--ui-border-strong)" strokeWidth={0.8} />
                    <text y={3.5} textAnchor="middle" fontSize={10} fontWeight={600} fill="var(--ui-fg-2)">
                      {texto}
                    </text>
                  </g>
                );
              });
          })()
        : null}

      {/* Cámara seleccionada: eje, manija para apuntar y etiqueta del final del cono. */}
      {camaraSel ? (() => {
        const d = dirRumbo(camaraSel.rumboDeg + (camaraSel.lentes[0]?.desfaseRumboDeg ?? 0));
        const largo = camaraSel.distanciaM / k;
        const tip = { x: camaraSel.pos.x + d.x * largo, y: camaraSel.pos.y + d.y * largo };
        const cm = camarasM.get(camaraSel.id);
        const h = camaraSel.lentes[0] ? hfovDeg(camaraSel.lentes[0].optica) : null;
        const texto =
          cm && h != null
            ? etiquetaCono(camaraSel.distanciaM, ppm(cm.pxHoriz, distanciaInclinadaM(camaraSel.distanciaM, camaraSel.alturaM), h))
            : null;
        return (
          <g>
            <line x1={camaraSel.pos.x} y1={camaraSel.pos.y} x2={tip.x} y2={tip.y} stroke="var(--ui-brand)" strokeWidth={1.5 * u} strokeDasharray={`${5 * u} ${4 * u}`} style={{ pointerEvents: "none" }} />
            {texto ? (
              <g transform={`translate(${tip.x + d.x * 18 * u} ${tip.y + d.y * 18 * u}) scale(${u})`} style={{ pointerEvents: "none" }}>
                <rect x={-88} y={-11} width={176} height={22} rx={11} fill="#14171f" opacity={0.88} />
                <text y={4} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#fff">
                  {texto}
                </text>
              </g>
            ) : null}
            <g data-sel={`camara:${camaraSel.id}`} data-manija="apuntar" transform={`translate(${tip.x} ${tip.y}) scale(${u})`} style={{ cursor: "grab" }}>
              <circle r={7} fill="var(--ui-surface)" stroke="var(--ui-brand)" strokeWidth={2.5} />
              <title>Arrastra para apuntar la cámara y cambiar el largo del cono</title>
            </g>
            <g data-sel={`camara:${camaraSel.id}`} data-manija="rotar" transform={`translate(${camaraSel.pos.x} ${camaraSel.pos.y}) rotate(${camaraSel.rumboDeg - 90}) translate(0 -36)`} style={{ cursor: "grab" }}>
              <circle className={styles.manijaRotacion} r={8} />
            </g>
          </g>
        );
      })() : null}

      {plano.camaras.map((c) => {
        const sel = c.id === selId && seleccion?.tipo === "camara";
        const d = dirRumbo(c.rumboDeg);
        return (
          <g key={c.id} data-sel={`camara:${c.id}`} transform={`translate(${c.pos.x} ${c.pos.y}) scale(${u})`} style={{ cursor: herramienta === "seleccionar" ? "move" : undefined }}>
            <line x1={0} y1={0} x2={d.x * 14} y2={d.y * 14} stroke="#14171f" strokeWidth={1.5} />
            <circle r={2.6} fill="#14171f" />
            {sel ? <circle cx={d.x * 14} cy={d.y * 14} r={15} fill="var(--ui-brand)" opacity={0.22} /> : null}
            <circle cx={d.x * 14} cy={d.y * 14} r={10} fill={sel ? "var(--ui-brand)" : "#14171f"} stroke="#fff" strokeWidth={2} />
            <text x={d.x * 14} y={d.y * 14 + 3.8} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#fff" style={{ userSelect: "none" }}>
              {c.numero}
            </text>
          </g>
        );
      })}

      {muroSel && !muroSel.circuloId ? (
        <EtiquetaLargo a={muroSel.a} b={muroSel.b} metros={distancia(muroSel.a, muroSel.b) * k} u={u} />
      ) : null}
      {/* Un muro circular se mide completo en el panel: sus tramos no se jalan uno por uno. */}
      {muroSel && !muroSel.circuloId ? (
        <>
          {(["a", "b"] as const).map((ext) => (
            <g key={ext} data-sel={`muro:${muroSel.id}`} data-manija={`extremo-${ext}`} transform={`translate(${muroSel[ext].x} ${muroSel[ext].y}) scale(${u})`} style={{ cursor: "grab" }}>
              <rect x={-6} y={-6} width={12} height={12} rx={2} fill="var(--ui-surface)" stroke="var(--ui-brand)" strokeWidth={2.5} />
            </g>
          ))}
        </>
      ) : null}

      {/* Lo que se está dibujando. */}
      {imanVisible ? (
        <g transform={`translate(${imanVisible.pos.x} ${imanVisible.pos.y}) scale(${u})`} style={{ pointerEvents: "none" }}>
          <circle r={12} fill="var(--ui-brand)" opacity={0.22} />
          <circle r={6} fill="var(--ui-brand)" stroke="#fff" strokeWidth={2} />
          <line x2={dirRumbo(imanVisible.rumboDeg).x * 26} y2={dirRumbo(imanVisible.rumboDeg).y * 26} stroke="var(--ui-brand)" strokeWidth={2.5} strokeLinecap="round" />
          <text x={15} y={-12} fontSize={12} fontWeight={700} fill="var(--ui-brand-text)" paintOrder="stroke" stroke="var(--ui-surface)" strokeWidth={3}>
            {imanVisible.tipo === "esquina" ? "Esquina" : "Muro"}
          </text>
        </g>
      ) : null}

      {previa ? <PreviaSvg previa={previa} u={u} grosorMuro={GROSOR_MURO_M / k} /> : null}
      {inicioMuro ? <circle cx={inicioMuro.x} cy={inicioMuro.y} r={4.5 * u} fill="var(--ui-surface)" stroke="var(--ui-brand)" strokeWidth={2.5 * u} style={{ pointerEvents: "none" }} /> : null}
      {inicioCota && previewCota ? (
        <line x1={inicioCota.x} y1={inicioCota.y} x2={previewCota.x} y2={previewCota.y} stroke="#b07a1a" strokeWidth={1.5 * u} strokeDasharray={`${4 * u} ${3 * u}`} style={{ pointerEvents: "none" }} />
      ) : null}
      {ob && cursor ? (
        <rect
          x={Math.min(ob.x, cursor.x)}
          y={Math.min(ob.y, cursor.y)}
          width={Math.abs(cursor.x - ob.x)}
          height={Math.abs(cursor.y - ob.y)}
          fill="var(--ui-neutral-bg)"
          stroke="var(--ui-brand)"
          strokeWidth={1.5 * u}
          style={{ pointerEvents: "none" }}
        />
      ) : null}
      {rectPreview ? (
        <rect
          className={styles.rectSeleccion}
          x={rectPreview.x}
          y={rectPreview.y}
          width={rectPreview.w}
          height={rectPreview.h}
          strokeWidth={1.25 * u}
        />
      ) : null}
    </svg>
    </>
  );
}
