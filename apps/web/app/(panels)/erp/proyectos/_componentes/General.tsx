"use client";

import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import type { ReactNode } from "react";
import { LinkButton, RecordSection } from "@/components/base";
import { formatoFecha, type ProyectoDetalle } from "@/lib/proyectos-api";
import { diasEntre } from "@/lib/proyecto-plan";
import { contar } from "@/lib/plural";
import type { SeccionProps } from "./tipos";
import g from "./general.module.css";

/** Etapas a la vista en General; las demás, en Plan. */
const MAX_ETAPAS = 6;

/** «Venció hace 7 días», «Hoy», «En 13 días». */
export function cuandoToca(fecha: string | null | undefined, hoy: string): { texto: string; vencida: boolean } {
  const d = diasEntre(hoy, fecha);
  if (d === null) return { texto: "Sin fecha", vencida: false };
  if (d === 0) return { texto: "Hoy", vencida: false };
  if (d < 0) return { texto: `Venció hace ${contar(-d, "día")}`, vencida: true };
  return { texto: `En ${contar(d, "día")}`, vencida: false };
}

/** Un renglón que abre su sección: nombre a la izquierda, cómo va a la derecha. Sin `onClick` solo informa. */
export function Renglon({ nombre, valor, aviso, sub, onClick }: { nombre: string; valor?: ReactNode; aviso?: boolean; sub?: ReactNode; onClick?: () => void }) {
  const dentro = (
    <>
      <span className={g.nombre}>
        {nombre}
        {sub ? <small>{sub}</small> : null}
      </span>
      {valor != null ? (
        <span className={g.valor} data-aviso={aviso || undefined}>
          {valor}
        </span>
      ) : null}
      {onClick ? <ChevronRightRoundedIcon fontSize="inherit" className={g.flecha} aria-hidden="true" /> : null}
    </>
  );
  return (
    <li>
      {onClick ? (
        <button type="button" className={g.renglon} onClick={onClick}>
          {dentro}
        </button>
      ) : (
        <div className={g.renglon}>{dentro}</div>
      )}
    </li>
  );
}

export function EtapasCortas({ proyecto: p, hoy, irA }: { proyecto: ProyectoDetalle; hoy: string; irA?: SeccionProps["irA"] }) {
  const vivas = p.milestones.filter((m) => m.status !== "CANCELADO");
  const cerrado = p.status === "COMPLETED" || p.status === "CANCELLED";
  // Con muchas, primero lo que falta: lo cumplido ya no pide nada.
  const cumplidas = vivas.filter((m) => m.status === "CUMPLIDO");
  const orden = vivas.length > MAX_ETAPAS ? [...vivas.filter((m) => m.status !== "CUMPLIDO"), ...cumplidas] : vivas;
  const avance = p.resumen.avance.porcentaje;
  return (
    <RecordSection title="Etapas" end={avance != null && vivas.length ? <span className={g.cuenta}>{avance} % de avance</span> : null}>
      {vivas.length ? (
        <ul className={g.lista}>
          {orden.slice(0, MAX_ETAPAS).map((m) => {
            const hecha = m.status === "CUMPLIDO";
            const toca = cuandoToca(m.plannedDate, hoy);
            const vencida = !hecha && !cerrado && toca.vencida;
            const fecha = hecha ? m.actualDate ?? m.plannedDate : m.plannedDate;
            return (
              <Renglon
                key={m.id}
                nombre={m.name}
                sub={fecha ? formatoFecha(fecha, false) : undefined}
                valor={hecha ? "Cumplida" : cerrado ? "Sin cumplir" : toca.texto}
                aviso={vencida}
              />
            );
          })}
        </ul>
      ) : (
        <p className={g.vacio}>Todavía no hay etapas con fecha.</p>
      )}
      {irA && (vivas.length > MAX_ETAPAS || !vivas.length) ? (
        <LinkButton onClick={() => irA("cronograma")}>{vivas.length ? `Ver las ${vivas.length} etapas` : "Agregar etapas"}</LinkButton>
      ) : null}
    </RecordSection>
  );
}

/** Alcance, requerimientos e historial: antes eran una segunda fila de pestañas. */
export function LoQueHayQueEntregar({ proyecto: p, irA }: { proyecto: ProyectoDetalle; irA?: SeccionProps["irA"] }) {
  const r = p.resumen.requerimientos;
  return (
    <RecordSection title="Lo que hay que entregar">
      <ul className={g.lista}>
        <Renglon nombre="Alcance" valor={p.scopeItems.length ? contar(p.scopeItems.length, "partida") : "Sin capturar"} onClick={irA ? () => irA("alcance") : undefined} />
        <Renglon
          nombre="Requerimientos"
          valor={!r.total ? "Sin capturar" : r.pendientes ? `${r.pendientes === 1 ? "Falta" : "Faltan"} ${r.pendientes} de ${r.total}` : "Completos"}
          aviso={r.pendientes > 0}
          onClick={irA ? () => irA("requerimientos") : undefined}
        />
        {irA ? <Renglon nombre="Historial de cambios" onClick={() => irA("historial")} /> : null}
      </ul>
    </RecordSection>
  );
}
