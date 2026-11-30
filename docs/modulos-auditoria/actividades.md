# Auditoría: Actividades, Evidencias, Revisión y Geocerca (NEXARA Core)

Fecha: 29-11-2026 · Auditor: Claude Code (solo lectura) · Commit base: `751302280` (main).
Alcance: web (`apps/web`), API (`apps/api/src/activities`, `me/`, `notifications/`), Android e iOS.
Producción medida en solo lectura con `nxsql.sh` (consultas abajo). Ids de personas, nunca nombres de empleados salvo Christian, Luis y Getzemani.

Las apps Android e iOS las leyó un subagente con preguntas fijas; yo comprobé a mano las citas que uso en las filas 1, 5, 6, 8 y 9 y descarté una afirmación que no se sostuvo (ver «Descartado»). Lo demás de móvil está marcado «por lectura» y no se probó en emulador.

## 1. Veredicto (3 frases por módulo)

**Actividades.** Se usa a diario y funciona, pero casi todo es «cada quien registra su propio día»: 677 de 804 las crea la misma persona que las hace, solo 8 tienen más de una persona, 0 reasignaciones, 0 herramientas, 0 incidencias. Lo más grave es que 81 % son «tarea» sin cliente ni proyecto por diseño (no se puede saber cuánto trabajo va a cada cliente), y que no existe una lista de actividades con búsqueda y filtros (todo redirige a la pizarra, que solo busca personas). Lo más barato: los cortes silenciosos (Excel a 200, PDF a 500, cubos del flujo a 200) y la fila de usuario completa que viaja en cada actividad.

**Evidencias.** El flujo (entrada, fotos, hoja, salida, campos, sin señal) está completo en web, Android e iOS y tiene muchas pruebas; 701 de 817 llegaron a COMPLETED (696 aprobadas y 5 por revisar). El riesgo serio está en el reenvío sin señal: si el servidor rechaza una foto encolada (por ejemplo salida fuera de 500 m) la app la tira sin avisar. Lo más barato: el aviso de «ubicación simulada» se guarda pero nadie lo muestra al revisor, y la foto de galería se sella con la hora y el GPS del momento de adjuntar.

**Revisión.** La cadena de quién revisa a quién está bien hecha en el servidor (`reglaDeRevision`, cola, lote, escalación a 24 h hábiles). Pero la revisión ya no discrimina: desde el 17-11 Luis aprobó 228 de 228 (0 devueltas, 94 % con 5 estrellas, notas casi iguales), y el lote trae una nota precargada. Hay además dos endpoints viejos que aprueban sin cadena, sin estrellas y sin impedir autoaprobarse, y la «Finalizada» se puede poner a mano saltando la revisión.

**Geocerca.** La detección, el aviso y la justificación con foto funcionan en las tres plataformas, pero el ciclo no se cierra: 165 de 165 alertas abiertas son de actividades ya cerradas, nadie revisa las justificaciones (5 letras bastan para apagar la regla de salida) y el supervisor solo ve las alertas abriendo actividad por actividad. 27 % de las alertas vienen de Entrega, Recolección y Comercial, donde moverse es el trabajo, y se mandan a 4-6 personas; Getzemani leyó 0 de 138. Lo más barato: no alertar en los tipos que ya están exentos de «misma ubicación» (`misma-ubicacion.ts`).

## 2. Uso real en producción (29-11-2026)

Todas con `bash nxsql.sh "<sql>"`. Tablas entre comillas dobles cuando llevan mayúsculas.

| Medida | Resultado | Consulta (resumen) |
|---|---|---|
| Actividades vivas | 804 (808 con 4 borradas): Finalizada 716, No cumplida 64, Cancelada 18, Por Validar 5, En Proceso 1 | `select estatus,count(*) from "Activity" where "deletedAt" is null group by 1` |
| Por tipo (`coreKind`) | tarea 651 (81 %), comercial 94, proyecto 28, administrativa 23, servicio 7, obra 1 | `group by "coreKind"` |
| Ligadas | 103 con cliente, 32 con proyecto, 9 con cotización, 0 con hito. Las 651 tareas: 651 sin cliente ni proyecto (169 son de campo: instalación, cableado, mantenimiento, correctivo, levantamiento, preparación, obra) | `count(*) filter (where "clientId" is null and "projectId" is null)` por `coreKind='tarea'` |
| Comercial | 40 de 94 sin cliente; 92 de 94 sin proyecto | idem con `coreKind='comercial'` |
| Quién las crea | 677 autoasignadas, 127 asignadas por otro (Luis id 7 creó 138, 64 son suyas). 8 actividades con más de una persona; 3 «despacho» | `"creadoPorId"="responsableId"`; `activity_assignees` |
| Funciones sin uso | `activity_reassignments` 0, `activity_tool_requirements` 0, `activity_tool_checks` 0, `activity_incidents` 0, `activity_recommendations` 0, `activity_peer_requests` 0, `client_activity_feedback` 0, `activity_attachments` 7, `activity_trayectos` 1 | conteo por tabla |
| Volumen semanal | 62 a 139 actividades nuevas por semana desde 28-09; 16 a 29 evidencias enviadas por día laboral | `date_trunc('week',"fechaAsignacion")` |
| Evidencias | 817 filas; 696 COMPLETED y aprobadas, 5 COMPLETED pendientes (todas de Luis, 23 al 27-11); 95 PENDING en total pero 90 son filas a medias de actividades No cumplida/Cancelada (57 sin foto de entrada) | `activity_evidences` por `status,"reviewStatus"` |
| Con contenido | 711 con datos de hoja, 678 con fotos, 6 con PDF; 116 campos propios en 81 actividades; 167 fotos de campo | `serviceSheetData`, `array_length("evidencePhotos",1)` |
| Ubicación simulada | 1 entrada y 1 salida marcadas | `"entryMockLocation"`, `"exitMockLocation"` |
| Tabla vieja `Evidence` | 0 filas (la usan el export «Evidencias» y la compuerta de «Finalizada») | `select count(*) from "Evidence"` |
| Revisiones | 725: 722 aprobadas, 3 devueltas (5-10-2026 a 14-10-2026, las 3 de Christian) | `activity_evidence_reviews` |
| Estrellas | 5★ 621, 4★ 41, 3★ 32, 2★ 13, sin estrella 18 | `group by score` |
| Aprobaciones masivas | 2 ráfagas de Christian: 90 el 30-10 y 129 el 16-11 (nota «Aprobada en bloque por dirección…»): 219 de 725 (30 %). Más 8 «cerradas por dirección con 2 estrellas» sin revisor | `group by "reviewerId", date_trunc('minute',…) having count(*)>=5` |
| Desde el 17-11 | Luis 228 (214 con 5★, 14 con 4★, 0 devueltas, mediana 0.2 h, promedio 5.4 h); Christian 3; 8 del sistema. Notas repetidas: «Se validan evidencias correctas» 122, «Se validan evidencias» 28, «Se revisan evidencias correctas» 14 | `where "createdAt" > '2026-11-16 23:30'` |
| Revisores asignados | `revisores_evidencia`: 10 filas, todas hacia Luis, creadas el 16-11-2026 23:40 | `select * from revisores_evidencia` |
| Geocerca | 277 alertas en 185 actividades; 112 JUSTIFICADA (26 con foto), 165 ABIERTA; 107 de esas con `returnedAt`, 58 sin regreso. Las 165 abiertas son de actividades ya cerradas (107 Finalizada, 29 Cancelada, 29 No cumplida) | `activity_geofence_alerts` join `"Activity"` |
| Por tipo de actividad | Entrega 55 (24 abiertas, promedio 26.7 km), Preparación de equipo 22, Reporte/documentación 22, Levantamiento 18, Comercial 11, Recolección 9. 75 de 277 (27 %) en tipos exentos de «misma ubicación» (comercial, entrega, recolección, compra) | ver nota 3 abajo |
| Distancia | 128 alertas a más de 10 km, 15 a más de 50 km (máx. 120.9 km); 30 fuera de 07:00-18:00 | `maxDistanceM`, hora de México |
| Quién genera | ids 58 y 57: 94 de 277 (80 de las 165 abiertas); id 40: 29; id 66: 25 | `group by "userId"` |
| Justificar | mediana 50 min, promedio 444 min; textos más repetidos: «Movimiento en el sitio», «Traslado», «Regreso de hora de comida» | `justifiedAt - detectedAt` |
| Avisos fuera de zona | En los últimos 14 días: 141 a cada uno de los ids 1, 7 y 35 (Tester de plataforma), 138 al id 70 (puesto Dirección General), 69 al id 8, 29 al id 39. Leídas, histórico completo: id 1 398/398, id 7 151/159, id 8 88/159, id 70 0/138, id 35 0/407 | `notifications where type='ACTIVITY_OUT_OF_ZONE'` |
| Quién puede revisar | 11 personas activas con `evidences.review`: ceo 5, arquitecto 2, coord_operaciones 2, coord_admin 1, dir_operaciones 1 | `"User"."roleKey" in (…)` y `auth.service.ts:635-641` |

Nota 1. El «~148 h de demora de Christian» del documento `MODULOS-AUDITORIA-2026-11.md` viene de las dos aprobaciones masivas sobre actividades viejas. Desde el 17-11 la demora real es la de Luis (mediana 12 min) y la cola está limpia salvo 5 de Luis, que le tocan a Christian y llevan de 2 a 6 días.
Nota 2. Esas 5 de Luis son el único caso en que la revisión se estanca: Luis no tiene revisor alterno y Christian hizo 3 revisiones en 12 días.
Nota 3. Se cuenta con `coreKind not in ('servicio','proyecto','obra','tarea') or lower(translate("ticketTypeCustom",'óÓ','oO')) in ('entrega','recoleccion','compra','compra de material')`.

## 3. Por perfil: qué puede hacer hoy

| Perfil | Web | Android | iOS |
|---|---|---|---|
| Christian (dueño) y Getzemani (dirección) | Pizarra del equipo con rango, búsqueda por persona, 4 vistas (`mias`, `equipo`, `asignadas`, `revision`) y cola de revisión con lote. No ejecutan actividades (Mis actividades no aplica a dirección). Evidencia por actividad con alertas de zona | Pizarra y «En espera de revisión» (30 máximo, resto «en la web»); lote en Aprobaciones (5 visibles, ≤ 50 por lote) | Igual; Aprobaciones muestra 5 sin forma de abrir el resto |
| Luis (dir_operaciones) | Todo lo anterior más crear y asignar con `OpsActivityForm` (periodo multi-día, evidencia por campos, herramientas a llevar, equipo, despacho). Revisa y aprueba en lote | Crea y asigna desde la ficha de cada persona; sin periodo multi-día, sin campos de evidencia ni herramientas, sin sucursal | Igual que Android; además solo corta cliente en servicio y comercial |
| Liz (coord_admin) | Ve las actividades que su alcance permite; el permiso `evidences.review` la hace «revisa todo» aunque no sea su tarea | Igual | Igual |
| Tere (rh) | No hace actividades; sin acciones en este grupo | n/a | n/a |
| Iván (almacén) | No hay flujo de actividad ligado a almacén en este grupo (herramientas a llevar existe y tiene 0 usos) | n/a | n/a |
| Personal de campo | Mis actividades, iniciar, evidencia, justificar zona. Sin lista con búsqueda | Evidencia completa, sin señal encolada, aviso «Sin conexión: se enviará solo» | Igual; sin `EvidenciaLibreCola` (fotos libres tras reinicio sin red) |

## 4. Tabla de brechas

Impacto: 1 crítico, 2 bloqueante, 3 silencioso, 4 fricción, 5 pulido. Esfuerzo: S < 2 h, M medio día, L 1-2 días, XL más. Ordenadas por impacto y luego esfuerzo. «Por lectura» = leído en código, no probado en dispositivo.

| # | Módulo | Perfil | Plataforma | Brecha | Evidencia | Imp | Esf | Decide | ¿Cambia lo visual? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Evidencias | Personal de campo | Android, iOS | Una foto o paso encolado sin señal se tira en silencio si al reenviarse el servidor contesta 400/403/404/409/410/422 (o tras 8 intentos). Ejemplo real: foto de salida fuera de 500 m da 400 y el flujo local ya dijo «completado». Android solo escribe un `Log.w`; iOS avisa únicamente en la pantalla Historial | Android `data/offline/OfflineSyncCoordinator.kt:32-33,122-132`; API `activity-geofence.service.ts:118-130`; iOS `Offline/OfflineSyncCoordinator.swift:30-31,106-124` y `UI/Core/Historial/HistorialView.swift:84` (por lectura; Android verificado a mano). Cuántas se han perdido: no medible (no hay registro) | 1 | M | agente | Sí, pequeño: aviso visible y estado «sin enviar» en la actividad |
| 2 | Actividades | Todos | API (llega a web y apps) | `GET activities/:id` y las listas incluyen `creador: true, responsable: true`: la fila `User` completa viaja a quien abre una actividad (último acceso: IP y equipo, intentos fallidos, bloqueo, MFA, módulos, contrato). `strip-secrets` solo quita hash y secreto MFA | `activities.service.ts:457,552,574,601,685`; `common/security/strip-secrets.interceptor.ts:9-20`; columnas `User` por `information_schema` | 1 | S | agente | No |
| 3 | Revisión | Revisores (11 personas) | API | `POST activity-evidence/:id/approve` y `/reject` aprueban cualquier evidencia de la empresa: sin cadena de mando, sin impedir autoaprobarse, estrellas opcionales y nota por omisión «Sin observaciones». Ningún cliente los llama (solo `EvidenceReviewModal.tsx`, que nadie importa) | `activity-evidence.controller.ts:477-537`; `activity-evidence.service.ts:1769-1854` (no compara `reviewerId` con `userId`; `recordReview` línea 2014); permisos `auth.service.ts:635-641` (6 roles); 0 autorevisiones en producción | 2 | S | agente (quitar o pasar por `revisarUnaEvidencia`) | No |
| 4 | Actividades / Revisión | Luis, Liz y quien gestione; responsable | Web, iOS (usa `/execute`) | «Finalizada» y «Por Validar» se eligen a mano en el detalle. La compuerta mira la tabla vieja `Evidence` (0 filas): sin campos propios siempre contesta «faltan evidencias mínimas: foto de llegada» aunque existan en `activity_evidences` (error falso). Con campos propios completos (81 actividades) pasa y queda Finalizada sin revisión ni estrellas. Hoy 1 de 716 sin revisión (id 103), o sea no se ha abusado | `activities.service.ts:1526-1582`; `actividades/[id]/page.tsx:65-73,207`; `activities.controller.ts:395-422`; iOS `ActivityCoreDetailView.swift:1409`; regla «Finalizada solo al aprobar» en `finalizeIfAllApproved` (`activity-evidence.service.ts:2050-2080`) | 2 | M | agente (medir contra `activity_evidences`; quitar «Finalizada» del selector) | Sí, pequeño (el selector pierde una opción) |
| 5 | Revisión | Revisores | Android, iOS | Sin señal, `…/revision` y `revisiones/aprobar-lote` se encolan; la respuesta 202 `{queued:true}` se lee como lista vacía. Android: «Aprobaste la evidencia…» y el panel dice «Nadie en el equipo todavía»; el lote dice «No había nada que aprobar». iOS: el lote no usa `requireOnline` (la revisión individual sí) y muestra lo mismo | Android `data/api/CoreActivitiesApi.kt:544-554`, `ui/console/activities/TeamEvidenceSection.kt:257-259,907-925`, `ui/console/aprobaciones/BandejaRules.kt:55`; lista de rutas solo en línea sin `revision` ni `aprobar-lote` en `OfflineHttpInterceptor.kt:129-181`; iOS `Data/PizarraModels.swift:116-126`, `Aprobaciones/BandejaRules.swift:54` (por lectura) | 3 | S | agente | No |
| 6 | Actividades | Christian, Luis | Web (Exportes), API | Excel «Actividades y órdenes de trabajo» sin rango corta a las 200 más recientes de 804 y no lo dice; el PDF corta a 500, imprime «Total» = filas leídas y cuenta «No cumplida» y «Cancelada» como «abiertas». El Excel «Evidencias» lee la tabla vieja y baja vacío | `activities.service.ts:76,481-486,595-620,1211-1225,1238-1240`; `activities.controller.ts:79-90`; `exports/page.tsx:96-116`; `evidences.service.ts:85-221`; `select count(*) from "Evidence"` = 0 | 3 | S | agente | No |
| 7 | Geocerca | Christian, Luis, Getzemani | API | La alerta no mira el tipo de actividad: 75 de 277 (27 %) vienen de Comercial, Entrega y Recolección, donde moverse es el trabajo (la regla de la foto de salida ya los exime). Cada alerta genera avisos a 4-6 personas (jefes, responsable, creador, encargados, cuentas ceo): Getzemani 0/138 leídas, la cuenta de prueba 0/407. 128 alertas a más de 10 km, 30 fuera de horario | `activity-geofence.service.ts:136-159` (sin llamar a `exigeMismaUbicacion`); `misma-ubicacion.ts:14-22,45-52`; `notification-hierarchy.service.ts:435-499` (`dedupeSeconds: 0`) | 3 | S | Adam (¿alertar en Entrega y Comercial? ¿a Getzemani y a cuentas de prueba?) | No |
| 8 | Geocerca | Todos | API | Las alertas no se cierran al terminar la actividad: solo se mide mientras está abierta y `returnedAt` solo se pone al volver dentro del radio. Resultado: 165 ABIERTA, todas en actividades ya cerradas, 58 sin regreso. Tampoco hay recordatorio al que no justificó | `activity-geofence.service.ts:140-148,161-196`; ningún `@Cron` de geocerca (`grep @Cron activities/geofence` vacío); consulta alertas × estatus | 3 | S | agente (cerrar al finalizar/cancelar/no cumplida; recordatorio una vez) | No |
| 9 | Actividades | Todos | Android, iOS | Errores que se pintan como «vacío» o hacen desaparecer botones: «Asignadas por mí» y «En espera de revisión» (`getOrDefault(emptyList())`, `try?`), historial «Sin historial todavía», acciones de cancelar/reasignar/reprogramar que desaparecen, proyectos «No hay proyectos activos», clientes «No tienes clientes de este padrón» | Android `ActividadesScreen.kt:187-191`, `BoardPersonScreen.kt:103-104,305-306`, `ActivitySuperiorActions.kt:84`, `ActivityDetailScreen.kt:239-240`, `AprobacionesViewModel.kt:121-123`; iOS `ActividadesHomeView.swift:173-174,965`, `ActivityCoreDetailView.swift:382,1085`, `CoreAssignActivityView.swift:349-351`, `CoreActivityFormView.swift:998`, `Aprobaciones/AprobacionesView.swift:95,106` (Android línea 187-191 e iOS 174 verificadas a mano) | 3 | M | agente | Sí, pequeño: franja «No se pudo cargar. Reintentar» |
| 10 | Actividades / Revisión | Luis, Christian | Web, API | Cortes silenciosos: cubos del flujo muestran «N actividades» pero cortan a 200 (noviembre ya tiene 372 finalizadas); `pendingReviews` toma 500 sin `orderBy` y filtra después; `dispatch-board` ordena prioridad en texto y corta a 500; `GET activities` 200 | `me/team-board.service.ts:499,546,588`; `flujo/[bucket]/page.tsx:224-226`; `my-activities.service.ts:994-1036`; `activities.service.ts:881-903`; consulta 372 finalizadas en noviembre | 3 | S | agente | No |
| 11 | Revisión | Luis, Christian | Web, Android, iOS | La revisión ya no distingue: 228 de 228 aprobadas desde el 17-11, 0 devueltas, 214 con 5★, notas casi idénticas; las estrellas sin variación quitan valor al KPI calibrado por revisor. El lote precarga «Revisado en lote: todo correcto.» y sirve una sola nota y una sola calificación para todas | `EnEsperaRevisionView.tsx:55,81-120`; `my-activities.service.ts:855-916`; consultas de §2 | 3 | M | Adam (qué se revisa: muestra, lista de verificación, nota obligatoria distinta, estrellas con criterio) | Sí: lista de verificación en el panel de revisión |
| 12 | Geocerca | Luis, Christian | Web, API, apps | Justificar con 5 letras apaga la exigencia de misma ubicación para la foto de salida y nadie acepta ni objeta la justificación (el modelo solo tiene ABIERTA/JUSTIFICADA). 112 justificadas, muchas «Movimiento en el sitio» o «Traslado» | `geocerca.ts:49-52`; `activity-geofence.service.ts:105-126,252-289`; modelo `activity_geofence_alerts` sin campos de revisión | 3 | M | Adam | Sí: botones «Aceptar» y «Objetar» en la tarjeta |
| 13 | Geocerca | Luis, Christian | Web, Android, iOS | El supervisor solo ve las salidas de zona abriendo cada actividad (chip por persona en la revisión). No hay lista del equipo, ni filtro «sin justificar», ni conteo en la pizarra. `GET :activityId/geocerca` usa el id de quien consulta, o sea un superior ve su propia geocerca | `activity-evidence.controller.ts:379-383`; `my-activities.service.ts:704-714`; `EquipoEvidencias.tsx:650-672,1008,1150`; Android `TeamEvidenceSection.kt:538-547`; iOS `TeamEvidenceView.swift:189-203,1160-1165` | 3 | L | agente (API) + Adam (pantalla) | Sí: vista nueva «Salidas de zona» |
| 14 | Actividades | Luis, Christian | Web, API, apps | 81 % son «tarea» sin cliente ni proyecto por diseño («Del día, sin proyecto ni cliente»), también las 169 de campo. Solo 32 con proyecto, 9 con cotización, 0 con hito; comercial: 40 de 94 sin cliente. No se puede costear tiempo por cliente ni ligar a cotización | `web/lib/activity-kinds.ts:60`; consultas de §2; `docs` regla «todo ligado a actividades» (encargo) | 3 | M | Adam (regla del tipo) | Sí: selector opcional de cliente/proyecto en tarea de campo |
| 15 | Actividades | Todos | Web, Android, iOS | No hay lista de actividades con búsqueda por folio/título/cliente, filtros (estatus, tipo, persona, cliente, proyecto), orden ni exportar. `/erp/actividades`, `/erp/mis-actividades`, `/erp/activities/*` redirigen a la pizarra, que busca solo «persona o puesto». En apps no existe búsqueda de actividades (el `query` del ViewModel Android no se usa) | `actividades/page.tsx`, `mis-actividades/page.tsx`, `actividades/tareas/page.tsx` (redirects); `pizarra/page.tsx:505-508`; Android `ActivitiesViewModel.kt:23-24` (sin referencias); iOS sin `searchable` | 4 | L | Adam (muestra) | Sí: pantalla nueva |
| 16 | Revisión | Luis, Christian | Web | Luis no tiene revisor alterno y la tabla `revisores_evidencia` no tiene pantalla ni endpoint: solo se llena con script (10 filas, 16-11). Las 5 evidencias de Luis llevan de 2 a 6 días esperando a Christian | `me/revision-evidencias.ts:154-178` (único lector); `grep revisorEvidencia` sin controlador; consulta de revisiones desde el 17-11 | 4 | M | Adam (quién suple a Luis) | Sí, pequeño |
| 17 | Actividades | Luis, personal | API | La edición simultánea no actúa en `Activity`: la tabla no tiene `updatedAt` y el servicio lo dice en un comentario. Dos personas editando la misma actividad se pisan sin aviso aunque la web ya manda `versionEsperada` | `activities.service.ts:1412-1426`; modelo `Activity` sin `updatedAt` | 4 | M | agente (migración con hora exacta) | No |
| 18 | Evidencias | Personal de campo | Android, iOS | La foto de galería se sella con hora y GPS del momento de adjuntar, sin marca de que no es de cámara. `mockLocation` solo viaja en entrada y salida (no en fotos de campo, libres ni justificación) y ninguna pantalla lo muestra al revisor: `teamEvidence` no lo selecciona. Con cámara negada solo hay texto, sin botón a Ajustes | Android `EvidenceCaptureFlow.kt:673-688,1329`, `LiveCameraCapture.kt:302-314`; iOS `EvidenceCaptureFlowView.swift:1221,1264-1272,1607-1626`, `LiveCameraView.swift:64-79`; API `activity-evidence.service.ts:736,1176`; `my-activities.service.ts:590-618` | 4 | M | agente (marca en revisión: Adam) | Sí, pequeño: chip «ubicación simulada» y «desde galería» |
| 19 | Actividades | Luis, personal | Android, iOS | Alta desde el teléfono: iOS encola el POST sin `Idempotency-Key` y deja el botón libre, otro toque duplica; Android pierde lo escrito al rotar o si matan el proceso (`remember`, no `rememberSaveable`) y crear + sumar equipo no es atómico | iOS `CoreActivityFormRepository.swift:169`, `CoreAssignActivityView.swift:411-413`; Android `CoreActivityFormScreen.kt:502-566,623` (por lectura) | 4 | M | agente | No |
| 20 | Actividades | Luis | Android, iOS | El alta móvil no tiene periodo multi-día, «qué hay que fotografiar» (evidencia por campos), herramientas a llevar ni sucursal; iOS tampoco cliente en administrativa. Hoy nadie usa herramientas (0) y 81 actividades usan campos | iOS `CoreActivityFormView.swift:141,464`; Android `data/api/ConsoleApi.kt:268-300`; web `OpsActivityForm.tsx:280-295,519,693-698` | 4 | L | Adam (prioridad: poco uso real) | Sí |
| 21 | Revisión | Revisores | Android, iOS | Aprobaciones muestra 5 sin poder expandir; el lote corta en 50 sin avisar y no deja ver las fotos desde ahí; no hay devolver en lote ni filtro por persona; el visor de fotos no tiene zoom con pellizco | Android `AprobacionesScreen.kt:333,363-369`, `BandejaRules.kt:16,45`; iOS `Aprobaciones/BandejaRules.swift:9,15,38-40`; `TeamEvidenceView.swift:2088-2216` | 4 | M | agente | Sí, pequeño |
| 22 | Actividades | Todos | API, web | El subtipo de tarea es texto libre sin validar: «Instalación» e «instalación», «Otro: Migracion», «curso», «trabajo en campo»; «Reporte / documentación» concentra 183 (23 %). Los KPIs por tipo se reparten | `dto/create-activity.dto.ts:60` (`ticketTypeCustom?: string`); `web/lib/activity-kinds.ts:149-167`; consulta por `ticketTypeCustom` | 4 | S | agente (normalizar y validar contra `TAREA_TIPOS`) | No |
| 23 | Actividades | Personal | Android | Mis actividades en Android no se refresca sola; la pizarra solo sondea cada 30 s. Android no tiene rango personalizado, búsqueda de persona, «Revisadas por ti», solicitudes entre compañeros ni descargar ZIP de evidencia | Android `ActividadesScreen.kt:214-216`; web `pizarra/page.tsx:246`, `EnEsperaRevisionView.tsx:52,204,318`, `DescargarEvidenciaZip.tsx` (por lectura) | 4 | M | agente | Sí, parcial |
| 24 | Evidencias | Personal de campo | Android | `EvidenciaLibreCola.kt` (reconciliar fotos libres con la cola) no se usa en ninguna pantalla: tras reiniciar sin red el conteo de fotos libres puede mentir. iOS no tiene equivalente | Android `ui/console/activities/EvidenciaLibreCola.kt` (sin referencias); iOS `EvidenceCaptureFlowView.swift:1451` (por lectura; efecto en el servidor: no comprobado) | 4 | S | agente | No |
| 25 | Todos | n/a | Web, Android, API | Código muerto que confunde y esconde fallas: `OpsActivitiesBoard`, `EvidenceReviewModal`, `EvidenceReviewQueue`, `ActivityEvidenceReviewPanel`, `EvidenceUploader` (nadie los importa); endpoints `activities/dispatch-board`, `summary` (cuenta «Cancelada» como completada), `detailed`, `activity-evidence/review-history` y `history` (sin cliente); comentario «100 m» donde ahora son 500 | grep de importaciones en `apps/web`; `activities.service.ts:489-545,833-848`; `my-activities.service.ts:705` | 5 | S | agente | No |

## 5. Qué necesita una muestra visual para Adam y qué es arreglo puro

**Necesita muestra antes de tocar (cambia lo visual):**
- Pantalla «Actividades» con tabla, búsqueda y filtros (fila 15), la misma en teléfono.
- Vista «Salidas de zona» del equipo con «Aceptar/Objetar» la justificación (filas 12-13).
- Lista de verificación en el panel de revisión y regla de muestra (fila 11).
- Selector opcional de cliente y proyecto en tarea de campo (fila 14).
- Pantalla pequeña de «quién revisa a quién» y suplente (fila 16).
- Aviso de «sin enviar» en la actividad y franja de error con «Reintentar» (filas 1, 9).
- Chips «ubicación simulada» y «foto de galería» en la revisión (fila 18).

**Arreglo puro, sin cambio visible (sin esperar a Adam):** filas 2, 3, 5, 6, 8, 10, 17, 19, 22, 24, 25; de la 4, medir la compuerta contra `activity_evidences` (quitar «Finalizada» del selector sí se ve); de la 7, el código es S pero qué tipos alertar lo decide Adam.

## 6. Frente a un producto líder (ServiceTitan, Jobber, Procore/Fieldwire)

Lo que ya cumple Nexara: evidencia con GPS y foto por paso, devolver por pasos, estrellas, historial con copia de lo devuelto, lote, cadena de mando propia y trabajo sin señal. Lo que un líder trae y aquí falta:
- Revisión con criterio: lista de verificación por tipo, muestreo y marcas de calidad (foto repetida, ubicación simulada) a la vista del revisor. Aquí la detección de foto repetida existe al subir (`evidencia-repetida.ts`), pero el revisor no ve las marcas (fila 18).
- Vistas guardadas, búsqueda global y exportes con el filtro puesto (fila 15).
- Geovalla por tipo de trabajo, con llegada y salida automáticas; aquí es radio fijo de 500 m con excepciones solo en la foto de salida (fila 7).
- Firma del cliente en sitio y entrega de hoja de servicio por PDF: 6 evidencias con PDF; si hay firma en pantalla: no comprobado.
- Plantillas y series de visitas: existen `formatos-actividad` y `serieClave`; uso real: no medido.
- Costo por cliente y proyecto desde actividades: bloqueado por la fila 14.

## 7. Qué está bien (no rehacer)

- Regla de quién revisa a quién, cola «En espera de revisión», escalación a 24 h hábiles y lote con aviso agrupado por persona (`me/revision-evidencias.ts`, `my-activities.service.ts:855-916`, `evidencias-escaladas.service.ts`), con pruebas.
- Web: pizarra con carga, vacío, error y recarga cada 30 s; revisión con estrellas, observaciones mínimas y visor con teclado y mapa.
- Foto de salida: la API valida el radio (`validarSalida`) y la app ya lo avisa antes, igual en web, Android e iOS.
- Antiduplicado de fotos, reintentos con limpieza de archivos huérfanos (`conArchivosDelEnvio`).
- Las apps encolan y muestran «Sin conexión: se enviará solo»; el lote de Aprobaciones existe en Android e iOS.
- Aprobación de lote exige nota y estrellas en el servidor.
- Soft delete de actividades solo para Christian (`activities.service.ts:1672-1692`).

## 8. Descartado tras comprobar

- «iOS pierde la actividad del GPS si matan la app y no hay alertas»: el servidor mide **todas** las actividades abiertas de la persona cuando el punto no trae `actividadId` (`activity-geofence.service.ts:140-150`). Solo se pierde el vínculo del punto con la actividad.
- Fuga de hash de contraseña o secreto MFA en las listas: `StripSecretsInterceptor` los quita; sigue la fila 2 por el resto de la fila `User`.
- «Christian acumula 148 h de demora»: es histórico (nota 1 de §2).

## 9. Riesgos y no comprobado

- Todo lo de móvil salvo lo marcado «verificado a mano» es lectura de código; no se corrió emulador ni se mandó un POST.
- No medí cuántas fotos se han perdido por la fila 1 (no hay registro de descartes en el servidor ni en el teléfono).
- `evidences.review` en `coord_admin` y `arquitecto` sale de `auth.service.ts:635-641`; no probé con una sesión real de Liz ni de un arquitecto.
- No revisé: crons del resto del producto, asistencia y comidas (otro grupo), supervisión (plan y cierre diario), CRM de actividades comerciales, portal de clientes.
- No probé espacio en disco por fotos (hay 678 evidencias con fotos más 167 de campo; memoria del 27-11: disco al 86 %).
- No medí si el selector «Finalizada» lo usa alguien: 1 actividad finalizada sin revisión sobre 716, así que no hay señal de abuso, pero tampoco hay registro de quién la puso.
- El conteo de «tipos exentos» depende de las etiquetas exactas de `ticketTypeCustom`; los errores de captura («entrega » con espacio) quedan fuera, así que 27 % es un mínimo.
- Sin lista de actividades no pude medir cuántas se consultan por búsqueda; el pedido de Adam («dirección ve todo») sale del encargo, no de un conteo.

## 10. Decisiones que necesito de Adam (una línea cada una, con recomendación)

1. ¿Se deja de alertar la salida de zona en Entrega, Recolección y Comercial? Recomiendo sí (ya están exentos en la foto de salida).
2. ¿Quién recibe las alertas de zona: Getzemani y las cuentas de prueba sí o no? Recomiendo solo la persona, su jefe y Luis; Christian en resumen diario.
3. ¿La justificación de zona la acepta o la objeta el jefe? Recomiendo sí, con un estado nuevo.
4. ¿Qué revisa Luis de verdad? Recomiendo lista de verificación por tipo y una muestra de devueltas esperadas, no «todo 5★».
5. ¿Las tareas de campo (instalación, cableado, mantenimiento) llevan cliente y proyecto? Recomiendo sí, opcional al inicio y obligatorio para instalación.
6. ¿Quién suple a Luis como revisor y quién revisa las de Luis además de Christian?
7. ¿La pantalla de lista de actividades se construye primero? Recomiendo sí, antes del alta móvil completa (fila 20), por el uso real.
