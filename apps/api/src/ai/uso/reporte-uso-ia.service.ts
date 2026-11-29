import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { runScheduledJob } from '../../common/cron/run-scheduled-job.js';
import { direccionReal } from '../../common/piloto/destinatarios.js';
import { leerModoPiloto, type ModoPiloto } from '../../common/piloto/interruptor-piloto.js';
import { PLATFORM_OWNER_EMAIL } from '../../common/platform-accounts.js';
import { withTenantBypassAsync } from '../../common/tenant/tenant-context.js';
import { workDateKey } from '../../common/time/workday.js';

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `activo` (Adam lo pidió el 28-11). */
export const CLAVE_REPORTE_USO_IA = 'piloto.ia.reporte_uso';
export const CATEGORIA_REPORTE_USO_IA = 'ia-uso';
export const ENTIDAD_REPORTE_USO_IA = 'IaUsoDiario';

type AlertaPuerta = { nivel?: unknown; proyecto?: unknown; regla?: unknown; texto?: unknown };
export type AlertaUso = { proyecto: string; regla: string; texto: string };

const limpio = (valor: unknown, max: number): string =>
  typeof valor === 'string' ? valor.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : '';

/** Las alertas en rojo de la respuesta de la puerta. Tolera cualquier forma: lo que no se entiende se descarta. */
export function alertasRojas(resumen: unknown): AlertaUso[] {
  const alertas = (resumen as { alertas?: unknown } | null)?.alertas;
  if (!Array.isArray(alertas)) return [];
  return (alertas as AlertaPuerta[])
    .filter((a) => a && a.nivel === 'rojo')
    .map((a) => ({ proyecto: limpio(a.proyecto, 40), regla: limpio(a.regla, 8), texto: limpio(a.texto, 220) }))
    .filter((a) => a.proyecto && a.texto)
    .slice(0, 8);
}

/** El aviso que ve dirección: corto, en español sencillo, sin tecnicismos. */
export function textoReporteUso(dia: string, alertas: AlertaUso[]): { title: string; message: string } {
  const proyectos = [...new Set(alertas.map((a) => a.proyecto))];
  return {
    title:
      proyectos.length === 1
        ? `Uso raro de la IA en ${proyectos[0]} (${dia})`
        : `Uso raro de la IA en ${proyectos.length} proyectos (${dia})`,
    message: alertas
      .slice(0, 4)
      .map((a) => `${a.proyecto}: ${a.texto}`)
      .join(' · ')
      .slice(0, 600),
  };
}

export type ResultadoReporteUso = {
  modo: ModoPiloto;
  dia: string | null;
  motivo:
    | 'apagado'
    | 'sin_configurar'
    | 'puerta_no_responde'
    | 'sin_rojo'
    | 'ya_avisado'
    /** Había algo en rojo pero no hay a quién avisarle: no hay dueño de la plataforma activo, ni empresa, ni dirección real. */
    | 'sin_destinatarios'
    | 'observar'
    | 'avisado';
  rojas: number;
  avisados: number;
};

/**
 * La puerta contestó, pero con un estado que no es 2xx (401: token rotado; 404: ruta que no existe; 503: sin
 * configurar). Solo lleva el código: nunca el texto de la respuesta, ni cabeceras, ni el token.
 */
export class PuertaRespondioMalError extends Error {
  constructor(readonly estado: number) {
    super(`estado ${estado}`);
    this.name = 'PuertaRespondioMalError';
  }
}

/** Los motivos con los que el reporte NO hizo su trabajo y alguien debe enterarse: van al log como aviso (warn). */
const MOTIVOS_QUE_AVISAN: ReadonlySet<ResultadoReporteUso['motivo']> = new Set(['sin_configurar', 'puerta_no_responde', 'sin_destinatarios']);

const EXPLICACION_MOTIVO: Partial<Record<ResultadoReporteUso['motivo'], string>> = {
  sin_configurar: 'Falta la dirección de la puerta de IA o el token del proyecto (debe empezar con pia_).',
  puerta_no_responde: 'La puerta de IA no dio el resumen: revisa que esté arriba y que el token del proyecto siga vigente.',
  sin_destinatarios:
    'Había algo en rojo y nadie lo recibió: revisa que el dueño de la plataforma esté activo y que la empresa tenga CEO o directores reales.',
};

/**
 * Reporte diario del uso de la IA, dentro del servidor.
 *
 * Cada mañana le pide a la puerta única el resumen de AYER de todos los proyectos (`GET /resumen-diario`, con el mismo
 * token con que NEXARA ya llama a la IA) y, si hay algo en rojo (un bucle de llamadas, una llave rechazada, el
 * presupuesto agotado), deja un aviso a dirección en la app y la web. Si no hay nada en rojo, no molesta.
 *
 * No usa IA, no cuesta y no depende de ninguna computadora. Las reglas viven en la puerta (`src/diario.ts`).
 */
@Injectable()
export class ReporteUsoIaService {
  private readonly logger = new Logger(ReporteUsoIaService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /** El interruptor va DENTRO del trabajo (regla del catálogo de tareas): apagado, late y no actúa. */
  @Cron('15 8 * * *', { name: 'ia-reporte-uso', timeZone: 'America/Mexico_City' })
  async cron(): Promise<void> {
    await runScheduledJob('ia:reporte-uso', this.logger, async () => {
      this.registrarResultado(await this.correr());
    });
  }

  /**
   * Deja en el log cómo terminó la corrida (motivo, día, rojas y avisados). Lo que significa que el reporte no hizo su
   * trabajo (sin configurar, la puerta no responde, nadie a quien avisar) sale como aviso, no como una línea más.
   */
  registrarResultado(r: ResultadoReporteUso): void {
    const datos = `motivo=${r.motivo} día=${r.dia ?? 'ninguno'} rojas=${r.rojas} avisados=${r.avisados}`;
    if (MOTIVOS_QUE_AVISAN.has(r.motivo)) {
      this.logger.warn(`El reporte de uso de la IA no pudo avisar (${datos}). ${EXPLICACION_MOTIVO[r.motivo] ?? ''}`.trim());
    } else {
      this.logger.log(`Reporte de uso de la IA: ${datos}`);
    }
  }

  /** Una corrida. `pedir` y `ahora` solo existen para las pruebas. Nunca lanza. */
  async correr(
    ahora: Date = new Date(),
    pedir: (url: string, token: string) => Promise<unknown> = pedirResumen,
  ): Promise<ResultadoReporteUso> {
    const nada = (modo: ModoPiloto, motivo: ResultadoReporteUso['motivo'], dia: string | null = null, rojas = 0): ResultadoReporteUso => ({
      modo, dia, motivo, rojas, avisados: 0,
    });
    const modo = await leerModoPiloto(this.prisma as any, CLAVE_REPORTE_USO_IA, 'activo');
    if (modo === 'apagado') return nada(modo, 'apagado');

    const base = (process.env.CLAUDE_BASE_URL ?? process.env.ANTHROPIC_BASE_URL ?? '').trim().replace(/\/+$/, '');
    const token = (process.env.ANTHROPIC_API_KEY ?? '').trim();
    // Solo contra la puerta (token `pia_…`): nunca se manda una llave directa de Anthropic a otra dirección.
    if (!base || !token.startsWith('pia_')) return nada(modo, 'sin_configurar');

    const ayer = workDateKey(new Date(ahora.getTime() - 24 * 3_600_000));
    let resumen: unknown;
    try {
      resumen = await pedir(`${base}/resumen-diario?dia=${ayer}`, token);
    } catch (e) {
      // Solo el nombre del error y, si la puerta contestó, su código: nunca la dirección, el token ni el texto.
      const estado = e instanceof PuertaRespondioMalError ? ` (HTTP ${e.estado})` : '';
      this.logger.warn(`La puerta no dio el resumen de uso: ${(e as Error)?.name ?? 'error'}${estado}`);
      return nada(modo, 'puerta_no_responde', ayer);
    }
    const rojas = alertasRojas(resumen);
    if (rojas.length === 0) return nada(modo, 'sin_rojo', ayer);

    const texto = textoReporteUso(ayer, rojas);
    if (modo === 'observar' || !this.notifications) {
      this.logger.log(`Reporte de uso de IA en observar: ${texto.title} (no se mandó)`);
      return nada(modo, 'observar', ayer, rojas.length);
    }

    try {
      const personas = await this.direccion();
      // Sin dueño de la plataforma, sin empresa o sin CEO/directores reales: la alerta en rojo se perdería en silencio.
      if (personas.length === 0) return nada(modo, 'sin_destinatarios', ayer, rojas.length);
      let avisados = 0;
      let yaTenian = 0;
      for (const persona of personas) {
        // Una sola tarjeta por persona y por día reportado, aunque el proceso se reinicie y vuelva a correr.
        const previa = await withTenantBypassAsync(async () => {
          return await this.prisma.notification.findFirst({
            where: { userId: persona.id, category: CATEGORIA_REPORTE_USO_IA, title: { endsWith: `(${ayer})` } },
            select: { id: true },
          });
        });
        if (previa) {
          yaTenian += 1;
          continue;
        }
        const creada = await this.notifications.createNotification({
          userId: persona.id,
          type: 'WORKFLOW_PENDING',
          category: CATEGORIA_REPORTE_USO_IA,
          entityType: ENTIDAD_REPORTE_USO_IA,
          title: texto.title,
          message: texto.message,
          priority: 'high',
          relatedUrl: '/erp/notifications-center',
          collapseKey: `nx_ia_uso_u${persona.id}`,
          entrega: 'siempre',
          dedupeSeconds: 0,
        });
        if (creada) avisados += 1;
      }
      if (avisados === 0 && yaTenian === 0) {
        this.logger.warn(`El reporte de uso de la IA tenía ${personas.length} destinatario(s) y no se creó ningún aviso.`);
      }
      const motivo = avisados > 0 ? 'avisado' : yaTenian > 0 ? 'ya_avisado' : 'observar';
      return { modo, dia: ayer, motivo, rojas: rojas.length, avisados };
    } catch (e) {
      this.logger.warn(`No se pudo avisar el uso de la IA: ${(e as Error)?.name ?? 'error'}`);
      return nada(modo, 'observar', ayer, rojas.length);
    }
  }

  /** CEO y directores de la empresa del dueño de la plataforma (igual que el aviso de «la IA cayó»). */
  private async direccion() {
    const dueno = await withTenantBypassAsync(async () => {
      return await this.prisma.user.findFirst({
        where: { email: PLATFORM_OWNER_EMAIL, isActive: true },
        select: {
          companyMemberships: { select: { companyId: true }, orderBy: [{ isDefault: 'desc' }, { id: 'asc' }], take: 1 },
        },
      });
    });
    const companyId = (dueno as any)?.companyMemberships?.[0]?.companyId;
    if (companyId == null) return [];
    return withTenantBypassAsync(() => direccionReal(this.prisma as any, companyId));
  }
}

async function pedirResumen(url: string, token: string): Promise<unknown> {
  const resp = await fetch(url, { headers: { 'x-api-key': token }, signal: AbortSignal.timeout(20_000) });
  if (!resp.ok) throw new PuertaRespondioMalError(resp.status);
  return resp.json();
}
