import { ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PilotoHallazgo, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { rutaDeRegistro } from '../registros/tipos-registro.js';
import { withTenantBypassAsync } from '../tenant/tenant-context.js';
import { conTope } from './con-tope.js';
import {
  CLAVE_VIGILANTE_HALLAZGOS,
  MAX_ID_HALLAZGO,
  codigoDeError,
  esTablaFaltante,
  planearGuardado,
  textoObservar,
  type EstadoHallazgo,
  type LecturaRegla,
  type PlanGuardado,
} from './hallazgos-vigilante.js';
import { REGLAS_VIGILANTE } from './reglas-vigilante.js';
import type { ResultadoRegla } from './vigilante-reglas.service.js';

/** Tope de cada sentencia del guardado EN LA BASE (`SET LOCAL statement_timeout`): si un candado se atora, Postgres la cancela. */
export const TOPE_GUARDAR_MS = 5_000;
/** Cuánto más espera el servicio por el guardado antes de seguir sin él. */
export const MARGEN_GUARDAR_MS = 2_000;

/**
 * Los cuatro pasos del guardado de una revisión. Van en UNA transacción, en este orden, con las filas vistas como un
 * texto JSON (`[{ r, i, t, c }]`) y las reglas leídas completas como otro (`["R3", "R5"]`): así no hay arreglos de
 * Postgres que Prisma tenga que tipar, y una revisión de 2,000 renglones es una sola ida a la base.
 *
 * Las horas se escriben en UTC a propósito (`now() AT TIME ZONE 'UTC'`): las columnas son `timestamp` sin zona y Prisma
 * guarda y lee en UTC; con la zona de la sesión de Postgres distinta de UTC, `now()` solo quedaría corrido.
 */
/**
 * Dos procesos que guardan a la vez (la API principal y el relevo, o el cron y una petición) pueden ver cosas distintas
 * y tomar los renglones en órdenes distintos: un abrazo mortal. Este candado de transacción los pone en fila; se suelta
 * solo al terminar la transacción (milisegundos), no es un candado de sesión.
 */
export const SQL_CANDADO = `SELECT pg_advisory_xact_lock(hashtext('piloto_hallazgos'))`;

export const SQL_REABRIR = `UPDATE piloto_hallazgos h
   SET estado = 'abierto', "resueltoAt" = NULL, reaperturas = h.reaperturas + 1
  FROM jsonb_to_recordset($1::text::jsonb) AS v(r text, i int)
 WHERE h."reglaId" = v.r AND h."registroId" = v.i AND h.estado = 'resuelto'
RETURNING h.id`;

export const SQL_ABRIR_O_SUMAR = `INSERT INTO piloto_hallazgos ("reglaId", "registroId", tipo, "companyId", "primeraVezAt", "ultimaVezAt")
SELECT v.r, v.i, v.t, v.c, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
  FROM jsonb_to_recordset($1::text::jsonb) AS v(r text, i int, t text, c int)
 ORDER BY v.r, v.i
ON CONFLICT ("reglaId", "registroId") DO UPDATE SET
  "ultimaVezAt" = (now() AT TIME ZONE 'UTC'),
  veces = piloto_hallazgos.veces + 1,
  tipo = COALESCE(piloto_hallazgos.tipo, EXCLUDED.tipo),
  "companyId" = COALESCE(piloto_hallazgos."companyId", EXCLUDED."companyId")
RETURNING (xmax = 0) AS nuevo`;

/** Solo cierra lo ABIERTO (un descartado se queda descartado) y solo de reglas leídas completas. */
export const SQL_RESOLVER = `WITH vistos AS MATERIALIZED (SELECT v.r, v.i FROM jsonb_to_recordset($1::text::jsonb) AS v(r text, i int))
UPDATE piloto_hallazgos h
   SET estado = 'resuelto', "resueltoAt" = (now() AT TIME ZONE 'UTC')
 WHERE h.estado = 'abierto'
   AND h."reglaId" IN (SELECT jsonb_array_elements_text($2::text::jsonb))
   AND NOT EXISTS (SELECT 1 FROM vistos x WHERE x.r = h."reglaId" AND x.i = h."registroId")
RETURNING h.id`;

export const SQL_ABIERTOS_POR_REGLA = `SELECT "reglaId", count(*)::int AS abiertos, min("primeraVezAt") AS desde
  FROM piloto_hallazgos WHERE estado = 'abierto' GROUP BY "reglaId"`;

export type ResultadoGuardado = {
  nuevos: number;
  reabiertos: number;
  resueltos: number;
  abiertosPorRegla: Map<string, { abiertos: number; desde: string | null }>;
};

export type HallazgoVista = {
  id: number;
  reglaId: string;
  /** Lo que la regla dice que debe ser cierto (del catálogo), o `null` si la regla ya no está en el catálogo. */
  debe: string | null;
  area: string | null;
  importante: boolean | null;
  registroId: number;
  tipo: string | null;
  /** Dirección de la web para abrir el registro, si el tipo la tiene. */
  ruta: string | null;
  companyId: number | null;
  estado: string;
  /** La PRIMERA vez que se vio roto. Un hallazgo reabierto la conserva. */
  primeraVezAt: string;
  ultimaVezAt: string;
  veces: number;
  resueltoAt: string | null;
  reaperturas: number;
  descartadoPorId: number | null;
  descartadoAt: string | null;
  nota: string | null;
};

export type ListaHallazgos = {
  modo: ModoPiloto;
  /** `null` = no se consultó (interruptor apagado); `false` = la tabla no existe todavía o falló la lectura. */
  tablaDisponible: boolean | null;
  /** Cuántos coinciden con el filtro (no solo los de esta página). */
  total: number;
  pagina: number;
  limite: number;
  /** Cuántos hay de cada estado en toda la tabla, sin filtro. */
  conteo: Record<EstadoHallazgo, number>;
  hallazgos: HallazgoVista[];
};

const REGLAS_POR_ID = new Map(REGLAS_VIGILANTE.map((r) => [r.id, r]));
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export function vistaDeHallazgo(h: PilotoHallazgo): HallazgoVista {
  const regla = REGLAS_POR_ID.get(h.reglaId);
  return {
    id: h.id,
    reglaId: h.reglaId,
    debe: regla?.debe ?? null,
    area: regla?.area ?? null,
    importante: regla?.importante ?? null,
    registroId: h.registroId,
    tipo: h.tipo,
    ruta: h.tipo ? rutaDeRegistro(h.tipo, h.registroId) : null,
    companyId: h.companyId,
    estado: h.estado,
    primeraVezAt: h.primeraVezAt.toISOString(),
    ultimaVezAt: h.ultimaVezAt.toISOString(),
    veces: h.veces,
    resueltoAt: iso(h.resueltoAt),
    reaperturas: h.reaperturas,
    descartadoPorId: h.descartadoPorId,
    descartadoAt: iso(h.descartadoAt),
    nota: h.nota,
  };
}

/** Las filas de `SQL_ABIERTOS_POR_REGLA`, por regla. */
function mapaDeAbiertos(filas: Array<Record<string, unknown>>): Map<string, { abiertos: number; desde: string | null }> {
  return new Map(
    filas.map((f) => {
      const desde = f['desde'];
      return [
        String(f['reglaId']),
        { abiertos: Number(f['abiertos']), desde: desde instanceof Date ? desde.toISOString() : typeof desde === 'string' ? desde : null },
      ];
    }),
  );
}

/**
 * Hallazgos del vigilante guardados en `piloto_hallazgos` (interruptor `piloto.vigilante_hallazgos`, de fábrica `apagado`).
 *
 *   - `apagado`  : no toca la tabla. El vigilante se porta exactamente como antes.
 *   - `observar` : deja en el log cuántos guardaría. No escribe (ni siquiera mira la tabla).
 *   - `activo`   : guarda (abre, suma, resuelve, reabre) y le suma a cada regla `abiertos` y `desde`.
 *
 * Una falla de la tabla (no existe todavía, un candado, el tope de tiempo) NUNCA tumba la revisión: se avisa una vez en
 * el log por racha de fallas y la revisión sigue como si el interruptor estuviera apagado. El vigilante NO arregla
 * nada: solo detecta y guarda.
 */
@Injectable()
export class HallazgosVigilanteService {
  private readonly logger = new Logger('VigilanteHallazgos');
  /** Contextos que ya avisaron su falla; se limpia cuando ese contexto vuelve a funcionar. */
  private readonly avisados = new Set<string>();

  constructor(private readonly prisma: PrismaService) {}

  modo(): Promise<ModoPiloto> {
    return leerModoPiloto(this.prisma as any, CLAVE_VIGILANTE_HALLAZGOS, 'apagado');
  }

  /**
   * Lo llama el vigilante al terminar cada revisión. NUNCA lanza. En `activo` agrega `abiertos` y `desde` a cada regla
   * de `resultados`; en cualquier otro modo no les toca nada.
   */
  async registrar(lecturas: readonly LecturaRegla[], resultados: ResultadoRegla[]): Promise<void> {
    try {
      const modo = await this.modo();
      if (modo === 'apagado') return;
      const plan = planearGuardado(lecturas);
      if (modo === 'observar') {
        this.logger.log(textoObservar(plan));
        return;
      }
      const hecho = await conTope(this.guardar(plan), TOPE_GUARDAR_MS + MARGEN_GUARDAR_MS);
      this.avisados.delete('guardar');
      for (const r of resultados) {
        const x = hecho.abiertosPorRegla.get(r.id);
        r.abiertos = x?.abiertos ?? 0;
        r.desde = x?.desde ?? null;
      }
      this.logger.log(
        `hallazgos (activo): vistos ${plan.filas.length} en ${plan.rotas.length} reglas rotas; nuevos ${hecho.nuevos}, reabiertos ${hecho.reabiertos}, ` +
          `resueltos ${hecho.resueltos}; cortadas por su tope: ${plan.incompletas.length}; sin dato: ${plan.sinDato.length}; ` +
          `con ventana de tiempo (no cierran): ${plan.conVentana.length}`,
      );
    } catch (e) {
      this.avisarUnaVez('guardar', e, 'no se guardaron los hallazgos de esta revisión; el vigilante sigue como siempre');
    }
  }

  /**
   * Una transacción: fija el tope de tiempo, toma el candado, reabre lo que había resuelto y volvió a salir, abre lo nuevo y suma lo
   * conocido, cierra lo que dejó de salir (solo de reglas leídas completas) y cuenta lo abierto de cada regla.
   * Corre con el filtro de empresa quitado a propósito (`async () => { return await … }`: la promesa de Prisma es perezosa).
   */
  private guardar(plan: PlanGuardado): Promise<ResultadoGuardado> {
    return withTenantBypassAsync(async () => {
      const filas = JSON.stringify(plan.filas);
      const ops: Array<Prisma.PrismaPromise<unknown>> = [
        this.prisma.$executeRawUnsafe(`SET LOCAL statement_timeout = ${TOPE_GUARDAR_MS}`),
        this.prisma.$executeRawUnsafe(SQL_CANDADO),
      ];
      const lugar = { reabrir: -1, abrir: -1, resolver: -1, contar: -1 };
      if (plan.filas.length) {
        lugar.reabrir = ops.push(this.prisma.$queryRawUnsafe(SQL_REABRIR, filas)) - 1;
        lugar.abrir = ops.push(this.prisma.$queryRawUnsafe(SQL_ABRIR_O_SUMAR, filas)) - 1;
      }
      if (plan.completas.length) {
        lugar.resolver = ops.push(this.prisma.$queryRawUnsafe(SQL_RESOLVER, filas, JSON.stringify(plan.completas))) - 1;
      }
      lugar.contar = ops.push(this.prisma.$queryRawUnsafe(SQL_ABIERTOS_POR_REGLA)) - 1;
      const salida = await this.prisma.$transaction(ops);

      const filasDe = (i: number): Array<Record<string, unknown>> => (i >= 0 && Array.isArray(salida[i]) ? (salida[i] as Array<Record<string, unknown>>) : []);
      return {
        nuevos: filasDe(lugar.abrir).filter((f) => f['nuevo'] === true).length,
        reabiertos: filasDe(lugar.reabrir).length,
        resueltos: filasDe(lugar.resolver).length,
        abiertosPorRegla: mapaDeAbiertos(filasDe(lugar.contar)),
      };
    });
  }

  /** Los abiertos de cada regla, ahora. `null` si no se guardan o no se pudieron leer. */
  async abiertosPorRegla(): Promise<Map<string, { abiertos: number; desde: string | null }> | null> {
    if ((await this.modo()) !== 'activo') return null;
    try {
      const filas = await withTenantBypassAsync(async () => await this.prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(SQL_ABIERTOS_POR_REGLA));
      return mapaDeAbiertos(filas);
    } catch (e) {
      this.avisarUnaVez('leer', e, 'no se pudieron contar los hallazgos abiertos');
      return null;
    }
  }

  /** `GET /api/vigilante/hallazgos`. Apagado no toca la tabla; si la tabla falla responde vacío y `tablaDisponible: false`. */
  async listar(filtro: { regla?: string; estado?: EstadoHallazgo; limite?: number; pagina?: number }): Promise<ListaHallazgos> {
    const modo = await this.modo();
    const limite = Math.min(Math.max(Math.trunc(filtro.limite ?? 50), 1), 200);
    const pagina = Math.min(Math.max(Math.trunc(filtro.pagina ?? 1), 1), 1000);
    const conteo: Record<EstadoHallazgo, number> = { abierto: 0, resuelto: 0, descartado: 0 };
    const base = { modo, total: 0, pagina, limite, conteo, hallazgos: [] as HallazgoVista[] };
    if (modo === 'apagado') return { ...base, tablaDisponible: null };
    const where: Prisma.PilotoHallazgoWhereInput = {
      ...(filtro.regla ? { reglaId: filtro.regla } : {}),
      ...(filtro.estado ? { estado: filtro.estado } : {}),
    };
    try {
      const { filas, total, grupos } = await withTenantBypassAsync(async () => {
        const filas = await this.prisma.pilotoHallazgo.findMany({
          where,
          orderBy: [{ ultimaVezAt: 'desc' }, { id: 'desc' }],
          take: limite,
          skip: (pagina - 1) * limite,
        });
        const total = await this.prisma.pilotoHallazgo.count({ where });
        const grupos = await this.prisma.pilotoHallazgo.groupBy({ by: ['estado'], _count: { _all: true } });
        return { filas, total, grupos };
      });
      this.avisados.delete('leer');
      for (const g of grupos) if (g.estado in conteo) conteo[g.estado as EstadoHallazgo] = g._count._all;
      return { ...base, tablaDisponible: true, total, conteo, hallazgos: filas.map(vistaDeHallazgo) };
    } catch (e) {
      this.avisarUnaVez('leer', e, 'no se pudieron leer los hallazgos');
      return { ...base, tablaDisponible: false };
    }
  }

  /**
   * `POST /api/vigilante/hallazgos/:id/descartar`: una persona dice «esto es un falso positivo» y deja su nota. Un
   * descartado no se reabre solo. Solo con el interruptor en `activo` (es una escritura). Descartar dos veces no
   * cambia la primera nota ni quién la puso.
   */
  async descartar(id: number, usuarioId: number | null, nota: string): Promise<{ yaDescartado: boolean; hallazgo: HallazgoVista }> {
    const modo = await this.modo();
    if (modo !== 'activo') {
      throw new ConflictException(`Los hallazgos del vigilante no están activos (${CLAVE_VIGILANTE_HALLAZGOS} = ${modo}): no se puede descartar nada.`);
    }
    // Un id que no cabe en la columna (entero de 32 bits) no puede existir: 404 sin tocar la tabla. Si llegara a Prisma, éste
    // lanzaría al convertirlo y el `catch` de abajo lo tomaría por «tabla caída» (503, un aviso falso en el log).
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID_HALLAZGO) throw new NotFoundException('No existe ese hallazgo.');
    try {
      const resultado = await withTenantBypassAsync(async () => {
        const cambio = await this.prisma.pilotoHallazgo.updateMany({
          where: { id, estado: { in: ['abierto', 'resuelto'] } },
          data: { estado: 'descartado', descartadoPorId: usuarioId, descartadoAt: new Date(), nota },
        });
        const fila = await this.prisma.pilotoHallazgo.findUnique({ where: { id } });
        return { cambio: cambio.count, fila };
      });
      this.avisados.delete('leer');
      if (!resultado.fila) throw new NotFoundException('No existe ese hallazgo.');
      return { yaDescartado: resultado.cambio === 0, hallazgo: vistaDeHallazgo(resultado.fila) };
    } catch (e) {
      if (e instanceof NotFoundException) throw e;
      this.avisarUnaVez('leer', e, 'no se pudo descartar un hallazgo');
      throw new ServiceUnavailableException('La tabla de hallazgos no está disponible ahora. Intenta más tarde.');
    }
  }

  /** `POST /api/vigilante/hallazgos/:id/recuperar`: se descartó por error. Vuelve a la lista con su fecha de siempre. */
  async recuperar(id: number): Promise<{ hallazgo: HallazgoVista }> {
    if ((await this.modo()) !== 'activo') throw new ConflictException('Los hallazgos no se están guardando: no hay nada que recuperar.');
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID_HALLAZGO) throw new NotFoundException('No existe ese hallazgo.');
    try {
      const fila = await withTenantBypassAsync(async () => {
        await this.prisma.pilotoHallazgo.updateMany({
          where: { id, estado: 'descartado' },
          data: { estado: 'abierto', descartadoPorId: null, descartadoAt: null, nota: null },
        });
        return await this.prisma.pilotoHallazgo.findUnique({ where: { id } });
      });
      if (!fila) throw new NotFoundException('No existe ese hallazgo.');
      return { hallazgo: vistaDeHallazgo(fila) };
    } catch (e) {
      if (e instanceof NotFoundException) throw e;
      this.avisarUnaVez('leer', e, 'no se pudo recuperar un hallazgo');
      throw new ServiceUnavailableException('La tabla de hallazgos no está disponible ahora. Intenta más tarde.');
    }
  }

  /** Un aviso por racha de fallas de cada contexto: no llena el log mientras la tabla siga caída. Sin el texto del error. */
  private avisarUnaVez(contexto: string, error: unknown, que: string): void {
    if (this.avisados.has(contexto)) return;
    this.avisados.add(contexto);
    this.logger.warn(
      `hallazgos: ${que} (${codigoDeError(error)})${esTablaFaltante(error) ? ': falta la tabla piloto_hallazgos (migración 20261129190500)' : ''}`,
    );
  }
}
