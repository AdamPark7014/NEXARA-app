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

  /** A qué proyecto se mandaron por última vez los planos de este diseño. */
  async vinculo(actor: ActorCctv, disenoId: number, companyId: number | null): Promise<VinculoProyecto> {
    await this.disenos.exigirAcceso(actor);
    const empresa = requireCompanyId(companyId);
    return this.buscarVinculo(disenoId, empresa);
  }

  async enviar(
    actor: ActorCctv,
    disenoId: number,
    cuerpo: { proyectoId?: unknown; version?: unknown },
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
