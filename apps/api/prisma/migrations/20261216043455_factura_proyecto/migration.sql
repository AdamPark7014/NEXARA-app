-- Factura ligada al proyecto (Adam, 14-12-2026: «factura de un proyecto se liga al proyecto»).
-- Solo agrega una columna que puede ir vacía. Nada se borra.

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "proyectoId" INTEGER;

-- CreateIndex
CREATE INDEX "invoices_proyectoId_idx" ON "invoices"("proyectoId");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_proyectoId_fkey" FOREIGN KEY ("proyectoId") REFERENCES "operational_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Las facturas que ya existen toman el proyecto de su cotización, si esa cotización ya está en un proyecto;
-- las que no, el de su actividad. Solo llena vacíos: no cambia ninguna liga existente.
UPDATE "invoices" i
   SET "proyectoId" = c."proyectoId"
  FROM "cotizaciones" c
 WHERE i."cotizacionId" = c."id"
   AND c."proyectoId" IS NOT NULL
   AND i."proyectoId" IS NULL
   AND i."companyId" = c."companyId";

UPDATE "invoices" i
   SET "proyectoId" = a."projectId"
  FROM "Activity" a
 WHERE i."activityId" = a."id"
   AND a."projectId" IS NOT NULL
   AND i."proyectoId" IS NULL
   AND i."companyId" = a."companyId";
