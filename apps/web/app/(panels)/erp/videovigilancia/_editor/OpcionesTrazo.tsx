"use client";

/**
 * Las medidas de lo que se va a dibujar, junto a la ayuda de cada herramienta: largo del muro, lados o
 * diámetro de la figura, y ancho, tipo y hojas de la puerta. Sirve igual en el dibujo y en la maqueta.
 */
import { useEffect, useRef } from "react";
import type { FiguraComo } from "@/lib/cctv/figuras";
import type { AperturaPuerta } from "@/lib/cctv/plano";
import type { OpcionesDibujo } from "@/lib/cctv/trazo";
import { MedidaNueva } from "./CampoMedida";
import type { Herramienta } from "./Lienzo";
import styles from "./editor.module.css";

export const NOMBRE_APERTURA: Readonly<Record<AperturaPuerta, string>> = {
  abatible: "Abatible",
  vaiven: "Vaivén (abre a los dos lados)",
  corrediza: "Corrediza",
  plegable: "Plegable",
  enrollable: "Cortina enrollable",
};

const NOMBRE_COMO: Readonly<Record<FiguraComo, string>> = { muros: "Muros", obstaculo: "Columna u obstáculo", area: "Área de piso" };

export default function OpcionesTrazo({
  herramienta,
  opciones: o,
  onCambio,
  onEnter,
}: {
  herramienta: Herramienta;
  opciones: OpcionesDibujo;
  onCambio: (cambios: Partial<OpcionesDibujo>) => void;
  /** Enter en el largo del muro: lo pone hacia donde apunta el cursor. */
  onEnter: () => void;
}) {
  const largo = useRef<HTMLInputElement>(null);
  // Mientras se traza, teclear un número va directo al largo: no hay que ir a buscar el campo.
  useEffect(() => {
    if (herramienta !== "muro") return;
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || !/^[0-9]$/.test(e.key) || t?.closest?.("input, textarea, select, [contenteditable]")) return;
      // El número que se tecleó cae en el campo, que al enfocarse queda seleccionado completo.
      largo.current?.focus();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [herramienta]);

  if (herramienta === "muro") {
    return (
      <span className={styles.opcionesTrazo}>
        <MedidaNueva campoRef={largo} etiqueta="Largo del muro" valor={o.largoMuroM} vacia="libre" onCambio={(largoMuroM) => onCambio({ largoMuroM })} onEnter={onEnter} />
      </span>
    );
  }
  if (herramienta === "cuadrado" || herramienta === "circulo") {
    return (
      <span className={styles.opcionesTrazo}>
        <label className={styles.medidaNueva}>
          Se hace de
          <select value={o.figuraComo} onChange={(e) => onCambio({ figuraComo: e.target.value as FiguraComo })}>
            {(Object.keys(NOMBRE_COMO) as FiguraComo[]).map((c) => (
              <option key={c} value={c}>
                {NOMBRE_COMO[c]}
              </option>
            ))}
          </select>
        </label>
        {herramienta === "circulo" ? (
          <MedidaNueva etiqueta="Diámetro" valor={o.diametroM} onCambio={(n) => n && onCambio({ diametroM: n })} />
        ) : (
          <>
            <MedidaNueva etiqueta="Ancho" valor={o.cuadrado.anchoM} onCambio={(n) => n && onCambio({ cuadrado: { ...o.cuadrado, anchoM: n } })} />
            <MedidaNueva etiqueta="Fondo" valor={o.cuadrado.fondoM} onCambio={(n) => n && onCambio({ cuadrado: { ...o.cuadrado, fondoM: n } })} />
          </>
        )}
      </span>
    );
  }
  if (herramienta === "escalera" || herramienta === "vacio") {
    const v = o[herramienta];
    return (
      <span className={styles.opcionesTrazo}>
        <MedidaNueva etiqueta="Ancho" valor={v.anchoM} onCambio={(n) => n && onCambio({ [herramienta]: { ...v, anchoM: n } })} />
        <MedidaNueva etiqueta={herramienta === "escalera" ? "Largo" : "Fondo"} valor={v.fondoM} onCambio={(n) => n && onCambio({ [herramienta]: { ...v, fondoM: n } })} />
      </span>
    );
  }
  if (herramienta === "puerta" || herramienta === "ventana" || herramienta === "acceso") {
    return (
      <span className={styles.opcionesTrazo}>
        <MedidaNueva etiqueta="Ancho" valor={o.anchoHuecoM[herramienta]} onCambio={(n) => n && onCambio({ anchoHuecoM: { ...o.anchoHuecoM, [herramienta]: n } })} />
        {herramienta === "puerta" ? (
          <>
            <label className={styles.medidaNueva}>
              Tipo
              <select value={o.apertura} onChange={(e) => onCambio({ apertura: e.target.value as AperturaPuerta })}>
                {(Object.keys(NOMBRE_APERTURA) as AperturaPuerta[]).map((a) => (
                  <option key={a} value={a}>
                    {NOMBRE_APERTURA[a]}
                  </option>
                ))}
              </select>
            </label>
            {o.apertura !== "enrollable" ? (
              <label className={styles.medidaNueva}>
                Hojas
                <select value={o.hojas} onChange={(e) => onCambio({ hojas: e.target.value === "2" ? 2 : 1 })}>
                  <option value={1}>1 hoja</option>
                  <option value={2}>2 hojas</option>
                </select>
              </label>
            ) : null}
          </>
        ) : null}
      </span>
    );
  }
  return null;
}
