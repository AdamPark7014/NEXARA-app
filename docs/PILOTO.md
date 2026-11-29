# Nexara Piloto: guía de operación

- **Fecha:** 29-11-2026, 15:27 (hora de México); corregida la misma tarde tras la revisión de un verificador independiente (sección 13).
- **Commit de referencia:** `01cee9ea5` (`git log -1 --format=%h`; es solo una anotación del cuaderno de relevo encima de `c5e4f0062`). **Producción corre `c5e4f0062`**, comprobado con `curl -s https://api.nexara.com.mx/api/health/live`: versión `c5e4f006`, construida el 29-11 a las 19:19 UTC (13:19 hora de México). Todo lo que está en `c5e4f0062` ya está en producción; lo que hoy vive solo en el árbol de trabajo va marcado «(sin desplegar)».
- **Cómo mantener esta guía:** quien agregue un interruptor, una regla, una ruta o un cron de Piloto agrega su renglón aquí en el mismo commit.
- **Índice:** 0 marcas · 1 qué es Piloto · 2 interruptores · 3 reglas en aprendizaje · 4 cómo se prende o se apaga · 5 rutas · 6 tareas programadas · 7 cada pieza · 8 tablas propias de Piloto · 9 lista roja · 10 decisiones de Adam y deudas · 11 trampas · 12 despliegue · 13 verificación.

Para dos lectores: **Adam** (qué hace cada cosa, si está prendida, cómo se prende o se apaga) y **el siguiente agente o programador** (rutas, archivos, trampas). Todo lo de abajo salió del código leído el 29-11 (lo que ya está en producción, de `c5e4f0062`; lo sin desplegar, del árbol de las 15:00), no del relevo. Lo que no se pudo confirmar dice «sin confirmar».

## 0. Cómo leer las marcas

| Marca | Significa |
|---|---|
| (sin desplegar) | Está en el árbol de trabajo (los archivos tal como están hoy en el disco) y producción todavía no lo tiene. Hoy es exactamente esto, según `git status --short` y `git diff c5e4f0062 --stat`: (1) el Historial en su tabla propia (`piloto.historial_tabla`), (2) los hallazgos del vigilante (`piloto.vigilante_hallazgos`, con sus dos rutas) y (3) los conteos persistentes de las reglas (`piloto.reglas_conteos`). Los tres están **sin commit** y nacen **apagados**: aunque se desplieguen, no hacen nada hasta que Adam los prenda. Puede haber cambiado cuando leas esto: corre `git status --short`. |
| Sin marca | Ya está en producción (`c5e4f0062`). |

Los cambios de Piloto en las apps de Android y iOS (Historial, «Deshacer», cola con clave de envío) no se han publicado en las tiendas: están en el repo como código, no en manos de la gente. El CI de GitHub compiló y probó `c5e4f0062` en verde (incluida la compilación de iOS).

### Palabras que se repiten en esta guía

| Palabra | Qué quiere decir aquí |
|---|---|
| Interruptor | Una fila de la tabla de ajustes (`system_settings`) que prende, apaga o pone en observar una función. |
| Cron / tarea programada | Un trabajo del servidor que corre solo a una hora fija (por ejemplo «cada día a las 08:15»). |
| Contenedor | Cada copia de la API que corre en el servidor. Cada una guarda lo que lee de los ajustes unos 30 segundos. |
| Compuerta de IA | El «cortacorriente» de la IA: si la IA falla varias veces seguidas, deja de llamarla un rato en vez de insistir. |
| Caída (de la IA) | La IA dejó de responder (llave, token, proyecto o presupuesto rechazados). |
| Sonda | Una llamada mínima de prueba (de 16 «tokens», o sea unas pocas palabras) que pregunta si la IA ya volvió. |
| 401, 403, 404, 409, 425, 429, 503 | Códigos de respuesta de la API. 401: falta sesión. 403: la sesión no tiene permiso. 404: la ruta no existe o está escondida. 409: choque (alguien más cambió lo mismo). 425: «espera un momento, tu primera petición sigue en curso». 429: demasiadas peticiones. 503: el servicio no puede atender ahora. |
| Matriz de URL | La lista, por rol, de qué rutas de la API puede llamar cada rol (`common/rbac/url-matrix.ts`). Una ruta sin renglón ahí se le niega al rol, salvo que sea de lectura (GET) y el rol tenga el renglón general de lectura, o que quien llama sea super administrador (se salta la matriz). |
| Terminus, go2rtc, Redis, BullMQ, Traefik, Gatus | Terminus: el revisor de salud que usa la API. go2rtc: el servidor de video de las cámaras. Redis: la memoria rápida del servidor. BullMQ: la cola de trabajos pesados, que vive en Redis. Traefik: la puerta de entrada que reparte el tráfico a cada contenedor. Gatus: el monitor que avisa si algo se cae. |
| DLQ | La lista de trabajos que fallaron y se quedaron esperando a que alguien los vea. |
| Índice único | Un candado de la base de datos: no deja guardar dos filas con el mismo valor en ese campo. |
| Huella (SHA-256) | Un resumen corto e irrepetible de un archivo o texto; sirve para saber si dos envíos son idénticos sin guardar el contenido. |
| Candado de la base (`pg_advisory_xact_lock`) | Hace que dos peticiones simultáneas sobre lo mismo se turnen en vez de pisarse. |
| Bypass de empresa | Pedirle a la base «todas las empresas»: se usa a propósito en tareas del servidor, nunca en una pantalla. |
| Relevo | El contenedor extra que atiende mientras se reinicia el principal, para que el despliegue no corte el servicio. También es el archivo `.ai/RELEVO.md`, el cuaderno donde cada programador deja lo que hizo. |
| Árbol de trabajo | Los archivos tal como están hoy en el disco, incluso los que todavía no tienen commit. |

---

## 1. Qué es Piloto

1. **Nexara Piloto** es el programa para que el ERP se vigile, se corrija y se mejore solo, sin subir el costo de la IA: lo nuevo se estimó en 0.15 a 1.5 USD al mes y las cuatro primeras olas de trabajo no usan IA (PROPUESTA.md, «Costo»).
2. Tiene un **núcleo**: un expediente de cada registro (el Historial), un interruptor único por función, un botón rojo y la regla de que lo nuevo nace apagado, en observar o en aprendizaje.
3. Y **cuatro ciclos**: *detecta* (caja negra, salud, vigilante de reglas, pulso de las tareas), *corrige* (reglas en aprendizaje, edición simultánea, idempotencia), *opera* (escalación de aprobaciones, avisos, «Deshacer») y *se mejora* (reporte de uso de IA, relleno de complejidad).
4. Se construyó entre el 27 y el 29 de noviembre de 2026. El diseño de fondo está en `C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/PROPUESTA.md`.
5. Todo se cambia **sin desplegar**: una fila en la tabla `system_settings` y, en unos 30 segundos, el cambio llega a cada contenedor (las reglas, la salud y los interruptores guardan lo leído 30 s). Dos excepciones más lentas: `audit.retencion_dias` (5 min) y el resumen de `GET /api/escalacion/resumen` (se renueva cada 5 min).
6. Solo un **super administrador** de la plataforma puede cambiar esas filas (ver sección 4). El administrador de una empresa recibe 403.
7. Nada de Piloto aprueba, rechaza, paga, timbra, da de baja ni le escribe a un cliente. Eso es la lista roja (sección 9).
8. Hoy **ninguna fila de interruptores existe en producción** (consulta de solo lectura del 29-11 a las 15:00, ya con `c5e4f0062` corriendo: la tabla tiene 7 filas y ninguna es `piloto.*`, `ia.*`, `salud.*`, `pulso.*` ni `reglas.*`). Todo corre en su posición de fábrica: por ejemplo `piloto.idempotencia` y `piloto.escalacion` están en observar desde el despliegue de las 13:19, y los tres interruptores de las tablas propias (sección 8) ni siquiera existen todavía en producción.
9. **No hay pantalla propia de Piloto** para los interruptores: el «Centro de control» (ola 2) no está construido. Hay una **muestra para que Adam la vea y diga si va** (`C:/dev/datos/proyectos-claude/nexara/ola2-historial/centro-de-control/centro-de-control-muestra.html`); sin su visto bueno no se programa. Mientras tanto, se cambian con una petición (sección 4). Existe la pantalla genérica de parámetros del ERP (`apps/web/app/(panels)/erp/settings/page.tsx`) y un super administrador puede crear o editar ahí filas con claves `piloto.*`, `ia.*` o `reglas.*`, porque es el servidor quien decide por la clave. **Trampa:** esa pantalla pone la categoría `general` por omisión; una fila guardada así **no** sale en `GET /api/settings/piloto` (la comprobación de la sección 4). Si se usa la pantalla, escribir la categoría `piloto` (o `reglas`).
10. Cada vez que algo nuevo actúa sobre la gente pasa primero por observar o aprendizaje, con cifras, y solo Adam lo sube a activo.

### Las tres posiciones de un interruptor (`piloto.*`, `ia.*`, `pulso.*`)

| Posición | Qué hace |
|---|---|
| `apagado` | No hace nada. Es la posición de fábrica de `ia.aviso_direccion.modo`, `pulso.vigilante`, `piloto.expediente.acceso_dinero` y de los tres interruptores de las tablas propias (`piloto.historial_tabla`, `piloto.vigilante_hallazgos` y `piloto.reglas_conteos`, sin desplegar); lo demás nace en observar o activo (columna «Sin fila» de la sección 2.1). |
| `observar` | Calcula lo que haría y lo deja en el log o en un resumen. No avisa ni escribe a nadie. |
| `activo` | Hace su trabajo. |

Valores aceptados al escribir la fila (sin importar mayúsculas, espacios ni acentos): activo = `activo`, `on`, `true`, `1`, `si`, `encendido`, `prendido`; observar = `observar`, `observa`, `observacion`; apagado = `apagado`, `off`, `false`, `0`, `no`, `desactivado`, `inactivo`. **Sin fila** rige la posición de fábrica de cada función (la tabla de la sección 2). **Una fila mal escrita siempre vale `apagado`**, aunque la función nazca en otra posición (`common/piloto/interruptor-piloto.ts`).

### Las tres posiciones de una regla en aprendizaje (`reglas.<clave>.modo`)

| Posición | Qué hace |
|---|---|
| `apagada` | No hace nada y no cuenta. |
| `aprendizaje` | Cuenta cuántas veces habría actuado y se porta como siempre. **Así nacen todas.** |
| `activa` | Actúa y también cuenta. |

Valores: `activa`/`activo`, `aprendizaje`/`observar`, `apagada`/`apagado`/`off`. **Un valor ilegible deja la posición de fábrica (aprendizaje), nunca `activa`.** Esto es al revés que en los interruptores (ahí lo ilegible apaga).

### El botón rojo: `reglas.todas.apagadas`

Una fila `reglas.todas.apagadas` con valor `true` apaga **todas** las reglas en aprendizaje de un golpe. Cualquier texto no vacío que no sea claramente falso (`false`, `0`, `no`, `n`, `off`, `falso`, `desactivado`, `inactivo`) también la oprime: un error de dedo apaga en vez de dejar todo encendido. Para soltarlo: valor `false` o borrar la fila. Solo gobierna las reglas de `common/reglas-nuevas`; **no** apaga los interruptores `piloto.*` ni `ia.*` (esos se apagan uno por uno).

---

## 2. Interruptores

Código que los lee: `common/piloto/interruptor-piloto.ts` (`leerModoPiloto`) es el **único lector**. No crear otro. Cachea 30 s por clave y por proceso, lee cualquier fila con esa clave sin mirar la empresa (si hay varias, manda la más reciente) y nunca lanza: si la base falla conserva el último valor.

### 2.1 Interruptores de tres posiciones

| Clave | Sin fila | Lo lee | Apagado | Observar | Activo |
|---|---|---|---|---|---|
| `piloto.caja_negra` | observar | `common/caja-negra/caja-negra.service.ts` | Tira lo contado. No escribe. | Una línea de resumen en el log cada 10 min, solo si en ese tramo hubo errores. No escribe en la base. | Guarda en `audit_logs` renglones por error distinto: **cada tramo de 10 min baja los suyos**, así que un mismo error puede tener hasta 6 renglones por hora con la misma hora y huella; quien lee los suma. La gente no nota nada. |
| `piloto.expediente` | **activo** | `common/expediente/expediente.service.ts` | No registra cambios: el Historial deja de recibir entradas nuevas. **Las notas que escribe la gente también fallan** (la API responde 503 «No se pudo guardar la nota…»). | Deja una línea en el log y no guarda. Con las notas pasa lo mismo que en apagado: 503. | Guarda cada cambio (antes → después) como fila `EXP` en `audit_logs`. Es lo que ve la pestaña Historial. (Dónde se guarda exactamente lo decide `piloto.historial_tabla`, la fila de abajo.) |
| `piloto.historial_tabla` (sin desplegar) | apagado | `common/expediente/expediente.service.ts` (`ExpedienteService`; piezas en `historial-tabla.ts`, `expediente.ts` y `copiar-historial.ts`) | Igual que hoy: el Historial se guarda y se lee de `audit_logs` (filas `EXP`, que la purga borra a los 90 días). La tabla `historial_registros` ni se toca. | Cada cambio y cada nota se guarda en `audit_logs` **y** en `historial_registros` con la **misma hora**; la pantalla sigue leyendo de `audit_logs`. Sirve para comparar los dos lados (consulta de 7.3.1). Si la tabla falla, la fila de `audit_logs` queda igual, la persona no nota nada y el log dice una vez `historial_registros no respondió al espejo (P2021)…`. Con `Idempotency-Key`, el espejo se escribe después de confirmar la nota. | Se guarda y se lee **solo** de `historial_registros` (sin purga). Si la tabla no existe o falla, una línea en el log por operación (`historial_registros no respondió al escribir/leer (código); el historial sigue por audit_logs`) y todo sigue por `audit_logs`: la persona nunca ve el error. Lo escrito así queda en `audit_logs` y la pantalla no lo ve hasta correr la copia de ida (7.3.1). Bajar de `activo` también pide una copia (la de vuelta). |
| `piloto.expediente.acceso_dinero` | apagado | `common/expediente/acceso-registro.ts` | El Historial de viáticos y gastos lo ven solo los administradores de la consola. | Igual que apagado; anota en el log si la regla del detalle diría otra cosa. | Lo ve quien puede abrir el detalle del viático (el dueño, o quien administra) o del gasto (quien ve contabilidad). Los montos, solo quien ve precios. |
| `piloto.idempotencia` | observar | `common/idempotency/idempotency.interceptor.ts` | No toca nada. | Guarda la clave y la respuesta y cuenta repeticiones. La petición corre como siempre. **Es donde está hoy en producción** (desde las 13:19 del 29-11; a las 15:00 la tabla `idempotency_keys` seguía en 0 filas, y era domingo: sin confirmar que ya cuente). | Contesta lo guardado: mismo código y mismo cuerpo, con la cabecera `Idempotent-Replayed: true`. |
| `piloto.vigilante_reglas` | observar | `common/vigilante/vigilante-reglas.service.ts` | No consulta nada. **Tampoco guarda hallazgos**: con este en apagado, `piloto.vigilante_hallazgos` no guarda ni cuenta nada aunque esté en observar o activo (ni en el cron de las 07:40). | Revisa las 43 reglas y enseña el conteo. Nunca corrige. | Hoy igual que observar (solo lee). |
| `piloto.vigilante_hallazgos` (sin desplegar) | apagado | `common/vigilante/hallazgos-vigilante.service.ts` (`modo()`; lo llama `vigilante-reglas.service.ts` al terminar cada revisión, y las dos rutas de hallazgos). **Solo corre si `piloto.vigilante_reglas` no está apagado**: con ese en apagado la revisión ni se hace y no se guarda nada (la lista y descartar siguen leyendo la tabla) (hoy `piloto.vigilante_reglas` está en observar, de fábrica) | No toca la tabla `piloto_hallazgos`: el vigilante se porta como siempre. `GET /api/vigilante/hallazgos` responde vacío con `tablaDisponible: null`; descartar responde 409. | Cada revisión deja una línea en el log (`hallazgos (observar, no escribe): guardaría N en M reglas rotas (…); …`). No escribe en la tabla ni la mira al revisar. La lista (`GET /api/vigilante/hallazgos`) sí la lee, así que enseña lo que ya hubiera guardado (hoy nada). Descartar responde 409. | Guarda en `piloto_hallazgos` un renglón por regla y registro roto (índice único `reglaId + registroId`): lo ve roto por primera vez → `abierto`; lo ve otra vez → `veces` + 1 y `ultimaVezAt`; deja de salir → `resuelto` con `resueltoAt` (solo si la regla se leyó completa y no es de ventana de tiempo, ver 7.4); vuelve a romperse → `abierto` con `reaperturas` + 1; uno `descartado` por una persona no se reabre solo (solo sube `veces`). `GET /api/vigilante/reglas` suma por regla `abiertos` y `desde`. |
| `piloto.reglas_conteos` (sin desplegar) | apagado | `common/reglas-nuevas/conteos-persistentes.ts` (lo usa `reglas-nuevas.service.ts`) | Los conteos de las reglas viven solo en memoria y se reinician con cada despliegue, como siempre. No toca la tabla `regla_nueva_conteos`. | Igual que apagado, y deja una línea en el log (como mucho cada 10 min): «observar: guardaría N celdas (M evaluaciones) en regla_nueva_conteos». No escribe nada. | Cada 60 s, y al apagarse el contenedor, **suma** a `regla_nueva_conteos` lo contado desde el último volcado (una fila por empresa, regla y día de México; empresa 0 = el intento no traía empresa). Solo si hubo movimiento. Los conteos sobreviven a los despliegues. `GET /api/reglas-nuevas/resumen` responde lo guardado más lo que este proceso aún no ha volcado. |
| `piloto.escalacion` | observar | `common/escalacion/escalacion.service.ts` | No consulta nada. | Calcula y deja el resumen. No avisa a nadie. | Además manda UN aviso por persona, por cosa y por nivel. |
| `piloto.ia.reporte_uso` | **activo** | `ai/uso/reporte-uso-ia.service.ts` | No le pide nada a la puerta de IA. | Pide el resumen y deja en el log lo que avisaría. No manda. | Si ayer hubo alertas en rojo, tarjeta con push a CEO y directores. |
| `ia.compuerta.modo` | observar | `ai/claude/claude.service.ts` (`modoIa`) → `ai/claude/compuerta-ia.ts` | No cuenta fallos ni niega nada. **Tampoco corre la sonda**, no salen tarjetas de «la IA cayó / volvió» y `GET /api/ai/salud` responde `sin_vigilar` (el estado no es confiable). | Cuenta fallos seguidos, avisa en el log y deja una tarjeta a la cuenta de desarrollo. **Nunca niega** la IA. | Cuando la IA está en caída (dejó de responder), niega las llamadas con el error 503 y `code: IA_NO_DISPONIBLE`, salvo la sonda (la llamada mínima que prueba si ya volvió). |
| `ia.relleno_complejidad.modo` | observar | `ai/complejidad/relleno-complejidad.service.ts` | `POST /api/ai/complejidad/relleno` responde 403 «El relleno está apagado». | Cuenta candidatas. No llama a la IA ni escribe. | Con `aplicar: true` en la petición, llena `complejidadSugerida` donde está vacía. Solo trabaja sobre la **empresa activa de quien llama** (ver 7.10). |
| `ia.aviso_direccion.modo` | **apagado** | `ai/claude/guardia-ia.service.ts` (clave en `ai/claude/aviso-ia.ts`) | La tarjeta de «la IA cayó / volvió» solo llega a la cuenta de desarrollo. | Igual, y anota en el log a cuántas personas les llegaría. | También llega a CEO y directores reales de la empresa predeterminada de la cuenta de gerencia. |
| `pulso.vigilante` | **apagado** | `pulso/vigilante-tareas.service.ts` | No hace nada (la tarea sigue latiendo). | Cada 5 min revisa las tareas programadas y deja un solo aviso en el log por cada una atrasada, atorada o fallando; publica dos medidores (`pulso_tareas_atrasadas` y `pulso_tareas_criticas_rojas`, que salen en `GET /api/metrics`, sección 5). No escribe en la base ni manda mensajes. | Hoy igual que observar. Reservado para cuando el aviso llegue a personas. |

### 2.2 Interruptores de valor (no son apagado/observar/activo)

| Clave | Sin fila | Qué hace | Lo lee |
|---|---|---|---|
| `piloto.escalacion.horas_aviso` | 8 | Horas de jornada de espera antes del primer aviso (al que decide). Rango 0.5 a 400. | `common/escalacion/escalacion.service.ts` (`leerConfig`) y `escalacion.ts` |
| `piloto.escalacion.horas_superior` | 24 | Horas para el segundo aviso (al superior). Rango 1 a 1200 y mayor que el anterior; si no, vale 24 (o el triple de `horas_aviso` si éste ya es 24 o más). | igual |
| `piloto.escalacion.jornada` | `10:00-18:00` | Ventana de horas que cuentan (lunes a viernes, sin festivos que no se laboran). | igual |
| `piloto.escalacion.sin_jefe` | `direccion` | Qué hacer si nadie puede decidir o no hay jefe: `direccion` o `nadie`. | igual |
| `piloto.escalacion.repetir_propias` | falso | Avisar también lo que su propio motor ya avisa (evidencias, vacaciones, firmas con plazo). | igual |
| `piloto.escalacion.tope_avisos` | 40 | Máximo de avisos por corrida (1 a 500); el resto sale en la siguiente. | igual |
| `salud.<id>.exigido` | según la tabla | `true`/`1`/`si`/`sí`/`on`/`activo` o `false`/`0`/`no`/`off`/`apagado`. Un rojo no exigido se queda en aviso y no da 503. `<id>` es uno de: `tareas`, `ct`, `integra-sync`, `integra-push`, `ia`, `disco`, `respaldo`, `cola`. De fábrica se exigen `tareas`, `ct`, `integra-sync`, `disco` y `cola`; `integra-push`, `ia` y `respaldo` nacen en aviso. | `health/salud-integraciones.service.ts` (`exigido`) |
| `salud.disco_aviso_pct` | 85 | Porcentaje de disco para aviso (50 a 99). | `health/salud-integraciones.service.ts` (`disco`) |
| `salud.disco_rojo_pct` | 90 | Porcentaje de disco para rojo (50 a 99). | igual |
| `reglas.<clave>.modo` | aprendizaje | Posición de cada regla (sección 3). | `common/reglas-nuevas/reglas-nuevas.service.ts` |
| `reglas.<clave>.dias` | el de la tabla de la sección 3 | Días de aprendizaje (entero de 1 a 90). | igual |
| `reglas.<clave>.desde` | (nadie la escribe) | Fecha `AAAA-MM-DD` en que empezó el aprendizaje. **El servicio no la escribe**: sin ella `listoParaDecidir` nunca sale `true`. Hay que ponerla a mano al empezar a medir (y, cuando exista y se prenda `piloto.reglas_conteos` (sin desplegar), con la misma fecha del día en que se prende: sección 3). | igual |
| `reglas.todas.apagadas` | falso | Botón rojo (sección 1). | igual |

**Ajustes de plataforma relacionados** (no son de Piloto, pero rigen para todas las empresas y las lee código que no mira la empresa):

- `audit.retencion_dias`: días que vive la bitácora (`audit_logs`, donde también viven el Historial y la caja negra). Sin fila: 90. Piso 30, techo 3650 (un número menor o mayor se lleva al piso o al techo). Lo lee `audit/audit-retencion.ts` con caché de **5 min**. Se escribe con categoría `sistema`; con otra categoría no sale en `GET /api/settings/sistema`. Si la fila es ilegible, la purga **no borra nada** (usa el último número válido y, si no hay, falla a propósito) hasta que se corrija.
- `visibilidad.compartimentada` («quién ve qué» en cotizaciones y precios): apagado por omisión. Solo vale prendida el texto exacto `true`, `1`, `si` o `sí` en minúsculas; cualquier fila con ese valor la prende. Caché de 30 s. **No** tiene posición «observar».
- `vehiculos.captura_guiada`: apagado por omisión, mismos valores exactos que la anterior y misma caché. Prendida: las salidas de vehículos piden la captura de 5 pasos, sacar una unidad del inventario pide actividad y corren los avisos de devolución tardía. **No** usa las tres posiciones de Piloto ni `leerModoPiloto`: no se normalizan mayúsculas ni acentos y no existe «observar».
- Las tres ya existían en producción (hoy sin fila). Desde `c5e4f0062` (ya en producción) solo un super administrador puede escribirlas (sección 4).

### 2.3 Declaradas y que nadie lee todavía

| Clave | Estado |
|---|---|
| `ia.topes.modo` | `ClaudeService.modoIa` la sabe leer (sin fila: observar) pero ninguna función la consume. |
| `piloto.contratos.aviso_sin_responsable`, `piloto.evidencias.escalada_ampliada`, `piloto.contactos.avisos`, `piloto.crm.recordatorios`, `piloto.vehiculos.vencimientos` | Están en `CLAVES_PILOTO` (`common/piloto/interruptor-piloto.ts`) y solo ahí: ningún código de producto las lee. Ponerles una fila no cambia nada. |

### 2.4 Variables de entorno de Piloto (las cambia quien despliega, no Adam)

| Variable | Efecto |
|---|---|
| `CAJA_NEGRA=0` | Apaga la caja negra sin consultar la base. |
| `EXPEDIENTE=0` | Apaga el registro del expediente sin consultar la base. |
| `HEALTH_READ_TOKEN` | Llave de las rutas de salud para el monitor. Sin ella, o con menos de 32 caracteres, esas rutas dan 404. **Hoy no está puesta en producción** (comprobado: 404). La genera y la pone quien despliegue; no se versiona. |
| `PULSO_LATIDO=0` | Apaga el latido de las tareas programadas. |
| `NEXARA_RELEVO=1` | La pone el script de despliegue en el contenedor de relevo: no corre tareas. |
| `IA_COMPUERTA_MODO` | Solo sin base de datos (evals y pruebas). |
| `IA_CORTE_FALLOS` (3), `IA_CORTE_MINUTOS_MAX` (30), `IA_SONDA_MINUTOS` (30), `CLAUDE_TOPE_DIARIO` (300) | Afinan la compuerta de IA (fallos seguidos que abren la caída, espera máxima en minutos entre sondas, cada cuánto sondea cuando todo va bien) y el cupo diario por empresa. |
| `DESHACER_AVISO_MS` (7000) | Espera de los avisos de «Deshacer». |
| `SHUTDOWN_HOOKS_MS` (5000) | Tope para que Nest termine sus cierres al apagar. |
| `SHUTDOWN_GRACE_MS` (15000) | Tiempo que se le da al servidor para cerrar con calma antes de salir a la fuerza. |
| `AUDIT_SYNC_SIN_AUTOR=1` | Salida de emergencia: vuelve a auditar las escrituras sin autor de la sincronización de CT e Integra. |
| `INTEGRA_DETECCION_DIAS` | Días que se guardan **solo** las detecciones de rostro y de campo (`facedetection`, `fielddetection`) que no traen foto ni persona (0 a 365). La poda nocturna borra las que pasan de ese número de días; los demás eventos siguen con su plazo de 90 días y el ruido con 6 h. Ausente, vacía, `0` o ilegible = apagado (no se borra nada por esta vía). **Borra datos**: pide el sí de Adam (sección 9). Hoy sin poner en producción. |
| `CT_SYNC_ENABLED=0`, o falta de `CT_FTP_USER` o `CT_FTP_PASSWORD` | La comprobación `ct` de la salud queda «apagado» (verde): no hay sincronización con CT que vigilar. |
| `INTEGRA_SYNC_CRON` apagado | La comprobación `integra-sync` queda en verde «apagado por configuración». |
| `HEALTH_HEAP_LIMIT_MB` (1536) | Memoria del proceso (en MB) a partir de la cual `GET /api/health` marca error en su comprobación de memoria. |
| `METRICS_SCRAPE_TOKEN` | Llave de `GET /api/metrics` (sección 5). Sin ella, esa ruta solo responde a quien llega desde la red privada. |

---

## 3. Reglas en aprendizaje

Catálogo: objeto `REGLAS` en `apps/api/src/common/reglas-nuevas/reglas-nuevas.ts`. Servicio: `reglas-nuevas.service.ts` (módulo global; los servicios lo piden con `@Optional()` para no cambiar sus pruebas).

| Clave | Qué hace cuando está activa | Fábrica | Días | Dónde se decide | Cómo se ve su conteo |
|---|---|---|---|---|---|
| `idempotencia_evidencia` | El segundo envío **idéntico** (huella SHA-256 del archivo ya guardado) de entrada, salida, fotos, borrador, hoja PDF o formulario responde con la fila ya guardada en vez de un error. Nunca si está aprobada, devuelta o la actividad cerrada, ni para otra persona o empresa. | aprendizaje | 3 | `activities/evidence/activity-evidence.service.ts` con `evidencia-repetida.ts` | `GET /api/reglas-nuevas/resumen` |
| `idempotencia_comida` | Repetir «salgo a comer» o «regreso» devuelve el registro guardado; no pisa la hora ni avisa otra vez a los jefes. | aprendizaje | 3 | `attendance/lunch/lunch-breaks.service.ts` con `attendance/checada-repetida.ts` | igual |
| `idempotencia_checada` | El segundo toque de entrada o salida (misma hora capturada ±2 s, o guardado hace 10 min o menos) devuelve la checada guardada, sin recalcular minutos. | aprendizaje | 7 | `attendance/attendance.service.ts` con `attendance/checada-ya-guardada.ts` | igual |
| `edicion_simultanea` | Si alguien más cambió el registro mientras lo editabas, la API responde 409 y no escribe (sección 7.7). | aprendizaje | 7 | `common/edicion-simultanea/edicion-simultanea.ts` (`evaluarEdicion`), llamada desde `activities.service.ts`, `projects/proyectos-profesional.service.ts`, `cotizaciones/cotizaciones.service.ts`, `vehicles/vehicles.service.ts` y `costos/vehiculos/costos-vehiculos.service.ts` | igual |
| `recordatorio_cierre` | Un push por persona y día, 30 min antes de su salida: «esto quedará No cumplida». | aprendizaje | 5 | `activities/recordatorio-cierre.service.ts` | igual |

**Cómo se ve su conteo.** `GET /api/reglas-nuevas/resumen` (solo super administrador) devuelve, por regla: `modo`, `dias`, `desde`, `listoParaDecidir`, `total` y `porDia` (últimos 14 días), cada uno con `evaluadas` (veces que se miró), `choques` (veces que habría actuado) y `aplicadas` (veces que actuó de verdad). Además, cada 10 min deja una línea `reglas-nuevas clave=… empresa=… dia=… evaluadas=… choques=… aplicadas=…` en el log. Dónde viven esos conteos lo decide el interruptor `piloto.reglas_conteos` (sección 2.1; **sin desplegar**: en producción ese interruptor no existe, poner la fila no cambia nada y los conteos viven siempre en memoria; su tabla, `regla_nueva_conteos`, ya existe en producción, vacía: sección 8):

- **Apagado u observar (hoy, de fábrica):** los conteos viven en memoria y **se reinician con cada despliegue**; la nota de la respuesta lo dice. Con despliegues casi diarios, los 3 a 7 días de aprendizaje no se juntan.
- **Activo (sin desplegar):** los conteos se guardan en la tabla y sobreviven a los despliegues. La respuesta trae además `persistido: true`, `sinGuardar` (celdas que este proceso aún no ha volcado) y, por regla, `hoy`, `ultimos7Dias` (los 7 días terminan hoy, día de México), `total` (todo lo guardado, de todas las empresas) y `datosDesde` (primer día con datos). `total`, `porDia` y esos campos incluyen lo guardado **más** lo que este proceso aún no ha volcado (menos de un minuto); lo de otros contenedores llega cuando ellos vuelcan. Si la tabla no responde, el resumen vuelve a lo de memoria, lo dice en la nota y avisa una vez en el log.
- **Cuánto tardan en verse y qué pasa si la base se atora (activo; sin desplegar, todo este punto).** Cada contenedor vuelca cada 60 s, en trozos de 200 filas y con las filas en el mismo orden que el índice único (sin ese orden, ocho volcados a la vez se traban entre sí). Cada trozo corre en **una** transacción que antes fija dos topes dentro de la base: espera máxima de candado de 5 s (`lock_timeout`) y 8 s en total (`statement_timeout`). Si un candado de la tabla (por ejemplo una migración) o una base lenta la atoran, Postgres aborta y deshace la sentencia él mismo: ese trozo **no** se aplicó, lo contado se conserva y se reenvía sin contar doble. El cliente solo se rinde a los 20 s (10 s de espera de conexión de Prisma, 8 s de sentencia y 2 s de margen), siempre **después** que la base. En el log sale una vez «la base tardó demasiado en guardar los conteos (candado de la tabla o base lenta: la base abortó la sentencia y no aplicó nada)…» (o «no se pudieron guardar los conteos…» si la base está caída, o «la tabla regla_nueva_conteos no existe todavía» si faltara la migración) y otra vez «los conteos volvieron a guardarse en la base» al recuperarse. La espera entre reintentos crece de 2 min hasta 10 min. Tope de 1,000 celdas pendientes: pasado el tope descarta lo nuevo y lo dice. Al apagarse el contenedor se intenta un último volcado, de 2 s como máximo. La lectura del resumen se rinde a los 15 s (leer no puede contar doble).
- **Dos contenedores a la vez (activo; sin desplegar)** (el relevo sin corte levanta el nuevo antes de apagar el viejo): cada uno suma **su** parte con `ON CONFLICT … DO UPDATE SET evaluadas = evaluadas + …`; no se pisan ni cuentan doble. Quedan dos casos raros de doble conteo (de unos segundos de movimiento; no mueven ninguna decisión): (a) la conexión se corta justo al confirmar un volcado, porque no hay forma de saber si llegó a confirmar y se reenvía; (b) alguien sube el `pool_timeout` de la URL de la base por encima de 10 s, que es lo que supone el plazo de 20 s del cliente (trampa 25 de la sección 11). Evitarlos del todo pediría una tabla de lotes ya aplicados.

**Cómo se decide subir una regla a activa.** Adam la sube; ninguna sube sola. **Hoy, en producción, los conteos persistentes no existen** (el código y el interruptor `piloto.reglas_conteos` están sin desplegar): lo de abajo vale desde que se despliegue; mientras tanto los conteos se pierden en cada despliegue y los días de aprendizaje no se juntan. Antes (ya desplegado): prender `piloto.reglas_conteos` y escribir `reglas.<clave>.desde` con **la misma fecha** (ese día empieza a haber datos), esperar los días, mirar `choques` contra `evaluadas` (también por día en `porDia`) y revisar casos. `listoParaDecidir` solo aparece en `true` si `desde` existe, ya pasaron los días contados desde el más tardío entre `desde` y `datosDesde`, la regla está en aprendizaje y hay al menos una evaluación contada. Con el interruptor apagado u observar cuenta como antes: solo lo contado desde el último despliegue. Mientras `piloto.reglas_conteos` estuvo apagado u observar **no** se guardó nada: lo contado en memoria en ese tiempo no llega a la tabla (empieza a guardarse desde el siguiente volcado después de prenderlo).

Para agregar una regla: una entrada en `REGLAS`, `decidir(clave, { companyId, chocaria })` en el punto donde actuaría (siempre también con `chocaria: false` cuando el intento no coincide, para saber la proporción), y su renglón en esta tabla.

---

## 4. Cómo se prende o se apaga algo, paso a paso

**Quién puede:** solo un **super administrador de la plataforma** (`settings/settings.controller.ts`, `esSuperAdmin`). Son las cuentas de plataforma y las equivalentes a CEO (lista en `common/platform-accounts.ts`). El administrador de una empresa (el CEO de cualquier empresa, con permiso `console.admin`) recibe **403** al tocar las claves que empiezan con `piloto.`, `reglas.`, `salud.`, `ia.` o `pulso.`, o con categoría `piloto` o `reglas`. Motivo: esas filas las leen los crons y los motores sin mirar la empresa, así que lo que cambiara uno rige para todas. Desde `c5e4f0062` (ya en producción) lo mismo vale para `audit.retencion_dias`, `visibilidad.compartimentada` y `vehiculos.captura_guiada`.

**Quién corre la petición:** quien tenga la sesión. El login y el 2FA son de Adam: un agente no pide ni guarda su contraseña ni su token. Si un agente necesita cambiar un interruptor, deja la petición escrita y Adam (o quien tenga sesión de plataforma) la corre.

### La petición exacta

```
PUT https://api.nexara.com.mx/api/settings
Authorization: Bearer <token de la sesión de un super administrador>
Content-Type: application/json

{ "key": "piloto.escalacion", "value": "observar", "category": "piloto" }
```

- `key`, `value` y `category` son obligatorios y de texto (`label` es opcional).
- `category`: usar `piloto` para `piloto.*`, `pulso.*`, `ia.*` y `salud.*`; `reglas` para `reglas.*`; `sistema` para `audit.retencion_dias`. Basta la clave para que cuente como de plataforma, pero la categoría decide si la fila sale en `GET /api/settings/<categoría>`: con otra (la pantalla genérica del ERP propone `general`), la fila existe y funciona, pero esa comprobación no la muestra.
- Responde 200 con la fila guardada. Para varias a la vez: `PUT /api/settings/batch` con una lista de esos objetos.
- La fila se guarda con la empresa activa de quien llama (cabecera `X-Company-Id` o su empresa predeterminada). **Usa siempre la misma empresa activa**: la tabla tiene un índice único sobre `key` sola (`system_settings_key_key`), así que no puede haber la misma clave en dos empresas, y `DELETE` busca la fila de la empresa activa (con otra responde 404). **Qué pasa si no se cumple:** si otro super administrador con **otra** empresa activa escribe la misma clave, `PUT` no encuentra la fila (la busca por clave y empresa activa), intenta crear una nueva y choca con ese índice: por el código (`settings.service.ts` y el traductor de errores de Prisma) responde 409 «Ya existe un registro con esos datos» (`DUPLICATE`) y no cambia nada; no probado contra producción. Cómo salir: ver de qué empresa es la fila (la consulta de abajo, «Qué interruptores tienen fila hoy», trae `"companyId"`) y repetir el `PUT` o el `DELETE` con esa empresa activa (`X-Company-Id`).

### Cómo comprobarlo

1. Esperar al menos 1 minuto (cada contenedor guarda lo leído 30 s). Dos excepciones: `audit.retencion_dias` tarda hasta 5 min, y el resumen de escalación se renueva cada 5 min.
2. Ver la fila: `GET /api/settings/piloto` (o `/api/settings/reglas`), o la consulta SQL de abajo.
3. Ver el efecto con la señal de cada pieza:

| Para… | Mira… |
|---|---|
| Reglas en aprendizaje | `GET /api/reglas-nuevas/resumen`: `modo` de la regla; con `piloto.reglas_conteos` activo (sin desplegar) sale `persistido: true`. En el servidor, `docker logs nexara-api` con «observar: guardaría…» (observar) o los avisos de volcado («la base tardó demasiado…», «no se pudieron guardar los conteos…», «los conteos volvieron a guardarse en la base»). |
| Vigilante | `GET /api/vigilante/reglas`: campo `modo`. |
| Hallazgos del vigilante (sin desplegar) | `GET /api/vigilante/hallazgos`: campos `modo` y `tablaDisponible`; y en el log las líneas `hallazgos (observar…)` y `hallazgos (activo)…`. |
| Historial en su tabla (sin desplegar) | Las consultas de la sección 7.3.1 (`faltan_en_tabla` y `sobran_en_tabla`, las dos en 0) y, en el log, `historial_registros no respondió…`. |
| Escalación | `GET /api/escalacion/resumen`: campo `modo` y `ultimaCorrida`. |
| Caja negra | `GET /api/audit/caja-negra`: campo `modo`. |
| Reporte de uso de IA | Log del contenedor a las 08:15 («Reporte de uso de la IA: motivo=…»). |
| Compuerta de IA | `GET /api/ai/salud` (solo las cuentas de dirección general y de desarrollo; ver sección 5). |
| Pulso | Log: líneas `[PULSO] Tarea "x" está atrasada` / `recuperada`. |
| Cualquier interruptor | `docker logs nexara-api` en el servidor (memoria `hetzner-acceso-y-dns`). |

### Cómo se deshace

- **Volver a una posición:** otro `PUT` con el valor anterior (`apagado` es siempre el seguro).
- **Volver a la posición de fábrica:** `DELETE https://api.nexara.com.mx/api/settings/<clave>` (con la misma empresa activa con la que se escribió).
- **Botón rojo:** `PUT` con `{ "key": "reglas.todas.apagadas", "value": "true", "category": "reglas" }`. Se suelta con `false`.
- **`piloto.reglas_conteos` (sin desplegar):** `PUT /api/settings` con `{ "key": "piloto.reglas_conteos", "value": "apagado", "category": "piloto" }` (en un minuto cada contenedor deja de guardar). No se pierde nada: la tabla `regla_nueva_conteos` se queda con lo guardado, el resumen vuelve a mostrar lo de memoria y, al volver a prender, sigue **sumando** sobre lo ya guardado. Lo que se cuente en memoria mientras esté apagado no se guarda. Para volver a cero (solo con orden de Adam): `delete from regla_nueva_conteos;`, que es una escritura en producción.
- **`piloto.vigilante_hallazgos` (sin desplegar):** `PUT` con `"value": "apagado"` (o `DELETE /api/settings/piloto.vigilante_hallazgos`). No hay que correr ningún SQL: lo guardado se queda en `piloto_hallazgos` sin que nadie lo lea. Si se vuelve a `activo` días después, la primera revisión cierra lo que ya se arregló (salvo las reglas de ventana, que no cierran solas) y sigue sumando lo demás.
- **`piloto.historial_tabla` (sin desplegar) es la excepción:** si estuvo en `activo`, lo que la gente escribió vive **solo** en `historial_registros`; al bajar el interruptor la pantalla lee de `audit_logs` y deja de verlo (no se perdió). Antes de dar por buena la vuelta hay que correr la copia de vuelta (7.3.1).
- Nada más de lo que Piloto escribió mientras estuvo activo se borra al apagarlo. Las tablas propias se quitan, casi nunca, con el SQL de la sección 8.

### Consultas de solo lectura útiles

Se corren con `bash C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/herramientas/nxsql.sh "<SELECT>"` (sesión de solo lectura, 20 s de tope). No usar para escribir.

```sql
-- Qué interruptores tienen fila hoy
select key, value, category, "companyId", "updatedAt" from system_settings
 where key ~ '^(piloto|ia|salud|pulso|reglas)\.' or key = 'audit.retencion_dias' order by key;

-- Últimos renglones de la caja negra (solo si piloto.caja_negra = activo)
select "createdAt", changes from audit_logs
 where "entityType" = 'CajaNegra' and action = 'ERR_HORA' order by id desc limit 20;

-- Últimos cambios del expediente (el Historial) mientras viva en audit_logs (hoy siempre; con piloto.historial_tabla, sin desplegar, apagado u observar)
select id, "entityType", "entityId", "userId", "createdAt" from audit_logs
 where action = 'EXP' order by id desc limit 20;

-- Avisos de escalación que mandó Piloto (los de «WORKFLOW_ESCALATION» sin este prefijo son de otro motor)
select id, "userId", "entityType", "relatedEntityId", "createdAt" from notifications
 where "entityType" like 'esc:%' order by id desc limit 20;

-- Tarjetas del reporte diario de uso de IA y de «la IA cayó / volvió»
select id, category, "entityType", "createdAt" from notifications
 where category in ('ia-uso', 'ia-estado') order by id desc limit 10;

-- A quién ya se le avisó hoy antes del cierre (solo con recordatorio_cierre activa)
select "userId", value from user_preferences where key = 'recordatorio_cierre' order by "userId";

-- Claves de idempotencia guardadas (a las 15:00 del 29-11: 0 filas)
select count(*) n, max("createdAt") ultima from idempotency_keys;

-- Tablas propias de Piloto (sección 8): cuántas filas tienen y cuánto pesan (hoy 0 filas en las tres)
select 'historial_registros' t, count(*) n, pg_size_pretty(pg_total_relation_size('historial_registros')) peso from historial_registros
union all select 'piloto_hallazgos', count(*), pg_size_pretty(pg_total_relation_size('piloto_hallazgos')) from piloto_hallazgos
union all select 'regla_nueva_conteos', count(*), pg_size_pretty(pg_total_relation_size('regla_nueva_conteos')) from regla_nueva_conteos;

-- Hallazgos del vigilante por regla y estado (sin desplegar; vacío mientras el interruptor esté apagado u observar)
select "reglaId", estado, count(*) n, min("primeraVezAt") desde, max(veces) max_veces from piloto_hallazgos group by 1, 2 order by 1, 2;

-- Conteos guardados de las reglas (sin desplegar; solo con piloto.reglas_conteos activo)
select clave, "companyId", dia, evaluadas, choques, aplicadas, "actualizadoAt" from regla_nueva_conteos order by dia desc, clave, "companyId" limit 60;
```

---

## 5. Rutas de consulta

Todas bajo `https://api.nexara.com.mx`. «Super admin» = quien pasa la prueba `esSuperAdmin` del controlador: una cuenta de plataforma o equivalente a CEO por correo (`common/platform-accounts.ts`). El permiso `console.admin` solo no basta: lo tienen el CEO y la dirección de cada empresa, y esos reciben 403 en las rutas marcadas «Super admin».

| Ruta | Quién | Qué devuelve | En producción |
|---|---|---|---|
| `GET /api/health/live` | Pública | `{ status, uptime, version (8 caracteres del commit), construidoAt }` | Sí |
| `GET /api/health` | Pública (Traefik y el monitor) | Terminus: base, memoria, disco, Redis, go2rtc y `version`. | Sí |
| `GET /api/health/ready` | Pública | Solo la base. | Sí |
| `GET /api/health/integraciones` | Llave `HEALTH_READ_TOKEN` en `X-Health-Token` o `Authorization: Bearer` | Estado de las 8 comprobaciones y versión. **503 solo si hay un rojo exigido.** Sin llave configurada: 404. Respuesta sin nombres, correos ni textos de error. | Código sí; **hoy 404 por falta de llave** |
| `GET /api/health/integraciones/:id` | Igual | Una sola comprobación (`tareas`, `ct`, `integra-sync`, `integra-push`, `ia`, `disco`, `respaldo`, `cola`). | Igual |
| `GET /api/pulso/tareas` | `console.admin` | Una fila por tarea del catálogo con su estado (ok, atrasada, atorada, fallando, sin datos). | Sí |
| `GET /api/jobs/stats/detalle` | `console.admin` | Por cola: esperando, activos, demorados, fallidos, workers; memoria y política de Redis. | Sí |
| `GET /api/jobs/dlq` | `console.admin` | `{ items }`: trabajos perdidos, del más reciente al más viejo. Junta lo que este proceso anotó en memoria (esa lista no tiene tope) y lo que BullMQ guarda en Redis (hasta 5,000 por cola; sobrevive a un reinicio). **Trae como máximo 50 elementos y la ruta no acepta `limit`**: no hay forma de ver más por la API (el tope interno de 500 solo lo alcanza código que llame a `getDlq(limite)`). Para saber cuántos hay en total, `GET /api/jobs/stats/detalle` (fallidos por cola). | Sí |
| `GET /api/reglas-nuevas/resumen` | Super admin | Modo, conteos por regla y por día, `listoParaDecidir`, `todasApagadas`, `lecturaOk`, nota. Con `piloto.reglas_conteos` activo: lo guardado más lo pendiente, `persistido`, `sinGuardar` y, por regla, `hoy`, `ultimos7Dias`, `total` y `datosDesde`. | Sí (los conteos persistentes, sin desplegar) |
| `GET /api/vigilante/reglas` | Super admin | `{ modo, revisadoAt, reglas[{id, area, debe, importante, arregloSeguro, estado (cumple, rota, sin_dato), rotos, hayMas, muestra[{id, ruta}], ms}], rotas, importantesRotas, sinDato }`. `rotos` cuenta hasta 50 registros (`hayMas` avisa que hay más); `muestra` trae como máximo **10** ids por regla. La revisión se repite si tiene más de 10 min. Con `piloto.vigilante_hallazgos` activo (sin desplegar), cada regla trae además `abiertos` y `desde`. | Sí |
| `GET /api/vigilante/hallazgos?regla=R3&estado=abierto&limite=50&pagina=1` | Super admin | `{ modo, tablaDisponible, total, pagina, limite, conteo {abierto, resuelto, descartado}, hallazgos[{id, reglaId, debe, area, importante, registroId, tipo, ruta, companyId, estado, primeraVezAt, ultimaVezAt, veces, resueltoAt, reaperturas, descartadoPorId, descartadoAt, nota}] }`. Todos los filtros son opcionales: `regla` como `R3` o `R26a`, `estado` abierto, resuelto o descartado, `limite` de 1 a 200 (50), `pagina` de 1 a 1000. Orden: lo visto más recientemente primero. Apagado no toca la tabla (`tablaDisponible: null`, lista vacía); si la tabla falla responde vacío con `tablaDisponible: false`. Un parámetro de más es 400. | Sin desplegar (hoy 404) |
| `POST /api/vigilante/hallazgos/:id/descartar` | Super admin | Cuerpo `{ nota }` (1 a 300 caracteres, recortada). Marca el hallazgo `descartado` con quién (`descartadoPorId`), cuándo y la nota (falso positivo, excepción aceptada, o «ya corregido» en una regla de ventana como R13); un descartado no se reabre ni se cierra solo. Solo con `piloto.vigilante_hallazgos` en `activo` (si no, 409). Descartar otra vez no cambia la primera nota (`yaDescartado: true`). 404 si no existe, y también si el id es 0, negativo o no cabe en un entero de 32 bits (mayor que 2,147,483,647: no se toca la tabla); 503 si la tabla falla. Devuelve `{ yaDescartado, hallazgo }`. | Sin desplegar (hoy 404) |
| `GET /api/audit/caja-negra?horas=24` | Super admin | Errores de las últimas `horas` (1 a 720), cada uno con sus veces, del que más pasó al que menos; la respuesta trae como máximo 200 errores distintos; `cortado` avisa que se leyeron 4,000 renglones y hay más. | Sí (vacío mientras `piloto.caja_negra` esté en observar) |
| `GET /api/escalacion/resumen` | Super admin | Totales, fuentes, empresas, `atoradas`, configuración, `ultimaCorrida`; se renueva cada 5 min. | Sí (sin sesión da 401, comprobado a las 15:00 del 29-11) |
| `GET /api/expediente/:tipo/:id?limite=100` | Sesión; el servicio decide por registro | `{ tipo, registroId, puedeComentar, entradas[{id, at, clase, origen, autor, titulo, campos[{campo, etiqueta, antes, despues}], nota, motor}] }`. Límite máximo 500. | Sí |
| `POST /api/expediente/:tipo/:id/notas` | Sesión; quien ve el registro y puede comentar | Cuerpo `{ nota }` (1 a 500 caracteres). Acepta `Idempotency-Key`. Tope de 20 notas por minuto por persona (429): el conteo vive en la memoria de **cada proceso** (se reinicia con cada despliegue, y mientras corren a la vez el contenedor principal y el de relevo cada uno lleva su propia cuenta, así que el tope efectivo puede ser mayor). Devuelve la entrada creada. | Sí |
| `GET /api/ai/salud` | Solo las cuentas de dirección general y de desarrollo (el servidor las reconoce por correo: `isChainTopAuthority`; todas son super administrador y la guardia las deja pasar sin mirar `console.admin`) | Estado de la IA (`ok`, `caida`, `sondeando`, `con_fallos`, `sin_configurar`, `sin_vigilar` si la compuerta está apagada), motivo, última llamada buena y último fallo, cuentas de hoy por función, cupo de la empresa y señales de la base. Nunca llaves. Un CEO o director con otro correo recibe 403. | Sí |
| `POST /api/ai/complejidad/relleno` | Igual que la anterior | Cuerpo `{ desdeId, hastaId?, despuesDeId?, limite? (1 a 40, 20), aplicar? }`. Resultado de la tanda con `ultimoId` y `porIntentar`. Solo ve las actividades de la empresa activa de quien llama. No corre solo. | Sí |
| `POST /api/deshacer` | Sesión | `{ tipo: 'actividad' \| 'viatico', ids }`. Quién puede lo decide el servicio. | Sí |
| `POST /api/proyectos/:id/programar-actividades` | Permiso de gestionar actividades (`ACTIVITIES_MANAGE`) | Programar por día (7.12). | Sí |
| `GET /api/proyectos/:id/programacion` | Cualquiera de: acceso a la consola, ver actividades, gestionar actividades o ver personal | La propuesta de programación; no crea nada. | Sí |
| `GET /api/metrics` | Con `METRICS_SCRAPE_TOKEN` puesta: la llave en `Authorization: Bearer` o `x-metrics-token`. Sin ella: solo desde la red privada | Los medidores en formato Prometheus, entre ellos `pulso_tareas_atrasadas` y `pulso_tareas_criticas_rojas`. Esos dos los publica `pulso:vigilante` cada 5 min **solo con `pulso.vigilante` en observar o activo** (y no en el contenedor de relevo ni con `PULSO_LATIDO=0`): con el interruptor apagado, que es la posición de fábrica y la de hoy (sin fila), **no existen** en esta ruta. | Sí |
| `POST /api/audit/purge` | `console.admin`; no tiene renglón en la matriz de URL, así que hoy solo la alcanza el super administrador | **Borra** de `audit_logs` (la misma tabla del Historial y la caja negra, de todas las empresas) lo más viejo que `days` (cuerpo `{ days }`, mínimo 30, máximo 3650). Sin `days` usa `audit.retencion_dias`. **Lo borrado no se recupera.** Es la purga manual; la automática es el cron `purga-bitacora`. | Sí |
| `GET /api/settings`, `GET /api/settings/:category` | `console.admin` | Filas de la plataforma más las de la empresa activa. | Sí |
| `PUT /api/settings`, `PUT /api/settings/batch`, `DELETE /api/settings/:key` | `console.admin`; las claves de plataforma, solo super admin | Sección 4. | Sí |

**Matriz de URL** (`common/rbac/url-matrix.ts`): estas rutas tienen renglón: `/api/expediente/*/*` (GET), `/api/expediente/*/*/notas` (POST), `/api/deshacer` y `/api/escalacion/resumen` (en el bloque del CEO; el controlador igual pide super admin). **No tienen renglón** `/api/reglas-nuevas/resumen`, `/api/vigilante/reglas`, `/api/vigilante/hallazgos` y `/api/vigilante/hallazgos/*/descartar` (estas dos, sin desplegar), `/api/audit/caja-negra`, `/api/pulso/tareas`, `/api/ai/salud` ni `/api/jobs/**`: hoy solo las alcanza quien se salta la matriz (el super administrador) y los tres roles que tienen el renglón general de lectura `/api/**` GET (el CEO, el director de operaciones y el director administrativo), a quienes el controlador luego rechaza con 403 cuando pide super administrador (el `POST …/descartar` no entra ni en ese caso: sin renglón, la matriz se lo niega a todo rol que no se salte la matriz, que es lo que se quiere). `GET /api/pulso/tareas` y `GET /api/jobs/**` piden solo `console.admin` (sin prueba de super administrador), así que quien tenga ese permiso en esos tres roles sí las lee. Si algún día se abren a otro rol, hay que agregar el renglón **y** la regla del controlador.

---

## 6. Tareas programadas de Piloto

Un «cron» es una tarea del servidor que corre sola en un horario fijo. Catálogo: `apps/api/src/common/cron/tareas-catalogo.ts` (66 tareas, las mismas en `main` y en producción desde `c5e4f0062`). Las 66 pasan por `runScheduledJob`, que deja en memoria inicio, fin, error saneado y las últimas 10 corridas (también pasa por ahí `integra-precalentado-arranque`, que corre al arrancar y no es cron, así que no está en el catálogo). Horas en **hora de México** salvo que diga otra cosa.

| Nombre (clave del catálogo) | Horario | Qué hace | Interruptor | Producción |
|---|---|---|---|---|
| `pulso:vigilante` | Cada 5 min, todo el día (la zona horaria no cuenta) | Revisa que las demás tareas sigan corriendo; un solo aviso en el log por tarea que se atrasa o se atora, y otro cuando se recupera. | `pulso.vigilante` (apagado) | Sí |
| `vigilante:reglas` | Diario 07:40 | Corre las 43 reglas de datos y deja una línea con el conteo. Solo lee los datos del negocio; con `piloto.vigilante_hallazgos` en `activo` (sin desplegar) además guarda lo roto en `piloto_hallazgos`. | `piloto.vigilante_reglas` (observar) y `piloto.vigilante_hallazgos` (apagado, sin desplegar) | Sí |
| `ia:reporte-uso` | Diario 08:15 | Pide a la puerta de IA el resumen de ayer y, si hay alertas en rojo, deja una tarjeta con push a CEO y directores (categoría `ia-uso`, una por persona y día). El 29-11 a las 08:15 dejó 3 tarjetas. | `piloto.ia.reporte_uso` (activo) | Sí |
| `aprobaciones:escalacion` | Lunes a viernes, a los :20 de cada hora de 08:20 a 19:20 | Cuenta lo que espera un sí y, si está activa, avisa a quien decide y a su superior. | `piloto.escalacion` (observar) | Sí (en observar: calcula y no avisa a nadie) |
| `actividades:recordatorio-cierre` | Lunes a sábado, cada 5 min de 15:00 a 19:55 | Media hora antes de la salida de cada persona, cuenta (y si la regla está activa, avisa una vez) a quien tiene actividades que quedarían «No cumplida». | regla `recordatorio_cierre` (aprendizaje) | Sí |
| `purga-bitacora` | Domingos 04:15 | Borra de `audit_logs` lo que pasó la retención, por tandas de 5,000 con tope de 40 por corrida. | `audit.retencion_dias` (90) | Sí |

Tres procesos de Piloto **no son `@Cron`** y por eso no están en el catálogo: la caja negra (un `setInterval` de 10 min), los conteos de las reglas (dos `setInterval` en `common/reglas-nuevas`: uno de 10 min que deja la línea en el log y otro de 60 s que, solo con `piloto.reglas_conteos` activo y si hubo movimiento, suma a `regla_nueva_conteos`; el de 60 s es sin desplegar; también corren en el contenedor de relevo) y la vuelta de la guardia de la IA (`ai/claude/guardia-ia.service.ts`: un `setInterval` cada 60 s que arranca 45 s después de levantar el servidor; en cada vuelta pregunta si toca sondear y revisa las caídas sin cerrar). La sonda de la IA que dispara esa vuelta (proceso `nexara-sonda`) espera 5, 10, 20 y 30 min mientras la IA está en caída, y una cada 30 min cuando todo va bien (`IA_SONDA_MINUTOS`). La guardia de la IA no corre en el contenedor de relevo (`NEXARA_RELEVO=1`).

Las 10 tareas marcadas `critica: true` son una **propuesta** que Adam confirma: si una falla o se atrasa, el semáforo del vigilante se pone en rojo.

---

## 7. Cada pieza

Formato: para qué sirve · dónde está el código · su interruptor · qué falta.

### 7.1 Caja negra de errores

- **Sirve para** ver qué errores le responde la API a la gente. Cada error «igual» (mismo método, ruta, estado, código y mensaje sin lo variable) se cuenta **por hora** (en la base pueden quedar hasta 6 renglones por hora, uno por cada tramo de 10 min, y quien lee los suma): cuántas veces pasó, a cuántas personas distintas (solo el número, nunca quién), primera y última vez y commit. En dos meses hubo 881 rechazos y la mitad era el mismo error, sin que nadie lo viera.
- **Código:** `common/caja-negra/` (`acumulador-hora.ts` puro, `caja-negra.service.ts`, `caja-negra.module.ts`). El filtro global `common/errors/all-exception.filter.ts` le pasa cada rechazo; los 404 de rutas que no existen se juntan en un solo renglón. Tope de 400 errores distintos por hora (100 reservados para fallas 5xx); lo demás cae en «desbordado». Los renglones se guardan en `audit_logs` (`entityType CajaNegra`, `action ERR_HORA`, sin empresa ni persona). `AuditService.query` y la exportación a CSV no los muestran salvo que se pidan por `entityType`.
- **Interruptor:** `piloto.caja_negra` (observar: no escribe). `CAJA_NEGRA=0` la apaga del todo.
- **Falta:** hoy, en observar, no guarda nada (0 renglones). Guardar también los `POST_DENIED` del interceptor. Si el contenedor se apaga a mitad de un tramo se pueden perder hasta 10 minutos de conteo (el tope de apagado `SHUTDOWN_HOOKS_MS` ayuda). Su tabla `errores_hora` está diseñada aparte.

### 7.2 Salud de integraciones

- **Sirve para** que el monitor (Gatus) tenga **una alerta por causa**. Las comprobaciones: `tareas`, `ct`, `integra-sync`, `integra-push`, `ia`, `disco`, `respaldo` y `cola`. Antes, nadie vio que los eventos de Integra llevaban dos semanas en cero ni que la IA daba 401.
- **Código:** `health/estado.controller.ts`, `llave-salud.guard.ts`, `salud-integraciones.ts` (evaluadores puros y umbrales) y `salud-integraciones.service.ts` (consultas con tope de 3 s y memoria de 30 s). Umbrales de fábrica: CT json 30 min aviso / 60 rojo, CT xml 16 h / 26 h, Integra sync 30 min / 90 min, Integra push 1 h / 6 h, disco 85 % / 90 %, cola en espera 200 (aviso), memoria de Redis 70 % (aviso). Una consulta que falla da aviso «sin dato», nunca 503.
- **Interruptor:** `salud.<id>.exigido` (sección 2.2). Sin la variable `HEALTH_READ_TOKEN` las rutas dan 404.
- **Variables que cambian lo que dice la salud** (sección 2.4): `CT_SYNC_ENABLED=0` (o faltar el usuario o la contraseña del FTP de CT) deja `ct` en «apagado», y `INTEGRA_SYNC_CRON` apagado deja `integra-sync` en verde «apagado por configuración». Un «apagado» no es una falla: no da 503.
- **Falta:** poner `HEALTH_READ_TOKEN` en el servidor y las 8 sondas en `C:/dev/apps/MONITOR-app/generar-config.mjs` (otro repo, con su commit y OK de Adam para publicar el monitor). `respaldo` siempre responde «desconocido» (aviso) hasta que exista de dónde leerlo.

### 7.3 Expediente e Historial

- **Sirve para** responder «¿quién cambió qué y cuándo?»: una línea de tiempo con antes → después, con nombres y no ids, más notas de la gente. Muestra aprobada por Adam («Va»): `C:/dev/datos/proyectos-claude/nexara/ola2-historial/historial-muestra.html`.
- **Catálogo de tipos:** `common/registros/tipos-registro.ts` (clave = modelo de Prisma, etiqueta, campos seguidos, variantes, ruta). 9 tipos:

| Tipo | Quién lo anota hoy | Lista roja | Dónde se ve el Historial |
|---|---|---|---|
| `Activity` (actividad) | `ActivitiesService.update` y `cancel` | No | Web `erp/actividades/[id]/historial`; Android; iOS |
| `OperationalProject` (proyecto) | `ProyectosProfesionalService.actualizar` | No | Web `erp/proyectos/[id]`; Android; iOS |
| `VehicleAsset` (vehículo) | `VehiclesService.updateAsset` | No | Web `erp/vehiculos/[id]` (pestaña); Android (flotilla de dirección); iOS (`FlotillaDireccionView`) |
| `Cotizacion` | `CotizacionesService.update` | No | Web `erp/cotizaciones/[id]` (debajo del editor) |
| `ServiceClient` (cliente) | `ServiceClientsService.update`; «Editar datos» y activar/desactivar de `VentasService` | No | Web `erp/clientes/[id]` (pestaña; solo aparece si la API deja ver el historial) |
| `Viatico` | `ViaticosService` (editar, comprobar, autorizar, rechazar, pagar y flujo) | **Sí** | Web, panel «Revisar viático» |
| `Expense` (gasto) | `ExpensesService` (editar, autorizar, rechazar, pagar) | **Sí** | Web, panel «Editar gasto» |
| `EmployeePayment` (pago de nómina) | Nadie | **Sí** | Ninguna |
| `User` (persona) | Nadie | **Sí** | Ninguna |

- **API:** `common/expediente/`. `expediente.service.ts` (`registrar` nunca lanza), `registrar-sin-fallar.ts` (anota sin tumbar la edición), `aprobacion-automatica.ts` (si el flujo aprueba solo, el autor es «sistema»), `acceso-registro.ts` (quién ve cada registro: la **misma regla del detalle** de ese registro; el administrador de una empresa respeta la visibilidad de cotizaciones y de precios; solo el de plataforma ve todo), `historial-contrato.ts` (lo que sale al cliente). Una nota repetida (mismo texto, misma persona, 30 s) cuenta una sola vez.
- **Web:** `apps/web/components/base/Historial.tsx` (`tipo`, `registroId`, `variante`), `lib/expediente-api.ts`, y `lib/historial-permitido.ts` (pregunta «¿la API me deja ver este historial?» y no enseña nada si dice no).
- **Android:** `data/api/ExpedienteApi.kt`, `data/console/ExpedienteRepository.kt`, `ui/console/historial/` (rutas `console/activity/{id}/historial`, `console/proyectos/{id}/historial`, `console/vehiculos/{id}/historial`). Nota sin señal en la cola existente; la cola anota el dueño de cada mutación (`ownerKey`) y no reenvía lo de otra cuenta. Sin publicar.
- **iOS:** `Data/ExpedienteModels.swift`, `Data/ExpedienteRepository.swift`, `UI/Core/Historial/` (`HistorialView`, `HistorialStore`, `HistorialReglas`), con secciones en `ActivityCoreDetailView`, `ProyectoDetalleView` y `FlotillaDireccionView`. El CI de GitHub compiló `c5e4f0062` sin error (y antes `472d15552`, con `BUILD SUCCEEDED`). Las 30 pruebas de `NexaraAppTests/` **no corren**: no están en ningún objetivo de `project.yml`. Sin publicar.
- **Interruptores:** `piloto.expediente` (activo), `piloto.expediente.acceso_dinero` (apagado: viáticos y gastos siguen en lista roja), `piloto.historial_tabla` (sin desplegar; apagado: ver 2.1) y `EXPEDIENTE=0`. Con `piloto.expediente` en `apagado` u `observar`, o con `EXPEDIENTE=0`, **nadie puede escribir notas en el Historial**: `POST /api/expediente/:tipo/:id/notas` responde 503 «No se pudo guardar la nota…», porque no se guarda nada (tampoco en la tabla nueva, sin desplegar). Antes de bajar ese interruptor hay que saberlo. `piloto.expediente` y `EXPEDIENTE=0` mandan sobre `piloto.historial_tabla` (sin desplegar): apagan todo, también la tabla.
- **Dónde vive el dato hoy:** en filas `EXP` de `audit_logs`, que **se borran a los 90 días** con la purga de la bitácora. A las 15:00 del 29-11 había 0 filas `EXP` y 0 en `historial_registros` (consultas de solo lectura; era domingo).
- **Dónde vivirá con `piloto.historial_tabla` en `activo` (sin desplegar):** en la tabla `historial_registros` (una fila por cambio o nota; columnas `companyId, tipo, registroId, clase, origen, autorId, campos, nota, motor, revierteId, createdAt`; sin retención por ahora: revisar a 500 mil filas). La tabla no tiene relación con `User`: el nombre de cada autor se busca aparte (primero entre los miembros de la empresa; quien ya no es de la empresa o es una cuenta de plataforma se busca por su id, como hacía `audit_logs`; el que ya no existe sale «#id»; sin autor = el sistema, «Nexara»). Lo mismo vale para la respuesta de `POST …/notas`: la nota recién escrita sale con el mismo nombre que saldrá en la lista, sea o no la persona miembro de la empresa.
- **Id que ven la web y las apps (sin desplegar):** en `activo`, el `id` de cada entrada es el de la fila **más 1,000,000,000** (`idVisibleDeTabla` en `expediente.ts`) para que nunca choque con el `id` de una fila de `audit_logs` (hoy va en 9.6 millones: el máximo era 9,630,240 a las 15:00) que la web o las apps ya hayan visto. Al pasar de un lado a otro una entrada copiada cambia de `id`; las apps y la web vuelven a pedir la lista al abrir el Historial. El contrato (llaves, orden, textos) es el mismo. Quien reciba un `id` (por ejemplo el futuro «Deshacer») lo devuelve a la fila con `idDeTablaDesdeVisible`.
- **Nota con `Idempotency-Key` en la tabla (sin desplegar):** la huella (no la clave) vive en `campos._claveEnvio` de la fila del comentario (una nota nunca lleva cambios en `campos`); el candado `pg_advisory_xact_lock` es el mismo. La huella no sale en ninguna respuesta. Se copia en las dos direcciones (en `audit_logs` es `changes.claveEnvio`), así el reenvío de una nota se reconoce también después de cambiar de lado.
- **Sin empresa (sin desplegar):** en `activo`, un cambio sin empresa no se guarda (la columna es NOT NULL y ninguna lectura lo vería) y el log lo dice una vez; en `observar` queda en `audit_logs` como hoy.
- **Autor que se borra (la parte de la tabla es sin desplegar):** `audit_logs.userId` tiene llave foránea con `ON DELETE SET NULL` y `historial_registros.autorId` no tiene llave. Si se borra de verdad a una persona, la bitácora la deja sin autor y la tabla conserva su id viejo (en la lista sale «#id»). Las copias y la consulta de comparación (7.3.1) lo saben y **no** duplican ese evento ni dan falsa alarma.
- **Falta:** «Deshacer» desde el historial (escribirá una fila con `revierteId`); retención de la tabla; limpieza opcional: quitar los filtros `action != 'EXP'` de `audit/audit.service.ts` y `activity-feed/activity-feed.service.ts` cuando ya no queden filas `EXP` en `audit_logs` (unos 90 días después de pasar a `activo`); Historial en Android e iOS para cotización, cliente, viático y gasto; reasignar actividad todavía no anota; los archivos `.sql` listos para `psql` de las dos copias (7.3.1).

### 7.3.1 Pasar el Historial a su tabla, y volver (sin desplegar)

**En una frase:** hoy el Historial vive en la bitácora y se borra a los 90 días; con `piloto.historial_tabla` pasa a su propia tabla, que no se borra. Cambiar de lado **no es solo mover un interruptor**: hay que copiar lo escrito a mano, con una copia de ida y otra de vuelta.

Las dos copias están en `common/expediente/copiar-historial.ts` (`copiarExpAHistorial` y `devolverHistorialAExp`, más `SQL_COPIA_IDA`, `SQL_COPIA_VUELTA`, `SQL_COMPARAR_OBSERVAR` y `SQL_DIAGNOSTICO_IDA`). **Solo copian, no borran nada, son idempotentes (la segunda vuelta da 0 filas) y nadie las llama sola**: ningún módulo, ruta, cron ni arranque importa ese archivo. Las corre una persona, a propósito y con el sí de Adam por separado, porque escriben en producción. Las dos reconocen como la misma fila a la de `audit_logs` y a la de la tabla cuando el autor se borró entre un paso y otro, así que ir y volver no duplica ni deja huérfanos.

**Pendiente (no existe todavía):** archivos `.sql` listos para correr con `psql`. Quien los programó propuso `scripts/copiar-historial-exp.sql` y `scripts/devolver-historial-exp.sql` (cada uno es la constante `SQL_COPIA_IDA` o `SQL_COPIA_VUELTA` envuelta en `BEGIN; … COMMIT;`), pero hoy **no están en el repo** (`apps/api/scripts/` no los tiene). Mientras no existan, quien corra una copia pega el texto de la constante dentro de esa transacción.

**Subir (apagado → observar → activo):**

1. `PUT /api/settings { "key": "piloto.historial_tabla", "value": "observar", "category": "piloto" }`. Esperar 1 minuto (caché de 30 s por contenedor). Desde aquí cada cambio y nota queda en los dos lados con la misma hora.
2. Dejar 48 h y comparar (consulta de abajo): las dos columnas deben dar 0. Revisar el log por `historial_registros no respondió`. Un número distinto de 0 es un aviso real (la tabla falló o alguien escribió con otro modo), no un efecto de borrar a una persona.
3. Correr la copia de ida (pasa a la tabla lo escrito antes de observar). Anotar cuántas filas copió.
4. `PUT … "value": "activo"`. Esperar 1 minuto.
5. A los 2 minutos, correr la copia de ida **otra vez** (cubre lo que cayó en `audit_logs` entre la copia y el cambio, y lo que haya caído ahí mientras la tabla estuvo caída). Debe dar 0 o muy pocas.

**Bajar (activo → observar o apagado):**

1. `PUT … "value": "observar"` (o `"apagado"`). Esperar 1 minuto.
2. Correr la copia de vuelta. A los 2 minutos, otra vez. Sin esto, lo escrito en `activo` no se ve en la pantalla (no se perdió: sigue en la tabla). Para volver a subir: el procedimiento de arriba completo.
3. Quitar las tablas (casi nunca): `deshacer.sql` del lote ya incluye una copia de vuelta, pero esa versión (y la de `devolver-historial.sql` y la de ida de `plan-de-uso.md`, sección 3; los tres están en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/`, fuera del repo) es anterior a la del código: **no lleva la huella de las notas con `Idempotency-Key`** y, si se borró a una persona entre una copia y otra, duplica ese evento. Con las tablas vacías, como hoy, no importa; antes de usarlas con datos reales hay que cambiar su bloque por `SQL_COPIA_VUELTA` (y mantenerlo idéntico en los dos archivos: la prueba `pruebas/probar-sql.sh` lo compara).

**Consultas de solo lectura** (`nxsql.sh`; las tres corrieron contra producción el 29-11: 0 filas; la tabla vacía pesa 24 kB):

```sql
-- Antes de la copia de ida: qué filas EXP NO se copian y por qué
SELECT count(*) total,
       count(*) FILTER (WHERE "companyId" IS NULL) sin_empresa,
       count(*) FILTER (WHERE changes->>'v' IS DISTINCT FROM '1') otra_version,
       count(*) FILTER (WHERE changes->>'clase' IS NULL OR changes->>'clase' NOT IN ('cambio','alta','comentario','sistema')) clase_desconocida
  FROM audit_logs WHERE action = 'EXP' AND source = 'expediente';

-- En observar: los dos lados deben coincidir. Reemplazar el instante por el momento en que se pasó a observar (hora UTC: la de México más 6 horas).
SELECT
 (SELECT count(*) FROM audit_logs a
   WHERE a.action = 'EXP' AND a.source = 'expediente' AND a."companyId" IS NOT NULL AND a.changes->>'v' = '1'
     AND a."createdAt" >= TIMESTAMP '2026-12-01 00:00:00'
     AND NOT EXISTS (SELECT 1 FROM historial_registros h
          WHERE h."companyId" = a."companyId" AND h.tipo = a."entityType" AND h."registroId" = a."entityId"
            AND h."createdAt" = a."createdAt" AND h.clase = a.changes->>'clase'
            AND (h."autorId" IS NOT DISTINCT FROM a."userId"
              OR (a."userId" IS NULL AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = h."autorId"))))) AS faltan_en_tabla,
 (SELECT count(*) FROM historial_registros h
   WHERE h."createdAt" >= TIMESTAMP '2026-12-01 00:00:00'
     AND NOT EXISTS (SELECT 1 FROM audit_logs a
          WHERE a.action = 'EXP' AND a.source = 'expediente'
            AND a."companyId" = h."companyId" AND a."entityType" = h.tipo AND a."entityId" = h."registroId"
            AND a."createdAt" = h."createdAt" AND a.changes->>'clase' = h.clase
            AND (h."autorId" IS NOT DISTINCT FROM a."userId"
              OR (a."userId" IS NULL AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = h."autorId"))))) AS sobran_en_tabla;

-- Tamaño y filas de la tabla
select count(*), pg_size_pretty(pg_total_relation_size('historial_registros')) from historial_registros;
```

**Pruebas:** `npx jest src/common/expediente` desde `apps/api` (sin base: dobles en memoria). Contra Postgres real: `NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nexara_molde npx jest --runInBand src/common/expediente/expediente.tabla.pg` (base molde con **todas** las migraciones, aplicada con `psql -1 -f` migración por migración; confirmar `show data_directory` antes de crear nada y elegir un puerto libre; se salta sin la variable y no corre en el CI).

**Rutas y tareas nuevas:** ninguna (no hay ruta, ni `@Cron`, ni renglón de matriz de URL; el contrato de `GET /api/expediente/:tipo/:id` y de `POST …/notas` no cambia).

### 7.4 Vigilante de reglas

- **Sirve para** revisar cada mañana cosas que **siempre** deben ser ciertas en los datos y contar cuántos registros las rompen. Ejemplos: folios repetidos, jornadas abiertas de antes de ayer, responsables dados de baja, pólizas que no cuadran, facturas con más pagado que total.
- **Código:** `common/vigilante/reglas-vigilante.ts` (11 reglas), `reglas-vigilante-2.ts` (32 reglas) y `vigilante-reglas.service.ts`. **43 reglas** en siete áreas: actividades, asistencia, ventas, personal, almacén, dinero y vehículos. Cada una es un `SELECT` de solo lectura (`esConsultaSegura` rechaza todo lo demás: `;`, comentarios, escrituras, `LIMIT` propio) que devuelve los `id` que la rompen. Corre una por una, con tope de 8 s en la base (`SET LOCAL statement_timeout`); cuenta hasta 50 registros rotos por regla (`hayMas` avisa si son más) y la respuesta enseña como máximo 10 ids de ejemplo por regla. Si una consulta falla, esa regla sale `sin_dato`.
- **Arreglo automático permitido a futuro** (marcadas `arregloSeguro`): **R3, R6, R11, R24, R35 y R36** (6 de 43). Hoy **nadie arregla nada**: es solo un campo informativo, y cada una pediría el sí de Adam antes de habilitarse.
- **Interruptores:** `piloto.vigilante_reglas` (observar) y `piloto.vigilante_hallazgos` (apagado; sin desplegar). Cron `vigilante:reglas` 07:40. **Uno depende del otro:** `VigilanteReglasService.resumen()` sale al inicio con `piloto.vigilante_reglas` en `apagado` y nunca llega a guardar hallazgos; así que `piloto.vigilante_hallazgos` en observar o activo no guarda ni cuenta nada mientras el de las reglas esté apagado, ni en el cron de las 07:40 ni en la ruta. Hoy no afecta (`piloto.vigilante_reglas` está en observar), pero quien lo apague a mano debe saberlo.
- **Hallazgos guardados (sin desplegar):** con `piloto.vigilante_hallazgos` en `activo`, cada revisión deja lo roto en la tabla `piloto_hallazgos` (sección 8): un renglón por regla y registro, que se abre, se suma, se cierra o se reabre (la tabla de 2.1 lo detalla). Código: `common/vigilante/hallazgos-vigilante.ts` (lógica pura: qué guardar y qué cerrar), `hallazgos-vigilante.service.ts` (SQL, interruptor, lista, descartar), `hallazgos-vigilante.controller.ts` y `hallazgos-vigilante.dto.ts` (las dos rutas de la sección 5), `con-tope.ts` y `es-de-plataforma.ts`. 33 de las 43 reglas piden además `"companyId"` en su consulta para guardar la empresa del hallazgo; las 10 que no (R14, R15, R16, R19, R23, R32 y R36 a R39) no tienen empresa en la misma tabla o hablan de personas, y su hallazgo queda sin empresa.
- **Cómo cierra y cómo NO cierra (la regla de oro):** cada consulta trae como máximo 51 filas (`MUESTRA_VIGILANTE + 1`). Un hallazgo abierto pasa a `resuelto` solo si su regla se leyó **completa** en esa revisión: la consulta no llegó al tope de 51, todas las filas traían un id entendible y la regla no mira una ventana de tiempo móvil. Una regla cortada por su tope, con filas ilegibles, que falló, que pasó los 8 s o que no era una consulta permitida (`sin_dato`) guarda lo que vio pero **no cierra nada**: no ver no es lo mismo que estar bien. Las reglas con más de 50 rotos van sumando renglones distintos revisión tras revisión (la consulta no tiene orden) y nada se cierra hasta que se lean enteras.
- **Reglas de ventana de tiempo (R13):** R13 solo mira las entradas de los últimos 60 días. Un registro roto que nadie corrige envejece, sale de esa ventana y deja de aparecer; eso **no** es estar arreglado, así que R13 guarda lo que ve pero nunca cierra por ausencia (la regla lleva `ventanaMovil: true` en `reglas-vigilante.ts`). Consecuencia: el hallazgo de R13 se queda `abierto` aunque ya no salga; en `GET /api/vigilante/reglas` puede verse la regla con `estado: cumple`, `rotos: 0` y `abiertos: 1`. Quien comprueba que el dato ya se corrigió lo cierra a mano con `POST /api/vigilante/hallazgos/:id/descartar` y una nota (por ejemplo «corregido en la jornada»); queda `descartado`, con quién y cuándo. Quien agregue una regla nueva que mire hacia atrás (`> now() - interval '…'`) debe declarar `ventanaMovil: true`; una prueba del catálogo lo exige para esa forma de escribirla (no detecta otras, como aritmética de fechas con enteros). Los márgenes de gracia (`< now() - interval '10 minutes'`) no son ventana: ahí el registro roto sigue saliendo mientras siga roto. Hoy R13 devuelve 0 filas en producción (consulta de solo lectura del 29-11, con la ventana de 60 días). Mejora futura, **no hecha**: volver a mirar por id los abiertos de una regla con ventana para cerrar solo los que de verdad se arreglaron.
- **Qué significa cada columna:** `veces` = cuántas revisiones lo han visto roto (la de las 07:40 y las que dispare quien abra `GET /api/vigilante/reglas` pasados 10 min, porque cada revisión nueva suma una). `primeraVezAt` se conserva al reabrir, así que `desde` (el más antiguo de los abiertos) cuenta desde la primera vez que se vio, no desde la última reapertura. `abiertos` cuenta todo lo abierto de la regla en la tabla (puede ser más que `rotos`, que es la muestra de esta revisión).
- **Si la tabla falla** (no existe, un candado, el tope de 5 s): se avisa **una** vez por racha en el log (`hallazgos: no se guardaron los hallazgos de esta revisión… (P2010/42P01): falta la tabla piloto_hallazgos`) y la revisión sigue como con el interruptor apagado. Vuelve a avisar solo si se cae otra vez después de haber funcionado. El log lleva un código, nunca el texto del error.
- **Cómo escribe:** una transacción con tope de 5 s (`SET LOCAL statement_timeout`) y un candado `pg_advisory_xact_lock(hashtext('piloto_hallazgos'))` para que dos procesos (API principal y relevo, cron y petición) se pongan en fila y no se traben. Cuatro pasos: reabrir lo resuelto que volvió a salir, abrir o sumar lo visto, cerrar lo abierto que ya no sale (solo de reglas completas y sin ventana) y contar lo abierto de cada regla. SQL crudo con el filtro de empresa quitado a propósito (los hallazgos cruzan empresas). Las horas se guardan en UTC aunque la sesión de Postgres esté en otra zona.
- **Líneas del log:** en observar, `hallazgos (observar, no escribe): guardaría N en M reglas rotas (…); reglas leídas completas: …; cortadas por su tope o con filas ilegibles, no cerrarían nada: …; sin dato, no cierran nada: …; con ventana de tiempo, no cierran por ausencia: N (R13)`. En activo, `hallazgos (activo): vistos … en … reglas rotas; nuevos …, reabiertos …, resueltos …; cortadas por su tope: …; sin dato: …; con ventana de tiempo (no cierran): …`.
- **Cómo se prende, paso a paso:** (0) comprobar que `piloto.vigilante_reglas` no esté apagado (hoy está en observar, de fábrica; con `GET /api/vigilante/reglas` el campo `modo` lo dice). (1) `PUT https://api.nexara.com.mx/api/settings` con `{ "key": "piloto.vigilante_hallazgos", "value": "observar", "category": "piloto" }` (sección 4: la petición la corre un super administrador). (2) Esperar 1 a 2 días y leer en `docker logs nexara-api` las líneas `hallazgos (observar, no escribe): guardaría N…`: deben coincidir con `GET /api/vigilante/reglas` (`rotas`). (3) Pasar a `"value": "activo"`. (4) Mirar `GET /api/vigilante/hallazgos?estado=abierto` y la línea `hallazgos (activo): vistos … nuevos … reabiertos … resueltos …`. Para apagarlo, sección 4 («Cómo se deshace»). Hoy producción tiene 5 reglas rotas con 1 registro cada una: R2, R3, R8 y R12 (medición del programador, confirmada por un verificador independiente que corrió las 43 consultas en solo lectura el 29-11) y R36 (el `User` 60: `isActive` en falso con `estadoRRHH` «Activo»; se comprobó en solo lectura el 29-11 por la tarde; R36 es una de las de `arregloSeguro`, pero hoy nadie arregla nada). Así que el primer `activo` debería guardar pocos renglones. Tras desplegar con el interruptor apagado, `select count(*) from piloto_hallazgos` debe seguir en 0.
- **Lo que no hace:** el vigilante **no** arregla nada ni avisa a nadie; no hay bandeja ni pantalla. No guarda cuántas reglas dieron «sin dato» (eso sigue en el log). Sin retención de las filas (menos de 1 MB al año).
- **Falta:** una bandeja «Por corregir» y avisos (hoy solo la lista de `GET /api/vigilante/hallazgos`); reglas fuera a propósito: R9 (índice único), R29 (llave única de la póliza), la parte de R32 que SQL no puede decidir, y la mejora de R38 para ciclos de jefes de 2 y 3 niveles. Para agregar una regla: una fila nueva, con su consulta probada antes con `nxsql.sh`. La tabla de checadas se llama `"Attendance"` (no `AttendanceRecord`), `service_clients` no tiene `deletedAt` y R10 casi dio falsos positivos por el turno de noche.

### 7.5 Reglas en aprendizaje

Tabla en la sección 3. Código: `common/reglas-nuevas/` (`reglas-nuevas.ts` puro: `REGLAS`, `modoEfectivo`, `decidirRegla`, `ventanaVencida`; `reglas-nuevas.service.ts`: servicio y ruta; `conteos-persistentes.ts` (sin desplegar): volcado, lectura y reintentos de la tabla `regla_nueva_conteos`, con topes de candado y de sentencia dentro de la base). Los conteos persistentes están hechos en código, sin desplegar, y nacerán apagados (`piloto.reglas_conteos`, sección 3). **Falta:** que el servicio escriba `reglas.<clave>.desde` y una pantalla.

### 7.6 Idempotencia (notas e interceptor general)

- **Sirve para** que una petición repetida (doble toque, cola sin conexión que reenvía, corte a media petición) no se haga dos veces. Las apps mandan la cabecera `Idempotency-Key` desde hace tiempo.
- **Hallazgo grave que ya existía:** el interceptor general (`common/idempotency/idempotency.interceptor.ts`) **no hacía nada en producción**: corría antes de `TenantInterceptor`, todavía sin `req.companyId`, y salía sin guardar. La tabla `idempotency_keys` tenía **0 filas** (comprobado el 29-11 por la mañana). El arreglo de abajo corre en producción desde las 13:19 del 29-11 (`c5e4f0062`), en observar; a las 15:00 la tabla seguía en 0 filas (era domingo: sin confirmar que ya guarde claves).
- **Arreglo (en producción desde `c5e4f0062`):**
  - **Notas del Historial:** `POST /api/expediente/:tipo/:id/notas` lee la cabecera. La misma persona con la misma clave para el mismo registro recibe la nota ya guardada, mismo 201, **sin límite de tiempo**. La clave debe tener de 8 a 120 caracteres seguros; si es inválida se ignora y rige la regla de 30 s. Se guarda su huella (`changes.claveEnvio`, 32 hex; con el Historial en su tabla, `campos._claveEnvio`: 7.3), nunca la clave, y no sale en el historial. Dos envíos simultáneos se turnan con `pg_advisory_xact_lock` (la prueba contra Postgres real, con dos conexiones, es `nota-clave-envio.pg.spec.ts`: diez envíos simultáneos con la misma clave deben dejar 1 sola nota; se salta sin base, no corre en el CI y no se repitió al corregir esta guía. Una cifra anterior de esta guía, «30 envíos simultáneos dan 1 fila con candado y de 11 a 30 sin él», no tiene fuente en el repo ni en el RELEVO: la comparación sin candado no está escrita en ninguna prueba y no se da por hecha). No cubre dos notas iguales con claves distintas al mismo instante, ni los envíos sin clave.
  - **Interceptor general** con `piloto.idempotencia` (sin fila = observar): cubre POST, PUT, PATCH y DELETE. Resuelve su propia empresa con `CompanyService.resolveForUser`; en portales, rutas sin sesión o ante cualquier duda no hace nada. Reclama la clave con `INSERT … ON CONFLICT DO NOTHING` sobre el índice único que ya existía. La clave se guarda como `u<id>:<sha256>` (con una llave de API, como `k<id de la llave>:…` y sin persona): una clave de una persona nunca devuelve la respuesta de otra ni de otra empresa. Solo guarda respuestas 2xx; una respuesta vive 24 h; «en curso» vive 120 s. En `activo`, la segunda petición simultánea espera hasta 4 s; si no termina, **425** con `Retry-After` (no 409: las apps descartan el 409 como definitivo). Una clave reutilizada con otros datos da 409 **solo con `piloto.idempotencia` en `activo`**; en `observar` (la posición de fábrica) solo se cuenta (`cuerposDistintos`) y la petición pasa.
  - **No cubre:** rutas de sesión, contraseñas, portales, webhooks, `integra/hik`, `/health`; archivos (`multipart`); cuerpos de más de 1 MB; respuestas de más de 100,000 caracteres o que traen llaves de secreto; las notas del Historial (tienen su propia clave).
- **Apps:** Android e iOS mandan una `Idempotency-Key` por nota, la guardan con la nota encolada y la repiten en cada reenvío (el código está en el repo desde `c5e4f0062`; las apps no están publicadas).
- **Falta:** observar unos días con `piloto.idempotencia` en observar (`responseBody.repeticiones` en la fila de `idempotency_keys`) antes de activar. Antes de activar hay que resolver además que las apps solo mandan `Idempotency-Key` al reenviar desde la cola y que la checada cambia de cuerpo al encolarse (con la clave reutilizada y otro cuerpo, `activo` da 409). El doble toque **simultáneo** de evidencias tampoco se cubre.

### 7.7 Edición simultánea

- **Sirve para** que quien guarda segundo no pise sin aviso lo de quien guardó primero.
- **Contrato (fijo):** el cuerpo de la edición acepta el campo opcional `versionEsperada` = el `updatedAt` del registro tal como lo cargó quien edita (texto ISO). Sin el campo (apps viejas) no se comprueba nada. Con el campo y otro `updatedAt` hay **choque**, y lo decide la regla `edicion_simultanea`: en aprendizaje solo cuenta y la edición sigue; **activa**: responde **409** `{ statusCode, codigo: 'EDICION_SIMULTANEA', code, errorCode, message, actual: { updatedAt, cambiadoPor: { id, nombre } | null } }` y no escribe nada. Con la regla activa, la escritura además lleva el `updatedAt` leído en su `where`, así que no se pisa ni entre la lectura y la escritura. `versionEsperada` nunca se guarda.
- **Por qué hay un filtro por ruta:** el filtro global de errores solo deja pasar `statusCode`, `errorCode`, `code`, `message`, `suggestions`, `timestamp` y `path`; `actual` se perdería. Por eso cada ruta lleva `@UseFilters(FiltroEdicionSimultanea)`.
- **Código:** API `common/edicion-simultanea/` (`edicion-simultanea.ts`, `filtro-edicion-simultanea.ts`, `version-esperada.ts` con el decorador `@VersionEsperada()`); web `lib/edicion-simultanea.ts` y `proyectos/_componentes/AvisoEdicionSimultanea.tsx` («Ver lo nuevo» / «Guardar de todos modos»).
- **Qué rutas la aceptan (todas en producción desde `c5e4f0062`):** `PATCH /api/proyectos/:id`, `PUT /api/cotizaciones/:id`, `PATCH /api/vehicles/inventory/:id`, `PATCH /api/activities/:id` y `PUT /api/vehicles/ficha/:id`. Hoy la regla está en aprendizaje (de fábrica): solo cuenta, y el 409 aparece únicamente cuando Adam la sube a activa.
- **Qué pantallas la mandan:** el proyecto (cabecera y ficha), el vehículo (`erp/vehiculos/nuevo`, en edición) y el editor de cotización (autoguardado, encadena la versión de cada guardado propio y se detiene ante el 409). Todas están en la web de producción.
- **Qué queda inerte, y por qué:**
  - **Actividades:** la tabla `Activity` **no tiene columna `updatedAt`**, así que `GET /api/activities/:id` no trae versión, la web no manda nada y la guardia no actúa. El cableado de la API y de la web está hecho; se enciende solo cuando exista la columna (migración: pide OK de Adam, sección 10) y `SELECT_ACTIVIDAD_ANTES` pida `updatedAt`.
  - **Android:** la app no edita la cabecera del proyecto (solo llama `PATCH proyectos/{id}/estado`, que no acepta versión), así que no aplica.
  - **iOS:** sin confirmar.
- **Precaución antes de activar (ya resuelta):** el cron `cotizaciones:seguimiento` (10:00, lunes a sábado) movía el `updatedAt` de los borradores sin que una persona los tocara, y el editor lo habría tomado por choque. Ya lo corrige `seguimiento-cotizacion.service.ts` (conserva el `updatedAt`), en producción desde las 13:19 del 29-11. Aun así, la regla se sube a activa solo después de leer sus conteos.
- **Falta:** columna `Activity.updatedAt`; probar en navegador y en teléfono (nada se vio fuera de pruebas).

### 7.8 Escalación de aprobaciones

- **Estado:** en producción desde las 13:19 del 29-11, en observar (de fábrica): calcula y deja el resumen y **no avisa a nadie**. A las 15:00 había 0 avisos de Piloto (`notifications` con `entityType` `esc:%`).
- **Sirve para** que lo que espera el sí de alguien no se quede días sin que nadie se entere. Cuenta solo horas de jornada (por omisión 10:00 a 18:00, lunes a viernes, sin festivos): una solicitud del viernes a las 17:00 lleva 1 h el lunes a las 10:00. **Nivel 1:** al pasar `horas_aviso` (8) se avisa a quien debe decidir. **Nivel 2:** al pasar `horas_superior` (24) se avisa a su primer jefe activo.
- **Diez fuentes** (`common/escalacion/escalacion.ts`, `FUENTES`): avisan **evidencias**, **viáticos**, **firmas de flujo**, **cambios de personal y permisos**, **herramientas** y **bajas** (las bajas solo hasta nivel 1: son confidenciales). Solo se **cuentan** (nunca avisan): **gastos**, **horas extra**, **multas** y **pagos**.
- **Nunca aprueba ni rechaza nada y nunca avisa a un cliente.** Lo que ya tiene su propio aviso no se duplica (salvo `repetir_propias`). Un ciclo de jefes (A→B→A) se corta y queda la alerta `ciclo`.
- **Código:** `common/escalacion/` (`escalacion.ts` núcleo puro, `fuentes-escalacion.ts` lectura de cada módulo, `escalacion.service.ts` cron y ruta). Los avisos usan categoría `approval-escalacion`, tipo `WORKFLOW_ESCALATION` y `entityType` `esc:<fuente>:n<nivel>`. El «ya se avisó» se busca en `notifications`; si la persona **borra** el aviso se vuelve a mandar, y dos procesos corriendo la tarea al mismo segundo podrían duplicarlo. Si no se puede revisar lo ya avisado, no se manda nada.
- **Interruptor:** `piloto.escalacion` (observar) y las 6 claves `piloto.escalacion.*`. Cron `aprobaciones:escalacion`.
- **Falta / hallazgo para Adam:** los **16 pasos sembrados del motor de flujos no tienen aprobador por persona ni por rol**: nadie podría decidirlos. Hoy hay 0 firmas esperando.

### 7.9 Reporte de uso de la IA

- **Sirve para** que dirección se entere de un uso raro de la IA (bucles, llaves rechazadas, presupuesto agotado) sin que nadie corra nada en su computadora.
- **Código:** `ai/uso/reporte-uso-ia.service.ts`. Cron `ia:reporte-uso` a las 08:15. Pide a la puerta de IA `GET <CLAUDE_BASE_URL>/resumen-diario?dia=<ayer>` con el token `pia_nexara_…` que ya usa la IA (nunca manda una llave que no empiece con `pia_`), y si hay alertas en rojo deja una tarjeta (categoría `ia-uso`, una por persona y día) con push a CEO y directores. Lado de la puerta: `C:/dev/apps/PUERTA-IA-app` (`GET /resumen-diario`, publicado el 28-11). Si la puerta no responde, el cron anota `puerta_no_responde` y sigue.
- **Interruptor:** `piloto.ia.reporte_uso` (activo de fábrica, por pedido de Adam del 28-11). El 29-11 08:15 dejó 3 tarjetas.
- **Falta:** el libro de uso en base (`ia_uso_diario`, `ia_topes_funcion`: esperan visto bueno de Adam).

### 7.10 Relleno de la complejidad sugerida

- **Sirve para** completar la «complejidad sugerida» de las actividades que se crearon del 23 al 28-11 con la IA caída (ids 713 a 840, 128 actividades). Lo único que escribe es `complejidadSugerida`, y solo donde está vacía. **Nunca** toca complejidad, tiempos, fechas ni estatus.
- **Código:** `ai/complejidad/relleno-complejidad.service.ts`; ruta `POST /api/ai/complejidad/relleno` (sección 5). Se detiene en la primera `ia_no_disponible`, pausa 700 ms entre llamadas, una corrida a la vez (409). Se usa por tandas con cursor: repetir el mismo cuerpo con `despuesDeId: <ultimoId>` hasta que `porIntentar` sea 0.
- **Interruptor:** `ia.relleno_complejidad.modo` (observar). No corre solo.
- **Empresa y cuerpo de una corrida real:** solo ve las actividades de la **empresa activa** de quien llama (filtra por su `companyId`). Las 128 (ids 713 a 840) son todas de la empresa 1 (comprobado en solo lectura el 29-11), así que quien la corra debe tener la empresa 1 como activa o mandar `X-Company-Id: 1`. Una corrida real es: primero la fila `ia.relleno_complejidad.modo` = `activo` (sección 4) y luego `POST /api/ai/complejidad/relleno` con `{ "desdeId": 713, "hastaId": 840, "aplicar": true }`. Sin `aplicar: true` (o en `observar`) solo cuenta y no gasta IA. Quien la corre debe ser una de las cuentas de dirección general o desarrollo (sección 5).
- **Falta:** **correrlo**. Al 29-11, las 128 siguen en 0 con sugerencia (consulta de solo lectura). Cuesta unos 0.013 USD. Pide el sí de Adam; antes verificar con `GET /api/ai/salud` que la IA responde.

### 7.11 Aviso antes del cierre de jornada

- **Sirve para** que nadie descubra a las 18:00 que sus actividades quedarán «No cumplida». Una vez por persona y día avisa, 30 min antes de su salida, cuáles son.
- **Código:** `activities/por-cerrar.ts` (`buscarPorCerrar`, la misma consulta que usa el cierre y `riesgoDeSalida`), `recordatorio-cierre.ts` (puro) y `recordatorio-cierre.service.ts`. Reclamo atómico en `user_preferences` (`recordatorio_cierre` = AAAA-MM-DD). Solo a la persona (ni al jefe ni al cliente). No toca asistencia, minutos ni estatus.
- **Interruptor:** la regla `recordatorio_cierre` (aprendizaje: solo cuenta a cuántas personas les habría avisado). Apagada: ni una consulta.
- **Falta:** el cron corre cada 5 min de 15:00 a 19:55 y avisa en la media hora previa a la salida (la hora de salida incluida), así que alcanza a quien sale entre las 15:00 y las 20:25; quien sale antes (sábado de medio día, turno de mañana) o después no lo recibe. El horario se lee de `user.horario` y no de las plantillas ni del horario por día: **revisarlo antes de activar**.

### 7.12 Programar actividades de un proyecto por día

- **Sirve para** crear de una vez las actividades de las etapas de un proyecto. Estaba roto desde el 20-11: mandaba el periodo entero y la API respondía 422 a cualquier etapa de más de un día.
- **Código:** API `projects/proyecto-programacion-dias.ts` (puro) y `proyecto-programacion.service.ts`; ruta `POST /api/proyectos/:id/programar-actividades`. Crea **una actividad por día de trabajo** (lunes a viernes; título «… · día i de n»; serie `proy-<id>-e<hito>[-s<sitio>]`; 420 min fijos), omite los días ya cubiertos, sigue si un día falla (`fallidas` en la respuesta) y manda **un** aviso por persona. Tope de 200 por vez, contado por día. Web: `erp/proyectos/_componentes/ProgramarActividades.tsx`.
- **Sin interruptor** (es una corrección). **Falta:** no se probó contra Postgres real; antes de usarlo en producción, probar con un proyecto de la empresa Demo. Los festivos no se tratan.

### 7.13 Aislamiento entre empresas

- **Qué es:** el middleware de Prisma filtra por empresa solo los modelos de `common/tenant/tenant-models.ts` (`TENANT_SCOPED_MODELS`). Las **59 tablas** con `companyId` que no están ahí (58 antes de agregar `PilotoHallazgo`) viven en `common/tenant/modelos-fuera-de-alcance.ts`, cada una con su clase y su nota: `GLOBAL` (de la plataforma), `POR_PADRE` (solo se llega por un padre ya filtrado), `FILTRA_A_MANO` (toda consulta lleva `companyId`) o `FUGA` (hay una consulta alcanzable desde otra empresa).
- **Estado:** en `c5e4f0062` (ya en producción) quedan **0 FUGAS** (tope `FUGAS_MAXIMAS = 0`): 5 GLOBAL (una es `PilotoHallazgo`), 18 POR_PADRE, 36 FILTRA_A_MANO (conteo hecho sobre el archivo el 29-11). En `472d15552` quedaban 12. Las cerradas: H1 y H2 (Integra y NOC), H3 (reglas comerciales), H4 (sumar, reasignar o pedir apoyo a gente de otra empresa), H5 (banderas de laboratorio), N1 (defensa de las claves de plataforma) y N2 (el filtro «empresa si no es nula»). La del NOC era **viva** con los datos de demostración. Detalle por fuga en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/tablas-empresa-2026-11-29.md`.
- **Cómo agregar una tabla con `companyId`:** (1) si sus consultas deben filtrarse solas, agregarla a `TENANT_SCOPED_MODELS`; si no, agregarla a `MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE` con su clase y una nota que diga por qué es segura. La prueba `modelos-fuera-de-alcance.spec.ts` lee `schema.prisma` y **falla** si una tabla con `companyId` no está en uno de los dos lugares, si la lista tiene sobrantes o si las FUGA pasan del tope. No hay estado «pendiente». (2) Meter una tabla al filtro automático cambia lo que devuelven sus consultas: hacerlo de una en una y con prueba. (3) Una tabla de mucho volumen que escriba Piloto debe sumarse a una de dos listas de `prisma/prisma.service.ts`, según lo que se quiera evitar: `AUDIT_EXCLUDED` solo evita la fila en `audit_logs` (esos modelos **siguen avisando** `entity:updated` por tiempo real a toda la empresa, porque las apps se refrescan con ellos); `PILOTO_SIN_AUDITORIA_NI_AVISO` evita las dos cosas, y es la que usan las tres tablas propias de Piloto (sección 8). Si no se agrega a ninguna, cada escritura deja una fila en `audit_logs` y difunde `entity:updated`. (4) Las consultas de crons y servicios sin petición **no se acotan solas**: pasar el `companyId` a mano (`companyWhere`) o usar `withTenantBypassAsync` a propósito (trampa 1 de la sección 11).

### 7.14 Otras piezas ya construidas

| Pieza | Qué es | Dónde | Interruptor |
|---|---|---|---|
| Interruptor único | El lector de `system_settings` de todo Piloto, más `destinatarios.ts` (a quién avisar: `direccionReal` = CEO, Director Administrativo y Director de Operaciones de UNA empresa) y `base-desechable.ts` (pruebas contra Postgres desechable con `NEXARA_PRUEBAS_URL`) | `common/piloto/` | — |
| Pulso | Latido de las 66 tareas programadas (las 66 en producción), vigilante, `GET /api/pulso/tareas`, fallos de la cola | `pulso/`, `common/cron/` | `pulso.vigilante`, `PULSO_LATIDO=0` |
| Compuerta de IA | Corte de circuito: 3 fallos seguidos de llave, token, proyecto o presupuesto abren la caída; una sonda de 16 tokens la cierra. Tarjeta a desarrollo cuando cae y cuando vuelve; `GET /api/ai/salud`; frase en español sencillo cuando la IA no está | `ai/claude/compuerta-ia.ts`, `guardia-ia.service.ts`, `ai/salud/` | `ia.compuerta.modo`, `ia.aviso_direccion.modo` |
| «Deshacer» | Aviso de 5 s con «Deshacer» al asignar actividades y pedir o asignar viáticos; la API acepta 15 s a quien lo hizo y después solo a un superior; los avisos esperan 7 s | `deshacer/`; web `components/AvisoDeshacer.tsx`; Android y iOS | `DESHACER_AVISO_MS` |
| Versión visible | `version` y `construidoAt` en `/api/health/live`; `version.json` en la web | `common/version.ts` | — |
| «Mis actividades» rápido | La consulta pide solo lo que se muestra | `me/lo-que-se-muestra.ts` | — |
| Asistencia: cierre exacto de la jornada y turno de noche | La jornada se cierra con `updateMany({ where: { id, isOpen: true } })` (`cerrarJornadaUnaVez`): la petición que pierde no suma minutos. `reconcileOpenDay` solo ve salidas con hora hasta «ahora» (una salida con hora futura ya no cierra ni bloquea nada) y ya no acota la salida al día de calendario (en turno de noche, un segundo toque reabría la jornada y sumaba otra vez). Al reabrir una jornada pone `totalMinutes` en 0 y no la reabre si ya tiene una salida con su `workDate`. La salida de la mañana de un turno de noche ya no cuenta como salida de la entrada de hoy. `recalcularJornada` ve el turno de noche (corregir una checada, registrar por jefe y deshacer llegan a los minutos). `corregirChecada` rechaza una hora futura (400; un minuto de margen). Con **una** salida normal y la jornada abierta nada cambia al minuto (3,804 historias idénticas a `472d15552` sobre 17,500, contra Postgres real: medición del programador) | `attendance/attendance.service.ts` (`cerrarJornadaUnaVez`, `reconcileOpenDay`, `salidaDeLaJornada`, `recalcularJornada`, `corregirChecada`); pruebas `jornada-cierre-exacto.spec.ts` (doble en memoria) y `jornada-cierre-exacto.base.spec.ts` (Postgres real) | Ninguno (es una corrección; en producción desde `c5e4f0062`) |
| Empresa de cada petición (`TenantInterceptor`) | Con sesión (una persona, un portal de cliente o de sucursal, o una llave de API), cualquier error al resolver la empresa (la base, una empresa que no existe, una cabecera imposible) **rechaza la petición**; antes seguía con empresa nula y varias consultas abrían todas las empresas. Sin sesión (health, login, webhooks, sitio público) sigue igual, sin empresa, y deja una línea en el log como mucho por minuto (nombre y código del error, nunca su texto). Una persona con `X-Company-Id` numérico que no puede ser una empresa (decimal, negativo, mayor que 2,147,483,647; el 0 se ignora) recibe 403 «No tienes acceso a esta empresa»; un valor que no es número se ignora y rige su empresa principal. En portales manda la empresa del token firmado y la cabecera no cuenta. Las rutas `@Sse` (`integra/events/stream`, `integra/push/stream`) nunca entregaron eventos (esperaban un flujo que no termina); ya los entregan dentro del contexto de empresa y cancelan al irse el cliente (nadie las usa todavía); si la empresa no se puede resolver, el cliente recibe HTTP 200 y un evento `event: error` con el mensaje del 403 o 404, o un «Internal Server Error» genérico, nunca el texto interno | `common/tenant/tenant.interceptor.ts`; pruebas `tenant.interceptor.errores.spec.ts` y `tenant.interceptor.flujo.spec.ts` | Ninguno (es una corrección; en producción desde `c5e4f0062`) |

**Cambios que la gente nota aunque todos los interruptores estén apagados** (son correcciones, no tienen interruptor; todos en producción desde las 13:19 del 29-11, `c5e4f0062`):

- **Autorizar o pagar a la vez el mismo viático o gasto.** Antes, dos personas podían escribir dos veces; ahora la segunda recibe «Este viático (o gasto) ya fue actualizado por otra solicitud», y pagar un gasto que ya se pagó responde con el gasto ya pagado. Está en `expenses/expenses.service.ts` y `viaticos/viaticos.service.ts` (en viáticos, tres de esos candados ya estaban en producción y el nuevo cubre «marcar pagado»; en gastos es nuevo).
- **Asistencia** (fila de arriba): la petición que pierde la carrera ya no suma minutos; una salida con hora futura ya no bloquea a la persona; corregir una hora futura da 400; en turno de noche, corregir, registrar por jefe o deshacer ya llegan a los minutos.
- **Empresa de cada petición** (fila de arriba): si la base de empresas falla, la petición con sesión falla en vez de abrir los datos de todas.
- **NOC y otras fugas cerradas** (7.13): cada empresa ve solo lo suyo; el NOC de la empresa 1 ya no muestra los 47 equipos de la empresa demo y queda vacío. Sumar al equipo, reasignar o pedir apoyo a alguien de otra empresa da 404 sin nombre ni correo. `FeatureFlag` y tres claves de `SystemSetting` (`audit.retencion_dias`, `visibilidad.compartimentada`, `vehiculos.captura_guiada`) solo las cambia un super administrador.
- **Cotizaciones en seguimiento:** el cron `cotizaciones:seguimiento` ya no mueve el `updatedAt` de los borradores; importa para la edición simultánea (7.7).

---

## 8. Tablas propias de Piloto

**En palabras simples:** Piloto guardaba sus cosas en lugares prestados (la bitácora, que borra a los 90 días, y la memoria, que se vacía en cada despliegue). El 29-11 Adam aprobó el **bloque A**: tres tablas nuevas, vacías, que solo se agregan a la base y no tocan nada de lo que ya existía. La migración `20261129190500_piloto_tablas_bloque_a` se aplicó en producción el 29-11 a las 19:22 UTC (13:22 en México), junto con el despliegue de `c5e4f0062`; antes se hizo un volcado de seguridad de la base en el servidor. Comprobado a las 15:00 con consultas de solo lectura: la migración figura terminada en `_prisma_migrations` y las tres tablas existen, **con 0 filas**. **El código que las usa está hecho, pero sin desplegar y apagado de fábrica**: mientras no se prenda cada interruptor, las tablas siguen vacías y nada cambia.

| Tabla (modelo) | Qué guarda | Interruptor (de fábrica) | Código (sin desplegar) | Peso estimado por año |
|---|---|---|---|---|
| `historial_registros` (`HistorialRegistro`) | El Historial de cada registro: quién cambió qué y cuándo, con antes y después, y las notas de la gente. Hoy vive en `audit_logs` y se borra a los 90 días; aquí no se borraría. Una fila por cambio o nota. | `piloto.historial_tabla` (apagado) | `common/expediente/` (7.3 y 7.3.1) | 6 a 19 MB |
| `piloto_hallazgos` (`PilotoHallazgo`) | Un renglón por cada cosa rota que ve el vigilante de reglas: desde cuándo, cuántas veces, si ya se arregló o si alguien la descartó. Es de la plataforma (cruza empresas). | `piloto.vigilante_hallazgos` (apagado) | `common/vigilante/` (7.4) | menos de 1 MB |
| `regla_nueva_conteos` (`ReglaNuevaConteo`) | Cuántas veces cada regla en aprendizaje se evaluó, chocó y actuó, por empresa y por día de México (empresa 0 = el intento no traía empresa). | `piloto.reglas_conteos` (apagado) | `common/reglas-nuevas/conteos-persistentes.ts` (sección 3) | 0.5 a 2 MB |

Los pesos son estimaciones del diseño del lote (la base entera pesaba 1,950 MB: esto es menos del 2 %). Las tres tablas vacías pesan hoy 24, 24 y 16 kB.

**Cómo están hechas:**

- **Sin llaves foráneas** a propósito (no tocan ni bloquean `company_profile` ni `"User"`): por eso el código y las copias del Historial toleran una empresa o un autor que ya no existe.
- **Empresa:** `HistorialRegistro` y `ReglaNuevaConteo` entran al filtro automático por empresa (`common/tenant/tenant-models.ts`); `PilotoHallazgo` es de plataforma (`modelos-fuera-de-alcance.ts`, clase `GLOBAL`).
- **Fuera de la bitácora y del tiempo real:** las tres están en `PILOTO_SIN_AUDITORIA_NI_AVISO` (`prisma/prisma.service.ts`): escribirlas no deja filas en `audit_logs` ni difunde `entity:updated`. Los hallazgos y los conteos se escriben además con SQL crudo, que no pasa por el middleware de Prisma.
- **Índices:** `historial_registros` por (`companyId`, `tipo`, `registroId`, `createdAt`); `piloto_hallazgos` único por (`reglaId`, `registroId`) y por (`estado`, `reglaId`); `regla_nueva_conteos` único por (`companyId`, `clave`, `dia`).
- **Cada interruptor nace apagado** y, apagado, el sistema se porta como antes de la migración. Prenderlos pasa primero por observar (sección 2.1) y lo decide Adam.

### Cómo se deshace

Hay dos vueltas atrás y no son iguales:

- **Apagar el interruptor** (lo normal): el sistema se porta como antes y la tabla queda sin uso (sección 4, «Cómo se deshace»). **El Historial es la excepción:** si estuvo en `activo`, antes de dar por buena la vuelta hay que correr la copia de vuelta (7.3.1).
- **Quitar las tablas** (casi nunca; borrar una tabla borra sus filas, y solo el Historial no se puede volver a calcular). Los SQL del lote están **fuera del repo**, en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/`:
  - `deshacer.sql`: paso 1 (a mano) apagar los interruptores y esperar un minuto (**no** usar el botón rojo `reglas.todas.apagadas`: apagaría todas las reglas en aprendizaje, no solo este lote); paso 2 (a mano) respaldar `historial_registros` a un CSV fuera del repo; paso 3 devolver el historial a `audit_logs`; paso 4 `DROP TABLE IF EXISTS` en orden inverso (incluye las dos tablas del bloque B, que no existen: no estorba); paso 5, solo si se quita la carpeta de la migración del repo, olvidar la migración en `_prisma_migrations` (con la carpeta todavía en el repo, la volvería a aplicar en el siguiente despliegue; el nombre real es `20261129190500_piloto_tablas_bloque_a`, y el archivo dice `<AAAAMMDDHHMMSS>_piloto_tablas`). Se puede correr dos veces.
  - `devolver-historial.sql`: la misma copia de vuelta del Historial, **sin** borrar ninguna tabla. No duplica nada y se corre dos veces (la segunda a los dos minutos).
  - **Aviso:** la copia de vuelta de estos dos archivos es una versión anterior a la del código (`copiar-historial.ts`): no lleva la huella de las notas con `Idempotency-Key` y, si se borró a una persona entre una copia y otra, duplica ese evento. Con las tablas vacías no importa; antes de usarlos con datos reales hay que cambiar su bloque por `SQL_COPIA_VUELTA` (7.3.1, «Bajar», paso 3).
- **Vuelta atrás de código:** al 29-11 (13:25) las imágenes `nexara-api:prev` y `nexara-web:prev` del servidor eran las de `a20852fbc`; las tablas vacías no estorban a esa versión. Un despliegue posterior cambia `:prev`.

### Bloque B: NO está aprobado

Dos tablas más, diseñadas y probadas en el lote pero **sin aprobar**, sin migración en el repo, sin modelo de Prisma y sin código: `pendientes_registro` (un pendiente sobre cualquier registro, con responsable —persona o rol— y fecha límite; para que las reglas dejen «haz esto antes del viernes» en vez de solo avisar) y `eventos_salida` (una bandeja de salida: el evento se guarda antes de entregarse, para que no se pierda si la API se cae a la mitad; **cambia cómo se entregan los eventos**, riesgo medio, se borraría a los 14 días). Sus interruptores (`piloto.pendientes`, `piloto.eventos_salida`) tampoco existen. El lote recomienda aprobarlas **después**, cuando se construya su código (sección 10.1). Cualquier tabla nueva pide el sí de Adam (sección 9).

---

## 9. Lista roja

### Lo que Piloto nunca hace solo

| Cosa | Cómo está cerrado |
|---|---|
| **Pagos y nómina** | Los tipos `Viatico`, `Expense`, `EmployeePayment` y `User` son `rojo: true` en `common/registros/tipos-registro.ts`: ningún motor automático (reglas, IA) puede escribir en ellos (`permiteEscrituraAutomatica`). La escalación solo **cuenta** gastos, horas extra, multas y pagos (`avisa: false`). |
| **Minutos de asistencia** | Piloto no suma ni resta minutos. Lo único que tocó fueron correcciones de errores (evitar la doble suma y el turno de noche: 7.14). Las reglas R11 y R12 del vigilante solo detectan. |
| **CFDI** | Ningún código de Piloto timbra ni cancela. Los agentes nunca timbran CFDI reales. |
| **Bajas** | La escalación de bajas llega solo a quien ya las decide y no sube más (`maxNivel: 1`). El vigilante solo detecta (R36, R39). |
| **Mensajes a clientes** | La escalación nunca avisa a un cliente. Nada de Piloto le escribe a un cliente. |
| **Aprobar o rechazar** | La escalación y el vigilante nunca aprueban ni rechazan. |
| **Corregir datos** | El vigilante solo lee los datos del negocio (`SELECT`); lo único que escribe es su propia tabla de hallazgos (`piloto_hallazgos`, sin desplegar, apagada de fábrica). «Arreglo seguro» es solo una marca informativa. |
| **Vigilar personas** | Se vigilan cosas, no personas (hasta revisar el aviso de privacidad). La caja negra cuenta personas distintas, nunca quién. |

### Lo que siempre pide el sí de Adam

- **Migraciones y tablas nuevas** (toda migración en `main` se aplica en el siguiente despliegue de cualquier sesión: no subirla a `main` antes del sí). El bloque A ya lo aprobó Adam (sección 8); el bloque B no.
- **Correr las copias del Historial** (ida y vuelta, 7.3.1): escriben en producción y cada una pide su sí por separado.
- **Borrar datos de producción** (por ejemplo, el ruido de `audit_logs` e `integra_push_events`; con respaldo). Esto incluye `POST /api/audit/purge` (purga manual de la bitácora, que no se recupera), bajar `audit.retencion_dias` y poner `INTEGRA_DETECCION_DIAS`.
- **Publicar las apps** en App Store o Google Play.
- **Mover equipos de Integra:** el script `apps/api/scripts/integra-recablear-equipos.cjs` **puede escribir en los 16 equipos físicos**, no se ha corrido y pide OK expreso y alguien presente. Por omisión **no escribe**: es una simulación de solo lectura que dice qué equipos cambiarían; para escribir hacen falta las dos banderas juntas `--escribir --ok-de-adam`. Su pareja de lectura es `integra-leer-equipos.cjs`.
- **Desplegar con migraciones.**
- **Subir una regla de aprendizaje a activa**, o un interruptor a `activo`. Subir de nivel lo decide Adam, nunca sola la máquina.
- Ninguna foto de clientes va a la IA sin permiso.

---

## 10. Lo que espera decisión de Adam y deudas conocidas

### 10.1 Decisiones de Adam hoy

**Ya decidido hoy (29-11):** Adam dio el sí al **bloque A** de tablas nuevas a las 12:18 («Sí, continúa. Tienes mi ok») y la migración ya está aplicada en producción (sección 8). El historial de decisiones anteriores está en el RELEVO.

| Decisión | Referencia |
|---|---|
| **Revisar y desplegar el código de las tablas propias** (hoy sin commit y sin migración nueva: las tablas ya existen). Todo nace apagado. Después, **prender los tres interruptores uno por uno**, cada uno con sus cifras: `piloto.vigilante_hallazgos` (observar 1 a 2 días y luego activo: 7.4), `piloto.reglas_conteos` (activo; escribir el mismo día `reglas.<clave>.desde`: sección 3) y `piloto.historial_tabla` (observar 48 h, comparar, copia de ida, activo y copia otra vez: 7.3.1; es el único que pide copiar a mano y cada copia pide su sí). Orden sugerido por el programador: hallazgos y conteos primero (solo escriben su propia tabla). | Secciones 2.1, 3, 7.3.1, 7.4, 8 |
| **Tablas nuevas, bloque B** (recomendado después, cuando se construya su código; **no aprobado**): `pendientes_registro`, `eventos_salida` (bandeja de salida; cambia cómo se entregan los eventos). | Sección 8; `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/LOTE.md` |
| ¿El historial se guarda sin fecha de borrado? Se propuso que sí y revisarlo a las 500 mil filas; el código lo hace así. Adam no lo contestó por separado (sin confirmar). | LOTE.md, pregunta 3 |
| **Columna `Activity.updatedAt`** (enciende la edición simultánea de actividades; es una migración). | `apps/api/prisma/schema.prisma` (`model Activity`); informe `olas-2-4-construccion-2026-11-29.json` |
| **Tablas ya diseñadas que siguen esperando:** Pulso (`tareas_estado`, `tareas_corridas`, `cola_fallos`, `despliegues`) y libro de IA (`ia_uso_diario`, `ia_topes_funcion`). Si se aprueban el mismo día, una migración por tema. | LOTE.md, «Lo que ya estaba diseñado» |
| **Activar reglas** después de leer sus conteos (con `piloto.reglas_conteos` prendido —sin desplegar—, para que los días se sumen entre despliegues): `idempotencia_*`, `recordatorio_cierre` (revisar antes el horario por día) y `edicion_simultanea` (la corrección del cron de cotizaciones ya está en producción; falta leer los conteos). | Sección 3 |
| **Encender interruptores** después de leer sus cifras: `pulso.vigilante` (observar), `ia.aviso_direccion.modo` (observar y confirmar que la empresa predeterminada de gerencia es la correcta), `salud.<id>.exigido`, `piloto.escalacion` (hoy en observar desde las 13:19: mirar `GET /api/escalacion/resumen` antes de pasarlo a activo), `piloto.idempotencia` (hoy en observar; antes de activar, resolver lo de las apps y la checada de 7.6) y `piloto.expediente.acceso_dinero`. | Sección 2 |
| **La jornada 123** (`AttendanceDay` 123, usuario 58, 12-10-2026): está cerrada con 316 minutos y sin ninguna checada de salida (consulta de las 15:00). Corregirla es decisión de Adam o de RH; nadie la ha tocado. | 7.14; RELEVO 29-11 |
| **Publicar las apps** de Android e iOS con el Historial, «Deshacer» y la clave de envío (no están en las tiendas). | Skill `publicar-apps-tiendas` |
| **Integra:** correr o no `integra-recablear-equipos.cjs` (16 equipos); los eventos llevan en cero desde mediados de noviembre (14 o 15-11, según la fuente); sincronizar Traefik (`deploy/traefik/nexara.yml`, el despliegue de código no lo hace); `INTEGRA_DETECCION_DIAS`. | Memoria `integra-eventos-sin-gente-y-nvr`; RELEVO 29-11 (ola 1) |
| **El visto bueno del Centro de control** (la pantalla para prender y apagar los interruptores sin escribir peticiones). Hay una muestra hecha; sin su sí no se programa. | `C:/dev/datos/proyectos-claude/nexara/ola2-historial/centro-de-control/centro-de-control-muestra.html` |
| **Correr el relleno de complejidad** (rango 713 a 840; las 128 siguen sin sugerencia a las 15:00). | 7.10 |
| **Confirmar cuáles son las 10 tareas críticas** (las que ponen el semáforo en rojo si fallan), **los días de retención de la bitácora** (hoy 90) y **poner la política de memoria de Redis en `noeviction`** (que no tire trabajos cuando se llena; la salud avisa si no lo está). | RELEVO 28-11 (pulso) |
| **Decidir quién revisa al director de operaciones.** Hasta que Adam lo decida queda abierto el pendiente «nadie revisa al revisor» de la tanda 11 (qué pasa cuando lo que espera una revisión llega al último de la cadena). | RELEVO 28-11 (tanda 11, pendiente `arreglos-chicos#5`) y `C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/plan-ola1-detalle.md` («Nadie revisa al revisor») |
| **Los 16 pasos sembrados del motor de flujos sin aprobador.** | 7.8 |

### 10.2 Deudas conocidas

| Deuda | Referencia |
|---|---|
| El Historial sigue en `audit_logs` y se borra a los 90 días hasta que se despliegue y se prenda `piloto.historial_tabla` (código hecho, sin desplegar). Faltan los archivos `.sql` listos para `psql` de las dos copias (hoy solo existen como constantes en el código). | 7.3.1 |
| Los hallazgos del vigilante se guardan en `piloto_hallazgos` con `piloto.vigilante_hallazgos` (hecho en código, sin desplegar, apagado de fábrica); sigue sin bandeja ni aviso. Los de R13 (ventana de 60 días) no se cierran solos: se descartan a mano con una nota cuando el dato ya se corrigió. | 7.4 |
| Hoy, en producción, los conteos de las reglas se reinician en cada despliegue (el interruptor `piloto.reglas_conteos` está hecho en código pero sin desplegar); nadie escribe `reglas.<clave>.desde`. Falta desplegar, que Adam prenda el interruptor y escriba la fecha de inicio. | Sección 3 |
| Sin pantalla propia para los interruptores de Piloto: el Centro de control no está construido (hay una muestra esperando el visto bueno de Adam). Solo sirve la pantalla genérica de parámetros del ERP, con su trampa de categoría. | PROPUESTA.md, ola 2; sección 1, punto 9 |
| `HEALTH_READ_TOKEN` sin poner (las rutas de salud dan 404) y sondas del monitor sin hacer. | 7.2 |
| `respaldo` de la salud siempre «desconocido». | `health/salud-integraciones.ts` (`evaluarRespaldo`) |
| `ia.topes.modo` y las 5 claves de `CLAVES_PILOTO` sin consumidor. | Sección 2.3 |
| Los cupos diarios de la IA viven en memoria (se reinician con cada despliegue). | RELEVO 28-11 (`compuerta-ia#2`) |
| La llave de la puerta de IA es de tipo `sk-ant-usr` y podría vencer hacia el 28-12-2026 (hipótesis, sin confirmar). | Memoria `puerta-ia-llave-revocada-2026-11-21` |
| Doble toque simultáneo de evidencias no cubierto; dos notas iguales con claves distintas al mismo instante no cubiertas. Además, las apps solo mandan `Idempotency-Key` al reenviar desde la cola, y la checada cambia de cuerpo al encolarse: resolverlo antes de activar `piloto.idempotencia`. | RELEVO 29-11 (ola 1 y segunda tanda); 7.6 |
| Asistencia (corregida en `c5e4f0062`; ver 7.14). Límites que quedan, escritos en `jornada-cierre-exacto.spec.ts`: (1) si RH mueve una salida a más de 24 h de su entrada, los minutos de esa jornada no se recalculan (conservan lo que tenían, la salida corregida queda con su hora nueva y el toque de salida de la tarde se rechaza); (2) la salida de la mañana de un turno de noche que registra el jefe nace con el `workDate` del día de calendario y choca con la que la persona va a checar hoy: se rechaza sin tocar nada y RH lo arregla a mano; (3) sin entrada de hoy, la entrada de ayer con salida futura cuenta como sin salida (igual que un olvido de ayer); (4) un cierre automático de las 23:30 que gane por milisegundos deja sus minutos (la regla R12 del vigilante lo detecta); (5) `deshacerMiSalida` en turno de noche no se revisó. | `C:/dev/datos/proyectos-claude/nexara/ola2-historial/olas-2-4-segunda-tanda-2026-11-29.json` (`escepticos_asistencia`); `jornada-cierre-exacto.spec.ts` |
| Vigilante: reglas R9, R29, ciclos de jefes y parte de R32 fuera. | 7.4 |
| Tests de iOS (`NexaraAppTests/`) sin objetivo en `project.yml`; los avisos de Swift 6 en `OfflineSyncCoordinator.swift`. | 7.3 |
| Android e iOS: todavía no leen el campo `code` de los rechazos de la API ni distinguen el mensaje nuevo cuando la IA no puede sugerir la complejidad (solo muestran el texto tal cual). Entra en la próxima versión de las apps, la 1.6. | RELEVO 28-11 (`compuerta-ia#5`) |
| Programar actividades por día sin probar contra Postgres real; festivos no tratados. | 7.12 |
| Escalación: aviso duplicado posible con dos procesos; se repite si la persona borra el aviso. | 7.8 |
| «Deshacer» desde el historial y botón «Deshacer alta» para superiores en la ficha. | RELEVO 28-11 («Deshacer») |
| Historial: los viáticos aprobados o pagados y los gastos ya resueltos no tienen panel donde ver su historial; `TIPOS_REGISTRO.ServiceClient.ruta` apunta a la ficha del padrón con el id del cliente de operación. | RELEVO 29-11 (segunda tanda) |
| `smart-quote.controller.ts`, `rulesUpsert`, sin DTO (sin validar el cuerpo). | RELEVO 29-11 (segunda tanda) |
| Las pruebas contra Postgres real de las tablas propias (`expediente.tabla.pg.spec.ts`, `hallazgos-vigilante.pg.spec.ts`, `reglas-nuevas.conteos.base.spec.ts`) se saltan sin `NEXARA_PRUEBAS_URL` y hoy el CI no tiene esa base: no corren en el CI. | 7.3.1, 7.4, sección 3 |
| La web nunca se vio con datos en navegador ni las apps en teléfono: está cubierta por pruebas y lectura de revisores. | RELEVO 29-11 |

---

## 11. Trampas para quien programe aquí

1. **Promesa perezosa y bypass de empresa.** `withTenantBypassAsync(() => prisma.x.findMany())` **no quita** el filtro de empresa: una consulta de Prisma corre al esperarla, no al crearla. Escribir siempre `withTenantBypassAsync(async () => { return await prisma.x.findMany(...); })`. Por eso `GET /api/audit/caja-negra` respondía siempre vacío (`common/tenant/tenant-context.ts`, `bypass-consultas-perezosas.spec.ts`).
2. **`CONSOLE_ADMIN` no es plataforma.** Lo tienen el CEO y la dirección de **cada** empresa. Lo que cruza empresas pide además `esSuperAdmin` (`common/tenant/module-policy.ts`). Nadie tiene `roleKey` `super_admin`: super administrador es una cuenta de plataforma o equivalente a CEO por correo (`common/platform-accounts.ts`, `auth.service.ts`).
3. **Ruta nueva bajo `/api` pide renglón en `common/rbac/url-matrix.ts`**, o la matriz la niega antes de llegar al servicio (solo dirección podía abrir el historial).
4. **Cron nuevo pide catálogo.** `name` único en todo el repo, cuerpo dentro de `runScheduledJob('<nombre>', …)`, fila en `tareas-catalogo.ts` con el mismo horario (la clave es el nombre que se pasa a `runScheduledJob`, no el `name` del `@Cron`). Un interruptor va **dentro** del trabajo, no antes: apagada a propósito, la tarea debe seguir latiendo. Lo hace cumplir `tareas-catalogo.spec.ts`. No poner `ScheduleModule.forRoot()` en un módulo: usar `tareasProgramadas()` de `common/relevo.ts`.
5. **El filtro global de errores descarta campos del cuerpo.** Solo deja `statusCode`, `errorCode`, `code`, `message`, `suggestions`, `timestamp`, `path`. Si el cliente necesita más (`actual` del 409), la ruta lleva su propio `@UseFilters`.
6. **El `ValidationPipe` global usa `whitelist` y `forbidNonWhitelisted`:** un campo nuevo en el cuerpo (`versionEsperada`) sin su decorador responde 400.
7. **El interceptor de idempotencia corría antes que el de empresa** (orden real: StripSecrets, JornadaAbierta, MutationAudit, Idempotency, Tenant): `req.companyId` aún no existía. No depender del orden de los interceptores globales.
8. **Un interruptor es del proceso, no de una empresa.** `leerModoPiloto` lee cualquier fila con esa clave. Y la tabla `system_settings` tiene un índice único viejo sobre `key` sola: no hay «una fila por empresa» para la misma clave. La fila queda con la empresa de quien hizo el `PUT`, y un segundo `PUT` con otra empresa activa da 409 (sección 4).
9. **Una fila ilegible apaga un interruptor pero deja de fábrica una regla.** No mezclar las dos semánticas.
10. **Las consultas de crons no se acotan solas.** Sin petición no hay empresa: pasar `companyId` a mano. Un `companyId` ausente da lista vacía en `destinatarios.ts` a propósito (Prisma ignora un filtro `undefined` y traería a todas las empresas).
11. **Las bitácoras no guardan el valor anterior** (0 de miles de filas): el historial real vive en `EXP`. Y muchas escrituras son `BULK_UPDATE` sin id.
12. **Cada escritura de un modelo que no está en ninguna lista de exclusión deja una fila en `audit_logs` y difunde `entity:updated` por socket** a toda la empresa. Una tabla de volumen nuevo se agrega a `AUDIT_EXCLUDED` para no dejar la fila en `audit_logs` (**sigue difundiendo** `entity:updated`) o a `PILOTO_SIN_AUDITORIA_NI_AVISO` para no dejar ni fila ni difusión (las dos listas están en `prisma/prisma.service.ts`; `decidirEscritura` es quien decide).
13. **`pg_try_advisory_lock` no sirve con el pool de Prisma.** Para serializar, `pg_advisory_xact_lock` dentro de una transacción (el patrón de nómina y de las notas).
14. **Prisma corta en 5,000 filas sin avisar** (`findMany` sin `take`). `limit` de las listas de la API: 100.
15. **`Activity` no tiene `updatedAt`.** `service_clients` no tiene `deletedAt`. La tabla de checadas es `"Attendance"`, no `AttendanceRecord`. `kpi-snapshot` buscaba `EN_PROGRESO` (el estatus real es «En Proceso»).
16. **Las apps publicadas eligen pantalla leyendo palabras del mensaje de checada** (`FRASES_QUE_LAS_APPS_LEEN`): cambiar un texto de `attendance/mensajes-checada.ts` puede romper una pantalla de la app. Hay prueba que lo vigila.
17. **Un 409 tiene dos significados** en la web: «edición simultánea» (con `codigo`) y los de siempre (clientes repetidos, jornada sin abrir). Solo el primero abre el aviso «Ver lo nuevo».
18. **El contenedor de relevo no corre tareas** (`NEXARA_RELEVO=1`) y los contadores en memoria se reinician con cada despliegue, salvo los de las reglas en aprendizaje cuando exista y esté activo `piloto.reglas_conteos` (sin desplegar: **hoy en producción esos conteos también se pierden en cada despliegue**; cuando se despliegue, también contará y volcará el contenedor de relevo).
19. **`.next/types` guarda tipos de páginas borradas** y hace fallar el `tsc` de la web: borrar `apps/web/.next/types` y volver a correr. `build:server:lowmem` ignora los tipos: la puerta de calidad es `npm run build:server` o `npx tsc --noEmit`.
20. **Probar una pantalla con `next dev` local en esta laptop no sirve** (minutos por página y la sesión falsa no hidrata): usar pruebas del componente o producción con una sesión real. Un Postgres desechable propio (`NEXARA_PRUEBAS_URL`, puerto libre) para lo que toque datos; confirmar con `show data_directory` antes del primer `createdb` (otra sesión puede estar usando el puerto).
21. **Prueba roja conocida y ajena:** `common/time/vence-al-terminar-su-dia` falla en Windows por la barra invertida de las rutas. Cualquier otra roja es tuya.
22. **(Sin desplegar.) Lo que Piloto escribe en el Historial con `piloto.historial_tabla` en `activo` no se pierde al apagar**, pero deja de verse: hay que copiar de regreso a `audit_logs` (7.3.1) antes de bajar el interruptor, y otra vez a los dos minutos.
23. **Los textos del historial no llevan nombres de campos técnicos ni importes a quien no ve precios.** Si agregas un campo seguido, decláralo con su clase de valor y, si es dinero, que lo oculte quien no ve montos; si es de otro modelo con su propia puerta, en `camposAnexos`.
24. **El middleware de Prisma audita con autor** lo que corre dentro de una petición; la sincronización sin autor (CT, Integra) se excluyó a propósito (`AUDIT_SYNC_SIN_AUTOR`).
25. **(Sin desplegar: `conteos-persistentes.ts` es un archivo nuevo, sin commit.) «Falló» tiene que querer decir «no se aplicó» (conteos de las reglas).** Un plazo del lado del **cliente** (`conPlazo` en `conteos-persistentes.ts`) no cancela nada en la base: una sentencia atorada por un candado de la tabla puede confirmar después de que el cliente se rindió, y al reenviar lo contado se cuenta doble (se reprodujo con Postgres 17: una decisión quedó con `evaluadas = 2`). Por eso cada sentencia lleva `SET LOCAL lock_timeout = 5000` y `SET LOCAL statement_timeout = 8000` dentro de su transacción, y el plazo del cliente (20 s) es mayor que la espera de conexión de Prisma (10 s por omisión) más el tope de la sentencia (8 s). Si alguien sube `pool_timeout` o `connection_limit` en la URL de la base (hoy el repo no los fija), hay que subir `PLAZO_CONSULTA_MS` con él. Cualquier otro reintento de escritura que se agregue a Piloto necesita la misma regla: topes en la base primero, plazo del cliente después. Y `SET LOCAL` solo vale dentro de una transacción: un `SET` pelado se quedaría pegado a la conexión del pool y afectaría a toda la API.

---

## 12. Cómo se despliega y cómo se comprueba

Los accesos al servidor **no se escriben aquí** y nunca se versionan. Ir a: memoria `hetzner-acceso-y-dns`, `nexara-despliegue-sin-corte`, `nexara-clon-verificacion-y-ip-ban`, la skill `infra-produccion` y `C:/dev/scripts/ai-os/AUTONOMY.md`. Quien despliega es quien tenga el visto bueno de Adam para ese despliegue.

**Antes**

1. `main` limpio y publicado; `tsc` de API y web en cero; jest de la API y vitest de la web en verde (excepto la roja conocida).
2. Revisar migraciones: `git diff --name-only <commit en producción>..HEAD -- apps/api/prisma` debe salir vacío. **Si no, es un despliegue con migraciones: pide el sí de Adam.** Hoy (producción `c5e4f0062`) sale vacío: el código sin desplegar de la sección 8 no trae migración, porque sus tablas ya existen.
3. Revisar con agentes independientes lo que toca datos o dinero antes de desplegar (en un día de trabajo encontraron 33 defectos que las pruebas propias no vieron).

**Desplegar (sin corte)**

- Se usa el script del servidor `/root/desplegar-cuando-libre.sh` (o `/root/deploy-api-web.sh`), que llama a `deploy/reiniciar-sin-corte.sh`: un contenedor de relevo atiende bajo el mismo alias mientras se recrea el principal. **No usar `docker compose up -d`** (el comando común para recrear contenedores): la API se quedaba sin servicio 21 s.
- **Para que la versión salga en `/api/health/live`** hay que exportar `GIT_SHA` y `BUILD_TIME` antes del script (ese script no los pone; `deploy/update.sh` sí).
- **El script de siempre del servidor no corre migraciones.** `deploy/update.sh --with-migrate` sí corre `prisma migrate deploy`, después de reiniciar la API. Para desplegar **con** migración sin corte, el 29-11 se usó `/root/deploy-migrar-sin-corte.sh` (fuera del repo): según el RELEVO construye la API, corre `prisma migrate deploy` y releva API y web; se lanzó exportando `GIT_SHA` y `BUILD_TIME`, después de comparar las migraciones pendientes contra `_prisma_migrations` y de un volcado fresco de la base validado con `pg_restore --list` (carpeta `/root/pre-migracion/` del servidor). Esa guía no leyó el script. Por eso todo código nuevo debe nacer con su interruptor apagado y tolerar que su tabla aún no exista.
- `deploy/traefik/nexara.yml` **no** se sincroniza con el despliegue de código: hay que aplicarlo aparte.
- No editar un script de `bash` del servidor mientras corre un despliegue.
- Revisar `df -h` antes (el disco venía alto).

**Comprobar**

1. `curl -s https://api.nexara.com.mx/api/health/live` → `version` igual a `git rev-parse --short=8 HEAD` del commit desplegado.
2. `https://app.nexara.com.mx/version.json` → `sha` completo del commit de la web.
3. Si no aparece `API_LISTO` o `WEB_LISTO`, la imagen nueva no arrancó y **sigue corriendo la versión anterior**: leer el log.
4. Log de arranque sin errores. La línea `[shutdown] server closed gracefully` (al apagar un contenedor) ya existe en la versión de producción y **no distingue** una versión de otra. El tope `SHUTDOWN_HOOKS_MS` (desde `472d15552`, ya en producción): solo si el cierre se pasa del tope aparece `app.close() did not finish within … ms; exiting anyway`. Para confirmar que corre el código nuevo, usar el paso 1 (la versión de `/api/health/live`).
5. Las rutas nuevas deben existir y pedir sesión: sin sesión, 401. Hoy `GET /api/escalacion/resumen`, `GET /api/vigilante/reglas`, `GET /api/reglas-nuevas/resumen` y `GET /api/expediente/Activity/1` dan 401 (comprobado a las 15:00 del 29-11); `GET /api/vigilante/hallazgos` da 404 porque no está desplegada, y después de desplegarla debe dar 401.
6. Las pantallas nuevas se ven con una sesión real (web a 390 y 1536 px). Nada de lo del 29-11 se vio todavía en navegador ni en teléfono.
7. Comprobar que ningún interruptor cambió de posición por el despliegue: la consulta de la sección 4 debe seguir igual (hoy: 7 filas en `system_settings`, ninguna de Piloto). Y que las tres tablas propias siguen en 0 filas (consulta de «Tablas propias de Piloto» en la sección 4) mientras sus interruptores sigan apagados.

**Apps:** Android e iOS no se publican con el despliegue del servidor. Publicar pide el sí de Adam y la skill `publicar-apps-tiendas`; el CI de iOS compila en una Mac de GitHub al subir.

---

## 13. Estado de verificación y lo que no se confirmó

- **Verificado por los programadores** (informes del 29-11, no repetido aquí): tsc de API y web en cero; jest de la API completo (9,413 pasan; la única falla es la roja conocida de Windows); vitest de la web (2,840 de 2,840); Gradle de Android (1,367 de 1,367); el CI de GitHub en verde sobre `c5e4f0062`. Los programadores de las tres tablas informan además de pruebas contra Postgres 17 desechable (vigilante: 75 en verde; conteos: 45 en total, 15 de ellas contra la base).
- **Verificado al escribir esta guía (15:00 a 15:27 del 29-11):** (1) `curl` a `/api/health/live`: versión `c5e4f006`; (2) consultas de solo lectura a producción: 7 filas en `system_settings` (ninguna de Piloto), las tres tablas propias con 0 filas, 0 filas `EXP`, 0 claves de idempotencia, 0 avisos de escalación, máximo `audit_logs.id` 9,630,240, migración `20261129190500_piloto_tablas_bloque_a` terminada, jornada 123 como se describe, relleno de complejidad sin correr (128 de 128 sin sugerencia), R13 con 0 filas; (3) rutas sin sesión con los códigos de 12 «Comprobar»; (4) jest sin base de datos sobre `common/expediente`, `common/vigilante`, `common/reglas-nuevas`, `common/tenant` y `attendance/jornada-cierre-exacto.spec.ts`: 49 suites, 653 pruebas pasan y 48 se saltan (las que necesitan `NEXARA_PRUEBAS_URL`); (5) que 33 de las 43 reglas del vigilante piden `"companyId"` (leyendo el catálogo).
- **Revisión independiente (29-11, la misma tarde):** un verificador leyó la guía completa y la contrastó con el código y con producción (solo lectura). Coincidieron: la versión en producción (`c5e4f006`), las 7 filas de `system_settings` y las tres tablas en 0 filas, los códigos sin sesión de las rutas, las claves de los interruptores y sus valores de fábrica, el catálogo de 66 tareas y sus horarios, las 43 reglas del vigilante, el catálogo de aislamiento por empresa, el `TenantInterceptor`, la asistencia y el jest sin base (49 suites; 653 pruebas pasan, 48 se saltan). Encontró y quedó corregido en esta guía: `AUDIT_EXCLUDED` no evita el aviso por tiempo real (7.13 y trampa 12), el tope de 50 y la falta de `limit` de `GET /api/jobs/dlq`, la quinta regla rota (R36), los dos medidores de `/api/metrics` que no existen con `pulso.vigilante` apagado, el rango real del aviso antes del cierre (15:00 a 20:25), las marcas «(sin desplegar)» que faltaban en lo de los conteos y del Historial, la dependencia de `piloto.vigilante_hallazgos` sobre `piloto.vigilante_reglas`, qué pasa con una misma clave de ajustes escrita desde dos empresas, el conteo de notas por proceso y una cifra de 30 envíos sin fuente. **No repitió** las pruebas contra Postgres real, ni las cifras «3,804 historias de asistencia» y «47 equipos del NOC», ni Gradle, vitest o el jest completo, ni nada con sesión real, navegador o teléfono.
- **No confirmado:** que el interceptor de idempotencia ya esté guardando claves en producción (0 filas a las 15:00, en domingo) ni que `registrar` ya escriba filas `EXP` (también 0: no hubo ediciones seguidas desde el despliegue, o nadie las hizo); nada de lo sin desplegar (las tres tablas) corrió contra producción: solo se probó con dobles en memoria y con el Postgres desechable de los programadores, no repetido aquí; que las pruebas contra base real (`*.pg.spec.ts`, `*.base.spec.ts`) pasen en esta máquina (se saltaron); los números de pruebas de las tres tablas contra Postgres que dan los programadores; las cifras de asistencia «3,804 historias idénticas sobre 17,500» y las reglas rotas hoy (R2, R3, R8, R12 y R36): las cuatro primeras son medición del programador y de un verificador independiente, que no se repitió al corregir la guía; R36 sí se repitió (solo lectura, 29-11 por la tarde: `User` 60); que iOS cumpla la edición simultánea; el contenido de `/root/deploy-migrar-sin-corte.sh` y de los demás scripts del servidor (no están en el repo; lo que hace el primero sale del RELEVO); si `GET /api/ai/salud` responde 200 con una sesión real de dirección general o de desarrollo (por el código sí: son super administrador y la guardia las deja pasar sin mirar `console.admin`; falta probarlo con la sesión, que es de Adam); la hipótesis del vencimiento de la llave de la puerta de IA a los 30 días; el horario por día de quienes salen distinto a su `WorkSchedule` frente al aviso antes del cierre.
