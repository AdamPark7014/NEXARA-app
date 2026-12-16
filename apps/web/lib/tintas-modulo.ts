/**
 * Tinta de cada módulo (dirección visual v2, 04-12-2026).
 *
 * Los valores viven en `app/ui-v2.scss` (`--m-*`); aquí solo se decide QUÉ tinta lleva cada módulo
 * del registro (`MODULES`). Un módulo nuevo sin entrada cae en la pizarra de «Plataforma».
 * Las familias (verde Hoy, azul Clientes y obra, violeta Equipo, tierra Recursos, magenta Dinero,
 * pizarra Plataforma) son las del menú por familias que Adam aprobó el 04-12.
 */
export type TintaModulo =
  | "inicio"
  | "actividades"
  | "chat"
  | "aprobaciones"
  | "clientes"
  | "cotizaciones"
  | "proyectos"
  | "camaras"
  | "asistencia"
  | "desempeno"
  | "reuniones"
  | "organigrama"
  | "almacen"
  | "herramientas"
  | "vehiculos"
  | "compras"
  | "contable"
  | "viaticos"
  | "gastos"
  | "nomina"
  | "control"
  | "usuarios"
  | "config";

const TINTA_POR_MODULO: Readonly<Record<string, TintaModulo>> = {
  // Hoy
  executive: "inicio",
  dashboard: "inicio",
  "mis-actividades": "actividades",
  pizarra: "actividades",
  supervision: "actividades",
  chat: "chat",
  approvals: "aprobaciones",
  bi: "desempeno",
  // Clientes y obra
  "erp-clients": "clientes",
  "erp-servicios": "asistencia",
  "erp-cotizaciones": "cotizaciones",
  "erp-proyectos": "proyectos",
  "erp-operativo": "almacen",
  "erp-ventas": "clientes",
  "erp-documentos": "cotizaciones",
  "erp-videovigilancia": "camaras",
  // Equipo
  asistencias: "asistencia",
  hr: "asistencia",
  fines: "asistencia",
  "kpis-equipo": "desempeno",
  "kpis-hr": "desempeno",
  reuniones: "reuniones",
  calendar: "reuniones",
  "erp-organigrama": "organigrama",
  "my-profile": "organigrama",
  // Recursos
  "erp-almacen": "almacen",
  warehouse: "almacen",
  "erp-herramientas": "herramientas",
  "erp-vehiculos": "vehiculos",
  procurement: "compras",
  // Dinero
  "erp-contabilidad": "contable",
  accounting: "contable",
  invoicing: "contable",
  banking: "contable",
  exports: "contable",
  "erp-costos": "contable",
  "viatics-admin": "viaticos",
  "gestion-viaticos": "viaticos",
  "expenses-admin": "gastos",
  "employee-payments": "nomina",
  // Plataforma
  "erp-control": "control",
  users: "usuarios",
  settings: "config",
  companies: "config",
  audit: "config",
};

/** Clave `data-m` del módulo; lo desconocido, la pizarra de Plataforma. */
export function tintaDeModulo(moduleId: string): TintaModulo {
  return TINTA_POR_MODULO[moduleId] ?? "config";
}
