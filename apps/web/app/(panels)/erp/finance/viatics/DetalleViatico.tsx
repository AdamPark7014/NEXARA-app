"use client";

import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import type { ReactNode } from "react";
import { Avatar, Button, StatusBadge, type Tone } from "@/components/base";
import { cadenaDeViatico, conPrimeraFirma, type ViaticoCadena } from "@/lib/viatico-cadena";
import { comprobacionDe } from "@/lib/viaticos-bandeja";
import { categoriaLabel } from "./_parts";
import d from "./detalle.module.css";

/** Lo que la API dice que quien mira puede hacer con este viático (19-12): manda sobre el permiso general. */
export type DecisionViatico = { aprobar: boolean; rechazar: boolean; motivo?: string };

/** Si a quien mira le toca autorizar: lo dice la API por viático; sin ese dato, el permiso general y «Pendiente». */
export function leTocaAutorizar(v: { estatus?: string; puedeDecidir?: DecisionViatico | null }, puedeAutorizar: boolean): boolean {
  if (v.puedeDecidir) return v.puedeDecidir.aprobar;
  return puedeAutorizar && v.estatus === "Pendiente";
}

export type ViaticoDetalle = ViaticoCadena & {
  puedeDecidir?: DecisionViatico | null;
  id: number;
  concepto?: string;
  motivo?: string;
  montoSolicitado?: number | string | null;
  montoAprobado?: number | string | null;
  montoComprobado?: number | string | null;
  categoria?: string;
  /** Tope de la política por día (comida) o por noche (hotel); null si la categoría no tiene. API vieja: no viene. */
  topePorUnidad?: number | null;
  fechaSolicitud?: string;
  usuario?: { id: number; nombre: string; avatarUrl?: string | null };
  project?: { id: number; name?: string } | null;
  actividad?: { id: number; titulo?: string; anNumber?: string } | null;
  repartos?: { id: number; monto: number | string; actividad?: { anNumber?: string; titulo?: string } | null }[];
};

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const pesos = (n: unknown) => (Number.isFinite(Number(n)) && n != null && n !== "" ? MXN.format(Number(n)) : "—");
const cuando = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const CON_QUIEN: Record<string, string> = {
  Pendiente: "Está con el project manager.",
  Aprobado_Coordinador: "Está con Dirección.",
  Aprobado: "Autorizado: falta el depósito.",
  Pagado: "Depositado.",
  Rechazado: "Se rechazó.",
};

/**
 * Panel de la derecha de la bandeja de Viáticos (maqueta tanda 4): la solicitud elegida con su
 * cadena (lo pidió → project manager → dirección → depósito → comprobación), en qué se va, a qué se carga y,
 * para quien le toca, Rechazar o Autorizar. Las acciones abren el mismo diálogo de siempre, que es
 * el que pide el motivo y manda a la API.
 */
export default function DetalleViatico({
  viatico: v,
  puedeAutorizar,
  onAutorizar,
  onRechazar,
  acciones,
  comprobacion,
}: {
  viatico: ViaticoDetalle;
  puedeAutorizar: boolean;
  onAutorizar: (v: ViaticoDetalle) => void;
  onRechazar: (v: ViaticoDetalle) => void;
  /** Las acciones de siempre del renglón (marcar pagado, comprobar, editar) cuando no le toca autorizar. */
  acciones?: ReactNode;
  /** Cuánto lleva comprobado y cuánto falta, con sus tickets (`ComprobarConTickets`). */
  comprobacion?: ReactNode;
}) {
  const titulo = v.concepto || v.motivo || "Solicitud de viáticos";
  const pasos = cadenaDeViatico(v);
  const leToca = leTocaAutorizar(v, puedeAutorizar);
  const cargo = v.project?.name || (v.actividad ? [v.actividad.anNumber, v.actividad.titulo].filter(Boolean).join(" · ") : "") || "Operativo";
  const fecha = v.fechaSolicitud ? cuando.format(new Date(v.fechaSolicitud)) : null;
  const nombre = v.usuario?.nombre ?? "";

  return (
    <section className={d.panel} aria-label={titulo}>
      <header className={d.cabeza}>
        {nombre ? <Avatar name={nombre} avatarUrl={v.usuario?.avatarUrl} size={44} /> : null}
        <div className={d.cabezaTexto}>
          <span className={d.ceja}>Solicitud de viáticos{fecha ? ` · ${fecha}` : ""}</span>
          <h2 className={d.titulo}>{titulo}</h2>
        </div>
        <div className={d.monto}>
          <strong>{pesos(v.montoSolicitado)}</strong>
          {nombre ? <span>{nombre}</span> : null}
        </div>
      </header>

      <ol className={d.cadena} aria-label="Cadena de aprobación">
        {pasos.map((p) => (
          <li key={p.id} data-estado={p.estado}>
            <span className={d.punto} aria-hidden="true">
              {p.estado === "hecho" ? <CheckRoundedIcon fontSize="inherit" /> : p.estado === "rechazado" ? <CloseRoundedIcon fontSize="inherit" /> : null}
            </span>
            <span className={d.pasoTexto}>{p.etiqueta}</span>
          </li>
        ))}
      </ol>

      <dl className={d.desglose}>
        {v.repartos?.length ? (
          v.repartos.map((r) => (
            <div key={r.id}>
              <dt>{[r.actividad?.anNumber, r.actividad?.titulo].filter(Boolean).join(" · ") || "Actividad"}</dt>
              <dd>{pesos(r.monto)}</dd>
            </div>
          ))
        ) : (
          <div>
            <dt>{categoriaLabel(v.categoria) || "Gasto"}</dt>
            <dd>{pesos(v.montoSolicitado)}</dd>
          </div>
        )}
        {v.topePorUnidad != null && v.categoria ? (
          <div>
            <dt>Tope</dt>
            <dd>
              {pesos(v.topePorUnidad)} {v.categoria === "HOSPEDAJE" ? "por noche" : "por día"}
            </dd>
          </div>
        ) : null}
        {v.montoAprobado != null && v.montoAprobado !== "" ? (
          <div>
            <dt>Autorizado</dt>
            <dd>{pesos(v.montoAprobado)}</dd>
          </div>
        ) : null}
        {v.montoComprobado != null && v.montoComprobado !== "" ? (
          <div>
            <dt>Comprobado</dt>
            <dd>{pesos(v.montoComprobado)}</dd>
          </div>
        ) : null}
      </dl>

      <div className={d.cargo}>
        <span className={d.cargoIcono} aria-hidden="true">
          <FolderOutlinedIcon fontSize="inherit" />
        </span>
        <span>Se carga a: {cargo}</span>
      </div>

      {comprobacion}

      {leToca ? (
        <>
          <div className={d.acciones}>
            <Button variant="secondary" onClick={() => onRechazar(v)}>
              Rechazar
            </Button>
            <Button variant="primary" iconStart={<CheckRoundedIcon />} onClick={() => onAutorizar(v)}>
              Autorizar y pasar a dirección
            </Button>
          </div>
          <p className={d.nota}>Rechazar pide un motivo que {nombre.split(" ")[0] || "la persona"} ve.</p>
        </>
      ) : (
        <>
          {acciones ? <div className={d.accionesExtra}>{acciones}</div> : null}
          <p className={d.nota}>{CON_QUIEN[conPrimeraFirma(v) ? "Aprobado_Coordinador" : (v.estatus ?? "")] ?? ""}</p>
        </>
      )}
    </section>
  );
}

/** Cómo va cada solicitud, dicho para quien mira la bandeja (maqueta: «Te toca a ti», «Con dirección»…). */
export function estadoEnBandeja(v: ViaticoDetalle, puedeAutorizar: boolean): { etiqueta: string; tono: Tone } {
  const va = comprobacionDe(v);
  if (v.estatus === "Rechazado") return { etiqueta: "Rechazado", tono: "danger" };
  if (leTocaAutorizar(v, puedeAutorizar)) return { etiqueta: "Te toca a ti", tono: "warning" };
  if (v.estatus === "Pendiente" && !conPrimeraFirma(v)) return { etiqueta: "Con project manager", tono: "info" };
  if (v.estatus === "Pendiente" || v.estatus === "Aprobado_Coordinador") return { etiqueta: "Con dirección", tono: "info" };
  if (va === "COMPLETA") return { etiqueta: "Comprobado", tono: "success" };
  // Quien gastó ya subió todo: lo que falta es que administración abra los tickets y los apruebe.
  if (va === "EN_REVISION") return { etiqueta: "Tickets por revisar", tono: "warning" };
  if (v.estatus === "Aprobado" || v.estatus === "Pagado") {
    return { etiqueta: "Falta comprobar", tono: "danger" };
  }
  return { etiqueta: v.estatus ?? "", tono: "neutral" };
}

/** La lista compacta de la izquierda de la bandeja: persona, qué es, a qué se carga, monto y cómo va. */
export function ListaBandeja({
  filas,
  elegido,
  puedeAutorizar,
  onElegir,
}: {
  filas: readonly ViaticoDetalle[];
  elegido: number | null;
  puedeAutorizar: boolean;
  onElegir: (v: ViaticoDetalle) => void;
}) {
  return (
    <ul className={d.lista} aria-label="Solicitudes de viáticos">
      {filas.map((v) => {
        const e = estadoEnBandeja(v, puedeAutorizar);
        const nombre = v.usuario?.nombre ?? "";
        const cargo = v.project?.name || v.actividad?.titulo || v.actividad?.anNumber || "Operativo";
        return (
          <li key={v.id}>
            <button
              type="button"
              className={d.fila}
              aria-current={v.id === elegido ? "true" : undefined}
              onClick={() => onElegir(v)}
            >
              {nombre ? <Avatar name={nombre} avatarUrl={v.usuario?.avatarUrl} size={36} /> : null}
              <span className={d.filaTexto}>
                <strong>{v.concepto || v.motivo || "Viático"}</strong>
                <span>{[nombre, cargo].filter(Boolean).join(" · ")}</span>
                {v.estatus === "Pagado" && v.liquidacion?.desglose ? <span className={d.cuantoVa}>{v.liquidacion.desglose}</span> : null}
              </span>
              <span className={d.filaFin}>
                <strong>{pesos(v.montoSolicitado)}</strong>
                <StatusBadge size="sm" label={e.etiqueta} tone={e.tono} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
