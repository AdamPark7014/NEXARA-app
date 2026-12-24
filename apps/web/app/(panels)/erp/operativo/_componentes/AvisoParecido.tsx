"use client";

import { Alert, Button, LinkButton } from "@/components/base";
import type { ClienteFinalParecido } from "@/lib/operativo-api";
import s from "./formularios.module.css";

/** «¿Es alguno de estos?»: usar el que ya está o crear otro. Con el mismo nombre no se ofrece crear otro. */
export default function AvisoParecido({
  parecidos,
  ocupado,
  onUsar,
  onCrearOtro,
}: {
  parecidos: ClienteFinalParecido[];
  ocupado?: boolean;
  onUsar: (p: ClienteFinalParecido) => void;
  onCrearOtro: () => void;
}) {
  const elMismo = parecidos.some((p) => p.porque === "Es el mismo nombre");
  return (
    <Alert
      tone="warning"
      role="alert"
      title={parecidos.length === 1 ? "¿Es este cliente?" : "¿Es alguno de estos?"}
      action={
        elMismo ? null : (
          <LinkButton disabled={ocupado} onClick={onCrearOtro}>
            No, es otro: crearlo
          </LinkButton>
        )
      }
    >
      <ul className={s.parecidos}>
        {parecidos.map((p) => (
          <li key={p.id}>
            <span>
              <b>{p.nombre}</b>
              <span>{[p.contacto, p.archivado ? "archivado" : null, p.porque].filter(Boolean).join(" · ")}</span>
            </span>
            <Button size="sm" disabled={ocupado} aria-label={`Usar ${p.nombre}`} onClick={() => onUsar(p)}>
              {p.archivado ? "Reactivar y usar" : "Usar este"}
            </Button>
          </li>
        ))}
      </ul>
    </Alert>
  );
}
