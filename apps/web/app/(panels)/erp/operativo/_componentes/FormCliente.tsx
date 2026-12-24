"use client";

import { useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  archivarClienteFinal,
  crearClienteFinal,
  editarClienteFinal,
  parecidosDeClienteFinal,
  type ClienteFinalDatos,
  type ClienteFinalFicha,
  type ClienteFinalParecido,
} from "@/lib/operativo-api";
import AvisoParecido from "./AvisoParecido";
import s from "./formularios.module.css";

const VACIO: ClienteFinalDatos = { nombre: "", contacto: "", telefono: "", correo: "", rfc: "", notas: "" };

const aDatos = (c: ClienteFinalFicha): ClienteFinalDatos => ({
  nombre: c.nombre,
  contacto: c.contacto ?? "",
  telefono: c.telefono ?? "",
  correo: c.correo ?? "",
  rfc: c.rfc ?? "",
  notas: c.notas ?? "",
});

/**
 * Alta y edición del cliente final. Al dar de alta primero se revisa si ya existe: usar el que está evita tener al mismo
 * cliente dos veces con sus ventas repartidas.
 */
export default function FormCliente({
  cliente,
  onCerrar,
  onListo,
}: {
  /** Sin él es un alta. */
  cliente?: ClienteFinalFicha;
  onCerrar: () => void;
  onListo: (c: { id: number; nombre: string }) => void;
}) {
  const { token } = useUser();
  const [datos, setDatos] = useState<ClienteFinalDatos>(() => (cliente ? aDatos(cliente) : VACIO));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parecidos, setParecidos] = useState<ClienteFinalParecido[] | null>(null);
  const falta = datos.nombre.trim().length < 2;
  const poner = (k: keyof ClienteFinalDatos) => (e: { target: { value: string } }) => {
    // Cambiar el nombre o el RFC vuelve a revisar.
    if (k === "nombre" || k === "rfc") setParecidos(null);
    setDatos((d) => ({ ...d, [k]: k === "rfc" ? e.target.value.toUpperCase() : e.target.value }));
  };

  const hacer = async (accion: (t: string) => Promise<void>, siFalla: string) => {
    if (!token || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await accion(token);
    } catch (e) {
      setError(formatApiError(e, siFalla));
    } finally {
      setGuardando(false);
    }
  };

  const guardar = (aunque = false) =>
    void hacer(
      async (t) => {
        if (cliente) {
          const c = await editarClienteFinal(t, cliente.id, datos);
          toast.success("Datos guardados.");
          onListo(c);
          return;
        }
        if (!aunque) {
          // Si la revisión falla no se detiene a nadie: el servidor rechaza el mismo nombre.
          const hay = await parecidosDeClienteFinal(t, { nombre: datos.nombre, rfc: datos.rfc }).catch(() => []);
          if (hay.length) {
            setParecidos(hay);
            return;
          }
        }
        const c = await crearClienteFinal(t, datos);
        toast.success(`${c.nombre} quedó en clientes finales.`);
        onListo(c);
      },
      cliente ? "No se pudo guardar." : "No se pudo dar de alta el cliente.",
    );

  const usar = (p: ClienteFinalParecido) =>
    void hacer(async (t) => {
      if (p.archivado) await archivarClienteFinal(t, p.id, false);
      onListo({ id: p.id, nombre: p.nombre });
    }, "No se pudo reactivar.");

  return (
    <Cajon
      titulo={cliente ? "Editar datos" : "Nuevo cliente final"}
      subtitulo={cliente ? cliente.nombre : "Quien compra algo suelto, sin proyecto ni póliza de servicio"}
      onCerrar={onCerrar}
      pie={
        <>
          <span className={s.pista}>{falta ? "Falta el nombre" : null}</span>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={falta || Boolean(parecidos)} onClick={() => guardar()}>
            {cliente ? "Guardar" : "Guardar cliente"}
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {parecidos ? <AvisoParecido parecidos={parecidos} ocupado={guardando} onUsar={usar} onCrearOtro={() => guardar(true)} /> : null}
      <Field label="Nombre o razón social" required>
        <Input autoFocus value={datos.nombre} maxLength={200} onChange={poner("nombre")} />
      </Field>
      <Field label="Contacto" optional>
        <Input value={datos.contacto ?? ""} maxLength={160} autoComplete="off" onChange={poner("contacto")} />
      </Field>
      <div className={s.dosCampos}>
        <Field label="Teléfono" optional>
          <Input type="tel" inputMode="tel" value={datos.telefono ?? ""} maxLength={40} autoComplete="off" onChange={poner("telefono")} />
        </Field>
        <Field label="Correo" optional>
          <Input type="email" inputMode="email" value={datos.correo ?? ""} maxLength={200} autoComplete="off" onChange={poner("correo")} />
        </Field>
      </div>
      <Field label="RFC" optional hint="Solo si pide factura.">
        <Input value={datos.rfc ?? ""} maxLength={13} autoComplete="off" onChange={poner("rfc")} />
      </Field>
      <Field label="Notas" optional>
        <Textarea rows={3} value={datos.notas ?? ""} maxLength={2000} onChange={poner("notas")} />
      </Field>
    </Cajon>
  );
}
