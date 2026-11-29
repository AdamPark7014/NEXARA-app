import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { promises as fs } from 'fs';
import { PrismaService } from '../prisma/prisma.service';
import { withTenantBypassAsync } from '../common/tenant/tenant-context';
import { latido } from '../common/cron/latido-tareas';
import { evaluarTareas } from '../common/cron/evaluar-tareas';
import { TAREAS_CATALOGO } from '../common/cron/tareas-catalogo';
import { interruptorEncendido } from '../integra/integra-automatizacion.env';
import { JobQueueService } from '../jobs/job-queue.service';
import { ClaudeService } from '../ai/claude/claude.service';
import {
  EXIGIDO_POR_OMISION,
  IDS_SALUD,
  UMBRALES,
  cerrar,
  evaluarCola,
  evaluarCt,
  evaluarDisco,
  evaluarIa,
  evaluarIntegraPush,
  evaluarIntegraSync,
  evaluarRespaldo,
  evaluarTareasSalud,
  sinDato,
  type CheckSalud,
  type IdSalud,
  type Parcial,
} from './salud-integraciones';

/** Cuánto vale una respuesta antes de volver a consultar (el monitor pregunta cada 5 min por cada causa). */
export const CACHE_SALUD_MS = 30_000;
/** Tope de cada comprobación: una base lenta da «sin dato», no una ruta colgada. */
export const TOPE_CONSULTA_MS = 3_000;

const DIA = 86_400_000;
const VERDADERO = new Set(['true', '1', 'si', 'sí', 'on', 'activo']);
const FALSO = new Set(['false', '0', 'no', 'off', 'apagado']);

function conTope<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error('tope')), ms);
    reloj.unref?.();
  });
  return Promise.race([promesa, tope]).finally(() => clearTimeout(reloj));
}

@Injectable()
export class SaludIntegracionesService {
  private cache = new Map<IdSalud, { en: number; valor: CheckSalud }>();
  private enVuelo = new Map<IdSalud, Promise<CheckSalud>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly colas: JobQueueService,
    private readonly modulos: ModuleRef,
  ) {}

  esId(id: string): id is IdSalud {
    return (IDS_SALUD as readonly string[]).includes(id);
  }

  async todos(ahora: number = Date.now()): Promise<Record<IdSalud, CheckSalud>> {
    const pares = await Promise.all(IDS_SALUD.map(async (id) => [id, await this.uno(id, ahora)] as const));
    return Object.fromEntries(pares) as Record<IdSalud, CheckSalud>;
  }

  async uno(id: IdSalud, ahora: number = Date.now()): Promise<CheckSalud> {
    const guardado = this.cache.get(id);
    if (guardado && ahora - guardado.en >= 0 && ahora - guardado.en < CACHE_SALUD_MS) return guardado.valor;
    let pendiente = this.enVuelo.get(id);
    if (!pendiente) {
      pendiente = this.calcular(id, ahora)
        .then((valor) => {
          this.cache.set(id, { en: ahora, valor });
          return valor;
        })
        .finally(() => this.enVuelo.delete(id));
      this.enVuelo.set(id, pendiente);
    }
    return pendiente;
  }

  private async calcular(id: IdSalud, ahora: number): Promise<CheckSalud> {
    let exigido = EXIGIDO_POR_OMISION[id];
    try {
      exigido = await conTope(this.exigido(id), TOPE_CONSULTA_MS);
    } catch {
      // se queda el de fábrica
    }
    try {
      return cerrar(await conTope(this.medir(id, ahora), TOPE_CONSULTA_MS), exigido);
    } catch {
      // El motivo no sale de aquí: esta ruta no enseña textos de error.
      return sinDato(exigido);
    }
  }

  /** `salud.<id>.exigido` en `system_settings` (cualquier fila con esa clave, la más reciente manda). */
  private async exigido(id: IdSalud): Promise<boolean> {
    const fila = await this.ajuste(`salud.${id}.exigido`);
    const valor = (fila ?? '').trim().toLowerCase();
    if (VERDADERO.has(valor)) return true;
    if (FALSO.has(valor)) return false;
    return EXIGIDO_POR_OMISION[id];
  }

  private async ajuste(clave: string): Promise<string | null> {
    // `async` + `await` adentro, igual que en las demás lecturas de este archivo: la consulta de Prisma corre al
    // esperarla y debe correr con el bypass puesto, venga la petición con la empresa que venga.
    const fila = await withTenantBypassAsync(async () => {
      return await this.prisma.systemSetting.findFirst({
        where: { key: clave },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        select: { value: true },
      });
    });
    return fila?.value ?? null;
  }

  private medir(id: IdSalud, ahora: number) {
    switch (id) {
      case 'tareas':
        return this.tareas(ahora);
      case 'ct':
        return this.ct(ahora);
      case 'integra-sync':
        return this.integraSync(ahora);
      case 'integra-push':
        return this.integraPush(ahora);
      case 'ia':
        return this.ia(ahora);
      case 'disco':
        return this.disco();
      case 'respaldo':
        return Promise.resolve(evaluarRespaldo(undefined, ahora));
      case 'cola':
        return this.cola();
    }
  }

  private async tareas(ahora: number) {
    const relevo = process.env.NEXARA_RELEVO === '1';
    const evaluaciones = evaluarTareas(latido.instantanea(), TAREAS_CATALOGO, ahora, latido.arranqueMs(), { relevo });
    return evaluarTareasSalud(evaluaciones, relevo);
  }

  private async ct(ahora: number) {
    const apagado =
      process.env.CT_SYNC_ENABLED === '0' || !process.env.CT_FTP_USER?.trim() || !process.env.CT_FTP_PASSWORD?.trim();
    if (apagado) return evaluarCt({ apagado: true, jsonUltimoOkMs: null, xmlUltimoOkMs: null, errores24h: 0 }, ahora);
    const codigo = process.env.CT_SUPPLIER_CODE || 'CT';
    const { porFuente, errores24h } = await withTenantBypassAsync(async () => {
      const porFuente = await this.prisma.supplierCatalogSyncRun.groupBy({
        by: ['source'],
        where: { supplierCode: codigo, status: 'OK', startedAt: { gte: new Date(ahora - 7 * DIA) } },
        _max: { startedAt: true },
      });
      const errores24h = await this.prisma.supplierCatalogSyncRun.count({
        where: { supplierCode: codigo, status: 'ERROR', startedAt: { gte: new Date(ahora - DIA) } },
      });
      return { porFuente, errores24h };
    });
    const ultimo = (fuente: string) =>
      porFuente.find((f) => String(f.source).toUpperCase() === fuente)?._max.startedAt?.getTime() ?? null;
    return evaluarCt({ apagado: false, jsonUltimoOkMs: ultimo('JSON'), xmlUltimoOkMs: ultimo('XML'), errores24h }, ahora);
  }

  private async integraSync(ahora: number): Promise<Parcial> {
    // `INTEGRA_SYNC_CRON=0` apaga la reconciliación sin desplegar (`reconciliarSitiosActivos`): sin corridas nuevas,
    // la edad de la última crecería hasta ponerse en rojo por algo apagado a propósito. Igual que `ct`, eso es «ok».
    if (!interruptorEncendido(process.env.INTEGRA_SYNC_CRON)) {
      return { estado: 'ok', detalle: 'apagado por configuración' };
    }
    const { sitios, ultimos } = await withTenantBypassAsync(async () => {
      const sitios = await this.prisma.integraSite.findMany({ where: { isActive: true }, select: { id: true }, take: 500 });
      const ultimos = await this.prisma.integraSyncRun.groupBy({
        by: ['siteId'],
        where: { status: 'OK', startedAt: { gte: new Date(ahora - 7 * DIA) } },
        _max: { startedAt: true },
      });
      return { sitios, ultimos };
    });
    const porSitio = new Map(ultimos.map((u) => [u.siteId, u._max.startedAt?.getTime() ?? null]));
    return evaluarIntegraSync(sitios.map((s) => porSitio.get(s.id) ?? null), ahora);
  }

  private async integraPush(ahora: number) {
    // Por `id` y no por `receivedAt`: la tabla pesa casi 1 GB y no tiene índice por fecha.
    const ultimo = await withTenantBypassAsync(async () => {
      return await this.prisma.integraPushEvent.findFirst({ orderBy: { id: 'desc' }, select: { receivedAt: true } });
    });
    return evaluarIntegraPush(ultimo?.receivedAt?.getTime() ?? null, ahora);
  }

  private async ia(ahora: number) {
    // Se pide perezoso para no hacer que el módulo de salud dependa del de IA.
    let claude: ClaudeService | null = null;
    try {
      claude = this.modulos.get(ClaudeService, { strict: false });
    } catch {
      claude = null;
    }
    if (!claude) return evaluarIa(null, ahora);
    const foto = claude.compuerta.instantanea();
    return evaluarIa(
      {
        configurada: claude.configurada(),
        caida: foto.estado === 'caida',
        fallosSeguidos: foto.fallosSeguidos,
        ultimaBuenaMs: foto.ultimaBuena?.at ?? null,
        ultimoFalloMs: foto.ultimoFallo?.at ?? null,
      },
      ahora,
    );
  }

  private async disco() {
    const [s, avisoTxt, rojoTxt] = await Promise.all([
      fs.statfs('/'),
      this.ajuste('salud.disco_aviso_pct').catch(() => null),
      this.ajuste('salud.disco_rojo_pct').catch(() => null),
    ]);
    const usados = s.blocks - s.bfree;
    const total = usados + s.bavail;
    const pct = (texto: string | null, omision: number) => {
      const n = Number(texto);
      return texto != null && Number.isFinite(n) && n >= 50 && n <= 99 ? n : omision;
    };
    return evaluarDisco(
      { usadoPct: total > 0 ? (usados / total) * 100 : 0, libreGb: (s.bavail * s.bsize) / 1024 ** 3 },
      { avisoPct: pct(avisoTxt, UMBRALES.DISCO_AVISO_PCT), rojoPct: pct(rojoTxt, UMBRALES.DISCO_ROJO_PCT) },
    );
  }

  private async cola() {
    return evaluarCola(await this.colas.getStatsDetallado(), process.env.NODE_ENV === 'production');
  }
}
