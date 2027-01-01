"use client";

/**
 * Ficha del cliente de servicio: sus tickets, sus sucursales (con acceso), los viáticos que se gastan
 * en él y sus datos. Todo lo que se decide se valida en la API.
 */
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHead,
  Checkbox,
  EmptyState,
  Field,
  FieldGrid,
  Input,
  RecordPage,
  SearchInput,
  Select,
  SkeletonRows,
  Tabs,
} from "@/components/base";
import AvisoDeApoyo from "@/components/ui/AvisoDeApoyo";
import { useUser } from "@/components/UserContext";
import { useListaDeApoyo } from "@/lib/lista-de-apoyo";
import { vaciaSinPermiso } from "@/lib/sin-permiso";
import {
  mensajeError,
  pesos,
  cajaNexara,
  abrirSalaCliente,
  serviciosApi,
  type ClienteFicha,
  type Estancia,
  type Persona,
  type SucursalFila,
  type TicketFila,
  type ViaticoFila,
} from "@/lib/servicios-api";
import CajaFuerte from "@/components/servicios/CajaFuerte";
import { EstadoAcceso, FormAcceso } from "../_acceso";
import { ListaDeTickets } from "../_ficha/ListaDeTickets";
import NuevoTicket from "../_ficha/NuevoTicket";
import s from "../servicios.module.css";
import ElegirActividad, { type ActividadElegida } from "@/components/asignar/ElegirActividad";
import { puedeBorrarDefinitivo } from "@/lib/borrado-definitivo";
import { SUCURSALES_POR_TANDA, buscarSucursales, direccionDeSucursal, ordenarTickets } from "@/lib/servicios-tickets";

type Pestana = "tickets" | "sucursales" | "viaticos" | "caja" | "datos";
const PESTANAS: Array<{ id: Pestana; label: string }> = [
  { id: "tickets", label: "Tickets" },
  { id: "sucursales", label: "Sucursales" },
  { id: "viaticos", label: "Viáticos" },
  { id: "caja", label: "Caja fuerte" },
  { id: "datos", label: "Datos y acceso" },
];
type Forma = null | "ticket" | "sucursal" | "viatico" | "estancia" | `acceso-${number}` | `sucursal-${number}` | `ticket-${number}`;

const CATEGORIAS_VIATICO = [
  ["COMBUSTIBLE", "Gasolina"],
  ["CASETA", "Casetas"],
  ["HOSPEDAJE", "Hospedaje"],
  ["ALIMENTACION", "Comidas"],
  ["TRANSPORTE", "Transporte"],
  ["OTROS", "Otro"],
] as const;

export default function FichaClienteServicio() {
  const { id: idTexto } = useParams<{ id: string }>();
  const id = Number(idTexto);
  const router = useRouter();
  const { token } = useUser();
  const [c, setC] = useState<ClienteFicha | null>(null);
  const [tickets, setTickets] = useState<TicketFila[] | null>(null);
  const [viaticos, setViaticos] = useState<{ viaticos: ViaticoFila[]; estancias: Estancia[] } | null>(null);
  const dePersonas = useListaDeApoyo(token || null, () => vaciaSinPermiso<Persona>(serviciosApi.personas(token!)), "las personas");
  const personas = dePersonas.lista;
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pestana, ponerPestana] = useState<Pestana>("tickets");
  // La sección va en la dirección: al volver de un ticket o recargar se regresa a la misma.
  useEffect(() => {
    const leer = () => ponerPestana(PESTANAS.find((p) => p.id === new URLSearchParams(window.location.search).get("ver"))?.id ?? "tickets");
    leer();
    window.addEventListener("popstate", leer);
    return () => window.removeEventListener("popstate", leer);
  }, []);
  const setPestana = (p: Pestana) => {
    ponerPestana(p);
    const url = new URL(window.location.href);
    if (p === "tickets") url.searchParams.delete("ver");
    else url.searchParams.set("ver", p);
    window.history.replaceState(window.history.state, "", url.toString());
  };
  const [forma, setForma] = useState<Forma>(null);
  const [buscaSucursal, setBuscaSucursal] = useState("");
  const [topeSucursales, setTopeSucursales] = useState(SUCURSALES_POR_TANDA);
  const buscarSucursal = (q: string) => {
    setBuscaSucursal(q);
    setTopeSucursales(SUCURSALES_POR_TANDA);
  };
  const [verCerrados, setVerCerrados] = useState(false);
  const [abriendoSala, setAbriendoSala] = useState(false);
  const [errorSala, setErrorSala] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token || !Number.isFinite(id)) return;
    try {
      const [ficha, ts] = await Promise.all([
        serviciosApi.cliente(token, id),
        serviciosApi.tickets(token, { clienteId: id, vista: verCerrados ? "todos" : "abiertos" }),
      ]);
      setC(ficha);
      setTickets(ts);
      setError(null);
    } catch (e) {
      setError(mensajeError(e, "No se pudo abrir el cliente"));
    }
  }, [token, id, verCerrados]);

  const cargarViaticos = useCallback(async () => {
    if (!token) return;
    try {
      setViaticos(await serviciosApi.viaticos(token, id));
    } catch (e) {
      setError(mensajeError(e, "No se pudieron cargar los viáticos"));
    }
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => {
    if (pestana === "viaticos" && !viaticos) void cargarViaticos();
  }, [pestana, viaticos, cargarViaticos]);

  const terminar = (mensaje: string) => {
    setForma(null);
    setAviso(mensaje);
    void cargar();
    if (viaticos) void cargarViaticos();
  };

  if (error && !c) {
    return (
      <RecordPage title="Cliente de servicio" breadcrumbs={[{ label: "Servicios", href: "/erp/servicios" }]}>
        <Alert tone="danger">{error}</Alert>
      </RecordPage>
    );
  }
  if (!c) {
    // Con el mismo encabezado que la ficha, para que nada brinque al llegar los datos.
    return (
      <RecordPage
        title="Cargando…"
        breadcrumbs={[{ label: "Servicios", href: "/erp/servicios" }]}
        icon={<StorefrontOutlinedIcon aria-hidden />}
        code="…"
        meta={[{ label: "Abriendo la ficha" }]}
        primaryAction={
          <Button variant="primary" disabled iconStart={<AddRoundedIcon aria-hidden />}>
            Nuevo ticket
          </Button>
        }
        secondaryActions={
          <Button variant="secondary" disabled>
            Sala del cliente
          </Button>
        }
        tabs={<Tabs ariaLabel="Secciones del cliente" value={pestana} onChange={setPestana} items={PESTANAS} />}
      >
        <SkeletonRows rows={6} />
      </RecordPage>
    );
  }

  const archivado = Boolean(c.archivadoEn);
  const sucursales = buscarSucursales(c.sucursales, buscaSucursal);
  const abiertos = (c.tickets.ABIERTO ?? 0) + (c.tickets.ASIGNADO ?? 0) + (c.tickets.EN_SITIO ?? 0);
  const porRevisar = c.tickets.RESUELTO ?? 0;
  const cuantos: Partial<Record<Pestana, number>> = { tickets: abiertos, sucursales: c.sucursales.length, viaticos: c.viaticos.cuantos };

  return (
    <RecordPage
      // Al buscar una sucursal en el teléfono la cabecera se quita: con el teclado abierto caben más.
      className={pestana === "sucursales" && buscaSucursal ? s.buscando : undefined}
      breadcrumbs={[{ label: "Servicios", href: "/erp/servicios" }, { label: c.nombre }]}
      icon={<StorefrontOutlinedIcon aria-hidden />}
      code={c.prefijo}
      badges={archivado ? <Badge tone="neutral">Archivado</Badge> : null}
      title={c.nombre}
      meta={[...(c.encargado ? [{ label: `Encargado: ${c.encargado.nombre}` }] : []), ...(c.acceso.activo ? [{ label: <EstadoAcceso acceso={c.acceso} /> }] : [])]}
      primaryAction={
        archivado ? null : (
          // En «Datos y acceso» lo principal es «Guardar».
          <Button variant={pestana === "datos" ? "secondary" : "primary"} iconStart={<AddRoundedIcon aria-hidden />} onClick={() => (setPestana("tickets"), setForma("ticket"))}>
            Nuevo ticket
          </Button>
        )
      }
      secondaryActions={
        archivado ? null : (
          <Button
            variant="secondary"
            disabled={abriendoSala}
            onClick={() => {
              setAbriendoSala(true);
              abrirSalaCliente(token!, c.id)
                .then((r) => router.push(`/erp/chat?channel=${r.channelId}`))
                .catch((e: Error) => (setAbriendoSala(false), setErrorSala(e.message)));
            }}
          >
            {abriendoSala ? "Abriendo sala…" : "Sala del cliente"}
          </Button>
        )
      }
      tabs={
        <Tabs
          ariaLabel="Secciones del cliente"
          value={pestana}
          onChange={(p) => (setPestana(p), setForma(null))}
          items={PESTANAS.map((p) => ({ ...p, count: cuantos[p.id] }))}
        />
      }
      facts={[
        { label: "Abiertos", value: abiertos },
        { label: "Por dar visto bueno", value: porRevisar, hint: porRevisar ? "Resueltos; falta que el cliente los cierre" : undefined },
        { label: "Cerrados", value: c.tickets.CERRADO ?? 0 },
        { label: "Viáticos", value: pesos(c.viaticos.aprobado || c.viaticos.solicitado), hint: c.viaticos.aprobado ? "aprobados" : "solicitados" },
      ]}
      factsTitle="Resumen"
    >
      {aviso ? (
        <Alert tone="success" role="status" onDismiss={() => setAviso(null)}>
          {aviso}
        </Alert>
      ) : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {errorSala ? (
        <Alert tone="danger" onDismiss={() => setErrorSala(null)}>
          {errorSala}
        </Alert>
      ) : null}

      {pestana === "tickets" ? (
        <div className={s.bloque}>
          {forma === "ticket" ? (
            <NuevoTicket clientes={[c]} clienteId={c.id} onCerrar={() => setForma(null)} onCreado={(t) => router.push(`/erp/servicios/tickets/${t.id}`)} />
          ) : null}
          <div className={s.fila}>
            <Button variant="ghost" size="sm" onClick={() => setVerCerrados((v) => !v)}>
              {verCerrados ? "Ver solo abiertos" : "Ver también cerrados"}
            </Button>
          </div>
          {tickets === null ? (
            <SkeletonRows rows={4} label="Cargando sus tickets" />
          ) : tickets.length ? (
            <ListaDeTickets tickets={ordenarTickets(tickets)} elegido={null} ahora={new Date()} sinCliente regreso={`/erp/servicios/${c.id}`} />
          ) : (
            <EmptyState
              tone="neutral"
              title={verCerrados ? "Este cliente aún no tiene tickets" : "Sin tickets abiertos"}
              description="Los levanta la sucursal desde su portal o tú con «Nuevo ticket»."
            />
          )}
        </div>
      ) : null}

      {pestana === "sucursales" ? (
        <div className={s.bloque}>
          {forma === "sucursal" ? <FormSucursal token={token!} clienteId={c.id} alCancelar={() => setForma(null)} alTerminar={terminar} /> : null}
          {c.sucursales.length ? (
            <div className={s.buscador}>
              {c.sucursales.length > 5 ? (
                <SearchInput value={buscaSucursal} onChange={(e) => buscarSucursal(e.target.value)} placeholder="Número o nombre" aria-label="Buscar sucursal" />
              ) : null}
              {!archivado && forma !== "sucursal" ? (
                <Button variant="secondary" aria-label="Nueva sucursal" onClick={() => setForma("sucursal")}>
                  <span>Nueva<span className={s.enAncho}> sucursal</span></span>
                </Button>
              ) : null}
            </div>
          ) : null}
          {c.sucursales.length && !sucursales.length ? (
            <EmptyState
              tone="neutral"
              title={`Ninguna sucursal coincide con «${buscaSucursal.trim()}»`}
              action={<Button onClick={() => buscarSucursal("")}>Ver todas</Button>}
            />
          ) : c.sucursales.length ? (
            <Card pad={false}>
              {/* En computadora se lee como tabla; en el teléfono, cada sucursal en su bloque. */}
              <div className={`${s.sucursal} ${s.sucursalCabeza}`} aria-hidden="true">
                <span>Número</span>
                <span>Nombre</span>
                <span>Dirección</span>
                {/* Nadie ha levantado tickets: una columna vacía no dice nada. */}
                <span>{c.sucursales.some((su) => su.tickets) ? "Tickets" : null}</span>
              </div>
              <ul className={s.lista}>
                {sucursales.slice(0, topeSucursales).map((su) => (
                  <li key={su.id} className={s.sucursalFila}>
                    <div className={s.sucursal}>
                      <span className={s.folio}>{su.clave}</span>
                      <span className={s.titulo}>
                        {su.nombre}
                        {!su.activa ? <> <Badge tone="neutral">Inactiva</Badge></> : null}
                      </span>
                      <span className={`${s.direccion} ${s.sucursalDonde}`}>
                        {su.direccion?.trim() ? (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccionDeSucursal(su))}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Cómo llegar"
                          >
                            {direccionDeSucursal(su)}
                          </a>
                        ) : (
                          <span>{direccionDeSucursal(su) || "Sin dirección"}</span>
                        )}
                        {su.contactoNombre || su.contactoTelefono ? (
                          <span className={s.sucursalContacto}>
                            {su.contactoNombre ? <span>{su.contactoNombre}</span> : null}
                            {su.contactoTelefono ? (
                              <a className={s.sucursalTelefono} href={`tel:${su.contactoTelefono.replace(/[^\d+]/g, "")}`} title="Llamar">
                                {su.contactoTelefono}
                              </a>
                            ) : null}
                          </span>
                        ) : null}
                      </span>
                      <span className={s.sucursalTickets}>{su.tickets ? `${su.abiertos} de ${su.tickets} abiertos` : null}</span>
                      <div className={s.sucursalAcciones}>
                        {!archivado && su.activa ? (
                          <Button variant="ghost" size="sm" aria-label={`Ticket para ${su.nombre}`} onClick={() => setForma(`ticket-${su.id}`)}>
                            Ticket
                          </Button>
                        ) : null}
                        {!archivado ? (
                          <Button variant="ghost" size="sm" onClick={() => setForma(forma === `sucursal-${su.id}` ? null : `sucursal-${su.id}`)}>
                            Corregir
                          </Button>
                        ) : null}
                        {c.administraAccesos ? (
                          <Button variant="ghost" size="sm" onClick={() => setForma(forma === `acceso-${su.id}` ? null : `acceso-${su.id}`)}>
                            {su.acceso.activo ? "Acceso" : "Dar acceso"}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    {su.acceso.activo ? <EstadoAcceso acceso={su.acceso} /> : null}
                    {forma === `sucursal-${su.id}` ? (
                      <FormSucursal token={token!} clienteId={c.id} sucursal={su} alCancelar={() => setForma(null)} alTerminar={terminar} />
                    ) : null}
                    {forma === `ticket-${su.id}` ? (
                      <NuevoTicket
                        clientes={[c]}
                        clienteId={c.id}
                        sucursalId={su.id}
                        onCerrar={() => setForma(null)}
                        onCreado={(t) => router.push(`/erp/servicios/tickets/${t.id}`)}
                      />
                    ) : null}
                    {forma === `acceso-${su.id}` ? (
                      <FormAcceso acceso={su.acceso} guardar={(b) => serviciosApi.accesoSucursal(token!, su.id, b)} alTerminar={terminar} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : forma !== "sucursal" ? (
            <EmptyState
              title="Sin sucursales"
              description="Agrega cada tienda u oficina para saber dónde es cada ticket y darle su propio acceso."
              action={
                archivado ? null : (
                  <Button variant="primary" onClick={() => setForma("sucursal")}>
                    Agregar sucursal
                  </Button>
                )
              }
            />
          ) : null}
          {sucursales.length > topeSucursales ? (
            <div className={s.fila} style={{ justifyContent: "center" }}>
              <Button onClick={() => setTopeSucursales((n) => n + SUCURSALES_POR_TANDA)}>Ver más ({sucursales.length - topeSucursales})</Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {pestana === "viaticos" ? (
        <div className={s.bloque}>
          {!archivado ? (
            <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
              <Button variant="secondary" size="sm" onClick={() => setForma(forma === "viatico" ? null : "viatico")}>
                Pedir viático
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setForma(forma === "estancia" ? null : "estancia")}>
                Estancia foránea
              </Button>
            </div>
          ) : null}
          {forma === "viatico" || forma === "estancia" ? <AvisoDeApoyo de={[dePersonas]} /> : null}
          {forma === "viatico" ? <FormViatico token={token!} clienteId={c.id} personas={personas} alCancelar={() => setForma(null)} alTerminar={terminar} /> : null}
          {forma === "estancia" ? <FormEstancia token={token!} clienteId={c.id} personas={personas} alCancelar={() => setForma(null)} alTerminar={terminar} /> : null}
          {viaticos === null ? (
            <SkeletonRows rows={4} />
          ) : viaticos.viaticos.length ? (
            <Card pad={false}>
              <ul className={s.lista}>
                {viaticos.viaticos.map((v) => (
                  <li key={v.id} className={s.listaFila}>
                    <div style={{ minWidth: 0 }}>
                      <div className={s.titulo}>
                        {v.persona} · {CATEGORIAS_VIATICO.find(([k]) => k === v.categoria)?.[1] ?? "Otro"}
                      </div>
                      <div className={s.tenue}>
                        {v.ticket ? `${v.ticket.folio} · ` : v.estanciaId ? "Estancia · " : ""}
                        {v.motivo}
                      </div>
                    </div>
                    <div className={s.fila}>
                      <strong>{pesos(v.aprobado ?? v.monto)}</strong>
                      <Badge tone={v.estatus === "Pendiente" ? "warning" : /rechaz/i.test(v.estatus) ? "danger" : "success"}>{v.estatus}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <EmptyState title="Sin viáticos" description="Lo que se pida aquí queda ligado a este cliente y lo aprueba administración." />
          )}
        </div>
      ) : null}

      {pestana === "caja" ? <CajaDelCliente token={token!} clienteId={c.id} /> : null}

      {pestana === "datos" ? <AvisoDeApoyo de={[dePersonas]} /> : null}
      {pestana === "datos" ? <Datos token={token!} c={c} personas={personas} alTerminar={terminar} alBorrar={() => router.replace("/erp/servicios")} /> : null}
    </RecordPage>
  );
}

/** El adaptador se arma una vez por cliente: la caja guarda su estado (abierta, reloj) mientras no cambie. */
function CajaDelCliente({ token, clienteId }: { token: string; clienteId: number }) {
  const api = useMemo(() => cajaNexara(token, clienteId), [token, clienteId]);
  return <CajaFuerte api={api} />;
}

/* ─── Formularios ──────────────────────────────────────────────────────────── */

function useEnvio() {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function enviar<T>(fn: () => Promise<T>, siFalla: string): Promise<T | null> {
    setOcupado(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(mensajeError(e, siFalla));
      return null;
    } finally {
      setOcupado(false);
    }
  }
  return { error, ocupado, enviar };
}

function Botones({ ocupado, alCancelar, texto, listo = true }: { ocupado: boolean; alCancelar: () => void; texto: string; listo?: boolean }) {
  return (
    <div className={s.acciones}>
      <Button type="button" variant="ghost" onClick={alCancelar} disabled={ocupado}>
        Cancelar
      </Button>
      <Button type="submit" variant="primary" loading={ocupado} disabled={!listo}>
        {texto}
      </Button>
    </div>
  );
}

/** Sucursal nueva, o corregir una y marcarla sin servicio. */
function FormSucursal({
  token,
  clienteId,
  sucursal,
  alCancelar,
  alTerminar,
}: {
  token: string;
  clienteId: number;
  sucursal?: SucursalFila;
  alCancelar: () => void;
  alTerminar: (m: string) => void;
}) {
  const [f, setF] = useState({
    clave: sucursal?.clave ?? "",
    nombre: sucursal?.nombre ?? "",
    direccion: sucursal?.direccion ?? "",
    ciudad: sucursal?.ciudad ?? "",
    estado: sucursal?.estado ?? "",
    contactoNombre: sucursal?.contactoNombre ?? "",
    contactoTelefono: sucursal?.contactoTelefono ?? "",
  });
  const [activa, setActiva] = useState(sucursal?.activa ?? true);
  const { error, ocupado, enviar } = useEnvio();
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = await enviar(
      async () => {
        if (sucursal) await serviciosApi.editarSucursal(token, sucursal.id, { ...f, activa });
        else await serviciosApi.crearSucursal(token, clienteId, f);
        return true;
      },
      "No se pudo guardar la sucursal",
    );
    if (r) alTerminar(`Sucursal ${f.nombre} ${sucursal ? "guardada" : "agregada"}.`);
  }
  return (
    <form className={s.formulario} onSubmit={guardar}>
      <CardHead title={sucursal ? "Corregir sucursal" : "Nueva sucursal"} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <FieldGrid columns={3}>
        <Field label="Número" optional hint="Como la llama el cliente">
          <Input {...campo("clave")} maxLength={40} />
        </Field>
        <Field label="Nombre" required>
          <Input {...campo("nombre")} maxLength={160} required />
        </Field>
        <Field label="Ciudad" optional>
          <Input {...campo("ciudad")} maxLength={120} />
        </Field>
        <Field label="Dirección" optional fullWidth>
          <Input {...campo("direccion")} maxLength={260} />
        </Field>
        <Field label="Estado" optional>
          <Input {...campo("estado")} maxLength={80} />
        </Field>
        <Field label="Contacto" optional>
          <Input {...campo("contactoNombre")} maxLength={160} />
        </Field>
        <Field label="Teléfono" optional>
          <Input type="tel" {...campo("contactoTelefono")} maxLength={40} />
        </Field>
      </FieldGrid>
      {sucursal ? (
        <Checkbox
          checked={activa}
          onChange={(e) => setActiva(e.target.checked)}
          label="Con servicio"
        />
      ) : null}
      {!activa ? <p className={s.tenue}>Ya no se puede elegir al levantar un ticket y su acceso al portal se cierra. Lo anterior se conserva.</p> : null}
      <Botones ocupado={ocupado} alCancelar={alCancelar} texto={sucursal ? "Guardar" : "Agregar sucursal"} />
    </form>
  );
}

function FormViatico({
  token,
  clienteId,
  personas,
  alCancelar,
  alTerminar,
}: {
  token: string;
  clienteId: number;
  personas: Persona[];
  alCancelar: () => void;
  alTerminar: (m: string) => void;
}) {
  const [f, setF] = useState({ usuarioId: "", categoria: "COMBUSTIBLE", monto: "", motivo: "" });
  const [actividad, setActividad] = useState<ActividadElegida[]>([]);
  const { error, ocupado, enviar } = useEnvio();
  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = await enviar(
      () =>
        serviciosApi.crearViatico(token, {
          clienteId,
          usuarioId: f.usuarioId ? Number(f.usuarioId) : undefined,
          categoria: f.categoria,
          monto: Number(f.monto),
          motivo: f.motivo,
          actividadId: actividad[0]?.id,
        }),
      "No se pudo pedir el viático",
    );
    if (r) alTerminar("Viático pedido; queda pendiente de aprobar.");
  }
  return (
    <form className={s.formulario} onSubmit={guardar}>
      <CardHead title="Pedir viático" />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <ElegirActividad token={token} terminadas elegidas={actividad} onChange={setActividad} disabled={ocupado} />
      <FieldGrid columns={2}>
        <Field label="Para">
          <Select value={f.usuarioId} onChange={(e) => setF({ ...f, usuarioId: e.target.value })}>
            <option value="">Para mí</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Concepto">
          <Select value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>
            {CATEGORIAS_VIATICO.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Monto" required>
          <Input type="number" inputMode="decimal" min={1} step="0.01" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} required />
        </Field>
        <Field label="Motivo" optional>
          <Input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} maxLength={200} />
        </Field>
      </FieldGrid>
      <Botones ocupado={ocupado} alCancelar={alCancelar} texto="Pedir" listo={actividad.length > 0} />
    </form>
  );
}

function FormEstancia({
  token,
  clienteId,
  personas,
  alCancelar,
  alTerminar,
}: {
  token: string;
  clienteId: number;
  personas: Persona[];
  alCancelar: () => void;
  alTerminar: (m: string) => void;
}) {
  const [f, setF] = useState({ nombre: "", ciudad: "", desde: "", hasta: "", periodicidad: "DIARIO", montoPorPeriodo: "" });
  const [elegidas, setElegidas] = useState<number[]>([]);
  const [actividad, setActividad] = useState<ActividadElegida[]>([]);
  const { error, ocupado, enviar } = useEnvio();
  const dias = useMemo(() => {
    if (!f.desde || !f.hasta) return 0;
    const d = Math.round((Date.parse(f.hasta) - Date.parse(f.desde)) / 86400000) + 1;
    return d > 0 ? d : 0;
  }, [f.desde, f.hasta]);
  const periodos = f.periodicidad === "SEMANAL" ? Math.ceil(dias / 7) : dias;
  const porPersona = periodos * (Number(f.montoPorPeriodo) || 0);
  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = await enviar(
      () => serviciosApi.crearEstancia(token, clienteId, { ...f, montoPorPeriodo: Number(f.montoPorPeriodo), personas: elegidas, actividadId: actividad[0]?.id }),
      "No se pudo registrar la estancia",
    );
    if (r) alTerminar(`Estancia registrada: ${pesos(r.porPersona)} por persona, ${pesos(r.total)} en total.`);
  }
  return (
    <form className={s.formulario} onSubmit={guardar}>
      <CardHead title="Estancia foránea" subtitle="Genera un viático por persona por todo el periodo" />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <ElegirActividad token={token} terminadas elegidas={actividad} onChange={setActividad} disabled={ocupado} />
      <FieldGrid columns={3}>
        <Field label="Nombre" optional>
          <Input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Mantenimiento Monterrey" maxLength={160} />
        </Field>
        <Field label="Desde" required>
          <Input type="date" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} required />
        </Field>
        <Field label="Hasta" required>
          <Input type="date" value={f.hasta} min={f.desde} onChange={(e) => setF({ ...f, hasta: e.target.value })} required />
        </Field>
        <Field label="Ciudad" optional>
          <Input value={f.ciudad} onChange={(e) => setF({ ...f, ciudad: e.target.value })} maxLength={120} />
        </Field>
        <Field label="Se paga">
          <Select value={f.periodicidad} onChange={(e) => setF({ ...f, periodicidad: e.target.value })}>
            <option value="DIARIO">Por día</option>
            <option value="SEMANAL">Por semana</option>
          </Select>
        </Field>
        <Field label={f.periodicidad === "SEMANAL" ? "Monto por semana" : "Monto por día"} required>
          <Input
            type="number"
            inputMode="decimal"
            min={1}
            value={f.montoPorPeriodo}
            onChange={(e) => setF({ ...f, montoPorPeriodo: e.target.value })}
            required
          />
        </Field>
        <Field label="Quiénes van" fullWidth hint={dias ? `${dias} días · ${pesos(porPersona)} por persona · ${pesos(porPersona * elegidas.length)} en total` : undefined}>
          <div className={s.fila}>
            {personas.map((p) => {
              const si = elegidas.includes(p.id);
              return (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant={si ? "tonal" : "ghost"}
                  aria-pressed={si}
                  onClick={() => setElegidas(si ? elegidas.filter((x) => x !== p.id) : [...elegidas, p.id])}
                >
                  {p.nombre}
                </Button>
              );
            })}
          </div>
        </Field>
      </FieldGrid>
      <Botones ocupado={ocupado} alCancelar={alCancelar} texto="Registrar estancia" listo={actividad.length > 0} />
    </form>
  );
}

function Datos({
  token,
  c,
  personas,
  alTerminar,
  alBorrar,
}: {
  token: string;
  c: ClienteFicha;
  personas: Persona[];
  alTerminar: (m: string) => void;
  alBorrar: () => void;
}) {
  const [f, setF] = useState({
    nombre: c.nombre,
    prefijo: c.prefijo,
    razonSocial: c.razonSocial ?? "",
    rfc: c.rfc ?? "",
    contactoNombre: c.contactoNombre ?? "",
    contactoCorreo: c.contactoCorreo ?? "",
    contactoTelefono: c.contactoTelefono ?? "",
    encargadoId: c.encargado ? String(c.encargado.id) : "",
  });
  const { error, ocupado, enviar } = useEnvio();
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const archivado = Boolean(c.archivadoEn);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = await enviar(
      () => serviciosApi.editarCliente(token, c.id, { ...f, encargadoId: f.encargadoId ? Number(f.encargadoId) : null }),
      "No se pudieron guardar los datos",
    );
    if (r) alTerminar("Datos guardados.");
  }

  return (
    <div className={s.bloque}>
      <form className={s.formulario} onSubmit={guardar}>
        <CardHead title="Datos del cliente" />
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <FieldGrid columns={2}>
          <Field label="Nombre" required>
            <Input autoComplete="organization" {...campo("nombre")} maxLength={160} required disabled={archivado} />
          </Field>
          <Field label="Prefijo del folio" hint={c.ultimoFolio ? "Ya tiene tickets: no se puede cambiar" : undefined}>
            <Input {...campo("prefijo")} maxLength={6} disabled={archivado || c.ultimoFolio > 0} />
          </Field>
          <Field label="Encargado en Nexara">
            <Select {...campo("encargadoId")} disabled={archivado}>
              <option value="">Sin encargado</option>
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="RFC" optional>
            <Input {...campo("rfc")} maxLength={13} disabled={archivado} />
          </Field>
          <Field label="Razón social" optional fullWidth>
            <Input {...campo("razonSocial")} maxLength={220} disabled={archivado} />
          </Field>
          <Field label="Contacto" optional>
            <Input autoComplete="off" {...campo("contactoNombre")} maxLength={160} disabled={archivado} />
          </Field>
          <Field label="Correo del contacto" optional>
            <Input type="email" autoComplete="off" {...campo("contactoCorreo")} maxLength={200} disabled={archivado} />
          </Field>
          <Field label="Teléfono" optional>
            <Input type="tel" autoComplete="off" {...campo("contactoTelefono")} maxLength={40} disabled={archivado} />
          </Field>
        </FieldGrid>
        {!archivado ? (
          <div className={s.acciones}>
            <Button type="submit" variant="primary" loading={ocupado}>
              Guardar
            </Button>
          </div>
        ) : null}
      </form>

      {c.administraAccesos ? (
        <>
          {!archivado ? (
            <Card>
              <CardHead title="Acceso del cliente al portal" subtitle="Ve todas sus sucursales, levanta tickets y da el visto bueno" />
              <div className={s.accesoCliente}>
                {c.acceso.activo ? <EstadoAcceso acceso={c.acceso} /> : null}
                <FormAcceso acceso={c.acceso} guardar={(b) => serviciosApi.accesoCliente(token, c.id, b)} alTerminar={alTerminar} />
              </div>
            </Card>
          ) : null}
          <ZonaArchivo token={token} c={c} alTerminar={alTerminar} alBorrar={alBorrar} />
        </>
      ) : null}
    </div>
  );
}

function ZonaArchivo({ token, c, alTerminar, alBorrar }: { token: string; c: ClienteFicha; alTerminar: (m: string) => void; alBorrar: () => void }) {
  const { user: usuarioActual } = useUser();
  const puedeBorrar = puedeBorrarDefinitivo(usuarioActual);
  const { error, ocupado, enviar } = useEnvio();
  const archivado = Boolean(c.archivadoEn);
  return (
    <Card>
      <CardHead
        title={archivado ? "Cliente archivado" : "Archivar"}
        subtitle={
          archivado
            ? "Sus tickets y viáticos se conservan. Nadie de su lado puede entrar."
            : "Ya no se atiende: deja de salir en la lista y se le quita el acceso. Se conserva todo su historial."
        }
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
        {archivado ? (
          <Button variant="secondary" loading={ocupado} onClick={async () => (await enviar(() => serviciosApi.reactivar(token, c.id), "No se pudo reactivar")) && alTerminar("Cliente reactivado.")}>
            Reactivar
          </Button>
        ) : (
          <Button
            variant="danger-ghost"
            loading={ocupado}
            onClick={async () => {
              if (!window.confirm(`¿Archivar a ${c.nombre}? Se le quita el acceso al portal.`)) return;
              if (await enviar(() => serviciosApi.archivar(token, c.id), "No se pudo archivar")) alTerminar("Cliente archivado.");
            }}
          >
            Archivar cliente
          </Button>
        )}
        {c.ultimoFolio === 0 && puedeBorrar ? (
          <Button
            variant="danger"
            disabled={ocupado}
            onClick={async () => {
              if (!window.confirm(`¿Borrar a ${c.nombre}? Solo se puede porque no tiene tickets. No se puede deshacer.`)) return;
              if (await enviar(() => serviciosApi.borrar(token, c.id), "No se pudo borrar")) alBorrar();
            }}
          >
            Borrar
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
