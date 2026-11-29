param(
  [string]$Cikti = '',
  # Paket F ekleri (DUZELT-AJAN-3): taraf rehberi adımı OPT-IN.
  [string]$ArsivListesi = '',
  [switch]$TarafRehberi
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
# Taraf rehberi adımı YALNIZ -TarafRehberi verilmişse çalışır; varsayılan kapalı.
# Mevcut zamanlanmış görevin bugünkü davranışı DEĞİŞMEZ.
# Rehber adımının kendi çıkış kodu ayrı satıra yazılır; ajanda botunun rc'si DEĞİŞMEZ.
# 06:47 bulut görevi kapatılmadan -TarafRehberi açılmaz; kararı kullanıcı verir (talimat madde 7).
if ($TarafRehberi -and $rc -eq 0 -and $Cikti) {
  $tarafArgs = @(
    '-I', (Join-Path $bot 'taraf_rehberi.py'),
    '--sureler', $Cikti,
    '--cikti', (Join-Path (Split-Path -Parent $Cikti) 'dava-taraflari.csv')
  )
  if ($ArsivListesi) {
    if (Test-Path -LiteralPath $ArsivListesi) {
      $tarafArgs += @('--arsiv-listesi', $ArsivListesi)
    } else {
      Add-Content -LiteralPath $log -Value 'Arşiv listesi bulunamadı: Mkod/Kart sütunları boş kalır'
    }
  }
  & 'C:\Python314\python.exe' @tarafArgs 2>&1 | Out-File -LiteralPath $log -Append -Encoding utf8
  $tarafRc = $LASTEXITCODE
  Add-Content -LiteralPath $log -Value ('taraf_rehberi rc=' + $tarafRc)
}
Add-Content -LiteralPath $log -Value ('rc=' + $rc)
exit $rc
