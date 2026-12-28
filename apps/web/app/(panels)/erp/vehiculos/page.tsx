"use client";

/**
 * Vehículos (maqueta del 24-12-2026). Adam, 13-12-2026: «ver cómo andan los vehículos y ver en qué proyecto están, con
 * qué persona encargada están». Arriba lo que piden; abajo cada unidad y, al lado, quién la trae, sus fotos y qué sigue.
 * Los botones salen de `acceso`, lo que la API de verdad le deja hacer a quien mira.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import BuildOutlinedIcon from "@mui/icons-material/BuildOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import FactCheckOutlinedIcon from "@mui/icons-material/FactCheckOutlined";
import KeyRoundedIcon from "@mui/icons-material/KeyRounded";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import PersonOutlineRoundedIcon from "@mui/icons-material/PersonOutlineRounded";
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  FilterChip,
  FilterChips,
  LinkButton,
  MaestroDetalle,
  ModulePage,
  SearchInput,
  SkeletonRows,
  Stat,
  StatRow,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import EntradaAReportes from "@/components/reportes/EntradaAReportes";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { fetchEstatusVehiculos, type EstatusVehiculos } from "@/lib/gastos-panel-api";
import { sinActividades } from "@/lib/platform-accounts";
import {
  MIS_VEHICULOS_PATH,
  VEHICULOS_GPS_PATH,
  VEHICULOS_REVISION_PATH,
  puedeDarDeAltaVehiculos,
  puedeGestionarInventarioVehiculos,
  puedeRevisarVehiculos,
  puedeVerGpsDireccion,
} from "@/lib/recursos-core";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { FILTROS_VEHICULOS, buscarVehiculos, comoPedible, contarVehiculos, ordenarVehiculos, type FiltroVehiculos } from "@/lib/vehiculos-prestamos";
import FormularioVehiculo from "./_piezas/FormularioVehiculo";
import ListaVehiculos from "./_piezas/ListaVehiculos";
import PanelVehiculo from "./_piezas/PanelVehiculo";
import Solicitudes from "./_piezas/Solicitudes";
import s from "./_piezas/vehiculos.module.css";

/** Con pocas unidades el buscador estorba. */
const BUSCADOR_DESDE = 9;

export default function VehiculosPage() {
  const { user } = useUser();
  const router = useRouter();
  const { hidden, listo: menuListo } = useHiddenModuleIds();
  const sinFlotilla = hidden.has("erp-vehiculos:flotilla");
  const conDetalle = useConDetalle();
  const [datos, setDatos] = useState<EstatusVehiculos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroVehiculos>("todos");
  const [buscar, setBuscar] = useState("");
  const [elegido, setElegido] = useState<number | null>(null);
  /** La solicitud que abrió un aviso (`?solicitud=` o, en los de antes, `?highlight=`). */
  const [resaltada, setResaltada] = useState<number | null>(null);
  const [asignar, setAsignar] = useState(false);
  const peticion = useRef(0);

  useFiltrosEnUrl({ ver: filtro === "todos" ? null : filtro, q: buscar, vehiculo: elegido ? String(elegido) : null }, (leidos) => {
    if (FILTROS_VEHICULOS.some((f) => f.id === leidos.ver)) setFiltro(leidos.ver as FiltroVehiculos);
    if (leidos.q) setBuscar(leidos.q);
    if (Number(leidos.vehiculo)) setElegido(Number(leidos.vehiculo));
  });
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = Number(q.get("solicitud") ?? q.get("highlight"));
    if (Number.isInteger(id) && id > 0) setResaltada(id);
  }, []);

  const cargar = useCallback(async () => {
    const n = ++peticion.current;
    try {
      const d = await fetchEstatusVehiculos();
      if (n !== peticion.current) return;
      setDatos(d);
      setError(null);
    } catch (e) {
      if (n === peticion.current) setError(formatApiError(e, "No se pudieron cargar los vehículos"));
    }
  }, []);

  // Quien no lee la flotilla (ventas, diseño, RH…) solo pide y trae el suyo: aquí se topaba con un 403.
  useEffect(() => {
    if (sinFlotilla) router.replace(MIS_VEHICULOS_PATH + window.location.search);
    else void cargar();
  }, [sinFlotilla, router, cargar]);

  // Una API vieja no manda `acceso`: rige el permiso, como antes.
  const acceso = useMemo(
    () => datos?.acceso ?? { gestiona: puedeRevisarVehiculos(user), inventario: puedeGestionarInventarioVehiculos(user) },
    [datos, user],
  );
  const cuenta = useMemo(() => contarVehiculos(datos), [datos]);
  const encontrados = useMemo(() => ordenarVehiculos(buscarVehiculos(datos?.vehiculos ?? [], buscar)), [datos, buscar]);
  const activo = FILTROS_VEHICULOS.find((f) => f.id === filtro)!;
  const visibles = useMemo(() => encontrados.filter(activo.pasa), [encontrados, activo]);
  /** El que se ve al lado: el elegido aunque un filtro lo esconda; si no, el primero de la lista. */
  const { abierta, retener } = useFilaAbierta({ activo: conDetalle, todas: datos?.vehiculos ?? [], visibles, elegida: elegido, filtro: [filtro, buscar].join("|"), siSaleDeLaLista: "suelta" });
  const abierto = conDetalle ? (datos?.vehiculos.find((v) => v.id === elegido) ?? abierta) : null;

  const tarde = (datos?.vehiculos ?? []).filter((v) => v.atrasado).length;
  const solicitudes = acceso.gestiona ? (datos?.solicitudes ?? []) : [];
  const yaResuelta = Boolean(datos && resaltada && acceso.gestiona && !solicitudes.some((x) => x.id === resaltada));
  const traigoUno = (datos?.vehiculos ?? []).some((v) => v.conQuien?.id === Number(user?.id));
  const porRevisar = datos?.porRevisar ? datos.porRevisar.danos + datos.porRevisar.incidencias : 0;
  const hay = Boolean(datos?.vehiculos.length);
  const desactivados = encontrados.filter((v) => v.estado === "INACTIVO").length;

  const ver = (f: FiltroVehiculos) => {
    setBuscar("");
    setFiltro((x) => (x === f ? "todos" : f));
    setElegido(null);
  };

  const pedibles = useMemo(() => (datos?.vehiculos ?? []).filter((v) => v.estado !== "INACTIVO").map(comoPedible), [datos]);
  const puedeAsignar = acceso.gestiona && cuenta.todos > 0;
  const daDeAlta = puedeDarDeAltaVehiculos(user);
  const nuevo = daDeAlta ? (
    <ButtonLink href="/erp/vehiculos/nuevo" variant={puedeAsignar ? "secondary" : "primary"} iconStart={<AddRoundedIcon aria-hidden />}>
      Nuevo vehículo
    </ButtonLink>
  ) : null;
  const hoy = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "short", timeZone: "America/Mexico_City" }).format(new Date()).replace(/[.,]/g, "").replace(" de ", " ");

  if (sinFlotilla) return <SkeletonRows rows={5} label="Abriendo tus vehículos" />;

  return (
    <ModulePage
      card={false}
      area={`Vehículos · ${hoy}`}
      title="Vehículos"
      secondaryActions={
        <>
          {puedeVerGpsDireccion(user) ? (
            <ButtonLink href={VEHICULOS_GPS_PATH} iconStart={<MapOutlinedIcon aria-hidden />}>
              Mapa
            </ButtonLink>
          ) : null}
          {acceso.gestiona ? (
            <ButtonLink href={VEHICULOS_REVISION_PATH} iconStart={<FactCheckOutlinedIcon aria-hidden />} title="Daños que vio la IA, incidencias y cobros">
              Revisión
              {porRevisar ? (
                <span className={s.contador}>
                  {porRevisar}
                  <span className="ui-sr-only"> por revisar</span>
                </span>
              ) : null}
            </ButtonLink>
          ) : null}
          {!sinActividades(user) || traigoUno ? (
            <ButtonLink href={MIS_VEHICULOS_PATH} iconStart={<PersonOutlineRoundedIcon aria-hidden />}>
              Mis vehículos
            </ButtonLink>
          ) : null}
          {puedeAsignar ? nuevo : null}
          {acceso.gestiona ? <EntradaAReportes /> : null}
        </>
      }
      primaryAction={
        puedeAsignar ? (
          <Button variant="primary" iconStart={<KeyRoundedIcon aria-hidden />} onClick={() => setAsignar(true)}>
            Asignar vehículo
          </Button>
        ) : hay ? (
          nuevo
        ) : null
      }
      stats={
        !datos && error ? null : (
          <StatRow cols={4} ariaLabel="Cómo andan los vehículos">
            <Stat label="vehículos" value={cuenta.todos} loading={!datos} icon={<LocalShippingOutlinedIcon />} onClick={() => ver("todos")} ariaLabel={`Ver los ${cuenta.todos} vehículos`} />
            <Stat
              label="disponibles"
              value={cuenta.disponibles}
              loading={!datos}
              icon={<CheckRoundedIcon />}
              iconTone="success"
              pressed={filtro === "disponibles"}
              onClick={() => ver("disponibles")}
              ariaLabel={`Ver los ${cuenta.disponibles} disponibles`}
            />
            <Stat
              label={tarde ? `prestados · ${tarde} ${tarde === 1 ? "va" : "van"} tarde` : "prestados"}
              value={cuenta.prestados}
              loading={!datos}
              icon={<KeyRoundedIcon />}
              iconTone="info"
              pressed={filtro === "prestados"}
              onClick={() => ver("prestados")}
              ariaLabel={`Ver los ${cuenta.prestados} prestados`}
            />
            <Stat
              label="en revisión"
              value={cuenta.revision}
              loading={!datos}
              icon={<BuildOutlinedIcon />}
              iconTone="warning"
              pressed={filtro === "revision"}
              onClick={() => ver("revision")}
              ariaLabel={`Ver los ${cuenta.revision} en revisión`}
            />
          </StatRow>
        )
      }
      before={
        error && menuListo ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : yaResuelta ? (
          <Alert tone="info" role="status" onDismiss={() => setResaltada(null)}>
            Esa solicitud ya se resolvió.
          </Alert>
        ) : null
      }
    >
      {!datos ? (
        error ? null : <SkeletonRows rows={6} label="Cargando los vehículos" />
      ) : (
        <MaestroDetalle
          etiqueta="El vehículo elegido"
          className={s.maestro}
          detalle={abierto ? <PanelVehiculo key={abierto.id} v={abierto} flotilla={datos.vehiculos} acceso={acceso} onCambio={() => {
            retener(abierto);
            return cargar();
          }} /> : null}
        >
          <div className={s.columna}>
            <Solicitudes solicitudes={solicitudes} resaltada={resaltada} onCambio={cargar} />
            {hay ? (
              <FilterChips ariaLabel="Filtrar vehículos">
                {FILTROS_VEHICULOS.map((f) => {
                  const cuantos = encontrados.filter(f.pasa).length;
                  // Los desactivados son la excepción: se abren desde el pie de la lista y solo entonces llevan su chip.
                  if (f.id !== "todos" && f.id !== filtro && (!cuantos || f.id === "desactivados")) return null;
                  return (
                    <FilterChip key={f.id} active={f.id === filtro} count={cuantos} dot={f.tono} onClick={() => ver(f.id)}>
                      {f.label}
                    </FilterChip>
                  );
                })}
              </FilterChips>
            ) : null}
            {datos.vehiculos.length >= BUSCADOR_DESDE || buscar ? (
              <div className={s.busca}>
                <SearchInput value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Nombre, placas o quién lo trae" aria-label="Buscar vehículo" />
              </div>
            ) : null}
            {visibles.length ? (
              <ListaVehiculos vehiculos={visibles} elegido={abierto?.id ?? null} onElegir={conDetalle ? setElegido : undefined} />
            ) : hay ? (
              <EmptyState
                titleAs="h2"
                tone="neutral"
                title={buscar.trim() ? `Nada coincide con «${buscar.trim()}»` : cuenta.todos ? "Ninguno con este filtro" : "Todos están desactivados"}
                action={
                  <Button
                    onClick={() => {
                      setBuscar("");
                      setFiltro(cuenta.todos ? "todos" : "desactivados");
                    }}
                  >
                    {cuenta.todos ? "Ver todos" : "Ver desactivados"}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                titleAs="h2"
                icon={<LocalShippingOutlinedIcon aria-hidden />}
                title="Aún no hay vehículos"
                description={daDeAlta ? "Da de alta el primero: sube su manual o su tarjeta de circulación y la ficha se llena sola." : "Cuando den de alta uno, aparece aquí."}
                action={nuevo}
              />
            )}
            {filtro === "todos" && visibles.length && desactivados ? (
              <LinkButton onClick={() => ver("desactivados")}>{desactivados === 1 ? "Ver 1 desactivado" : `Ver ${desactivados} desactivados`}</LinkButton>
            ) : null}
          </div>
        </MaestroDetalle>
      )}
      {asignar ? (
        <FormularioVehiculo
          modo="asignar"
          token={user?.token ?? ""}
          flotilla={pedibles}
          onCerrar={() => setAsignar(false)}
          onListo={() => {
            setAsignar(false);
            void cargar();
          }}
        />
      ) : null}
    </ModulePage>
  );
}
