# Note 9 → Avukatın cep bilgisayarı: Yol haritası

Taslak, 28.11.2026. Bu belge **neyin, hangi sırayla** yapılacağını gösterir. Her uygulama adımı kodlama ajanına (agy)
**tek talimat** olarak verilir; sırası gelen adımın ayrıntılı şartnamesi o zaman `docs/PLAN.md`'ye eklenir (bugüne kadarki düzen).
AGENTS.md kuralları aynen geçerlidir: uygulama ağ isteği yapmaz, telefon takvimine yazmaz, gerçek müvekkil verisi depoya girmez.

## 1. Temel fikir

Note 9'da avukatın ihtiyaç duyduğu uygulamaların çoğu **zaten kurulu** (UYAP editörü, e-Duruşma, e-Tebligat, De Jure, Office,
Samsung Notes, ses kaydedici, Chrome Uzak Masaüstü, DeX). Eksik olan, bunların **dava etrafında birbirine bağlanması**.
Dava Ajandası bu yüzden merkez olur: her dava kartından ilgili uygulamaya tek dokunuşla geçilir, dışarıdan gelen evrak
(paylaş menüsü) tek dokunuşla ajandaya düşer. Uygulama kendisi internete çıkmaz; diğer uygulamaları Android'in standart
yollarıyla (intent: aç, paylaş, ara, yol tarifi) çağırır.

```
 ADA-HUKUK PC                         Note 9
 ─────────────                        ──────
 De Jure Desktop ──► telefon takvimi ───────────►┐
 Ajanda botu (30 dk) ─► otomatik-sureler.json ─┐ │
 06:47 görevi ──► dava-taraflari.csv ──────────┤ │
            Syncthing (Ajanda verisi) ◄────────┘ ▼
                                          ┌──────────────┐  aç / paylaş / ara / yol
   UETS, Gmail, UYAP, PDF ── Paylaş ─────►│ DAVA AJANDASI│──► UYAP · De Jure · e-Duruşma
                                          └──────────────┘    e-Tebligat · Haritalar · Notes
                                                 │            Gmail · Telefon · Claude
                                   widget · 08:00 özeti · bildirim
```

## 2. Avukatın ihtiyacı → Note 9'daki karşılığı

Durum sütunu telefondan alınan uygulama listesine (`note9-apps.txt`, 28.11.2026) dayanır. Paket adından tahmin edilen
uygulama adı **(teyit)** diye işaretlidir; uygulama içinde ad, çalışma anında Android'den okunacağı için yanlış ad gösterilmez.

| İhtiyaç | Note 9'daki uygulama | Durum | Ajandayla bağı |
|---|---|---|---|
| Duruşma ve süre takibi | Dava Ajandası + De Jure Desktop takvimi | Kurulu, çalışıyor | Merkez |
| Tebligat takibi | PTT e-Tebligat (`tr.gov.ptt.etebligat`) + Ajanda botu (UETS e-postası) | Kurulu | Bot dosyası ajandaya düşüyor (4f); kartta "e-Tebligat'ı aç" (Adım 6) |
| UYAP dosya görüntüleme | `com.adalet` (UYAP mobil olduğu tahmin, **teyit**), Chrome'da Avukat Portalı | Kurulu | Kartta "UYAP'ta aç" + esas no panoya (Adım 6) |
| UDF evrak | UYAP Doküman Editörü (`tr.gov.uyap.editor`), UDF okuyucu (`com.ae.udfreader`) | Kurulu | Paylaş menüsüyle ajandaya (Adım 7) |
| e-Duruşma (SEGBİS) | `tr.gov.adalet.edurusma` (**teyit**) | Kurulu | Duruşma kartında "e-Duruşma'yı aç" (Adım 9) |
| İçtihat / mevzuat / dilekçe | De Jure mobil (`com.dejure`), Claude (De Jure bağlantılı) | Kurulu | Kartta "De Jure'yi aç", "Claude'a gönder" (Adım 6, 12) |
| e-imza / mobil imza | PC'deki e-imza kartı | Telefonda **yok** | Chrome Uzak Masaüstü ile PC'ye bağlanıp imzalama (Faz 0). Mobil imza (operatör SIM'i) ayrıca değerlendirilir, UYAP'ta telefondan kullanımı **teyit edilmedi** |
| PC'ye uzaktan erişim | Chrome Uzak Masaüstü (`com.google.chromeremotedesktop`) | Kurulu, PC tarafı **bilinmiyor** | Faz 0 |
| Evrak tarama | Google Drive "Tara", Open Camera, Canon PRINT | Kurulu | Taranan PDF paylaş menüsüyle ajandaya (Adım 7) |
| PDF okuma/düzenleme | Word/Office, iki ücretsiz PDF uygulaması | Kurulu | Ücretsiz PDF uygulamaları müvekkil evrakı için risklidir (Faz 0) |
| El yazısı not (S Pen) | Samsung Notes, Air Command | Kurulu | Air Command'a "Ajanda" kısayolu (Faz 0); kartta "Not al" (Adım 9) |
| Dikte | Gboard / Samsung klavye sesle yazma, Ses Kaydedici | Kurulu | Ajandadaki her metin alanında klavyenin mikrofonu çalışır; ek kod gerekmez |
| Müvekkil / ekip iletişimi | Gmail, Outlook, Mesajlar, Telefon, Kişiler | Kurulu | 4g "Ekibe gönder" + müvekkili ara/SMS taslağı (Adım 10) |
| Masraf, avans, vekâlet ücreti | Yok (Excel elle) | **Eksik** | Dava kartında masraf defteri (Adım 11) |
| Harç, AAÜT, faiz, süre hesabı | Claude'daki hesaplayıcılar, ajandanın süre motoru | Var | Tarifeler her yıl değiştiği için ajandaya gömülmez; "Claude'a gönder" ile hesaplatılır |
| Dosya klasörü (Drive Büro/Müvekkil) | Google Drive uygulaması | Kurulu | Kartta "Dosya klasörünü aç" (Adım 8) |
| Masaüstü gibi çalışma | Samsung DeX (HDMI kablo/adaptör) | Telefonda var | Geniş ekran düzeni (Adım 13) |
| Kayıp/çalınma | Samsung Find My Mobile (`com.samsung.android.fmm`) | Kurulu | Faz 0: uzaktan silme açık olsun |

## 3. Sıralama ve adımlar

Öncelik ölçüsü: **süre kaçırma riskini azaltan önce**, sonra günlük zaman kazandıran, en son konfor.

### Faz 0 — Telefon ve PC kurulumu (kod yok; Claude adım adım yönlendirir)

- **0.1 Syncthing'i bitir.** PC `Ajanda verisi` ↔ telefon `/storage/emulated/0/Ajanda verisi`. Bu, PLAN.md Adım 5'teki
  "Wi-Fi'da güncelleme" ihtiyacını büyük ölçüde karşılar (Syncthing-Fork'ta "yalnız Wi-Fi'da senkronla" ayarı var).
- **0.2 Chrome Uzak Masaüstü ile ADA-HUKUK.** PC'de Chrome Uzak Masaüstü ana bilgisayar kurulur; telefondan PC'ye girilir.
  e-imza kartı PC'de takılı kalır; telefondan UYAP Avukat Portalı'nda evrak imzalanıp gönderilebilir. Bilgisayar açık olmalı.
- **0.3 S Pen ve kenar paneli.** Air Command'a: Dava Ajandası, Samsung Notes, e-Tebligat, UYAP. Kenar paneline aynı set.
- **0.4 Riskli uygulamaları kaldır.** İki ücretsiz PDF uygulaması (`pdf.pdfreader.viewer.editor.free`, `pdf.reader.pdfviewer.pdfeditor`)
  ve `video.downloader.videodownloader` reklam/izin açısından müvekkil evrakına erişebilir. PDF için Word/Drive yeterli.
  (Öneri; karar avukatın.)
- **0.5 Find My Mobile'da "Uzaktan kilitle/sil" açık.** PIN istenmiyor; bu, telefon kaybolursa tek güvencedir.
- **0.6 DeX denemesi (isteğe bağlı).** USB-C → HDMI adaptörle monitör + Bluetooth klavye. Adım 13'ten önce bir kez denenir.

### Faz 1 — Ajandayı merkez yapan uygulama adımları (agy, her biri ayrı dal ve PR)

Adım 4g ("Ekibe gönder", Kişiler'den ekip seçimi) ayrıca planlandı; aşağıdakiler onun ardından gelir. Numaralar PLAN.md'yi sürdürür.

**Adım 5 — Wi-Fi senkronu: Syncthing ile kapatılır.** Ayrı Wi-Fi tetikleyici kodu yazılmaz. Uygulama zaten öne gelişte
klasörü okuyor (4a/4b). Yalnız Veri sekmesinde "Klasör en son ne zaman değişti" bilgisi gösterilir (küçük iş, Adım 6'ya eklenir).

**Adım 6 — Dava kartından uygulamalara köprü** (dal: `adim-6-uygulama-kopruleri`)
- Kartta düğme sırası: *UYAP*, *De Jure*, *e-Tebligat*, *Avukat Portalı (Chrome)*. Düğmeye basınca önce **esas no ve mahkeme panoya
  kopyalanır** ("Esas no kopyalandı" bildirimi), sonra uygulama paket adıyla açılır.
- Paket adları bir ayar tablosunda durur; düğme etiketi çalışma anında `PackageManager.getApplicationLabel` ile okunur;
  uygulama kurulu değilse düğme gizlenir. Avukat Portalı adresi ayarlarda tutulur, kullanıcı değiştirebilir.
- Yeni küçük yerel eklenti (`AppLauncherPlugin`): `launch(package)`, `isInstalled(package)`, `openUrl(url)`. Ağ isteği yok.
- Kabul: testlerde eklenti taklit edilir; esas no panoya yazılır, kurulu olmayan uygulamanın düğmesi görünmez.

**Adım 7 — Paylaş menüsünden ajandaya** (dal: `adim-7-paylas-hedefi`) — *süre kaçırmayı en çok azaltan adım*
- Uygulama Android paylaş menüsünde görünür (`ACTION_SEND`, `text/*`, `application/pdf`, `image/*`, UDF dahil).
- Gelen içerikten: metinde esas no (`\d{4}/\d+`), mahkeme adı ve tarih aranır; taraf rehberiyle dava önerilir. Ekranda:
  "Dava: … · Tebliğ tarihi: [bugün] · Ne tebliğ edildi: [liste, SURE-KURALLARI rejimleri] → Süre oluştur" veya "Yalnız not ekle".
- Dosyanın kendisi kopyalanmaz (Ajanda verisi klasörü şişmesin); kayda dosya adı ve paylaşıldığı uygulama not düşülür.
- Bot kaydı (`tur_belirsiz`) ile aynı dava + tebliğ tarihi eşleşirse yeni süre açılmaz, bot kaydı türüyle tamamlanır ve teyit edilmiş sayılır.
- Kabul: uydurma metinden esas no/mahkeme/tarih çıkarımı testleri; `tur_belirsiz` kaydı tamamlama testi.

**Adım 8 — Dosya klasörüne git** (dal: `adim-8-dosya-klasoru`)
- `dava-taraflari.csv`'ye `Klasör` sütunu eklenir (06:47 görevi tarafı; Drive'daki dava klasörünün bağlantısı). Uygulama sütunu okur,
  kartta "Dosya klasörünü aç" düğmesi bağlantıyı Drive uygulamasında açar. Sütun yoksa düğme gizlenir.
- Bu adımın ön koşulu CSV tarafı değişikliğidir; o iş bu projedeki görevde yapılır, agy'ye yalnız uygulama tarafı verilir.

**Adım 9 — Duruşma günü kartı** (dal: `adim-9-durusma-gunu`)
- Duruşma kaydında: *Yol tarifi* (Haritalar'da "<il> Adliyesi" araması; adres uydurulmaz, yalnız arama sorgusu), *e-Duruşma'yı aç*,
  *Not al* (Samsung Notes'u açar), *Ses kaydı* (Ses Kaydedici'yi açar), *Duruşma sonrası* (sonraki tarih + ara karar notu → yeni duruşma kaydı ve gerekirse süre).
- Sabah 08:00 özetinde o gün duruşma varsa bildirime dokununca bu kart açılır.
- Kabul: "<il> Adliyesi" sorgusunun mahkeme adından üretimi testleri; duruşma sonrası kaydının yeni duruşma açması.

**Adım 10 — Müvekkille iletişim** (dal: `adim-10-muvekkil-iletisim`; 4g'nin Kişiler eşlemesini kullanır)
- Kartta *Ara* ve *SMS taslağı* ("Sayın X, … tarihli duruşmanız …"); uygulama göndermez, Mesajlar taslakla açılır.
- Metin şablonları Ayarlar'da düzenlenebilir.

**Adım 11 — Masraf ve ücret defteri** (dal: `adim-11-masraf-defteri`)
- Dava kartında: masraf (harç, posta/tebligat, bilirkişi, yol, diğer), alınan avans, sözleşmeli ücret, tahsilat; bakiye.
- Veri aynı yedeğe girer (4c). Dışa aktarma yalnız paylaş menüsüyle (CSV/metin); klasöre dosya yazılmaz.
- Harç ve AAÜT tutarları **hesaplanmaz** (tarife yıllık değişir, kural uydurma yasağı); elle girilir.

**Adım 12 — Claude'a gönder** (dal: `adim-12-claude-gonder`)
- Kartta "Claude'a gönder": mahkeme, esas no, rol/sıfat, açık süreler ve son işlemler metin olarak Claude uygulamasına paylaşılır
  (ör. "dilekçe taslağı", "harç/AAÜT hesapla" şablon soruları). Taraf adları gönderilsin mi her seferinde sorulur.
- Kullanıcının kendi eylemidir; uygulama kendisi bir şey göndermez.

**Adım 13 — DeX / geniş ekran düzeni** (dal: `adim-13-genis-ekran`)
- 1000 px üzeri genişlikte iki sütun: solda liste, sağda kart. Klavye kısayolları (N: yeni süre, /: ara).

**Adım 14 — Uygulama kısayolları ve hızlı ekle** (dal: `adim-14-kisayollar`)
- Simgeye uzun basınca: *Yeni süre*, *İşlemi yaptım*, *Bugün*. Widget'a "+" düğmesi.

### Faz 2 — Sonra değerlendirilecekler (şimdi yapılmaz)

- Tebligat evrakının türünü PDF'ten otomatik çıkarmak (OCR). Şimdilik Adım 7'de avukat seçer; yanlış tür = yanlış süre riski.
- Mobil imza ile telefondan UYAP'a doğrudan gönderim (operatör ve UYAP desteği teyit edilmeli).
- Note 9'un yazılım güncellemeleri sona erdi (Android 10). Chrome/WebView'in Android 10 desteği ne zaman biter, **bilinmiyor**;
  Dava Ajandası WebView'e bağlı olduğu için yılda bir kontrol edilmeli.

## 4. Çalışma düzeni

1. Avukat "sıradaki adımın talimatını ver" der → proje bu belgedeki adımın ayrıntılı şartnamesini `docs/PLAN.md`'ye PR olarak ekler
   ve agy'ye verilecek tek talimatı yazar.
2. agy dal açar, kodlar, `npm test` yeşilken PR açar.
3. Avukat "kontrol et" der → proje PR'ı inceler; "birleştir" der → birleştirilir, sıradaki talimat verilir.
4. APK'yı telefona avukat kurar.
