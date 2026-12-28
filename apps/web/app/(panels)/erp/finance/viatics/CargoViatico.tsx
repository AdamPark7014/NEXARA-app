"use client";

import { useEffect, useState } from "react";
import { Checkbox, Field, Segmented, Select } from "@/components/base";
import { ETIQUETA_DESTINO, fetchOpcionesDestino, fetchRubros, fetchServiciosOpciones, type DestinoGasto, type Rubro } from "@/lib/gastos-panel-api";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import { rotuloDeApoyo, useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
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
  const proyectos = useListaDeApoyo("proyectos", () => vaciaSinPermiso(fetchOpcionesDestino().then((o) => o?.proyectos ?? [])), "los proyectos");
  const servicios = useListaDeApoyo("servicios", () => vaciaSinPermiso(fetchServiciosOpciones()), "los clientes de servicio");
  const [rubros, setRubros] = useState<Rubro[]>(RUBROS_DE_RESPALDO);
  useEffect(() => {
    let vivo = true;
    void fetchRubros(true).then(
      (x) => vivo && x.length > 0 && setRubros(x),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);
  return { proyectos, servicios, rubros };
}

export type CatalogosDeCargo = ReturnType<typeof useCatalogosDeCargo>;

/** Qué falta para saber a qué se carga; con una actividad elegida basta, el servidor saca su proyecto. */
export function faltaDelCargo(c: CargoForm, conActividad: boolean): string | null {
  if (c.destino === "PROYECTO") return c.proyectoId || conActividad ? null : "elige el proyecto";
  if (c.destino === "SERVICIO") return c.servicioClienteId ? null : "elige el cliente de servicio";
  if (c.destino === "OPERATIVO" || conActividad) return null;
  return "di si es de un proyecto, de un servicio u operativo";
}

export const esSoloForaneo = (categoria: string, rubros: readonly Rubro[]) => Boolean(rubros.find((r) => r.clave === categoria)?.soloForaneo);

/** Casetas y hospedaje solo existen fuera de la ciudad: elegirlos ya lo dice, sin pedir que marquen la casilla. */
export function cargoParaApi(c: CargoForm, categoria: string, rubros: readonly Rubro[]): Cargo {
  if (!c.destino || (c.destino === "PROYECTO" && !c.proyectoId)) return {};
  return {
    destino: c.destino,
    proyectoId: c.destino === "PROYECTO" ? Number(c.proyectoId) : null,
    servicioClienteId: c.destino === "SERVICIO" ? Number(c.servicioClienteId) : null,
    foraneo: c.foraneo || esSoloForaneo(categoria, rubros),
  };
}

type DeForaneo = { valor: boolean; onChange: (v: boolean) => void; catalogos: CatalogosDeCargo; categoria: string; disabled?: boolean };

/** Casetas y hospedaje ya lo son. También se pregunta con actividad: de ella sale a qué se carga, no si se viaja. */
export function CasillaForaneo({ valor, onChange, catalogos, categoria, disabled }: DeForaneo) {
  const solo = esSoloForaneo(categoria, catalogos.rubros);
  return (
    <div className={s.completo}>
      <Checkbox label="Fuera de la ciudad" checked={valor || solo} disabled={disabled || solo} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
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
      <AvisoDeApoyo
        de={valor.destino === "PROYECTO" ? [catalogos.proyectos] : valor.destino === "SERVICIO" ? [catalogos.servicios] : []}
        style={{ gridColumn: "1 / -1", marginBottom: 0 }}
      />
      {valor.destino === "PROYECTO" ? (
        <Field label="Proyecto" fullWidth>
          <Select value={valor.proyectoId} disabled={disabled} onChange={(e) => onChange({ ...valor, proyectoId: e.target.value })}>
            <option value="">{rotuloDeApoyo(catalogos.proyectos, { elige: "Elige el proyecto", vacia: "No hay proyectos activos", fallo: "No cargaron" })}</option>
            {catalogos.proyectos.lista.map((p) => (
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
            disabled={disabled || catalogos.servicios.lista.length === 0}
            onChange={(e) => onChange({ ...valor, servicioClienteId: e.target.value })}
          >
            <option value="">{rotuloDeApoyo(catalogos.servicios, { elige: "Elige el cliente", vacia: "Aún no hay clientes de servicio", fallo: "No cargaron" })}</option>
            {catalogos.servicios.lista.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <CasillaForaneo valor={valor.foraneo} onChange={(foraneo) => onChange({ ...valor, foraneo })} catalogos={catalogos} categoria={categoria} disabled={disabled} />
    </>
  );
}
