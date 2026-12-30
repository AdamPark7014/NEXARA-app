"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import type { ReactNode } from "react";
import { Avatar, Button, StatusBadge, type Tone } from "@/components/base";
import { cadenaDeViatico, conQuienEsta, type ViaticoCadena } from "@/lib/viatico-cadena";
import { PASOS, cargoDe, pasosDe, teTocaEn, type QuienMira } from "@/lib/viaticos-pasos";
import { categoriaLabel } from "./_parts";
import d from "./detalle.module.css";

/** Lo que la API dice que quien mira puede hacer con este viático (19-12): manda sobre el permiso general. */
export type DecisionViatico = { aprobar: boolean; rechazar: boolean; motivo?: string; espera?: string };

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
  cargo?: { destino?: string | null; nombre?: string | null } | null;
  porDepositar?: number;
  actividad?: { id: number; titulo?: string; anNumber?: string } | null;
  repartos?: { id: number; monto: number | string; actividad?: { anNumber?: string; titulo?: string } | null }[];
};

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const pesos = (n: unknown) => (Number.isFinite(Number(n)) && n != null && n !== "" ? MXN.format(Number(n)) : "—");
const cuando = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Con quién está y qué sigue, para que nadie tenga que preguntar. */
function queSigue(v: ViaticoDetalle): string {
  if (v.estatus === "Rechazado") return "Se rechazó.";
  const paso = pasosDe(v)[0];
  if (paso === "autorizar") return `Está con ${conQuienEsta(v).replace("encargado de proyectos", "el encargado de proyectos")}.`;
  if (paso === "depositar") return "Aprobado: administración hace el depósito.";
  if (paso === "comprobar") return `Depositado: ${v.usuario?.nombre?.split(" ")[0] || "quien gastó"} sube sus tickets.`;
  if (paso === "revisar") return "Ya subió sus tickets: administración los revisa.";
  return "Comprobado. No falta nada.";
}

/**
 * Panel de la derecha de la bandeja de Viáticos (maqueta tanda 4): la solicitud elegida con su
 * cadena (lo pidió → project manager → dirección → depósito → comprobación), en qué se va, a qué se carga y,
 * para quien le toca, Rechazar o Autorizar. Las acciones abren el mismo diálogo de siempre, que es
 * el que pide el motivo y manda a la API.
 */
export default function DetalleViatico({
  viatico: v,
  quien,
  onAutorizar,
  onRechazar,
  acciones,
  comprobacion,
}: {
  viatico: ViaticoDetalle;
  quien: QuienMira;
  onAutorizar: (v: ViaticoDetalle) => void;
  onRechazar: (v: ViaticoDetalle) => void;
  /** Lo demás que se puede hacer (depositar, editar, retirar, regresar). */
  acciones?: ReactNode;
  /** Cuánto lleva comprobado y cuánto falta, con sus tickets (`ComprobarConTickets`). */
  comprobacion?: ReactNode;
}) {
  const titulo = v.concepto || v.motivo || "Solicitud de viáticos";
  const pasos = cadenaDeViatico(v);
  const leToca = teTocaEn(v, "autorizar", quien);
  const cargo = cargoDe(v);
  const paso = PASOS.findIndex((p) => p.id === pasosDe(v)[0]);
  const fecha = v.fechaSolicitud ? cuando.format(new Date(v.fechaSolicitud)) : null;
  const nombre = v.usuario?.nombre ?? "";

  return (
    <section className={d.panel} aria-label={titulo}>
      <header className={d.cabeza}>
        {nombre ? <PersonaTocable foto="sola" id={v.usuario?.id} nombre={nombre} avatarUrl={v.usuario?.avatarUrl}><Avatar name={nombre} avatarUrl={v.usuario?.avatarUrl} size={44} /></PersonaTocable> : null}
        <div className={d.cabezaTexto}>
          <span className={d.ceja}>
            Paso {paso + 1} de 5 · {v.estatus === "Rechazado" ? "Rechazado" : PASOS[paso].titulo}
          </span>
          <h2 className={d.titulo}>{titulo}</h2>
        </div>
        <div className={d.monto}>
          <strong>{pesos(v.montoSolicitado)}</strong>
          {nombre ? <span>{nombre}</span> : null}
          {fecha ? <span>{fecha}</span> : null}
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
            <dt>Aprobado</dt>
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
        <span>Se carga a: {cargo.nombre}</span>
      </div>

      {comprobacion}

      {leToca ? (
        <>
          <div className={d.acciones}>
            <Button variant="secondary" onClick={() => onRechazar(v)}>
              Rechazar
            </Button>
            <Button variant="primary" iconStart={<CheckRoundedIcon />} onClick={() => onAutorizar(v)}>
              Aprobar
            </Button>
          </div>
          <p className={d.nota}>Rechazar pide un motivo que {nombre.split(" ")[0] || "la persona"} ve.</p>
          {acciones ? <div className={d.accionesExtra}>{acciones}</div> : null}
        </>
      ) : (
        <>
          <p className={d.nota}>{queSigue(v)}</p>
          {acciones ? <div className={d.accionesExtra}>{acciones}</div> : null}
        </>
      )}
    </section>
  );
}

/** Cómo va cada solicitud, dicho para quien mira la bandeja («Te toca firmar», «Lo aprueba Dirección»…). */
export function estadoEnBandeja(v: ViaticoDetalle, quien: QuienMira): { etiqueta: string; tono: Tone } {
  if (v.estatus === "Rechazado") return { etiqueta: "Rechazado", tono: "danger" };
  if (teTocaEn(v, "autorizar", quien)) return { etiqueta: "Te toca firmar", tono: "warning" };
  const pasos = pasosDe(v);
  switch (pasos[0]) {
    case "autorizar":
      return { etiqueta: `Lo aprueba ${conQuienEsta(v).replace("encargado de proyectos", "Proyectos")}`, tono: "info" };
    case "depositar":
      return { etiqueta: "Falta depositar", tono: "warning" };
    case "comprobar":
      return pasos.includes("revisar") && teTocaEn(v, "revisar", quien) ? { etiqueta: "Tickets por revisar", tono: "warning" } : { etiqueta: "Falta comprobar", tono: "danger" };
    case "revisar":
      return { etiqueta: "Tickets por revisar", tono: "warning" };
    default:
      return { etiqueta: "Comprobado", tono: "success" };
  }
}

/** La lista compacta de la izquierda de la bandeja: persona, qué es, a qué se carga, monto y cómo va. */
export function ListaBandeja({
  filas,
  elegido,
  quien,
  onElegir,
}: {
  filas: readonly ViaticoDetalle[];
  elegido: number | null;
  quien: QuienMira;
  onElegir: (v: ViaticoDetalle) => void;
}) {
  return (
    <ul className={d.lista} aria-label="Solicitudes de viáticos">
      {filas.map((v) => {
        const e = estadoEnBandeja(v, quien);
        const nombre = v.usuario?.nombre ?? "";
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
                <span>{[nombre, cargoDe(v).nombre].filter(Boolean).join(" · ")}</span>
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
