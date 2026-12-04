import type { CSSProperties } from "react";
import { ShellIcon, moduleIconName, type ShellIconName } from "@/components/app-shell/ShellIcons";
import { tintaDeModulo, type TintaModulo } from "@/lib/tintas-modulo";

type Props = {
  /** Id del módulo del registro (`MODULES`): decide el glifo y la tinta. */
  moduleId?: string;
  /** O la tinta y el glifo a mano, para cosas que no son un módulo (una fila de «Esperan tu aprobación»). */
  tinta?: TintaModulo;
  glifo?: ShellIconName;
  size?: 22 | 24 | 28 | 32 | 40 | 44;
  className?: string;
  style?: CSSProperties;
};

/**
 * Mosaico de módulo de la dirección v2: glifo blanco sobre la tinta del módulo (misma luminosidad en
 * todas). Decorativo: el nombre del módulo siempre va escrito al lado, así que no lleva texto accesible.
 */
export default function ModuloTile({ moduleId, tinta, glifo, size = 32, className, style }: Props) {
  const clave = tinta ?? tintaDeModulo(moduleId ?? "");
  const nombre = glifo ?? moduleIconName(moduleId ?? "");
  return (
    <span className={["nx-tile", className].filter(Boolean).join(" ")} data-m={clave} data-sz={size === 32 ? undefined : size} style={style} aria-hidden="true">
      <ShellIcon name={nombre} size={Math.round(size * 0.55)} />
    </span>
  );
}
