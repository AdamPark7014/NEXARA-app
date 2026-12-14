"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, ButtonLink, Historial } from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import DialogoMasivo from "@/components/cotizaciones/DialogoMasivo";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import {
  actualizarCotizacion,
  costosDeHoyDeCotizacion,
  enviarCotizacion,
  formatoMoneda,
  obtenerCotizacion,
  refoliarCotizacion,
  urlPdfCotizacion,
  urlPdfCotizacionInterno,
  type CostoDeHoy,
  type CotizacionDetalle,
  type CotizacionRow,
} from "@/lib/cotizaciones-api";
import {
  desgloseDeTotal,
  etapasDe,
  faltasParaEnviar,
  formaDePago,
  indicadoresDe,
  planDeAcciones,
  renglonesDe,
  responsableDe,
  tiempoDeEntrega,
  type AccionDeDetalle,
} from "@/lib/cotizaciones-detalle";
import { fechaLarga, leerOrdenDeLista, seguimientoDe, tonoDeEstado, vecinosEnLista } from "@/lib/cotizaciones-lista";
import { esCorreo, unidadParaCantidad } from "@/lib/cotizacion-documento";
import { folioCorto } from "@/lib/cotizacion-folio";
import { formatApiError } from "@/lib/erp-api";
import { triggerFileDownload } from "@/lib/file-download";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import { conRegreso, useRegreso } from "@/lib/regreso";
import { avisarCotizacionGuardada } from "./eventos";
import { DialogoGanada, DialogoPerdida } from "../_editor/ComoTermino";
import DialogoEnvio from "../_editor/DialogoEnvio";
import MandarA from "./MandarA";
import s from "./detalle.module.css";

type Dialogo = null | "enviar" | "ganada" | "perdida" | "pasar" | "revisar" | "descartar" | "mandar";

const ETIQUETA: Record<AccionDeDetalle, string> = {
  enviar: "Enviar al cliente",
  editar: "Editar",
  pdf: "PDF para el cliente",
  "pdf-interno": "PDF interno",
  retomar: "Retomar como borrador",
  revision: "Crear revisión",
  pasar: "Pasar a un compañero",
  revisar: "Marcar como revisada",
  descartar: "Descartar",
  ganada: "La ganamos",
  perdida: "La perdimos",
  proyecto: "Ver el proyecto",
  editor: "Abrir el editor",
};

/** En el teléfono el botón comparte el renglón con el primario y el menú (≈ 130 px): una palabra, el nombre completo va en `aria-label`. */
const ETIQUETA_TELEFONO: Partial<Record<AccionDeDetalle, string>> = {
  pdf: "PDF",
  retomar: "Retomar",
  pasar: "Pasar",
  revisar: "Revisada",
  revision: "Revisión",
};

const ICONO: Partial<Record<AccionDeDetalle, Parameters<typeof Ico>[0]["nombre"]>> = {
  enviar: "send",
  editar: "pencil",
  pdf: "pdf",
  "pdf-interno": "pdf",
  retomar: "pencil",
  revision: "copy",
  pasar: "user",
  revisar: "eye",
  descartar: "ban",
  ganada: "trophy",
  proyecto: "folder",
  editor: "pencil",
};

/** Lo que falta para enviar, dicho como una tarea y con el nombre del cliente a la vista. */
function explicarFalta(falta: string, cliente: string): string {
  if (falta === "elegir o crear el cliente") return `vincula «${cliente}» a un cliente de Clientes (elígelo o créalo en Editar)`;
  if (falta === "el cliente") return "pon el cliente";
  if (falta === "al menos una partida") return "agrega al menos una partida";
  return falta;
}

/**
 * Una cotización de Core, de un vistazo (dirección visual v2). Arriba: folio, cliente y estado; los botones del flujo
 * y las etapas reales; debajo, el total y los datos para decidir, las partidas y, a un lado, el historial.
 * Editar partidas o cualquier campo abre el editor de siempre (`?editar=1`): aquí no se escribe nada de la propuesta.
 * Nada de lo que se pinta se inventa: lo que la API no trae (cliente al corriente, meta de margen) no aparece.
 */
export default function DetalleCotizacion({
  detalle,
  alActualizar,
}: {
  detalle: CotizacionDetalle;
  /** Lo que devolvió la API tras una acción (gana, retoma, envía…). */
  alActualizar: (d: CotizacionDetalle) => void;
}) {
  const router = useRouter();
  const { token, user } = useUser();
  const veCostos = hasPermission(user, PERMISSIONS.COTIZACIONES_ACCESS);
  const regreso = useRegreso({ href: "/erp/cotizaciones", label: "Cotizaciones" });
  const movil = useAnchoMenorQue(721);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ocupado, setOcupado] = useState<AccionDeDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [costos, setCostos] = useState<Record<number, CostoDeHoy> | null>(null);
  const [vecinos, setVecinos] = useState<ReturnType<typeof vecinosEnLista>>(null);

  const id = detalle.id;
  const hrefEditor = conRegreso(`/erp/cotizaciones/${id}?editar=1`, `/erp/cotizaciones/${id}`);

  // «3 de 10»: solo si se llegó desde la lista (el orden se guardó en la pestaña); por enlace directo no hay vecinos.
  useEffect(() => setVecinos(vecinosEnLista(id, leerOrdenDeLista())), [id]);

  // Lo que cuesta distinto hoy en CT, solo para quien ve costos. Si falla, la pantalla sigue sin ese aviso.
  useEffect(() => {
    if (!token || !veCostos || detalle.estado === "APROBADA") return;
    let vivo = true;
    costosDeHoyDeCotizacion(token, id)
      .then((c) => vivo && setCostos(c))
      .catch(() => vivo && setCostos(null));
    return () => {
      vivo = false;
    };
  }, [token, veCostos, id, detalle.estado]);

  const faltas = useMemo(() => faltasParaEnviar(detalle), [detalle]);
  const lista = detalle.estado !== "BORRADOR" || faltas.length === 0;
  const plan = useMemo(() => {
    const base = planDeAcciones(detalle, veCostos);
    // Un borrador al que le falta algo no se envía: lo siguiente lógico es seguir editándolo.
    if (detalle.estado === "BORRADOR" && !lista) {
      return { ...base, principal: "editar" as const, secundarias: ["enviar", "pdf"] as AccionDeDetalle[] };
    }
    return base;
  }, [detalle, veCostos, lista]);

  const etapas = useMemo(() => etapasDe(detalle), [detalle]);
  const indiceActual = Math.max(0, etapas.findIndex((e) => e.estado === "actual" || e.estado === "mala"));
  const pasoActual = `Paso ${indiceActual + 1} de ${etapas.length} · ${etapas[indiceActual]?.label ?? ""}`;
  const renglones = useMemo(() => renglonesDe(detalle.items, costos), [detalle.items, costos]);
  const desglose = useMemo(() => desgloseDeTotal(detalle), [detalle]);
  const indicadores = useMemo(() => indicadoresDe(detalle, costos), [detalle, costos]);
  const seguimiento = useMemo(
    () => seguimientoDe({ ...detalle, proyectoId: detalle.hilo?.proyecto?.id ?? null, updatedAt: detalle.updatedAt ?? null }),
    [detalle],
  );
  const responsable = responsableDe(detalle);
  const moneda = detalle.currency || "MXN";
  const pago = formaDePago(detalle);
  const entrega = tiempoDeEntrega(detalle);
  const vigencia = fechaLarga(detalle.validUntil);
  const cliente = detalle.clientCompany?.trim() || detalle.clientName?.trim() || "Sin cliente";
  const filaParaDialogos = useMemo(() => ({ id, folio: detalle.folio, estado: detalle.estado }) as unknown as CotizacionRow, [id, detalle.folio, detalle.estado]);

  const recargar = useCallback(async () => {
    if (!token) return;
    alActualizar(await obtenerCotizacion(token, id));
    avisarCotizacionGuardada(id);
  }, [token, id, alActualizar]);

  async function correr(accion: AccionDeDetalle, hacer: () => Promise<unknown>, falla: string) {
    setError(null);
    setOcupado(accion);
    try {
      await hacer();
    } catch (e) {
      setError(formatApiError(e, falla));
    } finally {
      setOcupado(null);
    }
  }

  const descargar = (interno: boolean) =>
    correr(
      interno ? "pdf-interno" : "pdf",
      () =>
        triggerFileDownload(interno ? urlPdfCotizacionInterno(id) : urlPdfCotizacion(id), `${detalle.folio}${interno ? "-interno" : ""}.pdf`, {
          authToken: token ?? undefined,
          mimeType: "application/pdf",
        }),
      "No se pudo descargar el PDF",
    );

  // Retomar o crear revisión: la API guarda la versión que vio el cliente y la deja como borrador; se sigue en el editor.
  const retomar = (accion: "retomar" | "revision") =>
    correr(
      accion,
      async () => {
        if (!token) return;
        await actualizarCotizacion(token, id, { status: "BORRADOR" });
        avisarCotizacionGuardada(id);
        toast.success("La versión enviada quedó guardada y ya puedes editar.");
        router.push(hrefEditor);
      },
      "No se pudo retomar la cotización",
    );

  const asignarFolio = () =>
    correr(
      "editar",
      async () => {
        if (!token) return;
        alActualizar(await refoliarCotizacion(token, id));
        toast.success("Folio asignado con nomenclatura.");
      },
      "No se pudo asignar el folio",
    );

  function ejecutar(accion: AccionDeDetalle) {
    switch (accion) {
      case "enviar":
        return setDialogo("enviar");
      case "editar":
      case "editor":
        return router.push(hrefEditor);
      case "pdf":
        return void descargar(false);
      case "pdf-interno":
        return void descargar(true);
      case "retomar":
      case "revision":
        return void retomar(accion);
      case "pasar":
      case "revisar":
      case "descartar":
      case "ganada":
      case "perdida":
        return setDialogo(accion);
      case "proyecto":
        return detalle.hilo?.proyecto ? router.push(`/erp/proyectos/${detalle.hilo.proyecto.id}`) : undefined;
    }
  }

  const etiquetaDe = (a: AccionDeDetalle) => (a === "revision" ? `Crear revisión R${(detalle.revision || 1) + 1}` : ETIQUETA[a]);
  const icono = (a: AccionDeDetalle) => (ICONO[a] ? <Ico nombre={ICONO[a]!} size={16} /> : null);
  const inhabilitada = (a: AccionDeDetalle) => a === "enviar" && !lista;
  const peligrosa = (a: AccionDeDetalle) => a === "perdida" || a === "descartar";

  // En el teléfono caben el primario, un secundario y el menú: lo demás pasa al menú «Más acciones».
  const todos = [plan.principal, ...plan.secundarias];
  const botones = movil ? todos.slice(0, 2) : todos;
  const enMenu = movil ? [...todos.slice(2), ...plan.menu] : plan.menu;

  return (
    <div className={s.pagina}>
      <header className={s.cabeza}>
        <ButtonLink href={regreso.href} variant="secondary" icon className={s.cuadrado} aria-label={`Volver a ${regreso.label.toLowerCase()}`} title={regreso.label}>
          <Ico nombre="left" size={16} />
        </ButtonLink>
        <h1 className={s.titulo}>
          <span className={s.folio} title={detalle.folio}>{folioCorto(detalle.folio)}</span>
          <span className={s.punto}> · </span>
          <span className={s.cliente}>{cliente}</span>
        </h1>
        <span className="nx-chip" data-tone={tonoDeEstado(detalle.estado)}>
          <i />
          {detalle.estadoEtiqueta}
        </span>
        <span className={s.espacio} />
        {vecinos ? (
          <span className={s.vecinos}>
            <span className="nx-tnum">
              {vecinos.posicion} de {vecinos.total}
            </span>
            <ButtonLink
              href={vecinos.anterior ? `/erp/cotizaciones/${vecinos.anterior}` : "#"}
              variant="secondary"
              icon
              className={s.cuadrado}
              aria-label="Cotización anterior"
              aria-disabled={!vecinos.anterior}
              tabIndex={vecinos.anterior ? 0 : -1}
              style={vecinos.anterior ? undefined : { pointerEvents: "none", opacity: 0.45 }}
            >
              <Ico nombre="up" size={16} />
            </ButtonLink>
            <ButtonLink
              href={vecinos.siguiente ? `/erp/cotizaciones/${vecinos.siguiente}` : "#"}
              variant="secondary"
              icon
              className={s.cuadrado}
              aria-label="Cotización siguiente"
              aria-disabled={!vecinos.siguiente}
              tabIndex={vecinos.siguiente ? 0 : -1}
              style={vecinos.siguiente ? undefined : { pointerEvents: "none", opacity: 0.45 }}
            >
              <Ico nombre="down" size={16} />
            </ButtonLink>
          </span>
        ) : null}
      </header>

      <div className={s.acciones}>
        {botones.map((a, i) => (
          <Button
            key={a}
            variant={i === 0 ? "primary" : peligrosa(a) ? "danger-ghost" : "secondary"}
            iconStart={icono(a)}
            loading={ocupado === a}
            disabled={Boolean(ocupado) || inhabilitada(a)}
            onClick={() => ejecutar(a)}
            aria-describedby={inhabilitada(a) ? "falta-para-enviar" : undefined}
            aria-label={movil && ETIQUETA_TELEFONO[a] ? etiquetaDe(a) : undefined}
            title={movil && ETIQUETA_TELEFONO[a] ? etiquetaDe(a) : undefined}
          >
            {movil && ETIQUETA_TELEFONO[a] ? ETIQUETA_TELEFONO[a] : etiquetaDe(a)}
          </Button>
        ))}
        {/* «Mandar a…» siempre está: Cotizaciones es solo para borradores (paquete C, 14-12). */}
        {(
          <Desplegable
            etiqueta="Más acciones"
            tituloBoton="Más acciones"
            boton={<Ico nombre="more" size={18} />}
            claseBoton={s.botonMas}
          >
            {(cerrar) => [
              <OpcionDeMenu
                key="mandar"
                icono={<Ico nombre="send" size={16} />}
                onClick={() => {
                  cerrar();
                  setDialogo("mandar");
                }}
              >
                Mandar a proyecto, servicio o cliente final
              </OpcionDeMenu>,
              ...enMenu.map((a) => (
                <OpcionDeMenu
                  key={a}
                  icono={icono(a)}
                  peligro={peligrosa(a)}
                  onClick={() => {
                    cerrar();
                    ejecutar(a);
                  }}
                >
                  {etiquetaDe(a)}
                </OpcionDeMenu>
              )),
            ]}
          </Desplegable>
        )}
        {movil ? (
          <div className={s.pasos} role="group" aria-label={`Etapas: ${pasoActual}`}>
            <ol className={s.pasosBarras}>
              {etapas.map((e) => (
                <li key={e.id} className={s.pasoBarra} data-estado={e.estado} aria-current={e.estado === "actual" ? "step" : undefined}>
                  <span className="ui-sr-only">{e.label}</span>
                </li>
              ))}
            </ol>
            <span className={s.pasoTexto}>{pasoActual}</span>
          </div>
        ) : (
          <ol className={s.etapas} aria-label="Etapas" data-scroll-x tabIndex={0}>
            {etapas.map((e) => (
              <li key={e.id} className={s.etapa} data-estado={e.estado} aria-current={e.estado === "actual" ? "step" : undefined}>
                {e.estado === "hecha" ? <Ico nombre="check" size={13} strokeWidth={2.6} /> : null}
                {e.label}
              </li>
            ))}
          </ol>
        )}
        {detalle.estado === "BORRADOR" && !lista ? (
          <p id="falta-para-enviar" className={s.pista}>
            Para enviarla: {faltas.map((f) => explicarFalta(f, cliente)).join("; ")}.
          </p>
        ) : null}
      </div>

      <div className={s.avisos}>
        {error ? (
          <Alert tone="danger" role="alert" action={<Button size="sm" onClick={() => setError(null)}>Cerrar</Button>}>
            {error}
          </Alert>
        ) : null}
        {detalle.necesitaRefolio ? (
          <Alert
            tone="warning"
            action={
              <Button size="sm" disabled={Boolean(ocupado)} onClick={() => void asignarFolio()}>
                Asignar folio
              </Button>
            }
          >
            Este borrador trae un folio viejo (<strong>{detalle.folio}</strong>) que no dice de quién es. Al asignarle el folio con
            nomenclatura, el anterior queda en versiones.
          </Alert>
        ) : null}
        {detalle.asignadoA ? (
          <Alert tone="info">
            Le toca a <strong>{detalle.asignadoA.nombre}</strong>
            {detalle.asignadoA.puesto ? ` (${detalle.asignadoA.puesto})` : ""}
            {detalle.asignadoPor ? `, se la pasó ${detalle.asignadoPor.nombre}` : ""}.
            {detalle.asignadoNota ? ` «${detalle.asignadoNota}»` : ""}
          </Alert>
        ) : null}
        {detalle.estado === "RECHAZADA" && detalle.rejectedReason ? (
          <Alert tone="danger">
            {detalle.rejectedByName ? `${detalle.rejectedByName}: ` : "Motivo: "}
            {detalle.rejectedReason}
          </Alert>
        ) : null}
      </div>

      <div className={s.cuerpo}>
        <div className={s.principal}>
          <section className={`${s.tarjeta} ${s.resumen}`} aria-label="Resumen">
            <div className={s.importe}>
              <small>Total de la cotización</small>
              <div className={`${s.cifra} nx-tnum`}>{formatoMoneda(detalle.total, moneda)}</div>
              <span className={s.nota}>
                {moneda} · {desglose.conIva ? `IVA incluido (${formatoMoneda(desglose.iva, moneda)})` : "Sin IVA"}
              </span>
              {seguimiento.texto ? (
                <span className={`nx-chip ${s.fichaChip}`} data-tone={seguimiento.aviso ? "warn" : "neutral"}>
                  {seguimiento.reloj ? <Ico nombre="clock" size={12} /> : null}
                  {seguimiento.texto}
                </span>
              ) : null}
            </div>
            <dl className={s.campos}>
              <div className={s.campo}>
                <dt>Cliente</dt>
                <dd>
                  {cliente}
                  {detalle.clientName?.trim() && !detalle.salesClientId ? (
                    <span className="nx-chip" data-tone="warn" title="Todavía no está elegido de la lista de Clientes: hace falta para enviarla">
                      Sin vincular
                    </span>
                  ) : null}
                </dd>
              </div>
              {responsable ? (
                <div className={s.campo}>
                  <dt>Responsable</dt>
                  <dd>
                    <Persona nombre={responsable.nombre} avatarUrl={responsable.avatarUrl} />
                    {responsable.nombre}
                  </dd>
                </div>
              ) : null}
              {detalle.atencion?.trim() ? (
                <div className={s.campo}>
                  <dt>Contacto</dt>
                  <dd>{detalle.atencion.trim()}</dd>
                </div>
              ) : null}
              {vigencia ? (
                <div className={s.campo}>
                  <dt>Vigencia</dt>
                  <dd>Hasta el {vigencia}</dd>
                </div>
              ) : null}
              {pago ? (
                <div className={s.campo}>
                  <dt>Condiciones de pago</dt>
                  <dd>{pago}</dd>
                </div>
              ) : null}
              {entrega ? (
                <div className={s.campo}>
                  <dt>Entrega</dt>
                  <dd>{entrega}</dd>
                </div>
              ) : null}
              {detalle.projectName?.trim() ? (
                <div className={s.campo}>
                  <dt>Proyecto</dt>
                  <dd>{detalle.hilo?.proyecto ? <Link href={`/erp/proyectos/${detalle.hilo.proyecto.id}`}>{detalle.projectName.trim()}</Link> : detalle.projectName.trim()}</dd>
                </div>
              ) : null}
              {detalle.clientEmail && esCorreo(detalle.clientEmail) ? (
                <div className={s.campo}>
                  <dt>Correo</dt>
                  <dd>{detalle.clientEmail}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          {indicadores.length ? (
            <ul className={s.indicadores} aria-label="Indicadores">
              {indicadores.map((i) => (
                <li key={i.id} className={s.indicador}>
                  <span className={s.marca} data-tono={i.tono === "aviso" ? "aviso" : undefined} aria-hidden="true">
                    <Ico nombre={i.tono === "aviso" ? "alert" : "check"} size={14} strokeWidth={2.4} />
                  </span>
                  <span>
                    <b>{i.titulo}</b>
                    {i.texto}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          <section className={s.tarjeta} aria-label="Partidas">
            <div className={s.partidasCabeza}>
              <h2>Partidas · <span className="nx-tnum">{renglones.length}</span></h2>
              <span className={s.espacio} />
              {!detalle.bloqueada && detalle.estado === "BORRADOR" ? (
                <Link href={hrefEditor} className={s.enlaceAccion}>
                  <Ico nombre="pencil" size={14} />
                  Editar partidas
                </Link>
              ) : null}
            </div>
            {renglones.length ? (
              <>
              {/* Teléfono: una lista de filas (concepto, importe y «cantidad × precio»); la tabla se esconde. */}
              {movil ? (
              <ul className={s.partidasMovil} aria-label="Partidas">
                {renglones.map((r) => (
                  <li key={`m-${r.numero}-${r.concepto}`} className={s.pm}>
                    <span className={s.pmConcepto}>
                      {r.concepto}
                      {r.costoCambio ? (
                        <span className="nx-chip" data-tone="warn" style={{ marginLeft: 8 }}>
                          CT {r.costoCambio.diferencia >= 0 ? "+" : "−"}
                          {Math.round(Math.abs(r.costoCambio.diferencia) * 100)} %
                        </span>
                      ) : null}
                    </span>
                    <span className={`${s.pmImporte} nx-tnum`}>{formatoMoneda(r.importe, moneda)}</span>
                    <span className={`${s.pmDetalle} nx-tnum`}>
                      {r.cantidad.toLocaleString("es-MX")}
                      {r.unidad ? ` ${unidadParaCantidad(r.unidad, r.cantidad)}` : ""} × {formatoMoneda(r.precio, moneda)}
                    </span>
                  </li>
                ))}
              </ul>
              ) : (
              <table className={s.tablaPartidas}>
                <colgroup>
                  <col className={s.colNumero} />
                  <col />
                  <col className={s.colCant} />
                  <col className={s.colPrecio} />
                  <col className={s.colImporte} />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Concepto</th>
                    <th scope="col" className={s.num}>Cant.</th>
                    <th scope="col" className={s.num}>Precio</th>
                    <th scope="col" className={s.num}>Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {renglones.map((r) => (
                    <tr key={`${r.numero}-${r.concepto}`}>
                      <td data-col="numero" className={`${s.indice} nx-tnum`}>{r.numero}</td>
                      <td data-col="concepto">
                        <div className={s.concepto}>
                          <span>
                            {r.concepto}
                            {r.costoCambio ? (
                              <span className="nx-chip" data-tone="warn" style={{ marginLeft: 8 }} title="El costo de hoy en CT cambió contra el guardado">
                                CT {r.costoCambio.diferencia >= 0 ? "+" : "−"}
                                {Math.round(Math.abs(r.costoCambio.diferencia) * 100)} %
                              </span>
                            ) : null}
                          </span>
                          {r.detalle ? <small>{r.detalle}</small> : null}
                        </div>
                      </td>
                      <td data-col="cantidad" className={`${s.num} nx-tnum`}>
                        {r.cantidad.toLocaleString("es-MX")}
                        {r.unidad ? <span className={s.unidad}> {unidadParaCantidad(r.unidad, r.cantidad)}</span> : null}
                      </td>
                      <td data-col="precio" className={`${s.num} nx-tnum`}>{formatoMoneda(r.precio, moneda)}</td>
                      <td data-col="importe" className={`${s.num} ${s.importeFila} nx-tnum`}>{formatoMoneda(r.importe, moneda)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              )}
              </>
            ) : (
              <p className={s.nota} style={{ padding: "4px 20px 16px" }}>
                Todavía no tiene partidas.{" "}
                {detalle.estado === "BORRADOR" ? (
                  <Link href={hrefEditor} className={s.enlaceAccion}>Agregar partidas</Link>
                ) : null}
              </p>
            )}
            <div className={s.totales}>
              <dl className="nx-tnum">
                <dt>Subtotal</dt>
                <dd>{formatoMoneda(desglose.subtotal, moneda)}</dd>
                {/* Con el margen antes del IVA ya va dentro del subtotal: se dice cuánto es, no se suma otra vez. */}
                {desglose.margenIncluido ? (
                  <>
                    <dt className={s.incluye}>Incluye margen {desglose.margenIncluido.porcentaje} %</dt>
                    <dd className={s.incluye}>{formatoMoneda(desglose.margenIncluido.monto, moneda)}</dd>
                  </>
                ) : null}
                {desglose.descuento ? (
                  <>
                    <dt>Descuento</dt>
                    <dd>−{formatoMoneda(desglose.descuento, moneda)}</dd>
                  </>
                ) : null}
                {desglose.conIva ? (
                  <>
                    <dt>{desglose.tasaIva != null ? `IVA ${desglose.tasaIva} %` : "IVA"}</dt>
                    <dd>{formatoMoneda(desglose.iva, moneda)}</dd>
                  </>
                ) : null}
                {desglose.ieps ? (
                  <>
                    <dt>IEPS</dt>
                    <dd>{formatoMoneda(desglose.ieps, moneda)}</dd>
                  </>
                ) : null}
                {desglose.retenciones ? (
                  <>
                    <dt>Retenciones</dt>
                    <dd>−{formatoMoneda(desglose.retenciones, moneda)}</dd>
                  </>
                ) : null}
                {desglose.ajuste != null ? (
                  <>
                    <dt>Ajuste</dt>
                    <dd>{formatoMoneda(desglose.ajuste, moneda)}</dd>
                  </>
                ) : null}
                <dt className={s.total}>Total</dt>
                <dd className={s.total}>{formatoMoneda(desglose.total, moneda)}</dd>
              </dl>
            </div>
          </section>
        </div>

        <aside className={s.lateral} aria-label="Historial">
          <Historial key={detalle.updatedAt ?? detalle.id} tipo="Cotizacion" registroId={id} />
        </aside>
      </div>

      {dialogo === "mandar" ? (
        <MandarA
          id={id}
          folio={folioCorto(detalle.folio)}
          onCerrar={() => setDialogo(null)}
          onMandada={(ruta) => {
            setDialogo(null);
            router.push(ruta);
          }}
        />
      ) : null}
      {dialogo === "enviar" ? (
        <DialogoEnvio
          detalle={detalle}
          cliente={detalle.clientName ?? ""}
          proyecto={detalle.projectName ?? ""}
          correoCliente={detalle.clientEmail ?? ""}
          siglasUsuario={detalle.elaboro?.id === user?.id ? (detalle.elaboro?.siglas ?? null) : detalle.participantes.find((p) => p.userId === user?.id)?.siglas}
          faltas={faltas}
          onCerrar={() => setDialogo(null)}
          onEnviar={async (datos) => {
            if (!token) return;
            const enviada = await enviarCotizacion(token, id, datos);
            setDialogo(null);
            await recargar();
            toast.success(`Enviada a ${datos.email} como ${enviada.quoteNumber}.`);
          }}
        />
      ) : null}
      {dialogo === "ganada" ? (
        <DialogoGanada
          detalle={detalle}
          onCerrar={() => setDialogo(null)}
          onSinProyecto={(mensaje) => {
            setDialogo(null);
            setError(mensaje);
            void recargar().catch(() => undefined);
          }}
        />
      ) : null}
      {dialogo === "perdida" ? (
        <DialogoPerdida
          detalle={detalle}
          onCerrar={() => setDialogo(null)}
          onHecho={(d) => {
            setDialogo(null);
            alActualizar(d);
            avisarCotizacionGuardada(id);
            toast.success("Quedó como perdida, con su motivo.");
          }}
        />
      ) : null}
      {dialogo === "pasar" || dialogo === "revisar" || dialogo === "descartar" ? (
        <DialogoMasivo
          accion={dialogo}
          filas={[filaParaDialogos]}
          onCerrar={() => setDialogo(null)}
          onTerminar={(hechas) => {
            setDialogo(null);
            if (hechas.length) void recargar().catch((e) => setError(formatApiError(e, "No se pudo actualizar la cotización")));
          }}
        />
      ) : null}
    </div>
  );
}
