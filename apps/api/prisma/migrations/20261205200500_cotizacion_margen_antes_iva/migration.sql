-- Dónde se aplica el margen general de la cotización: antes o después del IVA.
-- Aditiva: la columna nace con DESPUES_IVA (la forma de siempre), así que ninguna cotización existente
-- cambia ni un centavo. Las nuevas las crea el servidor con ANTES_IVA.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MarginMode') THEN
    CREATE TYPE "MarginMode" AS ENUM ('ANTES_IVA', 'DESPUES_IVA');
  END IF;
END
$$;

ALTER TABLE "cotizaciones" ADD COLUMN IF NOT EXISTS "marginMode" "MarginMode" NOT NULL DEFAULT 'DESPUES_IVA';
