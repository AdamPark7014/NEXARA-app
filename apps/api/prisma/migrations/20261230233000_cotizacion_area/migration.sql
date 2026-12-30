-- De qué área es una cotización aunque todavía no tenga proyecto, cliente de servicio ni cliente final (Adam, 30-12-2026).
-- Vacía: manda su destino. No cambia ninguna cotización existente.
ALTER TABLE "cotizaciones" ADD COLUMN IF NOT EXISTS "area" VARCHAR(12);
