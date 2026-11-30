# Auditoría: COTIZACIONES, CLIENTES y PROYECTOS (cadena cotización → proyecto → actividades)

Fecha: 29-11-2026 · Agente: claude-code (solo lectura) · Repo: `C:\dev\apps\NEXARA-app`, `main`, HEAD al auditar `20e20c102` (incluye `751302280`).
Producción consultada en solo lectura con `nxsql.sh` (ver «Consultas»). No se escribió nada fuera de este archivo.

---

## 1. Veredicto en tres frases por módulo

**Cotizaciones.** El editor, el PDF, el folio, la vigencia por día completo, «Ya la envié», «Ganada/Perdida» y los avisos diarios sí funcionan y se usan (96 cotizaciones, 41 salidas, 12 ganadas). Lo grave es lo que no cierra: el correo del sistema nunca ha salido (0 de 41), el enlace de firma no se puede dar por WhatsApp (32 de 41 salieron así) y ninguna cotización ha sido firmada en línea. Lo más barato de arreglar: ver el error real del correo, bloquear «A QUIEN CORRESPONDA» y vigencia vencida al enviar, y mandar el aviso de «por vencer» que la pantalla promete y la API no manda.

**Clientes.** El padrón es utilizable (42 clientes, alta rápida con detección de parecidos usada 142 veces en 30 días), pero está vacío de lo que hace falta para vender y facturar: solo 13 de 42 tienen RFC y 3 tienen correo, hay un solo contacto por cliente, las sucursales no se pueden dar de alta desde `/erp` y la ficha no muestra cotizaciones, facturas ni saldo (el «Cliente 360» está construido y no está montado en ninguna pantalla). Lo más barato: mensaje del servidor al borrar un cliente con historial y una cola «completar datos» para los 29 sin RFC.

**Proyectos.** Los 12 proyectos que salieron de cotización nacen bien (12 de 12 ganadas tienen su proyecto), pero ahí se corta la cadena: nacen sin etapas, con inicio = fin = hoy (aparecen «Retrasado» al día siguiente), con el vendedor como responsable y sin aviso directo a quien programa; «Programar actividades» no propone nada sin etapas, y 10 de 12 siguen con 0 actividades. Además, por API cualquier persona del equipo (incluido campo) puede leer presupuesto, total de cotización y facturación de cualquier proyecto. Lo más barato: recortar esos montos y quitar las fechas falsas.

---

## 2. Alcance

**Revisado (código):**
- API: `apps/api/src/cotizaciones/*` (controlador, servicio, estados, seguimiento, público, plantillas, costo de hoy), `apps/api/src/projects/*` (ganar, profesional, programación, completitud, salud, incompletos, operativos), `apps/api/src/ventas/ventas-clientes.controller.ts` + `ventas.service.ts` (clientes), `common/rbac/url-matrix.ts` y `rbac.guard.ts`, `common/visibilidad/*`, `common/security/strip-secrets.interceptor.ts`, `workflow/approval-thresholds.service.ts`, `prisma/schema.prisma` (Cotizacion, CotizacionItem, OperationalProject, SalesClient, ServiceClient, ServiceClientBranch).
- Web: `app/(panels)/erp/cotizaciones/*` (lista, detalle, editor: Seguimiento, YaLaEnvie, DialogoEnvio, ComoTermino), `erp/proyectos/*` (lista, ficha, programar, cronograma, costos), `erp/clientes/*` (lista, ficha), `app/(sitio)/cotizaciones/firmar/[token]`, `lib/cotizaciones-api.ts`, `lib/cotizacion-documento.ts`, `lib/rbac/page-matrix.ts`.
- Android: `CotizacionesApi.kt`, `ui/console/cotizaciones/*`, `CoreExtrasApi.kt` y `ui/console/more/Proyecto*`, `ClientsApi.kt`.
- iOS: `Data/CotizacionesRepository.swift`, `UI/Core/Cotizaciones/*`, `Data/CoreExtrasRepository.swift`, `UI/Core/Extras/Proyecto*`, `Data/ClientesRepository.swift`.

**No revisado** (por tiempo o porque es de otro grupo): PDF renderizado y `cotizacion-formato-nexara.ts` (1,839 líneas), motor de «Cotizar con IA» por dentro, diseñador CCTV, facturación, costos (solo vi que la pestaña existe), Actividades (solo cifras de liga), emulador Android/iOS, specs (no se corrieron).

---

## 3. Uso real en producción

Consultas con `bash …/nxsql.sh "…"`. Cifras al 29-11-2026.

| Qué | Cifra | Consulta resumida |
|---|---|---|
| Cotizaciones | 96 (48 borrador, 16 rechazadas, 12 aprobadas, 10 vencidas, 10 enviadas); 373 partidas | `select status,count(*) from cotizaciones group by 1` |
| Quién las hace | 1 persona (administrativo, id 38) hizo 72 de 96 (75 %) y 10 de 12 ganadas; dirección 10; otros dos 8 y 6 | `… join "User" … group by roleKey` |
| Salidas | 41 con `sentAt`: 32 WhatsApp, 8 correo externo, 1 otro, **0 `CORREO_CORE`**, 0 con `sentToEmail` | `select "enviadaPor",count(*) …` |
| Envíos por correo del sistema | 6 intentos, 6 `POST_FAIL` («No se pudo enviar el correo», 03-11 y 20-11), 0 aciertos desde 26-09 | `audit_logs where changes like '%/send%'` |
| Firmas en línea | 0 firmadas, 41 con enlace generado, 0 aperturas registradas | `count(*) filter (where "signedAt" is not null)` |
| Ganadas | 12 de 12 con proyecto; 8 de las 12 se registraron como aceptadas el mismo día (20-11), señal de captura en lote y no al momento | cruce `cotizaciones`–`operational_projects` |
| Borradores viejos | 41 de 48 con más de 14 días; 36 con más de 30; suma cruda ≈ 9.5 M (mezcla MXN/USD) | `where status='DRAFT' and "createdAt" < now()-interval …` |
| Vencidas | 10; 7 se marcaron «enviada» **después** de su fecha de vigencia; la de mayor monto (id 79, ≈ 966 mil) venció tras 2 avisos al autor | `sentAt::date > validUntil::date` |
| Perdidas | 16; **7 nunca se enviaron** (son «Descartar»), 9 reales | `status='REJECTED' and "sentAt" is null` |
| Cliente «A QUIEN CORRESPONDA» | 25 de 96 cotizaciones; 3 creadas **después** de la regla del 17-11, 2 de ellas ya enviadas (ids 84, 93) | `upper("clientName") like 'A QUIEN%'` |
| Correo del cliente en la cotización | 86 de 96 vacío; «atención» vacía en 69 | `count(*) filter (where "clientEmail" is null or ="")` |
| Partidas | 2 de 373 vienen de CT (`productCtId`), 0 del catálogo, 14 de paquetes, 336 con margen por partida (costo tecleado), 30 sin costo; 0 con IEPS/retención/descuento | `select count(*) filter … from cotizacion_items` |
| Moneda | 5 cotizaciones en USD (sin tipo de cambio en el esquema) | `currency<>'MXN'` |
| Plantillas guardadas | 9, **las 9 archivadas** (29–30 sept); 0 usos en 60 días | `cotizacion_plantillas` + `audit_logs …/plantillas-guardadas` |
| «Cotizar con IA» / «Redactar» / paquetes | 1 / 0 / 0 usos en 60 días | `audit_logs where path ~ '/api/cotizaciones/(interpretar|redactar|…/paquetes)'` |
| Autorización por monto | no existe `approvals.thresholds` en `system_settings`; 0 `workflow_instances` de COTIZACION | `system_settings`, `workflow_instances` |
| Visibilidad compartimentada | sin fila `visibilidad.compartimentada` ⇒ apagada: todos los que cotizan ven todas las cotizaciones | `system_settings where key ilike 'visib%'` (0 filas) |
| Avisos (cron) | funcionan: «¿Ya hubo respuesta de…?» 32 filas (casi todas a una sola persona), «¿Ya mandaste tu(s) cotización(es)?» 8; «Cotización vencida» 55; leídas ≈ 30–50 % | `notifications where type like 'QUOTE_%'` |
| Clientes padrón | 42 `sales_clients` (42 ligados a `service_clients`); 13 con RFC, 14 con CP, 13 con régimen, 3 con correo, 12 con teléfono, 10 con giro; `clients` (modelo viejo) 0 filas; 3 `service_clients` huérfanos | `select count(*) filter …` |
| Tipos/«sectores» | 45 filas: 39 COMERCIAL, 5 CORPORATIVO, 1 PROYECTO (son tipos de uso, no giro de negocio) | `sales_client_sectors` |
| Sucursales | 14 en 12 clientes, 14 con coordenadas, 0 con `placeId`; solo se crean desde el portal de tickets | `service_client_branches` |
| Documentos de cliente | 0 | `sales_client_documents` |
| Clientes sin cotización, proyecto ni actividad | 12 de 42 | `not exists (…)` |
| Proyectos | 15: 14 PLANNED, 1 ACTIVE (el viejo); 12 con cotización; 14 de 15 tipo `OTRO`; 11 de 12 con inicio = fin; 10 de 12 con 0 actividades | `operational_projects` |
| Responsable de los 12 | 10 son el mismo vendedor (id 38), 1 id 5, 1 id 8; en los 12 el responsable es el vendedor | `responsableId = vendorId` |
| Etapas, documentos, requerimientos, ingenieros | 0, 0, 0, 0; alcance: 24 renglones, **todos ENTREGABLE**; equipo 17 (14 RESPONSABLE) | `project_milestones`, … |
| Salidas de almacén ligadas a proyecto | 0 (tabla vacía) | `stock_movements` |
| Actividades con proyecto / con cotización | 32 de 804 / 9 de 804; comerciales (94): 2 con proyecto, **5 con cotización** | `"Activity"` por `coreKind` |
| Leads / oportunidades | 54 leads (46 «NEW» de una campaña del 1–2 oct, nunca trabajados; 2 nuevos del sitio el 24 y 28-11); 1 oportunidad; 0 cotizaciones con oportunidad. No hay pantalla en `/erp` | `sales_leads`, `sales_opportunities` |
| CT | `productos_ct` 15,233; corre cada 15 min (2,598 OK, 51 con error, el último 25-11) | `supplier_catalog_sync_runs` |
| Edición de proyectos | 0 `PATCH/PUT` a `/api/proyectos` en 60 días, solo 2 altas y 1 cambio de estado fallido | `audit_logs` por ruta |
| Ruido de auditoría | 4,579 filas de «vista previa» (2.7 MB) en `audit_logs` | `…like '%vista-previa%'` |

---

## 4. Por perfil: qué puede hacer hoy y qué le falta

Nota: «web / Android / iOS». Solo leí código; no probé con sesión de cada persona.

### Christian y Getzemani (dirección, super admin)
- **Web:** ven todo, aprueban («Ganada»), reciben los avisos QUOTE_* y ven la cadena en «Hoy». Desactivar o borrar clientes lo decide el correo de Christian y la cuenta técnica (`isClientOwnerAuthority`, `client-permissions.ts:79-86`); Getzemani no entra por esa regla.
- **Android/iOS:** lista, detalle, PDF (cliente e interno), «Ya la envié» y «Aprobar». **No pueden** marcar «Perdida», ni «Ganada con proyecto», ni enviar. Si aprueban desde el teléfono la cotización queda «Ganada sin proyecto» (brecha 4).
- **Les falta:** una cola «lo que espera mi autorización» (la autorización por monto está sin configurar), embudo/tasa de cierre/motivos de pérdida, y que el aviso de una vencida grande les llegue **antes** de vencer.

### Luis (dir_operaciones, programa las actividades de todos)
- **Web:** cotiza, ve y edita proyectos, «Programar actividades» (`ACTIVITIES_MANAGE`). **Pero** no recibe aviso cuando una cotización se gana ni cuando nace el proyecto (los avisos de proyecto nuevo van al creador/responsable, que es el vendedor; a él le llegan solo tras 2 días hábiles de escalamiento: `proyectos-incompletos.service.ts:72-78,197-205`). Entra al proyecto y encuentra «Primero agrega las etapas en la pestaña Cronograma» (`ProgramarActividades.tsx:252`).
- **Android/iOS:** ve proyectos y puede cambiar el estado; **no puede** programar actividades, crear etapas, agregar equipo ni ligar actividades.
- **Le falta:** vista «proyectos ganados sin actividades», etapas sugeridas por tipo de proyecto y alcance, programar desde el teléfono.

### Liz (coord_admin, administra y pasa a Christian)
- **Web:** cotiza, ve proyectos y clientes. Tiene «Enviar a un compañero» y «Pedir revisión» (`asignar` 1 uso, `pedir-revision` 0 usos en 60 días). **Le falta:** cola «pendientes de pasar a Christian», y completar datos de clientes (RFC/CP/régimen/correo) como tarea.
- **Móvil:** igual que dirección salvo «Aprobar» (solo dirección).

### Tere (rh)
- **Web:** no tiene cotizaciones, clientes ni proyectos en el menú (`page-matrix.ts` bloque RH): correcto para su trabajo. No aplica.
- **API:** igual que todo el personal puede leer `GET /api/proyectos` (brecha 1).

### Iván (almacén)
- **Web:** los proyectos tienen «Requerimientos» (materiales) pero hay 0 y 0 salidas de almacén ligadas a proyecto. **Le falta:** de la cotización ganada → lista de materiales del proyecto → salida de almacén que cargue costo al proyecto.

### Personal de campo (ing_campo, ing_soporte, coordinadores)
- No tienen estos módulos en menú (correcto), usan Actividades. **Pero por API sí leen todos los proyectos con montos** (brecha 1). En el teléfono no hay «mi proyecto»: su actividad tiene cliente/proyecto solo cuando alguien la ligó (27 de 27 actividades de tipo «proyecto» sí; las «tarea» 0 de 651).

### Quien cotiza todos los días (administrativo, id 38; 75 % de las cotizaciones)
- **Web:** tiene lo esencial. **Le falta** (por frecuencia de uso): duplicar una cotización, correo del cliente ya capturado (86 de 96 vacíos), copiar/compartir el enlace de firma por WhatsApp, descartar borrador sin que cuente como «Perdida», filtros por persona/fecha/monto, importar partidas de Excel.
- **Móvil:** no puede crear ni editar cotizaciones, ni «Cotizar con IA» (dictado) desde campo.

---

## 5. Paridad (web ↔ Android ↔ iOS)

| Función | Web | Android | iOS |
|---|---|---|---|
| Lista y detalle de cotización | sí | sí (`cotizaciones/core`) | sí |
| PDF cliente / interno, compartir | sí | sí (PDF, compartir del sistema) | sí (`ShareLink`) |
| Crear/editar cotización, IA, plantillas | sí | **no** | **no** |
| Enviar por correo | sí (falla en prod) | no | no |
| «Ya la envié» | sí | sí | sí |
| Aprobar | sí | sí (solo dirección, **sin crear proyecto**) | sí (idem) |
| «Ganada» con proyecto / «Perdida» con motivo | sí | **no** | **no** |
| Enlace de firma | **no se puede obtener** (se borra de la respuesta) | no | no |
| Clientes: lista, ficha fiscal, alta, tipos, desactivar | sí | sí | sí |
| Clientes: sucursales, contactos, cotizaciones del cliente | no | no | no |
| Proyectos: lista y ficha | sí | sí (consulta) | sí (consulta) |
| Proyectos: cambiar estado | sí | sí | sí |
| Proyectos: etapas, alcance, equipo, documentos, programar actividades | sí | **no** | **no** |
| Sin señal | n/a | no comprobé caché de listas; aprobar «solo con señal» en iOS | idem |

---

## 6. Tabla de brechas (ordenada por impacto 1→5 y luego esfuerzo)

Impacto: 1 crítico (datos/dinero/expone) · 2 bloqueante · 3 silencioso · 4 fricción · 5 pulido. Esfuerzo S <2 h · M medio día · L 1–2 días · XL más. «Hipótesis» = leído en código, no probado por HTTP.

| # | Módulo | Perfil | Plataforma | Brecha | Evidencia | Imp. | Esf. | Decide | ¿Visual? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Proyectos | campo, soporte, diseño (todo el personal) | API (web y apps lo esconden) | Cualquier persona del equipo lee por API presupuesto, total de la cotización y facturación pagada de cualquier proyecto. El recorte de montos existe pero solo con `visibilidad.compartimentada`, que está apagada. **Hipótesis**: deducido de la matriz y las guardas. | `url-matrix.ts:363-364` (GET `/api/proyectos/**` en `CORE_OLA1_URL_RULES`, usado por ING_CAMPO `:998`, ING_SOPORTE `:1040`, ENC_SOPORTE `:1105`); `proyectos-profesional.service.ts:291-345` (`budgetAmount`, `cotizacion.total`, `paidAmount`); `visibilidad.ts:21` y `ocultar-montos.interceptor.ts:26`; consulta `system_settings` (sin fila) | 1 | S | agente (recorte) + Adam (prender el interruptor) | no |
| 2 | Cotizaciones | quien cotiza | API / web | El correo del sistema nunca ha salido: 6 fallos, 0 aciertos desde 26-09; `sendEmail` se traga la causa y devuelve «No se pudo enviar el correo». Sin eso no hay enlace de firma por correo, y 0 firmadas. | `cotizaciones.service.ts:2479-2480` (`catch {` sin log); `audit_logs` `POST_FAIL` `/cotizaciones/25/send`, `/66/send`; `enviadaPor='CORREO_CORE'` = 0; memoria `nexara-brevo-llave-app-401` (el SMTP va por otro camino, causa no comprobada) | 2 | S (ver causa) / M | agente | no |
| 3 | Cadena cotización→proyecto→actividades | Luis, Liz | web | El proyecto nace sin etapas y «Programar actividades» solo trabaja sobre etapas: no propone nada. 0 etapas, 10 de 12 proyectos con 0 actividades. No hay plantilla de etapas por tipo ni por alcance. | `proyecto-programacion.service.ts:195-211` (`p.milestones`); `ProgramarActividades.tsx:252`; `SeccionCronograma.tsx:127`; `project_milestones` = 0; `operational-projects.service.ts:582` (ACTIVO exige etapas+actividad: ver `proyecto-completitud.ts:150-210`) | 2 | M | Adam (qué etapas) + agente | **sí** (asistente «Armar plan») |
| 4 | Cadena | dirección, quien firma | Android, iOS, API | Hay tres entradas a «Aprobada» y solo `ganar` crea el proyecto: la app (`POST :id/aprobar`), la firma del cliente y `PUT status`. Quedan «Ganada sin proyecto» y sin `aceptadaVia`. | `CotizacionesRules.kt:491-494`; `CotizacionesApi.kt` (aprobar); `CotizacionesRepository.swift:536-540`; `cotizaciones.service.ts:1183-1222` (`signByToken` no crea proyecto), `:2103-2133` (`aprobar`), `:940-946`; `cotizacion-ganada.service.ts:58-62` | 2 | M | agente | leve (app) |
| 5 | Cotizaciones | quien cotiza | web | Enlace de firma inalcanzable: 32 de 41 salidas fueron por WhatsApp y nadie puede copiar el enlace (se borra de toda respuesta y ninguna pantalla lo muestra). | `strip-secrets.interceptor.ts:8-17` (`publicToken`); `cotizaciones.service.ts:1493` (se genera en «Ya la envié»); grep: ninguna pantalla lo usa; `enviadaPor` WHATSAPP = 32 | 2 | M | Adam (visual) | **sí** («Copiar enlace / compartir») |
| 6 | Proyectos | Luis | API / avisos | Al ganar, el proyecto queda con el vendedor como responsable (10 de 12 son el mismo) y los avisos van solo al creador/responsable; Luis recibe aviso hasta 2 días hábiles después. Un proyecto PLANNED sin plan nunca se señala (solo se avisa del plan si está ACTIVO, y para ser ACTIVO se exige plan). | `cotizacion-ganada.service.ts:53,108-109`; `ComoTermino.tsx` (responsable = elaboró); `proyectos-incompletos.service.ts:64-70,72-78,197-205`; `responsableId = vendorId` en 12 de 12 | 2 | S | Adam (¿Luis siempre?) | no |
| 7 | Proyectos | Luis, dirección | API | `ganar` crea proyectos con inicio = fin = hoy; al día siguiente aparecen «Retrasado» (11 de 12 con inicio = fin). Falsa alarma en la lista y en «en riesgo». | `cotizacion-ganada.service.ts:116-117`; `proyecto-salud.ts:263-277`; query `startDate = endDate` | 3 | S | agente | no |
| 8 | Cotizaciones | quien cotiza | API | Se puede marcar «enviada» una cotización cuya vigencia ya pasó: 7 de las 10 vencidas se enviaron después de su fecha límite y vencieron al día siguiente. | `cotizaciones.service.ts:1508-1527` (`validarParaEnviar` no mira `validUntil`); query `sentAt::date > validUntil::date` | 3 | S | agente | no |
| 9 | Cotizaciones | quien cotiza | API | «A QUIEN CORRESPONDA» sigue pasando en el servidor: 3 creadas tras la regla del 17-11, 2 enviadas. La alerta existe solo en la UI. | `lib/cliente-relleno.ts` (usado en `ClienteRapido`, `CotizarConIA`, no en el servidor); `validarParaEnviar` sin esa regla; ids 84, 93, 98 | 3 | S | agente | no |
| 10 | Cotizaciones | quien cotiza | API | `PUT /cotizaciones/:id` acepta `status`: BORRADOR→ENVIADA y ENVIADA→APROBADA por ahí se saltan cliente/partidas/folio-revisión/autorización por monto/participante. **Hipótesis**: confirmar con spec. | `update-cotizacion.dto.ts:147`; `cotizaciones.service.ts:940-946`; `estado-cotizacion.ts:84` | 3 | S | agente | no |
| 11 | Cotizaciones | Christian | API | La autorización por monto está construida y sin configurar: ninguna cotización ha pedido autorización (≈ 966 mil y ≈ 263 mil salieron sin ella). | `cotizaciones.service.ts:1520,2108`; `approval-thresholds.service.ts:45-66`; sin `approvals.thresholds`, 0 `workflow_instances` COTIZACION | 3 | S | **Adam** (monto y quién) | no |
| 12 | Cotizaciones | quien cotiza, dirección | API | La pantalla promete «Aviso de por vencer, a ti y a tu jefe» y no existe quien lo mande. Los avisos acaban al día 7 y solo van al autor; un borrador se pregunta una sola vez (41 siguen >14 días). La de ≈ 966 mil venció con 2 avisos al autor. | `YaLaEnvie.tsx:15-27`; `lib/cotizaciones-api.ts:444,465` (`DIAS_AVISO_POR_VENCER` solo en web); `seguimiento-cotizacion.ts:16,18`; `seguimiento-cotizacion.service.ts:38-82,86-125` | 3 | S–M | agente | no |
| 13 | Cotizaciones | todos los que cotizan | API | `ganar` no pasa por `CotizacionVisibleInterceptor` (con la visibilidad prendida se podría ganar una que no se ve) y el recorte de montos no cubre cotizaciones; hoy, apagada, todos ven todas y el PDF interno con costos. | `cotizacion-ganada.controller.ts:19-21`; `cotizaciones.controller.ts:44-46,317-329` (sin `OcultarMontosInterceptor`/`SoloConPreciosGuard`) | 3 | S | agente + Adam (¿quién ve costo?) | no |
| 14 | Proyectos | Christian, Luis | API | El presupuesto del proyecto es el subtotal sin el margen general: cotización 90 (margen 20 %) → presupuesto 23,784.53 vs venta sin IVA 28,541.44. 9 de 96 cotizaciones usan margen general. | `cotizacion-ganada.service.ts:99,114`; query cruce 90 | 3 | S | **Adam** (¿presupuesto = venta o costo?) | no |
| 15 | Clientes | Christian | API / web / apps | El borrado de un cliente es físico y sin revisar historial: cotizaciones quedan sin cliente (`SetNull`), el cliente operativo se queda huérfano. Mitigado: solo Christian. | `ventas.service.ts:1033-1039`; `prisma.service.ts:17-23` (SalesClient fuera de borrado suave); `schema.prisma` Cotizacion.salesClient `onDelete: SetNull` | 3 | S | agente | leve (confirmación) |
| 16 | Cotizaciones | quien cotiza | web / API | No existe borrar ni archivar: «Descartar» llama `rechazar` y cuenta como «Perdida» (7 de 16 perdidas nunca salieron). Ensucia perdidas, motivos y KPIs. | `Seguimiento.tsx:124-128,380-425`; `cotizaciones.controller.ts` (sin `@Delete`); `page.tsx:308` (el KPI ya lo filtra a mano) | 3 | S–M | agente | leve |
| 17 | Cotizaciones / Proyectos / Clientes | todos | API / web | Listas que devuelven arreglo pelado y se filtran en el navegador, sin total ni aviso de recorte: cotizaciones `take 200`, proyectos y clientes sin `take` (tope silencioso de 5,000). Las cifras de arriba de la lista se suman en el navegador. Hoy 96/15/42: sin daño. | `cotizaciones.service.ts:145,730`; `cotizaciones/page.tsx:188,263-310`; `proyectos-profesional.service.ts:225-262`; `ventas.service.ts:758-803` | 3 | S–M | agente | leve («N de M») |
| 18 | Clientes | Liz, administrativo | web / datos | El padrón no tiene lo que pide vender y facturar: 13/42 RFC, 14 CP, 13 régimen, 3 correo. 86 de 96 cotizaciones sin correo: cada envío se teclea. Con 0 facturas hoy, el CFDI 4.0 no saldría. | consulta `sales_clients`; `clientes/page.tsx` filtro `SIN_RFC`; `cotizaciones.clientEmail` | 3 | L | Adam (quién captura) + agente | **sí** (cola «completar datos») |
| 19 | Clientes / Proyectos | Luis, Liz | web, apps | Las sucursales (sitios) no se administran desde `/erp` (solo portal de tickets) y ni la cotización ni el proyecto llevan sucursal: `siteCount` es solo un número. | `BranchesForm.tsx` solo en `(subdomains)/tickets`; `schema.prisma:274-346` y `:2869-2987` sin `branchId`; `service-clients.controller.ts` `POST :id/branches` sin pantalla de staff | 3 | L | Adam | **sí** |
| 20 | Clientes (inicio de la cadena) | Liz, dirección | web | Leads y oportunidades sin pantalla en `/erp`: 54 leads (46 sin trabajar), 2 nuevos del sitio esta semana, 1 oportunidad, 0 cotizaciones con oportunidad. Fuera del grupo, pero es el primer eslabón. | `sales_leads`; `ls erp/` (no hay ventas/crm/leads) | 3 | L | **Adam** (¿habrá CRM?) | **sí** |
| 21 | Cotizaciones | quien cotiza | API | `send` no es idempotente: ENVIADA→ENVIADA está permitido, así que un doble clic manda dos correos y sube a -R2. `marcarEnviada` sí lo evita. | `estado-cotizacion.ts:84,102`; `cotizaciones.service.ts:1534` vs `:1482` | 4 | S | agente | no |
| 22 | Proyectos | Luis | API | Sin tipo de proyecto (14 de 15 `OTRO`): `ganar` no lo deriva del segmento, y como la ficha lo exige, el vendedor recibe «N proyectos incompletos» (12+8+8+4 avisos). | `cotizacion-ganada.service.ts:101-122` (sin `projectType`); `proyecto-completitud.ts` (`tipo`); `notifications` título «proyectos incompletos» | 4 | S | agente | no |
| 23 | Cotizaciones | quien cotiza | web | La firma pública sin PDF (solo lista de partidas) y firma = nombre+correo, sin IP ni versión firmada; y no se registra cuándo el cliente abre el enlace. | `(sitio)/cotizaciones/firmar/[token]/page.tsx` (sin PDF); `cotizacion-publica.ts:18-56`; `cotizaciones.service.ts:1176-1181` (`getPublicByToken` no registra); `cotizacion_accesos` es otra cosa (0 filas) | 4 | M | Adam | **sí** |
| 24 | Cotizaciones | Christian | web | Sin tablero comercial (embudo, tasa de cierre, tiempo de cotizar, por vendedor, motivos). Los motivos de pérdida se guardan como texto libre concatenado. | grep: sin pantalla; `ComoTermino.tsx` `motivoDePerdida`; `rejectedReason` | 4 | M–L | Adam | **sí** |
| 25 | Cotizaciones | quien cotiza | web | Construido y sin uso: plantillas (9 archivadas, 0 usos), paquetes (0), IA (1/0), sin «Duplicar cotización» en API ni web. | `cotizacion_plantillas`; `audit_logs`; grep `duplic` | 4 | M | Adam (¿se retoma?) + agente | posible |
| 26 | Cotizaciones | quien cotiza | web | El catálogo apenas se usa: 2 de 373 partidas ligadas a CT, 0 al catálogo, 336 con margen y costo tecleados, 30 sin costo; margen y «costo de hoy» dependen de nombre/modelo. | consulta `cotizacion_items`; `costo-de-hoy.consulta.ts:19-30` | 4 | M | Adam | no |
| 27 | Cotizaciones | quien cotiza | API | Moneda: 5 cotizaciones en USD sin tipo de cambio guardado ni en el proyecto. | `schema.prisma:2869-2987` (sin `exchangeRate`); `operational_projects.currency` | 4 | S–M | agente | no |
| 28 | Cotizaciones | quien cotiza | API / web | Cantidad entera: metros de cable o fracciones no caben. **Hipótesis** (sin caso en producción: 0 partidas con `qty>1000`). | `CotizacionItem.qty Int`; `TablaPartidas.tsx:131` | 4 | M | Adam | no |
| 29 | Cotizaciones | quien cotiza | web | Los totales viven dos veces (web y API). Hoy coinciden porque ninguna partida tiene IEPS/retención/descuento (0), pero la memoria ya documenta que editor, PDF y enlace no los cuentan y `Cotizacion.total` sí. | `lib/cotizacion-documento.ts:411-440` vs `cotizacion-totals.ts`; memoria `nexara-partidas-y-enlace-firma` | 4 | M | agente | no |
| 30 | Clientes | Liz | web / API | Un solo contacto por cliente (sin tabla de contactos con rol) y «atención» libre en la cotización (vacía en 69 de 96). | `schema.prisma:3255-3295`, `service_clients` (contactName/Email/Phone); cuenta `atencion` | 4 | L | Adam | **sí** |
| 31 | Clientes | Christian, Liz | web | Ficha sin 360: sin cotizaciones, facturas, actividades ni saldo. `Customer360Dashboard`, `GET :id/snapshot` y `:id/facturas` existen y ningún lugar los usa. | `clientes/[id]/page.tsx:94,752-754`; `components/crm/Customer360Dashboard.tsx` (no montado); `ventas-clientes.controller.ts:135,153` | 4 | M | Adam | **sí** |
| 32 | Clientes | Liz | web | No hay forma de fusionar duplicados desde la app (las fusiones se hicieron por script en el servidor), ni de importar CSV. | grep `merge|fusion|importar` en `erp/clientes` y `sales-api.ts` (vacío); memoria `nexara-clientes-alta-y-repetidos` | 4 | M | agente | **sí** |
| 33 | Cotizaciones | quien cotiza, Christian | web | Lista sin filtro por persona, fecha ni monto; sin orden por columna ni acciones en lote ni exportar. | `cotizaciones/page.tsx:245-261,335-400` | 4 | M | agente | leve |
| 34 | Proyectos | Iván | web / API | Alcance solo con entregables copiados de partidas (24 de 24); requerimientos, documentos y salidas de almacén: 0. La cotización no llena requerimientos de materiales. | `alcanceDePartidas` (hilo-negocio); `project_scope_items`, `project_requirements`, `stock_movements` | 4 | M | agente + Iván | **sí** |
| 35 | Cotizaciones / Proyectos | Luis, dirección | Android, iOS | La app solo consulta proyectos y cotizaciones (y cambia estado / marca enviada / aprueba): sin ganar, perder, enviar, crear, etapas, equipo, programar. Para quien está en campo, sin «cotizar con IA» por voz. | `CotizacionesApi.kt` (6 endpoints), `CoreExtrasApi.kt:32-41`; `CotizacionesRepository.swift`; `docs/native-parity-matrix.md` | 4 | L–XL | Adam (qué va al teléfono) | **sí** |
| 36 | Cotizaciones | sistema | API | La vista previa (POST) se audita como mutación: 4,579 filas en `audit_logs`. | `mutation-audit.interceptor.ts:30,82`; consulta tamaño | 5 | S | agente | no |

---

## 7. Qué necesitaría una muestra visual para Adam

Cada una cambia lo que se ve y, según `nexara-diseno-acordar-antes`, va con muestra antes de construir:

1. **«Armar el plan» del proyecto ganado** (brecha 3): asistente al ganar o al abrir el proyecto: etapas sugeridas por tipo y alcance, fechas, quién las lleva, «Programar actividades» en un paso. Desktop y teléfono de Luis.
2. **Compartir enlace de firma por WhatsApp** (5, 23): botón «Copiar enlace / compartir» en el detalle y en el teléfono; página pública con PDF visible, firma con registro y aviso «el cliente abrió hace…».
3. **Cola «completar datos del cliente»** (18, 30): RFC/CP/régimen/correo y contactos con rol, por cliente y en lote.
4. **Sucursales / sitios y Cliente 360** (19, 31): pestañas de la ficha (cotizaciones, proyectos, facturas, saldo, sucursales) y selector de sitio en cotización/proyecto.
5. **Tablero comercial** (24): embudo, vencen pronto, motivos de pérdida, por vendedor.
6. **Pantallas de teléfono** (35): cotizar por voz, ganar/perder con motivo, programar actividades, mis proyectos.
7. **Leads / CRM** (20), si Adam decide que existe.
8. Menores: «Descartar» vs «Perdida» (16), pie «N de M» (17), fusionar duplicados (32), filtros de la lista (33).

## 8. Qué es arreglo puro (sin cambio visible)

1, 2 (ver causa y mensaje), 6 (destinatarios), 7, 8, 9, 10, 11 (configuración), 12, 13, 14 (tras decisión), 15, 21, 22, 27, 29, 36. Todos son servidor o datos; ninguno mueve pantallas.

## 9. Decisiones que necesito de Adam (una línea cada una)

1. Encender `visibilidad.compartimentada` (pendiente desde el 20-11): recomiendo sí, **junto con** recortar montos de proyecto para campo (brecha 1); efecto: nadie ve cotizaciones ajenas ni precios sin permiso.
2. Tope de monto para autorizar cotizaciones: recomiendo fijar uno (p. ej. el que ya aplican a compras) para que lo grande pase por Christian.
3. ¿Luis es el responsable por omisión de todo proyecto ganado, o sigue el vendedor? Recomiendo Luis responsable y el vendedor como «apoyo/comercial».
4. ¿Qué es el «presupuesto» del proyecto: venta sin IVA, venta con margen general o costo? Recomiendo venta sin IVA con margen general.
5. ¿Se retoman plantillas, paquetes y «Cotizar con IA», o se quitan del camino? Hoy casi no se usan.
6. ¿Habrá CRM/leads en `/erp`? Hoy hay 54 sin trabajar.
7. ¿Qué entra al teléfono primero? Recomiendo: ganar/perder con motivo, «mis proyectos» y programar actividades (Luis) antes que crear cotizaciones.

---

## 10. Lo que sí está bien (para no rehacerlo)

- Estados con máquina explícita, vigencia por día completo, folio del servidor con nomenclatura y contador por persona, versiones al editar una enviada, edición simultánea (regla activa desde 29-11).
- `ganar` es idempotente y 12 de 12 ganadas tienen su proyecto con alcance, presupuesto y vínculo a la cotización (`cotizacion-ganada.service.ts`).
- Avisos y crons que sí corren: seguimiento a los 3 y 7 días, pregunta por borrador a las 48 h, vencimiento diario (notificaciones reales, 55 de «vencida»).
- Alta rápida con parecidos (142 usos en 30 días), `A QUIEN CORRESPONDA` alertado en la UI, filtros en la URL, buscador `/` y atajo `n`.
- «Ganadas sin proyecto» visible en la lista y en «Hoy» (`hoy-cadena`).
- Proyecto: completitud por niveles, salud, cronograma, costos por rubro (`SeccionCostos`) y avisos de incompletos con escalamiento a Luis.
- Sincronía de CT cada 15 minutos (2,598 corridas OK).
- Casi sin `catch` vacío en estos tres módulos de la web (4 `.catch(() => undefined)`, todos en refrescos).
- El PDF del cliente y el interno están separados y el enlace público usa lista blanca (`vistaPublica`).

---

## 11. Riesgos y no comprobado

- **Brecha 1 y 13** están deducidas de la matriz de URLs, `RbacGuard` (que sí aplica la matriz, `rbac.guard.ts`) y los interceptores; no se llamó la API con un token de campo. Confirmar con un spec desechable de guardas.
- **Brecha 10** (PUT con `status`) es lectura de código; no se probó.
- **Brecha 2:** no sé por qué falla el correo (SMTP, credencial, puerto o adjunto). La memoria dice que la llave de Brevo de la app da 401, pero este camino usa SMTP; el `catch` no deja rastro. No se probó con un envío real (no se manda nada desde una auditoría).
- «Retrasado» (brecha 7) se infiere de `proyecto-salud.ts`; no se vio en pantalla.
- Se asume que `visibilidad.compartimentada` está apagada porque no existe la fila en `system_settings` (16 claves consultadas); la caché del servicio se refresca cada 30 s.
- iOS: no se compiló ni se abrió; Android: no se abrió el emulador. La paridad sale de leer los repositorios y reglas.
- **No comprobé:** si Android/iOS guardan la lista de cotizaciones para verla sin señal; qué ve cada rol por pantalla en móvil (`me/navigation`); el PDF renderizado; el comportamiento de la caja «Cotizar con IA» (solo 1 uso); el contenido de `opciones` (condiciones comerciales: `paymentTerms` está vacío en 96 de 96, probablemente porque viven en `opciones`).
- CT escribe 2–5 mil filas varias veces al día (2,367–3,230 por corrida); la memoria `nexara-mayoristas-cobertura` dice que lo sano es 0: puede ser movimiento real de existencias de CT, no lo confirmé. Syscom: solicitud enviada el 09-11, sin credenciales; no hay conector en producción.
- La concentración de 75 % de las cotizaciones y 10 de 12 proyectos en una sola persona es riesgo operativo, no de software; ninguna brecha lo arregla por sí sola.
- Los conteos por rol salen de la base (`User.roleKey`, 29 activos); no se imprimieron nombres ni datos personales.
