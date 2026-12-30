#!/usr/bin/env bash
# Baja a esta máquina las láminas o capturas que las corridas de GitHub dejaron como archivo, en vez de leerlas de main.
#
#   scripts/perfiles/bajar-hojas.sh <corrida> [<corrida>…]             recorridos por perfil, juntos y por aparato
#   scripts/perfiles/bajar-hojas.sh <corrida> ios-capturas-iphone-69   un solo archivo de esa corrida (un aparato)
#   scripts/perfiles/bajar-hojas.sh <corrida> 'ios-capturas-*'         los que cumplan el patrón
#
# Recorridos («Android · recorrido por perfil», «iOS · recorrido por perfil»): junta todos los `hojas-N` o `hojas-ios-N`
# de cada corrida (láminas .jpg, textos/<perfil>/*.txt y avisos-*.txt) en
#   build/capturas-corrida/<aparato>/      android, android-tableta, android-tareas, ios, ios-tableta, ios-fallas…
# con la misma forma que tenía docs/perfiles-capturas/<aparato>/. Cada aparato se vacía antes de llenarse.
# Un archivo o patrón (capturas de paridad de iPhone, logs…) queda tal cual en build/capturas-corrida/<corrida>/.
# Git ignora build/: nada de esto se commitea. Los archivos duran 14 días en GitHub (30 los de ios-capturas).
# La corrida es el número de la dirección de GitHub Actions, o: gh run list --workflow android-perfiles.yml
set -euo pipefail
command -v gh > /dev/null || { echo "Falta la herramienta gh de GitHub." >&2; exit 1; }
CORRIDAS=(); QUE=""
for a in "$@"; do
  if [[ "$a" =~ ^[0-9]+$ ]]; then CORRIDAS+=("$a")
  elif [ -z "$QUE" ]; then QUE="$a"
  else echo "Solo un archivo o patrón a la vez." >&2; exit 2; fi
done
[ "${#CORRIDAS[@]}" -gt 0 ] || { echo "Uso: $0 <corrida> [<corrida>…] [archivo o patrón]" >&2; exit 2; }
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
BASE="$RAIZ/build/capturas-corrida"
mkdir -p "$BASE"

if [ -n "$QUE" ]; then
  for c in "${CORRIDAS[@]}"; do
    rm -rf "${BASE:?}/$c"; mkdir -p "$BASE/$c"
    gh run download "$c" --pattern "$QUE" --dir "$BASE/$c"
    echo "Corrida $c: $(find "$BASE/$c" -type f | wc -l) archivos en $BASE/$c"
  done
  exit 0
fi

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
declare -A VACIADO=()
for c in "${CORRIDAS[@]}"; do
  mkdir -p "$TMP/$c"
  gh run download "$c" --pattern 'hojas-*' --dir "$TMP/$c" \
    || { echo "La corrida $c no tiene archivos «hojas-*» (¿vencieron, o es de otro flujo? Nómbrale el archivo)." >&2; exit 1; }
  for d in "$TMP/$c"/hojas-*/; do
    [ -d "$d" ] || continue
    if [ -s "$d/destino.txt" ]; then
      APARATO="$(tr -d '\r\n' < "$d/destino.txt")"
    else   # corridas anteriores a este guion: solo se sabe si era Android o iPhone
      case "$(basename "$d")" in hojas-ios-*) APARATO=ios ;; *) APARATO=android ;; esac
      echo "Aviso: la corrida $c no dice su aparato; va a «$APARATO»." >&2
    fi
    [[ "$APARATO" =~ ^[a-z0-9-]+$ ]] || { echo "Aparato raro en la corrida $c: $APARATO" >&2; exit 1; }
    if [ -z "${VACIADO[$APARATO]:-}" ]; then rm -rf "${BASE:?}/$APARATO"; mkdir -p "$BASE/$APARATO"; VACIADO[$APARATO]=1; fi
    cp -R "$d"/. "$BASE/$APARATO"/
    rm -f "$BASE/$APARATO/destino.txt"
  done
done
for a in "${!VACIADO[@]}"; do echo "$a: $(find "$BASE/$a" -type f | wc -l) archivos en $BASE/$a"; done
