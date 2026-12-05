/**
 * Barra inferior del teléfono (dirección visual v2): Inicio · Actividades · Chat · Asistencia · Módulos.
 * Solo trae las pestañas a las que esta persona tiene acceso (los ids salen del menú que ya se le armó);
 * «Módulos» siempre está y abre el menú completo.
 */
import type { ShellIconName } from "./ShellIcons";

export type PestañaInferior = { clave: string; etiqueta: string; moduloId: string; glifo: ShellIconName };

const CANDIDATAS: ReadonlyArray<{ clave: string; etiqueta: string; ids: readonly string[]; glifo: ShellIconName }> = [
  { clave: "inicio", etiqueta: "Inicio", ids: ["executive", "dashboard"], glifo: "home" },
  { clave: "actividades", etiqueta: "Actividades", ids: ["pizarra", "mis-actividades"], glifo: "task" },
  { clave: "chat", etiqueta: "Chat", ids: ["chat"], glifo: "chat" },
  { clave: "asistencia", etiqueta: "Asistencia", ids: ["asistencias"], glifo: "clock" },
];

export function pestañasInferiores(idsDelMenu: Iterable<string>): PestañaInferior[] {
  const tiene = new Set(idsDelMenu);
  const salida: PestañaInferior[] = [];
  for (const c of CANDIDATAS) {
    const moduloId = c.ids.find((id) => tiene.has(id));
    if (moduloId) salida.push({ clave: c.clave, etiqueta: c.etiqueta, moduloId, glifo: c.glifo });
  }
  return salida;
}
