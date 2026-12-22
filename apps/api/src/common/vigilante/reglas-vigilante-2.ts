/**
 * Segunda tanda de reglas del vigilante (29-11-2026): las que faltaban del catálogo R1 a R39.
 *
 * Cada consulta la diseñó una persona y la intentó refutar otra, y las dos la corrieron contra producción en solo
 * lectura antes de entrar aquí (nombres de tabla y columna comprobados, menos de 2 s, sin falsos positivos conocidos).
 * Varias tablas (almacén, facturas, pólizas, nómina) están vacías hoy: esas reglas valen cero hasta que haya datos.
 *
 * Fuera a propósito: R9 (ya lo impide un índice único), R29 (lo impide la llave única de la póliza) y la parte de R32
 * que no se puede decidir con SQL. El detalle y el porqué de cada una está en
 * `C:/dev/datos/proyectos-claude/nexara/ola2-historial/reglas-restantes-2026-11-28.json`.
 *
 * Las letras (R26a, R26b…) parten una regla del catálogo que habla de varias tablas en una consulta por tabla.
 */
import type { ReglaVigilante } from './reglas-vigilante.js';

export const REGLAS_VIGILANTE_2: readonly ReglaVigilante[] = [
  {
    id: 'R1', area: 'actividades', tipo: "Activity", importante: false, arregloSeguro: false,
    debe: "Toda actividad abierta creada desde el 20-11 es de un solo día y cabe en una jornada.",
    sql: `SELECT a.id, a."companyId" FROM "Activity" a WHERE a."deletedAt" IS NULL AND a.estatus IN ('Pendiente','Asignada','En Proceso','Rechazada') AND a."fechaAsignacion" >= '2026-11-20 06:00:00' AND ((a."periodoInicio" IS NOT NULL AND a."periodoFin" IS NOT NULL AND a."periodoInicio" <> a."periodoFin") OR a."tiempoEstimadoMin" > 420 OR (SELECT count(DISTINCT (x AT TIME ZONE 'UTC' AT TIME ZONE 'America/Mexico_City')::date) FROM (VALUES (a."fechaInicio"), (a."fechaMaxima"), (a."fechaEntregaEsperada")) v(x)) > 1)`,
  },
  {
    id: 'R2', area: 'actividades', tipo: "Activity", importante: false, arregloSeguro: false,
    debe: "Toda actividad Finalizada tiene aprobada la evidencia de cada persona que la ejecuta.",
    sql: `SELECT a.id, a."companyId" FROM "Activity" a WHERE a."deletedAt" IS NULL AND a.estatus = 'Finalizada' AND coalesce(a."coreKind", '') <> 'comercial' AND EXISTS (SELECT 1 FROM (SELECT s."userId" AS uid FROM activity_assignees s WHERE s."activityId" = a.id AND s."retiradoAt" IS NULL AND NOT (a."assignmentCharge" IS NOT DISTINCT FROM 'despacho' AND (s.rol = 'LEAD' OR s."userId" = a."responsableId")) UNION SELECT a."responsableId" AS uid WHERE a."assignmentCharge" IS DISTINCT FROM 'despacho') r WHERE NOT EXISTS (SELECT 1 FROM activity_evidences e WHERE e."activityId" = a.id AND e."userId" = r.uid AND e."reviewStatus" = 'APPROVED'))`,
  },
  {
    id: 'R4', area: 'actividades', tipo: "Activity", importante: false, arregloSeguro: false,
    debe: "Una actividad que no se cumplió no vuelve a estar abierta sin que alguien la reprograme.",
    sql: `SELECT a.id, a."companyId" FROM "Activity" a WHERE a."deletedAt" IS NULL AND a.estatus IN ('Pendiente','Asignada','En Proceso','Rechazada','Por Validar') AND EXISTS (SELECT 1 FROM activity_non_compliances n WHERE n."activityId" = a.id AND n."reprogramadaAt" IS NULL AND n."registradoAt" = (SELECT max(n2."registradoAt") FROM activity_non_compliances n2 WHERE n2."activityId" = a.id))`,
  },
  {
    id: 'R10', area: 'asistencia', tipo: null, importante: true, arregloSeguro: false,
    debe: "Toda checada tiene su día de jornada, y es el día de México de su hora (salvo la salida de un turno de noche y la entrada del segundo turno).",
    sql: `SELECT a.id, a."companyId" FROM "Attendance" a WHERE a."workDate" IS DISTINCT FROM (a.timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Mexico_City')::date AND NOT (a."workDate" IS NOT NULL AND a.type = 'salida' AND ((a.timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Mexico_City')::date - a."workDate") BETWEEN -1 AND 1 AND EXISTS (SELECT 1 FROM "Attendance" e WHERE e."companyId" = a."companyId" AND e."userId" = a."userId" AND e."workDate" = a."workDate" AND e.type = 'entrada' AND e.timestamp <= a.timestamp)) AND NOT (a."workDate" IS NOT NULL AND a.type = 'entrada' AND a."workDate" = (a.timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Mexico_City')::date + 1 AND EXISTS (SELECT 1 FROM "Attendance" o WHERE o."companyId" = a."companyId" AND o."userId" = a."userId" AND o.id <> a.id AND o.type = 'entrada' AND (o."workDate" = a."workDate" - 1 OR (o.timestamp AT TIME ZONE 'UTC' AT TIME ZONE 'America/Mexico_City')::date = a."workDate" - 1)))`,
  },
  {
    id: 'R12', area: 'asistencia', tipo: null, importante: true, arregloSeguro: false,
    debe: "La jornada de cada día (abierta o cerrada, su última entrada y sus minutos) dice lo mismo que las checadas de ese día.",
    sql: `SELECT d.id, d."companyId" FROM "AttendanceDay" d LEFT JOIN "Attendance" e ON e."companyId" = d."companyId" AND e."userId" = d."userId" AND e."workDate" = d.date AND e.type = 'entrada' LEFT JOIN "Attendance" s ON s."companyId" = d."companyId" AND s."userId" = d."userId" AND s."workDate" = d.date AND s.type = 'salida' WHERE (e.id IS NULL AND (d."isOpen" OR d."totalMinutes" > 0)) OR (e.id IS NOT NULL AND d."isOpen" AND s.id IS NOT NULL AND s.timestamp >= e.timestamp AND s.timestamp < (now() AT TIME ZONE 'UTC') - interval '10 minutes') OR (e.id IS NOT NULL AND d."isOpen" AND s.id IS NULL AND d."lastEntryAt" IS DISTINCT FROM e.timestamp) OR (e.id IS NOT NULL AND NOT d."isOpen" AND s.id IS NULL) OR (NOT d."isOpen" AND d."lastEntryAt" IS NOT NULL) OR (e.id IS NOT NULL AND NOT d."isOpen" AND s.id IS NOT NULL AND s.timestamp < (now() AT TIME ZONE 'UTC') - interval '10 minutes' AND d."totalMinutes" <> GREATEST(0, CEIL(EXTRACT(EPOCH FROM (s.timestamp - e.timestamp)) / 60)))`,
  },
  {
    id: 'R14', area: 'almacen', tipo: null, importante: true, arregloSeguro: false,
    debe: "Ninguna serie sale dos veces seguidas sin haber regresado antes al almacén.",
    sql: `SELECT DISTINCT x.id FROM (SELECT m.id, m.type, lag(m.type) OVER (PARTITION BY m."companyId", m."productId", upper(regexp_replace(trim(s.serie), ' +', ' ', 'g')) ORDER BY m."createdAt", m.id) AS anterior FROM stock_movements m CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(m.series) = 'array' THEN m.series ELSE '[]'::jsonb END) AS s(serie) WHERE m.series IS NOT NULL AND trim(s.serie) <> '') x WHERE x.type IN ('DISPATCH','SCRAP','PRODUCTION_OUT') AND x.anterior IN ('DISPATCH','SCRAP','PRODUCTION_OUT')`,
  },
  {
    id: 'R15', area: 'almacen', tipo: null, importante: true, arregloSeguro: false,
    debe: "Ninguna serie se recibe dos veces en almacén sin haber salido antes.",
    sql: `SELECT DISTINCT x.id FROM (SELECT m.id, m.type, lag(m.type) OVER (PARTITION BY m."companyId", m."productId", upper(regexp_replace(trim(s.serie), ' +', ' ', 'g')) ORDER BY m."createdAt", m.id) AS anterior FROM stock_movements m CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(m.series) = 'array' THEN m.series ELSE '[]'::jsonb END) AS s(serie) WHERE m.series IS NOT NULL AND trim(s.serie) <> '') x WHERE x.type IN ('RECEIPT','PRODUCTION_IN') AND x.anterior IN ('RECEIPT','RETURN','PRODUCTION_IN','TRANSFER')`,
  },
  {
    id: 'R16', area: 'almacen', tipo: null, importante: false, arregloSeguro: false,
    debe: "Ninguna serie sale de un almacén distinto al que la tenía registrada.",
    sql: `SELECT DISTINCT x.id FROM (SELECT m.id, m."companyId", m."productId", m."createdAt", m.type, m."fromWarehouseId" AS origen, lag(m.type) OVER w AS tipo_anterior, lag(m."toWarehouseId") OVER w AS destino_anterior, lag(m."createdAt") OVER w AS creado_anterior, lag(m.id) OVER w AS id_anterior FROM stock_movements m CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(m.series) = 'array' THEN m.series ELSE '[]'::jsonb END) AS s(serie) WHERE m.series IS NOT NULL AND trim(s.serie) <> '' WINDOW w AS (PARTITION BY m."companyId", m."productId", upper(regexp_replace(trim(s.serie), ' +', ' ', 'g')) ORDER BY m."createdAt", m.id)) x WHERE x.type IN ('DISPATCH','SCRAP','PRODUCTION_OUT','TRANSFER') AND x.tipo_anterior IN ('RECEIPT','PRODUCTION_IN','RETURN','TRANSFER') AND x.origen IS NOT NULL AND x.destino_anterior IS NOT NULL AND x.origen <> x.destino_anterior AND NOT EXISTS (SELECT 1 FROM stock_movements t WHERE t."companyId" = x."companyId" AND t."productId" = x."productId" AND t."toWarehouseId" = x.origen AND (t."createdAt", t.id) > (x.creado_anterior, x.id_anterior) AND (t."createdAt", t.id) < (x."createdAt", x.id))`,
  },
  {
    id: 'R17', area: 'almacen', tipo: null, importante: true, arregloSeguro: false,
    debe: "Ninguna existencia es negativa y lo apartado nunca es mayor a lo que hay.",
    sql: `SELECT id, "companyId" FROM stock_levels WHERE quantity < 0 OR "reservedQty" > quantity`,
  },
  {
    id: 'R18', area: 'almacen', tipo: null, importante: true, arregloSeguro: false,
    debe: "Cada producto tiene una sola fila de existencias sin ubicación por almacén.",
    sql: `SELECT min(id) AS id, "companyId" FROM stock_levels WHERE "locationId" IS NULL GROUP BY "companyId", "productId", "warehouseId" HAVING count(*) > 1`,
  },
  {
    id: 'R19', area: 'almacen', tipo: null, importante: true, arregloSeguro: false,
    debe: "Lo recibido de cada partida de compra no pasa de lo pedido y es la suma de sus recepciones.",
    sql: `SELECT i.id FROM purchase_order_items i JOIN purchase_orders o ON o.id = i."purchaseOrderId" AND o."deletedAt" IS NULL LEFT JOIN (SELECT "purchaseOrderItemId", sum("quantityReceived") AS recibido FROM goods_receipt_items GROUP BY "purchaseOrderItemId") r ON r."purchaseOrderItemId" = i.id WHERE i."receivedQty" > i.quantity OR i."receivedQty" <> coalesce(r.recibido, 0)`,
  },
  {
    id: 'R20', area: 'almacen', tipo: null, importante: true, arregloSeguro: false,
    debe: "Toda recepción de mercancía con monto tiene su póliza de provisión.",
    sql: `SELECT g.id, g."companyId" FROM goods_receipts g WHERE g."journalEntryId" IS NULL AND g."createdAt" < now() - interval '10 minutes' AND EXISTS (SELECT 1 FROM goods_receipt_items gi JOIN purchase_order_items pi ON pi.id = gi."purchaseOrderItemId" WHERE gi."goodsReceiptId" = g.id AND gi."quantityReceived" > 0 AND pi."unitPrice" > 0) AND NOT EXISTS (SELECT 1 FROM journal_entries j WHERE j."companyId" = g."companyId" AND j.reference = 'GR-ACCRUAL-' || g.id)`,
  },
  {
    id: 'R21', area: 'ventas', tipo: "Cotizacion", importante: true, arregloSeguro: false,
    debe: "El total de toda cotización es la suma de sus partidas con descuento, IVA, retenciones y margen (tolerando un centavo; con el margen antes del IVA, el subtotal y los impuestos guardados ya lo traen).",
    sql: `SELECT c.id, c."companyId" FROM cotizaciones c LEFT JOIN (SELECT i."cotizacionId" AS cid, sum(i.qty * i."unitPrice" + i."laborHours" * i."laborRate") AS sub, sum((i.qty * i."unitPrice" + i."laborHours" * i."laborRate") * i.discount / 100.0) AS dto, sum((i.qty * i."unitPrice" + i."laborHours" * i."laborRate") * (1 - i.discount / 100.0) * (CASE WHEN k."conIva" THEN i.tax ELSE 0 END) / 100.0) AS iva, sum((i.qty * i."unitPrice" + i."laborHours" * i."laborRate") * (1 - i.discount / 100.0) * i.ieps / 100.0) AS ieps, sum((i.qty * i."unitPrice" + i."laborHours" * i."laborRate") * (1 - i.discount / 100.0) * (CASE WHEN k."conIva" THEN i.retention ELSE 0 END) / 100.0) AS ret FROM cotizacion_items i JOIN cotizaciones k ON k.id = i."cotizacionId" GROUP BY i."cotizacionId") t ON t.cid = c.id WHERE c."deletedAt" IS NULL AND (abs(c.subtotal - coalesce(t.sub, 0) * (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 1 + coalesce(c."marginPercent", 0) / 100.0 ELSE 1 END)) > (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 0.05 ELSE 0.01 END) OR abs(c."discountTotal" - coalesce(t.dto, 0) * (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 1 + coalesce(c."marginPercent", 0) / 100.0 ELSE 1 END)) > (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 0.05 ELSE 0.01 END) OR abs(c."taxTotal" - coalesce(t.iva, 0) * (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 1 + coalesce(c."marginPercent", 0) / 100.0 ELSE 1 END)) > (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 0.05 ELSE 0.01 END) OR abs(c."iepsTotal" - coalesce(t.ieps, 0) * (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 1 + coalesce(c."marginPercent", 0) / 100.0 ELSE 1 END)) > (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 0.05 ELSE 0.01 END) OR abs(c."retentionTotal" - coalesce(t.ret, 0) * (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 1 + coalesce(c."marginPercent", 0) / 100.0 ELSE 1 END)) > (CASE WHEN c."marginMode" = 'ANTES_IVA' THEN 0.05 ELSE 0.01 END) OR abs(c.total - round((coalesce(t.sub, 0) - coalesce(t.dto, 0) + coalesce(t.iva, 0) + coalesce(t.ieps, 0) - coalesce(t.ret, 0)) * (1 + coalesce(c."marginPercent", 0) / 100.0), 2)) > 0.01)`,
  },
  {
    id: 'R22', area: 'ventas', tipo: "Cotizacion", importante: true, arregloSeguro: false,
    debe: "Nadie modifica una cotización después de que el cliente la aprobó.",
    sql: `SELECT c.id, c."companyId" FROM cotizaciones c WHERE c."deletedAt" IS NULL AND c.status = 'APPROVED' AND greatest(c."aceptadaAt", c."signedAt") IS NOT NULL AND (c."updatedAt" > greatest(c."aceptadaAt", c."signedAt") + interval '1 minute' OR EXISTS (SELECT 1 FROM cotizacion_items i WHERE i."cotizacionId" = c.id AND i."createdAt" > greatest(c."aceptadaAt", c."signedAt") + interval '1 minute') OR EXISTS (SELECT 1 FROM cotizacion_versions v WHERE v."cotizacionId" = c.id AND v."createdAt" > greatest(c."aceptadaAt", c."signedAt") + interval '1 minute'))`,
  },
  {
    id: 'R23', area: 'ventas', tipo: "Cotizacion", importante: true, arregloSeguro: false,
    debe: "Toda cotización ganada tiene un solo proyecto vigente.",
    sql: `SELECT p."cotizacionId" AS id FROM operational_projects p JOIN cotizaciones c ON c.id = p."cotizacionId" WHERE c."deletedAt" IS NULL AND c.status = 'APPROVED' AND p."deletedAt" IS NULL AND p.status <> 'CANCELLED' GROUP BY p."cotizacionId" HAVING count(*) > 1`,
  },
  {
    id: 'R25', area: 'dinero', tipo: "EmployeePayment", importante: true, arregloSeguro: false,
    debe: "A ninguna persona se le paga dos veces el mismo periodo de nómina.",
    sql: `SELECT DISTINCT x.id AS id, x."companyId" FROM employee_payments x WHERE x."deletedAt" IS NULL AND x.status <> 'Anulado' AND EXISTS (SELECT 1 FROM employee_payments y WHERE y.id <> x.id AND y."companyId" = x."companyId" AND y."userId" = x."userId" AND y."deletedAt" IS NULL AND y.status <> 'Anulado' AND y."periodFrom" <= x."periodTo" AND y."periodTo" >= x."periodFrom" AND (x.status = 'Pagado' OR y.status = 'Pagado') AND NOT (y."periodFrom" = x."periodFrom" AND y."periodTo" = x."periodTo" AND ((x.id > y.id AND y.status = 'Pagado' AND EXISTS (SELECT 1 FROM nomina_pago_registros r WHERE r."employeePaymentId" = x.id) AND NOT EXISTS (SELECT 1 FROM nomina_pago_registros r WHERE r."employeePaymentId" = y.id)) OR (y.id > x.id AND x.status = 'Pagado' AND EXISTS (SELECT 1 FROM nomina_pago_registros r WHERE r."employeePaymentId" = y.id) AND NOT EXISTS (SELECT 1 FROM nomina_pago_registros r WHERE r."employeePaymentId" = x.id)))))`,
  },
  {
    id: 'R26a', area: 'dinero', tipo: "EmployeePayment", importante: true, arregloSeguro: false,
    debe: "Todo pago de nómina marcado Pagado tiene su póliza contabilizada.",
    sql: `SELECT p.id, p."companyId" FROM employee_payments p LEFT JOIN journal_entries j ON j.id = p."journalEntryId" WHERE p."deletedAt" IS NULL AND p.status = 'Pagado' AND (p."journalEntryId" IS NULL OR j.status <> 'POSTED')`,
  },
  {
    id: 'R26b', area: 'dinero', tipo: "Viatico", importante: true, arregloSeguro: false,
    debe: "Todo viático marcado Pagado tiene su póliza contabilizada.",
    sql: `SELECT v.id, v."companyId" FROM viaticos v LEFT JOIN journal_entries j ON j.id = v."journalEntryId" WHERE v."deletedAt" IS NULL AND lower(v.estatus) IN ('pagado','paid') AND (v."journalEntryId" IS NULL OR j.status <> 'POSTED')`,
  },
  {
    id: 'R26c', area: 'dinero', tipo: "Expense", importante: true, arregloSeguro: false,
    debe: "Todo gasto administrativo marcado Pagado tiene su póliza contabilizada.",
    sql: `SELECT e.id, e."companyId" FROM "Expense" e LEFT JOIN journal_entries j ON j.id = e."journalEntryId" WHERE e."deletedAt" IS NULL AND e."isAdministrative" = true AND lower(e."estatusPago") IN ('pagado','paid') AND (e."journalEntryId" IS NULL OR j.status <> 'POSTED')`,
  },
  {
    id: 'R27a', area: 'dinero', tipo: null, importante: true, arregloSeguro: false,
    debe: "Toda póliza cuadra: Debe es igual a Haber y sus totales son la suma de sus renglones.",
    sql: `SELECT j.id, j."companyId" FROM journal_entries j LEFT JOIN (SELECT "journalEntryId", sum(debit) AS d, sum(credit) AS c FROM journal_entry_lines GROUP BY "journalEntryId") l ON l."journalEntryId" = j.id WHERE abs(coalesce(l.d, 0) - coalesce(l.c, 0)) > 0.01 OR abs(j."totalDebit" - coalesce(l.d, 0)) > 0.01 OR abs(j."totalCredit" - coalesce(l.c, 0)) > 0.01`,
  },
  {
    id: 'R27b', area: 'dinero', tipo: null, importante: true, arregloSeguro: false,
    debe: "Ninguna póliza se contabiliza en un periodo después de que ese periodo se cerró.",
    sql: `SELECT DISTINCT j.id AS id, j."companyId" FROM journal_entries j JOIN fiscal_periods p ON p."companyId" = j."companyId" AND j.date >= p."startDate" AND j.date <= p."endDate" WHERE p."isClosed" = true AND p."closedAt" IS NOT NULL AND j.status IN ('POSTED','REVERSED') AND j."postedAt" IS NOT NULL AND j."postedAt" > p."closedAt"`,
  },
  {
    id: 'R27c', area: 'dinero', tipo: null, importante: true, arregloSeguro: false,
    debe: "El saldo de cada cuenta contable es igual a la suma de sus renglones contabilizados.",
    sql: `SELECT a.id, a."companyId" FROM accounts a WHERE a.balance <> coalesce((SELECT sum(l.debit - l.credit) FROM journal_entry_lines l JOIN journal_entries j ON j.id = l."journalEntryId" WHERE l."debitAccountId" = a.id AND j.status IN ('POSTED','REVERSED')), 0)`,
  },
  {
    id: 'R28a', area: 'dinero', tipo: null, importante: true, arregloSeguro: false,
    debe: "Ninguna factura tiene pagado más que su total.",
    sql: `SELECT i.id, i."companyId" FROM invoices i WHERE i."deletedAt" IS NULL AND i."paidAmount" > i."totalAmount" + 0.01`,
  },
  {
    id: 'R28b', area: 'dinero', tipo: null, importante: true, arregloSeguro: false,
    debe: "Lo pagado de una factura es la suma de sus pagos registrados.",
    sql: `SELECT i.id, i."companyId" FROM invoices i WHERE i."deletedAt" IS NULL AND i."origenSat" = false AND NOT EXISTS (SELECT 1 FROM movimiento_vinculos v WHERE v."invoiceId" = i.id AND v.origen IN ('VIATICO','GASTO','NOMINA')) AND abs(i."paidAmount" - coalesce((SELECT sum(p.amount) FROM payments p WHERE p."invoiceId" = i.id), 0)) > 0.01`,
  },
  {
    id: 'R30', area: 'dinero', tipo: "Viatico", importante: false, arregloSeguro: false,
    debe: "El reparto de un viático entre actividades suma lo autorizado.",
    sql: `SELECT v.id, v."companyId" FROM viaticos v JOIN (SELECT "viaticoId", sum(monto) AS total FROM viatico_repartos GROUP BY "viaticoId") r ON r."viaticoId" = v.id WHERE v."deletedAt" IS NULL AND v.estatus <> 'Rechazado' AND abs(r.total - coalesce(v."montoAprobado", v."montoSolicitado")) > 0.01`,
  },
  {
    id: 'R31a', area: 'dinero', tipo: null, importante: true, arregloSeguro: false,
    debe: "Un mismo ticket no se sube dos veces en el mismo viático.",
    sql: `SELECT t.id, t."companyId" FROM viatico_tickets t WHERE t.estado NOT IN ('RECHAZADO','RESPALDO','RETIRADO') AND EXISTS (SELECT 1 FROM viatico_tickets o WHERE o."viaticoId" = t."viaticoId" AND o.id < t.id AND o.estado NOT IN ('RECHAZADO','RESPALDO','RETIRADO') AND o.monto = t.monto AND ((btrim(coalesce(t."folioTicket", '')) <> '' AND lower(btrim(o."folioTicket")) = lower(btrim(t."folioTicket"))) OR (o."fechaHora" = t."fechaHora" AND o."rfcEmisor" IS NOT DISTINCT FROM t."rfcEmisor")))`,
  },
  {
    id: 'R31b', area: 'dinero', tipo: "Viatico", importante: false, arregloSeguro: false,
    debe: "Lo comprobado de un viático es la suma de sus tickets aprobados.",
    sql: `SELECT v.id, v."companyId" FROM viaticos v JOIN (SELECT "viaticoId", sum(monto) AS total FROM viatico_tickets WHERE estado IN ('APROBADO','FACTURADO','NO_FACTURABLE') GROUP BY "viaticoId") s ON s."viaticoId" = v.id WHERE v."deletedAt" IS NULL AND abs(coalesce(v."montoComprobado", 0) - s.total) > 0.01`,
  },
  {
    id: 'R32', area: 'vehiculos', tipo: "VehicleAsset", importante: true, arregloSeguro: false,
    debe: "Cada vehículo tiene un solo uso abierto a la vez y una sola persona a cargo.",
    sql: `SELECT "vehicleId" AS id FROM "VehicleControl" WHERE "vehicleId" IS NOT NULL AND "estatusAprobacion" = 'Aprobado' AND "entregaEstatus" = 'En uso' GROUP BY "vehicleId" HAVING count(*) > 1 UNION SELECT a.id FROM "VehicleAsset" a WHERE a.estatus = 'Asignado' AND a."assignedToId" IS NOT NULL AND EXISTS (SELECT 1 FROM "VehicleControl" c WHERE c."vehicleId" = a.id AND c."estatusAprobacion" = 'Aprobado' AND c."entregaEstatus" = 'En uso' AND a."assignedToId" <> c."solicitanteId" AND a."assignedToId" <> coalesce(c."encargadoId", c."solicitanteId"))`,
  },
  {
    id: 'R33', area: 'vehiculos', tipo: null, importante: false, arregloSeguro: false,
    debe: "En todo uso de vehículo aprobado, la fecha de fin no es anterior a la de inicio.",
    sql: `SELECT id, "companyId" FROM "VehicleControl" WHERE "estatusAprobacion" = 'Aprobado' AND "fechaInicioAprobada" IS NOT NULL AND "fechaFinAprobada" IS NOT NULL AND "fechaFinAprobada" < "fechaInicioAprobada"`,
  },
  {
    id: 'R35', area: 'ventas', tipo: null, importante: false, arregloSeguro: true,
    debe: "Todo cliente comercial activo tiene su cliente de operación.",
    sql: `SELECT id, "companyId" FROM sales_clients WHERE "serviceClientId" IS NULL AND lower(trim(coalesce(status, ''))) NOT IN ('inactivo', 'inactiva', 'inactive')`,
  },
  {
    id: 'R37', area: 'personal', tipo: "User", importante: true, arregloSeguro: false,
    debe: "La clave de rol de cada persona es la misma que la clave de organización de su rol.",
    sql: `SELECT u.id FROM "User" u JOIN "Role" r ON r.id = u."roleId" WHERE u."roleKey" IS NOT NULL AND r."orgRoleKey" IS NOT NULL AND u."roleKey" <> r."orgRoleKey" AND NOT (u."roleKey" = 'enc_soporte' AND r."orgRoleKey" = 'ing_soporte')`,
  },
  {
    id: 'R39', area: 'personal', tipo: "User", importante: true, arregloSeguro: false,
    debe: "Nadie dado de baja tiene una sesión abierta que siga vigente.",
    sql: `SELECT DISTINCT s."userId" AS id FROM user_sessions s JOIN "User" u ON u.id = s."userId" WHERE u."isActive" = false AND s."revokedAt" IS NULL AND s."expiresAt" > (now() AT TIME ZONE 'UTC')`,
  },
];
