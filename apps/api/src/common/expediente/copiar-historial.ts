/**
 * Las dos copias que acompañan a `piloto.historial_tabla` (ver `historial-tabla.ts`). SOLO COPIAN: no borran nada de
 * ningún lado, se pueden correr cuantas veces haga falta (la segunda vez da 0 filas) y NADIE las llama sola: ningún
 * módulo, ruta, cron ni arranque importa este archivo. Las corre una persona, a propósito, con el sí de Adam, porque
 * escriben en producción.
 *
 * El historial vive en uno de dos lados, y solo `activo` lee de la tabla:
 *
 *   `audit_logs` (filas `EXP`)  ──  copiarExpAHistorial  ──▶  `historial_registros`   (ida: antes de subir a `activo`)
 *   `audit_logs` (filas `EXP`)  ◀──  devolverHistorialAExp  ──  `historial_registros`  (vuelta: después de bajar de `activo`)
 *
 * PROCEDIMIENTO EXACTO (cada paso espera al anterior; la caché del interruptor dura 30 s por contenedor)
 *
 *  A. Subir:  apagado → observar → activo
 *     1. `PUT /api/settings { key: "piloto.historial_tabla", value: "observar", category: "piloto" }`. Esperar un minuto.
 *        Desde aquí cada cambio nuevo queda en los dos lados con la misma hora. Dejar 48 h y comparar (consulta abajo).
 *     2. Correr `copiarExpAHistorial` (ida): pasa a la tabla lo que se escribió antes de observar. Anotar cuántas copió.
 *     3. `PUT … value: "activo"`. Esperar un minuto (30 s de caché, más lo que tarde el último contenedor).
 *     4. Correr `copiarExpAHistorial` OTRA VEZ a los dos minutos: cubre lo que cayó en `audit_logs` entre la copia
 *        y el cambio, y lo que haya caído ahí mientras la tabla estuvo caída (en `activo` una falla de la tabla deja el
 *        cambio en `audit_logs`). La segunda vuelta debe dar 0 o muy pocas.
 *
 *  B. Bajar:  activo → observar o apagado
 *     1. `PUT … value: "observar"` (o `"apagado"`). Esperar un minuto.
 *     2. Correr `devolverHistorialAExp` (vuelta). A los dos minutos, otra vez. Sin esto, lo que la gente escribió
 *        mientras estuvo `activo` existe SOLO en la tabla y la pantalla (que ya lee de `audit_logs`) no lo ve. No se
 *        perdió: sigue en la tabla; la vuelta lo hace visible.
 *     3. Para volver a subir: el procedimiento A completo (la ida pone en la tabla lo escrito mientras estuvo apagado).
 *
 *  C. Quitar las tablas (casi nunca): el paso 3 de `deshacer.sql` ya incluye esta misma vuelta.
 *
 * LO QUE CAMBIA DE VISTA AL PASAR DE UN LADO A OTRO (documentado, no es un fallo):
 *   - El id de cada entrada. En la bitácora es el de `audit_logs`; en la tabla es el de la fila más
 *     `DESPLAZAMIENTO_ID_TABLA` (ver `expediente.ts`). Una entrada copiada cambia de id al cambiar de lado: la web y las
 *     apps vuelven a pedir la lista al abrir la pestaña, así que no se nota. Los ids de un lado nunca chocan con los del otro.
 *   - Se pierde `revierteId` en la vuelta (desde el 29-11-2026 lo escribe «deshacer desde el historial», `piloto.historial_deshacer`: en la bitácora vive en
 *     `changes.revierteId` y en la tabla en la columna `revierteId`, con ids de cada lado). DEUDA: ni la ida ni la vuelta
 *     traducen ese vínculo; antes de pasar `piloto.historial_tabla` a activo con deshechos ya hechos, hay que traducirlo
 *     por la llave empresa + tipo + registro + hora + clase + autor, con su prueba contra Postgres.
 *   - La huella de una nota con `Idempotency-Key` viaja en las dos copias: vive en `changes.claveEnvio` en la bitácora y
 *     en `campos._claveEnvio` en la tabla, así que el reenvío de una nota (cola sin conexión) se reconoce también
 *     DESPUÉS del cambio de lado.
 *
 * Lo que NO copian a propósito: filas sin empresa, de otra versión del sobre (`v` distinto de 1) o con clase
 * desconocida (ida); filas cuya empresa ya no existe (vuelta: `audit_logs` tiene llave foránea a `company_profile`,
 * la tabla nueva no). Un autor que ya no existe se copia sin autor en la vuelta (`audit_logs.userId` tiene llave foránea),
 * y la ida y la comparación reconocen como la misma fila a la de la bitácora que quedó sin autor (`ON DELETE SET NULL`)
 * y a la de la tabla que conserva el id del autor borrado (ver `MISMO_AUTOR_IDA`): el ciclo vuelta → ida da 0.
 *
 * Ni una ni otra se auditan ni avisan por tiempo real (SQL crudo no pasa por el middleware de Prisma).
 */

/** Lo único que se necesita de Prisma: `$executeRawUnsafe` devuelve cuántas filas escribió. */
export type EjecutorSql = { $executeRawUnsafe(sql: string): Promise<number> };

/**
 * «Es el mismo autor» entre una fila de la bitácora (`a`) y una de la tabla (`h`), para la ida y la comparación.
 *
 * Normalmente es el mismo id (o los dos sin autor). Pero `audit_logs.userId` es llave foránea con `ON DELETE SET NULL`
 * y `historial_registros.autorId` no tiene llave: si el autor se borra de verdad (`UsersService.remove`), la fila de la
 * bitácora queda con `userId` NULL y la de la tabla conserva el id viejo. Sin esta segunda rama, esos dos renglones
 * dejarían de reconocerse como el mismo evento: la ida lo duplicaría y la comparación daría una falsa alarma.
 * La rama NO es «NULL comodín»: solo cuenta si el autor de la tabla YA NO EXISTE; un autor vivo no coincide con una
 * fila sin autor. (La vuelta no la necesita: ya convierte a un autor borrado en NULL antes de comparar.)
 */
const MISMO_AUTOR_IDA = `(h."autorId" IS NOT DISTINCT FROM a."userId"
              OR (a."userId" IS NULL AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = h."autorId")))`;

/**
 * IDA: `audit_logs` (EXP) → `historial_registros`. El deduplicado compara empresa, tipo, registro, hora exacta, clase y
 * autor (ver `MISMO_AUTOR_IDA`): por eso en `observar` las dos escrituras llevan la misma hora, y una fila ya espejada
 * no se repite, ni siquiera si su autor se borró después. Respeta los anchos de las columnas (tipo 40, nota 500,
 * motor 80). Una nota con huella de envío la lleva en `campos._claveEnvio`.
 */
export const SQL_COPIA_IDA = `INSERT INTO historial_registros ("companyId","tipo","registroId","clase","origen","autorId","campos","nota","motor","createdAt")
SELECT a."companyId", a."entityType", a."entityId",
       a.changes->>'clase',
       CASE WHEN a.changes->>'origen' IN ('web','app','regla','ia','sistema') THEN a.changes->>'origen' ELSE 'sistema' END,
       a."userId",
       CASE
         WHEN a.changes->>'clase' = 'comentario' AND a.changes->>'claveEnvio' ~ '^[0-9a-f]{32}$'
           THEN jsonb_build_object('_claveEnvio', a.changes->>'claveEnvio')
         ELSE a.changes->'campos'
       END,
       NULLIF(left(a.changes->>'nota', 500), ''),
       NULLIF(left(a.changes->>'motor', 80), ''),
       a."createdAt"
  FROM audit_logs a
 WHERE a.action = 'EXP' AND a.source = 'expediente'
   AND a."companyId" IS NOT NULL
   AND length(a."entityType") <= 40
   AND a.changes->>'v' = '1'
   AND a.changes->>'clase' IN ('cambio','alta','comentario','sistema')
   AND NOT EXISTS (
         SELECT 1 FROM historial_registros h
          WHERE h."companyId" = a."companyId" AND h.tipo = a."entityType" AND h."registroId" = a."entityId"
            AND h."createdAt" = a."createdAt" AND h.clase = a.changes->>'clase'
            AND ${MISMO_AUTOR_IDA})
 ORDER BY a.id`;

/**
 * VUELTA: `historial_registros` → `audit_logs` (filas EXP). Mismo deduplicado que la ida. Una empresa que ya no existe no
 * se copia; un autor que ya no existe se copia como sin autor (`audit_logs` tiene llaves foráneas a las dos), y por eso
 * compara con ese mismo `autor` (NULL si ya no existe): reconoce la fila que la bitácora dejó sin autor al borrarlo
 * (`ON DELETE SET NULL`) y no necesita la segunda rama de `MISMO_AUTOR_IDA`. La huella de `campos._claveEnvio` vuelve a
 * `changes.claveEnvio` y sale de `changes.campos`.
 */
export const SQL_COPIA_VUELTA = `INSERT INTO audit_logs ("entityType","entityId",action,source,"companyId","userId",changes,"createdAt")
SELECT x.tipo, x."registroId", 'EXP', 'expediente', x.empresa, x.autor,
       jsonb_build_object('v', 1, 'clase', x.clase, 'origen', x.origen)
         || CASE WHEN x.campos_reales IS NOT NULL THEN jsonb_build_object('campos', x.campos_reales) ELSE '{}'::jsonb END
         || CASE WHEN x.nota   IS NOT NULL THEN jsonb_build_object('nota',   x.nota)   ELSE '{}'::jsonb END
         || CASE WHEN x.motor  IS NOT NULL THEN jsonb_build_object('motor',  x.motor)  ELSE '{}'::jsonb END
         || CASE WHEN x.huella IS NOT NULL THEN jsonb_build_object('claveEnvio', x.huella) ELSE '{}'::jsonb END,
       x."createdAt"
  FROM (SELECT h.*,
               (SELECT c.id FROM company_profile c WHERE c.id = h."companyId") AS empresa,
               (SELECT u.id FROM "User" u WHERE u.id = h."autorId") AS autor,
               CASE WHEN h.clase = 'comentario' AND jsonb_typeof(h.campos) = 'object' THEN h.campos->>'_claveEnvio' END AS huella,
               CASE WHEN jsonb_typeof(h.campos) = 'object' THEN NULLIF(h.campos - '_claveEnvio', '{}'::jsonb) ELSE h.campos END AS campos_reales
          FROM historial_registros h) x
 WHERE x.empresa IS NOT NULL
   AND NOT EXISTS (
         SELECT 1 FROM audit_logs a
          WHERE a.action = 'EXP' AND a.source = 'expediente'
            AND a."companyId" = x.empresa AND a."entityType" = x.tipo AND a."entityId" = x."registroId"
            AND a."createdAt" = x."createdAt" AND a.changes->>'clase' = x.clase
            AND a."userId" IS NOT DISTINCT FROM x.autor)
 ORDER BY x.id`;

/**
 * Cuántas filas tendría que mirar cada copia y por qué no copia algunas, para correr ANTES (solo lectura).
 * `fueraDeIda`: filas EXP que la ida no copia (sin empresa, otra versión, clase desconocida o tipo largo).
 */
export const SQL_DIAGNOSTICO_IDA = `SELECT count(*)::int AS total,
       count(*) FILTER (WHERE "companyId" IS NULL)::int AS sin_empresa,
       count(*) FILTER (WHERE changes->>'v' IS DISTINCT FROM '1')::int AS otra_version,
       count(*) FILTER (WHERE changes->>'clase' IS NULL OR changes->>'clase' NOT IN ('cambio','alta','comentario','sistema'))::int AS clase_desconocida
  FROM audit_logs WHERE action = 'EXP' AND source = 'expediente'`;

/**
 * Para comparar los dos lados durante `observar` (solo lectura; `$1` = desde cuándo, por ejemplo hace 48 h):
 * `faltan_en_tabla` = filas EXP de la bitácora que la tabla no tiene (la ida las copiaría); `sobran_en_tabla` = filas de
 * la tabla que la bitácora no tiene (la vuelta las copiaría). En observar sano las dos dan 0: las dos escrituras llevan la
 * misma hora. Un número distinto de 0 quiere decir que la tabla falló (mira el log) o que alguien escribió con otro modo.
 */
export const SQL_COMPARAR_OBSERVAR = `SELECT
  (SELECT count(*)::int FROM audit_logs a
    WHERE a.action = 'EXP' AND a.source = 'expediente' AND a."companyId" IS NOT NULL AND a.changes->>'v' = '1'
      AND a."createdAt" >= $1
      AND NOT EXISTS (
            SELECT 1 FROM historial_registros h
             WHERE h."companyId" = a."companyId" AND h.tipo = a."entityType" AND h."registroId" = a."entityId"
               AND h."createdAt" = a."createdAt" AND h.clase = a.changes->>'clase'
               AND ${MISMO_AUTOR_IDA})) AS faltan_en_tabla,
  (SELECT count(*)::int FROM historial_registros h
    WHERE h."createdAt" >= $1
      AND NOT EXISTS (
            SELECT 1 FROM audit_logs a
             WHERE a.action = 'EXP' AND a.source = 'expediente'
               AND a."companyId" = h."companyId" AND a."entityType" = h.tipo AND a."entityId" = h."registroId"
               AND a."createdAt" = h."createdAt" AND a.changes->>'clase' = h.clase
               AND ${MISMO_AUTOR_IDA})) AS sobran_en_tabla`;

/** Pasa a la tabla lo que `audit_logs` tiene de más (ida). Devuelve cuántas filas copió. Idempotente: la segunda vez, 0. */
export async function copiarExpAHistorial(prisma: EjecutorSql): Promise<number> {
  return prisma.$executeRawUnsafe(SQL_COPIA_IDA);
}

/** Devuelve a `audit_logs` lo que la tabla tiene de más (vuelta). Devuelve cuántas filas copió. Idempotente. */
export async function devolverHistorialAExp(prisma: EjecutorSql): Promise<number> {
  return prisma.$executeRawUnsafe(SQL_COPIA_VUELTA);
}
