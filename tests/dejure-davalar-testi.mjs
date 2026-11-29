// PAKET D testleri: De Jure dosyalarının Davalar'a aktif/arşiv olarak alınması.
// Yalnızca tests/fixtures altındaki uydurma veriyi kullanır; gerçek veri okumaz.
// Çalıştırma: node tests/dejure-davalar-testi.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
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

// ---------- Fixture yapısı (gerçek veri yasağı dahil) ----------
kontrol('Fixture: taraflar dizisi var', Array.isArray(fix.taraflar) && fix.taraflar.length >= 10, `sayı=${fix.taraflar?.length}`);
kontrol('Fixture: her tarafta mahkeme+esasNo', fix.taraflar.every(t => t.mahkeme && t.esasNo));
kontrol('Fixture: her durum türünden en az bir örnek',
  new Set(fix.taraflar.map(t => isArchiveStatus(t.uyapDurumu) ? 'arsiv' : 'aktif')).size === 2);
const arsivDurumlar = new Set(fix.taraflar.filter(t => isArchiveStatus(t.uyapDurumu)).map(t => String(t.uyapDurumu).trim().toLocaleLowerCase('tr-TR').split(' ')[0]));
kontrol('Fixture: üç arşiv durumu da var (karara çıkmış/kapalı/arşivde)',
  ['karara', 'kapalı', 'arşivde'].every(d => [...arsivDurumlar].some(x => x.startsWith(d.slice(0, 4)))));
kontrol('Fixture: boş uyapDurumu içeren kayıt var',
  fix.taraflar.some(t => String(t.uyapDurumu || '').trim() === ''));
kontrol('Fixture: tarafDurumu "bos" örneği var', fix.taraflar.some(t => t.tarafDurumu === 'bos'));
kontrol('Fixture: eksikSayfa > 0 örneği var', fix.taraflar.some(t => Number(t.eksikSayfa) > 0));
kontrol('Fixture: müvekkil adları uydurma (Örnek ile başlar)',
  fix.taraflar.flatMap(t => (t.muvekkiller || []).map(m => m.ad)).every(ad => String(ad).startsWith('Örnek')));

const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
sayfa.on('pageerror', e => console.log('  [sayfa hatası] ' + e.message));
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);

// ---------- 1) İçe alma: aktif/arşiv sayıları, alanlar, istisna ----------
const ilk = await sayfa.evaluate(f => {
  localStorage.clear();
  const A = window.__ajanda, S = A.S;
  S.items.length = 0; for (const k in S.cases) delete S.cases[k];
  for (const k in S.clients) delete S.clients[k];
  const rep = A.importAutoDeadlines(f);
  const k101 = A.caseKey('Örnekköy 1. Asliye Hukuk Mahkemesi', '2026/101');
  const k114 = A.caseKey('Örnekköy 14. Asliye Hukuk Mahkemesi', '2026/114');
  const k111 = A.caseKey('Örnekköy 11. Asliye Hukuk Mahkemesi', '2026/111');
  const c101 = S.cases[k101], c114 = S.cases[k114], c111 = S.cases[k111];
  A.setDavaTab('aktif');
  const kartlar = [...document.querySelectorAll('#caseList [data-case]')];
  const k114Kart = kartlar.find(el => el.dataset.case === k114);
  return {
    rep: rep.dejure,
    caseSayisi: Object.keys(S.cases).length,
    aktif: A.aktifDavaSayisi(), arsiv: A.arsivDavaSayisi(),
    c101: c101 && { source: c101.source, takip: c101.takip, uyapStatus: c101.uyapStatus, dosyaTuru: c101.dosyaTuru, muvekkil: c101.parties.some(p => p.muvekkil), karsi: c101.parties.some(p => !p.muvekkil) },
    c114: c114 && { aktif: c114.aktif, durumKaynak: c114.durumKaynak },
    c111: c111 && { aktif: c111.aktif },
    k114Rozet: k114Kart ? k114Kart.textContent.includes('Karara çıktı – açık süre var') : false,
    kartSayisi: kartlar.length,
    muvekkilAktif: Object.values(S.clients).filter(c => !c.archived).length,
    muvekkilArsiv: Object.values(S.clients).filter(c => c.archived).length
  };
}, fix);
kontrol('14 dosyadan 14 kart oluştu', ilk.caseSayisi === 14 && ilk.rep.dosya === 14, JSON.stringify({ sayi: ilk.caseSayisi, rep: ilk.rep }));
kontrol('14 kartın tamamı yeni veya güncellendi (2 kart sürelerden geliyor)',
  ilk.rep.yeni + ilk.rep.guncellenen === 14, JSON.stringify(ilk.rep));
kontrol('Aktif/arşiv sayıları kurala birebir (11/3)', ilk.aktif === 11 && ilk.arsiv === 3, JSON.stringify({ aktif: ilk.aktif, arsiv: ilk.arsiv }));
kontrol('Kart alanları De Jure kaynağı/üvan/takip/taraflar ile doldu',
  ilk.c101 && ilk.c101.source === 'De Jure' && ilk.c101.takip === 'Davacı vekili' && ilk.c101.uyapStatus === 'Açık' && ilk.c101.dosyaTuru === 'Hukuk' && ilk.c101.muvekkil && ilk.c101.karsi, JSON.stringify(ilk.c101));
kontrol('Karara Çıkmış + açık süre istisnası aktif ve rozetli',
  ilk.c114 && ilk.c114.aktif === true && ilk.k114Rozet, JSON.stringify({ c114: ilk.c114, rozet: ilk.k114Rozet }));
kontrol('Açık süresiz Karara Çıkmış dosya arşiv', ilk.c111 && ilk.c111.aktif === false, JSON.stringify(ilk.c111));
kontrol('Varsayılan Davalar görünümü yalnız aktif kartları çizer', ilk.kartSayisi === 11, `kart=${ilk.kartSayisi}`);
kontrol('Müvekkiller: aktif 11 / arşiv 3', ilk.muvekkilAktif === 11 && ilk.muvekkilArsiv === 3, JSON.stringify({ aktif: ilk.muvekkilAktif, arsiv: ilk.muvekkilArsiv }));
kontrol('İçe alma raporunda De Jure sayıları var', ilk.rep.aktif === 11 && ilk.rep.arsiv === 3 && ilk.rep.muvekkilAktif === 11 && ilk.rep.muvekkilArsiv === 3, JSON.stringify(ilk.rep));

// ---------- 2) Özet sayısı = aktif sayısı ----------
const ozet = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  A.setView('ozet');
  const b = document.querySelector('#stats button[data-view="davalar"] b');
  return { duyulan: b ? b.textContent : null, beklenen: String(A.aktifDavaSayisi()) };
});
kontrol('Özet "dava dosyası" sayısı aktif sayısına eşit', ozet.duyulan === ozet.beklenen, JSON.stringify(ozet));

// ---------- 3) Elle seçim sonraki içe almada korunur; kullanıcı notu/done ezilmez ----------
const elle = await sayfa.evaluate(f => {
  const A = window.__ajanda, S = A.S;
  const k = A.caseKey('Örnekköy 1. Asliye Hukuk Mahkemesi', '2026/101');
  S.cases[k].notes = 'Kullanıcı notu';
  S.cases[k].actions = [{ date: '2026-11-29', channel: 'UYAP', desc: 'Kullanıcı işlemi' }];
  const it = S.items.find(i => i.caseKey === k && i.type === 'sure');
  if (it) it.done = true;
  A.setDavaDurum(k, false); // elle "Arşive al"
  const once = { aktif: S.cases[k].aktif, kaynak: S.cases[k].durumKaynak };
  A.importAutoDeadlines(f);
  const c = S.cases[k];
  return { once, aktif: c.aktif, kaynak: c.durumKaynak, not: c.notes, islem: c.actions.length, done: S.items.find(i => i.caseKey === k && i.type === 'sure').done };
}, fix);
kontrol('Elle "Arşive al" sonraki içe almada korunur',
  elle.once.aktif === false &&elle.aktif === false && elle.kaynak === 'elle' && elle.once.kaynak === 'elle', JSON.stringify(elle));
kontrol('Kullanıcı notu, işlemi ve done işareti ezilmez',
  elle.not === 'Kullanıcı notu' && elle.islem === 1 && elle.done === true, JSON.stringify(elle));

// ---------- 4) Kaybolan dosya silinmez, gri rozet + arşiv ----------
const kayip = await sayfa.evaluate(f => {
  const A = window.__ajanda, S = A.S;
  const k = A.caseKey('Örnekköy 13. Asliye Hukuk Mahkemesi', '2026/113');
  const before = Boolean(S.cases[k]);
  const yeni = JSON.parse(JSON.stringify(f));
  yeni.taraflar = yeni.taraflar.filter(t => t.esasNo !== '2026/113');
  A.importAutoDeadlines(yeni);
  A.setDavaTab('arsiv');
  const kart = document.querySelector(`#caseList [data-case="${CSS.escape(k)}"]`);
  return { before, var: Boolean(S.cases[k]), yok: Boolean(S.cases[k].missingFromDeJure), aktif: S.cases[k].aktif, rozet: kart ? kart.textContent.includes('De Jure listesinde artık yok') : false };
}, fix);
kontrol('Kaybolan De Jure dosyası silinmez, arşive alınır ve gri rozet gösterir',
  kayip.before && kayip.var && kayip.yok && kayip.aktif === false && kayip.rozet, JSON.stringify(kayip));

// ---------- 5) Arama arşivi tarar, sonuçta Arşiv rozeti ----------
const arama = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  A.setDavaTab('aktif');
  const q = document.getElementById('caseQ');
  q.value = 'Örnek Müvekkil P'; // 2026/112 Kapalı → arşiv
  A.renderDavalar();
  const kart = document.querySelector('#caseList [data-case]');
  return { var: Boolean(kart), rozet: kart ? kart.textContent.includes('Arşiv') : false };
});
kontrol('Arama arşiv dosyasını bulur ve Arşiv rozeti gösterir', arama.var && arama.rozet, JSON.stringify(arama));

// ---------- 6) Yeni aktif dosya gelince müvekkil arşivden çıkar ----------
const yeniAktif = await sayfa.evaluate(f => {
  const A = window.__ajanda, S = A.S;
  const yeni = JSON.parse(JSON.stringify(f));
  yeni.taraflar.push({ mahkeme: 'Örnekköy 20. Asliye Hukuk Mahkemesi', esasNo: '2026/120', dosyaTuru: 'Hukuk', uyapDurumu: 'Açık', kullaniciUnvan: 'Davacı vekili', muvekkiller: [{ ad: 'Örnek Müvekkil Q', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [], vekiller: [], tarafDurumu: 'dolu', eksikSayfa: 0, sonSenkron: '2026-11-29T10:00:00+03:00' });
  A.importAutoDeadlines(yeni);
  const cl = A.findClientByName('Örnek Müvekkil Q', S.clients);
  return { var: Boolean(cl), archived: cl ? cl.archived : null };
}, fix);
kontrol('Yeni aktif dosya gelince müvekkil otomatik arşivden çıkar',
  yeniAktif.var && yeniAktif.archived === false, JSON.stringify(yeniAktif));

// ---------- 7) Eski yedek geçişi ----------
const gecis = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const eski = { schemaVersion: 1, items: [], cases: { 'x|2026/1': { court: 'X', no: '2026/1', parties: [], actions: [] } }, clients: {}, notes: [], log: [] };
  A.migrateState(eski);
  const c = eski.cases['x|2026/1'];
  return { aktif: c.aktif, kaynak: c.durumKaynak };
});
kontrol('Eski yedek migrate edilince yeni alanlar eklenir',
  gecis.aktif === true && gecis.kaynak === 'otomatik', JSON.stringify(gecis));

// ---------- 8) Performans: 1.000 dosyada render < 300 ms, ilk 100 kart ----------
const perf = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  S.items.length = 0; for (const k in S.cases) delete S.cases[k];
  for (const k in S.clients) delete S.clients[k];
  A.setView('davalar'); // kaydırma yükleyicisi yalnız görünür sekmede çalışır
  document.getElementById('caseQ').value = ''; // önceki arama testinden kalan metin
  const taraflar = Array.from({ length: 1000 }, (_, i) => ({
    mahkeme: `Örnek ${i + 1}. Asliye Hukuk Mahkemesi`, esasNo: `2027/${i + 1}`, dosyaTuru: 'Hukuk',
    uyapDurumu: 'Açık', kullaniciUnvan: 'Davacı vekili', muvekkiller: [{ ad: `Örnek Performans ${i + 1}`, sifat: 'Davacı' }],
    karsiTaraf: [], digerTaraflar: [], vekiller: [], tarafDurumu: 'dolu', eksikSayfa: 0, sonSenkron: '2026-11-29T10:00:00+03:00'
  }));
  const t0 = performance.now();
  A.importAutoDeadlines({ surum: 1, uretim: '2026-11-29T10:00:00+03:00', kayitlar: [], taraflar });
  const tImport = performance.now() - t0;
  A.setDavaTab('aktif');
  const t1 = performance.now();
  A.renderDavalar();
  const ms = performance.now() - t1;
  return { ms: Math.round(ms * 10) / 10, importMs: Math.round(tImport), cards: document.querySelectorAll('#caseList [data-case]').length, cases: Object.keys(S.cases).length };
});
console.log(`PERFORMANS: 1.000 dosya · renderDavalar ${perf.ms} ms · içe alma ${perf.importMs} ms · çizilen kart ${perf.cards}`);
kontrol('1.000 dosyada renderDavalar 300 ms altında', perf.ms < 300, JSON.stringify(perf));
kontrol('1.000 dosyada yalnız ilk 100 kart çizilir', perf.cards === 100, JSON.stringify(perf));
const scrollYukle = await sayfa.evaluate(() => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  window.dispatchEvent(new Event('scroll'));
  return document.querySelectorAll('#caseList [data-case]').length;
});
kontrol('Liste sonuna kaydırınca sonraki 100 kart yüklenir', scrollYukle === 200, `kart=${scrollYukle}`);

await tarayici.close();
console.log(`\nD testleri: ${hata ? hata + ' KALDI' : 'tamamı GEÇTİ'}`);
process.exit(hata ? 1 : 0);
