"use client";

import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import { Badge, ListaDeTarjetas, TarjetaFila } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import type { FilaVehiculo } from "@/lib/gastos-panel-api";
import { conRegreso } from "@/lib/regreso";
import { VEHICULOS_PATH } from "@/lib/recursos-core";
import { estaPrestado, estadoDeVehiculo, momentoDe } from "@/lib/vehiculos-prestamos";
import s from "./vehiculos.module.css";

/** Una tarjeta por vehículo: cuál es, en qué está y quién lo trae. */
export default function ListaVehiculos({
  vehiculos,
  elegido,
  onElegir,
}: {
  vehiculos: FilaVehiculo[];
  elegido: number | null;
  /** Sin ella (teléfono) la tarjeta abre la ficha. */
  onElegir?: (id: number) => void;
}) {
  return (
    <ListaDeTarjetas etiqueta="Vehículos">
      {vehiculos.map((v) => {
        const estado = estadoDeVehiculo(v);
        const segundo = [v.modelo && v.modelo !== v.nombre ? v.modelo : null, v.placas].filter(Boolean).join(" · ") || "Sin placas";
        return (
          <TarjetaFila
            key={v.id}
            href={conRegreso(`${VEHICULOS_PATH}/${v.id}`, VEHICULOS_PATH)}
            activa={v.id === elegido}
            atencion={v.atrasado || Boolean(v.extension)}
            onElegir={onElegir ? () => onElegir(v.id) : undefined}
            className={s.fila}
          >
            <span className={s.sello} aria-hidden="true">
              <LocalShippingOutlinedIcon />
            </span>
            <span className={s.texto}>
              <span className={s.nombre}>{v.nombre}</span>
              <span className={s.meta}>{segundo}</span>
              {v.conQuien ? (
                <span className={s.meta}>
                  {v.conQuien.nombre}
                  {v.extension ? " · pide más tiempo" : v.hasta && estaPrestado(v) ? ` · hasta ${momentoDe(v.hasta)}` : ""}
                </span>
              ) : null}
            </span>
            <span className={s.aun}>
              {v.conQuien ? <Persona nombre={v.conQuien.nombre} avatarUrl={v.conQuien.avatarUrl} tam={32} /> : null}
              <Badge tone={estado.tono} dot>
                {estado.texto}
              </Badge>
            </span>
          </TarjetaFila>
        );
      })}
    </ListaDeTarjetas>
  );
}
