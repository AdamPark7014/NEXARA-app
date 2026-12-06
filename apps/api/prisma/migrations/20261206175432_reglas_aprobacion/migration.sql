-- Quién firma cada flujo (PAR-02). Solo agrega un tipo y una tabla: sin filas, viáticos, vehículos
-- y multas siguen con la cadena de fábrica, así que nada cambia hasta que dirección guarde una regla.
DO $$ BEGIN
  CREATE TYPE "TipoAprobador" AS ENUM ('ROL', 'PERSONA', 'CAPACIDAD', 'JEFE_DIRECTO');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "reglas_aprobacion" (
  "id" SERIAL NOT NULL,
  "companyId" INTEGER NOT NULL,
  "flujo" VARCHAR(30) NOT NULL,
  "paso" INTEGER NOT NULL,
  "etiqueta" VARCHAR(120) NOT NULL,
  "tipoAprobador" "TipoAprobador" NOT NULL DEFAULT 'ROL',
  "rolKey" VARCHAR(40),
  "aprobadorId" INTEGER,
  "capacidad" VARCHAR(60),
  "montoDesde" DECIMAL(14,2),
  "horasParaEscalar" INTEGER,
  "horasHabiles" BOOLEAN NOT NULL DEFAULT true,
  "vigenteDesde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "vigenteHasta" TIMESTAMP(3),
  "actualizadoPorId" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reglas_aprobacion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "reglas_aprobacion_companyId_flujo_paso_idx" ON "reglas_aprobacion"("companyId", "flujo", "paso");
