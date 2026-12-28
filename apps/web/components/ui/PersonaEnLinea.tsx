"use client";

import type { CSSProperties, ReactNode } from "react";
import { PersonaTocable } from "@/components/persona/PersonaTocable";
import { Avatar } from "@/components/base/estados";

/**
 * Foto chica (o iniciales) + nombre, en la misma línea del texto que la rodea.
 *
 * Para los lugares donde una persona aparece dentro de una frase o de una línea de datos («Noemí Ledesma ·
 * Combustible · AN-0002», «Capturó Mariana», «Responde: Rubén»), donde `PersonCell` (avatar + nombre en bloque)
 * descuadraría la fila. Sin foto salen las iniciales, igual que en el resto del ERP.
 */
export default function PersonaEnLinea({
  nombre,
  avatarUrl,
  size = 18,
  children,
  fuerte = false,
  style,
  personaId,
}: {
  /** Con él, tocar a la persona abre su ficha. No se pasa si ya va dentro de un enlace o botón. */
  personaId?: number | null;
  nombre: string;
  avatarUrl?: string | null;
  size?: number;
  /** Lo que se escribe junto a la foto; por omisión, el nombre. */
  children?: ReactNode;
  fuerte?: boolean;
  style?: CSSProperties;
}) {
  return (
    <PersonaTocable id={personaId} nombre={nombre} avatarUrl={avatarUrl}>
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        verticalAlign: "middle",
        maxWidth: "100%",
        minWidth: 0,
        ...style,
      }}
    >
      <Avatar name={nombre} avatarUrl={avatarUrl} size={size} />
      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", fontWeight: fuerte ? 600 : undefined }}>
        {children ?? nombre}
      </span>
    </span>
    </PersonaTocable>
  );
}
