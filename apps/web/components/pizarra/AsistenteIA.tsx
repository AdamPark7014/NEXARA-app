"use client";

import { nombreProyectoValido, sugerirNombreProyecto } from "@/lib/proyecto-nombre";
import PreguntaProyecto from "@/components/costos/PreguntaProyecto";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import MicNoneOutlinedIcon from "@mui/icons-material/MicNoneOutlined";
import { Alert, Badge, Button, ButtonLink, Card, DateInput, Field, Input, Select, Skeleton, Textarea } from "@/components/base";
import ActivityKindIcon from "@/components/ops/ActivityKindIcon";
import ModulosDePreguntas from "./ModulosDePreguntas";
import { claveDePregunta, tituloDe } from "@/lib/asistente-ia-modulos";
import DictadoBoton from "@/components/DictadoBoton";
import OndaVoz from "@/app/(panels)/erp/reuniones/OndaVoz";
import { unirDictado } from "@/lib/use-dictado";
import { useDictadoVivo } from "@/lib/use-dictado-vivo";
import { useUser } from "@/components/UserContext";
import { useCronometroProceso } from "@/lib/cronometro-proceso";
import { formatApiError } from "@/lib/erp-api";
import { AvisoParecidos } from "@/components/erp/ClienteRapido";
import { esNombreDeRelleno, mensajeAlertaClienteRelleno } from "@/lib/cliente-relleno";
import { buscarClientesParecidos, type ClienteParecido } from "@/lib/sales-api";
import { formatMinutes } from "@/lib/activity-labels";
import {
  TAREA_OTRO_CHIP,
  TAREA_OTRO_NOMBRE_MAX,
  esOtroLibre,
  kindsForAssignment,
  nombreOtroLibre,
  subtipoExistentePorNombre,
} from "@/lib/activity-kinds";
import { periodoPorOmision } from "@/lib/actividad-periodo";
import { hoyISO } from "@/lib/proyecto-plan";
import { obtenerProgramacion } from "@/lib/proyectos-api";
import { quickCreateOperationalProject } from "@/lib/ops-operational-api";
import { campoVacio, definirCamposEvidencia, MOMENTOS, MOMENTO_LABEL, type Momento } from "@/lib/evidencia-campos";
import { agruparCampos, desagrupar, nombreBase, resumenGrupos } from "@/lib/evidencia-grupos";
import { definirRequisitos } from "@/lib/herramientas-checklist";
import { COMPLEJIDADES, COMPLEJIDAD_UI, type Complejidad } from "@/lib/complejidad";
import { resolveV2RoleKey } from "@/lib/user-access";
import { ROLES, type RoleKey } from "@/lib/rbac";
import {
  DURACIONES_MIN,
  ETIQUETA_TIPO,
  altaRapidaCliente,
  areaPorCliente,
  clienteDeSeccion,
  seccionDeActividad,
  seccionDeAlta,
  SUBTIPOS_TAREA_UI,
  TIPOS,
  TIPOS_SERVICIO,
  agendaFinal,
  ayudantesEfectivos,
  bloqueos,
  camposEfectivos,
  clienteDelProyectoNuevo,
  clientePendiente,
  complejidadEfectiva,
  compromisoValido,
  conProyecto,
  correccionDe,
  crearActividad,
  crearMiActividad,
  cupoEfectivo,
  encargoElegido,
  estadoAsistente,
  herramientasEfectivas,
  interpretar,
  lugarEfectivo,
  nombreComparable,
  nombreParaAlta,
  payloadFinal,
  personasAsignables,
  proyectoEfectivo,
  proyectoNuevoEfectivo,
  llevaProyecto as vaEnProyecto,
  payloadDeSolicitud,
  solicitarAlta,
  solicitudDe,
  pasosEquipo,
  reglaEncargo,
  subtipoEfectivo,
  sumarAlEquipo,
  tareaEquivalente,
  textoCorreccion,
  textoCuando,
  tipoEfectivo,
  type Ajustes,
  type CampoPropuesto,
  type Encargo,
  type PersonaAsignable,
  type Prioridad,
  type PropuestaActividad,
  type Referencia,
  type RespuestaAsistente,
  clienteDePropuesta,
  dudaPendiente,
  lugarCambiado,
  lugarConNumero,
  sistemaEfectivo,
  textoAclarado,
  textoTraslado,
  tipoVisto,
  tiposQueRecibe,
  trasladoEfectivo,
  type MensajeChat,
  type PreguntaAsistente,
} from "@/lib/asistente-ia-api";
import {
  mensajeDePreguntas,
  motivosConPreguntas,
  preguntasQueBloquean,
  preguntasVigentes,
  prepararRespuesta,
  reemplazarTarjetas,
  resumenDeCrear,
  sumarMensaje,
} from "@/lib/asistente-ia-chat";
import { obtenerTiposActividad, tiposDelArea, type CatalogoTipos } from "@/lib/tipos-actividad";
import { validarSistema } from "@/lib/sistemas-actividad";
import SistemaCampo from "@/components/ops/SistemaCampo";
import { conReintentos } from "@/lib/reintentar";
import { ligarActividad } from "@/lib/ligar-actividad-api";
import { expandirPropuestasMultiDia } from "@/lib/asistente-desglose-dias";

import { forcesDespachoOnly } from "@/lib/activity-kinds";
import { etiquetaProyecto, proyectosPorCliente } from "@/lib/proyecto-etiqueta";
import type { ActivityKind } from "@/lib/activity-kinds";
import Presencia from "@/components/asistente/Presencia";
import IconoColor from "@/components/ui/IconoColor";
import c from "./comun.module.css";
import s from "./AsistenteIA.module.css";

type Estado = {
  creando?: boolean;
  /** `solicitud`: no se creó, se le pidió a quien da de alta; trae el mensaje para la tarjeta. */
  creada?: { id: number; folio?: string; solicitud?: string };
  /** Se creó, pero no se pudo guardar el tiempo estimado del responsable. */
  avisoEquipo?: string;
  error?: string;
  descartada?: boolean;
};

/** Valor de la opción «+ Agregar cliente "…"» del selector de cliente. */
const ALTA_CLIENTE = "__alta__";
/** «+ Proyecto nuevo…»: se crea al confirmar, con el cliente de la tarjeta. */
const PROYECTO_NUEVO = "__nuevo__";
/** De qué tipo es el cliente registrado (`opciones.clientes[].sectores`). */
/** Un cliente elegible con las secciones en las que está. */
type ClienteOpcion = Referencia & { sectores?: string[] };
const TIPO_DE_CLIENTE: Record<string, string> = { PROYECTO: "de proyecto", CORPORATIVO: "de servicio", COMERCIAL: "comercial" };
/** «+ Escribir otro cliente…»: abre un campo para dar de alta uno que la frase no dijo. */
const OTRO_CLIENTE = "__otro__";

/** Etapa del proyecto que se propuso para una tarjeta (como «Asignar»). */
type EtapaPropuesta = {
  nombre: string | null;
  inicio?: string | null;
  fin?: string | null;
  opciones?: Array<{ hitoId: number | null; nombre: string }>;
  /** Lo que se puso solo por el proyecto, para no confundirlo con una corrección a mano. */
  puesto?: Pick<Ajustes, "dia" | "hasta" | "etapaId">;
};

/**
 * Un dato de la tarjeta: se lee de un vistazo y el lápiz lo abre ahí mismo para cambiarlo. Lo que la
 * IA supuso lleva un punto ámbar. `obligado` = falta para confirmar: se queda abierto hasta llenarse.
 */
/** La tarjeta de siempre en la pizarra; dentro del cajón de la barra superior, sin marco (el cajón ya lo es). */
/**
 * Ejemplos del cajón vacío (maqueta aprobada 21-12): casos reales de Nexara, dichos como se le habla al equipo, con lo
 * que la IA sacará de cada uno. Tocar uno lo pone en el campo para editarlo; nada se manda solo.
 */
const EJEMPLOS_EQUIPO: Array<{ icono: string; texto: string; etiquetas: string[] }> = [
  { icono: "proyectos", texto: "Josué instala 6 cámaras en el lobby de IPADE Santa Fe mañana de 9 a 2, con foto antes y después de cada una.", etiquetas: ["Proyecto", "6 piezas", "5 h"] },
  { icono: "servicios", texto: "Iván da mantenimiento preventivo al NVR de Hotel Casa Azul el jueves a las 10.", etiquetas: ["Servicio", "Preventivo", "2 h"] },
  { icono: "erp-cotizaciones", texto: "Daniela envía la cotización de Bodegas VDM el viernes antes de la 1, con el PDF adjunto.", etiquetas: ["Administrativa", "PDF"] },
];
const EJEMPLOS_PROPIOS: Array<{ icono: string; texto: string; etiquetas: string[] }> = [
  { icono: "proyectos", texto: "Mañana de 9 a 2 instalo las 6 cámaras del lobby de IPADE Santa Fe, con foto antes y después.", etiquetas: ["Proyecto", "6 piezas", "5 h"] },
  { icono: "erp-cotizaciones", texto: "El viernes antes de la 1 envío la cotización de Bodegas VDM con el PDF adjunto.", etiquetas: ["Administrativa", "PDF"] },
];

function Envoltura({ enPanel, paraMi, children }: { enPanel: boolean; paraMi: boolean; children: ReactNode }) {
  const nombre = paraMi ? "Asignarme con IA" : "Asignar con IA";
  if (enPanel) {
    return (
      <section className={s.caja} aria-label={nombre}>
        {children}
      </section>
    );
  }
  return (
    <Card pad className={s.caja} aria-label={nombre}>
      {children}
    </Card>
  );
}

function Renglon({
  etiqueta,
  valor,
  nota,
  supuesto,
  explicacion,
  abierto,
  obligado,
  onAlternar,
  children,
}: {
  etiqueta: string;
  valor: ReactNode;
  nota?: string;
  supuesto?: boolean;
  /** Por qué se propuso así: se lee al abrir el renglón (y al pasar sobre la nota). */
  explicacion?: string;
  abierto?: boolean;
  obligado?: boolean;
  onAlternar?: () => void;
  children?: ReactNode;
}) {
  const abiertoAhora = Boolean(abierto && children);
  return (
    <div className={s.renglon} data-abierto={abiertoAhora ? "true" : undefined}>
      <span className={s.etiqueta}>{etiqueta}</span>
      {abiertoAhora ? (
        <div className={s.editor}>
          {children}
          {explicacion ? <p className={s.explicacion}>{explicacion}</p> : null}
        </div>
      ) : (
        <>
          <div className={s.valor}>{valor}</div>
          <span className={s.nota} title={explicacion}>
            {nota && supuesto ? <span className={s.punto} aria-hidden="true" /> : null}
            {nota}
          </span>
        </>
      )}
      {children && !obligado ? (
        <button
          type="button"
          className={s.lapiz}
          aria-label={`${abiertoAhora ? "Listo con" : "Editar"} ${etiqueta}`}
          title={abiertoAhora ? "Listo" : "Editar"}
          aria-expanded={abiertoAhora}
          onClick={onAlternar}
        >
          {abiertoAhora ? <CheckIcon aria-hidden /> : <EditOutlinedIcon aria-hidden />}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

/**
 * «Asignar con IA», hasta arriba de Actividades. Se dicta con un toque (el texto
 * aparece en vivo y al callar se prepara solo) o se escribe y «Preparar actividades». La IA
 * propone tipo, persona, cliente, día, plazo y duración; los nombres mal oídos los corrige el
 * API contra el catálogo y lo dice («Corregido de "talks"»). Cada campo se corrige a mano en
 * la tarjeta, sin volver a escribir la instrucción, y se confirma una por una o todas. Solo se
 * muestra si la API dice que está disponible: a todo mando con gente a cargo y a dirección, con la
 * IA activa. La regla vive allá (`quien-asigna.ts`) y aquí no se repite. Si quien sí puede usarlo se
 * encuentra con que no hay IA, la API manda una frase (`mensaje`) y se muestra en lugar del panel; a quien
 * no le toca no le llega nada y no ve nada.
 *
 * Quien no tiene gente a cargo lo usa para autoasignarse (fila 3.17; la API manda `paraMi`): la tarjeta sale a su
 * nombre, se crea como actividad propia (`POST me/activities`) y no ofrece lo que esa alta no guarda (equipo, cupo,
 * herramientas, campos de evidencia) ni lo que en una autoasignación fija el sistema (tiempo y complejidad).
 */
export default function AsistenteIA({
  onCreada,
  enPanel = false,
  dictarAlAbrir = false,
  barra = null,
  alTerminar,
}: {
  onCreada?: () => void;
  /** Dentro del cajón de la barra superior: el cajón ya trae el título, así que aquí no se repite ni se enmarca. */
  enPanel?: boolean;
  /** Empieza a dictar en cuanto el asistente está listo (el micrófono de la barra superior). */
  dictarAlAbrir?: boolean;
  /** El pie del cajón: ahí se pinta el botón que asigna. Sin él, va al final de las tarjetas. */
  barra?: HTMLElement | null;
  /** «Listo», cuando ya no queda nada por asignar: cierra el cajón. */
  alTerminar?: () => void;
}) {
  const { user, token } = useUser();
  const [disponible, setDisponible] = useState(false);
  /** Solo lo manda la API a quien sí puede asignar con IA y hoy no hay IA: se dice en vez de esconder el panel. */
  const [sinIa, setSinIa] = useState<string | null>(null);
  /** La API ya contestó (con o sin aviso): hasta entonces se aparta el lugar del aviso para que nada salte al llegar. */
  const [resuelto, setResuelto] = useState(false);
  const [personas, setPersonas] = useState<PersonaAsignable[]>([]);
  /** Sin gente a cargo: solo se autoasigna (lo dice la API). */
  const [paraMi, setParaMi] = useState(false);
  const v2 = useMemo(() => resolveV2RoleKey(user), [user]);
  /** En la autoasignación la única persona es quien escribe; la API confirma después su hora de entrada. */
  const yo = useMemo<PersonaAsignable[]>(
    () => (user?.id ? [{ id: Number(user.id), nombre: user.nombre ?? "Tú", email: user.email ?? null }] : []),
    [user?.id, user?.nombre, user?.email],
  );

  useEffect(() => {
    if (!token) return;
    let dejarPersonas = () => {};
    const dejarEstado = conReintentos(
      () => estadoAsistente(token),
      (r) => {
        setResuelto(true);
        if (!r.disponible && r.paraMi === true) {
          setSinIa(null);
          setParaMi(true);
          setDisponible(true);
          return;
        }
        if (!r.disponible) {
          // Sin mensaje (quien no puede usarlo, o una API vieja) no se muestra nada, como siempre.
          const frase = typeof r.mensaje === "string" ? r.mensaje.trim() : "";
          if (frase) setSinIa(frase);
          return;
        }
        setSinIa(null);
        setDisponible(true);
        dejarPersonas = conReintentos(
          () => personasAsignables(token),
          (lista) => setPersonas(Array.isArray(lista) ? lista : []),
        );
      },
      () => setResuelto(true),
    );
    return () => {
      dejarEstado();
      dejarPersonas();
    };
  }, [token]);

  if (!token) return null;
  if (!disponible) {
    if (!resuelto && !enPanel) return <div className={c.reservaAviso} aria-hidden="true" />;
    return sinIa ? (
      <p className={`${c.tenue} ${c.avisoIa}`} role="status">
        {sinIa}
      </p>
    ) : null;
  }
  return (
    <Contenido
      token={token}
      paraMi={paraMi}
      personas={paraMi ? yo : personas}
      creadorEmail={user?.email ?? null}
      isSuperAdmin={Boolean(user?.isSuperAdmin)}
      v2={v2}
      onCreada={onCreada}
      enPanel={enPanel}
      dictarAlAbrir={dictarAlAbrir}
      barra={barra}
      alTerminar={alTerminar}
      verCosto={v2 === ROLES.CEO || Boolean(user?.isSuperAdmin)}
    />
  );
}

function Contenido({
  token,
  paraMi,
  personas: personasDadas,
  creadorEmail,
  isSuperAdmin,
  v2,
  onCreada,
  enPanel,
  dictarAlAbrir,
  barra,
  alTerminar,
  verCosto,
}: {
  token: string;
  /** Autoasignación: todo sale a nombre de quien escribe y se crea como actividad propia. */
  paraMi: boolean;
  personas: PersonaAsignable[];
  creadorEmail: string | null;
  isSuperAdmin: boolean;
  v2: RoleKey | null;
  onCreada?: () => void;
  enPanel: boolean;
  dictarAlAbrir: boolean;
  barra: HTMLElement | null;
  alTerminar?: () => void;
  verCosto: boolean;
}) {
  /** Desde que empieza a escribir o dictar hasta que confirma cada tarjeta. */
  const cronometro = useCronometroProceso("asignar_ia", token, { manual: true });
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [respuesta, setRespuesta] = useState<RespuestaAsistente | null>(null);
  /** Lo que ya se dijo en este pedido. Las preguntas abiertas se suman cuando se contestan. */
  const [conversacion, setConversacion] = useState<MensajeChat[]>([]);
  const [listoEnMs, setListoEnMs] = useState<number | null>(null);
  const [ajustes, setAjustes] = useState<Record<number, Ajustes>>({});
  const [estados, setEstados] = useState<Record<number, Estado>>({});
  const [etapas, setEtapas] = useState<Record<number, EtapaPropuesta>>({});
  /** Renglones abiertos con el lápiz, por tarjeta y campo. */
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const [creandoTodas, setCreandoTodas] = useState(false);
  /** Clientes dados de alta al confirmar una tarjeta (alta rápida). */
  const [clientesNuevos, setClientesNuevos] = useState<ClienteOpcion[]>([]);
  /** Los que se trajeron del aviso de parecidos: ya existían, no son nuevos. */
  const [clientesTraidos, setClientesTraidos] = useState<ClienteOpcion[]>([]);
  const [parecidos, setParecidos] = useState<Record<string, ClienteParecido[]>>({});
  const revisados = useRef(new Set<string>());
  /** Preguntas opcionales que se saltaron: no se repiten en este pedido. */
  const [omitidas, setOmitidas] = useState<string[]>([]);
  /** Lo que se está escribiendo en «+ Escribir otro cliente…», por tarjeta. */
  const [escribiendo, setEscribiendo] = useState<Record<number, string | undefined>>({});
  /** Respuesta a la pregunta de la IA por tarjeta («curso» → «de Hik-Connect para los técnicos»). */
  const [aclaraciones, setAclaraciones] = useState<Record<number, string>>({});
  const [aclarando, setAclarando] = useState<number | null>(null);
  /** Índices de evidencia que «Separar» dejó como renglones sueltos (por tarjeta). */
  const [evidenciaSueltos, setEvidenciaSueltos] = useState<Record<number, number[]>>({});
  /** Quien reparte también se asigna lo suyo («yo voy a…»): la API dice quién es y aquí se suma a la lista. */
  const personas = useMemo(() => {
    const yo = respuesta?.yo;
    if (!yo) return personasDadas;
    return paraMi ? [yo] : [...personasDadas.filter((x) => x.id !== yo.id), yo];
  }, [paraMi, respuesta, personasDadas]);
  const personasOrdenadas = useMemo(() => [...personas].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")), [personas]);
  /** Lo que ya estaba escrito cuando empezó el dictado: lo dicho se agrega después. */
  const base = useRef("");
  const pensandoRef = useRef(false);
  const confirmarRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  /** Cada interpretación nueva invalida las etapas que se estaban pidiendo para la anterior. */
  const generacion = useRef(0);
  /** Proyecto del que se pidió la etapa, por tarjeta (si cambia, la respuesta vieja se ignora). */
  const etapaPedida = useRef<Record<number, number>>({});
  /** Días ya creados por propuesta: al reintentar una serie a medias no se repiten. */
  const seriesRef = useRef<Record<number, Record<number, { id: number; anNumber?: string }>>>({});
  /** Clientes ya dados de alta al confirmar: «Confirmar todas» corre sin esperar al estado. */
  const altasHechas = useRef(new Map<string, Referencia>());
  /** Proyectos ya creados al confirmar: el mismo trabajo para dos personas va en un solo proyecto nuevo. */
  const proyectosHechos = useRef(new Map<string, { id: number; clientId: number }>());
  /** Lo que hay en pantalla cuando llega una respuesta: mientras la IA piensa se puede seguir corrigiendo. */
  const enPantalla = useRef({ respuesta, conversacion, ajustes, estados, etapas, evidenciaSueltos, creandoTodas, preguntas: [] as PreguntaAsistente[] });
  /** Los tipos por área: solo hacen falta con propuestas en pantalla, para cambiar por otro de la misma área. */
  const [catalogo, setCatalogo] = useState<CatalogoTipos | null>(null);
  const conTipoUnico = Boolean(respuesta?.propuestas?.some((p) => p.tipoUnico));
  useEffect(() => {
    if (!conTipoUnico || catalogo) return;
    let vivo = true;
    obtenerTiposActividad(token).then((x) => vivo && setCatalogo(x)).catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [conTipoUnico, catalogo, token]);
  const cajaRef = useRef<HTMLTextAreaElement>(null);
  const preguntasRef = useRef<HTMLHeadingElement>(null);
  const idBase = useId();
  /** La API nueva manda `preguntas` (aunque no falte nada): el pedido sigue en la misma caja. La anterior pregunta por tarjeta. */
  const enChat = Array.isArray(respuesta?.preguntas);

  const enviar = useCallback(
    async (instruccion: string) => {
      const limpio = instruccion.trim();
      if (!limpio || pensandoRef.current) return;
      // Un dictado puede terminar mientras se crea algo: lo dicho espera en la caja.
      if (enPantalla.current.creandoTodas || Object.values(enPantalla.current.estados).some((e) => e.creando)) return;
      pensandoRef.current = true;
      setPensando(true);
      setError(null);
      const inicio = performance.now();
      const antes = enPantalla.current;
      const sigue = Array.isArray(antes.respuesta?.preguntas);
      // Contesta o corrige: se manda lo que ya se dijo, con las preguntas que tenía a la vista.
      const preguntado = mensajeDePreguntas(antes.preguntas) ?? (antes.respuesta?.propuestas.length ? null : antes.respuesta?.aclaracion);
      const previos = sigue ? sumarMensaje(antes.conversacion, "ia", preguntado) : [];
      try {
        const r = prepararRespuesta(await interpretar(token, limpio, { conversacion: previos }));
        const ahora = enPantalla.current;
        if (sigue && Array.isArray(r.preguntas) && !r.propuestas.length && ahora.respuesta?.propuestas.length) {
          // No entendió la respuesta: las tarjetas se quedan y lo escrito también.
          setRespuesta({ ...ahora.respuesta, aclaracion: r.aclaracion ?? "No entendí la respuesta. Escríbela de otra forma." });
          setTexto((escrito) => (limpio.includes(escrito.trim()) ? limpio : escrito));
          return;
        }
        generacion.current += 1;
        etapaPedida.current = {};
        const series = seriesRef.current;
        seriesRef.current = {};
        setListoEnMs(Math.round(performance.now() - inicio));
        setEscribiendo({});
        setAbiertos({});
        setEtapas({});
        setAclaraciones({});
        if (!Array.isArray(r.preguntas)) {
          setConversacion([]);
          setRespuesta(r);
          setAjustes({});
          setEstados({});
          setEvidenciaSueltos({});
          return;
        }
        const previas = sigue
          ? (ahora.respuesta?.propuestas ?? []).map((propuesta, i) => ({
              propuesta,
              ajustes: ahora.ajustes[i] ?? {},
              // Una serie que se quedó a medias también se queda: ahí se termina sin repetir días.
              creada: Boolean(ahora.estados[i]?.creada) || Object.keys(series[i] ?? {}).length > 0,
              descartada: Boolean(ahora.estados[i]?.descartada),
              automatico: ahora.etapas[i]?.puesto,
            }))
          : [];
        const listo = reemplazarTarjetas(previas, r.propuestas, r.preguntas);
        const estadosNuevos: Record<number, Estado> = {};
        const sueltosNuevos: Record<number, number[]> = {};
        listo.origen.forEach((viejo, i) => {
          if (viejo === null) return;
          if (previas[viejo].creada || previas[viejo].descartada) estadosNuevos[i] = ahora.estados[viejo] ?? {};
          if (series[viejo]) seriesRef.current[i] = series[viejo];
          if (listo.ajustes[i]?.campos && ahora.evidenciaSueltos[viejo]) sueltosNuevos[i] = ahora.evidenciaSueltos[viejo];
        });
        setConversacion(sumarMensaje(previos, "persona", limpio));
        setRespuesta({ ...r, propuestas: listo.propuestas, preguntas: listo.preguntas });
        setAjustes(listo.ajustes);
        setEstados(estadosNuevos);
        setEvidenciaSueltos(sueltosNuevos);
        // Lo que se haya escrito mientras pensaba no se borra.
        setTexto((escrito) => (limpio.includes(escrito.trim()) ? "" : escrito));
      } catch (e) {
        // Lo escrito o dictado no se borra: basta volver a intentar.
        setTexto((escrito) => (limpio.includes(escrito.trim()) ? limpio : escrito));
        setError(
          `${formatApiError(e, "La IA no respondió.")} ${sigue ? "Tu respuesta sigue aquí." : "Tu instrucción sigue aquí."}`,
        );
      } finally {
        pensandoRef.current = false;
        setPensando(false);
      }
    },
    [token],
  );

  // Dictado: al callar ~2 s (o con un toque) se interpreta solo, una vez por dictado.
  const dictado = useDictadoVivo({
    alTerminar: (dicho) => {
      cronometro.arrancar();
      const completo = unirDictado(base.current, dicho).slice(0, 2000);
      setTexto(completo);
      void enviar(completo);
    },
  });
  // Ya hay respuesta: el aviso de un dictado anterior no se queda a media conversación.
  const { olvidarError } = dictado;
  useEffect(() => {
    if (respuesta) olvidarError();
  }, [respuesta, olvidarError]);
  const escuchando = dictado.estado === "escuchando";
  /** Mientras se crea algo no se rehacen las tarjetas, y mientras se rehacen no se crea nada. */
  const creando = creandoTodas || Object.values(estados).some((e) => e.creando);
  const ocupado = dictado.estado !== "inactivo" || pensando || creando;
  const textoVisible = dictado.estado !== "inactivo" ? unirDictado(base.current, dictado.texto) : texto;

  const tocarMicrofono = () => {
    if (escuchando) {
      dictado.detener();
      return;
    }
    // Una instrucción nueva después de preparar empieza en blanco; si había algo escrito, se suma. En el chat, lo dictado
    // contesta o corrige el mismo pedido.
    base.current = respuesta && !enChat ? "" : texto;
    if (respuesta && !enChat) setRespuesta(null);
    setError(null);
    dictado.iniciar();
  };

  // El micrófono de la barra superior abre el asistente ya escuchando (una sola vez; si el navegador no deja, lo dice el aviso).
  const dictadoPedido = useRef(false);
  useEffect(() => {
    if (!dictarAlAbrir || dictadoPedido.current || !dictado.soportado) return;
    dictadoPedido.current = true;
    base.current = "";
    dictado.iniciar();
  }, [dictarAlAbrir, dictado]);

  // En el cajón, con ratón y teclado se abre listo para escribir. Con el dedo no: abriría el teclado encima.
  useEffect(() => {
    if (enPanel && !dictarAlAbrir && window.matchMedia?.("(pointer: fine)")?.matches) cajaRef.current?.focus();
  }, [enPanel, dictarAlAbrir]);

  const ajustar = (i: number, cambio: Ajustes) => setAjustes((prev) => ({ ...prev, [i]: { ...prev[i], ...cambio } }));

  const propuestas = useMemo(() => respuesta?.propuestas ?? [], [respuesta]);
  const opciones = respuesta?.opciones;
  const todosLosClientes = useMemo<ClienteOpcion[]>(() => {
    const base = opciones?.clientes ?? [];
    const extra = [...clientesNuevos, ...clientesTraidos].filter((n, k, arr) => !base.some((c) => c.id === n.id) && arr.findIndex((x) => x.id === n.id) === k);
    return [...base, ...extra];
  }, [opciones, clientesNuevos, clientesTraidos]);

  // ¿El cliente que se va a dar de alta ya existe con otro nombre? Se revisa en cuanto se propone.
  const nombresPorRevisar = propuestas
    .map((p, i) => clientePendiente(p, ajustes[i] || {}))
    .filter((n): n is string => Boolean(n))
    .join("\n");
  useEffect(() => {
    if (!nombresPorRevisar) return;
    for (const nombre of nombresPorRevisar.split("\n")) {
      const clave = nombreComparable(nombre);
      if (revisados.current.has(clave)) continue;
      revisados.current.add(clave);
      buscarClientesParecidos(token, { nombre })
        .then((lista) => setParecidos((prev) => ({ ...prev, [clave]: lista })))
        .catch(() => undefined);
    }
  }, [nombresPorRevisar, token]);

  /** «+ Escribir otro cliente…»: lo escrito queda como cliente a dar de alta al confirmar. */
  const usarEscrito = (i: number) => {
    const nombre = escribiendo[i]?.trim();
    if (!nombre || esNombreDeRelleno(nombre)) return;
    agregarCliente(i, nombre);
    setEscribiendo((prev) => ({ ...prev, [i]: undefined }));
  };

  /** «Usar este» del aviso: ese cliente en la tarjeta, sin crear otro. */
  const usarParecido = async (i: number, parecido: ClienteParecido, actividad: { tipo: ActivityKind; tipoClave?: string }) => {
    setEstados((prev) => ({ ...prev, [i]: { creando: true } }));
    try {
      const usado = await altaRapidaCliente(token, parecido.nombre, { ...actividad, reutilizarId: parecido.id, tipos: parecido.tipos });
      setClientesTraidos((prev) => [...prev.filter((x) => x.id !== usado.id), { ...usado, sectores: parecido.tipos }]);
      ajustar(i, { clientId: usado.id, clienteNuevo: null, clienteNuevoConfirmado: false });
      setEstados((prev) => ({ ...prev, [i]: {} }));
    } catch (e) {
      setEstados((prev) => ({ ...prev, [i]: { error: formatApiError(e, "No se pudo usar ese cliente.") } }));
    }
  };

  /**
   * «+ Agregar cliente "Toks"»: queda elegido para darse de alta al confirmar (solo el nombre); las
   * demás tarjetas que dijeron el mismo nombre y no tienen cliente también lo toman.
   */
  const agregarCliente = (i: number, nombre: string) => {
    const clave = nombreComparable(nombre);
    setAjustes((prev) => {
      const sig = { ...prev };
      propuestas.forEach((p, j) => {
        const aj = prev[j] || {};
        const mismo = j === i || (!p.cliente && aj.clientId === undefined && nombreComparable(nombreParaAlta(p, aj, []) ?? "") === clave);
        if (!mismo) return;
        // El nombre ya es el cliente: no se repite como lugar.
        const lugarIgual = !p.sucursal && nombreComparable(lugarEfectivo(p, aj)) === clave;
        sig[j] = { ...aj, clientId: undefined, clienteNuevo: nombre, projectId: undefined, etapaId: undefined, ...(lugarIgual ? { lugar: "" } : {}) };
      });
      return sig;
    });
  };

  /** El alta del cliente al confirmar: si otra tarjeta ya lo dio de alta, se reutiliza. */
  const clienteParaCrear = async (nombre: string, opciones: { tipo: ActivityKind; tipoClave?: string; confirmarNuevo: boolean }): Promise<Referencia> => {
    const clave = nombreComparable(nombre);
    const ya = todosLosClientes.find((x) => nombreComparable(x.nombre) === clave) ?? altasHechas.current.get(clave);
    if (ya) return ya;
    const nuevo = await altaRapidaCliente(token, nombre, opciones);
    altasHechas.current.set(clave, nuevo);
    setClientesNuevos((prev) => [...prev.filter((x) => x.id !== nuevo.id), nuevo]);
    return nuevo;
  };

  /** Los tipos que recibe esa persona según la API; null = API anterior (toca la lista local). A uno mismo, también lo que puede crear. */
  const recibeDe = (id: number | undefined, email: string | null | undefined): ActivityKind[] | null => {
    const dichos = tiposQueRecibe(opciones, id);
    if (!dichos || !email || email.toLowerCase() !== creadorEmail?.toLowerCase()) return dichos;
    return [...new Set([...dichos, ...kindsForAssignment({ creatorEmail: creadorEmail, targetEmail: email, v2Role: v2, isSuperAdmin })])];
  };

  /** Todo lo que la tarjeta necesita para mostrarse y crearse con lo que se eligió. */
  const armar = (p: PropuestaActividad, i: number) => {
    const aj = ajustes[i] || {};
    const responsableId = aj.responsableId ?? p.responsable?.id;
    const destino = personas.find((x) => x.id === responsableId);
    // Sin la lista de personas no se sabe a quién va: no se aplican las reglas por persona.
    const destinoEmail = destino ? destino.email ?? null : undefined;
    // Sin hora dicha, empieza a la entrada de quien ejecuta (10:00 salvo que tenga otra).
    const entrada = destino?.horaEntrada ?? null;
    const tipo = tipoEfectivo(p, aj);
    const recibe = recibeDe(responsableId, destinoEmail);
    const clienteActual = clientePendiente(p, aj) ? null : aj.clientId !== undefined ? aj.clientId : clienteDePropuesta(p);
    const proyectosCliente = clienteActual ? (opciones?.proyectos || []).filter((x) => x.clientId === clienteActual) : [];
    // Lo propio se hace en persona: las reglas de despacho («¿la hace o la reparte?») son para cuando se la asigna otro.
    const esYo = !paraMi && respuesta?.yo?.id != null && responsableId === respuesta.yo.id;
    const correoReglas = esYo ? undefined : destinoEmail;
    const ctx = { destinoEmail: correoReglas, proyectos: opciones?.proyectos, sucursales: opciones?.sucursales, entrada };
    let payload = payloadFinal(p, aj, ctx);
    // Un servicio va con su cliente de Servicios, nunca con un proyecto (Adam, 24-12-2026): el alta lo rechaza.
    const llevaProyecto = vaEnProyecto(p, aj);
    if (llevaProyecto && aj.projectId === undefined && !payload.projectId && !proyectoNuevoEfectivo(p, aj) && proyectosCliente.length === 1) {
      payload = payloadFinal(p, { ...aj, projectId: proyectosCliente[0].id }, ctx);
    }
    if (esYo) payload.assignmentCharge = "ejecucion";
    const agenda = agendaFinal(p, aj, entrada);
    const pendiente = clientePendiente(p, aj);
    const proyectoNuevo = proyectoNuevoEfectivo(p, aj);
    const clienteDelProyecto = clienteDelProyectoNuevo(p, aj);
    if (p.tipoUnico) {
      delete payload.proyectoNuevo;
      delete payload.proyectoNuevoClienteFinalId;
    }
    const solicitud = solicitudDe(p, aj, respuesta?.altas);
    const avisosDeBloqueo = bloqueos(p, payload, { creadorEmail, destinoEmail, v2Role: v2, isSuperAdmin, agenda, clienteNuevo: pendiente, proyectoNuevo, clienteDelProyecto, recibe, cliente: todosLosClientes.find((x) => x.id === Number(payload.clientId)) ?? null });
    // Lo que se preguntó en el chat y no se ha contestado ni resuelto a mano en la tarjeta.
    const bloquean = enChat ? preguntasQueBloquean(respuesta?.preguntas ?? [], i, p, aj) : [];
    const motivos = [...avisosDeBloqueo];
    // Una actividad ambigua no se crea (Adam, 18-12-2026): primero se responde la pregunta o se reescribe el título.
    const duda = enChat ? null : dudaPendiente(p, aj);
    if (duda) motivos.unshift("Responde la pregunta de arriba o escribe un título que diga de qué es.");
    if (proyectoNuevo && !payload.projectId) {
      const clienteNombre = (opciones?.clientes || []).find((x) => x.id === Number(payload.clientId))?.nombre || p.cliente?.nombre || clienteDelProyecto?.nombre || pendiente || "";
      if (!nombreProyectoValido(proyectoNuevo, clienteNombre)) motivos.push("El nombre del proyecto debe describir qué se hace y dónde.");
      if (!solicitud && !(aj.proyectoResponsableId ?? payload.responsableId)) motivos.push("Elige responsable del proyecto.");
      if (!solicitud && (!(aj.proyectoInicio ?? agenda.dia) || !(aj.proyectoFin ?? agenda.hasta ?? agenda.dia))) motivos.push("Pon inicio y fin del proyecto.");
    }
    if (proyectosCliente.length && !payload.projectId && !proyectoNuevo && llevaProyecto && (aj.projectId !== null || !["CORRECTIVO", "PREVENTIVO", "GARANTIA", "SERVICIO"].includes(String(payload.ticketType)))) motivos.push("Elige de qué proyecto es esta actividad.");
    if (solicitud && !solicitud.a) motivos.push(`No puedes crear ${solicitud.clase === "cliente" ? "clientes" : "proyectos"}: elige uno que ya exista o pídeselo a tu superior.`);
    const parecidosCliente = pendiente && !aj.clienteNuevoConfirmado ? parecidos[nombreComparable(pendiente)] ?? [] : [];
    if (pendiente && esNombreDeRelleno(pendiente)) motivos.push(mensajeAlertaClienteRelleno(pendiente));
    if (parecidosCliente.length) motivos.push(`«${pendiente}» se parece a un cliente que ya existe: elige si es el mismo.`);
    const sistemaMal = aj.sistema !== undefined ? validarSistema(aj.sistema) : null;
    if (sistemaMal) motivos.push(`${sistemaMal}.`);
    return {
      aj,
      duda,
      bloquean,
      proyectosCliente,
      responsableNombre: destino?.nombre ?? (responsableId && responsableId === p.responsable?.id ? p.responsable?.nombre : undefined),
      payload,
      agenda,
      destinoEmail,
      correoReglas,
      motivos: motivosConPreguntas(motivos, bloquean),
      pendiente,
      solicitud,
      parecidosCliente,
      proyectoNuevo,
      clienteDelProyecto,
      campos: camposEfectivos(p, aj),
      ayudantes: ayudantesEfectivos(p, aj),
      herramientas: herramientasEfectivas(p, aj),
      cupo: cupoEfectivo(p, aj),
      complejidad: complejidadEfectiva(p, aj),
    };
  };

  const vigentes = preguntasVigentes(respuesta?.preguntas ?? [], propuestas, ajustes, (i) => Boolean(estados[i]?.creada || estados[i]?.descartada)).filter(
    (q) => q.obligatoria || !omitidas.includes(claveDePregunta(q)),
  );
  enPantalla.current = { respuesta, conversacion, ajustes, estados, etapas, evidenciaSueltos, creandoTodas, preguntas: vigentes };

  // Sin bloqueos: foco en Confirmar para confirmar con Enter al terminar de interpretar. Si falta algo, en las
  // preguntas: se contestan ahí y en el teléfono el teclado no las tapa.
  useEffect(() => {
    if (!respuesta || pensando) return;
    if (vigentes.length) {
      const t = window.setTimeout(() => preguntasRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    const idx = (respuesta.propuestas ?? []).findIndex((p, i) => {
      if (estados[i]?.descartada || estados[i]?.creada) return false;
      return armar(p, i).motivos.length === 0;
    });
    if (idx < 0) return;
    const t = window.setTimeout(() => confirmarRefs.current[idx]?.focus(), 0);
    return () => window.clearTimeout(t);
    // Solo al terminar de interpretar (listoEnMs); armar usa el estado actual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [respuesta, listoEnMs, pensando]);

  // La etapa del proyecto: la del día que se dijo. A una obra o proyecto sin fecha, el periodo de la etapa vigente, como
  // propone «Asignar»; lo que se dijo («mañana a las 9») o la fecha que ya calculó la API no se toca.
  const proyectosPorTarjeta = propuestas
    .map((p, i) => {
      if (etapas[i] || estados[i]?.creada) return null;
      const tipo = tipoEfectivo(p, ajustes[i] || {});
      const id = conProyecto(tipo) || tipo === "servicio" ? Number(armar(p, i).payload.projectId) : 0;
      return id ? `${i}:${id}` : null;
    })
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    if (!proyectosPorTarjeta) return;
    const gen = generacion.current;
    for (const par of proyectosPorTarjeta.split(",")) {
      const [i, id] = par.split(":").map(Number);
      etapaPedida.current[i] = id;
      setEtapas((prev) => ({ ...prev, [i]: { nombre: null } }));
      obtenerProgramacion(token, id)
        .then((prog) => {
          if (gen !== generacion.current || etapaPedida.current[i] !== id) return;
          const p = enPantalla.current.respuesta?.propuestas[i];
          if (!p) return;
          const aj = enPantalla.current.ajustes[i] ?? {};
          const dia = agendaFinal(p, aj).dia;
          const sinFecha = !Array.isArray(enPantalla.current.respuesta?.preguntas) && conProyecto(tipoEfectivo(p, aj)) && aj.dia === undefined && (!dia || p.agenda?.diaDicho === false);
          const periodo = sinFecha ? periodoPorOmision(prog.etapas, { inicio: prog.proyecto.inicio, fin: prog.proyecto.fin }, hoyISO()) : null;
          if (sinFecha && !periodo) return;
          const delDia = prog.etapas.find((e) => Boolean(dia) && e.inicio <= dia! && e.fin >= dia!);
          const hitoId = aj.etapaId !== undefined ? aj.etapaId : periodo ? periodo.hitoId : delDia?.hitoId ?? null;
          const puesto = {
            ...(aj.etapaId === undefined ? { etapaId: hitoId } : {}),
            ...(periodo ? { dia: periodo.inicio, hasta: periodo.fin } : {}),
          };
          setEtapas((prev) => ({
            ...prev,
            [i]: {
              nombre: prog.etapas.find((e) => e.hitoId === hitoId)?.nombre ?? "Todo el proyecto",
              inicio: prog.proyecto.inicio,
              fin: prog.proyecto.fin,
              opciones: [
                { hitoId: null, nombre: "Todo el proyecto" },
                ...prog.etapas.map((e) => ({ hitoId: e.hitoId, nombre: e.nombre })),
              ],
              puesto,
            },
          }));
          setAjustes((prev) => ({ ...prev, [i]: { ...prev[i], ...puesto } }));
        })
        .catch(() => undefined);
    }
  }, [proyectosPorTarjeta, token]);

  /**
   * «¿Curso de qué?» → la persona responde en la tarjeta y se vuelve a interpretar solo esa actividad: la nueva
   * propuesta ocupa su lugar (si salen varias, las demás van al final). Las otras tarjetas no se tocan.
   */
  const aclarar = async (i: number, p: PropuestaActividad) => {
    const respuestaDuda = (aclaraciones[i] ?? "").trim();
    if (respuestaDuda.length < 3 || aclarando !== null || !respuesta) return;
    setAclarando(i);
    try {
      const r = await interpretar(token, textoAclarado(p, respuestaDuda, paraMi));
      const nuevas = expandirPropuestasMultiDia(r.propuestas ?? []);
      if (!nuevas.length) {
        setEstados((prev) => ({ ...prev, [i]: { error: r.aclaracion ?? "Sigo sin entender la actividad: escribe qué hay que hacer, dónde o para quién." } }));
        return;
      }
      setRespuesta((prev) => {
        if (!prev) return prev;
        const lista = [...prev.propuestas];
        lista[i] = nuevas[0];
        return { ...prev, propuestas: [...lista, ...nuevas.slice(1)] };
      });
      setAjustes((prev) => ({ ...prev, [i]: {} }));
      setEstados((prev) => ({ ...prev, [i]: {} }));
      setAclaraciones((prev) => ({ ...prev, [i]: "" }));
    } catch (e) {
      setEstados((prev) => ({ ...prev, [i]: { error: formatApiError(e, "La IA no respondió. Vuelve a intentar.") } }));
    } finally {
      setAclarando(null);
    }
  };

  /** La autoasignación entra por el alta propia: ahí la API pone responsable y creador, y fija tiempo y entrega. */
  const crearUna = (payload: Record<string, unknown>) => (paraMi ? crearMiActividad(token, payload) : crearActividad(token, payload));

  /** Las partes de una serie de varios días, cada una con lo que se corrigió en la tarjeta. */
  const partesDe = (p: PropuestaActividad, aj: Ajustes, payload: Record<string, unknown>, campos: CampoPropuesto[]) =>
    expandirPropuestasMultiDia([
      {
        ...p,
        titulo: String(payload.titulo ?? p.titulo),
        indicaciones: (payload.indicaciones as string | null | undefined) ?? null,
        duracionMin: Number(payload.tiempoEstimadoMin) || p.duracionMin,
        agenda: agendaFinal(p, aj),
        camposEvidencia: campos,
        payload,
      },
    ]);

  /** «Solicitar a David»: no crea nada; manda la actividad completa a quien da de alta. */
  const solicitar = async (i: number, p: PropuestaActividad) => {
    const { aj, payload, correoReglas, campos, ayudantes, herramientas, cupo } = armar(p, i);
    setEstados((prev) => ({ ...prev, [i]: { creando: true } }));
    try {
      const base = payloadDeSolicitud(p, aj, { ...payload, ...(payload.responsableId ? {} : { responsableId: respuesta?.yo?.id }) });
      const partes = partesDe(p, aj, base, campos);
      const { mensaje } = await solicitarAlta(token, {
        actividades: partes.map((x) => x.payload),
        extras: partes.map((x) => ({
          equipo: paraMi ? [] : pasosEquipo(p, x.payload, correoReglas, { cupo, ayudantes }),
          campos: paraMi ? [] : (x.camposEvidencia ?? []).map((f) => ({ nombre: f.nombre, momentos: f.momentos, ...(f.notas ? { notas: f.notas.slice(0, 500) } : {}) })),
          herramientas: paraMi ? [] : herramientas.map((h) => ({ descripcion: h.descripcion.trim(), cantidad: h.cantidad })),
        })),
      });
      setEstados((prev) => ({ ...prev, [i]: { creada: { id: 0, solicitud: mensaje } } }));
      if (pendientes.length <= 1) cronometro.descartar();
      return true;
    } catch (e) {
      setEstados((prev) => ({ ...prev, [i]: { error: formatApiError(e, "No se pudo mandar la solicitud.") } }));
      return false;
    }
  };

  const crear = async (i: number, p: PropuestaActividad) => {
    const { aj, payload, correoReglas, motivos, solicitud, pendiente, proyectoNuevo, clienteDelProyecto, campos, ayudantes, herramientas, cupo } = armar(p, i);
    if (motivos.length || pensandoRef.current || estados[i]?.creando || estados[i]?.creada) return false;
    if (solicitud) return solicitar(i, p);
    setEstados((prev) => ({ ...prev, [i]: { creando: true } }));
    let creada: { id: number; anNumber?: string };
    let multiCreada = false;
    try {
      if (pendiente && !payload.clientId) {
        try {
          payload.clientId = (await clienteParaCrear(pendiente, { tipo: tipoEfectivo(p, aj), tipoClave: typeof payload.tipoClave === "string" ? payload.tipoClave : undefined, confirmarNuevo: Boolean(aj.clienteNuevoConfirmado) })).id;
        } catch (e) {
          setEstados((prev) => ({ ...prev, [i]: { error: `No se pudo dar de alta «${pendiente}»: ${formatApiError(e, "error de conexión")}. Elige otro cliente o vuelve a intentar.` } }));
          return false;
        }
      }
      // Proyecto que no existía («instalar 4 cámaras en IPADE»): se crea con el cliente de la tarjeta.
      if (proyectoNuevo && !payload.projectId) {
        try {
          const ag = agendaFinal(p, aj);
          const clave = `${payload.clientId ?? `final-${clienteDelProyecto?.id}`}|${nombreComparable(proyectoNuevo)}`;
          const hecho = proyectosHechos.current.get(clave);
          const proyecto = hecho ?? await quickCreateOperationalProject(token, { title: proyectoNuevo, ...(payload.clientId || !clienteDelProyecto ? { serviceClientId: Number(payload.clientId) } : { clienteFinalId: clienteDelProyecto.id }), responsableId: aj.proyectoResponsableId ?? Number(payload.responsableId), startDate: aj.proyectoInicio ?? ag.dia ?? undefined, endDate: aj.proyectoFin ?? ag.hasta ?? ag.dia ?? undefined });
          proyectosHechos.current.set(clave, { id: proyecto.id, clientId: proyecto.clientId });
          payload.projectId = proyecto.id;
          if (!payload.clientId) payload.clientId = proyecto.clientId;
          ajustar(i, { projectId: proyecto.id, ...(clienteDelProyecto ? { clientId: proyecto.clientId } : {}) });
        } catch (e) {
          setEstados((prev) => ({ ...prev, [i]: { error: `No se pudo crear el proyecto «${proyectoNuevo}»: ${formatApiError(e, "error de conexión")}. Elige uno existente o vuelve a intentar.` } }));
          return false;
        }
      }
      const agendaCrear = agendaFinal(p, aj);
      if (agendaCrear.dia && agendaCrear.hasta && agendaCrear.hasta > agendaCrear.dia) {
        // `payload` ya trae lo que la persona corrigió (tipo, cliente, responsable): cada día parte de él.
        const partes = partesDe(p, aj, payload, campos);
        let last: { id: number; anNumber?: string } = { id: 0 };
        const hechas = (seriesRef.current[i] ??= {});
        for (const [n, parte] of partes.entries()) {
          if (hechas[n]) {
            last = hechas[n];
            continue;
          }
          last = await crearUna(parte.payload);
          hechas[n] = last;
          const camposParte = parte.camposEvidencia ?? [];
          if (camposParte.length && !paraMi) {
            try {
              await definirCamposEvidencia(
                token,
                last.id,
                camposParte.map((c) => ({
                  ...campoVacio(c.nombre, c.momentos as Momento[]),
                  notas: (c.notas ?? "").slice(0, 500),
                })),
              );
            } catch {
              /* sigue con el resto de días */
            }
          }
        }
        creada = last;
        multiCreada = true;
      } else {
        creada = await crearUna(payload);
      }
    } catch (e) {
      setEstados((prev) => ({ ...prev, [i]: { error: formatApiError(e, "No se pudo crear.") } }));
      return false;
    }
    // Cliente comercial (Operativo › Clientes): el alta no lo recibe, se liga enseguida con «Ligar».
    let avisoComercial: string | undefined;
    if (p.clienteComercial && !payload.clientId && !payload.projectId) {
      try {
        await ligarActividad(token, creada.id, { destino: "COMERCIAL", clienteFinalId: p.clienteComercial.id });
      } catch (e) {
        avisoComercial = `La actividad se creó, pero no quedó a nombre de ${p.clienteComercial.nombre}: ${formatApiError(e, "error de conexión")}. Lígala desde la actividad.`;
      }
    }
    // Lo que hay que fotografiar por elemento (Cámara 1… antes, en progreso, después).
    let avisoCampos: string | undefined;
    if (campos.length && !multiCreada && !paraMi) {
      try {
        await definirCamposEvidencia(
          token,
          creada.id,
          campos.map((c) => ({
            ...campoVacio(c.nombre, c.momentos as Momento[]),
            notas: (c.notas ?? "").slice(0, 500),
          })),
        );
      } catch (e) {
        avisoCampos = `La actividad se creó, pero no se guardaron los campos de evidencia: ${formatApiError(e, "error de conexión")}. Agrégalos desde la actividad.`;
      }
    }
    let avisoHerramientas: string | undefined;
    if (herramientas.length && !paraMi) {
      try {
        await definirRequisitos(
          token,
          creada.id,
          herramientas.map((h) => ({
            descripcion: h.descripcion.trim(),
            cantidad: h.cantidad,
          })),
          [Number(payload.responsableId), ...ayudantes.map((a) => a.id)].filter((id) => id > 0),
          false,
        );
      } catch (e) {
        avisoHerramientas = `No se guardaron las herramientas: ${formatApiError(e, "error de conexión")}. Agrégalas desde la actividad.`;
      }
    }
    // Como «Asignar»: LEAD + ayudantes con el tiempo estimado (y cupo en despacho a Luis/Antonio).
    let avisoEquipo: string | undefined;
    // En la autoasignación no hay equipo que armar: el alta propia ya deja a la persona como responsable.
    const pasos = paraMi ? [] : pasosEquipo(p, payload, correoReglas, { cupo, ayudantes });
    for (const paso of pasos) {
      try {
        await sumarAlEquipo(token, creada.id, paso);
      } catch (e) {
        avisoEquipo = `No se guardó el equipo: ${formatApiError(e, "error de conexión")}. Ponlo desde la actividad.`;
        break;
      }
    }
    setEstados((prev) => ({
      ...prev,
      [i]: {
        creada: { id: creada.id, folio: creada.anNumber },
        avisoEquipo: [avisoEquipo, avisoComercial, avisoCampos, avisoHerramientas].filter(Boolean).join(" ") || undefined,
      },
    }));
    cronometro.terminar(creada.id, tipoEfectivo(p, aj));
    // Lo que sigue en la misma instrucción cuenta desde aquí; con la última, el reloj se queda parado.
    if (pendientes.length > 1) cronometro.arrancar();
    onCreada?.();
    return true;
  };

  const pendientes = propuestas.map((p, i) => ({ p, i })).filter(({ i }) => !estados[i]?.creada && !estados[i]?.descartada);
  const porCrear = pendientes.map(({ p, i }) => {
    const { motivos, bloquean, responsableNombre, payload, solicitud } = armar(p, i);
    const titulo = String(payload.titulo ?? p.titulo);
    return { p, i, titulo, motivos, bloquean, solicitud: Boolean(solicitud), autoriza: solicitud?.a?.nombre, persona: paraMi ? titulo : responsableNombre ?? p.textoResponsable };
  });
  const listas = porCrear.filter((x) => !x.motivos.length);
  // Lo que ya se pregunta arriba vale para todas: se dice una vez, no una por persona.
  const faltantes = [...new Set(porCrear.flatMap((x) => x.bloquean.map((q) => tituloDe(q).toLowerCase())))];
  const faltaArriba = faltantes.join(", ");
  const resumen = {
    texto: resumenDeCrear(porCrear).texto,
    faltan: resumenDeCrear(porCrear.map((x) => ({ ...x, motivos: x.motivos.filter((m) => !x.bloquean.some((q) => q.texto === m)) }))).faltan,
  };

  const crearTodas = async () => {
    if (creandoTodas) return;
    setCreandoTodas(true);
    // Una por una: si alguna falla, las demás siguen y la tarjeta dice por qué.
    for (const { p, i } of listas) await crear(i, p);
    cronometro.descartar();
    setCreandoTodas(false);
  };

  const limpiar = () => {
    cronometro.descartar();
    dictado.cancelar();
    setRespuesta(null);
    setConversacion([]);
    setOmitidas([]);
    setTexto("");
    setError(null);
    base.current = "";
    if (enChat) cajaRef.current?.focus();
  };

  /** Lo contestado en los módulos se manda junto, con lo que ya estuviera escrito en la caja. */
  const contestarModulos = (dicho: string, saltadas: string[]) => {
    cronometro.arrancar();
    if (saltadas.length) setOmitidas((prev) => [...new Set([...prev, ...saltadas])]);
    if (dicho) void enviar([texto.trim(), dicho].filter(Boolean).join("\n").slice(0, 2000));
  };

  const estadoLinea = escuchando
    ? "Te escucho… cuando termines de hablar lo preparo solo."
    : dictado.estado === "terminando" || pensando
      ? "Entendiendo…"
      : null;
  // En reposo la caja es una sola línea: lo demás aparece cuando ya hay algo que preparar.
  const enUso = Boolean(texto.trim() || respuesta || ocupado);

  // En el cajón, el botón que asigna va en el pie, siempre a la vista: las tarjetas pueden ocupar varias pantallas.
  const enBarra = barra !== null;
  const soloPiden = listas.length > 0 && listas.every((x) => x.solicitud);
  const autorizan = [...new Set(listas.map((x) => x.autoriza?.replace(/ \(.*\)$/, "")))];
  const botonTodas = (
    <Button
      variant="primary"
      className={`${c.tap} ${s.principal}`}
      disabled={!listas.length || creando || pensando}
      aria-busy={creandoTodas}
      aria-describedby={faltaArriba || resumen.faltan.length ? `${idBase}-por-crear` : undefined}
      onClick={() => void crearTodas()}
    >
      {creandoTodas
        ? "Enviando…"
        : soloPiden
          ? `${resumen.texto.replace("Asignar", "Solicitar")}${!faltaArriba && autorizan.length === 1 && autorizan[0] ? ` a ${autorizan[0]}` : ""}`
          : resumen.texto}
    </Button>
  );
  const una = porCrear[0];
  const botonUna = una ? (
    <Button
      ref={(el) => {
        confirmarRefs.current[una.i] = el;
      }}
      variant="primary"
      className={`${c.tap} ${s.principal}`}
      disabled={una.motivos.length > 0 || creando || pensando}
      aria-busy={creando}
      onClick={() => void crear(una.i, una.p)}
    >
      {una.solicitud
        ? creando ? "Enviando…" : faltaArriba ? "Solicitar" : `Solicitar a ${una.autoriza?.replace(/ \(.*\)$/, "") ?? "tu superior"}`
        : creando ? "Creando…" : "Asignar"}
    </Button>
  ) : null;

  return (
    <Envoltura enPanel={enPanel} paraMi={paraMi}>
      <div className={c.pila}>
        {enPanel ? null : (
          <div className={c.fila}>
            <AutoAwesomeOutlinedIcon className={s.icono} aria-hidden />
            <strong>{paraMi ? "Asignarme con IA" : "Asignar con IA"}</strong>
            <span className={c.tenue}>Nada se crea hasta que confirmes.</span>
          </div>
        )}
        {paraMi ? <p className={c.tenue}>Solo para ti: di qué vas a hacer, dónde y cuándo. Lo de otra persona lo asigna su encargado.</p> : null}

        {enPanel && !enUso && !propuestas.length ? (
          <div className={s.heroIa}>
            <Presencia talla={56} estado={escuchando ? "atento" : "reposo"} />
            <h3 className={s.heroTitulo}>{paraMi ? "¿Qué vas a hacer?" : "¿Qué hay que hacer?"}</h3>
            <p className={s.heroTexto}>
              {paraMi
                ? "Dilo como lo dirías en voz alta y Nexi arma cada actividad."
                : "Dilo como se lo dirías a tu equipo y Nexi arma cada actividad."}
            </p>
          </div>
        ) : null}

        {enChat && conversacion.length ? (
          <ol className={s.chat} aria-label="Lo que has pedido">
            {conversacion.map((m, n) => (
              <li key={n} className={s.mensaje} data-de={m.de}>
                <span className={s.mensajeDe}>{m.de === "ia" ? "Nexi" : "Tú"}</span>
                <span className={s.mensajeTexto}>{m.texto}</span>
              </li>
            ))}
          </ol>
        ) : null}

        {vigentes.length ? (
          <div id={`${idBase}-preguntas`}>
            <ModulosDePreguntas
              preguntas={vigentes}
              deQuien={(q) =>
                pendientes.length > q.indices.length ? [...new Set(q.indices.map((i) => ajustes[i]?.titulo ?? propuestas[i].titulo))].map((x) => `«${x}»`).join(", ") : null
              }
              ocupado={ocupado}
              tituloRef={preguntasRef}
              alMandar={contestarModulos}
            />
          </div>
        ) : null}

        <div className={s.entrada} data-chat={enChat ? "true" : undefined} data-escrito={texto.trim() && !escuchando ? "true" : undefined}>
          {dictado.soportado ? (
            <div className={s.micro} data-activo={escuchando ? "true" : undefined}>
              <span className={s.anillo} aria-hidden="true" />
              <button
                type="button"
                className={s.botonMicro}
                onClick={tocarMicrofono}
                disabled={!escuchando && ocupado}
                aria-pressed={escuchando}
                aria-label={escuchando ? "Terminar de dictar" : enChat ? "Dictar tu respuesta" : "Dictar la instrucción"}
                title={escuchando ? "Terminar de dictar" : enChat ? "Dictar tu respuesta" : "Dictar la instrucción"}
              >
                {escuchando ? <span className={s.cuadro} aria-hidden="true" /> : <MicNoneOutlinedIcon aria-hidden />}
              </button>
            </div>
          ) : null}

          <div className={s.campo}>
            <Textarea
              ref={cajaRef}
              rows={enChat ? 2 : 3}
              value={textoVisible}
              maxLength={2000}
              readOnly={dictado.estado !== "inactivo"}
              data-vivo={escuchando ? "true" : undefined}
              className={s.instruccion}
              placeholder={enChat ? "Contesta o corrige aquí" : paraMi ? "Qué vas a hacer, dónde y cuándo…" : "Quién, qué, dónde y cuándo…"}
              aria-label={enChat ? "Contesta o corrige aquí" : "Instrucción para la IA"}
              aria-describedby={vigentes.length ? `${idBase}-preguntas` : undefined}
              onChange={(e) => {
                cronometro.arrancar();
                setTexto(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !ocupado) void enviar(texto);
              }}
            />
            <div className={s.estado} aria-live="polite" data-vacio={estadoLinea ? undefined : "true"}>
              {escuchando ? <OndaVoz analizador={dictado.analizador} activo={escuchando} /> : null}
              {dictado.estado === "terminando" || pensando ? <span className={s.puntos} aria-hidden="true" /> : null}
              {estadoLinea ? <span className={escuchando ? s.oyendo : c.tenue}>{estadoLinea}</span> : null}
            </div>
          </div>
        </div>

        {error ? (
          <Alert
            tone="danger"
            role="alert"
            action={
              texto.trim() ? (
                <Button size="sm" variant="secondary" className={s.reintentar} disabled={ocupado} onClick={() => void enviar(texto)}>
                  Reintentar
                </Button>
              ) : undefined
            }
          >
            {error}
          </Alert>
        ) : null}

        {!enUso && !propuestas.length ? (
          <div className={s.ejemplos}>
            <p className={s.ejemplosTitulo}>
              <AutoAwesomeOutlinedIcon fontSize="inherit" aria-hidden /> Así se le habla
            </p>
            {(paraMi ? EJEMPLOS_PROPIOS : EJEMPLOS_EQUIPO).map((ej) => (
              <button
                key={ej.texto}
                type="button"
                className={s.ejemplo}
                onClick={() => {
                  cronometro.arrancar();
                  setTexto(ej.texto);
                }}
              >
                <span className={s.ejemploIcono} data-tinte={ej.icono} aria-hidden="true">
                  <IconoColor clave={ej.icono} size={22} />
                </span>
                <span className={s.ejemploCuerpo}>
                  <span className={s.ejemploTexto}>{ej.texto}</span>
                  <span className={s.ejemploEtiquetas}>
                    {ej.etiquetas.map((e) => (
                      <span key={e}>{e}</span>
                    ))}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {enUso ? (
        <div className={c.fila}>
          {/* Ya en la conversación, sin nada escrito no hay qué enviar; tras un error, «Reintentar». */}
          {(enChat && !texto.trim() && !pensando) || (error && texto.trim()) ? null : (
            <Button
              variant={!dictado.soportado || (texto.trim() && !vigentes.length) ? "primary" : "secondary"}
              className={`${c.tap} ${s.principal}`}
              onClick={() => void enviar(texto)}
              disabled={!texto.trim() || ocupado}
              aria-busy={pensando}
              kbd={texto.trim() && !ocupado ? "Ctrl+Enter" : undefined}
            >
              {enChat ? "Enviar" : "Preparar actividades"}
            </Button>
          )}
          {!dictado.soportado ? (
            <DictadoBoton
              disabled={pensando || creando}
              onTexto={(frase) => {
                // Respaldo (sin reconocimiento en el navegador): al volver el texto se prepara solo.
                const completo = unirDictado(texto, frase).slice(0, 2000);
                setTexto(completo);
                void enviar(completo);
              }}
            />
          ) : null}
          {respuesta || texto ? (
            <Button variant={enChat || error ? "secondary" : "ghost"} className={c.tap} onClick={limpiar} disabled={pensando || creando}>
              {enChat ? "Empezar otro pedido" : "Limpiar"}
            </Button>
          ) : null}
        </div>
        ) : null}
        {enUso && !enChat && !pensando && !error ? (
          <p className={s.privacidad}>
            {dictado.soportado
              ? "El dictado usa el reconocimiento de voz de tu navegador."
              : "Si dictas, la voz se pasa a texto en el servidor de NEXARA."}
          </p>
        ) : null}

        {dictado.error ? (
          <Alert tone="warning" role="alert">
            {dictado.error}
          </Alert>
        ) : null}
        {respuesta?.aclaracion ? (
          <Alert tone="info" role="status">
            {respuesta.aclaracion}
          </Alert>
        ) : null}

        {/* Mientras se arma, la forma de la tarjeta que viene: ya se dice «Entendiendo…» arriba. */}
        {pensando && !propuestas.length ? (
          <div className={`${s.propuesta} ${s.espera}`} aria-hidden="true">
            <Skeleton width="60%" height={16} />
            {[72, 48, 56, 64].map((ancho) => (
              <div key={ancho} className={s.porVenir}>
                <Skeleton width={72} />
                <Skeleton width={`${ancho}%`} />
              </div>
            ))}
          </div>
        ) : null}

        {propuestas.length ? (
          <h3 className={s.esto}>
            Esto entendí{propuestas.length > 1 ? ` · ${propuestas.length} actividades` : ""}
            {listoEnMs != null ? <span className={c.tenue}> · listo en {(listoEnMs / 1000).toFixed(1)} s</span> : null}
          </h3>
        ) : null}

        {propuestas.map((p, i) => {
          const est = estados[i] || {};
          if (est.descartada) return null;
          const { aj, duda, bloquean, proyectosCliente, payload, agenda, destinoEmail, correoReglas, motivos, solicitud, pendiente, parecidosCliente, proyectoNuevo, clienteDelProyecto, campos, ayudantes, herramientas, cupo, complejidad } = armar(p, i);
          const tipo = tipoEfectivo(p, aj);
          const subtipo = subtipoEfectivo(p, aj);
          const regla = reglaEncargo(tipo, correoReglas, encargoElegido(p, aj));
          const titulo = String(payload.titulo ?? p.titulo);
          const indicaciones = typeof payload.indicaciones === "string" ? payload.indicaciones : "";
          const lugar = lugarEfectivo(p, aj);
          const sucursalesLista = (opciones?.sucursales ?? []).filter((x) => !payload.clientId || x.clientId === Number(payload.clientId));
          const duracion = Number(payload.tiempoEstimadoMin) || 0;
          const tiempoCambiado = p.duracionOrigen === "estimada" && p.duracionMin != null && duracion > 0 && duracion !== Number(p.duracionMin);
          const verCupo = forcesDespachoOnly(correoReglas, tipo);
          const opcionesDuracion = duracion && !DURACIONES_MIN.includes(duracion) ? [...DURACIONES_MIN, duracion].sort((a, b) => a - b) : DURACIONES_MIN;
          const responsableId = aj.responsableId ?? p.responsable?.id;
          const sugeridas = p.responsableCandidatos;
          const resto = personasOrdenadas.filter((x) => !sugeridas.some((o) => o.id === x.id));
          const responsableFuera = p.responsable && !personas.some((x) => x.id === p.responsable!.id) && !sugeridas.some((o) => o.id === p.responsable!.id) ? [p.responsable] : [];
          const otraPersona = p.responsableOrigen === "probable" ? sugeridas.find((o) => o.id !== p.responsable?.id) : undefined;
          const permitidos =
            recibeDe(responsableId, destinoEmail) ?? kindsForAssignment({ creatorEmail: creadorEmail, targetEmail: destinoEmail ?? undefined, v2Role: v2, isSuperAdmin });
          const tiposVisibles: ActivityKind[] = TIPOS.filter((t) => permitidos.includes(t) || t === tipo);
          const clienteId = payload.clientId ? Number(payload.clientId) : null;
          const clientesSugeridos = p.cliente ? [p.cliente] : p.clienteCandidatos;
          // Solo los clientes de la sección de la actividad (Adam, 22-12-2026); un proyecto nuevo se le abre a cualquiera y
          // una tarea o una administrativa quedan en la sección del cliente que se elija.
          const tipoClave = typeof payload.tipoClave === "string" ? payload.tipoClave : undefined;
          const seccion = seccionDeActividad(tipo, tipoClave);
          const unico = p.tipoUnico;
          const llevaProyecto = vaEnProyecto(p, aj);
          const tiposArea = unico ? tiposDelArea(catalogo, unico.area, permitidos, aj.tipoElegido?.clave ?? unico.clave) : null;
          // Operativo es interno: si es de un cliente, se dice arriba y cambia de área completa.
          const interna = unico?.area === "operativo" && !payload.clientId && !pendiente;
          const pideCliente = respuesta?.altas?.cliente === false;
          const pideProyecto = respuesta?.altas?.proyecto === false;
          const otrosClientes = todosLosClientes.filter(
            (x) => !clientesSugeridos.some((o) => o.id === x.id) && (x.id === clienteId || Boolean(proyectoNuevo) || clienteDeSeccion(x.sectores, unico ? seccion : seccionDeActividad(tipo))),
          );
          const altaNombre = clienteId || pendiente || clienteDelProyecto ? null : nombreParaAlta(p, aj, todosLosClientes);
          const clienteNuevo = clienteId ? clientesNuevos.find((x) => x.id === clienteId) : undefined;
          const proyectoId = Number(payload.projectId) || null;
          // La misma opción del catálogo (trae el cliente) en lugar de la referencia suelta de la propuesta.
          const delCatalogo = (x: { id: number; nombre: string }) => opciones?.proyectos?.find((y) => y.id === x.id) ?? x;
          const proyectosLista = [
            ...(p.proyecto ? [delCatalogo(p.proyecto)] : []),
            ...p.proyectoCandidatos.map(delCatalogo),
            ...(opciones?.proyectos ?? []),
          ].filter((x, k, arr) => arr.findIndex((y) => y.id === x.id) === k);
          const etapa = etapas[i]?.nombre;
          const corrResponsable = correccionDe(p, "responsable");
          const corrCliente = correccionDe(p, "cliente");
          const corrLugar = correccionDe(p, "lugar") ?? correccionDe(p, "sucursal");

          const abierto = (campo: string) => Boolean(abiertos[`${i}:${campo}`]);
          const alternar = (campo: string) => setAbiertos((prev) => ({ ...prev, [`${i}:${campo}`]: !prev[`${i}:${campo}`] }));
          const sinPersona = !responsableId;
          const pregunta = (clave: PreguntaAsistente["clave"]) => bloquean.some((q) => q.clave === clave);
          const sinClienteDeServicio = !clienteId && !pendiente && !clienteDelProyecto && (tipo === "servicio" || Boolean(proyectoNuevo) || pregunta("cliente"));
          const faltaProyecto =
            pregunta("proyecto") || (llevaProyecto && !proyectoId && !proyectoNuevo) || motivos.includes("Elige de qué proyecto es esta actividad.");
          const verProyecto = llevaProyecto || Boolean(proyectoId) || (!unico && proyectosCliente.length > 0);
          const sinLugar = pregunta("lugar");
          const sistema = sistemaEfectivo(p, aj);
          const traslado = trasladoEfectivo(p, aj);
          const sectores = clienteId ? todosLosClientes.find((x) => x.id === clienteId)?.sectores ?? [] : [];
          const tipoDeCliente = sectores.map((x) => TIPO_DE_CLIENTE[x]).filter(Boolean).join(" y ");
          const olvidarEtapa = () =>
            setEtapas((prev) => {
              const copia = { ...prev };
              delete copia[i];
              return copia;
            });
          const sinTiempo = !duracion;
          const agendaMal = !compromisoValido(agenda) || Boolean(agenda.dia && agenda.hasta && agenda.hasta < agenda.dia) || ((tipo === "servicio" || tipo === "obra") && !agenda.dia);
          const nombrePersona = personas.find((x) => x.id === responsableId)?.nombre ?? (responsableId === p.responsable?.id ? p.responsable?.nombre : undefined);
          const nombreCliente = pendiente ?? (clienteId ? todosLosClientes.find((x) => x.id === clienteId)?.nombre ?? p.cliente?.nombre : clienteDelProyecto?.nombre);
          // El nombre que no dice qué se hace no pasa: el renglón se abre solo y ofrece uno.
          const nombreFlojo = Boolean(proyectoNuevo) && !proyectoId && !nombreProyectoValido(proyectoNuevo ?? "", nombreCliente ?? "");
          const proyectoVisto = proyectosLista.find((x) => x.id === proyectoId);
          const nombreProyecto = proyectoVisto ? etiquetaProyecto(proyectoVisto) : undefined;
          // Dónde vive al crearla, con lo que hay elegido ahora en la tarjeta (no lo que propuso la IA).
          // En una de las cuatro áreas de Nexara (Adam, 18-12-2026): Operativo, Proyectos, Servicios o Comercial.
          const quedaEn = nombreProyecto
            ? `Proyectos · «${nombreProyecto}»`
            : proyectoNuevo
              ? `Proyectos · «${proyectoNuevo}» (${solicitud ? "por autorizar" : "proyecto nuevo"})`
              : nombreCliente
                ? `${areaPorCliente(pendiente ? seccionDeAlta(tipo, tipoClave) : seccion, sectores)} · «${nombreCliente}»${pendiente ? (solicitud ? " (por autorizar)" : " (se da de alta al confirmar)") : ""}`
                : p.clienteComercial
                  ? `Comercial · «${p.clienteComercial.nombre}»`
                  : "Operativo";
          // Lo que ya se dice en su renglón, o se pregunta arriba, no se repite abajo.
          const preguntaCantidad = vigentes.some((q) => q.clave === "cantidad" && q.indices.includes(i));
          const notasPie = p.avisos.filter((a) => a !== p.notaResponsable && a !== p.notaCliente && !a.startsWith("Falta claridad:") && !(verProyecto && a.startsWith("Queda en Proyectos: «")) && !(preguntaCantidad && a.startsWith("Falta decir cuánt")));

          const masDetalles = [
            sistema || null,
            `Prioridad ${String(payload.prioridad ?? "Media").toLowerCase()}`,
            complejidad ? COMPLEJIDAD_UI[complejidad].label : null,
            ayudantes.length ? `con ${ayudantes.map((a) => a.nombre.split(" ")[0]).join(", ")}` : null,
            herramientas.length ? `${herramientas.length} ${herramientas.length === 1 ? "herramienta" : "herramientas"}` : null,
          ].filter(Boolean).join(" · ");
          // Sin lugar propuesto ni pedido, el renglón va en «Más detalles»: la tarjeta enseña lo que sí hay. El sitio se
          // decide con lo que propuso la IA, no con lo que se teclea, para que el campo no se mueva al escribir.
          const lugarArriba = Boolean(lugarEfectivo(p, {})) || (respuesta?.preguntas ?? []).some((q) => q.clave === "lugar" && q.indices.includes(i));
          const renglonLugar = (
                <Renglon
                  etiqueta="Sucursal o lugar"
                  valor={lugarConNumero(lugar, payload) || <span className={s.vacio}>{sinLugar ? "Elige a dónde van" : "Sin lugar"}</span>}
                  nota={!lugarCambiado(p, aj) && corrLugar ? textoCorreccion(corrLugar) : undefined}
                  abierto={abierto("lugar") || sinLugar}
                  obligado={sinLugar}
                  onAlternar={() => alternar("lugar")}
                >
                  <Input
                    aria-label="Sucursal o lugar"
                    value={lugar}
                    maxLength={160}
                    list={sucursalesLista.length ? `asistente-lugares-${i}` : undefined}
                    placeholder="Sucursal, planta o dirección"
                    onChange={(e) => {
                      // Al escribir la primera letra ya no falta: el renglón se queda abierto para terminar.
                      setAbiertos((prev) => ({ ...prev, [`${i}:lugar`]: true }));
                      ajustar(i, { lugar: e.target.value });
                    }}
                  />
                  {sucursalesLista.length ? (
                    <datalist id={`asistente-lugares-${i}`}>
                      {sucursalesLista.map((x) => (
                        <option key={x.id} value={x.nombre} label={x.branchNumber ? `${x.nombre} · ${x.branchNumber}` : undefined} />
                      ))}
                    </datalist>
                  ) : null}
                </Renglon>
          );
          // Las preguntas ya se leen completas arriba: aquí solo se dice cuáles faltan.
          const deArriba = new Set(bloquean.map((q) => q.texto));
          const motivosDeTarjeta = [
            ...(bloquean.length ? [`Falta contestar arriba: ${[...new Set(bloquean.map((q) => tituloDe(q).toLowerCase()))].join(", ")}.`] : []),
            ...motivos.filter((m) => !deArriba.has(m)),
          ];

          if (est.creada?.solicitud) {
            return (
              <div key={i} className={s.propuesta}>
                <div className={s.encabezado}>
                  <ActivityKindIcon kind={tipo} />
                  <strong className={s.titulo}>{titulo}</strong>
                  <Badge tone="warning" size="sm">
                    Por autorizar
                  </Badge>
                </div>
                <p className={c.ok}>{est.creada.solicitud}</p>
              </div>
            );
          }
          if (est.creada) {
            return (
              <div key={i} className={s.propuesta}>
                <div className={s.encabezado}>
                  <ActivityKindIcon kind={tipo} />
                  <strong className={s.titulo}>{titulo}</strong>
                  <Badge tone="brand" size="sm">
                    {p.tipoNombre ? tipoVisto(p, aj) : ETIQUETA_TIPO[tipo]}
                  </Badge>
                </div>
                {indicaciones ? <p className={s.indicaciones}>{indicaciones}</p> : null}
                {est.avisoEquipo ? (
                  <Alert tone="warning" role="status">
                    {est.avisoEquipo}
                  </Alert>
                ) : null}
                <div className={c.fila}>
                  <span className={c.ok}>Creada{est.creada.folio ? ` · ${est.creada.folio}` : ""}. {paraMi || !nombrePersona ? "Ya se le avisó." : `Ya se le avisó a ${nombrePersona}.`}</span>
                  <ButtonLink href={`/erp/actividades/${est.creada.id}`} size="sm" iconEnd={<ArrowForwardIcon />}>
                    Abrir
                  </ButtonLink>
                </div>
                {tipo === "comercial" || tipo === "administrativa" ? null : <PreguntaProyecto activityId={est.creada.id} />}
              </div>
            );
          }

          const descartar = (
            <Button variant="ghost" size="sm" className={s.descartar} onClick={() => setEstados((prev) => ({ ...prev, [i]: { descartada: true } }))}>
              Descartar
            </Button>
          );
          return (
            <div key={i} className={s.propuesta}>
              {/* Con varias tarjetas del mismo trabajo, lo primero que se lee es de quién es cada una. */}
              {propuestas.length > 1 ? (
                <div className={s.deQuien}>
                  <span>
                    {i + 1} de {propuestas.length}
                    {!paraMi && nombrePersona ? <strong> · {nombrePersona}</strong> : null}
                  </span>
                  {descartar}
                </div>
              ) : null}
              <div className={s.encabezado}>
                <ActivityKindIcon kind={tipo} />
                {abierto("titulo") || !titulo.trim() ? (
                  <Input
                    aria-label="Título"
                    className={s.tituloCampo}
                    value={aj.titulo ?? titulo}
                    maxLength={200}
                    invalid={aj.titulo !== undefined && !aj.titulo.trim()}
                    onChange={(e) => ajustar(i, { titulo: e.target.value })}
                  />
                ) : (
                  <strong className={s.titulo}>{titulo}</strong>
                )}
                <button
                  type="button"
                  className={s.lapiz}
                  aria-label={abierto("titulo") ? "Listo con Título" : "Editar Título"}
                  title={abierto("titulo") ? "Listo" : "Editar"}
                  onClick={() => alternar("titulo")}
                >
                  {abierto("titulo") ? <CheckIcon aria-hidden /> : <EditOutlinedIcon aria-hidden />}
                </button>
                {propuestas.length > 1 ? null : descartar}
              </div>

              {duda ? (
                <Alert tone="warning" role="status">
                  <strong>Antes de crearla: {duda}</strong>
                  <div className={c.fila}>
                    <Input
                      aria-label="Tu respuesta"
                      value={aclaraciones[i] ?? ""}
                      maxLength={400}
                      placeholder="Escribe aquí lo que falta"
                      disabled={aclarando === i}
                      onChange={(e) => setAclaraciones((prev) => ({ ...prev, [i]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void aclarar(i, p);
                        }
                      }}
                    />
                    <Button size="sm" disabled={(aclaraciones[i] ?? "").trim().length < 3 || aclarando !== null} onClick={() => void aclarar(i, p)}>
                      {aclarando === i ? "Entendiendo…" : "Responder"}
                    </Button>
                  </div>
                </Alert>
              ) : (
                <p className={c.pista}>Queda en: {quedaEn}</p>
              )}

              <div className={s.renglones}>
                <Renglon etiqueta="Tipo" valor={tipoVisto(p, aj)} abierto={abierto("tipo")} onAlternar={() => alternar("tipo")}>
                  <div className={s.ajustes}>
                    {unico && tiposArea ? (
                      <Field label={`Tipo de ${unico.areaNombre}`} required hint={`Si no es de ${unico.areaNombre}, escríbelo arriba y se acomoda.`}>
                        <Select
                          value={aj.tipoElegido?.clave ?? unico.clave}
                          onChange={(e) => {
                            const elegido = catalogo?.tipos.find((t) => t.clave === e.target.value);
                            if (elegido) ajustar(i, { tipoElegido: elegido.clave === unico.clave && p.tipoClave ? undefined : elegido });
                          }}
                        >
                          {tiposArea.sueltos.length || tiposArea.grupos.length ? null : <option value={unico.clave}>{unico.nombre}</option>}
                          {tiposArea.sueltos.map((t) => (
                            <option key={t.clave} value={t.clave}>
                              {t.nombre}
                            </option>
                          ))}
                          {tiposArea.grupos.map((g) => (
                            <optgroup key={g.clave} label={g.nombre}>
                              {g.tipos.map((t) => (
                                <option key={t.clave} value={t.clave}>
                                  {t.nombre}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </Select>
                      </Field>
                    ) : (
                    <>
                    <Field label="Tipo" required>
                      <Select value={tipo} onChange={(e) => ajustar(i, { tipo: e.target.value as ActivityKind, subtipo: undefined })}>
                        {tiposVisibles.map((t) => (
                          <option key={t} value={t}>
                            {ETIQUETA_TIPO[t]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    {tipo === "tarea" || tipo === "servicio" ? (
                      <Field label={tipo === "tarea" ? "Tipo de tarea" : "Tipo de servicio"} required>
                        <Select
                          value={
                            tipo === "tarea" && (subtipo === TAREA_OTRO_CHIP || esOtroLibre(subtipo))
                              ? TAREA_OTRO_CHIP
                              : (subtipo ?? "")
                          }
                          onChange={(e) =>
                            ajustar(i, {
                              subtipo: e.target.value,
                              ...(e.target.value === TAREA_OTRO_CHIP ? {} : { otroNombre: undefined }),
                            })
                          }
                        >
                          {tipo === "tarea"
                            ? SUBTIPOS_TAREA_UI.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))
                            : TIPOS_SERVICIO.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.label}
                                </option>
                              ))}
                        </Select>
                      </Field>
                    ) : null}
                    {tipo === "tarea" && (subtipo === TAREA_OTRO_CHIP || esOtroLibre(subtipo)) ? (
                      <Field
                        label="¿Qué tarea es?"
                        required
                        error={
                          (() => {
                            const nombre = (aj.otroNombre ?? nombreOtroLibre(subtipo)).trim();
                            const existe = subtipoExistentePorNombre(nombre);
                            if (existe) return `Ya existe "${existe.label}": elígela de la lista`;
                            if (nombre && nombre.length < 3) return "Escribe al menos 3 caracteres";
                            return undefined;
                          })()
                        }
                      >
                        <Input
                          aria-label="¿Qué tarea es?"
                          maxLength={TAREA_OTRO_NOMBRE_MAX}
                          placeholder="Ej. Pintar rack"
                          value={aj.otroNombre ?? nombreOtroLibre(subtipo)}
                          onChange={(e) => ajustar(i, { subtipo: TAREA_OTRO_CHIP, otroNombre: e.target.value })}
                        />
                      </Field>
                    ) : null}
                    {tipo === "tarea" && (subtipo === TAREA_OTRO_CHIP || esOtroLibre(subtipo))
                      ? (() => {
                          const nombre = (aj.otroNombre ?? nombreOtroLibre(subtipo)).trim();
                          const existe = subtipoExistentePorNombre(nombre);
                          if (!existe) return null;
                          return (
                            <div role="status">
                              Ya existe &quot;{existe.label}&quot;: elígela de la lista.{" "}
                              <Button
                                size="sm"
                                variant="tertiary"
                                onClick={() => ajustar(i, { subtipo: existe.label, otroNombre: undefined })}
                              >
                                Usar {existe.label}
                              </Button>
                            </div>
                          );
                        })()
                      : null}
                    </>
                    )}
                  </div>
                </Renglon>

                {paraMi ? (
                  <Renglon etiqueta="Responsable" valor={nombrePersona ?? "Tú"} nota="Para ti" />
                ) : (
                <Renglon
                  etiqueta="Responsable"
                  valor={nombrePersona ?? <span className={s.vacio}>Elige a quién</span>}
                  nota={
                    aj.responsableId !== undefined
                      ? undefined
                      : corrResponsable
                        ? textoCorreccion(corrResponsable)
                        : otraPersona
                          ? `También puede ser ${otraPersona.nombre}`
                          : p.responsableOrigen === "sugerido"
                            ? "No lo dijiste"
                            : !p.responsable && p.textoResponsable
                              ? `Dijiste «${p.textoResponsable}»`
                              : undefined
                  }
                  supuesto={aj.responsableId === undefined && (p.responsableOrigen === "probable" || p.responsableOrigen === "sugerido")}
                  explicacion={p.notaResponsable ?? undefined}
                  abierto={abierto("responsable") || sinPersona}
                  obligado={sinPersona}
                  onAlternar={() => alternar("responsable")}
                >
                  <Select
                    aria-label="Responsable"
                    value={responsableId ? String(responsableId) : ""}
                    onChange={(e) => {
                      const id = Number(e.target.value) || undefined;
                      const nueva = personas.find((x) => x.id === id);
                      // Lo que esa persona no recibe no se podría confirmar: pasa a la tarea equivalente.
                      const recibe = nueva ? recibeDe(nueva.id, nueva.email) ?? kindsForAssignment({ creatorEmail: creadorEmail, targetEmail: nueva.email ?? undefined, v2Role: v2, isSuperAdmin }) : null;
                      ajustar(i, { responsableId: id, ...(recibe && !recibe.includes(tipo) ? tareaEquivalente(tipo, subtipo) : {}) });
                    }}
                  >
                    <option value="">Elige a quién</option>
                    {sugeridas.length ? (
                      <optgroup label={p.responsableOrigen === "sugerido" ? "Las más probables" : "Coinciden con lo que dijiste"}>
                        {sugeridas.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.nombre}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    <optgroup label={sugeridas.length ? "Todas las personas" : "Personas"}>
                      {[...responsableFuera, ...resto].map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.nombre}
                        </option>
                      ))}
                    </optgroup>
                  </Select>
                </Renglon>
                )}

                {paraMi ? null : regla.ofrecer ? (
                  <Renglon
                    etiqueta="Encargo"
                    valor={regla.valor === "despacho" ? "La reparte a su equipo" : regla.valor === "ejecucion" ? "La hace en persona" : <span className={s.vacio}>Elige</span>}
                    abierto={abierto("encargo") || !regla.valor}
                    obligado={!regla.valor}
                    onAlternar={() => alternar("encargo")}
                  >
                    <Select aria-label="Encargo" value={regla.valor ?? ""} onChange={(e) => ajustar(i, { encargo: (e.target.value || null) as Encargo | null })}>
                      <option value="">Elige</option>
                      <option value="ejecucion">La hace en persona</option>
                      <option value="despacho">La reparte a su equipo</option>
                    </Select>
                  </Renglon>
                ) : regla.fijo ? (
                  <Renglon etiqueta="Encargo" valor={regla.valor === "despacho" ? "La reparte a su equipo" : "La hace en persona"} />
                ) : null}

                {etapas[i] && ((agenda.dia && etapas[i].inicio && agenda.dia < etapas[i].inicio!) || ((agenda.hasta || agenda.dia) && etapas[i].fin && (agenda.hasta || agenda.dia)! > etapas[i].fin!)) ? <Alert tone="warning">La actividad queda fuera de las fechas planeadas del proyecto. Puedes continuar.</Alert> : null}
                {interna ? (
                  <Renglon etiqueta="Cliente" valor="Interna de la oficina" nota="Si es de un cliente, escríbelo arriba." />
                ) : (
                <Renglon
                  etiqueta="Cliente"
                  valor={
                    nombreCliente ? (
                      <>
                        {nombreCliente}
                        {tipoDeCliente ? <span className={s.detalle}> · {tipoDeCliente}</span> : null}
                      </>
                    ) : (
                      <span className={s.vacio}>{pregunta("cliente") ? "Contéstalo arriba" : sinClienteDeServicio ? "Elige el cliente" : "Sin cliente"}</span>
                    )
                  }
                  nota={
                    nombreCliente && pregunta("cliente")
                      ? "Por confirmar arriba"
                      : pendiente
                        ? pideCliente ? "Nuevo: por autorizar" : "Nuevo: alta al confirmar"
                        : clienteNuevo
                          ? "Cliente nuevo: completa su ficha en Clientes."
                          : aj.clientId === undefined && corrCliente
                            ? textoCorreccion(corrCliente)
                            : !p.cliente && !clienteDelProyecto && p.textoCliente && !lugar
                              ? `«${p.textoCliente}» no está registrado`
                              : undefined
                  }
                  supuesto={Boolean(pendiente) || (Boolean(nombreCliente) && pregunta("cliente"))}
                  explicacion={p.notaCliente ?? undefined}
                  abierto={abierto("cliente") || sinClienteDeServicio || parecidosCliente.length > 0}
                  obligado={sinClienteDeServicio || parecidosCliente.length > 0}
                  onAlternar={() => alternar("cliente")}
                >
                  <div className={s.ajustes}>
                    <Field label="Cliente" required={tipo === "servicio"}>
                      <Select
                        value={pendiente ? ALTA_CLIENTE : clienteId ? String(clienteId) : ""}
                        onChange={(e) => {
                          if (e.target.value === ALTA_CLIENTE) {
                            if (altaNombre) agregarCliente(i, altaNombre);
                            return;
                          }
                          if (e.target.value === OTRO_CLIENTE) {
                            setEscribiendo((prev) => ({ ...prev, [i]: "" }));
                            return;
                          }
                          const nuevo = Number(e.target.value) || null;
                          // Otro cliente: el proyecto y la sucursal de la IA ya no aplican (el lugar escrito se queda).
                          olvidarEtapa();
                          ajustar(i, { clientId: nuevo, clienteNuevo: null, projectId: undefined, proyectoNuevo: undefined, etapaId: undefined, ...(p.sucursal && aj.lugar === undefined && nuevo !== (p.cliente?.id ?? null) ? { lugar: "" } : {}) });
                        }}
                      >
                        <option value="">{clienteDelProyecto ? clienteDelProyecto.nombre : tipo === "servicio" ? "Elige el cliente" : "Sin cliente"}</option>
                        {pendiente ? <option value={ALTA_CLIENTE}>{`${pendiente} (cliente nuevo)`}</option> : null}
                        {altaNombre ? <option value={ALTA_CLIENTE}>{`+ ${pideCliente ? "Solicitar" : "Agregar"} cliente «${altaNombre}»`}</option> : null}
                        <option value={OTRO_CLIENTE}>{pideCliente ? "+ Solicitar un cliente nuevo…" : "+ Escribir otro cliente…"}</option>
                        {clientesSugeridos.length ? (
                          <optgroup label={p.cliente ? "El que dijiste" : "Coinciden con lo que dijiste"}>
                            {clientesSugeridos.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.nombre}
                              </option>
                            ))}
                          </optgroup>
                        ) : null}
                        {otrosClientes.length ? (
                          <optgroup label="Todos los clientes">
                            {otrosClientes.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.nombre}
                              </option>
                            ))}
                          </optgroup>
                        ) : null}
                      </Select>
                    </Field>
                    {escribiendo[i] !== undefined ? (
                      <Field label="Cliente nuevo" hint="Solo el nombre; sus datos se completan después en Clientes.">
                        <div className={s.clienteEscrito}>
                          <Input
                            value={escribiendo[i] ?? ""}
                            maxLength={200}
                            autoFocus
                            placeholder="Nombre del cliente"
                            onChange={(e) => setEscribiendo((prev) => ({ ...prev, [i]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key !== "Enter") return;
                              e.preventDefault();
                              if ((escribiendo[i]?.trim().length ?? 0) >= 2) usarEscrito(i);
                            }}
                          />
                          <Button
                            variant="tonal"
                            size="sm"
                            disabled={(escribiendo[i]?.trim().length ?? 0) < 2 || esNombreDeRelleno(escribiendo[i])}
                            onClick={() => usarEscrito(i)}
                          >
                            Usar
                          </Button>
                        </div>
                        {esNombreDeRelleno(escribiendo[i]) ? (
                          <Alert tone="danger" role="alert">
                            {mensajeAlertaClienteRelleno(escribiendo[i] ?? "")}
                          </Alert>
                        ) : null}
                      </Field>
                    ) : null}
                    {pendiente && esNombreDeRelleno(pendiente) ? (
                      <Alert tone="danger" role="alert">
                        {mensajeAlertaClienteRelleno(pendiente)}
                      </Alert>
                    ) : null}
                    {parecidosCliente.length && pendiente ? (
                      <AvisoParecidos
                        nombre={pendiente}
                        parecidos={parecidosCliente}
                        ocupado={est.creando}
                        seccion={proyectoNuevo ? null : seccion}
                        onUsar={(parecido) => void usarParecido(i, parecido, { tipo, tipoClave })}
                        onCrearOtro={() => ajustar(i, { clienteNuevoConfirmado: true })}
                      />
                    ) : null}
                  </div>
                </Renglon>
                )}

                {verProyecto ? (
                  <Renglon
                    etiqueta="Proyecto"
                    valor={
                      nombreProyecto ??
                      (proyectoNuevo ? (
                        <>
                          {proyectoNuevo}
                          {nombreCliente && !proyectoNuevo.includes(nombreCliente) ? <span className={s.detalle}> · {nombreCliente}</span> : null}
                        </>
                      ) : (
                        <span className={s.vacio}>{pregunta("proyecto") ? "Contéstalo arriba" : faltaProyecto ? "Elige el proyecto" : "Sin proyecto"}</span>
                      ))
                    }
                    nota={!proyectoId && proyectoNuevo ? pideProyecto || solicitud ? "Nuevo: por autorizar" : "Nuevo: al confirmar" : undefined}
                    supuesto={!proyectoId && Boolean(proyectoNuevo)}
                    abierto={abierto("proyecto") || faltaProyecto || nombreFlojo}
                    obligado={faltaProyecto || nombreFlojo}
                    onAlternar={() => alternar("proyecto")}
                  >
                    {llevaProyecto && !proyectoId && (p.proyectoNuevo || aj.proyectoNuevo !== undefined) ? (
                      <Input
                        aria-label="Nombre del proyecto nuevo"
                        placeholder="Nombre del proyecto nuevo"
                        value={aj.proyectoNuevo ?? p.proyectoNuevo ?? ""}
                        onChange={(e) => ajustar(i, { proyectoNuevo: e.target.value })}
                      />
                    ) : null}
                    {nombreFlojo && nombreCliente ? (
                      <Button variant="tertiary" onClick={() => ajustar(i, { proyectoNuevo: sugerirNombreProyecto(titulo, nombreCliente) })}>
                        Usar sugerencia: {sugerirNombreProyecto(titulo, nombreCliente)}
                      </Button>
                    ) : null}
                    <Select
                      aria-label="Proyecto"
                      value={proyectoId ? String(proyectoId) : ""}
                      onChange={(e) => {
                        // Otro proyecto: se vuelve a buscar su etapa.
                        const puesto = etapas[i]?.puesto;
                        olvidarEtapa();
                        const limpio: Ajustes = {
                          etapaId: undefined,
                          ...(puesto?.dia !== undefined && aj.dia === puesto.dia ? { dia: undefined } : {}),
                          ...(puesto?.hasta !== undefined && aj.hasta === puesto.hasta ? { hasta: undefined } : {}),
                        };
                        if (e.target.value === PROYECTO_NUEVO) {
                          setAbiertos((prev) => ({ ...prev, [`${i}:proyecto`]: true }));
                          ajustar(i, { ...limpio, projectId: null, proyectoNuevo: sugerirNombreProyecto(titulo, nombreCliente ?? "") });
                          return;
                        }
                        // Un proyecto de otro cliente también se puede elegir (Adam, 18-12-2026: «no me deja
                        // seleccionar Bodega Cuautitlán»): el cliente de la tarjeta pasa a ser el de ese proyecto.
                        const elegido = Number(e.target.value) || null;
                        const suCliente = proyectosLista.find((o) => o.id === elegido);
                        ajustar(i, {
                          ...limpio,
                          projectId: elegido,
                          ...(suCliente && "clientId" in suCliente && typeof suCliente.clientId === "number" && suCliente.clientId !== clienteId
                            ? { clientId: suCliente.clientId, clienteNuevo: null }
                            : {}),
                        });
                      }}
                    >
                      <option value="">{faltaProyecto || llevaProyecto ? "Elige el proyecto" : "No es de un proyecto"}</option>
                      {llevaProyecto && (clienteId || pendiente || p.proyectoNuevoCliente) ? <option value={PROYECTO_NUEVO}>{pideProyecto ? "+ Solicitar un proyecto nuevo…" : "+ Proyecto nuevo…"}</option> : null}
                      {(() => {
                        const { delCliente, otros } = proyectosPorCliente(proyectosLista, clienteId);
                        const opcion = (o: (typeof proyectosLista)[number]) => (
                          <option key={o.id} value={o.id}>
                            {etiquetaProyecto(o)}
                          </option>
                        );
                        // En una tarea o un servicio, solo los del cliente elegido.
                        if (!llevaProyecto || !otros.length) return delCliente.map(opcion);
                        if (!delCliente.length) return otros.map(opcion);
                        return (
                          <>
                            <optgroup label="De este cliente">{delCliente.map(opcion)}</optgroup>
                            <optgroup label="De otros clientes">{otros.map(opcion)}</optgroup>
                          </>
                        );
                      })()}
                    </Select>
                    {proyectoNuevo && !proyectoId && !solicitud ? <><Field label="Responsable del proyecto"><Select value={String(aj.proyectoResponsableId ?? responsableId ?? "")} onChange={(e) => ajustar(i, { proyectoResponsableId: Number(e.target.value) })}><option value="">Elige responsable</option>{personas.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</Select></Field>
                  <Field label="Inicio planeado del proyecto"><DateInput value={aj.proyectoInicio ?? agenda.dia ?? ""} onChange={(e) => ajustar(i, { proyectoInicio: e.target.value })} /></Field>
                  <Field label="Fin planeado del proyecto"><DateInput min={aj.proyectoInicio ?? agenda.dia ?? undefined} value={aj.proyectoFin ?? agenda.hasta ?? agenda.dia ?? ""} onChange={(e) => ajustar(i, { proyectoFin: e.target.value })} /></Field></> : null}
                  </Renglon>
                ) : null}

                {lugarArriba ? renglonLugar : null}

                {traslado ? <Renglon etiqueta="Traslado" valor={textoTraslado(traslado)} /> : null}


                {campos.length || aj.campos ? (
                  <Renglon
                    etiqueta="Evidencia"
                    valor={(() => {
                      const lista = aj.campos ?? p.camposEvidencia ?? [];
                      const grupos = agruparCampos(lista, new Set(evidenciaSueltos[i] ?? []));
                      return grupos.length ? resumenGrupos(grupos) : <span className={s.vacio}>Sin campos</span>;
                    })()}
                    explicacion="Fotos por elemento: corrígelas antes de confirmar."
                    abierto={abierto("evidencia")}
                    onAlternar={() => alternar("evidencia")}
                  >
                    <div className={s.campos}>
                      {(() => {
                        const lista = aj.campos ?? p.camposEvidencia ?? [];
                        const sueltos = new Set(evidenciaSueltos[i] ?? []);
                        const grupos = agruparCampos(lista, sueltos);
                        const aplicarGrupos = (nuevos: typeof grupos, limpiarSueltos = true) => {
                          ajustar(i, {
                            campos: desagrupar(nuevos).map((c) => ({
                              nombre: c.nombre,
                              momentos: c.momentos as Momento[],
                              notas: c.notas ?? "",
                            })),
                          });
                          if (limpiarSueltos) setEvidenciaSueltos((prev) => ({ ...prev, [i]: [] }));
                        };
                        return grupos.map((g, gi) => (
                          <div key={g.indices.join("-") || `g-${gi}`} className={s.campoGrupo}>
                            {g.cantidad === 1 ? (
                              <Input
                                aria-label={`Elemento ${g.indices[0] + 1}`}
                                value={g.base}
                                onChange={(e) => {
                                  const copia = grupos.map((x, j) => (j === gi ? { ...x, base: e.target.value } : x));
                                  aplicarGrupos(copia, false);
                                }}
                              />
                            ) : (
                              <span className={s.grupoBase}>{g.base}</span>
                            )}
                            <Input
                              type="number"
                              min={1}
                              max={40}
                              className={s.cantidad}
                              aria-label={`Cantidad de ${nombreBase(g.base) || g.base}`}
                              value={g.cantidad}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                if (raw === "") return;
                                const n = Math.max(1, Math.min(40, Number(raw)));
                                if (!Number.isFinite(n)) return;
                                const base = n > 1 ? nombreBase(g.base) || g.base : g.base;
                                const copia = grupos.map((x, j) => (j === gi ? { ...x, base, cantidad: n } : x));
                                aplicarGrupos(copia);
                              }}
                            />
                            <Textarea
                              rows={2}
                              aria-label={`Foto que se pide para ${g.base}`}
                              value={g.notas}
                              onChange={(e) => {
                                const copia = grupos.map((x, j) => (j === gi ? { ...x, notas: e.target.value } : x));
                                aplicarGrupos(copia, false);
                              }}
                            />
                            {MOMENTOS.map((m) => (
                              <label key={m} className={s.momento}>
                                <input
                                  type="checkbox"
                                  checked={g.momentos.includes(m)}
                                  onChange={(e) => {
                                    const momentos = e.target.checked
                                      ? MOMENTOS.filter((y) => y === m || g.momentos.includes(y))
                                      : g.momentos.filter((y) => y !== m);
                                    const copia = grupos.map((x, j) => (j === gi ? { ...x, momentos } : x));
                                    aplicarGrupos(copia, false);
                                  }}
                                />
                                {MOMENTO_LABEL[m]}
                              </label>
                            ))}
                            {g.cantidad >= 2 ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEvidenciaSueltos((prev) => ({ ...prev, [i]: [...(prev[i] ?? []), ...g.indices] }));
                                  if (!aj.campos) ajustar(i, { campos: lista.map((c) => ({ ...c })) });
                                }}
                              >
                                Separar
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Quitar ${g.base || "elemento"}`}
                              onClick={() => {
                                const copia = grupos.filter((_, j) => j !== gi);
                                aplicarGrupos(copia);
                              }}
                            >
                              Quitar
                            </Button>
                          </div>
                        ));
                      })()}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const lista = aj.campos ?? p.camposEvidencia ?? [];
                          ajustar(i, {
                            campos: [
                              ...lista,
                              { nombre: "", momentos: lista[0]?.momentos ?? ["ANTES", "EN_PROGRESO", "DESPUES"], notas: "" },
                            ],
                          });
                        }}
                      >
                        Agregar elemento
                      </Button>
                    </div>
                  </Renglon>
                ) : null}

                <Renglon
                  etiqueta="Cuándo"
                  valor={agenda.dia ? textoCuando(agenda, hoyISO()) : <span className={s.vacio}>{tipo === "servicio" || tipo === "obra" ? "Indica el día" : "Sin fecha"}</span>}
                  nota={etapa ? `Etapa: ${etapa}` : p.agenda?.diaDicho === false && aj.dia === undefined ? "No dijiste cuándo" : agenda.dia && !agenda.horaDicha ? "Hora sugerida" : undefined}
                  supuesto={!etapa && ((p.agenda?.diaDicho === false && aj.dia === undefined) || Boolean(agenda.dia && !agenda.horaDicha))}
                  abierto={abierto("cuando") || agendaMal}
                  obligado={agendaMal}
                  onAlternar={() => alternar("cuando")}
                >
                  <div className={s.ajustes}>
                    <Field label={agenda.hasta ? "Del" : "Día"} required={tipo === "servicio" || tipo === "obra"}>
                      <DateInput value={agenda.dia ?? ""} onChange={(e) => ajustar(i, { dia: e.target.value })} />
                    </Field>
                    <Field label="Hora">
                      <Input type="time" value={agenda.hora ?? ""} disabled={!agenda.dia} onChange={(e) => ajustar(i, { hora: e.target.value })} />
                    </Field>
                    {!agenda.hasta ? (
                      <Field
                        label="Entregar a más tardar"
                        optional
                        hint={agenda.compromiso ? undefined : "Sin hora, el límite es el fin del día."}
                        error={compromisoValido(agenda) ? null : "Tiene que ser después de la hora de inicio."}
                      >
                        <Input type="time" value={agenda.compromiso ?? ""} disabled={!agenda.dia} onChange={(e) => ajustar(i, { compromiso: e.target.value })} />
                      </Field>
                    ) : null}
                    <Field label="Último día"
                      optional
                      hint="Si el trabajo toma varios días, se proponen N actividades diarias (una por día laboral) con cantidad y tiempo editables."
                    >
                      <DateInput
                        value={agenda.hasta ?? ""}
                        min={agenda.dia ?? undefined}
                        disabled={!agenda.dia}
                        invalid={Boolean(agenda.dia && agenda.hasta && agenda.hasta < agenda.dia)}
                        onChange={(e) => ajustar(i, { hasta: e.target.value })}
                      />
                    </Field>
                  </div>
                </Renglon>

                {paraMi && !sinTiempo ? (
                  <Renglon
                    etiqueta="Tiempo"
                    valor={formatMinutes(duracion)}
                    nota="Lo fija el sistema"
                    explicacion="En una autoasignación el tiempo y la entrega salen del título al crearla; solo un superior los ajusta."
                  />
                ) : (
                <Renglon
                  etiqueta="Tiempo"
                  valor={duracion ? formatMinutes(duracion) : <span className={s.vacio}>Elige cuánto tarda</span>}
                  nota={p.duracionOrigen === "estimada" && aj.duracionMin === undefined && duracion ? "Estimado" : undefined}
                  supuesto={p.duracionOrigen === "estimada" && aj.duracionMin === undefined && Boolean(duracion)}
                  explicacion={p.duracionOrigen === "estimada" && p.duracionDetalle ? `Tabla de tiempos: ${p.duracionDetalle}.` : undefined}
                  abierto={abierto("tiempo") || sinTiempo}
                  obligado={sinTiempo}
                  onAlternar={() => alternar("tiempo")}
                >
                  <Select
                    aria-label="Tiempo"
                    value={duracion ? String(duracion) : ""}
                    onChange={(e) => {
                      const mins = Number(e.target.value) || null;
                      const vuelve = mins != null && p.duracionMin != null && mins === Number(p.duracionMin);
                      ajustar(i, { duracionMin: mins, ...(vuelve ? { estandarCambiadoMotivo: "" } : {}) });
                    }}
                  >
                    <option value="">Elige</option>
                    {opcionesDuracion.map((m) => (
                      <option key={m} value={m}>
                        {formatMinutes(m)}
                      </option>
                    ))}
                  </Select>
                </Renglon>
                )}

                {tiempoCambiado || aj.estandarCambiadoMotivo || abierto("motivoTiempo") ? (
                  <Renglon
                    etiqueta="Motivo del tiempo"
                    valor={(aj.estandarCambiadoMotivo || "").trim() || <span className={s.vacio}>¿Por qué otro tiempo?</span>}
                    abierto={abierto("motivoTiempo") || (tiempoCambiado && !(aj.estandarCambiadoMotivo || "").trim())}
                    obligado={tiempoCambiado && !(aj.estandarCambiadoMotivo || "").trim()}
                    onAlternar={() => alternar("motivoTiempo")}
                  >
                    <Textarea
                      aria-label="Motivo del tiempo"
                      rows={2}
                      value={aj.estandarCambiadoMotivo ?? ""}
                      maxLength={500}
                      placeholder="Ej.: el cliente pidió revisar también el DVR"
                      onChange={(e) => ajustar(i, { estandarCambiadoMotivo: e.target.value })}
                    />
                  </Renglon>
                ) : null}

                {/* Lo que casi nunca se cambia va cerrado, con lo que ya traiga a la vista. */}
                <details className={s.mas}>
                  <summary>
                    <span className={s.etiqueta}>Más detalles</span>
                    <span className={s.masValor}>{masDetalles}</span>
                    <ExpandMoreIcon aria-hidden />
                  </summary>
                {lugarArriba ? null : renglonLugar}
                {sistema || aj.sistema !== undefined ? (
                  <Renglon
                    etiqueta="Sistema"
                    valor={sistema || <span className={s.vacio}>Sin sistema</span>}
                    abierto={abierto("sistema")}
                    onAlternar={() => alternar("sistema")}
                  >
                    <SistemaCampo id={`asistente-sistema-${i}`} value={sistema} onChange={(valor) => ajustar(i, { sistema: valor })} />
                  </Renglon>
                ) : null}
                {paraMi ? null : (
                <Renglon
                  etiqueta="Complejidad"
                  valor={complejidad ? COMPLEJIDAD_UI[complejidad].label : <span className={s.vacio}>Sin elegir</span>}
                  abierto={abierto("complejidad")}
                  onAlternar={() => alternar("complejidad")}
                >
                  <Select
                    aria-label="Complejidad"
                    value={complejidad ?? ""}
                    onChange={(e) => ajustar(i, { complejidad: (e.target.value || null) as Complejidad | null })}
                  >
                    <option value="">Sin elegir</option>
                    {COMPLEJIDADES.map((nivel) => (
                      <option key={nivel} value={nivel}>
                        {COMPLEJIDAD_UI[nivel].label}
                      </option>
                    ))}
                  </Select>
                </Renglon>
                )}

                {verCupo && !paraMi ? (
                  <Renglon
                    etiqueta="Cupo"
                    valor={`${Math.max(1, cupo ?? 1)} persona${Math.max(1, cupo ?? 1) === 1 ? "" : "s"}`}
                    abierto={abierto("cupo")}
                    onAlternar={() => alternar("cupo")}
                  >
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      aria-label="Cupo de personas"
                      value={String(Math.max(1, cupo ?? 1))}
                      onChange={(e) => ajustar(i, { cupo: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })}
                    />
                  </Renglon>
                ) : null}

                {paraMi ? null : (
                <>
                <Renglon
                  etiqueta="Ayudantes"
                  valor={ayudantes.length ? ayudantes.map((a) => a.nombre).join(", ") : <span className={s.vacio}>Ninguno</span>}
                  abierto={abierto("ayudantes")}
                  onAlternar={() => alternar("ayudantes")}
                >
                  <Select
                    aria-label="Agregar ayudante"
                    value=""
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      const persona = personas.find((x) => x.id === id);
                      if (!persona || ayudantes.some((a) => a.id === id) || id === Number(payload.responsableId)) return;
                      ajustar(i, { ayudantes: [...ayudantes, { id: persona.id, nombre: persona.nombre }] });
                    }}
                  >
                    <option value="">Sumar persona…</option>
                    {personasOrdenadas
                      .filter((x) => x.id !== Number(payload.responsableId) && !ayudantes.some((a) => a.id === x.id))
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nombre}
                        </option>
                      ))}
                  </Select>
                  {ayudantes.length ? (
                    <ul className={s.campos}>
                      {ayudantes.map((a) => (
                        <li key={a.id}>
                          {a.nombre}{" "}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => ajustar(i, { ayudantes: ayudantes.filter((x) => x.id !== a.id) })}
                          >
                            Quitar
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Renglon>

                <Renglon
                  etiqueta="Herramientas"
                  valor={
                    herramientas.length
                      ? herramientas.map((h) => `${h.descripcion}${h.cantidad > 1 ? ` ×${h.cantidad}` : ""}`).join(", ")
                      : <span className={s.vacio}>Ninguna</span>
                  }
                  abierto={abierto("herramientas")}
                  onAlternar={() => alternar("herramientas")}
                >
                  <Textarea
                    aria-label="Herramientas a llevar"
                    rows={3}
                    value={herramientas.map((h) => (h.cantidad > 1 ? `${h.cantidad} ${h.descripcion}` : h.descripcion)).join("\n")}
                    placeholder={"Una por renglón, ej.:\nEscalera\n2 Taladro con brocas"}
                    onChange={(e) => {
                      const filas = e.target.value
                        .split("\n")
                        .map((line) => line.trim())
                        .filter(Boolean)
                        .map((line) => {
                          const m = line.match(/^(\d+)\s+(.+)$/);
                          return m
                            ? { descripcion: m[2].trim(), cantidad: Math.max(1, Number(m[1]) || 1) }
                            : { descripcion: line, cantidad: 1 };
                        });
                      ajustar(i, { herramientas: filas });
                    }}
                  />
                </Renglon>
                </>
                )}

                {etapas[i]?.opciones?.length ? (
                  <Renglon
                    etiqueta="Etapa"
                    valor={etapas[i]?.nombre || <span className={s.vacio}>Todo el proyecto</span>}
                    abierto={abierto("etapa")}
                    onAlternar={() => alternar("etapa")}
                  >
                    <Select
                      aria-label="Etapa del proyecto"
                      value={aj.etapaId != null ? String(aj.etapaId) : ""}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const hitoId = raw ? Number(raw) : null;
                        const op = etapas[i]?.opciones?.find((o) => (o.hitoId == null && hitoId == null) || o.hitoId === hitoId);
                        setEtapas((prev) => ({ ...prev, [i]: { ...prev[i], nombre: op?.nombre ?? "Todo el proyecto" } }));
                        ajustar(i, { etapaId: hitoId });
                      }}
                    >
                      {(etapas[i]?.opciones ?? []).map((o) => (
                        <option key={o.hitoId ?? "todo"} value={o.hitoId ?? ""}>
                          {o.nombre}
                        </option>
                      ))}
                    </Select>
                  </Renglon>
                ) : null}

                <Renglon etiqueta="Prioridad" valor={String(payload.prioridad ?? "Media")} abierto={abierto("prioridad")} onAlternar={() => alternar("prioridad")}>
                  <Select aria-label="Prioridad" value={String(payload.prioridad ?? "Media")} onChange={(e) => ajustar(i, { prioridad: e.target.value as Prioridad })}>
                    <option value="Alta">Alta</option>
                    <option value="Media">Media</option>
                    <option value="Baja">Baja</option>
                  </Select>
                </Renglon>

                </details>

                {indicaciones || aj.indicaciones !== undefined || abierto("indicaciones") ? (
                  <Renglon etiqueta="Indicaciones" valor={indicaciones || <span className={s.vacio}>Sin indicaciones</span>} abierto={abierto("indicaciones")} onAlternar={() => alternar("indicaciones")}>
                    <Textarea
                      aria-label="Indicaciones"
                      rows={2}
                      value={aj.indicaciones ?? indicaciones}
                      maxLength={4000}
                      placeholder="Detalle para quien la hará: síntoma, cantidades, con quién coordinarse…"
                      onChange={(e) => ajustar(i, { indicaciones: e.target.value })}
                    />
                  </Renglon>
                ) : null}
              </div>

              {notasPie.map((a) => (
                <p key={a} className={c.pista}>
                  {a}
                </p>
              ))}
              {motivosDeTarjeta.length ? <p className={c.error}>{motivosDeTarjeta.join(" ")}</p> : null}
              {est.error ? (
                <Alert tone="danger" role="alert">
                  {est.error}
                </Alert>
              ) : null}

              <div className={s.pie}>
                {!indicaciones && aj.indicaciones === undefined && !abierto("indicaciones") ? (
                  <Button variant="ghost" size="sm" onClick={() => alternar("indicaciones")}>
                    Agregar indicaciones
                  </Button>
                ) : (
                  <span />
                )}
                {enBarra && pendientes.length === 1 ? null : (
                <Button
                  ref={(el) => {
                    confirmarRefs.current[i] = el;
                  }}
                  variant={pendientes.length > 1 ? "secondary" : "primary"}
                  className={c.tap}
                  disabled={motivos.length > 0 || est.creando || creandoTodas || pensando}
                  aria-busy={est.creando}
                  onClick={() => void crear(i, p)}
                >
                  {solicitud ? (est.creando ? "Enviando…" : `Solicitar a ${solicitud.a?.nombre ?? "tu superior"}`) : est.creando ? "Creando…" : "Confirmar y asignar"}
                </Button>
                )}
              </div>
            </div>
          );
        })}

        {pendientes.length > 1 && !enBarra ? <div className={s.todas}>{botonTodas}</div> : null}
        {pendientes.length > 1 && (faltaArriba || resumen.faltan.length) ? (
          <ul id={`${idBase}-por-crear`} className={s.faltan} aria-label="Lo que falta para asignarlas todas">
            {faltaArriba ? <li>Falta contestar arriba: {faltaArriba}.</li> : null}
            {resumen.faltan.map((x, n) => (
              <li key={n}>
                <strong>{x.quien}:</strong> {x.motivo}
              </li>
            ))}
          </ul>
        ) : null}
        {barra && alTerminar && respuesta && propuestas.length > 0 && pendientes.length === 0
          ? createPortal(
              <Button variant="primary" className={c.tap} data-terminado="true" onClick={alTerminar}>
                Listo
              </Button>,
              barra,
            )
          : null}
        {barra && pendientes.length
          ? createPortal(
              <>
                {faltaArriba ? (
                  <button type="button" className={s.faltaBarra} title={`Falta: ${faltaArriba}`} onClick={() => preguntasRef.current?.focus()}>
                    {faltantes.length === 1 ? "Falta 1 dato" : `Faltan ${faltantes.length} datos`}
                  </button>
                ) : null}
                {pendientes.length > 1 ? botonTodas : botonUna}
              </>,
              barra,
            )
          : null}
        {respuesta && propuestas.length > 0 && pendientes.length === 0 ? (
          <p className={c.ok}>{Object.values(estados).some((e) => e.creada?.solicitud) ? "Listo. Te avisamos cuando autoricen lo que pediste." : "Listo. Todo quedó asignado."}</p>
        ) : null}
        {verCosto && respuesta?.uso?.usdAprox != null ? (
          <p className={s.costo}>
            Costo de esta consulta: ~US${respuesta.uso.usdAprox.toFixed(4)} ({respuesta.uso.tokensEntrada + respuesta.uso.tokensSalida} tokens)
          </p>
        ) : null}
      </div>
    </Envoltura>
  );
}
