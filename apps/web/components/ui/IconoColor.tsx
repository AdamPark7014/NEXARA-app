import type { ReactNode } from "react";

/**
 * Íconos rellenos a color de la maqueta aprobada «Tres vertientes, un menú de cuadros» (12-12-2026): dibujos sólidos de
 * dos o tres colores sobre un cuadro blanco, no trazos. Decorativos (el nombre va escrito al lado). Un módulo sin dibujo
 * aquí devuelve null y quien lo usa cae al mosaico de siempre.
 */
const C = {
  teal: "#2bb3a0",
  tealOsc: "#14806f",
  azul: "#3b7dd8",
  azulCl: "#9cc2f0",
  morado: "#7c62c9",
  moradoCl: "#c6b8ee",
  naranja: "#f08a3c",
  amarillo: "#f5b942",
  rosa: "#c9507a",
  rosaCl: "#f1b3c8",
  rojo: "#d9483b",
  cafe: "#a0612f",
  tinta: "#2c3442",
  gris: "#6b7686",
};

const DIBUJOS: Record<string, ReactNode> = {
  // Resumen / Proyectos: barras de tres colores.
  barras: (
    <>
      <rect x="5" y="15" width="6" height="12" rx="2" fill={C.amarillo} />
      <rect x="13" y="9" width="6" height="18" rx="2" fill={C.azul} />
      <rect x="21" y="4" width="6" height="23" rx="2" fill={C.amarillo} opacity=".85" />
      <rect x="21" y="4" width="6" height="10" rx="2" fill={C.naranja} />
    </>
  ),
  actividades: (
    <>
      <rect x="5" y="7" width="22" height="4.5" rx="2.25" fill={C.teal} />
      <rect x="5" y="14" width="15" height="4.5" rx="2.25" fill={C.naranja} />
      <rect x="5" y="21" width="19" height="4.5" rx="2.25" fill={C.teal} opacity=".7" />
    </>
  ),
  asistencia: (
    <>
      <circle cx="15" cy="17" r="11" fill={C.morado} />
      <path d="M15 10v7.5l5 3" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <circle cx="26" cy="6" r="3.5" fill={C.naranja} />
    </>
  ),
  desempeno: (
    <>
      <circle cx="16" cy="16" r="12" fill={C.teal} opacity=".35" />
      <circle cx="16" cy="16" r="7.5" fill={C.teal} />
      <circle cx="16" cy="16" r="3.5" fill={C.morado} />
    </>
  ),
  cotizaciones: (
    <>
      <rect x="6" y="4" width="15" height="19" rx="3" fill={C.azulCl} />
      <rect x="11" y="9" width="15" height="19" rx="3" fill={C.azul} />
      <rect x="14.5" y="15" width="8" height="2.2" rx="1.1" fill="#fff" />
      <rect x="14.5" y="20" width="6" height="2.2" rx="1.1" fill="#fff" />
    </>
  ),
  documentos: (
    <>
      <rect x="6" y="4" width="15" height="19" rx="3" fill={C.naranja} />
      <rect x="11" y="9" width="15" height="19" rx="3" fill={C.azul} />
      <rect x="14.5" y="15" width="8" height="2.2" rx="1.1" fill="#fff" />
      <rect x="14.5" y="20" width="6" height="2.2" rx="1.1" fill="#fff" />
    </>
  ),
  planos: (
    <>
      <rect x="4" y="4" width="24" height="24" rx="5" fill={C.teal} opacity=".45" />
      <rect x="14.5" y="4" width="3" height="24" fill={C.azul} />
      <rect x="4" y="14.5" width="24" height="3" fill={C.azul} />
    </>
  ),
  tarjeta: (
    <>
      <rect x="3" y="7" width="26" height="18" rx="4" fill={C.rosa} />
      <rect x="3" y="11" width="26" height="4" fill={C.teal} />
      <rect x="7" y="19" width="8" height="2.5" rx="1.25" fill="#fff" opacity=".85" />
    </>
  ),
  factura: (
    <>
      <rect x="3" y="7" width="26" height="18" rx="4" fill={C.rojo} opacity=".9" />
      <rect x="3" y="11" width="26" height="4" fill={C.amarillo} />
      <rect x="7" y="19" width="10" height="2.5" rx="1.25" fill="#fff" opacity=".85" />
    </>
  ),
  vehiculo: (
    <>
      <path d="M8 13l2.5-5h11l2.5 5z" fill={C.cafe} />
      <rect x="3" y="13" width="26" height="9" rx="3" fill={C.naranja} />
      <circle cx="9.5" cy="23" r="3.2" fill={C.tinta} />
      <circle cx="22.5" cy="23" r="3.2" fill={C.tinta} />
    </>
  ),
  herramientas: (
    <>
      <rect x="14" y="2" width="4.5" height="28" rx="2.25" transform="rotate(45 16 16)" fill={C.azul} />
      <rect x="14" y="2" width="4.5" height="28" rx="2.25" transform="rotate(-45 16 16)" fill={C.naranja} />
    </>
  ),
  reuniones: (
    <>
      <rect x="4" y="6" width="24" height="21" rx="5" fill={C.moradoCl} />
      <rect x="4" y="6" width="24" height="7" rx="3.5" fill={C.morado} />
      <rect x="9" y="17" width="5" height="4.5" rx="1.2" fill="#fff" />
      <rect x="17" y="17" width="5" height="4.5" rx="1.2" fill="#fff" />
    </>
  ),
  ventas: (
    <>
      <path d="M4 6h24l-9 11v8l-6 3V17z" fill={C.azul} />
      <path d="M4 6h24l-3.6 4.4H7.6z" fill={C.amarillo} />
    </>
  ),
  usuarios: (
    <>
      <circle cx="16" cy="10" r="5.5" fill={C.tinta} />
      <path d="M5 26c0-6 5-9.5 11-9.5S27 20 27 26z" fill={C.teal} />
    </>
  ),
  incidencias: (
    <>
      <path d="M16 4l13 23H3z" fill={C.rojo} strokeLinejoin="round" />
      <rect x="14.6" y="12" width="2.8" height="8" rx="1.4" fill="#fff" />
      <circle cx="16" cy="23.3" r="1.6" fill="#fff" />
      <circle cx="27" cy="6" r="3" fill={C.naranja} />
    </>
  ),
  organigrama: (
    <>
      <rect x="12" y="3" width="8" height="7" rx="2" fill={C.morado} />
      <path d="M16 10v5M7 15h18M7 15v4M25 15v4M16 15v4" stroke={C.morado} strokeWidth="2.2" fill="none" />
      <rect x="3" y="19" width="8" height="7" rx="2" fill={C.moradoCl} />
      <rect x="12" y="19" width="8" height="7" rx="2" fill={C.moradoCl} />
      <rect x="21" y="19" width="8" height="7" rx="2" fill={C.moradoCl} />
    </>
  ),
  ajustes: (
    <>
      <circle cx="16" cy="16" r="10" fill="none" stroke={C.gris} strokeWidth="5" strokeDasharray="4 3.85" />
      <circle cx="16" cy="16" r="7" fill={C.gris} />
      <circle cx="16" cy="16" r="3" fill="#fff" />
    </>
  ),
  almacen: (
    <>
      <path d="M16 3l12 6v14l-12 6-12-6V9z" fill={C.cafe} opacity=".85" />
      <path d="M4 9l12 6 12-6" fill="none" stroke={C.amarillo} strokeWidth="2.4" />
      <path d="M16 15v14" stroke={C.amarillo} strokeWidth="2.4" />
    </>
  ),
  aprobaciones: (
    <>
      <circle cx="16" cy="16" r="12" fill={C.teal} />
      <path d="M10.5 16.5l3.8 3.8 7.5-8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  chat: (
    <>
      <path d="M5 7a4 4 0 014-4h14a4 4 0 014 4v10a4 4 0 01-4 4h-9l-6 5v-5H9a4 4 0 01-4-4z" fill={C.azul} />
      <circle cx="11" cy="12" r="1.8" fill="#fff" />
      <circle cx="16" cy="12" r="1.8" fill="#fff" />
      <circle cx="21" cy="12" r="1.8" fill="#fff" />
    </>
  ),
  // Vertientes.
  servicios: (
    <>
      <rect x="12" y="3" width="8" height="26" rx="2.5" fill={C.morado} />
      <rect x="3" y="12" width="26" height="8" rx="2.5" fill={C.teal} opacity=".9" />
    </>
  ),
  operativo: (
    <>
      <circle cx="8" cy="8" r="3.5" fill={C.azul} />
      <path d="M6 17l7 7L27 7" stroke={C.cafe} strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  comercial: (
    <>
      <path d="M3 5h4l3 14h15l3-10H9" stroke={C.azul} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.5 9H27l-2.4 8H12.2z" fill={C.azulCl} />
      <circle cx="12" cy="25" r="2.6" fill={C.naranja} />
      <circle cx="23" cy="25" r="2.6" fill={C.naranja} />
    </>
  ),
};

/** Qué dibujo lleva cada módulo (ids del registro) o vertiente. */
const DE_MODULO: Record<string, string> = {
  executive: "barras",
  dashboard: "barras",
  proyectos: "barras",
  "erp-proyectos": "barras",
  pizarra: "actividades",
  "mis-actividades": "actividades",
  attendance: "asistencia",
  asistencias: "asistencia",
  "kpis-equipo": "desempeno",
  "erp-cotizaciones": "cotizaciones",
  "erp-documentos": "documentos",
  "erp-videovigilancia": "planos",
  "gestion-viaticos": "tarjeta",
  "viatics-admin": "tarjeta",
  "expenses-admin": "tarjeta",
  "employee-payments": "tarjeta",
  invoicing: "factura",
  "erp-vehiculos": "vehiculo",
  "erp-herramientas": "herramientas",
  "erp-almacen": "almacen",
  reuniones: "reuniones",
  "erp-ventas": "ventas",
  users: "usuarios",
  hr: "usuarios",
  fines: "incidencias",
  "erp-organigrama": "organigrama",
  orgchart: "organigrama",
  settings: "ajustes",
  approvals: "aprobaciones",
  chat: "chat",
  servicios: "servicios",
  "erp-servicios": "servicios",
  operativo: "operativo",
  "erp-operativo": "operativo",
  comercial: "comercial",
};

export function tieneIconoColor(clave: string): boolean {
  return clave in DE_MODULO;
}

export default function IconoColor({ clave, size = 32, className }: { clave: string; size?: number; className?: string }) {
  const dibujo = DIBUJOS[DE_MODULO[clave] ?? ""];
  if (!dibujo) return null;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {dibujo}
    </svg>
  );
}
