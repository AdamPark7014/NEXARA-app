# Auditoría de RECURSOS: Vehículos, Herramientas y Almacén (NEXARA Core)

Fecha: 29-11-2026 · Agente: claude-code (solo lectura) · Commit base: `751302280` en `main` · Producción consultada con `nxsql.sh` (solo lectura).
Grupo: VEHÍCULOS (flotilla, solicitud y asignación, entrega y regreso, captura guiada de 5 pasos, firmas, gasolina, IA de daños, bandeja de Liz, vista de dirección), HERRAMIENTAS (préstamos, kit, daños, escáner) y ALMACÉN (inventario, entradas y salidas, reabastecimiento).
Referencias: ninguna de `C:\dev\referencias` (es una auditoría de solo lectura); la comparación con líderes sale de `dominios.md` (secciones 5 y 9) y de conocimiento general, sin clonar ni abrir repos.

---

## 0. Por qué no se usan (la respuesta corta)

Los tres módulos están construidos casi completos y **nunca se han usado**. No es un problema de funciones: es de «puerta de entrada». Los números de producción lo prueban (sección 2): las tablas de uso no tienen ni una fila y los contadores de id (`pg_sequences`) nunca arrancaron, o sea que no hubo datos que alguien borrara después.

Las seis causas, en orden de peso:

1. **Nadie tiene la tarea de cargar.** La junta del 13-11 (`operational_meetings` id 13) explicó el alcance a Luis y quedó escrito: «No se fijaron responsables ni fechas» y, en pendientes sin responsable, «Capturar manualmente el inventario de herramientas, con foto, modelo, número de serie y SKU». Desde entonces, ni Iván (id 10) ni Liz (id 68) han hecho una sola escritura en estos módulos (consulta 3.c).
2. **Cargar cuesta demasiado y no hay carga masiva.** Una herramienta pide 2 fotos obligatorias + serie (la única vez que se intentó, 08-10, falló por las fotos y el servidor lo llamó «403»). El almacén no tiene importar Excel, no se liga al catálogo CT (15,233 artículos que ya están en la base) y la consulta de UPC es el plan gratis de un tercero (~100 al día). Iván tendría que teclear cientos de artículos uno por uno.
3. **Liz no tiene dónde trabajar sus vehículos.** No existe pantalla para aprobar una solicitud, ni en web ni en las apps (la de las apps es solo de dirección). El aviso que le llega la manda a una dirección (`?tab=requests&highlight=`) que la página ignora. Tampoco puede asignar una unidad a otra persona ni «pedir actividad a Luis» (decisión del 17-11 que no está en el código).
4. **Lo nuevo del 21-11 está en API pero sin una sola pantalla** (captura guiada, firmas, daños con IA, incidencias, bloque «Vehículo» en la actividad, recordatorios): web, Android e iOS solo tienen la capa de datos. Además está apagado (la fila `vehiculos.captura_guiada` no existe en producción) y la muestra visual sigue esperando el visto bueno de Adam desde el 22-11.
5. **Casi nadie de campo tiene algo que pedir.** Hay 0 herramientas de la empresa real, 0 productos y 1 camioneta. Sin inventario cargado, «Pedir prestado», «Mi kit» y el checklist de herramientas por actividad salen vacíos. Y la camioneta exige una actividad para pedirla, con un selector que carga las 200 actividades más recientes sin filtrar.
6. **Un solo operador por correo.** Aprobar préstamos y dar de alta herramientas es de dos correos fijos; el almacén y el alta de unidades dependen de Iván por correo. Sin suplente, sin tablero propio y, de octubre a noviembre, Iván tuvo 403 en todo el almacén (del 07-10 al 04-11, arreglado en `b92d67eb` según `nexara-apps-por-rol-2026-11.md`).

Una pregunta de negocio que cambia las prioridades: **¿cuántas unidades reales tiene NEXARA?** En producción hay 1 (`VehicleAsset`, id 1, Nissan Frontier 2026). Con una sola unidad, lo que más vale es la bitácora simple de esa camioneta (salida, regreso, gasolina, quién la trae), no la telemetría de flotilla.

---

## 1. Veredicto en 3 frases por módulo

**Vehículos.** Es el más rico en funciones (ficha con manual leído por IA, costo por km, gasolina con ticket, plan de servicio, 7 fotos con cámara en vivo, y por API la captura guiada, daños con IA e incidencias), pero la única unidad nunca salió por la plataforma: 0 usos, 0 cargas, 0 fichas. Lo más grave: Liz no puede aprobar nada (sin pantalla en web ni apps) y todo lo del 21-11 no tiene pantallas, además de estar apagado; prenderlo hoy bloquearía toda salida de vehículo. Lo más barato: el 403 de Tere, el enlace del aviso de Liz y que `PATCH /vehicles/:id` salta la cadena de aprobación.

**Herramientas.** Muy completo (préstamo con código de recogida, plazos, renovaciones, kit por persona con inspección y cron, evidencia de antes y después, escaneo), pero la empresa real tiene 0 herramientas: las 2 que existen son de demostración en la empresa «NEXARA Demo». Lo más grave: dar de alta una pieza exige 2 fotos y serie, no hay carga masiva y solo dos correos pueden operar; la junta del 13-11 dejó la captura sin responsable. Lo más barato: validar el alta en el servidor (hoy acepta nombre y serie vacíos), poner el código de barras en la etiqueta PDF y definir suplente.

**Almacén.** Es la pantalla más grande (10 pestañas, escáner con cámara, reabastecimiento diario) y está totalmente vacía: 1 almacén sin ubicaciones, 0 productos, 0 existencias, 0 movimientos, 0 compras. Lo más grave: no hay camino para la carga inicial (sin importar Excel, sin ligar el catálogo CT, sin responsable) y Luis ve botones de escritura que el servidor le niega. Lo más barato: alinear lo que ve Luis con lo que el servidor le deja y avisar cuando una lista se corta en 500.

---

## 2. Uso real en producción (solo lectura)

Empresa real = `company_profile` id 1 (NEXARA). Id 2 = «NEXARA Demo» (datos de tienda). Consultas con `nxsql.sh`.

| Qué | Cifra | Consulta |
|---|---|---|
| Vehículos (`VehicleAsset`) | **1** (id 1, creado 30-06-2026, estatus Disponible) | `select * from "VehicleAsset"`; `VehicleAsset_id_seq` = 1 (nunca hubo otro) |
| Usos / solicitudes (`VehicleControl`) | **0** | conteo con `query_to_xml` sobre `information_schema.tables`; `VehicleControl_id_seq` vacío |
| Daños IA, incidencias, posiciones GPS | **0**, **0**, **0** | idem |
| Ficha (`vehiculo_especificaciones`), documentos, planes, servicios, cargas de gasolina | **0** en todas | idem |
| Herramientas (`tool_inventory_items`) | 2, **ambas en la empresa 2 (demo)**, con fotos `/uploads/demo-play/...` y `createdById` nulo. Empresa 1: **0** | `select id,"createdById","panoramicPhotoUrl","companyId" from tool_inventory_items` |
| Préstamos, kits, inspecciones, renovaciones, checklists de actividad | **0** en todos; secuencias sin arrancar | idem |
| Almacenes | 1 (`ALM-01 Oficinas Explanada Puebla`, 29-06), `warehouse_locations` = **0** | `select * from warehouses` |
| Productos (`Product`), existencias, movimientos, lotes, reservas, conteos | **0** en todos (`Product_id_seq`, `stock_movements_id_seq` sin arrancar) | idem |
| Compras (`purchase_orders`, requisiciones, RFQ) | **0** | idem: sin OC no entra material por recepción |
| Catálogo mayorista `productos_ct` | 15,233 (no está ligado al almacén) | `select count(*) from productos_ct` |
| Avisos de vehículos, herramientas o almacén en `notifications` | **0** en la vida de la tabla (35,280 filas en total) | `select category,type::text,count(*) from notifications where category in (...) or type::text ~* '(VEHICLE|TOOL|STOCK|WAREHOUSE|REABAST|INVENTORY)'` |
| Escrituras en `audit_logs` (desde 26-09) de estos módulos | solo **11**: 10 del usuario 1 el 02-11 (`vehicles/ficha/leer-manual` ×2, `rendimiento-oficial` ×5, `leer-foto` ×2 y 1 `PUT estandar`) y 1 `POST_FAIL` de `tool-requests/inventory` el 08-10 | `select "entityType",action,count(*) from audit_logs where "entityType" ilike any(...)` |
| Interruptor `vehiculos.captura_guiada` | **no existe la fila** (apagado) | `select key,value from system_settings where key ilike '%vehic%'` solo trae `vehiculos.estandar` |

Hallazgos de esas consultas:

- **a) La ficha de la camioneta se intentó una vez y no se guardó.** El 02-11 el usuario 1 leyó un manual (2 veces), buscó el rendimiento oficial de «Nissan Frontier» (5 veces) y guardó los valores estándar, pero `vehiculo_especificaciones` sigue en 0: nunca se confirmó la ficha. Del 21-11 al 28-11 además toda la IA estuvo caída (`puerta-ia-llave-revocada-2026-11-21.md`); hoy está arreglada pero la llave probablemente vence hacia el 28-12.
- **b) Los 2 «herramientas» no son de la empresa.** Cuando Adam dijo «2 herramientas» se refería a esas dos filas; son datos de demostración (empresa 2).
- **c) Liz e Iván sí usan la plataforma, pero no estos módulos.** Liz (id 68, `coord_admin`): 192 `gps POST_OK`, 26 evidencias, 15 asistencias; **0** escrituras de vehículos, herramientas o almacén. Iván (id 10, `ing_campo`): 3,026 escrituras entre el 28-09 y el 28-11 (gps 796, evidencias 250, asistencias 105...); **0** en vehículos, herramientas, almacén o producto (`... where "userId"=10 and "entityType" ilike any(array['%tool%','%stock%','%warehouse%','%product%','%vehic%','%almac%','%inventor%'])` da 0 filas).
- **d) El `lastLoginAt` engaña** (Iván figura con 23-10 y escribe hasta el 28-11, porque la app vive de la sesión): para medir uso usé `audit_logs`, no el login.
- **e) `audit_logs` empieza el 26-09.** Por eso reforcé con `pg_sequences`: `Product`, `VehicleControl`, `tool_requests`, `stock_movements`, `purchase_orders` jamás generaron un id. No fue borrado: nunca existieron.

---

## 3. Qué puede hacer cada perfil hoy y qué le falta

Fuente de permisos: `auth.service.ts` (`addV2RolePermissions`), `url-matrix.ts` (probé `checkUrlAccess` por rol con un spec desechable fuera del repo) y las pantallas. «403» = el servidor lo niega aunque la pantalla lo muestre.

### Christian y Getzemani (superadmin por correo)
- **Vehículos.** Web: flotilla con KPIs, ficha, historial y mapa GPS (solo ellos). **No pueden aprobar en la web** (no hay pantalla). Android e iOS: la vista de dirección (`FlotillaDireccion`) sí lista solicitudes por aprobar y deja aprobar o rechazar (`VehiculosScreen.kt:140-152`, `VehiculosView.swift:44-46`); solo les llega por aviso. Como la cadena es Liz y luego Christian (`approval-policy.ts:67-69`), si Liz no puede actuar, Christian tiene que dar los dos pasos desde el teléfono. Falta: ver daños e incidencias, una sola bandeja de «lo que espera mi sí» (el hub de Aprobaciones web no incluye vehículos).
- **Herramientas.** Christian tiene `tools.manage` por correo. Aprueba, entrega y da de alta. Dirección no pide herramientas (decisión).
- **Almacén.** Superadmin; ve todo, pero está vacío.

### Luis (`dir_operaciones`)
- **Vehículos.** Ve la flotilla y puede pedir y usar. No aprueba ni da de alta (la matriz se lo niega: `PATCH /vehicles/:id/approve` y `POST /vehicles/inventory` = NO). **Falta lo que él necesita para programar:** ningún bloque «Vehículo» en la actividad (`erp/actividades/[id]` no lo tiene; `por-actividad` no lo consume ninguna pantalla), ni «pedir actividad a Luis» cuando Liz asigna sin actividad.
- **Herramientas.** Ve el inventario (solo lectura) y puede pedir; no aprueba préstamos ni da de alta (solo los dos correos). El editor del checklist de herramientas por actividad existe (`OpsActivityForm`, `HerramientasChecklistEditor`) y tiene 0 uso.
- **Almacén.** **Botón visible con 403:** la web le da `canCreate`/`canEdit` por estar en `WAREHOUSE_ROLES` (`section-views.ts:52` y `:1858-1869`) y las apps le muestran el escáner y los movimientos por tener `stock.manage` (`PorRol.kt:36`, `AlmacenRules.kt:122-129`, iOS `CoreNavigation.swift:238`), pero la matriz le niega `POST /api/stock/movements`, `/movements/por-codigo`, `/catalog/products` y `/warehouse` (prueba: `dir_operaciones` = NO en las cuatro).

### Liz (`coord_admin`, gestora de vehículos y viáticos)
- **Vehículos.** Tiene `vehicles.review` y `vehicles.inventory` y la matriz le abre `/api/vehicles/**` (`url-matrix.ts:764-767`, arreglado el 21-11). Puede dar de alta una unidad y registrar servicio, documentos y gasolina en la web. **No tiene bandeja de solicitudes** (ni web ni apps), ni de daños, ni de incidencias, ni «Mesa de vehículos» (la que Adam pidió el 17-11). Su aviso «Solicitud de vehículo» abre `/erp/vehiculos?tab=requests&highlight=N`, que el `page.tsx` de la flotilla no lee. En Android/iOS no es «dirección», así que ve la pantalla de campo (mis solicitudes y disponibles) más «Dar de alta unidad» con solo nombre, placas y notas. No puede asignar a otra persona (`POST /vehicles` siempre pone `solicitanteId = user.id`, `vehicles.controller.ts:221`) ni pedir sin actividad (`:206-209`).
- **Herramientas.** Solo lectura del inventario (`tools.inventory`); `tools.manage` se le quita por correo (`auth.service.ts:475-485`). No puede aprobar, entregar ni dar de alta.
- **Almacén.** Opera completo (matriz y permisos le dan escritura). Nunca lo ha hecho.

### Tere (`rh`)
- **Vehículos.** Adam dijo el 18-11 que dirección «(Christian, Getzy, Tere) ve todo». **Hoy no ve nada:** `rh` solo trae `CORE_RECURSOS_URL_RULES`, que abre pedir, usar y `mis-vehiculos`, pero no `GET /api/vehicles/flotilla` ni `/flotilla/:id` (prueba: `rh` = NO). La página de «Mis vehículos» le ofrece la pestaña «Flotilla» (`mis-vehiculos/page.tsx:142-149`) y ahí cae en un error.
- **Herramientas y almacén.** Puede pedir herramienta; no ve almacén.

### Iván (`ing_campo` con almacén y herramientas por correo)
- **Almacén.** Tiene escritura por correo (`almacen-access.ts`, `auth.service.ts:126-143`, `user-access.ts:112-113`) y vehicles.inventory. En la web hay 10 pestañas y «Nuevo artículo» con tipo (equipo, consumible, por medida). **Le falta lo que hace posible arrancar:** plantilla de carga masiva, ligar el catálogo CT, ubicaciones, y que alguien le asigne la tarea. Como persona de campo, además hace su trabajo diario (actividades, asistencia): el almacén compite con eso sin un tablero propio ni suplente.
- **Herramientas.** Alta con 2 fotos y serie por pieza, aprobar y entregar con código de recogida, etiquetas (ZPL sí lleva código de barras; el PDF no). Sin carga masiva.
- **Vehículos.** Da de alta unidades (matriz `ALMACEN_POR_CORREO_URL_RULES`, `url-matrix.ts:1560-1572`); en las apps el alta es mínima.

### Personal de campo (`ing_campo`, `ing_soporte`, coordinadores)
- **Vehículos.** Pedir exige una actividad (`vehicles.controller.ts:206-209`); el selector de la web trae las 200 actividades más recientes del equipo con todo y evidencias, sin filtrar a abiertas (`mis-vehiculos/page.tsx:375`, `activities.service.ts:76,591`). «Tomar» un vehículo libre sale sin actividad mientras el interruptor esté apagado. No hay campo de «encargado» en ninguna pantalla aunque la API lo acepta (`vehicles.controller.ts:230`); y si alguien fuera el encargado, `misVehiculos` solo busca por solicitante, así que no vería la unidad (`vehicles.service.ts:1395-1397`). Salida y regreso con 7 fotos y cámara en vivo: bien. Sin señal: Android encola; iOS no.
- **Herramientas.** «Pedir prestado», «Mi kit», «Mis préstamos» existen en web y apps; hoy no hay nada que pedir. El checklist por actividad existe y nadie lo llena.
- **Almacén.** Sin acceso (a propósito) y sin forma de pedir material desde el teléfono: la requisición de compras es solo de roles administrativos (`auth.service.ts:594-606`).

---

## 4. Paridad web / Android / iOS

| Función | Web | Android | iOS |
|---|---|---|---|
| Flotilla y KPIs | sí (`vehiculos/page.tsx`) | solo dirección (`FlotillaDireccion`); campo ve «Disponibles» | igual |
| Ficha, costo por km, servicios, documentos | sí (`vehiculos/[id]`) | dirección: lectura; no registra servicio ni documentos | igual |
| Alta de unidad con manual leído por IA | sí (`vehiculos/nuevo`) | alta mínima (nombre, placas, notas) | mínima |
| Solicitar un vehículo | sí, sin encargado | sí (`SolicitarDialog`) | sí |
| **Aprobar o rechazar** | **no existe** | solo dirección | solo dirección |
| Salida y regreso (7 fotos) | sí | sí, con cola sin señal | sí, **sin cola** |
| **Captura guiada de 5 pasos** | no | no (solo `CapturaGuiadaRules` y repositorio) | no (solo reglas y repositorio) |
| **Firmas, daños IA, incidencias, bloque en actividad** | no | no | no |
| Gasolina con foto de ticket y tablero | sí (si carga la ficha) | sí (`CargarGasolinaFlow`) | sí |
| Mapa GPS | solo dirección general | no vi | no vi |
| Herramientas: pedir, kit, préstamos, evidencia, escaneo | sí, completo | sí (3,573 líneas) | sí |
| Herramientas: alta y aprobación | sí | sí (`HerramientasAdmin`) | sí |
| Almacén: existencias, bajo mínimo, movimientos, escáner | sí | sí (perfil «opera») | sí |
| Almacén: lotes, valuación, conteos cíclicos, reabastecimiento | sí | **no** (solo 3 vistas) | **no** |

Estado de las tiendas: el RELEVO dice que 1.5.0 (Android 25, iOS 18) se mandó a revisión el 27-11 (`.ai/RELEVO.md:300-302`). No pude comprobar si ya salió ni si trae las pantallas de evidencia de herramientas y almacén del 21-11.

---

## 5. Qué haría un producto líder (y qué microfunciones faltan)

**Flotilla** (Fleetio, Samsara, Geotab, Verizon Connect; en México Mastrack, Cartrack):
- Alta masiva por CSV y decodificación de VIN; documentos con aviso a 60/30/15/7 días (push al encargado), no una tarjeta en una pantalla. Hoy: la tarjeta «Requiere atención» solo existe en la flotilla web (`costos-vehiculos.service.ts:640-707`, umbral 30 días en `:102`) y no hay cron.
- Inspección de salida y regreso por checklist con defectos que abren una orden de trabajo (aquí: hallazgos de IA que abren incidencia, pero sin pantalla).
- Calendario de reservas con choque de horarios; aprobar reserva la bloquea. Hoy: aprobar no reserva (`vehicles.service.ts:416-497`) y «Tomar» no mira solicitudes.
- Tarjeta de combustible o ticket conciliado con el gasto. Hoy: el mismo tanque se captura dos veces, como viático (`categoria=COMBUSTIBLE`, `vehicleId`) y como carga (`VehiculoCarga`), sin ligar (`schema.prisma:2028-2030` y `:9241-9256`).
- Multas con responsable y descuento; siniestros con seguro. Hoy `penalizacionMonto` lo lee Contabilidad (`contabilidad-api.ts:16-26,236`) pero ninguna pantalla lo captura.
- Telemetría y recorridos: la integración existe (`vehicle-gps/`), la unidad no tiene rastreador (`gpsProveedor` nulo, 0 posiciones).
- Para una sola camioneta, lo que valdría es una **bitácora de un toque**: salida con foto del tablero, regreso, gasolina y quién la trae, sin actividad obligatoria el primer mes.

**Herramientas** (Hilti ON!Track, Milwaukee ONE-KEY, EZOfficeInventory, Asset Panda, Sortly):
- Carga masiva con plantilla y etiquetas QR en lote; alta en ráfaga con la cámara (una foto, el resto se completa solo).
- Categoría, ubicación, costo, fecha de compra, garantía, calibración y mantenimiento por pieza. Hoy `ToolInventoryItem` solo guarda nombre, modelo, serie, 2 fotos y estado (`schema.prisma:3928-3967`).
- Pase de mano entre personas y a vehículo («esta caja va en la camioneta»), conteo físico con diferencias, cargo por pérdida con política (aquí existe `CargoPorPerdida`, pero el descuento a nómina tiene tope legal y lo decide RH).
- Kit con contenido por pieza y devolución con faltantes (pendiente en el plan del 21-11).

**Inventario y almacén** (Odoo, Zoho Inventory, inFlow, CONTPAQi Comercial, Aspel SAE):
- Carga inicial por plantilla o por foto del Excel que ya existe, con prevalidación; «crear artículo desde el catálogo del mayorista» con un toque (aquí CT está en `smart-quote/` y no toca `Product`).
- Mínimos y máximos con aviso de verdad (existe el cron de reabastecimiento; sin datos no hace nada).
- Lista de surtido (picking) a partir de la actividad o la cotización ganada; devolución de material sobrante de obra; conteo cíclico en el teléfono (hoy solo web).
- Requisición desde el teléfono para quien está en sitio.
- Recepción de compras ligada a la OC (hoy 0 OC, entonces todo entrada es manual).

---

## 6. Tabla de brechas (ordenada por impacto y luego esfuerzo)

Impacto: 1 crítico, 2 bloqueante, 3 silencioso, 4 fricción, 5 pulido. No hay impacto 1: nada de esto pierde dinero ni expone datos graves; el daño es de adopción.
Esfuerzo: S < 2 h, M medio día, L 1–2 días, XL más.
Decide: «agente» = técnica; «Adam» = regla de negocio, permiso o visual.

| # | Módulo | Perfil | Plataforma | Brecha | Evidencia | Imp | Esf | Decide | ¿Cambia lo visual? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Todos | Iván, Liz, Luis | proceso | Nadie tiene la tarea ni fecha de cargar inventario, herramientas y la ficha de la camioneta | Junta 13-11: `operational_meetings` id 13, «sin responsable ni fecha»; 0 escrituras de Iván y Liz en estos módulos (consulta 3.c) | 2 | S | Adam | no |
| 2 | Vehículos | Tere | web, API | Adam dijo que Tere ve vehículos como dirección; el servidor le da 403 en flotilla y ficha, y «Mis vehículos» le ofrece la pestaña «Flotilla» | `url-matrix.ts:1321-1340` (rh solo `CORE_RECURSOS_URL_RULES`, `:255-290`); `mis-vehiculos/page.tsx:142-149`; prueba `checkUrlAccess`: rh=NO en `GET /api/vehicles/flotilla` | 2 | S | Adam | no |
| 3 | Vehículos | Todos | API, web, apps | Prender `vehiculos.captura_guiada` hoy bloquea toda salida (devuelve «Actualiza la app»), porque ningún cliente sabe mandar la captura de 5 pasos | `vehicles.service.ts:514-516` y `:849-851`; `interruptor-vehiculos.ts:1-41`; web/Android/iOS sin pantalla (sección 4) | 2 | S | agente | no |
| 4 | Herramientas | Iván | API, web | Alta de pieza exige 2 fotos y serie; sin ellas el servidor responde «403 Forbidden» (es una validación, no un permiso). Sin carga masiva | `tool-requests.controller.ts:95-131` (:116-118); `audit_logs` id 1684669 (POST_FAIL 08-10); `schema.prisma:3928-3967` | 2 | M | Adam (qué es obligatorio) | sí (alta rápida) |
| 5 | Herramientas | Iván, Liz, Luis | API, web, apps | Solo dos correos pueden aprobar, entregar y dar de alta; sin suplente. Luis y Liz no pueden aunque coordinan el trabajo | `tools-access.ts:10-15`; `auth.service.ts:475-485`; ausencia de suplente anotada en `evidencia-herramientas-almacen.md` | 2 | M | Adam | poco (tablero) |
| 6 | Almacén | Iván | API, web, apps | Sin carga inicial: no hay importar Excel ni plantilla; el catálogo CT (15,233) no se puede volver artículo; el UPC es el plan gratis de un tercero (~100 consultas al día) | `grep` de importar/excel en `warehouse/` y `catalog/`: nada; `ProductCT` solo en `smart-quote/`; `upc-lookup.ts:11-13`; `Product` = 0 | 2 | L | Adam (qué cargar primero) | sí (asistente de carga) |
| 7 | Vehículos | Liz | web | Sin bandeja para aprobar, ni pestaña de solicitudes pendientes; el aviso a Liz abre una ruta que la página ignora | `notification-hierarchy.service.ts:2287-2314` (línea 2307 `erpVehiculos(id,'requests')`); `app-urls.ts:83-89`; `vehiculos/page.tsx` entera (sin `tab`/`highlight`, tabs solo Flotilla, Mis vehículos y Mapa `:338-350`); `grep` en `apps/web` de `approve`/`delivery-review`/`renewal`: ningún cliente | 2 | M | Adam | sí (Mesa de vehículos) |
| 8 | Vehículos | Liz | Android, iOS | Aprobar y rechazar vive solo en la vista de dirección; Liz (paso 0 de la cadena) ve la pantalla de campo | `VehiculosScreen.kt:77-81,140-152`; `FlotillaRules.kt:19-28`; `VehiculosView.swift:35-46`; `approval-policy.ts:67-69`; `vehicles.service.ts:428-431` | 2 | M | Adam | sí |
| 9 | Vehículos | Liz, campo | API, web, apps | Pedir exige actividad; el selector trae 200 actividades de todos los estados con evidencias; Liz no puede pedir por otra persona ni «pedir actividad a Luis» (decisión 17-11 sin código; el RELEVO declara `vehiculo_actividad_opcional` como no traído) | `vehicles.controller.ts:206-209,221`; `mis-vehiculos/page.tsx:370-386`; `activities.service.ts:76,591`; `.ai/RELEVO.md:364`; memoria `vehiculos-gestora.md` | 2 | M | Adam | poco |
| 10 | Vehículos | Todos | web, Android, iOS | La captura guiada, firmas, daños con IA, incidencias, bloque «Vehículo» en la actividad y recordatorios están en API y sin pantalla; la muestra del 21-11 sigue sin visto bueno | `grep` de `capturaGuiada`, `/vehicles/danos`, `incidencias`, `firmas`, `por-actividad` en web: solo `lib/vehiculos-captura.ts`; Android/iOS: solo repositorios y reglas; `vehiculos-captura-guiada.md` | 2 | XL | Adam | sí |
| 11 | Vehículos | Liz, coord. de operaciones | API | `PATCH /vehicles/:id` puede poner `Aprobado` sin pasar por la cadena Liz → Christian | `vehicles.controller.ts:434-459`; `vehicles.service.ts:386-414`; `url-matrix.ts:764-767` y `:975` (coord_admin y coord_operaciones); prueba: `PATCH /api/vehicles/5` = sí para ambos | 3 | S | agente | no |
| 12 | Vehículos | Todos | API | Dos personas pueden sacar a la vez la misma unidad: se revisa «Asignado» y luego se actualiza sin condición | `vehicles.service.ts:842-869` | 3 | S | agente | no |
| 13 | Vehículos | Liz | web | Si falla la consulta del mes se traga el error: desaparecen costo, km y la tarjeta «Requiere atención» sin avisar | `vehiculos/page.tsx:117-126` (`.catch(() => … setDatosMes(null))`) | 3 | S | agente | no |
| 14 | Vehículos | Encargado | API, web, apps | `encargadoId` se acepta pero ninguna pantalla lo pide; `misVehiculos` busca solo por solicitante, así que el encargado no ve la unidad | `vehicles.controller.ts:230`; `vehicles.service.ts:1395-1397`; `mis-vehiculos/page.tsx:406-412` | 3 | S | agente | poco |
| 15 | Vehículos | Liz, dirección | API | Vencimientos de documentos y servicios solo aparecen en la tarjeta de la flotilla web; no hay cron ni push (solo hay avisos de asignación por vencer y de retraso, este último apagado con el interruptor) | `costos-vehiculos.service.ts:640-707`; crons: `cron.service.ts:196-205`, `avisos-retraso.service.ts:34-36` | 3 | M | agente (días: Adam) | no |
| 16 | Vehículos | Liz | API, web, apps | La misma carga de gasolina se captura dos veces (viático y carga) sin ligarse | `schema.prisma:2028-2030` y `:9241-9256`; `gestion-viaticos.helpers.ts:7,71` | 3 | M | Adam | poco |
| 17 | Vehículos | Liz, campo | API | Aprobar no reserva la unidad; no hay choque de horarios ni calendario; «Tomar» ignora las solicitudes aprobadas | `vehicles.service.ts:194-244,416-497,1471` (`disponibles = flotilla.filter(disponible)`) | 3 | M | Adam | sí (calendario) |
| 18 | Vehículos | Todo el personal | API, web | Cualquier empleado ve el historial completo de cada unidad (quién la manejó, actividad, km, fotos); Adam pidió «usuario normal solo lo propio» | `vehicles.controller.ts:293-298`; `auth.service.ts:805-818`; `vehicles.service.ts:1335-1389` | 3 | S | Adam | no |
| 19 | Vehículos | Liz | web | Multas y penalizaciones: Contabilidad las lee pero ninguna pantalla las captura (solo un PATCH a mano) | `contabilidad-api.ts:16-26,236`; `vehicles.controller.ts:443-451`; `grep penalizacionMonto` en web: solo la lectura | 3 | M | Adam | sí |
| 20 | Vehículos | Liz | web | La ficha con IA se intentó el 02-11 y nunca se guardó; no sé por qué (puede ser de uso, de validación o de IA) | `audit_logs` ids 5735626–5756126; `vehiculo_especificaciones` = 0; `costos-vehiculos.controller.ts:222-245,278` | 3 | S | agente | no |
| 21 | Vehículos | Liz | API | Historial de la ficha cortado en 25 viajes y «mis solicitudes» en 30, sin avisar | `vehicles.service.ts:1315` (`take: 25`), `:1398` (`take: 30`) | 3 | S | agente | no |
| 22 | Herramientas | Iván | API | El alta no valida en el servidor: `String(data.toolName \|\| '')`; una pieza sin serie choca con `@@unique([companyId, serialNumber])` | `tool-requests.controller.ts:103-124` (el cuerpo se tipa `Partial<CreateInventoryItemDto>`, que en ejecución no valida); `schema.prisma:3959`. Hipótesis firme, confirmar con una prueba | 3 | S | agente | no |
| 23 | Herramientas | Luis | web, apps | Checklist de herramientas por actividad: existe el editor y nadie lo usa (0 filas); no hay regla ni recordatorio para pedirlo al programar | `activity_tool_requirements` = 0; `OpsActivityForm.tsx`, `HerramientasChecklistEditor.tsx` | 3 | M | Adam | poco |
| 24 | Almacén | Luis | web, Android, iOS | Botón visible con 403: web, Android e iOS le ofrecen alta de artículo, entradas y escáner; el servidor se los niega | `section-views.ts:52,1858-1869`; `PorRol.kt:36`; `AlmacenRules.kt:122-129`; `CoreNavigation.swift:238`; prueba: `dir_operaciones` = NO en `stock/movements`, `por-codigo`, `catalog/products`, `warehouse` | 3 | S | Adam (¿opera o consulta?) | no |
| 25 | Almacén | Iván, dirección | API, web | Movimientos se cortan en 500 sin aviso; el «Valor total» se suma en el navegador sobre la lista recibida | `warehouse.service.ts:850-865`; `VistaAlmacen.tsx:1442,2363` | 3 | S | agente | no |
| 26 | Vehículos | Liz | Android, iOS | Alta de unidad mínima (nombre, placas, notas): sin ficha, documentos ni servicios en el teléfono | `VehiculosScreen.kt:264-300`; `VehiclesApi.kt` (sin servicios ni documentos) | 4 | L | Adam | sí |
| 27 | Vehículos | Campo | iOS | La captura de vehículo no se encola sin señal (Android sí) | `vehiculos-captura-guiada.md` (iOS «no queue, like v1»); `CapturaGuiadaRepository.swift` | 4 | L | agente | no |
| 28 | Herramientas | Iván | API | La etiqueta PDF imprime el código como texto, sin código de barras ni QR; la ZPL sí | `tool-label.ts:13,24,49`; `.ai/RELEVO.md:463` | 4 | S | agente | poco |
| 29 | Herramientas | Iván | API, web | La pieza no guarda categoría, ubicación, costo, fecha de compra, garantía ni calibración | `schema.prisma:3928-3967` | 4 | M | Adam | poco |
| 30 | Almacén | Campo | apps | Conteos cíclicos, lotes, valuación y reabastecimiento solo existen en web; el conteo físico se hace en el almacén con el teléfono | `AlmacenRules.kt:131-134` (3 vistas); web `almacen/page.tsx:36-47` | 4 | L | Adam | sí |
| 31 | Almacén | Campo | web, apps | No hay forma de pedir material desde el teléfono; la requisición es de roles administrativos | `auth.service.ts:594-606`; `purchase_requisitions` = 0 | 4 | L | Adam | sí |

---

## 7. Qué necesita una muestra visual para Adam y qué es arreglo puro

**Necesita muestra (cambia lo visual, antes de construir):**
1. **Mesa de vehículos de Liz** (web y app): solicitudes por aprobar con una nota, en uso y devoluciones tardías, daños e incidencias, vencimientos de documentos y servicio. Ya hay muestras del 17-11 y 21-11 (`RevisionLiz`, `Resumen`, `Actividad`, mockup `7qbmJfGA3WopSJPr86bAjS`); falta el visto bueno. Cubre las brechas 7, 8, 10, 15, 19.
2. **Captura guiada de 5 pasos** (web, Android, iOS) y bloque «Vehículo» en la actividad (brecha 10). Muestra ya hecha el 21-11.
3. **Pedir un vehículo «para otra persona» y «pedir actividad a Luis»**, con encargado visible (brechas 9 y 14).
4. **Carga inicial de almacén y herramientas** (nueva): asistente con plantilla Excel, «crear desde el catálogo CT», alta en ráfaga con la cámara y progreso («llevas 40 de ~200») (brechas 4, 6, 29).
5. **Tablero de Iván y suplente** (nueva): préstamos por aprobar, vencidos, kits por revisar, reabastecimiento (brecha 5).
6. **Calendario de reservas de vehículo** (nueva), si Adam decide que hay más de una unidad (brecha 17).
7. **Conteo y requisición en el teléfono** (nueva), después de que haya inventario (brechas 30 y 31).

**Arreglo puro, sin cambio visible** (se puede construir sin muestra): 2 (el 403 de Tere, una vez que Adam diga lo que quiere), 3, 11, 12, 13, 14 (la parte de `misVehiculos`), 15 (el cron y la notificación), 18, 20, 21, 22, 24 (alinear permisos con lo que Adam decida), 25, 27 y 28.

**Decisiones que pido a Adam** (una línea cada una, con mi recomendación):
- ¿Cuántas unidades reales tiene NEXARA hoy? Recomiendo arrancar con la bitácora simple de la camioneta (Liz la carga con 10 minutos de acompañamiento) antes de reservas y telemetría.
- ¿Quién carga el almacén y herramientas y para cuándo? Recomiendo Iván con una fecha (una semana), y suplente de Liz o Luis para aprobar préstamos.
- ¿Tere ve flotilla en solo lectura? Recomiendo sí; es de una línea en la matriz.
- ¿Luis opera el almacén o solo lo consulta? Recomiendo consulta y quitarle los botones.
- ¿Se prende la captura guiada? Recomiendo no hasta tener las pantallas y confirmar el límite de subida del proxy.
- ¿Qué es obligatorio en el alta de una herramienta? Recomiendo foto de la pieza y serie opcionales con aviso, y carga masiva por Excel.
- ¿El historial completo de cada unidad es visible a todo el personal? Recomiendo solo conductor actual y fecha de regreso para campo; el detalle para quien revisa.

---

## 8. Riesgos y no comprobado

**Riesgos:**
- **Prender el interruptor sin pantallas** (brecha 3) detiene a todo el que saque la camioneta. No lo prendas desde el panel de ajustes: hoy es una fila en `system_settings`.
- **Llave de IA:** la lectura de tablero, de manual y la comparación de daños dependen de la puerta de IA; la llave arreglada el 28-11 probablemente vence el 28-12 (`puerta-ia-llave-revocada-2026-11-21.md`).
- **Cobro por daño a una persona** (flujo ya construido en API): la ley laboral limita descuentos; el cobro lo aprueba dirección en el servicio, pero no hay pantalla ni política escrita. Con la contadora y RH antes de encender.
- **Carrera en salida de vehículo** (brecha 12) es poco probable con 1 unidad, pero se vuelve real con más gente.

**No comprobado (y por qué):**
- No recorrí pantallas en navegador ni emulador, ni llené formularios por rol (paso 5 del método): fue lectura de código y consultas. Todo lo de «botón visible con 403» sale de leer la regla de pantalla y de `checkUrlAccess` (capa de URL); no probé la capa `RbacGuard` con una cuenta real.
- El 403 de Tere (brecha 2) viene de `checkUrlAccess(rh, GET /api/vehicles/flotilla)`; confirmaría con la guarda real y una sesión de prueba.
- Si 1.5.0 ya está publicada en tiendas y si incluye las pantallas de evidencia de herramientas y almacén del 21-11.
- Los latidos de las tareas programadas en producción (`vehicle-usage-expiring`, `herramientas-por-vencer`, `herramientas-vencidas`, `reabastecimiento-diario`): están catalogadas en `tareas-catalogo.ts`, pero no encontré la tabla de latidos en la base; no sé si corrieron.
- El límite de tamaño y tiempo de subida del proxy para el video de 20 s (memoria del 22-11): no se ha revisado en el servidor.
- Por qué la ficha del 02-11 no se guardó (brecha 20) y si el botón «Cargar gasolina» se esconde en una unidad sin ficha: depende de si `getFicha` trae `rendimiento` vacío (`vehiculos/[id]/page.tsx:162`).
- Cómo operan hoy (hojas de Excel, WhatsApp, memoria): no hay evidencia en el repo ni en la base; la propia junta del 13-11 menciona un «inventario ya cargado» que no encontré. Preguntar a Iván y Luis qué usan hoy antes de diseñar la carga.
- Rol `administrativo` (4 personas) en almacén: la matriz de URL les deja escribir y los permisos solo ven (`V2_WAREHOUSE_READ_ROLES`); no verifiqué qué botones les muestra la web.
- Mapa GPS en apps: no lo vi; no hay rastreador instalado en la camioneta.

---

## 9. Lo que sí está bien (para no rehacerlo)

- **Web de flotilla** con búsqueda, filtros con contador, tarjetas en pantalla chica, estados de carga, vacío y error con reintento, y exportar Excel (`vehiculos/page.tsx`). Ficha con pestañas e historial de cambios.
- **Cálculo y ficha de vehículo:** costo por km, rendimiento real contra el oficial, plan de servicio por manual, estándar editable, edición simultánea con versión (`costos-vehiculos.*`, 4,264 líneas con pruebas).
- **Evidencia de salida y regreso** con cámara en vivo, foto del tablero, lectura de km y combustible por IA y chequeo contra el último km (`VehicleCheckoutForm.tsx`, `kilometraje.ts`).
- **API de la captura guiada** con 156 pruebas de vehículos, interruptor que deja todo como estaba y datos por empresa (`vehicles/*.spec.ts`).
- **Herramientas:** código de recogida, plazos, renovaciones, kits con inspección programada y cron, evidencia de antes y después, escaneo, avisos de por vencer y vencidas (`tool-requests/`), con deep links que sí respetan `?tab=` y `?highlight=`.
- **Almacén:** tipos de artículo (equipo, consumible, por medida), empaques, series que no se repiten, lector USB y cámara, evidencia en salidas, kárdex y PDF, reabastecimiento diario (`warehouse/`, 10 pestañas).
- **Crons registrados** en el catálogo con latido (`runScheduledJob`); tenant (`companyId`) en todos los modelos; deshacer y expediente montados en la ficha de vehículo.

---

## 10. Orden sugerido (no se construye hasta que Adam decida)

1. **Esta semana, sin código:** Adam asigna dueño y fecha para la carga (brecha 1), contesta cuántas unidades hay y qué ve Tere y Luis.
2. **Arreglos puros (un día, un commit por rebanada):** 3, 11, 12, 13, 14, 20, 21, 22, 25, 28, y los permisos de 2 y 24 según la decisión.
3. **Muestra visual (una sola página):** Mesa de vehículos de Liz + carga inicial de almacén y herramientas + tablero de Iván. Con el visto bueno, construir web, Android e iOS por rebanada (primero 7 y 8, luego 6 y 4).
4. **Después:** captura guiada con pantallas (10) y encender el interruptor con el límite de subida comprobado; vencimientos con aviso (15); gasolina ligada al viático (16); conteo y requisición en el teléfono (30, 31).
5. **En paralelo (archivos distintos):** API de alertas y permisos (`vehicles/`, `url-matrix.ts`) no choca con la carga masiva de almacén (`warehouse/`, `tool-requests/`).

Paridad al cerrar cada cambio: una línea por plataforma (Web, API, Android, iOS) como pide `PARIDAD-MOVIL.md`.
