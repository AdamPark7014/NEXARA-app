"use client";

/**
 * Ticket de servicio: quién lo atiende, entrada y salida en sitio, fotos de antes y después,
 * resolución y visto bueno. Los pasos que no aplican al estado no se muestran; la API los valida igual.
 */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHead,
  Field,
  RecordPage,
  Select,
  SkeletonRows,
  Textarea,
  Timeline,
  TimelineItem,
  type RecordStep,
} from "@/components/base";
import { useUser } from "@/components/UserContext";
import { resolveAssetUrl } from "@/lib/evidence-display";
import {
  CATEGORIA_ETIQUETA,
  ESTADO_ETIQUETA,
  ESTADO_TONO,
  PRIORIDAD_ETIQUETA,
  PRIORIDAD_TONO,
  cuando,
  duracion,
  mensajeError,
  pesos,
  serviciosApi,
  ubicacion,
  type Persona,
  type TicketDetalle,
} from "@/lib/servicios-api";
import s from "../../servicios.module.css";

const EVENTO_ETIQUETA: Record<string, string> = {
  LEVANTADO: "Levantado",
  ASIGNADO: "Asignado",
  REASIGNADO: "Reasignado",
  ENTRADA: "Llegó al sitio",
  SALIDA: "Salió del sitio",
  FOTO_ANTES: "Foto de antes",
  FOTO_DESPUES: "Foto de después",
  RESUELTO: "Resuelto",
  CERRAR: "Cerrado por Nexara",
  CERRADO_CLIENTE: "Visto bueno del cliente",
  REABIERTO_CLIENTE: "El cliente no quedó conforme",
  REABRIR: "Reabierto",
  CANCELAR: "Cancelado",
};

function pasos(t: TicketDetalle): RecordStep[] {
  const orden = ["ABIERTO", "ASIGNADO", "EN_SITIO", "RESUELTO", "CERRADO"];
  const i = orden.indexOf(t.estado === "CANCELADO" ? "ABIERTO" : t.estado);
  const etiquetas = ["Levantado", "Asignado", "En sitio", "Resuelto", "Visto bueno"];
  return etiquetas.map((label, n) => ({
    id: orden[n],
    label,
    state: n < i || (n === i && t.estado === "CERRADO") ? "done" : n === i ? "current" : "pending",
  }));
}

export default function TicketServicio() {
  const { id: idTexto } = useParams<{ id: string }>();
  const id = Number(idTexto);
  const { token, user } = useUser();
  const [t, setT] = useState<TicketDetalle | null>(null);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [atiende, setAtiende] = useState("");
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState("");
  const [pide, setPide] = useState<null | "reabrir" | "cancelar">(null);

  const cargar = useCallback(async () => {
    if (!token || !Number.isFinite(id)) return;
    try {
      const d = await serviciosApi.ticket(token, id);
      setT(d);
      setAtiende(d.atiende ? String(d.atiende.id) : "");
      setError(null);
    } catch (e) {
      setError(mensajeError(e, "No se pudo abrir el ticket"));
    }
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => {
    if (token && t?.puedeGestionar && !personas.length) serviciosApi.personas(token).then(setPersonas).catch(() => setPersonas([]));
  }, [token, t?.puedeGestionar, personas.length]);

  async function hacer(clave: string, fn: () => Promise<unknown>, ok: string) {
    if (!token) return;
    setOcupado(clave);
    setError(null);
    try {
      await fn();
      setAviso(ok);
      setNota("");
      setMotivo("");
      setPide(null);
      await cargar();
    } catch (e) {
      setError(mensajeError(e, "No se pudo completar"));
    } finally {
      setOcupado(null);
    }
  }

  async function subir(momento: "ANTES" | "DESPUES", e: ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!archivos.length || !token) return;
    await hacer(
      `foto-${momento}`,
      async () => {
        for (const a of archivos) await serviciosApi.subirFoto(token, id, momento, a);
      },
      archivos.length === 1 ? "Foto subida." : `${archivos.length} fotos subidas.`,
    );
  }

  const migas = [{ label: "Servicios", href: "/erp/servicios" }];
  if (!t) {
    return (
      <RecordPage title={error ? "Ticket" : "Cargando…"} breadcrumbs={migas}>
        {error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={6} />}
      </RecordPage>
    );
  }

  const gestion = Boolean(t.puedeGestionar);
  const soyYo = t.atiende?.id === user?.id;
  const enSitio = Boolean(t.miVisitaAbierta);
  const vivo = !["CERRADO", "CANCELADO"].includes(t.estado);
  const antes = t.evidencias.filter((e) => e.momento === "ANTES");
  const despues = t.evidencias.filter((e) => e.momento === "DESPUES");
  const puedeResolver = (t.estado === "ASIGNADO" || t.estado === "EN_SITIO") && (gestion || soyYo);
  const fotosCompletas = antes.length > 0 && despues.length > 0;

  const columnaFotos = (momento: "ANTES" | "DESPUES", lista: typeof antes) => (
    <div className={s.fotoColumna}>
      <span className={s.fotoEtiqueta}>
        {momento === "ANTES" ? "Antes" : "Después"} {lista.length ? <Badge tone="success">{lista.length}</Badge> : <Badge tone="warning">Falta</Badge>}
      </span>
      <div className={s.miniaturas}>
        {lista.map((f) => (
          <a key={f.id} href={resolveAssetUrl(f.url)} target="_blank" rel="noreferrer" className={s.miniatura} title={`${momento === "ANTES" ? "Antes" : "Después"} · ${cuando(f.creado)}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={resolveAssetUrl(f.url)} alt={`Foto de ${momento === "ANTES" ? "antes" : "después"} del ${t.folio}`} loading="lazy" />
          </a>
        ))}
        {vivo && (gestion || soyYo) ? (
          <label className={s.subir} style={{ position: "relative" }}>
            {ocupado === `foto-${momento}` ? "Subiendo…" : "+ Foto"}
            <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => void subir(momento, e)} disabled={Boolean(ocupado)} />
          </label>
        ) : null}
      </div>
    </div>
  );

  return (
    <RecordPage
      breadcrumbs={[...migas, { label: t.cliente.nombre, href: gestion ? `/erp/servicios/${t.cliente.id}` : undefined }, { label: t.folio }]}
      icon={<ConfirmationNumberOutlinedIcon aria-hidden />}
      code={t.folio}
      status={t.estado}
      statusLabel={ESTADO_ETIQUETA[t.estado]}
      statusTone={ESTADO_TONO[t.estado]}
      badges={<Badge tone={PRIORIDAD_TONO[t.prioridad]}>{PRIORIDAD_ETIQUETA[t.prioridad]}</Badge>}
      title={t.titulo}
      meta={[
        { label: t.sucursal ? `${t.sucursal.clave ? `${t.sucursal.clave} · ` : ""}${t.sucursal.nombre}` : t.cliente.nombre },
        { label: CATEGORIA_ETIQUETA[t.categoria] },
        { label: `Levantó ${t.levantadoPor ?? "—"} ${cuando(t.creado)}` },
      ]}
      steps={t.estado === "CANCELADO" ? undefined : pasos(t)}
      facts={[
        { label: "Atiende", value: t.atiende?.nombre ?? "Sin asignar" },
        { label: "Tiempo en sitio", value: duracion(t.minutosEnSitio), hint: t.visitas.length ? `${t.visitas.length} visita${t.visitas.length === 1 ? "" : "s"}` : undefined },
        ...(t.sucursal?.direccion ? [{ label: "Dirección", value: [t.sucursal.direccion, t.sucursal.ciudad].filter(Boolean).join(", ") }] : []),
        ...(t.calificacion ? [{ label: "Calificación", value: `${t.calificacion} de 5` }] : []),
      ]}
      factsTitle="Datos"
      aside={
        t.viaticos.length ? (
          <Card>
            <CardHead title="Viáticos del ticket" />
            <ul className={s.lista}>
              {t.viaticos.map((v) => (
                <li key={v.id} className={s.listaFila} style={{ paddingInline: 0 }}>
                  <span>{v.persona}</span>
                  <span className={s.fila}>
                    <strong>{pesos(v.monto)}</strong>
                    <Badge tone={v.estatus === "Pendiente" ? "warning" : "success"}>{v.estatus}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null
      }
    >
      {aviso ? (
        <Alert tone="success" role="status" onDismiss={() => setAviso(null)}>
          {aviso}
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {t.descripcion ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{t.descripcion}</p> : null}

      {gestion && ["ABIERTO", "ASIGNADO"].includes(t.estado) ? (
        <div className={s.formulario}>
          <Field label={t.atiende ? "Reasignar" : "¿Quién lo atiende?"}>
            <div className={s.fila}>
              <Select value={atiende} onChange={(e) => setAtiende(e.target.value)} style={{ flex: "1 1 220px" }}>
                <option value="">Elige a la persona</option>
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </Select>
              <Button
                variant="primary"
                disabled={!atiende || atiende === String(t.atiende?.id ?? "")}
                loading={ocupado === "asignar"}
                onClick={() => void hacer("asignar", () => serviciosApi.asignar(token!, id, Number(atiende)), "Ticket asignado.")}
              >
                Asignar
              </Button>
            </div>
          </Field>
        </div>
      ) : null}

      {soyYo && t.estado === "ASIGNADO" && !enSitio ? (
        <div className={s.formulario}>
          <CardHead title="¿Ya llegaste?" subtitle="Registra tu entrada al llegar al sitio; se guarda tu ubicación." />
          <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
            <Button
              variant="primary"
              loading={ocupado === "entrada"}
              onClick={() => void hacer("entrada", async () => serviciosApi.entrada(token!, id, await ubicacion()), "Entrada registrada.")}
            >
              Registrar entrada
            </Button>
          </div>
        </div>
      ) : null}

      <Card>
        <CardHead title="Evidencias" subtitle={fotosCompletas ? "Antes y después completos" : "Para resolver se necesitan fotos de antes y de después"} />
        <div className={s.fotos}>
          {columnaFotos("ANTES", antes)}
          {columnaFotos("DESPUES", despues)}
        </div>
      </Card>

      {puedeResolver ? (
        <div className={s.formulario}>
          <Field label="¿Qué se hizo?" hint={fotosCompletas ? undefined : "Antes sube las fotos de antes y de después"}>
            <Textarea rows={3} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={600} placeholder="Se cambió el cable de red de la caja 2 y quedó cobrando." />
          </Field>
          <div className={s.acciones}>
            {soyYo && enSitio ? (
              <Button
                variant="secondary"
                loading={ocupado === "salida"}
                onClick={() => void hacer("salida", async () => serviciosApi.salida(token!, id, { ...(await ubicacion()), nota, resuelto: false }), "Salida registrada; el ticket sigue abierto.")}
              >
                Salir sin resolver
              </Button>
            ) : null}
            <Button
              variant="primary"
              disabled={!fotosCompletas || !nota.trim()}
              loading={ocupado === "resolver"}
              onClick={() =>
                void hacer(
                  "resolver",
                  async () =>
                    soyYo && enSitio
                      ? serviciosApi.salida(token!, id, { ...(await ubicacion()), nota, resuelto: true })
                      : serviciosApi.resolver(token!, id, nota),
                  "Resuelto. Falta el visto bueno del cliente.",
                )
              }
            >
              {soyYo && enSitio ? "Salir y dejar resuelto" : "Marcar resuelto"}
            </Button>
          </div>
        </div>
      ) : null}

      {t.resolucion ? (
        <Card>
          <CardHead title="Resolución" subtitle={t.resueltoEn ? cuando(t.resueltoEn) : undefined} />
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{t.resolucion}</p>
          {t.comentarioCliente ? <p className={s.tenue}>Cliente: «{t.comentarioCliente}»</p> : null}
        </Card>
      ) : null}
      {t.canceladoMotivo ? <Alert tone="neutral" title="Cancelado">{t.canceladoMotivo}</Alert> : null}

      {gestion && (t.estado === "RESUELTO" || t.estado === "CERRADO" || ["ABIERTO", "ASIGNADO"].includes(t.estado)) ? (
        <div className={s.bloque}>
          {pide ? (
            <div className={s.formulario}>
              <Field label={pide === "reabrir" ? "¿Por qué se reabre?" : "¿Por qué se cancela?"} required>
                <Textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={400} />
              </Field>
              <div className={s.acciones}>
                <Button variant="ghost" onClick={() => setPide(null)}>
                  No
                </Button>
                <Button
                  variant={pide === "cancelar" ? "danger" : "primary"}
                  disabled={!motivo.trim()}
                  loading={ocupado === pide}
                  onClick={() => void hacer(pide, () => serviciosApi.accion(token!, id, pide, motivo), pide === "reabrir" ? "Ticket reabierto." : "Ticket cancelado.")}
                >
                  {pide === "reabrir" ? "Reabrir" : "Cancelar ticket"}
                </Button>
              </div>
            </div>
          ) : (
            <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
              {t.estado === "RESUELTO" ? (
                <Button variant="secondary" loading={ocupado === "cerrar"} onClick={() => void hacer("cerrar", () => serviciosApi.accion(token!, id, "cerrar"), "Ticket cerrado.")}>
                  Cerrar sin esperar al cliente
                </Button>
              ) : null}
              {t.estado === "RESUELTO" || t.estado === "CERRADO" ? (
                <Button variant="ghost" onClick={() => setPide("reabrir")}>
                  Reabrir
                </Button>
              ) : null}
              {["ABIERTO", "ASIGNADO"].includes(t.estado) ? (
                <Button variant="danger-ghost" onClick={() => setPide("cancelar")}>
                  Cancelar ticket
                </Button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <Card>
        <CardHead title="Historial" />
        <Timeline>
          {t.eventos.map((e, i) => (
            <TimelineItem
              key={i}
              state={e.tipo === "CANCELAR" || e.tipo === "REABIERTO_CLIENTE" ? "danger" : e.tipo === "CERRAR" || e.tipo === "CERRADO_CLIENTE" || e.tipo === "RESUELTO" ? "done" : "default"}
              title={EVENTO_ETIQUETA[e.tipo] ?? e.tipo}
              meta={`${e.autor ?? ""} · ${cuando(e.fecha)}`}
              note={e.detalle ?? undefined}
            />
          ))}
        </Timeline>
        {t.visitas.length ? (
          <ul className={s.lista}>
            {t.visitas.map((v) => (
              <li key={v.id} className={s.listaFila} style={{ paddingInline: 0 }}>
                <span>
                  {v.persona} · {cuando(v.entrada)} {v.salida ? `a ${cuando(v.salida)}` : "· sigue en sitio"}
                </span>
                <span className={s.tenue}>{duracion(v.minutos)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      {gestion ? (
        <p className={s.tenue} style={{ margin: 0 }}>
          <Link href={`/erp/servicios/${t.cliente.id}`}>Ver todos los tickets de {t.cliente.nombre}</Link>
        </p>
      ) : null}
    </RecordPage>
  );
}
