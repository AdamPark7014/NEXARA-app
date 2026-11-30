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
| A0 | Todos | Auditoría por grupo | solo lectura | — | 6 informes con evidencia | en curso |

## 6. Dónde va

- 29-11 23:45: Ola 0 lanzada (6 auditorías de solo lectura en paralelo: actividades, asistencia, chat-reuniones,
  ventas-proyectos, recursos, dinero). Siguiente: leer los 6 informes, verificar las brechas importantes en el código,
  llenar la sección 5 y mandar el plan a Adam.
