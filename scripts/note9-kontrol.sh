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

REQUIRED_PERMS_BASE="android.permission.READ_CALENDAR android.permission.READ_CONTACTS"

maskele() {
  # sırayla: e-posta → 11 hane (TCKN/telefon) → 10 hane (VKN) → esas/karar no
  # Döngü her turda bir eşleşmeyi değiştirir; ardışık numaralar da yakalanır.
  sed -E \
    -e 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/***@***/g' \
    -e ':a' -e 's/(^|[^0-9*])[0-9]{11}([^0-9]|$)/\1***********\2/' -e 'ta' \
    -e ':b' -e 's/(^|[^0-9*])[0-9]{10}([^0-9]|$)/\1**********\2/' -e 'tb' \
    -e ':c' -e 's/(^|[^0-9*\/])[0-9]{4}\/[0-9]+([^0-9]|$)/\1****\/\*\*\*\2/' -e 'tc'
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
  --maske-testi  Maskeleme işlevi öz-testi (adb gerekmez)
  --kur <apk>    adb install -r (veri korunur), öncesi/sonrası sürüm
  --log <dakika> N dakika logcat topla, maskele, dosyaya yaz
EOF
  exit 0
fi

# --maske-testi: adb'den ÖNCE (cihaz/adb gerekmez)
if [[ "$MODE" == "maske" ]]; then
  input=$'TCKN 12345678901 müvekkil\nVKN 1234567890\nVergi No: 1234567890\nsayi 123456789012 korunsun\nmail: foo.bar@example.com\nrakamli a1b2@c3.com\nesas 2026/1234 E.\nKarar 2025/77\ntel 05321234567\n12345678901 12345678901\nVKN 1234567890,1234567890\n2024/485 2025/12\n'
  expected=$'TCKN *********** müvekkil\nVKN **********\nVergi No: **********\nsayi 123456789012 korunsun\nmail: ***@***\nrakamli ***@***\nesas ****/*** E.\nKarar ****/***\ntel ***********\n*********** ***********\nVKN **********,**********\n****/*** ****/***\n'
  actual="$(printf '%s' "$input" | maskele)"
  passed=0
  total=0
  i=0
  while IFS= read -r ex_line; do
    [[ -z "$ex_line" ]] && { i=$((i+1)); continue; }
    total=$((total+1))
    ac_line="$(printf '%s' "$actual" | sed -n "$((i+1))p")"
    if [[ "$ac_line" == "$ex_line" ]]; then
      passed=$((passed+1))
    else
      echo "KALDI: '$ex_line' != '$ac_line'" >&2
    fi
    i=$((i+1))
  done <<< "$expected"
  echo "maske testi: $passed/$total"
  if [[ "$passed" -ne "$total" ]]; then exit 1; fi
  exit 0
fi

# adb kontrolü
if ! command -v adb >/dev/null 2>&1; then
  echo "adb bulunamadı."
  echo "Mac: brew install android-platform-tools"
  echo "Windows: platform-tools zip'ini indirip PATH'e ekleyin."
  exit 1
fi

# cihaz kontrolü
state="$(adb get-state 2>/dev/null || echo unknown)"
if [[ "$state" != "device" ]]; then
  echo "Cihaz bağlı değil veya yetkilendirilmemiş. USB hata ayıklamayı açın ve 'Bu bilgisayara her zaman izin ver' onayını verin."
  exit 1
fi

SDK="$(adb shell getprop ro.build.version.sdk 2>/dev/null | tr -d '\r')"
if [[ -z "$SDK" ]]; then SDK=0; fi

izin_eksik() {
  local dump="$1" missing=""
  for p in $REQUIRED_PERMS_BASE; do
    short="${p##*.}"
    line="$(echo "$dump" | grep -i "$short" | head -1)"
    if ! echo "$line" | grep -qi "granted=true\|granted: true"; then
      if echo "$line" | grep -qi "granted=false\|DENIED"; then
        missing="$missing $short"
      elif [[ -z "$line" ]]; then
        missing="$missing $short"
      fi
    fi
  done
  # POST_NOTIFICATIONS yalnız SDK >= 33
  if [[ "$SDK" -ge 33 ]]; then
    line="$(echo "$dump" | grep -i "POST_NOTIFICATIONS" | head -1)"
    if ! echo "$line" | grep -qi "granted=true\|granted: true"; then
      if echo "$line" | grep -qi "granted=false\|DENIED" || [[ -z "$line" ]]; then
        missing="$missing POST_NOTIFICATIONS"
      fi
    fi
  fi
  echo "$missing" | xargs
}

# --kur
if [[ "$MODE" == "kur" ]]; then
  if [[ -z "$KUR_APK" ]]; then echo "Kullanım: $0 --kur <apk_dosyasi>"; exit 2; fi
  if [[ ! -f "$KUR_APK" ]]; then echo "APK bulunamadı: $KUR_APK"; exit 2; fi
  dump_before="$(adb shell dumpsys package "$PACKAGE" 2>/dev/null)"
  vn_before="$(echo "$dump_before" | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
  vc_before="$(echo "$dump_before" | grep -m1 -i 'versionCode=' | sed -E 's/.*versionCode=([0-9]+).*/\1/')"
  echo "Önceki sürüm: versionName=${vn_before:-?} versionCode=${vc_before:-?}"
  adb install -r "$KUR_APK"
  dump_after="$(adb shell dumpsys package "$PACKAGE" 2>/dev/null)"
  vn_after="$(echo "$dump_after" | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
  vc_after="$(echo "$dump_after" | grep -m1 -i 'versionCode=' | sed -E 's/.*versionCode=([0-9]+).*/\1/')"
  echo "Sonraki sürüm: versionName=${vn_after:-?} versionCode=${vc_after:-?}"
  exit 0
fi

# --log
if [[ "$MODE" == "log" ]]; then
  if [[ -z "$LOG_MIN" || ! "$LOG_MIN" =~ ^[0-9]+$ || "$LOG_MIN" -lt 1 ]]; then echo "Kullanım: $0 --log <dakika>"; exit 2; fi
  OUT="$HOME/note 9/note9-kontrol-$(date +%Y%m%d-%H%M%S).txt"
  PATTERN="$PACKAGE|chromium|Capacitor|AndroidRuntime"
  DUR=$((LOG_MIN*60))

  # hangi timeout yöntemi
  if command -v timeout >/dev/null 2>&1; then
    TMO="timeout"
    echo "Zaman aşımı yöntemi: timeout"
  elif command -v gtimeout >/dev/null 2>&1; then
    TMO="gtimeout"
    echo "Zaman aşımı yöntemi: gtimeout"
  else
    TMO=""
    echo "Zaman aşımı yöntemi: arka plan + sleep + kill"
  fi

  COUNTER="$HOME/note 9/.note9-sayac-$$"
  umask 077
  : > "$COUNTER"
  if [[ -n "$TMO" ]]; then
    $TMO "$DUR" adb logcat -v threadtime 2>/dev/null | tee >(wc -l > "$COUNTER") | grep -E "$PATTERN" | maskele > "$OUT"
  else
    ( adb logcat -v threadtime 2>/dev/null | tee >(wc -l > "$COUNTER") | grep -E "$PATTERN" | maskele > "$OUT" ) &
    BG=$!
    sleep "$DUR"
    kill "$BG" 2>/dev/null
    pkill -P "$BG" 2>/dev/null
    wait "$BG" 2>/dev/null
    sleep 1
  fi

  ham=$(cat "$COUNTER" 2>/dev/null || echo 0)
  rm -f "$COUNTER"
  ham=${ham:-0}

  # ham satır 0 → log toplanamadı
  if [[ "$ham" -eq 0 ]]; then
    rm -f "$OUT"
    echo "Log toplanamadı: adb logcat çıktı üretmedi."
    exit 1
  fi
  # ham > 0 ama süzülmüş dosya boş → uygulama açık mıydı?
  if [[ ! -s "$OUT" ]]; then
    rm -f "$OUT"
    echo "Uygulamaya ait log satırı yok (uygulama açık mıydı?)"
    exit 0
  fi
  lines=$(wc -l < "$OUT")
  if [[ "$lines" -eq 0 ]]; then
    rm -f "$OUT"
    echo "Uygulamaya ait log satırı yok (uygulama açık mıydı?)"
    exit 0
  fi
  crashes=$(grep -c "Process:.*$PACKAGE" "$OUT" || echo 0)
  jserrs=$(grep -Eic "chromium.*(error|exception)|Uncaught|JS error" "$OUT" || echo 0)
  echo "Log kaydedildi: $OUT"
  echo "---- ilk 10 satır ----"
  head -10 "$OUT"
  echo "---- özet ----"
  echo "Çöküş: $crashes · JS hatası: $jserrs · (PSS ve izin için argümansız çalıştırın)"
  exit 0
fi

# info (default)
echo "=== Cihaz Bilgisi ==="
echo "Seri no: $(adb get-serialno 2>/dev/null || echo bilinmiyor)"
echo "Model: $(adb shell getprop ro.product.model 2>/dev/null || echo bilinmiyor)"
echo "Android sürümü: $(adb shell getprop ro.build.version.release 2>/dev/null || echo bilinmiyor)"
echo "SDK: $SDK"

echo "=== WebView / Chrome ==="
for pkg in com.google.android.webview com.android.chrome com.chrome.beta; do
  vn="$(adb shell dumpsys package "$pkg" 2>/dev/null | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
  if [[ -n "$vn" ]]; then echo "$pkg: $vn"; fi
done

echo "=== Uygulama Paketi ==="
echo "Paket: $PACKAGE"
dump="$(adb shell dumpsys package "$PACKAGE" 2>/dev/null)"
vn="$(echo "$dump" | grep -m1 -i 'versionName=' | sed -E 's/.*versionName=([^ ]+).*/\1/')"
vc="$(echo "$dump" | grep -m1 -i 'versionCode=' | sed -E 's/.*versionCode=([0-9]+).*/\1/')"
echo "versionName: ${vn:-bilinmiyor}"
echo "versionCode: ${vc:-bilinmiyor}"
echo "Verilen izinler:"
echo "$dump" | grep -iE 'android\.permission\.' | sed 's/^/  /' | sort -u | head -40
missing="$(izin_eksik "$dump")"
if [[ "$SDK" -lt 33 ]]; then
  echo "POST_NOTIFICATIONS: bu Android sürümünde yok (bildirim izni gerekmez)"
fi
echo "İzin eksik: ${missing:-yok}"

echo "=== Bellek (PSS) ==="
mem="$(adb shell dumpsys meminfo "$PACKAGE" 2>/dev/null)"
pss_line="$(echo "$mem" | grep -E '^[[:space:]]*TOTAL[^a-z]' | head -1)"
echo "$pss_line"
pss_kb="$(echo "$pss_line" | grep -oE '[0-9]+' | head -1)"
if [[ -n "$pss_kb" ]]; then
  pss_mb=$((pss_kb / 1024))
  echo "PSS toplam: ${pss_mb} MB"
fi

echo "=== Özet (son logcat anlık) ==="
snap="$(adb logcat -d -t 200 2>/dev/null)"
crashes="$(echo "$snap" | grep -c "Process:.*$PACKAGE" || echo 0)"
jserrs="$(echo "$snap" | grep -Eic "chromium.*(error|exception)|Uncaught|JS error" || echo 0)"
echo "Çöküş: $crashes · JS hatası: $jserrs · PSS: ${pss_mb:-?} MB · İzin eksik: ${missing:-yok}"