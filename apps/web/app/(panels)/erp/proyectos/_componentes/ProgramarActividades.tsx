"use client";

import { useState } from "react";
import EventRepeatOutlinedIcon from "@mui/icons-material/EventRepeatOutlined";
import { Alert, Button, Checkbox, DateInput, Field, FilterChip, RecordSection } from "@/components/base";
import {
  ESTADO_HITO_LABEL,
  obtenerProgramacion,
  programarActividades,
  type EstadoHito,
  type EtapaPropuesta,
  type ResultadoProgramacion,
} from "@/lib/proyectos-api";
import { aInputFecha, diaDe, hoyISO, isoDeDia } from "@/lib/proyecto-plan";
import { formatApiError } from "@/lib/erp-api";
import { rangosSeEmpalman, reencadenar, resumenDelRango } from "@/lib/actividad-periodo";
import { fechasLaborablesEnRango } from "@/lib/actividad-un-solo-dia";
import { PersonaSelect } from "./personas";
import type { SeccionProps } from "./tipos";
import styles from "./secciones.module.css";

/** Una etapa tal como se va a programar (lo que se puede mover antes de confirmar). */
export type Fila = {
  hitoId: number;
  nombre: string;
  estado: EstadoHito;
  incluir: boolean;
  inicio: string;
  fin: string;
  responsableId: string;
  apoyoIds: number[];
  ajustada: boolean;
  programadas: EtapaPropuesta["programadas"];
};

function filaDe(e: EtapaPropuesta): Fila {
  return {
    hitoId: e.hitoId,
    nombre: e.nombre,
    estado: e.estado,
    incluir: e.sugerida,
    inicio: e.inicio,
    fin: e.fin,
    responsableId: e.responsableId ? String(e.responsableId) : "",
    apoyoIds: [],
    ajustada: e.ajustada,
    programadas: e.programadas,
  };
}

/** El mismo tope que el servidor (`MAX_ACTIVIDADES_POR_PROGRAMACION`). */
export const TOPE_ACTIVIDADES = 200;

/** Los días de trabajo de una etapa: lunes a viernes; si cae entera en fin de semana, sus días de calendario. */
function diasDeLaEtapa(inicio: string, fin: string): string[] {
  const desde = diaDe(inicio);
  const hasta = diaDe(fin);
  if (!inicio || !fin || fin < inicio || desde === null || hasta === null) return [];
  const laborables = fechasLaborablesEnRango(inicio, fin);
  if (laborables.length > 0) return laborables;
  const dias: string[] = [];
  for (let n = desde; n <= hasta && dias.length < 400; n += 1) dias.push(isoDeDia(n));
  return dias;
}

/**
 * Cuántas actividades salen de una etapa: una por día de trabajo (lunes a viernes). Si la etapa cae entera en fin
 * de semana se cuentan sus días de calendario. Es la misma cuenta del servidor (`proyecto-programacion-dias.ts`).
 * Con `hoy` (`AAAA-MM-DD`) no cuenta los días anteriores: el servidor no los crea.
 */
export function diasDeTrabajo(inicio: string, fin: string, hoy?: string): number {
  const dias = diasDeLaEtapa(inicio, fin);
  return hoy ? dias.filter((dia) => dia >= hoy).length : dias.length;
}

/** Cuántos días de la etapa ya pasaron según `hoy` (el servidor no los crea). Sin `hoy`, ninguno. */
export function diasPasados(inicio: string, fin: string, hoy?: string): number {
  return hoy ? diasDeLaEtapa(inicio, fin).filter((dia) => dia < hoy).length : 0;
}

/** Total de actividades que se van a crear con las etapas marcadas (sin los días que ya pasaron, si se da `hoy`). */
export function contarActividades(
  filas: Pick<Fila, "incluir" | "inicio" | "fin">[],
  porSitio: boolean,
  sitios: number | null,
  hoy?: string,
): number {
  const dias = filas.filter((f) => f.incluir).reduce((suma, f) => suma + diasDeTrabajo(f.inicio, f.fin, hoy), 0);
  return dias * (porSitio && sitios ? sitios : 1);
}

/** Problemas de una fila incluida: lo que impide crear (error) o conviene revisar (aviso). */
export function revisarFila(
  fila: Fila,
  anterior: Fila | null,
  proyecto: { inicio: string | null; fin: string | null },
): { error: string | null; avisos: string[] } {
  if (!fila.inicio || !fila.fin) return { error: "Pon el primer y el último día.", avisos: [] };
  if (fila.fin < fila.inicio) return { error: "El último día no puede ser anterior al primero.", avisos: [] };
  if (!fila.responsableId) return { error: "Elige quién la lleva.", avisos: [] };
  const avisos: string[] = [];
  if (anterior && rangosSeEmpalman(anterior, fila)) avisos.push(`Se empalma con «${anterior.nombre}».`);
  if (proyecto.fin && fila.fin > proyecto.fin) avisos.push("Termina después del fin planeado del proyecto.");
  if (proyecto.inicio && fila.inicio < proyecto.inicio) avisos.push("Empieza antes del inicio planeado del proyecto.");
  if (fila.ajustada) avisos.push("Su fecha planeada quedaba antes de la etapa anterior: se recorrió.");
  return { error: null, avisos };
}

/**
 * «Programar actividades del proyecto»: de las etapas del cronograma y la ventana del
 * proyecto salen las actividades, todas de una vez: una por día de trabajo de cada etapa.
 * Cada etapa empieza al día siguiente de que termina la anterior; si se mueve una, las
 * siguientes se recorren.
 */
export default function ProgramarActividades({ proyecto: p, token, ocupado, personas, mutar }: SeccionProps) {
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [ventana, setVentana] = useState<{ inicio: string | null; fin: string | null }>({ inicio: null, fin: null });
  const [sitios, setSitios] = useState<number | null>(null);
  const [porSitio, setPorSitio] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [resultado, setResultado] = useState<Omit<ResultadoProgramacion, "proyecto"> | null>(null);
  /** Hoy según el servidor: los días anteriores no se crean, así que no se cuentan. */
  const [hoy, setHoy] = useState<string>(() => hoyISO());
  /**
   * Las etapas tal como se mandaron cuando la programación quedó a medias (algún día falló). Al volver a abrir
   * aparecen igual (mismas fechas, responsable y apoyo); si no, volverían a los valores de la propuesta y confirmar
   * crearía otra cosa. Se borra al terminar sin fallos o al cancelar.
   */
  const [reintento, setReintento] = useState<{ proyectoId: number; filas: Fila[]; porSitio: boolean } | null>(null);

  const cerrado = p.status === "CANCELLED" || p.status === "COMPLETED";
  const sinEtapas = p.milestones.length === 0;

  async function abrir() {
    setAbierto(true);
    setCargando(true);
    setError(null);
    setResultado(null);
    setIntentado(false);
    try {
      const propuesta = await obtenerProgramacion(token, p.id);
      const previo = reintento && reintento.proyectoId === p.id ? reintento : null;
      const enviadas = new Map((previo?.filas ?? []).map((f) => [f.hitoId, f]));
      const siteCount = propuesta.proyecto.siteCount && propuesta.proyecto.siteCount > 0 ? propuesta.proyecto.siteCount : null;
      setFilas(
        propuesta.etapas.map((e) => {
          const base = filaDe(e);
          const enviada = enviadas.get(e.hitoId);
          return enviada
            ? {
                ...base,
                incluir: enviada.incluir,
                inicio: enviada.inicio,
                fin: enviada.fin,
                responsableId: enviada.responsableId,
                apoyoIds: enviada.apoyoIds,
                ajustada: false,
              }
            : base;
        }),
      );
      setVentana({ inicio: propuesta.proyecto.inicio, fin: propuesta.proyecto.fin });
      setHoy(propuesta.proyecto.hoy ?? hoyISO());
      setSitios(siteCount);
      setPorSitio(Boolean(previo?.porSitio && siteCount));
    } catch (e) {
      setError(formatApiError(e, "No se pudo preparar la programación"));
    } finally {
      setCargando(false);
    }
  }

  function cambiar(i: number, cambios: Partial<Fila>, encadenar = false) {
    setFilas((prev) => {
      const nuevas = prev.map((f, j) => (j === i ? { ...f, ...cambios, ajustada: false } : f));
      // Solo se recorre lo siguiente con un rango completo: al borrar una fecha para
      // escribir otra, las demás etapas no deben perder sus días.
      const movida = nuevas[i];
      const completa = Boolean(movida.inicio && movida.fin && movida.fin >= movida.inicio);
      return encadenar && completa ? reencadenar(nuevas, i) : nuevas;
    });
  }

  const incluidas = filas.filter((f) => f.incluir);
  const total = contarActividades(filas, porSitio, sitios, hoy);
  // La «anterior» de cada fila es la incluida previa (las excluidas no cuentan).
  const revisiones = filas.map((f, i) => {
    if (!f.incluir) return null;
    const anterior = [...filas.slice(0, i)].reverse().find((x) => x.incluir) ?? null;
    return revisarFila(f, anterior, ventana);
  });
  const hayErrores = revisiones.some((r) => r?.error);

  async function confirmar() {
    setIntentado(true);
    if (!incluidas.length) {
      setError("Marca al menos una etapa.");
      return;
    }
    if (hayErrores) {
      setError("Revisa las etapas marcadas: hay datos incompletos.");
      return;
    }
    if (total > TOPE_ACTIVIDADES) {
      setError(`Serían ${total} actividades y el tope por vez es ${TOPE_ACTIVIDADES}. Desmarca etapas y prográmalas por partes.`);
      return;
    }
    setError(null);
    // Lo que se manda, para poder volver a abrirlo igual si algún día falla.
    const enviadas = { proyectoId: p.id, filas, porSitio: Boolean(porSitio && sitios) };
    const ok = await mutar(async () => {
      const r = await programarActividades(token, p.id, {
        porSitio: Boolean(porSitio && sitios),
        etapas: incluidas.map((f) => ({
          hitoId: f.hitoId,
          inicio: f.inicio,
          fin: f.fin,
          responsableId: Number(f.responsableId),
          ...(f.apoyoIds.length ? { apoyoIds: f.apoyoIds } : {}),
        })),
      });
      setResultado({ creadas: r.creadas, omitidas: r.omitidas, fallidas: r.fallidas ?? [], apoyosFallidos: r.apoyosFallidos ?? [] });
      setReintento(r.fallidas?.length ? enviadas : null);
      return r.proyecto;
    }, "Actividades programadas.");
    if (ok) setAbierto(false);
  }

  const nombreDe = (id: number) => personas.find((x) => x.id === id)?.nombre ?? `Persona ${id}`;
  const etapaDe = (hitoId: number) => p.milestones.find((h) => h.id === hitoId)?.name ?? "Etapa";
  // Lo que no se creó por dos razones distintas: ya existía (trae la actividad) o el día ya pasó (no la trae).
  const yaProgramadas = resultado?.omitidas.filter((o) => o.activityId != null) ?? [];
  const yaPasaron = resultado?.omitidas.filter((o) => o.activityId == null) ?? [];

  return (
    <RecordSection
      title="Programar actividades del proyecto"
      subtitle="Cada etapa se parte en una actividad por día de trabajo (lunes a viernes), con su responsable. Cada etapa empieza al día siguiente de que termina la anterior."
      end={
        !abierto ? (
          <Button variant="tonal" iconStart={<EventRepeatOutlinedIcon />} disabled={ocupado || cerrado || sinEtapas} onClick={() => void abrir()}>
            Programar actividades
          </Button>
        ) : null
      }
    >
      <div className={styles.pila}>
        {sinEtapas ? (
          <p className={styles.vacio}>Primero agrega las etapas en la pestaña Cronograma.</p>
        ) : cerrado ? (
          <p className={styles.vacio}>El proyecto está {p.status === "CANCELLED" ? "cancelado" : "terminado"}: no se programan actividades.</p>
        ) : null}

        {resultado && !abierto ? (
          <Alert tone={resultado.fallidas?.length || resultado.apoyosFallidos?.length ? "warning" : "success"} role="status">
            {resultado.creadas.length
              ? `Se crearon ${resultado.creadas.length} actividad${resultado.creadas.length === 1 ? "" : "es"} de un día${
                  resultado.creadas.length <= 12
                    ? `: ${resultado.creadas.map((c) => `${c.anNumber} (${etapaDe(c.hitoId)}${c.sitio ? ` · Sucursal ${c.sitio}` : ""})`).join(", ")}`
                    : `, de ${resultado.creadas[0].anNumber} a ${resultado.creadas[resultado.creadas.length - 1].anNumber}`
                }.`
              : "No se creó ninguna actividad nueva."}
            {yaProgramadas.length
              ? ` Omitidas por estar ya programadas: ${[...new Set(yaProgramadas.map((o) => etapaDe(o.hitoId)))].join(", ")}.`
              : ""}
            {yaPasaron.length
              ? ` No se crearon los días que ya pasaron: ${yaPasaron
                  .slice(0, 3)
                  .map((o) => `${etapaDe(o.hitoId)}${o.sitio ? ` · Sucursal ${o.sitio}` : ""} (${o.motivo})`)
                  .join("; ")}${yaPasaron.length > 3 ? "…" : ""}.`
              : ""}
            {resultado.apoyosFallidos?.length
              ? ` La actividad sí se creó, pero no se pudo sumar al apoyo en ${resultado.apoyosFallidos.length} caso${resultado.apoyosFallidos.length === 1 ? "" : "s"}: ${resultado.apoyosFallidos
                  .slice(0, 3)
                  .map((a) => `${resultado.creadas.find((c) => c.id === a.activityId)?.anNumber ?? `#${a.activityId}`} · ${nombreDe(a.userId)} (${a.motivo})`)
                  .join("; ")}${resultado.apoyosFallidos.length > 3 ? "…" : ""}. Súmalo desde la actividad.`
              : ""}
            {resultado.fallidas?.length
              ? ` No se pudieron crear ${resultado.fallidas.length}: ${resultado.fallidas
                  .slice(0, 3)
                  .map((f) => `${etapaDe(f.hitoId)} del ${f.dia} (${f.motivo})`)
                  .join("; ")}${resultado.fallidas.length > 3 ? "…" : ""}. Para completarlas, vuelve a abrir «Programar actividades»: las etapas quedan como las mandaste (si recargas la página, pon las mismas fechas, responsable y apoyo de esa etapa, y vuelve a marcar «por sitio» si lo usaste). Los días ya creados no se duplican.`
              : ""}
          </Alert>
        ) : null}

        {abierto ? (
          cargando ? (
            <p className={styles.ayuda} aria-busy="true">
              Preparando la propuesta…
            </p>
          ) : (
            <div className={styles.edicion}>
              <ol className={styles.lista} aria-label="Etapas a programar">
                {filas.map((f, i) => {
                  const revision = revisiones[i];
                  const idBase = `prog-${f.hitoId}`;
                  const nDias = diasDeTrabajo(f.inicio, f.fin, hoy);
                  const nPasados = diasPasados(f.inicio, f.fin, hoy);
                  return (
                    <li key={f.hitoId} className={`${styles.fila} ${styles.filaEdicion} ${f.incluir ? "" : styles.filaApagada}`}>
                      <div className={styles.edicion}>
                        <Checkbox
                          checked={f.incluir}
                          onChange={(e) => cambiar(i, { incluir: e.target.checked })}
                          label={
                            <strong>
                              {i + 1}. {f.nombre}
                            </strong>
                          }
                          description={ESTADO_HITO_LABEL[f.estado] ?? f.estado}
                        />
                        {f.programadas.length ? (
                          <span className={styles.meta}>
                            Ya programada:{" "}
                            {f.programadas
                              .map((a) => `${a.anNumber}${a.sitio ? ` (sucursal ${a.sitio})` : ""}${a.periodo ? ` · ${a.periodo.etiqueta}` : ""}`)
                              .join(" · ")}
                          </span>
                        ) : null}
                        {f.incluir ? (
                          <>
                            <div className={styles.campos} data-cols="3">
                              <Field label="Del">
                                <DateInput id={`${idBase}-del`} value={aInputFecha(f.inicio)} onChange={(e) => cambiar(i, { inicio: e.target.value }, true)} />
                              </Field>
                              <Field label="Al">
                                <DateInput
                                  id={`${idBase}-al`}
                                  min={f.inicio || undefined}
                                  value={aInputFecha(f.fin)}
                                  onChange={(e) => cambiar(i, { fin: e.target.value }, true)}
                                />
                              </Field>
                              <Field label="La lleva">
                                <PersonaSelect
                                  id={`${idBase}-resp`}
                                  value={f.responsableId}
                                  onChange={(v) =>
                                    cambiar(i, {
                                      responsableId: v,
                                      apoyoIds: f.apoyoIds.filter((x) => String(x) !== v),
                                    })
                                  }
                                  personas={personas}
                                  vacio="Elige a alguien…"
                                />
                              </Field>
                            </div>
                            <div className={styles.chips} aria-label={`Apoyo en ${f.nombre}`}>
                              {f.apoyoIds.map((id) => (
                                <FilterChip
                                  key={id}
                                  onRemove={() => cambiar(i, { apoyoIds: f.apoyoIds.filter((x) => x !== id) })}
                                  removeLabel={`Quitar a ${nombreDe(id)} del apoyo`}
                                >
                                  {nombreDe(id)}
                                </FilterChip>
                              ))}
                              <PersonaSelect
                                value=""
                                onChange={(v) => {
                                  const id = Number(v);
                                  if (id && !f.apoyoIds.includes(id)) cambiar(i, { apoyoIds: [...f.apoyoIds, id] });
                                }}
                                personas={personas}
                                excluir={[Number(f.responsableId) || 0, ...f.apoyoIds]}
                                vacio="+ Sumar apoyo…"
                                aria-label={`Sumar apoyo en ${f.nombre}`}
                                controlSize="sm"
                                className={styles.selectCompacto}
                              />
                            </div>
                            <span className={styles.meta}>
                              {resumenDelRango({ inicio: f.inicio, fin: f.fin }) ?? ""}
                              {nDias > 0
                                ? ` · se ${nDias === 1 ? "crea 1 actividad" : `crean ${nDias} actividades`} de un día${porSitio && sitios ? " por sitio" : ""}`
                                : ""}
                              {nPasados > 0
                                ? nDias > 0
                                  ? ` · ${nPasados === 1 ? "1 día ya pasó y no se crea" : `${nPasados} días ya pasaron y no se crean`}`
                                  : " · todos sus días ya pasaron: mueve las fechas"
                                : ""}
                            </span>
                            {revision?.error && intentado ? (
                              <Alert tone="danger" role="alert" dense>
                                {revision.error}
                              </Alert>
                            ) : null}
                            {revision?.avisos.length ? (
                              <Alert tone="warning" dense>
                                {revision.avisos.join(" ")}
                              </Alert>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>

              {sitios ? (
                <Checkbox
                  checked={porSitio}
                  onChange={(e) => setPorSitio(e.target.checked)}
                  label={`Una actividad por sitio en cada etapa (${sitios} sitio${sitios === 1 ? "" : "s"})`}
                />
              ) : null}

              {error ? (
                <Alert tone="danger" role="alert" dense>
                  {error}
                </Alert>
              ) : null}
              <div className={styles.botonera}>
                <Button
                  variant="tertiary"
                  disabled={ocupado}
                  onClick={() => {
                    setAbierto(false);
                    // Cancelar es dejarlo: la próxima vez vuelve la propuesta, no lo que quedó a medias.
                    setReintento(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button variant="tonal" loading={ocupado} disabled={total === 0} onClick={() => void confirmar()}>
                  {total === 1 ? "Crear 1 actividad" : `Crear ${total} actividades`}
                </Button>
              </div>
            </div>
          )
        ) : null}
      </div>
    </RecordSection>
  );
}
