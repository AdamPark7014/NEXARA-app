-- Facturas: solicitud de cancelación en espera del cliente, último envío por correo, y archivo y cancelación del
-- complemento de pago. Solo agrega columnas vacías; no toca datos.
ALTER TABLE "invoices"
  ADD COLUMN "cancelRequestedAt" TIMESTAMP(3),
  ADD COLUMN "emailSentAt" TIMESTAMP(3),
  ADD COLUMN "emailSentTo" VARCHAR(400);

ALTER TABLE "payments"
  ADD COLUMN "cfdiXml" TEXT,
  ADD COLUMN "cfdiCancelledAt" TIMESTAMP(3),
  ADD COLUMN "cfdiCancelledUuid" VARCHAR(80);

-- La retención de IVA de servicios (10.6667 %) no cabía: la columna solo admitía hasta 9.9999. Ampliar no pierde nada.
ALTER TABLE "invoice_items" ALTER COLUMN "ivaRetRate" TYPE DECIMAL(7,4);
