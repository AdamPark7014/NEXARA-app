"use client";

import type { AccionMasiva } from "@/lib/cotizaciones-masivo";
import { Ico } from "./iconos";
import s from "./cotizaciones.module.css";

/**
 * Barra flotante oscura de las filas marcadas: «3 seleccionadas · $316,077.60 | acciones | ×».
 * Solo trae las acciones que la API sabe hacer (una por una): pasar a un compañero, marcar revisada y descartar.
 */
export default function BarraMasiva({
  cuantas,
  suma,
  onAccion,
  onQuitar,
}: {
  cuantas: number;
  /** El importe de lo marcado, solo si todas traen importe en la misma moneda. */
  suma: string | null;
  onAccion: (accion: AccionMasiva) => void;
  onQuitar: () => void;
}) {
  return (
    <div className={s.barraHost}>
      <div className={s.barra} role="toolbar" aria-label="Acciones de las cotizaciones marcadas">
        <strong className={s.barraCuenta} aria-live="polite">
          {cuantas === 1 ? "1 seleccionada" : `${cuantas} seleccionadas`}
          {suma ? <small>{suma}</small> : null}
        </strong>
        <span className={s.barraSep} aria-hidden="true" />
        <div className={s.barraAcciones}>
          <button type="button" className={s.barraBoton} onClick={() => onAccion("pasar")}>
            <Ico nombre="user" />
            Pasar a un compañero
          </button>
          <button type="button" className={s.barraBoton} onClick={() => onAccion("revisar")}>
            <Ico nombre="check" />
            Marcar revisadas
          </button>
          <button type="button" className={s.barraBoton} onClick={() => onAccion("descartar")}>
            <Ico nombre="ban" />
            Descartar
          </button>
        </div>
        <span className={s.barraSep} aria-hidden="true" />
        <button type="button" className={s.barraQuitar} onClick={onQuitar} aria-label="Quitar selección" title="Quitar selección">
          <Ico nombre="x" size={14} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
