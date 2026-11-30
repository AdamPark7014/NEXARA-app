# Auditoría de CHAT y REUNIONES (NEXARA Core)

Fecha: 29-11-2026 · Agente: claude-code (solo lectura) · Commit base: `751302280` en `main`
Alcance leído: API `apps/api/src/chat/**`, `apps/api/src/meetings/**`, `common/rbac/url-matrix.ts`, `me/equipo-alcance.ts`;
web `app/(panels)/erp/chat`, `erp/reuniones/**`, `components/WorkspaceChat.tsx`, `components/chat/**`, `lib/meetings-api.ts`,
`lib/grabacion-api.ts`; Android `ui/chat/**`, `data/api/ChatApi.kt`, `access/CoreKeys.kt`; iOS `UI/Chat/**`, `Data/Chat*`;
producción con `nxsql.sh` (solo lectura).
No revisé: GrabacionProvider/motor de grabación en el navegador, el transcriptor (whisper) ni el asistente de #general
(`ai/asistente-chat`), el Centro de avisos, el PDF de la minuta renderizado. No corrí pruebas, ni la web, ni las apps.

---

## 1. Veredicto en tres frases

**Chat.** Está construido casi completo en web (hilos, reacciones, palomitas, búsqueda, ligas con tarjeta, asistente) y las apps
Android/iOS ya tienen lo básico, las ligas y el asistente; pero en producción el 94 % de lo que contiene son avisos automáticos
escritos «a nombre de una persona» y solo unas 33 de 856 mensajes los escribió alguien, así que hoy funciona como bandeja de avisos
y como buzón de quejas a dirección, no como chat. Lo más grave: los jefes leen los mensajes directos de su gente (incluidos los que
esa gente tiene con terceros) sin que nadie lo sepa, y en teléfono la liga se ve como código `[AN-0031 · …](/erp/actividades/31)`.
Lo más barato: restaurar el texto cuando falla el envío en Android, agrupar el aviso de «aprobar en bloque» y poner el `kind: SYSTEM`
que ya existe en la base.

**Reuniones.** La grabación y la minuta con IA funcionan de verdad (9 minutas hechas, 805 partes transcritas, US$ 0.51 en total),
pero la cadena que justifica el módulo, «junta → acuerdo → actividad → cumplido», está en cero: 0 acuerdos guardados en 12 reuniones,
la junta del 25-nov (85 min) quedó en error sin que nadie lo notara y 10 de 12 juntas las condujo una sola persona. Lo más grave:
`GET /reuniones/acuerdos/vencidos` no respeta quién puede ver cada junta y RH cuenta como «toda la empresa» (ve las juntas
de solo dirección). Lo más barato: esos dos permisos, el filtro de acuerdos «fuera de fecha» y avisar al convocar (hoy no avisa a nadie).

---

## 2. Uso real en producción (consultas de solo lectura, 29-11-2026)

### Chat

| Dato | Cifra | Consulta |
|---|---|---|
| Canales | 44: 38 directos + 6 públicos (empresa 1: 4 públicos; empresa 2: 2 públicos vacíos) | `select kind,count(*) from chat_channels group by 1` |
| Mensajes | 860 (4 borrados, 856 vivos); desde el 09-11 (ids 129 a 988, sin huecos) | `select min(id),max(id),count(*) from chat_messages` |
| Avisos automáticos | 807 de 856 vivos (94.3 %): 360 «Aprobé tu evidencia», 236 «envió evidencias», 186 «se autoasignó», 25 «No cumplida» | `case when body ~ 'Aprobé tu evidencia' … from chat_messages` |
| Resumen diario del sistema | 16 mensajes («Resumen de ayer…») firmados por la cuenta de desarrollo (id 2) a 2 chats | `where body like 'Resumen de ayer%'` |
| Escritos por personas | ≈ 33 (3.9 %) | 856 − 807 − 16 |
| Mensajes con liga `](/erp/…)` | 813 (808 a actividades, 7 a asistencia) | `body like '%](/erp/%'` |
| Autores | 22; la persona con más mensajes (id 7) escribió 267, casi todos avisos | `group by "authorId"` |
| #general y #anuncios | 0 mensajes (empresa 1); #soporte-de-desarrollo 8, #supervision-de-actividades 7 | `chat_channels` + `chat_messages` |
| Reacciones / fijados / editados / hilos / adjuntos | 2 / 0 / 0 / 5 respuestas / 3 adjuntos | conteos directos |
| Lecturas | 586 filas, 518 con `readAt` (88 %); 39 de 216 avisos «evidencia lista» sin leer (18 %) | `chat_message_reads` |
| Membresías | 176; 47 sin `lastReadAt`; 33 de ellas en #general/#anuncios | `chat_channel_members` |
| Push | 49 endpoints, 22 de 29 usuarios activos con push (7 sin) | `"UserPushEndpoint"` |
| Aprobación en bloque | 129 mensajes de una sola persona (id 1) a 14 personas el 16-11 a las 17:22, en un minuto | `group by minuto` |
| Avisos por la campana de los mismos eventos (14 días) | EVIDENCE_APPROVED 251, EVIDENCE_SUBMITTED 228 | `notifications` |
| Historial | Los mensajes 1–128 y los canales con id < 333 ya no existen; 182 de 189 notificaciones `CHAT_MENTION` (12–23 oct) apuntan a mensajes que no están | `notifications` vs `chat_messages` |
| Lectura de DMs ajenos | 7 DMs (71 mensajes) de subordinados directos de Luis (id 7) en los que Luis no participa | consulta con `managerId = 7` |

Quién escribe de verdad: mensajes directos de Luis con ingenieros («ya inicia tu actividad», «tienes pendiente documentar…») y
ingenieros que le reportan fallas de la plataforma a dirección («se me duplicó la actividad», «la autoasignación administrativa no
permite…»). Es decir, el chat sirve hoy de buzón de soporte del producto.

### Reuniones

| Dato | Cifra | Consulta |
|---|---|---|
| Reuniones | 12: 11 realizadas, 1 programada (25-nov), 0 canceladas; 5 marcadas `soloDireccion` | `operational_meetings` |
| Por tipo | DIARIA 0 · PLANEACION 1 · REVISION 1 · CIERRE 5 · EXTRAORDINARIA 5 (23-oct a 25-nov) | `group by tipo` |
| Quién condujo | id 1: 10 · id 2: 1 · id 8: 1 (Luis, Liz y Tere: 0) | `group by "facilitadorId"` |
| Convocados | 20 filas en 12 juntas (promedio 1.7); 19 con `asistio = true` | `meeting_attendees` |
| Grabaciones | 12; 9 con minuta LISTA, 1 en ERROR, 2 colgadas en GRABANDO desde el 30-oct | `meeting_recordings` |
| Partes transcritas | 805, 0 con error | `meeting_recording_parts` |
| Costo de IA | US$ 0.509 y 238,030 tokens en total | `sum("usdIa")` |
| Acuerdos guardados | 0 (0 con actividad) | `meeting_agreements` |
| `acuerdosConfirmadosAt` | nulo en las 12 | `meeting_recordings` |
| Lo que propuso la IA en 9 minutas | 5 acuerdos, 8 riesgos, 2 lecciones, 11 pendientes, 15 próximos pasos, 12 decisiones | `jsonb_array_length(minuta->…)` |
| La junta del 25-nov | 85 min, 253 partes en texto, estado ERROR, sin minuta; la reunión sigue «Programada» | recording 16 / meeting 18 |
| Mensaje de error guardado en esa fila | «La clave de la IA no es válida: revisa ANTHROPIC_API_KEY…» (texto técnico de antes; el código de `main` ya dice «La IA no está disponible por ahora») | `error` |

---

## 3. Qué puede hacer cada perfil hoy (y qué le falta)

| Perfil | Chat web | Chat Android / iOS | Reuniones web | Reuniones apps |
|---|---|---|---|---|
| Christian (id 1) y Getzemani, cuentas `ceo` (5 cuentas: 1, 2, 35, 36, 70) | Ven todas las conversaciones de todos (solo lectura si no son miembros); solo Christian borra mensajes (`chat-delete-permission.ts`) | Pueden leer/escribir; no pueden borrar (no existe la llamada en las apps); no ven palomitas | Ven todas las juntas (también las de solo dirección), convocan, graban, escriben minuta | No existe |
| Luis (id 7, `dir_operaciones`, jefe directo de 9 personas) | Lee los DMs de sus 9 directos y su árbol; usa el chat para seguimiento (casi todo avisos) | Igual, sin palomitas, sin cámara, sin nota de voz | Puede convocar y grabar (`MEETINGS_LEAD`); 0 juntas conducidas | No existe |
| Liz (id 68, `coord_admin`, reporta a Luis) | Solo ve lo suyo; sus DMs los lee Luis; en ligas, solo actividades que creó o lleva | Igual | Puede convocar y grabar; 0 juntas | No existe |
| Tere (id 69, `rh`, reporta a Luis) | Solo lo suyo; sus DMs los lee Luis (incluidos los que tenga con Christian) | Igual | **Ve todas las juntas, también las de solo dirección** (brecha 2); puede grabar | No existe |
| Iván / almacén y administrativos (`administrativo`, STAFF) | Lo suyo | Lo suyo | Solo «Mis acuerdos» y las juntas donde estuvo; no convoca | No existe |
| Campo (`ing_campo`, `ing_soporte`, STAFF) | Lo suyo | Lo suyo: sin cámara directa, sin nota de voz, sin dictado, sin ubicación | «Mis acuerdos» y juntas donde estuvo (en navegador) | No existe: un acuerdo solo les llega si se creó como actividad |

Roles con permiso de convocar/grabar (`MEETINGS_LEAD_URL_RULES`, `url-matrix.ts:141-146`): CEO, arquitecto, dir_operaciones, dir_admin,
coord_admin, coord_operaciones, coord_ventas, líder de diseño, RH, enc_soporte; la web usa la misma lista
(`lib/meetings-api.ts:24-36`). Concuerdan.

---

## 4. Brechas (ordenadas por impacto y luego esfuerzo)

Impacto: 1 crítico (expone/pierde datos) · 2 bloqueante · 3 silencioso · 4 fricción · 5 pulido.
Esfuerzo: S < 2 h · M medio día · L 1–2 días · XL más.
Plataforma: W web · A Android · I iOS · API.
Lo que dice «por lectura» se dedujo leyendo `url-matrix.ts`, no con un spec de guardas reales (ver §7).

| # | Módulo | Perfil | Plataforma | Brecha | Evidencia | Impacto | Esfuerzo | Decide | ¿Cambia lo visual? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Reuniones | Todo el personal | API + W | «Acuerdos fuera de fecha de todo el equipo» devuelve los acuerdos de **todas** las juntas, también las de solo dirección o de otra área, a cualquier persona con acceso de lectura a `/api/reuniones/**`. Hoy no se ve porque hay 0 acuerdos; en cuanto se use, sale. | `meetings.service.ts:439-466` (`overdueAgreements` sin `viewer`), `meetings.controller.ts:78-81`, `url-matrix.ts:121-128` (STAFF lee `/api/reuniones/**`), `page.tsx:84-88` y `:639` (el filtro «Todos fuera de fecha» se ofrece a todos). Comparar con `lessons()` que sí filtra con `veReunion` (`meetings.service.ts:469-492`). | 1 | S | agente | No |
| 2 | Reuniones | RH (Tere) | API + W | `veReunion` usa `esDeTodaLaEmpresa`, que devuelve true para `rh`: Tere ve las 5 juntas de solo dirección, todas las minutas y, por ser LEAD, la transcripción. La regla de Adam (11-11) dice que esas solo las ve dirección. El spec no prueba `rh`. | `visibilidad.ts:23`, `me/equipo-alcance.ts:67-74` (comentario «RH: nómina y métricas»), `visibilidad.spec.ts` (sin caso `rh`); consulta: `soloDireccion` = 5 de 12 | 1 | S | Adam (¿Tere debe ver juntas de dirección? Recomiendo no) | No |
| 3 | Chat | Todos los empleados; jefes | API + W + A + I | Supervisión sin transparencia: quien tiene gente a su cargo ve todos los DMs en los que participe un subordinado, también con terceros (ejemplo: Luis lee 7 DMs, 71 mensajes, entre su gente y otros; los DMs de Tere y Liz con Christian caen en eso porque ambas reportan a Luis). Cinco cuentas `ceo` ven todos. A los empleados no se les avisa; solo el supervisor ve la etiqueta «Sup». En apps no hay marca. | `chat.service.ts:332-355` (`resolveChatScope`), `:357-418` (acceso de solo lectura), `:421-470` (lista con `members in reportIds`), `ChatSidebar.tsx:188`, `ChannelHeader.tsx:212`; consulta de los 7 DMs; roles: 5 `ceo`, Tere y Liz con `managerId = 7` | 1 | M | Adam (alcance: solo DMs con el jefe, o también con terceros; y si se les avisa) | Sí (aviso visible, sección «Supervisión» separada; ya hay una muestra sin subir según RELEVO) |
| 4 | Reuniones | Dirección | API + W | La junta del 25-nov (85 min, 253 partes ya en texto) quedó en ERROR por la llave de IA, la reunión sigue «Programada» y la lista no lo dice; solo dentro del detalle sale «Volver a intentar». No hay reintento automático ni aviso al terminar mal. La IA solo se recupera con llave nueva (pendiente de Adam). | consulta recording 16/meeting 18; `grabacion.service.ts:560-568` (marca ERROR tras 2 intentos), `MinutaReunion.tsx:231-245`, `page.tsx` fila de la lista (sin estado de la grabación), sin `@Cron` en `meetings/` | 2 | S (reintentar a mano) + M (reintento y aviso) | Adam (llave) + agente | Sí leve (etiqueta «minuta con error» en la fila) |
| 5 | Reuniones | Dirección, Luis | API + W | La cadena «acuerdo → actividad» no avanza: 0 acuerdos en 11 juntas realizadas. De 9 minutas, la pantalla solo propone acuerdos, riesgos y lecciones (estos dos vienen desmarcados); los 11 «pendientes» y los 15 «próximos pasos» que la IA sí detectó nunca llegan a la tabla ni a una actividad. «Lecciones aprendidas» está vacío. | consultas de §2; `lib/grabacion-api.ts:199-215` (`propuestasDe` solo usa acuerdos, lecciones y riesgos; `vacia.incluir = false`); `MinutaReunion.tsx:90-108` | 2 | M | Adam (¿pendientes y próximos pasos cuentan como acuerdos?) + agente | Sí (pantalla de confirmación con las 4 listas) |
| 6 | Reuniones | Dirección, campo | API + W | Acuerdo y actividad tienen dos verdades: el acuerdo se liga a la actividad al crearla, pero nada sincroniza después. Si la actividad se finaliza, el acuerdo sigue «pendiente» y sale como «fuera de fecha»; si la persona lo marca cumplido en «Mis acuerdos», la actividad sigue abierta. | `meetings.service.ts:320-340`, `acuerdo-actividad.ts`; `rg meetingAgreement apps/api/src --glob '!meetings/**'` sin resultados | 2 | M | agente | No (se ve en el estado) |
| 7 | Reuniones | Convocados (todos) | API + W + A + I | Convocar no avisa a nadie: no hay push, campana, chat ni correo; la junta tampoco aparece en la pestaña «Agenda» ni en el calendario (nada fuera de `meetings/` lee `OperationalMeeting`; el enum de avisos no tiene tipo de reunión). | `rg operationalMeeting apps/api/src --glob '!meetings/**'` vacío; `meetings.service.ts:118-160` (`create`); `schema.prisma` enum `NotificationType` sin reuniones | 2 | M | agente (canal de aviso: Adam) | Sí leve |
| 8 | Chat | Todos | API + W + A + I | El 94 % de los mensajes son avisos de actividad escritos como si los hubiera escrito la persona que provocó el aviso («Aprobé tu evidencia…»), siempre con `kind = TEXT` (SYSTEM existe y no se usa). Se mezclan con la conversación, hacen inútil el contador de no leídos y cada uno dispara un push de prioridad alta, además de la campana (EVIDENCE_APPROVED 251, EVIDENCE_SUBMITTED 228 en 14 días). Responder a un aviso le escribe a una persona, no al caso. | `chat.service.ts:680-691` (`avisoDirecto`), `chat/avisos-chat.ts`, `activity-evidence.service.ts:278-293` y `:2037-2042`, `activity-non-compliance.service.ts:557`, `resumen-diario.service.ts:113`; consultas de §2 | 3 | M | Adam (¿los avisos siguen en el chat? ¿en una sección propia?) | Sí |
| 9 | Chat | Dirección, campo | API | «Aprobar en bloque» manda un mensaje directo y un push por evidencia, sin agrupar: 129 mensajes a 14 personas en un minuto. Debería ser uno por persona («aprobé 9 evidencias»). | `activity-evidence.service.ts:2037-2042`; consulta por minuto (16-nov 17:22) | 3 | S | agente | No |
| 10 | Chat | Campo | A | Android borra el borrador antes de confirmar el envío; si falla (sin señal, 422), el texto se pierde y solo sale un error. iOS sí lo restaura. | `ChatScreen.kt:2033-2036` y `:2172-2175` (`draft = ""` antes de `vm.send`), `:1356-1399` (`onFailure` solo marca el error); iOS `ChatConversationView.swift:575-579` | 3 | S | agente | No |
| 11 | Reuniones | Dirección | API | `confirmarAcuerdos` no es idempotente: un doble clic duplica acuerdos y actividades; además marca «confirmado» aunque fallen todos, y entonces ya no se vuelve a proponer. | `grabacion.service.ts:709-740` | 3 | S | agente | No |
| 12 | Reuniones | Convocados y sus jefes | API | El «acta» en PDF (`GET /reuniones/:id/pdf`, de lectura para todo el personal) trae la transcripción completa cuando la reunión no tiene minuta (por ejemplo, la del 25-nov): rompe la promesa de que el texto solo lo toca quien conduce. | `meetings.controller.ts:138-139`, `acta-pdf.ts:197-199`, encabezado de `grabacion.controller.ts` | 3 | S | Adam | No |
| 13 | Reuniones | Encargados | API | Grabaciones colgadas: 2 siguen en GRABANDO desde el 30-oct (2 y 7 partes); no hay `@Cron` que las cierre o avise. Y si una parte falla tras 3 intentos, el audio se borra igual, así que esa parte no se puede recuperar. | consulta; `grabacion.service.ts:214-226` y `:272-275` | 3 | S | agente | No |
| 14 | Chat | Todos | W | Errores tragados que dejan una pantalla vacía en vez de un error: reacciones, hilo, buscar colegas, buscar en el chat, selector de ligas. | `WorkspaceChat.tsx:297` (selector), `:956` (hilo), `:1122` (reacción: sin ningún aviso), `:1269` (colegas: no se puede abrir un DM sin decir por qué), `:1338` (búsqueda: «sin resultados») | 3 | S | agente | No |
| 15 | Chat + Reuniones | Todos | API | Cero DTO en `chat.controller.ts`, `meetings.controller.ts` y `grabacion.controller.ts`: el `ValidationPipe` no valida cuerpos tipados en línea. Se puede mandar `kind: 'SYSTEM'`, nombres de canal de más de 120 caracteres (error 500), fechas inválidas (`desde=abc` da 500 en la lista de reuniones). | `grep -c Dto` = 0 en los 3; `chat.service.ts:846` (`kind: input.kind ?? TEXT`); `meetings.service.ts:56-60` (`new Date(filters.desde)`) | 3 | M | agente | No |
| 16 | Reuniones | Encargados | W | Si falla la consulta del estado de la grabación, `ActaIA` la muestra como «no hay grabación» y ofrece pegar texto (que luego choca con un 409). | `ActaIA.tsx:35-40` | 3 | S | agente | No |
| 17 | Reuniones | Todos | API + W | Listas cortadas sin avisar: reuniones, vencidos y lecciones se topan en 200; en lecciones el tope va antes del filtro de visibilidad. La lista de reuniones no tiene buscador ni filtros (el API ya acepta tipo, estado y fechas). | `meetings.service.ts:74`, `:456`, `:484`; `page.tsx` (`listMeetings(token)` sin filtros) | 3 | S | agente | Sí leve |
| 18 | Reuniones | Todo el personal | A + I | No hay Reuniones en las apps ni está declarado: `CoreKeys.kt` no tiene la clave, iOS tampoco, y la matriz de paridad no tiene fila (solo dice que se quitaron los módulos fuera de Core, pero `reuniones` sí está en `CORE_OLA1_MODULE_IDS`). Falta «Mis acuerdos» y el acta PDF en el teléfono. | `core-surface.ts:9`, `CoreKeys.kt`, `docs/native-parity-matrix.md:24` | 4 | L | Adam (qué parte va al teléfono) | Sí |
| 19 | Chat | Campo | A + I | La liga parece comando: al elegir «Ligar» o una persona, el campo de escritura muestra el texto crudo `[AN-0031 · título](/erp/actividades/31)` o `[@Nombre](user:3)`. En la web el redactor lo dibuja como pastilla. | Android: `ChatScreen.kt:201-223` y `:2861` (`BasicTextField` sin `visualTransformation`); iOS: `ChatConversationView.swift:201` (`TextField`) y `:398` (`ChatMarkup.append`), `ChatMentions.swift:28` | 4 | M | Adam (muestra) | Sí |
| 20 | Chat | Campo | A + I | Sin palomitas ni «quién lo vio»: Luis no sabe si el ingeniero leyó la instrucción. La web sí (`chat:receipt`, `messages/:id/reads`). | `rg "delivered\|/reads\|receipt"` en Android e iOS: sin resultados de chat; `ChatApi.kt` sin esas rutas; web `ChatAtoms.tsx:89-98` | 4 | M | agente | Sí leve |
| 21 | Chat | Campo | A + I | Faltan las microfunciones de teléfono: foto con cámara directa, nota de voz, dictado, mandar ubicación; Android solo escoge imagen o PDF de la galería; iOS sin respuesta rápida desde la notificación (Android sí la tiene). | `ChatScreen.kt:1748-1757` (`GetContent`), `ChatConversationView.swift:128` (`PhotosPicker`), sin `UNTextInputNotificationAction` | 4 | L | Adam (cuáles primero) | Sí |
| 22 | Chat | Campo con equipo | API | Las tarjetas y el selector de ligas dejan fuera a los compañeros asignados: miran solo responsable, creador y su árbol, no `activity_assignees`; el compañero ve «Sin acceso» en la actividad que está ejecutando (13 filas hoy). | `ligas.service.ts:194-241` (`enAlcance`), `chat.service.ts:1196-1202` (`activityScope`); consulta a `activity_assignees` | 4 | S | agente | No |
| 23 | Chat | Todos | API + W + A + I | Silenciar es para siempre (se guarda 2099); no hay «1 hora / 8 horas / hasta mañana». | `chat.service.ts:1472` | 4 | S | agente | Sí leve |
| 24 | Chat | Todos | API | Cualquier miembro cambia el tema de #general/#anuncios y agrega gente; cualquier persona crea canales públicos; #anuncios no tiene dueño ni «solo dirección escribe». | `chat.service.ts:1388-1431`, `:580-620` | 4 | S | Adam | No |
| 25 | Chat | Todos | W + A + I | No hay entrada «hablar de esta actividad» desde la actividad o la cotización; la liga solo va de chat a actividad, nunca al revés. Los hilos casi no se usan (5 respuestas en 860). Adam pidió «todo ligado a actividades». | `rg "/erp/chat" apps/web/app apps/web/components` sin entradas desde actividades; consulta de hilos | 4 | M | Adam (muestra) | Sí |
| 26 | Reuniones | Dirección | W | Faltan acciones básicas: cancelar, reprogramar y editar un acuerdo desde la pantalla (el API ya acepta `estado: CANCELADA`, `fecha`, `horaInicio`, `descripcion`, `responsableId`); solo se edita el título y los asistentes. | `page.tsx:441` (única llamada a `updateMeeting`, solo `titulo`); `meetings.service.ts:155-199` | 4 | S | agente | Sí leve |
| 27 | Reuniones | Dirección | API + W | «Asistió» es en realidad «convocado»: al crear con asistentes quedan en `asistio = false`; «Guardar asistentes» marca true a todos; la IA marca presentes a quien nombra. No hay pase de lista real. | `meetings.service.ts:148`, `page.tsx` `guardarAsistentes` (`asistio: true`), `grabacion.service.ts:581-615` | 4 | S | Adam | Sí leve |
| 28 | Reuniones | Responsables de acuerdos | API | La actividad que nace de un acuerdo exige 2 fotos de evidencia (`evidencePhotoRequired: 2`) y tipo «Junta/ISSUE»; para una tarea administrativa es fricción. | `acuerdo-actividad.ts:36-47` | 4 | S | Adam | No |
| 29 | Reuniones | Luis, Liz, Tere | W + API | El ritmo (diaria 10:00, lunes, miércoles, viernes) no existe como proceso: sin recurrencia ni recordatorio ni cron; 0 diarias; 10 de 12 juntas las condujo una sola persona. | consulta de §2; `meeting-rhythm.ts`, sin `@Cron` | 4 | M | Adam | Sí |
| 30 | Reuniones + Chat | — | Pruebas | Sin prueba de la pantalla Reuniones (web), sin spec de guardas por rol de `/reuniones` ni de `/grabaciones-reuniones` (solo `voz-ia-rbac.spec.ts`), ninguna cubre las brechas 1 y 2; chat sí tiene specs de web y de servicio. | `rg -l "reuniones" --glob "*.spec.*"` | 4 | M | agente | No |
| 31 | Chat | Dirección | API | No hay política de retención ni de limpieza: los mensajes 1–128 y los canales anteriores desaparecieron fuera del código (no hay `deleteMany` de chat) y dejaron 182 menciones que abren un canal inexistente. | consultas de §2; `rg "chatMessage.deleteMany"` vacío | 4 | S | Adam | No |
| 32 | Chat | Todos | W + A + I | Texto doble en los avisos («Aprobada: Aprobé tu evidencia…»); el aviso trae además un enlace subrayado y la tarjeta debajo (la liga sale dos veces en Android). | `avisos-chat.ts:37`; `ChatScreen.kt:3296` (texto con liga + `ChatLigaCards`) | 5 | S | agente | Sí leve |
| 33 | Chat | Campo | A | El chat usa colores fijos (`0xFFE2E8F0`, `NxColors.Brand`); en oscuro quedaría ilegible. Android arranca en claro por omisión, así que hoy no estorba. | `ChatScreen.kt:3183`, `Theme.kt:121-124` | 5 | M | agente | No |
| 34 | Chat | Campo | A | El respaldo del selector arma `/ops/activities/…` (rutas fuera de `/erp`) cuando el API no manda `href`. | `ChatScreen.kt:218` | 5 | S | agente | No |
| 35 | Reuniones | Todos | API | `ReunionVisibleGuard` y las listas cargan todos los usuarios del sistema en cada llamada (el organigrama completo, de todas las empresas) solo para decidir una visibilidad. Con 29 usuarios no se nota. | `visibilidad.ts:42-43` y `:69` | 5 | S | agente | No |

---

## 5. Comparación con el producto líder

**Chat (WhatsApp, y Teams/Slack para equipos).** La web de NEXARA ya iguala o supera a WhatsApp en hilos, reacciones, fijados, búsqueda,
palomitas y ligas con tarjeta. Las apps están por debajo: palomitas, cámara directa, nota de voz, ubicación, dictado, reenviar,
marcar como no leído, silenciar por tiempo y responder desde la notificación (iOS). Slack y Teams separan los avisos del sistema de las
conversaciones y los agrupan en un resumen; NEXARA hoy los manda como mensajes de una persona (brecha 8). Lo que más mueve el uso aquí
no es agregar funciones, sino que el chat tenga conversación: hoy solo hay 33 mensajes de personas en 20 días.

**Reuniones (Teams, Otter/Fireflies, Notion).** NEXARA ya hace lo difícil (graba, transcribe con whisper propio, escribe la minuta con
IA y la manda en PDF por correo). Falta lo que cierra el ciclo: invitación con aviso y calendario, recurrencia y recordatorio, pase de lista,
resumen de «lo que te toca» por persona, y acuerdos con estado sincronizado con la actividad y recordatorios al vencer. Hoy los acuerdos
están en cero porque falta el último paso (confirmar), no porque la IA no detecte nada.

---

## 6. Qué necesita una muestra visual para Adam y qué es arreglo puro

**Necesita muestra visual (no construir sin su visto bueno):**
1. Chat en teléfono: redactor con pastillas para ligas y personas (brecha 19), burbuja de aviso del sistema distinta de la de persona y
   una sección «Avisos» separada de «Conversaciones» (8), aviso de supervisión para empleados y sección «Supervisión» (3).
2. Chat: botón «hablar de esto» dentro de la actividad (25) y barra de adjuntos con cámara, voz y ubicación (21).
3. Reuniones: la fila de la lista con estado de la minuta (4), la pantalla de confirmación de acuerdos con las cuatro listas (5),
   convocatoria con aviso y recurrencia (7, 29), «Mis acuerdos» y acta en el teléfono (18), pase de lista (27).

**Arreglo puro, sin cambio visible:** 1, 2, 6, 9, 10, 11, 12, 13, 14, 15, 16, 22, 24, 28, 30, 31, 33, 34, 35 (y las partes S de 4, 17, 23, 26).
Los de impacto 1 (1, 2) se pueden hacer primero y en un solo commit con su prueba.

**Decisiones que necesito de Adam (una línea cada una):**
- ¿Tere ve las juntas de solo dirección? Recomiendo no (brecha 2).
- Supervisión de DMs: ¿solo los que el subordinado tiene con su jefe, o también con terceros, y se avisa a los empleados? Recomiendo lo primero y avisar (3).
- ¿Los avisos de actividad siguen yendo al chat como mensaje? Recomiendo una sección «Avisos» con una sola entrada por persona y no push doble (8, 9).
- ¿Los «pendientes» y «próximos pasos» de la minuta cuentan como acuerdos? Recomiendo sí, desmarcados (5).
- Llave de IA nueva para recuperar la junta del 25-nov (4).
- ¿Qué de Reuniones va al teléfono primero? Recomiendo «Mis acuerdos» y el acta en PDF (18).

---

## 7. Riesgos y lo que no pude comprobar

- **No vi ninguna pantalla real.** No hay sesión y no corrí web ni apps. «Se ve horrible» y «parece comando» salen del código
  (campo sin transformación visual en Android e iOS, aviso con liga más tarjeta). Falta capturar: chat en emulador Android/iOS a 390 px,
  con datos de ejemplo en una base desechable, y la web `/erp/chat` y `/erp/reuniones` a 375 y 1536 px por DOM.
- **Permisos por rol de Reuniones y Chat: por lectura, no por guardas reales.** La skill pide un spec desechable con
  `Reflect.getMetadata('__guards__', …)`. No lo corrí; las brechas 1 y 2 dependen de que `MEETINGS_STAFF_URL_RULES` se aplique como está escrito.
- **Estado de la IA hoy no comprobado.** La memoria dice que la llave de Anthropic está inválida desde el 21-11 y la fila del 25-nov
  lo confirma ese día; no probé si ya se arregló. El texto crudo de ese error es de antes; `main` ya dice «La IA no está disponible por ahora».
- **Qué commit corre en producción no lo verifiqué.** El RELEVO dice que parte del lote del chat (lote C: sin escritura por lectura,
  no leídos en un `GROUP BY`) está en `main` sin desplegar; en el código de `main` `assertChannelAccess` todavía crea la membresía
  al leer un canal público (`chat.service.ts:383-388`).
- **Doble push de un mismo evento** (campana + mensaje de chat) está deducido de que ambos caminos existen y de los conteos; no lo vi en un teléfono.
- **Cómo se ve un mensaje encolado sin señal en las apps** (Android no tiene burbuja pendiente; el chat pasa por la cola general): no comprobado.
- **7 de 29 usuarios activos no tienen endpoint de push**; no identifiqué quiénes ni si usan la app.
- **Mensajes 1–128 desaparecidos:** la causa no está en el código; no sé si fue una limpieza manual, un reinicio de base o el cambio de repositorio.
- **Grabar en teléfono:** la grabación vive en el navegador; no probé micrófono, pantalla bloqueada ni batería en un teléfono.
- **Datos personales:** el informe cita solo ids y roles; los textos de mensajes se revisaron como plantillas con números sustituidos.

---

## 8. Lo que sí está bien (para no rehacerlo)

- Aislamiento por empresa: `ChatChannel`, `ChatMessage` y `ChatMessageRead` están en `TENANT_SCOPED_MODELS`; las tarjetas de ligas piden permiso por tipo
  (`ligas.service.ts`: cotización, cliente, proyecto, asistencia, viático, factura) y devuelven «Sin acceso» sin datos.
- Borrado solo de Christian, con borrado lógico y cita «Mensaje eliminado» (`chat-delete-permission.ts`); edición a 1 hora.
- Los adjuntos viven bajo `/uploads` con sesión, se sirven con tipo y cabeceras seguras (`main.ts:539-626`) y hay lista de extensiones bloqueadas (`chat.service.ts:34-36`).
- Palomitas y «quién lo vio» en la web; escritura optimista con estado «No se envió» (`ChatAtoms.tsx:97`).
- Reuniones: visibilidad por organigrama con guarda en todas las rutas con `:id` (salvo las brechas 1 y 2), minuta confirmada a mano (nada se crea solo),
  audio borrado al transcribir, tope de 3 horas, reintentos de transcripción, errores de carga con «Reintentar», y la lista de roles de web y API coinciden.
- Android: notificaciones con `MessagingStyle` y respuesta en línea; iOS: hilos por conversación en el push.

---

## 9. Consultas usadas (todas por `nxsql.sh`, solo lectura)

```
select count(*) … from chat_channels / chat_messages / chat_message_reads / chat_message_reactions / chat_channel_members
select case when body ~ 'Aprobé tu evidencia' … end tipo, count(*) from chat_messages where "deletedAt" is null group by 1
select to_char(m."createdAt" - interval '6 hours','YYYY-MM-DD HH24:MI') minuto, count(*) from chat_messages m where body ~ 'Aprobé tu evidencia' group by 1
select "authorId", count(*), count(distinct "channelId") from chat_messages group by 1
select type, count(*) from notifications where "createdAt" > now() - interval '14 days' group by 1
select r."orgRoleKey", r."nivelAutoridad", count(*) from "User" u join "Role" r on r.id=u."roleId" where u."isActive" group by 1,2
select count(*) … from chat_channels c where c.kind='DIRECT' and exists(DM de un subordinado directo de id 7) and not exists(id 7 en el DM)
select * from operational_meetings / meeting_recordings / meeting_recording_parts / meeting_attendees / meeting_agreements (conteos y estados)
select jsonb_array_length(coalesce(minuta->'acuerdos','[]')) … from meeting_recordings where minuta is not null
select count(*) … from activity_assignees a join "Activity" act … where a."userId" <> act."responsableId"
```
