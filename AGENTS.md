# Dava Ajandası — Kodlama Ajanı Talimatı

Bu depo, bir avukatın duruşma, ön inceleme, keşif ve süre (tarih kontrolü) kayıtlarını tuttuğu,
**De Jure ile birlikte çalışan, Samsung Galaxy Note 9 (Android 10, API 29) üzerinde kullanılacak** bir ajanda uygulamasıdır.
Uygulamanın mantığı ve arayüzü `index.html` içindedir (vanilla JS). Android paketi Capacitor ile bu dosyayı sarar;
telefon takvimi ve Wi-Fi gibi cihaz özellikleri Capacitor eklentileriyle eklenir (bkz. `docs/PLAN.md`).
De Jure Desktop duruşma ve tarih kontrolü kayıtlarını telefondaki yerel takvime yazar; uygulama De Jure verisini oradan alır.
Bu dosyayı okuyan kodlama ajanı (Antigravity / agy veya başka biri) aşağıdaki kurallara uyar.

## Değişmez kurallar

1. **Gerçek müvekkil verisi depoya asla girmez.** Gerçek takvim CSV'leri, JSON yedekleri, ekran görüntüleri,
   müvekkil/mahkeme/esas no içeren hiçbir dosya commit edilmez. Testlerde yalnızca `tests/fixtures/`
   altındaki **uydurma** veriler kullanılır. `.gitignore` buna göre ayarlıdır; onu gevşetme.
2. **Veri cihazda kalır.** Uygulama harici sunucuya, CDN'e, analitiğe istek atmaz. Uygulama mantığı `index.html`
   içinde kalır, tarayıcıda da açılıp test edilebilir olmalı; cihaz özellikleri (takvim, Wi-Fi) yoksa uygulama
   CSV içe aktarmayla çalışmaya devam eder. Yeni bağımlılık yalnızca Capacitor ve resmî eklentileri ile test araçlarıdır.
   Telefon takvimine **yazma** yapılmaz, yalnızca okunur (çift kayıt sorununu büyütmemek için).
3. **Var olan veriyi bozma.** `localStorage` anahtarı `davaAjandasi.v1`. Veri biçimini değiştirirsen
   eski veriyi okuyup yeni biçime çeviren bir geçiş (migration) yaz; eski yedek JSON'ları içe alınabilir kalsın.
4. **Arayüz dili Türkçedir.** Yeni metinler kısa, resmî ve anlaşılır Türkçe olur.
5. **Sessiz veri kaybı en büyük hatadır.** Uygulama bir satırı atlıyorsa, birleştiriyorsa veya siliyorsa
   bunu kullanıcıya görünür şekilde raporlar.
6. **Süre hesabı taslaktır.** Hukuki kuralı değiştiriyorsan (HMK, CMK, adli tatil) koda kaynağını
   yorum olarak yaz ve `docs/PLAN.md` içinde "Avukat teyidi gerekir" diye işaretle. Kural uydurma.
7. **Her adım ayrı dal ve ayrı PR.** Dal adı `adim-1-veri-guvenilirligi` gibi olur. `main`e doğrudan push yok.
   PR açıklamasına: ne değişti, nasıl test edildi, kullanıcıya görünen fark.
8. **Testler yeşil olmadan PR açma.** `npm test` çalışır ve geçer.

## Çalıştırma ve test

```bash
npm install          # yalnızca test için playwright
npx playwright install chromium   # ilk seferde
npm test             # tests/kabul-testi.mjs
```

PR açmadan önce `npm run test:hepsi` çalışır ve geçer.
GitHub'daki "Testler" kontrolü kırmızıysa PR birleştirilmez.

Tarayıcıda denemek için `index.html` dosyasını açmak yeterlidir. Android paketi Adım 2 ile gelir.
Test kancası: sayfa `window.__ajanda` nesnesini dışa açar (`importRows`, `parseCSV`, `calcDeadline`,
`conflicts`, `S`). Testler bunu kullanır; kaldırma.

## Şu anki iş

Yol haritası `docs/PLAN.md` içindedir. **Yalnızca sıradaki açık adımı** yap, PR'ı aç ve dur.
Bir sonraki adıma, kullanıcı önceki PR'ı birleştirmeden geçme.
