/**
 * Un «deshacedor» por tipo de registro: cómo leer el registro hoy y cómo devolverle sus campos POR EL CAMINO DE EDICIÓN
 * QUE USA LA PANTALLA (el servicio de ese tipo, con sus validaciones, permisos, reglas de estado y edición simultánea).
 * Nunca un `update` directo a la tabla.
 *
 * Los servicios se piden con `ModuleRef` y `{ strict: false }` (como hace `common/idempotency`): este módulo no importa
 * los módulos de actividades, proyectos ni vehículos, así que no hay dependencias circulares ni se edita ningún servicio
 * ajeno. Si un servicio no está en el contenedor (una prueba, un arranque parcial), el deshacer de ese tipo se niega.
 *
 * Tipos que NO están aquí, y por qué (ver `CAMPOS_DESHACIBLES`):
 *  - Cotización: su edición de la pantalla es el autoguardado del editor completo (`PUT /cotizaciones/:id` con todo el
 *    documento y dinero); no hay un camino de edición de un solo campo, y el estatus enviada o ganada es lista roja.
 *  - Cliente: la edición del padrón lleva datos fiscales y varias fuentes (`ServiceClient` y `SalesClient`).
 *  - Viático, gasto, pago de nómina y persona: lista roja.
 */
import { ForbiddenException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { ModuleRef } from '@nestjs/core';
import { ActivitiesService } from '../activities/activities.service.js';
import { ProyectosProfesionalService } from '../projects/proyectos-profesional.service.js';
import { VehiclesService } from '../vehicles/vehicles.service.js';
import type { ValorSeguido } from '../common/expediente/expediente.js';
import { companyWhere } from '../common/tenant/tenant-scope.js';
import {
  CAMPOS_DESHACIBLES,
  CODIGO_CAMBIO_DE_DIA,
  GUARDAS_DE_EDICION,
  MENSAJE_CAMBIO_DE_DIA,
  esChoqueDeDia,
  obstaculoDeCambioDeDia,
  valoresParaEditarActividad,
  type GuardasDeEdicion,
  type ObstaculoDeEdicion,
  type QuienEdita,
  type TipoDeshacible,
} from './deshacer-historial-reglas.js';

/** Quien deshace, con lo que piden los servicios de edición de cada tipo. */
export type ActorDeEdicion = QuienEdita & {
  id: number;
  nombre?: string | null;
  email?: string | null;
};

/**
 * El registro como está hoy: los campos de la lista blanca (y, si el tipo lo necesita para revisar antes de escribir,
 * algún dato más que NO se compara ni se devuelve), y su versión (`updatedAt`) si la tabla la tiene.
 */
export type RegistroHoy = { valores: Record<string, unknown>; version: string | null };

export type Deshacedor = {
  tipo: TipoDeshacible;
  campos: readonly string[];
  guardas: GuardasDeEdicion;
  /** El registro en la empresa, tal como está ahora. `null` si no existe (o está borrado, o es de otra empresa). */
  leerActual(prisma: any, id: number, companyId: number): Promise<RegistroHoy | null>;
  /**
   * Revisión previa, sin escribir: ¿hay algo que la edición del tipo va a rechazar y que la persona no puede atender desde
   * el Historial? Si sí, un mensaje claro (422). Corre también en `observar`. `null` = nada que objetar; lo demás lo decide
   * el servicio de edición.
   */
  obstaculo?(hoy: RegistroHoy, valores: Record<string, ValorSeguido>): ObstaculoDeEdicion | null;
  /** Le devuelve `valores` por el camino de edición del tipo. Los errores del servicio salen tal cual (400, 403, 409…). */
  aplicar(
    modulos: Pick<ModuleRef, 'get'>,
    p: { id: number; companyId: number; actor: ActorDeEdicion; valores: Record<string, ValorSeguido>; version: string | null },
  ): Promise<void>;
};

function servicio<T>(modulos: Pick<ModuleRef, 'get'>, clase: abstract new (...args: any[]) => T): T {
  let encontrado: T | null | undefined;
  try {
    encontrado = modulos.get(clase as never, { strict: false }) as T;
  } catch {
    encontrado = null;
  }
  if (!encontrado) throw new ServiceUnavailableException('No se pudo deshacer ahora. Intenta de nuevo en un momento.');
  return encontrado;
}

const seleccion = (campos: readonly string[], extra: Record<string, true> = {}): Record<string, true> =>
  Object.fromEntries([...campos, ...Object.keys(extra)].map((c) => [c, true as const]));

const versionDe = (fila: { updatedAt?: unknown } | null | undefined): string | null => {
  const v = fila?.updatedAt;
  return v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString() : null;
};

/**
 * Actividad: `ActivitiesService.update` (el mismo de `PATCH /api/activities/:id`). La tabla no tiene `updatedAt`.
 *
 * Las fechas pasan por la regla de «un solo día» de esa edición, que compara contra el inicio de hoy (`fechaInicio`), y el
 * Historial no guarda `fechaInicio`: por eso `leerActual` lo trae aparte (solo para la revisión previa) y un cambio de
 * DÍA sin periodo se rechaza antes de escribir con un mensaje claro (ver el comentario de `CAMPOS_DESHACIBLES`).
 */
const actividad: Deshacedor = {
  tipo: 'Activity',
  campos: CAMPOS_DESHACIBLES.Activity,
  guardas: GUARDAS_DE_EDICION.Activity,
  async leerActual(prisma, id, companyId) {
    const fila = await prisma.activity.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId) },
      select: seleccion(CAMPOS_DESHACIBLES.Activity, { fechaInicio: true }),
    });
    return fila ? { valores: fila as Record<string, unknown>, version: null } : null;
  },
  obstaculo(hoy, valores) {
    return obstaculoDeCambioDeDia(valores, hoy.valores);
  },
  async aplicar(modulos, { id, companyId, actor, valores }) {
    const dto = valoresParaEditarActividad(valores) as Record<string, unknown>;
    try {
      await servicio(modulos, ActivitiesService).update(id, dto as never, { id: actor.id, nombre: actor.nombre ?? undefined, email: actor.email ?? null }, companyId);
    } catch (error) {
      // La revisión previa ya lo atajó; si aun así el servicio real lo rechaza (la actividad cambió entre una cosa y otra),
      // sale el mismo mensaje claro. Ese rechazo llega antes de que el servicio escriba algo.
      if (esChoqueDeDia(error)) throw new UnprocessableEntityException({ message: MENSAJE_CAMBIO_DE_DIA, code: CODIGO_CAMBIO_DE_DIA });
      throw error;
    }
  },
};

/** Proyecto: `ProyectosProfesionalService.actualizar` (el mismo de `PATCH /api/proyectos/:id`, con su revisión de alcance). */
const proyecto: Deshacedor = {
  tipo: 'OperationalProject',
  campos: CAMPOS_DESHACIBLES.OperationalProject,
  guardas: GUARDAS_DE_EDICION.OperationalProject,
  async leerActual(prisma, id, companyId) {
    const fila = await prisma.operationalProject.findFirst({
      where: { id, deletedAt: null, ...companyWhere(companyId) },
      select: seleccion(CAMPOS_DESHACIBLES.OperationalProject, { updatedAt: true }),
    });
    return fila ? { valores: fila as Record<string, unknown>, version: versionDe(fila) } : null;
  },
  async aplicar(modulos, { id, companyId, actor, valores, version }) {
    const dto = { ...valores, ...(version ? { versionEsperada: version } : {}) } as Record<string, unknown>;
    // El mismo actor que arma el controlador: el servicio mira su alcance (a quién puede poner como responsable).
    const quien = {
      id: actor.id,
      isSuperAdmin: Boolean(actor.isSuperAdmin),
      email: actor.email ?? null,
      roleKey: actor.roleKey ?? null,
      orgRoleKey: actor.orgRoleKey ?? null,
      role: actor.role ?? null,
      permissions: Array.isArray(actor.permissions) ? [...actor.permissions] : [],
    };
    await servicio(modulos, ProyectosProfesionalService).actualizar(id, dto as never, quien as never, companyId);
  },
};

/** Vehículo: `VehiclesService.updateAsset` (el mismo de `PATCH /api/vehicles/inventory/:id`). */
const vehiculo: Deshacedor = {
  tipo: 'VehicleAsset',
  campos: CAMPOS_DESHACIBLES.VehicleAsset,
  guardas: GUARDAS_DE_EDICION.VehicleAsset,
  async leerActual(prisma, id, companyId) {
    const fila = await prisma.vehicleAsset.findFirst({
      where: { id, ...companyWhere(companyId) },
      select: seleccion(CAMPOS_DESHACIBLES.VehicleAsset, { updatedAt: true }),
    });
    return fila ? { valores: fila as Record<string, unknown>, version: versionDe(fila) } : null;
  },
  async aplicar(modulos, { id, companyId, actor, valores, version }) {
    // `updateAsset` le pasa a la base lo que reciba (menos `companyId` y `versionEsperada`): solo van los campos de la lista blanca.
    const datos = { ...valores, ...(version ? { versionEsperada: version } : {}) };
    await servicio(modulos, VehiclesService).updateAsset(id, datos, companyId, actor.id);
  },
};

export const DESHACEDORES: Record<TipoDeshacible, Deshacedor> = {
  Activity: actividad,
  OperationalProject: proyecto,
  VehicleAsset: vehiculo,
};

/** Sin sesión o sin id no se llama a nadie. */
export function exigirActor(actor: ActorDeEdicion | null | undefined): ActorDeEdicion {
  if (!actor?.id) throw new ForbiddenException('Usuario no autenticado');
  return actor;
}
