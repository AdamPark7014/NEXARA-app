"use client";

import { useEffect, useState } from "react";
import IconoColor from "@/components/ui/IconoColor";
import { fetchMiSemana, filasHoy, filasSemana, type FilaAsistencia, type RangoPropio } from "@/lib/mi-semana-asistencia";
import s from "./mi-semana.module.css";

/** Qué dibujo de color lleva cada fila (los mismos de los módulos, como en las apps). */
const DIBUJO: Record<FilaAsistencia["clave"], string> = {
  entrada: "asistencias",
  salida: "asistencias",
  horas: "kpis-equipo",
  dias: "pizarra",
  promedio: "asistencias",
};

function Lista({ titulo, filas }: { titulo: string; filas: FilaAsistencia[] }) {
  return (
    <section className={s.seccion} aria-label={titulo}>
      <h3 className={s.titulo}>{titulo}</h3>
      <ul className={s.lista}>
        {filas.map((f) => (
          <li key={f.clave} className={s.fila}>
            <span className={s.icono} aria-hidden="true">
              <IconoColor clave={DIBUJO[f.clave]} size={22} />
            </span>
            <span className={s.nombre}>{f.titulo}</span>
            <span className={s.valor} data-tenue={f.tenue ? "" : undefined}>
              {f.valor}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * «Hoy» y «Esta semana» en lenguaje de lista (maqueta v4): lo mismo que «Mi día» de las apps.
 * Si la consulta falla no pinta nada: la tarjeta de «Mi jornada» sigue funcionando igual.
 */
export default function MiSemanaAsistencia({ token }: { token: string | null }) {
  const [rango, setRango] = useState<RangoPropio | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    fetchMiSemana(token)
      .then((r) => vivo && setRango(r))
      .catch(() => vivo && setRango(null))
      .finally(() => vivo && setListo(true));
    return () => {
      vivo = false;
    };
  }, [token]);

  if (!token || !listo || !rango) return null;
  return (
    <div className={s.par}>
      <Lista titulo="Hoy" filas={filasHoy(rango)} />
      <Lista titulo="Esta semana" filas={filasSemana(rango)} />
    </div>
  );
}
