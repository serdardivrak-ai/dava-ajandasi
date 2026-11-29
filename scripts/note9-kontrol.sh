#!/usr/bin/env bash
# Note 9 kontrol betiği — Mac/Linux (adb). Yalnız okur; kurulum (--kur) dışında telefonda hiçbir şey değiştirmez.
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_GRADLE="$REPO_ROOT/android/app/build.gradle"

# applicationId'yi build.gradle'dan oku; bulunamazsa bilinen değer
PACKAGE="com.davaajandasi.app"
if [[ -f "$BUILD_GRADLE" ]]; then
  parsed="$(grep -E 'applicationId' "$BUILD_GRADLE" 2>/dev/null | head -1 | sed -E 's/.*applicationId[[:space:]]+"([^"]+)".*/\1/')"
  if [[ -n "$parsed" && "$parsed" != "$BUILD_GRADLE" ]]; then
    PACKAGE="$parsed"
  fi
fi

REQUIRED_PERMS="android.permission.READ_CALENDAR android.permission.READ_CONTACTS android.permission.POST_NOTIFICATIONS"

maskele() {
  sed -E \
    -e 's/[0-9]{11}/***********/g' \
    -e 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/***@***/g' \
    -e 's/[0-9]{4}\/[0-9]+/****\/***/g'
}

# --- argümanlar ---
MODE="info"
KUR_APK=""
LOG_MIN=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --maske-testi) MODE="maske"; shift ;;
    --kur) MODE="kur"; KUR_APK="${2:-}"; shift 2 ;;
    --log) MODE="log"; LOG_MIN="${2:-}"; shift 2 ;;
    -h|--help) MODE="help"; shift ;;
    *) echo "Bilinmeyen seçenek: $1"; exit 2 ;;
  esac
done

if [[ "$MODE" == "help" ]]; then
  cat <<EOF
Kullanım: $0 [--maske-testi] [--kur <apk>] [--log <dakika>]
  (argümansız)   Cihaz/uygulama bilgisi, izinler, PSS, özet
  --maske-testi  Maskeleme işlevi öz-testi
  --kur <apk>    adb install -r (veri korunur), öncesi/sonrası sürüm
  --log <dakika> N dakika logcat topla, maskele, dosyaya yaz
EOF
  exit 0
fi

# adb kontrolü
if ! command -v adb >/dev/null 2>&1; then
  echo "adb bulunamadı."
  echo "Mac: brew install android-platform-tools"
  echo "Windows: platform-tools zip'ini indirip PATH'e ekleyin."
  exit 1
fi

# maske-testi cihaz gerektirmez
if [[ "$MODE" == "maske" ]]; then
  input=$'TCKN 12345678901 müvekkil\nmail: foo.bar@example.com\nesas 2024/12345\nkarisik 12345678901 foo@bar.com 2023/99\n'
  expected=$'TCKN *********** müvekkil\nmail: ***@***\nesas ****/***\nkarisik *********** ***@*** ****/***\n'
  actual="$(printf '%s' "$input" | maskele)"
  passed=0
  total=4
  i=0
  while IFS= read -r ex_line; do
    [[ -z "$ex_line" ]] && continue
    ac_line="$(printf '%s' "$actual" | sed -n "$((i+1))p")"
    if [[ "$ac_line" == "$ex_line" ]]; then
      passed=$((passed+1))
    fi
    i=$((i+1))
  done <<< "$expected"
  echo "maske testi: $passed/$total"
  exit 0
fi

# cihaz kontrolü
state="$(adb get-state 2>/dev/null || echo unknown)"
if [[ "$state" != "device" ]]; then
  echo "Cihaz bağlı değil veya yetkilendirilmemiş. USB hata ayıklamayı açın ve 'Bu bilgisayara her zaman izin ver' onayını verin."
  exit 1
fi

izin_eksik() {
  local dump="$1" missing=""
  for p in $REQUIRED_PERMS; do
    if ! echo "$dump" | grep -q "$p.*granted=true"; then
      # bazı dumpsys biçimleri: permission: ... granted
      if ! echo "$dump" | grep -qi "$p" | grep -qi "granted"; then
        :
      fi
    fi
  done
  # basit: granted olmayanları listele
  missing=""
  for p in $REQUIRED_PERMS; do
    short="${p##*.}"
    if ! echo "$dump" | grep -qi "$short" ; then
      missing="$missing $short"
      continue
    fi
    # granted=true kontrolü
    line="$(echo "$dump" | grep -i "$short" | head -1)"
    if ! echo "$line" | grep -qi "granted=true\|granted: true"; then
      # fallback: granted if line contains granted and not denied
      if echo "$line" | grep -qi "granted=false\|DENIED"; then
        missing="$missing $short"
      fi
    fi
  done
  echo "$missing" | xargs
}

# --kur
if [[ "$MODE" == "kur" ]]; then
  if [[ -z "$KUR_APK" ]]; then echo "Kullanım: $0 --kur <apk_dosyasi>"; exit 2; fi
  if [[ ! -f "$KUR_APK" ]]; then echo "APK bulunamadı: $KUR_APK"; exit 2; fi
  dump_before="$(adb shell dumpsys package "$PACKAGE" 2>/dev/null || true)"
  vn_before="$(echo "$dump_before" | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
  vc_before="$(echo "$dump_before" | grep -m1 -i 'versionCode=' | sed -E 's/.*versionCode=([0-9]+).*/\1/')"
  echo "Önceki sürüm: versionName=${vn_before:-?} versionCode=${vc_before:-?}"
  adb install -r "$KUR_APK"
  dump_after="$(adb shell dumpsys package "$PACKAGE" 2>/dev/null || true)"
  vn_after="$(echo "$dump_after" | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
  vc_after="$(echo "$dump_after" | grep -m1 -i 'versionCode=' | sed -E 's/.*versionCode=([0-9]+).*/\1/')"
  echo "Sonraki sürüm: versionName=${vn_after:-?} versionCode=${vc_after:-?}"
  exit 0
fi

# --log
if [[ "$MODE" == "log" ]]; then
  if [[ -z "$LOG_MIN" || ! "$LOG_MIN" =~ ^[0-9]+$ ]]; then echo "Kullanım: $0 --log <dakika>"; exit 2; fi
  OUT="$HOME/note 9/note9-kontrol-$(date +%Y%m%d-%H%M%S).txt"
  echo "$LOG_MIN dakika logcat toplanıyor..."
  RAW="${OUT}.raw"
  timeout "$((LOG_MIN*60))" adb logcat -v threadtime > "$RAW" 2>/dev/null || true
  grep -E "$PACKAGE|chromium|Capacitor|AndroidRuntime" "$RAW" > "${OUT}.filt" 2>/dev/null || true
  maskele < "${OUT}.filt" > "$OUT"
  rm -f "$RAW" "${OUT}.filt"
  crashes="$(grep -c "Process:.*$PACKAGE" "$OUT" || echo 0)"
  jserrs="$(grep -Eic "chromium.*(error|exception)|Uncaught|JS error" "$OUT" || echo 0)"
  echo "Log kaydedildi: $OUT"
  echo "---- ilk 20 satır ----"
  head -20 "$OUT"
  echo "---- özet ----"
  echo "Çöküş: $crashes · JS hatası: $jserrs · (PSS ve izin için argümansız çalıştırın)"
  exit 0
fi

# info (default)
echo "=== Cihaz Bilgisi ==="
echo "Seri no: $(adb get-serialno 2>/dev/null || echo bilinmiyor)"
echo "Model: $(adb shell getprop ro.product.model 2>/dev/null || echo bilinmiyor)"
echo "Android sürümü: $(adb shell getprop ro.build.version.release 2>/dev/null || echo bilinmiyor)"

echo "=== WebView / Chrome ==="
for pkg in com.google.android.webview com.android.chrome com.chrome.beta; do
  vn="$(adb shell dumpsys package "$pkg" 2>/dev/null | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
  if [[ -n "$vn" ]]; then echo "$pkg: $vn"; fi
done

echo "=== Uygulama Paketi ==="
echo "Paket: $PACKAGE"
dump="$(adb shell dumpsys package "$PACKAGE" 2>/dev/null || true)"
vn="$(echo "$dump" | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
vc="$(echo "$dump" | grep -m1 -i 'versionCode=' | sed -E 's/.*versionCode=([0-9]+).*/\1/')"
echo "versionName: ${vn:-bilinmiyor}"
echo "versionCode: ${vc:-bilinmiyor}"
echo "Verilen izinler:"
echo "$dump" | grep -iE 'android\.permission\.' | sed 's/^/  /' | sort -u | head -40
missing="$(izin_eksik "$dump")"
echo "İzin eksik: ${missing:-yok}"

echo "=== Bellek (PSS) ==="
mem="$(adb shell dumpsys meminfo "$PACKAGE" 2>/dev/null || true)"
pss_line="$(echo "$mem" | grep -E '^[[:space:]]*TOTAL[^a-z]' | head -1)"
echo "$pss_line"
pss_kb="$(echo "$pss_line" | grep -oE '[0-9]+' | head -1)"
if [[ -n "$pss_kb" ]]; then
  pss_mb=$((pss_kb / 1024))
  echo "PSS toplam: ${pss_mb} MB"
fi

echo "=== Özet (son logcat anlık) ==="
snap="$(adb logcat -d -t 200 2>/dev/null || true)"
crashes="$(echo "$snap" | grep -c "Process:.*$PACKAGE" || echo 0)"
jserrs="$(echo "$snap" | grep -Eic "chromium.*(error|exception)|Uncaught|JS error" || echo 0)"
echo "Çöküş: $crashes · JS hatası: $jserrs · PSS: ${pss_mb:-?} MB · İzin eksik: ${missing:-yok}"