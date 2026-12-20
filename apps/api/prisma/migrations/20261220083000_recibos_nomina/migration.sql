-- Recibos de nómina firmados (CEO al emitir, persona de conformidad) y sus correos (Brevo).
-- Comprobante del pago de un gasto. Aditiva: no toca datos existentes.

CREATE TABLE IF NOT EXISTS "nomina_recibos" (
    "id" SERIAL NOT NULL,
    "companyId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "semanaId" INTEGER NOT NULL,
    "employeePaymentId" INTEGER,
    "folio" VARCHAR(30) NOT NULL,
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE_FIRMA',
    "total" DECIMAL(12,2) NOT NULL,
    "datos" JSONB NOT NULL,
    "emitidoPorId" INTEGER,
    "emitidoAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "huella" VARCHAR(64) NOT NULL,
    "pdfEmitido" VARCHAR(80) NOT NULL,
    "pdfFirmado" VARCHAR(80),
    "firmaArchivo" VARCHAR(80),
    "firmadoAt" TIMESTAMP(3),
    "firmadoIp" VARCHAR(64),
    "firmadoEquipo" VARCHAR(300),
    "anuladoAt" TIMESTAMP(3),
    "anuladoPorId" INTEGER,
    "motivoAnulacion" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "nomina_recibos_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "nomina_recibos_companyId_folio_key" ON "nomina_recibos"("companyId", "folio");
CREATE INDEX IF NOT EXISTS "nomina_recibos_companyId_userId_idx" ON "nomina_recibos"("companyId", "userId");
CREATE INDEX IF NOT EXISTS "nomina_recibos_semanaId_userId_idx" ON "nomina_recibos"("semanaId", "userId");
-- Un solo recibo vigente por persona y semana (los anulados quedan de historial).
CREATE UNIQUE INDEX IF NOT EXISTS "nomina_recibos_vigente_key" ON "nomina_recibos"("semanaId", "userId") WHERE "estado" <> 'ANULADO';

CREATE TABLE IF NOT EXISTS "nomina_recibo_correos" (
    "id" SERIAL NOT NULL,
    "reciboId" INTEGER NOT NULL,
    "companyId" INTEGER NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "para" VARCHAR(200) NOT NULL,
    "destinatario" VARCHAR(200),
    "asunto" VARCHAR(300) NOT NULL,
    "html" TEXT NOT NULL,
    "modo" VARCHAR(10) NOT NULL,
    "estado" VARCHAR(20) NOT NULL,
    "messageId" VARCHAR(200),
    "enviadoAt" TIMESTAMP(3),
    "entregadoAt" TIMESTAMP(3),
    "abiertoAt" TIMESTAMP(3),
    "error" VARCHAR(500),
    "revisadoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "nomina_recibo_correos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "nomina_recibo_correos_reciboId_idx" ON "nomina_recibo_correos"("reciboId");
CREATE INDEX IF NOT EXISTS "nomina_recibo_correos_companyId_estado_idx" ON "nomina_recibo_correos"("companyId", "estado");

ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "comprobantePagoUrl" VARCHAR(500);

DO $$ BEGIN
  ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_semanaId_fkey" FOREIGN KEY ("semanaId") REFERENCES "nomina_semanas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_employeePaymentId_fkey" FOREIGN KEY ("employeePaymentId") REFERENCES "employee_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_emitidoPorId_fkey" FOREIGN KEY ("emitidoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_anuladoPorId_fkey" FOREIGN KEY ("anuladoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibo_correos" ADD CONSTRAINT "nomina_recibo_correos_reciboId_fkey" FOREIGN KEY ("reciboId") REFERENCES "nomina_recibos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "nomina_recibo_correos" ADD CONSTRAINT "nomina_recibo_correos_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
