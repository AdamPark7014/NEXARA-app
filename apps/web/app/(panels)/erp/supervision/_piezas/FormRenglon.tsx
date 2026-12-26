"use client";

import { useState } from "react";
import DictadoBoton from "@/components/DictadoBoton";
import { Alert, Button, Field, Input, Segmented, Select, Textarea } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import type { EquipoSupervision, PersonaEquipo, PrioridadRenglon } from "@/lib/supervision-api";
import { deQueEs, horaDe, type Borrador } from "@/lib/supervision-plan";
import s from "./supervision.module.css";

type Que = "PROYECTO" | "SERVICIO" | "INTERNO";
const QUE: Array<{ id: Que; label: string }> = [
  { id: "PROYECTO", label: "Proyecto" },
  { id: "SERVICIO", label: "Servicio" },
  { id: "INTERNO", label: "Interna" },
];
const PRIORIDADES: Array<{ id: PrioridadRenglon; label: string }> = [
  { id: "alta", label: "Alta" },
  { id: "media", label: "Media" },
  { id: "baja", label: "Baja" },
];

/** Agregar o corregir un renglón: quién, qué, de qué es y a qué hora. */
export default function FormRenglon({
  renglon,
  nuevo = false,
  datos,
  onGuardar,
  onQuitar,
  onCerrar,
}: {
  renglon: Borrador;
  nuevo?: boolean;
  datos: EquipoSupervision | null;
  /** Si falla, el error se queda aquí con lo escrito. */
  onGuardar: (r: Borrador) => Promise<void> | void;
  onQuitar?: () => Promise<void> | void;
  onCerrar: () => void;
}) {
  const [r, setR] = useState<Borrador>(renglon);
  const [que, setQue] = useState<Que | null>(() => (deQueEs(renglon) as Que | null) ?? (renglon.proyectoNombre ? "PROYECTO" : renglon.clienteNombre ? "SERVICIO" : null));
  const [mas, setMas] = useState(Boolean(renglon.como || renglon.porque));
  const [intento, setIntento] = useState(false);
  const [ocupado, setOcupado] = useState<"guardar" | "quitar" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const poner = (cambio: Partial<Borrador>) => setR((prev) => ({ ...prev, ...cambio }));

  const personas = [...(datos?.equipo ?? []), ...(datos?.otros ?? [])];
  const fuera = r.personaId && !personas.some((p) => p.id === r.personaId) ? r.personaId : null;
  const yaTiene = r.personaId ? (datos?.yaTienen ?? []).filter((t) => t.personaId === r.personaId && t.id !== r.actividadCreadaId) : [];
  const desde = horaDe(r.horarioEstimado) ?? "";
  const hasta = horaDe(r.horarioFin) ?? "";
  const falta = {
    persona: !r.personaId,
    actividad: r.actividad.trim().length < 3,
    que: !que || (que === "PROYECTO" && !r.proyectoId) || (que === "SERVICIO" && !r.clienteId),
    hora: Boolean(hasta && (!desde || hasta <= desde)),
  };

  const elegirPersona = (valor: string) => {
    const p = personas.find((x) => String(x.id) === valor);
    poner({ personaId: p?.id ?? null, personaNombre: p?.nombre ?? "" });
  };
  const elegirQue = (q: Que) => {
    setQue(q);
    // Es de una sola cosa: al cambiar se suelta la otra.
    if (q !== "PROYECTO") poner({ proyectoId: null, proyectoNombre: "" });
    if (q !== "SERVICIO") poner({ clienteId: null, clienteNombre: "" });
  };
  const hacer = async (cual: "guardar" | "quitar", fn: () => Promise<void> | void) => {
    if (ocupado) return;
    setOcupado(cual);
    setError(null);
    try {
      await fn();
      onCerrar();
    } catch (e) {
      setError(formatApiError(e, cual === "guardar" ? "No se pudo guardar el renglón." : "No se pudo quitar el renglón."));
      setOcupado(null);
    }
  };
  const guardar = () => {
    setIntento(true);
    if (Object.values(falta).some(Boolean)) return;
    void hacer("guardar", () => onGuardar({ ...r, actividad: r.actividad.trim(), interna: que === "INTERNO" }));
  };
  const opcion = (p: PersonaEquipo) => (
    <option key={p.id} value={p.id}>
      {p.nombre}
      {p.puesto ? ` · ${p.puesto}` : ""}
    </option>
  );

  return (
    <Modal
      open
      onClose={onCerrar}
      dirty={JSON.stringify(r) !== JSON.stringify(renglon)}
      title={nuevo ? "Agregar renglón" : "Corregir renglón"}
      footer={
        <>
          {onQuitar ? (
            <Button variant="ghost" loading={ocupado === "quitar"} disabled={ocupado === "guardar"} onClick={() => void hacer("quitar", onQuitar)}>
              Quitar del plan
            </Button>
          ) : null}
          <Button variant="primary" loading={ocupado === "guardar"} disabled={ocupado === "quitar"} onClick={guardar}>
            {nuevo ? "Agregar" : "Guardar"}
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
        <Field
          label="Quién"
          error={intento && falta.persona ? "Elige a la persona." : null}
          hint={yaTiene.length ? `Ese día ya tiene: ${yaTiene.map((t) => t.titulo).join(", ")}.` : !r.personaId && r.personaNombre ? `El texto decía «${r.personaNombre}».` : undefined}
        >
          <Select value={r.personaId ?? ""} onChange={(e) => elegirPersona(e.target.value)}>
            <option value="">Elige a la persona</option>
            {fuera ? <option value={fuera}>{r.personaNombre}</option> : null}
            {datos?.otros.length ? (
              <>
                <optgroup label={datos.equipo.length > 1 ? "Tu gente" : "Tú"}>{datos.equipo.map(opcion)}</optgroup>
                <optgroup label="De otras áreas">{datos.otros.map(opcion)}</optgroup>
              </>
            ) : (
              datos?.equipo.map(opcion)
            )}
          </Select>
        </Field>
        <div className={s.conDictado}>
          <Field label="Qué va a hacer" error={intento && falta.actividad ? "Escribe qué va a hacer." : null}>
            <Textarea rows={2} maxLength={500} value={r.actividad} placeholder="Instalación día 2: cámaras 11 a 20" onChange={(e) => poner({ actividad: e.target.value })} />
          </Field>
          <DictadoBoton onTexto={(t) => setR((prev) => ({ ...prev, actividad: [prev.actividad.trim(), t.trim()].filter(Boolean).join(" ").slice(0, 500) }))} />
        </div>
        <fieldset className={s.grupo}>
          <legend>De qué es</legend>
          <Segmented<Que | ""> ariaLabel="De qué es" value={que ?? ""} onChange={(q) => q && elegirQue(q)} items={QUE} />
          {que === "PROYECTO" ? (
            <Select
              aria-label="Proyecto"
              value={r.proyectoId ?? ""}
              onChange={(e) => {
                const p = datos?.proyectos.find((x) => String(x.id) === e.target.value);
                poner({ proyectoId: p?.id ?? null, proyectoNombre: p?.nombre ?? "", clienteId: null, clienteNombre: "" });
              }}
            >
              <option value="">Elige el proyecto</option>
              {r.proyectoId && !datos?.proyectos.some((p) => p.id === r.proyectoId) ? <option value={r.proyectoId}>{r.proyectoNombre}</option> : null}
              {datos?.proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                  {p.cliente && !p.nombre.includes(p.cliente) ? ` · ${p.cliente}` : ""}
                </option>
              ))}
            </Select>
          ) : null}
          {que === "SERVICIO" ? (
            <Select
              aria-label="Cliente de servicio"
              value={r.clienteId ?? ""}
              onChange={(e) => {
                const c = datos?.clientes.find((x) => String(x.id) === e.target.value);
                poner({ clienteId: c?.id ?? null, clienteNombre: c?.nombre ?? "", proyectoId: null, proyectoNombre: "" });
              }}
            >
              <option value="">{datos && !datos.clientes.length ? "No hay clientes de servicio activos" : "Elige el cliente"}</option>
              {r.clienteId && !datos?.clientes.some((c) => c.id === r.clienteId) ? <option value={r.clienteId}>{r.clienteNombre}</option> : null}
              {datos?.clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Select>
          ) : null}
          {que === "INTERNO" ? <span className={s.pista}>No se carga a ningún proyecto ni cliente: oficina, compras, capacitación.</span> : null}
          {intento && falta.que ? (
            <span className={s.falta} role="alert">
              {!que ? "Di de qué es: así las horas caen donde deben." : que === "PROYECTO" ? "Elige el proyecto." : "Elige el cliente."}
            </span>
          ) : null}
        </fieldset>
        <div className={s.par}>
          <Field label="Desde" optional>
            <Input type="time" value={desde} onChange={(e) => poner({ horarioEstimado: e.target.value })} />
          </Field>
          <Field label="Hasta" optional error={intento && falta.hora ? (desde ? "Va después de la hora de inicio." : "Pon también la de inicio.") : null}>
            <Input type="time" value={hasta} onChange={(e) => poner({ horarioFin: e.target.value })} />
          </Field>
        </div>
        <fieldset className={s.grupo}>
          <legend>Prioridad</legend>
          <Segmented ariaLabel="Prioridad" value={r.prioridad} onChange={(p) => poner({ prioridad: p })} items={PRIORIDADES} />
        </fieldset>
        {mas ? (
          <>
            <Field label="Cómo o hasta dónde" optional>
              <Textarea rows={2} maxLength={800} value={r.como} onChange={(e) => poner({ como: e.target.value })} />
            </Field>
            <Field label="Para qué" optional>
              <Textarea rows={2} maxLength={800} value={r.porque} onChange={(e) => poner({ porque: e.target.value })} />
            </Field>
          </>
        ) : (
          <button type="button" className={s.masDatos} onClick={() => setMas(true)}>
            Agregar cómo y para qué
          </button>
        )}
      </div>
    </Modal>
  );
}
