"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Field, FilterChip, Input, ModulePage, Select, SkeletonRows, StatusBadge, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { triggerFileDownload } from "@/lib/file-download";
import {
  DESTINOS_DOCUMENTO,
  DOCUMENTO_VACIO,
  NOMBRE_DESTINO,
  NOMBRE_TIPO,
  TIPOS_DOCUMENTO,
  aDatos,
  crearDocumento,
  eliminarDocumento,
  emitirDocumento,
  faltaParaGuardar,
  guardarDocumento,
  ligaDe,
  obtenerDocumento,
  opcionesDocumento,
  opcionesServicio,
  urlPdfDocumento,
  vistaPreviaDocumento,
  type DestinoDocumento,
  type DocumentoDatos,
  type DocumentoFicha,
  type OpcionesDocumento,
  type OpcionesServicio,
  type TipoDocumento,
} from "@/lib/documentos-api";
import s from "../documentos.module.css";

/**
 * Alta y edición de un documento. A la izquierda lo que se escribe; a la derecha el PDF real (mismo
 * motor que el de las cotizaciones). Emitido, el documento queda de solo lectura.
 */
export default function EditorDocumento({ id }: { id?: number }) {
  const { token } = useUser();
  const router = useRouter();
  const [ficha, setFicha] = useState<DocumentoFicha | null>(null);
  const [datos, setDatos] = useState<DocumentoDatos>(DOCUMENTO_VACIO);
  const [opciones, setOpciones] = useState<OpcionesDocumento | null>(null);
  const [servicios, setServicios] = useState<OpcionesServicio | null>(null);
  const [cargando, setCargando] = useState(Boolean(id));
  const [ocupado, setOcupado] = useState<null | "guardar" | "emitir" | "borrar" | "pdf">(null);
  const [error, setError] = useState<string | null>(null);
  const [cambios, setCambios] = useState(false);
  const [pdf, setPdf] = useState<string | null>(null);
  const [armando, setArmando] = useState(false);
  const pdfActual = useRef<string | null>(null);

  const emitido = ficha?.estado === "EMITIDO";

  useEffect(() => {
    if (!token) return;
    opcionesDocumento(token)
      .then(setOpciones)
      .catch(() => setOpciones({ proyectos: [], clientesFinales: [] }));
    void opcionesServicio(token).then(setServicios);
  }, [token]);

  useEffect(() => {
    if (!token || !id) return;
    setCargando(true);
    obtenerDocumento(token, id)
      .then((f) => {
        setFicha(f);
        setDatos(aDatos(f));
      })
      .catch((e) => setError(formatApiError(e, "No se pudo abrir el documento")))
      .finally(() => setCargando(false));
  }, [token, id]);

  // El blob anterior se libera al poner otro y al salir.
  const ponerPdf = (url: string | null) => {
    if (pdfActual.current) URL.revokeObjectURL(pdfActual.current);
    pdfActual.current = url;
    setPdf(url);
  };
  useEffect(() => () => ponerPdf(null), []);

  const falta = faltaParaGuardar(datos);

  const armarVista = useCallback(async () => {
    if (!token) return;
    setArmando(true);
    setError(null);
    try {
      if (emitido && id) {
        const res = await fetch(urlPdfDocumento(id), { credentials: "include", headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error(`No se pudo abrir el PDF (HTTP ${res.status})`);
        ponerPdf(URL.createObjectURL(await res.blob()));
      } else {
        ponerPdf(URL.createObjectURL(await vistaPreviaDocumento(token, datos)));
      }
    } catch (e) {
      setError(formatApiError(e, "No se pudo armar la vista previa"));
    } finally {
      setArmando(false);
    }
  }, [token, emitido, id, datos]);

  // Emitido: el PDF se enseña solo al abrir.
  useEffect(() => {
    if (emitido) void armarVista();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emitido]);

  const poner = <K extends keyof DocumentoDatos>(k: K, v: DocumentoDatos[K]) => {
    setDatos((d) => ({ ...d, [k]: v }));
    setCambios(true);
  };

  const elegirDestino = (destino: DestinoDocumento) => {
    setDatos((d) => ({ ...d, destino, proyectoId: null, servicioClienteId: null, servicioTicketId: null, clienteFinalId: null }));
    setCambios(true);
  };

  const guardar = async () => {
    if (!token || falta) return;
    setOcupado("guardar");
    setError(null);
    try {
      if (id) {
        await guardarDocumento(token, id, datos);
        setCambios(false);
        toast.success("Documento guardado.");
      } else {
        const r = await crearDocumento(token, datos);
        toast.success(`Documento ${r.folio} guardado como borrador.`);
        router.replace(`/erp/documentos/${r.id}`);
      }
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar"));
    } finally {
      setOcupado(null);
    }
  };

  const emitir = async () => {
    if (!token || !id || falta) return;
    if (!window.confirm("Al emitirlo ya no se puede editar. ¿Emitir el documento?")) return;
    setOcupado("emitir");
    setError(null);
    try {
      if (cambios) await guardarDocumento(token, id, datos);
      await emitirDocumento(token, id);
      const f = await obtenerDocumento(token, id);
      setFicha(f);
      setDatos(aDatos(f));
      setCambios(false);
      toast.success("Documento emitido.");
    } catch (e) {
      setError(formatApiError(e, "No se pudo emitir"));
    } finally {
      setOcupado(null);
    }
  };

  const borrar = async () => {
    if (!token || !id) return;
    if (!window.confirm("¿Eliminar este borrador?")) return;
    setOcupado("borrar");
    try {
      await eliminarDocumento(token, id);
      toast.success("Borrador eliminado.");
      router.push("/erp/documentos");
    } catch (e) {
      setError(formatApiError(e, "No se pudo eliminar"));
      setOcupado(null);
    }
  };

  const descargar = async () => {
    if (!id || !ficha) return;
    setOcupado("pdf");
    try {
      await triggerFileDownload(urlPdfDocumento(id), `${ficha.folio}.pdf`, { authToken: token ?? undefined, mimeType: "application/pdf" });
    } catch (e) {
      toast.error({ message: formatApiError(e, "No se pudo descargar el PDF") });
    } finally {
      setOcupado(null);
    }
  };

  const titulo = ficha ? `${ficha.folio} · ${ficha.titulo}` : id ? "Documento" : "Nuevo documento";
  const ticketsDelCliente = (servicios?.tickets ?? []).filter((t) => t.clienteId === datos.servicioClienteId);

  const acciones = emitido ? (
    <Button variant="primary" loading={ocupado === "pdf"} onClick={() => void descargar()}>
      Descargar PDF
    </Button>
  ) : (
    <Button variant="primary" loading={ocupado === "guardar"} disabled={Boolean(falta) || Boolean(ocupado) || (Boolean(id) && !cambios)} onClick={() => void guardar()}>
      {id ? (cambios ? "Guardar cambios" : "Guardado") : "Guardar borrador"}
    </Button>
  );

  return (
    <ModulePage
      title={titulo}
      back={{ href: "/erp/documentos", label: "Documentos" }}
      meta={ficha ? <StatusBadge label={emitido ? "Emitido" : "Borrador"} tone={emitido ? "success" : "neutral"} /> : null}
      primaryAction={cargando ? null : acciones}
      secondaryActions={
        !emitido && id && !cargando ? (
          <>
            <Button variant="danger-ghost" disabled={Boolean(ocupado)} loading={ocupado === "borrar"} onClick={() => void borrar()}>
              Eliminar
            </Button>
            <Button disabled={Boolean(falta) || Boolean(ocupado)} loading={ocupado === "emitir"} onClick={() => void emitir()}>
              Emitir
            </Button>
          </>
        ) : null
      }
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<Button size="sm" onClick={() => setError(null)}>Cerrar</Button>}>
            {error}
          </Alert>
        ) : null
      }
      card={false}
    >
      {cargando ? (
        <SkeletonRows rows={8} label="Cargando el documento" />
      ) : (
        <div className={s.editor}>
          <div className={s.formulario}>
            {emitido && ficha ? (
              <>
                <dl className={s.datos}>
                  <div>
                    <dt>Tipo</dt>
                    <dd>{NOMBRE_TIPO[ficha.tipo]}</dd>
                  </div>
                  <div>
                    <dt>{NOMBRE_DESTINO[ficha.destino]}</dt>
                    <dd>{ligaDe(ficha)}</dd>
                  </div>
                  <div>
                    <dt>Para</dt>
                    <dd>{ficha.destinatario || "—"}</dd>
                  </div>
                  <div>
                    <dt>Atención</dt>
                    <dd>{ficha.atencion || "—"}</dd>
                  </div>
                  <div>
                    <dt>Elaboró</dt>
                    <dd>{ficha.autor?.nombre ?? "—"}</dd>
                  </div>
                </dl>
                <p className={s.leido}>{ficha.cuerpo}</p>
              </>
            ) : (
              <>
                <div className={s.dosCampos}>
                  <Field label="Tipo" required>
                    <Select value={datos.tipo} onChange={(e) => poner("tipo", e.target.value as TipoDocumento)}>
                      {TIPOS_DOCUMENTO.map((t) => (
                        <option key={t} value={t}>
                          {NOMBRE_TIPO[t]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Asunto" required>
                    <Input value={datos.titulo} maxLength={220} autoFocus={!id} onChange={(e) => poner("titulo", e.target.value)} />
                  </Field>
                </div>

                <Field label="Va ligado a" required>
                  <div className={s.destinos} role="group" aria-label="Va ligado a">
                    {DESTINOS_DOCUMENTO.map((d) => (
                      <FilterChip
                        key={d}
                        active={datos.destino === d}
                        disabled={d === "SERVICIO" && !servicios}
                        title={d === "SERVICIO" && !servicios ? "Servicios todavía no está disponible" : undefined}
                        onClick={() => elegirDestino(d)}
                      >
                        {NOMBRE_DESTINO[d]}
                      </FilterChip>
                    ))}
                  </div>
                </Field>

                {datos.destino === "PROYECTO" ? (
                  <Field label="Proyecto" required>
                    <Select value={datos.proyectoId ?? ""} onChange={(e) => poner("proyectoId", e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Elige el proyecto</option>
                      {(opciones?.proyectos ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.titulo}
                          {p.cliente ? ` · ${p.cliente}` : ""}
                          {p.terminado ? " (terminado)" : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                {datos.destino === "SERVICIO" ? (
                  <div className={s.dosCampos}>
                    <Field label="Cliente de servicio" required>
                      <Select
                        value={datos.servicioClienteId ?? ""}
                        onChange={(e) => {
                          poner("servicioClienteId", e.target.value ? Number(e.target.value) : null);
                          poner("servicioTicketId", null);
                        }}
                      >
                        <option value="">Elige el cliente</option>
                        {(servicios?.clientes ?? []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Ticket" optional>
                      <Select
                        value={datos.servicioTicketId ?? ""}
                        disabled={!ticketsDelCliente.length}
                        onChange={(e) => poner("servicioTicketId", e.target.value ? Number(e.target.value) : null)}
                      >
                        <option value="">{ticketsDelCliente.length ? "Sin ticket" : "Sin tickets abiertos"}</option>
                        {ticketsDelCliente.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.folio} · {t.titulo}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                ) : null}
                {datos.destino === "OPERATIVO" ? (
                  <Field label="Cliente final" required hint={opciones && !opciones.clientesFinales.length ? "Da de alta al cliente en Operativo." : undefined}>
                    <Select value={datos.clienteFinalId ?? ""} onChange={(e) => poner("clienteFinalId", e.target.value ? Number(e.target.value) : null)}>
                      <option value="">Elige el cliente final</option>
                      {(opciones?.clientesFinales ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}

                <div className={s.dosCampos}>
                  <Field label="Para" optional hint="Empresa o persona a quien se dirige.">
                    <Input value={datos.destinatario} maxLength={200} onChange={(e) => poner("destinatario", e.target.value)} />
                  </Field>
                  <Field label="Atención" optional>
                    <Input value={datos.atencion} maxLength={200} onChange={(e) => poner("atencion", e.target.value)} />
                  </Field>
                </div>

                <Field
                  label="Contenido"
                  required
                  hint={
                    <>
                      Un renglón con <code>##</code> al inicio es un subtítulo; con <code>-</code>, una viñeta. Lo demás son párrafos.
                    </>
                  }
                >
                  <Textarea className={s.cuerpo} rows={14} value={datos.cuerpo} maxLength={40000} onChange={(e) => poner("cuerpo", e.target.value)} />
                </Field>

                <div className={s.pie}>
                  <span className={s.pista}>{falta ? `Falta: ${falta}` : cambios || !id ? "Listo para guardar" : "Sin cambios"}</span>
                  <Button disabled={Boolean(falta) || armando} loading={armando} onClick={() => void armarVista()}>
                    {pdf ? "Actualizar vista previa" : "Ver vista previa"}
                  </Button>
                </div>
              </>
            )}
          </div>

          <section className={s.previa} aria-label="Vista previa del PDF">
            <div className={s.previaCabeza}>
              <span>{emitido ? "PDF emitido" : "Vista previa (sin guardar)"}</span>
              {pdf ? (
                <a href={pdf} target="_blank" rel="noreferrer">
                  Abrir en otra pestaña
                </a>
              ) : null}
            </div>
            {pdf ? (
              <iframe title="Vista previa del documento" src={pdf} />
            ) : (
              <div className={s.previaVacia}>
                {armando ? "Armando el PDF…" : falta ? `Para ver cómo queda, ${falta}.` : "Pulsa «Ver vista previa» para ver el PDF con la portada de NEXARA."}
              </div>
            )}
          </section>
        </div>
      )}
    </ModulePage>
  );
}
