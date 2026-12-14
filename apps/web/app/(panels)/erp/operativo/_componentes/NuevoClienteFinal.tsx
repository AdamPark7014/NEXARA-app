"use client";

import { useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { crearClienteFinal, type ClienteFinalDatos } from "@/lib/operativo-api";
import s from "../operativo.module.css";

export const CLIENTE_VACIO: ClienteFinalDatos = { nombre: "", contacto: "", telefono: "", correo: "", rfc: "", notas: "" };

/** Campos del cliente final: los usa el alta y la ficha. */
export function CamposCliente({ datos, onCambio, autoFocus }: { datos: ClienteFinalDatos; onCambio: (d: ClienteFinalDatos) => void; autoFocus?: boolean }) {
  const poner = (k: keyof ClienteFinalDatos) => (e: { target: { value: string } }) => onCambio({ ...datos, [k]: e.target.value });
  return (
    <>
      <Field label="Nombre o razón social" required>
        <Input autoFocus={autoFocus} value={datos.nombre} maxLength={160} onChange={poner("nombre")} />
      </Field>
      <Field label="Contacto" optional>
        <Input value={datos.contacto ?? ""} maxLength={120} onChange={poner("contacto")} />
      </Field>
      <div className={s.dosCampos}>
        <Field label="Teléfono" optional>
          <Input type="tel" inputMode="tel" value={datos.telefono ?? ""} maxLength={30} onChange={poner("telefono")} />
        </Field>
        <Field label="Correo" optional>
          <Input type="email" inputMode="email" value={datos.correo ?? ""} maxLength={160} onChange={poner("correo")} />
        </Field>
      </div>
      <Field label="RFC" optional hint="Solo si pide factura.">
        <Input value={datos.rfc ?? ""} maxLength={13} onChange={(e) => onCambio({ ...datos, rfc: e.target.value.toUpperCase() })} />
      </Field>
      <Field label="Notas" optional>
        <Textarea rows={3} value={datos.notas ?? ""} maxLength={2000} onChange={poner("notas")} />
      </Field>
    </>
  );
}

export default function NuevoClienteFinal({ onCerrar, onCreado }: { onCerrar: () => void; onCreado: (c: { id: number; nombre: string }) => void }) {
  const { token } = useUser();
  const [datos, setDatos] = useState<ClienteFinalDatos>(CLIENTE_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = datos.nombre.trim().length < 2 ? "escribe el nombre" : null;

  const guardar = async () => {
    if (!token || falta) return;
    setGuardando(true);
    setError(null);
    try {
      const c = await crearClienteFinal(token, datos);
      toast.success(`${c.nombre} quedó en tus clientes finales.`);
      onCreado(c);
    } catch (e) {
      setError(formatApiError(e, "No se pudo dar de alta el cliente"));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo="Nuevo cliente final"
      subtitulo="Quien compra algo suelto, sin proyecto ni póliza de servicio"
      onCerrar={onCerrar}
      pie={
        <>
          {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta) || guardando} onClick={() => void guardar()}>
            Guardar cliente
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <CamposCliente datos={datos} onCambio={setDatos} autoFocus />
    </Cajon>
  );
}
