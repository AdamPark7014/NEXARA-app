#!/usr/bin/env bash
# Revisa una imagen ya armada ANTES de guardarla en un registro público: que no lleve llaves, contraseñas,
# archivos .env, respaldos ni archivos subidos por la gente.
#
#   bash deploy/revisar-imagen.sh <imagen>
#
# La imagen se arma de una copia limpia del repositorio (que ya es público) y de los datos públicos de la web, así
# que no debería traer nada de esto; la revisión existe para que un descuido futuro (un COPY de más, un argumento
# con una llave) detenga el armado en vez de publicarse. Sale con 1 y dice qué encontró. No imprime el contenido.
set -euo pipefail

IMAGEN="${1:-}"
[ -n "$IMAGEN" ] || { echo "ALTO: falta la imagen"; exit 1; }
T="$(mktemp -d)"; C=""
limpiar() { [ -z "$C" ] || docker rm -f "$C" > /dev/null 2>&1; rm -rf "$T"; }
trap limpiar EXIT

C="$(docker create "$IMAGEN" 2>/dev/null || docker create "$IMAGEN" /nada)"
docker export "$C" > "$T/fs.tar"
tar -tf "$T/fs.tar" > "$T/lista.txt"
FALLAS=0
falla() { echo "ENCONTRADO: $1"; FALLAS=$((FALLAS + 1)); }

# Lo de la aplicación: todo menos el sistema y las librerías de terceros (traen llaves de ejemplo y certificados).
grep -vE '^(etc|usr|var/lib|lib|lib64|bin|sbin|proc|sys|dev|opt/yarn[^/]*|root/\.npm)/|(^|/)node_modules/' "$T/lista.txt" > "$T/app.txt" || true

# 1. Archivos de entorno (se acepta el de ejemplo).
L="$(grep -E '(^|/)\.env(\.[^/]*)?$' "$T/app.txt" | grep -vE '\.env\.(example|sample|template)$' || true)"
[ -z "$L" ] || falla "archivos de entorno: $(echo "$L" | head -5 | tr '\n' ' ')"

# 2. Llaves, certificados y almacenes de llaves.
L="$(grep -iE '\.(pem|key|p12|pfx|jks|keystore|cer|crt|ppk)$|(^|/)id_(rsa|ed25519|ecdsa)$|service-?account[^/]*\.json$|google-services\.json$|credentials?[^/]*\.(json|xlsx)$' "$T/app.txt" || true)"
[ -z "$L" ] || falla "llaves o credenciales: $(echo "$L" | head -5 | tr '\n' ' ')"

# 3. Respaldos y volcados de base.
L="$(grep -iE '\.(dump|bak|sql\.gz|pgdump|sqlite3?|db)$|(^|/)(db-backups|respaldos?[^/]*)/.' "$T/app.txt" || true)"
[ -z "$L" ] || falla "respaldos o bases: $(echo "$L" | head -5 | tr '\n' ' ')"

# 4. Archivos subidos por la gente: la carpeta debe ir vacía.
L="$(grep -E '(^|/)uploads/.+[^/]$' "$T/app.txt" | grep -vE '(^|/)(public|\.next|dist)/' || true)"
[ -z "$L" ] || falla "archivos en uploads: $(echo "$L" | wc -l)"

# 5. Texto con forma de llave dentro de lo de la aplicación (sin node_modules).
mkdir "$T/fs"
tar -xf "$T/fs.tar" -C "$T/fs" --exclude='node_modules' --exclude='./usr' --exclude='usr' --exclude='etc' --exclude='lib' --exclude='var' --exclude='bin' --exclude='sbin' --exclude='dev' --exclude='proc' --exclude='sys' 2>/dev/null || true
# Una llave privada cuenta solo si trae su contenido: el código que arma el encabezado de un PEM no es una llave.
PATRON='-----BEGIN [A-Z ]*PRIVATE KEY-----\s*(\\n|\\r)*[A-Za-z0-9+/]{40,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-(proj|live)-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|postgres(ql)?://[^:/@ ]+:[^@ ]{6,}@'
L="$(grep -rIlPz -e "$PATRON" "$T/fs" 2>/dev/null | tr '\0' '\n' | sed "s#^$T/fs/##" || true)"
[ -z "$L" ] || falla "texto con forma de llave en: $(echo "$L" | head -5 | tr '\n' ' ')"

# 6. Variables y argumentos guardados en la propia imagen.
docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$IMAGEN" > "$T/env.txt"
docker history --no-trunc --format '{{.CreatedBy}}' "$IMAGEN" > "$T/historia.txt"
L="$(grep -iE '^[A-Z0-9_]*(SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|CREDENTIAL|DATABASE_URL|_KEY)[A-Z0-9_]*=.+' "$T/env.txt" | cut -d= -f1 || true)"
[ -z "$L" ] || falla "variables con nombre de secreto: $(echo "$L" | tr '\n' ' ')"
L="$(grep -oiE '\b[A-Z0-9_]*(SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE|CREDENTIAL|DATABASE_URL)[A-Z0-9_]*=[^ ]+' "$T/historia.txt" | cut -d= -f1 | sort -u || true)"
[ -z "$L" ] || falla "argumentos de armado con nombre de secreto: $(echo "$L" | tr '\n' ' ')"
grep -qPz -e "$PATRON" "$T/env.txt" "$T/historia.txt" && falla 'texto con forma de llave en las variables o en la historia de la imagen' || true

echo "REVISADOS=$(wc -l < "$T/app.txt") archivos de la aplicación, $(wc -l < "$T/lista.txt") en total"
[ "$FALLAS" = 0 ] || { echo "ALTO: la imagen no se guarda. Hallazgos: $FALLAS"; exit 1; }
echo "REVISION=limpia"
