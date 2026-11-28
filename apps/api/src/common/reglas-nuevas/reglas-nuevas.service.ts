import { Controller, Get, Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit, UseGuards } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { PERMISSIONS } from '../permissions.js';
import { workDateKey } from '../time/workday.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import {
  CLAVES_REGLA,
  CLAVE_TODAS_APAGADAS,
  REGLAS,
  claveDesde,
  claveDias,
  claveModo,
  decidirRegla,
  diasDeAprendizaje,
  modoEfectivo,
  ventanaVencida,
  type ClaveRegla,
  type Conteo,
  type ModoRegla,
} from './reglas-nuevas.js';

/** Cuánto vale el modo leído antes de volver a preguntar a la base. */
export const CACHE_REGLAS_MS = 30_000;
/** Cada cuánto se deja en el log lo contado, si hubo movimiento. */
export const VOLCADO_REGLAS_MS = 10 * 60_000;
/** Tope de celdas en memoria (empresa × regla × día). */
const MAX_CELDAS = 2_000;

const CERO: Conteo = { evaluadas: 0, choques: 0, aplicadas: 0 };

/**
 * Interruptor y contadores de las reglas nuevas (ver `reglas-nuevas.ts`).
 *
 * Los contadores viven en memoria y se pierden al reiniciar: cada 10 min se deja una línea en el log. La tabla que los
 * conserva llega con la tanda de migraciones; hasta entonces las ventanas de días son orientativas.
 * Nunca lanza: si la base falla rige el último modo leído, o `apagada` si nunca se leyó.
 */
@Injectable()
export class ReglasNuevasService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('ReglasNuevas');
  private modos: { leidoAt: number; valores: Map<string, string> } | null = null;
  private leyendo: Promise<Map<string, string> | null> | null = null;
  private conteos = new Map<string, Conteo>();
  private sinVolcar = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => this.volcar(), VOLCADO_REGLAS_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.volcar();
  }

  /**
   * ¿La regla actúa en este intento? `chocaria` = «aquí la regla habría hecho algo» (rechazar, responder «ya
   * guardado», avisar). Llamar también con `chocaria: false` cuando el intento no coincide, para saber la proporción.
   */
  async decidir(
    clave: ClaveRegla,
    datos: { companyId?: number | null; chocaria: boolean },
    ahora: number = Date.now(),
  ): Promise<{ aplicar: boolean; modo: ModoRegla }> {
    try {
      const modo = await this.modo(clave, ahora);
      const celda = `${datos.companyId ?? 0}|${clave}|${workDateKey(new Date(ahora))}`;
      if (!this.conteos.has(celda) && this.conteos.size >= MAX_CELDAS) return { aplicar: modo === 'activa' && datos.chocaria, modo };
      const r = decidirRegla(modo, datos.chocaria, this.conteos.get(celda) ?? CERO);
      if (modo !== 'apagada') {
        this.conteos.set(celda, r.conteo);
        this.sinVolcar.add(celda);
      }
      return { aplicar: r.aplicar, modo };
    } catch {
      return { aplicar: false, modo: 'apagada' };
    }
  }

  async modo(clave: ClaveRegla, ahora: number = Date.now()): Promise<ModoRegla> {
    const valores = await this.valores(ahora);
    if (!valores) return 'apagada';
    return modoEfectivo(clave, valores.get(claveModo(clave)), valores.get(CLAVE_TODAS_APAGADAS));
  }

  /** Lo que se le enseña a un administrador: cada regla con su modo y lo contado desde que arrancó este proceso. */
  async resumen(ahora: number = Date.now()) {
    const valores = (await this.valores(ahora)) ?? new Map<string, string>();
    const hoy = workDateKey(new Date(ahora));
    return {
      generadoAt: new Date(ahora).toISOString(),
      todasApagadas: modoEfectivo(CLAVES_REGLA[0]!, 'activa', valores.get(CLAVE_TODAS_APAGADAS)) === 'apagada',
      nota: 'Los conteos son de este proceso y se reinician en cada despliegue.',
      reglas: CLAVES_REGLA.map((clave) => {
        const dias = diasDeAprendizaje(clave, valores.get(claveDias(clave)));
        const desde = valores.get(claveDesde(clave)) ?? null;
        const modo = modoEfectivo(clave, valores.get(claveModo(clave)), valores.get(CLAVE_TODAS_APAGADAS));
        const porDia: Array<{ dia: string } & Conteo> = [];
        const total: Conteo = { ...CERO };
        for (const [celda, c] of this.conteos) {
          const [, k, dia] = celda.split('|');
          if (k !== clave) continue;
          const fila = porDia.find((f) => f.dia === dia);
          if (fila) {
            fila.evaluadas += c.evaluadas;
            fila.choques += c.choques;
            fila.aplicadas += c.aplicadas;
          } else porDia.push({ dia: dia!, ...c });
          total.evaluadas += c.evaluadas;
          total.choques += c.choques;
          total.aplicadas += c.aplicadas;
        }
        return {
          clave,
          descripcion: REGLAS[clave].descripcion,
          modo,
          dias,
          desde,
          listoParaDecidir: modo === 'aprendizaje' && ventanaVencida(desde, dias, hoy),
          total,
          porDia: porDia.sort((a, b) => (a.dia < b.dia ? 1 : -1)).slice(0, 14),
        };
      }),
    };
  }

  /** Deja en el log lo que se movió desde el último volcado. */
  volcar(): void {
    for (const celda of this.sinVolcar) {
      const c = this.conteos.get(celda);
      if (!c) continue;
      const [empresa, clave, dia] = celda.split('|');
      this.logger.log(`reglas-nuevas clave=${clave} empresa=${empresa} dia=${dia} evaluadas=${c.evaluadas} choques=${c.choques} aplicadas=${c.aplicadas}`);
    }
    this.sinVolcar.clear();
    // Lo de días pasados ya quedó en el log: se suelta para no crecer.
    const hoy = workDateKey(new Date());
    if (this.conteos.size > MAX_CELDAS / 2) {
      for (const celda of [...this.conteos.keys()]) if (!celda.endsWith(`|${hoy}`)) this.conteos.delete(celda);
    }
  }

  /** Solo para las pruebas. */
  reiniciar(): void {
    this.modos = null;
    this.leyendo = null;
    this.conteos.clear();
    this.sinVolcar.clear();
  }

  private async valores(ahora: number): Promise<Map<string, string> | null> {
    if (this.modos && ahora - this.modos.leidoAt >= 0 && ahora - this.modos.leidoAt < CACHE_REGLAS_MS) return this.modos.valores;
    if (!this.leyendo) {
      this.leyendo = withTenantBypassAsync(() =>
        this.prisma.systemSetting.findMany({
          where: { key: { startsWith: 'reglas.' } },
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          select: { key: true, value: true },
          take: 200,
        }),
      )
        // Con varias filas de la misma clave gana la más reciente (la última del orden).
        .then((filas) => new Map(filas.map((f) => [f.key, f.value] as [string, string])))
        .catch(() => null)
        .finally(() => {
          this.leyendo = null;
        });
    }
    const leidos = await this.leyendo;
    // Si la base falló rige lo último leído, y no se insiste hasta pasados otros 30 s.
    this.modos = { leidoAt: ahora, valores: leidos ?? this.modos?.valores ?? new Map([[CLAVE_TODAS_APAGADAS, 'true']]) };
    return this.modos.valores;
  }
}

@Controller('reglas-nuevas')
@UseGuards(RbacGuard)
export class ReglasNuevasController {
  constructor(private readonly reglas: ReglasNuevasService) {}

  @Get('resumen')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  resumen() {
    return this.reglas.resumen();
  }
}

/** Global: cualquier servicio puede pedir `ReglasNuevasService` (con `@Optional()` para no cambiar sus pruebas). */
@Global()
@Module({
  imports: [PrismaModule],
  controllers: [ReglasNuevasController],
  providers: [ReglasNuevasService],
  exports: [ReglasNuevasService],
})
export class ReglasNuevasModule {}
