"use client";

/**
 * A quién, a qué actividad o para qué: la parte que comparten pedir y asignar herramienta o material. Con actividad el
 * recurso se carga a ese trabajo y ya no se pregunta para qué.
 */
import { useEffect, useState } from "react";
import { CampoActividad, CampoPersona, useParaQuien, type ActividadFija } from "@/components/asignar/ParaQuien";
import ParaQue, { DESTINO_VACIO, destinoListo, destinoParaApi } from "@/components/asignar/ParaQue";
import { Field, Select } from "@/components/base";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import { actividadSugerida } from "@/lib/actividad-sugerida";
import { listarMisActividadesParaHerramienta } from "@/lib/almacen-api";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import { fetchDestinosHerramienta } from "@/lib/tool-requests-api";

export type ModoRecurso = "pedir" | "asignar";

export function useTrabajo({ modo, token, actividad }: { modo: ModoRecurso; token: string; actividad?: ActividadFija | null }) {
  const asigna = modo === "asignar";
  const q = useParaQuien({ activo: asigna, actividad });
  const deMias = useListaDeApoyo(asigna ? null : token, () => vaciaSinPermiso(listarMisActividadesParaHerramienta(token)), "tus actividades");
  const mias = deMias.lista;
  // Proyectos y clientes llegan en una sola respuesta.
  const deDestinos = useListaDeApoyo(token, () => vaciaSinPermiso(fetchDestinosHerramienta(token).then((d) => [d])), "los proyectos");
  const [miActividad, setMiActividad] = useState("");
  const [para, setPara] = useState(DESTINO_VACIO);
  // La que trae corriendo, o la única de hoy, viene puesta y se puede cambiar. Con dos a la vez, ninguna: la elige la persona.
  const [propuesta, setPropuesta] = useState("");
  const suya = String(actividadSugerida(mias)?.id ?? "");
  useEffect(() => {
    if (!suya || propuesta) return;
    setPropuesta(suya);
    setMiActividad((ya) => ya || suya);
  }, [suya, propuesta]);

  const actividadId = asigna ? q.actividadId : miActividad;
  return {
    asigna,
    fija: actividad ?? null,
    q,
    mias,
    deMias,
    proyectos: { ...deDestinos, lista: deDestinos.lista[0]?.proyectos ?? [] },
    servicios: { ...deDestinos, nombre: "los clientes de servicio", lista: deDestinos.lista[0]?.servicios ?? [] },
    para,
    setPara,
    propuesta,
    actividadId,
    elegirActividad: asigna ? q.elegirActividad : setMiActividad,
    /** El día de la actividad elegida, para proponer las fechas. */
    diaDe: (id: string): string | null =>
      (asigna ? q.actividades?.find((a) => String(a.id) === id)?.fecha : mias.find((a) => String(a.id) === id)?.fechaMaxima) ?? null,
    /** Lo primero que falta, si es a quién. */
    faltaQuien: asigna && !q.usuarioId ? "Elige a quién." : null,
    /** Lo que falta de para qué, o nada si ya se puede enviar. */
    falta: actividadId || destinoListo(para) ? null : para.destino === "PROYECTO" ? "Elige el proyecto o la actividad." : "Elige el cliente o la actividad.",
    tocado: Boolean(para.proyectoId || para.servicioClienteId || miActividad !== propuesta || (asigna && !actividad && q.usuarioId)),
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
  // El día de la propuesta también propone las fechas.
  useEffect(() => {
    if (t.propuesta) onActividad?.(t.diaDe(t.propuesta));
    // Una sola vez, cuando llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.propuesta]);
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
      <AvisoDeApoyo de={[t.deMias]} style={{ marginBottom: 0 }} />
      {t.actividadId ? null : <ParaQue valor={t.para} onChange={t.setPara} proyectos={t.proyectos} servicios={t.servicios} />}
    </>
  );
}
