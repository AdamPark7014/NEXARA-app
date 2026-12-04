-- Copia de IDA del Historial: audit_logs (filas EXP) -> historial_registros. Solo copia, no borra; idempotente.
-- Generado de SQL_COPIA_IDA en apps/api/src/common/expediente/copiar-historial.ts (PILOTO.md 7.3.1). Escribe en produccion: pide el si de Adam.
-- Uso: docker exec -i nexara-db sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < copiar-historial-exp.sql
BEGIN;
INSERT INTO historial_registros ("companyId","tipo","registroId","clase","origen","autorId","campos","nota","motor","createdAt")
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
            AND (h."autorId" IS NOT DISTINCT FROM a."userId"
              OR (a."userId" IS NULL AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = h."autorId"))))
 ORDER BY a.id;
COMMIT;
