-- Colección de stickers de cada persona (28-12-2026). Aditiva.

-- CreateTable
CREATE TABLE "chat_stickers" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_stickers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_stickers_userId_companyId_url_key" ON "chat_stickers"("userId", "companyId", "url");

-- CreateIndex
CREATE INDEX "chat_stickers_companyId_idx" ON "chat_stickers"("companyId");

-- AddForeignKey
ALTER TABLE "chat_stickers" ADD CONSTRAINT "chat_stickers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
