/**
 * Matriz Core · Clientes por encargado (API). Espejo de apps/web/lib/client-sectors.ts.
 */

export type ClientSectorCode = 'PROYECTO' | 'CORPORATIVO' | 'COMERCIAL';

export const ALL_CLIENT_SECTORS: ClientSectorCode[] = ['PROYECTO', 'CORPORATIVO', 'COMERCIAL'];

const ORG_EMAILS = {
  ceo: 'gerencia@nexara.com.mx',
  developer: 'developer@nexara.com.mx',
  david: 'operaciones@nexara.com.mx',
  luis: 'direccion.operaciones@nexara.com.mx',
  antonio: 'jose.ramirez@nexara.com.mx',
  daniela: 'daniela.hernandez@nexara.com.mx',
  monica: 'soluciones@nexara.com.mx',
  josue: 'infraestructura@nexara.com.mx',
} as const;

function norm(email?: string | null): string {
  return String(email || '')
    .trim()
    .toLowerCase();
}

const SECTOR_MATRIX: Record<string, ClientSectorCode[]> = {
  [ORG_EMAILS.ceo]: ALL_CLIENT_SECTORS,
  [ORG_EMAILS.developer]: ALL_CLIENT_SECTORS,
  [ORG_EMAILS.antonio]: ALL_CLIENT_SECTORS,
  [ORG_EMAILS.luis]: ['CORPORATIVO'],
  [ORG_EMAILS.david]: ['PROYECTO', 'COMERCIAL'],
  [ORG_EMAILS.josue]: ['PROYECTO', 'COMERCIAL'],
  [ORG_EMAILS.monica]: ['PROYECTO', 'CORPORATIVO', 'COMERCIAL'],
  [ORG_EMAILS.daniela]: ['COMERCIAL'],
};

export function clientSectorsForEmail(email?: string | null): ClientSectorCode[] {
  const e = norm(email);
  if (!e) return [];
  return SECTOR_MATRIX[e] ? [...SECTOR_MATRIX[e]] : [];
}

/**
 * Sectores por rol cuando la persona no está en la matriz de correos.
 * El correo del encargado gana (`clientSectorsForActor`): Luis sigue en corporativo
 * y Daniela en comercial aunque el rol, por sí solo, abra más.
 */
const ROLE_SECTORS: Record<string, ClientSectorCode[]> = {
  ceo: ALL_CLIENT_SECTORS,
  dir_admin: ALL_CLIENT_SECTORS,
  dir_operaciones: ALL_CLIENT_SECTORS,
  coord_admin: ALL_CLIENT_SECTORS,
  coord_operaciones: ALL_CLIENT_SECTORS,
  coord_ventas: ALL_CLIENT_SECTORS,
  arquitecto: ALL_CLIENT_SECTORS,
  enc_soporte: ALL_CLIENT_SECTORS,
  administrativo: ['COMERCIAL'],
  contabilidad: ['COMERCIAL'],
  rh: ['COMERCIAL'],
};

export function clientSectorsForRole(roleKey?: string | null): ClientSectorCode[] {
  const role = String(roleKey || '').trim().toLowerCase();
  return ROLE_SECTORS[role] ? [...ROLE_SECTORS[role]] : [];
}

export function clientSectorsForActor(actor?: { email?: string | null; roleKey?: string | null } | null): ClientSectorCode[] {
  const byEmail = clientSectorsForEmail(actor?.email);
  if (byEmail.length) return byEmail;
  return clientSectorsForRole(actor?.roleKey);
}

export function canSeeClientesModule(email?: string | null): boolean {
  return clientSectorsForEmail(email).length > 0;
}

export function canAccessClientPadron(actor?: { email?: string | null; roleKey?: string | null } | null): boolean {
  return clientSectorsForActor(actor).length > 0;
}

export function isClientSector(value: unknown): value is ClientSectorCode {
  return typeof value === 'string' && ALL_CLIENT_SECTORS.includes(value as ClientSectorCode);
}

export function needsOpsProvision(sectors: ClientSectorCode[]): boolean {
  return sectors.includes('PROYECTO') || sectors.includes('CORPORATIVO');
}

/**
 * Tipos de un cliente: puede ser de proyecto, corporativo y comercial a la vez.
 * La membresía vive en `sales_client_sectors`; `tipo` es el principal (con el que nació)
 * y cuenta aunque la fila de membresía falte (altas viejas que no la escribían).
 */
export function sectoresDelCliente(
  client?: { tipo?: string | null; sectors?: Array<{ sector: string }> | null } | null,
): ClientSectorCode[] {
  const out: ClientSectorCode[] = [];
  for (const valor of [client?.tipo, ...(client?.sectors ?? []).map((s) => s.sector)]) {
    if (isClientSector(valor) && !out.includes(valor)) out.push(valor);
  }
  return out;
}

/**
 * Las secciones en las que de verdad está un cliente de operación (Adam, 22-12-2026): de servicio solo si tiene su ficha
 * en Servicios sin archivar; de proyecto, también si tiene proyectos aunque le falte la marca en el padrón.
 */
export function seccionesDelPadron(
  fichas: Array<{ tipo?: string | null; sectors?: Array<{ sector: string }> | null }> | null | undefined,
  x: { servicio?: { archivadoEn: Date | null } | null; conProyecto?: boolean },
): ClientSectorCode[] {
  const s = new Set<ClientSectorCode>((fichas ?? []).flatMap((f) => sectoresDelCliente(f)).filter((t) => t !== 'CORPORATIVO'));
  if (x.conProyecto) s.add('PROYECTO');
  if (x.servicio && !x.servicio.archivadoEn) s.add('CORPORATIVO');
  return ALL_CLIENT_SECTORS.filter((t) => s.has(t));
}

/**
 * Filtro de Prisma para «clientes de este tipo»: por membresía o por tipo principal.
 * Va dentro de `AND` para no chocar con otro `OR` del mismo `where`.
 */
export function filtroPorSector(sector: ClientSectorCode) {
  // De servicio es quien está en Servicios (Adam, 22-12-2026), no quien lleva la marca en el padrón: la misma lista que
  // `/erp/servicios`. La usan los selectores de actividades de la web y de las apps instaladas.
  if (sector === 'CORPORATIVO') return { serviceClient: { is: { servicioCliente: { is: { archivadoEn: null } } } } };
  const porTipo: Array<Record<string, unknown>> = [{ tipo: sector }, { sectors: { some: { sector } } }];
  // Un cliente con proyectos es de proyecto aunque la marca no se le haya sumado (quien abrió
  // el proyecto solo llevaba comerciales: `marcarClienteDeProyecto` no lo destapa). Es la
  // misma regla que `cargarSituaciones` para actuales y anteriores.
  if (sector === 'PROYECTO') porTipo.push({ serviceClient: { operationalProjects: { some: { deletedAt: null } } } });
  return { OR: porTipo };
}

/** El nombre como se guarda y se compara: sin espacios de más al inicio, al final ni en medio. */
export function nombreClienteLimpio(nombre?: string | null): string {
  return String(nombre || '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Nombres que no son un cliente sino un hueco («N/a», «Varios», «Sin cliente», «A quien
 * corresponda»): en producción entraron así al padrón. Las altas nuevas los rechazan; si el
 * cliente ya existe (historial «A QUIEN CORRESPONDA»), createClient lo reutiliza.
 */
const RELLENO = new Set([
  'na', 'n a', 'no aplica', 'ninguno', 'ninguna', 'nada', 'varios', 'varias', 'general', 'otro', 'otros',
  'cliente', 'cliente nuevo', 'sin cliente', 'sin nombre', 'pendiente', 'por definir', 'por confirmar',
  'desconocido', 'prueba', 'test', 'x', 'xx', 'xxx', 'nn', 's n', 'sn', 'a quien corresponda', 'quien corresponda', 'aqc', 'publico en general', 'cliente general'
]);

export function esNombreDeRelleno(nombre?: string | null): boolean {
  const n = nombreClienteLimpio(nombre)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
  return !n || n.length < 2 || RELLENO.has(n);
}