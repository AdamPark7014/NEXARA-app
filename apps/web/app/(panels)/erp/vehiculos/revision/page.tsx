"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Modal from "@/components/ui/Modal";
import DataTable, { Tag, type Column } from "@/components/ui/DataTable";
import PersonaEnLinea from "@/components/ui/PersonaEnLinea";
import { Alert, Field, LinkButton, ModulePage, Segmented, SkeletonRows } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { pesos } from "@/lib/costos";
import { MIS_VEHICULOS_PATH, puedeRevisarVehiculos } from "@/lib/recursos-core";
import { urlFoto } from "@/lib/vehiculos-api";
import { momentoDe } from "@/lib/vehiculos-prestamos";
import {
  ETIQUETA_SEVERIDAD,
  MOTIVOS_DESCARTE,
  QUIEN_PAGA,
  TIPOS_INCIDENCIA,
  actualizarIncidencia,
  listarDanos,
  listarIncidencias,
  revisarCobro,
  revisarDano,
  type HallazgoDano,
  type IncidenciaVehiculo,
  type MotivoDescarte,
  type QuienPaga,
} from "@/lib/vehiculos-captura";
import { ESTATUS_INCIDENCIA_LEGIBLE, aMontoOpcional, siguienteEstatus, tonoSeveridad } from "@/lib/vehiculos-revision";
import s from "./revision.module.css";

type Decision =
  | { tipo: "confirmar"; hallazgo: HallazgoDano; costo: string; quienPaga: QuienPaga; nota: string }
  | { tipo: "descartar"; hallazgo: HallazgoDano; motivo: MotivoDescarte | ""; nota: string };

/** Lo que se corrige de una incidencia: cuánto costó y quién lo paga. */
type Edicion = { incidencia: IncidenciaVehiculo; estimado: string; real: string; quienPaga: QuienPaga };

const aTexto = (n: number | null) => (n == null ? "" : String(n));

const fechaCorta = (iso: string | null | undefined) => (iso ? momentoDe(iso) : "—");

const etiquetaTipo = (t: string) => TIPOS_INCIDENCIA.find((x) => x.valor === t)?.etiqueta ?? t;
const etiquetaPaga = (q: string) => QUIEN_PAGA.find((x) => x.valor === q)?.etiqueta.replace(/ \(.*\)$/, "") ?? q;

function QuienPagaCampo({ valor, onChange }: { valor: QuienPaga; onChange: (v: QuienPaga) => void }) {
  return (
    <Field label="Quién paga" hint={valor === "RESPONSABLE" ? "Dirección aprueba el cobro antes de hacerlo." : undefined}>
      <div>
        <Segmented ariaLabel="Quién paga" value={valor} onChange={onChange} items={QUIEN_PAGA.map((q) => ({ id: q.valor, label: etiquetaPaga(q.valor) }))} />
      </div>
    </Field>
  );
}

/**
 * Revisión de vehículos (`/erp/vehiculos/revision`): la bandeja de la gestora de vehículos y de dirección. Arriba, los
 * daños que propuso la IA al comparar la salida con el regreso (confirmar abre una incidencia con
 * responsable y costo; descartar enseña a la IA). Abajo, las incidencias abiertas. Cobrar al
 * responsable lo aprueba dirección: la API lo cuida y aquí solo se ofrece a quien puede.
 */
export default function RevisionVehiculosPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const permitido = puedeRevisarVehiculos(user);
  const esDireccion = Boolean(user?.isSuperAdmin);
  /** El aviso de un daño abre con `?uso=<préstamo>`; el de una incidencia, con `?vista=incidencias`. */
  const [uso, setUso] = useState<number | null>(null);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [danos, setDanos] = useState<HallazgoDano[]>([]);
  const [incidencias, setIncidencias] = useState<IncidenciaVehiculo[]>([]);
  const [verCerradas, setVerCerradas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ocupada, setOcupada] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    if (!token || !permitido) return;
    setCargando(true);
    setError(null);
    try {
      const [d, i] = await Promise.all([listarDanos(token, { estatus: "PROPUESTO" }), listarIncidencias(token)]);
      setDanos(d);
      setIncidencias(i);
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar la revisión de vehículos."));
    } finally {
      setCargando(false);
    }
  }, [token, permitido]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const listo = !cargando;
  useEffect(() => {
    if (!listo) return;
    const q = new URLSearchParams(window.location.search);
    const id = Number(q.get("uso")) || null;
    setUso(id);
    const destino = q.get("vista") === "incidencias" ? document.getElementById("incidencias") : id ? document.querySelector(`[data-uso="${id}"]`) : null;
    destino?.scrollIntoView?.({ block: "start" });
  }, [listo]);

  const visibles = useMemo(() => incidencias.filter((i) => verCerradas || i.estatus !== "CERRADA"), [incidencias, verCerradas]);
  const cobrosPendientes = incidencias.filter((i) => i.cobroEstatus === "PENDIENTE").length;

  async function enviarDecision() {
    if (!decision || enviando) return;
    if (decision.tipo === "descartar" && !decision.motivo) {
      toast.warning("Elige por qué se descarta");
      return;
    }
    setEnviando(true);
    try {
      if (decision.tipo === "confirmar") {
        await revisarDano(token, decision.hallazgo.id, {
          accion: "confirmar",
          costoEstimado: aMontoOpcional(decision.costo),
          quienPaga: decision.quienPaga,
          nota: decision.nota.trim() || undefined,
        });
        toast.success("Daño confirmado: se abrió la incidencia");
      } else {
        await revisarDano(token, decision.hallazgo.id, {
          accion: "descartar",
          motivo: decision.motivo as MotivoDescarte,
          nota: decision.nota.trim() || undefined,
        });
        toast.success("Descartado. La IA lo toma en cuenta la próxima vez");
      }
      setDecision(null);
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar la revisión."));
    } finally {
      setEnviando(false);
    }
  }

  const abrir = (i: IncidenciaVehiculo) => setEdicion({ incidencia: i, estimado: aTexto(i.costoEstimado), real: aTexto(i.costoReal), quienPaga: i.quienPaga });

  /** Guarda costo y quién paga; con `estatus`, además la mueve. */
  async function guardarEdicion(estatus?: IncidenciaVehiculo["estatus"]) {
    if (!edicion || enviando) return;
    setEnviando(true);
    try {
      await actualizarIncidencia(token, edicion.incidencia.id, {
        costoEstimado: aMontoOpcional(edicion.estimado),
        costoReal: aMontoOpcional(edicion.real),
        // Mandarlo igual volvería a pedir la firma del cobro.
        ...(edicion.quienPaga !== edicion.incidencia.quienPaga ? { quienPaga: edicion.quienPaga } : {}),
        ...(estatus ? { estatus } : {}),
      });
      toast.success(estatus ? `Incidencia ${ESTATUS_INCIDENCIA_LEGIBLE[estatus].toLowerCase()}` : "Guardado");
      setEdicion(null);
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar la incidencia."));
    } finally {
      setEnviando(false);
    }
  }

  async function avanzar(i: IncidenciaVehiculo) {
    const sig = siguienteEstatus(i.estatus);
    if (!sig || ocupada) return;
    setOcupada(i.id);
    try {
      await actualizarIncidencia(token, i.id, { estatus: sig });
      toast.success(`Incidencia ${ESTATUS_INCIDENCIA_LEGIBLE[sig].toLowerCase()}`);
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo actualizar la incidencia."));
    } finally {
      setOcupada(null);
    }
  }

  async function decidirCobro(i: IncidenciaVehiculo, d: "APROBADO" | "RECHAZADO") {
    if (ocupada) return;
    setOcupada(i.id);
    try {
      await revisarCobro(token, i.id, d);
      toast.success(d === "APROBADO" ? "Cobro al responsable aprobado" : "Cobro rechazado: lo absorbe la empresa");
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo decidir el cobro."));
    } finally {
      setOcupada(null);
    }
  }

  const columnas: Column<IncidenciaVehiculo>[] = [
    {
      key: "vehiculo",
      label: "Unidad",
      render: (i) => (
        <span className={s.unidad}>
          <strong className={s.sinCorte}>{i.vehiculo?.nombre ?? "Sin unidad"}</strong>
          {i.vehiculo?.placas ? <span className={`${s.tenue} ${s.sinCorte}`}>{i.vehiculo.placas}</span> : null}
        </span>
      ),
    },
    {
      key: "tipo",
      label: "Qué pasó",
      render: (i) => (
        <span className={`${s.unidad} ${s.quePaso}`}>
          <span>{etiquetaTipo(i.tipo)}</span>
          <span className={s.tenue}>{i.descripcion}</span>
          {i.control?.actividad || i.fotos?.length ? (
            <span className={s.tenue}>
              {i.fotos?.length ? (i.fotos.length === 1 ? "1 foto" : `${i.fotos.length} fotos`) : null}
              {i.control?.actividad && i.fotos?.length ? " · " : null}
              {i.control?.actividad ? (
                <Link href={`/erp/actividades/${i.control.actividad.id}`} onClick={(e) => e.stopPropagation()}>
                  {i.control.actividad.anNumber}
                </Link>
              ) : null}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "responsable",
      label: "Lo traía",
      render: (i) => {
        const quien = i.responsable ?? i.loTraia;
        return quien ? (
          <span className={s.quien}>
            <Persona nombre={quien.nombre} avatarUrl={quien.avatarUrl} tam={28} />
            <span>{quien.nombre}</span>
          </span>
        ) : (
          "—"
        );
      },
    },
    {
      key: "costo",
      label: "Costo",
      render: (i) => (
        <span className={s.unidad}>
          <span className={s.sinCorte}>{(i.costoReal ?? i.costoEstimado) != null ? pesos(Number(i.costoReal ?? i.costoEstimado)) : "Sin costo"}</span>
          <span className={`${s.tenue} ${s.sinCorte}`}>Paga: {etiquetaPaga(i.quienPaga).toLowerCase()}</span>
          {i.cobroEstatus === "PENDIENTE" ? <Tag variant="warning">Cobro por aprobar</Tag> : null}
          {i.cobroEstatus === "APROBADO" ? <Tag variant="positive">Cobro aprobado</Tag> : null}
        </span>
      ),
    },
    {
      key: "estatus",
      label: "Estatus",
      render: (i) => (
        <Tag variant={i.estatus === "CERRADA" ? "neutral" : i.estatus === "EN_REPARACION" ? "accent" : "warning"}>{ESTATUS_INCIDENCIA_LEGIBLE[i.estatus]}</Tag>
      ),
    },
  ];

  if (!permitido) {
    return (
      <ModulePage title="Revisión" card={false}>
        <EmptyState
          title="Solo quien revisa vehículos"
          description="Esta bandeja es de la gestora de vehículos y de dirección."
          action={
            <Link href={MIS_VEHICULOS_PATH} style={{ textDecoration: "none" }}>
              <Button size="sm" variant="secondary">
                Ir a mis vehículos
              </Button>
            </Link>
          }
        />
      </ModulePage>
    );
  }

  return (
    <ModulePage
      title="Revisión"
      area="Vehículos"
      card={false}
      meta={
        danos.length || cobrosPendientes ? (
          <>
            {danos.length ? <Tag variant="warning">{danos.length === 1 ? "1 daño por revisar" : `${danos.length} daños por revisar`}</Tag> : null}
            {cobrosPendientes ? <Tag variant="warning">{cobrosPendientes === 1 ? "1 cobro por aprobar" : `${cobrosPendientes} cobros por aprobar`}</Tag> : null}
          </>
        ) : undefined
      }
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      <div className={s.wrap}>
        <Section title="Daños por revisar" subtitle="Compara la foto de salida con la de regreso. Confirmar abre una incidencia; descartar le enseña a la IA.">
          {cargando && !danos.length ? (
            <SkeletonRows rows={3} />
          ) : danos.length === 0 ? (
            <p className={s.nada}>Nada por revisar. Cuando la IA vea algo nuevo al regreso de una unidad, aparece aquí.</p>
          ) : (
            <ul className={s.danos}>
              {danos.map((h) => (
                <li key={h.id} className={s.dano} data-uso={h.controlId} data-resaltada={uso === h.controlId ? "" : undefined}>
                  <div className={s.danoCabeza}>
                    <strong className={s.unidad}>{h.control.vehiculo?.nombre ?? h.control.nombreVehiculo ?? "Unidad"}</strong>
                    <Tag variant={tonoSeveridad(h.severidad)}>{ETIQUETA_SEVERIDAD[h.severidad]}</Tag>
                  </div>
                  <p className={s.meta}>
                    {[h.control.vehiculo?.placas ?? h.control.placasVehiculo, fechaCorta(h.control.fechaFin ?? h.createdAt)].filter(Boolean).join(" · ")}
                    <br />
                    Responde:{" "}
                    {(() => {
                      const quien = h.control.encargado ?? h.control.solicitante;
                      return quien ? <PersonaEnLinea personaId={quien.id} nombre={quien.nombre} avatarUrl={quien.avatarUrl} /> : "—";
                    })()}
                  </p>
                  <div className={s.fotos}>
                    <figure className={s.foto}>
                      {h.fotoSalidaUrl ? (
                        <img src={urlFoto(h.fotoSalidaUrl)} alt={`${h.etiquetaZona} al salir`} loading="lazy" />
                      ) : (
                        <div className={s.sinFoto}>Sin foto</div>
                      )}
                      <figcaption>Salida</figcaption>
                    </figure>
                    <figure className={s.foto}>
                      {h.fotoDevolucionUrl ? (
                        <img src={urlFoto(h.fotoDevolucionUrl)} alt={`${h.etiquetaZona} al regresar`} loading="lazy" />
                      ) : (
                        <div className={s.sinFoto}>Sin foto</div>
                      )}
                      <figcaption>Regreso</figcaption>
                    </figure>
                  </div>
                  <p className={s.descripcion}>
                    <strong>{h.etiquetaZona}:</strong> {h.descripcion}
                    <span className={s.tenue}> · Confianza {Math.round(h.confianza * 100)} %</span>
                  </p>
                  {h.control.actividad && (
                    <p className={s.tenue}>
                      Actividad <Link href={`/erp/actividades/${h.control.actividad.id}`}>{h.control.actividad.anNumber}</Link> · {h.control.actividad.titulo}
                    </p>
                  )}
                  <div className={s.acciones}>
                    <Button variant="secondary" onClick={() => setDecision({ tipo: "descartar", hallazgo: h, motivo: "", nota: "" })}>
                      Descartar
                    </Button>
                    <Button variant="primary" onClick={() => setDecision({ tipo: "confirmar", hallazgo: h, costo: "", quienPaga: "EMPRESA", nota: "" })}>
                      Confirmar daño
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <div id="incidencias">
          <Section
            title="Incidencias"
            subtitle="Lo que reportaron, daños confirmados, multas y retrasos. Toca una para ver sus fotos y ponerle costo."
            actions={
              <Button variant="ghost" onClick={() => setVerCerradas((v) => !v)}>
                {verCerradas ? "Ocultar cerradas" : "Ver cerradas"}
              </Button>
            }
          >
            <DataTable
              columns={columnas}
              rows={visibles}
              rowKey={(i) => i.id}
              loading={cargando && !incidencias.length}
              ariaLabel="Incidencias de vehículos"
              emptyTitle="Sin incidencias abiertas"
              emptyDescription="Aquí aparecen al confirmar un daño o cuando alguien reporta un golpe, una falla o una multa."
              onRowClick={abrir}
              rowActionsAlwaysVisible
              rowActionsLabel="Acciones"
              rowActions={(i) => (
                <span className={s.accionesFila}>
                  {esDireccion && i.cobroEstatus === "PENDIENTE" && (
                    <>
                      <Button size="sm" variant="ghost" disabled={ocupada === i.id} onClick={() => void decidirCobro(i, "RECHAZADO")}>
                        No cobrar
                      </Button>
                      <Button size="sm" variant="secondary" disabled={ocupada === i.id} onClick={() => void decidirCobro(i, "APROBADO")}>
                        Aprobar cobro
                      </Button>
                    </>
                  )}
                  {siguienteEstatus(i.estatus) && (
                    <Button size="sm" variant="secondary" disabled={ocupada === i.id} onClick={() => void avanzar(i)}>
                      {i.estatus === "ABIERTA" ? "A reparación" : "Cerrar"}
                    </Button>
                  )}
                </span>
              )}
            />
          </Section>
        </div>
      </div>

      <Modal
        open={Boolean(edicion)}
        onClose={() => (enviando ? undefined : setEdicion(null))}
        title={edicion ? `${etiquetaTipo(edicion.incidencia.tipo)} · ${edicion.incidencia.vehiculo?.nombre ?? "Sin unidad"}` : undefined}
        description={
          edicion
            ? [
                fechaCorta(edicion.incidencia.createdAt),
                (edicion.incidencia.responsable ?? edicion.incidencia.loTraia) &&
                  `lo traía ${(edicion.incidencia.responsable ?? edicion.incidencia.loTraia)?.nombre}`,
                edicion.incidencia.reporto && `reportó ${edicion.incidencia.reporto}`,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        size="md"
        footer={
          edicion && edicion.incidencia.estatus !== "CERRADA" ? (
            <>
              <Button variant="secondary" onClick={() => void guardarEdicion()} disabled={enviando}>
                Guardar
              </Button>
              <Button variant="primary" onClick={() => void guardarEdicion(siguienteEstatus(edicion.incidencia.estatus)!)} disabled={enviando}>
                {edicion.incidencia.estatus === "ABIERTA" ? "Mandar a reparación" : "Cerrar incidencia"}
              </Button>
            </>
          ) : null
        }
      >
        {edicion ? (
          <div className={s.form}>
            <p className={s.descripcion}>{edicion.incidencia.descripcion}</p>
            {edicion.incidencia.fotos?.length ? (
              <div className={s.fotosReporte}>
                {edicion.incidencia.fotos.map((f, n) => (
                  <a key={f} href={urlFoto(f)} target="_blank" rel="noopener noreferrer" aria-label={`Abrir la foto ${n + 1}`}>
                    <img src={urlFoto(f)} alt={`Foto ${n + 1} del reporte`} loading="lazy" />
                  </a>
                ))}
              </div>
            ) : null}
            {edicion.incidencia.estatus === "CERRADA" ? (
              <p className={s.tenue}>
                {edicion.real ? `Costó ${pesos(Number(edicion.real))}` : "Se cerró sin costo registrado"}. Paga: {etiquetaPaga(edicion.quienPaga)}.
              </p>
            ) : (
              <>
                <div className={s.costos}>
                  <label className={s.campo}>
                    <span>Costo estimado</span>
                    <input
                      inputMode="decimal"
                      value={edicion.estimado}
                      onChange={(e) => setEdicion({ ...edicion, estimado: e.target.value })}
                      placeholder="0.00"
                    />
                  </label>
                  <label className={s.campo}>
                    <span>Costo real</span>
                    <input inputMode="decimal" value={edicion.real} onChange={(e) => setEdicion({ ...edicion, real: e.target.value })} placeholder="0.00" />
                  </label>
                </div>
                <QuienPagaCampo valor={edicion.quienPaga} onChange={(quienPaga) => setEdicion({ ...edicion, quienPaga })} />
              </>
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(decision)}
        onClose={() => (enviando ? undefined : setDecision(null))}
        title={decision?.tipo === "confirmar" ? "Confirmar daño" : "Descartar lo que vio la IA"}
        description={decision ? `${decision.hallazgo.etiquetaZona}: ${decision.hallazgo.descripcion}` : undefined}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDecision(null)} disabled={enviando}>
              Cancelar
            </Button>
            <Button variant={decision?.tipo === "confirmar" ? "primary" : "secondary"} onClick={() => void enviarDecision()} disabled={enviando}>
              {enviando ? "Guardando…" : decision?.tipo === "confirmar" ? "Confirmar y abrir incidencia" : "Descartar"}
            </Button>
          </>
        }
      >
        {decision?.tipo === "confirmar" && (
          <div className={s.form}>
            <p className={s.tenue}>
              Responsable:{" "}
              <strong>{decision.hallazgo.control.encargado?.nombre ?? decision.hallazgo.control.solicitante?.nombre ?? "quien llevó la unidad"}</strong>
            </p>
            <label className={s.campo}>
              <span>Costo estimado (MXN, opcional)</span>
              <input inputMode="decimal" value={decision.costo} onChange={(e) => setDecision({ ...decision, costo: e.target.value })} placeholder="0.00" />
            </label>
            <QuienPagaCampo valor={decision.quienPaga} onChange={(quienPaga) => setDecision({ ...decision, quienPaga })} />
            <label className={s.campo}>
              <span>Nota (opcional)</span>
              <textarea rows={2} maxLength={500} value={decision.nota} onChange={(e) => setDecision({ ...decision, nota: e.target.value })} />
            </label>
          </div>
        )}
        {decision?.tipo === "descartar" && (
          <div className={s.form}>
            <fieldset className={s.campo}>
              <legend>¿Por qué no es un daño nuevo?</legend>
              <div className={s.opciones}>
                {MOTIVOS_DESCARTE.map((m) => (
                  <label key={m.valor} className={s.opcion}>
                    <input type="radio" name="motivo" checked={decision.motivo === m.valor} onChange={() => setDecision({ ...decision, motivo: m.valor })} />
                    {m.etiqueta}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className={s.campo}>
              <span>Nota (opcional)</span>
              <textarea rows={2} maxLength={500} value={decision.nota} onChange={(e) => setDecision({ ...decision, nota: e.target.value })} />
            </label>
          </div>
        )}
      </Modal>
    </ModulePage>
  );
}
