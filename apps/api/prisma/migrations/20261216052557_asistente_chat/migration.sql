-- Asistente NEXARA (Adam, 16-12-2026: «mete un chat de IA… en la página pública y en la app… como un chat extra o
-- en los grupos con arrobados como en WhatsApp»). Solo agrega: una columna con valor por omisión y tres tablas
-- nuevas. Nada se borra ni se reescribe; los mensajes de chat existentes quedan con `asistente = false`.

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "asistente" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "asistente_mensajes" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "rol" VARCHAR(10) NOT NULL,
    "texto" TEXT NOT NULL,
    "fuente" VARCHAR(10),
    "intencion" VARCHAR(30),
    "canalId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asistente_mensajes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asistente_conocimiento" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "ambito" VARCHAR(10) NOT NULL DEFAULT 'PERSONAL',
    "titulo" VARCHAR(160) NOT NULL,
    "contenido" TEXT NOT NULL,
    "audiencia" VARCHAR(12) NOT NULL DEFAULT 'TODOS',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoPorId" INTEGER,
    "actualizadoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "asistente_conocimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asistente_publico_mensajes" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "sesion" VARCHAR(40) NOT NULL,
    "pregunta" TEXT NOT NULL,
    "respuesta" TEXT NOT NULL,
    "fueraDeTema" BOOLEAN NOT NULL DEFAULT false,
    "quiereCotizar" BOOLEAN NOT NULL DEFAULT false,
    "pagina" VARCHAR(300),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asistente_publico_mensajes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asistente_mensajes_companyId_userId_id_idx" ON "asistente_mensajes"("companyId", "userId", "id");
CREATE INDEX "asistente_conocimiento_companyId_ambito_activo_idx" ON "asistente_conocimiento"("companyId", "ambito", "activo");
CREATE INDEX "asistente_publico_mensajes_companyId_createdAt_idx" ON "asistente_publico_mensajes"("companyId", "createdAt");
CREATE INDEX "asistente_publico_mensajes_sesion_idx" ON "asistente_publico_mensajes"("sesion");

-- AddForeignKey
ALTER TABLE "asistente_mensajes" ADD CONSTRAINT "asistente_mensajes_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "asistente_mensajes" ADD CONSTRAINT "asistente_mensajes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "asistente_conocimiento" ADD CONSTRAINT "asistente_conocimiento_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "asistente_publico_mensajes" ADD CONSTRAINT "asistente_publico_mensajes_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
