// Mükerrer müvekkil kartları — tüzel kişi unvan varyasyonları (De Jure + Gmail).
// Yalnızca uydurma adlar ve izinli sahte kimlik numaraları kullanılır.
// Çalıştırma: node tests/mukerrer-muvekkil-testi.mjs
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
sayfa.on('pageerror', e => console.log('  [sayfa hatası] ' + e.message));
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);

const sifirla = () => sayfa.evaluate(() => {
  const S = window.__ajanda.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null; S.schemaVersion = 6;
});

// ---------- 1) Unvan eşdeğerliği botun ad_anahtar'ıyla aynı ----------
const anahtarlar = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  return {
    as: A.adAnahtari('Örnek Ticaret A.Ş.'),
    anonim: A.adAnahtari('Örnek Ticaret Anonim Şirketi'),
    ltd: A.adAnahtari('Örnek Ticaret Ltd. Şti.'),
    limited: A.adAnahtari('Örnek Ticaret Limited Şirketi'),
    baska: A.adAnahtari('Başka Ticaret A.Ş.'),
    kisi: A.clientNameKey('Av. Örnek Kişi')
  };
});
kontrol('A.Ş. ↔ Anonim Şirketi aynı anahtar', anahtarlar.as === 'örnekticaret' && anahtarlar.as === anahtarlar.anonim, JSON.stringify(anahtarlar));
kontrol('Ltd. Şti. ↔ Limited Şirketi aynı anahtar', anahtarlar.ltd === anahtarlar.as && anahtarlar.limited === anahtarlar.as, JSON.stringify(anahtarlar));
kontrol('Farklı kurum unvanı farklı anahtar', anahtarlar.baska !== anahtarlar.as, JSON.stringify(anahtarlar));
kontrol('Av. öneki ad anahtarından çıkar', anahtarlar.kisi === 'örnekkişi', JSON.stringify(anahtarlar));

// ---------- 2) Unvan varyasyonu yeni kart açmaz ----------
await sifirla();
const varyasyon = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  const ilk = A.upsertClient({ ad: 'Örnek Ticaret A.Ş.', tur: 'Kurum' }, S);
  const ikinci = A.upsertClient({ ad: 'Örnek Ticaret Anonim Şirketi', tur: 'Kurum' }, S);
  const ucuncu = A.upsertClient({ ad: 'Örnek Ticaret Ltd. Şti.' }, S);
  return { kartSayisi: Object.keys(S.clients).length, created: [ilk.created, ikinci.created, ucuncu.created], id: ikinci.client.id };
});
kontrol('Üç unvan varyasyonu tek müvekkil kartı olur',
  varyasyon.kartSayisi === 1 && varyasyon.created.join(',') === 'true,false,false', JSON.stringify(varyasyon));

// ---------- 3) Aynı VKN, farklı unvan → aynı kart (kimlik kazanır) ----------
await sifirla();
const ayniVkn = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  const ilk = A.upsertClient({ ad: 'Örnek Ticaret A.Ş.', vkn: '1234567890', tur: 'Kurum' }, S);
  const ikinci = A.upsertClient({ ad: 'Tamamen Başka Unvan Limited Şirketi', vkn: '1234567890', tur: 'Kurum' }, S);
  return { kartSayisi: Object.keys(S.clients).length, created: ikinci.created, ayniId: ilk.client.id === ikinci.client.id };
});
kontrol('Aynı VKN ile farklı unvan aynı karta yazılır',
  ayniVkn.kartSayisi === 1 && ayniVkn.created === false && ayniVkn.ayniId === true, JSON.stringify(ayniVkn));

// ---------- 4) Çelişkili kimlik veya Kişi↔Kurum birleşmez ----------
await sifirla();
const celiski = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  A.upsertClient({ ad: 'Örnek Ticaret A.Ş.', vkn: '1234567890', tur: 'Kurum' }, S);
  const tcknli = A.upsertClient({ ad: 'Örnek Ticaret Anonim Şirketi', tckn: '10000000146', tur: 'Kişi' }, S);
  const vknSayisi = Object.keys(S.clients).length;
  S.clients = {};
  A.upsertClient({ ad: 'Örnek Ticaret A.Ş.', tur: 'Kurum' }, S);
  const kisi = A.upsertClient({ ad: 'Örnek Ticaret Anonim Şirketi', tur: 'Kişi' }, S);
  return { vknSayisi, tcknYeni: tcknli.created, turSayisi: Object.keys(S.clients).length, turYeni: kisi.created };
});
kontrol('Farklı VKN/TCKN çelişkisi ayrı kart bırakır', celiski.vknSayisi === 2 && celiski.tcknYeni === true, JSON.stringify(celiski));
kontrol('Kişi ile Kurum aynı adla birleşmez', celiski.turSayisi === 2 && celiski.turYeni === true, JSON.stringify(celiski));

// ---------- 5) Mevcut mükerrer kartlar birleşir, bağlantılar taşınır ----------
await sifirla();
const birlesme = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  S.clients = {
    c1: { id: 'c1', ad: 'Örnek Ticaret A.Ş.', tur: 'Kurum', telefonlar: ['111'], epostalar: ['ornek1@test.invalid'], notMd: 'Birinci not', updatedAt: '2026-01-01T00:00:00Z' },
    c2: { id: 'c2', ad: 'Örnek Ticaret Anonim Şirketi', tur: 'Kurum', telefonlar: ['222'], epostalar: ['ornek2@test.invalid'], notMd: 'İkinci not', updatedAt: '2026-02-01T00:00:00Z' }
  };
  S.cases = {
    'ornek|2026/1': { court: 'Örnekköy Asliye Hukuk Mahkemesi', no: '2026/1', parties: [], clientIds: ['c1', 'c2'], actions: [] }
  };
  S.notes = [{ id: 'n1', clientId: 'c2', baslik: 'Örnek not', icerikMd: 'Uydurma içerik.', tarih: '2026-11-20', archived: false }];
  const sayi = A.mergeDuplicateClients(S);
  const cl = Object.values(S.clients)[0] || {};
  return {
    sayi, kartSayisi: Object.keys(S.clients).length,
    tel: (cl.telefonlar || []).join(','), eposta: (cl.epostalar || []).length,
    not: String(cl.notMd || ''), telefonTel: String(cl.telefonlar || '').includes('222'),
    clientIds: S.cases['ornek|2026/1'].clientIds,
    noteClientId: S.notes[0].clientId,
    yedekVar: Boolean(S.backup && S.backup.clients),
    gunluk: String((S.log[0] && S.log[0].msg) || '')
  };
});
kontrol('İki unvan kartı tek karta iner', birlesme.sayi === 1 && birlesme.kartSayisi === 1, JSON.stringify(birlesme));
kontrol('Telefon ve e-posta birleşir, not kaybolmaz', birlesme.tel === '111,222' && birlesme.eposta === 2 && birlesme.not.includes('Birinci') && birlesme.not.includes('İkinci'), JSON.stringify(birlesme));
kontrol('Dava ve not bağlantıları kalan karta taşınır', birlesme.clientIds.join(',') === 'c1' && birlesme.noteClientId === 'c1', JSON.stringify(birlesme));
kontrol('Birleştirme yedek ve görünür günlük bırakır', birlesme.yedekVar === true && birlesme.gunluk.includes('mükerrer müvekkil'), JSON.stringify(birlesme));

// ---------- 6) Dava taraf listesinde aynı kurum tekrar etmez ----------
const taraflar = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const c = {
    court: 'Örnekköy Asliye Ticaret Mahkemesi', no: '2026/2',
    parties: [
      { ad: 'Örnek Ticaret A.Ş.', muvekkil: true, rol: 'diğer' },
      { ad: 'Örnek Ticaret Anonim Şirketi', muvekkil: true, rol: 'diğer' },
      { ad: 'Örnek Karşı Taraf Ltd. Şti.', muvekkil: false, rol: 'karşı taraf' },
      { ad: 'Örnek Karşı Taraf Limited Şirketi', muvekkil: false, rol: 'karşı taraf' }
    ], actions: []
  };
  return A.casePartySummary(c);
});
kontrol('Dava özetinde müvekkil ve karşı taraf birer kez görünür',
  (taraflar.match(/Örnek Ticaret/g) || []).length === 1 && (taraflar.match(/Örnek Karşı Taraf/g) || []).length === 1, taraflar);

await tarayici.close();
console.log(`\nMükerrer müvekkil testleri: ${hata ? hata + ' KALDI' : 'tamamı GEÇTİ'}`);
process.exit(hata ? 1 : 0);
