import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Injectable, Logger, Put, Query, UseGuards } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { ParametrosService } from '../../parametros/parametros.service.js';
import { CurrentUser } from '../current-user.decorator.js';
import { PERMISSIONS } from '../permissions.js';
import { olvidarModoPiloto } from '../piloto/interruptor-piloto.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { CurrentCompanyId } from '../tenant/current-company.decorator.js';
import { esSuperAdmin } from '../tenant/module-policy.js';
import { workDateKey } from '../time/workday.js';
import { VisibilidadService } from '../visibilidad/visibilidad.service.js';
import { EscalacionService } from '../escalacion/escalacion.service.js';
import { CLAVES_REGLA, CLAVE_TODAS_APAGADAS, claveDesde, claveModo, esVerdadero, interpretarModoRegla, type ClaveRegla, type ModoRegla } from '../reglas-nuevas/reglas-nuevas.js';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service.js';
import { VigilanteReglasService } from '../vigilante/vigilante-reglas.service.js';
import { SaludIntegracionesService } from '../../health/salud-integraciones.service.js';
import { decisionesDeHoy, type DecisionPendiente } from './decisiones-pendientes.js';
import { FUNCIONES_PILOTO, posicionDe, type FuncionPiloto, type PosicionFuncion } from './funciones-piloto.js';
import { INTERRUPTORES, posicionDeInterruptor, type Interruptor } from './interruptores.js';
import { loQueHizoSola, type LoQueHizo } from './lo-que-hizo.js';

/** Un bloque de la pantalla: o trae sus datos, o dice que no se pudo leer. Un bloque caído no tumba a los demás. */
export type Seccion<T> = { ok: true; datos: T } | { ok: false; error: string };

export type FuncionConPosicion = FuncionPiloto & { posicion: PosicionFuncion; conFila: boolean; ilegible: boolean; desde: string | null };
export type InterruptorConPosicion = Omit<Interruptor, 'desde'> & { posicion: PosicionFuncion; desde: string | null };

export type ResumenControl = {
  generadoAt: string;
  /** Lo que el vigilante encontró mal en los datos (mismo cuerpo que `GET /api/vigilante/reglas`). */
  hallazgos: Seccion<Awaited<ReturnType<VigilanteReglasService['resumen']>>>;
  /** Lo que Nexara hizo sola en las últimas 24 horas, en la empresa de quien mira. */
  hizo: Seccion<LoQueHizo>;
  /** Las reglas en aprendizaje y sus conteos (mismo cuerpo que `GET /api/reglas-nuevas/resumen`). */
  reglas: Seccion<Awaited<ReturnType<ReglasNuevasService['resumen']>>>;
  /** Lo que espera el sí de alguien (mismo cuerpo que `GET /api/escalacion/resumen`). */
  escalacion: Seccion<Awaited<ReturnType<EscalacionService['resumen']>>>;
  /** Salud de las integraciones (mismo cuerpo que `GET /api/health/integraciones`). */
  salud: Seccion<Awaited<ReturnType<SaludIntegracionesService['todos']>>>;
  /** Cada función con la posición en que corre hoy, y si el botón rojo está oprimido. */
  funciones: Seccion<{ botonRojo: boolean; funciones: FuncionConPosicion[] }>;
  /** Lo demás que hace o exige sola: reglas de la empresa, interruptores generales y lo que está fijo. */
  interruptores: Seccion<InterruptorConPosicion[]>;
  /** «Pide tu sí»: lo que espera la decisión de dirección y sigue sin hacerse. */
  pendientes: Seccion<readonly DecisionPendiente[]>;
};

export type AjusteHecho = { clave: string; antes: PosicionFuncion; ahora: PosicionFuncion };

/** Cuánto se espera a cada bloque antes de darlo por no leído (el vigilante corre 43 consultas la primera vez). */
export const ESPERA_POR_BLOQUE_MS = 15_000;
const NO_SE_PUDO = 'No se pudo leer este bloque. Los demás siguen al día.';
const TARDO = 'Este bloque tardó demasiado en responder. Vuelve a intentarlo en un momento.';

const A_REGLA: Record<PosicionFuncion, ModoRegla> = { apagado: 'apagada', observar: 'aprendizaje', activo: 'activa' };
const DE_REGLA: Record<ModoRegla, PosicionFuncion> = { apagada: 'apagado', aprendizaje: 'observar', activa: 'activo' };
const esRegla = (clave: string): clave is ClaveRegla => (CLAVES_REGLA as readonly string[]).includes(clave);

/**
 * Centro de control: junta en UNA respuesta lo que ya calculan sus piezas (vigilante, reglas en aprendizaje, escalación,
 * salud, interruptores) y lo que Nexara hizo sola, para que la pantalla no haga ocho llamadas.
 *
 * Lo que enseña es el resumen de cada dueño, tal cual. Lo único que escribe es `mover`: la posición de una regla.
 * Cruza empresas, como sus fuentes: solo la plataforma.
 */
@Injectable()
export class ControlService {
  private readonly logger = new Logger('CentroDeControl');

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRef: ModuleRef,
  ) {}

  /** `revisar`: vuelve a mirar los datos y las aprobaciones ahora, en vez de enseñar la última revisión (10 y 5 min). */
  async resumen(companyId: number | null = null, revisar = false, ahora: Date = new Date()): Promise<ResumenControl> {
    const [hallazgos, hizo, reglas, escalacion, salud, funciones, interruptores] = await Promise.all([
      this.bloque('hallazgos', () => this.servicio(VigilanteReglasService).resumen(ahora.getTime(), revisar)),
      this.bloque('hizo', () => loQueHizoSola(this.prisma, companyId, ahora)),
      this.bloque('reglas', () => this.servicio(ReglasNuevasService).resumen()),
      this.bloque('escalacion', () => this.servicio(EscalacionService).resumen(ahora, revisar)),
      this.bloque('salud', () => this.servicio(SaludIntegracionesService).todos()),
      this.bloque('funciones', () => this.funciones()),
      this.bloque('interruptores', () => this.interruptores(companyId)),
    ]);
    const pendientes = await this.bloque('pendientes', async () => {
      const pasosSinAprobador = await this.pasosSinAprobador().catch(() => null);
      const posiciones = new Map<string, string>([
        ...(funciones.ok ? funciones.datos.funciones.map((f) => [f.clave, f.posicion] as const) : []),
        ...(interruptores.ok ? interruptores.datos.map((i) => [i.clave, i.posicion] as const) : []),
      ]);
      const lecturas = salud.ok ? (salud.datos as Record<string, { estado?: string }>) : {};
      return decisionesDeHoy({
        posicion: (clave) => posiciones.get(clave) ?? null,
        salud: (id) => lecturas[id]?.estado ?? null,
        pasosSinAprobador,
        llaveDeSalud: Boolean((process.env.HEALTH_READ_TOKEN ?? '').trim()),
      });
    });
    return { generadoAt: ahora.toISOString(), hallazgos, hizo, reglas, escalacion, salud, funciones, interruptores, pendientes };
  }

  /** La posición de cada función: una sola lectura de `system_settings` (la tabla es de la plataforma, sin filtro de empresa). */
  async funciones(): Promise<{ botonRojo: boolean; funciones: FuncionConPosicion[] }> {
    const guardado = await this.guardados([...FUNCIONES_PILOTO.map((f) => f.clave), CLAVE_TODAS_APAGADAS]);
    return {
      // Misma lectura que las reglas (`esVerdadero`): cualquier valor que no sea un «no» claro cuenta como oprimido.
      botonRojo: guardado.has(CLAVE_TODAS_APAGADAS) && esVerdadero(guardado.get(CLAVE_TODAS_APAGADAS)!.valor),
      funciones: FUNCIONES_PILOTO.map((f) => ({ ...f, ...posicionDe(f, guardado.get(f.clave)?.valor), desde: guardado.get(f.clave)?.desde ?? null })),
    };
  }

  async interruptores(companyId: number | null): Promise<InterruptorConPosicion[]> {
    const claves = (tipo: Interruptor['tipo']) => INTERRUPTORES.filter((i) => i.tipo === tipo).map((i) => i.clave);
    const [plataforma, empresa] = await Promise.all([
      this.prendidosDePlataforma(claves('plataforma')),
      this.guardados(claves('parametro'), companyId),
    ]);
    return INTERRUPTORES.map(({ desde, ...i }) => {
      const fila = i.tipo === 'plataforma' ? plataforma.get(i.clave) : i.tipo === 'parametro' ? empresa.get(i.clave) : undefined;
      return { ...i, posicion: posicionDeInterruptor(i, fila?.valor), desde: i.tipo === 'fija' ? desde ?? null : fila?.desde ?? null };
    });
  }

  /**
   * Mueve una regla de «Cuánto hace Nexara sola» (o el botón rojo) y dice de dónde a dónde, para poder deshacerlo.
   * Las claves de la plataforma pueden tener una fila por empresa y rigen para todas: se escriben TODAS sus filas, para
   * que ninguna vieja siga mandando.
   */
  async mover(actorId: number, companyId: number | null, clave: string, a: PosicionFuncion): Promise<AjusteHecho> {
    const hecho = await this.aplicar(actorId, companyId, clave, a);
    if (hecho.antes !== hecho.ahora) {
      await this.servicio(AuditService)
        .log({ entityType: 'CentroDeControl', entityId: 0, action: 'UPDATE', changes: hecho, companyId }, actorId)
        .catch((e: unknown) => this.logger.warn(`el cambio de ${clave} no quedó en la bitácora: ${(e as Error)?.name ?? 'error'}`));
    }
    return hecho;
  }

  private async aplicar(actorId: number, companyId: number | null, clave: string, a: PosicionFuncion): Promise<AjusteHecho> {
    if (clave === CLAVE_TODAS_APAGADAS) {
      if (a === 'observar') throw new BadRequestException('Las reglas nuevas se apagan o se vuelven a prender.');
      const antes = (await this.guardados([clave])).get(clave)?.valor;
      await this.escribir(clave, a === 'activo' ? 'true' : 'false', 'reglas', 'Apagar todas las reglas nuevas');
      this.servicio(ReglasNuevasService).olvidarModos();
      return { clave, antes: esVerdadero(antes) ? 'activo' : 'apagado', ahora: a };
    }

    if (esRegla(clave)) {
      const filas = await this.guardados([claveModo(clave), claveDesde(clave)]);
      const antes = DE_REGLA[interpretarModoRegla(filas.get(claveModo(clave))?.valor) ?? 'aprendizaje'];
      await this.escribir(claveModo(clave), A_REGLA[a], 'reglas', clave);
      // Los días de aprendizaje cuentan desde aquí si estaba apagada, o si nadie había puesto la fecha.
      if (a === 'observar' && antes !== 'observar' && (antes === 'apagado' || !filas.has(claveDesde(clave)))) {
        await this.escribir(claveDesde(clave), workDateKey(new Date()), 'reglas', clave);
      }
      this.servicio(ReglasNuevasService).olvidarModos();
      return { clave, antes, ahora: a };
    }

    const funcion = FUNCIONES_PILOTO.find((f) => f.clave === clave);
    if (funcion) {
      const { posicion: antes } = posicionDe(funcion, (await this.guardados([clave])).get(clave)?.valor);
      // La categoría es la primera parte de la clave: así la fila sale junto a las de su tema en Parámetros.
      await this.escribir(clave, a, clave.split('.')[0]!, funcion.titulo);
      olvidarModoPiloto(clave);
      return { clave, antes, ahora: a };
    }

    const interruptor = INTERRUPTORES.find((i) => i.clave === clave);
    if (!interruptor) throw new BadRequestException('Esa regla no existe.');
    if (interruptor.tipo === 'fija') throw new BadRequestException(`«${interruptor.titulo}» siempre está activa.`);
    if (a === 'observar') throw new BadRequestException(`«${interruptor.titulo}» no tiene aprendizaje: está activa o apagada.`);
    const antes = (await this.interruptores(companyId)).find((i) => i.clave === clave)!.posicion;
    if (interruptor.tipo === 'parametro') {
      if (!companyId) throw new BadRequestException('Elige primero la empresa: esta regla es de cada una.');
      await this.servicio(ParametrosService).guardar(companyId, clave, a === 'activo' ? 1 : 0, actorId);
    } else {
      await this.escribir(clave, a === 'activo' ? 'true' : 'false', clave.split('.')[0]!, interruptor.titulo);
      if (clave === 'visibilidad.compartimentada') await this.servicio(VisibilidadService).refrescarInterruptor();
    }
    return { clave, antes, ahora: a };
  }

  private async escribir(clave: string, valor: string, categoria: string, etiqueta: string): Promise<void> {
    const { count } = await this.prisma.systemSetting.updateMany({ where: { key: clave }, data: { value: valor } });
    if (!count) await this.prisma.systemSetting.create({ data: { key: clave, value: valor, category: categoria, label: etiqueta, companyId: null } });
  }

  /**
   * Lo guardado de cada clave y desde cuándo. Sin empresa: la fila tocada más recientemente (así las leen el Piloto y las
   * reglas). Con empresa: la suya y, si no tiene, la de la plataforma (así las lee Parámetros).
   */
  private async guardados(claves: string[], companyId?: number | null): Promise<Map<string, { valor: string; desde: string }>> {
    const filas = await this.prisma.systemSetting.findMany({
      where: { key: { in: claves }, ...(companyId === undefined ? {} : { OR: [{ companyId: null }, ...(companyId ? [{ companyId }] : [])] }) },
      select: { key: true, value: true, updatedAt: true, companyId: true },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
    });
    const orden = companyId === undefined ? filas : [...filas].sort((x, y) => Number(x.companyId != null) - Number(y.companyId != null));
    return new Map(orden.map((f) => [f.key, { valor: f.value, desde: f.updatedAt.toISOString() }]));
  }

  /** Los dos interruptores generales se prenden con CUALQUIER fila que diga que sí (así los leen sus dueños). */
  private async prendidosDePlataforma(claves: string[]): Promise<Map<string, { valor: string; desde: string }>> {
    const filas = await this.prisma.systemSetting.findMany({
      where: { key: { in: claves }, value: { in: ['true', '1', 'si', 'sí'] } },
      select: { key: true, value: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
    return new Map(filas.map((f) => [f.key, { valor: f.value, desde: f.updatedAt.toISOString() }]));
  }

  private pasosSinAprobador(): Promise<number> {
    return this.prisma.workflowStep.count({ where: { approverRoleId: null, approverUserId: null, workflow: { status: 'ACTIVE' } } });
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

export class MoverReglaDto {
  @IsString()
  @MaxLength(120)
  clave!: string;

  @IsIn(['apagado', 'observar', 'activo'], { message: 'La posición es apagado, observar o activo.' })
  posicion!: PosicionFuncion;
}

const SOLO_PLATAFORMA = 'El Centro de control es de la plataforma: junta lo de todas las empresas.';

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
  resumen(@CurrentUser() user: unknown, @CurrentCompanyId() companyId: number | null, @Query('revisar') revisar?: string) {
    if (!esSuperAdmin(user as never)) throw new ForbiddenException(SOLO_PLATAFORMA);
    return this.control.resumen(companyId, revisar === '1');
  }

  /** Mover una regla o el botón rojo (`reglas.todas.apagadas`). Responde de dónde a dónde. */
  @Put('ajuste')
  @HttpCode(200)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  mover(@CurrentUser() user: { id: number }, @CurrentCompanyId() companyId: number | null, @Body() dto: MoverReglaDto) {
    if (!esSuperAdmin(user as never)) throw new ForbiddenException(SOLO_PLATAFORMA);
    return this.control.mover(Number(user.id), companyId, dto.clave, dto.posicion);
  }
}
