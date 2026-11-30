# Plan: perfeccionar todos los módulos de NEXARA Core (web, Android e iOS, por perfil)

- **Pedido de Adam (29-11-2026, 23:30):** «Perfecciona todo, lo que está casi sin usar, perfeccionalo. Igual los que se usan
  mucho, perfeccionalos más aún, usa demasiado. Genera un plan hiper robusto, por favor.»
- **Dueño del plan:** claude-code (este archivo tiene un solo escritor). Estado vivo: sección 6. Hallazgos medidos:
  [`MODULOS-AUDITORIA-2026-11.md`](MODULOS-AUDITORIA-2026-11.md). Informes por grupo (Ola 0):
  `C:\dev\datos\proyectos-claude\nexara\modulos-2026-11\*.md`.
- **Si eres una sesión nueva:** lee este archivo entero, luego la sección 6 (dónde va), y sigue el siguiente paquete
  `pendiente` de la sección 5. El método de trabajo es el mismo de Piloto (`PILOTO-MANUAL-DE-TRABAJO.md`, sección 3).

## 1. Qué es «perfecto» para un módulo (criterios de terminado)

Un módulo está terminado cuando **cada persona, con su perfil, hace su trabajo de punta a punta en web, Android e iOS**, y:

1. **Por perfil:** Christian y Getzemani ven todo y autorizan; Luis programa y revisa; Liz administra vehículos y
   viáticos; Tere lleva RH; Iván da de alta inventario y herramientas; el personal de campo usa solo lo suyo, desde el
   teléfono, con una mano y mala señal. Cada uno ve su versión de la pantalla, no la de otro con botones apagados.
2. **Completo:** las acciones del dominio que trae un producto líder (lista en el informe de cada grupo), no solo el camino feliz.
3. **Estados:** cargando, vacío con acción, error con reintentar, sin permiso, sin señal (las apps guardan y mandan después
   donde aplica), doble toque, sesión vencida, versión vieja de la app.
4. **Ligado:** todo uso de un recurso (vehículo, herramienta, material, viático, gasto) se liga a su actividad o proyecto.
5. **Permiso en el servidor** en toda salida (lista, detalle, PDF, CSV, aviso, chat), probado con un rol permitido y uno negado.
6. **Pruebas:** unitarias en API, web, Android e iOS; CI en verde; formulario llenado y enviado una vez por perfil.
7. **Visto en producción:** desplegado, comprobado con la URL real y, en lo visual, con el visto bueno de Adam.

## 2. Orden (olas)

| Ola | Qué | Por qué en ese orden |
|---|---|---|
| 0 | Auditoría por grupo, solo lectura (6 informes en paralelo) | No se construye sin saber qué falta |
| 1 | **Arreglos sin cambio visible** de los módulos muy usados: errores tragados, listas cortadas, permisos, estados que faltan, paridad | Se usan a diario; no necesitan muestra |
| 2 | **Muestras visuales** por módulo y perfil (una pantalla por módulo, claro y oscuro, 390 y 1536 px) para Adam | Regla: lo visual se acuerda antes |
| 3 | Construir lo aprobado en la Ola 2: muy usados primero (Actividades, Asistencia, Chat, Cotizaciones) | Mayor impacto diario |
| 4 | Poco usados (Vehículos, Herramientas, Almacén, Viáticos, Gastos, Aprobaciones): lo que les falta para que Liz, Iván y el campo los adopten, más la carga inicial de datos | Sin datos no hay uso |
| 5 | Verificación por perfil en producción y cierre de cada módulo | «Listo» solo con evidencia |

Las olas se traslapan: mientras Adam ve una muestra, se avanza en los arreglos sin cambio visible de otro módulo.

## 3. Interruptores y seguridad

- Todo comportamiento nuevo que cambie lo que la gente hace nace **apagado** o en observar (`system_settings`, mismo esquema
  que Piloto) y se prende con el sí de Adam. Arreglos de errores y estados no llevan interruptor.
- **No se toca sin el sí de Adam:** migraciones, datos de producción, dinero, nómina, publicar en tiendas, mensajes a
  clientes, cambios de permisos de quién ve qué.
- Un escritor por archivo; máximo 3 escritores a la vez en el repo; commits con `--only` y `Agente: claude-code`.
- Despliegue solo de código con el guion de siempre, uno a la vez, CI en verde.

## 4. Riesgos

| Riesgo | Cómo se evita |
|---|---|
| Romper lo que se usa a diario (actividades, asistencia) | Pruebas antes del cambio, suite completa, despliegue con `:prev` para volver |
| Cambio visual que Adam rechaza | Muestra a tamaño real antes de construir (Ola 2) |
| Dos sesiones en los mismos archivos | Paquetes con archivos exclusivos (sección 5) |
| Apps atrasadas respecto a la web | Cada paquete cierra con una línea por plataforma: Web, API, Android, iOS |
| Módulos poco usados siguen sin uso | La Ola 4 incluye la carga de datos (flotilla, herramientas, inventario) con Liz e Iván |

## 5. Paquetes (se llena con la Ola 0)

`ID | módulo | objetivo | archivos exclusivos | depende de | prueba | estado`

| ID | Módulo | Objetivo | Archivos | Depende | Prueba | Estado |
|---|---|---|---|---|---|---|
| A0 | Todos | Auditoría por grupo | solo lectura | — | 6 informes con evidencia (`docs/modulos-auditoria/`) | hecho 30-11 |
| A1 | Actividades | Arreglos sin cambio visible, fila 2, 3 y 6 del informe: la persona de una actividad ya no trae la fila `User` completa (tampoco en los portales de clientes), rutas viejas `activity-evidence/:id/approve` y `/reject` cerradas con 410, Excel sin corte en 200 (tope 5,000 con aviso) y PDF con totales de todo el filtro | `activities/{activities.service,activities.controller,activities-report-pdf,persona-actividad}.ts`, `activity-evidence.controller.ts`, portales, `evidences`, `service-clients`, `service-sheets` | — | `persona-actividad.spec.ts`; jest de los módulos tocados 840/840 | hecho y en producción 30-11 (`bb3933bc9`) |
| A2 | Asistencia, Reuniones, Dinero | Candados de permisos de impacto 1 que contradicen reglas ya dichas por Adam: horario propio por `POST /me/kpis/horarios` (asistencia 1), RH decide extras de todos (asistencia 2, dinero 6), segunda puerta de extras que pisa decisiones (asistencia 3), RH ve juntas de solo dirección (reuniones 2), acuerdos de todas las juntas (reuniones 1), viático editable en cualquier estado (dinero 2), borrar gasto pagado sin revertir póliza (dinero 4) | por paquete, archivos de cada servicio | — | prueba por candado | parcial 30-11: asistencia 1, reuniones 1, dinero 2 y 4 hechos; asistencia 2-3, reuniones 2 y dinero 6 esperan a Adam |
| A3 | Actividades | Resto de arreglo puro del informe: filas 5, 10, 17 (necesita columna `Activity.updatedAt`, decisión de Adam), 19, 22, 24, 25 | por fila | A1 | prueba por fila | pendiente |
| B1 | Actividades | Muestras visuales para Adam: lista de actividades con búsqueda y filtros (fila 15), salidas de zona del equipo (12-13), lista de verificación de revisión (11) | solo muestra | decisiones 1-7 del informe | muestra a 390 y 1536 px | muestra de la lista hecha 30-11 (`datos/proyectos-claude/nexara/modulos-2026-11/muestra-lista-actividades`), espera su sí |
| B2 | Dinero y Recursos | Decisiones de Adam antes de construir (informes `dinero.md` §12 y `recursos.md` §10): segunda firma en gastos, un solo modelo de pago de viáticos, regla de extras de la LFT, quién carga inventario | — | Adam | — | espera a Adam |

## 6. Dónde va

- 29-11 23:45: Ola 0 lanzada (6 auditorías de solo lectura en paralelo: actividades, asistencia, chat-reuniones,
  ventas-proyectos, recursos, dinero). Siguiente: leer los 6 informes, verificar las brechas importantes en el código,
  llenar la sección 5 y mandar el plan a Adam.
- 30-11 12:00 México (claude-code, proyecto de la cuenta anterior): los 6 informes quedaron en `docs/modulos-auditoria/`;
  sección 5 llena. A1 hecho (sin desplegar). Siguiente: A2 (candados) y mandar a Adam las decisiones de Actividades.
