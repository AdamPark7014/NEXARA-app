/**
 * Los cuatro atajos de cada cuadro grande del Inicio (fila 1.3, maqueta «Inicio» aprobada el 16-12-2026). Solo a
 * pantallas que existen y que el puesto de la persona abre; cada uno dice de qué cifra toma su número.
 */
export type Atajo = { clave: string; label: string; url: string; cifra?: string };

import type { ClaveVertiente } from "@/lib/inicio-cuadros";

type Modulo = { id: string; url: string };

export function atajosDeVertiente(
  clave: ClaveVertiente,
  modulos: readonly Modulo[],
  opciones: { gestiona?: boolean; veObra?: boolean } = {},
): Atajo[] {
  const url = new Map(modulos.map((m) => [m.id, m.url]));
  const pizarra = url.has("pizarra");
  // Cotizaciones va en las cuatro áreas (Adam, 18-12-2026).
  const cotizaciones: Atajo[] = url.has("erp-cotizaciones") ? [{ clave: "cotizaciones", label: "Cotizaciones", url: url.get("erp-cotizaciones")! }] : [];
  const actividades = (de: "PROYECTO" | "SERVICIO" | "COMERCIAL" | "TAREA"): Atajo[] =>
    pizarra ? [{ clave: "actividades", label: "Actividades", url: `/erp/pizarra?vista=equipo&de=${de}`, cifra: de }] : [];
  if (clave === "proyectos") {
    const salida: Atajo[] = [...actividades("PROYECTO"), ...cotizaciones];
    if (opciones.veObra) salida.push({ clave: "obra", label: "En obra", url: "/erp/proyectos/obra", cifra: "enObra" });
    salida.push({ clave: "clientes", label: "Clientes", url: "/erp/proyectos?vista=clientes" });
    return salida;
  }
  if (clave === "servicios") {
    return [
      ...(opciones.gestiona ? [{ clave: "alta", label: "Alta de cliente", url: "/erp/servicios/nuevo" }] : []),
      { clave: "clientes", label: "Clientes", url: "/erp/servicios", cifra: "clientes" },
      { clave: "tickets", label: "Tickets", url: opciones.gestiona ? "/erp/servicios?vista=abiertos" : "/erp/servicios?vista=mios", cifra: "ticketsAbiertos" },
      // Los archivados solo se los contesta la API a quien gestiona servicios: a un técnico el atajo lo dejaba en un «no puedes».
      ...(opciones.gestiona ? [{ clave: "anteriores", label: "Anteriores", url: "/erp/servicios/archivados", cifra: "anteriores" }] : []),
      ...actividades("SERVICIO"),
      ...cotizaciones,
    ];
  }
  const operativo = url.get("erp-operativo");
  if (clave === "comercial") {
    const salida: Atajo[] = [];
    if (operativo) {
      salida.push(
        { clave: "clientes", label: "Clientes finales", url: `${operativo}?vista=clientes`, cifra: "clientesFinales" },
        { clave: "ventas", label: "Ventas", url: `${operativo}?vista=comercial`, cifra: "comercialAbiertas" },
        { clave: "prospectos", label: "Prospectos", url: `${operativo}?vista=prospectos`, cifra: "prospectos" },
      );
    } else if (url.has("erp-ventas")) salida.push({ clave: "embudo", label: "Embudo de ventas", url: url.get("erp-ventas")! });
    return [...salida, ...cotizaciones];
  }
  // Operativo interno: tareas, traslados y lo administrativo que no es de ningún cliente ni proyecto.
  const salida: Atajo[] = [];
  if (operativo) salida.push({ clave: "tareas", label: "Tareas", url: `${operativo}?vista=tarea`, cifra: "tareasAbiertas" });
  if (operativo) salida.push({ clave: "traslados", label: "Traslados", url: `${operativo}?vista=traslados`, cifra: "TRASLADO" });
  else if (pizarra) salida.push({ clave: "traslados", label: "Traslados", url: "/erp/pizarra?vista=equipo&de=TRASLADO", cifra: "TRASLADO" });
  if (pizarra) salida.push({ clave: "administrativo", label: "Administrativo", url: "/erp/pizarra?vista=equipo&de=TAREA", cifra: "TAREA" });
  return salida;
}
