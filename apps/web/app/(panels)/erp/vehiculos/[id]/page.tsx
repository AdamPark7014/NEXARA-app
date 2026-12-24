"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import InlineAlert from "@/components/ui/InlineAlert";
import Modal from "@/components/ui/Modal";
import { Tag } from "@/components/ui/DataTable";
import { Badge, ButtonLink, Historial, SkeletonRows, Textarea } from "@/components/base";
import { Aviso } from "@/components/mesa-contable/piezas";
import { useUser } from "@/components/UserContext";
import { sinActividades } from "@/lib/platform-accounts";
import EspecificacionesVehiculo from "@/components/vehiculos/EspecificacionesVehiculo";
import GasolinaVehiculo, { CargarGasolina } from "@/components/vehiculos/GasolinaVehiculo";
import MantenimientoVehiculo, { RegistrarServicio } from "@/components/vehiculos/MantenimientoVehiculo";
import FaltaPorCapturar from "@/components/vehiculos/FaltaPorCapturar";
import ResumenVehiculo from "@/components/vehiculos/ResumenVehiculo";
import { KpiBanda, c, v } from "@/components/vehiculos/piezas";
import { pesos2 } from "@/lib/costos";
import { formatApiError } from "@/lib/erp-api";
import { fetchEstatusVehiculos, type EstatusVehiculos } from "@/lib/gastos-panel-api";
import { deshacerCapturaVehiculo } from "@/lib/vehiculos-api";
import { VEHICULOS_PATH, puedeGestionarInventarioVehiculos, puedeRevisarVehiculos } from "@/lib/recursos-core";
import { googleMapsLink } from "@/lib/static-map";
import { estadoDeVehiculo } from "@/lib/vehiculos-prestamos";
import { fechaCorta, getFicha, km, kmPorLitro, type FichaVehiculo } from "@/lib/vehiculos-ficha";
import {
  ETIQUETA_SLOT,
  etiquetaEstatus,
  formatoFecha,
  formatoHora,
  formatoKm,
  nivelDeCombustible,
  obtenerVehiculo,
  urlFoto,
  type AsignacionHistorial,
  type DetalleVehiculo,
  type FotoChecklist,
  type SlotChecklist,
} from "@/lib/vehiculos-api";
import PanelVehiculo from "../_piezas/PanelVehiculo";
import styles from "../vehiculos-core.module.css";

const PESTANAS = [
  { id: "resumen", texto: "Resumen" },
  { id: "especificaciones", texto: "Especificaciones" },
  { id: "viajes", texto: "Viajes" },
  { id: "gasolina", texto: "Gasolina" },
  { id: "mantenimiento", texto: "Mantenimiento" },
  { id: "historial", texto: "Historial" },
] as const;

type Pestana = (typeof PESTANAS)[number]["id"];

/**
 * Ficha de un vehículo (mockup aprobado 01-11-2026): cuánto cuesta cada kilómetro, gasolina, desgaste y
 * servicios, además de quién lo trae y cada viaje con su evidencia. El dinero solo lo ve quien ya ve
 * costos completos: la API no lo manda a los demás.
 */
export default function VehiculoDetallePage() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const router = useRouter();
  const consulta = useSearchParams();
  const { user } = useUser();
  const token = user?.token ?? "";
  const [estatus, setEstatus] = useState<EstatusVehiculos | null>(null);
  // Lo que la API de verdad le deja hacer; si no contesta (API vieja), rige el permiso.
  const acceso = estatus?.acceso ?? { gestiona: puedeRevisarVehiculos(user), inventario: puedeGestionarInventarioVehiculos(user) };
  const puedeEditar = acceso.inventario;
  const puedeDeshacer = acceso.gestiona;
  const [deshaciendo, setDeshaciendo] = useState<{ viaje: AsignacionHistorial; momento: "salida" | "devolucion" } | null>(
    null,
  );
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorDeshacer, setErrorDeshacer] = useState<string | null>(null);
  const abrirDeshacer = (viaje: AsignacionHistorial, momento: "salida" | "devolucion") => {
    setMotivo("");
    setErrorDeshacer(null);
    setDeshaciendo({ viaje, momento });
  };

  const [datos, setDatos] = useState<DetalleVehiculo | null>(null);
  const [ficha, setFicha] = useState<FichaVehiculo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [foto, setFoto] = useState<FotoChecklist | null>(null);
  const [pestana, setPestana] = useState<Pestana>(() => {
    const pedida = consulta?.get("tab");
    return PESTANAS.some((x) => x.id === pedida) ? (pedida as Pestana) : "resumen";
  });
  const [dialogo, setDialogo] = useState<"gasolina" | "servicio" | null>(null);

  const cargar = useCallback(async () => {
    if (!token || !id) return;
    setCargando(true);
    setError(null);
    try {
      setDatos(await obtenerVehiculo(token, id));
    } catch (e) {
      // Si ya había ficha, se queda: el aviso de arriba ofrece reintentar.
      setError(formatApiError(e, "No se pudo cargar el vehículo"));
    } finally {
      setCargando(false);
    }
    // Van aparte: si fallan, el vehículo y sus viajes se siguen viendo.
    fetchEstatusVehiculos()
      .then(setEstatus)
      .catch(() => undefined);
    getFicha(token, id)
      .then((f) => setFicha(f?.rendimiento ? f : null))
      .catch(() => setFicha(null));
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function guardarDeshacer() {
    if (!deshaciendo || motivo.trim().length < 10 || guardando) return;
    setGuardando(true);
    setErrorDeshacer(null);
    try {
      await deshacerCapturaVehiculo(token, deshaciendo.viaje.id, deshaciendo.momento, motivo.trim());
      setDeshaciendo(null);
      await cargar();
    } catch (e) {
      setErrorDeshacer(formatApiError(e, "No se pudo deshacer"));
    } finally {
      setGuardando(false);
    }
  }

  function cambiarPestana(nueva: Pestana) {
    setPestana(nueva);
    // Sin pasar por el enrutador: al cambiar solo la consulta, Next dejaría el título por omisión de la pestaña.
    window.history.replaceState(null, "", `${VEHICULOS_PATH}/${id}?tab=${nueva}`);
  }

  const vehiculo = datos?.vehiculo;
  const estado = etiquetaEstatus(vehiculo?.estatus);
  const primeraCarga = cargando && !datos;
  const reintentar = (
    <Button size="sm" variant="secondary" onClick={() => void cargar()}>
      Reintentar
    </Button>
  );
  const odometro = ficha?.odometro?.km ?? vehiculo?.odometroUltimo ?? null;
  const veCostos = Boolean(ficha?.acceso.veCostos);
  const especificacion = ficha?.especificacion;

  const fila = estatus?.vehiculos.find((x) => x.id === Number(id));
  // El estatus del inventario no cambia con un préstamo: decía «Disponible» al lado de quien lo traía.
  const enQueEsta = fila ? estadoDeVehiculo(fila) : null;
  // Quién lo trae, sus fotos y lo que sigue: en el teléfono la lista abre directo aquí y sin esto no había ni un botón.
  const panelEstado = fila && estatus ? (
    <PanelVehiculo v={fila} flotilla={estatus.vehiculos} acceso={acceso} onCambio={cargar} enFicha />
  ) : vehiculo ? (
    <Section title="Estado" dense>
      <div className={styles.datos}>
        <Dato label="Lo trae" valor={vehiculo.conductor?.nombre ?? "Nadie"} />
        <Dato label="Desde" valor={formatoFecha(vehiculo.desde)} />
        <Dato label="Devuelve" valor={formatoFecha(vehiculo.proximaDevolucion)} />
        <Dato label="Combustible" valor={nivelDeCombustible(vehiculo.combustibleUltimoPct)} />
      </div>
    </Section>
  ) : null;

  return (
    <div className={c.page}>
      <header className={c.band}>
        <div className={c.bandHead}>
          <div>
            <div className={c.crumb}>
              {[vehiculo?.placas ?? (vehiculo ? "Sin placas" : null), especificacion?.version, especificacion?.combustible].filter(Boolean).join(" · ") || "Vehículos"}
            </div>
            <h1 className={c.bandTitle}>{vehiculo?.nombre || (primeraCarga ? "Cargando…" : "Vehículo")}</h1>
            {vehiculo ? (
              <div className={v.acciones} style={{ marginTop: 8 }}>
                {enQueEsta ? (
                  <Badge tone={enQueEsta.tono} dot>
                    {enQueEsta.texto}
                  </Badge>
                ) : (
                  <Tag variant={vehiculo.disponible ? "positive" : estado.variante} dot>
                    {vehiculo.disponible ? "Disponible" : estado.texto}
                  </Tag>
                )}
                {/* Con el panel de abajo, quién lo trae ya se dice ahí con su foto y sus botones. */}
                {!enQueEsta && vehiculo.conductor ? <Badge>{vehiculo.conductor.nombre}</Badge> : null}
                {vehiculo.tieneRastreador ? <Badge>{vehiculo.gpsProveedor || "Con GPS"}</Badge> : null}
              </div>
            ) : null}
          </div>
          <div className={v.acciones}>
            {ficha && puedeEditar ? (
              <>
                <ButtonLink variant="secondary" href={`${VEHICULOS_PATH}/nuevo?vehiculo=${id}`}>
                  {ficha.tieneFicha ? "Editar ficha" : "Completar ficha"}
                </ButtonLink>
                <Button variant="secondary" onClick={() => setDialogo("servicio")}>
                  Registrar servicio
                </Button>
              </>
            ) : null}
            {ficha ? <Button onClick={() => setDialogo("gasolina")}>Cargar gasolina</Button> : null}
            <Button variant="ghost" onClick={() => void cargar()} disabled={cargando}>
              {cargando && datos ? "Actualizando…" : "Actualizar"}
            </Button>
          </div>
        </div>
        <div className={c.kpis}>
          {veCostos && ficha?.costos ? <KpiBanda cifra={pesos2(ficha.costos.porKm)} texto="Cuesta cada kilómetro" /> : null}
          <KpiBanda
            cifra={formatoKm(odometro)}
            texto={ficha?.odometro ? `Odómetro, lectura del ${fechaCorta(ficha.odometro.fecha)}` : "Odómetro"}
          />
          {ficha ? (
            <KpiBanda
              cifra={kmPorLitro(ficha.rendimiento.real ?? ficha.rendimiento.oficial)}
              texto={
                ficha.rendimiento.real
                  ? `Rendimiento real${ficha.rendimiento.oficial ? `; oficial ${ficha.rendimiento.oficial.toFixed(1)}` : ""}`
                  : "Rendimiento oficial; faltan cargas reales"
              }
            />
          ) : null}
          {ficha?.proximoServicio ? (
            <KpiBanda
              cifra={ficha.proximoServicio.faltanKm != null ? km(Math.abs(ficha.proximoServicio.faltanKm)) : fechaCorta(ficha.proximoServicio.fecha)}
              texto={ficha.proximoServicio.estado === "VENCIDO" ? "Servicio vencido" : "Para el próximo servicio"}
              tono={ficha.proximoServicio.estado === "VENCIDO" ? "mal" : ficha.proximoServicio.estado === "PRONTO" ? "atencion" : undefined}
            />
          ) : null}
        </div>
        <nav className={c.tabs} aria-label="Secciones de la ficha">
          {PESTANAS.map((x) => (
            <button
              key={x.id}
              type="button"
              className={styles.pestanaBoton}
              aria-current={pestana === x.id ? "page" : undefined}
              onClick={() => cambiarPestana(x.id)}
            >
              {x.texto}
            </button>
          ))}
        </nav>
      </header>

      {error && datos && <InlineAlert message={error} variant="warning" action={reintentar} />}

      {!cargando && error && !datos && (
        <EmptyState title="No se pudo cargar el vehículo" description={error} variant="compact" action={reintentar} />
      )}

      {primeraCarga && (
        <Section title="Estado" dense>
          <SkeletonRows rows={2} label="Cargando vehículo" />
        </Section>
      )}

      {ficha && !ficha.tieneFicha && puedeEditar && pestana !== "viajes" && pestana !== "historial" ? (
        <Aviso tono="info" titulo="Este vehículo aún no tiene ficha.">
          <Link href={`${VEHICULOS_PATH}/nuevo?vehiculo=${id}`}>Súbele el manual</Link> para sacarle costo, rendimiento oficial y programa de servicio.
        </Aviso>
      ) : null}

      {pestana === "resumen" ? (
        ficha ? (
          <>
            {fila ? panelEstado : null}
            <ResumenVehiculo
              ficha={ficha}
              estado={fila ? null : panelEstado}
              faltantes={puedeEditar ? <FaltaPorCapturar ficha={ficha} pideVehiculos={!sinActividades(user)} onDocumentos={() => cambiarPestana("especificaciones")} onGasolina={() => setDialogo("gasolina")} /> : null}
            />
          </>
        ) : (
          panelEstado
        )
      ) : null}

      {pestana === "especificaciones" && ficha ? (
        <EspecificacionesVehiculo ficha={ficha} token={token} puedeEditar={puedeEditar} onCambio={setFicha} />
      ) : null}

      {pestana === "gasolina" && ficha ? <GasolinaVehiculo ficha={ficha} token={token} puedeEditar={puedeEditar} onCambio={setFicha} /> : null}

      {pestana === "mantenimiento" && ficha ? (
        <MantenimientoVehiculo ficha={ficha} token={token} puedeEditar={puedeEditar} onCambio={setFicha} />
      ) : null}

      {pestana === "historial" ? <Historial tipo="VehicleAsset" registroId={Number(id)} /> : null}

      {pestana === "viajes" ? (
        <Section title={!datos ? "Historial" : `Historial · ${datos.historial.length} viajes`}>
          {primeraCarga && <SkeletonRows rows={3} label="Cargando historial" />}
          {datos && datos.historial.length === 0 && (
            <EmptyState
              title="Sin viajes"
              description="Cuando alguien registre una salida, aquí verás el recorrido y sus fotos."
              variant="compact"
            />
          )}
          {datos && datos.historial.length > 0 && (
            <div style={{ display: "grid", gap: 12 }}>
              {datos.historial.map((viaje) => (
                <Viaje
                  key={`${viaje.origen}-${viaje.id}`}
                  viaje={viaje}
                  onFoto={setFoto}
                  onDeshacer={puedeDeshacer && viaje.origen === "solicitud" ? abrirDeshacer : undefined}
                />
              ))}
            </div>
          )}
        </Section>
      ) : null}

      {ficha ? (
        <>
          <CargarGasolina
            abierto={dialogo === "gasolina"}
            ficha={ficha}
            token={token}
            onCerrar={() => setDialogo(null)}
            onGuardado={(f) => {
              setFicha(f);
              setDialogo(null);
            }}
          />
          <RegistrarServicio
            abierto={dialogo === "servicio"}
            ficha={ficha}
            token={token}
            onCerrar={() => setDialogo(null)}
            onGuardado={(f) => {
              setFicha(f);
              setDialogo(null);
            }}
          />
        </>
      ) : null}

      <Modal
        open={Boolean(deshaciendo)}
        onClose={() => !guardando && setDeshaciendo(null)}
        title={deshaciendo?.momento === "salida" ? "Deshacer la salida" : "Deshacer el regreso"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeshaciendo(null)} disabled={guardando}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void guardarDeshacer()}
              disabled={motivo.trim().length < 10}
              loading={guardando}
            >
              {deshaciendo?.momento === "salida" ? "Deshacer salida" : "Deshacer regreso"}
            </Button>
          </>
        }
      >
        <p className={styles.mini}>
          {deshaciendo?.momento === "salida"
            ? "Se quitan las fotos, el kilometraje y el combustible de la salida, y la solicitud vuelve a esperar su entrega. La persona la vuelve a capturar."
            : "Se quitan las fotos, el kilometraje y el combustible del regreso, y la unidad vuelve a «En uso» con quien la pidió. La persona vuelve a capturar el regreso."}{" "}
          La captura completa queda en la bitácora con tu nombre y tu motivo.
        </p>
        <Textarea
          aria-label="Motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Ej. Capturó el kilometraje de otra unidad."
        />
        <p className={styles.mini}>{`${motivo.trim().length}/10 caracteres mínimo`}</p>
        {errorDeshacer ? <InlineAlert message={errorDeshacer} /> : null}
      </Modal>

      <Modal
        open={Boolean(foto)}
        onClose={() => setFoto(null)}
        title={foto ? ETIQUETA_SLOT[foto.slot as SlotChecklist] || foto.slot : undefined}
        maxWidth={760}
      >
        {foto && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- evidencia servida por la API */}
            <img
              className={styles.visorImg}
              src={urlFoto(foto.url)}
              alt={ETIQUETA_SLOT[foto.slot as SlotChecklist] || foto.slot}
            />
            <p className={styles.mini} style={{ marginTop: 8 }}>
              Tomada el {formatoFecha(foto.capturedAt)}
              {foto.lat !== null && foto.lng !== null && (
                <>
                  {" · "}
                  <a href={googleMapsLink(foto.lat, foto.lng)} target="_blank" rel="noopener noreferrer">
                    Ver ubicación en el mapa
                  </a>
                </>
              )}
            </p>
          </>
        )}
      </Modal>
    </div>
  );
}

function Viaje({
  viaje,
  onFoto,
  onDeshacer,
}: {
  viaje: AsignacionHistorial;
  onFoto: (foto: FotoChecklist) => void;
  /** Solo para quien revisa vehículos, en solicitudes (no en salidas de inventario). */
  onDeshacer?: (viaje: AsignacionHistorial, momento: "salida" | "devolucion") => void;
}) {
  const estado = etiquetaEstatus(viaje.estatus);
  return (
    <article className={styles.viaje}>
      <div className={styles.viajeTop}>
        <div className={styles.filaVehiculo}>
          <span className={styles.nombre}>{viaje.conductor?.nombre ?? "Sin conductor"}</span>
          <span className={styles.mini}>
            {formatoFecha(viaje.inicio)} → {formatoFecha(viaje.fin)}
            {viaje.actividad ? ` · ${viaje.actividad}` : ""}
          </span>
        </div>
        <Tag variant={estado.variante}>{estado.texto}</Tag>
      </div>

      <div className={styles.datos}>
        <Dato
          label="Km"
          valor={
            viaje.kmRecorridos !== null
              ? formatoKm(viaje.kmRecorridos)
              : `${formatoKm(viaje.odometroInicio)} → ${formatoKm(viaje.odometroFin)}`
          }
        />
        <Dato
          label="Odómetro"
          valor={`${formatoKm(viaje.odometroInicio)} → ${formatoKm(viaje.odometroFin)}`}
        />
        <Dato
          label="Combustible"
          valor={`${nivelDeCombustible(viaje.combustibleInicioPct)} → ${nivelDeCombustible(viaje.combustibleFinPct)}`}
        />
        <Dato label="Origen" valor={viaje.origen === "solicitud" ? "Solicitud" : "Inventario"} />
      </div>

      <AntesYDespues salida={viaje.fotosSalida} devolucion={viaje.fotosDevolucion} onFoto={onFoto} />

      {onDeshacer && (viaje.fotosSalida.length > 0 || viaje.fotosDevolucion.length > 0) ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {viaje.fotosDevolucion.length > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => onDeshacer(viaje, "devolucion")}>
              Deshacer regreso
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => onDeshacer(viaje, "salida")}>
              Deshacer salida
            </Button>
          )}
        </div>
      ) : null}
    </article>
  );
}

/** Antes (salida) y después (devolución) del mismo ángulo, lado a lado. */
function AntesYDespues({
  salida,
  devolucion,
  onFoto,
}: {
  salida: FotoChecklist[];
  devolucion: FotoChecklist[];
  onFoto: (foto: FotoChecklist) => void;
}) {
  const porSlot = (fotos: FotoChecklist[]) => {
    const m = new Map<string, FotoChecklist>();
    for (const f of fotos ?? []) m.set(f.slot, f);
    return m;
  };
  const sal = porSlot(salida);
  const dev = porSlot(devolucion);
  const slots = [...new Set([...sal.keys(), ...dev.keys()])].sort((a, b) =>
    a === "tablero" ? -1 : b === "tablero" ? 1 : a.localeCompare(b),
  );
  if (!slots.length) {
    return (
      <div>
        <div className={styles.tiraTitulo}>Antes y después</div>
        <span className={styles.mini}>Sin fotos</span>
      </div>
    );
  }
  return (
    <div>
      <div className={styles.tiraTitulo}>Antes y después</div>
      <div style={{ display: "grid", gap: 12 }}>
        {slots.map((slot) => {
          const a = sal.get(slot);
          const b = dev.get(slot);
          const etiqueta = ETIQUETA_SLOT[slot as SlotChecklist] || slot;
          return (
            <div
              key={slot}
              style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, alignItems: "start" }}
            >
              {a ? (
                <button type="button" className={styles.foto} onClick={() => onFoto(a)} title={`Salida · ${etiqueta}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlFoto(a.url)} alt={`Salida · ${etiqueta}`} />
                  <span className={styles.fotoPie}>Salida · {etiqueta}</span>
                </button>
              ) : (
                <span className={styles.mini}>Salida · {etiqueta}: sin foto</span>
              )}
              {b ? (
                <button type="button" className={styles.foto} onClick={() => onFoto(b)} title={`Devolución · ${etiqueta}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlFoto(b.url)} alt={`Devolución · ${etiqueta}`} />
                  <span className={styles.fotoPie}>Devolución · {etiqueta}</span>
                </button>
              ) : (
                <span className={styles.mini}>Devolución · {etiqueta}: sin foto</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Tira({
  titulo,
  fotos,
  onFoto,
}: {
  titulo: string;
  fotos: FotoChecklist[];
  onFoto: (foto: FotoChecklist) => void;
}) {
  if (!fotos?.length) {
    return (
      <div>
        <div className={styles.tiraTitulo}>{titulo}</div>
        <span className={styles.mini}>Sin fotos</span>
      </div>
    );
  }
  // El tablero primero: es la foto que prueba el kilometraje y la gasolina.
  const ordenadas = [...fotos].sort((a, b) =>
    a.slot === "tablero" ? -1 : b.slot === "tablero" ? 1 : 0,
  );
  return (
    <div>
      <div className={styles.tiraTitulo}>{titulo}</div>
      <div className={styles.tira}>
        {ordenadas.map((foto) => {
          const esTablero = foto.slot === "tablero";
          return (
            <button
              key={`${foto.slot}-${foto.url}`}
              type="button"
              className={`${styles.foto} ${esTablero ? styles.fotoTablero : ""}`}
              onClick={() => onFoto(foto)}
              title={`${ETIQUETA_SLOT[foto.slot as SlotChecklist] || foto.slot} · ${formatoFecha(foto.capturedAt)}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- evidencia servida por la API */}
              <img src={urlFoto(foto.url)} alt={ETIQUETA_SLOT[foto.slot as SlotChecklist] || foto.slot} />
              <span className={styles.fotoPie}>
                {ETIQUETA_SLOT[foto.slot as SlotChecklist] || foto.slot} · {formatoHora(foto.capturedAt)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div className={styles.dato}>
      <span className={styles.datoLabel}>{label}</span>
      <span className={styles.datoValor}>{valor}</span>
    </div>
  );
}
