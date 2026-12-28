"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonClass } from "@/components/base";
import { ShellIcon } from "@/components/app-shell/ShellIcons";
import { formatApiError } from "@/lib/erp-api";
import { abrirMensajeDirecto } from "@/lib/inicio-api";
import { encabezadoEquipo, telefonoMarcable, type EquipoInicio, type Excepcion } from "@/lib/inicio-reglas";
import type { TeamBoardUser } from "@/lib/team-board-api";
import { Icono } from "./iconos";
import PersonaAvatar from "./PersonaAvatar";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

/** Cuántas personas se enseñan; el resto se cuenta y se ve en «Ver a todos». */
const VISIBLES = 4;
const CARAS = 5;

function telefonoDe(u: TeamBoardUser): string | null {
  // La API de la pizarra hoy no manda el teléfono; el día que lo mande, «Llamar» aparece solo.
  return telefonoMarcable((u as TeamBoardUser & { telefono?: string | null }).telefono);
}

function FilaPersona({ x, abriendo, errorChat, onChat }: { x: Excepcion; abriendo: boolean; errorChat: string | null; onChat: (u: TeamBoardUser) => void }) {
  const u = x.persona;
  const tel = telefonoDe(u);
  return (
    <div className={s.persona} role="listitem">
      <PersonaTocable foto="con-nombre" id={u.id} nombre={u.nombre} avatarUrl={u.avatarUrl}><PersonaAvatar nombre={u.nombre} avatarUrl={u.avatarUrl} size={36} estado={x.tono} /></PersonaTocable>
      <div style={{ minWidth: 0 }}>
        <div className={s.nombre}><PersonaTocable id={u.id} nombre={u.nombre} avatarUrl={u.avatarUrl}>{u.nombre}</PersonaTocable></div>
        <div className={s.motivo} data-t={x.tono}>
          {x.linea}
        </div>
        {x.detalle ? <div className={s.detalle}>{x.detalle}</div> : null}
        <div className={s.acciones}>
          {tel ? (
            <a className={buttonClass("secondary", { size: "sm" })} href={`tel:${tel}`} aria-label={`Llamar a ${u.nombre}`}>
              <Icono nombre="phone" />
              Llamar
            </a>
          ) : null}
          <Button size="sm" iconStart={<ShellIcon name="chat" size={16} />} loading={abriendo} onClick={() => onChat(u)} aria-label={`Abrir chat con ${u.nombre}`}>
            Chat
          </Button>
        </div>
        {errorChat ? (
          <p className={s.errorChico} role="alert">
            {errorChat}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Esqueleto() {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando el equipo">
      {[0, 1].map((i) => (
        <div className={s.persona} key={i}>
          <span className={s.sk} style={{ width: 36, height: 36, borderRadius: "50%" }} />
          <div>
            <span className={s.sk} style={{ width: "50%", height: 14, marginBottom: 6 }} />
            <span className={s.sk} style={{ width: "80%", height: 13, marginBottom: 6 }} />
            <span className={s.sk} style={{ width: 120, height: 32, borderRadius: 8, marginTop: 8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * «Equipo» por excepción: solo quien necesita algo (atrasado, sin actividad, sin entrada), con su motivo real y
 * «Llamar» (solo si hay teléfono) y «Chat»; el resto se cuenta aparte con caras. La lógica es la de «Para atender hoy».
 */
export default function Equipo({ carga, vista, token }: { carga: Carga<unknown>; vista: EquipoInicio | null; token: string }) {
  const router = useRouter();
  const [abriendo, setAbriendo] = useState<number | null>(null);
  const [fallo, setFallo] = useState<{ id: number; texto: string } | null>(null);

  const abrirChat = async (u: TeamBoardUser) => {
    setAbriendo(u.id);
    setFallo(null);
    try {
      const canal = await abrirMensajeDirecto(token, u.id);
      router.push(`/erp/chat?channel=${canal}`);
    } catch (e) {
      setFallo({ id: u.id, texto: formatApiError(e, "No se pudo abrir la conversación.") });
      setAbriendo(null);
    }
  };

  const n = vista?.excepciones.length ?? 0;
  const extra = n - VISIBLES;

  return (
    <div className={s.bloque}>
      <div className={s.cab}>
        <h2>Equipo</h2>
        {vista ? (
          <span className="nx-chip" data-tone={n > 0 ? "warn" : "ok"}>
            {encabezadoEquipo(vista)}
          </span>
        ) : null}
        <span className={s.sp} />
        <Link href="/erp/pizarra" className={s.enlace}>
          Ver a todos
        </Link>
      </div>

      {carga.sinPermiso ? (
        <p className={s.estadoLado}>Tu rol no ve al equipo.</p>
      ) : carga.cargando && !vista ? (
        <Esqueleto />
      ) : !vista ? (
        <div className={`${s.estadoLado} ${s.estadoError}`} role="alert">
          <span>{carga.error ?? "No pudimos cargar al equipo."}</span>
          <Button size="sm" onClick={() => void carga.recargar()}>
            Reintentar
          </Button>
        </div>
      ) : vista.total === 0 ? (
        <p className={s.estadoLado}>Todavía no hay personas de tu equipo con jornada hoy.</p>
      ) : (
        <div className={carga.actualizando ? s.actualizando : undefined}>
          <div role="list" aria-label="Quién necesita atención">
            {vista.excepciones.slice(0, VISIBLES).map((x) => (
              <FilaPersona
                key={x.persona.id}
                x={x}
                abriendo={abriendo === x.persona.id}
                errorChat={fallo?.id === x.persona.id ? fallo.texto : null}
                onChat={(u) => void abrirChat(u)}
              />
            ))}
          </div>
          {extra > 0 ? (
            <p className={s.estadoLado} style={{ padding: "8px 18px 10px" }}>
              Y {extra === 1 ? "1 persona más" : `${extra} personas más`}.{" "}
              <Link href="/erp/pizarra" className={s.enlace}>
                Ver a todos
              </Link>
            </p>
          ) : null}
          {vista.vanBien.length > 0 ? (
            <div className={s.bien}>
              <span className={s.pila} aria-hidden="true">
                {vista.vanBien.slice(0, CARAS).map((u) => (
                  <PersonaAvatar key={u.id} nombre={u.nombre} avatarUrl={u.avatarUrl} size={28} />
                ))}
                {vista.vanBien.length > CARAS ? (
                  <span className={`nx-av ${s.mas}`} data-s="28">
                    +{vista.vanBien.length - CARAS}
                  </span>
                ) : null}
              </span>
              <span>
                {n === 0
                  ? vista.vanBien.length === 1
                    ? "Va bien"
                    : `Los ${vista.vanBien.length} van bien`
                  : vista.vanBien.length === 1
                    ? "El otro va bien"
                    : `Los otros ${vista.vanBien.length} van bien`}
              </span>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
