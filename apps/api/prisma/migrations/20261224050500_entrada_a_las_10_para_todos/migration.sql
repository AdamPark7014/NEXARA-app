-- La entrada de todos es a las 10:00 (Adam, 24-12-2026). El 28-10-2026 se cargó a la cuadrilla un horario propio de
-- 08:00 a 17:00: con él se les medía retardo desde las 8. Cambiar la hora de un día concreto se hace en Horarios.
INSERT INTO "audit_logs" ("entityType", "entityId", "action", "previousData", "changes", "companyId", "source", "createdAt")
SELECT 'WorkSchedule', "id", 'HORARIO_PROPIO',
       jsonb_build_object('horaEntrada', "horaEntrada", 'horaSalida', "horaSalida"),
       jsonb_build_object('horaEntrada', '10:00', 'horaSalida', '18:00', 'motivo', 'Entrada a las 10:00 para todos (Adam, 24-12-2026)'),
       "companyId", 'migracion', CURRENT_TIMESTAMP
FROM "work_schedules" WHERE "horaEntrada" = '08:00' AND "horaSalida" = '17:00';

UPDATE "work_schedules" SET "horaEntrada" = '10:00', "horaSalida" = '18:00', "updatedAt" = CURRENT_TIMESTAMP
WHERE "horaEntrada" = '08:00' AND "horaSalida" = '17:00';
