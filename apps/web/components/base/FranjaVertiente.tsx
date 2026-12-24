"use client";

import Link from "next/link";
import { useEffect } from "react";
import IconoColor from "@/components/ui/IconoColor";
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
 * La franja de la vertiente (maquetas aprobadas el 24-12-2026): el nombre del área y sus secciones en una sola tira arriba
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

  return (
    <div className={s.franja} data-m={area.tinta}>
      <span className={s.area}>
        <span className={s.icono}>
          <IconoColor clave={clave} size={20} />
        </span>
        <span className={s.nombre}>{area.nombre}</span>
      </span>
      <div className={s.secciones} role="tablist" aria-label={`Secciones de ${area.nombre}`} data-scroll-x>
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
    </div>
  );
}
