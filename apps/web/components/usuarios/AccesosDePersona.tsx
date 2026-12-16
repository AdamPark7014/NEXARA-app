"use client";

/**
 * Panel de la persona en Usuarios (fila 1.6, maqueta «Usuarios y accesos» aprobada el 16-12-2026): qué cuadros le da
 * su puesto y qué accesos propios trae encima. Solo dirección general los prende o apaga; los demás los leen.
 */
import { useState } from "react";
import { Button, Skeleton, Switch } from "@/components/base";
import { ACCESOS_PERSONA } from "@/lib/accesos-persona";
import type { CuadroDelPuesto } from "@/lib/usuarios-accesos";
import s from "./AccesosDePersona.module.css";

export type AccesosDePersonaProps = {
  puesto: string;
  /** null mientras llega lo del puesto. */
  cuadros: CuadroDelPuesto[] | null;
  accesos: readonly string[];
  puedeCambiar: boolean;
  guardando?: boolean;
  onCambiar: (siguientes: string[]) => void;
};

/** Los que caben de un vistazo; el resto se abre con un toque. */
const A_LA_VISTA = 8;

export default function AccesosDePersona({ puesto, cuadros, accesos, puedeCambiar, guardando, onCambiar }: AccesosDePersonaProps) {
  const [todos, setTodos] = useState(false);
  const visibles = cuadros && !todos ? cuadros.slice(0, A_LA_VISTA) : cuadros;
  const activos = ACCESOS_PERSONA.filter((a) => accesos.includes(a.clave));
  const cambiar = (clave: string, encendido: boolean) => {
    const resto = accesos.filter((c) => c !== clave);
    onCambiar(encendido ? [...resto, clave] : resto);
  };

  return (
    <>
      <section className={s.bloque} aria-labelledby="accesos-puesto">
        <h3 id="accesos-puesto" className={s.titulo}>Por su puesto ve estos cuadros</h3>
        <p className={s.nota}>{puesto}. Se cambia con su puesto, no aquí.</p>
        {cuadros === null ? (
          <Skeleton height={28} />
        ) : cuadros.length === 0 ? (
          <p className={s.nota}>Su puesto no abre ningún módulo por sí solo.</p>
        ) : (
          <>
            <ul className={s.cuadros}>
              {(visibles ?? []).map((c) => (
                <li key={c.id} className={s.cuadro}>{c.label}</li>
              ))}
            </ul>
            {!todos && cuadros.length > A_LA_VISTA ? (
              <Button variant="ghost" size="sm" onClick={() => setTodos(true)} style={{ alignSelf: "flex-start" }}>
                {`Ver los ${cuadros.length}`}
              </Button>
            ) : null}
          </>
        )}
      </section>

      <section className={s.bloque} aria-labelledby="accesos-propios">
        <h3 id="accesos-propios" className={s.titulo}>Accesos de esta persona</h3>
        <p className={s.nota}>Encima de lo que da su puesto</p>
        {puedeCambiar ? (
          <ul className={s.accesos}>
            {ACCESOS_PERSONA.map((a) => (
              <li key={a.clave}>
                <Switch
                  label={a.etiqueta}
                  description={a.ayuda}
                  checked={accesos.includes(a.clave)}
                  disabled={guardando}
                  onChange={(e) => cambiar(a.clave, e.target.checked)}
                />
              </li>
            ))}
          </ul>
        ) : activos.length === 0 ? (
          <p className={s.nota}>Solo los de su puesto.</p>
        ) : (
          <ul className={s.accesos}>
            {activos.map((a) => (
              <li key={a.clave} className={s.leido}>
                {a.etiqueta}
                <span className={s.leidoAyuda}>{a.ayuda}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
