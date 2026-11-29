# Dava Ajandası — Yerel MCP Sunucusu ve CLI

Sıfır harici bağımlılıklı Node.js (`>=18`) stdio MCP sunucusu. Hiçbir harici sunucuya veya internete bağlanmaz; yalnızca belirlediğiniz yerel `AJANDA_VERI_KLASORU` (ör. Drive senkron klasörünüz) üzerinden çalışır.

## Mimari İlkeler (Katmanlı Okuma & Tek Merkezî İndeks)

1. **Tek merkezî indeks (`ajanda-indeks.json`)**: `python3 bot/indeks_olustur.py --veri-klasoru <KLASOR>` komutuyla artımlı olarak güncellenir. Müvekkil kodu, adı, dosyaları, takip durumu ve kart bağlantıları tek dosyadadır.
2. **Otomatik günlük iş listesi (`gunluk-is-listesi.json` & `.md`)**: Süreler, ara kararlar, duruşmalar ve tamamlanmamış `- [ ]` işler hazır liste olarak sunulur (`gunluk_is_listesi` aracı).
3. **Katmanlı okuma**:
   - **Katman 1**: `ajanda_ozet`, `gunluk_is_listesi`, `muvekkil_ozet`, `ajanda_ara` (düşük token, hızlı özet — yalnızca aktif dosyalar)
   - **Katman 2**: `dava_detay`, `muvekkil_detay`, `acik_sureler`, `not_ara`, `bot_durum` (yalnızca aktif dosyalar)
   - **Katman 3**: `evrak_veya_not_oku` (tam `.md` / evrak metni yalnız hukuki inceleme gerektiğinde okunur)
   - **Arşiv**: `arsiv_ara({sorgu})` yalnızca çağrıldığında aynı indeks dosyasındaki `arsiv` bölümünü okur; sonuçlar "Arşiv" etiketlidir. Varsayılan araçlar arşiv kaydı döndürmez.
   - **Kimlik**: `muvekkil_kimlik({ad|mkod})` kimlik alanlarını, kaynak dosyayı ve `kimlik_durumu` değerini döndürür; TCKN/VKN **her zaman maskeli** gelir.
4. **Güvenli yazma**: `komut_gonder` atomik `komut-*.json` yazar (`sure_ekle` için `bot/motor_kopru.mjs` ile ön hesap yapar); `bot_kontrol` yalnızca beyaz listeli bot ve eylemlere izin verir.

> **Arşiv varsayılan kapalıdır.** Yeni dosya türü eklenmez: `python3 bot/indeks_olustur.py --veri-klasoru <KLASOR>` yalnızca var olan `ajanda-indeks.json` dosyasını üretir; üst düzey alanlar aktif, tek `"arsiv"` anahtarı arşiv bölümüdür. Aktiflik `bot/aktiflik.py` kuralından (Paket F) gelir; arşiv durumlu dosyada açık süre/ileri duruşma varsa dosya aktif sayılır. Eski sürümden kalmış ayrı arşiv indeks dosyası varsa silinmez; çalıştırma çıktısında "Eski arşiv dosyası artık kullanılmıyor, elle silebilirsiniz" uyarısı gösterilir.

> **MCP kimlik numarasını her zaman maskeli verir.** Tam TCKN/VKN ne indekse ne günlük iş listesine ne de manifest dosyasına yazılır; `muvekkil_kimlik` aracının `tamGoster` gibi bir seçeneği yoktur. Tam numara yalnızca bilgisayarda `node mcp/ajanda_cli.mjs kimlik "<ad>" --tam` ile doğrudan kaynak dosyadan (`dava-ajandasi-yedek.json`, yoksa `dava-taraflari.csv`) okunup terminale yazdırılır; hiçbir dosyaya kaydedilmez ve MCP araç listesinden çağrılamaz.

## Kurulum Örnekleri

`<REPO_YOLU>` ve `<VERI_KLASORU>` yerlerine kendi bilgisayarınızdaki yolları yazın.

### Claude Desktop / Claude Code / Antigravity (`mcpServers`)

```json
{
  "mcpServers": {
    "dava-ajandasi": {
      "command": "node",
      "args": ["<REPO_YOLU>/mcp/ajanda_mcp.mjs"],
      "env": {
        "AJANDA_VERI_KLASORU": "<VERI_KLASORU>"
      }
    }
  }
}
```

### OpenAI Codex CLI (`config.toml`)

```toml
[mcp_servers.dava_ajandasi]
command = "node"
args = ["<REPO_YOLU>/mcp/ajanda_mcp.mjs"]

[mcp_servers.dava_ajandasi.env]
AJANDA_VERI_KLASORU = "<VERI_KLASORU>"
```

## CLI Kullanımı

```bash
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs ozet
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs is-listesi
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs muvekkil "Örnek"
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs arsiv "2026/101"
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs kimlik "Örnek Müvekkil"
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs kimlik --mkod M001 --tam
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs bot-kontrol ajanda_botu simdi_calistir
```
