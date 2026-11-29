import { Controller, ForbiddenException, Get, Injectable, Logger, Module, UseGuards } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { runScheduledJob } from '../cron/run-scheduled-job.js';
import { CurrentUser } from '../current-user.decorator.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { ROLES } from '../rbac/roles.v2.js';
import { PERMISSIONS } from '../permissions.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { rutaDeRegistro } from '../registros/tipos-registro.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import { REGLAS_VIGILANTE, esConsultaSegura, type ReglaVigilante } from './reglas-vigilante.js';

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `observar` (revisa y enseña; nunca corrige). */
export const CLAVE_VIGILANTE_REGLAS = 'piloto.vigilante_reglas';
/** Cuántos registros se traen por regla como muestra. Uno más para saber si hay más. */
export const MUESTRA_VIGILANTE = 50;
/** Tope de cada consulta EN LA BASE: pasado esto Postgres la cancela y suelta la conexión (`SET LOCAL statement_timeout`). */
export const TOPE_REGLA_MS = 8_000;
/** Cuánto más espera el servicio por la respuesta antes de rendirse: es la segunda red, la primera es la base. */
export const MARGEN_ESPERA_MS = 2_000;
/** Cuánto vale una revisión antes de repetirla al pedir el resumen. */
export const VIGENCIA_REVISION_MS = 10 * 60_000;

export type ResultadoRegla = {
  id: string;
  area: string;
  debe: string;
  importante: boolean;
  arregloSeguro: boolean;
  estado: 'cumple' | 'rota' | 'sin_dato';
  /** Cuántos registros la rompen (tope `MUESTRA_VIGILANTE`; `hayMas` dice si son más). */
  rotos: number;
  hayMas: boolean;
  muestra: Array<{ id: number; ruta: string | null }>;
  ms: number;
};

export type RevisionVigilante = {
  modo: ModoPiloto;
  revisadoAt: string | null;
  reglas: ResultadoRegla[];
  rotas: number;
  importantesRotas: number;
  sinDato: number;
};

/**
 * Vigilante de reglas: corre las consultas de `reglas-vigilante.ts`, cuenta y enseña. Solo lee.
 *
 * No guarda nada en la base (la última revisión vive en memoria; la tabla de hallazgos llega con las migraciones) y no
 * avisa a nadie todavía: se consulta en `GET /api/vigilante/reglas`. Cada mañana deja una línea en el log.
 */
@Injectable()
export class VigilanteReglasService {
  private readonly logger = new Logger('VigilanteReglas');
  private ultima: { at: number; reglas: ResultadoRegla[] } | null = null;
  private enCurso: Promise<ResultadoRegla[]> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** El interruptor va DENTRO del trabajo (regla del catálogo de tareas). */
  @Cron('40 7 * * *', { name: 'vigilante-reglas', timeZone: 'America/Mexico_City' })
  async cron(): Promise<void> {
    await runScheduledJob('vigilante:reglas', this.logger, async () => {
      const r = await this.resumen(Date.now(), true);
      if (r.modo !== 'apagado') {
        this.logger.log(`reglas revisadas: ${r.reglas.length}; rotas: ${r.rotas} (importantes: ${r.importantesRotas}); sin dato: ${r.sinDato}`);
      }
    });
  }

  async resumen(ahora: number = Date.now(), forzar = false, reglas: readonly ReglaVigilante[] = REGLAS_VIGILANTE): Promise<RevisionVigilante> {
    const modo = await leerModoPiloto(this.prisma as any, CLAVE_VIGILANTE_REGLAS, 'observar');
    if (modo === 'apagado') return { modo, revisadoAt: null, reglas: [], rotas: 0, importantesRotas: 0, sinDato: 0 };
    const vigente = this.ultima && ahora - this.ultima.at >= 0 && ahora - this.ultima.at < VIGENCIA_REVISION_MS;
    if (forzar || !vigente) {
      if (!this.enCurso) {
        this.enCurso = this.revisar(reglas).finally(() => {
          this.enCurso = null;
        });
      }
      this.ultima = { at: ahora, reglas: await this.enCurso };
    }
    const lista = this.ultima!.reglas;
    return {
      modo,
      revisadoAt: new Date(this.ultima!.at).toISOString(),
      reglas: lista,
      rotas: lista.filter((r) => r.estado === 'rota').length,
      importantesRotas: lista.filter((r) => r.estado === 'rota' && r.importante).length,
      sinDato: lista.filter((r) => r.estado === 'sin_dato').length,
    };
  }

  /** Corre las reglas una por una (no en paralelo: son para una base en producción). */
  private async revisar(reglas: readonly ReglaVigilante[]): Promise<ResultadoRegla[]> {
    const salida: ResultadoRegla[] = [];
    for (const regla of reglas) {
      const t0 = Date.now();
      const base = { id: regla.id, area: regla.area, debe: regla.debe, importante: regla.importante, arregloSeguro: regla.arregloSeguro };
      try {
        if (!esConsultaSegura(regla.sql)) throw new Error('consulta no permitida');
        const filas = await conTope(this.consultar(regla.sql), TOPE_REGLA_MS + MARGEN_ESPERA_MS);
        const ids = filas.map((f) => Number(f.id)).filter((n) => Number.isInteger(n) && n > 0);
        const muestra = ids.slice(0, MUESTRA_VIGILANTE);
        salida.push({
          ...base,
          estado: ids.length ? 'rota' : 'cumple',
          rotos: muestra.length,
          hayMas: ids.length > MUESTRA_VIGILANTE,
          muestra: muestra.slice(0, 10).map((id) => ({ id, ruta: regla.tipo ? rutaDeRegistro(regla.tipo, id) : null })),
          ms: Date.now() - t0,
        });
      } catch (e) {
        // El texto del error no sale de aquí: puede traer datos.
        this.logger.warn(`regla ${regla.id} sin dato: ${(e as Error)?.name ?? 'error'}`);
        salida.push({ ...base, estado: 'sin_dato', rotos: 0, hayMas: false, muestra: [], ms: Date.now() - t0 });
      }
    }
    return salida;
  }

  /**
   * Una consulta con tope REAL en la base: va en una transacción que antes fija `statement_timeout`, así que si pasa
   * del tope (o espera un bloqueo de tabla) Postgres la cancela y la conexión vuelve al pool. Dejar de esperar la
   * promesa no basta: la consulta seguiría viva y ocupando su conexión.
   * El `async/await` va DENTRO del bypass: una consulta de Prisma corre al esperarla, no al crearla.
   */
  private consultar(sql: string): Promise<Array<{ id: unknown }>> {
    return withTenantBypassAsync(async () => {
      const [, filas] = await this.prisma.$transaction([
        this.prisma.$executeRawUnsafe(`SET LOCAL statement_timeout = ${TOPE_REGLA_MS}`),
        this.prisma.$queryRawUnsafe<Array<{ id: unknown }>>(`${sql} LIMIT ${MUESTRA_VIGILANTE + 1}`),
      ]);
      return filas;
    });
  }
}

function conTope<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error('tope')), ms);
    reloj.unref?.();
  });
  return Promise.race([promesa, tope]).finally(() => clearTimeout(reloj));
}

/**
 * ¿Es de la plataforma (desarrollo y dirección general) y no solo administrador de una empresa? Se lee igual que
 * `RbacGuard` y `SoloPlataformaGuard`. `console.admin` NO basta: lo tienen el CEO y la dirección de cada empresa.
 */
function esDePlataforma(user: any): boolean {
  return Boolean(user?.isSuperAdmin || user?.superadmin || user?.role === ROLES.SUPER_ADMIN || user?.roleKey === ROLES.SUPER_ADMIN);
}

@Controller('vigilante')
@UseGuards(RbacGuard)
export class VigilanteReglasController {
  constructor(private readonly vigilante: VigilanteReglasService) {}

  /**
   * Es de la plataforma entera: las consultas son SQL crudo y cruzan empresas (ids y rutas de registros de todas). Por
   * eso, además del permiso de consola, pide ser de la plataforma.
   */
  @Get('reglas')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  reglas(@CurrentUser() user: any) {
    if (!esDePlataforma(user)) throw new ForbiddenException('Solo la plataforma ve las reglas del vigilante: revisan los datos de todas las empresas.');
    return this.vigilante.resumen();
  }
}

@Module({
  imports: [PrismaModule],
  controllers: [VigilanteReglasController],
  providers: [VigilanteReglasService],
  exports: [VigilanteReglasService],
})
export class VigilanteReglasModule {}
