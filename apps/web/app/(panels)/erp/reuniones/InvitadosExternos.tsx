"use client";

import { useState, type FormEvent } from "react";
import CloseIcon from "@mui/icons-material/Close";
import { Alert, Button, Field, Input, LinkButton } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import { setInvitadosExternos, type InvitadoExterno } from "@/lib/meetings-api";
import t from "./_piezas/tablero.module.css";
import s from "./invitados.module.css";

const VACIO = { nombre: "", empresa: "", puesto: "", correo: "" };

/**
 * Invitados de fuera de la empresa (Adam, 11-12-2026): «Arturo de Arta Producciones» o alguien del
 * IPADE. Salen en la lista de la reunión, en la minuta y en su PDF; no reciben cuenta.
 */
export default function InvitadosExternos({
  token,
  meetingId,
  invitados,
  onCambio,
}: {
  token: string;
  meetingId: number;
  invitados: InvitadoExterno[];
  onCambio: (lista: InvitadoExterno[]) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const guardar = async (lista: InvitadoExterno[]) => {
    setGuardando(true);
    setError(null);
    try {
      onCambio(await setInvitadosExternos(token, meetingId, lista));
      return true;
    } catch (e) {
      setError(formatApiError(e, "No se pudieron guardar los invitados."));
      return false;
    } finally {
      setGuardando(false);
    }
  };

  const agregar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.nombre.trim()) return;
    const nuevo: InvitadoExterno = {
      nombre: form.nombre.trim(),
      empresa: form.empresa.trim() || null,
      puesto: form.puesto.trim() || null,
      correo: form.correo.trim() || null,
    };
    if (await guardar([...invitados, nuevo])) {
      setForm(VACIO);
      setAbierto(false);
    }
  };

  return (
    <div className={t.dato}>
      <div className={t.renglon}>
        <p className={t.rotulo}>De fuera{invitados.length ? ` · ${invitados.length}` : ""}</p>
        {!abierto ? <LinkButton onClick={() => setAbierto(true)}>Agregar invitado</LinkButton> : null}
      </div>

      {invitados.length ? (
        <ul className={s.lista}>
          {invitados.map((i, n) => (
            <li key={`${i.nombre}-${n}`} className={s.chip}>
              <span className={s.nombre}>{i.nombre}</span>
              {i.empresa || i.puesto || i.clienteId ? (
                <span className={s.detalle}>{[i.clienteId ? "Cliente" : null, i.puesto, i.empresa].filter(Boolean).join(" · ")}</span>
              ) : null}
              <button
                type="button"
                className={s.quitar}
                aria-label={`Quitar a ${i.nombre}`}
                disabled={guardando}
                onClick={() => void guardar(invitados.filter((_, k) => k !== n))}
              >
                <CloseIcon aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : !abierto ? (
        <p className={t.pista}>Clientes, proveedores o socios en la reunión. Salen en la minuta y no necesitan cuenta.</p>
      ) : null}

      {abierto ? (
        <form className={t.campos} onSubmit={(e) => void agregar(e)}>
          <div className={t.par}>
            <Field label="Nombre">
              <Input required autoFocus maxLength={120} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
            </Field>
            <Field label="Empresa" optional>
              <Input maxLength={120} value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} />
            </Field>
            <Field label="Puesto" optional>
              <Input maxLength={80} value={form.puesto} onChange={(e) => setForm({ ...form, puesto: e.target.value })} />
            </Field>
            <Field label="Correo" optional>
              <Input type="email" maxLength={160} value={form.correo} onChange={(e) => setForm({ ...form, correo: e.target.value })} />
            </Field>
          </div>
          <div className={t.junto}>
            <Button size="sm" variant="primary" type="submit" loading={guardando}>
              Agregar
            </Button>
            <Button size="sm" onClick={() => (setAbierto(false), setForm(VACIO), setError(null))}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
    </div>
  );
}
