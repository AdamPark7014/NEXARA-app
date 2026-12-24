"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { asList, erpFetch, formatApiError } from "@/lib/erp-api";
import { fetchOpcionesDestino, fetchServiciosOpciones, type OpcionServicio, type OpcionesDestino } from "@/lib/gastos-panel-api";
import { solicitarVehiculo, type VehiculoPedible } from "@/lib/vehiculos-api";
import { aCampoFecha, conPunto, momentoDe, regresoSugerido, salidaSugerida } from "@/lib/vehiculos-prestamos";
import ParaQue, { DESTINO_VACIO, destinoListo, destinoParaApi } from "./ParaQue";
import s from "./vehiculos.module.css";

type Actividad = { id: number; anNumber?: string | null; titulo?: string | null };

const comoAnda = (v: VehiculoPedible) =>
  v.enRevision ? "en revisión" : v.disponible ? null : v.ocupadoHasta ? `afuera hasta ${momentoDe(v.ocupadoHasta)}` : v.apartadoDesde ? `apartado desde ${momentoDe(v.apartadoDesde)}` : "afuera";

/**
 * Pedir un vehículo: cuál, para qué y cuándo. Antes pedía una actividad a fuerza y solo dejaba elegir entre los que
 * estaban en la oficina: quien no tiene actividades (ventas, diseño, administración) no podía pedir, y nadie podía
 * apartar para mañana uno que hoy anda afuera.
 */
export default function Pedir({ token, flotilla, inicial, onCerrar, onListo }: { token: string; flotilla: VehiculoPedible[]; inicial?: number | null; onCerrar: () => void; onListo: () => void }) {
  const [opciones, setOpciones] = useState<OpcionesDestino | null>(null);
  const [servicios, setServicios] = useState<OpcionServicio[] | null>(null);
  const [actividades, setActividades] = useState<Actividad[]>([]);
  const [vehicleId, setVehicleId] = useState(() => (inicial && flotilla.some((v) => v.id === inicial) ? String(inicial) : ""));
  const [para, setPara] = useState(DESTINO_VACIO);
  const [actividadId, setActividadId] = useState("");
  const [sale, setSale] = useState(() => salidaSugerida());
  const [regresa, setRegresa] = useState(() => regresoSugerido());
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetchOpcionesDestino().then(
      (o) => vivo && setOpciones(o),
      () => vivo && setOpciones({ destinos: [], proyectos: [], personas: [] }),
    );
    void fetchServiciosOpciones().then((x) => vivo && setServicios(x));
    // Las suyas y abiertas. Ligarla es opcional: con ella el kilometraje se carga solo a ese trabajo.
    erpFetch<unknown>("tool-requests/mis-actividades", token).then(
      (d) => vivo && setActividades(asList<Actividad>(d)),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [token]);

  const orden = useMemo(() => [...flotilla].sort((a, b) => Number(b.disponible) - Number(a.disponible) || a.nombre.localeCompare(b.nombre, "es")), [flotilla]);
  const v = flotilla.find((x) => String(x.id) === vehicleId);
  const fallaFechas = !sale || !regresa ? null : new Date(regresa).getTime() <= new Date(sale).getTime() ? "Tiene que ser después de la salida." : new Date(regresa).getTime() <= Date.now() ? "Esa hora ya pasó." : null;
  const listo = Boolean(v && sale && regresa) && !fallaFechas && destinoListo(para);
  const aviso =
    !v || !sale
      ? null
      : v.enRevision
        ? `${v.nombre} está en revisión. Puedes pedirlo; quien autoriza te dice si ya estará listo.`
        : v.ocupadoHasta && new Date(v.ocupadoHasta).getTime() > new Date(sale).getTime()
          ? `${conPunto(`${v.nombre} anda afuera hasta ${momentoDe(v.ocupadoHasta)}`)} Mueve tu salida o elige otro.`
          : null;

  const enviar = async () => {
    if (!listo || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await solicitarVehiculo(token, {
        vehicleId: v!.id,
        ...destinoParaApi(para),
        actividadId: actividadId ? Number(actividadId) : null,
        motivoUso: motivo.trim() || null,
        fechaInicioSolicitada: new Date(sale).toISOString(),
        fechaFinSolicitada: new Date(regresa).toISOString(),
      });
      toast.success("Solicitud enviada. Te avisamos cuando contesten.");
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo enviar la solicitud"));
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={onCerrar}
      title="Pedir vehículo"
      dirty={Boolean(motivo || para.proyectoId || para.servicioClienteId) && !guardando}
      footer={
        <>
          <Button variant="ghost" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" loading={guardando} disabled={!listo} onClick={() => void enviar()}>
            Enviar solicitud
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
        <Field label="Vehículo" required hint={flotilla.length ? undefined : "Aún no hay vehículos dados de alta."}>
          <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} disabled={!flotilla.length}>
            <option value="">Elige el vehículo</option>
            {orden.map((x) => (
              <option key={x.id} value={x.id}>
                {[x.nombre, x.placas, comoAnda(x)].filter(Boolean).join(" · ")}
              </option>
            ))}
          </Select>
        </Field>
        <ParaQue valor={para} onChange={setPara} proyectos={opciones?.proyectos ?? null} servicios={servicios} />
        <div className={s.par}>
          <Field label="Sale" required>
            <Input type="datetime-local" value={sale} onChange={(e) => setSale(e.target.value)} />
          </Field>
          <Field label="Regresa" required error={fallaFechas}>
            <Input type="datetime-local" value={regresa} min={sale || aCampoFecha(new Date())} onChange={(e) => setRegresa(e.target.value)} />
          </Field>
        </div>
        {aviso ? (
          <Alert tone="warning" dense>
            {aviso}
          </Alert>
        ) : null}
        {actividades.length ? (
          <Field label="Actividad" optional hint="El kilometraje se carga a ese trabajo.">
            <Select value={actividadId} onChange={(e) => setActividadId(e.target.value)}>
              <option value="">Sin actividad</option>
              {actividades.map((a) => (
                <option key={a.id} value={a.id}>
                  {[a.titulo, a.anNumber].filter(Boolean).join(" · ") || `Actividad ${a.id}`}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Nota" optional>
          <Input value={motivo} maxLength={250} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. llevar gabinetes y escalera" />
        </Field>
      </div>
    </Modal>
  );
}
