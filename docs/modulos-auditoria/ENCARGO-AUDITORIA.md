# Encargo común: auditoría de un grupo de módulos de NEXARA Core (solo lectura)

OBJETIVO: informe de brechas del grupo de módulos que te tocó, para el plan «perfeccionar todos los módulos» que pidió
Adam (29-11-2026: «Perfecciona todo, lo que está casi sin usar, perfeccionalo. Igual los que se usan mucho,
perfeccionalos más aún»). El informe decide qué se construye; si un hallazgo no tiene archivo y línea, no sirve.

REPO-BASE: `C:\dev\apps\NEXARA-app` en `main` (commit `751302280` o posterior). API NestJS+Prisma en `apps/api`, web Next.js
en `apps/web` (`app/(panels)/erp/...`, `components/...`, `lib/...`), Android Kotlin en
`apps/mobile-native/android/app/src/main/java/mx/nexara/mobile/nativeapp/`, iOS Swift en `apps/mobile-native/ios/NexaraApp/`.

ARCHIVOS PERMITIDOS: SOLO LECTURA en todo el repo. Escribes UN archivo: tu informe en
`C:\dev\datos\proyectos-claude\nexara\modulos-2026-11\<grupo>.md` (el nombre te lo da el encargo). Nada de commits, push,
despliegues, `git add`, ni editar código. Nada de escribir en producción.

CONTEXTO DE NEGOCIO (no lo preguntes, ya está decidido):
- Nexara es UNA sola empresa (CCTV, control de acceso, redes, en Puebla). Personas y perfiles reales:
  - Christian (gerencia@, dueño) y Getzemani (dirección general): ven todo, autorizan (super admin en la plataforma).
  - Luis (id 7, `dir_operaciones`, «Supervisor General»): programa las actividades de todos, revisa cumplimiento y evidencias.
  - Liz (Lizeth, `coord_admin`): gestora de vehículos y viáticos; administra y pasa a Christian para autorización final.
  - Tere (`rh`): RH completo, altas; bajas las aprueba Christian. No hace actividades.
  - Iván: da de alta unidades/herramientas/inventario (almacén).
  - Personal de campo (`ing_campo`, `ing_soporte`, coordinadores): usa lo propio desde el teléfono (una mano, mala señal).
  - Christian, Getzemani y Tere NO meten actividades; Luis y Liz sí.
- Adam pidió (18-11): «microfunciones por perfil en todos los módulos»; la app móvil «parece de juguete» en varios módulos,
  muchos «no muestran información o la info adecuada»; el chat en móvil «se ve horrible»; cada módulo perfecto para cada
  perfil: dirección ve todo, el administrativo ejecuta, el usuario normal solo lo propio, todo ligado a actividades.
- Reglas del producto: la regla de negocio vive en la API; las apps la consumen. Todo vive bajo `/erp`. Tema claro por omisión.
- Producción se puede consultar en SOLO LECTURA con:
  `bash /c/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/herramientas/nxsql.sh "select ..."`
  (sesión read-only con tope de 20 s; los nombres de tabla con mayúsculas van entre comillas dobles, p. ej. `"Activity"`;
  mira las columnas con `information_schema.columns` antes de suponerlas). Úsala para medir uso real y estados estancados.
  No imprimas datos personales en el informe más allá de ids y conteos.

MÉTODO (de la skill `modulo-completo`, modo B): lee `C:\Users\adpoz\.claude\skills\modulo-completo\references\auditoria.md`,
`definicion-de-hecho.md`, `dominios.md` (la sección que aplique) y `convenciones-nexara.md`. Para cada módulo de tu grupo:
1. Alcance: rutas web, controladores/servicios, modelos Prisma, crons, avisos, pantallas Android e iOS, PDFs/exportes.
2. Uso real en producción (conteos, estados estancados, registros huérfanos), con la consulta usada.
3. Por PERFIL (la lista de arriba): qué puede hacer hoy en web, Android e iOS, y qué le falta para hacer su trabajo de
   punta a punta. Señala botón visible con 403, pantallas que no muestran la info adecuada, «de juguete», sin estados
   (cargando, vacío, error, sin permiso, sin señal), sin búsqueda/filtro/lotes, sin ligar a actividades.
4. Paridad: lo que la web hace y Android o iOS no (y al revés).
5. Brechas técnicas: listas cortadas sin avisar, `catch` vacíos, permisos solo en el menú, totales en el front, crons nunca vistos.
6. Comparación breve con lo que trae un producto líder del dominio (de `dominios.md` o tu conocimiento): qué microfunciones faltan.

ENTREGA (tu archivo .md, en español sencillo, sin relleno):
- Veredicto en 3 frases por módulo.
- Uso real (cifras + consulta).
- Tabla de brechas: `# | módulo | perfil | plataforma | brecha | evidencia (archivo:línea o consulta) | impacto 1-5 | esfuerzo S/M/L/XL | decide (agente/Adam) | ¿cambia lo visual?`
  Impacto: 1 crítico (datos/dinero/expone), 2 bloqueante, 3 silencioso, 4 fricción, 5 pulido. Ordena por impacto y luego esfuerzo.
- «Qué necesitaría una muestra visual para Adam» (pantallas nuevas o rediseños) y «qué es arreglo puro sin cambio visible».
- «Riesgos y no comprobado».
ACEPTACIÓN: cada brecha con evidencia verificable; nada inventado; si no pudiste comprobar algo, dilo. Tu respuesta final
(el texto que devuelves) es un resumen de 10 líneas máximo con la ruta del informe.
