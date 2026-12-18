"use client";

/**
 * Desempeño (rehecho el 14-12-2026, Adam): ranking por rango contra lo planeado.
 * Campo y soporte se ven entre ellos; administración y mandos entre ellos; dirección ve los dos.
 * Una sola llamada a la API (`GET /desempeno`), que ya trae el orden y el lugar de cada quien.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Alert, Avatar, Badge, Button, Card, EmptyState, InfoPopover, PageHead, Segmented, SkeletonRows, Tabs } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  DESEMPENO_PATH,
  NIVEL,
  anchoBarra,
  etiquetaPeriodo,
  fetchRanking,
  hoyMx,
  lecturaFila,
  moverPeriodo,
  periodoDe,
  type Fila,
  type Grupo,
  type Periodo,
  type Ranking,
} from "@/lib/desempeno-ranking";
import AtencionSolicitudes from "@/components/desempeno/AtencionSolicitudes";
import s from "./desempeno.module.css";

const PERIODOS = [
  { id: "semana" as const, label: "Semana" },
  { id: "mes" as const, label: "Mes" },
];

function leerUrl(): { periodo: Periodo; desde: string | null; grupo: Grupo | null } {
  const q = new URLSearchParams(window.location.search);
  const periodo: Periodo = q.get("periodo") === "mes" ? "mes" : "semana";
  const desde = /^\d{4}-\d{2}-\d{2}$/.test(q.get("desde") ?? "") ? q.get("desde") : null;
  const g = q.get("grupo");
  return { periodo, desde, grupo: g === "campo" || g === "mandos" ? g : null };
}

export default function DesempenoPage() {
  const { user } = useUser();
  const token = user?.token ?? "";

  const [listo, setListo] = useState(false);
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [rango, setRango] = useState(() => periodoDe("semana", hoyMx()));
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const [data, setData] = useState<Ranking | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const u = leerUrl();
    setPeriodo(u.periodo);
    setRango(periodoDe(u.periodo, u.desde ?? hoyMx()));
    setGrupo(u.grupo);
    setListo(true);
  }, []);

  const cargar = useCallback(async () => {
    if (!token || !listo) return;
    setCargando(true);
    setError(null);
    try {
      setData(await fetchRanking(token, rango, grupo));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar el desempeño."));
    } finally {
      setCargando(false);
    }
  }, [token, listo, rango, grupo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!listo) return;
    const q = new URLSearchParams({ periodo, desde: rango.desde });
    if (grupo) q.set("grupo", grupo);
    window.history.replaceState(null, "", `${DESEMPENO_PATH}?${q}`);
  }, [listo, periodo, rango, grupo]);

  const actual = periodoDe(periodo, hoyMx());
  const esActual = rango.desde === actual.desde;
  const conLugar = useMemo(() => (data?.filas ?? []).filter((f) => f.lugar != null), [data]);
  const sinLugar = useMemo(() => (data?.filas ?? []).filter((f) => f.lugar == null), [data]);
  const yo = data?.filas.find((f) => f.soyYo) ?? null;
  const tituloGrupo = data?.grupos.find((g) => g.id === data.grupo);
  const qs = `?${new URLSearchParams({ desde: rango.desde, hasta: rango.hasta, periodo })}`;

  return (
    <div className={s.page}>
      <PageHead
        title="Desempeño"
        description={tituloGrupo ? `${tituloGrupo.titulo}: contra lo planeado` : "Contra lo planeado"}
        actions={
          <div className={s.periodo}>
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
              <button type="button" className={s.flecha} aria-label="Periodo anterior" onClick={() => setRango((r) => moverPeriodo(periodo, r.desde, -1))}>
                ‹
              </button>
              <span className={s.etiqueta} aria-live="polite">
                {esActual ? (periodo === "semana" ? "Esta semana" : "Este mes") : etiquetaPeriodo(periodo, rango.desde, rango.hasta)}
              </span>
              <button
                type="button"
                className={s.flecha}
                aria-label="Periodo siguiente"
                disabled={esActual}
                onClick={() => setRango((r) => moverPeriodo(periodo, r.desde, 1))}
              >
                ›
              </button>
            </div>
            {data ? (
              <InfoPopover label="¿Cómo se calcula?" title="Cómo se calcula">
                <ul>
                  {data.comoSeCalcula.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </InfoPopover>
            ) : null}
          </div>
        }
        tabs={
          data && data.grupos.length > 1 ? (
            <Tabs
              ariaLabel="Rango"
              items={data.grupos.map((g) => ({ id: g.id, label: g.titulo }))}
              value={data.grupo}
              onChange={(g) => setGrupo(g)}
            />
          ) : undefined
        }
      />

      {error ? (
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
      ) : null}

      {!data && !error ? (
        <Card>
          <SkeletonRows rows={6} label="Cargando el ranking" />
        </Card>
      ) : null}

      {data && yo ? <TuLugar fila={yo} total={conLugar.length} minimo={data.minimoMedidas} /> : null}

      {data && conLugar.length ? (
        <Card pad={false}>
          <ol className={s.lista} aria-label={`Ranking de ${tituloGrupo?.titulo ?? "tu rango"}`}>
            {conLugar.map((f) => (
              <FilaRanking key={f.persona.id} fila={f} href={`${DESEMPENO_PATH}/${f.persona.id}${qs}`} />
            ))}
          </ol>
        </Card>
      ) : null}

      {data && !conLugar.length ? (
        <Card>
          <EmptyState
            title={sinLugar.some((f) => f.resumen.medidas > 0) ? "Todavía nadie completa el mínimo" : "Sin actividades terminadas en este periodo"}
            description={`Para entrar al ranking hacen falta ${data.minimoMedidas} actividades terminadas con horas planeadas.`}
            action={
              esActual ? (
                <Button variant="secondary" onClick={() => setRango((r) => moverPeriodo(periodo, r.desde, -1))}>
                  Ver {periodo === "semana" ? "la semana pasada" : "el mes pasado"}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : null}

      {data && sinLugar.length ? (
        <section className={s.seccion} aria-labelledby="sin-lugar">
          <h2 id="sin-lugar" className={s.seccionTitulo}>
            Sin lugar todavía (menos de {data.minimoMedidas} actividades medidas)
          </h2>
          <ul className={s.sinLugar}>
            {sinLugar.map((f) => (
              <li key={f.persona.id}>
                <Link className={s.chip} href={`${DESEMPENO_PATH}/${f.persona.id}${qs}`}>
                  <Avatar name={f.persona.nombre} url={f.persona.avatarUrl} size={32} />
                  <span>
                    {f.persona.nombre.split(" ").slice(0, 2).join(" ")} · {f.resumen.medidas}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AtencionSolicitudes token={token} />
    </div>
  );
}

function TuLugar({ fila, total, minimo }: { fila: Fila; total: number; minimo: number }) {
  const r = fila.resumen;
  return (
    <Card className={s.tuLugar}>
      <span className={s.tuNumero}>{fila.lugar != null ? `#${fila.lugar}` : "—"}</span>
      <span className={s.tuTexto}>
        <span className={s.tuTitulo}>
          {fila.lugar != null ? `Vas en el lugar ${fila.lugar} de ${total}` : `Te faltan ${Math.max(0, minimo - r.medidas)} actividades para entrar`}
        </span>
        <span className={s.sub}>
          {r.indice != null ? `Índice ${r.indice}: ` : ""}
          {r.alto} antes del plan · {r.enTiempo} en tiempo · {r.bajo} después{r.noCumplidas ? ` · ${r.noCumplidas} no cumplidas` : ""}
        </span>
      </span>
      {r.nivel ? <Badge tone={NIVEL[r.nivel].tone}>{NIVEL[r.nivel].label}</Badge> : <span />}
    </Card>
  );
}

function FilaRanking({ fila, href }: { fila: Fila; href: string }) {
  const r = fila.resumen;
  const nivel = r.nivel;
  return (
    <li className={s.fila}>
      <Link
        href={href}
        className={`${s.filaLink} ${fila.soyYo ? s.yo : ""}`}
        aria-label={`Lugar ${fila.lugar}: ${fila.persona.nombre}, índice ${r.indice}${nivel ? `, ${NIVEL[nivel].label}` : ""}`}
      >
        <span className={`${s.lugar} ${fila.lugar != null && fila.lugar <= 3 ? s.podio : ""}`} aria-hidden="true">
          {fila.lugar}
        </span>
        <span className={s.avatar} aria-hidden="true">
          <Avatar name={fila.persona.nombre} url={fila.persona.avatarUrl} size={36} />
        </span>
        <span className={s.quien}>
          <span className={s.nombre}>
            {fila.persona.nombre}
            {fila.soyYo ? " (tú)" : ""}
          </span>
          <span className={s.sub}>{lecturaFila(r)}</span>
        </span>
        <span className={s.barra} aria-hidden="true">
          <span className={`${s.relleno} ${nivel === "ALTO" ? s.rellenoALTO : nivel === "BAJO" ? s.rellenoBAJO : ""}`} style={{ inlineSize: `${anchoBarra(r.indice)}%` }} />
          <span className={s.plan} />
        </span>
        <span className={s.indice} aria-hidden="true">
          {r.indice}
        </span>
        <span className={s.nivel} aria-hidden="true">
          {nivel ? <Badge tone={NIVEL[nivel].tone}>{NIVEL[nivel].label}</Badge> : null}
        </span>
      </Link>
    </li>
  );
}
