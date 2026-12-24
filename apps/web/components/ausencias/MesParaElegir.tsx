"use client";

import { useState } from "react";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Button } from "@/components/base";
import { diaSemana, diasDelMes, sumarMeses, tituloMes } from "@/lib/ausencias-api";
import { diaLargo } from "@/lib/horarios-api";
import s from "./ausencias.module.css";

const LETRAS = ["L", "M", "M", "J", "V", "S", "D"];

/** Un mes para tocar días sueltos o seguidos. `ocupados` ya tienen algo y no se eligen aquí. */
export default function MesParaElegir({
  elegidos,
  ocupados,
  minimo,
  mesInicial,
  onCambiar,
}: {
  elegidos: string[];
  ocupados?: Map<string, string>;
  minimo?: string;
  mesInicial: string;
  onCambiar: (fecha: string) => void;
}) {
  const [mes, setMes] = useState(mesInicial);
  const dias = diasDelMes(mes);
  const hueco = (diaSemana(dias[0]) + 6) % 7;
  return (
    <div className={s.mes}>
      <div className={s.mesBarra}>
        <Button variant="ghost" size="sm" icon aria-label="Mes anterior" onClick={() => setMes(sumarMeses(mes, -1))}>
          <ChevronLeftIcon fontSize="small" />
        </Button>
        <strong aria-live="polite">{tituloMes(mes)}</strong>
        <Button variant="ghost" size="sm" icon aria-label="Mes siguiente" onClick={() => setMes(sumarMeses(mes, 1))}>
          <ChevronRightIcon fontSize="small" />
        </Button>
      </div>
      <div className={s.mesDias} role="group" aria-label={tituloMes(mes)}>
        {LETRAS.map((l, i) => (
          <span key={i} className={s.mesLetra} aria-hidden="true">
            {l}
          </span>
        ))}
        {dias.map((f, i) => {
          const ocupado = ocupados?.get(f);
          return (
            <button
              key={f}
              type="button"
              className={s.mesDia}
              style={i === 0 ? { gridColumnStart: hueco + 1 } : undefined}
              aria-pressed={elegidos.includes(f)}
              aria-label={ocupado ? `${diaLargo(f)}, ${ocupado}` : diaLargo(f)}
              title={ocupado}
              data-ocupado={ocupado ? "" : undefined}
              disabled={Boolean(ocupado) || (minimo ? f < minimo : false)}
              onClick={() => onCambiar(f)}
            >
              {Number(f.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
