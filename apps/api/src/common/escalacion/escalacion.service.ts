import { Controller, ForbiddenException, Get, Injectable, Logger, Optional, UseGuards } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { runScheduledJob } from '../cron/run-scheduled-job.js';
import { CurrentUser } from '../current-user.decorator.js';
import { PERMISSIONS } from '../permissions.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { esSuperAdmin } from '../tenant/module-policy.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import {
  armarResumen,
  CLAVE_ESCALACION,
  entidadDeAviso,
  evaluarTodos,
  leerConfigEscalacion,
  planearAvisos,
  textoAviso,
  type AvisoPlaneado,
  type ConfigEscalacion,
  type Evaluado,
  type ResumenCalculado,
} from './escalacion.js';
import { leerEscalacion } from './fuentes-escalacion.js';

/** Categoría propia de estos avisos (contiene «approv»: llegan por el canal de aprobaciones de las apps). */
export const CATEGORIA_ESCALACION = 'approval-escalacion';
/** Tipo de aviso que ya existe para «una aprobación vencida»: la entrega siempre, nunca se resume ni se agrupa. */
export const TIPO_AVISO_ESCALACION = 'WORKFLOW_ESCALATION';
/** Cuánto vale un cálculo antes de repetirlo cuando solo se consulta el resumen. */
export const VIGENCIA_RESUMEN_MS = 5 * 60_000;

export type ResultadoCorrida = {
  modo: ModoPiloto;
  motivo:
    | 'apagado'
    | 'observar'
    | 'sin_avisos'
    | 'avisado'
    | 'sin_servicio_de_avisos'
    | 'no_se_pudo_revisar_avisos_previos';
  esperando: number;
  nivel1: number;
  nivel2: number;
  /** Avisos que tocan y todavía no se han mandado (los que ya salieron no cuentan). */
  avisosPorEnviar: number;
  enviados: number;
  fallidos: number;
  /** Los que no cupieron en el tope de esta corrida: salen en la siguiente. */
  recortados: number;
};

export type UltimaCorrida = ResultadoCorrida & { at: string };

type Calculo = {
  calculadoAt: Date;
  config: ConfigEscalacion;
  evaluados: Evaluado[];
  resumen: ResumenCalculado;
  miembros: Map<number, Set<number>>;
};

export type ResumenEscalacion = ResumenCalculado & {
  modo: ModoPiloto;
  calculadoAt: string | null;
  config: ReturnType<typeof configParaMostrar> | null;
  /** Lo que dejó la última corrida del cron en este proceso (`null` si todavía no corrió). */
  ultimaCorrida: UltimaCorrida | null;
  nota: string;
};

const NOTA =
  'Solo cuenta y avisa: nunca aprueba ni rechaza. Los pagos y la nómina solo se cuentan. Las cifras son de este proceso y el ' +
  'resumen se renueva cada 5 minutos; «ultimaCorrida» se reinicia con cada despliegue.';

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export function configParaMostrar(c: ConfigEscalacion) {
  return {
    horasAviso: c.horasAviso,
    horasSuperior: c.horasSuperior,
    jornada: `${hhmm(c.jornada.inicioMin)}-${hhmm(c.jornada.finMin)}`,
    sinJefe: c.sinJefe,
    repetirPropias: c.repetirPropias,
    topeAvisos: c.topeAvisos,
  };
}

const SIN_CIFRAS: ResumenCalculado = {
  totales: { esperando: 0, nivel1: 0, nivel2: 0, sinAprobador: 0, sinSuperior: 0 },
  fuentes: [],
  empresas: [],
  atoradas: [],
};

/**
 * Escalación de aprobaciones: cuenta lo que espera un sí y, cuando se enciende, avisa a quien le toca decidir y a su
 * superior. NO aprueba ni rechaza nada, no avisa a clientes y de pagos y nómina solo cuenta (ver `escalacion.ts`).
 *
 * Interruptor `piloto.escalacion` (`PUT /api/settings`, categoría `piloto`; solo super administrador):
 *   - sin fila o `observar`: calcula y deja el resumen consultable (`GET /api/escalacion/resumen`). No avisa a nadie.
 *   - `activo`: además manda UNA notificación por persona, cosa y nivel.
 *   - `apagado`: no consulta nada.
 *
 * SIN REPETIR, SIN TABLA NUEVA: antes de avisar se busca en `notifications` el aviso previo de esa persona para esa cosa y
 * ese nivel (tipo `WORKFLOW_ESCALATION`, `entityType` = `esc:<fuente>:n<nivel>`, `relatedEntityId` = id de la cosa). Límites
 * honestos de ese truco: si la persona BORRA el aviso de su bandeja, se vuelve a mandar; y si dos procesos de la API
 * corren la tarea al mismo segundo (el reinicio sin corte las empalma unos segundos) podrían mandar el mismo aviso dos
 * veces. Si no se puede revisar lo ya avisado, no se manda nada.
 */
@Injectable()
export class EscalacionService {
  private readonly logger = new Logger('Escalacion');
  private ultima: { at: number; calculo: Calculo } | null = null;
  private enCurso: Promise<Calculo> | null = null;
  private ultimaCorrida: UltimaCorrida | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /** De lunes a viernes en horas de oficina: los avisos llegan cuando alguien los puede atender. El interruptor va DENTRO. */
  @Cron('20 8-19 * * 1-5', { name: 'aprobaciones-escalacion', timeZone: 'America/Mexico_City' })
  async cron(): Promise<void> {
    await runScheduledJob('aprobaciones:escalacion', this.logger, async () => {
      this.registrar(await this.correr());
    });
  }

  /** Una línea en el log con CIFRAS (nunca nombres, ids de personas ni textos de error). */
  registrar(r: ResultadoCorrida): void {
    if (r.modo === 'apagado') return;
    this.logger.log(
      `modo=${r.modo} motivo=${r.motivo} esperando=${r.esperando} nivel1=${r.nivel1} nivel2=${r.nivel2} porEnviar=${r.avisosPorEnviar} enviados=${r.enviados} fallidos=${r.fallidos} recortados=${r.recortados}`,
    );
  }

  /** Una corrida: calcula y, solo en `activo`, avisa. Nunca aprueba nada. */
  async correr(ahora: Date = new Date()): Promise<ResultadoCorrida> {
    const modo = await leerModoPiloto(this.prisma as never, CLAVE_ESCALACION, 'observar');
    const nada = (motivo: ResultadoCorrida['motivo']): ResultadoCorrida => ({
      modo, motivo, esperando: 0, nivel1: 0, nivel2: 0, avisosPorEnviar: 0, enviados: 0, fallidos: 0, recortados: 0,
    });
    if (modo === 'apagado') return this.guardar(ahora, nada('apagado'));

    const calculo = await this.calcular(ahora, true);
    const base = {
      ...nada('observar'),
      esperando: calculo.resumen.totales.esperando,
      nivel1: calculo.resumen.totales.nivel1,
      nivel2: calculo.resumen.totales.nivel2,
    };
    const planeados = planearAvisos(calculo.evaluados, (empresa, persona) => calculo.miembros.get(empresa)?.has(persona) === true);
    if (planeados.length === 0) return this.guardar(ahora, { ...base, modo, motivo: 'sin_avisos' });

    let porEnviar: AvisoPlaneado[];
    try {
      porEnviar = await this.sinAvisar(planeados);
    } catch {
      // Sin saber qué ya se avisó no se manda nada: repetir un aviso es peor que llegar una hora tarde.
      return this.guardar(ahora, { ...base, modo, motivo: 'no_se_pudo_revisar_avisos_previos' });
    }
    const resultado: ResultadoCorrida = { ...base, modo, avisosPorEnviar: porEnviar.length };
    if (porEnviar.length === 0) return this.guardar(ahora, { ...resultado, motivo: 'sin_avisos' });
    if (modo !== 'activo') return this.guardar(ahora, { ...resultado, motivo: 'observar' });
    if (!this.notifications) return this.guardar(ahora, { ...resultado, motivo: 'sin_servicio_de_avisos' });

    const lote = porEnviar.slice(0, calculo.config.topeAvisos);
    let enviados = 0;
    let fallidos = 0;
    for (const aviso of lote) {
      try {
        const { title, message } = textoAviso(aviso, calculo.config.jornada);
        const creado = await this.notifications.createNotification({
          userId: aviso.userId,
          type: TIPO_AVISO_ESCALACION,
          category: CATEGORIA_ESCALACION,
          title,
          message,
          relatedEntityId: aviso.id,
          entityType: entidadDeAviso(aviso.fuente, aviso.nivel),
          relatedUrl: aviso.ruta,
          priority: aviso.nivel === 2 ? 'high' : 'normal',
          companyId: aviso.companyId,
          collapseKey: `nx_esc_${aviso.fuente}_${aviso.id}_n${aviso.nivel}_u${aviso.userId}`.slice(0, 64),
          // El «ya se avisó» lo decide `sinAvisar`: la ventana de 120 s por omisión mezclaría fuentes con el mismo id.
          dedupeSeconds: 0,
        });
        if (creado) enviados += 1;
        else fallidos += 1;
      } catch {
        fallidos += 1;
      }
    }
    return this.guardar(ahora, { ...resultado, motivo: 'avisado', enviados, fallidos, recortados: porEnviar.length - lote.length });
  }

  /** Lo que se ve en `GET /api/escalacion/resumen`. Nunca manda avisos. */
  async resumen(ahora: Date = new Date(), forzar = false): Promise<ResumenEscalacion> {
    const modo = await leerModoPiloto(this.prisma as never, CLAVE_ESCALACION, 'observar');
    if (modo === 'apagado') {
      return { ...SIN_CIFRAS, modo, calculadoAt: null, config: null, ultimaCorrida: this.ultimaCorrida, nota: NOTA };
    }
    const calculo = await this.calcular(ahora, forzar);
    return {
      ...calculo.resumen,
      modo,
      calculadoAt: calculo.calculadoAt.toISOString(),
      config: configParaMostrar(calculo.config),
      ultimaCorrida: this.ultimaCorrida,
      nota: NOTA,
    };
  }

  private guardar(ahora: Date, r: ResultadoCorrida): ResultadoCorrida {
    this.ultimaCorrida = { ...r, at: ahora.toISOString() };
    return r;
  }

  private async calcular(ahora: Date, forzar: boolean): Promise<Calculo> {
    const vigente =
      this.ultima && ahora.getTime() - this.ultima.at >= 0 && ahora.getTime() - this.ultima.at < VIGENCIA_RESUMEN_MS;
    if (!forzar && vigente) return this.ultima!.calculo;
    if (!this.enCurso) {
      this.enCurso = this.calcularAhora(ahora).finally(() => {
        this.enCurso = null;
      });
    }
    const calculo = await this.enCurso;
    this.ultima = { at: ahora.getTime(), calculo };
    return calculo;
  }

  private async calcularAhora(ahora: Date): Promise<Calculo> {
    const config = await this.leerConfig();
    // Cruza empresas a propósito. El `async/await` va DENTRO del bypass: una consulta de Prisma corre al esperarla,
    // no al crearla, y `withTenantBypassAsync(() => prisma.x.findMany())` NO quita el filtro de empresa.
    const lectura = await withTenantBypassAsync(async () => {
      return await leerEscalacion(this.prisma as never, ahora);
    });
    const vacio = new Set<string>();
    const evaluados = evaluarTodos(lectura.pendientes, {
      ahora,
      config,
      org: lectura.org,
      direccionDe: (c) => lectura.direccion.get(c) ?? [],
      noHabilesDe: (c) => lectura.noHabiles.get(c) ?? vacio,
    });
    return {
      calculadoAt: ahora,
      config,
      evaluados,
      resumen: armarResumen(evaluados, { sinDato: lectura.sinDato, truncadas: lectura.truncadas }),
      miembros: lectura.miembros,
    };
  }

  /** `piloto.escalacion.*` de `system_settings`: la fila tocada más recientemente de cada clave. Si falla, de fábrica. */
  private async leerConfig(): Promise<ConfigEscalacion> {
    try {
      const filas = (await this.prisma.systemSetting.findMany({
        where: { key: { startsWith: `${CLAVE_ESCALACION}.` } },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: { key: true, value: true },
      })) as Array<{ key: string; value: string }>;
      const valores: Record<string, string> = {};
      for (const f of filas) if (!(f.key in valores)) valores[f.key] = f.value;
      return leerConfigEscalacion(valores);
    } catch {
      return leerConfigEscalacion({});
    }
  }

  /** Quita los avisos que esa persona ya recibió para esa cosa y ese nivel. Lanza si no puede revisarlo. */
  private async sinAvisar(avisos: readonly AvisoPlaneado[]): Promise<AvisoPlaneado[]> {
    const filas = await withTenantBypassAsync(async () => {
      return await this.prisma.notification.findMany({
        where: {
          type: TIPO_AVISO_ESCALACION as never,
          entityType: { in: [...new Set(avisos.map((a) => entidadDeAviso(a.fuente, a.nivel)))] },
          relatedEntityId: { in: [...new Set(avisos.map((a) => a.id))] },
          userId: { in: [...new Set(avisos.map((a) => a.userId))] },
        },
        select: { userId: true, entityType: true, relatedEntityId: true },
      });
    });
    const hechos = new Set(filas.map((f) => `${f.userId}|${f.entityType}|${f.relatedEntityId}`));
    return avisos.filter((a) => !hechos.has(`${a.userId}|${entidadDeAviso(a.fuente, a.nivel)}|${a.id}`));
  }
}

@Controller('escalacion')
@UseGuards(RbacGuard)
export class EscalacionController {
  constructor(private readonly escalacion: EscalacionService) {}

  /**
   * Cruza empresas (ids y rutas de cosas de todas): `CONSOLE_ADMIN` lo tienen también el CEO y la dirección de cada
   * empresa, así que además se exige ser super administrador de la plataforma.
   */
  @Get('resumen')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  resumen(@CurrentUser() user: any) {
    if (!esSuperAdmin(user)) {
      throw new ForbiddenException('Solo la plataforma ve la escalación de aprobaciones: junta lo que espera de todas las empresas.');
    }
    return this.escalacion.resumen();
  }
}
