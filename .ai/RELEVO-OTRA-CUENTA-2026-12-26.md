# Relevo para la otra cuenta · 26-12-2026

Escrito por claude-code (nube, hilo «Preparar relevo para la otra cuenta») con lo que había a las 02:20 México (08:20 UTC).
Adam lo pidió así: «Dime exactamente dónde te quedaste y qué es lo que falta y en qué archivos están y todo […] para que la otra cuenta siga desde donde te quedaste.»

Este repositorio es público. Los detalles privados (nombres, nómina, clientes) y los planes completos están en la laptop de Adam, en
`C:\dev\.ai\conversaciones\nexara\relevo-2026-12-26\`; empieza por su `LEEME.md`.

## 1. Lo primero que hay que hacer

1. `git fetch origin main` y lee las entradas de arriba de `.ai/RELEVO.md`. Si dicen algo más nuevo que este archivo, mandan ellas.
2. **La cuenta que escribe esto no se ha detenido.** Pregúntale a Adam qué parte tomas y anótalo en `.ai/RELEVO.md` antes de tocar código, para que no trabajen dos en lo mismo.
3. Trabaja en un clon nuevo (`C:\dev\temporal\<nombre>\` o la nube). No uses ni limpies `C:\dev\apps\NEXARA-app` (ver punto 9).
4. Siguiente paso exacto del trabajo abierto: ver en verde el CI 51919495708 (commit 96a6c00e, sobre todo «iOS · compilar»), sacar capturas nuevas de las apps y comparar Android con iPhone (punto 3).

## 2. Dónde está cada cosa

| Qué | Estado |
|---|---|
| `main` | 96a6c00e es el último cambio de código. Lo de esta cuenta está subido; no hay ramas ni PR abiertos |
| Servidor y web | c77a9aeb desde las 02:18 México (08:18 UTC), sin migraciones y con el OK escrito de Adam. El registro terminó sin errores; la vigilancia de 5 minutos la cierra el hilo que publicó, en `.ai/RELEVO.md`. Para regresar: `:prev` = 23ad5ef3 y respaldo `nexara-20261226-081039-antes-c77a9aeb.dump` |
| Apps en tiendas | 1.5.8 en revisión en las dos (Android 33; iOS 27, iPhone y iPad). Última lectura: 26-12 04:36 UTC. Se publican solas al aprobarse |
| Siguiente versión de las apps | Android 34 / iOS 28. No está generada. Necesita el OK escrito de Adam |

Ninguna publicación desde el 25-12 se probó con una sesión real iniciada. Desde 23ad5ef3 las listas y totales ya no se cortan, así que pueden cambiar los totales de Facturación, buzón del SAT, saldo de proveedores y costo de proyectos: hay que verlos.

## 3. Apps: lo que está en `main` y no en las tiendas

Rutas base. Android: `apps/mobile-native/android/app/src/main/java/mx/nexara/mobile/nativeapp/`. iOS: `apps/mobile-native/ios/NexaraApp/`.

- **Centro de control completo** (e26f1e2b): pestañas Resumen, Reglas y Empresa. 15 de 15 tareas de dirección en capturas, en las dos. Android `ui/console/control/`, `data/api/ControlApi.kt`, `data/console/ControlRepository.kt`. iOS `UI/Core/Control/`, `Data/ControlRepository.swift`.
- **Ficha de la persona en Asistencia** (de9cdc14, CI verde): `ui/console/screens/ConsoleAttendanceScreen.kt` y `UI/Core/Asistencias/AsistenciasEquipo.swift`.
- **«Nueva reunión» y «Editar la reunión» como hoja** (96a6c00e, falta ver el CI verde): `ui/console/reuniones/NuevaReunionScreen.kt`, `ui/console/ConsoleNavHost.kt`; `UI/Core/Reuniones/NuevaReunionView.swift`, `ReunionesView.swift`, `ReunionDetalleView.swift`.
- **Una lista que no cargó ya no se ve como vacía** (2c6eaedc; en la web ya está publicado): Android `data/api/ListaDeApoyo.kt`, iOS `UI/Enterprise/NxAvisoDeApoyo.swift`, web `useListaDeApoyo`.
- Todo lo demás posterior a la 1.5.8 (`git log`).

**Falta para sacar la siguiente versión:**
1. CI de `main` en verde.
2. Capturas con `android-perfiles.yml` e `ios-perfiles.yml` (modo `recorrido`, `tareas` o `fallas`; pantalla `telefono`, `tableta` o `tableta-vertical`). Quedan en `docs/perfiles-capturas/`.
3. Láminas y novedades de tienda, enseñárselas a Adam y obtener su OK escrito.
4. `android-play.yml`, `ios-testflight.yml` (con `soloIphone=false` siempre: iPad ya va en la tienda) e `ios-revision.yml`.

**Funciones pendientes:**
- Elegir a quién le suena cada área de llamadas: solo está en la web (`apps/web/app/(panels)/erp/settings/llamadas/page.tsx`). En las apps, `LlamadasApi.kt` y `LlamadasRepository.swift`.
- Plantillas de cotización en dólares: `apps/web/app/(panels)/erp/cotizaciones/_editor/ElegirPlantilla.tsx` y sus pantallas en las apps.
- Supervisión de ventas, finanzas y arquitecto solo se lista a sí misma: `ui/console/supervision/`, `UI/Core/Supervision/`.
- Revisar que el técnico tenga a la vez «Nueva actividad» y «Auto-asignarme»: `CoreActivityFormScreen.kt`, `CoreActivityFormView.swift`.
- Documentos de proyecto, «Abrir» y «Descargar» juntos: `ui/console/documentos/`, `UI/Core/Documentos/`.
- Web: Usuarios y Plantilla usan los selectores del navegador (`apps/web/app/(panels)/erp/users/page.tsx`, `hr/`).
- Sin probar: teléfonos y tabletas reales, permisos negados, app cerrada a la mitad, modo avión, y tres tareas de cámara en iPhone.

## 4. Otros trabajos abiertos

**Facturación y contabilidad.** La integración con Facturama está completa y en producción: `apps/api/src/pac`, `apps/api/src/accounting`, guía en `docs/CFDI-GO-LIVE.md`. El 24-12 Facturama contestó 401; lo más probable es que falte activar el plan anual de la API. Adam dijo que ese pago va después: no insistir. Cuando esté: crear las series A y P, una sola factura real con su OK y comprobar la consulta al SAT. No soportado: público en general, extranjeros, IEPS y pago en moneda distinta. Falta el campo de tipo de cambio en «Preparar CFDI» y la e.firma.

**Creación de actividades.** `apps/api/src/activities/suministro.ts`, formulario web `OpsActivityForm.tsx`; los permisos por rol (`SELF_BY_ROLE`) están repetidos en web, Kotlin y Swift y deben cambiar juntos. Tres actividades esperan una respuesta de Adam (punto 5).

**Portal de clientes y salas.** `apps/api/src/salas/`, `apps/web/components/chat/SalaCarriles.tsx`, `components/servicios/SalaPortal.tsx`. La etapa 3 ya está en producción. Falta: autorrevisión nocturna, mover un mensaje de carril con reescritura de la IA, etiqueta del carril en «Todo», comprobar los adjuntos del chat del portal (podrían dar 404) y probarlo en un teléfono.

**Asignar o pedir vehículos, viáticos, herramientas y material.** Completo y en producción; falta que lo use una persona real. `apps/api/src/asignaciones`, web `components/asignar`, Android `ui/console/asignar`, iOS `UI/Core/Asignar`.

**«Corregir» en cada módulo.** En producción. `apps/api/src/correcciones/modulos/`.

**Perfiles por voz con IA.** En producción, falta probar con IA y dictado reales. `apps/api/src/ai/perfil/`, `apps/api/src/common/rbac/partes-del-perfil.ts`.

**Llamadas y videollamadas.** Publicadas y encendidas. La llamada de prueba real está en pausa por Adam hasta que el personal actualice la app: no pedírsela.

**Google Maps.** La web funciona con su llave. Falta comprobar la de Android con la siguiente versión y, después, retirar la anterior con OK de Adam. No correr `scripts/subir-secretos-android.ps1` sin actualizar antes `local.properties`.

**Instalador de escritorio.** `apps/escritorio` (leer su README), workflows `escritorio-windows` y `escritorio-mac`. Archivos hechos, en borradores de Releases (`escritorio-v1.0.0`, `escritorio-mac-v1.0.0`). Sin probar: entrar, avisos y compartir pantalla. Espera que Adam lo pruebe y decida si se publica y se firma.

**Nómina.** En producción en la web. Los recibos llegan a correos reales: no hacer pruebas en producción. Antes de pagar hay revisiones pendientes (detalle en la laptop).

**Servidor.** Disco casi lleno: 5.3 GB libres al terminar la última publicación (93 %; suele recuperar unos 3 GB al minuto). Medirlo antes de publicar. El cambio para que las consultas de registros de Docker no se cuelguen está preparado y NO aplicado (plan en la laptop). Mientras, usar siempre `timeout 20 docker logs …`.

**Web pública.** Falta decidir el retiro de imágenes `campo-*-nexara` y `render-*`, retocar la primera vista de Soluciones y Cobertura, y revisar los 404 de `seo_home`, `home_cta` y `seo_contacto`.

## 5. Lo que espera a Adam

1. Entrar con su cuenta y revisar los totales del punto 2.
2. AN-1147: ¿lleva instalación o solo suministro? AN-1149: ¿se da de alta ese cliente en Servicios? AN-1150: ¿para qué cliente son los 110 lectores?
3. Captura de su plan de Hetzner, para saber si el disco se puede ampliar.
4. ¿Se mueven a su laptop los seis respaldos de Nexara del 24-12 (1.2 GB) y se quitan del servidor?
5. ¿Se avisa a la sesión de Black Ticket que su regreso rápido apunta a una imagen ya borrada?
6. Probar el instalador y decidir si se publica.
7. OK para la siguiente versión de las apps, cuando vea las capturas.
8. Que alguien de compras pruebe el módulo Compras.
9. Quién puede ver su propia evaluación, y si se enciende `visibilidad.compartimentada` (hoy apagado).

## 6. Reglas que ya dio Adam

- Solo `main`. Sin ramas, PR ni force-push. `git commit --only` con tus rutas, línea `Agente:` y **sin** coautor de IA.
- Nada a producción ni a tiendas sin su OK escrito para ese commit. Un OK vale una vez. No borrar imágenes ni respaldos de otras apps.
- Nada de contraseñas, llaves ni datos personales en el repo.
- Android e iPhone idénticos, en el mismo commit; si el texto difiere, gana el de la web.
- 25-12: «que todos los parámetros los contenga la aplicación embebidos, bien hechos y acorde al dispositivo […] que no sea botón en botones». El renglón entero abre, sin «Abrir» al lado, y nada manda a la computadora si cabe en el teléfono.
- 25-12: seguir llevando las apps a 10/10 «como si esta fuera 4/10».
- Cada formulario es una hoja: Cancelar arriba, un botón fijo abajo y el motivo si está apagado. Una sola fila de fichas por módulo. Fechas y horas con los campos propios, no los del sistema.
- `NxTokens.kt` y `NxTokens.swift` se generan de `ui-tokens.scss`: no editarlos a mano.
- Las decisiones de un jefe nunca se encolan sin señal. Un dato que no se pudo leer no se muestra como cero ni como vacío.
- Lo que asigna Liz en viáticos conserva sus firmas; lo que asigna dirección nace aprobado. Decidido, no cambiar.
- «Comercial» es solo suministro. Las actividades duran un día.

## 7. Cómo comprobar

- API y web: `npm run typecheck && npm run test`. Las pruebas que piden Postgres se saltan en CI; se corren con `NEXARA_PRUEBAS_URL` en una base desechable.
- Apps: compila el CI en `main`. En la nube no hay SDK de Android ni Swift; `python3 scripts/ios-static-check.py` revisa la estructura de iOS. Cada push cancela el CI anterior: agrupa los de iOS.
- Las pruebas completas y compilaciones largas van en la laptop de Adam, por decisión suya.
- Datos ficticios por perfil: `scripts/perfiles/sembrar.cjs`; fallas a propósito: `averias.py` y `fallas.py`.

## 8. Cómo publicar en el servidor

Leer `docs/PILOTO-MANUAL-DE-TRABAJO.md`, 3.6 a 3.9. Solo desde la laptop de Adam, con `/root/publicar.sh` y commit fijo. Antes: CI verde en ese commit, revisar migraciones, 6 GB libres de disco y unos 3.5 GB entre memoria y swap, y nadie más publicando en ese servidor. Pide a Adam que escriba en tu hilo la frase completa, por ejemplo: «Publica <commit> en producción de Nexara, servidor y web, aunque no tenga el 10/10 del capataz». Un «despliega» suelto o tocar una tarjeta no bastó.

## 9. Trabajo que NO está en `main`: la copia de la laptop `C:\dev\apps\NEXARA-app`

Está en 77b137dee, 8 commits adelante y unos 1,540 atrás de `origin/main`. Los 8 ya tienen su equivalente en `main`.

Lo que sí falta son sus cambios sin commitear: 73 archivos modificados y 6 nuevos, del 6 y 7 de diciembre, de otra sesión. De 553 líneas agregadas, 433 no aparecen en `main`. Son sobre todo ajustes visuales de la web pedidos por el capataz (rondas 11 a 19):
- `components/ui/DataTable.tsx` y `DataTable.module.scss`: las tablas se vuelven lista en el teléfono.
- `app/ui-firma.scss`, `components/base/`, `components/dashboard/`, `components/chat/chat-v2.module.css`, `components/approvals/`.
- Pantallas `users`, `settings`, `contabilidad`, `contabilidad/auditoria`, `vehiculos`, `hr`, `approvals`, `pizarra`.
- `lib/empresa-activa-fetch.ts` y su prueba, conectados en `app/providers.tsx`: agregan la empresa elegida a las llamadas que no la mandan. Hay que ver si `main` ya lo resuelve de otra forma.

Desde entonces `main` rediseñó muchas de esas pantallas, y seis de esos archivos ya no existen ahí: **no aplicar el parche entero**. Revisar pieza por pieza qué sigue haciendo falta. Guardé una copia en la laptop, en `relevo-2026-12-26\copia-cambios-laptop\`; el original quedó intacto. No limpiarlo, ni `reset`, ni `stash`.

## 10. Lo que este relevo no comprobó

No corrí pruebas ni entré a producción para escribirlo. Lo armé con el repo, el CI, la laptop y el reporte de cada hilo. Lo marcado «sin probar» sigue así.
