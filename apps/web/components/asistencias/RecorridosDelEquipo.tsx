"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useEffect, useMemo, useState } from "react";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import { Avatar } from "@/components/base";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { buildDayRoutePoints } from "@/lib/gps-map-links";
import { sinPuntosRepetidos, type PersonaEnMapa } from "@/lib/recorridos-equipo";
import MapaEquipo from "./MapaEquipo";
import RecorridoDia, { type ChecadaConUbicacion, type PuntoRecorrido } from "./RecorridoDia";
import { horaCorta } from "./formato";
import s from "./recorridos-equipo.module.css";

/**
 * «Recorrido del día» de dirección: el equipo en un mapa dentro de la plataforma, con su foto, y
 * al elegir a alguien su recorrido completo dibujado en ese mismo mapa (Adam, 17-12-2026).
 *
 * Quien ve esta pestaña (dirección) no checa ni lleva GPS: aquí no hay «Mi recorrido».
 */

function lineaDeEstado(p: PersonaEnMapa, esHoy: boolean): string {
  if (p.fuente == null) return p.estado === "salio" ? "Ya salió · sin ubicación" : "Checó sin ubicación";
  const hora = p.cuando ? horaCorta(p.cuando) : "";
  if (p.fuente === "vivo") return esHoy ? `En jornada · ubicación de las ${hora}` : `Ubicación de las ${hora}`;
  if (p.fuente === "salida") return `Salió a las ${hora}`;
  return p.estado === "salio" ? `Entró a las ${hora}` : `En jornada · entró a las ${hora}`;
}

function fechaLarga(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
}

export default function RecorridosDelEquipo({
  token,
  fecha,
  esHoy,
  personas,
  checadasDe,
  cargando,
}: {
  token: string;
  fecha: string;
  esHoy: boolean;
  personas: PersonaEnMapa[];
  checadasDe: (userId: number) => ChecadaConUbicacion[];
  cargando: boolean;
}) {
  const [elegido, setElegido] = useState<number | null>(null);
  const [tray, setTray] = useState<PuntoRecorrido[]>([]);
  const [cargandoTray, setCargandoTray] = useState(false);
  const [errorTray, setErrorTray] = useState<string | null>(null);
  const [foco, setFoco] = useState<{ lat: number; lng: number; n: number } | null>(null);

  // Otro día: se suelta a quien estaba elegido.
  useEffect(() => {
    setElegido(null);
  }, [fecha]);

  useEffect(() => {
    setTray([]);
    setErrorTray(null);
    setFoco(null);
    if (elegido == null || !token) return;
    let vigente = true;
    setCargandoTray(true);
    erpFetch<PuntoRecorrido[]>(`gps/trajectory?userId=${elegido}&date=${fecha}`, token)
      .then((pts) => {
        if (vigente) setTray(Array.isArray(pts) ? pts : []);
      })
      .catch((e) => {
        if (vigente) setErrorTray(formatApiError(e, "No se pudo cargar su recorrido."));
      })
      .finally(() => {
        if (vigente) setCargandoTray(false);
      });
    return () => {
      vigente = false;
    };
  }, [elegido, fecha, token]);

  const persona = elegido != null ? personas.find((p) => p.userId === elegido) ?? null : null;
  const checadas = useMemo(() => (elegido != null ? checadasDe(elegido) : []), [elegido, checadasDe]);
  const ruta = useMemo(
    () => (elegido != null && !cargandoTray ? sinPuntosRepetidos(buildDayRoutePoints(checadas, tray)) : null),
    [elegido, cargandoTray, checadas, tray],
  );
  const conPunto = personas.filter((p) => p.lat != null).length;

  return (
    <div className={s.recorridos}>
      <div className={s.mapaCol}>
        <MapaEquipo personas={personas} elegido={elegido} onElegir={setElegido} ruta={ruta} foco={foco} />
        {persona ? (
          <section className={s.detalle} aria-label={`Recorrido de ${persona.nombre}`}>
            <header className={s.detalleHead}>
              <span className={s.marco} data-estado={persona.estado}>
                <PersonaTocable foto="con-nombre" id={persona.userId} nombre={persona.nombre} avatarUrl={persona.avatarUrl}><Avatar name={persona.nombre} avatarUrl={persona.avatarUrl} size={48} className={s.foto} /></PersonaTocable>
              </span>
              <div className={s.detalleTexto}>
                <strong><PersonaTocable id={persona.userId} nombre={persona.nombre} avatarUrl={persona.avatarUrl}>{persona.nombre}</PersonaTocable></strong>
                <span>
                  Recorrido del {fechaLarga(fecha)}
                  {persona.puesto ? ` · ${persona.puesto}` : ""}
                </span>
              </div>
              <button type="button" className={s.cerrar} onClick={() => setElegido(null)} aria-label="Volver a todo el equipo">
                <CloseRoundedIcon fontSize="small" aria-hidden="true" />
              </button>
            </header>
            {cargandoTray ? (
              <p className={s.nota}>Cargando su recorrido…</p>
            ) : errorTray ? (
              <p className={s.nota} role="alert">
                {errorTray}
              </p>
            ) : (
              <RecorridoDia
                attendances={checadas}
                trajectory={tray}
                enJornada={esHoy && persona.estado === "activo"}
                maxPuntos={6}
                ariaLabel={`Recorrido de ${persona.nombre}`}
                enMapa={(c) => setFoco((f) => ({ ...c, n: (f?.n ?? 0) + 1 }))}
              />
            )}
          </section>
        ) : (
          <p className={s.pista}>Toca una foto en el mapa o un nombre de la lista para ver por dónde anduvo.</p>
        )}
      </div>

      <aside className={s.lista} aria-label="Personas del día">
        <header className={s.listaHead}>
          <strong>{esHoy ? "Hoy" : fechaLarga(fecha)}</strong>
          <span>
            {cargando ? "Cargando…" : `${personas.length} ${personas.length === 1 ? "persona checó" : "personas checaron"} · ${conPunto} en el mapa`}
          </span>
        </header>
        {!cargando && personas.length === 0 ? (
          <p className={s.nota}>{esHoy ? "Nadie ha checado entrada hoy." : "Nadie checó entrada ese día."}</p>
        ) : null}
        <ul className={s.personas}>
          {personas.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                className={s.persona}
                data-estado={p.estado}
                data-elegido={elegido === p.userId ? "true" : undefined}
                aria-pressed={elegido === p.userId}
                onClick={() => setElegido(elegido === p.userId ? null : p.userId)}
              >
                <span className={s.marco} data-estado={p.estado}>
                  <Avatar name={p.nombre} avatarUrl={p.avatarUrl} size={40} className={s.foto} />
                </span>
                <span className={s.personaTexto}>
                  <strong>{p.nombre}</strong>
                  <span>{p.puesto ?? ""}</span>
                  <span className={s.estadoLinea} data-sin={p.fuente == null ? "true" : undefined}>
                    {lineaDeEstado(p, esHoy)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
