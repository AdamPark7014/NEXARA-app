"use client";

import { Avatar, Badge, Button } from "@/components/base";
import { diaCorto, quienEs, type ClienteReconocido, type PuedesMandar } from "@/lib/operativo-api";
import { etiquetaEstadoProspecto, etiquetaOrigen, type ProspectoVenta } from "@/lib/ventas-api";
import s from "../ventas.module.css";

const TONO_ESTADO: Record<string, "neutral" | "info" | "success" | "danger"> = { NEW: "info", NURTURING: "neutral", QUALIFIED: "success", LOST: "danger", CONVERTED: "success" };
const ABIERTOS = ["NEW", "NURTURING", "QUALIFIED"];

/**
 * Los prospectos de quien vende. Lo que nadie lleva se toma primero; lo propio se convierte en oportunidad,
 * se manda directo si ya es cliente (5.4) o se marca perdido con su motivo.
 */
export default function ListaProspectosVenta({
  filas,
  puedes,
  veEquipo,
  ocupado,
  onTomar,
  onConvertir,
  onPerder,
  onReabrir,
  onMandar,
}: {
  filas: ProspectoVenta[];
  puedes: PuedesMandar;
  veEquipo: boolean;
  /** El prospecto que está guardando un cambio: sus botones esperan (doble toque). */
  ocupado: number | null;
  onTomar: (p: ProspectoVenta) => void;
  onConvertir: (p: ProspectoVenta) => void;
  onPerder: (p: ProspectoVenta) => void;
  onReabrir: (p: ProspectoVenta) => void;
  onMandar: (p: ProspectoVenta, c: ClienteReconocido) => void;
}) {
  return (
    <ul className={s.lista}>
      {filas.map((p) => {
        const abierto = ABIERTOS.includes(p.estado);
        const sinDueno = !p.tomadoPor;
        const loLlevo = p.mio || veEquipo;
        const espera = ocupado === p.id;
        return (
          <li key={p.id} className={s.prospecto}>
            <Avatar name={p.nombre || p.empresa || "?"} size={40} />
            <div className={s.texto}>
              <span className={s.cabeza}>
                <span className={s.titulo}>{quienEs(p)}</span>
                <Badge tone={TONO_ESTADO[p.estado] ?? "neutral"} size="sm">
                  {etiquetaEstadoProspecto(p.estado)}
                </Badge>
                {p.yaEsCliente.length ? (
                  <Badge tone="success" size="sm">
                    Ya es cliente
                  </Badge>
                ) : null}
              </span>
              <span className={s.secundario}>{[etiquetaOrigen(p.origen), p.telefono, p.correo, diaCorto(p.creado)].filter(Boolean).join(" · ")}</span>
              {p.mensaje ? <p className={s.mensaje}>{p.mensaje}</p> : null}
              {p.tomadoPor && !p.mio ? <span className={s.secundario}>Lo lleva {p.tomadoPor.nombre}</span> : null}
              {sinDueno && abierto ? (
                <div className={s.acciones}>
                  <Button variant="primary" loading={espera} disabled={espera} onClick={() => onTomar(p)}>
                    Tomar
                  </Button>
                  <span className={s.secundario}>Nadie lo lleva todavía. Si lo tomas queda a tu nombre.</span>
                </div>
              ) : abierto && loLlevo ? (
                <div className={s.acciones}>
                  <Button variant="primary" disabled={espera} onClick={() => onConvertir(p)}>
                    Convertir en oportunidad
                  </Button>
                  {p.yaEsCliente.map((c) =>
                    puedes[c.vertiente] ? (
                      <Button key={`${c.vertiente}-${c.id}`} disabled={espera} onClick={() => onMandar(p, c)}>
                        Mandar a {c.vertiente} de {c.nombre}
                      </Button>
                    ) : null,
                  )}
                  <Button disabled={espera} onClick={() => onPerder(p)}>
                    Se perdió
                  </Button>
                </div>
              ) : p.estado === "LOST" && (loLlevo || sinDueno) ? (
                <div className={s.acciones}>
                  <Button loading={espera} disabled={espera} onClick={() => onReabrir(p)}>
                    Reabrir
                  </Button>
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
