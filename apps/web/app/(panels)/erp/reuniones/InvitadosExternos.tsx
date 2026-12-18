"use client";

import { useState, type FormEvent } from "react";
import CloseIcon from "@mui/icons-material/Close";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import { formatApiError } from "@/lib/erp-api";
import { setInvitadosExternos, type InvitadoExterno } from "@/lib/meetings-api";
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
    <div className={s.caja}>
      <div className={s.cabeza}>
        <span className={s.etiqueta}>De fuera · {invitados.length}</span>
        {!abierto ? (
          <Button size="xs" variant="link" onClick={() => setAbierto(true)}>
            Agregar invitado
          </Button>
        ) : null}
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
        <p className={s.vacio}>Clientes, proveedores o socios que estuvieron en la junta. No necesitan cuenta.</p>
      ) : null}

      {abierto ? (
        <form className={s.form} onSubmit={(e) => void agregar(e)}>
          <label className={s.campo}>
            <span>Nombre</span>
            <input required autoFocus maxLength={120} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Arturo Pérez" />
          </label>
          <label className={s.campo}>
            <span>Empresa</span>
            <input maxLength={120} value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} placeholder="ARTA Producciones" />
          </label>
          <label className={s.campo}>
            <span>Puesto</span>
            <input maxLength={80} value={form.puesto} onChange={(e) => setForm({ ...form, puesto: e.target.value })} placeholder="Director" />
          </label>
          <label className={s.campo}>
            <span>Correo (opcional)</span>
            <input type="email" maxLength={160} value={form.correo} onChange={(e) => setForm({ ...form, correo: e.target.value })} placeholder="arturo@empresa.com" />
          </label>
          <div className={s.acciones}>
            <Button size="sm" variant="primary" type="submit" loading={guardando} iconLeft={<PersonAddAltOutlinedIcon />}>
              Agregar
            </Button>
            <Button size="sm" variant="secondary" type="button" onClick={() => { setAbierto(false); setForm(VACIO); setError(null); }}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : null}
      {error ? <InlineAlert variant="danger" message={error} /> : null}
    </div>
  );
}
