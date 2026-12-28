"use client";

import { useEffect, useState } from "react";
import { Alert, Button, DateInput, Field, Input, Select, Textarea } from "@/components/base";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import {
  crearActividadOperativa,
  crearClienteFinal,
  hoyMexico,
  listarAsignables,
  archivarClienteFinal,
  listarClientesFinales,
  parecidosDeClienteFinal,
  type ClienteFinalParecido,
  type TipoOperativo,
} from "@/lib/operativo-api";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import { soloSusTareas } from "@/lib/solo-sus-tareas";
import AvisoParecido from "./AvisoParecido";
import s from "./formularios.module.css";

const NUEVO = "__nuevo__";

/** Alta de una venta suelta (comercial) o de una tarea interna. Solo lo indispensable; lo demás se llena en la actividad. */
export default function NuevaActividad({
  tipo,
  cliente,
  onCerrar,
  onCreada,
}: {
  tipo: TipoOperativo;
  /** Desde la ficha de un cliente: ya viene elegido. */
  cliente?: { id: number; nombre: string };
  onCerrar: () => void;
  onCreada: () => void;
}) {
  const { token, user } = useUser();
  const comercial = tipo === "comercial";
  const [titulo, setTitulo] = useState("");
  const [clienteId, setClienteId] = useState<string>(cliente ? String(cliente.id) : "");
  const [clienteNuevo, setClienteNuevo] = useState("");
  const [responsableId, setResponsableId] = useState<string>(user?.id ? String(user.id) : "");
  const [fecha, setFecha] = useState(hoyMexico());
  const [nota, setNota] = useState("");
  /** Ventas y finanzas agregan solo lo suyo: ni se les pregunta quién la lleva. */
  const soloMia = soloSusTareas(user);
  const dePersonas = useListaDeApoyo(soloMia ? null : token || null, () => vaciaSinPermiso(listarAsignables(token!)), "las personas");
  const deClientes = useListaDeApoyo<{ id: number; nombre: string }>(comercial ? token || null : null, () => listarClientesFinales(token!), "los clientes finales");
  const personas = soloMia ? [] : dePersonas.estado === "espera" || dePersonas.estado === "cargando" ? null : dePersonas.lista;
  const clientes: Array<{ id: number; nombre: string }> = deClientes.lista.length || !cliente ? deClientes.lista : [cliente];
  const [parecidos, setParecidos] = useState<ClienteFinalParecido[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quien no lleva actividades propias (no viene en la lista) tiene que elegir a alguien.
  useEffect(() => {
    if (dePersonas.lista.length) setResponsableId((id) => (dePersonas.lista.some((x) => String(x.id) === id) ? id : ""));
  }, [dePersonas.lista]);

  // Sin lista de personas (no gestionas actividades) la venta o la tarea es tuya.
  const yo = user?.id ? { id: user.id, nombre: "Yo" } : null;
  const opcionesPersona = personas === null ? [] : personas.length ? personas : yo ? [yo] : [];

  const falta =
    titulo.trim().length < 4
      ? "escribe qué es"
      : comercial && !clienteId
        ? "elige el cliente final"
        : comercial && clienteId === NUEVO && clienteNuevo.trim().length < 2
          ? "escribe el nombre del cliente"
          : personas === null
            ? "espera a que cargue quién la puede llevar"
            : !responsableId
              ? "elige quién la lleva"
              : !fecha
                ? "pon la fecha"
                : null;

  /** `usar`: el que ya existía en lugar del nuevo. `aunque`: se parece a otro, pero es otro. */
  const guardar = async ({ usar, aunque = false }: { usar?: ClienteFinalParecido; aunque?: boolean } = {}) => {
    if (!token || falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      let clienteFinalId: number | null = null;
      if (comercial) {
        let elegido = clienteId === NUEVO ? null : { id: Number(clienteId), nombre: "" };
        if (!elegido) {
          const nombre = clienteNuevo.trim();
          if (usar) {
            if (usar.archivado) await archivarClienteFinal(token, usar.id, false);
            elegido = usar;
          } else {
            const hay = aunque ? [] : await parecidosDeClienteFinal(token, { nombre }).catch(() => []);
            if (hay.length) {
              setParecidos(hay);
              return;
            }
            elegido = await crearClienteFinal(token, { nombre });
          }
          // Si la venta falla, el cliente ya quedó: al reintentar no se da de alta otra vez.
          const listo = elegido;
          if (!clientes.some((x) => x.id === listo.id)) deClientes.poner([listo, ...clientes]);
          setClienteId(String(listo.id));
          setParecidos(null);
        }
        clienteFinalId = elegido.id;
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
          <Button variant="primary" loading={guardando} disabled={Boolean(falta) || Boolean(parecidos)} onClick={() => void guardar()}>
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
      <AvisoDeApoyo de={[deClientes, dePersonas]} />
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
            <Select value={clienteId} onChange={(e) => (setParecidos(null), setClienteId(e.target.value))}>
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
              <Input value={clienteNuevo} maxLength={200} onChange={(e) => (setParecidos(null), setClienteNuevo(e.target.value))} />
            </Field>
          ) : null}
          {parecidos ? (
            <AvisoParecido
              parecidos={parecidos}
              ocupado={guardando}
              onUsar={(p) => void guardar({ usar: p })}
              onCrearOtro={() => void guardar({ aunque: true })}
            />
          ) : null}
        </>
      ) : null}
      <div className={s.dosCampos}>
        {soloMia ? null : (
          <Field label="Quién la lleva" required>
            <Select value={personas === null ? "" : responsableId} disabled={personas === null} onChange={(e) => setResponsableId(e.target.value)}>
              <option value="">{personas === null ? "Cargando…" : "Elige"}</option>
              {opcionesPersona.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === user?.id && p.nombre !== "Yo" ? `${p.nombre} (yo)` : p.nombre}
                </option>
              ))}
            </Select>
          </Field>
        )}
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
