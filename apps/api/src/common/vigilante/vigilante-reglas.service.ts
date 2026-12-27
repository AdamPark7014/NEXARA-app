import { Controller, ForbiddenException, Get, Injectable, Logger, Module, Optional, UseGuards } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { runScheduledJob } from '../cron/run-scheduled-job.js';
import { CurrentUser } from '../current-user.decorator.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { PERMISSIONS } from '../permissions.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { rutaDeRegistro } from '../registros/tipos-registro.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import { conTope } from './con-tope.js';
import { esDePlataforma } from './es-de-plataforma.js';
import { lecturaDeFilas, type FilaRegla, type LecturaRegla } from './hallazgos-vigilante.js';
import { fraseDeHallazgo } from './frases-hallazgo.js';
import { VigilanteHallazgosController } from './hallazgos-vigilante.controller.js';
import { HallazgosVigilanteService } from './hallazgos-vigilante.service.js';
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
  /** `nombre`: solo en registros de persona. */
  muestra: Array<{ id: number; ruta: string | null; nombre?: string }>;
  ms: number;
  /**
   * Solo con `piloto.vigilante_hallazgos` en `activo`: cuántos hallazgos de esta regla siguen abiertos en la tabla
   * (puede ser más que `rotos`, que solo cuenta la muestra de esta revisión)…
   */
  abiertos?: number;
  /** …y desde cuándo: la PRIMERA vez que se vio roto el más antiguo de ellos (ISO), o `null` si no hay abiertos. */
  desde?: string | null;
  /** Lo que pasa, en palabras («3 personas son su propio jefe»). Solo si está rota. */
  pasa?: string;
};

/** Cuántos registros siguen contando: con hallazgos guardados, los que nadie descartó; si no, los de la muestra. */
export const vigentesDe = (r: Pick<ResultadoRegla, 'rotos' | 'abiertos'>): number => r.abiertos ?? r.rotos;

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
 * La última revisión vive en memoria y no avisa a nadie todavía: se consulta en `GET /api/vigilante/reglas`. Cada
 * mañana deja una línea en el log. Con `piloto.vigilante_hallazgos` en `activo` además guarda lo roto en la tabla
 * `piloto_hallazgos` (ver `hallazgos-vigilante.ts`); sin ese interruptor no toca la tabla y todo es como antes.
 */
@Injectable()
export class VigilanteReglasService {
  private readonly logger = new Logger('VigilanteReglas');
  private ultima: { at: number; reglas: ResultadoRegla[] } | null = null;
  private enCurso: Promise<ResultadoRegla[]> | null = null;
  /** Lo guardado de cada revisión y la lectura de la tabla. `@Optional()` para que las pruebas lo armen con solo Prisma. */
  readonly hallazgos: HallazgosVigilanteService;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() hallazgos?: HallazgosVigilanteService,
  ) {
    this.hallazgos = hallazgos ?? new HallazgosVigilanteService(prisma);
  }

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
        this.enCurso = this.revisarYGuardar(reglas).finally(() => {
          this.enCurso = null;
        });
      }
      this.ultima = { at: ahora, reglas: await this.enCurso };
    } else {
      await this.recontarAbiertos();
    }
    // Una regla cuyos hallazgos se descartaron todos («es un falso positivo») deja de contar como rota. Si la consulta
    // llegó a su tope no se sabe: puede haber más que nadie ha visto.
    const lista = this.ultima!.reglas.map((r): ResultadoRegla => {
      if (r.estado !== 'rota') return r;
      const n = vigentesDe(r);
      if (n === 0 && !r.hayMas) return { ...r, estado: 'cumple' };
      return { ...r, pasa: fraseDeHallazgo(r.id, n || r.rotos, r.hayMas, r.debe) };
    });
    return {
      modo,
      revisadoAt: new Date(this.ultima!.at).toISOString(),
      reglas: lista,
      rotas: lista.filter((r) => r.estado === 'rota').length,
      importantesRotas: lista.filter((r) => r.estado === 'rota' && r.importante).length,
      sinDato: lista.filter((r) => r.estado === 'sin_dato').length,
    };
  }

  /** Entre revisiones alguien pudo descartar un hallazgo: se vuelven a contar los abiertos sin repetir las consultas. */
  private async recontarAbiertos(): Promise<void> {
    if (!this.ultima) return;
    const abiertos = await this.hallazgos.abiertosPorRegla();
    if (!abiertos) return;
    for (const r of this.ultima.reglas) {
      if (r.abiertos === undefined) continue;
      r.abiertos = abiertos.get(r.id)?.abiertos ?? 0;
      r.desde = abiertos.get(r.id)?.desde ?? null;
    }
  }

  /**
   * Una revisión completa: corre las reglas y, si `piloto.vigilante_hallazgos` lo pide, guarda lo que vio. Va dentro de
   * la promesa compartida (`enCurso`), así que dos peticiones a la vez cuentan UNA revisión y se guarda UNA vez.
   * Guardar nunca lanza: una falla de la tabla nueva no puede tumbar la revisión.
   */
  private async revisarYGuardar(reglas: readonly ReglaVigilante[]): Promise<ResultadoRegla[]> {
    const { resultados, lecturas } = await this.revisar(reglas);
    try {
      await this.hallazgos.registrar(lecturas, resultados);
    } catch {
      // `registrar` ya atrapa todo; esto es la segunda red.
    }
    return resultados;
  }

  /**
   * Corre las reglas una por una (no en paralelo: son para una base en producción). Además de lo que enseña, anota de
   * cada una lo que necesita el guardado de hallazgos (`lecturas`): los ids vistos y si la regla se leyó completa.
   */
  private async revisar(reglas: readonly ReglaVigilante[]): Promise<{ resultados: ResultadoRegla[]; lecturas: LecturaRegla[] }> {
    const salida: ResultadoRegla[] = [];
    const lecturas: LecturaRegla[] = [];
    for (const regla of reglas) {
      const t0 = Date.now();
      const base = { id: regla.id, area: regla.area, debe: regla.debe, importante: regla.importante, arregloSeguro: regla.arregloSeguro };
      try {
        if (!esConsultaSegura(regla.sql)) throw new Error('consulta no permitida');
        const filas = await conTope(this.consultar(regla.sql), TOPE_REGLA_MS + MARGEN_ESPERA_MS);
        const ids = filas.map((f) => Number(f.id)).filter((n) => Number.isInteger(n) && n > 0);
        const muestra = ids.slice(0, MUESTRA_VIGILANTE);
        const estado = ids.length ? 'rota' : 'cumple';
        // Completa = la consulta no llegó a su tope de filas. Si llegó, lo que no vino NO está resuelto.
        const lectura = lecturaDeFilas(filas, MUESTRA_VIGILANTE);
        salida.push({
          ...base,
          estado,
          rotos: muestra.length,
          hayMas: ids.length > MUESTRA_VIGILANTE,
          muestra: muestra.slice(0, 10).map((id) => ({ id, ruta: regla.tipo ? rutaDeRegistro(regla.tipo, id) : null })),
          ms: Date.now() - t0,
        });
        lecturas.push({ reglaId: regla.id, tipo: regla.tipo, estado, vistos: lectura.vistos, completa: lectura.completa, ventanaMovil: regla.ventanaMovil === true });
      } catch (e) {
        // El texto del error no sale de aquí: puede traer datos.
        this.logger.warn(`regla ${regla.id} sin dato: ${(e as Error)?.name ?? 'error'}`);
        salida.push({ ...base, estado: 'sin_dato', rotos: 0, hayMas: false, muestra: [], ms: Date.now() - t0 });
        // Falló, tardó más que su tope o no era una consulta permitida: no se vio, así que tampoco se cierra nada.
        lecturas.push({ reglaId: regla.id, tipo: regla.tipo, estado: 'sin_dato', vistos: [], completa: false });
      }
    }
    await this.ponerNombres(salida, new Set(reglas.filter((r) => r.tipo === 'User').map((r) => r.id)));
    return { resultados: salida, lecturas };
  }

  /** «Persona #16» no le dice nada a nadie. Sin nombres la revisión sigue igual. */
  private async ponerNombres(resultados: ResultadoRegla[], dePersonas: ReadonlySet<string>): Promise<void> {
    const muestras = resultados.filter((r) => dePersonas.has(r.id)).flatMap((r) => r.muestra);
    if (!muestras.length) return;
    try {
      const personas = await withTenantBypassAsync(
        async () => await this.prisma.user.findMany({ where: { id: { in: [...new Set(muestras.map((m) => m.id))] } }, select: { id: true, nombre: true } }),
      );
      const nombres = new Map(personas.map((p) => [p.id, p.nombre?.trim()]));
      for (const m of muestras) {
        const nombre = nombres.get(m.id);
        if (nombre) m.nombre = nombre;
      }
    } catch (e) {
      this.logger.warn(`sin nombres de personas: ${(e as Error)?.name ?? 'error'}`);
    }
  }

  /**
   * Una consulta con tope REAL en la base: va en una transacción que antes fija `statement_timeout`, así que si pasa
   * del tope (o espera un bloqueo de tabla) Postgres la cancela y la conexión vuelve al pool. Dejar de esperar la
   * promesa no basta: la consulta seguiría viva y ocupando su conexión.
   * El `async/await` va DENTRO del bypass: una consulta de Prisma corre al esperarla, no al crearla.
   */
  private consultar(sql: string): Promise<FilaRegla[]> {
    return withTenantBypassAsync(async () => {
      const [, filas] = await this.prisma.$transaction([
        this.prisma.$executeRawUnsafe(`SET LOCAL statement_timeout = ${TOPE_REGLA_MS}`),
        this.prisma.$queryRawUnsafe<FilaRegla[]>(`${sql} LIMIT ${MUESTRA_VIGILANTE + 1}`),
      ]);
      return filas;
    });
  }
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
  controllers: [VigilanteReglasController, VigilanteHallazgosController],
  providers: [VigilanteReglasService, HallazgosVigilanteService],
  exports: [VigilanteReglasService],
})
export class VigilanteReglasModule {}
