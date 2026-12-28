"use client";

import { useEffect, useState, useCallback, useDeferredValue, useMemo, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import AddOutlined from "@mui/icons-material/AddOutlined";
import MoreHorizOutlined from "@mui/icons-material/MoreHorizOutlined";
import RefreshOutlined from "@mui/icons-material/RefreshOutlined";
import WarehouseOutlined from "@mui/icons-material/WarehouseOutlined";
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined";
import PictureAsPdfOutlined from "@mui/icons-material/PictureAsPdfOutlined";
import HistoryOutlined from "@mui/icons-material/HistoryOutlined";
import EditOutlined from "@mui/icons-material/EditOutlined";
import CategoryOutlined from "@mui/icons-material/CategoryOutlined";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import ReportProblemOutlined from "@mui/icons-material/ReportProblemOutlined";
import TrendingDownOutlined from "@mui/icons-material/TrendingDownOutlined";
import PaidOutlined from "@mui/icons-material/PaidOutlined";
import EventBusyOutlined from "@mui/icons-material/EventBusyOutlined";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import SwapHorizOutlined from "@mui/icons-material/SwapHorizOutlined";
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import Modal from "@/components/ui/Modal";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import ContextRail from "@/components/ui/ContextRail";
import { Money } from "@/components/ui/DataTable";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHead,
  DataTable,
  DateInput,
  EvidenceGallery,
  EvidencePhoto,
  Field,
  FieldGrid,
  FilterChip,
  FilterChips,
  FormSection,
  Input,
  LinkButton,
  ListFooter,
  ModulePage,
  ModuleToolbar,
  PageHead,
  PersonCell,
  Progress,
  SearchInput,
  Select,
  SkeletonRows,
  Stat,
  StatRow,
  Tabs,
  Textarea,
  type Column,
  type TabItem,
} from "@/components/base";
import { CeldaExistencia, CeldaProducto, claseMono } from "@/components/almacen/PiezasAlmacen";
import ArticuloDialog, { type ProductoEditable } from "@/components/almacen/ArticuloDialog";
import { IconoTipoArticulo } from "@/components/almacen/TipoArticulo";
import { useEmpaquesDeArticulos } from "@/components/almacen/useEmpaquesDeArticulos";
import { useUser } from "@/components/UserContext";
import {
  empaqueDeProducto,
  etiquetaTipoArticulo,
  existenciaCorta,
  metaTipoArticulo,
  normalizarTipoArticulo,
  unidadDeArticulo,
  type EmpaqueBase,
  type TipoArticulo,
} from "@/lib/tipos-articulo";
import type { ArticuloGuardado } from "@/lib/almacen-api";
import { permisosDeAlmacen } from "@/lib/almacen-access";
import { Desplegable, OpcionDeMenu } from "@/components/cotizaciones/desplegable";
import { ALMACEN_PATH, HERRAMIENTAS_PATH } from "@/lib/recursos-core";
import {
  listStockLevels,
  mapStockLevelToRow,
  updateStockLevelConfig,
  listWarehouses,
  type AlmacenFila,
  listCatalogProducts,
  createStockMovement,
  listStockMovements,
  downloadStockMovementsPdf,
  downloadStockMovementSlipPdf,
  listLots,
  createLot,
  updateLot,
  deleteLot,
  getStockValuation,
  getInventoryInsights,
  getCycleCount,
  listCycleCounts,
  scheduleCycleCount,
  recordCycleCountItems,
  closeCycleCount,
  cancelCycleCount,
  listReservations,
  createReservation,
  releaseReservation,
  stockMovementDocumentLabel,
  stockMovementBalanceLabel,
  agregarEvidenciaMovimiento,
  evidenciaDeSalida,
  listarActividadesDeReceptor,
  listarReceptores,
  seriesDeTexto,
  MAX_FOTOS_MOVIMIENTO,
  type ActividadDeReceptor,
  type ReceptorDeMaterial,
  type StockMovementRow,
  type LotRow,
  type ValuationRow,
  type InventoryInsights,
  type CycleCountRow,
  type StockReservationRow,
  type ProductoDeCatalogo,
} from "@/lib/stock-api";
import { formatApiError, errorSeguidoDe } from "@/lib/erp-api";
import { rotuloDeApoyo, useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { borrarArticuloDefinitivo, crearEmpaque, listarEmpaques, type Empaque } from "@/lib/almacen-api";
import { puedeBorrarDefinitivo } from "@/lib/borrado-definitivo";
import DeleteForeverOutlined from "@mui/icons-material/DeleteForeverOutlined";
import { etiquetaCantidad, previsualizarConversion } from "@/lib/empaque";
import { toast } from "@/components/Toast";
import { SelectorFotos } from "@/components/herramientas/EvidenciaPrestamo";
import { resolveAssetUrl } from "@/lib/evidence-display";
import { exportToExcel } from "@/lib/export-excel";
import { cantidad, fechaCorta, fechaHoraCorta } from "@/lib/recursos-ui";
import {
  CYCLE_COUNT_STATUS_LABEL,
  MOVEMENT_TYPE_LABEL,
  NIVEL_STOCK,
  RESERVATION_STATUS_LABEL,
  TONO_DE_VARIANTE,
  diasParaCaducar,
  etiquetaMovimiento,
  nivelStock,
  varianteConteo,
  varianteMovimiento,
} from "./almacen-etiquetas";
import type { TrazaProducto } from "./HistorialProducto";
import s from "./almacen.module.css";
import { contar } from "@/lib/plural";

// Se bajan solo cuando se abren: el resumen trae gráficas y el historial es un panel aparte.
const InteligenciaInventario = dynamic(() => import("./InteligenciaInventario"), {
  ssr: false,
  loading: () => <SkeletonRows rows={6} label="Cargando resumen" />,
});
const HistorialProducto = dynamic(() => import("./HistorialProducto"), { ssr: false });

/**
 * Fila de stock; `foto` llega cuando la API de niveles trae la imagen del producto.
 * `tipo` y `empaque` (07-10-2026) cuando los trae; `empaque` undefined = no se sabe aún
 * (se pide aparte), null = no tiene.
 */
type StockRow = ReturnType<typeof mapStockLevelToRow> & {
  foto?: string | null;
  tipo?: TipoArticulo | null;
  empaque?: EmpaqueBase | null;
  unidadBase?: string | null;
};

const TABS = [
  { key: "dashboard", label: "Resumen" },
  { key: "inventario", label: "Inventario" },
  { key: "movimientos", label: "Movimientos" },
  { key: "lotes", label: "Lotes y caducidad" },
  { key: "valuacion", label: "Valuación" },
  { key: "conteos", label: "Conteos y reservas" },
] as const;

type TabKey = (typeof TABS)[number]["key"];
/** Las vistas que sabe pintar esta pantalla. La landing de Core (`/erp/almacen`) elige cuáles monta. */
export type WarehouseView = TabKey;

const ICONO_VISTA: Record<TabKey, TabItem<TabKey>["icon"]> = {
  dashboard: InsightsOutlined,
  inventario: Inventory2Outlined,
  movimientos: SwapHorizOutlined,
  lotes: EventBusyOutlined,
  valuacion: PaidOutlined,
  conteos: FactCheckOutlined,
};

type TipoMovimiento = "RECEIPT" | "DISPATCH" | "TRANSFER" | "ADJUSTMENT" | "ADJUSTMENT_OUT" | "RETURN";

const MOVIMIENTO_VACIO = {
  type: "RECEIPT" as TipoMovimiento,
  productId: "",
  warehouseId: "",
  toWarehouseId: "",
  quantity: 1,
  unitCost: "",
  reference: "",
  notes: "",
  /** Presentación en que se captura («Caja»). Vacío = unidad base. */
  packagingId: "",
  /** Salida: quién recibe el material, a qué actividad se carga y la serie de cada pieza. */
  recibidoPorId: "",
  activityId: "",
  series: "",
};

const TITULO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  RECEIPT: "Entrada de inventario",
  DISPATCH: "Salida de inventario",
  TRANSFER: "Traspaso entre almacenes",
  RETURN: "Devolución a almacén",
  ADJUSTMENT: "Ajuste de inventario (alta)",
  ADJUSTMENT_OUT: "Ajuste de inventario (baja)",
};

const LOTE_VACIO = { lotNumber: "", productId: "", expirationDate: "", manufacturingDate: "", notes: "" };

/** Grupo con título dentro de un diálogo: el formulario se lee por partes. */
function Grupo({ titulo, paso, children }: { titulo: string; paso: number; children: ReactNode }) {
  return (
    <fieldset className={s.grupo}>
      <legend className={s.grupoTitulo}>
        <span className={s.grupoPaso} aria-hidden="true">
          {paso}
        </span>
        {titulo}
      </legend>
      <FieldGrid>{children}</FieldGrid>
    </fieldset>
  );
}

/** Nombre del producto en dos renglones (nombre + SKU), sin foto: listas secundarias. */
function NombreProducto({ nombre, meta }: { nombre: ReactNode; meta?: ReactNode }) {
  return (
    <span className={s.doble}>
      <span className={s.fuerte}>{nombre}</span>
      {meta ? <span className={s.tenue}>{meta}</span> : null}
    </span>
  );
}

const sinDato = <span className={s.vacio}>—</span>;

export function VistaAlmacen({
  embedded,
}: {
  /**
   * Montada dentro de otra pantalla (la landing `/erp/almacen`), que manda en la vista y en el
   * buscador. Sin encabezado ni pestañas propias: sus acciones van a `slotAcciones`, junto al título.
   */
  embedded?: {
    views: readonly WarehouseView[];
    vista?: WarehouseView;
    /** Ir a otra vista desde adentro (una cifra que abre su lista): la cambia la pantalla que la monta. */
    onVista?: (vista: WarehouseView) => void;
    busqueda?: string;
    onLimpiarBusqueda?: () => void;
    onFilasBuscadas?: (filas: number) => void;
    slotAcciones?: HTMLElement | null;
    /** Lo que la pantalla que la monta pide abrir: capturar un movimiento, un conteo o programar uno. */
    abrir?: { que: "movimiento" | "conteo" | "programar"; id?: number; vez: number } | null;
    onAbierto?: () => void;
    /** Cambió algo que la pantalla cuenta (existencias, conteos): que recargue sus cifras. */
    onCambio?: () => void;
  };
} = {}) {
  const { user } = useUser();
  // Los botones salen de los permisos que manda la API: por rol se colaban acciones que contestaban 403.
  const puede = useMemo(() => permisosDeAlmacen(user), [user]);
  const token = user?.token ?? "";
  const avisarCambio = embedded?.onCambio;
  const router = useRouter();
  // Montada en Core (`/erp/almacen`) o en su ruta vieja (`/erp/warehouse`): los enlaces siguen a la página.
  const pathname = usePathname() ?? "";
  const enCore = pathname === ALMACEN_PATH || pathname.startsWith(`${ALMACEN_PATH}/`);
  const almacenBase = enCore ? ALMACEN_PATH : "/erp/warehouse";
  // Los avisos traen `?productId=` o `?movementId=`: se leen de la URL al montar.
  const [productFilter, setProductFilter] = useState<string | null>(null);
  const [movementId, setMovementId] = useState<string | null>(null);

  const [items, setItems] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [cargadoUnaVez, setCargadoUnaVez] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const busqueda = useDeferredValue(embedded?.busqueda ?? searchQ);
  const [filterEstado, setFilterEstado] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<StockRow | null>(null);
  const [minimo, setMinimo] = useState(5);
  const [savingMinimo, setSavingMinimo] = useState(false);
  // Catálogo y almacenes alimentan el formulario de movimiento: si no cargan, se dice (no «no hay»).
  const catalogo = useListaDeApoyo<ProductoDeCatalogo>(token || null, () => listCatalogProducts(token), "los productos");
  const products = catalogo.lista;
  // Alta / edición de artículo con su tipo (Equipo, Consumible, Por medida).
  const puedeEditarCatalogo = puede.catalogo;
  const [articulo, setArticulo] = useState<{ producto: ProductoEditable | null; empaque?: EmpaqueBase | null } | null>(null);
  const almacenes = useListaDeApoyo<AlmacenFila>(token || null, () => listWarehouses(token), "los almacenes");
  const warehouses = almacenes.lista;
  const loadWarehouses = almacenes.recargar;
  const [showMovementForm, setShowMovementForm] = useState(false);
  const [movement, setMovement] = useState({ ...MOVIMIENTO_VACIO });
  // Norma de empaque del producto elegido: se captura en cajas y se guarda en piezas.
  const [empaques, setEmpaques] = useState<Empaque[]>([]);
  const [nuevoEmpaque, setNuevoEmpaque] = useState<{ nombre: string; piezas: string } | null>(null);
  const [guardandoEmpaque, setGuardandoEmpaque] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingMovement, setSavingMovement] = useState(false);
  // Evidencia de la salida (Adam 21-11): fotos, quién recibe y a qué actividad se carga.
  const [movFotos, setMovFotos] = useState<File[]>([]);
  const [receptores, setReceptores] = useState<ReceptorDeMaterial[]>([]);
  const [actividadesReceptor, setActividadesReceptor] = useState<ActividadDeReceptor[]>([]);
  const [verEvidencia, setVerEvidencia] = useState<StockMovementRow | null>(null);
  const [fotosNuevas, setFotosNuevas] = useState<File[]>([]);
  const [subiendoEvidencia, setSubiendoEvidencia] = useState(false);
  const [showWarehouseForm, setShowWarehouseForm] = useState(false);
  const [warehouseForm, setWarehouseForm] = useState({ name: "", code: "", address: "", city: "" });
  /** El almacén que se corrige; vacío es un alta. */
  const [almacenAbierto, setAlmacenAbierto] = useState("");
  const [savingWarehouse, setSavingWarehouse] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);

  const [tabPropia, setTab] = useState<TabKey>(() => embedded?.views?.[0] ?? "inventario");
  const tab = embedded?.vista ?? tabPropia;
  const [insights, setInsights] = useState<InventoryInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);

  const [movements, setMovements] = useState<StockMovementRow[]>([]);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [movementTypeFilter, setMovementTypeFilter] = useState("");
  const [movementWarehouseFilter, setMovementWarehouseFilter] = useState("");
  const [movementProductFilter, setMovementProductFilter] = useState("");
  const [movementFromDate, setMovementFromDate] = useState("");
  const [movementToDate, setMovementToDate] = useState("");
  const [productTrace, setProductTrace] = useState<TrazaProducto | null>(null);
  const [productTraceLoading, setProductTraceLoading] = useState(false);

  const [lots, setLots] = useState<LotRow[]>([]);
  const [lotsLoading, setLotsLoading] = useState(false);
  const [showLotForm, setShowLotForm] = useState(false);
  const [lotForm, setLotForm] = useState({ ...LOTE_VACIO });
  /** El lote que se corrige; sin él, el formulario es un alta. */
  const [loteAbierto, setLoteAbierto] = useState<LotRow | null>(null);
  const [savingLot, setSavingLot] = useState(false);
  const [lotSaveErr, setLotSaveErr] = useState<string | null>(null);

  const [valuation, setValuation] = useState<ValuationRow[]>([]);
  const [valuationLoading, setValuationLoading] = useState(false);
  const [valuationWarehouseFilter, setValuationWarehouseFilter] = useState("");

  const [cycleCounts, setCycleCounts] = useState<CycleCountRow[]>([]);
  const [cycleCountsLoading, setCycleCountsLoading] = useState(false);
  const [showScheduleForm, setShowScheduleForm] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({ warehouseId: "", scheduledFor: "", notes: "" });
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [activeCount, setActiveCount] = useState<CycleCountRow | null>(null);
  const [errorConteo, setErrorConteo] = useState<string | null>(null);
  const [captureQty, setCaptureQty] = useState<Record<number, string>>({});
  const [savingCapture, setSavingCapture] = useState(false);
  const [closingCount, setClosingCount] = useState(false);

  const [reservations, setReservations] = useState<StockReservationRow[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(false);
  const [showReservationForm, setShowReservationForm] = useState(false);
  const [reservationForm, setReservationForm] = useState({ productId: "", warehouseId: "", quantity: 1, reason: "", expiresAt: "" });
  const [savingReservation, setSavingReservation] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // `?producto=` es el que manda la búsqueda rápida; `?productId=`, los avisos.
    const pid = params.get("productId") ?? params.get("producto");
    setProductFilter(pid);
    setMovementId(params.get("movementId"));
    if (pid) setMovementProductFilter(pid);
  }, [pathname]);

  /** Quita `?productId=` / `?movementId=` sin recargar la pantalla. */
  const limpiarFiltroUrl = (query = "") => {
    setProductFilter(null);
    setMovementId(null);
    router.replace(`${almacenBase}${query}`, { scroll: false });
  };

  const elegirAlmacen = (id: string) => {
    const a = warehouses.find((w) => String(w.id) === id);
    setAlmacenAbierto(a ? id : "");
    setWarehouseForm({ name: a?.name ?? "", code: a?.code ?? "", address: a?.address ?? "", city: a?.city ?? "" });
  };

  const createWarehouse = async () => {
    if (!token || !warehouseForm.name.trim()) return;
    setSavingWarehouse(true);
    try {
      const { buildApiUrl } = await import("@/lib/api-base");
      const res = await fetch(buildApiUrl(almacenAbierto ? `warehouse/${almacenAbierto}` : "warehouse"), {
        method: almacenAbierto ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: warehouseForm.name.trim(),
          code: warehouseForm.code.trim() || warehouseForm.name.trim().toUpperCase().slice(0, 6).replace(/\s/g, "-"),
          // Al corregir, vacío viaja vacío: así se quita una dirección que ya no es.
          address: warehouseForm.address.trim() || (almacenAbierto ? "" : undefined),
          city: warehouseForm.city.trim() || (almacenAbierto ? "" : undefined),
        }),
      });
      if (!res.ok) throw new Error(await res.text().catch(() => ""));
      toast.success(`Almacén «${warehouseForm.name.trim()}» ${almacenAbierto ? "corregido" : "creado"}`);
      setShowWarehouseForm(false);
      elegirAlmacen("");
      void loadWarehouses();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar el almacén"));
    } finally {
      setSavingWarehouse(false);
    }
  };

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setLoadError(null);
    try {
      const levels = await listStockLevels(token);
      setItems(
        levels.map((level) => ({
          ...mapStockLevelToRow(level),
          foto: (level.product as { imageUrl?: string | null } | null | undefined)?.imageUrl ?? null,
          tipo: normalizarTipoArticulo(level.product?.tipoArticulo),
          empaque: Array.isArray(level.product?.packagings) ? empaqueDeProducto(level.product) : undefined,
          unidadBase: level.product?.unitName ?? null,
        })),
      );
      setCargadoUnaVez(true);
    } catch (e) {
      // Un refresco fallido deja a la vista lo que ya estaba cargado.
      setLoadError(formatApiError(e, "No se pudo cargar el inventario"));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // Tipo de cada fila: el que trae la existencia o, si la API de niveles aún no lo manda,
  // el del catálogo. El empaque de consumibles y material por medida se pide aparte si falta.
  const tipoPorProducto = useMemo(
    () => new Map(products.map((p) => [p.id, normalizarTipoArticulo(p.tipoArticulo)])),
    [products],
  );
  const tipoDe = useCallback(
    (r: StockRow): TipoArticulo | null => r.tipo ?? (r.productId ? (tipoPorProducto.get(r.productId) ?? null) : null),
    [tipoPorProducto],
  );
  const idsSinEmpaque = useMemo(
    () =>
      items
        .filter((r) => r.productId && r.empaque === undefined && metaTipoArticulo(tipoDe(r))?.empaque)
        .map((r) => r.productId as number),
    [items, tipoDe],
  );
  const { empaques: empaquesPedidos, olvidar: olvidarEmpaque } = useEmpaquesDeArticulos(token, idsSinEmpaque);
  const empaqueDe = (r: StockRow): EmpaqueBase | null =>
    r.empaque !== undefined ? r.empaque : r.productId ? (empaquesPedidos.get(r.productId) ?? null) : null;
  const categoriasConocidas = useMemo(() => {
    const todas = new Set<string>();
    for (const p of products) if (p.category?.trim()) todas.add(p.category.trim());
    for (const r of items) if (r.categoria && r.categoria !== "—") todas.add(r.categoria);
    return [...todas].sort((a, b) => a.localeCompare(b, "es"));
  }, [products, items]);

  /** Tras dar de alta un artículo se propone su primera entrada; tras editarlo, se recarga. */
  const alGuardarArticulo = async (guardado: ArticuloGuardado, modo: "alta" | "editar") => {
    setArticulo(null);
    olvidarEmpaque(guardado.id);
    void catalogo.recargar();
    void load();
    if (modo === "alta" && puede.mover) {
      setMovement({ ...MOVIMIENTO_VACIO, productId: String(guardado.id) });
      setMovFotos([]);
      setShowMovementForm(true);
    }
  };

  const vistasVisibles = useMemo(
    () => (embedded?.views ? TABS.filter((t) => embedded.views.includes(t.key)) : [...TABS]),
    [embedded?.views],
  );

  useEffect(() => {
    // Un aviso apunta a un movimiento: solo salta a esa vista si está montada aquí.
    if (movementId && vistasVisibles.some((t) => t.key === "movimientos")) setTab("movimientos");
  }, [movementId, vistasVisibles]);

  // Presentaciones del producto elegido en el formulario de movimiento.
  useEffect(() => {
    const productId = Number(movement.productId);
    if (!token || !Number.isFinite(productId) || productId <= 0) {
      setEmpaques([]);
      return;
    }
    let vigente = true;
    setNuevoEmpaque(null);
    void listarEmpaques(token, productId)
      .then((res) => {
        if (vigente) setEmpaques(res);
      })
      .catch(() => {
        if (vigente) setEmpaques([]);
      });
    return () => {
      vigente = false;
    };
  }, [token, movement.productId]);

  /** Alta rápida de presentación: se descubre aquí, cuando el producto no la tiene. */
  const guardarEmpaque = async () => {
    const productId = Number(movement.productId);
    if (!token || !nuevoEmpaque || !(productId > 0)) return;
    const nombre = nuevoEmpaque.nombre.trim();
    const piezas = Number(nuevoEmpaque.piezas);
    if (!nombre || !Number.isFinite(piezas) || piezas <= 0) {
      toast.error("Escribe el nombre y cuántas piezas trae");
      return;
    }
    setGuardandoEmpaque(true);
    try {
      const creado = await crearEmpaque(token, productId, { nombre, piezasPorUnidad: piezas });
      setEmpaques((prev) => [...prev, creado]);
      setMovement((m) => ({ ...m, packagingId: String(creado.id) }));
      setNuevoEmpaque(null);
      toast.success(`Presentación «${nombre}» registrada`);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar la presentación"));
    } finally {
      setGuardandoEmpaque(false);
    }
  };

  const visibleMovements = useMemo(() => {
    if (!movementId) return movements;
    const target = Number(movementId);
    if (!Number.isFinite(target)) return movements;
    return [...movements].sort((a, b) => {
      if (a.id === target) return -1;
      if (b.id === target) return 1;
      return 0;
    });
  }, [movements, movementId]);

  const openProductTrace = useCallback(async (productId: number, sku?: string, name?: string) => {
    if (!token || !productId) return;
    setProductTraceLoading(true);
    setProductTrace({
      productId,
      sku: sku ?? "—",
      name: name ?? "Producto",
      levels: [],
      movements: [],
    });
    try {
      const [levels, movs] = await Promise.all([
        listStockLevels(token).then((rows) =>
          rows.map(mapStockLevelToRow).filter((r) => r.productId === productId),
        ),
        listStockMovements(token, { productId }),
      ]);
      setProductTrace({
        productId,
        sku: levels[0]?.sku ?? sku ?? "—",
        name: levels[0]?.nombre ?? name ?? "Producto",
        levels,
        movements: movs,
      });
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cargar el historial del producto"));
      setProductTrace(null);
    } finally {
      setProductTraceLoading(false);
    }
  }, [token]);

  const cerrarHistorial = useCallback(() => setProductTrace(null), []);

  const loadMovements = useCallback(async () => {
    if (!token) return;
    setMovementsLoading(true);
    try {
      const rows = await listStockMovements(token, {
        type: movementTypeFilter || undefined,
        warehouseId: movementWarehouseFilter ? Number(movementWarehouseFilter) : undefined,
        productId: movementProductFilter ? Number(movementProductFilter) : undefined,
        from: movementFromDate || undefined,
        to: movementToDate ? `${movementToDate}T23:59:59.999` : undefined,
      });
      setMovements(rows);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudieron cargar los movimientos"));
    } finally {
      setMovementsLoading(false);
    }
  }, [token, movementTypeFilter, movementWarehouseFilter, movementProductFilter, movementFromDate, movementToDate]);

  const saveMovement = async () => {
    if (!token || !movement.productId || movement.quantity <= 0) return;
    const esSalida = movement.type === "DISPATCH";
    const series = seriesDeTexto(movement.series);
    const empaqueElegido = empaques.find((e) => String(e.id) === movement.packagingId);
    const piezasDelMovimiento = empaqueElegido ? movement.quantity * Number(empaqueElegido.piezasPorUnidad) : movement.quantity;
    if (esSalida) {
      // Lo que sale del almacén lleva responsable, foto y a qué trabajo se carga (o por qué no).
      if (!movement.recibidoPorId) {
        toast.error("Elige quién recibe el material");
        return;
      }
      if (movFotos.length === 0) {
        toast.error("Toma al menos una foto de lo que sale");
        return;
      }
      if (!movement.activityId && !movement.notes.trim()) {
        toast.error("Liga la salida a una actividad o escribe el motivo");
        return;
      }
    }
    if (series.length > 0 && series.length > Math.ceil(piezasDelMovimiento)) {
      toast.error(`Hay ${contar(series.length, "número de serie", "números de serie")} y el movimiento es de ${contar(cantidad(piezasDelMovimiento), "pieza")}`);
      return;
    }
    if (movement.type === "TRANSFER") {
      if (!movement.warehouseId || !movement.toWarehouseId) return;
      if (movement.warehouseId === movement.toWarehouseId) {
        toast.error("El almacén de origen y el de destino deben ser distintos");
        return;
      }
    } else if (!movement.warehouseId) {
      return;
    }
    setSavingMovement(true);
    try {
      const apiType = movement.type === "ADJUSTMENT_OUT" ? "ADJUSTMENT" : movement.type;
      const payload: Parameters<typeof createStockMovement>[1] = {
        type: apiType,
        productId: Number(movement.productId),
        quantity: movement.quantity,
        unitCost: movement.unitCost ? Number(movement.unitCost) : undefined,
        // Con presentación, la API convierte a unidad base y guarda lo tecleado.
        packagingId: movement.packagingId ? Number(movement.packagingId) : undefined,
        cantidadCapturada: movement.packagingId ? movement.quantity : undefined,
        reference: movement.reference.trim() || undefined,
        notes: movement.notes.trim() || undefined,
        series: series.length ? series : undefined,
        recibidoPorId: esSalida && movement.recibidoPorId ? Number(movement.recibidoPorId) : undefined,
        activityId: esSalida && movement.activityId ? Number(movement.activityId) : undefined,
      };
      if (movement.type === "RECEIPT" || movement.type === "ADJUSTMENT" || movement.type === "RETURN") {
        payload.toWarehouseId = Number(movement.warehouseId);
      } else if (movement.type === "DISPATCH" || movement.type === "ADJUSTMENT_OUT") {
        payload.fromWarehouseId = Number(movement.warehouseId);
      } else if (movement.type === "TRANSFER") {
        payload.fromWarehouseId = Number(movement.warehouseId);
        payload.toWarehouseId = Number(movement.toWarehouseId);
      }
      const creado = await createStockMovement(token, payload);
      // Las fotos van aparte, sobre el movimiento ya registrado: si la subida falla, la salida
      // queda hecha y marcada «Sin foto» para agregarlas desde la lista.
      let fotosPendientes = false;
      if (movFotos.length > 0 && creado?.id) {
        try {
          await agregarEvidenciaMovimiento(token, creado.id, { fotos: movFotos });
        } catch {
          fotosPendientes = true;
        }
      }
      const movedProductId = Number(movement.productId);
      setShowMovementForm(false);
      setMovement({ ...MOVIMIENTO_VACIO });
      setMovFotos([]);
      void load();
      avisarCambio?.();
      if (tab === "movimientos") void loadMovements();
      if (productTrace?.productId === movedProductId) {
        void openProductTrace(movedProductId, productTrace.sku, productTrace.name);
      }
      if (fotosPendientes) {
        toast.warning("Movimiento registrado, pero las fotos no se subieron. Agrégalas desde la lista de movimientos.");
      } else {
        toast.success("Movimiento registrado");
      }
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo registrar el movimiento"));
    } finally {
      setSavingMovement(false);
    }
  };

  // Quién puede recibir: se pide la primera vez que se abre una salida.
  useEffect(() => {
    if (!token || !showMovementForm || movement.type !== "DISPATCH" || receptores.length > 0) return;
    let vigente = true;
    void listarReceptores(token)
      .then((res) => {
        if (vigente) setReceptores(res);
      })
      .catch((e) => toast.error(formatApiError(e, "No se pudo cargar al personal")));
    return () => {
      vigente = false;
    };
  }, [token, showMovementForm, movement.type, receptores.length]);

  // Actividades abiertas de quien recibe: la salida se carga a un trabajo, no «a nadie».
  useEffect(() => {
    const userId = Number(movement.recibidoPorId);
    if (!token || !showMovementForm || !Number.isFinite(userId) || userId <= 0) {
      setActividadesReceptor([]);
      return;
    }
    let vigente = true;
    void listarActividadesDeReceptor(token, userId)
      .then((res) => {
        if (vigente) setActividadesReceptor(res);
      })
      .catch(() => {
        if (vigente) setActividadesReceptor([]);
      });
    return () => {
      vigente = false;
    };
  }, [token, showMovementForm, movement.recibidoPorId]);

  const subirEvidenciaPendiente = async () => {
    if (!token || !verEvidencia || fotosNuevas.length === 0) return;
    setSubiendoEvidencia(true);
    try {
      const res = await agregarEvidenciaMovimiento(token, verEvidencia.id, { fotos: fotosNuevas });
      const fotos = res?.fotos ?? verEvidencia.fotos ?? [];
      setMovements((lista) => lista.map((m) => (m.id === verEvidencia.id ? { ...m, fotos } : m)));
      setVerEvidencia((m) => (m ? { ...m, fotos } : m));
      setFotosNuevas([]);
      toast.success("Fotos agregadas al movimiento");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudieron subir las fotos"));
    } finally {
      setSubiendoEvidencia(false);
    }
  };

  const clearMovementFilters = () => {
    setMovementTypeFilter("");
    setMovementWarehouseFilter("");
    setMovementProductFilter("");
    setMovementFromDate("");
    setMovementToDate("");
  };

  const hasMovementFilters = Boolean(
    movementTypeFilter || movementWarehouseFilter || movementProductFilter || movementFromDate || movementToDate,
  );

  const downloadMovementsPdf = async (opts?: { productId?: number }) => {
    if (!token) return;
    setExportingPdf(true);
    try {
      const forProduct = opts?.productId != null;
      await downloadStockMovementsPdf(token, {
        productId: forProduct ? opts.productId : (movementProductFilter ? Number(movementProductFilter) : undefined),
        warehouseId: forProduct ? undefined : (movementWarehouseFilter ? Number(movementWarehouseFilter) : undefined),
        type: forProduct ? undefined : (movementTypeFilter || undefined),
        from: forProduct ? undefined : (movementFromDate || undefined),
        to: forProduct ? undefined : (movementToDate || undefined),
      });
      toast.success(forProduct ? "Historial del producto descargado" : "Kárdex descargado");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo generar el PDF"));
    } finally {
      setExportingPdf(false);
    }
  };

  const downloadMovementSlip = async (id: number) => {
    if (!token) return;
    try {
      await downloadStockMovementSlipPdf(token, id);
      toast.success("Comprobante descargado");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo generar el comprobante"));
    }
  };

  const openEdit = (row: StockRow) => {
    setEditing(row);
    setMinimo(row.minimo);
  };

  const saveMinimo = async () => {
    if (!token || !editing) return;
    setSavingMinimo(true);
    try {
      await updateStockLevelConfig(token, editing.id, { minStock: minimo, reorderPoint: minimo });
      setItems((prev) => prev.map((i) => (i.id === editing.id ? { ...i, minimo } : i)));
      setEditing(null);
      toast.success("Mínimo actualizado");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo actualizar el mínimo de stock"));
    } finally {
      setSavingMinimo(false);
    }
  };

  const loadLots = useCallback(async () => {
    if (!token) return;
    setLotsLoading(true);
    try {
      setLots(await listLots(token));
    } catch (e) {
      toast.error(formatApiError(e, "No se pudieron cargar los lotes"));
    } finally {
      setLotsLoading(false);
    }
  }, [token]);

  const abrirNuevoLote = () => {
    setLoteAbierto(null);
    setLotForm({ ...LOTE_VACIO });
    setLotSaveErr(null);
    setShowLotForm(true);
  };

  const corregirLote = (l: LotRow) => {
    setLoteAbierto(l);
    setLotForm({
      ...LOTE_VACIO,
      lotNumber: l.lotNumber,
      productId: l.product ? String(l.product.id) : "",
      manufacturingDate: String(l.manufacturingDate ?? "").slice(0, 10),
      expirationDate: String(l.expirationDate ?? "").slice(0, 10),
      notes: l.notes ?? "",
    });
    setLotSaveErr(null);
    setShowLotForm(true);
  };

  const pedirBorrarLote = (l: LotRow) =>
    setConfirmar({
      title: "Borrar lote",
      message: `¿Borrar el lote «${l.lotNumber}»? Se quita de la lista. Si ya tiene movimientos no se puede borrar: corrige sus datos.`,
      confirmLabel: "Borrar",
      fn: async () => {
        if (!token) return;
        try {
          await deleteLot(token, l.id);
          setLots((prev) => prev.filter((x) => x.id !== l.id));
          setShowLotForm(false);
          toast.success("Lote borrado");
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo borrar el lote"));
        }
      },
    });

  const saveLot = async () => {
    if (!token || !lotForm.lotNumber.trim() || !lotForm.productId) {
      setLotSaveErr("Escribe el número de lote y elige el producto.");
      return;
    }
    setSavingLot(true);
    setLotSaveErr(null);
    try {
      if (loteAbierto) {
        const corregido = await updateLot(token, loteAbierto.id, {
          lotNumber: lotForm.lotNumber.trim(),
          productId: Number(lotForm.productId),
          expirationDate: lotForm.expirationDate,
          manufacturingDate: lotForm.manufacturingDate,
          notes: lotForm.notes.trim(),
        });
        setLots((prev) => prev.map((x) => (x.id === corregido.id ? corregido : x)));
        setShowLotForm(false);
        toast.success("Lote corregido");
        return;
      }
      const created = await createLot(token, {
        lotNumber: lotForm.lotNumber.trim(),
        productId: Number(lotForm.productId),
        expirationDate: lotForm.expirationDate || undefined,
        manufacturingDate: lotForm.manufacturingDate || undefined,
        notes: lotForm.notes.trim() || undefined,
      });
      setLots((prev) => [created, ...prev]);
      setShowLotForm(false);
      setLotForm({ ...LOTE_VACIO });
      toast.success("Lote registrado");
    } catch (e) {
      setLotSaveErr(formatApiError(e, "No se pudo guardar el lote"));
    } finally {
      setSavingLot(false);
    }
  };

  const loadValuation = useCallback(async () => {
    if (!token) return;
    setValuationLoading(true);
    try {
      setValuation(await getStockValuation(token, valuationWarehouseFilter ? Number(valuationWarehouseFilter) : undefined));
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cargar la valuación"));
    } finally {
      setValuationLoading(false);
    }
  }, [token, valuationWarehouseFilter]);

  const loadInsights = useCallback(async () => {
    if (!token) return;
    setInsightsLoading(true);
    try {
      setInsights(await getInventoryInsights(token));
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cargar el resumen del inventario"));
    } finally {
      setInsightsLoading(false);
    }
  }, [token]);

  const loadCycleCounts = useCallback(async () => {
    if (!token) return;
    setCycleCountsLoading(true);
    try {
      setCycleCounts(await listCycleCounts(token));
    } catch (e) {
      toast.error(formatApiError(e, "No se pudieron cargar los conteos"));
    } finally {
      setCycleCountsLoading(false);
    }
  }, [token]);

  const loadReservations = useCallback(async () => {
    if (!token) return;
    setReservationsLoading(true);
    try {
      setReservations(await listReservations(token));
    } catch (e) {
      toast.error(formatApiError(e, "No se pudieron cargar las reservas"));
    } finally {
      setReservationsLoading(false);
    }
  }, [token]);

  const submitSchedule = async () => {
    if (!token || !scheduleForm.warehouseId || !scheduleForm.scheduledFor) return;
    setSavingSchedule(true);
    try {
      await scheduleCycleCount(token, {
        warehouseId: Number(scheduleForm.warehouseId),
        scheduledFor: scheduleForm.scheduledFor,
        notes: scheduleForm.notes.trim() || undefined,
      });
      setShowScheduleForm(false);
      setScheduleForm({ warehouseId: "", scheduledFor: "", notes: "" });
      toast.success("Conteo programado");
      void loadCycleCounts();
      avisarCambio?.();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo programar el conteo"));
    } finally {
      setSavingSchedule(false);
    }
  };

  // La lista no trae los renglones del conteo: se piden al abrirlo. Sin esto el panel salía vacío y no se podía contar.
  const openCapture = async (count: CycleCountRow) => {
    setActiveCount({ ...count, items: undefined });
    setCaptureQty({});
    setErrorConteo(null);
    if (!token) return;
    try {
      const detalle = await getCycleCount(token, count.id);
      setActiveCount((abierto) => (abierto?.id === count.id ? detalle : abierto));
      setCaptureQty(
        Object.fromEntries((detalle.items ?? []).map((i) => [i.productId, i.countedQty != null ? String(Number(i.countedQty)) : ""])),
      );
    } catch (e) {
      setErrorConteo(formatApiError(e, "No se pudo abrir el conteo"));
    }
  };

  const cantidadesCapturadas = () =>
    Object.entries(captureQty)
      .filter(([, v]) => v.trim() !== "")
      .map(([productId, v]) => ({ productId: Number(productId), countedQty: Number(v) }));

  const submitCapture = async () => {
    if (!token || !activeCount) return;
    const capturados = cantidadesCapturadas();
    if (!capturados.length) {
      toast.error("Escribe al menos una cantidad contada");
      return;
    }
    setSavingCapture(true);
    try {
      const updated = await recordCycleCountItems(token, activeCount.id, capturados);
      setActiveCount(updated);
      toast.success("Captura guardada");
      void loadCycleCounts();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar la captura"));
    } finally {
      setSavingCapture(false);
    }
  };

  const submitCloseCount = async () => {
    if (!token || !activeCount) return;
    setClosingCount(true);
    try {
      // Lo escrito y no guardado también cuenta: cerrar sin guardarlo ajustaba el stock con lo de antes.
      const capturados = cantidadesCapturadas();
      if (capturados.length) await recordCycleCountItems(token, activeCount.id, capturados);
      await closeCycleCount(token, activeCount.id);
      toast.success("Conteo cerrado: las diferencias ya se ajustaron en el stock");
      setActiveCount(null);
      void loadCycleCounts();
      void load();
      avisarCambio?.();
      if (tab === "dashboard") void loadInsights();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cerrar el conteo"));
    } finally {
      setClosingCount(false);
    }
  };

  const pedirCerrarConteo = () => {
    const sinContar = (activeCount?.items ?? []).filter((i) => !(captureQty[i.productId] ?? "").trim()).length;
    const pendientes = sinContar === 0 ? "" : sinContar === 1 ? " Falta 1 artículo por contar: se queda como está." : ` Faltan ${sinContar} artículos por contar: se quedan como están.`;
    setConfirmar({
      title: "Cerrar conteo",
      message: `Las diferencias entre lo contado y el sistema se ajustarán en el stock.${pendientes} Esto no se puede deshacer.`,
      confirmLabel: "Cerrar y ajustar",
      danger: false,
      fn: submitCloseCount,
    });
  };

  // Borrar el artículo para siempre: solo el nivel alto (Adam, 20-12-2026). Quien opera el almacén
  // registra entradas y salidas; no borra.
  const puedeBorrarArticulos = puedeBorrarDefinitivo(user);
  const pedirBorrarArticulo = (r: StockRow) =>
    setConfirmar({
      title: "Borrar artículo para siempre",
      message: `¿Borrar «${r.nombre}» del almacén? Se van su existencia, sus lotes y todos sus movimientos, sin forma de recuperarlos. Para corregir una cantidad registra una entrada o salida.`,
      confirmLabel: "Borrar para siempre",
      fn: async () => {
        if (!token || !r.productId) return;
        try {
          const res = await borrarArticuloDefinitivo(token, r.productId);
          toast.success(res?.mensaje ?? "Artículo borrado");
          refrescar();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo borrar el artículo"));
        }
      },
    });

  const pedirCancelarConteo = (count: CycleCountRow) =>
    setConfirmar({
      title: "Cancelar conteo",
      message: `¿Cancelar el conteo ${count.countNumber}? Lo capturado se descarta y el stock no cambia.`,
      confirmLabel: "Cancelar conteo",
      fn: async () => {
        if (!token) return;
        try {
          await cancelCycleCount(token, count.id);
          void loadCycleCounts();
          avisarCambio?.();
          if (activeCount?.id === count.id) setActiveCount(null);
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo cancelar el conteo"));
        }
      },
    });

  const submitReservation = async () => {
    if (!token || !reservationForm.productId || !reservationForm.warehouseId || !reservationForm.reason.trim()) return;
    setSavingReservation(true);
    try {
      await createReservation(token, {
        productId: Number(reservationForm.productId),
        warehouseId: Number(reservationForm.warehouseId),
        quantity: reservationForm.quantity,
        reason: reservationForm.reason.trim(),
        expiresAt: reservationForm.expiresAt || undefined,
      });
      setShowReservationForm(false);
      setReservationForm({ productId: "", warehouseId: "", quantity: 1, reason: "", expiresAt: "" });
      toast.success("Stock reservado");
      void loadReservations();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo crear la reserva"));
    } finally {
      setSavingReservation(false);
    }
  };

  const pedirLiberarReserva = (r: StockReservationRow) =>
    setConfirmar({
      title: "Liberar reserva",
      message: `Se devuelven ${cantidad(r.quantity)} de «${r.product?.name ?? "este producto"}» al stock disponible.`,
      confirmLabel: "Liberar",
      danger: false,
      fn: async () => {
        if (!token) return;
        try {
          await releaseReservation(token, r.id);
          void loadReservations();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo liberar la reserva"));
        }
      },
    });

  useEffect(() => {
    if (tab === "dashboard") void loadInsights();
  }, [tab, loadInsights]);

  useEffect(() => {
    if (tab === "movimientos") void loadMovements();
  }, [tab, loadMovements]);

  useEffect(() => {
    if (tab === "lotes") void loadLots();
  }, [tab, loadLots]);

  useEffect(() => {
    if (tab === "valuacion") void loadValuation();
  }, [tab, loadValuation]);

  useEffect(() => {
    if (tab === "conteos") {
      void loadCycleCounts();
      void loadReservations();
    }
  }, [tab, loadCycleCounts, loadReservations]);

  // Lo que pide la pantalla que la monta: se atiende una vez por petición, ya con lo que haga falta cargado.
  const abrir = embedded?.abrir ?? null;
  const onAbierto = embedded?.onAbierto;
  const atendida = useRef(0);
  useEffect(() => {
    if (!abrir || atendida.current === abrir.vez) return;
    if (abrir.que === "conteo") {
      if (tab !== "conteos") return;
      const conteo = cycleCounts.find((c) => c.id === abrir.id);
      if (!conteo) return;
      void openCapture(conteo);
    } else if (abrir.que === "programar") setShowScheduleForm(true);
    else setShowMovementForm(true);
    atendida.current = abrir.vez;
    onAbierto?.();
  }, [abrir, cycleCounts, tab, onAbierto]);

  /** «Actualizar» recarga el stock y la vista abierta, no solo el stock. */
  const refrescar = () => {
    void load();
    if (tab === "dashboard") void loadInsights();
    else if (tab === "movimientos") void loadMovements();
    else if (tab === "lotes") void loadLots();
    else if (tab === "valuacion") void loadValuation();
    else if (tab === "conteos") {
      void loadCycleCounts();
      void loadReservations();
    }
  };

  const resumen = useMemo(() => {
    let sinStock = 0;
    let bajoMinimo = 0;
    let valorTotal = 0;
    const porCategoria: Record<string, number> = {};
    for (const row of items) {
      const nivel = nivelStock(row.existencia, row.minimo);
      if (nivel === "agotado") sinStock += 1;
      else if (nivel === "bajo") bajoMinimo += 1;
      valorTotal += row.existencia * row.costo;
      const cat = row.categoria || "Sin categoría";
      porCategoria[cat] = (porCategoria[cat] ?? 0) + 1;
    }
    // «—» es la categoría que pone la API cuando no la manda: no es un dato que graficar.
    const categorias = Object.entries(porCategoria)
      .filter(([cat]) => cat !== "—")
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    return { sinStock, bajoMinimo, valorTotal, categorias };
  }, [items]);

  /** Lo que queda tras el aviso (`?productId=`) y la búsqueda: sobre esto cuentan los chips. */
  const filasBuscadas = useMemo(() => {
    let rows = items;
    if (productFilter) {
      const pid = Number(productFilter);
      if (!Number.isNaN(pid)) rows = rows.filter((r) => r.productId === pid);
    }
    const q = busqueda.trim().toLowerCase();
    if (q) {
      rows = rows.filter((r) =>
        (r.nombre ?? "").toLowerCase().includes(q) ||
        (r.sku ?? "").toLowerCase().includes(q) ||
        (r.categoria ?? "").toLowerCase().includes(q) ||
        (tipoDe(r) ? etiquetaTipoArticulo(tipoDe(r)).toLowerCase().includes(q) : false)
      );
    }
    return rows;
  }, [items, productFilter, busqueda, tipoDe]);

  const avisarFilas = embedded?.onFilasBuscadas;
  useEffect(() => {
    avisarFilas?.(filasBuscadas.length);
  }, [avisarFilas, filasBuscadas.length]);

  const conteoEstado = useMemo(() => {
    let agotado = 0;
    let bajo = 0;
    let ok = 0;
    for (const r of filasBuscadas) {
      const nivel = nivelStock(r.existencia, r.minimo);
      if (nivel === "agotado") agotado += 1;
      else if (nivel === "bajo") bajo += 1;
      if (r.existencia >= r.minimo) ok += 1;
    }
    return { agotado, bajo, ok };
  }, [filasBuscadas]);

  const visibleItems = useMemo(() => {
    const rows = filasBuscadas;
    if (filterEstado === "sin_stock") return rows.filter((r) => nivelStock(r.existencia, r.minimo) === "agotado");
    if (filterEstado === "bajo_minimo") return rows.filter((r) => nivelStock(r.existencia, r.minimo) === "bajo");
    if (filterEstado === "ok") return rows.filter((r) => r.existencia >= r.minimo);
    return rows;
  }, [filasBuscadas, filterEstado]);

  const quitarFiltrosInventario = () => {
    setSearchQ("");
    embedded?.onLimpiarBusqueda?.();
    setFilterEstado("");
  };
  const alternarEstado = (valor: string) => setFilterEstado((f) => (f === valor ? "" : valor));

  const columns: Column<StockRow>[] = [
    {
      key: "nombre",
      label: "Producto",
      render: (r) => {
        const tipo = tipoDe(r);
        const meta = [tipo ? etiquetaTipoArticulo(tipo) : null, r.categoria !== "—" ? r.categoria : null, r.ubicacion]
          .filter(Boolean)
          .join(" · ");
        return (
          <CeldaProducto
            nombre={r.nombre}
            meta={
              tipo ? (
                <>
                  <IconoTipoArticulo tipo={tipo} size="xs" className={s.iconoTipo} />
                  {meta}
                </>
              ) : (
                meta
              )
            }
            foto={r.foto}
            onClick={r.productId ? () => void openProductTrace(r.productId!, r.sku, r.nombre) : undefined}
            title="Ver historial de movimientos"
          />
        );
      },
    },
    { key: "sku", label: "SKU", render: (r) => <code className={claseMono}>{r.sku}</code>, width: 120 },
    {
      key: "existencia",
      label: "Existencia",
      render: (r) => {
        const nivel = NIVEL_STOCK[nivelStock(r.existencia, r.minimo)];
        const tipo = tipoDe(r);
        // Con tipo, en sus empaques: «3 botes + 40 pz», «2 bobinas + 120 m».
        const formato = tipo
          ? (n: number) => existenciaCorta(n, empaqueDe(r), unidadDeArticulo(tipo, r.unidadBase))
          : cantidad;
        return <CeldaExistencia existencia={r.existencia} minimo={r.minimo} texto={nivel.texto} tono={nivel.tono} formato={formato} />;
      },
      width: 180,
    },
    { key: "minimo", label: "Mínimo", accessor: (r) => cantidad(r.minimo), width: 84, numeric: true },
    { key: "costo", label: "Costo unit.", render: (r) => (r.costo > 0 ? <Money value={r.costo} /> : sinDato), width: 110, numeric: true },
  ];

  const accionesStock = (r: StockRow) => (
    <>
      {r.productId ? (
        <Button
          size="sm"
          variant="ghost"
          icon
          onClick={() => void openProductTrace(r.productId!, r.sku, r.nombre)}
          title="Historial"
          aria-label={`Ver historial de ${r.nombre}`}
        >
          <HistoryOutlined fontSize="small" />
        </Button>
      ) : null}
      {puedeEditarCatalogo && r.productId ? (
        <Button
          size="sm"
          variant="ghost"
          icon
          onClick={() =>
            setArticulo({
              producto: { id: r.productId!, name: r.nombre, sku: r.sku, category: r.categoria, tipoArticulo: tipoDe(r) },
              empaque: r.empaque !== undefined ? r.empaque : r.productId ? empaquesPedidos.get(r.productId) : undefined,
            })
          }
          title="Editar artículo (tipo y empaque)"
          aria-label={`Editar artículo ${r.nombre}`}
        >
          <CategoryOutlined fontSize="small" />
        </Button>
      ) : null}
      {puede.mover ? (
        <Button
          size="sm"
          variant="ghost"
          icon
          onClick={() => openEdit(r)}
          title="Editar mínimo"
          aria-label={`Editar mínimo de ${r.nombre}`}
        >
          <EditOutlined fontSize="small" />
        </Button>
      ) : null}
      {puedeBorrarArticulos && r.productId ? (
        <Button
          size="sm"
          variant="ghost"
          icon
          onClick={() => pedirBorrarArticulo(r)}
          title="Borrar para siempre"
          aria-label={`Borrar ${r.nombre} para siempre`}
        >
          <DeleteForeverOutlined fontSize="small" />
        </Button>
      ) : null}
    </>
  );

  const movementColumns: Column<StockMovementRow>[] = [
    { key: "movementNumber", label: "Folio", render: (m) => <code className={claseMono}>{m.movementNumber}</code>, width: 108 },
    {
      key: "type",
      label: "Tipo",
      render: (m) => (
        <Badge tone={TONO_DE_VARIANTE[varianteMovimiento(m.type)]} size="sm" dot>
          {etiquetaMovimiento(m.type)}
        </Badge>
      ),
      width: 120,
    },
    {
      key: "product",
      label: "Producto",
      render: (m) => {
        const meta = [m.product?.sku, m.lot ? `Lote ${m.lot.lotNumber}` : null].filter(Boolean).join(" · ");
        return (
          <span className={s.doble}>
            {m.product?.id ? (
              <LinkButton
                className={s.nombreEnlace}
                onClick={() => m.product?.id && void openProductTrace(m.product.id, m.product.sku, m.product.name)}
                title="Ver historial de movimientos"
              >
                {m.product?.name ?? "—"}
              </LinkButton>
            ) : (
              <span className={s.fuerte}>{m.product?.name ?? "—"}</span>
            )}
            {meta ? <span className={s.tenue}>{meta}</span> : null}
          </span>
        );
      },
    },
    {
      key: "route",
      label: "Almacén",
      render: (m) => (
        <span className={s.ruta}>
          {m.fromWarehouse?.name ?? "—"} <span aria-hidden="true">→</span> {m.toWarehouse?.name ?? "—"}
        </span>
      ),
      width: 170,
    },
    // «2 cajas · 24 pz»: lo que se tecleó y lo que de verdad se movió.
    { key: "quantity", label: "Cantidad", render: (m) => <strong className={s.cifra}>{etiquetaCantidad(m)}</strong>, width: 118, numeric: true },
    {
      key: "balance",
      label: "Saldo",
      render: (m) => (
        <span className={s.tenueNum} title="Existencia antes → después">
          {stockMovementBalanceLabel(m)}
        </span>
      ),
      width: 96,
      numeric: true,
    },
    {
      key: "document",
      label: "Referencia",
      render: (m) => (
        <span className={s.meta} title={m.notes ?? undefined}>
          {stockMovementDocumentLabel(m)}
        </span>
      ),
      width: 130,
    },
    {
      // Evidencia de la salida (21-11): quién se lo llevó, fotos y series; lo que falta, a la vista.
      key: "evidencia",
      label: "Evidencia",
      render: (m) => {
        const ev = evidenciaDeSalida(m);
        if (!ev.esSalida && ev.fotos === 0 && ev.series === 0) return sinDato;
        const cuenta = [
          ev.fotos > 0 ? `${ev.fotos} foto${ev.fotos === 1 ? "" : "s"}` : null,
          ev.series > 0 ? `${ev.series} serie${ev.series === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <span className={s.evidencia}>
            {m.recibidoPor?.nombre ? <span className={s.fuerte}>{m.recibidoPor.nombre}</span> : null}
            {cuenta ? (
              <LinkButton className={s.enlace} onClick={() => { setFotosNuevas([]); setVerEvidencia(m); }}>
                Ver {cuenta}
              </LinkButton>
            ) : null}
            {ev.sinFoto || ev.sinResponsable || ev.sinLigar ? (
              <span className={s.faltantes}>
                {ev.sinFoto ? (
                  <button type="button" className={s.faltante} onClick={() => { setFotosNuevas([]); setVerEvidencia(m); }}>
                    <Badge tone="warning" size="sm">Sin foto</Badge>
                  </button>
                ) : null}
                {ev.sinResponsable ? <Badge tone="warning" size="sm">Sin responsable</Badge> : null}
                {ev.sinLigar ? <Badge tone="neutral" size="sm">Sin actividad</Badge> : null}
              </span>
            ) : null}
          </span>
        );
      },
      width: 190,
    },
    {
      key: "createdAt",
      label: "Fecha",
      render: (m) => (
        <time dateTime={m.createdAt} className={s.fecha}>
          {fechaHoraCorta(m.createdAt)}
        </time>
      ),
      width: 124,
    },
    {
      key: "createdBy",
      label: "Registró",
      render: (m) => (m.createdBy?.nombre ? <PersonCell personaId={m.createdBy.id} name={m.createdBy.nombre} size={24} /> : sinDato),
      width: 150,
    },
  ];

  const ahora = Date.now();
  const lotColumns: Column<LotRow>[] = [
    { key: "lotNumber", label: "Lote", render: (l) => <code className={claseMono}>{l.lotNumber}</code>, width: 140 },
    { key: "product", label: "Producto", render: (l) => <NombreProducto nombre={l.product?.name ?? "—"} meta={l.product?.sku} /> },
    {
      key: "manufacturingDate",
      label: "Fabricación",
      render: (l) => (l.manufacturingDate ? <span className={s.fecha}>{fechaCorta(l.manufacturingDate)}</span> : sinDato),
      width: 120,
    },
    {
      key: "expirationDate",
      label: "Caducidad",
      width: 170,
      render: (l) => {
        const dias = diasParaCaducar(l.expirationDate, ahora);
        if (dias == null) return <span className={s.vacio}>Sin caducidad</span>;
        if (dias < 0) return <Badge tone="danger" size="sm" dot>Caducó hace {Math.abs(dias)} días</Badge>;
        if (dias <= 30) return <Badge tone="warning" size="sm" dot>{dias === 0 ? "Caduca hoy" : `Caduca en ${dias} días`}</Badge>;
        return <span className={s.fecha}>{fechaCorta(l.expirationDate)}</span>;
      },
    },
    { key: "notes", label: "Notas", render: (l) => (l.notes ? <span className={s.meta}>{l.notes}</span> : sinDato) },
    ...(puede.mover
      ? [
          {
            key: "corregir",
            label: "",
            width: 110,
            render: (l: LotRow) => (
              <Button variant="ghost" size="sm" onClick={() => corregirLote(l)} aria-label={`Corregir el lote ${l.lotNumber}`}>
                Corregir
              </Button>
            ),
          },
        ]
      : []),
  ];

  const valuationColumns: Column<ValuationRow>[] = [
    { key: "product", label: "Producto", render: (v) => <NombreProducto nombre={v.product?.name ?? "—"} meta={v.product?.sku} /> },
    { key: "warehouse", label: "Almacén", accessor: (v) => v.warehouse?.name ?? "—", width: 150 },
    { key: "quantity", label: "Cantidad", render: (v) => cantidad(v.quantity), width: 90, numeric: true },
    { key: "availableQty", label: "Disponible", render: (v) => cantidad(v.availableQty), width: 100, numeric: true },
    { key: "unitCost", label: "Costo unit.", render: (v) => <Money value={Number(v.unitCost ?? 0)} />, width: 110, numeric: true },
    { key: "totalValue", label: "Valor total", render: (v) => <strong className={s.cifra}><Money value={v.totalValue} /></strong>, width: 130, numeric: true },
  ];

  const cycleCountColumns: Column<CycleCountRow>[] = [
    { key: "countNumber", label: "Folio", render: (c) => <code className={claseMono}>{c.countNumber}</code>, width: 110 },
    { key: "warehouse", label: "Almacén", accessor: (c) => c.warehouse?.name ?? "—", width: 150 },
    {
      key: "status",
      label: "Estado",
      width: 130,
      render: (c) => (
        <Badge tone={TONO_DE_VARIANTE[varianteConteo(c.status)]} size="sm" dot>
          {CYCLE_COUNT_STATUS_LABEL[c.status] ?? "Sin estado"}
        </Badge>
      ),
    },
    { key: "scheduledFor", label: "Fecha", render: (c) => <span className={s.fecha}>{fechaCorta(c.scheduledFor)}</span>, width: 110 },
    {
      key: "progress",
      label: "Contados",
      width: 150,
      render: (c) => {
        const total = c._count?.items ?? c.items?.length ?? 0;
        const done = c.contados ?? (c.items ?? []).filter((i) => i.countedQty != null).length;
        return (
          <span className={s.avance}>
            <Progress value={done} max={Math.max(1, total)} tone={total > 0 && done >= total ? "success" : "brand"} ariaLabel={`${done} de ${total} contados`} />
            <span className={s.tenueNum}>
              {done} de {total}
            </span>
          </span>
        );
      },
    },
  ];

  const accionesConteo = (c: CycleCountRow) => (
    <>
      {(c.status === "SCHEDULED" || c.status === "IN_PROGRESS") && (
        <>
          <Button size="sm" variant="secondary" onClick={() => void openCapture(c)}>{puede.mover ? "Capturar" : "Ver avance"}</Button>
          {puede.mover ? <Button size="sm" variant="ghost" onClick={() => pedirCancelarConteo(c)}>Cancelar</Button> : null}
        </>
      )}
      {c.status === "CLOSED" && (
        <Button size="sm" variant="ghost" onClick={() => void openCapture(c)}>Ver detalle</Button>
      )}
    </>
  );

  const reservationColumns: Column<StockReservationRow>[] = [
    { key: "product", label: "Producto", render: (r) => <NombreProducto nombre={r.product?.name ?? "—"} meta={r.product?.sku} /> },
    { key: "warehouse", label: "Almacén", accessor: (r) => r.warehouse?.name ?? "—", width: 140 },
    { key: "quantity", label: "Cantidad", render: (r) => <strong className={s.cifra}>{cantidad(r.quantity)}</strong>, width: 90, numeric: true },
    { key: "reason", label: "Motivo", accessor: (r) => r.reason },
    {
      key: "status",
      label: "Estado",
      width: 120,
      render: (r) => (
        <Badge tone={r.status === "ACTIVE" ? "warning" : r.status === "CONSUMED" ? "success" : "neutral"} size="sm" dot>
          {RESERVATION_STATUS_LABEL[r.status] ?? "Liberada"}
        </Badge>
      ),
    },
    { key: "expiresAt", label: "Vence", render: (r) => (r.expiresAt ? <span className={s.fecha}>{fechaCorta(r.expiresAt)}</span> : sinDato), width: 110 },
  ];

  const accionesReserva = (r: StockReservationRow) =>
    r.status === "ACTIVE" && puede.mover ? <Button size="sm" variant="ghost" onClick={() => pedirLiberarReserva(r)}>Liberar</Button> : null;

  const activeCountItems = activeCount?.items ?? [];
  const activeCountClosed = activeCount?.status === "CLOSED" || activeCount?.status === "CANCELLED";

  const totalValuation = useMemo(() => valuation.reduce((sum, v) => sum + v.totalValue, 0), [valuation]);
  const expiringLotsCount = useMemo(
    () => lots.filter((l) => {
      const dias = diasParaCaducar(l.expirationDate);
      return dias != null && dias <= 30;
    }).length,
    [lots],
  );

  const recargando = loading && cargadoUnaVez;
  const abrirEntrada = () => setShowMovementForm(true);

  const accionTerciaria = (
    <Button variant="ghost" iconStart={<RefreshOutlined fontSize="small" />} onClick={refrescar} disabled={recargando}>
      {recargando ? "Actualizando…" : "Actualizar"}
    </Button>
  );
  const botonNuevoArticulo = puedeEditarCatalogo ? (
    <Button variant="secondary" iconStart={<CategoryOutlined fontSize="small" />} onClick={() => setArticulo({ producto: null })}>
      Nuevo artículo
    </Button>
  ) : null;
  const accionSecundaria =
    puede.almacenes || botonNuevoArticulo ? (
      <>
        {botonNuevoArticulo}
        {puede.almacenes ? (
          <Button variant="secondary" iconStart={<WarehouseOutlined fontSize="small" />} onClick={() => setShowWarehouseForm(true)}>
            {warehouses.length > 0 ? "Almacenes" : "Nuevo almacén"}
          </Button>
        ) : null}
      </>
    ) : null;
  const accionPrimaria = puede.mover ? (
    <Button variant="primary" iconStart={<AddOutlined fontSize="small" />} onClick={abrirEntrada}>
      Entrada o salida
    </Button>
  ) : null;

  const pestanas =
    vistasVisibles.length > 1 ? (
      <Tabs
        ariaLabel="Vistas de almacén"
        value={tab}
        onChange={setTab}
        items={vistasVisibles.map((t) => ({ id: t.key, label: t.label, icon: ICONO_VISTA[t.key] }))}
      />
    ) : null;

  const elegido = empaques.find((e) => String(e.id) === movement.packagingId);
  const previa = previsualizarConversion(
    movement.quantity,
    elegido ? { ...elegido, piezasPorUnidad: Number(elegido.piezasPorUnidad) } : null,
  );
  const esEntrada = movement.type === "RECEIPT" || movement.type === "ADJUSTMENT" || movement.type === "RETURN";
  const esSalidaDeAlmacen = movement.type === "DISPATCH";
  const seriesCapturadas = seriesDeTexto(movement.series);
  const piezasEnPantalla = elegido ? movement.quantity * Number(elegido.piezasPorUnidad) : movement.quantity;
  const movimientoIncompleto =
    !movement.productId || !movement.warehouseId || movement.quantity <= 0 || (movement.type === "TRANSFER" && !movement.toWarehouseId);

  // Vacío de verdad: el catálogo llegó y no trae nada (no es lo mismo que no haber llegado).
  const catalogoVacio = catalogo.estado === "lista" && products.length === 0;
  const opcionesProducto = products.map((p) => <option key={p.id} value={p.id}>{p.sku} — {p.name}</option>);
  const opcionesAlmacen = warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>);

  return (
    <div className={s.vista}>
      {!embedded && (
        <PageHead
          eyebrow="ERP · Almacén"
          title="Inventario y stock"
          description="Existencias, reorden y valuación por almacén."
          icon={<Inventory2Outlined />}
          tertiaryActions={accionTerciaria}
          secondaryActions={accionSecundaria}
          primaryAction={accionPrimaria}
          tabs={pestanas}
        />
      )}

      {!embedded && <ContextRail
        ariaLabel="Catálogos de inventario"
        items={
          enCore
            ? [
                // En Core no hay CRM: el catálogo se consulta desde Cotizaciones.
                { id: "stock", label: "Stock de productos", active: true },
                { id: "tools", label: "Herramientas", href: `${HERRAMIENTAS_PATH}?tab=inventory` },
              ]
            : [
                { id: "stock", label: "Stock de productos", active: true },
                { id: "catalog", label: "Catálogo CRM", href: "/crm/products" },
                { id: "tools", label: "Herramientas OPS", href: "/ops/tools?tab=inventory" },
              ]
        }
      />}

      {/* Embedded: las acciones van junto al título de la pantalla que la monta. */}
      {embedded?.slotAcciones
        ? createPortal(
            // «Entrada o salida» y «Escanear» los pone la pantalla que la monta; aquí, lo propio de la vista.
            <>
              <Desplegable etiqueta="Más acciones de almacén" tituloBoton="Más acciones" boton={<MoreHorizOutlined fontSize="small" />} claseBoton={s.mas}>
                {(cerrar) => (
                  <>
                    <OpcionDeMenu
                      icono={<RefreshOutlined fontSize="small" />}
                      onClick={() => {
                        cerrar();
                        refrescar();
                      }}
                    >
                      Actualizar
                    </OpcionDeMenu>
                    {puedeEditarCatalogo && tab !== "inventario" ? (
                      <OpcionDeMenu
                        icono={<CategoryOutlined fontSize="small" />}
                        onClick={() => {
                          cerrar();
                          setArticulo({ producto: null });
                        }}
                      >
                        Nuevo artículo
                      </OpcionDeMenu>
                    ) : null}
                    {puede.almacenes ? (
                      <OpcionDeMenu
                        icono={<WarehouseOutlined fontSize="small" />}
                        onClick={() => {
                          cerrar();
                          setShowWarehouseForm(true);
                        }}
                      >
                        {warehouses.length > 0 ? "Almacenes" : "Nuevo almacén"}
                      </OpcionDeMenu>
                    ) : null}
                  </>
                )}
              </Desplegable>
              {tab === "inventario" ? botonNuevoArticulo : null}
            </>,
            embedded.slotAcciones,
          )
        : null}

      {/* ── Alta / edición de artículo con su tipo (disponible desde cualquier pestaña) ── */}
      <ArticuloDialog
        open={articulo !== null}
        onClose={() => setArticulo(null)}
        producto={articulo?.producto ?? null}
        empaque={articulo?.empaque}
        categorias={categoriasConocidas}
        onGuardado={(guardado, modo) => void alGuardarArticulo(guardado, modo)}
      />

      {/* ── Nuevo almacén (disponible desde cualquier pestaña) ── */}
      <Modal
        open={showWarehouseForm}
        onClose={() => setShowWarehouseForm(false)}
        title={almacenAbierto ? "Corregir almacén" : "Nuevo almacén"}
        maxWidth={560}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowWarehouseForm(false)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void createWarehouse()} disabled={!warehouseForm.name.trim()} loading={savingWarehouse}>
              {almacenAbierto ? "Guardar" : "Crear almacén"}
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); void createWarehouse(); }}>
          <FieldGrid>
            {warehouses.length > 0 ? (
              <Field label="Cuál" fullWidth>
                <Select value={almacenAbierto} onChange={(e) => elegirAlmacen(e.target.value)}>
                  <option value="">Uno nuevo</option>
                  {warehouses.map((w) => <option key={w.id} value={w.id}>Corregir «{w.name}»</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="Nombre" required fullWidth>
              <Input value={warehouseForm.name} onChange={(e) => setWarehouseForm((f) => ({ ...f, name: e.target.value }))} placeholder="Almacén Central, Bodega Norte…" required />
            </Field>
            <Field label="Código" optional hint="Si lo dejas vacío se arma con el nombre.">
              <Input value={warehouseForm.code} onChange={(e) => setWarehouseForm((f) => ({ ...f, code: e.target.value }))} placeholder="ALM-01" autoCapitalize="characters" />
            </Field>
            <Field label="Ciudad" optional>
              <Input value={warehouseForm.city} onChange={(e) => setWarehouseForm((f) => ({ ...f, city: e.target.value }))} placeholder="CDMX, Monterrey…" />
            </Field>
            <Field label="Dirección" optional fullWidth>
              <Input value={warehouseForm.address} onChange={(e) => setWarehouseForm((f) => ({ ...f, address: e.target.value }))} placeholder="Av. Insurgentes 123…" />
            </Field>
          </FieldGrid>
        </form>
      </Modal>

      {/* ── Entrada/salida/traspaso de stock (disponible desde cualquier pestaña) ── */}
      <Modal
        open={showMovementForm}
        onClose={() => setShowMovementForm(false)}
        title={TITULO_MOVIMIENTO[movement.type]}
        maxWidth={640}
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowMovementForm(false)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void saveMovement()} disabled={movimientoIncompleto} loading={savingMovement}>
              Registrar movimiento
            </Button>
          </>
        }
      >
        <form className={s.formDialogo} onSubmit={(e) => { e.preventDefault(); void saveMovement(); }}>
          <AvisoDeApoyo de={[catalogo, almacenes]} style={{ marginBottom: 0 }} />
          <Grupo paso={1} titulo="Qué se mueve">
            <Field label="Tipo de movimiento" required>
              <Select
                value={movement.type}
                onChange={(e) => setMovement((m) => ({ ...m, type: e.target.value as TipoMovimiento, toWarehouseId: "" }))}
              >
                <option value="RECEIPT">Entrada (recepción)</option>
                <option value="DISPATCH">Salida (despacho)</option>
                <option value="TRANSFER">Traspaso</option>
                <option value="RETURN">Devolución</option>
                <option value="ADJUSTMENT">Ajuste (alta)</option>
                <option value="ADJUSTMENT_OUT">Ajuste (baja)</option>
              </Select>
            </Field>
            <Field label="Producto" required>
              <Select value={movement.productId} onChange={(e) => setMovement((m) => ({ ...m, productId: e.target.value, packagingId: "" }))}>
                <option value="">
                  {rotuloDeApoyo(catalogo, {
                    elige: "Elige el producto",
                    vacia: "No hay productos en el catálogo",
                    fallo: "No se pudieron cargar los productos",
                  })}
                </option>
                {opcionesProducto}
              </Select>
            </Field>
            <Field label="Cantidad" required>
              <Input className={s.num} type="number" inputMode="decimal" min={0} step="any" value={movement.quantity} onChange={(e) => setMovement((m) => ({ ...m, quantity: +e.target.value }))} />
            </Field>
            {movement.productId ? (
              <div className={s.campoPresentacion}>
                <Field label="Presentación" hint={previa ? previa.texto : undefined}>
                  <Select
                    value={movement.packagingId}
                    onChange={(e) => setMovement((m) => ({ ...m, packagingId: e.target.value }))}
                    disabled={empaques.length === 0}
                  >
                    <option value="">Piezas</option>
                    {empaques.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nombre} ({Number(e.piezasPorUnidad)} pz)
                      </option>
                    ))}
                  </Select>
                </Field>
                {nuevoEmpaque ? (
                  <div className={s.altaEmpaque}>
                    <Input
                      controlSize="sm"
                      className={s.altaNombre}
                      value={nuevoEmpaque.nombre}
                      onChange={(e) => setNuevoEmpaque((n) => (n ? { ...n, nombre: e.target.value } : n))}
                      placeholder="Caja"
                      aria-label="Nombre de la presentación"
                    />
                    <Input
                      controlSize="sm"
                      className={s.altaPiezas}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={nuevoEmpaque.piezas}
                      onChange={(e) => setNuevoEmpaque((n) => (n ? { ...n, piezas: e.target.value } : n))}
                      placeholder="Piezas"
                      aria-label="Piezas que trae"
                    />
                    <Button size="sm" variant="secondary" onClick={() => void guardarEmpaque()} loading={guardandoEmpaque}>
                      Guardar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setNuevoEmpaque(null)}>
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  puede.mover && (
                    <LinkButton className={s.enlace} onClick={() => setNuevoEmpaque({ nombre: "", piezas: "" })}>
                      {empaques.length === 0 ? "+ Registrar una presentación (caja, paquete…)" : "+ Nueva presentación"}
                    </LinkButton>
                  )
                )}
              </div>
            ) : null}
          </Grupo>

          <Grupo paso={2} titulo="Dónde">
            <Field label={esEntrada ? "Almacén destino" : "Almacén origen"} required>
              <Select value={movement.warehouseId} onChange={(e) => setMovement((m) => ({ ...m, warehouseId: e.target.value }))}>
                <option value="">
                  {rotuloDeApoyo(almacenes, {
                    elige: "Elige el almacén",
                    vacia: "Primero crea un almacén",
                    fallo: "No se pudieron cargar los almacenes",
                  })}
                </option>
                {opcionesAlmacen}
              </Select>
            </Field>
            {movement.type === "TRANSFER" && (
              <Field label="Almacén destino" required>
                <Select value={movement.toWarehouseId} onChange={(e) => setMovement((m) => ({ ...m, toWarehouseId: e.target.value }))}>
                  <option value="">Elige el almacén</option>
                  {warehouses.filter((w) => String(w.id) !== movement.warehouseId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </Select>
              </Field>
            )}
          </Grupo>

          {esSalidaDeAlmacen && (
            <Grupo paso={3} titulo="Quién se lo lleva">
              <Field label="Recibe el material" required>
                <Select
                  value={movement.recibidoPorId}
                  onChange={(e) => setMovement((m) => ({ ...m, recibidoPorId: e.target.value, activityId: "" }))}
                >
                  <option value="">{receptores.length ? "Elige a la persona" : "Cargando personal…"}</option>
                  {receptores.map((r) => (
                    <option key={r.id} value={r.id}>{r.nombre}</option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Actividad a la que se carga"
                hint={
                  !movement.recibidoPorId
                    ? "Primero elige quién recibe."
                    : actividadesReceptor.length === 0
                      ? "No tiene actividades abiertas: escribe el motivo de la salida abajo."
                      : "Sin actividad hay que escribir el motivo abajo."
                }
              >
                <Select
                  value={movement.activityId}
                  onChange={(e) => setMovement((m) => ({ ...m, activityId: e.target.value }))}
                  disabled={!movement.recibidoPorId || actividadesReceptor.length === 0}
                >
                  <option value="">Sin actividad</option>
                  {actividadesReceptor.map((a) => (
                    <option key={a.id} value={a.id}>
                      {[a.anNumber, a.titulo].filter(Boolean).join(" · ") || `Actividad ${a.id}`}
                    </option>
                  ))}
                </Select>
              </Field>
            </Grupo>
          )}

          {(esSalidaDeAlmacen || esEntrada) && (
            <fieldset className={s.grupo}>
              <legend className={s.grupoTitulo}>
                <span className={s.grupoPaso} aria-hidden="true">{esSalidaDeAlmacen ? 4 : 3}</span>
                {esSalidaDeAlmacen ? "Evidencia de lo que sale" : "Números de serie"}
              </legend>
              {esSalidaDeAlmacen && (
                <SelectorFotos
                  fotos={movFotos}
                  onCambio={setMovFotos}
                  maximo={MAX_FOTOS_MOVIMIENTO}
                  etiqueta="Foto de lo que se lleva"
                  deshabilitado={savingMovement}
                />
              )}
              <Field
                label="Números de serie"
                optional
                hint={
                  seriesCapturadas.length > 0
                    ? `${seriesCapturadas.length} de ${contar(cantidad(piezasEnPantalla), "pieza")} con serie`
                    : "Uno por renglón. Con el lector, cada lectura cae en un renglón."
                }
                error={
                  seriesCapturadas.length > Math.ceil(piezasEnPantalla)
                    ? "Hay más números de serie que piezas en el movimiento."
                    : undefined
                }
              >
                <Textarea
                  rows={3}
                  value={movement.series}
                  onChange={(e) => setMovement((m) => ({ ...m, series: e.target.value }))}
                  placeholder={"DS2CD2143G2-0001\nDS2CD2143G2-0002"}
                />
              </Field>
            </fieldset>
          )}

          <Grupo paso={esSalidaDeAlmacen ? 5 : esEntrada ? 4 : 3} titulo="Documento">
            <Field label="Costo unitario" optional>
              <Input className={s.num} type="number" inputMode="decimal" min={0} step="0.01" value={movement.unitCost} onChange={(e) => setMovement((m) => ({ ...m, unitCost: e.target.value }))} placeholder="$0.00" />
            </Field>
            <Field label="Referencia o documento" optional>
              <Input value={movement.reference} onChange={(e) => setMovement((m) => ({ ...m, reference: e.target.value }))} placeholder="OC-000123, venta, ajuste inicial…" />
            </Field>
            <Field
              label="Motivo o notas"
              optional={!(esSalidaDeAlmacen && !movement.activityId)}
              required={esSalidaDeAlmacen && !movement.activityId}
              fullWidth
            >
              <Input value={movement.notes} onChange={(e) => setMovement((m) => ({ ...m, notes: e.target.value }))} placeholder="Por qué se mueve el stock…" />
            </Field>
          </Grupo>
        </form>
      </Modal>

      {/* ── Evidencia de un movimiento: quién se lo llevó, fotos y series ── */}
      <Modal
        open={Boolean(verEvidencia)}
        onClose={() => setVerEvidencia(null)}
        title={verEvidencia ? `Evidencia de ${verEvidencia.movementNumber}` : "Evidencia"}
        maxWidth={640}
        footer={
          <>
            <Button variant="secondary" onClick={() => setVerEvidencia(null)}>Cerrar</Button>
            {puede.mover && fotosNuevas.length > 0 ? (
              <Button variant="primary" onClick={() => void subirEvidenciaPendiente()} loading={subiendoEvidencia}>
                Guardar fotos
              </Button>
            ) : null}
          </>
        }
      >
        {verEvidencia && (
          <div className={s.formDialogo}>
            <dl className={s.fichaEvidencia}>
              <div>
                <dt>Producto</dt>
                <dd>{verEvidencia.product?.name ?? "—"} · {etiquetaCantidad(verEvidencia)}</dd>
              </div>
              <div>
                <dt>Se lo llevó</dt>
                <dd>{verEvidencia.recibidoPor?.nombre ?? "Sin responsable registrado"}</dd>
              </div>
              <div>
                <dt>Se cargó a</dt>
                <dd>
                  {verEvidencia.activity?.anNumber
                    ? [verEvidencia.activity.anNumber, verEvidencia.activity.titulo].filter(Boolean).join(" · ")
                    : verEvidencia.notes?.trim() || "Sin actividad ni motivo"}
                </dd>
              </div>
              <div>
                <dt>Entregó</dt>
                <dd>{verEvidencia.createdBy?.nombre ?? "—"} · {fechaHoraCorta(verEvidencia.createdAt)}</dd>
              </div>
            </dl>
            {(verEvidencia.fotos ?? []).length > 0 ? (
              <EvidenceGallery cols={3}>
                {(verEvidencia.fotos ?? []).map((f, i) => (
                  <EvidencePhoto
                    key={f.url}
                    src={resolveAssetUrl(f.url)}
                    href={resolveAssetUrl(f.url)}
                    alt={`Foto ${i + 1} de lo que salió`}
                    caption={`Foto ${i + 1}`}
                  />
                ))}
              </EvidenceGallery>
            ) : (
              <Alert tone="warning" dense>Este movimiento no tiene fotos.</Alert>
            )}
            {(verEvidencia.series ?? []).length > 0 ? (
              <div>
                <p className={s.tituloSeries}>Números de serie ({(verEvidencia.series ?? []).length})</p>
                <ul className={s.series}>
                  {(verEvidencia.series ?? []).map((serie) => (
                    <li key={serie}><code className={claseMono}>{serie}</code></li>
                  ))}
                </ul>
              </div>
            ) : null}
            {puede.mover && (verEvidencia.fotos ?? []).length < MAX_FOTOS_MOVIMIENTO ? (
              <div>
                <p className={s.tituloSeries}>Agregar fotos</p>
                <SelectorFotos
                  fotos={fotosNuevas}
                  onCambio={setFotosNuevas}
                  maximo={MAX_FOTOS_MOVIMIENTO - (verEvidencia.fotos ?? []).length}
                  etiqueta="Foto de lo que salió"
                  deshabilitado={subiendoEvidencia}
                />
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      {/* ── Mínimo de stock ── */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Mínimo de stock"
        maxWidth={420}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void saveMinimo()} loading={savingMinimo}>Guardar</Button>
          </>
        }
      >
        {editing && (
          <form className={s.formDialogo} onSubmit={(e) => { e.preventDefault(); void saveMinimo(); }}>
            <CeldaProducto nombre={editing.nombre} meta={`${editing.ubicacion} · hoy hay ${cantidad(editing.existencia)}`} foto={editing.foto} />
            <Field label="Avisar cuando queden menos de" hint="Debajo de esta cifra el producto sale como «Bajo mínimo».">
              <Input className={s.num} type="number" inputMode="numeric" min={0} value={minimo} onChange={(e) => setMinimo(+e.target.value)} autoFocus />
            </Field>
          </form>
        )}
      </Modal>

      {tab === "dashboard" && (
        <InteligenciaInventario insights={insights} loading={insightsLoading} onRetry={() => void loadInsights()}
          onVerEstado={
            vistasVisibles.some((t) => t.key === "inventario")
              ? (estado) => {
                  setFilterEstado(estado);
                  (embedded?.onVista ?? setTab)("inventario");
                }
              : undefined
          }
          onVerProducto={(p) => void openProductTrace(p.id, p.sku, p.nombre)}
        />
      )}

      {tab === "inventario" && (
        <ModulePage
          listLabel="Existencias"
          stats={
            cargadoUnaVez && items.length > 0 ? (
              <StatRow ariaLabel="Resumen del inventario" cols={4}>
                <Stat
                  label="Agotados"
                  value={resumen.sinStock}
                  hint={resumen.sinStock > 0 ? "Hay que reponerlos ya" : "Todo tiene existencia"}
                  tone={resumen.sinStock > 0 ? "danger" : "default"}
                  icon={<ReportProblemOutlined />}
                  iconTone={resumen.sinStock > 0 ? "danger" : "neutral"}
                  semaforo={resumen.sinStock > 0 ? "rojo" : "verde"}
                  onClick={() => alternarEstado("sin_stock")}
                  pressed={filterEstado === "sin_stock"}
                />
                <Stat
                  label="Bajo mínimo"
                  value={resumen.bajoMinimo}
                  hint={resumen.bajoMinimo > 0 ? "Por debajo del punto de reorden" : "Niveles sanos"}
                  tone={resumen.bajoMinimo > 0 ? "warning" : "default"}
                  icon={<TrendingDownOutlined />}
                  iconTone={resumen.bajoMinimo > 0 ? "warning" : "neutral"}
                  semaforo={resumen.bajoMinimo > 0 ? "ambar" : "verde"}
                  onClick={() => alternarEstado("bajo_minimo")}
                  pressed={filterEstado === "bajo_minimo"}
                />
                {resumen.valorTotal > 0 ? (
                  <Stat
                    label="Valor del inventario"
                    value={<Money value={resumen.valorTotal} compact />}
                    hint={`${cantidad(items.length)} registros de stock`}
                    icon={<PaidOutlined />}
                  />
                ) : (
                  <Stat label="Registros de stock" value={cantidad(items.length)} hint="Producto por almacén" icon={<Inventory2Outlined />} />
                )}
                <Stat
                  label="Almacenes"
                  // Mientras llegan, o si no llegaron, no se afirma que hay cero.
                  value={almacenes.estado === "lista" || warehouses.length > 0 ? warehouses.length : "—"}
                  hint={almacenes.noCargo ? "No se pudieron cargar" : "Ubicaciones configuradas"}
                  icon={<WarehouseOutlined />}
                  iconTone="neutral"
                />
              </StatRow>
            ) : undefined
          }
          before={
            productFilter || (loadError && cargadoUnaVez) || resumen.categorias.length > 0 ? (
              <div className={s.avisos}>
                {productFilter && (
                  <Alert
                    tone="info"
                    dense
                    action={<Button size="sm" variant="ghost" onClick={() => limpiarFiltroUrl()}>Ver todo el inventario</Button>}
                  >
                    Mostrando un solo producto.
                  </Alert>
                )}
                {loadError && cargadoUnaVez && (
                  <Alert
                    tone="warning"
                    role="alert"
                    action={<Button size="sm" variant="secondary" onClick={() => void load()}>Reintentar</Button>}
                  >
                    {errorSeguidoDe(loadError, "Se muestra lo último que cargó.")}
                  </Alert>
                )}
                {resumen.categorias.length > 0 && (
                  <Card pad aria-label="Productos por categoría">
                    <p className={s.rotulo}>Productos por categoría</p>
                    <ul className={s.categorias}>
                      {resumen.categorias.map(([cat, count]) => (
                        <li key={cat} className={s.categoria}>
                          <span className={s.categoriaNombre} title={cat}>{cat}</span>
                          <Progress value={count} max={Math.max(1, items.length)} ariaLabel={`${cat}: ${count}`} />
                          <span className={s.tenueNum}>{count}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </div>
            ) : undefined
          }
          toolbar={
            // Sin nada en existencia no hay qué buscar ni filtrar: el renglón solo repetía «Todos 0»
            // debajo del buscador general. Aparece con el primer producto.
            cargadoUnaVez && items.length === 0 ? undefined : (
            <ModuleToolbar
              search={
                embedded?.busqueda === undefined ? (
                  <SearchInput
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Buscar por SKU, nombre o categoría…"
                    aria-label="Buscar en el inventario"
                  />
                ) : undefined
              }
              chips={
                <FilterChips ariaLabel="Estado de las existencias">
                  <FilterChip active={filterEstado === ""} count={cargadoUnaVez ? filasBuscadas.length : undefined} onClick={() => setFilterEstado("")}>
                    Todos
                  </FilterChip>
                  <FilterChip active={filterEstado === "sin_stock"} count={cargadoUnaVez ? conteoEstado.agotado : undefined} dot="danger" onClick={() => alternarEstado("sin_stock")}>
                    Agotado
                  </FilterChip>
                  <FilterChip active={filterEstado === "bajo_minimo"} count={cargadoUnaVez ? conteoEstado.bajo : undefined} dot="warning" onClick={() => alternarEstado("bajo_minimo")}>
                    Bajo mínimo
                  </FilterChip>
                  <FilterChip active={filterEstado === "ok"} count={cargadoUnaVez ? conteoEstado.ok : undefined} dot="success" onClick={() => alternarEstado("ok")}>
                    Suficiente
                  </FilterChip>
                </FilterChips>
              }
              end={
                items.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    iconStart={<FileDownloadOutlined fontSize="small" />}
                    onClick={() => exportToExcel(visibleItems, [
                      { key: "sku", label: "SKU" },
                      { key: "nombre", label: "Producto" },
                      { key: "categoria", label: "Categoría" },
                      { key: "existencia", label: "Existencia" },
                      { key: "minimo", label: "Mínimo" },
                      { key: "costo", label: "Costo unit." },
                      { key: "ubicacion", label: "Ubicación" },
                    ], "inventario")}
                  >
                    Excel
                  </Button>
                ) : undefined
              }
            />
            )
          }
          loading={!cargadoUnaVez && !loadError}
          empty={cargadoUnaVez ? visibleItems.length === 0 : Boolean(loadError)}
          emptyState={
            !cargadoUnaVez
              ? {
                  title: "No se pudo cargar el inventario",
                  description: loadError,
                  tone: "danger",
                  action: <Button variant="secondary" onClick={() => void load()}>Reintentar</Button>,
                }
              : items.length
                ? {
                    title: "Ningún producto coincide",
                    description: "Prueba con otra búsqueda o quita el filtro de estado.",
                    tone: "neutral",
                    action: <Button size="sm" variant="secondary" onClick={quitarFiltrosInventario}>Quitar filtros</Button>,
                  }
                : {
                    icon: <Inventory2Outlined />,
                    title: "Aún no hay stock registrado",
                    // Sin artículos en el catálogo no hay a qué darle entrada: primero el alta.
                    description:
                      catalogoVacio && puedeEditarCatalogo
                        ? "Da de alta el primer artículo (equipo, consumible o por medida) y registra su entrada."
                        : "Crea un almacén y registra la primera entrada para empezar el inventario.",
                    action:
                      catalogoVacio && puedeEditarCatalogo ? (
                        <Button size="sm" variant="primary" className={s.accionVacia} iconStart={<AddOutlined fontSize="small" />} onClick={() => setArticulo({ producto: null })}>
                          Nuevo artículo
                        </Button>
                      ) : puede.mover ? (
                        <Button size="sm" variant="primary" className={s.accionVacia} iconStart={<AddOutlined fontSize="small" />} onClick={abrirEntrada}>Entrada de stock</Button>
                      ) : undefined,
                    secondaryAction: puede.almacenes ? (
                      <Button size="sm" variant="secondary" className={s.accionVacia} onClick={() => setShowWarehouseForm(true)}>Nuevo almacén</Button>
                    ) : undefined,
                  }
          }
          footer={
            cargadoUnaVez && visibleItems.length > 0 ? (
              <ListFooter total={visibleItems.length} unit={visibleItems.length === 1 ? "producto" : "productos"} />
            ) : undefined
          }
        >
          <DataTable
            columns={columns}
            rows={visibleItems}
            rowKey={(r) => r.id}
            onRowClick={(r) => (r.productId ? void openProductTrace(r.productId, r.sku, r.nombre) : undefined)} ariaLabel="Existencias"
            rowActions={accionesStock}
            rowActionsLabel="Acciones"
          />
        </ModulePage>
      )}

      {tab === "movimientos" && (
        <ModulePage
          listLabel="Movimientos de inventario"
          before={
            movementId ? (
              <Alert
                tone="info"
                dense
                action={<Button size="sm" variant="ghost" onClick={() => limpiarFiltroUrl("?tab=movimientos")}>Quitar resaltado</Button>}
              >
                El movimiento del aviso aparece primero.
              </Alert>
            ) : undefined
          }
          toolbar={
            <ModuleToolbar
              end={
                <>
                  {visibleMovements.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconStart={<FileDownloadOutlined fontSize="small" />}
                      onClick={() => exportToExcel(
                        visibleMovements.map((m) => ({
                          folio: m.movementNumber,
                          tipo: etiquetaMovimiento(m.type),
                          sku: m.product?.sku ?? "",
                          producto: m.product?.name ?? "",
                          origen: m.fromWarehouse?.name ?? "",
                          destino: m.toWarehouse?.name ?? "",
                          cantidad: Number(m.quantity),
                          saldo: stockMovementBalanceLabel(m),
                          documento: stockMovementDocumentLabel(m),
                          notas: m.notes ?? "",
                          costo: Number(m.totalCost ?? 0),
                          fecha: new Date(m.createdAt).toLocaleString("es-MX"),
                          quien: m.createdBy?.nombre ?? "",
                        })),
                        [
                          { key: "folio", label: "Folio" },
                          { key: "tipo", label: "Tipo" },
                          { key: "sku", label: "SKU" },
                          { key: "producto", label: "Producto" },
                          { key: "origen", label: "Origen" },
                          { key: "destino", label: "Destino" },
                          { key: "cantidad", label: "Cantidad" },
                          { key: "saldo", label: "Saldo antes → después" },
                          { key: "documento", label: "Documento" },
                          { key: "notas", label: "Notas" },
                          { key: "costo", label: "Costo" },
                          { key: "fecha", label: "Fecha" },
                          { key: "quien", label: "Registró" },
                        ],
                        "movimientos-inventario",
                        "Movimientos de inventario",
                      )}
                    >
                      Excel
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    iconStart={<PictureAsPdfOutlined fontSize="small" />}
                    onClick={() => void downloadMovementsPdf()}
                    disabled={movementsLoading || visibleMovements.length === 0}
                    loading={exportingPdf}
                  >
                    Kárdex PDF
                  </Button>
                </>
              }
            >
              <div className={s.filtros} role="group" aria-label="Filtros de movimientos">
                <Select controlSize="sm" wrapperClassName={s.filtroAncho} aria-label="Producto" value={movementProductFilter} onChange={(e) => setMovementProductFilter(e.target.value)}>
                  <option value="">Todos los productos</option>
                  {opcionesProducto}
                </Select>
                <Select controlSize="sm" wrapperClassName={s.filtro} aria-label="Almacén" value={movementWarehouseFilter} onChange={(e) => setMovementWarehouseFilter(e.target.value)}>
                  <option value="">Todos los almacenes</option>
                  {opcionesAlmacen}
                </Select>
                <Select controlSize="sm" wrapperClassName={s.filtro} aria-label="Tipo de movimiento" value={movementTypeFilter} onChange={(e) => setMovementTypeFilter(e.target.value)}>
                  <option value="">Todos los tipos</option>
                  {Object.entries(MOVEMENT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                <DateInput controlSize="sm" className={s.fechaFiltro} aria-label="Desde" title="Desde" value={movementFromDate} onChange={(e) => setMovementFromDate(e.target.value)} />
                <DateInput controlSize="sm" className={s.fechaFiltro} aria-label="Hasta" title="Hasta" value={movementToDate} min={movementFromDate || undefined} onChange={(e) => setMovementToDate(e.target.value)} />
                {hasMovementFilters && (
                  <Button variant="ghost" size="sm" onClick={clearMovementFilters}>Limpiar filtros</Button>
                )}
              </div>
            </ModuleToolbar>
          }
          loading={movementsLoading && movements.length === 0}
          empty={visibleMovements.length === 0}
          emptyState={{
            icon: <SwapHorizOutlined />,
            title: hasMovementFilters ? "Ningún movimiento con esos filtros" : "Aún no hay movimientos",
            description: hasMovementFilters ? "Cambia las fechas o quita algún filtro." : "Registra una entrada, salida o traspaso para ver el historial aquí.",
            tone: hasMovementFilters ? "neutral" : "brand",
            action: hasMovementFilters ? (
              <Button size="sm" variant="secondary" onClick={clearMovementFilters}>Limpiar filtros</Button>
            ) : puede.mover ? (
              <Button size="sm" variant="primary" onClick={abrirEntrada}>Registrar movimiento</Button>
            ) : undefined,
          }}
          footer={
            movements.length >= 500 ? (
              <ListFooter>Los 500 movimientos más recientes. Para ver anteriores, elige fechas o un producto.</ListFooter>
            ) : visibleMovements.length > 0 ? (
              <ListFooter total={visibleMovements.length} unit="movimientos" />
            ) : undefined
          }
        >
          <DataTable
            columns={movementColumns}
            rows={visibleMovements}
            rowKey={(m) => m.id}
            ariaLabel="Movimientos de inventario"
            rowActionsLabel="Comprobante"
            onRowClick={(m) => (m.product?.id ? void openProductTrace(m.product.id, m.product.sku, m.product.name) : undefined)}
            rowActions={(m) => (
              <Button
                size="sm"
                variant="ghost"
                iconStart={<PictureAsPdfOutlined fontSize="small" />}
                aria-label={`Descargar comprobante ${m.movementNumber}`}
                onClick={(e) => { e.stopPropagation(); void downloadMovementSlip(m.id); }}
              >
                PDF
              </Button>
            )}
          />
        </ModulePage>
      )}

      {tab === "lotes" && (
        <ModulePage
          listLabel="Lotes"
          stats={
            !lotsLoading || lots.length > 0 ? (
              <StatRow ariaLabel="Resumen de lotes" cols={2}>
                <Stat label="Lotes registrados" value={lots.length} icon={<Inventory2Outlined />} />
                <Stat
                  label="Por caducar o caducados"
                  value={expiringLotsCount}
                  hint="Caducan en 30 días o menos"
                  tone={expiringLotsCount > 0 ? "warning" : "default"}
                  icon={<EventBusyOutlined />}
                  iconTone={expiringLotsCount > 0 ? "warning" : "neutral"}
                  semaforo={expiringLotsCount > 0 ? "ambar" : "verde"}
                />
              </StatRow>
            ) : undefined
          }
          before={
            showLotForm ? (
              <form onSubmit={(e) => { e.preventDefault(); void saveLot(); }}>
                <FormSection title={loteAbierto ? "Corregir lote" : "Nuevo lote"} description="Trazabilidad por lote, con aviso cuando se acerca la fecha de caducidad.">
                  <FieldGrid>
                    <Field label="Número de lote" required>
                      <Input value={lotForm.lotNumber} onChange={(e) => setLotForm((f) => ({ ...f, lotNumber: e.target.value }))} placeholder="LOTE-2026-001" autoFocus />
                    </Field>
                    <Field label="Producto" required>
                      <Select value={lotForm.productId} onChange={(e) => setLotForm((f) => ({ ...f, productId: e.target.value }))}>
                        <option value="">Elige el producto</option>
                        {opcionesProducto}
                      </Select>
                    </Field>
                    <Field label="Fecha de fabricación" optional>
                      <DateInput value={lotForm.manufacturingDate} onChange={(e) => setLotForm((f) => ({ ...f, manufacturingDate: e.target.value }))} />
                    </Field>
                    <Field label="Fecha de caducidad" optional>
                      <DateInput value={lotForm.expirationDate} min={lotForm.manufacturingDate || undefined} onChange={(e) => setLotForm((f) => ({ ...f, expirationDate: e.target.value }))} />
                    </Field>
                    <Field label="Notas" optional fullWidth>
                      <Input value={lotForm.notes} onChange={(e) => setLotForm((f) => ({ ...f, notes: e.target.value }))} />
                    </Field>
                  </FieldGrid>
                  {lotSaveErr && (
                    <Alert tone="danger" role="alert" dense className={s.avisoForm}>
                      {lotSaveErr}
                    </Alert>
                  )}
                  <div className={s.acciones}>
                    <Button variant="secondary" onClick={() => { setShowLotForm(false); setLotSaveErr(null); }}>Cancelar</Button>
                    {loteAbierto ? <Button variant="ghost" onClick={() => pedirBorrarLote(loteAbierto)} disabled={savingLot}>Borrar lote</Button> : null}
                    <Button type="submit" variant="primary" loading={savingLot}>{loteAbierto ? "Guardar" : "Crear lote"}</Button>
                  </div>
                </FormSection>
              </form>
            ) : undefined
          }
          toolbar={
            <ModuleToolbar
              end={
                <>
                  {lots.length > 0 && (
                    <Button variant="ghost" size="sm" iconStart={<FileDownloadOutlined fontSize="small" />} onClick={() => exportToExcel(
                      lots.map((l) => ({
                        lote: l.lotNumber,
                        sku: l.product?.sku ?? "",
                        producto: l.product?.name ?? "",
                        fabricacion: l.manufacturingDate ? String(l.manufacturingDate).slice(0, 10) : "",
                        caducidad: l.expirationDate ? String(l.expirationDate).slice(0, 10) : "",
                        notas: l.notes ?? "",
                      })),
                      [
                        { key: "lote", label: "Lote" },
                        { key: "sku", label: "SKU" },
                        { key: "producto", label: "Producto" },
                        { key: "fabricacion", label: "Fabricación" },
                        { key: "caducidad", label: "Caducidad" },
                        { key: "notas", label: "Notas" },
                      ],
                      "lotes-inventario",
                      "Lotes",
                    )}>Excel</Button>
                  )}
                  {puede.mover && !showLotForm ? (
                    <Button variant="tonal" size="sm" iconStart={<AddOutlined fontSize="small" />} onClick={abrirNuevoLote}>Nuevo lote</Button>
                  ) : null}
                </>
              }
            >
              <p className={s.toolbarTexto}>Trazabilidad por lote, con aviso cuando se acerca la fecha de caducidad.</p>
            </ModuleToolbar>
          }
          loading={lotsLoading && lots.length === 0}
          empty={lots.length === 0}
          emptyState={{
            icon: <EventBusyOutlined />,
            title: "Aún no hay lotes",
            description: "Registra el primer lote para rastrear fabricación y caducidad.",
            action: puede.mover && !showLotForm ? <Button size="sm" variant="tonal" onClick={abrirNuevoLote}>Nuevo lote</Button> : undefined,
          }}
        >
          <DataTable columns={lotColumns} rows={lots} rowKey={(l) => l.id} ariaLabel="Lotes" onRowClick={(l) => (l.product ? void openProductTrace(l.product.id, l.product.sku, l.product.name) : undefined)} />
        </ModulePage>
      )}

      {tab === "valuacion" && (
        <ModulePage
          listLabel="Valuación"
          stats={
            !valuationLoading || valuation.length > 0 ? (
              <StatRow ariaLabel="Resumen de valuación" cols={2}>
                <Stat label="Valor total" value={<Money value={totalValuation} compact />} tone="brand" icon={<PaidOutlined />} />
                <Stat label="Productos valuados" value={valuation.length} icon={<Inventory2Outlined />} iconTone="neutral" />
              </StatRow>
            ) : undefined
          }
          toolbar={
            <ModuleToolbar
              end={
                valuation.length > 0 ? (
                  <Button variant="ghost" size="sm" iconStart={<FileDownloadOutlined fontSize="small" />} onClick={() => exportToExcel(
                    valuation.map((v) => ({
                      sku: v.product?.sku ?? "",
                      producto: v.product?.name ?? "",
                      almacen: v.warehouse?.name ?? "",
                      cantidad: Number(v.quantity),
                      disponible: Number(v.availableQty),
                      costoUnit: Number(v.unitCost ?? 0),
                      valor: v.totalValue,
                    })),
                    [
                      { key: "sku", label: "SKU" },
                      { key: "producto", label: "Producto" },
                      { key: "almacen", label: "Almacén" },
                      { key: "cantidad", label: "Cantidad" },
                      { key: "disponible", label: "Disponible" },
                      { key: "costoUnit", label: "Costo unit." },
                      { key: "valor", label: "Valor total" },
                    ],
                    "valuacion-inventario",
                    "Valuación",
                  )}>Excel</Button>
                ) : undefined
              }
            >
              <div className={s.filtros}>
                <Select controlSize="sm" wrapperClassName={s.filtroAncho} aria-label="Almacén" value={valuationWarehouseFilter} onChange={(e) => setValuationWarehouseFilter(e.target.value)}>
                  <option value="">Todos los almacenes</option>
                  {opcionesAlmacen}
                </Select>
                {valuationWarehouseFilter && (
                  <Button variant="ghost" size="sm" onClick={() => setValuationWarehouseFilter("")}>Limpiar filtro</Button>
                )}
              </div>
              <p className={s.toolbarTexto}>Costo unitario y valor total por producto y almacén, con el método de valuación configurado.</p>
            </ModuleToolbar>
          }
          loading={valuationLoading && valuation.length === 0}
          empty={valuation.length === 0}
          emptyState={{
            icon: <PaidOutlined />,
            title: "Sin datos de valuación",
            description: "Registra stock en un almacén para calcular el valor del inventario.",
            action: puede.mover ? <Button size="sm" variant="secondary" onClick={abrirEntrada}>Entrada de stock</Button> : undefined,
          }}
          footer={valuation.length > 0 ? <ListFooter total={valuation.length} unit="registros" /> : undefined}
        >
          <DataTable columns={valuationColumns} rows={valuation} rowKey={(v) => v.id} ariaLabel="Valuación" onRowClick={(v) => (v.product ? void openProductTrace(v.product.id, v.product.sku, v.product.name) : undefined)} />
        </ModulePage>
      )}

      {tab === "conteos" && (
        <div className={s.pila}>
          <Card aria-label="Conteos cíclicos">
            <CardHead
              title="Conteos cíclicos"
              subtitle="Programa un conteo físico, captura lo que encuentres y ciérralo: la diferencia se ajusta sola en el stock."
              actions={puede.mover && !showScheduleForm ? (
                <Button variant="tonal" size="sm" iconStart={<AddOutlined fontSize="small" />} onClick={() => setShowScheduleForm(true)}>Programar conteo</Button>
              ) : undefined}
            />
            {showScheduleForm && (
              <form className={s.subpanel} onSubmit={(e) => { e.preventDefault(); void submitSchedule(); }}>
                <p className={s.subpanelTitulo}>Programar conteo</p>
                <FieldGrid>
                  <Field label="Almacén" required>
                    <Select value={scheduleForm.warehouseId} onChange={(e) => setScheduleForm((f) => ({ ...f, warehouseId: e.target.value }))}>
                      <option value="">Elige el almacén</option>
                      {opcionesAlmacen}
                    </Select>
                  </Field>
                  <Field label="Fecha" required>
                    <DateInput value={scheduleForm.scheduledFor} onChange={(e) => setScheduleForm((f) => ({ ...f, scheduledFor: e.target.value }))} />
                  </Field>
                  <Field label="Notas" optional fullWidth hint="Se toma la existencia de hoy como punto de partida para comparar.">
                    <Input value={scheduleForm.notes} onChange={(e) => setScheduleForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Conteo trimestral, auditoría sorpresa…" />
                  </Field>
                </FieldGrid>
                <div className={s.acciones}>
                  <Button variant="secondary" onClick={() => setShowScheduleForm(false)}>Cancelar</Button>
                  <Button type="submit" variant="primary" disabled={!scheduleForm.warehouseId || !scheduleForm.scheduledFor} loading={savingSchedule}>
                    Programar conteo
                  </Button>
                </div>
              </form>
            )}

            {activeCount && (
              <div className={s.subpanel}>
                <div className={s.subpanelCabeza}>
                  <p className={s.subpanelTitulo}>
                    Conteo {activeCount.countNumber} · {activeCount.warehouse?.name}{" "}
                    <Badge tone={TONO_DE_VARIANTE[varianteConteo(activeCount.status)]} size="sm" dot>
                      {CYCLE_COUNT_STATUS_LABEL[activeCount.status] ?? "Sin estado"}
                    </Badge>
                  </p>
                  <Button variant="ghost" size="sm" onClick={() => setActiveCount(null)}>Cerrar panel</Button>
                </div>
                {errorConteo ? (
                  <Alert
                    tone="danger"
                    role="alert"
                    action={
                      <Button size="sm" variant="secondary" onClick={() => void openCapture(activeCount)}>
                        Reintentar
                      </Button>
                    }
                  >
                    {errorConteo}
                  </Alert>
                ) : !activeCount.items ? (
                  <SkeletonRows rows={3} label="Abriendo el conteo" />
                ) : activeCountItems.length === 0 ? (
                  <p className={s.tenueNum}>Este conteo no tiene artículos.</p>
                ) : (
                  <>
                    <div className={`${s.conteoFila} ${s.conteoCabeza}`} aria-hidden="true">
                      <span>Producto</span><span>Sistema</span><span>Contado</span><span>Diferencia</span>
                    </div>
                    <div className={s.conteoLista}>
                      {activeCountItems.map((it) => {
                        const counted = captureQty[it.productId] ?? "";
                        const variance = counted !== "" ? Number(counted) - Number(it.expectedQty) : (it.varianceQty != null ? Number(it.varianceQty) : null);
                        const nombre = it.product?.name ?? "Producto";
                        const signo = variance == null ? "nulo" : variance === 0 ? "cero" : variance > 0 ? "mas" : "menos";
                        return (
                          <div key={it.id} className={s.conteoFila}>
                            <NombreProducto nombre={nombre} meta={it.product?.sku} />
                            <span className={s.tenueNum}>{cantidad(it.expectedQty)}</span>
                            <Input
                              controlSize="sm"
                              className={s.num}
                              type="number"
                              inputMode="decimal"
                              disabled={activeCountClosed || !puede.mover}
                              value={counted}
                              onChange={(e) => setCaptureQty((q) => ({ ...q, [it.productId]: e.target.value }))}
                              placeholder="Contado"
                              aria-label={`Cantidad contada de ${nombre}`}
                            />
                            <span className={s.diferencia} data-signo={signo}>
                              {variance == null ? "—" : variance > 0 ? `+${variance}` : variance}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {!activeCountClosed && puede.mover && (
                      <div className={s.acciones}>
                        <Button variant="secondary" onClick={() => void submitCapture()} loading={savingCapture}>Guardar captura</Button>
                        <Button variant="primary" onClick={pedirCerrarConteo} loading={closingCount}>Cerrar y ajustar stock</Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {cycleCountsLoading && cycleCounts.length === 0 ? (
              <div className={s.carga}>
                <SkeletonRows rows={4} label="Cargando conteos" />
              </div>
            ) : (
              <DataTable
                columns={cycleCountColumns}
                rows={cycleCounts}
                rowKey={(c) => c.id}
                flush
                ariaLabel="Conteos cíclicos"
                rowActions={accionesConteo}
                rowActionsLabel="Acciones"
                emptyTitle="Sin conteos programados"
                emptyDescription="Programa un conteo para comparar el stock físico contra el sistema."
                emptyAction={puede.mover && !showScheduleForm ? <Button size="sm" variant="tonal" onClick={() => setShowScheduleForm(true)}>Programar conteo</Button> : undefined}
              />
            )}
          </Card>

          <Card aria-label="Reservas de stock">
            <CardHead
              title="Reservas de stock"
              subtitle="Aparta stock para una cotización u orden sin sacarlo del almacén."
              actions={puede.mover && !showReservationForm ? (
                <Button variant="tonal" size="sm" iconStart={<AddOutlined fontSize="small" />} onClick={() => setShowReservationForm(true)}>Nueva reserva</Button>
              ) : undefined}
            />
            {showReservationForm && (
              <form className={s.subpanel} onSubmit={(e) => { e.preventDefault(); void submitReservation(); }}>
                <p className={s.subpanelTitulo}>Nueva reserva</p>
                <FieldGrid>
                  <Field label="Producto" required>
                    <Select value={reservationForm.productId} onChange={(e) => setReservationForm((f) => ({ ...f, productId: e.target.value }))}>
                      <option value="">Elige el producto</option>
                      {opcionesProducto}
                    </Select>
                  </Field>
                  <Field label="Almacén" required>
                    <Select value={reservationForm.warehouseId} onChange={(e) => setReservationForm((f) => ({ ...f, warehouseId: e.target.value }))}>
                      <option value="">Elige el almacén</option>
                      {opcionesAlmacen}
                    </Select>
                  </Field>
                  <Field label="Cantidad" required>
                    <Input className={s.num} type="number" inputMode="decimal" min={1} value={reservationForm.quantity} onChange={(e) => setReservationForm((f) => ({ ...f, quantity: +e.target.value }))} />
                  </Field>
                  <Field label="Vence" optional>
                    <DateInput value={reservationForm.expiresAt} onChange={(e) => setReservationForm((f) => ({ ...f, expiresAt: e.target.value }))} />
                  </Field>
                  <Field label="Motivo" required fullWidth>
                    <Input value={reservationForm.reason} onChange={(e) => setReservationForm((f) => ({ ...f, reason: e.target.value }))} placeholder="Cotización COT-000123, orden de cliente…" />
                  </Field>
                </FieldGrid>
                <div className={s.acciones}>
                  <Button variant="secondary" onClick={() => setShowReservationForm(false)}>Cancelar</Button>
                  <Button type="submit" variant="primary" disabled={!reservationForm.productId || !reservationForm.warehouseId || !reservationForm.reason.trim()} loading={savingReservation}>
                    Reservar
                  </Button>
                </div>
              </form>
            )}
            {reservationsLoading && reservations.length === 0 ? (
              <div className={s.carga}>
                <SkeletonRows rows={4} label="Cargando reservas" />
              </div>
            ) : reservations.length === 0 ? null : (
              <DataTable
                columns={reservationColumns}
                rows={reservations}
                rowKey={(r) => r.id}
                flush
                ariaLabel="Reservas de stock"
                onRowClick={(r) => (r.product ? void openProductTrace(r.product.id, r.product.sku, r.product.name) : undefined)}
                rowActions={accionesReserva}
                rowActionsLabel="Acciones"
                emptyTitle="Sin reservas activas"
                emptyDescription="Reserva stock para apartarlo a una cotización u orden sin despacharlo todavía."
                emptyAction={puede.mover && !showReservationForm ? <Button size="sm" variant="tonal" onClick={() => setShowReservationForm(true)}>Nueva reserva</Button> : undefined}
              />
            )}
          </Card>
        </div>
      )}

      {productTrace && (
        <HistorialProducto
          traza={productTrace}
          loading={productTraceLoading}
          exportingPdf={exportingPdf}
          onPdf={() => void downloadMovementsPdf({ productId: productTrace.productId })}
          onClose={cerrarHistorial}
        />
      )}

      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </div>
  );
}
