"use client";

import { Field, Segmented, Select } from "@/components/base";
import { ETIQUETA_DESTINO, type DestinoGasto, type OpcionServicio, type OpcionesDestino } from "@/lib/gastos-panel-api";

export type ValorDestino = { destino: DestinoGasto; proyectoId: string; servicioClienteId: string };

export const DESTINO_VACIO: ValorDestino = { destino: "PROYECTO", proyectoId: "", servicioClienteId: "" };

const DESTINOS = (["PROYECTO", "SERVICIO", "OPERATIVO"] as const).map((id) => ({ id, label: ETIQUETA_DESTINO[id] }));

export const destinoListo = (d: ValorDestino) => (d.destino !== "PROYECTO" || Boolean(d.proyectoId)) && (d.destino !== "SERVICIO" || Boolean(d.servicioClienteId));

export const destinoParaApi = (d: ValorDestino) => ({
  destino: d.destino,
  proyectoId: d.destino === "PROYECTO" ? Number(d.proyectoId) : null,
  servicioClienteId: d.destino === "SERVICIO" ? Number(d.servicioClienteId) : null,
});

/** «¿Para qué?»: un proyecto, un cliente de servicio o algo de la oficina. Lo usan prestar y pedir. */
export default function ParaQue({
  valor,
  onChange,
  proyectos,
  servicios,
}: {
  valor: ValorDestino;
  onChange: (v: ValorDestino) => void;
  /** `null` mientras cargan. */
  proyectos: OpcionesDestino["proyectos"] | null;
  servicios: OpcionServicio[] | null;
}) {
  return (
    <>
      <Field label="Para qué">
        <div>
          <Segmented ariaLabel="Para qué" value={valor.destino} onChange={(destino) => onChange({ ...valor, destino })} items={DESTINOS} />
        </div>
      </Field>
      {valor.destino === "PROYECTO" ? (
        <Field label="Proyecto" required>
          <Select value={valor.proyectoId} onChange={(e) => onChange({ ...valor, proyectoId: e.target.value })} disabled={!proyectos}>
            <option value="">{proyectos ? "Elige el proyecto" : "Cargando…"}</option>
            {proyectos?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {valor.destino === "SERVICIO" ? (
        <Field label="Cliente de servicio" required hint={servicios?.length === 0 ? "Aún no hay clientes de servicio. Usa Operativo o un proyecto." : undefined}>
          <Select value={valor.servicioClienteId} onChange={(e) => onChange({ ...valor, servicioClienteId: e.target.value })} disabled={!servicios?.length}>
            <option value="">Elige el cliente</option>
            {servicios?.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
    </>
  );
}
