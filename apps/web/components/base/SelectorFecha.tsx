"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import campos from "./campos.module.css";
import type { ControlSize } from "./campos";
import { Flotante } from "./Flotante";
import s from "./selector.module.css";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Fechas `AAAA-MM-DD` con aritmética en UTC: el día no se recorre por el huso de quien mira. */
const aIso = (a: number, m: number, d: number) => new Date(Date.UTC(a, m, d)).toISOString().slice(0, 10);
const partes = (iso: string) => ({ a: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });
const esIso = (v: string | null | undefined): v is string => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const { a, m, d } = partes(v);
  return a >= 1900 && m >= 0 && m < 12 && d > 0 && aIso(a, m, d) === v;
};
const sumarDias = (iso: string, n: number) => {
  const { a, m, d } = partes(iso);
  return aIso(a, m, d + n);
};
/** El mismo día en otro mes; el 31 cae en el último día si ese mes no lo tiene. */
const sumarMeses = (iso: string, n: number) => {
  const { a, m, d } = partes(iso);
  const ultimo = new Date(Date.UTC(a, m + n + 1, 0)).getUTCDate();
  return aIso(a, m + n, Math.min(d, ultimo));
};
const hoyMexico = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export const fechaCorta = (iso: string) => {
  const { a, m, d } = partes(iso);
  return `${d} ${MESES[m]!.slice(0, 3)} ${a}`;
};

/** Lo que alguien escribe: «5/3/26», «05-03-2026» o «2026-03-05». Null si no es una fecha. */
export function leerFecha(texto: string): string | null {
  const t = texto.trim();
  if (esIso(t)) return t;
  const x = /^(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{2}|\d{4})$/.exec(t);
  if (!x) return null;
  const a = x[3]!.length === 2 ? `20${x[3]}` : x[3]!;
  const iso = `${a}-${x[2]!.padStart(2, "0")}-${x[1]!.padStart(2, "0")}`;
  return esIso(iso) ? iso : null;
}

export type SelectorFechaProps = {
  /** `AAAA-MM-DD` o vacío. */
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  controlSize?: ControlSize;
  id?: string;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean;
};

/** Fecha con el calendario de NEXARA. Se escribe (día/mes/año) o se elige; en el teléfono sube como hoja. */
export function SelectorFecha({ value, onChange, min, max, disabled, required, invalid, controlSize = "md", className, style, ...resto }: SelectorFechaProps) {
  const caja = useRef<HTMLSpanElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const cuadricula = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [escrito, setEscrito] = useState<string | null>(null);
  const [dia, setDia] = useState(() => (esIso(value) ? value : hoyMexico()));
  const enfocar = useRef(false);

  const permitido = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const poner = (iso: string) => {
    if (iso !== value) onChange({ target: { value: iso } });
  };
  const abrir = () => {
    if (disabled) return;
    const hoy = hoyMexico();
    setDia(esIso(value) ? value : min && hoy < min ? min : max && hoy > max ? max : hoy);
    enfocar.current = true;
    setAbierto(true);
  };
  const cerrar = (devolverFoco = true) => {
    setAbierto(false);
    if (devolverFoco) campo.current?.focus();
  };
  const elegir = (iso: string) => {
    if (!permitido(iso)) return;
    setEscrito(null);
    poner(iso);
    cerrar();
  };
  const terminarDeEscribir = () => {
    if (escrito == null) return;
    const iso = leerFecha(escrito);
    if (!escrito.trim()) poner("");
    else if (iso && permitido(iso)) poner(iso);
    // Lo que no es una fecha, o cae fuera de lo permitido, no cambia nada: vuelve la que estaba.
    setEscrito(null);
  };

  useEffect(() => {
    if (!abierto || !enfocar.current) return;
    enfocar.current = false;
    cuadricula.current?.querySelector<HTMLButtonElement>(`[data-dia="${dia}"]`)?.focus();
  }, [abierto, dia]);

  const { a, m } = partes(dia);
  const irA = (iso: string, foco: boolean) => {
    enfocar.current = foco;
    setDia(iso);
  };
  const alTeclearDia = (e: KeyboardEvent) => {
    const saltos: Record<string, string> = {
      ArrowLeft: sumarDias(dia, -1),
      ArrowRight: sumarDias(dia, 1),
      ArrowUp: sumarDias(dia, -7),
      ArrowDown: sumarDias(dia, 7),
      PageUp: sumarMeses(dia, e.shiftKey ? -12 : -1),
      PageDown: sumarMeses(dia, e.shiftKey ? 12 : 1),
    };
    const destino = saltos[e.key];
    if (!destino) return;
    e.preventDefault();
    irA(destino, true);
  };

  const primero = aIso(a, m, 1);
  const hueco = (new Date(`${primero}T00:00:00Z`).getUTCDay() + 6) % 7;
  const cuantos = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  const hoy = hoyMexico();

  return (
    <span
      ref={caja}
      className={[campos.wrap, controlSize === "sm" ? campos.sm : controlSize === "lg" ? campos.lg : "", className].filter(Boolean).join(" ")}
      style={style}
      data-invalid={invalid || resto["aria-invalid"] === true || resto["aria-invalid"] === "true" ? "true" : undefined}
      data-disabled={disabled ? "true" : undefined}
    >
      <input
        ref={campo}
        {...resto}
        aria-invalid={resto["aria-invalid"] ?? (invalid || undefined)}
        className={campos.bare}
        type="text"
        autoComplete="off"
        placeholder="día/mes/año"
        disabled={disabled}
        required={required}
        value={escrito ?? (esIso(value) ? fechaCorta(value) : "")}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setEscrito(e.target.value)}
        onBlur={terminarDeEscribir}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            abrir();
          } else if (e.key === "Enter" && escrito != null) {
            e.preventDefault();
            terminarDeEscribir();
          } else if (e.key === "Escape" && abierto) {
            e.stopPropagation();
            cerrar();
          }
        }}
      />
      <button
        type="button"
        className={s.abrirCalendario}
        aria-label="Abrir el calendario"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          if (abierto) cerrar();
          else abrir();
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
          <rect x="2" y="3" width="12" height="11" rx="2" />
          <path d="M2 6.5h12M5 1.5V4M11 1.5V4" />
        </svg>
      </button>
      {abierto ? (
        <Flotante ancla={caja} onCerrar={() => cerrar(false)} ancho={300}>
          <div
            role="dialog"
            aria-label="Elegir fecha"
            className={s.calendario}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              cerrar();
            }}
          >
            <div className={s.mes}>
              <button type="button" aria-label="Año anterior" onClick={() => irA(sumarMeses(dia, -12), false)}>«</button>
              <button type="button" aria-label="Mes anterior" onClick={() => irA(sumarMeses(dia, -1), false)}>‹</button>
              <strong aria-live="polite">{`${MESES[m]} ${a}`}</strong>
              <button type="button" aria-label="Mes siguiente" onClick={() => irA(sumarMeses(dia, 1), false)}>›</button>
              <button type="button" aria-label="Año siguiente" onClick={() => irA(sumarMeses(dia, 12), false)}>»</button>
            </div>
            <div ref={cuadricula} className={s.dias} role="group" aria-label={`${MESES[m]} ${a}`} onKeyDown={alTeclearDia}>
              {DIAS.map((d) => (
                <span key={d} className={s.semana} aria-hidden="true">
                  {d === "miércoles" ? "X" : d[0]!.toUpperCase()}
                </span>
              ))}
              {Array.from({ length: cuantos }, (_, i) => {
                const iso = aIso(a, m, i + 1);
                return (
                  <button
                    key={iso}
                    type="button"
                    data-dia={iso}
                    tabIndex={iso === dia ? 0 : -1}
                    disabled={!permitido(iso)}
                    aria-pressed={iso === value}
                    aria-current={iso === hoy ? "date" : undefined}
                    aria-label={`${DIAS[(hueco + i) % 7]} ${i + 1} de ${MESES[m]} de ${a}`}
                    style={i === 0 ? { gridColumnStart: hueco + 1 } : undefined}
                    onClick={() => elegir(iso)}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className={s.pieFecha}>
              {!required && value ? (
                <button
                  type="button"
                  onClick={() => {
                    setEscrito(null);
                    poner("");
                    cerrar();
                  }}
                >
                  Quitar fecha
                </button>
              ) : (
                <span />
              )}
              <button type="button" disabled={!permitido(hoy)} onClick={() => elegir(hoy)}>
                Hoy
              </button>
            </div>
          </div>
        </Flotante>
      ) : null}
    </span>
  );
}
