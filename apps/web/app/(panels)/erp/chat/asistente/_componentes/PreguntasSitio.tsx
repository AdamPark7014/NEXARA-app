"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, EmptyState, LinkButton, SkeletonRows } from "@/components/base";
import { preguntasPublicas, type PreguntaPublica } from "@/lib/asistente-chat-api";
import { cuandoFue } from "@/lib/asistente-soporte-vista";
import s from "./asistente-admin.module.css";

/** La portada del sitio llega como «/»: se dice «Inicio». */
const desde = (pagina: string) => (pagina === "/" ? "Inicio" : pagina);
const fechaCompleta = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", dateStyle: "medium", timeStyle: "short" });

/**
 * Para dirección: lo que los visitantes le preguntan al asistente del sitio y lo que les contestó. Solo lectura.
 * Sirve para ver qué falta escribir en los textos para clientes y quién pidió cotizar.
 */
export default function PreguntasSitio({ token }: { token: string }) {
  const [filas, setFilas] = useState<PreguntaPublica[] | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [hoy, setHoy] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const traer = useCallback(
    async (antesDe: number | null) => {
      setCargando(true);
      setError(null);
      try {
        const r = await preguntasPublicas(token, antesDe);
        setFilas((antes) => (antesDe ? [...(antes ?? []), ...r.mensajes] : r.mensajes));
        setHayMas(r.hayMas);
        setHoy(r.hoy);
      } catch (e) {
        setError(`No se pudieron cargar las preguntas: ${e instanceof Error && e.message ? e.message : "intenta de nuevo"}.`);
      } finally {
        setCargando(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void traer(null);
  }, [traer]);

  const ultimo = filas?.length ? filas[filas.length - 1].id : null;

  if (cargando && !filas) return <SkeletonRows rows={4} label="Cargando las preguntas del sitio" />;

  return (
    <div className={s.preguntas}>
      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void traer(filas?.length ? ultimo : null)}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : null}

      {filas && filas.length === 0 && !error ? (
        <EmptyState
          tone="neutral"
          title="Aún no hay preguntas del sitio"
          description="El asistente del sitio se enciende en Parámetros › Asistente. Mientras esté apagado, los visitantes no lo ven."
        />
      ) : null}

      {filas && filas.length > 0 ? (
        <>
          <p className={s.textosExplica}>
            {hoy === 0 ? "Hoy todavía no pregunta nadie." : hoy === 1 ? "Hoy va 1 pregunta." : `Hoy van ${hoy} preguntas.`} Lo que el asistente no supo contestar
            es lo que conviene escribir en los textos para clientes.
          </p>
          <ul className={s.preguntasLista} aria-busy={cargando || undefined}>
            {filas.map((p) => (
              <li key={p.id} className={s.pregunta}>
                <div className={s.preguntaCabeza}>
                  <p className={s.preguntaTexto}>{p.pregunta}</p>
                  <span className={s.casoMeta}>
                    {p.pagina ? `Desde ${desde(p.pagina)} · ` : ""}
                    <time dateTime={p.createdAt} title={fechaCompleta.format(new Date(p.createdAt))}>
                      {cuandoFue(p.createdAt)}
                    </time>
                  </span>
                </div>
                {p.quiereCotizar || p.fueraDeTema ? (
                  <div className={s.preguntaMarcas}>
                    {p.quiereCotizar ? (
                      <Badge size="sm" tone="success">
                        Quiere cotizar
                      </Badge>
                    ) : null}
                    {p.fueraDeTema ? (
                      <Badge size="sm" tone="neutral">
                        Fuera de tema
                      </Badge>
                    ) : null}
                  </div>
                ) : null}
                <p className={s.preguntaRespuesta}>{p.respuesta}</p>
              </li>
            ))}
          </ul>
          {hayMas ? (
            <div className={s.preguntasMas}>
              <Button loading={cargando} onClick={() => void traer(ultimo)}>
                Ver anteriores
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
