"use client";

/**
 * Configuración › Llamadas (16-12-2026): encender el módulo, la IA que contesta a los clientes, la minuta, los
 * links para invitados y a quién le suena cada área, por tandas (suenan juntos; si nadie contesta en N segundos,
 * pasa a la siguiente). Solo dirección guarda; los demás lo ven. Abajo, las últimas llamadas.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import { SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import {
  ETIQUETA_CARRIL,
  llamadasApi,
  type Carril,
  type Colega,
  type ConfigLlamadas,
  type CuentaClave,
  type FilaHistorial,
  type VistaConfig,
} from "@/lib/llamadas-api";
import s from "../reglas/reglas.module.css";

const CARRILES: Carril[] = ["SOPORTE", "COMERCIAL", "DIRECCION"];
const AYUDA_CARRIL: Record<Carril, string> = {
  SOPORTE: "Fallas, tickets y equipos que no funcionan.",
  COMERCIAL: "Cotizaciones, compras, proyectos nuevos y pagos.",
  DIRECCION: "Solo clientes marcados como cuenta clave que piden a la gerencia.",
};
const ESTADO: Record<FilaHistorial["estado"], string> = {
  RECEPCION: "Con la IA",
  SONANDO: "Sonando",
  EN_CURSO: "En curso",
  TERMINADA: "Atendida",
  PERDIDA: "Perdida",
};

/** Políticas de llamadas con clientes (Adam, 18-12-2026). El servidor las aplica: `apps/api/src/llamadas/invitar-cliente.ts`. */
const POLITICAS: Array<[string, string]> = [
  ["Llamada grupal, solo entre el equipo", "Un grupo del chat se puede llamar solo si todos son trabajadores de NEXARA. Si hay un cliente, no sale el botón."],
  ["Reuniones, con quien sea", "A una reunión puede ir el equipo, clientes y gente de fuera con el enlace del día."],
  [
    "Quién invita a un cliente",
    "Dirección, quien lleva su cuenta o quien ya lo atiende en su sala del chat. Ingenieros e instaladores no ven la opción.",
  ],
  ["Al cliente, con su cuenta principal", "Se le invita uno a uno, a su cuenta principal (no a cada sucursal). Le llega a su portal y a su correo."],
];

export default function LlamadasConfigPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [vista, setVista] = useState<VistaConfig | null>(null);
  const [borrador, setBorrador] = useState<ConfigLlamadas | null>(null);
  const [colegas, setColegas] = useState<Colega[]>([]);
  const [historial, setHistorial] = useState<FilaHistorial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [cuentas, setCuentas] = useState<CuentaClave[] | null>(null);
  const [filtro, setFiltro] = useState("");

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      const [v, c, h] = await Promise.all([llamadasApi.config(token), llamadasApi.colegas(token).catch(() => []), llamadasApi.historial(token).catch(() => [])]);
      setVista(v);
      setBorrador(v.config);
      setColegas(c);
      setHistorial(h);
      llamadasApi
        .cuentasClave(token)
        .then((r) => setCuentas(r.clientes))
        .catch(() => setCuentas([]));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar.");
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const nombres = useMemo(() => {
    const m = new Map<number, string>();
    for (const p of vista?.personas ?? []) m.set(p.id, p.nombre);
    for (const c of colegas) m.set(c.id, c.nombre);
    return m;
  }, [vista, colegas]);

  const editable = !!vista?.puedeEditar;
  const cambiado = !!borrador && !!vista && JSON.stringify(borrador) !== JSON.stringify(vista.config);

  const poner = <K extends keyof ConfigLlamadas>(k: K, v: ConfigLlamadas[K]) => setBorrador((b) => (b ? { ...b, [k]: v } : b));
  const ponerTandas = (carril: Carril, f: (t: number[][]) => number[][]) =>
    setBorrador((b) => (b ? { ...b, carriles: { ...b.carriles, [carril]: f(b.carriles[carril].map((x) => x.userIds)).map((userIds) => ({ userIds })) } } : b));

  const guardar = async () => {
    if (!borrador) return;
    setGuardando(true);
    try {
      const limpio = { ...borrador, carriles: Object.fromEntries(CARRILES.map((c) => [c, borrador.carriles[c].filter((t) => t.userIds.length)])) as ConfigLlamadas["carriles"] };
      const v = await llamadasApi.guardarConfig(token, limpio);
      setVista(v);
      setBorrador(v.config);
      toast.success("Llamadas guardadas.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const marcar = async (c: CuentaClave, clave: boolean) => {
    setCuentas((l) => l?.map((x) => (x.id === c.id ? { ...x, cuentaClave: clave } : x)) ?? l);
    try {
      await llamadasApi.marcarCuentaClave(token, c.id, clave);
      toast.success(clave ? `${c.nombre} ya es cuenta clave.` : `${c.nombre} ya no es cuenta clave.`);
    } catch (e) {
      setCuentas((l) => l?.map((x) => (x.id === c.id ? { ...x, cuentaClave: !clave } : x)) ?? l);
      toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
    }
  };

  const cuentasVisibles = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    const l = (cuentas ?? []).filter((c) => !q || c.nombre.toLowerCase().includes(q));
    return [...l.filter((c) => c.cuentaClave), ...l.filter((c) => !c.cuentaClave)].slice(0, q ? 50 : 12);
  }, [cuentas, filtro]);

  const interruptor = (k: "activo" | "iaRecepcion" | "minuta" | "invitadosPorLink", etiqueta: string, ayuda: string) => (
    <li className={s.fila}>
      <div className={s.texto}>
        <span className={s.etiqueta}>{etiqueta}</span>
        <span className={s.ayuda}>{ayuda}</span>
      </div>
      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44 }}>
        <input type="checkbox" checked={!!borrador?.[k]} disabled={!editable} onChange={(e) => poner(k, e.target.checked)} />
        {borrador?.[k] ? "Encendido" : "Apagado"}
      </label>
    </li>
  );

  return (
    <div>
      <PageHeader
        eyebrow="Core · Configuración"
        title="Llamadas y videollamadas"
        subtitle="Llamadas dentro de la plataforma, sin números: entre el equipo, de los clientes del portal y de las reuniones."
        density="ops"
        backHref="/erp/settings"
        backLabel="Configuración"
        actions={
          editable ? (
            <Button variant="primary" onClick={() => void guardar()} loading={guardando} disabled={!cambiado}>
              Guardar
            </Button>
          ) : undefined
        }
      />
      {error ? <InlineAlert variant="danger" message={error} /> : null}
      {vista && !vista.video ? (
        <InlineAlert variant="warning" message="El servidor de video aún no está instalado: puedes dejar todo listo, pero nadie podrá llamar hasta que se instale." />
      ) : null}
      {vista && !editable ? <InlineAlert variant="info" message="Solo dirección cambia las llamadas. Aquí puedes consultarlas." /> : null}
      {!borrador ? (
        <SkeletonRows rows={6} />
      ) : (
        <>
          <Section title="Módulo" dense>
            <ul className={s.lista}>
              {interruptor("activo", "Llamadas encendidas", "Apagado, nadie ve los botones de llamar ni le suena nada.")}
              {interruptor("iaRecepcion", "La IA contesta a los clientes", "Escucha qué necesita y lo pasa al área. Apagada, el cliente elige el área con botones.")}
              {interruptor("minuta", "Minuta de cada llamada", "Se graba y al colgar se escribe la minuta. La ven quienes estuvieron, sus jefes y dirección.")}
              {interruptor("invitadosPorLink", "Invitados con link", "Las reuniones con videollamada dan un link para gente de fuera, válido ese día.")}
              <li className={s.fila}>
                <div className={s.texto}>
                  <span className={s.etiqueta}>Segundos que suena cada tanda</span>
                  <span className={s.ayuda}>Si nadie contesta, pasa a la siguiente tanda. Entre 10 y 60.</span>
                </div>
                <input
                  type="number"
                  min={10}
                  max={60}
                  value={borrador.timbreSeg}
                  disabled={!editable}
                  onChange={(e) => poner("timbreSeg", Math.max(10, Math.min(60, Number(e.target.value) || 20)))}
                  style={{ width: 90, minHeight: 40 }}
                  aria-label="Segundos que suena cada tanda"
                />
              </li>
            </ul>
          </Section>

          {CARRILES.map((carril) => {
            const tandas = borrador.carriles[carril].map((t) => t.userIds);
            return (
              <Section key={carril} title={`A quién le suena: ${ETIQUETA_CARRIL[carril]}`} subtitle={AYUDA_CARRIL[carril]} dense>
                <ol className={s.lista}>
                  {tandas.map((ids, i) => (
                    <li key={i} className={s.fila}>
                      <div className={s.texto}>
                        <span className={s.etiqueta}>{i === 0 ? "Suenan primero" : `Si nadie contesta (${i + 1}.ª tanda)`}</span>
                        <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {ids.map((id) => (
                            <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 999, background: "var(--ui-bg-2, rgba(0,0,0,.05))", fontSize: 13 }}>
                              {nombres.get(id) ?? `#${id}`}
                              {editable ? (
                                <button type="button" aria-label={`Quitar a ${nombres.get(id) ?? id}`} onClick={() => ponerTandas(carril, (t) => t.map((x, j) => (j === i ? x.filter((y) => y !== id) : x)))} style={{ border: 0, background: "none", cursor: "pointer", fontSize: 14, minWidth: 24, minHeight: 24 }}>
                                  ×
                                </button>
                              ) : null}
                            </span>
                          ))}
                          {!ids.length ? <span className={s.ayuda}>Nadie todavía.</span> : null}
                        </span>
                      </div>
                      {editable ? (
                        <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <select
                            aria-label="Agregar persona a esta tanda"
                            value=""
                            onChange={(e) => {
                              const id = Number(e.target.value);
                              if (id) ponerTandas(carril, (t) => t.map((x, j) => (j === i && !x.includes(id) && x.length < 6 ? [...x, id] : x)));
                            }}
                            style={{ minHeight: 40 }}
                          >
                            <option value="">Agregar persona…</option>
                            {colegas
                              .filter((c) => !ids.includes(c.id))
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.nombre}
                                </option>
                              ))}
                          </select>
                          <Button size="sm" variant="secondary" onClick={() => ponerTandas(carril, (t) => t.filter((_, j) => j !== i))}>
                            Quitar tanda
                          </Button>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
                {editable && tandas.length < 4 ? (
                  <Button size="sm" variant="secondary" onClick={() => ponerTandas(carril, (t) => [...t, []])}>
                    Agregar tanda
                  </Button>
                ) : null}
              </Section>
            );
          })}

          {/* Políticas de Adam (18-12-2026). Las aplica el servidor; aquí quedan escritas para que todos las conozcan. */}
          <Section title="Políticas con clientes" subtitle="Las aplica la plataforma en la web y en las apps; no se pueden saltar." dense>
            <ul className={s.lista}>
              {POLITICAS.map(([titulo, texto]) => (
                <li key={titulo} className={s.fila}>
                  <div className={s.texto}>
                    <span className={s.etiqueta}>{titulo}</span>
                    <span className={s.ayuda}>{texto}</span>
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section
            title="Cuentas clave"
            subtitle="Solo estos clientes pasan a dirección cuando piden a la gerencia; los demás van a Clientes y cotizaciones."
            dense
          >
            {!cuentas ? (
              <SkeletonRows rows={3} />
            ) : !cuentas.length ? (
              <p className={s.ayuda}>Todavía no hay clientes de servicio.</p>
            ) : (
              <>
                <input
                  type="search"
                  placeholder="Buscar cliente…"
                  value={filtro}
                  onChange={(e) => setFiltro(e.target.value)}
                  aria-label="Buscar cliente"
                  style={{ width: "100%", maxWidth: 360, minHeight: 40, marginBottom: 8 }}
                />
                <ul className={s.lista}>
                  {cuentasVisibles.map((c) => (
                    <li key={c.id} className={s.fila}>
                      <div className={s.texto}>
                        <span className={s.etiqueta}>{c.nombre}</span>
                      </div>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44 }}>
                        <input type="checkbox" checked={c.cuentaClave} disabled={!editable} onChange={(e) => void marcar(c, e.target.checked)} />
                        {c.cuentaClave ? "Cuenta clave" : "Normal"}
                      </label>
                    </li>
                  ))}
                </ul>
                {!filtro && cuentas.length > cuentasVisibles.length ? (
                  <p className={s.ayuda}>Busca para ver los otros {cuentas.length - cuentasVisibles.length} clientes.</p>
                ) : null}
              </>
            )}
          </Section>

          <Section title="Últimas llamadas" subtitle={vista?.puedeEditar ? "Todas las de la empresa." : "Las tuyas."} dense>
            {!historial ? (
              <SkeletonRows rows={3} />
            ) : !historial.length ? (
              <p className={s.ayuda}>Todavía no hay llamadas.</p>
            ) : (
              <ul className={s.lista}>
                {historial.map((h) => (
                  <li key={h.id} className={s.fila}>
                    <div className={s.texto}>
                      <span className={s.etiqueta}>
                        {h.cliente ?? h.personas.map((p) => p.nombre.split(" ")[0]).join(", ")}
                        {h.carril ? ` · ${ETIQUETA_CARRIL[h.carril]}` : ""}
                      </span>
                      <span className={s.ayuda}>
                        {new Date(h.inicio).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })}
                        {h.duracionSeg != null ? ` · ${Math.max(1, Math.round(h.duracionSeg / 60))} min` : ""}
                        {h.motivo ? ` · ${h.motivo}` : ""}
                      </span>
                    </div>
                    <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: h.estado === "PERDIDA" ? "var(--ui-danger, #c0392b)" : "inherit" }}>{ESTADO[h.estado]}</span>
                      {h.meetingId ? (
                        <a href={`/erp/reuniones?id=${h.meetingId}`} style={{ fontSize: 13 }}>
                          Minuta
                        </a>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
