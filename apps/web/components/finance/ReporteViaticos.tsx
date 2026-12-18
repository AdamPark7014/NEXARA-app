"use client";

/**
 * Reporte de viáticos (Adam, 18-12-2026: «el versus del total del mes… o dinámico por fechas de solicitados versus los
 * que se comprobaron… y por persona»). Las cuentas las hace la API; aquí solo se eligen fechas y se enseñan.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchReporteViaticos, type ReporteViaticos as Reporte, type TotalesReporte } from "@/lib/gestion-viaticos-api";
import s from "./ReporteViaticos.module.css";

const dinero = (n: number) =>
  n.toLocaleString("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const nombreMes = (mes: string) => {
  const [y, m] = mes.split("-");
  return `${MESES[Number(m) - 1] ?? m} ${y}`;
};
const hoyMx = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
/** Mes anterior a `mes` (AAAA-MM). */
export const mesAnterior = (mes: string) => {
  const [y, m] = mes.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};

type Modo = "MES" | "FECHAS";

export default function ReporteViaticos({ token }: { token: string | null }) {
  const mesHoy = hoyMx().slice(0, 7);
  const [modo, setModo] = useState<Modo>("MES");
  const [mes, setMes] = useState(mesHoy);
  const [desde, setDesde] = useState(`${mesHoy}-01`);
  const [hasta, setHasta] = useState(hoyMx());
  const [persona, setPersona] = useState<number | null>(null);
  const [datos, setDatos] = useState<Reporte | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const peticion = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const n = ++peticion.current;
    setCargando(true);
    setError(null);
    try {
      const q = modo === "MES" ? { mes } : { desde, hasta };
      const r = await fetchReporteViaticos(token, { ...q, usuarioId: persona ?? undefined });
      if (n === peticion.current) setDatos(r);
    } catch (e) {
      if (n === peticion.current) setError((e as Error).message);
    } finally {
      if (n === peticion.current) setCargando(false);
    }
  }, [token, modo, mes, desde, hasta, persona]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const t = datos?.totales;
  const nombrePersona = persona != null ? datos?.personas.find((p) => p.usuarioId === persona)?.nombre : null;

  return (
    <section className={s.reporte} aria-busy={cargando}>
      <div className={s.filtros}>
        <div className={s.segmento} role="group" aria-label="Periodo">
          <button type="button" aria-pressed={modo === "MES"} className={modo === "MES" ? s.segActivo : s.seg} onClick={() => setModo("MES")}>
            Por mes
          </button>
          <button type="button" aria-pressed={modo === "FECHAS"} className={modo === "FECHAS" ? s.segActivo : s.seg} onClick={() => setModo("FECHAS")}>
            Por fechas
          </button>
        </div>
        {modo === "MES" ? (
          <label className={s.campo}>
            <span>Mes</span>
            <input type="month" value={mes} max={mesHoy} onChange={(e) => e.target.value && setMes(e.target.value)} />
          </label>
        ) : (
          <>
            <label className={s.campo}>
              <span>Desde</span>
              <input type="date" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} />
            </label>
            <label className={s.campo}>
              <span>Hasta</span>
              <input type="date" value={hasta} onChange={(e) => e.target.value && setHasta(e.target.value)} />
            </label>
          </>
        )}
        {persona != null ? (
          <button type="button" className={s.quitar} onClick={() => setPersona(null)}>
            {nombrePersona ?? "Una persona"} · Ver a todos
          </button>
        ) : null}
      </div>

      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}

      {!t && cargando ? <div className={s.esqueleto} /> : null}

      {t ? (
        <>
          <div className={s.tarjetas}>
            <Cifra titulo="Solicitado" valor={t.solicitado} detalle={`${t.viaticos} ${t.viaticos === 1 ? "viático" : "viáticos"}`} />
            <Cifra titulo="Aprobado" valor={t.aprobado} detalle={t.enTramite > 0 ? `${dinero(t.enTramite)} en trámite` : undefined} />
            <Cifra titulo="Comprobado" valor={t.comprobado} detalle={`${t.porcentaje} % de lo aprobado`} />
            <Cifra
              titulo="Falta comprobar o devolver"
              valor={t.porComprobar}
              tono={t.porComprobar > 0 ? "alerta" : "ok"}
              detalle={t.excedente > 0 ? `${dinero(t.excedente)} gastado de más` : undefined}
            />
          </div>
          <Barra t={t} />

          {t.viaticos === 0 ? (
            <p className={s.vacio}>No hay viáticos solicitados en este periodo.</p>
          ) : (
            <>
              <h3 className={s.subtitulo}>Por persona</h3>
              <div className={s.tablaCaja}>
                <table className={s.tabla}>
                  <thead>
                    <tr>
                      <th scope="col">Persona</th>
                      <th scope="col">Solicitado</th>
                      <th scope="col">Aprobado</th>
                      <th scope="col">Comprobado</th>
                      <th scope="col">Falta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos!.personas.map((p) => (
                      <tr key={p.usuarioId}>
                        <th scope="row">
                          <button type="button" className={s.enlace} onClick={() => setPersona(persona === p.usuarioId ? null : p.usuarioId)}>
                            {p.nombre}
                          </button>
                          <span className={s.mini}>
                            {p.viaticos} · {p.porcentaje} %
                          </span>
                        </th>
                        <td>{dinero(p.solicitado)}</td>
                        <td>{dinero(p.aprobado)}</td>
                        <td>
                          {dinero(p.comprobado)}
                          {p.enRevision > 0 ? <span className={s.mini}>{dinero(p.enRevision)} en revisión</span> : null}
                        </td>
                        <td className={p.porComprobar > 0 ? s.alerta : s.ok}>{dinero(p.porComprobar)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {datos!.meses.length > 1 ? (
                <>
                  <h3 className={s.subtitulo}>Por mes</h3>
                  <div className={s.tablaCaja}>
                    <table className={s.tabla}>
                      <thead>
                        <tr>
                          <th scope="col">Mes</th>
                          <th scope="col">Solicitado</th>
                          <th scope="col">Aprobado</th>
                          <th scope="col">Comprobado</th>
                          <th scope="col">Falta</th>
                        </tr>
                      </thead>
                      <tbody>
                        {datos!.meses.map((m) => (
                          <tr key={m.mes}>
                            <th scope="row">{nombreMes(m.mes)}</th>
                            <td>{dinero(m.solicitado)}</td>
                            <td>{dinero(m.aprobado)}</td>
                            <td>{dinero(m.comprobado)}</td>
                            <td className={m.porComprobar > 0 ? s.alerta : s.ok}>{dinero(m.porComprobar)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : modo === "MES" ? (
                <button type="button" className={s.enlace} onClick={() => setMes(mesAnterior(mes))}>
                  Ver {nombreMes(mesAnterior(mes))}
                </button>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </section>
  );
}

function Cifra(p: { titulo: string; valor: number; detalle?: string; tono?: "alerta" | "ok" }) {
  return (
    <div className={s.tarjeta}>
      <span className={s.tarjetaTitulo}>{p.titulo}</span>
      <strong className={p.tono === "alerta" ? s.alerta : p.tono === "ok" ? s.ok : undefined}>{dinero(p.valor)}</strong>
      {p.detalle ? <span className={s.mini}>{p.detalle}</span> : null}
    </div>
  );
}

/** Lo aprobado partido en comprobado y lo que falta. */
function Barra({ t }: { t: TotalesReporte }) {
  if (t.aprobado <= 0) return null;
  const comp = Math.min(100, (Math.min(t.comprobado, t.aprobado) / t.aprobado) * 100);
  return (
    <div className={s.barra} role="img" aria-label={`Comprobado ${t.porcentaje} % de lo aprobado`}>
      <span className={s.barraComp} style={{ width: `${comp}%` }} />
    </div>
  );
}
