# Perfeccionar los módulos de NEXARA Core: auditoría por uso real (desde el 29-11-2026)

- **Pedido de Adam (29-11, 23:19):** «te pedí que me perfeccionaras todos los módulos ya existentes. ¿Qué pasó con eso?».
  Viene del hilo «Profesionalizar módulos por perfil y apps» (18-11), que se paró el 21-11 esperando su visto bueno a la
  maqueta de Vehículos (artifact `7qbmJfGA3WopSJPr86bAjS`, de la otra cuenta de Claude; esta cuenta no lo puede abrir).
- **Nexara es UNA empresa.** Al hablar de perfiles, nombrar a las personas: Christian (gerencia@, dueño) y Getzemani
  (dirección general) ven todo; Luis (supervisor general, dir_operaciones) programa y revisa; Liz (vehículos y viáticos);
  Tere (RH); el personal de campo usa lo propio. Ver memoria `nexara-organizacion-2026-11` y `nexara-una-sola-empresa`.
- **Cómo se mide:** conteos en producción con `nxsql.sh` (solo lectura;
  `C:\dev\datos\proyectos-claude\nexara\propuesta-autocorreccion-2026-11-27\herramientas\nxsql.sh`).

## 1. Uso real al 29-11-2026

| Módulo | Registros | Lectura |
|---|---|---|
| Actividades y evidencias | 808 actividades, 817 evidencias, 725 revisiones | Se usa a diario |
| Asistencia y comidas | 1,191 checadas, 596 días, 352 comidas, 80 rechazos | A diario |
| Chat | 860 mensajes | A diario |
| Cotizaciones | 96 (48 en borrador, 16 rechazadas, 12 aprobadas, 10 vencidas, 10 enviadas) | Semanal |
| Reuniones | 12 con grabación (805 partes) | Semanal |
| Proyectos / Clientes | 15 / 45 | Ocasional |
| Vehículos, Herramientas, Almacén, Viáticos, Gastos | 1, 2, 1, 1, 1 | Sin adoptar: faltan datos cargados |
| Aprobaciones de flujo | 0 | Sin uso |

Orden propuesto a Adam (sin objeción todavía): Actividades y evidencias → Asistencia → Chat → Cotizaciones → lo demás
cuando tenga datos.

## 2. Actividades y evidencias: hallazgos

1. **La revisión de evidencias casi no corrige:** de 725 revisiones, 722 aprobadas y 3 devueltas; 621 con 5 estrellas.
   Quién revisa y con cuánta demora (desde que se creó la evidencia): Christian (id 1) 409 revisiones, ~148 h en promedio
   (**corrección:** ese promedio sale de dos aprobaciones masivas, 90 el 30-10 y 129 el 16-11; desde el 17-11 revisa casi solo Luis: 228 sin devolver ninguna, 94 % con 5 estrellas; informe `actividades.md`); Luis (id 7) 229, ~10 h; id 39: 46, ~136 h.
2. **Avisos de geocerca sin cerrar:** 277 en total; 112 justificados y **165 en `ABIERTA`** sin justificación. De esos 165,
   107 ya tienen `returnedAt` (la persona volvió a la zona). **No es un error de pantalla:** web, Android e iOS leen
   `abierta` (= sin regreso) y muestran «Regresaste a las …»; `status` solo dice si se justificó. Los que de verdad quedan
   sin regreso y sin justificar son 58. Por distancia: 21 a
   menos de 500 m, 59 de 0.5 a 2 km, 30 de 2 a 10 km y 55 a más de 10 km. Dos personas (ids 58 y 57) suman 80 de los 165.
   Código: `apps/api/src/activities/geofence/activity-geofence.service.ts` (`evaluarActividad` marca `returnedAt` pero no
   cambia `status`).

## 3. Siguiente paso exacto

- Leer cómo ven Luis y Christian los avisos de geocerca y las evidencias en espera (web `components/ops/EquipoEvidencias.tsx`,
  Android `ui/console/activities/ActivityGeofence.kt`, iOS `ActivityGeofenceViews.swift`) y proponer: (b) que la revisión de Christian no se acumule (la escalación de
  Piloto ya la mide: `piloto.escalacion` en observar).
- Cualquier cambio visible se enseña a Adam antes de publicarlo; cualquier cambio de datos viejos pide su sí.
