# RELEVO

> **Nexara Piloto (lo que se está construyendo desde el 27-11-2026):** antes de seguir, lee `docs/PILOTO-MANUAL-DE-TRABAJO.md` (cómo se trabaja: método, comandos, decisiones de Adam, estado y qué sigue) y `docs/PILOTO.md` (qué hace cada pieza y sus interruptores).

- **15-12 23:05 México / 16-12 05:05 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Punto 3.8: evidencia estándar por cantidades (antes y después por cámara, cable y tubería por tramo de máximo 30 m, NVR y racks). En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 04:30 UTC): «Arma los 87 a la perfección y despliégalo todo». 05:02 UTC volvió a preguntar «Como vas»; le contesté: 42 de 87 construidos, nada en producción, sin revisión a ojo, el despliegue no sale esta noche.
  - API: `activities/evidence/evidencia-estandar.ts` → `camposEstandar(cantidades, { tramoMaxM })` arma los campos de evidencia en este orden: tubería por tramos, cable por tramos («Cable · tramo 2 (30 a 60 m)»), una por cámara, una por NVR, una por rack; todos piden ANTES y DESPUÉS. Respeta el tope de 40 campos que ya tenía la actividad: si no cabe, lo dice (`cabe: false` y `aviso`) y no recorta en silencio. `EvidenciaEstandarService.proponer` lee el tramo de Parámetros y `POST /api/activities/evidencia-estandar` (permiso de gestionar actividades) solo calcula: no guarda nada.
  - Parámetro nuevo y activo: `evidencias.tramo_max_m` (grupo Evidencias, 30 m de fábrica, de 5 a 100). El catálogo queda en 42 reglas, 40 que el sistema ya lee y 2 «aún fijo» (`evidencias.foto_max_px`, `evidencias.foto_calidad`).
  - Web: en el editor de campos de evidencia (`components/ops/EvidenciaCamposEditor.tsx`) hay un renglón nuevo «Por cantidades» (Cámaras, Cable (m), Tubería (m), NVR, Racks y el botón «Generar puntos»); lo generado se suma a los campos que ya hubiera y se puede editar o borrar antes de guardar. Si el servidor falla o no cabe, avisa en el mismo renglón. `lib/evidencia-campos.ts`: `proponerCamposEstandar`, `sumarPropuesta`. Dos clases de CSS nuevas (`.cantidad`, `.cantidadT`) en la hoja del propio editor. **Es un agregado visible sin revisión a ojo**: va en la lista de pantallas por revisar desde la laptop antes del despliegue.
  - Verificado: pruebas primero y vistas fallar (API: el módulo no existía; web: 6). `npm run typecheck` 0 errores. Jest API completo (TZ México): 736 suites, 10,420 en verde (223 omitidas de siempre). Vitest web completo: 415 archivos, 3,552 en verde.
  - Aprendido: en vitest de este repo no se pone `mockReset()` en `beforeEach` junto con un mock que rechaza; con `clearMocks` y `restoreMocks` de la configuración basta, y el doble reinicio hace fallar la prueba con el error del mock.
  - Plataformas: API hecho. Web hecho. Android e iOS no aplica: lo generado son los mismos campos de evidencia que las apps ya llenan; quien arma la actividad lo hace en la web.
  - Cuenta de la lista: de los 9 que faltaban quedan 5 (3.14, 8.2, 2.1, 5.4, 9.1 y 9.2 cuentan como dos). Construidos: 43 de 87.
  - Siguiente acción literal: punto 3.14, entrada y salida del proyecto: revisar dónde vive `ActivityWorkSession` en `apps/api/src/activities` y `apps/api/src/attendance` para decidir si la entrada al proyecto ya es la sesión de trabajo de su actividad o hace falta un registro propio, con prueba primero. Después 8.2, 2.1, 5.4, 9.1 y 9.2, y actualizar el documento de auditoría con las filas ya construidas.

- **15-12 22:51 México / 16-12 04:51 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Puntos 3.2 y 3.12: proyectos actuales y anteriores; asistencias y herramienta prestada dentro del proyecto. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 04:30 UTC): «Arma los 87 a la perfección y despliégalo todo».
  - **3.2 (commit `95d0ce3`, solo web):** la lista de proyectos abre en «Actuales» (planeados, en curso y en pausa) y lo terminado y lo cancelado vive en el chip nuevo «Anteriores». Antes el chip se llamaba «Vigentes» y mezclaba los terminados. `?estado=ANTERIORES` funciona en la URL; los chips por estado siguen igual.
  - **3.12 (este commit):** el expediente (`GET /api/proyectos/:id/expediente`) gana `asistencias` (un renglón por día de México y por persona, armado con `activity_work_sessions` de las actividades del proyecto: desde, hasta, minutos, cuántas actividades y si sigue en curso; `asistenciasDelProyecto` en `proyecto-expediente.ts`) y `herramientas` (solicitudes con `proyectoId` del proyecto, o de una de sus actividades). Web: en la ficha, Trabajo › Horas suma la sección «Asistencias»; Dinero › Vehículos suma «Herramienta prestada» (solo si hay, para no apilar dos «sin datos»). Mismos renglones y estilos; sin CSS nuevo.
  - Con esto 3.12 queda con todo lo que pedía la lista (gastos, vehículos y préstamos, actividades, quién participa, planos, cotizaciones, asistencias). «Estadísticas» sigue siendo el Resumen y Costos de la ficha; no agregué nada ahí.
  - Verificado: pruebas primero y vistas fallar (API 6, web 3 de la sección y 1 de la lista). `npm run typecheck` 0 errores. Jest API completo (TZ México): 735 suites, 10,408 en verde (223 omitidas de siempre). Vitest web completo: 414 archivos, 3,546 en verde. Sin revisión a ojo: va en la lista de pantallas por revisar desde la laptop.
  - Plataformas: API hecho. Web hecho. Android e iOS pendiente: las apps no muestran el expediente del proyecto (ni Dinero ni Horas); entra en el punto 12.3 de paridad.
  - Siguiente acción literal: punto 3.14, entrada y salida del proyecto: revisar `apps/api/src/sessions` (o donde viva `ActivityWorkSession`) y `attendance` para ver si la entrada al proyecto ya es la sesión de trabajo de su actividad o hace falta un registro propio; después 3.8 (evidencia por cámara y por tramo de 30 m) en `apps/api/src/activities` y `evidence`.

- **15-12 22:43 México / 16-12 04:43 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Punto 3.15: la factura queda ligada a su proyecto y se ve dentro de él. En main, SIN desplegar. UNA migración (columna nueva y relleno de vacíos).**
  - Adam (16-12 04:30 UTC): «Arma los 87 a la perfección y despliégalo todo». 04:35 UTC preguntó «Cómo vas»; le contesté el avance.
  - Migración `20261216043455_factura_proyecto`: `invoices.proyectoId` (opcional, índice, llave foránea a `operational_projects` con `ON DELETE SET NULL`). **Ojo al desplegar: además rellena vacíos**: a las facturas existentes sin proyecto les pone el de su cotización (`cotizaciones.proyectoId`) y, si no, el de su actividad (`Activity.projectId`), misma empresa. No cambia ninguna liga existente ni borra nada. Probada: las dos migraciones de hoy aplican sobre una base vacía local (`prisma migrate deploy` completo) y el `migrate diff` contra el esquema no menciona `proyectoId` ni `tool_requests` (lo que sí lista es deriva vieja de otras tablas, no mía).
  - API: `accounting/factura-proyecto.ts` → `resolverProyectoDeFactura` (el elegido a mano si es de la empresa; si no, el de la cotización; si no, el de la actividad). `AccountingService.createInvoice` lo guarda, así que lo que sale de «Por facturar» queda ligado solo. `CreateInvoiceDto.proyectoId` opcional para la captura manual.
  - Expediente del proyecto (`GET /api/proyectos/:id/expediente`): nuevo `facturas { filas, resumen }` con las facturas a clientes ligadas directo, por una cotización del proyecto o por una actividad del proyecto; cada fila dice por cuál. `resumen` cuenta solo lo emitido (ni borradores ni canceladas ni notas de crédito): facturado, cobrado y por cobrar. **Solo para quien ya ve facturas** (`invoicing.view`, `contabilidad.view`, `console.admin` o superadmin, `puedeVerFacturas`); a los demás les llega `facturas: null` y ni se consulta. Los montos además pasan por `OcultarMontosInterceptor` como los de cotizaciones.
  - Web: en la ficha del proyecto, pestaña Cotizaciones (grupo Dinero), sección «Facturas» debajo de las cotizaciones, con el mismo renglón y estilos (sin CSS nuevo); cada factura abre `/erp/invoicing/<id>` y regresa. Si el servidor manda `null`, la sección no existe.
  - Verificado: pruebas primero y vistas fallar (API 9 más la suite del resolvedor, web 2). `npm run typecheck` 0 errores. Jest API completo (TZ México): 735 suites, 10,402 en verde (223 omitidas de siempre). Vitest web completo: 413 archivos, 3,541 en verde. Sin revisión a ojo: va en la lista de pantallas por revisar desde la laptop.
  - Plataformas: API hecho. Web hecho. Android e iOS no aplica (las apps no muestran facturas ni el grupo Dinero del proyecto).
  - Pendiente de este punto: en la captura manual de factura de la web (`/erp/invoicing`) no hay selector de proyecto; el servidor ya lo acepta.
  - Siguiente acción literal: punto 3.12, asistencias dentro del proyecto: en `proyecto-expediente.service.ts` sumar quién registró entrada en las actividades del proyecto, y punto 3.2 (proyectos anteriores) en `apps/web/app/(panels)/erp/proyectos/page.tsx`, con prueba primero.

- **15-12 22:32 México / 16-12 04:32 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Punto 10.5: la herramienta se pide con propósito (proyecto, servicio u operativo). Commit `3fe3ef3`, en main, SIN desplegar. UNA migración que solo agrega columnas.**
  - Adam (16-12 04:30 UTC, en el chat del proyecto): «Arma los 87 a la perfección y despliégalo todo». Lo leo así: primero construir y revisar los 87 puntos, después un solo despliegue de noche con respaldo y el movimiento de datos ya ensayado. Su mensaje es el sí del despliegue; las 7 decisiones del documento de análisis siguen sin respuesta y lo que depende de ellas queda con el comportamiento de fábrica.
  - Migración `20261216042202_herramienta_proposito`: `tool_requests` gana `destino` (PROYECTO | SERVICIO | OPERATIVO), `proyectoId` y `servicioClienteId`, las tres opcionales, con índice y llave foránea (`ON DELETE SET NULL`). Nada se borra; las solicitudes viejas quedan con los tres en nulo.
  - API: `ToolRequestsService.create` valida el propósito con la misma regla de viáticos y vehículos (`limpiarDestino`), busca el proyecto y el cliente de servicio en la empresa (cliente archivado no pasa) y lo guarda. Sin propósito la solicitud sigue pasando: una app vieja no se rompe. `GET /api/tool-requests/destinos` (permiso de pedir o ver herramientas, en `url-matrix.ts`) da los proyectos vivos y los clientes de servicio vigentes. Todas las listas de solicitudes traen el proyecto (id y título) y el cliente de servicio (id y nombre).
  - Web: `ToolRequestForm` pide «¿Para qué es?» (obligatorio) y, según el caso, el proyecto o el cliente de servicio; mismos campos y estilos que ya tenía el formulario, sin CSS nuevo. «Mis préstamos», el visor de evidencia y la tabla de quien aprueba dicen el propósito (`paraQueSePide`, `propositoLabel` en `lib/tool-requests-api.ts`).
  - Verificado: pruebas primero y vistas fallar (API 10, web 7 de la librería y 3 del formulario contra el formulario viejo). `npm run typecheck` 0 errores. Jest API completo (TZ México): 733 suites, 10,387 en verde (223 omitidas de siempre). Vitest web completo: 412 archivos, 3,538 en verde. Sin revisión a ojo (los servidores locales de esta sesión ya no se pueden levantar): queda en la lista de pantallas por revisar desde la laptop antes del despliegue.
  - Plataformas: API hecho. Web hecho. Android e iOS pendiente: su formulario de solicitud todavía no manda el propósito (el servidor lo acepta vacío); falta el selector en las dos apps.
  - Siguiente acción literal: punto 3.15, factura ligada al proyecto: abrir el modelo de la factura en `schema.prisma` y `apps/api/src/projects/proyecto-expediente.service.ts`, con prueba primero.

- **15-12 22:20 México / 16-12 04:20 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Auditoría de la lista de verificación contra main, entregada a Adam. Sin código.**
  - Adam (16-12 02:25 UTC): «haz auditoria de todo lo que dejo a medias y continua a hiper full».
  - Documento para Adam: «Auditoría de la reestructura contra main (15 de diciembre)», https://claude.ai/artifact/JJZ5e5c8bLEvyVs3h8qjvq. Revisé cada fila de `LISTA-VERIFICACION.md` (dice 83, sus tablas tienen 87) contra main en `5a720b3`, los commits posteriores al 14-12 y este RELEVO, con búsquedas dirigidas (no corrí la plataforma: los servidores locales de esta sesión ya no se pueden levantar).
  - Cuenta: Construido 38 (solo 3 se ven en producción: 1.1, 6.4 y 10.6), Espera el movimiento de datos 4 (2.4, 2.5, 2.6, 8.4), A medias 23, Falta 9, Sin verificar 13 (7.10, 10.2, 10.7 y las diez filas de perfiles). Producción sigue en `c6b2e63f` (13-12 19:05 México); todo lo de la reestructura está en main sin desplegar y ninguna pantalla nueva tiene revisión a ojo ni capataz hechos por mí.
  - Falta (9): 2.1 el módulo Clientes sigue en el menú (`erp-clients`); 3.8 evidencia por cámara y por tramo de 30 m; 3.14 entrada y salida del proyecto; 3.15 factura ligada al proyecto; 5.4 leads; 8.2 destino obligatorio en toda cotización; 9.1 y 9.2 ventas; 10.5 propósito en la solicitud de herramienta.
  - **Corrección a la entrada de abajo (22:15):** dije que la web no consume «quién hace qué». Sí lo consume: `/erp/actividades/ahora` llama a `actividades-panel/en-curso`. No hay nada que construir ahí.
  - Orden en que sigo (está en el documento): (1) herramientas con propósito (10.5) y factura ligada al proyecto (3.15); (2) asistencia dentro del proyecto (3.12) y sección de proyectos anteriores (3.2); (3) entrada y salida del proyecto (3.14) y evidencia por cámara y tramo (3.8), que tocan las apps; (4) Desempeño por rango y Documentos en Android e iOS (12.3); (5) leads (5.4). Esperan a Adam: destino obligatorio en cotizaciones (8.2), quitar Clientes (2.1), subdominio de ventas (9.1, 9.2), y las 7 decisiones del documento de análisis.
  - Para llegar a producción (pide el sí de Adam, después del cierre del día y con respaldo): revisión a ojo y capataz de las pantallas nuevas (desde la laptop), desplegar main, los tres scripts de datos ya ensayados (`cargar-se-taskus.sql`, `mover-datos.sql`, `unir-anfora.sql`), y las apps a tiendas con su OK aparte.
  - Siguiente acción literal: abrir `apps/api/src/tool-requests` y el modelo de la solicitud en `schema.prisma`, y agregar el propósito de la solicitud (10.5) con prueba primero.

- **15-12 22:15 México / 16-12 04:15 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Punto 1.5 de la lista de 83: ya nada visible dice «NEXARA Core». En main, SIN desplegar ni publicar.**
  - Adam (14-12): «se sigue llamando nexara core». Faltaban el asistente del chat y las apps.
  - API: el asistente del chat (dos textos fijos y el prompt, `ai/asistente-chat/*`), el juez de su evaluación y los metadatos del PDF de planos (`cctv-disenos/planos-proyecto.ts`) dicen NEXARA. Android: `PanelId.ERP.displayName` = «NEXARA». iOS no tenía texto visible con ese nombre. Quedan solo comentarios de código y un archivo de resultados de evaluación viejo.
  - Verificado: la prueba del asistente cambiada primero y vista fallar. `npm run typecheck:api` 0. Jest API completo (TZ México): 732 suites, 10,377 en verde. Android sin compilar aquí (es una cadena; lo compila el CI).
  - Plataformas: API hecho. Web ya estaba. Android hecho en código (falta CI). iOS no aplica.
  - En este mismo paso leí «Ideas Creativas NEXARA» en el WhatsApp de Adam: WhatsApp Web no trae sus mensajes (solo un aviso del 21-07; lo anterior pide el teléfono). Su cuenta no tiene grupos nuevos de la empresa todavía.
  - Siguiente acción literal: terminar la auditoría de los 83 puntos contra main (documento para Adam) y construir primero lo que tiene API sin pantalla: el panel «quién hace qué» (`api/src/panel-actividades/quien-hace-que.ts` no lo consume la web).

- **15-12 22:09 México / 16-12 04:09 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Parámetros › Avisos: la hora del recordatorio del plan y del cierre ya la pone cada empresa. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 03:03 UTC): «Continúa con todos los demás parámetros. Contempla cada variable posible de cómo nos llevamos».
  - `avisos.plan_hora` (17:00) y `avisos.cierre_hora` (18:30) pasaron de «aún fijo» a activas. **Cambio de programación, ojo al desplegar:** las tareas `supervision-plan-manana` y `supervision-cierre-dia` ya no corren una vez al día (17:00 y 18:30) sino cada 5 minutos de lunes a viernes (`*/5 * * * 1-5`, hora de México), y cada vuelta solo avisa a las empresas cuya hora cae en esa vuelta (`tocaAvisoALas` en `supervision-helpers.ts`: la primera vuelta a partir de la hora, y solo esa). `tareas-catalogo.ts` actualizado. Sin fila guardada, o si Parámetros falla, salen a las 17:00 y 18:30 como siempre.
  - `recordarPlanesManana(ahora, { soloALaHora })` y `recordarCierreDia(ahora, { soloALaHora })`: llamados a mano (sin la opción) avisan sin mirar la hora, igual que antes; la tarea programada manda `soloALaHora: true`.
  - El texto del aviso del plan sigue diciendo «Antes de las 18:00»: es el plazo para mandar el plan, no la hora del aviso; no lo moví.
  - Verificado: pruebas primero y vistas fallar (5). `npm run typecheck:api` 0 errores. Jest API completo (TZ México): 732 suites, 10,377 pruebas en verde (223 omitidas de siempre). Web sin cambios desde su corrida completa en verde (3,528).
  - Plataformas: API hecho. Web no aplica (Parámetros › Reglas las deja editar sola al quitarles «aún fijo»). Android e iOS no aplica (el aviso llega como notificación del servidor).
  - Catálogo al cierre de esta entrada: 39 reglas ajustables y 2 «aún fijo» (`evidencias.foto_max_px` y `evidencias.foto_calidad`: la foto la comprimen las apps con su valor propio; hay que publicarlas como parámetro público y que Android, iOS y la web las lean).
  - Pendiente de parámetros: las 2 de foto (web + apps); comida (60 min, tolerancia 5, ventana 15:00–16:00; toca textos y apps); ventana naranja del semáforo (30 min; copiada en `web/lib/actividad-tiempos.ts`); tope de sesión 12 h (decoradores fijos del DTO y textos); vehículos (factor carretera 1.3, avisos); tope de $5,000 de gastos (espera la decisión de Adam sobre topes de viáticos).
  - Siguiente acción literal: leer en el WhatsApp de Adam el grupo «Ideas Creativas NEXARA» (solo lectura) y sumarlo al documento de análisis; después la auditoría de los 83 puntos (`C:\dev\datos\proyectos-claude\nexara\reestructura-2026-12-12\LISTA-VERIFICACION.md`) contra main.

- **15-12 22:04 México / 16-12 04:04 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Parámetros: cuatro reglas más que ya lee el sistema. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 03:03 UTC): «Continúa con todos los demás parámetros. Contempla cada variable posible de cómo nos llevamos».
  - `activities.overdue_reminder_hours` (grupo Actividades; 0 = una sola vez, 0–168 h): la regla ya existía en `system_settings` y la leía `ActivityOverdueAlertsService`, pero no había pantalla para cambiarla; ahora sale en Parámetros con la MISMA clave, sin tocar a quien la lee.
  - `herramientas.codigo_vigencia_h` (48, 1–168) pasó de «aún fijo» a activa: `ToolRequestsService.approve` la lee por empresa. El texto de `RecoleccionAlmacenPanel` ya no dice «(48 h)»; cada solicitud muestra cuánto le queda.
  - `avisos.tope_diario` (15, 5–100): `entregaDeAvisoNormal` recibe `topeDiario` y `NotificationsService` lo lee de la empresa del aviso.
  - `proyectos.alerta_margen_pct` (10, 0–50): `AlertsService.checkMarginAlerts` usa el umbral de la empresa de cada proyecto y el texto del aviso dice ese umbral.
  - En los cuatro: sin Parámetros, o si falla, rige el valor de fábrica y nada deja de avisar.
  - Dejado a propósito: el tope de $5,000 de gastos sin dirección vive en dos lugares (`expenses/autorizacion-gasto.ts` y `workflow/auto-approval.service.ts`) y es parte de la decisión de topes de viáticos que espera a Adam; la ventana naranja de 30 min del semáforo está copiada en la web (`web/lib/actividad-tiempos.ts`) y hay que pasarla por los parámetros públicos para web y apps, va en su propia ola.
  - Verificado: pruebas primero y vistas fallar (6). `npm run typecheck` 0 errores. Jest API completo (TZ México): 732 suites, 10,371 pruebas en verde (223 omitidas de siempre). Vitest web completo: 411 archivos, 3,528 pruebas en verde. Sin revisión a ojo (los servidores locales de esta sesión ya no se pueden levantar); el único cambio visible es una frase de ayuda.
  - Plataformas: API hecho. Web hecho (una frase). Android e iOS no aplica (las cuatro reglas las decide el servidor; las apps ya muestran las horas que quedan del código).
  - Pendiente de parámetros: `evidencias.foto_max_px`, `evidencias.foto_calidad`, `avisos.plan_hora` y `avisos.cierre_hora` siguen «aún fijo»; comida (60 min, tolerancia 5, ventana 15:00–16:00; toca textos y apps); ventana naranja del semáforo (30 min); tope de sesión 12 h; vehículos (factor carretera 1.3, avisos).
  - Siguiente acción literal: abrir `apps/api/src/supervision` (o donde vivan los crons de «plan de mañana» 17:00 y «cierre» 18:30) y hacer que lean `avisos.plan_hora` y `avisos.cierre_hora`, con prueba primero.

- **15-12 21:56 México / 16-12 03:56 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Parámetros › Cotizaciones: seguimiento y aviso de costo ya se ajustan sin programar. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 03:03 UTC): «Continúa con todos los demás parámetros. Contempla cada variable posible de cómo nos llevamos».
  - Grupo nuevo «Cotizaciones» en `parametros/catalogo.ts`, con lo de hoy como fábrica: `cotizaciones.borrador_aviso_h` (48, 12–240), `cotizaciones.seguimiento_1_dias` (3, 1–30), `cotizaciones.seguimiento_2_dias` (7, 2–60) y `cotizaciones.alerta_costo_pct` (3, 1–20). `ParametrosService.cotizaciones()` las junta.
  - `cotizaciones/seguimiento-cotizacion.ts`: `ReglasSeguimiento`, `SEGUIMIENTO_FABRICA`, `reglasSeguimientoDesde()` (acota y el segundo seguimiento siempre cae después del primero); `etapaDeSeguimiento` recibe las reglas. `SeguimientoCotizacionService` las lee por empresa (si Parámetros falla, fábrica). La consulta de borradores ahora trae desde 12 h (el mínimo elegible), los más viejos primero, y cada fila se decide con la regla de su empresa.
  - `cotizaciones/costo-de-hoy.ts`: `umbralAvisoDesde()` y `umbralAviso` opcional en el catálogo de hoy; `leerCatalogoDeHoy` lo recibe. `CotizacionesService` (partidas frecuentes y `costosDeHoy`) y `CotizarFraseService` leen el de la empresa. Sigue siendo solo aviso: no cambia costos ni precios.
  - No toqué nada de las 7 decisiones que esperan a Adam (margen mínimo, quién aprueba, cierre de borradores viejos): eso cambia el proceso y es suyo.
  - Verificado: pruebas primero y vistas fallar (11). `npm run typecheck` 0 errores. Jest API completo (TZ México): 730 suites, 10,361 pruebas en verde (223 omitidas de siempre). Web sin cambios desde su corrida completa en verde (3,528).
  - Plataformas: API hecho. Web no aplica (Parámetros › Reglas pinta el grupo sola desde el catálogo). Android e iOS no aplica (el seguimiento y el aviso los decide el servidor).
  - Pendiente de parámetros: semáforo amarillo 80 % y tope de sesión 12 h (actividades), comida (60 min, tolerancia 5; toca textos y apps), viáticos (tope $5,000 sin dirección), vehículos (factor carretera 1.3, avisos), aviso de margen real de proyecto (10 %), y encender las 5 que siguen «aún fijo».
  - Siguiente acción literal: abrir `apps/api/src/activities/actividad-tiempos.ts` (`UMBRAL_AMARILLO`) y `apps/api/src/sessions/sesiones-trabajo.ts` (`TOPE_SESION_MIN`), pasarlos al catálogo (grupo Actividades) con prueba primero.

- **15-12 21:50 México / 16-12 03:50 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Parámetros › Avisos: la insistencia ya se ajusta sin programar. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 03:03 UTC): «Continúa con todos los demás parámetros. Contempla cada variable posible de cómo nos llevamos».
  - Cinco reglas nuevas en el grupo «Avisos» de `parametros/catalogo.ts`, todas con el valor que Adam aprobó el 03-12 como fábrica: `avisos.sin_actividad_cada_min` (10, 5–120), `avisos.sin_actividad_tope_dia` (60, 1–200), `avisos.por_vencer_cada_min` (30, 10–240), `avisos.jefe_sin_actividad_desde` (4, 1–20) y `avisos.jefe_sin_entrada_min` (30, 5–240). Los dos primeros escalones de «sin actividad» (5 y 10 min) siguen fijos.
  - `activities/recordatorios-jornada.ts`: `ReglasInsistencia`, `INSISTENCIA_FABRICA`, `reglasInsistenciaDesde()` (acota: nada insiste más seguido que cada 5 min ni sin tope); `tocaAvisoSinActividad` y `minutoDelAviso` reciben las reglas (`minutoDelAviso` sigue sirviendo en `.map`). `RecordatoriosJornadaService` y `RecordatorioEntradaService` leen `ParametrosService.insistencia()` por empresa; si falla, fábrica.
  - Verificado: pruebas primero y vistas fallar. `npm run typecheck:api` 0 errores. Jest API completo (TZ México): 730 suites, 10,348 pruebas en verde. Web sin cambios desde su corrida completa en verde (3,528): la pantalla de Parámetros pinta el grupo desde el catálogo.
  - Plataformas: API hecho. Web no aplica (sin cambios; Parámetros › Reglas pinta sola). Android e iOS no aplica (los avisos los decide el servidor).
  - Pendiente de parámetros, en el orden del documento de análisis: comida (60 min, tolerancia 5; toca textos y apps, va con cuidado), semáforo amarillo 80 %, tope de sesión 12 h, cotizaciones (pregunta a las 48 h, seguimiento 3 y 7 días, aviso de costo 3 %), viáticos (tope $5,000 sin dirección), vehículos (factor carretera 1.3, avisos). Además encender en el catálogo las 5 que siguen «aún fijo» (foto, código de herramienta, horas de plan y cierre).
  - Siguiente acción literal: abrir `apps/api/src/cotizaciones/seguimiento-cotizacion.ts`, pasar `HORAS_BORRADOR` y `DIAS_SEGUIMIENTO` al catálogo (grupo nuevo «Cotizaciones») con prueba primero.

- **15-12 21:41 México / 16-12 03:41 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Análisis de operación entregado a Adam y Parámetros › Proyectos. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 03:03 UTC): «Continúa con todos los demás parámetros. Contempla cada variable posible de cómo nos llevamos… analices la base de datos… cómo las cotizaciones, quién más las hace, quiénes son los únicos que las hacen, por qué, cómo… llegues a la conclusión de cómo armar todo adecuadamente». 03:14–03:17 UTC: «continúo utilizando mi sesión y ahorita me van a agregar los demás grupos», «Continúe checando con mi WhatsApp».
  - **Paso 1, análisis (sin código).** Base de producción en SOLO LECTURA desde la laptop de Adam (`BEGIN READ ONLY`, empresa 1, sin contraseñas, teléfonos ni sueldos); informe con la consulta encima de cada tabla en `C:\dev\tmp\analisis-operacion-1512\resultados.md`. Cruzado con sus grupos de WhatsApp (NEXARA, Gastos Caja Chica, Vehículos, CT Nexara, Área de desarrollo; solo lectura, nada de familia ni chats personales) y con el código. Entregado a Adam como documento «Cómo opera Nexara hoy y cómo armarlo todo» (https://claude.ai/artifact/D7u8qoHCUVWPNsjoutLT6h). Lo que cualquier sesión debe saber:
    - Cotizan 4 personas: Daniela 83 de 112, David 14, Christian 9, Mónica 6. Luis, José Antonio y los arquitectos tienen el permiso (`ROLES_QUE_COTIZAN`) y nunca han hecho una. Quien elabora aprueba. 62 siguen en borrador ($18 M de $22 M). Margen capturado 5.9 % contra la regla de 20 % (`commercial_rules`), que no detiene nada. 0 partidas del catálogo CT. 37 de 45 se envían por WhatsApp.
    - Con uso real: actividades (1,087; 86 % autoasignadas; 97 % «interna / otro»), evidencias (Luis y Christian revisan el 92 %) y asistencia (77 %; el horario guardado dice 8:00 y la gente entra 9–10). Vacíos: viáticos, gastos, vehículos, compras, almacén, herramientas, facturación, documentos (44 tablas en cero). Caja chica y vehículos corren en WhatsApp con el flujo pide → David autoriza → Liz paga → ticket.
    - Propuesta que espera las decisiones de Adam (7, al final del documento): cotización a dos manos (técnico arma, Daniela cierra, dirección aprueba excepciones), borradores con fecha, cotizar desde catálogo con margen obligatorio, cadena cotización → proyecto → actividades → costo, caja chica en la plataforma con topes por rubro, horario real, revisión de evidencias por encargado, ocultar del menú lo vacío. **No construir nada de esto sin su respuesta**, salvo parámetros que no cambian el comportamiento de fábrica.
    - El documento trae la lista completa de variables por módulo (ya ajustable / fijo en código / por definir). Es la guía de las siguientes olas de parámetros.
  - **Paso 1 bis (15-12 21:45 México / 16-12 03:45 UTC), grupos de soporte de la plataforma.** Leí en el WhatsApp de Adam (solo lectura) «Área de desarrollo Nexara» y «Soporte de desarrollo Nexara» (23-09 a 20-11, unos 290 mensajes) y «CT Nexara». Lo que cambia el análisis y ya está en el documento: (a) Daniela cotiza en un Excel con margen por partida y es el contacto con los mayoristas; a la plataforma solo llega el resultado, por eso cotiza quien tiene ese Excel; (b) el estado de las cotizaciones no está al día (Adam pidió el 08-10 que no dejaran «todas en borrador»), así que parte de los 62 borradores sí salieron; (c) varios «no puedo checar / no me deja entrar» coinciden con cambios a producción en horario de trabajo (30-09, 22-10, 03-11, 16-11): desplegar después del cierre del día; (d) lo que más reporta el equipo: PDF de cotización distinto a lo capturado, no poder asignar a un compañero, fotos solo de cámara, actividades cerradas como «No cumplida» que piden reabrir, servicio que exige cliente corporativo. Falta leer «Ideas Creativas NEXARA» y los grupos que le agreguen.
  - **Paso 2, Parámetros › Proyectos (código).** Grupo nuevo «Proyectos» en `parametros/catalogo.ts`: `proyectos.jornada_h` (8, 4–12), `proyectos.jornada_maxima_h` (12, 8–12), `proyectos.dias_semana` (6, 1–7) y los rendimientos de arranque `proyectos.h_camara` (1.5), `h_tuberia_m` (0.2), `h_cable_m` (0.05), `h_monitor` (1), `h_nvr_rack` (4). La holgura de «en tiempo» del proyecto es la misma de Desempeño (`desempeno.holgura_pct`): una sola regla. `proyecto-planeacion.ts` recibe `ReglasPlaneacion` (de fábrica = lo de siempre) en `jornadaDe`, `horasDeJornadaEntre`, `planear`, `rendimiento` e `impactoDeCambiarPersonas`; `partidasSugeridas()` arma las partidas con los rendimientos de la empresa. `ProyectoPlaneacionService` lee `ParametrosService.planeacionProyectos()` (si falla, fábrica) y manda `jornadaNormal`, `jornadaMaxima` y `holguraPct`; al guardar no deja pasar más horas por día que el tope. Web: `SeccionPlaneacion` usa el tope y la jornada que llegan (una API anterior no los manda y rigen 8 y 12). Lo pactado en cada proyecto sigue mandando sobre la regla de empresa. Sin fila en `system_settings` nada cambia.
  - Verificado: pruebas escritas primero y vistas fallar. `npm run typecheck` 0 errores. Jest API completo (TZ México): 730 suites, 10,338 pruebas en verde (223 omitidas de siempre). Vitest web completo: 411 archivos, 3,528 pruebas en verde. Sin revisión a ojo: los servidores locales de esta sesión ya no se pueden levantar; la pantalla de Parámetros pinta los grupos sola desde el catálogo.
  - Plataformas: Web hecho. API hecho. Android e iOS no aplica (la planeación del proyecto y Parámetros son de escritorio; las apps no los consumen).
  - Pendiente: siguientes olas de parámetros según el documento (asistencia: comida, aviso al jefe, jornada máxima; actividades: por vencer, sin actividad, semáforo; cotizaciones: seguimiento 48 h / 3 y 7 días, aviso de costo 3 %; viáticos: tope sin dirección $5,000; vehículos: factor carretera, avisos); leer los grupos de WhatsApp «Soporte de desarrollo Nexara» e «Ideas Creativas NEXARA» y los que le agreguen a Adam; auditoría de los 83 puntos; pendientes de Diseño de cámaras de la entrada de abajo.
  - Siguiente acción literal: abrir `apps/api/src/attendance/lunch/ventana-comida.ts` y `attendance/motivos-aviso.ts`, pasar `MINUTOS_DE_COMIDA`, `TOLERANCIA_REGRESO_MIN` y `JEFE_SIN_ENTRADA_TRAS_MIN` al catálogo (grupo Asistencia) con prueba primero, y seguir con el grupo Actividades.

- **15-12 21:25 México / 16-12 03:25 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Diseño de cámaras: revisión a ojo del juego de planos y correcciones. En main, SIN desplegar. Sin migraciones.**
  - Adam (16-12 02:28 UTC): «perfecciona diseño de camaras y todo lo demas que falta».
  - Revisión a ojo en una copia local (plantilla «Bodega con oficinas», 11 cámaras): Dibujo, Maqueta 3D y las 3 láminas. Lo que estaba mal y quedó corregido:
    1. **Lámina CCTV-01: la carátula (cajetín) se salía de la hoja** porque la columna derecha no cabía. La «Revisión del sistema» pasó a la lámina del unifilar, junto al balance (`sinRevision` en `PlanoTecnico`, solo en el juego; Propuesta y Cotizar siguen igual), y la columna ahora se achica sola si aun así no cabe (`CuerpoLado`): la carátula ya no puede salirse.
    2. **Claves encimadas** (CAM-09 debajo de SI-01, CAM-10 debajo de SI-02, GAB-01 sobre «Cuarto de TI»): `acomodarClaves` en `lib/cctv/planoTecnico.ts` le busca a cada clave un lugar que no tape otra clave, otro símbolo ni el nombre de un área; si nada estorba queda donde siempre.
    3. El **alcance de sirenas y alerta sísmica** cruzaba el título, la escala y el norte: ahora se recorta al sitio.
    4. **Unifilar**: «11 × Cat6 PoE» quedaba tapado por la línea; el switch decía «24 puertos · 24 puertos» y el grabador «16 canales · 16 canales»; el balance redondeaba hacia arriba (34 Mbps, 699 m) y la revisión no (33 Mbps, 698 m). Ya dicen lo mismo.
    5. **Maqueta 3D en desarrollo**: `MotorMaqueta.destruir()` soltaba el contexto WebGL del lienzo y, con el doble montaje de React en `next dev`, la maqueta caía SIEMPRE a la vista sencilla («Este equipo no pudo mantener la vista 3D»). Por eso las revisiones en `next dev` nunca veían la maqueta real. Ahora solo se suelta cuando el lienzo ya salió de la página. En producción no pasaba.
  - Verificado: `npm run typecheck` 0 errores. Vitest web completo: 1 de 3,527 falló (la prueba del editor que esperaba la revisión en la planta; actualizada); después videovigilancia + lib/cctv 35 archivos / 293 pruebas. A ojo: las tres láminas antes y después; la maqueta abre en `next dev` sin parche.
  - Pendiente en Diseño de cámaras (visto, sin corregir; los servidores locales de esta sesión llegaron a su límite de 2 h): en la Maqueta 3D las vistas «Planta» y «Frente» encuadran el edificio muy lejos (ocupa ~20 % del lienzo) y «Planta» no queda alineada al norte; con «Cobertura» encendida la leyenda tapa el aviso de ayuda y el botón «+ Nivel»; en Dibujo las claves de equipos quedan debajo de los números de cámara. Capataz pendiente.
  - Plataformas: Web hecho. API no aplica (sin cambios). Android e iOS no aplica (el diseñador es de escritorio).
  - **Además, en este hilo (sin cambios de código):** Adam (16-12 03:03 UTC): «Continúa con todos los demás parámetros. Contempla cada variable posible de cómo nos llevamos… abras mi WhatsApp… grupal general… caja chica… analices la base de datos… cómo las cotizaciones, quién más las hace… llegues a la conclusión de cómo armar todo adecuadamente». Leí en su WhatsApp Web (solo lectura) los grupos NEXARA (26-nov a 15-dic), Gastos Caja Chica (9 a 15-dic) y Vehículos nexara. Corre una sesión en su laptop con consultas de SOLO LECTURA a producción; deja `C:\dev\tmp\analisis-operacion-1512\resultados.md`. Sigue: análisis escrito para Adam y el catálogo de parámetros por módulo.
  - Siguiente acción literal: leer `resultados.md`, cruzarlo con lo leído en WhatsApp y con `PAR.md`, y entregarle a Adam el análisis con la lista de variables a parametrizar; después construirlas en `parametros/catalogo.ts`.

- **15-12 20:55 México / 16-12 02:55 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Desempeño: ranking por rango contra lo planeado, con sus 5 reglas ajustables en Parámetros. En main, SIN desplegar. Sin migraciones.**
  - Adam (15-12 20:39 UTC, tarjeta): «Sí, sigue tú desde aquí» (esta cuenta sigue la reestructura mientras la otra está sin uso; a main, sin desplegar). 16-12 02:21–02:28 UTC: «continua con todo lo de la otra cuenta a full mega full», «revisa los ultimos 40-50 prompts de la otra cuenta… haz auditoria de todo lo que dejo a medias y continua a hiper full», «perfecciona el modulo a full», «multiparametrizado a todo lo que pedi», «perfecciona diseño de camaras y todo lo demas que falta».
  - Paso 1 (16-12 01:00 UTC): rescaté de `C:\dev\temporal\nexara-camaras` el commit sin subir `917902baf` (juego de planos CCTV) y lo subí como `b683ea2` con su autor y mensaje. Typecheck 0; `npm run test` completo en verde (API 10,298; web 3,515).
  - Paso 2: rescaté de `C:\dev\temporal\nexara-desempeno` el trabajo SIN commit del hilo «Rehacer Desempeño con ranking por rango» (módulo API `src/desempeno`, página `/erp/desempeno` y `/erp/desempeno/[userId]`, `lib/desempeno-ranking.ts`, menú y matrices: `kpis-equipo` ahora lleva a `/erp/desempeno` y lo ve todo el personal interno). Copia del rescate en `C:\dev\temporal\rescate-1512\`. Ese clon de la laptop quedó igual: quien lo retome NO debe volver a subirlo, ya está aquí.
  - Paso 3 (lo nuevo): las reglas del ranking salen de Parámetros › Desempeño (`parametros/catalogo.ts`): `desempeno.holgura_pct` (10 %, 0–50), `desempeno.minimo_actividades` (3, 1–50), `desempeno.castigo_no_cumplida` (2 veces, 1–10), `desempeno.tope_actividad` (3 veces, 1.5–10) y `desempeno.roles_campo` (tipo nuevo `lista`: qué puestos compiten en «Campo y soporte»; los demás van a «Administración y mandos»). `ParametrosService.desempenoRanking()` → `DesempenoService.reglas()`; si Parámetros falla, usa las de fábrica (`REGLAS_FABRICA`). La explicación «cómo se calcula» se arma con los números vigentes. La página de Reglas pinta el tipo `lista` como casillas (no deja guardar sin ninguna marcada). Un reloj que quedó abierto se corta en el cierre de la actividad (`fechaFinalizacion`), no en «ahora».
  - De paso: `viaticos.expediente.spec.ts` fallaba a ratos por 1 ms en `pagadoAt`; ahora compara sin ese campo (29/29, tres veces seguidas).
  - Verificado: `npm run typecheck` 0 errores. `npm run test` completo con el cambio: API 1 de 10,540 falló (el de viáticos, arreglado) y web 1 de 3,521 (lista de módulos de `lider_diseno`, arreglado); después, solo lo afectado: jest desempeno + parametros + me + rbac + viáticos 66 suites / 967 pruebas; vitest 15 archivos / 166 y reglas + desempeño 8 archivos / 75. A ojo en una copia local (datos demo): `/erp/desempeno` como dirección (dos pestañas), como técnico en teléfono de 390 px (solo su grupo, «Vas en el lugar 2 de 3», sin desbordes), detalle por persona y Parámetros › Desempeño.
  - Plataformas: Web hecho. API hecho. Android e iOS pendiente: pantalla del ranking (`GET /api/desempeno?desde=&hasta=&grupo=`, `GET /api/desempeno/persona/:id?desde=&hasta=`); la lleva el hilo «Homologar las apps».
  - La otra cuenta se reanuda sola el jue 17-12 22:00 México: al volver, que lea esta entrada antes de tocar Desempeño o Diseño de cámaras.
  - Pendiente: revisión a ojo de Diseño de cámaras (modos Dibujo / Maqueta 3D / Planos y «Mandar al proyecto»); auditoría de los 83 puntos de `LISTA-VERIFICACION.md` contra main; capataz de Desempeño.
  - Siguiente acción literal: abrir `/erp/videovigilancia` en la copia local, capturar cada modo y cada lámina, corregir lo que se vea mal; luego recorrer `LISTA-VERIFICACION.md` punto por punto contra main.

- **15-12 14:40 México / 20:40 UTC (claude-code, nube, cuenta principal, hilo «Continuar el proyecto Nexara desde Chrome») — Relevo entre cuentas. Sin cambios de código.**
  - Adam (20:27 UTC): «abre el chat ve los ultimos 40 prompts y continua desde donde se quedo porfa la otra cuenta de claude en mi chrome».
  - Leí en su Chrome el proyecto «Nexara» de la otra cuenta (chan_01Vj1Q4eKCaofaS3UbBnExjJ). Su último estado (14-12 13:21 México): Proyectos, Panel, Servicios, Operativo y Cotizaciones pasaron capataz sin marcas; Viáticos y Vehículos corregidos (`e4a7ca4`); apps en la estructura nueva; todo en main SIN desplegar; CI de `e4a7ca4` en verde (tipos y tests, web producción, Android, iOS). Core e integra ya se quitaron del servidor el 13-12 (respaldo de dispositivos en `C:\dev\secrets\nexara\integra-dispositivos\`).
  - Le mandé «continúa» con la regla de bitácora. Respondió «Límite de uso alcanzado»: esa cuenta se reanuda sola el jue 17-12 22:00 México (casilla «Continuar automáticamente» marcada).
  - Esperan a Adam: sí para desplegar y mover datos (paquete J) cuando todo tenga 10; publicar apps; reapuntar equipos de la oficina y quitar core de Google Cloud; hilo «Fondo animado del logo para tableta» (instalar en la Alienware).
  - Siguiente acción literal: leer `C:\dev\datos\proyectos-claude\nexara\reestructura-2026-12-12\LISTA-VERIFICACION.md` y seguir con el primer punto «falta» que no sea de un hilo de la otra cuenta en curso.

- **13-12 21:40 México / 14-12 03:40 UTC (claude-code, hilo «Diseño de cámaras tipo planos», clon `C:\dev\temporal\nexara-camaras`) — el diseñador CCTV ahora entrega un juego de planos y se manda a Planos del proyecto. En main, SIN desplegar. Sin migraciones.**
  - Adam (13-12): «que en cuanto se genere un diseño sea como más tema de planos y que sea muy profesional… que los diseños de cámaras se le puedan añadir a algún proyecto… que aparezca en la sección de planos»; y que la maqueta «se sigue viendo horrible».
  - Editor: modos **Dibujo / Maqueta 3D / Planos** (se quitaron «Plano técnico» y «Diagrama» sueltos). Planos = juego de láminas doble carta con marco de zonas y cajetín (`Cajetin.tsx`): planta por nivel (`PlanoTecnico.tsx`), unifilar cámaras → switch PoE → grabador → salidas, con lo faltante punteado «POR COLOCAR» (`LaminaUnifilar.tsx`), y cédula de cámaras paginada (`LaminaCedula.tsx`). Lógica en `apps/web/lib/cctv/juegoPlanos.ts`. Visor con índice, Imprimir (una hoja 17×11 por lámina) y «Mandar al proyecto» (`JuegoDePlanos.tsx`).
  - API: `GET cctv-disenos/proyectos-para-planos`, `GET|POST cctv-disenos/:id/proyecto` (`planos-proyecto*.ts`). El navegador manda cada lámina en PNG; la API arma el PDF con pdf-lib y crea `ProjectDocument` kind PLANO «Planos CCTV · <nombre> · R<v>». El vínculo se reconoce por el prefijo `/uploads/project-docs/cctv-<id>-`; reenviar reemplaza el documento anterior de ese diseño en ese proyecto.
  - Maqueta 3D: base gris con retícula de 1 m (sin pasto, calle ni árboles inventados); una sola barra de vistas (Isométrica, Planta, Frente | Recorrer); se quitó el pad de órbita que tapaba las herramientas. `ControlesHolograma.tsx` quedó sin uso (no se borró).
  - Verificado: tsc web y API 0 errores; vitest videovigilancia + lib/cctv 35 archivos / 287 pruebas; jest cctv-disenos 7 suites / 212. API local (base 55491, empresa 3): crear diseño, guardar plano y listar proyectos responden bien.
  - SIN capataz ni revisión a ojo: la laptop quedó sin RAM libre (emulador de otra sesión + compresión de 9 GB) y el `next dev` tardaba 10 min por página. Antes de desplegar hay que correr la revisión visual (`C:\dev\temporal\nx-cam\ver.cjs`: entra, abre el diseño, captura maqueta, cada lámina y el envío) y el capataz hasta 10.
  - Para el hilo «Reestructura» (Proyectos): los diseños llegan como `ProjectDocument` kind PLANO; su sección Planos solo tiene que listarlos.
  - Plataformas: Web hecho (falta revisión visual); API hecho; Android e iOS no aplica (el diseñador es de escritorio y las apps no tienen pantallas de CCTV; el PDF queda en los documentos del proyecto).

- **13-12 23:30 México / 14-12 05:30 UTC (claude-code, paquete G «Viáticos y Vehículos», clon `C:\dev\temporal\nexara-viaticos`) — Viáticos y gastos operativos de Liz y Vehículos como estatus simple, por Proyecto, Servicio u Operativo. En main, SIN desplegar.**
  - Pedido (prompts maestros 13-12): viáticos separados por Proyecto, Servicio u Operativo; Liz asigna, aprueba o rechaza y sube el comprobante del pago; rubros hospedaje, herramienta, comidas y casetas (hospedaje y casetas solo si es foráneo); vehículos como estatus (dónde, con quién, para qué); préstamo por proyecto, servicio u operativo (Liz asigna o el personal pide y Liz aprueba); odómetro antes y después; gasolina con ticket o foto de la bomba; desgaste por km cargado al proyecto.
  - Migración aditiva `20261214060000_viaticos_vehiculos_destino`: `viaticos` + `destino`, `proyectoId` (→ operational_projects), `foraneo`, `comprobantePagoUrl`, `pagadoAt`, `pagadoPorId`; `VehicleControl.actividadId` pasa a nulo + `destino`, `proyectoId`, `servicioClienteId`, `servicioTicketId` (FK a Servicios), `kmRecorridos`, `costoUso`; `vehiculo_cargas` + `controlId`, `evidenciaTipo` (TICKET|BOMBA). Todo SET NULL, no toca datos.
  - API: reglas puras `viaticos/destino-gasto.ts`; `GET/POST /api/viatics/panel` (panel de Liz, `rubros?foraneo=`, `destinos`, `mio`, `:id/pagar` con archivo `comprobante`); `POST viatics` y `viatics/assign` aceptan destino sin actividad. Vehículos: `GET vehicles/estatus`, `GET vehicles/prestamos/mio`, `POST vehicles/prestamos/asignar`, `POST vehicles/prestamos/:id/gasolina` (foto); `POST vehicles` acepta destino sin actividad; al devolver se sella `kmRecorridos` y `costoUso` = km × tarifa del motor de costos. Libro de costos y ficha de costos del vehículo toleran préstamos sin actividad.
  - Para Proyectos (A): costo del proyecto = viáticos con `proyectoId` + `costoUso` de préstamos con `proyectoId` + cargas de gasolina de esos préstamos. Arreglé una línea en `projects/proyecto-expediente.service.ts` (actividadId ahora nulo).
  - Web: `/erp/gestion-viaticos` reescrita (pestañas Todo/Proyectos/Servicios/Operativo, etapas Por aprobar/Por pagar/Por comprobar/Tickets/Por facturar/Cerrados, «Asignar viático», «Pagar y subir comprobante»); `/erp/vehiculos` reescrita como estatus (Disponibles/Prestados/Desactivados, «Por aprobar», «Prestar»; el alta con lectura del manual sigue en `/erp/vehiculos/nuevo`).
  - Verificado: prisma validate; tsc API 0 (salvo `@nestjs/passport`/`terminus` que faltaban en el node_modules del clon, copiados); jest viaticos/vehicles/costos/gestion-viaticos/projects 51 suites, 769 pruebas en verde; tsc web 0; vitest del panel de viáticos 3/3. Las pruebas web de vehículos NO corren en este clon: `next` sale de otro clon con otra copia de React (useContext null), también en specs no tocados. Correrlas en un checkout con instalación propia. SIN capataz todavía (turnos de RAM).
  - Plataformas: API hecho. Web hecho (falta capataz). Android e iOS pendientes: los lleva el hilo de Apps (paquete K), ya tiene el contrato de endpoints.

- **13-12 22:45 México / 14-12 04:45 UTC (claude-code, hilo «Reestructura», paquete B «Servicios», clon `C:\dev\temporal\nexara-servicios`) — Vertiente Servicios construida desde cero (sin reusar Clientes ni el portal viejo `/tickets`). En main, SIN desplegar.**
  - Pedido: clientes de servicio con login propio, sucursales con login, tickets con folio por cliente, entrada y salida por ticket, fotos de antes y después, viáticos de servicio y un encargado. Adam (relay 14-12): «ya no tratamos con Tekserve ni N10, vale que se archiven»; SE y TASK US siguen.
  - Base: migración aditiva `20261214040000_servicios_vertiente` (7 tablas `servicio_*`, 3 enums y 3 columnas nulas en `viaticos`: `servicioClienteId`, `servicioTicketId`, `servicioEstanciaId`). No toca datos. Lleva también las llaves foráneas (SET NULL) de `cotizaciones.servicioClienteId` y `documentos.servicioClienteId/servicioTicketId`, que dejó la migración de Operativo. Las de `VehicleControl` las pone el hilo de Viáticos y Vehículos en su `20261214060000`.
  - API `src/servicios/`: reglas puras en `servicios-reglas.ts` (quién gestiona, folio `PREFIJO-0001`, clasificación por reglas y Haiku solo si sale OTRO, transiciones, antes y después obligatorios para resolver, estancias por día o semana). `/api/servicios/**` con `UrlAccessGuard` (`SERVICIOS_CORE_URL_RULES`). Portal `/api/servicios/portal/**` con sesión propia (JWT con audiencia `nexara-servicio-portal`, 12 h, candado de 5 intentos por 15 min; archivar corta el acceso al instante). Solo Christian, Adam, Luis y David (ids 1, 2, 7, 8) dan accesos, archivan o borran.
  - Web: `/erp/servicios` (clientes, tickets abiertos, los míos), `/erp/servicios/nuevo`, `/erp/servicios/[id]` (tickets, sucursales con acceso, viáticos y estancias, datos y archivo), `/erp/servicios/tickets/[id]` (asignar, entrada y salida con ubicación, fotos, resolver, cerrar, reabrir, cancelar, historial), `/erp/servicios/archivados` y el portal del cliente en `/servicio`. Módulo `erp-servicios` en menú, página por rol, icono y tinta (el cuadro de Inicio ya apuntaba ahí).
  - Verificado: prisma validate; migrate deploy en la base local `nexara_servicios` (copia del 12-12); jest `src/servicios` 2 suites y 13 pruebas con base real (`SERVICIOS_DB_URL`); tsc API 0 y web 0 (tras rebase sobre Operativo `ff19f458b`); migrate deploy de las dos migraciones sobre una copia nueva. SIN capataz todavía: la laptop está sin RAM.
  - Datos: Servicios arranca vacío. Propuesta para el hilo de Proyectos/paquete J: alta de SE y TASK US como clientes de servicio; TEKSERVE y NIVEL DIEZ no se migran (o se dan de alta archivados). Nada en producción sin OK.
  - Plataformas: API hecho. Web hecho. Android e iOS pendientes: las lleva el hilo «Homologar las apps» (pantalla del técnico: mis tickets, entrada/salida con GPS, cámara antes/después).
- **13-12 22:50 México / 14-12 04:50 UTC (claude-code, hilo «Homologar las apps con la web», clon `C:\dev\temporal\nexara-apps-homologar`) — Apps: color por módulo, Asistencia del equipo, Cotización e Inicio. En main, SIN publicar.**
  - `eb7c4553b`: en la pantalla de cada módulo, su ícono en un cuadro de su color junto al título (iOS `nxBrandNavBar(modulo:)`, Android `NxTopBar(moduloIcono, moduloColor)`); iOS con los mismos tonos que Android (`ModulosRules.catalogo`).
  - `42b3a9485`: Asistencia del equipo en filas de dos renglones (nombre + estado, horas) y excepciones primero (`AttendanceUx.excepcionesPrimero`); el puesto pasa al detalle.
  - `9933b4f09`: Cotización sin título ni párrafo sobre «Marcar como enviada»/«La ganamos»; en iPhone los PDF van al menú «PDF» de la barra; otras acciones sin subtítulos.
  - `072e5df2a`: Inicio: «¿Qué sigue?» solo sin agenda del día; «Mis pendientes» con «Anotar» a un toque. Prueba de capturas busca «Mis pendientes».
  - Galería de 95 capturas de iPhone para Adam: artifact «Apps NEXARA: capturas al 13-12»; copia en `C:\dev\datos\proyectos-claude\nexara\apps-capturas-2026-12-13`.
  - Contratos futuros anotados en `C:\dev\.ai\conversaciones\nexara\BITACORA.md` (Desempeño ranking; Viáticos/Vehículos por destino). Aún no en main; las apps los adoptan con la reestructura.
  - Sin compilar en la laptop (RAM); lo compila el CI. Plataformas: Web no aplica; API no aplica; Android e iOS hechos en código, pendiente CI verde y capturas nuevas.

- **13-12 20:55 México / 14-12 02:55 UTC (claude-code, hilo «Operativo y Documentos», clon `C:\dev\temporal\nexara-operativo-docs`) — API y migración de Operativo, Documentos y «Mandar a…» de Cotizaciones. En main, SIN desplegar.**
  - Pedido (paquetes C y E del plan): Operativo desde cero con clientes finales, ventas sueltas (comercial) y tareas internas; Cotizaciones solo borradores; módulo Documentos con la misma portada que las cotizaciones, ligable a proyecto, cliente de servicio o cliente final.
  - Migración `20261214030000_operativo_documentos`: tablas `clientes_finales` y `documentos`; `Activity.clienteFinalId`; en `cotizaciones` `destino` (PROYECTO|SERVICIO|OPERATIVO, null = sigue en Cotizaciones), `destinoAt`, `destinoPorId`, `proyectoId`, `servicioClienteId` (sin FK: la pone Servicios en `20261214040000`), `clienteFinalId`. Rellena `destino=PROYECTO` + `proyectoId` en las cotizaciones que ya originaron un proyecto (14 en la copia del 12-12). No mueve clientes: eso es el paquete J y espera el OK de Adam.
  - API: `operativo/*` (resumen, actividades comercial|tarea sin proyecto ni cliente de servicio, alta con `ActivitiesService.create`, clientes finales con alta/edición/archivar), `documentos/*` (lista, opciones, vista previa PDF sin guardar, crear/editar/emitir/eliminar solo borrador propio, PDF con `dibujarPortada` de cotizaciones y folio `DOC-AAAA-NNNN`), `POST /cotizaciones/:id/destino` y la lista core de Cotizaciones ya no trae las que tienen destino o proyecto vivo. RBAC en `COTIZACIONES_CORE_URL_RULES`; menú `erp-operativo` y `erp-documentos`.
  - Verificado: tsc API 0; jest operativo/documentos/navegación/cotizacion-pdf/lista-core 34 en verde, rbac+cotizaciones 429 en verde (2 suites no corren por `express` ausente en node_modules compartido, ajeno). Migración aplicada en la base desechable `nexara_cye` (copia de `nexara_copia_prod`).
  - Sigue en este hilo: pantallas web `/erp/operativo`, `/erp/documentos`, «Mandar a…» en la ficha de la cotización, capataz y apps.

- **13-12 21:20 México / 14-12 03:20 UTC (claude-code, hilo «Reestructura») — Plan de paquetes, lista de verificación de 83 puntos y primeras quitas. En main, SIN desplegar.**
  - Adam (01:57–02:03 UTC): refactorizar toda la plataforma al flujo pedido y después «desarmar» la base poniendo cada dato en su sección; revisar producción en su Chrome; «se sigue llamando nexara core»; clientes de servicio: SE y TASK US activos, TEKSERVE y N10 «que se archiven»; «hay como mil fallos aún».
  - Documentos (fuera del repo, `C:\dev\datos\proyectos-claude\nexara\reestructura-2026-12-12\`): `PLAN-ROMPER-2026-12-14.md` (paquetes A–K con rutas exclusivas y mapa de datos) y `LISTA-VERIFICACION.md` (83 puntos de los prompts: 4 hechos, 27 a medias, 38 faltan, 14 sin verificar). Es la vara del capataz para todos los hilos.
  - CORRECCIÓN a la entrada de abajo: los proyectos NO tienen cliente equivocado. `operational_projects.clientId` apunta a `service_clients`: ANFORA 11 proyectos (25 cotizaciones), IPADE 4 (11), Bodegas VDM 2, IBERO 1. 26 cotizaciones son de «A QUIEN CORRESPONDA»; 14 clientes parecen de prueba.
  - Hilos en paralelo (los abrió el coordinador): Servicios (`erp-servicios`, `/erp/servicios`, migración `20261214040000_servicios_vertiente`) y Operativo + Documentos (`erp-operativo`; agrega a Cotizacion `proyectoId`, `serviceClientId`, `clienteFinalId`, `destino`). Este hilo lleva Proyectos (A), quitar lo que sobra (F) y la migración de datos (J).
  - Commits: `28b83a9aa` Almacén sin Herramientas ni Kits (el mostrador de recolección y las revisiones de kit pasaron a `/erp/almacen/herramientas`; `?tab=herramientas|kits` redirige); `6c01f7fa5` «NEXARA Core» → «NEXARA» en web y dos exportes de la API (faltan `apps/api/src/ai/**`, del hilo de IA, y las apps); `8ba292222` los cuadros Operativo y Servicios abren `erp-operativo` y `erp-servicios` cuando existen; este commit: «Multas y sanciones» y «Bitácora de incidencias» sin la tira de Plantilla, Organigrama, Indicadores y Prenómina (`HrModuleRail`).
  - Verificado: tsc web 0; vitest de lo tocado en verde (almacén 17, app-shell/reuniones/access 51, hr/personas 35). Sin capataz todavía.
  - Sigue en este hilo: Reuniones sin acuerdos ni agenda, ficha del proyecto con sus módulos, menú sin Clientes ni Proyectos viejos, tabla de migración cotización por cotización para el OK de Adam.
  - Plataformas: Web a medias. API: solo dos textos. Android e iOS pendientes (hilo de apps): nombre NEXARA y estructura por vertiente.

- **13-12 20:25 México / 14-12 02:25 UTC (claude-code, hilo «Reestructura», clon `C:\dev\temporal\nexara-reestructura`) — Adam rechazó el interior de los módulos: hay que ROMPER la estructura vieja. Proyectos ya sale seccionado por cliente. En main, SIN desplegar.**
  - Adam (01:36–01:45 UTC, viendo producción): «el inicio está bien, la separación está bien, pero dentro de cada módulo no hay ni remotamente»; «sigues reutilizando tanto el código anterior… es muy importante que rompas y reestructures». Reglas: clientes comerciales → Operativo como cliente final; clientes de proyecto → dentro de Proyectos; hoy no hay clientes de servicio (Servicios arranca vacío); lo comercial ya no es tipo de cliente, es una actividad dentro del proyecto (armar una cotización cuenta como actividad comercial con su tiempo); cotizaciones, planos y diseño de cámaras dentro de su proyecto; el módulo Clientes ya no funciona como hoy.
  - Verdad del estado: del plan de 7 olas solo existe la Ola 0 (Inicio). Olas 1 a 6 sin construir. El pulido con capataz de módulos viejos queda en pausa. Memoria: `nexara-reestructura-romper-2026-12-13`. Prompts completos: `C:\dev\datos\proyectos-claude\nexara\reestructura-2026-12-12\prompts-maestros-adam-2026-12-13.md`.
  - Datos reales (respaldo 12-12 restaurado en la base local `nexara_copia_prod`, puerto 55491): 18 proyectos, 10 son Ánfora repetido (uno por cotización aprobada) y con cliente equivocado; 43 clientes (5 corporativos, 38 comerciales); 109 cotizaciones (59 borradores); 0 tickets; 1 vehículo. Unirlos en producción espera el OK de Adam.
  - Qué cambió (solo web): `/erp/proyectos` pinta un bloque por cliente (nombre, cuántos proyectos, «+ Proyecto») y dentro sus proyectos sin la columna Cliente; a los títulos repetidos se les ve su cotización (`proyectos/page.tsx`, `lista.module.css`). Tanda 7 de pulido: barra inferior del teléfono completa para quien no lleva Chat ni Asistencia (`barra-inferior.ts`), el Inicio espera el menú del servidor antes de pintar cuadros, Reuniones y Vehículos sin brinco al cargar, pestañas que pliegan en «Más» desde 4 en teléfono (`PageHead.tsx`), pie de formulario arriba de la barra inferior (`campos.module.css`), Organigrama con más aire para el puesto y foto con medidas.
  - Verificado: tsc web 0; vitest de lo tocado 35 archivos en verde (Almacén conserva su fila única de pestañas: lo exige su prueba). SIN capataz ni revisión a ojo de esta tanda: la laptop se reinició a media medición.
  - Sigue: pantallas nuevas por vertiente (ficha de proyecto que junte cotizaciones, planos, gastos, vehículos, gente y actividades; Operativo con clientes finales y tareas; Servicios vacío con alta de cliente, sucursales y tickets), Cotizaciones solo borradores, y sacar del menú Clientes y Proyectos viejos.
  - Plataformas: Web a medias (solo la lista de Proyectos). API sin cambios. Android e iOS pendientes: la misma estructura por vertiente, las lleva el hilo «Homologar las apps con la web».

- **13-12 19:05 México / 14-12 01:05 UTC (claude-code, hilo «Pulir los procesos con IA») — DESPLEGADO `c6b2e63f` (todo main) a producción. Apps sin publicar.**
  - Adam (00:54 UTC): «despliega y continúa viendo que falta luego del despliegue y dime q falta por llegar a diez y que ya llegó a diez».
  - Respaldo: `/root/db-backups/nexara/nexara-20261214-predeploy-c6b2e63f.dump` (167 MB). `/root/deploy-migrar-sin-corte.sh` 00:56–01:04 UTC: «No pending migrations», MIGRADO, API_LISTO, WEB_LISTO.
  - Verificado: health en `c6b2e63f`, api healthy; 200 en login, `/erp/inicio` y nexara.com.mx. En registros solo los 404 de secciones del sitio sin contenido publicado (ruido de antes) y un 400 por `limit` > 100. Disco 12 GB libres (84 %).
  - La tanda de la web que aún no estaba en main sale en el siguiente despliegue.

- **13-12 18:40 México / 00:40 UTC 14-12 (claude-code, hilo «Pulir los procesos con IA», clon `C:\dev\temporal\nexara-ia`): segunda tanda de ahorro y calidad de IA. Solo API, SIN DESPLEGAR (Adam: esperar a que todo llegue a 10). Sin migraciones.**
  - `09964d937` viático: el tipo del ticket sale por reglas (litros → gasolina; caseta, estacionamiento, hotel, comida por palabras) antes que por la IA; ya no se voltea.
  - `18e974f67` factura con IA: esquema estricto; desde una cotización se arma por código sin IA; la tasa 0 % ya no se vuelve 16.
  - `ef65fa2e2` póliza: la IA elige solo entre las cuentas de gasto hoja de la empresa (enum); en producción aún no hay catálogo, corre el modo anterior.
  - `10bd5d678` Asignar con IA: con varios proyectos del cliente propone el último usado con ese cliente (prod 120 días: 28 de 29) y avisa.
  - `075b65dad` subtipos escritos a mano se guardan en su forma oficial (`subtipoCanonico`).
  - `53672b657` CCTV: lectura de ficha y digitalizar croquis guardan 24 h por empresa + SHA-256 (no se paga dos veces).
  - `ce5926bc9` `configuracionPensamiento`: Opus 5.5 / Fable / Mythos ya no reciben `thinking: disabled` (400).
  - Pruebas en clon limpio: tsc 0 errores; jest completo 708/718 suites, las 10 rojas eran tiempo agotado por carga de la laptop y pasan solas en banda (17 suites, 279 pruebas).
  - Nota: `C:\dev\apps\NEXARA-app\node_modules` perdió `@nestjs/passport`; ahí 26 suites no arrancan. No es del código.
  - `9b9b083bc` «Revisar con IA» (IA-07): casos claros por regla, IA solo en los dudosos; campo nuevo `fuente: regla|ia` (avisado al hilo web para el rótulo).
  - Pendiente: borrador editable de la minuta (toca web). Acta-ia y triage sin cliente se quedan por ahora (decisión del 14-12). `lab.service.ts` ya no existe.
  - Plataformas: API hecho. Web, Android, iOS no aplican: los campos nuevos (`tipo`, `concepto`, avisos, proyecto propuesto) llegan en respuestas que ya pintan.

- **13-12 17:07 México / 23:07 UTC (claude-code, hilo «Pulir los procesos con IA»): Asignar con IA y Complejidad gastan menos IA y leen mejor los datos. Solo API, SIN DESPLEGAR (Adam: esperar a que todo llegue a 10). Sin migraciones.**
  - Adam: «gastar la menor cantidad posible de IA… no sacrifiques calidad… sé súper riguroso… que casi no utilice IA».
  - Costo medido en la puerta (13-11 a 13-12): NEXARA US$0.78; 82 % es la minuta con Sonnet (12 llamadas). Diagnóstico: `C:\dev\datos\proyectos-claude\nexara\ia-diagnostico-2026-12-13.md`.
  - `src/ai/asistente/disponibilidad.ts`: no sugiere a quien tiene permiso aprobado ese día (si lo nombran, avisa) y avisa cuando la jornada ya está llena. El servicio carga permisos y carga de 21 días; si falla, sigue sin ellos.
  - `src/ai/complejidad/regla-complejidad.ts`: rutinas de un punto (entrega, traslado, trámite…) salen BÁSICA sin IA. Medido con 540 actividades reales: cubre 19 % y 100 de 101 iguales a la IA. Una regla de COMPLEJA se descartó (83 %). Además memoria de respuestas de 12 h por empresa (2,000 máx).
  - `src/ai/asistente/aprendizaje.ts`: cada propuesta se guarda en `audit_logs` (`entityType AsistenteIaPropuesta`) y `GET /ai/asistente/aprendizaje?dias=30` (dirección) dice qué campos se corrigen antes de crear. Sirve para decidir qué regla mejorar.
  - `src/meetings/minuta-ia.ts`: 1 reintento en vez de 2 (cada reintento de Sonnet cuesta).
  - Pruebas: `jest src/ai src/meetings` 42 suites, 665 en verde; tsc sin errores en esas carpetas.
  - Pendiente: borrador editable de la minuta y eval Haiku vs Sonnet; ligar proyecto/cotización automático; normalizar subtipos de texto libre; subir memoria de puerta-ia (256 MB, la mató el OOM hoy).
  - Plataformas: API hecho. Web, Android, iOS no aplican: los avisos nuevos llegan en la lista `avisos` que ya pintan; el reporte es solo API por ahora.

- **13-12 ~17:30 México / 23:30 UTC (claude-code, hilo «Homologar las apps con la web», clon `C:\dev\temporal\nexara-apps-homologar`) — Usuarios en el teléfono y capataz estricto de las apps (olas 1 a 3). En main, sin publicar.**
  - Adam: «Sí, haz lo que me recomiendas» → Usuarios en el teléfono solo consulta (`1bff0a030`, arreglos de CI `1c251ee18`). Luego (21:57 UTC) pidió un capataz muy riguroso en diseño, clics e información, «nuestra aplicación más importante».
  - Capataz ronda 2: dos revisores sobre 66 capturas de iPhone, unos 250 detalles. Informes en `C:\dev\datos\proyectos-claude\nexara\apps-capataz-2026-12-13\`.
  - Ola 1 `b71047706`: fuera las notas «en la computadora», saludos e instrucciones de relleno; navegador de periodo sin texto de motivo; ficha de proyecto con chip de salud («Retrasado N días» / «En riesgo»), acciones secundarias en ⋯ y etapas vencidas en rojo; botón apagado legible; el reloj flotante de actividad solo en Módulos (iOS) y fuera de Actividades, Asistencia y Chat (Android).
  - Ola 2 `934d3db8b`, `61b265b80`: aprobar a la vista. Aprobaciones (palomita con confirmación del importe; rechazar sigue en el detalle porque pide motivo), Inicio de dirección (palomita con el Deshacer de 5 s), Gastos, Viáticos iOS (botón en la tarjeta; Android ya decide en la Mesa) y Flotilla (Aprobar y Revisar en la fila).
  - Ola 3 `eb1577135`: tarjeta «Tiempo» clara (era la única oscura del detalle) y sin la nota «Te asignaron esta actividad».
  - Falta (sigue este hilo): color del módulo dentro de cada módulo, Asistencia de equipo (filas de 240 px), Perfil (abre con analítica), Desempeño colapsado, cabecera de Cotización, chips de 44 pt, ⋮ de Notificaciones; después otra ronda de capataz hasta 10. Capturas Android imposibles: la laptop no tiene RAM.
  - Plataformas: Web no aplica. API no aplica. Android hecho (sin capturas), sin publicar. iOS hecho, sin publicar. CI: ver el último run de `ci.yml`.
- **13-12 14:30 México / 20:30 UTC (claude-code, hilo «Homologar las apps con la web», clon `C:\dev\temporal\nexara-apps-homologar`) — Apps al día con la web en cuatro piezas. En main, sin publicar.**
  - Adam: «Revisa cada pestaña… enséñame por aquí las apps… homologarlas a la web». Antes de tocar nada se le enseñó la comparación web contra apps (artifact «Apps contra la web hoy»).
  - `0704175b9` Ficha de proyecto: cabecera con estado y botones de la API (`TRANSICIONES`), cronología de etapas, «Siguiente paso» (programar, arrancar, facturar), «Al plan le falta», pestañas con conteo y vacías, Entrega y Cotización; «Nueva actividad» abre el alta ya ligada al proyecto. Reglas espejo de `proyecto-cronologia.ts`, `proyecto-plan.ts` y `hilo-negocio.ts`.
  - `dd26f17de` Lista de proyectos: focos Vigentes, En riesgo, Atrasados, Datos por llenar y Terminados (misma regla que `/erp/proyectos`, usa `resumen.completitud`) y vista «Clientes de proyecto» que filtra por cliente. Vertientes con los colores de la web (Proyectos `#0680b8`, Servicios `#7a68ba`, Operativo `#b05e2a`).
  - `612a6534b` Mesa de viáticos: pestaña «Mesa» en Viáticos para gestora, dirección y contadora (`gestion-viaticos/bandeja`): Bandeja y Tickets por revisar, autorizar o rechazar con motivo. Un 403 esconde la pestaña. «Por facturar» sigue en la computadora.
  - No hecho a propósito: «Nuevo proyecto» y «Con sobrecosto» no van al teléfono (alta compleja y costos son de contabilidad); las vertientes siguen arriba de «Módulos», que es el Inicio de cuadros de la web (el Inicio de la app es el día). Usuarios en el teléfono espera la decisión de Adam (recomendado: solo consulta).
  - Verificado: CI de `9216d4569` todo en verde (Android assembleDebug + pruebas, iOS compilar + pruebas). La laptop no tuvo RAM para Gradle local (0 GB libres, dos emuladores).
  - Plataformas: Web no aplica (ya estaba). API no aplica (solo se consume). Android hecho, sin publicar. iOS hecho, sin publicar.
- **13-12 19:25 México / 14-12 01:25 UTC (claude-code, hilo «Reestructura», laptop) — Tandas 3 a 6 de la web, capataz de interacción, «Según los hechos» y borrador editable de la minuta. En main, SIN desplegar.**
  - **Adam (13-12, 21:57 UTC):** «cada módulo muestre lo que tenga que mostrar, que no sobresature… hagas el capataz muy riguroso… en la forma de interactuar… Esta es nuestra aplicación más importante». (21:58) «puedes loguearte con datos de prueba de cada tipo de usuario… que analices cada ventana, cada pestaña». (23:37) al cerrar quiere las capturas de todo y la lista de lo que falta. A este hilo le dijo «Espera a que todo llegue a diez»: este hilo no despliega; el despliegue de c6b2e63f lo hizo el hilo de IA por orden suya.
  - **Capataz (fuera de git, `C:\dev\scripts\capataz`):** siete reglas de interacción en `lib/criterio-sistema.js` (acciones principales que compiten, demasiados controles, pestañas de más, lista larga sin buscador, pantalla sin salida, pantalla escasa, toque sin respuesta), umbrales en `lib/canon.mjs`, guía §2n. Recorrido por perfil: `C:\dev\temporal\nx-reest\perfiles.ps1 -Roles a,b -Salida carpeta` (cambia el rol del usuario 43 de la base desechable, lee sus módulos del Inicio y audita a 390 y 1366).
  - **Web:** vacíos sin relleno (Almacén, Guardias, Mis vehículos, Actividades, Tu desempeño, Reuniones sin cifras en cero); Organigrama con letra a escala, «Sin jefe» solo para quien lo arma, buscador en la lista del teléfono cuando hay más de 12 personas y lista sin tarjeta gigante; buscador de arriba sin «…»; letra mínima del sistema de 11 a 12 px (`--ui-fs-caption`, `--ui-text-2xs`, encabezado de `DataTable`); cuadros del Inicio con transición.
  - **Revisar con IA:** `RevisionConIA.tsx` lee `fuente` y dice «Según los hechos» (regla) u «Opinión de la IA».
  - **Minuta editable:** `PUT /api/grabaciones-reuniones/:id/minuta` (`aplicarEdicionMinuta` en `minuta-ia.ts`, sin llamar a la IA, sin migración: marca `editadaAt` dentro del JSON; pone al día las notas de la reunión si eran el borrador tal cual). Pantalla `EditarMinuta.tsx` desde «Corregir minuta»; «Volver a escribir» avisa que se pierden las correcciones. El PDF y el correo salen de la minuta guardada.
  - **Verificado:** `tsc` web y API en 0; jest de meetings 30/30; vitest web completo 3,499 de 3,503 y los 4 restantes en verde al correrlos solos (1 era mío, corregido; 3 de clientes y cotización fallaron por la laptop sin memoria). Falta la ronda del capataz en 10: no hay ningún módulo con 10 confirmado en todos los perfiles.
  - **Trampas del entorno local:** la API de pruebas ahora es `apps/api/dist-v3` del clon (`nx-reest\api3.ps1`, puerto 3121); `prisma generate` en el clon instala paquetes solo y rompe el enlace de `node_modules` (se repara con `nx-reest\arregla-nm.ps1`); `uploads` del clon es un enlace a `C:\dev\apps\NEXARA-app\uploads`.
  - **Plataformas:** Web hecho, sin desplegar. API hecho (PUT de la minuta), sin desplegar. Android/iOS: no aplica todavía (las apps no tienen Reuniones ni Revisar con IA); la letra y los vacíos son de la web.
- **13-12 02:40 México (claude-code, PC, hilo de ARTA) — Ramas viejas de Cursor y contraseña de CT.** `cursor/actividad-tipo-por-renglon-24c4` y `cursor/alta-gasto-un-renglon-7d07` (con la contraseña de CT del commit viejo ca0a3635d) ya no existen en GitHub. La contraseña se guardó en `C:\dev\secrets\nexara\ct-online\` y Adam la conserva. En el checkout de la laptop se borraron sus referencias viejas; los commits quedan protegidos en `refs/rescate/huerfanos-20261213/*` (solo local, nunca empujar). Además, en este hilo se agregó a AGENTS.md la regla «credenciales nunca en GitHub» (de928c1).
- **13-12 02:20 México / 08:20 UTC (claude-code en la PC, hilo del proyecto «Quitar core e integra sin tumbar app») — core.nexara.com.mx e integra.nexara.com.mx RETIRADOS del proxy de producción. app intacta.**
  - Adam, en el hilo: pidió quitarlos «quirúrgicamente sin tumbar app» y, ante la lista, «creo que mejor sí hazlo tú». Otra sesión había subido el mismo cambio (`aaddcb3dd`) y lo revirtió (`bb16891ef`) para dejarlo a este hilo.
  - **Mapa:** ninguno tenía contenedor, base, cola ni tarea propia; solo rutas en `deploy/traefik/nexara.yml`. Sin DNS desde el 14-11 y sin visitas en 72 h (solo intentos fallidos de renovar su certificado). Lo de Integra (go2rtc, tablas `integra_*`, tareas `integra-reconciliar-espejo` cada 15 min, `integra-precalentado-streams`, `integra-sondeo-capacidades`, credencial) vive en app y se quedó.
  - **Quitado** (`453a2289e`, aplicado paso a paso con prueba de app tras cada uno): router `core-a-app` y sus redirecciones; router `integra-go2rtc` con `integra-go2rtc-auth`/`-strip`; `integra.` en `erp-http`, `socket-io`, `api` e `integra-hik-push-http`. core. e integra. contestan 404.
  - **Pasado a app:** la reescritura `integra-hik-host` ahora pone `Host: app.nexara.com.mx` (la API acepta `*.nexara.com.mx`); `GO2RTC_PUBLIC_URL=https://app.nexara.com.mx/go2rtc` en `deploy/.env.nexara` del servidor y por omisión en el compose; API reiniciada sin corte (relevo en 12 s, sin un solo 5xx). La prueba `integra-nvr-ruta.spec.ts` pide ya el estado nuevo.
  - **Trampa:** `/opt/traefik/config/nexara.yml` se repone cada minuto desde `/var/www/nexara-app/deploy/traefik/nexara.yml` (`/etc/cron.d/traefik-guest-routes`). Se cambió ese archivo y quedó **preparado** con la versión de main (`git checkout 453a2289e -- deploy/traefik/nexara.yml`) para que el siguiente `git pull --ff-only` pase.
  - **Respaldos:** base completa `/root/respaldos-predeploy/nexara-20261213-antes-retiro-core-integra.dump` (174 MB, 3,565 entradas); proxy, env y pasos en `/root/retiro-core-integra-20261213/`. Conexión con los equipos: `docs/integra-dispositivos/README.md` y la copia privada en `docs/integra-dispositivos/privado/` (ignorada por git) y `C:\dev\secrets\nexara\integra-dispositivos\` (ahí también el volcado completo de la base).
  - **Verificado al final:** app `/login`, `/erp/pizarra`, `/api/health/live`, `/socket.io`, `/version.json`, `api.` y el sitio en 200; aviso de equipos por `api.` y por la IP llega a la API; go2rtc interno 200; sin errores nuevos en API ni web.
  - **Volver atrás:** `cp /root/retiro-core-integra-20261213/checkout-nexara.yml.antes /var/www/nexara-app/deploy/traefik/nexara.yml` y `cp …/env.nexara.antes deploy/.env.nexara` + `bash deploy/reiniciar-sin-corte.sh api` con `FORZAR_RECREAR=1`.
  - **Pendiente (decide Adam):** los equipos siguen callados desde el 15-11 (apuntan a `integra.`); reapuntarlos con `integra-recablear-equipos.cjs` pide su OK y alguien en la oficina. `acme.json` aún guarda certificados viejos de core. (con ops., finance., etc.) que Traefik intenta renovar y fallan; borrarlos pide OK. El URI de core. sigue registrado en Google Cloud (SSO). Disco del servidor en 90 %.
  - **Plataformas:** Web: no aplica (sin cambio de código de la web). API: solo variable y reinicio. Android/iOS: no aplica (usan `api.` y `app.`).

- **12-12 22:20 México / 13-12 04:20 UTC (claude-code, hilo «Reestructura de Nexara», laptop) — OLA 0 en las apps: las tres vertientes arriba de «Módulos» (Android e iOS). En main, sin publicar.**
  - Mismas reglas que la web (`apps/web/lib/inicio-cuadros.ts`): `ModulosRules.vertientes` y `sinVertientes` en Kotlin y Swift. Proyectos abre el módulo Proyectos, Servicios abre Clientes y Operativo cambia a la pestaña Actividades; esos módulos ya no se repiten en la cuadrícula. Solo salen a quien lleva Proyectos o Clientes; el personal de campo ve su «Módulos» igual que antes. Se esconden mientras se editan favoritos y durante la búsqueda.
  - Pantalla: un renglón grande por vertiente (mosaico de 48, nombre, frase y flecha) antes de Favoritos: `ModulosScreen.kt` (`FilaVertiente`) y `ModulosView.swift` (`filaDeVertiente`). Conexión: `ConsoleNavHost.kt` y `CoreShellView.swift` pasan `tieneActividades` y abren la pestaña.
  - Verificado: Android `ModulosRulesTest` 16/16 (3 nuevas) y la suite completa `testDebugUnitTest` 1,713 pruebas, 0 fallas; captura Robolectric de «Módulos» en claro, oscuro y letra grande revisada a ojo (`-Pcapturas=true --tests "*CapturasV2Test.modulos*"`). iOS: 3 pruebas nuevas en `ModulosRulesTests`; no se compila en esta máquina (sin Mac), corre en el CI.
  - Adam (12-12, 22:00): «Se ve bien la interfaz inicial… no es perfecto, hay que mejorarlo… lo importante es ya cuando entres a los módulos, también cómo se ve en cada módulo y cómo está de la estructura de cada cosa y de conexiones entre sí». No dio OK para desplegar. Sigue: foto y calificación de cada módulo por dentro, pulir el Inicio, armazón común y Proyectos.
  - Entorno local: los usuarios de prueba 17 y 43 ahora entran por omisión a la empresa 3 de la base desechable (la que tiene datos: 116 actividades, 7 clientes). `C:\dev\temporal\nx-reest\base.ps1` fotografía y mide los 18 módulos (`base\`).
  - Plataformas: Web hecho, sin desplegar. API no aplica. Android hecho, sin publicar. iOS hecho, falta compilar en CI; sin publicar.
- **12-12 22:05 México / 13-12 04:05 UTC (claude-code, hilo «Retomar y desplegar web», laptop) — Servidor limpiado y respaldo diario reparado.**
  - **Qué pasó:** el respaldo diario de Nexara (`/root/respaldo-nexara.sh`, 03:30 México) no corría desde el 08-12 porque el disco pasaba de 90 % («Disco al 91 %: no se respalda hoy»). Con OK de Adam («límpiame el servidor») se borraron 9 respaldos predespliegue/premigración de Nexara del 29-11 al 06-12, `/root/nx-horarios-pago-20261125`, `/root/nx-web-luis-20261125`, `/root/restic-prueba`, `/tmp/tall.json`, `/tmp/tr.txt`, `syslog.1`, journal a 50 MB y `curlimages/curl`: 2.2 GB. Se conservaron los predeploy del 07-12 al 12-12, los semanales, los de QuillSlate y ARTA, volúmenes y las imágenes `experiencebt-corporate:rollback-*` (son de otro hilo).
  - **Arreglo:** `deploy/backup/respaldo-nexara.sh` ahora se detiene solo con menos de 2 GB libres (antes, con 90 % o más). Instalado en `/root/respaldo-nexara.sh` (copia previa `.antes-20261213`) y corrido a mano: `nexara-semanal-2026-12-13.dump` (167 MB) listo.
  - **Verificado:** todos los contenedores arriba, login y nexara.com.mx en 200. Disco: 3.8 GB libres (95 %) porque otros hilos siguieron compilando; la limpieza semanal de imágenes corre hoy domingo 03:50 México.
  - **Pendiente:** el disco de 75 GB queda justo con tantos productos; conviene ampliar el volumen del Hetzner o mover productos retirados. Decide Adam.

- **12-12 21:45 México / 13-12 03:45 UTC (claude-code, hilo «Reestructura de Nexara», laptop) — OLA 0 de la reestructura por vertientes: Core sin menú lateral, con Inicio de cuadros. En main, SIN desplegar.**
  - Adam (12-12): «un formato tipo Odoo… de cuadritos… no me gusta que sea un sidebar… tú te metes al modulito y cuando sales, le das la flechita para atrás… y sean 3 módulos grandotes: proyectos, servicios, operaciones». Aprobó plan y maqueta: «Sí, obviamente trata de hacerlo más visualmente atractivo… nada sobresaturado… que lo entienda cualquiera». Plan de 7 olas y maqueta: `C:\dev\datos\proyectos-claude\nexara\reestructura-2026-12-12\index.html`; decisiones en la memoria `nexara-reestructura-vertientes-2026-12-12`.
  - Qué cambió (solo `apps/web`): `/erp/inicio` es el inicio de Core (`CORE_HOME_PATH`): saludo, cuadros grandes de vertiente y los módulos de la persona (`app/(panels)/erp/inicio`, `lib/inicio-cuadros.ts`). El AppShell en `/erp` va sin barra lateral (`data-cuadros`): «‹ Inicio» en cada módulo, la cuenta (perfil, cambiar de cuenta, cerrar sesión) en la foto de arriba, y en el teléfono la primera pestaña es Inicio (ya no hay cajón «Módulos»). Permisos sin cambios: los cuadros salen del mismo menú ya filtrado; `/erp/inicio` lo abre todo interno (no el rol cliente).
  - Vertientes hoy (hasta las olas 1 a 5): Proyectos abre el módulo Proyectos, Servicios abre Clientes y Operativo abre Actividades; esos tres ya no se repiten abajo. Solo salen a quien lleva Proyectos o Clientes; instaladores y soporte ven directo sus módulos (antes tres cuadros les abrían lo mismo). Las columnas se acomodan para que el último cuadro no quede solo (`columnasDeCuadros`).
  - Verificado: tsc web 0; vitest 405 archivos, 3,496 pruebas en verde (nuevo `lib/inicio-cuadros.spec.ts`; `legacy-path-remap.spec.ts` actualizado al nuevo inicio). Web compilada del clon en :3026 contra la base desechable (API dist-v2 :3121): con el usuario 43 en roles ceo, ing_campo, contabilidad, dir_operaciones y administrativo, cada uno ve solo sus cuadros y nunca la barra lateral.
  - Capataz (tipo erp, `--anchos todos`, /erp/inicio + módulos): rondas 8 → 8.9 → 9 → 10 → 10 → 10 → 9.5 (al sumar un tercer módulo salió el título del Inicio a 28 px contra 22 de las demás) → 10/10 automático en la ronda 8 (3 pantallas × 11 anchos). Tachones corregidos: nombre accesible y tamaño táctil del botón de cuenta, altos desparejos en la barra, cuadro huérfano, brinco al cargar (CLS 0.23), letra de 12 px y título fuera de escala. A ojo: se quitaron cuadros que abrían lo mismo y la miga cortada en teléfono. Informes en `C:\dev\temporal\nx-reest\ronda*`; capturas para Adam en `…\reestructura-2026-12-12\ola0\`.
  - Capataz general endurecido (fuera de este repo, `C:\dev\scripts\capataz`): criterio de sistemas §2l (`lib/criterio-sistema.js`: pantalla-saturada, parrafo-de-relleno, tabla-ancha en tipos erp y saas) y revisión a ojo de proceso, calidad de la información y limpieza por perfil. Regla en `~/.claude/rules/capataz-diseno.md`.
  - Listón: 2 `eslint-disable no-img-element` nuevos en AppShell (marca y foto), el mismo patrón que ya usaba el archivo para el logo y el avatar.
  - Notado, no tocado: el rol contabilidad ve «Nómina y pagos» (Adam pidió que la contadora nunca la vea: va en la ola de perfiles y dinero); las apps conservan su Inicio por rol y la lanzadera «Módulos».
  - Entorno local: `C:\dev\temporal\nx-reest\levantar.ps1` (base 55491, API :3121, web :3026), `ronda.ps1`, `roles.ps1`, `fotos-adam.ps1`. Clon de trabajo `C:\dev\temporal\nexara-reestructura` (el checkout `C:\dev\apps\NEXARA-app` sigue con 78 archivos ajenos sin commit; no se tocó).
  - Espera a Adam: su visto bueno para desplegar la web. Sigue: vertientes en «Módulos» de Android e iOS y Ola 1 (Proyectos).
  - Plataformas: Web hecho, sin desplegar. API no aplica (sin cambios). Android e iOS pendientes: poner las tres vertientes arriba de «Módulos» (hoy ya abren los módulos desde mosaicos).

- **12-12 17:45 México / 23:45 UTC (claude-code, hilo «Retomar Nexara») — DESPLEGADO `77386132` (chat ordenado, sin resúmenes) y BORRADOS 66 mensajes automáticos. Apps sin publicar.**
  - Adam: «Si tienes mi OK para borrar los 66 mensajes y desplegar» y, antes, «cuando tú arrobes algo no aparezca como el código en la escritura… como lo hace WhatsApp».
  - `773861327`: en Android (`ChatMencionesBorrador.kt`) e iOS (`ChatMarkup.agregar`/`aMarkdown`) la barra de escritura enseña «@Nombre» o la etiqueta; el código `[…](user:ID|/ruta)` se guarda aparte y se pone al enviar (y al adjuntar). La web ya lo hacía (`lib/chat-mentions.ts`). Android: `ChatMencionesBorradorTest` 4/4 y `ChatListFilterTest` 5/5; iOS: `ChatMencionesBorradorTests` y `ChatSupervisionTests` corren en el CI.
  - Borrado: respaldo `/root/respaldos-predeploy/nexara-20261212-2340-antes-borrar-automaticos.dump` (174 MB, 3,565 entradas). Una transacción con el criterio de la purga del 11-12 (`](/erp/`, «Resumen de ayer:», «Hoy entras a las»): 66 borrados, 0 respuestas huérfanas, quedan 42 de personas.
  - Despliegue: `/root/deploy-api-web.sh` (sin migraciones), `:prev` = `bacc1999`. Health y `version.json` en `77386132`; 0 reinicios, 0 errores; 200 en login, `/erp/reuniones` y el sitio. Disco 6.1 GB libres (92 %): urge limpiar.
  - Plataformas: Web y API desplegadas. Android e iOS en main, sin publicar (Adam: «aguárdame con las apps»).

- **12-12 ~17:50 México (claude-code, hilo «Retomar Nexara») — chat: supervisión aparte y sin resúmenes. En main `ec25e7366`, SIN desplegar; el borrado en la base espera el sí de Adam.**
  - Adam: «las de supervisión deben de estar más compactas… no estén en los chats principales» y «elimina todas las conversaciones… de resumen de lo que pasó ayer… No necesitamos resúmenes de nada».
  - Web (`ChatSidebar`, `chat-visual.ts`): secciones «Supervisión» (conversaciones de otros `supervised` y el canal «Supervisión de Actividades») y «Anteriores» (sin mensajes en `DIAS_EN_USO`=21 días y sin no leídos), plegadas de inicio; arriba Fijados y Recientes. Android e iOS: «Todos» ya no trae la supervisión; ficha «Supervisión» que solo aparece si hay algo. API: `resumenDiarioEncendido` apagado por omisión (`RESUMEN_DIARIO=1` lo enciende). Los mensajes automáticos ya no se escriben desde el despliegue de hoy (`avisoDirecto` apagado).
  - Verificado: vitest `components/chat` 84/84; tsc web 0; jest `resumen-diario` 6/6; Android `ChatListFilterTest` 5/5 (compila). iOS: `ChatSupervisionTests` nuevo, corre en el CI (sin Mac).
  - Producción (solo lectura): 108 mensajes vivos; 66 son automáticos escritos entre la purga del 11-12 y el despliegue de hoy (mismo criterio que la purga: `](/erp/`, «Resumen de ayer:», «Hoy entras a las»). Los 42 restantes son de personas (incluye los 7 del canal «Supervisión de Actividades», que se quedan).
  - Espera a Adam: borrar esos 66 (respaldo antes) y desplegar este commit.
  - Plataformas: Web hecho. API hecho. Android hecho. iOS hecho, falta compilar en CI.

- **12-12 16:58 México / 22:58 UTC (claude-code, hilo «Retomar Nexara», laptop) — DESPLEGADO a producción `bacc1999` (web y API con la migración de invitados externos). Apps NO publicadas.**
  - Adam (22:48 UTC): «Despliégalo, por favor, todo. Bueno, aguárdame con las apps y despliégame la web, por favor.»
  - Antes corría `a9b16694d` (07-12). Sale todo lo de simplificar (menú de 7 grupos, avisos inteligentes, Inicio, Actividades, Reuniones, cámaras en un chat, chat en burbuja, Usuarios+Plantilla, Incidencias+Multas, Desempeño en Parámetros), la limpieza de módulos ocultos, portada de la S10 Ultra y lo demás de main. CI de `ba08ffa28` en verde; `b36c410e7` y `bacc19997` son [skip ci] (docs y capturas).
  - Respaldo: `/root/respaldos-predeploy/nexara-20261212-2250-antes-simplificar.dump` (174 MB, 3,565 entradas, modo 600). Imágenes anteriores etiquetadas `nexara-api:prev` y `nexara-web:prev`.
  - `/root/deploy-migrar-sin-corte.sh` de 22:49:31 a ~22:58 UTC: aplicó `20261211075000_reunion_invitados_externos` (la columna existe), MIGRADO, API_LISTO, WEB_LISTO (relevo en 8 s).
  - Revisado: `/api/health/live` y `version.json` en `bacc1999`; api healthy, 0 reinicios, 0 errores en registros; 200 en `app.nexara.com.mx/login`, `/erp/reuniones` y `nexara.com.mx/`. Disco 7.0 GB libres (91 %): conviene liberar.
  - Capataz: 10/10 automático el 11-12 en las pantallas simplificadas; no se repitió sobre producción.
  - **Volver atrás:** `docker tag nexara-api:prev nexara-api:latest && docker tag nexara-web:prev nexara-web:latest` y `bash deploy/reiniciar-sin-corte.sh api` / `web` (la columna nueva no estorba a la versión anterior).
  - Plataformas: Web desplegada. API desplegada. Android e iOS: en main, sin publicar (Adam: «aguárdame con las apps»).

- **12-12 ~16:10 México (claude-code, hilo «Retomar Nexara», laptop) — retomé todo: la maqueta de simplificar ya estaba en main; arreglé la prueba de iOS que tumbaba el CI. SIN desplegar.**
  - Adam: «CONTINUA YA SE CONECTO MI LAP ENSEÑAME COMO QUEDO TODO CUANDO ACABES».
  - Lo pedido (Reuniones sin panel de arriba, «Diseñar con IA» en un chat, Inicio en cuatro bloques, Actividades en una lista) ya estaba en main (`c3680ccb8`, `624c32ada`, `38025d307`, `7259307d5`), capataz 10/10 automático el 11-12. No se repitió.
  - `ba08ffa28`: `ModulosRulesTests.testLasFamiliasSalenEnOrdenConSusModulos` esperaba 3 módulos en Recursos; con Reuniones son 4. Era lo único que fallaba en iOS del CI de `bddc0e288`. El fallo de Android en ese CI fue un 429 de Maven Central (red), no de código.
  - Capturas para Adam en `C:\dev\datos\proyectos-claude\nexara\como-quedo-2026-12-12\` (`hoja-escritorio.jpg`, `hoja-celular.jpg`): web del capataz del 11-12 (mismo código), iPhone del CI del 12-12 y Android del 06-12 (Android sin capturas nuevas de Reuniones).
  - No se pudo compilar la web otra vez: la laptop quedó con ~0.2 GB de RAM libre por servidores de otros hilos (BOLETERA y ExperienceBT en next dev, ComfyUI 7 GB, Gradle). No los detuve (no son míos).
  - Checkout `C:\dev\apps\NEXARA-app`: 78 archivos sin commit de otros hilos (ronda 12 del capataz web y Nueva cotización de iOS, 06-12 a 11-12) y atrasado de origin/main; no lo toqué. Trabajé en el clon `C:\dev\temporal\nx-retomar-1212`.
  - Espera a Adam: desplegar main con respaldo (incluye la migración `20261211075000_reunion_invitados_externos` y la limpieza de módulos ocultos); nueva versión de apps a tiendas (Reuniones en Android e iOS).
  - Plataformas: Web: sin cambios. API: sin cambios. Android: sin cambios. iOS: prueba arreglada.

- **12-12 México (claude-code, hilo «Simplificar Nexara») — Reuniones ya existe en las apps (Android e iOS). En main, SIN desplegar ni publicar.**
  - Adam: «el tema de reuniones no existe en la app, no sé por qué». Causa: el módulo nunca se hizo en las apps; solo estaba en la web. El API ya mandaba la clave `reuniones` en `me/navigation` (todo el personal interno la tiene por `url-matrix`).
  - Commits: `0fa5d7f52` Android y `dac2682b8` iOS. Pestañas «Reuniones» (próximas, de la más cercana; anteriores, de la más reciente) y «Mis acuerdos» (avanzar Pendiente → En proceso → Cumplido con un toque, solo el responsable). Detalle con agenda, participantes, invitados de fuera, acuerdos y «Ver el acta (PDF)» en el visor nativo. Grabar desde el teléfono queda para después (se graba en la web).
  - Verificado: Android `compileDebugKotlin` sin errores y `testDebugUnitTest` completo en verde (incluye `ReunionesRulesTest`). iOS: no se puede compilar en Windows; revisado a mano y con pruebas nuevas (`ReunionesRulesTests`, `ModulosRulesTests` a 13 módulos) que corren en el próximo build de Mac/Actions. Demo con fixtures (`DemoFixtures+Reuniones.swift`).
  - Pendiente: compilar iOS en Actions/Mac; capataz de apps con capturas; publicar en tiendas solo con el sí de Adam. Desplegar la web y API sigue esperando su sí.
  - Plataformas: Web: ya existía. API: sin cambios (ya servía). Android: hecho. iOS: hecho, falta compilar.

- **11-12 ~18:30 México / 00:30 UTC (claude-code, hilo «Simplificar Nexara») — maqueta aprobada implementada en main, SIN desplegar.**
  - Adam: «Si doy visto bueno, comienza a implementarlo» y «en las reuniones quita el panel de arriba… y lo del número 3 de la de diseñador de cámaras, así, exacto». Commits: `c3680ccb8` Inicio del dueño en cuatro bloques (Hoy en campo, Actividades atrasadas, Espera tu firma, Cotizaciones de la semana; `lib/inicio-campo.ts`, `components/inicio/BloquesCampo.tsx`), `624c32ada` Reuniones sin el panel de arriba (la islita flotante controla la grabación, también dentro de Reuniones), `38025d307` Actividades como una sola lista: Hoy · Por revisar · Terminadas con buscador, filtro de persona y «Luis le asignó a X / X se autoasignó» (`lib/actividades-lista.ts`, `components/pizarra/ListaActividades.tsx`), `7259307d5` Diseñador de cámaras: «Diseñar con IA» en un solo chat (subir plano + describir; con plano usa la lectura de croquis con lo escrito como indicación, sin plano `leerFraseDeSitio`; `_editor/AsistenteDiseno.tsx`).
  - Verificado: tsc web 0; vitest pizarra+lista 121, videovigilancia+cctv 280, inicio 50, reuniones 18. Capataz: 10/10 automático en ronda 6 (Actividades, Reuniones, Diseño de cámaras; 11 anchos; informe `C:\dev\datos\capataz\nexara\2026-12-11_1914\INFORME.md`) tras `f1bb70134`, `95e1df617`, `7f74ca42b` y el resumen fijo de Reuniones (burbuja sobre la barra del teléfono, permiso del micrófono solo al grabar, un solo botón principal, sin brincos al cargar). Ojo: la cuenta de prueba no tiene equipo, así que Inicio en cuatro bloques y la lista «Hoy» no se vieron con datos.
  - Pendiente: capataz 10/10; desplegar solo con el sí de Adam (migración `20261211075000_reunion_invitados_externos`).
  - Plataformas: Web hecho. API hecho. Android/iOS: Inicio hecho; Actividades como lista y ficha de cliente editable pendientes en las apps; el diseñador de cámaras y Reuniones no están en las apps (no aplica).

- **11-12 ~14:30 México / 20:30 UTC (claude-code, hilo «Simplificar Nexara») — más de la parte 3 en main, SIN desplegar.**
  - Adam: «CONTINUA CON TODO LO QUE TE PEDI DE SIMPLIFICACION». Commits: `86d67b8ed` ficha de cliente (datos fiscales con «Agregar» y «Editar» en sitio), `a019c4f9e` pestañas Usuarios+Plantilla e Incidencias+Multas (`components/personas/PestanasPersonas.tsx`), `9fab434e9` Inicio del dueño sin «Por cerrar», «Ganadas», «Caja», «Por cobrar», «Por pagar» (quedan cotizaciones enviadas y firmadas; web, Android e iOS), `b0bb59c79` chat de la web en burbuja de esquina (`components/chat/ChatBurbuja.tsx`, `WorkspaceChat compacta`), fuera del menú de Core; `/erp/chat` sigue para las ligas, `7e9320891` Actividades con tres pestañas a la vista (Mías, Mi equipo, Por revisar; «Lo que asigné» y «Solicitudes» como enlaces), `96efc6315` Desempeño: pesos y metas en Parámetros › Desempeño (`desempeno.*`, `AsyncLocalStorage` en `kpis-equipo.ts`; sin ajuste rigen los del 29-10).
  - Verificado: tsc web y API en 0; vitest inicio 52, chat+shell 116+69, pizarra 117, personas/clientes; jest kpis+parámetros+nómina 330; Android `compileDebugKotlin` sin errores. Sin capataz todavía.
  - Pendiente: OK de Adam a la maqueta y a qué «isla de arriba» quitar en Reuniones; Diseñador de cámaras como chat (ya existen «Armar con IA» y «Digitalizar»: falta juntarlos en un chat); capataz 10/10; desplegar solo con su sí (migración `20261211075000_reunion_invitados_externos`).
  - Plataformas: Web hecho. API hecho. Android/iOS: Inicio hecho; chat se queda estilo WhatsApp (pedido de Adam); fichas de cliente editables y pestañas de Actividades pendientes en las apps.

- **11-12 ~13:40 México / 19:40 UTC (claude-code, hilo «Animación de portada en la Galaxy Tab S10 Ultra») — la portada 3D (el logo que se arma) ya no se apaga en una tablet grande acostada. En main, SIN desplegar (Adam decide).**
  - Adam (18:50 UTC): «el vertical del teléfono ayúdame a armarlo pero para la tableta S10 Ultra… y que igual cuando se rote se vea la animación y se vea en el encuadre del ancho».
  - Medido en un clon de `origin/main` a la medida de la S10 Ultra (CSS 711×1138 / 1138×711, DPR 2.6, UA SM-X920), con alturas reales de Chrome: de pie (711×1138 y 711×990) y acostada a 711 y 560 de alto la escena ya se encuadraba bien y se reacomoda al girar. **Falla:** con 539 px de alto o menos (`BAJA`) la portada se iba a la versión sin 3D; una S10 Ultra acostada con la barra de Chrome, sus pestañas y la barra de tareas de Samsung queda en ~500–560 px, así que podía quedarse sin animación o perderla al girar.
  - Cambio: `BAJA` = `(max-height: 539px) and (max-width: 1023px)` en `components/sitio/tienda/servicios.ts` (lo usan el guion de arranque y `puedeCon3d` al girar) y la misma consulta en `tienda.module.css` (servicios en lista); `servicios.spec.ts` usa la constante. Un teléfono acostado (915×412) sigue sin 3D, como antes.
  - Verificado: vitest de `components/sitio/tienda` 146/146. Capturas antes/después (1138×480, 520, 560, 711; 711×990, 1138; giro en vivo; recorrido a 1138×500) en `C:\dev\datos\proyectos-claude\nexara\portada-tablet-s10-2026-12-11\` con el script `tab2.mjs`. Sin tableta física ni Samsung Internet: falta que Adam lo vea en su S10 tras desplegar.
  - Después (Adam, 18:53 UTC: «si se rota la pantalla se vea la animación en rotación… ajustada al formato»): al girar de pie ↔ acostada la cámara ya no brinca al nuevo encuadre, se desliza en 0.9 s desde la toma que llevaba (`poseGiro`/`giro`/`DURA_GIRO` en `escena.ts`); la animación sigue corriendo sin reiniciarse. Cuadros a 80–1600 ms del giro en `…\\portada-tablet-s10-2026-12-11\\giro-suave\\` (script `giro.mjs`).
  - Plataformas: Web: hecho (sin desplegar). API: no aplica. Android/iOS: no aplica (es el sitio público, no las apps).

- **11-12 01:40 México / 07:40 UTC (claude-code, hilo «Limpiar módulos ocultos de la plataforma») — MÓDULOS OCULTOS FUERA DE MAIN. SIN DESPLEGAR: desplegar pide otro sí de Adam, con respaldo.**
  - Adam (07:00 UTC, por el coordinador): «de lo que me pediste de las purgas y de arrancar los avisos y del main y todo, sí». Incluye SCIM.
  - **API** (`app.module.ts`): fuera AccessControl, Noc, Lab, Tenders, SalesTargets, MobileCrm, CrmActivities, Cvs, WorkProjects, Maintenance (activos/órdenes), HeroSlides, HeroVideo, SocialPosts, Documents, InternalComunicados, Scim; de SlaTracker y Rrhh solo módulo y controlador (el cron usa `sla-tracker.service.ts`; celebraciones y folios usan `rrhh/nomenclatura.ts`); de Kb solo el controlador `kb` de administración (`kb-public` se queda). Ningún cambio a `schema.prisma`, tablas ni datos. Lab era lo único que escribía `featureFlag`: la prueba de `modelos-fuera-de-alcance` ahora exige que nadie las escriba.
  - **Web:** fuera /erp/{kb,news,dashboard,architecture,audit,documents,facilities,activities/*,pizarra/que-sigue,hr/attendances,hr/orgchart,clientes/{comercial,corporativo,proyecto},actividades/{diarias,tareas,servicios,proyectos}}, /finance y /hr, `components/{crm,studio}`, 6 piezas muertas de `components/ops` y 9 librerías muertas. Las direcciones viejas no dan 404: `pantallaRetirada()` en `lib/legacy-path-remap.ts`, llamada en `middleware.ts` en el mismo salto que `normalizeLegacyPath` (va aparte a propósito para que los permisos no cambien). Respaldos que apuntaban a /erp/dashboard ahora van a /erp/pizarra; el riel de RH lleva a /erp/organigrama. No se tocaron `sidebar-presentation.ts` ni `core-surface.ts` (son del hilo «Simplificar Nexara»). En `access-matrix.ts`/`page-matrix.ts`/`url-matrix.ts` siguen las entradas de catálogo de esas rutas (no salen en el menú: `CORE_OLA1_MODULE_IDS` las filtra).
  - **iOS:** fuera `CoreMoreHubView.swift` y `CoreModulePendienteView`. Android: no tenía huérfanos.
  - **Verificado en el clon `%TEMP%\nx-limpia`:** tsc de API y web en 0; web 396 archivos / 3,470 pruebas en verde; API 709 suites en verde (la única que falló, por leer `lab.controller.ts`, quedó corregida y en verde). Listón: 8 specs borrados y 9 aserciones eran del código retirado (archivados con él); ninguno de código vivo. iOS no se compiló aquí (sin Mac): lo valida el CI.
  - Respaldo del código: `C:\dev\datos\proyectos-claude\nexara\modulos-archivados\` (tar completo + `por-modulo/` + `LEEME.md`).
  - Plataformas: Web hecho; API hecho; iOS hecho (CI); Android no aplica (sin huérfanos).
  - **Pendiente:** el despliegue (sí aparte de Adam, respaldo antes, un despliegue a la vez con el script sin corte). Aviso suelto sin arreglar: la API manda a `/erp/vehiculos/danos` y esa página no existe.

- **11-12 01:42 México / 07:42 UTC (claude-code, hilo «Simplificar Nexara») — partes 3 y 4 en main, SIN desplegar.**
  Commits: f4343288b proyectos sin «Incompleto» en rojo (avance siempre visible, «Faltan N datos» discreto; Finalizar y
  Reabrir ya existían en el detalle) · d97f57520 asistencia: `POST me/activities/:id/iniciar` responde 422 `SIN_ENTRADA`
  si no hay entrada de hoy (fuera: dirección, sin checador, guardia; si la consulta falla no frena) y el push dice «o no
  se contará el día»; apps ya muestran el mensaje del servidor · 6132356c8 reuniones: islita de grabación arrastrable
  (posición en localStorage, flechas, Inicio la regresa) y «Qué se graba: Mi micrófono / La llamada / Los dos»
  (getDisplayMedia + mezcla; se elige ya grabando porque page.tsx de reuniones estaba sucio en otra sesión) ·
  e58198c59 invitados de fuera en reuniones (MIGRACIÓN aditiva 20261211075000: `invitadosExternos` JSONB [] en
  operational_meetings; PUT reuniones/:id/invitados; entran al contexto de la minuta y al PDF). Apps: sin reuniones, no
  aplica. Pruebas: api projects 152, me+attendance 600, meetings 86; web tsc 0 y specs de reuniones/proyectos en verde.
  Pendiente: ficha de cliente, fusiones Usuarios e Incidencias (archivos sucios de otra sesión), maquetas de Inicio,
  Actividades y burbuja de chat (esperan OK), Desempeño, cámaras con IA. Desplegar pide el sí de Adam y capataz 10/10.
- **11-12 01:35 México / 07:35 UTC (claude-code en la laptop, hilo «Simplificar Nexara») — PURGAS HECHAS EN PRODUCCIÓN y parte 1 (avisos inteligentes) en main, SIN desplegar.**
  - Adam (07:00 UTC): «Sí, los 54 mensajes déjalos. Y los 1422 también elimínalos todos… elimínalos, literal… lo de la cotización, sí» y «Sí, de lo que me pediste de las purgas y de arrancar los avisos y del main y todo, sí… arranca con todo».
  - Respaldo: `/root/respaldos-predeploy/nexara-20261211-antes-purgas.dump` (165 MB, 301 tablas). Borrado en una transacción: `notifications` 45,372 → 0; `chat_messages` 1,436 automáticos (1,434 vivos + 2 ya borrados; criterio: TEXT con `](/erp/`, «Resumen de ayer: lo que la plataforma…» o «Hoy entras a las … lo puso …»; 1 respuesta en hilo quedó sin padre) → quedan 42 mensajes de personas; cotización `EJ-CCTV-4` borrada (quedan 108). «Por facturar» NO se tocó en la base: es calculado de actividades/cotizaciones/pedidos/pagos; se quita como función en la parte 2.
  - Parte 1 (API, en este commit): `ChatService.avisoDirecto` apagado (`CHAT_AVISOS_AUTOMATICOS=1` lo enciende); `notifications/avisos-inteligentes.ts`: lo informativo ya no se genera para nadie (salvo evidencia por revisar y cotización pasada) y cada aviso de «ya quedó» borra los pendientes de la misma entidad (`RESUELVE`); asignación: «X se autoasignó Y» / «Luis le asignó Y a X», y a los vigilantes solo Supervisor General + jefe directo (`supervisoresDirectos`); cotización por vencer y vencida sin enviar: solo a quien la hizo; `recordatorios-jornada` borra el «sin actividad» del jefe en cuanto la persona arranca, come o cierra. Pruebas: `src/notifications` y `recordatorios-jornada` 151/151; `tsc` de la API en 0.
  - Ojo: hasta desplegar, la plataforma sigue creando avisos y mensajes automáticos con el código viejo. Al desplegar, las cotizaciones en borrador ya vencidas le mandan un aviso a quien las hizo (la tabla quedó vacía).
  - Apps: no aplica en esta parte (los textos y destinatarios vienen de la API). Web: la campanita ya lee de la API.

- **11-12 00:58 México / 06:58 UTC (claude-code en la laptop, hilo «Simplificar Nexara») — Plan por partes, sin tocar código ni datos. Espera el visto bueno de Adam.**
  - Adam (11-12, dictado): quitar módulos de más, chats sin mensajes automáticos, avisos solo al responsable y que se quiten solos, «autoasignó/asignó», estados de proyecto, nadie trabajando sin entrada, islita de reuniones movible y grabar audio del sistema, planos de cámaras con IA; purgar notificaciones, mensajes automáticos, los 109 «por facturar» y las cotizaciones con folio viejo.
  - Plan: `docs/SIMPLIFICAR-NEXARA-2026-12.md` (partes 0 a 5).
  - Conteos de producción (solo lectura, 06:55 UTC): notificaciones 45,372 (22,981 sin leer); chat 1,422 de 1,476 mensajes son avisos automáticos (llevan `](/erp/`); «por facturar» es calculado (0 descartes hoy), se limpia con `por_facturar_descartes`; cotizaciones sin nomenclatura: solo 1 (`EJ-CCTV-4`, borrador).
  - NO hay nada borrado. Las purgas esperan respaldo y el sí literal de Adam. 78 archivos sin commit en el checkout son de otras sesiones (capataz ERP, iOS Nueva cotización): no los toqué.

- **11-12 00:45 México / 06:45 UTC (claude-code, hilo «Limpiar módulos ocultos de la plataforma») — INVENTARIO HECHO, NADA QUITADO TODAVÍA; espera el sí de Adam.**
  - Adam (06:20 UTC): «hay muchos módulos que literalmente no existen dentro del sidebar… pero existen en el servidor como ocultos… Necesito que me vueles todo eso… que me dejes limpia la plataforma». Los módulos se guardan en su computadora como código reutilizable.
  - Respaldo: `C:\dev\datos\proyectos-claude\nexara\modulos-archivados\` (tar completo de `apps/` en `9e510da08` + `por-modulo/` + `LEEME.md` con la lista propuesta y lo que se queda).
  - Hallazgos: las pantallas de los paneles viejos (ops, crm, studio, lab, integra) ya no existen en web; el middleware manda todo a la pizarra. Lo que queda oculto: 15 módulos de API sin ningún llamador, 3 más que mueren con sus pantallas (documents, internal-comunicados, kb admin), ~8 páginas /erp solo por URL, 14 atajos de redirección sin uso, componentes muertos y 2 vistas iOS. Integra (API) **se queda**: la usan checada, comidas, pagos, festivos, foto del perfil y el envío de Hikvision. Ningún cambio a `schema.prisma` ni a datos.
  - Ojo: el checkout `C:\dev\apps\NEXARA-app` tiene 78 archivos sin commit del 07-12 (otra sesión) y va 65 commits atrás; este hilo trabaja en un clon aparte (`%TEMP%\nx-limpia`) y no los toca.
  - Aviso suelto: la API manda avisos a `/erp/vehiculos/danos` (`danos-vehiculo.service.ts:229,386`) y esa página no existe.

- **10-12 23:30 México / 11-12 05:30 UTC (claude-code, subagente de la web del hilo «Rediseño de apps y panel web») — Cierre de la web v2 y de los módulos de operación (Almacén, Herramientas, Vehículos, Compras, Mesa contable, Nómina): el capataz da 10/10 automático con los 11 anchos en claro y oscuro; la revisión a ojo NO da 10 (Compras y Herramientas). En main, SIN desplegar.** Solo `apps/web`; API, Android, iOS sin tocar. Informe completo: `C:/dev/datos/capataz/nexara-web/direccion-v2/INFORME-construccion.md` (secciones «Cierre del 05-12» y «Módulos de operación»).
  - **Capataz: 10/10 automático (ronda 5b; informe `C:/dev/datos/capataz/nexara-operacion/2026-12-05_1616/INFORME.md`).** Honesto: la ronda 5 completa (`.../2026-12-05_1554/INFORME.md`) dejó 0 tachones en las 120 combinaciones fuera de 844 y a 844 el capataz dio `ReferenceError: hayModal is not defined` porque otra sesión editó `scripts/capataz/lib/medidor.js` a las 16:01 en plena corrida (no se tocó la herramienta); la 5b repite solo 844 con la herramienta reparada y sale 10. Hay que repetir una corrida única limpia si se quiere el sello de producción. Antes: v2 (Inicio, Hoy, Cotizaciones, fichas, chat) 10/10 automático en la ronda 4 (`.../nexara-v2/2026-12-05_1144/INFORME.md`), internas (Actividades, Clientes, Proyectos, Asistencia, Viáticos, Gastos) 10/10 (`.../nexara-modulos/2026-12-05_1208/INFORME.md`), Aprobaciones y «Cuando no esté» 10/10 (`.../nexara-paridad/2026-12-05_1231/INFORME.md`).
  - **Revisión a ojo (la que manda: la nota final es la menor):** un revisor fresco dio 8.0 a la web v2, 8.3 a las internas y 7.8 a Aprobaciones (sobre la ronda 3); mi revisión de operación deja Compras (tres primarios verdes a la vez, flujo que repite las pestañas, pestañas cortadas a 360) y Herramientas (vacío contra chips «Todos 2») por debajo de 10. Nadie se autoaprobó una excepción; los pendientes de diseño que decide Adam están en el informe (tres tableros que repiten cifras, formato de dinero, dos verdes primarios, crear en encabezados vacíos, Cotizaciones a 820/1180, barra superior a 3440, avisos técnicos en «Actividad en vivo», pestañas cortadas, barra inferior a 360).
  - **Hashes (todos en `origin/main`):** módulos de operación `b65d9b6ae`, `0c797eda6`, `7e481d295`, `1c68fe9ea`, `9d4d45262` (Vehículos con PageHead/Tabs/StatRow), `97e942501` (cifras que abren su detalle, ritmo de 24 px), `53bae2c6c` (primario fijo, sin salto a 844); web v2 del 05-12 `0e8aa0765`, `865df5859`, `30ef24eeb`, `4132c9e5c`, `54097cf2f`, `11887320a`, `534562b00`, `a6a99a5c6`, `49bea29fc`.
  - **Qué se cambió:** saltos de diseño reales (esqueletos con la silueta del contenido, filas de cifras que ya no se pintan y quitan, el primario de Vehículos ya no aparece y desaparece), cada cifra lleva a su lista o a su detalle (`KpiCard` y `Stat` con acción son `<button>`), Vehículos con la misma cara que el resto (adiós a la banda oscura de Costos), cuerpo de 14 px y espacios de la rejilla de 4 px, pestañas deslizables marcadas con `data-scroll-x`, el chat abre al final aunque lleguen tarjetas después.
  - **Verificación:** `tsc` web en 0 y vitest de lo tocado en verde en cada rebanada; el 10-12 en un clon limpio de `origin/main` (`35d100ccc`): `tsc` en 0, 271 pruebas de estas pantallas y las de `components/hr` en verde. Las otras sesiones cambiaron estas pantallas después (rondas 8 a 11 del capataz del ERP, fotos de personas en Nómina, Excel junto a la lista de Vehículos): no las volví a auditar con el capataz.
  - **Trampas:** `web-v2.ps1` compila lo que hay en disco de todos los agentes, así que una nota solo vale para esa compilación; el esqueleto que se quita cuenta como salto de diseño (CLS), igual que un nodo que desaparece; en Git Bash los argumentos `/erp/...` hay que pasarlos con `MSYS_NO_PATHCONV=1`; dos corridas del capataz en paralelo dan saltos por la carga de la máquina.
  - **Referencias:** `C:/dev/referencias` no aplicó (arreglos de CSS y de estados dentro del kit propio `components/base` y `components/ui`).
  - **Plataformas:** Web: hecho, sin desplegar · API: no aplica (no se tocó `apps/api`) · Android: pendiente (otro hilo) · iOS: pendiente (otro hilo).
  - **Pendiente:** corrida única limpia con `--anchos todos` sobre `origin/main` actual (levantar Postgres 55491, API :3121 y `web-v2.ps1`; el 10-12 estaban apagados), revisor fresco sobre las capturas de operación y las decisiones de diseño de Adam de arriba.

- **07-12 13:30 México / 19:30 UTC · iOS 1.5.2 (20) enviada a revisión + ronda 4 y paridad Android 7/8 (hilo nube «Llevar la app iOS a 10»).** Con el OK de Adam («si sacala ya a la tienda»): `ios-testflight.yml` subió 1.5.2 (20) y el flujo nuevo `.github/workflows/ios-revision.yml` (0521d31; corre `scripts/asc_publicar.py` con los secretos ASC del repo) la mandó a revisión: WAITING_FOR_REVIEW, sale sola al aprobarse. Siguiente build: 21. En main también: ronda 4 (Módulos en tarjetas por familia, pestañas subrayadas en cotización, botones secundarios tintados), Vehículos con mosaico y medidor de combustible, y ronda 8 de paridad (aviso «Sin conexión» suave con ícono, cara del responsable en incidencias). Agente: claude-code.
- **07-12 13:27 México / 19:27 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara»; desplegó la laptop de Adam por Remote Control) — DESPLEGADO a producción `a9b16694d`: Proyectos con las tres obras reales (etapa 3). Solo código, sin migraciones.**
  - Adam: «Sí, publícalo» (19:00 UTC). CI de `a9b16694d` con sus 7 trabajos en verde. Antes: `a6fe65675`.
  - Respaldo: `/root/respaldos-predeploy/nexara-20261207-1915-antes-proyectos-obras.dump` (163 MB, 3,565 entradas, modo 600).
  - De 19:15:42 a FIN antes de 19:27:20 UTC; API 36 s, web 9 s, sin corte. Después: `a9b16694` en version.json y health; contenedores sanos, 0 reinicios, sin errores en 10 min; 200 en portada, `/proyectos`, `/servicios`, login y `/fotos/v/obra-tlaxcala-1-960.webp`; «Tres obras» en `/proyectos`. Disco: 9.2 GB libres (88 %).
  - Volver atrás: `docker tag nexara-api:prev nexara-api:latest` (y web), `bash deploy/reiniciar-sin-corte.sh api|web`. Evidencia: `C:\dev\temporal\web-publica\despliegue-1207c\bitacora.txt`.

- **07-12 13:20 México / 19:20 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara») — etapa 3: Proyectos cuenta tres obras reales con fotos de la evidencia. Solo `components/sitio` y `app/(sitio)/proyectos/page.tsx`. En main, SIN desplegar.**
  - Adam eligió «De las evidencias de la plataforma» (17:33 UTC) y aprobó las 15 fotos con «Sí, úsalas» (18:20 UTC). Fotos en `4b0775dd4` (`public/fotos/obra-*`, sin rostros, marcas ajenas, datos ni GPS).
  - `obras.ts` (datos: lugar, qué se hizo, actividades y fotos del registro de producción al 07-12, periodo; sin clientes) y `ObrasReales.tsx` (sección `#obras` tras el hero: texto a un lado y una foto grande más cuatro chicas que se amplían). El hero ahora ofrece «Ver tres obras». Las referencias por industria y la galería anterior se quedan.
  - Verificado: `components/sitio` + `app/(sitio)` 339 pruebas en verde (nueva `ObrasReales.spec.tsx`), `tsc` en verde; compilación de Linux revisada a 1440 y en iPhone 13 sin errores; detector de choques en `/`, `/servicios`, `/proyectos`: 0 (el primer intento encontró que `.fotos button` agrandaba el botón de cerrar del diálogo; corregido a `figure > button`).
  - **Plataformas:** Web: hecho en main, sin desplegar. API, Android, iOS: no aplica (web pública).

- **07-12 12:34 México / 18:34 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara»; el despliegue corrió en la laptop de Adam por Remote Control) — DESPLEGADO a producción `a6fe65675`: «Señal» en todo el sitio público, etapa 4 (barra de Cotizar y WhatsApp en el teléfono, Servicios con sus cinco servicios), la espera de 7 s de la escena de la portada y el menú por rol del ERP y las apps. Solo código, sin migraciones.**
  - Adam, en el hilo (07-12 18:20 UTC): «continua me avisas como vas y despliegas va». Ese OK cubrió este despliegue.
  - Antes: producción en `45509295e`; CI de `f8781f10a` con sus 7 trabajos en verde (lo de después, `a6fe65675`, son capturas de iOS `[skip ci]`).
  - Respaldo previo: `/root/respaldos-predeploy/nexara-20261207-1823-antes-senal-etapa4.dump` (163 MB, 3,565 entradas, modo 600).
  - `/root/desplegar-cuando-libre.sh` de 18:23:57 a FIN antes de 18:33:53 UTC; API lista en 31 s y web en 10 s, sin corte.
  - Después: `version.json` y `/api/health/live` → `a6fe6567`; `nexara-api` healthy y `nexara-web` arriba, 0 reinicios; sin errores en 12 min de registros (solo los 404 de secciones de studio vacías que ya salían); 200 en `nexara.com.mx/`, `/servicios`, `/proyectos` y `app.nexara.com.mx/login`; «Los cinco servicios» en `/servicios` y `data-mira` en la portada. Disco: 9.8 GB libres (87 %).
  - No se corrió el capataz de diseño sobre «Señal» ni la etapa 4 antes de salir (salió por la orden escrita de Adam). `version.json` dice `construidoAt` «desconocido»: el script no le pasa la fecha (cosmético).
  - Volver atrás: `docker tag nexara-api:prev nexara-api:latest` (y web), luego `bash deploy/reiniciar-sin-corte.sh api|web`. Evidencia en la laptop: `C:\dev\temporal\web-publica\despliegue-1207b\bitacora.txt`.

- **07-12 11:50 México / 17:50 UTC (claude-code en la nube, hilo «Llevar la app Android a 10») — Android 1.5.2 (27) publicada en Google Play producción desde GitHub Actions.** Adam: «sube esa version a tienda ya y luego continuamos mejornadola». Capataz dispensado por él. Nuevo `.github/workflows/android-play.yml` (inputs `version`, `build`, `canal`, `borrador`; novedades en `apps/mobile-native/android/play/novedades-es-419.txt`; sube AAB + mapping.txt con `apps/mobile-native/android/scripts/subir-play.py`). Secretos cargados con `scripts/subir-secretos-android.ps1` (7). Corrida verde 47880965607; Play: production completed 27 (1.5.2), en revisión de Google. **Siguiente subida: versionCode 28.**
  - **Plataformas:** Android: publicado. Web, API, iOS: no aplica.

- **07-12 11:35 México / 17:35 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara») — etapa 4 del sitio, primera parte: barra de Cotizar y WhatsApp en el teléfono, y Servicios abre con sus cinco servicios. Solo `apps/web/components/sitio`, `app/(sitio)/layout.tsx` y `app/(sitio)/servicios/page.tsx`. En main, SIN desplegar.**
  - **Barra del teléfono** (`BarraContacto.tsx`, montada en el layout del sitio): hasta 760 px, al dejar atrás la primera pantalla (`[data-hero-noche]`, o la sección del h1) quedan abajo «Cotizar» y WhatsApp con `Ref: <ruta>` en el mensaje. Se va con `[data-cierre]` o el pie a la vista y mientras existe `#nexara-cookie-consent-title`; escondida lleva `inert`. No existe en `/contacto`, `/cotizaciones`, `/device`, `/qa`. Conversión: `barra_telefono_cotizar` y `barra_telefono_whatsapp`.
  - **Servicios:** `HeroPagina` acepta `lado` (texto a la izquierda, pieza a la derecha; en el teléfono, debajo). Servicios abre con `DirectorioServicios` (los cinco con su señal, una línea de qué resuelve y liga a su sección) y ya no con `render-sala-monitoreo`, que era generado.
  - **Verificado en la nube:** `components/sitio` + `app/(sitio)`: 335 pruebas en verde (nuevas: `BarraContacto.spec.tsx`, `primera-pantalla.spec.tsx`); `tsc --noEmit` de la web en verde. Compilación de Linux servida: en iPhone 13 la barra no está en la primera pantalla, aparece al bajar y se va al final en Servicios, Nosotros y Retail; en Contacto no existe; en 1440 no se muestra; sin errores de página. Detector de choques (6 rutas, 4 anchos, dos temas): 0 con y sin movimiento.
  - **Sigue:** primera pantalla propia de las demás páginas interiores (Nosotros y Contacto ya tienen la suya; faltan Proyectos, que va con la etapa 3, Soluciones y Cobertura).
  - **Plataformas:** Web: hecho en main, sin desplegar. API: no aplica. Android: no aplica (es la web pública). iOS: no aplica, igual.

- **07-12 11:20 México / 17:20 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara») — «Señal», el estilo de interacción propio del sitio público, en todas sus páginas. Solo `apps/web/components/sitio` y `app/(sitio)/layout.tsx`; sin API, sin migraciones, sin apps. En main, SIN desplegar: Adam lo ve en video antes de que salga.**
  - Adam eligió «Sí, aplícalo en todo el sitio» (07-12 07:17 UTC).
  - **Qué es:** la mira (`Mira.tsx`, cuatro esquinas de visor sobre el control enfocado con teclado o presionado; una sola, montada en el layout del sitio), el trazo (anillo de botones `.boton` y `[data-trazo]`, y borde con «puerto» de las tarjetas `[data-luz]`, que salen del ángulo por donde entró el cursor: `geometria.ts` + `Interaccion.tsx` escriben `--trazo-desde` y `--nodo-dir`), el nodo (subrayado de `.enlace` y `[data-nodo]`) y el toque en teléfono (`data-toque`). Hover solo en `(hover: hover)`, movimiento solo en `prefers-reduced-motion: no-preference`, el anillo de foco de siempre no cambia. Se quitó el brillo que cruzaba `.botonPrimario`.
  - **Marcas en las piezas:** barra (destinos del menú y Contacto `data-nodo`, Cotizar `data-trazo`), sub-barra (`data-trazo`), pie (columnas `data-nodo`, legales en su `span`), industrias, cajas de servicios de la portada (`data-luz`, sin trazo cuando son texto suelto sobre la escena 3D de escritorio) y «Cuatro pasos». `senal-marcas.spec.tsx` dice cuáles; `senal-estilo.spec.ts` guarda las reglas de CSS (contraste de `--fijado` y `--accent` ≥ 3:1 en las tres zonas).
  - **Verificado en la nube:** `components/sitio` + `app/(sitio)`: 323 pruebas en verde; `tsc --noEmit` de la web en verde. Compilación de Linux (como producción) servida: barra, botón y mira revisados con Playwright en claro, oscuro, movimiento reducido y iPhone 13, sin errores de página ni de consola. Detector de choques de cascada (`conflictos2.js`, 10 rutas, 4 anchos, dos temas) con y sin movimiento: 0 choques. La suite completa de la web no se corrió aquí: la corre el CI.
  - **Sigue:** video del sitio con «Señal» para Adam; etapa 4 (primera pantalla propia por página interior y barra fija de WhatsApp en teléfono) y etapa 3 (Proyectos con casos reales).
  - **Plataformas:** Web: hecho en main, sin desplegar. API: no aplica. Android: no aplica (es la web pública). iOS: no aplica, igual.

- **07-12 ~09:50 México / 07-12 15:50 UTC (claude-code en la nube, hilo «Llevar la app Android a 10») — Android ronda 6: anillo «en vivo» en la tarjeta «Ahora» de Inicio (paridad con iOS 038dead). Solo `apps/mobile-native/android`.**
  - Nuevo `ui/enterprise/NxAnilloEnVivo.kt`: avance contra el plan con degradado de barrido teal `#1FB89A` → verde de marca, ámbar si se pasó, porcentaje adentro, crece desde cero en 0.8 s. En `InicioTecnicoV2` va a la derecha de la cifra y reemplaza la barra de 6 dp.
  - **Plataformas:** Web y API: no aplica. Android: hecho, sin publicar. iOS: ya lo tenía (038dead).

- **07-12 00:55 México / 06:55 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara») — la portada del sitio ya no deja esperando a quien tiene red colgada o equipo lento. Solo `apps/web/components/sitio`; sin API, sin migraciones, sin apps. En main, SIN desplegar (sale con el siguiente despliegue de quien sea; no cambia lo que ve la mayoría).**
  - **Qué cambia para el visitante.** (a) Si el archivo de la escena 3D no termina de llegar en 7 s (la red se quedó colgada, sin dar error), la portada deja de esperarlo: vuelve a su disposición normal con el emblema en vectores que ya viene en la página. Antes se quedaba toda la visita con el lugar del emblema vacío. Si el archivo llega después ya no se monta (cambiar la página de forma a media lectura sería peor). (b) Al equipo que pinta a tirones (6 cuadros por segundo: dibujo por software en una pantalla de densidad 2) se le baja la resolución a los 3 s de nacer la escena, no a los 15. A 30 cuadros o más no cambia nada.
  - **Código:** `ESPERA_ESCENA = 7000` y `TOPE_ESCENA = 8000` viven en `entrada.ts` (el aviso de cookies espera 1 s más que la portada, para encontrarla ya acomodada). `tienda/Lienzo.tsx` pone el tope al montar y lo quita cuando llega la escena; `tienda/cargar.ts` (nuevo) es solo el `import("./escena")`, aparte para poder probar la espera. `vigilante()` en `tienda/guion.ts` cierra cada tramo a los 90 cuadros o a los 3 s, lo que llegue primero; un cuadro de más de 0.25 s es un tirón y no cuenta, salvo cuatro seguidos (entonces ese es el ritmo del equipo). `tienda/escena.ts` lo usa en lugar de su contador.
  - **Pruebas primero:** `tienda/guion.spec.ts` (el vigilante) y `tienda/Lienzo.espera.spec.tsx` (5 pruebas del tope).
  - **Verificado en la laptop, corrida completa** (06-12 23:55 a 07-12 00:28, `45509295e` con los 8 archivos encima): tipos de la web en verde. Pruebas de la web: 3,383 de 3,389; las 6 rojas son tiempos de espera agotados en `erp/clientes/page.spec.tsx` (2) y `erp/cotizaciones/[id]/page.spec.tsx` (4), ajenas al cambio y con la laptop cargada: esos dos archivos pasan en la nube, 16 de 16, también sobre `d4fe4bba7`. Las otras páginas públicas: 27 de 28 iguales; la distinta es `/contacto` a 1440 en claro, 84 pixeles en los rótulos del mapa de OpenStreetMap (reglas, documento y cajas iguales; el mapa baja de internet). Portada compilada: 346 de 348. De las dos rojas, «a 30 cuadros · sin errores» era un defecto del script de revisión (leía `document.documentElement` antes de que existiera; corregido) y «a 6 cuadros · hay escena» falló sin dejar detalle.
  - **Repaso corto para ese caso** (07-12 00:43 a 00:48, `d4fe4bba7` con los 8 archivos, GPU real, procesador al 26, 35 y 48 %): tres vueltas de `portada.mjs --solo=casos`, 33 de 33 en cada una. A 6 cuadros la escena nace a 2× a los 0.4–0.5 s y baja a 1.5× a los 3.0 s de nacer; a 30 cuadros sigue a 2× 8 s después; sin archivo de escena la portada deja de esperar a los 7.4 s, queda el emblema en vectores (203 × 225 px) y el aviso de cookies sale 0.9 s después.
  - **En la nube, sobre `d4fe4bba7` con los 8 archivos:** `tsc --noEmit` de la web en verde; `components/sitio` y `app/(sitio)`: 23 archivos, 253 pruebas en verde.
  - **CI de `799b463bc` (07-12 01:04 México): seis trabajos en verde y «Tipos y tests» en ROJO, por algo ajeno a este cambio.** La web pasó 3,390 de 3,392 pruebas; las dos rojas son de Vehículos, `erp/vehiculos/page.spec.tsx` (línea 98) y `erp/vehiculos/mis-vehiculos/page.spec.tsx` (línea 64), y vienen así desde `d4fe4bba7`: las dos páginas llaman ahora primero a `/api/me/navigation` (`useHiddenModuleIds`) y las pruebas afirman que la primera llamada (`fetchMock.mock.calls[0]`) es la de vehículos. Este hilo no las tocó (no es su área); avisado al coordinador a las 07:10 UTC. **Mientras sigan rojas, ningún despliegue tiene sus 7 trabajos en verde.**
  - **Sin comprobar:** por qué falló aquella vez el caso de 6 cuadros (no se repitió en tres vueltas; lo probable es la carga de la laptop durante la corrida completa, y ahora el script deja escrito qué pasó). Sin teléfonos reales ni Safari.
  - **Conviene saber:** a 6 cuadros sostenidos la escena acaba retirándose sola (medido en la nube con dibujo por software: 1.5× a los 4.4 s, 1× a los 7.4 s, plano en vectores a los 13.6 s); es lo diseñado. El tope de 7 s cuenta desde que monta el componente e incluye evaluar el módulo: un equipo con el navegador bloqueado más de 7 s se queda con el plano en vectores.
  - **Herramientas (archivos del proyecto, no están en el repo):** `web-publica/etapa-2/mejoras/`. Para repetir solo los casos: `corrida.ps1 -NombreSalida salida-ritmo -Cuales exportar,etapa,despues,limpiar -Portada casos -Veces 3`. Evidencias en la laptop: `C:\dev\temporal\web-publica\etapa-2\mejoras\salida\` y `salida-ritmo\`.
  - **Sigue (de este hilo):** el estilo de interacción propio del sitio («Señal»: prototipo filmado, espera el visto bueno de Adam antes de tocar el repo) y las etapas 3 y 4.
  - **Plataformas:** Web: hecho en main, sin desplegar. API: no aplica (no la toca). Android: no aplica (es la web pública; las apps no la muestran). iOS: no aplica, igual.
- **07-12 00:05 México / 06:05 UTC (claude-code en la nube, hilo «Llevar la app iOS a 10») — iOS rondas 2 y 3 en main. Solo `apps/mobile-native/ios`; sin API, web ni Android; sin migraciones; nada en tienda.**
  - **Ronda 2 (`8a05550`, `83971aa`):** chat como Android (burbuja propia #127562 con texto blanco, palomitas enviado/entregado/leído en celeste con `ChatRecibo.swift`, recibos en el demo, `ChatReciboRulesTests`); «Tu semana» con cifra encima y línea de cero común; revisión de daños con «Descartar» como texto y «Confirmar daño» de contorno.
  - **Ronda 3 (revisión estricta a ojo de las 108 capturas: 6.5/10, «plano y monocromo»):** `7347f24` chips activos en verde lleno, `NxSegmented` oscuro con segmento #636366, tintas de Módulos iguales a Android (croma 0.14, tonos 168/32/318, Plataforma marino), oscuro con tarjeta #18212C y elevada #222C38, `MoreNotaDeAlcance` sin recuadro azul, título de Asistencia fijo (ya no dice «Comidas»), `NxEmptyState` con emblema animado; `9d49f48` «en curso» flotante de material con `NxPuntoEnVivo` (quieto con Reducir movimiento y con `NEXARA_DEMO_RELOJ=fijo`) y velo de marca en Inicio; `038dead` `NxAnilloEnVivo` con porcentaje en la tarjeta «Ahora»; `4550929` paridad Android ronda 4 (caras en «Lo pide» y «Para», aprobaciones de Inicio en un renglón, «Volver a hoy», línea del pie de Nueva cotización).
  - Verificado en GitHub: CI de `4550929` en verde y 29/29 pruebas de capturas (109 PNG). `testRecorridoDeParidad` falló una vez por «Timed out while evaluating UI query» tras 23-desempeño (run de `038dead`) y pasó en el siguiente: inestable, no de código. Antes/después: `/mnt/project-files/ios-10/ronda-3-*.png`.
  - **Pendiente para el 10:** un solo sistema de pestañas (subrayado/segmentado/chips se mezclan), Módulos con huecos en la rejilla, botones de contorno repetidos por fila (Pagos, Herramientas), hojas con «Cancelar/Cerrar/Atrás» distintos, jerarquía de encabezados de sección.
  - **Plataformas:** Web: no aplica. API: no aplica. Android: su hilo (ronda 4 reflejada aquí). iOS: hecho en main, sin publicar.

- **06-12 23:45 México / 07-12 05:45 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara»; el despliegue corrió en la laptop de Adam por Remote Control) — DESPLEGADO a producción `45509295e`: la portada nueva del sitio público (etapa 2), las fotos de cada persona en el ERP y la ronda 11 del capataz del ERP. Solo código, sin migraciones y sin tocar la base.**
  - Adam, en el hilo (07-12 03:56 UTC): eligió «Sí, todo junto» en la tarjeta «¿Publico la portada junto con lo demás que ya está en main?». Ese OK cubrió este despliegue y nada más. Por el coordinador se pidió a todos los hilos no subir a main mientras corrían el CI y el despliegue; la punta no se movió y ya pueden subir otra vez.
  - **Qué salió** (36 commits de `769ed5b24` a `45509295e`): tres tocan lo que corre en el servidor, `2e9a70865` (portada nueva), `e7b6117e1` (fotos de cada persona en el ERP: la API manda `avatarUrl` y la web la enseña) y `1de2a4c58` (ronda 11 del capataz del ERP). Los otros 33 son de las apps Android e iOS, sus capturas y documentos.
  - **Antes de lanzar:** producción en `769ed5b2`; `origin/main` en el servidor = `45509295e`, sin commits de más; en `apps/api/prisma` solo cambia `seed-play-demo-data.ts` (el despliegue no lo corre), esquema y migraciones sin cambios; CI de `45509295e` (corrida 47754627552) con sus 7 trabajos en `success`; nadie más desplegaba.
  - **Respaldo previo:** `/root/respaldos-predeploy/nexara-20261207-0534-antes-etapa2-portada.dump` (155 MB, 3,549 entradas en `pg_restore --list`, modo 600).
  - `/root/desplegar-cuando-libre.sh` lanzado a las 05:35:55 UTC (`BUILD_TIME` 05:35:35Z): API_LISTO a las 05:40, WEB_LISTO (relevo en 4 s) y FIN a las 05:44:57 UTC.
  - **Revisado después:** `/api/health/live` y `app.nexara.com.mx/version.json` → `45509295` (construido 05:35:35Z). `nexara-api` (healthy) y `nexara-web` arriba, 0 reinicios, sin errores en sus registros de 15 minutos. `/login` y `nexara.com.mx/` 200. Disco: 9.9 GB libres (87 %; antes 11 GB). El corte que usó la sesión para no desplegar es 6 GB: conviene limpiar imágenes y respaldos viejos antes de que se acerque.
  - **El sitio en producción** (`revisar-produccion.mjs` y `portada-produccion.mjs`, antes y después, sin fallos): `/` sirve la portada nueva (marcas `data-tienda-tira`, `__nxTienda3d`, `__nxNoche`, `paso-cctv`, `paso-software` y la meta `nx-arranque`; ya no trae la marca de la anterior); `/?portada=anterior` abre la anterior con «noindex, follow»; las seis páginas interiores conservan la misma firma de contenido. En el navegador, 9 casos (escritorio, tableta y celular; de noche por omisión y claro respetado si la persona lo eligió; aviso de cookies de primera visita a los 4.6 s; `/servicios` sin cambios; portada anterior alcanzable): 0 errores de página y 0 respuestas malas, y la llegada filmada cuadro por cuadro no tiene un solo cuadro claro (146 y 159 cuadros).
  - **Volver atrás:** `docker tag nexara-api:prev nexara-api:latest && docker tag nexara-web:prev nexara-web:latest`, luego `bash deploy/reiniciar-sin-corte.sh api` y `bash deploy/reiniciar-sin-corte.sh web` (`:prev` = `769ed5b2`).
  - **Sin hacer:** el capataz no se corrió contra producción; sin teléfonos reales ni Safari (todo se revisó con Chromium desde la laptop). De las fotos del ERP y la ronda 11 este hilo solo revisó en producción versión, contenedores, `/login` y registros; su aspecto es de sus hilos.
  - **Ojo con el CI al preparar un despliegue:** `ci.yml` cancela la corrida en curso con cada push a main (`cancel-in-progress`). Para tener los 7 trabajos en verde de un commit hay que pedir que nadie suba unos 20 minutos («iOS · pruebas unitarias» tarda de 12 a 17). Un commit `[skip ci]` nunca tiene corrida propia.
  - Evidencias en la laptop: `C:\dev\temporal\web-publica\etapa-2\despliegue\salida\` (`registro.txt`, `revisar-*.txt`, `portada-*.txt`, capturas). Copia del registro y dos capturas en los archivos del proyecto: `web-publica/etapa-2/produccion/`.
  - **Sigue (de este hilo, sin commit, no lo toques):** las dos mejoras de la portada para equipos lentos (8 archivos de `apps/web/components/sitio/`, probadas en la nube; su repaso corre en la laptop) y después el estilo de interacción del sitio y las etapas 3 y 4.
  - **Plataformas:** Web: desplegada. API: desplegada (`avatarUrl` en las relaciones a personas). Android e iOS: no aplica al servidor (sus commits llegan con la siguiente versión de tienda; son de sus hilos).

- **06-12 23:05 México / 07-12 05:05 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara») — etapa 2 de la web pública: la portada nueva («del plano a la operación») ya es la portada del sitio y abre de noche. Solo `apps/web/app/(sitio)` y `apps/web/components/sitio`; sin API, sin migraciones, sin apps. En main; desplegada el 07-12 a las 05:45 UTC (entrada de arriba).**
  - **Decisiones de Adam (en el hilo):** 06-12 19:48 México, «Ponla ya como portada» (reemplaza a la portada de hoy para todos al pasar la verificación). 06-12 21:56 México, «Sí, todo junto» a la tarjeta «¿Publico la portada junto con lo demás que ya está en main?»: con la portada salen las fotos de cada persona en el ERP (`e7b6117e1`) y la ronda 11 del capataz del ERP (`1de2a4c58`); es solo código. **Desplegada el 07-12 a las 05:45 UTC (entrada de arriba).** Desde este commit, cualquier despliegue de main publica la portada nueva: quien despliegue antes corre después `revisar-produccion.mjs` y `portada-produccion.mjs` (archivos del proyecto, `web-publica/etapa-2/despliegue/`) o avisa a este hilo.
  - **Qué ve el visitante:** `/` abre `HeroTienda` (`components/sitio/tienda/`): un recorrido que arma una tienda capa por capa con los cinco servicios y un tablero de ejemplo. Con WebGL2, 540 px de alto o más y sin «reducir movimiento» ni ahorro de datos es una escena 3D (three); si no, la misma portada con el plano en vectores y los servicios en lista (`?sin3d` la fuerza). Debajo siguen marcas, equipo, cifras, cobertura, industrias, gente, pasos, preguntas y cierre; ya no van el puente con el tablero ni las baldosas de servicio, que el recorrido cubre.
  - **Interruptor (`tienda/interruptor.ts`):** la portada anterior solo abre con `/?portada=anterior`, sin indexar, y se conserva un tiempo para compararlas. Cualquier otro valor abre la nueva. Pendiente quitar su código (la rama de `page.tsx`, `HeroEnsamble`, `Tablero`, `ServiciosEscena` si nadie más los usa).
  - **Tema:** la portada abre de noche para quien no ha elegido tema, sin guardarle nada (`GUION_TIENDA` en `tienda/servicios.ts`; `Lienzo.tsx` aplica lo mismo al llegar por el menú y devuelve el claro al salir). Quien eligió claro u oscuro conserva su elección; la primera pantalla es de noche en los dos temas. Las páginas interiores siguen abriendo en claro.
  - **Primer pintado:** el navegador pinta por primera vez con el `<head>` y las hojas ya leídas y el cuerpo vacío; ahí ninguna regla del sitio aplica, porque todas esperan a `[data-sitio]`, y se veían unos 80 ms del fondo claro de la plataforma (`body` de `globals.scss`). `HeroTienda` pinta `<meta name="nx-arranque" content="noche">` (`MARCA_NOCHE`), React la sube al `<head>` y la quita al salir, y `sitio-documento.css` tiene tres reglas que la leen (pesan (0,2,3) o más: ganan cargue en el orden que cargue cada hoja). No se hizo con un script que mire la URL porque el middleware reescribe `app.nexara.com.mx/` a `/erp` conservando la ruta `/`. **Cualquier página pública con hero de noche tiene el mismo destello para quien eligió tema oscuro**: candidato para la etapa 4.
  - **Aviso de cookies:** en la primera visita espera a que el emblema quede armado. La escena lo anuncia una sola vez con el evento `nexara:entrada-lista` (`components/sitio/entrada.ts`; `Lienzo.tsx` también lo da si la escena falla o si la persona se va de la portada) y `ExtrasSitio.tsx` monta el aviso 550 ms después, con tope de 8 s por si la escena no llega. La portada anterior conserva su espera fija de 3 s. Sin escena la portada nace armada y el aviso sale de una vez.
  - **Revisión independiente del código (8 agentes: 4 revisores y 4 verificadores): nueve hallazgos, ocho corregidos con su prueba primero.** (1) Con el sitio en pausa la primera visita se quedaba sin emblema, porque el reloj de la escena no corre en pausa: ahora nace armado. (2) Una pantalla a 30 cuadros por segundo se tomaba por equipo lento y la escena quedaba borrosa (`juzgarRitmo` en `guion.ts`: primero baja la resolución y solo apaga la escena por encima de 85 ms por cuadro). (3) La escena no seguía la densidad de la pantalla si cambiaba a media visita; un cambio de densidad no dispara `resize`, así que `medir()` la lee en cada cuadro. (4) El aviso de cookies podía salir a media entrada cuando la escena tardaba en llegar. (5) El asidero `window.__nxEscena` no se soltaba al salir de la portada. (6) En desarrollo la primera visita quedaba marcada como ya vista (React repite los efectos al montar). (7) Sin 3D, el emblema en vectores heredaba la entrada por partes de `ensamble.module.css`; lo apaga una regla de más peso en `tienda.module.css`. (8) La miniatura de «Soporte TI» no podía engrosar su ruta: el grosor pasó del atributo de la pieza a la hoja. **Queda el noveno:** el código de cliente de la portada anterior sigue viajando a `/`; se resuelve al quitar esa portada.
  - **Verificado sobre el sitio compilado** (`next build` y `next start` de main con la etapa encima; la web de main no cambió entre la copia verificada y `2b0b39772`). **En la laptop** (regla de Adam para corridas largas; 13 minutos): tipos de la web en verde; 390 archivos y 3,379 pruebas de la web en verde; las otras seis páginas públicas (24 de las 28 filas de `comparar.mjs`) con sus reglas en el mismo orden más las 3 de la etapa, y documento, estilos y cajas iguales; las 342 comprobaciones de `portada.mjs` (HTML del servidor, recorrido en diez pantallas, temas, contraste, sin 3D, aviso de cookies, los casos de la revisión, ida y vuelta entre páginas, peso y la llegada filmada cuadro por cuadro en cinco perfiles: ningún cuadro claro desde el primer pintado). En un teléfono lento el titular pinta a los 1.6 s (la portada anterior, a los 3.0 s), sin brincos; la escena suma unos 150 KB de JavaScript por la red. **En la nube, sobre una compilación de Linux**, porque producción compila en Linux y la compilación de Windows no reproduce su orden de hojas: los casos de la revisión fallaban 11 de 64 antes de corregir y pasan los 64; el detector de choques (`conflictos2.js`) da 0 reglas del mismo peso que dependan del orden de las hojas en 22 rutas, con y sin «reducir movimiento»; las otras seis páginas salen idénticas en cajas y capturas.
  - **El orden de las hojas sí cambia con la etapa, y distinto en cada sistema.** En Linux se voltean siete pares de módulos del sitio en todas las páginas (paleta/interior, pie/interior, pie/paginas, pie/noche, pie/escena, vivo/escena, simulador/escena); en Windows solo cambia la portada (`mapa` pasa de ir detrás de `escena` a ir delante de `legal`). Ningún ganador cambia: no hay dos reglas del mismo peso, de módulos distintos, sobre el mismo elemento. Por eso cada regla nueva gana por peso y no por orden, y por eso el orden se revisa en una compilación de Linux (guía y guiones en los archivos del proyecto, `web-publica/etapa-2/herramientas/linux/`).
  - **Ruido de medición que conviene conocer:** al leer estilos calculados justo después de recorrer la página, Chromium a veces reporta 0 px en los márgenes `auto` de un contenedor que está bien colocado (misma caja y misma captura). Sale al azar con y sin la etapa (1 de 8 pasadas en `/servicios`, tema oscuro, 1440) y se corrige al recalcular el diseño del padre: no es una diferencia del sitio.
  - **Herramientas (archivos del proyecto, no están en el repo):** `web-publica/etapa-2/paquete/` (`corrida.ps1` para la laptop, `huella.mjs`, `comparar.mjs`, `portada.mjs`). `portada.mjs --solo=casos` prueba cada arreglo de la revisión en el navegador; `--arnes --sin-marca --solo=destello` enseña el destello en rojo. Ojo: `huella.mjs` anota los pesos en 0 (el reloj fijo de Playwright vacía `performance.getEntriesByType`); el peso de la portada lo mide `portada.mjs`.
  - **Pendiente, en este orden:** publicar y revisar la portada ya publicada (hecho, entrada de arriba). Dos mejoras para equipos lentos, que no cambian lo que ve la mayoría: (a) si el archivo de la escena nunca termina de llegar (red colgada, no un error) la portada se queda con el hueco del emblema, porque `data-tienda="3d"` sigue puesto: falta un respaldo por tiempo; (b) con dibujo por software y pantalla de densidad 2 (escritorio remoto, aceleración apagada) la escena corre a unos 6 cuadros por segundo y el vigilante tarda unos 15 s en bajar la resolución, porque juzga cada 90 cuadros: debe juzgar por tiempo. Después: pasada del capataz sobre el sitio compilado (matriz); quitar el código de la portada anterior; darle a la interacción del sitio su estilo propio (Adam, 07-12 00:58 UTC: «en diseño está muy triste», quiere ver avance visual seguido); etapa 3 (Proyectos con tres casos reales y regla de imagen) y etapa 4 (primera pantalla propia por página interior y barra de WhatsApp en celular).
  - **Plataformas:** Web: hecho y desplegado (entrada de arriba). API: no aplica (no la toca). Android: no aplica (es la web pública; las apps no la muestran). iOS: no aplica, igual.

- **06-12 ~22:45 México / 07-12 04:45 UTC (claude-code en la nube, hilo «Llevar la app Android a 10») — Android ronda 5: revisión a ojo del oscuro, hojas y módulos secundarios. Solo `apps/mobile-native/android`.**
  - **`NxFilterChip` llena su lugar:** con `weight(1f)` o `fillMaxWidth()` la pastilla quedaba como un círculo chico al centro (gasolina E ¼ ½ ¾ F de la captura guiada y del checklist, montos de viáticos y pagos). La caja propaga su ancho mínimo y la pastilla usa `requiredHeight(36)`; en carruseles nada cambia. Lo trajo la ronda 1 (chip de alto fijo).
  - «Agregar partida»: «9 veces» con espacio duro, ya no deja «veces» solo en otro renglón.
  - El oscuro de Módulos, Cotizaciones, ficha, Nueva cotización, Vehículos, hojas de aprobación, Asignar con IA, revisión de daños, chat vacío y Asistencia se revisó sin defectos nuevos.
  - **Plataformas:** Web y API: no aplica. Android: hecho, sin publicar. iOS: revisar si sus segmentos de ancho completo tienen el mismo síntoma.

- **06-12 ~22:30 México / 07-12 04:30 UTC (claude-code en la nube, hilo «Llevar la app Android a 10»; compila el brazo en la laptop) — Android ronda 4, revisión a ojo estricta. Solo `apps/mobile-native/android`; sin API, web ni iOS; sin migraciones; nada en tienda.**
  - Adam (03:57 UTC): «aun le falta a todo mucho continua».
  - **Caras:** «Lo pide» en la hoja de aprobación lleva la foto de quien lo pide (`WfPersonaDto.avatarUrl`, `Pendiente.solicitaFoto`; el API ya la manda en `startedBy`); «Para» en Asignar con IA lleva la cara del responsable (`PersonaAsignableDto.avatarUrl`; `users/assignable` ya la manda).
  - **Filas parejas:** aprobaciones de Inicio con título de un renglón (`NxFila(maxLineasPrincipal = 1)`; «Orden de compra 1187» partía la fila); vista previa del chat en un renglón.
  - **Actividades:** la tarjeta se lee de arriba abajo: qué es, estado y orden, cuándo y dónde, y AL FINAL el botón (antes el botón partía la tarjeta en dos).
  - **Asistencia:** el día del navegador abre el calendario (`NxPeriodNavigator(onEtiqueta)`, triangulito de menú) y desaparece el «Elegir fecha» suelto; «Volver a hoy» solo si no es hoy; «Dejar motivo» en un renglón; aviso de GPS «Compartiendo tu ubicación» con «Detener».
  - **Nueva cotización:** línea fina sobre el pie de guardar; la captura ya trae el total calculado (antes «Calculando el total…»).
  - **Plataformas:** Web: no aplica. API: no aplica (ya manda las dos fotos). Android: hecho, sin publicar. iOS: pendiente en su hilo (foto en «Lo pide» y «Para», tarjeta de Actividades con el botón al final, filas de un renglón).

- **06-12 20:05 México / 07-12 02:05 UTC (claude-code en la nube, hilo «Llevar la app iOS a 10»; sin Mac: compila y captura GitHub Actions) — iOS: «Nueva cotización» terminada, tema oscuro con capturas y arreglos de la revisión a ojo. Solo `apps/mobile-native/ios` y `.github/workflows/ios-screenshots.yml`; sin API, sin web, sin Android, sin migraciones; nada en tienda.**
  - **`8cfe9aa`, `eb67f7d`:** «Nueva cotización» en iPhone (los 4 archivos que entregó el capataz + botón «Nueva» en Cotizaciones, hoja, toast y salto al borrador creado; respuestas del demo en `DemoFixtures+Finanzas.swift` para valores, partidas frecuentes, revisores, vista previa, alta y pedir revisión; `NuevaCotizacionRulesTests` con 16 pruebas; capturas 88-91). Arreglos de compilación: `NxColors` no tiene `text`; `NxPrimaryButton`/`NxSecondaryButton` toman el título sin etiqueta.
  - **`21202bb`:** el filtro de `ios-screenshots.yml` era `^\d{2}-` y tiraba en silencio las capturas oscuras (100+); ahora `^\d{2,3}-`. Cápsula de demo solo en Inicio; mini-reproductor solo en Inicio y Actividades; buscador, chips y segmentado con estilo iOS (relleno sin borde, riel gris); hojas «Tu salida» y «Adjuntar o ligar» a la medida (`NxSheet.ajustada`); «Tomar fotos · N de M» en un renglón; «Comida»/«Cerrar mi jornada» en cápsula de 44 pt; barra del chat a 12 pt del borde; esqueletos de 88; título grande a la misma altura en todas las pestañas.
  - **`2225d72`:** paridad con Android de la ronda 1: foto de cada persona en el chat (burbujas ajenas con `authorAvatarUrl`, directos con `peerAvatarUrl`) y cara junto a la campana en Inicio (abre Mi perfil); las tres flechas de Actividades son un solo menú «Ordenar».
  - **Siguiente commit:** símbolo de «Elegir cliente» que no existía en SF Symbols → `magnifyingglass`.
  - Verificado con las capturas que sube el bot a `docs/ios-paridad/iphone-69/` (run de `21202bb` en verde). Antes/después: `0d41068` contra lo actual.
  - **Pendiente para el 10:** palomitas sin disco y leído celeste; color de la burbuja propia; «Tu semana» con línea de cero; revisión de daños («Descartar» como texto); datos del demo iguales a Android; la cápsula de demo todavía roza la última fila de Inicio; capturas de App Store (`workflow_dispatch`, publicar pide OK de Adam).
  - **Plataformas:** Web: no aplica. API: no aplica (ya manda `avatarUrl`). Android: su hilo. iOS: hecho en main, sin publicar.

- **06-12 19:40 México / 07-12 01:40 UTC (claude-code en la nube, hilo «Mostrar fotos de cada persona en el ERP») — la foto de cada persona sale donde aparece en el ERP web. Sin migraciones, sin desplegar, sin tocar `.css/.scss/.module.*` ni el armazón del capataz.**
  - Adam (00:58 UTC, por el coordinador): «no aparecen las fotos de los individuos en su sidebar o algo así… siento que la web todavía no pasa al 10».
  - **API (para el hilo de Android y el de iOS):** `avatarUrl` se agregó a todo `select` de una relación a `User` que ya traía `nombre` (responsable, creador, user/usuario, solicitante, aprobador, revisor, autor, asignadoPor, createdBy, receivedBy, deliveredBy, etc.) en 73 servicios: actividades (lista, ficha, equipo, evidencias, sesiones, herramientas, incumplimientos), `me/my-activities` (incluye `asignadaPor` y `asignadoPor` armados a mano), `me/team-board`, viáticos y gestión de viáticos, multas, incidencias de personal, medidas, cargos por pérdida, bajas, expediente, horas extra, asistencia y comidas, nómina (control y pago), auditoría, vehículos y daños (`solicitante`, `encargado`, `responsable`), GPS, supervisión (`autor`, `supervisor`), cotizaciones (`elaboro` y `asignadoA` del DTO, participantes), proyectos, compras, almacén, herramientas (`tool-requests`), contabilidad y mesa contable, workflow y aprobaciones, chat/ligas, documentos, calendario, mantenimiento, ventas y CRM. Solo se agrega un campo; ninguna respuesta pierde nada. Se dejaron fuera a propósito: SCIM, portales de cliente y sucursal, crons, avisos, Integra y lo que va a la IA.
  - **Web:** nuevo `components/ui/PersonaEnLinea.tsx` (foto chica + nombre dentro de una línea de texto; sin foto, iniciales). Foto en: viáticos (lista y revisión), multas (con enlace al expediente), incidencias, pagos a empleados, bitácora de auditoría, revisión de vehículos (responsable y «Responde»), supervisión (planes y cierres), cotizaciones (`Persona` acepta `avatarUrl`; lista y detalle), proyectos (responsable), tablero de actividades de operación (responsable) y «De Mariana…» en Mis actividades.
  - **Demo (empresa 2, `seed:play-demo`):** las 5 personas ficticias tienen retrato ilustrado generado en el propio seed (`pngRetrato`, PNG 256×256 sin dependencias, dibujo plano: no es foto de nadie). Correr el seed los escribe en `uploads/demo-play/retrato-*.png`.
  - Verificado en la nube (la laptop no estaba conectada): `npm run typecheck` limpio, API jest 712 suites / 10,132 pruebas en verde, web vitest 379 archivos / 3,222 pruebas en verde, y capturas con la plataforma local (viáticos, actividades, auditoría).
  - **Plataformas:** Web: hecho. API: hecho. Android: pendiente (el hilo de Android ya anotó «solo iniciales, sin fotos de personas»; los endpoints de arriba ya mandan `avatarUrl`). iOS: pendiente, igual.

- **06-12 ~19:50 México / 07-12 01:50 UTC (claude-code en la nube, hilo «Llevar la app Android a 10»; compila y sube un brazo por Remote Control en la laptop, copia aparte `C:\dev\temporal\android-10\NEXARA-app`) — Android rondas 1 a 3 en main. Solo `apps/mobile-native/android` y `docs/android-paridad`; API, web e iOS sin tocar; sin migraciones; nada en tienda.**
  - **Ronda 1 `b4c2797d1`:** foto de cada persona donde aparece (avatar único `NxAvatar`: `PersonAvatar` delega en él; chat lista de directos con `peer.avatarUrl`, burbujas ajenas con `author.avatarUrl` nuevo en `ChatAuthorDto`, Asistencia del equipo con `avatarUrl` del rango; `toAbsoluteAssetUrl` respeta `data:`/`blob:`); cara a la derecha junto a la campana también en Inicio; reordenar Actividades = un botón gris con menú (Subir / Hacerla primera / Bajar, acciones de TalkBack); «Tu semana» con cifra encima y línea de cero; palomitas sin disco, leído celeste `#BAE6FD`, burbuja propia `#127562` (5.6:1); chips de filtro y buscador rellenos sin marco (`nxRelleno()` = `#E6EAF0` en claro), chip de alto fijo 36; «Nueva» de 36 en área de 48; «− +» en pastilla; revisión de daños con «Descartar» como texto; velo de hojas sobre la barra de estado en `HojaDeCaptura`; paso 4 de captura guiada sin aviso falso. Caras FICTICIAS generadas (ComfyUI local) en `app/src/test/resources/caras/` vía `DatosDeCaptura.foto()`; Brenda y Joel sin foto a propósito. 1,854 pruebas en verde.
  - **Ronda 2 `711814f22`:** «En jornada» con barra de avance (tarjetas parejas); `NuevaCotizacionRules.razonSocialVisible` (no repite el nombre del cliente; prueba nueva). 1,855 pruebas.
  - **Ronda 3:** respuesta al toque (`nxPresion`) en `NxPrimaryButton`, `NxSecondaryButton`, `NxFilterChip`, las cifras del Inicio de dirección y «Nueva» de Cotizaciones.
  - Antes/después: `docs/android-paridad/ronda-1/` (14 láminas) y `docs/android-paridad/capturas/` (98 capturas a 540 px).
  - **Pendiente para el 10:** capturas oscuras de todo; Inicio de dirección con filas desiguales; datos del demo iguales a iOS (folios, quién pide la OC-1187, colores de Módulos); pie del margen en Nueva cotización. Se avisó al hilo de iOS de cada cambio para paridad.
  - **Plataformas:** Web: no aplica (otro hilo). API: no aplica (ya mandaba las fotos). Android: hecho, en main, sin publicar. iOS: pendiente en su hilo (se le pasó la lista).

- **06-12 18:58 México / 07-12 00:58 UTC (claude-code, hilo del capataz del ERP en la laptop) — RELEVO DE LAS APPS a los hilos «Llevar la app iOS a 10» y «Llevar la app Android a 10». Este hilo ya no toca archivos de `apps/mobile-native/`; sigue solo con el ERP web.**
  - Adam (00:56 UTC, por el coordinador): «me gustaría que le metieras punch a todo… incluyendo lo de las apps en varios hilos… que todo quede casi a la par hecho».
  - **Subido hoy de las apps (todo en `origin/main`):** Android `0ddd58021`, `379f087b7`, `dafdb9870`; iOS `5ac6929b1`, `f4eb45c84`, `6dee3cddb`, `1fc403dfb`, `2285ccb1d` (capturas de CI verificadas en `0d41068ba`: 18-clientes y 82-chat).
  - **A MEDIO HACER, SIN COMMIT, SE ENTREGA AL HILO DE iOS (son suyos desde ahora; nadie más los toque):** «Nueva cotización» en iPhone, espejo de `NuevaCotizacionScreen.kt`/`ViewModel`/`Rules` de Android. Nunca compilado (no hay Mac): lo valida el CI.
    - `ios/NexaraApp/Data/NuevaCotizacionRepository.swift` (nuevo): DTOs y extensión de `CotizacionesRepository` con `valores-por-omision`, `ventas/clientes?sector=COMERCIAL`, `partidas-frecuentes`, `vista-previa`, `revisores`, `POST cotizaciones` y `pedir-revision`.
    - `ios/NexaraApp/UI/Core/Cotizaciones/NuevaCotizacionRules.swift` (nuevo): reglas 1:1 con Android (valores de respaldo, filtro de clientes, alta de cliente, partidas, faltante, cuerpos, `filasDeTotales` antes/después del IVA) y extensión de `CotizacionMargenModo` (`nueva`, `conocido`, `explicacion`).
    - `ios/NexaraApp/UI/Core/Cotizaciones/NuevaCotizacionView.swift` (nuevo): `NuevaCotizacionModelo` (debounce 350 ms de la vista previa, 300 ms de la búsqueda, reintento de revisión sin duplicar) y la hoja completa con dock de total y botón, hojas de cliente (con «Nuevo cliente»), partida (buscar y a mano) y revisor.
    - `ios/NexaraApp/Data/ApiClient.swift` (modificado): `cotizaciones`, `cotizaciones/vista-previa` y `…/pedir-revision` como solo en línea.
    - **Falta:** botón «Nueva» en la barra de `CotizacionesView` que presente la hoja (`.sheet`, al crear: cerrar, recargar y `destino = CotizacionDestino(id:)`); quitar «Crear una cotización se hace en la computadora» del comentario y de `CotizacionesRules.swift:580,596`, `CotizacionEtapasRules` y `CotizacionAccionesRules`; respuestas del demo en `DemoFixtures+Finanzas.swift` (`finRutaCotizaciones`: GET `valores-por-omision`, `partidas-frecuentes`, `revisores`; POST `cotizaciones`, `vista-previa`, `pedir-revision`; `ventas/clientes` ya existe); `NuevaCotizacionRulesTests` en `NexaraAppTests`; capturas 88-91 en `ParityScreenshotsUITests` (ids `nueva-cotizacion-cliente`, `-agregar-partida`, `-guardar`). Revisar que compile: firmas usadas de `NxFila`, `NxAgrupada(titulo:subtitulo:pie:)`, `NxChoiceList`, `CampoDelineado`, `CampoImporte`, `NxAvatar(nombre:size:estilo:)`, `CoreSalesClient.name` (no opcional).
  - **Revisión a ojo de hoy (subagente, 29 capturas iOS y 33 Android): iOS 7.0/10, Android 7.5/10.** Lo que bloquea el 10, en orden:
    - iOS: (1) la cápsula «Demostración · datos ficticios» flota y tapa filas (01-inicio tapa «Registrar viático»; 04, 09, 19, 27); con el mini-reproductor y la barra ocupa ~12 % de alto; el mini-reproductor se duplica en 04 con la misma actividad en pantalla. (2) No hay capturas oscuras de iOS (100+): el oscuro no está verificado. (3) Cotizaciones y Gastos solo lectura con banner «en la computadora» (lo de arriba). Luego: buscadores y chips con borde gris de 1.5 (18, 13, 28, 43) → relleno sin borde; segmentados a la medida (78, 29) → `Picker(.segmented)`; 06 el botón «Tomar fotos / 0 de 2» en dos renglones; hojas 53 y 83 a toda altura con 55 % vacío y «Evidencia» huérfana en rejilla de 4; título grande a distinta altura por pestaña (04/09 vs 13/14); en 01 «Comida» y «Cerrar mi jornada» texto sin contenedor <44 pt; 82 micrófono y «+» a 8 pt del borde; 71 esqueletos del doble de alto; 19 «Montos en MXN» pegado al filo de la barra; 78 último nodo pegado al borde.
    - Android: (1) el velo de las hojas no cubre la barra de estado (16-hoja-aprobacion, 2-asignar-ia). (2) Solo iniciales, sin fotos de personas (chat, perfil, actividades) y el avatar de perfil cambia de lado entre Inicio y las demás pestañas. Luego: botonera ↑⤒↓ en cada tarjeta de Actividades pesa como la acción principal; «Tu semana» del perfil sin base cero ni valores; 6-inicio-director con filas desiguales y tarjeta «En jornada» con un tercio vacío; chat con el doble check dentro de un disco blanco en un mensaje y sin él en otro, hora blanca sobre #168870 a 4.4:1; pastilla «Nueva» de 50 dp y buscador con borde en Cotizaciones, chips de 37-42 dp; en Nueva cotización «−/+» sin contenedor, cliente repetido y pie del margen sin divisor; 10-captura-paso4 enseña el error antes de intentar y sin salida; 8-revision-danos «Descartar» y «Confirmar daño» con el mismo peso.
    - Paridad: datos del demo distintos entre plataformas (folios, quién pide la OC-1187); inicio de dirección con KPIs distintos; colores e íconos de Módulos distintos (Viáticos morado vs magenta).
  - **Plataformas:** Web: sigue en este hilo (ronda 12 del capataz corriendo; arreglos sin commit en `apps/web/components/{dashboard/DashKit,base/campos,pizarra/comun,erp/erp-chrome}`, `app-shell/AppShell.module.scss` y `erp/reuniones/reuniones.module.css`, son de este hilo). API: sin cambios. Android: entregado al hilo de Android. iOS: entregado al hilo de iOS con los 4 archivos de arriba.

- **06-12 14:18 México / 20:18 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara»; el despliegue corrió en la laptop de Adam por Remote Control) — DESPLEGADO a producción `769ed5b24`: etapa 1 del sitio público y rondas 8 a 10 del capataz del ERP. Solo código, sin migraciones y sin tocar la base.**
  - Adam, en el hilo (19:56 UTC): eligió «Sí, que salga ya» en la tarjeta de la etapa 1 (desplegarla junto con lo demás de main y revisar el sitio en producción). Con eso quedan atendidos los dos avisos de abajo: el «OJO, QUIEN DESPLIEGUE» de la etapa 1 y el «Ojo» del despliegue de `a9bc62f0`. El hilo del capataz y el de Chrome confirmaron por el coordinador que lo suyo en main estaba completo y que no subían nada mientras tanto.
  - Antes de lanzar: de `a9bc62f0` a `769ed5b24` no hay archivos en `apps/api/prisma`; en la API solo cambian dos destinos de enlace en `common/escalacion/fuentes-escalacion.ts`. CI de `769ed5b24` con sus 7 trabajos en `success`. Nadie más desplegaba.
  - Respaldo previo: `/root/respaldos-predeploy/nexara-20261206-2009-antes-etapa1-sitio.dump` (162 MB, 3,549 entradas en `pg_restore --list`).
  - `/root/desplegar-cuando-libre.sh` lanzado a las 20:09:27 UTC: la API quedó relevada a las 20:13:25, WEB_LISTO (relevo en 9 s) y FIN a las 20:18:40 UTC.
  - **Revisado después:** `/api/health/live` y `app.nexara.com.mx/version.json` → `769ed5b2` (construido 20:09:27Z). `nexara-api` (healthy) y `nexara-web` arriba, 0 reinicios, sin errores en sus registros de 15 minutos. `app.nexara.com.mx/` y `/login` 200; `/contacto` y `/blog` 200. Disco: 11 GB libres (86 %), igual que antes.
  - **El sitio en producción** (HTML de `/`, `/servicios`, `/nosotros` y `/proyectos` guardado antes y después con `revisar-produccion.mjs`, y contado otra vez en la nube sobre esos archivos): están «Ejemplo del centro de monitoreo», «Del rack a la antena.», «CAM 12 · Acceso» y las cinco fotos reales; ya no aparece «En vivo» ni ninguna de las seis escenas `campo-*-nexara` en las cuatro páginas. 24 recortes de producción (1440, 820 y 390 px, claro y oscuro; 18 páginas sin errores de página): el tablero dice «Ejemplo» y las cuatro cámaras marcan la misma hora; «Trabajo en sitio» y «Cuatro pasos» llevan fotos reales.
  - **Ojo, no viene de este despliegue (ya pasaba antes de lanzarlo):** desde la laptop, Node no puede leer `https://api.nexara.com.mx/api/health/live` (`UNABLE_TO_GET_ISSUER_CERT`); curl sí (200) y openssl verifica la cadena (hoja → YR1 → Root YR → ISRG Root X1). `app.` y el sitio (intermedia YR2) sí se leen con Node. Por esa sola diferencia `revisar-produccion.mjs despues` salió con 1. Sin diagnosticar: conviene ver si algún cliente hecho con Node o un Android viejo falla igual contra la API.
  - **Volver atrás:** `docker tag nexara-api:prev nexara-api:latest && docker tag nexara-web:prev nexara-web:latest`, luego `bash deploy/reiniciar-sin-corte.sh api` y `bash deploy/reiniciar-sin-corte.sh web` (`:prev` = `a9bc62f0`).
  - **Sin hacer:** el capataz no se corrió contra producción (la etapa 1 midió 3/10 antes y después en local; los hallazgos del sitio se atienden en las etapas 2 a 4). Sin teléfonos reales ni Safari.
  - Evidencias en la laptop: `C:\dev\temporal\web-publica\etapa-1\despliegue\salida\` (`registro.txt`, el HTML de antes y de después y los recortes).
  - **Sigue (de este hilo, sin commit, no lo toques):** etapa 2, la portada nueva en `apps/web/components/sitio/tienda/`, apagada detrás de `/?portada=nueva` hasta que Adam la apruebe.
  - **Plataformas:** Web: desplegado. API: desplegada (los dos destinos de enlace de las rondas del ERP). Android: no aplica al servidor (`769ed5b24` cambia la app y llega con su siguiente versión de tienda; no es de este hilo). iOS: no aplica (sin cambios).

- **06-12 ~13:55 México / 19:55 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara») — Etapa 1 del rediseño del sitio público: fuera las personas generadas donde se habla de trabajo real y el «En vivo» del tablero. En main; desplegada el 06-12 a las 20:18 UTC (entrada de arriba).**
  - **OJO, QUIEN DESPLIEGUE (atendido: Adam la aprobó el 06-12 a las 19:56 UTC y ya está en producción):** desde este commit main trae la etapa 1 del sitio. Adam eligió el 06-12 (17:41 UTC) «Sí, por etapas»: cada etapa va a main sin desplegar y él la ve antes de que llegue a producción. El antes y después se le enseñó en su hilo: https://claude.ai/artifact/FpmJRPzT4m3JneaURieF7W. **Antes de desplegar main, confirma con el coordinador que Adam ya dio su visto bueno a la etapa 1; si todavía no, dile a Adam en tu pedido de despliegue que también saldría la etapa 1 del sitio (con ese enlace) y que lo decida él.**
  - **Qué entra** (6 archivos modificados y 2 pruebas nuevas, todo en `apps/web`; sin migraciones, sin API):
    - `Tablero.tsx` y `sitio.module.css`: la barra del tablero de la portada lleva la etiqueta «Ejemplo» (antes «En vivo» con un punto que parpadeaba); ya no dibuja el recuadro de una «Persona» detectada; las cuatro cámaras marcan la misma hora (`Reloj.tsx` sin `desfase`); la CAM 02 se llama «Torre», que es lo que enseña su foto.
    - `Escenas.tsx`: «Trabajo en sitio» (portada y /nosotros) y «Cuatro pasos» (portada y /proyectos) ya no usan escenas generadas; entran fotos reales del equipo (montaje de rack, radioenlace, levantamiento en patio, punto de acceso en altura y cableado en taller). El titular pasa a «Del rack a la antena».
    - `servicios/page.tsx`: la etiqueta «CAM 12 · En vivo» pasa a «CAM 12 · Acceso».
    - `fotos.ts`: las seis escenas `campo-*-nexara` siguen en el catálogo, sin uso; se borran con sus archivos en la etapa 3.
    - Pruebas nuevas: `Tablero.spec.tsx` e `imagen-real.spec.tsx` (ninguna imagen generada en las secciones que hablan de trabajo real).
  - **Verificado en la laptop de Adam** (copia aparte de `origin/main` `f012098ec` más estos 8 archivos, con `C:\dev\temporal\web-publica\etapa-1\corrida.ps1`; lo que dejó está en `...\etapa-1\salida`): `npm run typecheck:web` con salida 0; `npm run test:web` con 379 archivos y 3,222 pruebas en verde; `next build` de producción de la versión de antes y de la de después; 24 recortes por lado (1440, 820 y 390 px, claro y oscuro) sin avisos y revisados uno por uno. En la nube, sobre este mismo árbol: `npx vitest run components/sitio` (17 archivos, 129 pruebas) y `tsc --noEmit` de la web, en verde.
  - **Capataz de diseño (ronda rápida: 390 y 1536 px, claro y oscuro, 7 rutas): 3/10 antes y 3/10 después**, con la misma cuenta (0 bloqueos, 7 graves, 79 menores, 38 por revisar). La etapa no agrega ni quita hallazgos. Los 7 graves ya estaban: el crédito «OpenFreeMap» tapa una esquina del mapa de /contacto, controles de 34 px (canon 36–52), 3 botones primarios en la primera pantalla, 4 tonos de botón relleno, cuerpo de 18 px contra 16 px entre páginas y dos «Copiar» de 40×44 px en teléfono. Se atienden en las etapas 2 a 4. **No es un 10:** no cumple la regla del capataz para producción y la decisión de desplegarla es de Adam.
  - **Sin probar:** la matriz completa del capataz (11 anchos), teléfonos reales y Safari. No se desplegó.
  - **En curso y sin commit (es de este hilo, no lo toques):** etapa 2, la portada nueva en `apps/web/components/sitio/tienda/` (escena 3D «del plano a la operación»). Entrará apagada, detrás de `/?portada=nueva`, hasta que Adam la apruebe.
  - **Siguiente acción literal:** esperar el visto bueno de Adam a la etapa 1. Con su OK escrito, desplegar con `/root/desplegar-cuando-libre.sh` (sin migraciones) y mirar en producción el tablero y «Trabajo en sitio» de la portada, /nosotros, /proyectos y /servicios.
  - **Plataformas:** Web: hecho (sin desplegar). API: no aplica (solo cambia el sitio público; ningún endpoint). Android: no aplica (la app no muestra el sitio público). iOS: no aplica (igual).

- **06-12 12:56 México / 18:56 UTC (claude-code en la laptop, hilo del capataz) — DESPLEGADO a producción `a9bc62f0`.**
  - Adam, por escrito en el hilo: «autorizo» (el despliegue de cotizaciones + ReglaAprobacion + prenómina/festivos).
  - Respaldo previo: `/root/respaldos-predeploy/nexara-20261206-1848-antes-cotizaciones-reglas.dump` (163 MB, 3,555 entradas en `pg_restore -l`).
  - `/root/deploy-migrar-sin-corte.sh`: aplicó `20261205200500_cotizacion_margen_antes_iva` y `20261206175432_reglas_aprobacion`; MIGRADO, API_LISTO, WEB_LISTO. `/api/health/live` → `a9bc62f0`; `/login` 200; sin errores en los registros de API y web.
  - **Ojo:** el siguiente despliegue no debe llevar la etapa 1 del sitio público hasta que Adam la vea (aviso del hilo «Rediseñar la web pública»).
  - iOS y Android: sin cambios de tienda; la app Android publicada sigue funcionando porque sin `marginMode` la API usa DESPUES_IVA (`ecc54bb46`).


- **06-12 ~12:30 México / 18:30 UTC (claude-code en la nube, hilo «Continuar el proyecto Nexara desde Chrome») — Dos arreglos rápidos de PAR (sin decisiones pendientes). En main; sin desplegar, sin migraciones. MI TANDA QUEDA LISTA PARA PRODUCCIÓN: `ReglaAprobacion` (`8b7ac76`) + estos dos; se puede desplegar junto con cotizaciones en un solo despliegue (con el sí de Adam).**
  - **PAR-04, prenómina cruda con el horario de la persona** (`employee-payments.service.ts`, `calculoCrudoDePeriodo` de `previewPeriod`): ya no supone L–V 8 h para todos. Usa `horarioDePersona(plantilla, horario propio, jornada de la empresa)` y el mismo `divisorDeHorario` que la sugerencia buena y el control semanal, también para el valor del minuto (`minutosSemanaOrdinaria`). Quien tiene la plantilla de oficina queda igual al centavo; quien trabaja de lunes a sábado (48 h) deja de cobrar el minuto como si fueran 40 h; quien no tiene horario fijo se mide con la jornada legal de 48 h, igual que en la sugerencia. Si leer el horario falla, se queda la jornada de oficina. Prueba `prenomina-horario-persona.spec.ts`.
  - **Arreglo 5, «mañana» salta festivos** (`supervision-helpers.ts` `mananaIso(desde, sinLaborar)` y `SupervisionService.mananaHabil`): el plan de mañana (valor por omisión al mandarlo y al listarlo, y el recordatorio de las 17:00) apunta al siguiente día hábil de la empresa, sin fines de semana ni festivos `NO_SE_LABORA` (de ley o de la empresa). Se quitó el `if` repetido del cron. Pruebas en `supervision-helpers.spec.ts` (24-dic → 28-dic).
  - **No es mío:** `src/common/time/vence-al-terminar-su-dia.spec.ts` pasa aquí (11/11) en main con mis cambios; si falla en otro lado, parece depender de la hora del día.
  - **PersonaParametros NO va en esta tanda:** casi todos sus campos (perfil, quién participa en actividades, sectores de Luis, capacidades) esperan decisiones de Adam anotadas en PAR.md («Dependencias»). Guardar valores que ningún consumidor lee haría creer que algo cambió. Queda como tanda aparte.
  - **Verificado:** `npm run typecheck` 0 errores; API `jest` 712 suites, 10,132 pasan, 0 fallas.
  - **Plataformas:** API hecho · Web no aplica (sin pantalla nueva) · Android no aplica (no calcula prenómina ni el plan de mañana) · iOS no aplica (igual).
  - **Atribución:** a partir de aquí sin «Co-Authored-By» en los commits (regla de Adam que me pasaron; `8b7ac76` sí lo trae).

- **06-12 ~12:30 México / 18:30 UTC (claude-code en la laptop, hilo del capataz) — Cotizaciones homologadas y arreglos web del capataz. En main; SIN desplegar.**
  - **Pedido de Adam (06-12):** «homologalo a standares y ya continua a full fondo con todo», en respuesta a dos preguntas: desplegar el margen antes/después del IVA y si el PDF del cliente imprime siempre el total guardado.
  - `7186f8bc3`: el PDF del cliente (`cotizacion-formato-nexara.ts`) saca el total de la misma `calculateTotals` con que se guarda (margen, modo y factura), en los dos modos. Se acabó el centavo de menos en DESPUES_IVA (2 × 10.01, IVA 16 %, margen 20 %: 27.87). IEPS y retención se imprimen en su renglón; el enlace de firma (`cotizacion-publica.ts`) ahora manda `iepsTotal` y `retentionTotal`, que la página ya pintaba. El centavo de redondeo cae en el IVA, o en el subtotal si no hay IVA. Pruebas: el caso del revisor, 400 al azar en los dos modos con y sin factura, e IEPS/retención en el PDF y en la firma. Esto cierra los hallazgos 1 y 3 del revisor frío.
  - `ecc54bb46`: si falta `marginMode` (app Android ya publicada), crear y la vista previa usan DESPUES_IVA, como antes. La web y la app nueva siempre lo mandan (`valores-por-omision` sugiere ANTES_IVA). Con esto el despliegue de la API **ya no espera a la tienda** y queda cerrado el hallazgo 2. Cambia la D-02 solo para el caso sin campo.
  - `b25831117`: arreglos web de la ronda del capataz: borde de campos 3:1, título de vacío como `<p>`, `role=status`, tamaños por token en Usuarios, h1 de Costos a 30 px y sin `<main>` doble en Viáticos y Supervisión.
  - **No desplegado:** main trae `8b7ac7674` (ReglaAprobacion), que su sesión marca EN CURSO. Despliego con `deploy-api-migrar-web.sh` y respaldo cuando esa sesión cierre; se le avisó al coordinador.
  - **Notado, no tocado:** `src/common/time/vence-al-terminar-su-dia.spec.ts` falla en main (activity-feed.service.ts:188 y crm-activities.service.ts:165/175). `8b7ac7674` trae Co-Authored-By, que la regla 9 prohíbe.

- **06-12 ~12:10 México / 18:10 UTC (claude-code en la nube, hilo «Continuar el proyecto Nexara desde Chrome», retoma de «Avanzar vehículos y contabilidad de Core») — Quién firma cada flujo, en tabla (`ReglaAprobacion`, PAR-02). En main; SIN desplegar y la migración SIN aplicar en producción.**
  - **Pedido de Adam (06-12):** «revisa en donde se quedó y continúa desde ahí donde se cortaron los hilos». El SIGUIENTE de vehículos y contabilidad era esta migración.
  - **Qué hace.** Migración aditiva `20261206175432_reglas_aprobacion`: tipo `TipoAprobador` y tabla `reglas_aprobacion` (idempotente; probada con `prisma migrate deploy` sobre Postgres 16 desechable con las 283 migraciones y otra vez a mano; `migrate diff` sin deriva en esta tabla). **Sin filas, nada cambia:** viáticos, vehículos y multas siguen con `buildApprovalChain`.
  - **Decisiones.**
    - D-01 Cada documento se firma con las reglas **vigentes en su fecha de solicitud** (`fechaSolicitud` en viático y vehículo, `fechaCreacion` en multa). Guardar cierra las filas anteriores (`vigenteHasta = ahora`) y abre otras: lo que iba a medio camino conserva su cadena y su `approvalStep` sigue apuntando al mismo rol.
    - D-02 El motor solo entiende `tipoAprobador = ROL` (compara roles, igual que hoy). PERSONA, CAPACIDAD y JEFE_DIRECTO quedan en el tipo para la siguiente ola; una fila así o con un rol inexistente se ignora. Cliente y super admin no firman.
    - D-03 Validación: 1 a 6 pasos, nombre ≤ 120, monto ≥ 0, y **al menos un paso sin monto mínimo** (si no, un documento chico quedaría sin quien lo firme). El último paso es el final. Ya no se agrega el CEO a fuerza: si dirección lo quita, se quita (decisión pendiente de PAR-02 sobre la segunda firma de autos: ahora la toma dirección desde la pantalla).
    - D-04 Si la tabla falla o no existe, rige la de fábrica (nunca deja un viático sin firmante).
  - **Dónde se lee:** `parametros/reglas-aprobacion.ts` (puro: `cadenaDesdeReglas`, `validarPasos`, `cadenaDeFabrica`) y `ReglasAprobacionService` (global, caché 60 s por empresa). Conectado en aprobar/rechazar de viáticos, vehículos y multas, en el aviso del primer paso (`notifyViaticRequested`/`notifyVehicleRequested` reciben el rol; por omisión `coord_admin`), en la escalación de viáticos (`fuentes-escalacion.ts`) y en la mesa de Liz (`gestion-viaticos`: con la de fábrica, mismos textos de siempre). `GET /api/reglas-aprobacion` (cualquiera con sesión) y `PUT /api/reglas-aprobacion/:flujo` `{ pasos: [{ rolKey, etiqueta, montoDesde? }] }` (solo super admin; `[]` = de fábrica), con bitácora. `ReglaAprobacion` va en `modelos-fuera-de-alcance.ts` como A_MANO.
  - **Web:** sección «Quién firma» en `/erp/settings/reglas` (`QuienFirma.tsx`): ve la cadena de cada flujo y dirección la cambia (pasos con rol, nombre, monto opcional, subir/bajar/quitar, volver a fábrica). Sin capataz de diseño todavía.
  - **Pruebas:** `reglas-aprobacion.spec.ts`, `reglas-aprobacion.service.spec.ts`, dos casos nuevos en `vehicles/aprobacion-siguiente-paso.spec.ts`, `QuienFirma.spec.tsx`. `cableado-edicion.spec.ts`: la regla ya no exige que `ReglasNuevasService` sea el último parámetro de `VehiclesService`, sino que todo lo que la sigue sea opcional. **Verificado:** `npm run typecheck` 0 errores; API `jest` 711 suites, 10,123 pasan, 0 fallas; web `vitest run` 377 archivos, 3,214 pasan.
  - **Sin hacer / pendiente:** multas: el aviso de multa nueva (`notifyFineCreated`) no se tocó; compras, cotizaciones y RH siguen con su regla fija; el historial (`approvalTrail`) todavía no guarda `reglaId` ni suplente. Siguiente: `PersonaParametros` (modelo en `archivos/auditoria-perfiles/ola2/PAR.md` del proyecto) y ola 3 visual de vehículos.
  - **Plataformas:** API hecho · Web hecho · Android no aplica (configurar quién firma es de dirección en web; la app ya recibe del servidor quién firma y no recalcula la cadena) · iOS no aplica (igual).

- **06-12 ~11:50 México / 17:50 UTC (claude-code en la nube, hilo «Continuar el proyecto Nexara desde Chrome») — Mapa de dónde se quedó todo, para que cualquier sesión (laptop, escritorio o nube) arranque igual. Solo documentación; no toqué código.**
  - **Dónde vive cada cosa.** En claude.ai solo hay UN proyecto «Nexara» (el de Claude Code con hilos, `claude.ai/code/project/chan_01VTrSt1b7gWZNutrUtcXYeW`). Los hilos que firman aquí como «Avanzar vehículos y contabilidad de Core», «cotizaciones: margen antes o después del IVA» y «Rediseño de apps y panel web» NO aparecen en ese proyecto ni en la búsqueda de claude.ai/code: son sesiones locales de la laptop (app de escritorio / CLI). Por eso **este RELEVO en disco es el único puente entre las dos**: cada sesión, local o en la nube, escribe aquí al cerrar.
  - **Sesión viva ahora:** el hilo «Llevar plataforma y apps a 10/10 con capataz» volvió a conectarse a la laptop a las 17:36 UTC y subió `b258311` (los 11 archivos web que estaban sucios: accesibilidad, borde de campos 3:1, EmptyState con `<p>`, sin `<main>` anidado). Su plan: leer la ronda ERP siguiente, recompilar Android (permiso de avisos después del login), ronda completa y despliegue. **No dupliques ese trabajo**; si arrancas en la laptop, primero `git pull --rebase origin main`.
  - **En la laptop al 06-12 17:40 UTC:** `main` local en `636e4028b`, 4 commits detrás de origin más `b258311`. Los archivos «sucios» eran idénticos a HEAD salvo fin de línea (CRLF); ya quedaron en `b258311`. Si `git status` sigue mostrándolos tras el pull, es solo CRLF: no son trabajo perdido.
  - **Pendiente en orden (nada desplegado desde `0e7e64e68`, 05-12 20:20 UTC):**
    1. Cotizaciones margen antes/después del IVA (`8474e170b`…`9465801f6`, migración `20261205200500_cotizacion_margen_antes_iva` sin aplicar): correr capataz sobre `/erp/cotizaciones/nueva` y la ficha; publicar Android con `434ff7958`/`c0d261cd6` antes o junto con el despliegue (las apps viejas suman de más el renglón «Margen»); desplegar con `/root/desplegar-cuando-libre.sh` **solo con el sí de Adam**.
    2. Preguntar a Adam si el PDF del cliente debe imprimir siempre el total guardado (hallazgo 1 del margen).
    3. Sitio público: arreglos del 02-12 en main (`2e417c0c9`, sin desplegar). **Actualización 06-12 ~17:52 UTC: Adam eligió la dirección 3D «Sí, por etapas»; el hilo «Rediseñar la web pública de Nexara» ya va en la etapa 1.** El sitio es de ese hilo: no lo toques desde otra sesión.
    4. iOS 1.5.1 y Android 1.5.1 en revisión de tiendas (03-12). 1.5.2 no sale sin el 10 del capataz y el OK de Adam.
  - **06-12 18:10 UTC:** la migración `ReglaAprobacion` quedó hecha (ver la entrada de arriba). Sigue `PersonaParametros` y luego la ronda 5 de iOS.
  - **Reglas que no cambian:** solo `main`; commit con `--only`; despliegues uno a la vez con respaldo; antes de instalar en el emulador, desinstalar versiones previas de la app.

- **06-12 ~06:50 México / 12:50 UTC (claude-code en la nube, hilo «Rediseñar la web pública de Nexara», antes «Pulir la web pública») — Arreglos de la web pública que Adam aprobó el 02-12, pasados encima del sitio v2. En main; SIN desplegar.**
  - **Pedido de Adam:** el 02-12 (04:28 UTC) tocó «Sí, súbelos a main» en la tarjeta de la vista previa de antes y después del 29-11. Ese OK es para main; el despliegue pide el suyo aparte.
  - **Qué entra** (45 archivos modificados y 4 nuevos, todos en `apps/web`; el sitio v2 del 03 al 05-12 queda tal cual y esto va encima):
    - Encabezado: los menús también abren con el dedo, hoja del teléfono, sub-barra que se acomoda por geometría, menú único en `menu.ts`. «Cotizar» de la barra lleva a Contacto con la ciudad, la industria y el servicio de la página (`contactoDesde` en `rutas.ts`) y el mensaje nace prellenado en el servidor (`contacto-prellenado.ts`).
    - Buscador (`Paleta.tsx`): ya no abre con «/» (atajo de una sola tecla que no se podía apagar, WCAG 2.1.4); quedan ⌘K / Ctrl+K y el botón «Buscar». Esc la cierra aunque el foco haya quedado fuera, Tab no se sale de ella y «Sin resultados» se anuncia (`role="status"`).
    - Portada: arreglos al botón de repetir la entrada del logo (foco y movimiento reducido); «Pausar animaciones» también detiene el relevo de vistas del tablero, que además se queda quieto mientras el foco del teclado está dentro.
    - Textos de botones unificados («Agenda tu diagnóstico», «Habla con un especialista», «Solicita una visita»; también en `Escenas.tsx` y en el CTA por omisión de `lib/page-content-api.ts`), visor de fotos (foto completa y pie legible), titulares de dos tonos en celular, baldosas de servicio de Contacto en dos columnas a ≤440 px, migas y datos de las guías del blog en celular, diagrama de red a su tamaño en celular, color de la barra del navegador en el teléfono (`themeColor` en el layout del sitio).
    - Pie: cinco columnas desde 900 px (tres solo por debajo) y la de Contacto nunca mide menos que el correo, que no se puede partir (`minmax(min-content, 1fr)`; sin eso el correo se salía 28 px a 900 px de ancho y 4.5 px a 1024). El botón de pausa se oculta con movimiento reducido.
    - Blindaje contra el orden de carga de las hojas de estilo (Next las reagrupa por tamaño y el orden cambia con cualquier edición): clase doble solo en la regla o la propiedad que choca. La compilación de `e21118a1f` tenía 29 choques; quedan 0 y no aparece ninguno nuevo. Sobre v2 hicieron falta dos más: `.textoEscena.textoEscena > *` (`noche.module.css`, le gana a `heroTitulo` y `heroLead`) y el fondo de `.arteEscena` (`escena.module.css`, solo `background`).
  - **Lo que cambió respecto a la vista previa del 29-11, por el sitio v2:** en `/servicios` las filas se apilan desde 1068 px, igual que hoy, porque la mini interfaz flota sobre el render y necesita el ancho completo (regla `.servicio:has(> [class*="arteEscena"])` en `paginas.module.css`). Las páginas de detalle de servicio sí conservan sus dos columnas hasta 861 px, como se aprobó.
  - **Archivos del sitio que toca** (quien trabaje en `components/sitio/**` o `app/(sitio)/**`: `git pull --rebase origin main` antes de seguir): páginas `Nexara-Ingenieros`, `blog/[slug]`, `cobertura/[city]` y `[service]`, `contacto`, `layout.tsx`, `page.tsx`, `servicios`, `soluciones/[industry]` y `[service]`; componentes `Cierre`, `Copiar`, `Encabezado`, `Escenario`, `Escenas` (una etiqueta), `ExtrasSitio`, `FormularioContacto`, `HeroEnsamble`, `MapaInteractivo`, `Metodo`, `Paleta`, `Pie`, `PieAcciones`, `SubNav`, `Tablero`, `circuitos-motor`, `entrada-guion`, `rutas`; hojas `encabezado`, `ensamble`, `escena`, `interior`, `mapa`, `noche`, `paginas`, `paleta`, `pie`, `portada`, `profundo`, `sitio`, `vivo` y `sitio-documento.css`; nuevos `contacto-prellenado.ts` (+ spec), `menu.ts`, `rutas.spec.ts`. **No toca** `EquipoVivo.tsx`, `Industrias.tsx`, los retratos de `/nosotros`, `fotos.ts` ni ninguna imagen.
  - **Verificado sobre `e21118a1f` + este cambio, en un contenedor de la nube (no en producción):** `npm run typecheck` 0 errores (API y web); `npm run test`: API 709 suites pasan y 15 se saltan (10,101 pruebas), web 376 archivos (3,211 pruebas); `next build` de producción sin errores; detector de choques de estilos 29 → 0; comparación sección por sección contra la compilación de `e21118a1f` en 18 rutas × 8 configuraciones (1440 y 390 en claro y oscuro, 360, 768, 1024 y 1920), con las diferencias revisadas; pie sin desbordes de 900 a 1280 px.
  - **CI de GitHub en `2e417c0c9`:** las 7 revisiones en verde (secretos, tipos y tests, web compilar, Android assembleDebug, iOS estructura, iOS compilar e iOS pruebas unitarias).
  - **Sin probar:** capataz de diseño (corre en la laptop y estaba apagada), teléfonos reales y Safari. No se desplegó.
  - **Trampa:** al doblar una clase sube el peso de toda la regla. Si la regla trae varias propiedades, se dobla solo la que choca, en una regla aparte; si no, empieza a ganarle a reglas que antes ganaban bien.
  - **Aparte y fuera del repo:** el 02-12 Adam dijo que el sitio «aún no le encanta» y pidió ver por qué y un rediseño. El 06-12 (13:12 UTC) se le entregó en el hilo el diagnóstico (7 revisiones sobre 267 capturas del sitio de `e21118a1f`, con los datos vueltos a medir): https://claude.ai/artifact/ERYazsfPrNRYioR3oorrSX, y una muestra 3D de la dirección propuesta, «Del plano a la operación»: https://claude.ai/artifact/MSMqKRC4264MRueatnX4RY. Tiene una tarjeta para decidir si se lleva al sitio por etapas. Nada de eso está en main: espera su decisión.
  - **Lo que el diagnóstico encontró y le sirve a quien siga con el sitio:** hay 11 imágenes generadas en uso (los 5 renders de servicio, `render-sala-monitoreo` y 5 escenas `campo-*-nexara`); 3 de las 4 de «Cuatro pasos» y 2 de las 5 de «Trabajo en sitio» son generadas con el logotipo real en la playera, y «Cuatro pasos» también cierra `/proyectos`, que anuncia «Trabajo real, sin banco de imágenes». La recomendación es no ampliarlas y retirar las que pasan por trabajo real, pero eso lo decide Adam, que aprobó esas escenas a principios de diciembre. Otros datos medidos: el emblema de la portada mide 171 × 190 px en 1440 × 900 (100 × 111 px en 390); 49 de 66 titulares de sección van en dos tonos; la portada mide 12.3 pantallas en escritorio y 16.8 en celular; en celular no hay botón fijo de WhatsApp.
  - **Siguiente acción literal:** desplegar cuando Adam lo autorice por escrito (`/root/desplegar-cuando-libre.sh`; este cambio no trae migraciones) y mirar en producción: el menú del encabezado en un teléfono, una página de cobertura → «Cotizar» → Contacto prellenado, y el pie a 1024 px.
  - **Plataformas:** Web: hecho (sin desplegar). API: no aplica (solo cambia el sitio público; ningún endpoint). Android: no aplica (la app no muestra el sitio público). iOS: no aplica (igual).


- **05-12 ~21:45 México / 03:45 UTC del 06-12 (claude-code, hilo «cotizaciones: margen antes o después del IVA») — El margen general de la cotización se puede aplicar ANTES o DESPUÉS del IVA, editable por quien la maneja. En main; SIN desplegar y la migración SIN aplicar en producción.**
  - **Pedido de Adam (05-12):** «Si porfa pero déjalo editable a consideración de quien la maneje va» (a la propuesta de aplicar el margen antes del IVA: en una cotización normal el total queda igual y las que ya existen no se tocan).
  - **Hashes (todos en `origin/main`, salvo el último, que se sube con este RELEVO):** API `8474e170b` + `9465801f6` (guardia del centavo); Web `89fbe63cb`, `9041ae828`, `9d0eaadde`; Android `434ff7958`, `c0d261cd6`; iOS `3ceec394b`, `861a7e0ac`, `39dea4a9b`.
  - **Qué hace.** Campo nuevo `Cotizacion.marginMode` (enum `MarginMode { ANTES_IVA, DESPUES_IVA }`), migración aditiva `20261205200500_cotizacion_margen_antes_iva` (crea el tipo y la columna `NOT NULL DEFAULT 'DESPUES_IVA'`, idempotente, sin reescribir la tabla). Lo que ya existía queda en DESPUES_IVA: **ni un centavo cambia**, tampoco en enviadas, firmadas o facturadas. Una cotización nueva nace en ANTES_IVA. El mismo permiso que edita el margen cambia el modo (crear y editar).
  - **Decisiones.**
    - D-01 El margen es lineal, así que **el total es el mismo en los dos modos**: `round2(suma sin redondear × (1 + margen/100))`, el de siempre. Solo cambia el reparto. En ANTES_IVA se escalan subtotal, mano de obra, descuento, IVA, IEPS y retención y cada uno se redondea a centavos; el 1 o 2 centavos que sobra o falta cae en el IVA (o en el subtotal si no hay IVA o si el IVA quedaría negativo). Así `subtotal − descuento + IVA + IEPS − retención = total` al centavo (1,000 cotizaciones al azar en la API y 3,000 en la web). Lo hace una sola función, `conMargenAntesDelIva` en `apps/api/src/cotizaciones/cotizacion-totals.ts`; `calculateTotals(items, margen, { conIva, margenModo })`.
    - D-02 Campo omitido: crear, vista previa y propuesta toman ANTES_IVA; **editar (PUT/PATCH) sin el campo conserva el guardado** (también con `null` o `""`); un valor raro se rechaza con 400 (acepta minúsculas y espacios). `GET cotizaciones/valores-por-omision` trae `marginMode: 'ANTES_IVA'`.
    - D-03 La vista previa conserva todo lo que devolvía (`marginAmount`, `baseConImpuestos`, `total`…) y agrega `marginMode` y `marginSubtotalAmount` (lo que el margen sube el subtotal; 0 en DESPUES_IVA). `marginAmount` sigue siendo «lo que el margen suma al total»; **en ANTES_IVA es informativo y no se suma otra vez** (ya va dentro del subtotal y del IVA).
    - D-04 El precio y el total de cada partida **nunca** llevan el margen general, en ningún modo.
    - D-05 Consumidores que no estaban en el pedido y también se arreglaron: `ventaSinIva` del libro de costos (con ANTES_IVA habría contado el margen dos veces), la regla R21 del vigilante (comparaba componentes con las partidas sin factor: ahora × factor y tolerancia de 5 centavos en ANTES_IVA), el PDF interno (renglón «Margen X % (antes del IVA)») y el `select` de costos. La mesa contable «por facturar» y el anticipo ya escalaban por partida: no necesitaron cambio, lo demuestran las pruebas.
    - D-06 PDF del cliente (`cotizacion-formato-nexara.ts`): en ANTES_IVA imprime el total de `calculateTotals` (= el guardado). En DESPUES_IVA queda **exactamente como antes**.
  - **Pruebas nuevas:** `cotizacion-totals.spec.ts` (51), `totales-vista-previa.spec.ts` (50), `cotizacion-margen-modo.spec.ts` (17), `cotizacion-margen-modo.pg.spec.ts` (4, contra Postgres real: la migración deja DESPUES_IVA en lo que ya había, el servicio escribe los dos valores, R21 no marca lo bien guardado y sí lo descuadrado); web `lib/cotizacion-margen-modo.spec.ts`, `_editor/EditorCotizacion.margen.spec.tsx`, `[id]/detalle.margen.spec.tsx`; Android `MargenModoTest` y casos nuevos de contrato y capturas; iOS `CotizacionMargenModoTests` (21).
  - **Revisor frío (agente `revisor-frio`, con el diff y el contrato, sin mi conclusión).** No encontró ningún camino por el que una cotización existente cambie un centavo guardado, ni que un PATCH parcial borre el modo, ni un permiso más flojo. Hallazgos y qué se hizo:
    - Hallazgo 6 (IVA negativo por el reparto del centavo): **real**, caso hallado al azar 0.04 con descuento 8 %, retención 9 % y margen 13.61 % daba IVA −0.01. Arreglado en `9465801f6` (API y espejo web) con ese caso como prueba.
    - Hallazgo 1 (PDF del cliente en DESPUES_IVA imprime hasta 1 centavo menos que lo guardado, p. ej. 2 × 10.01 con IVA 16 % y margen 20 %: 27.86 vs 27.87): **ya pasaba antes** y cambiarlo movería el PDF de cotizaciones existentes, que es lo que se prometió no tocar. Notado, no tocado. Decisión pendiente de Adam si quiere que el PDF siempre imprima el total guardado.
    - Hallazgo 3 (el PDF del cliente no suma IEPS ni retención): también de antes. El mensaje del commit `8474e170b` dice «imprime el total guardado al centavo en ANTES_IVA»: es cierto salvo con IEPS o retención.
    - Hallazgo 2 (**apps Android ya publicadas**): una versión vieja manda la vista previa sin `marginMode`, la API responde ANTES_IVA y esa app, que no sabe de modos, suma además el renglón «Margen» (`marginAmount`): los renglones de pantalla suman de más; el total y lo que se guarda están bien. Con la ficha de la app vieja y una cotización ANTES_IVA se espera lo mismo (no se probó). Se dejó así a propósito (cambiar el sentido de `marginAmount` o el default de la vista previa rompería el contrato). **Mitigación: publicar la app Android nueva antes o junto con el despliegue de la API.**
    - Hallazgo 4: «Incluye margen» muestra 180 en el editor web y 200 en la ficha cuando hay descuento por partida: el editor suma el subtotal neto del descuento (como siempre) y la ficha usa el subtotal bruto de la API con su renglón de descuento. Cada pantalla cuadra consigo misma. Notado, no tocado.
    - Hallazgo 5: el PDF de Ventas (`ventas/pdf-generator.service.ts`) imprime las partidas sin margen y el subtotal guardado: en ANTES_IVA las partidas ya no suman el subtotal (en DESPUES_IVA ya no sumaba tampoco: subtotal + IVA ≠ total). Notado, no tocado.
    - Hallazgo 7: si se revierte el despliegue del API con cotizaciones ANTES_IVA ya creadas, el código viejo de `ventaSinIva` multiplica otra vez por el margen y el presupuesto del proyecto sale inflado. Para volver atrás sin ese daño habría que dejar antes esas cotizaciones como DESPUES_IVA con su desglose recalculado; no existe script ni se hizo.
  - **Qué NO funcionó / trampas:** `npx prisma generate` da EPERM al renombrar `query_engine-windows.dll.node` (lo tiene abierto otro proceso); `index.d.ts`/`index.js` sí se regeneraron con `MarginMode`, pero el motor viejo es de la misma versión. `migrate diff` contra la base migrada enseña una deriva ajena a esta columna (ya estaba). Prisma no se corrió contra producción.
  - **iOS: lo que no aplica y por qué.** La app iOS no tiene pantalla «Nueva cotización» (solo la ficha y las etapas), así que no hay selector que poner: iOS lee `marginMode`, `iepsTotal`, `retentionTotal` y `marginSubtotalAmount` y muestra el desglose según el modo, sin recalcular. Android sí tiene el selector en «Nueva cotización» y **no tiene pantalla de edición** (solo alta): editar el modo en un teléfono no existe.
  - **Sin probar / pendiente:** la migración no se aplicó en producción ni se desplegó; iOS no se compiló (Windows): `python scripts/ios-static-check.py` limpio (362 archivos), falta que compile el CI de iOS; no hubo capataz de diseño (no hay despliegue; el control del editor y la ficha se probaron con pruebas de componente y no con capturas de 11 anchos, 3 temas ni RTL): **antes de desplegar, correr el capataz sobre `/erp/cotizaciones/nueva` y la ficha**; los textos «Margen antes del IVA / Margen después del IVA» se verificaron en pruebas, no a ojo.
  - **Verificado @`9465801f6`** (pruebas, no producción): API `npx jest src/cotizaciones src/accounting src/costos` → 86 suites pasan, 1 se salta (la de Postgres sin URL), 1,444 pruebas; con Postgres 17 desechable (281 migraciones aplicadas) la `.pg.spec` → 4 pasan; `npx tsc --noEmit` en api y web → 0 errores; web `vitest run "app/(panels)/erp/cotizaciones" lib` → 201 archivos, 2,010 pruebas; `guardia-liston --base 8474e170b~1` → limpio; Android `./gradlew.bat :app:testDebugUnitTest` → BUILD SUCCESSFUL, 1,697 pruebas, 0 fallas, 0 saltadas (con los archivos sucios de otras sesiones en el árbol). Postgres desechable detenido.
  - **Siguiente acción literal:** (1) correr el capataz de diseño sobre el editor y la ficha de cotizaciones; (2) publicar la app Android con `434ff7958`/`c0d261cd6` antes o con el despliegue; (3) desplegar con `/root/desplegar-cuando-libre.sh` (la migración `20261205200500_cotizacion_margen_antes_iva` se aplica sola con `deploy-migrar-sin-corte.sh`; es aditiva y no bloquea) y mirar en una cotización vieja que su total no cambió y en una nueva que subtotal − descuento + IVA + IEPS − retención = total; (4) preguntarle a Adam si el PDF del cliente debe imprimir siempre el total guardado (hallazgo 1).
  - **Plataformas:** Web: hecho (editor con selector y ficha con desglose por modo; sin desplegar). API: hecho (migración sin aplicar en producción). Android: hecho (selector y desglose en Nueva cotización y ficha; sin edición porque la app no la tiene; sin publicar). iOS: hecho para la ficha y el modelo; «Nueva cotización» no aplica porque la app no tiene esa pantalla; sin compilar aquí (CI).


- **DESPLEGADO 05-12 20:08–20:20 UTC (claude-code, hilo «Avanzar vehículos y contabilidad de Core») — Producción en `0e7e64e68` (main completo).** Adam: «Si despliega». CI de `3f857bf71`: tipos y tests, web y Android en verde (falla solo «iOS · pruebas unitarias», del hilo de apps; no toca el servidor). Respaldo `/root/respaldos-predeploy/nexara-20261205-2008-antes-clabe.dump` (156 MB). `deploy-migrar-sin-corte.sh`: MIGRADO (aplicó `20261205171210_perfil_clabe_bancaria`), API_LISTO, WEB_LISTO, FIN. `/api/health/live` → `0e7e64e6` (la versión ya se ve: los scripts exportan GIT_SHA). Sin errores en el log de la API; /erp/vehiculos/revision, /erp/settings/reglas y /erp/contabilidad/mi-cierre responden 200. Lleva: jornada de la empresa, CLABE y archivo para el banco, reglas activas, Dinero, olas C/D. Imágenes anteriores en `:prev`.

- **05-12 ~08:00-09:00 México (claude-code, hilo «web pública: renders en las secciones») — Contraste de fotos del sitio: de 33 graves a 11. En main, sin desplegar** (el despliegue de main lo hace el hilo de vehículos y contabilidad).
  - Causa de casi todos los `imagen-se-funde` a 844 × 390: la barra fija tapaba la orilla de arriba de la foto y el capataz comparaba la barra consigo misma. Arreglado en el capataz (`C:/dev/scripts/capataz/capataz.mjs`, `analizarPixeles`: la foto se centra debajo de la barra fija o pegada y, si aun así la tapa, esa orilla no se mide; respaldo previo en el scratchpad de la sesión; `node prueba/prueba.mjs` → PRUEBA OK).
  - Sitio: el escenario de la portada tiene tope `min(100svh, 1400px)` (en una ventana muy alta se estiraba a 14,000 px y dejaba la página vacía en la captura); el render de fondo de /servicios y el mapa de la portada son `role="img"` con nombre (antes `aria-hidden`: contaban como «hueco vacío»); retratos del equipo con panel tenue y orilla de 1 px; orilla más visible en las tarjetas de servicio; nota estelar del blog con orilla.
  - Ronda local (390/844/1536, claro y oscuro): 11 graves y 1 bloqueo intermitente (CLS 0.40 en /contacto 390 oscuro: el capataz lo suma con sus propios clics y scroll; en la ronda anterior no salió y suelto no se reproduce). Quedan: fotos de las orillas del carrusel del equipo a 844 (las apaga el desvanecido a propósito de los extremos), `colores-de-accion`/`canon-primarios` por las tarjetas azul noche, `canon-controles` por enlaces dentro del texto legal, `canon-radios` a 844, la letra de 18 px de las entradillas de /contacto y la orilla de abajo del render de Plataformas a 844. Informe: `C:/dev/datos/capataz/nexara-sitio-sitio/2026-12-05_1449/INFORME.md`.
  - `tsc` web: un solo error ajeno (`lib/cotizacion-valores.spec.ts`, falta `marginMode`, del trabajo del margen antes o después del IVA).
- **05-12 ~14:10 México / 20:10 UTC (claude-code, agente iOS del hilo «Rediseño de apps y panel web») — iOS ronda 4 por causas raíz: claro 7.4 · oscuro 7.5 · tienda 6.5; no pasa de 8, se paró aquí. En main; apps sin publicar, nada subido a App Store Connect.**
  - Hashes (en `origin/main`): `1305ad8c3` (un solo mundo de datos del demo en viernes 4-dic con `NEXARA_DEMO_DIA`, capa de tokens oscura/contraste solo-iOS en `NxBrand.swift`, «Cuando no esté» con `GET workflow/delegaciones/candidatos`), `c12cef4ef` (receta única de hoja `NxSheetSize`, foto de tablero, aprobar dinero grande por la ficha en el chat desde $5,000), `e451cff1f` (Asignar con IA con una sola fila de chips y lista agrupada), `75dea8b05` (Inicio del director como la maqueta: «Hoy en NEXARA», «Piden tu decisión»), `a50bd526a` (Clientes, Proyectos, Almacén, Herramientas, Desempeño y Actividades del equipo en lista agrupada con `\.nxEnLista`; glosario) y el commit de cierre (prueba `CotizacionEtapasTests` con el folio A-1204 + este relevo; ver `git log`).
  - Tokens: NO se regeneró nada ni se tocó `shared/design-tokens.json`, SCSS ni Kotlin (pedido del coordinador: no regenerar los de Android). Capa solo-iOS: superficies oscuras #0B0F14 / #131A22 / #1A222C, `borderStrong` #7D8799 claro y #5F6E85 oscuro, insignia #DC2626. Si web/Android quieren lo mismo: esas tres superficies, la llave `field-border` (falta en `COLOR_KEYS` del exportador) y `danger` oscuro #ef4444 → #dc2626.
  - Verificación: CI iOS estructura y compilar en verde en `75dea8b05` y `a50bd526a`; capturas de paridad de `a50bd526a` con `xcodebuild test` en 0 (90 claras + 19 oscuras) y de tienda (6.9" y 6.5", 8 cada una, viernes 4-dic 9:41, sin banner demo) en `C:/dev/datos/capataz/nexara-apps/direccion-v2/ios-ronda4/{claro,oscuro}` y `tienda-1.5.2/{ios,ios-6.5}`. Pruebas unitarias: el CI se cancelaba con cada push ajeno; la primera corrida que terminó (`3f857bf71`) dio 668 pruebas, 1 falla (`CotizacionEtapasTests`, esperaba el folio viejo A-1205; arreglado en el commit de cierre; las pruebas nuevas `ChatAprobacionPorHojaTests` y `TuFirmaTests` pasaron).
  - Revisor fresco (uno): claro 7.4, oscuro 7.5, tienda 6.5 (+1.0 sobre la ronda 3). Informe y lista completa de lo que impide el 10 en `C:/dev/datos/capataz/nexara-apps/direccion-v2/INFORME-ios.md` (sección «Ronda 4»). Lo más caro: una sola fuente de datos del demo (quedan contradicciones: entrega de AN-0156 11:30/12:30, aprobaciones 7/5, viáticos/gastos, folios en 5 formatos), fotos y avatares reales, Inicio del director con avatar/búsqueda/delta/mini serie (la API no da histórico), una sola receta de hoja (hay cuatro), piel de web que queda (notificaciones, detalle de actividad, proyecto con 5 pestañas), cotizar y editar solo en web, capturas de tienda con el mini-reproductor cortando filas.
  - Capturas de tienda 1.5.2 reemplazadas por las de `a50bd526a`; el revisor las ve técnicamente subibles pero no las publicaría tal cual. No salen a tienda hasta el capataz con 10/10 (publicar es aparte y pide OK de Adam).
  - Clon limpio `C:/dev/temporal/nexara-ios-clon-r1` sigue ahí (solo guarda un cherry-pick duplicado sin empujar `a15db17`; no se pudo borrar por permiso).
  - Paridad: Web no aplica (solo se usó la API existente + el endpoint nuevo de candidatos) · API sin cambios míos · Android no tocado (otro hilo) · iOS hecho en código, sin publicar.
  - Pendiente: ronda 5 solo con aprobación de Adam (tope agotado); ver «Qué impide el 10».
- **05-12 ~12:20 México / 18:20 UTC (claude-code, hilo «Rediseño de apps y panel web» → agente Android, ronda 6) — Android: API v2 consumida, revisada con datos reales en el emulador y láminas de Play 1.5.2 armadas. En main, sin desplegar, apps SIN publicar (nada subido a Google Play).** Solo `apps/mobile-native/android` y `C:/dev/datos/capataz`; API, web e iOS sin tocar.
  - Hashes (todos en `origin/main`, `main...origin/main` = 0 0): `397407622` (Parte 1: «Cuando no esté» con delegar/cancelar/devolver y el error del servidor tal cual, «Tu firma» de `workflow/mi-firma`, «Cubres a X» en Aprobaciones, Nueva cotización con totales en vivo de `cotizaciones/vista-previa` y valores por omisión, `duracionMs` de la nota de voz, «no corregido» barato; contrato en `ApiV2ContratoTest`), `27c502921` (fusión a main), `208accd8d` (total fijo en la Nueva cotización, 403 → «no aplica», botón a dos renglones), `6a292d601` + fusión `36e2bf1dc` (arreglos de la revisión fría: «Cubres a» en la lista y la hoja de Inicio, hoja «Cuando no esté» de alto fijo con avatares y 3 personas visibles, chat con «Actualizar» en el menú, nota «Montos en MXN»).
  - Verificación: `:app:testDebugUnitTest` 1,672 / 0 fallas, `:app:testReleaseUnitTest` 1,659 / 0, `:app:assembleDebug` ok (solo un gradle a la vez: dos corridas encimadas corrompen el almacén de Kotlin). Pruebas nuevas: `DelegacionesRulesTest`, `InicioV2RulesTest` (lo que cubres por otra persona no se desliza), `ApiV2ContratoTest`.
  - Datos reales: API propia de main en :3131 (`C:/dev/temporal/pg-capataz-nexara/r6`, base desechable 55491, `reiniciar-r6.ps1` ~4 min deja el mundo coherente con reloj 09:41 México), un solo APK debug con `-PDEV_API_BASE_URL=http://10.0.2.2:3131/api` (el valor por omisión es :3001), emulador propio `nexara_phone` en el puerto 5580 (no el 5560 de otras sesiones). Capturas: `C:/dev/datos/capataz/nexara-apps/direccion-v2/android-ronda-final/ronda6/` (56).
  - Revisor frío (uno, fresco): **director 6.5 · técnico 7.0; no llega a 10, no sale 1.5.2.** Se corrigió lo corregible y se verificó recapturando (no se volvió a calificar). Informe y lista de lo que falta en `.../android-ronda-final/INFORME.md` (sección «Ronda 6»).
  - Trampas: el `ModalBottomSheet` de M3 1.3.2 no re-ancla cuando el contenido crece después de abrir (hoja con lista asíncrona se salía por abajo): alto fijo con `fraccionDeAlto` en `NxSheet` y `abrirCompleta = true` en la hoja de aprobación; el reloj simulado corre en tiempo real y a ~1 h se cierran jornadas: recapturar con `reiniciar-r6.ps1`.
  - Láminas de Google Play 1.5.2 (8 de 1080×1920, de capturas reales): `C:/dev/datos/capataz/nexara-apps/tienda-1.5.2/android/` (las anteriores de la JVM, en `android-anterior-jvm/`). **No se subieron**; antes falta el sí de Adam y el 10 del capataz.
  - Paridad: Web hecho (otro hilo) · API hecho (otro hilo) · Android hecho en código, sin publicar · iOS pendiente (otro hilo).
  - Pendiente (candidatos a la ronda 7): datos que se contradicen entre pantallas (13 vs 11 en jornada; «6 aprobaciones» vs 5), margen sumado después del IVA (servidor), glosario crudo («Terminar mi jornada», «ALIMENTACION», «Aprobado/Aprobada»), campana solo en Inicio, perfiles flojos, Vehículos del director y Módulos como web encogida, botones del PDF en la ficha de cotización, endpoint de candidatos elegibles para delegar (API).
- **05-12 ~12:30 México (claude-code, agente iOS del hilo «Rediseño de apps y panel web») — iOS: Aprobaciones y Vehículos en listas agrupadas, oscuro, acciones de cotización y capturas de tienda 1.5.2. En main, sin desplegar, apps SIN publicar (nada subido a App Store Connect).** Solo `apps/mobile-native/ios`; `AppIcon.appiconset`, API, web y Android sin tocar.
  - Hashes: `d2052a49f` (ronda 1; llegó a origin por el merge `27c502921` del hilo de Android), `247de8a2e` (ronda 2: oscuro, fondo de ventana, contrastes, demo del Ranger/flotilla), `90954340c` (ronda 3: Aprobar/Rechazar fijos, píldoras de fila, gráficos a 3:1, chat estable) y el commit de cierre (título «Tu salida» en la hoja de terminar jornada, «·» pegado en la lista de cotizaciones, este relevo).
  - Hecho: lista agrupada (`NxAgrupada`/`NxFila` + nuevos `NxProtagonista`, `NxEsqueletoAgrupada`, `NxAccionesEnFila` en `UI/Enterprise/NxAgrupadaExtras.swift`) en Aprobaciones, Vehículos, Flotilla, Revisión de vehículos y hoja de aprobación. Ficha de cotización con revisar, pasar a un compañero, retomar (`PUT status BORRADOR`) y descartar (`POST rechazar`); la API ya las tenía; «Crear revisión» no va en el teléfono (`CotizacionAccionesRules.swift` + `CotizacionAccionesTests`). 19 capturas oscuras en `ParityScreenshotsUITests` (`NEXARA_DEMO_TEMA`). El producto sigue en claro (`Info.plist` `UIUserInterfaceStyle=Light`); el iPhone es solo vertical, por eso no hay horizontal.
  - Rondas del capataz (revisor fresco cada una): R1 claro 7.7 / oscuro 6.5; R2 7.5 / 7.0; R3 6.4 / 6.4 (alcance mayor: 90 claras + 19 oscuras, 1 bloqueo ya corregido en código y 11 graves). **No llega a 10: no sale 1.5.2.** Lista de lo que falta en `C:/dev/datos/capataz/nexara-apps/direccion-v2/INFORME-ios.md` (hojas a detente medio, un solo mundo de datos del demo, placeholders de foto, nativa en el resto de módulos, Inicio del director según maqueta, Asignar con IA con una sola fila de chips, contrastes de tokens: insignia roja oscura 3.76:1, deshabilitados 2.12:1, bordes 1.48:1, familia de fondos oscuros de la maqueta).
  - CI: en `a6a99a5c6` (incluye `90954340c`) iOS estructura, compilar y pruebas unitarias en verde. Capturas de paridad de `90954340c` con `xcodebuild test` en 0 (`direccion-v2/ios-ronda3/{claro,oscuro}`). Los dos arreglos del commit de cierre solo se verificaron con `ios-static-check` (sin captura nueva: se agotaron las 3 rondas).
  - Capturas de tienda 1.5.2 (8 pantallas, corrida final sobre `6478b9c1d`, `xcodebuild test` en 0): 6.9" 1320×2868 en `C:/dev/datos/capataz/nexara-apps/tienda-1.5.2/ios/` y 6.5" 1284×2778 en `tienda-1.5.2/ios-6.5/` (hechas un sábado: el saludo dice «Sábado 5 de diciembre»). Se generan con `ios-screenshots.yml` por `workflow_dispatch`, que no usa secretos ni sube a App Store Connect (el bot solo las guarda en `docs/store/ios-screenshots`). Para Adam: enseñarlas; no se publica nada sin su sí.
  - Clon limpio: `C:/dev/temporal/nexara-ios-clon-r1` solo se usó para cherry-pickear `d2052a49f` mientras el índice compartido tenía cambios ajenos; no se empujó desde ahí.
  - Paridad: Web no aplica · API hecho por otros (no se tocó; ya traía revisar/asignar/rechazar) · Android no tocado (otro hilo) · iOS hecho en código, sin publicar.
  - Pendiente: regenerar `NxTokens` desde `shared/design-tokens.json` (rojo oscuro, deshabilitados, bordes, fondos oscuros); alinear la tarjeta del chat con Android (aprobar dinero grande solo por la hoja); repetir la corrida de tienda en día de semana y con la 05 corregida.
- **05-12 ~04:00-05:10 México (claude-code, hilo «web pública: renders en las secciones») — Pulido del sitio público tras la publicación de dc5182d98. En main, sin desplegar** (main trae trabajo del panel v2 de otros hilos que aún no tiene su OK; el sitio sube con el siguiente despliegue aprobado).
  - Ronda del capataz contra producción (nexara.com.mx, 390/844/1536, claro y oscuro): 0 bloqueos, 40 graves. Arreglados en local (:3006): simulador de /servicios en teléfono (solo el dibujo se desliza, la leyenda queda fija: carrusel 44 % en vez de 58 %; el piso del plano ya no tapa las cámaras), cámaras del tablero de la portada con `sizes` de 460 px (ya no se amplían), quinta señal del formulario de /contacto ocupa su renglón (consulta de contenedor `campos`), centro legal compacto en teléfono de lado (el título se ve al abrir), «Saltar al contenido» como enlace de solo lector hasta recibir foco, `:active` en el submenú y enlaces «Ver la solución» de /proyectos a 44 px y 16 px.
  - Ronda final local: 1 bloqueo (CLS 0.40 en /contacto 390 oscuro, no se reprodujo en 2 mediciones: inestable) y 33 graves: 22 `imagen-se-funde` (casi todas a 844 y en oscuro), 4 `hueco-vacio` del hero fijo, más `colores-de-accion`/`canon-primarios` que cuentan las tarjetas azul noche (#0d1625) como botones primarios, `canon-controles` por enlaces dentro del texto legal, `canon-radios` a 844, foto oscura en el carrusel de /nosotros a 844 y letra de cuerpo de 18 px en /contacto (sus párrafos son entradillas). Informe: `C:/dev/datos/capataz/nexara-sitio-sitio/2026-12-05_1059/INFORME.md`.
  - Archivos: `components/sitio/{SimuladorCobertura.tsx,simulador.module.css,Tablero.tsx,encabezado.module.css,paginas.module.css,profundo.module.css}`, `app/(sitio)/proyectos/page.tsx`, `app/(sitio)/legal/legal.module.css`. `tsc` web en 0.
  - Siguiente: bajar `imagen-se-funde` a 844 y el oscuro (borde o recorte por foto), decidir con Adam si las superficies azul noche pasan a grafito (quitaría `colores-de-accion`), y desplegar cuando Adam apruebe el siguiente despliegue de main.
- **05-12 ~00:30 México (claude-code, hilo «Rediseño de apps y panel web» → agente iOS) — Dirección v2 en iOS terminada en lo de código y en main; sin desplegar, apps sin publicar.** Retomó desde el disco lo que dejó el corte del 04-12 a las 13:01 (chat, perfil, cotizaciones, revisión de vehículos, captura guiada, viáticos y gastos) y construyó lo que faltaba.
  - Hashes: `4e4999581` (lo del corte), `de4c05c40` (Módulos, Asignar con IA y voz, Inicio técnico y director, ficha de cotización con etapas), `2dcd87596` (pulido), `e715cd1ed` (parámetros de la empresa de `me/navigation`), `fa85bbf6e` (API v2 y glosario de la ronda 5), `2248da8` (avatares, En curso en verde; salió de un clon limpio porque el índice compartido tenía cambios de Android sin commit).
  - CI en `fa85bbf6e`: iOS compilar, pruebas unitarias, estructura, Android, web y tipos en verde; capturas del simulador con `xcodebuild test` en 0 (86 capturas). Capturas en `C:/dev/datos/capataz/nexara-apps/direccion-v2/ios-final/parte4`. Informe: `C:/dev/datos/capataz/nexara-apps/direccion-v2/INFORME-ios.md`.
  - Qué hay: lanzadera Módulos con búsqueda y favoritos; Asignar con IA y voz (`ai/voz/transcribir` → `ai/asistente/interpretar` → `POST activities`; solo si la API dice que sí); Inicio del técnico (tarjeta Ahora, accesos, mini-reproductor) y del director (resumen, aprobar deslizando bajo $5,000 con deshacer de 5 s, Cubres a, equipo por excepción, Dinero · MXN de `accounting/dinero`); Perfil con Tus aprobaciones (`workflow/mi-firma`) y Cuando no esté (delegaciones); chat con `duracionMs`; cotizaciones con Etapas, La ganamos / La perdimos; vehículos con revisión y captura guiada; `parametros` de la empresa leídos de la sesión con el valor fijo de antes como respaldo.
  - Trampas: el CI principal se cancela con cada push ajeno (concurrencia por rama), la prueba verde llega solo en una ventana sin pushes; en iOS 26 las acciones de deslizar de `NxSwipeFila` asomaban por las esquinas (ahora solo existen mientras se desplaza); el recorrido de capturas no debe deslizar con el mini-reproductor en pantalla (el cronómetro nunca deja la interfaz quieta y `swipeUp` se cuelga); `Dinero.pesos` ahora da «-$1,234.50».
  - Paridad: Web hecho · API hecho · Android pendiente de lo suyo (ver su hilo) · iOS hecho en código, sin publicar. Pendiente iOS: oscuro y horizontal, capataz con revisores externos, Aprobaciones y Vehículos aún en tarjetas con borde, Live Activity, «Llamar» (falta teléfono en `me/board`), mini serie del director (falta histórico en la API).
- **05-12 ~00:40 México (claude-code, subagente de la web del hilo «Rediseño de apps y panel web») — Rondas del capataz con la matriz completa (11 anchos, claro y oscuro) sobre el panel web v2, pantallas internas y paridad con la API v2. En main, sin desplegar, sin migraciones, `apps/api` y `apps/mobile-native` sin tocar.**
  - Entorno propio, sin tocar el :3111: API de main en :3121 (`C:/dev/temporal/pg-capataz-nexara/api-v2.ps1`; compila `apps/api/src` a `apps/api/dist-v2`, ignorado en `.git/info/exclude` con `apps/web-v2*/`), web v2 en :3016 (`web-v2.ps1 -ApiPuerto 3121`, 1.5-3 min), base 55491 con el tenant demo (`seed:play-demo`; ver módulos con `nexara_active_company_id=2`). Config del capataz y herramientas de diagnóstico en la misma carpeta (`capataz-v2.config.json`, `sonda.mjs`, `cls.mjs`, `rejilla4.cjs`).
  - **Pantallas v2** (Inicio, Hoy, Cotizaciones, ficha, chat; `--anchos todos`): 0 → 0.9 → **9.5/10** (0 bloqueos, 1 grave: salto de diseño 0.109 en `/erp/dashboard` a 820 px; después se reservó el renglón de apoyo de las cifras y se igualaron los esqueletos, medido suelto en 0.09, sin ronda completa posterior). **Pantallas internas** (Actividades=`/erp/pizarra`, Clientes, Proyectos, Asistencia, Viáticos, Gastos): 0 → 5.9 → 6.4 (la última ronda corrió sobre una compilación anterior a los arreglos finales; verificación parcial 360/820/844 después: 0 bloqueos, 2 graves → 1 al arreglar el selector de Proyectos). Ruta nueva `/erp/approvals/cuando-no-este`: 0 hallazgos propios en 360/1180/1536 (el 9.7 parcial viene de la bandeja de Aprobaciones). **Ninguna llega a 10/10 en la matriz completa: no se despliega.** Informes en `C:/dev/datos/capataz/nexara-v2/`, `nexara-modulos/`, `nexara-paridad/`; nota por pantalla y ronda en `C:/dev/datos/capataz/nexara-web/direccion-v2/INFORME-construccion.md`.
  - Commits (todos en `origin/main`): `4f32c972d` ronda 1 (escala de letra 12·13·14·22·28, oscuro grafito en `ui-v2.scss`, rejilla de 4 px, mosaico y tinta del módulo en `PageHead`/`ModulePage`, Hoy sin banda de colores, Cotizaciones/chat/armazón) · `7f62c9867` ronda 2 · `d600cae5e` módulos internos y esqueleto de ruta · `bb8d2e7e3` verificación parcial · `dc5182d98` paridad API v2 · `3bf3bae67` · `4040f16eb` Hoy sin índice de salud inventado · `e42d538` y `89bd701` (franja de cifras en tres columnas, bandeja de Aprobaciones; subidos desde un clon temporal porque el `merge` del checkout lo bloquean archivos de Android sin commit: en el checkout local son `93656b1f6` y `a3377cd78`, mismo contenido) · el del selector de Proyectos (`lista-v2.module.css`) queda local hasta poder fusionar.
  - **Paridad con la API v2 (pedido del coordinador)**: `/erp/approvals/cuando-no-este` (delegar con persona, dos días y motivo; lo que delegué y lo que cubro; cancelar o devolver; errores del servidor tal cual), «Tu firma» por semana (`workflow/mi-firma`, dice que solo cuenta el flujo de aprobaciones), marca «Cubres a Luis · hasta el 14 dic» en Aprobaciones y en «Esperan tu aprobación» del Inicio, «en nombre de» al decidir, y el chat manda `duracionMs` al subir un audio y el reproductor la muestra desde el primer instante (la de la API o la del nombre del archivo). Probado contra mi API (:3121, migraciones ya aplicadas en la base) y con simulacros en pantalla. Web: hecho · API: hecho (otro hilo) · Android: pendiente · iOS: pendiente. **Falta un enlace desde `my-profile/page.tsx`** (cambio ajeno sin commit, no se tocó).
  - Verificación: `tsc` web 0 errores; `vitest run app components lib` en verde salvo `components/hr/ExpedienteEmpleado.spec.tsx` (ajena, por `EmptyState.tsx` sin commit); pruebas nuevas de `modulo-de-ruta`, `delegaciones-reglas`, `CuandoNoEste`/`TuFirma`, `chat-duracion`, `hoy-areas` y de la nota de voz.
  - No tocado (ajeno, sin commit): `globals.scss`, `base/estados.tsx`, `ui/EmptyState.tsx`, `chat/ChannelHeader.tsx`, `WorkspaceChat.module.css`, `costos.module.scss`, `erp/{users,supervision,gestion-viaticos,my-profile}/page.tsx`, `proyectos/lista.module.css`, `app/(sitio)/**`.
  - **Pendiente / SIGUIENTE**: (1) una ronda completa más con el 3016 recién compilado (los últimos 8 commits no tienen ronda completa); quedan saltos de diseño en Proyectos y Actividades (el aviso «Asignar con IA no está disponible» aparece tarde y empuja 60 px) y filas de 109 px en Asistencia cuando hay insignias de revisión. (2) Las apps siguen con el oscuro marino: hay que regenerar `shared/design-tokens.json` y NxTokens con el grafito de `ui-v2.scss`. (3) Segundo par de ojos (40 hallazgos): folio largo `NEX-RA00000000-0001`, vocabulario Ganada/Perdida contra Aprobada/Rechazada, aviso «falta elegir el cliente» con cliente a la vista en la ficha, cabecera de la ficha en teléfono (~400 px), chat en teléfono con mucho marco, y varios de datos vacíos de la cuenta de prueba. (4) Paridad móvil: ficha de cotización con etapas, dinero del Inicio, «Cuando no esté», «Tu firma», `duracionMs` (ver `API-v2.md`).

- **05-12 ~00:30 México (claude-code, hilo «Rediseñar la web pública de Nexara») — Limpieza del disco del Hetzner (Adam: «Límpialo porfa el disco»): 88 % → 85 %, 11 GB libres.** Se quitaron solo `acceso-escuelas-{web,api}:previo-1794f10` (queda `previo-98a8374`), `mailing-agentes:prev-detector-20261128` (queda `prev-v41-20261130`), caché de build y logs rotados; `git gc` en `/var/www/nexara-app`. Intactos: `/root/pre-migracion`, `/root/db-backups`, imágenes `:prev`, volúmenes, `biblioteca-app/data`.

- **DESPLEGADO 05-12 ~23:00 México (04:52–05:00 UTC; claude-code, hilo «Rediseñar la web pública de Nexara») — Producción en `dc5182d98` (main completo desde `4adfd45ea`, con las migraciones `20261205034500_delegacion_aprobaciones` y `20261205042500_chat_duracion_nota_de_voz`).** Adam: «si publica todo» (respuesta a publicar todo main, incluido el panel web v2 en 4.2/10: excepción suya a la regla de 10/10).
  - Antes: respaldo `/root/pre-migracion/nexara-20261205-sitio-delegaciones.dump` (163 MB, `pg_restore --list` 3546 entradas). CI de `dc5182d98`: «Tipos y tests» y «Web · compilar (producción)» en verde (Android assembleDebug falló en `344ac3a0a`: no va al servidor).
  - `deploy-migrar-sin-corte.sh`: MIGRADO, API_LISTO, WEB_LISTO, FIN. Comprobado: columnas `workflow_approvals.enNombreDeId`/`delegacionId` y `chat_messages.duracionMs`, `delegaciones_aprobacion` responde; api healthy, logs limpios; 200 en `/api/health/live`, `app.` y el sitio (/, /servicios, /nosotros, /proyectos, /contacto, /blog); «En campo» con las fotos nuevas visto en producción.
  - Pendientes: `/api/health/live` responde `version: desconocido` (el script no pasa el SHA al build); disco 88 % (9.1 GB libres) antes del siguiente build; ronda del capataz contra producción.

- **04-12 ~22:50 México (claude-code, subagente de API de «Rediseño de apps y panel web») — API v2: delegación de aprobaciones, «Tu firma», vista previa de cotización y duración de la nota de voz. En main, SIN desplegar. HAY DOS MIGRACIONES NUEVAS: aplicar `prisma migrate deploy` ANTES de reiniciar la API.**
  - Adam: «dio su OK para construir todo lo del rediseño». Contrato exacto de cada endpoint (ruta, permisos, cuerpo, respuesta, errores) para las apps y la web: `C:/dev/datos/capataz/nexara-apps/direccion-v2/API-v2.md`.
  - Migraciones (solo aditivas, idempotentes; probadas de cero en un Postgres limpio y dos veces la nueva, sin diferencias contra `schema.prisma`): `20261205034500_delegacion_aprobaciones` (tabla `delegaciones_aprobacion` y columnas NULL `enNombreDeId`/`delegacionId` en `workflow_approvals`) y `20261205042500_chat_duracion_nota_de_voz` (`chat_messages.duracionMs` NULL). Sin ellas, `workflow/my-pending` y el chat dan error para todos. Comprobar tras desplegar: las 3 columnas en `information_schema.columns` y `select count(*) from delegaciones_aprobacion`.
  - Commits: «Cuando no esté» `e6d77a565` (`POST/GET workflow/delegaciones`, `my-pending` con `delegadoDe`, `decide` «en nombre de»; solo el flujo `workflow`: las cadenas por rol de vehículos/multas/viáticos, RH y evidencias NO se delegan aún; revisor frío en dos pasadas, carreras probadas contra Postgres real) · «Tu firma» `e151cebea` (`GET workflow/mi-firma`, solo decisiones de `workflow_approvals`; lo aprobado por rutas directas todavía no cuenta y la respuesta lo dice en `fuentes`) · cotización `6cae4aceb` (`POST cotizaciones/vista-previa` = mismo cálculo que guardar, comparado en 10 escenarios; `GET cotizaciones/valores-por-omision` 20/50/15; la web ya los lee de ahí, sin cambio visible) · nota de voz `0ad665f7f` (`duracionMs` al subir, al crear el mensaje y en cada mensaje).
  - Pruebas: jest de workflow, cotizaciones, chat, rbac y tenant en verde con `TZ=America/Mexico_City`; pruebas `*.pg.spec.ts` (se saltan sin `NEXARA_PRUEBAS_URL`) contra Postgres real: candado de altas simultáneas, cancelar contra decidir, decisión por delegación de punta a punta, «Tu firma» y la columna de la nota de voz. `tsc --noEmit` api y web 0 errores; `prisma generate` ok (la DLL del motor no se pudo reemplazar porque otro proceso la usa; tipos y cliente sí se regeneraron).
  - D-01 delegar solo el flujo `workflow` y solo lo que le aparecería al delegador en su bandeja; D-02 sin encadenar delegaciones ni delegados ausentes; D-03 máximo 90 días; D-04 nadie aprueba lo suyo ni lo del delegador, y sin dueño conocido no se aprueba por delegación. Notado, no tocado: `decide` sin delegación sigue sin comparar autor y aprobador (como antes); `notifyStep` no avisa en pasos por rol; `src/common/time/vence-al-terminar-su-dia.spec.ts` falla por `activity-feed` y `crm-activities` (ajeno).
  - Paridad: Web pendiente (pantalla de delegar, marca «cubres a», leer `mi-firma`, mandar `duracionMs`) · API hecho · Android pendiente (el perfil ya tiene el hueco; hoy «Tu firma» cuenta lo del teléfono) · iOS pendiente. No se tocó `apps/mobile-native`.
  - SIGUIENTE: Web y apps consumen el contrato; ampliar «Tu firma» a gastos, viáticos, cotizaciones y RH (otra rebanada); delegar también las solicitudes de RH (`aprobadorActualId`) si Adam lo pide.

- **05-12 ~20:30 México (claude-code, hilo «Rediseñar la web pública de Nexara») — Rondas con las 11 pantallas del capataz y sitio listo para enseñar. En main (`da63035c2`), SIN desplegar: espera el sí de Adam.**
  - Matriz completa (360–3440, 844 de lado, claro y oscuro): bloqueos 16 → 3 (simulador tapado por el submenú a 844 → submenú sin pegar en alto ≤ 500; contraste de cifras a medio revelar; CLS de /contacto a 820 que no se reproduce a mano). Arreglos: `Aparecer` revela lo que un salto de scroll dejó atrás, mosaico de Proyectos 2×2 en tablet, botones de servicio del formulario en columnas fluidas (112 px), separación táctil en tablet (barra, pestañas y cámaras del tablero), `sizes` del quinto servicio.
  - Capturas enviadas a Adam: `C:/dev/datos/proyectos-claude/nexara/web-renders/entrega-05-12/`.
  - SIGUIENTE: con su sí, desplegar main (script sin corte, revisar migraciones pendientes de otros hilos) y ronda contra producción; luego graves: `imagen-se-funde` (25, casi todos a 844 y en oscuro), `objetivos-pegados` (12), huecos falsos del hero fijo.

- **04-12 ~20:45 México (claude-code, hilo «Rediseño de apps y panel web», subagente de la web) — Dirección v2 del panel web terminada y en main (sin desplegar, sin migraciones, `apps/mobile-native` y `apps/api` sin tocar).** Retomó lo que quedó sin commit al cortarse la laptop a las 13:01.
  - Commits: chat v2 `871985da0` · ficha de cotización `3248ffe86`/`9db95769b` (editor en `?editar=1`) · armazón v2 `5f8c67334` (menú claro con mosaicos, buscador Ctrl K, «Asignar» + micrófono con cajón de `AsistenteIA`, paleta con fichas, riel en el chat, tema claro por omisión) · barra inferior del teléfono y folios en la paleta `05b73731b` · capataz `4b482f9f5`, `a1d25a401`, `903f5ac88`, `653758bed` · dinero `6f9585daa`: caja, por cobrar y por pagar del Inicio, de Hoy y de la vista ejecutiva salen de `GET accounting/dinero` (FIN-11); sin permiso de contabilidad ni se pide ni se muestra.
  - Capataz (`--anchos rapida`, parcial): 0 → 0 → 4.2/10; bloqueos 14 → 6 → 1, graves 44 → 13 → 8. El bloqueo que queda es de entorno: la API local corre un `dist` del 01-12 sin `accounting/dinero` (404). Informe y pendientes: `C:/dev/datos/capataz/nexara-web/direccion-v2/INFORME-construccion.md`.
  - Pruebas: `vitest run app` 531 en verde; chat, cotizaciones, inicio y app-shell en verde; tipos 0. Falla ajena: `components/hr/ExpedienteEmpleado.spec.tsx` por un cambio sin commit de otra sesión en `components/ui/EmptyState.tsx`.
  - No tocado (ajeno, sin commit): `globals.scss`, `base/estados.tsx`, `ui/EmptyState.tsx`, `chat/ChannelHeader.tsx` (sin uso desde la v2), `WorkspaceChat.module.css`, `costos.module.scss`, `erp/{users,supervision,gestion-viaticos,my-profile}/page.tsx`, `proyectos/lista.module.css`, todo `app/(sitio)`.
  - Para ver la web: `pwsh -NoProfile -File C:/dev/temporal/pg-capataz-nexara/web-v2.ps1` (copia en `apps/web-v2`, puerto 3016; no usa el 3006 de otra sesión). Datos de prueba sembrados en la base 55491 (6 cotizaciones, canal «operaciones»).
  - Paridad: Web hecho · API hecho (FIN-11 de otro hilo) · Android pendiente (ficha de cotización con etapas, bloque de dinero del Inicio, folios en la búsqueda) · iOS pendiente (igual).
  - SIGUIENTE: capataz con `--anchos todos` y la API local al día; subir el cuerpo a 14 px en teléfono; rehacer contra la maqueta las pantallas internas de los demás módulos (heredan armazón, tokens y tintas, pero no su contenido).

- **04-12 ~20:10 México (claude-code, hilo «Rediseño de apps y panel web», subagente de Android) — Android dirección v2: rondas 2 y 3 del capataz, 7.6 → 7.8 / 10 (revisor frío). NO se publica 1.5.2. En main, apps sin publicar, sin migraciones.**
  - Continuó el trabajo cortado a las 13:01: lo que había sin commit en `android/` quedó en `c7ab458c8`; ronda 3 en `b09a6eb62` (Módulos agrupado por familia y tintas nuevas —se fue el ocre, Control marino—, hoja de incidencias con las acciones adentro, propuesta de la IA en una caja con «Más opciones», horizontal con riel y dos columnas, nota de voz grabando, tiempo sin segundos y «Evidencia n de m» en «Ahora»); pulido sin revisor en `d6b7df0e0`. Solo rutas de `apps/mobile-native/android`.
  - Verificación por commit: `testDebugUnitTest -Pcapturas=true` 1,686 en verde, `testReleaseUnitTest` 1,547 en verde, `assembleDebug` ok. Capturas = los mismos composables en la JVM (Robolectric), no teléfono.
  - Informe con notas por pantalla de cada ronda, hashes y lo que falta: `C:/dev/datos/capataz/nexara-apps/direccion-v2/android-ronda-final/INFORME.md` (capturas en `ronda2/`, `ronda3/`, `ronda3-final/`). Candidatas de Google Play (8 láminas 1080×1920, nada subido): `C:/dev/datos/capataz/nexara-apps/tienda-1.5.2/android/`.
  - Falta para 10 (detalle en el informe): «Nueva» y buscador en Cotizaciones (la app no crea cotizaciones), «Tu firma» y «Cuando no esté» en el perfil del director (la API de delegación existe, falta la pantalla), «Terminar»/«Registrar regreso» a la vista, palomitas y duración de la nota de voz, capturas de Actividades/Asistencia/hoja de aprobación/Vehículos. Decide Adam: §2h `fuente-generica` (tope 8.9) contra Roboto de CONSTRUIR-V2.
  - Coordinador: el Inicio del director en Android no muestra caja, por cobrar ni por pagar, así que no se conectó `GET accounting/dinero`; sería una rebanada nueva (repositorio, DTO, prueba y permiso).
  - Paridad: Web hecho (otro hilo) · API no aplica · Android hecho hasta 7.8/10, pendiente lo anterior · iOS fuera de este encargo (otro hilo).

- **04-12 11:45 México (claude-code, hilo «Rediseñar la web pública de Nexara») — Interiores con escenas, fotos con el logo real y rondas 11-14 del capataz. En main, sin desplegar, sin migraciones.**
  - Nosotros: «En campo» = `GenteEscena`; Proyectos: «Cómo trabajamos» = `PasosEscena` (se quitaron la galería de 3 fotos y las 3 tarjetas de documentación).
  - Fotos con el logo real en la playera, hechas en la laptop (Higgsfield ya no tiene modo ilimitado en la cuenta; Adam: «O haz las imágenes tú»; luego «todo perfecto continua»): `campo-tecnico-site-nexara`, `campo-levantamiento-nexara`, `campo-monitoreo-nexara`. Cómo: `C:/dev/datos/proyectos-claude/nexara/web-renders/logo-local/` (`fotos.py` + `pon_logo.py`, LEEME).
  - Capataz: título legal en `--t-display`, íconos legales con su color, documentos legales 2 por renglón en el teléfono, botones de servicio del formulario con contorno (no relleno), letra de MapLibre heredada, «Buscar» y cámaras del tablero sin aria-label (nombre desde texto; regla axe `label-content-name-mismatch` solo mira aria-label), industria abierta compacta en el teléfono, simulador a 560 px con desliz lateral en el teléfono, notas del blog con filo en oscuro. Rondas a 390/1536: graves 30 → 17–20; bloqueos 0–12 según la ronda (los de contraste con opacidad 0.06–0.44 son revelados atrapados a medio camino y no se repiten).
  - Corriendo: ronda con `--anchos todos` (11 tamaños). Quedan: huecos falsos del hero fijo, `colores-de-accion` en /servicios oscuro, primarios en /contacto oscuro, `carrusel-alto` del simulador (58 %), canon de controles 34 px en /proyectos.

- **04-12 ~11:45 México (claude-code, hilo «Rediseño de apps y panel web», retoma de «Revisar dónde quedó Nexara») — Se guardó en main (`26dd358cb`) el avance de apps que quedó sin commit al cortarse la sesión de la madrugada (02:26): Android dirección v2 (lanzadera de módulos, asignar con IA y voz, chat, perfil, cotizaciones, inicio; pruebas unitarias en verde) e iOS ronda 2 (demo 09:41 coherente, NxSheet, capturas; chequeo estático limpio, compila el CI). Sin desplegar, apps sin publicar.**
  - En curso (agentes de este hilo): Android termina y pule v2 contra la maqueta; iOS cierra ronda 2 y construye v2; ícono 3D formal desde la versión C (`C:/dev/datos/proyectos-claude/nexara/icono-3d/`); maqueta web v2 (`C:/dev/datos/capataz/nexara-web/direccion-v2/`). `apps/mobile-native` sigue ocupado por este hilo: la paridad móvil de vehículos y viáticos se coordina con él.
  - No tocado: cambios sin commit de 03-12 en `apps/web/app/(panels)/erp/*`, `globals.scss`, `components/base/estados.tsx`, `ui/EmptyState.tsx`, `chat/ChannelHeader.tsx`, `costos.module.scss`, `WorkspaceChat.module.css` (de otra sesión) ni los del sitio.

- **05-12 ~11:30 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core»)** — Adam (05-12): «Si está bien y además continúa» = sí a la CLABE.
  - `cd33148b4` jornada de la empresa activa: `JornadaEmpresa` en `attendance-hybrid.match.ts` (expectedStartHm/expectedEndHm/graciaMinGuardada/isLateVsSchedule/hybridTimeFlags) y `kpis-equipo.ts` (horarioDePlantilla/horarioDePersona) como último respaldo; el horario propio sigue mandando. `ParametrosService.jornada(companyId)` y `jornadaDeUsuario(userId)` (empresa por omisión de `UserCompany`). Conectado en hybrid, hr insights, aviso de checada, KPIs, tiempos de actividad, comida (cron y servicio), recordatorio de entrada, festivos, horas extra y supervisión. Sin regla guardada = 10:00/18:00/15 (prueba `attendance/jornada-empresa.spec.ts`).
  - `0763167d4` CLABE: migración aditiva `20261205171210_perfil_clabe_bancaria` (`UserProfile.clabe` VARCHAR(18), `banco` VARCHAR(60), nulos); `hr/expediente/clabe.ts` valida 18 dígitos + dígito de control (pesos 3-7-1) y saca el banco; `PATCH hr/expediente/:id/sensibles` la acepta; la web la captura en el expediente (solo RH y dirección). La bitácora y los logs ya enmascaraban `clabe`.
  - `a18777f41` FIN-10: `GET employee-payments/control-semanal/dispersion?semana` (solo dirección, `puedeRegistrar`) da CSV con BOM (nombre, CLABE, banco, importe del saldo); cabeceras X-Personas, X-Total, X-Sin-Clabe. Botón «Archivo para el banco» en Pago semanal. No registra pagos.
  - Prueba web roja conocida, no mía: `ExpedienteEmpleado.spec` «sin sesión» falla por el cambio sin commit de otra sesión en `components/ui/EmptyState.tsx` (titleAs p).
  - SIGUIENTE: ReglaAprobacion (migración) y luego PersonaParametros; ola 3 visual de vehículos.

- **05-12 ~09:30 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core»)** — `3c11dca6d` reglas «aún fijo»: el catálogo marca `activo` las que ya lee el sistema; `PUT` rechaza las demás y la pantalla las enseña bloqueadas (un valor que nadie lee haría creer que algo cambió). `6deb84a2e` `asistencia.radio_sitio_m` activo: `attendance.service.ts sitiosPermitidos` usa el parámetro para sucursales del cliente y para la oficina (salvo que `ATTENDANCE_OFFICE_RADIO_M` esté fijado en el entorno). Activas hoy: radio de la zona de la actividad, radio del sitio al checar y lote de evidencias. Los dos commits se armaron sobre origin/main con índice temporal porque el checkout tenía en stage borrados ajenos de Android (FirmaLocal*.kt) que impiden el merge; se avisó al coordinador. Siguen locales commits de otros hilos detrás de ese bloqueo.
  - SIGUIENTE: `jornada.entrada/salida/gracia` (las copian 12 llamadas de `horarioDePlantilla/horarioDePersona/expectedStartHm`: hay que pasar la jornada de la empresa como parámetro de esas funciones puras, con 10:00/18:00/15 de respaldo; toca KPIs, retardos, comida y nómina, así que con pruebas de cada uno); después la migración de `ReglaAprobacion` (vehículos/viáticos/multas leen la tabla y sin filas usan `buildApprovalChain` de hoy) y `PersonaParametros`.

- **05-12 ~04:30 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core») — Vehículos/perfiles ola 2, primera rebanada (PAR-03/PAR-07). Sin migraciones.** Adam (05-12 04:08 UTC): «si publica todo» y «continua porfa» (el despliegue completo lo hace el hilo de la web pública). `6212a9320` módulo `parametros/` (global): `catalogo.ts` (11 claves con tipo, valor de fábrica = lo que estaba fijo, rango, grupo; `leerValor` regresa el de fábrica ante basura), `ParametrosService` (system_settings empresa > plataforma, caché 60 s que se borra al guardar, bitácora en AuditService), `GET /api/parametros` (cualquiera con sesión) y `PUT /api/parametros/:clave` (solo super admin; vacío = de fábrica). `/me/navigation` trae `parametros` (los `publico`). Consumidores: radio de la geocerca de actividades (`activity-geofence.service.ts`) y `50586b032` tope del lote de evidencias (`my-activities.service.ts`). `3a025113e` pantalla `/erp/settings/reglas` (tarjeta en Configuración). Se pidió al hilo de apps leer `parametros` con respaldo fijo.
  - SIGUIENTE ola 2: conectar `jornada.entrada/salida/gracia` (copias en `attendance-hybrid.match.ts:96`, `ai/asistente/asistente-actividades.ts:267`, `activities/tiempo-entrega.ts:36`, `formatos-actividad/receta-formato.ts:123`, `actividad-periodo.ts:31`) y `asistencia.radio_sitio_m` (`asistencia-confiable.ts:115`, `actividad-tiempos.ts:34`); después la migración de `PersonaParametros`/`PersonaCapacidad`/`ReglaAprobacion`/`ParametroCambio` (modelo en `archivos/auditoria-perfiles/ola2/PAR.md`).

- **05-12 ~03:30 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core»)** — `fe16aace3` FIN-11 servicio «Dinero»: `GET /api/accounting/dinero` (`accounting/dinero/`: `armarDinero` puro + `DineroService`), caja en pesos (saldo de cuentas), por cobrar, por pagar (CxP, nómina en borrador, gastos y viáticos aprobados), capital de trabajo y flujo a 13 semanas desde el lunes (lo vencido y lo comprometido en la primera) con aviso de la semana en rojo. No se tocó `executive.service` (otro hilo arma el Inicio del director v2): se le pidió por el coordinador que use este endpoint. Sin desplegar. Falta: que Hoy (`accounting.service` ~3945), el tablero ejecutivo y el resumen de las 8:00 lean de aquí; la caja aún es `currentBalance` (el estado de cuenta subido solo enseña la diferencia).

- **05-12 ~03:00 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core»)** — `248d7a19a` alerta «Margen crítico» (`alerts.service.ts`): ya no toca los `SalesProject` que pasaron a operación (esos los vigila `proyecto-costos-avisos` con costo real) y solo avisa a gente de la empresa del proyecto. `7a4084e37` `RegisterPaymentDto.movimientoExistenteId` (el cobro manual puede ligarse a un depósito ya importado; la Cartera web no manda `bankAccountId`, así que ahí no se inventaba movimiento). Sin desplegar. SIGUIENTE: FIN-11 servicio «Dinero» único y vehículos ola 2 (parámetros por persona: empezar con spec delta y migración aditiva, ver `archivos/auditoria-perfiles/ola2/PAR.md` «Modelo propuesto»).

- **05-12 ~02:30 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core») — más ola C y primer paso de ola D. Sin desplegar, sin migraciones.** `096b92111` FIN-06: la prenómina divide el sueldo entre la semana de la persona (`divisorDeHorario(...).horasSemanales`, el mismo del control semanal; `calculatePrenominaAmount({ minutosSemanaOrdinaria })`, sin dato sigue 5 × 480). `ee5fe28d8` ALM-05: al ganar una cotización, `budgetAmount = ventaSinIva(cotizacion)` (subtotal − descuento, con margen general), igual que el libro de costos. No se desplegó: main trae el armazón v2 de la web de otro hilo a medias; se le pidió al coordinador que el siguiente despliegue se lleve también esto.
  - FIN-10 (pagar la semana por dispersión) bloqueado por datos: no existe la CLABE de cada empleado; hace falta `UserProfile.clabe` (migración) y que RH la capture.
  - SIGUIENTE ola D: la alerta «Margen crítico» (`alerts/alerts.service.ts` `checkMarginAlerts`) usa `SalesProject` con costos tecleados, umbral fijo 10 % y sin empresa: moverla a `CostosProyectoService.lista` (margen real por empresa) cuidando el ciclo de módulos; luego el servicio «Dinero» único (FIN-11) para Hoy, Ejecutivo y el resumen de las 8:00. Después vehículos ola 2 (`archivos/auditoria-perfiles/ola2/PAR.md`, migración de parámetros por persona) y ola 3.

- **04-12 ~19:45 y 05-12 ~01:30 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core»)** — Adam (04-12): «Tienes mi ok para todo, ya empieza a pues genera todo». DESPLEGADO 04-12 18:47 UTC `4adfd45ea` (respaldo `/root/respaldos-predeploy/nexara-20261204-1847-antes-finanzas-vehiculos.dump`, 152 MB; API_LISTO, WEB_LISTO, FIN; sin migraciones nuevas): vehículos web, ola A y ola B. `/api/health/live` decía `version: desconocido` porque `/root/deploy-api-web.sh` no exportaba `GIT_SHA`: ya lo exporta tras el `git pull` (copia `/root/deploy-api-web.sh.bak-20261205`). Arreglo previo al despliegue: `4adfd45ea` las subidas nuevas usan `common/files/interceptores-subida.ts` (la prueba del CI lo exige).
  - Ola C, sin desplegar: `a437b1aba` FIN-07 cerrar/reabrir la semana del control de nómina = dirección, quien tiene CONTABILIDAD_MANAGE o la contadora (`esContadoraNomina`); pagar sigue solo de dirección (`registrar-pago`, regla de Christian del 28-09, se respetó por encima del plan que decía «Paulina paga»). La respuesta de `GET control-semanal` trae `permisos { verMontos, editar, cerrar, reabrir }` y la web los usa. `419b33ac5` FIN-06 `createBorradorBatch` salta a quien ya tiene un pago no anulado que se encima con el periodo.
  - Pendiente ola C: un solo motor (la prenómina aún usa 5 × 480 min; el control semanal, el horario de cada quien); FIN-10 pagar la semana en lote con archivo de dispersión. Ola D completa. Ola B: cobro manual sobre movimiento existente; nómina/gastos/viáticos en la misma conciliación. Vehículos olas 2 y 3.

- **04-12 ~13:40 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core») — Ola B de finanzas, segunda parte. Sin desplegar, sin migraciones.** `a1578d18f` «Aceptar las N seguras» en Conciliación (aplica una por una las de alta confianza con su primer candidato y dice cuáles fallaron). `0f283708d` FIN-13 «Mi cierre» por mes de México (`GET accounting/buzon-sat/mi-cierre?mes=&anio=`): movimientos sin conciliar del mes por cuenta, CFDI recibidos del buzón sin póliza aceptada (los pagados con viático cuentan como cubiertos), cobros PPD del mes sin REP (`cfdiPaymentUuid`), proveedores en 69-B; DIOT siempre pendiente (no se lleva en la plataforma); la pantalla elige mes y el buzón abre `?pestana=`. Pendiente de ola B: «Registrar cobro» manual eligiendo un movimiento existente; nómina, gastos y viáticos en la misma conciliación; pantallas de cruces y PPD; plantillas de póliza (la de nómina está descuadrada y nadie la usa; no se tocó). Luego olas C y D.

- **04-12 ~13:00 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core») — Ola B de finanzas, primera parte. Sin desplegar, sin migraciones.** Adam: «si continua con todo porfa».
  - `db0545228` FIN-04: «Subir estado de cuenta» en Bancos (`components/finance/SubirEstadoCuenta.tsx`, montado en `/erp/banking` junto a «Registrar movimiento»): CSV, OFX o .xlsx; `POST accounting/banking/accounts/:id/estado-cuenta` (multipart, `?soloVer=1` = vista previa con nuevos, ya estaban y saldo del banco contra el de la plataforma). `importBankTransactions` salta lo que ya estaba (huella día+importe+sentido+referencia, por conteo: dos comisiones iguales en un archivo entran las dos). Importar sigue sin mover `currentBalance` (solo se enseña la diferencia).
  - `e93377a5a` FIN-05: aplicar en Conciliación contra una FACTURA registra el cobro/pago por lo pendiente, ligado al movimiento real (`registerPayment({ movimientoExistenteId })`: candado `FOR UPDATE` al movimiento, rechaza sentido contrario o movimiento que ya respalda un pago; no crea movimiento sintético ni mueve el saldo). Un reintento tras falla solo concilia. Factura en otra moneda que la cuenta: error que pide registrarlo a mano con tipo de cambio. PPD timbra su REP como el registro manual. Revisor frío: 3 graves (cobro doble en reintento, en paralelo y con movimiento ya ligado) y 3 medios corregidos antes del commit.
  - Pruebas: jest `src/accounting` 412 en verde (TZ México); vitest de bancos y del componente nuevo en verde; tsc API y web 0.
  - Pendiente de ola B: «Registrar cobro» manual aún crea un movimiento sintético (debería elegir uno existente); «Aceptar todas las de alta confianza» en la pantalla de conciliación; nómina, gastos y viáticos en la misma conciliación; FIN-13 «Mi cierre» con datos reales; FIN-15 contadores. Capataz no corrido sobre la vista previa del estado de cuenta.

- **04-12 ~12:10 México (claude-code, hilo «Avanzar vehículos y contabilidad de Core») — Ola A de finanzas cerrada en lo de API, sin desplegar, sin migraciones.** `a9064bc47` FIN-09: cancelar factura revierte su póliza `INV-STAMP-<id>` (si falla, la cancelación ante el SAT se queda y hay log); anular o borrar un pago a empleado contabilizado lo aparta, revierte la póliza a nombre de quien anula y, si falla, lo regresa como estaba (`anularConPoliza`). `ae1ab62e4` FIN-02: CFDI recibido ligado a un ticket de viático queda pagado y sin póliza a Proveedores; notas de crédito (E) también se quedan solo en el buzón. `2a76f9631` y `18cb49e14`: arreglos del capataz (periodo de contabilidad con etiqueta, migas «Revisión», tarjeta de daño y columnas sin cortar). Revisor frío pasó sobre FIN-08/VI-07/FIN-02 y FIN-09; sus hallazgos graves y medios se corrigieron.
  - Capataz (rondas rápidas 390/1536, informes `C:/dev/datos/capataz/nexara-erp/2026-12-04_1140…1152`): lo propio de las pantallas nuevas quedó corregido; lo que impide el 10 es del armazón del panel (íconos grises del menú, sin barra inferior en teléfono, título de 30 px, rejilla de 4 px, «Más» con 25 módulos), que es del hilo «Rediseñar apps y panel de Nexara». La última corrección (`18cb49e14`) no se vio compilada: el 3006 es de otra sesión. Datos de prueba de vehículos (unidad «Nissan NP300 (demo)», 2 daños, 2 incidencias) en la base desechable 55491, empresa 1.
  - Pendiente de ola A: la web y las apps aún muestran «Autorizar» en gastos propios o mayores a $5,000 (la API lo rechaza con el motivo); los cobros de una factura cancelada no se revierten (FIN-09 no lo pidió). Siguen olas B (bancos, conciliación, cierre), C (nómina un solo motor y permisos) y D (dinero y margen), y vehículos olas 2 y 3.

- **04-12 ~11:30 México (claude-code, hilo «Pendientes aprobados de Nexara»: vehículos y contabilidad) — Adam aprobó (04-12): desplegar las tres migraciones de actividades, la maqueta de vehículos con olas 2 y 3, y el plan de 4 olas de contabilidad (`C:/dev/.ai/conversaciones/nexara/archivos/contabilidad/plan-arreglos-finanzas-ola2.md`, olas A–D). Sin desplegar, sin migraciones.**
  - Migraciones de actividades (serie diaria, horarios, pago de nómina): ya estaban en producción desde el 25-11 (`_prisma_migrations` las tiene todas hasta `20261204051500`). No se volvió a desplegar: lo que hay en main de más es del sitio, que sigue en rondas del capataz.
  - Vehículos web (`7e767c890`): `/erp/vehiculos/revision` (bandeja de Liz y dirección: daños que propone la IA con foto de salida y de regreso, confirmar con costo y quién paga, descartar con motivo; incidencias abierta → en reparación → cerrada; dirección aprueba o no el cobro al responsable), pestaña «Revisión» en la flotilla para quien tiene `vehicles.review` (`puedeRevisarVehiculos` en `lib/recursos-core.ts`), y bloque «Vehículo» en la actividad (`components/vehiculos/VehiculoDeActividad.tsx`, no se pinta si no hubo unidad). La maqueta aprobada vive en la otra cuenta y no se pudo abrir: se construyó con la especificación de `memoria/vehiculos-captura-guiada.md`. Los daños solo aparecen con `vehiculos.captura_guiada` prendido (hoy apagado en producción).
  - Contabilidad ola A (este commit): FIN-08 nadie autoriza un gasto suyo (quien lo pidió o registró) y más de $5,000 solo dirección (`expenses/autorizacion-gasto.ts`; el flujo automático no pasa por ahí); el monto de un gasto ya autorizado no se cambia y el PATCH genérico ya no toca `createdById`/`usuarioId`/`estatusPago`/`companyId` (huecos que encontró el revisor frío). VI-07 marcar pagado un viático pide `CONTABILIDAD_MANAGE` (contabilidad, coord_admin, dirección); la web esconde el botón a los demás. FIN-02 los CFDI P y N del buzón se quedan en `SatCfdi`, no entran a la cartera (producción tiene 0 facturas del buzón: nada que limpiar). FIN-01 el paquete del SAT se abre con JSZip (`buzon-sat/xml-de-zip.ts`) y la pantalla del buzón tiene «Subir XML o ZIP» (`POST accounting/buzon-sat/importar-archivo`, multipart, 40 MB). FIN-03 aceptar con otra cuenta rehace el renglón de gasto (`renglonesConCuenta`).
  - Pruebas: jest de expenses, viaticos, buzon-sat y rbac 587 en verde (TZ México); vitest de vehículos, actividades, contabilidad y viáticos en verde; tsc API y web 0.
  - Paridad: Web hecho · API hecho · Android e iOS pendientes: captura guiada de 5 pasos (capa de datos ya existe), bandeja de daños, y que «Pagar» viático solo salga con `CONTABILIDAD_MANAGE` (`ViaticoDetalleViewModel.kt:72-76`, `ViaticoDetalleView.swift:52-55`). No se tocaron porque otra sesión tiene cientos de archivos sin guardar en `apps/mobile-native` (incluidas las vistas de vehículos de iOS).
  - Capataz: NO corrido sobre `/erp/vehiculos/revision`, el bloque «Vehículo» ni el botón del buzón. Antes de desplegar, ronda del capataz.
  - SIGUIENTE: ola A restante (FIN-09 revertir pólizas al cancelar; FIN-02 egreso E que resta y ligar a lo ya pagado sin abonar proveedores; verificar solicitudes del SAT cada hora); ocultar «Autorizar» en gastos propios o de más de $5,000 en web y apps; olas B, C y D; vehículos ola 2 (parámetros por persona, `ola2/PAR.md`, lleva migración) y ola 3 (visual).

- **04-12 10:30 México (claude-code, hilo «Rediseñar la web pública de Nexara») — Escala de letra única del sitio y rondas 9-10 del capataz. Sin desplegar, sin migraciones.**
  - Letra: todos los módulos de `components/sitio` usan solo 12/14/16/18/20/22/24 px y cuatro tokens fluidos nuevos en `.sitio` (`--t-display`, `--t-h2`, `--t-h3`, `--t-lead`); se quitaron medios píxeles y 42 `clamp()` sueltos (el canon pide ≤ 10 tamaños; había 17). Radios de las escenas con `--radius-*`. Encabezado: navegación, buscar, tema y Cotizar a 40 px (antes 34/36/38). Carruseles intencionales marcados `data-scroll-x` (equipo, galería, subnav, índice legal; regla nueva del capataz). Botones de servicio del formulario a 12 px en el teléfono para que «Infraestructura» quepa.
  - Ronda 10 (390/1536): 2 bloqueos que no se reproducen fuera del capataz (enlace de Industrias tapado durante su transición y CLS 0.26 en / a 1536; probados a mano: sin choque y CLS 0). Pendiente: simulador en el teléfono, primarios en /contacto oscuro, atribución del mapa en Helvetica, fotos del blog en oscuro.

- **04-12 ~04:30 México (claude-code, hilo Piloto) — «Deshacer» desde el Historial en Android (`c1c9ec3f1`) e iOS (`9629f3cfe`). Sin migraciones; apps sin publicar.** Android: `ui/console/historial/DeshacerHistorial.kt` (reglas puras `DeshacerReglas`, `PieDeshacer`, `HojaDeshacer` ModalBottomSheet), `HistorialViewModel` (`deshacer` StateFlow, pedir/confirmar/cancelar, cerrojo de doble toque), `HistorialScreen` (pie fuera del bloque de TalkBack, Toast al deshacer); pruebas `DeshacerReglasTest` y capturas `historial-deshacer*.png` (claro y oscuro, revisadas). iOS: `UI/Core/Historial/DeshacerHistorial.swift` (`DeshacerReglas`, `DeshacerHistorialModelo`, `DeshacerPie`, `HojaDeshacer` con detents), `HistorialView` (pie por entrada «e<id>», `.sheet`, aviso), `ExpedienteRepository.deshacer`, `deshaceId`/`deshechaPorId` en `ExpedienteEntrada`; pruebas `DeshacerReglasTests`. CI verde en todo (incluidos iOS compilar, pruebas unitarias y capturas del simulador). La regla vive en la API; las apps solo ofrecen el botón en cambios de personas de Activity/OperationalProject/VehicleAsset y enseñan el mensaje de la API. Nunca por la cola sin conexión. Paridad: Web hecho · API hecho · Android hecho · iOS hecho (compilado en el CI, no visto en un iPhone).

- **DESPLEGADO 04-12 02:25 México (claude-code, hilo Piloto) — Producción en `8932332a4` (solo código, sin migraciones nuevas).** Adam: «Sí, continúa, despliégalo completamente». Lleva las pantallas de motivos (web), la página nueva de /servicios y las rondas de diseño del sitio. CI verde en los 7 trabajos (`85a0bef1e`). `desplegar-cuando-libre.sh`: API_LISTO, WEB_LISTO, FIN; `/api/health/live` → `8932332a` (comprobado otra vez a las 03:15, 52 min arriba); app, sitio y /servicios 200; sin reinicios ni errores; disco 84 %. Imágenes anteriores en `:prev`. Apps móviles: el código va en main, no publicadas.

- **04-12 01:35 México (claude-code, hilo «Rediseñar la web pública de Nexara») — Capataz del sitio sin bloqueos (ronda 8, 390/1536, claro y oscuro: 27 → 18 → 9 → 3 → 2 → 1 → 0). Sin desplegar, sin migraciones.**
  - Esta tanda: /blog sin salto al cargar (resumen de las notas abierto en el teléfono; CLS 0.33 → fuera), nombres accesibles de cámaras del tablero, botón Buscar y tarjetas que voltean iguales a su texto visible, pestañas del tablero con su tamaño compensado, filo claro en fotos de tarjeta en tema oscuro, «Saltar al contenido» con respuesta al tocar.
  - Capataz (`C:/dev/scripts/capataz/lib/medidor.js`, fuera del repo): dentro de una animación ligada al scroll (`animation-timeline: view()`) «objetivo-chico-movil» y «objetivos-pegados» miden a tamaño real; caso en `prueba/limpia.html`. Otra sesión está metiendo reglas nuevas al capataz (antigenérico): su prueba falla por esas reglas, no por esta.
  - Quedan graves: canon de tamaños de letra (15–17), radios (6), controles 28 px en escritorio, 3 familias en /contacto (atribución del mapa), primarios en /contacto oscuro, huecos falsos por el hero fijo, simulador de cobertura en el teléfono (manijas 36–43 px), fotos del blog en oscuro.

- **04-12 00:46 México (claude-code, hilo Piloto) — `piloto.historial_deshacer` = `activo` en producción** por orden de Adam («ya quítalo de prueba… hazlo»). Producción `35a2a6a1` ya trae el arreglo de mayúsculas. Apagar: `UPDATE system_settings SET value='apagado' WHERE key='piloto.historial_deshacer'` (lo ya deshecho se queda).

- **04-12 ~01:45 México (claude-code, hilo «Revisar dónde quedó Nexara» → capataz de las apps) — Rondas del capataz sobre Android e iOS hasta 10/10. Adam (04-12): «De la app, intenta llegar a 10 de 10, ponte muy estricto… que el revisor te diga por qué le falta… acepto todo». Sin migraciones, sin desplegar, apps sin publicar.**
  - Ronda 1 (capturas iOS del CI en modo demo + 30 de Android en emulador con base local 55491 y `store_demo/serve`): iOS 4.9/10, Android 5.3/10. Informe `C:/dev/datos/capataz/nexara-apps/ronda1/INFORME.md`; sistema acordado `C:/dev/datos/capataz/nexara-apps/SISTEMA-APPS.md` (margen 16, radios 8/12/16/píldora, letra 12/13/15/17/22/28, un verde, texto semántico AA, 24 h México, componentes únicos, copy sin jerga).
  - Tokens: el exportador saca ahora `success|warning|danger|info|neutral-text` (`scripts/tokens/exportar-tokens.mjs`; spec de paridad en verde).
  - iOS `60cb59ca4` (154 archivos; CI y capturas verdes; 11 suites de pruebas nuevas). Android `c91b17517` (188 archivos; `ui/enterprise/NxDesign.kt` con NxCard, NxTopBar, NxBellButton, NxFilterChip, NxChipCarousel, NxSectionTitle, NxPullToRefreshBox; tema oscuro del sistema; 1,449 pruebas en verde). Onboarding de Android con `safeDrawing` («Omitir» quedaba bajo la barra de estado).
  - Para capturar Android: `C:/dev/temporal/pg-capataz-nexara/emu-ronda.ps1 -Salida <carpeta> [-SinInstalar]` (la app ya abierta y con sesión); la API local necesita `ALLOWED_HOSTS` con `10.0.2.2:3111` (ya en `api-local.ps1`) y el APK con `-PDEV_API_BASE_URL=http://10.0.2.2:3111/api`.
  - Para la API (anotado por los programadores, no tocado): `control/resumen.pendientes` mezcla ingeniería y dirección (pedir `audiencia`); semáforo de persona vs `semaforoIndice`; `cotizaciones/core` no dice si `total` lleva IVA; timeline con emojis y «p.m.»; jornadas abiertas desde octubre en la base local; no hay recuperación de contraseña.
  - No tocado: `MainActivity.kt` (cambio sin commit de otra sesión: permiso de notificaciones al entrar).
  - SIGUIENTE: ronda 2 en curso (revisores sobre `docs/ios-paridad` y `ronda2/android-claro`); corregir y repetir hasta 10; luego oscuro, horizontal y pantallas de detalle; publicar 1.5.2 solo con 10/10.

- **04-12 00:35 México (claude-code, hilo «Rediseñar la web pública de Nexara») — /servicios con los cinco servicios sobre la noche (render en cada marco; la mini interfaz flota encima) y rondas del capataz del sitio. En main, sin desplegar, sin migraciones.**
  - Capataz `sitio` (390/1536, claro y oscuro; ahora contra el `next start` de :3006 con `C:/dev/temporal/pg-capataz-nexara/web-build.ps1`, NUNCA `next dev` en apps/web: comparte `.next` y rompió el 3006 de otra sesión el 03-12 23:22): bloqueos 27 → 18 → 9 → 3 → 2.
  - Arreglos: campos de contacto con `--campo-borde` (3:1 en los dos temas); «Qué sigue» con superficie declarada; mapa: región en vez de img, pin con rol y sin robar el arrastre, lienzo fuera si falla, créditos separados; correo largo parte línea antes de «Copiar»; pestañas del tablero compensan su escala en el teléfono; el nombre del equipo que rota ya no pasa por invisible; pasos del Método sin opacidad ni filtro; `sizes` de fotos recortadas en blog y nosotros. Se commiteó también el subrayado de `.legal a` que otra ronda dejó sin guardar (el coordinador lo liberó).
  - Quedan: «NEXARA» sin contraste en /proyectos@390, CLS 0.33 en /blog@390 (no se reproduce en el navegador: probable cambio de letra), pestañas del tablero aún 32 px (revisar escala), canon de tamaños de letra/radios/controles, huecos falsos por el hero fijo en las capturas de 390, imágenes del blog en oscuro.
  - SIGUIENTE: ronda 7; luego `--anchos todos`, revisores por clase y enseñar a Adam. Script de ronda: `ronda.sh` en el scratchpad de la sesión (compila, levanta 3006 y audita con una config temporal solo `sitio`).

- **03-12 23:20 México (claude-code, hilo «Rediseñar la web pública de Nexara») — Portada y titular de Servicios con renders y fotos de campo (muestra v2 aprobada por Adam: «se ve mejor… continúa con todo»). En main, sin desplegar, sin migraciones.**
  - Nuevo `components/sitio/Escenas.tsx` + `escena.module.css`: `ServiciosEscena` (cinco servicios sobre la noche con un render por servicio; reemplaza el mosaico de baldosas), `GenteEscena` («En campo», mosaico de fotos del equipo y escenas de Higgsfield; reemplaza la galería «Trabajo real») y `PasosEscena` («Cómo trabajamos», 4 pasos). `HeroPagina` acepta `fondo` (escena a sangre con el texto a la izquierda): usado en /servicios con `render-sala-monitoreo`.
  - 18 webp nuevos en `public/fotos` (`render-*`, `campo-*-nexara`), registrados en `fotos.ts`. Origen, prompts y cómo rehacerlos: `C:/dev/datos/proyectos-claude/nexara/web-renders/LEEME.md` (`renders.py`, `a-sitio.py`).
  - Capataz del sitio (config temporal solo `sitio`, local :3007, 390/1536): ronda 1 27 bloqueos → ronda 2 18; lo de las secciones nuevas ya no sale salvo `imagen-se-funde` (corregido con marco encima, falta ronda). Arreglos de paso: «Saltar al contenido» con :active, `Cifra` sin aria-label prohibido, botón Buscar con nombre visible, enlaces del pie 44 px de ancho, pestañas del tablero 44 px táctil y 8 px de separación, título del puente con fondo declarado.
  - Quedan (preexistentes, del sitio): /contacto (lista «Qué sigue» medida sobre #5a5c61, campos con borde 1.23:1, mapa tapado, 3 familias), /servicios (cuerpo en la plantilla clara vieja: pasos al 45 % de opacidad, huecos, bloques invisibles), /blog (CLS 0.35, fotos estiradas), canon de tamaños de letra (16) y de controles. Otra sesión también toca el sitio (`paginas.module.css`): no se commiteó lo suyo.
  - SIGUIENTE: ronda 3; rehacer el cuerpo de /servicios con las escenas; luego contacto, blog, nosotros y proyectos; ronda con `--anchos todos` y revisores por clase; enseñar a Adam antes de desplegar. Higgsfield con el logo real espera que el Chrome de Adam vuelva a esta cuenta (la extensión no conecta).

- **04-12 ~02:30 México (claude-code, hilo «Avisos insistentes») — Motivos en Android (`37735b181`) e iOS (`af2824fc7`). Sin migraciones.**
  - Android: `data/api/MotivosAvisoApi.kt`, `data/console/MotivosAvisoRepository.kt`, `ui/console/screens/MotivosAviso.kt` (`MotivosAvisoRules`, `MotivoAvisoFranja` con `NxSheet`, `MotivosEquipoCard`), montados en `ConsoleAttendanceScreen` (bajo Mi jornada y, para jefes hoy, la bandeja). Prueba `MotivosAvisoRulesTest.kt`; `testDebugUnitTest` completo en verde. En el mismo commit, lo que pidió el hilo de diseño (ronda 3): `NxTabs` y `NxPeriodNavigator` en Asistencia (con «Elegir fecha» y «Hoy»), filtro con `AttendanceUx.coincide`, «Sin entrada» en vez de «Sin checada» (pruebas ajustadas) y campana de Inicio con `offset(x = 12.dp)`.
  - iOS: `Data/MotivosAvisoRepository.swift` (DTOs, `MotivosAvisoRules`, repositorio), `UI/Core/Asistencias/MotivosAvisoViews.swift` (`MotivoAvisoFranja`, `MotivosEquipoCard`), franja montada en `AsistenciasMiJornada.swift`; prueba `NexaraAppTests/MotivosAvisoRulesTests.swift`. Escrito sin Mac: lo compila el CI. FALTA montar `MotivosEquipoCard()` en `AsistenciasEquipo.swift` (esa vista la tenía abierta el hilo de diseño) y «Objetada · nota» en salidas de zona en las dos apps.
  - Paridad: Web hecho · API hecho · Android hecho (motivos y bandeja; zona pendiente) · iOS hecho a medias (franja sí; bandeja sin montar; zona pendiente).

- **04-12 ~01:30 México (claude-code, hilo «Avisos insistentes») — Pantallas web de motivos y revisión de zona (`b84533ac9`). Sin migraciones.** Adam dio su OK al despliegue conjunto en el hilo del Piloto, que desplegó main con la API de avisos (motivos sin pantalla en ese momento; se le avisó).
  - Web: `components/asistencias/MotivosAviso.tsx` (`DejarMotivo`, `MotivoDelDia` que elige «sin entrada»/«sin actividad» con `attendance/estado-jornada`, `MotivosEquipo` = bandeja del jefe que no se pinta sin pendientes). Montado en Asistencia (tarjeta «Mi jornada» y, para jefes, arriba de la lista) y en Mis actividades (`components/pizarra/MisActividadesView.tsx`, donde abre el push de «sin actividad»). Evidencias del equipo (`components/ops/EquipoEvidencias.tsx`): etiqueta «por revisar / aceptada / objetada» y Aceptar/Objetar en salidas de zona para quien revisa (la API exige jefe directo o dirección); `lib/activity-geofence.ts` `revisarSalidaDeZona`.
  - API: si la categoría pide quién autorizó y no se dice, queda el jefe directo (así el teléfono no necesita buscador de personas).
  - Pruebas: `MotivosAviso.spec.tsx` (5); vitest de asistencias, ops y pizarra en verde; tsc web 0. TRAMPA de vitest: `beforeEach(() => mock.mockReset())` devuelve el mock y vitest lo corre como limpieza; usar llaves.
  - Capataz: NO corrido sobre estas pantallas todavía.
  - Paridad: Web hecho · API hecho · Android pendiente · iOS pendiente. Motivo: otra sesión (rondas de diseño de las apps) tiene ~330 archivos sin guardar en `apps/mobile-native`, incluidas Asistencia, Inicio, ConsoleNavHost y CoreShellView; no se tocaron. Al liberarse: hoja de motivos en Mi jornada (Android `ConsoleAttendanceScreen`, iOS `AsistenciasMiJornada`), bandeja del jefe, y en salidas de zona mostrar «Objetada · nota» (hoy ya reabren «Justificar» porque leen `status`).

- **04-12 ~00:00 México (claude-code, mismo hilo) — El jefe acepta u objeta cada justificación de salida de zona (decisión 3 del 30-11; Adam la confirmó el 04-12: «Sí, acepto todo»). API + migración, SIN desplegar.**
  - Migración `20261204051500_geocerca_revision_justificacion`: solo `ADD COLUMN IF NOT EXISTS` (nulos) en `activity_geofence_alerts`: `revision` (pendiente|aceptada|objetada), `revisadoPorId`, `revisadoAt`, `notaRevision`.
  - `ActivityGeofenceService.justificar` deja `revision = pendiente`; `revisar()` nuevo (`POST /api/activity-evidence/:activityId/geocerca/alertas/:alertId/revision` `{ decision: 'aceptar'|'objetar', nota? }`): solo jefe directo o dirección (`puedeDecidir` de `attendance/motivos-aviso.ts`), nunca la misma persona, escritura condicional. Objetar pide nota, regresa `status` a ABIERTA (vuelve a exigirse el punto de inicio y las apps ya muestran «Justificar» con esa regla) y avisa a la persona (`notifyActivityOutOfZoneObjected`). El aviso al jefe de «justificó su salida» dice ahora que la acepta u objeta. `alertaDto` suma `revision`, `revisadaAt`, `notaRevision` (las apps viejas los ignoran).
  - Pruebas: 4 casos nuevos en `activity-geofence.service.spec.ts`. tsc 0; jest API 9,806 pasan, 1 falla conocida de Windows.
  - Paridad: API hecho · Web pendiente (botones Aceptar/Objetar y la etiqueta de revisión en `components/ops/EquipoEvidencias.tsx`; cambio de pantalla, va con la muestra) · Android e iOS pendientes (mostrar «Objetada · nota»; hoy ya reabren «Justificar» porque leen `status`).

- **DESPLEGADO 04-12 ~00:00 México (claude-code) — Producción en `35a2a6a18` con migraciones `20261204043000_motivos_aviso` y `20261204051500_geocerca_revision_justificacion`.** Adam: «ya tienes mi ok» (respuesta a «sale junto con los avisos insistentes cuando les des el OK»). CI verde en los 7 trabajos. Respaldo previo `/root/pre-migracion/nexara-20261204-avisos-geocerca.dump` (159 MB, validado). `deploy-migrar-sin-corte.sh`: MIGRADO, API_LISTO, WEB_LISTO, FIN; `/api/health/live` → `35a2a6a1`; app 200; `POST …/deshacer` sin sesión 401; contenedores sin reinicios ni errores; disco 84 %. Imágenes anteriores en `:prev`. Lleva los avisos insistentes (c4647950c) SIN sus pantallas de motivo: desde las 10:00 la gente recibe «sin actividad» a los 5 y 10 min y luego cada 10; el coordinador le preguntó a Adam si esperar las pantallas; si dice que sí, revertir solo c4647950c y desplegar antes de las 10:00. `piloto.historial_deshacer` sigue en `observar`: el modo automático negó el UPDATE a `activo`; Adam puede ponerlo en Parámetros del ERP (clave `piloto.historial_deshacer`, valor `activo`, categoría `piloto`) o dar permiso.

- **04-12 00:05 México (claude-code, hilo «Activar lo que falta del Piloto», 2.ª parte) — Limpieza de ruido en producción y botón «Deshacer» del Historial en la web. Código SIN desplegar (main lleva los avisos insistentes, que esperan el OK de Adam).** Adam (04-12): «los 1.47 millones de ruidos, sí, bórralos… libera todo lo que esté de más» y, de la muestra del botón, «está bien todo, profesionalízalo más y súbelo»; «Integra no lo toques ahorita, ni siquiera me hables de eso». Producción: respaldo completo validado `/root/pre-migracion/nexara-20261204-antes-limpieza-ruido.dump` (209 MB); en transacción con LOCK + copiar lo que queda + TRUNCATE + reinsertar (`/root/limpieza-ruido-20261204.sql`, log `.log`): `integra_push_events` 1,495,875 → 22,605 (fuera detecciones de rostro/campo sin foto ni persona) y `audit_logs` 4,261,910 → 140,288 (fuera UPSERT de ProductCT e Integra*, CREATE/UPDATE de IntegraSyncRun/IntegraSite y el latido UserSession UPDATE; las 71 filas EXP intactas). Base 1.97 GB → 388 MB; disco 84 % → 82 %; API sana. Borrar `/root/nx-horarios-pago-20261125` y `/root/nx-web-luis-20261125` (276 MB, copias viejas de código) lo negó el modo automático: queda para Adam. Web: `Historial.tsx` ofrece «Deshacer» en cambios de personas de Activity/OperationalProject/VehicleAsset; `ConfirmDialog` con `detalle` enseña qué vuelve a como estaba; el mensaje de la API sale junto a la entrada (info en observar, aviso en 409/410, error en 422); 404 «todavía no está disponible» esconde los botones; entrada deshecha dice quién y a qué hora. `expediente-api.ts`: `deshacerEntrada`, `ErrorDeshacer`, `puedeOfrecerDeshacer`, `deshaceId`/`deshechaPorId`. Pruebas web 141 en verde (16 nuevas), tsc 0. API: probado contra la API local (3121, base 55491) con interruptor en activo: deshacer una prioridad devolvía 409 `DESHACER_INCOMPLETO` aunque sí la devolvía (el servicio guarda «MEDIA» y el historial dice «Media»). Arreglado en `camposSinDevolver` (mismas mayúsculas/espacios cuentan como devuelto) con su prueba; jest de `src/deshacer` 144 en verde, tsc 0. NO subir `piloto.historial_deshacer` a activo en producción antes de desplegar este arreglo. Android: solo capa de datos (`ExpedienteApi.deshacer`, `DeshacerEntradaDto`, `deshaceId`/`deshechaPorId` en DTO y modelo, `ExpedienteRepository.deshacer`). Falta el botón y la hoja en `HistorialScreen.kt` y todo iOS (`HistorialView.swift`): esos archivos los tiene sin commit el hilo de rondas de diseño de apps; esperar su commit. Trampa: un `next dev` en apps/web escribe en la misma `.next` que el `next start` del capataz (3006); no levantarlo ahí. Paridad: Web hecho · API hecho (arreglo) · Android pendiente (pantalla) · iOS pendiente (todo).

- **03-12 23:15 México (claude-code, hilo «Activar lo que falta del Piloto») — Interruptores en producción con el sí de Adam (03-12: «continúa con todo… acepto todo»). Sin despliegue ni migración.** `piloto.historial_tabla` observar → **activo** (comparación 7.3.1 en 0/0: 71 filas en cada lado; copia de ida 0 filas antes y 2 min después). `piloto.historial_deshacer` → **observar** (fila 20). `reglas.idempotencia_evidencia.modo` y `reglas.idempotencia_comida.modo` → **activa** (filas 21-22; 238 evaluadas/25 repetidas y 1/0). Nuevos en el repo: `apps/api/scripts/copiar-historial-exp.sql` y `devolver-historial-exp.sql` (las copias de 7.3.1 listas para psql) y la prueba `copiar-historial-archivos.spec.ts` que los ata a las constantes. Integra: Traefik del servidor igual al repo; `integra-recablear-equipos.cjs` en SIMULACIÓN: 14 equipos leídos, los 14 avisan a `integra.` (muerto) y cambiarían una ranura cada uno; no se escribió nada (escribir pide alguien en la oficina; primero un equipo con `--ip=`). Muestra del botón «Deshacer» (web y teléfono, claro/oscuro, 390/1536): `C:/dev/datos/proyectos-claude/nexara/deshacer-historial-2026-12-03/muestra.html`, espera visto bueno. NO hecho y por qué: `Activity.updatedAt` (otra sesión edita `schema.prisma` y desplegar main arrastraría los avisos insistentes, que su hilo marcó NO DESPLEGAR); bloque B (sin código que lo use; su LOTE.md recomienda crearlo al construirlo); limpieza de ruido (medida: `integra_push_events` 988 MB, 1.47 M detecciones sin foto ni persona; `audit_logs` 797 MB, 4.09 M UPSERT de ProductCT e Integra*; espera el sí de Adam). Vuelta atrás: `UPDATE system_settings SET value='observar'` para el historial + `devolver-historial-exp.sql` dos veces; borrar filas 20-22 para lo demás.

- **03-12 ~22:45 México (claude-code, hilo «Avisos insistentes por falta de actividad o entrada») — Motivos válidos y más insistencia. API + migración, SIN desplegar.** Pedido de Adam (vía el proyecto): presionar con insistencia a quien está en horario sin entrada o sin actividad hasta que registre una justificación válida; «ahorita lo agrego» o «se me olvidó» no cuentan. Diseño completo: `docs/AVISOS-INSISTENTES.md`.
  - Tabla nueva `motivos_aviso` (migración `20261204043000_motivos_aviso`: solo CREATE TABLE IF NOT EXISTS, sin llaves foráneas; `MotivoAviso` en `tenant-models.ts`). Reglas puras en `attendance/motivos-aviso.ts` (lista cerrada, rechazo de excusas y relleno, quién autorizó, pausa por categoría, tope 3/día); servicio y rutas en `attendance/motivos-aviso.{service,controller}.ts`; renglones en `url-matrix.ts` para jefes que no checan.
  - Jefe directo (o dirección) acepta u objeta; objetar pide nota y devuelve los avisos. No es falta justificada para nómina (sigue siendo solo de Christian).
  - `recordatorio-entrada`: un motivo pendiente/aceptado calla el día; aviso al jefe directo a los 30 min sin entrada ni motivo (una vez al día). Texto del push: «…hasta que la registres o dejes un motivo válido.»
  - `recordatorios-jornada`: «sin actividad» pasa de 10/20/40 min con tope 6 a 5/10 y cada 10 min, tope 60 (ajuste del mismo día con el mensaje directo de Adam: «en cuanto entran… muele y muele»); motivo vigente lo calla; desde el 4.º aviso de la racha, aviso al jefe (una vez por racha).
  - Pruebas: `motivos-aviso.spec.ts` (nueva), casos nuevos en `recordatorio-entrada.spec.ts` y `recordatorios-jornada.spec.ts` (los de 10/20/40 y tope 6 se reescribieron a la regla nueva). tsc API 0; jest API 9,801 pasan, 1 falla conocida de Windows (`vence-al-terminar-su-dia`). La migración no se corrió contra un Postgres desechable (es un CREATE TABLE simple).
  - Muestra de pantallas (botón «Hoy no entro: dejar motivo», hoja de motivos y bandeja del jefe): `C:/dev/datos/proyectos-claude/nexara/motivos-aviso/muestra.html` y capturas. Espera el sí de Adam.
  - NO DESPLEGAR solo la API: los textos ya invitan a dejar motivo y aún no hay pantalla para hacerlo. Desplegar junto con las pantallas y con el OK de Adam (lleva migración).
  - Paridad: API hecho · Web pendiente (bandeja del jefe y hoja de motivos, tras la muestra) · Android pendiente (igual) · iOS pendiente (igual).

- **02/03-12 México (claude-code, hilo «capataz NEXARA») — Capataz de diseño sobre /erp, login y sitio + homologación de apps. Sin migraciones. Adam (03-12): «sube todo ya… despliega a ver cómo se va viendo» (excepción suya a la regla de 10/10).**
  - Config: `capataz.config.json` con grupos `erp` (22 rutas, con aviso de notificaciones pospuesto), `erp-primera-vez`, `acceso` (/login), `sitio` (7 rutas, cookies ya aceptadas) y `sitio-primera-visita`. Entorno local para auditar en `C:\dev\temporal\pg-capataz-nexara\` (base desechable 55491, API 3111, web 3006; `todo.ps1 -Nombre rondaN`); memoria `nexara-capataz-ronda-2026-12-02`.
  - Rondas rápidas (390/1536, claro y oscuro): ERP de 818 bloqueos a 1 (calificación 2.5; quedan graves de canon: letra 12–13 px, tamaños de letra, 2 primarios con el «Nuevo» de la barra); primera vez 8; login 8.7; sitio 0 (fotos estiradas/fundidas, bloque de contacto). Falta la ronda con la matriz completa.
  - Web: piso táctil de 44 px y 8 px entre objetivos en paneles y sitio (`globals.scss`, `sitio.module.css`); verde de marca en oscuro #168570 (4.6:1); texto de marca, error y aviso con `--ui-*-text`; `--ui-field-border` (3:1) en campos; letra mínima 11 px (12 en el sitio) y sin medios píxeles; tokens de texto +1 en teléfono; `AvisoPermiso` (pila compacta para notificaciones y micrófono, reserva espacio y sube las barras pegadas con `--nx-avisos-alto`); menú del ERP a pantalla completa en teléfono; matriz de permisos con `contain: inline-size`; Aprobaciones sin salto; chat con h1 y etiquetas; rediseño del abanico de retratos y de las puertas de industrias (aprobado por Adam); cámaras del tablero dentro de su botón; cookies: reserva espacio, 44 px y texto corto en teléfono.
  - Apps: un solo juego de tokens `shared/design-tokens.json` → `NxTokens.kt` / `NxTokens.swift` (`node scripts/tokens/exportar-tokens.mjs`; `apps/web/lib/design-tokens.spec.ts` falla si se desvían); NxColors/NxPalette/NxBrand leen los tokens; nombres «Desempeño» y «Nómina» como en la web; login de Android e iOS con el verde y los textos de la web (antes azul).
  - API: avisos de ticket de viático abren `/erp/finance/viatics?highlight=<viático>` (prueba en `gestion-viaticos.service.spec.ts`).
  - Capataz (`C:\dev\scripts\capataz`, fuera del repo): `grupos`, `inicio`, `sesion --usuario` y 17 falsos positivos corregidos con su prueba; ver su README.
  - Paridad: Web hecho · API hecho (viáticos) · Android hecho en código y pruebas (capturas del emulador pendientes; el emulador no arrancó estable) · iOS hecho en código, sin compilar en Windows (lo compila el CI).

- **30-11 12:55 México (claude-code) — Producción en `bb3933bc9` (solo código, sin migraciones; con el sí de Adam del 30-11).** Lleva A1, A2 y las decisiones de RH y zona. CI verde en los 7 trabajos. Despliegue: API_LISTO, WEB_LISTO, FIN; `/api/health/live` → `bb3933bc`; app 200; `reuniones/acuerdos/vencidos` 401 sin sesión; contenedores sin reinicios ni errores en 10 min; disco 82 %. Imágenes anteriores en `:prev`. Muestra de la lista de Actividades (B1, decisión 7) en `C:/dev/datos/proyectos-claude/nexara/modulos-2026-11/muestra-lista-actividades/` (HTML y capturas 1536/390, claro, oscuro, cargando, vacío y error): espera el visto bueno de Adam antes de construir `/erp/actividades` en web, Android e iOS.
- **30-11 13:45 México (claude-code) — Decisiones de Adam del 30-11 aplicadas en la API (memoria `nexara-decisiones-modulos-2026-11-30`; Adam: «haz lo que me recomiendes»). Sin migraciones.** (1) `esDireccion` en `me/equipo-alcance.ts` = `esDeTodaLaEmpresa` sin RH (super admin siempre sí); lo usan `overtime-approvals.exigirSuperior`, `meetings/visibilidad.veReunion` y la segunda puerta `me/horas-extra.decidir` (RH solo decide la extra de su gente). RH sigue viendo métricas y nómina de todos (`esDeTodaLaEmpresa` intacto). (2) Geocerca: `evaluarPunto` salta los tipos que no exigen misma ubicación (Comercial, Entrega, Recolección, Compra), y el aviso de salida de zona va a la persona, su jefe directo y los `dir_operaciones` activos (antes: supervisores, revisores de comida, responsable, creador y encargados). Pruebas: `me/rh-no-es-direccion.spec.ts`, caso nuevo en `activity-geofence.service.spec.ts`. Pendiente de las decisiones: resumen diario de zona para Christian; estado «aceptada/objetada» de la justificación (migración); lista de verificación de revisión, cliente/proyecto en tareas de campo y lista de actividades (piden muestra); suplente de Luis (sin respuesta). Paridad: API hecho; web, Android e iOS no aplica (sin cambio de pantalla; un 403 lo enseñan tal cual).
- **30-11 13:10 México (claude-code) — A2, tres candados más. Sin desplegar, sin migraciones.** (1) Reuniones 1: `GET reuniones/acuerdos/vencidos` filtra con `veReunion` como `lessons` (antes salían acuerdos de juntas de solo dirección). (2) Dinero 2: `PATCH /viatics/:id` responde 400 si el viático está Aprobado o Pagado. (3) Dinero 4: `DELETE /expenses/:id` responde 400 si el gasto está pagado (normalizado: Pagado, PAGADO, paid). Prueba nueva `common/candados-dinero.spec.ts`; `viaticos.expediente.spec.ts` edita ahora en Pendiente. tsc 0; suite 9,780 pasan, la misma falla ajena de Windows (`vence-al-terminar-su-dia`). Sin prueba propia del filtro de reuniones (usa el mismo `veReunion` ya probado). Paridad: API hecho; web, Android e iOS no aplica (la web solo ofrecía editar en Pendiente; las apps no llaman estas rutas). Siguen esperando a Adam: asistencia 2, reuniones 2 y dinero 6 (si RH decide/ve como dirección) y asistencia 3 (si una extra decidida se puede volver a decidir).
- **30-11 12:30 México (claude-code, proyecto Nexara de la cuenta anterior de claude.ai) — Plan de módulos: auditorías unidas, A1 de Actividades y primer candado de A2. Sin desplegar, sin migraciones.** Adam: «continúa con todo y ve cómo unir su trabajo con el tuyo; documenta». Lo de la cuenta nueva (24-29-11) se leyó de la bitácora y este RELEVO; memoria `nexara-proyecto-cuenta-anterior-retomar`.
  - Vigilante del Piloto (solo lectura, 12:01): `piloto_hallazgos` 5 abiertos (R12 jornada 123, R2 y R3 actividad 103, R36 usuario 60, R8 actividad 95; corridas 23:09 y 07:40); `regla_nueva_conteos` 3 filas (edición simultánea 60/0, idempotencia de evidencia 14 con 1 choque, folios 22/0); historial en observar 11 filas, comparación 0/0.
  - Ola 0: los 6 informes y su encargo, en `docs/modulos-auditoria/`; `docs/MODULOS-PLAN.md` §5 con paquetes A0-A3, B1-B2.
  - A1 (Actividades, informe filas 2, 3 y 6): la persona de una actividad viaja con `PERSONA_ACTIVIDAD` (sin IP, intentos, bloqueo, MFA, módulos ni contrato) y en los portales de clientes y sucursales con `PERSONA_PORTAL` (nombre, puesto, foto); `activity-evidence/:id/approve|reject` responden 410 (nadie los llamaba; aprobaban sin cadena); Excel de actividades sin corte en 200 (tope 5,000 con aviso en el subtítulo); PDF de actividades con totales de todo el filtro por `groupBy` y nota cuando la tabla lista menos.
  - A2, primer candado (asistencia fila 1): `POST /me/kpis/horarios` ya no deja escribirse el propio horario (misma regla que `puedeProgramarHorario`).
  - Pruebas: `persona-actividad.spec.ts`, `me/horario-no-a-si-mismo.spec.ts`; tsc API 0; suite completa 9,775 pasan y 1 falla ajena: `common/time/vence-al-terminar-su-dia.spec.ts` marca `crm-activities` y `activity-feed` solo en Windows (la lista de exentos usa `/` y la ruta trae `\`; en el CI de Linux pasa).
  - Paridad: API hecho · Web no aplica (sin cambio de pantalla; el mensaje del 403 de horario lo enseña la web tal cual) · Android e iOS no aplica (solo leen id, nombre, avatarUrl y managerId; no llaman las rutas cerradas).
  - SIGUIENTE: resto de A2 (asistencia 2 y reuniones 2 piden decidir si RH ve/decide como dirección; reuniones 1, dinero 2 y 4 son del agente), A3, y llevar a Adam las 7 decisiones de Actividades (informe §10). Desplegar A1 + A2 pide su sí.
- **29-11 23:55 México (claude-code) — Web pública: muestra de secciones con renders locales, sin tocar código.** Adam: solo el Hero se ve impresionante; pidió renders con la técnica del estudio de videos. Hice 12 renders con ComfyUI + Z-Image Turbo (`C:/dev/tools/genera.py`, 0 créditos) en el lenguaje del Hero (azul noche, luz de borde con el color de cada servicio) y una muestra HTML: titular de /servicios y sección de servicios de la portada en oscuro. Todo en `C:/dev/datos/proyectos-claude/nexara/web-renders/` (leer `LEEME.md`). SIGUIENTE: esperar el sí o ajustes de Adam; luego renders del resto de páginas y llevarlos a `apps/web/components/sitio` en main, sin desplegar hasta su OK.

- **29-11 23:25 México (claude-code) — Centro de control en el menú de la web (`696a20c77`) y producción en `696a20c77`.** Pedido de Adam: «ni si quiera está en el sidebar». Módulo `erp-control`, grupo «Plataforma», solo super admin (en Nexara: Christian, Adam, Getzemani y la cuenta de pruebas de Claudia); `shouldShowModuleInSidebar` lo niega a todos los demás antes de mirar el rol. `role-modules.spec.ts` lo fija. tsc web 0; vitest web 2,908/2,908. Desplegado solo código: API_LISTO, WEB_LISTO, FIN; `/api/health/live` → `696a20c7`; `/erp/control` 200; el paquete web trae `erp-control`. Adam corrigió también que Nexara es UNA sola empresa (memoria `nexara-una-sola-empresa`). SIGUIENTE: auditoría de módulos por perfil (web, Android, iOS) y lista para Adam; luego Vehículos según la maqueta (hilo «Profesionalizar módulos por perfil y apps», parado desde el 21-11 esperando su visto bueno).

- **29-11 22:10 México (claude-code) — Producción corre `a0a303cd4` (despliegue solo de código desde `3ed285366`, sin cambios en `apps/api/prisma`).** Sección 3.7 opción A: API_LISTO, WEB_LISTO, FIN. `/api/health/live` → `a0a303cd`; `https://app.nexara.com.mx/` 200; `nexara-api` y `nexara-web` sin reinicios; logs de 15 min solo con avisos 4xx de clientes (secciones CMS `seo_*` sin publicar, ruido previo), ningún 5xx. «Cargando tu sesión…» vista en navegador sin sesión: tarjeta centrada. Imágenes anteriores en `:prev`.

- **29-11 ~22:30 México (claude-code) — Centro de control, tercera parte: Android e iOS de solo lectura (`2bb3ba249`), y API + web en producción. Sin migraciones; en solitario.**
  - Producción: `a0a303cd4`, desplegado por la sesión de «Cargando tu sesión…» (publicó `main` completo, lo mío iba dentro). Comprobado: `/api/control/resumen` 401 sin sesión, `/erp/control` abre, logs sin errores nuevos.
  - Android: `data/api/ControlApi.kt`, `data/console/ControlRepository.kt`, `ui/console/control/{ControlRules,ControlViewModel,ControlScreen}.kt`; módulo `CoreExtraModule.CONTROL` (clave `erp-control`, grupo Gobierno, ruta `console/control`) solo para super admin (`CoreMenu.extraModulesFor` lo quita a los demás). Pruebas `ControlRulesTest.kt` (9) + `CoreMenuTest`; suite completa `testDebugUnitTest` y `assembleDebug` en verde.
  - iOS: `Data/ControlRepository.swift`, `UI/Core/Control/{ControlRules,ControlView}.swift`, `.control` en `CoreNavigation.swift` (fuera por `permitePorRol`, también del modo demo) y `CoreExtraDestination.swift`; pruebas `NexaraAppTests/ControlRulesTests.swift` (9). Escrito sin Mac: lo compila el CI.
  - Solo lectura a propósito: los cambios (funciones, reglas, botón rojo) se hacen en la web; el botón del pie la abre.
  - CI de `416918f77` (incluye `2bb3ba249`) todo en verde: iOS compila y corre 39 pruebas, 0 fallas (las 9 de `ControlRulesTests` incluidas). Con eso el trabajo «iOS · pruebas unitarias» pasó a obligatorio (sin `continue-on-error` en `ci.yml`).
  - SIGUIENTE PASO EXACTO: (1) Enseñar a Adam `/erp/control` con datos reales. (3) Menú web «solo plataforma». (4) 30-11 tras 07:40: `piloto_hallazgos`, `regla_nueva_conteos`, historial observar 0/0 (manual, sección 7).
  - Paridad: Web hecho · API hecho · Android hecho (sin publicar) · iOS hecho, compilado y probado en el CI (sin publicar).

- **29-11 ~22:00 México (claude-code, sesión en la nube) — Pantalla «Cargando tu sesión…» rediseñada y centrada en la ventana. Solo web; sin migraciones.**
  - Causa del descentrado (captura de Adam, Chrome a 1917 px: el texto quedaba en x≈1125 en vez de ≈958): el estado sin sesión se dibujaba DENTRO de la rejilla del shell (`grid-template-columns: var(--shell-sidebar-w) 1fr`), así que se centraba en la columna de la derecha y quedaba corrido el ancho de la barra lateral (264 px), que en ese estado no existe. Lo mismo le pasaba a «Tu cuenta todavía no tiene un rol».
  - Arreglo: clase `.shellState` en `AppShell.module.scss` (una sola columna, `100dvh`, márgenes con `safe-area-inset`) puesta en los dos estados sin menú de `AppShell.tsx`. Pieza nueva `components/app-shell/SessionLoadingScreen.tsx`: tarjeta con el logo dentro de un aro que gira en el color del panel (`--panel-accent`), título, nombre del panel (ya no dice «NEXARA · NEXARA Core»: `sessionLoadingCaption`) y barra de progreso indeterminada. A los 10 s (`SESSION_SLOW_MS`) aparece «Está tardando más de lo normal. Revisa tu conexión.» con «Reintentar» (recarga la página). No cambia la lógica de sesión. En teléfono (≤480 px) sin tarjeta; `prefers-reduced-motion` apaga las animaciones. Solo tokens `--ui-*`.
  - Vista de verdad: SCSS compilado con sass suelto y Playwright a 1917×1040, 820×1180, 390×844 y 1440×900, claro y oscuro: la tarjeta queda centrada al píxel en las cuatro (centro medido = mitad de la ventana).
  - Pruebas: `SessionLoadingScreen.spec.tsx` (4).
  - Paridad: Web hecho · API no aplica (sin regla de negocio) · Android no aplica (arranca con el splash nativo de `installSplashScreen()`, que centra el sistema; no hay pantalla equivalente) · iOS no aplica (igual, `UILaunchScreen`).

- **29-11 ~22:00 México (claude-code) — Centro de control, segunda parte: la pantalla web `/erp/control`. Sin migraciones; hecho en solitario (sin flujo de agentes).**
  - Archivos: `apps/web/app/(panels)/erp/control/page.tsx`, `control.module.css` (solo tokens `--ui-*`, comprobados contra `app/ui-tokens.scss`), `page.spec.tsx` (14 pruebas), `apps/web/lib/control-api.ts` y su spec (22). Detalle en `docs/PILOTO.md` 7.16.
  - Vista de verdad: un arnés con esbuild dibuja la página real con datos de muestra (sin `next dev`, que en esta laptop tarda minutos): 1536 y 390 px, claro y oscuro, sin desbordes ni errores de consola. Capturas y arnés en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/centro-de-control/`. TRAMPA del arnés: `lib/api-base.ts` lee `process.env`; en el navegador sin Next hay que definir `window.process`.
  - NO está en el menú: se abre por enlace (solo super administrador). Ver 7.16 para el porqué.
  - De paso, corrección: `proyectos/_componentes/CompletarFicha.tsx` ya no pisa lo que la persona escribe cuando el proyecto se refresca (solo reemplaza si el formulario no se tocó; «Ver lo nuevo» sí reemplaza). Lo destapó el CI: `edicion-simultanea.spec.tsx` falló una vez por esa carrera en 943c4c59b.
  - Verificado: tsc web 0; vitest web completo 2,902/2,902. Paridad: Web hecho · API hecho · Android pendiente · iOS pendiente.

- **29-11 ~21:30 México (claude-code) — Centro de control, primera parte: la API. Solo API; sin migraciones; hecho SIN flujo de agentes (el modo de varios agentes se apagó en la sesión; ver manual, sección 3.2).**
  - `GET /api/control/resumen` (`common/control/control.service.ts`, `control.module.ts`): junta en una respuesta seis bloques, cada uno `{ ok: true, datos }` o `{ ok: false, error }`: `hallazgos` (= `/api/vigilante/reglas`), `reglas` (= `/api/reglas-nuevas/resumen`), `escalacion` (= `/api/escalacion/resumen`), `salud` (= `/api/health/integraciones`), `funciones` (los 15 interruptores con su posición de hoy y `botonRojo`) y `pendientes` («pide tu sí»). NO calcula ni decide: cada bloque es el resumen de su dueño, pedido con `ModuleRef`. NO escribe: mover un interruptor sigue siendo `PUT /api/settings`. Cada bloque corre aparte con tope de 15 s; uno caído no tumba a los demás y su error va al log, no a la respuesta. Solo super administrador (consola + `esSuperAdmin`); renglón en `url-matrix.ts` junto al de escalación.
  - Dos listas escritas a mano: `common/control/funciones-piloto.ts` (catálogo de textos de las 15 funciones; `funciones-piloto.spec.ts` LEE EL CÓDIGO y falla si un valor de fábrica no coincide con el de su dueño o si aparece un interruptor de tres posiciones que no está en el catálogo) y `common/control/decisiones-pendientes.ts` (lo que espera la decisión de Adam; la misma lista de `docs/PILOTO.md` 10.1 y del manual, sección 8: al resolver una se quita de los tres lados).
  - Verificado: tsc exit 0; jest API completo 9,772 pasan (única falla: `vence-al-terminar-su-dia`, la conocida de Windows); `arranque-di.spec.ts` arma el AppModule con el módulo nuevo. NO verificado: una petición real con sesión de super administrador (los agentes no tienen esa sesión).
  - FALTA (siguiente paso, en este orden): (1) la pantalla `/erp/control` en la web, copiando la muestra aprobada (`C:/dev/datos/proyectos-claude/nexara/ola2-historial/centro-de-control/centro-de-control-muestra.html`: estructura, textos, estados y el «reloj de jornada») con piezas y tokens del ERP; las acciones de la pantalla (subir o bajar una función, activar una regla, botón rojo) llaman a `PUT /api/settings`; (2) Android e iOS; (3) enseñarle a Adam la pantalla real.
  - Paridad: Web pendiente (pantalla) · API hecho · Android pendiente · iOS pendiente.

- **29-11 ~20:25 México (claude-code) — DESPLEGADO: producción corre 3ed285366 (API y web), sin corte y sin migraciones (0 archivos de prisma cambiados desde 4074e616e).** CI de GitHub completo en verde antes de lanzar, incluido el trabajo nuevo «iOS · pruebas unitarias»: 30 pruebas, 0 fallas, en su primera corrida (corrida 46338017705). Verificado: `/api/health/live` → `version 3ed28536`; web 200; arranque sin errores ni reinicios; la ruta de deshacer quedó registrada y pide sesión (401). Se escribió `reglas.folios_contador_actividad.desde` = 2026-11-29 (fila 19 de `system_settings`): las seis reglas cuentan desde hoy. A las 20:25 (domingo) `regla_nueva_conteos`, `piloto_hallazgos`, `historial_registros` e `idempotency_keys` seguían en 0 filas: no hubo tráfico; COMPROBAR el 30-11 después de las 07:40. Vuelta atrás: `nexara-api:prev` y `nexara-web:prev` son las de 4074e616e. `docs/PILOTO.md` y `docs/PILOTO-MANUAL-DE-TRABAJO.md` quedaron al día. Las apps NO se publicaron. SIGUE: construir el Centro de control según la muestra aprobada (manual, sección 8).

- **29-11 ~20:00 México (claude-code) — Quinta tanda: seis piezas, cada una con programador de archivos exclusivos, revisor independiente, corrección y segunda mirada. API, web e iOS (pruebas); sin migraciones.** Informe: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/olas-2-4-quinta-tanda-2026-11-29.json`; guion: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/flujos/nexara-quinta-tanda-wf_58905e97-039.js`. `docs/PILOTO.md` integrada y verificada contra el código en esta misma tanda.
  - Deshacer desde el historial (solo API; el botón espera acordar lo visual con Adam): `POST /api/expediente/:tipo/:id/entradas/:entradaId/deshacer` `{ motivo? }`, tras `piloto.historial_deshacer` (sin fila = apagado → 404 sin leer nada; observar revisa todo y contesta 409 `DESHACER_EN_OBSERVAR`; activo lo hace). Devuelve los campos de UNA entrada de clase «cambio» a su valor «antes» pasando por el MISMO servicio de edición de la pantalla (`ActivitiesService.update`, `ProyectosProfesionalService.actualizar`, `VehiclesService.updateAsset`, pedidos con `ModuleRef`), y deja una entrada nueva con el vínculo (`revierteId`). Lista blanca en código (`deshacer/deshacer-historial-reglas.ts`): Activity, OperationalProject y VehicleAsset, solo campos seguidos; nunca lista roja. Solo si el valor de hoy sigue siendo el «después» (409 `YA_CAMBIO_DESPUES`); quién puede = quien edita, con la regla del deshacer de 5 s; idempotente con candado por registro; las notas no se deshacen. Límite: un cambio de DÍA de una actividad no se puede deshacer (422 `DESHACER_CAMBIO_DE_DIA`) porque `fechaInicio` no es campo seguido. El GET del historial suma `deshaceId` y `deshechaPorId` opcionales. DEUDA: las copias del historial (`copiar-historial.ts`) no traducen `revierteId`.
  - Folios (regla en aprendizaje `folios_contador_actividad`, ya en `REGLAS`): `common/folios/` da el folio AN de la actividad con un contador atómico sobre `folio_counters`; en aprendizaje calcula los dos caminos, usa el de HOY («el mayor + 1») y cuenta cuándo habrían diferido; activa usa el contador. Medido en producción: AN sin huecos ni repetidos; cotizaciones con 4 consecutivos quemados de 99. Se corrigió además la siembra de `FolioService` (una expresión regular dentro de una plantilla). Los folios ya emitidos no se renumeran; lo fiscal no se toca. Ojo: con la regla ACTIVA, `choques` = `aplicadas` = `evaluadas` por diseño de `decidirRegla`; ahí se mira el log, no `choques`.
  - Idempotencia (`piloto.idempotencia`, sigue en observar): en activo, la misma clave con un cuerpo DISTINTO ya no responde 409: se procesa como petición normal y se cuenta (`cuerposDistintos`). Motivo: las apps descartan como definitivo un 400, 403, 404, 409, 410 o 422, y una checada reenviada con otro cuerpo se habría perdido. `respuestas-seguras-para-apps.spec.ts` lee las listas de códigos de Android y de iOS y falla a propósito si cambian. Hueco que sigue (documentado): las apps solo mandan la clave al REENVIAR desde la cola. Antes de pasar a activo: leer un día hábil de `cuerpos_distintos` por ruta.
  - Web: la nota del historial manda `Idempotency-Key` por intento (misma clave al reintentar, nueva al cambiar el texto o al guardarse). Sin interruptor; nada cambia a la vista.
  - iOS: trabajo NUEVO del CI «iOS · pruebas unitarias» (`apps/mobile-native/ios/project-tests.yml`, `scripts/elegir-simulador.py`, `scripts/resumen-pruebas.py`), con `continue-on-error: true` en esta primera vuelta: no bloquea. Corre las 30 pruebas de `NexaraAppTests/`, que nunca se habían compilado. Tras el push: `gh run view <id> --log-failed`; con 30 en verde dos veces seguidas, quitar `continue-on-error`.
  - Endurecer: `PUT /api/smart-quote/rules` con DTO (`ReglaComercialDto`, rangos 0 a 100); `TIPOS_REGISTRO.ServiceClient.ruta = null` (el id del cliente de operación no abría la ficha del padrón); un comentario viejo corregido.
  - Verificado: tsc API y web exit 0; jest API completo 9,744 pasan (falla real única: `vence-al-terminar-su-dia`, la conocida de Windows; `buzon-sat-excel` e `interceptores-subida` fallaron por tiempo con la máquina cargada y pasan solas); vitest web 2,866/2,866. Cada pieza de API se probó además contra Postgres 17 desechable. NO verificado: nada en navegador ni en teléfono; las pruebas de iOS las dirá el CI.
  - Para encender (decide Adam): `piloto.historial_deshacer` en observar, probar con la empresa Demo y luego activo; `folios_contador_actividad` se queda 7 días en aprendizaje (ponerle `reglas.folios_contador_actividad.desde` al desplegar).
  - Paridad: Web hecho (nota con clave) y pendiente (botón de deshacer) · API hecho · Android pendiente (botón de deshacer, cuando se acuerde) · iOS pendiente (igual; pruebas en el CI).

- **29-11 ~18:15 México (claude-code) — Manual de trabajo de Piloto: `docs/PILOTO-MANUAL-DE-TRABAJO.md`.** Adam pidió (17:55) que otra sesión pueda leer la documentación, entender exactamente qué se está haciendo y replicarlo. El manual trae: orden de lectura para una sesión nueva, los tres principios, las reglas de Adam, el método de una tanda paso a paso (elegir piezas con archivos exclusivos, flujo construir → revisar → corregir → confirmar, integrar, verificar, commit, CI, desplegar con y sin migración, comprobar, documentar) con los comandos exactos, cómo se prende un interruptor por SQL, las trampas del método, el estado de hoy, lo que sigue en orden, lo que espera decisión de Adam y sus decisiones con sus palabras. Los guiones de los flujos de agentes quedaron copiados en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/flujos/` (antes solo vivían en la carpeta de la sesión). Se mantiene al cerrar cada tanda (secciones 7, 8 y 9).

- **29-11 ~17:50 México (claude-code) — INTERRUPTORES PRENDIDOS EN PRODUCCIÓN con el sí de Adam (17:43, «Continúa con todo porfa», tras preguntarle si prendía los recomendados).** Filas nuevas en `system_settings` (ids 11 a 18, puestas con SQL en una transacción; `ON CONFLICT (key) DO NOTHING`): `piloto.reglas_conteos` = activo, `piloto.vigilante_hallazgos` = activo, `piloto.historial_tabla` = observar, y `reglas.<clave>.desde` = 2026-11-29 para `idempotencia_evidencia`, `idempotencia_comida`, `idempotencia_checada`, `edicion_simultanea` y `recordatorio_cierre`. Ninguna regla cambió de modo (siguen en aprendizaje: `desde` solo sirve para saber cuándo hay datos suficientes). API sana y sin errores tras el cambio. COMPROBAR el 30-11 después de las 07:40: `select count(*) from piloto_hallazgos` (se esperan unas 5 filas), `regla_nueva_conteos` con filas en cuanto haya tráfico, y la comparación de observar del historial en 0/0 (`docs/PILOTO.md` 7.3.1). Para apagar: `DELETE FROM system_settings WHERE key = '<clave>'` o `PUT /api/settings` con `apagado` (super administrador). También leyó Adam ese «continúa con todo» como visto bueno a la muestra del Centro de control: se construye en la siguiente tanda, tal como la muestra.

- **29-11 ~16:25 México (claude-code) — DESPLEGADO: producción corre 4074e616e (API y web), sin corte y sin migraciones (0 archivos de prisma cambiados desde c5e4f0062).** CI de GitHub completo en verde antes de lanzar. Verificado: `/api/health/live` → `version 4074e616`; web 200; arranque sin errores ni reinicios; `/api/vigilante/hallazgos` registrada y pide sesión (401); las tres tablas siguen en 0 filas y no hay ninguna fila `piloto.*` en `system_settings` (todo en su valor de fábrica: los tres interruptores de las tablas, apagados). Vuelta atrás: `nexara-api:prev` y `nexara-web:prev` son las de c5e4f0062. `docs/PILOTO.md` ya no tiene nada marcado «sin desplegar». Disco del servidor: 81 % tras construir (77 % antes; el freno automático recorta la caché). Todo lo fechado 29-11 de aquí hacia abajo está en producción. Las apps NO se publicaron.

- **29-11 ~16:30 México (claude-code) — Cuarta tanda: las tres tablas de Piloto ya tienen código, cada una tras su interruptor APAGADO de fábrica. Solo API; sin migraciones.** Tres piezas con programador de archivos exclusivos, revisor independiente, corrección y segunda mirada (las tres aprobadas). Informe: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/olas-2-4-cuarta-tanda-2026-11-29.json`. Detalle de operación en `docs/PILOTO.md` (actualizada y verificada contra el código en esta misma tanda).
  - Historial en su tabla (`piloto.historial_tabla`; `common/expediente/historial-tabla.ts`, `copiar-historial.ts`): apagado = igual que hoy (filas `EXP` en `audit_logs`); observar = escribe en los dos lados con la misma hora y lee de `audit_logs`; activo = escribe y lee de `historial_registros` (sin purga). Si la tabla falla, avisa una vez y sigue por `audit_logs`; la persona no ve el error. En activo el id visible es id de fila + 1,000,000,000 (no choca con ids ya vistos por las apps). La huella de la `Idempotency-Key` vive en `campos._claveEnvio` y nunca se muestra. Subir y bajar de modo pide copiar (ida y vuelta, idempotentes, nadie las corre sola; ESCRIBEN en producción: piden el sí de Adam): procedimiento en `docs/PILOTO.md` 7.3.1. OJO: `devolver-historial.sql` y el paso 3 de `deshacer.sql` del lote son una versión anterior (sin la huella y sin el caso del autor borrado); usar las constantes de `copiar-historial.ts`.
  - Hallazgos del vigilante (`piloto.vigilante_hallazgos`; `common/vigilante/hallazgos-vigilante.*`): un renglón por regla y registro en `piloto_hallazgos` (abierto, visto otra vez, resuelto, reabierto con `reaperturas`, descartado que no se reabre solo). Una regla cortada por su tope, fallida, sin dato o de ventana de tiempo (R13, `ventanaMovil`) no cierra nada por ausencia. Rutas nuevas solo super administrador: `GET /api/vigilante/hallazgos` y `POST /api/vigilante/hallazgos/:id/descartar` (con nota). 33 de las 43 consultas piden además `companyId` (cambio sin interruptor, sin efecto en la respuesta). El vigilante sigue sin arreglar nada.
  - Conteos de reglas (`piloto.reglas_conteos`; `common/reglas-nuevas/conteos-persistentes.ts`): con el interruptor activo, cada 60 s y al apagar el proceso suma en `regla_nueva_conteos` (por empresa, regla y día de México) con `INSERT … ON CONFLICT … DO UPDATE` ordenado por el índice único, dentro de una transacción con `lock_timeout` y `statement_timeout`; `decidir` nunca espera a la base. Dos contenedores a la vez suman bien. `GET /api/reglas-nuevas/resumen` responde lo guardado más lo que aún está en memoria.
  - Verificado: tsc API exit 0; jest API completo 9,528 pasan (única falla real: `vence-al-terminar-su-dia`, la conocida de Windows; `attendance/main-apagado.spec.ts` falló por tiempo con la suite completa cargando todos los núcleos y pasa sola: se le subió el tope a 120 s). Las tres piezas se probaron además contra Postgres 17 desechable con todas las migraciones. Web, Android e iOS sin cambios en esta tanda.
  - Para encender (decide Adam; recomendado en este orden porque solo escriben su propia tabla): `piloto.reglas_conteos` = activo, `piloto.vigilante_hallazgos` = observar uno o dos días y luego activo, `piloto.historial_tabla` = observar 48 h, comparar (0/0), copia de ida y activo.
  - Aparte, 29-11: muestra visual del Centro de control publicada para el visto bueno de Adam (https://claude.ai/artifact/XHWfxGvKkUdosz5tA2FJPh; fuente y capturas en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/centro-de-control/`). NO se construye hasta su sí. Servidor: disco de 87 % a 77 % (imágenes `:prev` viejas, `git gc` del clon de despliegue y, con el sí de Adam, respaldos viejos de `/root`); la jornada 123 se queda cerrada como está (decisión de Adam).
  - Paridad: Web no aplica (sin pantalla) · API hecho · Android no aplica · iOS no aplica.

- **29-11 ~13:25 México (claude-code) — DESPLEGADO CON MIGRACIÓN: producción corre c5e4f0062 (API y web), sin corte.** Antes: CI de GitHub completo en verde (tipos y pruebas, compilar web, Android, iOS) y volcado fresco validado con `pg_restore --list` en el servidor (`/root/pre-migracion/nexara-20261129-pre-piloto-tablas.dump`, 175 MB, modo 600, sin los datos de `integra_push_events`). Se lanzó con `/root/deploy-migrar-sin-corte.sh` (construye la API, corre `prisma migrate deploy`, releva API y web) exportando `GIT_SHA` y `BUILD_TIME`. Aplicó solo `20261129190500_piloto_tablas_bloque_a` (era la única pendiente; comparado antes contra `_prisma_migrations`). Verificado: `/api/health/live` → `version c5e4f006`; web y sitio 200; `historial_registros`, `piloto_hallazgos` y `regla_nueva_conteos` existen con sus 7 índices y 0 filas; contenedores sin reinicios ni errores en el arranque; `/api/escalacion/resumen`, `/api/expediente/…`, `/api/noc/devices` piden sesión (401); tablero general sin urgentes. Vuelta atrás de código: las imágenes `nexara-api:prev` y `nexara-web:prev` son las de a20852fbc (las de hace 4 días se soltaron). Las tablas vacías no estorban a la versión anterior; para quitarlas, `deshacer.sql` del lote. Disco del servidor: 87 % (9.8 GB libres); sigue alto. Todo lo fechado 29-11 de aquí hacia abajo ya está en producción. Las apps de Android e iOS NO se publicaron (pide OK de Adam). Al desplegar empezó a contar `piloto.idempotencia` (observar) y a calcular `piloto.escalacion` (observar: no avisa a nadie).

- **29-11 ~13:30 México (claude-code) — Olas 2 a 4, segunda y tercera tanda, guía de Piloto y migración de las 3 tablas (OK de Adam el 29-11 12:18: «Sí, continúa. Tienes mi ok»).**
  - Guía nueva: `docs/PILOTO.md` (cada interruptor, regla, ruta y tarea de Piloto, cómo se prende y se apaga, lista roja, trampas). Escrita leyendo el código y verificada por dos verificadores (21 errores y 17 faltantes corregidos). REGLA: quien agregue un interruptor, regla, ruta o cron de Piloto agrega su renglón ahí en el mismo commit. Adam pidió el 29-11 documentar todo sobre la marcha (memoria `feedback-documentar-sobre-la-marcha`).
  - MIGRACIÓN `20261129190500_piloto_tablas_bloque_a`: tres tablas nuevas y vacías, solo aditiva, sin llaves foráneas, idempotente: `historial_registros` (`HistorialRegistro`), `piloto_hallazgos` (`PilotoHallazgo`) y `regla_nueva_conteos` (`ReglaNuevaConteo`). Ningún código las usa todavía; cada una tendrá su interruptor apagado de fábrica (`piloto.historial_tabla`, `piloto.vigilante_hallazgos`, `piloto.reglas_conteos`). `HistorialRegistro` y `ReglaNuevaConteo` entran al filtro por empresa (`tenant-models.ts`); `PilotoHallazgo` es de plataforma (`modelos-fuera-de-alcance.ts`); las tres quedan fuera de la bitácora y del tiempo real (`PILOTO_SIN_AUDITORIA_NI_AVISO` en `prisma.service.ts`). Diseño, tamaños, plan de uso archivo por archivo y vuelta atrás: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/` (`LOTE.md`, `plan-de-uso.md`, `deshacer.sql`, `devolver-historial.sql`). El bloque B (`pendientes_registro`, `eventos_salida`) NO está aprobado ni en el repo.
  - Idempotencia de verdad: el `IdempotencyInterceptor` no hacía nada en producción (corría antes que `TenantInterceptor`; `idempotency_keys` con 0 filas). Ahora resuelve su propia empresa, tras `piloto.idempotencia` (sin fila = observar: guarda la clave y cuenta repeticiones, no cambia ninguna respuesta; `activo` responde lo guardado; 425 con `Retry-After` si la primera sigue en curso). Notas del historial: `POST /api/expediente/:tipo/:id/notas` con `Idempotency-Key` devuelve la nota ya guardada, sin límite de tiempo (huella en `changes.claveEnvio`, candado `pg_advisory_xact_lock`; probado contra Postgres real). Android e iOS mandan la misma clave en el primer envío y en cada reenvío.
  - Fugas entre empresas: las 12 cerradas (`FUGAS_MAXIMAS = 0`; una fuga nueva hace fallar `modelos-fuera-de-alcance.spec.ts`). Integra: `sync`, `wire`, `unwire` y el flujo `push/stream` responden 404 o error con un sitio ajeno, sin escribir ni rotar tokens. NOC: cada empresa ve solo lo suyo (cambio visible: el NOC de la empresa 1 ya no muestra los 47 equipos de la empresa demo; queda vacío). `CommercialRule` con su empresa y `id` entero; sumar al equipo, reasignar o pedir apoyo a alguien de otra empresa da 404 sin nombre ni correo; `FeatureFlag` y tres claves de `SystemSetting` solo las cambia un super administrador. No se tocó el camino por el que entran los eventos de los 16 equipos.
  - `TenantInterceptor`: con sesión (persona, portal, llave de API), cualquier error al resolver la empresa rechaza la petición; antes seguía con empresa nula y varias consultas abrían todas las empresas. Sin sesión sigue igual (health, login, webhooks). `X-Company-Id` que no es entero positivo → 403. Las rutas `@Sse` (`integra/events/stream`, `integra/push/stream`) nunca entregaron eventos (`lastValueFrom` sobre un flujo que no termina): ya los entregan y cancelan al irse el cliente; nadie las usa todavía.
  - Asistencia, segunda pasada tras dos escépticos (SIN interruptor: son correcciones; con UNA salida normal y la jornada abierta nada cambia al minuto: 3,804 historias idénticas a 472d15552 sobre 17,500 contra Postgres real): `reconcileOpenDay` solo ve salidas con hora hasta «ahora»; al reabrir una jornada pone `totalMinutes` en 0 y no la reabre si ya tiene salida con su `workDate`; la salida de la mañana de un turno de noche ya no cuenta como salida de la entrada de hoy; `recalcularJornada` ve el turno de noche (corregir, registrar por jefe y deshacer llegan a los minutos); `corregirChecada` rechaza una hora futura (400). Límites conocidos, escritos en `jornada-cierre-exacto.spec.ts`: si RH mueve una salida a más de 24 h de su entrada los minutos no se recalculan; `workDate` no cambia al corregir; `deshacerMiSalida` de turno de noche sin revisar. En producción hay UNA jornada con minutos y sin salida (`AttendanceDay` 123, usuario 58, 2026-10-12, 316 min): corregirla es decisión de Adam o RH.
  - Historial: `VentasService.updateClient` y `setClientActive` ya anotan en el historial del cliente de operación; quien abre la ficha del padrón ve su historial; quien entra solo por soporte, mantenimiento o activos no recibe los datos fiscales (`ocultarCampos`). Web: Historial en el panel «Revisar viático» y en «Editar gasto» (solo si la API deja verlo; hoy lista roja = solo administradores), `?id=` abre el viático pendiente, la pestaña del cliente ya no parpadea al renovar el token. La bitácora general nunca entrega filas `EXP`, ni pidiéndolas por su acción (`audit.service.historial.spec.ts`).
  - Edición simultánea: ficha de vehículo (`PUT /vehicles/ficha/:id` acepta `versionEsperada` y devuelve `vehiculo.updatedAt`) y editor de cotización (versión encadenada con el autoguardado; ante el 409 se pausa y ofrece «Ver lo nuevo» / «Guardar de todos modos»). El cron `cotizaciones-seguimiento` ya no mueve el `updatedAt` de los borradores (daba un choque falso). Sigue inerte en actividad (`Activity` sin `updatedAt`: pide otra migración) y sin hacer en `OpsActivityForm`; Android e iOS no editan la cabecera del proyecto (no aplica).
  - Verificado: tsc API y web exit 0; jest API completo 9,413 pasan (única falla: `vence-al-terminar-su-dia`, la conocida de Windows); vitest web 2,840/2,840; Gradle Android 1,367/1,367. Informes: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/olas-2-4-segunda-tanda-2026-11-29.json`, `olas-2-4-tercera-tanda-2026-11-29.json`, `tablas-empresa-2026-11-29.md`. NO verificado: nada se vio en navegador ni en teléfono.
  - Deudas anotadas por los revisores (sin hacer): las apps solo mandan `Idempotency-Key` al reenviar desde la cola (la checada cambia de cuerpo al encolarse: resolver antes de activar `piloto.idempotencia`); `TIPOS_REGISTRO.ServiceClient.ruta` apunta a la ficha del padrón con el id del cliente de operación; viáticos aprobados o pagados y gastos ya resueltos no tienen panel donde ver su historial; `smart-quote.controller.ts` `rulesUpsert` sin DTO; los 16 pasos sembrados del motor de flujos no tienen aprobador; pruebas unitarias de iOS escritas (`NexaraAppTests/`) sin objetivo en `project.yml`.
  - Paridad: Web hecho · API hecho · Android hecho (compila y pasa pruebas; sin publicar) · iOS hecho en código (lo compila el CI; sin publicar).

- **29-11 ~05:00 México (claude-code) — Olas 2 a 4, primera tanda sin migraciones (commit 472d15552).** Diez piezas, cada una con programador de archivos exclusivos, revisor independiente, corrección y segunda mirada. Informe completo: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/olas-2-4-construccion-2026-11-29.json`.
  - Historial más ancho (API): clientes (`ServiceClientsService.update`), viáticos (editar, comprobar, autorizar, rechazar, pagar y flujo) y gastos (`update`, `updateAdministrative`, autorizar, rechazar, pagar) ya dejan antes → después. `common/expediente/registrar-sin-fallar.ts` (anota sin tumbar la edición), `aprobacion-automatica.ts` (cuando el flujo aprueba solo, el autor es «sistema», no quien pidió). Interruptor nuevo `piloto.expediente.acceso_dinero` (sin fila = apagado: viáticos y gastos siguen siendo lista roja, solo administradores; `observar` deja en el log qué cambiaría; `activo` aplica la regla del detalle). Cambio visible sin interruptor: dos personas que autorizan o pagan el MISMO viático o gasto a la vez ya no escriben dos veces; la segunda recibe «ya fue actualizado por otra solicitud» (pagar un gasto responde con el gasto ya pagado).
  - Historial más ancho (web): montado en `erp/cotizaciones/[id]` (debajo del editor) y como pestaña en `erp/clientes/[id]` (solo aparece si la API deja ver el historial). Viático: sin montar (su panel vive en `erp/finance/viatics/page.tsx`).
  - Android: Historial también en proyecto y en la ficha de vehículo de dirección; nota sin señal en la cola existente (solo se encola lo que se sabe que no salió); la cola anota el dueño de cada mutación (`QueuedMutation.ownerKey`) y no reenvía lo de otra cuenta. Gradle `testDebugUnitTest`: 1,361 en verde.
  - iOS (CORRECCIÓN: sí compila; el CI de GitHub, trabajo «iOS · compilar (simulador)», salió en verde en 472d15552): Historial en proyecto y flotilla; correcciones de la cola (`OfflineSyncCoordinator`, `OfflineMutationQueue`, `ApiClient`): un 401 sin poder renovar se reintenta en vez de descartarse, la cola no se reenvía con la sesión de otra cuenta, las notas salen con `Idempotency-Key`. 30 pruebas escritas en `NexaraAppTests/` sin objetivo en `project.yml` (no corren todavía).
  - Edición simultánea (ola 4, motor 3): regla en aprendizaje `edicion_simultanea`. API: campo opcional `versionEsperada` (el `updatedAt` que cargó quien edita) en las ediciones de proyecto, cotización y vehículo de inventario; con la regla ACTIVA responde 409 `{codigo: 'EDICION_SIMULTANEA', actual: {updatedAt, cambiadoPor}}` por `FiltroEdicionSimultanea` (el filtro global descarta `actual`); en aprendizaje solo cuenta. Web: `lib/edicion-simultanea.ts` y `proyectos/_componentes/AvisoEdicionSimultanea.tsx`; el proyecto ya manda la versión y atiende el 409 («Ver lo nuevo» / «Guardar de todos modos»). INERTE todavía: actividad (la tabla `Activity` no tiene `updatedAt`: pide migración) y la ficha de vehículo de la web (`PUT /vehicles/ficha/:id`, falta parche en `costos/vehiculos`). Pendiente: cotización (editor), `OpsActivityForm`, Android e iOS.
  - Asistencia (minutos = nómina), SIN interruptor porque es corrección: la jornada se cierra con `updateMany({where: {id, isOpen: true}})` (`cerrarJornadaUnaVez`) en la salida y en el cierre automático; la petición que pierde no suma. `reconcileOpenDay` ya no acota la salida al día de calendario: en turno de noche un segundo toque reabría la jornada cerrada y sumaba otra vez (1,200 en vez de 600; medido contra Postgres real). Con UNA salida el resultado es idéntico. Limitación aceptada: si el cierre automático de las 23:30 gana por milisegundos, quedan sus minutos (R12 del vigilante lo detecta).
  - `main.ts`: al apagar espera `app.close()` con tope `SHUTDOWN_HOOKS_MS` (5,000 ms por omisión); en el siguiente despliegue el log debe decir `[shutdown] server closed gracefully`.
  - Escalación de aprobaciones (ola 3, motor 4): `common/escalacion/` (núcleo de horas de jornada con festivos, diez fuentes, cron `aprobaciones:escalacion`, `GET /api/escalacion/resumen` solo super administrador). Interruptor `piloto.escalacion` (sin fila = observar: calcula y no avisa a nadie); umbrales `piloto.escalacion.horas_aviso` 8 y `horas_superior` 24. Nunca aprueba ni rechaza; pagos y nómina solo se cuentan. Hallazgo para Adam: los 16 pasos sembrados del motor de flujos no tienen aprobador por persona ni por rol (nadie podría decidirlos); hoy hay 0 firmas esperando.
  - Tablas por empresa: las 58 quedaron clasificadas en `common/tenant/modelos-fuera-de-alcance.ts` (3 globales, 12 por su padre, 31 filtran a mano, 12 con FUGA; tope `FUGAS_MAXIMAS = 12`). Informe con arreglo exacto por fuga: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/tablas-empresa-2026-11-29.md` (H1 Integra sync/wire/unwire con `siteId` ajeno, H2 NOC lee equipos de todas las empresas — VIVA con datos de demostración —, H3 `CommercialRule`, H4 sumar al equipo a alguien de otra empresa, H5 `FeatureFlag`). Los arreglos van en la segunda tanda.
  - HALLAZGO GRAVE que ya existía: `common/idempotency/idempotency.interceptor.ts` no hace nada en producción (corre antes que `TenantInterceptor`, `req.companyId` aún no existe; tabla `idempotency_keys` con 0 filas). Las apps mandan `Idempotency-Key` creyendo que protege. Va en la segunda tanda.
  - Lote de migraciones para el OK de Adam (NO está en el repo): `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/` (`LOTE.md` para Adam; bloque A: `historial_registros`, `piloto_hallazgos`, `regla_nueva_conteos`; bloque B: `pendientes_registro`, `eventos_salida`; SQL probado en Postgres desechable con las 273 migraciones). Aparte: columna `Activity.updatedAt` para la edición simultánea de actividades.
  - Verificado: tsc API y web exit 0; jest API completo 8,960 pasan (única falla: `vence-al-terminar-su-dia`, la conocida de Windows); vitest web 2,743/2,743; Gradle Android 1,361/1,361. NO verificado: nada de esto se vio en navegador ni en teléfono; iOS sin compilar.
  - Paridad: Web hecho (historial en cotización y cliente; edición simultánea en proyecto) · API hecho · Android hecho en historial, pendiente edición simultánea · iOS en código sin compilar, pendiente edición simultánea.

- **29-11 ~03:20 México (claude-code) — DESPLEGADO: producción corre a20852fbc (API y web), sin corte y sin migraciones (0 archivos de prisma cambiados desde 349c009ff).** `/api/health/live` → `version a20852fb`, web 200, arranque sin errores, `GET /api/expediente/Activity/1` y `POST …/notas` piden sesión (401), las dos rutas quedaron registradas. Incluye el Historial (entrada de abajo) y el cierre de la ola 1 (159f138f7: repetidos de evidencias y de checadas en aprendizaje, Integra inerte). Desde este despliegue la limpieza de archivos huérfanos de un envío de evidencia fallido actúa siempre (no depende de la regla). `deploy/traefik/nexara.yml` cambió en el repo pero el despliegue de código NO sincroniza Traefik: sigue sin aplicarse. Las apps de Android e iOS NO se publicaron (pide OK de Adam).

- **29-11 ~03:30 México (claude-code) — Historial de cada registro (ola 2, primera pieza): API, web, Android e iOS. Sin migraciones.**
  - Qué es: en el detalle de una actividad, un proyecto o un vehículo, una línea de tiempo de quién cambió qué y cuándo (antes → después, con nombres y no ids), más notas de la gente. Muestra aprobada por Adam («Va»): `C:/dev/datos/proyectos-claude/nexara/ola2-historial/historial-muestra.html`.
  - API (`common/expediente/`): `GET /api/expediente/:tipo/:id` → `{tipo, registroId, puedeComentar, entradas[{id, at, clase, origen, autor, titulo, campos[{campo, etiqueta, antes, despues}], nota, motor}]}` y `POST /api/expediente/:tipo/:id/notas` (`{nota}`, 1 a 500 caracteres; la misma nota de la misma persona en 30 s cuenta una sola vez). Quién ve cada registro lo decide `acceso-registro.ts` con la MISMA regla del detalle de ese registro; el administrador de una empresa respeta la visibilidad de cotizaciones y de precios; solo el de plataforma ve todo. Las filas `EXP` ya no salen en la bitácora general (`audit.service.ts`). La matriz de URL (`common/rbac/url-matrix.ts`) deja pasar las dos rutas: sin eso solo dirección podía abrirlo.
  - Web: `components/base/Historial.tsx` (+ `.module.css`, solo tokens `--ui-*`) y `lib/expediente-api.ts`; montado en `erp/actividades/[id]/historial`, `erp/proyectos/[id]` y `erp/vehiculos/[id]`. Cotización NO está montada (su editor quedó fuera de los archivos asignados).
  - Android: `data/api/ExpedienteApi.kt`, `data/console/ExpedienteRepository.kt`, `ui/console/historial/` y la pestaña en el detalle de actividad. iOS: `Data/ExpedienteModels.swift`, `Data/ExpedienteRepository.swift`, `UI/Core/Historial/` y la sección en `ActivityCoreDetailView.swift` (xcodegen toma los archivos solos por `project.yml`).
  - Cómo: cuatro programadores con archivos exclusivos y un revisor independiente por plataforma; lo que los revisores encontraron se corrigió antes de integrar. Informe: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/historial-construccion-2026-11-29.json`.
  - Verificado: tsc API y web exit 0; jest API completo 8,579 pasan (única falla: `vence-al-terminar-su-dia`, la conocida de Windows); vitest web 2,666/2,666.
  - NO verificado, dicho claro: (1) la web con datos solo se vio en estado «cargando» sobre el componente real; lleno, vacío y error están cubiertos por pruebas y por lectura del revisor, no por captura (el `next dev` local tarda minutos por página). (2) iOS no se compiló (Windows) y no tiene pruebas unitarias. (3) Android sí compiló y pasó sus pruebas (Gradle `testDebugUnitTest`: 1,255 en verde, 101 del Historial), pero no se instaló en un teléfono. (4) A Android le falta el estado «nota en cola sin conexión» de la muestra.
  - Deuda: las filas del historial viven en `audit_logs` (purga a 90 días) hasta que haya tabla propia (migración: pide OK de Adam). «Deshacer» desde el historial es el segundo paso. Publicar las apps en tiendas pide OK de Adam.
  - Paridad: Web hecho · API hecho · Android hecho (compila y pasa pruebas; sin publicar) · iOS hecho en código (sin compilar ni publicar).

- **29-11 ~00:40 México (claude-code) — Ola 1 completa en código: repetidos de evidencias, repetidos de checadas e Integra inerte. Solo API (y un archivo de Traefik); sin migraciones; SIN DESPLEGAR.**
  - Cómo: tres programadores con archivos exclusivos y un revisor independiente por pieza; las tres aprobadas y las tres con «sin la regla el comportamiento es idéntico» comprobado. Informes: `C:/dev/datos/proyectos-claude/nexara/ola2-historial/ola1-pendientes-2026-11-29.json`.
  - Evidencias (`activities/evidence/evidencia-repetida.ts`, servicio y controlador): el segundo envío IDÉNTICO (huella SHA-256 leyendo el archivo ya guardado; sin columna nueva) de entrada, salida, fotos, borrador, hoja PDF o formulario responde con la fila ya guardada. Solo con `reglas.idempotencia_evidencia.modo = activa`; nunca si está aprobada, devuelta o la actividad cerrada, ni para otra persona o empresa. OJO: la limpieza de archivos huérfanos del controlador (`conArchivosDelEnvio`) SÍ actúa desde el despliegue, con la regla en cualquier modo: borra solo lo que ese mismo envío escribió y terminó rechazado o repetido; ante la duda deja el archivo.
  - Checadas (`attendance/checada-ya-guardada.ts`, `attendance.service.ts`): el segundo toque de entrada o salida devuelve la checada ya guardada sin escribir ni recalcular minutos. Solo con `reglas.idempotencia_checada.modo = activa`. `createAttendanceRecord` lanza `ChecadaDuplicadaError` (mismo 400 y mismo cuerpo) solo para el P2002 de entrada o salida. Hay prueba contra Postgres real (`attendance-repetida.base.spec.ts`, se salta sin `NEXARA_PRUEBAS_URL`); el revisor la corrió.
  - Deuda que ya existía y NO se cerró: dos salidas simultáneas pueden sumar los minutos dos veces (`attendanceDay.update` con `increment`); arreglo propuesto: `updateMany` con `isOpen: true`. El doble toque simultáneo de evidencias tampoco se cubre (solo el reenvío posterior).
  - Integra, todo INERTE: retención por tipo de evento apagada (`INTEGRA_DETECCION_DIAS=0`), `enmascararTokenEnUrl`, `moverAlOrigenPublico`, `publicBase()` con `https://api.nexara.com.mx` por omisión, scripts `apps/api/scripts/integra-leer-equipos.cjs` (solo lectura) e `integra-recablear-equipos.cjs` (ESCRIBE en los 16 equipos físicos: NO se ha corrido; pide OK expreso de Adam y alguien presente). Corregido al integrar: una selección vacía ya no significa «todos» (servicio y script). `deploy/traefik/nexara.yml` acepta `api.nexara.com.mx` en el buzón HTTP: `/root/deploy-api-web.sh` NO copia ese archivo, pero `deploy/update.sh` sí (corre `/opt/traefik/sync-nexara-routes.sh`): si alguien despliega con update.sh, esa ruta queda viva (inofensiva: ningún equipo apunta ahí).
  - Verificado: jest integra + evidence + attendance 989 pasan (9 de base se saltan sin Postgres). Falta la suite completa y el despliegue: van junto con el Historial, que se está construyendo en `common/expediente`, `apps/web` y `apps/mobile-native`.
  - Paridad: API hecho · Web, Android e iOS no cambian (cuando se activen las reglas reciben éxito donde hoy reciben un error).

- **28-11 ~23:45 México (claude-code) — DESPLEGADO: producción corre 349c009ff (API y web), sin corte y sin migraciones (0 archivos de prisma cambiados).** `/api/health/live` → `version 349c009f`, web 200, arranque sin errores. Incluye la corrección de los 33 hallazgos, el candado de interruptores de plataforma y las 43 reglas del vigilante. La puerta de IA está en 5e88cde. (La entrada de abajo dice «29-11 00:30»: la hora real fue 28-11 ~23:35.) Hay tres piezas en construcción sin commitear en el árbol (evidencias repetidas, checadas repetidas, Integra inerte): son de esta misma sesión.

- **29-11 ~00:30 México (claude-code) — Vigilante: 32 reglas más (43 en total). Solo API; sin migraciones.**
  - Hecho: `common/vigilante/reglas-vigilante-2.ts` con R1, R2, R4, R10, R12, R14 a R23, R25, R26a-c, R27a-c, R28a-b, R30, R31a-b, R32, R33, R35, R37 y R39. `REGLAS_VIGILANTE` ahora es la suma de las dos tandas; el tipo `area` suma `almacen`, `dinero` y `vehiculos`; el id admite letra (`R26a`).
  - Cómo se hicieron: seis diseñadores (uno por área) leyeron el catálogo y el esquema, escribieron cada consulta y la corrieron contra producción en solo lectura; seis escépticos intentaron refutarlas (nombres, `esConsultaSegura`, tiempo, falsos positivos) y corrigieron una (R2, un NULL que escondía a un líder). Al integrar las corrí todas tal como las corre el servicio (con su LIMIT): las 32 responden sin error. Hallazgos de hoy: R2 = 1 (actividad 103 Finalizada sin evidencia) y R12 = 1; las demás 0. Detalle, razones y descartes en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/reglas-restantes-2026-11-28.json`.
  - Fuera a propósito: R9 (índice único), R29 (llave única de la póliza), ciclos de jefes de 2 y 3 niveles (mejora de R38 pendiente) y la parte de R32 que SQL no puede decidir.
  - Verificado: jest vigilante 15/15 (cada consulta pasa `esConsultaSegura` y cada tipo existe en el catálogo), settings, `arranque-di.spec.ts`, tsc exit 0.

- **28-11 ~23:45 México (claude-code) — Los interruptores de la plataforma solo los cambia un super administrador. Solo API; en main SIN desplegar todavía.** `settings/settings.controller.ts`: `PUT /api/settings`, `PUT /api/settings/batch` y `DELETE /api/settings/:key` responden 403 a quien no es super administrador cuando la clave empieza con `piloto.`, `reglas.`, `salud.`, `ia.` o `pulso.`, o la categoría es `piloto` o `reglas` (esas filas las leen crons y motores sin mirar la empresa, así que el CEO de cualquier empresa cambiaba lo de todas). Los ajustes propios de cada empresa siguen igual. Comprobado en producción (solo conteos): hoy no hay ninguna fila con esos prefijos y ninguna pantalla web o móvil los escribe. Super administrador = correo de plataforma o equivalente a CEO (`auth.service.ts` `isSuperAdmin`); ningún usuario tiene `roleKey super_admin`. Verificado: jest settings 4/4, `arranque-di.spec.ts`, tsc exit 0.

- **28-11 ~23:20 México (claude-code) — Revisión adversarial de todo lo del 28-11 y corrección de sus 33 hallazgos. API y web; sin migraciones.**
  - Cómo: cinco revisores por área y un escéptico por cada uno (38 hallazgos, 33 confirmados, 5 refutados); después cinco programadores con archivos exclusivos y un revisor por grupo (los cinco aprobados). Detalle completo en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/revision-2026-11-28.json` y `correccion-2026-11-28.json`.
  - Lo importante que cambió: (1) `withTenantBypassAsync(() => prisma…)` con promesa perezosa NO quitaba el filtro de empresa: `GET /api/audit/caja-negra` siempre respondía vacío; ya es `async () => await` en caja negra y salud, con pruebas de thenable perezoso. (2) Caja negra, vigilante y reglas-nuevas cruzan empresas: ahora exigen super administrador de plataforma además de CONSOLE_ADMIN (antes las veía el CEO de cualquier empresa). (3) Expediente: `prev` de actividades ya trae prioridad, projectId y clientId; vehículos registra quién; sin doble registro al cancelar; `GET /api/expediente` exige CONSOLE_ADMIN para tipos rojos y la regla de precios para cotizaciones y proyectos; las filas `EXP` ya no salen en el feed; el origen web/app sale del User-Agent. (4) Vigilante: `SET LOCAL statement_timeout` dentro de transacción, R24 compara días de México, R11 ya no marca turnos de noche. (5) Programar actividades: no crea días que ya pasaron, candado en memoria por proyecto (409), el apoyo que falla no marca el día como fallido (`apoyosFallidos`), texto de fallo parcial corregido. (6) Aviso de cierre usa la misma hora de salida que «No cumplida» (`salidaMasTarde`). (7) Caja negra: los 404 de URLs inventadas van a un solo renglón (`sinRuta`), 100 huellas reservadas para 5xx, volcado final con plazo de 2 s. (8) Reporte de uso de IA: ya no falla en silencio (log del motivo, `sin_destinatarios`). (9) Relleno de complejidad: cursor `despuesDeId`/`ultimoId` y `@Max` de INT4.
  - Pendientes que dejaron los revisores (no hechos): `PUT /api/settings` deja que el CEO de cualquier empresa cambie claves `piloto.*` y `reglas.*` que rigen a TODAS (SettingsController; decidir si esas categorías piden plataforma). `main.ts` hace `process.exit(0)` sin esperar `app.close()` (volcados finales no garantizados; ya existía). El candado de programar usa solo projectId. El cron de cierre llama `buscarPorCerrar` sin empresa. Festivos no se tratan al programar. `esDePlataforma` está duplicada en vigilante y reglas-nuevas.
  - Verificado: tsc API y web exit 0; jest API completo 8,250 pasan (única falla: `vence-al-terminar-su-dia`, la conocida de Windows); vitest web 2,609/2,609.
  - Paridad: Web hecho (programar actividades) · API hecho · Android e iOS no aplica (sin pantalla para nada de esto).

- **28-11 ~19:15 México (claude-code) — Expediente: cotizaciones y vehículos, y el catálogo corregido contra el esquema. En main SIN desplegar.** `CotizacionesService.update` y `VehiclesService.updateAsset` ya registran. ERROR MÍO CORREGIDO: varios `camposSeguidos` del catálogo desplegado en 66c2341c3 eran nombres supuestos que no existen (Cotizacion, VehicleAsset, ServiceClient, Viatico, Expense, proyecto `budget`); no rompían nada, solo no habrían registrado. Ya son los reales y `common/registros/tipos-registro.spec.ts` lee `schema.prisma` y falla si un campo seguido o un folio no existe en su modelo. Actividades y proyectos sí estaban bien. Verificado: tsc exit 0; jest cotizaciones + vehicles + expediente + registros + vigilante + `arranque-di.spec.ts` en verde.

- **28-11 ~19:00 México (claude-code) — Expediente: dos llamadores más, en main SIN desplegar.** `ActivitiesService.cancel` (estatus antes y después) y `ProyectosProfesionalService.actualizar` (relee el proyecto y registra lo que cambió; `ExpedienteService` entra opcional en el constructor). Faltan: cotizaciones (`cotizaciones.service.ts` `update`), vehículos (`updateAsset`), reasignar actividad y clientes (`clients.service.ts` usa el modelo viejo `client`, no `ServiceClient`: revisar antes). Verificado: tsc exit 0, jest projects + activities + `arranque-di.spec.ts` 178/178.

- **28-11 ~18:40 México (claude-code) — DESPLEGADO: producción corre 66c2341c3, sin corte y sin migraciones.** Verificado: `/api/health/live` → `version 66c2341c`, web 200, arranque sin errores, `/api/vigilante/reglas` pide sesión (401). Todo lo fechado 28-11 de aquí hacia abajo ya está en producción. En main sin desplegar solo queda a2b660a61 (reglas R6, R13 y R34 del vigilante, ya probadas contra producción en lectura; R10 se descartó por falsos positivos del turno de noche).

- **28-11 ~18:50 México (claude-code) — Ola 3, base: vigilante de reglas (R1 a R39), solo detecta. Solo API; SIN migración.**
  - Hecho: `common/vigilante/reglas-vigilante.ts` (cada regla es un renglón con su consulta de SOLO LECTURA que devuelve los `id` que la rompen; `esConsultaSegura` rechaza todo lo que no sea un SELECT sin `;`, comentarios, escrituras ni LIMIT propio) y `vigilante-reglas.service.ts` (corre una por una con tope de 8 s y muestra de 50; `GET /api/vigilante/reglas` CONSOLE_ADMIN; cron `vigilante:reglas` 07:40 México con fila en el catálogo; `VigilanteReglasModule` en `app.module.ts`). No guarda ni corrige ni avisa: la última revisión vive en memoria.
  - Primeras 8 reglas, probadas contra producción en solo lectura el 28-11: R3 (1 rota), R5 (0), R7 (0), R8 (1), R11 (0), R24 (1), R36 (1), R38 (0). Para agregar otra: una fila más, con la consulta probada antes con `herramientas/nxsql.sh`. Ojo: la tabla de checadas NO se llama `AttendanceRecord` (R9 quedó fuera por eso).
  - Interruptor `piloto.vigilante_reglas`: sin fila = `observar` (revisa y enseña); `apagado` no consulta nada.
  - Falta: las otras 31 reglas; tabla de hallazgos y bandeja (migración); arreglo automático solo de R3, R6, R11, R24, R35 y R36 y cada una con visto bueno de Adam.
  - Verificado: jest vigilante 5, `tareas-catalogo.spec.ts`, `tareas-envueltas.spec.ts`, `arranque-di.spec.ts`, tsc exit 0.
  - Paridad: API hecho · Web, Android e iOS no aplica todavía (se verá en el Centro de control).

- **28-11 ~18:25 México (claude-code) — Ola 2 (estudio de ERP, motores 0 y 1): catálogo de tipos de registro y expediente con antes y después. Solo API; SIN migración; SIN DESPLEGAR (producción sigue en f281c36a3).**
  - Hecho: `common/registros/tipos-registro.ts` (catálogo único: clave = modelo de Prisma, etiqueta, `camposSeguidos`, variantes, ruta y `rojo`; `normalizarTipo`, `permiteEscrituraAutomatica`, `rutaDeRegistro`). 9 tipos: Activity, Cotizacion, OperationalProject, ServiceClient, VehicleAsset y, en lista roja, Viatico, Expense, EmployeePayment y User.
  - Hecho: `common/expediente/expediente.ts` (puro: `diffSeguido`, `leerFilaExpediente`, `valorAnterior`) y `expediente.service.ts` (`ExpedienteService.registrar` nunca lanza; `historial`; `GET /api/expediente/:tipo/:id` con AUDIT_VIEW o CONSOLE_ADMIN; `ExpedienteModule` @Global en `app.module.ts`). Primer llamador: `ActivitiesService.update` registra los campos seguidos que cambiaron.
  - ALMACÉN PROVISIONAL: filas en `audit_logs` (`action EXP`, `source expediente`, `entityType` canónico). Motivo medido en producción: la bitácora nunca guarda `previousData` (0 filas en 7 días) y muchas escrituras son BULK_UPDATE sin id, así que no servía para historial ni deshacer. Límite: la purga de 90 días también se lleva estas filas; la tabla propia va en la tanda de migraciones.
  - Interruptor `piloto.expediente`: sin fila = `activo` (solo inserta filas chicas; no cambia nada visible); `observar` deja log; `apagado` o `EXPEDIENTE=0` no hace nada.
  - Falta de la ola 2: llamar a `registrar` desde cancelar/reasignar actividad, cotizaciones, proyectos, clientes y vehículos; componente Historial en web, Android e iOS (acordar lo visual con Adam); que «Deshacer» lea `valorAnterior`; pendientes genéricos (tabla nueva = migración).
  - Verificado: jest expediente 10, activities + audit + registros 757, `arranque-di.spec.ts`, tsc exit 0.
  - Paridad: API hecho · Web, Android e iOS pendiente (el historial aún no tiene pantalla).

- **28-11 ~15:55 México (claude-code) — Nexara Piloto, ola 1, tanda 13: aviso antes del cierre de jornada, en aprendizaje. Solo API; sin migraciones; SIN DESPLEGAR (producción sigue en f281c36a3).**
  - Hecho: `activities/por-cerrar.ts` (`buscarPorCerrar`: la consulta de «lo que quedaría No cumplida» en un solo sitio; `attendance.service.ts` `riesgoDeSalida` ahora la llama, sus pruebas pasan sin tocarse), `activities/recordatorio-cierre.ts` (puro: ventana de 30 min antes de la salida de cada quien, texto) y `recordatorio-cierre.service.ts` (cron `actividades:recordatorio-cierre`, cada 5 min de 15 a 19 h de lunes a sábado, con fila en `tareas-catalogo.ts`; registrado en `activities.module.ts`).
  - Regla `recordatorio_cierre`: nace en APRENDIZAJE (no manda nada; cuenta una vez por persona y día y se ve en `GET /api/reglas-nuevas/resumen`). Activa: un push por persona y día, solo a la persona, con reclamo atómico en `user_preferences` (`recordatorio_cierre` = AAAA-MM-DD). Apagada: ni una consulta.
  - Diferencia con el plan: el horario se lee de `user.horario` (WorkSchedule); no se consulta `HorarioService.horarioDeTolerante` (plantillas y horario por día): quien tenga horario por día distinto usa el de su WorkSchedule o el de oficina. Revisarlo antes de activarla.
  - Verificado: jest activities + attendance 1,028/1,028, `tareas-catalogo.spec.ts`, `tareas-envueltas.spec.ts`, `arranque-di.spec.ts`, tsc exit 0.
  - Paridad: Web y apps no cambian (cuando se active, el aviso llega por push y a notificaciones como cualquier otro) · API hecho.

- **28-11 ~15:35 México (claude-code) — Estudio de ERP, ola 1: lista explícita de las 58 tablas con `companyId` fuera del filtro automático. Solo API (un archivo de datos y una prueba); no cambia ningún comportamiento; sin desplegar.**
  - Hecho: `common/tenant/modelos-fuera-de-alcance.ts` (58 modelos: 5 REVISADO con su razón, 53 PENDIENTE por familia) y `modelos-fuera-de-alcance.spec.ts`, que lee `schema.prisma` y falla si una tabla nueva con `companyId` no está en `tenant-models.ts` ni en esa lista, si la lista tiene sobrantes o si los pendientes pasan de 53.
  - OJO: PENDIENTE es deuda, no visto bueno. Falta revisar consulta por consulta (INTEGRA 20 tablas, actividades y reuniones 14, personal y nómina 9, catálogos 10) y mover a `tenant-models.ts` las que se pueda, de una en una y con prueba, porque meter una tabla al filtro cambia lo que devuelven sus consultas.
  - Siguientes piezas del estudio (C:/dev/datos/proyectos-claude/nexara/estudio-sistemas-gigantes-2026-11-28/PARTE-2.md): catálogo único de tipos de registro, bandeja de salida durable (migración: pide OK de Adam para desplegar), `$use` a `$extends`.

- **28-11 ~15:22 México (claude-code) — DESPLEGADO: producción corre f281c36a3 (API y web), sin corte, sin migraciones.** Verificado: `/api/health/live` → `version f281c36a`; web y sitio 200; arranque sin errores; desde nexara-api la puerta responde `GET /resumen-diario` 200. La puerta de IA quedó publicada en d9e5cfe. Todo lo que dice «SIN DESPLEGAR» de aquí hacia abajo con fecha 28-11 ya está en producción.

- **28-11 ~15:20 México (claude-code) — Reporte diario de uso de la IA dentro del servidor. Solo API; sin migraciones. (Las horas «16:00» y «16:40» de las dos entradas de abajo están mal: fueron hacia las 14:35 y 14:50.)**
  - Por qué: Adam (28-11) no quiere nada corriendo en su PC; pidió que avise por la app y la web.
  - Hecho: `ai/uso/reporte-uso-ia.service.ts` (cron `ia:reporte-uso`, 08:15 México, con fila en `tareas-catalogo.ts`). Pide a la puerta `GET <CLAUDE_BASE_URL>/resumen-diario?dia=<ayer>` con el token `pia_nexara_…` que ya usa la IA y, si hay alertas en ROJO, deja una tarjeta con push a CEO y directores (categoría `ia-uso`, una por persona y día). Interruptor `piloto.ia.reporte_uso`: sin fila = `activo`; `observar` solo deja log; `apagado` no pide nada. Nunca manda una llave que no empiece con `pia_`.
  - Depende de PUERTA-IA-app d9e5cfe (`GET /resumen-diario`, lo lee el proyecto nexara o el administrador), que hay que PUBLICAR (`pnpm --dir C:/dev/apps/PUERTA-IA-app desplegar`). Hasta entonces la puerta responde 404 y el cron anota `puerta_no_responde` sin romper nada.
  - DESPLIEGUE: a las 14:59 México se lanzó `/root/desplegar-cuando-libre.sh` con main en 049cd9c71 (GIT_SHA exportado). Este commit va DESPUÉS: necesita otro despliegue.
  - Verificado: jest ai/uso (4), `tareas-catalogo.spec.ts`, `tareas-envueltas.spec.ts`, `arranque-di.spec.ts`, tsc exit 0.
  - Paridad: Web y apps hecho por la vía de siempre (la tarjeta sale en notificaciones y por push) · API hecho.

- **28-11 ~16:40 México (claude-code) — Nexara Piloto, ola 1, tanda 12 parte 2: repetidos de la comida. Solo API; sin migraciones; SIN DESPLEGAR.**
  - Hecho: `attendance/checada-repetida.ts` (puro: `esRepetida` = misma hora capturada ±2 s, o guardado hace menos de 10 min; `mismaHoraCapturada`). Lo reutilizará la idempotencia de checadas. `attendance/lunch/lunch-breaks.service.ts` recibe `ReglasNuevasService` con `@Optional()` y, SOLO con la regla `idempotencia_comida` en `activa`: el regreso repetido devuelve el registro guardado sin escribir ni avisar, y el «salgo a comer» reenviado con la misma hora no pisa la hora ni repite el aviso a los jefes. En aprendizaje (como nace) todo se porta igual que hoy y solo cuenta.
  - Verificado: jest attendance completo y `arranque-di.spec.ts` en verde, tsc exit 0. Prueba nueva `lunch-breaks.repetida.spec.ts` (9 casos).
  - Faltan de la tanda 12: evidencias (#3, grande) y checadas (#4, de ahí sale la nómina: el plan pide prueba contra Postgres desechable).
  - Paridad: Web no aplica · API hecho · Android e iOS no aplica (ya reenvían con la misma hora; lo que cambia es la respuesta del servidor cuando se active).

- **28-11 ~16:00 México (claude-code) — Nexara Piloto, ola 1, tanda 12 parte 1: mecanismo «regla nueva en aprendizaje». Solo API; sin migraciones; SIN DESPLEGAR.**
  - Hecho: `common/reglas-nuevas/reglas-nuevas.ts` (puro: `REGLAS`, `modoEfectivo`, `decidirRegla`, `ventanaVencida`) y `reglas-nuevas.service.ts` (servicio, `GET /api/reglas-nuevas/resumen` CONSOLE_ADMIN y `ReglasNuevasModule` @Global, registrado en `app.module.ts`). Modos `apagada | aprendizaje | activa` en `reglas.<clave>.modo`; `reglas.todas.apagadas=true` apaga todo. Un valor ilegible nunca es `activa`. Contadores en memoria con una línea de log cada 10 min (la tabla llega en la tanda 21).
  - Todavía NADIE lo llama: es inerte. Faltan de la tanda 12 las tres idempotencias (#3 evidencias, #5 comida, #4 checadas, en ese orden y con un solo escritor) y la tanda 13 (aviso antes del cierre), que usan `decidir(clave, { companyId, chocaria })` con `@Optional()`.
  - Diferencia con el plan: el servicio no escribe `reglas.<clave>.desde`; se lee si existe. El reloj de 3 y 7 días empieza con la tanda 21.
  - Verificado: jest reglas-nuevas 9/9, `arranque-di.spec.ts`, tsc exit 0. Antes de esta tanda, sobre 931eeca3b: suite completa API 8,074 pasan (única falla real: `vence-al-terminar-su-dia`, la conocida de Windows; 4 suites dieron tiempo agotado con la máquina cargada y pasan solas 80/80) y web 2,602/2,602.
  - DESPLIEGUE: Adam dio el OK el 28-11 (14:22 México) por el chat general; el modo automático bloqueó el SSH de despliegue. Se le pidió confirmarlo en el hilo o correr él el comando. Comparado contra producción: main no trae ninguna migración sin aplicar. Para que la versión salga en /health hay que exportar GIT_SHA y BUILD_TIME antes de `/root/desplegar-cuando-libre.sh` (ese script no los pone; `deploy/update.sh` sí).
  - Paridad: Web no aplica · API hecho · Android no aplica · iOS no aplica.

- **28-11 ~15:10 México (claude-code) — Nexara Piloto, ola 1, tanda 10: relleno de la complejidad sugerida. Solo API; sin migraciones; SIN DESPLEGAR.**
  - Hecho: `ai/complejidad/relleno-complejidad.service.ts` y `POST /api/ai/complejidad/relleno` (CONSOLE_ADMIN + dirección/desarrollo). Body `{ desdeId, hastaId?, limite? (1-40, 20), aplicar? }`. Llena SOLO `complejidadSugerida` donde está vacía (updateMany con `complejidadSugerida: null` y `companyId` en el where; `data` de una sola clave). Nunca toca complejidad, tiempos, fechas ni estatus.
  - Interruptor `ia.relleno_complejidad.modo`: sin fila = `observar` (cuenta candidatas, no llama a la IA ni escribe); `activo` + `aplicar: true` escribe; `apagado` = 403. Se detiene en la primera `ia_no_disponible`. Pausa de 700 ms entre llamadas; una corrida a la vez (409). Proceso en la puerta: `complejidad-relleno`. No corre solo.
  - Para producción (con OK de Adam, tras desplegar): rango 713 a 840 (128 actividades del 23 al 28-11, costo ≈ 0.013 USD); el plan trae la huella md5 de lo que no debe cambiar (`ver-cambio.cjs compuerta-ia 7`).
  - Verificado: jest ai 524 (incluye 5 pruebas nuevas), `arranque-di.spec.ts`, tsc exit 0. `ai.controller.salud.spec.ts` recibió el proveedor nuevo.
  - Paridad: Web no aplica (la ficha ya enseña «La IA sugirió…») · API hecho · Android no aplica · iOS no aplica.

- **28-11 ~14:40 México (claude-code) — Nexara Piloto, ola 1, tanda 17: «Programar actividades del proyecto» por día. API y web; sin migraciones; SIN DESPLEGAR.**
  - Por qué: estaba roto desde el 20-11. Mandaba el periodo entero de la etapa y `validarUnSoloDia` respondía 422 a cualquier etapa de más de un día.
  - Hecho (API): `projects/proyecto-programacion-dias.ts` (puro: `diasDeEtapa` lun-vie, `planearDias`, `serieDeEtapa`, `cubreDia`). `proyecto-programacion.service.ts` crea UNA actividad por día de trabajo (título «… · día i de n», serie `proy-<id>-e<hito>[-s<sitio>]`, 420 min fijos, `{ sinAviso: true, tiempoFijoMin: 420 }`), omite los días ya cubiertos, sigue si un día falla (`fallidas` en la respuesta) y manda UN aviso por persona. El tope de 200 se cuenta por día y antes de crear. `sugerida` ahora mira si falta algún día.
  - Hecho (web): `ProgramarActividades.tsx` cuenta por día (`diasDeTrabajo`, `contarActividades`, `TOPE_ACTIVIDADES`), cambia el subtítulo y el botón, y enseña las fallidas. `lib/proyectos-api.ts`: `fallidas?`.
  - Verificado: jest projects 128/128 (incluye que lo enviado pasa `completarTiempos` + `validarUnSoloDia`), `arranque-di.spec.ts`, tsc API y web exit 0, vitest proyectos 34/34. NO se probó contra Postgres real (el plan lo pedía): antes de usarlo en producción conviene programar un proyecto de la empresa Demo.
  - Paridad: Web hecho · API hecho · Android no aplica · iOS no aplica (las apps no tienen esta pantalla; las actividades creadas les llegan como cualquier otra).

- **28-11 ~13:55 México (claude-code) — Nexara Piloto, ola 1, tanda 16: salud para el monitor. API y compose; sin migraciones; SIN DESPLEGAR.**
  - Hecho: `GET /api/health/integraciones` y `/api/health/integraciones/:id` (tareas, ct, integra-sync, integra-push, ia, disco, respaldo, cola). Archivos nuevos en `apps/api/src/health/`: `llave-salud.guard.ts`, `salud-integraciones.ts` (evaluadores puros y umbrales), `salud-integraciones.service.ts` (consultas con tope de 3 s y memoria de 30 s), `estado.controller.ts`. `health.module.ts` los registra; el compose pasa `HEALTH_READ_TOKEN`.
  - Llave: sin `HEALTH_READ_TOKEN` (o con menos de 32 caracteres) las rutas dan 404; llave en `X-Health-Token` o Bearer, comparación en tiempo constante. La genera y la pone quien despliegue (`openssl rand -hex 32` en `deploy/.env.nexara`); yo no abrí secretos.
  - Reglas: 503 solo con un rojo EXIGIDO. Exigidos de fábrica: tareas, ct, integra-sync, disco, cola. En aviso hasta `salud.<id>.exigido = true` en system_settings: integra-push, ia, respaldo. Una consulta que falla da aviso «sin dato», nunca 503. La respuesta no lleva nombres, correos ni textos de error.
  - Diferencias con el plan: la IA se lee de la compuerta (`ClaudeService.compuerta.instantanea()`, pedida con ModuleRef para no importar AiModule), no hay `estado-ia.ts`. `respaldo` responde «desconocido» hasta la tanda 21. integra-sync cuenta solo corridas OK, así las RUNNING colgadas no estorban.
  - Verificado: jest health 19/19, `arranque-di.spec.ts` verde, common+pulso+jobs 1736 pasan (solo el rojo conocido de `vence-al-terminar-su-dia`), `tsc --noEmit` exit 0.
  - Pendiente: las 8 sondas en `C:/dev/apps/MONITOR-app/generar-config.mjs` (otro repo, su propio commit) y publicar el monitor, con OK de Adam.
  - Paridad: Web no aplica · API hecho · Android no aplica · iOS no aplica (rutas solo para el monitor).

- **28-11 ~13:20 México (claude-code) — Nexara Piloto, ola 1, tanda 14: caja negra de errores. Solo API; sin migraciones; SIN DESPLEGAR.**
  - Hecho: `common/caja-negra/` (`acumulador-hora.ts` puro, `caja-negra.service.ts`, `caja-negra.module.ts` @Global con `GET /api/audit/caja-negra?horas=24`, CONSOLE_ADMIN). El filtro global (`AllExceptionsFilter`, 2.º argumento opcional; `APP_FILTER` en `app.module.ts` ahora inyecta `CajaNegraService`) le pasa cada rechazo salvo el 404 de escáneres. Cada 10 min baja un renglón por error distinto a `audit_logs` (`entityType CajaNegra`, `action ERR_HORA`, `source caja-negra`, sin empresa ni usuario): veces, personas distintas (solo el número), anónimos, primera/última y commit. Quien lee suma los tramos.
  - Interruptor `piloto.caja_negra`: sin fila = `observar` (una línea en el log por tramo, NO escribe en la base); `activo` guarda; `apagado` tira. `CAJA_NEGRA=0` la apaga sin consultar. Sin `@Cron` (setInterval sin referencia), así que no va al catálogo de tareas. Tope 400 errores distintos por hora (lo demás al renglón «desbordado»).
  - `AuditService.query/exportCsv` ya no enseñan renglones `CajaNegra` salvo que se pidan por `entityType`. La purga de retención de auditoría los borra igual que al resto.
  - Verificado: jest caja-negra + errors + audit + `arranque-di.spec.ts` 322/322; `tsc --noEmit` de la API exit 0.
  - Queda fuera (parte D del plan): guardar también los `POST_DENIED` del interceptor. Siguiente: tandas 10, 12–13, 16–18, 20.
  - Paridad: Web no aplica (aún sin pantalla; llega con el Centro de control) · API hecho · Android no aplica · iOS no aplica (es interno de administración).

- **28-11 ~12:15 México (claude-code) — Nexara Piloto, ola 1, tanda 15: versión visible. API, web y despliegue; sin migraciones; SIN DESPLEGAR.**
  - `deploy/update.sh` exporta `GIT_SHA` (con `-sucio` si el árbol del servidor tiene cambios) y `BUILD_TIME`; los dos Dockerfile los reciben como `ARG` al FINAL de la etapa runner (para no invalidar la caché de `npm ci` ni del build) y el compose los pasa en `build.args`.
  - API: `common/version.ts` (`versionActual`); `GET /api/health/live` agrega `version` (los 8 primeros caracteres) y `construidoAt`; `GET /api/health` agrega el indicador `version`. Web: la imagen escribe `public/version.json` (el middleware deja pasar los `.json`; hay prueba).
  - Cómo leerlo: es el commit con que se construyó ESA imagen; un despliegue que no reconstruye la API conserva el anterior.
  - Al desplegar: `update.sh` reconstruye API y web cuando cambian `deploy/docker/` o el compose; en este despliegue ya se iban a reconstruir las dos porque la ola 1 toca ambas. Revisar `df -h` antes (disco al 87 %). Comprobar después: `curl https://api.nexara.com.mx/api/health/live` trae `version` igual a `git rev-parse --short=8 HEAD` del servidor y `https://app.nexara.com.mx/version.json` trae el de la web.
  - Verificado: jest de health, `common/version` y la guardiana de arranque (12 en verde); vitest de `middleware-version.spec.ts`; `typecheck:api` en cero; `bash -n deploy/update.sh`; `docker compose config` muestra los dos args en api y web. NO verificado: `docker buildx build --check` de los dos Dockerfile, porque Docker Desktop estaba apagado en la laptop.
  - Paridad: API hecho · Web hecho · Android e iOS no aplican.

- **28-11 ~10:30 México (claude-code) — Nexara Piloto, ola 1, tanda 11 (parte 1): «Mis actividades» pide a la base solo lo que se muestra. Solo API; sin migraciones; SIN DESPLEGAR.**
  - 92f2bfb35: `me/lo-que-se-muestra.ts` (`loQueSeMuestra`, `esCerradaParaLaCola`) filtra en la consulta lo abierto, lo cerrado hoy (día de México) y lo «No cumplida» de 7 días. Es un superconjunto de lo que `list()` filtra después; el filtrado en memoria no se tocó y la respuesta es la misma. Se agregó `orderBy asignadoAt desc` al `take 300`.
  - Comprobado en producción, solo lectura: de 816 asignaciones vigentes la pantalla enseña 19; el filtro trae 19, con 0 perdidas y 0 de más.
  - Mide por dentro: si la lista tarda más de 700 ms deja una línea `me/activities lento: filas=… consulta=… sesiones=… armado=…`. Tras desplegar, comparar contra la línea base del log de Traefik (mediana 861 ms, p90 1,670, 38 % de 1 s o más); meta: mediana menor a 300 ms en hora pico. Si no baja, el cuello es el proceso único de Node o el abanico de recargas por `entity:updated`, no la base.
  - Falta de la tanda 11: [arreglos-chicos#5] (quién revisa al revisor), que necesita la decisión de Adam sobre quién revisa al director de operaciones.
  - Verificado: `typecheck:api` en cero; jest de `src/me`: 36 suites, 381 en verde.
  - Paridad: API hecho · Web, Android e iOS no aplican (mismo contrato).

- **28-11 ~10:05 México (claude-code) — Nexara Piloto, ola 1, tanda 8 (parte 1 y 6). API y web; sin migraciones; SIN DESPLEGAR.**
  - 99c25f268 rechazos que dicen qué hacer: `activities/evidence/evidencia-mensajes.ts` (evidencia en revisión o aprobada, actividad aprobada, cancelada o «No cumplida», foto de entrada ya guardada, paso equivocado con «primero…» o «este paso ya se envió, sigue con…»), `activities/actividad-un-solo-dia.ts` (tres textos por causa: varios días, días distintos, tiempo que no cabe, dicho en horas) y `attendance/mensajes-checada.ts` (entrada, salida y comida repetidas). Mismos códigos HTTP; cada rechazo lleva `code` estable (`{ message, code }`).
  - Cuidado al tocar textos de checada: las apps publicadas eligen pantalla leyendo palabras del mensaje. Los dos textos de checada conservan el de antes como prefijo, ninguno contiene `FRASES_QUE_LAS_APPS_LEEN` (hay prueba) y el de fin de semana (`guardias/guardias-reglas.ts`) no se tocó.
  - ba9ba6de7 web: `lib/actividad-un-solo-dia.ts` usa los mismos tres textos, con prueba de paridad contra el archivo de la API.
  - Falta de la tanda 8: [reglas-que-se-explican#7] (la web no debe ofrecer captura en actividades cerradas y recargar sola ante «ya está guardado»); cambia qué botones se ven, conviene enseñárselo a Adam.
  - Verificado: `typecheck:api` en cero; jest de attendance, evidencias, un solo día, activities y common/errors: 64 suites, 779 en verde; vitest del archivo web y de `ops-activity-form`: 37 en verde.
  - Paridad: API hecho · Web hecho (muestra `message`; un solo día alineado) · Android e iOS hecho sin publicar (muestran `message` tal cual); leer `code` queda para las apps 1.6.

- **28-11 ~05:30 México (claude-code) — Nexara Piloto, ola 1, tandas 4, 5, 6, 7 y 9 (diez commits en main, SIN DESPLEGAR, sin migraciones).** Verificado: typecheck:api y typecheck:web en cero; jest de las áreas tocadas 415 suites y 5,662 pruebas en verde, 1 roja ya conocida y ajena (common/time/vence-al-terminar-su-dia, barra invertida de Windows). Cada cambio pasó por un revisor independiente y el integrador comprobó cada commit con typecheck y jest de su área.
  - **3280f6bc2 pulso-y-version#1 — latido de las tareas programadas.** Las 62 tareas @Cron pasan por runScheduledJob, que deja en memoria inicio, fin, error saneado (primera línea, sin correos ni tokens), vueltas saltadas y las últimas 10 corridas. Cada una tiene name único y fila en `common/cron/tareas-catalogo.ts` (periodo, zona, grupo, qué hace, `critica` propuesta en 10 tareas: Adam la confirma). Regla para todo @Cron nuevo, que hace cumplir `tareas-catalogo.spec.ts` en CI: name único, cuerpo dentro de runScheduledJob, fila con el mismo horario y los interruptores DENTRO del trabajo (apagada a propósito la tarea sigue latiendo ok). Interruptor: solo `PULSO_LATIDO=0` en el entorno lo apaga; por omisión encendido. Se enciende o apaga recreando el contenedor. Nada vigila todavía el latido. Verificar tras desplegar: `docker logs nexara-api --since 10m | grep "Tarea"` debe mostrar las 62 por nombre con su duración. Límite sabido: vive en memoria y se borra en cada despliegue (las tareas de más de 1 hora salen sin_datos, que nunca cuenta como falla) hasta la tanda con migración. Paridad: API hecho · Web, Android, iOS no aplican (registro interno sin pantalla ni contrato).
  - **94174e8e5 pulso-y-version#2 — vigilante de tareas y GET /api/pulso/tareas.** Cada 5 minutos evalúa el latido contra el catálogo y deja UN solo `[PULSO] Tarea "x" está atrasada` por tarea (y uno de «recuperada»); publica los medidores `pulso_tareas_atrasadas` y `pulso_tareas_criticas_rojas`. No escribe en la base ni manda mensajes. `GET /api/pulso/tareas` (administradores de consola) devuelve una fila por tarea del catálogo con su estado evaluado. Interruptor: `pulso.vigilante` (apagado | observar | activo), por omisión APAGADO. Se enciende después de desplegar, con OK de Adam: `PUT /api/settings {key:'pulso.vigilante', value:'observar', category:'piloto'}` (30 s en cada contenedor). Verificar: con sesión de administrador, GET /api/pulso/tareas; las tareas diarias salen sin_datos hasta que el latido se guarde en tabla. Aún no hay aviso a una persona: es la comprobación de salud. Sin candado entre procesos: con dos contenedores (relevo) cada uno avisaría una vez. Paridad: API hecho · Web pendiente (centro de control, ola 2) · Android e iOS no aplican.
  - **0dd574e0c pulso-y-version#6 — una sola purga de la bitácora.** Se borró `audit-cleanup` (90 días) y quedó `AuditService.purgaProgramada`: domingos 04:15 México, por lotes de 5,000 con tope de 40 por corrida (200,000 filas), con la retención configurable. Interruptor/valor: `system_settings.audit.retencion_dias`, por omisión 90 (piso 30, techo 3650); un valor mal escrito nunca borra de más: usa el último número válido y, si no hay, no borra y la tarea falla a la vista. Se fija sin desplegar con `apps/api/scripts/set-retencion-bitacora.sql` o `PUT /api/settings` con esa clave. `POST /audit/purge` sin `days` rige la retención configurada (antes 365). Verificar solo en lectura: `select count(*) from audit_logs where "createdAt" < now() - interval '90 days'` debe seguir en 0; el domingo siguiente al 25-12 debe aparecer en el log `Bitácora: N registros…`. No probar POST /audit/purge en producción. Ojo: el tope de 200,000 filas por semana puede quedarse corto si entran unas 67,000 por día; borrar el ruido ya acumulado sigue siendo la tanda 19 con respaldo y OK expreso. Paridad: API hecho · Web, Android, iOS no aplican.
  - **178789d14 pulso-y-version#7 — fallidos de la cola y estadísticas.** `GET /jobs/dlq` junta lo que anotó este proceso (anillo de 200 en `pulso/fallos-cola.ts`, error saneado y solo nombres de las llaves del payload) y lo que BullMQ guarda por cola en Redis; `GET /jobs/stats/detalle` (administradores) da por cola esperando, activos, demorados, fallidos y workers, y la memoria y política de Redis; lo no leído sale null y un Redis mudo no cuelga la petición (plazo único de 3 s). Sin interruptor. Verificar tras desplegar con sesión de administrador: dlq incluye fallidos aunque la API acabe de reiniciar y stats/detalle muestra workers conectados. PROPUESTA sin hacer (necesita OK de Adam): Redis en `noeviction`, en caliente `docker exec nexara-redis redis-cli config set maxmemory-policy noeviction` (no persiste; para que persista, línea 30 de `deploy/docker-compose.nexara.yml` y recrear solo Redis con `up -d --no-deps redis`). Los fallidos de las colas `unico` siguen perdiéndose en cada reinicio hasta volcar el anillo a tabla. Paridad: API hecho · Web, Android, iOS no aplican.
  - **26658f3fa compuerta-ia#1 — corte de circuito de la IA.** Tres fallos seguidos de llave, token, proyecto desactivado o presupuesto abren la caída; una sonda de 16 tokens (proceso `nexara-sonda`, esperas de 5, 10, 20 y 30 min, y una cada 30 min aunque nadie use la IA) la cierra. Las fallas salen como 503 con `code: IA_NO_DISPONIBLE`. Interruptor: `ia.compuerta.modo`, por omisión (sin fila) OBSERVAR (cuenta y avisa en el log, nunca bloquea); apagado no cuenta nada; ACTIVO niega las llamadas durante la caída. `ia.topes.modo` e `ia.relleno_complejidad.modo` ya se leen pero nada los consume todavía. Se cambia con `PUT /settings {key:'ia.compuerta.modo', value:'activo'|'observar'|'apagado', category:'ia'}` (30 s). Verificar tras desplegar: en el libro de la puerta aparece `nexara-sonda` cada 30 min y en `docker logs nexara-api` una sola línea `[Compuerta IA] CAIDA` o `VOLVIO` por episodio. PENDIENTE antes de fiarse de la sonda: probar a mano UNA vez contra la puerta que max_tokens 16 con thinking disabled devuelve 200 en Haiku 5.5 (si la rechaza, subir a 32). La sonda no corre en el contenedor de relevo. Paridad: API hecho · Web, Android, iOS no aplican.
  - **304e9b1f3 compuerta-ia#2 — cupo diario honesto.** El día del cupo de la IA ya cambia a las 00:00 de México (antes a las 18:00) y lo que la puerta no cobra (401, 403, presupuesto agotado, saturación, modelo no permitido, 413) devuelve su cupo; 5xx, tiempo agotado y respuestas cortadas lo conservan. El chat del asistente devuelve el cupo de la persona y de la empresa. Sin interruptor (corrige un contador); se revierte revirtiendo el commit. Ojo: con la llave muerta y la compuerta en observar ya no hay freno por cantidad, el único tope es el de 60 por minuto de la puerta. Los cupos siguen en memoria. Verificar: con 401 el log no debe mostrar «tope diario» y el día cambia a medianoche de México. Paridad: API hecho · Web, Android, iOS no aplican (el texto del tope no cambia).
  - **33fb674c1 compuerta-ia#5 — cuando la IA no está, una frase en español sencillo.** Complejidad devuelve `disponible`, `motivo` y `mensaje` («Sugerencia no disponible por ahora: elige tú el nivel.»); Asignar con IA explica por qué no está; el chat contesta «asígnale a…» sin lanzar; la revisión de actividades ya no pega el detalle técnico; la póliza de buzón-sat recibe la empresa real y, sin IA, queda en confianza baja, con freno propio (20 por minuto y 60 por día por empresa); una lectura de tiempos que falló por la IA ya no se guarda 30 minutos. El 401 dice «La IA no está disponible por ahora: ya se avisó al administrador.» sin nombrar variables. Sin interruptor. No desplegar sin el commit de la tarjeta de aviso: la frase promete un aviso al administrador. Los 107 + 21 actividades sin complejidad (ids 713 a 840) se rellenan en la tanda 10. Paridad: API hecho · Web hecha en el commit siguiente · Android e iOS pendientes (tren de apps 1.6: el mensaje nuevo de complejidad no se ve, con app vieja todo se ve como hoy).
  - **37cef86bf compuerta-ia#6 — web.** La caja de la sugerencia de complejidad muestra la frase de la API o, si la consulta falla, «Sugerencia no disponible por ahora: elige tú el nivel.»; los cuatro botones de nivel siguen decidiendo. Asignar con IA muestra el aviso de la API en vez de esconderse. Sin interruptor. Falta mirarlo a 390 y 1536 px antes de desplegar (reutiliza la caja `.sugerencia`). Paridad: Web hecho · API hecho (commit anterior) · Android e iOS pendientes (tren 1.6, solo mostrar el texto).
  - **bf8d467de compuerta-ia#3 — tarjeta cuando la IA cae y cuando vuelve.** Con la compuerta en observar o activo deja UNA tarjeta informativa por episodio (categoría `ia-estado`, IA_CAIDA o IA_VOLVIO, `entrega: 'siempre'`, misma collapseKey) en el centro de avisos de la cuenta de desarrollo: mira la última tarjeta de cada persona, una caída sin cerrar de más de 12 horas ya no tapa otra y, si el API se reinicia cuando la IA ya volvió, manda el «volvió» que faltaba. Interruptor `ia.aviso_direccion.modo`, por omisión APAGADO: en observar solo anota en el log a cuántas personas les llegaría; en activo llega también a CEO y directores reales de la empresa predeterminada de gerencia@ (`PUT /api/settings {key:'ia.aviso_direccion.modo', value:'observar'|'activo', category:'piloto'}`; conviene observar primero y confirmar que esa empresa es la regla correcta). La tarjeta de desarrollo NO tiene interruptor propio: se quita apagando toda la compuerta. Sin freno contra una IA que sube y baja. Verificar: `nxsql "select \"entityType\",\"createdAt\" from \"Notification\" where category='ia-estado' order by id desc limit 5"`. Con dos contenedores en el mismo milisegundo (relevo) cada uno puede crear la suya. Paridad: API hecho · Web hecha sin código (llega por el centro de avisos) · Android e iOS no aplican (reciben el aviso como cualquier notificación).
  - **dcbc8117a compuerta-ia#4 — GET /ai/salud.** Solo lectura. Estado real de la IA (ok, caida, sondeando, con_fallos, sin_configurar, sin_vigilar), motivo, desde cuándo, última llamada buena y último fallo, resultado de la última sonda, host de la puerta (nunca llaves), cuentas de hoy por función, cupo de la empresa y señales de la base filtradas por empresa (complejidad por día, reuniones con error de IA, usos de vehículo sin IA). Lo ve solo dirección o la cuenta de desarrollo (console.admin solo no basta). Sin interruptor ni pantalla (la dibujará el centro de control de la ola 2). PENDIENTE: confirmar con una sesión real que el token de dirección trae console.admin; si no, el @RBAC da 403 antes de la regla y hay que cambiar el permiso de la ruta. Verificar tras desplegar con sesión de desarrollo: GET /api/ai/salud; `complejidadPorDia` del 28-11 en adelante debe mostrar conSugerencia casi igual a total (el 23 al 27-11 aparecerá 14/0, 23/0, 28/0, 24/0, 26/0 y 13/0). El estado es de memoria de cada proceso. Paridad: API hecho · Web pendiente a propósito (ola 2) · Android e iOS no aplican.
  - **Antes de desplegar (todo con OK de Adam):** el primer despliegue arrastra también «Deshacer» (014f8ae27) y los siete cambios de las tandas 1 a 3. La API arranca con un módulo nuevo (PulsoModule, colgado de HealthModule) y AiModule importa NotificationsModule: el arranque se comprobó con la guardiana nueva `apps/api/src/arranque-di.spec.ts` (7d7d3a6fd), que compila el AppModule completo y falla si a un módulo le falta un proveedor; aun así mirar el log al levantar. Todo lo que actúa nace apagado u observar: vigilante apagado, compuerta en observar, aviso a dirección apagado. Decisiones de Adam abiertas: criticidad de las 10 tareas críticas, cuándo encender el vigilante y la compuerta en activo, aviso a dirección, número de días de retención de la bitácora y Redis en noeviction. Rojas conocidas: common/time/vence-al-terminar-su-dia (Windows). Un solo escritor sobre tareas-catalogo.ts: la tanda 21 agrega `pulso:limpieza` y `externo:respaldo-nexara`; todo @Cron nuevo debe llevar name, runScheduledJob y fila en el catálogo o la guardiana lo detiene.
  - Lo que sigue: tandas 8 y 10 a 20 según `plan-ola1-detalle.md` (`node herramientas/ver-cambio.cjs tanda N`). Falta la tanda 8 (textos que dicen qué hacer), 10 (relleno de complejidad), 11 («Mis actividades» rápido y revisor del revisor), 12 y 13 (reglas en aprendizaje), 14 (caja negra), 15 y 16 (versión visible y salud para Gatus), 17 (programar actividades por día), 18 (Integra, inerte) y 20 (reporte de la puerta). La 19 es borrado de datos y la 21 migraciones: las dos piden OK expreso de Adam.

- **28-11 ~03:10 México (claude-code) — Nexara Piloto, ola 1, tandas 1 a 3 (siete cambios). Solo API; sin migraciones; SIN DESPLEGAR (pide OK de Adam; el primer despliegue arrastra también «Deshacer», 014f8ae27).**
  - Adam aprobó el bosquejo el 28-11 («ya está… empiézalo a implementar»). Plan completo de la ola 1, 21 tandas con dueño de archivo y orden: `C:\dev\datos\proyectos-claude\nexara\propuesta-autocorreccion-2026-11-27\plan-ola1-detalle.md` (`node herramientas/ver-cambio.cjs lista | tanda N | <paquete> <n>`). Las tandas 4 a 20 no llevan migración; la 21 junta todas las migraciones y NO se sube a main sin su OK.
  - 0bd5d4980 avisos: marcar como leído o borrar un aviso sin empresa ya no da 500 (8,598 de 35,244 avisos estaban así). Ahora el borrado sí borra esos avisos; un cron puede volver a crear el suyo.
  - 5651f2a93 kpi: la foto horaria cuenta «En Proceso» con la constante de `activity-status.ts` (guardaba 0 en sus 1,514 filas).
  - bc791df16 auditoría: las escrituras SIN autor de 12 modelos de sincronización (CT e INTEGRA) ya no llenan `audit_logs` ni avisan por socket. Salida de emergencia: `AUDIT_SYNC_SIN_AUTOR=1` y recrear el contenedor. Lo ya guardado NO se borra (eso es la tanda 19, con OK expreso).
  - 780f3550d CT: el log de la sincronización dice qué campos cambian y en cuántas filas (`CT sync OK … cambiosPorCampo`), para decidir después el arreglo del vaivén.
  - 9d2b302b3 y 3d1f50fc4 errores y privacidad: `common/errors/normalizar.ts` y `mascara-log.ts`; la bitácora de rechazos guarda `httpStatus`, `codigo` e `interno` sin valores; el log ya no lleva JWT, correos, GPS, fotos ni tokens de ruta (muestra la forma del cuerpo, no sus valores). La respuesta al cliente no cambia. Avisar a Adam antes de desplegar: depurar pasa a apoyarse en el código de error, no en el cuerpo.
  - caa86fa7c y a7ab9b1d2 piloto: `common/piloto/interruptor-piloto.ts` es el ÚNICO lector de interruptores (apagado | observar | activo, caché 30 s, lee cualquier fila con esa clave sin importar empresa). Sin fila = la omisión de quien llama; fila mal escrita = apagado siempre. Todo lo nuevo que actúe lo usa; no crear otro lector. También `destinatarios.ts` y `base-desechable.ts` (pruebas contra Postgres con `NEXARA_PRUEBAS_URL`).
  - Verificado: `typecheck:api` en cero; jest de notifications, common/cron, prisma, audit, common/errors, common/piloto, smart-quote, common/files y proceso-tiempos: 43 suites, 728 en verde, 9 omitidas (Postgres real). Cada cambio pasó por un revisor independiente; dos se corrigieron (regex cuadrática sin tope en el normalizador; `portalPassword` que se escapaba de la lista de tachado).
  - Pendiente y sabido: el token de `/api/cotizaciones/public/<token>/sign` sigue quedando en `audit_logs.changes.path` (se resuelve en la tanda 14); el índice único viejo `system_settings_key_key` puede impedir una fila por empresa (necesita migración); UPDATE de saneamiento de los 8,598 avisos sin empresa (dato de producción, OK de Adam).
  - Paridad: API hecho · Web, Android e iOS no aplican (no cambia ningún contrato HTTP).

- **28-11 ~00:40 México (claude-code) — «Deshacer» estilo Instagram en web, API, Android e iOS. Sin migraciones; SIN DESPLEGAR ni publicar (pide OK nuevo de Adam).**
  - Qué lo tiene: asignar o autoasignar una actividad (también la serie de varios días, de un toque), pedir un viático, asignar viáticos (uno o en lote) y, en la web, cada foto de evidencia libre que se sube. Sale abajo un aviso oscuro con «Deshacer» y una barra de 5 s (en web se pausa con el ratón encima).
  - API: `POST /deshacer {tipo: 'actividad'|'viatico', ids}` (`src/deshacer`). Quien lo hizo: dentro de 15 s en el servidor (5 visibles + margen por mala señal). Después: solo un superior suyo por organigrama (`managerId` hacia arriba), Christian o desarrollo. 410 plazo vencido, 409 ya avanzó (actividad empezada, con foto de entrada o sesiones; viático aprobado, pagado o asentado), 403 no es suyo. Todo o nada en transacción; doble toque responde bien. Actividad: borrado lógico con `deletedById`; sus viáticos pendientes también se retiran. Viático: borrado lógico y se borra su reparto. Hora de la actividad = `asignadoAt` del equipo (no `fechaAsignacion`, que la manda el cliente).
  - Avisos diferidos (`deshacer/aviso-diferido.ts`): el push de asignación, el aviso a Luis, el de sumar equipo y los de viáticos (y la autoaprobación) salen a los 7 s y solo si no se deshizo. `DESHACER_AVISO_MS` lo cambia; en pruebas es 0. Si el contenedor se reinicia en esos 7 s, ese aviso se pierde (el alta no). Si un superior deshace tarde, se avisa como cancelación a quien la tenía.
  - Web: `components/AvisoDeshacer.tsx` (montado dentro de `ToastViewport`), `lib/deshacer-api.ts`; conectado en `OpsActivityForm` (con `onDeshecho` en asignar y mis-actividades/nueva), viáticos y `ActivityEvidenceFlow`.
  - Android: `data/deshacer/Deshacer.kt` + `ui/deshacer/AvisoDeshacerHost.kt` sobre toda la app; `/deshacer` nunca se encola sin red. iOS: `Data/Deshacer.swift` + `UI/Common/AvisoDeshacer.swift` (`.avisoDeshacer()` en la raíz), mismo «solo en línea».
  - Falta (siguiente ola, si Adam quiere): botón «Deshacer alta» para superiores en la ficha de la actividad (hoy la API ya lo permite, pero en pantalla solo sale el aviso de 5 s a quien la hizo); fotos de evidencia en las apps (ya se pueden quitar a mano); cotizaciones, gastos y chat.
  - Verificado: jest API deshacer+actividades+viáticos+common 1,868 de 1,869 (la roja es `vence-al-terminar-su-dia`, rutas con `\` en Windows, ya conocida); tsc API y web limpios; vitest web completo 323 archivos en verde; Android `testDebugUnitTest` en verde; aviso revisado a 390 y 1536 px (capturas en `C:\dev\datos\proyectos-claude\nexara\deshacer-2026-11-28`). iOS no se compila en Windows: lo compila el flujo de capturas de paridad en la Mac de GitHub al subir.
  - Paridad: API hecho · Web hecho · Android hecho · iOS hecho (sin compilar aquí).

- **27-11 ~23:05 México (claude-code) — Propuesta «Nexara que se corrige sola». Solo análisis: sin código, sin migraciones, sin desplegar.**
  - 10 funciones de automatización en 4 olas (vigilante de datos con bandeja «Por corregir», parte diario, alarma de dinero raro, leer tickets y facturas, aprender de correcciones, primera revisión de evidencias, «Pregúntale a Nexara», cotización al cobro, predicción sin IA, alarma de integraciones caídas). Estimado ~3 USD/mes de API; tope actual en la puerta 5.
  - Web pública: «Ensamble» sí está en producción y no hay nada de `app/(sitio)` sin salir. Adam la ve igual porque es foto + CSS; pide motion graphics y 3D. Se puede con Blender, los motores del estudio de Zynora, Real-ESRGAN y ffmpeg, sin costo.
  - Documento: https://claude.ai/artifact/2gDqVGYRTvdu2PsNyyDQqE · copia en `C:\dev\datos\proyectos-claude\nexara\propuesta-autocorreccion-2026-11-27\PROPUESTA.md`.
  - Espera de Adam: llave nueva de Anthropic (la IA de producción sigue en 401 desde el 21-11), OK para la ola 1, OK para la muestra del inicio en 3D y las 10 ideas de ChatGPT (no están en la PC).
  - Paridad: Web, API, Android e iOS no aplican (no hubo cambio de producto).

## Turno claude-code - 27-11-2026: datos fuera del repo

- Pedido de Adam: salieron listas de personas (auditoria de organigrama, usuarios retirados, jefes) y un revisor de cuentas de prueba; copias locales en `C:\dev\secrets\nexara\datos-fuera-del-repo-2026-11-25`. `nexara.sh` ya no trae `cleanup-users`, `delete-ghost-users` ni `audit-users`.
- Los correos que el codigo usa para permisos se quedan. Sin cambios de producto ni migraciones. Historial sin tocar.

- **27-11 ~16:35 México (claude-code) — Apps 1.5.0 enviadas a revisión en las dos tiendas, con OK de Adam.**
  - iOS 1.5.0 (18): WAITING_FOR_REVIEW (subida por ios-testflight.yml, run 46074789773). Android 1.5.0 (25): producción, lanzamiento completo, «Cambios en revisión»; se libera sola al aprobarse (publicación gestionada apagada). Mapping en `apps/mobile-native/play-releases/mapping-v25-1.5.0.txt` (fuera de git).
  - Siguientes números libres: Android 26, iOS build 19.
  - Pruebas: CI verde; release de Android arranca sin fallos en emulador. NO se probó login con la cuenta de revisión ni se renovaron capturas (las de la tienda son de antes de la firma v3).

- **27-11 ~16:40 México (claude-code) — Tras un bloqueo vencido, el contador de errores al entrar empieza de cero. Solo API; sin migraciones; con OK de Adam para desplegar.**
  - Caso: Antonio (jose.ramirez@, id 39) no entraba a la web el 26-11 en la noche. No fue cambio nuestro: su contraseña es la del 23-10 y la app iOS vive de la sesión de ese día. Traía 5 fallos del 26-10 y su primer error lo bloqueó otra vez 15 min.
  - Arreglo: `common/security/fallos-login.ts` (`fallosVigentes`) en `auth.service` (contraseña y MFA) y en la bóveda (`account-access`). Al fallar se borra el bloqueo vencido junto con sus fallos (`lockedUntil: null`), para que el contador siga sumando.
  - Verificado: jest de auth, account-access y users 162/162 (incluye `fallos-tras-bloqueo.spec.ts`), tsc limpio.
  - Paridad: API hecho · Web, Android e iOS no aplican (usan el mismo `POST /auth/login`).

- **26-11 ~15:10 México (claude-code) — Autoasignarse una actividad de día completo fallaba con «Las actividades son de un solo día». API y web; sin migraciones; DESPLEGADO 26-11 21:18 UTC con OK de Adam (API_LISTO, WEB_LISTO; caso de Mónica pasa en prod).**
  - Causa: `validarUnSoloDia` recortaba el texto ISO para sacar el día. La entrega que el servidor calcula para quien llega a la salida (18:00 México) es `…T00:00:00.000Z` del día siguiente, y se leía como otro día. Pasaba desde el despliegue del 25-11 20:37 UTC.
  - Afectados en bitácora (25-11 y 26-11): Mónica (soluciones@), Jorge Plácido, Salvador Hernández, Alejandro González y Luis (en `/api/activities`); 41 intentos rechazados. Ningún dato que corregir: las altas no se guardaron.
  - Arreglo: las fechas con hora se leen en hora de México (`workDateKey`); solo un `AAAA-MM-DD` se toma tal cual. Igual en `apps/web/lib/actividad-un-solo-dia.ts`. Reproducido en producción con el servicio real antes del arreglo.
  - Visto de paso: en producción la IA de complejidad dice «ANTHROPIC_API_KEY inválida» (token de la puerta). No se tocó.
  - Verificado: jest de activities 598/598 y me/ 413, vitest del archivo web, tsc de API y web limpios.
  - Paridad: API hecho · Web hecho · Android e iOS no aplican (solo muestran el texto; la regla vive en la API).

- **25-11 ~14:20 México (claude-code) — El pago semanal y la lista de pagos son uno solo: no se puede pagar doble por ningún lado. Sin migraciones.**
  - Al completar el saldo en «Pago», queda una línea en la lista por lo que de verdad se pagó (usa el Borrador del cierre si existe), se marca «Pagado» y se asienta su póliza. Si la póliza falla, el pago queda registrado y se avisa; se reintenta marcándolo en la lista.
  - Lo pagado en la lista cuenta en «Pago» leyendo el dato de hoy, no la foto del cierre. Con un pago a medias en «Pago», la lista no deja marcarlo. Anular en la lista libera el saldo. Un solo candado: `employee-payments/pago-candado.ts`.
  - `markPagado` aparta el pago antes de la póliza y lo regresa si falla: dos «Marcar pagado» a la vez ya no asientan dos pólizas.
  - Verificado con Postgres real: cinco pagos simultáneos, uno pasa; lista y «Pago» a la vez, uno pasa. Pendiente: deshacer un pago a medias mal capturado (hoy no se puede).
  - Paridad: API hecho · Web hecho · Android hecho · iOS hecho.

- **25-11 ~11:30 México (claude-code) — Pantallas de horarios y pago semanal en web, Android e iOS, con su servidor. Maqueta aprobada por Adam. Sin migraciones; sin desplegar.**
  - Web: Asistencias → «Horarios» (por semana o el de siempre; «Mi horario» para quien no tiene gente) y Control semanal → «Pago». Panel lateral común: `components/ui/Cajon`.
  - API: el sugerido es el total del Control semanal (con extra autorizada y descuentos aceptados) y lo calcula el servidor; pagar lleva candado por persona y semana y no pasa del saldo; un pago ya marcado «Pagado» en la lista no se paga otra vez; el comprobante es privado (`control-semanal/comprobante/:id`). Horarios: los avisos miran lo ya programado, `mio`, `quitar`, sin cambiar días pasados.
  - Android: Asistencias → Horarios y Pagos a empleados → Semana. iOS: lo mismo.
  - Pendiente: probar con un usuario real; registrar un pago aquí no marca «Pagado» en la lista ni asienta póliza; publicar las apps.
  - Paridad: API hecho · Web hecho · Android hecho · iOS hecho (programar varios días y ajustar el pago, solo en web: se hacen en computadora).

- **25-11 ~10:30 México (claude-code) — Repositorio nuevo: historia sin coautores de IA y sin credenciales.**
  - Cambiaron todos los identificadores de commit (main viejo abbdcfe5e = 797f5b57a aquí). Nadie debe empujar desde un clon anterior: clonar de nuevo y reaplicar lo pendiente como parche.
  - `google-services.json` y `GoogleService-Info.plist` ya no se versionan (llaves de Google). Copias en secrets/nexara/firebase: sin la de Android no se genera un release; TestFlight usa el secreto GOOGLE_SERVICE_INFO_PLIST_BASE64.
  - Salieron de la historia los Excel de usuarios, los seeds viejos con personas y los secretos escritos. El mapa viejo → nuevo y el respaldo están fuera del repo.

- **25-11 ~10:15 México (claude-code) — Web pública rediseñada completa (todas las secciones e interiores, pedido de Adam). En main, sin desplegar; sin migraciones; espera su visto bueno visual.**
  - `components/sitio`: `EquipoVivo`, `MapaInteractivo`, `Industrias`, `Visor`, `Ampliar`, `Problemas`, `Recorrido`, `Interaccion` (`data-luz`, `data-inclina`), `pausa.ts` (`html[data-pausa]`, botón en el pie), `Explorador`, `IndiceGuia`; estilos en `vivo.module.css`, `profundo.module.css` y bloques «Lo vivo». Tablero: tocar una cámara la agranda. Contacto: elegir servicios escribe el primer renglón del mensaje; el POST no cambia. Legal: portada común, texto intacto.
  - Verificado: compilación de producción; 14 rutas en 1440, 1024, 390 y 360 px con y sin almacenamiento, sin errores ni desbordes; «reducir movimiento» y pausa detienen todo; teclado; formulario hasta el POST interceptado; 1,610 pruebas de sitio y lib (la suite web completa se corrió antes de los interiores: 2,560 + 8 del ERP por tiempo, que pasan solas).
  - Plataformas: Web hecha · API, Android e iOS: no aplica.

- **25-11 ~03:40 México (claude-code) — El seed ya no toca cuentas existentes y la lista de personas sale del repo. API y `deploy/nexara.sh`; sin migraciones; SIN DESPLEGAR.**
  - Antes: `prisma db seed` reescribía contraseña, rol, menú, jefe, bloqueo y estado de las cuentas de la plantilla, y sin variables ponía una contraseña inservible. Reproducido en base desechable.
  - Ahora, tres comandos separados sobre `prisma/seed-seguro.ts`: `prisma db seed` solo agrega roles y departamentos; `npm run seed:cuentas` da de alta las que falten; `npm run cuentas:administrar` (alinear, retirar, contrasena-inicial) cambia las pedidas. Revisa todo antes de escribir, una transacción con candado, `--simular`, y en una base en uso pide `SEED_AUTORIZAR_CUENTAS=<base>@<host>` (y `--solo` para cambiar).
  - Personas: JSON local en `SEED_PLANTILLA` (`C:\dev\secrets\nexara\seeds`), sin contraseñas. Salió `seed-demo-users.ts`, que además no compilaba.
  - `nexara.sh seed` acepta `--simular` y se niega con una imagen anterior: **no sembrar en el servidor hasta desplegar esto.**
  - Verificado: 28 pruebas + 20 contra Postgres desechable (`SEED_PRUEBAS_URL`, se saltan en CI), 8 errores provocados detectados, 18 casos con los comandos reales y copia con forma de imagen (no en Docker ni Node 22). API 6,942 de 6,943 (la roja es `vence-al-terminar-su-dia`, rutas con `\` en Windows). Web 2,566 de 2,568 con la máquina cargada; las 2 de clientes pasan solas. Tipos y build en verde.
  - Plataformas: API hecho · Web, Android e iOS no aplican (sin cambio de contrato).

- **25-11 ~02:30 México (claude-code) — Luis (Director de Operaciones) ya abre «Evidencias» en la web. Sin migraciones; web DESPLEGADA 25-11 como 97436aeb4 + este arreglo, sin Ensamble (vuelta atrás: nexara-web:prev).**
  - Causa: `ACTIVIDAD_PROPIA_PAGE_PATHS` abría `/erp/actividades/:id` pero no sus pestañas; el guard de AppShell regresaba a la pizarra. Igual para coord_admin, coord_ventas, vendedor, disenador, rh y contabilidad. La API sigue decidiendo qué actividad ve cada quien.
  - Plataformas: Web hecha · API, Android e iOS no aplican (la regla de páginas es solo web).

- **25-11 ~02:15 México (claude-code) — Web pública «Ensamble»: portada con el logo y los circuitos, noche NEXARA en todas las páginas y sitio que abre con el almacenamiento bloqueado. En main, sin desplegar; sin migraciones. Publicarla espera el visto bueno visual de Adam.**
  - Base: respaldo del 22-11 11:50 UTC. Los arreglos de las ~2 h siguientes vivían en el contenedor de nube y no están en la PC; se rehicieron los visibles: gráfica a medias, aviso de cookies que tapaba botones y formulario (`data-cede-aviso`), tablero, contraste en oscuro, cierre en teléfono, barra de 64 px. Faltan los menores (pausa global, menús táctiles, plano del simulador en teléfono, textos de botones unificados).
  - Tronaba sin almacenamiento: `LoginWelcomeBanner`, `tenant`, `install-offline-fetch`, `api-base`, `cookie-consent`, `device-identity`. Prueba: `lib/almacenamiento-bloqueado.spec.ts`.
  - 404 raíz: no cargaba `sitio-documento.css` (título invisible); ahora lo importa el layout raíz. `trazas.ts` → `trazado.ts`: chocaba con `Trazas.tsx` en Windows y no compilaba.
  - Verificado: compilación de producción, 2,545 pruebas de la web, 11 rutas en 1440, 390 y 360 px con y sin almacenamiento: sin errores ni desbordes.
  - Plataformas: Web hecha · API, Android e iOS: no aplica (sitio público).

- **25-11 ~02:10 México (claude-code) — Horario por día, actividades de un solo día y pago semanal: recuperado lo que el rebase del 22-11 dejó fuera de main (`e8da7d096`). Con OK de Adam para subir y desplegar. Tres migraciones aditivas.**
  - Migraciones: `actividad_serie_diaria` (corregida: la tabla es `Activity`, no `activities`), `horario_dia_productividad`, `nomina_pago_semanal`. Probadas dos veces en Postgres 17 desechable, sin diferencias con el esquema.
  - Corregido al recuperar: el 10–18 por omisión cerraba turnos de noche en cero minutos (solo manda un horario programado para ese día); `GET attendance/horarios/de` pide alcance; una serie a medias no repite días al reintentar.
  - La hora extra cuenta todo lo trabajado fuera de 10:00–18:00 (Adam, 20-11); se paga solo con autorización.
  - No se trajo: pantallas web de horarios y pago (eran maquetas), contabilidad, vehículos (`vehiculo_actividad_opcional`), integra, bandeja, mesa de viáticos. Respaldo en `C:/dev/datos/proyectos-claude/nexara/respaldo-horarios-nomina` y `refs/respaldo/horarios-nomina-e8da7d096`.
  - Paridad: API hecho · Web actividades de un solo día hecho, horarios y pago pendientes · Android e iOS solo el aviso de un solo día; horarios y pago pendientes.

- **25-11 ~02:00 México (claude-code) — Las 2 pruebas en rojo del candado de jornada y los errores del portal de clientes. Sin desplegar; sin migraciones.**
  - Candado: evidencia capturada dentro de una jornada ya cerrada se acepta al llegar tarde; cada 409 queda en la bitácora. No es la copia de `e8da7d096`: esa buscaba `AttendanceDay.lastEntryAt`, que al cerrar queda en null (no servía con datos reales), y aceptaba cualquier escritura. Esta lee las checadas y solo vale para `POST activity-evidence/*`.
  - Portal (cliente y sucursal): tickets y solicitudes que no cargan dicen el error con Reintentar, no «No hay…»; los contadores muestran «—».
  - Verificado: candado 23/23, portal 9/9, tsc de API y web limpios. API completa: 6,860 de 6,861; la única roja es `vence-al-terminar-su-dia.spec`, que en Windows compara rutas con `\`; en CI (Linux) pasaba.
  - Plataformas: API y Web hechas · Android e iOS: no aplica código (las apps ya mandan `capturedAt` en la foto por campo). Android del CI falló por un 429 temporal.

- **22-11 ~15:45 México (cursor) — Rebase limpio sobre origin/main: candado (vigilar + sincronizar/estado-jornada), CCTV/asistencia, sin stub bridge. Push `0dd6e939a`.**
  - Error: rebasear WIP duplicado entero. Arreglo: `--onto origin/main` desde post-WIP; fusionar ambos comportamientos del candado; saltar commits solo-RELEVO; borrar `asistencia-confiable.hora-cierre-bridge.txt`.
  - Verificado local: `jornada-candado.spec` 8; `estado-jornada.spec` 5. Pendiente: `deploy/update.sh --force-all` en Hetzner.

- **21-11 ~23:03 México (claude-code, nube) — Vuelta 22 de pulido: una lista que no cargó ya no se enseña como lista vacía (almacén, compras, editor de cotización) y el catálogo llega entero al formulario de movimientos. Web y API; sin migraciones; sin desplegar.**
  - **El defecto:** las listas que alimentan un formulario se pedían con `.catch(() => undefined)`. Si la carga
    fallaba, el formulario decía lo mismo que cuando de verdad no hay nada: «Primero crea un almacén», «No hay
    productos en el catálogo», «No hay órdenes abiertas por recibir», «Aún no hay proveedores. Da de alta el primero».
    Quien lee eso da de alta un duplicado o cree que perdió sus datos. En el editor de cotización el panel de
    plantillas se quedaba en «Cargando plantillas…» para siempre y «Paquetes» quedaba apagado sin decir por qué.
  - **La pieza común:** `lib/lista-de-apoyo.ts` (`useListaDeApoyo(clave, pedir, "los almacenes")`): dice en qué
    quedó la carga (`espera · cargando · lista · fallo · reintentando`), por qué falló (`causa`, ya en español) y la
    vuelve a pedir (`recargar`). `rotuloDeApoyo` da la primera opción del selector según el caso y
    `components/ui/AvisoDeApoyo.tsx` pinta un solo aviso con «Reintentar» aunque fallen varias listas («No se
    pudieron cargar los productos ni los almacenes»). Si un refresco falla con la lista ya a la vista, la lista se
    queda y no se avisa. El nombre va en plural y con artículo, para que la frase cuadre.
  - **Dónde quedó puesta:** formulario de movimiento de almacén (`VistaAlmacen`: productos y almacenes; la cifra
    «Almacenes» ya no afirma 0 mientras llegan o si no llegaron); recepción de mercancía en Compras (órdenes y
    almacenes); «Pedir cotización» en Compras (si la pestaña no cargó, aviso con «Reintentar» en vez de «Aún no hay
    proveedores»); editor de cotización (plantillas y paquetes: aviso arriba solo si la cotización se puede editar; el
    panel de plantillas distingue cargando, no cargó y «este segmento no tiene»); edición de artículo (si su empaque
    no carga: «No se pudo cargar su empaque actual. Si dejas estos campos vacíos, se conserva el que ya tiene», que
    es lo que hace el servidor).
  - **Catálogo de más de 200 productos:** `listCatalogProducts` de `lib/stock-api.ts` pedía solo la primera página
    (`take=200`): con un catálogo más grande, el resto **no se podía elegir** en un movimiento. Ahora recorre las
    páginas hasta el total (tope 5,000), sin repetir productos, y si una página falla, falla la carga entera. En la
    API (`catalog.service.ts`, `listProducts`): el orden desempata por `id` (sin eso dos productos con la misma
    categoría y nombre pueden cambiar de lugar entre páginas), una página nunca pasa de 500 y `?take=abc` ya no
    tira un 500 (`NaN` llegaba a Prisma).
  - **A propósito se quedó callado:** «Tu desempeño» del inicio (decisión del 11-11: un error ahí no llega a la
    pantalla), la lista de proveedores del formulario de orden de compra (es solo sugerencia del campo de texto) y
    las consultas secundarias que ya toleran un 403 con su comentario (`OpsActivityForm`, `kb`, `documents`…).
  - **Pruebas:** `lib/lista-de-apoyo.spec.ts` (17), `components/ui/AvisoDeApoyo.spec.tsx` (6),
    `warehouse/VistaAlmacen.listas.spec.tsx` (4), `procurement/page.listas.spec.tsx` (5),
    `cotizaciones/_editor/EditorCotizacion.listas.spec.tsx` (3), 3 nuevas en `ArticuloDialog.spec.tsx`, 7 en
    `lib/stock-api.spec.ts` y 6 en `catalog.service.spec.ts`. Las de pantalla montan la página real con un
    `fetch` de mentira por ruta: sirven de molde para probar otras pantallas grandes.
  - **Pendiente que vi:** (1) el portal de clientes (`app/(subdomains)/tickets/page.tsx`) tiene el mismo defecto y
    peor: si la red falla, «Sincronizando...» no termina nunca, y un 500 se ve como «no tienes tickets»; va en la
    vuelta 23. (2) `lib/stock-api.ts` no manda `X-Company-Id` (`withTenantHeaders`): con dos empresas vería la
    primera. (3) El selector de producto del movimiento es un `<select>` con todo el catálogo: con miles de
    artículos pide un buscador. (4) Pruebas viejas de la web con nombres y correos reales del personal en sus datos
    (`cotizaciones/[id]/page.spec.tsx` y otras): hay que pasarlas a datos de demostración.
  - **Paridad:** Web hecho · API hecho (catálogo por páginas) · Android e iOS no aplica: registran movimientos
    leyendo el código (no cargan lista de productos ni de almacenes) y no tienen los formularios de compras ni el
    editor de cotización con plantillas. Falta revisar en las apps sus propias listas con el mismo criterio.
  - **Verificado:** `npm run typecheck:web` 0 y `npm run typecheck:api` 0; vitest de la web 308 archivos, 2,478 pruebas; jest del API 544 suites, 6,834 pruebas; `next build` de producción y `nest build` bien. Las pruebas de pantalla se vieron fallar primero contra la versión anterior de cada página.

- **21-11 ~22:44 México (claude-code, nube) — Vuelta 21 de pulido: los tres PDF de dibujo propio (orden de compra, cotización de Ventas, reporte de evidencias). Solo API; sin migraciones; sin desplegar.**
  - **Qué eran:** los tres documentos que no usan la plantilla común de reportes. Se revisaron impresos (PDF a PNG con
    datos de demostración) y salieron defectos de fondo, no solo la tipografía.
  - **Cotización de Ventas** (`POST ventas/cotizaciones/generar-pdf` y el PDF de la orden al cerrar un proyecto):
    se dibujaba con posiciones fijas y **sin saltos de hoja**. Con más de unas veinte partidas el contenido pasaba del
    pie y PDFKit abría una hoja por cada texto que ya no cabía: **treinta partidas salían en 85 hojas** con un renglón
    cada una. Una descripción de dos renglones se encimaba con su garantía (y el nombre de la partida es texto largo,
    con viñetas); la dirección de la empresa, con su sitio web; el pie salía azul sobre azul marino porque se pedía
    `rgba(...)`, que PDFKit no entiende; un pie de plantilla largo abría otra hoja. El dibujo se sacó a
    `ventas/cotizacion-ventas-pdf.ts` (`construirPdfDeCotizacion`; el servicio solo reúne los datos): cada bloque se
    mide antes de pintarse, la tabla repite su encabezado, totales y firmas no se parten, el alcance y unas notas
    largas pasan de hoja por renglones, y el pie lleva «Página 1 de 3». Además: «IVA 16 %» solo si todas las partidas
    comparten tasa; se imprime la entrega por partida (el dato ya venía y no salía); letra oscura si el color de la
    plantilla es claro; un color de plantilla que no sea `#abc`/`#aabbcc` usa el azul por omisión; la orden de venta
    dice «Orden de venta» en el pie.
  - **Orden de compra** (`procurement/purchase-order-pdf.ts`): la tabla sumaba 524 pt en 507 útiles y «Importe» se
    salía de la banda; las notas de dos o más renglones **perdían el último** (se medían sin el interlineado con que
    se pintan); una razón social larga perdía su último renglón en la tarjeta (se medía en regular de 8 y se pintaba
    en negrita de 9) y en el membrete se metía bajo el recuadro del folio; la franja de condiciones medía 36 pt fijos
    y un texto de dos renglones se salía; las firmas pedían 96 pt para ocupar 70 y se iban solas a otra hoja; una raya
    sí y una no entre partidas (la franja gris tapaba la de arriba). Ahora: columnas que caben (`TABLE_COLS`,
    `ANCHO_UTIL_OC`), SKU completo aunque tome dos renglones, tarjetas del mismo alto, «Enviar a» con quién recibe y
    la dirección corrida (antes un pedazo por coma), «Tiempo de entrega: N día(s)» en vez de «Lead time»,
    «Incoterms» solo si la orden lo trae, «Unidad» en vez de «UdM».
  - **Cantidades en un renglón (los dos documentos):** PDFKit parte en dos lo que no cabe en su ancho, y con el recorte
    de la celda el segundo pedazo no se imprimía: una cantidad de ocho o nueve cifras salía sin sus últimos dígitos.
    Ahora la letra baja hasta que la cantidad quepa entera (`textoEnUnRenglon`, `enUnRenglon`). Ojo para quien toque
    PDFs: en PDFKit 0.15 `lineBreak: false` **no** evita el salto si se pasa `width`.
  - **Reporte de evidencias** (`GET activity-evidence/history/report`, lo usa iOS): tenía su propio encabezado; el
    título se pintaba sobre el subtítulo, el periodo salía «2026-11-01 a 2026-11-21», el nombre largo de una actividad
    se recortaba a 44 letras y aun así se salía del renglón, sin número de hoja, y **cada ticket sin archivos abría una
    hoja casi en blanco**. El dibujo se sacó a `activities/evidence/reporte-historial-evidencias-pdf.ts` con el
    encabezado, las tarjetas, la tabla y el pie de los demás reportes: periodo como fecha, nombre completo, hoja de
    detalle solo para tickets con archivos, seis fotos por hoja (cabían cuatro), prioridad legible («Media», no
    «MEDIA») y «Archivo no disponible» en vez de «Sin evidencia» cuando la foto no está en disco. El logo sale de
    `loadNexaraLogo()` (antes solo de `../web/public`, que en el contenedor puede no existir).
  - **Tipografía:** los tres en Montserrat e Inter (`fuente(doc, …)`). Quedan con Helvetica, a propósito: el crédito
    «© OpenStreetMap» de 6.5 pt del mapa (`common/maps/osm-teselas.ts`, dibuja sobre un lienzo falso en pruebas) y la
    etiqueta de herramienta (`tool-requests/tool-label.ts`).
  - **Pruebas:** `common/pdf/pdfs-de-diseno-propio.spec.ts` (27). `common/pdf/texto-de-pdf.ts` ahora también da la
    posición de cada renglón (`renglonesPorHoja`) y detecta textos encimados (`renglonesEncimados`): sirve para
    cualquier otro PDF.
  - **Pendiente que vi:** la etiqueta PDF de herramienta imprime el código como texto, sin código de barras ni QR (la
    de ZPL sí lo lleva; `qrcode` ya es dependencia). Las fotos se incrustan al tamaño original en este reporte y en el
    de ticket: con `sharp` (ya instalado) pesarían una fracción.
  - **Paridad:** API hecho · Web, Android e iOS no aplica (descargan el PDF que arma el servidor).
  - **Verificado:** `npm run typecheck:api` 0; jest del API 544 suites, 6,828 pruebas; las de PDF también con `TZ=UTC`; `nest build` bien; los PDF revisados impresos (PNG) con datos de demostración, incluidos casos exigentes (26 partidas, cantidades de millones, razones sociales y notas largas, color de plantilla amarillo).

- **21-11 ~22:13 México (claude-code, nube) — Vuelta 20 de pulido: almacén no deja recibir dos veces la misma serie. Solo API; sin migraciones; sin desplegar.**
  - **El defecto:** la vuelta 13 cerró la salida doble (una serie que ya salió no vuelve a salir), pero la entrada
    seguía abierta: la misma etiqueta leída en dos recepciones (entrega parcial, caja escaneada dos veces) quedaba
    como dos piezas con la misma serie.
  - **El arreglo:** en `warehouse/evidencia-salida.ts`, `seriesQueYaEstanDentro` y `avisoSeriesDentro`; en
    `warehouse.service.ts`, `assertSeriesNoRecibidas` al registrar una recepción o una entrada de producción, y al
    agregarle series después. Una serie «ya está dentro» si su movimiento más reciente (mismo producto, misma empresa)
    es recepción, devolución, entrada de producción o transferencia. Aviso: «La serie X ya está registrada en almacén
    (movimiento SM-…). Revisa la etiqueta: una pieza no se recibe dos veces.»
  - **A propósito no se bloquea:** la **devolución** (la pieza pudo salir sin que se anotara su serie, y bloquearla
    detendría un regreso legítimo) ni lo que viene después de un **ajuste** (no dice si está dentro o fuera).
  - **Pruebas:** `warehouse/serie-ya-recibida.spec.ts` (11). Sigue sin llave única en la base (pide migración) y sin
    reporte de series ya duplicadas de antes.
  - **Paridad:** API hecho · Web, Android e iOS no aplica (muestran el aviso que responde el servidor).
  - **Verificado:** `npm run typecheck:api` 0; jest del API 543 suites, 6,801 pruebas; `nest build` bien.

- **21-11 ~22:13 México (claude-code, nube) — Vuelta 19 de pulido: las cotizaciones vistas desde Ventas respetan «quién ve qué». Solo API; sin migraciones; sin desplegar.**
  - **El defecto:** `GET /ventas/cotizaciones` (lista) y `GET /ventas/cotizaciones/:id` (detalle), más
    `POST /ventas/cotizaciones/:cotizacionId/link/:opportunityId`, no pasaban por la regla del 20-11 (cada quien ve las
    suyas, las que le mandaron y en las que participa). Con el interruptor `visibilidad.compartimentada` prendido,
    cualquiera con el panel de ventas listaba y abría por id las cotizaciones de los demás.
  - **El arreglo:** la lista suma `whereCotizacionesVisibles(actor)` a sus filtros (`ventas.service.ts`,
    `findCotizacionesForVentas`) y el controlador lleva `CotizacionVisibleInterceptor`, el mismo de `/cotizaciones`
    (404 si no la ve). Con el interruptor apagado no cambia nada.
  - **Pruebas:** `ventas/cotizaciones-desde-ventas.spec.ts` (7). Aviso para el hilo de «quién ve qué»: esta ruta no
    estaba en su matriz; ya quedó cubierta aquí.
  - **Corrección a la nota de la vuelta 18:** ahí anoté que varios reportes (ventas, SLA, RH, accesos) «no filtran por
    empresa». No es una fuga: `prisma.service.ts` tiene un candado global por empresa (`TENANT_SCOPED_MODELS`, 162
    modelos, falla cerrado) que acota esas consultas aunque el servicio no ponga `companyId`. No hay nada que arreglar ahí.
  - **Paridad:** API hecho · Web no aplica (usa la misma ruta y pinta lo que llega) · Android e iOS no aplica (no usan
    `/ventas/cotizaciones`).
  - **Verificado:** junto con la vuelta 20: `npm run typecheck:api` 0; jest del API 543 suites, 6,801 pruebas; `nest build` bien.

- **21-11 ~22:06 México (claude-code, nube) — Vuelta 18 de pulido: el día, la semana, el mes y la hora de un instante son los de la empresa. Solo API; sin migraciones; sin desplegar.**
  - **El defecto:** quedaban módulos que leían el reloj del servidor (UTC) con `getDate()`, `getHours()`, `setDate()` o
    `toISOString().slice(0, 10)` sobre un instante. Lo que se veía:
    - **Ventas (métricas y tablero de vendedores):** «este mes» empezaba el día 1 **a la hora en curso** (a las 3 de la
      tarde dejaba fuera lo del día 1 por la mañana) y la tarde del último día ya contaba el mes siguiente. Igual semana
      y año. Ya existía `getPeriodStart` bien hecho; estos dos métodos no lo usaban.
    - **CRM (mi agenda):** «pendientes de hoy» eran los de mañana de las 18:00 en adelante.
    - **Reuniones:** el acuerdo que vence hoy salía vencido por la tarde, y el de ayer con 2 días de atraso.
    - **Compras:** el precio por volumen vigente hasta hoy dejaba de aplicar a las 18:00 (y el que empieza mañana ya
      aplicaba); la orden autorizada a las 19:00 se imprimía con fecha del día siguiente; la licitación creada la
      tarde del 31 de diciembre tomaba folio del año siguiente.
    - **Kits de herramienta:** la revisión hecha por la tarde programaba la siguiente un día después, y la revisión de
      mañana salía «vencida» desde las 18:00 (lista y aviso diario).
    - **Tableros con gráfica por día** (almacén, accesos, servicio/SLA, finanzas): lo de la tarde caía en «mañana» y
      la gráfica terminaba en mañana; «hora pico» de accesos salía seis horas corrida. En finanzas, la factura que
      vence hoy se clasificaba como vencida de 1 a 30 días.
    - **RH:** saldo de vacaciones del año equivocado la tarde del 31 de diciembre; «permisos aprobados este mes» dejaba
      fuera los que empiezan el día 1.
    - **Costos (horas por ligar):** la jornada de la noche contaba como otro día trabajado.
    - **CFDI sellado por nosotros (adaptadores SW y Finkok, hoy sin uso):** la fecha salía en hora del servidor, seis
      horas en el futuro. Facturama (el PAC elegido) ya iba bien.
  - **El arreglo:** todo con `common/time/workday.ts` (`workDateKey`, `workDateColumn`, `workDateParts`, `workClock`,
    `workDayStart`/`workDayEnd`) y uno nuevo, `ultimosDiasLaborales(ahora, n)`, para las gráficas de «últimos n días».
    `proximaInspeccion` del kit se guarda como día de calendario (medianoche UTC), que es como ya la leían la web y las
    apps.
  - **Pruebas:** `common/time/el-dia-de-un-instante.spec.ts` (27, con dos candados: en ventas, CRM, reuniones, RH,
    herramientas, usuarios, SLA, almacén, compras, PAC, folios y costos no se puede volver a usar `getDate()`,
    `getHours()`, `setDate()` y compañía; y ninguna gráfica agrupa con `d.toISOString()`). 25 se vieron fallar con
    `TZ=UTC` antes del cambio. En `kit-inspecciones.spec.ts` la prueba «cae a medianoche» ahora pide medianoche UTC.
  - **Nota corregida en la vuelta 19:** aquí decía que varios reportes no filtran por empresa. No es una fuga: el
    candado global de `prisma.service.ts` (`TENANT_SCOPED_MODELS`) los acota.
  - **Paridad:** API hecho · Web, Android e iOS no aplica (pintan lo que manda el servidor; la fecha del kit ya la leían
    como día).
  - **Verificado:** `npm run typecheck:api` 0; jest del API 541 suites, 6,783 pruebas; los módulos tocados también con
    `TZ=UTC` (101 suites, 1,355 pruebas); `nest build` bien. La web no cambió. CI de la vuelta 17 en verde sobre `666d7ba`.

- **21-11 ~21:52 México (claude-code, nube) — Vuelta 17 de pulido: «hoy» y «este mes» son los de México en contabilidad, asistencia y mis actividades. Solo API; sin migraciones; sin desplegar.**
  - **El defecto:** el servidor corre en UTC y varios módulos leían su reloj (`now.getMonth()`, `now.getDate()`,
    `toLocaleDateString('sv-SE')`). De las 18:00 de México en adelante ya era «mañana», y la tarde del último día
    del mes ya era el mes siguiente. A esa hora:
    - **Cuentas por cobrar y por pagar:** toda la cartera envejecía un día; lo que vence hoy salía «vencido».
    - **Mesa contable y tableros:** el periodo por omisión era el mes siguiente (en ceros), «vence hoy» salía en
      «vencido», y el resumen de la cuenta bancaria no traía los movimientos del mes.
    - **Reportes y libro de movimientos:** sin fechas, el rango por omisión era el mes siguiente; el corte «a hoy»
      era el de mañana.
    - **Catálogo y pólizas del SAT:** el mes y el año por omisión del XML.
    - **Asistencia:** el día por omisión (pantalla y Excel) era mañana, vacío.
    - **Mis actividades:** «terminadas hoy» empezaba a contar a las 18:00: por la tarde se vaciaba y por la mañana
      traía lo de la noche anterior.
  - **El arreglo:** `workDateParts(instante)` nuevo en `common/time/workday.ts` (año, mes y día de la empresa) y
    los que ya existían (`workDateColumn`, `workDateKey`, `workDayStart`). Tocados: `accounting/accounting.service.ts`
    (tablero financiero, de facturas, cuenta bancaria, mesa contable, catálogo), `workspace-ar-ap.service.ts`
    (`indiceDeHoy`), `workspace-reports.service.ts`, `workspace-ledger.service.ts`, `vendor-project-finance.service.ts`,
    `buzon-sat/buzon-sat.controller.ts`, `attendance/attendance.controller.ts`, `me/my-activities.service.ts`.
  - **Pruebas:** `common/time/hoy-y-este-mes-de-la-empresa.spec.ts` (13, con dos guardas). En
    `workspace-ar-ap.spec.ts` las horas de «la hora del día no altera la cuenta» quedaron fijas en hora de México
    (antes dependían de la zona de la máquina que corría la prueba); no se omitió ninguna.
  - **Queda abierto (no se tocó):** en reportes y libro, los límites del rango para columnas con hora
    (`fechaGasto`, `paidAt`, `incurredAt`) siguen en la hora del servidor: un gasto pagado a las 19:00 del último día
    del mes cae en el mes siguiente. Hay que pasar `limites()` e `isoLocalDay` a `parseWorkDate`/`workDateKey` con
    sus pruebas; es un cambio de reportes contables y conviene verlo con datos reales.
  - **Paridad:** API hecho · Web, Android e iOS no aplica (piden estos datos sin fecha y pintan lo que llega).
  - **Verificado:** `npm run typecheck:api` 0; jest del API 540 suites, 6,756 pruebas; además contabilidad, asistencia,
    `common/time` y `me` con `TZ=UTC` (96 suites, 1,153 pruebas), que es como corre producción; `nest build` bien. Las
    13 pruebas nuevas se vieron fallar antes del cambio. La web no cambió.
  - **CI de las vueltas 15 y 16:** corrida en verde sobre `f859297`, los seis trabajos, incluidos Android (con la
    prueba nueva `NxFormatTest`) y la compilación de iOS.

- **21-11 ~21:44 México (claude-code, nube) — Vuelta 16 de pulido: el servidor ya no da por vencido lo que vence hoy o mañana. Solo API; sin migraciones; sin desplegar.**
  - **El defecto:** vencimiento, entrega estimada y visita programada son días de calendario (`@db.Date`, medianoche
    UTC = 18:00 de la víspera en México) y se comparaban con `new Date()`. Resultado:
    - **Facturas:** desde las 18:00 la factura que vence **mañana** ya salía en «vencidas» (lista y contadores de
      contabilidad), y el correo de las 8:00 «factura vencida» llegaba el mismo día del vencimiento, con «0 días».
    - **Compras:** la orden que llega hoy (y desde las 18:00, la de mañana) contaba como «entrega atrasada» en el
      tablero y en su PDF. El recordatorio de las 9:00 no incluía la que llega hoy.
    - **Portal del cliente:** la visita de hoy (y desde las 18:00, la de mañana) desaparecía de «Próximas visitas».
      Igual el contador de visitas del tablero de dirección.
    - **Avisos de SLA:** la visita de mañana se avisaba «⛔ SLA vencido… Reasigna o reprograma» desde la tarde anterior.
    - **Cartera de proveedores:** «hoy» salía del reloj del servidor; después de las 18:00 toda la antigüedad
      saltaba un día.
  - **El arreglo:** en todos se compara contra `workDateColumn(ahora)` (el día de la empresa como valor de columna):
    `common/cron/cron.service.ts`, `accounting/accounting.service.ts` (3 sitios),
    `accounting/vendor-project-finance.service.ts`, `procurement/procurement.service.ts` (2),
    `client-portal/client-portal.controller.ts`, `executive/executive.service.ts`, `alerts/alerts.service.ts`.
    Los días de atraso del correo se cuentan por calendario.
  - **Pruebas:** `common/time/vence-al-terminar-su-dia.spec.ts` (12: a las 8:00 y a las 19:30 de México, más una
    guarda para que nadie vuelva a comparar esos campos con «ahora») y un caso nuevo en
    `accounting/vendor-project-finance.spec.ts`. Todas se vieron fallar antes del cambio.
  - **No se tocó (queda anotado):** `attendance/attendance.controller.ts:341,371` (día por omisión con el reloj del
    servidor) y `me/my-activities.service.ts:1328` («hoy» del servidor para lo terminado hoy): mismos síntomas de la
    vuelta 12, en asistencia y actividades. El tablero financiero (`getFinancialDashboard`) arma el mes con el reloj
    del servidor: la tarde del último día del mes ya cuenta el mes siguiente.
  - **Paridad:** API hecho · Web no aplica (pinta lo que manda el servidor; su parte se corrigió en la vuelta 15) ·
    Android e iOS no aplica (consumen las mismas listas).
  - **Verificado:** `npm run typecheck:api` 0; jest del API 539 suites, 6,743 pruebas (y las nuevas también con `TZ=UTC`,
    como corre producción); `nest build` bien. La web no cambió desde su corrida en verde de la vuelta 15.

- **21-11 ~21:31 México (claude-code, nube) — Vuelta 15 de pulido: las fechas de calendario ya no se ven (ni se cuentan) un día antes. Sin migraciones; sin desplegar.**
  - **El defecto:** una fecha sin hora (emisión, vencimiento, vigencia, visita programada, entrega estimada, ingreso,
    vacaciones) viaja a medianoche UTC. Leída con la hora de México cae a las 18:00 del día anterior. Se veía en:
    - **Portal del cliente** (`tickets/mis-servicios`): factura con emisión y vencimiento un día antes; cotización,
      fechas del proyecto, próxima visita y visitas programadas igual. En **Android e iOS** la visita del día 10
      salía «9 dic 2026, 18:00».
    - **Compras:** la entrega estimada para hoy salía «Atrasada 1 día» y contaba en «atrasadas»; fecha requerida, de
      respuesta y de recepción un día antes; las recepciones del día 1 contaban en el mes anterior.
    - **Almacén:** caducidad y fabricación de lotes, conteo programado y vencimiento de apartados.
    - **RH:** ingreso y fin de contrato en el expediente y en la ficha, vacaciones y permisos, evaluaciones,
      incidencias y el día de cada comida.
    - **Indicadores y nómina (API):** la fecha de ingreso capturada en la web se leía con `workDateKey` y daba el día
      anterior: a la persona se le exigía (y se le contaba como día sin checada) el día antes de entrar.
  - **El arreglo:**
    - Web: todo pasa por `lib/fecha-calendario.ts` (`formatoFechaLocal`, `aFechaLocal`), la regla que ya usaban
      contabilidad y cotizaciones: `AAAA-MM-DD` o medianoche UTC exacta es un día; un instante con hora se queda en
      hora local. `lib/recursos-ui.ts` (`fechaCorta`, `diasHasta`) ahora la usa, y con eso se corrigen compras y
      almacén de una vez.
    - API: `me/kpis-equipo.ts`, `employee-payments/control-nomina.service.ts` y
      `employee-payments/employee-payments.service.ts` leen el ingreso con `workDateKeyOf`.
    - Android: `NxFormat.date`/`dateTime` (`ui/enterprise/NxFoundation.kt`). iOS: `PortalFormat`
      (`UI/Portal/PortalComponents.swift`). Un día de calendario ya no inventa hora.
  - **Guardas:** `apps/web/lib/fecha-de-solo-dia.spec.ts` (ningún campo de solo día con
    `new Date(x).toLocaleDateString`) y `apps/api/src/common/time/fecha-de-ingreso.spec.ts` (nadie lee el ingreso
    con `workDateKey`).
  - **No se tocó (queda anotado):** `costos/vehiculos/costos-vehiculos.service.ts:439` lee fechas de viático con
    `workDateKey` (hilo de vehículos). «Hoy» con el día del navegador en asistencias (`toLocaleDateString("sv-SE")`)
    es correcto en hora del centro; fallaría para alguien en Tijuana o Cancún.
  - **Paridad:** Web hecho · API hecho · Android hecho (pantalla de servicios del portal; el resto de la app ya leía
    bien cotizaciones) · iOS hecho (misma pantalla). Compras, almacén y RH de escritorio no existen en las apps.
  - **Verificado:** `npm run typecheck` 0; jest del API 538 suites, 6,731 pruebas; vitest web 303 archivos, 2,433 pruebas;
    `next build` termina bien (289 páginas); `nest build` bien. Las pruebas nuevas se vieron fallar antes del cambio
    (5 en web, 2 en API). Android: `NxFormatTest` nueva; aquí no hay SDK, la corre el CI. iOS: sin Mac aquí;
    `scripts/ios-static-check.py` sin problemas y la compilación la hace el CI. No se vio en navegador (el entorno
    local está apagado).

- **21-11 ~21:07 México (claude-code, nube) — La prueba de la web que fallaba a ratos en el CI.**
  - Era `app/(panels)/erp/hr/pulido-cola06.spec.tsx`, «explica el vacío después de una carga correcta» (falló en
    `7f90d88`, pasó en los demás). Esperaba a que «no hubiera `status`» y luego leía el texto del vacío sin esperar;
    mientras carga no hay ningún `status` (y el vacío mismo sí lo es), así que solo pasaba cuando la carga terminaba
    a tiempo. Ahora espera el texto del vacío y comprueba que ya no diga «Cargando…». Misma intención, sin carrera.
    No se omitió ni se apagó ninguna prueba. Corrida 4 veces seguidas en verde; `typecheck:web` 0.

- **21-11 ~21:04 México (claude-code, nube) — Vuelta 14 de pulido: las pestañas de Recursos Humanos solo enseñan lo que cada puesto puede abrir. Sin migraciones; sin desplegar.**
  - **El defecto:** `components/hr/HrModuleRail.tsx` pintaba las seis secciones a todos. Coordinación Administrativa
    veía «Bitácora de incidencias» y «Prenómina», entraba y la página le negaba el paso; Arquitectura, Dirección y
    Coordinación de Operaciones y Coordinación de Ventas, que solo abren el organigrama, veían cinco pestañas que no
    eran suyas.
  - **El arreglo:** cada pestaña pasa por `canUserAccessPath`, la misma función de la guarda de ruta y del menú. Si
    queda una sola (o ninguna), la fila no se pinta. No cambia quién puede abrir qué: solo deja de ofrecer lo que ya
    estaba negado. Quién abre cada sección hoy: RH, Dirección Administrativa, CEO y superadmin las seis;
    Coordinación Administrativa cuatro (sin bitácora ni prenómina).
  - **Para el hilo de módulos por perfil:** si Coordinación Administrativa debe abrir la bitácora o la prenómina, se
    agrega la ruta en `lib/rbac/page-matrix.ts` (y su espejo en la API) y la pestaña aparece sola.
  - **Paridad:** Web hecho · API no aplica · Android e iOS no aplica (no tienen esta fila; su menú ya sale por rol).
  - **Verificado:** `npm run typecheck:web` 0; vitest web 300 archivos, 2,425 pruebas; `next build` termina bien (289
    páginas). El API no cambió desde su corrida en verde de la vuelta 13. `HrModuleRail.spec.tsx` (5 pruebas, 3 se vieron fallar antes del cambio).
    No se vio en navegador (el entorno local está apagado).

- **21-11 ~20:59 México (claude-code, nube) — El CI ahora compila la web como en producción.**
  - Trabajo nuevo en `.github/workflows/ci.yml`: «Web · compilar (producción)», que corre
    `npm run build --workspace=apps/web` (el mismo `scripts/next-build-resilient.js` del despliegue) en cada push.
    Es la red que faltó el 21-11: dos errores que solo ve `next build` estuvieron cuatro horas en `main` (ver la
    vuelta 12). Si este trabajo sale en rojo, `main` no se puede desplegar aunque tipos y pruebas estén en verde.
  - Cuesta unos minutos de GitHub Actions por push (Linux). Si estorba, se quita borrando ese trabajo; no toca nada más.
  - Primera corrida en GitHub vista en verde sobre `760db56` (los seis trabajos, este incluido).

- **21-11 ~20:58 México (claude-code, nube; Cursor/Codex no alcanzables) — Vuelta 13 de pulido: en almacén, un número de serie que ya salió no puede volver a salir. Sin migraciones; sin desplegar.**
  - **El hueco:** una serie es una pieza, pero la misma serie se podía registrar en dos salidas (etiqueta leída dos
    veces, serie tecleada mal o un reintento). En la base local de demostración estaba el caso: `DS-2CD-0001` en
    `SM-000003` y otra vez en `SM-000004`. El historial decía que la misma cámara estaba en dos obras.
  - **La regla (`warehouse/evidencia-salida.ts`, pura):** `seriesQueSiguenFuera` mira el movimiento más reciente que
    nombra cada serie, dentro del mismo producto y la misma empresa. Si es una salida, una baja o un consumo de
    producción, la serie sigue fuera. Una devolución o una entrada posterior la regresa; un traspaso entre
    almacenes no la saca.
  - **Dónde se aplica (`warehouse.service.ts`, `assertSeriesEnAlmacen`):** al registrar una salida, baja o consumo con
    series, antes de mover existencias; y al agregarle series después a una salida ya registrada (sin compararla
    contra sí misma). Responde 400 con un aviso que dice qué hacer: «La serie DS-1 ya salió en el movimiento SM-3 y
    no ha regresado. Revisa la etiqueta o registra primero su devolución.» Con varias, las nombra todas.
  - **Lo que NO hace:** no corrige lo ya capturado (si en producción hay series repetidas en dos salidas, ahí siguen;
    falta un reporte para encontrarlas); no impide dar entrada dos veces a la misma serie; y como no hay llave única
    en la base (pediría migración), dos salidas simultáneas de la misma serie todavía podrían pasar las dos.
  - **Paridad:** API hecho · Web no aplica (el escáner y Movimientos ya muestran el aviso del servidor con
    `formatApiError`) · Android e iOS no aplica (`mensajeAlmacen` y `EscaneoReglas.mensaje` muestran ese mismo aviso;
    revisado en el código, no en un teléfono).
  - **Verificado:** `npm run typecheck:api` 0; jest API 537 suites, 6,727 pruebas; `nest build` termina bien. La web no
    cambió desde `d222b94` (vitest 299 archivos y 2,419 pruebas, y `next build` completo). `serie-ya-salio.spec.ts` (12 pruebas, 9 se vieron fallar antes del
    cambio). La consulta real de Prisma (`series: { array_contains: [serie] }`) se corrió en modo lectura contra la
    base local: encuentra la serie exacta dentro del arreglo, no confunde una parecida y respeta la exclusión del
    propio movimiento. No se probó en navegador (el entorno local está apagado) ni en producción.

- **21-11 ~20:46 México (claude-code, nube; Cursor/Codex no alcanzables) — Vuelta 12 de pulido: «hoy» después de las 6 de la tarde, horas que se recorrían al editar, y una página que no compilaba para producción (error mío de la vuelta 2). Sin migraciones; sin desplegar.**
  - **OJO, primero esto: `main` no compilaba la web desde `d99aa9a` (21-11, 16:38 México).** En
    `app/(subdomains)/tickets/[branch]/page.tsx` un guion mío puso un `import` arriba de `"use client"` (el archivo
    empezaba con una marca invisible, BOM, y el guion no reconoció la directiva). Next exige la directiva primero: la
    compilación de producción falla con «The "use client" directive must be placed before other expressions». Ni los
    tipos, ni vitest, ni el CI lo detectan (el CI no compila la web). Comprobado compilando ese archivo con el propio
    compilador de Next en la capa de servidor: la versión de `main` da ese error; la corregida compila como componente
    de cliente. **Cualquier despliegue de `main` entre `d99aa9a` y este commit habría fallado al construir la web.**
    Ya está corregido y hay dos candados en `lib/hoy-en-mexico.spec.ts`: nada de código antes de `"use client"` y
    ningún archivo con BOM.     **Segundo error, encontrado al correr la compilación completa (`next build`) sobre `e7ed958`:**
    `app/(panels)/erp/hr/incidencias/page.tsx` exportaba un ayudante (`textoTipo`, desde `d2a8aa5`, vuelta 3) y Next
    lo rechaza («is not a valid Page export field»). Se le quitó el `export` (solo se usa ahí) y hay un tercer
    candado: páginas y layouts solo exportan lo que Next permite. **Con esa corrección `next build` termina bien
    (289 páginas estáticas generadas). `e7ed958` por sí solo todavía no compila: el bueno es el commit siguiente.**
    Lección: antes de decir que `main` se puede desplegar, correr `cd apps/web && node ../../scripts/next-build-resilient.js`.
  - **La causa del resto, una sola:** el servidor corre en hora universal y `toISOString()` también la da en el
    navegador. Para ambos el día cambia a las 18:00 de México.
  - **Servidor (`workDateKey`, y nuevos `workDateKeyOf` y `addDaysToKey` en `common/time/workday.ts`):** de las 6 de
    la tarde en adelante salían con fecha de mañana la póliza automática de un desembolso y la del costo de una
    salida de almacén (`accounting.service.ts`), la factura que nace de un proyecto vendido y su vencimiento, el
    pago a empleados, la comprobación y el depósito de viáticos, la orden de venta de una cotización ganada, el
    gasto administrativo, la orden de compra y los nombres de archivo de varios reportes. En RH, la tendencia de
    14 días se armaba con días UTC.
  - **Tablero de despacho (`activities.service.ts`):** «Completadas hoy» contaba desde las 18:00 de ayer y se vaciaba
    a las 18:00 de hoy. Ahora es la medianoche de la empresa. **Ventana para editar el inicio** (mismo archivo):
    «desde ayer» se medía con el día del servidor; después de las 6 pm rechazaba un inicio de ayer por la mañana.
    **Aviso de prioridad** (`activity-evidence.service.ts`): comparaba contra las actividades del día UTC.
    **Ventas** (`getPeriodStart`): semana, mes y año de la empresa (la semana sigue empezando en domingo).
  - **Web, horas que se recorrían al guardar:** la ficha de una actividad (`erp/actividades/[id]`, botón Editar)
    llenaba «Fecha inicio» y «Fecha finalización» recortando el instante del API (hora universal) y al guardar lo
    leía como hora local: las 9:00 se veían como 15:00 y, con solo cambiar la descripción, la actividad quedaba
    seis horas después; además reenviaba el inicio aunque nadie lo tocara y el servidor lo rechazaba por la
    ventana si era de días atrás. «Entrega esperada» mostraba el día siguiente si la entrega era después de las
    6 pm y, al cambiarla, mandaba la medianoche universal (las 6 pm del día anterior). Ahora
    `lib/campo-fecha.ts`: los campos trabajan en la hora de quien edita, solo se manda la fecha que la persona
    cambió, y al cambiar el día de la entrega se conserva la hora que tenía (sin entrega previa, fin de ese día).
    Lo mismo en Comunicados (`erp/news`): reprogramar un comunicado lo movía seis horas.
    **Para el hilo de actividades:** no se tocó ninguna regla (semáforo, «No cumplida», un día por actividad); solo
    qué instante se muestra y se manda.
  - **Web, «hoy» por omisión (`diaEnMexico`):** fecha de pago al cobrar una factura, fecha de la hoja de servicio,
    orden de compra y recepción (y el calendario, que desde las 6 pm no dejaba elegir hoy), fecha de baja, inicio
    de proyecto del cliente, rangos de reportes de tickets, asistencia y contabilidad, y nombres de archivo.
  - **Pendiente visto y no hecho:** `vehicle-gps.controller.ts:40` toma el día por omisión en UTC (vehículos es de
    otro hilo); `activity-overdue-alerts.service.ts:70` usa `setUTCHours(0,0,0,0)` (reglas de atraso, hilo de
    actividades; no se revisó a fondo); `tool-requests/kit-inspecciones.ts:52` suma días con el reloj del servidor;
    `lib/cotizacion-documento.ts hoyISO`, `ComidasPanel` y `CarteraView` usan el día del navegador (correcto en
    México; mal solo con el equipo en otra zona). El paso «Tests · Web» del CI falló en `7f90d88` y pasó en
    `46c114d` sin cambios en la web: hay alguna prueba inestable por ubicar.
  - **Paridad:** API hecho · Web hecho · Android e iOS no aplica (no arman «hoy» en hora universal ni tienen esos
    formularios de edición; se revisó con búsqueda en el código, no en un teléfono).
  - **Verificado:** `npm run typecheck` 0; jest API 536 suites, 6,715 pruebas; vitest web 299 archivos, 2,419 pruebas. Cada corrección tiene una prueba que se vio fallar antes del cambio:
    `hoy-de-la-empresa.spec.ts` (8), `hoy-en-actividades.spec.ts` (6), 5 más en `workday.spec.ts`,
    `campo-fecha.spec.ts` (10) y `hoy-en-mexico.spec.ts` (4). Las del servidor corren en UTC y en hora de México.
    No se probó en navegador ni en producción (el entorno local de esta sesión está apagado).

- **21-11 ~20:29 México (claude-code, nube; Cursor/Codex no alcanzables) — Vuelta 11 de pulido: descargas y pantallas que salían vacías o negadas por no recibir la empresa, y «este mes» con el reloj del servidor. Sin migraciones; sin desplegar.**
  - **La causa, una sola:** los servicios buscan con `companyWhere(empresa)` o `requireCompanyId(empresa)`. Sin empresa
    el primero filtra por `companyId: -1` (cero filas) y el segundo responde 403 «Empresa requerida». Es el candado
    correcto, y el middleware de Prisma no lo afloja (si el `where` ya trae `companyId`, lo deja). El defecto estaba
    en quien llama: varias rutas ya tenían la empresa a la mano y no la pasaban. No hay fuga de datos en ninguna; al
    revés, no devolvían nada.
  - **Cómo se encontraron:** un barrido con el compilador de TypeScript (lectura solamente) sobre todo `apps/api/src`:
    cada llamada que omite un parámetro opcional `companyId` (o lo manda `null`/`undefined`), y una segunda pasada
    para la empresa que viaja dentro de un objeto (`filters.companyId`, `opts.companyId`). 45 llamadas marcadas; se
    leyó cada una. 15 fallaban de verdad; el resto es a propósito (sitio público, tareas programadas, banderas de
    plataforma). Los dos guiones quedaron en el borrador de la sesión, no en el repo.
  - **Lo que no funcionaba y ya funciona:**
    - *Excel de actividades* (`GET activities/export/xlsx`, página Exportaciones): bajaba sin renglones para todos.
    - *Reporte del ticket en PDF*: portal de clientes, portal de sucursal y el del propio técnico
      (`activity-evidence/:id/report`) respondían 404. Web, Android e iOS lo piden; se arregla en el servidor para
      los tres. Ahora viaja la empresa de la propia actividad, que la ruta ya había validado como de quien pregunta.
    - *Portal de clientes*: PDF y XML de la factura, y PDF de la cotización, respondían 404. Igual: la empresa del
      registro ya validado.
    - *Resumen del proyecto comercial* (`GET ventas/proyectos/:id/resumen`): 403 siempre; es lo que usa
      `/erp/proyectos/comercial/:id` para llevar al proyecto, así que esa liga mostraba «Empresa requerida».
    - *Crear el proyecto de una oportunidad* y *desplegarlo en campo* cuando el cliente aún no existe en operación:
      403. Lo mismo, en silencio, al ganar la oportunidad (el alta automática se tragaba el error).
    - *Adjuntar a una oportunidad una cotización hecha en la plataforma*: 404.
    - *Inicio del CRM móvil* (`GET mobile/crm/home`): 403 siempre. Hoy ninguna app lo consume; queda listo.
  - **Fechas en Exportaciones (`exports.service.ts`):** el rango se armaba con `new Date('AAAA-MM-DD')` y `setHours` del
    servidor: lo capturado después de las 18:00 de México salía en el archivo del día siguiente. Las columnas con
    hora (`createdAt`, `fechaAsignacion`, `fechaCreacion`) usan `workDateRange`; las que guardan solo el día
    (`issueDate` de factura y cotización, `startDate` de proyecto) se comparan por día calendario en UTC explícito,
    sin depender de la zona del proceso.
  - **«Este mes» con el reloj del servidor:** `new Date(y, m, 1)` y `now.getMonth()` leen UTC. La tarde del último día
    del mes el tablero de dirección ya contaba el mes siguiente (en ceros), y lo cerrado esa tarde se sumaba a ese
    mes; en metas de ventas eso movía también la comisión. `workMonth`, `workMonthOf` y `calendarMonthColumnRange`
    (`common/time/workday.ts`) dan el mes de la empresa. Aplicado en `executive.service.ts` (ventas del mes, del
    anterior y del año; actividades y tickets terminados; mejores vendedores), `sales-targets.service.ts`
    (desempeño y comisión, y la búsqueda de la meta por año y mes) y `mobile-crm.controller.ts`. Lo facturado en el
    mes sigue por día calendario (la fecha de factura no lleva hora), igual que el cierre real de proyectos.
  - **Pendiente visto y no hecho:** quedan meses armados con el reloj del servidor en contabilidad
    (`workspace-reports`, `workspace-ledger`), que comparan sobre todo columnas de solo día y piden revisarse una por
    una con la contadora; al ganar una oportunidad el alta automática corre con un actor que solo trae `id`, y las
    reglas de acceso al cliente (`assertPuedeVerCliente`) pueden negarla en silencio a quien no es dueño: no se
    tocó porque cambia quién puede qué.
  - **Paridad:** API hecho · Web no aplica (no cambió: consume las mismas rutas, que ahora responden) · Android e iOS
    no aplica (piden el reporte del ticket por las mismas rutas; sin cambio en la app).
  - **Verificado:** `npm run typecheck` 0; jest API 534 suites, 6,696 pruebas en verde (corrida completa); la web no cambió desde su corrida en verde de la
    vuelta 10 (297 archivos, 2,405 pruebas). Cada corrección tiene una prueba que se vio fallar antes del cambio:
    `ventas-empresa-interna.spec.ts` (6), `portales-descargas-empresa.spec.ts` (7), `mobile-crm-home.spec.ts` (4),
    `activities-export-empresa.spec.ts` (4), `exports-fechas.spec.ts` (13), `executive-mes.spec.ts` (4) y 4 más en
    `workday.spec.ts`. No se probó contra la base real ni en producción: son pruebas con la base simulada.

- **21-11 ~20:16 México (claude-code, nube; Cursor/Codex no alcanzables) — Décima vuelta de pulido: los Excel que se descargan y las fechas de los reportes. Sin migraciones; sin desplegar.**
  - **Cómo se revisó:** cada Excel se generó con datos de demostración, se convirtió a PDF con LibreOffice (así se ve
    cómo se imprime) y se leyó hoja por hoja. Los de operación (actividades, evidencias, vehículos, viáticos,
    asistencia, KPIs, pre-nómina) ya usaban el tema de `common/excel/reporte-excel.ts` y estaban bien. Los de
    contabilidad no.
  - **Contabilidad, tres libros fuera del tema:**
    - *Buzón SAT, CFDI y Por contabilizar (web, `lib/contabilidad-excel.ts`):* armaban su propio libro, sin banda ni
      logo, con la fecha como texto («2026-10-05T00:00:00.000Z»), los estatus como en la base y sin configuración de
      impresión (la mitad de las columnas caía en una segunda hoja). Ahora traducen sus columnas y delegan en
      `exportToExcelAsync`, el tema que usan las otras ~60 pantallas. Misma firma; se agregaron `titulo`,
      `etiquetas`, `ajustar` y `generadoPor`. Un importe que no viene queda vacío (antes se escribía 0).
    - *Buzón SAT (API, `GET accounting/.../buzon-sat/excel`):* era un volcado crudo (fecha «###», «Generado» en ISO
      con hora del servidor). Ahora sale de `crearReporte` con `COLUMNAS_BUZON_SAT`. Nadie lo llama desde la web hoy;
      queda parejo por si se usa.
    - *Estados financieros (API):* tenía formato propio y, al imprimir, el comparativo y la variación se iban a otras
      hojas (5 en total). Conserva sus fórmulas y secciones y toma la banda, tipografía, encabezado e impresión del
      tema: una hoja de ancho por estado, nombres largos ajustados, pie «Página N de M», «Generado por».
  - **Piezas nuevas del tema (API):** `escribirBanda`, `registrarLogo`, `estiloEncabezado`, `configurarImpresion` y
    `EXCEL_FUENTE`, exportadas de `reporte-excel.ts` para las hojas que no son una tabla plana. `escribirHoja` las usa:
    mismo resultado (sus 31 pruebas no cambiaron).
  - **Tema web (`lib/export-excel.ts`):** una celda con texto ajustado dejaba la fila en su alto fijo y Excel solo
    enseñaba el primer renglón. Ahora la fila crece (`lineasDeTexto`, gemelo del API) y hay `ajustar` por columna.
    Aplica a todas las pantallas que exportan textos largos.
  - **Control de nómina:** «CONTROL DE NÓMINA NEXARA» con acento (la pestaña ya decía «Nómina»); «ENTRADA» se partía en
    «ENTRAD / A» (columna de 8.5 a 9.5); «MIÉRCOLES 30» era el único día en dos renglones (13 a 14). El formato de
    Adam no cambió.
  - **Fechas de los reportes (falla de datos, no de diseño):** el tope de un rango se armaba con
    `${dia}T23:59:59.999Z` o con la hora del servidor, que corre en UTC: el día terminaba a las 18:00 de México. Lo
    registrado esa tarde quedaba fuera del reporte de su día y aparecía en el del siguiente. `workDateRange` y
    `parseWorkDateEnd` (`common/time/workday.ts`) convierten días de la empresa en instantes. Aplicado en: panel y PDF
    de viáticos, panel y PDF de gastos, PDF de actividades, movimientos de almacén (ahí «hasta el 21» además cortaba
    al *empezar* el 21), inventarios (consola, portal de cliente y de sucursal) e historial propio de evidencias. Solo
    columnas con hora; las `@db.Date` (facturas, pólizas, incidencias) ya estaban bien y no se tocaron.
  - **Gastos administrativos salía vacío:** `GET expenses/analytics` y `expenses/report.pdf` no pasaban la empresa al
    servicio, así que el filtro caía en el candado «sin empresa no hay filas» (`companyId: -1`): el panel y su PDF
    salían en ceros para todos, aunque la lista de la misma pantalla sí mostraba los gastos. Ahora la empresa viaja
    desde el controlador, igual que en la lista. El candado sigue: sin empresa no devuelve nada.
  - **Textos:** «Kárdex» con acento en el PDF de almacén, como en la pantalla.
  - **Prueba que ya venía en rojo:** `ComoSeHace.spec.tsx` fallaba desde ab230df (20-11): ese commit cambió el
    encabezado de la tabla al nombre común del momento (`MOMENTO_LABEL`, «En progreso», el mismo de Android) y la
    prueba se quedó esperando «Durante». Se puso al día la aserción (una línea; no se saltó ni se apagó nada). Con
    esto la corrida de la web queda completa en verde y el trabajo de pruebas web del CI deja de estar en rojo.
  - **Pendiente visto y no hecho:** las pantallas de la mesa contable (buzón SAT, CFDI, por contabilizar) siguen con
    estilos en línea y enseñan los estatus crudos; `GET audit/export.csv` es técnico a propósito (ISO, inglés).
    Consultas que arman su filtro con `companyWhere(x)` sin que el controlador les pase la empresa: no es fuga (el
    middleware de Prisma ya filtra por empresa toda petición), es el riesgo contrario, que salgan vacías como la de
    gastos. Un barrido con el compilador (llamadas que omiten un `companyId` opcional que el método usa para
    filtrar) dio 14: la más visible es `GET activities/export/xlsx`, el Excel de actividades de la página
    Exportaciones, que por lo mismo baja sin renglones; también `kb` (artículo y categorías), `projects`
    (`findAll`/`findOne`), `mobile-crm` (agenda) y `generateTicketReport` desde los portales. Sin corregir aquí: es
    la siguiente vuelta, con su prueba cada una.
  - **Paridad:** API hecho · Web hecho · Android e iOS no aplica: no descargan estos Excel ni consumen el panel de
    gastos (`GastosApi.kt` lo dice), y los filtros de fecha los resuelve el servidor para todos.
  - **Verificado:** `npm run typecheck` 0; jest API 528 suites, 6,654 pruebas en verde (corrida completa; después solo cambió el ancho de una columna del buzón y se repitieron sus 7 suites, 22 pruebas); vitest web 297 archivos, 2,405 pruebas, todas en verde. Pruebas nuevas:
    `estados-financieros-excel.spec.ts` (10), `buzon-sat-excel.spec.ts` (6), `expenses-analytics.spec.ts` (5),
    `contabilidad-excel.spec.ts` (4), más 5 en `workday.spec.ts` y 1 en `export-excel.spec.ts`.
  - **Antes y después (datos de demostración):** `rediseno/antes-despues-2026-11-21/excel-contabilidad.png` en los
    archivos del proyecto. Se vio con LibreOffice, que sustituye Segoe UI: conviene abrir uno en Excel tras el
    despliegue.

- **21-11 ~19:45 México (claude-code, nube; Cursor/Codex no alcanzables) — Novena vuelta de pulido: los PDF que salen de la plataforma. Sin migraciones; sin desplegar.**
  - **Cómo se revisó:** los 15 documentos que usan el tema común (`common/pdf/nexara-pdf-theme.ts`) se generaron con
    datos de demostración, se pasaron a imagen y se leyeron hoja por hoja, antes y después. La cotización al cliente
    (generador propio) quedó idéntica pixel por pixel: no se tocó su diseño.
  - **Fallas de raíz, en el tema (las heredaban todos):** las piezas (`drawInfoCard`, `drawKpiCards`,
    `drawSummaryBox`, `drawTableHeader`) dejaban el cursor donde terminó su último texto y cada documento sumaba
    espacio «a ojo»: quedaba una franja en blanco bajo el encabezado de cada tabla y huecos disparejos. Ahora dejan el
    cursor donde empezaron. Los renglones del encabezado se encimaban cuando uno no cabía; el título de una sección se
    quedaba solo al final de la hoja (ahora salta con su contenido); una palabra más ancha que su columna se partía a
    la mitad («APROBA / DO») y ahora se achica; el recuadro de resumen medía cada renglón con alto fijo y encimaba los
    largos; `pdfTruncate` cortaba con «...» y ahora con «…».
  - **Pie y hojas:** el pie salía solo en la última hoja y sin número. `drawNexaraFooterOnEveryPage` lo pinta en todas
    y agrega «Página N de M» cuando hay más de una. El reporte de actividades abría una hoja en blanco solo para el
    pie. Once títulos de sección se imprimían dos veces al saltar de hoja (acta, reporte al cliente, reporte de
    actividad, hoja de servicio).
  - **Fechas y horas:** el servidor corre en UTC y los documentos imprimían esa hora: un movimiento de almacén de las
    19:30 salía a la 01:30 del día siguiente, y «Generado» igual. `pdfFecha`, `pdfFechaHora` y `pdfPeriodo` usan la
    zona de la empresa (`WORKDAY_TIMEZONE`); una fecha guardada sin hora (medianoche UTC) se imprime tal cual, sin
    recorrerse un día. Los periodos se leen «01/11/2026 al 21/11/2026» (antes «Periodo: Periodo: 2026-11-01 → …»).
    El reporte comercial empieza semana, mes y año a la medianoche de la empresa. La «→» no existe en las fuentes
    incrustadas y se imprimía como un bloque negro: `pdfCambio` usa «›».
  - **Textos:** estatus, prioridades, categorías y tipos salían con el valor interno (`APPROVED`, `IN_PROGRESS`,
    `CORRECTIVO`). Pasan por `etiquetaDe` y los mapas de `common/excel/etiquetas.ts`, los mismos de los Excel, para
    que el PDF diga lo que dice la pantalla. «Landed cost» → «Costos adicionales», «Total OT» → «Actividades»,
    «Top empleados» → «Pagado por empleado», «Email» → «Correo». «Pipeline» y «Leads» se quedan: así se llaman en la
    web.
  - **Documento por documento:** la orden de venta se guardaba **vacía** (0 bytes: el generador devolvía el búfer
    antes de que pdfkit terminara de escribir); ahora es una promesa que se resuelve al cerrar el documento. El
    comprobante de almacén trae dónde firman quien entrega y quien recibe. En el contrato de mantenimiento las firmas
    ya no se van solas a otra hoja. El reporte al cliente ya no deja la sección «Evidencias por ticket» vacía y dice
    «Aún en atención» si el ticket no ha cerrado. En el reporte de actividad y la hoja de servicio el logo del
    cliente tapaba los rótulos de la primera tarjeta: se movió arriba a la derecha (**no se vio con un logo real**:
    conviene abrir uno tras el despliegue).
  - **No cambió:** qué datos trae cada reporte, sus filtros, permisos ni rutas. Tampoco los generadores con diseño
    propio (orden de compra, evidencias de actividad, cotización), que siguen con Helvetica.
  - **Pendiente visto y no hecho:** los filtros de fecha de viáticos, gastos y actividades cortan el día en UTC para
    registros con hora (uno de las 19:00 cae en el día siguiente); las tarjetas «Desglose» parten «nombre — monto» en
    columnas angostas; los Excel de esta vuelta no se revisaron (`control-nomina-excel.ts:338` dice «NOMINA»).
  - **Paridad:** API hecho · Web, Android e iOS no aplica: los documentos los arma el servidor y las apps solo los
    descargan.
  - **Verificado:** `npm run typecheck` 0; jest API 525 suites, 6628 pruebas en verde (`common/pdf/nexara-pdf-theme.spec.ts` 15 pruebas y
    `common/pdf/reportes-pdf.spec.ts` 12, nuevas); web sin cambios desde la vuelta anterior.

- **21-11 ~19:14 México (claude-code, nube; Cursor/Codex no alcanzables) — Octava vuelta de pulido: los correos que manda la plataforma. Sin migraciones; sin desplegar.**
  - **Qué había:** ocho correos armados en cinco servicios. Seis traían su propia copia del mismo HTML y dos no traían
    ninguno: la cotización le llegaba al cliente como cuatro renglones sin formato, con asunto «Cotizacion» y la
    dirección larga a la vista. Las copias compartían tres fallas: el logo (`logo-nexara.png`, 343×374) se pintaba a
    120×40, estirado al triple; la cabecera solo declaraba un degradado, que Outlook no pinta (letras blancas sobre
    blanco); y con las imágenes bloqueadas no quedaba ni el nombre.
  - **Marco único (API, `common/email/correo-nexara.ts`):** `correoNexara` y sus piezas (`saludo`, `parrafo`,
    `recuadro`, `dato`, `botonDeCorreo`, `ligaDeRespaldo`, `despedida`). Logo a 37×40 con «NEXARA» en texto al lado
    (se lee aunque las imágenes estén bloqueadas); con `EMAIL_LOGO_URL` solo se fija el alto, porque de un logo ajeno
    no se conoce la proporción. Color de respaldo en la cabecera, ancho fijo para Outlook, `lang="es"`, texto de
    avance para el buzón y botón con el color en la celda. `escaparHtml` y `conSaltos` para todo lo que escribe una
    persona; `aTextoPlano` saca la versión en texto; `remitenteConNombre` pone «NEXARA» como nombre del remitente en
    los correos a clientes (el buzón enseñaba «ventas») y respeta el que ya trae nombre.
  - **Cada correo, en su archivo y con versión en texto:** cotización (`cotizaciones/correo-cotizacion.ts`: asunto
    «Cotización FOLIO», botón «Revisar y firmar la cotización», el mensaje de quien envía en un recuadro; sin nombre
    de cliente saluda «Hola,» y ya no «Hola cliente,»), acceso al portal y encuesta
    (`service-clients/correos-portal.ts`: «Contraseña» en vez de «Password», «Se genero», «se marco», «tu opinion»),
    contacto nuevo y respuesta (`contact-messages/correos-contacto.ts`: «Categoría», «Correo», «Teléfono»; «A
    continuacion», «mas dudas»), noticia (`news/correo-noticia.ts`: «Estas recibiendo… estas suscrito»), minuta
    (fecha «20 de noviembre de 2026» en vez de «2026-11-20») y los cinco avisos internos de `email.service.ts`
    (títulos sin mayúsculas de más; «día/días» también en el asunto).
  - **Fallas que no eran de texto:** el nombre de quien se suscribe o escribe desde el sitio (formulario público) y el
    del cliente entraban al HTML sin escapar en noticias, respuesta a contacto, acceso al portal y encuesta. «Ver
    noticia» llevaba a la portada: ahora abre la noticia (`/blog/slug`) cuando es de la empresa del sitio, que es la
    única que el blog publica; para las demás sigue yendo a la portada. El remitente de respaldo de encuesta y
    noticias era `no-reply@nexara.com`, un dominio ajeno: ahora `nexara.com.mx` (solo aplica si falta `SMTP_FROM`).
  - **No cambió:** a quién se manda, cuándo, las copias, los adjuntos, las ligas del portal y de firma, ni la
    configuración SMTP. Mandar la contraseña del portal por correo sigue igual (ya era así).
  - **Cómo se revisó:** cada correo dibujado en Chromium a 680 y 375 px con datos de demostración; ninguno se
    desborda. Antes y ahora de los dos que recibe el cliente: `rediseno/antes-despues-2026-11-21/correos.png` en los
    archivos del proyecto. No se probó en Outlook ni Gmail reales: conviene mandarse una cotización de prueba tras el
    despliegue.
  - **Paridad:** API hecho · Web, Android e iOS no aplica: los correos los arma y manda el servidor.
  - **Verificado:** `npm run typecheck` 0; jest API 6,601 de 6,601 en 523 archivos (`common/email/correos.spec.ts`, 16 pruebas
    nuevas); web sin cambios desde la vuelta anterior.

- **21-11 ~18:15 México (claude-code, nube; Cursor/Codex no alcanzables) — Séptima vuelta de pulido: que el servidor nunca conteste en inglés. Solo textos; sin migraciones; sin desplegar.**
  - **Validación de formularios (API, `common/validacion-es.ts`):** unas 1,300 reglas de `class-validator` no traen
    mensaje propio y contestaban con el texto de la librería: «amount must be a positive number», «property stock
    should not exist». `ValidacionEnEspanolPipe` es el `ValidationPipe` de siempre (mismas opciones en `main.ts`,
    mismo 400, misma forma `message: string[]`) y solo traduce esos textos por defecto: «El monto debe ser mayor que
    cero», «Falta la descripción», «La cantidad del renglón 2 debe ser un número entero», «El campo «stock» no se
    admite aquí». Unos 90 campos comunes llevan su nombre como se dice («el monto», «la fecha de inicio»); el resto
    sale «el campo «x»». El mensaje propio de un DTO y cualquier texto que no se reconozca pasan intactos. La prueba
    corre contra la librería real, con las mismas opciones del servidor.
  - **Mensajes de error (API, 86 en 28 archivos):** 23 estaban en inglés («Project not found», «Engineer already
    assigned to this project», «Invalid base64 image data», «Image file too large. Max size: 5MB…», «Cannot close
    project…») y 22 en español sin acentos («Fecha invalida», «Rango invalido», «Credenciales invalidas», «Decision
    invalida», «Cotizacion no encontrada», «Solo se permiten imagenes o PDF»). Ahora «Proyecto no encontrado», «Esa
    persona ya está asignada a este proyecto», «La imagen pesa 6.20 MB y el máximo es 5 MB», «Fecha no válida»,
    «Rango de fechas no válido»… El aviso de presupuesto decía «Costs $X > Budget $Y»; ahora «los costos ($X) superan
    el presupuesto ($Y) por $Z». Solo cambia el texto: mismos códigos y mismas condiciones. Antes de tocar cada uno se
    buscó en web, Android, iOS y pruebas: ninguno dependía del texto viejo. No se tocaron los de máquinas (métricas,
    OIDC, `Idempotency-Key`, API keys) ni los que pone el marco («Unauthorized», «Forbidden resource», «File too
    large»): iOS reconoce esos por su texto y Android por su código.
  - **Web:** `formatApiError` traduce también los genéricos del marco, solo cuando llegan con su texto exacto
    (como JSON o como texto): «Unauthorized» → «Tu sesión expiró. Vuelve a iniciar sesión.», «Forbidden resource» →
    «No tienes permiso para esta acción.», «Too Many Requests» → «Demasiados intentos seguidos. Espera un momento y
    vuelve a intentarlo.», «Payload Too Large» / «File too large» → «El archivo pesa más de lo permitido.», «Bad
    Gateway» y parecidos → «El servidor tuvo un problema…». «Bad Request», «Not Found» y el «Validation failed
    (numeric string is expected)» de un id mal formado en la URL (585 `ParseIntPipe`) no dicen nada: gana la frase de
    la pantalla («No se pudo guardar…»). Un mensaje redactado por el servidor nunca se toca. Los lugares que
    leen el texto crudo para decidir (`esErrorSinAcceso`, `HerramientasChecklist`, proyectos) siguen igual, y la
    bitácora de contabilidad reconoce el permiso también con la frase nueva. «Solo se permiten imágenes o PDF.» en la
    solicitud de viáticos.
  - **iOS:** los datos de demostración (`DemoFixtures+PorRol.swift`) repiten los textos nuevos del servidor.
  - **Paridad:** Web hecho · API hecho (textos) · Android hecho: muestra el mensaje del servidor, ya en español, y los
    genéricos del marco ya los traducía por código (`ApiErrors.kt`); solo cambió un comentario · iOS hecho: igual
    (`NxFriendlyError`), más los datos de demostración.
  - **Prueba que fallaba según la hora (API, `attendance-duplicados.spec.ts`):** «una jornada abierta de AYER se cierra
    sola» usaba «ahora menos 24 h» como fecha del día; de las 18:00 a la medianoche de México ese instante ya cae en
    el día de hoy y la prueba fallaba. Ahora arma el día con `workDateColumn`, como el servicio. El servicio no cambió.
  - **Verificado:** `npm run typecheck` 0; jest API 6,584 de 6,585 en la corrida completa (la que falló era la prueba de asistencias de arriba; corregida y vuelta a correr sola, 8 de 8); vitest web 2,399 de 2,400 (solo `ComoSeHace.spec.tsx`, ajena y ya conocida); `ios-static-check.py`
    sin problemas.

- **21-11 ~18:00 México (claude-code, nube; Cursor/Codex no alcanzables) — Sexta vuelta de pulido: tema oscuro legible y teléfono con el dedo. Sin migraciones; sin desplegar.**
  - **Cómo se midió:** un navegador recorrió las 26 pantallas del menú a 390 px, en claro y en oscuro, midiendo lo que se
    sale de la pantalla, los controles de menos de 24 px y el contraste de cada texto contra su fondo real. Nada se
    desborda. En oscuro salieron tarjetas blancas con letra clara (contraste 1.1:1) en Costos, Vehículos y Asistencias.
  - **Causa (web, `app/ui-tokens.scss`):** un alias declarado en `:root` (`--ui-bg-2: var(--ui-surface-2)`) se resuelve
    en `:root` con el valor del tema claro y `body.dark` lo hereda ya resuelto: cambiar el token de origen no lo mueve.
    Quince alias estaban así (`--ui-bg-2`, `--ui-surface-sunken`, `--ui-surface-raised`, `--ui-fg-muted`,
    `--ui-fg-disabled`, `--ui-primary`, `--ui-focus-outline`…), usados por unas 60 reglas de 29 archivos: asistencias,
    comidas, festivos, guardias, almacén, herramientas, costos, pizarra, chat, mapas, dirección. Ahora se vuelven a
    declarar en `body.dark`. Comprobado compilando las hojas con sass y leyendo el valor en Chromium: `--ui-bg-2` en
    oscuro pasó de `rgb(248,250,251)` a `rgb(14,21,34)`.
  - **Candado:** `lib/tokens-oscuro.spec.ts` lee las cinco hojas globales y falla, nombrando el token, si un alias de
    `:root` depende de algo que el tema oscuro cambia y no se repite en `body.dark` (o en `body`).
  - **Anillo de foco (web, `app/globals.scss`):** `--ring-soft`, `--nx-panel-ring` y `--nx-panel-ring-accent` se
    declaraban en `:root` con `var(--primary)` / `var(--accent)`, que viven en `body`: quedaban sin valor y el anillo
    de foco de campos y botones de la capa antigua (`utilities.scss`) no se pintaba en ningún tema. Ahora se declaran
    en `body`. `--nx-panel-hairline-strong` y `--nx-panel-surface-overlay-strong` se suman a sus hermanos en oscuro.
  - **Con el dedo:** enlace de regreso de `PageHead` (18 px de alto), «Ver el detalle de…» en Desempeño (18 px) y el
    nombre en las tarjetas de Asistencia (21 px) crecen solo en pantallas táctiles (`pointer: coarse`); en Usuarios la
    casilla de 18 px ahora se marca tocando toda su celda y el nombre mide 25 px de alto.
  - **Hallazgos sin tocar:** en tema claro `--nx-panel-hairline`, `--nx-panel-hairline-soft` y
    `--nx-panel-surface-overlay` tampoco tienen valor (mismo motivo: `--border` y `--surface` viven en `body`); 44
    reglas caen a su respaldo `var(--border)` y 8 estilos sin respaldo se quedan sin borde (asistencia de RH,
    `ModuleStub`, pestañas de roles, portales). Arreglarlo aclara bordes en muchas pantallas: se deja para una vuelta
    con vista previa. El índice de una persona dada de baja en Desempeño va al 60 % de opacidad (contraste 2.9:1): es
    a propósito, queda anotado.
  - **Vista previa local:** el servidor de la web de esta sesión llegó a su límite de tiempo y se detuvo a media vuelta;
    las correcciones se comprobaron con las hojas compiladas en un navegador y con pruebas, no recorriendo pantallas.
  - **Paridad:** Web hecho · API no aplica (no se tocó) · Android no aplica: tema y tamaños táctiles propios (Material) ·
    iOS no aplica: igual (SwiftUI, colores del sistema de diseño de la app).
  - **Verificado:** `npm run typecheck` 0; vitest web 2397/2398 (solo falla `ComoSeHace.spec.tsx`,
    que ya fallaba antes y no es de esta vuelta); la API no cambió (jest 6580/6580 de la cuarta vuelta).
- **21-11 ~17:50 México (claude-code, nube; Cursor/Codex no alcanzables) — Quinta vuelta de pulido: que nada se vea roto ni engañe cuando el servidor no contesta. Sin migraciones; sin desplegar.**
  - **Cómo se probó:** un navegador recorre las 26 pantallas del menú con la cuenta de demostración mientras se corta
    `/api/**` (sin red) y, en otra pasada, se contesta 500 a todo (como en medio de un despliegue). Antes: casi todas
    enseñaban «Failed to fetch», el texto del navegador en inglés, y ocho dejaban además un estado que no era cierto.
    Después: las 26 avisan en español y las 26 ofrecen «Reintentar»; ninguna enseña texto crudo.
  - **Aviso de red en un solo lugar (web):** `lib/red-caida.ts` envuelve `fetch` una vez (`app/providers.tsx`) y, solo
    para llamadas a la API propia, cambia el `TypeError` del navegador por «No se pudo conectar con el servidor. Revisa
    tu internet y vuelve a intentarlo.». Sigue siendo `TypeError` y guarda el original en `cause`; `AbortError`, las
    llamadas a terceros y las respuestas del servidor pasan intactas. `formatApiError` hace lo mismo con textos que le
    lleguen ya como cadena, y traduce el «Internal server error» genérico y el «HTTP 502» pelón a «El servidor tuvo un
    problema. Vuelve a intentarlo en un momento.». Un mensaje propio del servidor se sigue mostrando tal cual.
  - **Estados que engañaban, corregidos:**
    - Costos (resumen, por proyecto y tarifas): sin respuesta del servidor decía «Esta sección es de dirección,
      contabilidad y coordinación» a quien sí tiene acceso. Sigue cerrado por defecto (no da acceso si no contestó),
      pero dice «No se pudo abrir Costos» con el motivo y «Reintentar». Un 401/403 real sigue mostrando el «no es tuya».
    - Chat: sin lista de conversaciones se veía vacío y en calma («Elige un canal…»). Ahora «No se pudo abrir el chat»
      con «Reintentar»; en teléfono, donde solo se ve la lista, el aviso sale ahí.
    - Mesa contable: «Nada urgente, puedes cobrar, pagar o cuadrar el banco» con palomita verde aunque el resumen no
      hubiera cargado. Ahora «No se pudo revisar». De paso el periodo se lee «del 1 nov 2026 al 21 nov 2026» (antes
      «2026-11-01 → 2026-11-21») en el subtítulo, el aviso de error y los vacíos.
    - Aprobaciones: tres avisos apilados más un «Failed to fetch [Reintentar]» sin estilo. Sin red se dice una sola
      vez; si falla solo un bloque, cada uno lo dice con su aviso normal (la bandeja única ya usa `InlineAlert`).
    - Diseños de cámaras, Reuniones y Mi kit de herramientas: mostraban «Todavía no hay…» o «No tienes…» debajo del
      error. Ahora dicen que no se pudo cargar. En Reuniones la tarjeta del micrófono ya no se adelanta mientras la
      página no cargó (tapaba el «Reintentar» en teléfono).
    - Desempeño del equipo: el error no traía «Reintentar». Usuarios: decía «0 resultados» y «0 cuentas» junto al error.
  - **«..» en avisos:** diez avisos pegaban «. Se muestra lo último que cargó.» a un error que ya traía su punto.
    `errorSeguidoDe(error, frase)` en `lib/erp-api.ts` los une bien (almacén, pizarra, compras, organigrama, viáticos,
    pagos a empleados, alta de vehículo, reabastecimiento).
  - **Accesibilidad:** auditoría de las 27 pantallas del menú: ningún botón sin nombre, campo sin etiqueta ni imagen
    sin descripción. No hubo que corregir nada.
  - **Paridad:** Web hecho · API no aplica (no se tocó) · Android no aplica: ya traduce el fallo de red en un solo
    lugar (`data/api/ApiErrors.kt`, «Sin conexión, revisa tu red e intenta de nuevo.») y tiene cola sin conexión ·
    iOS no aplica: igual (`NxParityComponents.swift`, «Sin conexión a internet. Revisa tus datos o Wi‑Fi.»).
  - **Verificado:** `npm run typecheck` 0; vitest web 2396/2397 (solo falla
    `ComoSeHace.spec.tsx`, que ya fallaba antes y no es de esta vuelta); la API no cambió desde la corrida en verde de
    la cuarta vuelta (jest 6580/6580) y arriba solo entraron capturas de iOS, así que no se volvió a correr.
- **21-11 ~17:15 México (claude-code, nube; Cursor/Codex no alcanzables) — Cuarta vuelta de pulido: capas a pantalla completa recortadas en teléfono, horas y fechas parejas, avisos del servidor sin «(s)» ni jerga, asistencia contra puertas en lenguaje llano. Sin migraciones. En main, NO desplegado.**
  - **Franja de 16 px en teléfono y tableta (web):** `globals.scss` limita toda ventana a `100vw - 16px` por debajo de
    900 px con `:where([role="dialog"], [class*="modal"], [class*="Modal"], [class*="drawer"]…)`. Esa red de seguridad
    también alcanzaba a las capas a pantalla completa (el fondo lleva el `role="dialog"` o su clase dice «modal»), que
    quedaban 16 px cortas: se veía una franja de la página a la derecha. Eran 17: menú del sitio público, cámara y
    «Revisa tu foto» de evidencias, ventana de checada, revisión de evidencia, vista previa de Excel, Centro operativo
    y «Mis actividades» de la pizarra, visores de comidas y de evidencias del equipo, historial de producto en almacén,
    reportes de ventas, chat y las del editor de videovigilancia. Cada una declara ahora `max-width: none`; la regla
    global quedó comentada para que las siguientes no caigan en lo mismo. Comprobado midiendo en 390, 820 y 1280 px.
  - **Candado de desplazamiento:** el menú y el buscador del sitio público y los dos portales (`components/sitio`,
    `components/portal`) ya usan `useScrollLock` (bloquea en `<html>`); era el pendiente de la vuelta de las 16:40.
  - **Horas y fechas (web):** 49 formatos de 45 archivos escribían «08:02 a.m.»; ahora «8:02 a.m.», como ya lo hacían
    `hora12Texto` y el asistente. Los de 24 h (`hour12: false`, `h23`, `en-GB`), los relojes que corren y el Excel no
    se tocaron. 11 formatos sin año escribían «21-nov» (así sale `day: "2-digit"` + `month: "short"` en es-MX); ahora
    «21 nov». Las fechas con año de contabilidad («01 sep 2026», con prueba) quedan igual.
  - **Avisos del servidor:** fuera «usuario(s)», «día(s)», «falta(s)», «factura(s)»… en cuentas y roles, RH, tickets,
    ventas, compras, avisos de cotización por vencer, correo de atraso, contrato de mantenimiento, prenómina y control
    de nómina, contabilidad (cierre, balanza, catálogo, alertas) y preparación de timbrado, con `contarEs` o la frase
    completa en singular y plural. De paso, sin jerga: «5 cuentas activas nunca han entrado» (antes «usuario(s)
    activo(s) sin primer login»), «por demasiados intentos fallidos» (antes «por force brute»), «en riesgo de irse: sin
    una venta ganada en 180 días» (antes «riesgo de churn (sin win 180d)»). Solo cambian textos; 5 pruebas que fijaban
    el texto viejo se actualizaron (`pre-nomina`, `sugerencia-nomina`, `control-nomina`, `period-close`,
    `factura-cotejo`). Hilos de nómina y contabilidad: son líneas sueltas, si traen cambios sin publicar en esos
    archivos la fusión es de texto.
  - **Asistencia contra puertas:** el panel decía «Híbrido Integra ↔ ERP», «Solo ACS», «Checador sin ACS» y explicaba
    cómo ligar con «User.employeeNumber» y «personCode». Ahora «Checador frente a puertas», «En ambos / Solo checador /
    Solo puerta», «Checada sin puerta», y la explicación (viene de `attendance-hybrid.service.ts`) en lenguaje llano.
    Título «Asistencia del equipo» (antes «Asistencia · Gestión»), «En la oficina ahora», Excel con las mismas columnas
    renombradas.
  - **RH:** la sección de multas se llama «Multas y sanciones» en el menú, la pestaña, el título y las migas (antes
    «Multas e incidencias» en el menú e «Incidencias» en la pestaña), y la bitácora «Bitácora de incidencias»; así
    «incidencias» ya no nombra dos pantallas distintas.
  - **Hallazgos sin tocar:** `useMotorGrabacion` confirma «detener sin concluir» con `window.confirm` (se deja: también
    se usa desde la ventana flotante de la grabación); en la pizarra conviven «Por empezar» y «Sin iniciar», igual en
    Android e iOS y con pruebas en las tres (es del hilo de actividades); el riel de RH no filtra pestañas por rol y
    por eso no se le sumaron Medidas ni Cargos por pérdida; con datos de demostración una salida futura suma dos veces
    las horas en la tarjeta de asistencia (no pasa con datos reales: la salida nunca es futura).
  - **Paridad:** Web hecho · API hecho (textos) · Android no aplica: las apps tienen sus propias ventanas y formatos de
    hora, y los avisos del servidor que muestran les llegan ya corregidos · iOS no aplica, por lo mismo.
  - **Verificación:** `npm run typecheck` en 0 (API y web); jest 6580/6580 con `TZ=America/Mexico_City`; vitest 2390/2391, la
    falla es `ComoSeHace.spec.tsx`, de antes y sin tocar. Después se trajo 37dc578 (solo Android e iOS de vehículos,
    sin archivos en común). `scripts/ios-static-check.py` sin problemas. En navegador: menú del sitio a 390 px
    (cubre la pantalla, la página no se mueve y se suelta al cerrar), asistencia del equipo y cuentas.

- **21-11 ~16:55 México (claude-code, nube; Cursor/Codex no alcanzables) — Tercera vuelta de pulido: pantallas de RH que eran formularios sin estilo, tabla de préstamos, ventanas propias en vez de `window.prompt` y avisos de herramienta vencida una vez al día. Sin migraciones. En main, NO desplegado.**
  - **RH (web):** Bitácora de incidencias (`hr/incidencias`), Medidas disciplinarias (`hr/medidas`) y Cargos por
    pérdida (`hr/cargos-perdida`) eran HTML sin estilo (inputs y botones del navegador). Rehechas con `PageHeader`,
    `HrModuleRail`, `Card`, `Field`, `DataTable`, `StatusBadge` y `EmptyState`; estilos en `incidencias.module.css` y
    `components/hr/rh-legal.module.css`. Misma lógica, mismas llamadas y mismos permisos. En Cargos por pérdida la
    conformidad firmada y el rechazo se piden con `PedirTexto`. Pendiente de fondo ahí: sigue pidiendo el número de la
    actividad y enlaces a evidencia/PDF en vez de un selector y un cargador de archivos (pide soporte de subida en la API).
  - **Sin `window.prompt`:** rechazar una baja en Aprobaciones (`BandejaUnica`) y devolver el plan en Supervisión ya usan
    `PedirTexto` (ventana de la plataforma, con motivo mínimo en el rechazo).
  - **Préstamos de herramienta (web):** en la tabla de solicitudes el nombre ya no se parte letra por letra (ancho
    mínimo en la celda; `width` de `DataTable` es solo una pista), el avance va compacto con «Aprobó X» debajo, «Pedida
    el…» pasó bajo la devolución (el Excel conserva todas las columnas) y aprobar, entregar y recibir quedan siempre a
    la vista (`rowActionsAlwaysVisible`, también en prórrogas y en recolección de almacén). La línea de tiempo escribe
    «21 nov, 4:34 p.m.».
  - **Avisos de vencido (API):** `checkOverdueTools` corría cada hora y creaba un aviso «URGENTE» por préstamo vencido
    cada vez. Ahora corre a las 9:00 de México y `avisarPrestamosVencidos()` avisa una sola vez al día por préstamo,
    con el día pactado bien leído (`prestamoVencido`, `textoDiaDePrestamo`, `inicioDeHoyEnMexico` en
    `plazo-prestamo.ts`): «La herramienta «X» debía regresar el 24 nov. Devuélvela o pide más plazo.» Prueba:
    `avisos-vencidos.spec.ts`. Ojo: esa tabla (`toolRequestNotification`) todavía no la lee ningún cliente; mostrarla y
    mandarla por push va con la ola de avisos.
  - **Navegación:** RH ya no repite «Plantilla» en dos filas (la de adentro dice «Personas»); las migas no repiten el
    grupo cuando se llama igual que la página («Hoy > Hoy»); rótulos de «Cargos por pérdida» y «Medidas disciplinarias».
  - **Corrección a la sección de 16:40:** el aviso del candado de jornada no llegó directo al hilo de Core (no recibe
    mensajes de otros hilos); se le pasó al coordinador.
  - **Hallazgos sin tocar:** sitio público y portales bloquean el desplazamiento en `body`; en la pizarra conviven «Por
    empezar» y «Sin iniciar»; «actualizado a las 04:42 p.m.» en Dirección; en el riel de RH «Incidencias» lleva a multas
    y «Bitácora» a incidencias; aviso en almacén cuando una serie ya salió (ola de ciclo de vida por serie).
  - **Paridad:** Web hecho · API hecho (avisos de vencido) · Android no aplica: estas pantallas de RH y la tabla de
    préstamos de escritorio no existen en la app, y los avisos los arma el servidor · iOS no aplica, por lo mismo.
  - **Verificación:** `npm run typecheck` en 0 (API y web); jest 6580/6580 con `TZ=America/Mexico_City`; vitest 2380/2381, la
    falla es `ComoSeHace.spec.tsx`, de antes y sin tocar. Después se trajo 457b41a (capa de datos de vehículos, solo
    archivos nuevos): tipos de web en 0 y su prueba nueva 10/10. `scripts/ios-static-check.py` sin problemas.

- **21-11 ~16:40 México (claude-code, nube; Cursor/Codex no alcanzables) — Repaso de procesos con la plataforma montada en local (Postgres + Redis + API + web, datos de demostración): errores reales corregidos y pantallas alineadas. Sin migraciones. En main, NO desplegado (se va con el siguiente despliegue de cualquier hilo).**
  - **Candado de jornada (hilo «mejoras de código de NEXARA Core», avisado por medio del coordinador):** el 409 `JORNADA_NO_ABIERTA` salía del
    servidor SIN su código: `AllExceptionsFilter` solo copiaba `error`, y el candado manda `code`. Ningún cliente abría
    «Registra tu entrada»; la persona veía el texto suelto dentro del formulario. Ahora el filtro pasa el código propio
    (`codigoPropio`, solo `MAYUSCULAS_CON_GUION`) en `code` y `errorCode`, sin sugerencias genéricas. En la web la barrera
    solo se abría si la llamada pasaba por `erpFetch` y ~140 archivos usan `fetch` directo: `vigilarRespuestasDeJornada()`
    (`lib/jornada-candado.ts`, montado en `BarreraJornada`) vigila todos los 409. Android e iOS buscan el código en el
    cuerpo (ese código de las apps llega con la próxima versión publicada): con esto sí lo van a encontrar, sin más
    cambio. Comprobado en navegador con un técnico sin entrada.
  - **Préstamos de herramienta, fechas:** lo que se pacta es un día y cada cliente lo mandaba distinto (web: medianoche
    UTC, que en México es la tarde anterior; prórroga web: 23:59 local; apps: mediodía UTC). La web mostraba la devolución
    un día antes y la daba por vencida desde las 18:00 del día anterior. Servidor: `tool-requests/plazo-prestamo.ts`
    (`diaDePrestamo`, `plazoDePrestamo`, `nuevaDevolucion`) lee el día que la persona quiso decir y guarda siempre el
    mediodía de México, en alta y en prórroga; mensajes claros en vez de «Parámetros de la petición inválidos». Web:
    `lib/dia-pactado.ts` (misma regla) en `ToolRequestsTable`, `MisPrestamos`, `ToolRenewalsTable`; vencido = el día
    pactado ya pasó (como Android/iOS). Se puede pedir y regresar el mismo día en la web, igual que en las apps (el
    selector ya lo dejaba elegir y la validación lo rechazaba). Las filas viejas se leen bien en la web sin tocar la
    base; las apps leen los 10 primeros caracteres de la fecha, así que una prórroga vieja pedida en la web (23:59
    local) les sale un día después: solo las ya guardadas, las nuevas quedan parejas.
  - **Chat:** `url-matrix` daba a CEO y DIR_ADMIN la pantalla del chat pero no escribir (403 al mandar mensaje o marcar
    leído; los `ceo` reales no lo notaban por ser superadmin por correo). Regla nueva con prueba: quien ve `/erp/chat`
    puede escribir (`chat-escribe-quien-lo-ve.spec.ts`). Ojo, hilo de roles: `url-matrix.ts` tiene además cambios sin
    publicar en el checkout de la laptop (ver la sección de 15:45 de más abajo); al traer main puede pedir fusión a mano.
  - **Ventanas (web):** `useScrollLock` bloqueaba en `<body>`, pero quien desplaza es `<html>`: la página de atrás seguía
    moviéndose y, peor, `body` pasaba a ser el contenedor de lo `sticky`, así que el menú lateral y la barra de arriba
    se iban de su lugar al abrir cualquier ventana con la página desplazada. Ahora bloquea en `<html>` (`lockScroll`),
    y la paleta Ctrl+K, el cajón móvil del menú y la memoria técnica usan la misma pieza. Sitio público y portales
    (`components/sitio`, `components/portal`) siguen con su bloqueo propio en `body`: no se tocaron.
  - **Piezas compartidas:** Mesa de viáticos y Supervisión ya usan `PageChrome` + `PanelTabs` + `EmptyState` y tokens
    `--ui-*` (eran las dos pantallas con encabezado, pestañas y botones propios); sin cambio de lógica ni de permisos.
    Avisos de tope de la mesa solo cuando de verdad se llegó al tope. Almacén sin la segunda fila de filtros en vacío.
    Desempeño: la columna Persona ya no corta los nombres. Títulos sin «· Gestión» / «· Aprobación» (`section-views.ts`).
  - **Textos:** fuera los «día(s)», «producto(s)», «persona(s)» en web (`lib/plural.ts`), API (`common/contar-es.ts`),
    Android e iOS; «Tu desempeño» habla de tú; resumen de dirección «1 evidencia sin revisar: es tuya» (antes «1 tuyas»);
    vacío de Cotizaciones sin jerga («el servidor emite el folio con tu nomenclatura»).
  - **Hallazgos sin tocar (siguientes vueltas):** el cron `checkOverdueTools` crea cada hora un aviso «URGENTE» por
    préstamo vencido en `toolRequestNotification`, tabla que ni la web ni las apps leen (va con la ola de avisos push);
    una serie ya despachada en almacén se puede volver a despachar (ola de ciclo de vida por serie); la tabla de
    préstamos queda apretada a 1440 px; RH muestra dos filas de pestañas que empiezan con «Plantilla»; migas «Hoy > Hoy».
  - **Paridad:** Web hecho · API hecho · Android: textos hechos; candado y fechas no piden cambio (ya leen el código y el
    día igual) · iOS: igual que Android. Pantallas alineadas (viáticos, supervisión, ventanas): solo web, las apps
    tienen su propio sistema de diseño. Publicar las apps sigue pidiendo el OK de Adam.
  - **Verificación:** sobre lo último de main (c72b099): `npm run typecheck` en 0 (API y web); jest 6576/6576 con
    `TZ=America/Mexico_City` (sin ella fallan las 4 de `accounting/qa-adversarial.spec.ts`, de antes y sin tocar);
    vitest 2380/2381, la falla es `ComoSeHace.spec.tsx` («Durante»), del hilo de actividades y sin tocar.
    `scripts/ios-static-check.py` sin problemas. Android e iOS no se compilan en la nube: los compila el CI al subir.
  - Para repetir la plataforma en local (nube, sin Docker): `service postgresql start`, base vacía + `prisma migrate
    deploy` + semillas de demostración, `redis-server`, API con `nest start` (`DATABASE_URL`, `JWT_SECRET`, `REDIS_URL`,
    `TZ=America/Mexico_City`) y `next dev --turbopack`. Para escribir como un usuario hace falta su `AttendanceDay`
    abierto (candado) y su fila en `user_companies`.

- **21-11 ~15:45 México (claude-code, nube; Cursor/Codex no alcanzables) — Evidencia en cada entrega: herramientas y almacén (API, web, Android, iOS). En main 3a83af3; API y web llegaron a producción con el despliegue de otro hilo (21-11 21:31 UTC, `ac75ed7`), migración aplicada; las apps siguen sin publicarse. En ese mismo despliegue entraron 295c1a8 (capa visual «Firma NEXARA v3») y d17bf58 (fuentes con `next/font/local`).**
  - Ola 1 del plan https://claude.ai/artifact/8mmmcCKxyzWUbQ7xv2VcDn (NEXARA contra los líderes de flotilla, herramienta,
    almacén e ingeniería). Vehículos lo lleva el hilo de perfiles; el acceso con rostro al área restringida, el de la VPN.
  - Migración `20261121204500_evidencia_prestamos_y_salidas` (aditiva, columnas anulables): `tool_requests`
    (deliveryPhotos, deliveredById, returnCondition, returnPhotos, returnNotes, receivedById) y `stock_movements`
    (fotos, series, recibidoPorId). Fotos en `uploads/tools` y `uploads/almacen`, servidas tras sesión.
  - Herramientas: `POST tool-requests/:id/deliver` y `/return` aceptan JSON (como antes) o multipart con `fotos`.
    `return` con `condicion` (BIEN | DESGASTE | DANADA | INCOMPLETA | EXTRAVIADA) exige foto (salvo extraviada) y
    explicación (salvo bien o desgaste); dañada o incompleta → pieza IN_REPAIR, extraviada → RETIRED. Sin `condicion`
    vale la regla vieja (con `damageDescription` = dañada), para las apps publicadas. Reglas puras en
    `tool-requests/evidencia-prestamo.ts`. La entrega sin foto NO se rechaza en el servidor todavía: las apps
    publicadas no mandan fotos; la web y las apps nuevas la exigen y las listas marcan «Salió sin foto».
    Cuando las tiendas tengan la versión nueva se puede volver obligatoria en la API.
  - Almacén: `POST stock/movements` y `/por-codigo` aceptan `series`, `recibidoPorId`, `activityId`;
    `GET stock/receptores`, `GET stock/receptores/:id/actividades`, `POST stock/movements/:id/evidencia`
    (8 fotos por subida, 12 por movimiento). Reglas en `warehouse/evidencia-salida.ts`. Igual: el servidor acepta la
    salida sin evidencia (apps viejas) y Movimientos la marca «Sin foto», «Sin responsable», «Sin actividad».
  - Web: `components/herramientas/EvidenciaPrestamo.tsx` (hojas de entregar y recibir, antes y después) y
    `MisPrestamos.tsx`; `ToolRequestsTable` leía mal a quien pidió y quien aprobó (salía «N/A»), corregido en
    `lib/tool-requests-api.ts`. Almacén: `VistaAlmacen.tsx` (diálogo de movimiento y visor de evidencia) y
    `ScannerAlmacenPanel.tsx`; las series entran con el lector USB, una por renglón.
  - Android: `ui/console/herramientas/HerramientasEvidencia.kt` + `EvidenciaPrestamoRules.kt`,
    `ui/console/more/EvidenciaSalidaRules.kt` y `AlmacenEscaneo.kt`. iOS: `UI/Core/Extras/HerramientasEvidencia.swift`,
    `EvidenciaReglas.swift`, `AlmacenEscaneo.swift`; el modo demostración lee los campos del multipart en
    `tool-requests` y tiene `stock/receptores`. Las fotos se toman con la cámara en vivo, no de la galería.
  - Pendiente (olas siguientes, ver el plan): tablero y suplente de Iván, carrito de varias herramientas, devolución
    de kit con faltantes, avisos push, bloque de vehículo/herramienta/material en la actividad, IA que lea series y
    compare antes/después, ciclo de vida por número de serie, devolución contra salida. Publicar las apps pide el
    OK de Adam.
  - Verificación: sobre lo último de main (con 8c207c1): prisma generate y tsc de API y web en 0; jest 6535/6539, las 4 fallas
    son `accounting/qa-adversarial.spec.ts` por la zona horaria del contenedor (UTC; con `TZ=America/Mexico_City`
    pasan 23/23, archivo sin tocar); vitest 2364/2365, la falla es `ComoSeHace.spec.tsx` («Durante»), del hilo de
    actividades y sin tocar. Android e iOS no se pueden compilar en la nube: los compila el CI al subir. iOS no
    tiene objetivo de pruebas unitarias; `scripts/ios-static-check.py` sin problemas.

- **21-11 ~22:50 México (claude-code, nube) — Vehículos: la IA aprende de las revisiones de Liz y perfil de grabación del video. Sin migraciones, sin pantallas.**
  - `danos-ia.ts` `contextoAprendido` + `danos-vehiculo.service.ts` `contextoDeRevisiones`: cada comparación lleva, como
    texto, los daños que esa unidad ya tenía (confirmados con la incidencia sin cerrar, o descartados «ya estaba al
    salir») y hasta 8 errores recientes que Liz descartó (reflejo/suciedad, «no es daño», «otro» con nota). Si la lectura
    falla, compara sin contexto. Solo corre con el interruptor prendido.
  - Perfil de grabación de la vuelta en web, Android e iOS: 720p, ~2.5 Mbps, sin audio (~6 MB por 20 s).
  - Revisado el camino de subida: `app.nexara.com.mx/api` y `api.` van de Traefik directo a la API, sin middleware ni
    Next en medio; la API acepta hasta 256 MB por petición y 80 MB por archivo. Falta ver en el servidor la config
    estática de Traefik (`/opt/traefik`, no está en el repo): en v3 el `readTimeout` por omisión es de 60 s.
  - «Devuelve la unidad» al cerrar la actividad ya lo cubre `avisos-retraso` (motivo ACTIVIDAD_CERRADA, cada 10 min de 8 a 21 h).
  - Verificación: jest de vehículos 156/156, tsc API y web 0, vitest del archivo 11/11, reglas de Kotlin 25/25 (proyecto
    Gradle aparte), `ios-static-check` sin problemas.

- **21-11 ~16:55 México (claude-code, nube) — Vehículos: capa de datos de web, Android e iOS para la captura guiada. Sin pantallas, sin migraciones.**
  - Las pantallas esperan el visto bueno de Adam a la maqueta https://claude.ai/artifact/7qbmJfGA3WopSJPr86bAjS. Esto deja
    lista la conexión con las rutas de 8c207c1 para que las pantallas solo consuman.
  - Web: `lib/vehiculos-captura.ts` (pasos, tiempos de los 8 cuadros, multipart con `capturaVersion=2`, firmas, bloque de
    la actividad, daños, incidencias, cuadros del video en el navegador) + spec 10/10.
  - Android: `ui/console/vehiculos/CapturaGuiadaRules.kt` (puro, mismos textos que la web) + `CapturaGuiadaRulesTest.kt`
    (11 pruebas; corridas en un proyecto Gradle aparte junto con `ChecklistVehiculoRulesTest`, 24/24),
    `data/api/VehiculosCapturaApi.kt`, `data/vehicles/CapturaGuiadaRepository.kt` (la salida/devolución viaja con la cola
    sin señal, igual que el checklist; tope de video 60 MB) y `data/vehicles/CuadrosVuelta.kt` (MediaMetadataRetriever,
    endereza cuadros sin rotar).
  - iOS: `UI/Core/CapturaGuiadaRules.swift`, `Data/CapturaGuiadaRepository.swift` (sin cola, como el checklist; usa
    `ChecklistVehiculoAccion.path`), `Util/CuadrosVuelta.swift` (AVAssetImageGenerator, `.mov` → `.mp4` sin recomprimir).
  - Verificación: vitest del archivo 10/10, tsc web 0, `ios-static-check` sin problemas. El código Android de datos y todo
    iOS los compila el CI (no hay SDK de Android ni Swift en la nube).

- **21-11 ~15:40 México (claude-code, nube; Cursor/Codex no alcanzables) — Vehículos: captura guiada de 5 pasos, daños con IA, incidencias y avisos de retraso. Solo API. En main 8c207c1; llegó a producción con el despliegue de otro hilo (21-11 21:31 UTC), migración aplicada, interruptor apagado.**
  - Todo detrás de `vehiculos.captura_guiada` (system_settings, apagado por omisión; en prod NO existe la fila). Apagado:
    se acepta el checklist de 7 fotos, el km menor al último registro entra con alerta `KM_MENOR` (no bloquea), no se
    avisa a Liz de alertas de km, no corre la comparación con IA ni los avisos de retraso. Prendido: salida solo con la
    captura guiada (la devolución acepta las dos), salida de inventario pide actividad, no se pide unidad para actividad
    cerrada, km menor = 400 salvo `forzarKm` de quien tiene `vehicles.review`, avisos cada 10 min (8–20 h).
  - Migración `20261121205244_vehiculos_captura_guiada` (aditiva): columnas en VehicleControl (encargadoId,
    capturaVersion, video*, firmas, lecturasKm, kmEsperados, alertasKm, avisosRetraso, analisisDanos*), tablas
    `vehicle_damage_findings` y `vehicle_incidents`, 3 valores nuevos de NotificationType.
  - Reglas puras: `vehicles/captura-guiada.ts`, `kilometraje.ts`, `avisos-retraso.ts`, `danos-ia.ts`; servicio
    `danos-vehiculo.service.ts` (Sonnet 5.5, 6 pares por llamada a 768 px), cron `avisos-retraso.service.ts`,
    interruptor `interruptor-vehiculos.ts`. Rutas nuevas: GET `vehicles/captura-guiada`, GET
    `vehicles/por-actividad/:id`, POST `vehicles/:id/firmas`, GET/PATCH `vehicles/danos`, POST
    `vehicles/:id/analizar-danos`, GET/POST/PATCH `vehicles/incidencias` y PATCH `incidencias/:id/cobro` (solo superadmin).
    `checkout` de inventario con `actividadId` crea un uso ligado a la actividad; `end-use` libera la unidad del inventario.
  - url-matrix: COORD_ADMIN con `/api/vehicles/**` approve (Liz no podía ni aprobar aunque tiene `vehicles.review`) y
    3 rutas nuevas en CORE_RECURSOS. Avisado al hilo de roles.
  - Pendiente: web (captura, bandeja de daños de Liz, bloque en la actividad), Android/iOS (video de la vuelta con
    extracción de 8 cuadros, firma), tras el visto bueno de Adam a la maqueta https://claude.ai/artifact/7qbmJfGA3WopSJPr86bAjS.
    Revisar `client_max_body_size` de nginx/Traefik para el video (tope en la API: 80 MB por archivo).
  - Verificación: tsc API 0; jest 6500/6504, las 4 fallas son `accounting/qa-adversarial.spec.ts` por zona horaria del
    contenedor (UTC); con `TZ=America/Mexico_City` pasan 23/23, archivo sin tocar.

- **20-11 ~14:20 México (claude-code) — NAS_EXPORT_TOKEN.** El compose ya pasa `NAS_EXPORT_TOKEN` a nexara-api (desde `deploy/.env.nexara`, donde quedó un valor aleatorio de 64 hex con respaldo `.env.nexara.bak-20261120-nasexport`). Toma efecto en el próximo deploy autorizado. Antes, en esta sesión: puerta `nas-portal` (acacfd9) y `nas.nexara.com.mx` activo en Traefik (`/opt/traefik/config/nas.yml`); prod sigue en da83c772.
- **20-11 ~14:15 México (claude-code) — Quién ve qué, Entrega 2 (montos, contratos, archivos). En main (b68c91dc5 API, bf57ef14e web), NO desplegado.** Todo va detrás de `visibilidad.compartimentada` (system_settings; apagado = como antes; en prod NO existe la fila). `common/visibilidad/montos.ts` tiene `ocultarMontos` (montos en null con `montosOcultos: true`), `limpiarEntradaSinPrecios` (un PATCH con el monto vacío no borra el guardado) y `ocultarContratos`. `OcultarMontosInterceptor` va en proyectos, projects, operational, work-projects, cotización ganada, costos, ficha de vehículos, ventas/* y accounting/workspace; en este último, `@MontosParaContadora` deja ver a la contadora por su puesto. `veTodoCostos` es solo superadmin con el interruptor prendido. `SoloConPreciosGuard` protege los PDF de ventas/reportes. En el chat, la tarjeta de proyecto trae `montoOculto`. En main.ts, /uploads usa `VisibilidadService.puedeAbrirArchivo`: fotos de evidencia para autor, jefes y superadmin; project-docs CONTRATO solo con Ver precios; un archivo sin registro sigue como antes. La web dice «Confidencial»; las apps no muestran presupuestos. Verificación en e518a7504: gen/tsc 0, jest 6375/6375, vitest 2328/2329; la única falla, OpsProjectDetailShell, es inestable bajo carga (sola pasa 4/4, archivo sin cambios). Despliegue a prod pedido vía coordinador: respaldo hecho (`/root/respaldos-predeploy/nexara-20261120-antes-visibilidad.dump`), pero el lanzamiento quedó bloqueado por permisos en espera del OK directo de Adam. El compose no pasa NAS_EXPORT_TOKEN. El botón «Pedir revisión» (Seguimiento.tsx) sigue fuera de main; el parche está en el scratchpad de la sesión.
- **20-11 ~15:30 México (claude-code; Cursor/Codex no usados) — Quién ve qué, Entrega 1 (registros). NO desplegado.**
  - Política central `apps/api/src/common/visibilidad/` (pura + servicio + interceptor + guard + `PATCH users/:id/accesos`).
    `User.accesos` (migración `20261120180734_accesos_persona`): `precios.ver`, `cotizaciones.ver_todas`; sale en
    `auth/profile` (`accesos`, `capacidades`) y en `req.user`. Casillas en la ficha de Usuarios (solo superadmin).
  - Cotizaciones: ve quien la creó, `asignadoA`, participantes, superadmin o `cotizaciones.ver_todas`. Interceptor
    `CotizacionVisibleInterceptor` en todo `/cotizaciones/:id` y en smart-quote (versiones, pedidos CT) → 404.
    Filtro en consulta en lista, core, partidas frecuentes, cotizar con IA, chat/ligas, exportes, actividad reciente,
    «Dirección» y cotización abierta. BI agregado y ejecutivo: solo superadmin (`SoloSuperAdminGuard`).
  - «Pedir revisión»: `POST cotizaciones/:id/pedir-revision` + `GET cotizaciones/revisores`, rol `REVISION_PEDIDA`
    (migración `20261120180800_revision_pedida`). Botón web hecho en el clon, SIN subir (espera captura/OK).
  - Evidencias: quien la subió + su cadena de jefes (`managerId`, sin jefe → cuelga de dir_operaciones) + superadmin,
    en `/evidences`, review-history, ZIP, campos, detalle/listas de actividades, chat (búsqueda) y hojas de servicio.
  - Pendiente / no tocado: kpis-equipo (usa el alcance de team-board, congelado), timeline de actividad (solo fechas),
    evidencias-escaladas (cron), workflow; montos y archivos van en la Entrega 2.

- **18-11 ~19:30 México (claude-code; Cursor cayó por conexión, Codex no usado) — Olas 0 y 1: resumen y pendientes.**
  - Producción: 922db7b8 (Tere/rh, castigo por IP con `IP_BAN_EXEMPT=187.191.42.145` en `deploy/.env.nexara` del
    servidor, Luis/Liz/dirección con `ACTIVIDADES_GESTION_URL_RULES`) y luego 2d1c0a6c (semáforo web = API,
    hora en 24 h con «¿Quisiste decir p. m.?»). Datos: 14 actividades autoasignadas a. m.→p. m. corregidas con el OK
    escrito de Adam; respaldo en la tabla `respaldo_ampm_20261118`. Quedan AN-0410/0411/0412 (4-11) sin corregir.
  - En main SIN desplegar: bae7fbc1b Android (TimeInput + pregunta p. m., sin publicar), 8d6b2a69d lote A (20 tipos
    nuevos en NotificationType + migración `20261118132000_avisos_rh_bajas_viaticos`; aviso al CEO en autos),
    984c62c93 lote B (Editar por permiso, Entregar con código, Ctrl+V por puntos), y el lote C (C1 chat sin
    escritura por lectura + no leídos en un GROUP BY + `GET chat/unread-count`; C2 lastSeenAt cada 5 min; C3 bajas
    solo a quien puede y sin recontar por menú, usuarios por empresa en revisiones; C4 una renovación en vuelo y
    solo si faltan < 2 h; C5 índices `20261118190000_indices_velocidad`; C6 `runScheduledJob` salta la vuelta si la anterior sigue corriendo; `waitForCompletion` no existe en
    @nestjs/schedule 4.1.2 de la API).
  - Pendiente: chat «Supervisión» hecho en el clon y SIN subir (espera visto bueno de Adam, capturas en un artifact
    privado). C6 sin `pg_try_advisory_lock`: con el pool de Prisma el candado de sesión se toma y suelta en
    conexiones distintas; hace falta un candado por tabla con vencimiento o `xact_lock` dentro de una transacción.
    C3 sin endpoint de conteo en servidor (habría que replicar `armarBandeja`). C7 Android ciclo de vida: no hecho.
    `CoreActivityKindsTest.unknownPeopleOnlyGetTarea` falla desde a671f6754 (tipo Administrativa), ajeno.
  - Método: el checkout compartido tiene sucios ajenos (schema, url-matrix, me.service…); trabajé en un clon fuera del
    repo (`%TEMP%
x-verif`, node_modules por junction y su propio `prisma generate`) y subí desde ahí.

- **18-11 ~13:10 México (claude-code) — Lote T2: «IP temporarily blocked» del 17-11. NO desplegado (espera OK).**
  - Causa (access log de Traefik): 17-11 13:49–14:49 MX la IP 187.191.42.145 (oficina) quedó bloqueada; la
    disparó PUT/POST de la cotización 83 con «..» → 400 «Suspicious input detected» 3+3 puntos; 607 rechazos.
  - `security.utils`: sin `..`/`%2e%2e` en el patrón del CUERPO (siguen en la URL); puntos con caducidad
    (`IP_BAN_STRIKE_WINDOW_MS`, 10 min); bloqueo 15 min (`IP_BAN_WINDOW_MS`); `IP_BAN_EXEMPT` (coma separada);
    `onEvent` → `[ip-ban] punto|bloqueo ip motivo ruta` en el log de la API (ruta sin querystring).
  - `main.ts`: solo suman puntos honeypot, método no permitido, host inválido y ruta sospechosa; content-type,
    origen, prototype pollution e input sospechoso se rechazan sin puntos. Prueba `common/security/ip-ban.spec.ts`.
  - Pendiente: poner `IP_BAN_EXEMPT=187.191.42.145` en el servidor cuando Adam confirme que es la oficina.

- **18-11 ~12:45 México (claude-code; Cursor/Codex no usados por urgencia) — Lote T: Tere (rol rh) no veía nada.**
  - Causa: la matriz y los @RBAC le cerraban `GET /api/users/hr-staff|roles|departments|:id`, `PATCH /api/users/:id/hr`,
    `GET /api/attendance/hierarchy/range` y `GET /api/analytics/bi/engineers`; la Plantilla hace Promise.all y
    caía entera en «No se pudo actualizar», igual que Asistencias («No tienes permisos para esta acción»).
  - Arreglo: reglas nuevas solo en el bloque `ROLES.RH` de `url-matrix.ts`; HR_VIEW en GET (hr-staff, :id,
    hierarchy/range, bi/engineers), HR_MANAGE en PATCH :id/hr; `getAccessibleUsers` acepta HR_VIEW y
    `isCompanyWideAttendanceViewer` cuenta `rh`. PATCH/DELETE /api/users/:id, sesiones, jefe y roles siguen cerrados.
  - Prueba: `common/rbac/rh-plantilla-tere.spec.ts` (9). Rojo ajeno sin commitear al cerrar: `tsc` en
    `costos/libro-costos.service.ts` (VehicleControl.actividadId opcional) y 8 casos rh de `actividad-propia-rbac`/
    `festivos-rbac` (la otra sesión quitó ACTIVIDAD_PROPIA a rh en url-matrix).

- **17-11 ~09:00 México (claude-code; código de Cursor, sin pasada de Codex aún) — Encargo 06: Supervisión por renglones, medidas disciplinarias y cargo por pérdida, Excel por rangos, scroll del menú, mockup corporativo.**
  - Sube las migraciones `20261117194500_plan_renglones_medidas` y `20261117203000_cargos_por_perdida` cuyos modelos ya
    estaban en `schema.prisma` desde ac5afdbf4 (los arrastró el commit de contabilidad).
  - `src/supervision/plan-renglones.ts` (renglones con cliente/proyecto, pegar texto, programar uno/todo); `src/hr/
    medidas-disciplinarias` (sin multas, art. 107/423 LFT) y `src/hr/cargos-perdida` (art. 110 fr. I, cuotas a
    prenómina); web `/erp/hr/medidas`, `/erp/hr/cargos-perdida`, `components/excel/ExcelExportadorDinamico`,
    `lib/excel-rangos.ts`; `AppShell` con scroll propio del menú; `public/mockups/corporativo-2026-11/` (solo mockup).
  - Fallos ajenos al cerrar: `role-modules.spec` (vendedor, contabilidad, `/erp/almacen`) y `tsc` api en `warehouse`
    (StockMovementType readonly) vienen de cambios sin commitear de otra sesión (almacén/proyectos).

- **17-11 ~22:00 México (cursor) — Contadora ampliación E2–E4. NO desplegar: espera OK de Adam.**
  - E2: tabla `SatCfdi` (+ migración `20261117210000_contadora_e2_e4`); ingest escribe SatCfdi además de Invoice;
    job diario vía BullMQ (`buzon-sat.diario`) + `runScheduledJob`; UI Buzón en `/erp/contabilidad/cfdi`;
    cruces SAT (`GET …/buzon-sat/cruces`: sin póliza / póliza sin UUID / cancelado contabilizado / 69-B).
  - E3: plantillas I/E/P/N + endpoints; tablero PPD; export PLZ XML; `FiscalPeriod.bloqueoModo` + módulo
    suave/duro; bug IVA complemento de pago (`pago-impuestos-dr` + `cfdi-xml.builder`, tasas 16/8/0/exento).
  - E4: parsers CSV/OFX BBVA·Banorte·Santander; import-file + match-proposals (top 3); tablero Mi cierre
    (`/erp/contabilidad/mi-cierre`).
  - Pruebas unitarias propias 23 ok (pago-impuestos, parsers, reglas, cruces, mi-cierre, bloqueo).
  - Pendiente fino: aplicar `bloqueoModo` en todas las escrituras de periodo; historial de cuenta = última
    póliza del RFC (hoy sigue la regla aprendida); Excel binario → pedir CSV/filas.
  - No tocado: projects/supervision/hr/cctv ni otros sucios ajenos (salvo schema/tenant compartidos).
- **17-11 ~21:00 México (cursor) — Estándar de proyecto (ficha/plan/listo). SIN commit ni deploy (pedido de Adam).**
  - `proyecto-completitud.ts` (+spec): niveles FICHA/PLAN/LISTO; `proyecto-salud` con INCOMPLETO, tope 99 %, ponderación por hitos.
  - Schema: solo `createdById` (+rel) en OperationalProject; migración `20261117080000_proyecto_creado_por`.
  - Alta manual exige FICHA (400 ES); altas auto/quickCreate con `permitirIncompleto`; status ACTIVE exige PLAN, COMPLETED exige LISTO.
  - Cron `proyectos-incompletos` L–S 09:00; listado KPI/chip Incompletos; ficha banner + bloqueo terminar/arrancar.
  - Pruebas: `src/projects` 102 ok; vitest `proyectos` 25 ok. typecheck limpio en rutas de projects/proyectos.
  - Falta: selector «¿De qué proyecto es?» al crear actividad, bloque «Actividades del cliente sin proyecto»+Ligar,
    Asignar con IA (responsable/fechas/nombre), medidor FICHA→PLAN→LISTO editable campo a campo, sugerencia en vivo en /nuevo,
    cablear `avisarAlNacer` en todas las altas auto.
  - No tocado: cambios ajenos (contabilidad/buzón, RH, supervision, integra-shared, client-sectors dirty).
- **17-11 ~20:45 México (cursor) — Contadora ola 1 (puntos 1–5). NO desplegar: espera OK de Adam.**
  - Buzón SAT (src/accounting/buzon-sat/): cron 06:00 MX (BUZON_SAT_AUTO), ingest idempotente por UUID, 69-B, UI /erp/contabilidad/buzon-sat.
  - Pólizas IA + bandeja /erp/contabilidad/por-contabilizar (aceptar/corregir/aprender por RFC); nada a JournalEntry sin clic.
  - «Armar con IA» en Facturas y Por facturar (POST …/armar-factura); tickets viáticos con más campos + portal gasolinera + liga CFDI.
  - Presets de fecha + Excel (contabilidad-fechas, contabilidad-excel, RangoFechasContabilidad).
  - Migración 20261117060000_contadora_ola1. Pruebas unitarias buzón/cfdi/póliza/fechas en verde.
  - Nota: schema.prisma dirty compartía modelos de otro hilo (medidas/cargos); van en este commit porque Prisma es un solo archivo.
  - No tocado: projects/supervision/hr medidas ni otros sucios ajenos.
- **17-11 ~20:20 México (claude-code, código de Cursor) — Clientes sin relleno ni «A quien corresponda». Sin desplegar.**
  - `esNombreDeRelleno` rechaza AQC/variantes en altas nuevas; mensaje pide «Administración de <empresa>».
    Reutilizar el cliente histórico A QUIEN CORRESPONDA sigue si ya existe.
  - Cotizar con IA: sin cliente → `seguridad: 'falta'`, nombre vacío, aviso; ya no elige el genérico.
  - Web: `lib/cliente-relleno.ts`; alerta danger + botón deshabilitado en ClienteRapido, CotizarConIA y AsistenteIA.
  - CotizarConIA: Atención por omisión «Administración de <cliente>» viaja en `DatosDePropuesta.atencion`.
  - Pruebas: API ventas+cotizaciones 731 ok; web cliente-relleno/cotizar-ia/ClienteRapido/CotizarConIA/AsistenteIA(relleno) ok;
    `tsc` web limpio. API `tsc` sigue rojo por trabajo ajeno (buzón SAT / supervisión / medidas).
  - No tocado: contabilidad, schema, integra-shared ni otros sucios ajenos.

- **17-11 ~19:50 México (claude-code; Cursor codifica, Codex pule) — Reglas del grupo de WhatsApp: autos, reembolso, aviso a Luis, nómina por perfil.**
  - `approval-policy`: vehículos = solo coord_admin (Lizeth). Entrega/devolución de auto exige fotos panorámicas +
    tablero; ficha muestra antes/después lado a lado; aviso si km de regreso < salida.
  - Reembolso: desde 17-11 solo tickets aprobados con foto y razón entran a la nómina.
  - `activities/aviso-luis.ts`: actividad autoasignada o del mismo día → push + chat al Supervisor General
    (dir_operaciones; si no hay, al jefe). Evidencia enviada → chat al revisor.
  - `employee-payments/nomina-alcance.ts`: rh ve toda la nómina; administrativo solo si es `finanzas@` (modo totales:
    neto, descuentos y reembolso); Mónica/Daniela sin nómina. administrativo solo tiene el control semanal en
    url-matrix (no `/api/employee-pagos`). Pendiente: UI para configurar el alcance de la contadora.
  - No es mío: `apps/web/lib/contabilidad-fechas.ts` (hilo de contabilidad, hoy rompe el typecheck web).

- **16-11 ~18:45 México (claude-code; Cursor codifica, Codex pule) — Mesa de Lizeth y RH completo de Tere. Pendiente de desplegar.**
  - `src/gestion-viaticos/` + `/erp/gestion-viaticos` (tabla `viatico_tickets`, migración `20261116195000_viatico_tickets`):
    bandeja de la gestora (coord_admin), ticket con foto ligado a viático/actividad, aprobación de Lizeth, lista «Por
    facturar» de la contadora con fecha límite (gasolina = mismo día), recordatorio 15:00, costo por actividad.
  - RH (`src/hr/expediente`, `personal-import`, `alertas`, `rh-solicitudes.*`, `src/common/aprobaciones/`; migración
    `20261116234500_rh_expediente_aprobaciones`): expediente con datos sensibles solo rh/dirección, importar
    Base_Personal con vista previa, solicitudes de cambio de puesto/jefe/sueldo (dirección) y permisos (jefe; a las 24 h
    sube a Luis y luego a dirección) en la bandeja de Aprobaciones. Bajas siguen en su tabla propia.
  - Prod 16-11 (fuera de git): revisiones de evidencia de los 10 técnicos → Luis (`revisores_evidencia`); Lizeth
    renombrada (`lizeth.antonio@`); cuenta CEO de Getzemani Del Valle (id 70); bandeja de Christian limpiada (129
    evidencias aprobadas cal. 5, faltas sem. 9-15 justificadas, viático 1 borrado lógico, 40 horas extra rechazadas).
  - Siguiente en cola: `.ai/encargos/2026-11-16-cola-04-*` (autos solo Lizeth con fotos, reembolso, aviso a Luis,
    menú de rh/técnicos, nómina: rh ve todo, contadora por alcance).

- **16-11 ~18:30 México (claude-code, código de Cursor) — Asignar con IA: evidencia hiper profesional y reglas del grupo
  de WhatsApp (rigen 17-11). NO desplegado: espera OK de Adam.**
  - `ai/asistente/elementos.ts`: cada campo trae la foto pedida por momento (`notas`, por equipo; mantenimiento con su
    texto); instalación agrega «Grabador (NVR)» si no se nombró y «Pruebas y entrega»; plural sin número →
    «Cámaras (cantidad por confirmar)» + aviso; singular sin número es uno. Ningún tipo queda sin secuencia:
    administrativas y comerciales → «Capturas de pantalla» (no fotos del monitor) + «Archivo entregable»; junta →
    «Junta»; campo sin equipos → «Trabajo realizado» con texto por subtipo. Línea «Alcance: …» al final de indicaciones.
  - Tarjeta (`AsistenteIA.tsx`): la nota de cada campo se edita y viaja en `definirCamposEvidencia`.
  - Encargos en `.ai/encargos/2026-11-16-asignar-ia-*.md` (sin versionar). Las revisiones con Luis las llevó el hilo de personal.

- **16-11 ~13:50 México (claude-code; Cursor codifica, Codex pule) — Supervisor General: plan de mañana y cierre diario. NO desplegado.**
  - `src/supervision/` (tablas `planes_diarios`, `cierres_diarios`; migración `20261116122800_planes_diarios` SIN
    aplicar): coordinadores/encargados mandan el plan de mañana a su `managerId` (o a Luis); el supervisor lo marca
    programado o lo devuelve (aviso); faltantes; cron L-V 17:00 recuerda el plan y 18:30 el cierre. Cierre del día con
    actividades y asistencias de todo el árbol de `managerId`, entregado a dirección (solo `dir_operaciones` entrega).
  - Web `/erp/supervision` (pestañas Plan de mañana / Cierre del día). Visible para dirección, arquitecto,
    dir_operaciones, coord_admin, administrativo, coord_operaciones, enc_soporte, coord_ventas, lider_diseno y rh;
    `me/navigation` lo esconde a quien no tiene gente ni es encargado. No va en «Más» de las apps (no hay pantalla).
  - Sigue en cola para Cursor: `.ai/encargos/2026-11-16-cola-02-*` (mesa de Liz) y `cola-03-*` (RH de Tere).

- **16-11 ~12:50 México (claude-code; código de Cursor, pulido de Codex) — RH: bajas con aprobación de dirección, cadenas de viáticos/vehículos e incidencias. NO desplegado (Hetzner bloqueó la IP por factura sin pagar).**
  - Bajas (`src/users/bajas/`, tabla `user_deactivation_requests`): RH solicita → PENDIENTE y aviso push a dirección
    (ceo activos sin demo/tester ni developer@); dirección aprueba/rechaza/revierte; RH puede aplicar con «Christian ya
    autorizó» + justificación y dirección recibe aviso para revisar. Desactivar pone `estadoRRHH='Baja'`. Bandeja única:
    «Bajas por aprobar» y «Bajas para revisar». `BajasController` va antes que `UsersController` (si no, `users/:id`
    se come `users/bajas`). RH puede dar de alta ing_campo, ing_soporte, administrativo, vendedor, disenador, contabilidad.
  - `approval-policy.ts`: viáticos y vehículos = coord_admin (Liz) → ceo.
  - Bitácora de incidencias (`src/hr/incidencias/`, tabla `incidencias_personal`, `/erp/hr/incidencias`): CRUD,
    `aplicar-semana` → NominaDescuento sin duplicar ni escribir en semana cerrada, importar la hoja «Incidencias» del
    Excel de Tere; resumen por persona en la prenómina.
  - Migraciones `20261116104211_bajas_con_aprobacion` y `20261116104212_incidencias_personal` SIN aplicar en prod.
  - Pendiente en prod (autorizado por Adam 16-11 16:36 UTC): altas de Oscar Muñoz, Elisa Antonio (coord_admin) y Tere
    García (rh) con `alta-usuario.ps1`; Luis a `dir_operaciones` («Supervisor General») y todo el personal activo con
    `managerId` = Luis; filas `Role` para rh y dir_operaciones.
  - En curso aparte (Cursor): `src/supervision/` plan de mañana y cierre diario de Luis; su `app.module.ts` quedó
    truncado a media edición: revisar antes de commitear eso.

- **16-11 ~01:30 México (claude-code) — Ola 5: diseñador como proyecto formal (mockup aprobado por Adam: «continua»).**
  - API (`cctv-disenos`): `POST :id/digitalizar {url}` lee con IA el croquis ya subido (`digitalizar-ia.ts`, Haiku low,
    imagen reducida a 1568 px; `CCTV_DIGITALIZAR_MODELO` lo cambia sin desplegar) y regresa muros, áreas y cámaras en px
    del croquis + dudas; no guarda. Solo croquis de ese diseño por nombre. `POST :id/documentos` guarda documentos del
    expediente en `uploads/cctv-documentos/` (PDF, imagen, Excel, Word, PowerPoint, DWG/DXF; rechaza MZ/#!).
  - Web: «Revisa lo que leyó la IA» (`DigitalizarConIA.tsx`: plano con lo detectado encima, cámaras editables, ancho
    real para la escala, muros/áreas opcionales, dudas) → `aplicarLectura` (`lib/cctv/digitalizar.ts`). Se abre solo al
    subir el primer croquis, con «Digitalizar plano con IA» al empezar y en la pestaña Plano. «Expediente» en la cabecera
    (`ExpedienteProyecto.tsx`): datos del sitio, documentos (cada PDF o imagen se digitaliza con un clic) y «Qué falta
    para entregar» (`lib/cctv/expediente.ts`). Todo vive en `plano.expediente` del plano raíz: sin migración.
  - Cadena Cursor → Codex: no se usó en esta ola (en la anterior ninguno pudo usar la terminal); la hice yo.
  - Sin probar con sesión real en el navegador (el login es de Adam); pruebas de API y web en verde.

- **15-11 ~21:20 México (claude-code) — Descarga Masiva del SAT lista para cuando llegue la e.firma. NO desplegado.**
  - `pac/descarga-masiva/`: `credencial-efirma.ts` (lee `/etc/nexara-secrets/sat/efirma/{efirma.cer,efirma.key,password}`
    o las `EFIRMA_*` de siempre; RFC, serie y vigencia del .cer; periodo ≤ 1 año, cerrado y en el pasado) y
    `DescargaMasivaService` sobre `@nodecfdi/sat-ws-descarga-masiva` 2.0 (ESM: `import()` dinámico, verificado en
    `dist`). Rechaza el CSD (`Fiel.isValid`). ZIP en `uploads/sat-descargas/<rfc>/` (privada en `PRIVATE_UPLOAD_PREFIXES`).
  - Endpoints (facturación): `POST invoices/sat/descarga-masiva/solicitudes`, `GET …/solicitudes/:id`,
    `POST …/paquetes/:id/descargar`; `GET invoices/sat/descarga-masiva` ya detecta la carpeta.
  - `deploy/docker-compose.nexara.yml`: la API monta `/etc/nexara-secrets/sat/efirma` de solo lectura. El CSD ya está
    en `/etc/nexara-secrets/sat/csd` (lo subió Adam el 15-11); la e.firma la está pidiendo Adam.
  - Lock probado con `npm@10.9.9 ci --dry-run` (el de Docker).

- **15-11 ~20:50 México (claude-code) — Ola 4: revisión con IA de actividades calificadas y avisos por chat. NO desplegado
  (Adam: «subes todo de golpe cuando acabes»).**
  - `POST ai/revision/actividad/:id` (`ai/revision/`): el código mide a tiempo/tarde (mismo `limiteDeEntrega`), fotos por
    campo, incidencias y la última calificación; Haiku dice si la calificación corresponde, sugiere 1–5, por qué, qué
    atender y qué hacer. No guarda ni cambia nada. Ficha de la actividad: «Revisión con IA» (`RevisionConIA.tsx`), solo
    con `evidences.review` o `activities.manage`.
  - Avisos por chat (`ChatService.avisoDirecto` + textos en `chat/avisos-chat.ts`): mensaje directo de quien revisó al
    dueño de la evidencia (aprobada con calificación o devuelta con observaciones), de quien reporta una incidencia a quien
    asignó y al responsable, y de quien cerró o asignó a cada pendiente cuando queda «No cumplida». Nunca truena al que
    lo llama. ChatModule entra a ActivitiesModule y ActivityEvidenceModule; el grafo de Nest resuelve (preview).

- **15-11 ~19:30 México (claude-code) — Asignar con IA por tipo y elementos, cotización editable, cotización ligada en todo tipo. NO desplegado.**
  - Asignar con IA: «instalar 4 cámaras en IPADE» = proyecto (prompt), `elem` en la salida y respaldo en código
    (`ai/asistente/elementos.ts`) → `camposEvidencia` (Cámara 1…4 × antes/en progreso/después; mantenimiento solo
    antes/después; junta, trámite y comercial sin campos; tope 40). Sin proyecto activo y con cliente: `proyectoNuevo`
    en vez de pasar a tarea. La tarjeta (`AsistenteIA.tsx`) muestra «Evidencia» editable (nombre, momentos, quitar,
    agregar) y el proyecto nuevo editable; al confirmar crea el proyecto con `operational-projects/alta-rapida`
    (ahora acepta `serviceClientId`), la actividad y `PUT evidencia-campos`.
  - Clientes: el alta rechaza nombres de relleno («N/a», «Varios», «Sin cliente»; `esNombreDeRelleno`). Siglas y
    mayúsculas ya empataban (BUAP ↔ Benemérita…, ipade ↔ IPADE), medido con el padrón real (40 clientes).
  - Cotizar con IA: cada renglón dice «Pediste: «…»», tipo (segmento) e IVA se corrigen antes de usarla;
    `destinoDe` toma el último «para» (antes «1000 tarjetas para control de acceso y 2 lectores para X» perdía los lectores).
  - Cotización ligada en cualquier tipo de actividad (`CotizacionDeActividad`, visible si ya hay una o si puede
    cotizar); solo la comercial avanza con el estado de la cotización (`sincronizarActividad` filtra).
  - Cadena Cursor → Codex → Claude: Cursor dejó el primer borrador y se colgó; su segunda corrida y Codex no pudieron
    usar la terminal (hooks de PowerShell envueltos en bash). Lo terminé yo.
  - Pendiente: descarga masiva del SAT (falta la e.firma; el CSD ya está en `/etc/nexara-secrets/sat/csd`), revisión
    con IA de calificaciones, avisos por chat, diseñador de proyectos. Desplegar pide OK de Adam.

- **15-11 ~10:30 México (claude-code) — Aprobaciones como bandeja única y menú «Por estrenar» (Adam: «lo que consideres apropiado»).**
  - Aprobaciones nunca tuvo datos (`workflow_instances` = 0). `lib/bandeja.ts` junta evidencias por revisar (me/revisiones,
    paraTi), viáticos Pendiente, horas extra y descuentos de la semana pasada (control-semanal), solicitudes de equipo y
    firmas de flujo; cada fuente callada si da 403. `components/approvals/BandejaUnica.tsx` arriba de las firmas; cifras y
    filtros de flujo solo si hay firmas. El número del menú = `contarBandeja` (sin la nómina, que pesa).
  - `me/navigation` devuelve `porEstrenar` (almacén sin stock ni movimientos, documentos, compras en cero por empresa); el
    menú los manda a «Por estrenar», al final y plegado (`FOLDED_GROUPS_STORAGE_KEY` v3).
  - Este despliegue también lleva `4e07de69` (dependencias Node 26/npm 12) que estaba sin desplegar.

- **15-11 ~01:05 México (claude-code) — Dependencias al día con Node 26.13.1 / npm 12.2.2 (solo parches y menores). NO desplegado.**
  - Subidas: next 15.5.29, MUI 7.3.11, maplibre-gl 6.18.0 (con sus `.mjs` copiados a `public/maplibre/`), sass 1.108,
    recharts 3.10, hls.js 1.7, axios 1.21.1, openai 6.49, nodemailer 10.5, firebase-admin 13.10, bullmq 5.81.5,
    express 5.3 (raíz), zod 4.6.7 (raíz), testing-library y especificadores de Nest 10.4.22 / Prisma 5.22 (ya estaban en el lock).
    `@testing-library/jest-dom` se queda en 6.9.1: npm marca la 6.10.0 como deprecada («minor con cambios que rompen»).
  - **npm 12 bloquea los scripts de instalación de las dependencias.** `package.json` lleva ahora `allowScripts`
    (Prisma, sharp, esbuild, @parcel/watcher, msgpackr-extract, protobufjs, @firebase/util, @nestjs/core; `canvas: false`,
    que no tiene binario para Node 26 y nunca compiló aquí). npm 10 (Docker) ignora ese campo.
  - npm 12 dejó `next` dentro de `apps/web/node_modules`: `scripts/next-build-resilient.js` ya lo resuelve con
    `require.resolve` desde la web (antes ruta fija a la raíz). El lock nuevo pasa `npm ci --dry-run` con npm 10.9.9
    (el de `node:22-slim`), para api y para web.
  - Node 25+ trae un `localStorage` global vacío que tapaba al de jsdom: las 248 pruebas de la web caían. Arreglo en
    `apps/web/vitest.config.mts` (`poolOptions.forks.execArgv: ['--no-experimental-webstorage']`).
  - Verificado con Node 26: typecheck, 439 archivos de pruebas de API, 248 de web (2,143 pruebas), `build:server`,
    `AppModule` carga, `next start` sirve `/contacto` y el mapa se dibuja con calles. Mayores pendientes y su costo:
    `C:\dev\.ai\dependencias-2026-11.md`.
  - No tocado: `apps/web/lib/integra-shared/_lib.ts` y `.codex/` (cambios ajenos sin commitear desde el 07/09-11).

- **14-11 ~22:10 México (claude-code) — El ERP vive solo en `app.nexara.com.mx` (Adam cambió core → app en el DNS).**
  - En GoDaddy solo quedan raíz/`www`, `app.`, `api.`, `email.` y `autodiscover.`; `core.`, `integra.` y los demás
    subdominios de páginas ya no resuelven. El middleware mandaba `app.` → `core.` (308) y el ERP no abría.
  - `586c310c7`: canónico de todos los paneles = `app` (`middleware.ts`, prueba `middleware-dominio-app.spec.ts`),
    subdomain-config/panel-urls/access-matrix/handoff/panel-home, SSO (callback `https://app.nexara.com.mx/api/auth/oidc/callback`),
    apps móviles y docs. Desplegado web + API con relevo (`/root/deploy-app-dominio.sh`, log en `/root/deploy-app-dominio.log`).
  - Traefik: solo `app-frontend` sirve páginas; `core-a-app` (301, raíz → `/erp/pizarra` para no hacer bucle con el 308
    viejo que guardan los navegadores) por si `core` vuelve al DNS; integra conserva aviso del NVR, go2rtc y `/api`.
    Health check del web: `hostname: app.nexara.com.mx` + `followRedirects: false`.
  - Certificado propio de `app.` (Let's Encrypt, vence 13-02-2027): se quitó de `acme.json` el certificado de `console`
    que llevaba `app.` como SAN con 15 hosts muertos (respaldo en `/root/respaldo-acme-20261115/`). Traefik reiniciado ~3 s.
  - Google Cloud (cliente «NEXARA Core (login web)», con el sí de Adam): agregado URI 2
    `https://app.nexara.com.mx/api/auth/oidc/callback` (se dejó el de core.). Probado: Google ya lleva a «Elige tu cuenta»
    en vez de `redirect_uri_mismatch`; el login completo con Google lo prueba Adam con su cuenta.
  - Adam: `core` NO vuelve al DNS («todo ahora en app»). Pendiente suyo: equipos/agentes con `integra.nexara.com.mx`.
  - **Apps 1.4.1 (~22:45):** la 1.4 instalada (iOS build de `72cd839a4`) solo usaba `core.` en las ligas del chat que abre
    en el navegador (facturas, asistencia ajena); todo lo demás va a `api.nexara.com.mx`, que no cambió, y no hay
    actualización obligatoria: la 1.4 sigue funcionando mientras sale la nueva. `77c09d364`: Android armaba la URL con el
    subdominio del panel en `WebPanelUrl` (`/erp`→core, `/tickets`→portal), aparte de `CORE_WEB_BASE`; ahora `/erp`→app y el
    portal no tiene web (app./tickets da 404). 1,098 pruebas de Android, paridad app-web e `ios-static-check` en verde.
  - **Android 24 (1.4.1)** subida a Play (AAB de `be8988b`, SHA-256 F2607201…8E77, sin `core.` en el dex), enviada a
    revisión: lanzamiento completo 100 %, 0 dispositivos pierden compatibilidad, publicación gestionada apagada (sale sola).
  - **iOS 1.4.1 (17): enviada a App Store el 15-11 ~00:35 México, `WAITING_FOR_REVIEW`, `AFTER_APPROVAL`** (sale sola).
    La primera corrida (`43676732062`) falló al subir: `FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED`. El que faltaba
    era el **contrato de licencia del Apple Developer Program** en developer.apple.com/account (no en Negocio de ASC);
    Adam lo aceptó y la API se abrió ~30 min después. Corrida `43684319731` subió el build 17 (VALID); la versión heredó
    10 capturas de iPhone 6.7", cuenta de revisión y notas (3,908 car.), cifrado `false`. Novedades: ligas a app.
    Script para la próxima: `scripts/asc_publicar.py` (estado, builds, preparar, enviar). Siguientes números: Play 25, iOS 18.
  - Play: la 24 pasó las comprobaciones y está «en proceso de revisión» (la ficha pública aún dice 1.4.0).
  - Pendientes en ASC → Negocio (no bloquean hoy): declarar estatus de comerciante para la UE y el «Acuerdo para apps
    gratuitas» tiene versión nueva disponible.
  - Laptop: `JAVA_HOME` apunta a `jdk-21.0.10.7-hotspot`, que ya no existe; el instalado es `jdk-21.0.13.21-hotspot`
    (Gradle falla sin ajustar `JAVA_HOME` en el comando).
  - Navegadores que ya visitaron `app.` guardan el 308 viejo a `core.`: se arregla borrando «Imágenes y archivos en caché».

- **2026-11-14 (claude-code) — Limpieza de documentación (Adam: «quita documentación y unifica»).** Borrados 25 documentos obsoletos sin referencias (auditorías, planes y prompts viejos; están en el historial de git). Índice único del repo: `docs/INDICE.md`; índice de todos los proyectos: `C:\dev\DOCS.md`; memoria compartida de Codex/Claude/Cursor/Grok: `C:\dev\.ai\memoria`. RELEVO recortado a los 3 turnos más recientes.

- **11-11 ~11:30 México (claude-code) — Accesos propios y visibilidad de reuniones (Adam, 11-11).**
  - `SHARED_SESSION_URL_RULES`: mfa/status|setup|confirm|disable, workflow/my-pending y ai/voz/estado para todo rol; sus
    `@RBAC({})`. Prueba `sesion-propia-todos.spec.ts` recorre los 18 roles. `formatApiError` ya no enseña «no puede acceder a GET /api…».
  - Reuniones: `meetings/visibilidad.ts` (`veReunion` + `ReunionVisibleGuard` en los dos controladores). Dirección ve
    todo; columna `soloDireccion` (migración 20261111170000) en true para todas las previas; las nuevas las ven asistentes,
    quien condujo y sus jefes hacia arriba. Lista y lecciones filtran. Web: «Comenzar a grabar» pregunta quién está.

- **10-11 ~15:30 México (claude-code) — Perfil de arquitecto (Adam: Josué y Jorge Leonardo asignan obra).**
  - `arquitectoAlcanzaA` (`me/equipo-alcance.ts`): rol `arquitecto` llega a quien reporta a operaciones@ (David) o
    jose.ramirez@ (José Antonio), por jefe y no por correo. Crea tarea/proyecto/obra por rol (Josué sigue con su fila
    por correo, con comercial); a sistemas se le suma obra solo cuando asigna un arquitecto. Asignar con IA abierto al rol.
  - Salvador, Erick, Ricardo y Genaro faltaban en RECEIVE_BY_EMAIL (solo recibían tarea): ya reciben obra.
  - Jorge Leonardo Plácido Torres: Adam lo da de alta en Perfiles (rol Arquitecto) y guarda sus claves en
    `secrets/PASSWORDS NEXARA.xlsx`; Claude no crea cuentas con contraseña.

- **10-11 ~19:30 México (claude-code) — Core premium, ola 1 (Adam: «sí», con cada pestaña y la barra lateral).**
  - Estilo del prototipo del 08-11 pasado a código como bloque final en cada módulo base: `AppShell.module.scss` (menú de
    noche en los dos temas vía `--sb-*`, buscador, activo verde, barra superior translúcida), `base.module.css` (título 30 px,
    primario con relieve), `piezas` (Stat en tarjeta), `ModulePage` (lista), `DataTable`, `DashKit` (banda de Hoy) y `ui/PageHeader`.
  - Ola 2: Análisis de Nómina (`components/finance/AnalisisNomina.tsx`, seis semanas del Control semanal) arriba de los
    pagos registrados; tokens claros `--ui-bg` #f3f5f9 y `--ui-elev-1/2` con la sombra premium; bandas de Costos,
    Vehículos y Desempeño con el mismo azul noche. Recorridas 16 pantallas; faltan subpestañas y editores (cotización, CCTV).


_Turnos anteriores recortados el 2026-11-14 (limpieza de documentación). Historial completo: `git log -p -- .ai/RELEVO.md`._



- **16-11 ~21:52 México (codex) — Pulido del estándar de proyectos de Cursor. SIN commit, push ni deploy por orden de Adam.**
  - Hecho: editor de faltantes + foco completar=1, FICHA→PLAN→LISTO y botones bloqueados; alta con ficha en paso 1 y nombre sugerido editable. Selector cliente/proyecto en web/IA y nativos; ligar actividades transaccional por empresa/cliente y fechas de México; API bloquea instalación sin proyecto. Avisos al nacer conectados, agrupados por persona/día local, escalado con historial al tercer día hábil y supervisor por rol/membresía. Salud no cierra por fecha real aislada ni con hitos pendientes.
  - Verificado: typecheck web verde; foco API 138/138 y web 80/80. Typecheck global: 4 errores ajenos de contabilidad. Suite completa API: 6028 pasan/46 fallan, 12 suites ajenas; web: 2256 pasan/2 fallan, clientes y cotizaciones ajenos. Detalle y lista exacta de rutas: .ai/REVISION-PROYECTOS-CODEX.md.
  - A medias / siguiente: QA visual 390/1536, compilar y recorrer móviles, integración con BD y notificaciones reales; corregir fallos globales desde sus sesiones responsables. Cliente inválido se corrige en padrón; banner no cambia identidad. No declarar producto visualmente validado.
  - No tocar: schema.prisma, contabilidad, RH, supervisión, CCTV, viáticos, vehículos, prenómina, AppShell, integra-shared y migraciones ajenas. Se preservó todo lo previo; sin producción.

- **17/11/2026, 09:09:19 México (codex) — Proyectos olas 2 y 3. SIN commit, push ni producción por orden de Adam.**
  - Hecho: OperationalProject maestro, alta comercial+operativo atómica, CRM/bookmarks resuelven el id operativo; WorkProject solo lectura y migrador en simulación por defecto (nunca ejecutado), clientes reales por empresa, histórico como nota, listado único sin perder reportes especializados. Project público documentado.
  - Hecho: material a costo de salida por actividad/proyecto y Sin ligar; lectura de sesiones/tarifas y otros rubros a fecha sin escribir, cerrado y tarifa histórica conservados, prioridad manual sin doble cargo. Ficha con diferencias/consumo/orígenes, márgenes y costo al terminar solo calculable; listado con semáforo y sobrecosto. Cron operativo comparte una lectura por empresa; avisos agrupados por persona/día con umbrales estrictos, dedupe, supervisor y membresías activas.
  - Verificado: Jest 411 pruebas distintas en focos/regresión (ventas/work-projects/projects259, costos92, avisos14, almacén7 y regresiones almacén/SLA39); Vitest63 (UI22, compatibilidad41). Typecheck web exit0. Typecheck API solo2 errores ajenos: accounting.service.ts561 isSuperAdmin en UserSelect y banco/estado-cuenta-import.service.ts72 falta skip. Prisma generate y AppModule preview PASS sin BD; diff-check propio limpio. QA SeccionCostos390/1536 en harness aislado sin overflow, capturas vistas.
  - A medias: integración con BD y avisos reales no ejecutados por alcance; migración 20261117083034_stock_proyecto_maestro creada sin aplicar. Suite amplia costos tiene una aserción ajena previa en vehiculos/lectura-ia sobre campos de ticket; foco propio92/92 verde.
  - Siguiente: revisar .ai/OLAS23-RESULTADO.md; inventario completo C:\dev\encargos\olas23-rutas.txt. Aplicar migración y validar integración en entorno autorizado posteriormente. Pull --rebase no puede ejecutarse con cambios ajenos sin commit; se preservan sin stash.
  - No tocar: contabilidad ajena, RH, supervisión, CCTV, viáticos, vehículos, prenómina, AppShell, integra-shared, page-matrix y migraciones ajenas. No se hizo commit, push, reset, stash ni despliegue.

## 21-11-2026 15:45 · claude-code · asistencia, cierre de jornada y candado (hilo «mejoras de código de NEXARA Core»)

En producción (origin/main `ac75ed7c9`):
- Pizarra con una sola regla de atraso (`semaforo-actividad.ts`), todas las atrasadas por persona, «Libre» solo por entregas de hoy.
- Cierre de jornada siempre: salida propia, automática, de jefe, barrido 00:10 y **al checar entrada** (`alChecarEntrada`, evento `ATTENDANCE_CHECKIN`). La pausa no protege.
- Turno de noche: entrada ≥ 18:00 no se corta a las 23:30 (`esEntradaDeNoche`, cron horario `cerrarJornadasDeNocheOlvidadas`); segundo turno el mismo día = jornada del día siguiente (`diaDeJornadaParaEntrada`); la salida toma el día de su jornada.
- Candado «sin entrada no se trabaja»: `attendance/candado-jornada*.ts`, interceptor global, 409 `JORNADA_NO_ABIERTA`; se apaga con `JORNADA_OBLIGATORIA=0`; exentos por id en `JORNADA_EXENTOS` (esa variable aún no está en el compose). Web: `BarreraJornada` + `lib/jornada-candado.ts`; apps: código listo, llega con la próxima versión publicada.
- Checada web por persona: `attendance.web_checkin_until.user.<id>` en `system_settings`. Luis (id 7) abierta hasta 2026-12-01.
- KPIs: `noSeMide` (RH y coord_admin fuera), `sinChecador` (RH no checa), entrega real.
- Resumen diario a dirección 8:30 (`activities/resumen-diario*.ts`), se apaga con `RESUMEN_DIARIO=0`.
- `scripts/verificar-commit.sh <commit> api|web`: tsc sobre el commit exportado. Úsalo antes de publicar: el checkout local va atrás de origin/main y un `tsc` local engaña (así falló un build el 20-11).

En disco SIN publicar, esperando el visto bueno de Adam para sus migraciones (no subir a main antes: el despliegue aplica toda migración que encuentre):
- Actividades de un solo día + desglose por día: `activities/actividad-un-solo-dia.ts`, `ai/asistente/asistente-desglose-dias.ts`, `OpsActivityForm.tsx`, formularios Android/iOS, migración `20261120214500_actividad_serie_diaria`.
- Horarios, horas extra (fuera de 10–18), productividad en tres ejes y pago de nómina (API): `attendance/horario/*`, `cierre-con-horario.ts`, `employee-payments/pago-semanal.ts`, `nomina-pago.service.ts`, migraciones `20261121140500_horario_dia_productividad` y `20261121162000_nomina_pago_semanal`. 1,509 pruebas en verde en local. Faltan pantallas web y apps.
- Ojo: Cursor tocó `common/rbac/url-matrix.ts` (archivo sucio de otra sesión) para restaurar `FORMATOS_ACTIVIDAD` a RH; no lo publiqué.

Encargos escritos sin empezar: `.ai/encargos/2026-11-20-ia-aprendizaje-recurrente.md`. Regla nueva para todos los agentes: `C:\dev\scripts\ai-os\PARIDAD-MOVIL.md`.

## 13-12-2026 11:50 México · claude-code · Capataz por dentro de cada pestaña: Proyectos, Viáticos y Usuarios (hilo de la reestructura)

- Adam (13-12): «ayúdame a hacer más riguroso el capataz aún y darle rondas más robustas al sistema». El capataz ahora abre cada
  pestaña de cada pantalla y la mide (guía `C:\dev\scripts\ai-os\CAPATAZ-DISENO.md` §2m).
- Rondas sobre `/erp/proyectos`, `/erp/proyectos/25`, `/erp/proyectos/22`, `/erp/gestion-viaticos` y `/erp/users`, 11 anchos y cada
  pestaña a 390 y 1366: ronda 13 = 0, 14 = 3, 15 = 8.6, **16 = 10/10 automático** (informe `C:\dev\temporal\nx-reest\r16\INFORME.md`).
- Web, lo corregido: casilla de 24 px en táctil y select chico que ya no se sale de su envoltura (`components/base/campos.module.css`);
  Alcance pinta solo los apartados con renglones y un solo aviso de lo que falta; Costos junta «Sin cotización / venta / indirectos»
  en un aviso, `h2` en vez de `h3`, lista como `ul`, letra de 14 px (`components/costos/costos.module.scss`, compartido con el módulo
  Costos); Actividades con el renglón de datos a tamaño de cuerpo y casillas separadas; pestañas de la ficha en dos renglones desde
  845 px; Historial no repite «Sin movimientos»; Viáticos dice «Falta responsable»; Usuarios dice «Ninguna» en vez de cuatro ceros.
- API: `gestion-viaticos.service.ts` da los importes con separador de miles. Android e iOS: detalle de proyecto (reglas y prueba).
- Verificado: web `tsc` limpio y Vitest 406 archivos / 3,501 pruebas; API `jest src/gestion-viaticos` 28/28 (el spec del controlador
  no carga en este clon por `@nestjs/passport` faltante, ajeno al cambio); Android `ProyectoDetalleRulesTest` verde el 12-12; iOS sin
  Mac, corre en CI.
- A ojo quedó anotado, sin corregir: en Usuarios las tarjetas «Inicios de sesión» e «Intentos fallidos» quedan casi vacías, y la
  tabla de Costos de un proyecto sin movimientos enseña seis renglones de «—».
- **Nada desplegado.** Sin migraciones. Entorno local: `C:\dev\temporal\nx-reest\levantar.ps1` (base 55491, API 3121, web 3026).
- Paridad: Web hecho · API hecho (formato de importes) · Android hecho (detalle de proyecto) · iOS hecho en código, sin compilar aquí.

## 13-12-2026 12:10 México — claude-code — pendientes a ojo de Usuarios y Costos (ronda 19)

- `apps/web/app/(panels)/erp/users/page.tsx`: las gráficas de inicios de sesión e intentos fallidos solo se pintan si
  tienen datos; las tarjetas restantes (Mayor riesgo, Cuentas por área, Dispositivos) se reparten el ancho.
- `apps/web/app/(panels)/erp/proyectos/_componentes/SeccionCostos.tsx`: la tabla solo trae rubros con cotizado, gasto o
  movimientos; los demás se nombran en una línea. El último `h3` de la pestaña pasó a `h2`.
- Verificado: `tsc` 0 errores; Vitest de Costos 32/32; capataz ronda 19 (`C:\dev\temporal\nx-reest\r19\INFORME.md`),
  Usuarios y fichas 22 y 25 a 360/390/844/1366/1920 con pestañas: 10/10 automático.
- A ojo todavía no es 10. Notado, no tocado: en Costos la banda dice «Margen real $290,000 · 100 %» con costo $0 (engaña)
  y «Margen cotizado —·—»; en Usuarios el título «Qué alcanza cada rol» queda pegado a las tarjetas de arriba.
- Nada desplegado. Web: hecho. API: no aplica. Android/iOS: no aplica (pantallas solo de escritorio/web del ERP).

## 13-12-2026 12:20 México / 18:20 UTC — claude-code — PRODUCCIÓN: chats vacíos borrados y vistas previas corregidas

- Adam (hilo «Reestructura», 18:16 UTC): «sí se borraron los datos pero siguen apareciendo los chats por fuera como si aún
  tuvieran esos mensajes y sí, bórralo de producción eso porfa».
- Causa: las purgas del 11 y 12-12 borraron filas de `chat_messages`, pero `chat_channels.lastMessageAt` y
  `lastMessagePreview` se quedaron con el texto del mensaje automático («Resumen de ayer…», «Aprobé tu evidencia…»).
- Respaldo: `/root/respaldos-predeploy/nexara-20261213-antes-limpiar-chats-vacios.dump` (174 MB, 301 tablas con datos).
- En una transacción (`/root/chat-q2.sql`): 31 canales DIRECT sin un solo mensaje borrados (sus miembros caen en cascada;
  un directo se vuelve a crear solo al escribir); 6 canales con mensajes de personas recibieron la vista previa y la fecha
  de su último mensaje vivo. Los canales públicos y los 42 mensajes de personas no se tocaron (42 vivos antes y después).
- Verificado por consulta: quedan 17 canales (13 con conversación real, 4 públicos vacíos) y ninguna vista previa automática.
- Pendiente: si se vuelve a purgar mensajes, recalcular la vista previa del canal en el mismo paso. Sin cambio de código.
- Plataformas: Web/Android/iOS leen la lista de la API, se corrige sola al refrescar. API: sin cambio de código.

## 13-12-2026 12:50 México — claude-code — ocho módulos por dentro, rondas 20 a 22 (72 → 33 tachones)

- Medidos con el capataz a 390 y 1366 con pestañas: Actividades, Clientes, Cotizaciones, Vehículos, Almacén, Asistencias,
  Costos y Calendario. Ronda 20: 0/10 (4 bloqueos, 34 graves). Ronda 22: 1 bloqueo, 14 graves, 18 menores.
- Hecho: festivos como tarjetas en teléfono (`FestivosPanel.tsx`, `festivos.module.css`); «Horas sin proyecto» de Costos
  sin barra lateral en teléfono y título al tamaño del ERP (`costos.module.scss`); botones táctiles a 8 px
  (`pizarra.module.css`, `reuniones.module.css`, `DataTable.module.scss` con 44 px en acciones de fila); enlaces de la
  revisión de vehículos subrayados (`revision.module.css`); tamaños de letra a la escala (`vehiculos-core`, `asistencias`,
  `clientes-core`, `PersonalCalendar`, `DataTable .personSub`); `title` en textos recortados (Clientes, Comidas); nombre
  accesible del botón de día en Horarios; banda de Costos de proyecto: «Sin gastos aún» y «Pendiente» en vez de «100 %» y
  «—·—»; API: títulos del calendario sin emojis (`calendar.service.ts`).
- Capataz (`C:\dev\scripts\capataz\lib\medidor.js`): `tapado-por-barra` ya no tacha un contenedor por su propia columna
  congelada.
- Verificado: `tsc` web 0 errores; Vitest web 406 archivos / 3,501 pruebas en verde. La API local corre de otro checkout,
  así que el emoji del calendario sigue saliendo en la medición local hasta recompilarla.
- Falta (ronda 23): avisos de «sin datos» repetidos (Vehículos, Almacén, Asistencias), cifras en cero, 6 tamaños de letra
  en Almacén/Vehículos, salto al cargar Vehículos en teléfono, renglones de 41 px en festivos y 7 px en Actividades. El
  bloqueo que queda (404 de `me/kpis/equipo/43`) es la cuenta de prueba, que no está en su propio alcance de KPIs.
- Nada desplegado. Web: en curso. API: un texto. Android/iOS: no aplica a estas pantallas; pendiente renovar capturas de
  tienda antes de publicar (pedido de Adam, 13-12).

## 13-12-2026 13:15 México / 19:15 UTC — claude-code — despliegue iniciado y DETENIDO a petición de Adam

- Adam, 19:04 UTC en el hilo «Reestructura»: «Despliega y después haz que lleguen cada módulo a diez porfa». A las 19:09 UTC
  en el chat del proyecto: «Espera a que todo llegue a diez porfa». Manda lo último: no se despliega hasta el 10.
- Lo que alcanzó a pasar: respaldo `/root/respaldos-predeploy/nexara-20261213-predeploy-598088be.dump` (174 MB, 301 tablas)
  y `/root/deploy-migrar-sin-corte.sh` hizo `git pull` (checkout del servidor en `598088be8`) y empezó a construir la
  imagen de la API. Lo detuve ahí (procesos míos). No hubo migración (main no trae ninguna nueva), ni cambio de API ni de web.
- Verificado: `nexara-api` y `nexara-web` siguen con la versión `77386132` (`/api/health/live`), login 200.
- Ojo para el siguiente despliegue: el checkout del servidor ya está en `598088be8`; el script hará pull de lo nuevo y
  construirá desde ahí. El permiso de desplegar se vuelve a pedir cuando todos los módulos tengan 10.

## 14-12-2026 06:10 UTC — hilo «Reestructura» (claude-code): el proyecto completo por dentro y panel de quién hace qué

En main, **sin desplegar** al escribir esto. Verificado: API tsc 0 y jest `src/projects src/costos src/panel-actividades` 31 suites / 488 pruebas; web tsc 0 y vitest proyectos + vehículos + viáticos + panel 20 archivos / 87 pruebas. Sin navegador ni capataz todavía.

- **Planeación del proyecto** (pestaña nueva): personas, horas por día, turno, local o foráneo y cantidades; salen horas, horas por persona y días. `GET/PUT /proyectos/:id/planeacion` (migración `20261214023500_proyecto_planeacion`, solo columnas nuevas). Rendimiento con ±10 %.
- **Ocupación**: `GET /proyectos/:id/ocupacion/:userId` dice en qué otros proyectos vivos está la persona y los días de atraso si sale de allá. Falta usarlo en la pantalla de Equipo.
- **Cotizaciones del proyecto**: cuentan las ligadas con `proyectoId`; botón «Ligar aquí» en las otras del cliente (`POST /cotizaciones/:id/destino`).
- **Planos**: la pestaña lista los documentos `PLANO` (los PDF del diseñador de cámaras) y los diseños, también los mandados con «Mandar al proyecto» aunque el cliente no coincida.
- **Gastos y vehículos** del proyecto por `proyectoId` (operativo) o por sus actividades. `viaticos.projectId` es el proyecto comercial viejo: no usarlo.
- **Ganancia solo del dueño**: `veGanancia` en `costos-acceso.ts`; venta y margen llegan `null` a quien no es CEO o superadmin (contadora y coordinación siguen viendo el costo).
- **Quién hace qué ahora**: `GET /actividades-panel/en-curso` (módulo `panel-actividades`) y pantalla `/erp/actividades/ahora`. Falta ponerle entrada en el menú.
- **Movimiento de datos** (fuera del repo, `C:\dev\datos\proyectos-claude\nexara\reestructura-2026-12-12\`): orden `servicios-2026-12-14/cargar-se-taskus.sql` → `mover-datos.sql` → `unir-anfora.sql`. Ensayado dos veces en `nexara_ensayo2`: 18 proyectos → 8, 37 cotizaciones a proyecto, 34 a Operativo, 38 borradores, 1,048 actividades y 109 cotizaciones intactas. OK de Adam: 02:26, 02:34 y 03:55 UTC del 14-12.
- Paridad: Web hecho · API hecho · Android e iOS pendiente (planeación, expediente y panel no están en las apps; las lleva el hilo de apps).

## 14-12-2026 19:00 UTC — claude-code — hilo «Homologar las apps»: apps sobre la reestructura (Servicios, Viáticos, Vehículos, Operativo)

En main, SIN publicar. Compilado solo en el CI de GitHub (la laptop no compila por RAM).
- `41d460764` Servicios: módulo `erp-servicios` en Android e iOS (mis tickets, entrada y salida con GPS, fotos de antes y después, resolver). La API ahora nombra `erp-servicios` en `me/navigation`.
- `291a87dc5` Viáticos: pedir y asignar por Proyecto, Servicio u Operativo (`destino`, `proyectoId`, `servicioClienteId`, `foraneo`); rubros de `viatics/panel/rubros` con respaldo local; bloque común `SeccionDestinoGasto` en las dos apps.
- `c9ab7b56c` Vehículos: pedir con destino (sin actividad); la gasolina de un préstamo en uso va a `vehicles/prestamos/:id/gasolina` con foto del ticket o de la bomba.
- `23eb1f94c` + `14381d01e` Operativo: módulo `erp-operativo` (Tareas, Comercial, Clientes finales; nueva tarea en dos toques; ficha del cliente con llamar y WhatsApp). El cuadro grande Operativo abre el módulo y, sin él, Mis actividades. Demo de iOS con `operativo/**`.
- No usados todavía: `viatics/panel/mio` y `vehicles/prestamos/mio` (las pantallas actuales ya listan lo propio).
- Pendiente: Desempeño (no está en main), capturas nuevas por ios-screenshots y capataz. El CI web rojo viene de `e7fe512ff` (module-guides.ts sin erp-operativo ni erp-documentos), avisado al coordinador.
- Plataformas: Web no aplica (ya estaba); API una línea de navegación; Android e iOS hechos, pendiente CI verde de `14381d01e`.

