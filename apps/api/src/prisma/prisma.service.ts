import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AuditBuffer } from './audit-buffer.js';
import { getTenantStore } from '../common/tenant/tenant-context.js';
import { TENANT_SCOPED_MODELS } from '../common/tenant/tenant-models.js';
import {
  ACCION_RECORTE,
  ContadorDeRecortes,
  ENTIDAD_RECORTE,
  type Recorte,
  resolveRowCap,
  runWithRowCap,
} from './row-cap.js';

/** Models that support soft-delete (have deletedAt column) */
const SOFT_DELETE_MODELS = new Set<string>([
  'Activity', 'Invoice', 'PurchaseOrder',
  'MaintenanceOrder',
  'Expense', 'Viatico', 'WorkProject', 'Cotizacion', 'Asset',
  // Proyectos de campo: eliminar los oculta; sus actividades conservan el historial.
  'OperationalProject',
]);

/** Models excluded from audit logging (high-volume or internal) */
export const AUDIT_EXCLUDED = new Set<string>([
  'AuditLog', 'KpiSnapshot', 'LocationTracking', 'Notification',
  'NewsletterSubscriber', 'SystemSetting', 'UserPreference',
  // Una fila por mensaje visible: no vale la pena auditar cada palomita.
  'ChatMessageRead',
  // Eventos que empujan los terminales Hikvision: la tabla misma es el registro (860 mil copias, 592 MB en un mes).
  'IntegraPushEvent',
  // Libro de costos: se deriva de otras tablas y se recalcula de noche. Su registro son sus orígenes.
  'CostoMovimiento',
  // Cronómetro: la tabla misma es el registro.
  'ProcesoTiempo',
]);

/**
 * Tablas propias de Nexara Piloto: la tabla misma es el registro. Ni se anotan en audit_logs ni se difunden por tiempo
 * real (a diferencia de `AUDIT_EXCLUDED`, que sigue avisando): nadie se refresca con ellas y auditar el historial
 * sería escribir dos veces lo mismo.
 */
export const PILOTO_SIN_AUDITORIA_NI_AVISO = new Set<string>(['HistorialRegistro', 'PilotoHallazgo', 'ReglaNuevaConteo']);

/**
 * La conversación de cada persona con el Asistente NEXARA (y la de los visitantes del sitio). Es privada y la tabla
 * misma es el registro: copiarla a audit_logs la dejaría a la vista de quien consulta la auditoría y «Borrar
 * conversación» no borraría nada (con `IaInterpretacion`, lo borrado a su plazo seguiría ahí). Tampoco se difunde por tiempo real: la respuesta ya viaja en la propia petición.
 */
export const CONVERSACION_CON_ASISTENTE = new Set<string>(['AsistenteMensaje', 'AsistentePublicoMensaje', 'IaInterpretacion']);

/**
 * Modelos que escribe solo la sincronización del catálogo de CT y de INTEGRA. Sin una persona detrás, su registro es
 * la tabla misma: el 28-11-2026 eran 4.1 M de las 4.25 M de filas de audit_logs (96.5 %), todas con `userId` nulo y
 * los UPSERT sin siquiera guardar qué cambió. Cada escritura sin autor ni se audita ni se avisa por tiempo real
 * (el `emit` global hacía recargar a todos los clientes conectados). Si una persona dispara el sync a mano y este
 * corre dentro de su petición (sin `async`), el almacén trae `userId` y esa escritura sigue entrando a la bitácora y
 * a los sockets. Si el trabajo se manda a la cola (`async`, `supplier.ct.sync`, los de `integra-acs-fanout`), corre
 * fuera de la petición y queda sin autor: la fila de `SupplierCatalogSyncRun` deja constancia de la corrida.
 * Los borrados y las masivas que sí tocaron filas se siguen auditando (ver `isAuditNoise`).
 */
export const SYNC_SIN_AUTOR = new Set<string>([
  'ProductCT', 'SupplierProduct', 'SupplierCatalogSyncRun',
  'IntegraSyncRun', 'IntegraSite', 'IntegraPerson', 'IntegraPersonCard',
  'IntegraDevice', 'IntegraCamera', 'IntegraDoor', 'IntegraVehicle', 'IntegraRegion',
]);

/** Las escrituras de esos modelos que el sync repite sin parar. Borrar y las `updateMany` con filas siguen auditadas. */
const ACCIONES_DE_SYNC = new Set(['create', 'update', 'upsert', 'createMany']);

/**
 * Claves que nunca deben quedar registradas en AuditLog.changes. Sin esto, un
 * `user.update({ data: { password } })` deja el hash en una tabla que consultan
 * los visores de auditoría.
 */
const AUDIT_REDACTED_KEYS = [
  'password', 'passwordhash', 'newpassword', 'currentpassword', 'confirmpassword',
  'token', 'accesstoken', 'refreshtoken', 'resettoken', 'apikey', 'apikeyhash',
  'secret', 'clientsecret', 'privatekey', 'twofactorsecret', 'otp', 'pin',
  'authorization', 'cookie', 'sessiontoken', 'vapidprivatekey', 'webhooksecret',
];

const REDACTED_PLACEHOLDER = '[redacted]';

export function redactAuditPayload(value: unknown, depth = 0): unknown {
  if (depth > 6 || value == null) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactAuditPayload(item, depth + 1));
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  // Un Decimal trae `constructor` como propiedad propia: copiado tal cual, Prisma rechaza el lote
  // completo de auditoría y se pierden también las entradas de los demás.
  if (Prisma.Decimal.isDecimal(value)) return value.toString();

  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    out[key] = AUDIT_REDACTED_KEYS.includes(normalizedKey)
      ? REDACTED_PLACEHOLDER
      : redactAuditPayload(item, depth + 1);
  }
  return out;
}

/**
 * Texto de conversaciones que no se copia a audit_logs (16-12-2026). Un mensaje del chat puede ser de un carril privado
 * (sala del cliente: lo que escribe el cliente, lo que habla el equipo entre sí) y la auditoría la lee quien tiene
 * AUDIT_VIEW, que no por eso está en ese carril. La fila del mensaje sigue siendo el registro (hasta el borrado lógico
 * guarda el texto); la auditoría se queda con quién, cuándo y qué campos cambiaron.
 */
const TEXTO_PRIVADO: Record<string, readonly string[]> = { ChatMessage: ['body'] };

export function sinTextoPrivado(model: string | undefined, changes: unknown): unknown {
  const campos = model ? TEXTO_PRIVADO[model] : undefined;
  if (!campos || changes == null || typeof changes !== 'object') return changes;
  const tapar = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(tapar);
    if (v == null || typeof v !== 'object' || v instanceof Date) return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = campos.includes(k) && x != null ? REDACTED_PLACEHOLDER : tapar(x);
    return out;
  };
  return tapar(changes);
}

/** Acciones que afectan a N filas y no devuelven un `id`. */
const BULK_ACTIONS = new Set(['createMany', 'updateMany', 'deleteMany']);

/**
 * Construye el campo `changes` de AuditLog, ya redactado.
 *
 * En operaciones masivas no hay `id` que registrar, así que se guardan también
 * el filtro aplicado y el número de filas afectadas; de otro modo la entrada
 * diría que hubo un BULK_UPDATE sin permitir saber sobre qué.
 */
export function buildAuditChanges(
  action: string,
  args: { data?: unknown; where?: unknown } | undefined,
  result: unknown,
): unknown {
  if (!BULK_ACTIONS.has(action)) {
    return redactAuditPayload(args?.data) ?? undefined;
  }

  const count = (result as { count?: unknown } | null | undefined)?.count;
  return {
    data: redactAuditPayload(args?.data) ?? null,
    where: redactAuditPayload(args?.where) ?? null,
    affected: typeof count === 'number' ? count : null,
  };
}

/**
 * Escrituras de modelos auditados que aun así no van a audit_logs (ni se difunden por tiempo real, ver
 * `decidirEscritura`), porque no dicen nada:
 * - las masivas que no tocaron ninguna fila: `ChatService.ensureDefaults` corre un `updateMany`, un `createMany` con
 *   `skipDuplicates` y un `deleteMany` en cada consulta del chat y casi siempre afectan 0 filas (≈10 mil por 6 h);
 * - el latido de sesión que solo mueve `lastSeenAt` (≈4 mil por hora en horario laboral). Crear, renovar o revocar
 *   la sesión sí se audita.
 * - lo que la sincronización de CT e INTEGRA escribe sin una persona detrás (`SYNC_SIN_AUTOR`): create, update, upsert y
 *   createMany sin `autorId`. Con autor (alguien dispara el sync a mano) sí cuenta. Salida de emergencia, sin
 *   desplegar: `AUDIT_SYNC_SIN_AUTOR=1` en el entorno del API y recrear el contenedor (con Docker Compose un
 *   cambio de variable de entorno no se toma con un simple reinicio).
 * Sin esto audit_logs crecía ≈250 MB al día con el disco del servidor al 88 % (28-10-2026).
 */
export function isAuditNoise(
  model: string,
  action: string,
  args: { data?: unknown } | undefined,
  result: unknown,
  autorId?: number | null,
): boolean {
  if (
    SYNC_SIN_AUTOR.has(model) &&
    ACCIONES_DE_SYNC.has(action) &&
    !(autorId != null && autorId > 0) &&
    process.env['AUDIT_SYNC_SIN_AUTOR'] !== '1'
  ) {
    return true;
  }
  if (BULK_ACTIONS.has(action)) {
    return (result as { count?: unknown } | null | undefined)?.count === 0;
  }
  if (model === 'UserSession' && action === 'update') {
    const data = args?.data;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const keys = Object.keys(data);
      return keys.length > 0 && keys.every((k) => k === 'lastSeenAt');
    }
  }
  return false;
}

/**
 * Qué hace el middleware con una escritura ya hecha: difundirla por tiempo real (`entity:updated`) y/o anotarla en
 * audit_logs. Lo que es ruido (`isAuditNoise`) no hace ninguna de las dos: no dice nada y solo haría recargar a los
 * clientes. Los modelos de `AUDIT_EXCLUDED` (Notification, LocationTracking, IntegraPushEvent…) no se auditan pero
 * SIGUEN avisando, porque las apps se refrescan con ellos. La escritura de la propia auditoría no hace ninguna.
 */
export function decidirEscritura(
  model: string,
  action: string,
  args: { data?: unknown } | undefined,
  result: unknown,
  autorId?: number | null,
): { avisar: boolean; auditar: boolean } {
  if (model === 'AuditLog' || PILOTO_SIN_AUDITORIA_NI_AVISO.has(model) || CONVERSACION_CON_ASISTENTE.has(model)) {
    return { avisar: false, auditar: false };
  }
  const ruido = isAuditNoise(model, action, args, result, autorId);
  return { avisar: !ruido, auditar: !ruido && !AUDIT_EXCLUDED.has(model) };
}

const READ_ACTIONS = new Set([
  'findFirst', 'findMany', 'count', 'aggregate', 'groupBy',
  'findUnique', 'findUniqueOrThrow', 'findFirstOrThrow',
]);

/**
 * True when `where` already constrains the tenant on the model being queried:
 * either a top-level `companyId`, or a compound-unique key that includes
 * `companyId` as one of its segments (`companyId_section`, `userId_companyId`…).
 *
 * Deliberately does NOT treat a nested relation filter as tenant scope: a where
 * like `{ client: { companyId: 5 } }` constrains the *relation*, not this model,
 * so accepting it would skip scoping and expose rows from other tenants.
 */
export function whereAlreadyHasCompanyScope(where: unknown): boolean {
  if (!where || typeof where !== 'object') return false;
  const w = where as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(w, 'companyId')) return true;
  for (const [key, value] of Object.entries(w)) {
    if (key === 'AND' || key === 'OR' || key === 'NOT') {
      const parts = Array.isArray(value) ? value : [value];
      if (parts.some((part) => whereAlreadyHasCompanyScope(part))) return true;
      continue;
    }
    // Compound unique (`@@unique([companyId, section])` → `companyId_section`).
    if (
      key.split('_').includes('companyId') &&
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.prototype.hasOwnProperty.call(value, 'companyId')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Selector de llave única compuesta de Prisma: `activityId_userId: { activityId, userId }`.
 * Solo existe en `WhereUnique` (findUnique/update/upsert/delete). Dentro de un `AND`,
 * o en un findFirst, Prisma responde `Unknown argument`.
 */
export function readCompoundUniqueSelector(
  where: unknown,
): { key: string; value: Record<string, unknown> } | null {
  if (!where || typeof where !== 'object' || Array.isArray(where)) return null;
  const keys = Object.keys(where as object);
  if (keys.length !== 1) return null;
  const key = keys[0];
  if (!key.includes('_')) return null;
  const raw = (where as Record<string, unknown>)[key];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw instanceof Date) return null;
  const value = raw as Record<string, unknown>;
  const segments = key.split('_').filter((segment) => segment.length > 0);
  if (segments.length < 2 || segments.length !== Object.keys(value).length) return null;
  if (!segments.every((segment) => Object.prototype.hasOwnProperty.call(value, segment))) return null;
  if (!Object.values(value).every(isCompoundUniqueScalar)) return null;
  return { key, value };
}

function isCompoundUniqueScalar(value: unknown): boolean {
  if (value == null) return true;
  const kind = typeof value;
  if (kind === 'string' || kind === 'number' || kind === 'boolean' || kind === 'bigint') return true;
  if (value instanceof Date) return true;
  if (kind === 'object') {
    const name = (value as { constructor?: { name?: string } }).constructor?.name;
    // Prisma.Decimal (y objetos numéricos equivalentes) viajan en llaves compuestas de fecha/importe.
    if (name === 'Decimal' || name === 'PrismaDecimal') return true;
  }
  return false;
}

const RELATION_WRITE_OPS = new Set([
  'connect', 'disconnect', 'connectOrCreate', 'create', 'createMany',
  'update', 'updateMany', 'upsert', 'delete', 'deleteMany',
]);

/**
 * `updateMany` solo acepta columnas: un `data` con escrituras anidadas
 * (`createdBy: { connect }`, `approvals: { create }`) revienta con
 * PrismaClientValidationError. Esos updates van como `update` nativo con la
 * empresa dentro del where único (Prisma 5: `{ id, companyId }` es válido).
 */
export function hasRelationWrites(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  for (const value of Object.values(data as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value instanceof Date) continue;
    if (Object.keys(value as object).some((key) => RELATION_WRITE_OPS.has(key))) return true;
  }
  return false;
}

function hasScalarTopLevelId(where: unknown): boolean {
  if (!where || typeof where !== 'object' || Array.isArray(where)) return false;
  if (!Object.prototype.hasOwnProperty.call(where, 'id')) return false;
  const id = (where as { id: unknown }).id;
  return typeof id === 'number' || typeof id === 'string';
}

function tenantScopeId(companyId: number | null): number {
  return companyId != null && Number.isFinite(companyId) && companyId > 0 ? companyId : -1;
}

/** Quita selectores `campo_campo` que no llevan companyId: en un filtro normal no existen. */
function expandCompoundUniqueInFilter(where: unknown): unknown {
  if (!where || typeof where !== 'object') return where;
  if (Array.isArray(where)) return where.map((part) => expandCompoundUniqueInFilter(part));
  const compound = readCompoundUniqueSelector(where);
  if (compound && !Object.prototype.hasOwnProperty.call(compound.value, 'companyId')) {
    return { ...compound.value };
  }
  const record = where as Record<string, unknown>;
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if ((key === 'AND' || key === 'OR' || key === 'NOT') && value && typeof value === 'object') {
      const next = expandCompoundUniqueInFilter(value);
      out[key] = next;
      changed = changed || next !== value;
    } else {
      out[key] = value;
    }
  }
  return changed ? out : where;
}

/**
 * Inject tenant filter. Never wrap compound unique wheres in `AND` — that breaks
 * findUnique/update/delete (`Unknown argument companyId_section` / `activityId_userId`).
 */
function injectTenantWhere(args: any, companyId: number | null) {
  if (!args) args = {};
  if (!args.where) args.where = {};
  args.where = expandCompoundUniqueInFilter(args.where);
  const scopeId = tenantScopeId(companyId);
  if (whereAlreadyHasCompanyScope(args.where)) {
    return args;
  }
  const keys = Object.keys(args.where);
  // Flat merge works for findFirst/count/updateMany; findUnique is downgraded by caller.
  if (keys.length === 1 && keys[0] === 'id') {
    args.where = { ...args.where, companyId: scopeId };
    return args;
  }
  args.where = { AND: [args.where, { companyId: scopeId }] };
  return args;
}

export type TenantQueryPlan =
  | { type: 'query'; action: string; args: any }
  | { type: 'updateThenRead'; where: Record<string, unknown>; data: unknown; read: any }
  | { type: 'deleteMany'; where: Record<string, unknown> }
  | {
      type: 'upsert';
      lookup: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
      select?: unknown;
      include?: unknown;
    };

function readShape(args: any): { select?: unknown; include?: unknown } {
  const shape: { select?: unknown; include?: unknown } = {};
  if (args?.select) shape.select = args.select;
  if (args?.include) shape.include = args.include;
  return shape;
}

function stampCompoundCompany(
  selector: { key: string; value: Record<string, unknown> },
  companyId: number,
) {
  return { [selector.key]: { ...selector.value, companyId } };
}

/**
 * Reescribe findUnique/update/upsert/delete de un modelo aislado para que la
 * llave única compuesta sobreviva al `companyId`.
 *
 * `activityId_userId` no admite un `AND` al lado. Si la llave no incluye
 * `companyId`, se aplana a columnas (`activityId`, `userId`) y la lectura pasa
 * a findFirst; update/delete/upsert se hacen por esas columnas más la empresa.
 * Si la llave ya trae `companyId` (`companyId_section`), se deja única y se
 * fuerza la empresa del request.
 */
export function planTenantQuery(action: string, args: any, companyId: number | null): TenantQueryPlan {
  const scopeId = tenantScopeId(companyId);
  const safeArgs = args ?? {};
  const compound = readCompoundUniqueSelector(safeArgs.where);
  const compoundHasCompany =
    !!compound && Object.prototype.hasOwnProperty.call(compound.value, 'companyId');

  if (compound && compoundHasCompany) {
    return {
      type: 'query',
      action,
      args: { ...safeArgs, where: stampCompoundCompany(compound, scopeId) },
    };
  }

  if (compound) {
    const filter = { ...compound.value, companyId: scopeId };
    if (action === 'findUnique' || action === 'findUniqueOrThrow') {
      return {
        type: 'query',
        action: action === 'findUniqueOrThrow' ? 'findFirstOrThrow' : 'findFirst',
        args: { ...safeArgs, where: filter },
      };
    }
    if (action === 'update') {
      if (hasRelationWrites(safeArgs.data)) {
        return {
          type: 'query',
          action: 'update',
          args: { ...safeArgs, where: { [compound.key]: compound.value, companyId: scopeId } },
        };
      }
      return {
        type: 'updateThenRead',
        where: filter,
        data: safeArgs.data,
        read: { where: filter, ...readShape(safeArgs) },
      };
    }
    if (action === 'delete') {
      return { type: 'deleteMany', where: filter };
    }
    if (action === 'upsert') {
      const create = { ...(safeArgs.create ?? {}) } as Record<string, unknown>;
      // La empresa del request gana: un create con companyId ajeno no se cuela.
      create.companyId = scopeId;
      return {
        type: 'upsert',
        lookup: filter,
        create,
        update: { ...(safeArgs.update ?? {}) } as Record<string, unknown>,
        ...readShape(safeArgs),
      };
    }
    return {
      type: 'query',
      action,
      args: injectTenantWhere({ ...safeArgs, where: { ...compound.value } }, companyId),
    };
  }

  const needsWhere =
    READ_ACTIONS.has(action) ||
    action === 'update' ||
    action === 'delete' ||
    action === 'updateMany' ||
    action === 'deleteMany';
  if (!needsWhere) {
    return { type: 'query', action, args: safeArgs };
  }

  const already = whereAlreadyHasCompanyScope(safeArgs.where);

  if (!already && (action === 'findUnique' || action === 'findUniqueOrThrow')) {
    return {
      type: 'query',
      action: action === 'findUniqueOrThrow' ? 'findFirstOrThrow' : 'findFirst',
      args: injectTenantWhere(safeArgs, companyId),
    };
  }

  // `{ id }` o `{ id, estatus }`: la empresa va al mismo nivel. Envuelto en AND
  // el where deja de ser único y update/delete fallan con validación.
  if (!already && hasScalarTopLevelId(safeArgs.where) && (action === 'update' || action === 'delete')) {
    const scoped = { ...(safeArgs.where as Record<string, unknown>), companyId: scopeId };
    if (action === 'delete') return { type: 'deleteMany', where: scoped };
    if (hasRelationWrites(safeArgs.data)) {
      return { type: 'query', action: 'update', args: { ...safeArgs, where: scoped } };
    }
    // La relectura va solo por id: un filtro como `estatus` puede dejar de cumplirse tras el update.
    const byId = { id: (safeArgs.where as { id: unknown }).id, companyId: scopeId };
    return {
      type: 'updateThenRead',
      where: scoped,
      data: safeArgs.data,
      read: { where: byId, ...readShape(safeArgs) },
    };
  }

  if (!already) {
    return { type: 'query', action, args: injectTenantWhere(safeArgs, companyId) };
  }

  return { type: 'query', action, args: safeArgs };
}

/**
 * Aplica el plan de aislamiento y ejecuta contra `next` (el resto de la cadena
 * de middleware). Es lo que corre el middleware de tenant: los tests lo usan
 * igual, sin levantar Prisma.
 */
export async function runWithTenantScope(
  params: { model?: string; action: string; args?: any },
  companyId: number | null,
  next: (params: { model?: string; action: string; args?: any }) => Promise<any>,
): Promise<any> {
  const plan = planTenantQuery(params.action, params.args, companyId);
  const scopeId = tenantScopeId(companyId);
  const forward = (action: string, args: any) => next({ ...params, action, args });

  if (plan.type === 'updateThenRead') {
    const many = await forward('updateMany', { where: plan.where, data: plan.data });
    if (!many || many.count === 0) return null;
    return forward('findFirst', plan.read);
  }

  if (plan.type === 'deleteMany') {
    return forward('deleteMany', { where: plan.where });
  }

  if (plan.type === 'upsert') {
    const existing = await forward('findFirst', { where: plan.lookup, select: { id: true } });
    if (existing?.id != null) {
      const data = plan.update ?? {};
      if (hasRelationWrites(data)) {
        return forward('update', {
          where: { id: existing.id, companyId: plan.lookup.companyId ?? scopeId },
          data,
          ...(plan.select ? { select: plan.select } : {}),
          ...(plan.include ? { include: plan.include } : {}),
        });
      }
      if (Object.keys(data).length > 0) {
        const many = await forward('updateMany', {
          where: { id: existing.id, companyId: plan.lookup.companyId ?? scopeId },
          data,
        });
        if (!many || many.count === 0) return null;
      }
      return forward('findFirst', {
        where: { id: existing.id, companyId: plan.lookup.companyId ?? scopeId },
        ...(plan.select ? { select: plan.select } : {}),
        ...(plan.include ? { include: plan.include } : {}),
      });
    }
    return forward('create', {
      data: plan.create,
      ...(plan.select ? { select: plan.select } : {}),
      ...(plan.include ? { include: plan.include } : {}),
    });
  }

  let args = plan.args;
  if (
    (plan.action === 'create' || plan.action === 'createMany' || plan.action === 'upsert') &&
    companyId != null &&
    companyId > 0
  ) {
    args = injectTenantData(args, companyId);
  }
  return forward(plan.action, args);
}

function injectTenantData(args: any, companyId: number) {
  if (!args) args = {};
  if (args.data) {
    if (Array.isArray(args.data)) {
      args.data = args.data.map((row: any) =>
        row && row.companyId == null ? { ...row, companyId } : row,
      );
    } else if (args.data.companyId == null) {
      args.data = { ...args.data, companyId };
    }
  }
  // Prisma upsert uses create/update instead of data
  if (args.create && typeof args.create === 'object' && args.create.companyId == null) {
    args.create = { ...args.create, companyId };
  }
  return args;
}

/** Entrada de auditoría pendiente de volcar. */
type PendingAuditEntry = {
  entityType: string;
  entityId: number;
  action: string;
  changes?: unknown;
  companyId?: number;
  userId?: number;
  ipAddress?: string;
  userAgent?: string;
};

const AUDIT_FLUSH_INTERVAL_MS = Number(process.env['AUDIT_FLUSH_INTERVAL_MS']) > 0
  ? Number(process.env['AUDIT_FLUSH_INTERVAL_MS'])
  : 1_000;

const AUDIT_FLUSH_MAX_BUFFER = Number(process.env['AUDIT_FLUSH_MAX_BUFFER']) > 0
  ? Number(process.env['AUDIT_FLUSH_MAX_BUFFER'])
  : 200;

/** Tope duro del buffer: ante una tormenta de escrituras se descartan las más
 *  antiguas antes que dejar crecer la memoria sin límite. */
const AUDIT_BUFFER_HARD_LIMIT = AUDIT_FLUSH_MAX_BUFFER * 20;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly tenantLogger = new Logger('PrismaTenant');
  private readonly auditLogger = new Logger('PrismaAudit');
  private readonly capLogger = new Logger('PrismaRowCap');
  private readonly rowCap = resolveRowCap();
  private readonly recortes = new ContadorDeRecortes();

  /**
   * Buffer de auditoría. Antes se emitía un INSERT por cada escritura, lo que
   * duplicaba el volumen de escritura del ERP; ahora se agrupan en `createMany`
   * por intervalo o por tamaño, y se vuelcan también al apagar.
   */
  private readonly auditBuffer = new AuditBuffer<PendingAuditEntry>({
    maxBuffer: AUDIT_FLUSH_MAX_BUFFER,
    intervalMs: AUDIT_FLUSH_INTERVAL_MS,
    hardLimit: AUDIT_BUFFER_HARD_LIMIT,
    flush: async (batch) => {
      await this.auditLog.createMany({
        data: batch.map((entry) => ({
          entityType: entry.entityType,
          entityId: entry.entityId,
          action: entry.action,
          changes: entry.changes as any,
          companyId: entry.companyId,
          userId: entry.userId,
          ipAddress: entry.ipAddress,
          userAgent: entry.userAgent,
        })),
      });
    },
    onDrop: (total) => {
      if (total % 500 === 1) {
        this.auditLogger.warn(`Buffer de auditoría saturado; se descartaron ${total} entradas`);
      }
    },
    onError: (error, size) => {
      // La auditoría siempre fue best-effort; un fallo aquí no debe tumbar la
      // petición que la originó, pero sí debe quedar registrado.
      this.auditLogger.warn(
        `No se pudo volcar un lote de ${size} entradas de auditoría: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    },
  });

  constructor(private readonly realtimeGateway: RealtimeGateway) {
    super({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });

    // ── Tope de filas para `findMany` sin `take` ──────────────────
    // Va el primero para que el `take` viaje ya puesto por el resto de la
    // cadena. Ver `row-cap.ts` para el porqué del tope y del aviso.
    this.$use((params, next) =>
      runWithRowCap(params, next, this.rowCap, (recorte) => this.registrarRecorte(recorte)),
    );

    // ── Soft-delete middleware: convert delete → update deletedAt ──
    this.$use(async (params, next) => {
      if (params.model && SOFT_DELETE_MODELS.has(params.model)) {
        if (params.action === 'delete') {
          params.action = 'update';
          params.args['data'] = { deletedAt: new Date() };
        }
        if (params.action === 'deleteMany') {
          params.action = 'updateMany';
          if (params.args['data']) {
            params.args['data']['deletedAt'] = new Date();
          } else {
            params.args['data'] = { deletedAt: new Date() };
          }
        }
        // Auto-filter soft-deleted records on reads
        // Las sumas también: sin `aggregate` y `groupBy`, lo borrado desaparecía de la lista y seguía en el total.
        if (['findFirst', 'findMany', 'count', 'aggregate', 'groupBy'].includes(params.action)) {
          if (!params.args) params.args = {};
          if (!params.args['where']) params.args['where'] = {};
          if (params.args['where']['deletedAt'] === undefined) {
            params.args['where']['deletedAt'] = null;
          }
        }
        if (params.action === 'findUnique' || params.action === 'findUniqueOrThrow') {
          params.action = 'findFirst';
          if (!params.args) params.args = {};
          if (!params.args['where']) params.args['where'] = {};
          if (params.args['where']['deletedAt'] === undefined) {
            params.args['where']['deletedAt'] = null;
          }
        }
      }
      return next(params);
    });

    // ── Tenant isolation middleware (fail-closed) ──
    this.$use(async (params, next) => {
      if (!params.model || !TENANT_SCOPED_MODELS.has(params.model)) {
        return next(params);
      }

      const store = getTenantStore();
      // Outside HTTP / explicit bypass (cron, seed): do not auto-scope.
      if (!store || store.bypass) {
        return next(params);
      }

      const companyId =
        store.companyId != null && Number.isFinite(Number(store.companyId))
          ? Number(store.companyId)
          : null;

      if (companyId == null && process.env.NODE_ENV !== 'production') {
        this.tenantLogger.debug(
          `Tenant deny-all applied to ${params.model}.${params.action} (no company context)`,
        );
      }

      return runWithTenantScope(params, companyId, (planned) =>
        next({ ...params, action: planned.action as typeof params.action, args: planned.args }),
      );
    });

    // ── Realtime + Audit middleware ──
    this.$use(async (params, next) => {
      const result = await next(params);

      const writeActions = new Set([
        'create', 'update', 'delete', 'upsert',
        'createMany', 'updateMany', 'deleteMany',
      ]);

      if (params.model && writeActions.has(params.action)) {
        const store = getTenantStore();
        const broadcastCompanyId =
          store?.companyId && store.companyId > 0 ? store.companyId : null;
        // Quién la hizo: sin persona detrás (cron de sincronización, seed) no hay autor.
        const autorId = store?.userId != null && store.userId > 0 ? store.userId : undefined;

        // Realtime broadcast. Acotado a la empresa cuando hay contexto de
        // tenant: un `emit` global filtraría a cada cliente conectado la
        // actividad de escritura de todas las demás empresas, y además obliga
        // a todos los paneles a refrescar ante cualquier escritura ajena.
        const payload = {
          model: params.model,
          action: params.action,
          timestamp: new Date().toISOString(),
        };
        // El volcado de auditoría es una escritura que genera este mismo
        // middleware; difundirla es ruido puro (ningún cliente la escucha) y
        // realimenta el tráfico de sockets.
        if (params.model === 'AuditLog') {
          return result;
        }
        // La sincronización de CT e INTEGRA sin autor ni se avisa ni se audita (ver SYNC_SIN_AUTOR).
        const { avisar, auditar } = decidirEscritura(
          params.model,
          params.action,
          params.args,
          result,
          autorId,
        );
        if (avisar) {
          if (broadcastCompanyId) {
            this.realtimeGateway.emitToCompany(broadcastCompanyId, 'entity:updated', payload);
          } else {
            // Sin contexto de tenant (cron, seed, arranque) no hay sala a la que
            // acotar; se mantiene la difusión global de solo metadatos.
            this.realtimeGateway.emit('entity:updated', payload);
          }
        }

        // Audit log (best-effort, async, non-blocking)
        if (auditar) {
          const entityId = result?.id ?? 0;
          const actionMap: Record<string, string> = {
            create: 'CREATE', update: 'UPDATE', delete: 'DELETE',
            upsert: 'UPSERT', createMany: 'BULK_CREATE',
            updateMany: 'BULK_UPDATE', deleteMany: 'BULK_DELETE',
          };

          const changes = sinTextoPrivado(params.model, buildAuditChanges(params.action, params.args, result));

          this.auditBuffer.add({
            entityType: params.model,
            entityId: typeof entityId === 'number' ? entityId : 0,
            action: actionMap[params.action] || params.action,
            changes,
            companyId: broadcastCompanyId ?? undefined,
            // Sin autor, el registro de auditoría dice qué cambió pero no quién.
            userId: autorId,
            ipAddress: store?.ipAddress ?? undefined,
            userAgent: store?.userAgent ?? undefined,
          });
        }
      }

      return result;
    });
  }

  /**
   * Recortar en silencio daría respuestas incompletas que nadie sabría
   * interpretar. Esta consulta es la que necesita paginación de verdad.
   */
  private registrarRecorte({ modelo, tope, filtro }: Recorte) {
    this.capLogger.warn(
      `Consulta sin paginar recortada al tope de ${tope} filas: ` +
        `modelo=${modelo} filtro=${filtro.join(',') || 'ninguno'}. Necesita paginación.`,
    );

    const veces = this.recortes.anotar(`${modelo}|${filtro.join(',')}`);
    if (veces === null) return;
    const store = getTenantStore();
    // Sin empresa propia: es un dato técnico, no un cambio de una empresa. Si el volcado corre dentro
    // de una petición, el filtro de empresa le pone la suya; por eso se busca por `entityType`.
    this.auditBuffer.add({
      entityType: ENTIDAD_RECORTE,
      entityId: 0,
      action: ACCION_RECORTE,
      changes: { modelo, tope, filtro, veces },
      userId: store?.userId != null && store.userId > 0 ? store.userId : undefined,
    });
  }

  async onModuleInit() {
    await this['$connect']();
  }

  async onModuleDestroy() {
    // Volcar antes de cerrar la conexión: si no, el último lote se pierde.
    await this.auditBuffer.flush();
    await this['$disconnect']();
  }
}
