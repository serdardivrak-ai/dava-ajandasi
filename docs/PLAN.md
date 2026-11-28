# Dava Ajandası — Geliştirme Planı

Durum işaretleri: `[ ]` açık · `[x]` bitti (PR birleşti)

## Adım 1 — Veri güvenilirliği  `[ ]`  (dal: `adim-1-veri-guvenilirligi`)

Gerçek bir takvim dökümüyle yapılan denemede doğrulanan hatalar:

**1a. "Ön İnceleme" kayıtları sessizce atlanıyor.**
`TYPE_RX` içindeki `/^ön inceleme/i` düzenli ifadesi "Ön **İ**nceleme" başlığıyla eşleşmiyor; JavaScript'in `/i`
bayrağı Türkçe büyük İ'yi küçük i'ye eşlemiyor. Sonuç: bu kayıtlar "kişisel satır" sayılıp atlanıyor.
- Tür tespitini, metni önce `toLocaleLowerCase('tr')` ile küçültüp sonra karşılaştıracak şekilde yeniden yaz.
- Aynı sorunu tüm kodda ara (İ/ı/Ş/Ç/Ğ/Ö/Ü geçen her `/.../i` ifadesi: `kindOf`, `[tarih kontrolü]`, `mahkeme|daire|icra` vb.).

**1b. Ertelenen duruşma çift kayıt oluyor.**
`itemKey` saati içerdiği için, aynı dosyanın duruşması 10:00'dan 11:30'a alındığında eski kayıt kalıyor, yeni kayıt ekleniyor.
- Duruşma/ön inceleme/keşif için eşleştirme anahtarı: **tür + normalize mahkeme + esas no + tarih**.
  Aynı anahtarlı kayıt gelirse saati ve notu **güncelle**, raporda "güncellendi (saat 10:00 → 11:30)" yaz.
- Aynı dosyada tarih de değiştiyse (erteleme): aynı tür + mahkeme + esas no için **bugünden ileri tarihli tek** kayıt
  varsa ve yeni CSV'de o tarih yoksa ama başka ileri tarih varsa, bunu "olası erteleme" olarak raporda göster,
  kullanıcıya "eskiyi kaldır / ikisini de tut" seçeneği sun. Otomatik silme yapma.
- Kaynak CSV'de artık bulunmayan, daha önce CSV'den gelmiş ileri tarihli kayıtları **silme**; raporda
  "kaynakta artık yok" diye listele.
- Mevcut `localStorage` verisinin anahtarlarını yeni şemaya çeviren geçiş fonksiyonu yaz.

**1c. Atlanan satırlar görünür olsun.**
İçe aktarma raporunda atlanan satırları açılır bir listeyle (tarih, saat, başlık) göster. Başlığında
duruşma/inceleme/keşif/mahkeme/esas geçip yine de atlanan satır varsa kırmızı uyarı ver.

**Kabul ölçütü:** `tests/fixtures/ornek-takvim.csv` ile `npm test` geçer:
- 3 "Ön İnceleme" satırının hepsi içe alınır.
- Saat değişikliği içeren ikinci içe aktarmada kayıt sayısı artmaz, saat güncellenir.
- Kişisel satırlar (berber, doğum günü) atlanır ve raporda listelenir.

## Adım 2 — Android uygulaması ve De Jure bağlantısı  `[ ]`  (dal: `adim-2-android`)

Hedef cihaz: Samsung Galaxy Note 9, Android 10 (API 29). `minSdkVersion` 29 veya altı olmalı.
- Capacitor ile `index.html`'i saran Android projesi kur (`android/` klasörü). `npm run build:android` ile hata ayıklama APK'sı üretilsin.
- **Telefon takviminden okuma:** Takvim okuma izni (READ_CALENDAR) iste. De Jure Desktop'ın yazdığı yerel takvimi
  (Note 9'da "My calendar", hesap türü yerel) kullanıcıya seçtir, etkinlikleri okuyup mevcut `importRows` mantığından
  geçir. CSV içe aktarma yedek yol olarak kalsın.
- Google takvimindeki genel "Duruşma" kopyaları için mevcut çift kayıt ayıklama kuralı aynen uygulansın.
- Uygulama açıldığında ve kullanıcı "Şimdi güncelle" dediğinde takvim okunsun; senkron günlüğüne yazılsın.
- Bildirim: süre son gününden 2 gün önce ve duruşmadan önceki akşam yerel bildirim (Local Notifications eklentisi).
- De Jure'nin kendi API'si varsa ve erişim verilirse sonraki adımda değerlendirilir; şimdilik yalnızca takvim yolu. Varsayımda bulunma.

**Kabul ölçütü:** APK Android 10 öykünücüsünde açılır; öykünücü takvimine eklenen uydurma kayıtlar okunur;
`npm test` hâlâ geçer. Gerçek cihaz testi kullanıcı tarafından yapılır.

## Adım 3 — Süre motoru güvenliği  `[ ]`  (dal: `adim-3-sure-motoru`)

- Resmî tatil tablosu 2027 sonunda bitiyor. Hesaplanan son gün tablo dışına düşerse **kırmızı uyarı** ver
  ("Bu yıl için tatil listesi yok, son günü elle kontrol edin"). Tabloyu ayrı, kolay güncellenir bir nesneye taşı.
- Süre hesabında "Adli tatilde görülen iş (tutuklu, ivedi vb.)" seçeneği ekle; seçilirse adli tatil uzatması uygulanmaz.
- `calcDeadline` için birim testleri: gün/hafta/ay, ay sonu taşması, hafta sonu, resmî tatil, adli tatil (HMK ve CMK), arife.
- Hukuki kural değişikliği gerekiyorsa uygulama, PR'da "Avukat teyidi gerekir" diye belirt.

## Adım 4 — Gizlilik  `[ ]`  (dal: `adim-4-pin-sifreleme`)

- Açılışta PIN/parola ekranı. Veri, parola ile türetilen anahtarla (Web Crypto: PBKDF2 + AES-GCM) şifrelenip saklanır.
- İlk kurulumda mevcut şifresiz veri şifreliye taşınır; parola unutulursa veri açılamaz, bu açıkça yazılır.
- JSON yedeği isteğe bağlı olarak şifreli indirilebilir.
- Belirli süre işlem yapılmazsa otomatik kilit.

- Android'de mümkünse parmak izi ile açma (Biometric eklentisi).

## Adım 5 — (Sonraki faz) Wi-Fi tetikleyici ve cihazlar arası senkron  `[ ]`

Belirli Wi-Fi ağına (ofis/ev) bağlanınca otomatik güncelleme; Drive'daki dava dosyaları ve müvekkil kartları;
telefon ile bilgisayar arasında uçtan uca şifreli senkron. Ayrıntıları Adım 4 bittikten sonra kullanıcıyla kararlaştırılacak.
Bu adıma kullanıcı onayı olmadan başlanmaz.
