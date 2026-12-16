"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Field, Input, RecordSection } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import { guardarReparto, type PartidaPlan, type PlaneacionProyecto } from "@/lib/proyectos-api";
import styles from "./secciones.module.css";

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clave = (userId: number, concepto: string) => `${userId}:${concepto}`;
const numero = (v: string | undefined) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * Lo que va debajo de cada cantidad. Una pieza suelta repartida en muchos días redondea a cero por día,
 * y «0 por día» se lee como «no le toca»: ahí se dice cuántas son en todo el plazo.
 */
export function textoPorDia(cantidad: number, porDia: number | null | undefined, dias: number): string | undefined {
  if (porDia == null) return undefined;
  if (cantidad > 0 && porDia === 0 && dias > 0) return `${cantidad} en los ${dias} días`;
  return `${porDia} por día`;
}

/**
 * El mismo cálculo de la API con lo que se va escribiendo: horas de cada persona, cuánto le toca por día y lo que
 * falta por repartir de cada partida. La API es la que manda al guardar.
 */
export function calcularReparto(partidas: readonly PartidaPlan[], userIds: readonly number[], valores: Record<string, string>, dias: number, jornada: number) {
  const personas: Record<number, { horas: number; horasPorDia: number | null; pasaLaJornada: boolean; porDia: Record<string, number | null> }> = {};
  for (const id of userIds) {
    const horas = r2(partidas.reduce((t, p) => t + numero(valores[clave(id, p.concepto)]) * p.horasPorUnidad, 0));
    const horasPorDia = dias > 0 ? r1(horas / dias) : null;
    personas[id] = {
      horas,
      horasPorDia,
      pasaLaJornada: horasPorDia != null && horasPorDia > jornada,
      porDia: Object.fromEntries(partidas.map((p) => [p.concepto, dias > 0 ? r1(numero(valores[clave(id, p.concepto)]) / dias) : null])),
    };
  }
  return {
    personas,
    partidas: partidas.map((p) => {
      const repartido = r2(userIds.reduce((t, id) => t + numero(valores[clave(id, p.concepto)]), 0));
      return { concepto: p.concepto, cantidad: p.cantidad, repartido, falta: r2(p.cantidad - repartido) };
    }),
  };
}

/**
 * Reparto del plan por persona (punto 3.5; Adam, 13-12-2026): el sistema divide cada partida entre la gente de campo
 * del equipo y quien lleva el proyecto le da a cada quien lo que crea más apto. Dice cuánto le toca a cada persona por
 * día para terminar en los días estipulados y no deja repartir más de lo que tiene el plan.
 */
export default function RepartoPorPersona({
  proyectoId,
  token,
  plan,
  puedeEditar,
  onGuardado,
}: {
  proyectoId: number;
  token: string;
  plan: PlaneacionProyecto;
  puedeEditar: boolean;
  onGuardado: (nuevo: PlaneacionProyecto) => void;
}) {
  const reparto = plan.reparto ?? null;
  const [valores, setValores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);

  // Cada vez que llega un reparto de la API (al abrir, al guardar el plan o el reparto) los campos parten de ahí.
  useEffect(() => {
    const inicial: Record<string, string> = {};
    for (const p of reparto?.personas ?? []) for (const x of p.partidas) inicial[clave(p.userId, x.concepto)] = x.cantidad ? String(x.cantidad) : "";
    setValores(inicial);
  }, [reparto]);

  const partidas = useMemo(
    () => (reparto ? reparto.partidas.map((r) => plan.partidas.find((p) => p.concepto === r.concepto)).filter((p): p is PartidaPlan => Boolean(p)) : []),
    [reparto, plan.partidas],
  );
  const ids = useMemo(() => (reparto?.personas ?? []).map((p) => p.userId), [reparto]);
  const vivo = useMemo(() => calcularReparto(partidas, ids, valores, reparto?.dias ?? 0, plan.jornada), [partidas, ids, valores, reparto?.dias, plan.jornada]);

  if (!reparto) return null;

  const deMas = vivo.partidas.filter((p) => p.falta < 0);
  const faltan = vivo.partidas.filter((p) => p.falta > 0);
  const gente = reparto.personas.length;

  const cambiar = (userId: number, concepto: string, valor: string) => {
    setGuardado(false);
    setValores((v) => ({ ...v, [clave(userId, concepto)]: valor }));
  };

  async function mandar(datos: Parameters<typeof guardarReparto>[2]) {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      onGuardado(await guardarReparto(token, proyectoId, datos));
      setGuardado(true);
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar el reparto."));
    } finally {
      setOcupado(false);
    }
  }

  const guardar = () =>
    mandar({
      reparto: reparto.personas.flatMap((p) =>
        partidas
          .map((x) => ({ userId: p.userId, concepto: x.concepto, cantidad: numero(valores[clave(p.userId, x.concepto)]) }))
          .filter((x) => x.cantidad > 0),
      ),
    });

  const dias = reparto.dias > 0 ? ` Para terminar en ${reparto.dias} ${reparto.dias === 1 ? "día" : "días"} de trabajo.` : "";
  return (
    <RecordSection
      title="Reparto por persona"
      subtitle={
        gente === 0
          ? "Suma al equipo a quienes van a trabajar en campo (ingeniero, instalador o apoyo) y aquí se les reparte el plan."
          : reparto.origen === "AJUSTADO"
            ? `Ajustado por quien lleva el proyecto.${dias}`
            : `El sistema lo repartió parejo entre ${gente} ${gente === 1 ? "persona" : "personas"} de campo. Dale a cada quien lo que creas más apto.${dias}`
      }
    >
      {gente > 0 ? (
        <div className={styles.pila}>
          {error ? <Alert tone="danger" title="No se guardó el reparto">{error}</Alert> : null}
          <ul className={styles.lista}>
            {reparto.personas.map((p) => {
              const suyo = vivo.personas[p.userId];
              return (
                <li key={p.userId} className={`${styles.fila} ${styles.filaEdicion}`} aria-label={p.nombre}>
                  <div className={styles.principal}>
                    <span className={styles.tituloFila}>
                      {p.nombre}
                      {suyo?.pasaLaJornada ? <Badge tone="warning">Más de su jornada de {plan.jornada} h</Badge> : null}
                    </span>
                    <span className={styles.meta}>
                      {[`${suyo?.horas ?? 0} h en total`, suyo?.horasPorDia != null ? `${suyo.horasPorDia} h al día` : null].filter(Boolean).join(" · ")}
                    </span>
                    <div className={styles.campos}>
                      {partidas.map((x) => {
                        const porDia = suyo?.porDia[x.concepto];
                        return (
                          <Field key={x.concepto} label={x.concepto} hint={textoPorDia(numero(valores[clave(p.userId, x.concepto)]), porDia, reparto.dias)}>
                            <Input
                              aria-label={`${x.concepto} de ${p.nombre}`}
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={x.cantidad}
                              value={valores[clave(p.userId, x.concepto)] ?? ""}
                              disabled={!puedeEditar || ocupado}
                              onChange={(e) => cambiar(p.userId, x.concepto, e.target.value)}
                            />
                          </Field>
                        );
                      })}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {deMas.map((p) => (
            <Alert key={p.concepto} tone="danger">
              Repartiste {p.repartido} de «{p.concepto}» y el plan tiene {p.cantidad}.
            </Alert>
          ))}
          {faltan.map((p) => (
            <Alert key={p.concepto} tone="warning">
              {p.falta === 1 ? "Falta" : "Faltan"} {p.falta} de «{p.concepto}» por repartir.
            </Alert>
          ))}

          {puedeEditar ? (
            <div className={styles.accionesPlan}>
              <Button type="button" variant="primary" loading={ocupado} disabled={ocupado || deMas.length > 0} onClick={() => void guardar()}>
                Guardar reparto
              </Button>
              {reparto.origen === "AJUSTADO" ? (
                <Button type="button" variant="ghost" disabled={ocupado} onClick={() => void mandar({ parejo: true })}>
                  Volver al reparto parejo
                </Button>
              ) : null}
              {guardado ? <span className={styles.tenue} role="status">Reparto guardado.</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </RecordSection>
  );
}
