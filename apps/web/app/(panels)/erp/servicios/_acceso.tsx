"use client";

/** Acceso al portal de un cliente o de una sucursal: correo y contraseña. Solo lo ven quienes administran accesos. */
import { useState } from "react";
import { Button, Field, FieldGrid, Input } from "@/components/base";
import { cuando, mensajeError, type Acceso } from "@/lib/servicios-api";
import s from "./servicios.module.css";

export function EstadoAcceso({ acceso }: { acceso: Acceso }) {
  return (
    <span className={s.acceso}>
      <span className={acceso.activo ? s.puntoVerde : s.puntoGris} aria-hidden />
      {acceso.activo
        ? `${acceso.correo}${acceso.ultimoAcceso ? ` · entró ${cuando(acceso.ultimoAcceso)}` : " · aún no entra"}`
        : "Sin acceso al portal"}
    </span>
  );
}

export function FormAcceso({
  acceso,
  guardar,
  alTerminar,
}: {
  acceso: Acceso;
  guardar: (b: { correo?: string; contrasena?: string; quitar?: boolean }) => Promise<unknown>;
  alTerminar: (mensaje: string) => void;
}) {
  const [correo, setCorreo] = useState(acceso.correo ?? "");
  const [contrasena, setContrasena] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function correr(b: { correo?: string; contrasena?: string; quitar?: boolean }, ok: string) {
    setOcupado(true);
    setError(null);
    try {
      await guardar(b);
      setContrasena("");
      alTerminar(ok);
    } catch (e) {
      setError(mensajeError(e, "No se pudo guardar el acceso"));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form
      className={s.formulario}
      onSubmit={(e) => {
        e.preventDefault();
        void correr({ correo, contrasena }, acceso.activo ? "Acceso actualizado." : "Acceso creado.");
      }}
    >
      <FieldGrid columns={2}>
        <Field label="Correo para entrar" error={error}>
          <Input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="off" required />
        </Field>
        <Field label={acceso.activo ? "Contraseña nueva" : "Contraseña"} hint="Mínimo 10, con letras y números">
          <Input type="text" value={contrasena} onChange={(e) => setContrasena(e.target.value)} autoComplete="new-password" required minLength={10} />
        </Field>
      </FieldGrid>
      <div className={s.acciones}>
        {acceso.activo ? (
          <Button type="button" variant="danger-ghost" disabled={ocupado} onClick={() => void correr({ quitar: true }, "Acceso quitado.")}>
            Quitar acceso
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={ocupado}>
          {acceso.activo ? "Cambiar acceso" : "Dar acceso"}
        </Button>
      </div>
    </form>
  );
}
