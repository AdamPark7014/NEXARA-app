"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { PersonaDeFicha } from "@/lib/persona-ficha";
import s from "./PersonaTocable.module.css";

export type PersonaQueSeAbre = Pick<PersonaDeFicha, "id" | "nombre" | "avatarUrl" | "puesto">;

/** La llena `FichaPersonaProvider`, en el layout de `/erp`. */
export const FichaCtx = createContext<((p: PersonaQueSeAbre) => void) | null>(null);

/** Abre la ficha. `null` fuera de `/erp` (portal de clientes, web pública): ahí nada se vuelve tocable. */
export function useFichaPersona() {
  return useContext(FichaCtx);
}

/**
 * Vuelve tocable la foto o el nombre de alguien. Sin `id`, fuera de `/erp` o para un cliente, deja lo de adentro igual.
 * No va dentro de un enlace ni de un botón: ahí manda el detalle que abre el renglón. Sí puede ir en una fila de tabla
 * que se abre al tocarla: el toque en la persona no llega a la fila.
 */
export function PersonaTocable({
  id,
  nombre,
  avatarUrl,
  puesto,
  className,
  foto,
  children,
}: {
  id?: number | null;
  nombre: string;
  avatarUrl?: string | null;
  puesto?: string | null;
  className?: string;
  /**
   * Lo de adentro es solo la foto. `con-nombre`: el nombre de al lado también abre la ficha, así que con el teclado y el
   * lector de pantalla basta con ese.
   */
  foto?: "sola" | "con-nombre";
  children: ReactNode;
}) {
  const abrir = useFichaPersona();
  if (!abrir || !id) return <>{children}</>;
  return (
    <button
      type="button"
      className={[s.tocable, foto ? s.foto : "", className].filter(Boolean).join(" ")}
      aria-label={`Ver la ficha de ${nombre}`}
      title={foto ? `Ver la ficha de ${nombre}` : undefined}
      tabIndex={foto === "con-nombre" ? -1 : undefined}
      aria-hidden={foto === "con-nombre" ? true : undefined}
      onClick={(e) => {
        e.stopPropagation();
        abrir({ id, nombre, avatarUrl, puesto });
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </button>
  );
}
