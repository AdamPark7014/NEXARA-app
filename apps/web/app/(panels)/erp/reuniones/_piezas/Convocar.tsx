"use client";

import { useState } from "react";
import { Alert, Button, Checkbox, DateInput, Field, Input, Segmented, Select, Textarea } from "@/components/base";
import { useLlamadas } from "@/components/llamadas/LlamadasProvider";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { llamadasApi } from "@/lib/llamadas-api";
import {
  MEETING_TYPES,
  MEETING_TYPE_LABEL,
  createMeeting,
  setAttendance,
  suggestedTypeForToday,
  toDateInput,
  todayInput,
  updateMeeting,
  type MeetingDetail,
  type MeetingType,
  type PedidoDeQueEs,
} from "@/lib/meetings-api";
import DeQueEs, { deQueEsCompleto } from "../DeQueEs";
import type { PersonaDelEquipo } from "./Comunes";
import ElegirPersonas from "./ElegirPersonas";
import s from "./tablero.module.css";

type Medio = "PERSONA" | "VIDEO";
const mismos = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Convocar una reunión o cambiar una: qué, cuándo, por dónde, de qué es y quiénes. */
export default function Convocar({
  token,
  personas,
  reunion,
  onCerrar,
  onListo,
}: {
  token: string;
  personas: PersonaDelEquipo[];
  /** Con ella se edita. */
  reunion?: MeetingDetail;
  onCerrar: () => void;
  onListo: (id: number) => Promise<void> | void;
}) {
  const hayVideo = Boolean(useLlamadas()?.modulo?.activo);
  const antes = reunion?.asistentes.map((a) => a.userId) ?? [];
  const [tipo, setTipo] = useState<MeetingType>(reunion?.tipo ?? suggestedTypeForToday());
  const [titulo, setTitulo] = useState(reunion?.titulo ?? "");
  const [fecha, setFecha] = useState(reunion ? toDateInput(reunion.fecha) : todayInput());
  const [hora, setHora] = useState(reunion?.horaInicio ?? "");
  const [medio, setMedio] = useState<Medio>(reunion?.videollamada ? "VIDEO" : "PERSONA");
  const [deQueEs, setDeQueEs] = useState<PedidoDeQueEs>({ destino: reunion?.deQueEs?.destino ?? "INTERNA", id: reunion?.deQueEs?.id ?? null });
  const [agenda, setAgenda] = useState(reunion?.agenda ?? "");
  const [elegidos, setElegidos] = useState<number[]>(antes);
  const [avisar, setAvisar] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);

  const porVenir = !reunion || reunion.estado === "PROGRAMADA";
  const cambiaMedio = hayVideo && porVenir && (!reunion || Boolean(reunion.acceso?.videollamada));
  const faltaHora = medio === "VIDEO" && cambiaMedio && !hora;
  const faltaTitulo = Boolean(reunion) && !titulo.trim();
  const faltaDeQue = !deQueEsCompleto(deQueEs);
  const falta = !fecha || faltaHora || faltaTitulo || faltaDeQue;
  const sucio = Boolean(titulo.trim() !== (reunion?.titulo ?? "") || !mismos(elegidos, antes) || agenda !== (reunion?.agenda ?? ""));

  const guardar = async () => {
    setIntento(true);
    if (falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      let id: number;
      if (reunion) {
        id = reunion.id;
        await updateMeeting(token, id, { titulo: titulo.trim(), fecha, horaInicio: hora, agenda, deQueEs, avisar: porVenir && avisar });
        if (!mismos(elegidos, antes)) {
          const estuvo = new Map(reunion.asistentes.map((a) => [a.userId, a.asistio]));
          await setAttendance(
            token,
            id,
            elegidos.map((userId) => ({ userId, asistio: estuvo.get(userId) ?? !porVenir })),
            porVenir && avisar,
          );
        }
      } else {
        const creada = await createMeeting(token, {
          tipo,
          fecha,
          titulo: titulo.trim() || undefined,
          horaInicio: hora || undefined,
          agenda: agenda.trim() || undefined,
          asistentes: elegidos.length ? elegidos : undefined,
          deQueEs,
          avisar,
        });
        id = creada.id;
      }
      if (cambiaMedio && (medio === "VIDEO") !== Boolean(reunion?.videollamada)) {
        await llamadasApi.videollamadaReunion(token, id, medio === "VIDEO").catch((e) => {
          // La reunión ya quedó: solo falta que suene.
          toast.error(formatApiError(e, "La reunión quedó, pero no se pudo hacer videollamada."));
        });
      }
      toast.success(reunion ? "Reunión actualizada" : "Reunión convocada");
      onCerrar();
      await onListo(id);
    } catch (e) {
      setError(formatApiError(e, reunion ? "No se pudo guardar la reunión." : "No se pudo convocar la reunión."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      dirty={sucio}
      size="lg"
      title={reunion ? "Editar la reunión" : "Nueva reunión"}
      description={reunion ? undefined : "Les llega a su teléfono con el día y la hora."}
      footer={
        <Button variant="primary" loading={guardando} onClick={() => void guardar()}>
          {reunion ? "Guardar" : "Convocar"}
        </Button>
      }
    >
      <div className={s.campos}>
        {error ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        {cambiaMedio ? (
          <Segmented
            items={[
              { id: "PERSONA" as Medio, label: "En persona" },
              { id: "VIDEO" as Medio, label: "Videollamada" },
            ]}
            value={medio}
            onChange={setMedio}
            ariaLabel="Por dónde es"
          />
        ) : null}
        <div className={s.par}>
          {reunion ? null : (
            <Field label="Tipo de reunión">
              <Select value={tipo} onChange={(e) => setTipo(e.target.value as MeetingType)}>
                {MEETING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MEETING_TYPE_LABEL[t]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Título" optional={!reunion} error={intento && faltaTitulo ? "Ponle un título." : null}>
            <Input value={titulo} maxLength={200} placeholder={MEETING_TYPE_LABEL[tipo]} onChange={(e) => setTitulo(e.target.value)} />
          </Field>
        </div>
        <div className={s.par}>
          <Field label="Día" error={intento && !fecha ? "Elige el día." : null}>
            <DateInput value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Field>
          <Field
            label="Hora"
            optional={medio !== "VIDEO"}
            error={intento && faltaHora ? "Una videollamada necesita hora: a esa hora les suena." : null}
            hint={medio === "VIDEO" ? "A esa hora les suena a todos en su app." : undefined}
          >
            <Input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </Field>
        </div>
        <DeQueEs token={token} value={deQueEs} onChange={setDeQueEs} />
        {intento && faltaDeQue ? (
          <Alert tone="warning" role="alert">
            Elige de cuál proyecto o cliente es, o déjala interna.
          </Alert>
        ) : null}
        <ElegirPersonas titulo={porVenir ? "Convocados" : "Estuvieron"} personas={personas} elegidos={elegidos} onCambio={setElegidos} />
        <Field label="Agenda" optional hint={reunion ? undefined : "Si la dejas vacía, se pone la del tipo de reunión."}>
          <Textarea rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)} />
        </Field>
        {porVenir ? (
          <Checkbox
            label="Avisarles en su teléfono"
            description={reunion ? "Si cambia el día o la hora, y a quien se sume." : undefined}
            checked={avisar}
            onChange={(e) => setAvisar(e.target.checked)}
          />
        ) : null}
      </div>
    </Modal>
  );
}
