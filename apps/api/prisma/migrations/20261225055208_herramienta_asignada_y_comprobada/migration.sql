-- Herramienta asignada sin solicitud y comprobación de uso (aditiva).
ALTER TABLE "tool_requests"
  ADD COLUMN "asignadoPorId" INTEGER,
  ADD COLUMN "comprobacionFotos" JSONB,
  ADD COLUMN "comprobacionNota" TEXT,
  ADD COLUMN "comprobadoAt" TIMESTAMP(3);

ALTER TABLE "tool_requests"
  ADD CONSTRAINT "tool_requests_asignadoPorId_fkey" FOREIGN KEY ("asignadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
