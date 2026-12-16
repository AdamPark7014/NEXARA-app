-- Resumen corto de la llamada que el personal revisó y le mandó al cliente (16-12-2026).
ALTER TABLE "llamadas" ADD COLUMN "resumenClienteAt" TIMESTAMP(3);
ALTER TABLE "llamadas" ADD COLUMN "resumenClientePorId" INTEGER;
ALTER TABLE "llamadas" ADD COLUMN "resumenClienteMsgId" INTEGER;
