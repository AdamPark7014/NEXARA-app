"use client";

/**
 * Mis vehículos (24-12-2026): lo que traigo y lo que sigue, los que puedo tomar y lo que pedí. Aquí caen también los
 * perfiles que no ven la flotilla. Desde aquí se registra la salida y el regreso, se pide más tiempo, se reporta un
 * golpe y se cancela lo que ya no se ocupa: las apps ya lo tenían y en la web no había con qué.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import { Alert, Badge, Button, EmptyState, LinkButton, ModulePage, SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import Corregir from "@/components/correcciones/Corregir";
import { useUser } from "@/components/UserContext";
import VehicleCheckoutForm, { type ChecklistFormPayload } from "@/components/VehicleCheckoutForm";
import Modal from "@/components/ui/Modal";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import ElegirActividad, { type ActividadElegida } from "@/components/asignar/ElegirActividad";
import { formatApiError } from "@/lib/erp-api";
import { cancelarPrestamo } from "@/lib/gastos-panel-api";
import {
  cancelarSolicitudVehiculo,
  enviarChecklist,
  formatoKm,
  misVehiculos,
  nivelDeCombustible,
  type AsignacionActiva,
  type MisVehiculos,
  type SolicitudResumen,
  type VehiculoFlota,
} from "@/lib/vehiculos-api";
import { leerTablero } from "@/lib/vehiculos-ficha";
import { conPunto, estadoDeSolicitud, momentoDe, pedidaPorOtro, periodoDe } from "@/lib/vehiculos-prestamos";
import MasTiempo from "../_piezas/MasTiempo";
import CambiarHora from "../_piezas/CambiarHora";
import FormularioVehiculo from "../_piezas/FormularioVehiculo";
import Reportar from "../_piezas/Reportar";
import s from "../_piezas/vehiculos.module.css";

/** `pideActividad`: tomar una libre, sin solicitud de por medio; las pedidas ya traen la suya. */
type Captura = { pideActividad?: boolean; modo: "salida" | "devolucion"; path: string; titulo: string; odometroInicio: number | null };

/** Las ya cerradas que se ven de entrada. */
const ANTERIORES = 4;
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export default function MisVehiculosPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [datos, setDatos] = useState<MisVehiculos | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Un aviso abre esta pantalla con `?highlight=<solicitud>`; la ficha de un vehículo, con `?pedir=<vehículo>`. */
  const [resaltada, setResaltada] = useState<number | null>(null);
  const [pedir, setPedir] = useState<{ vehiculo: number | null } | null>(null);
  const [captura, setCaptura] = useState<Captura | null>(null);
  const [dialogo, setDialogo] = useState<"tiempo" | "reportar" | null>(null);
  const [texto, setTexto] = useState<PedirTextoEstado | null>(null);
  const [otraHora, setOtraHora] = useState<SolicitudResumen | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [todas, setTodas] = useState(false);
  const [actividad, setActividad] = useState<ActividadElegida[]>([]);
  const peticion = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    try {
      const d = await misVehiculos(token);
      if (n !== peticion.current) return;
      setDatos(d);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar tus vehículos"));
    }
  }, [token]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = Number(q.get("highlight") ?? q.get("solicitud"));
    if (Number.isInteger(id) && id > 0) setResaltada(id);
    if (q.has("pedir")) {
      setPedir({ vehiculo: Number(q.get("pedir")) || null });
      // Al recargar o volver no se abre otra vez.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  useEffect(() => {
    if (resaltada && datos) document.getElementById(`solicitud-${resaltada}`)?.scrollIntoView?.({ block: "center" });
  }, [resaltada, datos]);

  const listo = async () => {
    setDialogo(null);
    setPedir(null);
    await cargar();
  };

  const registrar = async (payload: ChecklistFormPayload) => {
    if (!captura || enviando) return;
    if (captura.pideActividad && !actividad.length) return void toast.error("Elige la actividad a la que va el vehículo.");
    setEnviando(true);
    try {
      await enviarChecklist(token, captura.path, { ...payload, actividadId: captura.pideActividad ? actividad[0].id : undefined });
      toast.success(captura.modo === "salida" ? "Salida registrada" : "Regreso registrado");
      setCaptura(null);
      setActividad([]);
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, captura.modo === "salida" ? "No se pudo registrar la salida" : "No se pudo registrar el regreso"));
    } finally {
      setEnviando(false);
    }
  };

  const activa = datos?.activa ?? null;
  const vivas = (datos?.solicitudes ?? []).filter((x) => estadoDeSolicitud(x).viva && !(activa?.origen === "solicitud" && x.id === activa.id));
  const anteriores = (datos?.solicitudes ?? []).filter((x) => !estadoDeSolicitud(x).viva);
  const disponibles = activa ? [] : (datos?.disponibles ?? []);

  /** Una solicitud aprobada se registra contra el préstamo; lo tomado directo, contra el vehículo. */
  const capturar = (a: AsignacionActiva, modo: Captura["modo"]) =>
    setCaptura({
      modo,
      path: a.origen === "solicitud" ? `vehicles/${a.id}/${modo === "salida" ? "start-use" : "end-use"}` : `vehicles/inventory/${a.vehiculo.id}/${modo === "salida" ? "checkout" : "return"}`,
      titulo: `${modo === "salida" ? "Salida" : "Regreso"} de ${a.vehiculo.nombre}`,
      odometroInicio: modo === "devolucion" ? a.odometroInicio : null,
    });

  const soltar = (id: number, nombre: string, aprobada: boolean) =>
    setTexto({
      titulo: aprobada ? "Ya no lo ocupo" : "Cancelar la solicitud",
      descripcion: aprobada ? `${nombre} queda libre para alguien más.` : "Quien autoriza deja de verla.",
      etiqueta: "Por qué",
      placeholder: "Ej. se movió la visita",
      confirmar: aprobada ? "Soltar vehículo" : "Cancelar solicitud",
      peligro: true,
      fn: async (nota) => {
        if (aprobada) await cancelarPrestamo(id, nota || undefined);
        else await cancelarSolicitudVehiculo(token, id, nota || undefined);
        toast.success(aprobada ? `${nombre} quedó libre.` : "Solicitud cancelada.");
        await cargar();
      },
    });

  const pedirBoton = (
    <Button variant={activa || disponibles.length ? "secondary" : "primary"} iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setPedir({ vehiculo: null })}>
      Pedir vehículo
    </Button>
  );

  return (
    <ModulePage
      card={false}
      title="Mis vehículos"
      area="Vehículos"
      primaryAction={datos && (activa || disponibles.length || vivas.length || anteriores.length) ? pedirBoton : null}
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      {!datos ? (
        error ? null : <SkeletonRows rows={4} label="Cargando tus vehículos" />
      ) : (
        <div className={s.dos}>
          <div className={s.columna}>
            {activa ? (
              <>
                <LoQueTraigo
                  a={activa}
                  onCapturar={(modo) => capturar(activa, modo)}
                  onMasTiempo={() => setDialogo("tiempo")}
                  onReportar={() => setDialogo("reportar")}
                  onSoltar={() => soltar(activa.id, activa.vehiculo.nombre, true)}
                />
                {activa.origen === "solicitud" && !activa.requiereSalida ? (
                  <div>
                    <Corregir modulo="vehiculo" registro={activa.id} tamano="sm" onHecho={cargar} />
                  </div>
                ) : null}
              </>
            ) : disponibles.length ? (
              <section className={s.columna} aria-label="Los puedes tomar ahora">
                <h2 className={s.subtitulo}>Los puedes tomar ahora</h2>
                <ul className={s.renglones}>
                  {disponibles.map((v) => (
                    <Disponible
                      key={v.id}
                      v={v}
                      onTomar={() => setCaptura({ pideActividad: true, modo: "salida", path: `vehicles/inventory/${v.id}/checkout`, titulo: `Salida de ${v.nombre}`, odometroInicio: null })}
                    />
                  ))}
                </ul>
              </section>
            ) : (
              <EmptyState
                titleAs="h2"
                icon={<LocalShippingOutlinedIcon aria-hidden />}
                title="No traes vehículo"
                description={datos.flotilla.length ? "Hoy no hay ninguno libre. Aparta uno con fecha y te avisamos cuando lo autoricen." : "Cuando den de alta uno, lo pides aquí."}
                action={datos.flotilla.length ? pedirBoton : null}
              />
            )}
          </div>
          {vivas.length || anteriores.length ? (
            <div className={s.columna}>
              {vivas.length ? <Pedidas titulo={vivas.some((x) => x.asignadoPor) ? "Lo que sigue" : "Lo que pediste"} filas={vivas} resaltada={resaltada} onSoltar={soltar} onCambiarHora={setOtraHora} onCorregido={cargar} /> : null}
              {anteriores.length ? <Pedidas titulo="Anteriores" filas={todas ? anteriores : anteriores.slice(0, ANTERIORES)} resaltada={resaltada} onSoltar={soltar} onCorregido={cargar} /> : null}
              {anteriores.length > ANTERIORES ? <LinkButton onClick={() => setTodas((x) => !x)}>{todas ? "Ver menos" : `Ver ${anteriores.length - ANTERIORES} más`}</LinkButton> : null}
            </div>
          ) : null}
        </div>
      )}

      <Modal open={Boolean(captura)} onClose={() => (enviando ? undefined : setCaptura(null))} title={captura?.titulo} maxWidth={620}>
        {captura?.pideActividad ? <ElegirActividad token={token} proponer elegidas={actividad} onChange={setActividad} disabled={enviando} /> : null}
        {captura ? (
          <VehicleCheckoutForm
            mode={captura.modo}
            odometroInicio={captura.odometroInicio}
            loading={enviando}
            onSubmit={registrar}
            leerTablero={(foto) => leerTablero(token, foto, captura.odometroInicio)}
          />
        ) : null}
      </Modal>
      {pedir && datos ? <FormularioVehiculo modo="pedir" token={token} flotilla={datos.flotilla} inicial={pedir.vehiculo} onCerrar={() => setPedir(null)} onListo={() => void listo()} /> : null}
      {dialogo === "tiempo" && activa ? (
        <MasTiempo
          prestamoId={activa.id}
          nombre={activa.vehiculo.nombre}
          hasta={activa.fin}
          pedido={activa.extension?.hasta}
          modo="pedir"
          onCerrar={() => setDialogo(null)}
          onListo={() => void listo()}
        />
      ) : null}
      {dialogo === "reportar" && activa ? <Reportar vehicleId={activa.vehiculo.id} nombre={activa.vehiculo.nombre} onCerrar={() => setDialogo(null)} onListo={() => void listo()} /> : null}
      <PedirTexto estado={texto} onCerrar={() => setTexto(null)} />
      {otraHora ? (
        <CambiarHora
          solicitud={otraHora}
          token={token}
          onCerrar={() => setOtraHora(null)}
          onListo={() => {
            setOtraHora(null);
            void cargar();
          }}
        />
      ) : null}
    </ModulePage>
  );
}

function LoQueTraigo({
  a,
  onCapturar,
  onMasTiempo,
  onReportar,
  onSoltar,
}: {
  a: AsignacionActiva;
  onCapturar: (modo: "salida" | "devolucion") => void;
  onMasTiempo: () => void;
  onReportar: () => void;
  onSoltar: () => void;
}) {
  const afuera = !a.requiereSalida;
  const tarde = Boolean(afuera && a.fin && new Date(a.fin).getTime() < Date.now());
  const quien = a.asignadoPor ? `Te lo asignó ${a.asignadoPor}` : null;
  const trabajo = a.actividad ? [a.actividad.titulo, a.actividad.proyecto].filter(Boolean).join(" · ") : null;
  return (
    <section className={s.panel} data-en-ficha="" aria-label={afuera ? "El que traes" : "El que te toca"}>
      <div className={s.cabeza}>
        <span className={s.selloGrande} aria-hidden="true">
          <LocalShippingOutlinedIcon />
        </span>
        <div className={s.texto}>
          <h2 className={s.titulo}>{a.vehiculo.nombre}</h2>
          <p>{[a.vehiculo.placas ?? "Sin placas", trabajo].filter(Boolean).join(" · ")}</p>
          {quien ? <p>{[quien, a.nota ? `«${a.nota}»` : null].filter(Boolean).join(" · ")}</p> : null}
        </div>
        <Badge tone={tarde ? "danger" : afuera ? "info" : "warning"} dot>
          {tarde ? "Va tarde" : afuera ? "Lo traes" : "Falta la salida"}
        </Badge>
      </div>
      {a.extension ? (
        <Alert tone="info" title="Pediste más tiempo">
          {conPunto(`Hasta ${momentoDe(a.extension.hasta)}`)} Te avisamos cuando contesten.
        </Alert>
      ) : null}
      {!afuera ? <p className={s.aviso}>Antes de manejarlo, registra la salida con las fotos del vehículo y del tablero.</p> : null}
      <dl className={s.datos}>
        <Dato texto={afuera ? "Salió" : "Sale"}>{a.inicio ? momentoDe(a.inicio) : "Sin fecha"}</Dato>
        <Dato texto={tarde ? "Debía regresar" : "Regresa"} tono={tarde ? "mal" : undefined}>
          {a.fin ? momentoDe(a.fin) : "Sin fecha"}
        </Dato>
        {afuera ? (
          <>
            <Dato texto="Km al salir">{formatoKm(a.odometroInicio)}</Dato>
            <Dato texto="Tanque al salir">{nivelDeCombustible(a.combustibleInicioPct)}</Dato>
          </>
        ) : null}
      </dl>
      <div className={s.sigue}>
        {afuera ? (
          <>
            <Button iconStart={<ReportProblemOutlinedIcon aria-hidden />} onClick={onReportar}>
              Reportar problema
            </Button>
            {a.origen === "solicitud" ? (
              <Button iconStart={<ScheduleRoundedIcon aria-hidden />} onClick={onMasTiempo}>
                {a.extension ? "Cambiar lo que pedí" : "Pedir más tiempo"}
              </Button>
            ) : null}
            <Button variant="primary" iconStart={<CheckRoundedIcon aria-hidden />} onClick={() => onCapturar("devolucion")}>
              Registrar regreso
            </Button>
          </>
        ) : (
          <>
            {a.origen === "solicitud" ? <Button onClick={onSoltar}>Ya no lo ocupo</Button> : null}
            <Button variant="primary" iconStart={<KeyRoundedIcon aria-hidden />} onClick={() => onCapturar("salida")}>
              Registrar salida
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function Dato({ texto, tono, children }: { texto: string; tono?: "mal"; children: ReactNode }) {
  return (
    <div data-tono={tono}>
      <dt>{texto}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Disponible({ v, onTomar }: { v: VehiculoFlota; onTomar: () => void }) {
  const pedida = pedidaPorOtro(v);
  return (
    <li className={s.renglonTarjeta}>
      <span className={s.sello} aria-hidden="true">
        <LocalShippingOutlinedIcon />
      </span>
      <div className={s.texto}>
        <span className={s.nombre}>{v.nombre}</span>
        <span className={s.meta}>{[v.placas ?? "Sin placas", v.combustibleUltimoPct != null ? `tanque ${nivelDeCombustible(v.combustibleUltimoPct)}` : null].filter(Boolean).join(" · ")}</span>
        {pedida ? <span className={s.meta}>{pedida}</span> : null}
      </div>
      <Button onClick={onTomar} aria-label={`Tomar ${v.nombre}`}>
        Tomar
      </Button>
    </li>
  );
}

function Pedidas({
  titulo,
  filas,
  resaltada,
  onSoltar,
  onCambiarHora,
  onCorregido,
}: {
  titulo: string;
  filas: SolicitudResumen[];
  resaltada: number | null;
  onSoltar: (id: number, nombre: string, aprobada: boolean) => void;
  onCambiarHora?: (x: SolicitudResumen) => void;
  onCorregido: () => Promise<void>;
}) {
  return (
    <section className={s.columna} aria-label={titulo}>
      <h2 className={s.subtitulo}>{titulo}</h2>
      <ul className={s.renglones}>
        {filas.map((x) => {
          const estado = estadoDeSolicitud(x);
          const nombre = x.nombreVehiculo || "Vehículo";
          const sinSalir = x.estatusAprobacion === "Aprobado" && x.entregaEstatus === "Pendiente";
          const vencida = Boolean(x.puedeCancelar && !sinSalir && x.fechaInicioSolicitada && new Date(x.fechaInicioSolicitada).getTime() < Date.now());
          return (
            <li key={x.id} id={`solicitud-${x.id}`} className={s.renglonTarjeta} data-resaltada={resaltada === x.id ? "" : undefined}>
              <div className={s.texto}>
                <span className={s.nombre}>{nombre}</span>
                <span className={s.meta}>{mayuscula(periodoDe(x.fechaInicioSolicitada, x.fechaFinSolicitada))}</span>
                {x.asignadoPor ? <span className={s.meta}>Te lo asignó {x.asignadoPor}</span> : null}
                {x.respuesta ? <span className={s.meta}>«{x.respuesta}»</span> : null}
                {vencida ? <span className={s.meta}>Ya pasó tu hora de salida</span> : null}
                {vencida && onCambiarHora ? (
                  <LinkButton onClick={() => onCambiarHora(x)} aria-label={`Cambiar la hora de ${nombre}`}>
                    Cambiar hora
                  </LinkButton>
                ) : null}
                {x.puedeCancelar || sinSalir ? (
                  <LinkButton onClick={() => onSoltar(x.id, nombre, sinSalir)} aria-label={`${sinSalir ? "Ya no ocupo" : "Cancelar la solicitud de"} ${nombre}`}>
                    {sinSalir ? "Ya no lo ocupo" : "Cancelar"}
                  </LinkButton>
                ) : null}
                <Corregir
                  modulo="vehiculo"
                  registro={x.id}
                  version={`${x.estatusAprobacion}-${x.entregaEstatus ?? ""}`}
                  ariaLabel={`Corregir ${nombre}`}
                  onHecho={onCorregido}
                />
              </div>
              <Badge tone={estado.tono} dot>
                {estado.texto}
              </Badge>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
