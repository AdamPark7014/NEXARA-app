"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AddAPhotoOutlinedIcon from "@mui/icons-material/AddAPhotoOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import { Alert, Button, Input, StatusBadge, type Tone } from "@/components/base";
import { toast } from "@/components/Toast";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import VerComprobante, { esPdf } from "@/components/ui/VerComprobante";
import {
  ErrorConCodigo,
  corregirTicket,
  fetchComprobacion,
  juntarTickets,
  leerFotoDeAntes,
  motivoDeRepetido,
  quitarTicket,
  revisarTicket,
  registrarFotoDeAntes,
  separarTicket,
  subirTicketComprobacion,
  type ComprobacionViatico,
  type TicketComprobacion,
} from "@/lib/gestion-viaticos-api";
import RevisarEnVisor from "./RevisarEnVisor";
import s from "./ComprobarConTickets.module.css";

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });
const dia = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" });

const ESTADO: Record<string, { etiqueta: string; tono: Tone }> = {
  PENDIENTE: { etiqueta: "En revisión", tono: "warning" },
  APROBADO: { etiqueta: "Aprobado", tono: "success" },
  FACTURADO: { etiqueta: "Facturado", tono: "success" },
  NO_FACTURABLE: { etiqueta: "Aprobado", tono: "success" },
  RECHAZADO: { etiqueta: "Rechazado", tono: "danger" },
  RESPALDO: { etiqueta: "Respaldo", tono: "neutral" },
};
const TIPO: Record<string, string> = {
  GASOLINA: "Gasolina",
  CASETA: "Caseta",
  COMIDA: "Comida",
  HOSPEDAJE: "Hotel",
  ESTACIONAMIENTO: "Estacionamiento",
  OTRO: "Gasto",
};

/**
 * Comprobar un viático ticket por ticket (Adam, 18-12-2026): quien gastó sube la foto de cada ticket, la IA lee el
 * total y la API dice cuánto lleva y cuánto le falta, hasta «Ya comprobaste todos tus gastos, gracias». Un ticket
 * dudoso no se rechaza: se sube y queda marcado para que administración lo revise.
 *
 * Quien revisa ve la foto de cada ticket y lo aprueba o lo rechaza aquí mismo (22-12-2026: nadie encontraba el botón, que
 * solo estaba en la mesa).
 *
 * Mientras nadie lo revise, un ticket se corrige, se quita o se junta con otro papel del mismo gasto (el voucher de la
 * terminal y la nota): los dos se conservan y solo uno suma (21-12-2026). Qué se puede con cada uno lo dice la API.
 */
export default function ComprobarConTickets({
  token,
  viaticoId,
  onRevisado,
}: {
  token: string;
  viaticoId: number;
  /** Se aprobó o rechazó un ticket: el saldo del viático cambió y la lista se vuelve a leer. */
  onRevisado?: () => void;
}) {
  const [datos, setDatos] = useState<ComprobacionViatico | null>(null);
  const [oculto, setOculto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  /** La foto que la IA no pudo leer, esperando a que escriban el total. */
  const [pendiente, setPendiente] = useState<{ foto: File; aviso: string } | null>(null);
  const [montoEscrito, setMontoEscrito] = useState("");
  const [ultimasDudas, setUltimasDudas] = useState<string[]>([]);
  /** El ticket cuyo importe se está corrigiendo y lo escrito. */
  const [corrigiendo, setCorrigiendo] = useState<{ id: number; monto: string } | null>(null);
  const [cambiando, setCambiando] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const [rechazo, setRechazo] = useState<PedirTextoEstado | null>(null);
  const camara = useRef<HTMLInputElement | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setDatos(await fetchComprobacion(token, viaticoId));
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      // Sin permiso para verlo (no es suyo ni administra): el bloque no aparece.
      if (/Solo quien gastó|403|Forbidden/i.test(msg)) setOculto(true);
      else setError("No se pudo cargar la comprobación. Intenta de nuevo.");
    }
  }, [token, viaticoId]);

  useEffect(() => {
    setDatos(null);
    setOculto(false);
    setPendiente(null);
    setUltimasDudas([]);
    setCorrigiendo(null);
    void cargar();
  }, [cargar]);

  const subir = async (foto: File, monto?: number) => {
    if (subiendo) return;
    setSubiendo(true);
    setError(null);
    try {
      const r = await subirTicketComprobacion(token, viaticoId, foto, monto);
      setPendiente(null);
      setMontoEscrito("");
      setUltimasDudas(r.dudas ?? []);
      if (r.yaEstaba || r.respaldoDeId) toast.success(r.dudas[0] ?? "Ya estaba subido.");
      else if (r.avance?.completo && !(r.avance.excedente > 0)) toast.success(r.avance.mensaje);
      else toast.success(`Ticket de ${MXN.format(r.monto)} guardado. ${r.avance?.mensaje ?? ""}`.trim());
      await cargar();
    } catch (e) {
      if (e instanceof ErrorConCodigo && e.code === "TICKET_SIN_TOTAL") {
        setPendiente({ foto, aviso: e.message });
      } else {
        setError(e instanceof Error ? e.message : "No se pudo subir el ticket.");
      }
    } finally {
      setSubiendo(false);
      if (camara.current) camara.current.value = "";
    }
  };

  /** Corregir, quitar, juntar o separar: la API contesta la comprobación ya recalculada. */
  const cambiar = async (accion: () => Promise<ComprobacionViatico>, listo: string) => {
    if (cambiando) return;
    setCambiando(true);
    setError(null);
    try {
      setDatos(await accion());
      setCorrigiendo(null);
      setUltimasDudas([]);
      toast.success(listo);
    } catch (e) {
      // Quizá alguien lo revisó mientras tanto: se enseña cómo quedó, y por qué no se pudo.
      await cargar();
      setError(e instanceof Error ? e.message : "No se pudo cambiar el ticket.");
    } finally {
      setCambiando(false);
    }
  };

  /** Aprobar o rechazar con la foto a la vista. La ruta contesta el ticket, así que se vuelve a leer la comprobación. */
  const revisar = async (t: TicketComprobacion, body: { accion: "aprobar" | "rechazar"; motivo?: string; distinto?: boolean }) => {
    await revisarTicket(token, t.id, body);
    const nueva = await fetchComprobacion(token, viaticoId);
    onRevisado?.();
    return nueva;
  };

  /** Si en la ventana de la foto se corrigió el total, primero se guarda y luego se aprueba. */
  const aprobarCon = async (t: TicketComprobacion, monto: number, distinto?: boolean) => {
    if (t.puedeCorregir && monto !== t.monto) await corregirTicket(token, t.id, monto);
    setDatos(await revisar(t, { accion: "aprobar", ...(distinto ? { distinto } : {}) }));
    toast.success("Ticket aprobado.");
  };

  /** La foto suelta de un viático de antes. Si la API se niega, lo dice la misma ventana. */
  const revisarFoto = async (body: Parameters<typeof registrarFotoDeAntes>[2]) => {
    setDatos(await registrarFotoDeAntes(token, viaticoId, body));
    onRevisado?.();
    toast.success(body.accion === "aprobar" ? "Foto aprobada." : "Foto rechazada.");
  };

  if (oculto) return null;
  if (!datos) {
    return error ? <Alert tone="danger">{error}</Alert> : <div className={s.cargando} aria-busy="true" />;
  }
  const a = datos.avance;
  // Los papeles de respaldo van dentro del ticket que sí suma.
  const principales = datos.tickets.filter((t) => t.estado !== "RESPALDO" || !datos.tickets.some((x) => x.id === t.respaldoDeId));
  const respaldosDe = (id: number) => datos.tickets.filter((t) => t.estado === "RESPALDO" && t.respaldoDeId === id);
  const pedirQuitar = (t: TicketComprobacion, nombre: string) =>
    setConfirmar({
      title: "Quitar ticket",
      message: `¿Quitar ${nombre === "este papel" ? nombre : `«${nombre}»`} de ${MXN.format(t.monto)}? Deja de contar en tu comprobación.`,
      confirmLabel: "Quitar",
      danger: true,
      fn: () => cambiar(() => quitarTicket(token, t.id), "Ticket quitado."),
    });

  // Verde solo si cuadra: con tickets de más hay algo que revisar.
  const cuadra = a.completo && !(a.excedente > 0);
  return (
    <section className={s.bloque} aria-label="Comprobación con tickets" aria-busy={cambiando || undefined}>
      <div className={s.encabezado}>
        <span className={s.titulo}>Comprobación</span>
        {a.desglose ? null : (
          <span className={s.cifras}>
            <strong>{MXN.format(a.comprobado)}</strong> de {MXN.format(a.entregado)}
          </span>
        )}
      </div>
      {a.desglose ? <strong className={s.desglose}>{a.desglose}</strong> : null}
      <div
        className={s.barra}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={a.porcentaje}
        aria-label="Avance de la comprobación"
      >
        <span style={{ width: `${a.porcentaje}%` }} data-completo={cuadra || undefined} />
      </div>
      <p className={s.mensaje} data-completo={cuadra || undefined}>
        {cuadra ? <CheckCircleRoundedIcon fontSize="inherit" aria-hidden="true" /> : null}
        {a.mensaje}
      </p>

      {ultimasDudas.length ? (
        <Alert tone="warning">{ultimasDudas.join(" ")}</Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {pendiente ? (
        <div className={s.escribir}>
          <span>{pendiente.aviso}</span>
          <div className={s.escribirFila}>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              placeholder="Total del ticket"
              aria-label="Total del ticket"
              value={montoEscrito}
              onChange={(e) => setMontoEscrito(e.target.value)}
            />
            <Button
              variant="primary"
              disabled={subiendo || !(Number(montoEscrito) > 0)}
              onClick={() => void subir(pendiente.foto, Number(montoEscrito))}
            >
              Guardar
            </Button>
            <Button variant="ghost" disabled={subiendo} onClick={() => setPendiente(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : datos.puedeSubir ? (
        <>
          <input
            ref={camara}
            type="file"
            // Foto del ticket o PDF de la factura o del comprobante del banco (sin `capture`: así el teléfono deja
            // elegir entre la cámara y un archivo).
            accept="image/jpeg,image/png,image/webp,application/pdf"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void subir(f);
            }}
          />
          <Button
            variant={a.completo ? "secondary" : "primary"}
            iconStart={<AddAPhotoOutlinedIcon />}
            disabled={subiendo}
            onClick={() => camara.current?.click()}
          >
            {subiendo ? "Leyendo el ticket…" : a.tickets ? "Subir otro ticket o PDF" : "Subir ticket o PDF"}
          </Button>
          {!datos.iaDisponible ? (
            <span className={s.nota}>La lectura automática no está disponible: te pediremos el total.</span>
          ) : null}
        </>
      ) : null}

      {datos.fotoDeAntes ? (
        <div className={s.escribir}>
          <span>
            Este viático trae una foto suelta, sin importe registrado.{" "}
            {datos.puedeRegistrarFoto ? "Ábrela: la IA lee el total; revísalo y apruébala." : "Administración la revisa."}
          </span>
          <VerComprobante
            archivos={[datos.fotoDeAntes]}
            titulo="Foto del gasto"
            className={s.accion}
            acciones={
              datos.puedeRegistrarFoto
                ? (cerrar) => (
                    <RevisarEnVisor
                      leer={() => leerFotoDeAntes(token, viaticoId)}
                      onAprobar={(monto, distinto) => revisarFoto({ accion: "aprobar", monto, ...(distinto ? { distinto } : {}) })}
                      onMismo={(aviso) => revisarFoto({ accion: "rechazar", motivo: motivoDeRepetido(aviso) })}
                      onRechazar={(motivo) => revisarFoto({ accion: "rechazar", motivo })}
                      onListo={cerrar}
                    />
                  )
                : undefined
            }
          >
            {datos.puedeRegistrarFoto ? "Revisar la foto" : "Ver la foto"}
          </VerComprobante>
        </div>
      ) : null}

      {principales.length ? (
        <ul className={s.lista}>
          {principales.map((t) => {
            const e = ESTADO[t.estado] ?? { etiqueta: t.estado, tono: "neutral" as Tone };
            const respaldos = respaldosDe(t.id);
            const nombre = t.estacionComercio || TIPO[t.tipo] || "Ticket";
            const otro = t.mismoGastoQue ? datos.tickets.find((x) => x.id === t.mismoGastoQue) : undefined;
            const editando = corrigiendo?.id === t.id && t.puedeCorregir ? corrigiendo : null;
            return (
              <li key={t.id} data-rechazado={t.estado === "RECHAZADO" || undefined}>
                <div className={s.renglon}>
                  <span className={s.comercio}>
                    {nombre}
                    <span className={s.meta}>
                      {TIPO[t.tipo] ?? t.tipo} · {dia.format(new Date(t.fechaHora))}
                      {t.folioTicket ? ` · Núm. ${t.folioTicket}` : ""}
                    </span>
                  </span>
                  <strong className={s.importe}>{MXN.format(t.monto)}</strong>
                  <StatusBadge label={e.etiqueta} tone={e.tono} size="sm" />
                </div>

                {t.estado === "RECHAZADO" && t.motivoRechazo ? (
                  <span className={s.duda}>Rechazado: {t.motivoRechazo}. Sube otro en su lugar.</span>
                ) : t.dudas.length && t.estado === "PENDIENTE" ? (
                  <span className={s.duda}>Por revisar: {t.dudas.join(" ")}</span>
                ) : null}

                {editando ? (
                  <div className={s.escribirFila}>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      aria-label={`Importe correcto de ${nombre}`}
                      value={editando.monto}
                      autoFocus
                      onChange={(ev) => setCorrigiendo({ id: t.id, monto: ev.target.value })}
                    />
                    <Button
                      variant="primary"
                      disabled={cambiando || !(Number(editando.monto) > 0)}
                      onClick={() => void cambiar(() => corregirTicket(token, t.id, Number(editando.monto)), "Importe corregido.")}
                    >
                      Guardar
                    </Button>
                    <Button variant="ghost" disabled={cambiando} onClick={() => setCorrigiendo(null)}>
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <div className={s.acciones}>
                    <VerComprobante
                      archivos={[t, ...respaldos].map((x) => x.fotoUrl)}
                      titulo={`${nombre} · ${MXN.format(t.monto)}`}
                      className={s.accion}
                      acciones={
                        t.puedeAprobar
                          ? (cerrar) => (
                              <RevisarEnVisor
                                monto={t.puedeCorregir ? t.monto : undefined}
                                aviso={t.dudas.join(" ")}
                                onAprobar={(monto, distinto) => aprobarCon(t, monto, distinto)}
                                onMismo={async () => {
                                  setDatos(await juntarTickets(token, t.id));
                                  onRevisado?.();
                                  toast.success("Listo: cuenta una sola vez.");
                                }}
                                onRechazar={(motivo) => cambiar(() => revisar(t, { accion: "rechazar", motivo }), "Ticket rechazado.")}
                                onListo={cerrar}
                              />
                            )
                          : undefined
                      }
                    >
                      {respaldos.length ? `Ver los ${respaldos.length + 1} papeles` : esPdf(t.fotoUrl ?? "") ? "Ver PDF" : "Ver foto"}
                    </VerComprobante>
                    {t.puedeCorregir ? (
                      <button
                        type="button"
                        className={s.accion}
                        disabled={cambiando}
                        onClick={() => setCorrigiendo({ id: t.id, monto: String(t.monto) })}
                      >
                        Corregir importe
                      </button>
                    ) : null}
                    {t.puedeQuitar ? (
                      <button type="button" className={s.accion} disabled={cambiando} onClick={() => pedirQuitar(t, nombre)}>
                        Quitar
                      </button>
                    ) : null}
                  </div>
                )}

                {t.puedeAprobar && !editando ? (
                  <div className={s.revision}>
                    <Button
                      size="sm"
                      disabled={cambiando}
                      aria-label={`Rechazar ${nombre} de ${MXN.format(t.monto)}`}
                      onClick={() =>
                        setRechazo({
                          titulo: "Rechazar ticket",
                          descripcion: `${nombre} · ${MXN.format(t.monto)}`,
                          etiqueta: "Motivo",
                          placeholder: "Quien lo subió lo va a leer",
                          confirmar: "Rechazar",
                          minimo: 3,
                          peligro: true,
                          fn: (motivo) => cambiar(() => revisar(t, { accion: "rechazar", motivo }), "Ticket rechazado."),
                        })
                      }
                    >
                      Rechazar
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={cambiando}
                      aria-label={`Aprobar ${nombre} de ${MXN.format(t.monto)}`}
                      onClick={() => void cambiar(() => revisar(t, { accion: "aprobar" }), "Ticket aprobado.")}
                    >
                      Aprobar
                    </Button>
                  </div>
                ) : null}

                {/* Con cuál se repite ya lo dice la duda de arriba. Quien lo subió tiene «Quitar». */}
                {t.yaEstaEn && t.puedeAprobar ? (
                  <div className={s.pregunta}>
                    <span>¿Es el mismo ticket?</span>
                    <span className={s.acciones}>
                      <Button size="sm" variant="primary" disabled={cambiando} onClick={() => void cambiar(() => juntarTickets(token, t.id), "Ticket rechazado: ya estaba en otro viático.")}>
                        Es el mismo: rechazar
                      </Button>
                      <Button size="sm" disabled={cambiando} onClick={() => void cambiar(() => separarTicket(token, t.id), "Cuenta como otro gasto. Falta aprobarlo.")}>
                        Es otro gasto
                      </Button>
                    </span>
                  </div>
                ) : null}

                {otro && t.puedeJuntar ? (
                  <div className={s.pregunta}>
                    <span>
                      {otro.monto === t.monto ? "Cuesta lo mismo que" : "Trae el mismo número que"} «{otro.estacionComercio || TIPO[otro.tipo] || "otro ticket"}» del{" "}
                      {dia.format(new Date(otro.fechaHora))}. ¿Es el mismo gasto?
                    </span>
                    <span className={s.acciones}>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={cambiando}
                        onClick={() => void cambiar(() => juntarTickets(token, t.id, otro.id), "Listo: cuenta una sola vez y se guardan los dos papeles.")}
                      >
                        Es el mismo gasto
                      </Button>
                      {datos.puedeRevisar ? (
                        <Button
                          size="sm"
                          disabled={cambiando}
                          onClick={() => void cambiar(() => separarTicket(token, t.id), "Quedaron como dos gastos.")}
                        >
                          Son dos gastos
                        </Button>
                      ) : null}
                    </span>
                  </div>
                ) : null}

                {respaldos.map((r) => (
                  <div key={r.id} className={s.respaldo}>
                    <span>Otro papel del mismo gasto{r.estacionComercio ? ` (${r.estacionComercio})` : ""}: no se suma.</span>
                    {r.puedeSeparar ? (
                      <button
                        type="button"
                        className={s.accion}
                        disabled={cambiando}
                        onClick={() => void cambiar(() => separarTicket(token, r.id), "Ahora cuenta como otro gasto y pasa a revisión.")}
                      >
                        Es otro gasto
                      </button>
                    ) : null}
                    {r.puedeQuitar ? (
                      <button type="button" className={s.accion} disabled={cambiando} onClick={() => pedirQuitar(r, r.estacionComercio || "este papel")}>
                        Quitar
                      </button>
                    ) : null}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      ) : null}
      <PedirTexto estado={rechazo} onCerrar={() => setRechazo(null)} />
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </section>
  );
}
