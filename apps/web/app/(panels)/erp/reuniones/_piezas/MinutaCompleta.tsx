"use client";

import type { ReactNode } from "react";
import { Badge, Button, type Tone } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { ESTADO_PREVIO_LABEL, ESTADO_TEMA_LABEL, type EstadoPrevio, type EstadoTema, type Minuta } from "@/lib/grabacion-api";
import { asuntosDe } from "@/lib/reuniones-tablero";
import s from "./tablero.module.css";

const TONO_TEMA: Record<EstadoTema, Tone> = { decidido: "success", en_seguimiento: "info", abierto: "warning", informativo: "neutral" };
const TONO_PREVIO: Record<EstadoPrevio, Tone> = {
  cumplido: "success",
  en_proceso: "info",
  sin_avance: "warning",
  bloqueado: "danger",
  cancelado: "neutral",
  sin_mencion: "neutral",
};

/** Todo lo que escribió la IA, para leerlo de corrido. Se corrige en «Editar» y es lo que sale en el PDF. */
export default function MinutaCompleta({
  titulo,
  m,
  onCerrar,
  onEditar,
  onPdf,
  bajando,
}: {
  titulo: string;
  m: Minuta;
  onCerrar: () => void;
  /** Sin ella, quien mira solo lee. */
  onEditar?: () => void;
  onPdf: (asunto?: string) => void;
  bajando: boolean;
}) {
  const asuntos = asuntosDe(m);
  return (
    <Modal
      open
      onClose={onCerrar}
      size="lg"
      title={titulo}
      description={m.organizaciones?.length ? `Con ${m.organizaciones.join(", ")}` : "La minuta completa"}
      footer={
        <>
          {onEditar ? <Button onClick={onEditar}>Editar</Button> : null}
          <Button variant="primary" loading={bajando} onClick={() => onPdf()}>
            Descargar PDF
          </Button>
        </>
      }
    >
      <div className={s.campos}>
        <Seccion titulo="Resumen">
          {m.descripcion ? <p className={s.meta}>{m.descripcion}</p> : null}
          <p className={s.parrafo}>{m.resumenEjecutivo}</p>
        </Seccion>
        {m.participantes?.length ? (
          <Seccion titulo="Quiénes hablaron">
            <p className={s.meta}>
              {m.participantes
                .map((p) => [p.nombre, p.organizacion && p.organizacion !== "NEXARA" ? p.organizacion : null].filter(Boolean).join(", de "))
                .join(" · ")}
            </p>
          </Seccion>
        ) : null}
        <Lista titulo="Lo más importante" items={m.loMasImportante} />
        {asuntos.length > 1 ? (
          <Seccion titulo="Los asuntos, cada uno con su PDF">
            {asuntos.map((a) => (
              <div key={a.nombre} className={s.tema}>
                <div className={s.renglon}>
                  <h4 className={s.nombre}>{a.nombre}</h4>
                  <Button size="sm" disabled={bajando} onClick={() => onPdf(a.nombre)} aria-label={`PDF de ${a.nombre}`}>
                    PDF
                  </Button>
                </div>
                {a.resumen ? <p className={s.meta}>{a.resumen}</p> : null}
              </div>
            ))}
          </Seccion>
        ) : null}
        {m.temas.length ? (
          <Seccion titulo="Temas">
            {m.temas.map((t, i) => (
              <div key={i} className={s.tema}>
                <div className={s.renglon}>
                  <h4 className={s.nombre}>{t.titulo}</h4>
                  <span className={s.junto}>
                    {asuntos.length > 1 && t.asunto ? <Badge size="sm">{t.asunto}</Badge> : null}
                    {t.estado ? (
                      <Badge size="sm" tone={TONO_TEMA[t.estado]}>
                        {ESTADO_TEMA_LABEL[t.estado]}
                      </Badge>
                    ) : null}
                  </span>
                </div>
                {t.resumen ? <p className={s.meta}>{t.resumen}</p> : null}
                <Puntos items={t.puntos} />
                {t.conclusion ? (
                  <p className={s.meta}>
                    <strong>Cómo quedó:</strong> {t.conclusion}
                  </p>
                ) : null}
              </div>
            ))}
          </Seccion>
        ) : null}
        <Lista titulo="Decisiones" items={m.decisiones} />
        <Lista titulo="Pendientes sin responsable" items={m.pendientes} />
        <Lista titulo="Preguntas abiertas" items={m.preguntasAbiertas} />
        <Lista titulo="Riesgos" items={m.riesgos.map((r) => (r.mitigacion ? `${r.riesgo}. Para evitarlo: ${r.mitigacion}` : r.riesgo))} />
        <Lista titulo="Lecciones" items={m.lecciones} />
        <Lista titulo="Cifras y datos" items={m.cifras.map((c) => (c.contexto ? `${c.dato}: ${c.contexto}` : c.dato))} />
        <Lista titulo="Lo que sigue" items={m.proximosPasos} />
        {m.seguimiento.length ? (
          <Seccion titulo={`Lo que quedó de la reunión anterior${m.reunionAnterior ? ` (${m.reunionAnterior.fecha})` : ""}`}>
            {m.seguimiento.map((x) => (
              <div key={x.ref} className={s.tema}>
                <div className={s.renglon}>
                  <h4 className={s.nombre}>{x.acuerdo}</h4>
                  <Badge size="sm" tone={TONO_PREVIO[x.estado]}>
                    {ESTADO_PREVIO_LABEL[x.estado]}
                  </Badge>
                </div>
                {x.responsable || x.detalle ? <p className={s.meta}>{[x.responsable, x.detalle].filter(Boolean).join(" · ")}</p> : null}
              </div>
            ))}
          </Seccion>
        ) : null}
      </div>
    </Modal>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className={s.seccion}>
      <h3 className={s.subtitulo}>{titulo}</h3>
      {children}
    </section>
  );
}

export function Puntos({ items }: { items: string[] }) {
  return items.length ? (
    <ul className={s.puntos}>
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  ) : null;
}

function Lista({ titulo, items }: { titulo: string; items: string[] }) {
  return items.length ? (
    <Seccion titulo={titulo}>
      <Puntos items={items} />
    </Seccion>
  ) : null;
}
