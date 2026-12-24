import { Controller, ForbiddenException, Get, Global, Injectable, Logger, Module, OnModuleDestroy, OnModuleInit, UseGuards } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CurrentUser } from '../current-user.decorator.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { ROLES } from '../rbac/roles.v2.js';
import { PERMISSIONS } from '../permissions.js';
import { addDaysToKey, workDateKey } from '../time/workday.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import { leerModoPiloto } from '../piloto/interruptor-piloto.js';
import {
  CLAVE_REGLAS_CONTEOS,
  ConteosPersistentes,
  PLAZO_VOLCADO_FINAL_MS,
  VOLCADO_BASE_MS,
  celdaDe,
  empresaDeCelda,
  partirCelda,
  type LecturaGuardada,
  type ResultadoVolcado,
} from './conteos-persistentes.js';
import {
  CLAVES_REGLA,
  CLAVE_TODAS_APAGADAS,
  REGLAS,
  claveDesde,
  claveDias,
  claveModo,
  decidirRegla,
  diasDeAprendizaje,
  esVerdadero,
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

/** Lo que se sabe de la base: `valores` es `null` si nunca se pudo leer; `ok` dice si el último intento funcionó. */
type Lectura = { valores: Map<string, string> | null; ok: boolean };

const NOTA_CONTEOS = 'Los conteos son de este proceso y se reinician en cada despliegue.';
const NOTA_CONTEOS_GUARDADOS =
  'Los conteos se guardan en la base (tabla regla_nueva_conteos) por empresa, regla y día de México, y sobreviven a los despliegues. ' +
  'A lo guardado se suma lo que este proceso aún no ha volcado (menos de un minuto); lo de otros contenedores llega cuando ellos vuelcan. ' +
  'Un intento sin empresa se cuenta con empresa 0.';
const NOTA_SIN_LECTURA_GUARDADA =
  ' El interruptor piloto.reglas_conteos está activo pero no se pudieron leer los conteos guardados: se muestra solo lo de este proceso.';
/** Días que enseña `porDia` y de los que se piden los renglones guardados. */
const DIAS_POR_DIA = 14;
const DIAS_RECIENTES = 7;

/**
 * Interruptor y contadores de las reglas nuevas (ver `reglas-nuevas.ts`).
 *
 * Los contadores viven en memoria y cada 10 min se deja una línea en el log. Con el interruptor
 * `piloto.reglas_conteos` en `activo` además se vuelcan a la tabla `regla_nueva_conteos` (ver `conteos-persistentes.ts`)
 * y sobreviven a los despliegues; apagado (de fábrica) o en observar nada toca la tabla.
 * Nunca lanza: si la base falla rige el último modo leído, o `apagada` si nunca se leyó. `decidir` jamás espera a la
 * tabla de conteos: cuenta en memoria y el volcado va aparte.
 */
@Injectable()
export class ReglasNuevasService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('ReglasNuevas');
  private modos: ({ leidoAt: number } & Lectura) | null = null;
  private leyendo: Promise<Map<string, string> | null> | null = null;
  private conteos = new Map<string, Conteo>();
  private sinVolcar = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private timerBase: ReturnType<typeof setInterval> | null = null;
  private readonly persistentes: ConteosPersistentes;

  constructor(private readonly prisma: PrismaService) {
    this.persistentes = new ConteosPersistentes(prisma, this.logger);
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => this.volcar(), VOLCADO_REGLAS_MS);
    this.timer.unref?.();
    // Sin `@Cron` a propósito (como la caja negra): un `setInterval` por contenedor, también en el de relevo. Con el
    // interruptor apagado, y sin movimiento, no consulta nada.
    this.timerBase = setInterval(() => void this.volcarABase(), VOLCADO_BASE_MS);
    this.timerBase.unref?.();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.timerBase) clearInterval(this.timerBase);
    this.timerBase = null;
    this.volcar();
    // Último volcado a la tabla (solo con el interruptor `activo`): se espera a lo más `PLAZO_VOLCADO_FINAL_MS`, una
    // base lenta no debe retener el apagado. Lo que no alcance a bajar se pierde (menos de un minuto de conteo).
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const plazo = new Promise<void>((resolver) => {
      reloj = setTimeout(resolver, PLAZO_VOLCADO_FINAL_MS);
      reloj.unref?.();
    });
    try {
      await Promise.race([this.persistentes.volcar(Date.now(), true), plazo]);
    } catch {
      // nada: apagar nunca falla por los conteos
    } finally {
      clearTimeout(reloj);
    }
  }

  /**
   * Baja a la tabla lo contado desde el último volcado, según `piloto.reglas_conteos`. Nunca lanza. Lo llama el
   * temporizador cada minuto; público para las pruebas.
   */
  volcarABase(ahora: number = Date.now()): Promise<ResultadoVolcado> {
    return this.persistentes.volcar(ahora);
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
      const dia = workDateKey(new Date(ahora));
      const celda = `${datos.companyId ?? 0}|${clave}|${dia}`;
      if (!this.conteos.has(celda) && this.conteos.size >= MAX_CELDAS) return { aplicar: modo === 'activa' && datos.chocaria, modo };
      const previo = this.conteos.get(celda) ?? CERO;
      const r = decidirRegla(modo, datos.chocaria, previo);
      if (modo !== 'apagada') {
        this.conteos.set(celda, r.conteo);
        this.sinVolcar.add(celda);
        // Lo que se movió, para el volcado a la tabla. Solo memoria: no espera a la base ni falla por ella.
        this.persistentes.sumar(celdaDe(empresaDeCelda(datos.companyId), clave, dia), {
          evaluadas: r.conteo.evaluadas - previo.evaluadas,
          choques: r.conteo.choques - previo.choques,
          aplicadas: r.conteo.aplicadas - previo.aplicadas,
        });
      }
      return { aplicar: r.aplicar, modo };
    } catch {
      return { aplicar: false, modo: 'apagada' };
    }
  }

  /** Olvida los modos leídos: al mover una regla desde el Centro de control se vuelve a leer en vez de esperar 30 s. */
  olvidarModos(): void {
    this.modos = null;
  }

  async modo(clave: ClaveRegla, ahora: number = Date.now()): Promise<ModoRegla> {
    const { valores } = await this.lectura(ahora);
    if (!valores) return 'apagada';
    return modoEfectivo(clave, valores.get(claveModo(clave)), valores.get(CLAVE_TODAS_APAGADAS));
  }

  /**
   * Lo que se le enseña a un administrador: cada regla con su modo y lo contado desde que arrancó este proceso.
   * `lecturaOk` dice si la base respondió en la última lectura. Si nunca ha respondido, todas rigen `apagada` por
   * seguridad, y eso NO es el botón rojo: `todasApagadas` solo habla de lo que dice la base, y la nota lo explica.
   */
  async resumen(ahora: number = Date.now()) {
    const { valores: leidos, ok } = await this.lectura(ahora);
    const valores = leidos ?? new Map<string, string>();
    const hoy = workDateKey(new Date(ahora));
    // Con `piloto.reglas_conteos` activo se responde con lo guardado (y lo que aún no se vuelca); en cualquier otro caso,
    // y si la tabla no responde, como siempre: lo de este proceso.
    const modoConteos = await leerModoPiloto(this.prisma as never, CLAVE_REGLAS_CONTEOS, 'apagado', ahora);
    const guardado =
      modoConteos === 'activo' ? await this.persistentes.leerGuardado(addDaysToKey(hoy, -(DIAS_POR_DIA - 1))) : null;
    const avisoBase = ok
      ? ''
      : leidos
        ? ' No se pudo leer la base en la última lectura: rige lo último que se leyó.'
        : ' No se pudo leer la base y aún no se ha leído nunca: todas las reglas están apagadas por seguridad (no es el botón rojo).';
    if (guardado) {
      return {
        generadoAt: new Date(ahora).toISOString(),
        lecturaOk: ok,
        todasApagadas: esVerdadero(valores.get(CLAVE_TODAS_APAGADAS)),
        nota: `${NOTA_CONTEOS_GUARDADOS}${avisoBase}`,
        persistido: true as const,
        sinGuardar: guardado.pendientes.size,
        reglas: CLAVES_REGLA.map((clave) => this.reglaGuardada(clave, valores, leidos, guardado, hoy)),
      };
    }
    return {
      generadoAt: new Date(ahora).toISOString(),
      lecturaOk: ok,
      todasApagadas: esVerdadero(valores.get(CLAVE_TODAS_APAGADAS)),
      nota: `${NOTA_CONTEOS}${avisoBase}${modoConteos === 'activo' ? NOTA_SIN_LECTURA_GUARDADA : ''}`,
      reglas: CLAVES_REGLA.map((clave) => {
        const dias = diasDeAprendizaje(clave, valores.get(claveDias(clave)));
        const desde = valores.get(claveDesde(clave)) ?? null;
        const modo: ModoRegla = leidos ? modoEfectivo(clave, valores.get(claveModo(clave)), valores.get(CLAVE_TODAS_APAGADAS)) : 'apagada';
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
          // Los conteos viven en memoria: sin nada contado (p. ej. recién desplegado) no hay con qué decidir.
          listoParaDecidir: modo === 'aprendizaje' && total.evaluadas > 0 && ventanaVencida(desde, dias, hoy),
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
    this.persistentes.reiniciar();
  }

  /**
   * Una regla con lo guardado en la tabla (todas las empresas juntas) más lo que este proceso aún no ha volcado.
   * `hoy` y `ultimos7Dias` son días de México (los 7 terminan hoy); `datosDesde` es el primer día con datos.
   * `listoParaDecidir` exige que los DATOS cubran los días de aprendizaje: cuenta desde el más tardío entre `desde`
   * (lo que escribió Adam) y `datosDesde`, así una regla que lleva dos días contados no se da por lista a los siete.
   */
  private reglaGuardada(clave: ClaveRegla, valores: Map<string, string>, leidos: Map<string, string> | null, g: LecturaGuardada, hoy: string) {
    const dias = diasDeAprendizaje(clave, valores.get(claveDias(clave)));
    const desde = valores.get(claveDesde(clave)) ?? null;
    const modo: ModoRegla = leidos ? modoEfectivo(clave, valores.get(claveModo(clave)), valores.get(CLAVE_TODAS_APAGADAS)) : 'apagada';

    const guardada = g.porRegla.get(clave);
    const total: Conteo = { ...(guardada?.conteo ?? CERO) };
    let datosDesde = guardada?.desde ?? null;
    const porDiaMapa = new Map<string, Conteo>();
    const inicioPorDia = addDaysToKey(hoy, -(DIAS_POR_DIA - 1));
    for (const [llave, c] of g.porDia) {
      if (llave.startsWith(`${clave}|`)) porDiaMapa.set(llave.slice(clave.length + 1), { ...c });
    }
    for (const [celda, c] of g.pendientes) {
      const p = partirCelda(celda);
      if (p.clave !== clave) continue;
      total.evaluadas += c.evaluadas;
      total.choques += c.choques;
      total.aplicadas += c.aplicadas;
      if (datosDesde === null || p.dia < datosDesde) datosDesde = p.dia;
      if (p.dia >= inicioPorDia) {
        const fila = porDiaMapa.get(p.dia) ?? { ...CERO };
        fila.evaluadas += c.evaluadas;
        fila.choques += c.choques;
        fila.aplicadas += c.aplicadas;
        porDiaMapa.set(p.dia, fila);
      }
    }

    const inicioSiete = addDaysToKey(hoy, -(DIAS_RECIENTES - 1));
    const ultimos7Dias: Conteo = { ...CERO };
    for (const [dia, c] of porDiaMapa) {
      if (dia < inicioSiete || dia > hoy) continue;
      ultimos7Dias.evaluadas += c.evaluadas;
      ultimos7Dias.choques += c.choques;
      ultimos7Dias.aplicadas += c.aplicadas;
    }

    const desdeOk = typeof desde === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(desde.trim()) ? desde.trim() : null;
    const inicioDeDatos = desdeOk && datosDesde && datosDesde > desdeOk ? datosDesde : desdeOk;
    return {
      clave,
      descripcion: REGLAS[clave].descripcion,
      modo,
      dias,
      desde,
      listoParaDecidir: modo === 'aprendizaje' && total.evaluadas > 0 && ventanaVencida(inicioDeDatos, dias, hoy),
      total,
      porDia: [...porDiaMapa]
        .map(([dia, c]) => ({ dia, ...c }))
        .sort((a, b) => (a.dia < b.dia ? 1 : -1))
        .slice(0, DIAS_POR_DIA),
      hoy: { ...(porDiaMapa.get(hoy) ?? CERO) },
      ultimos7Dias,
      datosDesde,
    };
  }

  private async lectura(ahora: number): Promise<Lectura> {
    if (this.modos && ahora - this.modos.leidoAt >= 0 && ahora - this.modos.leidoAt < CACHE_REGLAS_MS) return this.modos;
    if (!this.leyendo) {
      this.leyendo = withTenantBypassAsync(async () => {
        return await this.prisma.systemSetting.findMany({
          where: { key: { startsWith: 'reglas.' } },
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          select: { key: true, value: true },
          take: 200,
        });
      })
        // Con varias filas de la misma clave gana la más reciente (la última del orden).
        .then((filas) => new Map(filas.map((f) => [f.key, f.value] as [string, string])))
        .catch(() => null)
        .finally(() => {
          this.leyendo = null;
        });
    }
    const leidos = await this.leyendo;
    // Si la base falló rige lo último leído (o `apagada` si nunca se leyó), y no se insiste hasta pasados otros 30 s.
    this.modos = { leidoAt: ahora, valores: leidos ?? this.modos?.valores ?? null, ok: leidos !== null };
    return this.modos;
  }
}

/**
 * ¿Es de la plataforma (desarrollo y dirección general) y no solo administrador de una empresa? Se lee igual que
 * `RbacGuard` y `SoloPlataformaGuard`. `console.admin` NO basta: lo tienen el CEO y la dirección de cada empresa.
 */
function esDePlataforma(user: any): boolean {
  return Boolean(user?.isSuperAdmin || user?.superadmin || user?.role === ROLES.SUPER_ADMIN || user?.roleKey === ROLES.SUPER_ADMIN);
}

@Controller('reglas-nuevas')
@UseGuards(RbacGuard)
export class ReglasNuevasController {
  constructor(private readonly reglas: ReglasNuevasService) {}

  /**
   * Los modos y los conteos son del proceso entero, de todas las empresas (la fila `reglas.*` de `system_settings`
   * rige para todas): por eso, además del permiso de consola, pide ser de la plataforma.
   */
  @Get('resumen')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  resumen(@CurrentUser() user: any) {
    if (!esDePlataforma(user)) throw new ForbiddenException('Solo la plataforma ve el resumen de las reglas nuevas: suma lo de todas las empresas.');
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
