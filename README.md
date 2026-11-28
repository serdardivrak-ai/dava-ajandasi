# Dava Ajandası

De Jure ile birlikte çalışan, Note 9 (Android) için duruşma, ön inceleme, keşif ve süre takibi ajandası.
Veri yalnızca cihazda tutulur; hiçbir sunucuya gönderilmez.

- Kullanım: `index.html` dosyasını tarayıcıda açın.
- Geliştirme kuralları: [AGENTS.md](AGENTS.md)
- Yol haritası: [docs/PLAN.md](docs/PLAN.md)
- Test: `npm install && npm test`
- İmzalı Android APK derleme: `npm run build:android`

## İmzalı Sürüm APK'sı ve Hata Ayıklama (Debug) Sürümünden Geçiş

`npm run build:android` komutu `android/app/build/outputs/apk/release/app-release.apk` imzalı sürüm APK'sını üretir.
İlk çalıştırmada imza anahtar deposu (`release.keystore`) ve parolaları içeren `keystore.properties` dosyası depo dışında `~/.dava-ajandasi/` klasöründe oluşturulur (`android/keystore.properties` varsa o da yedek yol olarak kabul edilir; ikisi de Git'e girmez).

> **Uyarı:** `~/.dava-ajandasi` klasörünü (anahtar + parola) yedekleyin; ikisi birlikte kaybolursa güncelleme kurulamaz. Anahtar deposunu kaybederseniz bir sonraki sürüm eski sürümün üzerine kurulamaz; dosyayı yedekleyin.

Telefondaki eski **debug** APK'sından yeni sabit anahtarlı imzalı sürüme geçiş **tek seferlik** kaldır-kur gerektirir (sonraki tüm güncellemeler veri kaybetmeden doğrudan üzerine kurulur):

1. Mevcut uygulamada **Veri ve senkron > Yedek ve dışa aktarma > Yedek indir (JSON)** (veya bağlı klasörde otomatik `dava-ajandasi-yedek.json` yedeği) ile yedeği alın.
2. Telefondan eski hata ayıklama (debug) uygulamasını kaldırın.
3. Yeni imzalı `android/app/build/outputs/apk/release/app-release.apk` dosyasını kurun.
4. Uygulamayı açıp **Veri ve senkron > Yedekten geri yükle** (veya klasör bağlıysa **Klasördeki yedekten geri yükle**) ile aldığınız yedeği yükleyin.
5. **Veri ve senkron > Drive klasörünü bağla** ile telefondaki `Ajanda verisi` klasörünü seçip onaylayın. (Google Drive'ın Android uygulaması klasör seçicisini desteklemediği için, Drive'daki `Büro > Ajanda verisi` klasörünü **Autosync for Google Drive** veya **Syncthing** ile telefondaki yerel `Ajanda verisi` klasörüne eşitleyin; taraf rehberi, otomatik süreler ve tek dosyalı yedek buradan kendiliğinden işler.)

## Eski Uygulama Hakkında

Eski Duruşma Takvimi uygulaması kaldırılabilir; kaldırmak De Jure'u ve telefon takvimini etkilemez.

**Uyarı:** Bu depoya gerçek takvim dökümü, yedek, müvekkil bilgisi veya imza anahtarı eklenmez.
