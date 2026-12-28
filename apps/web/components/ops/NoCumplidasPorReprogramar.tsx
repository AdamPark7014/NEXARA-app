"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Alert, Button, Checkbox, Field, Input } from "@/components/base";
import PersonaEnLinea from "@/components/ui/PersonaEnLinea";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import {
  fetchNoCumplidasPorReprogramar,
  reprogramarNoCumplidasEnLote,
  type NoCumplidaPorReprogramar,
} from "@/lib/ops-activities-api";
import s from "./NoCumplidasPorReprogramar.module.css";

const ZONA = "America/Mexico_City";

/** «lun 21 dic, 10:30 a. m.» en la hora de la empresa. */
export function cuando(iso: string | null | undefined): string {
  if (!iso) return "sin fecha";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "sin fecha";
  return d.toLocaleString("es-MX", {
    timeZone: ZONA,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** El día `AAAA-MM-DD` de hoy en la hora de la empresa (lo mínimo que acepta el campo de fecha). */
function hoyEmpresa(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: ZONA });
}

/**
 * «No cumplidas por reprogramar» (plan a 10, ola 2): las actividades no cumplidas de quien manda, para reabrirlas
 * varias a la vez con un solo motivo. Por omisión pasan al siguiente día laborable a la hora que tenían. Si no hay
 * ninguna, no se pinta nada.
 */
export default function NoCumplidasPorReprogramar({ token }: { token: string }) {
  const [items, setItems] = useState<NoCumplidaPorReprogramar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: "success" | "warning"; texto: string } | null>(null);
  const [elegidas, setElegidas] = useState<Set<number>>(new Set());
  const [otroDia, setOtroDia] = useState("");
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    const n = ++pedido.current;
    setError(null);
    try {
      const r = await fetchNoCumplidasPorReprogramar(token);
      if (n !== pedido.current) return;
      setItems(r.items);
      setElegidas((prev) => new Set([...prev].filter((id) => r.items.some((i) => i.id === id))));
    } catch (e) {
      if (n === pedido.current) setError(formatApiError(e, "No se pudieron cargar las actividades no cumplidas."));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const todas = useMemo(() => (items ?? []).map((i) => i.id), [items]);
  const todasElegidas = todas.length > 0 && todas.every((id) => elegidas.has(id));

  const alternar = (id: number) =>
    setElegidas((prev) => {
      const sig = new Set(prev);
      if (sig.has(id)) sig.delete(id);
      else sig.add(id);
      return sig;
    });

  const reprogramar = () => {
    const ids = [...elegidas];
    if (!ids.length) return;
    const destino = otroDia ? `el ${cuando(`${otroDia}T18:00:00Z`).split(",")[0]}` : "el siguiente día laborable";
    setPedir({
      titulo: ids.length === 1 ? "Reprogramar 1 actividad" : `Reprogramar ${ids.length} actividades`,
      descripcion: `Pasan a ${destino}, a la hora que tenía cada una. El incumplimiento queda registrado y a cada persona le llega el aviso.`,
      etiqueta: "Motivo",
      placeholder: "Ej.: Se cruzó con la urgencia de IPADE",
      minimo: 10,
      confirmar: "Reprogramar",
      fn: async (motivo) => {
        const r = await reprogramarNoCumplidasEnLote(token, ids, motivo, otroDia || undefined);
        const fallas = r.resultados.filter((x) => !x.ok);
        setAviso(
          fallas.length
            ? {
                tono: "warning",
                texto: `Se reprogramaron ${r.reprogramadas}. No se pudieron ${fallas.length}: ${fallas
                  .map((f) => `${items?.find((i) => i.id === f.id)?.titulo ?? `#${f.id}`} (${f.error})`)
                  .join("; ")}`,
              }
            : { tono: "success", texto: r.reprogramadas === 1 ? "Se reprogramó la actividad." : `Se reprogramaron ${r.reprogramadas} actividades.` },
        );
        setElegidas(new Set(fallas.map((f) => f.id)));
        await cargar();
      },
    });
  };

  if (error) {
    return (
      <section className={s.caja} aria-label="No cumplidas por reprogramar">
        <Alert tone="danger" action={<Button variant="secondary" size="sm" onClick={() => void cargar()}>Reintentar</Button>}>
          {error}
        </Alert>
      </section>
    );
  }
  if (!items?.length && !aviso) return null;

  return (
    <section className={s.caja} aria-labelledby="no-cumplidas-titulo">
      <header className={s.cabeza}>
        <div>
          <h2 id="no-cumplidas-titulo" className={s.titulo}>
            No cumplidas por reprogramar {items?.length ? <span className={s.cuenta}>{items.length}</span> : null}
          </h2>
          <p className={s.sub}>De los últimos 14 días. Elige cuáles reabrir: pasan al siguiente día laborable a la misma hora.</p>
        </div>
      </header>

      {aviso ? (
        <Alert tone={aviso.tono} onDismiss={() => setAviso(null)}>
          {aviso.texto}
        </Alert>
      ) : null}

      {items?.length ? (
        <>
          <div className={s.barra}>
            <Checkbox
              checked={todasElegidas}
              onChange={() => setElegidas(todasElegidas ? new Set() : new Set(todas))}
              label={todasElegidas ? "Quitar todas" : "Elegir todas"}
            />
            <Field label="Otro día" optional hint="Vacío: el siguiente día laborable">
              <Input type="date" value={otroDia} min={hoyEmpresa()} onChange={(e) => setOtroDia(e.target.value)} />
            </Field>
            <Button variant="primary" disabled={!elegidas.size} onClick={reprogramar}>
              {elegidas.size ? `Reprogramar (${elegidas.size})` : "Reprogramar"}
            </Button>
          </div>

          <ul className={s.lista}>
            {items.map((i) => (
              <li key={i.id} className={s.fila} data-elegida={elegidas.has(i.id) ? "true" : undefined}>
                <Checkbox
                  checked={elegidas.has(i.id)}
                  onChange={() => alternar(i.id)}
                  aria-label={`Elegir ${i.titulo}`}
                />
                <div className={s.cuerpo}>
                  <Link href={`/ops/activities/${i.id}`} className={s.nombre}>
                    {i.titulo}
                  </Link>
                  <div className={s.datos}>
                    {i.responsable ? <PersonaEnLinea personaId={i.responsable.id} nombre={i.responsable.nombre} avatarUrl={i.responsable.avatarUrl} /> : null}
                    {i.causaEtiqueta ? <span className={s.causa}>{i.causaEtiqueta}</span> : null}
                  </div>
                  <div className={s.fechas}>
                    <span>Era: {cuando(i.fecha)}</span>
                    <span aria-hidden="true">→</span>
                    <span className={s.nueva}>{otroDia ? `${cuando(`${otroDia}T18:00:00Z`).split(",")[0]}, a su hora` : cuando(i.fechaSugerida)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </section>
  );
}
