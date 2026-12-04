"use client";

import { useState } from "react";
import { tintaPersona } from "@/components/pizarra/equipo-estado";
import { resolveAssetUrl } from "@/lib/evidence-display";
import { inicialesDe } from "@/lib/inicio-reglas";
import s from "./inicio.module.css";

const TINTAS = [s.av0, s.av1, s.av2, s.av3] as const;

/**
 * Cara de la persona: su foto o, si no hay (o no carga), sus iniciales sobre una tinta estable por nombre.
 * `estado` pone el punto de 12 px de la maqueta (ámbar, rojo, apagado). Decorativa: el nombre va escrito al lado.
 */
export default function PersonaAvatar({
  nombre,
  avatarUrl,
  size = 36,
  estado,
}: {
  nombre: string;
  avatarUrl?: string | null;
  size?: 24 | 28 | 36 | 40;
  estado?: "warn" | "bad" | "off";
}) {
  const src = avatarUrl ? resolveAssetUrl(avatarUrl) : null;
  const [fallo, setFallo] = useState<string | null>(null);
  const conFoto = Boolean(src) && fallo !== src;
  return (
    <span className={["nx-av", TINTAS[tintaPersona(nombre)] ?? s.av0].join(" ")} data-s={size} data-st={estado} aria-hidden="true">
      {conFoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src as string} alt="" onError={() => setFallo(src)} />
      ) : (
        inicialesDe(nombre)
      )}
    </span>
  );
}
