"use client";

import { useState } from "react";
import { Button, Field, Input, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { aRenglones, edicionDe, editarMinuta, type EstadoGrabacion, type Minuta } from "@/lib/grabacion-api";
import s from "./_piezas/tablero.module.css";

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

  const cambiarTema = (i: number, cambio: Partial<(typeof temas)[number]>) => setTemas((prev) => prev.map((t, j) => (j === i ? { ...t, ...cambio } : t)));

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

  const sucio =
    resumen !== inicial.resumenEjecutivo ||
    LISTAS.some(([k]) => listas[k] !== inicial[k].join("\n")) ||
    JSON.stringify(temas) !== JSON.stringify(inicial.temas.map((x) => ({ ...x, puntos: x.puntos.join("\n") })));

  return (
    <Modal
      open
      onClose={onCancelar}
      dirty={sucio}
      size="lg"
      title="Editar la minuta"
      description="Lo que guardes es lo que sale en el PDF y en el correo. En las listas, un renglón por punto."
      footer={
        <Button variant="primary" loading={guardando} disabled={sinResumen} onClick={() => void guardar()}>
          Guardar
        </Button>
      }
    >
      <div className={s.campos}>
        <Field label="Resumen" error={sinResumen ? "El resumen no puede quedar vacío." : null}>
          <Textarea rows={5} value={resumen} onChange={(e) => setResumen(e.target.value)} />
        </Field>
        {LISTAS.map(([clave, titulo]) =>
          inicial[clave].length || clave === "loMasImportante" || clave === "proximosPasos" ? (
            <Field key={clave} label={titulo}>
              <Textarea
                rows={Math.min(8, Math.max(3, listas[clave].split("\n").length + 1))}
                value={listas[clave]}
                onChange={(e) => setListas((prev) => ({ ...prev, [clave]: e.target.value }))}
              />
            </Field>
          ) : null,
        )}
        {temas.map((t, i) => (
          <fieldset key={i} className={`${s.elegir} ${s.tema}`}>
            <legend>Tema {i + 1}</legend>
            <Field label="Título">
              <Input value={t.titulo} onChange={(e) => cambiarTema(i, { titulo: e.target.value })} />
            </Field>
            <Field label="Qué se planteó">
              <Textarea rows={2} value={t.resumen} onChange={(e) => cambiarTema(i, { resumen: e.target.value })} />
            </Field>
            <Field label="Puntos">
              <Textarea
                rows={Math.min(8, Math.max(3, t.puntos.split("\n").length + 1))}
                value={t.puntos}
                onChange={(e) => cambiarTema(i, { puntos: e.target.value })}
              />
            </Field>
            <Field label="Cómo quedó">
              <Textarea rows={2} value={t.conclusion} onChange={(e) => cambiarTema(i, { conclusion: e.target.value })} />
            </Field>
          </fieldset>
        ))}
      </div>
    </Modal>
  );
}
