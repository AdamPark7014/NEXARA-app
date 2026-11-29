import { Logger } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import type { Conteo } from './reglas-nuevas.js';

/**
 * Conteos de las reglas en aprendizaje que sobreviven a los despliegues (tabla `regla_nueva_conteos`).
 *
 * Interruptor `piloto.reglas_conteos` (sin fila: `apagado`):
 *   - `apagado`  : nada. Los conteos viven solo en memoria, como siempre. No se toca la tabla.
 *   - `observar` : deja en el log cuántas celdas guardaría (como mucho una línea cada 10 min). No se toca la tabla.
 *   - `activo`   : cada minuto, y al apagarse el proceso, SUMA a la tabla lo que se movió desde el último volcado.
 *
 * Garantías (cada una tiene su prueba):
 *   - `sumar` es síncrono y no toca la base: `decidir` nunca espera a la tabla ni falla por ella.
 *   - Lo que se manda es siempre un DELTA (lo contado desde el último volcado bueno) con
 *     `INSERT … ON CONFLICT … DO UPDATE SET evaluadas = evaluadas + …`: dos contenedores a la vez (el relevo sin corte
 *     levanta el nuevo antes de apagar el viejo) suman sin pisarse ni contar doble.
 *   - Cada sentencia es atómica y lleva las filas en el mismo orden que el índice único, así que dos volcados
 *     simultáneos con celdas en común se turnan en vez de trabarse.
 *   - Si el volcado falla (tabla inexistente, base caída, plazo agotado) el delta se CONSERVA para el siguiente intento,
 *     con espera creciente y un tope de celdas para no crecer sin fin. Se avisa UNA vez en el log, y otra al recuperarse.
 *   - «Falló» tiene que querer decir «no se aplicó». Por eso cada sentencia va en una transacción que antes fija
 *     `lock_timeout` y `statement_timeout` en la BASE (`TOPE_CANDADO_BASE_MS`, `TOPE_SENTENCIA_BASE_MS`): si un candado
 *     de la tabla o una base lenta la atoran, Postgres la aborta y la deshace él mismo, ANTES de que el cliente se
 *     rinda (`PLAZO_CONSULTA_MS`, mayor que lo que tardan la espera de conexión y el tope de la base juntos). Sin esos
 *     topes, una sentencia atorada que confirmaba después del plazo del cliente se reenviaba y contaba doble.
 *   - Quedan dos casos raros de doble conteo, de unos segundos de movimiento y que no mueven ninguna decisión: la
 *     conexión se corta justo al confirmar (no hay forma de saber si llegó a confirmar) o alguien sube el
 *     `pool_timeout` de la URL de la base por encima de los 10 s que supone `PLAZO_CONSULTA_MS`. Evitarlos del todo
 *     pediría una tabla de lotes ya aplicados.
 *
 * `companyId = 0` significa «el intento no traía empresa». Sin llave foránea a propósito: el 0 no existe en `company_profile`.
 * Todo va con SQL crudo: no pasa por el middleware de Prisma (ni bitácora ni aviso por socket ni filtro por empresa).
 */

/** Interruptor del Piloto (`PUT /api/settings`, categoría `piloto`). Sin fila: `apagado`. */
export const CLAVE_REGLAS_CONTEOS = 'piloto.reglas_conteos';
/** Cada cuánto se vuelca a la base lo contado (solo con el interruptor `activo`). */
export const VOLCADO_BASE_MS = 60_000;
/** Lo más que se espera, al apagarse el proceso, a que el último volcado llegue a la base. */
export const PLAZO_VOLCADO_FINAL_MS = 2_000;
/**
 * Tope de la BASE para esperar un candado de la tabla (`SET LOCAL lock_timeout`). Pasado esto Postgres aborta la
 * sentencia y deshace la transacción: ese tramo NO quedó aplicado, así que reenviarlo no cuenta doble.
 */
export const TOPE_CANDADO_BASE_MS = 5_000;
/** Tope de la BASE para toda la sentencia, con la espera del candado incluida (`SET LOCAL statement_timeout`). */
export const TOPE_SENTENCIA_BASE_MS = 8_000;
/** Lo que Prisma espera una conexión libre antes de rendirse (`pool_timeout`: 10 s si la URL no dice otra cosa). */
const ESPERA_CONEXION_PRISMA_MS = 10_000;
/**
 * Lo más que el CLIENTE espera a un volcado: pasado esto cuenta como falla y el delta se conserva para reenviarlo.
 * Tiene que ser MAYOR que lo que tarda la base en abortar sola (espera de conexión + `TOPE_SENTENCIA_BASE_MS`): así,
 * cuando el cliente se rinde, la sentencia ya no puede confirmar después y el reenvío no cuenta doble. Si alguien sube
 * el `pool_timeout` de la URL de la base por encima de 10 s, hay que subir este plazo con él.
 */
export const PLAZO_CONSULTA_MS = ESPERA_CONEXION_PRISMA_MS + TOPE_SENTENCIA_BASE_MS + 2_000;
/** Lo más que se espera a una LECTURA del resumen (no escribe: abandonarla no puede contar nada doble). */
export const PLAZO_LECTURA_MS = 15_000;
/** Espera máxima entre reintentos tras fallar. */
export const ESPERA_MAX_REINTENTO_MS = 10 * 60_000;
/** Tope de celdas (empresa × regla × día) esperando a la base. Pasado esto, lo nuevo se descarta y se avisa. */
export const TOPE_CELDAS_PENDIENTES = 1_000;
/** Filas por sentencia. */
export const FILAS_POR_SENTENCIA = 200;
/** En `observar` se deja una línea en el log, a lo más, cada tanto. */
const AVISO_OBSERVAR_MS = 10 * 60_000;
const MAX_EMPRESA = 2_147_483_647;

export type FilaConteo = { companyId: number; clave: string; dia: string; conteo: Conteo };

export type ResultadoVolcado = {
  /** `null` = no había nada pendiente y ni siquiera se leyó el interruptor. */
  modo: ModoPiloto | null;
  /** Celdas que se intentaron guardar. */
  celdas: number;
  /** Celdas que llegaron a la base. */
  guardadas: number;
  /** Celdas que siguen esperando. */
  pendientes: number;
  /** `true` si la base falló o se pasó del plazo. */
  fallo: boolean;
  /** `true` si se esperó por la espera creciente de un fallo anterior. */
  esperando: boolean;
};

/** Lo guardado en la base, ya sumado por regla y por día (todas las empresas juntas). */
export type LecturaGuardada = {
  porRegla: Map<string, { conteo: Conteo; desde: string | null }>;
  porDia: Map<string, Conteo>;
  /** Copia de lo que este proceso aún no ha volcado (celda → delta). */
  pendientes: Map<string, Conteo>;
};

const CERO: Conteo = { evaluadas: 0, choques: 0, aplicadas: 0 };

export function celdaDe(companyId: number, clave: string, dia: string): string {
  return `${companyId}|${clave}|${dia}`;
}

export function partirCelda(celda: string): { companyId: number; clave: string; dia: string } {
  const [empresa, clave, dia] = celda.split('|');
  return { companyId: Number(empresa), clave: clave!, dia: dia! };
}

export const claveDia = (clave: string, dia: string): string => `${clave}|${dia}`;

/** ¿El error es «la tabla no existe» (Postgres 42P01 / Prisma P2021)? Aún puede pasar si el código llega antes que la migración. */
export function esTablaInexistente(error: unknown): boolean {
  const e = error as { code?: unknown; meta?: { code?: unknown; message?: unknown }; message?: unknown } | null;
  if (!e) return false;
  if (e.code === 'P2021' || e.code === '42P01' || e.meta?.code === '42P01') return true;
  const texto = `${typeof e.message === 'string' ? e.message : ''} ${typeof e.meta?.message === 'string' ? e.meta.message : ''}`;
  return /42P01|relation "regla_nueva_conteos" does not exist/i.test(texto);
}

/**
 * ¿La BASE abortó la sentencia por un tope propio (`lock_timeout` → 55P03, `statement_timeout` → 57014)? Es el caso «un
 * candado de la tabla o una base lenta»: la transacción se deshizo, el trozo no quedó aplicado y se reenvía sin contar doble.
 */
export function esTopeDeBase(error: unknown): boolean {
  const e = error as { code?: unknown; meta?: { code?: unknown } } | null;
  if (!e) return false;
  return ['55P03', '57014'].some((c) => e.code === c || e.meta?.code === c);
}

/** Una promesa con plazo. El tiempo que sobra no deja vivo el proceso. */
function conPlazo<T>(promesa: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error('plazo agotado')), ms);
    reloj.unref?.();
  });
  return Promise.race([promesa, plazo]).finally(() => clearTimeout(reloj));
}

const entero = (valor: unknown): number => {
  const n = typeof valor === 'bigint' ? Number(valor) : Number(valor);
  return Number.isFinite(n) ? n : 0;
};

export class ConteosPersistentes {
  /** Celda → lo contado desde el último volcado bueno. */
  private readonly pendientes = new Map<string, Conteo>();
  /** Un solo trabajo a la vez contra la tabla: volcados y lecturas se turnan. */
  private cola: Promise<unknown> = Promise.resolve();
  private fallos = 0;
  private reintentoDesde = 0;
  private avisoFalla = false;
  private avisoLectura = false;
  private avisoTope = false;
  private descartadas = 0;
  private ultimaLineaObservar = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: Logger,
  ) {}

  get celdasPendientes(): number {
    return this.pendientes.size;
  }

  /**
   * Anota lo que se movió en una celda. Síncrono, sin tocar la base y SIN LANZAR jamás: `decidir` lo llama dentro de su
   * propio `try`, y una excepción aquí cambiaría lo que responde la regla.
   */
  sumar(celda: string, delta: Conteo): void {
    try {
      if (!delta.evaluadas && !delta.choques && !delta.aplicadas) return;
      const actual = this.pendientes.get(celda);
      if (!actual && this.pendientes.size >= TOPE_CELDAS_PENDIENTES) {
        this.descartadas++;
        return;
      }
      const base = actual ?? CERO;
      this.pendientes.set(celda, {
        evaluadas: base.evaluadas + delta.evaluadas,
        choques: base.choques + delta.choques,
        aplicadas: base.aplicadas + delta.aplicadas,
      });
    } catch {
      // nada: contar jamás estorba
    }
  }

  /**
   * Baja a la base lo pendiente según el interruptor. NUNCA lanza ni se queda colgado más del plazo de una sentencia.
   * `final` = el proceso se apaga: no respeta la espera creciente de un fallo anterior.
   */
  volcar(ahora: number = Date.now(), final = false): Promise<ResultadoVolcado> {
    return this.serializar(() => this.volcarEnSerie(ahora, final)).catch(() => ({
      modo: null,
      celdas: 0,
      guardadas: 0,
      pendientes: this.pendientes.size,
      fallo: true,
      esperando: false,
    }));
  }

  /**
   * Lee lo guardado: total por regla y por día (últimos días desde `desdeDia`), todas las empresas juntas. Devuelve
   * `null` si la tabla no responde (se avisa una vez). La copia de lo pendiente se toma DESPUÉS de la lectura y sin
   * volcado en curso, así que lo guardado y lo pendiente nunca se cuentan dos veces.
   */
  leerGuardado(desdeDia: string): Promise<LecturaGuardada | null> {
    return this.serializar(async () => {
      try {
        const [totales, dias] = await conPlazo(
          Promise.all([
            this.prisma.$queryRaw<Array<Record<string, unknown>>>`
              SELECT clave,
                     sum(evaluadas)::bigint AS evaluadas,
                     sum(choques)::bigint   AS choques,
                     sum(aplicadas)::bigint AS aplicadas,
                     to_char(min(dia), 'YYYY-MM-DD') AS desde
                FROM regla_nueva_conteos
               GROUP BY clave`,
            this.prisma.$queryRaw<Array<Record<string, unknown>>>`
              SELECT clave,
                     to_char(dia, 'YYYY-MM-DD') AS dia,
                     sum(evaluadas)::bigint AS evaluadas,
                     sum(choques)::bigint   AS choques,
                     sum(aplicadas)::bigint AS aplicadas
                FROM regla_nueva_conteos
               WHERE dia >= ${desdeDia}::text::date
               GROUP BY clave, dia`,
          ]),
          PLAZO_LECTURA_MS,
        );
        const porRegla = new Map<string, { conteo: Conteo; desde: string | null }>();
        for (const f of totales) {
          porRegla.set(String(f.clave), {
            conteo: { evaluadas: entero(f.evaluadas), choques: entero(f.choques), aplicadas: entero(f.aplicadas) },
            desde: typeof f.desde === 'string' ? f.desde : null,
          });
        }
        const porDia = new Map<string, Conteo>();
        for (const f of dias) {
          porDia.set(claveDia(String(f.clave), String(f.dia)), {
            evaluadas: entero(f.evaluadas),
            choques: entero(f.choques),
            aplicadas: entero(f.aplicadas),
          });
        }
        this.avisoLectura = false;
        return { porRegla, porDia, pendientes: new Map([...this.pendientes].map(([k, v]) => [k, { ...v }] as [string, Conteo])) };
      } catch (e) {
        if (!this.avisoLectura) {
          this.avisoLectura = true;
          this.logger.warn(
            `no se pudieron leer los conteos guardados (${descripcionError(e)}): el resumen muestra solo lo de este proceso`,
          );
        }
        return null;
      }
    }).catch(() => null);
  }

  /** Solo para las pruebas. */
  reiniciar(): void {
    this.pendientes.clear();
    this.cola = Promise.resolve();
    this.fallos = 0;
    this.reintentoDesde = 0;
    this.avisoFalla = false;
    this.avisoLectura = false;
    this.avisoTope = false;
    this.descartadas = 0;
    this.ultimaLineaObservar = 0;
  }

  private serializar<T>(tarea: () => Promise<T>): Promise<T> {
    const corrida = this.cola.then(tarea);
    this.cola = corrida.catch(() => undefined);
    return corrida;
  }

  private async volcarEnSerie(ahora: number, final: boolean): Promise<ResultadoVolcado> {
    const resultado = (modo: ModoPiloto | null, extra: Partial<ResultadoVolcado> = {}): ResultadoVolcado => ({
      modo,
      celdas: 0,
      guardadas: 0,
      pendientes: this.pendientes.size,
      fallo: false,
      esperando: false,
      ...extra,
    });
    // «Solo si hubo movimiento»: sin nada pendiente no se lee ni el interruptor.
    if (this.pendientes.size === 0) return resultado(null);

    const modo = await leerModoPiloto(this.prisma as never, CLAVE_REGLAS_CONTEOS, 'apagado', ahora);

    if (modo === 'apagado') {
      // Como hoy: lo contado vive solo en memoria. Lo pendiente se suelta para no crecer ni guardarse después por sorpresa.
      this.pendientes.clear();
      this.reiniciarFalla();
      return resultado(modo);
    }

    if (modo === 'observar') {
      if (!final && ahora - this.ultimaLineaObservar >= AVISO_OBSERVAR_MS) {
        const total = [...this.pendientes.values()].reduce((s, c) => s + c.evaluadas, 0);
        this.logger.log(`observar: guardaría ${this.pendientes.size} celdas (${total} evaluaciones) en regla_nueva_conteos`);
        this.ultimaLineaObservar = ahora;
        this.pendientes.clear();
      }
      return resultado(modo);
    }

    // activo
    if (!final && ahora < this.reintentoDesde) return resultado(modo, { esperando: true });

    const filas = [...this.pendientes]
      .map(([celda, conteo]) => ({ ...partirCelda(celda), conteo: { ...conteo } }))
      .sort((a, b) => a.companyId - b.companyId || (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0) || (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0));
    let guardadas = 0;
    for (let i = 0; i < filas.length; i += FILAS_POR_SENTENCIA) {
      const trozo = filas.slice(i, i + FILAS_POR_SENTENCIA);
      try {
        await conPlazo(this.sumarEnBase(trozo), PLAZO_CONSULTA_MS);
      } catch (e) {
        this.registrarFalla(e, ahora);
        return resultado(modo, { celdas: filas.length, guardadas, fallo: true });
      }
      this.restar(trozo);
      guardadas += trozo.length;
    }
    this.registrarExito();
    return resultado(modo, { celdas: filas.length, guardadas });
  }

  /**
   * Una sola sentencia atómica por trozo, en una transacción que antes fija los topes de la BASE (`SET LOCAL` solo vale
   * dentro de esa transacción: no se queda en la conexión del pool). Si Postgres aborta por candado o por lentitud, la
   * transacción se deshace y el trozo NO quedó aplicado. `ORDER BY` del índice único: dos volcados con celdas en común
   * toman los candados en el mismo orden y no se traban. Los arreglos viajan como `text[]`/`int[]` y se convierten adentro.
   * Los dos `SET LOCAL` llevan solo constantes numéricas del código (nada que venga de una persona).
   */
  private async sumarEnBase(filas: FilaConteo[]): Promise<void> {
    const empresas = filas.map((f) => f.companyId);
    const claves = filas.map((f) => f.clave);
    const dias = filas.map((f) => f.dia);
    const evaluadas = filas.map((f) => f.conteo.evaluadas);
    const choques = filas.map((f) => f.conteo.choques);
    const aplicadas = filas.map((f) => f.conteo.aplicadas);
    await this.prisma.$transaction([
      this.prisma.$executeRawUnsafe(`SET LOCAL lock_timeout = ${TOPE_CANDADO_BASE_MS}`),
      this.prisma.$executeRawUnsafe(`SET LOCAL statement_timeout = ${TOPE_SENTENCIA_BASE_MS}`),
      this.prisma.$executeRaw`
        INSERT INTO regla_nueva_conteos ("companyId", clave, dia, evaluadas, choques, aplicadas, "actualizadoAt")
        SELECT u.empresa, u.clave, u.dia::date, u.evaluadas, u.choques, u.aplicadas, (now() AT TIME ZONE 'UTC')
          FROM unnest(${empresas}::int[], ${claves}::text[], ${dias}::text[], ${evaluadas}::int[], ${choques}::int[], ${aplicadas}::int[])
               AS u(empresa, clave, dia, evaluadas, choques, aplicadas)
         ORDER BY u.empresa, u.clave, u.dia
        ON CONFLICT ("companyId", clave, dia) DO UPDATE SET
          evaluadas = regla_nueva_conteos.evaluadas + EXCLUDED.evaluadas,
          choques   = regla_nueva_conteos.choques   + EXCLUDED.choques,
          aplicadas = regla_nueva_conteos.aplicadas + EXCLUDED.aplicadas,
          "actualizadoAt" = (now() AT TIME ZONE 'UTC')`,
    ]);
  }

  /** Quita de lo pendiente exactamente lo que ya llegó a la base (lo que se contó mientras tanto se queda). */
  private restar(enviadas: FilaConteo[]): void {
    for (const f of enviadas) {
      const celda = celdaDe(f.companyId, f.clave, f.dia);
      const actual = this.pendientes.get(celda);
      if (!actual) continue;
      const resto = {
        evaluadas: actual.evaluadas - f.conteo.evaluadas,
        choques: actual.choques - f.conteo.choques,
        aplicadas: actual.aplicadas - f.conteo.aplicadas,
      };
      if (resto.evaluadas <= 0 && resto.choques <= 0 && resto.aplicadas <= 0) this.pendientes.delete(celda);
      else this.pendientes.set(celda, resto);
    }
  }

  private registrarFalla(e: unknown, ahora: number): void {
    this.fallos++;
    this.reintentoDesde = ahora + Math.min(VOLCADO_BASE_MS * 2 ** this.fallos, ESPERA_MAX_REINTENTO_MS);
    if (!this.avisoFalla) {
      this.avisoFalla = true;
      this.logger.warn(
        esTablaInexistente(e)
          ? 'la tabla regla_nueva_conteos no existe todavía (¿falta aplicar la migración?): los conteos siguen en memoria y se reintenta'
          : esTopeDeBase(e)
            ? `la base tardó demasiado en guardar los conteos (candado de la tabla o base lenta: la base abortó la sentencia y no aplicó nada): se conservan ${this.pendientes.size} celdas y se reintenta`
            : `no se pudieron guardar los conteos (${descripcionError(e)}): se conservan ${this.pendientes.size} celdas y se reintenta`,
      );
    }
    if (this.descartadas > 0 && !this.avisoTope) {
      this.avisoTope = true;
      this.logger.warn(`hay ${TOPE_CELDAS_PENDIENTES} celdas esperando a la base: lo nuevo se descarta hasta que vuelva (${this.descartadas} hasta ahora)`);
    }
  }

  private registrarExito(): void {
    if (this.avisoFalla) this.logger.log('los conteos volvieron a guardarse en la base');
    if (this.descartadas > 0) this.logger.warn(`se descartaron ${this.descartadas} movimientos mientras la base no respondía`);
    this.reiniciarFalla();
  }

  private reiniciarFalla(): void {
    this.fallos = 0;
    this.reintentoDesde = 0;
    this.avisoFalla = false;
    this.avisoTope = false;
    this.descartadas = 0;
  }
}

function descripcionError(e: unknown): string {
  const x = e as { name?: unknown; code?: unknown; meta?: { code?: unknown } } | null;
  const nombre = typeof x?.name === 'string' ? x.name : 'error';
  const codigo = typeof x?.meta?.code === 'string' ? x.meta.code : typeof x?.code === 'string' ? x.code : '';
  return codigo ? `${nombre} ${codigo}` : nombre;
}

/** Empresa de una celda: entero de 0 a 2,147,483,647; todo lo demás (NaN, negativo, texto) cuenta como «sin empresa». */
export function empresaDeCelda(companyId: unknown): number {
  const n = Number(companyId);
  return Number.isSafeInteger(n) && n >= 0 && n <= MAX_EMPRESA ? n : 0;
}
