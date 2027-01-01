"use client";

import { irALista } from "@/lib/ir-a-lista";
import { useCallback, useEffect, useState } from "react";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import OutlinedFlagRoundedIcon from "@mui/icons-material/OutlinedFlagRounded";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import { Alert, Button, ButtonLink, FilterChip, FilterChips, FranjaVertiente, LinkButton, ModulePage, ModuleToolbar, SearchInput, Segmented, Stat, StatRow } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { montoCorto } from "@/lib/direccion-api";
import { sinActividades } from "@/lib/platform-accounts";
import { seccionesDeComercial } from "@/lib/secciones-de-area";
import { useHiddenModuleIds } from "@/lib/use-hidden-modules";
import { canUserAccessPath } from "@/lib/user-access";
import { quienEs } from "@/lib/operativo-api";
import {
  cambiarOportunidad,
  cambiarProspecto,
  listarProspectosVenta,
  listarSeguimientos,
  mandarProspectoVenta,
  resumenVentas,
  tomarProspecto,
  verEmbudo,
  type Embudo,
  type EstadoProspectos,
  type OportunidadTarjeta,
  type ProspectoVenta,
  type ProspectosVenta,
  type ResumenVentas,
  type SeguimientoPendiente,
  type VistaVentas,
} from "@/lib/ventas-api";
import { MandarProspecto, type Envio } from "../operativo/_componentes/Prospectos";
import { Convertir, Motivo, type PorConvertir } from "./_componentes/Dialogos";
import { CerrarSeguimiento, ProgramarSeguimiento } from "./_componentes/DialogosSeguimiento";
import EmbudoVentas, { type DeSeguimiento } from "./_componentes/EmbudoVentas";
import ListaProspectosVenta from "./_componentes/ListaProspectosVenta";
import NuevoProspecto from "./_componentes/NuevoProspecto";
import SeguimientosDeHoy from "./_componentes/SeguimientosDeHoy";
import s from "./ventas.module.css";

type Seccion = "prospectos" | "embudo";

const VACIO: Record<EstadoProspectos, Record<VistaVentas, { title: string; description: string }>> = {
  abiertos: {
    mios: { title: "Sin prospectos", description: "Cuando conozcas a alguien que puede comprarnos, dalo de alta aquí: queda a tu nombre." },
    sin_dueno: { title: "Nada sin dueño", description: "Lo que llega por el sitio o por la empresa aparece aquí hasta que alguien lo toma." },
    equipo: { title: "Sin prospectos", description: "Nadie del equipo tiene prospectos abiertos." },
  },
  perdidos: {
    mios: { title: "Sin prospectos perdidos", description: "Los que marques como perdidos quedan aquí, con su motivo, y se pueden reabrir." },
    sin_dueno: { title: "Sin prospectos perdidos", description: "No hay perdidos sin dueño." },
    equipo: { title: "Sin prospectos perdidos", description: "El equipo no ha marcado ninguno como perdido." },
  },
  convertidos: {
    mios: { title: "Sin prospectos convertidos", description: "Los que pases al embudo, a un proyecto o a un servicio quedan aquí." },
    sin_dueno: { title: "Sin prospectos convertidos", description: "No hay convertidos sin dueño." },
    equipo: { title: "Sin prospectos convertidos", description: "El equipo todavía no convierte ninguno." },
  },
};

/**
 * Comercial › Prospectos (9.1 y 9.2, con la maqueta aprobada el 24-12-2026): abre en el embudo, que empieza en los prospectos
 * nuevos y termina en lo ganado del mes, con lo que hoy toca dar seguimiento. Cada quien ve lo suyo; coordinación y dirección,
 * al equipo. `?vista=prospectos` abre la lista, con perdidos y convertidos.
 */
export default function VentasPage() {
  const { user, token } = useUser();
  const { hidden: ocultos } = useHiddenModuleIds();
  // Dirección no prospecta: abre viendo al equipo.
  const soloSupervisa = sinActividades(user);
  const [seccion, setSeccion] = useState<Seccion>("embudo");
  const [vista, setVista] = useState<VistaVentas>(soloSupervisa ? "equipo" : "mios");
  const [estado, setEstado] = useState<EstadoProspectos>("abiertos");
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [resumen, setResumen] = useState<ResumenVentas | null>(null);
  const [prospectos, setProspectos] = useState<ProspectosVenta | null>(null);
  const [embudo, setEmbudo] = useState<Embudo | null>(null);
  const [seguimientos, setSeguimientos] = useState<SeguimientoPendiente[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [convertir, setConvertir] = useState<PorConvertir | null>(null);
  const [perder, setPerder] = useState<ProspectoVenta | null>(null);
  const [envio, setEnvio] = useState<Envio | null>(null);
  const [perderOportunidad, setPerderOportunidad] = useState<OportunidadTarjeta | null>(null);
  const [agendar, setAgendar] = useState<DeSeguimiento | null>(null);
  const [cerrarSeguimiento, setCerrarSeguimiento] = useState<SeguimientoPendiente | null>(null);
  /** La última que se ganó: se ofrece abrir su proyecto. */
  const [ganada, setGanada] = useState<OportunidadTarjeta | null>(null);
  /** Lo que está guardando un cambio: `p5` (prospecto) u `o70` (oportunidad). */
  const [ocupado, setOcupado] = useState<string | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("vista") === "prospectos") setSeccion("prospectos");
  }, []);

  // La búsqueda espera a que dejes de teclear: no un viaje al servidor por letra.
  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar), 250);
    return () => clearTimeout(t);
  }, [buscar]);

  const veEquipo = Boolean(resumen?.veEquipo);

  const cargarResumen = useCallback(async () => {
    if (!token) return;
    try {
      setResumen(await resumenVentas(token));
    } catch {
      /* las cuentas son de adorno: la lista dice si algo falló */
    }
  }, [token]);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    try {
      if (seccion === "embudo") {
        const [e, hoy] = await Promise.all([
          verEmbudo(token, { vista }),
          // Lo de hoy es un extra: si falla, el embudo se ve igual.
          listarSeguimientos(token, { vista }).catch(() => null),
        ]);
        setEmbudo(e);
        setSeguimientos(hoy?.filas ?? null);
      } else setProspectos(await listarProspectosVenta(token, { vista, estado, buscar: buscarYa }));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar Ventas"));
    } finally {
      setCargando(false);
    }
  }, [token, seccion, vista, estado, buscarYa]);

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

  // «Vencen hoy» vive debajo del embudo: si se toca desde Prospectos, primero cambia y al llegar baja a la lista.
  const [buscaSeguimientos, setBuscaSeguimientos] = useState(false);
  useEffect(() => {
    if (!buscaSeguimientos || seccion !== "embudo" || !embudo || !seguimientos) return;
    setBuscaSeguimientos(false);
    irALista("seguimientos-de-hoy");
  }, [buscaSeguimientos, seccion, embudo, seguimientos]);
  const verSeguimientos = () => {
    setBuscaSeguimientos(true);
    cambiarSeccion("embudo");
  };

  const cambiarSeccion = (v: Seccion) => {
    if (v === seccion) return;
    setSeccion(v);
    setError(null);
    if (v === "embudo") setProspectos(null);
    else setEmbudo(null);
    window.history.replaceState(window.history.state, "", v === "embudo" ? window.location.pathname : `${window.location.pathname}?vista=prospectos`);
  };

  /** Un cambio de un toque sobre un prospecto: mientras guarda, sus botones esperan. */
  const conProspecto = async (p: { id: number }, hacer: (t: string) => Promise<unknown>, listo: string): Promise<boolean> => {
    if (!token || ocupado != null) return false;
    setOcupado(`p${p.id}`);
    try {
      await hacer(token);
      toast.success(listo);
      refrescar();
      return true;
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar"));
      // Si alguien más lo tomó o lo cerró mientras tanto, la lista debe decirlo.
      refrescar();
      return false;
    } finally {
      setOcupado(null);
    }
  };

  // Lo tomado pasa a «Míos»: ahí es donde sigue el trabajo.
  const tomar = (p: { id: number }, quien: string) => {
    void conProspecto(p, (t) => tomarProspecto(t, p.id), `${quien} queda a tu nombre.`).then((ok) => {
      if (ok) setVista("mios");
    });
  };
  const reabrir = (p: ProspectoVenta) => void conProspecto(p, (t) => cambiarProspecto(t, p.id, { accion: "reabrir" }), "Prospecto reabierto.");

  const mover = async (o: OportunidadTarjeta, etapa: string) => {
    if (etapa === "LOST") {
      setPerderOportunidad(o);
      return;
    }
    if (!token || ocupado != null) return;
    setOcupado(`o${o.id}`);
    setGanada(null);
    try {
      await cambiarOportunidad(token, o.id, { etapa });
      if (etapa === "WON") {
        toast.success(`Ganada: ${o.titulo}.`);
        setGanada(o);
      }
      refrescar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo mover la oportunidad"));
    } finally {
      setOcupado(null);
    }
  };

  const filas = prospectos?.filas ?? null;
  const tieneBusqueda = Boolean(buscarYa.trim());
  const sinOportunidades = embudo != null && embudo.abierto.cuantas === 0 && !embudo.nuevos?.cuantos && !embudo.ganadas?.cuantas;
  const vacio = !cargando && !error && (seccion === "embudo" ? sinOportunidades : (filas?.length ?? 0) === 0);

  const accionPrincipal = (
    <Button variant="primary" iconStart={<AddRoundedIcon />} onClick={() => setNuevo(true)}>
      Nuevo prospecto
    </Button>
  );

  const vacioTexto =
    seccion === "embudo"
      ? { title: vista === "sin_dueno" ? "Nada sin dueño" : "Tu embudo está vacío", description: vista === "sin_dueno" ? VACIO.abiertos.sin_dueno.description : "Da de alta a quien puede comprarnos: aparece en «Nuevo» y avanza por etapas hasta ganarse." }
      : tieneBusqueda
        ? { title: "Nada con esa búsqueda", description: "Prueba con otro nombre, empresa, correo o teléfono." }
        : VACIO[estado][vista];

  // Las cifras siguen a lo que se está viendo: lo de todo el equipo o lo propio.
  const deEquipo = vista === "equipo" && Boolean(resumen?.equipo);
  const cifras = resumen
    ? deEquipo
      ? resumen.equipo!
      : { prospectos: resumen.prospectosMios, oportunidades: resumen.oportunidades, valorAbierto: resumen.valorAbierto, seguimientosHoy: resumen.seguimientosHoy ?? null }
    : null;
  const cuenta = (prospectos: number, oportunidades: number) => (seccion === "embudo" ? prospectos + oportunidades : prospectos);
  const chips = (
    <FilterChips ariaLabel="De quién">
      <FilterChip active={vista === "mios"} dot="info" count={resumen ? cuenta(resumen.prospectosMios, resumen.oportunidades) || undefined : undefined} onClick={() => setVista("mios")}>
        Míos
      </FilterChip>
      <FilterChip active={vista === "sin_dueno"} dot="warning" count={resumen?.prospectosSinDueno} onClick={() => setVista("sin_dueno")}>
        Sin dueño
      </FilterChip>
      {veEquipo ? (
        <FilterChip active={vista === "equipo"} dot="neutral" count={resumen?.equipo ? cuenta(resumen.equipo.prospectos, resumen.equipo.oportunidades) || undefined : undefined} onClick={() => setVista("equipo")}>
          Equipo
        </FilterChip>
      ) : null}
    </FilterChips>
  );
  /** Puros ceros no dicen nada: el vacío de abajo ya dice qué hacer. */
  const sinCifras = Boolean(cifras && resumen) && !cifras?.prospectos && !cifras?.valorAbierto && !cifras?.seguimientosHoy && !resumen?.prospectosSinDueno;
  const abreProyectos = canUserAccessPath(user, "/erp/proyectos/nuevo");

  return (
    <>
      <ModulePage
        franja={
          <FranjaVertiente
            clave="comercial"
            activa="prospectos"
            secciones={seccionesDeComercial(user, { aqui: "prospectos", ocultos, cuentas: { prospectos: resumen ? (resumen.equipo?.prospectos ?? resumen.prospectosMios) : null } })}
          />
        }
        title={seccion === "embudo" ? "Embudo de ventas" : "Prospectos"}
        area="Comercial · Prospectos"
        description={soloSupervisa ? "Los prospectos del equipo y lo que está por cerrar" : "Tus prospectos y lo que estás por cerrar"}
        secondaryActions={
          <Segmented<Seccion>
            ariaLabel="Cómo verlos"
            value={seccion}
            onChange={cambiarSeccion}
            items={[
              { id: "prospectos", label: "Prospectos" },
              { id: "embudo", label: "Embudo" },
            ]}
          />
        }
        primaryAction={accionPrincipal}
        stats={
          sinCifras ? null : (
          <StatRow cols={4} ariaLabel={deEquipo ? "Cifras del equipo" : "Tus cifras"}>
            <Stat label="prospectos abiertos" value={cifras?.prospectos ?? 0} loading={!cifras} icon={<GroupOutlinedIcon />} iconTone="info" onClick={seccion === "prospectos" && estado === "abiertos" ? undefined : () => (setEstado("abiertos"), cambiarSeccion("prospectos"))} />
            <Stat
              label="en juego"
              value={montoCorto(cifras?.valorAbierto ?? 0)}
              title={cifras?.oportunidades === 1 ? "1 oportunidad abierta" : `${cifras?.oportunidades ?? 0} oportunidades abiertas`}
              loading={!cifras}
              icon={<PaymentsOutlinedIcon />}
              onClick={seccion === "embudo" ? undefined : () => cambiarSeccion("embudo")}
              iconTone="violet"
            />
            <Stat
              label="sin dueño"
              value={resumen?.prospectosSinDueno ?? 0}
              loading={!resumen}
              icon={<OutlinedFlagRoundedIcon />}
              iconTone="warning"
              onClick={() => setVista("sin_dueno")}
            />
            <Stat label="seguimientos vencen hoy" value={cifras?.seguimientosHoy ?? "—"} loading={!cifras} icon={<AccessTimeRoundedIcon />} iconTone="danger" onClick={cifras?.seguimientosHoy ? verSeguimientos : undefined} />
          </StatRow>
          )
        }
        before={
          error || ganada ? (
            <>
              {error ? (
                <Alert tone="danger" role="alert" action={<LinkButton onClick={refrescar}>Reintentar</LinkButton>}>
                  {error}
                </Alert>
              ) : null}
              {ganada && !error ? (
                <Alert
                  tone="success"
                  role="status"
                  action={
                    <>
                      {abreProyectos ? (
                        <ButtonLink size="sm" href="/erp/proyectos/nuevo">
                          Abrir su proyecto
                        </ButtonLink>
                      ) : null}
                      <LinkButton onClick={() => setGanada(null)}>Listo</LinkButton>
                    </>
                  }
                >
                  Ganaste «{ganada.titulo}» de {ganada.quien}. {abreProyectos ? "Abre su proyecto para arrancar la obra." : "Avisa a quien abre los proyectos."}
                </Alert>
              ) : null}
            </>
          ) : null
        }
        toolbar={
          seccion === "prospectos" ? (
            <ModuleToolbar
              search={<SearchInput placeholder="Buscar por nombre, empresa, correo o teléfono" aria-label="Buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} />}
              chips={chips}
              end={
                <Segmented<EstadoProspectos>
                  ariaLabel="Estado de los prospectos"
                  value={estado}
                  onChange={setEstado}
                  items={[
                    { id: "abiertos", label: "Abiertos" },
                    { id: "perdidos", label: "Perdidos" },
                    { id: "convertidos", label: "Convertidos" },
                  ]}
                />
              }
            />
          ) : (
            <div className={`${s.barra} ${vacio ? s.barraEnTarjeta : ""}`}>
              {chips}
              {vacio ? null : <span className={s.pistaArrastre}>Arrastra una tarjeta para moverla de etapa.</span>}
            </div>
          )
        }
        card={seccion === "prospectos" || (!embudo && cargando) || vacio}
        loading={cargando && (seccion === "embudo" ? !embudo : !filas)}
        empty={vacio}
        emptyState={{ ...vacioTexto, tone: "neutral", action: tieneBusqueda && seccion === "prospectos" ? undefined : accionPrincipal }}
        listLabel={seccion === "embudo" ? "Embudo" : "Prospectos"}
      >
        {seccion === "embudo" ? (
          embudo ? (
            <>
              <EmbudoVentas
                embudo={embudo}
                ocupada={ocupado}
                soloLectura={soloSupervisa}
                onMover={(o, etapa) => void mover(o, etapa)}
                onTomar={(p) => tomar(p, p.quien)}
                onConvertir={(p, etapa) => setConvertir({ id: p.id, quien: p.quien, mensaje: p.mensaje, etapa })}
                onSeguimiento={setAgendar}
                onVerProspectos={() => cambiarSeccion("prospectos")}
              />
              {seguimientos ? (
                <div id="seguimientos-de-hoy">
                  <SeguimientosDeHoy filas={seguimientos} deEquipo={vista === "equipo" && veEquipo} onHecho={setCerrarSeguimiento} />
                </div>
              ) : null}
            </>
          ) : null
        ) : (
          <ListaProspectosVenta
            filas={filas ?? []}
            puedes={prospectos?.puedes ?? { proyecto: false, servicio: false }}
            veEquipo={veEquipo}
            ocupado={ocupado?.startsWith("p") ? Number(ocupado.slice(1)) : null}
            onTomar={(p) => tomar(p, quienEs(p))}
            onConvertir={(p) => setConvertir({ id: p.id, quien: quienEs(p), mensaje: p.mensaje })}
            onPerder={setPerder}
            onReabrir={reabrir}
            onMandar={(p, c) => setEnvio({ prospecto: p, cliente: c })}
          />
        )}
      </ModulePage>

      {nuevo ? (
        <NuevoProspecto
          onCerrar={() => setNuevo(false)}
          onCreado={() => {
            setNuevo(false);
            setVista("mios");
            setEstado("abiertos");
            refrescar();
          }}
        />
      ) : null}
      {convertir ? (
        <Convertir
          prospecto={convertir}
          onCerrar={() => setConvertir(null)}
          onConvertido={() => {
            setConvertir(null);
            if (seccion === "embudo") refrescar();
            else {
              void cargarResumen();
              cambiarSeccion("embudo");
            }
          }}
        />
      ) : null}
      {agendar ? (
        <ProgramarSeguimiento
          de={agendar}
          onCerrar={() => setAgendar(null)}
          onGuardado={() => {
            setAgendar(null);
            refrescar();
          }}
        />
      ) : null}
      {cerrarSeguimiento ? (
        <CerrarSeguimiento
          seguimiento={cerrarSeguimiento}
          onCerrar={() => setCerrarSeguimiento(null)}
          onGuardado={() => {
            setCerrarSeguimiento(null);
            refrescar();
          }}
        />
      ) : null}
      {perder ? (
        <Motivo
          que="prospecto"
          nombre={quienEs(perder)}
          onCerrar={() => setPerder(null)}
          onConfirmar={async (motivo) => {
            if (!token) return;
            await cambiarProspecto(token, perder.id, { accion: "perder", motivo });
            toast.success("Prospecto marcado como perdido.");
            setPerder(null);
            refrescar();
          }}
        />
      ) : null}
      {perderOportunidad ? (
        <Motivo
          que="oportunidad"
          nombre={perderOportunidad.titulo}
          onCerrar={() => setPerderOportunidad(null)}
          onConfirmar={async (motivo) => {
            if (!token) return;
            await cambiarOportunidad(token, perderOportunidad.id, { etapa: "LOST", motivo });
            toast.success("Oportunidad marcada como perdida.");
            setPerderOportunidad(null);
            refrescar();
          }}
        />
      ) : null}
      {envio ? (
        <MandarProspecto
          envio={envio}
          enviar={mandarProspectoVenta}
          onCerrar={() => setEnvio(null)}
          onMandado={() => {
            setEnvio(null);
            refrescar();
          }}
        />
      ) : null}
    </>
  );
}
