"use client";

/**
 * Portal de servicio (14-12-2026): el cliente o su sucursal entra con su correo, ve sus tickets,
 * levanta uno nuevo y da el visto bueno cuando queda resuelto. Sesión propia (no es la de Nexara):
 * el token vive en este navegador y la API lo revisa en cada petición.
 */
import CheckCircleOutlined from "@mui/icons-material/CheckCircleOutlined";
import ConfirmationNumberOutlined from "@mui/icons-material/ConfirmationNumberOutlined";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Alert, Badge, Button, EmptyState, Field, Input, Select, SkeletonRows, Textarea } from "@/components/base";
import { apiRequest } from "@/lib/api-base";
import { LLAVE_PORTAL_SERVICIO } from "@/lib/entrada-cliente";
import { CATEGORIA_ETIQUETA, ESTADO_TONO, PRIORIDAD_ETIQUETA, cuando, type Categoria, type EstadoTicket, type Prioridad } from "@/lib/servicios-api";
import CajaFuerte from "@/components/servicios/CajaFuerte";
import { ImagenPortal } from "@/components/servicios/ArchivoPortal";
import SalaPortal, { type SalaPortalApi } from "@/components/servicios/SalaPortal";
import salaEstilos from "@/components/servicios/sala-portal.module.css";
import { BotonLlamarNexara } from "@/components/llamadas/LlamadaCliente";
import InvitacionesPortal from "@/components/llamadas/InvitacionesPortal";
import type { EntradaPortal, InvitacionPortal } from "@/lib/llamadas-api";
import type { CajaApi } from "@/lib/caja-fuerte";
import s from "./portal.module.css";

const LLAVE = LLAVE_PORTAL_SERVICIO;

type Yo = {
  tipo: "cliente" | "sucursal";
  cliente: { id: number; nombre: string };
  sucursal: { id: number; nombre: string; clave: string | null } | null;
  sucursales: Array<{ id: number; nombre: string; clave: string | null; ciudad: string | null }>;
  abiertos: number;
  proveedor: string;
};
type Fila = {
  id: number;
  folio: string;
  titulo: string;
  categoria: Categoria;
  prioridad: Prioridad;
  estado: EstadoTicket;
  estadoEtiqueta: string;
  sucursal: { nombre: string; clave: string | null } | null;
  atiende: { nombre: string } | null;
  creado: string;
};
type Detalle = Fila & {
  descripcion: string | null;
  resolucion: string | null;
  resueltoEn: string | null;
  calificacion: number | null;
  comentarioCliente: string | null;
  minutosEnSitio: number;
  evidencias: Array<{ id: number; momento: "ANTES" | "DESPUES"; url: string }>;
  eventos: Array<{ tipo: string; detalle: string | null; fecha: string }>;
  visitas: Array<{ id: number; persona: string; entrada: string; salida: string | null }>;
};

/** Lo que ve el cliente: sin palabras internas. */
const ESTADO_CLIENTE: Record<EstadoTicket, string> = {
  ABIERTO: "Recibido",
  ASIGNADO: "Técnico asignado",
  EN_SITIO: "Técnico en sitio",
  RESUELTO: "Resuelto · falta tu visto bueno",
  CERRADO: "Cerrado",
  CANCELADO: "Cancelado",
};
const EVENTO_CLIENTE: Record<string, string> = {
  LEVANTADO: "Levantado",
  ASIGNADO: "Técnico asignado",
  REASIGNADO: "Cambio de técnico",
  ENTRADA: "Llegó el técnico",
  SALIDA: "Salió el técnico",
  RESUELTO: "Resuelto",
  CERRADO_CLIENTE: "Diste el visto bueno",
  REABIERTO_CLIENTE: "Lo regresaste",
  CORRECCION: "Corregido",
  CERRAR: "Cerrado",
  REABRIR: "Reabierto",
  CANCELAR: "Cancelado",
};

async function llamar<T>(ruta: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await apiRequest(`/servicios/portal${ruta}`, { ...init, headers });
  const texto = await res.text();
  let cuerpo: unknown = null;
  try {
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    cuerpo = null;
  }
  if (!res.ok) {
    const m = (cuerpo as { message?: string | string[] } | null)?.message;
    const error = new Error(Array.isArray(m) ? m[0] : m || "No se pudo completar. Intenta de nuevo.");
    (error as Error & { status?: number }).status = res.status;
    throw error;
  }
  return cuerpo as T;
}

export default function PortalServicio() {
  const [token, setToken] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [yo, setYo] = useState<Yo | null>(null);
  const [vista, setVista] = useState<"lista" | "nuevo" | "caja" | "mensajes" | number>("lista");
  const [aviso, setAviso] = useState<string | null>(null);
  // Enlace del correo de recuperación: /servicio?caja=<ficha>. Se usa con la sesión del cliente iniciada.
  const [restablecer, setRestablecer] = useState<string | null>(null);

  useEffect(() => {
    try {
      setToken(window.localStorage.getItem(LLAVE));
    } catch {
      /* sin almacenamiento: pedirá entrar */
    }
    const caja = new URLSearchParams(window.location.search).get("caja");
    if (caja) {
      setRestablecer(caja);
      setVista("caja");
    }
    setListo(true);
  }, []);

  const salir = useCallback((motivo?: string) => {
    try {
      window.localStorage.removeItem(LLAVE);
    } catch {
      /* nada */
    }
    setToken(null);
    setYo(null);
    setVista((v) => (v === "caja" ? "caja" : "lista"));
    setAviso(motivo ?? null);
  }, []);

  useEffect(() => {
    if (!token) return;
    llamar<Yo>("/yo", token)
      .then(setYo)
      .catch((e: Error & { status?: number }) => (e.status === 401 ? salir(e.message) : setAviso(e.message)));
  }, [token, salir]);

  if (!listo) return null;
  if (!token) {
    return (
      <Entrar
        aviso={aviso}
        alEntrar={(t, y) => {
          try {
            window.localStorage.setItem(LLAVE, t);
          } catch {
            /* sesión solo en memoria */
          }
          setAviso(null);
          setYo(y);
          setToken(t);
        }}
      />
    );
  }

  const fallo = (e: unknown) => {
    const err = e as Error & { status?: number };
    if (err.status === 401) salir(err.message);
    return err.message;
  };

  return (
    <div className={vista === "caja" ? `${s.app} ${s.appAncha}` : s.app} data-ancho-propio>
      <header className={s.barra}>
        <div className={s.marca}>
          <Image src="/logo-nexara-platform.png" alt="" width={32} height={32} priority />
          <div className={s.barraQuien}>
            <strong>{yo?.sucursal ? yo.sucursal.nombre : yo?.cliente.nombre ?? " "}</strong>
            <span>{yo?.sucursal ? yo.cliente.nombre : `Servicio de ${yo?.proveedor ?? "NEXARA"}`}</span>
          </div>
        </div>
        <div className={s.barraAcciones}>
          <nav className={s.pestanas} aria-label="Secciones del portal">
            {(
              [
                ["lista", "Tickets"],
                ["mensajes", "Mensajes"],
                ["caja", "Caja fuerte"],
              ] as const
            ).map(([id, etiqueta]) => {
              const actual = id === "lista" ? vista !== "caja" && vista !== "mensajes" : vista === id;
              return (
                <button key={id} type="button" className={s.pestana} aria-current={actual ? "page" : undefined} onClick={() => setVista(id)}>
                  {etiqueta}
                </button>
              );
            })}
          </nav>
          <Button variant="ghost" onClick={() => salir()}>
            Salir
          </Button>
        </div>
      </header>
      <main className={s.cuerpo}>
        {aviso ? (
          <Alert tone="success" role="status" onDismiss={() => setAviso(null)}>
            {aviso}
          </Alert>
        ) : null}
        {yo?.tipo === "cliente" && token ? <InvitacionesDelCliente token={token} /> : null}
        {!yo ? (
          <SkeletonRows rows={5} />
        ) : vista === "caja" ? (
          <CajaPortal
            token={token}
            tipo={yo.tipo}
            fallo={fallo}
            restablecer={restablecer}
            alRestablecer={() => {
              setRestablecer(null);
              window.history.replaceState(null, "", window.location.pathname);
            }}
          />
        ) : vista === "mensajes" ? (
          <MensajesPortal token={token} esSucursal={yo.tipo === "sucursal"} fallo={fallo} />
        ) : vista === "lista" ? (
          <Lista token={token} yo={yo} fallo={fallo} abrir={setVista} />
        ) : vista === "nuevo" ? (
          <Nuevo
            token={token}
            yo={yo}
            fallo={fallo}
            alCancelar={() => setVista("lista")}
            alCrear={(r) => {
              setAviso(`Listo. Tu folio es ${r.folio}.`);
              setVista(r.id);
            }}
          />
        ) : (
          <DetallePortal token={token} id={vista} fallo={fallo} volver={() => setVista("lista")} avisar={setAviso} />
        )}
      </main>
    </div>
  );
}

/** Videollamadas a las que invitaron a la cuenta principal (18-12-2026): «Entrar» pasa directo a la sala. */
function InvitacionesDelCliente({ token }: { token: string }) {
  const ver = useCallback(() => llamar<{ invitaciones?: InvitacionPortal[] }>("/llamadas/estado", token), [token]);
  const entrar = useCallback(
    (codigo: string) => llamar<EntradaPortal>(`/llamadas/invitaciones/${encodeURIComponent(codigo)}/entrar`, token, { method: "POST" }),
    [token],
  );
  return <InvitacionesPortal ver={ver} entrar={entrar} />;
}

/** Mensajes con NEXARA: la sala del cliente vista desde el portal (`components/servicios/SalaPortal.tsx`). */
function MensajesPortal({ token, esSucursal, fallo }: { token: string; esSucursal: boolean; fallo: (e: unknown) => string }) {
  const api = useMemo<SalaPortalApi>(
    () => ({
      ver: (desde) => llamar(`/sala${desde ? `?desde=${desde}` : ""}`, token),
      escribir: (carrilId, texto) => llamar("/sala", token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ carrilId, texto }) }),
    }),
    [token],
  );
  // `fallo` cambia en cada render del padre; la sala solo necesita la última.
  const falloRef = useRef(fallo);
  falloRef.current = fallo;
  const falla = useCallback((e: unknown) => falloRef.current(e), []);
  // «Llamar a NEXARA» solo si las llamadas están encendidas: sin la respuesta del servidor (o apagadas), no se ofrece.
  const [llamadas, setLlamadas] = useState(false);
  useEffect(() => {
    let vivo = true;
    llamar<{ activas?: boolean; encendidas?: boolean }>("/llamadas/estado", token)
      .then((r) => vivo && setLlamadas(Boolean(r?.activas ?? r?.encendidas)))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [token]);
  return (
    <SalaPortal
      api={api}
      token={token}
      fallo={falla}
      esSucursal={esSucursal}
      accion={llamadas ? <BotonLlamarNexara token={token} className={salaEstilos.llamar} /> : null}
    />
  );
}

/** La caja fuerte vista desde el portal: el cliente ve todo lo suyo; cada sucursal, solo lo suyo. */
function CajaPortal({
  token,
  tipo,
  fallo,
  restablecer,
  alRestablecer,
}: {
  token: string;
  tipo: Yo["tipo"];
  fallo: (e: unknown) => string;
  restablecer: string | null;
  alRestablecer: () => void;
}) {
  const api = useMemo<CajaApi>(() => {
    // `fallo` cierra la sesión si venció; el mensaje sigue hacia la pantalla.
    const en = <T,>(p: Promise<T>) => p.catch((e: unknown) => Promise.reject(new Error(fallo(e))));
    const envia = <T,>(ruta: string, cuerpo: unknown, metodo = "POST") => en(llamar<T>(`/caja${ruta}`, token, { method: metodo, body: JSON.stringify(cuerpo) }));
    return {
      modo: tipo,
      vista: () => en(llamar("/caja", token)),
      bitacora: () => en(llamar("/caja/bitacora", token)),
      abrirPortal: (contrasena) => envia("/abrir", { contrasena }),
      configurar: tipo === "cliente" ? (b) => envia("/configurar", b) : undefined,
      recuperar: tipo === "cliente" ? () => envia("/recuperar", {}) : undefined,
      restablecer: tipo === "cliente" ? (b) => envia("/restablecer", b) : undefined,
      ver: (id, ficha) => envia(`/secretos/${id}/ver`, { ficha }),
      acceso: (b, ficha) => envia("/acceso", { ...b, ficha }, "PUT"),
      activar: (b, ficha) => envia("/activar", { ...b, ficha }),
      equipo: (b, ficha) => envia("/equipos", { ...b, ficha }),
      cambiarEquipo: (id, b, ficha) => envia(`/secretos/${id}`, { ...b, ficha }, "PATCH"),
      borrarEquipo: (id, ficha) => envia(`/secretos/${id}/borrar`, { ficha }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, tipo]);
  return <CajaFuerte api={api} tokenRestablecer={restablecer} alRestablecer={alRestablecer} />;
}

function Entrar({ aviso, alEntrar }: { aviso: string | null; alEntrar: (token: string, yo: Yo) => void }) {
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const r = await llamar<Yo & { token: string }>("/entrar", null, { method: "POST", body: JSON.stringify({ correo, contrasena }) });
      alEntrar(r.token, r);
    } catch (err) {
      setError((err as Error).message);
      setOcupado(false);
    }
  }

  return (
    <div className={s.entrada} data-ancho-propio>
      <section className={s.entradaArte} aria-hidden="true">
        <h2>Tus tickets de servicio, en un solo lugar.</h2>
        <ol className={s.pasos}>
          <li>
            <strong>Levantas el ticket</strong>
            <span>Dices qué falla y en qué sucursal.</span>
          </li>
          <li>
            <strong>Sigues al técnico</strong>
            <span>Ves quién va y a qué hora llegó.</span>
          </li>
          <li>
            <strong>Das el visto bueno</strong>
            <span>Con fotos de antes y después.</span>
          </li>
        </ol>
      </section>
      <section className={s.entradaForma}>
        <form className={s.caja} onSubmit={enviar}>
          <div className={s.marca}>
            <Image src="/logo-nexara-platform.png" alt="NEXARA" width={40} height={40} priority />
            <span>NEXARA Servicio</span>
          </div>
          <h1>Entrar</h1>
          {aviso ? <Alert tone="info">{aviso}</Alert> : null}
          {error ? <Alert tone="danger" role="alert">{error}</Alert> : null}
          <Field label="Correo">
            <Input type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required autoFocus />
          </Field>
          <Field label="Contraseña">
            <Input type="password" autoComplete="current-password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} required />
          </Field>
          <Button type="submit" variant="primary" size="lg" loading={ocupado}>
            Entrar
          </Button>
          <p className={s.tenue}>¿No tienes acceso? Pídelo a tu contacto en NEXARA.</p>
        </form>
      </section>
    </div>
  );
}

function Lista({ token, yo, fallo, abrir }: { token: string; yo: Yo; fallo: (e: unknown) => string; abrir: (v: "nuevo" | number) => void }) {
  const [verTerminados, setVerTerminados] = useState(false);
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFilas(null);
    llamar<Fila[]>(`/tickets?vista=${verTerminados ? "terminados" : "abiertos"}`, token)
      .then((f) => (setFilas(f), setError(null)))
      .catch((e) => setError(fallo(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, verTerminados]);

  const porRevisar = (filas ?? []).filter((f) => f.estado === "RESUELTO");

  return (
    <>
      <div className={s.encabezado}>
        <h1>{verTerminados ? "Tickets cerrados" : "Tus tickets"}</h1>
        <Button variant="primary" onClick={() => abrir("nuevo")}>
          Levantar ticket
        </Button>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {porRevisar.length && !verTerminados ? (
        <Alert tone="warning">
          {porRevisar.length === 1 ? "Un ticket espera tu visto bueno." : `${porRevisar.length} tickets esperan tu visto bueno.`}
        </Alert>
      ) : null}
      {filas === null && !error ? (
        <SkeletonRows rows={4} />
      ) : filas?.length ? (
        <ul className={s.tickets}>
          {filas.map((f) => (
            <li key={f.id}>
              <button type="button" className={s.ticket} onClick={() => abrir(f.id)}>
                <span className={s.ticketTexto}>
                  <strong>{f.titulo}</strong>
                  <span className={s.tenue}>
                    <span className={s.folio}>{f.folio}</span>
                    {yo.tipo === "cliente" && f.sucursal ? ` · ${f.sucursal.nombre}` : ""} · {cuando(f.creado)}
                  </span>
                </span>
                <Badge tone={ESTADO_TONO[f.estado]}>{ESTADO_CLIENTE[f.estado]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={s.panel}>
          <EmptyState
            titleAs="h2"
            tone={verTerminados ? "neutral" : "success"}
            icon={verTerminados ? <ConfirmationNumberOutlined /> : <CheckCircleOutlined />}
            title={verTerminados ? "Aún no hay tickets cerrados" : "No tienes tickets abiertos"}
            description={verTerminados ? "Aquí quedan los que ya diste por buenos." : "Si algo falla, levanta un ticket y te asignamos un técnico."}
          />
        </div>
      )}
      <div>
        <Button variant="ghost" size="sm" onClick={() => setVerTerminados((v) => !v)}>
          {verTerminados ? "Ver abiertos" : "Ver cerrados"}
        </Button>
      </div>
    </>
  );
}

function Nuevo({
  token,
  yo,
  fallo,
  alCancelar,
  alCrear,
}: {
  token: string;
  yo: Yo;
  fallo: (e: unknown) => string;
  alCancelar: () => void;
  alCrear: (r: { id: number; folio: string }) => void;
}) {
  const [f, setF] = useState({ sucursalId: "", titulo: "", descripcion: "", quien: "" });
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      alCrear(
        await llamar<{ id: number; folio: string }>("/tickets", token, {
          method: "POST",
          body: JSON.stringify({ ...f, sucursalId: f.sucursalId ? Number(f.sucursalId) : undefined }),
        }),
      );
    } catch (err) {
      setError(fallo(err));
      setOcupado(false);
    }
  }

  return (
    <form className={s.panel} onSubmit={enviar}>
      <h2>Levantar ticket</h2>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {yo.tipo === "cliente" && yo.sucursales.length ? (
        <Field label="Sucursal" required>
          <Select value={f.sucursalId} onChange={(e) => setF({ ...f, sucursalId: e.target.value })} required>
            <option value="">Elige la sucursal</option>
            {yo.sucursales.map((x) => (
              <option key={x.id} value={x.id}>
                {x.clave ? `${x.clave} · ` : ""}
                {x.nombre}
                {x.ciudad ? `, ${x.ciudad}` : ""}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="¿Qué falla?" required>
        <Input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="La caja 2 no enciende" maxLength={200} required />
      </Field>
      <Field label="Detalles" optional>
        <Textarea rows={4} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} maxLength={4000} placeholder="Desde cuándo, qué se ve, si afecta la venta…" />
      </Field>
      <Field label="Tu nombre" optional>
        <Input value={f.quien} onChange={(e) => setF({ ...f, quien: e.target.value })} maxLength={120} autoComplete="name" />
      </Field>
      <div className={s.acciones}>
        <Button type="button" variant="ghost" onClick={alCancelar} disabled={ocupado}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={ocupado}>
          Levantar ticket
        </Button>
      </div>
    </form>
  );
}

function DetallePortal({
  token,
  id,
  fallo,
  volver,
  avisar,
}: {
  token: string;
  id: number;
  fallo: (e: unknown) => string;
  volver: () => void;
  avisar: (m: string) => void;
}) {
  const [t, setT] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estrellas, setEstrellas] = useState(5);
  const [comentario, setComentario] = useState("");
  const [regresar, setRegresar] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => {
    llamar<Detalle>(`/tickets/${id}`, token)
      .then((d) => (setT(d), setError(null)))
      .catch((e) => setError(fallo(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, token]);
  useEffect(cargar, [cargar]);

  async function responder(conforme: boolean) {
    setOcupado(true);
    setError(null);
    try {
      await llamar(`/tickets/${id}/conformidad`, token, {
        method: "POST",
        body: JSON.stringify({ conforme, calificacion: estrellas, comentario }),
      });
      avisar(conforme ? "Gracias. El ticket quedó cerrado." : "Lo regresamos al técnico con tu comentario.");
      setComentario("");
      setRegresar(false);
      cargar();
    } catch (e) {
      setError(fallo(e));
    } finally {
      setOcupado(false);
    }
  }

  if (!t) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={5} />;

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" onClick={volver}>
          ← Mis tickets
        </Button>
      </div>
      <div className={s.encabezado}>
        <div className={s.ticketTexto}>
          <span className={s.tenue}>
            <span className={s.folio}>{t.folio}</span>
            {t.sucursal ? ` · ${t.sucursal.nombre}` : ""} · {CATEGORIA_ETIQUETA[t.categoria]} · {PRIORIDAD_ETIQUETA[t.prioridad]}
          </span>
          <h1>{t.titulo}</h1>
        </div>
        <Badge tone={ESTADO_TONO[t.estado]} size="md">
          {ESTADO_CLIENTE[t.estado]}
        </Badge>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {t.descripcion ? <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{t.descripcion}</p> : null}
      {t.atiende ? <p className={s.tenue} style={{ margin: 0 }}>Lo atiende {t.atiende.nombre}.</p> : null}

      {t.estado === "RESUELTO" ? (
        <div className={s.panel}>
          <h2>¿Quedó bien?</h2>
          {t.resolucion ? <p style={{ margin: 0 }}>{t.resolucion}</p> : null}
          {regresar ? (
            <Field label="¿Qué sigue mal?" required>
              <Textarea rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={600} />
            </Field>
          ) : (
            <>
              <div className={s.estrellas} role="group" aria-label="Calificación">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={s.estrella}
                    aria-pressed={n <= estrellas}
                    aria-label={`${n} de 5`}
                    onClick={() => setEstrellas(n)}
                  >
                    ★
                  </button>
                ))}
              </div>
              <Field label="Comentario" optional>
                <Input value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={600} />
              </Field>
            </>
          )}
          <div className={s.acciones}>
            {regresar ? (
              <>
                <Button variant="ghost" onClick={() => setRegresar(false)} disabled={ocupado}>
                  Atrás
                </Button>
                <Button variant="danger" onClick={() => void responder(false)} loading={ocupado} disabled={!comentario.trim()}>
                  Regresar al técnico
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={() => setRegresar(true)} disabled={ocupado}>
                  No, sigue fallando
                </Button>
                <Button variant="primary" onClick={() => void responder(true)} loading={ocupado}>
                  Sí, dar visto bueno
                </Button>
              </>
            )}
          </div>
        </div>
      ) : t.resolucion ? (
        <div className={s.panel}>
          <h2>Qué se hizo</h2>
          <p style={{ margin: 0 }}>{t.resolucion}</p>
          {t.calificacion ? <p className={s.tenue} style={{ margin: 0 }}>Tu calificación: {"★".repeat(t.calificacion)}</p> : null}
        </div>
      ) : null}

      {t.evidencias.length ? (
        <div className={s.panel}>
          <h2>Fotos</h2>
          <div className={s.fotos}>
            {t.evidencias.map((f) => (
              <ImagenPortal key={f.id} token={token} url={f.url} alt={`Foto de ${f.momento === "ANTES" ? "antes" : "después"}`} className={s.foto}>
                <span>{f.momento === "ANTES" ? "Antes" : "Después"}</span>
              </ImagenPortal>
            ))}
          </div>
        </div>
      ) : null}

      <div className={s.panel}>
        <h2>Seguimiento</h2>
        <ul className={s.historial}>
          {t.eventos.filter((e) => !e.tipo.startsWith("FOTO_")).map((e, i) => (
            <li key={i}>
              <strong>{EVENTO_CLIENTE[e.tipo] ?? "Actualización"}</strong> · <span className={s.tenue}>{cuando(e.fecha)}</span>
              {e.detalle && (e.tipo === "RESUELTO" || e.tipo.endsWith("_CLIENTE")) ? <div className={s.tenue}>{e.detalle}</div> : null}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
