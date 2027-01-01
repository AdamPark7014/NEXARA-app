"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import EmptyState from "@/components/ui/EmptyState";
import { SkeletonList } from "@/components/PageState";
import { Tag } from "@/components/ui/DataTable";
import { formatApiError } from "@/lib/erp-api";
import { cancelarCambioRh, obtenerExpediente, quitarDocumentoRh } from "@/lib/hr-expediente-api";
import { toast } from "@/components/Toast";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { HojaCambio, HojaDatos, HojaDocumento } from "@/components/hr/EditarExpediente";
import { documentoRh, eventoRh, resumenDeCambio } from "@/lib/expediente-rh";
import { formatoFechaLocal } from "@/lib/fecha-calendario";

type Props = {
  token: string;
  userId: string | number;
  /** Renglones que van primero en «Datos laborales» (correo, rol): así la ficha no repite el apartado. */
  masDatos?: Array<[string, string | null | undefined]>;
};

const etiquetas: Record<string, string> = {
  VACATION: "Vacaciones", VACACIONES: "Vacaciones", PERMISSION: "Permiso", PERMISO: "Permiso",
  SICK: "Incapacidad", PERSONAL: "Permiso personal", PENDING: "Pendiente",
  MATERNITY: "Maternidad", PATERNITY: "Paternidad", BEREAVEMENT: "Fallecimiento de un familiar",
  UNPAID: "Permiso sin goce de sueldo",
  APPROVED: "Aprobado", REJECTED: "Rechazado", CANCELLED: "Cancelado",
};

const enLista = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(", ")} ni ${x[x.length - 1]}` : x.join(""));

const texto = (valor: string) => etiquetas[valor] ?? valor;

export default function ExpedienteEmpleado({ token, userId, masDatos = [] }: Props) {
  const [respuesta, setRespuesta] = useState<{ key: string; data: any } | null>(null);
  const scope = `${token}:${userId}`;
  const data = respuesta?.key === scope ? respuesta.data : null;
  const request = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoja, setHoja] = useState<"datos" | "cambio" | "documento" | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    const current = ++request.current;
    if (!token || !Number.isSafeInteger(Number(userId)) || Number(userId) <= 0) {
      setRespuesta(null);
      setError(!token ? "Inicia sesión para consultar el expediente." : "No encontramos a esa persona.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const out = await obtenerExpediente(token, Number(userId));
      if (current !== request.current) return;
      setRespuesta({ key: `${token}:${userId}`, data: out });
      setError(null);
    } catch (e) {
      if (current !== request.current) return;
      setError(formatApiError(e, "No se pudo cargar el expediente."));
      setRespuesta(null);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [token, userId]);

  useEffect(() => {
    setHoja(null);
    void load();
    return () => { request.current++; };
  }, [load]);

  const hecho = async () => {
    setHoja(null);
    await load();
  };

  const quitar = (accion: () => Promise<unknown>, listo: string, falla: string) => async () => {
    try {
      await accion();
      toast.success(listo);
      await load();
    } catch (e) {
      toast.error(formatApiError(e, falla));
    }
  };

  if (!token) return <EmptyState title="Inicia sesión" description="Inicia sesión para consultar el expediente." />;
  if (loading && !data) return <div role="status" aria-label="Cargando expediente"><SkeletonList rows={5} /></div>;
  if (error && !data) {
    return (
      <EmptyState
        title="No se pudo cargar el expediente"
        description={error}
        action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}
      />
    );
  }
  if (!data) return <EmptyState title="Sin expediente" description="No hay datos de expediente disponibles para esta persona." />;

  const { laborales, sensibles, documentos, incidencias, permisos, timeline, permisosVista, solicitudesPendientes } = data;
  const puedeEditar = Boolean(permisosVista?.sensibles && permisosVista?.puedeEditar);
  // Lo que no tiene nada se dice en un renglón, no en tres apartados vacíos.
  const vacias = [
    !incidencias?.length && "incidencias",
    !permisos?.length && "permisos",
    !timeline?.length && "movimientos",
  ].filter((x): x is string => Boolean(x));
  const hojas = { token, userId: Number(userId), onCerrar: () => setHoja(null), onHecho: hecho };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {error && (
        <InlineAlert
          variant="warning"
          message={error}
          action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}
        />
      )}

      <Section title="Datos laborales">
        <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 16, margin: 0 }}>
          {[
            ...masDatos,
            ["Número NEX", laborales.employeeNumber],
            ["Puesto", laborales.puesto],
            ["Área", laborales.area],
            ["Jefe", laborales.manager?.nombre],
            ["Ingreso", laborales.fechaIngreso ? formatoFechaLocal(laborales.fechaIngreso, undefined, "") : null],
            ["Contrato", laborales.tipoContrato],
            ["Estatus RH", laborales.estadoRRHH],
            ["Fin de contrato", laborales.contratoVenceAt ? formatoFechaLocal(laborales.contratoVenceAt, undefined, "") : null],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt style={{ fontSize: 11, fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>{label}</dt>
              <dd style={{ margin: "4px 0 0" }}>{value || "Sin registrar"}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {permisosVista?.sensibles ? (
        <Section
          title="Datos personales (solo RH y dirección)"
          actions={puedeEditar ? <>
            <Button size="sm" variant="secondary" onClick={() => setHoja("cambio")}>Cambiar sueldo, puesto o jefe</Button>
            <Button size="sm" variant="secondary" onClick={() => setHoja("datos")}>Editar datos</Button>
          </> : undefined}
        >
          {!sensibles ? (
            <InlineAlert variant="info" dense message="Aún no hay ficha sensible capturada." />
          ) : (
            <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12, margin: 0 }}>
              {[
                ["RFC", sensibles.rfc],
                ["CURP", sensibles.curp],
                ["NSS", sensibles.nss],
                ["Teléfono", sensibles.telefono],
                ["Correo personal", sensibles.correoContacto],
                ["Nacimiento", sensibles.fechaNacimiento ? formatoFechaLocal(sensibles.fechaNacimiento, undefined, "") : null],
                ["Domicilio", [sensibles.direccion, sensibles.colonia, sensibles.ciudad, sensibles.estado, sensibles.codigoPostal].filter(Boolean).join(", ")],
                ["Emergencia", [sensibles.contactoEmergenciaNombre, sensibles.contactoEmergenciaTelefono].filter(Boolean).join(" · ")],
                ["Sueldo semanal", sensibles.sueldoSemanal != null ? new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(sensibles.sueldoSemanal)) : null],
                ["CLABE para la nómina", sensibles.clabe ? `${sensibles.clabe}${sensibles.banco ? ` · ${sensibles.banco}` : ""}` : null],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dt style={{ fontSize: 11, fontWeight: 700, color: "var(--text-tertiary)", textTransform: "uppercase" }}>{label}</dt>
                  <dd style={{ margin: "4px 0 0" }}>{value || "Sin registrar"}</dd>
                </div>
              ))}
            </dl>
          )}
          {solicitudesPendientes?.length > 0 && (
            <ul style={{ listStyle: "none", margin: "16px 0 0", padding: 0, display: "grid", gap: 8 }}>
              {solicitudesPendientes.map((c: any) => (
                <li key={c.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <Tag size="sm" variant="warning">Espera a dirección</Tag>
                  <span>{resumenDeCambio(c.tipo, c.payload)}</span>
                  {puedeEditar && ["AJUSTE_SUELDO", "CAMBIO_PUESTO", "CAMBIO_JEFE"].includes(c.tipo) && (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmar({
                      title: "¿Cancelar este cambio?",
                      message: "Dirección ya no lo verá. Puedes capturarlo de nuevo.",
                      confirmLabel: "Cancelar el cambio",
                      cancelLabel: "Volver",
                      fn: quitar(() => cancelarCambioRh(token, c.id), "Cambio cancelado.", "No se pudo cancelar el cambio."),
                    })}>Cancelar</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : (
        <InlineAlert variant="info" dense message="Los datos personales sensibles solo los ven RH y dirección." />
      )}

      <Section
        title="Documentos del expediente"
        actions={puedeEditar ? <Button size="sm" variant="secondary" onClick={() => setHoja("documento")}>Agregar documento</Button> : undefined}
      >
        {!documentos?.length ? (
          <EmptyState title="Sin documentos" description="INE, comprobante, contrato, CSF, acta, CURP o NSS." />
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {documentos.map((d: any) => (
              <li key={d.id} style={{ marginBottom: 6 }}>
                <Tag size="sm">{documentoRh(d.tipo)}</Tag>{" "}
                {typeof d.archivoUrl === "string" && (/^https:\/\//i.test(d.archivoUrl) || /^\/uploads\//.test(d.archivoUrl))
                  ? <a href={d.archivoUrl} target="_blank" rel="noreferrer">Ver archivo</a>
                  : <span>Archivo no disponible</span>}
                {d.expiresAt ? ` · vence ${formatoFechaLocal(d.expiresAt)}` : ""}
                {puedeEditar && <>{" "}<Button size="sm" variant="ghost" aria-label={`Quitar ${documentoRh(d.tipo)}`} onClick={() => setConfirmar({
                  title: `¿Quitar ${documentoRh(d.tipo)}?`,
                  message: "Sale del expediente. Queda anotado quién lo quitó.",
                  confirmLabel: "Quitar",
                  fn: quitar(() => quitarDocumentoRh(token, d.id), "Documento quitado.", "No se pudo quitar el documento."),
                })}>Quitar</Button></>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {incidencias?.length ? <Section title="Incidencias">
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {incidencias.map((i: any) => (
              <li key={i.id}>{formatoFechaLocal(i.fecha)} · {i.tipo} · {i.concepto}</li>
            ))}
          </ul>
      </Section> : null}

      {permisos?.length ? <Section title="Permisos y vacaciones">
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {permisos.map((p: any) => (
              <li key={p.id}>{texto(p.type)} · {texto(p.status)} · {formatoFechaLocal(p.startDate)} → {formatoFechaLocal(p.endDate)}</li>
            ))}
          </ul>
      </Section> : null}

      {timeline?.length ? <Section title="Línea de tiempo">
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {timeline.map((e: any) => (
              <li key={e.id}>
                {new Date(e.createdAt).toLocaleString("es-MX")} · {eventoRh(e.tipo, e.detalle)}
                {e.actor?.nombre ? ` · ${e.actor.nombre}` : ""}
              </li>
            ))}
          </ul>
      </Section> : null}

      {vacias.length ? <p style={{ color: "var(--text-tertiary)", fontSize: 13, margin: 0 }}>Sin {enLista(vacias)}.</p> : null}

      {hoja === "datos" && <HojaDatos {...hojas} sensibles={sensibles} contratoVenceAt={laborales.contratoVenceAt} />}
      {hoja === "cambio" && <HojaCambio {...hojas} />}
      {hoja === "documento" && <HojaDocumento {...hojas} />}
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </div>
  );
}
