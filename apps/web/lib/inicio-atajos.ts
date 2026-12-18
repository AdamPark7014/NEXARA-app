/**
 * Los cuatro atajos de cada cuadro grande del Inicio (fila 1.3, maqueta «Inicio» aprobada el 16-12-2026). Solo a
 * pantallas que existen y que el puesto de la persona abre; cada uno dice de qué cifra toma su número.
 */
export type Atajo = { clave: string; label: string; url: string; cifra?: string };

type Modulo = { id: string; url: string };

export function atajosDeVertiente(
  clave: "proyectos" | "servicios" | "operativo",
  modulos: readonly Modulo[],
  opciones: { gestiona?: boolean; veObra?: boolean } = {},
): Atajo[] {
  const url = new Map(modulos.map((m) => [m.id, m.url]));
  if (clave === "proyectos") {
    const salida: Atajo[] = [];
    if (url.has("erp-ventas")) salida.push({ clave: "ventas", label: "Ventas", url: url.get("erp-ventas")! });
    if (url.has("erp-cotizaciones")) salida.push({ clave: "cotizaciones", label: "Cotizaciones", url: url.get("erp-cotizaciones")! });
    if (opciones.veObra) salida.push({ clave: "obra", label: "En obra", url: "/erp/proyectos/obra", cifra: "enObra" });
    salida.push({ clave: "clientes", label: "Clientes", url: "/erp/proyectos?vista=clientes" });
    return salida;
  }
  if (clave === "servicios") {
    return [
      ...(opciones.gestiona ? [{ clave: "alta", label: "Alta de cliente", url: "/erp/servicios/nuevo" }] : []),
      { clave: "tickets", label: "Tickets", url: opciones.gestiona ? "/erp/servicios?vista=abiertos" : "/erp/servicios?vista=mios", cifra: "ticketsAbiertos" },
      { clave: "anteriores", label: "Anteriores", url: "/erp/servicios/archivados", cifra: "anteriores" },
    ];
  }
  if (!url.has("pizarra")) return [];
  const tipos = [
    ["PROYECTO", "De proyectos"],
    ["SERVICIO", "De servicios"],
    ["TRASLADO", "Traslados"],
    ["TAREA", "Tareas"],
  ] as const;
  return tipos.map(([tipo, label]) => ({ clave: tipo, label, url: `/erp/pizarra?vista=equipo&de=${tipo}`, cifra: tipo }));
}
