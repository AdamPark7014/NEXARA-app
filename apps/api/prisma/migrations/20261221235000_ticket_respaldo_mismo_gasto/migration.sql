-- Un gasto puede traer dos papeles (el voucher de la terminal y su nota): el segundo queda como RESPALDO del primero y
-- no suma. Todo es opcional: los tickets que ya existen quedan igual.
ALTER TABLE "viatico_tickets"
  ADD COLUMN "respaldoDeId" INTEGER,
  ADD COLUMN "documento" VARCHAR(10),
  ADD COLUMN "archivoHash" VARCHAR(64),
  ADD COLUMN "gastoDistinto" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "viatico_tickets_respaldoDeId_idx" ON "viatico_tickets"("respaldoDeId");

ALTER TABLE "viatico_tickets"
  ADD CONSTRAINT "viatico_tickets_respaldoDeId_fkey" FOREIGN KEY ("respaldoDeId") REFERENCES "viatico_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
