-- A quién se quitó de un canal (28-12-2026). Un canal abierto mete solo a quien lo abre: sin esto, quien fue quitado
-- volvía a entrar al tocarlo. Aditiva.

-- CreateTable
CREATE TABLE "chat_miembros_retirados" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "channelId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "retiradoPorId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_miembros_retirados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_miembros_retirados_channelId_userId_key" ON "chat_miembros_retirados"("channelId", "userId");

-- CreateIndex
CREATE INDEX "chat_miembros_retirados_userId_idx" ON "chat_miembros_retirados"("userId");

-- CreateIndex
CREATE INDEX "chat_miembros_retirados_companyId_idx" ON "chat_miembros_retirados"("companyId");

-- AddForeignKey
ALTER TABLE "chat_miembros_retirados" ADD CONSTRAINT "chat_miembros_retirados_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "chat_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
