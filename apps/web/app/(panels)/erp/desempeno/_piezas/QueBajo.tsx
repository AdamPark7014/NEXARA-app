import Link from "next/link";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import { diaCorto, motivosDelPeriodo, type Detalle } from "@/lib/desempeno-ranking";
import s from "../desempeno.module.css";

/** Qué bajó el periodo, con las actividades de cada motivo a un toque. */
export default function QueBajo({ detalle, titulo }: { detalle: Detalle; titulo: string }) {
  const motivos = motivosDelPeriodo(detalle.actividades);
  const { herramientasTarde: tarde } = detalle;
  if (!motivos.length && !tarde.length) return null;
  return (
    <section className={s.queBajo} aria-label={titulo}>
      <h3 className={s.rotulo}>{titulo}</h3>
      <div className={s.motivos}>
        {motivos.map((m) => (
          <details key={m.clave} className={s.motivo}>
            <summary>
              <span className={s.motivoN}>{m.actividades.length}</span>
              <span className={s.motivoTexto}>
                <strong>{m.titulo}</strong>
                <span>{m.sub}</span>
              </span>
              <ChevronRightRoundedIcon className={s.flechita} aria-hidden="true" />
            </summary>
            <ul>
              {m.actividades.map((a) => (
                <li key={a.id}>
                  <Link href={`/erp/actividades/${a.id}`}>
                    <span>{a.titulo}</span>
                    <small>
                      {a.folio} · {diaCorto(a.dia)}
                      {m.clave === "despues" && a.desviacionPct != null ? ` · ${a.desviacionPct} % más` : ""}
                      {(m.clave === "tarde" || m.clave === "registrada") && a.forma?.detalle ? ` · ${a.forma.detalle}` : ""}
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ))}
        {tarde.length ? (
          <details className={s.motivo}>
            <summary>
              <span className={s.motivoN}>{tarde.length}</span>
              <span className={s.motivoTexto}>
                <strong>{tarde.length === 1 ? "Herramienta devuelta tarde" : "Herramientas devueltas tarde"}</strong>
                <span>No mueve su lugar</span>
              </span>
              <ChevronRightRoundedIcon className={s.flechita} aria-hidden="true" />
            </summary>
            <ul>
              {tarde.map((h) => (
                <li key={h.id}>
                  <span className={s.motivoLinea}>
                    <span>{h.nombre}</span>
                    <small>
                      {h.dias} {h.dias === 1 ? "día" : "días"} {h.devuelta ? "después de su fecha" : "y sigue afuera"}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </section>
  );
}
