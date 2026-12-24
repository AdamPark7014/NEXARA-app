"use client";

/**
 * «¿De qué es?» (10.2, Adam 13-12-2026): una reunión es de un proyecto, de un cliente de servicio, de un cliente
 * final o interna. Así aparece en la ficha del proyecto o del cliente. La regla y la validación viven en la API;
 * aquí solo se elige.
 */

import { useEffect, useMemo, useState } from "react";
import {
  DESTINO_REUNION_LABEL,
  opcionesDeQueEs,
  type DestinoReunion,
  type OpcionesDeQueEs,
  type PedidoDeQueEs,
} from "@/lib/meetings-api";
import { formatApiError } from "@/lib/erp-api";
import { Field, Select } from "@/components/base";
import s from "./_piezas/tablero.module.css";

const DESTINOS: DestinoReunion[] = ["INTERNA", "PROYECTO", "SERVICIO", "COMERCIAL"];

let cache: OpcionesDeQueEs | null = null;

/** El pedido está completo: interna, o con el proyecto o cliente elegido. */
export const deQueEsCompleto = (v: PedidoDeQueEs): boolean => v.destino === "INTERNA" || Boolean(v.id);

export default function DeQueEs({
  token,
  value,
  onChange,
}: {
  token: string | null | undefined;
  value: PedidoDeQueEs;
  onChange: (v: PedidoDeQueEs) => void;
}) {
  const [opciones, setOpciones] = useState<OpcionesDeQueEs | null>(cache);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cache || !token || value.destino === "INTERNA") return;
    let vivo = true;
    opcionesDeQueEs(token)
      .then((o) => {
        cache = o;
        if (vivo) setOpciones(o);
      })
      .catch((e) => vivo && setError(formatApiError(e, "No se pudo cargar la lista.")));
    return () => {
      vivo = false;
    };
  }, [token, value.destino]);

  const lista = useMemo(() => {
    if (!opciones) return [];
    if (value.destino === "PROYECTO") {
      return opciones.proyectos.map((p) => ({ id: p.id, nombre: p.cliente ? `${p.nombre} · ${p.cliente}` : p.nombre }));
    }
    if (value.destino === "SERVICIO") return opciones.clientesServicio;
    if (value.destino === "COMERCIAL") return opciones.clientesFinales;
    return [];
  }, [opciones, value.destino]);

  const etiquetaLista =
    value.destino === "PROYECTO" ? "Proyecto" : value.destino === "SERVICIO" ? "Cliente de servicio" : "Cliente final";

  return (
    <div className={s.par}>
      <Field label="¿De qué es?">
        <Select value={value.destino} onChange={(e) => onChange({ destino: e.target.value as DestinoReunion, id: null })}>
          {DESTINOS.map((d) => (
            <option key={d} value={d}>
              {DESTINO_REUNION_LABEL[d]}
            </option>
          ))}
        </Select>
      </Field>
      {value.destino !== "INTERNA" ? (
        <Field label={etiquetaLista} error={error} hint={opciones && lista.length === 0 ? "No hay ninguno activo." : undefined}>
          <Select value={value.id ?? ""} disabled={!opciones} onChange={(e) => onChange({ destino: value.destino, id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{opciones ? "Elige" : "Cargando"}</option>
            {lista.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
    </div>
  );
}
