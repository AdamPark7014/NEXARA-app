"use client";

/**
 * Plano técnico (mockup aprobado 01-11-2026): hoja doble carta con ejes y cotas, muros con su
 * relleno, puertas y ventanas, cobertura recortada por muros, símbolos con clave, cédula de equipos,
 * simbología, cobertura calculada, revisión del sistema y carátula. Sale del diseño real.
 *
 * La hoja mide 17 × 11 pulgadas a 96 px por pulgada; quien la muestra la ajusta en pantalla y al
 * imprimirse sale a su tamaño, así la escala del plano es cierta en el papel.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ETIQUETA_TIPO_EQUIPO, modeloPorId } from "@/lib/cctv/catalogo";
import { bandaDeCurva, contornoLiso, trazoDeCurva } from "@/lib/cctv/curvas";
import type { ResumenDiseno } from "@/lib/cctv/editor";
import type { Grabacion } from "@/lib/cctv/infraestructura";
import { claveCamara, claveEquipo, limitesSitio } from "@/lib/cctv/medidas";
import { aMetros, dirRumbo, type Abertura, type CamaraPlano, type Muro, type Nivel, type Plano, type Punto, type TipoMueble } from "@/lib/cctv/plano";
import { acomodarClaves, candidatosDeCamara, candidatosDeEquipo, cedulaDeEquipos, ejesDelPlano, escalaNormalizada, pasoBarraEscala, revisionDelSistema } from "@/lib/cctv/planoTecnico";
import { COLOR_CABLE, ETIQUETA_CABLE, conexionesDelSistema, type ClaseCable } from "@/lib/cctv/sistema";
import { areaPoligono, type PoligonoCobertura } from "@/lib/cctv/visibilidad";
import { COLOR_NIVEL, LEYENDA_NIVELES } from "./colores";
import Cajetin, { MarcoZonas } from "./Cajetin";
import { MarcaSvg, PuertaSvg, useMurosCurvos } from "./DibujosPlano";
import { SimboloEquipo, colorPlanoEquipo } from "./SimboloEquipo";
import styles from "./planoTecnico.module.css";

export const HOJA_ANCHO_PX = 1632;
export const HOJA_ALTO_PX = 1056;
/** Margen del marco: ahí van las marcas de zona (1–8, A–F) como en un plano de ingeniería. */
export const MARGEN_HOJA = 18;
const LADO_ANCHO = 436;
const DIBUJO_ANCHO = HOJA_ANCHO_PX - LADO_ANCHO - 2 * MARGEN_HOJA;
const DIBUJO_ALTO = HOJA_ALTO_PX - 2 * MARGEN_HOJA;
const PX_POR_MM = 96 / 25.4;

const OPACIDAD: Readonly<Record<string, number>> = { identificacion: 0.42, reconocimiento: 0.32, observacion: 0.24, deteccion: 0.14, general: 0.08 };
const COLOR_CAM = "#0a7f6d";

type TipoSimbolo = "domo" | "turret" | "bala" | "ptz";

function tipoSimbolo(c: CamaraPlano): TipoSimbolo {
  const t = modeloPorId(c.productoId)?.tipo;
  if (c.esPtz || t === "ptz") return "ptz";
  return t === "bala" || t === "turret" ? t : "domo";
}

/** Símbolo de cada tipo de cámara: se leen en la simbología y al pie de cada clave. */
export function SimboloCamara({ tipo, color = COLOR_CAM, escala = 1 }: { tipo: TipoSimbolo; color?: string; escala?: number }) {
  const comun = { fill: "none", stroke: color, strokeWidth: 1.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <g transform={`scale(${escala})`} {...comun}>
      {tipo === "domo" ? (
        <>
          <circle r={9} fill="#fff" />
          <circle r={4.6} />
          <circle r={1.6} fill={color} stroke="none" />
          <line x1={0} y1={-9} x2={0} y2={-12.5} />
        </>
      ) : tipo === "turret" ? (
        <>
          <circle r={9} fill="#fff" />
          <path d="M-6.2,3 A6.6,6.6 0 1 1 6.2,3 Z" fill={color} stroke="none" />
          <circle cy={-1.8} r={1.8} fill="#fff" stroke="none" />
        </>
      ) : tipo === "bala" ? (
        <>
          <rect x={-5.8} y={-4} width={11.6} height={13} rx={1.6} fill="#fff" />
          <path d="M-4,-4 L-7.4,-10.6 L7.4,-10.6 L4,-4" fill="#fff" />
          <line x1={-5} y1={-7.4} x2={5} y2={-7.4} />
        </>
      ) : (
        <>
          <circle r={10} fill="#fff" />
          <circle r={3.8} fill={color} stroke="none" />
          {[0, 90, 180, 270].map((r) => (
            <path key={r} d="M-2.5,-7 L0,-9.2 L2.5,-7" transform={`rotate(${r})`} />
          ))}
        </>
      )}
    </g>
  );
}

/** Huella en planta de la ambientación, en metros. */
const PLANTA_MUEBLE: Readonly<Record<TipoMueble, { ancho: number; fondo: number; redondo?: boolean }>> = {
  escritorio: { ancho: 1.5, fondo: 0.72 },
  "mesa-juntas": { ancho: 3.2, fondo: 1.25 },
  mostrador: { ancho: 3.2, fondo: 0.7 },
  sofa: { ancho: 2.5, fondo: 0.85 },
  planta: { ancho: 0.5, fondo: 0.5, redondo: true },
  arbol: { ancho: 2.1, fondo: 2.1, redondo: true },
  camion: { ancho: 2.5, fondo: 7 },
  auto: { ancho: 1.8, fondo: 4.5 },
};

const NOMBRE_SIMBOLO: ReadonlyArray<[TipoSimbolo, string]> = [
  ["domo", "Cámara domo"],
  ["turret", "Cámara turret"],
  ["bala", "Cámara bala"],
  ["ptz", "Cámara PTZ"],
];

/** Para imprimir solo la hoja desde el editor, en doble carta y a su tamaño. */
export const IMPRIMIR_HOJA = `
@media print {
  @page { size: 17in 11in; margin: 0; }
  html, body { height: 11in !important; overflow: hidden !important; }
  body * { visibility: hidden !important; }
  .cctv-hoja-plano, .cctv-hoja-plano * { visibility: visible !important; }
  .cctv-plano-escala { transform: none !important; }
  .cctv-plano-marco { position: static !important; overflow: visible !important; }
  .cctv-hoja-plano { position: fixed; left: 0; top: 0; box-shadow: none !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}`;

/** Ajusta la hoja al ancho disponible en pantalla; la hoja conserva su tamaño de papel. */
export function HojaAjustada({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setEscala(Math.min(w / HOJA_ANCHO_PX, 1));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className={`${styles.marcoHoja} cctv-plano-marco`} style={{ height: HOJA_ALTO_PX * escala }}>
      <div className={`${styles.escalaHoja} cctv-plano-escala`} style={{ transform: `scale(${escala})` }}>
        {children}
      </div>
    </div>
  );
}

/**
 * El nombre de un área ocupa unos 110 × 40 px: se recorre para no tapar un símbolo, pero sin salirse de su
 * área. Si no cabe sin tapar nada, se queda donde tape menos.
 */
function lugarDeNombre(x: number, y: number, simbolos: ReadonlyArray<{ x: number; y: number }>, caja: { x0: number; y0: number; x1: number; y1: number }): { x: number; y: number } {
  const tapa = (px: number, py: number) => simbolos.filter((s) => Math.abs(s.x - px) < 72 && Math.abs(s.y - py) < 34).length;
  let mejor = { x, y, n: tapa(x, y) };
  for (const [dx, dy] of [[0, 36], [0, -36], [64, 0], [-64, 0], [64, 36], [-64, 36], [64, -36], [-64, -36], [0, 72], [0, -72]]) {
    if (mejor.n === 0) break;
    const px = x + dx;
    const py = y + dy;
    if (px - 40 < caja.x0 || px + 40 > caja.x1 || py - 14 < caja.y0 || py + 18 > caja.y1) continue;
    const n = tapa(px, py);
    if (n < mejor.n) mejor = { x: px, y: py, n };
  }
  return { x: mejor.x, y: mejor.y };
}

export default function PlanoTecnico({
  raiz,
  plano,
  nivel,
  numeroHoja,
  coberturas,
  resumen,
  grabacion,
  datos,
  paraCliente,
  sinRevision,
  clave,
  totalHojas,
  estado,
}: {
  raiz: Plano;
  plano: Plano;
  nivel: Nivel;
  /** Hoja 1, 2… del juego: una por nivel. */
  numeroHoja: number;
  coberturas: ReadonlyMap<string, PoligonoCobertura[]>;
  resumen: ResumenDiseno | null;
  grabacion: Grabacion;
  datos: { proyecto: string; cliente: string | null; elaboro: string | null; fecha: string; version: number };
  /** La revisión del sistema es para quien diseña: en la hoja que recibe el cliente no va. */
  paraCliente?: boolean;
  /** En el juego de planos la revisión va en la lámina del unifilar, junto al balance: aquí estorba a la carátula. */
  sinRevision?: boolean;
  /** Dentro del juego de planos: su clave y cuántas hojas lleva el juego. Sin ellos, CCTV-0n de n. */
  clave?: string;
  totalHojas?: number;
  estado?: string | null;
}) {
  const { curvos, rachas } = useMurosCurvos(plano);
  const dibujo = useMemo(() => construirDibujo(plano, coberturas), [plano, coberturas]);
  const cedula = useMemo(() => cedulaDeEquipos(raiz), [raiz]);
  const revision = useMemo(() => revisionDelSistema(raiz, resumen, grabacion), [raiz, resumen, grabacion]);
  const cob = resumen?.cobertura;
  const tipos = useMemo(() => new Set(plano.camaras.map(tipoSimbolo)), [plano.camaras]);
  const conexiones = useMemo(() => conexionesDelSistema(raiz).filter((c) => c.nivelId === nivel.id), [raiz, nivel.id]);
  const clasesCable = useMemo(() => [...new Set(conexiones.map((c) => c.clase))] as ClaseCable[], [conexiones]);
  const equiposSueltos = useMemo(() => (plano.equipos ?? []).filter((e) => !e.gabineteId), [plano.equipos]);
  const tiposEquipo = useMemo(() => [...new Set(equiposSueltos.map((e) => e.tipo))], [equiposSueltos]);
  const simbolos = useMemo(
    () =>
      [...plano.camaras, ...equiposSueltos].map((e) => {
        const p = aMetros(e.pos, plano.escala);
        return { x: dibujo.X(p.x), y: dibujo.Y(p.y) };
      }),
    [plano.camaras, plano.escala, equiposSueltos, dibujo],
  );
  const { X, Y, S, den } = dibujo;
  // Nombres de las áreas: si caen sobre un equipo, se recorren para no taparlo.
  const nombres = useMemo(
    () =>
      (plano.areas ?? []).flatMap((a) => {
        if (!a.nombre || a.puntos.length < 3) return [];
        const pts = a.puntos.map((p) => aMetros(p, plano.escala));
        const cx = pts.reduce((t, p) => t + p.x, 0) / pts.length;
        const cy = pts.reduce((t, p) => t + p.y, 0) / pts.length;
        const xs = pts.map((p) => dibujo.X(p.x));
        const ys = pts.map((p) => dibujo.Y(p.y));
        const lugar = lugarDeNombre(dibujo.X(cx), dibujo.Y(cy), simbolos, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
        return [{ id: a.id, nombre: a.nombre, m2: areaPoligono(pts), x: lugar.x, y: lugar.y }];
      }),
    [plano.areas, plano.escala, simbolos, dibujo],
  );
  // Dónde va la clave de cada cosa, para que CAM-09 no quede debajo de SI-01 ni sobre un nombre.
  const lugares = useMemo(() => {
    const anchoClave = (t: string) => t.length * 6 + 12;
    return acomodarClaves(
      [
        ...plano.camaras.map((c) => {
          const p = aMetros(c.pos, plano.escala);
          const ancho = anchoClave(claveCamara(c.numero));
          return { id: c.id, x: dibujo.X(p.x), y: dibujo.Y(p.y), ancho, candidatos: candidatosDeCamara(dirRumbo(c.rumboDeg), ancho) };
        }),
        ...equiposSueltos.map((e) => {
          const p = aMetros(e.pos, plano.escala);
          const ancho = anchoClave(claveEquipo(e));
          return { id: e.id, x: dibujo.X(p.x), y: dibujo.Y(p.y), ancho, candidatos: candidatosDeEquipo(ancho) };
        }),
      ],
      { ancho: DIBUJO_ANCHO, alto: DIBUJO_ALTO },
      nombres.map((n) => {
        const w = anchoNombre(n.nombre);
        return { x0: n.x - w / 2, y0: n.y - 12, x1: n.x + w / 2, y1: n.y + 16 };
      }),
    );
  }, [plano.camaras, plano.escala, equiposSueltos, dibujo, nombres]);
  const k = plano.escala.metrosPorPx;
  const paso = pasoBarraEscala(den);
  // Título abajo a la izquierda, barra de escala debajo de él y norte abajo a la derecha: dentro del
  // dibujo y sin encimarse (la barra se acorta a 4 o 3 tramos si no cabe).
  const tramos = [5, 4, 3, 2].find((n) => n * paso * S <= 340) ?? 2;
  const barraX = 30;
  const barraY = DIBUJO_ALTO - 34;
  const claveLamina = clave ?? `CCTV-${String(numeroHoja).padStart(2, "0")}`;
  const muros = new Map(plano.muros.map((m) => [m.id, m]));

  return (
    <article className={`${styles.hoja} cctv-hoja-plano`} aria-label={`Plano técnico: ${nivel.nombre}`}>
      <MarcoZonas />
      <svg className={styles.dibujo} width={DIBUJO_ANCHO} height={DIBUJO_ALTO} viewBox={`0 0 ${DIBUJO_ANCHO} ${DIBUJO_ALTO}`} role="img" aria-label={`Planta de ${nivel.nombre} con ejes, cotas, muros, cobertura y cámaras`}>
        <defs>
          <pattern id="pt-poche" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={6} height={6} fill="#2a2f37" />
            <line x1={0} y1={0} x2={0} y2={6} stroke="#59606b" strokeWidth={1} />
          </pattern>
          <pattern id="pt-anaquel" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width={8} height={8} fill="#eef0f3" />
            <line x1={0} y1={0} x2={0} y2={8} stroke="#aab1bb" strokeWidth={0.9} />
          </pattern>
          <clipPath id="pt-sitio">
            <rect x={dibujo.izqEjes} y={dibujo.topeEjes} width={dibujo.derEjes - dibujo.izqEjes} height={dibujo.pieEjes - dibujo.topeEjes} />
          </clipPath>
        </defs>

        {/* Ejes y cotas entre ejes */}
        {dibujo.ejes.x.map((e) => (
          <g key={`x-${e.nombre}`}>
            <line x1={X(e.m)} y1={dibujo.topeEjes} x2={X(e.m)} y2={dibujo.pieEjes} stroke="#c34b4b" strokeWidth={0.7} strokeDasharray="18 4 3 4" />
            <circle cx={X(e.m)} cy={dibujo.topeEjes - 13} r={12} fill="#fff" stroke="#14181f" strokeWidth={1.1} />
            <text x={X(e.m)} y={dibujo.topeEjes - 9} fontSize={12} fontWeight={700} textAnchor="middle" fill="#14181f">
              {e.nombre}
            </text>
          </g>
        ))}
        {dibujo.ejes.y.map((e) => (
          <g key={`y-${e.nombre}`}>
            <line x1={dibujo.izqEjes} y1={Y(e.m)} x2={dibujo.derEjes} y2={Y(e.m)} stroke="#c34b4b" strokeWidth={0.7} strokeDasharray="18 4 3 4" />
            <circle cx={dibujo.izqEjes - 13} cy={Y(e.m)} r={12} fill="#fff" stroke="#14181f" strokeWidth={1.1} />
            <text x={dibujo.izqEjes - 13} y={Y(e.m) + 4} fontSize={12} fontWeight={700} textAnchor="middle" fill="#14181f">
              {e.nombre}
            </text>
          </g>
        ))}
        {dibujo.ejes.x.slice(0, -1).map((e, i) => {
          const f = dibujo.ejes.x[i + 1];
          return <Cota key={`cx-${i}`} x1={X(e.m)} y1={dibujo.topeEjes + 14} x2={X(f.m)} y2={dibujo.topeEjes + 14} texto={(f.m - e.m).toFixed(2)} />;
        })}
        {dibujo.ejes.y.slice(0, -1).map((e, i) => {
          const f = dibujo.ejes.y[i + 1];
          return <Cota key={`cy-${i}`} x1={dibujo.izqEjes + 14} y1={Y(e.m)} x2={dibujo.izqEjes + 14} y2={Y(f.m)} texto={(f.m - e.m).toFixed(2)} />;
        })}

        {/* Áreas */}
        {(plano.areas ?? []).map((a) => (
          <polygon key={a.id} points={contornoLiso(a.puntos, a.forma).map((p) => `${X(p.x * k)},${Y(p.y * k)}`).join(" ")} fill={a.piso === "asfalto" ? "#eceef1" : a.piso === "pasto" ? "#f1f4ec" : "#fbfbfc"} />
        ))}

        {/* Cobertura */}
        <g>
          {[...coberturas.values()].flat().map((pol, i) => (
            <polygon key={i} points={pol.puntos.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")} fill={COLOR_NIVEL[pol.nivel]} fillOpacity={OPACIDAD[pol.nivel]} stroke={COLOR_NIVEL[pol.nivel]} strokeOpacity={0.35} strokeWidth={0.5} />
          ))}
        </g>

        {/* Ambientación, tenue y a su tamaño real */}
        {(plano.muebles ?? []).map((m) => {
          const t = PLANTA_MUEBLE[m.tipo];
          return (
            <g key={m.id} transform={`translate(${X(m.pos.x * k)} ${Y(m.pos.y * k)}) rotate(${m.rumboDeg})`} fill="#fff" fillOpacity={0.6} stroke="#aab1bb" strokeWidth={0.8}>
              {t.redondo ? <circle r={(t.ancho * S) / 2} /> : <rect x={(-t.ancho * S) / 2} y={(-t.fondo * S) / 2} width={t.ancho * S} height={t.fondo * S} rx={1.5} />}
            </g>
          );
        })}

        {/* Escaleras y vacíos */}
        {(plano.marcas ?? []).map((m) => (
          <MarcaSvg key={m.id} marca={m} metrosPorPx={k} aDibujo={(p) => ({ x: X(p.x * k), y: Y(p.y * k) })} u={1} color="#14181f" relleno="#fff" tamanoTexto={9.6} />
        ))}

        {/* Obstáculos */}
        {plano.obstaculos.map((o) => {
          const pts = contornoLiso(o.puntos, o.forma).map((p) => aMetros(p, plano.escala));
          const poligono = pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ");
          return (
            <g key={o.id}>
              <polygon points={poligono} fill="url(#pt-anaquel)" stroke="#5a6370" strokeWidth={0.9} />
              {pts.length === 4 ? (
                <>
                  <line x1={X(pts[0].x)} y1={Y(pts[0].y)} x2={X(pts[2].x)} y2={Y(pts[2].y)} stroke="#8b93a0" strokeWidth={0.6} />
                  <line x1={X(pts[1].x)} y1={Y(pts[1].y)} x2={X(pts[3].x)} y2={Y(pts[3].y)} stroke="#8b93a0" strokeWidth={0.6} />
                </>
              ) : null}
            </g>
          );
        })}

        {/* Muros con relleno y huecos */}
        {rachas.map((r) =>
          r.muro.tipo === "muro" ? (
            <path key={r.ids[0]} d={bandaDeCurva(r.curva, Math.max(r.muro.grosorM, 1.6 / S) / k, r.completa, (p) => ({ x: X(p.x * k), y: Y(p.y * k) }))} fill="url(#pt-poche)" fillRule="evenodd" stroke="#14181f" strokeWidth={1} />
          ) : (
            <path key={r.ids[0]} d={trazoDeCurva(r.curva, (p) => ({ x: X(p.x * k), y: Y(p.y * k) }))} fill="none" stroke={r.muro.tipo === "vidrio" ? "#2a7fbf" : "#14181f"} strokeWidth={1.4} strokeDasharray={r.muro.tipo === "reja" ? "14 4 3 4" : undefined} />
          ),
        )}
        {plano.muros.filter((m) => !curvos.has(m.id)).map((m) => (
          <MuroPlano key={m.id} muro={m} plano={plano} X={X} Y={Y} S={S} />
        ))}
        {plano.aberturas.map((h) => {
          const m = muros.get(h.muroId);
          return m ? <HuecoPlano key={h.id} hueco={h} muro={m} plano={plano} X={X} Y={Y} S={S} /> : null;
        })}

        {nombres.map((n) => (
          <NombreArea key={n.id} x={n.x} y={n.y} nombre={n.nombre} m2={n.m2} />
        ))}
        {plano.etiquetas.map((e) => (
          <NombreArea key={e.id} x={X(e.pos.x * k)} y={Y(e.pos.y * k)} nombre={e.texto} />
        ))}

        {/* Rutas de cable y alcance de las alarmas: debajo de los símbolos */}
        {conexiones.map((c) => (
          <polyline key={c.id} points={c.ruta.map((q) => `${X(q.x).toFixed(1)},${Y(q.y).toFixed(1)}`).join(" ")} fill="none" stroke={COLOR_CABLE[c.clase]} strokeWidth={1.1} strokeLinejoin="round" />
        ))}
        {equiposSueltos.map((e) => {
          if ((e.tipo !== "sirena" && e.tipo !== "sismica") || !e.datos.alcanceM) return null;
          const p = aMetros(e.pos, plano.escala);
          // Recortado al sitio: un alcance de 60 m no debe cruzar el título, la escala ni el norte.
          return <circle key={`alc-${e.id}`} clipPath="url(#pt-sitio)" cx={X(p.x)} cy={Y(p.y)} r={e.datos.alcanceM * S} fill="none" stroke={colorPlanoEquipo(e.tipo)} strokeWidth={0.7} strokeOpacity={0.5} strokeDasharray="5 5" />;
        })}

        {/* Cámaras: símbolo girado a su rumbo y clave del lado contrario */}
        {plano.camaras.map((c) => {
          const p = aMetros(c.pos, plano.escala);
          const d = dirRumbo(c.rumboDeg);
          const clave = claveCamara(c.numero);
          const w = clave.length * 6 + 12;
          // La clave va del lado contrario a donde mira, salvo que ahí tape otra; si se saldría del dibujo, se mete.
          const cx = X(p.x);
          const cy = Y(p.y);
          const lugar = lugares.get(c.id) ?? { dx: -d.x * 26, dy: -d.y * 26 };
          const dx = Math.min(Math.max(lugar.dx, 8 + w / 2 - cx), DIBUJO_ANCHO - 8 - w / 2 - cx);
          const dy = Math.min(Math.max(lugar.dy, 18 - cy), DIBUJO_ALTO - 18 - cy);
          return (
            <g key={c.id} transform={`translate(${X(p.x)} ${Y(p.y)})`}>
              <g transform={`rotate(${c.rumboDeg})`}>
                <SimboloCamara tipo={tipoSimbolo(c)} />
              </g>
              <line x1={0} y1={0} x2={dx} y2={dy} stroke={COLOR_CAM} strokeWidth={0.8} />
              <rect x={dx - w / 2} y={dy - 8} width={w} height={16} rx={8} fill={COLOR_CAM} />
              <text x={dx} y={dy + 3.6} fontSize={9.6} fontWeight={700} textAnchor="middle" fill="#fff">
                {clave}
              </text>
            </g>
          );
        })}

        {/* Lo demás: su símbolo y su clave */}
        {equiposSueltos.map((e) => {
          const p = aMetros(e.pos, plano.escala);
          const color = colorPlanoEquipo(e.tipo);
          const clave = claveEquipo(e);
          const w = clave.length * 6 + 12;
          const { dx, dy } = lugares.get(e.id) ?? { dx: 20, dy: -24 };
          return (
            <g key={e.id} transform={`translate(${X(p.x)} ${Y(p.y)})`}>
              <SimboloEquipo tipo={e.tipo} color={color} />
              <line x1={0} y1={0} x2={dx} y2={dy} stroke={color} strokeWidth={0.8} />
              <rect x={dx - w / 2} y={dy - 8} width={w} height={16} rx={8} fill={color} />
              <text x={dx} y={dy + 3.6} fontSize={9.6} fontWeight={700} textAnchor="middle" fill="#fff">
                {clave}
              </text>
            </g>
          );
        })}

        {/* Título, escala y norte */}
        <text x={barraX} y={DIBUJO_ALTO - 76} fontSize={18} fontWeight={700} letterSpacing=".05em" fill="#14181f">
          {nivel.nombre.toUpperCase()}
        </text>
        <text x={barraX} y={DIBUJO_ALTO - 58} fontSize={11.5} fill="#5a6370">
          {equiposSueltos.length ? "Equipos, cableado y cobertura" : "Cámaras y cobertura"} · nivel {nivel.elevacionM >= 0 ? "+" : ""}
          {nivel.elevacionM.toFixed(2)} m · cotas en metros
        </text>
        {Array.from({ length: tramos }, (_, i) => (
          <rect key={i} x={barraX + i * paso * S} y={barraY} width={paso * S} height={6} fill={i % 2 ? "#fff" : "#14181f"} stroke="#14181f" strokeWidth={0.8} />
        ))}
        {Array.from({ length: tramos + 1 }, (_, i) => (
          <text key={i} x={barraX + i * paso * S} y={barraY - 4} fontSize={9.5} textAnchor="middle" fill="#14181f">
            {i * paso}
          </text>
        ))}
        <text x={barraX + tramos * paso * S + 12} y={barraY + 7} fontSize={10} fill="#3a4450">
          m · ESC. 1:{den}
        </text>
        <g transform={`translate(${DIBUJO_ANCHO - 54} ${DIBUJO_ALTO - 58}) rotate(${plano.norteDeg})`}>
          <circle r={26} fill="#fff" stroke="#14181f" strokeWidth={1} />
          <path d="M0,-24 L8,11 L0,5.5 Z" fill="#14181f" />
          <path d="M0,-24 L-8,11 L0,5.5 Z" fill="#fff" stroke="#14181f" strokeWidth={0.8} />
          <text y={-31} fontSize={12} fontWeight={700} textAnchor="middle" fill="#14181f">
            N
          </text>
        </g>
      </svg>

      {/* Con muchos equipos la columna no cabe: se aprieta para que la carátula siga en la hoja. */}
      <div className={`${styles.lado} ${cedula.filas.length > 8 ? styles.ladoDenso : ""}`}>
        <div className={styles.disciplina}>
          <b>CCTV · Videovigilancia</b>
          <span>Distribución de cámaras</span>
        </div>
        <CuerpoLado>
          <section className={styles.bloque}>
            <h3>Cédula de equipos</h3>
            <table>
              <thead>
                <tr>
                  <th>Clave</th>
                  <th>Equipo</th>
                  <th className={styles.n}>Cant.</th>
                  <th className={styles.n}>PoE (W)</th>
                </tr>
              </thead>
              <tbody>
                {cedula.filas.map((f) => (
                  <tr key={`${f.clave}-${f.modelo}`}>
                    <td>
                      <b>{f.clave}</b>
                    </td>
                    <td>
                      {f.tipo} <span className={styles.tenue}>· {f.modelo}</span>
                    </td>
                    <td className={styles.n}>{f.cantidad}</td>
                    <td className={styles.n}>{f.watts.toFixed(1)}</td>
                  </tr>
                ))}
                {!cedula.filas.length ? (
                  <tr>
                    <td colSpan={4} className={styles.tenue}>
                      Aún no hay equipos colocados.
                    </td>
                  </tr>
                ) : null}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Totales</td>
                  <td className={styles.n}>{cedula.total}</td>
                  <td className={styles.n}>{cedula.watts.toFixed(1)}</td>
                </tr>
              </tfoot>
            </table>
          </section>
          <section className={styles.bloque}>
            <h3>Simbología</h3>
            <div className={styles.simbolos}>
              {NOMBRE_SIMBOLO.filter(([t]) => tipos.has(t)).map(([t, n]) => (
                <span key={t}>
                  <svg width={30} height={30} viewBox="-15 -15 30 30" aria-hidden="true">
                    <SimboloCamara tipo={t} escala={0.92} />
                  </svg>
                  {n}
                </span>
              ))}
              {tiposEquipo.map((t) => (
                <span key={t}>
                  <svg width={30} height={30} viewBox="-17 -17 34 34" aria-hidden="true">
                    <SimboloEquipo tipo={t} />
                  </svg>
                  {ETIQUETA_TIPO_EQUIPO[t]}
                </span>
              ))}
              {clasesCable.map((c) => (
                <span key={c}>
                  <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                    <line x1={0} y1={7} x2={30} y2={7} stroke={COLOR_CABLE[c]} strokeWidth={2} />
                  </svg>
                  {ETIQUETA_CABLE[c]}
                </span>
              ))}
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <rect width={30} height={14} fill="url(#pt-poche)" stroke="#14181f" />
                </svg>
                Muro
              </span>
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <line x1={0} y1={2} x2={30} y2={2} stroke="#14181f" />
                  <line x1={0} y1={7} x2={30} y2={7} stroke="#2a7fbf" strokeWidth={2} />
                  <line x1={0} y1={12} x2={30} y2={12} stroke="#14181f" />
                </svg>
                Ventana
              </span>
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <rect width={30} height={14} fill="url(#pt-anaquel)" stroke="#5a6370" />
                </svg>
                Obstáculo
              </span>
              <span>
                <svg width={30} height={14} viewBox="0 0 30 14" aria-hidden="true">
                  <line x1={0} y1={7} x2={30} y2={7} stroke="#c34b4b" strokeDasharray="10 3 2 3" />
                </svg>
                Eje
              </span>
            </div>
          </section>
          <section className={styles.bloque}>
            <h3>Cobertura calculada</h3>
            {cob ? (
              <>
                <p className={styles.grande}>
                  <b>{cob.cubierto.toFixed(1)} %</b> <span>del interior · IEC 62676-4</span>
                </p>
                <div className={styles.barra}>
                  <i style={{ width: `${cob.identificacion}%`, background: COLOR_NIVEL.identificacion }} />
                  <i style={{ width: `${cob.reconocimiento}%`, background: COLOR_NIVEL.reconocimiento }} />
                  <i style={{ width: `${cob.observacion}%`, background: COLOR_NIVEL.observacion }} />
                  <i style={{ width: `${cob.deteccion}%`, background: COLOR_NIVEL.deteccion }} />
                </div>
                <div className={styles.niveles}>
                  {LEYENDA_NIVELES.map((n) => (
                    <span key={n.nivel}>
                      <i style={{ background: COLOR_NIVEL[n.nivel] }} />
                      {n.etiqueta} ({n.ppm})
                      <b>{(cob[n.nivel as keyof typeof cob] as number).toFixed(1)} %</b>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <p className={styles.tenue}>Se calcula al guardar, con muros y cámaras en el plano.</p>
            )}
          </section>
          {paraCliente || sinRevision ? null : (
            <section className={styles.bloque}>
              <h3>Revisión del sistema</h3>
              {revision.map((r) => (
                <div key={r.titulo} className={styles.revision}>
                  <span className={r.ok ? styles.bien : styles.alerta} aria-label={r.ok ? "Bien" : "Por revisar"}>
                    {r.ok ? "✓" : "!"}
                  </span>
                  <span>
                    <b>{r.titulo}</b>
                    <br />
                    <span className={styles.tenue}>{r.detalle}</span>
                  </span>
                </div>
              ))}
            </section>
          )}
        </CuerpoLado>
        <Cajetin datos={datos} clave={claveLamina} titulo={`Planta de ${nivel.nombre.toLowerCase()}: cámaras y cobertura`} hoja={numeroHoja} de={totalHojas ?? numeroHoja} escala={`1:${den} en doble carta`} estado={estado} />
      </div>
    </article>
  );
}

/**
 * Lo que va entre el rótulo de la disciplina y la carátula. Si no cabe (muchos equipos distintos), se
 * achica parejo hasta caber: la carátula nunca se sale de la hoja.
 */
export function CuerpoLado({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const dentro = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const c = caja.current;
    const d = dentro.current;
    if (!c || !d) return;
    d.style.zoom = "";
    const libre = c.clientHeight;
    const pide = d.scrollHeight;
    if (libre > 0 && pide > libre) d.style.zoom = String(Math.max(0.5, libre / pide));
  });
  return (
    <div ref={caja} className={styles.cuerpoLado}>
      <div ref={dentro}>{children}</div>
    </div>
  );
}

function construirDibujo(plano: Plano, coberturas: ReadonlyMap<string, PoligonoCobertura[]>) {
  const lim = limitesSitio(plano, coberturas);
  const ejes = ejesDelPlano(plano);
  const anchoM = Math.max(lim.max.x - lim.min.x, 1);
  const altoM = Math.max(lim.max.y - lim.min.y, 1);
  // Lo que queda libre dentro del marco, descontando ejes, título y márgenes.
  const libreW = DIBUJO_ANCHO - 78 - 36;
  const libreH = DIBUJO_ALTO - 76 - 120;
  const den = escalaNormalizada(anchoM, altoM, libreW / PX_POR_MM, libreH / PX_POR_MM);
  const S = (1000 / den) * PX_POR_MM;
  const ox = 78 + (libreW - anchoM * S) / 2;
  const oy = 76 + (libreH - altoM * S) / 2;
  const X = (x: number) => ox + (x - lim.min.x) * S;
  const Y = (y: number) => oy + (y - lim.min.y) * S;
  return { X, Y, S, den, ejes, topeEjes: 40, pieEjes: oy + altoM * S + 14, izqEjes: 40, derEjes: ox + anchoM * S + 14 };
}

function Cota({ x1, y1, x2, y2, texto }: { x1: number; y1: number; x2: number; y2: number; texto: string }) {
  const h = y1 === y2;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  if (Math.hypot(x2 - x1, y2 - y1) < 26) return null;
  return (
    <g stroke="#14181f">
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={0.7} />
      {[
        [x1, y1],
        [x2, y2],
      ].map(([a, b], i) => (
        <line key={i} x1={a - 3} y1={b + 3} x2={a + 3} y2={b - 3} strokeWidth={1.2} />
      ))}
      <text x={h ? mx : mx - 4} y={h ? my - 4 : my} fontSize={9.5} textAnchor="middle" stroke="none" fill="#14181f" transform={h ? undefined : `rotate(-90 ${mx - 4} ${my})`}>
        {texto}
      </text>
    </g>
  );
}

const anchoNombre = (nombre: string) => nombre.length * 6.6 + 16;

function NombreArea({ x, y, nombre, m2 }: { x: number; y: number; nombre: string; m2?: number }) {
  const t = nombre.toUpperCase();
  const w = anchoNombre(t);
  const alto = m2 != null ? 28 : 18;
  return (
    <g>
      <rect x={x - w / 2} y={y - 12} width={w} height={alto} rx={2.5} fill="#fff" fillOpacity={0.88} />
      <text x={x} y={y + 1} fontSize={9.6} fontWeight={700} letterSpacing=".08em" textAnchor="middle" fill="#14181f">
        {t}
      </text>
      {m2 != null ? (
        <text x={x} y={y + 12} fontSize={9} textAnchor="middle" fill="#5a6370">
          {m2.toFixed(0)} m²
        </text>
      ) : null}
    </g>
  );
}

function MuroPlano({ muro, plano, X, Y, S }: { muro: Muro; plano: Plano; X: (x: number) => number; Y: (y: number) => number; S: number }) {
  const a = aMetros(muro.a, plano.escala);
  const b = aMetros(muro.b, plano.escala);
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-3) return null;
  if (muro.tipo !== "muro") {
    return <line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke={muro.tipo === "vidrio" ? "#2a7fbf" : "#14181f"} strokeWidth={1.4} strokeDasharray={muro.tipo === "reja" ? "14 4 3 4" : undefined} />;
  }
  const huecos = plano.aberturas
    .filter((h) => h.muroId === muro.id)
    .map((h) => [Math.max(0, Math.min(h.desde, h.hasta)) * L, Math.min(1, Math.max(h.desde, h.hasta)) * L] as const)
    .sort((p, q) => p[0] - q[0]);
  const tramos: Array<readonly [number, number]> = [];
  let d = 0;
  for (const [d0, d1] of huecos) {
    if (d0 > d) tramos.push([d, d0]);
    d = Math.max(d, d1);
  }
  if (d < L) tramos.push([d, L]);
  const n = { x: (-(b.y - a.y) / L) * (muro.grosorM / 2), y: ((b.x - a.x) / L) * (muro.grosorM / 2) };
  const en = (t: number): Punto => ({ x: a.x + ((b.x - a.x) * t) / L, y: a.y + ((b.y - a.y) * t) / L });
  // En papel, un muro nunca se dibuja más delgado que 1.6 px.
  const f = Math.max(1, 1.6 / (muro.grosorM * S));
  return (
    <>
      {tramos.map(([d0, d1], i) => {
        const p = en(d0);
        const q = en(d1);
        const pts = [
          { x: p.x + n.x * f, y: p.y + n.y * f },
          { x: q.x + n.x * f, y: q.y + n.y * f },
          { x: q.x - n.x * f, y: q.y - n.y * f },
          { x: p.x - n.x * f, y: p.y - n.y * f },
        ];
        return <polygon key={i} points={pts.map((c) => `${X(c.x)},${Y(c.y)}`).join(" ")} fill="url(#pt-poche)" stroke="#14181f" strokeWidth={1} />;
      })}
    </>
  );
}

function HuecoPlano({ hueco: h, muro, plano, X, Y, S }: { hueco: Abertura; muro: Muro; plano: Plano; X: (x: number) => number; Y: (y: number) => number; S: number }) {
  const a0 = aMetros(muro.a, plano.escala);
  const b0 = aMetros(muro.b, plano.escala);
  const en = (t: number): Punto => ({ x: a0.x + (b0.x - a0.x) * t, y: a0.y + (b0.y - a0.y) * t });
  const a = en(h.desde);
  const b = en(h.hasta);
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-3) return null;
  const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
  const off = muro.grosorM / 2;
  if (h.tipo === "ventana") {
    return (
      <g>
        {[-off, 0, off].map((o) => (
          <line key={o} x1={X(a.x + n.x * o)} y1={Y(a.y + n.y * o)} x2={X(b.x + n.x * o)} y2={Y(b.y + n.y * o)} stroke={o ? "#14181f" : "#2a7fbf"} strokeWidth={o ? 0.9 : 1.7} />
        ))}
        {[a, b].map((p, i) => (
          <line key={i} x1={X(p.x + n.x * off)} y1={Y(p.y + n.y * off)} x2={X(p.x - n.x * off)} y2={Y(p.y - n.y * off)} stroke="#14181f" strokeWidth={1} />
        ))}
      </g>
    );
  }
  if (h.tipo === "acceso") {
    return <line x1={X(a.x)} y1={Y(a.y)} x2={X(b.x)} y2={Y(b.y)} stroke="#14181f" strokeWidth={1} strokeDasharray="8 4" />;
  }
  const enHoja = (p: Punto): Punto => ({ x: X(p.x), y: Y(p.y) });
  return <PuertaSvg abertura={h} a={enHoja(a)} b={enHoja(b)} grosorMuro={muro.grosorM * S} u={1} color="#14181f" anchoHoja={1.3} />;
}
