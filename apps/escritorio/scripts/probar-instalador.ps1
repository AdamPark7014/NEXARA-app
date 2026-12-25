# Instala Nexara como lo haría una persona, toma capturas, prueba una actualización de verdad y desinstala.
# Pensado para el Windows limpio de GitHub Actions; no lo corras en una computadora que ya tenga Nexara.
param(
  [Parameter(Mandatory)][string]$Instalador,
  [string]$Actualizacion, # carpeta con latest.yml y el paquete de una versión más nueva
  [string]$VersionNueva,
  [string]$Capturas = 'capturas'
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Win -Name Api -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
public struct RECT { public int L, T, R, B; }
'@
New-Item -ItemType Directory -Force $Capturas | Out-Null
$AE = [System.Windows.Automation.AutomationElement]
$Todo = [System.Windows.Automation.Condition]::TrueCondition

function Capturar($nombre) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $img = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($img)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $img.Save((Join-Path $Capturas "$nombre.png")); $g.Dispose(); $img.Dispose()
}
# Una falla se anota y la prueba sigue, para verlas todas en una sola corrida; al final truena.
$Fallas = @()
function Exigir($bien, $que) {
  if ($bien) { Write-Host "OK  $que"; return }
  $script:Fallas += $que; Write-Host "FALLA: $que"; Capturar "falla-$($Fallas.Count)"
}
function Esperar($segundos, [scriptblock]$que) {
  for ($i = 0; $i -lt $segundos * 2; $i++) { $r = & $que; if ($r) { return $r }; Start-Sleep -Milliseconds 500 }
}
function Boton($id) {
  $v = $AE::RootElement.FindFirst('Children', (New-Object System.Windows.Automation.PropertyCondition ($AE::NameProperty), 'Instalador de Nexara'))
  if (-not $v) { return }
  $b = $v.FindFirst('Descendants', (New-Object System.Windows.Automation.PropertyCondition ($AE::AutomationIdProperty), $id))
  if ($b -and -not $b.Current.IsOffscreen) { $b }
}
function Presionar($id) {
  $b = Esperar 30 { Boton $id }
  Exigir $b "se ve «$id»"
  $p = $null
  if ($b.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke() }
  else { $b.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle() }
  Start-Sleep 1
}
function Ventana { Get-Process Nexara -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1 }
function Instalada { Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.DisplayName -match '^Nexara' } }
function AlEncender { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).Nexara }
$Escritorio = "$([Environment]::GetFolderPath('Desktop'))\Nexara.lnk"

# La consola de GitHub y sus avisos no salen en las fotos.
$AE::RootElement.FindAll('Children', $Todo) | Where-Object { $_.Current.ClassName -in 'CASCADIA_HOSTING_WINDOW_CLASS', '#32770' } |
  ForEach-Object { [void][Win.Api]::ShowWindow([IntPtr]$_.Current.NativeWindowHandle, 0) }

# ── Instalar ──
Start-Process $Instalador
Exigir (Esperar 60 { Boton 'Instalar' }) 'abre el instalador'
Start-Sleep 2; Capturar 'instalador-1-bienvenida'
Presionar 'VerOpciones'; Presionar 'AlEncender'
Capturar 'instalador-2-opciones'
$reloj = [Diagnostics.Stopwatch]::StartNew()
Presionar 'InstalarConOpciones'
for ($i = 1; $i -le 60 -and -not (Boton 'Abrir') -and -not (Boton 'Reintentar'); $i++) {
  if ($i % 3 -eq 1) { Capturar ("instalador-3-avance-{0:00}" -f $i) }
  Start-Sleep 1
}
Get-Content "$env:TEMP\nexara-instalador.log" -Encoding UTF8 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "    $_" }
Exigir (Boton 'Abrir') "termina de instalar en $([int]$reloj.Elapsed.TotalSeconds) s"
Capturar 'instalador-4-listo'
$app = Instalada
Exigir $app "aparece en Aplicaciones instaladas ($($app.DisplayName) $($app.DisplayVersion))"
$exe = Join-Path (Split-Path ($app.DisplayIcon -split ',')[0]) 'Nexara.exe'
Exigir (Test-Path $exe) "el programa está en $exe"
Exigir (Test-Path $Escritorio) 'acceso en el escritorio'
Exigir (Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter Nexara.lnk) 'acceso en el menú Inicio'
Exigir ((AlEncender) -match 'Nexara\.exe" --oculto') 'abre al encender'
Exigir (Esperar 15 { -not (Get-ChildItem $env:TEMP -Directory | Where-Object Name -match '^Nexara-[0-9a-f]{32}$') }) 'borra el paquete temporal'

# ── Abrir ──
if ($Actualizacion) { # la app busca su versión nueva en esta carpeta en lugar de internet
  "provider: generic`nurl: http://127.0.0.1:8099`nupdaterCacheDirName: nexara-escritorio-updater" | Set-Content (Join-Path (Split-Path $exe) 'resources\app-update.yml')
  $servidor = Start-Process python -ArgumentList '-m', 'http.server', '8099', '--bind', '127.0.0.1', '-d', "`"$Actualizacion`"" -PassThru -WindowStyle Hidden
  Exigir (Esperar 10 { try { (Invoke-WebRequest http://127.0.0.1:8099/latest.yml -UseBasicParsing).StatusCode -eq 200 } catch { } }) 'la versión nueva se puede bajar'
  Get-Content (Join-Path $Actualizacion 'latest.yml') | ForEach-Object { Write-Host "    $_" }
}
Presionar 'Abrir'
Exigir (Esperar 40 { Ventana }) 'Nexara abre al terminar'
Exigir (Test-Path 'HKCU:\Software\Classes\nexara') 'enlaces nexara://'
Start-Sleep 12; Capturar 'app-abierta'

# ── Aviso de Windows: sale la primera vez que se cierra la ventana ──
[void][Win.Api]::PostMessage((Ventana).MainWindowHandle, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
Start-Sleep 2; Capturar 'aviso-de-windows'
Exigir (-not (Ventana)) 'la ventana se cierra'
Exigir (Get-Process Nexara -ErrorAction SilentlyContinue) 'sigue abierta al cerrar la ventana'
Start-Process $exe
Exigir (Esperar 15 { Ventana }) 'vuelve al abrirla otra vez'

# ── Actualización de verdad ──
if ($Actualizacion) {
  # Se vuelve a abrir desde aquí para guardar lo que anota el actualizador.
  Get-Process Nexara | Stop-Process -Force; Start-Sleep 2
  $env:ELECTRON_ENABLE_LOGGING = '1'
  Start-Process $exe -RedirectStandardOutput bitacora.txt -RedirectStandardError errores.txt
  Exigir (Esperar 90 { Get-ChildItem "$env:LOCALAPPDATA\nexara-escritorio-updater\pending\*.exe" -ErrorAction SilentlyContinue }) 'baja la versión nueva sola'
  Get-Content bitacora.txt, errores.txt -Encoding UTF8 | Select-Object -First 40 | ForEach-Object { Write-Host "    $_" }
  Start-Sleep 6; Capturar 'actualizacion-lista'
  $r = New-Object Win.Api+RECT
  [void][Win.Api]::SetForegroundWindow((Ventana).MainWindowHandle)
  [void][Win.Api]::GetWindowRect((Ventana).MainWindowHandle, [ref]$r)
  [void][Win.Api]::SetCursorPos($r.L + 300, $r.T + 20)
  [Win.Api]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [Win.Api]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
  Exigir (Esperar 90 { (Instalada).DisplayVersion -eq $VersionNueva }) "se actualiza a la $VersionNueva"
  Exigir (Esperar 60 { Ventana }) 'y vuelve a abrir sola'
  Exigir (AlEncender) 'conserva abrir al encender'
  Start-Sleep 8; Capturar 'actualizada'
  Stop-Process $servidor
}

# ── Reinstalar: reconoce la que ya está ──
Get-Process Nexara | Stop-Process -Force; Start-Sleep 2
Start-Process $Instalador
Exigir (Esperar 60 { Boton 'Instalar' }) 'reconoce la instalada'
Start-Sleep 2; Capturar 'instalador-5-ya-instalada'
Presionar 'Cerrar'

# ── Desinstalar ──
$quitar = ((Instalada).QuietUninstallString -split '"')[1]
Start-Process $quitar -ArgumentList '/currentuser', '/S' -Wait
Exigir (Esperar 40 { -not (Test-Path $exe) }) 'desinstala el programa'
Exigir (-not (Test-Path $Escritorio)) 'quita el acceso del escritorio'
Exigir (-not (AlEncender)) 'quita abrir al encender'
if ($Fallas) { throw "$($Fallas.Count) fallas: $($Fallas -join '; ')" }
