"use client";

/**
 * Servicios (vertiente 2, 14-12-2026). Pantalla nueva, no reutiliza Clientes:
 * los clientes de servicio son cadenas con sucursales que levantan tickets.
 * Dirección y coordinación ven los clientes y todos los tickets; el técnico ve los suyos.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import { Alert, Badge, ButtonLink, FranjaVertiente, ModulePage, SearchInput, Stat, StatRow, ModuleToolbar } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { mensajeError, serviciosApi, type Panel, type TicketFila } from "@/lib/servicios-api";
import { TablaTickets } from "./_tickets";
import s from "./servicios.module.css";

type Vista = "clientes" | "abiertos" | "mios";

export default function ServiciosPage() {
  const { token } = useUser();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [abiertos, setAbiertos] = useState<TicketFila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>("clientes");
  const [buscar, setBuscar] = useState("");
  // ?vista=abiertos|mios: el atajo «Tickets» del Inicio abre directo en los tickets.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vista");
    if (v === "abiertos" || v === "mios") setVista(v);
  }, []);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      const p = await serviciosApi.panel(token);
      setPanel(p);
      if (p.nivel === "gestion") setAbiertos(await serviciosApi.tickets(token, { vista: "abiertos" }));
      else setVista("mios");
      setError(null);
    } catch (e) {
      setError(mensajeError(e, "No se pudo cargar Servicios"));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const gestion = panel?.nivel === "gestion";
  const clientes = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return (panel?.clientes ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q) || c.prefijo.toLowerCase().includes(q));
  }, [panel, buscar]);
  const ticketsFiltrados = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const base = vista === "mios" ? panel?.misTickets ?? [] : abiertos ?? [];
    return base.filter(
      (t) => !q || t.folio.toLowerCase().includes(q) || t.titulo.toLowerCase().includes(q) || (t.sucursal?.nombre ?? "").toLowerCase().includes(q),
    );
  }, [vista, panel, abiertos, buscar]);

  const totalAbiertos = abiertos?.length ?? 0;
  const urgentes = (abiertos ?? []).filter((t) => t.prioridad === "URGENTE").length;
  const sinAsignar = (abiertos ?? []).filter((t) => t.estado === "ABIERTO").length;
  const enSitio = (abiertos ?? []).filter((t) => t.estado === "EN_SITIO").length;
  const loading = !panel && !error;

  const nuevoCliente = gestion ? (
    <ButtonLink href="/erp/servicios/nuevo" variant="primary" iconStart={<AddRoundedIcon aria-hidden />}>
      Nuevo cliente
    </ButtonLink>
  ) : null;

  const pestanas = gestion
    ? [
        { id: "clientes" as const, label: "Clientes", count: panel?.clientes.length },
        { id: "abiertos" as const, label: "Tickets abiertos", count: abiertos?.length },
        ...(panel?.misTickets.length ? [{ id: "mios" as const, label: "Los míos", count: panel.misTickets.length }] : []),
      ]
    : [{ id: "mios" as const, label: "Mis tickets", count: panel?.misTickets.length }];

  return (
    <ModulePage
      franja={<FranjaVertiente clave="servicios" secciones={pestanas} activa={vista} onElegir={setVista} />}
      title="Servicios"
      description={gestion ? "Clientes con sucursales que levantan tickets." : "Los tickets que te tocan atender."}
      icon={<StorefrontOutlinedIcon aria-hidden />}
      primaryAction={nuevoCliente}
      stats={
        gestion && (panel?.clientes.length ?? 0) > 0 ? (
          <StatRow>
            <Stat label="Tickets abiertos" value={totalAbiertos} onClick={() => setVista("abiertos")} />
            <Stat label="Urgentes" value={urgentes} tone={urgentes ? "danger" : "default"} />
            <Stat label="Sin asignar" value={sinAsignar} tone={sinAsignar ? "warning" : "default"} />
            <Stat label="En sitio ahora" value={enSitio} />
          </StatRow>
        ) : null
      }
      before={error ? <Alert tone="danger">{error}</Alert> : null}
      toolbar={
        vista === "clientes" && !clientes.length && !buscar ? null : (
          <ModuleToolbar
            search={
              <SearchInput
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
                placeholder={vista === "clientes" ? "Buscar cliente" : "Buscar folio, falla o sucursal"}
                aria-label="Buscar"
              />
            }
          />
        )
      }
      loading={loading}
      empty={vista === "clientes" && !loading && !clientes.length && !buscar}
      emptyState={{
        icon: <StorefrontOutlinedIcon aria-hidden />,
        title: "Aún no hay clientes de servicio",
        description: "Da de alta al cliente, sus sucursales y su acceso para que levanten tickets.",
        action: nuevoCliente,
      }}
    >
      {vista === "clientes" ? (
        <>
          {clientes.length ? (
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
                      <span className={s.cifraEtiqueta}>{c.urgentes ? `abiertos · ${c.urgentes} urgentes` : "abiertos"}</span>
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
          ) : (
            <p className={s.archivados}>Ningún cliente coincide con «{buscar}».</p>
          )}
          {panel?.archivados ? (
            <div className={s.archivados}>
              <Link href="/erp/servicios/archivados">
                {panel.archivados === 1 ? "1 cliente archivado" : `${panel.archivados} clientes archivados`}
              </Link>
            </div>
          ) : null}
        </>
      ) : (
        <TablaTickets
          filas={ticketsFiltrados}
          loading={vista === "abiertos" ? abiertos === null : loading}
          vacio={vista === "mios" ? "No tienes tickets abiertos" : "No hay tickets abiertos"}
          vacioDescripcion={
            vista === "mios" ? "Cuando te asignen uno, aparece aquí." : "Los tickets que levanten las sucursales llegan aquí."
          }
        />
      )}
    </ModulePage>
  );
}
