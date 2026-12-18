-- Llamadas en iPhone con la app cerrada (CallKit + PushKit, 18-12-2026): token VoIP de APNs por teléfono.
-- Solo agrega columnas que aceptan vacío; no toca filas existentes.
ALTER TABLE "UserPushEndpoint" ADD COLUMN "voipToken" VARCHAR(256);
ALTER TABLE "UserPushEndpoint" ADD COLUMN "voipSandbox" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "UserPushEndpoint_voipToken_key" ON "UserPushEndpoint"("voipToken");
