import type { ColumnaPeriodo } from "@/lib/desempeno-ranking";
import s from "../desempeno.module.css";

/** Bloques que caben por columna; lo demás se dice con número. */
const TOPE = 6;

/** La semana día por día (o el mes por semanas): un bloque por actividad. */
export default function Semana({ columnas, titulo }: { columnas: ColumnaPeriodo[]; titulo: string }) {
  const hay = {
    // Sin nada en la semana, el verde se queda para que la gráfica diga qué mide.
    cumplidas: columnas.some((c) => c.cumplidas) || !columnas.some((c) => c.porRevisar || c.observadas || c.noCumplidas),
    porRevisar: columnas.some((c) => c.porRevisar),
    observadas: columnas.some((c) => c.observadas),
    noCumplidas: columnas.some((c) => c.noCumplidas),
  };
  return (
    <section className={s.semana} aria-label={titulo}>
      <div className={s.semanaCabeza}>
        <h3 className={s.rotulo}>{titulo}</h3>
        <span className={s.leyenda} aria-hidden="true">
          {hay.cumplidas ? <span data-forma="cumplida">En tiempo y forma</span> : null}
          {hay.porRevisar ? <span data-forma="por_revisar">Por revisar</span> : null}
          {hay.observadas ? <span data-forma="observada">Con falta</span> : null}
          {hay.noCumplidas ? <span data-forma="no_cumplida">No cumplida</span> : null}
        </span>
      </div>
      <ul className={s.columnas}>
        {columnas.map((c) => {
          const todos = [
            ...Array<string>(c.noCumplidas).fill("no_cumplida"),
            ...Array<string>(c.observadas).fill("observada"),
            ...Array<string>(c.porRevisar).fill("por_revisar"),
            ...Array<string>(c.cumplidas).fill("cumplida"),
          ];
          const visibles = todos.length > TOPE ? todos.slice(0, TOPE - 1) : todos;
          const partes = [
            c.cumplidas ? `${c.cumplidas} en tiempo y forma` : "",
            c.porRevisar ? `${c.porRevisar} por revisar` : "",
            c.observadas ? `${c.observadas} con falta` : "",
            c.noCumplidas ? `${c.noCumplidas} no ${c.noCumplidas === 1 ? "cumplida" : "cumplidas"}` : "",
          ].filter(Boolean);
          const texto = `${c.nombre}: ${partes.join(", ") || "sin actividades"}`;
          return (
            <li key={c.id} title={texto}>
              <span className="ui-sr-only">{texto}</span>
              <span className={s.pila} aria-hidden="true">
                {todos.length > visibles.length ? <span className={s.masBloques}>+{todos.length - visibles.length}</span> : null}
                {visibles.map((f, i) => (
                  <span key={i} className={s.bloque} data-forma={f} />
                ))}
                {todos.length ? null : <span className={s.bloque} data-forma="nada" />}
              </span>
              <span className={s.diaCorto} aria-hidden="true">
                {c.corta}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
