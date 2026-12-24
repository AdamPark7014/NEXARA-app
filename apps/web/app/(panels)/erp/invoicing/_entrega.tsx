"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Field, FieldGrid, Input, Select, Textarea } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { saveBlob } from "@/components/finance/download";
import { toast } from "@/components/Toast";
import { buildApiUrl } from "@/lib/api-base";
import { formatApiError } from "@/lib/erp-api";
import type { Notice } from "./_parts";
import s from "./[id]/ficha.module.css";

/**
 * NEXARA · Lo que rodea al timbrado: bajar PDF y XML, mandarlos al cliente, la nota de crédito y si el proveedor
 * de timbrado contesta. Lo comparten la lista y la ficha.
 */

export async function facturasFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(buildApiUrl(`accounting/invoices/${path}`), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(await res.text().catch(() => `HTTP ${res.status}`));
  const texto = await res.text();
  return texto ? JSON.parse(texto) : null;
}

/** Baja un PDF o XML con la sesión (no son ligas públicas). */
export async function bajarArchivo(path: string, nombre: string, token: string, queEs: string) {
  try {
    const res = await fetch(buildApiUrl(`accounting/invoices/${path}`), { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(await res.text().catch(() => `HTTP ${res.status}`));
    saveBlob(await res.blob(), nombre);
  } catch (e) {
    toast.error(formatApiError(e, `No se pudo descargar ${queEs}`));
  }
}

export type ConexionTimbrado = {
  estado: "conectado" | "credenciales" | "sin_respuesta" | "sin_configurar" | "falta_sucursal" | "faltan_series";
  mensaje: string | null;
  ambiente: "pruebas" | "produccion";
  proveedor: string;
  seriesFaltantes: string[];
  puedeCrearSeries: boolean;
};

/** Con el proveedor caído un momento se deja intentar; con la cuenta sin acceso o sin configurar, no. */
export function timbradoBloqueado(c: ConexionTimbrado | null): boolean {
  return Boolean(c && c.estado !== "conectado" && c.estado !== "sin_respuesta");
}

/** Estado del servicio de timbrado y el aviso que le toca a quien factura. */
export function useConexionTimbrado(token: string, puedeCrearSeries: boolean) {
  const [conexion, setConexion] = useState<ConexionTimbrado | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    facturasFetch("pac-conexion", token)
      .then((c) => vivo && setConexion(c))
      .catch(() => vivo && setConexion(null));
    return () => {
      vivo = false;
    };
  }, [token]);

  const pedir = async (path: string, init?: RequestInit) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      const c: ConexionTimbrado = await facturasFetch(path, token, init);
      setConexion(c);
      if (c.estado === "conectado") toast.success("El timbrado ya está listo");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo revisar el servicio de timbrado"));
    } finally {
      setOcupado(false);
    }
  };

  const aviso: Notice | null = conexion?.mensaje
    ? {
        id: "timbrado",
        level: conexion.estado === "sin_respuesta" ? "warning" : "critical",
        text: conexion.mensaje,
        secondaryAction: { label: "Revisar de nuevo", busy: ocupado, onClick: () => void pedir("pac-conexion?forzar=1") },
        action:
          conexion.puedeCrearSeries && puedeCrearSeries
            ? {
                label: conexion.seriesFaltantes.length > 1 ? "Crear series" : "Crear serie",
                busy: ocupado,
                onClick: () => void pedir("pac-series", { method: "POST" }),
              }
            : undefined,
      }
    : null;

  return { conexion, aviso, bloqueado: timbradoBloqueado(conexion) };
}

/** Pie: con qué se timbra y si vale ante el SAT. */
export function textoDeTimbrado(c: ConexionTimbrado): string {
  if (c.proveedor === "mock") return "Timbrado de prueba: las facturas no son fiscales";
  const nombre = c.proveedor[0].toUpperCase() + c.proveedor.slice(1);
  return `Timbra con ${nombre}${c.ambiente === "pruebas" ? " en pruebas: las facturas no son fiscales" : ""}`;
}

/** Separa por coma, punto y coma o espacio, que es como la gente pega varios correos. */
export function separarCorreos(texto: string): string[] {
  return [...new Set(texto.split(/[\s,;]+/).map((c) => c.trim()).filter(Boolean))];
}

export function EnviarModal({
  destino,
  token,
  onClose,
  onEnviado,
}: {
  /** `path` es a dónde se pide: `12/send` o `payments/5/send`. */
  destino: { path: string; titulo: string; correo: string } | null;
  token: string;
  onClose: () => void;
  onEnviado: () => void;
}) {
  const [correo, setCorreo] = useState("");
  const [copias, setCopias] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!destino) return;
    setCorreo(destino.correo);
    setCopias("");
    setMensaje("");
    setError(null);
  }, [destino]);

  const enviar = async () => {
    if (!destino || enviando) return;
    if (!correo.trim()) {
      setError("Escribe el correo del cliente.");
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const r = await facturasFetch(destino.path, token, {
        method: "POST",
        body: JSON.stringify({ email: correo.trim(), cc: separarCorreos(copias), mensaje: mensaje.trim() || undefined }),
      });
      toast.success(`Enviada a ${r.enviadaA}`);
      onEnviado();
      onClose();
    } catch (e) {
      setError(formatApiError(e, "No se pudo enviar"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      open={!!destino}
      onClose={onClose}
      title={destino?.titulo ?? "Enviar"}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>Cerrar</Button>
          <Button size="sm" variant="primary" onClick={() => void enviar()} disabled={enviando}>
            {enviando ? "Enviando…" : "Enviar"}
          </Button>
        </>
      }
    >
      <FieldGrid>
        <Field label="Correo del cliente" hint="Le llegan el PDF y el XML adjuntos.">
          <Input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Con copia" optional hint="Varios correos separados por coma.">
          <Input value={copias} onChange={(e) => setCopias(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Mensaje" optional fullWidth>
          <Textarea rows={3} maxLength={2000} value={mensaje} onChange={(e) => setMensaje(e.target.value)} />
        </Field>
      </FieldGrid>
      {error && (
        <div className={s.errorModal}>
          <Alert tone="danger" role="alert">{error}</Alert>
        </div>
      )}
    </Modal>
  );
}

export function NotaCreditoModal({
  factura,
  token,
  onClose,
  onCreada,
}: {
  factura: { id: number; folio: string } | null;
  token: string;
  onClose: () => void;
  onCreada: (id: number, folio: string) => void;
}) {
  const [alcance, setAlcance] = useState<"todo" | "parte">("todo");
  const [importe, setImporte] = useState("");
  const [motivo, setMotivo] = useState("");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAlcance("todo");
    setImporte("");
    setMotivo("");
    setError(null);
  }, [factura]);

  const crear = async () => {
    if (!factura || creando) return;
    const amount = Number(importe);
    if (alcance === "parte" && !(amount > 0)) {
      setError("Indica el importe a acreditar.");
      return;
    }
    setCreando(true);
    setError(null);
    try {
      const nc = await facturasFetch(`${factura.id}/credit-note`, token, {
        method: "POST",
        body: JSON.stringify({ amount: alcance === "parte" ? amount : undefined, reason: motivo.trim() || undefined }),
      });
      toast.success(`Nota de crédito ${nc.invoiceNumber} creada en borrador`);
      onCreada(nc.id, nc.invoiceNumber);
    } catch (e) {
      setError(formatApiError(e, "No se pudo crear la nota de crédito"));
    } finally {
      setCreando(false);
    }
  };

  return (
    <Modal
      open={!!factura}
      onClose={onClose}
      title={`Nota de crédito de ${factura?.folio ?? ""}`}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>Cerrar</Button>
          <Button size="sm" variant="primary" onClick={() => void crear()} disabled={creando}>
            {creando ? "Creando…" : "Crear borrador"}
          </Button>
        </>
      }
    >
      <FieldGrid>
        <Field label="Cuánto se acredita">
          <Select value={alcance} onChange={(e) => setAlcance(e.target.value as "todo" | "parte")}>
            <option value="todo">Todo lo que queda</option>
            <option value="parte">Una parte</option>
          </Select>
        </Field>
        {alcance === "parte" && (
          <Field label="Importe" hint="Con IVA incluido.">
            <Input type="number" inputMode="decimal" min="0.01" step="0.01" value={importe} onChange={(e) => setImporte(e.target.value)} />
          </Field>
        )}
        <Field label="Motivo" optional fullWidth hint="Aparece en la nota que recibe el cliente.">
          <Input value={motivo} maxLength={250} onChange={(e) => setMotivo(e.target.value)} />
        </Field>
      </FieldGrid>
      <p className={s.aviso}>Se crea en borrador. La factura baja de saldo hasta que la nota se timbra.</p>
      {error && (
        <div className={s.errorModal}>
          <Alert tone="danger" role="alert">{error}</Alert>
        </div>
      )}
    </Modal>
  );
}
