import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { CctvDisenosService, type ActorCctv } from './cctv-disenos.service.js';
import { DOCS_PROYECTO_SUBDIR, nombreDocumento, pdfDeLaminas, prefijoArchivo, revisarLaminas } from './planos-proyecto.js';

export type ProyectoParaPlanos = { id: number; nombre: string; cliente: string | null; estado: string };
export type VinculoProyecto = {
  proyecto: { id: number; nombre: string; cliente: string | null };
  documento: { id: number; nombre: string; url: string; enviadoAt: string };
} | null;

const PROYECTOS_MAX = 300;
const ACTIVIDADES_MAX = 50;

export type ActividadParaPlano = { id: number; folio: string; titulo: string; delProyecto: boolean };

/** El juego de planos de un diseño, guardado en los planos de su proyecto. */
@Injectable()
export class PlanosProyectoCctvService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disenos: CctvDisenosService,
  ) {}

  /** Los proyectos vigentes de la empresa, para elegir a cuál mandar los planos. */
  async proyectos(actor: ActorCctv, companyId: number | null): Promise<ProyectoParaPlanos[]> {
    await this.disenos.exigirAcceso(actor);
    const empresa = requireCompanyId(companyId);
    const filas = await this.prisma.operationalProject.findMany({
      where: { companyId: empresa, deletedAt: null, status: { not: 'CANCELLED' } },
      select: { id: true, title: true, status: true, client: { select: { name: true } } },
      orderBy: { updatedAt: 'desc' },
      take: PROYECTOS_MAX,
    });
    return filas.map((p) => ({ id: p.id, nombre: p.title, cliente: p.client?.name ?? null, estado: p.status }));
  }

  /**
   * Mis actividades abiertas de ese proyecto (o aún sin proyecto): de una de ellas sale el plano. Armar un plano
   * cuenta como actividad del proyecto, con su tiempo (puntos 3.16 y 8.6), igual que armar una cotización.
   */
  private whereMisActividades(actor: ActorCctv, proyectoId: number, empresa: number) {
    return {
      companyId: empresa,
      deletedAt: null,
      fechaFinalizacion: null,
      OR: [{ responsableId: actor.id }, { assignees: { some: { userId: actor.id } } }],
      AND: [{ OR: [{ projectId: proyectoId }, { projectId: null }] }],
    };
  }

  async actividadesParaPlano(actor: ActorCctv, proyectoId: number, companyId: number | null): Promise<ActividadParaPlano[]> {
    await this.disenos.exigirAcceso(actor);
    const empresa = requireCompanyId(companyId);
    const filas = await this.prisma.activity.findMany({
      where: this.whereMisActividades(actor, proyectoId, empresa),
      select: { id: true, anNumber: true, titulo: true, projectId: true },
      orderBy: [{ projectId: 'desc' }, { id: 'desc' }],
      take: ACTIVIDADES_MAX,
    });
    return filas.map((a) => ({ id: a.id, folio: a.anNumber, titulo: a.titulo, delProyecto: a.projectId === proyectoId }));
  }

  /** A qué proyecto se mandaron por última vez los planos de este diseño. */
  async vinculo(actor: ActorCctv, disenoId: number, companyId: number | null): Promise<VinculoProyecto> {
    await this.disenos.exigirAcceso(actor);
    const empresa = requireCompanyId(companyId);
    return this.buscarVinculo(disenoId, empresa);
  }

  async enviar(
    actor: ActorCctv,
    disenoId: number,
    cuerpo: { proyectoId?: unknown; version?: unknown; actividadId?: unknown },
    archivos: Array<{ buffer?: Buffer }> | undefined,
    companyId: number | null,
  ): Promise<VinculoProyecto> {
    await this.disenos.exigirAcceso(actor);
    const empresa = requireCompanyId(companyId);
    const proyectoId = Number(cuerpo?.proyectoId);
    if (!Number.isInteger(proyectoId) || proyectoId <= 0) throw new BadRequestException('Elige el proyecto.');
    const version = Number.isInteger(Number(cuerpo?.version)) && Number(cuerpo?.version) > 0 ? Number(cuerpo?.version) : 1;
    const diseno = await this.prisma.cctvDiseno.findFirst({ where: { id: disenoId, companyId: empresa, archivadoAt: null }, select: { id: true, nombre: true } });
    if (!diseno) throw new NotFoundException('Ese diseño no existe o se archivó.');
    const proyecto = await this.prisma.operationalProject.findFirst({ where: { id: proyectoId, companyId: empresa, deletedAt: null }, select: { id: true } });
    if (!proyecto) throw new NotFoundException('Ese proyecto no existe.');
    // La actividad de la que sale el plano (opcional): tiene que ser mía, estar abierta y ser de este proyecto o no
    // tener proyecto todavía. Se comprueba antes de escribir nada.
    const actividadId = Number(cuerpo?.actividadId);
    const pideActividad = cuerpo?.actividadId != null && cuerpo.actividadId !== '';
    let actividad: { id: number; projectId: number | null } | null = null;
    if (pideActividad) {
      actividad = Number.isInteger(actividadId) && actividadId > 0
        ? await this.prisma.activity.findFirst({
            where: { ...this.whereMisActividades(actor, proyectoId, empresa), id: actividadId },
            select: { id: true, projectId: true },
          })
        : null;
      if (!actividad) throw new BadRequestException('Esa actividad no es tuya, ya se cerró o es de otro proyecto.');
    }
    const laminas = revisarLaminas(archivos);
    const nombre = nombreDocumento(diseno.nombre, version);
    const pdf = await pdfDeLaminas(laminas, nombre);

    const carpeta = getUploadSubdir(__dirname, DOCS_PROYECTO_SUBDIR);
    const archivo = `${prefijoArchivo(disenoId)}r${version}-${Date.now()}-${randomBytes(4).toString('hex')}.pdf`;
    await fs.writeFile(path.join(carpeta, archivo), pdf);

    const url = `/uploads/${DOCS_PROYECTO_SUBDIR}/${archivo}`;
    await this.prisma.$transaction([
      // La revisión nueva reemplaza a la anterior del mismo diseño en ese proyecto (el archivo viejo se
      // queda en disco); así el proyecto enseña un solo juego vigente por diseño.
      this.prisma.projectDocument.deleteMany({ where: { projectId: proyectoId, fileUrl: { startsWith: `/uploads/${DOCS_PROYECTO_SUBDIR}/${prefijoArchivo(disenoId)}` } } }),
      this.prisma.projectDocument.create({
        data: { projectId: proyectoId, kind: 'PLANO', nombre, fileUrl: url, mimeType: 'application/pdf', fileSizeBytes: pdf.length, uploadedById: actor.id || null },
      }),
    ]);
    if (actividad) {
      await this.prisma.activity.update({
        where: { id: actividad.id },
        data: { cctvDisenoId: disenoId, ...(actividad.projectId == null ? { projectId: proyectoId } : {}) },
      });
    }
    return this.buscarVinculo(disenoId, empresa);
  }

  private async buscarVinculo(disenoId: number, empresa: number): Promise<VinculoProyecto> {
    const doc = await this.prisma.projectDocument.findFirst({
      where: { fileUrl: { startsWith: `/uploads/${DOCS_PROYECTO_SUBDIR}/${prefijoArchivo(disenoId)}` }, project: { companyId: empresa, deletedAt: null } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, nombre: true, fileUrl: true, createdAt: true, project: { select: { id: true, title: true, client: { select: { name: true } } } } },
    });
    if (!doc) return null;
    return {
      proyecto: { id: doc.project.id, nombre: doc.project.title, cliente: doc.project.client?.name ?? null },
      documento: { id: doc.id, nombre: doc.nombre, url: doc.fileUrl, enviadoAt: doc.createdAt.toISOString() },
    };
  }
}
