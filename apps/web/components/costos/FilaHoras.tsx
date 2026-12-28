"use client";

import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import Presencia from "@/components/asistente/Presencia";
import { Avatar, Button } from "@/components/base";
import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { cuandoSeTrabajo, horas, pesos, quienLaTrabajo, type FilaLigada, type FilaPorLigar } from "@/lib/costos";
import s from "./horas.module.css";

const momento = (iso: string) =>
  new Date(iso).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short" }).replace(".", "");

/** Una actividad de la bandeja: quién y cuándo la trabajó, a dónde se sugiere o a dónde quedó, y sus dos botones. */
export default function FilaHoras({
  f,
  activa,
  ocupada,
  onElegir,
  onAceptar,
  onDeshacer,
}: {
  f: FilaPorLigar | FilaLigada;
  activa: boolean;
  ocupada: boolean;
  /** Abre «¿A dónde va esta actividad?» con ella. */
  onElegir: () => void;
  onAceptar?: () => void;
  onDeshacer?: () => void;
}) {
  const liga = "liga" in f ? f.liga : null;
  const sugerencia = "sugerencia" in f ? f.sugerencia : null;
  return (
    <li className={s.fila} data-activa={activa ? "" : undefined} aria-busy={ocupada || undefined}>
      <PersonaTocable foto="sola" id={f.gente[0]?.id} nombre={f.gente[0]?.nombre ?? "?"} avatarUrl={f.gente[0]?.avatarUrl}>
        <Avatar name={f.gente[0]?.nombre ?? "?"} url={f.gente[0]?.avatarUrl} size={36} />
      </PersonaTocable>
      <div className={s.texto}>
        <button type="button" className={s.elegir} aria-pressed={activa} onClick={onElegir}>
          {f.titulo}
        </button>
        <span>{[quienLaTrabajo(f), cuandoSeTrabajo(f), f.cliente].filter(Boolean).join(" · ")}</span>
        {liga ? (
          <span className={s.sugiere}>
            <span>
              Quedó en: <b>{liga.nombre}</b>
              {liga.por ? ` · ${liga.por}${liga.cuando ? `, ${momento(liga.cuando)}` : ""}` : ""}
            </span>
          </span>
        ) : sugerencia ? (
          <span className={s.sugiere} title={sugerencia.motivo}>
            {sugerencia.fuente === "IA" ? <Presencia talla={18} quieta /> : <AutoAwesomeOutlinedIcon sx={{ fontSize: 16 }} aria-hidden />}
            <span>
              {sugerencia.fuente === "IA" ? "La IA sugiere:" : "Se sugiere:"} <b>{sugerencia.nombre}</b>
            </span>
          </span>
        ) : (
          <span>Sin sugerencia</span>
        )}
      </div>
      <div className={s.lado}>
        <span className={s.horas}>
          {horas(f.horas)}
          {f.costo ? <small>{pesos(f.costo)}</small> : null}
        </span>
        {onDeshacer ? (
          <Button size="sm" disabled={ocupada} onClick={onDeshacer} aria-label={`Deshacer la liga de ${f.titulo}`}>
            Deshacer
          </Button>
        ) : null}
        {sugerencia && onAceptar ? (
          <Button variant="primary" size="sm" disabled={ocupada} onClick={onAceptar} aria-label={`Aceptar ${sugerencia.nombre} para ${f.titulo}`}>
            Aceptar
          </Button>
        ) : null}
        <Button size="sm" disabled={ocupada} onClick={onElegir} aria-label={`${liga ? "Cambiar" : "Elegir"} a dónde va ${f.titulo}`}>
          {liga ? "Cambiar" : "Elegir"}
        </Button>
      </div>
    </li>
  );
}
