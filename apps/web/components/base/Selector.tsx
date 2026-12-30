"use client";

import { Children, Fragment, isValidElement, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import campos from "./campos.module.css";
import type { ControlSize } from "./campos";
import { Flotante } from "./Flotante";
import s from "./selector.module.css";

type Opcion = { value: string; label: string; detalle: string; disabled: boolean; grupo: string | null };

const texto = (n: ReactNode): string =>
  Children.toArray(n)
    .map((x) => (typeof x === "string" || typeof x === "number" ? String(x) : isValidElement<{ children?: ReactNode }>(x) ? texto(x.props.children) : ""))
    .join("");

/** Lee `<option>` y `<optgroup>`: el selector se usa igual que un `<select>`. */
function leerOpciones(hijos: ReactNode, grupo: string | null = null): Opcion[] {
  return Children.toArray(hijos).flatMap((h) => {
    if (!isValidElement<{ value?: string | number; label?: string; title?: string; disabled?: boolean; children?: ReactNode }>(h)) return [];
    if (h.type === Fragment) return leerOpciones(h.props.children, grupo);
    if (h.type === "optgroup") return leerOpciones(h.props.children, h.props.label ?? null);
    if (h.type !== "option") return [];
    const label = texto(h.props.children);
    return [{ value: String(h.props.value ?? label), label, detalle: h.props.title ?? "", disabled: Boolean(h.props.disabled), grupo }];
  });
}

const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export type SelectorProps = {
  value: string | number;
  /** Misma forma que en un `<select>`: `e.target.value`. */
  onChange: (e: { target: { value: string } }) => void;
  children: ReactNode;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  controlSize?: ControlSize;
  /** Campo para buscar dentro de la lista. Por omisión, con más de 10 opciones. */
  buscar?: boolean;
  id?: string;
  className?: string;
  style?: CSSProperties;
  title?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean;
};

/**
 * Selector de NEXARA: la lista se pinta con el sistema (claro y oscuro) en vez de con la del navegador. Teclado como en
 * un `<select>`: flechas, Inicio, Fin, Enter, Escape y escribir las primeras letras. Con muchas opciones trae buscador
 * y en el teléfono sube como hoja. El `title` de una opción sale debajo de su nombre y también se busca.
 */
export function Selector({
  value,
  onChange,
  children,
  disabled,
  required,
  invalid,
  controlSize = "md",
  buscar,
  id,
  className,
  style,
  title,
  ...aria
}: SelectorProps) {
  const listaId = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const tecleo = useRef({ t: "", en: 0 });
  const [abierto, setAbierto] = useState(false);
  const [busca, setBusca] = useState("");
  const [activo, setActivo] = useState(-1);
  const opciones = useMemo(() => leerOpciones(children), [children]);
  const conBuscador = buscar ?? opciones.length > 10;
  const actual = opciones.find((o) => o.value === String(value)) ?? null;
  const visibles = useMemo(() => {
    const q = plano(busca.trim());
    return q ? opciones.filter((o) => plano(`${o.label} ${o.detalle} ${o.grupo ?? ""}`).includes(q)) : opciones;
  }, [opciones, busca]);

  const abrir = () => {
    if (disabled) return;
    setBusca("");
    setActivo(opciones.findIndex((o) => o.value === String(value)));
    setAbierto(true);
  };
  const cerrar = (devolverFoco = true) => {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  };
  const elegir = (o: Opcion | undefined) => {
    if (!o || o.disabled) return;
    if (o.value !== String(value)) onChange({ target: { value: o.value } });
    cerrar();
  };

  useEffect(() => {
    if (abierto && conBuscador) buscador.current?.focus();
  }, [abierto, conBuscador]);
  useEffect(() => {
    if (abierto && activo >= 0) lista.current?.querySelector(`[data-i="${activo}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [abierto, activo]);

  const mover = (desde: number, paso: 1 | -1) => {
    for (let i = desde + paso; i >= 0 && i < visibles.length; i += paso) {
      if (!visibles[i]!.disabled) return setActivo(i);
    }
  };

  const alTeclear = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (!abierto) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        abrir();
        return;
      }
    } else if (e.key === "Escape") {
      // Solo cierra la lista: la ventana que la contiene se queda abierta.
      e.preventDefault();
      e.stopPropagation();
      cerrar();
      return;
    } else if (e.key === "Tab") {
      // El foco vuelve al control antes de avanzar: el buscador vive fuera del orden de la página.
      cerrar();
      return;
    } else if (e.key === "Enter" || (e.key === " " && !conBuscador)) {
      e.preventDefault();
      elegir(visibles[activo]);
      return;
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      mover(activo, 1);
      return;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      mover(activo < 0 ? visibles.length : activo, -1);
      return;
    } else if ((e.key === "Home" || e.key === "End") && !conBuscador) {
      e.preventDefault();
      mover(e.key === "Home" ? -1 : visibles.length, e.key === "Home" ? 1 : -1);
      return;
    }
    // Escribir las primeras letras elige (cerrado) o recorre (abierto), como en la lista del navegador.
    if ((!abierto || !conBuscador) && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ahora = Date.now();
      tecleo.current = { t: (ahora - tecleo.current.en < 700 ? tecleo.current.t : "") + plano(e.key), en: ahora };
      const i = opciones.findIndex((o) => !o.disabled && plano(o.label).startsWith(tecleo.current.t));
      if (i < 0) return;
      if (abierto) setActivo(i);
      else if (opciones[i]!.value !== String(value)) onChange({ target: { value: opciones[i]!.value } });
    }
  };

  const esInvalido = aria["aria-invalid"] ?? (invalid ? true : undefined);
  const activoId = abierto && visibles[activo] ? `${listaId}-${activo}` : undefined;
  let grupoAnterior: string | null = null;

  return (
    <span className={[campos.selectWrap, className].filter(Boolean).join(" ")} style={style} data-disabled={disabled ? "true" : undefined}>
      <button
        ref={boton}
        type="button"
        id={id}
        title={title}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={abierto ? listaId : undefined}
        aria-activedescendant={conBuscador ? undefined : activoId}
        {...aria}
        aria-required={aria["aria-required"] ?? (required || undefined)}
        aria-invalid={esInvalido}
        disabled={disabled}
        className={[campos.ctl, campos.select, controlSize === "sm" ? campos.sm : controlSize === "lg" ? campos.lg : "", s.control].filter(Boolean).join(" ")}
        data-vacio={!actual || actual.value === "" ? "true" : undefined}
        onClick={(e) => {
          e.preventDefault();
          if (abierto) cerrar();
          else abrir();
        }}
        onKeyDown={alTeclear}
      >
        {actual?.label || "Elige una opción"}
      </button>
      <svg className={campos.chev} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
        <path d="M4.5 6.5 8 10l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {required ? (
        // Para que el formulario siga avisando «completa este campo» al guardar.
        <input className={s.valida} tabIndex={-1} aria-hidden="true" required value={actual?.value ?? ""} onChange={() => undefined} onFocus={() => boton.current?.focus()} />
      ) : null}
      {abierto ? (
        <Flotante ancla={boton} onCerrar={() => cerrar(false)} completa={conBuscador}>
          {conBuscador ? (
            <div className={s.cabeza}>
              <input
                ref={buscador}
                className={s.buscador}
                value={busca}
                placeholder="Buscar"
                aria-label="Buscar en la lista"
                role="combobox"
                aria-expanded="true"
                aria-controls={listaId}
                aria-activedescendant={activoId}
                autoComplete="off"
                onChange={(e) => {
                  setBusca(e.target.value);
                  setActivo(0);
                }}
                onKeyDown={alTeclear}
              />
              {/* Solo en el teléfono: ahí la hoja tapa todo y no hay dónde tocar fuera. */}
              <button type="button" className={s.cerrar} onClick={() => cerrar()}>
                Cerrar
              </button>
            </div>
          ) : null}
          <ul ref={lista} id={listaId} role="listbox" aria-label={aria["aria-label"] ?? "Opciones"} className={s.lista}>
            {visibles.map((o, i) => {
              const encabezado = o.grupo && o.grupo !== grupoAnterior ? o.grupo : null;
              grupoAnterior = o.grupo;
              return (
                <Fragment key={`${o.value}-${i}`}>
                  {encabezado ? (
                    <li role="presentation" className={s.grupo}>
                      {encabezado}
                    </li>
                  ) : null}
                  <li
                    id={`${listaId}-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={o.value === String(value)}
                    aria-disabled={o.disabled || undefined}
                    data-activa={i === activo ? "true" : undefined}
                    className={s.opcion}
                    // Sin quitarle el foco al control ni al buscador.
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={() => i !== activo && !o.disabled && setActivo(i)}
                    onClick={() => elegir(o)}
                  >
                    <span>
                      {o.label}
                      {o.detalle ? <small className={s.detalle}>{o.detalle}</small> : null}
                    </span>
                    {o.value === String(value) ? (
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M3.5 8.4l3 3 6-6.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </li>
                </Fragment>
              );
            })}
          </ul>
          {visibles.length === 0 ? <p className={s.nada}>Nada coincide con «{busca.trim()}».</p> : null}
        </Flotante>
      ) : null}
    </span>
  );
}
