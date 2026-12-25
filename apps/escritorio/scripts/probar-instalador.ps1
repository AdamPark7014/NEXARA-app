# Instala Nexara como lo haría una persona (Siguiente, Siguiente…), toma capturas, revisa lo que quedó y desinstala.
# Pensado para el Windows limpio de GitHub Actions; no lo corras en una computadora que ya tenga Nexara.
param([Parameter(Mandatory)][string]$Instalador, [string]$Capturas = 'capturas')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
New-Item -ItemType Directory -Force $Capturas | Out-Null

function Capturar($nombre) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($img)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $img.Save((Join-Path $Capturas "$nombre.png")); $g.Dispose(); $img.Dispose()
}
Add-Type -Namespace Win -Name Api -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
'@
# En este Windows los botones del asistente llegan sin su tipo: se buscan por clase y se presionan con BM_CLICK.
function Buscar($raiz, $patron) {
  $c = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ClassNameProperty), 'Button'
  $raiz.FindAll('Descendants', $c) | Where-Object { ($_.Current.Name -replace '&') -match $patron } | Select-Object -First 1
}
function Presionar($b) { [void][Win.Api]::PostMessage([IntPtr]$b.Current.NativeWindowHandle, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) }
function Exigir($bien, $que) { if (-not $bien) { throw "FALLA: $que" }; Write-Host "OK  $que" }
$Raiz = [System.Windows.Automation.AutomationElement]::RootElement

function Asistente {
  $Raiz.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition) |
    Where-Object { $_.Current.ClassName -eq '#32770' -and $_.Current.Name -match 'Nexara' } | Select-Object -First 1
}

$Raiz.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition) |
  Where-Object { $_.Current.ClassName -eq 'CASCADIA_HOSTING_WINDOW_CLASS' } |
  ForEach-Object { [void][Win.Api]::ShowWindow([IntPtr]$_.Current.NativeWindowHandle, 6) } # la consola de GitHub no sale en la foto

Start-Process $Instalador
for ($i = 0; $i -lt 60 -and -not (Asistente); $i++) { Start-Sleep 1 }
Exigir (Asistente) 'abre el asistente'
$fin = $false
for ($paso = 1; $paso -le 8 -and -not $fin; $paso++) {
  $b = $null
  for ($i = 0; $i -lt 60; $i++) {
    $v = Asistente
    if ($v) { $b = Buscar $v '^(Siguiente|Instalar|Terminar)' }
    if ($b -and $b.Current.IsEnabled) { break }
    Start-Sleep 1
  }
  if (-not $b) { # deja ver qué había
    Capturar "falla-$paso"
    $Raiz.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { Write-Host "ventana: [$($_.Current.ClassName)] $($_.Current.Name)" }
    if ($v) { $v.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { Write-Host "  [$($_.Current.ClassName)] $($_.Current.ControlType.ProgrammaticName) $($_.Current.Name)" } }
  }
  Exigir ($b -and $b.Current.IsEnabled) "paso $paso listo"
  Start-Sleep 1
  Capturar "instalador-$paso"
  $fin = ($b.Current.Name -replace '&') -match 'Terminar'
  Write-Host "    botón: $($b.Current.Name)"
  Presionar $b
  Start-Sleep 2
}
Exigir $fin 'el asistente termina'

for ($i = 0; $i -lt 40 -and -not (Get-Process Nexara -ErrorAction SilentlyContinue | Where-Object MainWindowHandle); $i++) { Start-Sleep 1 }
Exigir (Get-Process Nexara -ErrorAction SilentlyContinue) 'Nexara abre al terminar'
Start-Sleep 12
Capturar 'app-abierta'

$llave = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -Match '^Nexara'
Exigir $llave "aparece en Aplicaciones instaladas ($($llave.DisplayName) $($llave.DisplayVersion))"
Exigir (Test-Path "$([Environment]::GetFolderPath('Desktop'))\Nexara.lnk") 'acceso en el escritorio'
Exigir (Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter Nexara.lnk) 'acceso en el menú Inicio'
Exigir (Test-Path 'HKCU:\Software\Classes\nexara') 'enlaces nexara://'

Get-Process Nexara | Stop-Process -Force; Start-Sleep 2
Capturar 'escritorio'
$exe = ($llave.QuietUninstallString -split '"')[1]
Start-Process $exe -ArgumentList '/currentuser', '/S' -Wait
for ($i = 0; $i -lt 30 -and (Test-Path (Join-Path (Split-Path $exe) 'Nexara.exe')); $i++) { Start-Sleep 1 }
Exigir (-not (Test-Path (Join-Path (Split-Path $exe) 'Nexara.exe'))) 'desinstala el programa'
Exigir (-not (Test-Path "$([Environment]::GetFolderPath('Desktop'))\Nexara.lnk")) 'quita el acceso del escritorio'
