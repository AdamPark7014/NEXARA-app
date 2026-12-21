"use client";

import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import AttachFileIcon from "@mui/icons-material/AttachFile";
import { Alert, Badge } from "@/components/base";
import { MOMENTO_LABEL } from "@/lib/evidencia-campos";
import { descripcionCorta, type EvidenciaSugerida } from "@/lib/evidencia-ia";
import s from "./EvidenciaConIA.module.css";

/**
 * «Evidencia a la medida» (Adam, 21-12-2026): lo que la IA leyó en el título y la descripción. Si falta detalle lo dice
 * con preguntas; si alcanza, enseña cada foto con su nombre («Inicio del curso»…) y si hay que adjuntar un archivo.
 * Quien define campos los edita abajo, en «Qué hay que fotografiar»; quien se auto-asigna los ve aquí tal cual.
 */
export default function EvidenciaConIA({
  descripcion,
  sugerida,
  revisando,
  mostrarCampos,
}: {
  descripcion: string;
  sugerida: EvidenciaSugerida | null;
  revisando: boolean;
  /** true cuando no hay editor de campos abajo (auto-asignarse): la lista se ve aquí. */
  mostrarCampos: boolean;
}) {
  if (descripcionCorta(descripcion)) {
    return (
      <p className={s.pista} data-estado="vacio">
        <AutoAwesomeIcon aria-hidden="true" fontSize="inherit" />
        Escribe la descripción (qué, dónde y cuánto) y la IA arma las fotos que se pedirán.
      </p>
    );
  }
  if (revisando && !sugerida) {
    return (
      <p className={s.pista} aria-live="polite">
        <AutoAwesomeIcon aria-hidden="true" fontSize="inherit" />
        Leyendo la descripción…
      </p>
    );
  }
  if (!sugerida) return null;
  return (
    <section className={s.caja} aria-label="Evidencia a la medida" aria-live="polite">
      {!sugerida.suficiente && sugerida.faltan.length ? (
        <Alert tone="warning" title="Falta detalle para armar la evidencia">
          <ul className={s.preguntas}>
            {sugerida.faltan.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          Agrégalo a la descripción y se vuelve a revisar sola.
        </Alert>
      ) : (
        <p className={s.lista}>
          <AutoAwesomeIcon aria-hidden="true" fontSize="inherit" />
          {sugerida.origen === "ia" ? "La IA armó la evidencia a la medida" : "Evidencia según el tipo de actividad"}
          {revisando ? " · revisando…" : ""}
        </p>
      )}
      {mostrarCampos && sugerida.campos.length ? (
        <ol className={s.campos}>
          {sugerida.campos.map((c) => (
            <li key={c.nombre} className={s.campo}>
              <span className={s.nombre}>{c.nombre}</span>
              {c.notas ? <span className={s.notas}>{c.notas}</span> : null}
              <span className={s.momentos}>
                {c.momentos.map((m) => (
                  <Badge key={m} size="sm" tone="outline">
                    {MOMENTO_LABEL[m]}
                  </Badge>
                ))}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {sugerida.archivo ? (
        <p className={s.archivo}>
          <AttachFileIcon aria-hidden="true" fontSize="inherit" />
          Adjuntar: {sugerida.archivo}
        </p>
      ) : null}
    </section>
  );
}
