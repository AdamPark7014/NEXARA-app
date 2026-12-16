-- Soporte del Asistente NEXARA (Adam, 16-12-2026: «que les responda… que detecte cuando sí sea algún tema real de la
-- plataforma… y que me avise a mí»; tarjeta: «Avisarme y mi Claude corrige»). Solo agrega: un valor al enum de
-- avisos y una tabla nueva. Nada se borra ni se reescribe.

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'SOPORTE_CASO';

-- CreateTable
CREATE TABLE "soporte_casos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "tipo" VARCHAR(12) NOT NULL,
    "tema" VARCHAR(20) NOT NULL,
    "veredicto" VARCHAR(20) NOT NULL,
    "texto" TEXT NOT NULL,
    "respuesta" TEXT NOT NULL,
    "resumen" VARCHAR(500) NOT NULL,
    "evidencia" JSONB,
    "detalle" TEXT,
    "insistio" BOOLEAN NOT NULL DEFAULT false,
    "avisado" BOOLEAN NOT NULL DEFAULT false,
    "estado" VARCHAR(12) NOT NULL DEFAULT 'nuevo',
    "nota" VARCHAR(1000),
    "atendidoPorId" INTEGER,
    "atendidoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "soporte_casos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "soporte_casos_companyId_estado_createdAt_idx" ON "soporte_casos"("companyId", "estado", "createdAt");
CREATE INDEX "soporte_casos_companyId_userId_createdAt_idx" ON "soporte_casos"("companyId", "userId", "createdAt");
CREATE INDEX "soporte_casos_companyId_tema_createdAt_idx" ON "soporte_casos"("companyId", "tema", "createdAt");

-- AddForeignKey
ALTER TABLE "soporte_casos" ADD CONSTRAINT "soporte_casos_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "soporte_casos" ADD CONSTRAINT "soporte_casos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "soporte_casos" ADD CONSTRAINT "soporte_casos_atendidoPorId_fkey" FOREIGN KEY ("atendidoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
