"use client";

import { useCallback, useId, useState } from "react";
import { Alert, Badge, Button, EmptyState, SkeletonRows, StatusBadge } from "@/components/base";
import { formatApiError } from "@/lib/erp-api";
import {
  ETIQUETA_ESTADO_CORREO,
  ETIQUETA_MODO_CORREO,
  ETIQUETA_TIPO_CORREO,
  TONO_ESTADO_CORREO,
  errorDeCorreo,
  htmlDeCorreo,
  lineaDeTiempoDeCorreo,
  type CorreoDeRecibo,
} from "@/lib/recibos-nomina";
import s from "./recibos.module.css";

type Vista = { estado: "cargando" } | { estado: "error"; mensaje: string } | { estado: "listo"; html: string };

/**
 * Los correos de un recibo: a quién se mandaron, en qué modo (si fue de prueba se dice claro), cuándo se enviaron,
 * llegaron y se abrieron, y el correo mismo embebido tal como salió. El HTML va en un `<iframe sandbox="">` sin
 * ningún permiso: no corre scripts, no manda formularios y no toca la página.
 */
export default function CorreosRecibo({ reciboId, correos, token }: { reciboId: number; correos: ReadonlyArray<CorreoDeRecibo>; token: string }) {
  const [abierto, setAbierto] = useState<number | null>(null);
  const [vistas, setVistas] = useState<Record<number, Vista>>({});
  const idBase = useId();

  const cargar = useCallback(
    async (correoId: number) => {
      setVistas((v) => ({ ...v, [correoId]: { estado: "cargando" } }));
      try {
        const html = await htmlDeCorreo(token, reciboId, correoId);
        setVistas((v) => ({ ...v, [correoId]: { estado: "listo", html } }));
      } catch (e) {
        setVistas((v) => ({ ...v, [correoId]: { estado: "error", mensaje: formatApiError(e, "No se pudo abrir el correo.") } }));
      }
    },
    [token, reciboId],
  );

  const alternar = (correoId: number) => {
    if (abierto === correoId) {
      setAbierto(null);
      return;
    }
    setAbierto(correoId);
    if (vistas[correoId]?.estado !== "listo") void cargar(correoId);
  };

  if (!correos.length) {
    return (
      <EmptyState
        tone="neutral"
        title="Todavía no hay correos"
        description="Cuando se mande el recibo a la persona, cada correo aparece aquí con su estado."
      />
    );
  }

  return (
    <ul className={s.correos} aria-label="Correos del recibo">
      {correos.map((c) => {
        const panel = `${idBase}-${c.id}`;
        const vista = vistas[c.id];
        const tiempo = lineaDeTiempoDeCorreo(c);
        const falla = errorDeCorreo(c);
        const esAbierto = abierto === c.id;
        return (
          <li key={c.id} className={s.correo} data-modo={c.modo}>
            <div className={s.correoCabeza}>
              <div className={s.correoTitulo}>
                <strong>{ETIQUETA_TIPO_CORREO[c.tipo] ?? c.tipo}</strong>
                <span className={s.correoPara}>
                  Para {c.para || "—"}
                </span>
              </div>
              <div className={s.correoEtiquetas}>
                {c.modo !== "real" ? (
                  <Badge tone={c.modo === "prueba" ? "warning" : "neutral"} size="sm">
                    {ETIQUETA_MODO_CORREO[c.modo]}
                  </Badge>
                ) : null}
                <StatusBadge label={ETIQUETA_ESTADO_CORREO[c.estado] ?? c.estado} tone={TONO_ESTADO_CORREO[c.estado] ?? "neutral"} size="sm" />
              </div>
            </div>
            <p className={s.correoAsunto}>{c.asunto}</p>
            {tiempo.length ? <p className={s.correoTiempo}>{tiempo.join(" · ")}</p> : null}
            {falla ? <p className={s.correoFalla}>{falla}</p> : null}
            <div className={s.correoAcciones}>
              <Button size="sm" variant="secondary" aria-expanded={esAbierto} aria-controls={panel} onClick={() => alternar(c.id)}>
                {esAbierto ? "Ocultar el correo" : "Ver el correo"}
              </Button>
            </div>
            {esAbierto ? (
              <div id={panel} className={s.correoCuerpo}>
                {!vista || vista.estado === "cargando" ? (
                  <SkeletonRows rows={4} label="Abriendo el correo" />
                ) : vista.estado === "error" ? (
                  <Alert
                    tone="danger"
                    role="alert"
                    action={
                      <Button size="sm" onClick={() => void cargar(c.id)}>
                        Reintentar
                      </Button>
                    }
                  >
                    {vista.mensaje}
                  </Alert>
                ) : (
                  <iframe className={s.correoMarco} title={`Correo: ${c.asunto}`} sandbox="" srcDoc={vista.html} referrerPolicy="no-referrer" />
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
