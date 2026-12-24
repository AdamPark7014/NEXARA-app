"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import { Alert, Checkbox, Button, ButtonLink, RecordSection, StatusBadge } from "@/components/base";
import { isActivityCompleted, isActivityInProgress } from "@/lib/activity-status";
import { evaluarSemaforoActividad, semaforoDeLaApi, textoChipSemaforo } from "@/lib/actividad-tiempos";
import { actividadesSinProyecto, ligarActividades, type ActividadSinProyecto, formatoFecha, type Tono } from "@/lib/proyectos-api";
import NuevaActividad from "./NuevaActividad";
import ProgramarActividades from "./ProgramarActividades";
import { toneDe } from "./tono";
import { conRegreso } from "@/lib/regreso";
import type { SeccionProps } from "./tipos";
import styles from "./secciones.module.css";

function tonoDeActividad(estatus?: string | null): Tono {
  if (!estatus) return "neutral";
  if (/cancel/i.test(estatus)) return "neutral";
  if (isActivityCompleted(estatus)) return "ok";
  if (isActivityInProgress(estatus)) return "info";
  return "neutral";
}

export default function SeccionActividades(props: SeccionProps) {
  const { proyecto: p, hoy } = props;
  const avance = p.resumen.avance;
  const [nueva, setNueva] = useState(false);
  const [sinProyecto, setSinProyecto] = useState<ActividadSinProyecto[]>([]);
  const [elegidas, setElegidas] = useState<number[]>([]);
  const [errorSinProyecto, setErrorSinProyecto] = useState<string | null>(null);
  const [cargandoSinProyecto, setCargandoSinProyecto] = useState(true);
  const cargarSinProyecto = () => { setCargandoSinProyecto(true); actividadesSinProyecto(props.token, p.id).then((rows) => { setSinProyecto(rows); setErrorSinProyecto(null); }).catch((e) => setErrorSinProyecto(e instanceof Error ? e.message : "No se pudieron cargar las actividades sin proyecto.")).finally(() => setCargandoSinProyecto(false)); };
  // Quien solo consulta el proyecto no ve esa sección: tampoco se pide (la API se la niega).
  useEffect(() => { if (!props.soloLectura) cargarSinProyecto(); }, [props.token, props.soloLectura, p.id, p.activities.length]);
  const cerrado = p.status === "CANCELLED" || p.status === "COMPLETED";
  const etapaDe = (id?: number | null) => (id ? (p.milestones.find((h) => h.id === id)?.name ?? null) : null);
  return (
    <div className={styles.pila}>
      {props.soloLectura ? null : <RecordSection title="Actividades del cliente sin proyecto" subtitle="Del mismo cliente, dentro de las fechas planeadas del proyecto.">
        {errorSinProyecto ? <Alert tone="danger">{errorSinProyecto}<Button onClick={cargarSinProyecto}>Reintentar</Button></Alert> : cargandoSinProyecto ? <p role="status">Cargando actividades…</p> : !p.startDate || !p.endDate ? <p>Completa las fechas planeadas para buscar actividades.</p> : !sinProyecto.length ? <p>No hay actividades sin proyecto dentro de estas fechas.</p> : <>
          <ul className={styles.listaCasillas}>{sinProyecto.map((a) => <li key={a.id}><Checkbox label={a.anNumber + " · " + a.titulo} checked={elegidas.includes(a.id)} onChange={(e) => setElegidas((ids) => e.target.checked ? [...ids, a.id] : ids.filter((i) => i !== a.id))} /></li>)}</ul>
          <Button disabled={cerrado || props.ocupado || !elegidas.length} onClick={() => void props.mutar(() => ligarActividades(props.token, p.id, elegidas), "Actividades ligadas.").then((ok) => { if (ok) { setElegidas([]); cargarSinProyecto(); } })}>Ligar {elegidas.length || ""}</Button>
        </>}
      </RecordSection>}
      {props.soloLectura ? null : <ProgramarActividades {...props} />}
      {props.soloLectura ? null : <NuevaActividad {...props} abierto={nueva} onCerrar={() => setNueva(false)} />}
      <RecordSection
        title={
          <>
            Actividades del proyecto<span className={styles.conteo}>{p.activities.length}</span>
          </>
        }
        subtitle="El avance sale de aquí: actividades cerradas contra el total."
        end={
          <>
            {avance.total ? (
              <span className={styles.tenue}>
                {avance.abiertas} abiertas · {avance.cerradas} cerradas
              </span>
            ) : null}
            {cerrado || props.soloLectura ? null : (
              <Button size="sm" onClick={() => setNueva(true)}>
                Nueva actividad
              </Button>
            )}
          </>
        }
      >
        {p.activities.length === 0 ? (
          <p className={styles.vacio}>
            Todavía no hay actividades ligadas a este proyecto. Mientras no las haya, el avance se mide con las etapas cumplidas
            del cronograma.
          </p>
        ) : (
          <ul className={styles.lista}>
            {p.activities.map((a) => {
              const abierta = !isActivityCompleted(a.estatus) && !/cancel/i.test(a.estatus ?? "");
              const luz =
                semaforoDeLaApi(a) ??
                evaluarSemaforoActividad({
                  fechaInicio: a.fechaInicio,
                  fechaMaxima: a.fechaMaxima,
                  fechaEntregaEsperada: a.fechaEntregaEsperada,
                  estatus: a.estatus,
                  periodoInicio: a.periodoInicio,
                  periodoFin: a.periodoFin,
                  periodoEstado: a.periodo?.estado,
                  ahora: new Date(`${hoy}T12:00:00`),
                });
              const atrasada = abierta && luz.semaforo === "rojo";
              const etapa = etapaDe(a.projectMilestoneId);
              // Misma lectura que el borde de la pizarra: rojo/ámbar por tiempo; azul si aún no arranca.
              const franja = luz.semaforo === "rojo" ? "rojo" : luz.semaforo === "amarillo" ? "amarillo" : isActivityInProgress(a.estatus) ? "verde" : "azul";
              return (
                <li key={a.id} className={styles.fila} data-luz={franja}>
                  <div className={styles.principal}>
                    <Link href={conRegreso(`/erp/actividades/${a.id}`, `/erp/proyectos/${p.id}`)} className={styles.tituloFila}>
                      {a.anNumber ? `${a.anNumber} · ` : ""}
                      {a.titulo || "Actividad sin título"}
                    </Link>
                    <span className={`${styles.meta} ${styles.metaCuerpo}`}>
                      {[
                        a.responsable?.nombre ?? "Sin responsable",
                        etapa ? `Etapa: ${etapa}` : null,
                        a.branchName ? `Sitio: ${a.branchName}${a.branchNumber ? ` (${a.branchNumber})` : ""}` : null,
                        a.periodo
                          ? a.periodo.etiqueta
                          : a.fechaEntregaEsperada
                            ? `Entrega: ${formatoFecha(a.fechaEntregaEsperada)}`
                            : null,
                        a.fechaFinalizacion ? `Cerrada: ${formatoFecha(a.fechaFinalizacion)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {(a.fechaInicio && p.startDate && a.fechaInicio.slice(0, 10) < p.startDate.slice(0, 10)) || (a.fechaEntregaEsperada && p.endDate && a.fechaEntregaEsperada.slice(0, 10) > p.endDate.slice(0, 10)) ? <Alert tone="warning" dense>Actividad fuera de las fechas planeadas del proyecto.</Alert> : null}
                    {atrasada || luz.semaforo === "amarillo" ? (
                      <span className={`${styles.meta} ${atrasada ? styles.vencido : ""}`}>
                        {textoChipSemaforo(luz.semaforo, luz.minutosAtraso, luz.minutosParaVencer, luz.motivo)}
                      </span>
                    ) : null}
                  </div>
                  <div className={styles.acciones}>
                    <StatusBadge size="sm" label={a.estatus || "Pendiente"} tone={toneDe(tonoDeActividad(a.estatus))} />
                    <ButtonLink size="sm" variant="ghost" href={conRegreso(`/erp/actividades/${a.id}`, `/erp/proyectos/${p.id}`)} iconEnd={<ChevronRightRoundedIcon />}>
                      Ver actividad
                    </ButtonLink>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </RecordSection>
    </div>
  );
}
