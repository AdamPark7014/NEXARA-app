"use client";

import { dinero } from "@/lib/gastos-panel-api";
import type { PasoId, ResumenPaso } from "@/lib/viaticos-pasos";
import s from "./PasosViaticos.module.css";

/**
 * La secuencia de un viático a la vista: cinco pasos numerados, cuántos hay en cada uno, cuánto suman y de quién es.
 * Se toca un paso para ver solo los suyos; se vuelve a tocar para verlos todos.
 */
export default function PasosViaticos({ pasos, elegido, onElegir }: { pasos: readonly ResumenPaso[]; elegido: PasoId | null; onElegir: (p: PasoId | null) => void }) {
  return (
    <ol className={s.pasos} aria-label="Pasos de un viático">
      {pasos.map((p, i) => (
        <li key={p.id}>
          <button type="button" className={s.paso} aria-pressed={elegido === p.id} data-toca={p.teTocan > 0} onClick={() => onElegir(elegido === p.id ? null : p.id)}>
            <span className={s.numero} aria-hidden="true">{i + 1}</span>
            <span className={s.titulo}>{p.titulo}</span>
            <span className={s.cuantos}>{p.cuantos}</span>
            <span className={s.monto}>{p.monto > 0 ? dinero(p.monto) : " "}</span>
            <span className={p.teTocan > 0 ? `${s.quien} ${s.toca}` : s.quien}>
              {p.teTocan > 0 ? (p.teTocan === 1 ? "Te toca 1" : `Te tocan ${p.teTocan}`) : p.quien}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
