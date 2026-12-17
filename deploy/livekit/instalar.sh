#!/usr/bin/env bash
# Instala o actualiza el servidor de video (LiveKit) de NEXARA en el Hetzner. Se puede correr las veces
# que sea: no cambia llaves que ya existen.
#
# Uso (como root, desde el checkout del servidor):
#   deploy/livekit/instalar.sh                 instala o actualiza LiveKit y su ruta en Traefik
#   deploy/livekit/instalar.sh --reiniciar-api además recrea la API sin corte para que lea las variables
#   deploy/livekit/instalar.sh --quitar        apaga LiveKit y quita su ruta (las llaves se quedan)
#
# Antes: abrir en el firewall de Hetzner 7881/tcp y 7882/udp (lo hace Adam en la consola de Hetzner).
# Después: Parámetros › Llamadas en la plataforma, «Activo». Sin LiveKit la API responde 503 al llamar.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
RAIZ="$(cd "$DIR/../.." && pwd)"
SECRETOS=/etc/nexara-secrets/livekit.env
TRAEFIK_CONFIG=/opt/traefik/config
RUTA_TRAEFIK="$TRAEFIK_CONFIG/nexara-livekit.yml"
URL_PUBLICA="https://app.nexara.com.mx/livekit/"
COMPOSE=(docker compose -f "$DIR/docker-compose.yml")

log() { echo "[livekit] $*"; }

if [[ $EUID -ne 0 ]]; then
  echo "Córrelo como root." >&2
  exit 1
fi

if [[ "${1:-}" == "--quitar" ]]; then
  "${COMPOSE[@]}" down
  rm -f "$RUTA_TRAEFIK"
  log "LiveKit apagado y su ruta quitada. Las llaves siguen en $SECRETOS."
  exit 0
fi

docker network inspect proxy >/dev/null 2>&1 || { echo "No existe la red de Docker «proxy» (la de Traefik)." >&2; exit 1; }
[[ -d "$TRAEFIK_CONFIG" ]] || { echo "No existe $TRAEFIK_CONFIG." >&2; exit 1; }

# 1. Llaves: se generan aquí una sola vez y no se imprimen. La API y LiveKit leen el mismo archivo.
if [[ ! -s "$SECRETOS" ]]; then
  install -d -m 700 "$(dirname "$SECRETOS")"
  llave="API$(openssl rand -hex 6)"
  secreto="$(openssl rand -hex 32)"
  ( umask 077
    {
      echo "LIVEKIT_URL=wss://app.nexara.com.mx/livekit"
      echo "LIVEKIT_API_KEY=$llave"
      echo "LIVEKIT_API_SECRET=$secreto"
      echo "LIVEKIT_KEYS=\"$llave: $secreto\""
    } > "$SECRETOS" )
  unset llave secreto
  log "Llaves nuevas en $SECRETOS (solo root las lee)."
else
  log "Llaves existentes en $SECRETOS: no se tocan."
fi
chmod 600 "$SECRETOS"
largo="$(grep -E '^LIVEKIT_API_SECRET=' "$SECRETOS" | cut -d= -f2- | tr -d '"' | wc -c)"
if (( largo < 33 )); then
  echo "LIVEKIT_API_SECRET debe tener 32 caracteres o más (la API lo exige)." >&2
  exit 1
fi

# 2. Contenedor.
"${COMPOSE[@]}" pull --quiet
"${COMPOSE[@]}" up -d
log "Contenedor nexara-livekit arriba."

# 3. Ruta de señalización en Traefik (archivo propio; Traefik lo recarga solo).
cp "$DIR/traefik-livekit.yml" "$RUTA_TRAEFIK"
log "Ruta copiada a $RUTA_TRAEFIK."

# 4. Comprobar que responde por la ruta pública.
for _ in $(seq 1 30); do
  if [[ "$(curl -fsS --max-time 5 "$URL_PUBLICA" 2>/dev/null || true)" == "OK" ]]; then
    log "Responde en $URL_PUBLICA"
    break
  fi
  sleep 2
done
if [[ "$(curl -fsS --max-time 5 "$URL_PUBLICA" 2>/dev/null || true)" != "OK" ]]; then
  echo "LiveKit no responde en $URL_PUBLICA. Revisa: docker logs --tail 50 nexara-livekit" >&2
  exit 1
fi

# 5. La API lee las variables al arrancar.
if [[ "${1:-}" == "--reiniciar-api" ]]; then
  ( cd "$RAIZ" && FORZAR_RECREAR=1 deploy/reiniciar-sin-corte.sh api )
  log "API recreada con las variables de LiveKit."
else
  log "Falta que la API lea las variables: FORZAR_RECREAR=1 deploy/reiniciar-sin-corte.sh api"
fi

log "Listo. Recuerda abrir 7881/tcp y 7882/udp en el firewall de Hetzner."
