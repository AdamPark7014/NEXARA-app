"use client";

import { useMemo } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import { RecordSection } from "@/components/base";
import { paraCerrar, type EntradaParaCerrar } from "@/lib/proyecto-para-cerrar";
import type { SeccionProps } from "./tipos";
import styles from "./para-cerrar.module.css";

/**
 * «Para cerrar el proyecto» de la maqueta (tanda 2): cada cosa que debe estar lista para entregar,
 * con su palomita, y un toque lleva a la pestaña donde se resuelve.
 */
export default function ParaCerrar({ entrada, irA }: { entrada: EntradaParaCerrar; irA?: SeccionProps["irA"] }) {
  const r = useMemo(() => paraCerrar(entrada), [entrada]);
  return (
    <RecordSection title="Para cerrar el proyecto" end={<span className={styles.cuenta}>{r.texto}</span>}>
      <ul className={styles.lista}>
        {r.items.map((i) => (
          <li key={i.id}>
            <button
              type="button"
              className={styles.item}
              data-hecho={i.hecho ? "" : undefined}
              onClick={() => irA?.(i.ir)}
              disabled={!irA}
            >
              <span className={styles.marca} aria-hidden="true">
                {i.hecho ? <CheckRoundedIcon fontSize="inherit" /> : null}
              </span>
              <span className={styles.texto}>
                <strong>{i.titulo}</strong>
                <span>
                  {i.hecho ? <span className={styles.oculto}>Listo. </span> : <span className={styles.oculto}>Pendiente. </span>}
                  {i.detalle}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </RecordSection>
  );
}
