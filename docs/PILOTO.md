# Nexara Piloto: guía de operación

- **Fecha:** 29-11-2026
- **Commit de referencia:** `472d15552` (`git log -1 --format=%h`). Producción corre `a20852fbc` (comprobado con `curl -s https://api.nexara.com.mx/api/health/live`, versión `a20852fb`, construida el 29-11 a las 09:12 UTC).
- **Cómo mantener esta guía:** quien agregue un interruptor, una regla, una ruta o un cron de Piloto agrega su renglón aquí en el mismo commit.

Para dos lectores: **Adam** (qué hace cada cosa, si está prendida, cómo se prende o se apaga) y **el siguiente agente o programador** (rutas, archivos, trampas). Todo lo de abajo salió del código leído el 29-11, no del relevo. Lo que no se pudo confirmar dice «sin confirmar».

## 0. Cómo leer las marcas

| Marca | Significa |
|---|---|
| (sin desplegar) | Está en `main` (`472d15552`) o en el árbol de trabajo, pero producción corre `a20852fbc` y no lo tiene. |
| (árbol sin commit) | Segunda tanda del 29-11: está en el árbol de trabajo, sin commit. Puede haber cambiado cuando leas esto: mira `git status`. |
| (en corrección el 29-11) | Zona que otros programadores editan hoy: `apps/api/src/attendance/**` y `apps/api/src/common/tenant/tenant.interceptor.ts`. Aquí solo se describe lo que ya está en el commit `472d15552`. |
| Sin marca | Ya está en producción (`a20852fbc`). |

Los cambios de Piloto en las apps de Android y iOS (Historial, «Deshacer», cola con clave de envío) no se han publicado en las tiendas: están en el repo como código, no en manos de la gente.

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
7. Nada de Piloto aprueba, rechaza, paga, timbra, da de baja ni le escribe a un cliente. Eso es la lista roja (sección 8).
8. Hoy **ninguna fila de interruptores existe en producción** (consulta de solo lectura del 29-11: la tabla tiene 7 filas y ninguna es `piloto.*`, `ia.*`, `salud.*`, `pulso.*` ni `reglas.*`). Todo corre en su posición de fábrica.
9. **No hay pantalla propia de Piloto** para los interruptores: el «Centro de control» (ola 2) no está construido. Se cambian con una petición (sección 4). Existe la pantalla genérica de parámetros del ERP (`apps/web/app/(panels)/erp/settings/page.tsx`) y un super administrador puede crear o editar ahí filas con claves `piloto.*`, `ia.*` o `reglas.*`, porque es el servidor quien decide por la clave. **Trampa:** esa pantalla pone la categoría `general` por omisión; una fila guardada así **no** sale en `GET /api/settings/piloto` (la comprobación de la sección 4). Si se usa la pantalla, escribir la categoría `piloto` (o `reglas`).
10. Cada vez que algo nuevo actúa sobre la gente pasa primero por observar o aprendizaje, con cifras, y solo Adam lo sube a activo.

### Las tres posiciones de un interruptor (`piloto.*`, `ia.*`, `pulso.*`)

| Posición | Qué hace |
|---|---|
| `apagado` | No hace nada. Es la posición de fábrica solo de `ia.aviso_direccion.modo`, `pulso.vigilante` y `piloto.expediente.acceso_dinero`; lo demás nace en observar o activo (columna «Sin fila» de la sección 2.1). |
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
| `piloto.expediente` | **activo** | `common/expediente/expediente.service.ts` | No registra cambios: el Historial deja de recibir entradas nuevas. **Las notas que escribe la gente también fallan** (la API responde 503 «No se pudo guardar la nota…»). | Deja una línea en el log y no guarda. Con las notas pasa lo mismo que en apagado: 503. | Guarda cada cambio (antes → después) como fila `EXP` en `audit_logs`. Es lo que ve la pestaña Historial. |
| `piloto.expediente.acceso_dinero` (sin desplegar) | apagado | `common/expediente/acceso-registro.ts` | El Historial de viáticos y gastos lo ven solo los administradores de la consola. | Igual que apagado; anota en el log si la regla del detalle diría otra cosa. | Lo ve quien puede abrir el detalle del viático (el dueño, o quien administra) o del gasto (quien ve contabilidad). Los montos, solo quien ve precios. |
| `piloto.idempotencia` (sin desplegar, árbol sin commit) | observar | `common/idempotency/idempotency.interceptor.ts` | No toca nada. | Guarda la clave y la respuesta y cuenta repeticiones. La petición corre como siempre. | Contesta lo guardado: mismo código y mismo cuerpo, con la cabecera `Idempotent-Replayed: true`. |
| `piloto.vigilante_reglas` | observar | `common/vigilante/vigilante-reglas.service.ts` | No consulta nada. | Revisa las 43 reglas y enseña el conteo. Nunca corrige. | Hoy igual que observar (solo lee). |
| `piloto.escalacion` (sin desplegar) | observar | `common/escalacion/escalacion.service.ts` | No consulta nada. | Calcula y deja el resumen. No avisa a nadie. | Además manda UN aviso por persona, por cosa y por nivel. |
| `piloto.ia.reporte_uso` | **activo** | `ai/uso/reporte-uso-ia.service.ts` | No le pide nada a la puerta de IA. | Pide el resumen y deja en el log lo que avisaría. No manda. | Si ayer hubo alertas en rojo, tarjeta con push a CEO y directores. |
| `ia.compuerta.modo` | observar | `ai/claude/claude.service.ts` (`modoIa`) → `ai/claude/compuerta-ia.ts` | No cuenta fallos ni niega nada. **Tampoco corre la sonda**, no salen tarjetas de «la IA cayó / volvió» y `GET /api/ai/salud` responde `sin_vigilar` (el estado no es confiable). | Cuenta fallos seguidos, avisa en el log y deja una tarjeta a la cuenta de desarrollo. **Nunca niega** la IA. | Cuando la IA está en caída (dejó de responder), niega las llamadas con el error 503 y `code: IA_NO_DISPONIBLE`, salvo la sonda (la llamada mínima que prueba si ya volvió). |
| `ia.relleno_complejidad.modo` | observar | `ai/complejidad/relleno-complejidad.service.ts` | `POST /api/ai/complejidad/relleno` responde 403 «El relleno está apagado». | Cuenta candidatas. No llama a la IA ni escribe. | Con `aplicar: true` en la petición, llena `complejidadSugerida` donde está vacía. Solo trabaja sobre la **empresa activa de quien llama** (ver 7.10). |
| `ia.aviso_direccion.modo` | **apagado** | `ai/claude/guardia-ia.service.ts` (clave en `ai/claude/aviso-ia.ts`) | La tarjeta de «la IA cayó / volvió» solo llega a la cuenta de desarrollo. | Igual, y anota en el log a cuántas personas les llegaría. | También llega a CEO y directores reales de la empresa predeterminada de la cuenta de gerencia. |
| `pulso.vigilante` | **apagado** | `pulso/vigilante-tareas.service.ts` | No hace nada (la tarea sigue latiendo). | Cada 5 min revisa las tareas programadas y deja un solo aviso en el log por cada una atrasada, atorada o fallando; publica dos medidores (`pulso_tareas_atrasadas` y `pulso_tareas_criticas_rojas`, que salen en `GET /api/metrics`, sección 5). No escribe en la base ni manda mensajes. | Hoy igual que observar. Reservado para cuando el aviso llegue a personas. |

### 2.2 Interruptores de valor (no son apagado/observar/activo)

| Clave | Sin fila | Qué hace | Lo lee |
|---|---|---|---|
| `piloto.escalacion.horas_aviso` (sin desplegar) | 8 | Horas de jornada de espera antes del primer aviso (al que decide). Rango 0.5 a 400. | `common/escalacion/escalacion.service.ts` (`leerConfig`) y `escalacion.ts` |
| `piloto.escalacion.horas_superior` (sin desplegar) | 24 | Horas para el segundo aviso (al superior). Rango 1 a 1200 y mayor que el anterior; si no, vale 24 (o el triple de `horas_aviso` si éste ya es 24 o más). | igual |
| `piloto.escalacion.jornada` (sin desplegar) | `10:00-18:00` | Ventana de horas que cuentan (lunes a viernes, sin festivos que no se laboran). | igual |
| `piloto.escalacion.sin_jefe` (sin desplegar) | `direccion` | Qué hacer si nadie puede decidir o no hay jefe: `direccion` o `nadie`. | igual |
| `piloto.escalacion.repetir_propias` (sin desplegar) | falso | Avisar también lo que su propio motor ya avisa (evidencias, vacaciones, firmas con plazo). | igual |
| `piloto.escalacion.tope_avisos` (sin desplegar) | 40 | Máximo de avisos por corrida (1 a 500); el resto sale en la siguiente. | igual |
| `salud.<id>.exigido` | según la tabla | `true`/`1`/`si`/`sí`/`on`/`activo` o `false`/`0`/`no`/`off`/`apagado`. Un rojo no exigido se queda en aviso y no da 503. `<id>` es uno de: `tareas`, `ct`, `integra-sync`, `integra-push`, `ia`, `disco`, `respaldo`, `cola`. De fábrica se exigen `tareas`, `ct`, `integra-sync`, `disco` y `cola`; `integra-push`, `ia` y `respaldo` nacen en aviso. | `health/salud-integraciones.service.ts` (`exigido`) |
| `salud.disco_aviso_pct` | 85 | Porcentaje de disco para aviso (50 a 99). | `health/salud-integraciones.service.ts` (`disco`) |
| `salud.disco_rojo_pct` | 90 | Porcentaje de disco para rojo (50 a 99). | igual |
| `reglas.<clave>.modo` | aprendizaje | Posición de cada regla (sección 3). | `common/reglas-nuevas/reglas-nuevas.service.ts` |
| `reglas.<clave>.dias` | el de la tabla de la sección 3 | Días de aprendizaje (entero de 1 a 90). | igual |
| `reglas.<clave>.desde` | (nadie la escribe) | Fecha `AAAA-MM-DD` en que empezó el aprendizaje. **El servicio no la escribe**: sin ella `listoParaDecidir` nunca sale `true`. Hay que ponerla a mano al empezar a medir. | igual |
| `reglas.todas.apagadas` | falso | Botón rojo (sección 1). | igual |

**Ajustes de plataforma relacionados** (no son de Piloto, pero rigen para todas las empresas y las lee código que no mira la empresa):

- `audit.retencion_dias`: días que vive la bitácora (`audit_logs`, donde también viven el Historial y la caja negra). Sin fila: 90. Piso 30, techo 3650 (un número menor o mayor se lleva al piso o al techo). Lo lee `audit/audit-retencion.ts` con caché de **5 min**. Se escribe con categoría `sistema`; con otra categoría no sale en `GET /api/settings/sistema`. Si la fila es ilegible, la purga **no borra nada** (usa el último número válido y, si no hay, falla a propósito) hasta que se corrija.
- `visibilidad.compartimentada` («quién ve qué» en cotizaciones y precios): apagado por omisión. Solo vale prendida el texto exacto `true`, `1`, `si` o `sí` en minúsculas; cualquier fila con ese valor la prende. Caché de 30 s. **No** tiene posición «observar».
- `vehiculos.captura_guiada`: apagado por omisión, mismos valores exactos que la anterior y misma caché. Prendida: las salidas de vehículos piden la captura de 5 pasos, sacar una unidad del inventario pide actividad y corren los avisos de devolución tardía. **No** usa las tres posiciones de Piloto ni `leerModoPiloto`: no se normalizan mayúsculas ni acentos y no existe «observar».
- Las tres ya existían en producción (hoy sin fila). Lo nuevo, **sin desplegar y sin commit**, es que solo un super administrador puede escribirlas (sección 4).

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
| `SHUTDOWN_HOOKS_MS` (5000) | Tope para que Nest termine sus cierres al apagar (sin desplegar). |
| `SHUTDOWN_GRACE_MS` (15000) | Tiempo que se le da al servidor para cerrar con calma antes de salir a la fuerza. |
| `AUDIT_SYNC_SIN_AUTOR=1` | Salida de emergencia: vuelve a auditar las escrituras sin autor de la sincronización de CT e Integra. |
| `INTEGRA_DETECCION_DIAS` | Días que se guardan **solo** las detecciones de rostro y de campo (`facedetection`, `fielddetection`) que no traen foto ni persona (0 a 365). La poda nocturna borra las que pasan de ese número de días; los demás eventos siguen con su plazo de 90 días y el ruido con 6 h. Ausente, vacía, `0` o ilegible = apagado (no se borra nada por esta vía). **Borra datos**: pide el sí de Adam (sección 8). Hoy sin poner en producción. |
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
| `idempotencia_comida` | Repetir «salgo a comer» o «regreso» devuelve el registro guardado; no pisa la hora ni avisa otra vez a los jefes. | aprendizaje | 3 | `attendance/lunch/lunch-breaks.service.ts` con `attendance/checada-repetida.ts` (en corrección el 29-11) | igual |
| `idempotencia_checada` | El segundo toque de entrada o salida (misma hora capturada ±2 s, o guardado hace 10 min o menos) devuelve la checada guardada, sin recalcular minutos. | aprendizaje | 7 | `attendance/attendance.service.ts` con `attendance/checada-ya-guardada.ts` (en corrección el 29-11) | igual |
| `edicion_simultanea` (sin desplegar: no existe en `a20852fbc`) | Si alguien más cambió el registro mientras lo editabas, la API responde 409 y no escribe (sección 7.7). | aprendizaje | 7 | `common/edicion-simultanea/edicion-simultanea.ts` (`evaluarEdicion`), llamada desde `activities.service.ts`, `projects/proyectos-profesional.service.ts`, `cotizaciones/cotizaciones.service.ts`, `vehicles/vehicles.service.ts` y `costos/vehiculos/costos-vehiculos.service.ts` (árbol sin commit) | igual |
| `recordatorio_cierre` | Un push por persona y día, 30 min antes de su salida: «esto quedará No cumplida». | aprendizaje | 5 | `activities/recordatorio-cierre.service.ts` | igual |

**Cómo se ve su conteo.** `GET /api/reglas-nuevas/resumen` (solo super administrador) devuelve, por regla: `modo`, `dias`, `desde`, `listoParaDecidir`, `total` y `porDia` (últimos 14 días), cada uno con `evaluadas` (veces que se miró), `choques` (veces que habría actuado) y `aplicadas` (veces que actuó de verdad). Además, cada 10 min deja una línea `reglas-nuevas clave=… empresa=… dia=… evaluadas=… choques=… aplicadas=…` en el log. **Los conteos viven en memoria y se reinician con cada despliegue** (la tabla que los guarda es `regla_nueva_conteos`, pendiente del visto bueno de Adam: sección 9). Con despliegues varias veces por semana, los 3 a 7 días de aprendizaje no se acumulan.

**Cómo se decide subir una regla a activa.** Adam la sube; ninguna sube sola. Antes: escribir `reglas.<clave>.desde` con la fecha de inicio, esperar los días, mirar `choques` contra `evaluadas` y revisar casos. `listoParaDecidir` solo aparece en `true` si `desde` existe, ya pasaron los días, la regla está en aprendizaje y hay al menos una evaluación contada desde el último despliegue.

Para agregar una regla: una entrada en `REGLAS`, `decidir(clave, { companyId, chocaria })` en el punto donde actuaría (siempre también con `chocaria: false` cuando el intento no coincide, para saber la proporción), y su renglón en esta tabla.

---

## 4. Cómo se prende o se apaga algo, paso a paso

**Quién puede:** solo un **super administrador de la plataforma** (`settings/settings.controller.ts`, `esSuperAdmin`). Son las cuentas de plataforma y las equivalentes a CEO (lista en `common/platform-accounts.ts`). El administrador de una empresa (el CEO de cualquier empresa, con permiso `console.admin`) recibe **403** al tocar las claves que empiezan con `piloto.`, `reglas.`, `salud.`, `ia.` o `pulso.`, o con categoría `piloto` o `reglas`. Motivo: esas filas las leen los crons y los motores sin mirar la empresa, así que lo que cambiara uno rige para todas. Desde la segunda tanda (árbol sin commit) lo mismo vale para `audit.retencion_dias`, `visibilidad.compartimentada` y `vehiculos.captura_guiada`.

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
- La fila se guarda con la empresa activa de quien llama (cabecera `X-Company-Id` o su empresa predeterminada). **Usa siempre la misma empresa activa**: la tabla tiene un índice único sobre `key` sola (`system_settings_key_key`), así que no puede haber la misma clave en dos empresas, y `DELETE` busca la fila de la empresa activa (con otra responde 404).

### Cómo comprobarlo

1. Esperar al menos 1 minuto (cada contenedor guarda lo leído 30 s). Dos excepciones: `audit.retencion_dias` tarda hasta 5 min, y el resumen de escalación se renueva cada 5 min.
2. Ver la fila: `GET /api/settings/piloto` (o `/api/settings/reglas`), o la consulta SQL de abajo.
3. Ver el efecto con la señal de cada pieza:

| Para… | Mira… |
|---|---|
| Reglas en aprendizaje | `GET /api/reglas-nuevas/resumen`: `modo` de la regla. |
| Vigilante | `GET /api/vigilante/reglas`: campo `modo`. |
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
- Nada de lo que Piloto escribió mientras estuvo activo se borra al apagarlo. La excepción anunciada es el Historial cuando tenga tabla propia (LOTE.md, sección 9).

### Consultas de solo lectura útiles

Se corren con `bash C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/herramientas/nxsql.sh "<SELECT>"` (sesión de solo lectura, 20 s de tope). No usar para escribir.

```sql
-- Qué interruptores tienen fila hoy
select key, value, category, "companyId", "updatedAt" from system_settings
 where key ~ '^(piloto|ia|salud|pulso|reglas)\.' or key = 'audit.retencion_dias' order by key;

-- Últimos renglones de la caja negra (solo si piloto.caja_negra = activo)
select "createdAt", changes from audit_logs
 where "entityType" = 'CajaNegra' and action = 'ERR_HORA' order by id desc limit 20;

-- Últimos cambios del expediente (el Historial)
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

-- Claves de idempotencia guardadas (sin desplegar: hoy 0 filas)
select count(*) n, max("createdAt") ultima from idempotency_keys;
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
| `GET /api/jobs/dlq` | `console.admin` | `{ items }`: trabajos perdidos (anillo de 200 de este proceso y lo que BullMQ guarda en Redis). | Sí |
| `GET /api/reglas-nuevas/resumen` | Super admin | Modo, conteos por regla y por día, `listoParaDecidir`, `todasApagadas`, `lecturaOk`, nota. | Sí |
| `GET /api/vigilante/reglas` | Super admin | `{ modo, revisadoAt, reglas[{id, area, debe, importante, arregloSeguro, estado (cumple, rota, sin_dato), rotos, hayMas, muestra[{id, ruta}], ms}], rotas, importantesRotas, sinDato }`. `rotos` cuenta hasta 50 registros (`hayMas` avisa que hay más); `muestra` trae como máximo **10** ids por regla. La revisión se repite si tiene más de 10 min. | Sí |
| `GET /api/audit/caja-negra?horas=24` | Super admin | Errores de las últimas `horas` (1 a 720), cada uno con sus veces, del que más pasó al que menos; la respuesta trae como máximo 200 errores distintos; `cortado` avisa que se leyeron 4,000 renglones y hay más. | Sí (vacío mientras `piloto.caja_negra` esté en observar) |
| `GET /api/escalacion/resumen` | Super admin | Totales, fuentes, empresas, `atoradas`, configuración, `ultimaCorrida`; se renueva cada 5 min. | **Sin desplegar** (hoy 404) |
| `GET /api/expediente/:tipo/:id?limite=100` | Sesión; el servicio decide por registro | `{ tipo, registroId, puedeComentar, entradas[{id, at, clase, origen, autor, titulo, campos[{campo, etiqueta, antes, despues}], nota, motor}] }`. Límite máximo 500. | Sí |
| `POST /api/expediente/:tipo/:id/notas` | Sesión; quien ve el registro y puede comentar | Cuerpo `{ nota }` (1 a 500 caracteres). Acepta `Idempotency-Key`. Tope de 20 notas por minuto por persona (429). Devuelve la entrada creada. | Sí; la clave: árbol sin commit |
| `GET /api/ai/salud` | Solo las cuentas de dirección general y de desarrollo (el servidor las reconoce por correo: `isChainTopAuthority`; todas son super administrador y la guardia las deja pasar sin mirar `console.admin`) | Estado de la IA (`ok`, `caida`, `sondeando`, `con_fallos`, `sin_configurar`, `sin_vigilar` si la compuerta está apagada), motivo, última llamada buena y último fallo, cuentas de hoy por función, cupo de la empresa y señales de la base. Nunca llaves. Un CEO o director con otro correo recibe 403. | Sí |
| `POST /api/ai/complejidad/relleno` | Igual que la anterior | Cuerpo `{ desdeId, hastaId?, despuesDeId?, limite? (1 a 40, 20), aplicar? }`. Resultado de la tanda con `ultimoId` y `porIntentar`. Solo ve las actividades de la empresa activa de quien llama. No corre solo. | Sí |
| `POST /api/deshacer` | Sesión | `{ tipo: 'actividad' \| 'viatico', ids }`. Quién puede lo decide el servicio. | Sí |
| `POST /api/proyectos/:id/programar-actividades` | Permiso de gestionar actividades (`ACTIVITIES_MANAGE`) | Programar por día (7.12). | Sí |
| `GET /api/proyectos/:id/programacion` | Cualquiera de: acceso a la consola, ver actividades, gestionar actividades o ver personal | La propuesta de programación; no crea nada. | Sí |
| `GET /api/metrics` | Con `METRICS_SCRAPE_TOKEN` puesta: la llave en `Authorization: Bearer` o `x-metrics-token`. Sin ella: solo desde la red privada | Los medidores en formato Prometheus, entre ellos `pulso_tareas_atrasadas` y `pulso_tareas_criticas_rojas` (los publica `pulso:vigilante` cada 5 min). | Sí |
| `POST /api/audit/purge` | `console.admin`; no tiene renglón en la matriz de URL, así que hoy solo la alcanza el super administrador | **Borra** de `audit_logs` (la misma tabla del Historial y la caja negra, de todas las empresas) lo más viejo que `days` (cuerpo `{ days }`, mínimo 30, máximo 3650). Sin `days` usa `audit.retencion_dias`. **Lo borrado no se recupera.** Es la purga manual; la automática es el cron `purga-bitacora`. | Sí |
| `GET /api/settings`, `GET /api/settings/:category` | `console.admin` | Filas de la plataforma más las de la empresa activa. | Sí |
| `PUT /api/settings`, `PUT /api/settings/batch`, `DELETE /api/settings/:key` | `console.admin`; las claves de plataforma, solo super admin | Sección 4. | Sí |

**Matriz de URL** (`common/rbac/url-matrix.ts`): estas rutas tienen renglón: `/api/expediente/*/*` (GET), `/api/expediente/*/*/notas` (POST), `/api/deshacer` y `/api/escalacion/resumen` (en el bloque del CEO; el controlador igual pide super admin). **No tienen renglón** `/api/reglas-nuevas/resumen`, `/api/vigilante/reglas`, `/api/audit/caja-negra`, `/api/pulso/tareas`, `/api/ai/salud` ni `/api/jobs/**`: hoy solo las alcanza quien se salta la matriz (el super administrador) y los tres roles que tienen el renglón general de lectura `/api/**` GET (el CEO, el director de operaciones y el director administrativo), a quienes el controlador luego rechaza con 403 cuando pide super administrador. `GET /api/pulso/tareas` y `GET /api/jobs/**` piden solo `console.admin` (sin prueba de super administrador), así que quien tenga ese permiso en esos tres roles sí las lee. Si algún día se abren a otro rol, hay que agregar el renglón **y** la regla del controlador.

---

## 6. Tareas programadas de Piloto

Un «cron» es una tarea del servidor que corre sola en un horario fijo. Catálogo: `apps/api/src/common/cron/tareas-catalogo.ts` (66 tareas en `main`; 65 en producción: la única que falta es `aprobaciones:escalacion`). Las 66 pasan por `runScheduledJob`, que deja en memoria inicio, fin, error saneado y las últimas 10 corridas (también pasa por ahí `integra-precalentado-arranque`, que corre al arrancar y no es cron, así que no está en el catálogo). Horas en **hora de México** salvo que diga otra cosa.

| Nombre (clave del catálogo) | Horario | Qué hace | Interruptor | Producción |
|---|---|---|---|---|
| `pulso:vigilante` | Cada 5 min, todo el día (la zona horaria no cuenta) | Revisa que las demás tareas sigan corriendo; un solo aviso en el log por tarea que se atrasa o se atora, y otro cuando se recupera. | `pulso.vigilante` (apagado) | Sí |
| `vigilante:reglas` | Diario 07:40 | Corre las 43 reglas de datos y deja una línea con el conteo. Solo lee. | `piloto.vigilante_reglas` (observar) | Sí |
| `ia:reporte-uso` | Diario 08:15 | Pide a la puerta de IA el resumen de ayer y, si hay alertas en rojo, deja una tarjeta con push a CEO y directores (categoría `ia-uso`, una por persona y día). El 29-11 a las 08:15 dejó 3 tarjetas. | `piloto.ia.reporte_uso` (activo) | Sí |
| `aprobaciones:escalacion` | Lunes a viernes, a los :20 de cada hora de 08:20 a 19:20 | Cuenta lo que espera un sí y, si está activa, avisa a quien decide y a su superior. | `piloto.escalacion` (observar) | **Sin desplegar** |
| `actividades:recordatorio-cierre` | Lunes a sábado, cada 5 min de 15:00 a 19:55 | Media hora antes de la salida de cada persona, cuenta (y si la regla está activa, avisa una vez) a quien tiene actividades que quedarían «No cumplida». | regla `recordatorio_cierre` (aprendizaje) | Sí |
| `purga-bitacora` | Domingos 04:15 | Borra de `audit_logs` lo que pasó la retención, por tandas de 5,000 con tope de 40 por corrida. | `audit.retencion_dias` (90) | Sí |

Tres procesos de Piloto **no son `@Cron`** y por eso no están en el catálogo: la caja negra (un `setInterval` de 10 min), el volcado de conteos de las reglas (otro de 10 min) y la vuelta de la guardia de la IA (`ai/claude/guardia-ia.service.ts`: un `setInterval` cada 60 s que arranca 45 s después de levantar el servidor; en cada vuelta pregunta si toca sondear y revisa las caídas sin cerrar). La sonda de la IA que dispara esa vuelta (proceso `nexara-sonda`) espera 5, 10, 20 y 30 min mientras la IA está en caída, y una cada 30 min cuando todo va bien (`IA_SONDA_MINUTOS`). La guardia de la IA no corre en el contenedor de relevo (`NEXARA_RELEVO=1`).

Las 10 tareas marcadas `critica: true` son una **propuesta** que Adam confirma: si una falla o se atrasa, el semáforo del vigilante se pone en rojo.

---

## 7. Cada pieza

Formato: para qué sirve · dónde está el código · su interruptor · qué falta.

### 7.1 Caja negra de errores

- **Sirve para** ver qué errores le responde la API a la gente. Cada error «igual» (mismo método, ruta, estado, código y mensaje sin lo variable) se cuenta **por hora** (en la base pueden quedar hasta 6 renglones por hora, uno por cada tramo de 10 min, y quien lee los suma): cuántas veces pasó, a cuántas personas distintas (solo el número, nunca quién), primera y última vez y commit. En dos meses hubo 881 rechazos y la mitad era el mismo error, sin que nadie lo viera.
- **Código:** `common/caja-negra/` (`acumulador-hora.ts` puro, `caja-negra.service.ts`, `caja-negra.module.ts`). El filtro global `common/errors/all-exception.filter.ts` le pasa cada rechazo; los 404 de rutas que no existen se juntan en un solo renglón. Tope de 400 errores distintos por hora (100 reservados para fallas 5xx); lo demás cae en «desbordado». Los renglones se guardan en `audit_logs` (`entityType CajaNegra`, `action ERR_HORA`, sin empresa ni persona). `AuditService.query` y la exportación a CSV no los muestran salvo que se pidan por `entityType`.
- **Interruptor:** `piloto.caja_negra` (observar: no escribe). `CAJA_NEGRA=0` la apaga del todo.
- **Falta:** hoy, en observar, no guarda nada (0 renglones). Guardar también los `POST_DENIED` del interceptor. Si el contenedor se apaga a mitad de un tramo se pueden perder hasta 10 minutos de conteo (el tope de apagado `SHUTDOWN_HOOKS_MS` ayuda, sin desplegar). Su tabla `errores_hora` está diseñada aparte.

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
| `Cotizacion` | `CotizacionesService.update` | No | Web `erp/cotizaciones/[id]` (debajo del editor) (sin desplegar) |
| `ServiceClient` (cliente) | `ServiceClientsService.update` (sin desplegar); «Editar datos» y activar/desactivar de `VentasService` (árbol sin commit) | No | Web `erp/clientes/[id]` (pestaña; solo aparece si la API deja ver el historial) (sin desplegar) |
| `Viatico` | `ViaticosService` (editar, comprobar, autorizar, rechazar, pagar y flujo) (sin desplegar) | **Sí** | Web, panel «Revisar viático» (árbol sin commit) |
| `Expense` (gasto) | `ExpensesService` (editar, autorizar, rechazar, pagar) (sin desplegar) | **Sí** | Web, panel «Editar gasto» (árbol sin commit) |
| `EmployeePayment` (pago de nómina) | Nadie | **Sí** | Ninguna |
| `User` (persona) | Nadie | **Sí** | Ninguna |

- **API:** `common/expediente/`. `expediente.service.ts` (`registrar` nunca lanza), `registrar-sin-fallar.ts` (anota sin tumbar la edición; sin desplegar), `aprobacion-automatica.ts` (si el flujo aprueba solo, el autor es «sistema»; sin desplegar), `acceso-registro.ts` (quién ve cada registro: la **misma regla del detalle** de ese registro; el administrador de una empresa respeta la visibilidad de cotizaciones y de precios; solo el de plataforma ve todo), `historial-contrato.ts` (lo que sale al cliente). Una nota repetida (mismo texto, misma persona, 30 s) cuenta una sola vez.
- **Web:** `apps/web/components/base/Historial.tsx` (`tipo`, `registroId`, `variante`), `lib/expediente-api.ts`, y `lib/historial-permitido.ts` (pregunta «¿la API me deja ver este historial?» y no enseña nada si dice no) (árbol sin commit).
- **Android:** `data/api/ExpedienteApi.kt`, `data/console/ExpedienteRepository.kt`, `ui/console/historial/` (rutas `console/activity/{id}/historial`, `console/proyectos/{id}/historial`, `console/vehiculos/{id}/historial`). Nota sin señal en la cola existente; la cola anota el dueño de cada mutación (`ownerKey`) y no reenvía lo de otra cuenta. Sin publicar.
- **iOS:** `Data/ExpedienteModels.swift`, `Data/ExpedienteRepository.swift`, `UI/Core/Historial/` (`HistorialView`, `HistorialStore`, `HistorialReglas`), con secciones en `ActivityCoreDetailView`, `ProyectoDetalleView` y `FlotillaDireccionView`. El CI compiló el commit `472d15552` sin error (`BUILD SUCCEEDED`, informe del 29-11). Las 30 pruebas de `NexaraAppTests/` **no corren**: no están en ningún objetivo de `project.yml`. Sin publicar.
- **Interruptores:** `piloto.expediente` (activo), `piloto.expediente.acceso_dinero` (sin desplegar; apagado: viáticos y gastos siguen en lista roja), `EXPEDIENTE=0`. Con `piloto.expediente` en `apagado` u `observar`, o con `EXPEDIENTE=0`, **nadie puede escribir notas en el Historial**: `POST /api/expediente/:tipo/:id/notas` responde 503 «No se pudo guardar la nota…», porque no se guarda nada. Antes de bajar ese interruptor hay que saberlo.
- **Dónde vive el dato:** filas `EXP` en `audit_logs`. **Se borran a los 90 días** con la purga de la bitácora. Hoy hay 0 filas `EXP` (consulta de solo lectura del 29-11).
- **Falta:** tabla propia `historial_registros` (LOTE.md A1); «Deshacer» desde el historial (el segundo paso); Historial en Android e iOS para cotización, cliente, viático y gasto; reasignar actividad todavía no anota.

### 7.4 Vigilante de reglas

- **Sirve para** revisar cada mañana cosas que **siempre** deben ser ciertas en los datos y contar cuántos registros las rompen. Ejemplos: folios repetidos, jornadas abiertas de antes de ayer, responsables dados de baja, pólizas que no cuadran, facturas con más pagado que total.
- **Código:** `common/vigilante/reglas-vigilante.ts` (11 reglas), `reglas-vigilante-2.ts` (32 reglas) y `vigilante-reglas.service.ts`. **43 reglas** en siete áreas: actividades, asistencia, ventas, personal, almacén, dinero y vehículos. Cada una es un `SELECT` de solo lectura (`esConsultaSegura` rechaza todo lo demás: `;`, comentarios, escrituras, `LIMIT` propio) que devuelve los `id` que la rompen. Corre una por una, con tope de 8 s en la base (`SET LOCAL statement_timeout`); cuenta hasta 50 registros rotos por regla (`hayMas` avisa si son más) y la respuesta enseña como máximo 10 ids de ejemplo por regla. Si una consulta falla, esa regla sale `sin_dato`.
- **Arreglo automático permitido a futuro** (marcadas `arregloSeguro`): **R3, R6, R11, R24, R35 y R36** (6 de 43). Hoy **nadie arregla nada**: es solo un campo informativo, y cada una pediría el sí de Adam antes de habilitarse.
- **Interruptor:** `piloto.vigilante_reglas` (observar). Cron `vigilante:reglas` 07:40.
- **Falta:** guardar hallazgos y una bandeja «Por corregir» (`piloto_hallazgos`, LOTE.md A2: hoy cada revisión empieza de cero y vive en memoria); no existe aviso a nadie; reglas fuera a propósito: R9 (índice único), R29 (llave única de la póliza), la parte de R32 que SQL no puede decidir, y la mejora de R38 para ciclos de jefes de 2 y 3 niveles. Para agregar una regla: una fila nueva, con su consulta probada antes con `nxsql.sh`. La tabla de checadas se llama `"Attendance"` (no `AttendanceRecord`), `service_clients` no tiene `deletedAt` y R10 casi dio falsos positivos por el turno de noche.

### 7.5 Reglas en aprendizaje

Tabla en la sección 3. Código: `common/reglas-nuevas/` (`reglas-nuevas.ts` puro: `REGLAS`, `modoEfectivo`, `decidirRegla`, `ventanaVencida`; `reglas-nuevas.service.ts`: servicio y ruta). **Falta:** conteos persistentes (LOTE.md A3), que el servicio escriba `reglas.<clave>.desde`, y una pantalla.

### 7.6 Idempotencia (notas e interceptor general)

- **Sirve para** que una petición repetida (doble toque, cola sin conexión que reenvía, corte a media petición) no se haga dos veces. Las apps mandan la cabecera `Idempotency-Key` desde hace tiempo.
- **Hallazgo grave que ya existía:** el interceptor general (`common/idempotency/idempotency.interceptor.ts`) **no hacía nada en producción**: corría antes de `TenantInterceptor`, todavía sin `req.companyId`, y salía sin guardar. La tabla `idempotency_keys` tiene **0 filas** (comprobado el 29-11). Producción (`a20852fbc`) sigue con el interceptor viejo.
- **Arreglo (sin desplegar, árbol sin commit):**
  - **Notas del Historial:** `POST /api/expediente/:tipo/:id/notas` lee la cabecera. La misma persona con la misma clave para el mismo registro recibe la nota ya guardada, mismo 201, **sin límite de tiempo**. La clave debe tener de 8 a 120 caracteres seguros; si es inválida se ignora y rige la regla de 30 s. Se guarda su huella (`changes.claveEnvio`, 32 hex), nunca la clave, y no sale en el historial. Dos envíos simultáneos se turnan con `pg_advisory_xact_lock` (probado contra Postgres real: 30 envíos simultáneos dieron 1 fila con candado y de 11 a 30 sin él). No cubre dos notas iguales con claves distintas al mismo instante, ni los envíos sin clave.
  - **Interceptor general** con `piloto.idempotencia` (sin fila = observar): cubre POST, PUT, PATCH y DELETE. Resuelve su propia empresa con `CompanyService.resolveForUser`; en portales, rutas sin sesión o ante cualquier duda no hace nada. Reclama la clave con `INSERT … ON CONFLICT DO NOTHING` sobre el índice único que ya existía. La clave se guarda como `u<id>:<sha256>` (con una llave de API, como `k<id de la llave>:…` y sin persona): una clave de una persona nunca devuelve la respuesta de otra ni de otra empresa. Solo guarda respuestas 2xx; una respuesta vive 24 h; «en curso» vive 120 s. En `activo`, la segunda petición simultánea espera hasta 4 s; si no termina, **425** con `Retry-After` (no 409: las apps descartan el 409 como definitivo). Una clave reutilizada con otros datos da 409 **solo con `piloto.idempotencia` en `activo`**; en `observar` (la posición de fábrica) solo se cuenta (`cuerposDistintos`) y la petición pasa.
  - **No cubre:** rutas de sesión, contraseñas, portales, webhooks, `integra/hik`, `/health`; archivos (`multipart`); cuerpos de más de 1 MB; respuestas de más de 100,000 caracteres o que traen llaves de secreto; las notas del Historial (tienen su propia clave).
- **Apps:** Android e iOS mandan una `Idempotency-Key` por nota, la guardan con la nota encolada y la repiten en cada reenvío (árbol sin commit).
- **Falta:** desplegar y observar con `piloto.idempotencia` en observar unos días (`responseBody.repeticiones` en la fila) antes de activar. El doble toque **simultáneo** de evidencias tampoco se cubre.

### 7.7 Edición simultánea

- **Sirve para** que quien guarda segundo no pise sin aviso lo de quien guardó primero.
- **Contrato (fijo):** el cuerpo de la edición acepta el campo opcional `versionEsperada` = el `updatedAt` del registro tal como lo cargó quien edita (texto ISO). Sin el campo (apps viejas) no se comprueba nada. Con el campo y otro `updatedAt` hay **choque**, y lo decide la regla `edicion_simultanea`: en aprendizaje solo cuenta y la edición sigue; **activa**: responde **409** `{ statusCode, codigo: 'EDICION_SIMULTANEA', code, errorCode, message, actual: { updatedAt, cambiadoPor: { id, nombre } | null } }` y no escribe nada. Con la regla activa, la escritura además lleva el `updatedAt` leído en su `where`, así que no se pisa ni entre la lectura y la escritura. `versionEsperada` nunca se guarda.
- **Por qué hay un filtro por ruta:** el filtro global de errores solo deja pasar `statusCode`, `errorCode`, `code`, `message`, `suggestions`, `timestamp` y `path`; `actual` se perdería. Por eso cada ruta lleva `@UseFilters(FiltroEdicionSimultanea)`.
- **Código:** API `common/edicion-simultanea/` (`edicion-simultanea.ts`, `filtro-edicion-simultanea.ts`, `version-esperada.ts` con el decorador `@VersionEsperada()`); web `lib/edicion-simultanea.ts` y `proyectos/_componentes/AvisoEdicionSimultanea.tsx` («Ver lo nuevo» / «Guardar de todos modos»).
- **Qué rutas la aceptan (sin desplegar):** `PATCH /api/proyectos/:id`, `PUT /api/cotizaciones/:id`, `PATCH /api/vehicles/inventory/:id`, `PATCH /api/activities/:id` y, en el árbol sin commit, `PUT /api/vehicles/ficha/:id`.
- **Qué pantallas la mandan:** el proyecto (cabecera y ficha), desde `472d15552`; el vehículo (`erp/vehiculos/nuevo`, en edición) y el editor de cotización (autoguardado, encadena la versión de cada guardado propio y se detiene ante el 409) en el árbol sin commit.
- **Qué queda inerte, y por qué:**
  - **Actividades:** la tabla `Activity` **no tiene columna `updatedAt`**, así que `GET /api/activities/:id` no trae versión, la web no manda nada y la guardia no actúa. El cableado de la API y de la web está hecho; se enciende solo cuando exista la columna (migración: pide OK de Adam, sección 9) y `SELECT_ACTIVIDAD_ANTES` pida `updatedAt`.
  - **Android:** la app no edita la cabecera del proyecto (solo llama `PATCH proyectos/{id}/estado`, que no acepta versión), así que no aplica.
  - **iOS:** sin confirmar.
- **Precaución antes de activar:** el cron `cotizaciones:seguimiento` (10:00, lunes a sábado) movía el `updatedAt` de los borradores sin que una persona los tocara, y el editor lo habría tomado por choque. El árbol sin commit ya lo corrige (`seguimiento-cotizacion.service.ts` conserva el `updatedAt`); **no activar la regla hasta que eso esté desplegado**.
- **Falta:** columna `Activity.updatedAt`; probar en navegador y en teléfono (nada se vio fuera de pruebas).

### 7.8 Escalación de aprobaciones (sin desplegar)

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
- **Falta:** el cron corre de 15:00 a 19:55, así que solo alcanza a quien sale entre las 15:30 y las 20:00; quien sale antes (sábado de medio día, turno de mañana) o después no lo recibe. El horario se lee de `user.horario` y no de las plantillas ni del horario por día: **revisarlo antes de activar**.

### 7.12 Programar actividades de un proyecto por día

- **Sirve para** crear de una vez las actividades de las etapas de un proyecto. Estaba roto desde el 20-11: mandaba el periodo entero y la API respondía 422 a cualquier etapa de más de un día.
- **Código:** API `projects/proyecto-programacion-dias.ts` (puro) y `proyecto-programacion.service.ts`; ruta `POST /api/proyectos/:id/programar-actividades`. Crea **una actividad por día de trabajo** (lunes a viernes; título «… · día i de n»; serie `proy-<id>-e<hito>[-s<sitio>]`; 420 min fijos), omite los días ya cubiertos, sigue si un día falla (`fallidas` en la respuesta) y manda **un** aviso por persona. Tope de 200 por vez, contado por día. Web: `erp/proyectos/_componentes/ProgramarActividades.tsx`.
- **Sin interruptor** (es una corrección). **Falta:** no se probó contra Postgres real; antes de usarlo en producción, probar con un proyecto de la empresa Demo. Los festivos no se tratan.

### 7.13 Aislamiento entre empresas

- **Qué es:** el middleware de Prisma filtra por empresa solo los modelos de `common/tenant/tenant-models.ts` (`TENANT_SCOPED_MODELS`). Las **58 tablas** con `companyId` que no están ahí viven en `common/tenant/modelos-fuera-de-alcance.ts`, cada una con su clase y su nota: `GLOBAL` (de la plataforma), `POR_PADRE` (solo se llega por un padre ya filtrado), `FILTRA_A_MANO` (toda consulta lleva `companyId`) o `FUGA` (hay una consulta alcanzable desde otra empresa).
- **Estado:** en el commit `472d15552` quedaban **12 FUGAS** (tope `FUGAS_MAXIMAS = 12`). En el árbol sin commit quedan **0** (tope 0): 4 GLOBAL, 18 POR_PADRE, 36 FILTRA_A_MANO. Las cerradas: H1 y H2 (Integra y NOC), H3 (reglas comerciales), H4 (sumar, reasignar o pedir apoyo a gente de otra empresa), H5 (banderas de laboratorio), N1 (defensa de las claves de plataforma) y N2 (el filtro «empresa si no es nula»). La del NOC era **viva** con los datos de demostración. Detalle por fuga en `C:/dev/datos/proyectos-claude/nexara/ola2-historial/tablas-empresa-2026-11-29.md`.
- **Cómo agregar una tabla con `companyId`:** (1) si sus consultas deben filtrarse solas, agregarla a `TENANT_SCOPED_MODELS`; si no, agregarla a `MODELOS_CON_EMPRESA_FUERA_DE_ALCANCE` con su clase y una nota que diga por qué es segura. La prueba `modelos-fuera-de-alcance.spec.ts` lee `schema.prisma` y **falla** si una tabla con `companyId` no está en uno de los dos lugares, si la lista tiene sobrantes o si las FUGA pasan del tope. No hay estado «pendiente». (2) Meter una tabla al filtro automático cambia lo que devuelven sus consultas: hacerlo de una en una y con prueba. (3) Una tabla de mucho volumen que escriba Piloto debe sumarse a `AUDIT_EXCLUDED` en `prisma/prisma.service.ts`, o cada escritura deja una fila en `audit_logs` y difunde `entity:updated` a toda la empresa. (4) Las consultas de crons y servicios sin petición **no se acotan solas**: pasar el `companyId` a mano (`companyWhere`) o usar `withTenantBypassAsync` a propósito (trampa 1 de la sección 10).

### 7.14 Otras piezas ya construidas

| Pieza | Qué es | Dónde | Interruptor |
|---|---|---|---|
| Interruptor único | El lector de `system_settings` de todo Piloto, más `destinatarios.ts` (a quién avisar: `direccionReal` = CEO, Director Administrativo y Director de Operaciones de UNA empresa) y `base-desechable.ts` (pruebas contra Postgres desechable con `NEXARA_PRUEBAS_URL`) | `common/piloto/` | — |
| Pulso | Latido de las 66 tareas programadas (65 en producción), vigilante, `GET /api/pulso/tareas`, fallos de la cola | `pulso/`, `common/cron/` | `pulso.vigilante`, `PULSO_LATIDO=0` |
| Compuerta de IA | Corte de circuito: 3 fallos seguidos de llave, token, proyecto o presupuesto abren la caída; una sonda de 16 tokens la cierra. Tarjeta a desarrollo cuando cae y cuando vuelve; `GET /api/ai/salud`; frase en español sencillo cuando la IA no está | `ai/claude/compuerta-ia.ts`, `guardia-ia.service.ts`, `ai/salud/` | `ia.compuerta.modo`, `ia.aviso_direccion.modo` |
| «Deshacer» | Aviso de 5 s con «Deshacer» al asignar actividades y pedir o asignar viáticos; la API acepta 15 s a quien lo hizo y después solo a un superior; los avisos esperan 7 s | `deshacer/`; web `components/AvisoDeshacer.tsx`; Android y iOS | `DESHACER_AVISO_MS` |
| Versión visible | `version` y `construidoAt` en `/api/health/live`; `version.json` en la web | `common/version.ts` | — |
| «Mis actividades» rápido | La consulta pide solo lo que se muestra | `me/lo-que-se-muestra.ts` | — |
| Cierre exacto de la jornada (sin desplegar; en corrección el 29-11) | La jornada se cierra con `updateMany({ where: { id, isOpen: true } })` (`cerrarJornadaUnaVez`): la petición que pierde no suma minutos. `reconcileOpenDay` ya no acota la salida al día de calendario (en turno de noche, un segundo toque reabría la jornada y sumaba otra vez) | `attendance/attendance.service.ts` en el commit `472d15552` | Ninguno (es una corrección) |

**Cambios que la gente nota aunque todos los interruptores estén apagados** (son correcciones, no tienen interruptor; todos sin desplegar):

- **Autorizar o pagar a la vez el mismo viático o gasto.** Antes, dos personas podían escribir dos veces; ahora la segunda recibe «Este viático (o gasto) ya fue actualizado por otra solicitud», y pagar un gasto que ya se pagó responde con el gasto ya pagado. Está en `expenses/expenses.service.ts` y `viaticos/viaticos.service.ts` (en viáticos, tres de esos candados ya estaban en producción y el nuevo cubre «marcar pagado»; en gastos es nuevo).
- **Cierre exacto de la jornada** (fila de arriba): la petición que pierde la carrera ya no suma minutos (en corrección el 29-11).
- **Cotizaciones en seguimiento:** el cron `cotizaciones:seguimiento` ya no mueve el `updatedAt` de los borradores (árbol sin commit); importa para la edición simultánea (7.7).

---

## 8. Lista roja

### Lo que Piloto nunca hace solo

| Cosa | Cómo está cerrado |
|---|---|
| **Pagos y nómina** | Los tipos `Viatico`, `Expense`, `EmployeePayment` y `User` son `rojo: true` en `common/registros/tipos-registro.ts`: ningún motor automático (reglas, IA) puede escribir en ellos (`permiteEscrituraAutomatica`). La escalación solo **cuenta** gastos, horas extra, multas y pagos (`avisa: false`). |
| **Minutos de asistencia** | Piloto no suma ni resta minutos. Lo único que tocó fue una corrección (evitar la doble suma). Las reglas R11 y R12 del vigilante solo detectan. |
| **CFDI** | Ningún código de Piloto timbra ni cancela. Los agentes nunca timbran CFDI reales. |
| **Bajas** | La escalación de bajas llega solo a quien ya las decide y no sube más (`maxNivel: 1`). El vigilante solo detecta (R36, R39). |
| **Mensajes a clientes** | La escalación nunca avisa a un cliente. Nada de Piloto le escribe a un cliente. |
| **Aprobar o rechazar** | La escalación y el vigilante nunca aprueban ni rechazan. |
| **Corregir datos** | El vigilante solo lee (`SELECT`). «Arreglo seguro» es solo una marca informativa. |
| **Vigilar personas** | Se vigilan cosas, no personas (hasta revisar el aviso de privacidad). La caja negra cuenta personas distintas, nunca quién. |

### Lo que siempre pide el sí de Adam

- **Migraciones** (toda migración en `main` se aplica en el siguiente despliegue de cualquier sesión: no subirla a `main` antes del sí).
- **Borrar datos de producción** (por ejemplo, el ruido de `audit_logs` e `integra_push_events`; con respaldo). Esto incluye `POST /api/audit/purge` (purga manual de la bitácora, que no se recupera), bajar `audit.retencion_dias` y poner `INTEGRA_DETECCION_DIAS`.
- **Publicar las apps** en App Store o Google Play.
- **Mover equipos de Integra:** el script `apps/api/scripts/integra-recablear-equipos.cjs` **puede escribir en los 16 equipos físicos**, no se ha corrido y pide OK expreso y alguien presente. Por omisión **no escribe**: es una simulación de solo lectura que dice qué equipos cambiarían; para escribir hacen falta las dos banderas juntas `--escribir --ok-de-adam`. Su pareja de lectura es `integra-leer-equipos.cjs`.
- **Desplegar con migraciones.**
- **Subir una regla de aprendizaje a activa**, o un interruptor a `activo`. Subir de nivel lo decide Adam, nunca sola la máquina.
- Ninguna foto de clientes va a la IA sin permiso.

---

## 9. Lo que espera decisión de Adam y deudas conocidas

### 9.1 Decisiones de Adam hoy

| Decisión | Referencia |
|---|---|
| **Tablas nuevas, bloque A** (recomendado hoy; en LOTE.md se numeran A1 `historial_registros`, A2 `piloto_hallazgos` y A3 `regla_nueva_conteos`): Vacías, sin tocar nada existente, SQL probado en Postgres desechable con las 273 migraciones. | `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/LOTE.md` (plan de uso en `plan-de-uso.md`, SQL en `migracion.sql`, vuelta atrás en `deshacer.sql` y `devolver-historial.sql`) |
| **Tablas nuevas, bloque B** (recomendado después): `pendientes_registro`, `eventos_salida` (bandeja de salida; cambia cómo se entregan los eventos). | Igual |
| ¿El historial se guarda sin fecha de borrado? (se propone que sí y revisarlo a las 500 mil filas) | LOTE.md, pregunta 3 |
| **Columna `Activity.updatedAt`** (enciende la edición simultánea de actividades). | `apps/api/prisma/schema.prisma` (`model Activity`); informe `olas-2-4-construccion-2026-11-29.json` |
| **Tablas ya diseñadas que siguen esperando:** Pulso (`tareas_estado`, `tareas_corridas`, `cola_fallos`, `despliegues`) y libro de IA (`ia_uso_diario`, `ia_topes_funcion`). Si se aprueban el mismo día, una migración por tema. | LOTE.md, «Lo que ya estaba diseñado» |
| **Activar reglas** cuando haya datos: `idempotencia_*`, `recordatorio_cierre` (revisar antes el horario por día), `edicion_simultanea` (solo después de desplegar la corrección del cron de cotizaciones). | Sección 3 |
| **Encender interruptores:** `pulso.vigilante` (observar), `ia.aviso_direccion.modo` (observar y confirmar que la empresa predeterminada de gerencia es la correcta), `salud.<id>.exigido`, `piloto.escalacion` (activo), `piloto.idempotencia`, `piloto.expediente.acceso_dinero`. | Sección 2 |
| **Integra:** correr o no `integra-recablear-equipos.cjs` (16 equipos); los eventos llevan en cero desde mediados de noviembre (14 o 15-11, según la fuente); sincronizar Traefik (`deploy/traefik/nexara.yml`, el despliegue de código no lo hace); `INTEGRA_DETECCION_DIAS`. | Memoria `integra-eventos-sin-gente-y-nvr`; RELEVO 29-11 (ola 1) |
| **Correr el relleno de complejidad** (rango 713 a 840). | 7.10 |
| **Confirmar cuáles son las 10 tareas críticas** (las que ponen el semáforo en rojo si fallan), **los días de retención de la bitácora** (hoy 90) y **poner la política de memoria de Redis en `noeviction`** (que no tire trabajos cuando se llena; la salud avisa si no lo está). | RELEVO 28-11 (pulso) |
| **Decidir quién revisa al director de operaciones.** Hasta que Adam lo decida queda abierto el pendiente «nadie revisa al revisor» de la tanda 11 (qué pasa cuando lo que espera una revisión llega al último de la cadena). | RELEVO 28-11 (tanda 11, pendiente `arreglos-chicos#5`) y `C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/plan-ola1-detalle.md` («Nadie revisa al revisor») |
| **Los 16 pasos sembrados del motor de flujos sin aprobador.** | 7.8 |
| **Publicar las apps** de Android e iOS con el Historial. | Skill `publicar-apps-tiendas` |

### 9.2 Deudas conocidas

| Deuda | Referencia |
|---|---|
| El Historial vive en `audit_logs` y se borra a los 90 días hasta que haya tabla propia. | LOTE.md A1 |
| Los hallazgos del vigilante no se guardan; sin bandeja ni aviso. | LOTE.md A2 |
| Los conteos de las reglas se reinician en cada despliegue; nadie escribe `reglas.<clave>.desde`. | LOTE.md A3; sección 3 |
| Sin pantalla propia para los interruptores de Piloto (el Centro de control no existe). Solo sirve la pantalla genérica de parámetros del ERP, con su trampa de categoría. | PROPUESTA.md, ola 2; sección 1, punto 9 |
| `HEALTH_READ_TOKEN` sin poner (las rutas de salud dan 404) y sondas del monitor sin hacer. | 7.2 |
| `respaldo` de la salud siempre «desconocido». | `health/salud-integraciones.ts` (`evaluarRespaldo`) |
| `ia.topes.modo` y las 5 claves de `CLAVES_PILOTO` sin consumidor. | Sección 2.3 |
| Los cupos diarios de la IA viven en memoria (se reinician con cada despliegue). | RELEVO 28-11 (`compuerta-ia#2`) |
| La llave de la puerta de IA es de tipo `sk-ant-usr` y podría vencer hacia el 28-12-2026 (hipótesis, sin confirmar). | Memoria `puerta-ia-llave-revocada-2026-11-21` |
| Doble toque simultáneo de evidencias no cubierto; dos notas iguales con claves distintas al mismo instante no cubiertas. | RELEVO 29-11 (ola 1); 7.6 |
| Asistencia: cierre automático de las 23:30 que gane por milisegundos deja sus minutos; revisores reportaron que una checada de salida con hora futura puede impedir reabrir una jornada legítima (propuesta: tope `lte: new Date()`). **En corrección el 29-11.** | `C:/dev/datos/proyectos-claude/nexara/ola2-historial/olas-2-4-segunda-tanda-2026-11-29.json` (`escepticos_asistencia`) |
| Vigilante: reglas R9, R29, ciclos de jefes y parte de R32 fuera. | 7.4 |
| Tests de iOS (`NexaraAppTests/`) sin objetivo en `project.yml`; los avisos de Swift 6 en `OfflineSyncCoordinator.swift`. | 7.3 |
| Android e iOS: todavía no leen el campo `code` de los rechazos de la API ni distinguen el mensaje nuevo cuando la IA no puede sugerir la complejidad (solo muestran el texto tal cual). Entra en la próxima versión de las apps, la 1.6. | RELEVO 28-11 (`compuerta-ia#5`) |
| Programar actividades por día sin probar contra Postgres real; festivos no tratados. | 7.12 |
| Escalación: aviso duplicado posible con dos procesos; se repite si la persona borra el aviso. | 7.8 |
| «Deshacer» desde el historial y botón «Deshacer alta» para superiores en la ficha. | RELEVO 28-11 («Deshacer») |
| La web nunca se vio con datos en navegador ni las apps en teléfono: está cubierta por pruebas y lectura de revisores. | RELEVO 29-11 |

---

## 10. Trampas para quien programe aquí

1. **Promesa perezosa y bypass de empresa.** `withTenantBypassAsync(() => prisma.x.findMany())` **no quita** el filtro de empresa: una consulta de Prisma corre al esperarla, no al crearla. Escribir siempre `withTenantBypassAsync(async () => { return await prisma.x.findMany(...); })`. Por eso `GET /api/audit/caja-negra` respondía siempre vacío (`common/tenant/tenant-context.ts`, `bypass-consultas-perezosas.spec.ts`).
2. **`CONSOLE_ADMIN` no es plataforma.** Lo tienen el CEO y la dirección de **cada** empresa. Lo que cruza empresas pide además `esSuperAdmin` (`common/tenant/module-policy.ts`). Nadie tiene `roleKey` `super_admin`: super administrador es una cuenta de plataforma o equivalente a CEO por correo (`common/platform-accounts.ts`, `auth.service.ts`).
3. **Ruta nueva bajo `/api` pide renglón en `common/rbac/url-matrix.ts`**, o la matriz la niega antes de llegar al servicio (solo dirección podía abrir el historial).
4. **Cron nuevo pide catálogo.** `name` único en todo el repo, cuerpo dentro de `runScheduledJob('<nombre>', …)`, fila en `tareas-catalogo.ts` con el mismo horario (la clave es el nombre que se pasa a `runScheduledJob`, no el `name` del `@Cron`). Un interruptor va **dentro** del trabajo, no antes: apagada a propósito, la tarea debe seguir latiendo. Lo hace cumplir `tareas-catalogo.spec.ts`. No poner `ScheduleModule.forRoot()` en un módulo: usar `tareasProgramadas()` de `common/relevo.ts`.
5. **El filtro global de errores descarta campos del cuerpo.** Solo deja `statusCode`, `errorCode`, `code`, `message`, `suggestions`, `timestamp`, `path`. Si el cliente necesita más (`actual` del 409), la ruta lleva su propio `@UseFilters`.
6. **El `ValidationPipe` global usa `whitelist` y `forbidNonWhitelisted`:** un campo nuevo en el cuerpo (`versionEsperada`) sin su decorador responde 400.
7. **El interceptor de idempotencia corría antes que el de empresa** (orden real: StripSecrets, JornadaAbierta, MutationAudit, Idempotency, Tenant): `req.companyId` aún no existía. No depender del orden de los interceptores globales.
8. **Un interruptor es del proceso, no de una empresa.** `leerModoPiloto` lee cualquier fila con esa clave. Y la tabla `system_settings` tiene un índice único viejo sobre `key` sola: no hay «una fila por empresa» para la misma clave. La fila queda con la empresa de quien hizo el `PUT`.
9. **Una fila ilegible apaga un interruptor pero deja de fábrica una regla.** No mezclar las dos semánticas.
10. **Las consultas de crons no se acotan solas.** Sin petición no hay empresa: pasar `companyId` a mano. Un `companyId` ausente da lista vacía en `destinatarios.ts` a propósito (Prisma ignora un filtro `undefined` y traería a todas las empresas).
11. **Las bitácoras no guardan el valor anterior** (0 de miles de filas): el historial real vive en `EXP`. Y muchas escrituras son `BULK_UPDATE` sin id.
12. **Cada escritura de un modelo no excluido deja una fila en `audit_logs` y difunde `entity:updated` por socket** a toda la empresa. Una tabla de volumen nuevo se agrega a `AUDIT_EXCLUDED` (`prisma/prisma.service.ts`).
13. **`pg_try_advisory_lock` no sirve con el pool de Prisma.** Para serializar, `pg_advisory_xact_lock` dentro de una transacción (el patrón de nómina y de las notas).
14. **Prisma corta en 5,000 filas sin avisar** (`findMany` sin `take`). `limit` de las listas de la API: 100.
15. **`Activity` no tiene `updatedAt`.** `service_clients` no tiene `deletedAt`. La tabla de checadas es `"Attendance"`, no `AttendanceRecord`. `kpi-snapshot` buscaba `EN_PROGRESO` (el estatus real es «En Proceso»).
16. **Las apps publicadas eligen pantalla leyendo palabras del mensaje de checada** (`FRASES_QUE_LAS_APPS_LEEN`): cambiar un texto de `attendance/mensajes-checada.ts` puede romper una pantalla de la app. Hay prueba que lo vigila.
17. **Un 409 tiene dos significados** en la web: «edición simultánea» (con `codigo`) y los de siempre (clientes repetidos, jornada sin abrir). Solo el primero abre el aviso «Ver lo nuevo».
18. **El contenedor de relevo no corre tareas** (`NEXARA_RELEVO=1`) y los contadores en memoria se reinician con cada despliegue.
19. **`.next/types` guarda tipos de páginas borradas** y hace fallar el `tsc` de la web: borrar `apps/web/.next/types` y volver a correr. `build:server:lowmem` ignora los tipos: la puerta de calidad es `npm run build:server` o `npx tsc --noEmit`.
20. **Probar una pantalla con `next dev` local en esta laptop no sirve** (minutos por página y la sesión falsa no hidrata): usar pruebas del componente o producción con una sesión real. Un Postgres desechable propio (`NEXARA_PRUEBAS_URL`, puerto libre) para lo que toque datos; confirmar con `show data_directory` antes del primer `createdb` (otra sesión puede estar usando el puerto).
21. **Prueba roja conocida y ajena:** `common/time/vence-al-terminar-su-dia` falla en Windows por la barra invertida de las rutas. Cualquier otra roja es tuya.
22. **Un valor que Piloto escribe con `activo` en el Historial no se pierde al apagar**, pero puede dejar de verse: la tabla propia exigirá copiar de regreso (`devolver-historial.sql`) antes de bajar el interruptor.
23. **Los textos del historial no llevan nombres de campos técnicos ni importes a quien no ve precios.** Si agregas un campo seguido, decláralo con su clase de valor y, si es dinero, que lo oculte quien no ve montos; si es de otro modelo con su propia puerta, en `camposAnexos`.
24. **El middleware de Prisma audita con autor** lo que corre dentro de una petición; la sincronización sin autor (CT, Integra) se excluyó a propósito (`AUDIT_SYNC_SIN_AUTOR`).

---

## 11. Cómo se despliega y cómo se comprueba

Los accesos al servidor **no se escriben aquí** y nunca se versionan. Ir a: memoria `hetzner-acceso-y-dns`, `nexara-despliegue-sin-corte`, `nexara-clon-verificacion-y-ip-ban`, la skill `infra-produccion` y `C:/dev/scripts/ai-os/AUTONOMY.md`. Quien despliega es quien tenga el visto bueno de Adam para ese despliegue.

**Antes**

1. `main` limpio y publicado; `tsc` de API y web en cero; jest de la API y vitest de la web en verde (excepto la roja conocida).
2. Revisar migraciones: `git diff --name-only <commit en producción>..HEAD -- apps/api/prisma` debe salir vacío. **Si no, es un despliegue con migraciones: pide el sí de Adam.**
3. Revisar con agentes independientes lo que toca datos o dinero antes de desplegar (en un día de trabajo encontraron 33 defectos que las pruebas propias no vieron).

**Desplegar (sin corte)**

- Se usa el script del servidor `/root/desplegar-cuando-libre.sh` (o `/root/deploy-api-web.sh`), que llama a `deploy/reiniciar-sin-corte.sh`: un contenedor de relevo atiende bajo el mismo alias mientras se recrea el principal. **No usar `docker compose up -d`** (el comando común para recrear contenedores): la API se quedaba sin servicio 21 s.
- **Para que la versión salga en `/api/health/live`** hay que exportar `GIT_SHA` y `BUILD_TIME` antes del script (ese script no los pone; `deploy/update.sh` sí).
- **El script del servidor no corre migraciones.** `deploy/update.sh --with-migrate` sí corre `prisma migrate deploy`, después de reiniciar la API; el orden del script `/root/deploy-migrar-sin-corte.sh` (fuera del repo) no se pudo leer. Por eso todo código nuevo debe nacer con su interruptor apagado y tolerar que su tabla aún no exista.
- `deploy/traefik/nexara.yml` **no** se sincroniza con el despliegue de código: hay que aplicarlo aparte.
- No editar un script de `bash` del servidor mientras corre un despliegue.
- Revisar `df -h` antes (el disco venía alto).

**Comprobar**

1. `curl -s https://api.nexara.com.mx/api/health/live` → `version` igual a `git rev-parse --short=8 HEAD` del commit desplegado.
2. `https://app.nexara.com.mx/version.json` → `sha` completo del commit de la web.
3. Si no aparece `API_LISTO` o `WEB_LISTO`, la imagen nueva no arrancó y **sigue corriendo la versión anterior**: leer el log.
4. Log de arranque sin errores. La línea `[shutdown] server closed gracefully` (al apagar un contenedor) ya existe en la versión de producción y **no distingue** una versión de otra. Lo nuevo de `472d15552` es el tope `SHUTDOWN_HOOKS_MS`: solo si el cierre se pasa del tope aparece `app.close() did not finish within … ms; exiting anyway`. Para confirmar que corre el código nuevo, usar el paso 1 (la versión de `/api/health/live`).
5. Las rutas nuevas deben existir y pedir sesión: sin sesión, 401 (por ejemplo `GET /api/escalacion/resumen` hoy da 404 porque no está desplegada; después debe dar 401).
6. Las pantallas nuevas se ven con una sesión real (web a 390 y 1536 px). Nada de lo del 29-11 se vio todavía en navegador ni en teléfono.
7. Comprobar que ningún interruptor cambió de posición por el despliegue: la consulta de la sección 4 debe seguir igual.

**Apps:** Android e iOS no se publican con el despliegue del servidor. Publicar pide el sí de Adam y la skill `publicar-apps-tiendas`; el CI de iOS compila en una Mac de GitHub al subir.

---

## 12. Estado de verificación y lo que no se confirmó

- Verificado en la tanda del 29-11 (informes de los programadores, no repetido aquí): tsc de API y web en cero; jest de la API completo (8,960 pasan, una roja conocida); vitest de la web (2,743); Gradle de Android (1,361). Producción comprobada con consultas de solo lectura el 29-11.
- **No confirmado:** que iOS cumpla la edición simultánea; el orden interno de `/root/deploy-migrar-sin-corte.sh` y de los scripts del servidor (no están en el repo); si `GET /api/ai/salud` responde 200 con una sesión real de dirección general o de desarrollo (por el código sí: son super administrador y la guardia las deja pasar sin mirar `console.admin`; falta probarlo con la sesión, que es de Adam); la hipótesis del vencimiento de la llave de la puerta de IA a los 30 días; el horario por día de quienes salen distinto a su `WorkSchedule` frente al aviso antes del cierre.
