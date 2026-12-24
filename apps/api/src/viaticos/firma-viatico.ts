/**
 * La cadena de un viático con sus personas ya leídas: lo que necesitan las reglas de `autorizan-viaticos.ts`. Un solo
 * lugar para la decisión, la lista, la mesa de viáticos y «Te toca decidir».
 */
import type { ApprovalStep } from '../common/rbac/approval-policy.js';
import { buildApprovalChain } from '../common/rbac/hierarchical-approval.js';
import { esDestinatarioFinanzas } from '../common/finance-notification-recipient.js';
import type { ReglasAprobacionService } from '../parametros/reglas-aprobacion.service.js';
import {
  CADENA_ASIGNADO_POR_ADMIN,
  conArquitecto,
  esAsignadoPorAdministracion,
  firmaPosible,
  loCubreDireccion,
  pasoVigente,
  rolDelTurno,
  type FirmaPosible,
  type PasoDeFirma,
  type PersonasDelViatico,
  type ViaticoPorFirmar,
} from './autorizan-viaticos.js';

type ViaticoLeido = ViaticoPorFirmar & {
  companyId?: number | null;
  fechaSolicitud?: Date | string | null;
  montoSolicitado?: unknown;
  approvalTrail?: unknown;
  /** De qué proyecto es: con su arquitecto, él firma primero. Quien lea viáticos con `select` tiene que traer los tres. */
  destino?: string | null;
  proyectoId?: number | null;
  actividadId?: number | null;
  /** Si ya vienen con el viático no se vuelven a consultar. */
  User?: { roleKey?: string | null } | null;
  asignadoPor?: { roleKey?: string | null } | null;
};

export type FirmasDelViatico = {
  chain: PasoDeFirma[];
  /** La cadena salió de una regla guardada (o es la fija de lo que asigna la administración); si no, es la de fábrica. */
  origen: 'reglas' | 'fabrica';
  personas: PersonasDelViatico;
};

const monto = (v: unknown): number => {
  if (v && typeof v === 'object' && 'toNumber' in v) return (v as { toNumber: () => number }).toNumber();
  return Number(v) || 0;
};

/** Consultas ya hechas en la misma petición: una lista de 200 viáticos no pregunta 200 veces lo mismo. */
export type MemoriaDeFirmas = Map<string, Promise<unknown>>;

async function recordar<T>(memoria: MemoriaDeFirmas | undefined, clave: string, leer: () => Promise<T>): Promise<T> {
  if (!memoria) return leer();
  if (!memoria.has(clave)) memoria.set(clave, leer());
  return memoria.get(clave) as Promise<T>;
}

/**
 * El arquitecto que lleva el proyecto del viático (su responsable, activo y de la empresa). `null` si no hay proyecto o lo
 * lleva alguien de otro puesto. El viático viejo, sin destino, toma el proyecto de su actividad.
 */
export async function arquitectoDelProyecto(
  prisma: any,
  v: Pick<ViaticoLeido, 'destino' | 'proyectoId' | 'actividadId'>,
  empresa: number | null | undefined,
  memoria?: MemoriaDeFirmas,
): Promise<{ id: number; nombre: string | null } | null> {
  if (!empresa || (v.destino && v.destino !== 'PROYECTO')) return null;
  let proyectoId = v.proyectoId ?? null;
  if (!proyectoId && v.actividadId && typeof prisma?.activity?.findFirst === 'function') {
    const act = await recordar(memoria, `actividad:${empresa}:${v.actividadId}`, () =>
      prisma.activity.findFirst({ where: { id: v.actividadId, companyId: empresa }, select: { projectId: true } }) as Promise<{ projectId?: number | null } | null>,
    );
    proyectoId = act?.projectId ?? null;
  }
  if (!proyectoId || typeof prisma?.operationalProject?.findFirst !== 'function') return null;
  const proyecto = await recordar(memoria, `proyecto:${empresa}:${proyectoId}`, () =>
    prisma.operationalProject.findFirst({
      where: { id: proyectoId, companyId: empresa },
      select: {
        responsable: {
          select: { id: true, nombre: true, roleKey: true, isActive: true, companyMemberships: { where: { companyId: empresa }, select: { companyId: true }, take: 1 } },
        },
      },
    }) as Promise<{ responsable?: { id: number; nombre?: string | null; roleKey?: string | null; isActive?: boolean; companyMemberships?: unknown[] } | null } | null>,
  );
  const r = proyecto?.responsable;
  if (!r || r.roleKey !== 'arquitecto' || !r.isActive || !r.companyMemberships?.length) return null;
  return { id: r.id, nombre: r.nombre ?? null };
}

export async function firmasDeViatico(
  prisma: any,
  reglas: ReglasAprobacionService | undefined,
  v: ViaticoLeido,
  companyId?: number | null,
  memoria?: MemoriaDeFirmas,
): Promise<FirmasDelViatico> {
  const empresa = v.companyId ?? companyId ?? null;
  const rolDe = async (id: number | null | undefined, leido: { roleKey?: string | null } | null | undefined): Promise<string | null> => {
    if (leido && 'roleKey' in leido) return leido.roleKey ?? null;
    if (id == null || typeof prisma?.user?.findUnique !== 'function') return null;
    const u = await recordar(memoria, `rol:${id}`, () =>
      prisma.user.findUnique({ where: { id: Number(id) }, select: { roleKey: true } }) as Promise<{ roleKey?: string | null } | null>,
    );
    return u?.roleKey ?? null;
  };
  const [rolDelBeneficiario, rolDeQuienAsigno] = await Promise.all([rolDe(v.usuarioId, v.User), rolDe(v.asignadoPorId, v.asignadoPor)]);

  const total = monto(v.montoSolicitado);
  const fecha = v.fechaSolicitud ? new Date(v.fechaSolicitud) : null;
  let chain: PasoDeFirma[];
  let origen: 'reglas' | 'fabrica';
  if (esAsignadoPorAdministracion(v, rolDeQuienAsigno)) {
    chain = CADENA_ASIGNADO_POR_ADMIN.map((p) => ({ ...p })) as ApprovalStep[];
    origen = 'reglas';
  } else if (reglas) {
    ({ chain, origen } = await reglas.cadena('viaticos', total, empresa, fecha));
  } else {
    chain = buildApprovalChain('viaticos', total);
    origen = 'fabrica';
  }

  chain = conArquitecto(chain, v, await arquitectoDelProyecto(prisma, v, empresa, memoria));

  const rolDelPaso = chain[pasoVigente(chain, v.approvalStep)]?.role;
  let hayOtroDelPuesto = false;
  if (rolDelPaso && rolDelPaso === rolDelBeneficiario && empresa && typeof prisma?.user?.findMany === 'function') {
    const gente = await recordar(memoria, `puesto:${empresa}:${rolDelPaso}`, () =>
      prisma.user.findMany({
        where: { roleKey: rolDelPaso, isActive: true, companyMemberships: { some: { companyId: empresa } } },
        select: { id: true, email: true, puesto: true },
      }) as Promise<Array<{ id: number; email?: string | null; puesto?: string | null }>>,
    );
    hayOtroDelPuesto = gente.some((u) => u.id !== Number(v.usuarioId) && esDestinatarioFinanzas(u));
  }
  return { chain, origen, personas: { rolDelBeneficiario, rolDeQuienAsigno, hayOtroDelPuesto } };
}

export async function firmaDe(
  prisma: any,
  reglas: ReglasAprobacionService | undefined,
  v: ViaticoLeido,
  actor: any,
  companyId?: number | null,
  memoria?: MemoriaDeFirmas,
): Promise<FirmaPosible & { espera: string }> {
  const { chain, personas } = await firmasDeViatico(prisma, reglas, v, companyId, memoria);
  return { ...firmaPosible(chain, v, actor, personas), espera: aQuienEspera(chain, v, personas) };
}

/** Con quién está, dicho para la pantalla: «Project manager», «Dirección» o el nombre del arquitecto. */
export function aQuienEspera(chain: readonly PasoDeFirma[], v: ViaticoPorFirmar, personas: PersonasDelViatico): string {
  if (loCubreDireccion(chain, v.approvalStep ?? 0, v, personas)) return 'Dirección';
  const paso = chain[pasoVigente(chain, v.approvalStep)];
  return !paso || paso.role === 'ceo' ? 'Dirección' : paso.label;
}

export type TurnoDeFirma = { rol: string; personaId?: number };

/** A quién le toca ahora, y a quién se avisa: un puesto o, con `personaId`, esa persona. */
export async function turnoDe(
  prisma: any,
  reglas: ReglasAprobacionService | undefined,
  v: ViaticoLeido,
  companyId?: number | null,
): Promise<TurnoDeFirma | null> {
  const { chain, personas } = await firmasDeViatico(prisma, reglas, v, companyId);
  const rol = rolDelTurno(chain, v.approvalStep ?? 0, v, personas);
  if (!rol) return null;
  const personaId = chain[pasoVigente(chain, v.approvalStep)]?.personaId;
  return { rol, ...(personaId ? { personaId } : {}) };
}
