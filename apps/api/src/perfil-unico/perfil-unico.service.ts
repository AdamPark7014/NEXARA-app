import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ACTIVITY_STATUS, normalizeActivityStatus, statusVariants } from '../activities/activity-status.js';
import { alcanzaA, type Alcanzador } from '../me/equipo-alcance.js';
import { PanelGastosService } from '../viaticos/panel-gastos.service.js';
import { ToolRequestsService } from '../tool-requests/tool-requests.service.js';
import { DesempenoService } from '../desempeno/desempeno.service.js';
import { grupoDeRol } from '../desempeno/desempeno-reglas.js';
import { armarPerfilUnico, type ActividadCruda, type DatosPerfil, type PartePerfil, type PerfilUnico } from './perfil-unico.js';

/** Lo que todavía corre plazo: sin entregar ni cerrar (la misma lista que los recordatorios de la jornada). */
const ABIERTAS = [ACTIVITY_STATUS.PENDIENTE, ACTIVITY_STATUS.ASIGNADA, ACTIVITY_STATUS.EN_PROCESO, ACTIVITY_STATUS.RECHAZADA].flatMap((s) =>
  statusVariants(s),
);

/** Tope de actividades abiertas que se leen para el resumen: nadie trae más, y si las trae el conteo ya dice bastante. */
const TOPE_ACTIVIDADES = 200;

/** Quien abre el expediente de otra persona: la misma lista que `canAccessHrManagement` de la web. */
const ABREN_EXPEDIENTE: ReadonlySet<string> = new Set([ROLES.RH, ROLES.CEO, ROLES.DIR_ADMIN, ROLES.COORD_ADMIN]);

type PersonaCorta = { id: number; nombre: string; avatarUrl: string | null };
export type FichaDePersona = PersonaCorta & {
  email: string;
  puesto: string | null;
  area: string | null;
  activa: boolean;
  soyYo: boolean;
  jefe: PersonaCorta | null;
  equipo: PersonaCorta[];
  puede: { actividades: boolean; asistencia: boolean; desempeno: boolean; expediente: boolean };
};

/**
 * Perfil único de instaladores y soporte (punto 6.6). Junta en una respuesta lo que ya calcula cada módulo:
 * actividades abiertas, viáticos por comprobar, vehículo, herramienta prestada, kit y rendimiento.
 * Cada quien ve el suyo; el de otra persona, quien la alcanza (misma regla que la pizarra, `equipo-alcance.ts`).
 */
@Injectable()
export class PerfilUnicoService {
  private readonly logger = new Logger(PerfilUnicoService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly viaticos: PanelGastosService,
    private readonly herramientas: ToolRequestsService,
    private readonly desempeno: DesempenoService,
  ) {}

  async mio(viewer: Alcanzador, companyId: number | null): Promise<PerfilUnico> {
    return this.leer(requireCompanyId(companyId), viewer.id);
  }

  async de(viewer: Alcanzador, companyId: number | null, userId: number): Promise<PerfilUnico> {
    const cid = requireCompanyId(companyId);
    if (userId !== viewer.id) {
      const personas = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, email: true, managerId: true },
      });
      if (!personas.some((p) => p.id === userId)) throw new NotFoundException('Esa persona no existe');
      if (!alcanzaA(viewer, personas, userId)) {
        throw new ForbiddenException('Solo ves el perfil de la gente a tu cargo.');
      }
    }
    return this.leer(cid, userId);
  }

  /** Quién es, su contacto, su jefe y su gente: para todo el personal de la empresa. El trabajo de la persona, solo a quien la alcanza. */
  async ficha(viewer: Alcanzador, companyId: number | null, userId: number): Promise<FichaDePersona> {
    const cid = requireCompanyId(companyId);
    const persona = await this.prisma.user.findFirst({
      where: { id: userId, companyMemberships: { some: { companyId: cid } } },
      select: {
        id: true, nombre: true, email: true, puesto: true, avatarUrl: true, isActive: true,
        managerId: true,
        department: { select: { nombre: true } },
      },
    });
    if (!persona) throw new NotFoundException('Esa persona no existe');
    const activas = await this.prisma.user.findMany({
      where: { isActive: true, companyMemberships: { some: { companyId: cid } } },
      select: { id: true, email: true, managerId: true, nombre: true, avatarUrl: true },
      orderBy: { nombre: 'asc' },
    });
    const alcanza = persona.isActive && alcanzaA(viewer, activas, userId);
    const jefe = activas.find((p) => p.id === persona.managerId);
    return {
      id: persona.id,
      nombre: persona.nombre,
      email: persona.email,
      puesto: persona.puesto?.trim() || null,
      area: persona.department?.nombre ?? null,
      avatarUrl: persona.avatarUrl ?? null,
      activa: persona.isActive,
      soyYo: userId === viewer.id,
      jefe: jefe ? { id: jefe.id, nombre: jefe.nombre, avatarUrl: jefe.avatarUrl ?? null } : null,
      equipo: activas
        .filter((p) => p.managerId === userId)
        .map((p) => ({ id: p.id, nombre: p.nombre, avatarUrl: p.avatarUrl ?? null })),
      puede: { actividades: alcanza, asistencia: alcanza, desempeno: alcanza, expediente: userId !== viewer.id && (viewer.isSuperAdmin === true || ABREN_EXPEDIENTE.has(viewer.roleKey ?? '')) },
    };
  }

  private async leer(companyId: number, userId: number): Promise<PerfilUnico> {
    const persona = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, companyMemberships: { some: { companyId } } },
      select: { id: true, nombre: true, puesto: true, avatarUrl: true, email: true, roleKey: true },
    });
    if (!persona) throw new NotFoundException('Esa persona no existe');

    // Un módulo caído no tumba el perfil: su parte queda «sin leer» y lo demás sale.
    const intento = async <T>(parte: PartePerfil, leer: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await leer();
      } catch (error) {
        this.logger.warn(`Perfil único de ${userId}: no se pudo leer ${parte} (${(error as Error)?.message ?? error})`);
        return undefined;
      }
    };

    const [actividades, panel, asignado, prestadas, kit, rendimiento] = await Promise.all([
      intento('actividades', () =>
        this.prisma.activity.findMany({
          where: {
            companyId,
            deletedAt: null,
            estatus: { in: ABIERTAS },
            OR: [{ responsableId: userId }, { assignees: { some: { userId, retiradoAt: null } } }],
          } satisfies Prisma.ActivityWhereInput,
          select: {
            id: true,
            anNumber: true,
            titulo: true,
            estatus: true,
            fechaEntregaEsperada: true,
            projectId: true,
            clientId: true,
            coreKind: true,
            tipoClave: true,
            cotizacionId: true,
            cctvDisenoId: true,
            project: { select: { title: true } },
            client: { select: { name: true } },
            activityEvidences: { where: { userId, status: 'COMPLETED' }, select: { status: true }, take: 1 },
          } satisfies Prisma.ActivitySelect,
          orderBy: { id: 'asc' },
          take: TOPE_ACTIVIDADES,
        }),
      ),
      intento('viaticos', () => this.viaticos.mio(companyId, userId)),
      intento('vehiculo', () =>
        this.prisma.vehicleAsset.findFirst({
          where: { companyId, assignedToId: userId, estatus: 'Asignado' } satisfies Prisma.VehicleAssetWhereInput,
          select: { nombre: true, placas: true } satisfies Prisma.VehicleAssetSelect,
        }),
      ),
      intento('herramienta', () => this.herramientas.findActiveByUser(userId, companyId)),
      intento('kit', () => this.herramientas.getMyKit(userId, companyId)),
      // Es su propio resumen: se pide como la persona, y Desempeño aplica sus reglas.
      intento('rendimiento', () =>
        this.desempeno.detalle({ id: persona.id, email: persona.email, roleKey: persona.roleKey, isSuperAdmin: false }, companyId, userId, {}),
      ),
    ]);

    const datos: DatosPerfil = {
      persona: { id: persona.id, nombre: persona.nombre, puesto: persona.puesto ?? null, avatarUrl: persona.avatarUrl ?? null },
      // Instaladores y soporte: el mismo rango «campo» con el que Desempeño los compara entre sí.
      campo: grupoDeRol(persona.roleKey) === 'campo',
      // Si se la rechazaron, vuelve a ser suya aunque la evidencia siga completa.
      actividades: actividades?.map((a) => ({
        ...a,
        enRevision: Boolean(a.activityEvidences?.length) && normalizeActivityStatus(a.estatus) !== ACTIVITY_STATUS.RECHAZADA,
      })) as ActividadCruda[] | undefined,
      viaticos: panel ? { filas: panel.filas, prestamo: panel.vehiculo ?? null } : undefined,
      vehiculoAsignado: asignado,
      herramientas: prestadas,
      kit: kit as DatosPerfil['kit'],
      rendimiento: rendimiento ? { desde: rendimiento.desde, hasta: rendimiento.hasta, resumen: rendimiento.resumen } : undefined,
    };
    return armarPerfilUnico(datos, new Date());
  }
}
