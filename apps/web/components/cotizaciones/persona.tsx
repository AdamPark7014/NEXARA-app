"use client";

import type { CSSProperties } from "react";
import s from "./cotizaciones.module.css";

/** Tintas apagadas de la maqueta (fondo, letra): una por persona, estable. */
const TINTAS: ReadonlyArray<readonly [string, string]> = [
  ["#e3ecf9", "#2c5aa0"],
  ["#efe7f8", "#6a3fa0"],
  ["#e1f3ee", "#0f6b59"],
  ["#fbeadd", "#9a4f1e"],
  ["#f9e4ec", "#a13d62"],
  ["#e6edf2", "#3f5266"],
  ["#fdf0d5", "#8a5a06"],
  ["#e3f1f6", "#1f6f8a"],
];

function hash(texto: string): number {
  let h = 0;
  for (let i = 0; i < texto.length; i += 1) h = (h * 31 + texto.charCodeAt(i)) >>> 0;
  return h;
}

/** «Mariana López» → «ML»; una sola palabra → su inicial. */
export function inicialesDe(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "?";
  return ((partes[0]![0] ?? "") + (partes[1]?.[0] ?? "")).toUpperCase();
}

/** Avatar de iniciales de la dirección v2 (`.nx-av`), con la tinta fija de cada nombre. */
export function Persona({ nombre, tam = 24, className }: { nombre: string; tam?: 24 | 28 | 32 | 36 | 40; className?: string }) {
  const [fondo, letra] = TINTAS[hash(nombre) % TINTAS.length]!;
  return (
    <span
      className={["nx-av", s.persona, className].filter(Boolean).join(" ")}
      data-s={tam === 32 ? undefined : tam}
      style={{ "--ab": fondo, "--ac": letra } as CSSProperties}
      aria-hidden="true"
    >
      {inicialesDe(nombre)}
    </span>
  );
}
