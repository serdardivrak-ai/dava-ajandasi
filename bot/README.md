# Ajanda botu (bilgisayar tarafı)

Büro bilgisayarında (ADA-HUKUK) çalışır. UETS e-tebligat e-postalarını ve De Jure Desktop'taki
tebligat, icra süresi ve duruşma kayıtlarını okuyup uygulamanın içe alacağı tek bir JSON üretir:
`otomatik-sureler.json`. Uygulama kodu (`index.html`, `android/`) bu klasörden etkilenmez.

## Ne okur (hepsi salt okunur)

| Kaynak | Nasıl | Güvence |
|---|---|---|
| De Jure Desktop | Yerel MCP, mevcut `dj_client.py` (Codex arşiv hattı klasöründen yol ile içe alınır) | Yalnız `get_status`, `list_tebligat`, `get_tebligat_detail`, `list_icra_deadlines`, `list_hearings`, `list_cases`, `get_case_details`. Senkron, yazma yok. Oturum kapalıysa çıktı güncellenmez. |
| Gmail | IMAP `imap.gmail.com:993`, 08:30 postacısının DPAPI ile saklanan uygulama şifresi | Klasör `readonly=True`, ileti `BODY.PEEK[]`: okundu işareti konmaz. Silme, etiket, bayrak, gönderme yok. Son 30 gün: UETS "Yeni Elektronik Tebligat" ve adalet.gov.tr / UYAP. |
| Büro Ortak İş Listesi | `worklist.sqlite3` (`mode=ro`), yedek olarak `gunluk_is_listesi.json` | Yalnız aynı dosyada açık görev var mı diye bakılır (`is_listesi_gorevleri`). |

Ortak kilit `Global\ADA-HUKUK-DEJURE-PIPELINE-LOCK` diğer botlarla aynıdır. 120 saniyede boşalmazsa tur atlanır.
Gizli bilgi (De Jure anahtarı, Gmail şifresi) bu klasöre yazılmaz, yazdırılmaz.

## Nasıl hesaplar

- **Tebliğ tarihi** = UETS'ye ulaşma günü + 5 gün (Tebligat K. m.7/a; e-posta metni de bunu söyler).
- **Evrak türü ve süre** De Jure'nin tebligat analizinden gelir (`isler[].sure`). Bu analiz model
  çıkarımıdır, uygulamada onaylanmadıkça taslaktır. Bot kendisi süre uydurmaz.
- **Son gün** uygulamanın kendi motoruyla hesaplanır: `motor_kopru.mjs`, `index.html` içindeki
  `calcDeadline` ve `suggestRegime` işlevlerini Node'da çalıştırır (kod kopyalanmaz). Rejim mahkeme adından
  önerilir (`docs/SURE-KURALLARI.md` §1). **Avukat teyidi gerekir.**
- Evrak türü veya süre anlaşılamazsa `durum: "tur_belirsiz"`, `son_gun: null` olur, tahmin yapılmaz.
  De Jure analizi tamamlanıp süreli iş bulunmazsa `sure_yok` yazılır. Duruşmalar `durum: "durusma"` ve `tarih` alanıyla gelir.
  İcra süreleri De Jure sunucusundaki süre motorunun tarihidir.

## Çıktı

Uygulamayla kararlaştırılan şema (`surum`, `uretim`, `kayitlar`, `taraflar`; özet ve hatalar günlüğe yazılır):

```json
{"surum":1,"uretim":"2026-11-28T19:46:42+03:00","kayitlar":[
  {"id":"OTO-…","mahkeme":"Örnekköy 9 Asliye Hukuk Mahkemesi","esasNo":"2099/12",
   "islem":"Eksikliğin giderilmesi","tebligTarihi":"2026-12-01","sure":1,"birim":"hafta","rejim":"HMK",
   "sonGun":"2026-12-08","kaynak":"dejure-tebligat","kaynakRef":"<De Jure tebligat id | Gmail Message-ID>",
   "etiket":"otomatik","guven":"yuksek",
   "evrakTuru":"duruşma zaptı","durum":"hesaplandi","kaynakBaglanti":"https://mail.google.com/mail/u/0/#search/rfc822msgid:…",
   "barkod":"…","uzamasizSonGun":null,"notlar":["…"]}]}
```

- `kaynak`: `dejure-tebligat`, `uets-mail`, `dejure-icra`, `dejure-durusma`.
- Tür belirsizse: `islem: "Tür belirsiz – kontrol et"`, `sure/birim/sonGun: null`, `rejim: ""`, `guven: "dusuk"`.
- `guven: "yuksek"` yalnız De Jure belge türü eşleşip süre hesaplandığında.
- Duruşmalar `durum: "durusma"`, `tarih`, `saat` alanlarıyla gelir; `sonGun` null'dır.
- `kayitlar` içinde müvekkil/taraf adı ve belge alıntısı yoktur; mahkeme + esas no yeterlidir.

### Kapsam

Ajandaya gelen dosyalar: De Jure'de `TARAF_AVUKAT`'a (Av. Serdar Divrak) kayıtlı dosyalar (başka büro kullanıcısında
da kayıtlı olsa dahil) + yalnız başka büro kullanıcısına kayıtlı olup müvekkili Av. Divrak'ın müvekkillerinden biri
ya da kendisi olan dosyalar. Yalnız başka kullanıcıya kayıtlı, müvekkili ilgisiz dosyaların tebligat/duruşma
kayıtları `kayitlar`a yazılmaz. De Jure'de büro kullanıcısı boş görünen veya listede olmayan dosyanın kaydı kalır.

### Taraflar (`taraflar`)

Kapsamdaki dosyalar için. Kaynak `list_cases` (tek liste, ~6 sayfa) + dosya başına `get_case_details`. Bir turda en fazla `TARAF_PARTI` (120) dosya çekilir: önce hiç çekilmemiş, sonra
UYAP senkronu değişmiş, sonra 24 saatten eski olanlar. İlk doldurma birkaç turda tamamlanır. Sonuçlar yerel
`bot/durum/taraf-onbellek.json`'da tutulur (Drive'a ve depoya girmez); De Jure hata verirse son bilgi yazılır,
ajanda çıktısı durmaz. `surum` 1 kalır; eski uygulama bu anahtarları yok sayar.

`kapsamDisi`: `[{"mahkeme","esasNo"}]`, kapsam dışı kalan dosyalar. Uygulama bu dosyaların kullanıcının dokunmadığı otomatik kayıtlarını kaldırır; kullanıcı işlemi, teyidi, düzenlemesi veya elle kaydı olanlara dokunmaz.

```json
"taraflar":[{"mahkeme":"Örnekköy 3. Asliye Hukuk Mahkemesi","esasNo":"2099/7","dosyaTuru":"Hukuk Dava Dosyası",
  "uyapDurumu":"Açık","sonSenkron":"2026-11-28T10:00:00.000Z","tarafDurumu":"hazir|bos|hata",
  "kullaniciUnvan":"Davacı Vekili",
  "muvekkiller":[{"ad":"…","sifat":"Davacı"}],"karsiTaraf":[{"ad":"…","sifat":"Davalı"}],
  "digerTaraflar":[{"ad":"…","sifat":"Asli Müdahil"}],
  "vekiller":[{"ad":"…","buro":true,"temsil":["…"]}],"eksikSayfa":false}]
```

`tarafDurumu: "bos"`: De Jure'de taraf kaydı yok (çoğunlukla UYAP senkronu eski, yalnız UYAP listesi kaydı).
Deneme: `python -I bot\ajanda_botu.py --gmail-yok --kuru --cikti %TEMP%\deneme.json` (önbellek diske yazılmaz).

`id` = barkod (yoksa De Jure tebligat kimliği) + işin adı üzerinden kararlıdır; aynı tebligat her turda aynı kimliği alır. Aynı id'yi alan kayıtlar (De Jure aynı barkodu birden fazla listelerse) dosyaya tek kez yazılır. Aynı barkodun türü belli bir işi varsa türü belirsiz kopyası ("İş belirlenemedi"/işsiz) yazılmaz; türü belli ama son günü hesaplanamayan işler ayrı yükümlülük olabileceği için "<iş> – son gün belirsiz, kontrol et" olarak kalır; hesaplanmış olan, o da birden fazlaysa en erken son gün tutulur. `uzamasizSonGun` her kayıtta vardır, hesap yoksa `null`.
Dosya aynı klasörde geçici dosyaya yazılıp atomik olarak değiştirilir; tarihli kopya üretilmez.
Varsayılan hedef `bot/cikti/otomatik-sureler.json` (depoya girmez). Canlı hedef:
`G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json`.

## Taraf rehberi (Paket F)

`dava-taraflari.csv` artık bulut zamanlanmış göreviyle Drive kartlarından değil, ajanda botunun
De Jure'den getirdiği `otomatik-sureler.json` → `taraflar` alanından üretilir. Drive Büro kartları
yalnız `Mkod`, `Kart`, `Klasör` için ek bilgidir; kaynak tek ve güncel olmalıdır.

```powershell
C:\Python314\python.exe -I bot\taraf_rehberi.py --sureler "G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json" --arsiv-listesi "G:\Drive'ım\Büro\Ajanda verisi\Dava_Arsiv_Listesi.tsv" --cikti "G:\Drive'ım\Büro\Ajanda verisi\dava-taraflari.csv"
```

`run_ajanda_botu.ps1` turun sonunda **yalnız `-TarafRehberi` verilmişse** aynı çağrıyı yapar (klasör, `--cikti` yolundan türetilir); varsayılan kapalıdır, mevcut zamanlanmış görevin bugünkü davranışı değişmez.
İlk 11 sütun uygulamanın okuduğu ad ve sırayla korunur; sona `Aktif, Mkod, Kart, Klasör,
Müvekkil Tür, Müvekkil TCKN, Müvekkil VKN, Vergi Dairesi, Vekâletname, Kimlik Durumu` eklenir.
Bir satır bir dosyadır (mahkeme + esas tekil); birden çok müvekkil ` ; ` ile yazılır.
Kimlik sütunları yalnız aktif dosyalarda ve `--kimlik` (E2 çıktısı) verilmişse dolar.
Aktif kuralı: UYAP durumu `Karara Çıkmış`/`Kapalı`/`Arşivde` ile başlıyorsa arşiv; ancak o dosyada
son günü geçmemiş süre veya ileri tarihli duruşma varsa yine aktiftir (Türkçe harf duyarsız).

Yazım geçici dosyaya yapılıp atomik olarak değiştirilir; klasörde tek kopya kalır. Önceki çıktıya
göre satır sayısı %10'dan fazla düşerse dosya yazılmaz ve çıkış kodu `3` döner. `--kuru` hiçbir
dosyaya yazmaz, yalnız özet basar (satır/aktif/arşiv; ad yok). `Dava_Arsiv_Listesi.tsv` bulunamazsa
betik hata verir ve çıktıyı değiştirmez; dosya adları eşleşmezse ilgili alanlar boş kalır (uydurma yok).
06:47 bulut görevinin kapatılması bu paketin işi değildir; canlıya alınırken kullanıcıya sorulur. **06:47 bulut görevi kapatılmadan `-TarafRehberi` açılmaz; kararı kullanıcı verir** (iki yazıcı olmaması için; iki yazıcı olursa `dava-taraflari.csv` birbirini ezebilir).

## Canlıya alma (DUZELT-AJAN-3; kararı kullanıcı verir; yol kullanıcı doğrulayacak)

Taraf rehberi adımı **opt-in**tir. `Dava_Arsiv_Listesi.tsv`, `otomatik-sureler.json` ile aynı klasörde
**değildir**; Drive **Büro > Çalışma Belgeleri** klasöründedir. `--arsiv-listesi` yalnız verilmiş **ve
dosya varsa** eklenir; verilmiş ama dosya yoksa günlüğe
`Arşiv listesi bulunamadı: Mkod/Kart sütunları boş kalır` yazılır ve rehber arşiv listesi olmadan üretilir.
Rehber adımının kendi çıkış kodu günlüğe ayrı satır `taraf_rehberi rc=…` olarak yazılır; ajanda botunun `rc`'sini değiştirmez.
Yol koda gömülmez. Örnek canlı komut (önce 06:47 bulut görevi kapatılmalı; yolu **kullanıcı doğrulayacak**):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File bot\run_ajanda_botu.ps1 `
  -Cikti "G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json" `
  -TarafRehberi -ArsivListesi 'G:\Drive''ım\Büro\Çalışma Belgeleri\Dava_Arsiv_Listesi.tsv'
```

## Vekâletnameden kimlik (Paket E2)

Yalnız **aktif** müvekkiller için vekâletnameden kişi/kurum, TCKN veya VKN, vergi dairesi, noter,
tarih, yevmiye ve yetki özeti çıkarılır. Betik yerelde çalışır; PDF içeriği hiçbir buluta/YZ
servisine gönderilmez. `VEKALETNAME_INDEKS.tsv` ve `vekaletname_indeksle.py` salt okunur, değişmez
ve çalıştırılmaz; indeks bilerek TCKN/VKN tutmaz.

```powershell
C:\Python314\python.exe -I bot\vekaletname_kimlik.py --vekaletname-klasoru "G:\Drive'ım\Büro\Vekâletnameler" --sureler "G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json" --cikti "G:\Drive'ım\Büro\Vekâletnameler\_araclar\aktif-muvekkil-kimlik.tsv"
```

Metin katmanlı PDF önce yerel basit okuyucu, sonra `pdftotext`, sonra kuruluysa `pypdf` ile okunur;
taranmış PDF `pdftoppm` + `tesseract` (tur) ile yerel OCR'dan geçer. OCR yoksa "okunamadı" denir,
tahmin yapılmaz. TCKN 11 hane ve kontrol haneleri doğrulanır; VKN 10 hane ve "Vergi No/VKN"
etiketine yakın olmalı. Birden çok kişi ve ad-numara eşlemesi belirsizse `Çelişkili` yazılır.
`AZILNAME`/`SUNUM_DILEKÇESİ` vekâletname sayılmaz; `KIMLIK` yalnızca TCKN kaynağı olarak kullanılır
ve kaynağı `not` alanına yazılır.

Çıktı tek TSV'dir (her çalıştırmada üzerine yazılır, gerçek veri içerdiği için depoya girmez):
`muvekkil_ad, mkod, tur, tckn, vkn, vergi_dairesi, vekaletnameler, kaynak_dosya, kimlik_durumu, not`.
`kimlik_durumu`: `Bulundu | Bulunamadı | Çelişkili | Okunamadı`. Noter/tarih/yevmiye/yetki `not`
alanında taşınır. Drive Büro müvekkil kartı (`Mxxxx*.md`) varsa YAML başlığına `tckn`/`vkn`/
`vergi_dairesi` yalnız boşsa eklenir; dolu ve farklıysa değiştirilmez, TSV'de `Çelişkili` yazılır.
`--kuru` hiçbir dosyaya yazmaz, yalnızca özet basar (ad/numara içermez). E2 çıktısı Paket F'ye
`--kimlik` olarak verilebilir.

## Çalıştırma

```powershell
C:\Python314\python.exe -I bot\tests\test_ajanda_cekirdek.py
powershell -NoProfile -ExecutionPolicy Bypass -File bot\run_ajanda_botu.ps1 -Cikti "G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json"
```

Gereken: Python 3.14 (yalnız standart kütüphane), Node (motor köprüsü), açık ve oturumlu De Jure Desktop.
Çıkış kodu: 0 başarılı, 1 kısmi (hatalar alanında), 2 hata (çıktı değiştirilmedi).
Günlükler `bot/logs/` altındadır (depoya girmez).

---

# PC Bot Gözetmeni (Adım Y5 / Paket B) — `bot_gozetmeni.py`

Telefon (uygulama) ve MCP, Drive **"Ajanda verisi"** klasörüne `bot-istek-*.json`
yazar; gözetmen bunları işler, `bot-durum.json`'u günceller ve **işlenen her
istek dosyasını siler** (kabul ya da ret). Başka yeni dosya türü eklenmez.

## Tek şema

```json
{"surum":1,"id":"istek_...","bot":"ajanda_botu","eylem":"simdi_calistir","kaynak":"mobil-uygulama","olusturma":"2026-11-29T06:23:00Z"}
```

- **Botlar:** `ajanda_botu`, `ses_notu_botu`. (`taraf_gorevi` gerçek karşılığı olmadığı için kaldırıldı.)
- **Eylemler:** `simdi_calistir`, `duraklat`, `devam_et`. (`tam_tarama` kaldırıldı.)
- **Eski alanlar:** `botAdi` (bot adı) ve `ts` (zaman) kabul edilir. Bilinmeyen başka alan **reddedilir**.
- **Dosya adı:** `bot-istek-<yyyyMMddHHmmss>-<id>.json` (noktasız).
- İstek içeriğinden hiçbir metin komut argümanı olarak eklenmez; komutlar sabit + beyaz liste.

## Gerçek komutlar (yalnız var olan bayraklar)

- `ajanda_botu` / `simdi_calistir` =
  `bot/run_ajanda_botu.ps1` ile aynı komut: `<python> -I bot\ajanda_botu.py --cikti <veri klasörü>\otomatik-sureler.json`.
  (`run_ajanda_botu.ps1` okunup aynı komut kurulur; `--once`, `--tam-tarama`, `--provider` gibi **olmayan bayrak kullanılmaz**.)
- `ses_notu_botu` / `simdi_calistir` =
  `<python> bot\ses_notu_botu.py --veri-klasoru <veri klasörü>`.
  **`--provider` verilmez** (varsayılan `faster-whisper` kalır).
- **`openai` seçeneği kaldırıldı** (29 Kasım 2026, kullanıcı kararı): ses kaydı müvekkil sırrıdır, buluta gitmez; yalnız `faster-whisper` (yerel) ve `mock`.
- Alt süreç `shell=False` ile çalışır.

## Duraklat / Devam (gerçek)

`duraklat` / `devam_et` `bot-durum.json`'daki `botlar.<ad>.duraklatildi`
alanını yazar. Ayrıca `ajanda_botu.py` ve `ses_notu_botu.py` **başında**
`bot-durum.json` okur: `botlar.<ad>.duraklatildi` `true` ise **çalışmadan,
kod 0 ile ve günlüğe "duraklatıldı" yazarak çıkar**. Gözetmen duraklatılmış
botu çalıştırmaz.

## De Jure kilidi + çakışma

Gözetmen botu çalıştırırken mevcut ortak kilidi
(`Global\ADA-HUKUK-DEJURE-PIPELINE-LOCK`) **aşmaz**; bot zaten kilit
alıyorsa gözetmen **ikinci kilit almaz**. Aynı bot zaten çalışıyorsa ikinci
kez **başlatmaz**, isteği **"zaten çalışıyor"** sonucuyla kapatır.

## `bot-durum.json` (her turda yazılır, atomik, tek dosya, üzerine yazılır)

```json
{
  "surum": 1,
  "guncelleme": "2026-11-29T06:23:00+00:00",
  "botlar": {
    "ajanda_botu": {"durum": "beklemede", "sonCalisma": "...", "sonOzet": "...", "sonHata": "", "duraklatildi": false},
    "ses_notu_botu": {"durum": "beklemede", "sonCalisma": null, "sonOzet": "", "sonHata": "", "duraklatildi": false}
  },
  "sonIstekSonuclari": []
}
```

- `guncelleme` (ISO). Uygulama `guncelleme`'yi okur.
- `botlar.<ad>`: `durum`, `sonCalisma`, `sonOzet`, `sonHata`, `duraklatildi`.
- `sonIstekSonuclari`: son **20** istek sonucu `{id,bot,eylem,ok,mesaj,zaman}`.
- Ajanda botunun gerçek son çalışması `otomatik-sureler.json` `uretim` alanından
  okunur; gözetmen **dışında** çalışan zamanlanmış görev de görünür.
- `bot-durum.json` yoksa veya `guncelleme` **60 dk'dan eski**yse uygulama kırmızı:
  *"PC gözetmeni çalışmıyor (son: …). ADA-HUKUK açık mı?"*

## Kurulum — zamanlanmış görev (KULLANICI kaydeder; ajan kaydetmez)

`bot/run_bot_gozetmeni.ps1` (`bot/run_ajanda_botu.ps1` örnek alınarak). PowerShell, **admin**:

```powershell
Register-ScheduledTask `
  -TaskName 'ADA-HUKUK-BOT-GOZETMENI-5DK' `
  -Trigger (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
              -RepetitionInterval (New-TimeSpan -Minutes 5) `
              -RepetitionDuration ([TimeSpan]::MaxValue)) `
  -Action (New-ScheduledTaskAction -Execute 'powershell.exe' `
             -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\run_bot_gozetmeni.ps1`" -VeriKlasoru `"<Drive 'Ajanda verisi' klasörü>`"") `
  -User 'ADA-HUKUK\ADA-HUKUK' `
  -RunLevel Highest
```

veya `schtasks`:

```cmd
schtasks /Create /F /SC MINUTE /MO 5 ^
  /TN ADA-HUKUK-BOT-GOZETMENI-5DK ^
  /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"C:\...\bot\run_bot_gozetmeni.ps1\" -VeriKlasoru \"<Drive 'Ajanda verisi' klasörü>\"" ^
  /RU "ADA-HUKUK\ADA-HUKUK" /RP *
```

- **Ad:** `ADA-HUKUK-BOT-GOZETMENI-5DK`; **her 5 dakika**; **`-User 'ADA-HUKUK\ADA-HUKUK'`**
  (yalnız `ADA-HUKUK` hata veriyor). Kullanıcı adını kendi PC'nize göre düzeltin.
- Veri klasörü (`-VeriKlasoru`) veya `AJANDA_VERI_KLASORU` = Drive "Ajanda verisi" klasörü.
- Ayrıca var olan **ajanda botu** zamanlanmış görevini (`run_ajanda_botu.ps1`) kayıtlı tutun;
  gözetmen onun son `uretim`ını `bot-durum.json`'a yansıtır.
- **Görev kaydı kullanıcı tarafından yapılır; ajan görev kaydetmez.**
