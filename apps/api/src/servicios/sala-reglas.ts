/**
 * Reglas puras de la sala del cliente (`sala.service.ts`): qué carriles tiene, quién está en cada uno y cuáles ve el
 * portal. Adam (16-12-2026 06:56 UTC): lo del cliente no lo ven los ingenieros, lo de los ingenieros no lo ve el cliente,
 * cada sucursal solo lo suyo y el CEO todo (dirección entra por `chat-audiencias.ts`, no por estas listas).
 */

export type CarrilSala = {
  tipo: 'carril' | 'hilo';
  clave: string;
  nombre: string;
  /** La ve el cliente: lo que manda el equipo pasa por el guardia de envío. */
  externa: boolean;
  miembros: number[];
};

export const slugDeSala = (clienteId: number) => `servicio-${clienteId}`;

/** ¿Este canal es una sala con carriles? La del cliente de servicio (`servicio-N`) o la del proyecto (`proyecto-N`, `salas/`). */
export const esSlugDeSala = (slug: string | null | undefined) => typeof slug === 'string' && /^(servicio|proyecto)-\d+$/.test(slug);

/**
 * Un mensaje sin carril en la sala (apps viejas sin carriles, respuesta desde la notificación) no se queda para todo el
 * canal: va al carril interno de quien escribe, «Campo» si está ahí y si no «Administración». Nunca a uno del cliente.
 */
export function carrilPorOmision(carriles: Array<{ id: number; clave: string; miembros: number[] }>, userId: number): number | null {
  for (const clave of ['campo', 'administracion']) {
    const c = carriles.find((x) => x.clave === clave && x.miembros.includes(userId));
    if (c) return c.id;
  }
  return null;
}

export function claveSucursal(sucursalId: number) {
  return `sucursal:${sucursalId}`;
}

export function nombreSucursal(s: { clave: string | null; nombre: string }) {
  return [s.clave ? `Sucursal ${s.clave}` : null, s.nombre].filter(Boolean).join(' · ');
}

/**
 * `equipo` = encargado de la cuenta y quienes administran Servicios; `tecnicos` = quienes atendieron tickets del
 * cliente. Los técnicos solo están en «Campo».
 */
export function carrilesDeLaSala(opts: {
  sucursales: Array<{ id: number; clave: string | null; nombre: string }>;
  equipo: number[];
  tecnicos: number[];
}): CarrilSala[] {
  const equipo = [...new Set(opts.equipo)];
  return [
    { tipo: 'carril', clave: 'cliente', nombre: 'Cliente directo', externa: true, miembros: equipo },
    ...opts.sucursales.map((s) => ({ tipo: 'hilo' as const, clave: claveSucursal(s.id), nombre: nombreSucursal(s), externa: true, miembros: equipo })),
    { tipo: 'carril', clave: 'campo', nombre: 'Campo', externa: false, miembros: [...new Set([...equipo, ...opts.tecnicos])] },
    { tipo: 'carril', clave: 'administracion', nombre: 'Administración', externa: false, miembros: equipo },
  ];
}

/** El cliente ve «Cliente directo» y los hilos de todas sus sucursales; una sucursal, solo el suyo. */
export function clavesQueVeElPortal(
  s: { tipo: 'cliente' | 'sucursal'; sucursalId: number | null },
  carriles: Array<{ clave: string; externa: boolean }>,
): Set<string> {
  if (s.tipo === 'sucursal') return new Set(s.sucursalId ? [claveSucursal(s.sucursalId)].filter((k) => carriles.some((c) => c.clave === k)) : []);
  return new Set(carriles.filter((c) => c.externa).map((c) => c.clave));
}
