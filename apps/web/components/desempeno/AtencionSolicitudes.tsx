"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { useEffect, useState } from "react";
import { Avatar, Card } from "@/components/base";
import { fetchAtencion, horasCortas, tonoAtencion, type AtencionPersona } from "@/lib/atencion-solicitudes";
import s from "./atencion-solicitudes.module.css";

/**
 * Liz no se mide por actividades: se mide por qué tan rápido atiende lo que le piden (viáticos y
 * vehículos) y lo aprueba o rechaza (Adam, 17-12-2026). La ven ella, dirección y RH; para los demás
 * la API responde vacío y aquí no sale nada.
 */
export default function AtencionSolicitudes({ token }: { token: string }) {
  const [filas, setFilas] = useState<AtencionPersona[] | null>(null);

  useEffect(() => {
    if (!token) return;
    let vigente = true;
    fetchAtencion(token)
      .then((r) => {
        if (vigente) setFilas(Array.isArray(r) ? r : []);
      })
      .catch(() => {
        if (vigente) setFilas([]);
      });
    return () => {
      vigente = false;
    };
  }, [token]);

  if (!filas?.length) return null;

  return (
    <section className={s.seccion} aria-labelledby="atencion-titulo">
      <h2 id="atencion-titulo" className={s.titulo}>
        Atención a solicitudes · últimos 30 días
      </h2>
      {filas.map((a) => {
        const tono = tonoAtencion(a);
        return (
          <Card key={a.userId} pad className={s.tarjeta}>
            <div className={s.cabeza}>
              <span className={s.marco} data-tono={tono}>
                <PersonaTocable foto="con-nombre" id={a.userId} nombre={a.nombre} avatarUrl={a.avatarUrl}><Avatar name={a.nombre} avatarUrl={a.avatarUrl} size={48} className={s.foto} /></PersonaTocable>
              </span>
              <div className={s.quien}>
                <strong><PersonaTocable id={a.userId} nombre={a.nombre} avatarUrl={a.avatarUrl}>{a.nombre}</PersonaTocable></strong>
                <span>Viáticos y vehículos: qué tan rápido los aprueba o rechaza. Meta: {a.metaHoras} h.</span>
              </div>
            </div>
            <dl className={s.cifras}>
              <div>
                <dt>A tiempo</dt>
                <dd data-tono={tono}>{a.dentroDeMetaPct == null ? "—" : `${a.dentroDeMetaPct} %`}</dd>
              </div>
              <div>
                <dt>Responde en</dt>
                <dd>{horasCortas(a.medianaHoras)}</dd>
              </div>
              <div>
                <dt>Atendidas</dt>
                <dd>
                  {a.atendidas}
                  <small>
                    {a.aprobadas} {a.aprobadas === 1 ? "aprobada" : "aprobadas"} · {a.rechazadas} {a.rechazadas === 1 ? "rechazada" : "rechazadas"}
                  </small>
                </dd>
              </div>
              <div>
                <dt>Esperando</dt>
                <dd data-tono={a.pendientesFueraDeMeta > 0 ? "danger" : undefined}>
                  {a.pendientes}
                  <small>
                    {a.pendientes === 0
                      ? "nada pendiente"
                      : a.pendientesFueraDeMeta > 0
                        ? `${a.pendientesFueraDeMeta} ${a.pendientesFueraDeMeta === 1 ? "pasada" : "pasadas"} de la meta · la más vieja ${horasCortas(a.masAntiguaHoras)}`
                        : `la más vieja ${horasCortas(a.masAntiguaHoras)}`}
                  </small>
                </dd>
              </div>
            </dl>
          </Card>
        );
      })}
    </section>
  );
}
