"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { asignarVehiculo, fetchOpcionesDestino, fetchServiciosOpciones, type FilaVehiculo, type OpcionServicio, type OpcionesDestino } from "@/lib/gastos-panel-api";
import { aCampoFecha, regresoSugerido } from "@/lib/vehiculos-prestamos";
import ParaQue, { DESTINO_VACIO, destinoListo, destinoParaApi } from "./ParaQue";
import s from "./vehiculos.module.css";

/** Prestar sin que lo pidan: a quién, para qué y hasta cuándo. */
export default function Prestar({ v, flotilla, onCerrar, onListo }: { v: FilaVehiculo; flotilla: FilaVehiculo[]; onCerrar: () => void; onListo: () => void }) {
  const [opciones, setOpciones] = useState<OpcionesDestino | null>(null);
  const [servicios, setServicios] = useState<OpcionServicio[] | null>(null);
  const [usuarioId, setUsuarioId] = useState("");
  const [para, setPara] = useState(DESTINO_VACIO);
  const [hasta, setHasta] = useState(() => regresoSugerido());
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    fetchOpcionesDestino().then(setOpciones, (e) => setError(formatApiError(e, "No se pudieron cargar las personas y los proyectos")));
    void fetchServiciosOpciones().then(setServicios);
  }, []);

  const persona = opciones?.personas.find((x) => String(x.id) === usuarioId);
  const yaTrae = persona ? flotilla.find((f) => f.id !== v.id && f.conQuien?.id === persona.id) : null;
  const pasado = Boolean(hasta) && new Date(hasta).getTime() <= Date.now();
  const listo = Boolean(usuarioId) && Boolean(hasta) && !pasado && destinoListo(para);

  const guardar = async () => {
    if (!listo || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await asignarVehiculo({
        vehicleId: v.id,
        usuarioId: Number(usuarioId),
        ...destinoParaApi(para),
        hasta: new Date(hasta).toISOString(),
        motivo: motivo.trim() || undefined,
      });
      toast.success(`${v.nombre} queda para ${persona?.nombre ?? "esa persona"}. Al salir registra las fotos.`);
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo prestar el vehículo"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title={`Prestar ${v.nombre}`}
      dirty={Boolean(usuarioId || motivo) && !guardando}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={!listo} onClick={() => void guardar()}>
            Prestar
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
        {v.revision ? (
          <Alert tone="warning" title="Está en revisión">
            {v.revision.motivo}. Préstalo solo si ya se puede manejar.
          </Alert>
        ) : null}
        <Field label="A quién" required>
          <Select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)} disabled={!opciones}>
            <option value="">{opciones || error ? "Elige a la persona" : "Cargando…"}</option>
            {opciones?.personas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </Select>
        </Field>
        {yaTrae ? (
          <Alert tone="info" dense>
            {persona!.nombre} ya trae {yaTrae.nombre}.
          </Alert>
        ) : null}
        <ParaQue valor={para} onChange={setPara} proyectos={opciones?.proyectos ?? null} servicios={servicios} />
        <Field label="Hasta cuándo" required error={pasado ? "Esa hora ya pasó." : undefined}>
          <Input type="datetime-local" value={hasta} min={aCampoFecha(new Date())} onChange={(e) => setHasta(e.target.value)} />
        </Field>
        <Field label="Nota" optional>
          <Input value={motivo} maxLength={250} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. instalación en sitio" />
        </Field>
      </div>
    </Modal>
  );
}
