"use client";

import { useState, type ReactNode } from "react";
import { Alert, Button, DateInput, Field, FilterChip, FilterChips, Input, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  TIPOS_SEGUIMIENTO,
  cuandoToca,
  diaEn,
  instanteMx,
  programarSeguimiento,
  seguimientoHecho,
  type SeguimientoPendiente,
  type TipoSeguimiento,
} from "@/lib/ventas-api";
import type { DeSeguimiento } from "./EmbudoVentas";
import s from "../ventas.module.css";

type Siguiente = { tipo: TipoSeguimiento; dia: string; hora: string; nota: string };
const ATAJOS = [
  { texto: "Hoy", dias: 0 },
  { texto: "Mañana", dias: 1 },
  { texto: "En 3 días", dias: 3 },
  { texto: "En una semana", dias: 7 },
];

/** Cómo y cuándo sigue: atajos de un toque; el día y la hora exactos, si hacen falta. */
function CamposSiguiente({ valor, onCambio, conNota = true }: { valor: Siguiente; onCambio: (v: Siguiente) => void; conNota?: boolean }) {
  return (
    <>
      <div className={s.grupoChips}>
        <span className={s.rotulo}>Cómo</span>
        <FilterChips ariaLabel="Cómo le vas a dar seguimiento">
          {TIPOS_SEGUIMIENTO.map((t) => (
            <FilterChip key={t.id} active={valor.tipo === t.id} onClick={() => onCambio({ ...valor, tipo: t.id })}>
              {t.etiqueta}
            </FilterChip>
          ))}
        </FilterChips>
      </div>
      <div className={s.grupoChips}>
        <span className={s.rotulo}>Cuándo</span>
        <FilterChips ariaLabel="Cuándo">
          {ATAJOS.map((a) => {
            const dia = diaEn(a.dias);
            return (
              <FilterChip key={a.dias} active={valor.dia === dia} onClick={() => onCambio({ ...valor, dia })}>
                {a.texto}
              </FilterChip>
            );
          })}
        </FilterChips>
      </div>
      <div className={s.dosCampos}>
        <Field label="Día">
          <DateInput value={valor.dia} min={diaEn(0)} onChange={(e) => onCambio({ ...valor, dia: e.target.value })} />
        </Field>
        <Field label="Hora">
          <Input type="time" value={valor.hora} onChange={(e) => onCambio({ ...valor, hora: e.target.value })} />
        </Field>
      </div>
      {conNota ? (
        <Field label="Qué hay que hablar" optional>
          <Textarea rows={2} maxLength={1000} value={valor.nota} onChange={(e) => onCambio({ ...valor, nota: e.target.value })} />
        </Field>
      ) : null}
    </>
  );
}

function Pie({ falta, guardando, texto, onCerrar, onGuardar }: { falta: string | null; guardando: boolean; texto: string; onCerrar: () => void; onGuardar: () => void }): ReactNode {
  return (
    <>
      {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
      <Button onClick={onCerrar}>Cancelar</Button>
      <Button variant="primary" loading={guardando} disabled={Boolean(falta) || guardando} onClick={onGuardar}>
        {texto}
      </Button>
    </>
  );
}

/** Programa el siguiente contacto con un prospecto o una oportunidad. */
export function ProgramarSeguimiento({ de, onCerrar, onGuardado }: { de: DeSeguimiento; onCerrar: () => void; onGuardado: () => void }) {
  const { token } = useUser();
  const previo = de.seguimiento;
  const [valor, setValor] = useState<Siguiente>({ tipo: previo?.tipo ?? "llamada", dia: diaEn(1), hora: "12:00", nota: previo?.nota ?? "" });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = valor.dia ? null : "elige el día";

  const guardar = async () => {
    if (!token || falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const datos = { tipo: valor.tipo, cuando: instanteMx(valor.dia, valor.hora), nota: valor.nota.trim() };
      await programarSeguimiento(token, "prospectoId" in de ? { ...datos, prospectoId: de.prospectoId } : { ...datos, oportunidadId: de.oportunidadId });
      toast.success("Seguimiento agendado.");
      onGuardado();
    } catch (e) {
      setError(formatApiError(e, "No se pudo agendar"));
      setGuardando(false);
    }
  };

  return (
    <Cajon titulo="Agendar seguimiento" subtitulo={de.quien} onCerrar={onCerrar} pie={<Pie falta={falta} guardando={guardando} texto="Agendar" onCerrar={onCerrar} onGuardar={() => void guardar()} />}>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {previo ? <Alert tone="info">Ya había uno para {cuandoToca(previo.cuando).texto}. El nuevo lo reemplaza.</Alert> : null}
      <CamposSiguiente valor={valor} onCambio={setValor} />
    </Cajon>
  );
}

const RESPUESTAS = ["No contestó", "Quiere que lo visitemos", "Pidió cotización", "Lo está pensando"];

/** Se hizo: qué dijo y cuándo sigue. Sin siguiente paso, el prospecto se enfría: por eso viene puesto. */
export function CerrarSeguimiento({ seguimiento, onCerrar, onGuardado }: { seguimiento: SeguimientoPendiente; onCerrar: () => void; onGuardado: () => void }) {
  const { token } = useUser();
  const [resultado, setResultado] = useState("");
  const [conSiguiente, setConSiguiente] = useState(true);
  const [valor, setValor] = useState<Siguiente>({ tipo: seguimiento.tipo, dia: diaEn(3), hora: "12:00", nota: "" });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = !resultado.trim() ? "anota qué te dijo" : conSiguiente && !valor.dia ? "elige el día" : null;

  const guardar = async () => {
    if (!token || falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await seguimientoHecho(token, seguimiento.id, {
        resultado: resultado.trim(),
        siguiente: conSiguiente ? { tipo: valor.tipo, cuando: instanteMx(valor.dia, valor.hora), nota: valor.nota.trim() } : null,
      });
      toast.success(conSiguiente ? `Listo. Sigue ${cuandoToca(instanteMx(valor.dia, valor.hora)).texto}.` : "Seguimiento hecho.");
      onGuardado();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar"));
      setGuardando(false);
    }
  };

  return (
    <Cajon titulo="¿Qué te dijo?" subtitulo={seguimiento.quien} onCerrar={onCerrar} pie={<Pie falta={falta} guardando={guardando} texto="Guardar" onCerrar={onCerrar} onGuardar={() => void guardar()} />}>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <FilterChips ariaLabel="Respuestas frecuentes">
        {RESPUESTAS.map((r) => (
          <FilterChip key={r} active={resultado === r} onClick={() => setResultado(r)}>
            {r}
          </FilterChip>
        ))}
      </FilterChips>
      <Field label="Resultado" required>
        <Textarea autoFocus rows={3} maxLength={1000} value={resultado} onChange={(e) => setResultado(e.target.value)} />
      </Field>
      <div className={s.grupoChips}>
        <span className={s.rotulo}>Qué sigue</span>
        <FilterChips ariaLabel="Siguiente paso">
          <FilterChip active={conSiguiente} onClick={() => setConSiguiente(true)}>
            Agendar el siguiente
          </FilterChip>
          <FilterChip active={!conSiguiente} onClick={() => setConSiguiente(false)}>
            Nada por ahora
          </FilterChip>
        </FilterChips>
      </div>
      {conSiguiente ? <CamposSiguiente valor={valor} onCambio={setValor} /> : null}
    </Cajon>
  );
}
