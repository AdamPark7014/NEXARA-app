/**
 * Quién asigna directamente cada recurso (Adam, 25-12-2026: «petición y aprobación […] así como asignación, que es que
 * tú se los apruebas antes de que ellos te lo pidan»). Web y apps pintan «Asignar» con esto, así no ofrecen lo que las
 * guardas niegan: hace falta el permiso y, además, que la matriz de rutas deje pasar.
 */
import { BadRequestException } from '@nestjs/common';
import { PERMISSIONS } from '../common/permissions.js';
import { soloSusTareas } from '../common/rbac/solo-lo-suyo.js';
import { pasaRuta } from '../common/rbac/pasa-ruta.js';
import { canManageTools } from '../tool-requests/tools-access.js';
import { accesoVehiculos } from '../vehicles/acceso-vehiculos.js';

export type PuedeAsignar = { vehiculo: boolean; viatico: boolean; herramienta: boolean; material: boolean };

export type UsuarioQueAsigna = {
  id?: number | string | null;
  isSuperAdmin?: boolean;
  roleKey?: string | null;
  role?: { orgRoleKey?: string | null } | null;
  email?: string | null;
  permissions?: string[] | null;
};

export function puedeAsignar(user: UsuarioQueAsigna | null | undefined): PuedeAsignar {
  if (!user) return { vehiculo: false, viatico: false, herramienta: false, material: false };
  const sa = Boolean(user.isSuperAdmin);
  const tiene = (...p: string[]) => sa || p.some((x) => user.permissions?.includes(x));
  const pasa = (url: string) => pasaRuta(user, url, 'POST');
  return {
    vehiculo: accesoVehiculos(user).gestiona && pasa('/api/vehicles/prestamos/asignar'),
    viatico: tiene(PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.CONSOLE_ADMIN) && pasa('/api/viatics/assign'),
    herramienta: tiene(PERMISSIONS.TOOLS_MANAGE) && canManageTools(user.email) && pasa('/api/tool-requests/asignar'),
    material: tiene(PERMISSIONS.STOCK_MANAGE) && pasa('/api/stock/material/asignar'),
  };
}

/**
 * Lo que se asigna lleva su porqué (Adam, 28-12-2026: «debe de haber un porqué de los gastos con una actividad ligada»).
 * Solo al asignar algo nuevo: lo que ya existe sin actividad se queda como está.
 */
export function exigirActividad(...ids: unknown[]): void {
  if (ids.flat().some((id) => Number(id) > 0)) return;
  throw new BadRequestException('Elige la actividad a la que se carga. Si no existe, solicítala a tu superior.');
}

/** Hasta la 1.5.9 las apps no piden la actividad: a esas se les sigue aceptando el destino para no dejar a nadie sin pedir. */
export function appSinSelectorDeActividad(agente: unknown): boolean {
  const m = /NexaraApp\/(\d+)\.(\d+)(?:\.(\d+))?/.exec(String(agente ?? ''));
  if (!m) return false;
  return Number(m[1]) * 10_000 + Number(m[2]) * 100 + Number(m[3] ?? 0) <= 10_509;
}

/** Quién busca entre todas las actividades para cargar un gasto: quien asigna viáticos o vehículos, quien reparte el trabajo
 * (el encargado de Servicios registra estancias de su gente), ventas y finanzas. */
export const ligaEntreTodas = (user: UsuarioQueAsigna | null | undefined): boolean => {
  const p = puedeAsignar(user);
  return p.viatico || p.vehiculo || soloSusTareas(user) || Boolean(user?.permissions?.includes(PERMISSIONS.ACTIVITIES_MANAGE));
};

export const asignaAlgo = (p: PuedeAsignar) => p.vehiculo || p.viatico || p.herramienta || p.material;
