"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import StarRoundedIcon from "@mui/icons-material/StarRounded";
import { Alert, Avatar, Button, ButtonLink, SkeletonRows } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { RUTA_INCIDENCIAS, RUTA_MIS_INCIDENCIAS } from "@/lib/incidencias-rh";
import { puedeEntrarAModulo } from "@/lib/user-access";
import { columnasDelPeriodo, fetchDetalle, noCuentan, type Detalle, type Fila, type Periodo } from "@/lib/desempeno-ranking";
import HablarCon from "./HablarCon";
import QueBajo from "./QueBajo";
import Semana from "./Semana";
import s from "../desempeno.module.css";

/** La persona elegida, al lado de la tabla: su semana, qué la bajó y qué hacer. */
export default function PanelPersona({
  token,
  fila,
  total,
  periodo,
  rango,
  href,
}: {
  token: string;
  fila: Fila;
  /** Cuántos tienen lugar en su rango. */
  total: number;
  periodo: Periodo;
  rango: { desde: string; hasta: string };
  href: string;
}) {
  const id = fila.persona.id;
  const { desde, hasta } = rango;
  const { user } = useUser();
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vigente = true;
    setDetalle(null);
    setError(null);
    fetchDetalle(token, id, { desde, hasta })
      .then((d) => vigente && setDetalle(d))
      .catch((e) => vigente && setError(formatApiError(e, "No se pudo cargar su semana.")));
    return () => {
      vigente = false;
    };
  }, [token, id, desde, hasta, intento]);

  const { persona, forma, resumen: r } = fila;
  const mio = fila.soyYo;
  const tramo = periodo === "semana" ? "semana" : "mes";
  const puesto = [persona.puesto, detalle?.jefe ? `con ${detalle.jefe.split(" ").slice(0, 2).join(" ")}` : null].filter(Boolean).join(" · ");
  return (
    <div className={s.panel}>
      <header className={s.panelCabeza}>
        <Avatar name={persona.nombre} url={persona.avatarUrl} size={48} />
        <div className={s.quien}>
          <h2 className={s.panelNombre}>{persona.nombre}</h2>
          <p className={s.sub}>{puesto || "Sin puesto registrado"}</p>
        </div>
        {forma.estrellas != null ? (
          <span className={s.estrella} aria-label={`${forma.estrellas} estrellas en ${forma.calificadas} calificadas`} title={`${forma.calificadas} calificadas`}>
            <StarRoundedIcon aria-hidden="true" /> {forma.estrellas.toFixed(1)}
          </span>
        ) : null}
      </header>

      <p className={s.enResumen}>
        {fila.lugar != null ? (
          <>
            Lugar <strong>{fila.lugar}</strong> de {total} · índice <strong>{r.indice}</strong>
          </>
        ) : (
          "Todavía sin lugar en el ranking"
        )}
        {" · "}
        {forma.enForma} de {forma.total} en tiempo y forma
      </p>

      {error ? (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button size="sm" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}
      {!detalle && !error ? <SkeletonRows rows={4} label={`Cargando la ${tramo} de ${persona.nombre}`} /> : null}

      {detalle ? (
        <>
          <Semana
            titulo={periodo === "semana" ? `${mio ? "Tu" : "Su"} semana, día por día` : `${mio ? "Tu" : "Su"} mes, por semana`}
            columnas={columnasDelPeriodo(periodo, desde, hasta, detalle.actividades)}
          />
          {detalle.veDetalle ? <QueBajo detalle={detalle} titulo={`Qué ${mio ? "te" : "le"} bajó ${periodo === "semana" ? "la semana" : "el mes"}`} /> : null}
          {noCuentan(r) ? <p className={s.lectura}>{noCuentan(r)}</p> : null}
          {detalle.lectura ? <p className={s.lectura}>{detalle.lectura}</p> : null}
          {/* Quien las decide va al módulo; quien solo lleva gente consulta lo que se les registró. */}
          {mio || !detalle.veDetalle ? null : (
            <Link className={s.aparte} href={puedeEntrarAModulo(user as never, "fines") ? RUTA_INCIDENCIAS : `${RUTA_MIS_INCIDENCIAS}?de=equipo`}>
              Ver incidencias
            </Link>
          )}
        </>
      ) : null}

      <footer className={s.panelPie}>
        <ButtonLink href={href} variant={mio ? "primary" : "secondary"}>
          Ver {mio ? "tus" : "sus"} actividades
        </ButtonLink>
        {mio ? null : <HablarCon token={token} persona={persona} />}
      </footer>
    </div>
  );
}
