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

/** La sala abre en «Todo» (null). Con un solo carril no hay nada que elegir y abre en él. */
export function carrilInicial(carriles: Carril[]): number | null {
  return carriles.length === 1 ? carriles[0].id : null;
}

/**
 * A quién le llega un mensaje nuevo: la pestaña abierta o, en «Todo», lo que la persona eligió. Null = falta elegir y no
 * sale nada (30-12-2026: antes caía en el del cliente y se le podía mandar algo interno sin querer).
 */
export function carrilDeDestino(carriles: Carril[], pestana: number | null, elegido: number | null): Carril | null {
  return carriles.find((c) => c.id === (pestana ?? elegido ?? carrilInicial(carriles))) ?? null;
}

/** Lo elegido en «Todo» después de enviar: al equipo se queda; al cliente se elige en cada mensaje. */
export const elegidoTrasEnviar = (destino: Carril | null) => (destino && !destino.externa ? destino.id : null);

/** Lo que dice el botón de enviar. */
export const destinoDelBoton = (c: Carril | null) => (c ? (c.externa ? "Al cliente" : "Al equipo") : null);
export const FALTA_DESTINO = "Elige a quién le llega antes de enviar.";

/** Mensajes del carril elegido; con «Todo» (null), todos los que la persona ve. */
export function mensajesDelCarril<T extends { audienciaId?: number | null }>(lista: T[], carril: number | null): T[] {
  if (carril == null) return lista;
  return lista.filter((m) => m.audienciaId === carril);
}

export type MotivoGuardia = { clave: string; texto: string; fragmento: string };
