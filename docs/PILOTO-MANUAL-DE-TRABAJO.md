# Nexara Piloto: manual de trabajo (cómo se está construyendo, paso a paso)

- **Para quién:** la siguiente sesión (Claude, Codex, Cursor o una persona) que tenga que **seguir este trabajo sin haber estado aquí**. Adam lo pidió el 29-11-2026: «que yo pueda dar otra sesión y decirle ve la documentación y sepa entender exactamente qué estás haciendo. Y replicarlo a la perfección».
- **Qué es:** el método, los comandos exactos, las decisiones de Adam, el estado de hoy y lo que sigue. La otra guía, [`PILOTO.md`](PILOTO.md), dice **qué hace cada pieza** y cómo se opera; esta dice **cómo se trabaja**.
- **Última actualización:** 29-11-2026, 22:30 (hora de México). Producción corre `696a20c77` (incluye el Centro de control en el menú de la web). En `main`, además, el Centro de control de Android e iOS (`2bb3ba249`), que no se publica sin el sí de Adam.
- **Cómo mantenerlo:** al cerrar cada tanda se actualizan las secciones 7 (estado), 8 (qué sigue) y 9 (decisiones de Adam), en el mismo commit que el relevo. Si cambias el método, cambia la sección 3.

## 0. Si eres una sesión nueva, lee en este orden

1. Este manual completo (15 minutos).
2. Las tres entradas de arriba de [`.ai/RELEVO.md`](../.ai/RELEVO.md): son la verdad sobre lo último que se hizo. El disco y `git log` mandan sobre cualquier memoria.
3. [`docs/PILOTO.md`](PILOTO.md): qué existe, sus interruptores y sus trampas. No toques Piloto sin leerla.
4. `C:\dev\.ai\conversaciones\nexara\BITACORA.md` (las entradas del 28 y 29-11) y `C:\dev\.ai\memoria\nexara-autocorreccion-propuesta-2026-11-27.md`.
5. El diseño de fondo, solo si vas a decidir algo nuevo: `C:\dev\datos\proyectos-claude\nexara\propuesta-autocorreccion-2026-11-27\PROPUESTA.md` y `C:\dev\datos\proyectos-claude\nexara\estudio-sistemas-gigantes-2026-11-28\PARTE-2.md` (sección «Cómo entra en las olas de Piloto»).

Antes de escribir una línea: `git -C C:/dev/apps/NEXARA-app status --short`, `git log --oneline -5` y `curl -s https://api.nexara.com.mx/api/health/live` (la `version` es el commit en producción).

## 1. Qué se está construyendo

Adam pidió que NEXARA Core sea un ERP «superior a Odoo» que **se vigila, se corrige y se mejora solo**, automatizando con la API de Claude sin inflar el costo. Se llama **Nexara Piloto**: un núcleo (historial de cada registro, bandeja, deshacer, interruptor por función, botón rojo) y cuatro ciclos (detecta, corrige, opera, se mejora). Se construye por **olas** (tabla de PARTE-2) y cada ola por **tandas**. Casi todo es código sin IA.

Tres principios que explican todas las decisiones:

1. **Todo lo nuevo nace apagado o en aprendizaje.** Un interruptor (`apagado | observar | activo`) o una regla (`apagada | aprendizaje | activa`). Sin prenderlo, el sistema se porta idéntico a ayer, y eso se demuestra con una prueba.
2. **Nada se da por bueno sin que otro lo intente romper.** Cada pieza la escribe un agente y la revisa otro independiente; lo que toca nómina o aislamiento entre empresas lleva además escépticos que comparan código viejo y nuevo con cientos de casos contra una base real.
3. **Lo irreversible lo decide Adam.** Migraciones, borrar datos, publicar apps, mover equipos de Integra, mensajes a clientes, pagos y nómina.

## 2. Reglas de Adam que no se negocian

- Español sencillo. Solo `main`: sin ramas, worktrees, PR ni `--force`. Ninguna IA como autora o coautora: el único trailer permitido es `Agente: claude-code` (o el agente real).
- Varias sesiones comparten el checkout: commit **solo de tus rutas** con `git commit --only -- <rutas>`; archivos nuevos con `git add -- <ruta>` justo antes. Nunca `git add -A`, `stash`, `reset`, `checkout --`, `clean`.
- No se borran datos de producción ni se manda nada a clientes sin su sí. Login, 2FA y pagos son suyos. Nunca se abren `C:\dev\secrets` ni los `.env`; ningún secreto va al repo (es público).
- **Nada corre en su PC ni se le piden comandos:** todo en el servidor, con avisos por la app y la web. Solo se le consulta lo irreversible.
- **Paridad móvil:** un cambio de web o API no está terminado hasta que Android e iOS lo reflejan o queda escrito por qué no aplica. Cada entrada del relevo cierra con «Paridad: Web · API · Android · iOS».
- **Lo visual grande se acuerda antes:** una muestra terminada a tamaño real y su visto bueno (skill `diseno-producto`). Tema claro por omisión, solo tokens `--ui-*` y piezas que ya existen.
- **Documentar sobre la marcha** (29-11): cada tanda cierra con relevo, bitácora, memoria, `PILOTO.md` y este manual al día.
- La IA de los productos va solo por la puerta única (`C:\dev\scripts\ai-os\IA-CLAUDE.md`), Haiku por omisión.

## 3. El método: cómo se hace una tanda

Una **tanda** es un grupo de piezas que se pueden construir a la vez porque no comparten archivos. Dura de dos a cinco horas y termina desplegada.

### 3.1 Elegir las piezas

- Se toman del plan de olas (PARTE-2), de las deudas que dejaron los revisores (campo `para_el_integrador` y `no_hecho` de los informes) y de lo que Adam pida.
- **Lo que necesita migración, borra datos o cambia una pantalla de forma notable no entra** hasta tener su sí: se prepara aparte (diseño, SQL probado, muestra visual) y se le pide.
- A cada pieza se le asigna una **lista exclusiva de archivos** (carpetas enteras cuando se puede). Dos piezas nunca comparten un archivo. Los archivos compartidos por naturaleza (`app.module.ts`, `common/rbac/url-matrix.ts`, `common/cron/tareas-catalogo.ts`, `common/reglas-nuevas/reglas-nuevas.ts`, `docs/PILOTO.md`, `.ai/RELEVO.md`) son de UNA pieza o del integrador.

### 3.2 Lanzar el flujo de agentes

Se usa la herramienta **Workflow** de Claude Code (modo «ultracode»). Cada pieza pasa por una cadena, y las piezas corren en paralelo:

1. **Construir:** un programador con su lista de archivos, el encargo y las reglas duras.
2. **Revisar:** un revisor independiente que NO edita; su encargo es romper la pieza y reportar solo defectos reales con un escenario concreto.
3. **Corregir:** solo si hubo defectos; comprueba cada uno, corrige con su prueba o explica por qué no es real.
4. **Confirmar:** un segundo revisor distinto verifica la corrección.

Cada agente devuelve un informe con campos fijos: `resumen`, `archivos`, `pruebas`, `interruptores`, `texto_para_la_guia`, `cambios_visibles_sin_interruptor`, `no_hecho`, `no_comprobado`, `para_el_integrador`, `paridad`. El revisor devuelve `veredicto`, `defectos[{archivo, linea, gravedad, descripcion, escenario, arreglo}]`, `comprobado`.

**Las reglas duras que lleva todo encargo** (copiarlas tal cual; están en los guiones): solo tus archivos; prohibido git que escriba; prohibido `schema.prisma` y migraciones; producción solo lectura con `nxsql.sh`; lo nuevo, apagado o en aprendizaje con prueba de «apagado = idéntico»; lista roja; las trampas ya pagadas; correr solo tus pruebas (la laptop no aguanta varias suites completas a la vez); nada de heredocs con barras invertidas ni `sed -i`; entregar el texto para la guía; decir qué no se hizo y qué no se comprobó.

**Los guiones reales de cada tanda están guardados** en `C:\dev\datos\proyectos-claude\nexara\ola2-historial\flujos\` (copiados de la carpeta de la sesión). Para una tanda nueva se copia el más parecido y se cambian las piezas:

| Guion | Qué hizo |
|---|---|
| `nexara-olas-2-4-sin-migracion-…js` | Primera tanda del 29-11: 10 piezas (molde base de la cadena construir → revisar → corregir → confirmar) |
| `nexara-olas-2-4-segunda-tanda-…js` | 8 piezas más dos escépticos en paralelo sobre un arreglo ya subido (asistencia) |
| `nexara-tercera-tanda-asistencia-empresa-…js` | 2 piezas delicadas (minutos de nómina, filtro de empresa) con arnés diferencial |
| `nexara-guia-piloto-…js` | Escribir un documento y verificarlo contra el código con dos verificadores |
| `nexara-cuarta-tanda-tablas-y-centro-…js` | 3 piezas + muestra visual con director de diseño + actualización de la guía al final |
| `nexara-quinta-tanda-…js` | 6 piezas (deshacer, folios, pruebas de iOS, idempotencia, nota web, endurecer) |

**Si el modo de varios agentes no está disponible** (se apaga por sesión; el aviso dice «Ultracode is off»): la herramienta Workflow solo se puede usar si Adam lo pide con sus palabras («usa un workflow»). Mientras tanto se trabaja en solitario con el MISMO rigor, pieza por pieza: escribir, escribir las pruebas (incluida una que lea el código cuando se documenta algo que vive en otro archivo), correr la suite completa, documentar y desplegar. Así se hizo la API del Centro de control el 29-11 por la noche. Lo que toca nómina, dinero o aislamiento entre empresas NO se hace en solitario: se espera a poder ponerle un revisor independiente.

Cuándo agregar **escépticos**: si la pieza toca minutos, nómina, dinero o aislamiento entre empresas. Su encargo: comparar el código anterior (`git show <commit>:<ruta>`) contra el nuevo con historias generadas (cientos o miles) contra un Postgres desechable, y medir en producción en solo lectura cuánto daño ya existe.

### 3.3 Integrar

Cuando el flujo termina (llega un aviso; el resultado completo queda en un JSON):

1. Guardar el resultado en `C:\dev\datos\proyectos-claude\nexara\ola2-historial\<tanda>-AAAA-MM-DD.json` y leer, por pieza: veredicto final, `para_el_integrador`, `cambios_visibles_sin_interruptor`, `no_hecho`.
2. Aplicar los parches que cada programador dejó para archivos que no eran suyos (texto exacto en `para_el_integrador`). Los mecánicos los hace el integrador; si son de fondo, se abre otra pieza.
3. Si un revisor dejó un defecto abierto en la confirmación, o no se cierra la tanda o se anota como deuda con su escenario en el relevo.
4. `git status --short`: todo lo sucio debe ser de la tanda. Nada fuera de `apps/`, `docs/` y `.ai/RELEVO.md`.

### 3.4 Verificar todo junto (antes de cualquier commit)

```bash
cd C:/dev/apps/NEXARA-app/apps/api
npx tsc --noEmit -p tsconfig.json          # debe salir 0
npx jest --silent                          # única falla admitida: common/time/vence-al-terminar-su-dia.spec.ts (Windows)
cd ../web
rm -rf .next/types && npx tsc --noEmit     # .next/types guarda tipos de páginas borradas
npx vitest run
cd ../mobile-native/android
./gradlew.bat --offline :app:testDebugUnitTest -q
```

Cifras del 29-11 para comparar: jest 9,528 pasan; vitest 2,840; Gradle 1,367. Una suite que falla por tiempo con todo corriendo (pasó con `attendance/main-apagado.spec.ts`) se vuelve a correr sola antes de culpar al código. iOS no se compila en la laptop: lo compila el CI (3.6).

### 3.5 Relevo, commit y push

1. Escribir la entrada en `.ai/RELEVO.md` **arriba de todo** (debajo de `# RELEVO` y del aviso fijo que apunta a este manual), con fecha y hora de México: qué se hizo, archivos clave, interruptores nuevos, qué se verificó, qué NO se verificó, deudas, y la línea de paridad.
2. Commit solo de las rutas de la tanda:

```bash
cd C:/dev/apps/NEXARA-app
git add -- <carpetas con archivos nuevos>
git commit --only -m "feat(piloto): …" -m "…detalle…" -m "Agente: claude-code" -- <rutas> .ai/RELEVO.md docs/PILOTO.md
git show --stat HEAD            # que no se haya colado nada ajeno
git pull --rebase origin main   # con el árbol sucio por otra sesión: git fetch origin main && git merge --no-edit origin/main
git push origin main            # pelado: el hook «git-solo-main» bloquea el push con tuberías o comillas
```

El flujo «iOS capturas» del CI sube solo un commit `chore(ios): capturas…` a `main` después de cada push que toca iOS: por eso siempre hay que traer `origin/main` antes del siguiente push.

### 3.6 Esperar al CI (incluye compilar iOS)

```bash
cd C:/dev/apps/NEXARA-app
sha=$(git rev-parse HEAD)                               # con el hash corto, gh no encuentra nada
gh run list --commit $sha --json name,status,conclusion,databaseId
gh run view <id> --json jobs --jq '.jobs[] | "\(.name): \(.conclusion)"'
gh run view <id> --log-failed                           # si algo falló
```

Deben salir en `success`: «Tipos y tests», «Web · compilar (producción)», «Secretos en el código», «Android · assembleDebug», «iOS · estructura (sin Mac)» e «iOS · compilar (simulador)». Tarda de 7 a 10 minutos. No se despliega con el CI en rojo o corriendo.

### 3.7 Desplegar

Servidor Hetzner `5.78.215.109`, SSH puerto 2222, llave `~/.ssh/id_ed25519_nexara_hetzner` (accesos: memoria `hetzner-acceso-y-dns`; reglas: skill `infra-produccion`). Repo en `/var/www/nexara-app`. Siempre con `ssh -T … < /dev/null`.

**Antes, siempre:** comparar migraciones. Si `git diff --name-only <commit en producción>..HEAD -- apps/api/prisma` no sale vacío, es un despliegue con migración y **pide el sí de Adam**.

**A) Solo código (lo normal; Adam lo autorizó el 28-11: «despliega cuando acabes»):**

```bash
ssh -T -p 2222 -i ~/.ssh/id_ed25519_nexara_hetzner root@5.78.215.109 'cd /var/www/nexara-app \
  && docker tag nexara-api:latest nexara-api:prev && docker tag nexara-web:latest nexara-web:prev \
  && git fetch -q origin main && export GIT_SHA=$(git rev-parse origin/main) BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ) \
  && bash /root/desplegar-cuando-libre.sh < /dev/null' < /dev/null
# seguir el avance: grep -E "API_LISTO|WEB_LISTO|^FIN|FALLO" /tmp/deploy-api-web.log
```

**B) Con migración (solo con el sí de Adam):** volcado fresco y validado, luego el guion que migra entre construir y relevar.

```bash
# 1. Volcado en el servidor (modo 600) y validación
ssh -T … 'umask 077; mkdir -p /root/pre-migracion; F=/root/pre-migracion/nexara-AAAAMMDD-<motivo>.dump; \
  docker exec nexara-db sh -c '"'"'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --exclude-table-data=integra_push_events'"'"' > "$F.parcial" \
  && docker exec -i nexara-db pg_restore --list < "$F.parcial" > /tmp/lista.txt && mv "$F.parcial" "$F"; ls -la "$F"' < /dev/null
# 2. Comprobar que la ÚNICA migración pendiente es la tuya (comparar la carpeta del repo contra _prisma_migrations con nxsql.sh)
# 3. Lanzar, desprendido
ssh -T … 'cd /var/www/nexara-app && git fetch -q origin main && export GIT_SHA=$(git rev-parse origin/main) BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ); \
  (setsid nohup bash /root/deploy-migrar-sin-corte.sh > /root/deploy-nexara-AAAAMMDD.out 2>&1 < /dev/null &); echo LANZADO' < /dev/null
# avance: grep -E "MIGRADO|API_LISTO|WEB_LISTO|^FIN|FALLO" /tmp/deploy-migrar-sin-corte.log
```

Las migraciones son solo aditivas (tablas o columnas nuevas, nullable, sin renombrar ni borrar), con la hora UTC exacta en el nombre de la carpeta, y la versión anterior de la API debe seguir funcionando con ellas.

### 3.8 Comprobar en producción (todas, no una)

```bash
curl -s https://api.nexara.com.mx/api/health/live          # version = commit nuevo
curl -s -o /dev/null -w "%{http_code}\n" https://app.nexara.com.mx/
curl -s -o /dev/null -w "%{http_code}\n" https://api.nexara.com.mx/api/<ruta nueva>   # 401 sin sesión = existe y está protegida
ssh -T … 'docker ps --filter name=nexara --format "{{.Names}} {{.Status}}"; \
  docker inspect -f "{{.Name}} reinicios={{.RestartCount}}" nexara-api nexara-web; \
  docker logs --since 15m nexara-api 2>&1 | grep -iE "\"level\":\"error\"|fatal|unhandled|Nest can.t resolve|P20[0-9][0-9]" | head; \
  df -h / | tail -1' < /dev/null
bash C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/herramientas/nxsql.sh "select …"   # lo que cambió en datos
pnpm --dir C:/dev/apps/TABLERO-app -s estado               # tablero general: nada urgente
```

Vuelta atrás de código: `docker tag nexara-api:prev nexara-api:latest` (y web) y `bash deploy/reiniciar-sin-corte.sh api|web` en el servidor; o `git revert` y desplegar de nuevo. Nunca `reset --hard`.

### 3.9 Cerrar la tanda (documentación)

1. Línea «DESPLEGADO» arriba del relevo (commit, hora, qué se comprobó, cómo volver atrás) y commit `docs(relevo): …`.
2. Entrada al final de `C:\dev\.ai\conversaciones\nexara\BITACORA.md` (la lee la otra cuenta de Claude).
3. Párrafo «Avance …» en `C:\dev\.ai\memoria\nexara-autocorreccion-propuesta-2026-11-27.md` y su línea en `C:\dev\.ai\memoria\MEMORY.md` (un hecho durable = un archivo; las lecciones nuevas van aquí).
4. `docs/PILOTO.md`: cada interruptor, regla, ruta o tarea nueva con su renglón; quitar las marcas «(sin desplegar)» de lo que ya se desplegó.
5. Este manual: secciones 7, 8 y 9.
6. Mensaje a Adam: primero el resultado o lo que necesita decidir; después qué cambió para la gente; al final lo que no se pudo comprobar. Corto y en español sencillo.

## 4. Herramientas que se usan todo el tiempo

| Qué | Cómo |
|---|---|
| Consultar producción en **solo lectura** | `bash C:/dev/datos/proyectos-claude/nexara/propuesta-autocorreccion-2026-11-27/herramientas/nxsql.sh "<SELECT …>"` (también `nxsh.sh` para comandos de lectura en el servidor) |
| Postgres desechable para pruebas reales | Memoria `postgres-desechable-puerto-de-otra-sesion`; ayudante `C:/dev/datos/proyectos-claude/nexara/ola2-historial/migraciones-propuestas/pruebas/pg-desechable.sh`; en el código, `common/piloto/base-desechable.ts` con `NEXARA_PRUEBAS_URL`. Confirmar `show data_directory` antes de crear nada y aplicar cada migración con `psql -1 -f`. |
| Leer un interruptor en código | `leerModoPiloto(prisma, 'piloto.<clave>', '<valor de fábrica>')` en `common/piloto/interruptor-piloto.ts` |
| Regla en aprendizaje | `ReglasNuevasService.decidir(clave, { companyId, chocaria })` y su renglón en `REGLAS` de `common/reglas-nuevas/reglas-nuevas.ts` |
| Informes de los agentes | `C:\dev\datos\proyectos-claude\nexara\ola2-historial\` (un JSON por tanda, más `tablas-empresa-2026-11-29.md`, `migraciones-propuestas\`, `centro-de-control\`, `flujos\`) |
| Muestras visuales para Adam | HTML único fuera del repo, verificado con Playwright a 390 y 1536 px en claro y oscuro, revisado por un «director de diseño» con la rúbrica de la skill, y publicado como Artifact privado |

## 5. Cómo se prende o se apaga un interruptor en producción

Solo con el sí de Adam. Los agentes no tienen sesión de super administrador, así que se hace con una fila en `system_settings` (lo mismo que haría `PUT /api/settings`):

```bash
ssh -T -p 2222 -i ~/.ssh/id_ed25519_nexara_hetzner root@5.78.215.109 \
  "docker exec -i nexara-db sh -c 'psql -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\"'" <<'SQL'
INSERT INTO system_settings (key, value, category, label, "updatedAt", "companyId")
VALUES ('piloto.<clave>', 'activo', 'piloto', '<qué es y quién lo aprobó, con fecha>', now(), 1)
ON CONFLICT (key) DO NOTHING;
SELECT id, key, value FROM system_settings WHERE key LIKE 'piloto.%' OR key LIKE 'reglas.%' ORDER BY id;
SQL
```

- Cambiar de posición: `UPDATE system_settings SET value = '<nuevo>', "updatedAt" = now() WHERE key = '<clave>';`. Apagar: poner `apagado` o borrar la fila (vuelve al valor de fábrica, que no siempre es apagado: ver la tabla de `PILOTO.md`).
- El cambio llega a cada contenedor en unos 30 segundos. Después: mirar `docker logs --since 4m nexara-api` y la tabla que debería llenarse.
- Se anota en `PILOTO.md` (sección 1, punto 8), en el relevo y en la bitácora. **Excepción:** `piloto.historial_tabla` no se baja de `activo` sin correr la copia de vuelta (`PILOTO.md` 7.3.1).

## 6. Trampas del método (las del código están en `PILOTO.md`, sección de trampas)

1. **La laptop se duerme** y los agentes se quedan a medias horas: el flujo sigue al despertar. Antes de darlo por colgado, mirar la hora de los archivos `agent-*.jsonl` en la carpeta del flujo.
2. **Correr la suite completa mientras los agentes trabajan** da fallas falsas (archivos a medio editar, tiempos). La verificación completa va cuando el flujo terminó.
3. **`gh run list --commit` pide el hash completo.** Con el corto devuelve vacío y parece que no hay CI.
4. **El modo automático bloquea** un SSH que junta `rm -rf` con barridos `find -delete`: nombrar archivo por archivo solo lo aprobado. Si se bloquea algo que Adam pidió, se le dice; no se rodea.
5. **Heredocs de bash** parten las barras invertidas: para escribir archivos, la herramienta de escritura o un script de Python en la carpeta temporal.
6. **`git commit --only` no agrega archivos nuevos:** `git add -- <ruta>` antes. Y los finales de línea se respetan (el repo mezcla CRLF y LF).
7. **Un agente con tu hipótesis la confirma.** Al revisor se le da el código y el encargo, no la conclusión; y sus cifras no se creen sin repetirlas cuando importan.
8. **Lo que un agente «arregla» fuera de su lista no existe:** queda en `para_el_integrador`. Leer ese campo de TODAS las piezas antes de commitear.
9. **Una pieza «que existe» no está probada** hasta que una prueba de punta a punta la ejerce: el interceptor de idempotencia y las rutas SSE llevaban meses sin funcionar.
10. **`.next/types`** conserva tipos de páginas borradas y hace fallar `tsc` de la web: borrarlo antes.

## 7. Estado de hoy (29-11-2026, 22:30)

- **Producción:** `a0a303cd4` (API y web), desplegado a las 22:00 por otra sesión que publicó `main` completo (lo mío iba dentro: `943c4c59b` API y `0b30dde28` web del Centro de control). Comprobado: `/api/control/resumen` contesta 401 sin sesión y `/erp/control` abre. Apps de Android e iOS: el código está en `main`, **no publicadas**.
- **CI:** verde en `3ed285366`, incluido el trabajo nuevo «iOS · pruebas unitarias» (30 pruebas, 0 fallas, en su primera corrida). Volvió a salir en verde en `416918f77` (39 pruebas, con las 9 del Centro de control) y desde entonces es obligatorio (se quitó `continue-on-error`).
- **Migraciones de Piloto aplicadas:** `20261129190500_piloto_tablas_bloque_a` (`historial_registros`, `piloto_hallazgos`, `regla_nueva_conteos`).
- **Interruptores con fila en producción:** `piloto.reglas_conteos` = activo, `piloto.vigilante_hallazgos` = activo, `piloto.historial_tabla` = observar, y `reglas.<clave>.desde` = 2026-11-29 para las seis reglas (la sexta es `folios_contador_actividad`). Todo lo demás, de fábrica (tabla en `PILOTO.md` 2.1): entre ello `piloto.historial_deshacer` apagado y `piloto.idempotencia` en observar.
- **Por comprobar el 30-11 después de las 07:40:** `select count(*) from piloto_hallazgos` (se esperan unas 5 filas), filas en `regla_nueva_conteos`, y la comparación del historial en observar en 0/0 (`PILOTO.md` 7.3.1).
- **Servidor:** disco 81 % (era 87 %; se liberó el 29-11, memoria `hetzner-disco-mantenimiento`).

Tandas hechas (cada una con su entrada en el relevo y su informe JSON):

| Fecha | Qué | Commit |
|---|---|---|
| 28-11 | Ola 1: caja negra, salud, reglas en aprendizaje, reporte de IA, vigilante (43 reglas), expediente, candado de interruptores; revisión adversarial con 33 defectos corregidos | hasta `349c009ff` |
| 29-11 madrugada | Historial (API, web, Android, iOS) y cierre de la ola 1 | `a20852fbc` |
| 29-11 mañana | Primera tanda de las olas 2 a 4 (10 piezas) | `472d15552` |
| 29-11 mediodía | Segunda y tercera tanda (idempotencia, 12 fugas entre empresas, asistencia de turno de noche, filtro de empresa), guía `PILOTO.md` y migración de las 3 tablas | `c5e4f0062` |
| 29-11 tarde | Cuarta tanda: código de las 3 tablas tras interruptores apagados | `4074e616e` |
| 29-11 noche | Quinta tanda (deshacer desde el historial, folios, pruebas de iOS en el CI, idempotencia que no rechaza, nota web con clave, endurecer) | `3ed285366` |
| 29-11 noche | Centro de control: API, pantalla web (con diálogo antes de cada cambio) y versiones de solo lectura en Android e iOS, en solitario (sin flujo de agentes) | `943c4c59b`, `0b30dde28`, `2bb3ba249` |

## 8. Qué sigue, en orden

1. **Comprobar las tablas** el 30-11 después de las 07:40 (sección 7). A las 20:25 del 29-11, domingo, seguían en 0 filas: no había habido tráfico.
2. ~~Quitar `continue-on-error` del trabajo «iOS · pruebas unitarias»~~ Hecho el 29-11 (verde dos veces seguidas: 30 y luego 39 pruebas). Desde ahora una prueba de iOS rota deja el CI en rojo y el despliegue se niega.
3. **Centro de control.** Rehecho el 24-12-2026 con la maqueta aprobada (`PILOTO.md` 7.16); falta llevar lo nuevo a Android e iOS. Antes: ya estaban la API, la pantalla web `/erp/control` (en producción, solo super administrador, por enlace directo) y Android e iOS de solo lectura (`PILOTO.md` 7.16). Falta: (a) **enseñársela a Adam** con sus datos reales (es pantalla nueva: su visto bueno antes de darla por terminada); (b) ~~menú de la web~~ hecho el 29-11 (`696a20c77`, grupo «Plataforma», solo super admin; `PILOTO.md` 7.16); (c) confirmar que el CI compila iOS y corre `ControlRulesTests` en verde (si falla, el error sale en el registro del trabajo «iOS · pruebas unitarias»).
4. ~~**Subir el historial a `activo`**~~ Hecho el 03-12 a las 23:10 (0/0, copia de ida 0 filas dos veces; `PILOTO.md` sección 1, punto 8). Ese mismo día: `piloto.historial_deshacer` en observar, reglas de evidencia y comida activas, y muestra del botón «Deshacer» (`C:/dev/datos/proyectos-claude/nexara/deshacer-historial-2026-12-03/muestra.html`) esperando el visto bueno de Adam.
5. **Lo demás de las olas**, en este orden: ola 3 (reparto sin IA; reglas que actúan: solo R3, R6, R11, R24, R35 y R36 pueden tener arreglo automático y cada una pide el sí de Adam), ola 4 (ciclo de vida de documentos: borrador, enviado, cancelado), ola 5 (búsquedas guardadas con aviso, plantillas de impresión, importar Excel con mapeo: cada pantalla con su muestra), ola 6 (la IA como acción de regla con tope).

**Espera decisión de Adam** (no hacer sin su sí; la lista viva es «¿Qué espera tu decisión?» del Centro de control): prender `piloto.historial_deshacer` y `visibilidad.compartimentada`; activar `folios_contador_actividad` tras sus 7 días; bloque B de tablas (`pendientes_registro`, `eventos_salida`; diseño en `migraciones-propuestas\LOTE.md`); columna `Activity.updatedAt` (sin ella la edición simultánea de actividades queda inerte); activar reglas e `piloto.idempotencia` tras leer sus conteos; Integra (recrear el DNS `integra` o reapuntar los 16 equipos: el guion `integra-recablear-equipos.cjs` NO se ha corrido); `HEALTH_READ_TOKEN` para las rutas de salud; apagar productos de poco uso en el servidor (EBT/Pumpkin, Family, Universidad, Biblioteca).

## 9. Decisiones de Adam (con sus palabras)

| Fecha y hora (México) | Qué dijo | Qué significó |
|---|---|---|
| 28-11 | «despliega cuando acabes» | Los despliegues de solo código no piden permiso |
| 28-11 | «No necesito que nada corra en mi computadora, todo corre en el servidor» | Nada de tareas programadas en su PC ni comandos para él |
| 28-11 | «Continúa con todas las olas de golpe todas» / «mete toda tu investigación, comienza a implementar» | Construir todas las olas; el estudio de ERP entra al plan |
| 29-11 madrugada | «Va» | Visto bueno a la muestra del Historial |
| 29-11 11:25 | «todo lo que vayas haciendo se vaya documentando» | Documentar sobre la marcha |
| 29-11 12:18 | «Sí, continúa. Tienes mi ok» | OK al bloque A de tablas (migración) |
| 29-11 14:12 y 14:23 | «mátala ciérrala ya» / «Déjala cerrada y ya y sí borra respaldos viejos y logs y todo» | La jornada 123 se queda como está; se borraron respaldos viejos del servidor |
| 29-11 17:43 | «Continúa con todo porfa» (tras preguntarle si prendía los interruptores y por la muestra) | Prender `reglas_conteos` y `vigilante_hallazgos`, historial en observar, y construir el Centro de control según la muestra |
| 29-11 17:55 | «que yo pueda dar otra sesión y decirle ve la documentación… y replicarlo a la perfección» | Este manual |
| 29-11 19:40 | «continua» | Seguir: quinta tanda, pruebas, despliegue y Centro de control, documentando cada bloque |
| 29-11 21:49 | «continua» | Seguir con el Centro de control: desplegar API y web y hacer Android e iOS |
| 29-11 21:54 | «Asegúrate de guardar documentación y todo de cómo haces todo. Que cualquier otra sesión pueda retomar así literal el trabajo desde donde lo dejaste» | Al cerrar cada paso, dejar en el repo y en disco (este manual, RELEVO, `RETOMAR.md` del proyecto, memoria) dónde quedó y el siguiente paso exacto |
| 29-11 23:09 | «ni si quiera esta en el sidebar» | Meter el Centro de control al menú de la web, solo para la plataforma, y desplegar |

Cuando una respuesta suya es ambigua, se pregunta una vez, en una línea, y mientras tanto se sigue con lo que no depende de eso.
