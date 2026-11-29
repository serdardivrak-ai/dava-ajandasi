// Paket D testleri (BEKLİYOR: D uygulanmadan önce fixture + sınıflandırma mantığı).
// Çalıştırma: node tests/dejure-davalar-testi.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const fix = JSON.parse(readFileSync(join(kok, 'tests/fixtures/otomatik-sureler-taraflar.ornek.json'), 'utf8'));

const ARSIV_DURUMLARI = ['karara çıkmış', 'kapalı', 'arşivde'];
function isArchiveStatus(s) {
  const t = String(s || '').trim().toLocaleLowerCase('tr-TR');
  return ARSIV_DURUMLARI.some(a => t.startsWith(a));
}

let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

// Fixture yapısı
kontrol('Fixture: taraflar dizisi var', Array.isArray(fix.taraflar) && fix.taraflar.length >= 10, `sayı=${fix.taraflar?.length}`);
kontrol('Fixture: her tarafta mahkeme+esasNo', fix.taraflar.every(t => t.mahkeme && t.esasNo));
kontrol('Fixture: her durum türünden en az bir örnek',
  new Set(fix.taraflar.map(t => isArchiveStatus(t.uyapDurumu) ? 'arsiv' : 'aktif')).size === 2);

// Sınıflandırma sayıları
const aktif = fix.taraflar.filter(t => !isArchiveStatus(t.uyapDurumu));
const arsiv = fix.taraflar.filter(t => isArchiveStatus(t.uyapDurumu));
console.log(`Beklenen (otomatik kural): aktif=${aktif.length}, arşiv=${arsiv.length}`);

// Durum çeşitliliği: arşiv durumlarının üçü de var
const arsivDurumlar = new Set(fix.taraflar.filter(t => isArchiveStatus(t.uyapDurumu)).map(t => String(t.uyapDurumu).trim().toLocaleLowerCase('tr-TR').split(' ')[0]));
kontrol('Fixture: üç arşiv durumu da var (karara çıkmış/kapalı/arşivde)',
  ['karara', 'kapalı', 'arşivde'].every(d => [...arsivDurumlar].some(x => x.startsWith(d.slice(0, 4)))));

// Boş uyapDurumu aktif sayılır
kontrol('Fixture: boş uyapDurumu içeren kayıt var',
  fix.taraflar.some(t => String(t.uyapDurumu || '').trim() === ''));

// tarafDurumu bos örneği var
kontrol('Fixture: tarafDurumu "bos" örneği var',
  fix.taraflar.some(t => t.tarafDurumu === 'bos'));

// eksikSayfa > 0 örneği var
kontrol('Fixture: eksikSayfa > 0 örneği var',
  fix.taraflar.some(t => Number(t.eksikSayfa) > 0));

// Müvekkil adları uydurma (gerçek veri yasağı): "Örnek" ile başlamalı
kontrol('Fixture: müvekkil adları uydurma (Örnek ile başlar)',
  fix.taraflar.flatMap(t => (t.muvekkiller || []).map(m => m.ad)).every(ad => String(ad).startsWith('Örnek')));

console.log(`\nBEKLİYOR: D uygulanmadı (C ve T4 PR'ları main'e birleşmeden index.html'e dokunulmaz).`);
console.log(`Tam D testleri D uygulandıktan sonra bu dosyaya eklenecek.`);
process.exit(hata ? 1 : 0);
