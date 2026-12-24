"use client";

import { useMemo, useState } from "react";
import { Checkbox, SearchInput } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { contar } from "@/lib/plural";
import type { PersonaDelEquipo } from "./Comunes";
import s from "./tablero.module.css";

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Escoger a varios del equipo: los elegidos van arriba y se buscan por nombre. */
export default function ElegirPersonas({
  titulo,
  personas,
  elegidos,
  onCambio,
}: {
  titulo: string;
  personas: PersonaDelEquipo[];
  elegidos: number[];
  onCambio: (ids: number[]) => void;
}) {
  const [q, setQ] = useState("");
  // El orden se fija al abrir: marcar a alguien no le mueve la lista bajo el dedo.
  const [primero] = useState(() => new Set(elegidos));
  const visibles = useMemo(() => {
    const filtro = sinAcentos(q.trim());
    const lista = filtro ? personas.filter((p) => sinAcentos(p.nombre).includes(filtro)) : personas;
    return [...lista].sort((a, b) => Number(primero.has(b.id)) - Number(primero.has(a.id)));
  }, [personas, q, primero]);

  return (
    <fieldset className={s.elegir}>
      <legend>
        {titulo} · {contar(elegidos.length, "persona")}
      </legend>
      <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar persona" aria-label="Buscar persona" />
      <div className={s.personas}>
        {visibles.length ? (
          visibles.map((p) => (
            <label key={p.id} className={s.persona}>
              <Persona nombre={p.nombre} avatarUrl={p.avatarUrl} tam={28} />
              <span>{p.nombre}</span>
              <Checkbox
                checked={elegidos.includes(p.id)}
                onChange={(e) => onCambio(e.target.checked ? [...elegidos, p.id] : elegidos.filter((x) => x !== p.id))}
              />
            </label>
          ))
        ) : (
          <p className={s.pista} style={{ padding: 10 }}>
            {personas.length ? "Nadie coincide con la búsqueda." : "No se pudo cargar al equipo. Cierra y vuelve a intentar."}
          </p>
        )}
      </div>
    </fieldset>
  );
}
