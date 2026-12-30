"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { devuelta, enviadasAlFinal, yaEnviada } from "@/lib/actividad-ahora";
import { textoChipSemaforo } from "@/lib/actividad-tiempos";
import { fetchMyActivities, type MyActivityItem } from "@/lib/my-activities-api";
import s from "./AhoraTuActividad.module.css";

/** Cuántas caben en «Después, hoy» bajo la tarjeta. */
export const DESPUES_EN_INICIO = 3;

/** Las que puede trabajar él mismo: las que solo reparte no llevan su evidencia. */
function suyas(open: readonly MyActivityItem[]): MyActivityItem[] {
  return open.filter((a) => !a.despachador);
}

/**
 * La actividad de «Ahora» (maqueta «Técnico · Inicio», 16-12): la que ya corre; si no, la que dejó en pausa; si no, la
 * primera empezada; si no, la primera de su cola (el orden que puso su encargado). Las ya enviadas no estorban: van al
 * final y solo son «Ahora» si no queda otra. La misma regla que las apps (`InicioRules`).
 */
export function elegirAhora(open: readonly MyActivityItem[]): { ahora: MyActivityItem | null; despues: MyActivityItem[] } {
  const lista = enviadasAlFinal(suyas(open));
  const empezada = (a: MyActivityItem) => !yaEnviada(a) && Boolean(a.inicioRealAt || (a.evidenceStatus && a.evidenceStatus !== "ENTRY_PHOTO"));
  const ahora = lista.find((a) => a.enCurso) ?? lista.find((a) => a.enPausa) ?? lista.find(empezada) ?? lista[0] ?? null;
  return { ahora, despues: ahora ? lista.filter((a) => a.id !== ahora.id) : [] };
}

/** Qué le falta de evidencia, en sus palabras. */
export function pasoDeEvidencia(a: Pick<MyActivityItem, "evidenceStatus" | "estatus" | "deEscritorio" | "inicioRealAt">): { texto: string; boton: string } {
  if (devuelta(a)) return { texto: "Te la devolvieron para corregir", boton: "Corregir evidencia" };
  switch (a.evidenceStatus) {
    case "COMPLETED":
      return { texto: "Enviada, espera el visto bueno de tu jefe", boton: "Ver evidencia" };
    case "EXIT_PHOTO":
      if (a.deEscritorio) return { texto: "Solo falta terminarla", boton: "Terminar" };
      return { texto: "Falta la foto de salida", boton: "Tomar foto de salida" };
    case "SERVICE_SHEET_PDF":
    case "SERVICE_SHEET_DATA":
      return { texto: "Falta la hoja de servicio", boton: "Llenar hoja de servicio" };
    case "EVIDENCE_PHOTOS":
      return { texto: "Faltan fotos del trabajo", boton: "Subir fotos" };
    default:
      // De escritorio se empieza con un botón, sin foto (las mismas palabras que la ficha y las apps).
      if (a.deEscritorio) return { texto: a.inicioRealAt ? "Ya la empezaste" : "Se empieza con un toque, sin foto", boton: a.inicioRealAt ? "Continuar" : "Empezar" };
      return { texto: "Sin evidencia todavía", boton: "Empezar evidencia" };
  }
}

/** Estado corto: corre, en pausa o el semáforo de tiempo. */
export function estadoCorto(a: MyActivityItem): { texto: string; tono: "corre" | "pausa" | "rojo" | "amarillo" | "neutro" } {
  if (a.enCurso) return { texto: "En curso", tono: "corre" };
  if (a.enPausa) return { texto: "En pausa", tono: "pausa" };
  if (a.semaforo === "rojo" || a.semaforo === "amarillo") {
    return { texto: textoChipSemaforo(a.semaforo, a.minutosAtraso, a.minutosParaVencer, a.motivoSemaforo), tono: a.semaforo };
  }
  return { texto: a.inicioRealAt ? "En tiempo" : "Sin iniciar", tono: "neutro" };
}

function hora(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });
}

/**
 * A qué hora cierra. El formulario manda la fecha máxima igual a la de inicio cuando nadie puso hora de entrega (la API la lee como fin
 * de ese día): decir «cierra 10:00» de algo que empieza a las 10:00 era falso.
 */
export function horaDeCierre(a: Pick<MyActivityItem, "fechaInicio" | "fechaMaxima" | "periodo">): string | null {
  if (!a.fechaMaxima || a.periodo) return null;
  const fin = new Date(a.fechaMaxima);
  if (a.fechaInicio && fin.getTime() <= new Date(a.fechaInicio).getTime()) return null;
  const hhmm = fin.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Mexico_City" });
  return hhmm === "23:59" ? null : hora(a.fechaMaxima);
}

/**
 * «Ahora» en Inicio para quien tiene actividades propias: la actividad de este momento con su botón grande de
 * evidencia, y lo que sigue hoy. Antes, para subir una foto había que ir a Actividades, buscar la actividad, abrirla y
 * entrar a Evidencias (4 toques); aquí es uno. Sin actividades propias no se muestra nada.
 */
export default function AhoraTuActividad({
  token,
  onHay,
}: {
  token: string | null | undefined;
  /** Avisa si hay una actividad a la vista: con ella, «Tu siguiente paso» de Inicio sobra. */
  onHay?: (hay: boolean) => void;
}) {
  const [open, setOpen] = useState<MyActivityItem[] | null>(null);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    fetchMyActivities(token).then(
      (r) => {
        if (!vivo) return;
        setOpen(r.open);
        onHay?.(elegirAhora(r.open).ahora !== null);
      },
      () => vivo && setOpen([]),
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `onHay` solo avisa; no vuelve a pedir la lista.
  }, [token]);

  if (!open) return null;
  const { ahora, despues } = elegirAhora(open);
  if (!ahora) return null;

  const estado = estadoCorto(ahora);
  const paso = pasoDeEvidencia(ahora);
  const donde = [ahora.cliente, ahora.proyecto].filter(Boolean).join(" · ");
  const cierra = horaDeCierre(ahora);
  const visibles = despues.slice(0, DESPUES_EN_INICIO);

  return (
    <section className={s.ahora} aria-labelledby="ahora-titulo">
      <header className={s.cabeza}>
        <h2 id="ahora-titulo" className={s.etiqueta}>
          Ahora
        </h2>
        <span className={s.estado} data-tono={estado.tono}>
          {estado.texto}
        </span>
      </header>

      <article className={s.tarjeta}>
        {/* La tarjeta entera abre la actividad; adentro queda un solo botón, el del paso que toca. */}
        <h3 className={s.titulo}>
          <Link href={`/erp/actividades/${ahora.id}`} className={s.abrir}>
            {ahora.titulo}
          </Link>
        </h3>
        <p className={s.datos}>
          {[donde || null, cierra ? `cierra ${cierra}` : null, ahora.anNumber].filter(Boolean).join(" · ")}
        </p>
        <p className={s.falta} data-lista={yaEnviada(ahora) ? "" : undefined}>
          {paso.texto}
        </p>
        <div className={s.botones}>
          <Link href={`/erp/actividades/${ahora.id}/evidencias`} className={s.principal}>
            {paso.boton}
          </Link>
        </div>
      </article>

      {visibles.length ? (
        <div className={s.despues}>
          <div className={s.despuesCabeza}>
            <h3 className={s.etiqueta}>Después, hoy</h3>
            {despues.length > visibles.length ? (
              <Link href="/erp/mis-actividades" className={s.todas}>
                Ver las {despues.length + 1}
              </Link>
            ) : null}
          </div>
          <ul className={s.lista}>
            {visibles.map((a) => {
              const e = estadoCorto(a);
              const cierra = horaDeCierre(a);
              return (
                <li key={a.id}>
                  <Link href={`/erp/actividades/${a.id}`} className={s.renglon}>
                    <span className={s.punto} data-tono={e.tono} aria-hidden="true" />
                    <span className={s.renglonTexto}>
                      <strong>{a.titulo}</strong>
                      <span>{[a.cliente, yaEnviada(a) ? "Enviada, en revisión" : cierra ? `cierra ${cierra}` : null].filter(Boolean).join(" · ") || e.texto}</span>
                    </span>
                    <span className={s.flecha} aria-hidden="true">
                      ›
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
