"use client";

import { useEffect, useState } from "react";
import { Alert, Button, DateInput, Field, Input, Select, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  crearActividadOperativa,
  crearClienteFinal,
  hoyMexico,
  listarAsignables,
  listarClientesFinales,
  type PersonaAsignable,
  type TipoOperativo,
} from "@/lib/operativo-api";
import s from "../operativo.module.css";

const NUEVO = "__nuevo__";

/** Alta de una venta suelta (comercial) o de una tarea interna. Solo lo indispensable; lo demás se llena en la actividad. */
export default function NuevaActividad({ tipo, onCerrar, onCreada }: { tipo: TipoOperativo; onCerrar: () => void; onCreada: () => void }) {
  const { token, user } = useUser();
  const comercial = tipo === "comercial";
  const [titulo, setTitulo] = useState("");
  const [clienteId, setClienteId] = useState<string>("");
  const [clienteNuevo, setClienteNuevo] = useState("");
  const [responsableId, setResponsableId] = useState<string>(user?.id ? String(user.id) : "");
  const [fecha, setFecha] = useState(hoyMexico());
  const [nota, setNota] = useState("");
  const [personas, setPersonas] = useState<PersonaAsignable[]>([]);
  const [clientes, setClientes] = useState<Array<{ id: number; nombre: string }>>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    listarAsignables(token)
      .then(setPersonas)
      .catch(() => setPersonas([]));
    if (comercial)
      listarClientesFinales(token)
        .then((c) => setClientes(c.map(({ id, nombre }) => ({ id, nombre }))))
        .catch(() => setClientes([]));
  }, [token, comercial]);

  // Sin lista de personas (no gestionas actividades) la venta o la tarea es tuya.
  const yo = user?.id ? { id: user.id, nombre: "Yo" } : null;
  const opcionesPersona = personas.length ? personas : yo ? [yo] : [];

  const falta =
    titulo.trim().length < 4
      ? "escribe qué es"
      : comercial && !clienteId
        ? "elige el cliente final"
        : comercial && clienteId === NUEVO && clienteNuevo.trim().length < 2
          ? "escribe el nombre del cliente"
          : !responsableId
            ? "elige quién la lleva"
            : !fecha
              ? "pon la fecha"
              : null;

  const guardar = async () => {
    if (!token || falta) return;
    setGuardando(true);
    setError(null);
    try {
      let clienteFinalId: number | null = null;
      if (comercial) {
        clienteFinalId = clienteId === NUEVO ? (await crearClienteFinal(token, { nombre: clienteNuevo.trim() })).id : Number(clienteId);
        if (clienteId === NUEVO) setClienteId(String(clienteFinalId));
      }
      const r = await crearActividadOperativa(token, {
        tipo,
        titulo: titulo.trim(),
        descripcion: nota.trim() || undefined,
        responsableId: Number(responsableId),
        fecha,
        clienteFinalId,
      });
      toast.success(`${comercial ? "Venta" : "Tarea"} ${r.folio ?? ""} creada.`.replace("  ", " "));
      onCreada();
    } catch (e) {
      setError(formatApiError(e, comercial ? "No se pudo crear la venta" : "No se pudo crear la tarea"));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo={comercial ? "Nueva venta" : "Nueva tarea"}
      subtitulo={comercial ? "Venta suelta a un cliente final" : "Trabajo interno, sin proyecto ni servicio"}
      onCerrar={onCerrar}
      pie={
        <>
          {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta) || guardando} onClick={() => void guardar()}>
            {comercial ? "Crear venta" : "Crear tarea"}
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Field label={comercial ? "Qué se vende" : "Qué hay que hacer"} required>
        <Input
          autoFocus
          value={titulo}
          maxLength={200}
          placeholder={comercial ? "Ej. Computadora de escritorio para recepción" : "Ej. Recolección de equipo en bodega"}
          onChange={(e) => setTitulo(e.target.value)}
        />
      </Field>
      {comercial ? (
        <>
          <Field label="Cliente final" required>
            <Select value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">Elige un cliente</option>
              <option value={NUEVO}>+ Cliente nuevo</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Select>
          </Field>
          {clienteId === NUEVO ? (
            <Field label="Nombre del cliente nuevo" required hint="El teléfono y el correo se agregan después en su ficha.">
              <Input value={clienteNuevo} maxLength={160} onChange={(e) => setClienteNuevo(e.target.value)} />
            </Field>
          ) : null}
        </>
      ) : null}
      <div className={s.dosCampos}>
        <Field label="Quién la lleva" required>
          <Select value={responsableId} onChange={(e) => setResponsableId(e.target.value)}>
            <option value="">Elige</option>
            {opcionesPersona.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === user?.id && p.nombre !== "Yo" ? `${p.nombre} (yo)` : p.nombre}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Para cuándo" required>
          <DateInput value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
      </div>
      <Field label="Nota" optional>
        <Textarea rows={3} value={nota} maxLength={4000} onChange={(e) => setNota(e.target.value)} />
      </Field>
    </Cajon>
  );
}
