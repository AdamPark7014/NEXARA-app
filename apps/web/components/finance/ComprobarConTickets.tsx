"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AddAPhotoOutlinedIcon from "@mui/icons-material/AddAPhotoOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import { Alert, Button, Input, StatusBadge, type Tone } from "@/components/base";
import { toast } from "@/components/Toast";
import { getApiAssetOrigin } from "@/lib/api-base";
import {
  ErrorConCodigo,
  fetchComprobacion,
  subirTicketComprobacion,
  type ComprobacionViatico,
} from "@/lib/gestion-viaticos-api";
import s from "./ComprobarConTickets.module.css";

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });
const dia = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" });

const ESTADO: Record<string, { etiqueta: string; tono: Tone }> = {
  PENDIENTE: { etiqueta: "En revisión", tono: "warning" },
  APROBADO: { etiqueta: "Aprobado", tono: "success" },
  FACTURADO: { etiqueta: "Facturado", tono: "success" },
  NO_FACTURABLE: { etiqueta: "Aprobado", tono: "success" },
  RECHAZADO: { etiqueta: "Rechazado", tono: "danger" },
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
 * dudoso no se rechaza: se sube y queda marcado para que administración lo revise. La gestora lo ve de solo lectura.
 */
export default function ComprobarConTickets({ token, viaticoId }: { token: string; viaticoId: number }) {
  const [datos, setDatos] = useState<ComprobacionViatico | null>(null);
  const [oculto, setOculto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  /** La foto que la IA no pudo leer, esperando a que escriban el total. */
  const [pendiente, setPendiente] = useState<{ foto: File; aviso: string } | null>(null);
  const [montoEscrito, setMontoEscrito] = useState("");
  const [ultimasDudas, setUltimasDudas] = useState<string[]>([]);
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
      if (r.avance?.completo) toast.success(r.avance.mensaje);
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

  if (oculto) return null;
  if (!datos) {
    return error ? <Alert tone="danger">{error}</Alert> : <div className={s.cargando} aria-busy="true" />;
  }
  const a = datos.avance;

  return (
    <section className={s.bloque} aria-label="Comprobación con tickets">
      <div className={s.encabezado}>
        <span className={s.titulo}>Comprobación</span>
        <span className={s.cifras}>
          <strong>{MXN.format(a.comprobado)}</strong> de {MXN.format(a.entregado)}
        </span>
      </div>
      <div
        className={s.barra}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={a.porcentaje}
        aria-label="Avance de la comprobación"
      >
        <span style={{ width: `${a.porcentaje}%` }} data-completo={a.completo || undefined} />
      </div>
      <p className={s.mensaje} data-completo={a.completo || undefined}>
        {a.completo ? <CheckCircleRoundedIcon fontSize="inherit" aria-hidden="true" /> : null}
        {a.mensaje}
      </p>

      {ultimasDudas.length ? (
        <Alert tone="warning">Lo revisará administración: {ultimasDudas.join(" ")}</Alert>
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

      {datos.tickets.length ? (
        <ul className={s.lista}>
          {datos.tickets.map((t) => {
            const e = ESTADO[t.estado] ?? { etiqueta: t.estado, tono: "neutral" as Tone };
            return (
              <li key={t.id} data-rechazado={t.estado === "RECHAZADO" || undefined}>
                <a href={`${getApiAssetOrigin()}${t.fotoUrl}`} target="_blank" rel="noreferrer" className={s.foto}>
                  {/\.pdf$/i.test(t.fotoUrl ?? "") ? "Ver PDF" : "Ver foto"}
                </a>
                <div className={s.renglon}>
                  <span className={s.comercio}>
                    {t.estacionComercio || TIPO[t.tipo] || "Ticket"}
                    <span className={s.meta}>
                      {TIPO[t.tipo] ?? t.tipo} · {dia.format(new Date(t.fechaHora))}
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
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
