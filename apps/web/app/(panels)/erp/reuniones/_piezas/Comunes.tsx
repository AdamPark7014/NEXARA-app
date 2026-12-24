"use client";

import CallOutlinedIcon from "@mui/icons-material/CallOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import { Persona } from "@/components/cotizaciones/persona";
import type { MedioReunion } from "@/lib/meetings-api";
import s from "./tablero.module.css";

/** Cuadro de color de la reunión: morado si es junta, verde si fue una llamada. */
export function Sello({ medio, grande = false }: { medio?: MedioReunion; grande?: boolean }) {
  return (
    <span className={s.sello} data-medio={medio ?? "PERSONA"} data-grande={grande ? "" : undefined} aria-hidden="true">
      {medio === "LLAMADA" ? <CallOutlinedIcon /> : medio === "VIDEO" ? <VideocamOutlinedIcon /> : <GroupsOutlinedIcon />}
    </span>
  );
}

/** Quiénes, encimados; los que no caben, en número. */
export function Gente({
  personas,
  total,
  max = 6,
}: {
  personas: Array<{ id: number; nombre: string; avatarUrl?: string | null }>;
  total?: number;
  max?: number;
}) {
  const cuantos = Math.max(total ?? 0, personas.length);
  if (!cuantos) return null;
  const visibles = personas.slice(0, cuantos > max ? max - 1 : max);
  const resto = cuantos - visibles.length;
  return (
    <span
      className={s.gente}
      role="img"
      aria-label={personas.map((p) => p.nombre).join(", ") + (cuantos > personas.length ? ` y ${cuantos - personas.length} más` : "")}
    >
      {visibles.map((p) => (
        <Persona key={p.id} nombre={p.nombre} avatarUrl={p.avatarUrl} tam={28} />
      ))}
      {resto > 0 ? <span className={s.masGente}>+{resto}</span> : null}
    </span>
  );
}

/** Lo mismo que usan todas las piezas para elegir a alguien del equipo. */
export type PersonaDelEquipo = { id: number; nombre: string; avatarUrl?: string | null };
