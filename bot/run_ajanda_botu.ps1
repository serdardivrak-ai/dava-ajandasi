param(
  [string]$Cikti = ''
)
$ErrorActionPreference = 'Continue'
$bot = $PSScriptRoot
$logDir = Join-Path $bot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ('ajanda-botu-' + (Get-Date -Format 'yyyy-MM-dd') + '.log')
Add-Content -LiteralPath $log -Value ('=== Ajanda botu ' + (Get-Date -Format o) + ' ===')
# Ortak De Jure kilidi (Global\ADA-HUKUK-DEJURE-PIPELINE-LOCK) Python tarafında alınır.
$args2 = @('-I', (Join-Path $bot 'ajanda_botu.py'))
if ($Cikti) { $args2 += @('--cikti', $Cikti) }
& 'C:\Python314\python.exe' @args2 2>&1 | Out-File -LiteralPath $log -Append -Encoding utf8
$rc = $LASTEXITCODE
if ($rc -eq 0 -and $Cikti) { & 'C:\Python314\python.exe' -I (Join-Path $bot 'taraf_rehberi.py') --sureler $Cikti --arsiv-listesi (Join-Path (Split-Path -Parent $Cikti) 'Dava_Arsiv_Listesi.tsv') --cikti (Join-Path (Split-Path -Parent $Cikti) 'dava-taraflari.csv') 2>&1 | Out-File -LiteralPath $log -Append -Encoding utf8 }
Add-Content -LiteralPath $log -Value ('rc=' + $rc)
exit $rc
