-- Permisos por horas (salir antes, llegar tarde o un hueco) y pagos de nómina de cuándo a cuándo.
-- Aditiva: columnas opcionales y una tabla nueva. No cambia ninguna fila existente.
ALTER TABLE "leave_requests" ADD COLUMN IF NOT EXISTS "horaDesde" VARCHAR(5);
ALTER TABLE "leave_requests" ADD COLUMN IF NOT EXISTS "horaHasta" VARCHAR(5);

CREATE TABLE IF NOT EXISTS "nomina_pagos_periodo" (
  "id" SERIAL NOT NULL,
  "companyId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "desde" DATE NOT NULL,
  "hasta" DATE NOT NULL,
  "total" DECIMAL(12,2) NOT NULL,
  "forma" VARCHAR(20) NOT NULL,
  "fecha" DATE NOT NULL,
  "comprobanteUrl" VARCHAR(500),
  "detalle" JSONB NOT NULL,
  "employeePaymentId" INTEGER,
  "creadoPorId" INTEGER,
  "anuladoAt" TIMESTAMP(3),
  "anuladoPorId" INTEGER,
  "motivoAnulacion" VARCHAR(500),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "nomina_pagos_periodo_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "nomina_pagos_periodo_rango" CHECK ("hasta" >= "desde"),
  CONSTRAINT "nomina_pagos_periodo_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "nomina_pagos_periodo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "nomina_pagos_periodo_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "nomina_pagos_periodo_employeePaymentId_fkey" FOREIGN KEY ("employeePaymentId") REFERENCES "employee_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "nomina_pagos_periodo_companyId_userId_desde_idx" ON "nomina_pagos_periodo"("companyId", "userId", "desde");

ALTER TABLE "nomina_recibos" ALTER COLUMN "semanaId" DROP NOT NULL;
ALTER TABLE "nomina_recibos" ADD COLUMN IF NOT EXISTS "pagoPeriodoId" INTEGER;
CREATE INDEX IF NOT EXISTS "nomina_recibos_pagoPeriodoId_idx" ON "nomina_recibos"("pagoPeriodoId");
ALTER TABLE "nomina_recibos" ADD CONSTRAINT "nomina_recibos_pagoPeriodoId_fkey" FOREIGN KEY ("pagoPeriodoId") REFERENCES "nomina_pagos_periodo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Un solo recibo vigente por pago de periodo (igual que por semana).
CREATE UNIQUE INDEX IF NOT EXISTS "nomina_recibos_periodo_vigente_key" ON "nomina_recibos"("pagoPeriodoId") WHERE "pagoPeriodoId" IS NOT NULL AND "estado" <> 'ANULADO';
