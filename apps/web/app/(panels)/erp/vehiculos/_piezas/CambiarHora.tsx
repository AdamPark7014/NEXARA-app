"use client";

import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { aCampoFecha, horarioSugerido } from "@/lib/vehiculos-prestamos";
import { cambiarHoraSolicitud, type SolicitudResumen } from "@/lib/vehiculos-api";
import s from "./vehiculos.module.css";

/** Mover la salida y el regreso de una solicitud que nadie ha firmado, sin cancelarla y pedir otra. */
export default function CambiarHora({ solicitud, token, onCerrar, onListo }: { solicitud: SolicitudResumen; token: string; onCerrar: () => void; onListo: () => void }) {
  const [horario, setHorario] = useState(() => horarioSugerido(solicitud.fechaInicioSolicitada, solicitud.fechaFinSolicitada));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const desde = horario.desde ? new Date(horario.desde) : null;
  const hasta = horario.hasta ? new Date(horario.hasta) : null;
  const fallaSalida = desde && desde.getTime() < Date.now() - 60_000 ? "Esa hora ya pasó." : null;
  const fallaRegreso = desde && hasta && hasta <= desde ? "Tiene que ser después de la salida." : null;

  const guardar = async () => {
    if (!desde || !hasta || fallaSalida || fallaRegreso || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await cambiarHoraSolicitud(token, solicitud.id, desde.toISOString(), hasta.toISOString());
      toast.success("Hora cambiada. Te avisamos cuando contesten.");
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo cambiar la hora"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      size="sm"
      onClose={onCerrar}
      title="Cambiar hora"
      description={solicitud.nombreVehiculo || "Vehículo"}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={!desde || !hasta || Boolean(fallaSalida || fallaRegreso)} onClick={() => void guardar()}>
            Guardar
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
        <Field label="Salida" required error={fallaSalida}>
          <Input type="datetime-local" value={horario.desde} min={aCampoFecha(new Date())} onChange={(e) => setHorario((h) => ({ ...h, desde: e.target.value }))} />
        </Field>
        <Field label="Regreso" required error={fallaRegreso}>
          <Input type="datetime-local" value={horario.hasta} min={horario.desde} onChange={(e) => setHorario((h) => ({ ...h, hasta: e.target.value }))} />
        </Field>
      </div>
    </Modal>
  );
}
