"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Avatar, Badge, Button, FranjaVertiente, LinkButton, ModulePage, ModuleToolbar, SearchInput, Segmented } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { seccionesDeComercial, type SeccionComercial } from "@/lib/secciones-de-area";
import { canUserAccessPath } from "@/lib/user-access";
import {
  filtrarProspectos,
  listarActividadesOperativas,
  listarProspectos,
  pesos,
  resumenOperativo,
  textoEntrega,
  type ActividadOperativa,
  type EstadoLista,
  type ProspectosRespuesta,
  type ResumenOperativo,
  type TipoOperativo,
} from "@/lib/operativo-api";
import ActividadesHoy from "./_componentes/ActividadesHoy";
import ClientesFinales from "./_componentes/ClientesFinales";
import NuevaActividad from "./_componentes/NuevaActividad";
import ListaProspectos from "./_componentes/Prospectos";
import TrasladosHoy from "./_componentes/TrasladosHoy";
import s from "./operativo.module.css";

/** Actividades y Traslados van primero, como la maqueta aprobada (16-12-2026); lo de antes sigue en su pestaña. */
type Vista = "actividades" | "traslados" | TipoOperativo | "clientes" | "prospectos";
const VISTAS: readonly Vista[] = ["actividades", "traslados", "clientes", "tarea", "comercial", "prospectos"];
const esDeHoy = (v: Vista): v is "actividades" | "traslados" => v === "actividades" || v === "traslados";

/**
 * Las cuatro áreas de Nexara (Adam, 18-12-2026): Interna, Proyectos, Servicios y Comercial. Proyectos y Servicios
 * tienen su módulo; aquí viven las otras dos. Interna: lo de la oficina, con sus actividades, traslados y tareas.
 * Comercial: puras ventas, a clientes finales ligeros o pesados; no lleva traslados.
 */
type Area = "interna" | "comercial";
const VISTAS_DE_AREA: Record<Area, readonly Vista[]> = {
  interna: ["actividades", "traslados", "tarea"],
  comercial: ["clientes", "comercial", "prospectos"],
};
/** En la franja de Comercial, cada sección con la vista que abre aquí. */
const VISTA_DE_COMERCIAL: Record<Exclude<SeccionComercial, "cotizaciones">, Vista> = { prospectos: "prospectos", ventas: "comercial", clientes: "clientes" };
const SECCION_DE_VISTA: Partial<Record<Vista, SeccionComercial>> = { prospectos: "prospectos", comercial: "ventas", clientes: "clientes" };
const TITULO: Partial<Record<Vista, string>> = { comercial: "Ventas", clientes: "Clientes finales", prospectos: "Prospectos", traslados: "Traslados", tarea: "Tareas" };
const areaDeVista = (v: Vista): Area => (VISTAS_DE_AREA.comercial.includes(v) ? "comercial" : "interna");

const TEXTO: Record<TipoOperativo, { nueva: string; vacioTitulo: string; vacioAbiertas: string; vacioTerminadas: string }> = {
  comercial: {
    nueva: "Nueva venta",
    vacioTitulo: "Sin ventas",
    vacioAbiertas: "Una venta suelta a un cliente final, aunque sea una computadora, se registra aquí.",
    vacioTerminadas: "Cuando cierres una venta aparecerá aquí.",
  },
  tarea: {
    nueva: "Nueva tarea",
    vacioTitulo: "Sin tareas",
    vacioAbiertas: "Recolecciones, archivos de Excel, licitaciones: lo interno que no es de un proyecto ni de un servicio.",
    vacioTerminadas: "Cuando termines una tarea aparecerá aquí.",
  },
};

export default function OperativoPage() {
  const { user, token } = useUser();
  const { hidden: ocultos } = useHiddenModuleIds();
  // «Actividades» lee la pizarra: a quien no la abre (coordinación administrativa) no se le ofrece.
  const verActividades = !user || canUserAccessPath(user, "/erp/pizarra");
  const [vistaPedida, setVista] = useState<Vista>("actividades");
  const vista: Vista = vistaPedida === "actividades" && !verActividades ? "traslados" : vistaPedida;
  const area = areaDeVista(vista);
  const [estado, setEstado] = useState<EstadoLista>("abiertas");
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [resumen, setResumen] = useState<ResumenOperativo | null>(null);
  const [filas, setFilas] = useState<ActividadOperativa[] | null>(null);
  const [prospectos, setProspectos] = useState<ProspectosRespuesta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState<TipoOperativo | null>(null);

  // `?vista=traslados` (desde el Inicio u otro módulo) abre esa pestaña; `?area=comercial`, la primera de esa área.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const pedida = q.get("vista") as Vista | null;
    if (pedida && VISTAS.includes(pedida)) setVista(pedida);
    else if (q.get("area") === "comercial") setVista(VISTAS_DE_AREA.comercial[0]);
  }, []);

  // La búsqueda espera a que dejes de teclear: no un viaje al servidor por letra.
  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar), 250);
    return () => clearTimeout(t);
  }, [buscar]);

  const cargarResumen = useCallback(async () => {
    if (!token) return;
    try {
      setResumen(await resumenOperativo(token));
    } catch {
      /* las cifras son de adorno: la lista dice si algo falló */
    }
  }, [token]);

  const buscarServidor = vista === "prospectos" ? "" : buscarYa;

  const cargar = useCallback(async () => {
    if (!token) return;
    // Actividades y Traslados cargan lo suyo (pizarra y traslados del equipo).
    // Clientes finales también: tiene su propia pantalla.
    if (esDeHoy(vista) || vista === "clientes") {
      setCargando(false);
      return;
    }
    setCargando(true);
    setError(null);
    try {
      if (vista === "prospectos") {
        // Son pocos y llegan completos: la búsqueda filtra en pantalla, sin otro viaje al servidor.
        setProspectos(await listarProspectos(token));
      } else setFilas(await listarActividadesOperativas(token, { tipo: vista, estado, buscar: buscarServidor }));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar Operativo"));
    } finally {
      setCargando(false);
    }
  }, [token, vista, estado, buscarServidor]);

  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  const refrescar = () => {
    void cargar();
    void cargarResumen();
  };

  const cambiarVista = (v: Vista) => {
    setVista(v);
    setBuscar("");
    setBuscarYa("");
    setError(null);
    setCargando(!esDeHoy(v));
    if (v !== "comercial" && v !== "tarea") setFilas(null);
    if (v !== "prospectos") setProspectos(null);
    // La dirección sigue a la sección: recargar o volver con la flecha regresa a la misma.
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?area=${areaDeVista(v)}&vista=${v}`);
  };

  const prospectosVisibles = useMemo(() => filtrarProspectos(prospectos?.filas ?? [], buscarYa), [prospectos, buscarYa]);
  const lista = vista === "prospectos" ? (prospectos ? prospectosVisibles : null) : filas;
  const vacio = !cargando && !error && (lista?.length ?? 0) === 0;
  const tieneBusqueda = Boolean(buscarYa.trim());

  const accionPrincipal =
    vista === "prospectos" || vista === "clientes" || esDeHoy(vista) ? undefined : (
      <Button variant="primary" onClick={() => setNueva(vista)}>
        {TEXTO[vista].nueva}
      </Button>
    );

  const vacioTexto = useMemo(() => {
    if (tieneBusqueda) return { title: "Nada con esa búsqueda", description: vista === "prospectos" ? "Prueba con otro nombre, correo o teléfono." : "Prueba con otro nombre o folio." };
    if (vista === "prospectos")
      return { title: "Sin prospectos esperando", description: "Cuando alguien escriba desde el sitio aparecerá aquí. Si ya es cliente, lo mandas directo a su proyecto o a su servicio." };
    if (esDeHoy(vista) || vista === "clientes") return { title: "", description: "" };
    const t = TEXTO[vista];
    return { title: t.vacioTitulo, description: estado === "abiertas" ? t.vacioAbiertas : t.vacioTerminadas };
  }, [tieneBusqueda, vista, estado]);

  const franja =
    area === "comercial" ? (
      <FranjaVertiente<SeccionComercial>
        clave="comercial"
        activa={SECCION_DE_VISTA[vista] ?? "clientes"}
        onElegir={(id) => (id === "cotizaciones" ? undefined : cambiarVista(VISTA_DE_COMERCIAL[id]))}
        secciones={seccionesDeComercial(user, {
          aqui: "operativo",
          ocultos,
          cuentas: { prospectos: resumen?.prospectos, ventas: resumen?.comercialAbiertas, clientes: resumen?.clientesFinales },
        })}
      />
    ) : (
      <FranjaVertiente<Vista>
        clave="operativo"
        activa={vista}
        onElegir={cambiarVista}
        secciones={[
          ...(verActividades ? [{ id: "actividades" as const, label: "Actividades" }] : []),
          { id: "traslados", label: "Traslados" },
          { id: "tarea", label: "Tareas", count: resumen?.tareasAbiertas },
        ]}
      />
    );

  if (vista === "clientes")
    return <ClientesFinales franja={franja} cuentas={{ vigentes: resumen?.clientesFinales, archivados: resumen?.clientesArchivados }} onCambio={() => void cargarResumen()} />;

  return (
    <>
      <ModulePage
        franja={franja}
        title={TITULO[vista] ?? "Operativo"}
        area={area === "comercial" ? `Comercial · ${TITULO[vista]}` : TITULO[vista] ? `Operativo · ${TITULO[vista]}` : "Operativo · Interno"}
        description={
          area === "comercial"
            ? "Clientes que solo piden suministro de equipo: sus ventas, cotizaciones y prospectos"
            : `${verActividades ? "Actividades, traslados" : "Traslados"} y tareas internas: lo que no es de ningún cliente ni proyecto`
        }
        primaryAction={accionPrincipal}
        before={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={refrescar}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null
        }
        toolbar={
          esDeHoy(vista) ? undefined : (
            <ModuleToolbar
              search={
                <SearchInput
                  placeholder={
                    vista === "prospectos" ? "Buscar por nombre, correo o teléfono" : "Buscar por título, folio o cliente"
                  }
                  aria-label="Buscar"
                  value={buscar}
                  onChange={(e) => setBuscar(e.target.value)}
                />
              }
              end={
                vista === "prospectos" ? null : (
                  <Segmented<EstadoLista>
                    ariaLabel="Abiertas o terminadas"
                    value={estado}
                    onChange={setEstado}
                    items={[
                      { id: "abiertas", label: "Abiertas" },
                      { id: "terminadas", label: "Terminadas" },
                    ]}
                  />
                )
              }
            />
          )
        }
        // Actividades y Traslados traen sus propias tarjetas (cifras, tipos, renglones), como la maqueta.
        card={!esDeHoy(vista)}
        loading={!esDeHoy(vista) && cargando && !lista}
        empty={!esDeHoy(vista) && vacio}
        emptyState={{ ...vacioTexto, tone: "neutral", action: tieneBusqueda ? undefined : accionPrincipal }}
        listLabel={vista === "actividades" ? "Actividades de hoy" : vista === "traslados" ? "Traslados de hoy" : vista === "prospectos" ? "Prospectos" : vista === "comercial" ? "Ventas" : "Tareas"}
      >
        {vista === "actividades" ? (
          <ActividadesHoy />
        ) : vista === "traslados" ? (
          <TrasladosHoy />
        ) : vista === "prospectos" ? (
          <ListaProspectos filas={prospectosVisibles} puedes={prospectos?.puedes ?? { proyecto: false, servicio: false }} onMandado={refrescar} />
        ) : (
          <ul className={s.lista} aria-busy={cargando || undefined}>
            {(filas ?? []).map((a) => (
              <FilaActividad key={a.id} a={a} />
            ))}
          </ul>
        )}
      </ModulePage>

      {nueva ? (
        <NuevaActividad
          tipo={nueva}
          onCerrar={() => setNueva(null)}
          onCreada={() => {
            setNueva(null);
            setEstado("abiertas");
            refrescar();
          }}
        />
      ) : null}
    </>
  );
}

function FilaActividad({ a }: { a: ActividadOperativa }) {
  const entrega = a.abierta ? textoEntrega(a.entrega) : null;
  return (
    <li>
      <Link href={`/erp/actividades/${a.id}`} className={s.fila}>
        <span className={s.filaPrincipal}>
          <span className={s.titulo}>{a.titulo}</span>
          <span className={s.secundario}>
            {[a.folio, a.clienteFinal?.nombre].filter(Boolean).join(" · ")}
            {a.cotizacion ? (
              <>
                {" · "}
                <span className={s.cotizacion}>
                  {a.cotizacion.folio} · {pesos(a.cotizacion.total)}
                </span>
              </>
            ) : null}
          </span>
        </span>
        <span className={s.filaLado}>
          {a.abierta ? (
            entrega ? (
              <span className={s.entrega} data-vencida={entrega.vencida || undefined} data-hoy={entrega.hoy || undefined}>
                {entrega.texto}
              </span>
            ) : (
              <span className={s.secundario}>Sin fecha</span>
            )
          ) : (
            <Badge tone={a.estatus === "Finalizada" ? "success" : "neutral"} size="sm">
              {a.estatus}
            </Badge>
          )}
          {a.responsable ? <Avatar name={a.responsable.nombre} avatarUrl={a.responsable.avatarUrl} size={28} title={a.responsable.nombre} /> : null}
        </span>
      </Link>
    </li>
  );
}
