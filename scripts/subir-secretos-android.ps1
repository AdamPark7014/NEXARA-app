<#
.SINOPSIS
    Carga en AdamPark7014/NEXARA-app los secretos que necesita «Android · Google Play».

.DESCRIPCION
    Lee la llave de SUBIDA tal como la usa Gradle en la PC de Adam
    (apps/mobile-native/android/key.properties y nexara-upload.jks), google-services.json,
    GOOGLE_MAPS_API_KEY de local.properties y la cuenta de servicio de Play
    (%USERPROFILE%\.claves\play-publisher.json), y los publica con `gh secret set` por stdin.
    Ningún valor se imprime ni queda en la línea de comandos.

.EJEMPLO
    pwsh -File scripts\subir-secretos-android.ps1
#>
[CmdletBinding()]
param(
    [string]$Repo = 'AdamPark7014/NEXARA-app',
    [string]$AndroidDir = (Join-Path $PSScriptRoot '..\apps\mobile-native\android'),
    [string]$PlayJson = (Join-Path $env:USERPROFILE '.claves\play-publisher.json')
)

$ErrorActionPreference = 'Stop'
function Fallo($m) { Write-Host "  ERROR: $m" -ForegroundColor Red; exit 1 }

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Fallo "No hay 'gh' en el PATH." }
& gh auth status 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { Fallo 'GitHub CLI sin sesión: gh auth login' }

function Read-Properties([string]$ruta) {
    $props = @{}
    foreach ($linea in [System.IO.File]::ReadAllLines($ruta)) {
        $l = $linea.Trim()
        if ($l -eq '' -or $l.StartsWith('#') -or $l.StartsWith('!')) { continue }
        $i = $l.IndexOf('=')
        if ($i -lt 1) { continue }
        $props[$l.Substring(0, $i).Trim()] = $l.Substring($i + 1).Trim()
    }
    return $props
}

$AndroidDir = [System.IO.Path]::GetFullPath($AndroidDir)
$keyProps = Join-Path $AndroidDir 'key.properties'
$localProps = Join-Path $AndroidDir 'local.properties'
$gsJson = Join-Path $AndroidDir 'app\google-services.json'
foreach ($f in $keyProps, $localProps, $gsJson, $PlayJson) { if (-not (Test-Path $f)) { Fallo "No encuentro $f" } }

$k = Read-Properties $keyProps
foreach ($c in 'storeFile', 'storePassword', 'keyAlias', 'keyPassword') { if (-not $k[$c]) { Fallo "key.properties no trae $c." } }
$jks = $k.storeFile
if (-not [System.IO.Path]::IsPathRooted($jks)) { $jks = Join-Path $AndroidDir $jks }
if (-not (Test-Path $jks)) { Fallo "No encuentro el keystore $jks" }
$maps = (Read-Properties $localProps).GOOGLE_MAPS_API_KEY
if (-not $maps) { Fallo 'local.properties no trae GOOGLE_MAPS_API_KEY.' }

function Poner([string]$nombre, [string]$valor) {
    $valor | & gh secret set $nombre --repo $Repo 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Fallo "No se pudo guardar $nombre en $Repo." }
    Write-Host "  ok  $nombre" -ForegroundColor Green
}

try {
    Write-Host "Cargando secretos en $Repo ..."
    Poner 'ANDROID_UPLOAD_KEYSTORE_BASE64' ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes($jks)))
    Poner 'ANDROID_KEYSTORE_PASSWORD' $k.storePassword
    Poner 'ANDROID_KEY_ALIAS' $k.keyAlias
    Poner 'ANDROID_KEY_PASSWORD' $k.keyPassword
    Poner 'GOOGLE_SERVICES_JSON_BASE64' ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes($gsJson)))
    Poner 'GOOGLE_MAPS_API_KEY' $maps
    Poner 'PLAY_SERVICE_ACCOUNT_JSON' ([System.IO.File]::ReadAllText($PlayJson))
}
finally { $k = $null; $maps = $null }

Write-Host 'Listo. Lanza: gh workflow run android-play.yml -f version=X.Y.Z -f build=N' -ForegroundColor Cyan
