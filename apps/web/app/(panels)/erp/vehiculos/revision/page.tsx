"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import InlineAlert from "@/components/ui/InlineAlert";
import Modal from "@/components/ui/Modal";
import ContextRail from "@/components/ui/ContextRail";
import DataTable, { Tag, PersonCell, type Column } from "@/components/ui/DataTable";
import PersonaEnLinea from "@/components/ui/PersonaEnLinea";
import { SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { sinActividades } from "@/lib/platform-accounts";
import { formatApiError } from "@/lib/erp-api";
import { pesos } from "@/lib/costos";
import {
  MIS_VEHICULOS_PATH,
  VEHICULOS_GPS_PATH,
  VEHICULOS_PATH,
  VEHICULOS_REVISION_PATH,
  puedeRevisarVehiculos,
  puedeVerGpsDireccion,
} from "@/lib/recursos-core";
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
import {
  ESTATUS_INCIDENCIA_LEGIBLE,
  aMontoOpcional,
  siguienteEstatus,
  tonoSeveridad,
} from "@/lib/vehiculos-revision";
import s from "./revision.module.css";

type Decision =
  | { tipo: "confirmar"; hallazgo: HallazgoDano; costo: string; quienPaga: QuienPaga; nota: string }
  | { tipo: "descartar"; hallazgo: HallazgoDano; motivo: MotivoDescarte | ""; nota: string };

const fechaCorta = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Mexico_City" }).format(new Date(iso))
    : "—";

const etiquetaTipo = (t: string) => TIPOS_INCIDENCIA.find((x) => x.valor === t)?.etiqueta ?? t;
const etiquetaPaga = (q: string) => QUIEN_PAGA.find((x) => x.valor === q)?.etiqueta.replace(/ \(.*\)$/, "") ?? q;

/**
 * Revisión de vehículos (`/erp/vehiculos/revision`): la bandeja de Liz y de dirección. Arriba, los
 * daños que propuso la IA al comparar la salida con el regreso (confirmar abre una incidencia con
 * responsable y costo; descartar enseña a la IA). Abajo, las incidencias abiertas. Cobrar al
 * responsable lo aprueba dirección: la API lo cuida y aquí solo se ofrece a quien puede.
 */
export default function RevisionVehiculosPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const permitido = puedeRevisarVehiculos(user);
  const esDireccion = Boolean(user?.isSuperAdmin);
  const verGps = puedeVerGpsDireccion(user);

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

  const visibles = useMemo(
    () => incidencias.filter((i) => verCerradas || i.estatus !== "CERRADA"),
    [incidencias, verCerradas],
  );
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
          <strong>{i.vehiculo?.nombre ?? "Sin unidad"}</strong>
          {i.vehiculo?.placas ? <span className={s.tenue}>{i.vehiculo.placas}</span> : null}
        </span>
      ),
    },
    {
      key: "tipo",
      label: "Qué pasó",
      render: (i) => (
        <span className={s.unidad}>
          <span>{etiquetaTipo(i.tipo)}</span>
          <span className={s.tenue}>{i.descripcion}</span>
        </span>
      ),
    },
    { key: "responsable", label: "Responsable", render: (i) => (i.responsable ? <PersonCell name={i.responsable.nombre} avatarUrl={i.responsable.avatarUrl} /> : "—") },
    {
      key: "actividad",
      label: "Actividad",
      render: (i) =>
        i.control?.actividad ? (
          <Link href={`/erp/actividades/${i.control.actividad.id}`} className={s.sinCorte}>
            {i.control.actividad.anNumber}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      key: "costo",
      label: "Costo",
      numeric: true,
      render: (i) => (i.costoReal ?? i.costoEstimado) != null ? pesos(Number(i.costoReal ?? i.costoEstimado)) : "—",
    },
    {
      key: "paga",
      label: "Paga",
      render: (i) => (
        <span className={s.unidad}>
          <span className={s.sinCorte}>{etiquetaPaga(i.quienPaga)}</span>
          {i.cobroEstatus === "PENDIENTE" ? <Tag variant="warning">Cobro por aprobar</Tag> : null}
          {i.cobroEstatus === "APROBADO" ? <Tag variant="positive">Cobro aprobado</Tag> : null}
        </span>
      ),
    },
    {
      key: "estatus",
      label: "Estatus",
      render: (i) => (
        <Tag variant={i.estatus === "CERRADA" ? "neutral" : i.estatus === "EN_REPARACION" ? "accent" : "warning"}>
          {ESTATUS_INCIDENCIA_LEGIBLE[i.estatus]}
        </Tag>
      ),
    },
  ];

  if (!permitido) {
    return (
      <>
        <PageHeader eyebrow="Core · Vehículos" title="Revisión" density="ops" />
        <EmptyState
          icon="🔒"
          title="Solo quien revisa vehículos"
          description="Esta bandeja es de la gestora de vehículos y de dirección."
          action={
            <Link href={MIS_VEHICULOS_PATH} style={{ textDecoration: "none" }}>
              <Button size="sm" variant="secondary">Ir a mis vehículos</Button>
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Core · Vehículos"
        title="Revisión"
        subtitle="Daños que vio la IA al regreso de cada unidad e incidencias abiertas."
        density="ops"
        meta={
          <>
            <Tag variant={danos.length ? "warning" : "positive"}>
              {danos.length === 1 ? "1 daño por revisar" : `${danos.length} daños por revisar`}
            </Tag>
            {cobrosPendientes > 0 && <Tag variant="warning">{cobrosPendientes} cobro{cobrosPendientes === 1 ? "" : "s"} por aprobar</Tag>}
          </>
        }
        actions={
          <Button variant="ghost" onClick={() => void cargar()} disabled={cargando}>
            {cargando ? "Actualizando…" : "Actualizar"}
          </Button>
        }
      />
      <div className={s.wrap}>
        <ContextRail
          ariaLabel="Vehículos"
          items={[
            { id: "flotilla", label: "Flotilla", href: VEHICULOS_PATH },
            ...(sinActividades(user) ? [] : [{ id: "mios", label: "Mis vehículos", href: MIS_VEHICULOS_PATH }]),
            { id: "revision", label: "Revisión", href: VEHICULOS_REVISION_PATH, active: true },
            ...(verGps ? [{ id: "gps", label: "GPS", href: VEHICULOS_GPS_PATH }] : []),
          ]}
        />

        {error && (
          <InlineAlert
            variant="warning"
            message={error}
            action={
              <Button size="sm" variant="ghost" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          />
        )}

        <Section title="Daños por revisar" subtitle="Compara la foto de salida con la de regreso. Confirmar abre una incidencia; descartar le enseña a la IA.">
          {cargando && !danos.length ? (
            <SkeletonRows rows={3} />
          ) : danos.length === 0 ? (
            <EmptyState icon="✅" title="Nada por revisar" description="Cuando la IA vea algo nuevo al regreso de una unidad, aparece aquí." />
          ) : (
            <ul className={s.danos}>
              {danos.map((h) => (
                <li key={h.id} className={s.dano}>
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
                      return quien ? <PersonaEnLinea nombre={quien.nombre} avatarUrl={quien.avatarUrl} /> : "—";
                    })()}
                  </p>
                  <div className={s.fotos}>
                    <figure className={s.foto}>
                      {h.fotoSalidaUrl ? <img src={h.fotoSalidaUrl} alt={`${h.etiquetaZona} al salir`} loading="lazy" /> : <div className={s.sinFoto}>Sin foto</div>}
                      <figcaption>Salida</figcaption>
                    </figure>
                    <figure className={s.foto}>
                      {h.fotoDevolucionUrl ? <img src={h.fotoDevolucionUrl} alt={`${h.etiquetaZona} al regresar`} loading="lazy" /> : <div className={s.sinFoto}>Sin foto</div>}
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

        <Section
          title="Incidencias"
          subtitle="Daños confirmados, multas, fallas y retrasos de cada unidad."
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
            emptyDescription="Aquí aparecen al confirmar un daño o registrar una multa, falla o retraso."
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
              Responsable: <strong>{decision.hallazgo.control.encargado?.nombre ?? decision.hallazgo.control.solicitante?.nombre ?? "quien llevó la unidad"}</strong>
            </p>
            <label className={s.campo}>
              <span>Costo estimado (MXN, opcional)</span>
              <input
                inputMode="decimal"
                value={decision.costo}
                onChange={(e) => setDecision({ ...decision, costo: e.target.value })}
                placeholder="0.00"
              />
            </label>
            <fieldset className={s.campo}>
              <legend>¿Quién paga?</legend>
              <div className={s.opciones}>
                {QUIEN_PAGA.map((q) => (
                  <label key={q.valor} className={s.opcion}>
                    <input
                      type="radio"
                      name="quienPaga"
                      checked={decision.quienPaga === q.valor}
                      onChange={() => setDecision({ ...decision, quienPaga: q.valor })}
                    />
                    {q.etiqueta}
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
        {decision?.tipo === "descartar" && (
          <div className={s.form}>
            <fieldset className={s.campo}>
              <legend>¿Por qué no es un daño nuevo?</legend>
              <div className={s.opciones}>
                {MOTIVOS_DESCARTE.map((m) => (
                  <label key={m.valor} className={s.opcion}>
                    <input
                      type="radio"
                      name="motivo"
                      checked={decision.motivo === m.valor}
                      onChange={() => setDecision({ ...decision, motivo: m.valor })}
                    />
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
    </>
  );
}

