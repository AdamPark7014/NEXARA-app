"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Field, FilterChip, Input, LinkButton, ModulePage, SavedStatus, Select, Textarea } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import {
  DESTINOS_DOCUMENTO,
  DOCUMENTO_VACIO,
  NOMBRE_DESTINO,
  NOMBRE_TIPO,
  TIPOS_DOCUMENTO,
  conSigno,
  crearDocumento,
  enterEnVineta,
  faltaParaGuardar,
  guardarDocumento,
  ligaDe,
  opcionesDocumento,
  opcionesServicio,
  vistaPreviaDocumento,
  type DestinoDocumento,
  type DocumentoDatos,
  type DocumentoFicha,
  type OpcionesDocumento,
  type OpcionesServicio,
  type TipoDocumento,
} from "@/lib/documentos-api";
import { formatApiError } from "@/lib/erp-api";
import { abrirBlob } from "@/lib/file-download";
import { useAutoguardado } from "../../cotizaciones/_editor/useAutoguardado";
import Hoja from "../_piezas/Hoja";
import { useAccionesDeDocumento } from "../_piezas/useAcciones";
import s from "../_piezas/documentos.module.css";

/** Lo que se llevaba escrito de uno nuevo: si se sale sin querer, al volver ahí está (solo en esta pestaña). */
const SIN_GUARDAR = "nexara:documento-nuevo";
const leerSinGuardar = (): DocumentoDatos | null => {
  try {
    const d = JSON.parse(window.sessionStorage.getItem(SIN_GUARDAR) ?? "null") as DocumentoDatos | null;
    return d && typeof d.titulo === "string" && typeof d.cuerpo === "string" ? { ...DOCUMENTO_VACIO, ...d } : null;
  } catch {
    return null;
  }
};
const ponerSinGuardar = (d: DocumentoDatos | null) => {
  try {
    if (d) window.sessionStorage.setItem(SIN_GUARDAR, JSON.stringify(d));
    else window.sessionStorage.removeItem(SIN_GUARDAR);
  } catch {
    /* sin almacenamiento: se escribe igual */
  }
};

const HORA = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Mexico_City" });

/** El que ya estaba elegido se conserva en la lista aunque ya no salga (terminado, archivado o sin permiso de verlo). */
function conElActual<T extends { id: number }>(lista: T[] | undefined, id: number | null, actual: T | null): T[] {
  const l = lista ?? [];
  return id && actual && !l.some((x) => x.id === id) ? [actual, ...l] : l;
}

/**
 * Escribir un documento: a la izquierda los datos y, al lado, la hoja como va quedando. Uno nuevo se guarda con el botón
 * (ahí toma su folio); después los cambios se guardan solos hasta emitirlo.
 */
export default function EditorDocumento({
  token,
  ficha,
  inicial,
  deOtro = null,
  onCambio,
}: {
  token: string;
  /** Sin ella es uno nuevo. */
  ficha: DocumentoFicha | null;
  inicial: DocumentoDatos;
  /** Folio del que se copió. */
  deOtro?: string | null;
  onCambio?: () => void | Promise<void>;
}) {
  const { user } = useUser();
  const router = useRouter();
  const [datos, setDatos] = useState<DocumentoDatos>(inicial);
  const [retomado, setRetomado] = useState(false);
  const [opciones, setOpciones] = useState<OpcionesDocumento | null>(null);
  const [servicios, setServicios] = useState<OpcionesServicio | null>(null);
  const [sinOpciones, setSinOpciones] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [armando, setArmando] = useState(false);
  const id = ficha?.id ?? null;
  const falta = faltaParaGuardar(datos);

  const cargarOpciones = useCallback(() => {
    setSinOpciones(null);
    opcionesDocumento(token)
      .then(setOpciones)
      .catch((e) => setSinOpciones(formatApiError(e, "No se pudieron cargar los proyectos y clientes.")));
    void opcionesServicio(token).then(setServicios);
  }, [token]);
  useEffect(cargarOpciones, [cargarOpciones]);

  const auto = useAutoguardado<DocumentoDatos>({
    payload: datos,
    base: id ? inicial : DOCUMENTO_VACIO,
    habilitado: Boolean(id) && !falta,
    guardar: async (cambios) => {
      if (id) await guardarDocumento(token, id, cambios);
    },
  });

  // Uno nuevo: se retoma lo que se quedó sin guardar, salvo que venga copiado o ya ligado.
  const enBlanco = JSON.stringify(inicial) === JSON.stringify(DOCUMENTO_VACIO);
  useEffect(() => {
    if (id || !enBlanco) return;
    const previo = leerSinGuardar();
    if (previo) {
      setDatos(previo);
      setRetomado(true);
    }
  }, [id, enBlanco]);
  useEffect(() => {
    if (!id && (datos.titulo.trim() || datos.cuerpo.trim())) ponerSinGuardar(datos);
  }, [id, datos]);

  const { ocupado, emitir, eliminar, dialogo } = useAccionesDeDocumento(token, (que) => {
    if (que === "eliminado") router.push("/erp/documentos");
    else return onCambio?.();
  });

  const poner = <K extends keyof DocumentoDatos>(k: K, v: DocumentoDatos[K]) => setDatos((d) => ({ ...d, [k]: v }));
  const elegirDestino = (destino: DestinoDocumento) =>
    setDatos((d) => (d.destino === destino ? d : { ...d, destino, proyectoId: null, servicioClienteId: null, servicioTicketId: null, clienteFinalId: null }));
  const deCero = () => {
    ponerSinGuardar(null);
    setDatos(DOCUMENTO_VACIO);
    setRetomado(false);
  };

  // ── Apartado y viñeta, sin saberse los signos ───────────────────────────
  const texto = useRef<HTMLTextAreaElement>(null);
  const marcar = useRef<{ inicio: number; fin: number } | null>(null);
  const signo = (cual: "## " | "- ") => {
    const el = texto.current;
    aplicar(conSigno(datos.cuerpo, el?.selectionStart ?? datos.cuerpo.length, el?.selectionEnd ?? datos.cuerpo.length, cual));
  };
  const aplicar = (r: { texto: string; inicio: number; fin: number }) => {
    marcar.current = { inicio: r.inicio, fin: r.fin };
    poner("cuerpo", r.texto);
  };
  useLayoutEffect(() => {
    if (!marcar.current || !texto.current) return;
    texto.current.focus();
    texto.current.setSelectionRange(marcar.current.inicio, marcar.current.fin);
    marcar.current = null;
  }, [datos.cuerpo]);

  const crear = async () => {
    if (falta || creando) return;
    setCreando(true);
    try {
      const r = await crearDocumento(token, datos);
      ponerSinGuardar(null);
      auto.fijarBase(datos);
      toast.success(`${r.folio} guardado como borrador.`);
      router.replace(`/erp/documentos/${r.id}`);
    } catch (e) {
      toast.error({ message: formatApiError(e, "No se pudo guardar.") });
      setCreando(false);
    }
  };

  const verPdf = async () => {
    if (falta || armando) return;
    setArmando(true);
    try {
      await abrirBlob(() => vistaPreviaDocumento(token, { ...datos, folio: ficha?.folio }), `${ficha?.folio ?? "vista-previa"}.pdf`, "application/pdf");
    } catch (e) {
      toast.error({ message: formatApiError(e, "No se pudo armar el PDF.") });
    } finally {
      setArmando(false);
    }
  };

  // ── Lo que se ve ────────────────────────────────────────────────────────
  const proyectos = conElActual(
    opciones?.proyectos,
    datos.proyectoId,
    ficha?.proyecto && ficha.proyecto.id === datos.proyectoId ? { id: ficha.proyecto.id, titulo: ficha.proyecto.title, cliente: null, terminado: false } : null,
  );
  const finales = conElActual(
    opciones?.clientesFinales,
    datos.clienteFinalId,
    ficha?.clienteFinal?.id === datos.clienteFinalId ? (ficha?.clienteFinal ?? null) : null,
  );
  const deServicio = conElActual(
    servicios?.clientes,
    datos.servicioClienteId,
    ficha && datos.servicioClienteId && ficha.servicioClienteId === datos.servicioClienteId ? { id: datos.servicioClienteId, nombre: ligaDe(ficha) } : null,
  );
  const tickets = (servicios?.tickets ?? []).filter((t) => t.clienteId === datos.servicioClienteId);
  const noSeGuarda = falta ? `Falta: ${falta}.` : null;

  const estado = !id ? (
    <span className={s.guardado}>{noSeGuarda ?? "Listo para guardar."}</span>
  ) : noSeGuarda && auto.hayPendientes() ? (
    <span className={s.guardado} data-mal="">
      {noSeGuarda} Así no se guarda.
    </span>
  ) : auto.estado === "error" ? (
    <span className={s.guardado} data-mal="" role="alert">
      {auto.error} <LinkButton onClick={() => void auto.guardarAhora()}>Reintentar</LinkButton>
    </span>
  ) : auto.estado === "guardando" || auto.estado === "pendiente" ? (
    <span className={s.guardado}>Guardando…</span>
  ) : (
    <span className={s.guardado}>
      <SavedStatus>{auto.guardadoEn ? `Guardado a las ${HORA.format(auto.guardadoEn)}` : "Todo guardado"}</SavedStatus>
    </span>
  );
  const principal = id ? (
    <Button
      variant="primary"
      iconStart={<Ico nombre="check" />}
      disabled={Boolean(falta)}
      loading={ocupado === "emitir"}
      onClick={() => emitir(ficha!, auto.guardarAhora)}
    >
      Emitir
    </Button>
  ) : (
    <Button variant="primary" disabled={Boolean(falta)} loading={creando} onClick={() => void crear()}>
      Guardar borrador
    </Button>
  );

  return (
    <ModulePage
      card={false}
      title={ficha ? ficha.folio : "Nuevo documento"}
      back={{ href: "/erp/documentos", label: "Documentos" }}
      meta={
        <>
          {ficha ? (
            <Badge tone="warning" dot>
              Borrador
            </Badge>
          ) : null}
          <span aria-live="polite">{estado}</span>
        </>
      }
      secondaryActions={
        <>
          {ficha?.acceso?.eliminar ? (
            <Button variant="danger-ghost" disabled={Boolean(ocupado)} loading={ocupado === "eliminar"} onClick={() => eliminar(ficha)}>
              Borrar
            </Button>
          ) : null}
          <Button iconStart={<Ico nombre="pdf" />} disabled={Boolean(falta)} loading={armando} onClick={() => void verPdf()}>
            Ver el PDF
          </Button>
        </>
      }
      primaryAction={principal}
      before={
        deOtro || retomado || sinOpciones ? (
          <>
            {deOtro ? <Alert tone="info">Es una copia de {deOtro}. Al guardarla toma su propio folio.</Alert> : null}
            {retomado ? (
              <Alert tone="info" action={<LinkButton onClick={deCero}>Empezar de cero</LinkButton>}>
                Seguimos con lo que llevabas escrito y no se había guardado.
              </Alert>
            ) : null}
            {sinOpciones ? (
              <Alert tone="danger" role="alert" action={<LinkButton onClick={cargarOpciones}>Reintentar</LinkButton>}>
                {sinOpciones}
              </Alert>
            ) : null}
          </>
        ) : null
      }
    >
      <div className={s.editor}>
        <div className={s.formulario}>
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
              <Input
                value={datos.titulo}
                maxLength={220}
                autoFocus={!id}
                placeholder="Carta de entrega de obra"
                onChange={(e) => poner("titulo", e.target.value)}
              />
            </Field>
          </div>

          <Field label="De qué es" required>
            <div className={s.destinos} role="group" aria-label="De qué es">
              {DESTINOS_DOCUMENTO.map((d) => (
                <FilterChip
                  key={d}
                  active={datos.destino === d}
                  disabled={d === "SERVICIO" && !servicios && datos.destino !== "SERVICIO"}
                  title={d === "SERVICIO" && !servicios ? "Tu perfil no abre Servicios" : undefined}
                  onClick={() => elegirDestino(d)}
                >
                  {NOMBRE_DESTINO[d]}
                </FilterChip>
              ))}
            </div>
          </Field>

          {datos.destino === "PROYECTO" ? (
            <Field label="Proyecto" required>
              <Select value={datos.proyectoId ?? ""} onChange={(e) => poner("proyectoId", Number(e.target.value) || null)}>
                <option value="">{opciones ? "Elige el proyecto" : "Cargando…"}</option>
                {proyectos.map((p) => (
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
                  onChange={(e) => setDatos((d) => ({ ...d, servicioClienteId: Number(e.target.value) || null, servicioTicketId: null }))}
                >
                  <option value="">Elige el cliente</option>
                  {deServicio.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Ticket" optional>
                <Select
                  value={datos.servicioTicketId ?? ""}
                  disabled={!tickets.length}
                  onChange={(e) => poner("servicioTicketId", Number(e.target.value) || null)}
                >
                  <option value="">{tickets.length ? "Sin ticket" : "Sin tickets abiertos"}</option>
                  {tickets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.folio} · {t.titulo}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}
          {datos.destino === "OPERATIVO" ? (
            <Field label="Cliente final" required hint={opciones && !finales.length ? "Todavía no hay ninguno: dalo de alta en Clientes finales." : undefined}>
              <Select value={datos.clienteFinalId ?? ""} onChange={(e) => poner("clienteFinalId", Number(e.target.value) || null)}>
                <option value="">{opciones ? "Elige el cliente final" : "Cargando…"}</option>
                {finales.map((c) => (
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
              <Input value={datos.atencion} maxLength={180} onChange={(e) => poner("atencion", e.target.value)} />
            </Field>
          </div>

          <div className={s.destinos} role="group" aria-label="Formato del renglón">
            <Button size="sm" onClick={() => signo("## ")}>
              Apartado
            </Button>
            <Button size="sm" onClick={() => signo("- ")}>
              Viñeta
            </Button>
          </div>
          <Field label="Contenido" required hint="Un renglón en blanco separa los párrafos.">
            <Textarea
              ref={texto}
              className={s.cuerpo}
              rows={14}
              value={datos.cuerpo}
              maxLength={40000}
              onChange={(e) => poner("cuerpo", e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                const r = enterEnVineta(datos.cuerpo, e.currentTarget.selectionStart, e.currentTarget.selectionEnd);
                if (!r) return;
                e.preventDefault();
                aplicar(r);
              }}
            />
          </Field>
          <div className={s.pie}>
            {estado}
            {principal}
          </div>
        </div>

        <section className={s.previa} aria-label="Cómo va quedando">
          <div className={s.cabeza}>
            <h2 className={s.subtitulo}>Así va quedando</h2>
          </div>
          <Hoja
            folio={ficha?.folio ?? "DOC-NUEVO"}
            borrador
            fecha={new Date()}
            destinatario={datos.destinatario}
            atencion={datos.atencion}
            titulo={datos.titulo}
            cuerpo={datos.cuerpo}
            firma={ficha?.autor ?? { nombre: user?.nombre ?? "NEXARA" }}
            completa
          />
          <p className={s.pista}>El PDF lleva además la portada de las cotizaciones.</p>
        </section>
      </div>
      {dialogo}
    </ModulePage>
  );
}
