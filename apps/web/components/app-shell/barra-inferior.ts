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

/**
 * Quien no lleva Chat o Asistencia (ventas, por ejemplo) se quedaba con una barra de dos destinos. Se completa
 * con sus módulos de trabajo, en este orden, hasta tener tres además del Inicio.
 */
const DE_RELLENO: ReadonlyArray<{ clave: string; etiqueta: string; id: string; glifo: ShellIconName }> = [
  { clave: "cotizaciones", etiqueta: "Cotizaciones", id: "erp-cotizaciones", glifo: "quote" },
  { clave: "clientes", etiqueta: "Clientes", id: "erp-clients", glifo: "users" },
  { clave: "proyectos", etiqueta: "Proyectos", id: "erp-proyectos", glifo: "folder" },
  { clave: "reuniones", etiqueta: "Reuniones", id: "reuniones", glifo: "calendar" },
  { clave: "vehiculos", etiqueta: "Vehículos", id: "erp-vehiculos", glifo: "truck" },
];
const MINIMO_SIN_INICIO = 3;

export function pestañasInferiores(idsDelMenu: Iterable<string>): PestañaInferior[] {
  const tiene = new Set(idsDelMenu);
  const salida: PestañaInferior[] = [];
  for (const c of CANDIDATAS) {
    const moduloId = c.ids.find((id) => tiene.has(id));
    if (moduloId) salida.push({ clave: c.clave, etiqueta: c.etiqueta, moduloId, glifo: c.glifo });
  }
  for (const r of DE_RELLENO) {
    if (salida.filter((p) => p.clave !== "inicio").length >= MINIMO_SIN_INICIO) break;
    if (tiene.has(r.id)) salida.push({ clave: r.clave, etiqueta: r.etiqueta, moduloId: r.id, glifo: r.glifo });
  }
  return salida;
}
