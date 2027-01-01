"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { anunciarArea } from "@/lib/area-activa";
import { VERTIENTES, type ClaveVertiente } from "@/lib/inicio-cuadros";
import s from "./FranjaVertiente.module.css";

export type SeccionDeVertiente<T extends string = string> = {
  id: T;
  label: string;
  /** Cuántos hay; sin dato no se pinta nada (nunca un cero falso). */
  count?: number | null;
  /** Vive en otra pantalla: la pestaña navega. Sin esto, cambia aquí mismo con `onElegir`. */
  href?: string;
};

/**
 * Las secciones de la vertiente (maquetas aprobadas el 24-12-2026), como pestañas arriba
 * de todo, para pasar de «Prospectos» a «Clientes finales» o de «Proyectos» a «Cotizaciones» sin volver al Inicio.
 */
export function FranjaVertiente<T extends string>({
  clave,
  secciones,
  activa,
  onElegir,
}: {
  clave: ClaveVertiente;
  secciones: ReadonlyArray<SeccionDeVertiente<T>>;
  activa: T;
  onElegir?: (id: T) => void;
}) {
  const area = VERTIENTES.find((v) => v.clave === clave)!;
  const seccion = secciones.find((x) => x.id === activa)?.label ?? area.nombre;

  useEffect(() => {
    anunciarArea({ clave, nombre: area.nombre, seccion });
  }, [clave, area.nombre, seccion]);
  useEffect(() => () => anunciarArea(null), []);

  return <FranjaSecciones etiqueta={`Secciones de ${area.nombre}`} secciones={secciones} activa={activa} onElegir={onElegir} />;
}

/** Las mismas pestañas para un módulo que cruza las áreas (Cotizaciones): no anuncia ninguna en la barra de arriba. */
export function FranjaSecciones<T extends string>({
  etiqueta,
  secciones,
  activa,
  onElegir,
}: {
  etiqueta: string;
  secciones: ReadonlyArray<SeccionDeVertiente<T>>;
  activa: T;
  onElegir?: (id: T) => void;
}) {
  const fila = useRef<HTMLDivElement>(null);
  const cuentas = secciones.map((x) => x.count ?? "").join("|");
  // La pestaña abierta se ve completa, también cuando llegan las cuentas y la empujan.
  useEffect(() => {
    const abierta = fila.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!fila.current || !abierta) return;
    const inicio = abierta.offsetLeft - fila.current.offsetLeft;
    const sobra = inicio + abierta.offsetWidth + 24 - fila.current.clientWidth;
    if (sobra > fila.current.scrollLeft) fila.current.scrollLeft = sobra;
    else if (inicio < fila.current.scrollLeft) fila.current.scrollLeft = Math.max(0, inicio - 24);
  }, [activa, cuentas]);
  return (
    <div ref={fila} className={s.secciones} role="tablist" aria-label={etiqueta} data-scroll-x>
      {secciones.map((x) => {
        const on = x.id === activa;
        const dentro = (
          <>
            {x.label}
            {x.count != null ? <span className={s.cuenta}>{x.count}</span> : null}
          </>
        );
        return x.href && !on ? (
          <Link key={x.id} href={x.href} role="tab" aria-selected={false} className={s.seccion}>
            {dentro}
          </Link>
        ) : (
          <button key={x.id} type="button" role="tab" aria-selected={on} className={s.seccion} onClick={() => (on ? undefined : onElegir?.(x.id))}>
            {dentro}
          </button>
        );
      })}
    </div>
  );
}
