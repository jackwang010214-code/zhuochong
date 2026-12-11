$ErrorActionPreference = 'Stop'
$project = Split-Path $PSScriptRoot -Parent
$output = Join-Path $project 'native-release'
New-Item -ItemType Directory -Force -Path $output | Out-Null
$compiler = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$framework = Split-Path $compiler
$payload = Join-Path $project 'release-build\RiskPet-0.9.7-win.exe'
if (-not (Test-Path -LiteralPath $payload)) { throw 'Build the 0.9.7 standard installer first.' }
$compileArgs = @('/nologo','/target:winexe','/platform:x64','/optimize+',
  ('/out:' + (Join-Path $output 'RiskPet-0.9.7-Setup.exe')),
  ('/win32icon:' + (Join-Path $project 'build\icon.ico')),
  ('/reference:' + (Join-Path $framework 'WPF\PresentationFramework.dll')),
  ('/reference:' + (Join-Path $framework 'WPF\PresentationCore.dll')),
  ('/reference:' + (Join-Path $framework 'WPF\WindowsBase.dll')),
  '/reference:System.Xaml.dll','/reference:System.Windows.Forms.dll','/reference:System.Web.Extensions.dll',
  ('/resource:' + $payload + ',payload'),
  ('/resource:' + (Join-Path $project 'installer\assets\install-manifest.json') + ',manifest'),
  ('/resource:' + (Join-Path $project 'installer\assets\welcome-art.png') + ',art'),
  ('/resource:' + (Join-Path $project 'assets\ui\brand-icon.png') + ',brand'),
  ('/resource:' + (Join-Path $project 'native-installer\Window.xaml') + ',window'),
  (Join-Path $project 'native-installer\Setup.cs'))
& $compiler @compileArgs
if ($LASTEXITCODE -ne 0) { throw 'Native installer compile failed.' }
Get-Item -LiteralPath (Join-Path $output 'RiskPet-0.9.7-Setup.exe') | Select-Object Name,Length
