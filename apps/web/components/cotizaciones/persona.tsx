"use client";

import { useState, type CSSProperties } from "react";
import { resolveAssetUrl } from "@/lib/evidence-display";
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
export function Persona({
  nombre,
  avatarUrl,
  tam = 24,
  className,
}: {
  nombre: string;
  /** Foto de perfil; sin ella (o si no carga) quedan las iniciales con su tinta. */
  avatarUrl?: string | null;
  tam?: 24 | 28 | 32 | 36 | 40;
  className?: string;
}) {
  const [fondo, letra] = TINTAS[hash(nombre) % TINTAS.length]!;
  const src = avatarUrl ? resolveAssetUrl(avatarUrl) : null;
  const [fallo, setFallo] = useState<string | null>(null);
  const conFoto = Boolean(src) && fallo !== src;
  return (
    <span
      className={["nx-av", s.persona, className].filter(Boolean).join(" ")}
      data-s={tam === 32 ? undefined : tam}
      style={{ "--ab": fondo, "--ac": letra, ...(conFoto ? { overflow: "hidden", padding: 0 } : null) } as CSSProperties}
      aria-hidden="true"
    >
      {conFoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src as string}
          alt=""
          onError={() => setFallo(src)}
          style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "inherit", display: "block" }}
        />
      ) : (
        inicialesDe(nombre)
      )}
    </span>
  );
}
