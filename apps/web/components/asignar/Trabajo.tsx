"use client";

/**
 * A quién, a qué actividad o para qué: la parte que comparten pedir y asignar herramienta o material. Con actividad el
 * recurso se carga a ese trabajo y ya no se pregunta para qué.
 */
import { useEffect, useState } from "react";
import { CampoActividad, CampoPersona, useParaQuien, type ActividadFija } from "@/components/asignar/ParaQuien";
import ParaQue, { DESTINO_VACIO, destinoListo, destinoParaApi } from "@/components/asignar/ParaQue";
import { Field, Select } from "@/components/base";
import { listarMisActividadesParaHerramienta, type ActividadSolicitable } from "@/lib/almacen-api";
import { fetchDestinosHerramienta, type DestinosHerramienta } from "@/lib/tool-requests-api";

export type ModoRecurso = "pedir" | "asignar";

export function useTrabajo({ modo, token, actividad }: { modo: ModoRecurso; token: string; actividad?: ActividadFija | null }) {
  const asigna = modo === "asignar";
  const q = useParaQuien({ activo: asigna, actividad });
  const [mias, setMias] = useState<ActividadSolicitable[]>([]);
  const [miActividad, setMiActividad] = useState("");
  const [destinos, setDestinos] = useState<DestinosHerramienta | null>(null);
  const [para, setPara] = useState(DESTINO_VACIO);

  useEffect(() => {
    let vivo = true;
    void fetchDestinosHerramienta(token).then((d) => vivo && setDestinos(d));
    if (!asigna) {
      listarMisActividadesParaHerramienta(token).then(
        (a) => vivo && setMias(a),
        () => undefined,
      );
    }
    return () => {
      vivo = false;
    };
  }, [token, asigna]);

  const actividadId = asigna ? q.actividadId : miActividad;
  return {
    asigna,
    fija: actividad ?? null,
    q,
    mias,
    destinos,
    para,
    setPara,
    actividadId,
    elegirActividad: asigna ? q.elegirActividad : setMiActividad,
    /** El día de la actividad elegida, para proponer las fechas. */
    diaDe: (id: string): string | null =>
      (asigna ? q.actividades?.find((a) => String(a.id) === id)?.fecha : mias.find((a) => String(a.id) === id)?.fechaMaxima) ?? null,
    /** Lo primero que falta, si es a quién. */
    faltaQuien: asigna && !q.usuarioId ? "Elige a quién." : null,
    /** Lo que falta de para qué, o nada si ya se puede enviar. */
    falta: actividadId || destinoListo(para) ? null : para.destino === "PROYECTO" ? "Elige el proyecto o la actividad." : "Elige el cliente o la actividad.",
    tocado: Boolean(para.proyectoId || para.servicioClienteId || miActividad || (asigna && !actividad && q.usuarioId)),
    destino: actividadId ? {} : destinoParaApi(para),
  };
}

export type Trabajo = ReturnType<typeof useTrabajo>;

export function CampoAQuien({ t, disabled }: { t: Trabajo; disabled?: boolean }) {
  return t.asigna ? <CampoPersona q={t.q} disabled={disabled} /> : null;
}

export function CamposTrabajo({ t, disabled, onActividad }: { t: Trabajo; disabled?: boolean; onActividad?: (dia: string | null) => void }) {
  const elegir = (id: string) => {
    t.elegirActividad(id);
    onActividad?.(id ? t.diaDe(id) : null);
  };
  return (
    <>
      {t.asigna ? (
        <CampoActividad q={{ ...t.q, elegirActividad: elegir }} fija={t.fija} disabled={disabled} />
      ) : t.mias.length ? (
        <Field label="Actividad" optional hint="Se carga a ese trabajo.">
          <Select value={t.actividadId} disabled={disabled} onChange={(e) => elegir(e.target.value)}>
            <option value="">Sin actividad</option>
            {t.mias.map((a) => (
              <option key={a.id} value={a.id}>
                {[a.titulo, a.client?.name, a.anNumber].filter(Boolean).join(" · ")}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {t.actividadId ? null : <ParaQue valor={t.para} onChange={t.setPara} proyectos={t.destinos?.proyectos ?? null} servicios={t.destinos?.servicios ?? null} />}
    </>
  );
}
