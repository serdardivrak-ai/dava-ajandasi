#!/usr/bin/env node
/**
 * Dava Ajandası — Yerel Komut Satırı Arayüzü (CLI).
 * Aynı `handleToolCall` motorunu kullanarak merkezî indeksi, günlük iş listesini
 * ve komut kuyruğunu doğrudan terminalden sorgulayıp yönetir.
 *
 * Kullanım:
 *   node mcp/ajanda_cli.mjs ozet
 *   node mcp/ajanda_cli.mjs is-listesi
 *   node mcp/ajanda_cli.mjs muvekkil [sorgu]
 *   node mcp/ajanda_cli.mjs ara <sorgu>
 *   node mcp/ajanda_cli.mjs dava <esasNo>
 *   node mcp/ajanda_cli.mjs sureler
 *   node mcp/ajanda_cli.mjs arsiv "<sorgu>"
 *   node mcp/ajanda_cli.mjs kimlik "<ad>" [--tam]
 *   node mcp/ajanda_cli.mjs kimlik --mkod <mkod> [--tam]
 *   node mcp/ajanda_cli.mjs bot-durum
 *   node mcp/ajanda_cli.mjs bot-kontrol <bot> <eylem>
 *   node mcp/ajanda_cli.mjs komut <islem> '<jsonVeri>'
 */
import { handleToolCall } from './ajanda_mcp.mjs';

const [, , cmd = 'ozet', ...rest] = process.argv;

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
    const tamGoster = rest.includes('--tam');
    const mkodIndex = rest.indexOf('--mkod');
    const args = { tamGoster };
    if (mkodIndex >= 0) {
      args.mkod = rest[mkodIndex + 1] || '';
      args.ad = rest.filter((x, i) => i !== mkodIndex && i !== mkodIndex + 1 && x !== '--tam').join(' ');
    } else {
      args.ad = rest.filter((x) => x !== '--tam').join(' ');
    }
    res = handleToolCall('muvekkil_kimlik', args);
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
