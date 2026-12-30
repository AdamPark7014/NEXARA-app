#!/usr/bin/env bash
# Publica en el servidor un commit de main ya revisado: API y web, con respaldo y sin corte.
#
# Se corre con una sola línea, sin bajar archivos ni pegar bloques largos (el pegado se cortaba). Lee el script de
# origin/main, así que siempre es el más reciente:
#
#   cd <repo> && git fetch -q origin main && git show origin/main:deploy/publicar.sh > /root/publicar.sh && bash /root/publicar.sh <commit> [--migraciones a,b]
#
#   <commit>             el commit completo (40 letras) que se revisó y que está en main
#   --migraciones a,b    las migraciones revisadas que pueden correr. Cualquier otra entre lo que hay en producción y el
#                        commit detiene todo antes de tocar nada. Si ya corrieron, no pasa nada.
#   --docker <huella>    acepta UN cambio ya revisado de deploy/docker-compose.nexara.yml. Sin esta opción, si ese
#                        archivo cambió entre producción y el commit, se detiene, enseña la diferencia y da su huella.
#                        La huella nombra ese cambio exacto (de qué versión a cuál): si producción o el commit son
#                        otros, ya no sirve. Solo api y web se reinician; un cambio en otro servicio (base de datos,
#                        redis…) no se aplica con este script.
#   --solo-web           publica solo la web; la API, la base y lo demás no se tocan. Se detiene si entre lo que hay
#                        en producción y el commit cambió algo que no sea de la web (apps/web y su Dockerfile); no
#                        cuentan documentos, bitácora, apps de teléfono y escritorio, flujos de GitHub ni las
#                        herramientas de publicar. No corre migraciones (no puede haberlas) ni acepta --migraciones
#                        o --docker. Hace el respaldo de siempre, reinicia solo la web y al final comprueba que la
#                        web quedó en el commit y la API donde estaba. Con --imagenes baja solo la imagen web.
#   --solo-revisar       hace las comprobaciones y se detiene antes del respaldo
#   --imagenes <registro> no compila en el servidor: baja las dos imágenes ya armadas en GitHub (Actions → «Armar
#                        imágenes para publicar», con el mismo commit). <registro> es ghcr.io/<dueño>. Antes de usarlas
#                        comprueba que son de ese commit, de este tipo de máquina y, la web, que se compiló con los
#                        mismos datos públicos que tiene este servidor. Si algo no cuadra se detiene sin tocar nada;
#                        la misma línea sin --imagenes compila aquí, como siempre.
#
# Sigue aunque se cierre la terminal: corre en segundo plano y deja su salida en /root/publicar-<commit>.log. Volver a
# pegar la misma línea es seguro: espera a la que esté corriendo y, si ya quedó publicado, lo dice y termina.
#
# Qué cuida, en orden: un despliegue a la vez (el candado de deploy/update.sh), sin cambios locales, el commit está en
# main y contiene lo que hay en producción, solo las migraciones revisadas, disco, respaldo legible, construir las dos
# imágenes antes de tocar lo vivo, migrar, API y luego web sin corte, y comprobar las versiones que contestan.
set -uo pipefail

REPO="${NEXARA_REPO:-/var/www/nexara-app}"
SALIDAS="${NEXARA_SALIDAS:-/root}"
CANDADO="${NEXARA_CANDADO:-/tmp/nexara-update.lock}"
ESPERA_CANDADO_S="${NEXARA_ESPERA_CANDADO_S:-3600}"
ESPERA_FINAL_S="${NEXARA_ESPERA_FINAL_S:-10}"
URL_API="${NEXARA_URL_API:-https://api.nexara.com.mx}"
URL_WEB="${NEXARA_URL_WEB:-https://app.nexara.com.mx}"

alto() { echo "ALTO: $1"; exit 1; }

NUEVO=""
MIGRACIONES=""
SOLO_REVISAR=0
REGISTRO=""
DOCKER_REVISADO=""
SOLO_WEB=0
ADENTRO=0
ARGS=("$@")
while [ $# -gt 0 ]; do
  case "$1" in
    --migraciones) MIGRACIONES="${2:-}"; shift 2 || alto 'faltan las migraciones' ;;
    --docker) DOCKER_REVISADO="${2:-}"; shift 2 || alto 'falta la huella del cambio de Docker' ;;
    --solo-revisar) SOLO_REVISAR=1; shift ;;
    --solo-web) SOLO_WEB=1; shift ;;
    --imagenes) REGISTRO="${2:-}"; shift 2 || alto 'falta el registro de las imágenes' ;;
    --adentro) ADENTRO=1; shift ;;
    -*) alto "no conozco la opción $1" ;;
    *) [ -z "$NUEVO" ] || alto 'es un solo commit'; NUEVO="$1"; shift ;;
  esac
done
[[ "$NUEVO" =~ ^[0-9a-f]{40}$ ]] || alto 'falta el commit completo (40 letras y números)'
[[ "$MIGRACIONES" =~ ^[A-Za-z0-9_,]*$ ]] || alto 'los nombres de las migraciones no se leen bien'
[ -z "$DOCKER_REVISADO" ] || [[ "$DOCKER_REVISADO" =~ ^[0-9a-f]{64}$ ]] || alto 'la huella del cambio de Docker son 64 letras y números'
if [ "$SOLO_WEB" = 1 ]; then
  [ -z "$MIGRACIONES" ] && [ -z "$DOCKER_REVISADO" ] || alto '--solo-web no lleva --migraciones ni --docker: con eso ya no es solo la web'
  SERVICIOS=web
else
  SERVICIOS='api web'
fi
[ -z "$REGISTRO" ] || [[ "$REGISTRO" =~ ^[a-z0-9.-]+(:[0-9]+)?(/[a-z0-9._-]+)+$ ]] || alto 'el registro va en minúsculas, como ghcr.io/dueno'

# ── Segundo plano: si se cierra la terminal o se corta la conexión, la publicación termina igual. ──
if [ "$ADENTRO" = 0 ]; then
  LOG="$SALIDAS/publicar-${NUEVO:0:8}.log"
  : > "$LOG" || alto "no puedo escribir en $SALIDAS"
  nohup setsid bash "$0" --adentro "${ARGS[@]}" > "$LOG" 2>&1 < /dev/null &
  PID=$!
  echo "Publicando ${NUEVO:0:8}. Puedes cerrar esta ventana: sigue solo. Para volver a verlo: tail -f $LOG"
  tail -n +1 -f --pid="$PID" "$LOG"
  wait "$PID"
  exit $?
fi

cd "$REPO" || alto "no existe $REPO"
C=(docker compose --env-file deploy/.env.nexara -f deploy/docker-compose.nexara.yml)
vivo() { curl -fsS --max-time 15 "$URL_API/api/health/live" 2>/dev/null | grep -oE '"version":"[0-9a-f]+' | cut -d'"' -f4; }
web() { curl -fsS --max-time 15 "$URL_WEB/version.json" 2>/dev/null | grep -oE '"sha":"[0-9a-f]+' | cut -d'"' -f4; }
libre() { df -BG --output=avail / | tail -1 | tr -dc 0-9; }
usado() { df -P / | awk 'NR==2{gsub("%","",$5);print $5}'; }
hora() { date -u +%T; }
es() { [ -n "$2" ] && case "$1" in "$2"*) return 0 ;; esac; return 1; } # el commit completo empieza con lo que contesta

# 1. Un despliegue a la vez: el mismo candado que usan los demás.
exec 9> "$CANDADO"
if ! flock -n 9; then
  echo "$(hora) Hay otra publicación corriendo. Espero a que termine; no hay que hacer nada."
  flock -w "$ESPERA_CANDADO_S" 9 || alto 'la otra publicación no terminó; no toqué nada. Vuelve a pegar la línea más tarde'
fi

# 2. El código: exactamente el commit revisado, sin cambios locales.
git fetch -q origin main || alto 'no pude leer GitHub'
git cat-file -e "$NUEVO^{commit}" 2>/dev/null || alto 'ese commit no existe'
git merge-base --is-ancestor "$NUEVO" origin/main || alto 'el commit no está en main'
[ "$(git branch --show-current)" = main ] || alto 'el servidor no está en main'
[ -z "$(git status --porcelain --untracked-files=no)" ] || alto 'hay cambios locales en el servidor'
git merge-base --is-ancestor HEAD "$NUEVO" || alto 'el servidor ya tiene código más nuevo que ese commit'
V=$(vivo); W=$(web)
echo "$(hora) En producción: API ${V:-?}, web ${W:-?}"
[ -n "$V" ] || alto 'no pude leer la versión de la API en producción'
[ -n "$W" ] || alto 'no pude leer la versión de la web en producción'
if es "$NUEVO" "$V" && es "$NUEVO" "$W"; then echo 'TERMINADO: ese commit ya está publicado. No hice nada.'; exit 0; fi
if [ "$SOLO_WEB" = 1 ] && es "$NUEVO" "$W"; then echo 'TERMINADO: la web ya está en ese commit. No hice nada.'; exit 0; fi
for x in "$V" "$W"; do
  git merge-base --is-ancestor "$x" "$NUEVO" 2>/dev/null || alto "producción trae algo que no está en este commit ($x)"
done

# 3. Las migraciones: solo las revisadas, y solo nuevas. Los servicios de Docker, iguales.
#    Con --solo-web: nada que no sea de la web puede haber cambiado desde la versión de la API que está en producción,
#    porque esa API es la que va a seguir atendiendo a la web nueva. Lo que no entra a ninguna imagen ni corre en el
#    servidor no cuenta.
if [ "$SOLO_WEB" = 1 ]; then
  NO_CUENTA='^(apps/web/|deploy/docker/Dockerfile\.web$|\.ai/|docs/|apps/mobile-native/|apps/escritorio/|\.github/|deploy/(publicar|armar-imagen|revisar-imagen|huella-web)\.sh$|[^/]+\.md$)'
  TODOS=$(git -c core.quotePath=false diff --name-only --no-renames "$V" "$NUEVO") || alto 'no pude comparar versiones'
  FUERA=$(printf '%s\n' "$TODOS" | grep -vE "$NO_CUENTA" | grep -v '^$' || true)
  if [ -n "$FUERA" ]; then
    echo "Cambios que no son de la web, entre la API de producción (${V:0:8}) y ese commit: $(printf '%s\n' "$FUERA" | wc -l) archivos. Por carpeta:"
    printf '%s\n' "$FUERA" | awk -F/ '{k=$1; if (NF>2) k=$1"/"$2; else if (NF==2) k=$1; c[k]++} END {for (k in c) printf "  %5d  %s\n", c[k], k}' | sort -k2
    echo 'Los primeros:'; printf '%s\n' "$FUERA" | head -15 | sed 's/^/  /'
    alto 'ese commit no es solo de la web: publícalo completo, sin --solo-web. No toqué nada'
  fi
  echo 'Solo la web: nada más cambió desde la API que está en producción'
fi
CARPETA=apps/api/prisma/migrations
CAMBIOS=$(git diff --name-status --no-renames "$V" "$NUEVO" -- "$CARPETA") || alto 'no pude comparar versiones'
NUEVAS=""
while IFS=$'\t' read -r estado ruta; do
  [ -n "${estado:-}" ] || continue
  nombre=${ruta#"$CARPETA"/}; nombre=${nombre%%/*}
  [ "$estado" = A ] && case ",$MIGRACIONES," in *",$nombre,"*) true ;; *) false ;; esac || { echo "$CAMBIOS"; alto "hay una migración que no se revisó: $nombre"; }
  NUEVAS="$NUEVAS $nombre"
done <<< "$CAMBIOS"
# La configuración de Docker: igual, o con el cambio exacto ya revisado (--docker <huella>). La huella sale de las dos
# versiones del archivo, la de producción y la del commit, así que no sirve para ningún otro cambio.
COMPOSE=deploy/docker-compose.nexara.yml
if [ -n "$(git diff --name-only "$V" "$NUEVO" -- "$COMPOSE")" ]; then
  ANTES=$(git rev-parse -q --verify "$V:$COMPOSE") || alto 'no pude leer la configuración de Docker que hay en producción'
  DESPUES=$(git rev-parse -q --verify "$NUEVO:$COMPOSE") || alto 'ese commit quita la configuración de Docker: no se publica con este script'
  HUELLA_DOCKER=$(printf '%s %s\n' "$ANTES" "$DESPUES" | sha256sum | cut -d' ' -f1)
  echo 'Cambio en la configuración de Docker:'
  git --no-pager diff --no-color "$V" "$NUEVO" -- "$COMPOSE"
  if [ -z "$DOCKER_REVISADO" ]; then
    alto "cambió la configuración de Docker y nadie nombró ese cambio. Si ya se revisó la diferencia de arriba, agrega: --docker $HUELLA_DOCKER"
  fi
  [ "$DOCKER_REVISADO" = "$HUELLA_DOCKER" ] || alto "la huella de --docker no es la de este cambio (la de este es $HUELLA_DOCKER): revisa la diferencia de arriba"
  echo "Cambio de Docker revisado: $HUELLA_DOCKER"
elif [ -n "$DOCKER_REVISADO" ]; then
  alto 'pasaste --docker, pero la configuración de Docker no cambia entre producción y ese commit'
fi
echo "Migraciones por correr:${NUEVAS:- ninguna}"

# 4. Disco. Bajar imágenes ya armadas pide menos que compilar aquí.
MINIMO_GB=6; [ -z "$REGISTRO" ] || MINIMO_GB=4
echo "Disco libre: $(libre) GB"
[ "$(libre)" -ge "$MINIMO_GB" ] || alto "hay menos de $MINIMO_GB GB libres"

# 4b. Con --imagenes: bajarlas y comprobarlas ANTES del respaldo. Todavía no se usa ninguna; si algo no cuadra,
#     no se tocó nada. Quedan guardadas con su nombre del registro hasta el paso 6.
etiqueta() { docker image inspect -f "{{index .Config.Labels \"$2\"}}" "$1" 2>/dev/null; }
quitar_bajadas() { local x; for x in api web; do docker rmi "$REGISTRO/nexara-$x:$NUEVO" > /dev/null 2>&1; done; return 0; }
if [ -n "$REGISTRO" ]; then
  HUELLA_GUION=$(mktemp) || alto 'no pude crear un archivo temporal'
  git show "$NUEVO:deploy/huella-web.sh" > "$HUELLA_GUION" 2>/dev/null || alto 'ese commit todavía no trae deploy/huella-web.sh: publícalo sin --imagenes'
  HUELLA_AQUI=$("${C[@]}" config --environment 2>/dev/null | bash "$HUELLA_GUION") || alto 'no pude leer los datos públicos de la web en este servidor'
  rm -f "$HUELLA_GUION"
  [[ "$HUELLA_AQUI" =~ ^[0-9a-f]{64}$ ]] || alto 'no pude sacar la huella de los datos públicos de la web'
  MAQUINA=$(docker version -f '{{.Server.Arch}}') || alto 'no pude leer el tipo de esta máquina'
  for s in $SERVICIOS; do
    I="$REGISTRO/nexara-$s:$NUEVO"
    echo "$(hora) Bajando $s"
    docker pull -q "$I" > /dev/null || { quitar_bajadas; alto "no encontré $I. ¿Ya corrió «Armar imágenes para publicar» con este commit? No toqué nada"; }
    [ "$(etiqueta "$I" org.opencontainers.image.revision)" = "$NUEVO" ] || { quitar_bajadas; alto "la imagen de $s no es de ese commit; no toqué nada"; }
    [ "$(docker image inspect -f '{{.Architecture}}' "$I")" = "$MAQUINA" ] || { quitar_bajadas; alto "la imagen de $s no es para este tipo de máquina ($MAQUINA); no toqué nada"; }
  done
  [ "$(etiqueta "$REGISTRO/nexara-web:$NUEVO" mx.nexara.huella-web)" = "$HUELLA_AQUI" ] || {
    quitar_bajadas; alto 'la web se armó con datos públicos distintos a los de este servidor (revisa las Variables WEB_NEXT_PUBLIC_* en GitHub); no toqué nada'
  }
  echo "$(hora) Imágenes bajadas y comprobadas"
fi
if [ "$SOLO_REVISAR" != 0 ]; then
  [ -z "$REGISTRO" ] || quitar_bajadas
  echo 'REVISADO: todo en orden. No publiqué nada (--solo-revisar).'; exit 0
fi

# 5. Respaldo de la base, comprobado, y de las imágenes de hoy.
umask 077
mkdir -p "$SALIDAS/respaldos-predeploy"
R="$SALIDAS/respaldos-predeploy/nexara-$(date -u +%Y%m%d-%H%M%S)-antes-${NUEVO:0:8}.dump"
docker exec nexara-db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --exclude-table-data=integra_push_events' > "$R" || { [ -z "$REGISTRO" ] || quitar_bajadas; alto 'falló el respaldo; no toqué nada'; }
docker exec -i nexara-db pg_restore --list < "$R" > /dev/null || { [ -z "$REGISTRO" ] || quitar_bajadas; alto 'el respaldo no se puede leer; no toqué nada'; }
echo "$(hora) Respaldo listo: $R ($(du -h "$R" | cut -f1))"
umask 022
# Con --solo-web la imagen anterior de la API (nexara-api:prev) se queda como estaba: no se tocó.
for s in $SERVICIOS; do
  docker tag "nexara-$s:latest" "nexara-$s:prev" || { [ -z "$REGISTRO" ] || quitar_bajadas; alto 'no pude guardar la versión anterior; no toqué nada'; }
done
regresar_imagenes() { local x; for x in $SERVICIOS; do docker tag "nexara-$x:prev" "nexara-$x:latest"; done; }

# 6. Las dos imágenes listas antes de tocar lo que está en vivo: bajadas (--imagenes) o construidas aquí.
git merge -q --ff-only "$NUEVO" || { [ -z "$REGISTRO" ] || quitar_bajadas; alto 'no pude avanzar el código'; }
[ "$(git rev-parse HEAD)" = "$NUEVO" ] || { [ -z "$REGISTRO" ] || quitar_bajadas; alto 'el código no quedó en ese commit'; }
export GIT_SHA=$NUEVO BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ) DOCKER_BUILDKIT=1
if [ -n "$REGISTRO" ]; then
  for s in $SERVICIOS; do
    docker tag "$REGISTRO/nexara-$s:$NUEVO" "nexara-$s:latest" || { regresar_imagenes; quitar_bajadas; alto "no pude dejar lista la imagen de $s; sigue la versión anterior"; }
  done
  quitar_bajadas # solo quita el nombre del registro; la imagen sigue como nexara-<servicio>:latest
  echo "$(hora) Imágenes listas, sin compilar aquí"
else
  for s in $SERVICIOS; do
    if [ "$(usado)" -ge 90 ]; then
      echo 'Disco al 90 % o más: vacío la caché de construcción'
      docker builder prune -af > /dev/null
    fi
    [ "$(libre)" -ge 4 ] || { regresar_imagenes; alto "menos de 4 GB libres antes de construir $s; sigue la versión anterior"; }
    echo "$(hora) Construyendo $s (tarda varios minutos)"
    "${C[@]}" build "$s" > "$SALIDAS/publicar-${NUEVO:0:8}-$s.log" 2>&1 || {
      tail -20 "$SALIDAS/publicar-${NUEVO:0:8}-$s.log"; regresar_imagenes; alto "no se construyó $s; sigue la versión anterior"
    }
  done
fi

# 7. Migraciones. Solo se aceptan las que la versión anterior también soporta (se revisa antes de ponerlas en la línea).
if [ "$SOLO_WEB" = 0 ]; then
  echo "$(hora) Migrando"
  "${C[@]}" run --rm -T api sh -c 'cd apps/api && npx prisma migrate deploy' < /dev/null || {
    regresar_imagenes; alto 'falló la migración; sigue la versión anterior. No la repitas: manda esta salida'
  }
  for m in $NUEVAS; do
    N=$(docker exec nexara-db sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -Atc \"select count(*) from _prisma_migrations where migration_name='$m' and finished_at is not null and rolled_back_at is null\"")
    [ "$N" = 1 ] || { regresar_imagenes; alto "la migración $m no quedó aplicada; sigue la versión anterior"; }
  done
  echo MIGRADO
fi

# 8. La API y luego la web, sin corte. Con --solo-web, solo la web.
if [ "$SOLO_WEB" = 0 ]; then
  bash deploy/reiniciar-sin-corte.sh api || { regresar_imagenes; alto 'la API nueva no arrancó; arriba dice quién quedó atendiendo'; }
  echo "$(hora) API lista"
fi
bash deploy/reiniciar-sin-corte.sh web || { docker tag nexara-web:prev nexara-web:latest; [ "$SOLO_WEB" = 0 ] || alto 'la web nueva no arrancó; sigue la anterior y la API no se tocó'; alto 'la web nueva no arrancó; la API ya es la nueva y la web sigue en la anterior'; }
echo "$(hora) Web lista"

# 9. Comprobar lo que contesta de verdad.
sleep "$ESPERA_FINAL_S"
A=$(vivo); W=$(web)
echo "API: ${A:-sin respuesta}   Web: ${W:-sin respuesta}"
es "$NUEVO" "$W" || alto 'la web no quedó en la versión nueva'
if [ "$SOLO_WEB" = 1 ]; then
  [ -n "$A" ] && [ "$A" = "$V" ] || alto "la API ya no contesta la versión que tenía ($V); la web sí quedó en la nueva"
  echo "TERMINADO: solo la web. La API sigue en $V. Para regresar la web: la imagen anterior quedó como nexara-web:prev, y el respaldo en $R"
  exit 0
fi
es "$NUEVO" "$A" || alto 'la API no quedó en la versión nueva'
echo "Errores de la API desde que arrancó: $(docker logs --since 3m nexara-api 2>&1 | grep -c ' ERROR ')"
echo "TERMINADO. Para regresar: las imágenes anteriores quedaron como nexara-api:prev y nexara-web:prev, y el respaldo en $R"
