-- Con qué, cuándo y quién pagó un gasto. Todo opcional: lo pagado antes se queda sin estos datos.
ALTER TABLE "Expense" ADD COLUMN "fechaPago" DATE,
ADD COLUMN "formaPago" VARCHAR(20),
ADD COLUMN "referenciaPago" VARCHAR(60),
ADD COLUMN "pagadoPorId" INTEGER;

ALTER TABLE "Expense" ADD CONSTRAINT "Expense_pagadoPorId_fkey" FOREIGN KEY ("pagadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
