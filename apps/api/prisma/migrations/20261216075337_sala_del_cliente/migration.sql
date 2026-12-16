-- Sala del cliente (16-12-2026): mensajes escritos desde el portal de servicio y carriles que ve el cliente. Aditiva.

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN "portalAutor" VARCHAR(160);

-- AlterTable
ALTER TABLE "chat_audiencias" ADD COLUMN "externa" BOOLEAN NOT NULL DEFAULT false;
