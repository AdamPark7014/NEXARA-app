"use client";

/**
 * Caja fuerte de un cliente de servicio (16-12-2026). La misma pantalla sirve a Nexara (ERP), a la cuenta del
 * cliente y a cada sucursal (portal): cambia solo el adaptador `api`, y lo que el adaptador no trae no se ofrece.
 *
 * Cerrada, se ve qué hay (sucursales, equipos, quién cambió qué) pero ninguna contraseña. Abierta, dura 5 minutos
 * con su reloj a la vista; cada contraseña que se ve queda en la bitácora, que el cliente también ve. Las
 * contraseñas nuevas las genera el sistema; la IA solo ordena la lista del alta y todo se revisa antes de guardar.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import Presencia from "@/components/asistente/Presencia";
import { cuando } from "@/lib/servicios-api";
import {
  ACCION_CAJA,
  iniciales,
  reloj,
  type CajaApi,
  type EventoCaja,
  type Ficha,
  type FilaAlta,
  type SecretoPublico,
  type VistaCaja,
} from "@/lib/caja-fuerte";
import s from "./caja.module.css";

/** Máscara de una contraseña tapada (fuera de la línea para que el chequeo de secretos no la confunda). */
const OCULTA = "•".repeat(8);

const DURACION_MS = 5 * 60_000;
const VISIBLE_MS = 30_000;

type Revelado = { contrasena: string; hasta: number };
type Sucursal = VistaCaja["sucursales"][number];

const mensaje = (e: unknown, porOmision: string) => (e instanceof Error && e.message ? e.message : porOmision);

export default function CajaFuerte({ api, tokenRestablecer, alRestablecer }: { api: CajaApi; tokenRestablecer?: string | null; alRestablecer?: () => void }) {
  const [vista, setVista] = useState<VistaCaja | null>(null);
  const [eventos, setEventos] = useState<EventoCaja[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<ReactNode>(null);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const [revelados, setRevelados] = useState<Record<number, Revelado>>({});
  const [abriendo, setAbriendo] = useState(false);
  const [nivel, setNivel] = useState<"cuenta" | "sucursales">(api.modo === "sucursal" ? "sucursales" : "sucursales");
  const [busqueda, setBusqueda] = useState("");
  const cerraduraRef = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    try {
      const [v, b] = await Promise.all([api.vista(), api.bitacora()]);
      setVista(v);
      setEventos(b);
      setError(null);
    } catch (e) {
      setError(mensaje(e, "No se pudo cargar la caja fuerte."));
    }
  }, [api]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Reloj: solo corre con la caja abierta o con algo a la vista.
  const corriendo = Boolean(ficha) || Object.keys(revelados).length > 0;
  useEffect(() => {
    if (!corriendo) return;
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [corriendo]);

  const abierta = Boolean(ficha && ficha.venceEn > ahora);
  useEffect(() => {
    if (ficha && ficha.venceEn <= ahora) {
      setFicha(null);
      setRevelados({});
      setAviso("La caja se cerró sola.");
    }
    setRevelados((r) => {
      const vivos = Object.entries(r).filter(([, v]) => v.hasta > ahora);
      return vivos.length === Object.keys(r).length ? r : Object.fromEntries(vivos);
    });
  }, [ahora, ficha]);

  const cerrar = () => {
    setFicha(null);
    setRevelados({});
  };

  /** Corre una acción que pide la caja abierta; si está cerrada, abre la cerradura. */
  const conCaja = useCallback(
    async <T,>(accion: (f: string) => Promise<T>, error: string): Promise<T | null> => {
      if (!ficha || ficha.venceEn <= Date.now()) {
        setAbriendo(true);
        window.setTimeout(() => cerraduraRef.current?.querySelector("input")?.focus(), 50);
        return null;
      }
      try {
        setError(null);
        return await accion(ficha.ficha);
      } catch (e) {
        const m = mensaje(e, error);
        if (/se cerró/i.test(m)) cerrar();
        setError(m);
        return null;
      }
    },
    [ficha],
  );

  const ver = async (sec: SecretoPublico) => {
    if (revelados[sec.id]) {
      setRevelados((r) => {
        const { [sec.id]: _fuera, ...resto } = r;
        return resto;
      });
      return;
    }
    const r = await conCaja((f) => api.ver(sec.id, f), "No se pudo ver esa contraseña.");
    if (r) {
      setRevelados((x) => ({ ...x, [sec.id]: { contrasena: r.contrasena, hasta: Date.now() + VISIBLE_MS } }));
      setAhora(Date.now());
      void api.bitacora().then(setEventos).catch(() => undefined);
    }
  };

  const nueva = (etiqueta: string, contrasena?: string) => {
    if (!contrasena) return setAviso(`${etiqueta}: guardado.`);
    setAviso(<NuevaContrasena etiqueta={etiqueta} contrasena={contrasena} />);
  };

  const sucursales = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = vista?.sucursales ?? [];
    if (!q) return lista;
    return lista.filter((x) =>
      [x.clave, x.nombre, x.ciudad, x.acceso.correo, ...x.secretos.map((y) => y.etiqueta)].some((t) => (t ?? "").toLowerCase().includes(q)),
    );
  }, [vista, busqueda]);

  if (error && !vista) return <div className={s.caja}><p className={s.error} role="alert">{error}</p></div>;
  if (!vista) return <div className={s.caja} aria-busy="true"><div className={s.cargando} /></div>;

  const totalSecretos = vista.cliente.secretos.length + vista.sucursales.reduce((n, x) => n + x.secretos.length, 0);
  const puedeAbrir = api.modo !== "nexara" || vista.puedeAbrir !== false;
  const sinLlave = vista.llaveLista === false;
  const mandaEnSucursales = api.modo !== "sucursal";
  const necesitaConfigurar = api.modo === "cliente" && !vista.configurada;

  return (
    <div className={s.caja}>
      <div className={s.principal}>
        <header className={s.cabeza}>
          <span className={s.sello} aria-hidden>
            {iniciales(vista.cliente.nombre)}
          </span>
          <div className={s.cabezaTexto}>
            <h2 className={s.titulo}>
              Caja fuerte · {api.modo === "sucursal" && vista.sucursales[0] ? vista.sucursales[0].nombre : vista.cliente.nombre}
            </h2>
            <span className={s.tenue}>
              {api.modo === "sucursal" ? `Sucursal de ${vista.cliente.nombre}` : `${vista.sucursales.length} sucursales`} · {totalSecretos}{" "}
              {totalSecretos === 1 ? "contraseña" : "contraseñas"}
            </span>
          </div>
        </header>

        {tokenRestablecer && api.restablecer ? (
          <Restablecer api={api} token={tokenRestablecer} alTerminar={(m) => (setAviso(m), alRestablecer?.(), void cargar())} />
        ) : null}

        {sinLlave ? (
          <p className={s.alerta} role="status">
            La caja fuerte aún no tiene su llave en el servidor. Puedes dar accesos, pero no ver contraseñas guardadas.
          </p>
        ) : null}

        <Estado
          abierta={abierta}
          restante={ficha ? ficha.venceEn - ahora : 0}
          puedeAbrir={puedeAbrir && !sinLlave}
          modo={api.modo}
          alAbrir={() => setAbriendo(true)}
          alCerrar={cerrar}
        />

        {!abierta && (abriendo || necesitaConfigurar) && puedeAbrir && !sinLlave ? (
          <div ref={cerraduraRef}>
            {necesitaConfigurar ? (
              <Configurar api={api} alTerminar={() => (setAviso("Listo. Tu caja fuerte tiene contraseña de administración."), void cargar())} />
            ) : (
              <Cerradura api={api} alAbrir={(f) => (setFicha(f), setAhora(Date.now()), setAbriendo(false), void cargar())} alCancelar={() => setAbriendo(false)} />
            )}
          </div>
        ) : null}

        {aviso ? (
          <div className={s.aviso} role="status">
            <div>{aviso}</div>
            <button type="button" className={s.botonFantasma} onClick={() => setAviso(null)} aria-label="Cerrar aviso">
              ✕
            </button>
          </div>
        ) : null}
        {error ? (
          <p className={s.error} role="alert">
            {error}
          </p>
        ) : null}

        {api.modo !== "sucursal" ? (
          <div className={s.herramientas}>
            <div role="tablist" aria-label="Qué ver" className={s.segmento}>
              <button role="tab" type="button" aria-selected={nivel === "cuenta"} onClick={() => setNivel("cuenta")}>
                Cuenta del cliente
              </button>
              <button role="tab" type="button" aria-selected={nivel === "sucursales"} onClick={() => setNivel("sucursales")}>
                Sucursales · {vista.sucursales.length}
              </button>
            </div>
            {nivel === "sucursales" ? (
              <input
                className={s.buscar}
                type="search"
                aria-label="Buscar sucursal, ciudad o equipo"
                placeholder="Buscar sucursal, ciudad o equipo"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            ) : null}
          </div>
        ) : null}

        {nivel === "cuenta" && api.modo !== "sucursal" ? (
          <article className={s.tarjeta}>
            <div className={s.tarjetaCabeza}>
              <b>Cuenta de {vista.cliente.nombre}</b>
              <span className={s.flex} />
              <Pastilla activa={vista.cliente.acceso.encendido} />
              {api.modo === "nexara" ? (
                <Interruptor
                  activo={vista.cliente.acceso.encendido}
                  etiqueta={`Acceso de ${vista.cliente.nombre} y sus sucursales`}
                  alCambiar={async (v) => {
                    const r = await conCaja((f) => api.activar({ sucursalId: null, activo: v }, f), "No se pudo cambiar el acceso.");
                    if (r) void cargar();
                  }}
                />
              ) : null}
            </div>
            <p className={s.tenue}>Ve todas sus sucursales, levanta tickets y administra esta caja. Si apagas su acceso, se apaga también el de sus sucursales.</p>
            <Secretos
              secretos={vista.cliente.secretos}
              revelados={revelados}
              ahora={ahora}
              alVer={ver}
              alGenerar={async (sec) => {
                const r =
                  sec.tipo === "PORTAL"
                    ? await conCaja((f) => api.acceso({ sucursalId: null }, f), "No se pudo cambiar la contraseña.")
                    : await conCaja((f) => api.cambiarEquipo(sec.id, { generar: true }, f), "No se pudo cambiar la contraseña.");
                if (r) (nueva(sec.etiqueta, r.contrasena), void cargar());
              }}
              alBorrar={async (sec) => {
                const r = await conCaja((f) => api.borrarEquipo(sec.id, f), "No se pudo borrar.");
                if (r) (setAviso(`${sec.etiqueta}: borrado.`), void cargar());
              }}
              puedeGenerarAcceso={api.modo === "nexara"}
            />
            <NuevoEquipo sucursalId={null} guardar={(b) => conCaja((f) => api.equipo(b, f), "No se pudo guardar.")} alGuardar={(e) => (nueva(e), void cargar())} />
          </article>
        ) : (
          <div className={s.rejilla}>
            {sucursales.map((su) => (
              <TarjetaSucursal
                key={su.id}
                su={su}
                api={api}
                mandaEnSucursales={mandaEnSucursales}
                revelados={revelados}
                ahora={ahora}
                alVer={ver}
                conCaja={conCaja}
                nueva={nueva}
                recargar={() => void cargar()}
              />
            ))}
            {sucursales.length === 0 ? <p className={s.tenue}>{busqueda ? "Nada coincide con la búsqueda." : "Aún no hay sucursales."}</p> : null}
          </div>
        )}

        <div className={s.leyenda}>
          <span>
            <b className={s.ambar}>Sucursal</b> ve y cambia lo suyo
          </span>
          <span>
            <b className={s.cian}>Cliente</b> ve todo lo suyo, activa, desactiva y cambia
          </span>
          <span>
            <b className={s.teal}>Nexara</b> ve todo y activa o desactiva al cliente entero
          </span>
        </div>
      </div>

      <aside className={s.lateral}>
        {api.modo === "nexara" && api.altaPrevia && api.alta ? (
          <AltaConIA api={api} conCaja={conCaja} alGuardar={(m) => (setAviso(m), void cargar())} />
        ) : null}
        <Bitacora eventos={eventos} sucursales={vista.sucursales} />
        {api.modo === "nexara" ? (
          <section className={s.tarjeta}>
            <h3 className={s.subtitulo}>Quién de Nexara la abre</h3>
            <span className={s.texto}>Christian (CEO), Getsemaní, Adam y quien lleva la cuenta.</span>
            <span className={s.tenue}>
              Cifrada (AES-256) con una llave fuera de la base. Técnicos y soporte no la abren. Para abrirla: tu contraseña y un código a tu correo.
            </span>
          </section>
        ) : api.modo === "cliente" && api.recuperar && vista.configurada ? (
          <Recuperar api={api} alTerminar={(m) => setAviso(m)} />
        ) : null}
      </aside>
    </div>
  );
}

// ── Estado (cerrada / abierta con reloj) ──────────────────────────────────────

function Estado({
  abierta,
  restante,
  puedeAbrir,
  modo,
  alAbrir,
  alCerrar,
}: {
  abierta: boolean;
  restante: number;
  puedeAbrir: boolean;
  modo: CajaApi["modo"];
  alAbrir: () => void;
  alCerrar: () => void;
}) {
  const pct = abierta ? Math.max(0, Math.min(100, (restante / DURACION_MS) * 100)) : 0;
  const como =
    modo === "nexara"
      ? "Para ver contraseñas, abre la caja con tu contraseña y un código que te llega por correo."
      : modo === "cliente"
        ? "Con la contraseña de administración de tu caja."
        : "Con la contraseña con la que entras.";
  return (
    <section className={abierta ? `${s.estado} ${s.estadoAbierta}` : s.estado} aria-live="polite">
      <span className={s.anillo} style={{ ["--pct" as string]: `${pct}%` }} aria-hidden>
        <span className={s.anilloCentro}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <rect x="4" y="10" width="16" height="11" rx="2" />
            {abierta ? <path d="M8 10V7a4 4 0 0 1 7.5-1.9" /> : <path d="M8 10V7a4 4 0 0 1 8 0v3" />}
          </svg>
        </span>
      </span>
      <div className={s.estadoTexto}>
        <span className={s.estadoTitulo}>
          {abierta ? (
            <>
              Abierta · se cierra sola en <span className={s.mono}>{reloj(restante)}</span>
            </>
          ) : (
            "Cerrada"
          )}
        </span>
        <span className={s.texto}>
          {abierta
            ? "Cada contraseña que se ve queda en la bitácora, y el cliente la ve."
            : puedeAbrir
              ? `Se ve qué hay, pero ninguna contraseña. ${como}`
              : "Solo la abren dirección y quien lleva la cuenta de este cliente."}
        </span>
      </div>
      {abierta ? (
        <button type="button" className={s.botonSecundario} onClick={alCerrar}>
          Cerrar ya
        </button>
      ) : puedeAbrir ? (
        <button type="button" className={s.botonSecundario} onClick={alAbrir}>
          Abrir caja
        </button>
      ) : null}
    </section>
  );
}

function Cerradura({ api, alAbrir, alCancelar }: { api: CajaApi; alAbrir: (f: Ficha) => void; alCancelar: () => void }) {
  const [paso, setPaso] = useState<"contrasena" | "codigo">("contrasena");
  const [valor, setValor] = useState("");
  const [destino, setDestino] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      if (api.modo === "nexara") {
        if (paso === "contrasena") {
          const r = await api.pedirCodigo!(valor);
          setDestino(r.enviadoA + (r.desarrollo ? " (modo prueba: el código está en el registro del servidor)" : ""));
          setPaso("codigo");
          setValor("");
        } else {
          alAbrir(await api.confirmarCodigo!(valor));
        }
      } else {
        alAbrir(await api.abrirPortal!(valor));
      }
    } catch (err) {
      setError(mensaje(err, "No se pudo abrir."));
    } finally {
      setOcupado(false);
    }
  }

  const etiqueta =
    paso === "codigo"
      ? `Código que llegó a ${destino}`
      : api.modo === "nexara"
        ? "Tu contraseña de la plataforma"
        : api.modo === "cliente"
          ? "Contraseña de administración de la caja"
          : "Tu contraseña de entrada";

  return (
    <form className={s.cerradura} onSubmit={enviar}>
      <label className={s.campo}>
        <span>{etiqueta}</span>
        <input
          className={paso === "codigo" ? `${s.entrada} ${s.mono} ${s.codigo}` : s.entrada}
          type={paso === "codigo" ? "text" : "password"}
          inputMode={paso === "codigo" ? "numeric" : undefined}
          autoComplete={paso === "codigo" ? "one-time-code" : "current-password"}
          maxLength={paso === "codigo" ? 6 : 120}
          value={valor}
          onChange={(e) => setValor(paso === "codigo" ? e.target.value.replace(/\D/g, "") : e.target.value)}
          autoFocus
          required
        />
      </label>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={s.acciones}>
        <button type="button" className={s.botonFantasma} onClick={alCancelar}>
          Cancelar
        </button>
        <button type="submit" className={s.botonPrimario} disabled={ocupado || !valor}>
          {ocupado ? "Un momento…" : api.modo === "nexara" && paso === "contrasena" ? "Mandarme el código" : "Abrir 5 minutos"}
        </button>
      </div>
    </form>
  );
}

function Configurar({ api, alTerminar }: { api: CajaApi; alTerminar: () => void }) {
  const [b, setB] = useState({ contrasenaPortal: "", nueva: "", repetir: "", correo: "" });
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const campo = (k: keyof typeof b) => ({ value: b[k], onChange: (e: { target: { value: string } }) => setB((x) => ({ ...x, [k]: e.target.value })) });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (b.nueva !== b.repetir) return setError("Las dos contraseñas nuevas no son iguales.");
    setOcupado(true);
    setError(null);
    try {
      await api.configurar!({ contrasenaPortal: b.contrasenaPortal, nueva: b.nueva, correo: b.correo });
      alTerminar();
    } catch (err) {
      setError(mensaje(err, "No se pudo guardar."));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form className={s.cerradura} onSubmit={enviar}>
      <h3 className={s.subtitulo}>Ponle contraseña a tu caja</h3>
      <p className={s.texto}>
        Es distinta a la de entrar al portal: la pide cada vez que alguien quiera ver una contraseña. Si la olvidas, te mandamos un enlace al correo que
        escribas aquí; nunca mandamos contraseñas por correo.
      </p>
      <div className={s.dosColumnas}>
        <label className={s.campo}>
          <span>Tu contraseña de entrada</span>
          <input className={s.entrada} type="password" autoComplete="current-password" required {...campo("contrasenaPortal")} />
        </label>
        <label className={s.campo}>
          <span>Correo para recuperarla</span>
          <input className={s.entrada} type="email" autoComplete="email" required {...campo("correo")} />
        </label>
        <label className={s.campo}>
          <span>Contraseña de la caja (10+, letras y números)</span>
          <input className={s.entrada} type="password" autoComplete="new-password" minLength={10} required {...campo("nueva")} />
        </label>
        <label className={s.campo}>
          <span>Repítela</span>
          <input className={s.entrada} type="password" autoComplete="new-password" minLength={10} required {...campo("repetir")} />
        </label>
      </div>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={s.acciones}>
        <button type="submit" className={s.botonPrimario} disabled={ocupado}>
          {ocupado ? "Guardando…" : "Guardar contraseña de la caja"}
        </button>
      </div>
    </form>
  );
}

function Restablecer({ api, token, alTerminar }: { api: CajaApi; token: string; alTerminar: (m: string) => void }) {
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (nueva !== repetir) return setError("Las dos contraseñas no son iguales.");
    setOcupado(true);
    setError(null);
    try {
      await api.restablecer!({ token, nueva });
      alTerminar("Listo. Tu caja fuerte tiene contraseña nueva.");
    } catch (err) {
      setError(mensaje(err, "No se pudo restablecer."));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <form className={s.cerradura} onSubmit={enviar}>
      <h3 className={s.subtitulo}>Pon una contraseña nueva para tu caja</h3>
      <div className={s.dosColumnas}>
        <label className={s.campo}>
          <span>Contraseña nueva (10+, letras y números)</span>
          <input className={s.entrada} type="password" autoComplete="new-password" minLength={10} required value={nueva} onChange={(e) => setNueva(e.target.value)} />
        </label>
        <label className={s.campo}>
          <span>Repítela</span>
          <input className={s.entrada} type="password" autoComplete="new-password" minLength={10} required value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        </label>
      </div>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={s.acciones}>
        <button type="submit" className={s.botonPrimario} disabled={ocupado}>
          {ocupado ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}

function Recuperar({ api, alTerminar }: { api: CajaApi; alTerminar: (m: string) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className={s.tarjeta}>
      <h3 className={s.subtitulo}>¿Olvidaste la contraseña de la caja?</h3>
      <span className={s.tenue}>Te mandamos un enlace a tu correo de recuperación para poner otra. Vence en 30 minutos.</span>
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
        <button
          type="button"
          className={s.botonSecundario}
          disabled={ocupado}
          onClick={async () => {
            setOcupado(true);
            setError(null);
            try {
              const r = await api.recuperar!();
              alTerminar(`Te mandamos el enlace a ${r.enviadoA}.`);
            } catch (e) {
              setError(mensaje(e, "No se pudo mandar el enlace."));
            } finally {
              setOcupado(false);
            }
          }}
        >
          Mandarme el enlace
        </button>
      </div>
    </section>
  );
}

// ── Tarjetas y filas ─────────────────────────────────────────────────────────

type ConCaja = <T>(accion: (f: string) => Promise<T>, error: string) => Promise<T | null>;

function TarjetaSucursal({
  su,
  api,
  mandaEnSucursales,
  revelados,
  ahora,
  alVer,
  conCaja,
  nueva,
  recargar,
}: {
  su: Sucursal;
  api: CajaApi;
  mandaEnSucursales: boolean;
  revelados: Record<number, Revelado>;
  ahora: number;
  alVer: (sec: SecretoPublico) => void;
  conCaja: ConCaja;
  nueva: (etiqueta: string, contrasena?: string) => void;
  recargar: () => void;
}) {
  const [dandoAcceso, setDandoAcceso] = useState(false);
  const [correo, setCorreo] = useState(su.acceso.correo ?? "");
  const encendida = su.activa && su.acceso.encendido;
  const ultimo = [...su.secretos].sort((a, b) => b.cambiadoEn.localeCompare(a.cambiadoEn))[0];
  const conRevelado = su.secretos.some((x) => revelados[x.id]);
  const tienePortal = su.secretos.some((x) => x.tipo === "PORTAL");
  const pie = !su.activa
    ? "Sucursal inactiva: nadie de la sucursal puede entrar."
    : !su.acceso.encendido
      ? "Acceso apagado: nadie de la sucursal puede entrar; sus contraseñas se conservan."
      : ultimo
        ? `${ultimo.cambiadoPor === "NEXARA" ? "Nexara" : (ultimo.cambiadoPorNombre ?? "El cliente")} cambió ${ultimo.etiqueta.toLowerCase()} ${cuando(ultimo.cambiadoEn)}`
        : null;

  return (
    <article className={`${s.tarjeta} ${conRevelado ? s.tarjetaViva : ""} ${encendida ? "" : s.tarjetaApagada}`}>
      <div className={s.tarjetaCabeza}>
        <b className={s.nombre}>
          {su.clave ? <span className={s.clave}>{su.clave}</span> : null}
          {su.nombre}
        </b>
        <span className={s.flex} />
        <Pastilla activa={encendida} baja={!su.activa} />
        {mandaEnSucursales && su.activa ? (
          <Interruptor
            activo={su.acceso.encendido}
            etiqueta={`Acceso de ${su.nombre}`}
            alCambiar={async (v) => {
              const r = await conCaja((f) => api.activar({ sucursalId: su.id, activo: v }, f), "No se pudo cambiar el acceso.");
              if (r) recargar();
            }}
          />
        ) : null}
      </div>
      {su.ciudad ? <span className={s.tenue}>{su.ciudad}</span> : null}

      {!tienePortal && su.acceso.correo ? (
        <div className={s.secretoAcceso}>
          <span className={s.tenue}>Acceso · {su.acceso.correo}</span>
          <span className={s.tenue}>Su contraseña se dio antes de la caja: genera una nueva para guardarla aquí.</span>
        </div>
      ) : null}

      <Secretos
        secretos={su.secretos}
        revelados={revelados}
        ahora={ahora}
        alVer={alVer}
        alGenerar={async (sec) => {
          const r =
            sec.tipo === "PORTAL"
              ? await conCaja((f) => api.acceso({ sucursalId: su.id }, f), "No se pudo cambiar la contraseña.")
              : await conCaja((f) => api.cambiarEquipo(sec.id, { generar: true }, f), "No se pudo cambiar la contraseña.");
          if (r) (nueva(`${su.nombre} · ${sec.etiqueta}`, r.contrasena), recargar());
        }}
        alBorrar={async (sec) => {
          const r = await conCaja((f) => api.borrarEquipo(sec.id, f), "No se pudo borrar.");
          if (r) recargar();
        }}
        puedeGenerarAcceso
      />

      {mandaEnSucursales && su.activa && (!tienePortal || dandoAcceso) ? (
        dandoAcceso ? (
          <form
            className={s.miniForma}
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await conCaja((f) => api.acceso({ sucursalId: su.id, correo }, f), "No se pudo dar el acceso.");
              if (r) (setDandoAcceso(false), nueva(`${su.nombre} · acceso ${r.correo}`, r.contrasena), recargar());
            }}
          >
            <input className={s.entrada} type="email" placeholder="correo de la sucursal" aria-label={`Correo de ${su.nombre}`} value={correo} onChange={(e) => setCorreo(e.target.value)} required />
            <button type="submit" className={s.botonPrimario}>
              Dar acceso
            </button>
            <button type="button" className={s.botonFantasma} onClick={() => setDandoAcceso(false)}>
              Cancelar
            </button>
          </form>
        ) : (
          <button type="button" className={s.enlace} onClick={() => setDandoAcceso(true)}>
            {su.acceso.correo ? "Generar contraseña de entrada" : "Dar acceso al portal"}
          </button>
        )
      ) : null}

      <NuevoEquipo sucursalId={su.id} guardar={(b) => conCaja((f) => api.equipo(b, f), "No se pudo guardar.")} alGuardar={(e) => (nueva(`${su.nombre} · ${e}`), recargar())} />

      {pie ? <span className={s.pie}>{pie}</span> : null}
    </article>
  );
}

function Secretos({
  secretos,
  revelados,
  ahora,
  alVer,
  alGenerar,
  alBorrar,
  puedeGenerarAcceso,
}: {
  secretos: SecretoPublico[];
  revelados: Record<number, Revelado>;
  ahora: number;
  alVer: (sec: SecretoPublico) => void;
  alGenerar: (sec: SecretoPublico) => void;
  alBorrar: (sec: SecretoPublico) => void;
  puedeGenerarAcceso: boolean;
}) {
  if (!secretos.length) return null;
  return (
    <ul className={s.secretos}>
      {secretos.map((sec) => {
        const r = revelados[sec.id];
        return (
          <li key={sec.id} className={sec.tipo === "PORTAL" ? s.secretoAcceso : s.secreto}>
            <div className={s.secretoLinea}>
              <span className={s.secretoNombre}>
                {sec.tipo === "PORTAL" ? "Acceso al portal" : sec.etiqueta}
                {sec.usuario ? <span className={s.secretoUsuario}>{sec.usuario}</span> : null}
              </span>
              <span className={r ? `${s.mono} ${s.valorVisible}` : `${s.mono} ${s.valorOculto}`} aria-live="polite">
                {r ? r.contrasena : OCULTA}
              </span>
            </div>
            <div className={s.secretoAcciones}>
              <button type="button" className={s.iconoBoton} onClick={() => alVer(sec)} aria-label={r ? `Ocultar ${sec.etiqueta}` : `Ver ${sec.etiqueta}`} title={r ? "Ocultar" : "Ver"}>
                {r ? <OjoCerrado /> : <Ojo />}
              </button>
              {r ? (
                <>
                  <Copiar valor={r.contrasena} etiqueta={sec.etiqueta} />
                  <span className={s.tenue}>{Math.max(0, Math.ceil((r.hasta - ahora) / 1000))} s</span>
                </>
              ) : null}
              <span className={s.flex} />
              {sec.tipo === "EQUIPO" || puedeGenerarAcceso ? (
                <Confirmar etiqueta="Generar nueva" pregunta={`¿Cambiar la contraseña de ${sec.etiqueta}? La anterior deja de servir.`} alConfirmar={() => alGenerar(sec)} />
              ) : null}
              {sec.tipo === "EQUIPO" ? <Confirmar etiqueta="Borrar" peligro pregunta={`¿Borrar ${sec.etiqueta} de la caja?`} alConfirmar={() => alBorrar(sec)} /> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function NuevoEquipo({
  sucursalId,
  guardar,
  alGuardar,
}: {
  sucursalId: number | null;
  guardar: (b: { sucursalId: number | null; etiqueta: string; usuario?: string; contrasena?: string; generar?: boolean }) => Promise<unknown>;
  alGuardar: (etiqueta: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [b, setB] = useState({ etiqueta: "", usuario: "", contrasena: "" });
  if (!abierto)
    return (
      <button type="button" className={s.enlace} onClick={() => setAbierto(true)}>
        + Equipo (DVR, wifi, acceso…)
      </button>
    );
  return (
    <form
      className={s.miniForma}
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await guardar({ sucursalId, etiqueta: b.etiqueta, usuario: b.usuario || undefined, contrasena: b.contrasena || undefined, generar: !b.contrasena });
        if (r) (setAbierto(false), alGuardar(b.etiqueta), setB({ etiqueta: "", usuario: "", contrasena: "" }));
      }}
    >
      <input className={s.entrada} placeholder="Equipo (NVR planta baja)" aria-label="Equipo" required value={b.etiqueta} onChange={(e) => setB({ ...b, etiqueta: e.target.value })} />
      <input className={s.entrada} placeholder="Usuario" aria-label="Usuario del equipo" value={b.usuario} onChange={(e) => setB({ ...b, usuario: e.target.value })} />
      <input
        className={s.entrada}
        placeholder="Contraseña (vacía = la genera el sistema)"
        aria-label="Contraseña del equipo"
        autoComplete="off"
        value={b.contrasena}
        onChange={(e) => setB({ ...b, contrasena: e.target.value })}
      />
      <button type="submit" className={s.botonPrimario}>
        Guardar
      </button>
      <button type="button" className={s.botonFantasma} onClick={() => setAbierto(false)}>
        Cancelar
      </button>
    </form>
  );
}

// ── Lateral: alta con IA y bitácora ──────────────────────────────────────────

function AltaConIA({ api, conCaja, alGuardar }: { api: CajaApi; conCaja: ConCaja; alGuardar: (m: ReactNode) => void }) {
  const [texto, setTexto] = useState("");
  const [filas, setFilas] = useState<FilaAlta[] | null>(null);
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const conAviso = filas?.filter((f) => f.avisos?.length).length ?? 0;

  async function ordenar() {
    setPensando(true);
    setError(null);
    try {
      setFilas((await api.altaPrevia!(texto)).filas);
    } catch (e) {
      setError(mensaje(e, "La IA no pudo ordenar la lista."));
    } finally {
      setPensando(false);
    }
  }

  return (
    <section className={`${s.tarjeta} ${s.tarjetaIA}`}>
      <div className={s.tarjetaCabeza}>
        <Presencia talla={32} estado={pensando ? "pensando" : "reposo"} />
        <h3 className={s.subtitulo}>Alta de golpe con IA</h3>
      </div>
      {!filas ? (
        <>
          <p className={s.texto}>Pega la lista del cliente (Excel, correo o texto). La IA arma las sucursales con clave, ciudad, contacto y equipos. Las contraseñas las crea el sistema, nunca la IA.</p>
          <textarea className={s.area} rows={5} aria-label="Lista de sucursales del cliente" placeholder="214 Puebla Centro, Av. Juárez 100, encargado Ana, suc214@cliente.mx…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          {error ? (
            <p className={s.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
            <button type="button" className={s.botonIA} disabled={pensando || texto.trim().length < 10} onClick={ordenar}>
              {pensando ? "Ordenando…" : "Ordenar con IA"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div className={s.resumenIA}>
            <span>
              <b>{filas.length} sucursales listas</b>
              {conAviso ? ` · revisa ${conAviso}` : ""}
            </span>
            <span className={s.tenue}>Corrige lo que haga falta. Nada se guarda hasta «Revisar y guardar».</span>
          </div>
          <ul className={s.filasIA}>
            {filas.map((f, i) => (
              <li key={i} className={f.avisos?.length ? s.filaConAviso : undefined}>
                <div className={s.filaIA}>
                  <input className={`${s.entrada} ${s.entradaCorta}`} aria-label={`Clave de la fila ${i + 1}`} value={f.clave} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, clave: e.target.value } : x)))} />
                  <input className={s.entrada} aria-label={`Nombre de la fila ${i + 1}`} value={f.nombre} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
                  <button type="button" className={s.iconoBoton} aria-label={`Quitar fila ${i + 1}`} onClick={() => setFilas(filas.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </div>
                <input className={s.entrada} aria-label={`Correo de la fila ${i + 1}`} placeholder="correo (sin correo: sin acceso al portal)" value={f.correo} onChange={(e) => setFilas(filas.map((x, j) => (j === i ? { ...x, correo: e.target.value } : x)))} />
                {f.equipos.length ? <span className={s.tenue}>{f.equipos.map((e) => e.etiqueta).join(" · ")}</span> : null}
                {f.avisos?.map((a) => (
                  <span key={a} className={s.ambar}>
                    {a}
                  </span>
                ))}
              </li>
            ))}
          </ul>
          <div className={s.acciones} style={{ justifyContent: "flex-start" }}>
            <button
              type="button"
              className={s.botonIA}
              disabled={!filas.length}
              onClick={async () => {
                const r = await conCaja((fi) => api.alta!(filas, fi), "No se pudo guardar el alta.");
                if (r) {
                  setFilas(null);
                  setTexto("");
                  alGuardar(
                    <span>
                      {r.creadas} sucursales creadas, {r.conAcceso} con acceso, {r.equipos} equipos.
                      {r.omitidas.length ? ` Omitidas: ${r.omitidas.join("; ")}.` : ""}
                    </span>,
                  );
                }
              }}
            >
              Revisar y guardar
            </button>
            <button type="button" className={s.botonSecundario} onClick={() => setFilas(null)}>
              Corregir la lista
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** «NVR Hikvision» se queda igual; «Contraseña de acceso» → «contraseña de acceso». */
const enFrase = (t: string) => (/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

function Bitacora({ eventos, sucursales }: { eventos: EventoCaja[]; sucursales: Sucursal[] }) {
  const [todo, setTodo] = useState(false);
  const nombre = (id: number | null) => {
    const su = id ? sucursales.find((x) => x.id === id) : null;
    return su ? (su.clave ? su.clave : su.nombre) : null;
  };
  const color = (t: EventoCaja["quien"]["tipo"]) => (t === "NEXARA" ? s.puntoTeal : t === "CLIENTE" ? s.puntoCian : t === "SUCURSAL" ? s.puntoAmbar : s.puntoGris);
  return (
    <section className={s.tarjeta}>
      <h3 className={s.subtitulo}>
        Bitácora <span className={s.tenue}>· el cliente también la ve</span>
      </h3>
      {eventos.length ? (
        <ul className={s.bitacora}>
          {eventos.slice(0, todo ? 80 : 7).map((e, i) => (
            <li key={e.id}>
              <span className={`${s.punto} ${color(e.quien.tipo)} ${i === 0 ? s.vivo : ""}`} aria-hidden />
              <div>
                <b>{e.quien.nombre}</b> {ACCION_CAJA[e.accion] ?? e.accion.toLowerCase()}
                {e.detalle ? ` ${enFrase(e.detalle)}` : ""}
                {nombre(e.sucursalId) ? ` · ${nombre(e.sucursalId)}` : ""}
                <div className={s.tenue}>{cuando(e.cuando)}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <span className={s.tenue}>Aún no hay movimientos.</span>
      )}
      {eventos.length > 7 ? (
        <button type="button" className={s.enlace} onClick={() => setTodo((v) => !v)}>
          {todo ? "Ver menos" : `Ver los ${eventos.length} movimientos`}
        </button>
      ) : null}
    </section>
  );
}

// ── Piezas chicas ────────────────────────────────────────────────────────────

// «Inactiva» es la sucursal (la misma palabra que en la pestaña Sucursales); lo demás habla solo del acceso al portal.
function Pastilla({ activa, baja }: { activa: boolean; baja?: boolean }) {
  return <span className={activa ? s.pastillaActiva : s.pastillaApagada}>{baja ? "INACTIVA" : activa ? "CON ACCESO" : "ACCESO APAGADO"}</span>;
}

function Interruptor({ activo, etiqueta, alCambiar }: { activo: boolean; etiqueta: string; alCambiar: (v: boolean) => Promise<void> | void }) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      className={s.interruptor}
      disabled={ocupado}
      onClick={async () => {
        setOcupado(true);
        try {
          await alCambiar(!activo);
        } finally {
          setOcupado(false);
        }
      }}
    >
      <span />
    </button>
  );
}

function Confirmar({ etiqueta, pregunta, alConfirmar, peligro }: { etiqueta: string; pregunta: string; alConfirmar: () => void; peligro?: boolean }) {
  const [preguntando, setPreguntando] = useState(false);
  if (!preguntando)
    return (
      <button type="button" className={peligro ? s.enlacePeligro : s.enlace} onClick={() => setPreguntando(true)}>
        {etiqueta}
      </button>
    );
  return (
    <span className={s.confirmar} role="group" aria-label={pregunta}>
      <span>{pregunta}</span>
      <button type="button" className={peligro ? s.enlacePeligro : s.enlace} onClick={() => (setPreguntando(false), alConfirmar())}>
        Sí
      </button>
      <button type="button" className={s.enlace} onClick={() => setPreguntando(false)}>
        No
      </button>
    </span>
  );
}

function Copiar({ valor, etiqueta }: { valor: string; etiqueta: string }) {
  const [hecho, setHecho] = useState(false);
  return (
    <button
      type="button"
      className={s.iconoBoton}
      aria-label={`Copiar ${etiqueta}`}
      title="Copiar"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(valor);
          setHecho(true);
          window.setTimeout(() => setHecho(false), 1600);
        } catch {
          /* sin portapapeles: se ve en pantalla */
        }
      }}
    >
      {hecho ? "✓" : <Hojas />}
    </button>
  );
}

function NuevaContrasena({ etiqueta, contrasena }: { etiqueta: string; contrasena: string }) {
  return (
    <span className={s.nueva}>
      <span>{etiqueta}: contraseña nueva</span>
      <span className={`${s.mono} ${s.valorVisible}`}>{contrasena}</span>
      <Copiar valor={contrasena} etiqueta="contraseña nueva" />
      <span className={s.tenue}>Ya quedó guardada en la caja.</span>
    </span>
  );
}

const Ojo = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const OjoCerrado = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6" />
  </svg>
);
const Hojas = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </svg>
);
