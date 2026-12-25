/**
 * Lo común de asignar un recurso sin solicitud: a quién se le puede asignar y en qué anda. El préstamo, el viático, la
 * herramienta y el material se crean cada uno en su módulo; aquí solo se arma el formulario, igual para los cuatro.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { ESTATUS_CERRADOS } from '../activities/rellenar-tiempos.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { asignaAlgo, type PuedeAsignar } from './acceso-asignar.js';

export type PersonaAsignable = { id: number; nombre: string; puesto: string | null; avatarUrl: string | null };

export type ActividadAsignable = {
  id: number;
  folio: string;
  titulo: string;
  /** El día al que toca, en ISO; null si no lo tiene. */
  fecha: string | null;
  /** Proyecto o cliente, para distinguir dos actividades con el mismo título. */
  de: string | null;
  proyectoId: number | null;
};

const CAMPOS_ACTIVIDAD = {
  id: true,
  anNumber: true,
  titulo: true,
  estatus: true,
  fechaMaxima: true,
  projectId: true,
  project: { select: { title: true } },
  client: { select: { name: true } },
} as const;

type FilaActividad = {
  id: number;
  anNumber: string;
  titulo: string;
  fechaMaxima: Date | null;
  projectId: number | null;
  project: { title: string } | null;
  client: { name: string } | null;
};

const aActividad = (a: FilaActividad): ActividadAsignable => ({
  id: a.id,
  folio: a.anNumber,
  titulo: a.titulo,
  fecha: a.fechaMaxima ? new Date(a.fechaMaxima).toISOString() : null,
  de: a.project?.title ?? a.client?.name ?? null,
  proyectoId: a.projectId,
});

@Injectable()
export class AsignacionesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Qué puede asignar quien pregunta y a quién. Sin nada que asignar no se manda la lista de personal. */
  async opciones(companyId: number | null, puede: PuedeAsignar): Promise<{ puede: PuedeAsignar; personas: PersonaAsignable[] }> {
    if (!asignaAlgo(puede)) return { puede, personas: [] };
    const cid = requireCompanyId(companyId);
    const personas = await this.prisma.user.findMany({
      where: {
        isActive: true,
        companyMemberships: { some: { companyId: cid } },
        OR: [{ roleKey: null }, { roleKey: { not: 'cliente' } }],
      },
      select: { id: true, nombre: true, puesto: true, avatarUrl: true },
      orderBy: { nombre: 'asc' },
      take: 500,
    });
    return { puede, personas };
  }

  /** Actividades abiertas de una persona, primero la que toca antes: a una de ellas se carga lo que se le asigna. */
  async actividadesDe(companyId: number | null, usuarioId: number): Promise<ActividadAsignable[]> {
    if (!(usuarioId > 0)) throw new BadRequestException('Elige a la persona');
    const cid = requireCompanyId(companyId);
    const filas = await this.prisma.activity.findMany({
      where: {
        companyId: cid,
        deletedAt: null,
        estatus: { notIn: [...ESTATUS_CERRADOS] },
        OR: [{ responsableId: usuarioId }, { assignees: { some: { userId: usuarioId, retiradoAt: null } } }],
      },
      select: CAMPOS_ACTIVIDAD,
      orderBy: [{ fechaMaxima: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
      take: 100,
    });
    return filas.map(aActividad);
  }
}
