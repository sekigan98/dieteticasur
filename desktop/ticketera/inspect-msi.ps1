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
$signature = Get-AuthenticodeSignature -LiteralPath $path
if ($signature.Status -notin @('Valid', 'NotSigned')) { throw "Firma MSI no valida: $($signature.Status)" }
Write-Host "MSI ${ExpectedVersion}: $($signature.Status)"
Get-FileHash -Algorithm SHA256 -LiteralPath $path | Format-List
