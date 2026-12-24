"use client";

import { useEffect, useState } from "react";
import { Alert, Button, DateInput, Field } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { elDia } from "@/lib/almacen-resumen-api";
import { formatApiError } from "@/lib/erp-api";
import { moverDevolucion } from "@/lib/herramientas-api";

export type PrestamoPorMover = { id: number; herramienta: string; persona: string; vuelve: string; desde?: string };

/** «Otra fecha»: cambia el día en que vuelve, sin rechazar ni volver a pedir. */
export default function OtraFecha({
  token,
  hoy,
  prestamo,
  onCerrar,
  onListo,
}: {
  token: string;
  hoy: string;
  prestamo: PrestamoPorMover | null;
  onCerrar: () => void;
  onListo: (mensaje: string) => void;
}) {
  const [dia, setDia] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!prestamo) return;
    setDia(prestamo.vuelve >= hoy ? prestamo.vuelve : "");
    setError(null);
    setGuardando(false);
  }, [prestamo, hoy]);

  if (!prestamo) return null;
  // La devolución no puede quedar antes de hoy ni antes del día en que empieza.
  const minimo = prestamo.desde && prestamo.desde > hoy ? prestamo.desde : hoy;

  const guardar = async () => {
    if (guardando) return;
    if (!dia) {
      setError("Elige qué día la devuelve.");
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const { vuelve } = await moverDevolucion(token, prestamo.id, dia);
      onListo(`${prestamo.herramienta}: ahora se devuelve ${elDia(vuelve, hoy)}. Se le avisó a ${prestamo.persona.split(" ")[0]}.`);
      onCerrar();
    } catch (e) {
      setError(formatApiError(e, "No se pudo cambiar la fecha"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      title={`Otra fecha para ${prestamo.herramienta}`}
      description={`${prestamo.persona} la devolvería ${elDia(prestamo.vuelve, hoy)}. Le llega un aviso con el día nuevo.`}
      onClose={() => {
        if (!guardando) onCerrar();
      }}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} onClick={() => void guardar()}>
            Guardar fecha
          </Button>
        </>
      }
    >
      <Field label="Se devuelve el" required>
        <DateInput
          controlSize="lg"
          value={dia}
          min={minimo}
          onChange={(e) => {
            setDia(e.target.value);
            setError(null);
          }}
        />
      </Field>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
    </Modal>
  );
}
