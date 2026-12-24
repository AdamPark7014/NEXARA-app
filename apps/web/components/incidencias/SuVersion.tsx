"use client";

import { useState } from "react";
import { Alert, Button, Textarea } from "@/components/base";
import DictadoBoton from "@/components/DictadoBoton";
import { formatApiError } from "@/lib/erp-api";
import { momento, type IncidenciaDetalle } from "@/lib/incidencias-rh";
import s from "./incidencias.module.css";

const MINIMO = 5;
const TOPE = 2000;

/** La persona cuenta qué pasó, escrito o dictado. Se puede corregir mientras no se decida. */
export function EscribirVersion({ d, onMandar }: { d: IncidenciaDetalle; onMandar: (texto: string) => Promise<void> }) {
  const [texto, setTexto] = useState(d.version.texto ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limpio = texto.trim();
  const igual = limpio === (d.version.texto ?? "").trim();
  const mandar = async () => {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      await onMandar(limpio);
    } catch (e) {
      setError(formatApiError(e, "No se pudo mandar. Lo que escribiste sigue aquí."));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <section className={s.seccion} aria-label="Tu versión">
      <div className={s.encabezado}>
        <h3 className={s.subtitulo}>Tu versión</h3>
        <span>
          {d.version.at
            ? `La mandaste ${momento(d.version.at).toLowerCase()}`
            : d.version.pedidaAt
              ? "Te la pidieron antes de decidir"
              : "Cuenta qué pasó, antes de que se decida"}
        </span>
      </div>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Textarea
        rows={4}
        maxLength={TOPE}
        aria-label="Qué pasó"
        placeholder="Qué pasó, con tus palabras"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <div className={s.escribir}>
        <DictadoBoton disabled={ocupado} onTexto={(t) => setTexto((antes) => [antes.trim(), t.trim()].filter(Boolean).join(" ").slice(0, TOPE))} />
        <Button variant="primary" loading={ocupado} disabled={limpio.length < MINIMO || igual} onClick={() => void mandar()}>
          {d.version.texto ? "Guardar el cambio" : "Mandar mi versión"}
        </Button>
      </div>
    </section>
  );
}

/** Lo que escribió, tal cual. */
export function Version({ d, mia }: { d: IncidenciaDetalle; mia: boolean }) {
  if (!d.version.texto) return null;
  return (
    <section className={s.caja} aria-label={mia ? "Tu versión" : "Su versión"}>
      <h3 className={s.rotulo}>
        {mia ? "Tu versión" : "Su versión"}
        {d.version.at ? ` · ${momento(d.version.at)}` : ""}
      </h3>
      <p className={s.cita}>{d.version.texto}</p>
    </section>
  );
}
