import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { runScheduledJob } from '../../common/cron/run-scheduled-job.js';
import { WORKDAY_TIMEZONE } from '../../common/time/workday.js';
import { getRequestUserId, withTenantBypassAsync } from '../../common/tenant/tenant-context.js';
import { VENTANA_EMPATE_MS, guardable, type ActividadCreada, type PropuestaGuardada } from '../asistente/aprendizaje.js';
import { DIAS_CONTENIDO, DIAS_CONTENIDO_CLIENTE, cambiosEntre, paraJson, type Veredicto } from './registro-ia.js';
import { cierreDeAsignacion, cierreDeCotizacion, cambiosDeAcuerdos, type AcuerdoFinal } from './cierres.js';

export const ENTIDAD_REUNION = 'OperationalMeeting';
export const PROCESO_MINUTA = 'reunion-minuta';
const PROCESO_NOTAS = 'reunion-notas';
const PROCESO_ASIGNAR = 'asistente-actividades';
const PROCESO_COTIZAR = 'cotizar-frase';

const MINUTO = 60_000;
const DIA = 86_400_000;
/** Una cotización se arma y se corrige durante el día: se compara al siguiente. */
const ESPERA_COTIZACION_MS = DIA;
/** Cuánto después de pedirla se considera que la cotización salió de esa propuesta. */
const VENTANA_COTIZACION_MS = 3 * 60 * MINUTO;
/** Lo que no se pudo cerrar en una semana se queda sin revisar. */
const ATRAS_MS = 7 * DIA;
const LOTE = 300;
/** Lo que se calificó a mano al analizar no lo cambia ninguna regla. */
const A_MANO: Veredicto[] = ['BIEN', 'MAL'];
const SIN_CONTENIDO = { dicho: null, entrada: Prisma.DbNull, interpretado: Prisma.DbNull, resultado: Prisma.DbNull, corregido: Prisma.DbNull, nota: null };

/**
 * Cierra el registro de lo dicho y lo interpretado (`registro-ia.ts`): compara lo que la IA propuso con lo que la persona
 * dejó y borra el contenido a su plazo. Escribirlo es de `ClaudeService`.
 *
 * No tiene ruta ni pantalla para leerlo, a propósito (Adam, 29-12-2026: «déjalo solo en la dB para que tú consultes»).
 * Las consultas están en `docs/REGISTRO-IA.md`.
 */
@Injectable()
export class RegistroIaService {
  private readonly logger = new Logger(RegistroIaService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Minutas ─────────────────────────────────────────────────────────────

  private ultimaMinuta(companyId: number, meetingId: number) {
    return this.prisma.iaInterpretacion.findFirst({
      where: { companyId, entidad: ENTIDAD_REUNION, entidadId: meetingId, proceso: PROCESO_MINUTA, error: null },
      orderBy: { id: 'desc' },
      select: { id: true, veredicto: true, resultado: true, corregido: true, cambios: true },
    });
  }

  /** Alguien corrigió la minuta a mano: queda la original de la IA y, junto, la corregida. */
  minutaEditada(companyId: number, meetingId: number, minuta: unknown): Promise<void> {
    const copia = paraJson(minuta);
    return this.sinEstorbar('minuta editada', async () => {
      const fila = await this.ultimaMinuta(companyId, meetingId);
      if (!fila?.resultado) return;
      const previo = (fila.corregido ?? {}) as Record<string, unknown>;
      await this.cerrar(fila, {
        corregido: { ...previo, minuta: copia },
        cambios: cambiosEntre(fila.resultado, copia, ['editadaAt']),
      });
    });
  }

  /** Se aprobó: si nadie corrigió nada, se aceptó tal cual; si cambió la minuta o los acuerdos, se corrigió. */
  minutaAprobada(companyId: number, meetingId: number, acuerdos: AcuerdoFinal[], userId: number | null): Promise<void> {
    const finales = paraJson(acuerdos) as AcuerdoFinal[];
    return this.sinEstorbar('minuta aprobada', async () => {
      const fila = await this.ultimaMinuta(companyId, meetingId);
      if (!fila?.resultado) return;
      const previos = Array.isArray(fila.cambios) ? (fila.cambios as string[]) : [];
      const propuestos = (fila.resultado as { acuerdos?: unknown }).acuerdos;
      const cambios = [...new Set([...previos, ...cambiosDeAcuerdos(Array.isArray(propuestos) ? propuestos : [], finales)])];
      await this.cerrar(fila, { corregido: { ...((fila.corregido ?? {}) as object), acuerdos: finales }, cambios }, userId);
    });
  }

  /** Se pidió otra versión: la anterior no sirvió. */
  minutaRehecha(companyId: number, meetingId: number): Promise<void> {
    return this.sinEstorbar('minuta rehecha', async () => {
      const fila = await this.ultimaMinuta(companyId, meetingId);
      if (!fila) return;
      await this.prisma.iaInterpretacion.updateMany({
        where: { id: fila.id, veredicto: { notIn: A_MANO } },
        data: { veredicto: 'DESCARTADA', revisadoPorId: getRequestUserId(), revisadoAt: new Date() },
      });
    });
  }

  private async cerrar(fila: { id: number; veredicto: string }, d: { corregido: unknown; cambios: string[] }, userId = getRequestUserId()) {
    const aMano = (A_MANO as string[]).includes(fila.veredicto);
    await this.prisma.iaInterpretacion.updateMany({
      where: { id: fila.id },
      data: {
        corregido: d.corregido as Prisma.InputJsonValue,
        cambios: d.cambios,
        ...(aMano ? {} : { veredicto: d.cambios.length ? 'CORREGIDA' : 'ACEPTADA', revisadoPorId: userId, revisadoAt: new Date() }),
      },
    });
  }

  private async sinEstorbar(que: string, hacer: () => Promise<void>): Promise<void> {
    try {
      await hacer();
    } catch (e) {
      this.logger.warn(`registro de IA (${que}): ${(e as Error)?.message ?? e}`);
    }
  }

  // ── Cerrar solos ────────────────────────────────────────────────────────

  /** Cada media hora: compara lo propuesto con la actividad o la cotización que de verdad se guardó. */
  @Cron('12,42 * * * *', { name: 'ia:registro-cierres' })
  async cierresProgramados() {
    await runScheduledJob('ia:registro-cierres', this.logger, () =>
      withTenantBypassAsync(async () => {
        await this.cerrarAsignaciones();
        await this.cerrarCotizaciones();
        await this.borrarHuerfanas();
      }),
    );
  }

  private porCerrar(proceso: string, esperaMs: number, ahora: number) {
    return this.prisma.iaInterpretacion.findMany({
      where: { proceso, veredicto: 'SIN_REVISAR', userId: { not: null }, resultado: { not: Prisma.DbNull }, contenidoBorradoAt: null, createdAt: { gte: new Date(ahora - ATRAS_MS), lt: new Date(ahora - esperaMs) } },
      select: { id: true, companyId: true, userId: true, createdAt: true },
      orderBy: { id: 'asc' },
      take: LOTE,
    });
  }

  /**
   * Los pedidos de esa persona alrededor de los que toca cerrar, del más nuevo al más viejo: lo creado es de su último
   * pedido anterior, aunque a ese todavía no le toque cerrar. `usadas`: lo que ya se llevó un pedido cerrado antes.
   */
  private async pedidosDe(p: Persona, proceso: string, suyas: Array<{ createdAt: Date }>, ventanaMs: number) {
    const desde = suyas[0]!.createdAt.getTime() - ventanaMs;
    const hasta = suyas[suyas.length - 1]!.createdAt.getTime() + ventanaMs;
    const filas = await this.prisma.iaInterpretacion.findMany({
      where: { companyId: p.companyId, userId: p.userId, proceso, resultado: { not: Prisma.DbNull }, createdAt: { gte: new Date(desde), lte: new Date(hasta) } },
      select: { id: true, dicho: true, resultado: true, corregido: true, entidadId: true, veredicto: true, createdAt: true },
      orderBy: { id: 'desc' },
      take: 1000,
    });
    const usadas = new Set<number>();
    for (const f of filas) {
      if (f.entidadId) usadas.add(f.entidadId);
      const hechas = (f.corregido as { actividades?: Array<{ id?: number } | null> } | null)?.actividades;
      for (const a of Array.isArray(hechas) ? hechas : []) if (a?.id) usadas.add(a.id);
    }
    return { abiertos: filas.filter((f) => f.veredicto === 'SIN_REVISAR'), todos: filas, usadas, desde: new Date(desde), hasta: new Date(hasta) };
  }

  async cerrarAsignaciones(ahora = Date.now()): Promise<number> {
    const filas = await this.porCerrar(PROCESO_ASIGNAR, VENTANA_EMPATE_MS + 5 * MINUTO, ahora);
    for (const [p, suyas] of porPersona(filas)) {
      const { abiertos, todos, usadas, desde, hasta } = await this.pedidosDe(p, PROCESO_ASIGNAR, suyas, VENTANA_EMPATE_MS);
      const creadas = await this.prisma.activity.findMany({
        where: { companyId: p.companyId, creadoPorId: p.userId, fechaAsignacion: { gte: desde, lte: hasta }, deletedAt: null },
        select: {
          id: true, fechaAsignacion: true, titulo: true, coreKind: true, ticketType: true, ticketTypeCustom: true,
          responsableId: true, clientId: true, projectId: true, fechaInicio: true, tiempoEstimadoMin: true, prioridad: true,
        },
        take: 2000,
      });
      const actividades: ActividadCreada[] = creadas.map((a) => ({ ...guardable(a as unknown as Record<string, unknown>), id: a.id, creadaEn: a.fechaAsignacion }));
      const toca = new Set(suyas.map((f) => f.id));
      for (const f of abiertos) {
        const propuestas = ((f.resultado as { propuestas?: PropuestaGuardada[] } | null)?.propuestas ?? []).filter((x) => typeof x?.titulo === 'string');
        const cierre = cierreDeAsignacion({ dicho: f.dicho, en: f.createdAt, propuestas }, actividades, usadas, todos.filter((s) => s.id > f.id));
        if (toca.has(f.id)) await this.guardarCierre(f.id, cierre, 'Activity');
      }
    }
    return filas.length;
  }

  async cerrarCotizaciones(ahora = Date.now()): Promise<number> {
    const filas = await this.porCerrar(PROCESO_COTIZAR, ESPERA_COTIZACION_MS, ahora);
    for (const [p, suyas] of porPersona(filas)) {
      const { abiertos, usadas, desde, hasta } = await this.pedidosDe(p, PROCESO_COTIZAR, suyas, VENTANA_COTIZACION_MS);
      const cotizaciones = await this.prisma.cotizacion.findMany({
        where: { companyId: p.companyId, createdById: p.userId, deletedAt: null, createdAt: { gte: desde, lte: hasta } },
        select: { id: true, createdAt: true, salesClientId: true, clientName: true, projectName: true, items: { select: { name: true, qty: true }, take: 500 } },
        orderBy: { id: 'asc' },
        take: 500,
      });
      const toca = new Set(suyas.map((f) => f.id));
      for (const f of abiertos) {
        const cierre = cierreDeCotizacion({ en: f.createdAt, resultado: f.resultado }, cotizaciones, usadas, VENTANA_COTIZACION_MS);
        if (toca.has(f.id)) await this.guardarCierre(f.id, cierre, 'Cotizacion');
      }
    }
    return filas.length;
  }

  /**
   * Copias de una grabación que ya no existe: se borró mientras la IA escribía la minuta, o falló la limpieza al
   * borrarla.
   */
  async borrarHuerfanas(): Promise<number> {
    const donde = { proceso: { in: [PROCESO_MINUTA, PROCESO_NOTAS] }, entidad: ENTIDAD_REUNION, contenidoBorradoAt: null };
    const grupos = await this.prisma.iaInterpretacion.groupBy({ by: ['entidadId'], where: donde });
    const ids = grupos.map((g) => g.entidadId).filter((x): x is number => x != null);
    if (!ids.length) return 0;
    const vivas = new Set((await this.prisma.meetingRecording.findMany({ where: { meetingId: { in: ids } }, select: { meetingId: true } })).map((g) => g.meetingId));
    const sin = ids.filter((x) => !vivas.has(x));
    if (!sin.length) return 0;
    const { count } = await this.prisma.iaInterpretacion.updateMany({ where: { ...donde, entidadId: { in: sin } }, data: { ...SIN_CONTENIDO, contenidoBorradoAt: new Date() } });
    return count;
  }

  private async guardarCierre(id: number, c: { veredicto: Veredicto; corregido?: unknown; cambios?: string[]; entidadId?: number | null }, entidad: string) {
    // `updateMany` con el veredicto en el filtro: si alguien lo calificó mientras tanto, gana su calificación.
    await this.prisma.iaInterpretacion.updateMany({
      where: { id, veredicto: 'SIN_REVISAR' },
      data: {
        veredicto: c.veredicto,
        revisadoAt: new Date(),
        ...(c.corregido === undefined ? {} : { corregido: paraJson(c.corregido) as Prisma.InputJsonValue }),
        ...(c.cambios ? { cambios: c.cambios } : {}),
        ...(c.entidadId ? { entidad, entidadId: c.entidadId } : {}),
      },
    });
  }

  // ── Plazo ───────────────────────────────────────────────────────────────

  /** Cada noche borra el contenido que cumplió su plazo. El renglón se queda, con su veredicto y sin nada de lo dicho. */
  @Cron('25 4 * * *', { name: 'ia:registro-plazo', timeZone: WORKDAY_TIMEZONE })
  async plazoProgramado() {
    await runScheduledJob('ia:registro-plazo', this.logger, () => withTenantBypassAsync(async () => await this.borrarVencidos()));
  }

  async borrarVencidos(ahora = Date.now()): Promise<number> {
    const antes = (dias: number) => new Date(ahora - dias * DIA);
    const { count } = await this.prisma.iaInterpretacion.updateMany({
      where: {
        contenidoBorradoAt: null,
        OR: [{ createdAt: { lt: antes(DIAS_CONTENIDO) } }, { deCliente: true, createdAt: { lt: antes(DIAS_CONTENIDO_CLIENTE) } }],
      },
      data: { ...SIN_CONTENIDO, contenidoBorradoAt: new Date(ahora) },
    });
    if (count) this.logger.log(`registro de IA: contenido borrado por plazo en ${count} renglones`);
    return count;
  }

  /** Se borró el registro del que salió (una grabación): se va también su copia. */
  borrarContenidoDe(companyId: number, entidad: string, entidadId: number): Promise<void> {
    // Si falla, la grabación ya se borró: lo recoge `borrarHuerfanas` en la siguiente media hora.
    return this.sinEstorbar('borrar copia', async () => {
      await this.prisma.iaInterpretacion.updateMany({
        where: { companyId, entidad, entidadId, contenidoBorradoAt: null },
        data: { ...SIN_CONTENIDO, contenidoBorradoAt: new Date() },
      });
    });
  }
}

type Persona = { companyId: number; userId: number };

/** Los renglones de cada persona en cada empresa, en el orden en que los dijo. */
function porPersona<T extends { companyId: number; userId: number | null }>(filas: T[]): Array<[Persona, T[]]> {
  const grupos = new Map<string, [Persona, T[]]>();
  for (const f of filas) {
    if (f.userId == null) continue;
    const clave = `${f.companyId}:${f.userId}`;
    const g = grupos.get(clave) ?? [{ companyId: f.companyId, userId: f.userId }, []];
    g[1].push(f);
    grupos.set(clave, g);
  }
  return [...grupos.values()];
}
