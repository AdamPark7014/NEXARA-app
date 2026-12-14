"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ModuloTile from "@/components/ui/ModuloTile";
import { useMenuDeCuadros } from "@/components/app-shell/menu-context";
import { ANCHO_CUADROS_FLUIDOS, columnasDeCuadros, cuadrosDeModulos, cuadrosDeVertiente, saludo } from "@/lib/inicio-cuadros";
import styles from "./inicio.module.css";

/**
 * Inicio de cuadros: tres vertientes grandes y, debajo, los módulos de la persona. Es el menú de Core
 * (ya no hay barra lateral). No pide datos: enseña lo que el AppShell ya decidió que esta persona puede abrir.
 */
export default function InicioDeCuadros() {
  const { modulos, nombre, listo } = useMenuDeCuadros();
  const vertientes = useMemo(() => cuadrosDeVertiente(modulos), [modulos]);
  const cuadros = useMemo(() => cuadrosDeModulos(modulos, vertientes), [modulos, vertientes]);
  // La hora es del navegador: se lee ya montado para que el servidor y el cliente pinten lo mismo.
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => setAhora(new Date()), []);

  // Columnas según el ancho real, para que el último cuadro no quede solo en su renglón. Se mide antes de pintar
  // (y la cuadrícula espera oculta ese instante) para que nada brinque al cargar.
  const rejilla = useRef<HTMLUListElement | null>(null);
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = rejilla.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setAncho(Math.round(el.clientWidth)));
    ro.observe(el);
    setAncho(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const columnas = ancho >= ANCHO_CUADROS_FLUIDOS ? columnasDeCuadros(cuadros.length, ancho) : null;

  const fecha = ahora
    ? new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" }).format(ahora)
    : "";

  return (
    <div className={styles.pagina}>
      <header className={styles.cabeza}>
        <h1 className={styles.saludo}>
          {ahora ? saludo(ahora.getHours()) : "Hola"}
          {nombre ? `, ${nombre}` : ""}
        </h1>
        <p className={styles.fecha}>{fecha || " "}</p>
      </header>

      {vertientes.length > 0 ? (
        <ul className={styles.vertientes} aria-label="Vertientes" data-n={vertientes.length} data-listo={listo ? "true" : undefined}>
          {vertientes.map((v) => (
            <li key={v.clave}>
              <Link href={v.url} className={styles.vertiente} data-m={v.tinta}>
                <span className={styles.vertienteIcono}>
                  <ModuloTile tinta={v.tinta} glifo={v.glifo} size={44} />
                </span>
                <span className={styles.vertienteTexto}>
                  <span className={styles.vertienteNombre}>{v.nombre}</span>
                  <span className={styles.vertienteFrase}>{v.frase}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <ul
        ref={rejilla}
        className={styles.cuadros}
        aria-label="Módulos"
        data-listo={ancho > 0 && listo ? "true" : undefined}
        style={columnas ? { gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` } : undefined}
      >
        {cuadros.map((m) => (
          <li key={m.id}>
            <Link href={m.url} className={styles.cuadro}>
              <span className={styles.cuadroIcono}>
                <ModuloTile moduleId={m.id} size={44} />
                {m.cuenta ? <span className={styles.cuenta}>{m.cuenta}</span> : null}
              </span>
              <span className={styles.cuadroNombre}>{m.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
