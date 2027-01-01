import { MODULES } from "@/lib/access-matrix";
import { VERTIENTES, type ClaveVertiente } from "@/lib/inicio-cuadros";
import { moduloDeRuta } from "@/lib/modulo-de-ruta";
import { grupoCore } from "@/components/app-shell/sidebar-presentation";

/**
 * El renglón chico sobre el título de cada pantalla («Comercial · Prospectos», «Recursos · Vehículos»), de las maquetas
 * aprobadas el 24-12-2026. Sale de la ruta, no de cada página: antes cada una escribía el suyo («ERP · Finanzas»,
 * «Core · Vehículos») y ninguno coincidía.
 */
const AREA_DE_MODULO: Readonly<Record<string, ClaveVertiente>> = {
  "erp-proyectos": "proyectos",
  "erp-cotizaciones": "proyectos",
  "erp-servicios": "servicios",
  "erp-ventas": "comercial",
};

/** Nombre corto donde el del registro sobra o repite. */
const NOMBRE: Readonly<Record<string, string>> = {
  asistencias: "Asistencia",
  "erp-videovigilancia": "Diseño de cámaras",
  "employee-payments": "Nómina y pagos",
  invoicing: "Facturar",
  fines: "Incidencias",
  hr: "Recursos Humanos",
};

/** Módulos fuera del menú: su familia no sale del mapa del menú, que los mandaría a «Ajustes». */
const FAMILIA_FUERA_DEL_MENU: Readonly<Record<string, string>> = {
  "erp-contabilidad": "Dinero",
  "erp-costos": "Dinero",
  accounting: "Dinero",
  banking: "Dinero",
  procurement: "Recursos",
  warehouse: "Recursos",
  approvals: "Trabajo",
  supervision: "Trabajo",
  calendar: "Trabajo",
  "my-profile": "Personas",
  "kpis-hr": "Personas",
  exports: "Reportes",
};

const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function rotuloDeRuta(pathname: string | null | undefined): string | null {
  const id = moduloDeRuta(pathname);
  if (!id) return null;
  const nombre = NOMBRE[id] ?? MODULES[id]?.label ?? "";
  if (!nombre) return null;
  const area = AREA_DE_MODULO[id];
  const familia = area ? VERTIENTES.find((v) => v.clave === area)!.nombre : (FAMILIA_FUERA_DEL_MENU[id] ?? grupoCore(id));
  return plano(familia) === plano(nombre) ? nombre : `${familia} · ${nombre}`;
}
