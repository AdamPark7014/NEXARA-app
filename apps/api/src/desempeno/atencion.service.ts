import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { COORD_ADMIN_KPI_EMAIL, isCeoEquivalentEmail, isDeveloperSuperAdminEmail } from '../common/platform-accounts.js';
import { medirAtencion, type Atencion, type SolicitudConCadena } from './atencion.js';

/** Horas para responder una solicitud antes de que cuente como tardía. */
export const META_HORAS_ATENCION = 4;
const DIAS_POR_OMISION = 30;
const DIA = 86_400_000;

type Viewer = { id: number; email?: string | null; roleKey?: string | null; isSuperAdmin?: boolean };

export type AtencionPersona = Atencion & {
  userId: number;
  nombre: string;
  avatarUrl: string | null;
  puesto: string | null;
  desde: string;
  hasta: string;
};

/**
 * Atención de quien aprueba viáticos y vehículos (hoy Liz). La ven ella, dirección y RH (Tere).
 * Para el resto la lista va vacía: no es un ranking del personal.
 */
@Injectable()
export class AtencionService {
  constructor(private readonly prisma: PrismaService) {}

  private veATodos(v: Viewer): boolean {
    return (
      Boolean(v.isSuperAdmin) ||
      v.roleKey === 'ceo' ||
      v.roleKey === 'rh' ||
      isCeoEquivalentEmail(v.email) ||
      isDeveloperSuperAdminEmail(v.email)
    );
  }

  async atencion(viewer: Viewer, companyId: number | null, q: { dias?: string } = {}, ahora = new Date()): Promise<AtencionPersona[]> {
    if (companyId == null) throw new BadRequestException('No se pudo determinar la empresa activa.');
    const dias = Math.min(180, Math.max(1, Number(q.dias) || DIAS_POR_OMISION));
    const desde = new Date(ahora.getTime() - dias * DIA);

    const medidas = await this.prisma.user.findMany({
      where: {
        isActive: true,
        email: { equals: COORD_ADMIN_KPI_EMAIL, mode: 'insensitive' },
        companyMemberships: { some: { companyId } },
      },
      select: { id: true, nombre: true, avatarUrl: true, puesto: true },
    });
    const visibles = this.veATodos(viewer) ? medidas : medidas.filter((u) => u.id === viewer.id);
    if (!visibles.length) return [];

    const [viaticos, vehiculos] = await Promise.all([
      this.prisma.viatico.findMany({
        where: { companyId, deletedAt: null, fechaSolicitud: { gte: desde } },
        select: { id: true, fechaSolicitud: true, estatus: true, approvalStep: true, approvalTrail: true },
      }),
      this.prisma.vehicleControl.findMany({
        where: { companyId, fechaSolicitud: { gte: desde } },
        select: { id: true, fechaSolicitud: true, estatusAprobacion: true, approvalStep: true, approvalTrail: true },
      }),
    ]);
    const solicitudes: SolicitudConCadena[] = [
      ...viaticos.map((v) => ({
        tipo: 'viatico' as const,
        id: v.id,
        solicitadoAt: v.fechaSolicitud,
        estatus: v.estatus,
        approvalStep: v.approvalStep,
        trail: (v.approvalTrail as SolicitudConCadena['trail']) ?? [],
      })),
      ...vehiculos.map((v) => ({
        tipo: 'vehiculo' as const,
        id: v.id,
        solicitadoAt: v.fechaSolicitud,
        estatus: v.estatusAprobacion,
        approvalStep: v.approvalStep,
        trail: (v.approvalTrail as SolicitudConCadena['trail']) ?? [],
      })),
    ];

    return visibles.map((u) => ({
      userId: u.id,
      nombre: u.nombre,
      avatarUrl: u.avatarUrl ?? null,
      puesto: u.puesto ?? null,
      desde: desde.toISOString(),
      hasta: ahora.toISOString(),
      ...medirAtencion(solicitudes, { userId: u.id, ahora, metaHoras: META_HORAS_ATENCION }),
    }));
  }
}
