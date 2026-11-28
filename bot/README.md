# Ajanda botu (bilgisayar tarafı)

Büro bilgisayarında (ADA-HUKUK) çalışır. UETS e-tebligat e-postalarını ve De Jure Desktop'taki
tebligat, icra süresi ve duruşma kayıtlarını okuyup uygulamanın içe alacağı tek bir JSON üretir:
`otomatik-sureler.json`. Uygulama kodu (`index.html`, `android/`) bu klasörden etkilenmez.

## Ne okur (hepsi salt okunur)

| Kaynak | Nasıl | Güvence |
|---|---|---|
| De Jure Desktop | Yerel MCP, mevcut `dj_client.py` (Codex arşiv hattı klasöründen yol ile içe alınır) | Yalnız `get_status`, `list_tebligat`, `get_tebligat_detail`, `list_icra_deadlines`, `list_hearings`. Senkron, yazma yok. Oturum kapalıysa çıktı güncellenmez. |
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

Uygulamayla kararlaştırılan şema (yalnız `surum`, `uretim`, `kayitlar`; özet ve hatalar günlüğe yazılır):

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
- Dosyada müvekkil/taraf adı ve belge alıntısı yoktur; mahkeme + esas no yeterlidir.

`id` = barkod (yoksa De Jure tebligat kimliği) + işin adı üzerinden kararlıdır; aynı tebligat her turda aynı kimliği alır. Aynı id'yi alan kayıtlar (De Jure aynı barkodu birden fazla listelerse) dosyaya tek kez yazılır. Aynı barkodun türü belli bir işi varsa türü belirsiz kopyası ("İş belirlenemedi"/işsiz) yazılmaz; türü belli ama son günü hesaplanamayan işler ayrı yükümlülük olabileceği için "<iş> – son gün belirsiz, kontrol et" olarak kalır; hesaplanmış olan, o da birden fazlaysa en erken son gün tutulur. `uzamasizSonGun` her kayıtta vardır, hesap yoksa `null`.
Dosya aynı klasörde geçici dosyaya yazılıp atomik olarak değiştirilir; tarihli kopya üretilmez.
Varsayılan hedef `bot/cikti/otomatik-sureler.json` (depoya girmez). Canlı hedef:
`G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json`.

## Çalıştırma

```powershell
C:\Python314\python.exe -I bot\tests\test_ajanda_cekirdek.py
powershell -NoProfile -ExecutionPolicy Bypass -File bot\run_ajanda_botu.ps1 -Cikti "G:\Drive'ım\Büro\Ajanda verisi\otomatik-sureler.json"
```

Gereken: Python 3.14 (yalnız standart kütüphane), Node (motor köprüsü), açık ve oturumlu De Jure Desktop.
Çıkış kodu: 0 başarılı, 1 kısmi (hatalar alanında), 2 hata (çıktı değiştirilmedi).
Günlükler `bot/logs/` altındadır (depoya girmez).
