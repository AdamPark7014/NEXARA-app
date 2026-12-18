-- Foto del canal (la sube quien escribe en él) e ícono que elige la IA por el nombre (Adam, 18-12-2026).
ALTER TABLE "chat_channels" ADD COLUMN "fotoUrl" VARCHAR(500);
ALTER TABLE "chat_channels" ADD COLUMN "icono" VARCHAR(16);
ALTER TABLE "chat_channels" ADD COLUMN "iconoColor" VARCHAR(16);
