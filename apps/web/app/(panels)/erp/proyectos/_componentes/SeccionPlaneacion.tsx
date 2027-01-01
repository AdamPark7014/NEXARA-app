"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Field, Input, RecordSection, Select } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import {
  guardarPlaneacion,
  obtenerPlaneacion,
  type FechaEsperadaProyecto,
  type PlaneacionProyecto,
} from "@/lib/proyectos-api";
import RepartoPorPersona from "./RepartoPorPersona";
import styles from "./secciones.module.css";

type Fila = { concepto: string; cantidad: string; horasPorUnidad: string };

type Veredicto = { texto: string; tono: "neutral" | "success" | "danger" | "info" };

const RENDIMIENTO: Record<PlaneacionProyecto["rendimiento"]["estado"], Veredicto> = {
  EFICIENTE: { texto: "Eficiente", tono: "success" },
  EN_TIEMPO: { texto: "En tiempo", tono: "info" },
  DEFICIENTE: { texto: "Deficiente", tono: "danger" },
  SIN_PLAN: { texto: "Sin plan", tono: "neutral" },
  SIN_HORAS: { texto: "Sin horas todavía", tono: "neutral" },
  EN_CURSO: { texto: "En curso", tono: "info" },
};

/**
 * Lo que dice la etiqueta del plan. El veredicto lo da la API; aquí solo se escribe. Sin horas
 * trabajadas no se califica (una API anterior mandaba «Eficiente, -100 %» en ese caso) y a medio
 * proyecto se dice cuánto lleva de las horas, no una desviación que todavía no existe.
 */
export function veredictoDelPlan(plan: Pick<PlaneacionProyecto, "rendimiento" | "horasReales">): Veredicto {
  const { estado, desviacionPct, usadoPct } = plan.rendimiento;
  if (estado === "SIN_HORAS" || (estado === "EFICIENTE" && !(plan.horasReales > 0))) return RENDIMIENTO.SIN_HORAS;
  const base = RENDIMIENTO[estado] ?? RENDIMIENTO.SIN_PLAN;
  if (estado === "EN_CURSO") return usadoPct != null ? { ...base, texto: `En curso: lleva ${usadoPct} % de las horas` } : base;
  if (desviacionPct == null) return base;
  return { ...base, texto: `${base.texto} (${desviacionPct > 0 ? "+" : ""}${desviacionPct} %)` };
}

const numero = (v: string) => {
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export type JornadaEmpresa = { normal: number; maxima: number };

/** De fábrica; la empresa los cambia en Parámetros › Proyectos y llegan con la planeación. */
export const JORNADA_FABRICA: JornadaEmpresa = { normal: 8, maxima: 12 };

/** El mismo cálculo de la API, para ver el resultado mientras se escribe. La API es la que manda al guardar. */
export function calcularPlan(filas: Fila[], personas: number, jornada: number, empresa: JornadaEmpresa = JORNADA_FABRICA) {
  const horas = filas.reduce((s, f) => s + numero(f.cantidad) * numero(f.horasPorUnidad), 0);
  const gente = Math.max(1, Math.floor(personas || 1));
  const dia = Math.min(empresa.maxima, Math.max(1, jornada || empresa.normal));
  return {
    horas: Math.round(horas * 10) / 10,
    porPersona: Math.round((horas / gente) * 10) / 10,
    dias: horas ? Math.ceil(horas / (gente * dia)) : 0,
  };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const diaEnPalabras = (clave: string) => `${Number(clave.slice(8, 10))} ${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(0, 4)}`;

/** La fecha esperada en una frase (punto 3.11). La cuenta la hace la API; aquí solo se dice. */
export function textoFechaEsperada(f: FechaEsperadaProyecto | null | undefined): string | null {
  if (!f) return null;
  if (f.estado === "SIN_PENDIENTE" || !f.fecha) return "Las horas del plan ya están trabajadas.";
  const dias = Math.abs(f.diferenciaDias ?? 0);
  const cuantos = `${dias} ${dias === 1 ? "día" : "días"}`;
  const contraElPlan =
    f.estado === "SE_ALARGA"
      ? `, ${cuantos} después del fin planeado.`
      : f.estado === "SE_ACORTA"
        ? `, ${cuantos} antes del fin planeado.`
        : f.estado === "EN_FECHA"
          ? ", la misma del fin planeado."
          : ". Falta el fin planeado para saber si se alarga o se acorta.";
  const gente =
    f.personas < f.personasDelPlan
      ? ` Hoy hay ${f.personas} de las ${f.personasDelPlan} personas del plan.`
      : f.personas > f.personasDelPlan
        ? ` Hoy hay ${f.personas} personas de campo; el plan decía ${f.personasDelPlan}.`
        : "";
  return `Fecha esperada: ${diaEnPalabras(f.fecha)}${contraElPlan}${gente}`;
}

/**
 * Planeación del proyecto (Adam, 13-12-2026): cantidades, cuánta gente y cuántas horas por día; de ahí salen las
 * horas y los días. Con la holgura de la empresa (±10 % de fábrica) se dice si va eficiente, en tiempo o deficiente.
 */
export default function SeccionPlaneacion({ proyectoId, token, puedeEditar }: { proyectoId: number; token: string; puedeEditar: boolean }) {
  const [plan, setPlan] = useState<PlaneacionProyecto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [personas, setPersonas] = useState("1");
  const [jornada, setJornada] = useState("8");
  const [turno, setTurno] = useState<"DIA" | "NOCHE">("DIA");
  const [foraneo, setForaneo] = useState(false);

  const pintar = useCallback((p: PlaneacionProyecto) => {
    setPlan(p);
    const base = p.tienePlan ? p.partidas : p.sugeridas;
    setFilas(base.map((x) => ({ concepto: x.concepto, cantidad: x.cantidad ? String(x.cantidad) : "", horasPorUnidad: String(x.horasPorUnidad) })));
    setPersonas(String(p.personas));
    setJornada(String(p.jornada));
    setTurno(p.turno);
    setForaneo(p.foraneo);
  }, []);

  useEffect(() => {
    setError(null);
    obtenerPlaneacion(token, proyectoId)
      .then(pintar)
      .catch((e: unknown) => setError(formatApiError(e, "No se pudo leer la planeación.")));
  }, [token, proyectoId, pintar]);

  const empresa = useMemo<JornadaEmpresa>(
    () => ({ normal: plan?.jornadaNormal ?? JORNADA_FABRICA.normal, maxima: plan?.jornadaMaxima ?? JORNADA_FABRICA.maxima }),
    [plan?.jornadaNormal, plan?.jornadaMaxima],
  );
  const vivo = useMemo(() => calcularPlan(filas, Number(personas), Number(jornada), empresa), [filas, personas, jornada, empresa]);

  if (!plan) {
    return error ? <Alert tone="danger" title="No se pudo cargar">{error}</Alert> : <p className={styles.tenue} role="status">Cargando…</p>;
  }

  const cambiar = (i: number, campo: keyof Fila, valor: string) => {
    setGuardado(false);
    setFilas((f) => f.map((x, j) => (j === i ? { ...x, [campo]: valor } : x)));
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const nuevo = await guardarPlaneacion(token, proyectoId, {
        foraneo,
        turno,
        horasPorDia: Math.min(empresa.maxima, Math.max(1, Math.round(Number(jornada) || empresa.normal))),
        personas: Math.max(1, Math.round(Number(personas) || 1)),
        partidas: filas
          // Sin cantidad todavía también se guarda: si no, el concepto escrito desaparecía al guardar.
          .filter((f) => f.concepto.trim())
          .map((f) => ({ concepto: f.concepto.trim(), cantidad: numero(f.cantidad), horasPorUnidad: numero(f.horasPorUnidad) })),
      });
      pintar(nuevo);
      setGuardado(true);
    } catch (err) {
      setError(formatApiError(err, "No se pudo guardar la planeación."));
    } finally {
      setGuardando(false);
    }
  }

  const r = veredictoDelPlan(plan);
  return (
    <div className={styles.pila}>
      <form className={styles.pila} onSubmit={guardar} noValidate>
        {error ? <Alert tone="danger" title="No se guardó">{error}</Alert> : null}
        <RecordSection
          title="Planeación"
          subtitle={
            vivo.horas
              ? `${vivo.horas} horas de trabajo: ${vivo.porPersona} por persona, ${vivo.dias} ${vivo.dias === 1 ? "día" : "días"} de jornada.`
              : "Escribe las cantidades y sale cuántas horas y días lleva."
          }
          end={plan.tienePlan ? <Badge tone={r.tono}>{r.texto}</Badge> : null}
        >
          <div className={styles.campos}>
            <Field label="Personas">
              <Input type="number" inputMode="numeric" min={1} max={200} value={personas} disabled={!puedeEditar} onChange={(e) => { setGuardado(false); setPersonas(e.target.value); }} />
            </Field>
            <Field label="Horas por día">
              <Input type="number" inputMode="numeric" min={1} max={empresa.maxima} value={jornada} disabled={!puedeEditar} onChange={(e) => { setGuardado(false); setJornada(e.target.value); }} />
            </Field>
            <Field label="Turno">
              <Select value={turno} disabled={!puedeEditar} onChange={(e) => { setGuardado(false); setTurno(e.target.value as "DIA" | "NOCHE"); }}>
                <option value="DIA">De día</option>
                <option value="NOCHE">De noche</option>
              </Select>
            </Field>
            <Field label="Lugar">
              <Select value={foraneo ? "1" : "0"} disabled={!puedeEditar} onChange={(e) => { setGuardado(false); setForaneo(e.target.value === "1"); }}>
                <option value="0">Local</option>
                <option value="1">Foráneo (hospedaje y casetas)</option>
              </Select>
            </Field>
          </div>
        </RecordSection>

        <RecordSection
          title="Cantidades"
          subtitle="Horas por unidad: lo que tarda una persona en una pieza o en un metro."
        >
          <div className={`${styles.filaPlan} ${styles.filaPlanCabeza}`} aria-hidden>
            <span>Concepto</span>
            <span>Cantidad</span>
            <span>Horas por unidad</span>
            <span className={styles.cifraFila}>Total</span>
          </div>
          <ul className={styles.lista}>
            {filas.map((f, i) => (
              <li key={i} className={styles.filaPlan}>
                <Input aria-label="Concepto" placeholder="Concepto" value={f.concepto} disabled={!puedeEditar} onChange={(e) => cambiar(i, "concepto", e.target.value)} />
                <Input aria-label={`Cantidad de ${f.concepto || "concepto"}`} placeholder="Cantidad" type="number" inputMode="decimal" min={0} value={f.cantidad} disabled={!puedeEditar} onChange={(e) => cambiar(i, "cantidad", e.target.value)} />
                <Input aria-label={`Horas por unidad de ${f.concepto || "concepto"}`} placeholder="Horas c/u" type="number" inputMode="decimal" min={0} step="0.05" value={f.horasPorUnidad} disabled={!puedeEditar} onChange={(e) => cambiar(i, "horasPorUnidad", e.target.value)} />
                <span className={styles.cifraFila}>{Math.round(numero(f.cantidad) * numero(f.horasPorUnidad) * 10) / 10} h</span>
              </li>
            ))}
          </ul>
          {/* Al final de la lista: ahí aparece el renglón nuevo. */}
          {puedeEditar ? (
            <div>
              <Button type="button" size="sm" variant="ghost" onClick={() => setFilas((f) => [...f, { concepto: "", cantidad: "", horasPorUnidad: "1" }])}>
                + Concepto
              </Button>
            </div>
          ) : null}
        </RecordSection>

        {plan.tienePlan ? (
          <p className={styles.tenue}>
            Van {plan.horasReales} h trabajadas de {plan.horasPersona} h planeadas. En tiempo es entre {plan.horasMinimas} y {plan.horasMaximas} h.
          </p>
        ) : null}

        {textoFechaEsperada(plan.fechaEsperada) ? <p className={styles.tenue}>{textoFechaEsperada(plan.fechaEsperada)}</p> : null}

        {puedeEditar ? (
          <div className={styles.accionesPlan}>
            <Button type="submit" variant="primary" loading={guardando} disabled={guardando}>
              Guardar planeación
            </Button>
            {guardado ? <span className={styles.tenue} role="status">Guardado.</span> : null}
          </div>
        ) : null}
      </form>
      {/* Fuera del formulario del plan: el reparto se guarda aparte y un Enter aquí no debe guardar el plan. Al
          guardarlo solo se refresca lo leído (`setPlan`): lo que se esté escribiendo en el plan sin guardar se queda. */}
      {plan.tienePlan ? <RepartoPorPersona proyectoId={proyectoId} token={token} plan={plan} puedeEditar={puedeEditar} onGuardado={setPlan} /> : null}
    </div>
  );
}
