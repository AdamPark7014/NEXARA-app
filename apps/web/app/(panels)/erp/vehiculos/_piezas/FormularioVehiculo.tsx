"use client";

import { useMemo, useState } from "react";
import { CampoActividad, CampoPersona, useParaQuien, type ActividadFija } from "@/components/asignar/ParaQuien";
import { Alert, Button, Field, Input, Select } from "@/components/base";
import { toast } from "@/components/Toast";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import Modal from "@/components/ui/Modal";
import { asList, erpFetch, formatApiError } from "@/lib/erp-api";
import { asignarVehiculo, fetchEstatusVehiculos, fetchOpcionesDestino, fetchServiciosOpciones } from "@/lib/gastos-panel-api";
import { rotuloDeApoyo, useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import { solicitarVehiculo, type VehiculoPedible } from "@/lib/vehiculos-api";
import { aCampoFecha, comoPedible, conPunto, fechasDeActividad, momentoDe, regresoSugerido, salidaSugerida } from "@/lib/vehiculos-prestamos";
import ParaQue, { DESTINO_VACIO, destinoListo, destinoParaApi } from "@/components/asignar/ParaQue";
import s from "./vehiculos.module.css";

type MiActividad = { id: number; anNumber?: string | null; titulo?: string | null; fechaMaxima?: string | null };

const comoAnda = (v: VehiculoPedible) =>
  v.enRevision ? "en revisión" : v.disponible ? null : v.ocupadoHasta ? `afuera hasta ${momentoDe(v.ocupadoHasta)}` : v.apartadoDesde ? `apartado desde ${momentoDe(v.apartadoDesde)}` : "afuera";

/**
 * Un solo formulario para los dos caminos (Adam, 25-12-2026): pedir un vehículo y esperar respuesta, o asignarlo ya
 * aprobado. Asignar solo agrega «A quién». Con actividad el viaje se carga a ese trabajo y no se pregunta para qué.
 */
export default function FormularioVehiculo({
  modo,
  token,
  flotilla: dada,
  inicial,
  actividad,
  onCerrar,
  onListo,
}: {
  modo: "pedir" | "asignar";
  token: string;
  /** Sin ella la carga solo (al asignar desde una actividad). */
  flotilla?: VehiculoPedible[];
  inicial?: number | null;
  actividad?: ActividadFija | null;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const asigna = modo === "asignar";
  const q = useParaQuien({ activo: asigna, actividad });
  const deFlotilla = useListaDeApoyo(
    dada ? null : token,
    async () => (await fetchEstatusVehiculos()).vehiculos.filter((x) => x.estado !== "INACTIVO").map(comoPedible),
    "los vehículos",
  );
  const flotilla = dada ?? deFlotilla.lista;
  const proyectos = useListaDeApoyo(token, () => vaciaSinPermiso(fetchOpcionesDestino().then((o) => o?.proyectos ?? [])), "los proyectos");
  const servicios = useListaDeApoyo(token, () => vaciaSinPermiso(fetchServiciosOpciones()), "los clientes de servicio");
  const deMias = useListaDeApoyo(
    asigna ? null : token,
    () => vaciaSinPermiso(erpFetch<unknown>("tool-requests/mis-actividades", token).then((d) => asList<MiActividad>(d))),
    "tus actividades",
  );
  const mias = deMias.lista;
  const [vehicleId, setVehicleId] = useState(() => (inicial ? String(inicial) : ""));
  const [para, setPara] = useState(DESTINO_VACIO);
  const [miActividad, setMiActividad] = useState("");
  const [fechas, setFechas] = useState(() => fechasDeActividad(actividad?.fecha) ?? { sale: salidaSugerida(), regresa: regresoSugerido() });
  const [tocoFechas, setTocoFechas] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const { sale, regresa } = fechas;

  const actividadId = asigna ? q.actividadId : miActividad;
  /** Una actividad de otro día mueve la salida y el regreso a ese día, mientras nadie los haya tocado. */
  const elegirActividad = (id: string, fecha: string | null | undefined) => {
    if (asigna) q.elegirActividad(id);
    else setMiActividad(id);
    if (!tocoFechas) setFechas(fechasDeActividad(id ? fecha : null) ?? { sale: salidaSugerida(), regresa: regresoSugerido() });
  };
  const cambiarFecha = (d: Partial<typeof fechas>) => {
    setTocoFechas(true);
    setFechas((x) => ({ ...x, ...d }));
  };

  const orden = useMemo(() => [...flotilla].sort((a, b) => Number(b.disponible) - Number(a.disponible) || a.nombre.localeCompare(b.nombre, "es")), [flotilla]);
  const v = flotilla.find((x) => String(x.id) === vehicleId);
  const fallaFechas = !sale || !regresa ? null : new Date(regresa).getTime() <= new Date(sale).getTime() ? "Tiene que ser después de la salida." : new Date(regresa).getTime() <= Date.now() ? "Esa hora ya pasó." : null;
  const paraListo = Boolean(actividadId) || destinoListo(para);
  const listo = Boolean(v && sale && regresa) && !fallaFechas && paraListo && (!asigna || Boolean(q.usuarioId));
  const aviso =
    !v || !sale
      ? null
      : v.enRevision
        ? asigna
          ? `${v.nombre} está en revisión. Asígnalo solo si ya se puede manejar.`
          : `${v.nombre} está en revisión. Puedes pedirlo; quien autoriza te dice si ya estará listo.`
        : v.ocupadoHasta && new Date(v.ocupadoHasta).getTime() > new Date(sale).getTime()
          ? `${conPunto(`${v.nombre} anda afuera hasta ${momentoDe(v.ocupadoHasta)}`)} Mueve la salida o elige otro.`
          : null;

  const enviar = async () => {
    if (!listo || guardando) return;
    setGuardando(true);
    setError(null);
    const desde = new Date(sale).toISOString();
    const hasta = new Date(regresa).toISOString();
    const trabajo = actividadId ? { actividadId: Number(actividadId) } : { actividadId: null, ...destinoParaApi(para) };
    try {
      if (asigna) {
        await asignarVehiculo({ usuarioId: Number(q.usuarioId), vehicleId: v!.id, ...trabajo, desde, hasta, motivo: motivo.trim() || undefined });
        toast.success(`${v!.nombre} queda apartado para ${q.persona?.nombre ?? "esa persona"}. Ya le avisamos.`);
      } else {
        await solicitarVehiculo(token, { vehicleId: v!.id, ...trabajo, motivoUso: motivo.trim() || null, fechaInicioSolicitada: desde, fechaFinSolicitada: hasta });
        toast.success("Solicitud enviada. Te avisamos cuando contesten.");
      }
      onListo();
    } catch (e) {
      setError(formatApiError(e, asigna ? "No se pudo asignar el vehículo" : "No se pudo enviar la solicitud"));
      setGuardando(false);
    }
  };

  const enQueQuedo = dada ? { estado: "lista" as const, lista: dada } : deFlotilla;
  return (
    <Modal
      open
      onClose={onCerrar}
      title={asigna ? "Asignar vehículo" : "Pedir vehículo"}
      dirty={Boolean(motivo || para.proyectoId || para.servicioClienteId || (asigna && !actividad && q.usuarioId)) && !guardando}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={!listo} onClick={() => void enviar()}>
            {asigna ? "Asignar" : "Enviar solicitud"}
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
        <AvisoDeApoyo de={[deFlotilla, deMias]} style={{ marginBottom: 0 }} />
        {asigna ? <CampoPersona q={q} disabled={guardando} /> : null}
        <Field label="Vehículo" required hint={flotilla.length || enQueQuedo.estado !== "lista" ? undefined : "Aún no hay vehículos dados de alta."}>
          <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} disabled={!flotilla.length}>
            <option value="">{rotuloDeApoyo(enQueQuedo, { elige: "Elige el vehículo", vacia: "Sin vehículos", fallo: "No cargaron" })}</option>
            {orden.map((x) => (
              <option key={x.id} value={x.id}>
                {[x.nombre, x.placas, comoAnda(x)].filter(Boolean).join(" · ")}
              </option>
            ))}
          </Select>
        </Field>
        {asigna ? (
          <CampoActividad q={{ ...q, elegirActividad: (id) => elegirActividad(id, q.actividades?.find((a) => String(a.id) === id)?.fecha) }} fija={actividad} disabled={guardando} />
        ) : mias.length ? (
          <Field label="Actividad" optional hint="Se carga a ese trabajo.">
            <Select value={miActividad} onChange={(e) => elegirActividad(e.target.value, mias.find((a) => String(a.id) === e.target.value)?.fechaMaxima)}>
              <option value="">Sin actividad</option>
              {mias.map((a) => (
                <option key={a.id} value={a.id}>
                  {[a.titulo, a.anNumber].filter(Boolean).join(" · ") || `Actividad ${a.id}`}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {actividadId ? null : <ParaQue valor={para} onChange={setPara} proyectos={proyectos} servicios={servicios} />}
        <div className={s.par}>
          <Field label="Sale" required>
            <Input type="datetime-local" value={sale} onChange={(e) => cambiarFecha({ sale: e.target.value })} />
          </Field>
          <Field label="Regresa" required error={fallaFechas}>
            <Input type="datetime-local" value={regresa} min={sale || aCampoFecha(new Date())} onChange={(e) => cambiarFecha({ regresa: e.target.value })} />
          </Field>
        </div>
        {aviso ? (
          <Alert tone="warning" dense>
            {aviso}
          </Alert>
        ) : null}
        <Field label="Nota" optional>
          <Input value={motivo} maxLength={250} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. llevar gabinetes y escalera" />
        </Field>
      </div>
    </Modal>
  );
}
