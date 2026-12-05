import { partesDelFolio } from "@/lib/cotizacion-folio";
import type { CotizacionRow } from "@/lib/cotizaciones-api";
import s from "./cotizaciones.module.css";

/**
 * El folio con sus piezas: clave de quien la hizo, consecutivo, cadena de quienes intervinieron y revisión.
 * Si RH no ha dado la clave completa (relleno de ceros) se escriben solo las dos iniciales: `NEX-RA-0001`; el folio
 * entero queda en el `title`.
 */
export function FolioColor({ folio }: { folio: string }) {
  const partes = partesDelFolio(folio);
  if (!partes) return <span className={`${s.folio} ${s.folioViejo}`}>{folio}</span>;
  return (
    <span className={s.folio} title={folio}>
      NEX-<span className={s.folioClave}>{partes.claveCompleta ? partes.nomenclatura : partes.siglas}</span>-{String(partes.consecutivo).padStart(4, "0")}
      {partes.cadena.length ? (
        <>
          -<span className={s.folioCadena}>{partes.cadena.join(".")}</span>
        </>
      ) : null}
      {partes.revision > 1 ? (
        <>
          -<span className={s.folioRevision}>R{partes.revision}</span>
        </>
      ) : null}
    </span>
  );
}

/** «Luis Joel Aguilar · su #7 · revisión 2»: el folio en palabras, corto para el título de la celda. */
export function folioEnPalabras(row: Pick<CotizacionRow, "folio" | "elaboro">): string {
  const partes = partesDelFolio(row.folio);
  if (!partes) return row.elaboro?.nombre ? `Hecha por ${row.elaboro.nombre}` : "Sin autor registrado";
  return [
    row.elaboro?.nombre || `Clave ${partes.nomenclatura}`,
    `su #${partes.consecutivo}`,
    partes.revision > 1 ? `revisión ${partes.revision}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
