"use client";

/**
 * Viáticos y gastos operativos: el panel de administración (13-12-2026). Lo que espera su mano (pagar con el
 * comprobante del envío, comprobar) y lo que espera firma: administración no aprueba (21-12-2026), separado en Proyecto, Servicio y Operativo, y asignar un viático en un paso.
 * Pantalla nueva: no reacomoda la mesa vieja.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import PageChrome from "@/components/ui/PageChrome";
import PanelTabs from "@/components/ui/PanelTabs";
import EmptyState from "@/components/ui/EmptyState";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import { useSearchParams } from "next/navigation";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import VerComprobante from "@/components/ui/VerComprobante";
import {
  corregirTicket,
  facturarTicket,
  fetchBandeja,
  fetchPorFacturar,
  juntarTickets,
  leerFotoDeAntes,
  motivoDeRepetido,
  preguntaSiSeRepite,
  registrarFotoDeAntes,
  revisarTicket,
  type FilaBandeja,
  type TicketViatico,
} from "@/lib/gestion-viaticos-api";
import {
  ETIQUETA_DESTINO,
  ETIQUETA_ETAPA,
  asignarViatico,
  decidirViatico,
  dinero,
  fechaCorta,
  fetchOpcionesDestino,
  fetchPanelGastos,
  fetchRubros,
  fetchServiciosOpciones,
  pagarViatico,
  type DestinoGasto,
  type EtapaViatico,
  type FilaPanel,
  type OpcionServicio,
  type OpcionesDestino,
  type PanelGastos,
  type Rubro,
} from "@/lib/gastos-panel-api";
import ComprobarConTickets from "@/components/finance/ComprobarConTickets";
import RevisarEnVisor from "@/components/finance/RevisarEnVisor";
import ReporteViaticos from "@/components/finance/ReporteViaticos";
import styles from "./gestion-viaticos.module.css";

type Pestana = "TODO" | DestinoGasto;
type FiltroEtapa = "ABIERTOS" | EtapaViatico | "TICKETS" | "FACTURAR" | "REPORTE";

const ABIERTAS: EtapaViatico[] = ["POR_APROBAR", "POR_PAGAR", "POR_COMPROBAR"];

export default function ViaticosGastosPage() {
  const { user, token } = useUser();
  const yoId = user?.id ?? null;
  /** Administración y dirección revisan los comprobantes (`esGestora` en la API). */
  const revisaTickets = Boolean((user as { isSuperAdmin?: boolean } | null)?.isSuperAdmin) || ["coord_admin", "ceo", "super_admin"].includes(user?.roleKey ?? "");
  const soyDireccion = user?.roleKey === "ceo" || Boolean((user as { isSuperAdmin?: boolean } | null)?.isSuperAdmin);
  const [datos, setDatos] = useState<PanelGastos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("TODO");
  const vistaUrl = useSearchParams()?.get("vista");
  const [etapa, setEtapa] = useState<FiltroEtapa>(
    vistaUrl === "por-facturar" ? "FACTURAR" : vistaUrl === "tickets" ? "TICKETS" : vistaUrl === "reporte" ? "REPORTE" : "ABIERTOS",
  );
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [asignando, setAsignando] = useState(false);
  /** El viático cuyos tickets se están revisando, con su foto y sus botones. */
  const [revisando, setRevisando] = useState<FilaPanel | null>(null);
  const peticion = useRef(0);

  const cargar = useCallback(async () => {
    const n = ++peticion.current;
    setCargando(true);
    setError(null);
    try {
      const d = await fetchPanelGastos();
      if (n === peticion.current) setDatos(d);
    } catch (e) {
      if (n === peticion.current) setError((e as Error).message);
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const filas = useMemo(() => {
    const todas = datos?.filas ?? [];
    return todas.filter(
      (f) =>
        (pestana === "TODO" || f.destino === pestana) &&
        (etapa === "ABIERTOS" ? ABIERTAS.includes(f.etapa) : f.etapa === etapa),
    );
  }, [datos, pestana, etapa]);

  const abiertosDe = (d: DestinoGasto) => datos?.porDestino.find((p) => p.destino === d)?.abiertos ?? 0;

  const actuar = async (id: number, fn: () => Promise<unknown>, ok: string) => {
    if (ocupado) return;
    setOcupado(id);
    setError(null);
    setAviso(null);
    try {
      await fn();
      setAviso(ok);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  /** La foto suelta de un viático de antes. Si la API se niega, lo dice la ventana de la foto y no se cierra. */
  const revisarFoto = async (f: FilaPanel, body: Parameters<typeof registrarFotoDeAntes>[2]) => {
    await registrarFotoDeAntes(token ?? "", f.id, body);
    setAviso(body.accion === "aprobar" ? `Aprobado: ${dinero(body.monto)} de ${f.persona.nombre}` : `Foto rechazada: se le avisó a ${f.persona.nombre}`);
    await cargar();
  };

  const r = datos?.resumen;

  return (
    <div className={styles.page}>
      <PageChrome
        title="Viáticos y gastos operativos"
        primaryAction={
          <button type="button" className={styles.primario} onClick={() => setAsignando(true)}>
            Asignar viático
          </button>
        }
        context={
          <PanelTabs<Pestana>
            ariaLabel="A qué se carga"
            value={pestana}
            onChange={setPestana}
            tabs={[
              { key: "TODO", label: "Todo" },
              { key: "PROYECTO", label: "Proyectos", badge: abiertosDe("PROYECTO") || undefined },
              { key: "SERVICIO", label: "Servicios", badge: abiertosDe("SERVICIO") || undefined },
              { key: "OPERATIVO", label: "Operativo", badge: abiertosDe("OPERATIVO") || undefined },
            ]}
          />
        }
      >
        <div className={styles.etapas} role="group" aria-label="Qué falta" data-scroll-x>
          <BotonEtapa activo={etapa === "ABIERTOS"} onClick={() => setEtapa("ABIERTOS")} titulo="Pendientes" valor={null} />
          <BotonEtapa
            activo={etapa === "POR_APROBAR"}
            onClick={() => setEtapa("POR_APROBAR")}
            titulo="Por aprobar"
            valor={r?.porAprobar ?? null}
          />
          <BotonEtapa
            activo={etapa === "POR_PAGAR"}
            onClick={() => setEtapa("POR_PAGAR")}
            titulo="Por pagar"
            valor={r?.porPagar ?? null}
            detalle={r && r.montoPorPagar > 0 ? dinero(r.montoPorPagar) : undefined}
          />
          <BotonEtapa
            activo={etapa === "POR_COMPROBAR"}
            onClick={() => setEtapa("POR_COMPROBAR")}
            titulo="Por comprobar"
            valor={r?.porComprobar ?? null}
          />
          <BotonEtapa activo={etapa === "TICKETS"} onClick={() => setEtapa("TICKETS")} titulo="Tickets por revisar" valor={r?.ticketsPorRevisar ?? null} />
          <BotonEtapa activo={etapa === "FACTURAR"} onClick={() => setEtapa("FACTURAR")} titulo="Por facturar" valor={null} />
          <BotonEtapa activo={etapa === "CERRADO"} onClick={() => setEtapa("CERRADO")} titulo="Cerrados" valor={null} />
          <BotonEtapa activo={etapa === "REPORTE"} onClick={() => setEtapa("REPORTE")} titulo="Reporte" valor={null} />
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {aviso ? (
          <p className={styles.ok} role="status">
            {aviso}
          </p>
        ) : null}

        {etapa === "REPORTE" ? (
          <ReporteViaticos token={token ?? null} />
        ) : etapa === "TICKETS" || etapa === "FACTURAR" ? (
          <Tickets modo={etapa} onAviso={setAviso} onError={setError} />
        ) : cargando && !datos ? (
          <div className={styles.lista} aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className={styles.esqueleto} />
            ))}
          </div>
        ) : filas.length === 0 ? (
          <EmptyState
            title={etapa === "ABIERTOS" ? "Nada pendiente" : `Sin viáticos: ${ETIQUETA_ETAPA[etapa as EtapaViatico].toLowerCase()}`}
            description={etapa === "ABIERTOS" ? "Lo que pidan o asignes aparece aquí hasta que se compruebe." : undefined}
          />
        ) : (
          <ul className={styles.lista}>
            {filas.map((f) => (
              <Renglon
                key={f.id}
                f={f}
                ocupado={ocupado === f.id}
                puede={firmaDeFila(f, { yoId, roleKey: user?.roleKey ?? null, soyDireccion })}
                onAprobar={() => actuar(f.id, () => decidirViatico(f.id, "approve"), `Aprobado el viático de ${f.persona.nombre}`)}
                onRechazar={() => actuar(f.id, () => decidirViatico(f.id, "reject"), `Rechazado el viático de ${f.persona.nombre}`)}
                onRevisar={() => setRevisando(f)}
                accionesDeFoto={
                  token && revisaTickets && !(user?.roleKey === "coord_admin" && f.persona.id === yoId)
                    ? (cerrar) => (
                        <RevisarEnVisor
                          leer={() => leerFotoDeAntes(token, f.id)}
                          onAprobar={(monto, distinto) => revisarFoto(f, { accion: "aprobar", monto, ...(distinto ? { distinto } : {}) })}
                          onMismo={(aviso) => revisarFoto(f, { accion: "rechazar", motivo: motivoDeRepetido(aviso) })}
                          onRechazar={(motivo) => revisarFoto(f, { accion: "rechazar", motivo })}
                          onListo={cerrar}
                        />
                      )
                    : undefined
                }
                onPagar={(file) => {
                  const monto = f.porDepositar ?? f.monto;
                  void actuar(f.id, () => pagarViatico(f.id, file, monto), monto > 0 ? `Pagado: ${dinero(monto)} a ${f.persona.nombre}` : `Cerrado: ya se le había pagado por nómina a ${f.persona.nombre}`);
                }}
              />
            ))}
          </ul>
        )}
      </PageChrome>

      <Modal
        open={revisando != null}
        onClose={() => {
          setRevisando(null);
          void cargar();
        }}
        title={revisando ? `Tickets de ${revisando.persona.nombre}` : "Tickets"}
        maxWidth={520}
      >
        {revisando && token ? <ComprobarConTickets token={token} viaticoId={revisando.id} /> : null}
      </Modal>

      {asignando ? (
        <AsignarViatico
          destinoInicial={pestana === "TODO" ? "PROYECTO" : pestana}
          onCerrar={() => setAsignando(false)}
          onListo={async (msg) => {
            setAsignando(false);
            setAviso(msg);
            await cargar();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Quién firma lo dice la API por viático. Sin ese dato (API vieja), administración no aprueba y quien lo asignó tampoco.
 */
function firmaDeFila(f: FilaPanel, quien: { yoId: number | null; roleKey: string | null; soyDireccion: boolean }): { aprobar: boolean; rechazar: boolean } {
  if (f.puedeDecidir) return f.puedeDecidir;
  const loAsigneYo = !quien.soyDireccion && f.origen === "ASIGNACION" && quien.yoId != null && f.asignadoPorId === quien.yoId;
  const puede = quien.roleKey !== "coord_admin" && !loAsigneYo;
  return { aprobar: puede, rechazar: puede };
}

/** Por qué sigue en «Por comprobar»: antes todas las filas decían lo mismo (22-12-2026). */
function enQueVa(f: FilaPanel): string {
  if (f.etapa !== "POR_COMPROBAR" || f.ticketsSubidos == null) return ETIQUETA_ETAPA[f.etapa];
  if (f.ticketsPorRevisar) return "Falta revisarlo";
  if (f.fotoPorRegistrar) return "Falta revisar la foto";
  if (f.comprobado) return "Falta comprobar el resto";
  return f.ticketsSubidos > 0 ? "Sin tickets aprobados" : "No ha subido tickets";
}

function BotonEtapa(p: { activo: boolean; onClick: () => void; titulo: string; valor: number | null; detalle?: string }) {
  return (
    <button type="button" className={p.activo ? styles.etapaActiva : styles.etapa} aria-pressed={p.activo} onClick={p.onClick}>
      <span className={styles.etapaTitulo}>{p.titulo}</span>
      {p.valor != null ? <span className={styles.etapaValor}>{p.valor}</span> : null}
      {p.detalle ? <span className={styles.etapaDetalle}>{p.detalle}</span> : null}
    </button>
  );
}

function Renglon(p: {
  f: FilaPanel;
  ocupado: boolean;
  /** Si a quien mira le toca firmarlo ahora. A los demás se les dice a quién espera. */
  puede: { aprobar: boolean; rechazar: boolean };
  onAprobar: () => void;
  onRechazar: () => void;
  onRevisar: () => void;
  /** «Aprobar» y «Rechazar» en la ventana de la foto suelta; sin permiso, solo se ve. */
  accionesDeFoto?: (cerrar: () => void) => ReactNode;
  onPagar: (file: File | null) => void;
}) {
  const { f } = p;
  const input = useRef<HTMLInputElement>(null);
  return (
    <li className={styles.renglon}>
      <div className={styles.quien}>
        <span className={styles.persona}>{f.persona.nombre}</span>
        <span className={styles.destino}>
          <span className={styles[`chip${f.destino ?? "OPERATIVO"}`]}>{ETIQUETA_DESTINO[f.destino ?? "OPERATIVO"]}</span>
          {f.destino === "OPERATIVO" ? null : <span className={styles.destinoNombre}>{f.destinoNombre}</span>}
        </span>
      </div>
      <div className={styles.que}>
        <span>
          {f.rubro}
          {f.foraneo ? " · foráneo" : ""}
        </span>
        {f.motivo ? <span className={styles.motivo} title={f.motivo}>{f.motivo}</span> : null}
        {f.desglose ? <span className={styles.desglose}>{f.desglose}</span> : null}
      </div>
      <div className={styles.monto}>
        <span>{dinero(f.monto)}</span>
        <span className={styles.fecha}>{fechaCorta(f.fecha)}</span>
      </div>
      <div className={styles.acciones}>
        {f.etapa === "POR_APROBAR" ? (
          <>
            {p.puede.aprobar ? null : (
              <span className={styles.fecha}>{f.espera ? `Falta la firma de ${f.espera}` : "Lo autorizan project manager y dirección"}</span>
            )}
            {p.puede.rechazar ? (
              <button type="button" className={styles.boton} disabled={p.ocupado} onClick={p.onRechazar}>
                Rechazar
              </button>
            ) : null}
            {p.puede.aprobar ? (
              <button type="button" className={styles.tonal} disabled={p.ocupado} onClick={p.onAprobar}>
                Aprobar
              </button>
            ) : null}
          </>
        ) : f.etapa === "POR_PAGAR" ? (
          <>
            <input
              ref={input}
              type="file"
              accept="image/*,application/pdf"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) p.onPagar(file);
              }}
            />
            <button type="button" className={styles.tonal} disabled={p.ocupado} onClick={() => (f.porDepositar === 0 ? p.onPagar(null) : input.current?.click())}>
              {f.porDepositar === 0 ? "Cerrar, ya se pagó por nómina" : "Pagar y subir comprobante"}
            </button>
          </>
        ) : (
          <span className={styles[`etapa${f.etapa}`]}>{enQueVa(f)}</span>
        )}
        {/* «Por comprobar» era solo una etiqueta: los tickets estaban en otra pestaña y nadie los encontraba (22-12-2026). */}
        {(f.ticketsPorRevisar ?? 0) > 0 ? (
          <button type="button" className={styles.tonal} disabled={p.ocupado} onClick={p.onRevisar}>
            {f.ticketsPorRevisar === 1 ? "Revisar 1 ticket" : `Revisar ${f.ticketsPorRevisar} tickets`}
          </button>
        ) : f.fotoPorRegistrar ? (
          <VerComprobante archivos={[f.ticketUrl]} titulo={`Ticket de ${f.persona.nombre}`} className={styles.tonal} acciones={p.accionesDeFoto}>
            {p.accionesDeFoto ? "Revisar la foto" : "Ver la foto"}
          </VerComprobante>
        ) : (
          <VerComprobante archivos={[f.ticketUrl]} titulo={`Ticket de ${f.persona.nombre}`} className={styles.enlace}>
            Ver ticket
          </VerComprobante>
        )}
        {/* Decía «Comprobante» y se confundía con el del gasto: es la transferencia o el recibo del dinero entregado. */}
        <VerComprobante archivos={[f.comprobantePagoUrl]} titulo={`Pago a ${f.persona.nombre}`} className={styles.enlace}>
          Ver pago
        </VerComprobante>
      </div>
    </li>
  );
}

function AsignarViatico(p: { destinoInicial: DestinoGasto; onCerrar: () => void; onListo: (msg: string) => void }) {
  const [opciones, setOpciones] = useState<OpcionesDestino | null>(null);
  const [servicios, setServicios] = useState<OpcionServicio[]>([]);
  const [rubros, setRubros] = useState<Rubro[]>([]);
  const [usuarioId, setUsuarioId] = useState("");
  const [destino, setDestino] = useState<DestinoGasto>(p.destinoInicial);
  const [proyectoId, setProyectoId] = useState("");
  const [servicioClienteId, setServicioClienteId] = useState("");
  const [foraneo, setForaneo] = useState(false);
  const [categoria, setCategoria] = useState("ALIMENTACION");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    void fetchOpcionesDestino().then(setOpciones, (e) => setError((e as Error).message));
    void fetchServiciosOpciones().then(setServicios);
  }, []);

  useEffect(() => {
    void fetchRubros(foraneo).then((lista) => {
      setRubros(lista);
      setCategoria((c) => (lista.some((r) => r.clave === c) ? c : (lista[0]?.clave ?? "OTROS")));
    }, () => undefined);
  }, [foraneo]);

  const persona = opciones?.personas.find((x) => String(x.id) === usuarioId);
  const listo =
    Boolean(usuarioId) &&
    Number(monto) > 0 &&
    motivo.trim().length > 2 &&
    (destino !== "PROYECTO" || Boolean(proyectoId)) &&
    (destino !== "SERVICIO" || Boolean(servicioClienteId));

  const guardar = async () => {
    if (!listo || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await asignarViatico({
        usuarioId: Number(usuarioId),
        destino,
        proyectoId: destino === "PROYECTO" ? Number(proyectoId) : null,
        servicioClienteId: destino === "SERVICIO" ? Number(servicioClienteId) : null,
        foraneo,
        categoria,
        montoSolicitado: Number(monto),
        motivo: motivo.trim(),
      });
      p.onListo(`Asignado ${dinero(Number(monto))} a ${persona?.nombre ?? "la persona"}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={p.onCerrar}
      title="Asignar viático"
      dirty={Boolean(usuarioId || monto || motivo)}
      footer={
        <div className={styles.pie}>
          <button type="button" className={styles.boton} onClick={p.onCerrar}>
            Cancelar
          </button>
          <button type="button" className={styles.primario} disabled={!listo || guardando} onClick={() => void guardar()}>
            {guardando ? "Asignando…" : "Asignar"}
          </button>
        </div>
      }
    >
      <div className={styles.formulario}>
        <label className={styles.campo}>
          <span>Para quién</span>
          <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Elige a la persona</option>
            {opciones?.personas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </select>
        </label>

        <fieldset className={styles.segmento}>
          <legend>A qué se carga</legend>
          {(["PROYECTO", "SERVICIO", "OPERATIVO"] as const).map((d) => (
            <label key={d} className={destino === d ? styles.segmentoActivo : undefined}>
              <input type="radio" name="destino" value={d} checked={destino === d} onChange={() => setDestino(d)} />
              {ETIQUETA_DESTINO[d]}
            </label>
          ))}
        </fieldset>

        {destino === "PROYECTO" ? (
          <label className={styles.campo}>
            <span>Proyecto</span>
            <select value={proyectoId} onChange={(e) => setProyectoId(e.target.value)}>
              <option value="">Elige el proyecto</option>
              {opciones?.proyectos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {destino === "SERVICIO" ? (
          <label className={styles.campo}>
            <span>Cliente de servicio</span>
            <select value={servicioClienteId} onChange={(e) => setServicioClienteId(e.target.value)} disabled={!servicios.length}>
              <option value="">{servicios.length ? "Elige el cliente" : "Aún no hay clientes de servicio"}</option>
              {servicios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className={styles.casilla}>
          <input type="checkbox" checked={foraneo} onChange={(e) => setForaneo(e.target.checked)} />
          Foráneo (fuera de la ciudad: suma hospedaje y casetas)
        </label>

        <div className={styles.dos}>
          <label className={styles.campo}>
            <span>Rubro</span>
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              {rubros.map((x) => (
                <option key={x.clave} value={x.clave}>
                  {x.etiqueta}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.campo}>
            <span>Monto</span>
            <input inputMode="decimal" type="number" min="1" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$0" />
          </label>
        </div>

        <label className={styles.campo}>
          <span>Para qué</span>
          <input value={motivo} maxLength={250} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. comidas de la semana en obra" />
        </label>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * Tickets que comprueban un viático: Liz los aprueba o rechaza; la contadora los marca facturados (las gasolineras
 * a veces solo facturan el mismo día). Lo mismo que hacía la mesa vieja, dentro del panel.
 */
function Tickets(p: { modo: "TICKETS" | "FACTURAR"; onAviso: (m: string) => void; onError: (m: string | null) => void }) {
  const { token } = useUser();
  const [revisar, setRevisar] = useState<FilaBandeja[] | null>(null);
  const [facturar, setFacturar] = useState<{ items: TicketViatico[]; puede: boolean } | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const { onError, onAviso } = p;
  // «Facturado» pide el XML o el PDF de la factura (la API lo exige); antes el botón mandaba la acción sola y siempre fallaba.
  const archivoFactura = useRef<HTMLInputElement>(null);
  const [porFacturar, setPorFacturar] = useState<number | null>(null);
  const [rechazo, setRechazo] = useState<PedirTextoEstado | null>(null);
  /** El ticket que cuesta lo mismo que otro ya aprobado: hay que decir si es el mismo gasto. */
  const [repetido, setRepetido] = useState<{ id: number; aviso: string } | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    onError(null);
    try {
      if (p.modo === "TICKETS") {
        const b = await fetchBandeja(token);
        setRevisar((b.items ?? []).filter((f) => f.clave.startsWith("ticket_")));
      } else {
        const r = await fetchPorFacturar(token);
        setFacturar({ items: r.items ?? [], puede: r.puedeFacturarTickets === true });
      }
    } catch (e) {
      onError((e as Error).message);
    }
  }, [token, p.modo, onError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const actuar = async (id: number, fn: () => Promise<unknown>, ok: string) => {
    if (ocupado) return;
    setOcupado(id);
    onError(null);
    try {
      await fn();
      setRepetido(null);
      onAviso(ok);
      await cargar();
    } catch (e) {
      if (preguntaSiSeRepite(e)) setRepetido({ id, aviso: e.message });
      else onError((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  if (p.modo === "TICKETS") {
    if (!revisar) return <div className={styles.esqueleto} aria-busy="true" />;
    if (!revisar.length) return <EmptyState title="Sin tickets por revisar" />;
    return (
      <ul className={styles.lista}>
        {revisar.map((f) => (
          <li key={f.clave} className={styles.renglonCorto}>
            <div className={styles.quien}>
              <span className={styles.persona}>{f.titulo}</span>
              <span className={styles.motivo}>{f.resumen}</span>
            </div>
            <div className={styles.acciones}>
              <VerComprobante
                archivos={f.archivos ?? [f.fotoUrl]}
                titulo={f.resumen}
                className={styles.enlace}
                acciones={
                  f.puedeRevisar !== false && token
                    ? (cerrar) => (
                        <RevisarEnVisor
                          monto={f.monto ?? undefined}
                          aviso={f.dudas?.join(" ")}
                          onAprobar={(monto) =>
                            actuar(
                              f.entidadId,
                              async () => {
                                // Si se corrigió el total viendo la foto, primero se guarda y luego se aprueba.
                                if (f.monto != null && monto !== f.monto) await corregirTicket(token, f.entidadId, monto);
                                await revisarTicket(token, f.entidadId, { accion: "aprobar" });
                              },
                              "Ticket aprobado",
                            )
                          }
                          onRechazar={async (motivo) => {
                            await revisarTicket(token, f.entidadId, { accion: "rechazar", motivo });
                            onAviso("Ticket rechazado");
                            await cargar();
                          }}
                          onListo={cerrar}
                        />
                      )
                    : undefined
                }
              >
                {(f.archivos?.length ?? 0) > 1 ? `Ver los ${f.archivos?.length} papeles` : "Ver ticket"}
              </VerComprobante>
              {f.puedeRevisar !== false && token ? (
                <>
                  <button
                    type="button"
                    className={styles.boton}
                    disabled={ocupado === f.entidadId}
                    // La API pide el motivo: sin él, este botón siempre contestaba un error.
                    onClick={() =>
                      setRechazo({
                        titulo: "Rechazar ticket",
                        descripcion: f.resumen,
                        etiqueta: "Motivo",
                        placeholder: "Quien lo subió lo va a leer",
                        confirmar: "Rechazar",
                        minimo: 3,
                        peligro: true,
                        fn: async (motivo) => {
                          await revisarTicket(token, f.entidadId, { accion: "rechazar", motivo });
                          onAviso("Ticket rechazado");
                          await cargar();
                        },
                      })
                    }
                  >
                    Rechazar
                  </button>
                  <button
                    type="button"
                    className={styles.tonal}
                    disabled={ocupado === f.entidadId}
                    onClick={() => actuar(f.entidadId, () => revisarTicket(token, f.entidadId, { accion: "aprobar" }), "Ticket aprobado")}
                  >
                    Aprobar
                  </button>
                </>
              ) : null}
            </div>
            {repetido?.id === f.entidadId && token ? (
              <div className={styles.pregunta} role="alert">
                <span>{repetido.aviso}</span>
                <span className={styles.acciones}>
                  <button
                    type="button"
                    className={styles.primario}
                    disabled={ocupado === f.entidadId}
                    onClick={() => actuar(f.entidadId, () => juntarTickets(token, f.entidadId), "Listo: cuenta una sola vez")}
                  >
                    Es el mismo gasto
                  </button>
                  <button
                    type="button"
                    className={styles.boton}
                    disabled={ocupado === f.entidadId}
                    onClick={() =>
                      actuar(f.entidadId, () => revisarTicket(token, f.entidadId, { accion: "aprobar", distinto: true }), "Ticket aprobado como otro gasto")
                    }
                  >
                    Son dos gastos: aprobar
                  </button>
                </span>
              </div>
            ) : null}
          </li>
        ))}
        <PedirTexto estado={rechazo} onCerrar={() => setRechazo(null)} />
      </ul>
    );
  }

  if (!facturar) return <div className={styles.esqueleto} aria-busy="true" />;
  if (!facturar.items.length) return <EmptyState title="Sin tickets por facturar" />;
  return (
    <ul className={styles.lista}>
      <input
        ref={archivoFactura}
        type="file"
        accept=".xml,.pdf,application/pdf,text/xml,application/xml"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          const id = porFacturar;
          setPorFacturar(null);
          if (!token || id == null || !files.length) return;
          const xml = files.find((f) => f.name.toLowerCase().endsWith(".xml"));
          const pdf = files.find((f) => f.name.toLowerCase().endsWith(".pdf"));
          if (!xml && !pdf) {
            onError("Elige el XML o el PDF de la factura.");
            return;
          }
          void actuar(id, () => facturarTicket(token, id, { accion: "facturado" }, { xml, pdf }), "Ticket facturado");
        }}
      />
      {facturar.items.map((t) => (
        <li key={t.id} className={styles.renglonCorto}>
          <div className={styles.quien}>
            <span className={styles.persona}>
              {t.estacionComercio || t.tipo} · {dinero(t.monto)}
            </span>
            <span className={styles.motivo}>
              {t.viatico?.User?.nombre ?? ""}
              {t.fechaLimiteFacturacion ? ` · facturar antes del ${fechaCorta(t.fechaLimiteFacturacion)}` : ""}
            </span>
          </div>
          <div className={styles.acciones}>
            <VerComprobante
              archivos={t.archivos ?? [t.fotoUrl]}
              titulo={`${t.estacionComercio || t.tipo} · ${dinero(t.monto)}`}
              className={styles.enlace}
            >
              {(t.archivos?.length ?? 0) > 1 ? `Ver los ${t.archivos?.length} papeles` : "Ver ticket"}
            </VerComprobante>
            {facturar.puede && token ? (
              <>
                <button
                  type="button"
                  className={styles.boton}
                  disabled={ocupado === t.id}
                  onClick={() => actuar(t.id, () => facturarTicket(token, t.id, { accion: "no_facturable" }), "Marcado como no facturable")}
                >
                  No facturable
                </button>
                <button
                  type="button"
                  className={styles.tonal}
                  disabled={ocupado === t.id}
                  onClick={() => {
                    setPorFacturar(t.id);
                    archivoFactura.current?.click();
                  }}
                >
                  Subir factura
                </button>
              </>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
