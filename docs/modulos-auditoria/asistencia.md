# Auditoría del grupo ASISTENCIA (NEXARA Core)

Fecha: 29-11-2026 · Agente: claude-code · Repo: `C:\dev\apps\NEXARA-app` en `main`, commit base `751302280` (al terminar estaba en `20e20c102`; el árbol quedó limpio, no toqué nada del repo).
Solo lectura. Producción consultada con `nxsql.sh` (solo ids y conteos, sin datos personales).

**Grupo:** checadas de entrada y salida (ubicación, foto, rechazos), correcciones, justificaciones y días, cierre de jornada, turno de noche y candado, comidas, horarios, horas extra (autorización), KPIs del equipo / Desempeño, y lo que ve Tere (RH) para la prenómina.

---

## 1. Veredicto en tres frases por módulo

**Checadas (entrada/salida con ubicación y foto).** Es lo más sano del grupo: 1,191 checadas, 596 jornadas que cuadran al minuto con sus checadas, candado que de verdad detiene el trabajo sin entrada y ubicación obligatoria que rechaza. Lo grave es quién lo puede ver: el permiso `attendance.manage` abre a toda la empresa (fotos, GPS, dispositivo) a roles que no son jefes, y el recorte «solo mi equipo» lo decide el teléfono o la web, no el servidor. Lo más barato de arreglar: 20 % de las checadas (241) quedan «Por revisar» para siempre porque no existe un botón de «dar por buena».

**Correcciones, justificaciones y días.** Funcionan y dejan rastro (antes, después, quién, aviso a la persona), pero casi no se usan: 3 correcciones y 1 justificación en dos meses. Justificar una falta, marcar un festivo y casi todo lo excepcional está en manos de una sola persona (Christian); RH no puede, y la persona no puede pedirlo. «Sin checada» se calcula en el cliente (web, Android, iOS) sin mirar festivo, permiso ni horario, así que un festivo se pinta rojo.

**Comidas.** El registro funciona (352 comidas, avisos que sí salen), pero la revisión de comidas a destiempo está muerta: 97 de 113 siguen pendientes (la más vieja del 29-09), la API solo enseña un día a la vez y aprobar o rechazar no cambia nada en horas ni KPIs. Además el reloj de la actividad sigue corriendo durante la comida en 185 de 340 comidas. Tere no ve las comidas de nadie y la pantalla le pide registrar la suya.

**Horarios.** Hay dos sistemas con reglas contrarias: «El de siempre» (9 filas, cualquiera puede escribirse el suyo) y «Por semana» (0 filas, nada de KPIs/extras lo lee). La programación semanal que se recuperó el 25-11 no se ha usado ni una vez. Lo urgente: la ventana web de Luis para checar vence el 01-12.

**Horas extra (autorización).** Existe todo el circuito, pero nadie lo corre: las únicas 40 filas son el descarte que hizo dirección el 16-11 y desde el 17-11 hay cero decisiones, con del orden de 130 h «calculadas» sin decidir. Hay dos puertas de aprobación con reglas distintas, RH puede aprobar aunque la regla del 29-10 dice que no, y quien decide puede autorizar más minutos de los calculados y pisar el descarte de dirección. Para el Supervisor (Luis) no hay bandeja ni teléfono: solo la ficha persona por persona.

**KPIs del equipo / Desempeño.** El cálculo es serio y el alcance por jefe está bien cuidado (fuera de alcance da 404). Las faltas son de operación: no guarda historial por persona, cada consulta de una persona recalcula a todo su equipo, el teléfono solo lee, y la persona no ve sus propias horas extra ni sus rechazos. La regla «extra = fuera de 10–18» le suma 2 h diarias de «extra» a la cuadrilla que entra a las 08:00 por su horario.

**Lo que ve Tere (RH) para prenómina.** Hoy casi nada: `/erp/hr/prenomina` abre pero la API le responde 403 (política de empresa `employee-payments: ["ceo"]` y RH sin `contabilidad.view`), el Excel de prenómina del Desempeño también da 403, la ficha de persona no carga las checadas (403) y su pestaña de comidas está vacía. Lo que sí ve: asistencia de toda la empresa por día y KPIs por persona. Su cuenta solo ha entrado del 17 al 19-11: nadie ha comprobado este flujo con ella.

---

## 2. Alcance

**Revisado**
- API: `attendance/` (controlador, servicio de 3,290 líneas, candado, cierre, recordatorio, ubicación, rechazos, justificaciones), `attendance/lunch/`, `attendance/horario/`, `me/horas-extra.service.ts`, `me/kpis-equipo*.ts`, `me/me.controller.ts` (rutas `kpis/*`), `overtime/`, `employee-payments/` (solo prenómina y guardas), `festivos/` y `guardias/` (solo guardas), `common/aprobaciones` y `hr/alertas` (solo el cron RH).
- Web: `/erp/asistencias` (equipo, comidas, rechazos, horarios, guardias, festivos, trayectoria), `/erp/asistencias/indicadores` y `[userId]`, `/erp/hr/prenomina`, `/erp/finance/prenomina`, `/erp/hr/attendance` y `/erp/hr/lunch-breaks` (legado), componentes de `asistencias/`, `horarios/`, `kpis/`, `prenomina/`.
- Android e iOS: qué endpoints llaman y qué pantallas hay (por código; no ejecuté las apps).
- Producción: tablas `Attendance`, `AttendanceDay`, `attendance_*`, `lunch_breaks`, `overtime_approvals`, `work_schedules`, `horarios_dia`, `dias_festivos`, `guardias`, `incidencias_personal`, `leave_requests`, `notifications`, `audit_logs`, `system_settings`, `activity_work_sessions`.
- Guardas reales por rol: ejecuté con jest, fuera del repo (en mi carpeta temporal), la lectura de `@RBAC` de cada endpoint contra los permisos que calcula `AuthService.resolveUserPermissions` para 10 roles. Y ejecuté los servicios `guardarHorario`, `decide` y `calculaKpisPersona` con prisma simulado.

**No revisado:** nómina semanal «Control de nómina» y pagos (otro grupo), vacaciones/permisos/incapacidades de RH (módulo aparte, 0 filas), GPS de jornada y trayectoria, evidencias, PDFs, apps ejecutándose, iOS compilado.

---

## 3. Uso real (cifras de producción)

Período de datos: 2026-09-28 a 2026-11-28. Consultas con `nxsql.sh` (entre comillas dobles los nombres con mayúsculas).

| Qué | Cifra | Consulta resumida |
|---|---|---|
| Checadas | 1,191 (596 entradas + 595 salidas), 22 personas. Origen: Android 916, iOS 108, Web 72, sin origen 95 (cierres automáticos) | `select type,count(*) from "Attendance" group by 1` |
| Jornadas | 596 `AttendanceDay`, 0 abiertas viejas; `totalMinutes` coincide con entrada→salida en el 100 % (±5 min); sin duplicados por día | join `AttendanceDay` ↔ `Attendance` |
| Quién checa | 29 activos; 18 checaron en 30 días; 6 exentos por regla (5 ceo + RH); 5 cuentas (ids 42–46) nunca checaron y casi no han entrado | `User` + `Attendance` |
| Validación | OK 949 · REVISAR 150 · PENDIENTE 91 (la más vieja 28-09). Ningún camino las pasa a OK salvo corregir la hora (3 veces) | `group by validacion,motivoValidacion` |
| Salida olvidada | 96 de 595 salidas (16 %) las inventó el cierre automático; desde el 17-11 son 36 de 143 (25 %); 16 personas, dos concentran 43 | `cierreAutomatico` |
| Fuera de sitio | 84 entradas (14 %) y 91 salidas; 70 de las 84 entradas con validación OK (solo insignia) | `fueraDeSitio` |
| Sin GPS | 20 de 596 entradas (3 %) | `entryLatitude is null` |
| Rechazos | 80 en 59 días (Sep 3, Oct 20, Nov 57): fin de semana sin guardia 25, sin conexión fuera de ventana 19, festivo 10 (una persona, un día), salida sin confirmar 9, sin permiso de ubicación 8, desde navegador 5, ubicación apagada 4 | `attendance_rejections group by motivo` |
| Correcciones / justificaciones | 3 correcciones (3 personas, octubre, todas «a pedido de Adam») · 1 justificación (07-10) | `attendance_corrections`, `attendance_justifications` |
| Jornadas largas | 150 de 596 (25 %) pasan de 10 h (incluye comida) y 18 pasan de 12 h; máximo 17 h; ninguna por cierre automático | `AttendanceDay.totalMinutes` |
| Uniforme | 116 de 596 entradas revisadas (20 «no cumple»); semana 48: 58 de 73. 98 PATCH en 60 días (76 de Luis) | `uniformeOk`, `audit_logs` |
| Candado | 46 bloqueos `JORNADA_NO_ABIERTA` (25–27 nov, 3 personas); desde el 21-11 entre semana: 0 sesiones de actividad sin entrada | `audit_logs`, `activity_work_sessions` |
| Comidas | 352 en 20 personas: 340 completas, 12 «en curso» sin regreso desde el 05-10; 84 regresos tarde (25 %) y 43 salidas fuera de ventana | `lunch_breaks` |
| Revisión de comidas | 113 con revisión: **97 PENDIENTE**, 16 APROBADA, 0 RECHAZADA. Revisó el id 1 (15, hasta el 29-10) y el id 39 (1). Ninguna revisada desde el 09-11 | `group by revisionEstado, revisadoPorId` |
| Reloj de actividad y comida | 185 de 340 comidas con una sesión de actividad abierta durante toda la comida | `activity_work_sessions` vs `lunch_breaks` |
| Horas extra | `overtime_approvals`: 40 filas, todas RECHAZADO el 16-11 23:38 por el id 1, nota «Descartada por dirección…: el control de horas extra empieza el 17-11». **0 filas desde el 17-11** | `group by estado`, `fecha >= '2026-11-17'` |
| Extra calculada sin decidir (aprox., desde el 17-11) | ≈43 h de salidas después de las 18:15 (34 días-persona, 11 personas) + ≈44 h de entradas antes de las 10:00 de la cuadrilla con horario 08–17 (32 días-persona, 5 personas) + ≈43 h de otros que entran antes de las 09:45 (25 días-persona). Orden de magnitud: 130 h | SQL con UTC-6 fijo; la API calcula la cifra exacta |
| Horarios | `work_schedules` 9 filas (08:00–17:00 L–V, escritas el 28-10 por el id 2). `horarios_dia` **0**, `plantillas_turno` **0**, `productividad_parametros` **0** | tablas |
| Festivos / guardias | 1 festivo propio (02-11); 16 guardias en 11 personas; 33 avisos de festivo | `dias_festivos`, `guardias` |
| RH y permisos | `incidencias_personal` 0 · `leave_requests` 0 · `solicitudes_aprobacion_rh` 0 | tablas |
| Avisos (45 días) | `ATTENDANCE_CHECKIN` 1,488 · `ATTENDANCE_FLAGGED` 978 · `ATTENDANCE_CHECKOUT` 900 · `LUNCH_CHECKIN` 771 · `LUNCH_CHECKOUT` 609 · `ATTENDANCE_ABSENCE` 243. Leídos: 40–61 % | `notifications` |
| KPIs guardados | 0 instantáneas por persona (`kpi_snapshots` solo trae `operations` y tráfico público) | `kpi_snapshots` |
| Alertas diarias de RH | `RH_ALERTAS_DIARIAS`: 0 notificaciones en toda la historia (hay 4 activos sin número y 5 sin jefe) | `notifications` |
| Política de módulos | `system_settings`: `rbac.module_roles = {"employee-payments":["ceo"]}`; `attendance.web_checkin_until.user.7 = 2026-12-01T23:59:00-06:00` | `system_settings` |
| Actividad de Tere (id 69) | Último inicio de sesión 17-11; 145 escrituras en 30 días, todas de sesión y chat; ninguna de asistencia, extras ni prenómina | `audit_logs` |

---

## 4. Tabla de brechas (ordenada por impacto y luego esfuerzo)

Impacto: 1 crítico (datos/dinero/expone) · 2 bloqueante · 3 silencioso · 4 fricción · 5 pulido. «Decide»: agente o Adam.

| # | Módulo | Perfil | Plataforma | Brecha | Evidencia | Imp. | Esf. | Decide | ¿Cambia lo visual? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Horarios | Cualquier empleado (ing_campo, soporte…) | API | **Cualquiera puede escribirse su propio horario** con `POST /me/kpis/horarios`: el controlador solo pide estar logueado y el servicio solo revisa que la persona esté en su alcance, y el alcance de un empleado incluye a sí mismo. El horario propio cambia retardos, tolerancia (hasta 180 min), días laborables, extra, recordatorio de entrada y ventana de comida. La otra puerta (`/attendance/horarios/programar`) sí prohíbe el propio. Ejecuté `guardarHorario` con un ing_campo sobre sí mismo: «Horario guardado». Hoy no hay abuso (9 filas, 0 autoeditadas; queda `WorkSchedule/HORARIO_PROPIO` en audit) | `me/me.controller.ts:888-904`, `me/horas-extra.service.ts:189-264` (sin comprobación de sí mismo), contraste `attendance/horario/permisos-horario.ts:63`; prod `work_schedules` | 1 | S | agente | no |
| 2 | Horas extra | RH (Tere) | API | **RH puede aprobar o rechazar la extra de cualquiera**: `esDeTodaLaEmpresa` devuelve true para `roleKey 'rh'` (se agregó el 18-11 para ver métricas) y `exigirSuperior` lo usa como «dirección». La regla de Adam del 29-10 dice que RH sin ser jefe no la decide y el propio spec se llama «la contadora o RH sin ser su jefe no», pero solo prueba con rol `administrativo`. Ejecuté `decide` con `rh` sobre una fila de ing_campo: `APROBADO` | `me/equipo-alcance.ts:69-72`, `overtime/overtime-approvals.service.ts:260-277`, `overtime/overtime-approvals.decide.spec.ts:30-36`; guardas: `approve/reject` 200 para rh | 1 | S | Adam (¿Tere decide extras?) + agente | no |
| 3 | Horas extra | Todo jefe | API | **La segunda puerta (`POST /me/kpis/horas-extra`) pisa decisiones y no topa los minutos.** `upsert` re-decide cualquier día aunque ya esté APROBADO/RECHAZADO (el descarte de dirección del 16-11 se puede revertir sin dejar más rastro que auditoría) y acepta cualquier cantidad hasta 720 min aunque el calculado sea 10. La otra puerta (`/overtime-approvals/:id`) solo decide filas PENDIENTE. Dos puertas, dos reglas | `me/horas-extra.service.ts:84-91,97-115`, `overtime-approvals.service.ts:291-293`, tope en pago `employee-payments/prenomina-amount.ts:68-72` | 1 | S | agente | no |
| 4 | Asistencia (todos) | Quien tiene `attendance.manage` sin ser jefe de todos: ing_soporte (5 activos), enc_soporte, coord_operaciones, coord_admin, arquitecto, dir_operaciones | API, web, apps | **`attendance.manage` abre a toda la empresa y el recorte es del cliente.** Con el permiso: `GET attendance/hierarchy/range` devuelve a todos con foto, GPS, dispositivo y actividades si no mandas `scope=subtree` (la web legado `hr/attendance` y otras cuatro pantallas ni lo mandan; el comentario de Android lo admite); `GET attendance/for-user?userId=` cualquiera; `GET /lunch-breaks`, `/lunch-breaks/users` y `/today` toda la empresa con fotos y justificaciones y el rol completo; `GET /attendance-rejections` todos los rechazos con coordenadas y teléfono (no lo llama ningún cliente); `GET attendance/hybrid` contraste con accesos de toda la empresa. Guardas ejecutadas: ing_soporte da 200 en los seis | `attendance/attendance.controller.ts:320-331,360-381,396-413`, `attendance.service.ts:2933-2956,3012,3053-3056`, `attendance/lunch/lunch-breaks.controller.ts:33-52,128-152`, `lunch-breaks.service.ts:612-631`, `overtime/overtime-approvals.controller.ts:84-93`, `overtime-approvals.service.ts:309-336`, permisos en `auth/auth.service.ts:657,763,784`, `ConsoleApi.kt:657-662` | 1 | M | agente (regla ya decidida: «dirección ve todo, el usuario solo lo propio») | no |
| 5 | Horarios / candado | Luis (Supervisor General) | Web, Android | **El 01-12 a las 23:59 se le cierra la ventana web con la que checa su entrada** (`attendance.web_checkin_until.user.7`), su app publicada no trae el botón de entrada, y `JORNADA_EXENTOS` no está en el compose. Sin entrada, el candado le bloquea todas las escrituras (409 `JORNADA_NO_ABIERTA`) a quien programa a todos. 10 de sus 10 checadas de esta semana son WEB | prod `system_settings`; `.ai/RELEVO.md:1593-1594`; `attendance/candado-jornada.ts:96-104` | 2 | S (renovar ventana) / M (publicar app) | agente renueva; Adam autoriza publicar tiendas | no |
| 6 | Prenómina | Tere (RH), Liz | Web, API | **La prenómina de horas es 403 para RH y Liz** aunque la pantalla abre: `employee-payments/preview-period` pasa el RBAC pero la política de empresa lo limita a `ceo`; `pre-nomina`, su Excel y `sugerencia-nomina` piden `contabilidad.view` (RH no lo tiene). El propio comentario del controlador dice «las horas siguen siendo de RH y contabilidad». `PrenominaPanel` además dispara `upsert-candidates` en cada carga. El Excel «Pre-nómina» del Desempeño también da 403 a RH | `employee-payments/employee-payments.controller.ts:83-96,186-209`, `common/tenant/module-policy.ts:94-104`, `lib/rbac/page-matrix.ts:609-622`, `components/prenomina/PrenominaPanel.tsx:166-170`, `lib/asistencia-confiable-api.ts:221-231`; guardas: `preNomina`, `preNominaExcel`, `sugerenciaNomina` 403 para rh | 2 | M | Adam (qué ve RH: horas sin montos) + agente | sí (vista de horas para RH) |
| 7 | Horas extra | Luis, Christian, Tere | Web, Android, iOS | **Nadie decide las extras y no hay dónde hacerlo en lote.** Desde el 17-11: 0 filas. Decidir exige abrir la ficha de cada persona (`indicadores/[userId]`), día por día, sin motivo; el panel de prenómina solo sirve al ceo. Ni Android ni iOS llaman `kpis/horas-extra`. Luis, que es quien más sabe quién se quedó, no tiene bandeja ni teléfono | `components/kpis/HorasExtraPorAprobar.tsx:93-107,163-190` (sin `nota`, un día por vez), `app/(panels)/erp/asistencias/indicadores/[userId]/page.tsx:283`; prod `overtime_approvals`; `grep` de apps: 0 | 2 | L | Adam (bandeja y regla) | **sí: muestra** |
| 8 | Horas extra | Dirección, cuadrilla | API | **La regla «extra = fuera de 10–18» pone 2 h de extra diaria a quien entra a las 08:00 por su horario.** `resumenJornada` cuenta extra contra 10–18 «aunque el horario citado caiga ahí»; ejecuté `calculaKpisPersona` con horario propio 08–17 y entrada 08:00: `minutosExtra = 120`. Son 5 personas y 32 días desde el 17-11 (≈44 h). Con el tope LFT (9 h dobles por semana, el resto triple) un día aprobado cuesta de 2× a 3× | `attendance/horario/resumen-jornada.ts:4-7`, `employee-payments/prenomina-amount.ts:14-47`, `me/kpis-equipo.ts:1700-1735`; prod `work_schedules` + `Attendance` | 2 | M | Adam (¿el extra se mide contra su horario?) | no |
| 9 | Asistencia | RH (Tere) | Web, API | **La ficha de persona de RRHH no puede cargar las checadas**: `GET attendance/for-user` pide `attendance.manage`, que RH no tiene (sí lo tiene un ing_soporte). La pantalla lo traga como «error de checadas» | `attendance/attendance.controller.ts:320-322`, `app/(panels)/erp/hr/[id]/page.tsx:112-131`; guarda `forUser` 403 para rh | 3 | S | agente | no |
| 10 | Comidas | RH (Tere) | Web, API | **Tere no ve las comidas de nadie y le piden registrar la suya.** `equipo` solo reconoce supervisor general a ceo/plataforma/`console.admin` (RH sí es «toda la empresa» en asistencias); `debeRegistrar` solo exime a ceo/plataforma, aunque RH no checa y no recibe avisos de comida | `attendance/lunch/lunch-breaks.service.ts:420-436,512-523`, contraste `common/platform-accounts.ts:90-97` | 3 | S | agente | no |
| 11 | Comidas | Jefes | API | **Doce comidas «en curso» sin regreso desde el 05-10** y ninguna tarea las cierra (el cron solo avisa). Los KPIs las completan con un valor por omisión sin decirlo | prod `lunch_breaks status='IN_PROGRESS'` (12, fechas 05-10 a 25-11); `lunch/lunch-breaks.cron.service.ts:39`; `me/kpis-equipo.ts:1581-1587` | 3 | S | agente | no |
| 12 | Rechazos | Jefes, RH | API, web | **Lista cortada sin avisar y duplicada**: `attendance/rechazos` toma 300 sin decir cuántos faltan; existe una copia (`/attendance-rejections`, 500, sin alcance, sin cliente). La web solo enseña un día; el filtro de motivos omite «sin permiso de ubicación» y «ubicación apagada» (12 de 80). Hoy caben (80), pero el tope es mudo | `attendance.service.ts:1088`, `overtime-approvals.service.ts:328-335`, `components/asistencias/ChecadasRechazadas.tsx:30-39`, `app/(panels)/erp/asistencias/page.tsx:1096` | 3 | S | agente | poco |
| 13 | Comidas / actividades | Todos, costos | API | **El reloj de la actividad no se pausa al salir a comer**: 185 de 340 comidas tienen una sesión abierta durante toda la comida. Los KPIs restan la comida (intersección), pero las sesiones y el libro de costos usan `endedAt - startedAt` sin restarla | `lunch-breaks.service.ts` (ninguna referencia a sesiones), `activities/sessions/activity-sessions.service.ts`, `costos/libro-costos.service.ts:77-81`; prod (consulta en §3) | 3 | M | agente (si pausa automática) / Adam | poco |
| 14 | Asistencia | Dirección, Luis, RH | Web, Android, iOS | **«Sin checada» se calcula en el cliente y no conoce festivo, permiso, día de descanso ni horario.** En festivo y entre semana con vacaciones sale rojo; solo el fin de semana se atenúa. Las 5 cuentas que nunca entraron (ids 42–46) cuentan como ausentes cada día (≈22 % del «sin checada» de dirección) | `app/(panels)/erp/asistencias/page.tsx:460-468,490-499`, `ConsoleAttendanceScreen.kt:241`, `AsistenciasReglas.swift:366`, `attendance.service.ts:3012-3016` (solo excluye `sinChecador`) | 3 | M | agente | no |
| 15 | Validación de checadas | Dirección, Luis, RH | Web, API | **241 checadas (20 %) en REVISAR o PENDIENTE sin forma de resolverlas**: no hay botón «dar por buena» ni cola «Por revisar»; la única salida es corregir la hora (3 veces). Las 91 PENDIENTE son 65 de navegador temporal y 24 sin conexión que nunca se confirman. Lo único que hay son 978 avisos (45 % sin leer) | `attendance.service.ts:1919` (único `validacion:'OK'`), `app/(panels)/erp/asistencias/page.tsx:994-1002` (chips solo por estado); prod `Attendance` | 3 | M | agente + Adam | **sí: cola «Por revisar»** |
| 16 | Comidas | Jefes | Web, API, apps | **Revisión de comidas a destiempo sin cola**: `equipo` solo devuelve un día; 97 de 113 quedan pendientes (el 86 %, desde el 29-09). Aprobar o rechazar no cambia horas, KPIs ni nómina (la hora restada es la real); así que nadie ve para qué sirve | `lunch-breaks.service.ts:420-471`, `components/asistencias/ComidasPanel.tsx:816-817`; prod; `hr/hr.service.ts:410` es el único consumo | 3 | M | Adam (qué decide la aprobación) | sí |
| 17 | Rechazos | Personal de campo, jefes | Web, API | **Una checada sin conexión de más de 12 h se pierde**: 19 casos en 11 personas (24 % de los rechazos). El jefe debe volver a teclearla en «Registrar checada» (solo web) con motivo de 10 caracteres; no existe «convertir el rechazo en checada» con la hora que traía | `attendance/asistencia-confiable.ts:103-111`, `attendance.service.ts:2278-2290`, `RegistroAsistido.tsx`; prod `attendance_rejections` | 3 | M | agente | sí (botón en el rechazo) |
| 18 | Justificaciones | Tere, personal | Web, apps, API | **Solo Christian justifica faltas** (1 en 59 días) y solo él marca festivos; RH no puede y la persona no puede pedirlo ni adjuntar justificante. No hay permisos, vacaciones ni incapacidades en uso (0 filas en las tres tablas) | `attendance/attendance-justifications.service.ts:15-16,41-43`, `festivos/festivos.service.ts:27,39-41`; prod | 3 | M | Adam | sí |
| 19 | Horarios | Luis, Tere | Web, API | **Dos sistemas de horario que no se hablan.** «Por semana» (`horarios_dia`, `/attendance/horarios/*`, 0 filas) lo leen recordatorio, comida y cierre, pero no KPIs, extras ni retardos; «El de siempre» (`work_schedules`) sí. Programar un turno semanal no cambiaría nada de lo que se mide. Y la regla de quién edita es contraria (ver #1) | `me/kpis-equipo.service.ts:692`, `overtime-approvals.service.ts:188` (usa solo la plantilla, ni siquiera el horario propio), `common/tenant/modelos-fuera-de-alcance.ts:91`; prod 0 filas | 3 | L | Adam + agente | **sí: una sola pantalla de horario** |
| 20 | Salidas olvidadas | Personal, dirección | Web, apps, API | **16 % de las salidas las inventa el cierre automático** (25 % desde el 17-11; dos personas, 43). Solo se marca REVISAR: no hay reporte «quién olvida salir», ni la persona puede confirmar su hora real desde el teléfono; solo dirección y RH corrigen | `attendance/attendance-cierre.cron.service.ts:25-37`, `attendance.service.ts:1888-1891`; prod | 3 | M | Adam (¿solicitud de corrección de la persona?) | sí |
| 21 | Teléfono | Luis, Christian | Android, iOS | **El jefe no puede en el teléfono**: registrar la checada de alguien, corregir una hora, marcar uniforme (98 veces por web en 60 días), ver rechazos, decidir extras, ver «El de siempre» ni programar el horario. Android/iOS solo leen el día del equipo, justifican (Christian), revisan comidas y extienden/recortan el horario del día | `ConsoleApi.kt:663-700`, `HorariosApi.kt:15-24`, `ComidasApi.kt:115-127`, `AsistenciasRepository.swift:298-329`; ninguna llamada a `registro-asistido`, `correccion`, `uniforme`, `rechazos`, `kpis/horas-extra`, `kpis/horarios` | 3 | L | agente + Adam (visto bueno de la muestra) | **sí: muestra** |
| 22 | RH | Tere | API | **Las «Alertas de personal» diarias nunca han salido** (0 notificaciones `RH_ALERTAS_DIARIAS`) aunque hay 4 activos sin número NEX y 5 sin jefe. El cron traga el error por empresa. Causa no confirmada | `hr/alertas/rh-alertas.service.ts:24-38,112-124`; prod `notifications` | 3 | S | agente (hipótesis: revisar `docker logs nexara-api`) | no |
| 23 | Horas extra | Jefes | Web | **Rechazar una extra no pide ni guarda motivo** (la API acepta `nota`; la pantalla no la manda), y quien se quedó no se entera por qué | `components/kpis/HorasExtraPorAprobar.tsx:93-107`, `lib/asistencia-confiable-api.ts` (`decidirHorasExtra`) | 4 | S | agente | poco |
| 24 | Asistencia | RH | API | **`hierarchy/range` sin tope de rango y con 3-4 consultas por persona** (N+1); cada llamada hace unas 120 consultas (4 por persona, 29 personas) y cada una puede toparse a 5,000 filas sin aviso si el rango es largo. El KPI sí topa a 93 días | `attendance.service.ts:3129-3188`, `me/kpis-equipo.service.ts:46` | 4 | S | agente | no |
| 25 | Avisos | Jefes | API | **Ruido**: ~5,000 avisos de checada/comida en 45 días (cada entrada, salida y comida de cada persona llega a su cadena de jefes), 40–61 % leídos. No hay resumen diario «hoy» con excepciones | prod `notifications` | 4 | M | Adam (qué avisar) | poco |
| 26 | Asistencia | Dirección, RH | Web | **Sin exportar la lista del día ni vista de semana/mes por persona** en Asistencias; el periodo largo solo está en Desempeño (Excel de KPIs y de prenómina) | `app/(panels)/erp/asistencias/page.tsx` (sin `ListExportActions`; `DateInput` de un solo día), `me/me.controller.ts:732-818` | 4 | M | agente | **sí** |
| 27 | Comidas / KPIs | Personal | Web, apps | **La persona no ve sus propias extras (aprobada/rechazada/pendiente), sus rechazos de checada ni su semana de horas** en Desempeño ni en el teléfono; `TuDesempeno` muestra tres cifras y se oculta si falla | `components/kpis/TuDesempeno.tsx:13-61`; `GET me/kpis/horas-extra` y `attendance/rechazos` existen para uno mismo pero ningún cliente los usa | 4 | M | agente | sí |
| 28 | KPIs | Dirección | API | **Sin historial y con recálculo del equipo por consulta**: cada `getPersona` calcula a todo el alcance; no hay instantánea por semana (comparar contra la anterior exige recalcular) | `me/kpis-equipo.service.ts:398-413`; prod `kpi_snapshots` | 4 | M | agente | no |
| 29 | Pantallas viejas | Todos | Web | **Siguen vivas pantallas duplicadas**: `/erp/hr/attendance` y `/erp/hr/lunch-breaks` (legado) y dos tableros de KPIs de personas (`/erp/hr/kpis` «Indicadores de personas» y `/erp/asistencias/indicadores` «Desempeño»), con reglas de alcance distintas | `app/(panels)/erp/hr/attendance/page.tsx:503` (sin `scope`), `lib/legacy-path-remap.ts:165-171`, `app/(panels)/erp/hr/kpis/page.tsx` | 4 | M | agente + Adam | poco |
| 30 | Prenómina | Tere | Web | Lista y botones sin permiso: Aprobar/Rechazar se pintan con `HR_MANAGE`, pero la API solo deja a un jefe (o dirección, o RH hoy por #2). Liz los ve y le da 403 | `app/(panels)/erp/hr/prenomina/page.tsx:9-12`, `PrenominaPanel.tsx:412-421`, `overtime-approvals.service.ts:277` | 4 | S | agente | no |
| 31 | Asistencia | ing_soporte | Web | Quien no tiene gente a cargo (ing_soporte lo tiene por `manage_register`) ve «Equipo del día» vacío y «Nadie en tu equipo» | `lib/section-views.ts:916-938`, `asistencias/page.tsx:1064-1066` | 5 | S | agente | no |
| 32 | Varios | — | Web | Errores tragados menores: `TuDesempeno.tsx:27` (a propósito), `SalidasDeshechas.tsx:29`, `asistencias/page.tsx:362,398` (historial como vacío), `AvisoGuardia.tsx:39` | archivos citados | 5 | S | agente | no |
| 33 | Prenómina | Contabilidad | API | Constantes de ley fijas sin vigencia por año: 9 h dobles por semana, 480 min × 5 días | `employee-payments/prenomina-amount.ts:14-23` | 5 | S | agente + contadora | no |
| 34 | Android | Personal | Android | `esUbicacionSimulada` devuelve true con cualquier 422; hoy el texto de ayuda lo salva, pero un 422 nuevo caería en el diálogo de GPS falso | `ui/console/screens/AttendanceCheckIn.kt:98-103` | 5 | S | agente | no |
| 35 | Pruebas | — | API | El spec de Tere (`rh-plantilla-tere.spec.ts`) solo prueba usuarios y `hierarchy/range`: no cubre prenómina, `for-user`, comidas ni extras; el de extras no prueba `rh` | `common/rbac/rh-plantilla-tere.spec.ts`, `overtime-approvals.decide.spec.ts` | 5 | S | agente | no |

---

## 5. Qué puede hacer cada perfil hoy, y qué le falta

Fuente: guardas ejecutadas por rol (§7), código de las apps y producción. «Falta» = lo que necesita para hacer su trabajo de punta a punta.

| Perfil | Web hoy | Android / iOS hoy | Le falta |
|---|---|---|---|
| **Christian y Getzemani (dirección)** | Ven todo el día de la empresa; justifican faltas, marcan festivos, corrigen horas, registran checadas, revisan comidas, ven recorrido GPS (solo Christian), aprueban extras por ficha, mapa en vivo | Día del equipo, justificar, revisar comidas, extender/recortar horario | Cola «por revisar» (checadas, rechazos, comidas, extras) en un solo lugar; vista de semana/mes; extras en lote y desde el teléfono; resumen diario en vez de 5,000 avisos (#7, #15, #16, #25, #26). Hay 5 cuentas activas con rol `ceo`; no verifiqué cuál es la de Getzemani |
| **Luis (id 7, Supervisor General)** | Tablero de su organigrama, uniforme (76 de 98 marcas), registrar y corregir, programar guardias, comidas de su gente, extras por ficha. No puede ver prenómina | Día del equipo y comidas; solo checa por la web hasta el 01-12 | Teléfono con registrar checada, uniforme, rechazos y extras; bandeja de extras; que su entrada no se cierre el 02-12 (#5, #7, #21). Tiene `console.admin` (ve a toda la empresa) |
| **Liz (id 68, coord_admin)** | Tiene `hr.manage`, `attendance.manage` y `contabilidad.view`; ve Prenómina | Como persona de oficina | Prenómina 403 y botones de extras con 403 (#6, #30) |
| **Tere (id 69, rh)** | Tablero de asistencia de toda la empresa por día; corrige horas y registra checadas; KPIs de todos; lista de extras | Nada de gestión | Prenómina de horas, ficha con checadas, comidas, justificar faltas, alertas, aprobar solo si Adam lo decide (#2, #6, #9, #10, #18, #22) |
| **Iván (almacén)** | Sin función propia en este grupo; checa como persona | Igual | No aplica |
| **Personal de campo (ing_campo, soporte, coordinadores)** | Solo lo propio: «Mi jornada» (en web solo si hay ventana), «Mi horario», comidas, Desempeño; ing_soporte tiene permisos de jefe sin gente a cargo (#4, #31) | Checar con GPS y foto, comida con foto, deshacer salida 10 min, mi horario, KPIs | No ven sus extras ni sus rechazos; no pueden pedir corrección ni justificar; sin «solicitar guardia» desde el teléfono (25 intentos en fin de semana rechazados); #17, #20, #27 |

---

## 6. Paridad (web, Android, iOS)

| Función | Web | Android | iOS |
|---|---|---|---|
| Checar entrada/salida con foto y GPS, offline con cola, 422 con texto | no (solo ventana temporal) | hecho | hecho |
| Deshacer mi salida (10 min) | hecho | hecho | hecho |
| Equipo del día, justificar (Christian) | hecho | hecho | hecho |
| Registrar la checada de otro (`registro-asistido`) | hecho | **falta** | **falta** |
| Corregir hora, marcar uniforme, ver rechazos | hecho | **falta** | **falta** |
| Horario de la persona: ver, extender/recortar el día | hecho | hecho | hecho |
| Horario: programar, «El de siempre», plantillas | hecho | **falta** | **falta** |
| Comidas: registrar y revisar | hecho | hecho | hecho |
| Decidir horas extra | hecho (por ficha) | **falta** | **falta** |
| Prenómina / Excel | hecho (para ceo) | no aplica (decisión pendiente) | no aplica |
| Desempeño del equipo | hecho | solo lectura | solo lectura |

Cierre por plataforma de lo auditado: Web hecho con brechas, API hecho con brechas de permisos, Android/iOS pendiente en jefe y extras.

---

## 7. Evidencia de guardas (ejecutada, no leída)

Técnica: jest con la configuración del repo y `--roots` hacia una carpeta temporal fuera del repo; lee los metadatos `rbac` de cada controlador y los permisos de `AuthService.resolveUserPermissions` por rol. Es la autoridad de `@RBAC`; lo que se comprueba dentro del servicio (hijos, equipo, política de módulo) está marcado aparte.

| Método | rh | dir_ops | coord_admin | coord_ops | enc_soporte | ing_soporte | ing_campo | administrativo | arquitecto | ceo |
|---|---|---|---|---|---|---|---|---|---|---|
| `attendance/for-user` | 403 | 200 | 200 | 200 | 200 | **200** | 403 | 403 | 200 | 200 |
| `attendance/hierarchy/range` | 200 | 200 | 200 | 200 | 200 | **200** | 403 | 403 | 200 | 200 |
| `attendance/hybrid` | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 |
| `lunch-breaks/users`, `/today` | 403 | 200 | 200 | 200 | 200 | **200** | 403 | 403 | 200 | 200 |
| `attendance-rejections` | 200 | 200 | 200 | 200 | 200 | **200** | 403 | 403 | 200 | 200 |
| `attendance/registro-asistido`, `correccion` | 200 | 200 | 200 | 200 | 200 | 200 | 403 | 403 | 200 | 200 |
| `overtime-approvals` list | 200 | 403 | 200 | 403 | 403 | 403 | 403 | 200 | 403 | 200 |
| `overtime-approvals/:id/approve` | 200 | 403 | 200 | 403 | 403 | 403 | 403 | 403 | 403 | 200 |
| `employee-payments/pre-nomina` (+Excel, sugerencia) | **403** | 403 | 200 | 403 | 403 | 403 | 403 | 200 | 403 | 200 |
| `employee-payments/preview-period` | 200 (luego **403 por política**) | 403 | 200 (luego 403) | 403 | 403 | 403 | 403 | 200 (luego 403) | 403 | 200 |
| `esDeTodaLaEmpresa` | **true** | false | false | false | false | false | false | false | false | true |

Ejecutado además (servicio real, prisma simulado): `guardarHorario` de ing_campo sobre sí mismo → «Horario guardado»; `decidir` de ing_campo sobre sí mismo → rechazado «Nadie aprueba sus propias horas extra»; `decide` de `rh` sobre una fila de ing_campo → APROBADO; `calculaKpisPersona` con horario propio 08:00–17:00 y checadas 08:00–17:00 → `minutosExtra = 120`.

---

## 8. Comparación con un producto líder (Buk, Runa, Factorial, Kenjo, Deputy)

Lo que ya tiene NEXARA y no es común: candado «sin entrada no se trabaja», ubicación obligatoria, anti-GPS falso, uniforme en la foto, índice «en tiempo y forma».

Microfunciones que faltan, de mayor a menor valor para Adam:
1. **Bandeja de excepciones** (sin entrada, REVISAR, rechazos, comidas a destiempo, extras por decidir, salida olvidada) con acción en un toque y en lote, por perfil (#7, #15, #16).
2. **Solicitudes de la persona**: justificar, corregir hora, pedir guardia, permiso, vacaciones con saldo, incapacidad con evidencia; con aprobación del jefe y calendario de ausencias del equipo (#18, #20; las tablas existen y están en 0).
3. **Cierre de periodo de asistencia** con firma del jefe y de RH (congela las horas antes de nómina).
4. **Tolerancias y retardos acumulados** configurables (p. ej. «3 retardos = falta») y banco de horas opcional.
5. **Vista calendario semana/mes** por persona y por equipo, con exportes (#26).
6. **Horario unificado**: plantillas de turno, turnos rotativos y cobertura en una pantalla (#19).
7. **Registro electrónico de jornada** (obligatorio desde 2027 según la guía de dominio): diseñar ahora para no rehacer.
8. **Resumen diario** de excepciones por correo o push en lugar de un aviso por evento (#25).

---

## 9. Qué necesita una muestra visual para Adam y qué es arreglo puro

**Necesita muestra visual (no se construye sin su sí):**
- Bandeja «Por decidir» de horas extra, web y teléfono, con lote y motivo (#7, #23).
- Cola «Por revisar» (checadas REVISAR/PENDIENTE, rechazos con «convertir en checada», comidas a destiempo) (#15, #16, #17).
- Vista de RH de prenómina de horas, sin montos, y su Excel (#6).
- Pantalla única de horario (el de siempre + por semana + plantillas) (#19).
- «Mi mes» de la persona: horas, retardos, extras, rechazos, solicitudes (#27, #18, #20).
- Teléfono del jefe: registrar checada, corregir, uniforme, extras (#21).
- Semana/mes por persona y exportes de asistencia (#26).

**Arreglo puro, sin cambio visible (el agente puede hacerlo ya, con prueba):**
- #1 bloquear que alguien se escriba su horario (y que el horario base use la misma regla que «Por semana»).
- #3 que `decidir` no pise decisiones ni acepte más minutos que los calculados, y use una sola regla con la otra puerta.
- #4 que `attendance.manage` no abra a toda la empresa: aplicar el alcance en el servidor (`scope` forzado) en `hierarchy/range`, `for-user`, `lunch-breaks*`, `hybrid` y borrar `attendance-rejections`.
- #9, #10 que RH lea las checadas y comidas de su empresa y no tenga que registrar comida.
- #11 cerrar comidas olvidadas, #12 topes con aviso y filtros completos, #14 «sin checada» calculado en el servidor, #22 cron RH, #24, #30–#35.
- Renovar la ventana web de Luis (parte de #5) hasta la publicación de la app.

---

## 10. Decisiones de Adam (con mi recomendación)

1. **¿Tere decide horas extra?** Recomiendo que no: que decida el jefe de la persona o dirección (regla del 29-10). Efecto: cierro la puerta de RH (#2).
2. **¿Qué ve RH de la prenómina?** Recomiendo horas y extras aprobadas sin montos, y los montos solo para dirección como hoy. Efecto: se destraba la pantalla de Tere (#6).
3. **¿El extra se mide contra el horario de la persona?** Recomiendo sí, para la cuadrilla 08–17: hoy suman unas 44 h de «extra» pendiente desde el 17-11 solo por entrar a las 08:00 (#8). Si la regla del 10–18 debe quedarse, entonces las 08:00–10:00 hay que decidirlas una por una.
4. **¿Quién justifica faltas y marca festivos?** Recomiendo Christian y Tere (RH) (#18).
5. **¿Qué decide la aprobación de una comida a destiempo?** Recomiendo que descuente solo lo que pasó de la ventana si se rechaza, y si no, quitar el paso (#16).
6. **¿Se publican las apps ya o se renueva la ventana web de Luis una semana más?** Renovar es seguro y barato; publicar pide su sí (#5).
7. **¿Permitimos que la persona pida corrección de hora o justifique?** Recomiendo sí, con aprobación del jefe (#17, #18, #20).
8. **¿El reloj de la actividad se pausa al salir a comer?** Recomiendo pausa automática al salir y reanudar al regresar (#13).

---

## 11. Lo que sí está bien (para no rehacerlo)

- Integridad: 596 jornadas = 596 entradas; `totalMinutes` cuadra en el 100 %; ningún día con dos entradas o dos salidas.
- Candado: entre semana desde el 21-11 hay 0 sesiones de actividad sin entrada; 46 bloqueos registrados.
- Crons con salida comprobada en producción: cierre automático (96 cierres), recordatorio de entrada (243 avisos), avisos de comida (276), avisos de festivo (33).
- Ubicación obligatoria (80 rechazos con motivo) y anti-viaje imposible; 422 con texto que las apps muestran.
- Correcciones con antes/después/motivo/quién y aviso a la persona; registro asistido nace en REVISAR con motivo ≥ 10 caracteres.
- Uniforme: vivo desde la semana 47 (58 de 73 revisadas en la 48).
- Alcance de KPIs: fuera de alcance da 404 (`kpis-equipo.service.ts:406`), la cuenta de plataforma y Tere/Liz no se miden.
- Estados de pantalla en Asistencias, Comidas y Rechazadas: cargando con esqueleto, vacío con acción, error con «Reintentar» (`asistencias/page.tsx:974-1082`).
- Guardias, festivos y horario programado vuelven a validar permiso dentro del servicio (no solo en el controlador).
- Pruebas existentes: 74 specs en `attendance/`, `me/`, `overtime/`; el candado, la comida y la ubicación tienen casos de borde.

---

## 12. Riesgos y no comprobado

- No ejecuté la web ni las apps. Las guardas y reglas se comprobaron con jest (carpeta temporal fuera del repo) y prisma simulado; no probé HTTP contra la API real. La brecha #1 y #2 se ven en el servicio; la ruta HTTP solo exige sesión (no hay guardas globales en `app.module.ts`).
- Del uso solo hay escrituras (`audit_logs`); las lecturas de pantalla no quedan registradas, así que «nadie abre X» no es medible.
- Las cifras de extra aproximada usan UTC-6 fijo y no descuentan festivos ni horarios por día; la API da la cifra exacta.
- No sé qué versión de la app tiene Luis ni si la 1.1.0 (20) / 1.1 (13) ya trae el botón de entrada y el candado (#5): lo dice `RELEVO.md:1593` («llega con la próxima versión publicada»).
- #22 (alertas de RH) es hipótesis: el servicio y el módulo existen; no vi logs. Prueba: `docker logs nexara-api | grep "alertas RH"`.
- #13: no revisé el cálculo completo del libro de costos (es de otro grupo); sí que no resta comidas.
- No auditado a fondo: guardias y festivos (solo guardas), vacaciones/permisos/incapacidades (0 filas), control de nómina semanal, GPS de jornada.
- iOS no se compiló; la paridad iOS sale de leer el código y de los endpoints que llama.
- Puntos que dependen de la otra mitad de la suite (Actividades): el cierre «No cumplida» al salir y el turno de noche; sus pruebas existen, no las ejecuté.

---

## 13. Plan sugerido (si Adam dice «hazlo»)

1. **Esta semana, sin visto bueno visual:** #1, #3, #4, #9, #10, #11, #12, renovar la ventana de Luis, #30–#35 y pruebas por rol (un spec de guardas por perfil, como `rh-plantilla-tere.spec.ts`). Una rebanada por commit.
2. **Con la decisión de Adam sobre #2, #6, #8, #18:** cerrar la regla de extras y la vista de horas de RH.
3. **Con muestra visual:** bandeja de extras + cola «Por revisar» (web y teléfono), después horario unificado y «Mi mes».
4. **Después:** paridad del jefe en el teléfono (#21) y solicitudes de la persona (#17, #18, #20).

Paralelizable (archivos distintos): API de guardas (`attendance/*`, `lunch/*`, `overtime/*`) por un lado; web de Asistencias y KPIs por otro; apps al final.
