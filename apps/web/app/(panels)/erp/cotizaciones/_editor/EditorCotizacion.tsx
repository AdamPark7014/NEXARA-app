"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import SeccionDeCotizacion from "@/components/cotizaciones/SeccionDeCotizacion";
import { conRegreso, useRegreso } from "@/lib/regreso";
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from "react";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import RequestQuoteOutlinedIcon from "@mui/icons-material/RequestQuoteOutlined";
import ApartmentOutlinedIcon from "@mui/icons-material/ApartmentOutlined";
import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ButtonLink,
  StatusBadge,
  Stepper,
  Tabs,
  focusField,
  type RecordStep,
} from "@/components/base";
import { useUser } from "@/components/UserContext";
import { puedeMoverActividades } from "@/lib/actividad-edicion";
import { enlaceSiPuede, type UserAccessInput } from "@/lib/user-access";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { triggerFileDownload } from "@/lib/file-download";
import { errorSeguidoDe, formatApiError } from "@/lib/erp-api";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { conVersion, leerConflicto, type ConflictoEdicion } from "@/lib/edicion-simultanea";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import AvisoEdicionSimultanea from "@/app/(panels)/erp/proyectos/_componentes/AvisoEdicionSimultanea";
import {
  SEGMENTO_LABEL,
  actualizarCotizacion,
  aplicarPaquete,
  crearCotizacion,
  type AreaDeCotizacion,
  enviarCotizacion,
  formatoFecha,
  guardarComoPlantilla,
  obtenerPlantillaGuardada,
  formatoMoneda,
  listarPaquetes,
  listarPlantillas,
  costosDeHoyDeCotizacion,
  obtenerCotizacion,
  urlPdfCotizacion,
  urlPdfCotizacionInterno,
  valoresPorOmisionCotizacion,
  versionesDeCotizacion,
  type CotizacionDetalle,
  type GuardarCotizacion,
  type PaqueteCotizacion,
  type PlantillasSegmento,
  type VersionCotizacion,
} from "@/lib/cotizaciones-api";
import {
  bloquesDesdeApi,
  documentoConValoresPorOmision,
  documentoDesdeDetalle,
  documentoDesdePlantilla,
  documentoVacio,
  esCorreo,
  faltaParaEnviar,
  faltaParaGuardar,
  partidasDesdeApi,
  payloadDeDocumento,
  seccionesCompletas,
  totalesDePartidas,
  type DocumentoCotizacion,
} from "@/lib/cotizacion-documento";
import { folioAlEnviar, folioCorto } from "@/lib/cotizacion-folio";
import { adoptarValores, sonLosDeSiempre } from "@/lib/cotizacion-valores";
import { esSeccionPropuesta, type SeccionPropuesta } from "@/lib/vista-previa-vivo";
import { conCondicionesSugeridas, type SeccionesOpcionales } from "@/lib/cotizacion-personalizacion";
import { conAvisosDeCosto, documentoConPropuesta, documentoCopiadoDe, type DatosDePropuesta } from "@/lib/cotizar-ia";
import CotizarConIA from "./CotizarConIA";
import RedactarConIA from "./RedactarConIA";
import PanelPersonalizar from "./PanelPersonalizar";
import ElegirPlantilla from "./ElegirPlantilla";
import { useAutoguardado, type EstadoGuardado } from "./useAutoguardado";
import { versionDelDetalle, versionTrasEscribir } from "./version-cotizacion";
import { avisarCotizacionGuardada } from "../[id]/eventos";
import SeccionPortada from "./SeccionPortada";
import SeccionObjetivo from "./SeccionObjetivo";
import SeccionAlcance from "./SeccionAlcance";
import SeccionPlanos from "./SeccionPlanos";
import SeccionCotizacion from "./SeccionCotizacion";
import VistaPrevia from "./VistaPrevia";
import MandarA from "../[id]/MandarA";
import DialogoEnvio from "./DialogoEnvio";
import YaLaEnvie from "./YaLaEnvie";
import ComoTermino from "./ComoTermino";
import { useCronometroProceso } from "@/lib/cronometro-proceso";
import { aceptoEnPalabras, conUnSoloActual, diaDelHecho, medioDeEnvio, pasosDeFacturaYCobro } from "@/lib/hilo-negocio";
import Seguimiento from "./Seguimiento";
import Link from "next/link";
import styles from "./editor.module.css";

/**
 * Pasos de la cotización con lo que de verdad pasó: cuándo se emitió, cuándo salió al cliente y en
 * qué terminó. Lo que no ha pasado queda pendiente, sin fecha inventada.
 */
function pasosDe(detalle: CotizacionDetalle, version: string, user: UserAccessInput | null): RecordStep[] {
  const { estado, sentAt, hilo } = detalle;
  const enBorrador = estado === "BORRADOR";
  const aprobo = [...detalle.participantes].reverse().find((p) => p.rol === "APROBO");
  const medio = medioDeEnvio(detalle.enviadaPor);
  const base: RecordStep[] = [
    {
      id: "borrador",
      label: "Borrador",
      hint: enBorrador && sentAt ? `Versión ${version}` : formatoFecha(detalle.issueDate),
      state: enBorrador ? "current" : "done",
    },
    {
      id: "enviada",
      label: "Enviada",
      hint: !sentAt
        ? "Sin enviar"
        : enBorrador
          ? `Última: ${formatoFecha(sentAt)}`
          : [diaDelHecho(sentAt), medio === "en persona" ? medio : medio ? `por ${medio}` : null].filter(Boolean).join(", "),
      state: sentAt && !enBorrador ? "done" : "pending",
    },
  ];
  if (estado === "RECHAZADA") {
    return [
      ...base,
      {
        id: "final",
        label: sentAt ? "Perdida" : "Descartada",
        hint: detalle.rejectedByName ? `Por ${detalle.rejectedByName}` : undefined,
        state: "current",
      },
    ];
  }
  if (estado === "VENCIDA") {
    return [
      ...base,
      { id: "final", label: "Vencida", hint: detalle.validUntil ? formatoFecha(detalle.validUntil) : undefined, state: "current" },
    ];
  }
  const ganada = estado === "APROBADA";
  const aceptada = detalle.aceptadaAt ?? aprobo?.at;
  const como = aceptoEnPalabras(detalle.aceptadaVia);
  const proyecto = hilo?.proyecto ?? null;
  const pasos: RecordStep[] = [
    ...base,
    {
      id: "final",
      label: "Ganada",
      hint: ganada
        ? [diaDelHecho(aceptada), como].filter(Boolean).join(", ") || undefined
        : estado === "ENVIADA"
          ? "Falta tu respuesta"
          : detalle.validUntil
            ? `Vigente al ${formatoFecha(detalle.validUntil)}`
            : undefined,
      state: ganada ? "done" : "pending",
    },
    {
      id: "proyecto",
      label: "Proyecto",
      hint: proyecto ? proyecto.title : ganada ? "Falta crearlo" : "Aún no existe",
      state: proyecto?.status === "COMPLETED" ? "done" : "pending",
      href: proyecto ? enlaceSiPuede(user, `/erp/proyectos/${proyecto.id}`) : undefined,
    },
    ...pasosDeFacturaYCobro(hilo?.factura, hilo?.cobro, ganada),
  ];
  return enBorrador ? pasos : conUnSoloActual(pasos);
}

function textoGuardado(estado: EstadoGuardado, guardadoEn: Date | null, pausa: string | null, error: string | null) {
  if (estado === "guardando") return "Guardando…";
  if (estado === "error") return `No se guardó${error ? `: ${error}` : ""}`;
  if (estado === "pendiente") return pausa ?? "Cambios sin guardar…";
  if (estado === "guardado" && guardadoEn) {
    const hora = guardadoEn.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
    return `Guardado · ${hora}`;
  }
  return pausa ?? "Todo guardado";
}

const SECCIONES = [
  { id: "portada", numero: "", titulo: "Portada" },
  { id: "personalizar", numero: "", titulo: "Personalizar" },
  { id: "objetivo", numero: "01", titulo: "Alcance ejecutivo" },
  { id: "alcance", numero: "02", titulo: "Alcance técnico" },
  { id: "planos", numero: "03", titulo: "Planos" },
  { id: "cotizacion", numero: "04", titulo: "Propuesta económica" },
] as const;

/**
 * Alto de la barra fija del panel que tapa la parte de arriba (0 si no hay): el primer ancestro
 * `sticky`/`fixed` del elemento que está en la orilla superior, sobre la columna del editor.
 */
function altoCabeceraFija(editor: HTMLElement): number {
  if (typeof document.elementFromPoint !== "function") return 0;
  const caja = editor.getBoundingClientRect();
  let el = document.elementFromPoint(Math.max(1, caja.left + Math.min(40, caja.width / 2)), 1) as HTMLElement | null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (editor.contains(el)) return 0;
    const posicion = getComputedStyle(el).position;
    if (posicion === "sticky" || posicion === "fixed") {
      const r = el.getBoundingClientRect();
      return r.top <= 1 && r.bottom < window.innerHeight / 3 ? Math.round(r.bottom) : 0;
    }
    el = el.parentElement;
  }
  return 0;
}

function useEsAncho() {
  const [ancho, setAncho] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 1280px)");
    const actualizar = () => setAncho(mq.matches);
    actualizar();
    mq.addEventListener?.("change", actualizar);
    return () => mq.removeEventListener?.("change", actualizar);
  }, []);
  return ancho;
}

/**
 * Editor de cotizaciones de Core: la propuesta tal como la recibe el cliente (portada, 01 Alcance
 * ejecutivo, 02 Alcance técnico, 03 Planos, 04 Propuesta económica), editable en su lugar, con
 * autoguardado y el PDF real al lado.
 *
 * Una cotización nueva no existe en la API hasta que tiene cliente: en ese momento se crea (el
 * servidor emite el folio con la nomenclatura de quien cotiza) y la URL pasa a la de la cotización
 * sin recargar la página.
 */
export default function EditorCotizacion({
  inicial,
  activityId,
  plantillaId,
  importar,
  area,
}: {
  inicial: CotizacionDetalle | null;
  activityId?: number | null;
  /** «Nueva desde plantilla» (`/erp/cotizaciones/nueva?plantilla=`). */
  plantillaId?: number | null;
  /** Se llegó por «Importar de mi Excel». */
  importar?: boolean;
  /** Se empezó desde una sala: nace en su sección. Sin ella, la de quien cotiza. */
  area?: AreaDeCotizacion | null;
}) {
  const { token, user } = useUser();
  const regreso = useRegreso({ href: "/erp/cotizaciones", label: "Cotizaciones" });
  /** Desde que se abre hasta que sale al cliente (Programa Velocidad Core). */
  const cronometro = useCronometroProceso("cotizar", token);
  const veCostos = hasPermission(user, PERMISSIONS.COTIZACIONES_ACCESS);
  const [arranque] = useState(() => {
    const doc = inicial ? documentoDesdeDetalle(inicial) : documentoVacio();
    return { doc, base: inicial ? payloadDeDocumento(doc) : null };
  });
  const [doc, setDoc] = useState<DocumentoCotizacion>(arranque.doc);
  const [detalle, setDetalle] = useState<CotizacionDetalle | null>(inicial);
  /** «¿Ya la enviaste?» no estorba mientras se arma una nueva: sale al bajar su PDF o al reabrirla. */
  const [preguntarEnvio, setPreguntarEnvio] = useState(Boolean(inicial));
  const [id, setId] = useState<number | null>(inicial?.id ?? null);
  const idRef = useRef<number | null>(inicial?.id ?? null);
  const docRef = useRef(doc);
  docRef.current = doc;
  /**
   * La versión de la cotización desde la que se edita: el `updatedAt` que se cargó y, después de cada escritura propia,
   * el que contestó la API (ver `version-cotizacion.ts`). Va como `versionEsperada` en cada guardado. `null`: no se sabe,
   * y entonces no se manda. Es una referencia y no un estado porque el autoguardado la lee y la cambia sin repintar.
   */
  const versionRef = useRef<string | null>(versionDelDetalle(inicial));
  /** Otra persona guardó la cotización mientras se editaba (409 `EDICION_SIMULTANEA`): el autoguardado se detiene. */
  const [conflicto, setConflicto] = useState<ConflictoEdicion | null>(null);
  /** Sube con «Guardar de todos modos»: el guardado sale en cuanto se pinta ya sin el aviso. */
  const [guardarForzado, setGuardarForzado] = useState(0);

  const [versiones, setVersiones] = useState<VersionCotizacion[]>([]);
  // Plantillas del segmento y paquetes: si no cargan se avisa arriba, con «Reintentar». Antes el
  // fallo se callaba: «Cargando plantillas…» para siempre y «Paquetes» apagado sin decir por qué.
  const cargaPlantillas = useListaDeApoyo<PlantillasSegmento>(token || null, () => listarPlantillas(token ?? ""), "las plantillas");
  const plantillas = cargaPlantillas.lista;
  const cargaPaquetes = useListaDeApoyo<PaqueteCotizacion>(token || null, () => listarPaquetes(token ?? ""), "los paquetes");
  const paquetes = cargaPaquetes.lista;
  /** Sube cuando cambió algo del lado del servidor que el borrador no trae (planos, paquete, envío). */
  const [recargaVista, setRecargaVista] = useState(0);
  /** Sección donde está el cursor: la vista previa va a su hoja. */
  const [seccionCursor, setSeccionCursor] = useState<SeccionPropuesta | null>(null);
  /** Sección que se está leyendo (se marca en la navegación). */
  const [seccionVista, setSeccionVista] = useState<string>("portada");
  const [pestana, setPestana] = useState<"documento" | "vista">("documento");
  const [desbloqueando, setDesbloqueando] = useState(false);
  const [envio, setEnvio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [plantillaElegida, setPlantillaElegida] = useState<number | null>(null);
  /** «Cotizar con IA» se ofrece mientras se empieza: una cotización que ya trae partidas no la lleva. */
  const [cotizarAbierta, setCotizarAbierta] = useState(arranque.doc.partidas.length === 0);
  /** Sube al usar «Cotizar con IA»: los textos salen redactados sin otro clic. */
  const [redactarAhora, setRedactarAhora] = useState(0);
  const ancho = useEsAncho();

  const aprobada = detalle?.estado === "APROBADA";
  const bloqueada = Boolean(detalle?.bloqueada);
  const editable = !aprobada && !bloqueada;
  const falta = id ? null : faltaParaGuardar(doc);

  const cambiar = useCallback((cambio: (d: DocumentoCotizacion) => DocumentoCotizacion) => setDoc(cambio), []);

  // ─── Datos del servidor que no son el documento ───────────────────────
  /**
   * Vuelve a leer la cotización. `adoptarVersion` es para cuando la lectura sigue a una escritura PROPIA que no
   * devolvió la cotización: su `updatedAt` pasa a ser la versión de la siguiente edición. Una lectura que solo mira
   * (la que sigue a un autoguardado, que ya tiene la versión de su respuesta) no la toca: si otra persona guardó en
   * medio, esa versión vieja es justo la que hace que la API avise del choque.
   */
  const recargar = useCallback(async (opciones?: { adoptarVersion?: boolean }) => {
    if (!token || !idRef.current) return false;
    try {
      const d = await obtenerCotizacion(token, idRef.current);
      setDetalle(d);
      if (opciones?.adoptarVersion || versionRef.current === null) versionRef.current = versionTrasEscribir(versionRef.current, d);
      if (d.sentAt || d.revision > 1) {
        setVersiones(await versionesDeCotizacion(token, idRef.current).catch(() => []));
      }
      return true;
    } catch {
      // El guardado ya pasó; si la recarga falla, la siguiente lo intenta otra vez.
      return false;
    }
  }, [token]);

  // Una cotización nueva abre con margen, anticipo y vigencia que define la API. Mientras llegan se usan los de
  // siempre (el editor abre igual que antes); si cambian y nadie ha tocado el documento, se ponen. Si la API no
  // contesta, se queda con los de siempre y queda aviso en la consola.
  useEffect(() => {
    if (!token || inicial) return;
    let vivo = true;
    valoresPorOmisionCotizacion(token)
      .then((crudo) => {
        const valores = adoptarValores(crudo);
        if (!vivo || sonLosDeSiempre(valores)) return;
        setDoc((actual) => (actual === arranque.doc ? documentoConValoresPorOmision(actual, valores) : actual));
      })
      .catch((error) => console.warn("[cotizaciones] No se pudieron leer los valores por omisión; se usan los de siempre.", error));
    return () => {
      vivo = false;
    };
  }, [token, inicial, arranque]);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    if (idRef.current) {
      versionesDeCotizacion(token, idRef.current)
        .then((v) => vivo && setVersiones(v))
        .catch(() => undefined);
    }
    return () => {
      vivo = false;
    };
  }, [token]);

  // ─── Autoguardado ──────────────────────────────────────────────────────
  const payload = useMemo(() => payloadDeDocumento(doc), [doc]);

  const guardar = useCallback(
    async (cambios: Partial<GuardarCotizacion>, completo: GuardarCotizacion) => {
      if (!token) throw new Error("Tu sesión expiró: vuelve a entrar.");
      // Sin cliente elegido, el nombre va como texto: el autoguardado no da de alta a nadie.
      const sinCliente = !completo.salesClientId;
      if (!idRef.current) {
        // Crear no lleva versión: la cotización todavía no existe. La que contesta es la primera versión.
        const creada = await crearCotizacion(token, {
          ...completo,
          ...(sinCliente ? { clienteSinAlta: true } : {}),
          activityId: activityId ?? undefined,
          ...(area ? { area } : {}),
        });
        idRef.current = creada.id;
        versionRef.current = versionTrasEscribir(null, creada);
        setId(creada.id);
        if (creada.salesClientId) {
          setDoc((d) => (d.salesClientId ? d : { ...d, salesClientId: creada.salesClientId ?? null }));
        }
        // Sin recargar: el documento sigue en pantalla con lo que se esté escribiendo.
        window.history.replaceState(null, "", `/erp/cotizaciones/${creada.id}`);
      } else {
        const tocaCliente = "clientName" in cambios || "salesClientId" in cambios;
        let actualizada: Awaited<ReturnType<typeof actualizarCotizacion>>;
        try {
          // La versión que se manda es la del último guardado propio (o la que se cargó): un autoguardado nunca choca
          // contra el anterior. Sin versión conocida, el cuerpo es el de siempre, sin el campo.
          actualizada = await actualizarCotizacion(
            token,
            idRef.current,
            conVersion(
              {
                ...cambios,
                ...(sinCliente && tocaCliente ? { salesClientId: null, clienteSinAlta: true } : {}),
              },
              versionRef.current,
            ),
          );
        } catch (e) {
          // Otra persona guardó antes: el aviso sale arriba y el autoguardado se detiene (`habilitado`). Se vuelve a
          // lanzar para que el guardado cuente como fallido y lo escrito siga pendiente, sin perderse.
          const choque = leerConflicto(e);
          if (choque) setConflicto(choque);
          throw e;
        }
        versionRef.current = versionTrasEscribir(versionRef.current, actualizada);
        if (actualizada.salesClientId) {
          setDoc((d) => (d.salesClientId ? d : { ...d, salesClientId: actualizada.salesClientId ?? null }));
        }
      }
      // El historial se vuelve a pedir: este guardado dejó una línea nueva (ver `../[id]/eventos`).
      avisarCotizacionGuardada(idRef.current);
      // La vista previa no espera al guardado: ya se arma con lo que está en pantalla.
      await recargar();
    },
    [token, activityId, recargar],
  );

  const auto = useAutoguardado<GuardarCotizacion>({
    payload,
    base: arranque.base,
    // Con un choque por resolver el autoguardado se detiene: no se manda otra vez lo mismo con una versión que ya no vale.
    habilitado: editable && !falta && Boolean(token) && !conflicto,
    guardar,
  });

  // Ctrl/Cmd+S guarda ya.
  const guardarAhora = auto.guardarAhora;
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void guardarAhora().then((ok) => ok && setAviso("Guardado."));
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [guardarAhora]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 3500);
    return () => clearTimeout(t);
  }, [aviso]);

  // ─── Edición simultánea: las dos salidas del aviso ─────────────────────
  /**
   * «Ver lo nuevo», ya confirmado: se lee la cotización y se suelta lo escrito (la lectura es la nueva base y su
   * `updatedAt`, la nueva versión). Si no se pudo leer, no se toca nada: lo escrito y el aviso se quedan.
   */
  async function verLoNuevo() {
    if (!token || !idRef.current) return;
    try {
      const nuevo = await obtenerCotizacion(token, idRef.current);
      const documento = documentoDesdeDetalle(nuevo);
      setDetalle(nuevo);
      setDoc(documento);
      auto.fijarBase(payloadDeDocumento(documento));
      versionRef.current = versionDelDetalle(nuevo);
      setConflicto(null);
      setRecargaVista((v) => v + 1);
      setAviso("Listo: ves lo que guardó la otra persona.");
    } catch (e) {
      setError(errorSeguidoDe(formatApiError(e, "No se pudo leer lo nuevo"), "Lo que escribiste sigue aquí."));
    }
  }

  /**
   * «Guardar de todos modos»: lo escrito se vuelve a mandar con la versión que dijo la API (`null`: no la dijo y se
   * manda sin versión). Quien lo pulsa decide pisar el cambio de la otra persona a sabiendas.
   */
  function guardarDeTodosModos(versionNueva: string | null) {
    versionRef.current = versionNueva;
    setConflicto(null);
    setGuardarForzado((n) => n + 1);
  }

  const forzadoAtendido = useRef(0);
  useEffect(() => {
    if (!guardarForzado || guardarForzado === forzadoAtendido.current) return;
    forzadoAtendido.current = guardarForzado;
    // El aviso ya se quitó y el autoguardado volvió a estar habilitado: se guarda ahora, sin esperar el temporizador.
    void guardarAhora().then((ok) => ok && setAviso("Listo: se guardó lo que escribiste."));
  }, [guardarForzado, guardarAhora]);

  // ─── Acciones ──────────────────────────────────────────────────────────
  async function asegurarGuardado(): Promise<boolean> {
    if (falta) {
      setError(falta);
      return false;
    }
    const ok = await auto.guardarAhora();
    if (!ok) setError("Hay cambios que no se pudieron guardar: revisa el aviso de arriba y reintenta.");
    return ok;
  }

  /**
   * Enviada, rechazada o vencida → borrador otra vez. La API guarda la versión que vio el cliente
   * antes de soltarla; al reenviarla sale como la siguiente revisión.
   */
  async function desbloquear() {
    if (!token || !idRef.current) return;
    setDesbloqueando(true);
    setError(null);
    try {
      // Sin versión: retomar solo cambia el estado (la versión enviada queda guardada), no pisa lo escrito por nadie.
      // Pero cambia el `updatedAt`, y de aquí en adelante se edita desde el que contesta la API.
      const retomada = await actualizarCotizacion(token, idRef.current, { status: "BORRADOR" });
      versionRef.current = versionTrasEscribir(versionRef.current, retomada);
      avisarCotizacionGuardada(idRef.current);
      await recargar();
      setRecargaVista((v) => v + 1);
      setAviso("Listo: la versión enviada quedó guardada y ya puedes editar.");
    } catch (e) {
      setError(formatApiError(e, "No se pudo retomar la cotización"));
    } finally {
      setDesbloqueando(false);
    }
  }

  async function descargarPdf(interno = false) {
    if (!id || !(await asegurarGuardado())) return;
    const folio = detalle?.folio ?? `cotizacion-${id}`;
    await triggerFileDownload(
      interno ? urlPdfCotizacionInterno(id) : urlPdfCotizacion(id),
      interno ? `${folio}-interno.pdf` : `${folio}.pdf`,
      {
        authToken: token ?? undefined,
        mimeType: "application/pdf",
      },
    );
    if (!interno) setPreguntarEnvio(true);
  }

  async function abrirEnvio() {
    setError(null);
    if (!id || !(await asegurarGuardado())) return;
    await recargar();
    setEnvio(true);
  }

  async function onAplicarPaquete(clave: string, cantidad: number) {
    if (!token || !idRef.current || !(await asegurarGuardado())) return;
    try {
      const d = await aplicarPaquete(token, idRef.current, { clave, cantidad });
      setDetalle(d);
      versionRef.current = versionTrasEscribir(versionRef.current, d);
      avisarCotizacionGuardada(idRef.current);
      // El servidor rehízo partidas y alcance: se toman tal cual y ya están guardados.
      const nuevo = { ...docRef.current, partidas: partidasDesdeApi(d.items), bloques: bloquesDesdeApi(d.alcanceBloques) };
      setDoc(nuevo);
      auto.fijarBase(payloadDeDocumento(nuevo));
      setRecargaVista((v) => v + 1);
      setAviso("Paquete agregado: partidas y alcance actualizados.");
    } catch (e) {
      setError(formatApiError(e, "No se pudo agregar el paquete"));
    }
  }

  // ─── Personalizar y plantillas ─────────────────────────────────────────
  // Cotización nueva: las condiciones comerciales ya escritas con las del segmento.
  const condicionesPuestas = useRef(Boolean(inicial));
  useEffect(() => {
    if (condicionesPuestas.current || !plantillas.length) return;
    const sugeridas = plantillas.find((p) => p.segmento === docRef.current.segmento)?.condiciones;
    if (!sugeridas) return;
    condicionesPuestas.current = true;
    setDoc((d) => ({ ...d, opciones: conCondicionesSugeridas(d.opciones, sugeridas) }));
  }, [plantillas]);

  const usarPlantilla = useCallback(
    async (plantilla: number) => {
      if (!token) return;
      try {
        const { contenido, nombre } = await obtenerPlantillaGuardada(token, plantilla);
        const sugeridas = plantillas.find((p) => p.segmento === contenido.segmento)?.condiciones ?? null;
        condicionesPuestas.current = true;
        setDoc((d) => documentoDesdePlantilla(contenido, d, sugeridas));
        setPlantillaElegida(plantilla);
        setAviso(`Plantilla «${nombre}» aplicada: escribe el cliente y se guarda sola.`);
      } catch (e) {
        setError(formatApiError(e, "No se pudo abrir la plantilla"));
      }
    },
    [token, plantillas],
  );

  // `/erp/cotizaciones/nueva?plantilla=ID`: se aplica en cuanto hay sesión.
  const plantillaAplicada = useRef(false);
  useEffect(() => {
    if (plantillaAplicada.current || !plantillaId || inicial || !token) return;
    plantillaAplicada.current = true;
    void usarPlantilla(plantillaId);
  }, [plantillaId, inicial, token, usarPlantilla]);

  // ─── Cotizar con IA ────────────────────────────────────────────────────
  const irASeccionPronto = (idSeccion: string) => setTimeout(() => document.getElementById(idSeccion)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);

  function usarPropuesta(datos: DatosDePropuesta) {
    const sugeridas = plantillas.find((p) => p.segmento === datos.segmento)?.condiciones ?? null;
    condicionesPuestas.current = true;
    setDoc((d) => {
      const nuevo = documentoConPropuesta(d, datos);
      // Las condiciones del segmento: si la frase cambió de segmento, se ponen las de ese.
      return sugeridas && nuevo.segmento !== d.segmento ? { ...nuevo, opciones: conCondicionesSugeridas(nuevo.opciones, sugeridas) } : nuevo;
    });
    setCotizarAbierta(false);
    setRedactarAhora((n) => n + 1);
    setAviso("Lista: revisa los precios y se guarda sola.");
    irASeccionPronto("cotizacion");
  }

  async function partirDeAnterior(cotizacion: number, cliente: { salesClientId: number | null; nombre: string } | null) {
    if (!token) return;
    const [anterior, costos] = await Promise.all([
      obtenerCotizacion(token, cotizacion),
      // Sin esto se copia igual: el aviso no vale perder la copia.
      costosDeHoyDeCotizacion(token, cotizacion).catch(() => ({})),
    ]);
    condicionesPuestas.current = true;
    const { doc: copia, conAviso } = conAvisosDeCosto(documentoCopiadoDe(anterior, cliente), costos);
    setDoc(copia);
    setCotizarAbierta(false);
    const delCt = conAviso === 1 ? " 1 partida cuesta distinto en CT: revísala." : conAviso > 1 ? ` ${conAviso} partidas cuestan distinto en CT: revísalas.` : "";
    setAviso(`Copiada de ${anterior.folio}: es una cotización nueva, con su propio folio.${delCt}`);
    irASeccionPronto("cotizacion");
  }

  async function guardarPlantilla(nombre: string, conPartidas: boolean) {
    if (!token || !idRef.current || !(await asegurarGuardado())) return;
    try {
      const hecha = await guardarComoPlantilla(token, { nombre, cotizacionId: idRef.current, conPartidas });
      setAviso(
        `Plantilla «${hecha.nombre}» guardada${hecha.conPartidas ? ` con ${hecha.partidas} partidas` : ""}. Aparece en «Nueva cotización».`,
      );
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar la plantilla"));
    }
  }

  const incluirSeccion = (clave: keyof SeccionesOpcionales) =>
    cambiar((d) => ({ ...d, opciones: { ...d.opciones, secciones: { ...d.opciones.secciones, [clave]: true } } }));

  // Lo que devuelven las escrituras propias de las secciones (planos, seguimiento, cómo terminó): cambian el `updatedAt`.
  const onDetalle = useCallback(
    (d: CotizacionDetalle | null) => {
      if (d) {
        setDetalle(d);
        versionRef.current = versionTrasEscribir(versionRef.current, d);
      } else void recargar({ adoptarVersion: true });
      setRecargaVista((v) => v + 1);
      avisarCotizacionGuardada(idRef.current);
    },
    [recargar],
  );

  // ─── Lo que se ve ──────────────────────────────────────────────────────
  const totales = useMemo(
    () => totalesDePartidas(doc.partidas, doc.marginPercent, doc.conIva !== false, doc.marginMode),
    [doc.partidas, doc.marginPercent, doc.conIva, doc.marginMode],
  );
  const completas = seccionesCompletas(doc, detalle?.planos?.length ?? 0);
  const plantillaSegmento = plantillas.find((p) => p.segmento === doc.segmento) ?? null;
  // Solo estorba a quien puede escribir: una cotización ganada o bloqueada no usa estas listas.
  const listasCaidas = editable && (cargaPlantillas.noCargo || cargaPaquetes.noCargo);
  const version = `${Math.max(1, (detalle?.revision ?? 1) + (detalle?.sentAt && detalle.estado === "BORRADOR" ? 1 : 0))}.0`;
  const faltasEnvio = faltaParaEnviar(doc, { faltaDestino: detalle?.faltaDestino });
  // Si el destino es lo único que falta, se pregunta antes del correo en vez de dejar «Enviar» apagado.
  const preguntaDestino = Boolean(detalle?.faltaDestino) && faltaParaEnviar(doc).length === 0;

  const siglasUsuario = useMemo(() => {
    if (!detalle || !user) return undefined;
    if (detalle.elaboro?.id === user.id) return detalle.elaboro?.siglas ?? null;
    return detalle.participantes.find((p) => p.userId === user.id)?.siglas;
  }, [detalle, user]);

  const pendientesAlEnviar =
    detalle && detalle.estado === "BORRADOR" && detalle.conNomenclatura
      ? `Al enviarla saldrá como ${folioAlEnviar({
          folio: detalle.folio,
          siglasAutor: detalle.elaboro?.siglas,
          participantes: [...detalle.participantes.map((p) => p.siglas), siglasUsuario ?? null],
          yaEnviada: Boolean(detalle.sentAt),
          revision: detalle.revision,
        })}${siglasUsuario === undefined ? " (más tus siglas)" : ""}.`
      : null;

  // ─── Debajo de la barra fija del panel ─────────────────────────────────
  // La barra y la navegación del editor se quedan fijas justo debajo de la barra del panel, mida
  // lo que mida (cambia con el tamaño de pantalla y con el estilo del panel).
  const editorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || typeof window === "undefined") return;
    const medir = () => {
      const alto = altoCabeceraFija(editor);
      editor.style.setProperty("--shell-alto", `${alto}px`);
    };
    medir();
    window.addEventListener("resize", medir);
    const t = setTimeout(medir, 400);
    return () => {
      window.removeEventListener("resize", medir);
      clearTimeout(t);
    };
  }, []);

  // ─── Dónde está quien edita ────────────────────────────────────────────
  // El cursor manda la vista previa a su hoja; lo que se está leyendo se marca en la navegación.
  const documentoRef = useRef<HTMLDivElement>(null);
  const alEnfocar = useCallback((e: FocusEvent<HTMLDivElement>) => {
    const seccion = (e.target as HTMLElement).closest?.("[data-seccion]")?.getAttribute("data-seccion");
    if (esSeccionPropuesta(seccion)) setSeccionCursor(seccion);
  }, []);

  useEffect(() => {
    const raiz = documentoRef.current;
    if (!raiz || typeof IntersectionObserver === "undefined") return;
    const visibles = new Map<string, number>();
    const obs = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          const idSeccion = (e.target as HTMLElement).id;
          if (e.isIntersecting) visibles.set(idSeccion, e.boundingClientRect.top);
          else visibles.delete(idSeccion);
        }
        // La de más arriba que cruza la franja de lectura.
        const primera = [...visibles.entries()].sort((a, b) => a[1] - b[1])[0];
        if (primera) setSeccionVista(primera[0]);
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    raiz.querySelectorAll("section[id]").forEach((s) => obs.observe(s));
    return () => obs.disconnect();
  }, [Boolean(detalle)]); // eslint-disable-line react-hooks/exhaustive-deps

  const irASeccion = (idSeccion: string) => {
    const destino = document.getElementById(idSeccion);
    if (!destino) return;
    destino.scrollIntoView({ behavior: "smooth", block: "start" });
    setSeccionVista(idSeccion);
    if (esSeccionPropuesta(idSeccion)) setSeccionCursor(idSeccion);
  };

  const claseGuardado = [
    styles.guardado,
    auto.estado === "guardado" ? styles.gGuardado : "",
    auto.estado === "guardando" ? styles.gGuardando : "",
    auto.estado === "pendiente" ? styles.gPendiente : "",
    auto.estado === "error" ? styles.gError : "",
  ].join(" ");

  const pausa = falta ?? (bloqueada && auto.hayPendientes() ? "En pausa: la cotización ya salió" : null);

  /**
   * Un solo primario: la siguiente acción lógica. Borrador o enviada → enviarla; aprobada → su PDF;
   * rechazada o vencida → retomarla como borrador (el botón vive en su aviso).
   */
  const siguiente: "enviar" | "pdf" | "retomar" = aprobada
    ? "pdf"
    : bloqueada && detalle && detalle.estado !== "ENVIADA"
      ? "retomar"
      : "enviar";
  const pasos = detalle ? pasosDe(detalle, version, user) : [];
  const partidasConNombre = doc.partidas.filter((p) => p.name.trim()).length;
  const pendientes =
    detalle?.estado === "BORRADOR"
      ? [
          { id: "cliente", label: "Cliente", hecho: Boolean(doc.clientName.trim()), ir: () => focusField("cot-cliente") },
          { id: "partida", label: "Una partida", hecho: completas.cotizacion, ir: () => irASeccion("cotizacion") },
          { id: "correo", label: "Correo, si va por correo", hecho: esCorreo(doc.clientEmail), ir: () => focusField("cot-correo") },
        ]
      : [];

  return (
    <div className={styles.editor} ref={editorRef}>
      <header className={styles.barra}>
        <div className={styles.barraIzq}>
          <ButtonLink
            href={regreso.href}
            icon
            className={styles.volver}
            aria-label={`Volver a ${regreso.label.toLowerCase()}`}
            title={regreso.label}
          >
            <ArrowBackRoundedIcon aria-hidden="true" />
          </ButtonLink>
          <div className={styles.barraFolio}>
            <div className={styles.barraFolioLinea}>
              <span className={styles.folioTexto} title={detalle?.folio}>
                {detalle?.folio ?? "Nueva cotización"}
              </span>
              {detalle ? <StatusBadge status={detalle.estado} label={detalle.estadoEtiqueta} size="sm" /> : null}
            </div>
            <span className={styles.barraSub}>
              {[SEGMENTO_LABEL[doc.segmento], doc.clientName.trim() || "sin cliente", formatoMoneda(totales.total)].join(" · ")}
            </span>
          </div>
        </div>
        <div className={styles.barraDer}>
          <span className={claseGuardado} role="status" aria-live="polite">
            {conflicto ? "En pausa: otra persona cambió esta cotización" : textoGuardado(auto.estado, auto.guardadoEn, pausa, auto.error)}
          </span>
          {auto.estado === "error" && !conflicto ? (
            <Button size="sm" variant="ghost" onClick={() => void auto.guardarAhora()}>
              Reintentar
            </Button>
          ) : null}
          {veCostos ? (
            <Button
              variant="ghost"
              className={styles.barraBoton}
              iconStart={<PictureAsPdfOutlinedIcon />}
              onClick={() => void descargarPdf(true)}
              disabled={!id}
              title="PDF interno: costo, markup sobre el costo y precio. No se envía al cliente."
            >
              PDF interno
            </Button>
          ) : null}
          <Button
            variant={siguiente === "pdf" ? "primary" : "secondary"}
            className={styles.barraBoton}
            iconStart={<PictureAsPdfOutlinedIcon />}
            onClick={() => void descargarPdf(false)}
            disabled={!id}
            title="PDF para el cliente: precios ya con margen, sin costo"
          >
            PDF final
          </Button>
          {siguiente !== "pdf" ? (
            <Button
              variant={siguiente === "enviar" ? "primary" : "secondary"}
              className={styles.barraBoton}
              iconStart={<SendOutlinedIcon />}
              onClick={() => void abrirEnvio()}
              disabled={!id || aprobada || (bloqueada && detalle?.estado !== "ENVIADA")}
            >
              Enviar por correo
            </Button>
          ) : null}
        </div>
      </header>

      {preguntarEnvio && detalle?.estado === "BORRADOR" && id && token ? (
        <YaLaEnvie
          id={id}
          token={token}
          faltas={faltasEnvio}
          onError={setError}
          alEnviar={(folio) => {
            cronometro.terminar(id, `partidas:${partidasConNombre}`);
            void recargar({ adoptarVersion: true });
            avisarCotizacionGuardada(id);
            setRecargaVista((v) => v + 1);
            setAviso(`Listo: ${folio} quedó como enviada. Te avisamos para darle seguimiento.`);
          }}
        />
      ) : null}

      {detalle ? <ComoTermino detalle={detalle} onDetalle={onDetalle} onError={setError} onAviso={setAviso} /> : null}

      {detalle ? (
        <section className={styles.ficha} aria-label="Resumen de la cotización">
          <div className={styles.fichaTop}>
            <span className={styles.fichaIco} aria-hidden="true">
              <RequestQuoteOutlinedIcon />
            </span>
            <div className={styles.fichaTexto}>
              <h1 className={styles.fichaTitulo}>{doc.projectName.trim() || "Sin título de proyecto"}</h1>
              <div className={styles.fichaDatos}>
                <span className={styles.fichaDato}>
                  <ApartmentOutlinedIcon aria-hidden="true" />
                  {doc.salesClientId && doc.clientName.trim() ? (
                    <Link href={conRegreso(`/erp/clientes/${doc.salesClientId}`, `/erp/cotizaciones/${detalle.id}`)} className={styles.fichaEnlace}>
                      {doc.clientName.trim()}
                    </Link>
                  ) : (
                    doc.clientName.trim() || "Sin cliente"
                  )}
                </span>
                {detalle.elaboro?.nombre ? (
                  <span className={styles.fichaDato}>
                    <PersonaTocable foto="sola" id={detalle.elaboro.id} nombre={detalle.elaboro.nombre}><Avatar name={detalle.elaboro.nombre} size={22} /></PersonaTocable>
                    {detalle.elaboro.nombre}
                    <span className={styles.fichaTenue}>· elaboró</span>
                  </span>
                ) : null}
                {doc.validUntil ? (
                  <span className={styles.fichaDato}>
                    <EventOutlinedIcon aria-hidden="true" />
                    Vigencia {formatoFecha(doc.validUntil)}
                  </span>
                ) : null}
                <span className={styles.fichaDato}>
                  Sección:
                  <SeccionDeCotizacion
                    id={detalle.id}
                    seccion={detalle.seccion ?? "SIN_DESTINO"}
                    enProyecto={Boolean(detalle.proyectoId || detalle.hilo?.proyecto)}
                    alCambiar={(seccion) => setDetalle((d) => (d ? { ...d, seccion } : d))}
                  />
                </span>
                <Badge tone="outline" size="sm">
                  {SEGMENTO_LABEL[doc.segmento]}
                </Badge>
                <Badge tone="outline" size="sm">
                  Versión {version}
                </Badge>
              </div>
              {pendientes.length ? (
                <div className={styles.fichaPendientes} aria-label="Para enviarla">
                  <span className={styles.fichaPendientesTitulo}>Para enviarla</span>
                  {pendientes.map((p) =>
                    p.hecho ? (
                      <span key={p.id} className={styles.pendienteHecho}>
                        <CheckRoundedIcon aria-hidden="true" />
                        {p.label}
                      </span>
                    ) : (
                      <Button key={p.id} size="sm" variant="tonal" className={styles.pendienteFalta} onClick={p.ir}>
                        Falta: {p.label.toLowerCase()}
                      </Button>
                    ),
                  )}
                </div>
              ) : null}
            </div>
            <div className={styles.fichaTotal}>
              <span className={styles.fichaTotalEtiqueta}>Total</span>
              <strong className={styles.fichaTotalCifra}>{formatoMoneda(totales.total, doc.moneda)}</strong>
              <span className={styles.fichaTotalPie}>
                {partidasConNombre === 1 ? "1 partida" : `${partidasConNombre} partidas`} ·{" "}
                {totales.conIva ? `IVA ${formatoMoneda(totales.iva, doc.moneda)}` : "sin IVA"}
              </span>
            </div>
          </div>
          <Stepper steps={pasos} ariaLabel="Avance de la cotización" />
        </section>
      ) : null}

      <nav className={styles.indice} aria-label="Secciones del documento">
        <ol className={styles.indiceLista}>
          {[...SECCIONES, ...(detalle ? [{ id: "seguimiento", numero: "", titulo: "Seguimiento" } as const] : [])].map((s) => {
            const hecho =
              s.id === "seguimiento"
                ? false
                : s.id === "portada"
                  ? Boolean(doc.projectName.trim() && doc.clientName.trim())
                  : completas[s.id as keyof typeof completas];
            const actual = seccionVista === s.id;
            return (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className={`${styles.indiceItem} ${actual ? styles.indiceActual : ""}`}
                  aria-current={actual ? "location" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    irASeccion(s.id);
                  }}
                >
                  {s.id === "seguimiento" ? null : (
                    <span className={`${styles.indiceMarca} ${hecho ? styles.indiceHecho : ""}`} aria-hidden>
                      {hecho ? "✓" : s.numero || "·"}
                    </span>
                  )}
                  <span>{s.titulo}</span>
                  {hecho ? <span className={styles.soloLector}> (completa)</span> : null}
                </a>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className={styles.pestanas}>
        <Tabs
          ariaLabel="Ver"
          items={[
            { id: "documento", label: "Documento" },
            { id: "vista", label: "Vista previa (PDF)" },
          ]}
          value={pestana}
          onChange={setPestana}
        />
      </div>

      {aprobada || (bloqueada && detalle) || detalle?.rejectedReason || error || listasCaidas || conflicto ? (
        <div className={styles.avisos}>
          {conflicto ? (
            <AvisoEdicionSimultanea
              conflicto={conflicto}
              ocupado={auto.estado === "guardando"}
              alVerLoNuevo={verLoNuevo}
              alGuardarDeTodosModos={guardarDeTodosModos}
            />
          ) : null}
          {listasCaidas ? <AvisoDeApoyo de={[cargaPlantillas, cargaPaquetes]} /> : null}
          {aprobada ? (
            <Alert tone="success">
              Ganada: es el compromiso con el cliente y ya no se edita. Puedes descargar el PDF cuando quieras.
            </Alert>
          ) : bloqueada && detalle ? (
            <Alert
              tone="info"
              action={
                <Button
                  size="sm"
                  variant={siguiente === "retomar" ? "primary" : "tonal"}
                  loading={desbloqueando}
                  onClick={() => void desbloquear()}
                >
                  {desbloqueando
                    ? "Un momento…"
                    : detalle.estado === "ENVIADA"
                      ? `Crear revisión R${(detalle.revision || 1) + 1}`
                      : "Retomar como borrador"}
                </Button>
              }
            >
              {detalle.estado === "ENVIADA"
                ? `Ya salió al cliente${detalle.sentToEmail ? ` (${detalle.sentToEmail})` : ""} como ${detalle.folio}. Para cambiarla se crea una revisión: la versión enviada se guarda y, al reenviarla, sale como R${(detalle.revision || 1) + 1}.`
                : `Está ${detalle.estadoEtiqueta.toLowerCase()}. Puedes retomarla como borrador, ajustarla y volver a enviarla.`}
            </Alert>
          ) : null}

          {detalle?.rejectedReason ? (
            <Alert tone="warning">
              {detalle.sentAt ? "Perdida" : "Descartada"}{detalle.rejectedByName ? ` por ${detalle.rejectedByName}` : ""}: {detalle.rejectedReason}
            </Alert>
          ) : null}

          {error ? (
            <Alert tone="danger" role="alert" onDismiss={() => setError(null)} dismissLabel="Cerrar">
              {error}
            </Alert>
          ) : null}
        </div>
      ) : null}

      <div className={styles.cuerpo}>
        <div
          ref={documentoRef}
          className={`${styles.documento} ${pestana === "vista" ? styles.ocultoEnAngosto : ""}`}
          onFocusCapture={alEnfocar}
        >
          {cotizarAbierta && editable && veCostos ? (
            <CotizarConIA
              token={token}
              excluir={id}
              hayPartidas={doc.partidas.length > 0}
              moneda={doc.moneda}
              importar={importar}
              onUsar={usarPropuesta}
              onPartirDe={partirDeAnterior}
            />
          ) : null}
          {!id && !inicial ? (
            <ElegirPlantilla token={token} elegida={plantillaElegida} onElegir={usarPlantilla} onError={setError} />
          ) : null}
          <SeccionPortada
            doc={doc}
            cambiar={cambiar}
            token={token}
            editable={editable}
            version={version}
            esNueva={!inicial}
            puntosSugeridos={detalle?.alcanceSugerido ?? null}
            hayPlanos={Boolean(detalle?.planos?.length)}
          />
          {!id ? (
            <Alert tone="info">
              Se guarda sola al escribir el cliente; ahí se emite el folio.
              {activityId ? ` Queda ligada a la actividad #${activityId}.` : ""}
            </Alert>
          ) : null}
          <PanelPersonalizar
            doc={doc}
            cambiar={cambiar}
            editable={editable}
            sugeridas={detalle?.condicionesSugeridas ?? plantillaSegmento?.condiciones ?? null}

            puedeGuardarPlantilla={Boolean(id) && !falta}
            onGuardarPlantilla={guardarPlantilla}
          />
          {editable ? <RedactarConIA token={token} doc={doc} cambiar={cambiar} disparar={redactarAhora} /> : null}
          <SeccionObjetivo
            doc={doc}
            cambiar={cambiar}
            editable={editable}
            plantilla={plantillaSegmento?.objetivo ?? null}
            excluida={!doc.opciones.secciones.objetivo}
            onIncluir={() => incluirSeccion("objetivo")}
          />
          <SeccionAlcance
            doc={doc}
            cambiar={cambiar}
            editable={editable}
            plantillas={plantillaSegmento?.bloques ?? []}
            cargaPlantillas={cargaPlantillas.estado}
            excluida={!doc.opciones.secciones.alcance}
            onIncluir={() => incluirSeccion("alcance")}
          />
          <SeccionPlanos
            cotizacionId={id}
            token={token}
            planos={detalle?.planos ?? []}
            editable={editable}
            onDetalle={onDetalle}
            onError={setError}
            excluida={!doc.opciones.secciones.planos}
            onIncluir={() => incluirSeccion("planos")}
          />
          <SeccionCotizacion
            doc={doc}
            cambiar={cambiar}
            editable={editable}
            detalle={detalle}
            token={token}
            paquetes={paquetes}
            onAplicarPaquete={onAplicarPaquete}
            onIncluirTerminos={() => incluirSeccion("terminos")}
          />
          {detalle ? (
            <Seguimiento
              detalle={detalle}
              versiones={versiones}
              token={token}
              pendientesAlEnviar={pendientesAlEnviar}
              puedePedirApoyo={puedeMoverActividades(user) && detalle.estado === "BORRADOR"}
              onDetalle={(d) => {
                onDetalle(d);
                if (d?.id) void versionesDeCotizacion(token!, d.id).then(setVersiones).catch(() => undefined);
              }}
              onError={setError}
              onAviso={setAviso}
            />
          ) : null}
        </div>
        <div className={`${styles.columnaVista} ${pestana === "documento" ? styles.ocultoEnAngosto : ""}`}>
          <VistaPrevia
            cotizacionId={id}
            token={token}
            borrador={payload}
            visible={ancho || pestana === "vista"}
            seccion={seccionCursor}
            recarga={recargaVista}
          />
        </div>
      </div>

      {envio && detalle && preguntaDestino ? (
        <MandarA
          id={detalle.id}
          folio={folioCorto(detalle.folio)}
          inicial={detalle.seccion}
          cliente={[detalle.clientCompany, detalle.clientName]}
          paraEnviar
          onCerrar={() => setEnvio(false)}
          onMandada={() => {
            // Si la relectura falla se cierra: el correo se vuelve a abrir con el destino ya puesto.
            void recargar({ adoptarVersion: true }).then((leida) => {
              if (!leida) setEnvio(false);
            });
          }}
        />
      ) : null}
      {envio && detalle && !preguntaDestino ? (
        <DialogoEnvio
          detalle={detalle}
          cliente={doc.clientName}
          proyecto={doc.projectName}
          correoCliente={doc.clientEmail}
          siglasUsuario={siglasUsuario}
          faltas={faltasEnvio}
          onCerrar={() => setEnvio(false)}
          onEnviar={async (datos) => {
            if (!token || !idRef.current) return;
            const enviada = await enviarCotizacion(token, idRef.current, datos);
            cronometro.terminar(idRef.current, `partidas:${partidasConNombre}`);
            setEnvio(false);
            await recargar({ adoptarVersion: true });
            avisarCotizacionGuardada(idRef.current);
            setRecargaVista((v) => v + 1);
            setAviso(`Enviada a ${datos.email} como ${enviada.quoteNumber}.`);
          }}
        />
      ) : null}

      {aviso ? (
        <div className={styles.toast} role="status">
          <CheckCircleRoundedIcon className={styles.toastIcono} aria-hidden="true" />
          {aviso}
        </div>
      ) : null}
    </div>
  );
}
