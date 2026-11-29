import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { versionActual } from '../version.js';
import { AcumuladorHora, resumirRenglones, type EventoError, type ResumenError } from './acumulador-hora.js';

/** Interruptor del Piloto (`PUT /api/settings`, categoría `piloto`). Sin fila: `observar`. */
export const CLAVE_CAJA_NEGRA = 'piloto.caja_negra';
/** Cómo se reconocen sus renglones dentro de `audit_logs` (no hay tabla nueva: no pide migración). */
export const ENTIDAD_CAJA_NEGRA = 'CajaNegra';
export const ACCION_CAJA_NEGRA = 'ERR_HORA';
export const FUENTE_CAJA_NEGRA = 'caja-negra';
/** Cada cuánto se baja a la base lo acumulado. */
export const TRAMO_MS = 10 * 60_000;
/** Lo más que se espera, al apagarse, a que el último tramo llegue a la base. */
export const PLAZO_VOLCADO_FINAL_MS = 2_000;
/** Tope de renglones que se leen para un resumen (el de Prisma corta en 5,000 sin avisar). */
const MAX_FILAS_LECTURA = 4_000;

/**
 * Caja negra de errores. El filtro global le pasa cada rechazo (`registrar`, que nunca lanza ni espera) y cada 10
 * minutos baja la cuenta a `audit_logs` como renglones `CajaNegra`/`ERR_HORA`, un renglón por error distinto.
 *
 * Posiciones del interruptor `piloto.caja_negra`:
 *   - `apagado`  : se tira lo acumulado. No se escribe nada.
 *   - `observar` : (de fábrica) una línea en el log con el resumen del tramo. No se escribe en la base.
 *   - `activo`   : se guardan los renglones.
 * `CAJA_NEGRA=0` en el entorno la apaga del todo, sin consultar la base.
 *
 * Sin `@Cron` a propósito: un `setInterval` sin referencia, igual en todos los contenedores. Con dos réplicas cada
 * una guarda sus tramos y quien lee los suma, así que no hace falta candado.
 */
@Injectable()
export class CajaNegraService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('CajaNegra');
  private readonly acumulador = new AcumuladorHora();
  private timer: ReturnType<typeof setInterval> | null = null;
  private bajando = false;

  constructor(private readonly prisma: PrismaService) {}

  get encendidaPorEntorno(): boolean {
    return process.env.CAJA_NEGRA !== '0';
  }

  onModuleInit(): void {
    if (!this.encendidaPorEntorno || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.bajar(), TRAMO_MS);
    this.timer.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    // Al apagarse el contenedor (un despliegue) se INTENTA guardar lo que iba del tramo, pero no está garantizado:
    // `main.ts` cierra el servidor y sale por su cuenta, y puede terminar antes de que esto llegue a la base. Por eso
    // se espera a lo más `PLAZO_VOLCADO_FINAL_MS`: una base lenta no debe retener el apagado. Lo que no alcance a
    // bajar (hasta un tramo de 10 minutos de conteo) se pierde.
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const plazo = new Promise<void>((resolver) => {
      reloj = setTimeout(resolver, PLAZO_VOLCADO_FINAL_MS);
      reloj.unref?.();
    });
    try {
      await Promise.race([this.bajar(), plazo]);
    } finally {
      clearTimeout(reloj);
    }
  }

  /** Lo llama el filtro de excepciones. Síncrono y a prueba de todo: una falla aquí no puede cambiar una respuesta. */
  registrar(ev: EventoError, ahoraMs: number = Date.now()): void {
    if (!this.encendidaPorEntorno) return;
    try {
      this.acumulador.registrar(ev, ahoraMs);
    } catch {
      // nada: la caja negra jamás estorba
    }
  }

  /** Baja el tramo según el interruptor. Devuelve qué hizo (para las pruebas). Nunca lanza. */
  async bajar(ahoraMs: number = Date.now()): Promise<{ modo: ModoPiloto; renglones: number; guardados: number }> {
    if (this.bajando || this.acumulador.pendientes === 0) return { modo: 'apagado', renglones: 0, guardados: 0 };
    this.bajando = true;
    try {
      const modo = await leerModoPiloto(this.prisma as any, CLAVE_CAJA_NEGRA, 'observar');
      const renglones = this.acumulador.vaciar(ahoraMs);
      if (modo === 'apagado') return { modo, renglones: renglones.length, guardados: 0 };

      const total = renglones.reduce((s, r) => s + r.n, 0);
      if (modo === 'observar') {
        const peor = [...renglones].sort((a, b) => b.n - a.n)[0];
        this.logger.log(
          `observar: ${total} errores en ${renglones.length} tipos este tramo` +
            (peor ? `; el más repetido: ${peor.metodo} ${peor.ruta} → ${peor.estado} ${peor.codigo ?? ''} ×${peor.n}` : ''),
        );
        return { modo, renglones: renglones.length, guardados: 0 };
      }

      const version = versionActual().corto;
      // `async` + `await` adentro: la consulta de Prisma corre al esperarla y debe correr con el bypass puesto.
      // Sin eso, desde una petición se guardaría con la empresa de quien llama en lugar de `companyId: null`.
      const r = await withTenantBypassAsync(async () => {
        return await this.prisma.auditLog.createMany({
          data: renglones.map((renglon) => ({
            entityType: ENTIDAD_CAJA_NEGRA,
            entityId: 0,
            action: ACCION_CAJA_NEGRA,
            source: FUENTE_CAJA_NEGRA,
            companyId: null,
            userId: null,
            changes: { ...renglon, version },
          })),
        });
      });
      return { modo, renglones: renglones.length, guardados: r.count };
    } catch (e) {
      // Lo del tramo se pierde: es preferible a reintentar contra una base enferma y crecer en memoria.
      this.logger.warn(`no se pudo guardar el tramo: ${(e as Error)?.name ?? 'error'}`);
      return { modo: 'apagado', renglones: 0, guardados: 0 };
    } finally {
      this.bajando = false;
    }
  }

  /** Resumen de las últimas `horas` (1 a 720): cada error distinto con sus veces, del que más pasó al que menos. */
  async resumen(horas: number, ahoraMs: number = Date.now()): Promise<{
    desde: string;
    horas: number;
    modo: ModoPiloto;
    total: number;
    tipos: number;
    cortado: boolean;
    errores: ResumenError[];
  }> {
    const h = Math.min(720, Math.max(1, Math.trunc(Number.isFinite(horas) ? horas : 24)));
    const desde = new Date(ahoraMs - h * 3_600_000);
    const modo = this.encendidaPorEntorno
      ? await leerModoPiloto(this.prisma as any, CLAVE_CAJA_NEGRA, 'observar')
      : 'apagado';
    // Los renglones se guardan sin empresa (`companyId: null`) y `AuditLog` se acota por empresa: con el filtro de la
    // petición puesto, esta lectura vería siempre cero. `async` + `await` adentro para que la consulta corra con bypass.
    const filas = await withTenantBypassAsync(async () => {
      return await this.prisma.auditLog.findMany({
        where: { entityType: ENTIDAD_CAJA_NEGRA, action: ACCION_CAJA_NEGRA, createdAt: { gte: desde } },
        select: { changes: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_FILAS_LECTURA,
      });
    });
    const errores = resumirRenglones(filas.map((f) => f.changes));
    return {
      desde: desde.toISOString(),
      horas: h,
      modo,
      total: errores.reduce((s, e) => s + e.veces, 0),
      tipos: errores.length,
      cortado: filas.length >= MAX_FILAS_LECTURA,
      errores: errores.slice(0, 200),
    };
  }
}
