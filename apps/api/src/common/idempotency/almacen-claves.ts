import { LIMPIEZA_LOTE } from './idempotencia-reglas.js';

/**
 * Dónde viven las claves (`idempotency_keys`, que ya existe: no pide migración).
 *
 * POR QUÉ SQL CRUDO Y NO EL MODELO DE PRISMA (léelo antes de cambiarlo)
 * ----------------------------------------------------------------------
 * 1. Cada escritura de un modelo de Prisma pasa por el middleware de `PrismaService`: avisa por tiempo real a todos
 *    los clientes (`entity:updated`) y copia lo escrito a `audit_logs`. Una clave se escribe 2 o 3 veces por
 *    petición y guarda la respuesta entera: eso metería cada respuesta también en la bitácora. El SQL crudo no pasa
 *    por ese middleware.
 * 2. «Reclamar» la clave tiene que ser atómico: `INSERT … ON CONFLICT DO NOTHING` usa el índice único que ya existe
 *    (`companyId, key, method, path`) como candado entre procesos, sin migración.
 * 3. Toda la aritmética de fechas se hace en la base (`now() AT TIME ZONE 'UTC'`), no con fechas de JavaScript:
 *    las columnas son `timestamp` sin zona y Prisma las guarda en UTC; así no depende de la zona del servidor.
 *
 * Como el SQL crudo tampoco pasa por el filtro de empresa de Prisma, TODA consulta de aquí lleva `companyId`.
 */

/** Una fila ya guardada. `terminada` = ya tiene respuesta (`statusCode > 0`); si no, alguien la está procesando. */
export type FilaClave = {
  id: number;
  userId: number | null;
  requestHash: string | null;
  statusCode: number;
  responseBody: unknown;
  terminada: boolean;
  /** Pasó su `expiresAt`: una terminada que ya no vale, o un «en curso» cuyo proceso murió. */
  vencida: boolean;
};

export type ReclamoClave = { estado: 'nuevo'; id: number } | { estado: 'existente'; fila: FilaClave };

export type DatosReclamo = {
  companyId: number;
  /** La clave ya con su dueño y su huella (ver `claveDeAlmacen`). */
  key: string;
  method: string;
  path: string;
  requestHash: string;
  userId: number | null;
  /** Cuánto dura el «estoy trabajando en esto». */
  vidaEnCursoSeg: number;
};

export type CampoContador = 'repeticiones' | 'cuerposDistintos';

export interface AlmacenClaves {
  /** Intenta quedarse con la clave. Si ya existe, devuelve la fila (y toma las vencidas). */
  reclamar(datos: DatosReclamo): Promise<ReclamoClave>;
  /** Guarda la respuesta de una clave que este proceso reclamó y la deja vivir `vidaSeg`. */
  completar(id: number, companyId: number, statusCode: number, respuestaJson: string, vidaSeg: number): Promise<boolean>;
  /** Suelta una clave que este proceso reclamó y no terminó (error, respuesta que no se guarda). */
  liberar(id: number, companyId: number): Promise<void>;
  /**
   * Suma 1 a un contador dentro de la respuesta guardada de una clave terminada: `repeticiones` (solo en `observar`) y
   * `cuerposDistintos` (en `observar` y en `activo`).
   */
  contar(id: number, companyId: number, campo: CampoContador): Promise<void>;
  /** Borra las claves vencidas, en lotes. Devuelve cuántas. */
  purgar(): Promise<number>;
}

/** Token para inyectar otro almacén (las pruebas). Sin él, el interceptor usa `AlmacenPrisma`. */
export const ALMACEN_CLAVES = Symbol('ALMACEN_CLAVES');

/** Lo mínimo de Prisma que usa el almacén. */
export type PrismaCrudo = {
  $queryRaw: (strings: TemplateStringsArray, ...valores: unknown[]) => Promise<any>;
  $executeRaw: (strings: TemplateStringsArray, ...valores: unknown[]) => Promise<number>;
};

export class AlmacenPrisma implements AlmacenClaves {
  constructor(private readonly prisma: PrismaCrudo) {}

  async reclamar(d: DatosReclamo): Promise<ReclamoClave> {
    // Dos vueltas como máximo: insertar; si hay fila, leerla y, si venció, tomarla. Si otra petición se la lleva
    // entre una cosa y otra, se vuelve a empezar (el que llama no pierde nada: puede pedir otra vez).
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const nuevas = (await this.prisma.$queryRaw`
        INSERT INTO idempotency_keys ("key", "companyId", "userId", "method", "path", "requestHash", "statusCode", "responseBody", "createdAt", "expiresAt")
        VALUES (${d.key}, ${d.companyId}, ${d.userId}, ${d.method}, ${d.path}, ${d.requestHash}, 0, NULL,
                (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC') + make_interval(secs => ${d.vidaEnCursoSeg}::double precision))
        ON CONFLICT ("companyId", "key", "method", "path") DO NOTHING
        RETURNING "id"`) as Array<{ id: number }>;
      if (nuevas.length > 0) return { estado: 'nuevo', id: Number(nuevas[0]!.id) };

      const filas = (await this.prisma.$queryRaw`
        SELECT "id", "userId", "requestHash", "statusCode", "responseBody",
               ("expiresAt" <= (now() AT TIME ZONE 'UTC')) AS "vencida"
        FROM idempotency_keys
        WHERE "companyId" = ${d.companyId} AND "key" = ${d.key} AND "method" = ${d.method} AND "path" = ${d.path}`) as Array<{
        id: number;
        userId: number | null;
        requestHash: string | null;
        statusCode: number;
        responseBody: unknown;
        vencida: boolean;
      }>;
      const fila = filas[0];
      // La borraron (la liberó quien la tenía) justo ahora: a reclamarla de nuevo.
      if (!fila) continue;

      if (fila.vencida) {
        const tomadas = (await this.prisma.$queryRaw`
          UPDATE idempotency_keys
          SET "userId" = ${d.userId}, "requestHash" = ${d.requestHash}, "statusCode" = 0, "responseBody" = NULL,
              "createdAt" = (now() AT TIME ZONE 'UTC'),
              "expiresAt" = (now() AT TIME ZONE 'UTC') + make_interval(secs => ${d.vidaEnCursoSeg}::double precision)
          WHERE "id" = ${fila.id} AND "companyId" = ${d.companyId} AND "expiresAt" <= (now() AT TIME ZONE 'UTC')
          RETURNING "id"`) as Array<{ id: number }>;
        if (tomadas.length > 0) return { estado: 'nuevo', id: Number(tomadas[0]!.id) };
        // Otra petición la tomó antes: se lee de nuevo.
        continue;
      }
      return {
        estado: 'existente',
        fila: {
          id: Number(fila.id),
          userId: fila.userId == null ? null : Number(fila.userId),
          requestHash: fila.requestHash,
          statusCode: Number(fila.statusCode),
          responseBody: fila.responseBody,
          terminada: Number(fila.statusCode) > 0,
          vencida: false,
        },
      };
    }
    // Tres vueltas sin asentarse: alguien más la está moviendo. Se trata como «en curso» de otra petición.
    return { estado: 'existente', fila: { id: 0, userId: null, requestHash: null, statusCode: 0, responseBody: null, terminada: false, vencida: false } };
  }

  async completar(id: number, companyId: number, statusCode: number, respuestaJson: string, vidaSeg: number): Promise<boolean> {
    const tocadas = await this.prisma.$executeRaw`
      UPDATE idempotency_keys
      SET "statusCode" = ${statusCode}, "responseBody" = ${respuestaJson}::jsonb,
          "expiresAt" = (now() AT TIME ZONE 'UTC') + make_interval(secs => ${vidaSeg}::double precision)
      WHERE "id" = ${id} AND "companyId" = ${companyId} AND "statusCode" = 0`;
    return tocadas > 0;
  }

  async liberar(id: number, companyId: number): Promise<void> {
    await this.prisma.$executeRaw`
      DELETE FROM idempotency_keys WHERE "id" = ${id} AND "companyId" = ${companyId} AND "statusCode" = 0`;
  }

  async contar(id: number, companyId: number, campo: CampoContador): Promise<void> {
    // Los dos campos se escriben a mano (no se arma SQL con texto): un solo UPDATE por contador.
    if (campo === 'repeticiones') {
      await this.prisma.$executeRaw`
        UPDATE idempotency_keys
        SET "responseBody" = jsonb_set("responseBody", '{repeticiones}', to_jsonb(COALESCE(("responseBody"->>'repeticiones')::int, 0) + 1))
        WHERE "id" = ${id} AND "companyId" = ${companyId} AND "statusCode" > 0 AND "responseBody" IS NOT NULL`;
      return;
    }
    await this.prisma.$executeRaw`
      UPDATE idempotency_keys
      SET "responseBody" = jsonb_set("responseBody", '{cuerposDistintos}', to_jsonb(COALESCE(("responseBody"->>'cuerposDistintos')::int, 0) + 1))
      WHERE "id" = ${id} AND "companyId" = ${companyId} AND "statusCode" > 0 AND "responseBody" IS NOT NULL`;
  }

  async purgar(): Promise<number> {
    const borradas = await this.prisma.$executeRaw`
      DELETE FROM idempotency_keys
      WHERE "id" IN (
        SELECT "id" FROM idempotency_keys
        WHERE "expiresAt" < (now() AT TIME ZONE 'UTC')
        ORDER BY "expiresAt" ASC
        LIMIT ${LIMPIEZA_LOTE}
      )`;
    return Number(borradas) || 0;
  }
}
