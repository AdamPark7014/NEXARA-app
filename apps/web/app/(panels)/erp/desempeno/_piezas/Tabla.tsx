import StarRoundedIcon from "@mui/icons-material/StarRounded";
import { Avatar, Badge, TarjetaFila } from "@/components/base";
import { NIVEL, textoCambio, tonoPct, type Fila } from "@/lib/desempeno-ranking";
import s from "../desempeno.module.css";

/**
 * El ranking. El lugar lo da el índice (horas planeadas entre reales); lo demás dice cómo lo hizo. Las columnas se quitan
 * según lo que mida la lista, y en el teléfono cada persona es una tarjeta de dos renglones.
 */
export default function Tabla({
  filas,
  elegida,
  minimo,
  etiqueta,
  hrefDe,
  onElegir,
}: {
  filas: Fila[];
  elegida: number | null;
  minimo: number;
  etiqueta: string;
  hrefDe: (f: Fila) => string;
  /** Sin él, cada renglón abre la página de la persona. */
  onElegir?: (id: number) => void;
}) {
  const conEstrellas = filas.some((f) => f.forma.estrellas != null);
  return (
    <div className={s.tabla} data-estrellas={conEstrellas ? "" : undefined}>
      <div className={s.cabecera} aria-hidden="true">
        <span />
        <span>Persona</span>
        <span className={s.cIndice}>Índice</span>
        <span className={s.cCambio}>Cambio</span>
        <span className={s.cHechas}>Hechas</span>
        <span className={s.cForma}>En tiempo y forma</span>
        <span className={s.cEvidencia}>Evidencia</span>
        {conEstrellas ? <span className={s.cEstrellas}>Estrellas</span> : null}
      </div>
      <ol className={s.filas} aria-label={etiqueta}>
        {filas.map((f) => (
          <Renglon
            key={f.persona.id}
            f={f}
            minimo={minimo}
            activa={elegida === f.persona.id}
            conEstrellas={conEstrellas}
            href={hrefDe(f)}
            onElegir={onElegir ? () => onElegir(f.persona.id) : undefined}
          />
        ))}
      </ol>
    </div>
  );
}

function Renglon({ f, minimo, activa, conEstrellas, href, onElegir }: { f: Fila; minimo: number; activa: boolean; conEstrellas: boolean; href: string; onElegir?: () => void }) {
  const { persona, resumen: r, forma } = f;
  const faltan = Math.max(0, minimo - r.medidas);
  const sinLugar = f.lugar == null;
  const partes = [
    sinLugar ? "Sin lugar" : `Lugar ${f.lugar}`,
    `${persona.nombre}${f.soyYo ? " (tú)" : ""}`,
    r.indice != null ? `índice ${r.indice}${r.nivel ? `, ${NIVEL[r.nivel].label.toLowerCase()}` : ""}` : "",
    f.cambio != null ? `${textoCambio(f.cambio)} contra el periodo anterior` : "",
    `${forma.hechas} de ${forma.total} hechas`,
    forma.enFormaPct != null ? `${forma.enFormaPct} % en tiempo y forma` : "",
    forma.evidenciaPct != null ? `${forma.evidenciaPct} % con evidencia` : "",
    forma.estrellas != null ? `${forma.estrellas} estrellas` : "",
  ];
  return (
    <TarjetaFila href={href} activa={activa} onElegir={onElegir} etiqueta={partes.filter(Boolean).join(", ")} className={s.fila}>
      <span className={s.lugar} data-podio={f.lugar != null && f.lugar <= 3 ? "" : undefined}>
        {f.lugar ?? "·"}
      </span>
      <span className={s.persona}>
        <Avatar name={persona.nombre} url={persona.avatarUrl} size={36} />
        <span className={s.quien}>
          <span className={s.nombre}>
            {persona.nombre}
            {f.soyYo ? <span className={s.tu}>Tú</span> : null}
          </span>
          <span className={s.sub}>{sinLugar && forma.total ? `Le ${faltan === 1 ? "falta 1 medida" : `faltan ${faltan} medidas`} para tener lugar` : (persona.puesto ?? "Sin puesto registrado")}</span>
        </span>
      </span>
      <span className={s.cIndice} data-nivel={r.nivel ?? undefined}>
        {r.indice ?? "—"}
      </span>
      <span className={s.cCambio}>
        {f.cambio == null ? (
          <span className={s.nada}>—</span>
        ) : (
          <Badge dot tone={f.cambio > 0 ? "success" : f.cambio < -5 ? "danger" : "neutral"} size="sm">
            {textoCambio(f.cambio)}
          </Badge>
        )}
      </span>
      <span className={s.cHechas}>
        {forma.hechas}
        {forma.noCumplidas ? <small>de {forma.total}</small> : null}
      </span>
      <span className={s.cForma}>
        <span className={s.barra} data-tono={tonoPct(forma.enFormaPct)}>
          <span style={{ inlineSize: `${forma.enFormaPct ?? 0}%` }} />
        </span>
        <span className={s.pct}>{forma.enFormaPct == null ? "—" : `${forma.enFormaPct} %`}</span>
      </span>
      <span className={s.cEvidencia}>{forma.evidenciaPct == null ? "—" : `${forma.evidenciaPct} %`}</span>
      {conEstrellas ? (
        <span className={s.cEstrellas}>
          {forma.estrellas == null ? (
            <span className={s.nada}>—</span>
          ) : (
            <span className={s.estrella}>
              <StarRoundedIcon aria-hidden="true" /> {forma.estrellas.toFixed(1)}
            </span>
          )}
        </span>
      ) : null}
    </TarjetaFila>
  );
}
