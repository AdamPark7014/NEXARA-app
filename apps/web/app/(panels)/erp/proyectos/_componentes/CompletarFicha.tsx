"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, DateInput, Field, FieldGrid, Input, LinkButton, RecordSection, Select, Textarea } from "@/components/base";
import { actualizarProyecto, type ActualizarProyecto } from "@/lib/proyectos-api";
import { conVersion, elegirVersion, type ConflictoEdicion } from "@/lib/edicion-simultanea";
import { SERVICE_PROJECT_TYPE_OPTIONS } from "@/lib/service-project-types";
import { sugerirNombreProyecto } from "@/lib/proyecto-nombre";
import AvisoEdicionSimultanea from "./AvisoEdicionSimultanea";
import { PersonaSelect } from "./personas";
import type { SeccionProps } from "./tipos";
import styles from "./secciones.module.css";

const CAMPOS = [
  ["nombre_descriptivo", "Nombre descriptivo", "cf-nombre"], ["cliente_valido", "Cliente válido", "cf-cliente"],
  ["tipo", "Tipo de proyecto", "cf-tipo"], ["responsable", "Responsable", "cf-responsable"],
  ["fecha_inicio", "Inicio planeado", "cf-inicio"], ["fecha_fin", "Fin planeado", "cf-fin"],
] as const;

/** Los tres niveles del estándar de proyecto, con el nombre que se enseña. */
const NIVELES = [["FICHA", "Ficha", "fichaOk"], ["PLAN", "Plan", "planOk"], ["LISTO", "Entrega", "listoOk"]] as const;

/** A qué pestaña manda «Completar» de cada pendiente que no es un dato de la ficha. */
export const pestanaDePendiente = (clave: string) => (clave === "cronograma" || clave === "trabajo_cerrado" ? "cronograma" : clave === "alcance" ? "alcance" : clave === "acta" ? "documentos" : clave === "equipo_con_papel" ? "equipo" : "actividades");
const pestanaDe = pestanaDePendiente;

/** Lo que solo se pide al entregar. Con el plan a medias no se enseña: pedía «cierra el trabajo» antes de arrancar. */
const DE_ENTREGA = new Set(["trabajo_cerrado", "acta"]);
export const pendientesDeAhora = (c: { planOk: boolean; faltantes: { clave: string; etiqueta: string; ayuda: string }[] }) =>
  c.planOk ? c.faltantes : c.faltantes.filter((f) => !DE_ENTREGA.has(f.clave));

const valoresDe = (p: SeccionProps["proyecto"]) => ({ title: p.title, projectType: p.projectType || "OTRO", description: p.description || "", responsableId: String(p.responsableId || ""), startDate: p.startDate?.slice(0, 10) || "", endDate: p.endDate?.slice(0, 10) || "" });

export default function CompletarFicha({ proyecto: p, token, personas, ocupado, mutar, recargar, irA }: SeccionProps) {
  const c = p.resumen.completitud;
  const [f, setF] = useState(() => valoresDe(p));
  // Los valores del proyecto con que se llenó el formulario la última vez.
  const base = useRef(valoresDe(p));
  // Solo cuando cambia alguno de los seis campos que se ven aquí (no con cada `updatedAt` nuevo), y SOLO si la persona
  // no ha escrito nada: si el proyecto se refresca mientras llena la ficha, lo escrito no se pisa en silencio (antes sí;
  // con la carga de la CI eso tumbaba la prueba de edición simultánea). «Ver lo nuevo» sí lo reemplaza, a propósito.
  useEffect(() => {
    const nuevo = valoresDe(p);
    setF((actual) => {
      const limpio = (Object.keys(actual) as Array<keyof typeof actual>).every((k) => actual[k] === base.current[k]);
      base.current = nuevo;
      return limpio ? nuevo : actual;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.title, p.projectType, p.description, p.responsableId, p.startDate, p.endDate]);
  // Otra persona guardó el proyecto mientras se llenaba la ficha: lo escrito se queda y se avisa (edición simultánea).
  const [conflicto, setConflicto] = useState<ConflictoEdicion | null>(null);
  const marco = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("completar") !== "1") return;
    const primero = CAMPOS.find(([clave]) => c?.faltantes.some((f) => f.clave === clave));
    if (primero) marco.current?.querySelector<HTMLElement>(`#${primero[2]}`)?.focus();
  }, [c]);
  if (!c) return null;
  const pendientes = new Set(c.faltantes.map((f) => f.clave));
  const n = CAMPOS.filter(([clave]) => pendientes.has(clave)).length;
  const sugerencia = sugerirNombreProyecto(f.projectType, p.client?.name || "");
  const cambiar = (clave: keyof typeof f, valor: string) => setF((antes) => ({ ...antes, [clave]: valor }));
  /** `versionForzada` es solo de «Guardar de todos modos»: la versión nueva en lugar de la que se cargó. */
  const enviar = (versionForzada?: string | null) => {
    const datos: ActualizarProyecto = {};
    if (f.title !== p.title) datos.title = f.title;
    if (f.projectType !== p.projectType) datos.projectType = f.projectType;
    if (f.description !== (p.description || "")) datos.description = f.description;
    if (Number(f.responsableId) !== (p.responsableId || 0)) datos.responsableId = Number(f.responsableId) || null;
    if (f.startDate !== (p.startDate?.slice(0, 10) || "")) datos.startDate = f.startDate || null;
    if (f.endDate !== (p.endDate?.slice(0, 10) || "")) datos.endDate = f.endDate || null;
    setConflicto(null);
    return mutar((version) => actualizarProyecto(token, p.id, conVersion(datos, elegirVersion(p.updatedAt, version))), "Ficha guardada.", { versionForzada, alConflicto: setConflicto });
  };
  /** «Ver lo nuevo», ya confirmado: se lee el proyecto otra vez y se suelta lo escrito. Si no se pudo leer, se queda todo. */
  const verLoNuevo = async () => {
    const nuevo = await recargar?.();
    if (!nuevo) return;
    base.current = valoresDe(nuevo);
    setF(valoresDe(nuevo));
    setConflicto(null);
  };
  // Lo que falta fuera de la ficha (plan o entrega): una sola tarjeta discreta, no un aviso amarillo por renglón.
  const extras = pendientesDeAhora(c).filter((f) => !CAMPOS.some(([clave]) => clave === f.clave));
  if (c.listoOk && c.fichaOk && c.planOk) return null;
  const titulo = !c.fichaOk ? "Primero completa la ficha" : !c.planOk ? "Al plan le falta" : "Para entregar falta";
  // Con la ficha o el plan a medias, la lista es lo que toca: va siempre a la vista. Plegarla solo tiene caso al cierre.
  const plegable = c.fichaOk && c.planOk;
  const Marco = plegable ? "details" : "section";
  const Cabeza = plegable ? "summary" : "div";
  return <div ref={marco} className={styles.pila}>
    {/* Con ficha y plan completos solo falta lo del cierre: a media obra eso va plegado, en un renglón. */}
    <Marco className={styles.porCompletar} aria-label={plegable ? undefined : titulo}>
      <Cabeza className={styles.porCompletarCabeza}>
        <span className={styles.porCompletarTitulo}>{titulo}{extras.length ? <span className={styles.porCompletarCuenta}>{extras.length === 1 ? "1 cosa" : `${extras.length} cosas`}</span> : null}</span>
        <ol aria-label="Completitud del proyecto" className={styles.niveles}>
          {NIVELES.map(([clave, nombre, campo]) => <li key={clave} data-ok={c[campo] ? "true" : undefined} aria-current={c.nivel === clave ? "step" : undefined}>{nombre}</li>)}
        </ol>
      </Cabeza>
      {extras.length ? <ul className={styles.porCompletarLista}>
        {extras.map((f) => <li key={f.clave}>
          <span className={styles.porCompletarTexto}><strong>{f.etiqueta}</strong><span>{f.ayuda}</span></span>
          <LinkButton onClick={() => irA?.(pestanaDe(f.clave))}>Completar</LinkButton>
        </li>)}
      </ul> : null}
    </Marco>
    {!c.fichaOk ? <RecordSection title={`Para que este proyecto cuente le faltan ${n} datos`} subtitle={CAMPOS.filter(([clave]) => pendientes.has(clave)).map(([, etiqueta]) => etiqueta).join(", ")}>
      <form className={styles.pila} onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
        <Field label="Nombre descriptivo" hint="Di qué se hace y dónde."><Input id="cf-nombre" value={f.title} onChange={(e) => cambiar("title", e.target.value)} /></Field>
        {sugerencia ? <Button variant="tertiary" onClick={() => cambiar("title", sugerencia)}>Usar sugerencia: {sugerencia}</Button> : null}
        {pendientes.has("cliente_valido") ? <Alert tone="warning"><span id="cf-cliente" tabIndex={-1}>El cliente no es válido. Corrígelo en el padrón de clientes antes de continuar.</span></Alert> : null}
        <FieldGrid>
          <Field label="Tipo"><Select id="cf-tipo" value={f.projectType} onChange={(e) => cambiar("projectType", e.target.value)}>{SERVICE_PROJECT_TYPE_OPTIONS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field>
          <Field label="Responsable"><PersonaSelect id="cf-responsable" personas={personas} value={f.responsableId} onChange={(v) => cambiar("responsableId", v)} vacio="Sin asignar" /></Field>
          <Field label="Inicio planeado"><DateInput id="cf-inicio" value={f.startDate} onChange={(e) => cambiar("startDate", e.target.value)} /></Field>
          <Field label="Fin planeado"><DateInput id="cf-fin" min={f.startDate || undefined} value={f.endDate} onChange={(e) => cambiar("endDate", e.target.value)} /></Field>
        </FieldGrid>
        <Field label="Descripción del tipo de proyecto"><Textarea value={f.description} onChange={(e) => cambiar("description", e.target.value)} /></Field>
        {conflicto ? <AvisoEdicionSimultanea conflicto={conflicto} ocupado={ocupado} alVerLoNuevo={verLoNuevo} alGuardarDeTodosModos={(versionNueva) => enviar(versionNueva)} /> : null}
        <Button type="submit" loading={ocupado}>Guardar ficha</Button>
      </form>
    </RecordSection> : null}
  </div>;
}
