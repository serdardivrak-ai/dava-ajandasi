# Bot Gözetmeni (Adım Y5 / Paket B) — zamanlanmış görev için sarmalayıcı.
# `bot-istek-*.json` isteklerini işler, `bot-durum.json`'u günceller.
# Ortak De Jure kilidi (Global\ADA-HUKUK-DEJURE-PIPELINE-LOCK) Python tarafında
# alınır; gözetmen ikinci kilit ALMAZ.
#
# Zamanlanmış görev kaydı kullanıcı tarafından yapılır (bkz. README.md):
#   ad: ADA-HUKUK-BOT-GOZETMENI-5DK, her 5 dakika, -User 'ADA-HUKUK\ADA-HUKUK'
param(
  [string]$VeriKlasoru = ''
)
$ErrorActionPreference = 'Continue'
$bot = $PSScriptRoot
$logDir = Join-Path $bot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ('bot-gozetmeni-' + (Get-Date -Format 'yyyy-MM-dd') + '.log')
Add-Content -LiteralPath $log -Value ('=== Bot Gözetmeni ' + (Get-Date -Format o) + ' ===')
# Veri klasörü: parametre > ortam değişkeni AJANDA_VERI_KLASORU > boş (gözetmen kendi cwd'si)
if (-not $VeriKlasoru) { $VeriKlasoru = $env:AJANDA_VERI_KLASORU }
$args2 = @('-I', (Join-Path $bot 'bot_gozetmeni.py'), '--once')
if ($VeriKlasoru) { $args2 += @('--veri-klasoru', $VeriKlasoru) }
& 'C:\Python314\python.exe' @args2 2>&1 | Out-File -LiteralPath $log -Append -Encoding utf8
$rc = $LASTEXITCODE
Add-Content -LiteralPath $log -Value ('rc=' + $rc)
exit $rc
