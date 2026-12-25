"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import PhoneOutlinedIcon from "@mui/icons-material/PhoneOutlined";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import ScheduleRoundedIcon from "@mui/icons-material/ScheduleRounded";
import { Alert, Badge, Button, ButtonLink, LinkButton, SkeletonRows } from "@/components/base";
import VehicleCheckoutForm, { type ChecklistFormPayload } from "@/components/VehicleCheckoutForm";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import Modal from "@/components/ui/Modal";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import {
  ETIQUETA_DESTINO,
  activarVehiculo,
  cancelarPrestamo,
  negarExtension,
  type AccesoVehiculos,
  type FilaVehiculo,
} from "@/lib/gastos-panel-api";
import { abrirMensajeDirecto } from "@/lib/inicio-api";
import { sinActividades } from "@/lib/platform-accounts";
import { MIS_VEHICULOS_PATH, VEHICULOS_GPS_PATH, VEHICULOS_PATH, VEHICULOS_REVISION_PATH, puedeVerGpsDireccion } from "@/lib/recursos-core";
import { conRegreso } from "@/lib/regreso";
import { enviarChecklist, formatoKm, nivelDeCombustible, obtenerVehiculo, type DetalleVehiculo } from "@/lib/vehiculos-api";
import { fechaCorta, getFicha, leerTablero, textoServicio, type FichaVehiculo } from "@/lib/vehiculos-ficha";
import { comoPedible, conPunto, estadoDeVehiculo, momentoDe, viajeDeLaFicha } from "@/lib/vehiculos-prestamos";
import FormularioVehiculo from "./FormularioVehiculo";
import Fotos from "./Fotos";
import MasTiempo from "./MasTiempo";
import Reportar from "./Reportar";
import s from "./vehiculos.module.css";

type Dialogo = "asignar" | "extender" | "reportar" | "salida" | "devolucion";

const enlace = (id: number, tab?: string) => conRegreso(`${VEHICULOS_PATH}/${id}${tab ? `?tab=${tab}` : ""}`, VEHICULOS_PATH);
const telefonoLimpio = (t: string) => t.replace(/[^\d+]/g, "");

/**
 * Un vehículo de cerca (maqueta del 24-12-2026): quién lo trae y cómo hablarle, en qué estado está, las fotos de la
 * salida y del regreso, y lo que sigue. Va al lado de la lista y, sin cabecera, arriba de la ficha completa.
 */
export default function PanelVehiculo({
  v,
  flotilla,
  acceso,
  onCambio,
  enFicha = false,
}: {
  v: FilaVehiculo;
  flotilla: FilaVehiculo[];
  acceso: AccesoVehiculos;
  onCambio: () => Promise<void> | void;
  /** En la ficha completa el nombre, las placas y los datos ya están en la banda. */
  enFicha?: boolean;
}) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [detalle, setDetalle] = useState<DetalleVehiculo | null>(null);
  const [ficha, setFicha] = useState<FichaVehiculo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const [enviando, setEnviando] = useState(false);
  const vuelta = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++vuelta.current;
    // La ficha técnica es un extra: si falla o no le toca, quién lo trae y las fotos se ven igual.
    getFicha(token, v.id)
      .then((f) => n === vuelta.current && setFicha(f?.vehiculo ? f : null))
      .catch(() => undefined);
    try {
      const d = await obtenerVehiculo(token, v.id);
      if (n !== vuelta.current) return;
      setDetalle(d);
      setError(null);
    } catch (e) {
      if (n === vuelta.current) setError(formatApiError(e, "No se pudieron cargar las fotos de este vehículo"));
    }
  }, [token, v.id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const listo = async () => {
    setDialogo(null);
    await Promise.all([onCambio(), cargar()]);
  };

  const pedibles = useMemo(() => flotilla.filter((x) => x.estado !== "INACTIVO").map(comoPedible), [flotilla]);
  const estado = estadoDeVehiculo(v);
  const { gestiona, inventario } = acceso;
  const esMio = Boolean(user?.id && v.conQuien?.id === Number(user.id));
  const { viaje, actual } = viajeDeLaFicha(v, detalle?.historial ?? []);
  const subtitulo = [v.modelo && v.modelo !== v.nombre ? v.modelo : null, v.placas ?? "Sin placas"].filter(Boolean).join(" · ");

  const cambiarActivo = async (activo: boolean) => {
    if (enviando) return;
    setEnviando(true);
    try {
      await activarVehiculo(v.id, activo);
      toast.success(activo ? `${v.nombre} vuelve a estar disponible.` : `${v.nombre} quedó desactivado.`);
      await listo();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cambiar el vehículo"));
    } finally {
      setEnviando(false);
    }
  };

  const registrar = async (payload: ChecklistFormPayload) => {
    if (enviando) return;
    const salida = dialogo === "salida";
    setEnviando(true);
    try {
      await enviarChecklist(token, v.prestamoId ? `vehicles/${v.prestamoId}/${salida ? "start-use" : "end-use"}` : `vehicles/inventory/${v.id}/return`, payload);
      toast.success(salida ? `Salida de ${v.nombre} registrada.` : `${v.nombre} recibido.`);
      await listo();
    } catch (e) {
      toast.error(formatApiError(e, salida ? "No se pudo registrar la salida" : "No se pudo registrar el regreso"));
    } finally {
      setEnviando(false);
    }
  };

  const soltar = () =>
    setPedir({
      titulo: "Cancelar el préstamo",
      descripcion: `${v.conQuien?.nombre ?? "Quien lo pidió"} no ha pasado por ${v.nombre}. Queda libre y se le avisa.`,
      etiqueta: "Por qué",
      placeholder: "Ej. ya no se ocupó",
      confirmar: "Cancelar préstamo",
      peligro: true,
      fn: async (nota) => {
        await cancelarPrestamo(v.prestamoId!, nota || undefined);
        toast.success(`${v.nombre} quedó libre.`);
        await listo();
      },
    });

  const negar = () =>
    setPedir({
      titulo: "No extender",
      descripcion: conPunto(`${v.conQuien?.nombre ?? "Quien lo trae"} recibe tu respuesta. El regreso sigue ${v.hasta ? momentoDe(v.hasta) : "igual"}`),
      etiqueta: "Por qué no",
      placeholder: "Ej. mañana lo ocupa otra obra",
      confirmar: "No extender",
      fn: async (nota) => {
        await negarExtension(v.prestamoId!, nota || undefined);
        toast.success("Se le avisó que el regreso no cambia.");
        await listo();
      },
    });

  return (
    <div className={s.panel} data-en-ficha={enFicha ? "" : undefined}>
      <div className={s.cabeza}>
        {enFicha ? (
          <h2 className={`${s.subtitulo} ${s.texto}`}>{v.conQuien ? "Quién lo trae" : "Dónde está"}</h2>
        ) : (
          <>
            <span className={s.selloGrande} aria-hidden="true">
              <LocalShippingOutlinedIcon />
            </span>
            <div className={s.texto}>
              <h2 className={s.titulo}>{v.nombre}</h2>
              <p className={s.meta}>{subtitulo}</p>
            </div>
          </>
        )}
        <Badge tone={estado.tono} dot>
          {estado.texto}
        </Badge>
        <Desplegable etiqueta="Más acciones" tituloBoton="Más acciones" boton={<Ico nombre="more" size={18} />} claseBoton={s.mas}>
          {(cerrar) => (
            <>
              {enFicha ? null : (
                <>
                  <OpcionDeMenu href={enlace(v.id)} icono={<Ico nombre="eye" />}>
                    Abrir ficha completa
                  </OpcionDeMenu>
                  <OpcionDeMenu href={enlace(v.id, "viajes")} icono={<Ico nombre="clock" />}>
                    Ver sus viajes
                  </OpcionDeMenu>
                </>
              )}
              {puedeVerGpsDireccion(user) ? (
                <OpcionDeMenu href={VEHICULOS_GPS_PATH} icono={<Ico nombre="at" />}>
                  Ver en el mapa
                </OpcionDeMenu>
              ) : null}
              {inventario ? (
                <OpcionDeMenu href={conRegreso(`${VEHICULOS_PATH}/nuevo?vehiculo=${v.id}`, VEHICULOS_PATH)} icono={<Ico nombre="pencil" />}>
                  Editar ficha
                </OpcionDeMenu>
              ) : null}
              {inventario && v.estado === "DISPONIBLE" ? (
                <OpcionDeMenu
                  peligro
                  icono={<Ico nombre="ban" />}
                  onClick={() => {
                    cerrar();
                    void cambiarActivo(false);
                  }}
                >
                  Desactivar
                </OpcionDeMenu>
              ) : null}
            </>
          )}
        </Desplegable>
      </div>

      {v.conQuien ? <QuienLoTrae v={v} token={token} esMio={esMio} /> : null}
      {!v.conQuien ? (
        <p className={s.libre}>
          <KeyRoundedIcon aria-hidden />
          {v.estado === "INACTIVO" ? "Fuera de uso. No se puede pedir ni prestar." : v.revision ? "Nadie lo trae." : "En la oficina, listo para prestar."}
        </p>
      ) : null}

      {v.extension ? (
        <Alert
          tone="warning"
          title={esMio ? "Pediste más tiempo" : `${v.conQuien?.nombre ?? "Quien lo trae"} pide más tiempo`}
          action={
            gestiona ? (
              <span className={s.enlaces}>
                <LinkButton onClick={() => setDialogo("extender")}>Extender</LinkButton>
                <LinkButton onClick={negar}>No extender</LinkButton>
              </span>
            ) : undefined
          }
        >
          {conPunto(`Hasta ${momentoDe(v.extension.hasta)}`)}
          {v.extension.motivo ? ` ${v.extension.motivo}` : ""}
        </Alert>
      ) : null}
      {v.revision ? (
        <Alert
          tone="warning"
          title="En revisión"
          action={gestiona && v.revision.incidenciaId ? <Link href={`${VEHICULOS_REVISION_PATH}?vista=incidencias`}>Ver incidencia</Link> : undefined}
        >
          {v.revision.motivo}
        </Alert>
      ) : null}

      {enFicha ? null : <Datos v={v} viajeActual={actual ? viaje : null} ultimoTanque={detalle?.vehiculo.combustibleUltimoPct ?? null} ficha={ficha} />}

      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : !detalle ? (
        <SkeletonRows rows={3} label="Cargando las fotos" />
      ) : (
        <>
          {!actual && viaje ? (
            <p className={s.pista}>
              {conPunto(`Último viaje: ${viaje.conductor?.nombre ?? "sin nombre"}${viaje.fin ? `, regresó ${momentoDe(viaje.fin)}` : ""}`)}
            </p>
          ) : null}
          <Fotos viaje={viaje} afuera={actual && v.estado === "PRESTADO"} porSalir={v.estado === "APARTADO"} />
        </>
      )}

      <Acciones
        v={v}
        gestiona={gestiona}
        inventario={inventario}
        esMio={esMio}
        pide={!sinActividades(user)}
        ocupado={enviando}
        onDialogo={setDialogo}
        onSoltar={soltar}
        onActivar={() => void cambiarActivo(true)}
      />

      {dialogo === "asignar" ? (
        <FormularioVehiculo modo="asignar" token={token} flotilla={pedibles} inicial={v.id} onCerrar={() => setDialogo(null)} onListo={() => void listo()} />
      ) : null}
      {dialogo === "extender" && v.prestamoId ? (
        <MasTiempo
          prestamoId={v.prestamoId}
          nombre={v.nombre}
          hasta={v.hasta}
          pedido={v.extension?.hasta}
          modo="extender"
          onCerrar={() => setDialogo(null)}
          onListo={() => void listo()}
        />
      ) : null}
      {dialogo === "reportar" ? <Reportar vehicleId={v.id} nombre={v.nombre} onCerrar={() => setDialogo(null)} onListo={() => void listo()} /> : null}
      <Modal
        open={dialogo === "salida" || dialogo === "devolucion"}
        onClose={() => (enviando ? undefined : setDialogo(null))}
        title={dialogo === "salida" ? `Salida de ${v.nombre}` : `Recibir ${v.nombre}`}
        description={dialogo === "salida" ? `Se lo lleva ${v.conQuien?.nombre ?? "quien lo pidió"}.` : `Lo entrega ${v.conQuien?.nombre ?? "quien lo traía"}.`}
        maxWidth={620}
      >
        {dialogo === "salida" || dialogo === "devolucion" ? (
          <VehicleCheckoutForm
            mode={dialogo}
            odometroInicio={dialogo === "devolucion" ? (viaje?.odometroInicio ?? null) : null}
            loading={enviando}
            onSubmit={registrar}
            leerTablero={(foto) => leerTablero(token, foto, dialogo === "devolucion" ? (viaje?.odometroInicio ?? null) : v.kmActual)}
          />
        ) : null}
      </Modal>
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </div>
  );
}

function QuienLoTrae({ v, token, esMio }: { v: FilaVehiculo; token: string; esMio: boolean }) {
  const router = useRouter();
  const [abriendo, setAbriendo] = useState(false);
  const quien = v.conQuien!;
  const escribir = async () => {
    if (abriendo) return;
    setAbriendo(true);
    try {
      router.push(`/erp/chat?channel=${await abrirMensajeDirecto(token, quien.id)}`);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo abrir la conversación."));
      setAbriendo(false);
    }
  };
  const cuando = [
    v.desde ? (v.estado === "APARTADO" ? `sale ${momentoDe(v.desde)}` : `salió ${momentoDe(v.desde)}`) : null,
    v.hasta ? `${v.atrasado ? "debía regresar" : "regresa"} ${momentoDe(v.hasta)}` : null,
  ];
  const para = v.destino && v.destino !== "OPERATIVO" ? v.destinoNombre : v.destino ? ETIQUETA_DESTINO.OPERATIVO : null;
  return (
    <div className={s.trae}>
      <Persona nombre={quien.nombre} avatarUrl={quien.avatarUrl} tam={40} />
      <div className={s.texto}>
        <p className={s.pide}>{esMio ? "Lo traes tú" : v.estado === "APARTADO" ? `Apartado para ${quien.nombre}` : `Lo trae ${quien.nombre}`}</p>
        <p className={s.meta} data-tarde={v.atrasado ? "" : undefined}>
          {[para, ...cuando].filter(Boolean).join(" · ")}
        </p>
      </div>
      {!esMio ? (
        <span className={s.contacto}>
          {quien.telefono ? (
            <a className={s.redondo} href={`tel:${telefonoLimpio(quien.telefono)}`} aria-label={`Llamar a ${quien.nombre}`} title={quien.telefono}>
              <PhoneOutlinedIcon aria-hidden />
            </a>
          ) : null}
          <button type="button" className={s.redondo} onClick={() => void escribir()} disabled={abriendo} aria-label={`Escribirle a ${quien.nombre}`} title="Escribirle por el chat">
            <ChatBubbleOutlineRoundedIcon aria-hidden />
          </button>
        </span>
      ) : null}
    </div>
  );
}

function Datos({
  v,
  viajeActual,
  ultimoTanque,
  ficha,
}: {
  v: FilaVehiculo;
  viajeActual: DetalleVehiculo["historial"][number] | null;
  ultimoTanque: number | null;
  ficha: FichaVehiculo | null;
}) {
  // La póliza más nueva manda: la vieja vencida se queda guardada.
  const poliza = (ficha?.documentos ?? [])
    .filter((d) => d.tipo === "POLIZA")
    .sort((a, b) => (b.venceEl ?? "").localeCompare(a.venceEl ?? ""))[0];
  const servicio = ficha?.proximoServicio;
  const tono = (e?: string) => (e === "VENCIDO" ? "mal" : e === "PRONTO" ? "aviso" : undefined);
  return (
    <dl className={s.datos}>
      <Dato texto="Kilometraje">{formatoKm(ficha?.odometro?.km ?? v.kmActual)}</Dato>
      {viajeActual?.combustibleInicioPct != null ? (
        <Dato texto="Tanque al salir">{nivelDeCombustible(viajeActual.combustibleInicioPct)}</Dato>
      ) : (
        <Dato texto="Tanque">{nivelDeCombustible(ultimoTanque)}</Dato>
      )}
      {ficha ? (
        <>
          <Dato texto="Servicio" tono={tono(servicio?.estado)}>
            <Link href={enlace(v.id, "mantenimiento")}>{textoServicio(servicio)}</Link>
          </Dato>
          <Dato texto="Seguro" tono={tono(poliza?.estado)}>
            <Link href={enlace(v.id, "especificaciones")}>
              {!poliza ? "Sin póliza" : !poliza.venceEl ? "Sin fecha" : `${poliza.estado === "VENCIDO" ? "Venció" : "Vence"} ${fechaCorta(poliza.venceEl)}`}
            </Link>
          </Dato>
        </>
      ) : null}
    </dl>
  );
}

function Dato({ texto, tono, children }: { texto: string; tono?: "mal" | "aviso"; children: ReactNode }) {
  return (
    <div data-tono={tono}>
      <dt>{texto}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Lo que sigue, según en qué está y lo que la API le deja hacer a quien mira. */
function Acciones(p: {
  v: FilaVehiculo;
  gestiona: boolean;
  inventario: boolean;
  esMio: boolean;
  /** Pide vehículos: dirección y externas no. */
  pide: boolean;
  ocupado: boolean;
  onDialogo: (d: Dialogo) => void;
  onSoltar: () => void;
  onActivar: () => void;
}) {
  const { v } = p;
  const reportar = (
    <Button iconStart={<ReportProblemOutlinedIcon aria-hidden />} onClick={() => p.onDialogo("reportar")}>
      Reportar daño
    </Button>
  );
  const extender = v.prestamoId ? (
    <Button iconStart={<ScheduleRoundedIcon aria-hidden />} onClick={() => p.onDialogo("extender")}>
      Extender préstamo
    </Button>
  ) : null;
  let botones: ReactNode = null;
  if (p.gestiona && v.estado === "PRESTADO") {
    botones = (
      <>
        {reportar}
        {extender}
        <Button variant="primary" iconStart={<CheckRoundedIcon aria-hidden />} onClick={() => p.onDialogo("devolucion")}>
          Recibir vehículo
        </Button>
      </>
    );
  } else if (p.gestiona && v.estado === "APARTADO") {
    botones = (
      <>
        <Button onClick={p.onSoltar}>Cancelar préstamo</Button>
        {extender}
        <Button variant="primary" iconStart={<CheckRoundedIcon aria-hidden />} onClick={() => p.onDialogo("salida")}>
          Registrar salida
        </Button>
      </>
    );
  } else if (p.gestiona && v.estado === "DISPONIBLE") {
    botones = (
      <>
        {reportar}
        <Button variant={v.revision ? "secondary" : "primary"} iconStart={<KeyRoundedIcon aria-hidden />} onClick={() => p.onDialogo("asignar")}>
          Asignar
        </Button>
      </>
    );
  } else if (v.estado === "INACTIVO" && p.inventario) {
    botones = (
      <Button variant="primary" loading={p.ocupado} onClick={p.onActivar}>
        Volver a activar
      </Button>
    );
  } else if (p.esMio) {
    botones = (
      <ButtonLink variant="primary" href={MIS_VEHICULOS_PATH}>
        {v.estado === "APARTADO" ? "Registrar mi salida" : "Registrar mi regreso"}
      </ButtonLink>
    );
  } else if (p.pide && v.estado === "DISPONIBLE" && !v.revision) {
    botones = (
      <ButtonLink variant="primary" iconStart={<KeyRoundedIcon aria-hidden />} href={`${MIS_VEHICULOS_PATH}?pedir=${v.id}`}>
        Pedir este vehículo
      </ButtonLink>
    );
  }
  return botones ? <div className={s.sigue}>{botones}</div> : null;
}
