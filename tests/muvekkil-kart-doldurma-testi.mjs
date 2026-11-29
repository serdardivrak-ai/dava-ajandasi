// Müvekkil kartlarının rehber / De Jure verisiyle doldurulması ve
// vekâletname (noter no, yevmiye, tarih, diğer avukatlar) alanları.
// Yalnızca uydurma adlar ve izinli sahte kimlik numaraları kullanılır.
// Çalıştırma: node tests/muvekkil-kart-doldurma-testi.mjs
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

// ---------- 1) Vekâletname kimliği ayrıştırma ----------
const ayr = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  return {
    uc: A.parseVekaletnameKimlik('Örnek 1. Noterliği|2026-01-10|1234'),
    dort: A.parseVekaletnameKimlik('Örnek 2. Noterliği|987|2026-02-11|5678'),
    coklu: A.parseVekaletnameler('Örnek 1. Noterliği|2026-01-10|1234 ; Örnek 2. Noterliği|2026-02-11|5678')
  };
});
kontrol('Noter | Tarih | Yevmiye ayrışır', ayr.uc.noter === 'Örnek 1. Noterliği' && ayr.uc.tarih === '2026-01-10' && ayr.uc.yevmiye === '1234', JSON.stringify(ayr.uc));
kontrol('Noter No dahil dörtlü biçim ayrışır', ayr.dort.noterNo === '987' && ayr.dort.tarih === '2026-02-11' && ayr.dort.yevmiye === '5678', JSON.stringify(ayr.dort));
kontrol('Birden fazla vekâletname ayrışır', ayr.coklu.length === 2, JSON.stringify(ayr.coklu));

// ---------- 2) Rehber satırı kartı doldurur ----------
const kart = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.clients = {}; S.cases = {}; S.items.length = 0; S.notes.length = 0; S.log.length = 0;
  A.applyKimlikFromCsvEntry({
    aktif: 'Evet',
    parties: [{ muvekkil: true, ad: 'Örnek Ticaret A.Ş.' }],
    muvekkilTckn: '', muvekkilVkn: '1234567890', muvekkilTur: 'Kurum',
    vergiDairesi: 'Örnek Vergi Dairesi', mkod: 'M-100', kimlikDurumu: '',
    vekaletnameKimlik: 'Örnek 1. Noterliği|2026-01-10|1234',
    vekiller: 'Serdar Divrak, Örnek Avukat B, Örnek Avukat C',
    telefon: '0555 000 00 01', eposta: 'ornek@test.invalid', adres: 'Örnek Adres 1'
  });
  const cl = Object.values(S.clients)[0] || {};
  return {
    ad: cl.ad, tur: cl.tur, vkn: cl.vkn, mkod: cl.mkod, vergi: cl.vergiDairesi,
    noter: cl.vekaletname && cl.vekaletname.noter,
    tarih: cl.vekaletname && cl.vekaletname.tarih,
    yevmiye: cl.vekaletname && cl.vekaletname.yevmiye,
    liste: (cl.vekaletnameler || []).length,
    telefonlar: cl.telefonlar, epostalar: cl.epostalar, adres: cl.adres,
    vekiller: cl.vekiller
  };
});
kontrol('TCKN/VKN belirsizliği olsa dahi iletişim yazılır',
  kart.telefonlar.join(',') === '0555 000 00 01' && kart.epostalar.join(',') === 'ornek@test.invalid' && kart.adres === 'Örnek Adres 1', JSON.stringify(kart));
kontrol('Vekâletname noter/tarih/yevmiye karta yazılır',
  kart.noter === 'Örnek 1. Noterliği' && kart.tarih === '2026-01-10' && kart.yevmiye === '1234' && kart.liste === 1, JSON.stringify(kart));
kontrol('Diğer avukatlar yazılır, kullanıcı dışarıda bırakılır',
  kart.vekiller.join(',') === 'Örnek Avukat B,Örnek Avukat C', JSON.stringify(kart.vekiller));

// ---------- 3) Eski rehber verisi sonradan geri doldurulur ----------
const geri = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.clients = {}; S.cases = {}; S.items.length = 0; S.notes.length = 0; S.log.length = 0;
  S.directory = {
    lastImport: '2026-11-20T10:00:00.000Z',
    items: [{
      key: 'ornek|2026/1', court: 'Örnekköy Asliye Ticaret Mahkemesi', no: '2026/1', aktif: 'Evet',
      parties: [{ ad: 'Örnek Ticaret Anonim Şirketi', muvekkil: true, rol: 'diğer' }],
      muvekkilVkn: '1234567890', muvekkilTur: 'Kurum', mkod: 'M-200',
      vekaletnameKimlik: 'Örnek 3. Noterliği|2026-03-15|9876',
      vekiller: 'Örnek Avukat D', telefon: '0555 000 00 02'
    }]
  };
  const sayi = A.backfillClientsFromDirectory();
  const cl = Object.values(S.clients)[0] || {};
  return {
    sayi, ad: cl.ad, mkod: cl.mkod, vkn: cl.vkn,
    noter: cl.vekaletname && cl.vekaletname.noter,
    tel: (cl.telefonlar || []).join(','), vekiller: (cl.vekiller || []).join(',')
  };
});
kontrol('Önce içe alınmış eski rehber kartı sonradan doldurulur',
  geri.sayi === 1 && geri.mkod === 'M-200' && geri.vkn === '1234567890' &&
  geri.noter === 'Örnek 3. Noterliği' && geri.tel === '0555 000 00 02' && geri.vekiller === 'Örnek Avukat D', JSON.stringify(geri));

// ---------- 3b) E2 CSV'sindeki ayrı noter/vekâlet sütunları karta yazılır ----------
const e2 = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.clients = {}; S.cases = {}; S.items.length = 0; S.notes.length = 0; S.log.length = 0;
  S.directory = { items: [], lastImport: null };
  const csv = [
    'Kod,Mahkeme,Esas No,Müvekkil,Vekâlet,Aktif,Müvekkil VKN,Vekâletname,Noter,Noter No,Vekâletname Tarihi,Yevmiye No,Diğer Avukatlar,Kimlik Durumu',
    ',Örnek 3. Asliye Ticaret Mahkemesi,2026/77,Örnek A.Ş.,Örnek Vekil Z,Evet,1234567890,vek77.pdf,Örnek 7. Noterliği,777,2026-04-05,8888,Örnek Avukat F,Bulundu'
  ].join('\n');
  const rep = A.importDirectoryRows(A.parseCSV(csv));
  const cl = Object.values(S.clients).find(c => c && c.ad === 'Örnek A.Ş.') || {};
  const vk = cl.vekaletname || {};
  return {
    err: rep && rep.err || '', noter: vk.noter, noterNo: vk.noterNo,
    tarih: vk.tarih, yevmiye: vk.yevmiye, kaynak: vk.kaynakDosya,
    vekiller: (cl.vekiller || []).join(',')
  };
});
kontrol('E2 noter no / tarih / yevmiye / PDF / avukatlar karta yazılır',
  !e2.err && e2.noter === 'Örnek 7. Noterliği' && e2.noterNo === '777' &&
  e2.tarih === '2026-04-05' && e2.yevmiye === '8888' && e2.kaynak === 'vek77.pdf' &&
  ['Örnek Vekil Z', 'Örnek Avukat F'].every(x => e2.vekiller.split(',').includes(x)), JSON.stringify(e2));

// ---------- 4) De Jure diğer avukatları müvekkil kartına taşınır ----------
const dejure = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.clients = {}; S.cases = {}; S.items.length = 0; S.notes.length = 0; S.log.length = 0;
  S.directory = { items: [], lastImport: null };
  A.importDejureFiles([{
    mahkeme: 'Örnekköy Asliye Hukuk Mahkemesi', esasNo: '2026/2', tarafDurumu: 'hazir',
    kullaniciUnvan: 'Davacı Vekili',
    muvekkiller: [{ ad: 'Örnek Ticaret Ltd. Şti.', sifat: 'Davacı' }],
    karsiTaraf: [], digerTaraflar: [],
    vekiller: [
      { ad: 'Serdar Divrak', buro: 'Örnek Büro', temsil: 'Davacı' },
      { ad: 'Örnek Avukat E', buro: 'Başka Büro', temsil: 'Davacı' }
    ],
    uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z'
  }], '2026-11-28T10:00:00.000Z');
  const cl = Object.values(S.clients)[0] || {};
  return { ad: cl.ad, vekiller: (cl.vekiller || []).join(',') };
});
kontrol('De Jure vekillerinden kullanıcı dışındakiler karta yazılır',
  dejure.vekiller === 'Örnek Avukat E', JSON.stringify(dejure));

// ---------- 5) Kart listesi kimlik/vekâlet bilgilerini gösterir ----------
const liste = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  A.applyKimlikFromCsvEntry({
    aktif: 'Evet', parties: [{ muvekkil: true, ad: 'Örnek Ticaret A.Ş.' }],
    muvekkilVkn: '1234567890', muvekkilTur: 'Kurum', mkod: 'M-300', kimlikDurumu: '',
    vekaletnameKimlik: 'Örnek 1. Noterliği|2026-01-10|1234', vekiller: 'Örnek Avukat B'
  });
  A.renderMuvekkiller();
  const kartlar = [...document.querySelectorAll('[data-client]')];
  return { metin: kartlar.map(k => k.textContent).join(' | '), sayi: kartlar.length };
});
kontrol('Kart listesinde Mkod, maskeli VKN, noter ve diğer avukatlar görünür',
  liste.metin.includes('Mkod') && liste.metin.includes('******7890') &&
  liste.metin.includes('Örnek 1. Noterliği') && liste.metin.includes('Diğer vekil avukatlar'), liste.metin);

// ---------- 6) Cihaz rehberinden iletişim bilgisi doldurma ----------
const cihaz = await sayfa.evaluate(async () => {
  const A = window.__ajanda, S = A.S;
  const cl = Object.values(S.clients).find(c => c && c.ad === 'Örnek Ticaret Ltd. Şti.');
  window.Capacitor = { Plugins: { ContactsReader: {
    findContacts: async () => ({ contacts: [{
      displayName: 'Örnek Ticaret Limited Şirketi',
      telefonlar: ['0555 000 00 09'], epostalar: ['yeni@test.invalid']
    }] })
  } } };
  const sonuc = await A.rehberdenIletisimDoldur(cl.id);
  const guncel = S.clients[cl.id];
  return { ok: sonuc.ok, tel: guncel.telefonlar.join(','), eposta: guncel.epostalar.join(',') };
});
kontrol('Cihaz rehberinden telefon/e-posta karta eklenir',
  cihaz.ok === true && cihaz.tel === '0555 000 00 09' && cihaz.eposta === 'yeni@test.invalid', JSON.stringify(cihaz));

await tarayici.close();
console.log(`\nMüvekkil kartı doldurma testleri: ${hata ? hata + ' KALDI' : 'tamamı GEÇTİ'}`);
process.exit(hata ? 1 : 0);
