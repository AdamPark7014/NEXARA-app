"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { aRenglones, edicionDe, editarMinuta, type EstadoGrabacion, type Minuta } from "@/lib/grabacion-api";
import s from "./reuniones.module.css";

const LISTAS = [
  ["loMasImportante", "Lo más importante"],
  ["decisiones", "Decisiones"],
  ["pendientes", "Pendientes sin responsable"],
  ["preguntasAbiertas", "Preguntas abiertas"],
  ["proximosPasos", "Próximos pasos"],
] as const;
type ClaveLista = (typeof LISTAS)[number][0];

/**
 * El borrador de la IA, corregible antes de bajar el PDF o mandarlo: resumen, listas (un renglón
 * por línea) y cada tema. Guardar no vuelve a llamar a la IA. Los acuerdos se revisan aparte.
 */
export default function EditarMinuta({
  token,
  meetingId,
  minuta,
  onGuardada,
  onCancelar,
}: {
  token: string;
  meetingId: number;
  minuta: Minuta;
  onGuardada: (estado: EstadoGrabacion) => void;
  onCancelar: () => void;
}) {
  const inicial = edicionDe(minuta);
  const [resumen, setResumen] = useState(inicial.resumenEjecutivo);
  const [listas, setListas] = useState<Record<ClaveLista, string>>(
    () => Object.fromEntries(LISTAS.map(([k]) => [k, inicial[k].join("\n")])) as Record<ClaveLista, string>,
  );
  const [temas, setTemas] = useState(() => inicial.temas.map((t) => ({ ...t, puntos: t.puntos.join("\n") })));
  const [guardando, setGuardando] = useState(false);
  const sinResumen = !resumen.trim();

  const cambiarTema = (i: number, cambio: Partial<(typeof temas)[number]>) =>
    setTemas((prev) => prev.map((t, j) => (j === i ? { ...t, ...cambio } : t)));

  const guardar = async () => {
    setGuardando(true);
    try {
      const r = await editarMinuta(token, meetingId, {
        resumenEjecutivo: resumen,
        loMasImportante: aRenglones(listas.loMasImportante),
        decisiones: aRenglones(listas.decisiones),
        pendientes: aRenglones(listas.pendientes),
        preguntasAbiertas: aRenglones(listas.preguntasAbiertas),
        proximosPasos: aRenglones(listas.proximosPasos),
        temas: temas.map((t) => ({ ...t, puntos: aRenglones(t.puntos) })),
      });
      toast.success("Minuta guardada");
      onGuardada(r);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar la minuta."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form
      className={s.minuta}
      aria-label="Corregir la minuta"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sinResumen) void guardar();
      }}
    >
      <div className={s.minutaHead}>
        <div>
          <p className={s.minutaTitle}>Corregir la minuta</p>
          <p className={s.hint} style={{ margin: 0 }}>
            Lo que guardes aquí es lo que sale en el PDF y en el correo. En las listas, un renglón por línea.
          </p>
        </div>
        <div className={s.minutaActions}>
          <Button type="submit" variant="primary" loading={guardando} disabled={sinResumen}>
            Guardar cambios
          </Button>
          <Button type="button" variant="ghost" onClick={onCancelar} disabled={guardando}>
            Cancelar
          </Button>
        </div>
      </div>

      <label className={s.campoMinuta}>
        <span className={s.bloqueTitle}>Resumen ejecutivo</span>
        <textarea
          className={s.input}
          rows={5}
          value={resumen}
          onChange={(e) => setResumen(e.target.value)}
          aria-invalid={sinResumen || undefined}
        />
        {sinResumen ? <span className={s.hint}>El resumen no puede quedar vacío.</span> : null}
      </label>

      {LISTAS.map(([clave, titulo]) =>
        inicial[clave].length || clave === "loMasImportante" || clave === "proximosPasos" ? (
          <label key={clave} className={s.campoMinuta}>
            <span className={s.bloqueTitle}>{titulo}</span>
            <textarea
              className={s.input}
              rows={Math.min(8, Math.max(3, listas[clave].split("\n").length + 1))}
              value={listas[clave]}
              onChange={(e) => setListas((prev) => ({ ...prev, [clave]: e.target.value }))}
            />
          </label>
        ) : null,
      )}

      {temas.map((t, i) => (
        <fieldset key={i} className={s.temaEdicion}>
          <legend className={s.bloqueTitle}>Tema {i + 1}</legend>
          <input className={s.input} aria-label={`Título del tema ${i + 1}`} value={t.titulo} onChange={(e) => cambiarTema(i, { titulo: e.target.value })} />
          <textarea
            className={s.input}
            rows={2}
            aria-label={`Planteamiento del tema ${i + 1}`}
            placeholder="Qué se planteó"
            value={t.resumen}
            onChange={(e) => cambiarTema(i, { resumen: e.target.value })}
          />
          <textarea
            className={s.input}
            rows={Math.min(8, Math.max(3, t.puntos.split("\n").length + 1))}
            aria-label={`Puntos del tema ${i + 1}`}
            placeholder="Puntos, uno por línea"
            value={t.puntos}
            onChange={(e) => cambiarTema(i, { puntos: e.target.value })}
          />
          <textarea
            className={s.input}
            rows={2}
            aria-label={`Cómo quedó el tema ${i + 1}`}
            placeholder="Cómo quedó"
            value={t.conclusion}
            onChange={(e) => cambiarTema(i, { conclusion: e.target.value })}
          />
        </fieldset>
      ))}
    </form>
  );
}
