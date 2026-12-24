"use client";

import { Alert, Button } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { decidirMover, type PorDecidir } from "@/lib/supervision-api";
import { diaDe } from "@/lib/supervision-plan";
import useAccion from "./useAccion";
import s from "./supervision.module.css";

/** A quien lleva uno de los dos proyectos: si esa persona se mueve ese día o se queda donde está. */
export default function Decidir({ token, fecha, pendientes, onCambio }: { token: string; fecha: string; pendientes: PorDecidir[]; onCambio: () => Promise<void> | void }) {
  const { ocupado, error, hacer } = useAccion(onCambio);
  if (!pendientes.length) return null;
  return (
    <section className={s.tarjeta} aria-label="Te toca decidir">
      <h2 className={s.titulo}>Te toca decidir</h2>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <ul className={s.lista}>
        {pendientes.map(({ planId, autor, renglon: r }) => {
          const c = r.choque!;
          const clave = `${planId}-${r.id}`;
          const decidir = (si: boolean) =>
            void hacer(`${clave}-${si}`, () => decidirMover(token, planId, r.id, si), si ? "Listo, se mueve ese día" : "Avisamos que se queda donde está");
          return (
            <li key={clave} className={s.decision}>
              <Persona nombre={r.personaNombre} avatarUrl={r.personaAvatar} tam={36} />
              <div className={s.texto}>
                <b>{r.personaNombre}</b>
                <p className={s.pista}>
                  El {diaDe(fecha)} está en «{c.proyecto}» ({c.titulo}). {autor} lo planeó en «{r.proyectoNombre}»: {r.actividad}.
                </p>
                {c.decidio ? (
                  <p className={s.pista}>
                    {c.decidio} dijo que {c.negado ? "no se mueve" : "sí se mueve"}. Se puede cambiar mientras no se programe.
                  </p>
                ) : null}
              </div>
              <span className={s.botones}>
                {c.decidio && !c.negado ? null : (
                  <Button size="sm" loading={ocupado === `${clave}-true`} disabled={Boolean(ocupado)} onClick={() => decidir(true)}>
                    Sí se mueve
                  </Button>
                )}
                {c.negado ? null : (
                  <Button size="sm" loading={ocupado === `${clave}-false`} disabled={Boolean(ocupado)} onClick={() => decidir(false)}>
                    No se mueve
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
