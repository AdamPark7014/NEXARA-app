"use client";

/**
 * «A quién» y «Actividad»: el arranque de los cuatro formularios de asignar (vehículo, viático, herramienta y
 * material). Es lo único que asignar tiene de más que pedir; el resto del formulario es el mismo.
 */
import { useState } from "react";
import { Field, Select } from "@/components/base";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import { fetchActividadesDe, fetchOpcionesAsignar, type ActividadAsignable, type PersonaAsignable } from "@/lib/asignaciones-api";
import { rotuloDeApoyo, useListaDeApoyo, type CargaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";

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
  /** En qué quedó cada carga, para avisar y reintentar. */
  dePersonas: CargaDeApoyo & { lista: PersonaAsignable[] };
  deActividades: CargaDeApoyo;
};

export function useParaQuien({ activo = true, actividad }: { activo?: boolean; actividad?: ActividadFija | null } = {}): ParaQuien {
  const [usuarioId, setUsuarioId] = useState(() => (actividad?.responsableId ? String(actividad.responsableId) : ""));
  const [actividadId, setActividadId] = useState(() => (actividad ? String(actividad.id) : ""));
  const fija = Boolean(actividad);

  const dePersonas = useListaDeApoyo(activo ? "personas" : null, async () => (await fetchOpcionesAsignar()).personas, "las personas");
  // Sin sus actividades se puede seguir: la actividad es opcional. Cada respuesta dice de quién es, para no enseñar las de otra persona.
  const leidas = useListaDeApoyo(
    activo && !fija && usuarioId ? usuarioId : null,
    async () => [{ de: usuarioId, suyas: await vaciaSinPermiso(fetchActividadesDe(Number(usuarioId))) }],
    "las actividades",
  );
  const suyas = leidas.lista[0]?.de === usuarioId ? leidas.lista[0].suyas : null;
  const deActividades: CargaDeApoyo = { ...leidas, noCargo: !suyas && (leidas.estado === "fallo" || leidas.estado === "reintentando") };
  const personas = dePersonas.estado === "lista" || dePersonas.lista.length ? dePersonas.lista : null;
  const actividades = suyas ?? (deActividades.noCargo ? [] : null);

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
    dePersonas,
    deActividades,
  };
}

export function CampoPersona({ q, disabled }: { q: ParaQuien; disabled?: boolean }) {
  return (
    <>
      <AvisoDeApoyo de={[q.dePersonas]} style={{ marginBottom: 0 }} />
      <Field label="A quién" required>
        <Select value={q.usuarioId} onChange={(e) => q.elegirPersona(e.target.value)} disabled={disabled || !q.personas}>
          <option value="">{rotuloDeApoyo(q.dePersonas, { elige: "Elige a la persona", vacia: "No hay personas a quienes asignar", fallo: "No cargaron" })}</option>
          {q.personas?.map((p) => (
            <option key={p.id} value={p.id}>
              {[p.nombre, p.puesto].filter(Boolean).join(" · ")}
            </option>
          ))}
        </Select>
      </Field>
    </>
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
    <>
      <AvisoDeApoyo de={[q.deActividades]} style={{ marginBottom: 0 }} />
      <Field label="Actividad" optional hint={q.actividades?.length === 0 && !q.deActividades.noCargo ? "No tiene actividades abiertas." : "Se carga a ese trabajo."}>
        <Select value={q.actividadId} onChange={(e) => q.elegirActividad(e.target.value)} disabled={disabled || esperaPersona || cargando || !q.actividades?.length}>
          <option value="">{esperaPersona ? "Primero elige a la persona" : cargando ? "Cargando…" : "Sin actividad"}</option>
          {q.actividades?.map((a) => (
            <option key={a.id} value={a.id}>
              {textoDe(a)}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}
