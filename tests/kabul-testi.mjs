// Kabul testi: uydurma veriyle uygulamanın içe aktarma davranışını doğrular.
// Çalıştırma: npm test
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const oku = f => readFileSync(join(kok, 'tests/fixtures', f), 'utf8');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);

const s = await sayfa.evaluate(([a, b]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0; for (const k in A.S.cases) delete A.S.cases[k];
  const r1 = A.importRows(A.parseCSV(a));
  const say1 = A.S.items.length;
  const onInc = A.S.items.filter(i => i.type === 'on_inceleme').length;
  const kisisel = A.S.items.some(i => /berber|doğum/i.test(i.title + i.notes));
  const r2 = A.importRows(A.parseCSV(b));
  const durusma = A.S.items.filter(i => i.no === '2026/5' && i.type === 'durusma');
  return { r1, say1, onInc, kisisel, say2: A.S.items.length, durusma: durusma.map(i => i.date + ' ' + i.time) };
}, [oku('ornek-takvim.csv'), oku('ornek-takvim-saat-degisti.csv')]);

kontrol('3 "Ön İnceleme" kaydının hepsi içe alındı', s.onInc === 3, `bulunan: ${s.onInc}`);
kontrol('İki takvimdeki aynı duruşma tek kayıt', s.r1.dup >= 1, `çift ayıklanan: ${s.r1.dup}`);
kontrol('Kişisel satırlar ajandaya girmedi', !s.kisisel);
kontrol('Saat değişince kayıt sayısı artmadı', s.say2 === s.say1, `önce ${s.say1}, sonra ${s.say2}`);
kontrol('Duruşma saati 11:30 olarak güncellendi', s.durusma.length === 1 && s.durusma[0] === '2026-12-10 11:30', JSON.stringify(s.durusma));

await tarayici.close();
console.log(hata ? `\n${hata} kontrol kaldı.` : '\nTüm kontroller geçti.');
process.exit(hata ? 1 : 0);
