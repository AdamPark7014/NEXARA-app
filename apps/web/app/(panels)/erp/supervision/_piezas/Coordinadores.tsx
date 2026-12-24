"use client";

import NotificationsNoneRoundedIcon from "@mui/icons-material/NotificationsNoneRounded";
import { Alert, Badge, Button } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { contar } from "@/lib/plural";
import { recordarPlan, type Coordinador } from "@/lib/supervision-api";
import { horaDelDia } from "@/lib/supervision-plan";
import { ESTADO_PLAN } from "./PlanRecibido";
import useAccion from "./useAccion";
import s from "./supervision.module.css";

function detalle(c: Coordinador): string {
  if (c.estado === "FALTA") return c.recordadoAt ? `Aún no manda su plan. Se le avisó a las ${horaDelDia(c.recordadoAt)}` : "Aún no manda su plan";
  const cuantos = contar(c.renglones, "renglón", "renglones");
  if (c.estado === "PROGRAMADO") return `${cuantos} · programado a las ${horaDelDia(c.programadoAt)}`;
  if (c.estado === "DEVUELTO") return `${cuantos} · lo está corrigiendo`;
  return c.programados
    ? `${cuantos} · ${c.programados} ya ${c.programados === 1 ? "programado" : "programados"}`
    : `${cuantos} · llegó a las ${horaDelDia(c.llegoAt)}`;
}

/** Los demás: quién ya mandó, quién falta, y el botón que toca en cada caso. */
export default function Coordinadores({
  token,
  fecha,
  titulo,
  lista,
  onAbrir,
  onCambio,
}: {
  token: string;
  fecha: string;
  titulo: string;
  lista: Coordinador[];
  onAbrir: (planId: number) => void;
  onCambio: () => Promise<void> | void;
}) {
  const { ocupado, error, hacer } = useAccion(onCambio);
  if (!lista.length) return null;
  return (
    <section className={s.demas} aria-label={titulo}>
      <h2 className={s.titulo}>{titulo}</h2>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <ul className={s.coordinadores}>
        {lista.map((c) => (
          <li key={`${c.id}-${c.planId ?? 0}`} className={s.coordinador}>
            <Persona nombre={c.nombre} avatarUrl={c.avatarUrl} tam={36} />
            <span className={s.texto}>
              <b>{c.nombre}</b>
              <span className={s.pista}>{[c.puesto, detalle(c)].filter(Boolean).join(" · ")}</span>
            </span>
            <span className={s.estado}>
              <Badge tone={ESTADO_PLAN[c.estado].tone} dot>
                {ESTADO_PLAN[c.estado].label}
              </Badge>
              {c.planId ? (
                <Button aria-label={`${c.estado === "ENVIADO" ? "Abrir" : "Ver"} el plan de ${c.nombre}`} onClick={() => onAbrir(c.planId!)}>
                  {c.estado === "ENVIADO" ? "Abrir" : "Ver"}
                </Button>
              ) : (
                <Button
                  iconStart={<NotificationsNoneRoundedIcon aria-hidden />}
                  aria-label={`Recordar a ${c.nombre}`}
                  loading={ocupado === String(c.id)}
                  disabled={Boolean(ocupado)}
                  onClick={() =>
                    void hacer(
                      String(c.id),
                      () => recordarPlan(token, c.id, fecha),
                      (r) => (r.yaEstaba ? `Ya se le había avisado a las ${horaDelDia(r.recordadoAt)}` : `Le avisamos a ${c.nombre}`),
                    )
                  }
                >
                  Recordar
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
