-- Catálogo de equipos y equipos por actividad (modelo único de actividades, 18-12-2026). Solo agrega.
CREATE TABLE IF NOT EXISTS "equipos_catalogo" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "familia" VARCHAR(24) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "marca" VARCHAR(80) NOT NULL DEFAULT '',
    "modelo" VARCHAR(120) NOT NULL DEFAULT '',
    "creadoPorId" INTEGER,
    "archivadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "equipos_catalogo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "equipos_catalogo_companyId_familia_idx" ON "equipos_catalogo"("companyId", "familia");

CREATE TABLE IF NOT EXISTS "actividad_equipos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "activityId" INTEGER NOT NULL,
    "equipoId" INTEGER,
    "equipoBase" VARCHAR(16),
    "familia" VARCHAR(24) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "valores" JSONB NOT NULL DEFAULT '[]',
    "orden" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "actividad_equipos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "actividad_equipos_activityId_idx" ON "actividad_equipos"("activityId");
CREATE INDEX IF NOT EXISTS "actividad_equipos_companyId_idx" ON "actividad_equipos"("companyId");
