"use client";

import { useState } from "react";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { ORIGENES_PROSPECTO, PROSPECTO_VACIO, crearProspectoVenta, faltaEnProspecto, type ProspectoNuevo } from "@/lib/ventas-api";
import s from "../ventas.module.css";

/** Alta de un prospecto que trae el vendedor: nace a su nombre (9.2). */
export default function NuevoProspecto({ onCerrar, onCreado }: { onCerrar: () => void; onCreado: () => void }) {
  const { token } = useUser();
  const [datos, setDatos] = useState<ProspectoNuevo>(PROSPECTO_VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = faltaEnProspecto(datos);
  const poner = (k: keyof ProspectoNuevo) => (e: { target: { value: string } }) => setDatos((d) => ({ ...d, [k]: e.target.value }));

  const guardar = async () => {
    if (!token || falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await crearProspectoVenta(token, datos);
      toast.success("Prospecto guardado a tu nombre.");
      onCreado();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar el prospecto"));
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo="Nuevo prospecto"
      subtitulo="Alguien que puede comprarnos. Queda a tu nombre."
      onCerrar={onCerrar}
      pie={
        <>
          {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta) || guardando} onClick={() => void guardar()}>
            Guardar prospecto
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Field label="Nombre" hint="De la persona con quien hablas.">
        <Input autoFocus value={datos.nombre} maxLength={180} onChange={poner("nombre")} />
      </Field>
      <Field label="Empresa" optional>
        <Input value={datos.empresa} maxLength={200} onChange={poner("empresa")} />
      </Field>
      <div className={s.dosCampos}>
        <Field label="Teléfono">
          <Input type="tel" inputMode="tel" value={datos.telefono} maxLength={60} onChange={poner("telefono")} />
        </Field>
        <Field label="Correo">
          <Input type="email" inputMode="email" value={datos.correo} maxLength={200} onChange={poner("correo")} />
        </Field>
      </div>
      <Field label="De dónde llegó">
        <Select value={datos.origen} onChange={poner("origen")}>
          {ORIGENES_PROSPECTO.map((o) => (
            <option key={o.id} value={o.id}>
              {o.etiqueta}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Qué busca" optional>
        <Textarea rows={4} value={datos.notas} maxLength={4000} onChange={poner("notas")} />
      </Field>
    </Cajon>
  );
}
