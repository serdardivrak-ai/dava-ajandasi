# Dava Ajandası — Yerel MCP Sunucusu ve CLI

Sıfır harici bağımlılıklı Node.js (`>=18`) stdio MCP sunucusu. Hiçbir harici sunucuya veya internete bağlanmaz; yalnızca belirlediğiniz yerel `AJANDA_VERI_KLASORU` (ör. Drive senkron klasörünüz) üzerinden çalışır.

## Mimari İlkeler (Katmanlı Okuma & Tek Merkezî İndeks)

1. **Tek merkezî indeks (`ajanda-indeks.json`)**: `python3 bot/indeks_olustur.py --veri-klasoru <KLASOR>` komutuyla artımlı olarak güncellenir. Müvekkil kodu, adı, dosyaları, takip durumu ve kart bağlantıları tek dosyadadır.
2. **Otomatik günlük iş listesi (`gunluk-is-listesi.json` & `.md`)**: Süreler, ara kararlar, duruşmalar ve tamamlanmamış `- [ ]` işler hazır liste olarak sunulur (`gunluk_is_listesi` aracı).
3. **Katmanlı okuma**:
   - **Katman 1**: `ajanda_ozet`, `gunluk_is_listesi`, `muvekkil_ozet`, `ajanda_ara` (düşük token, hızlı özet)
   - **Katman 2**: `dava_detay`, `muvekkil_detay`, `acik_sureler`, `not_ara`, `bot_durum`
   - **Katman 3**: `evrak_veya_not_oku` (tam `.md` / evrak metni yalnız hukuki inceleme gerektiğinde okunur)
4. **Güvenli yazma**: `komut_gonder` atomik `komut-*.json` yazar (`sure_ekle` için `bot/motor_kopru.mjs` ile ön hesap yapar); `bot_kontrol` yalnızca beyaz listeli bot ve eylemlere izin verir.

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
AJANDA_VERI_KLASORU="<VERI_KLASORU>" node mcp/ajanda_cli.mjs bot-kontrol ajanda_botu simdi_calistir
```
