"use client";

/** Desempeño de una persona: su semana, qué la bajó y cada actividad del periodo contra sus horas planeadas. */

import { irALista } from "@/lib/ir-a-lista";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Alert, Avatar, Badge, Button, Card, EmptyState, ModulePage, SkeletonRows, Stat, StatRow } from "@/components/base";
import PerfilUnicoResumen from "@/components/perfil/PerfilUnicoResumen";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  DESEMPENO_PATH,
  NIVEL,
  RESULTADO,
  columnasDelPeriodo,
  diaCorto,
  etiquetaLarga,
  fetchDetalle,
  hoyMx,
  minutos,
  noCuentan,
  periodoDe,
  primerNombre,
  type ActividadMedida,
  type Detalle,
  type Periodo,
} from "@/lib/desempeno-ranking";
import HablarCon from "../_piezas/HablarCon";
import QueBajo from "../_piezas/QueBajo";
import Semana from "../_piezas/Semana";
import s from "../desempeno.module.css";

export default function DesempenoPersonaPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const params = useParams<{ userId: string }>();
  const userId = Number(params?.userId);

  const [rango, setRango] = useState<{ desde: string; hasta: string } | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [data, setData] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [soloNoCumplidas, setSoloNoCumplidas] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const p: Periodo = q.get("periodo") === "mes" ? "mes" : "semana";
    const d = q.get("desde");
    const h = q.get("hasta");
    setPeriodo(p);
    setRango(d && h ? { desde: d, hasta: h } : periodoDe(p, hoyMx()));
  }, []);

  const cargar = useCallback(async () => {
    if (!token || !rango || !Number.isFinite(userId)) return;
    setCargando(true);
    setError(null);
    try {
      setData(await fetchDetalle(token, userId, rango));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar el desempeño de esta persona."));
    } finally {
      setCargando(false);
    }
  }, [token, rango, userId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const noCumplidas = data?.actividades.filter((a) => a.resultado === "NO_CUMPLIDA") ?? [];
  const visibles = soloNoCumplidas && noCumplidas.length ? noCumplidas : (data?.actividades ?? []);
  const verLista = data?.actividades.length
    ? () => {
        setSoloNoCumplidas(false);
        irALista("actividades-del-periodo");
      }
    : undefined;
  const r = data?.resumen;
  const f = data?.forma;
  const yo = user?.id === userId;
  const volver = rango ? `${DESEMPENO_PATH}?${new URLSearchParams({ periodo, desde: rango.desde, persona: String(userId) })}` : DESEMPENO_PATH;
  const pct = (n: number | null | undefined) => (n == null ? "—" : `${n} %`);

  return (
    <ModulePage
      card={false}
      back={{ href: volver, label: "Desempeño" }}
      retrato={data ? <Avatar name={data.persona.nombre} url={data.persona.avatarUrl} size={48} /> : undefined}
      title={data?.persona.nombre ?? "Desempeño"}
      description={data ? [data.persona.puesto, data.jefe ? `con ${data.jefe}` : null, etiquetaLarga(periodo, data.desde, data.hasta)].filter(Boolean).join(" · ") : undefined}
      meta={r?.nivel ? <Badge tone={NIVEL[r.nivel].tone}>{NIVEL[r.nivel].label}</Badge> : undefined}
      primaryAction={data && !yo && data.veDetalle ? <HablarCon token={token} persona={data.persona} /> : undefined}
      stats={
        data && r && f ? (
          <StatRow cols={4} ariaLabel="Resumen del periodo">
            <Stat label="índice" value={r.indice ?? "—"} title={`${r.horasPlan} h planeadas, ${r.horasReales} h reales`} onClick={verLista} />
            <Stat label={data.actividades.some((a) => a.estatus === "Por Validar") ? "entregadas a tiempo" : "en tiempo y forma"} value={pct(f.enFormaPct)} title={`${f.enForma} de ${f.total}`} onClick={verLista} />
            {f.estrellas != null ? <Stat label="estrellas" value={f.estrellas.toFixed(1)} title={`${f.calificadas} calificadas`} onClick={verLista} /> : <Stat label="con evidencia completa" value={pct(f.evidenciaPct)} onClick={verLista} />}
            <Stat label="no cumplidas" value={f.noCumplidas}
              pressed={soloNoCumplidas && noCumplidas.length > 0}
              onClick={
                noCumplidas.length
                  ? () => {
                      setSoloNoCumplidas((v) => !v);
                      irALista("actividades-del-periodo");
                    }
                  : undefined
              }
            />
          </StatRow>
        ) : null
      }
      before={
        error ? (
          <Alert
            tone="danger"
            role="alert"
            action={
              <Button size="sm" onClick={() => void cargar()} disabled={cargando}>
                Reintentar
              </Button>
            }
          >
            {error}
          </Alert>
        ) : null
      }
    >
      {!data && !error ? (
        <Card>
          <SkeletonRows rows={5} label="Cargando sus actividades" />
        </Card>
      ) : null}

      {data && !data.actividades.length ? (
        <Card>
          <EmptyState title="Sin actividades terminadas en este periodo" />
        </Card>
      ) : null}

      {data?.actividades.length ? (
        <div className={s.ficha}>
          <section className={s.fichaLado} aria-label={yo ? "Tu periodo" : `El periodo de ${primerNombre(data.persona.nombre)}`}>
            <Semana titulo={periodo === "semana" ? "Día por día" : "Semana por semana"} columnas={columnasDelPeriodo(periodo, data.desde, data.hasta, data.actividades)} />
            {data.veDetalle ? <QueBajo detalle={data} titulo={`Qué ${yo ? "te" : "le"} bajó ${periodo === "semana" ? "la semana" : "el mes"}`} /> : null}
            {noCuentan(r) ? <p className={s.lectura}>{noCuentan(r)}</p> : null}
            {data.lectura ? <p className={s.lectura}>{data.lectura}</p> : null}
          </section>
          <Card pad={false}>
            <ul id="actividades-del-periodo" className={s.actividades} aria-label="Actividades del periodo">
              {visibles.map((a) => (
                <Actividad key={a.id} a={a} conLiga={data.veDetalle} />
              ))}
            </ul>
          </Card>
        </div>
      ) : null}

      {/* Perfil único (6.6): lo que trae la persona. Si no es de su gente la API lo niega y la tarjeta no aparece. */}
      {token && Number.isFinite(userId) ? <PerfilUnicoResumen token={token} userId={userId} soloCampo usuario={user} className={s.loQueTrae} /> : null}
    </ModulePage>
  );
}

const FALTA: Record<string, string> = { tarde: "Entregada tarde", evidencia: "Sin evidencia completa", devuelta: "Evidencia devuelta" };

function Actividad({ a, conLiga }: { a: ActividadMedida; conLiga: boolean }) {
  const faltas = (a.forma?.motivos ?? []).map((m) => FALTA[m]).filter(Boolean);
  const cuerpo = (
    <>
      <span className={s.actTitulo}>{a.titulo}</span>
      <span className={s.actEstado}>
        <Badge tone={RESULTADO[a.resultado].tone}>{RESULTADO[a.resultado].label}</Badge>
      </span>
      <span className={s.actTiempos}>
        {a.folio} · {diaCorto(a.dia)}{a.estatus === "Por Validar" ? " · Por revisar" : ""} · Plan {minutos(a.planMin)} · Real {minutos(a.realMin)}
        {a.desviacionPct != null && a.resultado !== "NO_CUMPLIDA" ? ` · ${a.desviacionPct > 0 ? "+" : ""}${a.desviacionPct} %` : ""}
      </span>
      {faltas.length ? <span className={s.actFalta}>{faltas.join(" · ")}</span> : null}
    </>
  );
  return (
    <li>
      {conLiga ? (
        <Link className={s.act} href={`/erp/actividades/${a.id}`}>
          {cuerpo}
        </Link>
      ) : (
        <div className={s.act}>{cuerpo}</div>
      )}
    </li>
  );
}
