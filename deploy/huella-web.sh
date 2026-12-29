#!/usr/bin/env bash
# Huella de los datos públicos con que se compila la web (las NEXT_PUBLIC_* de deploy/docker/Dockerfile.web).
#
# La web lleva esos datos dentro desde que se compila (dirección de la API, clave web de Maps, teléfono). Una imagen
# armada fuera del servidor solo sirve si se compiló con los MISMOS datos que tiene el servidor: esta huella es la
# forma de comprobarlo sin enseñar los datos. La usan los dos lados con el mismo guion:
#
#   GitHub (armar-imagenes.yml):  env | bash deploy/huella-web.sh          -> etiqueta mx.nexara.huella-web
#   Servidor (publicar.sh):       docker compose config --environment | bash deploy/huella-web.sh
#
# Lee por la entrada líneas CLAVE=valor, se queda con las WEB_NEXT_PUBLIC_* de la lista, las ordena y da su sha256.
# Una clave que falta cuenta como vacía, igual que al compilar. Si la lista cambia aquí, cambia en los dos lados.
set -euo pipefail

CLAVES="API_URL SOCKET_URL BASE_URL API_ASSET_ORIGIN ALLOW_CROSS_ORIGIN_API GOOGLE_MAPS_API_KEY GOOGLE_MAPS_MAP_ID
WEB_PUSH_PUBLIC_KEY WEB_PUSH_CONSENT_MODE GA_MEASUREMENT_ID GOOGLE_SITE_VERIFICATION BING_SITE_VERIFICATION
CONTACT_PHONE CONTACT_EMAIL CITY STATE"

ENTRADA="$(cat)"
{
  for c in $CLAVES; do
    k="WEB_NEXT_PUBLIC_$c"
    # La última que aparezca gana, como en un archivo de entorno. Sin comillas alrededor y sin \r de Windows.
    v="$(printf '%s\n' "$ENTRADA" | tr -d '\r' | grep -E "^${k}=" | tail -1 | cut -d= -f2- || true)"
    case "$v" in
      \"*\") v="${v#\"}"; v="${v%\"}" ;;
      \'*\') v="${v#\'}"; v="${v%\'}" ;;
    esac
    printf '%s=%s\n' "$k" "$v"
  done
} | LC_ALL=C sort | sha256sum | cut -d' ' -f1
