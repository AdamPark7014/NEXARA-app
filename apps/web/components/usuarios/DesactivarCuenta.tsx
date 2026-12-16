"use client";

/**
 * Desactivar una cuenta que todavía tiene cotizaciones abiertas (fila 1.6, maqueta «Usuarios y accesos»: «Desactivar
 * pregunta a quién pasan sus 3 cotizaciones abiertas»). Sin elegir a alguien no se desactiva: así ninguna cotización
 * queda sin dueño. Pasarlas es «Mandar a»: el autor y el folio no cambian.
 */
import { useState } from "react";
import Modal from "@/components/ui/Modal";
import { Button, Field, Select } from "@/components/base";
import s from "./AccesosDePersona.module.css";

export type CotizacionAbierta = { id: number; folio: string; cliente: string | null; proyecto: string | null };
export type Candidato = { id: number; nombre: string; puesto?: string | null };

export type DesactivarCuentaProps = {
  open: boolean;
  nombre: string;
  cotizaciones: CotizacionAbierta[];
  candidatos: Candidato[];
  ocupado?: boolean;
  onCancelar: () => void;
  onConfirmar: (aUserId: number) => void;
};

export default function DesactivarCuenta({ open, nombre, cotizaciones, candidatos, ocupado, onCancelar, onConfirmar }: DesactivarCuentaProps) {
  const [a, setA] = useState("");
  const n = cotizaciones.length;
  const pregunta = n === 1 ? "¿A quién pasa su cotización abierta?" : `¿A quién pasan sus ${n} cotizaciones abiertas?`;
  return (
    <Modal
      open={open}
      onClose={onCancelar}
      title={`Desactivar a ${nombre}`}
      description="Ya no podrá iniciar sesión hasta que se vuelva a activar."
      footer={
        <>
          <Button variant="ghost" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
          <Button variant="danger" onClick={() => onConfirmar(Number(a))} disabled={!a || ocupado} loading={ocupado}>
            Pasar y desactivar
          </Button>
        </>
      }
    >
      <p className={s.titulo}>{pregunta}</p>
      <ul className={s.accesos} style={{ margin: "8px 0 16px" }}>
        {cotizaciones.map((c) => (
          <li key={c.id} className={s.leido}>
            {c.folio}
            <span className={s.leidoAyuda}>{[c.cliente, c.proyecto].filter(Boolean).join(" · ") || "Sin cliente todavía"}</span>
          </li>
        ))}
      </ul>
      <Field label={n === 1 ? "Pasa a" : "Pasan a"} hint={n === 1 ? "Le llega un aviso. Quien la armó y el folio no cambian." : "Le llega un aviso. Quien las armó y los folios no cambian."}>
        <Select value={a} onChange={(e) => setA(e.target.value)} disabled={ocupado}>
          <option value="">Elige a una persona</option>
          {candidatos.map((c) => (
            <option key={c.id} value={String(c.id)}>{c.puesto ? `${c.nombre} · ${c.puesto}` : c.nombre}</option>
          ))}
        </Select>
      </Field>
    </Modal>
  );
}
