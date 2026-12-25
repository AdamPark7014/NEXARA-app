"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import InlineAlert from "@/components/ui/InlineAlert";
import { SkeletonList } from "@/components/PageState";
import { decidirSolicitudRh, listarMisSolicitudesRh } from "@/lib/hr-expediente-api";
import { formatApiError } from "@/lib/erp-api";
import { CAMBIOS_RH, resumenDeCambio } from "@/lib/expediente-rh";
import s from "../approvals/BandejaUnica.module.css";

type Solicitud = { id: number; tipo: string; user?: { nombre?: string }; payload?: Record<string, unknown> };
const etiquetas: Record<string, string> = {
  CAMBIO_PUESTO: "Cambio de puesto", CAMBIO_JEFE: "Cambio de jefe", AJUSTE_SUELDO: "Ajuste de sueldo",
  VACACIONES: "Vacaciones", PERMISO: "Permiso",
};

const DIA = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const enDia = (v: unknown) => {
  const d = typeof v === "string" ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? DIA.format(d) : "sin fecha";
};
/** «6 ene 2027» o «Del 6 ene 2027 al 8 ene 2027». */
const diasPedidos = (p?: Record<string, unknown>) => {
  const [de, a] = [enDia(p?.startDate), enDia(p?.endDate)];
  return de === a ? de : `Del ${de} al ${a}`;
};

export default function SolicitudesRhPendientes({ token }: { token: string }) {
  const [data, setData] = useState<Solicitud[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [rechazo, setRechazo] = useState<number | null>(null);
  const [motivo, setMotivo] = useState("");
  const lock = useRef(false);
  const version = useRef(0);

  const cargar = useCallback(async () => {
    const actual = ++version.current;
    setData(null);
    setError(null);
    if (!token) return;
    try {
      const out = await listarMisSolicitudesRh(token);
      if (actual === version.current) setData(Array.isArray(out) ? out : []);
    } catch (e) {
      if (actual === version.current) setError(formatApiError(e, "No se pudieron cargar las solicitudes de personal."));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
    return () => { version.current++; };
  }, [cargar, tick]);

  const decidir = async (id: number, aprobar: boolean) => {
    if (lock.current) return;
    if (!aprobar && motivo.trim().length < 3) {
      setError("Escribe un motivo de al menos 3 caracteres.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      await decidirSolicitudRh(token, id, aprobar, aprobar ? undefined : motivo.trim());
      setRechazo(null);
      setMotivo("");
      await cargar();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar la decisión."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  if (!token) return null;
  return <div id="personal" className={data?.length === 0 ? s.sinPendientesTel : undefined}>
    <Section title="Solicitudes de personal" actions={<Button variant="secondary" disabled={busy} onClick={() => setTick((n) => n + 1)}>Actualizar personal</Button>}>
      {error && <InlineAlert variant="danger" message={error} action={<Button variant="secondary" disabled={busy} onClick={() => setTick((n) => n + 1)}>Reintentar</Button>} />}
      {!data && !error ? <div role="status" aria-label="Cargando solicitudes de personal"><SkeletonList rows={2} /></div> : null}
      {data?.length === 0 ? <EmptyState title="Sin solicitudes de personal" description="No tienes cambios, vacaciones ni permisos pendientes de decisión." /> : null}
      <div className={s.rejilla}>
        {data?.map((solicitud) => <article key={solicitud.id} className={s.tarjeta}>
          <h3 className={s.titulo}>{etiquetas[solicitud.tipo] ?? "Solicitud de personal"} · {solicitud.user?.nombre ?? "Persona"}</h3>
          {CAMBIOS_RH.some((c) => c.clave === solicitud.tipo) ? <p className={s.resumen}>{resumenDeCambio(solicitud.tipo, solicitud.payload)}</p> : null}
          {solicitud.tipo === "VACACIONES" || solicitud.tipo === "PERMISO" ? <p className={s.resumen}>{diasPedidos(solicitud.payload)}</p> : null}
          <Button variant="primary" disabled={busy} onClick={() => void decidir(solicitud.id, true)}>Aprobar</Button>
          <Button variant="secondary" disabled={busy} onClick={() => { setRechazo(solicitud.id); setMotivo(""); }}>Rechazar</Button>
          {rechazo === solicitud.id ? <>
            <label>Motivo del rechazo<textarea aria-label="Motivo del rechazo" value={motivo} disabled={busy} onChange={(e) => setMotivo(e.target.value)} /></label>
            <Button variant="danger" disabled={busy || motivo.trim().length < 3} onClick={() => void decidir(solicitud.id, false)}>Confirmar rechazo</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setRechazo(null)}>Cancelar rechazo</Button>
          </> : null}
        </article>)}
      </div>
    </Section>
  </div>;
}
