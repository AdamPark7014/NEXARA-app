"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button, LinkButton, ModulePage, ModuleToolbar, SearchInput, Segmented, Tabs } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { sinActividades } from "@/lib/platform-accounts";
import { quienEs } from "@/lib/operativo-api";
import {
  cambiarOportunidad,
  cambiarProspecto,
  listarProspectosVenta,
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
  type VistaVentas,
} from "@/lib/ventas-api";
import { MandarProspecto, type Envio } from "../operativo/_componentes/Prospectos";
import { Convertir, Motivo } from "./_componentes/Dialogos";
import EmbudoVentas from "./_componentes/EmbudoVentas";
import ListaProspectosVenta from "./_componentes/ListaProspectosVenta";
import NuevoProspecto from "./_componentes/NuevoProspecto";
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

/** Ventas (9.1 y 9.2): los prospectos de quien vende y su embudo. Cada quien ve lo suyo; coordinación y dirección, al equipo. */
export default function VentasPage() {
  const { user, token } = useUser();
  // Dirección no prospecta: abre viendo al equipo.
  const soloSupervisa = sinActividades(user);
  const [seccion, setSeccion] = useState<Seccion>("prospectos");
  const [vista, setVista] = useState<VistaVentas>(soloSupervisa ? "equipo" : "mios");
  const [estado, setEstado] = useState<EstadoProspectos>("abiertos");
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [resumen, setResumen] = useState<ResumenVentas | null>(null);
  const [prospectos, setProspectos] = useState<ProspectosVenta | null>(null);
  const [embudo, setEmbudo] = useState<Embudo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [convertir, setConvertir] = useState<ProspectoVenta | null>(null);
  const [perder, setPerder] = useState<ProspectoVenta | null>(null);
  const [envio, setEnvio] = useState<Envio | null>(null);
  const [perderOportunidad, setPerderOportunidad] = useState<OportunidadTarjeta | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  // La búsqueda espera a que dejes de teclear: no un viaje al servidor por letra.
  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar), 250);
    return () => clearTimeout(t);
  }, [buscar]);

  const veEquipo = Boolean(resumen?.veEquipo);
  // El embudo no tiene «sin dueño»: toda oportunidad nace con quien la lleva.
  const vistaEmbudo: VistaVentas = vista === "equipo" ? "equipo" : "mios";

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
      if (seccion === "embudo") setEmbudo(await verEmbudo(token, { vista: vistaEmbudo }));
      else setProspectos(await listarProspectosVenta(token, { vista, estado, buscar: buscarYa }));
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar Ventas"));
    } finally {
      setCargando(false);
    }
  }, [token, seccion, vista, vistaEmbudo, estado, buscarYa]);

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

  const cambiarSeccion = (v: Seccion) => {
    if (v === seccion) return;
    setSeccion(v);
    setError(null);
    if (v === "embudo") setProspectos(null);
    else setEmbudo(null);
  };

  /** Un cambio de un toque sobre un prospecto: mientras guarda, sus botones esperan. */
  const conProspecto = async (p: ProspectoVenta, hacer: (t: string) => Promise<unknown>, listo: string): Promise<boolean> => {
    if (!token || ocupado != null) return false;
    setOcupado(p.id);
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
  const tomar = (p: ProspectoVenta) => {
    void conProspecto(p, (t) => tomarProspecto(t, p.id), `${quienEs(p)} queda a tu nombre.`).then((ok) => {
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
    setOcupado(o.id);
    try {
      await cambiarOportunidad(token, o.id, { etapa });
      if (etapa === "WON") toast.success(`Ganada: ${o.titulo}.`);
      refrescar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo mover la oportunidad"));
    } finally {
      setOcupado(null);
    }
  };

  const filas = prospectos?.filas ?? null;
  const tieneBusqueda = Boolean(buscarYa.trim());
  const sinOportunidades = seccion === "embudo" && embudo != null && embudo.abierto.cuantas === 0;
  const vacio = !cargando && !error && (seccion === "embudo" ? sinOportunidades : (filas?.length ?? 0) === 0);

  const accionPrincipal = (
    <Button variant="primary" onClick={() => setNuevo(true)}>
      Nuevo prospecto
    </Button>
  );

  const vacioTexto =
    seccion === "embudo"
      ? { title: "Sin oportunidades abiertas", description: "Cuando un prospecto vaya en serio, conviértelo en oportunidad y aparecerá aquí con su etapa." }
      : tieneBusqueda
        ? { title: "Nada con esa búsqueda", description: "Prueba con otro nombre, empresa, correo o teléfono." }
        : VACIO[estado][vista];

  const vistas = [
    { id: "mios" as const, label: "Míos" },
    ...(seccion === "prospectos" ? [{ id: "sin_dueno" as const, label: "Sin dueño", count: resumen?.prospectosSinDueno || undefined }] : []),
    ...(veEquipo ? [{ id: "equipo" as const, label: "Equipo" }] : []),
  ];

  return (
    <>
      <ModulePage
        title="Ventas"
        description={soloSupervisa ? "Los prospectos del equipo y lo que está por cerrar" : "Tus prospectos y lo que estás por cerrar"}
        primaryAction={accionPrincipal}
        tabs={
          <Tabs<Seccion>
            ariaLabel="Secciones de Ventas"
            value={seccion}
            onChange={cambiarSeccion}
            todasVisibles
            items={[
              { id: "prospectos", label: "Prospectos", count: resumen?.prospectosMios },
              { id: "embudo", label: "Embudo", count: resumen?.oportunidades },
            ]}
          />
        }
        before={
          error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={refrescar}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : null
        }
        toolbar={
          seccion === "prospectos" || vistas.length > 1 ? (
            <ModuleToolbar
              search={
                seccion === "prospectos" ? (
                  <SearchInput placeholder="Buscar por nombre, empresa, correo o teléfono" aria-label="Buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
                ) : undefined
              }
              end={
                <span className={s.filtros}>
                  {vistas.length > 1 ? (
                    <Segmented<VistaVentas> ariaLabel="De quién" value={seccion === "embudo" ? vistaEmbudo : vista} onChange={setVista} items={vistas} />
                  ) : null}
                  {seccion === "prospectos" ? (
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
                  ) : null}
                </span>
              }
            />
          ) : undefined
        }
        loading={cargando && (seccion === "embudo" ? !embudo : !filas)}
        empty={vacio}
        emptyState={{ ...vacioTexto, tone: "neutral", action: tieneBusqueda && seccion === "prospectos" ? undefined : accionPrincipal }}
        listLabel={seccion === "embudo" ? "Embudo" : "Prospectos"}
      >
        {seccion === "embudo" ? (
          embudo ? (
            <EmbudoVentas embudo={embudo} ocupada={ocupado} onMover={(o, etapa) => void mover(o, etapa)} />
          ) : null
        ) : (
          <ListaProspectosVenta
            filas={filas ?? []}
            puedes={prospectos?.puedes ?? { proyecto: false, servicio: false }}
            veEquipo={veEquipo}
            ocupado={ocupado}
            onTomar={tomar}
            onConvertir={setConvertir}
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
            setSeccion("prospectos");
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
            void cargarResumen();
            cambiarSeccion("embudo");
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
