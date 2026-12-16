"use client";

/** Desempeño de una persona: cada actividad del periodo contra sus horas planeadas. */

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Alert, Avatar, Badge, Button, Card, EmptyState, PageHead, SkeletonRows } from "@/components/base";
import PerfilUnicoResumen from "@/components/perfil/PerfilUnicoResumen";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  DESEMPENO_PATH,
  NIVEL,
  RESULTADO,
  diaCorto,
  etiquetaPeriodo,
  fetchDetalle,
  hoyMx,
  minutos,
  periodoDe,
  type Detalle,
  type Periodo,
} from "@/lib/desempeno-ranking";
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

  const r = data?.resumen;
  const volver = rango ? `${DESEMPENO_PATH}?${new URLSearchParams({ periodo, desde: rango.desde })}` : DESEMPENO_PATH;

  return (
    <div className={s.page}>
      <PageHead
        back={{ href: volver, label: "Desempeño" }}
        icon={data ? <Avatar name={data.persona.nombre} url={data.persona.avatarUrl} size={40} /> : undefined}
        title={data?.persona.nombre ?? "Desempeño"}
        description={
          data ? `${data.persona.puesto ? `${data.persona.puesto} · ` : ""}${etiquetaPeriodo(periodo, data.desde, data.hasta)}` : undefined
        }
        actions={r?.nivel ? <Badge tone={NIVEL[r.nivel].tone}>{NIVEL[r.nivel].label}</Badge> : undefined}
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
          <SkeletonRows rows={5} label="Cargando sus actividades" />
        </Card>
      ) : null}

      {data && r ? (
        <>
          <div className={s.cifras}>
            <div className={s.cifra}>
              <span className={s.sub}>Índice</span>
              <span className={s.cifraValor}>{r.indice ?? "—"}</span>
            </div>
            <div className={s.cifra}>
              <span className={s.sub}>Horas planeadas</span>
              <span className={s.cifraValor}>{r.horasPlan}</span>
            </div>
            <div className={s.cifra}>
              <span className={s.sub}>Horas reales</span>
              <span className={s.cifraValor}>{r.horasReales}</span>
            </div>
            <div className={s.cifra}>
              <span className={s.sub}>No cumplidas</span>
              <span className={s.cifraValor}>{r.noCumplidas}</span>
            </div>
          </div>

          {data.actividades.length ? (
            <Card pad={false}>
              <ul className={s.lista} aria-label="Actividades del periodo">
                {data.actividades.map((a) => (
                  <li key={a.id} className={s.act}>
                    <span className={s.actTitulo}>
                      {a.folio} · {a.titulo}
                    </span>
                    <Badge tone={RESULTADO[a.resultado].tone}>{RESULTADO[a.resultado].label}</Badge>
                    <span className={s.actTiempos}>
                      {diaCorto(a.dia)} · Plan {minutos(a.planMin)} · Real {minutos(a.realMin)}
                      {a.desviacionPct != null && a.resultado !== "NO_CUMPLIDA"
                        ? ` · ${a.desviacionPct > 0 ? "+" : ""}${a.desviacionPct} %`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card>
              <EmptyState title="Sin actividades terminadas en este periodo" />
            </Card>
          )}
        </>
      ) : null}

      {/* Perfil único (6.6): lo que trae la persona. Si no es de su gente la API lo niega y la tarjeta no aparece. */}
      {token && Number.isFinite(userId) ? <PerfilUnicoResumen token={token} userId={userId} soloCampo usuario={user} className={s.loQueTrae} /> : null}
    </div>
  );
}
