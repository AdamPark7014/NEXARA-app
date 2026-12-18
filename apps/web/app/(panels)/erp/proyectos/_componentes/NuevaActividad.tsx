"use client";

import { useEffect, useState } from "react";
import { Button, DateInput, Field, Input, Textarea } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { Dialogo } from "@/components/mesa-contable/piezas";
import { addActivityTeamMember } from "@/lib/ops-activities-api";
import {
  crearActividadDeProyecto,
  indicacionesDePaso,
  obtenerProyecto,
  type PasoConActividad,
} from "@/lib/proyectos-api";
import { PersonaSelect } from "./personas";
import type { SeccionProps } from "./tipos";
import styles from "./secciones.module.css";

const NOMBRE_PASO: Record<PasoConActividad, string> = {
  levantamiento: "Levantamiento",
  planos: "Planos",
  cronologia: "Instalación",
  cierre: "Cierre y entrega",
};

/**
 * Una actividad que nace del proyecto ya sabe de quién es: cliente y proyecto se heredan y solo se
 * pregunta qué, quién y cuándo. Con eso sus horas cuentan para el costo sin pasar por la bandeja.
 *
 * Con `paso` es el paso del proyecto hecho actividad (Adam, 18-12-2026: «el paso de levantamiento es como una
 * actividad donde asignas gente y deben documentar lo que les indiques, y debes poder hacerlo con IA»): el título
 * dice el paso, se eligen varias personas y se escribe (o se pide a la IA) qué deben documentar.
 */
export default function NuevaActividad({
  proyecto: p,
  token,
  personas,
  ocupado,
  mutar,
  abierto,
  onCerrar,
  onCreada,
  paso,
}: Pick<SeccionProps, "proyecto" | "token" | "personas" | "ocupado" | "mutar"> & {
  abierto: boolean;
  onCerrar: () => void;
  onCreada?: () => void;
  paso?: PasoConActividad | null;
}) {
  const { user } = useUser();
  const [titulo, setTitulo] = useState("");
  const [responsable, setResponsable] = useState("");
  const [ayudantes, setAyudantes] = useState<string[]>([]);
  const [fecha, setFecha] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const [redactando, setRedactando] = useState(false);
  const [avisoIa, setAvisoIa] = useState<string | null>(null);
  const quien = responsable || String(p.responsable?.id ?? user?.id ?? "");
  const lista = titulo.trim().length >= 3 && Boolean(quien);

  // Al abrir para un paso, el título ya lo dice; quien asigna lo puede cambiar.
  useEffect(() => {
    if (abierto && paso) setTitulo((t) => t || `${NOMBRE_PASO[paso]}: ${p.title}`.slice(0, 200));
  }, [abierto, paso, p.title]);

  const redactarConIa = async () => {
    if (!paso) return;
    setRedactando(true);
    setAvisoIa(null);
    try {
      const r = await indicacionesDePaso(token, p.id, paso, indicaciones);
      setIndicaciones(r.indicaciones.join("\n"));
      setAvisoIa(r.conIa ? "Lo redactó la IA para este proyecto: revísalo y cámbialo si hace falta." : "La IA no contestó: va la lista base.");
    } catch {
      setAvisoIa("No se pudo redactar ahora. Escríbelo a mano.");
    } finally {
      setRedactando(false);
    }
  };

  const crear = async () => {
    if (!lista) return;
    const texto = indicaciones
      .split("\n")
      .map((l) => l.replace(/^[•\-*]\s*/, "").trim())
      .filter(Boolean)
      .map((l) => `• ${l}`)
      .join("\n");
    const ok = await mutar(async () => {
      const creada = await crearActividadDeProyecto(token, p.id, {
        titulo: titulo.trim(),
        responsableId: Number(quien),
        fecha: fecha || undefined,
        indicaciones: texto || undefined,
        paso: paso ?? undefined,
      });
      for (const id of ayudantes) {
        if (id && id !== quien) await addActivityTeamMember(token, creada.id, { userId: Number(id), rol: "TECNICO" });
      }
      return obtenerProyecto(token, p.id);
    }, paso ? `${NOMBRE_PASO[paso]} asignado y ligado al proyecto.` : "Actividad creada y ligada al proyecto.");
    if (!ok) return;
    setTitulo("");
    setResponsable("");
    setAyudantes([]);
    setFecha("");
    setIndicaciones("");
    setAvisoIa(null);
    onCerrar();
    onCreada?.();
  };

  return (
    <Dialogo
      abierto={abierto}
      titulo={paso ? `Asignar ${NOMBRE_PASO[paso].toLowerCase()}` : "Nueva actividad"}
      onCerrar={onCerrar}
      onEnviar={() => void crear()}
      acciones={
        <>
          <Button variant="tertiary" onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={ocupado} disabled={!lista}>
            {paso ? "Asignar" : "Crear actividad"}
          </Button>
        </>
      }
    >
      <dl className={styles.heredado}>
        {p.client?.name ? (
          <div>
            <dt>Cliente</dt>
            <dd>{p.client.name}</dd>
            <span>Del proyecto</span>
          </div>
        ) : null}
        <div>
          <dt>Proyecto</dt>
          <dd>{p.title}</dd>
          <span>Del proyecto</span>
        </div>
      </dl>
      <Field label="¿Qué hay que hacer?" required>
        <Input
          value={titulo}
          maxLength={200}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Ej. Instalar cámaras del acceso principal"
        />
      </Field>
      <div className={styles.dosCampos}>
        <Field label={paso ? "Responsable" : "¿Quién?"} required>
          <PersonaSelect value={quien} onChange={setResponsable} personas={personas} vacio={null} />
        </Field>
        <Field label="¿Cuándo?">
          <DateInput value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
      </div>
      {paso ? (
        <>
          <fieldset className={styles.ayudantes}>
            <legend>Van también (opcional)</legend>
            <div className={styles.ayudantesLista}>
              {ayudantes.map((id, i) => (
                <PersonaSelect
                  key={i}
                  value={id}
                  onChange={(v) => setAyudantes((a) => (v ? a.map((x, j) => (j === i ? v : x)) : a.filter((_, j) => j !== i)))}
                  personas={personas}
                  vacio="Elige a alguien"
                  excluir={[quien, ...ayudantes.filter((_, j) => j !== i)].map(Number).filter(Boolean)}
                  aria-label={`Persona ${i + 2}`}
                />
              ))}
              <Button variant="tertiary" size="sm" onClick={() => setAyudantes((a) => [...a, ""])}>
                Agregar persona
              </Button>
            </div>
          </fieldset>
          <Field label="¿Qué deben documentar?" hint="Una cosa por renglón. Les llega como indicaciones de la actividad." optional>
            <Textarea
              rows={6}
              value={indicaciones}
              onChange={(e) => setIndicaciones(e.target.value)}
              placeholder={"Ej. Foto de cada punto donde va una cámara\nDistancia de cada punto al rack"}
            />
          </Field>
          <div className={styles.conIa}>
            <Button variant="secondary" size="sm" loading={redactando} onClick={() => void redactarConIa()}>
              {indicaciones.trim() ? "Mejorar con IA" : "Redactar con IA"}
            </Button>
            {avisoIa ? <span role="status">{avisoIa}</span> : null}
          </div>
        </>
      ) : null}
    </Dialogo>
  );
}
