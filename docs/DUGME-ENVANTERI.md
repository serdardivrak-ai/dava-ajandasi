# Düğme ve panel envanteri (Paket C)

Otomatik tarama: `node tests/dugme-taramasi.mjs`. Veri kaynağı yalnız uydurma `demo()` kayıtlarıdır; gerçek müvekkil verisi içermez.

Ölçüt: görünür/etkin her `button`, tıklanabilir `[data-*]` öğesi, `a.btn` ve `summary` tıklandıktan sonra 1,5 sn içinde DOM değişimi, toast, pencere açılıp kapanması, taklit eklenti çağrısı, form `change` olayı veya intent olmalı; konsol hatası / yakalanmamış Promise reddi BOZUK sayılır. Yıkıcı düğmelerde onay penceresi doğrulanıp onaylanır.

**Özet:** 380 tıklama, 380 ÇALIŞIYOR, 0 BOZUK.

## Senaryo A — bütün eklentiler bağlı ve izinli — 135 öğe, 0 BOZUK

| Sekme / bölge | Düğme etiketi | Seçici | Senaryo | Sonuç | Düzeltme |
|---|---|---|---|---|---|
| ozet | 4dava dosyası | `button[data-view="davalar"]` | A | ÇALIŞIYOR | - |
| ozet | 4yaklaşan duruşma/işlem | `button[data-view="takvim"]` | A | ÇALIŞIYOR | - |
| ozet | 1süresi geçmiş kontrol | `button[data-view="sureler"]` | A | ÇALIŞIYOR | - |
| ozet | 1saat çakışması | `button[data-conflicts=""]` | A | ÇALIŞIYOR | - |
| ozet / #dlg | Örnek 7. Asliye Ceza Mahkemesi (2026/55) · Duruşma | `button[data-conf-item="mx1zqci70ij5v"]` | A | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zqci7vquk5"]` | A | ÇALIŞIYOR | - |
| ozet / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | A | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zqci70ij5v"]` | A | ÇALIŞIYOR | - |
| ozet / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | A | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zqci7z8fmu"]` | A | ÇALIŞIYOR | - |
| ozet / #dlg | Kişilerden seç | `button[data-mail-pick="1"]` | A | ÇALIŞIYOR | - |
| ozet | İşlemi yaptım | `button[data-do-action="mx1zqci7v6gxs"]` | A | ÇALIŞIYOR | - |
| ozet / #dlg | Kaydet | `#aSave` | A | ÇALIŞIYOR | - |
| ozet | 0süresi geçmiş kontrol | `button[data-view="sureler"]` | A | ÇALIŞIYOR | - |
| ozet | İşlemi yaptım | `button[data-do-action="mx1zqci72m2gd"]` | A | ÇALIŞIYOR | - |
| ozet / #dlg | Kaydet | `#aSave` | A | ÇALIŞIYOR | - |
| takvim | ‹ | `#prevM` | A | ÇALIŞIYOR | - |
| takvim | › | `#nextM` | A | ÇALIŞIYOR | - |
| takvim | Bugün | `#todayM` | A | ÇALIŞIYOR | - |
| takvim | 26 | `div[data-day="2026-10-26"]` | A | ÇALIŞIYOR | - |
| takvim | 27 | `div[data-day="2026-10-27"]` | A | ÇALIŞIYOR | - |
| takvim | 28 | `div[data-day="2026-10-28"]` | A | ÇALIŞIYOR | - |
| takvim | 29 | `div[data-day="2026-10-29"]` | A | ÇALIŞIYOR | - |
| takvim | 30 | `div[data-day="2026-10-30"]` | A | ÇALIŞIYOR | - |
| takvim | 31 | `div[data-day="2026-10-31"]` | A | ÇALIŞIYOR | - |
| takvim | 1 | `div[data-day="2026-11-01"]` | A | ÇALIŞIYOR | - |
| takvim | 2 | `div[data-day="2026-11-02"]` | A | ÇALIŞIYOR | - |
| takvim | 3 | `div[data-day="2026-11-03"]` | A | ÇALIŞIYOR | - |
| takvim | 4 | `div[data-day="2026-11-04"]` | A | ÇALIŞIYOR | - |
| takvim | 5 | `div[data-day="2026-11-05"]` | A | ÇALIŞIYOR | - |
| takvim | 6 | `div[data-day="2026-11-06"]` | A | ÇALIŞIYOR | - |
| takvim | 7 | `div[data-day="2026-11-07"]` | A | ÇALIŞIYOR | - |
| takvim | 8 | `div[data-day="2026-11-08"]` | A | ÇALIŞIYOR | - |
| takvim | 9 | `div[data-day="2026-11-09"]` | A | ÇALIŞIYOR | - |
| takvim | 10 | `div[data-day="2026-11-10"]` | A | ÇALIŞIYOR | - |
| takvim | 11 | `div[data-day="2026-11-11"]` | A | ÇALIŞIYOR | - |
| takvim | 12 | `div[data-day="2026-11-12"]` | A | ÇALIŞIYOR | - |
| takvim | 13 | `div[data-day="2026-11-13"]` | A | ÇALIŞIYOR | - |
| takvim | 14 | `div[data-day="2026-11-14"]` | A | ÇALIŞIYOR | - |
| takvim | 15 | `div[data-day="2026-11-15"]` | A | ÇALIŞIYOR | - |
| takvim | 16 | `div[data-day="2026-11-16"]` | A | ÇALIŞIYOR | - |
| takvim | 17 | `div[data-day="2026-11-17"]` | A | ÇALIŞIYOR | - |
| takvim | 18 | `div[data-day="2026-11-18"]` | A | ÇALIŞIYOR | - |
| takvim | 19 | `div[data-day="2026-11-19"]` | A | ÇALIŞIYOR | - |
| takvim | 20 | `div[data-day="2026-11-20"]` | A | ÇALIŞIYOR | - |
| takvim | 21 | `div[data-day="2026-11-21"]` | A | ÇALIŞIYOR | - |
| takvim | 22 | `div[data-day="2026-11-22"]` | A | ÇALIŞIYOR | - |
| takvim | 23 | `div[data-day="2026-11-23"]` | A | ÇALIŞIYOR | - |
| takvim | 24 | `div[data-day="2026-11-24"]` | A | ÇALIŞIYOR | - |
| takvim | 25 | `div[data-day="2026-11-25"]` | A | ÇALIŞIYOR | - |
| takvim | 26 | `div[data-day="2026-11-26"]` | A | ÇALIŞIYOR | - |
| takvim | 27 | `div[data-day="2026-11-27"]` | A | ÇALIŞIYOR | - |
| takvim | 28İstinaf başvurusu | `div[data-day="2026-11-28"]` | A | ÇALIŞIYOR | - |
| takvim | 2910:30 Örnek 3. Asliye Hukuk Mahkemesi | `div[data-day="2026-11-29"]` | A | ÇALIŞIYOR | - |
| takvim | 30 | `div[data-day="2026-11-30"]` | A | ÇALIŞIYOR | - |
| takvim | 109:40 Örnek 7. Asliye Ceza Mahkemesi10:00 Örnek 2. İş Mahkemesi | `div[data-day="2026-12-01"]` | A | ÇALIŞIYOR | - |
| takvim | 2 | `div[data-day="2026-12-02"]` | A | ÇALIŞIYOR | - |
| takvim | 3 | `div[data-day="2026-12-03"]` | A | ÇALIŞIYOR | - |
| takvim | 4Bilirkişi raporuna itiraz | `div[data-day="2026-12-04"]` | A | ÇALIŞIYOR | - |
| takvim | 5 | `div[data-day="2026-12-05"]` | A | ÇALIŞIYOR | - |
| takvim | 6 | `div[data-day="2026-12-06"]` | A | ÇALIŞIYOR | - |
| davalar | Örnek 3. Asliye Hukuk Mahkemesi E. 2025/101 · HUKUK Sonraki: 29 Kas Pa | `div[data-case="örnek 3. asliye hukuk mahkemesi\|2025/101"]` | A | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | A | ÇALIŞIYOR | - |
| davalar | Örnek 7. Asliye Ceza Mahkemesi E. 2026/55 · CEZA Sonraki: 1 Ara Sal 09 | `div[data-case="örnek 7. asliye ceza mahkemesi\|2026/55"]` | A | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | A | ÇALIŞIYOR | - |
| davalar | Örnek 2. İş Mahkemesi E. 2026/12 · HUKUK Sonraki: 1 Ara Sal 10:00 Ön i | `div[data-case="örnek 2. iş mahkemesi\|2026/12"]` | A | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | A | ÇALIŞIYOR | - |
| davalar | Örnek 1. Sulh Hukuk Mahkemesi E. 2026/9 · HUKUK Sonraki: 11 Ara Cum 14 | `div[data-case="örnek 1. sulh hukuk mahkemesi\|2026/9"]` | A | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | A | ÇALIŞIYOR | - |
| muvekkiller | + Yeni müvekkil | `#clientAddBtn` | A | ÇALIŞIYOR | - |
| muvekkiller / #dlg | Kaydet | `#clSave` | A | ÇALIŞIYOR | - |
| notlar | + Yeni not (.md) | `#noteAddBtn` | A | ÇALIŞIYOR | - |
| notlar / #dlg | Kaydet | `#nSave` | A | ÇALIŞIYOR | - |
| notlar | 🎙️ Sesli Not | `#noteVoiceBtn` | A | ÇALIŞIYOR | - |
| notlar / #dlg | Sesi Kaydet | `#vnSaveAudio` | A | ÇALIŞIYOR | - |
| notlar | Düzenle | `button[data-note-edit="not_mx1zsozz3k33j"]` | A | ÇALIŞIYOR | - |
| notlar / #dlg | Kaydet | `#nSave` | A | ÇALIŞIYOR | - |
| notlar | .md İndir | `button[data-note-export="not_mx1zsozz3k33j"]` | A | ÇALIŞIYOR | - |
| sureler | Süreyi ajandaya ekle | `#sAdd` | A | ÇALIŞIYOR | - |
| sureler / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| sureler | Geçmiş (1) ▾ | `summary` | A | ÇALIŞIYOR | - |
| sureler | İşlemi yaptım | `button[data-do-action="mx1zsvzt28sr6"]` | A | ÇALIŞIYOR | - |
| sureler / #dlg | Kaydet | `#aSave` | A | ÇALIŞIYOR | - |
| sureler | Geçmiş (0) ▾ | `summary` | A | ÇALIŞIYOR | - |
| sureler | Bu hafta (1) ▾ | `summary` | A | ÇALIŞIYOR | - |
| sureler | İşlemi yaptım | `button[data-do-action="mx1zsvztdrwku"]` | A | ÇALIŞIYOR | - |
| sureler / #dlg | Kaydet | `#aSave` | A | ÇALIŞIYOR | - |
| veri | Şimdi güncelle | `#calSyncBtn` | A | ÇALIŞIYOR | - |
| veri | Şimdi güncelle | `#calSyncBtn` | A | ÇALIŞIYOR | - |
| veri | Takvimleri listele | `#calListBtn` | A | ÇALIŞIYOR | - |
| veri | Takvimleri listele | `#calListBtn` | A | ÇALIŞIYOR | - |
| veri | input[data-cal-id="1"] | `input[data-cal-id="1"]` | A | ÇALIŞIYOR | - |
| veri | Bildirimleri yenile | `#notifRefreshBtn` | A | ÇALIŞIYOR | - |
| veri | Bildirimleri yenile | `#notifRefreshBtn` | A | ÇALIŞIYOR | - |
| veri | Drive klasörünü bağla | `#bindFolderBtn` | A | ÇALIŞIYOR | - |
| veri | Drive klasörünü bağla | `#bindFolderBtn` | A | ÇALIŞIYOR | - |
| veri | Klasörü şimdi tara | `#scanFolderBtn` | A | ÇALIŞIYOR | - |
| veri | Klasörü şimdi tara | `#scanFolderBtn` | A | ÇALIŞIYOR | - |
| veri | Şimdi yedekle | `#backupNowBtn` | A | ÇALIŞIYOR | - |
| veri | Şimdi yedekle | `#backupNowBtn` | A | ÇALIŞIYOR | - |
| veri | Klasördeki yedekten geri yükle | `#restoreFromFolderBtn` | A | ÇALIŞIYOR | - |
| veri / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| veri | Klasördeki yedekten geri yükle | `#restoreFromFolderBtn` | A | ÇALIŞIYOR | - |
| veri / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| veri | İçe aktarma raporu ▸ | `summary` | A | ÇALIŞIYOR | - |
| veri | İçe aktarma raporu ▾ | `summary` | A | ÇALIŞIYOR | - |
| veri | Dizin raporu ▸ | `summary` | A | ÇALIŞIYOR | - |
| veri | Dizin raporu ▾ | `summary` | A | ÇALIŞIYOR | - |
| veri | Yedek indir (JSON) | `#expJson` | A | ÇALIŞIYOR | - |
| veri | Telefona aktar (ICS) | `#expIcs` | A | ÇALIŞIYOR | - |
| veri | CSV indir | `#expCsv` | A | ÇALIŞIYOR | - |
| veri | Son içe aktarmayı geri al | `#undoImport` | A | ÇALIŞIYOR | - |
| veri | Atlanan satırlar (1) | `summary` | A | ÇALIŞIYOR | - |
| veri | Tüm veriyi sil | `#wipe` | A | ÇALIŞIYOR | - |
| veri | Senkron günlüğü ▸ | `summary` | A | ÇALIŞIYOR | - |
| veri | Senkron günlüğü ▾ | `summary` | A | ÇALIŞIYOR | - |
| veri | Ekibi Kişiler'den seç | `#pickTeamBtn` | A | ÇALIŞIYOR | - |
| veri / #dlg | input[data-cp-email="ornek@example.com"] | `input[data-cp-email="ornek@example.com"]` | A | ÇALIŞIYOR | - |
| veri | Kaydet | `#portalSave` | A | ÇALIŞIYOR | - |
| veri | Örnek veri yükle | `#demo` | A | ÇALIŞIYOR | - |
| botlar | Durumu Yenile | `#botRefreshBtn` | A | ÇALIŞIYOR | - |
| botlar | Şimdi Çalıştır | `button[data-bot="ajanda_botu"]` | A | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| botlar | Duraklat | `button[data-bot="ajanda_botu"]` | A | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| botlar | Devam Et | `button[data-bot="ajanda_botu"]` | A | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| botlar | Şimdi Çalıştır | `button[data-bot="ses_notu_botu"]` | A | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| botlar | Duraklat | `button[data-bot="ses_notu_botu"]` | A | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| botlar | Devam Et | `button[data-bot="ses_notu_botu"]` | A | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | A | ÇALIŞIYOR | - |
| paylaşım / #shareDlg | Süre oluştur | `#shCreate` | A | ÇALIŞIYOR | - |
| paylaşım / #shareDlg / #shareDlg | Süre oluştur | `#shCreate` | A | ÇALIŞIYOR | - |

## Senaryo B — eklentiler var, Ajanda verisi klasörü bağlı değil — 127 öğe, 0 BOZUK

| Sekme / bölge | Düğme etiketi | Seçici | Senaryo | Sonuç | Düzeltme |
|---|---|---|---|---|---|
| ozet | 4dava dosyası | `button[data-view="davalar"]` | B | ÇALIŞIYOR | - |
| ozet | 4yaklaşan duruşma/işlem | `button[data-view="takvim"]` | B | ÇALIŞIYOR | - |
| ozet | 1süresi geçmiş kontrol | `button[data-view="sureler"]` | B | ÇALIŞIYOR | - |
| ozet | 1saat çakışması | `button[data-conflicts=""]` | B | ÇALIŞIYOR | - |
| ozet / #dlg | Örnek 7. Asliye Ceza Mahkemesi (2026/55) · Duruşma | `button[data-conf-item="mx1zur7zrvzx4"]` | B | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zur7zgubn1"]` | B | ÇALIŞIYOR | - |
| ozet / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | B | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zur7zrvzx4"]` | B | ÇALIŞIYOR | - |
| ozet / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | B | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zur7z1ljfx"]` | B | ÇALIŞIYOR | - |
| ozet / #dlg | Kişilerden seç | `button[data-mail-pick="1"]` | B | ÇALIŞIYOR | - |
| ozet | İşlemi yaptım | `button[data-do-action="mx1zur7zdjfxp"]` | B | ÇALIŞIYOR | - |
| ozet / #dlg | Kaydet | `#aSave` | B | ÇALIŞIYOR | - |
| ozet | 0süresi geçmiş kontrol | `button[data-view="sureler"]` | B | ÇALIŞIYOR | - |
| ozet | İşlemi yaptım | `button[data-do-action="mx1zur7zhi7nc"]` | B | ÇALIŞIYOR | - |
| ozet / #dlg | Kaydet | `#aSave` | B | ÇALIŞIYOR | - |
| takvim | ‹ | `#prevM` | B | ÇALIŞIYOR | - |
| takvim | › | `#nextM` | B | ÇALIŞIYOR | - |
| takvim | Bugün | `#todayM` | B | ÇALIŞIYOR | - |
| takvim | 26 | `div[data-day="2026-10-26"]` | B | ÇALIŞIYOR | - |
| takvim | 27 | `div[data-day="2026-10-27"]` | B | ÇALIŞIYOR | - |
| takvim | 28 | `div[data-day="2026-10-28"]` | B | ÇALIŞIYOR | - |
| takvim | 29 | `div[data-day="2026-10-29"]` | B | ÇALIŞIYOR | - |
| takvim | 30 | `div[data-day="2026-10-30"]` | B | ÇALIŞIYOR | - |
| takvim | 31 | `div[data-day="2026-10-31"]` | B | ÇALIŞIYOR | - |
| takvim | 1 | `div[data-day="2026-11-01"]` | B | ÇALIŞIYOR | - |
| takvim | 2 | `div[data-day="2026-11-02"]` | B | ÇALIŞIYOR | - |
| takvim | 3 | `div[data-day="2026-11-03"]` | B | ÇALIŞIYOR | - |
| takvim | 4 | `div[data-day="2026-11-04"]` | B | ÇALIŞIYOR | - |
| takvim | 5 | `div[data-day="2026-11-05"]` | B | ÇALIŞIYOR | - |
| takvim | 6 | `div[data-day="2026-11-06"]` | B | ÇALIŞIYOR | - |
| takvim | 7 | `div[data-day="2026-11-07"]` | B | ÇALIŞIYOR | - |
| takvim | 8 | `div[data-day="2026-11-08"]` | B | ÇALIŞIYOR | - |
| takvim | 9 | `div[data-day="2026-11-09"]` | B | ÇALIŞIYOR | - |
| takvim | 10 | `div[data-day="2026-11-10"]` | B | ÇALIŞIYOR | - |
| takvim | 11 | `div[data-day="2026-11-11"]` | B | ÇALIŞIYOR | - |
| takvim | 12 | `div[data-day="2026-11-12"]` | B | ÇALIŞIYOR | - |
| takvim | 13 | `div[data-day="2026-11-13"]` | B | ÇALIŞIYOR | - |
| takvim | 14 | `div[data-day="2026-11-14"]` | B | ÇALIŞIYOR | - |
| takvim | 15 | `div[data-day="2026-11-15"]` | B | ÇALIŞIYOR | - |
| takvim | 16 | `div[data-day="2026-11-16"]` | B | ÇALIŞIYOR | - |
| takvim | 17 | `div[data-day="2026-11-17"]` | B | ÇALIŞIYOR | - |
| takvim | 18 | `div[data-day="2026-11-18"]` | B | ÇALIŞIYOR | - |
| takvim | 19 | `div[data-day="2026-11-19"]` | B | ÇALIŞIYOR | - |
| takvim | 20 | `div[data-day="2026-11-20"]` | B | ÇALIŞIYOR | - |
| takvim | 21 | `div[data-day="2026-11-21"]` | B | ÇALIŞIYOR | - |
| takvim | 22 | `div[data-day="2026-11-22"]` | B | ÇALIŞIYOR | - |
| takvim | 23 | `div[data-day="2026-11-23"]` | B | ÇALIŞIYOR | - |
| takvim | 24 | `div[data-day="2026-11-24"]` | B | ÇALIŞIYOR | - |
| takvim | 25 | `div[data-day="2026-11-25"]` | B | ÇALIŞIYOR | - |
| takvim | 26 | `div[data-day="2026-11-26"]` | B | ÇALIŞIYOR | - |
| takvim | 27 | `div[data-day="2026-11-27"]` | B | ÇALIŞIYOR | - |
| takvim | 28İstinaf başvurusu | `div[data-day="2026-11-28"]` | B | ÇALIŞIYOR | - |
| takvim | 2910:30 Örnek 3. Asliye Hukuk Mahkemesi | `div[data-day="2026-11-29"]` | B | ÇALIŞIYOR | - |
| takvim | 30 | `div[data-day="2026-11-30"]` | B | ÇALIŞIYOR | - |
| takvim | 109:40 Örnek 7. Asliye Ceza Mahkemesi10:00 Örnek 2. İş Mahkemesi | `div[data-day="2026-12-01"]` | B | ÇALIŞIYOR | - |
| takvim | 2 | `div[data-day="2026-12-02"]` | B | ÇALIŞIYOR | - |
| takvim | 3 | `div[data-day="2026-12-03"]` | B | ÇALIŞIYOR | - |
| takvim | 4Bilirkişi raporuna itiraz | `div[data-day="2026-12-04"]` | B | ÇALIŞIYOR | - |
| takvim | 5 | `div[data-day="2026-12-05"]` | B | ÇALIŞIYOR | - |
| takvim | 6 | `div[data-day="2026-12-06"]` | B | ÇALIŞIYOR | - |
| davalar | Örnek 3. Asliye Hukuk Mahkemesi E. 2025/101 · HUKUK Sonraki: 29 Kas Pa | `div[data-case="örnek 3. asliye hukuk mahkemesi\|2025/101"]` | B | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | B | ÇALIŞIYOR | - |
| davalar | Örnek 7. Asliye Ceza Mahkemesi E. 2026/55 · CEZA Sonraki: 1 Ara Sal 09 | `div[data-case="örnek 7. asliye ceza mahkemesi\|2026/55"]` | B | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | B | ÇALIŞIYOR | - |
| davalar | Örnek 2. İş Mahkemesi E. 2026/12 · HUKUK Sonraki: 1 Ara Sal 10:00 Ön i | `div[data-case="örnek 2. iş mahkemesi\|2026/12"]` | B | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | B | ÇALIŞIYOR | - |
| davalar | Örnek 1. Sulh Hukuk Mahkemesi E. 2026/9 · HUKUK Sonraki: 11 Ara Cum 14 | `div[data-case="örnek 1. sulh hukuk mahkemesi\|2026/9"]` | B | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | B | ÇALIŞIYOR | - |
| muvekkiller | + Yeni müvekkil | `#clientAddBtn` | B | ÇALIŞIYOR | - |
| muvekkiller / #dlg | Kaydet | `#clSave` | B | ÇALIŞIYOR | - |
| notlar | + Yeni not (.md) | `#noteAddBtn` | B | ÇALIŞIYOR | - |
| notlar / #dlg | Kaydet | `#nSave` | B | ÇALIŞIYOR | - |
| notlar | 🎙️ Sesli Not | `#noteVoiceBtn` | B | ÇALIŞIYOR | - |
| notlar / #dlg | Sesi Kaydet | `#vnSaveAudio` | B | ÇALIŞIYOR | - |
| notlar | Düzenle | `button[data-note-edit="not_mx1zx3wavse9v"]` | B | ÇALIŞIYOR | - |
| notlar / #dlg | Kaydet | `#nSave` | B | ÇALIŞIYOR | - |
| notlar | .md İndir | `button[data-note-export="not_mx1zx3wavse9v"]` | B | ÇALIŞIYOR | - |
| sureler | Süreyi ajandaya ekle | `#sAdd` | B | ÇALIŞIYOR | - |
| sureler / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| sureler | Geçmiş (1) ▾ | `summary` | B | ÇALIŞIYOR | - |
| sureler | İşlemi yaptım | `button[data-do-action="mx1zxawmkk3jb"]` | B | ÇALIŞIYOR | - |
| sureler / #dlg | Kaydet | `#aSave` | B | ÇALIŞIYOR | - |
| sureler | Geçmiş (0) ▾ | `summary` | B | ÇALIŞIYOR | - |
| sureler | Bu hafta (1) ▾ | `summary` | B | ÇALIŞIYOR | - |
| sureler | İşlemi yaptım | `button[data-do-action="mx1zxawm38xqz"]` | B | ÇALIŞIYOR | - |
| sureler / #dlg | Kaydet | `#aSave` | B | ÇALIŞIYOR | - |
| veri | Şimdi güncelle | `#calSyncBtn` | B | ÇALIŞIYOR | - |
| veri | Şimdi güncelle | `#calSyncBtn` | B | ÇALIŞIYOR | - |
| veri | Takvimleri listele | `#calListBtn` | B | ÇALIŞIYOR | - |
| veri | Takvimleri listele | `#calListBtn` | B | ÇALIŞIYOR | - |
| veri | input[data-cal-id="1"] | `input[data-cal-id="1"]` | B | ÇALIŞIYOR | - |
| veri | Bildirimleri yenile | `#notifRefreshBtn` | B | ÇALIŞIYOR | - |
| veri | Bildirimleri yenile | `#notifRefreshBtn` | B | ÇALIŞIYOR | - |
| veri | Drive klasörünü bağla | `#bindFolderBtn` | B | ÇALIŞIYOR | - |
| veri | Drive klasörünü bağla | `#bindFolderBtn` | B | ÇALIŞIYOR | - |
| veri | İçe aktarma raporu ▸ | `summary` | B | ÇALIŞIYOR | - |
| veri | İçe aktarma raporu ▾ | `summary` | B | ÇALIŞIYOR | - |
| veri | Dizin raporu ▸ | `summary` | B | ÇALIŞIYOR | - |
| veri | Dizin raporu ▾ | `summary` | B | ÇALIŞIYOR | - |
| veri | Yedek indir (JSON) | `#expJson` | B | ÇALIŞIYOR | - |
| veri | Telefona aktar (ICS) | `#expIcs` | B | ÇALIŞIYOR | - |
| veri | CSV indir | `#expCsv` | B | ÇALIŞIYOR | - |
| veri | Son içe aktarmayı geri al | `#undoImport` | B | ÇALIŞIYOR | - |
| veri | Atlanan satırlar (1) | `summary` | B | ÇALIŞIYOR | - |
| veri | Tüm veriyi sil | `#wipe` | B | ÇALIŞIYOR | - |
| veri | Senkron günlüğü ▸ | `summary` | B | ÇALIŞIYOR | - |
| veri | Senkron günlüğü ▾ | `summary` | B | ÇALIŞIYOR | - |
| veri | Ekibi Kişiler'den seç | `#pickTeamBtn` | B | ÇALIŞIYOR | - |
| veri / #dlg | input[data-cp-email="ornek@example.com"] | `input[data-cp-email="ornek@example.com"]` | B | ÇALIŞIYOR | - |
| veri | Kaydet | `#portalSave` | B | ÇALIŞIYOR | - |
| veri | Örnek veri yükle | `#demo` | B | ÇALIŞIYOR | - |
| botlar | Durumu Yenile | `#botRefreshBtn` | B | ÇALIŞIYOR | - |
| botlar | Şimdi Çalıştır | `button[data-bot="ajanda_botu"]` | B | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| botlar | Duraklat | `button[data-bot="ajanda_botu"]` | B | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| botlar | Devam Et | `button[data-bot="ajanda_botu"]` | B | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| botlar | Şimdi Çalıştır | `button[data-bot="ses_notu_botu"]` | B | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| botlar | Duraklat | `button[data-bot="ses_notu_botu"]` | B | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| botlar | Devam Et | `button[data-bot="ses_notu_botu"]` | B | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | B | ÇALIŞIYOR | - |
| paylaşım / #shareDlg | Süre oluştur | `#shCreate` | B | ÇALIŞIYOR | - |
| paylaşım / #shareDlg / #shareDlg | Süre oluştur | `#shCreate` | B | ÇALIŞIYOR | - |

## Senaryo C — düz tarayıcı (yerel eklenti yok) — 118 öğe, 0 BOZUK

| Sekme / bölge | Düğme etiketi | Seçici | Senaryo | Sonuç | Düzeltme |
|---|---|---|---|---|---|
| ozet | 4dava dosyası | `button[data-view="davalar"]` | C | ÇALIŞIYOR | - |
| ozet | 4yaklaşan duruşma/işlem | `button[data-view="takvim"]` | C | ÇALIŞIYOR | - |
| ozet | 1süresi geçmiş kontrol | `button[data-view="sureler"]` | C | ÇALIŞIYOR | - |
| ozet | 1saat çakışması | `button[data-conflicts=""]` | C | ÇALIŞIYOR | - |
| ozet / #dlg | Örnek 7. Asliye Ceza Mahkemesi (2026/55) · Duruşma | `button[data-conf-item="mx1zywzsb4fsw"]` | C | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zywzs92lxf"]` | C | ÇALIŞIYOR | - |
| ozet / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | C | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zywzsb4fsw"]` | C | ÇALIŞIYOR | - |
| ozet / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | C | ÇALIŞIYOR | - |
| ozet | Düzenle | `button[data-edit="mx1zywzs0uht7"]` | C | ÇALIŞIYOR | - |
| ozet / #dlg | Kişilerden seç | `button[data-mail-pick="1"]` | C | ÇALIŞIYOR | - |
| ozet | İşlemi yaptım | `button[data-do-action="mx1zywzsmqllb"]` | C | ÇALIŞIYOR | - |
| ozet / #dlg | Kaydet | `#aSave` | C | ÇALIŞIYOR | - |
| ozet | 0süresi geçmiş kontrol | `button[data-view="sureler"]` | C | ÇALIŞIYOR | - |
| ozet | İşlemi yaptım | `button[data-do-action="mx1zywzsjt6c7"]` | C | ÇALIŞIYOR | - |
| ozet / #dlg | Kaydet | `#aSave` | C | ÇALIŞIYOR | - |
| takvim | ‹ | `#prevM` | C | ÇALIŞIYOR | - |
| takvim | › | `#nextM` | C | ÇALIŞIYOR | - |
| takvim | Bugün | `#todayM` | C | ÇALIŞIYOR | - |
| takvim | 26 | `div[data-day="2026-10-26"]` | C | ÇALIŞIYOR | - |
| takvim | 27 | `div[data-day="2026-10-27"]` | C | ÇALIŞIYOR | - |
| takvim | 28 | `div[data-day="2026-10-28"]` | C | ÇALIŞIYOR | - |
| takvim | 29 | `div[data-day="2026-10-29"]` | C | ÇALIŞIYOR | - |
| takvim | 30 | `div[data-day="2026-10-30"]` | C | ÇALIŞIYOR | - |
| takvim | 31 | `div[data-day="2026-10-31"]` | C | ÇALIŞIYOR | - |
| takvim | 1 | `div[data-day="2026-11-01"]` | C | ÇALIŞIYOR | - |
| takvim | 2 | `div[data-day="2026-11-02"]` | C | ÇALIŞIYOR | - |
| takvim | 3 | `div[data-day="2026-11-03"]` | C | ÇALIŞIYOR | - |
| takvim | 4 | `div[data-day="2026-11-04"]` | C | ÇALIŞIYOR | - |
| takvim | 5 | `div[data-day="2026-11-05"]` | C | ÇALIŞIYOR | - |
| takvim | 6 | `div[data-day="2026-11-06"]` | C | ÇALIŞIYOR | - |
| takvim | 7 | `div[data-day="2026-11-07"]` | C | ÇALIŞIYOR | - |
| takvim | 8 | `div[data-day="2026-11-08"]` | C | ÇALIŞIYOR | - |
| takvim | 9 | `div[data-day="2026-11-09"]` | C | ÇALIŞIYOR | - |
| takvim | 10 | `div[data-day="2026-11-10"]` | C | ÇALIŞIYOR | - |
| takvim | 11 | `div[data-day="2026-11-11"]` | C | ÇALIŞIYOR | - |
| takvim | 12 | `div[data-day="2026-11-12"]` | C | ÇALIŞIYOR | - |
| takvim | 13 | `div[data-day="2026-11-13"]` | C | ÇALIŞIYOR | - |
| takvim | 14 | `div[data-day="2026-11-14"]` | C | ÇALIŞIYOR | - |
| takvim | 15 | `div[data-day="2026-11-15"]` | C | ÇALIŞIYOR | - |
| takvim | 16 | `div[data-day="2026-11-16"]` | C | ÇALIŞIYOR | - |
| takvim | 17 | `div[data-day="2026-11-17"]` | C | ÇALIŞIYOR | - |
| takvim | 18 | `div[data-day="2026-11-18"]` | C | ÇALIŞIYOR | - |
| takvim | 19 | `div[data-day="2026-11-19"]` | C | ÇALIŞIYOR | - |
| takvim | 20 | `div[data-day="2026-11-20"]` | C | ÇALIŞIYOR | - |
| takvim | 21 | `div[data-day="2026-11-21"]` | C | ÇALIŞIYOR | - |
| takvim | 22 | `div[data-day="2026-11-22"]` | C | ÇALIŞIYOR | - |
| takvim | 23 | `div[data-day="2026-11-23"]` | C | ÇALIŞIYOR | - |
| takvim | 24 | `div[data-day="2026-11-24"]` | C | ÇALIŞIYOR | - |
| takvim | 25 | `div[data-day="2026-11-25"]` | C | ÇALIŞIYOR | - |
| takvim | 26 | `div[data-day="2026-11-26"]` | C | ÇALIŞIYOR | - |
| takvim | 27 | `div[data-day="2026-11-27"]` | C | ÇALIŞIYOR | - |
| takvim | 28İstinaf başvurusu | `div[data-day="2026-11-28"]` | C | ÇALIŞIYOR | - |
| takvim | 2910:30 Örnek 3. Asliye Hukuk Mahkemesi | `div[data-day="2026-11-29"]` | C | ÇALIŞIYOR | - |
| takvim | 30 | `div[data-day="2026-11-30"]` | C | ÇALIŞIYOR | - |
| takvim | 109:40 Örnek 7. Asliye Ceza Mahkemesi10:00 Örnek 2. İş Mahkemesi | `div[data-day="2026-12-01"]` | C | ÇALIŞIYOR | - |
| takvim | 2 | `div[data-day="2026-12-02"]` | C | ÇALIŞIYOR | - |
| takvim | 3 | `div[data-day="2026-12-03"]` | C | ÇALIŞIYOR | - |
| takvim | 4Bilirkişi raporuna itiraz | `div[data-day="2026-12-04"]` | C | ÇALIŞIYOR | - |
| takvim | 5 | `div[data-day="2026-12-05"]` | C | ÇALIŞIYOR | - |
| takvim | 6 | `div[data-day="2026-12-06"]` | C | ÇALIŞIYOR | - |
| davalar | Örnek 3. Asliye Hukuk Mahkemesi E. 2025/101 · HUKUK Sonraki: 29 Kas Pa | `div[data-case="örnek 3. asliye hukuk mahkemesi\|2025/101"]` | C | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | C | ÇALIŞIYOR | - |
| davalar | Örnek 7. Asliye Ceza Mahkemesi E. 2026/55 · CEZA Sonraki: 1 Ara Sal 09 | `div[data-case="örnek 7. asliye ceza mahkemesi\|2026/55"]` | C | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | C | ÇALIŞIYOR | - |
| davalar | Örnek 2. İş Mahkemesi E. 2026/12 · HUKUK Sonraki: 1 Ara Sal 10:00 Ön i | `div[data-case="örnek 2. iş mahkemesi\|2026/12"]` | C | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | C | ÇALIŞIYOR | - |
| davalar | Örnek 1. Sulh Hukuk Mahkemesi E. 2026/9 · HUKUK Sonraki: 11 Ara Cum 14 | `div[data-case="örnek 1. sulh hukuk mahkemesi\|2026/9"]` | C | ÇALIŞIYOR | - |
| davalar / #dlg | Esas noyu kopyala | `button[data-bridge-copy=""]` | C | ÇALIŞIYOR | - |
| muvekkiller | + Yeni müvekkil | `#clientAddBtn` | C | ÇALIŞIYOR | - |
| muvekkiller / #dlg | Kaydet | `#clSave` | C | ÇALIŞIYOR | - |
| notlar | + Yeni not (.md) | `#noteAddBtn` | C | ÇALIŞIYOR | - |
| notlar / #dlg | Kaydet | `#nSave` | C | ÇALIŞIYOR | - |
| notlar | 🎙️ Sesli Not | `#noteVoiceBtn` | C | ÇALIŞIYOR | - |
| notlar / #dlg | Sesi Kaydet | `#vnSaveAudio` | C | ÇALIŞIYOR | - |
| notlar | Düzenle | `button[data-note-edit="not_mx2019lxghwgy"]` | C | ÇALIŞIYOR | - |
| notlar / #dlg | Kaydet | `#nSave` | C | ÇALIŞIYOR | - |
| notlar | .md İndir | `button[data-note-export="not_mx2019lxghwgy"]` | C | ÇALIŞIYOR | - |
| sureler | Süreyi ajandaya ekle | `#sAdd` | C | ÇALIŞIYOR | - |
| sureler / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| sureler | Geçmiş (1) ▾ | `summary` | C | ÇALIŞIYOR | - |
| sureler | İşlemi yaptım | `button[data-do-action="mx201glzam5kz"]` | C | ÇALIŞIYOR | - |
| sureler / #dlg | Kaydet | `#aSave` | C | ÇALIŞIYOR | - |
| sureler | Geçmiş (0) ▾ | `summary` | C | ÇALIŞIYOR | - |
| sureler | Bu hafta (1) ▾ | `summary` | C | ÇALIŞIYOR | - |
| sureler | İşlemi yaptım | `button[data-do-action="mx201glziol0s"]` | C | ÇALIŞIYOR | - |
| sureler / #dlg | Kaydet | `#aSave` | C | ÇALIŞIYOR | - |
| veri | İçe aktarma raporu ▸ | `summary` | C | ÇALIŞIYOR | - |
| veri | İçe aktarma raporu ▾ | `summary` | C | ÇALIŞIYOR | - |
| veri | Atlanan satırlar (1) | `summary` | C | ÇALIŞIYOR | - |
| veri | Dizin raporu ▸ | `summary` | C | ÇALIŞIYOR | - |
| veri | Dizin raporu ▾ | `summary` | C | ÇALIŞIYOR | - |
| veri | Yedek indir (JSON) | `#expJson` | C | ÇALIŞIYOR | - |
| veri | Telefona aktar (ICS) | `#expIcs` | C | ÇALIŞIYOR | - |
| veri | CSV indir | `#expCsv` | C | ÇALIŞIYOR | - |
| veri | Son içe aktarmayı geri al | `#undoImport` | C | ÇALIŞIYOR | - |
| veri | Tüm veriyi sil | `#wipe` | C | ÇALIŞIYOR | - |
| veri | Senkron günlüğü ▸ | `summary` | C | ÇALIŞIYOR | - |
| veri | Senkron günlüğü ▾ | `summary` | C | ÇALIŞIYOR | - |
| veri | Ekibi Kişiler'den seç | `#pickTeamBtn` | C | ÇALIŞIYOR | - |
| veri / #dlg | Tamam | `#cpClose` | C | ÇALIŞIYOR | - |
| veri | Kaydet | `#portalSave` | C | ÇALIŞIYOR | - |
| veri | Örnek veri yükle | `#demo` | C | ÇALIŞIYOR | - |
| botlar | Durumu Yenile | `#botRefreshBtn` | C | ÇALIŞIYOR | - |
| botlar | Şimdi Çalıştır | `button[data-bot="ajanda_botu"]` | C | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| botlar | Duraklat | `button[data-bot="ajanda_botu"]` | C | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| botlar | Devam Et | `button[data-bot="ajanda_botu"]` | C | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| botlar | Şimdi Çalıştır | `button[data-bot="ses_notu_botu"]` | C | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| botlar | Duraklat | `button[data-bot="ses_notu_botu"]` | C | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| botlar | Devam Et | `button[data-bot="ses_notu_botu"]` | C | ÇALIŞIYOR | - |
| botlar / #dlg | Tamam | `button[data-close=""]` | C | ÇALIŞIYOR | - |
| paylaşım / #shareDlg | Süre oluştur | `#shCreate` | C | ÇALIŞIYOR | - |
| paylaşım / #shareDlg / #shareDlg | Süre oluştur | `#shCreate` | C | ÇALIŞIYOR | - |

## BOZUK ayrıntıları

Yok.
