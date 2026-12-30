"use client";

import { useMemo } from "react";
import { Selector } from "@/components/base";
import { colorDeCarril, FALTA_DESTINO, grupoDeCarril, type Carril } from "@/lib/sala-cliente";
import styles from "./sala.module.css";

/**
 * Barra de carriles de la sala del cliente: dónde se lee y dónde se escribe. «Cliente directo» y cada sucursal los ve
 * el cliente (ojo abierto); «Campo» y «Administración» son del equipo. Las sucursales van en un selector para que una
 * cuenta con 80 tiendas no llene la barra. «Todo» enseña cada carril que la persona ve, con su color.
 */
export default function SalaCarriles(props: {
  carriles: Carril[];
  activo: number | null;
  onCambiar: (id: number | null) => void;
}) {
  const { carriles, activo, onCambiar } = props;
  const sucursales = useMemo(() => carriles.filter((c) => grupoDeCarril(c.clave) === "sucursal"), [carriles]);
  const fijos = carriles.filter((c) => grupoDeCarril(c.clave) !== "sucursal");
  const sucActiva = sucursales.find((c) => c.id === activo) ?? null;
  const pastilla = (c: Carril) => (
    <button
      key={c.id}
      type="button"
      role="tab"
      aria-selected={activo === c.id}
      className={styles.pastilla}
      style={{ ["--carril" as string]: colorDeCarril(c.clave) }}
      onClick={() => onCambiar(c.id)}
      title={c.externa ? "Lo ve el cliente" : "Solo el equipo"}
    >
      <span className={styles.punto} aria-hidden="true" />
      {c.nombre}
      {c.externa ? <Ojo /> : null}
    </button>
  );
  return (
    <div className={styles.barra} role="tablist" aria-label="Carriles de la sala" data-scroll-x="">
      <button type="button" role="tab" aria-selected={activo == null} className={styles.pastilla} onClick={() => onCambiar(null)}>
        Todo
      </button>
      {fijos.filter((c) => c.clave === "cliente").map(pastilla)}
      {sucursales.length > 0 ? (
        <span
          className={styles.pastilla}
          data-activa={sucActiva ? "true" : undefined}
          style={{ ["--carril" as string]: colorDeCarril("sucursal:0") }}
        >
          <span className={styles.punto} aria-hidden="true" />
          <Selector
            aria-label="Sucursal"
            className={styles.selector}
            value={sucActiva?.id ?? ""}
            onChange={(e) => onCambiar(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Sucursales · {sucursales.length}</option>
            {sucursales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </Selector>
          <Ojo />
        </span>
      ) : null}
      {fijos.filter((c) => c.clave !== "cliente").map(pastilla)}
    </div>
  );
}

/** Mientras llegan los carriles: el mismo alto, vacío. */
export function LugarDeCarriles() {
  return (
    <div className={styles.barra} aria-hidden="true">
      {/* Un botón, no un tramo: con el dedo los botones miden 44 px y el lugar tiene que medir lo mismo. */}
      <button type="button" disabled tabIndex={-1} className={styles.pastilla} style={{ visibility: "hidden" }}>
        Todo
      </button>
    </div>
  );
}
export function LugarDeDonde() {
  return (
    <div className={styles.elegir} style={{ visibility: "hidden" }} aria-hidden="true">
      <span className={styles.pregunta}>Todo</span>
      <div className={styles.opciones}>
        <button type="button" disabled tabIndex={-1} className={styles.pastilla}>Todo</button>
      </div>
    </div>
  );
}

/** En «Todo» no hay destino por omisión: se elige aquí antes de enviar. */
export function ElegirDestino(props: { carriles: Carril[]; elegido: number | null; falta: boolean; onElegir: (id: number | null) => void }) {
  const { carriles, elegido, falta, onElegir } = props;
  const sucursales = carriles.filter((c) => grupoDeCarril(c.clave) === "sucursal");
  const fijos = carriles.filter((c) => grupoDeCarril(c.clave) !== "sucursal");
  const sucursal = sucursales.find((c) => c.id === elegido) ?? null;
  const actual = carriles.find((c) => c.id === elegido) ?? null;
  const opcion = (c: Carril) => (
    <button
      key={c.id}
      type="button"
      aria-pressed={elegido === c.id}
      className={styles.pastilla}
      style={{ ["--carril" as string]: colorDeCarril(c.clave) }}
      onClick={() => onElegir(c.id)}
    >
      <span className={styles.punto} aria-hidden="true" />
      {c.nombre}
      {c.externa ? <Ojo /> : null}
    </button>
  );
  return (
    <div className={styles.elegir} role="group" aria-label="A quién le llega">
      <span className={styles.pregunta} data-falta={falta && !actual ? "true" : undefined} aria-live="polite">
        {actual ? (actual.externa ? "Lo ve el cliente" : "Solo el equipo") : falta ? FALTA_DESTINO : "¿A quién le llega?"}
      </span>
      <div className={styles.opciones} data-scroll-x="">
        {/* Primero el equipo: en el teléfono tienen que verse las dos salidas sin deslizar. */}
        {fijos.filter((c) => c.clave !== "cliente").map(opcion)}
        {fijos.filter((c) => c.clave === "cliente").map(opcion)}
        {sucursales.length > 0 ? (
          <span className={styles.pastilla} data-activa={sucursal ? "true" : undefined} style={{ ["--carril" as string]: colorDeCarril("sucursal:0") }}>
            <span className={styles.punto} aria-hidden="true" />
            <Selector
              aria-label="Enviar a una sucursal"
              className={styles.selector}
              value={sucursal?.id ?? ""}
              onChange={(e) => onElegir(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Sucursales · {sucursales.length}</option>
              {sucursales.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </Selector>
            <Ojo />
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Debajo del texto que se escribe: en qué carril cae y quién lo verá. */
export function DondeEscribes(props: { carril: Carril | null }) {
  const { carril } = props;
  if (!carril) return null;
  return (
    <div className={styles.donde} style={{ ["--carril" as string]: colorDeCarril(carril.clave) }}>
      <span className={styles.punto} aria-hidden="true" />
      <span>En «{carril.nombre}»</span>
      <span className={styles.quien}>{carril.externa ? "Lo ve el cliente" : "Solo el equipo"}</span>
    </div>
  );
}

export function Ojo() {
  return (
    <svg className={styles.ojo} width="13" height="13" viewBox="0 0 24 24" aria-label="Lo ve el cliente" role="img">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="2.8" fill="currentColor" />
    </svg>
  );
}
