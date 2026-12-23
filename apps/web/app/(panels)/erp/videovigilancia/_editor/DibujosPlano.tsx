"use client";

/**
 * Trazos que comparten el dibujo 2D, el plano de la propuesta y el plano técnico: puertas con su barrido y su
 * cancelería fija, escaleras y vacíos. Cada vista pasa sus puntos ya en sus unidades y su grosor de línea.
 */
import { useMemo } from "react";
import { contornoLiso, curvasDeMuros, enCurva, rachasDeCurva, trazoDeCurva } from "@/lib/cctv/curvas";
import { dibujoDeMarca } from "@/lib/cctv/figuras";
import { arcosPuerta, hojasPuerta, partesPuerta, type Abertura, type Marca, type Muro, type Plano, type Punto } from "@/lib/cctv/plano";
import type { Previa } from "@/lib/cctv/trazo";

const COLOR_VIDRIO = "#2a7fbf";

/** Los muros circulares del plano, ya como arcos. `curvos` dice qué tramos se dibujan aquí y no como línea recta. */
export function useMurosCurvos(plano: Pick<Plano, "muros" | "aberturas">) {
  const { muros, aberturas } = plano;
  return useMemo(() => {
    const curvas = curvasDeMuros({ muros, aberturas });
    return { curvos: curvas, rachas: rachasDeCurva({ muros }, curvas) };
  }, [muros, aberturas]);
}

type RachaDibujo = ReturnType<typeof useMurosCurvos>["rachas"][number];

/** Un arco de muro: una sola curva, y en sus orillas un remate redondo que la une con el tramo recto de la puerta. */
export function MuroCurvoSvg({ racha, grosor, color, u, punteado }: { racha: RachaDibujo; grosor: number; color: string; u: number; punteado?: boolean }) {
  const { curva, completa } = racha;
  return (
    <g>
      <path d={trazoDeCurva(curva)} fill="none" stroke="transparent" strokeWidth={Math.max(grosor, 12 * u)} />
      <path d={trazoDeCurva(curva) + (completa ? " Z" : "")} fill="none" stroke={color} strokeWidth={grosor} strokeDasharray={punteado ? `${6 * u} ${4 * u}` : undefined} />
      {completa || punteado
        ? null
        : [curva.a0, curva.a1].map((t) => {
            const p = enCurva(curva, t);
            return <circle key={t} cx={p.x} cy={p.y} r={grosor / 2} fill={color} />;
          })}
    </g>
  );
}

export const colorDeMuro = (m: Pick<Muro, "alturaM" | "tipo">) => (m.tipo === "vidrio" ? "var(--ui-info)" : m.tipo === "reja" ? "var(--ui-neutral)" : m.alturaM >= 4 ? "#3a4150" : "#5b6272");

export function PuertaSvg({
  abertura,
  a,
  b,
  grosorMuro,
  u,
  color,
  colorBarrido = color,
  anchoHoja = 1.6,
}: {
  abertura: Abertura;
  /** Extremos del hueco, en las unidades del dibujo. */
  a: Punto;
  b: Punto;
  grosorMuro: number;
  /** Lo que mide un píxel de línea. */
  u: number;
  color: string;
  colorBarrido?: string;
  anchoHoja?: number;
}) {
  const separacion = Math.max(grosorMuro / 2, 1.5 * u) + 2 * u;
  const { fijos } = partesPuerta(abertura, a, b);
  const largo = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = { x: (-(b.y - a.y) / largo) * Math.max(grosorMuro / 2, 1.5 * u), y: ((b.x - a.x) / largo) * Math.max(grosorMuro / 2, 1.5 * u) };
  return (
    <g fill="none">
      {fijos.map((f, i) => (
        // Vidrio fijo: dos líneas a los paños del muro, como una ventana, y su remate donde empieza la puerta.
        <g key={`f${i}`} stroke={COLOR_VIDRIO} strokeWidth={u}>
          <path d={`M${f.a.x + n.x},${f.a.y + n.y} L${f.b.x + n.x},${f.b.y + n.y} L${f.b.x - n.x},${f.b.y - n.y} L${f.a.x - n.x},${f.a.y - n.y} Z`} fill={COLOR_VIDRIO} fillOpacity={0.14} />
          <line x1={f.a.x} y1={f.a.y} x2={f.b.x} y2={f.b.y} />
        </g>
      ))}
      {abertura.apertura === "enrollable" ? (
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={anchoHoja * u} strokeDasharray={abertura.abierta ? `${7 * u} ${3 * u} ${2 * u} ${3 * u}` : undefined} />
      ) : null}
      {hojasPuerta(abertura, a, b, separacion).map((h, i) => (
        <line key={i} x1={h.a.x} y1={h.a.y} x2={h.b.x} y2={h.b.y} stroke={abertura.material === "vidrio" ? COLOR_VIDRIO : color} strokeWidth={anchoHoja * u} />
      ))}
      {arcosPuerta(abertura, a, b).map((c, i) => (
        <path key={`c${i}`} d={`M ${c.desde.x} ${c.desde.y} A ${c.radio} ${c.radio} 0 0 ${c.giro} ${c.hasta.x} ${c.hasta.y}`} stroke={colorBarrido} strokeWidth={u} strokeDasharray={`${3 * u} ${2 * u}`} />
      ))}
    </g>
  );
}

export function MarcaSvg({
  marca,
  metrosPorPx,
  aDibujo = (p) => p,
  u,
  color,
  relleno = "var(--ui-surface)",
  elegida = false,
  tamanoTexto = 11,
}: {
  marca: Marca;
  metrosPorPx: number;
  aDibujo?: (p: Punto) => Punto;
  u: number;
  color: string;
  relleno?: string;
  elegida?: boolean;
  tamanoTexto?: number;
}) {
  const d = dibujoDeMarca(marca, metrosPorPx);
  const contorno = contornoLiso(d.contorno, marca.forma).map(aDibujo);
  const c = aDibujo(d.centro);
  const xs = contorno.map((p) => p.x);
  const cabe = (Math.max(...xs) - Math.min(...xs)) / u > d.texto.length * tamanoTexto * 0.72 + 4;
  const vacio = marca.tipo === "vacio";
  const f = d.flecha?.map(aDibujo);
  const largo = f ? Math.hypot(f[1].x - f[0].x, f[1].y - f[0].y) || 1 : 1;
  const v = f ? { x: (f[1].x - f[0].x) / largo, y: (f[1].y - f[0].y) / largo } : null;
  const punta = 7 * u;
  return (
    <g>
      <polygon points={contorno.map((p) => `${p.x},${p.y}`).join(" ")} fill={relleno} fillOpacity={0.75} stroke={color} strokeWidth={(elegida ? 2.4 : 1.2) * u} strokeDasharray={vacio ? `${6 * u} ${3 * u}` : undefined} />
      {d.lineas.map(([p, q], i) => {
        const a = aDibujo(p);
        const b = aDibujo(q);
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={0.8 * u} strokeDasharray={vacio ? `${6 * u} ${3 * u}` : undefined} />;
      })}
      {f && v ? (
        <g stroke={color} strokeWidth={1.4 * u} fill="none">
          <line x1={f[0].x} y1={f[0].y} x2={f[1].x} y2={f[1].y} />
          <circle cx={f[0].x} cy={f[0].y} r={2 * u} fill={color} />
          <path d={`M${f[1].x - v.x * punta - v.y * punta * 0.6},${f[1].y - v.y * punta + v.x * punta * 0.6} L${f[1].x},${f[1].y} L${f[1].x - v.x * punta + v.y * punta * 0.6},${f[1].y - v.y * punta - v.x * punta * 0.6}`} />
        </g>
      ) : null}
      {cabe ? (
        // El rótulo interrumpe las líneas: ni la flecha ni las diagonales pasan sobre las letras.
        <g>
          <rect x={c.x - (d.texto.length * tamanoTexto * 0.36 + 4) * u} y={c.y - tamanoTexto * 0.72 * u} width={(d.texto.length * tamanoTexto * 0.72 + 8) * u} height={tamanoTexto * 1.44 * u} fill={relleno} />
          <text x={c.x} y={c.y + tamanoTexto * 0.35 * u} fontSize={tamanoTexto * u} fontWeight={700} textAnchor="middle" fill={color} style={{ userSelect: "none" }}>
            {d.texto}
          </text>
        </g>
      ) : null}
    </g>
  );
}

type Rotulo = { x: number; y: number; w: number; texto: string; principal?: boolean };

/**
 * Cada medida se aparta de su punto hacia donde diga `hacia` (o hacia arriba) y, si caería sobre otra ya puesta,
 * se sigue apartando en esa dirección.
 */
function acomodarRotulos(textos: Previa["textos"], aDibujo: (p: Punto) => Punto | null, u: number): Rotulo[] {
  const puestos: Rotulo[] = [];
  for (const t of textos) {
    const p = aDibujo(t.en);
    if (!p) continue;
    const q = t.hacia ? aDibujo({ x: t.en.x + t.hacia.x, y: t.en.y + t.hacia.y }) : null;
    const l = q ? Math.hypot(q.x - p.x, q.y - p.y) : 0;
    const d = q && l > 1e-6 ? { x: (q.x - p.x) / l, y: (q.y - p.y) / l } : { x: 0, y: -1 };
    const w = t.texto.length * 6.4 + 14;
    // Hacia un lado hay que librar el ancho del rótulo; hacia arriba o abajo, su alto.
    let lejos = 20 + Math.abs(d.x) * (w / 2 - 4);
    const lugar = () => ({ x: p.x + d.x * lejos * u, y: p.y + d.y * lejos * u, w, texto: t.texto, principal: t.principal });
    for (let i = 0; i < 4 && puestos.some((o) => Math.abs(o.x - lugar().x) < ((o.w + w) / 2 + 4) * u && Math.abs(o.y - lugar().y) < 23 * u); i++) lejos += 24;
    puestos.push(lugar());
  }
  return puestos;
}

/** Lo que quedaría si se hace clic: en el dibujo va en px del plano y en la maqueta, proyectado a la pantalla. */
export function PreviaSvg({ previa, aDibujo = (p) => p, u = 1, grosorMuro }: { previa: Previa; aDibujo?: (p: Punto) => Punto | null; u?: number; grosorMuro: number }) {
  const color = previa.error ? "#c62f2f" : "var(--ui-brand)";
  const grueso = Math.max(grosorMuro, 4 * u);
  const rotulos = acomodarRotulos(previa.textos, aDibujo, u);
  return (
    <g style={{ pointerEvents: "none" }} data-previa={previa.error ? "no-cabe" : "cabe"}>
      {previa.trazos.map((t, i) => {
        const pts = t.puntos.map(aDibujo);
        if (pts.some((p) => !p)) return null;
        const d = `M${pts.map((p) => `${p!.x},${p!.y}`).join(" L")}${t.cerrado ? " Z" : ""}`;
        const linea = t.clase === "muro" ? { strokeWidth: grueso, strokeOpacity: 0.7 } : t.clase === "hueco" ? { strokeWidth: grueso + 4 * u, strokeOpacity: 0.32 } : t.clase === "arco" ? { strokeWidth: 1.2 * u, strokeDasharray: `${4 * u} ${3 * u}` } : { strokeWidth: 2.2 * u };
        return <path key={i} d={d} fill={t.cerrado && t.clase === "linea" ? color : "none"} fillOpacity={0.12} stroke={t.clase === "vidrio" ? COLOR_VIDRIO : color} strokeLinejoin="round" {...linea} />;
      })}
      {rotulos.map((r, i) => (
        <g key={`t${i}`} transform={`translate(${r.x} ${r.y}) scale(${u})`}>
          <rect x={-r.w / 2} y={-10} width={r.w} height={20} rx={6} fill={previa.error && r.principal ? "#c62f2f" : "#14171f"} opacity={r.principal ? 0.92 : 0.62} />
          <text y={4} textAnchor="middle" fontSize={11} fontWeight={600} fill="#fff">
            {r.texto}
          </text>
        </g>
      ))}
    </g>
  );
}
