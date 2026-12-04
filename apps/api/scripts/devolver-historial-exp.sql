-- Copia de VUELTA del Historial: historial_registros -> audit_logs (filas EXP). Solo copia, no borra; idempotente.
-- Generado de SQL_COPIA_VUELTA en apps/api/src/common/expediente/copiar-historial.ts (PILOTO.md 7.3.1). Correr al bajar piloto.historial_tabla de activo, y otra vez a los 2 minutos.
BEGIN;
INSERT INTO audit_logs ("entityType","entityId",action,source,"companyId","userId",changes,"createdAt")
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
 ORDER BY x.id;
COMMIT;
