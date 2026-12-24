"use client";

import { useEffect, useState } from "react";
import { Checkbox, Field, Segmented, Select } from "@/components/base";
import { ETIQUETA_DESTINO, fetchOpcionesDestino, fetchRubros, fetchServiciosOpciones, type DestinoGasto, type OpcionServicio, type Rubro } from "@/lib/gastos-panel-api";
import { formatApiError } from "@/lib/erp-api";
import type { CargoViatico as Cargo } from "@/lib/viatics-api";
import { categoriaLabel } from "./_parts";
import s from "./viatics.module.css";

/** Lo que ofrecía la pantalla antes de leer los rubros de la API; queda de respaldo si no contesta. */
const RUBROS_DE_RESPALDO: Rubro[] = ["ALIMENTACION", "COMBUSTIBLE", "CASETA", "HOSPEDAJE", "TRANSPORTE", "OTROS"].map((clave) => ({
  clave,
  etiqueta: categoriaLabel(clave),
  soloForaneo: clave === "CASETA" || clave === "HOSPEDAJE",
}));

export type CargoForm = { destino: DestinoGasto | ""; proyectoId: string; servicioClienteId: string; foraneo: boolean };
export const cargoVacio = (): CargoForm => ({ destino: "", proyectoId: "", servicioClienteId: "", foraneo: false });

/** Proyectos, clientes de servicio y rubros. Se piden al abrir el formulario, no con la pantalla. */
export function useCatalogosDeCargo() {
  const [proyectos, setProyectos] = useState<Array<{ id: number; title: string }>>([]);
  const [servicios, setServicios] = useState<OpcionServicio[]>([]);
  const [rubros, setRubros] = useState<Rubro[]>(RUBROS_DE_RESPALDO);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void fetchOpcionesDestino().then(
      (o) => vivo && setProyectos(o?.proyectos ?? []),
      (e) => vivo && setError(formatApiError(e, "No se pudieron cargar los proyectos")),
    );
    void fetchServiciosOpciones().then((x) => vivo && setServicios(x));
    void fetchRubros(true).then(
      (x) => vivo && x.length > 0 && setRubros(x),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);
  return { proyectos, servicios, rubros, error };
}

export type CatalogosDeCargo = ReturnType<typeof useCatalogosDeCargo>;

/** Qué falta para saber a qué se carga; con una actividad elegida basta, el servidor saca su proyecto. */
export function faltaDelCargo(c: CargoForm, conActividad: boolean): string | null {
  if (c.destino === "PROYECTO") return c.proyectoId || conActividad ? null : "elige el proyecto";
  if (c.destino === "SERVICIO") return c.servicioClienteId ? null : "elige el cliente de servicio";
  if (c.destino === "OPERATIVO" || conActividad) return null;
  return "di si es de un proyecto, de un servicio u operativo";
}

/** Casetas y hospedaje solo existen fuera de la ciudad: elegirlos ya lo dice, sin pedir que marquen la casilla. */
export function cargoParaApi(c: CargoForm, categoria: string, rubros: readonly Rubro[]): Cargo {
  if (!c.destino || (c.destino === "PROYECTO" && !c.proyectoId)) return {};
  return {
    destino: c.destino,
    proyectoId: c.destino === "PROYECTO" ? Number(c.proyectoId) : null,
    servicioClienteId: c.destino === "SERVICIO" ? Number(c.servicioClienteId) : null,
    foraneo: c.foraneo || Boolean(rubros.find((r) => r.clave === categoria)?.soloForaneo),
  };
}

export default function CargoViatico({
  valor,
  onChange,
  catalogos,
  categoria,
  error,
  disabled,
}: {
  valor: CargoForm;
  onChange: (c: CargoForm) => void;
  catalogos: CatalogosDeCargo;
  categoria: string;
  error?: string;
  disabled?: boolean;
}) {
  const soloForaneo = Boolean(catalogos.rubros.find((r) => r.clave === categoria)?.soloForaneo);
  return (
    <>
      <div className={s.completo}>
        <span className={s.etiqueta}>A qué se carga</span>
        <Segmented<DestinoGasto>
          ariaLabel="A qué se carga"
          items={(["PROYECTO", "SERVICIO", "OPERATIVO"] as const).map((d) => ({ id: d, label: ETIQUETA_DESTINO[d] }))}
          value={valor.destino || null}
          onChange={(destino) => onChange({ ...valor, destino })}
        />
        {error ? (
          <div role="alert" className={s.errorCampo}>
            {error}
          </div>
        ) : null}
      </div>
      {valor.destino === "PROYECTO" ? (
        <Field label="Proyecto" fullWidth hint={catalogos.error ?? undefined}>
          <Select value={valor.proyectoId} disabled={disabled} onChange={(e) => onChange({ ...valor, proyectoId: e.target.value })}>
            <option value="">Elige el proyecto</option>
            {catalogos.proyectos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {valor.destino === "SERVICIO" ? (
        <Field label="Cliente de servicio" fullWidth>
          <Select
            value={valor.servicioClienteId}
            disabled={disabled || catalogos.servicios.length === 0}
            onChange={(e) => onChange({ ...valor, servicioClienteId: e.target.value })}
          >
            <option value="">{catalogos.servicios.length ? "Elige el cliente" : "Aún no hay clientes de servicio"}</option>
            {catalogos.servicios.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <div className={s.completo}>
        <Checkbox
          label="Fuera de la ciudad"
          checked={valor.foraneo || soloForaneo}
          disabled={disabled || soloForaneo}
          onChange={(e) => onChange({ ...valor, foraneo: e.target.checked })}
        />
      </div>
    </>
  );
}
