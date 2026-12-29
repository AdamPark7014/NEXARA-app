#!/usr/bin/env bash
# Arma la imagen de la API o de la web de un commit, igual que lo haría el servidor, pero en otra máquina.
#
#   bash deploy/armar-imagen.sh <api|web> <commit de 40> <registro> [--subir]
#
#   <registro>   a dónde va, sin el nombre de la imagen: ghcr.io/<dueño>
#   --subir      la manda al registro, después de revisarla (deploy/revisar-imagen.sh). Sin esto se queda en esta
#                máquina (para probar).
#
# La usa .github/workflows/armar-imagenes.yml. La imagen queda como <registro>/nexara-<servicio>:<commit> y lleva
# dos etiquetas que publicar.sh revisa antes de usarla: el commit (org.opencontainers.image.revision) y, en la web,
# la huella de sus datos públicos (mx.nexara.huella-web; ver deploy/huella-web.sh). Los datos de la web se leen del
# entorno con el nombre que tienen en deploy/.env.nexara (WEB_NEXT_PUBLIC_*).
set -euo pipefail

SERVICIO="${1:-}"; COMMIT="${2:-}"; REGISTRO="${3:-}"; SUBIR="${4:-}"
case "$SERVICIO" in api|web) ;; *) echo "ALTO: el servicio es api o web"; exit 1 ;; esac
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]] || { echo "ALTO: falta el commit completo"; exit 1; }
[[ "$REGISTRO" =~ ^[a-z0-9.-]+(:[0-9]+)?(/[a-z0-9._-]+)+$ ]] || { echo "ALTO: el registro va en minúsculas, como ghcr.io/dueno"; exit 1; }
[ -z "$SUBIR" ] || [ "$SUBIR" = --subir ] || { echo "ALTO: no conozco la opción $SUBIR"; exit 1; }

cd "$(dirname "$0")/.."
[ "$(git rev-parse HEAD)" = "$COMMIT" ] || { echo "ALTO: el código de esta carpeta no está en ese commit"; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "ALTO: hay cambios sin guardar; la imagen no sería la del commit"; exit 1; }

IMAGEN="$REGISTRO/nexara-$SERVICIO:$COMMIT"
ARGS=(--file "deploy/docker/Dockerfile.$SERVICIO"
  --build-arg "GIT_SHA=$COMMIT" --build-arg "BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  --label "org.opencontainers.image.revision=$COMMIT"
  --label "org.opencontainers.image.source=${NEXARA_FUENTE:-https://github.com/${GITHUB_REPOSITORY:-}}"
  --tag "$IMAGEN")

HUELLA=""
if [ "$SERVICIO" = web ]; then
  HUELLA="$(env | bash deploy/huella-web.sh)"
  ARGS+=(--label "mx.nexara.huella-web=$HUELLA")
  for c in $(grep -oE '^ARG NEXT_PUBLIC_[A-Z_]+' deploy/docker/Dockerfile.web | cut -d' ' -f2); do
    v="WEB_$c"
    ARGS+=(--build-arg "$c=${!v:-}")
  done
fi

# Se arma en esta máquina, se revisa y solo entonces se manda: una imagen con algo que no debe salir no llega al registro.
DOCKER_BUILDKIT=1 docker buildx build "${ARGS[@]}" --load . >&2

echo "IMAGEN=$IMAGEN"
[ -z "$HUELLA" ] || echo "HUELLA=$HUELLA"
echo "TAMANO=$(docker image inspect -f '{{.Size}}' "$IMAGEN" | awk '{printf "%.0f MB", $1/1048576}')"
bash deploy/revisar-imagen.sh "$IMAGEN"
[ "$SUBIR" = --subir ] || exit 0
docker push "$IMAGEN" >&2
echo "GUARDADA=$(docker image inspect -f '{{index .RepoDigests 0}}' "$IMAGEN" 2>/dev/null || echo "$IMAGEN")"
