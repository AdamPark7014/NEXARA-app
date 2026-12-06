"use client";

/**
 * Centro de control de Nexara Piloto (/erp/control): qué encontró Nexara, qué hizo sola y qué espera decisión.
 *
 * Copia la muestra que Adam aprobó el 29-11-2026 (estructura, textos y el «reloj de jornada»). Solo dirección y
 * plataforma: quien no lo es ve por qué, no una pantalla en blanco. Todo lo que se enseña lo calcula la API
 * (`GET control/resumen`); aquí solo se ordena y se pone en palabras (`lib/control-api.ts`). Mover una función, activar
 * una regla o el botón rojo siempre pasa por una confirmación que dice qué va a cambiar para la gente.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useUser } from "@/components/UserContext";
import {
  ErrorControl,
  MENSAJE_SIN_PERMISO,
  atoradasDe,
  avisoAlMover,
  guardarAjuste,
  hallazgosDe,
  horaCorta,
  diaCorto,
  leerCentroDeControl,
  peticionDeAjuste,
  posicionEnReloj,
  reglasDe,
  saludDe,
  todoEnOrden,
  tresPreguntas,
  type FuncionPiloto,
  type GrupoAtorado,
  type Posicion,
  type ReglaVista,
  type ResumenControl,
  type Seccion,
} from "@/lib/control-api";
import s from "./control.module.css";

const TRAZOS = {
  refresh: <><path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 4v5h-5" /></>,
  chev: <path d="M9 6l6 6-6 6" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  ok: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l3 3 5-6" /></>,
} as const;

function Icono({ n }: { n: keyof typeof TRAZOS }) {
  return <svg className={s.ico} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{TRAZOS[n]}</svg>;
}

const TONO = { danger: s.sdDanger, warning: s.sdWarning, success: s.sdSuccess, neutral: s.sdNeutral } as const;
function Punto({ tono, children }: { tono: keyof typeof TONO; children: ReactNode }) {
  return <span className={`${s.sd} ${TONO[tono]}`}>{children}</span>;
}

const POSICIONES: ReadonlyArray<{ id: Posicion; palabra: string }> = [
  { id: "apagado", palabra: "Apagado" },
  { id: "observar", palabra: "Observar" },
  { id: "activo", palabra: "Activo" },
];
const ESCALA_RELOJ = 40;
const VISIBLES = 4;

type Confirmacion = {
  titulo: string;
  texto: string;
  aviso?: string;
  clave?: string;
  boton: string;
  peligro?: boolean;
  cuerpo: ReturnType<typeof peticionDeAjuste>;
};

/** Un bloque que no se pudo leer: lo dice en su tarjeta y deja reintentar, sin tumbar lo demás. */
function Bloque<T>({ seccion, alReintentar, children }: { seccion: Seccion<T>; alReintentar: () => void; children: (datos: T) => ReactNode }) {
  if (seccion.ok) return <>{children(seccion.datos)}</>;
  return (
    <div className={s.bloqueCaido} role="status">
      <span>{seccion.error}</span>
      <button type="button" className={`${s.btn} ${s.btnSm}`} onClick={alReintentar}>Reintentar</button>
    </div>
  );
}

/** El reloj de jornada: cada punto es una cosa esperando, contra los plazos de aviso. */
function Reloj({ grupo, horasAviso, horasSuperior }: { grupo: GrupoAtorado; horasAviso: number; horasSuperior: number }) {
  const a = Math.min(100, (horasAviso / ESCALA_RELOJ) * 100);
  const b = Math.min(100, (horasSuperior / ESCALA_RELOJ) * 100);
  return (
    <div className={s.reloj}>
      <div className={s.relojPista} role="img" aria-label={`${grupo.titulo}: ${grupo.horas.map((h) => `${h}`).join(", ")} horas de jornada esperando.`}>
        <span className={s.z1} style={{ width: `${a}%` }} />
        <span className={s.z2} style={{ width: `${Math.max(0, b - a)}%` }} />
        <span className={s.z3} style={{ width: `${Math.max(0, 100 - b)}%` }} />
        {grupo.horas.map((h, i) => {
          const p = posicionEnReloj(h, ESCALA_RELOJ);
          return <span key={i} className={`${s.pt} ${p.fuera ? s.ptFuera : ""}`} style={{ left: `${p.pct}%` }} />;
        })}
      </div>
      <div className={s.relojEscala} aria-hidden="true">
        <span style={{ left: 0 }}>0</span>
        <span style={{ left: `${a}%` }}>{horasAviso} h</span>
        <span style={{ left: `${b}%` }}>{horasSuperior} h</span>
        <span style={{ left: "100%" }}>{ESCALA_RELOJ} h</span>
      </div>
    </div>
  );
}

function Esqueleto() {
  const raya = (ancho: string) => <span className={s.bone} style={{ width: ancho }} />;
  return (
    <div className={s.cargando} aria-busy="true" aria-label="Cargando el Centro de control">
      <section className={s.card}>
        <div className={s.strip}>
          {["¿Qué encontró?", "¿Qué hizo sola?", "¿Qué espera tu decisión?"].map((q) => (
            <div key={q} className={s.cell}>
              <span className={s.q}>{q}</span>
              <span className={s.big}><span className={s.n}>{raya("1.6em")}</span></span>
              <span className={s.hint}>{raya("70%")}</span>
            </div>
          ))}
        </div>
      </section>
      <div className={s.malla} style={{ marginTop: 24 }}>
        {["Lo que está mal en los datos", "Espera tu decisión", "Reglas aprendiendo"].map((t) => (
          <section key={t} className={s.card}>
            <div className={s.cardH}><h2>{t}</h2></div>
            <ul className={s.filas}>
              {[0, 1, 2].map((i) => (
                <li key={i}><p className={s.t}>{raya("55%")}</p><p className={s.d}>{raya("85%")}</p></li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export default function CentroDeControlPage() {
  const { user } = useUser();
  const token = user?.token ?? null;
  const [resumen, setResumen] = useState<ResumenControl | null>(null);
  const [error, setError] = useState<ErrorControl | null>(null);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState<"todos" | "importantes">("todos");
  const [verTodas, setVerTodas] = useState(false);
  const [confirmar, setConfirmar] = useState<Confirmacion | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorAlGuardar, setErrorAlGuardar] = useState<string | null>(null);
  const dialogo = useRef<HTMLDialogElement | null>(null);
  const esPlataforma = Boolean(user?.isSuperAdmin);

  const cargar = useCallback(async () => {
    if (!token || !esPlataforma) return;
    setCargando(true);
    try {
      setResumen(await leerCentroDeControl(token));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorControl ? e : new ErrorControl("servidor", "No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde."));
    } finally {
      setCargando(false);
    }
  }, [token, esPlataforma]);

  useEffect(() => { void cargar(); }, [cargar]);

  useEffect(() => {
    const d = dialogo.current;
    if (!d) return;
    if (confirmar && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    }
    if (!confirmar && d.open) {
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
    }
  }, [confirmar]);

  const cerrar = () => { if (!guardando) { setConfirmar(null); setErrorAlGuardar(null); } };

  const aplicar = async () => {
    if (!confirmar || guardando) return;
    setGuardando(true);
    setErrorAlGuardar(null);
    try {
      await guardarAjuste(token, confirmar.cuerpo);
      setConfirmar(null);
      await cargar();
    } catch (e) {
      setErrorAlGuardar(e instanceof Error ? e.message : "No se pudo guardar el cambio.");
    } finally {
      setGuardando(false);
    }
  };

  const pedirFuncion = (f: FuncionPiloto, a: Posicion) => {
    if (a === f.posicion) return;
    setConfirmar({
      titulo: `${f.titulo}: pasar a «${POSICIONES.find((p) => p.id === a)!.palabra}»`,
      texto: avisoAlMover({ ...f, aviso: undefined }, a),
      aviso: a === "activo" ? f.aviso : undefined,
      clave: `${f.clave} = ${a}`,
      boton: a === "apagado" ? "Apagar" : a === "activo" ? "Activar" : "Poner en observar",
      peligro: a === "apagado",
      cuerpo: peticionDeAjuste({ tipo: "funcion", clave: f.clave, posicion: a }),
    });
  };

  const pedirRegla = (r: ReglaVista) =>
    setConfirmar({
      titulo: `Activar «${r.titulo}»`,
      texto: `${r.descripcion} Hasta hoy ${r.cuenta}. Al activarla empieza a actuar de verdad; se puede volver a aprendizaje cuando quieras.`,
      aviso: r.lista ? undefined : "Todavía no cumple sus días de aprendizaje: hay pocos datos para decidir.",
      clave: `reglas.${r.clave}.modo = activa`,
      boton: "Activar la regla",
      cuerpo: peticionDeAjuste({ tipo: "regla", clave: r.clave, modo: "activa" }),
    });

  const pedirBotonRojo = (oprimir: boolean) =>
    setConfirmar({
      titulo: oprimir ? "Apagar todas las reglas nuevas" : "Volver a prender las reglas nuevas",
      texto: oprimir
        ? "Todas las reglas nuevas dejan de actuar y de contar en menos de un minuto. No borra nada: cada una conserva su posición y vuelve a ella cuando sueltes el botón."
        : "Cada regla vuelve a la posición que tenía antes de oprimir el botón.",
      clave: `reglas.todas.apagadas = ${oprimir}`,
      boton: oprimir ? "Apagar reglas nuevas" : "Volver a prender",
      peligro: oprimir,
      cuerpo: peticionDeAjuste({ tipo: "boton-rojo", oprimido: oprimir }),
    });

  const ahora = useMemo(() => (resumen ? new Date(resumen.generadoAt) : new Date()), [resumen]);
  const preguntas = useMemo(() => (resumen ? tresPreguntas(resumen, ahora) : null), [resumen, ahora]);
  const botonRojo = Boolean(resumen?.funciones.ok && resumen.funciones.datos.botonRojo) || Boolean(resumen?.reglas.ok && resumen.reglas.datos.todasApagadas);

  const cabecera = (
    <header className={s.head}>
      <nav className={s.crumbs} aria-label="Ruta"><ol><li>Plataforma</li><li aria-current="page">Centro de control</li></ol></nav>
      <div className={s.headRow}>
        <div>
          <h1 className={s.titulo}>Centro de control</h1>
          <p className={s.desc}>Lo que Nexara encontró, lo que hizo sola y lo que espera tu decisión.</p>
        </div>
        {resumen ? (
          <div className={s.headActions}>
            <span className={s.upd}>Actualizado {diaCorto(resumen.generadoAt) === diaCorto(new Date()) ? "hoy" : `el ${diaCorto(resumen.generadoAt)}`}, {horaCorta(resumen.generadoAt)}</span>
            <button type="button" className={`${s.btn} ${s.btnIcon}`} onClick={() => void cargar()} disabled={cargando} aria-label="Actualizar"><Icono n="refresh" /></button>
            {!botonRojo ? <button type="button" className={`${s.btn} ${s.btnDanger}`} onClick={() => pedirBotonRojo(true)}>Apagar reglas nuevas</button> : null}
          </div>
        ) : null}
      </div>
    </header>
  );

  if (user && !esPlataforma) {
    return (
      <div className={s.pantalla}>
        {cabecera}
        <section className={s.card}>
          <div className={s.vacio}>
            <span className={s.ib}><Icono n="lock" /></span>
            <h3>Esta pantalla es de dirección y de la plataforma</h3>
            <p>{MENSAJE_SIN_PERMISO} Si crees que deberías verla, pídelo a quien administra Nexara.</p>
          </div>
        </section>
      </div>
    );
  }

  if (!resumen) {
    return (
      <div className={s.pantalla}>
        {cabecera}
        {error ? (
          <div className={`${s.alert} ${s.alertDanger}`} role="alert">
            <div className={s.tx}><strong>{error.motivo === "sin-permiso" ? "No puedes abrir el Centro de control" : "No pudimos leer el estado de Nexara"}</strong>{error.message}</div>
            {error.motivo !== "sin-permiso" ? <button type="button" className={s.btn} onClick={() => void cargar()}>Reintentar</button> : null}
          </div>
        ) : (
          <Esqueleto />
        )}
      </div>
    );
  }

  return (
    <div className={s.pantalla}>
      {cabecera}

      {error ? (
        <div className={`${s.alert} ${s.alertWarning}`} role="status">
          <div className={s.tx}><strong>No se pudo actualizar</strong>Ves lo último que se leyó. {error.message}</div>
          <button type="button" className={s.btn} onClick={() => void cargar()}>Reintentar</button>
        </div>
      ) : null}

      {botonRojo ? (
        <div className={`${s.alert} ${s.alertWarning}`} role="status">
          <div className={s.tx}><strong>Las reglas nuevas están apagadas</strong>El botón rojo está oprimido: ninguna regla nueva actúa ni cuenta. Lo demás sigue igual.</div>
          <button type="button" className={s.btn} onClick={() => pedirBotonRojo(false)}>Volver a prender</button>
        </div>
      ) : null}

      {todoEnOrden(resumen) ? (
        <div className={`${s.alert} ${s.alertSuccess}`} role="status">
          <div className={s.tx}><strong>Todo en orden</strong>Ninguna regla rota, nada atorado en aprobaciones y nada esperando tu decisión.</div>
        </div>
      ) : null}

      <section className={s.card} aria-label="Las tres preguntas">
        <div className={s.strip}>
          <a className={s.cell} href="#hallazgos">
            <span className={s.q}>¿Qué encontró?</span><span className={s.go}><Icono n="chev" /></span>
            <span className={s.big}><span className={s.n}>{preguntas?.encontro?.cifra ?? "—"}</span><span className={s.u}>{preguntas?.encontro?.unidad ?? "sin leer"}</span></span>
            <span className={s.hint}>{preguntas?.encontro ? (preguntas.encontro.alerta ? <Punto tono="danger">{preguntas.encontro.detalle}</Punto> : preguntas.encontro.detalle) : "Este bloque no se pudo leer"}</span>
          </a>
          <a className={s.cell} href="#reglas">
            <span className={s.q}>¿Qué hizo sola?</span><span className={s.go}><Icono n="chev" /></span>
            <span className={s.big}><span className={s.n}>{preguntas?.hizo?.cifra ?? "—"}</span><span className={s.u}>{preguntas?.hizo?.unidad ?? "sin leer"}</span></span>
            <span className={s.hint}>{preguntas?.hizo?.detalle ?? "Este bloque no se pudo leer"}</span>
          </a>
          <a className={s.cell} href="#decisiones">
            <span className={s.q}>¿Qué espera tu decisión?</span><span className={s.go}><Icono n="chev" /></span>
            <span className={s.big}><span className={`${s.n} ${preguntas?.espera?.alerta ? s.nWarn : ""}`}>{preguntas?.espera?.cifra ?? "—"}</span><span className={s.u}>{preguntas?.espera?.unidad ?? "sin leer"}</span></span>
            <span className={s.hint}>{preguntas?.espera ? (preguntas.espera.alerta ? <Punto tono="warning">{preguntas.espera.detalle}</Punto> : preguntas.espera.detalle) : "Este bloque no se pudo leer"}</span>
          </a>
        </div>
      </section>

      <section className={s.card} aria-label="Salud">
        <Bloque seccion={resumen.salud} alReintentar={() => void cargar()}>
          {(datos) => {
            const salud = saludDe(datos);
            return (
              <div className={s.saludGrid}>
                {salud.filas.map((f) => (
                  <div key={f.id} className={s.sIt}>
                    <span className={s.lbl}>{f.titulo}</span>
                    <span className={s.est}><Punto tono={f.estado === "rojo" ? "danger" : f.estado === "aviso" ? "warning" : "success"}>{f.palabra}</Punto></span>
                    <span className={s.hint}>{f.detalle}</span>
                  </div>
                ))}
              </div>
            );
          }}
        </Bloque>
      </section>

      <div className={s.malla}>
        <section id="hallazgos" className={`${s.card} ${s.hallazgos}`} aria-label="Lo que está mal en los datos">
          <Bloque seccion={resumen.hallazgos} alReintentar={() => void cargar()}>
            {(datos) => {
              const h = hallazgosDe(datos, ahora);
              const filas = filtro === "importantes" ? h.filas.filter((f) => f.importante) : h.filas;
              return (
                <>
                  <div className={s.cardH}>
                    <div>
                      <h2>Lo que está mal en los datos</h2>
                      <p className={s.sub}>{datos.revisadoAt ? `Revisado ${diaCorto(datos.revisadoAt) === diaCorto(new Date()) ? "hoy" : `el ${diaCorto(datos.revisadoAt)}`}, ${horaCorta(datos.revisadoAt)}` : "Todavía no hay una revisión"} · {h.filas.length} de {h.reglas} reglas{h.sinDato ? ` · ${h.sinDato} sin poder leerse` : ""}</p>
                    </div>
                    {h.filas.length ? (
                      <div className={s.chips} role="group" aria-label="Filtrar reglas rotas">
                        <button type="button" className={s.chip} aria-pressed={filtro === "todos"} onClick={() => setFiltro("todos")}>Todos <b>{h.filas.length}</b></button>
                        <button type="button" className={s.chip} aria-pressed={filtro === "importantes"} onClick={() => setFiltro("importantes")}>Importantes <b>{h.importantes}</b></button>
                      </div>
                    ) : null}
                  </div>
                  {h.filas.length === 0 ? (
                    <div className={`${s.vacio} ${s.vacioCompact}`}>
                      <span className={`${s.ib} ${s.ibSuccess}`}><Icono n="ok" /></span>
                      <h3>{datos.modo === "apagado" ? "El vigilante de datos está apagado" : "Las reglas de los datos se cumplen"}</h3>
                      <p>{datos.modo === "apagado" ? "Mientras esté apagado, nadie revisa los datos. Se prende más abajo, en «Cuánto hace Nexara sola»." : `El vigilante revisó ${h.reglas} reglas y no encontró nada roto.`}</p>
                    </div>
                  ) : filas.length === 0 ? (
                    <div className={`${s.vacio} ${s.vacioCompact}`}><p>Ninguna de las reglas rotas es importante.</p></div>
                  ) : (
                    <div className={s.tabla} role="table" aria-label="Reglas rotas">
                      <div role="rowgroup">
                        <div role="row" className={`${s.fila} ${s.cabeza}`}><div role="columnheader">Qué pasa</div><div role="columnheader" className={s.r}>Registros</div><div role="columnheader">Desde cuándo</div><div role="columnheader"><span className={s.sr}>Abrir</span></div></div>
                      </div>
                      <div role="rowgroup">
                        {filas.map((f) => (
                          <div role="row" key={f.id} className={s.fila}>
                            <div role="cell" className={s.cQue}>
                              <div className={s.cMeta}>{f.importante ? <Punto tono="danger">Importante</Punto> : <Punto tono="neutral">Por revisar</Punto>}<span>{f.area} · {f.regla}</span></div>
                              <p className={s.t}>{f.titulo}</p>
                            </div>
                            <div role="cell" className={s.r}><span className={s.v}>{f.registros}</span> <span className={s.uTel}>{f.uno ? "registro" : "registros"}</span></div>
                            <div role="cell" className={s.desde}><b>{f.desde}</b><small>{f.hace}</small></div>
                            <div role="cell" className={s.acc}>{f.ruta ? <Link className={s.lnk} href={f.ruta} aria-label={`Abrir el primer registro de ${f.regla}`}>Abrir <Icono n="chev" /></Link> : null}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            }}
          </Bloque>
        </section>

        <section id="decisiones" className={`${s.card} ${s.decisiones}`} aria-label="Espera tu decisión">
          <div className={s.cardH}>
            <div>
              <h2>Espera tu decisión</h2>
              <p className={s.sub}>Lo que está atorado y lo que pide tu sí. Activar reglas y subir funciones se decide en sus tarjetas, más abajo.</p>
            </div>
          </div>
          <Bloque seccion={resumen.escalacion} alReintentar={() => void cargar()}>
            {(datos) => {
              const a = atoradasDe(datos);
              return (
                <>
                  <div className={s.secH}>
                    Atoradas en aprobaciones · {a.total}
                    <span>Horas de jornada que lleva esperando cada una. {a.avisa ? `A las ${a.horasAviso} h se avisa a quien decide y a las ${a.horasSuperior} h a su superior.` : `Con la escalación activa, a las ${a.horasAviso} h avisaría a quien decide y a las ${a.horasSuperior} h a su superior. Hoy no avisa a nadie.`}</span>
                  </div>
                  {a.grupos.length === 0 ? (
                    <div className={`${s.vacio} ${s.vacioCompact}`}><p>Nada espera el sí de nadie.</p></div>
                  ) : (
                    <ul className={s.filas}>
                      {a.grupos.map((g) => (
                        <li key={g.fuente} className={s.dec}>
                          <p className={s.t}>{g.titulo}</p>
                          {g.soloSeCuenta ? <p className={s.d}>Solo se cuenta: de pagos y nómina no se avisa a nadie.</p> : null}
                          <Reloj grupo={g} horasAviso={a.horasAviso} horasSuperior={a.horasSuperior} />
                          <div className={s.pieI}>
                            <p className={s.m}>{g.nota}</p>
                            {g.ruta ? <Link className={s.lnk} href={g.ruta}>Abrir <Icono n="chev" /></Link> : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              );
            }}
          </Bloque>
          <Bloque seccion={resumen.pendientes} alReintentar={() => void cargar()}>
            {(datos) => {
              const visibles = verTodas ? datos : datos.slice(0, VISIBLES);
              return (
                <>
                  <div className={s.secH}>Pide tu sí · {datos.length}<span>Lo que Nexara no hace sola: cambia la base, publica o toca equipos.</span></div>
                  {datos.length === 0 ? (
                    <div className={`${s.vacio} ${s.vacioCompact}`}><p>Nada pide tu sí.</p></div>
                  ) : (
                    <ul className={s.filas}>
                      {visibles.map((p) => (
                        <li key={p.clave} className={s.dec}>
                          <p className={s.t}>{p.titulo}</p>
                          <p className={s.d}>{p.detalle}</p>
                          <p className={s.m}>{p.nota} · desde el {diaCorto(`${p.desde}T18:00:00Z`)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {datos.length > VISIBLES ? (
                    <div className={s.mas}>
                      <button type="button" className={s.lnk} aria-expanded={verTodas} onClick={() => setVerTodas((v) => !v)}>{verTodas ? "Ver menos" : `Ver las otras ${datos.length - VISIBLES}`}</button>
                    </div>
                  ) : null}
                </>
              );
            }}
          </Bloque>
        </section>

        <section id="reglas" className={`${s.card} ${s.reglas}`} aria-label="Reglas aprendiendo">
          <Bloque seccion={resumen.reglas} alReintentar={() => void cargar()}>
            {(datos) => {
              const g = reglasDe(datos, ahora);
              return (
                <>
                  <div className={s.cardH}>
                    <div>
                      <h2>Reglas aprendiendo</h2>
                      <p className={s.sub}>Una regla nueva primero solo cuenta cuántas veces habría actuado. Con esa cuenta decides si la activas. Hoy Nexara no ha corregido nada sola.</p>
                    </div>
                  </div>
                  <ul className={s.filas}>
                    {g.filas.map((r) => (
                      <li key={r.clave} className={s.regla}>
                        <div className={s.info}><p className={s.t}>{r.titulo}</p><p className={s.d}>{r.descripcion}</p></div>
                        <div className={s.cuenta}>{r.cuenta}</div>
                        <div className={s.estado}>
                          {r.modo === "activa" ? <Punto tono="success">Activa</Punto> : r.modo === "apagada" ? <Punto tono="neutral">Apagada</Punto> : <Punto tono={r.lista ? "warning" : "neutral"}>{r.lista ? "Lista para decidir" : "Aprendiendo"}</Punto>}
                          {r.modo === "aprendizaje" ? <small>{r.avance}</small> : null}
                        </div>
                        <div className={s.acc}>
                          {r.modo === "aprendizaje" && !g.botonRojo ? (
                            <button type="button" className={`${s.btn} ${s.btnSm} ${r.lista ? s.btnPrimary : ""}`} onClick={() => pedirRegla(r)} aria-label={`Activar la regla ${r.titulo}`}>Activar</button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              );
            }}
          </Bloque>
        </section>

        <section id="funciones" className={`${s.card} ${s.funciones}`} aria-label="Cuánto hace Nexara sola">
          <Bloque seccion={resumen.funciones} alReintentar={() => void cargar()}>
            {(datos) => (
              <>
                <div className={s.cardH}>
                  <div>
                    <h2>Cuánto hace Nexara sola</h2>
                    <p className={s.sub}>Cada función tiene tres posiciones: apagada, observar (cuenta y no cambia nada) y activa. Antes de mover una te decimos qué cambia.</p>
                  </div>
                </div>
                <ul className={s.filas}>
                  {datos.funciones.map((f) => (
                    <li key={f.clave} className={s.fun}>
                      <div>
                        <p className={s.t}>{f.titulo}</p>
                        <p className={s.d}>{f.descripcion}</p>
                        {f.ilegible ? <p className={s.m}>Su ajuste guardado no se entiende: corre como apagada hasta que elijas una posición.</p> : null}
                      </div>
                      <div className={s.seg} role="group" aria-label={`Posición de ${f.titulo}`}>
                        {POSICIONES.map((p) => (
                          <button key={p.id} type="button" data-pos={p.id} aria-pressed={f.posicion === p.id} onClick={() => pedirFuncion(f, p.id)}>{p.palabra}</button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Bloque>
        </section>
      </div>

      <p className={s.piePagina}>Nexara nunca cambia sola pagos, nómina, minutos trabajados ni facturas, y nunca manda mensajes a clientes. Crear tablas, borrar datos y publicar las apps siempre pide tu sí.</p>

      <dialog ref={dialogo} className={s.dlg} aria-labelledby="control-dlg-titulo" onCancel={(e) => { e.preventDefault(); cerrar(); }}>
        {confirmar ? (
          <>
            <div className={s.dlgB}>
              <h2 id="control-dlg-titulo">{confirmar.titulo}</h2>
              <p>{confirmar.texto}</p>
              {confirmar.aviso ? <p className={s.antesOk}>{confirmar.aviso}</p> : null}
              {confirmar.clave ? <p className={s.clave}>{confirmar.clave}</p> : null}
              {errorAlGuardar ? <p className={`${s.alert} ${s.alertDanger}`} role="alert">{errorAlGuardar}</p> : null}
            </div>
            <div className={s.dlgF}>
              <button type="button" className={s.btn} onClick={cerrar} disabled={guardando}>Cancelar</button>
              <button type="button" className={`${s.btn} ${confirmar.peligro ? s.btnDangerSolid : s.btnPrimary}`} onClick={() => void aplicar()} disabled={guardando}>{guardando ? "Guardando…" : confirmar.boton}</button>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
