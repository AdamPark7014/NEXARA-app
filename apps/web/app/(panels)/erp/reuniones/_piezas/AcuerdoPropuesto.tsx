"use client";

import { useEffect, useRef } from "react";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import PersonOutlineRoundedIcon from "@mui/icons-material/PersonOutlineRounded";
import { Button, DateInput, Field, LinkButton, Select, Textarea } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { Persona } from "@/components/cotizaciones/persona";
import { PRIORIDAD_LABEL, faltaResponsable, type Prioridad, type Propuesta } from "@/lib/grabacion-api";
import { diaCorto } from "@/lib/reuniones-tablero";
import { primerNombre } from "@/lib/celebraciones";
import type { PersonaDelEquipo } from "./Comunes";
import s from "./tablero.module.css";

/** Un acuerdo del borrador: qué, a quién le toca, para cuándo y si será actividad. Todo se corrige aquí mismo. */
export default function AcuerdoPropuesto({
  p,
  personas,
  abierto,
  onAbrir,
  onCerrar,
  onCambio,
}: {
  p: Propuesta;
  personas: PersonaDelEquipo[];
  /** Se está corrigiendo. */
  abierto: boolean;
  onAbrir: () => void;
  onCerrar: () => void;
  onCambio: (cambio: Partial<Propuesta>) => void;
}) {
  const raiz = useRef<HTMLLIElement>(null);
  const falta = faltaResponsable(p);
  const responsable: PersonaDelEquipo | undefined = [...personas, ...p.candidatos].find((x) => String(x.id) === p.responsableId);
  const nombre = responsable?.nombre ?? null;
  // La IA dudó entre dos: van primero, sin esconder al resto.
  const dudas = p.candidatos.filter((c) => !p.responsableId || String(c.id) !== p.responsableId);
  const resto = personas.filter((x) => !dudas.some((d) => d.id === x.id));

  // Al abrirse, el foco va a lo que falta: a quién le toca o el texto.
  useEffect(() => {
    if (!abierto) return;
    raiz.current?.querySelector<HTMLElement>(falta && p.descripcion ? "select" : "textarea")?.focus();
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  if (abierto) {
    return (
      <li ref={raiz} className={s.acuerdo} data-falta={falta ? "" : undefined}>
        <div className={s.edicion}>
          <Field label="Qué se acordó">
            <Textarea rows={2} value={p.descripcion} maxLength={600} onChange={(e) => onCambio({ descripcion: e.target.value })} />
          </Field>
          <div className={s.par}>
            <Field label="A quién le toca" hint={!p.responsableId && p.textoResponsable ? `En la reunión dijeron «${p.textoResponsable}»` : undefined}>
              <Select value={p.responsableId} onChange={(e) => onCambio({ responsableId: e.target.value })}>
                <option value="">Elige a la persona</option>
                {dudas.length ? (
                  <optgroup label="Quizá">
                    {dudas.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nombre}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {resto.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
                {p.responsableId && !resto.some((x) => String(x.id) === p.responsableId) && nombre ? <option value={p.responsableId}>{nombre}</option> : null}
              </Select>
            </Field>
            <Field label="Para cuándo">
              <DateInput value={p.fechaCompromiso} onChange={(e) => onCambio({ fechaCompromiso: e.target.value })} />
            </Field>
            <Field label="Prioridad">
              <Select value={p.prioridad} onChange={(e) => onCambio({ prioridad: e.target.value as Prioridad })}>
                {(Object.keys(PRIORIDAD_LABEL) as Prioridad[]).map((k) => (
                  <option key={k} value={k}>
                    {PRIORIDAD_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className={s.renglon}>
            <LinkButton onClick={() => (onCambio({ incluir: false }), onCerrar())}>Quitar este acuerdo</LinkButton>
            <Button size="sm" variant="primary" disabled={!p.descripcion.trim()} onClick={onCerrar}>
              Listo
            </Button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li ref={raiz} className={s.acuerdo} data-falta={falta ? "" : undefined}>
      <div className={s.texto}>
        <p className={s.que2}>{p.descripcion || "Acuerdo sin texto"}</p>
        <div className={s.quien}>
          {nombre ? (
            <>
              <Persona nombre={nombre} avatarUrl={responsable?.avatarUrl} tam={24} />
              <span>
                {primerNombre(nombre)} · {p.fechaCompromiso ? diaCorto(p.fechaCompromiso) : "sin fecha"}
                {p.prioridad === "alta" ? " · prioridad alta" : ""}
              </span>
            </>
          ) : (
            <>
              <span className={s.sinDueno} aria-hidden="true">
                <PersonOutlineRoundedIcon sx={{ fontSize: 15 }} />
              </span>
              <span className={s.falta}>Sin responsable</span>
            </>
          )}
        </div>
      </div>
      <div className={s.botones}>
        {falta ? (
          <Button size="sm" variant="primary" onClick={onAbrir}>
            Asignar
          </Button>
        ) : p.crearActividad ? (
          <button
            type="button"
            className={s.seraActividad}
            aria-pressed
            title="Tócalo para que solo quede como acuerdo"
            onClick={() => onCambio({ crearActividad: false })}
          >
            <CheckRoundedIcon aria-hidden /> Será actividad
          </button>
        ) : (
          <Button size="sm" aria-pressed={false} onClick={() => onCambio({ crearActividad: true })}>
            Crear actividad
          </Button>
        )}
        <Button size="sm" variant="ghost" icon aria-label={`Corregir: ${p.descripcion || "acuerdo sin texto"}`} onClick={onAbrir}>
          <Ico nombre="pencil" />
        </Button>
      </div>
    </li>
  );
}
