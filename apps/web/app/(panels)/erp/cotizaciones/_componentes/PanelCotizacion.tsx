"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, LinkButton, SkeletonRows } from "@/components/base";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { FolioColor } from "@/components/cotizaciones/folio";
import { Ico } from "@/components/cotizaciones/iconos";
import { clienteDe, tonoDeInsignia } from "@/components/cotizaciones/ListaCotizaciones";
import { CajaMargen } from "@/components/cotizaciones/Margen";
import SeccionDeCotizacion from "@/components/cotizaciones/SeccionDeCotizacion";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { unidadParaCantidad } from "@/lib/cotizacion-documento";
import { obtenerCotizacion, pedirAprobacion, urlPdfCotizacion, type CotizacionDetalle, type CotizacionRow } from "@/lib/cotizaciones-api";
import {
  accionDelPanel,
  desgloseDeTotal,
  pasosDelPanel,
  planDeAcciones,
  porQueEsaAccion,
  renglonesDe,
  type AccionDePanel,
  type Etapa,
} from "@/lib/cotizaciones-detalle";
import { fechaLarga, montoLimpio } from "@/lib/cotizaciones-lista";
import { formatApiError } from "@/lib/erp-api";
import { abrirArchivo } from "@/lib/file-download";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { conRegreso } from "@/lib/regreso";
import { esPeligrosa, etiquetaDeAccion, iconoDeAccion, useAccionesDeCotizacion, useCostosDeHoy } from "../_editor/acciones";
import s from "./panel.module.css";

const FICHA = "/erp/cotizaciones";
/** Partidas a la vista antes de «Ver las N». */
const PARTIDAS_A_LA_VISTA = 6;
const CARAS = 5;

/**
 * La cotización elegida, al lado de la lista (maqueta del 24-12-2026): en qué paso va, sus partidas, cuánto deja contra
 * la meta, quién la ve y el siguiente paso. Editarla o ver su historial es en su pantalla («Abrir completa»).
 */
export default function PanelCotizacion({ fila, lista = FICHA, onCambio }: { fila: CotizacionRow; /** La pantalla desde la que se abre, para regresar a ella. */ lista?: string; /** `sigue`: cambió y se sigue viendo; si no, se fue (se mandó o se borró). */ onCambio: (sigue: boolean) => void }) {
  const { token } = useUser();
  const [detalle, setDetalle] = useState<CotizacionDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = fila.id;

  const cargar = useCallback(
    async (sigue: () => boolean = () => true) => {
      if (!token) return;
      setError(null);
      try {
        const d = await obtenerCotizacion(token, id);
        if (sigue()) setDetalle(d);
      } catch (e) {
        if (sigue()) setError(formatApiError(e, "No se pudo abrir la cotización"));
      }
    },
    [token, id],
  );

  // Se vuelve a pedir si la fila cambió (se editó en otra pestaña o la movió una acción en lote).
  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    return () => {
      vivo = false;
    };
  }, [cargar, fila.updatedAt, fila.estado]);

  if (detalle) {
    return (
      <Abierta
        detalle={detalle}
        fila={fila}
        lista={lista}
        aviso={error}
        // Lo que contesta una acción no trae margen, firma ni quién la ve: se pide completa.
        alActualizar={(d) => {
          setDetalle((previo) => ({ ...previo, ...d }));
          void cargar();
          onCambio(true);
        }}
        alSalir={() => onCambio(false)}
      />
    );
  }
  return (
    <div className={s.panel} aria-busy={!error}>
      <Cabeza fila={fila} titulo={[clienteDe(fila), fila.projectName?.trim()].filter(Boolean).join(" · ")} />
      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : (
        <SkeletonRows rows={5} label="Abriendo la cotización" />
      )}
    </div>
  );
}

function Cabeza({ fila, titulo, privada = false, menu }: { fila: Pick<CotizacionRow, "folio" | "estado" | "estadoEtiqueta">; titulo: string; privada?: boolean; menu?: React.ReactNode }) {
  return (
    <>
      <div className={s.arriba}>
        <span className={s.folio}>
          <FolioColor folio={fila.folio} />
          {privada ? <span> · solo tú y dirección la ven</span> : null}
        </span>
        <Badge tone={tonoDeInsignia(fila.estado)} dot>
          {fila.estadoEtiqueta}
        </Badge>
        {menu}
      </div>
      <h2 className={s.titulo}>{titulo}</h2>
    </>
  );
}

function Pasos({ pasos }: { pasos: Etapa[] }) {
  return (
    <ol className={s.pasos} aria-label="Pasos">
      {pasos.map((p, i) => (
        <li key={p.id} data-estado={p.estado} aria-current={p.estado === "actual" ? "step" : undefined}>
          <span className={s.punto} aria-hidden="true">
            {p.estado === "hecha" ? <Ico nombre="check" size={11} strokeWidth={3} /> : p.estado === "mala" ? <Ico nombre="x" size={11} strokeWidth={3} /> : i + 1}
          </span>
          {p.label}
        </li>
      ))}
    </ol>
  );
}

function Abierta({
  detalle,
  fila,
  lista,
  aviso,
  alActualizar,
  alSalir,
}: {
  detalle: CotizacionDetalle;
  fila: CotizacionRow;
  lista: string;
  aviso: string | null;
  alActualizar: (d: CotizacionDetalle) => void;
  alSalir: () => void;
}) {
  const { token, user } = useUser();
  const veCostos = hasPermission(user, PERMISSIONS.COTIZACIONES_ACCESS);
  const { ejecutar, correr, abrirMandar, dialogos, ocupado, error, setError, faltas } = useAccionesDeCotizacion({
    detalle,
    alActualizar,
    regreso: lista,
    alMandar: alSalir,
  });
  const costos = useCostosDeHoy(detalle, veCostos);
  const [todas, setTodas] = useState(false);
  const [pidiendo, setPidiendo] = useState(false);

  const moneda = detalle.currency || "MXN";
  const renglones = useMemo(() => renglonesDe(detalle.items, costos), [detalle.items, costos]);
  const visibles = todas || renglones.length <= PARTIDAS_A_LA_VISTA + 1 ? renglones : renglones.slice(0, PARTIDAS_A_LA_VISTA);
  const desglose = useMemo(() => desgloseDeTotal(detalle), [detalle]);
  const pasos = useMemo(() => pasosDelPanel(detalle), [detalle]);
  const cambiaron = Object.keys(costos ?? {}).length;
  const vigencia = fechaLarga(detalle.validUntil);
  const cliente = detalle.clientCompany?.trim() || detalle.clientName?.trim() || clienteDe(fila);
  const principal = accionDelPanel(detalle, faltas);
  const porQue = porQueEsaAccion(detalle, faltas);
  const personas = detalle.laVen?.personas ?? [];
  const privada = Boolean(detalle.laVen?.restringida) && personas.length <= 1 && detalle.elaboro?.id === user?.id;
  const plan = planDeAcciones(detalle, veCostos);
  // El menú no repite lo que ya tiene su botón, ni ofrece enviar una que todavía no puede salir.
  const conBoton: string[] = [principal, "enviar", "pdf", "pasar", ...(detalle.estado === "ENVIADA" ? ["perdida"] : [])];
  const enMenu = [plan.principal, ...plan.secundarias, ...plan.menu].filter((a) => !conBoton.includes(a));

  const verPdf = () =>
    correr("pdf", () => abrirArchivo(urlPdfCotizacion(detalle.id), `${detalle.folio}.pdf`, { authToken: token ?? undefined, mimeType: "application/pdf" }), "No se pudo abrir el PDF");

  const pedir = async () => {
    if (!token) return;
    setError(null);
    setPidiendo(true);
    try {
      const autorizacion = await pedirAprobacion(token, detalle.id);
      alActualizar({ ...detalle, autorizacion });
      toast.success(autorizacion.estado === "autorizada" ? "Dirección ya la autorizó: se puede enviar." : "Se la pedimos a dirección. Te avisamos cuando conteste.");
    } catch (e) {
      setError(formatApiError(e, "No se pudo pedir la aprobación"));
    } finally {
      setPidiendo(false);
    }
  };

  const botonPrincipal = (a: AccionDePanel) => {
    if (a === "esperar") {
      return (
        <Button variant="primary" disabled>
          La tiene dirección
        </Button>
      );
    }
    if (a === "pedir-aprobacion") {
      return (
        <Button variant="primary" loading={pidiendo} disabled={Boolean(ocupado)} onClick={() => void pedir()}>
          Pedir aprobación
        </Button>
      );
    }
    const texto = a === "editar" ? "Seguir editando" : a === "ganada" && detalle.estado === "APROBADA" ? "Crear proyecto" : etiquetaDeAccion(a, detalle);
    return (
      <Button variant="primary" loading={ocupado === a} disabled={Boolean(ocupado)} onClick={() => ejecutar(a)}>
        {texto}
      </Button>
    );
  };

  return (
    <div className={s.panel}>
      <Cabeza
        fila={{ folio: detalle.folio, estado: detalle.estado, estadoEtiqueta: detalle.estadoEtiqueta }}
        titulo={[cliente, detalle.projectName?.trim()].filter(Boolean).join(" · ")}
        privada={privada}
        menu={
          <Desplegable etiqueta="Más acciones" tituloBoton="Más acciones" boton={<Ico nombre="more" size={18} />} claseBoton={s.mas}>
            {(cerrar) => (
              <>
                <OpcionDeMenu href={conRegreso(`${FICHA}/${detalle.id}`, lista)} icono={<Ico nombre="eye" />}>
                  Abrir completa
                </OpcionDeMenu>
                {enMenu.map((a) => (
                  <OpcionDeMenu
                    key={a}
                    icono={iconoDeAccion(a)}
                    peligro={esPeligrosa(a)}
                    onClick={() => {
                      cerrar();
                      ejecutar(a);
                    }}
                  >
                    {a === "ganada" && detalle.estado === "APROBADA" ? "Crear proyecto" : etiquetaDeAccion(a, detalle)}
                  </OpcionDeMenu>
                ))}
              </>
            )}
          </Desplegable>
        }
      />
      <p className={s.sub}>
        {vigencia ? `Vigente hasta el ${vigencia}` : "Sin vigencia"}
        {detalle.elaboro?.nombre && detalle.elaboro.id !== user?.id ? ` · la hizo ${detalle.elaboro.nombre}` : ""}
        {" · "}
        <Link href={conRegreso(`${FICHA}/${detalle.id}`, lista)}>Abrir completa</Link>
      </p>
      <div className={s.sub}>
        Sección:{" "}
        <SeccionDeCotizacion
          id={detalle.id}
          seccion={fila.seccion ?? detalle.seccion ?? "SIN_DESTINO"}
          enProyecto={fila.mandadaA?.tipo === "PROYECTO"}
          alCambiar={(seccion) => alActualizar({ ...detalle, seccion })}
        />
      </div>

      {error || aviso ? (
        <Alert tone="danger" role="alert" onDismiss={error ? () => setError(null) : undefined}>
          {error ?? aviso}
        </Alert>
      ) : null}

      <Pasos pasos={pasos} />

      {detalle.estado === "RECHAZADA" && detalle.rejectedReason ? <p className={s.nota}>Motivo: {detalle.rejectedReason}</p> : null}
      {fila.mandadaA ? (
        <p className={s.nota}>
          Ya está en <b>{fila.mandadaA.nombre}</b>.
        </p>
      ) : null}
      {cambiaron ? (
        <Alert tone="warning">
          {cambiaron === 1 ? "1 partida cuesta distinto hoy en CT." : `${cambiaron} partidas cuestan distinto hoy en CT.`}
        </Alert>
      ) : null}

      {renglones.length ? (
        <table className={s.partidas}>
          <caption className="ui-sr-only">Partidas</caption>
          <thead>
            <tr>
              <th scope="col">Partida</th>
              <th scope="col">Cant.</th>
              <th scope="col" className={s.precio}>
                Precio
              </th>
              <th scope="col">Importe</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((r) => (
              <tr key={`${r.numero}-${r.concepto}`}>
                <td>
                  {r.concepto}
                  {r.costoCambio ? (
                    <Badge tone="warning" size="sm" className={s.ct} title="El costo de hoy en CT cambió contra el guardado">
                      CT {r.costoCambio.diferencia >= 0 ? "+" : "−"}
                      {Math.round(Math.abs(r.costoCambio.diferencia) * 100)} %
                    </Badge>
                  ) : null}
                </td>
                <td title={r.unidad ? unidadParaCantidad(r.unidad, r.cantidad) : undefined}>{r.cantidad.toLocaleString("es-MX")}</td>
                <td className={s.precio}>{montoLimpio(r.precio, moneda)}</td>
                <td>{montoLimpio(r.importe, moneda)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={s.nota}>Todavía no tiene partidas.</p>
      )}
      {visibles.length < renglones.length ? (
        <LinkButton onClick={() => setTodas(true)}>Ver las {renglones.length} partidas</LinkButton>
      ) : null}

      <p className={s.total}>
        <span>
          Subtotal {montoLimpio(desglose.subtotal, moneda)}
          {desglose.descuento ? ` · Descuento −${montoLimpio(desglose.descuento, moneda)}` : ""}
          {desglose.conIva ? ` · IVA ${montoLimpio(desglose.iva, moneda)}` : " · Sin IVA"}
          {desglose.ieps ? ` · IEPS ${montoLimpio(desglose.ieps, moneda)}` : ""}
          {desglose.retenciones ? ` · Retenciones −${montoLimpio(desglose.retenciones, moneda)}` : ""}
          {desglose.ajuste != null ? ` · Ajuste ${montoLimpio(desglose.ajuste, moneda)}` : ""}
        </span>
        <span className={s.granTotal}>
          <small>Total{moneda !== "MXN" ? ` ${moneda}` : ""}</small>
          <b>{montoLimpio(desglose.total, moneda)}</b>
        </span>
      </p>

      {detalle.margen ? <CajaMargen margen={detalle.margen} moneda={moneda} /> : null}

      <div className={s.gente}>
        {personas.length ? (
          <>
            <span>{detalle.laVen?.restringida ? "La ven" : "Participan"}</span>
            <span className={s.caras} title={personas.map((p) => p.nombre).join(", ")}>
              {personas.slice(0, CARAS).map((p) => (
                <Persona key={p.id} nombre={p.nombre} avatarUrl={p.avatarUrl} tam={28} />
              ))}
              {personas.length > CARAS ? <span className={s.otras}>+{personas.length - CARAS}</span> : null}
              <span className="ui-sr-only">{personas.map((p) => p.nombre).join(", ")}</span>
            </span>
          </>
        ) : null}
        <Desplegable
          etiqueta="Mandar a…"
          boton={
            <>
              <Ico nombre="send" size={15} />
              Mandar a…
            </>
          }
          claseBoton={s.mandar}
        >
          {(cerrar) => (
            <>
              {detalle.estado === "BORRADOR" ? (
                <OpcionDeMenu
                  icono={<Ico nombre="user" />}
                  onClick={() => {
                    cerrar();
                    ejecutar("pasar");
                  }}
                >
                  A un compañero, para que la siga
                </OpcionDeMenu>
              ) : null}
              <OpcionDeMenu
                icono={<Ico nombre="folder" />}
                onClick={() => {
                  cerrar();
                  abrirMandar();
                }}
              >
                A su proyecto, servicio o cliente final
              </OpcionDeMenu>
            </>
          )}
        </Desplegable>
      </div>

      <div className={s.botones}>
        <Button loading={ocupado === "pdf"} disabled={Boolean(ocupado)} onClick={() => void verPdf()}>
          Vista previa PDF
        </Button>
        {detalle.estado === "ENVIADA" ? (
          <Button variant="danger-ghost" disabled={Boolean(ocupado)} onClick={() => ejecutar("perdida")}>
            La perdimos
          </Button>
        ) : null}
        {botonPrincipal(principal)}
      </div>
      {porQue ? <p className={s.porQue}>{porQue}</p> : null}
      {dialogos}
    </div>
  );
}
