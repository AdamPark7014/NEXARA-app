"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Badge, Button, PersonCell, RecordSection } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import { contar } from "@/lib/plural";
import { conRegreso } from "@/lib/regreso";
import { resolveAssetUrl } from "@/lib/evidence-display";
import { FINANCE_STATUS_LABELS } from "@/lib/finance-status-labels";
import { toolRequestStatusLabel } from "@/lib/tool-requests-api";
import {
  formatoMoneda,
  ligarCotizacionAlProyecto,
  obtenerExpediente,
  type CotizacionDelProyecto,
  type DocumentoProyecto,
  type ExpedienteProyecto,
  type FacturaDelProyecto,
  type ActividadDelDiseno,
} from "@/lib/proyectos-api";
import styles from "./secciones.module.css";

export type VistaExpediente = "cotizaciones" | "planos" | "gastos" | "vehiculos" | "gente";

const ESTADO_COTIZACION: Record<string, { texto: string; tono: "neutral" | "info" | "success" | "danger" | "warning" }> = {
  DRAFT: { texto: "Borrador", tono: "neutral" },
  SENT: { texto: "Enviada", tono: "info" },
  APPROVED: { texto: "Aprobada", tono: "success" },
  REJECTED: { texto: "Rechazada", tono: "danger" },
  EXPIRED: { texto: "Vencida", tono: "warning" },
};

function dia(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}

/** Día de la empresa (`AAAA-MM-DD`) tal cual, sin pasarlo por zonas horarias. */
function diaDeEmpresa(clave: string): string {
  const [y, m, d] = clave.split("-").map(Number);
  if (!y || !m || !d) return "—";
  return new Date(y, m - 1, d).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}

const HORA_MX = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit", hour12: false });

function hora(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : HORA_MX.format(d);
}

function duracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

type FilaAsistencia = ExpedienteProyecto["asistencias"][number];

/**
 * De qué hora a qué hora estuvo en el proyecto (punto 3.14). Con un servidor anterior, que no manda la
 * llegada, se queda el texto de antes con las horas de sus sesiones de trabajo.
 */
function enElProyecto(a: FilaAsistencia): string {
  if (!a.llegada) return a.enCurso ? `desde las ${hora(a.desde)}` : `${hora(a.desde)} a ${hora(a.hasta)}`;
  const salida = a.salida ?? null;
  return a.enCurso || !salida
    ? `En el proyecto desde las ${hora(a.llegada)}`
    : `En el proyecto de ${hora(a.llegada)} a ${hora(salida)}`;
}

/** La jornada general de ese día, aparte de lo que estuvo en el proyecto. Sin checada no se inventa una hora. */
function jornadaDelDia(j: NonNullable<FilaAsistencia["jornada"]>): string {
  if (!j.entrada) return "Sin checada de jornada ese día";
  return j.salida ? `Jornada del día: ${hora(j.entrada)} a ${hora(j.salida)}` : `Jornada del día: desde las ${hora(j.entrada)}`;
}

const TONO_PRESTAMO: Record<string, "neutral" | "info" | "success" | "danger" | "warning"> = {
  PENDING: "warning",
  APPROVED: "info",
  IN_USE: "info",
  RETURNED: "success",
  DAMAGED: "danger",
  REJECTED: "danger",
};

/** «Actividad: Armar planos (En Proceso) · 3.5 h de 2 h planeadas»: el plano cuenta como actividad (3.16, 8.6). */
export function fraseActividadDelDiseno(a?: ActividadDelDiseno | null): string | null {
  if (!a) return null;
  const h = (n: number) => `${n} h`;
  const tiempo =
    a.horasReales > 0 && a.horasPlan > 0
      ? `${h(a.horasReales)} de ${h(a.horasPlan)} planeadas`
      : a.horasReales > 0
        ? h(a.horasReales)
        : a.horasPlan > 0
          ? `${h(a.horasPlan)} ${a.horasPlan === 1 ? "planeada" : "planeadas"}`
          : null;
  return [`Actividad: ${a.titulo} (${a.estatus})`, tiempo].filter(Boolean).join(" · ");
}

function tonoDeEstatus(estatus: string): "neutral" | "success" | "danger" | "warning" {
  if (/aprob|comprob|pagad|devuel|finaliz/i.test(estatus)) return "success";
  if (/rechaz|cancel/i.test(estatus)) return "danger";
  if (/pend|revis/i.test(estatus)) return "warning";
  return "neutral";
}

const TONO_FACTURA: Record<string, "neutral" | "info" | "success" | "danger" | "warning"> = {
  DRAFT: "neutral",
  STAMPING: "neutral",
  SENT: "info",
  PARTIALLY_PAID: "warning",
  PAID: "success",
  OVERDUE: "danger",
  CANCELLED: "danger",
  CREDITED: "neutral",
};

const LIGA_FACTURA: Record<FacturaDelProyecto["liga"], string> = {
  directa: "Ligada al proyecto",
  cotizacion: "Por su cotización",
  actividad: "Por su actividad",
};

function FilaFactura({ f, regreso }: { f: FacturaDelProyecto; regreso: string }) {
  return (
    <li className={styles.fila}>
      <div className={styles.principal}>
        <Link className={styles.tituloFila} href={conRegreso(`/erp/invoicing/${f.id}`, regreso)}>
          {f.folio}
        </Link>
        <span className={styles.meta}>
          {[f.esAnticipo ? "Anticipo" : null, LIGA_FACTURA[f.liga], dia(f.fecha), f.saldo ? `${formatoMoneda(f.saldo, f.currency)} por cobrar` : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      <div className={styles.acciones}>
        {f.total != null ? <strong className={styles.cifraFila}>{formatoMoneda(f.total, f.currency)}</strong> : null}
        <Badge tone={TONO_FACTURA[f.status] ?? "neutral"}>{FINANCE_STATUS_LABELS[f.status] ?? f.status}</Badge>
      </div>
    </li>
  );
}

function FilaCotizacion({ c, regreso, alLigar, ocupado }: { c: CotizacionDelProyecto; regreso: string; alLigar?: () => void; ocupado?: boolean }) {
  const estado = ESTADO_COTIZACION[c.status] ?? { texto: c.status, tono: "neutral" as const };
  return (
    <li className={styles.fila}>
      <div className={styles.principal}>
        <Link className={styles.tituloFila} href={conRegreso(`/erp/cotizaciones/${c.id}`, regreso)}>
          {c.asunto || c.folio}
        </Link>
        <span className={styles.meta}>
          {[c.folio, c.hechaPor ? `La hizo ${c.hechaPor}` : null, dia(c.updatedAt)].filter(Boolean).join(" · ")}
        </span>
      </div>
      <div className={styles.acciones}>
        {c.total != null ? <strong className={styles.cifraFila}>{formatoMoneda(c.total, c.currency)}</strong> : null}
        <Badge tone={estado.tono}>{estado.texto}</Badge>
        {alLigar ? (
          <Button size="sm" variant="secondary" disabled={ocupado} onClick={alLigar} aria-label={`Ligar ${c.asunto || c.folio} a este proyecto`}>
            Ligar aquí
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Lo que vive dentro del proyecto y antes estaba regado en otros módulos: cotizaciones, planos y
 * diseños, viáticos y gastos, vehículos prestados y la gente con sus horas. Solo lectura: cada
 * renglón abre su registro y regresa aquí.
 */
export default function SeccionExpediente({
  proyectoId,
  token,
  vista,
  planos = [],
}: {
  proyectoId: number;
  token: string;
  vista: VistaExpediente;
  /** Documentos del proyecto de tipo plano (los PDF que manda el diseñador de cámaras y los subidos a mano). */
  planos?: DocumentoProyecto[];
}) {
  const [datos, setDatos] = useState<ExpedienteProyecto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verOtras, setVerOtras] = useState(false);
  const [ligando, setLigando] = useState<number | null>(null);

  const cargar = useCallback(() => {
    setError(null);
    obtenerExpediente(token, proyectoId)
      .then(setDatos)
      .catch((e: unknown) => setError(formatApiError(e, "No se pudo leer el expediente del proyecto.")));
  }, [token, proyectoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const ligar = (cotizacionId: number) => {
    if (ligando) return;
    setLigando(cotizacionId);
    ligarCotizacionAlProyecto(token, cotizacionId, proyectoId)
      .then(cargar)
      .catch((e: unknown) => setError(formatApiError(e, "No se pudo ligar la cotización.")))
      .finally(() => setLigando(null));
  };

  if (error) {
    return (
      <Alert tone="danger" title="No se pudo cargar">
        {error}{" "}
        <Button size="sm" variant="secondary" onClick={cargar}>
          Reintentar
        </Button>
      </Alert>
    );
  }
  if (!datos) return <p className={styles.tenue} role="status">Cargando…</p>;

  const regreso = `/erp/proyectos/${proyectoId}?tab=${vista}`;

  if (vista === "cotizaciones") {
    const { delProyecto, otrasDelCliente, conversion } = datos.cotizaciones;
    return (
      <div className={styles.pila}>
        <RecordSection
          title={<>Cotizaciones del proyecto<span className={styles.conteo}>{delProyecto.length}</span></>}
          subtitle={
            conversion.porcentaje == null
              ? delProyecto.length ? "Aprobadas y no aprobadas. Todavía ninguna tiene respuesta." : undefined
              : `${contar(conversion.aprobadas, "aprobada", "aprobadas")} de ${conversion.aprobadas + conversion.rechazadas} con respuesta: ${conversion.porcentaje} % de conversión.`
          }
          end={
            <Link className={styles.enlaceAccion} href={conRegreso(`/erp/cotizaciones/nueva?proyectoId=${proyectoId}`, regreso)}>
              + Cotización
            </Link>
          }
        >
          {delProyecto.length === 0 ? (
            <p className={styles.vacio}>Este proyecto todavía no tiene cotizaciones ligadas.</p>
          ) : (
            <ul className={styles.lista}>
              {delProyecto.map((c) => <FilaCotizacion key={c.id} c={c} regreso={regreso} />)}
            </ul>
          )}
        </RecordSection>
        {otrasDelCliente.length > 0 ? (
          <RecordSection
            title={<>Otras cotizaciones del mismo cliente<span className={styles.conteo}>{otrasDelCliente.length}</span></>}
            subtitle="Aún no están en ningún proyecto. Liga aquí las que son de este."
            end={
              <Button size="sm" variant="ghost" aria-expanded={verOtras} onClick={() => setVerOtras((v) => !v)}>
                {verOtras ? "Ocultar" : "Ver"}
              </Button>
            }
          >
            {verOtras ? (
              <ul className={styles.lista}>
                {otrasDelCliente.map((c) => (
                  <FilaCotizacion key={c.id} c={c} regreso={regreso} ocupado={ligando !== null} alLigar={() => ligar(c.id)} />
                ))}
              </ul>
            ) : null}
          </RecordSection>
        ) : null}
        {datos.facturas ? (
          <RecordSection
            title={<>Facturas<span className={styles.conteo}>{datos.facturas.filas.length}</span></>}
            subtitle={
              datos.facturas.resumen.emitidas > 0 && datos.facturas.resumen.facturado != null
                ? `${formatoMoneda(datos.facturas.resumen.facturado)} facturados · ${formatoMoneda(datos.facturas.resumen.cobrado)} cobrados · ${formatoMoneda(datos.facturas.resumen.porCobrar)} por cobrar.`
                : undefined
            }
          >
            {datos.facturas.filas.length === 0 ? (
              <p className={styles.vacio}>Este proyecto todavía no tiene facturas.</p>
            ) : (
              <ul className={styles.lista}>
                {datos.facturas.filas.map((f) => <FilaFactura key={f.id} f={f} regreso={regreso} />)}
              </ul>
            )}
          </RecordSection>
        ) : null}
      </div>
    );
  }

  if (vista === "planos") {
    // Sin planos ni diseños, un solo aviso (capataz: nada de dos «sin datos» apilados).
    if (planos.length === 0 && datos.disenos.length === 0) {
      return (
        <RecordSection title="Planos">
          <p className={styles.vacio}>
            Todavía no hay planos ni diseños de cámaras en este proyecto.
            <br />
            Se dibujan en Diseño de cámaras y llegan aquí con «Mandar al proyecto». Un plano en PDF también se sube en Documentos.
          </p>
        </RecordSection>
      );
    }
    return (
      <div className={styles.pila}>
      <RecordSection title={<>Planos<span className={styles.conteo}>{planos.length}</span></>}>
        {planos.length === 0 ? (
          <p className={styles.vacio}>Todavía no hay planos en este proyecto.</p>
        ) : (
          <ul className={styles.lista}>
            {planos.map((d) => (
              <li key={d.id} className={styles.fila}>
                <div className={styles.principal}>
                  <a className={styles.tituloFila} href={resolveAssetUrl(d.fileUrl)} target="_blank" rel="noopener noreferrer">
                    {d.nombre}
                  </a>
                  <span className={styles.meta}>
                    {[d.uploadedBy?.nombre ? `Lo subió ${d.uploadedBy.nombre}` : null, dia(d.createdAt)].filter(Boolean).join(" · ")}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </RecordSection>
      <RecordSection title={<>Diseños de cámaras<span className={styles.conteo}>{datos.disenos.length}</span></>}>
        {datos.disenos.length === 0 ? (
          <p className={styles.vacio}>Sin diseños de cámaras para este cliente.</p>
        ) : (
          <ul className={styles.lista}>
            {datos.disenos.map((d) => (
              <li key={d.id} className={styles.fila}>
                <div className={styles.principal}>
                  <Link className={styles.tituloFila} href={conRegreso(`/erp/videovigilancia/${d.id}`, regreso)}>
                    {d.nombre}
                  </Link>
                  <span className={styles.meta}>
                    {[d.hechoPor ? `Lo hizo ${d.hechoPor}` : null, dia(d.updatedAt)].filter(Boolean).join(" · ")}
                  </span>
                  {d.actividad ? <span className={styles.meta}>{fraseActividadDelDiseno(d.actividad)}</span> : null}
                </div>
                <div className={styles.acciones}>
                  <Badge tone={d.estado === "aprobada" ? "success" : d.estado === "enviada" ? "info" : "neutral"}>
                    {d.estado.charAt(0).toUpperCase() + d.estado.slice(1)}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </RecordSection>
      </div>
    );
  }

  if (vista === "gastos") {
    const conMonto = datos.viaticos.filter((v) => v.montoSolicitado != null);
    const comprobado = conMonto.reduce((s, v) => s + (v.montoComprobado ?? 0), 0);
    const aprobado = conMonto.reduce((s, v) => s + (v.montoAprobado ?? v.montoSolicitado ?? 0), 0);
    return (
      <RecordSection
        title={<>Viáticos y gastos<span className={styles.conteo}>{datos.viaticos.length}</span></>}
        subtitle={
          conMonto.length
            ? `${formatoMoneda(aprobado)} entregados o pedidos · ${formatoMoneda(comprobado)} comprobados.`
            : undefined
        }
      >
        {datos.viaticos.length === 0 ? (
          <p className={styles.vacio}>Nadie ha pedido ni comprobado gastos en este proyecto.</p>
        ) : (
          <ul className={styles.lista}>
            {datos.viaticos.map((v) => (
              <li key={v.id} className={styles.fila}>
                <div className={styles.principal}>
                  <span className={styles.tituloFila}>{v.motivo || v.categoria || "Viático"}</span>
                  <span className={styles.meta}>
                    {[v.persona, v.actividad, dia(v.fecha)].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <div className={styles.acciones}>
                  {v.montoSolicitado != null ? (
                    <strong className={styles.cifraFila}>{formatoMoneda(v.montoAprobado ?? v.montoSolicitado)}</strong>
                  ) : null}
                  <Badge tone={tonoDeEstatus(v.estatus)}>{v.estatus}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </RecordSection>
    );
  }

  if (vista === "vehiculos") {
    return (
      <div className={styles.pila}>
      <RecordSection title={<>Vehículos usados<span className={styles.conteo}>{datos.vehiculos.length}</span></>}>
        {datos.vehiculos.length === 0 ? (
          <p className={styles.vacio}>Ningún vehículo se ha prestado para este proyecto.</p>
        ) : (
          <ul className={styles.lista}>
            {datos.vehiculos.map((v) => (
              <li key={v.id} className={styles.fila}>
                <div className={styles.principal}>
                  <span className={styles.tituloFila}>{[v.vehiculo || "Vehículo", v.placas].filter(Boolean).join(" · ")}</span>
                  <span className={styles.meta}>
                    {[v.persona, v.actividad, v.desde ? `${dia(v.desde)}${v.hasta ? ` a ${dia(v.hasta)}` : ""}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className={styles.acciones}>
                  {v.km != null ? <strong className={styles.cifraFila}>{v.km.toLocaleString("es-MX")} km</strong> : null}
                  <Badge tone={tonoDeEstatus(v.estatus)}>{v.estatus}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </RecordSection>
      {/* Sin herramienta no se apila un segundo «sin datos» (capataz). */}
      {datos.herramientas.length > 0 ? (
        <RecordSection title={<>Herramienta prestada<span className={styles.conteo}>{datos.herramientas.length}</span></>}>
          <ul className={styles.lista}>
            {datos.herramientas.map((h) => (
              <li key={h.id} className={styles.fila}>
                <div className={styles.principal}>
                  <span className={styles.tituloFila}>{[h.herramienta, h.modelo].filter(Boolean).join(" · ")}</span>
                  <span className={styles.meta}>
                    {[
                      h.persona,
                      h.actividad,
                      h.desde ? `${dia(h.desde)}${h.devuelta ? ` a ${dia(h.devuelta)}` : h.devolucionEsperada ? ` · vuelve el ${dia(h.devolucionEsperada)}` : ""}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className={styles.acciones}>
                  <Badge tone={TONO_PRESTAMO[h.estatus] ?? "neutral"}>{toolRequestStatusLabel(h.estatus)}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </RecordSection>
      ) : null}
      </div>
    );
  }

  return (
    <div className={styles.pila}>
    <RecordSection
      title={<>Quién ha trabajado aquí<span className={styles.conteo}>{datos.gente.length}</span></>}
      subtitle={`${contar(datos.actividades.campo, "actividad de campo", "actividades de campo")} y ${contar(datos.actividades.administrativas, "administrativa", "administrativas")} (cotizar y planear).`}
    >
      {datos.gente.length === 0 ? (
        <p className={styles.vacio}>Todavía nadie tiene actividades en este proyecto.</p>
      ) : (
        <ul className={styles.lista}>
          {datos.gente.map((g) => (
            <li key={g.userId} className={styles.fila}>
              <div className={styles.principal}>
                <PersonCell
                  personaId={g.userId}
                  name={g.nombre}
                  subtitle={`${contar(g.actividades, "actividad", "actividades")}${g.abiertas ? ` · ${g.abiertas} en curso` : ""}`}
                  size={32}
                />
              </div>
              <div className={styles.acciones}>
                <strong className={styles.cifraFila}>
                  {g.horasReales ? `${g.horasReales} h` : "—"}
                </strong>
                <span className={styles.meta}>{g.horasPlan ? `de ${g.horasPlan} h planeadas` : "sin horas planeadas"}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </RecordSection>
    <RecordSection
      title={<>Asistencias<span className={styles.conteo}>{datos.asistencias.length}</span></>}
      subtitle="Cuándo llegó y salió cada quien del proyecto, cuánto trabajó ahí y, aparte, su jornada de ese día."
    >
      {datos.asistencias.length === 0 ? (
        <p className={styles.vacio}>Todavía nadie ha registrado trabajo en las actividades de este proyecto.</p>
      ) : (
        <ul className={styles.lista}>
          {datos.asistencias.map((a) => (
            <li key={`${a.dia}-${a.userId}`} className={styles.fila}>
              <div className={styles.principal}>
                <PersonCell
                  personaId={a.userId}
                  name={a.nombre}
                  subtitle={[
                    diaDeEmpresa(a.dia),
                    enElProyecto(a),
                    contar(a.actividades, "actividad", "actividades"),
                  ].join(" · ")}
                  size={32}
                />
              </div>
              <div className={styles.acciones}>
                <strong className={styles.cifraFila}>{duracion(a.minutos)}</strong>
                {a.jornada ? <span className={styles.meta}>{jornadaDelDia(a.jornada)}</span> : null}
                {a.enCurso ? <Badge tone="info">En curso</Badge> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </RecordSection>
    </div>
  );
}
