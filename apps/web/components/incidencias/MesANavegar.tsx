"use client";

import { Ico } from "@/components/cotizaciones/iconos";
import { hoyMx, moverMes, nombreDelMes } from "@/lib/incidencias-rh";
import s from "./incidencias.module.css";

export default function MesANavegar({ mes, onCambio }: { mes: string; onCambio: (mes: string) => void }) {
  return (
    <div className={s.mes} role="group" aria-label="Mes">
      <button type="button" aria-label="Mes anterior" onClick={() => onCambio(moverMes(mes, -1))}>
        <Ico nombre="left" size={16} />
      </button>
      <span aria-live="polite">{nombreDelMes(mes)}</span>
      <button type="button" aria-label="Mes siguiente" disabled={mes >= hoyMx().slice(0, 7)} onClick={() => onCambio(moverMes(mes, 1))}>
        <Ico nombre="right" size={16} />
      </button>
    </div>
  );
}
