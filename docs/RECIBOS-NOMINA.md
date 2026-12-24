# Recibos de nómina firmados (20-12-2026)

Pedido de Adam (20-12-2026, hilo «Recibos de nómina con firma y correo»): el comprobante de pago se puede **adjuntar**
(PDF o imagen, no solo foto), en nómina y en los módulos que pagan por transferencia (gastos sí, viáticos no); al pagar
llega al correo del empleado un **recibo de nómina profesional de NEXARA**, firmado por el dueño (Christian) y que el
empleado **firma de conformidad**; al firmar le llega otra vez; **solo el CEO Christian** emite; todo queda en la base
(recibos, firmas, cuándo se mandó y cuándo llegó cada correo) y el correo se ve **embebido** en la app; en el chat se
pueden **arrobar** recibos.

## Flujo

1. Christian registra el pago de la semana (Pago semanal) con su comprobante (archivo o foto).
2. Cuando la semana de esa persona queda **pagada completa** (saldo 0), el API emite el recibo solo
   (`NominaRecibo`, estado `PENDIENTE_FIRMA`): folio `RN-AAAA-NNNNN`, PDF con la firma de Christian, desglose y pagos.
   Si la semana se pagó antes de esto, Christian lo emite a mano («Emitir recibo»).
3. Se manda el correo 1 (Brevo, PDF adjunto, botón «Firmar mi recibo») y un aviso en la app.
4. El empleado abre «Mis recibos de nómina», revisa y firma (trazo en pantalla, PNG) → estado `FIRMADO`; el PDF se
   vuelve a generar con las dos firmas y la constancia (fecha y hora, IP, equipo, huella SHA-256 del recibo emitido).
5. Se manda el correo 2 con el recibo firmado. A Christian le llega el aviso en la app.
6. Cada correo queda en `NominaReciboCorreo`: HTML tal cual se mandó, `messageId` de Brevo, enviado, entregado,
   abierto, rebotado o error. El estado se consulta a Brevo al abrir el recibo (y cada hora los que no han llegado).
7. Si el pago se anula, el recibo pasa a `ANULADO` (no se borra). Christian puede anular con motivo y volver a emitir.

## Pagar de cuándo a cuándo (24-12-2026)

Adam: se paga una semana, 15 días, 30 o el rango que se elija; solo paga dirección (Christian, Getsemaní y Adam) y la firma
de Christian ya va cargada, pague quien pague. Eso cambia la regla del 20-12: **emite quien paga** (`puedePagarNomina`); el
PDF lleva siempre el nombre y la firma de Christian y `emitidoPorId` guarda quién registró el pago.

- El rango (hasta 92 días) se parte de lunes a domingo y usa las cuentas del Control semanal. Una semana cerrada que entra
  completa se paga con su foto. Descuentos sin fecha y ajustes van en el periodo que trae el domingo de su semana.
- Lo que falta por pasar se paga completo y se avisa: si algo cambia en esos días, se corrige con un ajuste.
- Las faltas injustificadas y los permisos sin goce se sugieren; dirección marca cuáles descuenta. Lo justificado se paga.
- Un permiso por horas con goce cuenta como trabajado. La extra aprobada se paga aparte y ya no cuenta también como sueldo.
- Transferencia y depósito piden comprobante; en efectivo solo se marca.
- Un día pagado (por semana, lista o periodo) no se vuelve a pagar: lo revisan las tres formas con el mismo candado.
- `NominaPagoPeriodo.detalle` congela renglones, asistencia y viáticos; `viaticos/pagado-por-nomina.ts` lee de ahí los
  tickets ya devueltos (concepto «Reembolso · …», `id` = ticket).

API (solo dirección), en `/api/employee-payments/periodos`:

- `GET ?desde&hasta` → `{ titulo, hoy, filas: [{ userId, nombre, puesto, avatarUrl, total, sinSueldo, asistencia, sugeridos, pagado, pago }], totales }`
- `GET persona?userId&desde&hasta` → `{ renglones, total, asistencia, sugeridos, dias, avisos, pagado, historial }`
- `POST` multipart: `userId, desde, hasta, forma: transferencia|deposito|efectivo, fecha?, total, descontar` (fechas con coma)
  `, ajusteMonto?, ajusteMotivo?, comprobante?` → `{ id, pagoId, reciboId, aviso }`. 409 si el total cambió o algún día ya se pagó.
- `POST :id/recibo`, `POST :id/anular { motivo }`, `GET :id/comprobante`

El recibo trae además `periodo` (título listo para mostrar) y `asistencia`; `semana` y `fin` son el primer y el último día.

## Correo: modo prueba por omisión

`NOMINA_RECIBOS_CORREO=prueba` (omisión): todos los correos van a `NOMINA_RECIBOS_CORREO_PRUEBA` (buzón de Adam) con
el asunto `[PRUEBA · para <nombre>]`. Solo con `NOMINA_RECIBOS_CORREO=real` van al correo del empleado. Ponerlo en
`real` es decisión de Adam. `NOMINA_RECIBOS_CORREO=apagado` no manda nada (se guarda igual, estado `NO_ENVIADO`).
Brevo: `BREVO_API_KEY` y remitente `NOMINA_RECIBOS_REMITENTE` (omisión `BREVO_SENDER_EMAIL`).

## API (contrato para web y apps)

Recibo (`ReciboNominaDto`):

```
{ id, folio, estado: 'PENDIENTE_FIRMA'|'FIRMADO'|'ANULADO',
  userId, nombre, puesto, semana: 'AAAA-MM-DD' (lunes), fin: 'AAAA-MM-DD',
  total: number, totalLetra: string, moneda: 'MXN', empresa: string, conformidad: string, // texto exacto del PDF para la hoja de firma
  pagos: [{ fecha, monto, forma: 'transferencia'|'efectivo'|'otro'|'lista', conComprobante, registroId|null }],
  emitidoAt, emitidoPor: string, firmadoAt|null, firmaEmpleadoUrl|null (ruta del API, con sesión),
  anuladoAt|null, motivoAnulacion|null, huella: string (sha256 corto),
  correos: [{ id, tipo: 'EMITIDO'|'FIRMADO', para, asunto, modo: 'real'|'prueba'|'apagado',
              estado: 'ENVIADO'|'ENTREGADO'|'ABIERTO'|'REBOTADO'|'ERROR'|'NO_ENVIADO',
              enviadoAt|null, entregadoAt|null, abiertoAt|null, error|null }],
  puedeFirmar: boolean, puedeAnular: boolean, puedeReenviar: boolean }
```

Empleado (todo el personal, solo lo suyo; dirección y contabilidad con montos también lo abren):

- `GET  /api/me/recibos-nomina` → `{ items: ReciboNominaDto[] (sin correos), pendientes: number }`
- `GET  /api/me/recibos-nomina/:id` → `ReciboNominaDto` (refresca estados con Brevo)
- `GET  /api/me/recibos-nomina/:id/pdf` → PDF (inline)
- `GET  /api/me/recibos-nomina/:id/correos/:correoId/html` → `text/html` del correo tal como salió (para iframe/WebView)
- `GET  /api/me/recibos-nomina/:id/firma` → PNG de la firma del empleado
- `POST /api/me/recibos-nomina/:id/firmar` multipart `firma` (PNG, ≤ 1 MB) + `acepto=true` → `ReciboNominaDto`.
  409 si ya está firmado o anulado; 403 si no es suyo.

Dirección (emite, anula y reenvía; contabilidad con montos solo ve):

- `GET  /api/employee-payments/control-semanal/recibos?semana=AAAA-MM-DD` → `{ items: ReciboNominaDto[], puedeEmitir }`
- `POST /api/employee-payments/control-semanal/recibos/emitir` `{ semana, userId }` → `ReciboNominaDto`
  (409 si ya hay uno vigente o si aún hay saldo por pagar).
- `POST /api/employee-payments/control-semanal/recibos/:id/reenviar` → `ReciboNominaDto`
- `POST /api/employee-payments/control-semanal/recibos/:id/anular` `{ motivo }` → `ReciboNominaDto`
- `POST registrar-pago` devuelve además `reciboId` cuando el pago terminó la semana.

Chat: liga `recibo` → ruta `/erp/recibos-nomina/:id`, kind `PAYROLL_RECEIPT`, folio suelto `RN-2026-00012`.
La tarjeta solo la ve completa el dueño del recibo, Christian y contabilidad con montos; los demás ven «Sin acceso».

Web: `/erp/recibos-nomina` (mis recibos; dirección ve además los de la semana) y `/erp/recibos-nomina/[id]` (detalle,
PDF, firmar, correos embebidos). Apps: «Mis recibos de nómina» en Perfil, con la misma pantalla de detalle y firma.

## Comprobante adjunto

El API ya aceptaba PDF/JPG/PNG/WebP en `registrar-pago` (campo `comprobante`) y en Pagos a empleados (`files`). Gastos
no guardaba comprobante del pago: ahora `PATCH /api/expenses/:id/pagado` acepta multipart con `comprobante` (PDF o
imagen, ≤ 10 MB) y lo guarda en `Expense.comprobantePagoUrl` (`/uploads/expenses/…`); sin archivo sigue igual. Lo que faltaba era la pantalla: en web y apps se ofrece «Adjuntar archivo (PDF o imagen)» además de la
cámara en Pago semanal, Pagos a empleados y Gastos. Viáticos no cambia.
