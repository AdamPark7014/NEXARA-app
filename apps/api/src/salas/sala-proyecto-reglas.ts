/**
 * Sala del proyecto (etapa 3 del portal de clientes, aprobada por Adam el 16-12-2026 07:17 UTC). Reglas puras.
 *
 * Adam (16-12 06:56 UTC): un chat por proyecto con carriles jerárquicos; lo del cliente no lo ven los ingenieros, lo
 * que preguntan los ingenieros lo contesta administración/soporte y no lo ve el cliente; el CEO lo ve todo (dirección
 * entra por `chat/chat-audiencias.ts`, no por estas listas). Quién lleva el proyecto sale de `visibilidad.ts`
 * (responsable, quien lo vendió y quien hizo su cotización); aquí no se copia esa regla, se usa la misma gente.
 */
import type { CarrilSala } from '../servicios/sala-reglas.js';

export const slugDeSalaProyecto = (proyectoId: number) => `proyecto-${proyectoId}`;
export const esSlugDeSalaProyecto = (slug: string | null | undefined) => typeof slug === 'string' && /^proyecto-\d+$/.test(slug);

export type GenteDelProyecto = {
  responsableId: number | null;
  vendorId: number | null;
  /** Quien hizo la cotización ganada y las ligadas. */
  cotizaron: number[];
  /** `ProjectMember` con su rol (RESPONSABLE, COORDINADOR, INGENIERO, INSTALADOR, ADMINISTRATIVO, APOYO). */
  miembros: Array<{ userId: number; role: string }>;
  /** `ProjectEngineer`. */
  ingenieros: number[];
};

const uno = (ids: Array<number | null | undefined>) => [...new Set(ids.filter((x): x is number => Number.isInteger(x) && (x as number) > 0))];

/**
 * - «Cliente» (lo ve el cliente): quien lleva el proyecto y sus coordinadores. Pasa por el guardia de envío.
 * - «Campo»: ingenieros, instaladores y apoyo, con el responsable y coordinadores para contestarles.
 * - «Administración»: quien lleva el proyecto (precio, compras, facturas) y el personal administrativo del proyecto.
 *   El equipo de campo no está: lo que cuesta y lo que se cobra no se habla frente a ellos (Adam, 12-12 y 16-12).
 */
export function carrilesDelProyecto(g: GenteDelProyecto): CarrilSala[] {
  const lleva = uno([g.responsableId, g.vendorId, ...g.cotizaron]);
  const conRol = (...roles: string[]) => g.miembros.filter((m) => roles.includes(m.role)).map((m) => m.userId);
  const coordinan = uno([g.responsableId, ...conRol('RESPONSABLE', 'COORDINADOR')]);
  return [
    { tipo: 'carril', clave: 'cliente', nombre: 'Cliente', externa: true, miembros: uno([...lleva, ...coordinan]) },
    { tipo: 'carril', clave: 'campo', nombre: 'Campo', externa: false, miembros: uno([...coordinan, ...g.ingenieros, ...conRol('INGENIERO', 'INSTALADOR', 'APOYO')]) },
    { tipo: 'carril', clave: 'administracion', nombre: 'Administración', externa: false, miembros: uno([...lleva, ...conRol('ADMINISTRATIVO')]) },
  ];
}

/** Abre la sala quien está en algún carril; dirección (`veTodo`) siempre. */
export function puedeAbrirSalaProyecto(userId: number, carriles: CarrilSala[], veTodo: boolean): boolean {
  return veTodo || carriles.some((c) => c.miembros.includes(userId));
}
