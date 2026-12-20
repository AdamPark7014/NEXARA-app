"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import ExcelExportadorDinamico from "@/components/excel/ExcelExportadorDinamico";
import BuscadorCliente from "@/components/supervision/BuscadorCliente";
import BuscadorProyecto from "@/components/supervision/BuscadorProyecto";
import {
  devolverPlan,
  entregarCierre,
  enviarPlan,
  fetchCierre,
  fetchEquipoSupervision,
  fetchPlanes,
  hoyLocal,
  mananaLocal,
  marcarProgramado,
  nuevoRenglonLocal,
  programarRenglon,
  programarTodo,
  renglonesDesdeTextoLibreLocal,
  type CierreResponse,
  type PlanRenglon,
  type PlanesResponse,
  type PersonaCierre,
} from "@/lib/supervision-api";
import styles from "./supervision.module.css";
import PageChrome from "@/components/ui/PageChrome";
import PanelTabs from "@/components/ui/PanelTabs";
import EmptyState from "@/components/ui/EmptyState";
import PersonaEnLinea from "@/components/ui/PersonaEnLinea";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import NoCumplidasPorReprogramar from "@/components/ops/NoCumplidasPorReprogramar";

type Tab = "plan" | "cierre";

// Los botones de la página salen de los tokens del sistema: mismo borde, radio y color que el resto.
const btn: CSSProperties = {
  minHeight: 40,
  padding: "0 14px",
  borderRadius: "var(--ui-radius-md)",
  border: "1px solid var(--ui-border-strong)",
  background: "var(--ui-surface)",
  color: "var(--ui-fg)",
  cursor: "pointer",
  font: "inherit",
  fontSize: 14,
  fontWeight: 600,
};

/** Campo de captura con los tokens del sistema (fecha, textos del plan). */
const campo: CSSProperties = {
  minHeight: 40,
  width: "100%",
  padding: "0 12px",
  boxSizing: "border-box",
  border: "1px solid var(--ui-border-strong)",
  borderRadius: "var(--ui-radius-md)",
  background: "var(--ui-surface)",
  color: "var(--ui-fg)",
  font: "inherit",
  fontSize: 15,
};

const btnPrimary: CSSProperties = {
  ...btn,
  background: "var(--ui-brand)",
  color: "var(--ui-fg-on-brand, #fff)",
  border: "1px solid transparent",
};

export default function SupervisionPage() {
  const { token, user } = useUser();
  const roleKey = String((user as { roleKey?: string } | null)?.roleKey ?? "");
  const esDireccion = roleKey === "ceo";
  const [tab, setTab] = useState<Tab>(esDireccion ? "cierre" : "plan");
  const [fechaPlan, setFechaPlan] = useState(mananaLocal);
  const [renglones, setRenglones] = useState<PlanRenglon[]>([nuevoRenglonLocal()]);
  const [pegar, setPegar] = useState("");
  const [equipo, setEquipo] = useState<Array<{ id: number; nombre: string }>>([]);
  const [planes, setPlanes] = useState<PlanesResponse | null>(null);
  const [fechaCierre, setFechaCierre] = useState(hoyLocal);
  const [cierre, setCierre] = useState<CierreResponse | null>(null);
  const [comentario, setComentario] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [expandido, setExpandido] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (esDireccion) setTab("cierre");
  }, [esDireccion]);

  const cargarPlan = useCallback(async () => {
    if (!token) return;
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const [data, eq] = await Promise.all([
        fetchPlanes(token, fechaPlan),
        fetchEquipoSupervision(token),
      ]);
      if (request === requestId.current) {
        setPlanes(data);
        setEquipo(eq.equipo ?? []);
      }
    } catch (e) {
      if (request === requestId.current) setError(formatApiError(e, "No se pudieron cargar los planes."));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [token, fechaPlan]);

  const cargarCierre = useCallback(async () => {
    if (!token) return;
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCierre(token, fechaCierre);
      if (request === requestId.current) setCierre(data);
    } catch (e) {
      if (request === requestId.current) setError(formatApiError(e, "No se pudo cargar el cierre."));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [token, fechaCierre]);

  useEffect(() => {
    if (tab === "plan") void cargarPlan();
    else void cargarCierre();
  }, [tab, cargarPlan, cargarCierre]);

  const actualizarRenglon = (id: string, patch: Partial<PlanRenglon>) => {
    setRenglones((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const onEnviar = async () => {
    if (!token || busy) return;
    setError(null);
    setOk(null);
    setBusy(true);
    try {
      await enviarPlan(token, { fecha: fechaPlan, renglones });
      setOk("Plan estructurado enviado.");
      setRenglones([nuevoRenglonLocal()]);
      await cargarPlan();
    } catch (e) {
      setError(formatApiError(e, "No se pudo enviar el plan."));
    } finally {
      setBusy(false);
    }
  };

  const vacioPlan = !loading && !error && planes && planes.planes.length === 0;
  const ind = planes?.indicadores;
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const actuar = async (fn: () => Promise<unknown>, mensaje: string) => {
    if (busy) return;
    setBusy(true); setError(null); setOk(null);
    try { await fn(); setOk(mensaje); await (tab === 'plan' ? cargarPlan() : cargarCierre()); }
    catch (e) { setError(formatApiError(e)); }
    finally { setBusy(false); }
  };
  const filasCierreExcel = useMemo(() => {
    if (!cierre) return [];
    const grupos = cierre.rol === 'supervisor'
      ? [{ nombre: user?.nombre ?? 'Supervisor', personas: cierre.personas }]
      : cierre.cierres.map(c => ({nombre: c.supervisor?.nombre ?? 'Supervisor', personas: c.resumenJson?.personas ?? []}));
    return grupos.flatMap(g => g.personas.map(p => ({fecha: cierre.fecha, supervisor: g.nombre, persona: p.nombre,
      programadas: p.programadas, cumplidas: p.terminadas, revision: p.en_revision, incumplidas: p.no_cumplidas,
      asistencia: p.checo, retardo: p.retardo, falta: p.falta})));
  }, [cierre, user?.nombre]);

  const filasExcel = useMemo(() => {
    if (!planes) return [];
    return planes.planes.flatMap((p) =>
      (p.renglones?.length ? p.renglones : [{ id: "t", actividad: p.texto, personaNombre: p.autor?.nombre ?? "", como: "", porque: "", clienteNombre: "", proyectoNombre: "", horarioEstimado: "", prioridad: "media", actividadCreadaId: null, personaId: null, clienteId: null, proyectoId: null, actividadId: null }]).map((r) => ({
        fecha: planes.fecha,
        coordinador: p.autor?.nombre ?? "",
        estado: p.estado,
        persona: r.personaNombre,
        actividad: r.actividad,
        como: r.como,
        porque: r.porque,
        cliente: r.clienteNombre,
        proyecto: r.proyectoNombre,
        horario: r.horarioEstimado,
        prioridad: r.prioridad,
      })),
    );
  }, [planes]);

  if (!token) return <div><h1>Supervisión</h1><p>Inicia sesión para consultar los planes y cierres.</p></div>;
  return (
    <div style={{ minWidth: 0, overflowWrap: "anywhere", color: "var(--ui-fg)" }}>
      <PageChrome
        title="Supervisión"
        subtitle="Organiza las actividades del equipo y compara lo planeado con lo realizado."
        secondaryActions={
          <>
            {tab === 'plan' && !loading && !error && filasExcel.length ? (
              <ExcelExportadorDinamico
                preferenciaKey="nx-excel-cols-supervision"
                titulo="Supervisión — planes"
                filename={`supervision-planes-${fechaPlan}`}
                rows={filasExcel}
                getFecha={(r) => r.fecha}
                generadoPor={(user as { nombre?: string } | null)?.nombre}
                columns={[
                  { key: "fecha", label: "Fecha" },
                  { key: "coordinador", label: "Coordinador" },
                  { key: "persona", label: "Persona" },
                  { key: "actividad", label: "Actividad" },
                  { key: "cliente", label: "Cliente" },
                  { key: "proyecto", label: "Proyecto" },
                  { key: "horario", label: "Horario" },
                  { key: "prioridad", label: "Prioridad" },
                  { key: "estado", label: "Estado" },
                ]}
              />
            ) : null}
            {tab === 'cierre' && !loading && !error && filasCierreExcel.length ? (
              <ExcelExportadorDinamico preferenciaKey="nx-excel-cols-supervision-cierres" titulo="Supervisión — cierre diario"
                filename={`supervision-cierre-${fechaCierre}`} rows={filasCierreExcel} getFecha={r => r.fecha}
                getPersonaArea={r => `${r.persona} ${r.supervisor}`} generadoPor={user?.nombre}
                columns={[
                  {key:'fecha',label:'Fecha'}, {key:'supervisor',label:'Supervisor'}, {key:'persona',label:'Persona'},
                  {key:'programadas',label:'Programadas',tipo:'entero',total:'suma'}, {key:'cumplidas',label:'Cumplidas',tipo:'entero',total:'suma'},
                  {key:'revision',label:'En revisión',tipo:'entero',total:'suma'}, {key:'incumplidas',label:'No cumplidas',tipo:'entero',total:'suma'},
                  {key:'asistencia',label:'Registró asistencia',tipo:'booleano'}, {key:'retardo',label:'Retardo',tipo:'booleano'}, {key:'falta',label:'Falta',tipo:'booleano'},
                ]}/>
            ) : null}
          </>
        }
        context={
          <PanelTabs
            ariaLabel="Plan y cierre"
            value={tab}
            onChange={(id) => { requestId.current++; setError(null); setOk(null); setTab(id); }}
            tabs={[
              { key: "plan", label: "Plan de mañana" },
              { key: "cierre", label: esDireccion ? "Cierres recibidos" : "Cierre del día" },
            ]}
          />
        }
      />

      {error ? <p role="alert" style={{ color: "var(--ui-danger-text, #b42318)" }}>{error} <button type="button" onClick={() => void (tab === 'plan' ? cargarPlan() : cargarCierre())} style={{ marginLeft: 8, padding: "0 4px", border: 0, background: "none", color: "inherit", font: "inherit", fontWeight: 650, textDecoration: "underline", textUnderlineOffset: 2, cursor: "pointer" }}>Reintentar</button></p> : null}
      {ok ? <p style={{ color: "var(--ui-success-text, #067647)" }}>{ok}</p> : null}

      <label style={{ display: "grid", gap: 6, marginBottom: 16, maxWidth: 220, fontSize: 13, fontWeight: 600, color: "var(--ui-fg-2)" }}>
        Fecha
        <input
          type="date"
          value={tab === "plan" ? fechaPlan : fechaCierre}
          style={campo}
          onChange={(e) => {
            if (tab === "plan") setFechaPlan(e.target.value);
            else setFechaCierre(e.target.value);
          }}
        />
      </label>

      {loading ? <p role="status">Cargando…</p> : null}

      {/* Lo que no se cumplió, para reabrirlo en lote antes de armar el plan o el cierre (plan a 10, ola 2). */}
      <NoCumplidasPorReprogramar token={token} />

      {tab === "plan" && !loading && !error ? (
        <section>
          {planes?.puedeEnviar !== false ? (
            <div style={{ display: "grid", gap: 12, marginBottom: 24 }}>
              <label style={{ display: "grid", gap: 4 }}>
                Pegar texto libre (se parte en renglones)
                <textarea
                  value={pegar}
                  onChange={(e) => setPegar(e.target.value)}
                  rows={3}
                  placeholder={"Ana: Instalar 4 cámaras en IPADE\nLuis - Revisar NVR cliente X"}
                  style={{ fontSize: 16, padding: 10 }}
                />
              </label>
              <button
                type="button"
                style={btn}
                onClick={() => {
                  const rows = renglonesDesdeTextoLibreLocal(pegar);
                  if (rows.length) setRenglones(rows);
                }}
              >
                Separar en renglones
              </button>

              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead>
                    <tr style={{ textAlign: "left", borderBottom: "1px solid var(--ui-border)" }}>
                      {["Persona", "Qué (actividad)", "Cómo / alcance", "Por qué", "Horario", "Cliente", "Proyecto", "Prioridad", ""].map((h) => (
                        <th key={h} style={{ padding: "8px 6px", position: "sticky", top: 0, background: "var(--ui-bg)" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {renglones.map((r) => (
                      <tr key={r.id} style={{ borderBottom: "1px solid var(--ui-border)" }}>
                        <td style={{ padding: 6 }}>
                          <select
                            value={r.personaId ?? ""}
                            onChange={(e) => {
                              const id = e.target.value ? Number(e.target.value) : null;
                              const nom = equipo.find((x) => x.id === id)?.nombre ?? "";
                              actualizarRenglon(r.id, { personaId: id, personaNombre: nom });
                            }}
                            style={{ minHeight: 40, fontSize: 16, width: "100%" }}
                          >
                            <option value="">—</option>
                            {equipo.map((p) => (
                              <option key={p.id} value={p.id}>{p.nombre}</option>
                            ))}
                          </select>
                        </td>
                        {([
                          ["actividad", "actividad"],
                          ["como", "cómo"],
                          ["porque", "por qué"],
                          ["horarioEstimado", "09:00"],
                        ] as const).map(([key, ph]) => (
                          <td key={key} style={{ padding: 6 }}>
                            <input
                              value={String(r[key] ?? "")}
                              placeholder={ph}
                              onChange={(e) => actualizarRenglon(r.id, { [key]: e.target.value } as Partial<PlanRenglon>)}
                              style={{ minHeight: 40, fontSize: 16, width: "100%", boxSizing: "border-box" }}
                            />
                          </td>
                        ))}
                        <td style={{ padding: 6 }}>
                          {token ? (
                            <BuscadorCliente
                              token={token}
                              valueId={r.clienteId}
                              valueNombre={r.clienteNombre}
                              onPick={(id, nombre) => actualizarRenglon(r.id, { clienteId: id, clienteNombre: nombre })}
                            />
                          ) : null}
                        </td>
                        <td style={{ padding: 6 }}>
                          {token ? (
                            <BuscadorProyecto
                              token={token}
                              valueId={r.proyectoId}
                              valueNombre={r.proyectoNombre}
                              onPick={(id, nombre) => actualizarRenglon(r.id, { proyectoId: id, proyectoNombre: nombre })}
                            />
                          ) : null}
                        </td>
                        <td style={{ padding: 6 }}>
                          <select
                            value={r.prioridad}
                            onChange={(e) => actualizarRenglon(r.id, { prioridad: e.target.value as PlanRenglon["prioridad"] })}
                            style={{ minHeight: 40, fontSize: 16 }}
                          >
                            <option value="alta">Alta</option>
                            <option value="media">Media</option>
                            <option value="baja">Baja</option>
                          </select>
                        </td>
                        <td style={{ padding: 6 }}>
                          <button type="button" style={btn} aria-label="Quitar renglón" onClick={() => setRenglones((prev) => prev.filter((x) => x.id !== r.id))}>
                            Quitar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={btn} onClick={() => setRenglones((prev) => [...prev, nuevoRenglonLocal()])}>
                  Agregar renglón
                </button>
                <button
                  type="button"
                  style={btnPrimary}
                  disabled={busy || !renglones.some((r) => r.actividad.trim().length >= 3)}
                  onClick={() => void onEnviar()}
                >
                  Enviar plan
                </button>
              </div>
            </div>
          ) : (
            <p style={{ margin: "0 0 16px", color: "var(--ui-fg-2)", fontSize: 14 }}>Aquí ves los planes que te mandan. El cierre del día está en la otra pestaña.</p>
          )}

          {planes?.rol === "supervisor" ? (
            <>
              {/* Cinco ceros no dicen nada: sin cifras mientras no haya un solo plan, conflicto o falta; el aviso de abajo lo dice una vez. */}
              {ind && (ind.planesRecibidos || planes.faltantes.length || ind.actividadesProgramadas || ind.personasSinAsignacion || ind.conflictosHorario.length) ? (
                <dl className={styles.totales} style={{ marginBottom: 16 }}>
                  {[
                    ["Planes recibidos", ind.planesRecibidos],
                    ["Faltantes", planes.faltantes.length],
                    ["Actividades en plan", ind.actividadesProgramadas],
                    ["Personas sin asignación", ind.personasSinAsignacion],
                    ["Conflictos de horario", ind.conflictosHorario.length],
                  ].map(([label, val]) => (
                    <div key={String(label)}>
                      <dt>{label}</dt>
                      <dd>{val}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}

              {vacioPlan ? (
                <div style={{ border: "1px dashed var(--ui-border)", borderRadius: 12, padding: 16, marginBottom: 16 }}>
                  <h2 style={{ fontSize: 18, marginTop: 0 }}>Aún no hay planes para esta fecha</h2>
                  <p style={{ color: "var(--ui-fg-2)" }}>
                    Quienes deben mandar el plan hoy (o para la fecha elegida) aparecen abajo. Pídeles un plan por renglones: persona, qué, cómo, por qué, cliente/proyecto y horario.
                  </p>
                  {planes.faltantes.length ? (
                    <ul>
                      {planes.faltantes.map((f) => (
                        <li key={f.id}>{f.nombre} · {f.email}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>Tu árbol aún no tiene coordinadores esperados.</p>
                  )}
                </div>
              ) : null}

              {planes.faltantes.length && !vacioPlan ? (
                <div style={{ marginBottom: 16 }}>
                  <h2 style={{ fontSize: 18 }}>Faltan por mandar</h2>
                  <ul>{planes.faltantes.map((f) => <li key={f.id}>{f.nombre}</li>)}</ul>
                </div>
              ) : null}

              <div style={{ display: "grid", gap: 12 }}>
                {planes.planes.map((p) => (
                  <article key={p.id} style={{ border: "1px solid var(--ui-border)", borderRadius: 12, padding: 14, background: "var(--ui-elev-1)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      {p.autor?.nombre ? <PersonaEnLinea nombre={p.autor.nombre} avatarUrl={p.autor.avatarUrl} size={28} fuerte /> : <strong>Coordinador</strong>}
                      <span style={{ fontSize: 13, opacity: 0.75 }}>{p.estado}</span>
                    </div>
                    {(p.renglones?.length ? p.renglones : []).length === 0 ? (
                      <p style={{ whiteSpace: "pre-wrap" }}>{p.texto}</p>
                    ) : (
                      <div style={{ overflowX: "auto", marginTop: 8 }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                          <thead>
                            <tr style={{ textAlign: "left" }}>
                              {["Persona", "Qué", "Cómo", "Por qué", "Cliente", "Proyecto", "Horario", ""].map((h) => (
                                <th key={h} style={{ padding: "4px 6px" }}>{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {p.renglones!.map((r) => (
                              <tr key={r.id} style={{ borderTop: "1px solid var(--ui-border)" }}>
                                <td style={{ padding: 6 }}>{r.personaNombre || "—"}</td>
                                <td style={{ padding: 6 }}>{r.actividad}</td>
                                <td style={{ padding: 6 }}>{r.como || "—"}</td>
                                <td style={{ padding: 6 }}>{r.porque || "—"}</td>
                                <td style={{ padding: 6 }}>{r.clienteNombre || "—"}</td>
                                <td style={{ padding: 6 }}>{r.proyectoNombre || "—"}</td>
                                <td style={{ padding: 6 }}>{r.horarioEstimado || "—"}</td>
                                <td style={{ padding: 6 }}>
                                  {r.actividadCreadaId ? (
                                    <Link href={`/erp/actividades/${r.actividadCreadaId}`}>Actividad #{r.actividadCreadaId}</Link>
                                  ) : (
                                    <button
                                      type="button"
                                      style={btnPrimary}
                                      disabled={busy}
                                      onClick={() =>
                                        void actuar(() => programarRenglon(token!, p.id, r.id), 'Actividad programada.')
                                      }
                                    >
                                      Programar
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                      <button type="button" style={btn} disabled={busy} onClick={() => void actuar(async () => {
                        const resultado = await programarTodo(token!, p.id);
                        const errores = resultado.resultados.filter(r => r.error);
                        if (errores.length) throw new Error(`${errores.length} renglones no se programaron: ${errores.map(r => r.error).join('; ')}. Actualiza para revisar los que sí se programaron.`);
                      }, 'Se programaron todos los renglones.')}>
                        Programar todo
                      </button>
                      <button type="button" style={btn} disabled={busy} onClick={() => void actuar(() => marcarProgramado(token!, p.id), 'Plan marcado como programado.')}>
                        Marcar plan programado
                      </button>
                      <button
                        type="button"
                        style={btn}
                        disabled={busy}
                        onClick={() =>
                          setPedir({
                            titulo: "Devolver el plan",
                            etiqueta: "Nota para quien lo mandó",
                            descripcion: "Dile qué cambiar. Puedes devolverlo sin nota.",
                            confirmar: "Devolver",
                            fn: async (nota) => {
                              await devolverPlan(token!, p.id, nota || undefined);
                              setOk("Plan devuelto al autor.");
                              await cargarPlan();
                            },
                          })
                        }
                      >
                        Devolver
                      </button>
                      <Link href="/erp/pizarra" style={{ ...btn, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
                        Ir a pizarra
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : null}

          {planes?.rol === "autor" ? (
            <div>
              <h2 style={{ fontSize: 18 }}>{planes.puedeEnviar !== false ? "Tu historial" : "Planes de esta fecha"}</h2>
              {planes.planes.length === 0 ? (
                <EmptyState
                  title={planes.puedeEnviar !== false ? "Todavía no has mandado plan para esta fecha" : "No hay planes para esta fecha"}
                  description={planes.puedeEnviar !== false ? "Llena los renglones de arriba y envíalo." : "Cambia la fecha para ver otro día."}
                />
              ) : (
                <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
                  {planes.planes.map((p) => (
                    <li key={p.id} style={{ border: "1px solid var(--ui-border)", borderRadius: 12, padding: 12 }}>
                      <div style={{ fontSize: 13, opacity: 0.7 }}>{p.estado}</div>
                      <p style={{ whiteSpace: "pre-wrap" }}>{p.texto}</p>
                      {p.notaSupervisor ? <p style={{ fontSize: 13 }}>Nota del supervisor: {p.notaSupervisor}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === "cierre" && !loading && !error && cierre ? (
        <section>
          {cierre.rol === "direccion" ? (
            cierre.cierres.length === 0 ? (
              <EmptyState
                title="Sin cierres recibidos"
                description="Cuando el supervisor general entregue el cierre del día, aparecerá aquí con sus indicadores y el detalle por persona."
              />
            ) : (
              <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
                {cierre.cierres.map((c) => (
                  <li key={c.id} style={{ border: "1px solid var(--ui-border)", borderRadius: 12, padding: 12 }}>
                    {c.supervisor?.nombre ? <PersonaEnLinea nombre={c.supervisor.nombre} avatarUrl={c.supervisor.avatarUrl} size={28} fuerte /> : <strong>Supervisor</strong>}
                    <p>{c.comentario || "Sin comentario"}</p>
                    {c.resumenJson ? <Resumen personas={c.resumenJson.personas} totales={c.resumenJson.totales} expandido={expandido} setExpandido={setExpandido} /> : <p>Este cierre no tiene resumen guardado.</p>}
                  </li>
                ))}
              </ul>
            )
          ) : (
            <>
              {cierre.planVsReal ? (
                <p style={{ fontSize: 14 }}>
                  Plan vs real: {cierre.planVsReal.cumplidos}/{cierre.planVsReal.planificados} cumplidos ·{" "}
                  {cierre.planVsReal.sinProgramar} sin programar · {cierre.planVsReal.conActividad} con actividad creada
                </p>
              ) : null}
              <Resumen personas={cierre.personas} totales={cierre.totales} expandido={expandido} setExpandido={setExpandido} />
              {cierre.puedeEntregar ? (
                <div style={{ display: "grid", gap: 10, maxWidth: 640 }}>
                  <label style={{ display: "grid", gap: 4 }}>
                    Comentario para dirección
                    <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} rows={3} style={{ fontSize: 16, padding: 10 }} />
                  </label>
                  <button
                    type="button"
                    style={btnPrimary}
                    disabled={busy}
                    onClick={() =>
                      void actuar(() => entregarCierre(token!, { fecha: fechaCierre, comentario }), 'Cierre entregado a dirección.')
                    }
                  >
                    Entregar a dirección
                  </button>
                </div>
              ) : (
                <p>Ya entregaste el cierre de este día{cierre.cierre?.comentario ? `: ${cierre.cierre.comentario}` : "."}</p>
              )}
            </>
          )}
        </section>
      ) : null}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </div>
  );
}

const columnas = [
  ["programadas", "Programadas"],
  ["terminadas", "Cumplidas"],
  ["en_revision", "En revisión"],
  ["no_cumplidas", "No cumplidas"],
  ["sin_empezar", "Sin empezar"],
  ["en_curso", "En curso"],
] as const;

function Resumen({
  personas,
  totales,
  expandido,
  setExpandido,
}: {
  personas: PersonaCierre[];
  totales: Record<string, number>;
  expandido: Record<number, boolean>;
  setExpandido: Dispatch<SetStateAction<Record<number, boolean>>>;
}) {
  const hayCifras = [...columnas, ["checadas", "Asistencia"], ["retardos", "Retardos"], ["faltas", "Faltas"]].some(([key]) => Number(totales[key]) > 0);
  return (
    <>
      {/* Nueve ceros no dicen nada: sin cifras mientras nadie tenga actividades, checadas ni faltas (capataz 19-12). */}
      {hayCifras ? <dl className={styles.totales}>
        {[...columnas, ["checadas", "Asistencia"], ["retardos", "Retardos"], ["faltas", "Faltas"]].map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{totales[key] ?? 0}</dd>
          </div>
        ))}
      </dl> : null}
      {!personas.length ? (
        <p>No hay personas en este equipo para la fecha elegida.</p>
      ) : (
        <div className={styles.personas}>
          {personas.map((p) => (
            <article key={p.userId}>
              <button
                type="button"
                onClick={() => setExpandido((prev) => ({ ...prev, [p.userId]: !prev[p.userId] }))}
                style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}
              >
                <h3 style={{ margin: "0 0 6px" }}>{p.nombre}</h3>
              </button>
              <dl>
                {columnas.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{p[key]}</dd>
                  </div>
                ))}
              </dl>
              <p>
                Checó: {p.checo ? "Sí" : "No"} · Retardo: {p.retardo ? `${p.minutosTarde} min` : "—"} · Falta: {p.falta ? "Sí" : "—"}
              </p>
              {expandido[p.userId] ? (
                <div style={{ fontSize: 13, color: "var(--ui-fg-2)" }}>
                  <p style={{ margin: "0 0 6px" }}>
                    Detalle expandido · <Link href={`/erp/hr/${p.userId}`}>Ver ficha</Link>
                    {" · "}
                    <Link href="/erp/pizarra">Pizarra</Link>
                  </p>
                  {(p.actividades ?? []).length ? (
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {p.actividades!.map((a) => (
                        <li key={a.id}>
                          <Link href={`/erp/actividades/${a.id}`}>{a.titulo}</Link> · {a.estatus}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ margin: 0 }}>Sin actividades del día.</p>
                  )}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
