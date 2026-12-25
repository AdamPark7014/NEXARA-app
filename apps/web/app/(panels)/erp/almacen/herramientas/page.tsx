"use client";

/**
 * Herramientas (`/erp/almacen/herramientas`, maqueta del 24-12-2026). Quien decide abre en lo que espera respuesta, con
 * lo que no ha vuelto y los kits a un lado; quien consulta, en el inventario con quién trae cada una; el resto del
 * personal, en su kit y lo que pidió. Qué ve cada quien sale de `accesoHerramientas`, con los permisos que revisa la API.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import HandymanOutlinedIcon from "@mui/icons-material/HandymanOutlined";
import PeopleOutlineRoundedIcon from "@mui/icons-material/PeopleOutlineRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import { Alert, Button, PageHead, SkeletonRows, Stat, StatRow, Tabs, type TabItem } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import ToolInventoryPanel from "@/components/ToolInventoryPanel";
import ToolMyKitPanel from "@/components/ToolMyKitPanel";
import ToolRenewalsTable from "@/components/ToolRenewalsTable";
import ToolRequestsTable from "@/components/ToolRequestsTable";
import ToolUserKitPanel from "@/components/ToolUserKitPanel";
import BusquedaRapidaInventario from "@/components/almacen/BusquedaRapidaInventario";
import HerramientasPorEtiquetaPanel from "@/components/almacen/HerramientasPorEtiquetaPanel";
import KitInspeccionesPanel from "@/components/almacen/KitInspeccionesPanel";
import RecoleccionAlmacenPanel from "@/components/almacen/RecoleccionAlmacenPanel";
import FormularioHerramienta from "@/components/herramientas/FormularioHerramienta";
import MisPrestamos from "@/components/herramientas/MisPrestamos";
import FormularioMaterial from "@/components/material/FormularioMaterial";
import Material from "@/components/material/Material";
import { getSocketBaseUrl } from "@/lib/api-base";
import { esMismaPagina, type ResultadoBusqueda } from "@/lib/busqueda-inventario-api";
import { errorSeguidoDe, formatApiError } from "@/lib/erp-api";
import { contar } from "@/lib/plural";
import { leerResumenHerramientas, type ResumenHerramientas } from "@/lib/herramientas-api";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import { accesoHerramientas, type AccesoHerramientas } from "@/lib/tools-access";
import portada from "../almacen-portada.module.css";
import Lateral from "./_piezas/Lateral";
import OtraFecha, { type PrestamoPorMover } from "./_piezas/OtraFecha";
import PorAprobar from "./_piezas/PorAprobar";
import s from "./_piezas/herramientas.module.css";

type Pestana = "inventory" | "requests" | "approvals" | "renewals" | "kits" | "mykit" | "myloans" | "material";
/** Lo que se pide o se asigna, sobre la pestaña en la que se está. */
type Formulario = { que: "herramienta" | "material"; modo: "pedir" | "asignar" };

const PESTANAS: ReadonlyArray<{ id: Pestana; label: string; toca: (a: AccesoHerramientas) => boolean }> = [
  { id: "inventory", label: "Inventario", toca: (a) => a.consultar },
  { id: "requests", label: "Préstamos", toca: (a) => a.consultar },
  { id: "approvals", label: "Por aprobar", toca: (a) => a.decidir },
  { id: "renewals", label: "Renovaciones", toca: (a) => a.decidir },
  { id: "kits", label: "Kits por persona", toca: (a) => a.inventariar },
  { id: "mykit", label: "Mi kit", toca: (a) => a.pedir || !a.consultar },
  { id: "myloans", label: "Mis préstamos", toca: (a) => a.pedir },
  { id: "material", label: "Material", toca: (a) => a.pedir || a.material },
];

/** Dónde abre cada quien: quien decide, en lo que lo espera; quien consulta, en el inventario; los demás, en su kit. */
const alAbrir = (a: AccesoHerramientas): Pestana => (a.decidir ? "approvals" : a.consultar ? "inventory" : "mykit");

/** Lo que pide la dirección, si le toca. Un aviso para quien no tiene esa pestaña lo lleva a lo suyo. */
function pestanaPedida(pedida: string | null, a: AccesoHerramientas): Pestana | null {
  // El formulario para pedir era una vista (`?tab=myrequests`): ahora se abre sobre «Mis préstamos».
  if (pedida === "myrequests") return a.pedir ? "myloans" : null;
  const p = PESTANAS.find((x) => x.id === pedida);
  if (!p) return null;
  if (p.toca(a)) return p.id;
  if (pedida === "kits") return a.pedir ? "mykit" : null;
  return a.pedir && !a.consultar ? "myloans" : null;
}

/** Lo que cambia las cuentas de arriba. */
const MODELOS = ["ToolRequest", "ToolInventoryItem", "ToolRenewal", "ToolKitAssignment", "ToolKitEvent", "ToolKitInspection"];

export default function HerramientasPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const pathname = usePathname();
  // La sesión se renueva sola cada rato: solo cuenta como cambio si cambió lo que le toca a la persona.
  const { decidir, inventariar, consultar, pedir, material } = accesoHerramientas(user);
  const acceso = useMemo<AccesoHerramientas>(() => ({ decidir, inventariar, consultar, pedir, material }), [decidir, inventariar, consultar, pedir, material]);
  const [tab, setTab] = useState<Pestana>(() => alAbrir(acceso));
  const [resaltada, setResaltada] = useState<string | null>(null);
  // La búsqueda rápida trae `?herramienta=<id>&q=<nombre>`; el alta de artículo, `?nueva=1`.
  const [busqueda, setBusqueda] = useState("");
  const [abrirAlta, setAbrirAlta] = useState(false);
  // El inventario lee la búsqueda y el alta al montar: se vuelve a montar con ellos.
  const [vueltas, setVueltas] = useState(0);
  const [movimientosPorEtiqueta, setMovimientosPorEtiqueta] = useState(0);

  const [resumen, setResumen] = useState<ResumenHerramientas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [mover, setMover] = useState<PrestamoPorMover | null>(null);

  const cargar = useCallback(async () => {
    if (!token || !acceso.consultar) return;
    try {
      setResumen(await leerResumenHerramientas(token));
      setError(null);
    } catch (e) {
      // Un refresco fallido deja a la vista lo que ya estaba.
      setError(formatApiError(e, "No se pudieron cargar las cuentas de herramientas"));
    }
  }, [token, acceso.consultar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!token || !acceso.consultar) return;
    const socket = createRealtimeSocket(getSocketBaseUrl(), { transports: ["polling", "websocket"] });
    let espera: ReturnType<typeof setTimeout> | null = null;
    socket.on("entity:updated", (cambio: { model?: string }) => {
      if (!cambio?.model || !MODELOS.includes(cambio.model) || espera) return;
      // Entregar una herramienta mueve varios registros a la vez: con una lectura basta.
      espera = setTimeout(() => {
        espera = null;
        void cargar();
      }, 600);
    });
    return () => {
      if (espera) clearTimeout(espera);
      socket.disconnect();
    };
  }, [token, acceso.consultar, cargar]);

  // `?tab=`, `?highlight=`, `?herramienta=` y `?nueva=1` se leen de la dirección al llegar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const texto = (params.get("q") ?? "").trim();
    const nueva = params.get("nueva") === "1" && acceso.inventariar;
    const highlight = params.get("highlight");
    const alInventario = acceso.consultar && Boolean(params.get("herramienta") || texto || nueva);
    setBusqueda(texto);
    setAbrirAlta(nueva);
    setResaltada(highlight);
    if (alInventario) setVueltas((n) => n + 1);
    const pedida = pestanaPedida(params.get("tab"), acceso);
    if (params.get("tab") === "myrequests" && acceso.pedir) setFormulario({ que: "herramienta", modo: "pedir" });
    if (pedida) setTab(pedida);
    else if (alInventario) setTab("inventory");
    // Un aviso sobre mi solicitud lleva a verla; a quien decide, a contestarla.
    else if (highlight) setTab(acceso.decidir ? "approvals" : acceso.consultar ? "requests" : "myloans");
    else setTab(alAbrir(acceso));
  }, [pathname, acceso]);

  const ir = useCallback(
    (destino: Pestana, opciones: { alta?: boolean; prestamo?: number } = {}) => {
      // Lo que trajo la dirección (búsqueda, alta abierta, aviso) vale para la primera vista, no para siempre.
      setBusqueda("");
      setAbrirAlta(Boolean(opciones.alta));
      setResaltada(opciones.prestamo ? String(opciones.prestamo) : null);
      setVueltas((n) => n + 1);
      setTab(destino);
      const params = new URLSearchParams({ tab: destino });
      if (opciones.prestamo) params.set("highlight", String(opciones.prestamo));
      window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
    },
    [pathname],
  );

  /** Una herramienta cae aquí mismo: quien consulta la ve en el inventario, ya filtrada; los demás la piden. */
  const abrirDesdeBusqueda = (resultado: ResultadoBusqueda, href: string) => {
    if (resultado.origen !== "herramienta" || !esMismaPagina(href, pathname)) return false;
    window.history.pushState(null, "", href);
    if (acceso.consultar) {
      setTab("inventory");
      setBusqueda(resultado.nombre);
      setAbrirAlta(false);
      setVueltas((n) => n + 1);
    } else if (acceso.pedir) {
      setFormulario({ que: "herramienta", modo: "pedir" });
    }
    return true;
  };

  const pestanas = useMemo<ReadonlyArray<TabItem<Pestana>>>(() => {
    const c = resumen?.cifras;
    const cuenta: Partial<Record<Pestana, number>> = c
      ? {
          inventory: c.total,
          requests: c.prestadas || undefined,
          approvals: c.porAprobar || undefined,
          renewals: c.renovaciones || undefined,
          kits: c.personasConKit || undefined,
        }
      : {};
    return PESTANAS.filter((p) => p.toca(acceso)).map((p) => ({ id: p.id, label: p.label, count: cuenta[p.id] }));
  }, [resumen, acceso]);

  const cifras = resumen?.cifras;
  const masTarde = Math.max(0, ...(resumen?.tarde ?? []).map((h) => h.dias));
  const cargando = !resumen && !error;
  const conLateral = tab === "approvals" || tab === "inventory";
  // En lo propio no hay inventario a la vista: el buscador dice si hay de eso antes de pedirlo.
  const conBuscador = tab === "mykit" || tab === "myloans";
  const enMaterial = tab === "material";
  /** Lo que se puede hacer desde aquí; el primero es el principal. */
  const acciones: Array<{ texto: string; hacer: () => void }> = enMaterial
    ? [
        ...(acceso.material ? [{ texto: "Asignar material", hacer: () => setFormulario({ que: "material", modo: "asignar" }) }] : []),
        ...(acceso.pedir ? [{ texto: "Pedir material", hacer: () => setFormulario({ que: "material", modo: "pedir" }) }] : []),
      ]
    : [
        ...(acceso.decidir ? [{ texto: "Asignar herramienta", hacer: () => setFormulario({ que: "herramienta", modo: "asignar" }) }] : []),
        ...(acceso.inventariar ? [{ texto: "Alta de herramienta", hacer: () => ir("inventory", { alta: true }) }] : []),
        ...(acceso.pedir ? [{ texto: "Pedir prestado", hacer: () => setFormulario({ que: "herramienta", modo: "pedir" }) }] : []),
      ];

  const lateral = resumen ? (
    <Lateral
      token={token}
      datos={resumen}
      puedeDecidir={acceso.decidir}
      onCambio={cargar}
      onVerPrestamo={(id) => ir("requests", { prestamo: id })}
      onVerKits={acceso.inventariar ? () => ir("kits") : undefined}
      onOtraFecha={(h) => setMover({ id: h.id, herramienta: h.herramienta, persona: h.persona.nombre, vuelve: h.vuelve })}
    />
  ) : cargando ? (
    <SkeletonRows rows={4} label="Cargando lo que no ha vuelto" />
  ) : null;

  return (
    <>
      <PageHead
        area="Recursos · Herramientas"
        title="Herramientas"
        description={
          enMaterial
            ? "Lo que sale del almacén para un trabajo: se aparta, se entrega y se comprueba en qué se usó."
            : acceso.consultar
              ? "Inventario, préstamos con su proyecto y el kit de cada persona."
              : "Tu kit, lo que pediste prestado y cuándo lo devuelves."
        }
        actions={
          acciones.length ? (
            <div className={portada.acciones}>
              {acciones.map((a, i) => (
                <Button key={a.texto} variant={i === 0 ? "primary" : "secondary"} iconStart={<AddRoundedIcon fontSize="small" />} onClick={a.hacer}>
                  {a.texto}
                </Button>
              ))}
            </div>
          ) : undefined
        }
        tabs={
          <Tabs ariaLabel="Secciones de herramientas" value={tab} onChange={(t) => ir(t)} items={pestanas} todasVisibles />
        }
      />

      {acceso.consultar && !enMaterial ? (
        <StatRow cols={4} ariaLabel="Herramientas en cifras">
          <Stat
            label="herramientas"
            value={cifras?.total ?? "—"}
            hint={cifras ? (cifras.enReparacion ? `${cifras.enReparacion} en reparación` : "ninguna en reparación") : undefined}
            icon={<HandymanOutlinedIcon />}
            iconTone="neutral"
            loading={cargando}
            onClick={() => ir("inventory")}
          />
          <Stat
            label="prestadas hoy"
            value={cifras?.prestadas ?? "—"}
            hint={cifras ? (cifras.porEntregar ? `${cifras.porEntregar} por recoger` : "nada por recoger") : undefined}
            icon={<PeopleOutlineRoundedIcon />}
            iconTone="info"
            loading={cargando}
            onClick={() => ir("requests")}
          />
          <Stat
            label="por aprobar"
            value={cifras?.porAprobar ?? "—"}
            hint={cifras ? (cifras.renovaciones ? contar(cifras.renovaciones, "renovación", "renovaciones") : "sin renovaciones") : undefined}
            icon={<CheckRoundedIcon />}
            iconTone="warning"
            loading={cargando}
            onClick={acceso.decidir ? () => ir("approvals") : undefined}
          />
          <Stat
            label={cifras?.tarde === 1 ? "no ha vuelto" : "no han vuelto"}
            value={cifras?.tarde ?? "—"}
            hint={resumen ? (masTarde ? `hasta ${contar(masTarde, "día", "días")} de atraso` : "todo va a tiempo") : undefined}
            icon={<WarningAmberRoundedIcon />}
            iconTone={cifras?.tarde ? "danger" : "success"}
            loading={cargando}
            onClick={resumen?.tarde[0] ? () => ir("requests", { prestamo: resumen.tarde[0].id }) : undefined}
          />
        </StatRow>
      ) : null}

      <div className={s.cuerpo}>
        {error ? (
          <Alert
            tone="warning"
            role="alert"
            action={
              <Button size="sm" variant="secondary" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          >
            {resumen ? errorSeguidoDe(error, "Se muestra lo último que cargó.") : error}
          </Alert>
        ) : null}

        {conBuscador ? (
          <BusquedaRapidaInventario
            tipoInicial="HERRAMIENTA"
            placeholder="Buscar herramienta por nombre, modelo, serie o etiqueta…"
            autoFocus={false}
            onAbrir={abrirDesdeBusqueda}
          />
        ) : null}

        {conLateral ? (
          <div className={s.columnas}>
            <div className={tab === "approvals" ? `${s.columna} ${s.aprobar}` : s.columna}>
              {tab === "approvals" ? (
                <>
                  {resumen ? (
                    <PorAprobar
                      token={token}
                      hoy={resumen.hoy}
                      solicitudes={resumen.porAprobar}
                      resaltada={resaltada ? Number(resaltada) : null}
                      onCambio={cargar}
                    />
                  ) : cargando ? (
                    <SkeletonRows rows={3} label="Cargando solicitudes" />
                  ) : null}
                  <ToolInventoryPanel onVerTodo={() => ir("inventory")} />
                </>
              ) : (
                <ToolInventoryPanel key={vueltas} busquedaInicial={busqueda} abrirAlta={abrirAlta} onCambio={() => void cargar()} />
              )}
            </div>
            {lateral}
          </div>
        ) : null}

        {tab === "requests" ? (
          <div className={portada.pila}>
            {/* Entregar y recibir con la etiqueta; la lista de abajo se recarga sola por socket. */}
            {acceso.decidir ? (
              <>
                <HerramientasPorEtiquetaPanel
                  onCambio={() => {
                    setMovimientosPorEtiqueta((n) => n + 1);
                    void cargar();
                  }}
                />
                {/* Lo que espera a que lo recojan no escucha el socket: se vuelve a montar con cada entrega. */}
                <RecoleccionAlmacenPanel key={movimientosPorEtiqueta} />
              </>
            ) : null}
            <ToolRequestsTable key={resaltada ?? "todas"} highlightId={resaltada} puedeDecidir={acceso.decidir} onCambio={() => void cargar()} />
          </div>
        ) : null}

        {tab === "renewals" ? <ToolRenewalsTable highlightId={resaltada} onCambio={() => void cargar()} /> : null}

        {tab === "kits" ? (
          // Las revisiones de kit vivían en Almacén; son de herramientas (Adam, 13-12-2026).
          <div className={portada.pila}>
            <KitInspeccionesPanel />
            <ToolUserKitPanel />
          </div>
        ) : null}

        {tab === "mykit" ? <ToolMyKitPanel /> : null}
        {tab === "myloans" ? <MisPrestamos key={vueltas} /> : null}
        {enMaterial ? (
          <Material
            token={token}
            miId={Number(user?.id)}
            opera={acceso.material}
            pide={acceso.pedir}
            resaltada={resaltada ? Number(resaltada) : null}
            vueltas={vueltas}
            onPedir={() => setFormulario({ que: "material", modo: "pedir" })}
            onAsignar={() => setFormulario({ que: "material", modo: "asignar" })}
          />
        ) : null}
      </div>

      {formulario?.que === "herramienta" ? (
        <FormularioHerramienta
          modo={formulario.modo}
          token={token}
          miId={Number(user?.id)}
          onCerrar={() => setFormulario(null)}
          onListo={() => {
            // Quien pide ve en qué va lo suyo; quien asigna, el préstamo que acaba de apartar.
            ir(formulario.modo === "pedir" ? "myloans" : "requests");
            setFormulario(null);
            void cargar();
          }}
        />
      ) : null}
      {formulario?.que === "material" ? (
        <FormularioMaterial
          modo={formulario.modo}
          token={token}
          onCerrar={() => setFormulario(null)}
          onListo={() => {
            setFormulario(null);
            setVueltas((n) => n + 1);
          }}
        />
      ) : null}

      <OtraFecha
        token={token}
        hoy={resumen?.hoy ?? ""}
        prestamo={mover}
        onCerrar={() => setMover(null)}
        onListo={(mensaje) => {
          toast.success(mensaje);
          void cargar();
        }}
      />
    </>
  );
}
