"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, DateInput, Field, Input, Select, Textarea } from "@/components/base";
import BotonArchivoRh from "@/components/hr/BotonArchivoRh";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  TIPOS_INCIDENCIA,
  cargarPersonal,
  corregirIncidencia,
  hoyMx,
  primerNombre,
  registrarIncidencia,
  seDecide,
  type IncidenciaDetalle,
  type PersonaRh,
} from "@/lib/incidencias-rh";
import s from "./incidencias.module.css";

type Datos = { userId: string; fecha: string; tipo: string; concepto: string; cantidad: string; monto: string; justificanteUrl: string; porDecidir: boolean };

/** Registrar a mano lo que no llega solo, o corregir lo que se capturó mal. */
export default function FormIncidencia({
  incidencia,
  onCerrar,
  onListo,
}: {
  /** Sin ella es un registro nuevo. */
  incidencia?: IncidenciaDetalle;
  onCerrar: () => void;
  onListo: (r: { id: number; fecha: string }) => void;
}) {
  const { token, user } = useUser();
  const [datos, setDatos] = useState<Datos>(() => ({
    userId: incidencia ? String(incidencia.persona.id) : "",
    fecha: incidencia?.fecha ?? hoyMx(),
    tipo: incidencia?.tipo ?? "OTRO",
    concepto: incidencia?.titulo ?? "",
    cantidad: incidencia?.cantidad != null ? String(incidencia.cantidad) : "",
    monto: incidencia?.monto != null ? String(incidencia.monto) : "",
    justificanteUrl: incidencia?.justificanteUrl ?? "",
    porDecidir: true,
  }));
  const [personas, setPersonas] = useState<PersonaRh[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const poner = <K extends keyof Datos>(k: K, v: Datos[K]) => setDatos((d) => ({ ...d, [k]: v }));

  useEffect(() => {
    if (!token || incidencia) return;
    let vivo = true;
    cargarPersonal(token)
      // Las propias las registra otra persona; el servidor tampoco lo permite.
      .then((p) => vivo && setPersonas(p.filter((x) => x.id !== Number(user?.id))))
      .catch((e) => vivo && setError(formatApiError(e, "No se pudo cargar la lista de personas.")));
    return () => {
      vivo = false;
    };
  }, [token, incidencia, user?.id]);

  const tipo = TIPOS_INCIDENCIA.find((t) => t.clave === datos.tipo) as { nombre: string; unidad?: string; conMonto?: boolean } | undefined;
  const llevaMonto = Boolean(tipo?.conMonto) || datos.tipo === "FALTA_INJUSTIFICADA";
  const sePuedeDecidir = !incidencia && seDecide(datos.tipo);
  const falta = !datos.userId
    ? "Falta la persona"
    : datos.concepto.trim().length < 2
      ? "Falta qué pasó"
      : tipo?.conMonto && !(Number(datos.monto) > 0)
        ? "Falta el monto"
        : null;

  const guardar = async () => {
    if (!token || guardando || falta) return;
    setGuardando(true);
    setError(null);
    const cuerpo = {
      fecha: datos.fecha,
      tipo: datos.tipo,
      concepto: datos.concepto.trim(),
      cantidad: tipo?.unidad ? datos.cantidad || null : null,
      monto: llevaMonto ? datos.monto || null : null,
      justificanteUrl: datos.justificanteUrl || null,
    };
    try {
      if (incidencia) {
        await corregirIncidencia(token, incidencia.id, cuerpo);
        toast.success("Datos corregidos.");
        onListo({ id: incidencia.id, fecha: datos.fecha });
        return;
      }
      const r = await registrarIncidencia(token, { ...cuerpo, userId: Number(datos.userId), porDecidir: sePuedeDecidir && datos.porDecidir });
      toast.success("Incidencia registrada.");
      onListo({ id: r.id, fecha: datos.fecha });
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo={incidencia ? "Corregir datos" : "Registrar incidencia"}
      subtitulo={incidencia ? incidencia.persona.nombre : "Lo de Asistencia, Almacén y Actividades llega solo; aquí va lo demás"}
      onCerrar={onCerrar}
      pie={
        <>
          <span className={s.pista}>{falta}</span>
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta)} onClick={() => void guardar()}>
            {incidencia ? "Guardar" : "Registrar"}
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {incidencia ? null : (
        <Field label="Persona" required>
          <Select value={datos.userId} disabled={!personas} onChange={(e) => poner("userId", e.target.value)}>
            <option value="">{personas ? "Elige…" : "Cargando…"}</option>
            {(personas ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className={s.dosCampos}>
        <Field label="Qué es" required>
          <Select value={datos.tipo} onChange={(e) => poner("tipo", e.target.value)}>
            {TIPOS_INCIDENCIA.map((t) => (
              <option key={t.clave} value={t.clave}>
                {t.nombre}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Cuándo fue" required>
          <DateInput value={datos.fecha} onChange={(e) => poner("fecha", e.target.value || hoyMx())} />
        </Field>
      </div>
      <Field label="Qué pasó" required>
        <Textarea rows={3} maxLength={200} value={datos.concepto} onChange={(e) => poner("concepto", e.target.value)} />
      </Field>
      {tipo?.unidad || llevaMonto ? (
        <div className={s.dosCampos}>
          {tipo?.unidad ? (
            <Field label={tipo.unidad} optional>
              <Input type="number" inputMode="decimal" min={0} step="0.5" value={datos.cantidad} onChange={(e) => poner("cantidad", e.target.value)} />
            </Field>
          ) : null}
          {llevaMonto ? (
            <Field label="Monto" required={Boolean(tipo?.conMonto)} optional={!tipo?.conMonto} hint="En pesos. Entra a la nómina cuando Dirección lo pasa.">
              <Input type="number" inputMode="decimal" min={0} step="0.01" value={datos.monto} onChange={(e) => poner("monto", e.target.value)} />
            </Field>
          ) : null}
        </div>
      ) : null}
      <Field label="Justificante" optional hint={datos.justificanteUrl ? "Ya está guardado. Puedes cambiarlo." : "Una foto o un PDF."}>
        <BotonArchivoRh token={token} onError={setError} onListo={(url) => poner("justificanteUrl", url)}>
          {datos.justificanteUrl ? "Cambiar el archivo" : "Elegir archivo"}
        </BotonArchivoRh>
      </Field>
      {sePuedeDecidir ? (
        <Checkbox
          checked={datos.porDecidir}
          onChange={(e) => poner("porDecidir", e.target.checked)}
          label={`Dejarla por decidir${datos.userId && personas ? `, para oír antes a ${primerNombre(personas.find((p) => String(p.id) === datos.userId)?.nombre ?? "la persona")}` : ""}`}
        />
      ) : null}
    </Cajon>
  );
}
