"use client";

/**
 * Desempeño (ranking por rango contra lo planeado, 14-12-2026; a todo lo ancho con la semana de cada persona, maqueta del
 * 24-12-2026). Campo y soporte se ven entre ellos; administración y mandos entre ellos; dirección ve los dos y un jefe,
 * además, a su gente. El lugar lo da el índice; «en tiempo y forma», la evidencia y las estrellas dicen cómo lo hizo.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AdjustRoundedIcon from "@mui/icons-material/AdjustRounded";
import BalanceRoundedIcon from "@mui/icons-material/BalanceRounded";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";
import SpeedRoundedIcon from "@mui/icons-material/SpeedRounded";
import StarBorderRoundedIcon from "@mui/icons-material/StarBorderRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import { Alert, Button, Card, EmptyState, InfoPopover, MaestroDetalle, ModulePage, Segmented, SkeletonRows, Stat, StatRow, useConDetalle } from "@/components/base";
import EntradaAReportes from "@/components/reportes/EntradaAReportes";
import AtencionSolicitudes from "@/components/desempeno/AtencionSolicitudes";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { DESEMPENO_PATH, etiquetaLarga, etiquetaPeriodo, fetchRanking, hoyMx, moverPeriodo, periodoDe, semanaDelAnio, type Fila, type Grupo, type Periodo, type Ranking } from "@/lib/desempeno-ranking";
import PanelPersona from "./_piezas/PanelPersona";
import Tabla from "./_piezas/Tabla";
import s from "./desempeno.module.css";

const PERIODOS = [
  { id: "semana" as const, label: "Semana" },
  { id: "mes" as const, label: "Mes" },
];

function leerUrl(): { periodo: Periodo; desde: string | null; grupo: Grupo | null; persona: number | null } {
  const q = new URLSearchParams(window.location.search);
  const g = q.get("grupo");
  const persona = Number(q.get("persona"));
  return {
    periodo: q.get("periodo") === "mes" ? "mes" : "semana",
    desde: /^\d{4}-\d{2}-\d{2}$/.test(q.get("desde") ?? "") ? q.get("desde") : null,
    grupo: g === "campo" || g === "mandos" ? g : null,
    persona: Number.isInteger(persona) && persona > 0 ? persona : null,
  };
}

export default function DesempenoPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const conDetalle = useConDetalle();

  const [listo, setListo] = useState(false);
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [rango, setRango] = useState(() => periodoDe("semana", hoyMx()));
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [persona, setPersona] = useState<number | null>(null);
  const [data, setData] = useState<Ranking | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Solo cuenta la última pregunta: cambiar rápido de semana no deja la respuesta vieja encima. */
  const turno = useRef(0);

  useEffect(() => {
    const u = leerUrl();
    setPeriodo(u.periodo);
    setRango(periodoDe(u.periodo, u.desde ?? hoyMx()));
    setGrupo(u.grupo);
    setPersona(u.persona);
    setListo(true);
  }, []);

  const cargar = useCallback(async () => {
    if (!token || !listo) return;
    const mio = ++turno.current;
    setCargando(true);
    setError(null);
    try {
      const r = await fetchRanking(token, rango, grupo);
      if (mio === turno.current) setData(r);
    } catch (e) {
      if (mio === turno.current) setError(formatApiError(e, "No se pudo cargar el desempeño."));
    } finally {
      if (mio === turno.current) setCargando(false);
    }
  }, [token, listo, rango, grupo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!listo) return;
    const q = new URLSearchParams({ periodo, desde: rango.desde });
    if (grupo) q.set("grupo", grupo);
    if (persona) q.set("persona", String(persona));
    window.history.replaceState(null, "", `${DESEMPENO_PATH}?${q}`);
  }, [listo, periodo, rango, grupo, persona]);

  const esActual = rango.desde === periodoDe(periodo, hoyMx()).desde;
  const filas = useMemo(() => data?.filas ?? [], [data]);
  const total = filas.filter((f) => f.lugar != null).length;
  const conActividades = filas.some((f) => f.forma.total > 0);
  /** Sin elegir a nadie: yo, si me miden; si no, quien va más abajo, que es a quien hay que ver. */
  const elegida: Fila | null =
    filas.find((f) => f.persona.id === persona) ?? filas.find((f) => f.soyYo) ?? [...filas].reverse().find((f) => f.lugar != null) ?? filas[0] ?? null;
  const hrefDe = (f: Fila) => `${DESEMPENO_PATH}/${f.persona.id}?${new URLSearchParams({ desde: rango.desde, hasta: rango.hasta, periodo })}`;
  const e = data?.equipoForma;
  const pct = (n: number | null | undefined) => (n == null ? "—" : `${n} %`);

  return (
    <ModulePage
      card={false}
      area={periodo === "semana" ? `Desempeño · Semana ${semanaDelAnio(rango.desde)}` : "Desempeño · Por mes"}
      title="Desempeño"
      secondaryActions={
        <div className={s.periodo}>
          <EntradaAReportes />
          <Segmented
            ariaLabel="Periodo"
            items={PERIODOS}
            value={periodo}
            onChange={(p) => {
              setPeriodo(p);
              setRango(periodoDe(p, hoyMx()));
            }}
          />
          <div className={s.navegar}>
            <button type="button" aria-label={periodo === "semana" ? "Semana anterior" : "Mes anterior"} onClick={() => setRango((r) => moverPeriodo(periodo, r.desde, -1))}>
              ‹
            </button>
            <span aria-live="polite">
              <span className={s.fechaLarga}>{etiquetaLarga(periodo, rango.desde, rango.hasta)}</span>
              <span className={s.fechaCorta}>{etiquetaPeriodo(periodo, rango.desde, rango.hasta)}</span>
            </span>
            <button
              type="button"
              aria-label={periodo === "semana" ? "Semana siguiente" : "Mes siguiente"}
              disabled={esActual}
              onClick={() => setRango((r) => moverPeriodo(periodo, r.desde, 1))}
            >
              ›
            </button>
          </div>
        </div>
      }
      stats={
        filas.length || !data ? (
          <StatRow cols={4} ariaLabel="Resumen del periodo">
            <Stat label="en tiempo y forma" value={pct(e?.enFormaPct)} title={e ? `${e.enForma} de ${e.total} actividades` : undefined} loading={!data && !error} icon={<AdjustRoundedIcon />} iconTone="violet" />
            {!e || e.estrellas != null || filas.every((f) => f.veDetalle) ? (
              <Stat label="estrellas promedio" value={e?.estrellas != null ? e.estrellas.toFixed(1) : "—"} title={e ? `${e.calificadas} calificadas` : undefined} loading={!data && !error} icon={<StarBorderRoundedIcon />} iconTone="warning" />
            ) : (
              <Stat label="índice de tu rango" value={data?.equipo.indice ?? "—"} title="Horas planeadas entre horas reales: 100 es justo el plan" icon={<SpeedRoundedIcon />} iconTone="warning" />
            )}
            <Stat label="con evidencia completa" value={pct(e?.evidenciaPct)} title="De lo entregado que pide evidencia" loading={!data && !error} icon={<PhotoCameraOutlinedIcon />} iconTone="info" />
            <Stat label="no cumplidas" value={e?.noCumplidas ?? "—"} loading={!data && !error} icon={<WarningAmberRoundedIcon />} iconTone="danger" />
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
          <SkeletonRows rows={6} label="Cargando el ranking" />
        </Card>
      ) : null}

      {data ? (
        <div className={s.contenido} aria-busy={cargando || undefined}>
          {data.grupos.length > 1 ? (
            <div className={s.rangos}>
              <Segmented ariaLabel="Rango" items={data.grupos.map((g) => ({ id: g.id, label: g.titulo, title: g.quienes }))} value={grupo ?? data.grupo} onChange={(g) => setGrupo(g)} />
              {data.soloMiGente ? <span className={s.sub}>Solo tu gente; el lugar es entre todos los de su rango.</span> : null}
            </div>
          ) : null}

          {!conActividades ? (
            <Card>
              <EmptyState
                title="Sin actividades terminadas en este periodo"
                description={`Aquí se compara lo terminado contra lo planeado. Para tener lugar hacen falta ${data.minimoMedidas} actividades con horas planeadas.`}
                action={
                  esActual ? (
                    <Button variant="secondary" onClick={() => setRango((r) => moverPeriodo(periodo, r.desde, -1))}>
                      Ver {periodo === "semana" ? "la semana pasada" : "el mes pasado"}
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <MaestroDetalle
              className={s.maestro}
              etiqueta="La persona elegida"
              detalle={conDetalle && elegida ? <PanelPersona token={token} fila={elegida} total={total} periodo={periodo} rango={rango} href={hrefDe(elegida)} /> : null}
            >
              <Tabla
                filas={filas}
                elegida={conDetalle ? (elegida?.persona.id ?? null) : null}
                minimo={data.minimoMedidas}
                etiqueta={`Ranking de ${data.grupos.find((g) => g.id === data.grupo)?.titulo ?? "tu rango"}`}
                hrefDe={hrefDe}
                onElegir={conDetalle ? setPersona : undefined}
              />
              <div className={s.regla}>
                <BalanceRoundedIcon aria-hidden="true" />
                <p>
                  <strong>La misma regla para todos:</strong> una actividad va en tiempo y forma si se entregó ese mismo día, a tiempo y con su evidencia completa. Lo que se cierra solo al terminar la jornada cuenta como no
                  cumplida. El lugar lo da el índice: horas planeadas entre horas reales. Dirección, recursos humanos y quien gestiona los viáticos no entran en la medición.
                </p>
                <InfoPopover label="¿Cómo se calcula?" title="Cómo se calcula el índice">
                  <ul>
                    {data.comoSeCalcula.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </InfoPopover>
              </div>
            </MaestroDetalle>
          )}
        </div>
      ) : null}

      <AtencionSolicitudes token={token} />
    </ModulePage>
  );
}
