import type { Senal } from "../senales";
import { ALTO, ANCHO, ANTENAS, CAMARAS, EXHIBIDORES, GONDOLAS, MOSTRADOR, MUROS, PUERTAS, RACK, REFRIGERADORES, TARIMAS, conoDeVision, rutaDeSoporte, rutasDeCable } from "./plano";
import t from "./tienda.module.css";

const n = (x: number) => Math.round(x * 10) / 10;
const linea = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y]) => `${n(x)},${n(y)}`).join(" ");

/**
 * Las piezas del plano de la tienda, dibujadas una sola vez; cada tarjeta las usa con `<use>` y enciende la capa de su
 * servicio (tienda.module.css). Es lo que se ve en lugar de la escena 3D cuando no la hay.
 */
export function PlanoPiezas() {
  const muebles = [...GONDOLAS, ...REFRIGERADORES, ...TARIMAS, ...EXHIBIDORES, MOSTRADOR];
  const cables = rutasDeCable();
  return (
    <svg className={t.planoPiezas} aria-hidden="true" focusable="false">
      <defs>
        <g id="tp-muros">
          {[...MUROS, ...PUERTAS].map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </g>
        <g id="tp-muebles">
          {muebles.map(([x, y, w, h], i) => (
            <rect key={i} x={x} y={y} width={w} height={h} />
          ))}
        </g>
        <g id="tp-conos">
          {CAMARAS.map((c) => (
            <polygon key={c.id} points={`${c.x},${c.y} ${linea(conoDeVision(c, 24).map((p) => [p.x, p.y] as const))}`} />
          ))}
        </g>
        <g id="tp-camaras">
          {CAMARAS.map((c) => (
            <circle key={c.id} cx={c.x} cy={Math.min(c.y, ALTO - 8)} r={6} />
          ))}
        </g>
        <g id="tp-cables">
          {cables.map((c, i) => (
            <polyline key={i} points={linea(c.puntos)} />
          ))}
        </g>
        <g id="tp-antenas">
          {ANTENAS.map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r={7} fill="currentColor" />
              <circle cx={x} cy={y} r={34} opacity={0.7} />
              <circle cx={x} cy={y} r={62} opacity={0.4} />
            </g>
          ))}
        </g>
        <rect id="tp-rack" x={RACK[0]} y={RACK[1]} width={RACK[2]} height={RACK[3]} rx={3} />
        <polyline id="tp-soporte" points={linea(rutaDeSoporte())} />
      </defs>
    </svg>
  );
}

/** El plano con la capa de un servicio encendida. Decorativo: la tarjeta lo explica con texto. */
export default function PlanoSvg({ capa }: { capa: Senal["id"] }) {
  return (
    <svg className={t.plano} viewBox={`0 0 ${ANCHO} ${ALTO}`} data-capa={capa} aria-hidden="true" focusable="false">
      <use href="#tp-conos" className={t.pConos} />
      <use href="#tp-muebles" className={t.pMuebles} />
      <use href="#tp-muros" />
      <use href="#tp-cables" className={t.pCables} />
      <use href="#tp-soporte" className={t.pSoporte} />
      <use href="#tp-antenas" className={t.pAntenas} />
      <use href="#tp-rack" className={t.pRack} />
      <use href="#tp-camaras" className={t.pCamaras} />
    </svg>
  );
}
