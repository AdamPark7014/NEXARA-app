"use client";

import { useState } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import { Button, Field, Select, Textarea } from "@/components/base";
import { serviciosApi, ubicacion, type TicketDetalle } from "@/lib/servicios-api";
import { faltanFotos } from "@/lib/servicios-tickets";
import type { ControlDeTicket } from "./useTicket";
import s from "./ficha.module.css";

/** Lo que pide escribir o elegir algo antes de hacerse. */
export type Pide = "asignar" | "salida" | "resolver" | "reabrir" | "cancelar";

const abierto = (t: TicketDetalle) => t.estado === "ABIERTO" || t.estado === "ASIGNADO";
export const puedeAsignarse = (t: TicketDetalle) => Boolean(t.puedeGestionar) && abierto(t);
export const puedeCancelarse = (t: TicketDetalle) => Boolean(t.puedeGestionar) && abierto(t);
export const puedeReabrirse = (t: TicketDetalle) => Boolean(t.puedeGestionar) && (t.estado === "RESUELTO" || t.estado === "CERRADO");

/**
 * El siguiente paso del ticket para quien lo mira: asignarlo, llegar, salir, dejarlo resuelto o darle el visto bueno.
 * Lo que no aplica a su estado no se enseña; la API lo valida igual.
 */
export function Acciones({ ticket: t, control, pide, setPide }: { ticket: TicketDetalle; control: ControlDeTicket; pide: Pide | null; setPide: (p: Pide | null) => void }) {
  const { ocupado, hacer, personas, soyYo } = control;
  const [atiende, setAtiende] = useState("");
  const [nota, setNota] = useState("");
  const gestiona = Boolean(t.puedeGestionar);
  const enSitio = Boolean(t.miVisitaAbierta);
  const faltan = faltanFotos(t);
  const id = t.id;

  const terminar = async (ok: Promise<boolean>) => {
    if (await ok) {
      setPide(null);
      setNota("");
      setAtiende("");
    }
  };
  const cancelarForma = (
    <Button variant="ghost" disabled={Boolean(ocupado)} onClick={() => setPide(null)}>
      Ahora no
    </Button>
  );

  // Sin asignar, elegir a la persona ES el siguiente paso: no se esconde detrás de un botón.
  if (pide === "asignar" || (!pide && gestiona && t.estado === "ABIERTO")) {
    return (
      <form
        className={s.forma}
        onSubmit={(e) => {
          e.preventDefault();
          if (atiende) void terminar(hacer("asignar", (tk) => serviciosApi.asignar(tk, id, Number(atiende)), "Ticket asignado. Le avisamos."));
        }}
      >
        <Field label={t.atiende ? "¿A quién se lo pasas?" : "¿Quién lo atiende?"}>
          <Select value={atiende} onChange={(e) => setAtiende(e.target.value)}>
            <option value="">Elige a la persona</option>
            {personas
              .filter((p) => p.id !== t.atiende?.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
          </Select>
        </Field>
        <div className={s.botones}>
          {pide ? cancelarForma : null}
          <Button type="submit" variant="primary" disabled={!atiende || Boolean(ocupado)} loading={ocupado === "asignar"}>
            {t.atiende ? "Reasignar" : "Asignar"}
          </Button>
        </div>
      </form>
    );
  }

  if (pide === "salida" || pide === "resolver") {
    const saliendo = pide === "salida";
    return (
      <div className={s.forma}>
        <Field label="¿Qué se hizo?" hint={faltan ? `${faltan} Sin ellas no se puede dejar resuelto.` : undefined}>
          <Textarea rows={3} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={600} placeholder="Se cambió el cable de red de la caja 2 y quedó cobrando." />
        </Field>
        <div className={s.botones}>
          {saliendo ? (
            <Button
              variant="secondary"
              disabled={Boolean(ocupado)}
              loading={ocupado === "salida"}
              onClick={() =>
                void terminar(hacer("salida", async (tk) => serviciosApi.salida(tk, id, { ...(await ubicacion()), nota, resuelto: false }), "Salida registrada; el ticket sigue abierto."))
              }
            >
              Salir sin resolver
            </Button>
          ) : (
            cancelarForma
          )}
          <Button
            variant="primary"
            disabled={Boolean(faltan) || !nota.trim() || Boolean(ocupado)}
            loading={ocupado === "resolver"}
            onClick={() =>
              void terminar(
                hacer(
                  "resolver",
                  async (tk) => (saliendo ? serviciosApi.salida(tk, id, { ...(await ubicacion()), nota, resuelto: true }) : serviciosApi.resolver(tk, id, nota)),
                  "Resuelto. Falta el visto bueno.",
                ),
              )
            }
          >
            {saliendo ? "Salir y dejar resuelto" : "Dejar resuelto"}
          </Button>
        </div>
        {saliendo ? <Button variant="ghost" disabled={Boolean(ocupado)} onClick={() => setPide(null)}>Todavía no me voy</Button> : null}
      </div>
    );
  }

  if (pide === "reabrir" || pide === "cancelar") {
    const reabre = pide === "reabrir";
    return (
      <div className={s.forma}>
        <Field label={reabre ? "¿Por qué se reabre?" : "¿Por qué se cancela?"} required>
          <Textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={400} />
        </Field>
        <div className={s.botones}>
          {cancelarForma}
          <Button
            variant={reabre ? "primary" : "danger"}
            disabled={!nota.trim() || Boolean(ocupado)}
            loading={ocupado === pide}
            onClick={() => void terminar(hacer(pide, (tk) => serviciosApi.accion(tk, id, pide, nota), reabre ? "Ticket reabierto." : "Ticket cancelado."))}
          >
            {reabre ? "Reabrir" : "Cancelar ticket"}
          </Button>
        </div>
      </div>
    );
  }

  const reasignar = puedeAsignarse(t) ? (
    <Button disabled={Boolean(ocupado)} onClick={() => setPide("asignar")}>
      Reasignar
    </Button>
  ) : null;

  if (enSitio) {
    return (
      <div className={s.botones}>
        <Button variant="primary" onClick={() => setPide("salida")}>
          Registrar mi salida
        </Button>
      </div>
    );
  }
  if (soyYo && t.estado === "ASIGNADO") {
    return (
      <>
        <div className={s.botones}>
          {reasignar}
          <Button
            variant="primary"
            disabled={Boolean(ocupado)}
            loading={ocupado === "entrada"}
            onClick={() => void hacer("entrada", async (tk) => serviciosApi.entrada(tk, id, await ubicacion()), "Entrada registrada.")}
          >
            Ya llegué: registrar entrada
          </Button>
        </div>
        <p className={s.pista}>Se guarda la hora y tu ubicación.</p>
      </>
    );
  }
  if (gestiona && (t.estado === "ASIGNADO" || t.estado === "EN_SITIO")) {
    return (
      <>
        <div className={s.botones}>
          {reasignar}
          <Button variant="primary" disabled={Boolean(faltan) || Boolean(ocupado)} iconStart={<CheckRoundedIcon aria-hidden />} onClick={() => setPide("resolver")}>
            Dejar resuelto
          </Button>
        </div>
        {faltan ? <p className={s.pista}>{faltan} Sin ellas no se puede dejar resuelto.</p> : null}
      </>
    );
  }
  if (gestiona && t.estado === "RESUELTO") {
    return (
      <>
        <div className={s.botones}>
          <Button disabled={Boolean(ocupado)} onClick={() => setPide("reabrir")}>
            Reabrir
          </Button>
          <Button
            variant="primary"
            disabled={!t.puedeCerrar || Boolean(ocupado)}
            loading={ocupado === "cerrar"}
            iconStart={<CheckRoundedIcon aria-hidden />}
            onClick={() => void hacer("cerrar", (tk) => serviciosApi.accion(tk, id, "cerrar"), "Ticket cerrado.")}
          >
            Cerrar ticket
          </Button>
        </div>
        <p className={s.pista}>
          {t.puedeCerrar ? "También lo puede cerrar el cliente desde su portal, con su calificación." : "Tú lo atendiste: el visto bueno lo da otra persona o el cliente."}
        </p>
      </>
    );
  }
  if (gestiona && t.estado === "CERRADO") {
    return (
      <div className={s.botones}>
        <Button disabled={Boolean(ocupado)} onClick={() => setPide("reabrir")}>
          Reabrir
        </Button>
      </div>
    );
  }
  return null;
}
