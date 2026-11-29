# “Ajanda verisi” klasörü — dosya envanteri

Bu belge yalnızca depodaki koddaki gerçek davranışı kaydeder; her satırda kanıt olarak `dosya:satır` verilmiştir.
Klasör, uygulamanın `S.settings.folderUri` ile bağladığı yerel klasördür; telefonda Drive ile eşitlenir (`index.html:282`).

| Dosya / kalıp | Kim yazar | Kim okur | Ad / kalıp | Üzerine mi, yeni mi | Ne zaman silinir | Kanıt (dosya:satır) |
|---|---|---|---|---|---|---|
| `dava-taraflari*.csv` | PC/Drive tarafı (uygulama yazmaz) | Uygulama | En yeni eşleşen dosya | Üzerine yazılır (tek kopya; eskisi kalabilir) | Uygulama silmez | `index.html:3314`, `index.html:4250`, `index.html:4262-4268` |
| `otomatik-sureler*.json` | PC ajanda botu | Uygulama | En yeni eşleşen dosya | Üzerine yazılır (atomik) | Uygulama silmez | `bot/ajanda_botu.py:37`, `bot/ajanda_botu.py:452`, `index.html:2123`, `index.html:4607` |
| `dava-ajandasi-yedek.json` | Uygulama (günlük/otomatik yedek) | Uygulama + MCP | Sabit ad; elle dışa aktarma `dava-ajandasi-yedek-<tarih>.json` | Üzerine yazılır; kayıt sayısı %10'dan fazla düşerse korunur | Silinmez | `index.html:3315`, `index.html:4302`, `index.html:4310`, `index.html:4319`, `index.html:5181`, `mcp/ajanda_mcp.mjs:52` |
| `komut-*.json` | MCP `komut_gonder` + ses botu | Uygulama | `komut-<ts>-<id>.json`, `komut-ses-<stem>.json` | Her komut için yeni dosya | Uygulama hatasız uygulayınca siler | `mcp/ajanda_mcp.mjs:259`, `mcp/ajanda_mcp.mjs:266`, `bot/ses_notu_botu.py:252`, `bot/ses_notu_botu.py:278`, `index.html:1691`, `index.html:1709-1710` |
| `bot-istek-*.json` | Uygulama + MCP `bot_kontrol` | Bot gözetmeni | `bot-istek-<ts>-<id>.json` | Her istek için yeni dosya | Gözetmen işleyince (bozuksa bile) siler | `index.html:5285`, `index.html:5289`, `mcp/ajanda_mcp.mjs:280`, `mcp/ajanda_mcp.mjs:282`, `bot/bot_gozetmeni.py:62`, `bot/bot_gozetmeni.py:561`, `bot/bot_gozetmeni.py:546,555` |
| `bot-durum.json` | Bot gözetmeni | Uygulama + MCP | Sabit ad | Üzerine yazılır (atomik) | Silinmez | `bot/bot_gozetmeni.py:61`, `bot/bot_gozetmeni.py:350`, `index.html:5272`, `mcp/ajanda_mcp.mjs:61` |
| `ajanda-indeks.json` | `bot/indeks_olustur.py` | MCP (Katman 1/2) | Sabit ad | Üzerine yazılır (atomik) | Silinmez | `bot/indeks_olustur.py:34`, `bot/indeks_olustur.py:598`, `mcp/ajanda_mcp.mjs:59` |
| `gunluk-is-listesi.json` | `bot/indeks_olustur.py` | MCP (Katman 1) | Sabit ad | Üzerine yazılır (atomik) | Silinmez | `bot/indeks_olustur.py:35`, `bot/indeks_olustur.py:599`, `mcp/ajanda_mcp.mjs:60`, `mcp/ajanda_mcp.mjs:127-129` |
| `gunluk-is-listesi.md` | `bot/indeks_olustur.py` | İnsan (okunabilir özet) | Sabit ad | Üzerine yazılır (atomik) | Silinmez | `bot/indeks_olustur.py:36`, `bot/indeks_olustur.py:600` |
| `indeks-durum.json` | `bot/indeks_olustur.py` | Yalnızca aynı betik (artımlı kontrol) | Sabit ad; SHA-256 + mtime + boyut manifesti | Üzerine yazılır (atomik) | Silinmez | `bot/indeks_olustur.py:37`, `bot/indeks_olustur.py:188-195`, `bot/indeks_olustur.py:601` |
| `not-*.md` | Uygulama + ses botu | Uygulama + `bot/indeks_olustur.py` + MCP (Katman 3) | `not-<id>.md` (YAML başlığı + `- [ ]` görevler) | Not başına dosya; `updatedAt` yeniyse üzerine güncellenir | Klasörden silinmez; uygulama içinde `archived=true` olur | `index.html:1315`, `index.html:1379`, `index.html:1387`, `index.html:1400`, `index.html:1308`, `bot/indeks_olustur.py:202`, `bot/ses_notu_botu.py:226,248`, `mcp/ajanda_mcp.mjs:223-234` |
| `evrak-*.md` / `evrak-*.txt` | PC/Drive tarafı (uygulama yazmaz) | Uygulama (önbellek) + MCP `evrak_veya_not_oku` (Katman 3) | `evrak-<ad>.md` / `.txt`; YAML başlığında `caseKey` veya `esasNo` zorunlu | Dosya başına kayıt; içerik değişirse önbellek üzerine güncellenir | Uygulama silmez; eşleşmeyen dosya hiçbir davaya bağlanmaz | `index.html:1846`, `index.html:1847`, `index.html:1882`, `index.html:1889`, `mcp/ajanda_mcp.mjs:386` |
| `ses-*.{m4a,ogg,mp3,wav,webm,opus}` | Uygulama (mikrofon/paylaşım) | Ses botu | `ses-<ts>-<id>.<ext>` | Her kayıt için yeni dosya | Başarıyla işlenince `islenen-sesler/` altına **taşınır**; hata halinde kalır | `index.html:4935`, `index.html:4954`, `index.html:2262-2271`, `bot/ses_notu_botu.py:29`, `bot/ses_notu_botu.py:205-207`, `bot/ses_notu_botu.py:233-236,283` |
| `ses-*.meta.json` | Uygulama | Ses botu | `<ses adı>.meta.json` | Ses dosyasıyla birlikte yeni | Sesle birlikte `islenen-sesler/` altına taşınır | `index.html:4936`, `index.html:4958`, `bot/ses_notu_botu.py:215-219`, `bot/ses_notu_botu.py:284-285` |
| `islenen-sesler/` (alt klasör) | Ses botu | İnsan / denetim | Sabit alt klasör adı | İşlenen ses + meta buraya kopyalanmaz, taşınır | Uygulama silmez | `bot/ses_notu_botu.py:30`, `bot/ses_notu_botu.py:280-285`, `bot/tests/test_ses_notu_botu.py:45-48` |
| `ajanda-paket` | YZ sohbeti (paylaşılan metin) | Uygulama | Metin içindeki `ajanda-paket` kodu bloğu ya da `{...}` JSON | Dosyaya yazılmaz; bellekte `applyCommandBatch()` ile uygulanır | Diskte silinecek bir dosya yok | `index.html:1671-1683`, `index.html:1655-1669`, `index.html:2248` |

Not: `evrak-*.txt` dosyaları UTF-8 olmalıdır; `DocumentFolderPlugin.readFile` metni UTF-8 olarak okur
(`android/app/src/main/java/com/davaajandasi/app/DocumentFolderPlugin.java:66-79`). Türkçe karakter bozulması için `.md` kullanın.

Not: Kodda `Notlar/` gibi ayrı bir alt klasör kullanımı yoktur; tek alt klasör `islenen-sesler/`'dir
(`bot/ses_notu_botu.py:30,280-285`). `bot/durum/taraf-onbellek.json` bu klasörde değil, `bot/durum/` altındadır
(`bot/README.md:61`).

29.11.2026 kullanıcı kararı: `bot-durum.json` kalır, `bot-istek-*.json` işlenince silinir. Diğer dosyaların (komut, indeks, not, ses) yeri için karar bekleniyor.
