-- Audiencias del chat (16-12-2026): carriles e hilos privados dentro de un canal. Aditiva.

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN "audienciaId" INTEGER;

-- CreateTable
CREATE TABLE "chat_audiencias" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "channelId" INTEGER NOT NULL,
    "tipo" VARCHAR(10) NOT NULL,
    "clave" VARCHAR(60) NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "creadoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_audiencias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_audiencia_miembros" (
    "id" SERIAL NOT NULL,
    "audienciaId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "agregadoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_audiencia_miembros_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chat_audiencias_companyId_idx" ON "chat_audiencias"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "chat_audiencias_channelId_clave_key" ON "chat_audiencias"("channelId", "clave");

-- CreateIndex
CREATE INDEX "chat_audiencia_miembros_userId_idx" ON "chat_audiencia_miembros"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "chat_audiencia_miembros_audienciaId_userId_key" ON "chat_audiencia_miembros"("audienciaId", "userId");

-- CreateIndex
CREATE INDEX "chat_messages_audienciaId_idx" ON "chat_messages"("audienciaId");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_audienciaId_fkey" FOREIGN KEY ("audienciaId") REFERENCES "chat_audiencias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_audiencias" ADD CONSTRAINT "chat_audiencias_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "chat_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_audiencia_miembros" ADD CONSTRAINT "chat_audiencia_miembros_audienciaId_fkey" FOREIGN KEY ("audienciaId") REFERENCES "chat_audiencias"("id") ON DELETE CASCADE ON UPDATE CASCADE;
