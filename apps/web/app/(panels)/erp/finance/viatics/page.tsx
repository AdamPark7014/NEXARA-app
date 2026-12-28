"use client";

/**
 * Viáticos: una sola pantalla con el orden de principio a fin (Adam, 24-12-2026: «tiene mil módulos y no deja claro el
 * esquema y la secuencia»). Antes eran dos, esta y «Gestión de viáticos», con pestañas y filtros que se repetían.
 *
 *   1 Por autorizar → 2 Por depositar → 3 Por comprobar → 4 Tickets por revisar → 5 Cerrados
 *
 * Arriba, los cinco pasos con cuántos hay y de quién es cada uno; abre en el primero que te espera. Abajo, la lista de ese
 * paso y la solicitud elegida, con lo que te toca hacer ahí mismo. La regla de cada paso vive en `lib/viaticos-pasos.ts`.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import FilterAltOffOutlinedIcon from "@mui/icons-material/FilterAltOffOutlined";
import GroupAddOutlinedIcon from "@mui/icons-material/GroupAddOutlined";
import RequestQuoteOutlinedIcon from "@mui/icons-material/RequestQuoteOutlined";
import TaskAltRoundedIcon from "@mui/icons-material/TaskAltRounded";
import { avisoDeshacer } from "@/components/AvisoDeshacer";
import {
  Alert,
  Button,
  FilterChip,
  FilterChips,
  LinkButton,
  ListCard,
  ModuleToolbar,
  SearchInput,
  SkeletonRows,
  Stat,
  StatRow,
  type ModuleEmpty,
} from "@/components/base";
import ComprobarConTickets from "@/components/finance/ComprobarConTickets";
import { FinanceModuleShell } from "@/components/finance/FinanceModuleShell";
import PasosViaticos from "@/components/finance/PasosViaticos";
import TicketsPorFacturar from "@/components/finance/TicketsPorFacturar";
import { useUrlQuery } from "@/components/finance/useUrlQuery";
import { toast } from "@/components/Toast";
import ListExportActions from "@/components/ui/ListExportActions";
import Modal from "@/components/ui/Modal";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import VerComprobante from "@/components/ui/VerComprobante";
import { useUser } from "@/components/UserContext";
import { deshacerAlta } from "@/lib/deshacer-api";
import { formatApiError } from "@/lib/erp-api";
import { exportToExcel } from "@/lib/export-excel";
import { esDueno, revertirDecision } from "@/lib/finance-api";
import { dinero, type DestinoGasto } from "@/lib/gastos-panel-api";
import { cifrasDeMiSaldo, obtenerMiSaldoViaticos, type SaldoViaticos } from "@/lib/mi-saldo-viaticos";
import { hasAnyPermission, hasPermission, PERMISSIONS } from "@/lib/permissions";
import { filterRowsByScope, getErpViaticsAdminSectionConfig } from "@/lib/section-views";
import { conPrimeraFirma } from "@/lib/viatico-cadena";
import { cifrasDeViaticos, ticketsPorRevisar } from "@/lib/viaticos-bandeja";
import { PASOS, cargoDe, pasoInicial, pasosDe, resumenDePasos, teToca, teTocaEn, vistaDeEnlace, type PasoId, type QuienMira } from "@/lib/viaticos-pasos";
import { cancelarViatico } from "@/lib/viatics-api";
import { categoriaLabel, estatusLabel } from "./_parts";
import AsignarViatico from "./AsignarViatico";
import DepositarViatico from "./DepositarViatico";
import DetalleViatico, { ListaBandeja } from "./DetalleViatico";
import FormularioViatico from "./FormularioViatico";
import ReportesViaticos from "./ReportesViaticos";
import RevisarViatico from "./RevisarViatico";
import { folioViatico, pedirLista, urlDeArchivo, type Viatico } from "./tipos";
import s from "./viatics.module.css";

/** `GET viatics` manda los 200 más recientes y, además, todo lo que sigue abierto. */
const RECIENTES = 200;
/** Desde aquí caben la lista y la solicitud lado a lado; abajo, tocar un renglón abre la solicitud. */
const DOS_COLUMNAS = "(min-width: 900px)";

type Vista = "solicitudes" | "facturar" | "reportes";
type Destino = "TODO" | DestinoGasto;
const DESTINOS: ReadonlyArray<{ id: Destino; label: string }> = [
  { id: "TODO", label: "Todo" },
  { id: "PROYECTO", label: "Proyectos" },
  { id: "SERVICIO", label: "Servicios" },
  { id: "OPERATIVO", label: "Operativo" },
];

function useMedia(query: string) {
  const [cumple, setCumple] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const leer = () => setCumple(mq.matches);
    leer();
    mq.addEventListener("change", leer);
    return () => mq.removeEventListener("change", leer);
  }, [query]);
  return cumple;
}

/** El número de viático que trae un parámetro de la URL (`?id=`, `?highlight=`), o `null` si no es un id. */
function idDeUrl(valor: string | null): number | null {
  if (valor === null || valor.trim() === "") return null;
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export default function ViaticosPage() {
  const { user, isContextReady } = useUser();
  const cfg = useMemo(() => getErpViaticsAdminSectionConfig(user), [user]);
  const token = user?.token ?? "";
  /** Asignar pide `viatics.manage` en la API: al rol administrativo le salía el botón y al guardar le decía que no. */
  const puedeAsignar = cfg.canAssign && (Boolean(user?.isSuperAdmin) || hasPermission(user, PERMISSIONS.VIATICS_MANAGE));
  const veTodo = cfg.defaultScope === "team";
  /** Depositar genera la póliza: contabilidad, la gestora y dirección (`VIATICS_PAY` en la API, VI-07). */
  const puedeDepositar = hasAnyPermission(user, [PERMISSIONS.VIATICS_PAY, PERMISSIONS.CONTABILIDAD_MANAGE]);
  /** Administración y dirección aprueban los tickets (`esGestora` en la API). */
  const revisaTickets = Boolean(user?.isSuperAdmin) || ["coord_admin", "ceo", "super_admin"].includes(user?.roleKey ?? "");
  const conFacturas = revisaTickets || puedeDepositar;
  const quien = useMemo<QuienMira>(
    () => ({ id: user?.id, puedeAutorizar: cfg.canApprove, puedeDepositar, revisaTickets }),
    [user?.id, cfg.canApprove, puedeDepositar, revisaTickets],
  );

  const url = useUrlQuery();
  const idDeEnlace = idDeUrl(url.get("id"));
  const idDelAviso = idDeEnlace ?? idDeUrl(url.get("highlight"));
  const enlace = `${url.get("tab") ?? ""}|${url.get("vista") ?? ""}|${url.get("paso") ?? ""}`;
  const dosColumnas = useMedia(DOS_COLUMNAS);

  const [items, setItems] = useState<Viatico[]>([]);
  const [saldo, setSaldo] = useState<SaldoViaticos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("solicitudes");
  /** `undefined`: aún no se decide con cuál abre; `null`: todos. */
  const [paso, setPaso] = useState<PasoId | null | undefined>(undefined);
  const [destino, setDestino] = useState<Destino>("TODO");
  const [busca, setBusca] = useState("");
  const buscaLenta = useDeferredValue(busca);
  const [elegidoId, setElegidoId] = useState<number | null>(null);
  const [pidiendo, setPidiendo] = useState<{ viatico: Viatico | null } | null>(null);
  const [asignando, setAsignando] = useState(false);
  const [revisando, setRevisando] = useState<{ viatico: Viatico; empiezaEn: "approve" | "reject" } | null>(null);
  const [pedirTexto, setPedirTexto] = useState<PedirTextoEstado | null>(null);

  const cargar = useCallback(async () => {
    if (!isContextReady) return;
    if (!token) {
      setCargando(false);
      setError("Tu sesión no tiene un token válido. Vuelve a iniciar sesión para ver los viáticos.");
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const filas = await pedirLista<Viatico>("viatics", token);
      setItems(filas.map((v) => ({ ...v, concepto: v.motivo ?? v.concepto, comprobante: v.ticketEvidenciaUrl ?? v.comprobante })));
      // Quien solo ve lo suyo ve su saldo. Si no se pudo leer no se inventan ceros.
      if (!veTodo) setSaldo(await obtenerMiSaldoViaticos(token).catch(() => null));
    } catch (e) {
      // Un fallo al refrescar no borra lo que ya estaba en pantalla.
      setError(formatApiError(e, "No se pudieron cargar los viáticos"));
    } finally {
      setCargando(false);
    }
  }, [token, isContextReady, veTodo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Los enlaces de antes (avisos ya enviados, apps anteriores) abren donde toca.
  useEffect(() => {
    const [tab, v, p] = enlace.split("|").map((x) => x || null);
    const a = vistaDeEnlace(tab, v, p);
    setVista(a.vista);
    if (a.paso !== undefined) setPaso(a.paso);
  }, [enlace]);

  const visibles = useMemo(() => filterRowsByScope(items, user, cfg.defaultScope), [items, user, cfg.defaultScope]);
  const deDestino = useMemo(() => visibles.filter((v) => destino === "TODO" || cargoDe(v).destino === destino), [visibles, destino]);
  const pasos = useMemo(() => resumenDePasos(deDestino, quien), [deDestino, quien]);

  // Con la lista en mano, abre en el primer paso que te espera; con un enlace a un viático, en todos para que se vea.
  useEffect(() => {
    if (paso !== undefined || cargando || items.length === 0) return;
    setPaso(idDelAviso !== null ? null : pasoInicial(pasos));
  }, [paso, cargando, items.length, idDelAviso, pasos]);
  const pasoActual = paso ?? null;

  const filas = useMemo(() => {
    const q = buscaLenta.trim().toLowerCase();
    const textos = (v: Viatico) => [folioViatico(v.id), v.concepto, v.usuario?.nombre, cargoDe(v).nombre, v.actividad?.anNumber, v.actividad?.titulo, categoriaLabel(v.categoria), v.contabilidadRef];
    const lista = deDestino.filter(
      (v) => (!pasoActual || pasosDe(v).includes(pasoActual)) && (!q || textos(v).some((t) => (t ?? "").toLowerCase().includes(q))),
    );
    // El del enlace, primero; después, lo que te toca.
    const lugar = (v: Viatico) => (v.id === idDelAviso ? 0 : teToca(v, quien) ? 1 : 2);
    return [...lista].sort((a, b) => lugar(a) - lugar(b));
  }, [deDestino, pasoActual, buscaLenta, idDelAviso, quien]);

  const elegido = visibles.find((v) => v.id === elegidoId) ?? null;
  const enPanel = dosColumnas ? (filas.find((v) => v.id === elegidoId) ?? filas[0] ?? null) : null;

  // El enlace de un aviso abre su viático una sola vez: si te toca firmarlo, ya en «Revisar».
  const yaAbierto = useRef<number | null>(null);
  useEffect(() => {
    if (idDelAviso === null || yaAbierto.current === idDelAviso) return;
    const v = visibles.find((x) => x.id === idDelAviso);
    if (!v) return;
    yaAbierto.current = idDelAviso;
    if (idDeEnlace !== null && teTocaEn(v, "autorizar", quien)) setRevisando({ viatico: v, empiezaEn: "approve" });
    else setElegidoId(v.id);
  }, [idDelAviso, idDeEnlace, visibles, quien]);

  /** Una ventana a la vez: en teléfono, la de la solicitud deja su lugar a la que sigue. */
  const abrir = (fn: () => void) => {
    if (!dosColumnas) setElegidoId(null);
    fn();
  };

  const regresar = (v: Viatico) => {
    const pagado = v.estatus === "Pagado";
    setPedirTexto({
      titulo: pagado ? "Reabrir el depósito" : "Regresar la decisión",
      etiqueta: "Motivo",
      descripcion: pagado
        ? "Vuelve a «Por depositar» y se revierte su póliza de pago. Si ya tiene comprobantes no se puede."
        : "Vuelve a «Por aprobar» y empieza sus firmas otra vez. Queda en la bitácora con tu nombre.",
      confirmar: pagado ? "Reabrir depósito" : "Regresar",
      minimo: 10,
      peligro: true,
      fn: async (motivo) => {
        await revertirDecision("viatics", token, v.id, motivo);
        toast.success(pagado ? "Depósito reabierto" : "Decisión regresada");
        await cargar();
      },
    });
  };

  const retirar = (v: Viatico) =>
    setPedirTexto({
      titulo: "Retirar la solicitud",
      etiqueta: "Motivo (opcional)",
      descripcion: `${folioViatico(v.id)} · ${v.concepto ?? "viático"}. Ya no se va a aprobar.`,
      confirmar: "Retirar solicitud",
      peligro: true,
      fn: async (motivo) => {
        await cancelarViatico(token, v.id, motivo || undefined);
        toast.success("Solicitud retirada");
        setElegidoId(null);
        await cargar();
      },
    });

  const accionesDe = (v: Viatico) => {
    const mio = user?.id != null && Number(v.usuario?.id) === Number(user.id);
    const pendiente = v.estatus === "Pendiente";
    const lista = [
      pendiente && (cfg.canCreate || mio) ? (
        <Button key="editar" size="sm" variant="ghost" onClick={() => abrir(() => setPidiendo({ viatico: v }))}>
          Editar
        </Button>
      ) : null,
      pendiente && mio && !conPrimeraFirma(v) ? (
        <Button key="retirar" size="sm" variant="ghost" onClick={() => abrir(() => retirar(v))}>
          Retirar solicitud
        </Button>
      ) : null,
      pendiente && v.puedeDecidir?.rechazar && !v.puedeDecidir.aprobar ? (
        <Button key="rechazar" size="sm" variant="ghost" onClick={() => abrir(() => setRevisando({ viatico: v, empiezaEn: "reject" }))}>
          Rechazar
        </Button>
      ) : null,
      cfg.canApprove && (v.estatus === "Aprobado" || v.estatus === "Rechazado" || (v.estatus === "Pagado" && esDueno(user?.email))) ? (
        <Button key="regresar" size="sm" variant="ghost" onClick={() => abrir(() => regresar(v))}>
          {v.estatus === "Pagado" ? "Reabrir depósito" : "Regresar la decisión"}
        </Button>
      ) : null,
      v.comprobantePagoUrl ? (
        <VerComprobante key="pago" archivos={[urlDeArchivo(v.comprobantePagoUrl)]} titulo={`Depósito a ${v.usuario?.nombre ?? "la persona"}`} className={s.enlace}>
          Ver depósito
        </VerComprobante>
      ) : null,
      pendiente && v.comprobante ? (
        <VerComprobante key="ticket" archivos={[urlDeArchivo(v.comprobante)]} titulo={`Comprobante de ${folioViatico(v.id)}`} className={s.enlace}>
          Ver comprobante
        </VerComprobante>
      ) : null,
    ].filter(Boolean);
    const deposita = teTocaEn(v, "depositar", quien);
    if (!deposita && lista.length === 0) return null;
    return (
      <div className={s.accionesDetalle}>
        {deposita ? <DepositarViatico key={v.id} viatico={v} onListo={() => void cargar()} /> : null}
        {lista}
      </div>
    );
  };

  const detalle = (v: Viatico) => (
    <DetalleViatico
      viatico={v}
      quien={quien}
      onAutorizar={() => abrir(() => setRevisando({ viatico: v, empiezaEn: "approve" }))}
      onRechazar={() => abrir(() => setRevisando({ viatico: v, empiezaEn: "reject" }))}
      acciones={accionesDe(v)}
      comprobacion={
        // Quien gastó sube sus tickets; quien revisa los aprueba o rechaza con la foto a la vista. Qué puede cada quien lo dice la API.
        // Sin depósito todavía, solo si ya gastó de su bolsa o ya hay tickets: no le estorba a quien deposita.
        token && (v.estatus === "Pagado" || (v.estatus === "Aprobado" && (Number(v.usuario?.id) === Number(user?.id) || ticketsPorRevisar(v) > 0))) ? <ComprobarConTickets token={token} viaticoId={v.id} onRevisado={() => void cargar()} /> : null
      }
    />
  );

  const exportar = () =>
    exportToExcel(
      filas,
      [
        { key: "id", label: "Folio", format: (v) => folioViatico(Number(v)) },
        { key: "concepto", label: "Para qué" },
        { key: "usuario", label: "Persona", format: (v) => (v as Viatico["usuario"])?.nombre ?? "—" },
        { key: "categoria", label: "Rubro", format: (v) => categoriaLabel(v as string | undefined) },
        { key: "montoSolicitado", label: "Monto" },
        { key: "estatus", label: "Estatus", format: (v) => estatusLabel(v as string | undefined) },
        { key: "contabilidadRef", label: "Ref. contable" },
        { key: "fechaSolicitud", label: "Fecha", format: (v) => (v ? String(v).slice(0, 10) : "") },
      ],
      "viaticos",
      { title: "Control de viáticos" },
    );

  const primeraCarga = cargando && items.length === 0;
  const conFiltros = Boolean(busca.trim()) || destino !== "TODO";
  const limpiar = () => {
    setBusca("");
    setDestino("TODO");
  };
  const actualizar = (
    <Button size="sm" variant="ghost" disabled={cargando} onClick={() => void cargar()}>
      {cargando ? "Actualizando…" : "Actualizar"}
    </Button>
  );

  const vacio: ModuleEmpty =
    items.length === 0
      ? {
          icon: <RequestQuoteOutlinedIcon />,
          title: "Todavía no hay viáticos",
          description: cfg.canCreate
            ? "Pide el dinero antes de gastarlo: lo firman, te lo depositan y después subes tus tickets."
            : "Los pide el equipo o los asignas tú. Aquí se ve en qué paso va cada uno.",
          secondaryAction: actualizar,
        }
      : conFiltros
        ? {
            icon: <FilterAltOffOutlinedIcon />,
            title: "Ningún viático coincide",
            description: pasoActual ? `En «${PASOS.find((p) => p.id === pasoActual)?.titulo}» no hay ninguno con esos filtros.` : "Ninguno coincide con los filtros.",
            action: <Button onClick={limpiar}>Limpiar filtros</Button>,
            tone: "neutral",
          }
        : {
            icon: <TaskAltRoundedIcon />,
            title: "Nada en este paso",
            description: `Ningún viático está en «${PASOS.find((p) => p.id === pasoActual)?.titulo ?? "Todos"}».`,
            action: <Button onClick={() => setPaso(null)}>Ver todos</Button>,
            tone: "neutral",
          };

  const mes = cifrasDeViaticos(deDestino, { puedeAprobar: cfg.canApprove });
  const pie = [
    mes.comprobadoMes > 0 ? `Comprobado en ${mes.mes}: ${dinero(mes.comprobadoMes)}` : null,
    mes.trasladosHoy > 0 ? `Pasajes de traslados hoy: ${dinero(mes.pasajesHoy)}` : null,
    items.length >= RECIENTES ? `Aquí están los ${RECIENTES} más recientes y todo lo que sigue abierto; lo cerrado de antes, en Reportes` : null,
  ].filter(Boolean);

  const lista = (
    <>
      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : null}
      <div className={enPanel ? s.bandeja : s.contenido}>
        <ListCard
          listLabel="Lista de viáticos"
          toolbar={
            items.length > 0 ? (
              <ModuleToolbar
                search={<SearchInput aria-label="Buscar viático o persona" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar viático o persona" />}
                chips={
                  veTodo ? (
                    <FilterChips ariaLabel="A qué se carga">
                      {DESTINOS.map((d) => (
                        <FilterChip key={d.id} active={destino === d.id} onClick={() => setDestino(d.id)}>
                          {d.label}
                        </FilterChip>
                      ))}
                    </FilterChips>
                  ) : undefined
                }
              />
            ) : undefined
          }
          empty={!primeraCarga && filas.length === 0 && !(error && items.length === 0)}
          emptyState={vacio}
        >
          {primeraCarga ? (
            <div className={s.cargando} role="status" aria-live="polite">
              <SkeletonRows rows={5} label="Cargando viáticos" />
            </div>
          ) : filas.length > 0 ? (
            <>
              <ListaBandeja filas={filas} elegido={enPanel?.id ?? null} quien={quien} onElegir={(v) => setElegidoId(v.id)} />
              <div className={s.pieDeLista}>
                <p>{pie.join(" · ")}</p>
                {actualizar}
                <ListExportActions onExcel={exportar} excelDisabled={filas.length === 0} />
              </div>
            </>
          ) : null}
        </ListCard>
        {enPanel ? <div className={s.bandejaPanel}>{detalle(enPanel)}</div> : null}
      </div>
    </>
  );

  return (
    <FinanceModuleShell
      variant="flat"
      eyebrow="Finanzas"
      title={cfg.title}
      subtitle={cfg.subtitle}
      actions={
        cfg.canCreate || puedeAsignar ? (
          <>
            {cfg.canCreate ? (
              <Button variant={puedeAsignar ? "secondary" : "primary"} iconStart={<AddRoundedIcon />} onClick={() => setPidiendo({ viatico: null })}>
                Solicitar viático
              </Button>
            ) : null}
            {puedeAsignar ? (
              <Button variant="primary" iconStart={<GroupAddOutlinedIcon />} onClick={() => setAsignando(true)}>
                Asignar viático
              </Button>
            ) : null}
          </>
        ) : undefined
      }
      kpis={
        vista === "solicitudes" && (items.length > 0 || saldo) ? (
          <div className={s.cabecera}>
            {saldo ? (
              <StatRow variant="strip" ariaLabel="Tu saldo de viáticos">
                {cifrasDeMiSaldo(saldo).map(({ clave, ...c }) => (
                  <Stat key={clave} {...c} />
                ))}
              </StatRow>
            ) : null}
            {items.length > 0 ? <PasosViaticos pasos={pasos} elegido={pasoActual} onElegir={setPaso} /> : null}
          </div>
        ) : undefined
      }
      tabs={[
        { id: "solicitudes", label: "Solicitudes" },
        ...(conFacturas ? [{ id: "facturar", label: "Por facturar" }] : []),
        { id: "reportes", label: "Reportes" },
      ]}
      activeTab={vista}
      onTabChange={(id) => setVista(id as Vista)}
    >
      {vista === "facturar" && conFacturas ? <TicketsPorFacturar token={token || null} /> : vista === "reportes" && token ? (
        <ReportesViaticos
          token={token}
          conComprobado={conFacturas}
          onVerPaso={(p) => {
            setPaso(p);
            setVista("solicitudes");
          }}
        />
      ) : lista}

      <Modal
        open={!dosColumnas && elegido !== null}
        onClose={() => {
          setElegidoId(null);
          void cargar();
        }}
        title={elegido ? folioViatico(elegido.id) : undefined}
        maxWidth={560}
      >
        {elegido ? detalle(elegido) : null}
      </Modal>

      {pidiendo && user?.id != null ? (
        <FormularioViatico
          token={token}
          usuarioId={user.id}
          viatico={pidiendo.viatico}
          conCamara={!dosColumnas}
          onCerrar={() => setPidiendo(null)}
          onListo={(guardado) => {
            const nuevo = !pidiendo.viatico;
            setPidiendo(null);
            void cargar();
            if (!nuevo) {
              toast.success("Viático actualizado");
            } else if (guardado?.id) {
              // «Deshacer» de 5 s: a quien firma le avisamos hasta que pasa el plazo.
              const id = Number(guardado.id);
              avisoDeshacer({ mensaje: "Solicitud de viático enviada", deshacer: () => deshacerAlta(token, "viatico", id), alDeshacer: () => void cargar() });
            } else {
              toast.success("Solicitud enviada");
            }
          }}
        />
      ) : null}
      {asignando ? <AsignarViatico token={token} onCerrar={() => setAsignando(false)} onListo={() => void cargar()} /> : null}
      {revisando ? (
        <RevisarViatico
          key={revisando.viatico.id}
          token={token}
          viatico={revisando.viatico}
          empiezaEn={revisando.empiezaEn}
          onCerrar={() => setRevisando(null)}
          onListo={() => void cargar()}
        />
      ) : null}
      <PedirTexto estado={pedirTexto} onCerrar={() => setPedirTexto(null)} />
    </FinanceModuleShell>
  );
}
