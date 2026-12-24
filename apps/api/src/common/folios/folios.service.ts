import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { assertIdentificadorSeguro } from '../folio/folio-series.js';
import { CLAVES_REGLA, type ClaveRegla, type ModoRegla } from '../reglas-nuevas/reglas-nuevas.js';
import { ReglasNuevasService } from '../reglas-nuevas/reglas-nuevas.service.js';
import {
  SERIES_CONTADOR,
  esColisionDeFolio,
  folioDeValor,
  type DefSerieContador,
  type SerieContador,
} from './folios.js';

/** Lo que hace falta de Prisma: la conexión normal o la transacción del alta. */
export type ClienteSql = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** Regex como PARÁMETRO (no dentro de la plantilla): en una plantilla etiquetada `\d` se cuece a `d` y el regex no sirve. */
const NUMERO_AL_FINAL = '(\\d{1,15})$';
const TERMINA_EN_NUMERO = '\\d{1,15}$';
/** Cuántos folios ocupados se saltan antes de rendirse (alguien escribió folios a mano más allá del contador). */
const INTENTOS_RESERVA = 6;
/** Cuántas veces se vuelve a pedir folio si, sin transacción, otro camino ganó el mismo folio justo antes. */
const REINTENTOS_COLISION = 2;
/** Lo mismo con el folio de siempre («máximo + 1»): varias personas dan de alta a la vez y solo una gana cada número. */
const REINTENTOS_VIEJO = 8;

export type OpcionesFolio = {
  /** Transacción del alta, si existe: el folio se reserva dentro y, si el alta se deshace, el folio también. */
  tx?: ClienteSql;
};

export type OpcionesConFolio = OpcionesFolio & {
  /**
   * El generador de siempre (`máximo + 1`). Es el folio que se USA salvo con la regla `activa`; con la regla en
   * aprendizaje solo se compara contra el del contador.
   */
  viejo: () => Promise<string>;
};

export type FolioReservado = { folio: string; valor: number; prefijo: string };

/**
 * Folios de las series que pasan de «máximo + 1» a contador atómico: `siguienteFolio(serie, empresa)`.
 *
 * Una sola sentencia incrementa `folio_counters` y devuelve el valor (`UPDATE … RETURNING`); si la empresa aún no
 * tiene contador de esa serie, el propio servicio lo siembra desde el máximo REAL de la tabla (incluidos los borrados
 * suaves) con `INSERT … ON CONFLICT DO UPDATE`, así que dos altas que siembran a la vez no se pisan. No escribe nada
 * en producción por sí mismo: el contador nace con la primera alta que lo usa.
 *
 * Qué pasa con un alta que falla (decisión y razón):
 *  - Con la transacción del alta (`tx`): el contador sube dentro de ella; si el alta se deshace, el folio también
 *    vuelve. No se quema ninguno.
 *  - Sin transacción: el folio se reserva primero y, si el alta falla, se intenta DEVOLVER (el contador baja uno) solo
 *    si nadie tomó un folio posterior entre tanto. Si alguien ya tomó otro, queda un hueco por falla: se acepta para
 *    documentos internos (AN, OT) porque devolver un número que ya vio otra persona sería repetir un folio. Nunca se
 *    renumera nada.
 *
 * Qué pasa con la regla `folios_contador_<serie>` (ver `CLAVES_REGLA_FOLIOS`):
 *  - `apagada`, o regla fuera del catálogo, o sin `ReglasNuevasService`: se usa SOLO el generador de siempre. Cero
 *    consultas extra, cero escrituras.
 *  - `aprendizaje` (como nace): se usa el folio de siempre; además se calcula, SIN escribir nada, el que daría el
 *    contador y se cuenta como «choque» cada vez que habría diferido o que el alta chocó contra el índice único (la
 *    carrera que el contador evita). Se cuenta TODA alta intentada, también la que falla (con `choques` solo si fue
 *    por el índice único).
 *  - `activa`: se usa el contador.
 *
 * Qué significan los números de `GET /api/reglas-nuevas/resumen` en cada posición (lo fijan las pruebas con la regla
 * real; `decidirRegla`, que no es de esta pieza, suma `choques` y `aplicadas` juntos cuando la regla está activa):
 *  - `aprendizaje`: `evaluadas` = altas intentadas; `choques` = las que habrían tenido otro folio con el contador o
 *    chocaron contra el índice único; `aplicadas` = 0. Aquí `choques` SÍ es la señal de la carrera.
 *  - `activa`: cada alta GUARDADA suma `evaluadas`, `choques` y `aplicadas` a la vez, así que los tres son iguales.
 *    Aquí `choques` NO mide colisiones. Un alta que falla no suma; un reintento por choque del índice único suma una
 *    sola vez. La colisión real de una serie ya activa se ve en el log: «ya tomado por otro camino» y «ya existe …
 *    se re-sincroniza el contador».
 */
@Injectable()
export class FoliosService {
  private readonly logger = new Logger('Folios');
  /** Las claves de regla que el catálogo conoce. Por omisión, las de `REGLAS`. */
  private clavesConocidas: readonly string[] = CLAVES_REGLA;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly reglas?: ReglasNuevasService,
  ) {}

  /** SOLO PRUEBAS: simula un catálogo de reglas distinto (por ejemplo, con la regla de folios ya agregada). */
  usarCatalogoDeReglasParaPruebas(claves: readonly string[]): this {
    this.clavesConocidas = claves;
    return this;
  }

  // ───────────────────────── regla ─────────────────────────

  /** La clave de la regla de la serie, solo si el catálogo de reglas ya la conoce. Sin ella todo queda como hoy. */
  private claveVigente(serie: SerieContador): ClaveRegla | null {
    const clave = SERIES_CONTADOR[serie].regla;
    return this.clavesConocidas.includes(clave) ? (clave as ClaveRegla) : null;
  }

  /** `apagada` si no hay servicio de reglas, si la regla no está en el catálogo o si algo falla: lo de siempre. */
  async modo(serie: SerieContador): Promise<ModoRegla> {
    const clave = this.claveVigente(serie);
    if (!clave || !this.reglas) return 'apagada';
    try {
      return await this.reglas.modo(clave);
    } catch {
      return 'apagada';
    }
  }

  /** Cuenta un intento en la regla. Nunca lanza. */
  private async contar(serie: SerieContador, companyId: number, chocaria: boolean): Promise<void> {
    const clave = this.claveVigente(serie);
    if (!clave || !this.reglas) return;
    try {
      await this.reglas.decidir(clave, { companyId, chocaria });
    } catch {
      /* contar nunca tumba un alta */
    }
  }

  // ───────────────────────── API pública ─────────────────────────

  /**
   * El siguiente folio de la serie para la empresa, reservado de forma atómica. No mira la regla: quien llama decide.
   * Si el folio que toca ya existe (alguien escribió folios a mano, una importación), se re-sincroniza el contador con
   * el máximo real y se avanza.
   */
  async siguienteFolio(serie: SerieContador, companyId: number, opciones: OpcionesFolio = {}): Promise<string> {
    return (await this.reservar(serie, companyId, opciones.tx ?? this.prisma)).folio;
  }

  /**
   * El folio que daría el contador SIN reservarlo ni escribir nada (para mostrar «AN sugerido» sin quemar números).
   * Es lo mayor entre el contador y el máximo real, más uno.
   */
  async vistaPrevia(serie: SerieContador, companyId: number): Promise<string> {
    this.exigirEmpresa(companyId);
    const def = SERIES_CONTADOR[serie];
    const [contador, maximo] = await Promise.all([
      this.valorDelContador(this.prisma, def, companyId),
      this.maximoExistente(this.prisma, def, companyId),
    ]);
    return folioDeValor(def, Math.max(contador, maximo) + 1);
  }

  /** `vistaPrevia` solo si la regla está `activa`; si no, `null` (quien llama usa lo de siempre). Nunca lanza. */
  async vistaPreviaSiActiva(serie: SerieContador, companyId: number): Promise<string | null> {
    if ((await this.modo(serie)) !== 'activa') return null;
    try {
      return await this.vistaPrevia(serie, companyId);
    } catch (error) {
      this.logger.warn(`vista previa de ${SERIES_CONTADOR[serie].etiqueta} falló (${String(error)}); se usa el folio de siempre`);
      return null;
    }
  }

  /**
   * Da el folio al alta y la ejecuta: `crear(folio)` es el `create` de la fila. Aquí se decide, según la regla, con
   * qué camino nace el folio, y se cuentan los choques. Si `crear` lanza, el error sale tal cual.
   */
  async conFolio<T>(
    serie: SerieContador,
    companyId: number,
    opciones: OpcionesConFolio,
    crear: (folio: string) => Promise<T>,
  ): Promise<T> {
    const def = SERIES_CONTADOR[serie];
    const modo = await this.modo(serie);

    if (modo === 'apagada') return this.conFolioDeSiempre(def, opciones, crear);

    if (modo === 'aprendizaje') {
      const viejo = await opciones.viejo();
      // El camino nuevo solo se CALCULA (lecturas): en aprendizaje no se escribe en folio_counters.
      let nuevo: string | null = null;
      try {
        nuevo = await this.vistaPrevia(serie, companyId);
      } catch (error) {
        this.logger.warn(`aprendizaje de ${def.etiqueta}: no se pudo calcular el folio del contador (${String(error)})`);
      }
      const difiere = nuevo !== null && nuevo !== viejo;
      if (difiere) this.logger.warn(`aprendizaje de ${def.etiqueta}: se usó ${viejo} y el contador habría dado ${nuevo}`);
      try {
        let choco = false;
        const creado = await this.conFolioDeSiempre(def, opciones, crear, viejo, () => (choco = true));
        await this.contar(serie, companyId, difiere || choco);
        return creado;
      } catch (error) {
        // El índice único dijo que otro alta ganó el mismo folio: justo lo que el contador evita.
        await this.contar(serie, companyId, difiere || esColisionDeFolio(error, def.columna));
        throw error;
      }
    }

    // activa
    return this.conContador(serie, companyId, opciones, crear);
  }

  /**
   * El alta con «máximo + 1». Si otra persona guardó justo antes con el mismo número, se pide el siguiente y se vuelve
   * a intentar: antes salía «Ya existe un registro con esos datos» y la actividad se perdía (24-12-2026). Dentro de una
   * transacción el error la deja abortada, así que ahí no se reintenta.
   */
  private async conFolioDeSiempre<T>(
    def: DefSerieContador,
    opciones: OpcionesConFolio,
    crear: (folio: string) => Promise<T>,
    primero?: string,
    alChocar?: () => void,
  ): Promise<T> {
    let folio = primero ?? (await opciones.viejo());
    for (let intento = 0; ; intento++) {
      try {
        return await crear(folio);
      } catch (error) {
        if (opciones.tx || intento >= REINTENTOS_VIEJO || !esColisionDeFolio(error, def.columna)) throw error;
        alChocar?.();
        this.logger.warn(`folio ${folio} de ${def.etiqueta} ganado por otra alta; se pide el siguiente`);
        // Una pausa corta y al azar separa a quienes chocaron juntos.
        await new Promise((listo) => setTimeout(listo, Math.random() * 25 * (intento + 1)));
        folio = await opciones.viejo();
      }
    }
  }

  // ───────────────────────── camino nuevo ─────────────────────────

  private async conContador<T>(
    serie: SerieContador,
    companyId: number,
    opciones: OpcionesFolio,
    crear: (folio: string) => Promise<T>,
  ): Promise<T> {
    const def = SERIES_CONTADOR[serie];
    const tx = opciones.tx;
    for (let intento = 0; ; intento++) {
      const reservado = await this.reservar(serie, companyId, tx ?? this.prisma);
      try {
        const creado = await crear(reservado.folio);
        // En activa `decidirRegla` suma `choques` y `aplicadas` juntos con `chocaria: true`: es la forma de contar un alta
        // «aplicada». Por eso `choques` en activa es igual a `aplicadas` y no mide colisiones (ver el bloque de arriba).
        await this.contar(serie, companyId, true);
        return creado;
      } catch (error) {
        const colision = esColisionDeFolio(error, def.columna);
        // Sin transacción, otro camino (un servidor con código viejo, una alta a mano) ganó este mismo folio: el contador
        // ya avanzó, así que pedir otro basta. Dentro de una transacción un error la deja abortada: no se reintenta.
        if (colision && !tx && intento < REINTENTOS_COLISION) {
          this.logger.warn(`folio ${reservado.folio} de ${def.etiqueta} ya tomado por otro camino; se pide el siguiente`);
          continue;
        }
        // El alta falló por otra causa y no hay transacción que deshaga el folio: se devuelve si es el último.
        if (!tx && !colision) await this.devolver(serie, companyId, reservado);
        throw error;
      }
    }
  }

  /** Reserva (atómico) el siguiente folio libre. Con `cliente` = la transacción del alta, queda dentro de ella. */
  private async reservar(serie: SerieContador, companyId: number, cliente: ClienteSql): Promise<FolioReservado> {
    this.exigirEmpresa(companyId);
    const def = SERIES_CONTADOR[serie];
    for (let intento = 0; intento < INTENTOS_RESERVA; intento++) {
      const valor = await this.incrementar(cliente, def, companyId);
      const folio = folioDeValor(def, valor);
      if (!(await this.existe(cliente, def, companyId, folio))) return { folio, valor, prefijo: def.prefijo };
      this.logger.warn(`folio ${folio} de ${def.etiqueta} ya existe (empresa ${companyId}); se re-sincroniza el contador`);
      await this.resincronizar(cliente, def, companyId);
    }
    throw new Error(`No se pudo reservar un folio libre de ${def.etiqueta} tras ${INTENTOS_RESERVA} intentos`);
  }

  /**
   * Una sola sentencia: sube el contador y devuelve el valor. Si la empresa aún no tiene contador, lo siembra desde el
   * máximo real; `ON CONFLICT … DO UPDATE` hace que dos siembras simultáneas den dos valores distintos.
   */
  private async incrementar(cliente: ClienteSql, def: DefSerieContador, companyId: number): Promise<number> {
    const subido = await cliente.$queryRaw<Array<{ valor: number }>>`
      UPDATE folio_counters
         SET valor = valor + 1, "updatedAt" = NOW()
       WHERE "companyId" = ${companyId} AND serie = ${def.prefijo}
      RETURNING valor
    `;
    if (subido[0]) return Number(subido[0].valor);

    const semilla = await this.maximoExistente(cliente, def, companyId);
    const sembrado = await cliente.$queryRaw<Array<{ valor: number }>>`
      INSERT INTO folio_counters ("companyId", serie, valor, "updatedAt")
      VALUES (${companyId}, ${def.prefijo}, ${semilla + 1}, NOW())
      ON CONFLICT ("companyId", serie)
      DO UPDATE SET valor = folio_counters.valor + 1, "updatedAt" = NOW()
      RETURNING valor
    `;
    const valor = Number(sembrado[0]?.valor ?? semilla + 1);
    this.logger.log(`Contador de ${def.etiqueta} iniciado: empresa=${companyId} serie=${def.prefijo} desde=${semilla} → ${valor}`);
    return valor;
  }

  /** Lleva el contador al máximo real si se quedó atrás (alguien escribió folios a mano o importó). Nunca lo baja. */
  private async resincronizar(cliente: ClienteSql, def: DefSerieContador, companyId: number): Promise<void> {
    const maximo = await this.maximoExistente(cliente, def, companyId);
    await cliente.$queryRaw`
      UPDATE folio_counters
         SET valor = GREATEST(valor, ${maximo}), "updatedAt" = NOW()
       WHERE "companyId" = ${companyId} AND serie = ${def.prefijo}
      RETURNING valor
    `;
  }

  /**
   * Devuelve un folio que no se usó: baja el contador SOLO si todavía es ese valor (nadie tomó uno posterior). Si ya
   * hay uno posterior, no se toca: queda un hueco por falla. Nunca lanza.
   */
  private async devolver(serie: SerieContador, companyId: number, reservado: FolioReservado): Promise<void> {
    try {
      const filas = await this.prisma.$queryRaw<Array<{ valor: number }>>`
        UPDATE folio_counters
           SET valor = valor - 1, "updatedAt" = NOW()
         WHERE "companyId" = ${companyId} AND serie = ${reservado.prefijo}
           AND valor = ${reservado.valor} AND valor > 0
        RETURNING valor
      `;
      if (!filas[0]) {
        this.logger.warn(`folio ${reservado.folio} de ${SERIES_CONTADOR[serie].etiqueta}: el alta falló y ya hay uno posterior; queda un hueco`);
      }
    } catch (error) {
      this.logger.warn(`no se pudo devolver el folio ${reservado.folio} (${String(error)}); queda un hueco`);
    }
  }

  // ───────────────────────── lecturas ─────────────────────────

  private async valorDelContador(cliente: ClienteSql, def: DefSerieContador, companyId: number): Promise<number> {
    const filas = await cliente.$queryRaw<Array<{ valor: number }>>`
      SELECT valor FROM folio_counters WHERE "companyId" = ${companyId} AND serie = ${def.prefijo}
    `;
    return Number(filas[0]?.valor ?? 0);
  }

  /**
   * Mayor consecutivo que ya existe en la tabla destino. Va en SQL crudo a propósito: así NO pasa por el borrado
   * suave y ve también lo borrado (un folio borrado sigue ocupado). El regex va como parámetro, no en la plantilla.
   */
  private async maximoExistente(cliente: ClienteSql, def: DefSerieContador, companyId: number): Promise<number> {
    const tabla = Prisma.raw(`"${assertIdentificadorSeguro(def.tabla)}"`);
    const columna = Prisma.raw(`"${assertIdentificadorSeguro(def.columna)}"`);
    const filas = await cliente.$queryRaw<Array<{ max: bigint | number | null }>>`
      SELECT COALESCE(MAX(CAST(substring(${columna} FROM ${NUMERO_AL_FINAL}::text) AS BIGINT)), 0) AS max
        FROM ${tabla}
       WHERE "companyId" = ${companyId}
         AND starts_with(${columna}, ${def.prefijo})
         AND ${columna} ~ ${TERMINA_EN_NUMERO}::text
    `;
    return Number(filas[0]?.max ?? 0);
  }

  private async existe(cliente: ClienteSql, def: DefSerieContador, companyId: number, folio: string): Promise<boolean> {
    const tabla = Prisma.raw(`"${assertIdentificadorSeguro(def.tabla)}"`);
    const columna = Prisma.raw(`"${assertIdentificadorSeguro(def.columna)}"`);
    const filas = await cliente.$queryRaw<Array<{ uno: number }>>`
      SELECT 1 AS uno FROM ${tabla} WHERE "companyId" = ${companyId} AND ${columna} = ${folio} LIMIT 1
    `;
    return filas.length > 0;
  }

  private exigirEmpresa(companyId: number): void {
    if (!Number.isInteger(companyId) || companyId <= 0) {
      throw new Error('Se requiere una empresa válida para generar folio');
    }
  }
}
