"use client";

import { useEffect, useState } from "react";
import { Button, DateInput, Field, Input, Select, Textarea } from "@/components/base";
import SistemaCampo from "@/components/ops/SistemaCampo";
import { validarSistema } from "@/lib/sistemas-actividad";
import { obtenerTiposActividad, type CatalogoTipos } from "@/lib/tipos-actividad";
import { SolicitarActividad } from "@/components/asignar/ElegirActividad";
import { soloSusTareas } from "@/lib/solo-sus-tareas";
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

/** Los tipos que son un paso del flujo del proyecto: tienen lista de qué documentar (y la redacta la IA). */
const PASO_DE_TIPO: Record<string, PasoConActividad | undefined> = {
  "proyectos.levantamiento": "levantamiento",
  "proyectos.planos": "planos",
  "proyectos.cierre": "cierre",
};
const TIPO_DE_PASO: Partial<Record<PasoConActividad, string>> = {
  levantamiento: "proyectos.levantamiento",
  planos: "proyectos.planos",
  cierre: "proyectos.cierre",
};

/**
 * Una actividad que nace del proyecto ya sabe de quién es: cliente y proyecto se heredan y solo se
 * pregunta qué, quién y cuándo. Con eso sus horas cuentan para el costo sin pasar por la bandeja.
 *
 * Con `paso` es el paso del proyecto hecho actividad (Adam, 18-12-2026: «el paso de levantamiento es como una
 * actividad donde asignas gente y deben documentar lo que les indiques, y debes poder hacerlo con IA»): el título
 * dice el paso, se eligen varias personas y se escribe (o se pide a la IA) qué deben documentar.
 *
 * Sin `paso` se elige el tipo de Proyectos, el levantamiento incluido (Adam, 24-12-2026): antes todo se guardaba como
 * instalación.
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
  paso: pasoDado,
}: Pick<SeccionProps, "proyecto" | "token" | "personas" | "ocupado" | "mutar"> & {
  abierto: boolean;
  onCerrar: () => void;
  onCreada?: () => void;
  paso?: PasoConActividad | null;
}) {
  const { user } = useUser();
  const [catalogo, setCatalogo] = useState<CatalogoTipos | null>(null);
  const [tipoElegido, setTipoElegido] = useState("");
  const [sistema, setSistema] = useState("");
  const [titulo, setTitulo] = useState("");
  const [responsable, setResponsable] = useState("");
  const [ayudantes, setAyudantes] = useState<string[]>([]);
  const [fecha, setFecha] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const [redactando, setRedactando] = useState(false);
  const [avisoIa, setAvisoIa] = useState<string | null>(null);
  // Lizeth, ventas y finanzas solo se la ponen a sí mismas (Adam, 28-12-2026); la de otro se solicita.
  const soloMia = soloSusTareas(user);
  const quien = soloMia ? String(user?.id ?? "") : responsable || String(p.responsable?.id ?? user?.id ?? "");
  const tipos = (catalogo?.tipos ?? []).filter((t) => t.area === "proyectos");
  const tipoClave = pasoDado ? TIPO_DE_PASO[pasoDado] ?? "" : tipoElegido;
  const tipo = tipos.find((t) => t.clave === tipoClave) ?? null;
  const paso = pasoDado ?? PASO_DE_TIPO[tipoClave] ?? null;
  const pideTipo = !pasoDado && tipos.length > 0;
  const pideSistema = Boolean(tipo?.pideSistema);
  const lista = titulo.trim().length >= 3 && Boolean(quien) && (!pideTipo || Boolean(tipo)) && (!pideSistema || validarSistema(sistema) === null);

  // Si no cargan los tipos se puede crear igual: la API lo deduce del título.
  useEffect(() => {
    if (!abierto || catalogo) return;
    let vivo = true;
    obtenerTiposActividad(token)
      .then((c) => vivo && setCatalogo(c))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [abierto, catalogo, token]);

  const elegirTipo = (clave: string) => {
    const nuevo = tipos.find((t) => t.clave === clave) ?? null;
    setTipoElegido(clave);
    // El arranque del título cambia con el tipo mientras no se haya escrito algo propio.
    setTitulo((t) => (!t.trim() || t === tituloDeTipo(tipo, p.title) ? tituloDeTipo(nuevo, p.title) : t));
    if (!nuevo?.pideSistema) setSistema("");
  };

  // Al abrir para un paso, el título ya lo dice; quien asigna lo puede cambiar.
  useEffect(() => {
    if (abierto && pasoDado) setTitulo((t) => t || `${NOMBRE_PASO[pasoDado]}: ${p.title}`.slice(0, 200));
  }, [abierto, pasoDado, p.title]);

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
        tipoClave: tipo?.clave,
        sistema: (pideSistema && sistema.trim()) || undefined,
      });
      for (const id of ayudantes) {
        if (id && id !== quien) await addActivityTeamMember(token, creada.id, { userId: Number(id), rol: "TECNICO" });
      }
      return obtenerProyecto(token, p.id);
    }, pasoDado ? `${NOMBRE_PASO[pasoDado]} asignado y ligado al proyecto.` : "Actividad creada y ligada al proyecto.");
    if (!ok) return;
    setTitulo("");
    setTipoElegido("");
    setSistema("");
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
      titulo={pasoDado ? `Asignar ${NOMBRE_PASO[pasoDado].toLowerCase()}` : "Nueva actividad"}
      onCerrar={onCerrar}
      onEnviar={() => void crear()}
      acciones={
        <>
          <Button variant="tertiary" onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={ocupado} disabled={!lista}>
            {pasoDado ? "Asignar" : "Crear actividad"}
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
      {pideTipo ? (
        <Field label="¿Qué tipo de trabajo es?" required hint={tipo ? `${tipo.ayuda} Se termina con: ${tipo.cierre.charAt(0).toLowerCase()}${tipo.cierre.slice(1)}.` : undefined}>
          <Select value={tipoElegido} onChange={(e) => elegirTipo(e.target.value)}>
            <option value="">Elige el tipo</option>
            {tipos.map((t) => (
              <option key={t.clave} value={t.clave}>
                {t.nombre}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field label="¿Qué hay que hacer?" required>
        <Input
          value={titulo}
          maxLength={200}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Ej. Instalar cámaras del acceso principal"
        />
      </Field>
      <div className={styles.dosCampos}>
        {soloMia ? null : (
          <Field label={pasoDado ? "Responsable" : "¿Quién?"} required>
            <PersonaSelect value={quien} onChange={setResponsable} personas={personas} vacio={null} />
          </Field>
        )}
        <Field label="¿Cuándo?">
          <DateInput value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
      </div>
      {soloMia ? <SolicitarActividad token={token} trabajo={titulo} para={`Es del proyecto ${p.title}.`} /> : null}
      {pideSistema ? <SistemaCampo id="proy-actividad-sistema" value={sistema} onChange={setSistema} sistemas={catalogo?.sistemas} /> : null}
      {paso ? (
        <>
          <fieldset className={styles.ayudantes} hidden={soloMia}>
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

/** «Levantamiento: Videovigilancia Plaza Norte»; sin arranque propio (una instalación), vacío para que se escriba. */
function tituloDeTipo(tipo: { titulo: string | null } | null, proyecto: string): string {
  return tipo?.titulo ? `${tipo.titulo}${proyecto}`.slice(0, 200) : "";
}
