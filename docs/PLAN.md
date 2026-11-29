# Dava Ajandası — Geliştirme Planı

Durum işaretleri: `[ ]` açık · `[x]` bitti (PR birleşti)

## Adım 1 — Veri güvenilirliği  `[x]`  (dal: `adim-1-veri-guvenilirligi`)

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

## Adım 2 — Android uygulaması ve De Jure bağlantısı  `[x]`  (dal: `adim-2-android`)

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

## Adım 2b — Dava kartları: taraflar ve vekâlet sıfatı  `[x]`  (dal: `adim-2b-dava-karti`)

Kullanıcının isteği: dava kartında tarafları ve kimin avukatı olduğunu görmek. Veri yalnızca kullanıcının
telefonunda kalır; depoya gerçek müvekkil verisi yine **girmez** (testler uydurma veriyle).

**Bilgi nereden gelecek:** Telefon takvimindeki De Jure/UYAP kayıtlarında taraf bilgisi **yok**; yalnızca mahkeme,
esas no ve "Ceza/Hukuk Dava Dosyası" ibaresi var. Bu yüzden taraflar iki yoldan girilir:
1. Dava kartında elle giriş (hızlı ve kolay olmalı).
2. Toplu "Dosya listesi" CSV içe aktarma (De Jure Desktop veya UYAP'tan alınan dosya listesi, ya da Excel'de hazırlanmış liste).

**Veri modeli** (`S.cases[k]`, geçiş/migration ile; eski `client`/`opponent` alanları kaybolmaz):
- `parties: [{ad, rol, muvekkil:true|false}]`. Roller: davacı, davalı, sanık, şüpheli, müşteki, katılan, mağdur,
  alacaklı, borçlu, başvurucu, karşı taraf, ihbar olunan, fer'i müdahil, diğer.
- `vekalet`: kartta gösterilecek sıfat, müvekkilin rolünden türetilir: sanık/şüpheli → "Sanık müdafii"/"Şüpheli müdafii";
  diğer roller → "<Rol> vekili" (ör. "Davacı vekili", "Katılan vekili"). Kullanıcı elle değiştirebilir.
- Eski `client` doluysa geçişte `parties`e `muvekkil:true, rol:'diğer'` olarak taşınır; `opponent` doluysa `muvekkil:false`.

**Arayüz:**
- Dava kartı: taraf ekle/sil/düzenle (ad, rol, müvekkil işareti). Müvekkil satırı belirgin.
- Dava listesi, ajanda satırları ve gün listesinde: "Müvekkil: X (Davacı vekili) · Karşı: Y" özeti.
- Davalar sekmesinde arama taraf adlarını da kapsar; "Taraf bilgisi eksik dosyalar" süzgeci eklenir.
- Bildirim metinlerine taraf/müvekkil adı **eklenmez** (kilit ekranı gizliliği).

**Toplu içe aktarma — Dosya listesi CSV (taraf rehberi):**
Kullanıcının büro arşivinden üretilmiş hazır bir dosya vardır (`dava-taraflari.csv`, UTF-8 BOM'lu, virgül ayraçlı,
yaklaşık 630 satır). Bu dosya **depoya girmez**; kullanıcı telefonda bir kez seçip içe alır. Biçimi:
- Sütunlar (sırası değil başlık adı esas, başlık eşlemesi Türkçe büyük/küçük harf duyarsız):
  `Kod, Mahkeme, Esas No, Müvekkil, Müvekkil Sıfatı, Vekâlet, Karşı Taraf, Diğer Taraflar, Takip, UYAP Durumu, Kaynak`.
  Asgari zorunlu sütunlar: Mahkeme, Esas No, Müvekkil. Eksik sütun boş sayılır.
- `Müvekkil`: bir veya birden çok ad, `;` ile ayrılır; hepsi `muvekkil:true` ve rolü `Müvekkil Sıfatı`.
- `Müvekkil Sıfatı` birden çok rol içerebilir (`Sanık; Müşteki Sanık`); ilki asıl rol sayılır.
- `Vekâlet` doluysa aynen kullanılır (ör. "Sanık müdafii (CMK)"); boşsa rolden türetilir.
- `Karşı Taraf` ve `Diğer Taraflar`: `AD (Rol); AD (Rol)` biçiminde; parantezin içindeki `;` ayraç sayılmaz.
  Karşı taraf `muvekkil:false`; diğer taraflar (ör. müvekkil dışındaki sanıklar) ayrı bir "Diğer taraflar" bölümünde gösterilir.
- `Kod` (büro dosya kodu, ör. `M0000-D001`) kartta küçük yazıyla gösterilir ve aramaya dahildir.
- Eşleme mevcut `caseKey` (normalize mahkeme + esas no) ile. Mahkeme adı farkları tolere edilir: "İstanbul Anadolu 6. Tüketici"
  ile "Anadolu 6. Tüketici Mahkemesi" aynı sayılır (Türkçe küçük harf, "mahkemesi/dairesi" atılır, biri diğerini içeriyorsa
  ve esas no aynıysa eşleşir; birden fazla aday varsa eşleme yapılmaz, raporda gösterilir).
- **Rehber mantığı:** Eşleşmeyen satırlar yeni dava kartı **açmaz** (yüzlerce eski dosya ajandayı doldurmasın);
  `S.directory` içinde saklanır. Takvimden/CSV'den sonradan yeni bir duruşma/süre geldiğinde dava kartı açılırken
  rehberde karşılığı aranır ve taraflar **otomatik doldurulur**. Kullanıcı bir daha elle giriş yapmaz.
- Dosya yeniden içe alınırsa rehber güncellenir; var olan **dolu** kart bilgisinin üzerine sormadan yazılmaz,
  boş alanlar doldurulur, farklılıklar raporda "farklı bilgi" olarak listelenir.
- Rapor: kaç kart dolduruldu, kaç satır rehbere alındı, kaç satır belirsiz eşleşme/atlandı (Adım 1 rapor biçimiyle).
- Ayarlar'da "Taraf rehberi: N dosya, son içe alma tarihi" bilgisi ve "Rehberi sil" düğmesi olur.
- `tests/fixtures/ornek-dosya-listesi.csv` (uydurma, aynı sütunlar, BOM'lu, parantez içi `;` içeren bir satır dahil) eklenir.

**İşlem kaydı (kullanıcının kendi yaptığı işler):** Kullanıcı yaptığı işi ajandaya not olarak düşer, iş listeden temizlenir.
- Her süre kaydında ve dava kartında **"İşlemi yaptım"** düğmesi: tarih (varsayılan bugün), kanal (UYAP, fiziki,
  e-posta/KEP, diğer; varsayılan UYAP) ve kısa açıklama (ör. "İstinaf dilekçesi UYAP'tan gönderildi").
- Süre kaydından yapılırsa o süre **tamamlandı** olur, açık süreler ve kritik süreler listesinden düşer, bildirimi iptal edilir.
- Dava kartında bu işlemler tarih sırasıyla **"Yapılan işlemler"** geçmişi olarak görünür; süreden bağımsız serbest işlem de eklenebilir.
- Tamamlanmış süre geri alınabilir (yanlış dokunuşa karşı); geri alınınca işlem kaydı silinmez, "geri alındı" diye işaretlenir.
- İşlem kaydı CSV/takvim senkronunda **ezilmez**; aynı süre kaynaktan tekrar gelse bile tamamlandı durumu korunur.

**Kabul ölçütü:** `npm test` geçer ve şunları doğrular: "İşlemi yaptım" süreyi tamamlar, açık listelerden düşürür, kart geçmişine yazar ve yeniden senkronda korunur; elle eklenen taraf ve türetilen sıfat kartta görünür;
dosya listesi CSV'si mevcut kartlarla eşleşir ve dolu bilginin üzerine yazmaz; eşleşmeyen satır rehbere alınır ve sonradan gelen takvim kaydı kartını otomatik doldurur; eski `client`/`opponent` verisi geçişte
korunur; arama taraf adıyla dava bulur; bildirim metninde taraf adı yoktur. APK yeniden derlenir.

## Adım 3 — Süre motoru güvenliği  `[x]`  (dal: `adim-3-sure-motoru`)

- Resmî tatil tablosu 2027 sonunda bitiyor. Hesaplanan son gün tablo dışına düşerse **kırmızı uyarı** ver
  ("Bu yıl için tatil listesi yok, son günü elle kontrol edin"). Tabloyu ayrı, kolay güncellenir bir nesneye taşı.
- Süre hesabında "Adli tatilde görülen iş (tutuklu, ivedi vb.)" seçeneği ekle; seçilirse adli tatil uzatması uygulanmaz.
- `calcDeadline` için birim testleri: gün/hafta/ay, ay sonu taşması, hafta sonu, resmî tatil, adli tatil (HMK ve CMK), arife.
- Hukuki kural değişikliği gerekiyorsa uygulama, PR'da "Avukat teyidi gerekir" diye belirt.
- **Ek (28.11.2026, kullanıcı talimatı): adli tatilden etkilenen bütün süreler `docs/SURE-KURALLARI.md` şartnamesine göre uygulanır.**
  - "Usul" seçimi o belgedeki rejimlerle değişir (HMK, HMK_103, ICRA_MAH, ICRA_DAIRE, IS_ISCI, CMK, IYUK, MADDI, YOK);
    varsayılan rejim dava türünden önerilir.
  - "Adli tatilde görülen iş" onay kutusu kaldırılır; yerini `HMK_103` (alt sebep listesiyle) alır. **CMK'da uzamayı kaldıran seçenek
    olmaz** (Yargıtay CGK 2021/275 K.: tutuklu işler dahil).
  - İYUK için "tek mahkemeli yer" ve "ivedi yargılama / nöbetçi işi" onay kutuları.
  - Uzamalı her süre kaydında `rawEnd` saklanır, kartta "Uzamasız son gün" gösterilir, ona da ihtiyat bildirimi kurulur.
  - Sıralama kuralı (2.8) ve arife kuralı (2.9) uygulanır; HMK 104'te ajanda 7 Eylül gösterir, HGK'nın 8 Eylül görüşü nota yazılır.
  - Kodda her kuralın yanına belgedeki kanun maddesi ve karar künyesi yorum olarak yazılır. Belgede olmayan kural eklenmez.
  - Belgenin 3. bölümündeki tablo birebir test olarak eklenir. Mevcut süre kayıtları için geçiş: `rejim` alanı yoksa
    eski `law` değerinden türetilir (HMK→HMK, CMK→CMK, YOK→YOK); var olan tarihler değiştirilmez.
  - Belgede "BELİRSİZ / avukat teyidi gerekir" diye işaretli noktalar PR açıklamasında ayrıca listelenir.

## Adım 4 — Kendiliğinden güncelleme ve güvenli sürüm yükseltme  `[x]`  (dal: `adim-4-otomatik-guncelleme`)

Kullanıcı kararı (28.11.2026): PIN/şifreleme **yapılmayacak**; telefonu yalnız kullanıcı kullanıyor. Hedef, güncellemelerin
kullanıcıyı uğraştırmaması ve sürüm yükseltmede verinin asla kaybolmaması.

**4a. Takvim kendiliğinden okunur.** Açılışa ek olarak uygulama her öne geldiğinde (Capacitor `App` eklentisi, `appStateChange`
/ `resume`) son okumadan 15 dakikadan fazla geçtiyse telefon takvimi okunur. Sonuç senkron günlüğüne yazılır; "Şimdi güncelle" kalır.

**4b. Taraf rehberi Drive'dan kendiliğinden yenilenir.** Uygulama ağ isteği yapmaz (AGENTS.md kural 2); Drive'a Android'in
belge seçicisi (Storage Access Framework) üzerinden Google Drive uygulamasının sağlayıcısıyla erişilir.
- Taraf dosyası Drive'da Büro > **Ajanda verisi** klasöründe tek dosyadır (`dava-taraflari.csv`) ve her sabah bulutta kendiliğinden
  yenilenir (eski sürüm çöpe gider, klasörde hep tek dosya kalır). Dosya kimliği değişebileceği için uygulama **dosyaya değil klasöre** bağlanır.
- Veri ve senkron sekmesinde "Drive klasörünü bağla" düğmesi: `ACTION_OPEN_DOCUMENT_TREE` ile kullanıcı bir kez "Ajanda verisi"
  klasörünü seçer; `takePersistableUriPermission` (okuma + yazma) ile izin kalıcı alınır; ağaç URI'si ayarlarda saklanır.
- Açılışta ve 4a'daki her öne gelişte klasördeki `dava-taraflari*.csv` dosyalarından en yeni değiştirilmiş olanı okunur; içerik özeti
  (SHA-256) öncekinden farklıysa `importDirectoryRows` çalışır. Dolu kart bilgisinin üzerine yazmama kuralı aynen geçerlidir. Sonuç
  günlüğe "Taraf rehberi güncellendi: N kart dolduruldu" diye yazılır.
- Klasöre erişilemezse (izin düştü, çevrimdışı) uygulama çalışmaya devam eder, günlüğe ve Veri sekmesine sarı uyarı yazar.
- Bunun için `CalendarReaderPlugin` gibi küçük bir yerel eklenti (`DocumentFolderPlugin`) yazılır; yeni üçüncü taraf bağımlılık yok.

**4c. Otomatik yedek: tek dosya, üzerine yazılır.** Kullanıcı kararı (28.11.2026): Drive'da dosya birikmeyecek. Yedek, 4b'de bağlanan
aynı "Ajanda verisi" klasörüne **tek** dosya olarak yazılır: `dava-ajandasi-yedek.json`. Her gün ilk açılışta ve her içe aktarmadan önce
aynı belge `openOutputStream(uri, "wt")` ile **üzerine yazılır**; tarihli kopya veya ikinci dosya oluşturulmaz.
- Koruma: yeni yedekteki dava + süre sayısı mevcut yedektekinden %10'dan fazla azsa üzerine yazılmaz, sarı uyarı gösterilir
  ("Veri beklenmedik şekilde azaldı, yedek korunuyor"). Kullanıcı Veri sekmesinden "Yine de yedekle" diyebilir.
- JSON yedekten geri yükleme mevcut yolla çalışır. (`allowBackup=false` kalır; yedek yalnız kullanıcının seçtiği klasöre gider.)

**4d. Sabit imza anahtarı.** Sürüm yükseltmede veri kalsın diye APK her zaman aynı anahtarla imzalanır.
- `npm run build:android` imzalı sürüm APK'sı üretir. Anahtar deposu ilk çalıştırmada kullanıcının bilgisayarında **depo dışında**
  oluşturulur (ör. `%USERPROFILE%/.dava-ajandasi/release.keystore`); yol ve parolalar depo dışındaki `android/keystore.properties`
  dosyasından okunur ve bu dosya `.gitignore`'a eklenir. Anahtar ve parola depoya **asla** girmez.
- Şu an telefonda kurulu olan hata ayıklama (debug) APK'sından yeni anahtara geçiş bir kereliğine kaldır-kur gerektirir. Bu yüzden:
  önce 4c yedeği alınır (ya da mevcut "JSON yedek al" ile), sonra kaldır-kur yapılır, sonra yedek geri yüklenir. Bu sıra README'ye ve PR açıklamasına adım adım yazılır.
- README: "Anahtar deposunu kaybederseniz bir sonraki sürüm eski sürümün üzerine kurulamaz; dosyayı yedekleyin."

**4e. Eski "Duruşma Takvimi" uygulamasından alınanlar.** Kullanıcı kararı (28.11.2026): iki uygulama birleşir, eski
`com.serdar.durusma` kaldırılır. Eski uygulama verisini bilgisayardaki köprü sunucusundan (De Jure Desktop + `server.mjs`) çektiği
için bilgisayar kapalıyken çalışmıyordu; bu bağımlılık **taşınmaz** (AGENTS.md kural 2). Yalnız şu iki özellik yerel olarak eklenir:
- **Ana ekran widget'ı** (`AppWidgetProvider`, ayrı yerel kod; ağ yok): bugün ve sonraki 7 günün duruşmaları ile son günü yaklaşan
  süreler (en çok 8 satır, tarih + mahkeme + esas no; müvekkil adı yok). Veri, uygulama her kaydettiğinde yerel bir JSON özetine
  yazılır ve widget yenilenir; widget'a dokununca uygulama açılır.
- **Sabah özeti bildirimi**: her gün 08:00'de (Ayarlar'dan değiştirilebilir, kapatılabilir) "Bugün N duruşma, M süre bitiyor" tek
  bildirimi. Bildirimde müvekkil adı yazılmaz. Gün boşsa bildirim gönderilmez.
- README'ye: "Eski Duruşma Takvimi uygulaması kaldırılabilir; kaldırmak De Jure'u ve telefon takvimini etkilemez."

**Kabul ölçütü:** `npm test` geçer; testler (yerel eklentiler taklit edilerek): resume'da 15 dk kuralı, taraf dosyası değişince yeniden
içe aktarma / değişmeyince atlama / erişilemeyince uyarı, yedeğin tek dosyanın üzerine yazılması (ikinci dosya oluşmaması) ve %10 azalma korumasında yazılmaması, widget özetinin
doğru 8 satırı müvekkil adı olmadan üretmesi, sabah özeti metni ve boş günde bildirim gönderilmemesi. APK imzalı derlenir.

**4f. Otomatik süreler dosyası.** (`bot/README.md` şeması; dal: `adim-4f-otomatik-sureler`)
1. Okuma: 4b ile aynı yol. Bağlı "Ajanda verisi" klasöründe `DocumentFolderPlugin` ile en yeni `otomatik-sureler*.json` okunur (açılışta ve öne gelmede). SHA-256 değişmediyse atlanır. Dosya yoksa ya da bozuksa sarı uyarı verilir, uygulama çalışmaya devam eder. `surum !== 1` ise içe alma yapılmaz, uyarı verilir.
2. İçe alma (upsert, `id` ile): Her kayıt `otomatik:true`, `kaynak`, `kaynakRef`, `kaynakBaglanti`, `guven`, `durum`, `evrakTuru`, `barkod`, `botSonGun` (`=sonGun`) alanlarıyla saklanır. Kullanıcının düzenlediği alanların, "İşlemi yaptım" / `done` durumunun ve notlarının üzerine ASLA yazılmaz. Dosyadan kaybolan kayıt silinmez, "kaynakta artık yok" diye gri işaretlenir. Kullanıcının elle girdiği kayıtlar hiç etkilenmez.
3. Süre hesabı: `durum` `"hesaplandi"` ise son gün uygulamanın kendi `calcDeadline`'ıyla `tebligTarihi + sure + birim + rejim` üzerinden yeniden hesaplanır (`rejim` boşsa `suggestRegime`). Bot `sonGun`'u farklıysa İKİ TARİHTEN ERKEN OLANI gösterilir ve sarı uyarı çıkar: `"Bot X, uygulama Y hesapladı – kontrol edin"`. `uzamasizSonGun` varsa mevcut `rawEnd` ihtiyat bildirimi aynen kurulur. `kaynak` `"dejure-icra"` ve `sure` boşsa botun `sonGun`'u kullanılır.
4. `"tur_belirsiz"` ve `"sure_yok"`: son gün üretilmez. `tur_belirsiz` kayıtlar `tebligTarihi` ile "Kontrol et" listesinde kırmızı rozetle görünür. Tebliğden 1 gün sonra 09:00'da tek bir hatırlatma kurulur: `"Türü belirsiz tebligat – kontrol edin"`. `sure_yok` bilgi olarak gri görünür, bildirim kurulmaz.
5. `"durusma"`: `mahkeme + esasNo + tarih` takvimden gelen bir duruşmayla eşleşiyorsa yeni kayıt açılmaz, mevcut duruşmaya kaynak bilgisi eklenir. Eşleşmiyorsa otomatik etiketli duruşma olarak eklenir.
6. Görünüm: kartta ve listede "Otomatik" rozeti ve kaynak etiketi (`De Jure tebligat` / `UETS e-posta` / `De Jure icra` / `De Jure duruşma`), `guven` `"dusuk"` ise "Teyit bekliyor" rozeti. Kartta "Teyit ettim" düğmesi rozeti kaldırır. "Kaynağı aç" düğmesi `kaynakBaglanti`'yı dış tarayıcıda açar, yalnız `https://mail.google.com/` ile başlıyorsa gösterilir. Uygulama kendisi ağ isteği yapmaz.
7. Bildirimler: teyit beklese de süre bildirimleri kurulur (kaçırmak daha kötü), başlığa `"(teyit bekliyor)"` eklenir. Müvekkil/taraf adı yok. Taraflar mahkeme + esas no ile taraf rehberinden eşleşir.
8. Testler (`tests/fixtures/otomatik-sureler.ornek.json`, yalnız uydurma veriyle): upsert, kullanıcı düzenlemesi ve `done` korunur, kaybolan kayıt gri işaretlenir, bot ile uygulama tarihi farklıysa erken tarih + uyarı, `tur_belirsiz` hatırlatması, `sure_yok` bildirim yok, duruşma eşleşmesi, `surum: 2` reddi, bozuk JSON uyarısı.

**4g. Ekibe ve müvekkile e-posta.** (dal: `adim-4g-ekibe-eposta`)
1. Kişiler (yalnız okuma): `READ_CONTACTS` izniyle küçük bir yerel eklenti (`ContactsReaderPlugin`) yazılır. E-postası olan kişileri ad + e-posta listesi olarak döndürür. İzin ilk kullanımda istenir; reddedilirse uygulama hata vermeden çalışmaya devam eder. Ağ isteği yok. Kişi listesi depoya ve yedeğe yazılmaz, yalnız bellekte tutulur.
2. Ekip: Ayarlar > Ekip. Gerçek ad ve adres koda ya da depoya yazılmaz. İlk açılışta "Ekibi Kişiler'den seç" ekranı bir kez çıkar; kullanıcı e-postalı kişiler listesinden ekip üyelerini işaretler (yazı yazmadan). Seçim (ad + e-posta) ayarlarda saklanır, sonra Ayarlar > Ekip'ten değiştirilebilir. Testlerde uydurma kişiler kullanılır.
3. Düğmeler (duruşma, süre ve dava kartında): ekip üyesi başına bir düğme, bir de "Ekibin tamamı" düğmesi (2 kişilik ekipte "Ad1 + Ad2" diye görünür), artı "Kişilerden seç" (aranabilir liste, çoklu seçim). Müvekkil adresi bulunduysa ayrıca "Müvekkile gönder".
4. Müvekkil adresi: dava kartındaki müvekkil adı Kişiler'de aranır. Eşleşme kuralı: Türkçe küçük harf (`İ→i`, `I→ı`), boşluk, nokta ve unvanlar (`Av.`, `Dr.`) yok sayılır. Tek eşleşme varsa kartta "müvekkil e-postası" alanına yazılır. Birden çok eşleşme varsa kullanıcıya seçtirilir. Eşleşme yoksa "Adres bulunamadı, kişilerden seç" gösterilir. Kullanıcının elle girdiği ya da seçtiği adres hiç ezilmez.
5. Gönderim: `ACTION_SENDTO` `mailto:` ile Gmail açılır; uygulama kendisi göndermez. Konu: `"[Esas no] Mahkeme – İş"`. Gövde: mahkeme, esas no, müvekkil ve sıfatı, karşı taraf, iş, son gün (varsa uzamasız son gün), duruşma tarih ve saati, otomatik kayıtsa kaynak etiketi; sonda `"Dava Ajandası'ndan gönderildi"`. Müvekkile gidenlerde karşı taraf, iç notlar ve otomatik kaynak bilgisi gövdeye konmaz. Kartın geçmişine `"X'e e-posta taslağı açıldı (tarih)"` yazılır.
6. Testler (yalnız uydurma veri): ad eşleşmesi (`İ/ı`, nokta, boşluk, unvan), tek / çok / yok eşleşme, elle girilen adresin korunması, ilk açılış ekip seçimi ve ayarda saklanması, "Ekibin tamamı"nın iki adresi birlikte yazması, `mailto:` kodlaması (Türkçe karakter, satır sonu), müvekkil e-postasında karşı taraf ve iç notun olmaması, izin reddinde hata vermeden çalışma.

## Adım 5 — (Sonraki faz) Wi-Fi tetikleyici ve cihazlar arası senkron  `[x]` (Syncthing ile karşılandı)

Belirli Wi-Fi ağına (ofis/ev) bağlanınca otomatik güncelleme; Drive'daki dava dosyaları ve müvekkil kartları;
telefon ile bilgisayar arasında uçtan uca şifreli senkron. Ayrıntıları Adım 4 bittikten sonra kullanıcıyla kararlaştırılacak. (PIN/şifreleme kullanıcı kararıyla yapılmıyor; şifreli senkron gerekirse o zaman yeniden değerlendirilir.)
Bu adıma kullanıcı onayı olmadan başlanmaz.

> **28.11.2026 güncellemesi:** Telefon–PC senkronu için Syncthing seçildi; ayrı Wi-Fi tetikleyici kodu yazılmayacak.
> Adım 5 ve sonrası (uygulama köprüleri, paylaş menüsü, duruşma günü kartı, masraf defteri vb.) için sıra ve kapsam
> `docs/YOL-HARITASI.md` içindedir. Ayrıntılı şartname, sırası gelen adım için buraya eklenir.

## Adım 6 — Dava kartından uygulamalara köprü  `[x]`  (dal: `adim-6-uygulama-kopruleri`)

Kaynak: `docs/YOL-HARITASI.md` Adım 6.
- Dava kartında ve süre/duruşma kartında "Uygulamada aç" satırı: UYAP (`com.adalet`), UYAP Editör (`tr.gov.uyap.editor`),
  De Jure (`com.dejure`), e-Tebligat (`tr.gov.ptt.etebligat`), e-Duruşma (`tr.gov.adalet.edurusma`), Avukat Portalı (Chrome'da URL).
  Paket adları ve portal adresi tek bir ayar nesnesinde (`APP_BRIDGES`) durur; portal adresi Ayarlar'dan değiştirilebilir.
- Düğmeye basınca önce `"<Mahkeme> <Esas No>"` panoya kopyalanır, "Esas no kopyalandı" kısa uyarısı çıkar, sonra uygulama açılır.
- Düğme etiketi çalışma anında Android'den okunur (`PackageManager.getApplicationLabel`); uygulama kurulu değilse düğme gösterilmez.
  Tarayıcıda (Capacitor yokken) düğmeler gizlenir, yalnız "Esas noyu kopyala" kalır.
- Yeni yerel eklenti `AppLauncherPlugin` (Java, yeni üçüncü taraf bağımlılık yok): `isInstalled({pkg})`, `label({pkg})`,
  `launch({pkg})` (`getLaunchIntentForPackage`), `openUrl({url})` (yalnız `https://`, `ACTION_VIEW`). Pano için resmî
  `@capacitor/clipboard` eklentisi kullanılabilir. `targetSdkVersion 34` olduğu için `AndroidManifest.xml`'e bu paketler `<queries>` ile eklenir.
- Uygulama ağ isteği yapmaz; yalnız intent ile başka uygulamayı açar.
- Ek (Adım 5'ten): Veri sekmesinde "Ajanda verisi klasörü en son değişme zamanı" gösterilir.

**Kabul ölçütü:** `npm test` geçer; eklenti taklit edilerek: kurulu olmayan uygulamanın düğmesi görünmez, düğmeye basınca pano metni
`"<Mahkeme> <Esas No>"` olur ve `launch` doğru paketle çağrılır, `openUrl` `https://` dışını reddeder, pano metninde taraf adı yoktur. APK imzalı derlenir.

## Adım 7 — Paylaş menüsünden ajandaya  `[x]`  (dal: `adim-7-paylas-hedefi`)

Kaynak: `docs/YOL-HARITASI.md` Adım 7. Amaç: e-Tebligat, Gmail, UYAP, UDF okuyucu, Drive taraması gibi uygulamalardan
"Paylaş → Dava Ajandası" ile gelen evrakı iki dokunuşta süreye veya işlem notuna çevirmek.

**7a. Android tarafı.** `MainActivity` için `ACTION_SEND` intent-filter: `text/plain`, `application/pdf`, `image/*`,
`application/octet-stream` (UDF çoğu uygulamada bu türle gelir). Yeni yerel eklenti `ShareReceiverPlugin` (yeni bağımlılık yok):
- `getPending()` → `{text, subject, fileName, mimeType, sourcePkg, sourceLabel, receivedAt}` ya da boş; okununca temizlenir.
- Uygulama açıkken gelen paylaşım için `onNewIntent` → `shareReceived` olayı.
- Dosya **kopyalanmaz ve okunmaz**; yalnız görünen adı (`OpenableColumns.DISPLAY_NAME`) ve türü alınır. Kaynak uygulama
  `Activity.getReferrer()`'dan, etiketi `PackageManager`'dan okunur; bulunamazsa "bilinmeyen uygulama".

**7b. Metinden çıkarım** (`parseSharedText(text, fileName)`, saf fonksiyon, test edilir):
- Esas no: `(19|20)\d{2}\s*/\s*\d{1,6}`; "Esas", "E." veya "Esas No" önekli olan öncelikli. Karar no ("K.") esas sayılmaz.
- Mahkeme: mevcut dava kartları ve taraf rehberindeki mahkeme adlarıyla `courtsMatch` kullanılarak eşleştirilir; serbest metinden mahkeme uydurulmaz.
- Tarih: `GG.AA.YYYY` biçimindeki tarihler; "Yeni Elektronik Tebligat" / UETS metninde ulaşma tarihi bulunursa önerilen tebliğ tarihi
  = ulaşma tarihini izleyen 5. gün ve yanında not: "7201 s. TK m.7/a: ulaştığı tarihi izleyen 5. günün sonunda tebliğ sayılır" (botla aynı kural).
  Başka hâlde önerilen tebliğ tarihi bugündür ve "Tebliğ tarihini kontrol edin" uyarısı gösterilir.
- Dava önerisi: esas no + mahkeme eşleşen kartlar; tek aday varsa seçili gelir, birden fazlaysa liste, hiç yoksa "Dava seçin" araması.

**7c. Ekran.** Paylaşım gelince pencere açılır: kaynak ("Gmail'den: dosya.pdf"), önerilen dava, tebliğ tarihi, **"Ne tebliğ edildi?"**
listesi (SURE-KURALLARI'ndaki süre türleri; boş bırakılamaz) ve iki düğme:
- **Süre oluştur:** mevcut süre ekleme formu bu bilgilerle doldurulmuş açılır; kayıt `kaynak:"paylasim"`, `kaynakRef` = dosya adı / kaynak uygulama.
- **Yalnız not ekle:** dava kartının "Yapılan işlemler" geçmişine serbest işlem olarak düşer ("Paylaşılan evrak: dosya.pdf (Gmail)").
- Esas no bulunamazsa ve dava seçilmezse kayıt yapılmaz; paylaşım sessizce kaybolmaz, "Bekleyen paylaşım" olarak Bugün sekmesinin üstünde kalır.

**7d. Bot kaydıyla birleştirme.** Seçilen davada aynı tebliğ tarihli (±1 gün) `durum:"tur_belirsiz"` otomatik kayıt varsa yeni süre
açılmaz: o kayıt seçilen türle tamamlanır, son gün uygulamada hesaplanır, "Teyit bekliyor" kalkar, `id` değişmez. Bot dosyası sonra
yeniden gelse bile bu kullanıcı düzenlemesi ezilmez (4f kuralı).

**7e. Gizlilik.** Paylaşılan metin yalnız çıkarım için bellekte kullanılır; kayda tam metin yazılmaz, yalnız dosya adı ve kaynak uygulama.
Bildirimlerde taraf adı yok kuralı aynen geçerli.

**Kabul ölçütü:** `npm test` geçer; uydurma metinlerle: esas no/karar no ayrımı, UETS metninden 5. gün önerisi, bilinen mahkemeyle eşleşme
ve uydurmama, tek/çok/sıfır aday, "Süre oluştur" formu doldurur, "Yalnız not ekle" geçmişe yazar, `tur_belirsiz` kaydı tamamlanır ve
sonraki bot içe almasında korunur, dava seçilmeden kayıt yapılmaz ve bekleyen paylaşım görünür, kayıtta tam metin saklanmaz.
Eklenti taklit edilir. APK imzalı derlenir.

## Adım Y1–Y5 (birleşti, 29 Kasım 2026)

Kaynak: PR #25 (Y1), #26 (Y2), #27 (Y3), #28 (Y4), #29 (Y5) ve depodaki kod satırları. Bu bölüm yalnız belgelemedir; kod değiştirilmedi.

### Y1 — Müvekkil kartları ve Markdown notları (PR #25)
- `index.html:397` `SCHEMA_VERSION=5`; `index.html:1741-1773` `migrateState()` eski şemayı 5'e yükseltir (case/item anahtarı, rejim, müvekkil, not), `index.html:1777-1785` `load()` geçişi açılışta uygular.
- `index.html:1032-1126` `normalizeClientObj`, `findClientByName`, `upsertClient`, `migrateClientsFromCases`, `casesForClient`: müvekkil kartları eski dava kayıtlarından çıkarılır, dava–müvekkil bağı korunur.
- `index.html:1313-1410` `noteFileName`, `noteToMarkdownFile`, `parseMarkdownFile`, `writeNoteToFolder`, `syncNotesWithFolder`: notlar `not-*.md` (YAML başlığı + `- [ ]` görevler) olarak yazılır/okunur; `updatedAt` yeniyse güncellenir (`index.html:1400`).
- Test: `tests/y-adimlari-node-test.mjs:142` (müvekkil kartları & Markdown not), `tests/kabul-testi.mjs:384-576` (v3 geçişi, rehberle doldurma, bildirimlerde ad gizliliği).

### Y2 — Merkezî YZ komut motoru (PR #26)
- `index.html:1429-1463` `applyCommand()` komutları uygular; aynı `id` `commandLog` içinde varsa atlanır (`index.html:1437-1440`); `sure_ekle` uygulama motorunu kullanır.
- `index.html:1612-1653` `undoCommand()` geri alma yüklerini uygular (item/case/client/note/arşiv); `index.html:1655-1669` `applyCommandBatch()` çoklu komutu işler ve hataları toplar.
- `index.html:1671-1718` `parseAjandaPaket()` ve `syncCommandsFromFolder()`: `komut-*.json` kuyruğu okunur, hatasız uygulanan dosya silinir (`index.html:1709-1710`); `index.html:4682-4694` `handleAppResume()` kuyruğu 15 dakikalık takvim aralığını beklemeden işler.
- Test: `tests/y-adimlari-node-test.mjs:285` (komut motoru, kuyruk, ajanda-paket), `tests/kabul-testi.mjs:776-1020` (resume 15 dk kuralı).

### Y3 — MCP sunucusu ve katmanlı okuma (PR #27)
- `mcp/ajanda_mcp.mjs:88-234` `handleToolCall()`: Katman 1 özet/arama (`:96-176`), Katman 2 `dava_detay`/`muvekkil_detay`/`acik_sureler`/`bot_durum` (`:180-209`), Katman 3 `evrak_veya_not_oku` (`:223-234`).
- `mcp/ajanda_mcp.mjs:50-62` `loadState()` yedek JSON, `ajanda-indeks.json`, `gunluk-is-listesi.json` ve `bot-durum.json` dosyalarını okur; `mcp/ajanda_cli.mjs:30-31` komut satırı arayüzü sunar.
- `mcp/ajanda_mcp.mjs:239-283` yazma araçları: `komut_gonder` `komut-*.json`, `bot_kontrol` `bot-istek-*.json` yazar; `mcp/ajanda_mcp.mjs:65-87` `precalcDeadlineViaMotor()` `bot/motor_kopru.mjs` ile ön hesap yapar.
- Test: `tests/mcp-test.mjs:58` (5 MCP testi), `tests/y-adimlari-node-test.mjs:285` (motor köprüsü ve kuyruk).

### Y4 — Sesli not hattı ve ses paylaşımı (PR #28)
- `index.html:4930-4977` `saveVoiceNoteAudio()`: `ses-<ts>-<id>.<ext>` ve `<ad>.meta.json` yazar, "transkript bekleniyor" notunu açar; `index.html:2262-2271` `consumeShared()` `audio/*` paylaşımını aynı hattan kaydeder.
- `android/app/src/main/java/com/davaajandasi/app/ShareReceiverPlugin.java:116,152-162` yalnız `audio/*` paylaşımında dosya içeriğini okur (en çok 25 MB); diğer türlerde dosya kopyalanmaz/okunmaz.
- `bot/ses_notu_botu.py:205-286`: `ses-*` dosyalarını yerel transkripsiyonla `not-*.md` dosyasına çevirir, `komut-ses-*.json` yazar; başarılı işlenen ses ve meta `islenen-sesler/` alt klasörüne taşınır (`:280-285`), hata halinde ses silinmez (`:233-236`).
- Y1 SCHEMA_VERSION 4→5; Y4 ile ShareReceiverPlugin yalnız audio/* için dosya içeriğini okur (en çok 25 MB).
- Test: `tests/y-adimlari-node-test.mjs:414` (sesli not ve audio paylaşımı).

### Y5 — Botlar ve YZ kontrol paneli (PR #29)
- `index.html:5262-5266` `BOT_WHITELIST` üç botu ve izinli eylemleri tanımlar; `index.html:5279-5291` `sendBotControl()` beyaz listeyi zorlar, `bot-istek-*.json` yazar.
- `index.html:5268-5278` `syncBotStatusFromFolder()` `bot-durum.json` dosyasını okur; `index.html:5292-5339` `renderBotlar()` paneli çizer ve okuma hatasını kullanıcıya gösterir (`index.html:5301,5338`).
- `bot/bot_gozetmeni.py:61-62,347-350,529-566` istekleri beyaz listeyle işler, `bot-durum.json` atomik günceller ve işlenen istek dosyasını siler (`:546,555`).
- Test: `tests/y-adimlari-node-test.mjs:454` (bot paneli ve beyaz liste), `tests/mcp-test.mjs` (`bot_kontrol` geçerli/gecersiz).
