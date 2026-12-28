"use client";

/**
 * Almacén de Core (`/erp/almacen`, maqueta del 24-12-2026): abre en el Resumen (qué frena una obra, qué se movió hoy,
 * qué herramienta anda fuera, qué conteo toca) y desde ahí se entra a cada vista. Inventario, movimientos, lotes,
 * valuación, conteos y análisis son las de `VistaAlmacen`, con sus filtros y exportaciones.
 *
 * Herramientas es una pestaña que lleva a su módulo, no una copia (Adam, 13-12-2026: «¿por qué en almacén tienes
 * herramientas cuando ya existe un módulo de herramientas?»).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import QrCodeScannerRoundedIcon from "@mui/icons-material/QrCodeScannerRounded";
import { Alert, Button, EmptyState, PageHead, SkeletonRows, Tabs, type TabItem } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { VistaAlmacen, type WarehouseView } from "../warehouse/VistaAlmacen";
import ReabastecimientoPanel from "@/components/almacen/ReabastecimientoPanel";
import ScannerAlmacenPanel from "@/components/almacen/ScannerAlmacenPanel";
import PedidosCompraPanel from "@/components/almacen/PedidosCompraPanel";
import PorRecibirPanel from "@/components/almacen/PorRecibirPanel";
import BusquedaRapidaInventario from "@/components/almacen/BusquedaRapidaInventario";
import { permisosDeAlmacen } from "@/lib/almacen-access";
import { leerResumenAlmacen, type ResumenAlmacen } from "@/lib/almacen-resumen-api";
import { esMismaPagina, type ResultadoBusqueda } from "@/lib/busqueda-inventario-api";
import { errorSeguidoDe, formatApiError } from "@/lib/erp-api";
import { listarMisPedidos, type MisPedidosCompra } from "@/lib/pedidos-compra-api";
import { listarPorRecibir, type PorRecibir } from "@/lib/por-recibir-api";
import Resumen from "./_piezas/Resumen";
import s from "./almacen-portada.module.css";

const HERRAMIENTAS = "/erp/almacen/herramientas";

const PESTANAS = [
  { key: "resumen", label: "Resumen" },
  { key: "inventario", label: "Inventario" },
  { key: "movimientos", label: "Movimientos" },
  { key: "herramientas", label: "Herramientas" },
  { key: "material", label: "Material" },
  { key: "conteos", label: "Conteos" },
  { key: "reabastecimiento", label: "Reabastecimiento" },
  { key: "pedidos", label: "Pedir compra" },
  { key: "por-recibir", label: "Por recibir" },
  { key: "lotes", label: "Lotes" },
  { key: "valuacion", label: "Valuación" },
  { key: "dashboard", label: "Análisis" },
] as const;

type Pestana = (typeof PESTANAS)[number]["key"] | "scanner";

/** Las pestañas que pinta la vista de almacén: una sola, que se queda montada al pasar entre ellas. */
const VISTAS_STOCK: readonly WarehouseView[] = ["inventario", "movimientos", "conteos", "lotes", "valuacion", "dashboard"];

function esVistaStock(p: Pestana): p is WarehouseView {
  return (VISTAS_STOCK as readonly string[]).includes(p);
}

function pestanaValida(valor: string | null): Pestana | null {
  if (valor === "scanner") return "scanner";
  return PESTANAS.some((p) => p.key === valor && p.key !== "herramientas" && p.key !== "material") ? (valor as Pestana) : null;
}

const HOY = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", timeZone: "America/Mexico_City" });

export default function AlmacenPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const router = useRouter();
  const pathname = usePathname();
  const permisos = useMemo(() => permisosDeAlmacen(user), [user]);
  const [tab, setTab] = useState<Pestana>("resumen");

  const [resumen, setResumen] = useState<ResumenAlmacen | null>(null);
  const [errorResumen, setErrorResumen] = useState<string | null>(null);
  // «Pedir compra» sale solo a quien la API se lo abre.
  const [misPedidos, setMisPedidos] = useState<MisPedidosCompra | null>(null);
  const puedePedir = misPedidos?.puedePedir === true;
  // «Por recibir», igual: solo a quien mueve existencias, y si algo viene en camino.
  const [porRecibir, setPorRecibir] = useState<PorRecibir | null>(null);

  // Abrir un artículo desde la búsqueda rápida vuelve a montar el inventario, que lee
  // `?producto=` al montar (el router no lo vuelve a montar si solo cambia la query).
  const [vueltasInventario, setVueltasInventario] = useState(0);
  // Un solo buscador: lo que se escribe arriba también filtra la tabla de inventario.
  const [textoBusqueda, setTextoBusqueda] = useState("");
  const [vueltasBusqueda, setVueltasBusqueda] = useState(0);
  const [filasInventario, setFilasInventario] = useState(0);
  // Las acciones de la vista van junto al título, como en las demás pantallas.
  const [slotAcciones, setSlotAcciones] = useState<HTMLDivElement | null>(null);
  // Lo que se pide desde fuera de la vista de almacén: capturar un movimiento, abrir un conteo o programarlo.
  const [abrir, setAbrir] = useState<{ que: "movimiento" | "conteo" | "programar"; id?: number; vez: number } | null>(null);
  const peticion = useRef(0);

  const cargarResumen = useCallback(async () => {
    if (!token) return;
    try {
      setResumen(await leerResumenAlmacen(token));
      setErrorResumen(null);
    } catch (e) {
      // Un refresco fallido deja a la vista lo que ya estaba.
      setErrorResumen(formatApiError(e, "No se pudo cargar el resumen del almacén"));
    }
  }, [token]);

  useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  const cargarPedidos = useCallback(async () => {
    if (!token) return;
    // Si falla, la pestaña conserva lo que ya tenía; el resto del almacén no depende de esto.
    await listarMisPedidos(token)
      .then(setMisPedidos)
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    void cargarPedidos();
  }, [cargarPedidos]);

  const cargarPorRecibir = useCallback(async () => {
    if (!token) return;
    await listarPorRecibir(token)
      .then(setPorRecibir)
      .catch(() => undefined);
  }, [token]);

  useEffect(() => {
    void cargarPorRecibir();
  }, [cargarPorRecibir]);

  /** Un movimiento, una herramienta o un pedido cambian las cuentas de las pestañas. */
  const recargar = useCallback(async () => {
    await Promise.all([cargarResumen(), cargarPedidos(), cargarPorRecibir()]);
  }, [cargarResumen, cargarPedidos, cargarPorRecibir]);

  const limpiarBusqueda = useCallback(() => {
    setTextoBusqueda("");
    setVueltasBusqueda((n) => n + 1);
  }, []);

  // Los avisos traen `?tab=`: reabastecimiento, un movimiento o una revisión de kit.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pedida = params.get("tab");
    // Los avisos viejos de herramientas y kits caían aquí: ahora van a su módulo.
    if (pedida === "herramientas" || pedida === "kits") {
      const destino = new URLSearchParams();
      destino.set("tab", pedida === "kits" ? "kits" : "requests");
      const resaltado = params.get("highlight");
      if (resaltado) destino.set("highlight", resaltado);
      router.replace(`${HERRAMIENTAS}?${destino.toString()}`);
      return;
    }
    // El material para una persona vive junto a Herramientas: todos lo piden, no solo quien ve el almacén.
    if (pedida === "material") {
      router.replace(`${HERRAMIENTAS}?${params.toString()}`);
      return;
    }
    const desdeUrl = pestanaValida(pedida);
    if (desdeUrl) setTab(desdeUrl);
    // Un aviso o la búsqueda global traen el artículo o el movimiento sin decir la pestaña.
    else if (params.get("movementId")) setTab("movimientos");
    else if (params.get("producto") || params.get("productId")) setTab("inventario");
  }, [pathname, router]);

  // La pestaña queda en la URL para que recargar o compartir el enlace caiga en el mismo sitio.
  const cambiarTab = useCallback(
    (siguiente: Pestana) => {
      if (siguiente === "herramientas") {
        router.push(HERRAMIENTAS);
        return;
      }
      if (siguiente === "material") {
        router.push(`${HERRAMIENTAS}?tab=material`);
        return;
      }
      setTab(siguiente);
      const params = new URLSearchParams(window.location.search);
      params.set("tab", siguiente);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router],
  );

  /** Un artículo cae aquí mismo (`/erp/almacen?producto=`): inventario filtrado a ese producto. */
  const abrirDesdeBusqueda = useCallback(
    (resultado: ResultadoBusqueda, href: string) => {
      if (resultado.origen !== "articulo" || !esMismaPagina(href, pathname)) return false;
      window.history.pushState(null, "", href);
      setTab("inventario");
      setVueltasInventario((n) => n + 1);
      // El artículo ya quedó filtrado; un código escaneado no está en la tabla y la dejaría vacía.
      limpiarBusqueda();
      return true;
    },
    [pathname, limpiarBusqueda],
  );

  const capturarMovimiento = useCallback(() => {
    // Desde una vista de almacén el formulario se abre encima; desde las demás, sobre Movimientos.
    if (!esVistaStock(tab)) cambiarTab("movimientos");
    setAbrir({ que: "movimiento", vez: ++peticion.current });
  }, [tab, cambiarTab]);

  const abrirConteo = useCallback(
    (id: number | null) => {
      cambiarTab("conteos");
      setAbrir({ que: id ? "conteo" : "programar", id: id ?? undefined, vez: ++peticion.current });
    },
    [cambiarTab],
  );

  const vistaStock = esVistaStock(tab) ? tab : null;
  const embebida = useMemo(
    () => ({
      views: VISTAS_STOCK,
      vista: vistaStock ?? undefined,
      onVista: cambiarTab,
      busqueda: textoBusqueda,
      onLimpiarBusqueda: limpiarBusqueda,
      onFilasBuscadas: setFilasInventario,
      slotAcciones,
      abrir,
      onAbierto: () => setAbrir(null),
      onCambio: () => void recargar(),
    }),
    [vistaStock, cambiarTab, textoBusqueda, limpiarBusqueda, slotAcciones, abrir, recargar],
  );

  const pestanas = useMemo<ReadonlyArray<TabItem<Pestana>>>(() => {
    const llegando = porRecibir?.ordenes.length || undefined;
    const cuenta: Partial<Record<Pestana, number>> = resumen
      ? {
          "por-recibir": llegando,
          inventario: resumen.articulos,
          movimientos: resumen.movimientosDeHoy.total || undefined,
          herramientas: resumen.herramientas?.total,
          conteos: resumen.conteo.abiertos || undefined,
          reabastecimiento: resumen.porReponer || undefined,
        }
      : {};
    return PESTANAS.filter((p) => {
      if (p.key === "herramientas") return Boolean(resumen?.herramientas);
      if (p.key === "material") return permisos.mover;
      if (p.key === "pedidos") return puedePedir;
      if (p.key === "por-recibir") return porRecibir?.puedeRecibir === true && (Boolean(llegando) || Boolean(porRecibir.recibidas?.length) || tab === "por-recibir");
      // La valuación es puro dinero: quien no ve precios la tendría vacía.
      if (p.key === "valuacion") return !resumen || resumen.valor !== null || tab === "valuacion";
      return true;
    }).map((p) => ({ id: p.key, label: p.label, count: cuenta[p.key] }));
  }, [resumen, permisos.mover, puedePedir, porRecibir, tab]);

  return (
    <>
      <PageHead
        area={`Almacén · ${HOY.format(new Date()).replace(/[.,]/g, "").replace(" de ", " ")}`}
        title="Almacén y herramientas"
        actions={
          <div className={s.acciones}>
            {vistaStock ? <div ref={setSlotAcciones} className={s.acciones} /> : null}
            {permisos.mover && tab !== "scanner" ? (
              <Button variant="secondary" iconStart={<QrCodeScannerRoundedIcon fontSize="small" />} onClick={() => cambiarTab("scanner")}>
                Escanear
              </Button>
            ) : null}
            {permisos.mover ? (
              <Button variant="primary" iconStart={<AddRoundedIcon fontSize="small" />} onClick={capturarMovimiento}>
                Entrada o salida
              </Button>
            ) : null}
          </div>
        }
        tabs={<Tabs ariaLabel="Secciones de almacén" value={tab === "scanner" ? null : tab} onChange={cambiarTab} items={pestanas} todasVisibles />}
      />

      <div className={s.cuerpo}>
        {tab === "resumen" ? (
          !resumen && errorResumen ? (
            <EmptyState
              title="No se pudo cargar el resumen"
              description={errorResumen}
              tone="danger"
              action={
                <Button variant="secondary" onClick={() => void cargarResumen()}>
                  Reintentar
                </Button>
              }
            />
          ) : (
            <>
              {errorResumen ? (
                <Alert
                  tone="warning"
                  role="alert"
                  action={
                    <Button size="sm" variant="secondary" onClick={() => void cargarResumen()}>
                      Reintentar
                    </Button>
                  }
                >
                  {errorSeguidoDe(errorResumen, "Se muestra lo último que cargó.")}
                </Alert>
              ) : null}
              <Resumen token={token} datos={resumen} puedePedir={puedePedir} onIr={cambiarTab} onConteo={abrirConteo} onCambio={() => void recargar()} />
            </>
          )
        ) : null}

        {/*
          Búsqueda rápida de todo lo que hay (herramientas, equipo, consumibles, por medida).
          En el escáner no va: ahí el lector manda, y una caja con el foco le quitaría las lecturas.
          Por lo mismo solo toma el foco en las pestañas que no escuchan el lector.
        */}
        {tab !== "scanner" && tab !== "resumen" && tab !== "pedidos" && tab !== "por-recibir" && (
          <BusquedaRapidaInventario
            // Hermana de <VistaAlmacen>: las dos llaves cuentan desde 0, así que llevan prefijo para no chocar.
            key={`busqueda-${vueltasBusqueda}`}
            tipoInicial="TODOS"
            qInicial={textoBusqueda}
            autoFocus={tab === "inventario" || tab === "movimientos" || tab === "reabastecimiento"}
            onAbrir={abrirDesdeBusqueda}
            onTexto={setTextoBusqueda}
            tablaDebajo={tab === "inventario" && filasInventario > 0}
          />
        )}

        {/* Inventario y sus vistas hermanas: la pantalla de almacén, sin su encabezado. */}
        {vistaStock && <VistaAlmacen key={`inventario-${vueltasInventario}`} embedded={embebida} />}

        {tab === "scanner" && <ScannerAlmacenPanel />}

        {tab === "reabastecimiento" && <ReabastecimientoPanel />}

        {tab === "por-recibir" &&
          (porRecibir?.puedeRecibir ? (
            <PorRecibirPanel token={token} datos={porRecibir} onCambio={recargar} />
          ) : porRecibir ? (
            <EmptyState title="Aquí se recibe la mercancía comprada" description="Tu cuenta no tiene ese paso. Lo hace quien mueve el almacén." />
          ) : (
            <SkeletonRows rows={3} />
          ))}

        {tab === "pedidos" &&
          (misPedidos?.puedePedir ? (
            <PedidosCompraPanel token={token} pedidos={misPedidos.pedidos} onCambio={recargar} />
          ) : misPedidos ? (
            <EmptyState title="Aquí se piden compras de material" description="Tu cuenta no tiene ese paso. Si te hace falta algo, díselo a tu encargado." />
          ) : (
            <SkeletonRows rows={3} />
          ))}
      </div>
    </>
  );
}
