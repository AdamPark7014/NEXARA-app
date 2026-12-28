"use client";

import { useState } from "react";
import { Alert, Button, Checkbox, DateInput, Field, Segmented, Select, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { soloSusTareas } from "@/lib/solo-sus-tareas";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { AGREEMENT_KIND_LABEL, addAgreement, toDateInput, updateAgreement, type Agreement, type AgreementKind } from "@/lib/meetings-api";
import type { PersonaDelEquipo } from "./Comunes";
import s from "./tablero.module.css";

const TIPOS: Array<{ id: AgreementKind; label: string }> = [
  { id: "ACUERDO", label: "Acuerdo" },
  { id: "LECCION", label: "Lección" },
  { id: "RIESGO", label: "Riesgo" },
];
const PREGUNTA: Record<AgreementKind, string> = { ACUERDO: "Qué se acordó", LECCION: "Qué aprendimos", RIESGO: "Qué puede salir mal" };

/** Registrar un acuerdo, una lección o un riesgo de una reunión, o corregir uno ya guardado. */
export default function FormAcuerdo({
  token,
  meetingId,
  personas,
  acuerdo,
  onCerrar,
  onGuardado,
}: {
  token: string;
  meetingId: number;
  personas: PersonaDelEquipo[];
  /** Con él se corrige; sin él es uno nuevo. */
  acuerdo?: Agreement;
  onCerrar: () => void;
  onGuardado: () => Promise<void> | void;
}) {
  const [tipo, setTipo] = useState<AgreementKind>(acuerdo?.tipo ?? "ACUERDO");
  const [descripcion, setDescripcion] = useState(acuerdo?.descripcion ?? "");
  const [responsableId, setResponsableId] = useState(acuerdo?.responsableId ? String(acuerdo.responsableId) : "");
  const [fecha, setFecha] = useState(toDateInput(acuerdo?.fechaCompromiso));
  const [actividad, setActividad] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);
  const esAcuerdo = tipo === "ACUERDO";
  const { user } = useUser();
  // Quien solo agrega lo suyo la solicita a su superior; la API la manda y dice a quién.
  const solicita = soloSusTareas(user) && Number(responsableId) !== Number(user?.id);
  const faltaTexto = !descripcion.trim();
  const faltaQuien = esAcuerdo && !responsableId;

  const guardar = async () => {
    setIntento(true);
    if (faltaTexto || faltaQuien || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      if (acuerdo) {
        await updateAgreement(token, meetingId, acuerdo.id, {
          descripcion: descripcion.trim(),
          ...(esAcuerdo ? { responsableId: Number(responsableId), fechaCompromiso: fecha || null } : {}),
        });
        toast.success("Quedó corregido");
      } else {
        const r = await addAgreement(token, meetingId, {
          tipo,
          descripcion: descripcion.trim(),
          responsableId: esAcuerdo ? Number(responsableId) : null,
          fechaCompromiso: esAcuerdo ? fecha || null : null,
          crearActividad: esAcuerdo && actividad,
        });
        if (r.avisoActividad) (r.solicitada ? toast.success : toast.error)(r.avisoActividad);
        if (!r.solicitada) toast.success(r.activity?.id ? "Acuerdo guardado y ya es actividad" : `${AGREEMENT_KIND_LABEL[tipo]} en la reunión`);
      }
      await onGuardado();
      onCerrar();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      dirty={!acuerdo && Boolean(descripcion.trim())}
      title={acuerdo ? "Corregir el acuerdo" : "Registrar en la reunión"}
      footer={
        <Button variant="primary" loading={guardando} onClick={() => void guardar()}>
          Guardar
        </Button>
      }
    >
      <div className={s.campos}>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {acuerdo ? null : <Segmented items={TIPOS} value={tipo} onChange={setTipo} ariaLabel="Qué se registra" />}
        <Field label={PREGUNTA[tipo]} error={intento && faltaTexto ? "Escríbelo para guardarlo." : null}>
          <Textarea rows={3} value={descripcion} maxLength={600} onChange={(e) => setDescripcion(e.target.value)} />
        </Field>
        {esAcuerdo ? (
          <>
            <div className={s.par}>
              <Field label="A quién le toca" error={intento && faltaQuien ? "Un acuerdo necesita a alguien a cargo." : null}>
                <Select value={responsableId} onChange={(e) => setResponsableId(e.target.value)}>
                  <option value="">Elige a la persona</option>
                  {personas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                  {acuerdo?.responsable && !personas.some((p) => p.id === acuerdo.responsable!.id) ? (
                    <option value={acuerdo.responsable.id}>{acuerdo.responsable.nombre}</option>
                  ) : null}
                </Select>
              </Field>
              <Field label="Para cuándo">
                <DateInput value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </Field>
            </div>
            {acuerdo ? (
              acuerdo.activity ? (
                <p className={s.pista}>
                  Su actividad {acuerdo.activity.anNumber} ya está creada. Si cambia de persona o de día, muévela también en Actividades.
                </p>
              ) : null
            ) : (
              <Checkbox
                label={solicita ? "Solicitar su actividad" : "Crear su actividad"}
                description={solicita ? "Se le pide a tu superior, que la crea y la asigna." : "Le llega a quien le toca, para ese día."}
                checked={actividad}
                onChange={(e) => setActividad(e.target.checked)}
              />
            )}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
