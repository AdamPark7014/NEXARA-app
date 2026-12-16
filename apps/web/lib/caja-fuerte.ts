/**
 * Caja fuerte de los clientes de servicio (16-12-2026): tipos y el «adaptador» que usa la misma pantalla en el ERP
 * (Nexara) y en el portal (cliente o sucursal). Quién ve y abre qué lo decide la API (`servicios/boveda-reglas.ts`).
 */
export type QuienTipo = "NEXARA" | "CLIENTE" | "SUCURSAL" | "SISTEMA";

export type SecretoPublico = {
  id: number;
  tipo: "PORTAL" | "EQUIPO";
  etiqueta: string;
  usuario: string | null;
  nota: string | null;
  cambiadoPor: QuienTipo;
  cambiadoPorNombre: string | null;
  cambiadoEn: string;
};

export type AccesoCaja = { correo: string | null; activo: boolean; encendido: boolean; ultimoAcceso: string | null };

export type VistaCaja = {
  tipo?: "cliente" | "sucursal";
  puedeAbrir?: boolean;
  llaveLista?: boolean;
  configurada?: boolean;
  cliente: {
    id: number;
    nombre: string;
    prefijo: string;
    acceso: AccesoCaja;
    cajaConfigurada: boolean;
    secretos: SecretoPublico[];
  };
  sucursales: Array<{
    id: number;
    clave: string | null;
    nombre: string;
    ciudad: string | null;
    activa: boolean;
    acceso: AccesoCaja;
    secretos: SecretoPublico[];
  }>;
};

export type EventoCaja = {
  id: number;
  accion: string;
  quien: { tipo: QuienTipo; nombre: string };
  sucursalId: number | null;
  detalle: string | null;
  cuando: string;
};

export type Ficha = { ficha: string; venceEn: number };

export type FilaAlta = {
  nombre: string;
  clave: string;
  ciudad: string;
  estado: string;
  direccion: string;
  contactoNombre: string;
  contactoTelefono: string;
  correo: string;
  equipos: Array<{ etiqueta: string; usuario: string; contrasena: string }>;
  avisos?: string[];
};

/** Lo que cada lado sabe hacer. Lo que falta, la pantalla no lo ofrece. */
export type CajaApi = {
  modo: "nexara" | "cliente" | "sucursal";
  vista: () => Promise<VistaCaja>;
  bitacora: () => Promise<EventoCaja[]>;
  // Abrir: Nexara en dos pasos (contraseña → código al correo); el portal en uno.
  pedirCodigo?: (contrasena: string) => Promise<{ enviadoA: string; desarrollo?: boolean }>;
  confirmarCodigo?: (codigo: string) => Promise<Ficha>;
  abrirPortal?: (contrasena: string) => Promise<Ficha>;
  configurar?: (b: { contrasenaPortal: string; actual?: string; nueva: string; correo: string }) => Promise<unknown>;
  recuperar?: () => Promise<{ enviadoA: string }>;
  restablecer?: (b: { token: string; nueva: string }) => Promise<unknown>;
  ver: (id: number, ficha: string) => Promise<{ id: number; etiqueta: string; usuario: string | null; contrasena: string }>;
  acceso: (b: { sucursalId: number | null; correo?: string; contrasena?: string }, ficha: string) => Promise<{ correo: string; contrasena?: string }>;
  activar: (b: { sucursalId: number | null; activo: boolean }, ficha: string) => Promise<unknown>;
  equipo: (b: { sucursalId: number | null; etiqueta: string; usuario?: string; contrasena?: string; generar?: boolean }, ficha: string) => Promise<unknown>;
  cambiarEquipo: (id: number, b: { generar?: boolean; contrasena?: string }, ficha: string) => Promise<{ contrasena?: string }>;
  borrarEquipo: (id: number, ficha: string) => Promise<unknown>;
  altaPrevia?: (texto: string) => Promise<{ filas: FilaAlta[] }>;
  alta?: (filas: FilaAlta[], ficha: string) => Promise<{ creadas: number; conAcceso: number; equipos: number; omitidas: string[] }>;
};

export const ACCION_CAJA: Record<string, string> = {
  VER: "vio",
  ABRIR: "abrió la caja",
  CAMBIAR: "cambió",
  CREAR: "guardó",
  BORRAR: "borró",
  ACTIVAR: "activó",
  DESACTIVAR: "desactivó",
  CONFIGURAR: "configuró",
  RESTABLECER: "pidió restablecer",
  ALTA_MASIVA: "dio de alta con IA",
};

/** «4:12» para el contador de la caja abierta. */
export function reloj(ms: number): string {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Iniciales para el sello del cliente: «Grupo Tusa» → «GT». */
export function iniciales(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? p[0]?.[1] ?? "")).toUpperCase();
}
