-- La ficha de Servicios apunta a su cliente de operación, que es el que guardan las actividades: así una actividad de
-- servicio solo acepta clientes que existen en Servicios. Solo agrega una columna vacía; ninguna fila cambia.
ALTER TABLE "servicio_clientes" ADD COLUMN "clienteOperacionId" INTEGER;

CREATE UNIQUE INDEX "servicio_clientes_clienteOperacionId_key" ON "servicio_clientes"("clienteOperacionId");

ALTER TABLE "servicio_clientes"
  ADD CONSTRAINT "servicio_clientes_clienteOperacionId_fkey" FOREIGN KEY ("clienteOperacionId") REFERENCES "service_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
