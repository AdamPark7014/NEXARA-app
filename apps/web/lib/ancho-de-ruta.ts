/**
 * Pantallas que van en la columna centrada de 1200 px de las maquetas aprobadas (24-12-2026): portadas de módulo con cifras,
 * lista y ficha al lado. Las hojas de captura, los editores y las tablas contables largas siguen usando todo el ancho.
 */
const EN_COLUMNA: readonly string[] = [
  "/erp/proyectos",
  "/erp/ventas",
  "/erp/cotizaciones",
  "/erp/proyectos/cotizaciones",
  "/erp/servicios/cotizaciones",
  "/erp/operativo/cotizaciones",
  "/erp/servicios",
  "/erp/operativo",
  "/erp/desempeno",
  "/erp/vehiculos",
  "/erp/almacen",
  "/erp/almacen/herramientas",
  "/erp/reuniones",
  "/erp/documentos",
  "/erp/supervision",
  "/erp/hr/incidencias",
  "/erp/mis-incidencias",
  "/erp/hr/fines",
  "/erp/approvals",
  "/erp/contabilidad",
  "/erp/costos",
  "/erp/costos/por-proyecto",
  "/erp/costos/tarifas",
  "/erp/exports",
  "/erp/control",
];

export function vaEnColumna(pathname: string | null | undefined): boolean {
  const ruta = (pathname ?? "").split(/[?#]/)[0]!.replace(/\/+$/, "");
  // Vehículos entero: la lista del teléfono abre la ficha, y sus pantallas hijas son listas y tarjetas. La captura no.
  if (/^\/erp\/vehiculos\/(\d+|mis-vehiculos|revision)$/.test(ruta)) return true;
  return EN_COLUMNA.includes(ruta);
}
