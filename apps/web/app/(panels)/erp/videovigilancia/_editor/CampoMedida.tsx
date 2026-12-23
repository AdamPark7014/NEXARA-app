"use client";

/**
 * Campos para escribir una medida exacta. Se puede borrar y volver a escribir sin que el valor brinque: el
 * dibujo solo cambia cuando lo escrito ya es una medida que sirve.
 */
import { useRef, useState, type ReactNode } from "react";
import { Field, Input } from "@/components/base";
import type { Plano } from "@/lib/cctv/plano";
import styles from "./editor.module.css";

/** «3.5», «3,5» o «3.» → 3.5; vacío o cero → null. */
export function leerMedida(texto: string): number | null {
  const n = Number(texto.trim().replace(",", "."));
  return texto.trim() && Number.isFinite(n) && n > 0 ? n : null;
}

const mostrar = (n: number, decimales = 2) => (Number.isFinite(n) ? String(Math.round(n * 10 ** decimales) / 10 ** decimales) : "");

/**
 * Medida de algo ya dibujado. Cada tecla se calcula desde el plano que había al empezar a escribir: pasar por
 * «1» camino a «12» no deja huella en lo que está unido a ese muro.
 */
export function CampoMedida({
  etiqueta,
  valor,
  unidad = "m",
  decimales = 2,
  permiteCero = false,
  plano,
  calcular,
  onAplicar,
  fusion,
  pista,
}: {
  etiqueta: string;
  valor: number;
  unidad?: string;
  decimales?: number;
  permiteCero?: boolean;
  plano: Plano;
  calcular: (base: Plano, n: number) => { plano: Plano; error?: string };
  onAplicar: (plano: Plano, opciones: { fusion: string }) => void;
  fusion: string;
  pista?: ReactNode;
}) {
  const [texto, setTexto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = useRef<{ plano: Plano; vez: number } | null>(null);
  const vez = useRef(0);
  return (
    <Field label={etiqueta} hint={error ? undefined : pista} error={error ?? undefined}>
      <Input
        inputMode="decimal"
        autoComplete="off"
        value={texto ?? mostrar(valor, decimales)}
        onFocus={(e) => {
          base.current = { plano, vez: ++vez.current };
          setTexto(mostrar(valor, decimales));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          setTexto(e.target.value);
          const n = permiteCero && /^\s*0*[.,]?0*\s*$/.test(e.target.value) ? 0 : leerMedida(e.target.value);
          const b = base.current;
          if (n == null || !b) return setError(null);
          const r = calcular(b.plano, n);
          setError(r.error ?? null);
          if (!r.error) onAplicar(r.plano, { fusion: `${fusion}-${b.vez}` });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
        onBlur={() => {
          base.current = null;
          setTexto(null);
          setError(null);
        }}
        end={<span className={styles.unidad}>{unidad}</span>}
        controlSize="sm"
      />
    </Field>
  );
}

/** Medida de lo que se va a poner: chica, para la barra de la herramienta. */
export function MedidaNueva({
  etiqueta,
  valor,
  onCambio,
  onEnter,
  vacia,
  campoRef,
}: {
  etiqueta: string;
  valor: number | null;
  onCambio: (n: number | null) => void;
  onEnter?: () => void;
  /** Lo que se lee cuando no hay nada escrito. Con él, se vale dejarla en blanco. */
  vacia?: string;
  campoRef?: React.Ref<HTMLInputElement>;
}) {
  const [texto, setTexto] = useState<string | null>(null);
  return (
    <label className={styles.medidaNueva}>
      {etiqueta}
      <span>
        <input
          ref={campoRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={vacia}
          aria-label={`${etiqueta} en metros`}
          value={texto ?? (valor == null ? "" : mostrar(valor))}
          onFocus={(e) => {
            setTexto(valor == null ? "" : mostrar(valor));
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setTexto(e.target.value);
            const n = leerMedida(e.target.value);
            if (n != null || vacia != null) onCambio(n);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
              onEnter?.();
            }
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          onBlur={() => setTexto(null)}
        />
        m
      </span>
    </label>
  );
}
