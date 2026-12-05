"use client";

import { Segmented } from "@/components/base";
import { PERIODOS_INICIO, fechaLargaMx, lineaDelEquipo, resumenDelDia, saludoPara, type EquipoInicio, type Espera, type PeriodoInicio } from "@/lib/inicio-reglas";
import type { Carga } from "./useCarga";
import s from "./inicio.module.css";

/**
 * El día en una frase («6 aprobaciones esperan · $305,732.50»), lo que sí se sabe del equipo y, si hay datos que
 * lo respalden, el conmutador Hoy / Semana / Mes de las cifras.
 */
export default function Encabezado({
  nombre,
  ahora,
  esperas,
  equipo,
  periodo,
  onPeriodo,
  conPeriodo,
}: {
  nombre: string;
  ahora: Date;
  /** Lo que sigue esperando tu firma (sin lo que acabas de aprobar y aún puedes deshacer). */
  esperas: Carga<Espera[]> & { visibles: Espera[] | null };
  equipo: Carga<EquipoInicio>;
  periodo: PeriodoInicio;
  onPeriodo: (p: PeriodoInicio) => void;
  /** Ninguna fuente respalda un periodo → no se pinta el conmutador. */
  conPeriodo: boolean;
}) {
  const saludo = `${saludoPara(ahora)}${nombre ? `, ${nombre}` : ""}`;
  const frase = esperas.visibles ? resumenDelDia(esperas.visibles) : null;
  const linea = equipo.datos ? lineaDelEquipo(equipo.datos) : null;

  return (
    <header className={s.hola}>
      <p className={s.fecha}>
        {saludo} · {fechaLargaMx(ahora)}
      </p>
      {frase ? (
        <h1 className={s.frase}>{frase}</h1>
      ) : esperas.cargando ? (
        <h1 className={s.frase} aria-busy="true" aria-label="Cargando el resumen del día">
          <span className={s.sk} style={{ width: "min(420px, 80%)", height: 26, display: "block" }} />
        </h1>
      ) : (
        <h1 className={s.frase}>Tu resumen del día</h1>
      )}
      {linea ? (
        <p className={s.lineaEquipo}>{linea}</p>
      ) : equipo.cargando ? (
        <p className={s.lineaEquipo} aria-hidden="true">
          <span className={s.sk} style={{ width: "min(560px, 90%)", height: 16, display: "block", marginTop: 4 }} />
        </p>
      ) : (
        // Sin equipo a cargo no hay frase, pero el renglón conserva su alto: si desaparecía al terminar de cargar, todo
        // lo de abajo subía 24 px (salto de diseño).
        <p className={s.lineaEquipo} aria-hidden="true" />
      )}
      {conPeriodo ? (
        <div className={s.periodo}>
          <Segmented items={PERIODOS_INICIO} value={periodo} onChange={onPeriodo} ariaLabel="Periodo de las cifras" />
        </div>
      ) : null}
    </header>
  );
}
