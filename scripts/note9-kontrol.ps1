# Note 9 kontrol betiği — Windows (adb). Yalnız okur; kurulum (-Kur) dışında telefonda hiçbir şey değiştirmez.
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$BuildGradle = Join-Path $RepoRoot "android\app\build.gradle"

$Package = "com.davaajandasi.app"
if (Test-Path $BuildGradle) {
    $line = (Select-String -Path $BuildGradle -Pattern 'applicationId' | Select-Object -First 1).Line
    if ($line -match 'applicationId\s+"([^"]+)"') {
        $Package = $Matches[1]
    }
}

# Argüman ayrıştırma (-- ve - destekli)
$Kur = ""
$Log = 0
$MaskeTesti = $false
$i = 0
$argv = $args
while ($i -lt $argv.Count) {
    switch ($argv[$i]) {
        '--kur' { $Kur = $argv[$i+1]; $i += 2; continue }
        '--log' { $Log = [int]$argv[$i+1]; $i += 2; continue }
        '--maske-testi' { $MaskeTesti = $true; $i += 1; continue }
        '-Kur' { $Kur = $argv[$i+1]; $i += 2; continue }
        '-Log' { $Log = [int]$argv[$i+1]; $i += 2; continue }
        '-MaskeTesti' { $MaskeTesti = $true; $i += 1; continue }
    }
    $i++
}

function Maskele {
    param([string]$Metin)
    $Metin = [regex]::Replace($Metin, '\d{11}', '***********')
    $Metin = [regex]::Replace($Metin, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '***@***')
    $Metin = [regex]::Replace($Metin, '\d{4}/\d+', '****/***')
    return $Metin
}

# adb kontrolü
if (-not (Get-Command adb -ErrorAction SilentlyContinue)) {
    Write-Host "adb bulunamadı. Windows için: platform-tools zip'ini indirip PATH'e ekleyin."
    exit 1
}

# maske-testi cihaz gerektirmez
if ($MaskeTesti) {
    $input = "TCKN 12345678901 müvekkil`nmail: foo.bar@example.com`nesas 2024/12345`nkarisik 12345678901 foo@bar.com 2023/99`n"
    # satır satır karşılaştır
    $inLines = @('TCKN 12345678901 müvekkil','mail: foo.bar@example.com','esas 2024/12345','karisik 12345678901 foo@bar.com 2023/99')
    $exLines = @('TCKN *********** müvekkil','mail: ***@***','esas ****/***','karisik *********** ***@*** ****/***')
    $acLines = $inLines | ForEach-Object { Maskele $_ }
    $passed = 0
    $total = $exLines.Count
    for ($k = 0; $k -lt $total; $k++) {
        if ($acLines[$k] -eq $exLines[$k]) { $passed++ }
    }
    Write-Host "maske testi: $passed/$total"
    exit 0
}

# cihaz kontrolü
$state = (adb get-state 2>$null)
if ($state -ne 'device') {
    Write-Host "Cihaz bağlı değil veya yetkilendirilmemiş. USB hata ayıklamayı açın ve 'Bu bilgisayara her zaman izin ver' onayını verin."
    exit 1
}

$RequiredPerms = @('READ_CALENDAR','READ_CONTACTS','POST_NOTIFICATIONS')

function IstinEksik {
    param([string]$Dump)
    $missing = @()
    foreach ($p in $RequiredPerms) {
        if ($Dump -notmatch $p) { $missing += $p; continue }
        $line = ($Dump -split "`n" | Where-Object { $_ -match $p } | Select-Object -First 1)
        if ($line -match 'granted=false|DENIED') { $missing += $p }
    }
    if ($missing.Count -eq 0) { return "yok" }
    return ($missing -join ' ')
}

# --Kur
if ($Kur -ne "") {
    if (-not (Test-Path $Kur)) { Write-Host "APK bulunamadı: $Kur"; exit 2 }
    $dumpBefore = (adb shell dumpsys package $Package 2>$null)
    $vnBefore = if ($dumpBefore -match 'versionName=(\S+)') { $Matches[1] } else { '?' }
    $vcBefore = if ($dumpBefore -match 'versionCode=(\d+)') { $Matches[1] } else { '?' }
    Write-Host "Önceki sürüm: versionName=$vnBefore versionCode=$vcBefore"
    adb install -r $Kur
    $dumpAfter = (adb shell dumpsys package $Package 2>$null)
    $vnAfter = if ($dumpAfter -match 'versionName=(\S+)') { $Matches[1] } else { '?' }
    $vcAfter = if ($dumpAfter -match 'versionCode=(\d+)') { $Matches[1] } else { '?' }
    Write-Host "Sonraki sürüm: versionName=$vnAfter versionCode=$vcAfter"
    exit 0
}

# --Log
if ($Log -gt 0) {
    $out = Join-Path ([Environment]::GetFolderPath('Desktop')) ("note9-kontrol-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".txt")
    Write-Host "$Log dakika logcat toplanıyor..."
    $raw = "$out.raw"
    # timeout via Start-Process? Use a job with sleep
    $proc = Start-Process -FilePath "adb" -ArgumentList "logcat","-v","threadtime" -RedirectStandardOutput $raw -PassThru -NoNewWindow
    Start-Sleep -Seconds ($Log * 60)
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    $filtered = (Get-Content $raw -ErrorAction SilentlyContinue | Where-Object { $_ -match "$Package|chromium|Capacitor|AndroidRuntime" })
    $masked = $filtered | ForEach-Object { Maskele $_ }
    $masked | Set-Content -Path $out -Encoding UTF8
    Remove-Item $raw -ErrorAction SilentlyContinue
    $crashes = ($masked | Where-Object { $_ -match "Process:.*$Package" }).Count
    $jserrs = ($masked | Where-Object { $_ -match 'chromium.*(error|exception)|Uncaught|JS error' }).Count
    Write-Host "Log kaydedildi: $out"
    $masked | Select-Object -First 20 | ForEach-Object { Write-Host $_ }
    Write-Host "---- özet ----"
    Write-Host "Çöküş: $crashes · JS hatası: $jserrs · (PSS ve izin için argümansız çalıştırın)"
    exit 0
}

# info (default)
Write-Host "=== Cihaz Bilgisi ==="
Write-Host "Seri no: $(adb get-serialno 2>$null)"
Write-Host "Model: $(adb shell getprop ro.product.model 2>$null)"
Write-Host "Android sürümü: $(adb shell getprop ro.build.version.release 2>$null)"

Write-Host "=== WebView / Chrome ==="
foreach ($pkg in @('com.google.android.webview','com.android.chrome')) {
    $d = (adb shell dumpsys package $pkg 2>$null)
    if ($d -match 'versionName=(\S+)') {
        Write-Host "$pkg`: $($Matches[1])"
    }
}

Write-Host "=== Uygulama Paketi ==="
Write-Host "Paket: $Package"
$dump = (adb shell dumpsys package $Package 2>$null)
$vn = if ($dump -match 'versionName=(\S+)') { $Matches[1] } else { 'bilinmiyor' }
$vc = if ($dump -match 'versionCode=(\d+)') { $Matches[1] } else { 'bilinmiyor' }
Write-Host "versionName: $vn"
Write-Host "versionCode: $vc"
Write-Host "Verilen izinler:"
$dump -split "`n" | Where-Object { $_ -match 'android\.permission\.' } | ForEach-Object { Write-Host "  $_" }
$missing = IstinEksik $dump
Write-Host "İzin eksik: $missing"

Write-Host "=== Bellek (PSS) ==="
$mem = (adb shell dumpsys meminfo $Package 2>$null)
$pssLine = ($mem -split "`n" | Where-Object { $_ -match '^\s*TOTAL[^a-z]' } | Select-Object -First 1)
Write-Host $pssLine
$pssKb = 0
if ($pssLine -match '(\d+)') { $pssKb = [int]$Matches[1] }
$pssMb = [math]::Round($pssKb / 1024)
Write-Host "PSS toplam: $pssMb MB"

Write-Host "=== Özet (son logcat anlık) ==="
$snap = (adb logcat -d -t 200 2>$null)
$crashes = ($snap | Where-Object { $_ -match "Process:.*$Package" }).Count
$jserrs = ($snap | Where-Object { $_ -match 'chromium.*(error|exception)|Uncaught|JS error' }).Count
Write-Host "Çöküş: $crashes · JS hatası: $jserrs · PSS: $pssMb MB · İzin eksik: $missing"