import type { ReactNode } from "react";

/**
 * Íconos rellenos a color de la maqueta aprobada «Tres vertientes, un menú de cuadros» (12-12-2026): dibujos sólidos de
 * dos o tres colores sobre un cuadro blanco, no trazos. Decorativos (el nombre va escrito al lado). Un módulo sin dibujo
 * aquí devuelve null y quien lo usa cae al mosaico de siempre.
 */
const C = {
  teal: "#2bb3a0",
  tealOsc: "#14806f",
  tealCl: "#bfe9e1",
  verde: "#3fae6b",
  verdeCl: "#bfe6cc",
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
      <rect x="4" y="15" width="6.5" height="13" rx="2" fill={C.amarillo} />
      <rect x="12.75" y="9" width="6.5" height="19" rx="2" fill={C.azul} />
      <rect x="21.5" y="4" width="6.5" height="24" rx="2" fill={C.naranja} />
    </>
  ),
  // Actividades: tablilla con tres renglones palomeados.
  actividades: (
    <>
      <rect x="5" y="5" width="22" height="24" rx="4" fill={C.tealCl} />
      <rect x="11" y="2.5" width="10" height="5.5" rx="2" fill={C.teal} />
      <circle cx="10.5" cy="13" r="2" fill={C.teal} />
      <rect x="14" y="11.9" width="9" height="2.2" rx="1.1" fill={C.tealOsc} />
      <circle cx="10.5" cy="18.5" r="2" fill={C.teal} />
      <rect x="14" y="17.4" width="9" height="2.2" rx="1.1" fill={C.tealOsc} />
      <circle cx="10.5" cy="24" r="2" fill={C.naranja} />
      <rect x="14" y="22.9" width="6" height="2.2" rx="1.1" fill={C.tealOsc} />
    </>
  ),
  // Asistencia: gafete con la palomita de entrada.
  asistencia: (
    <>
      <rect x="5" y="4" width="22" height="25" rx="4" fill={C.azul} />
      <rect x="12.5" y="2" width="7" height="4.5" rx="2" fill={C.tinta} />
      <circle cx="16" cy="12.5" r="4" fill="#fff" />
      <rect x="10" y="18.5" width="12" height="5" rx="2.5" fill="#fff" />
      <circle cx="24" cy="24" r="6" fill={C.verde} />
      <path d="M21.2 24.2l2.1 2 3.5-3.8" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // Desempeño: trofeo.
  desempeno: (
    <>
      <path d="M8.5 7.5H5.5v3a5 5 0 005 5M23.5 7.5h3v3a5 5 0 01-5 5" stroke={C.naranja} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <rect x="8.5" y="4" width="15" height="9" rx="1.5" fill={C.amarillo} />
      <circle cx="16" cy="13" r="7.5" fill={C.amarillo} />
      <rect x="14.5" y="19" width="3" height="5" fill={C.naranja} />
      <rect x="9.5" y="23.5" width="13" height="4.5" rx="2" fill={C.cafe} />
    </>
  ),
  cotizaciones: (
    <>
      <rect x="5" y="3" width="16" height="21" rx="3" fill={C.azulCl} />
      <rect x="10" y="8" width="17" height="21" rx="3" fill={C.azul} />
      <rect x="13.5" y="13" width="10" height="2.2" rx="1.1" fill="#fff" />
      <rect x="13.5" y="17.5" width="10" height="2.2" rx="1.1" fill="#fff" opacity=".8" />
      <rect x="13.5" y="22" width="6" height="2.2" rx="1.1" fill={C.amarillo} />
    </>
  ),
  // Documentos: carpeta con una hoja asomada.
  documentos: (
    <>
      <rect x="3" y="5.5" width="11" height="6" rx="2" fill={C.naranja} />
      <rect x="3" y="8" width="26" height="19" rx="3" fill={C.naranja} />
      <rect x="7" y="10" width="18" height="8" rx="1.5" fill="#fff" />
      <rect x="3" y="13" width="26" height="15" rx="3" fill={C.amarillo} />
    </>
  ),
  // Diseño de cámaras: cámara de vigilancia en su brazo.
  planos: (
    <>
      <rect x="4" y="24" width="12" height="3.5" rx="1.75" fill={C.gris} />
      <rect x="8.5" y="15" width="3" height="10" rx="1.5" fill={C.gris} />
      <rect x="4" y="7" width="20" height="10" rx="3.5" fill={C.azul} />
      <rect x="23" y="8.5" width="5" height="7" rx="2" fill={C.tinta} />
      <circle cx="9" cy="12" r="1.8" fill={C.rojo} />
    </>
  ),
  // Viáticos y gastos: cartera.
  tarjeta: (
    <>
      <rect x="5" y="5" width="20" height="9" rx="2.5" fill={C.tealCl} />
      <rect x="3" y="9" width="26" height="19" rx="4" fill={C.teal} />
      <rect x="19" y="15" width="10" height="7" rx="3" fill={C.tealOsc} />
      <circle cx="23" cy="18.5" r="1.5" fill="#fff" />
    </>
  ),
  // Viáticos: maleta de viaje.
  maleta: (
    <>
      <rect x="11.5" y="3.5" width="9" height="8" rx="3" fill={C.tinta} />
      <rect x="14" y="6" width="4" height="4" rx="1" fill="#fff" />
      <rect x="3" y="9" width="26" height="19" rx="4" fill={C.azul} />
      <rect x="8.5" y="9" width="3" height="19" fill={C.azulCl} />
      <rect x="20.5" y="9" width="3" height="19" fill={C.azulCl} />
      <rect x="3" y="16" width="26" height="2.4" fill={C.tinta} opacity={0.25} />
    </>
  ),
  // Nómina y pagos: billetes.
  pagos: (
    <>
      <rect x="6" y="5" width="23" height="15" rx="3" fill={C.verdeCl} />
      <rect x="3" y="11" width="23" height="15" rx="3" fill={C.verde} />
      <circle cx="14.5" cy="18.5" r="3.6" fill="#fff" />
      <circle cx="7" cy="15" r="1.3" fill="#fff" opacity=".7" />
      <circle cx="22" cy="22" r="1.3" fill="#fff" opacity=".7" />
    </>
  ),
  // Facturar: recibo con orilla de sierra.
  factura: (
    <>
      <path d="M7 3h18v25l-3-2-3 2-3-2-3 2-3-2-3 2z" fill={C.rosa} />
      <rect x="11" y="8.5" width="10" height="2.2" rx="1.1" fill="#fff" />
      <rect x="11" y="13.5" width="10" height="2.2" rx="1.1" fill="#fff" opacity=".8" />
      <rect x="11" y="18.5" width="6" height="2.2" rx="1.1" fill={C.amarillo} />
    </>
  ),
  vehiculo: (
    <>
      <path d="M7 14l3-6h10l3 6z" fill={C.azulCl} />
      <rect x="3" y="13" width="26" height="10" rx="3" fill={C.naranja} />
      <rect x="3" y="16" width="4" height="2.5" rx="1" fill={C.amarillo} />
      <circle cx="9.5" cy="23.5" r="3.4" fill={C.tinta} />
      <circle cx="9.5" cy="23.5" r="1.3" fill={C.gris} />
      <circle cx="22.5" cy="23.5" r="3.4" fill={C.tinta} />
      <circle cx="22.5" cy="23.5" r="1.3" fill={C.gris} />
    </>
  ),
  // Herramientas: llave y desarmador cruzados.
  herramientas: (
    <>
      <g transform="rotate(-45 16 16)">
        <rect x="15" y="4" width="2" height="14" rx="1" fill={C.gris} />
        <rect x="13" y="17" width="6" height="12" rx="3" fill={C.naranja} />
      </g>
      <g transform="rotate(45 16 16)">
        <rect x="14.5" y="10" width="3" height="19" rx="1.5" fill={C.azul} />
        <circle cx="16" cy="8" r="5.5" fill={C.azul} />
        <rect x="14.2" y="1.5" width="3.6" height="6" rx="1" fill="#fff" />
      </g>
    </>
  ),
  reuniones: (
    <>
      <rect x="4" y="6" width="24" height="22" rx="5" fill={C.moradoCl} />
      <rect x="4" y="6" width="24" height="7.5" rx="3.5" fill={C.morado} />
      <rect x="9" y="3" width="2.8" height="6" rx="1.4" fill={C.tinta} />
      <rect x="20.2" y="3" width="2.8" height="6" rx="1.4" fill={C.tinta} />
      <rect x="9" y="17" width="5" height="4.5" rx="1.2" fill="#fff" />
      <rect x="17" y="17" width="5" height="4.5" rx="1.2" fill={C.naranja} />
    </>
  ),
  // Ventas: diana con flecha.
  ventas: (
    <>
      <circle cx="14" cy="18" r="11" fill={C.rojo} />
      <circle cx="14" cy="18" r="7.5" fill="#fff" />
      <circle cx="14" cy="18" r="4" fill={C.rojo} />
      <path d="M14 18L26 6" stroke={C.azul} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M22.5 4.5l4.5 0.5 0.5 4.5" stroke={C.azul} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  // Usuarios: dos personas.
  usuarios: (
    <>
      <circle cx="21.5" cy="9.5" r="4.5" fill={C.azulCl} />
      <rect x="14" y="16" width="15" height="11" rx="5.5" fill={C.azulCl} />
      <circle cx="12" cy="11" r="5" fill={C.tinta} />
      <rect x="3" y="18" width="18" height="10" rx="5" fill={C.teal} />
    </>
  ),
  // Incidencias y sanciones: escudo con su signo de alerta.
  incidencias: (
    <>
      <path d="M16 2.5l11.5 4v8l-2 6-4.5 5-5 3.5-5-3.5-4.5-5-2-6v-8z" fill={C.rojo} />
      <path d="M16 2.5l11.5 4v8l-2 6-4.5 5-5 3.5z" fill={C.naranja} />
      <rect x="14.5" y="9" width="3" height="10" rx="1.5" fill="#fff" />
      <circle cx="16" cy="22.5" r="1.9" fill="#fff" />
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
  // Almacén: caja con sus tres caras.
  almacen: (
    <>
      <path d="M16 3l12 6-12 6-12-6z" fill={C.amarillo} />
      <path d="M4 9l12 6v14L4 23z" fill={C.naranja} />
      <path d="M16 15l12-6v14l-12 6z" fill={C.cafe} />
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
  // Vertientes. Servicios: diadema de soporte.
  servicios: (
    <>
      <path d="M6 18v-3a10 10 0 0120 0v3" stroke={C.morado} strokeWidth="3" fill="none" strokeLinecap="round" />
      <rect x="3.5" y="15" width="6.5" height="10" rx="3" fill={C.morado} />
      <rect x="22" y="15" width="6.5" height="10" rx="3" fill={C.morado} />
      <path d="M25 25v1a3 3 0 01-3 3h-3" stroke={C.teal} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="18" cy="29" r="2" fill={C.teal} />
    </>
  ),
  // Operativo: pin con su ruta.
  operativo: (
    <>
      <circle cx="5.5" cy="26" r="2.2" fill={C.teal} />
      <circle cx="10.5" cy="27" r="1.5" fill={C.teal} />
      <circle cx="15" cy="26" r="1.5" fill={C.teal} />
      <path d="M20 29s-8-8.2-8-14a8 8 0 0116 0c0 5.8-8 14-8 14z" fill={C.naranja} />
      <circle cx="20" cy="15" r="3.2" fill="#fff" />
    </>
  ),
  control: (
    <>
      <rect x="3" y="4" width="26" height="24" rx="4.5" fill={C.tinta} />
      <rect x="8" y="10" width="16" height="2.4" rx="1.2" fill={C.gris} />
      <circle cx="13" cy="11.2" r="3.2" fill={C.teal} />
      <rect x="8" y="19.6" width="16" height="2.4" rx="1.2" fill={C.gris} />
      <circle cx="20" cy="20.8" r="3.2" fill={C.amarillo} />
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
  "gestion-viaticos": "maleta",
  "viatics-admin": "maleta",
  "expenses-admin": "tarjeta",
  "employee-payments": "pagos",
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
  "erp-control": "control",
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
