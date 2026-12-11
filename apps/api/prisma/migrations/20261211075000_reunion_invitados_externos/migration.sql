-- Invitados de fuera en una reunión (Adam, 11-12-2026). Solo agrega una columna con valor por omisión.
ALTER TABLE "operational_meetings" ADD COLUMN IF NOT EXISTS "invitadosExternos" JSONB NOT NULL DEFAULT '[]';
