"use client";

/**
 * Servicios (vertiente 2, 14-12-2026; tickets con su ficha al lado, maqueta del 24-12-2026).
 * Los clientes de servicio son cadenas con sucursales que levantan tickets, aparte de los de proyecto.
 * Dirección y coordinación ven los clientes y todos los tickets; el técnico ve los suyos.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import BarChartRoundedIcon from "@mui/icons-material/BarChartRounded";
import BuildOutlinedIcon from "@mui/icons-material/BuildOutlined";
import FlagOutlinedIcon from "@mui/icons-material/FlagOutlined";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  FilterChip,
  FilterChips,
  FranjaVertiente,
  LinkButton,
  MaestroDetalle,
  ModulePage,
  SearchInput,
  Segmented,
  SkeletonRows,
  Stat,
  StatRow,
  useConDetalle,
  useFilaAbierta,
} from "@/components/base";
import { toast } from "@/components/Toast";
import { seccionesDeServicios } from "@/lib/secciones-de-area";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { useUser } from "@/components/UserContext";
import { useFiltrosEnUrl } from "@/lib/regreso";
import { mensajeError, serviciosApi, type Panel, type ResumenTickets, type TicketFila } from "@/lib/servicios-api";
import { FICHAS_ABIERTOS, FICHAS_TERMINADOS, buscarTickets, ordenarTickets, tiempoDeCierre, type FichaTicket } from "@/lib/servicios-tickets";
import { ListaDeTickets } from "./_ficha/ListaDeTickets";
import NuevoTicket from "./_ficha/NuevoTicket";
import PanelTicket from "./_ficha/PanelTicket";
import s from "./servicios.module.css";

type Seccion = "clientes" | "abiertos" | "mios";
type Lista = "abiertos" | "terminados";
/** La API manda hasta estos por lista. */
const TOPE = 300;

export default function ServiciosPage() {
  const { user, token } = useUser();
  const { hidden: ocultos } = useHiddenModuleIds();
  const conDetalle = useConDetalle();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [resumen, setResumen] = useState<ResumenTickets | null>(null);
  const [tickets, setTickets] = useState<Partial<Record<`${"abiertos" | "mios"}-${Lista}`, TicketFila[]>>>({});
  /** Aparte: que carguen los tickets no borra que falló el panel. */
  const [errorPanel, setErrorPanel] = useState<string | null>(null);
  const [errorTickets, setErrorTickets] = useState<string | null>(null);
  const [seccion, setSeccion] = useState<Seccion>("clientes");
  const [lista, setLista] = useState<Lista>("abiertos");
  const [ficha, setFicha] = useState<FichaTicket>("todos");
  const [buscar, setBuscar] = useState("");
  const [elegido, setElegido] = useState<number | null>(null);
  const [nuevo, setNuevo] = useState(false);

  // ?vista=abiertos|mios: el atajo «Tickets» del Inicio abre directo en los tickets.
  useFiltrosEnUrl({ vista: seccion === "clientes" ? null : seccion, lista: lista === "abiertos" ? null : lista, ficha: ficha === "todos" ? null : ficha, q: buscar, ver: elegido ? String(elegido) : null }, (leidos) => {
    if (leidos.vista === "abiertos" || leidos.vista === "mios") setSeccion(leidos.vista);
    if (leidos.lista === "terminados") setLista("terminados");
    if ([...FICHAS_ABIERTOS, ...FICHAS_TERMINADOS].some((f) => f.id === leidos.ficha)) setFicha(leidos.ficha as FichaTicket);
    if (leidos.q) setBuscar(leidos.q);
    if (Number(leidos.ver)) setElegido(Number(leidos.ver));
  });

  const cargarPanel = useCallback(async () => {
    if (!token) return;
    // Las cifras son un extra: si fallan, la lista se ve igual.
    void serviciosApi
      .resumenTickets(token)
      .then(setResumen)
      .catch(() => undefined);
    try {
      const p = await serviciosApi.panel(token);
      setPanel(p);
      if (p.nivel !== "gestion") setSeccion("mios");
      setErrorPanel(null);
    } catch (e) {
      setErrorPanel(mensajeError(e, "No se pudo cargar Servicios"));
    }
  }, [token]);
  useEffect(() => {
    void cargarPanel();
  }, [cargarPanel]);

  const alcance = seccion === "mios" ? "mios" : "abiertos";
  const clave = `${alcance}-${lista}` as const;
  const cargarTickets = useCallback(async () => {
    if (!token || seccion === "clientes") return;
    try {
      const filas = await serviciosApi.tickets(token, { vista: lista, mios: alcance === "mios" ? "1" : undefined });
      setTickets((x) => ({ ...x, [`${alcance}-${lista}`]: filas }));
      setErrorTickets(null);
    } catch (e) {
      setErrorTickets(mensajeError(e, "No se pudieron cargar los tickets"));
    }
  }, [token, seccion, alcance, lista]);
  useEffect(() => {
    void cargarTickets();
  }, [cargarTickets]);
  const recargar = useCallback(() => {
    void cargarPanel();
    void cargarTickets();
  }, [cargarPanel, cargarTickets]);

  const error = errorPanel ?? (seccion === "clientes" ? null : errorTickets);
  const gestion = panel?.nivel === "gestion";
  const hayClientes = (panel?.clientes.length ?? 0) > 0;
  const clientes = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return (panel?.clientes ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q) || c.prefijo.toLowerCase().includes(q));
  }, [panel, buscar]);

  const recibidos = tickets[clave];
  const ahora = useMemo(() => new Date(), [recibidos]); // eslint-disable-line react-hooks/exhaustive-deps
  const encontrados = useMemo(() => ordenarTickets(buscarTickets(recibidos ?? [], buscar)), [recibidos, buscar]);
  const fichas = lista === "abiertos" ? FICHAS_ABIERTOS : FICHAS_TERMINADOS;
  const fichaActiva = fichas.find((f) => f.id === ficha) ?? fichas[0]!;
  const visibles = useMemo(() => encontrados.filter(fichaActiva.pasa), [encontrados, fichaActiva]);
  /** La que se ve al lado: la elegida o, si un filtro la quitó, la primera. */
  const { abierta: abierto, retener } = useFilaAbierta({
    activo: conDetalle,
    todas: recibidos ?? [],
    visibles,
    elegida: elegido,
    filtro: [clave, fichaActiva.id, buscar].join("|"),
  });

  const ver = (cual: FichaTicket, donde: Lista = "abiertos") => {
    if (seccion === "clientes") setSeccion("abiertos");
    setBuscar("");
    setLista(donde);
    setFicha((actual) => (actual === cual && seccion !== "clientes" && lista === donde ? "todos" : cual));
  };
  const vencen = (resumen?.vencenHoy ?? 0) + (resumen?.vencidos ?? 0);

  const nuevoCliente = (
    <ButtonLink href="/erp/servicios/nuevo" variant="primary" iconStart={<AddRoundedIcon aria-hidden />}>
      Nuevo cliente
    </ButtonLink>
  );
  const nuevoTicket = (
    <Button variant="primary" iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setNuevo(true)}>
      Nuevo ticket
    </Button>
  );

  const secciones = seccionesDeServicios(user, {
    aqui: "servicios",
    gestion,
    conMios: Boolean(panel?.misTickets.length) || seccion === "mios",
    cuentas: { clientes: panel?.clientes.length, abiertos: resumen?.abiertos, mios: panel?.misTickets.length },
    ocultos,
  });

  const cargandoTickets = !recibidos && !error;
  /** Puros ceros no dicen nada: la lista vacía ya lo explica. */
  const sinCifras = resumen != null && !resumen.abiertos && !vencen && !resumen.sinAsignar && !resumen.porCerrar && !resumen.resueltos;
  /** La lista vacía trae su propio «Nuevo ticket». */
  const vacioConAccion = seccion !== "clientes" && seccion !== "mios" && lista === "abiertos" && recibidos?.length === 0;

  return (
    <ModulePage
      card={false}
      franja={
        <FranjaVertiente
          clave="servicios"
          secciones={secciones}
          activa={seccion}
          onElegir={(v) => {
            if (v === "cotizaciones") return;
            setSeccion(v);
            setBuscar("");
          }}
        />
      }
      area={seccion === "clientes" ? undefined : "Servicios · Tickets"}
      title={seccion === "clientes" ? "Servicios" : gestion ? "Servicios y tickets" : "Mis tickets"}
      description={seccion === "clientes" ? "Clientes con sucursales que levantan tickets." : undefined}
      secondaryActions={
        seccion === "clientes" ? null : (
          <Segmented
            ariaLabel="Qué tickets"
            value={lista}
            onChange={(l) => {
              setLista(l);
              setFicha("todos");
            }}
            items={[
              { id: "abiertos", label: "Abiertos" },
              { id: "terminados", label: "Cerrados", title: "Los resueltos que esperan visto bueno, los cerrados y los cancelados" },
            ]}
          />
        )
      }
      primaryAction={gestion && hayClientes && !vacioConAccion ? (seccion === "clientes" ? nuevoCliente : nuevoTicket) : null}
      stats={
        !sinCifras && ((gestion && hayClientes) || panel?.nivel === "tecnico") ? (
          <StatRow cols={4} ariaLabel="Resumen de tickets">
            <Stat
              label={gestion ? "tickets abiertos" : "tickets tuyos abiertos"}
              value={resumen?.abiertos ?? "—"}
              title={resumen ? `${resumen.enSitio} en sitio ahora` : undefined}
              loading={!resumen && !error}
              icon={<BuildOutlinedIcon />}
              iconTone="info"
              onClick={() => ver("todos")}
            />
            <Stat
              label={resumen?.vencidos ? `vencen hoy · ${resumen.vencidos} ${resumen.vencidos === 1 ? "va" : "van"} tarde` : "vencen hoy"}
              value={resumen ? vencen : "—"}
              title="Su tiempo límite es hoy o ya pasó"
              loading={!resumen && !error}
              icon={<AccessTimeRoundedIcon />}
              iconTone="danger"
              pressed={seccion !== "clientes" && ficha === "vencen"}
              onClick={() => ver("vencen")}
            />
            {gestion ? (
              <Stat
                label="sin asignar"
                value={resumen?.sinAsignar ?? "—"}
                loading={!resumen && !error}
                icon={<FlagOutlinedIcon />}
                iconTone="warning"
                pressed={seccion !== "clientes" && ficha === "sin-asignar"}
                onClick={() => ver("sin-asignar")}
              />
            ) : (
              <Stat
                label="esperan visto bueno"
                value={resumen?.porCerrar ?? "—"}
                loading={!resumen && !error}
                icon={<FlagOutlinedIcon />}
                iconTone="warning"
                onClick={() => ver("por-cerrar", "terminados")}
              />
            )}
            <Stat
              label="tiempo medio de cierre"
              value={tiempoDeCierre(resumen?.cierreMedioMin)}
              title={resumen ? (resumen.resueltos ? `De ${resumen.resueltos} resueltos en los últimos ${resumen.diasCierreMedio} días` : `Ninguno resuelto en los últimos ${resumen.diasCierreMedio} días`) : undefined}
              loading={!resumen && !error}
              icon={<BarChartRoundedIcon />}
              iconTone="success"
            />
          </StatRow>
        ) : null
      }
      before={
        error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={recargar}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null
      }
    >
      {!panel ? (
        error ? null : <SkeletonRows rows={6} label="Cargando Servicios" />
      ) : seccion === "clientes" ? (
        <div className={s.columna}>
          {hayClientes ? (
            <SearchInput value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" />
          ) : null}
          {clientes.length ? (
            <TarjetasDeClientes clientes={clientes} />
          ) : hayClientes ? (
            <EmptyState titleAs="h2" tone="neutral" title={`Ningún cliente coincide con «${buscar.trim()}»`} action={<Button onClick={() => setBuscar("")}>Ver todos</Button>} />
          ) : (
            <EmptyState
              titleAs="h2"
              icon={<StorefrontOutlinedIcon aria-hidden />}
              title="Aún no hay clientes de servicio"
              description="Da de alta al cliente, sus sucursales y su acceso para que levanten tickets."
              action={nuevoCliente}
            />
          )}
          {panel.archivados ? (
            <p className={s.archivados}>
              <Link href="/erp/servicios/archivados">{panel.archivados === 1 ? "1 cliente archivado" : `${panel.archivados} clientes archivados`}</Link>
            </p>
          ) : null}
        </div>
      ) : (
        <MaestroDetalle etiqueta="El ticket elegido" className={s.tickets} detalle={abierto ? <PanelTicket
                key={abierto.id}
                fila={abierto}
                onCambio={() => {
                  retener(abierto);
                  recargar();
                }}
              /> : null}>
          <div className={s.columna}>
            {recibidos?.length ? (
              <>
                <FilterChips ariaLabel="Filtrar tickets">
                  {fichas.map((f) => {
                    const cuantos = encontrados.filter(f.pasa).length;
                    if (!cuantos && f.id !== "todos" && f.id !== fichaActiva.id) return null;
                    return (
                      <FilterChip key={f.id} active={f.id === fichaActiva.id} count={cuantos} dot={f.tono} onClick={() => setFicha(f.id === fichaActiva.id ? "todos" : f.id)}>
                        {f.label}
                      </FilterChip>
                    );
                  })}
                </FilterChips>
                {recibidos.length > 5 || buscar ? (
                  <div className={s.busca}>
                    <SearchInput value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Folio, falla, cliente o sucursal" aria-label="Buscar ticket" />
                  </div>
                ) : null}
              </>
            ) : null}
            {cargandoTickets ? (
              <SkeletonRows rows={5} label="Cargando los tickets" />
            ) : visibles.length ? (
              <ListaDeTickets tickets={visibles} elegido={abierto?.id ?? null} onElegir={conDetalle ? setElegido : undefined} ahora={ahora} />
            ) : recibidos?.length ? (
              <EmptyState
                titleAs="h2"
                tone="neutral"
                title={buscar.trim() ? `Nada coincide con «${buscar.trim()}»` : "Nada con este filtro"}
                action={
                  <Button
                    onClick={() => {
                      setBuscar("");
                      setFicha("todos");
                    }}
                  >
                    Ver todos
                  </Button>
                }
              />
            ) : recibidos ? (
              <SinTickets lista={lista} mios={seccion === "mios"} hayClientes={hayClientes || !gestion} accion={gestion ? (hayClientes ? nuevoTicket : nuevoCliente) : null} />
            ) : null}
            {recibidos && recibidos.length >= TOPE ? <p className={s.archivados}>Se ven los {TOPE} más recientes. Busca por folio en la ficha del cliente para ver los anteriores.</p> : null}
          </div>
        </MaestroDetalle>
      )}

      {nuevo ? (
        <NuevoTicket
          clientes={panel?.clientes ?? []}
          onCerrar={() => setNuevo(false)}
          onCreado={(t) => {
            setNuevo(false);
            toast.success(`Ticket ${t.folio} levantado.`);
            setSeccion("abiertos");
            setLista("abiertos");
            setFicha("todos");
            setBuscar("");
            setElegido(t.id);
            recargar();
          }}
        />
      ) : null}
    </ModulePage>
  );
}

function SinTickets({ lista, mios, hayClientes, accion }: { lista: Lista; mios: boolean; hayClientes: boolean; accion: React.ReactNode }) {
  if (!hayClientes) {
    return (
      <EmptyState
        titleAs="h2"
        icon={<StorefrontOutlinedIcon aria-hidden />}
        title="Todavía no hay clientes de servicio"
        description="Los tickets los levantan sus sucursales desde el portal, o tú cuando te llaman. Primero da de alta al cliente."
        action={accion}
      />
    );
  }
  if (lista === "terminados") {
    return <EmptyState titleAs="h2" tone="neutral" title="Ninguno terminado todavía" description="Los tickets resueltos, cerrados y cancelados quedan aquí." />;
  }
  return (
    <EmptyState
      titleAs="h2"
      icon={<BuildOutlinedIcon aria-hidden />}
      title={mios ? "No tienes tickets abiertos" : "No hay tickets abiertos"}
      description={mios ? "Cuando te asignen uno, aparece aquí y te llega el aviso." : "Los que levanten las sucursales llegan aquí. También puedes levantar uno cuando te llaman."}
      action={mios ? null : accion}
    />
  );
}

function TarjetasDeClientes({ clientes }: { clientes: Panel["clientes"] }) {
  return (
    <div className={s.rejilla}>
      {clientes.map((c) => (
        <Link key={c.id} href={`/erp/servicios/${c.id}`} className={s.tarjeta}>
          <div className={s.tarjetaCabeza}>
            <span className={s.sello} aria-hidden>
              {c.prefijo}
            </span>
            <div style={{ minWidth: 0 }}>
              <div className={s.tarjetaNombre}>{c.nombre}</div>
              <div className={s.tenue}>{c.encargado ? `Encargado: ${c.encargado.nombre}` : "Sin encargado"}</div>
            </div>
          </div>
          <div className={s.cifras}>
            <div className={s.cifra}>
              <span className={`${s.cifraValor} ${c.urgentes ? s.alerta : ""}`}>{c.abiertos}</span>
              <span className={s.cifraEtiqueta}>{c.urgentes ? `abiertos · ${c.urgentes} ${c.urgentes === 1 ? "urgente" : "urgentes"}` : "abiertos"}</span>
            </div>
            <div className={s.cifra}>
              <span className={s.cifraValor}>{c.tickets}</span>
              <span className={s.cifraEtiqueta}>tickets</span>
            </div>
            <div className={s.cifra}>
              <span className={s.cifraValor}>{c.sucursales}</span>
              <span className={s.cifraEtiqueta}>sucursales</span>
            </div>
          </div>
          <div className={s.pie}>
            <span className={s.acceso}>
              <span className={c.conAcceso ? s.puntoVerde : s.puntoGris} aria-hidden />
              {c.conAcceso ? "Con acceso al portal" : "Sin acceso al portal"}
            </span>
            {c.urgentes ? <Badge tone="danger">Urgente</Badge> : null}
          </div>
        </Link>
      ))}
    </div>
  );
}
