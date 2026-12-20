-- Avisos que se van con la sesión (revisión en frío del Perfil, 20-12-2026): el token de push guarda el jti de la sesión con
-- la que se dio de alta, para borrarlo al cerrar esa sesión o al cambiar la contraseña. Solo agrega: columna nullable e índice;
-- las filas existentes quedan con NULL y no se tocan.
ALTER TABLE "UserPushEndpoint" ADD COLUMN IF NOT EXISTS "sessionJti" VARCHAR(64);
CREATE INDEX IF NOT EXISTS "UserPushEndpoint_sessionJti_idx" ON "UserPushEndpoint"("sessionJti");
