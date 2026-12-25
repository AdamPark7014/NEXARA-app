"use client";

import { useEffect, useState } from "react";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { ButtonLink } from "@/components/base";
import IconoColor from "@/components/ui/IconoColor";
import { SesionPropia } from "@/components/pizarra/SesionActividad";
import { lineaAhora, subtituloAhora } from "@/lib/actividad-ahora";
import type { MyActivityItem } from "@/lib/my-activities-api";
import c from "./comun.module.css";
import s from "./AhoraTarjeta.module.css";

/**
 * Tarjeta «Ahora» compacta (maqueta v4, igual que las apps): icono de color en su cuadro,
 * «Ahora · 37 min · en tiempo», título, cliente · folio y las acciones (abrir + pausar/reanudar).
 */
export default function AhoraTarjeta({
  actividad: a,
  token,
  miId,
  onCambio,
}: {
  actividad: MyActivityItem;
  token: string | null;
  miId?: number | null;
  onCambio: () => void;
}) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!a.enCurso) return;
    const t = window.setInterval(() => setAhora(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [a.enCurso]);

  return (
    <section data-ahora className={s.tarjeta} aria-label="Ahora" data-en-pausa={a.enCurso ? undefined : ""}>
      <div className={s.fila}>
        <span className={s.icono} aria-hidden="true">
          <IconoColor clave="actividades" size={30} />
        </span>
        <div className={s.texto}>
          <p className={s.linea}>
            <span className={s.punto} aria-hidden="true" />
            {lineaAhora(a, ahora)}
          </p>
          <h3 className={s.titulo}>{a.titulo}</h3>
          <p className={s.sub}>{subtituloAhora(a)}</p>
        </div>
      </div>
      <div className={s.acciones}>
        <ButtonLink href={`/erp/actividades/${a.id}`} variant="primary" className={[c.tap, s.principal].join(" ")} iconEnd={<ArrowForwardIcon />}>
          {a.enCurso ? "Subir evidencia" : "Abrir"}
        </ButtonLink>
        {token ? (
          <div className={s.sesion}>
            <SesionPropia token={token} activityId={a.id} actividad={a} miId={miId} onDone={onCambio} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
