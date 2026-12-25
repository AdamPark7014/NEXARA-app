"use client";

/**
 * «A quién» y «Actividad»: el arranque de los cuatro formularios de asignar (vehículo, viático, herramienta y
 * material). Es lo único que asignar tiene de más que pedir; el resto del formulario es el mismo.
 */
import { useEffect, useState } from "react";
import { Field, Select } from "@/components/base";
import { fetchActividadesDe, fetchOpcionesAsignar, type ActividadAsignable, type PersonaAsignable } from "@/lib/asignaciones-api";
import { formatApiError } from "@/lib/erp-api";

/** La actividad desde la que se abrió el formulario: ya no se elige. */
export type ActividadFija = { id: number; folio?: string | null; titulo: string; fecha?: string | null; responsableId?: number | null };

export type ParaQuien = {
  personas: PersonaAsignable[] | null;
  usuarioId: string;
  elegirPersona: (id: string) => void;
  persona: PersonaAsignable | null;
  actividades: ActividadAsignable[] | null;
  actividadId: string;
  elegirActividad: (id: string) => void;
  error: string | null;
};

export function useParaQuien({ activo = true, actividad }: { activo?: boolean; actividad?: ActividadFija | null } = {}): ParaQuien {
  const [personas, setPersonas] = useState<PersonaAsignable[] | null>(null);
  const [usuarioId, setUsuarioId] = useState(() => (actividad?.responsableId ? String(actividad.responsableId) : ""));
  const [actividades, setActividades] = useState<ActividadAsignable[] | null>(null);
  const [actividadId, setActividadId] = useState(() => (actividad ? String(actividad.id) : ""));
  const [error, setError] = useState<string | null>(null);
  const fija = Boolean(actividad);

  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    fetchOpcionesAsignar().then(
      (o) => vivo && setPersonas(o.personas),
      (e) => {
        if (!vivo) return;
        setPersonas([]);
        setError(formatApiError(e, "No se pudo cargar el personal"));
      },
    );
    return () => {
      vivo = false;
    };
  }, [activo]);

  useEffect(() => {
    if (!activo || fija || !usuarioId) return;
    let vivo = true;
    setActividades(null);
    // Sin sus actividades se puede seguir: la actividad es opcional.
    fetchActividadesDe(Number(usuarioId)).then(
      (a) => vivo && setActividades(a),
      () => vivo && setActividades([]),
    );
    return () => {
      vivo = false;
    };
  }, [activo, fija, usuarioId]);

  return {
    personas,
    usuarioId,
    elegirPersona: (id) => {
      setUsuarioId(id);
      if (!fija) setActividadId("");
    },
    persona: personas?.find((p) => String(p.id) === usuarioId) ?? null,
    actividades,
    actividadId,
    elegirActividad: setActividadId,
    error,
  };
}

export function CampoPersona({ q, disabled }: { q: ParaQuien; disabled?: boolean }) {
  return (
    <Field label="A quién" required>
      <Select value={q.usuarioId} onChange={(e) => q.elegirPersona(e.target.value)} disabled={disabled || !q.personas}>
        <option value="">{q.personas ? "Elige a la persona" : "Cargando…"}</option>
        {q.personas?.map((p) => (
          <option key={p.id} value={p.id}>
            {[p.nombre, p.puesto].filter(Boolean).join(" · ")}
          </option>
        ))}
      </Select>
    </Field>
  );
}

const DIA = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", weekday: "short", day: "numeric", month: "short" });
const textoDe = (a: Pick<ActividadAsignable, "titulo" | "folio" | "fecha" | "de">) =>
  [a.titulo, a.de, a.fecha ? DIA.format(new Date(a.fecha)).replace(/[.,]/g, "").replace(/ de /g, " ") : null, a.folio].filter(Boolean).join(" · ");

/** Opcional. Con ella el recurso se carga solo a ese trabajo y ya no se pregunta «para qué». */
export function CampoActividad({ q, fija, disabled }: { q: ParaQuien; fija?: ActividadFija | null; disabled?: boolean }) {
  if (fija) {
    return (
      <Field label="Actividad">
        <Select value={String(fija.id)} disabled onChange={() => undefined}>
          <option value={fija.id}>{[fija.titulo, fija.folio].filter(Boolean).join(" · ")}</option>
        </Select>
      </Field>
    );
  }
  const esperaPersona = !q.usuarioId;
  const cargando = !esperaPersona && !q.actividades;
  return (
    <Field label="Actividad" optional hint={q.actividades?.length === 0 ? "No tiene actividades abiertas." : "Se carga a ese trabajo."}>
      <Select value={q.actividadId} onChange={(e) => q.elegirActividad(e.target.value)} disabled={disabled || esperaPersona || cargando || !q.actividades?.length}>
        <option value="">{esperaPersona ? "Primero elige a la persona" : cargando ? "Cargando…" : "Sin actividad"}</option>
        {q.actividades?.map((a) => (
          <option key={a.id} value={a.id}>
            {textoDe(a)}
          </option>
        ))}
      </Select>
    </Field>
  );
}
