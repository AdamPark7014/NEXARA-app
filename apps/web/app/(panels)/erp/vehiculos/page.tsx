"use client";

/**
 * Vehículos como estatus simple (Adam, 13-12-2026): «ver cómo andan los vehículos y ver en qué proyecto están, con qué
 * persona encargada están», sin datos de más. Arriba lo que espera a Liz (solicitudes); abajo cada vehículo con dónde
 * está, con quién y hasta cuándo. Prestar, dar de alta (la IA lee el manual) y desactivar. Pantalla nueva.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PageChrome from "@/components/ui/PageChrome";
import PanelTabs from "@/components/ui/PanelTabs";
import EmptyState from "@/components/ui/EmptyState";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import { puedeGestionarInventarioVehiculos, puedeRevisarVehiculos } from "@/lib/recursos-core";
import {
  ETIQUETA_DESTINO,
  ETIQUETA_ESTADO,
  activarVehiculo,
  asignarVehiculo,
  decidirSolicitudVehiculo,
  dinero,
  fechaCorta,
  fetchEstatusVehiculos,
  fetchOpcionesDestino,
  fetchServiciosOpciones,
  type DestinoGasto,
  type EstatusVehiculos,
  type FilaVehiculo,
  type OpcionServicio,
  type OpcionesDestino,
} from "@/lib/gastos-panel-api";
import styles from "./estatus.module.css";

type Filtro = "TODOS" | "DISPONIBLE" | "PRESTADO" | "INACTIVO";

export default function VehiculosEstatusPage() {
  const { user } = useUser();
  const gestiona = puedeRevisarVehiculos(user);
  const inventario = puedeGestionarInventarioVehiculos(user);
  const [datos, setDatos] = useState<EstatusVehiculos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("TODOS");
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [prestando, setPrestando] = useState<FilaVehiculo | null>(null);
  const peticion = useRef(0);

  const cargar = useCallback(async () => {
    const n = ++peticion.current;
    setCargando(true);
    setError(null);
    try {
      const d = await fetchEstatusVehiculos();
      if (n === peticion.current) setDatos(d);
    } catch (e) {
      if (n === peticion.current) setError((e as Error).message);
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const vehiculos = useMemo(() => {
    const todos = datos?.vehiculos ?? [];
    if (filtro === "TODOS") return todos.filter((v) => v.estado !== "INACTIVO");
    if (filtro === "PRESTADO") return todos.filter((v) => v.estado === "PRESTADO" || v.estado === "APARTADO");
    return todos.filter((v) => v.estado === filtro);
  }, [datos, filtro]);

  const cuenta = (f: Filtro) => {
    const todos = datos?.vehiculos ?? [];
    if (f === "PRESTADO") return todos.filter((v) => v.estado === "PRESTADO" || v.estado === "APARTADO").length;
    if (f === "TODOS") return todos.filter((v) => v.estado !== "INACTIVO").length;
    return todos.filter((v) => v.estado === f).length;
  };

  const actuar = async (id: number, fn: () => Promise<unknown>, ok: string) => {
    if (ocupado) return;
    setOcupado(id);
    setError(null);
    setAviso(null);
    try {
      await fn();
      setAviso(ok);
      await cargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const solicitudes = datos?.solicitudes ?? [];

  return (
    <div className={styles.page}>
      <PageChrome
        title="Vehículos"
        primaryAction={
          inventario ? (
            <Link className={styles.primario} href="/erp/vehiculos/nuevo">
              Dar de alta
            </Link>
          ) : undefined
        }
        context={
          <PanelTabs<Filtro>
            ariaLabel="Estatus"
            value={filtro}
            onChange={setFiltro}
            tabs={[
              { key: "TODOS", label: "Todos", badge: cuenta("TODOS") || undefined },
              { key: "DISPONIBLE", label: "Disponibles", badge: cuenta("DISPONIBLE") || undefined },
              { key: "PRESTADO", label: "Prestados", badge: cuenta("PRESTADO") || undefined },
              { key: "INACTIVO", label: "Desactivados", badge: cuenta("INACTIVO") || undefined },
            ]}
          />
        }
      >
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {aviso ? (
          <p className={styles.ok} role="status">
            {aviso}
          </p>
        ) : null}

        {gestiona && solicitudes.length > 0 ? (
          <section className={styles.solicitudes} aria-label="Solicitudes por aprobar">
            <h2 className={styles.subtitulo}>Por aprobar</h2>
            <ul className={styles.listaSolicitudes}>
              {solicitudes.map((s) => (
                <li key={s.id} className={styles.solicitud}>
                  <div className={styles.solicitudTexto}>
                    <span className={styles.fuerte}>{s.persona.nombre}</span>
                    <span className={styles.meta}>
                      {s.vehiculo ?? "Cualquier vehículo"} · {ETIQUETA_DESTINO[s.destino ?? "OPERATIVO"]}
                      {s.destino && s.destino !== "OPERATIVO" ? ` · ${s.destinoNombre}` : ""}
                      {s.hasta ? ` · hasta ${fechaCorta(s.hasta)}` : ""}
                    </span>
                    {s.motivo ? <span className={styles.meta}>{s.motivo}</span> : null}
                  </div>
                  <div className={styles.acciones}>
                    <button
                      type="button"
                      className={styles.boton}
                      disabled={ocupado === s.id}
                      onClick={() => actuar(s.id, () => decidirSolicitudVehiculo(s.id, "reject"), `Rechazada la solicitud de ${s.persona.nombre}`)}
                    >
                      Rechazar
                    </button>
                    <button
                      type="button"
                      className={styles.tonal}
                      disabled={ocupado === s.id}
                      onClick={() => actuar(s.id, () => decidirSolicitudVehiculo(s.id, "approve"), `Aprobada la solicitud de ${s.persona.nombre}`)}
                    >
                      Aprobar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {cargando && !datos ? (
          <div className={styles.rejilla} aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className={styles.esqueleto} />
            ))}
          </div>
        ) : vehiculos.length === 0 ? (
          <EmptyState
            title={filtro === "TODOS" ? "Sin vehículos dados de alta" : `Ningún vehículo ${ETIQUETA_FILTRO[filtro]}`}
            description={filtro === "TODOS" && inventario ? "Da de alta el primero: sube su manual o tarjeta y la IA llena la ficha." : undefined}
          />
        ) : (
          <ul className={styles.rejilla}>
            {vehiculos.map((v) => (
              <Tarjeta
                key={v.id}
                v={v}
                gestiona={gestiona}
                inventario={inventario}
                ocupado={ocupado === v.id}
                onPrestar={() => setPrestando(v)}
                onActivar={(activo) =>
                  actuar(v.id, () => activarVehiculo(v.id, activo), activo ? `${v.nombre} activado` : `${v.nombre} desactivado`)
                }
              />
            ))}
          </ul>
        )}
      </PageChrome>

      {prestando ? (
        <PrestarVehiculo
          v={prestando}
          onCerrar={() => setPrestando(null)}
          onListo={async (msg) => {
            setPrestando(null);
            setAviso(msg);
            await cargar();
          }}
        />
      ) : null}
    </div>
  );
}

const ETIQUETA_FILTRO: Record<Filtro, string> = {
  TODOS: "",
  DISPONIBLE: "disponible",
  PRESTADO: "prestado",
  INACTIVO: "desactivado",
};

function Tarjeta(p: {
  v: FilaVehiculo;
  gestiona: boolean;
  inventario: boolean;
  ocupado: boolean;
  onPrestar: () => void;
  onActivar: (activo: boolean) => void;
}) {
  const { v } = p;
  return (
    <li className={styles.tarjeta}>
      <div className={styles.cabeza}>
        <div className={styles.nombre}>
          <Link href={`/erp/vehiculos/${v.id}`} className={styles.fuerte}>
            {v.nombre}
          </Link>
          {v.placas ? <span className={styles.meta}>{v.placas}</span> : null}
        </div>
        <span className={styles[`estado${v.atrasado ? "ATRASADO" : v.estado}`]}>
          {v.atrasado ? "Atrasado" : ETIQUETA_ESTADO[v.estado]}
        </span>
      </div>

      {v.conQuien ? (
        <dl className={styles.datos}>
          <div>
            <dt>Con</dt>
            <dd>{v.conQuien.nombre}</dd>
          </div>
          <div>
            <dt>Para</dt>
            <dd>
              {ETIQUETA_DESTINO[v.destino ?? "OPERATIVO"]}
              {v.destino && v.destino !== "OPERATIVO" && v.destinoNombre ? ` · ${v.destinoNombre}` : ""}
            </dd>
          </div>
          {v.hasta ? (
            <div>
              <dt>Hasta</dt>
              <dd>{fechaCorta(v.hasta)}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className={styles.meta}>{v.estado === "INACTIVO" ? "Fuera de uso" : "En la oficina, listo para prestar"}</p>
      )}

      <div className={styles.pieTarjeta}>
        <span className={styles.meta}>
          {v.kmActual != null ? `${v.kmActual.toLocaleString("es-MX")} km` : "Sin kilometraje"}
          {v.porKm != null ? ` · ${dinero(v.porKm)}/km` : ""}
        </span>
        <div className={styles.acciones}>
          {p.inventario && (v.estado === "INACTIVO" || v.estado === "DISPONIBLE") ? (
            <button type="button" className={styles.botonTexto} disabled={p.ocupado} onClick={() => p.onActivar(v.estado === "INACTIVO")}>
              {v.estado === "INACTIVO" ? "Activar" : "Desactivar"}
            </button>
          ) : null}
          {p.gestiona && v.estado === "DISPONIBLE" ? (
            <button type="button" className={styles.tonal} disabled={p.ocupado} onClick={p.onPrestar}>
              Prestar
            </button>
          ) : null}
          {/* Prestado (y más si va atrasado): el siguiente paso es ver con quién está y su viaje (capataz 19-12: la tarjeta
              atrasada no tenía ninguna acción). La devolución con fotos se registra desde la app. */}
          {v.estado === "PRESTADO" ? (
            <Link href={`/erp/vehiculos/${v.id}`} className={v.atrasado ? styles.tonal : styles.botonTexto}>
              Ver préstamo
            </Link>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function enDias(dias: number) {
  const d = new Date(Date.now() + dias * 86_400_000);
  d.setHours(18, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T18:00`;
}

function PrestarVehiculo(p: { v: FilaVehiculo; onCerrar: () => void; onListo: (msg: string) => void }) {
  const [opciones, setOpciones] = useState<OpcionesDestino | null>(null);
  const [servicios, setServicios] = useState<OpcionServicio[]>([]);
  const [usuarioId, setUsuarioId] = useState("");
  const [destino, setDestino] = useState<DestinoGasto>("PROYECTO");
  const [proyectoId, setProyectoId] = useState("");
  const [servicioClienteId, setServicioClienteId] = useState("");
  const [hasta, setHasta] = useState(enDias(0));
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    void fetchOpcionesDestino().then(setOpciones, (e) => setError((e as Error).message));
    void fetchServiciosOpciones().then(setServicios);
  }, []);

  const persona = opciones?.personas.find((x) => String(x.id) === usuarioId);
  const listo =
    Boolean(usuarioId) &&
    Boolean(hasta) &&
    (destino !== "PROYECTO" || Boolean(proyectoId)) &&
    (destino !== "SERVICIO" || Boolean(servicioClienteId));

  const guardar = async () => {
    if (!listo || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await asignarVehiculo({
        vehicleId: p.v.id,
        usuarioId: Number(usuarioId),
        destino,
        proyectoId: destino === "PROYECTO" ? Number(proyectoId) : null,
        servicioClienteId: destino === "SERVICIO" ? Number(servicioClienteId) : null,
        hasta: new Date(hasta).toISOString(),
        motivo: motivo.trim() || undefined,
      });
      p.onListo(`${p.v.nombre} prestado a ${persona?.nombre ?? "la persona"}. Al salir sube la foto del tablero.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      open
      onClose={p.onCerrar}
      title={`Prestar ${p.v.nombre}`}
      dirty={Boolean(usuarioId || motivo)}
      footer={
        <div className={styles.pie}>
          <button type="button" className={styles.boton} onClick={p.onCerrar}>
            Cancelar
          </button>
          <button type="button" className={styles.primarioBoton} disabled={!listo || guardando} onClick={() => void guardar()}>
            {guardando ? "Prestando…" : "Prestar"}
          </button>
        </div>
      }
    >
      <div className={styles.formulario}>
        <label className={styles.campo}>
          <span>A quién</span>
          <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Elige a la persona</option>
            {opciones?.personas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </select>
        </label>

        <fieldset className={styles.segmento}>
          <legend>Para qué</legend>
          {(["PROYECTO", "SERVICIO", "OPERATIVO"] as const).map((d) => (
            <label key={d} className={destino === d ? styles.segmentoActivo : undefined}>
              <input type="radio" name="destino" value={d} checked={destino === d} onChange={() => setDestino(d)} />
              {ETIQUETA_DESTINO[d]}
            </label>
          ))}
        </fieldset>

        {destino === "PROYECTO" ? (
          <label className={styles.campo}>
            <span>Proyecto</span>
            <select value={proyectoId} onChange={(e) => setProyectoId(e.target.value)}>
              <option value="">Elige el proyecto</option>
              {opciones?.proyectos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {destino === "SERVICIO" ? (
          <label className={styles.campo}>
            <span>Cliente de servicio</span>
            <select value={servicioClienteId} onChange={(e) => setServicioClienteId(e.target.value)} disabled={!servicios.length}>
              <option value="">{servicios.length ? "Elige el cliente" : "Aún no hay clientes de servicio"}</option>
              {servicios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className={styles.campo}>
          <span>Hasta cuándo</span>
          <input type="datetime-local" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>

        <label className={styles.campo}>
          <span>Nota (opcional)</span>
          <input value={motivo} maxLength={250} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej. instalación en sitio" />
        </label>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
