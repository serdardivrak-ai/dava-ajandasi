// Paket E1b testleri (BEKLİYOR: D + E1a birleşmeden index.html'e dokunulmaz).
// Çalıştırma: node tests/e1b-muvekkil-kimlik-testi.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const csv = readFileSync(join(kok, 'tests/fixtures/dava-taraflari-kimlik.ornek.csv'), 'utf8');

// minimal CSV parse (comma, quotes)
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i+1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i+1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

const rows = parseCSV(csv);
const h = rows[0].map(s => s.trim());
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

kontrol('CSV: başlık satırı var', rows.length >= 2);
const zorunlu = ['Mahkeme', 'Esas No', 'Müvekkil', 'Aktif', 'Mkod', 'Müvekkil Tür', 'Müvekkil TCKN', 'Müvekkil VKN', 'Vergi Dairesi', 'Vekâletname', 'Kimlik Durumu'];
for (const k of zorunlu) kontrol(`CSV: "${k}" sütunu var`, h.includes(k));

// TCKN 11 hane kontrolü (uydurma)
const idxTckn = h.indexOf('Müvekkil TCKN');
const tcknler = rows.slice(1).map(r => r[idxTckn].trim()).filter(Boolean);
kontrol('CSV: TCKN değerleri 11 hane', tcknler.every(t => /^\d{11}$/.test(t)));

// VKN 10 hane
const idxVkn = h.indexOf('Müvekkil VKN');
const vkns = rows.slice(1).map(r => r[idxVkn].trim()).filter(Boolean);
kontrol('CSV: VKN değerleri 10 hane', vkns.every(v => /^\d{10}$/.test(v)));

// Aktif Evet/Hayır
const idxAktif = h.indexOf('Aktif');
kontrol('CSV: Aktif sütunu Evet/Hayır', rows.slice(1).every(r => r[idxAktif].trim() === 'Evet' || r[idxAktif].trim() === 'Hayır'));

// Müvekkil Tür Kişi/Kurum
const idxTur = h.indexOf('Müvekkil Tür');
kontrol('CSV: Tür Kişi/Kurum', rows.slice(1).every(r => r[idxTur].trim() === 'Kişi' || r[idxTur].trim() === 'Kurum'));

// Gizlilik: TCKN/VKN uydurma değerler e-posta taslağına girmemeli (simülasyon)
const ornekTckn = tcknler[0];
const taslakMetni = 'Sayın müvekkil, esas no 2026/201 hakkında bilgi.';
kontrol('Gizlilik simülasyonu: taslakta TCKN yok', !taslakMetni.includes(ornekTckn));

console.log(`\nBEKLİYOR: E1b uygulanmadı (D + E1a (AJAN-8) birleşmeden index.html'e dokunulmaz).`);
console.log(`Tam E1b testleri (maskeleme, rehbere işleme, geri al, izin reddi) uygulandıktan sonra eklenecek.`);
process.exit(hata ? 1 : 0);
