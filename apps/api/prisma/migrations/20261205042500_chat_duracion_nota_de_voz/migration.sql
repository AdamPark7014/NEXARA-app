-- Duración de la nota de voz del chat (pedido de la dirección v2, 04-12-2026).
--
-- SOLO AGREGA una columna NULL a `chat_messages`: ningún DROP, UPDATE ni DELETE, ninguna llave foránea, ningún índice.
-- Los mensajes que ya existen quedan con NULL y se leen igual (las apps viejas seguían leyendo la duración del nombre del
-- archivo). Idempotente (IF NOT EXISTS). Para deshacerla: ALTER TABLE "chat_messages" DROP COLUMN "duracionMs";

ALTER TABLE "chat_messages" ADD COLUMN IF NOT EXISTS "duracionMs" INTEGER;
