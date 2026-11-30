import { Controller, ForbiddenException, Get, Injectable, Logger, UseGuards } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CurrentUser } from '../current-user.decorator.js';
import { PERMISSIONS } from '../permissions.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { esSuperAdmin } from '../tenant/module-policy.js';
import { EscalacionService } from '../escalacion/escalacion.service.js';
import { CLAVE_TODAS_APAGADAS, esVerdadero } from '../reglas-nuevas/reglas-nuevas.js';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service.js';
import { VigilanteReglasService } from '../vigilante/vigilante-reglas.service.js';
import { SaludIntegracionesService } from '../../health/salud-integraciones.service.js';
import { DECISIONES_PENDIENTES, type DecisionPendiente } from './decisiones-pendientes.js';
import { FUNCIONES_PILOTO, posicionDe, type FuncionPiloto, type PosicionFuncion } from './funciones-piloto.js';

/** Un bloque de la pantalla: o trae sus datos, o dice que no se pudo leer. Un bloque caído no tumba a los demás. */
export type Seccion<T> = { ok: true; datos: T } | { ok: false; error: string };

export type FuncionConPosicion = FuncionPiloto & { posicion: PosicionFuncion; conFila: boolean; ilegible: boolean };

export type ResumenControl = {
  generadoAt: string;
  /** Lo que el vigilante encontró mal en los datos (mismo cuerpo que `GET /api/vigilante/reglas`). */
  hallazgos: Seccion<Awaited<ReturnType<VigilanteReglasService['resumen']>>>;
  /** Las reglas en aprendizaje y sus conteos (mismo cuerpo que `GET /api/reglas-nuevas/resumen`). */
  reglas: Seccion<Awaited<ReturnType<ReglasNuevasService['resumen']>>>;
  /** Lo que espera el sí de alguien (mismo cuerpo que `GET /api/escalacion/resumen`). */
  escalacion: Seccion<Awaited<ReturnType<EscalacionService['resumen']>>>;
  /** Salud de las integraciones (mismo cuerpo que `GET /api/health/integraciones`). */
  salud: Seccion<Awaited<ReturnType<SaludIntegracionesService['todos']>>>;
  /** Cada función de Piloto con la posición en que corre hoy, y si el botón rojo está oprimido. */
  funciones: Seccion<{ botonRojo: boolean; funciones: FuncionConPosicion[] }>;
  /** «Pide tu sí»: lista escrita a mano de lo que espera la decisión de dirección. */
  pendientes: Seccion<readonly DecisionPendiente[]>;
};

/** Cuánto se espera a cada bloque antes de darlo por no leído (el vigilante corre 43 consultas la primera vez). */
export const ESPERA_POR_BLOQUE_MS = 15_000;
const NO_SE_PUDO = 'No se pudo leer este bloque. Los demás siguen al día.';
const TARDO = 'Este bloque tardó demasiado en responder. Vuelve a intentarlo en un momento.';

/**
 * Centro de control de Nexara Piloto: junta en UNA respuesta lo que ya calculan sus piezas (vigilante, reglas en
 * aprendizaje, escalación, salud, interruptores) para que la pantalla no haga seis llamadas.
 *
 * NO recalcula ni decide nada: cada bloque es el resumen de su dueño, tal cual. No escribe (cambiar un interruptor
 * sigue siendo `PUT /api/settings`). Cruza empresas, como sus fuentes: solo la plataforma.
 */
@Injectable()
export class ControlService {
  private readonly logger = new Logger('CentroDeControl');

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  async resumen(ahora: Date = new Date()): Promise<ResumenControl> {
    const [hallazgos, reglas, escalacion, salud, funciones] = await Promise.all([
      this.bloque('hallazgos', () => this.servicio(VigilanteReglasService).resumen()),
      this.bloque('reglas', () => this.servicio(ReglasNuevasService).resumen()),
      this.bloque('escalacion', () => this.servicio(EscalacionService).resumen()),
      this.bloque('salud', () => this.servicio(SaludIntegracionesService).todos()),
      this.bloque('funciones', () => this.funciones()),
    ]);
    return {
      generadoAt: ahora.toISOString(),
      hallazgos,
      reglas,
      escalacion,
      salud,
      funciones,
      pendientes: { ok: true, datos: DECISIONES_PENDIENTES },
    };
  }

  /** La posición de cada función: una sola lectura de `system_settings` (la tabla es de la plataforma, sin filtro de empresa). */
  async funciones(): Promise<{ botonRojo: boolean; funciones: FuncionConPosicion[] }> {
    const claves = [...FUNCIONES_PILOTO.map((f) => f.clave), CLAVE_TODAS_APAGADAS];
    const filas = (await this.prisma.systemSetting.findMany({
      where: { key: { in: claves } },
      select: { key: true, value: true },
      orderBy: { id: 'asc' },
    })) as Array<{ key: string; value: string }>;
    const guardado = new Map<string, string>();
    for (const f of filas) if (!guardado.has(f.key)) guardado.set(f.key, f.value);
    return {
      // Misma lectura que las reglas (`esVerdadero`): cualquier valor que no sea un «no» claro cuenta como oprimido.
      botonRojo: guardado.has(CLAVE_TODAS_APAGADAS) && esVerdadero(guardado.get(CLAVE_TODAS_APAGADAS)),
      funciones: FUNCIONES_PILOTO.map((f) => ({ ...f, ...posicionDe(f, guardado.get(f.clave)) })),
    };
  }

  /** Busca al dueño de un bloque sin atar los módulos entre sí (mismo patrón que `common/idempotency` y `deshacer`). */
  private servicio<T>(tipo: new (...args: never[]) => T): T {
    return this.moduleRef.get(tipo as never, { strict: false }) as T;
  }

  /** Corre un bloque con tope de tiempo. Lo que falle queda en el log del servidor; a la pantalla solo va un texto llano. */
  private async bloque<T>(nombre: string, leer: () => Promise<T>): Promise<Seccion<T>> {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    try {
      const datos = await Promise.race([
        Promise.resolve().then(leer),
        new Promise<never>((_, rechazar) => {
          reloj = setTimeout(() => rechazar(new TardoDemasiado()), ESPERA_POR_BLOQUE_MS);
          reloj.unref?.();
        }),
      ]);
      return { ok: true, datos };
    } catch (err) {
      const tardo = err instanceof TardoDemasiado;
      this.logger.warn(`bloque «${nombre}»: ${tardo ? 'pasó del tope de espera' : (err as Error)?.name ?? 'error'}`);
      return { ok: false, error: tardo ? TARDO : NO_SE_PUDO };
    } finally {
      if (reloj) clearTimeout(reloj);
    }
  }
}

class TardoDemasiado extends Error {}

@Controller('control')
@UseGuards(RbacGuard)
export class ControlController {
  constructor(private readonly control: ControlService) {}

  /**
   * Junta datos de todas las empresas (hallazgos, aprobaciones atoradas) y los interruptores que rigen para todas:
   * `CONSOLE_ADMIN` lo tienen también el CEO y la dirección de cada empresa, así que además se exige ser de la plataforma.
   */
  @Get('resumen')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  resumen(@CurrentUser() user: unknown) {
    if (!esSuperAdmin(user as never)) {
      throw new ForbiddenException('El Centro de control es de la plataforma: junta lo de todas las empresas.');
    }
    return this.control.resumen();
  }
}
