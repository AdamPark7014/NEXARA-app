/**
 * Sala del cliente en el Chat (16-12-2026): un canal privado por cliente de servicio (`servicio-<id>`) con carriles.
 * Cada carril tiene su color, el mismo de la maqueta que aprobó Adam: cliente cian, sucursales ámbar, campo teal,
 * administración magenta. La API decide quién ve qué; aquí solo se elige en qué carril se lee y se escribe.
 */
export type Carril = { id: number; tipo: string; clave: string; nombre: string; externa: boolean; miembros: number };

export type GrupoCarril = "cliente" | "sucursal" | "campo" | "administracion" | "otro";

export const COLOR_CARRIL: Record<GrupoCarril, string> = {
  cliente: "#6ec6d9",
  sucursal: "#fbc223",
  campo: "#2fbf9f",
  administracion: "#c56ab6",
  otro: "#8a94a6",
};

export function esSalaDeCliente(slug: string | null | undefined): boolean {
  return typeof slug === "string" && /^servicio-\d+$/.test(slug);
}

/** Sala de un proyecto (`proyecto-<id>`, API `salas/`): carriles Cliente, Campo y Administración. */
export function esSalaDeProyecto(slug: string | null | undefined): boolean {
  return typeof slug === "string" && /^proyecto-\d+$/.test(slug);
}

/** Cualquier canal con carriles: aquí se pinta la barra y el guardia revisa lo que ve el cliente. */
export const esSalaConCarriles = (slug: string | null | undefined) => esSalaDeCliente(slug) || esSalaDeProyecto(slug);

export function grupoDeCarril(clave: string): GrupoCarril {
  if (clave === "cliente") return "cliente";
  if (clave.startsWith("sucursal:")) return "sucursal";
  if (clave === "campo") return "campo";
  if (clave === "administracion") return "administracion";
  return "otro";
}

export const colorDeCarril = (clave: string) => COLOR_CARRIL[grupoDeCarril(clave)];

/** El carril donde se escribe al abrir la sala: el primero que ve el cliente, o el primero que haya. */
export function carrilInicial(carriles: Carril[]): number | null {
  return (carriles.find((c) => c.clave === "cliente") ?? carriles[0])?.id ?? null;
}

/** Mensajes del carril elegido; con «Todo» (null), todos los que la persona ve. */
export function mensajesDelCarril<T extends { audienciaId?: number | null }>(lista: T[], carril: number | null): T[] {
  if (carril == null) return lista;
  return lista.filter((m) => m.audienciaId === carril);
}

export type MotivoGuardia = { clave: string; texto: string; fragmento: string };
