import { bloquesDelCuerpo } from "@/lib/documentos-api";
import s from "./hoja.module.css";

const FECHA = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" });
export const fechaDeHoja = (cuando: string | Date) => FECHA.format(new Date(cuando));

/**
 * El documento en papel, siempre en blanco. Es la hoja de lectura; el PDF que recibe el cliente lleva además la portada
 * de las cotizaciones. `completa` crece con el texto; sin ella se ve la primera hoja.
 */
export default function Hoja({
  folio,
  borrador,
  fecha,
  destinatario,
  atencion,
  titulo,
  cuerpo,
  firma,
  completa = false,
}: {
  folio: string;
  borrador: boolean;
  fecha: string | Date;
  destinatario?: string | null;
  atencion?: string | null;
  titulo: string;
  cuerpo: string;
  firma: { nombre: string; puesto?: string | null } | null;
  completa?: boolean;
}) {
  const bloques = bloquesDelCuerpo(cuerpo);
  return (
    <article className={s.hoja} data-completa={completa ? "" : undefined} aria-label={`Hoja de ${folio}`}>
      <header className={s.membrete}>
        <span className={s.logo} aria-hidden="true">
          <img src="/brand/nexara-mark-v2.png" alt="" />
        </span>
        <span className={s.marca}>NEXARA</span>
        <span className={s.folio}>
          {folio}
          {borrador ? " · BORRADOR" : ""}
        </span>
      </header>
      <p className={s.fecha}>{fechaDeHoja(fecha)}</p>
      {destinatario?.trim() || atencion?.trim() ? (
        <p className={s.para}>
          {destinatario?.trim() ? <b>{destinatario}</b> : null}
          {atencion?.trim() ? <span>Atención: {atencion}</span> : null}
        </p>
      ) : null}
      <p className={s.asunto}>Asunto: {titulo.trim() || <i>sin escribir</i>}</p>
      <div className={s.cuerpo}>
        {bloques.length ? (
          bloques.map((b, i) =>
            b.tipo === "titulo" ? (
              <h3 key={i} className={s.apartado}>
                {b.texto}
              </h3>
            ) : (
              <p key={i} className={b.tipo === "vineta" ? s.vineta : undefined}>
                {b.texto}
              </p>
            ),
          )
        ) : (
          <span className={s.renglones} aria-hidden="true">
            {[96, 92, 98, 88, 94, 60].map((ancho, i) => (
              <span key={i} style={{ width: `${ancho}%` }} />
            ))}
          </span>
        )}
      </div>
      <footer className={s.pie}>
        <span className={s.firma}>
          <b>{firma?.nombre ?? "Quien lo elabora"}</b>
          {firma?.puesto ? <span>{firma.puesto}</span> : null}
        </span>
        <span className={s.sitio}>nexara.com.mx</span>
      </footer>
    </article>
  );
}
