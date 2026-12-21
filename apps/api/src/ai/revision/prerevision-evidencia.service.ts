import { readFile } from 'node:fs/promises';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ClaudeService } from '../claude/claude.service.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { runScheduledJob } from '../../common/cron/run-scheduled-job.js';
import { rutaEnDiscoDeUpload } from '../../activities/evidence/activity-evidence-zip.service.js';
import { ANCHO_FOTO_IA, fotosParaIa, lecturaGuardada, limpiarLecturaIa, peticionPrerevision } from './prerevision-evidencia.js';

/** Cuántos envíos mira cada vuelta: con 10 cada 10 minutos alcanza de sobra para ~100 evidencias al día. */
export const POR_VUELTA = 10;
/** Solo lo reciente: lo que lleva más de 7 días esperando ya lo ve el jefe por escalación, no hace falta gastar. */
const DIAS_ATRAS = 7;

/** `sharp` se carga al usarse: si su binario faltara, el resto de la API arranca igual. */
function cargarSharp(): any {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('sharp');
  return mod?.default ?? mod;
}

/**
 * La mirada de la IA para la revisión previa de evidencia (ver `prerevision-evidencia.ts`). Cada 10 minutos toma los
 * envíos por revisar que aún no ha visto (o que se corrigieron después), achica hasta 4 fotos y le pregunta a Haiku si
 * están borrosas o no corresponden a lo pedido. Guarda la lectura en la evidencia; la bandeja la junta con la regla.
 * Apagada con el parámetro `evidencias.prerevision_ia = 0`; sin IA configurada no hace nada. Nunca lanza.
 */
@Injectable()
export class PrerevisionEvidenciaService {
  private readonly logger = new Logger('PrerevisionEvidencia');

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  @Cron('*/10 * * * *', { name: 'evidencias-prerevision-ia', timeZone: 'America/Mexico_City' })
  async cron(): Promise<void> {
    await runScheduledJob('ia:prerevision-evidencia', this.logger, async () => {
      const r = await this.correr();
      if (r.miradas || r.fallidas) this.logger.log(`Revisión previa: ${r.miradas} miradas, ${r.fallidas} sin respuesta`);
    });
  }

  private async prendida(companyId: number): Promise<boolean> {
    if (!this.parametros) return true;
    return (await this.parametros.numero('evidencias.prerevision_ia', companyId).catch(() => 1)) !== 0;
  }

  /** Una vuelta. `ahora` solo para pruebas. */
  async correr(ahora: Date = new Date()): Promise<{ miradas: number; fallidas: number }> {
    if (!this.claude.disponible()) return { miradas: 0, fallidas: 0 };
    const desde = new Date(ahora.getTime() - DIAS_ATRAS * 24 * 60 * 60 * 1000);
    const candidatas = await this.prisma.activityEvidence.findMany({
      where: {
        status: 'COMPLETED',
        reviewStatus: { notIn: ['APPROVED', 'REJECTED'] },
        activity: { deletedAt: null },
        OR: [{ completedAt: { gte: desde } }, { correctionSubmittedAt: { gte: desde } }],
      },
      select: {
        id: true,
        userId: true,
        companyId: true,
        activityId: true,
        completedAt: true,
        correctionSubmittedAt: true,
        prerevisionAt: true,
        prerevision: true,
        evidencePhotos: true,
        activity: { select: { titulo: true, tipoClave: true, coreKind: true } },
      },
      orderBy: { completedAt: 'desc' },
      take: 200,
    });
    // Sin mirar, mirada con otra versión del prompt, o con un envío (corrección) posterior a la última mirada.
    const pendientes = candidatas
      .filter((e) => {
        const enviada = e.correctionSubmittedAt ?? e.completedAt;
        if (!e.prerevisionAt || !lecturaGuardada(e.prerevision)) return true;
        return enviada != null && enviada > e.prerevisionAt;
      })
      .slice(0, POR_VUELTA);
    let miradas = 0;
    let fallidas = 0;
    const encendida = new Map<number, boolean>();
    for (const ev of pendientes) {
      if (!encendida.has(ev.companyId)) encendida.set(ev.companyId, await this.prendida(ev.companyId));
      if (!encendida.get(ev.companyId)) continue;
      try {
        await this.mirar(ev, ahora);
        miradas++;
      } catch (e) {
        fallidas++;
        this.logger.warn(`[prerevision] evidencia ${ev.id}: ${(e as Error).message}`);
      }
    }
    return { miradas, fallidas };
  }

  private async mirar(
    ev: {
      id: number;
      userId: number;
      companyId: number;
      activityId: number;
      evidencePhotos: string[];
      activity: { titulo: string; tipoClave: string | null; coreKind: string | null };
    },
    ahora: Date,
  ): Promise<void> {
    const campos = await this.prisma.activityEvidenceField.findMany({
      where: { activityId: ev.activityId },
      select: { nombre: true, fotos: { where: { userId: ev.userId }, select: { momento: true, photoUrl: true } } },
      orderBy: { orden: 'asc' },
    });
    const elegidas = fotosParaIa(
      campos.map((c) => ({ nombre: c.nombre, fotos: c.fotos.map((f) => ({ momento: f.momento, url: f.photoUrl })) })),
      (ev.evidencePhotos ?? []).filter(Boolean),
    );
    const imagenes: Array<{ mediaType: 'image/jpeg'; base64: string }> = [];
    const etiquetas: string[] = [];
    for (const f of elegidas) {
      const img = await this.imagen(f.url);
      if (!img) continue;
      imagenes.push(img);
      etiquetas.push(f.etiqueta);
    }
    // Sin fotos legibles no hay nada que mirar: se marca como vista para no volver a intentarlo en cada vuelta.
    const lectura = imagenes.length
      ? limpiarLecturaIa(
          (
            await this.claude.json<unknown>({
              proceso: 'prerevision-evidencia',
              companyId: ev.companyId,
              imagenes,
              ...peticionPrerevision(ev.activity.titulo ?? '', etiquetas, ev.activity.tipoClave ?? ev.activity.coreKind),
            })
          ).datos,
          etiquetas,
          ahora,
        )
      : limpiarLecturaIa({ fotos: [] }, [], ahora);
    await this.prisma.activityEvidence.update({
      where: { id: ev.id },
      data: { prerevision: lectura as never, prerevisionAt: ahora },
    });
  }

  /** La foto chica y derecha; null si no está en disco o no se puede abrir (la IA no mira lo que no existe). */
  private async imagen(url: string): Promise<{ mediaType: 'image/jpeg'; base64: string } | null> {
    const ruta = rutaEnDiscoDeUpload(url);
    if (!ruta) return null;
    try {
      const buffer = await readFile(ruta);
      const salida: Buffer = await cargarSharp()(buffer)
        .rotate()
        .resize({ width: ANCHO_FOTO_IA, height: ANCHO_FOTO_IA, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 70 })
        .toBuffer();
      return { mediaType: 'image/jpeg', base64: salida.toString('base64') };
    } catch {
      return null;
    }
  }
}
