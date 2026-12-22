/**
 * Cada actividad usa los clientes de su sección (Adam, 22-12-2026: «las actividades deben estar casadas con la base de
 * datos de los clientes de su sección, es decir, no pueden tomar clientes que no sean de la sección indicada»).
 *
 * - Servicios: quien tiene su ficha en Servicios, sin archivar.
 * - Proyectos: quien tiene un proyecto o está en el padrón como de proyecto.
 * - Comercial: quien está en el padrón como comercial o ya es cliente final de Operativo.
 *
 * Un cliente puede estar en varias. La regla vive aquí, en el alta, la edición y «Ligar», porque las apps instaladas
 * mandan lo que ya sabían mandar: lo que no cabe se rechaza diciendo dónde está ese cliente y qué hacer.
 */
import { BadRequestException } from '@nestjs/common';
import { tipoPorClave, type AreaClave } from './tipos-actividad.js';

export type SeccionConClientes = Exclude<AreaClave, 'operativo'>;

export type SeccionesDelCliente = {
  id: number;
  nombre: string;
  servicios: boolean;
  proyectos: boolean;
  comercial: boolean;
  /** Proyectos abiertos (ni terminados ni cancelados). */
  proyectosVigentes: number[];
};

type Ficha = {
  id: number;
  name: string;
  servicioCliente?: { archivadoEn: Date | null } | null;
  salesClients?: Array<{ id: number; name: string | null; tipo: string | null; sectors?: Array<{ sector: string }> }>;
  operationalProjects?: Array<{ id: number; status: string }>;
};
type Db = {
  serviceClient: { findFirst(args: unknown): Promise<Ficha | null> };
  clienteFinal: { findFirst(args: unknown): Promise<{ id: number } | null> };
};

/** En qué secciones está un cliente de operación; null si no existe en la empresa. */
export async function seccionesDelCliente(db: unknown, clientId: number, companyId: number): Promise<SeccionesDelCliente | null> {
  const c = await (db as Db).serviceClient.findFirst({
    where: { id: clientId, companyId },
    select: {
      id: true,
      name: true,
      servicioCliente: { select: { archivadoEn: true } },
      salesClients: { select: { id: true, name: true, tipo: true, sectors: { select: { sector: true } } } },
      operationalProjects: { where: { deletedAt: null }, select: { id: true, status: true } },
    },
  });
  if (!c) return null;
  const fichas = c.salesClients ?? [];
  const es = (tipo: string) => fichas.some((f) => f.tipo === tipo || (f.sectors ?? []).some((s) => s.sector === tipo));
  const proyectos = c.operationalProjects ?? [];
  const comercial =
    es('COMERCIAL') ||
    (fichas.length > 0 &&
      Boolean(await (db as Db).clienteFinal.findFirst({ where: { companyId, origenSalesClientId: { in: fichas.map((f) => f.id) }, archivadoAt: null }, select: { id: true } })));
  return {
    id: c.id,
    nombre: fichas[0]?.name?.trim() || c.name,
    servicios: Boolean(c.servicioCliente && !c.servicioCliente.archivadoEn),
    proyectos: es('PROYECTO') || proyectos.length > 0,
    comercial,
    proyectosVigentes: proyectos.filter((p) => p.status !== 'COMPLETED' && p.status !== 'CANCELLED').map((p) => p.id),
  };
}

/** La sección que indica la actividad: su tipo del catálogo o, en las apps de antes, su clase. null: no lo dice. */
export function seccionIndicada(a: { tipoClave?: string | null; coreKind?: string | null; ticketType?: string | null }): SeccionConClientes | null {
  const area = tipoPorClave(a.tipoClave)?.area;
  if (area && area !== 'operativo') return area;
  if (a.coreKind === 'servicio') return 'servicios';
  if (a.coreKind === 'proyecto' || a.coreKind === 'obra') return 'proyectos';
  if (!a.coreKind && ['PREVENTIVO', 'CORRECTIVO', 'EMERGENCIA'].includes(a.ticketType ?? '')) return 'servicios';
  return null;
}

/** «es cliente de Proyectos», «es cliente de Servicios y comercial». */
export function dondeEsta(s: Pick<SeccionesDelCliente, SeccionConClientes>): string {
  const en = [s.proyectos ? 'de Proyectos' : null, s.servicios ? 'de Servicios' : null, s.comercial ? 'comercial' : null].filter(Boolean);
  if (!en.length) return 'no está en ninguna sección';
  return `es cliente ${en.length > 1 ? `${en.slice(0, -1).join(', ')} y ${en[en.length - 1]}` : en[0]}`;
}

const otraSeccion = (s: Pick<SeccionesDelCliente, SeccionConClientes>): string | null =>
  s.proyectos ? 'Proyectos' : s.servicios ? 'Servicios' : s.comercial ? 'Comercial' : null;

/** Por qué ese cliente no va en esa sección y qué hacer; null si sí va. */
export function porQueNoVa(seccion: SeccionConClientes, s: SeccionesDelCliente): string | null {
  if (s[seccion]) return null;
  const cambia = otraSeccion(s) ? ` o cambia la actividad a ${otraSeccion(s)}` : '';
  if (seccion === 'servicios') {
    return `«${s.nombre}» no está en Servicios: ${dondeEsta(s)}. Elige un cliente de Servicios${cambia}. Si también le van a dar servicio, primero dalo de alta en Servicios.`;
  }
  if (seccion === 'proyectos') {
    return `«${s.nombre}» no está en Proyectos: ${dondeEsta(s)}. Elige un proyecto${cambia}. Si le van a hacer un proyecto, primero créalo en Proyectos.`;
  }
  return `«${s.nombre}» no es cliente comercial: ${dondeEsta(s)}. Elige un cliente comercial${cambia}.`;
}

export type LugarDelCliente =
  | { queda: 'cliente' }
  /** Es de un proyecto y solo tiene uno abierto: la actividad va en él. */
  | { queda: 'proyecto'; projectId: number }
  /** Es comercial: va con su cliente final, no con el de operación. */
  | { queda: 'comercial' };

/**
 * Dónde queda una actividad nueva que trae cliente y no trae proyecto. Rechaza al cliente de otra sección. Si la
 * actividad no dice su sección (una tarea o una administrativa), la da el cliente.
 */
export function lugarDelCliente(
  a: { tipoClave?: string | null; coreKind?: string | null; ticketType?: string | null; /** Quitaron el proyecto a propósito. */ sinProyecto?: boolean },
  s: SeccionesDelCliente,
): LugarDelCliente {
  const seccion = seccionIndicada(a);
  if (seccion) {
    const motivo = porQueNoVa(seccion, s);
    if (motivo) throw new BadRequestException(motivo);
  } else if (!s.servicios && !s.proyectos && !s.comercial) {
    throw new BadRequestException(`«${s.nombre}» no está en Servicios, en Proyectos ni entre los clientes comerciales. Elige otro cliente o dalo de alta en la sección que le toca.`);
  }
  if (seccion === 'comercial' || (!seccion && s.comercial && (a.coreKind === 'comercial' || (!s.servicios && !s.proyectos)))) return { queda: 'comercial' };
  if (seccion === 'servicios' || (!seccion && s.servicios)) return { queda: 'cliente' };
  if (!a.sinProyecto && s.proyectosVigentes.length === 1) return { queda: 'proyecto', projectId: s.proyectosVigentes[0]! };
  return { queda: 'cliente' };
}
