"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import styles from "./AvisoPermiso.module.css";

const ID_PILA = "nx-avisos-permiso";

/**
 * Barra de permiso del navegador (notificaciones, micrófono), compartida por los paneles.
 *
 * Capataz, 02-12-2026: las tarjetas de antes medían un cuarto del teléfono, tapaban 51 botones del ERP y lo del pie
 * no se alcanzaba con ningún desplazamiento; en Reuniones además se encimaban la de notificaciones y la del
 * micrófono. Ahora todas van en UNA pila fija abajo (una debajo de otra, nunca encimadas), compactas como en Slack o
 * Gmail, con los tokens del panel y botones de 44 px en pantallas táctiles. Mientras haya alguna, la página reserva
 * el alto de la pila al final para que nada quede debajo sin remedio.
 */
export default function AvisoPermiso({
  idTitulo,
  idDescripcion,
  titulo,
  tituloCorto,
  descripcion,
  acciones,
  descripcionSoloAncho = false,
}: {
  idTitulo: string;
  idDescripcion: string;
  titulo: ReactNode;
  /** Título para el teléfono, donde el aviso es una franja de una línea. Sin él se usa `titulo` recortado. */
  tituloCorto?: ReactNode;
  descripcion?: ReactNode;
  acciones: ReactNode;
  /** La descripción es complemento: en el teléfono se omite para que la barra quede en una línea más botones. */
  descripcionSoloAncho?: boolean;
}) {
  const [pila, setPila] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let nodo = document.getElementById(ID_PILA);
    if (!nodo) {
      nodo = document.createElement("div");
      nodo.id = ID_PILA;
      nodo.className = styles.pila;
      document.body.appendChild(nodo);
    }
    const cuenta = Number(nodo.dataset.usuarios || "0") + 1;
    nodo.dataset.usuarios = String(cuenta);
    setPila(nodo);

    const cuerpo = document.body;
    if (cuenta === 1) nodo.dataset.paddingPrevio = cuerpo.style.paddingBottom;
    const destino = nodo;
    const reservar = () => {
      // En pantallas bajas la pila va en el flujo de la página (CSS): ahí no tapa nada y no hay que reservar alto.
      const alto = getComputedStyle(destino).position === "fixed" ? destino.offsetHeight : 0;
      cuerpo.style.paddingBottom = alto ? `${alto + 24}px` : destino.dataset.paddingPrevio || "";
      // Las barras pegadas abajo (p. ej. «Guardar cambios» del perfil) suben por encima de la pila con esta variable.
      document.documentElement.style.setProperty("--nx-avisos-alto", alto ? `${alto + 16}px` : "0px");
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(reservar) : null;
    ro?.observe(destino);
    window.addEventListener("resize", reservar);
    reservar();

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", reservar);
      const resto = Number(destino.dataset.usuarios || "1") - 1;
      destino.dataset.usuarios = String(resto);
      if (resto <= 0) {
        cuerpo.style.paddingBottom = destino.dataset.paddingPrevio || "";
        document.documentElement.style.removeProperty("--nx-avisos-alto");
        destino.remove();
      } else {
        requestAnimationFrame(reservar);
      }
    };
  }, []);

  if (!pila) return null;

  return createPortal(
    <div
      className={styles.aviso}
      role="dialog"
      aria-modal="false"
      aria-labelledby={idTitulo}
      aria-describedby={descripcion ? idDescripcion : undefined}
    >
      <div className={styles.texto}>
        <strong id={idTitulo} className={styles.titulo}>
          {tituloCorto ? (
            <>
              <span className={styles.largo}>{titulo}</span>
              <span className={styles.corto}>{tituloCorto}</span>
            </>
          ) : (
            titulo
          )}
        </strong>
        {descripcion ? (
          <div id={idDescripcion} className={styles.descripcion} data-solo-ancho={descripcionSoloAncho ? "" : undefined}>
            {descripcion}
          </div>
        ) : null}
      </div>
      <div className={styles.acciones}>{acciones}</div>
    </div>,
    pila,
  );
}

export { styles as avisoPermisoEstilos };
