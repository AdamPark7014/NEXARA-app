# Auditoría del grupo DINERO: viáticos, gastos, aprobaciones y pagos a empleados
Fecha 29-11-2026 · agente claude-code (solo lectura) · repo `C:\dev\apps\NEXARA-app`, `main`, commit base `751302280` · producción consultada solo en lectura con `nxsql.sh`.

> **AVISO DE ALCANCE.** Aquí hay dinero y nómina. Este informe no cambia nada. Todo lo que toca una regla de dinero, un monto, un permiso de pago o la nómina queda marcado **«Adam»** y no se toca sin su decisión. Lo marcado «agente» corrige un error técnico sin cambiar la regla de negocio; aun así, por ser dinero, se prueba con Postgres desechable y no se despliega sin su visto bueno.

Rutas abreviadas: `API` = `apps/api/src`, `WEB` = `apps/web`, `AND` = `apps/mobile-native/android/app/src/main/java/mx/nexara/mobile/nativeapp`, `IOS` = `apps/mobile-native/ios/NexaraApp`.

---

## 1. Veredicto por módulo (3 frases cada uno)

**Viáticos.** Está muy construido (alta, asignación en lote, reparto entre actividades, comprobación, análisis, PDF, historial, apps en Android e iOS) pero casi nadie lo puede usar de punta a punta: pedir exige la foto del ticket (no se puede pedir dinero antes de gastar), la gestora (Liz) no ve en su lista los viáticos del personal de campo por un filtro de área, y la pantalla para subir tickets (la regla del 17-11) no existe en ninguna plataforma. Lo más grave es dinero: el recorte de monto que hace Liz se pierde antes de llegar a Christian y cualquiera con `viatics.manage` puede editar o marcar pagado un viático. Lo más barato de arreglar: el filtro de área de Liz, el recorte perdido y bloquear la edición después de aprobar (horas, no días).

**Gastos.** Es un solo flujo corto (captura con comprobante, autoriza quien tiene `contabilidad.manage`, paga) que hoy lo hace Liz sola: no hay segunda firma de Christian, ni topes, ni avisos de ningún tipo. Por eso el único gasto real (id 1) lleva ~55 días «Pendiente» sin que nadie se enterara. Lo más grave: se puede borrar un gasto ya pagado sin revertir su póliza y el alta/edición pasan campos libres a la base. Lo más barato: avisos al capturar/autorizar/pagar y bloquear el borrado de lo pagado.

**Aprobaciones.** La «bandeja única» es una pantalla que junta llamadas a otros módulos; el motor de flujos de firmas (workflow) nunca ha tenido una sola instancia y, tal como está sembrado, **nadie podría decidir** la primera que nazca (16 pasos sin aprobador y ningún usuario cuenta como «respaldo»). No hay pantalla para definir flujos ni para pedir/ver una aprobación (los componentes existen pero no están montados en ninguna página). Lo más barato: asignar aprobador a los pasos sembrados y montar los dos componentes huérfanos; lo más caro: unificar las seis rutas de aprobación que hoy conviven.

**Pagos a empleados.** La nómina real se sigue haciendo en Excel: 0 pagos, 0 semanas cerradas, una semana en borrador creada el 16-11 por una limpieza. Solo Christian y Getzemani pueden cerrar la semana y registrar pagos; Tere prepara pero no cierra; la contadora solo lee. Además conviven tres pantallas con tres fórmulas (Pre-nómina, Sugerencia, Control), las reglas de extras no siguen la LFT 2026 y Adam no ha elegido cuál manda, así que no conviene empujar la adopción hasta que él decida.

---

## 2. Alcance y qué no se revisó

**Revisado.** API: `viaticos/`, `gestion-viaticos/`, `expenses/`, `workflow/`, `overtime/`, `employee-payments/` (controladores, servicios, DTO, crons), `common/rbac/` (matriz, guardas, política de aprobación), `common/escalacion/`, `notifications/notification-hierarchy.service.ts` (parte de viáticos), `executive/ceo-brief.service.ts`, `main.ts` (acceso a `/uploads`). Modelos: `Viatico`, `ViaticoReparto`, `ViaticoTicket`, `Expense`, `EmployeePayment`, `Nomina*`, `OvertimeApproval`, `Workflow*`. Web: `app/(panels)/erp/finance/{viatics,expenses,employee-payments,prenomina}`, `gestion-viaticos`, `approvals`, `components/{approvals,prenomina,finance}`, `lib/{bandeja,section-views,viatics-api,workflow-api,gestion-viaticos-api}`. Android e iOS: pantallas de viáticos, gastos, aprobaciones y pagos, sus repositorios y la cola sin señal.

**No revisado (son de otros grupos o requieren ejecutar):** pólizas y Mesa contable más allá de los enlaces, compras/OC, cotizaciones y sus descuentos, vehículos y multas, bajas y solicitudes de RH, el PDF de cada módulo (solo vi que existen y sus topes). No ejecuté la web ni las apps (solo lectura de código), así que los estados visuales (cargando, vacío, error, sin permiso) están leídos en código, no vistos.

**Método de permisos.** Corrí `checkUrlAccess` (la matriz real de `url-matrix.ts`) con un script desechable fuera del repo para 16 roles × 52 rutas, y lo crucé a mano con `@RBAC` y los permisos de `auth.service.ts` (la API aplica las dos capas con AND). Los roles de las personas salen de producción por id.

---

## 3. Uso real en producción (consultas de solo lectura, 29-11-2026)

| Qué | Cifra | Consulta |
|---|---|---|
| Viáticos | **1 en total, 0 vivos.** Id 1: `SOLICITUD` con ticket, creada 28-09 por el id 8 (coord. operaciones), se quedó en paso 0 «Pendiente» **49 días** y se borró de forma lógica el 16-11 en la limpieza de la bandeja | `select id,"usuarioId",origen,estatus,"approvalStep","fechaSolicitud","deletedAt" from viaticos` |
| Asignaciones (`origen='ASIGNACION'`), repartos, tickets | **0 / 0 / 0** | `viaticos`, `viatico_repartos`, `viatico_tickets` |
| Gastos | **1** (id 1, `administrativo` id 38, 06-10, menos de $300, con ticket, «Pendiente» ~55 días, sin póliza) | `select … from "Expense"` |
| Pagos a empleados | `employee_payments` **0**, `nomina_pago_registros` **0**, `nomina_pago_ajustes` **0**, `nomina_descuentos` **0**, `nomina_semana_filas` **0** | `select count(*)` por tabla |
| Semanas de nómina | **1** (9–15 nov) en `BORRADOR`, creada 16-11 23:22; 5 días con «Falta justificada» puestos esa noche con el id 1. Las semanas 16–22 y 23–29 ni se abrieron | `select * from nomina_semanas` / `nomina_semana_dias` |
| Horas extra | **40** filas, todas `RECHAZADO` en el mismo segundo del 16-11 con la nota «Descartada por dirección… el control empieza el 17-11». **0 filas nuevas** desde entonces | `select estado,nota,count(*) from overtime_approvals group by 1,2` |
| Motor de flujos | 12 definiciones (6 por empresa), 16 pasos, **0 con aprobador**; instancias **0**; firmas **0**; roles con `accesoConsoleAdmin` **0** | `workflow_definitions`, `workflow_steps`, `workflow_instances`, `"Role"` |
| Avisos de dinero | **0** notificaciones de tipo `VIATICO_*`, gasto o pago. `WORKFLOW_PENDING` tiene 550 filas pero ninguna es una firma (resúmenes, CEO, plan diario, IA) | `select type,"entityType",count(*) from notifications …` |
| Escrituras humanas en estos módulos | 3 en toda la vida: viático (28-09), gasto (06-10) y los 5 ajustes de día del 16-11. Desde el 2-nov solo la limpieza del 16-11 | `audit_logs` por `entityType` |
| Configuración | `rbac.module_roles = {"employee-payments":["ceo"]}`; `payroll.schedule` semanal (corte domingo, pago lunes); **sin** `approvals.thresholds`; **sin** `piloto.escalacion` (modo `observar`: calcula y no avisa a nadie) | `system_settings` |
| Quién entra | Liz (68) último ingreso **17-11**; Tere (69) **17-11**; Christian (1) 21-11; Getzemani (70) **nunca**; Luis (7) 27-11; contadora (41) 27-11 | `"User"."lastLoginAt"` |
| Datos para nómina | 15 de 24 personas activas (sin contar dirección) tienen sueldo semanal capturado; 11 usuarios activos sin perfil | `"UserProfile"` |
| Disparadores del flujo que nunca ocurrieron | 0 OC, 0 descuentos >15 %, 0 proyectos >$500 mil, 0 viáticos >$3,000, 0 gastos >$5,000 | por eso hay 0 instancias |

---

## 4. Por qué no se adopta (la respuesta corta, con evidencia)

1. **El viático no se puede pedir como se necesita.** El personal «pide» pero el sistema exige la foto del ticket al pedir: es un reembolso, no un anticipo (`API/viaticos/viaticos.controller.ts:113-115`, `viaticos.service.ts:269-271`, `WEB/.../finance/viatics/page.tsx:881-883`, `AND/.../NuevoViaticoScreen.kt:95`). La única forma de dar dinero antes es que Liz o Luis «asignen», y en la vida nadie lo ha hecho (0 asignaciones).
2. **La entrada de la regla del 17-11 no existe.** Desde el 17-11 «solo tickets aprobados con foto entran a la nómina» (`.ai/RELEVO.md:1369`, `API/employee-payments/control-nomina.service.ts:891-925`), pero subir un ticket (`subirTicket`, `mis-tickets`, `leer-ticket`) no tiene pantalla en web, Android ni iOS: son funciones sin consumidor. `viatico_tickets` tiene 0 filas. Nada se puede reembolsar por esa vía.
3. **Liz no ve lo que tiene que administrar.** La lista de viáticos de quien tiene `viatics.manage` se acota a su área (`viaticos.service.ts:103-128`). Liz está en «Administración» (área 2); el personal de campo está en áreas 4, 5, 18 y 21. En la lista web y en la app Liz solo ve a Administración, y abrir un viático ajeno por id da 403 (`viaticos.service.ts:883-885`). Solo ve los pendientes en su Mesa (`gestion-viaticos`, web) y de ahí «Abrir detalle» no lo encuentra. Es la causa probable de los 49 días del único viático.
4. **Dos firmas para cualquier monto, y nadie empuja.** La cadena es siempre Liz → Christian (`API/common/rbac/approval-policy.ts:40-43`), sin topes; el aviso solo existe al crear; la escalación está en `observar`; Liz no entra desde el 17-11.
5. **Gastos: nadie se entera.** Capturar, autorizar, rechazar o pagar un gasto no avisa a nadie (`expenses.service.ts:133-256`); la escalación solo los cuenta (`avisa:false`, `common/escalacion/escalacion.ts:76`); la bandeja web no los incluye (`WEB/lib/bandeja.ts`, sin grupo de gastos); el resumen matutino del CEO solo cuenta firmas de flujo (`API/executive/ceo-brief.service.ts:57-72`).
6. **Aprobaciones: el motor no funciona y no tiene cara.** Ver brechas 13 y 14.
7. **Nómina: sigue en Excel y solo Christian puede cerrarla en el sistema.** Ver brechas 8, 17, 28 y 29. Y la regla de extras y de sueldo diario aún no está decidida con la contadora.
8. **Gente que ve botones que dan 403.** Tere, la contadora, Luis y los `administrativo` ven «Autorizar/Asignar/Pagar» en viáticos (la web los trata como aprobadores) y reciben 403 (brecha 31). Eso enseña a no confiar en la pantalla.

---

## 5. Qué le falta a cada perfil (lo que puede hacer hoy y lo que no)

| Perfil | Lo que sí hace hoy | Lo que le falta para su trabajo de punta a punta |
|---|---|---|
| **Christian / Getzemani** (superadmin por correo; ven todo) | Autoriza viáticos (paso 0 y paso 1 por separado), paga y cierra la semana de nómina; ve todo. | Resumen que diga «tienes N viáticos y N gastos por firmar y $X» (el del CEO cuenta 0); firmar en lote; saber de quién es el turno (hoy «Pendiente» sirve para los dos pasos); delegar si viaja; que lo asignado por él mismo no le cree otras dos firmas propias. Getzemani nunca ha entrado: sus avisos de CEO se pierden. |
| **Liz** (`coord_admin`, id 68) | Paso 0 de viáticos, asigna (uno o lote en web), revisa tickets y vehículos en su Mesa (web), autoriza y paga **gastos sola**, ve todos los gastos. | Ver en lista y app **todos** los viáticos del personal (hoy solo su área); subir/ver tickets del equipo; Excel de viáticos (da 403: solo superadmin tiene `viatics.export`); Mesa en el teléfono (no existe en Android ni iOS); avisos de gastos; topes para no mandar todo a Christian; segunda firma de Christian en gastos si Adam la quiere. |
| **Personal de campo** (`ing_*`, coordinadores) | Pide reembolso con foto desde la app (con cola sin señal), repartir entre actividades, ver estado, comprobar con un monto. | Pedir **antes** de gastar; subir tickets uno por uno con OCR; ver si está «con Liz» o «con Christian»; saber por qué rechazaron (el aviso no trae el motivo); poder pedir sin actividad (la app dice «opcional» y el servidor da 400); sin pantalla web (la matriz les niega `/erp/finance/viatics`); ver «mi pago de la semana». |
| **Tere** (`rh`, id 69) | Prepara la nómina (editar fila y día, descuentos, ajustes de pago), ve toda la plantilla y decide horas extra de todos. | No puede cerrar semana, registrar pago ni crear pago suelto (403) aunque la app le promete «Registra pagos al personal» (`AND/ui/console/PorRol.kt:74`); ve «Autorizar/Asignar» en viáticos y le da 403; sin aviso cuando una semana espera cierre. |
| **Luis** (`dir_operaciones`, id 7) | Asigna y paga viáticos, edita cualquier viático, ve área 4, decide horas extra de su gente. | Su lista de viáticos solo cubre el área 4 (casi nadie del campo); ve «Autorizar» y «Nuevo/Autorizar gasto» y da 403; **sí puede marcar pagado**, lo que quizá no debería (brecha 3). |
| **Contadora** (`administrativo` finanzas@, id 41) | Lista «Por facturar», ve totales de nómina de su alcance, ve gastos de su área. | Autorizar en viáticos aparece y da 403; no exporta; no cierra ni registra pagos; sin liga de gastos a CFDI recibido. |
| **`administrativo` (ids 5, 38, 46)** | Capturan gastos y piden viáticos. | Ven botones de autorizar/asignar y reciben 403; ven los gastos de su área, no solo los suyos; sin aviso cuando resuelven su gasto. |

---

## 6. Paridad web / Android / iOS

| Función | Web | Android | iOS | Nota |
|---|---|---|---|---|
| Pedir viático con foto, sin señal en cola | sí | sí | sí | cola descarta el 400 sin avisar (brecha 26) |
| Asignar viático | uno y **lote** | uno (con actividad) | uno (con actividad) | lote solo web |
| Reparto entre actividades, comprobar con monto, autorizar, pagar | sí | sí | sí | igual regla en las tres |
| Subir ticket (reembolso 17-11), OCR | **no hay pantalla** | no | no | API lista, sin cliente |
| Mesa de Liz (tickets, vehículos, multas, mantenimiento), «Por facturar» | sí | **no** | **no** | |
| Análisis, PDF, Excel de viáticos | análisis y PDF; Excel da 403 | no | no | por diseño de «escritorio», pero Liz lo necesita en teléfono |
| Gastos: capturar, autorizar, pagar | sí | sí | sí | análisis/PDF/editar/borrar solo web (declarado) |
| Bandeja de aprobaciones | sin gastos | **con** viáticos y gastos y lote de evidencias | **con** viáticos y gastos | la web tiene menos que las apps |
| Pagos a empleados / control semanal | 4 pestañas | lista + panel semanal | lista + panel semanal | solo dirección y RH |
| Firmas del motor de flujos | sí | sí | sí | pero siempre vacío |

---

## 7. Tabla de brechas (ordenada por impacto y luego esfuerzo)

Impacto: 1 crítico (dinero/datos/expone) · 2 bloqueante · 3 silencioso · 4 fricción · 5 pulido. Esfuerzo: S < 2 h, M medio día, L 1–2 días, XL más.
Decide: **Adam** = regla de negocio, dinero o permiso; **agente** = técnica sin cambiar la regla (por ser dinero igual se muestra antes de desplegar).

| # | módulo | perfil | plataforma | brecha | evidencia | imp | esf | decide | ¿cambia lo visual? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Viáticos | Liz → Christian | API | El recorte de monto que hace Liz en el paso 0 solo queda en el texto de la bitácora: `montoAprobado` se escribe únicamente en la firma final y, si Christian no reescribe la cifra, queda lo solicitado. El aviso «aprobado» también dice el monto solicitado | `API/viaticos/viaticos.service.ts:1006-1010` (paso intermedio sin `montoAprobado`) vs `976-987` y `998` | 1 | S | agente | no (campo precargado) |
| 2 | Viáticos | Luis, Liz, coord. operaciones | API | `PATCH /viatics/:id` edita monto, categoría, actividad, proyecto y comprobante en **cualquier estado** (incluso Aprobado y Pagado) por quien tenga `viatics.manage`; la web solo ofrece editar en Pendiente pero la API no lo exige | `viaticos.service.ts:1097-1192`; `viaticos.controller.ts:341-374`; web `page.tsx:1093` | 1 | S | agente (la regla «lo aprobado no se edita» ya está en `nexara-deshacer`/definición de hecho) | no |
| 3 | Viáticos | Liz, Luis, 2 coord. operaciones | API + apps | Marcar «Pagado» (que también levanta la póliza) lo puede cualquiera con `viatics.manage`: Liz, Luis y los coordinadores de operaciones (V2_OPS_MANAGER trae `VIATICS_MANAGE`). La app muestra «Marcar pagado» a todos ellos | `viaticos.controller.ts:330-339`; `API/auth/auth.service.ts:636-657`; `AND/.../ViaticoDetalleViewModel.kt:72-75`; `AND/.../ViaticosRepository.kt:51-55` | 1 | S | **Adam**: ¿quién entrega el dinero y quién lo marca pagado? | no (se oculta el botón) |
| 4 | Gastos | Liz, contadora | API | `DELETE /expenses/:id` sobre un gasto **Pagado** lo deja «Rechazado» y borrado sin revertir su póliza ni avisar: el asiento queda huérfano | `API/expenses/expenses.service.ts:491-505`; `expenses.controller.ts:222-233` | 1 | S | agente | no |
| 5 | Gastos | Liz | API + web + apps | Liz captura, autoriza y paga **sola**: un solo paso (`contabilidad.manage`), sin tope, sin segunda firma de Christian y sin comparar autor contra autorizador. «Liz administra y pasa a Christian» solo está modelado para viáticos | `expenses.controller.ts:154-176`; `expenses.service.ts:310-426`; `auth.service.ts:580-588`; `approval-policy.ts` no tiene flujo de gastos | 1 | M | **Adam**: ¿topes? ¿firma de Christian desde qué monto? | sí (estado «con Christian») |
| 6 | Horas extra | Tere (rh) | API | RH decide el tiempo extra de **toda la empresa** (se paga ×2): `esDeTodaLaEmpresa` incluye `rh` desde el 17-11, mientras el servicio y la regla de Adam del 29-10 dicen «solo un jefe de la persona; RH sin ser su jefe no» | `API/me/equipo-alcance.ts:71` vs `API/overtime/overtime-approvals.service.ts:258-295` | 1 | S | **Adam** | no |
| 7 | Viáticos / Nómina | Christian, contadora | API | Conviven dos modelos de pago: (a) viático autorizado → «Pagado» con póliza por el monto completo; (b) reembolso por ticket aprobado dentro de la nómina semanal. Nada impide que un mismo gasto salga por las dos puertas. **Hipótesis** (no hay datos en producción): confirmar con una prueba viático Pagado + ticket Aprobado | `viaticos.service.ts:1038-1064`; `control-nomina.service.ts:891-925`; `.ai/RELEVO.md:1369` | 1 | M | **Adam**: ¿anticipo y comprobación, o reembolso por ticket? | sí |
| 8 | Nómina | Christian, Tere, contadora | API | Reglas de pago sin cerrar: el código paga extra ×2 sin triple y día = semana÷7; el Excel de la contadora usa ÷4÷5 y la LFT 2026 pide doble hasta 9 h y triple después. Adam aprobó ÷7 el 29-10 pero no la regla de extras; no se debe pasar de Excel al sistema sin esto | `API/employee-payments/control-nomina.ts:1118-1126`; memorias `nexara-nomina-tabulador-excel`, `lft-jornada-40-horas-2026` | 1 | L | **Adam** (con la contadora) | no |
| 9 | Viáticos | Liz, Luis | API + web + apps | Liz y Luis no ven en la **lista, el detalle ni el análisis** los viáticos del personal de campo: el filtro por área deja a Liz (área 2) solo con Administración; el campo está en áreas 4, 5, 18, 21. El enlace de su Mesa «Abrir detalle» no abre el viático | `viaticos.service.ts:103-128` (lista y análisis), `883-885` (403 por id); `AND/.../AprobacionesViewModel.kt:124-127` (cuenta solo lo visible); prod: área de ids 68, 7, 8 | 2 | S | agente (cumple el modelo ya dicho: Liz administra todos) | no |
| 10 | Viáticos | Personal de campo | web + apps + API | No existe «pedir anticipo»: pedir exige foto del ticket de un gasto ya hecho. Solo Liz/Luis pueden asignar sin ticket (0 asignaciones en la vida del sistema) | `viaticos.controller.ts:113-115`; `viaticos.service.ts:269-271`; web `page.tsx:881-883`; `AND/.../NuevoViaticoScreen.kt:95`, `ViaticosApi.kt:171-175` | 2 | M | **Adam** (anticipo y/o reembolso) | sí |
| 11 | Viáticos | Personal de campo, Liz, contadora | web + apps | Subir un ticket (la regla del 17-11) no tiene pantalla: `subirTicket`, `fetchMisTickets` y `leer-ticket` no los importa ninguna página ni existen en las apps; `viatico_tickets` = 0. Sin eso la nómina no puede reembolsar nada | `WEB/lib/gestion-viaticos-api.ts:72-110` (definidas, sin consumidor); `gestion-viaticos.service.ts:468-577`; sin coincidencias en `AND/` ni `IOS/` | 2 | L | agente (pantalla) + **Adam** (modelo, ver 7 y 10) | sí (pantalla nueva en 3 plataformas) |
| 12 | Viáticos | Personal de campo | Android + iOS + API | La app dice «Sin actividad (opcional)» y manda `projectId=null`, pero el servidor responde 400 «debe ligarse a una actividad o a un proyecto». Sin señal, esa solicitud se encola y la cola la **descarta** al recibir el 400, con la foto, y solo deja una línea de log | `AND/.../NuevoViaticoScreen.kt:287-311`; `AND/.../ViaticosRepository.kt:94-101`; `IOS/UI/Core/Viaticos/NuevoViaticoView.swift:170`; `IOS/Data/ViaticosRepository.swift:323-327`; `viaticos.service.ts:275-279`; `AND/.../OfflineSyncCoordinator.kt:33,122-126` | 2 | S | **Adam** (1 pregunta: ¿se permite viático suelto?) | no |
| 13 | Aprobaciones | todos | API + prod | El motor de flujos no tiene quién decida: los 16 pasos sembrados no traen aprobador (el sembrador ni siquiera tiene el campo) y `esAprobadorDeRespaldo` solo cuenta `roleKey=super_admin`, rol con `accesoConsoleAdmin` o nombre con «super»: en producción son 0 personas. La primera OC (se pide firma por cualquier OC), viático >$3,000, gasto >$5,000 o descuento >15 % crearía una firma que nadie ve ni decide, y el aviso no llega a nadie | `API/workflow/workflow.service.ts:20-31,210-231,278-313`; `API/workflow/workflow-seed.service.ts:8-14`; `auto-approval.service.ts:64-91`; prod: pasos sin aprobador, 0 roles; `.ai/RELEVO.md:81` | 2 | S–M | **Adam**: quién firma cada paso | no |
| 14 | Aprobaciones | Dirección | web + apps | No hay pantalla para crear/editar flujos ni para «pedir aprobación» o ver el historial de una entidad: `RequestApproval.tsx` y `ApprovalHistory.tsx` no los importa ninguna página; ni las apps | `WEB/components/RequestApproval.tsx`, `WEB/components/ApprovalHistory.tsx` (sin consumidores); `workflow.controller.ts:25-50` | 2 | M | agente + **Adam** (qué flujos quiere) | sí (muestra) |
| 15 | Viáticos | Christian, Liz, personal | API | Cadena fija de dos firmas para cualquier monto (con $50 también), sin topes; el único viático real esperó 49 días en el paso 0; el aviso solo sale al crear y la escalación está en `observar` (no avisa) | `approval-policy.ts:40-43`; `hierarchical-approval.ts:14-24`; `common/escalacion/escalacion.service.ts:100-110`; prod: sin `piloto.escalacion` | 2 | S | **Adam** (topes y quién firma pequeño) | no |
| 16 | Gastos | Liz, Christian, contadora | API | Cero avisos en todo el ciclo del gasto (capturar, autorizar, rechazar, pagar) y la escalación solo los cuenta: el gasto id 1 lleva ~55 días sin que lo sepa nadie | `expenses.service.ts:133-256`; `common/escalacion/escalacion.ts:76-79`; prod: 0 avisos de gasto | 2 | S | agente (avisos) + **Adam** (a quién) | no |
| 17 | Pagos a empleados | Christian, Tere, contadora | API + apps | La nómina se hace en Excel: 0 pagos y 0 semanas cerradas. Cerrar, reabrir y registrar pago exigen `contabilidad.manage` + política «solo CEO», así que solo Christian/Getzemani pueden; Tere prepara pero no cierra, la contadora solo lee; no hay aviso de «la semana espera cierre». La app promete a Tere «registra pagos» | `API/employee-payments/control-nomina.controller.ts:87-90,190-205,240-250`; prod: `rbac.module_roles`; `AND/.../PorRol.kt:74`, `CoreMenu.kt:153-156` | 2 | M | **Adam** (proceso: quién prepara, quién firma, cuándo) | sí (aviso y tarjeta «semana por cerrar») |
| 18 | Viáticos | Christian, Liz, contabilidad | API | Los reportes suman lo **solicitado**, no lo autorizado: «aprobado» y «pagado» del análisis, por proyecto, por persona, PDF y avisos; si hubo recorte, el costo se sobrestima | `viaticos.service.ts:94-100,1264-1275` | 3 | S | agente | no |
| 19 | Viáticos | Liz, contadora | API + web | La lista sin `limit`, el Excel y el PDF se topan en 200 sin avisar (el Excel no pide rango). El Excel además da 403 a todos menos superadmin (ningún rol v2 tiene `viatics.export`) aunque `/erp/exports` lo ofrece | `viaticos.service.ts:35,802-808,1357`; `viaticos.controller.ts:245-271`; `WEB/app/(panels)/erp/exports/page.tsx:46`; `auth.service.ts:241,310,336` (solo flags viejos) | 3 | S | agente (tope y permiso) | no |
| 20 | Aprobaciones | Christian, Liz | web + API | La bandeja web cuenta como «viáticos por autorizar» **todos** los pendientes visibles (sea paso 0 o 1) y no tiene grupo de gastos (la app sí); el resumen de las 8:00 del CEO solo cuenta firmas de flujo, así que dice 0 | `WEB/lib/bandeja.ts:62-75`; `API/executive/ceo-brief.service.ts:57-72`; `AND/.../AprobacionesViewModel.kt:124-127` | 3 | M | agente | sí (tarjeta de gastos y «te toca») |
| 21 | Gastos | `administrativo`, Liz | API | El alta y la edición genérica pasan el cuerpo casi tal cual a Prisma (`& Record<string, unknown>` salta la validación; los DTO no tienen validadores): permiten fijar `journalEntryId`, `contabilidadRef`, `companyId`… | `expenses/dto/create-expense.dto.ts`, `update-expense.dto.ts`; `expenses.controller.ts:84`; `expenses.service.ts:133-137,477-489` | 3 | S | agente | no |
| 22 | Gastos | `administrativo` | API | `GET /expenses/:id` no filtra por dueño ni área; lista y análisis no filtran nada si el usuario no tiene área (hoy todos la tienen) | `expenses.controller.ts:36-48,127-152`; `expenses.service.ts:428-438,467-474` | 3 | S | agente | no |
| 23 | Viáticos | todos | API | La actividad, el proyecto y el vehículo del cuerpo no se validan contra la empresa en alta, asignación y edición (el reparto sí): el costo podría caer en la otra empresa | `viaticos.service.ts:225-236,272-280,372-379,1124-1129` | 3 | S | agente | no |
| 24 | Aprobaciones | todos | API | `POST /workflow/request` acepta cualquier tipo/id sin ver que exista, sea de la empresa o del solicitante; `decide` permite autoaprobarse; la alerta de SLA vencido le llega a **quien pidió**, no a quien debe decidir | `workflow.controller.ts:37-50`; `workflow.service.ts:93-156,278-318`; `workflow-timeout.cron.ts:56` | 3 | S | agente | no |
| 25 | Viáticos / Aprobaciones | Christian, Liz | API | Latente (depende de 13): un viático >$3,000 abre además una firma de flujo de un paso («Coordinador de operaciones»); si alguien la aprueba, el viático pasa a Aprobado sin recorrer Liz → Christian | `viaticos.service.ts:1390-1423`; `auto-approval.service.ts:75-83`; `workflow-completion.listener.ts:80-86` | 3 | S | **Adam** (¿un solo mecanismo?) | no |
| 26 | Viáticos, gastos | personal | Android + iOS | La cola sin señal descarta lo que el servidor rechaza (400, 403, 404, 409, 410, 422) y solo escribe en el log; el usuario cree que se envió y pierde su foto | `AND/.../OfflineSyncCoordinator.kt:33,122-126,227-232`; `IOS/Offline/OfflineSyncCoordinator.swift:35,54` | 3 | M | agente | sí (aviso «no se pudo enviar») |
| 27 | Nómina | Christian | API | Regla fija en el código: viáticos solicitados desde el 17-11 ya no entran a la nómina salvo por ticket (fecha escrita en el código, sin configuración ni pantalla) | `control-nomina.service.ts:897-898` | 3 | S | agente (mover a ajuste) tras decidir 7 | no |
| 28 | Horas extra | Luis, Tere, Christian | API + web | Tres caminos para decidir la misma hora extra (Pre-nómina → `overtime-approvals`, `me/horas-extra`, Control semanal) y 0 decisiones desde el 17-11 | `API/overtime/overtime-approvals.controller.ts`; `API/me/horas-extra.service.ts`; `WEB/components/prenomina/PrenominaPanel.tsx:168-243`; prod: 40 filas del 16-11 | 3 | M | **Adam** | sí (un solo lugar) |
| 29 | Nómina | Tere, Christian | web | Tres pantallas con tres fórmulas (Pre-nómina, Sugerencia, Control; además `hr/prenomina`) y Adam no ha elegido cuál manda (Control $48 mil vs Sugerencia $40 mil la semana 2–8 nov) | `WEB/app/(panels)/erp/finance/prenomina/page.tsx`, `.../hr/prenomina/page.tsx`, `.../employee-payments/page.tsx:85`; memoria `nexara-nomina-analisis-propuesta` | 3 | M | **Adam** | sí |
| 30 | Viáticos, gastos, pagos | personal | API | Las fotos y comprobantes de `/uploads/viatics`, `expenses`, `viatico-tickets` y `employee-payments` no tienen regla de visibilidad por registro: cualquier sesión de personal que tenga la ruta los abre (nombre aleatorio, probabilidad baja; los portales sí se bloquean para `employee-payments`). Los comprobantes de `registrar-pago` van en carpeta privada | `API/main.ts:539-583`; `API/common/visibilidad/visibilidad.service.ts:153-198` (solo evidencias y proyectos) | 3 | M | agente | no |
| 31 | Viáticos, gastos | Tere, contadora, Luis, `administrativo` | web + apps | Botón visible con 403: la web trata como aprobadores y asignadores a `rh`, `contabilidad`, `dir_operaciones`, `administrativo`, pero la API solo deja autorizar a `coord_admin` (paso 0) y CEO/superadmin (paso 1); la app muestra «Autorizar» y «Pagar» a todo el que tenga `viatics.manage`. En gastos, Luis ve «Nuevo» y «Autorizar» y la matriz se los niega | `WEB/lib/section-views.ts:1382-1397,1416-1431,1445-1451`; `viaticos.service.ts:926-931`; `hierarchical-approval.ts:39-46`; `AND/.../ViaticoDetalleViewModel.kt:66-75` | 4 | S | agente | no |
| 32 | Viáticos | todos | web | La pestaña inicial es «Contabilidad» (solo Aprobado/Pagado) para todos: quien acaba de pedir ve «Todavía no hay viáticos autorizados» y su solicitud parece perdida | `WEB/.../finance/viatics/page.tsx:336-339,1561-1570,1596-1602` | 4 | S | agente | sí (pestaña por rol) |
| 33 | Viáticos | Christian, Liz | API + web | Christian puede firmar el paso 0 pero el viático sigue «Pendiente» esperando **su** segunda firma sin decirlo; un viático que él mismo asigna nace con dos firmas pendientes suyas; cuando Liz asigna, recibe «X solicitó un viático» de su propia asignación | `viaticos.service.ts:927,1006-1010,401-417,438-457` | 4 | S | agente + **Adam** (¿autoaprobar lo que asigna dirección?) | no |
| 34 | Viáticos | personal | web + apps | El solicitante no ve en qué paso está («con Liz», «con Christian», «esperando pago»): ambos pasos son estatus «Pendiente»; solo la Mesa de Liz lo dice | `viaticos.service.ts:1006-1010`; `gestion-viaticos.service.ts:322-326` | 4 | S | agente | sí (etiqueta) |
| 35 | Viáticos, gastos, aprobaciones | Christian, Liz | web + apps | Todo es de uno en uno: no hay aprobar/pagar en lote para viáticos ni gastos (la app solo tiene lote de evidencias, tope 50) | `WEB/app/(panels)/erp/approvals/page.tsx:249-260`; `AND/.../BandejaRules.kt:19-31` | 4 | M | agente | sí |
| 36 | Viáticos, gastos, aprobaciones | personal | API + web | Rechazar no pide motivo y el aviso de rechazo de viático no lo lleva; gastos no avisan; el rechazo de un flujo sí lo lleva | `notification-hierarchy.service.ts:1916-1950`; `expenses.service.ts:337-340`; `WEB/.../approvals/page.tsx` | 4 | S | agente | sí (motivo obligatorio) |
| 37 | Viáticos | Liz, Christian | Android + iOS | Faltan en el teléfono: asignar en lote (cuadrilla del lunes), la Mesa de Liz, «Por facturar», OCR de ticket, análisis | sin coincidencias de `assign/lote`, `gestion-viaticos` en `AND/` e `IOS/` | 4 | L | agente tras 10–11 | sí |
| 38 | Gastos | Liz, contadora | API + web | El gasto no guarda proveedor, CFDI recibido, IVA ni forma de pago; las categorías son fijas e incluyen «Nómina» e «Impuestos» (podrían saltarse el control de nómina); cuelga de una actividad «Finalizada» interna (`SYS-ADMIN-GASTOS`, id 103) que se mezcla con las actividades | `API/prisma/schema.prisma:1966-1999`; `expenses.service.ts:21-31,104-131`; prod: actividad 103 | 4 | M | **Adam** (campos y categorías) | sí |
| 39 | Gastos | Liz | API | «Recurrente» es solo una marca: nada genera el gasto del mes siguiente (renta, servicios) | `expenses.service.ts` (campo `esRecurrente` solo se guarda); sin cron | 4 | M | agente tras 5 | sí |
| 40 | Aprobaciones | Arquitecto, enc. soporte | web | Revisan evidencias de su gente pero la matriz les niega `/erp/approvals` en web; la app lo parcha con una excepción | matriz `GET /erp/approvals` (`url-matrix.ts`); `AND/.../CoreMenu.kt:159-164` | 4 | S | agente | no |
| 41 | Pagos a empleados | personal | web + apps | No hay «mi pago de la semana»/recibo para el empleado ni anticipos de sueldo o préstamos con saldo y descuento programado (solo la incidencia «PRÉSTAMO», que se aplica como descuento) | `API/hr/incidencias/incidencias-personal.service.ts:19,22`; sin coincidencias de recibo/anticipo en `WEB`, `AND`, `IOS` | 4 | L | **Adam** (si lo quiere) | sí |
| 42 | Aprobaciones | Christian | API + web | No hay delegación ni suplente: si Christian viaja o Liz está ausente, nada lo puede cubrir sin darle superadmin | `hierarchical-approval.ts`; `workflow.service.ts:278-313` | 4 | M | **Adam** | sí |
| 43 | Viáticos | Liz | web | El viático semanal de la cuadrilla guarda su periodo solo como texto en el motivo (no hay fechas, plantilla ni repetición semanal); sin topes por categoría o día, sin kilometraje, sin pre-aprobación de viaje, y el saldo en contra no se cobra ni se descuenta | `viaticos.service.ts:593-619`; `viatico-reparto.ts` (liquidación solo informa) | 4 | L | **Adam** | sí |
| 44 | Aprobaciones | todos | web | La prioridad Alta/Media/Baja es el avance dentro de la cadena, no urgencia, monto ni antigüedad | `WEB/app/(panels)/erp/approvals/page.tsx:60-68` | 5 | S | agente | sí (orden por antigüedad e importe) |
| 45 | Aprobaciones | todos | API | El tipo de aviso `WORKFLOW_PENDING` se reutiliza para 550 avisos que no son firmas; `WORKFLOW_ESCALATION` también (evidencias) | prod: `notifications` por tipo/entidad | 5 | S | agente | no |
| 46 | Viáticos | — | web | Código muerto: `ViaticRequestForm.tsx` sin importar; estatus fantasma «Aprobado_Coordinador» en la web y «Cancelado» en una consulta que nada produce | `WEB/components/ViaticRequestForm.tsx`; `WEB/.../viatics/page.tsx:122`; `control-nomina.service.ts` (hospedaje) | 5 | S | agente | no |
| 47 | Gastos, pagos, aprobaciones | personal | web + apps | «Deshacer» de 5 s solo cubre actividades y viáticos; no gastos, pagos ni aprobaciones | memoria `nexara-deshacer-5s` | 5 | M | agente | sí (aviso) |

---

## 8. Lo que sí está bien (verificado, no rehacer)

- Viáticos: reparto entre actividades con cuadre al centavo y prueba (`viatico-reparto.ts`), reclamo condicionado contra doble toque en autorizar y pagar (`updateMany` con el estatus leído), historial antes→después, «Deshacer» de 5 s con avisos diferidos, `montoAprobado` que nunca sube sobre lo solicitado, `comprobar` con tope del doble, cola sin señal para pedir con foto.
- Web de estos módulos: sin `catch` vacíos (búsqueda en `finance/`, `approvals/`, `gestion-viaticos/`, `components/{finance,approvals,prenomina}`: 0); estados de cargando, vacío y error con reintento; la lista de viáticos avisa cuando llega justo a 200 (`truncated`).
- Nómina: alcance por rol y por persona (contadora en modo «totales»), política de módulo por empresa que no deja a la contadora ni a RH fuera por error, comprobantes de pago en carpeta privada (`nomina-comprobantes`), pago registrado con parcialidades y comprobante, cerrar semana con motivo para reabrir, semana en día de México.
- Permisos de pagos: las salidas de dinero de nómina no se abren a otros roles (matriz y política coinciden).
- Archivos: `/uploads` exige sesión viva y bloquea portales en `employee-payments`.
- Paridad: viáticos, gastos, aprobaciones y pagos existen en las dos apps con reglas propias y pruebas (`BandejaRules`, `GastosRules`, `PagosRules`).

---

## 9. Comparación con un producto líder (Expensify/Zoho Expense/Concur para gasto; CONTPAQi Nóminas/Runa/Worky para nómina)

Microfunciones que ellos traen y aquí faltan o están a medias:

- **Anticipo + comprobación + reembolso** como tres estados con plazo (por ejemplo 10 días hábiles para comprobar) y recordatorio automático; hoy solo hay estatus y un monto «comprobado».
- **Captura de ticket con OCR y liga al CFDI recibido** (SAT) en un toque; aquí el OCR está en la API y nadie lo llama; el gasto no liga CFDI.
- **Políticas de gasto** (tope por categoría, por día, por persona, kilometraje, per diem, pre-aprobación de viaje) y **reglas de aprobación por monto/categoría** editables sin programador.
- **Aprobación en lote, delegación por ausencia y recordatorios escalonados** (el motor de escalación existe pero está en `observar`).
- **«Qué falta de mi parte»** para el solicitante (con quién está, desde cuándo, motivo de rechazo en el aviso).
- **Reembolso por nómina o transferencia con archivo bancario** y conciliación con el estado de cuenta; aquí «marcar pagado» es un botón.
- **Tarjeta o fondo fijo** (caja chica) con arqueo; no existe.
- Nómina: **recibo/CFDI de nómina por persona**, anticipos y préstamos con saldo, horas extra dobles y triples según la LFT, vacaciones y festivos en el cálculo (hoy festivos sí), cierre con aprobación y bloqueo, y envío del recibo por correo/app.
- Aprobaciones: una **bandeja que dice «te toca a ti»**, importe total por firmar, filtros por tipo, y firma desde el teléfono con lote.

---

## 10. Qué necesita una muestra visual para Adam (pantallas nuevas o rediseños)

1. **«Pedir viático» en dos modos** (Pedir dinero antes / Reembolsar lo que gasté) con el estado visible «con Liz → con Christian → pagado» (brechas 10, 33, 34). Web, Android e iOS.
2. **Subir ticket** con cámara y lectura automática, y «Mis tickets» con estados (brecha 11). Es la pieza que hace que funcione la regla del 17-11.
3. **Bandeja de Christian**: «Para firmar hoy» con total en pesos, tarjetas por tipo (viáticos, gastos, horas extra, descuentos, firmas), botón de lote, y «te toca / le toca a Liz» (brechas 20, 35, 44).
4. **Mesa de Liz en el teléfono** (brecha 37): tickets por revisar, viáticos por mandar a Christian, asignar a la cuadrilla.
5. **Configurador de flujos y topes** solo para dirección: quién firma, desde qué monto, suplente (brechas 5, 13, 14, 15, 42).
6. **Semana de nómina**: tarjeta «semana por cerrar» y una sola pantalla de nómina en lugar de tres (brechas 17, 28, 29).
7. **Gasto con proveedor, CFDI, forma de pago y «recurrente real»** (brechas 38, 39).
8. **Mi pago de la semana** para el empleado, si Adam lo quiere (brecha 41).

## 11. Qué es arreglo puro sin cambio visible (se puede hacer ya, previa autorización por ser dinero)

Brechas 1 (recorte de Liz), 2 (bloquear edición de lo aprobado/pagado), 4 (no borrar gasto pagado), 9 (Liz ve todos los viáticos), 18 (reportes con lo autorizado), 19 (tope de 200 y permiso de Excel), 21 y 22 (validar gastos), 23 (validar empresa), 24 (validar flujo), 27 (mover el corte del 17-11 a configuración), 30 (regla por registro de archivos), 31 (esconder botones sin permiso), 40 (matriz de arquitecto), 45 y 46 (limpieza). Con pruebas en cada una y verificación con Postgres desechable.

---

## 12. Decisiones que necesito de Adam (una línea cada una, con mi recomendación)

1. **¿Anticipo, reembolso o los dos?** Recomiendo los dos con estados claros: pedir anticipo (Liz → Christian, con tope) y reembolso por ticket (Liz aprueba el ticket, entra a la nómina). Define 10, 11, 7 y 27.
2. **¿Quién marca «pagado» un viático y un gasto?** Recomiendo solo Christian o la contadora, no los coordinadores de operaciones ni Luis (brecha 3).
3. **Topes por monto**: desde qué cantidad firma Christian y qué puede resolver Liz sola (brechas 5 y 15). Recomiendo que Christian vea solo lo que pasa de un monto que él fije y reciba un resumen semanal del resto.
4. **¿Un viático «suelto» sin actividad?** Recomiendo permitirlo y cargarlo a un proyecto interno («Sin actividad»), porque el campo lo pide así (brecha 12).
5. **Horas extra: ¿quién decide?** Recomiendo solo el jefe directo (Luis) y dirección, como decidió el 29-10, y que Tere solo vea (brecha 6).
6. **Regla de nómina**: extras dobles/triples según la LFT 2026, día = semana ÷ 7 ya aprobado, y cuál de las tres pantallas manda. Recomiendo Control semanal como única y retirar las otras dos cuando la contadora valide una semana en paralelo con su Excel (brechas 8, 28, 29).
7. **Flujos de firma (workflow)**: quién es el aprobador de cada paso (OC, descuento de cotización, proyecto >$500 mil, cierre de actividad), o apagar el motor y dejar solo las cadenas por módulo. Recomiendo apagarlo hasta que haya quién firme y montar solo lo que ya sirve (brecha 13).
8. **¿Segunda firma de Christian en gastos?** Recomiendo sí por encima de un monto y siempre para categorías «Nómina» e «Impuestos» o cambiarlas (brechas 5 y 38).
9. **Delegación**: ¿un suplente para Christian? (brecha 42).
10. **¿Quiere «mi pago de la semana» y anticipos de sueldo?** (brecha 41).

---

## 13. Riesgos y no comprobado

- **No corrí la web ni las apps**: los estados visuales y el aspecto «de juguete» no los vi; iOS no compila en esta máquina. Los permisos son los de la matriz y de `@RBAC` leídos y ejecutados con `checkUrlAccess`, no pruebas HTTP reales con cada cuenta (no tengo sesión y no escribo en producción).
- **Hipótesis a confirmar con prueba:** brecha 7 (doble salida de dinero: viático Pagado y ticket Aprobado) y brecha 6 (si RH realmente puede aprobar extras de todos: el código de `equipo-alcance.ts:71` lo dice, falta un spec que lo pruebe). En producción no hay datos para medirlas.
- **El filtro por área (brecha 9)** lo leí en `buildListWhere` y verifiqué las áreas de las personas; no probé el listado real con la cuenta de Liz.
- **Las cuentas de dirección** (Christian id 1, Getzemani id 70) son superadmin por correo (`API/common/platform-accounts.ts`); por eso todo «funciona» para ellas y los 403 solo los ven los demás. Probar siempre con una cuenta que no sea superadmin.
- **OCR de tickets** depende de la llave de la puerta IA, que se renovó el 28-11 y podría vencer hacia el 28-12 (memoria `puerta-ia-llave-revocada-2026-11-21`); al montar la pantalla del ticket debe tener captura a mano de respaldo.
- **No medí** cuántas horas extra reales hubo desde el 17-11 (puede que nadie las haya generado); la cifra 0 de decisiones no prueba que se haya incumplido nada.
- **La cola de gastos sin señal** no la revisé (solo vi que viáticos sí se encolan); el comentario de `GastosRepository.kt:68` dice que también.
- El menú por persona (`moduleAccess`) está vacío para todos los consultados; usé el rol.
- Las tablas de datos personales (sueldos, nombres) no se consultaron ni se copian aquí.
- Archivos desechables que dejé fuera del repo: `dinero-auditoria/` en el scratchpad de la sesión (script de la matriz y las rutas probadas). No se tocó código, base ni producción.
