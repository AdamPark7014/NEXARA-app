-- Lo que la persona dijo y lo que la IA interpretó (Adam, 29-12-2026). Aditiva.

-- CreateTable
CREATE TABLE "ia_interpretaciones" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER,
    "proceso" VARCHAR(60) NOT NULL,
    "origen" VARCHAR(10) NOT NULL,
    "dicho" TEXT,
    "dichoEn" VARCHAR(40),
    "entidad" VARCHAR(40),
    "entidadId" INTEGER,
    "entrada" JSONB,
    "interpretado" JSONB,
    "resultado" JSONB,
    "corregido" JSONB,
    "cambios" JSONB,
    "veredicto" VARCHAR(12) NOT NULL DEFAULT 'SIN_REVISAR',
    "nota" VARCHAR(500),
    "revisadoPorId" INTEGER,
    "revisadoAt" TIMESTAMP(3),
    "modelo" VARCHAR(60),
    "usd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ms" INTEGER,
    "error" VARCHAR(300),
    "deCliente" BOOLEAN NOT NULL DEFAULT false,
    "contenidoBorradoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ia_interpretaciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ia_interpretaciones_companyId_createdAt_idx" ON "ia_interpretaciones"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "ia_interpretaciones_companyId_proceso_createdAt_idx" ON "ia_interpretaciones"("companyId", "proceso", "createdAt");

-- CreateIndex
CREATE INDEX "ia_interpretaciones_veredicto_proceso_createdAt_idx" ON "ia_interpretaciones"("veredicto", "proceso", "createdAt");

-- CreateIndex
CREATE INDEX "ia_interpretaciones_entidad_entidadId_idx" ON "ia_interpretaciones"("entidad", "entidadId");

-- CreateIndex
CREATE INDEX "ia_interpretaciones_userId_idx" ON "ia_interpretaciones"("userId");
