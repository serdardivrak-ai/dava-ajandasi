# Note 9 — Elle Kabul Testi (Samsung Galaxy Note 9, Android 10)

Sürüm: 1.0 (versionCode 1) · şema: `davaAjandasi.v1` (SCHEMA_VERSION 5) · Paket: `com.davaajandasi.app`
Test tarihi: ____ / ____ / 2026     Test eden: ____________

Kurallar: Her madde **adım → beklenen**. Sonuç: **[ ] geçti** veya **[ ] kaldı**. "Kaldı" için **not** + ekran görüntüsü / `note9-kontrol` çıktısı. Toplu işleme (rehber) Madde 7 geçmeden yapılmaz.

---

## 0. Betik (note9-kontrol)

Mac:
- `bash scripts/note9-kontrol.sh` (bilgi modu)
- `bash scripts/note9-kontrol.sh --maske-testi`
- `bash scripts/note9-kontrol.sh --log 5`
- `bash scripts/note9-kontrol.sh --kur <apk>`

Windows:
- `scripts\\note9-kontrol.ps1` (bilgi modu)
- `scripts\\note9-kontrol.ps1 -MaskeTesti`
- `scripts\\note9-kontrol.ps1 -Log 5`
- `scripts\\note9-kontrol.ps1 -Kur <apk>`

Uyarı: log dosyasını paylaşmadan önce gözle kontrol edin; kişi adları maskelenmez (yalnız TCKN/VKN/e-posta/esas no maskelenir).

---

## 1. Kurulum
1. Eski sürüm kurulu Note 9'a yeni APK'yı `adb install -r` (veya dosya yöneticisi) ile kur → Beklenen: kurulum hatasız, uygulama ikonu aynı kalır. `[ ] geçti / [ ] kaldı` — not: ____
2. Kurulumdan önce ve sonra Davalar sekmesindeki "dava dosyası" sayısı ile Süreler sekmesindeki açık süre sayısı not al; kurulumdan sonra aynı olmalı → Beklenen: veri kaybı yok (localStorage anahtarı `davaAjandasi.v1` korunur). `[ ] geçti / [ ] kaldı`
3. Özet sekmesinde sürüm/şema: Veri sekmesinde "Son yedek"/geri yükleme ve tarayıcı konsolunda `window.__ajanda.S.schemaVersion` = `index.html` içindeki `SCHEMA_VERSION` değeri (yeni sürümde artabilir; yedek JSON'daki `schemaVersion` ile aynı olmalı) → Beklenen: şema numarası görünür ve yedekle eşleşir. `[ ] geçti / [ ] kaldı`

## 2. İzinler (reddetme senaryosu dahil)
4. İlk açılışta takvim izni istenir → Reddedince: uygulama çökmez, "Takvim izni gerekli; Ayarlar'dan açın" benzeri mesaj + Veri sekmesine yönlendirme. `[ ] geçti / [ ] kaldı`
5. Kişiler izni (okuma; E1 sonrası yazma) reddedilince: müvekkil eşleştirme devre dışı mesajı, uygulama çalışmaya devam eder. `[ ] geçti / [ ] kaldı`  *(Paket E1 birleşince yazma izni de test edilir)*
6. Bildirim izni: Android 10'da bildirim izni sorulmaz. Ayarlar > Uygulamalar > Dava Ajandası > Bildirimler kapatılınca: uygulama çökmez, 08:00 özeti gelmez, Veri sekmesinde "Bildirimler kapalı" benzeri uyarı görünür (yoksa 'kaldı' işaretle ve not düş). `[ ] geçti / [ ] kaldı`
7. Klasör (SAF) bağlantısı reddedilince/iptal edilince: "Klasör seçilemedi" mesajı, Veri sekmesi açık kalır. `[ ] geçti / [ ] kaldı`

## 3. Ana sayfa / Özet
8. Açık tema: dört kutunun (dava dosyası, yaklaşan duruşma/işlem, süresi geçmiş kontrol, saat çakışması) yazısı okunuyor. `[ ] geçti / [ ] kaldı`
9. Koyu tema (telefon ayarı): aynı dört kutu okunuyor, kontrast sorunu yok (Paket A). `[ ] geçti / [ ] kaldı`
10. Her kutuya dokununca doğru sekme açılır (davalar / takvim / süreler); "saat çakışması" kutusu tıklanamaz (cursor:default). `[ ] geçti / [ ] kaldı`
11. "dava dosyası" sayısı = Davalar sekmesindeki Aktif dosya sayısı (Paket D). `[ ] geçti / [ ] kaldı`  *(Paket D birleşince)*

## 4. Takvim ve süreler
12. De Jure takviminden gelen duruşma kaydı Özet → Bugün listesinde görünür. `[ ] geçti / [ ] kaldı`
13. "Şimdi güncelle" (header) → De Jure kayıtları yenilenir, "Son içe aktarma: …" güncellenir. `[ ] geçti / [ ] kaldı`
14. Süre ekleme: Süreler sekmesinde yeni süre, tarih ve tür seç → kaydedilir, listede görünür. `[ ] geçti / [ ] kaldı`
15. "İşlemi yaptım": bir süre satırında tamamla → süre listeden kalkar / "tamamlananları göster" ile görünür. `[ ] geçti / [ ] kaldı`
16. "Geri al": tamamlanan işlem geri alınır, süre yeniden açık listeye döner. `[ ] geçti / [ ] kaldı`

## 5. Otomatik kayıtlar
17. Otomatik içe aktarılan kayıtlarda "Otomatik" rozeti görünür. `[ ] geçti / [ ] kaldı`
18. Teyit bekleyen kayıtlarda "Teyit bekliyor" rozeti görünür. `[ ] geçti / [ ] kaldı`
19. "Teyit ettim" → rozet kalkar, kayıt normalleşir. `[ ] geçti / [ ] kaldı`
20. "Kaynağı aç" → ilgili UYAP/De Jure/e-Tebligat kaynağı açılır (güvenli URL kontrolü). `[ ] geçti / [ ] kaldı`

## 6. Davalar ve müvekkiller
21. Davalar sekmesinde Aktif / Arşiv sekmeleri çalışır. `[ ] geçti / [ ] kaldı`  *(Paket D birleşince)*
22. Arama kutusu arşivdeki dosyaları da bulur. `[ ] geçti / [ ] kaldı`  *(Paket D birleşince)*
23. "Arşive al" / "Aktif tut" kalıcıdır (yeniden açınca korunur). `[ ] geçti / [ ] kaldı`  *(Paket D birleşince)*
24. Müvekkil kartında TCKN/VKN maskeli görünür, "Göster" 30 sn süreyle açar. `[ ] geçti / [ ] kaldı`  *(Paket E1 birleşince)*

## 7. Rehbere işleme (Paket E1) — önce yalnız 1 test kişisi
25. Önizleme → onay ekranı gösterilir. `[ ] geçti / [ ] kaldı`  *(Paket E1 birleşince)*
26. Onay sonrası Gmail rehberinde (bilgisayardan contacts.google.com) kişinin Not alanında `[Dava Ajandası]` bloğu oluşur. `[ ] geçti / [ ] kaldı`  *(Paket E1 birleşince)*
27. Kişinin eski notu korunur (blok eklenir, eski metin silinmez). `[ ] geçti / [ ] kaldı`  *(Paket E1 birleşince)*
28. "Son işlemi geri al" → blok gider, eski not aynen kalır. `[ ] geçti / [ ] kaldı`  *(Paket E1 birleşince)*
29. (Madde 25-28 geçtikten sonra) toplu işleme yapılabilir. `[ ] geçti / [ ] kaldı`

## 8. Uygulama köprüleri ve paylaşım
30. UYAP/De Jure/e-Tebligat düğmeleri esas noyu panoya kopyalar ve uygulamayı açar (kurulu değilse gizlenir). `[ ] geçti / [ ] kaldı`
31. Gmail'den PDF paylaşınca "Bekleyen paylaşım" penceresi açılır. `[ ] geçti / [ ] kaldı`
32. 10 MB üstü ses paylaşımında Türkçe uyarı gösterilir (T4). `[ ] geçti / [ ] kaldı`  *(Paket T4/AJAN-8 birleşince)*

## 9. E-posta
33. "Ekibe gönder" → Gmail taslağı açılır. `[ ] geçti / [ ] kaldı`
34. Taslakta TCKN/VKN bulunmaz (gizlilik). `[ ] geçti / [ ] kaldı`

## 10. Botlar (Paket B)
35. Botlar sekmesi açılınca durum okunur (`bot-durum.json`). `[ ] geçti / [ ] kaldı`  *(Paket B birleşince)*
36. "Şimdi çalıştır" → "İstek gönderildi" → 5 dk içinde "Tamamlandı". `[ ] geçti / [ ] kaldı`  *(Paket B birleşince)*
37. ADA-HUKUK kapalıyken kırmızı "PC gözetmeni çalışmıyor" uyarısı. `[ ] geçti / [ ] kaldı`  *(Paket B birleşince)*

## 11. Widget ve 08:00 özeti
38. Widget sayıları uygulamayla aynı. `[ ] geçti / [ ] kaldı`
39. Bildirimde müvekkil adı yok (gizlilik: yalnız tarih + mahkeme + esas no). `[ ] geçti / [ ] kaldı`

## 12. Performans (600+ dosya)
40. Soğuk açılış süresi: ____ sn. `[ ] geçti (≤3 sn) / [ ] kaldı`
41. Davalar sekmesine geçiş süresi: ____ sn. `[ ] geçti (≤1 sn) / [ ] kaldı`
42. 600+ dosyayla kaydırma takılıyor mu: ____ . `[ ] geçti / [ ] kaldı`

## 13. Yedek
43. "Şimdi yedekle" → Drive'da `dava-ajandasi-yedek.json` güncellenir. `[ ] geçti / [ ] kaldı`
44. Klasörde yalnız izinli dosya türleri var: `dava-taraflari.csv`, `otomatik-sureler.json`, `dava-ajandasi-yedek.json`, `bot-durum.json`, işlenince silinen `bot-istek-*.json`. Yeni tür oluşmadı. `[ ] geçti / [ ] kaldı`

---

## "Kaldı" çıkan her madde için
- Madde no + ekran görüntüsü (telefondan) + `note9-kontrol --log 2` çıktısı (maskelenmiş).
- Rapor biçimi: `AJAN-K RAPORU` şablonu (AJAN-00-DAGITIM.md) ile PR açıklamasına.

## Dayanak (madde → kaynak)
| Madde | Dayanak |
|---|---|
| 1-3 | `android/app/build.gradle` versionName 1.0/versionCode 1; `index.html:397` SCHEMA_VERSION=5; `index.html:396` KEY; `index.html:4211` backupToFolder |
| 4-7 | `AndroidManifest.xml` izinler (READ_CALENDAR, READ_CONTACTS, POST_NOTIFICATIONS); SAF bağlama `index.html:4230` |
| 8-11 | `index.html:2190` renderOzet; Paket A kontrast; Paket D aktif/arşiv |
| 12-16 | `index.html:4650` syncAutoDeadlinesFromFolder; `index.html:4339` importAutoDeadlines; `index.html:5231` undoImport |
| 17-20 | `index.html:4634` otomatik süre şema; `index.html:2186` itemRow rozetleri; confirmAutoItem |
| 21-23 | Paket D (aktif/arşiv sekmeleri) |
| 24-29 | Paket E1 (müvekkil kimlik, rehbere işleme) |
| 30-32 | `AndroidManifest.xml` queries; `index.html:2246` consumeShared; ShareReceiverPlugin.java (25 MB → T4 10 MB) |
| 33-34 | `index.html:buildEmailDraft/buildMailtoUrl/sendEmailDraft` |
| 35-37 | `index.html:5292` renderBotlar; `index.html:5268` syncBotStatusFromFolder; BOT_WHITELIST |
| 38-39 | `index.html:3931` buildWidgetSummary (gizlilik: ad yok) |
| 40-42 | performans ölçümü (elle) |
| 43-44 | `index.html:4293` backupToFolder; BACKUP_FILE_NAME; izinli dosya listesi (00-ORTAK-GIRIS.md) |