import { largoDeMargen, montoLimpio, pistaDeMargen, textoDeMargen, tonoDeMargen } from "@/lib/cotizaciones-lista";
import type { MargenDeCotizacion } from "@/lib/cotizaciones-api";
import s from "./margen.module.css";

function Barra({ porcentaje, meta, minimo }: { porcentaje: number; meta: number; minimo: number | null }) {
  const largo = largoDeMargen(porcentaje, meta);
  return (
    <span className={s.barra} data-tono={tonoDeMargen(porcentaje, meta, minimo)} aria-hidden="true">
      <span className={s.lleno} style={{ width: `${largo.barra}%` }} />
      <span className={s.meta} style={{ left: `${largo.meta}%` }} />
    </span>
  );
}

/** «Margen 12 %» con su barra y la raya de la meta, para una tarjeta de la lista. */
export function MargenChico({ porcentaje, meta, minimo, className }: { porcentaje: number | null | undefined; meta: number; minimo: number | null; className?: string }) {
  const clase = [s.chico, className].filter(Boolean).join(" ");
  if (porcentaje == null) return <span className={clase}><span className={s.sinDato}>Margen sin medir</span></span>;
  return (
    <span className={clase} title={`Margen ${textoDeMargen(porcentaje)} · meta ${meta} %`}>
      <span className={s.rotulo}>Margen {textoDeMargen(porcentaje)}</span>
      <Barra porcentaje={porcentaje} meta={meta} minimo={minimo} />
    </span>
  );
}

/** La caja del detalle: cuánto deja, cuánto falta para la meta y qué la baja. */
export function CajaMargen({ margen, moneda }: { margen: MargenDeCotizacion; moneda: string }) {
  const pista = pistaDeMargen(margen);
  if (margen.porcentaje == null && !pista) return null;
  return (
    <section className={s.caja} aria-label="Margen">
      <p className={s.cabeza}>
        <b data-tono={margen.porcentaje == null ? undefined : tonoDeMargen(margen.porcentaje, margen.meta, margen.minimo)}>
          {margen.porcentaje == null ? "Margen sin medir" : `Margen ${textoDeMargen(margen.porcentaje)}`}
        </b>
        <span>
          meta {margen.meta} %{margen.falta ? ` · faltan ${montoLimpio(margen.falta, moneda)}` : margen.porcentaje != null ? " · cumple" : ""}
        </span>
      </p>
      {margen.porcentaje == null ? null : <Barra porcentaje={margen.porcentaje} meta={margen.meta} minimo={margen.minimo} />}
      {pista ? (
        <p className={s.pista}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" />
          </svg>
          {pista}
        </p>
      ) : null}
    </section>
  );
}
