"use client";

import { Button } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import type { EquipoSupervision, PersonaEquipo } from "@/lib/supervision-api";
import { diaDe, horaDelDia, horario, type Borrador } from "@/lib/supervision-plan";
import s from "./supervision.module.css";

/** A quién le falta algo ese día: primero quien no tiene nada. */
/** Sin nadie a cargo y sin nada ese día, la lista repetía «Tu plan» con «Sin nada todavía». */
export const sobraLaLista = (datos: EquipoSupervision, filas: { personaId?: number | null }[], yo: number | null | undefined) =>
  datos.equipo.every((p) => p.id === yo) && !datos.yaTienen.some((t) => t.personaId === yo) && !filas.some((r) => r.personaId === yo);

export default function TuGente({
  datos,
  filas,
  fecha,
  yo,
  onPlanear,
}: {
  datos: EquipoSupervision;
  /** Renglones del plan, mandados o por mandar. */
  filas: Borrador[];
  fecha: string;
  yo: number;
  onPlanear: (p: PersonaEquipo) => void;
}) {
  const deCadaQuien = datos.equipo.map((p) => ({
    p,
    enPlan: filas.filter((r) => r.personaId === p.id),
    // Lo que ya salió de este mismo plan no se cuenta dos veces.
    ya: datos.yaTienen.filter((t) => t.personaId === p.id && !filas.some((r) => r.actividadCreadaId === t.id)),
  }));
  const libres = deCadaQuien.filter((x) => !x.enPlan.length && !x.ya.length);
  // Encargado de un área sin nadie a su cargo: la lista es solo él, y no se cuenta como gente.
  const soloYo = datos.equipo.every((p) => p.id === yo);
  const orden = [...libres, ...deCadaQuien.filter((x) => x.enPlan.length || x.ya.length)];
  return (
    <div className={s.panel}>
      <header className={s.texto}>
        <h2 className={s.titulo}>{soloYo ? "Lo que ya tienes" : "Tu gente"} el {diaDe(fecha)}</h2>
        {soloYo ? null : (
          <p className={s.pista}>{libres.length ? `${libres.length} de ${datos.equipo.length} sin nada para ese día` : "Todos tienen algo para ese día"}</p>
        )}
      </header>
      <ul className={s.gente}>
        {orden.map(({ p, enPlan, ya }) => (
          <li key={p.id}>
            <Persona nombre={p.nombre} avatarUrl={p.avatarUrl} tam={32} />
            <span className={s.texto}>
              <b>
                {p.nombre}
                {p.id === yo ? " (tú)" : ""}
              </b>
              {enPlan.map((r) => (
                <span key={r.id} className={s.pista}>
                  {[horario(r), r.actividad].filter(Boolean).join(" · ")}
                </span>
              ))}
              {ya.map((t) => (
                <span key={t.id} className={s.pista}>
                  Ya tiene: {[horaDelDia(t.inicio), t.titulo].filter(Boolean).join(" · ")}
                </span>
              ))}
              {!enPlan.length && !ya.length ? <span className={s.pista}>Sin nada todavía</span> : null}
            </span>
            {!enPlan.length ? (
              <Button size="sm" aria-label={`Planear a ${p.nombre}`} onClick={() => onPlanear(p)}>
                Planear
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
