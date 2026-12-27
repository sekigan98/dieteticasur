param(
  [Parameter(Mandatory=$true)][string]$Msi,
  [Parameter(Mandatory=$true)][string]$ExpectedVersion
)
$ErrorActionPreference = 'Stop'
$path = (Resolve-Path -LiteralPath $Msi).Path
$installer = New-Object -ComObject WindowsInstaller.Installer
$db = $installer.OpenDatabase($path, 0)
function Read-Property([string]$Name) {
  $sql = 'SELECT `Value` FROM `Property` WHERE `Property` = ''{0}''' -f $Name
  $view = $db.OpenView($sql)
  try {
    $view.Execute()
    $record = $view.Fetch()
    if ($null -eq $record) { throw "Falta propiedad MSI: $Name" }
    return $record.StringData(1)
  } finally { $view.Close() }
}
if ((Read-Property 'ProductVersion') -ne $ExpectedVersion) { throw 'Version MSI incorrecta.' }
if ((Read-Property 'ProductName') -ne 'Dietética Sur · Ticketera') { throw 'Nombre MSI incorrecto.' }
if ((Read-Property 'Manufacturer') -ne 'Dietética Sur') { throw 'Fabricante MSI incorrecto.' }
$view = $db.OpenView('SELECT `FileName` FROM `File`')
$view.Execute()
$files = @()
while ($null -ne ($record = $view.Fetch())) { $files += ($record.StringData(1) -split '\|')[-1] }
$view.Close()
if ($files.Count -ne 1 -or $files[0] -ne 'Dietetica-Sur-Ticketera.exe') { throw "Archivos MSI inesperados: $files" }
$view = $db.OpenView('SELECT `Shortcut`, `Directory_`, `Target` FROM `Shortcut`')
$view.Execute()
$shortcuts = @{}
while ($null -ne ($record = $view.Fetch())) {
  $shortcuts[$record.StringData(1)] = @($record.StringData(2), $record.StringData(3))
}
$view.Close()
if ($shortcuts.Count -ne 2 -or $shortcuts['DesktopShortcut'][0] -ne 'DesktopFolder' -or $shortcuts['StartMenuShortcut'][0] -ne 'ProgramMenuFolder') { throw 'Faltan accesos del escritorio o Inicio.' }
if ($shortcuts['DesktopShortcut'][1] -ne '[#TicketeraExe]' -or $shortcuts['StartMenuShortcut'][1] -ne '[#TicketeraExe]') { throw 'Destino de acceso directo incorrecto.' }
if ((Read-Property 'SUR_OPEN_APP') -ne '1') { throw 'Abrir al finalizar debe aparecer marcado.' }
$view = $db.OpenView('SELECT `Argument`, `Condition`, `Ordering` FROM `ControlEvent` WHERE `Dialog_` = ''SurSuccessDialog'' AND `Control_` = ''Finish'' AND `Event` = ''MsiLaunchApp''')
$view.Execute()
$record = $view.Fetch()
if ($null -eq $record -or $record.StringData(1) -ne '"[#TicketeraExe]" --after-install' -or $record.StringData(2) -ne 'SUR_OPEN_APP = "1" AND NOT (REMOVE~="ALL") AND NOT ReplacedInUseFiles' -or $record.IntegerData(3) -ne 2) { throw 'Evento de apertura al finalizar incorrecto.' }
$view.Close()
$view = $db.OpenView('SELECT `Sequence`, `Condition` FROM `InstallUISequence` WHERE `Action` = ''SurSuccessDialog''')
$view.Execute()
$record = $view.Fetch()
if ($null -eq $record -or $record.IntegerData(1) -ne -1 -or $record.StringData(2) -ne 'NOT (REMOVE~="ALL") AND NOT UPGRADINGPRODUCTCODE') { throw 'La pantalla final debe mostrarse solo tras una instalación correcta.' }
$view.Close()
$signature = Get-AuthenticodeSignature -LiteralPath $path
if ($signature.Status -notin @('Valid', 'NotSigned')) { throw "Firma MSI no valida: $($signature.Status)" }
Write-Host "MSI ${ExpectedVersion}: $($signature.Status)"
Get-FileHash -Algorithm SHA256 -LiteralPath $path | Format-List
