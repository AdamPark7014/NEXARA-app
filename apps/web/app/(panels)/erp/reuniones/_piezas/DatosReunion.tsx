"use client";

import Corregir from "@/components/correcciones/Corregir";
import { Persona } from "@/components/cotizaciones/persona";
import ResumenParaCliente from "@/components/llamadas/ResumenParaCliente";
import VideollamadaReunion from "@/components/llamadas/VideollamadaReunion";
import { MEETING_TYPE_LABEL, type InvitadoExterno, type MeetingDetail } from "@/lib/meetings-api";
import InvitadosExternos from "../InvitadosExternos";
import s from "./tablero.module.css";

/** Lo demás de la reunión: de qué es, quiénes, por dónde se entra, la agenda y el resumen que ve el cliente. */
export default function DatosReunion({
  token,
  d,
  onCambio,
  onRecargar,
  onCorregida,
}: {
  token: string;
  d: MeetingDetail;
  onCambio: (cambio: Partial<MeetingDetail>) => void;
  onRecargar: () => void;
  onCorregida: () => void | Promise<void>;
}) {
  const conduce = Boolean(d.acceso?.conducir);
  const deFuera = d.invitadosExternos ?? [];
  const esLlamada = d.medio === "LLAMADA";
  return (
    <div className={s.datos}>
      <p className={s.meta}>
        {[MEETING_TYPE_LABEL[d.tipo], d.deQueEs?.etiqueta ?? "Interna", d.facilitador ? `la conduce ${d.facilitador.nombre}` : null]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className={s.dato}>
        <p className={s.rotulo}>{d.estado === "PROGRAMADA" ? "Convocados" : "Estuvieron"}</p>
        {d.asistentes.length ? (
          <ul className={s.convocados}>
            {d.asistentes.map((a) =>
              a.user ? (
                <li key={a.userId}>
                  <Persona nombre={a.user.nombre} avatarUrl={a.user.avatarUrl} tam={28} />
                  <span>{a.user.nombre}</span>
                </li>
              ) : null,
            )}
          </ul>
        ) : (
          <p className={s.pista}>{conduce ? "Nadie todavía. Agrégalos en «Editar la reunión» para que la vean y les llegue la minuta." : "Nadie todavía."}</p>
        )}
      </div>
      {conduce ? (
        <InvitadosExternos key={d.id} token={token} meetingId={d.id} invitados={deFuera} onCambio={(invitadosExternos) => onCambio({ invitadosExternos })} />
      ) : deFuera.length ? (
        <div className={s.dato}>
          <p className={s.rotulo}>De fuera</p>
          <p className={s.meta}>{deFuera.map(nombreDeFuera).join(" · ")}</p>
        </div>
      ) : null}
      {esLlamada || d.estado !== "PROGRAMADA" ? null : (
        <VideollamadaReunion
          key={`video-${d.id}`}
          token={token}
          meetingId={d.id}
          activa={Boolean(d.videollamada)}
          salaCodigo={d.salaCodigo ?? null}
          puedeCambiar={Boolean(d.acceso?.videollamada)}
          puedeEntrar={Boolean(d.acceso?.entrar)}
          cancelada={false}
          onCambio={onCambio}
          onInvitado={onRecargar}
        />
      )}
      {d.agenda && !esLlamada ? (
        <div className={s.dato}>
          <p className={s.rotulo}>Agenda</p>
          <p className={s.corrido}>{d.agenda}</p>
        </div>
      ) : null}
      {d.estado === "REALIZADA" && d.origenLlamada === "CLIENTE" ? <ResumenParaCliente key={`resumen-${d.id}`} token={token} meetingId={d.id} /> : null}
      {/* Se cerró por error: la reabre quien la conduce o Dirección; los demás lo piden. */}
      {d.estado === "REALIZADA" ? (
        <span>
          <Corregir modulo="reunion" registro={d.id} version={d.estado} onHecho={onCorregida} />
        </span>
      ) : null}
    </div>
  );
}

const nombreDeFuera = (i: InvitadoExterno) => [i.nombre, i.empresa].filter(Boolean).join(", de ");
