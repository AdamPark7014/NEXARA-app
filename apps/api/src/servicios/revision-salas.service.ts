import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { rutaDeArchivoSubido } from '../common/archivo-subido.js';
import { runScheduledJob } from '../common/cron/run-scheduled-job.js';
import { WORKDAY_TIMEZONE } from '../common/time/workday.js';
import { descifrarContrasena, leerLlaveBoveda } from '../credential-vault/credential-vault-crypto.js';
import { aadSecreto } from './boveda-reglas.js';
import { DIAS_SIN_RESPUESTA, esperaRespuesta, revisarMensajes, textoRevision, type Hallazgo } from './revision-salas-reglas.js';

/**
 * Autorrevisión diaria del portal, las salas y la caja fuerte (reglas y alcance en `revision-salas-reglas.ts`). Mira la
 * tarde, la noche y la madrugada anteriores y avisa a las 8:05, no a medianoche, a quien lleva la cuenta o el proyecto:
 * una tarjeta por sala con algo que ver, y nada si todo está bien. Solo lee.
 */
@Injectable()
export class RevisionSalasService {
  private readonly logger = new Logger(RevisionSalasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('5 8 * * *', { name: 'salas-revision', timeZone: WORKDAY_TIMEZONE })
  async correr() {
    await runScheduledJob('salas:revision', this.logger, () => this.revisar());
  }

  /** Expuesto para las pruebas. Devuelve cuántas salas revisó y cuántos avisos salieron. */
  async revisar(ahora = new Date()): Promise<{ salas: number; avisos: number }> {
    const canales = await this.prisma.chatChannel.findMany({
      where: { isArchived: false, OR: [{ slug: { startsWith: 'servicio-' } }, { slug: { startsWith: 'proyecto-' } }] },
      select: { id: true, companyId: true, slug: true, name: true, createdById: true },
    });
    const salas = canales.flatMap((c) => {
      const m = /^(servicio|proyecto)-(\d+)$/.exec(c.slug ?? '');
      return m ? [{ ...c, tipo: m[1] as 'servicio' | 'proyecto', refId: Number(m[2]) }] : [];
    });
    const de = (tipo: 'servicio' | 'proyecto') => salas.filter((s) => s.tipo === tipo).map((s) => s.refId);
    const [clientes, proyectos] = await Promise.all([
      this.prisma.servicioCliente.findMany({ where: { id: { in: de('servicio') }, archivadoEn: null }, select: { id: true, companyId: true, encargadoId: true } }),
      this.prisma.operationalProject.findMany({ where: { id: { in: de('proyecto') }, deletedAt: null }, select: { id: true, companyId: true, responsableId: true } }),
    ]);
    const duenos = new Map<string, number | null>([
      ...clientes.map((c) => [`servicio-${c.id}:${c.companyId}`, c.encargadoId] as const),
      ...proyectos.map((p) => [`proyecto-${p.id}:${p.companyId}`, p.responsableId] as const),
    ]);

    let revisadas = 0;
    let avisos = 0;
    for (const sala of salas) {
      const clave = `${sala.slug}:${sala.companyId}`;
      // Cliente archivado o proyecto borrado: su sala ya no se atiende.
      if (!duenos.has(clave)) continue;
      revisadas += 1;
      try {
        const hallazgos = [...(await this.deLaSala(sala.id, ahora)), ...(sala.tipo === 'servicio' ? await this.deLaCaja(sala.companyId, sala.refId) : [])];
        const texto = textoRevision(sala.name, hallazgos);
        const userId = duenos.get(clave) ?? sala.createdById;
        if (!texto) continue;
        if (!userId) {
          this.logger.warn(`Sala ${sala.id}: hay algo que revisar y no tiene encargado`);
          continue;
        }
        await this.notifications.createNotification({
          userId,
          type: 'WORKFLOW_ESCALATION',
          category: 'servicios',
          ...texto,
          icon: 'por_revisar',
          relatedEntityId: sala.id,
          entityType: 'RevisionSala',
          relatedUrl: `/erp/chat?channel=${sala.id}`,
          collapseKey: `nx_revision_sala_${sala.id}_u${userId}`,
          reemplazar: true,
          // Varias instancias corren el cron: con esto solo sale una al día.
          dedupeSeconds: 20 * 60 * 60,
          companyId: sala.companyId,
        });
        avisos += 1;
      } catch (e) {
        // Una sala con problemas no deja sin revisar a las demás.
        this.logger.warn(`Sala ${sala.id} sin revisar: ${String((e as Error)?.message ?? e)}`);
      }
    }
    if (avisos) this.logger.log(`Revisión de salas: ${revisadas} revisadas, ${avisos} aviso(s)`);
    return { salas: revisadas, avisos };
  }

  private async deLaSala(channelId: number, ahora: Date): Promise<Hallazgo[]> {
    const [mensajes, externas] = await Promise.all([
      this.prisma.chatMessage.findMany({
        where: { channelId, deletedAt: null, createdAt: { gte: new Date(ahora.getTime() - 24 * 3_600_000) } },
        select: { audienciaId: true, portalAutor: true, body: true, attachmentUrl: true, audiencia: { select: { externa: true } }, parent: { select: { audienciaId: true } } },
        orderBy: { id: 'desc' },
        take: 2000,
      }),
      this.prisma.chatAudiencia.findMany({ where: { channelId, externa: true }, select: { id: true } }),
    ]);
    const ultimos = externas.length
      ? await this.prisma.chatMessage.findMany({
          where: {
            channelId,
            audienciaId: { in: externas.map((a) => a.id) },
            deletedAt: null,
            createdAt: { gte: new Date(ahora.getTime() - DIAS_SIN_RESPUESTA * 86_400_000) },
          },
          orderBy: [{ audienciaId: 'asc' }, { id: 'desc' }],
          distinct: ['audienciaId'],
          select: { portalAutor: true, createdAt: true },
        })
      : [];
    const hallazgos = revisarMensajes(
      mensajes.map((m) => ({ ...m, externa: m.audiencia?.externa === true, padre: m.parent })),
      (url) => rutaDeArchivoSubido(url) != null,
    );
    const esperando = ultimos.filter((u) => esperaRespuesta(u, ahora)).length;
    return esperando ? [...hallazgos, { clave: 'sin_respuesta', cuantos: esperando }] : hallazgos;
  }

  /** ¿Se leen todas las contraseñas guardadas? Se descifran en memoria y se sueltan: no se registran ni se muestran. */
  private async deLaCaja(companyId: number, clienteId: number): Promise<Hallazgo[]> {
    const llave = leerLlaveBoveda(process.env['VAULT_ENCRYPTION_KEY']);
    // Sin llave en el servidor la caja ya lo dice al abrirla; marcar cada contraseña como dañada sería falso.
    if (!llave) return [];
    const filas = await this.prisma.servicioSecreto.findMany({ where: { companyId, clienteId }, select: { ref: true, cifrado: true } });
    const danadas = filas.filter((f) => {
      try {
        return descifrarContrasena(f.cifrado, llave, aadSecreto(companyId, clienteId, f.ref)) == null;
      } catch {
        return true;
      }
    }).length;
    return danadas ? [{ clave: 'caja', cuantos: danadas }] : [];
  }
}
