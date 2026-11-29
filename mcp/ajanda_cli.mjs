#!/usr/bin/env node
/**
 * Dava Ajandası — Yerel Komut Satırı Arayüzü (CLI).
 * Aynı `handleToolCall` motorunu kullanarak merkezî indeksi, günlük iş listesini
 * ve komut kuyruğunu doğrudan terminalden sorgulayıp yönetir.
 * Kimlik `--tam` yolu MOTOR/Araç listesinden geçmez: tam numarayı yalnızca
 * yerel kaynak dosyadan okur ve sadece terminale yazar; hiçbir dosyaya yazmaz.
 *
 * Kullanım:
 *   node mcp/ajanda_cli.mjs ozet
 *   node mcp/ajanda_cli.mjs is-listesi
 *   node mcp/ajanda_cli.mjs muvekkil [sorgu]
 *   node mcp/ajanda_cli.mjs ara <sorgu>
 *   node mcp/ajanda_cli.mjs dava <esasNo>
 *   node mcp/ajanda_cli.mjs sureler
 *   node mcp/ajanda_cli.mjs arsiv "<sorgu>"
 *   node mcp/ajanda_cli.mjs kimlik "<ad>"
 *   node mcp/ajanda_cli.mjs kimlik "<ad>" --tam
 *   node mcp/ajanda_cli.mjs kimlik --mkod <mkod> [--tam]
 *   node mcp/ajanda_cli.mjs bot-durum
 *   node mcp/ajanda_cli.mjs bot-kontrol <bot> <eylem>
 *   node mcp/ajanda_cli.mjs komut <islem> '<jsonVeri>'
 */
import fs from 'node:fs';
import path from 'node:path';
import { handleToolCall } from './ajanda_mcp.mjs';

const [, , cmd = 'ozet', ...rest] = process.argv;

function veriKlasoru() {
  return path.resolve(process.env.AJANDA_VERI_KLASORU || process.cwd());
}

function normAd(s) {
  return String(s ?? '').normalize('NFC').toLocaleLowerCase('tr').replace(/[^0-9a-zçğıöşü]+/g, '');
}

function okuJson(yol) {
  try {
    return JSON.parse(fs.readFileSync(yol, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

function csvSatiri(satir) {
  const hucreler = [];
  let deger = '';
  let tirnak = false;
  for (let i = 0; i < satir.length; i++) {
    const ch = satir[i];
    if (ch === '"') {
      if (tirnak && satir[i + 1] === '"') {
        deger += '"';
        i++;
      } else {
        tirnak = !tirnak;
      }
    } else if (ch === ',' && !tirnak) {
      hucreler.push(deger.trim());
      deger = '';
    } else {
      deger += ch;
    }
  }
  hucreler.push(deger.trim());
  return hucreler;
}

/** Tam kimliği yalnız yerel kaynak dosyalardan okur; indeksi ve handleToolCall'ı kullanmaz. */
function kimlikTamYerel({ ad = '', mkod = '' }) {
  const dir = veriKlasoru();
  const yedek = okuJson(path.join(dir, 'dava-ajandasi-yedek.json'));
  const clients = yedek && typeof yedek.clients === 'object' ? yedek.clients : {};
  const eslesen = Object.values(clients).find((c) => c && (
    (ad && normAd(c.ad).includes(normAd(ad)))
    || (mkod && [c.mkod, c.Mkod, c.kod].some((k) => k && String(k).trim() === mkod.trim()))
  ));
  if (eslesen) {
    const al = (...adlar) => {
      for (const aday of adlar) {
        if (eslesen[aday]) return String(eslesen[aday]);
      }
      return '';
    };
    return {
      kaynak: 'dava-ajandasi-yedek.json',
      ad: eslesen.ad || '',
      mkod: String(eslesen.mkod || eslesen.Mkod || eslesen.kod || ''),
      tur: al('tur', 'mukellefTuru', 'müvekkilTuru'),
      tckn: al('tckn', 'TCKN', 'müvekkilTCKN'),
      vkn: al('vkn', 'VKN', 'müvekkilVKN'),
      vergiDairesi: al('vergiDairesi', 'vergi_dairesi'),
      kimlikDurumu: al('kimlikDurumu', 'kimlik_durumu', 'identityStatus') || 'Doğrulanmadı',
      not: 'Yalnız bu terminalde gösterilir; dosyaya veya günlüğe yazılmaz.',
    };
  }

  const csvYolu = path.join(dir, 'dava-taraflari.csv');
  if (!fs.existsSync(csvYolu)) {
    return { hata: 'Tam numara bulunamadı: kaynak dosyada müvekkil yok.' };
  }
  const satirlar = fs.readFileSync(csvYolu, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  if (satirlar.length < 2) return { hata: 'Tam numara bulunamadı: kimlik sütunları yok.' };
  const basliklar = csvSatiri(satirlar[0]);
  const kolon = (adlar) => basliklar.findIndex((baslik) => adlar.includes(baslik.trim()));
  const adIdx = kolon(['Müvekkil']);
  const mkodIdx = kolon(['Mkod', 'MKod']);
  const tcknIdx = kolon(['Müvekkil TCKN', 'Muvekkil TCKN']);
  const vknIdx = kolon(['Müvekkil VKN', 'Muvekkil VKN']);
  const turIdx = kolon(['Müvekkil Tür', 'Muvekkil Tur']);
  const vergiIdx = kolon(['Vergi Dairesi']);
  const durumIdx = kolon(['Kimlik Durumu']);
  const deger = (hucreler, idx) => (idx >= 0 ? String(hucreler[idx] || '').trim() : '');

  for (const satir of satirlar.slice(1)) {
    const hucreler = csvSatiri(satir);
    const adlar = deger(hucreler, adIdx).split(' ; ').map((x) => x.trim()).filter(Boolean);
    const satirMkod = deger(hucreler, mkodIdx);
    const eslesdi = (ad && adlar.some((x) => normAd(x).includes(normAd(ad))))
      || (mkod && satirMkod === mkod.trim());
    if (!eslesdi) continue;
    return {
      kaynak: 'dava-taraflari.csv',
      ad: adlar.join(' ; '),
      mkod: satirMkod,
      tur: deger(hucreler, turIdx),
      tckn: deger(hucreler, tcknIdx),
      vkn: deger(hucreler, vknIdx),
      vergiDairesi: deger(hucreler, vergiIdx),
      kimlikDurumu: deger(hucreler, durumIdx) || 'Doğrulanmadı',
      not: 'Yalnız bu terminalde gösterilir; dosyaya veya günlüğe yazılmaz.',
    };
  }
  return { hata: 'Tam numara bulunamadı: kaynak dosyada eşleşen müvekkil yok.' };
}

function kimlikArgs() {
  const mkodIndex = rest.indexOf('--mkod');
  const mkod = mkodIndex >= 0 ? (rest[mkodIndex + 1] || '') : '';
  const ad = rest.filter((x, i) => x !== '--tam' && i !== mkodIndex && i !== mkodIndex + 1).join(' ').trim();
  return { ad, mkod };
}

function run() {
  let res;
  if (cmd === 'ozet') res = handleToolCall('ajanda_ozet', {});
  else if (cmd === 'is-listesi') res = handleToolCall('gunluk_is_listesi', {});
  else if (cmd === 'muvekkil') res = handleToolCall('muvekkil_ozet', { sorgu: rest.join(' ') });
  else if (cmd === 'ara') res = handleToolCall('ajanda_ara', { sorgu: rest.join(' ') });
  else if (cmd === 'dava') res = handleToolCall('dava_detay', { esasNo: rest[0] || '' });
  else if (cmd === 'sureler') res = handleToolCall('acik_sureler', {});
  else if (cmd === 'arsiv') res = handleToolCall('arsiv_ara', { sorgu: rest.join(' ') });
  else if (cmd === 'kimlik') {
    const { ad, mkod } = kimlikArgs();
    // --tam yolu ayrı yerel fonksiyon; MCP aracına tam numara isteği hiç gönderilmez.
    res = rest.includes('--tam') ? kimlikTamYerel({ ad, mkod }) : handleToolCall('muvekkil_kimlik', { ad, mkod });
  }
  else if (cmd === 'not-oku') res = handleToolCall('evrak_veya_not_oku', { noteId: rest[0] || '', dosyaAdi: rest[0] || '' });
  else if (cmd === 'bot-durum') res = handleToolCall('bot_durum', {});
  else if (cmd === 'bot-kontrol') res = handleToolCall('bot_kontrol', { bot: rest[0] || '', eylem: rest[1] || '' });
  else if (cmd === 'komut') {
    const islem = rest[0] || '';
    const veri = rest[1] ? JSON.parse(rest[1]) : {};
    res = handleToolCall('komut_gonder', { islem, veri });
  } else {
    console.error(`Bilinmeyen komut: ${cmd}`);
    process.exit(1);
  }
  console.log(JSON.stringify(res, null, 2));
  if (res && res.hata) process.exit(1);
}

run();
