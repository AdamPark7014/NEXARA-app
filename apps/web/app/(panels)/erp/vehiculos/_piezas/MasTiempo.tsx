"use client";

import { useState } from "react";
import { Alert, Button, Field, FilterChip, FilterChips, Input, LinkButton } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { extenderPrestamo, pedirExtension } from "@/lib/gastos-panel-api";
import { aCampoFecha, atajosDeExtension, conPunto, momentoDe } from "@/lib/vehiculos-prestamos";
import s from "./vehiculos.module.css";

/**
 * Mover el regreso de un préstamo. Quien gestiona lo extiende aquí mismo; quien lo trae lo pide y espera respuesta.
 * Si otra persona ya lo apartó, la API contesta con quién y se decide a propósito.
 */
export default function MasTiempo({
  prestamoId,
  nombre,
  hasta,
  pedido,
  modo,
  onCerrar,
  onListo,
}: {
  prestamoId: number;
  nombre: string;
  /** El regreso acordado hoy. */
  hasta: string | null;
  /** Lo que pidió quien lo trae, para partir de ahí. */
  pedido?: string | null;
  modo: "extender" | "pedir";
  onCerrar: () => void;
  onListo: () => void;
}) {
  const atajos = atajosDeExtension(hasta);
  const [nueva, setNueva] = useState(() => (pedido ? aCampoFecha(new Date(pedido)) : atajos[0]!.valor));
  const [nota, setNota] = useState("");
  const [choque, setChoque] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const fecha = nueva ? new Date(nueva) : null;
  const falla = !fecha
    ? null
    : fecha.getTime() <= Date.now()
      ? "Esa hora ya pasó."
      : hasta && fecha.getTime() <= new Date(hasta).getTime()
        ? "Tiene que ser después del regreso de hoy."
        : null;
  const cambiar = (v: string) => {
    setNueva(v);
    setChoque(null);
  };

  const guardar = async (aunqueChoque = false) => {
    if (!fecha || falla || guardando) return;
    setGuardando(true);
    setError(null);
    const texto = nota.trim() || undefined;
    try {
      if (modo === "pedir") {
        await pedirExtension(prestamoId, { hasta: fecha.toISOString(), motivo: texto });
        toast.success("Enviado. Te avisamos cuando contesten.");
      } else {
        await extenderPrestamo(prestamoId, { hasta: fecha.toISOString(), nota: texto, aunqueChoque: aunqueChoque || undefined });
        toast.success(`${conPunto(`${nombre} se devuelve ${momentoDe(fecha)}`)} Ya se le avisó.`);
      }
      onListo();
    } catch (e) {
      if ((e as { status?: number }).status === 409) setChoque(formatApiError(e, "Otra persona ya lo tiene apartado."));
      else setError(formatApiError(e, "No se pudo guardar"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      onClose={onCerrar}
      title={modo === "pedir" ? "Pedir más tiempo" : "Extender préstamo"}
      description={conPunto(`${nombre} se devuelve ${hasta ? momentoDe(hasta) : "sin fecha acordada"}`)}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={!fecha || Boolean(falla) || Boolean(choque)} onClick={() => void guardar()}>
            {modo === "pedir" ? "Pedir" : "Extender"}
          </Button>
        </>
      }
    >
      <div className={s.campos}>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {choque ? (
          <Alert tone="warning" role="alert" title="Se encima con otro préstamo" action={<LinkButton onClick={() => void guardar(true)}>Extender de todos modos</LinkButton>}>
            {choque}
          </Alert>
        ) : null}
        <FilterChips ariaLabel="Atajos">
          {atajos.map((a) => (
            <FilterChip key={a.texto} active={a.valor === nueva} onClick={() => cambiar(a.valor)}>
              {a.texto}
            </FilterChip>
          ))}
        </FilterChips>
        <Field label="Nuevo regreso" required error={falla}>
          <Input type="datetime-local" value={nueva} min={aCampoFecha(new Date())} onChange={(e) => cambiar(e.target.value)} />
        </Field>
        <Field label={modo === "pedir" ? "Por qué" : "Nota para quien lo trae"} optional>
          <Input value={nota} maxLength={250} onChange={(e) => setNota(e.target.value)} placeholder={modo === "pedir" ? "Ej. falta cablear un piso" : "Ej. regrésalo con tanque lleno"} />
        </Field>
      </div>
    </Modal>
  );
}
