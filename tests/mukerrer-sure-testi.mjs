// H / K-03 — Takvim ve otomatik süre kayıtlarının mükerrer görünmesi.
// Yalnızca uydurma "Örnekköy …" verisi kullanır; gerçek ad/esas/mahkeme yazılmaz.
// Çalıştırma: node tests/mukerrer-sure-testi.mjs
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

// Talimattaki dört desen; hepsi uydurma adlarla kuruldu.
const DESENLER = [
  { ad: 'Yok yer tutucusu', a: 'Örnekköy Asliye Ceza Mahkemesi', b: 'Örnekköy Yok Asliye Ceza Mahkemesi', no: '2026/317', tarih: '2026-11-23', islem: 'Celse hazırlığı' },
  { ad: '18. ↔ 18', a: 'Örnekköy 18. Ağır Ceza Mahkemesi', b: 'Örnekköy 18 Ağır Ceza Mahkemesi', no: '2026/78', tarih: '2026-11-23', islem: 'Celse hazırlığı' },
  { ad: '35. ↔ 35', a: 'Örnekköy 35. Asliye Hukuk Mahkemesi', b: 'Örnekköy 35 Asliye Hukuk Mahkemesi', no: '2024/485', tarih: '2026-12-08', islem: 'Celse hazırlığı' },
  { ad: 'İcra Yok çifti', a: 'Örnekköy Gayrimenkul Satış Yok İcra Dairesi', b: 'Örnekköy İcra Dairesi Gayrimenkul Satış', no: '2025/157', tarih: '2026-12-02', islem: 'Satış hazırlığı' }
];

// ---------- 1) caseKey / itemKey mahkeme çekirdeğini kullanmalı ----------
for (const d of DESENLER) {
  const r = await sayfa.evaluate(x => {
    const A = window.__ajanda;
    const it = court => ({ type: 'sure', date: x.tarih, time: '', title: x.islem, court, no: x.no });
    return {
      key: A.caseKey(x.a, x.no) === A.caseKey(x.b, x.no),
      item: A.itemKey(it(x.a)) === A.itemKey(it(x.b))
    };
  }, d);
  kontrol(`${d.ad}: caseKey normalize edilir`, r.key, JSON.stringify(r));
  kontrol(`${d.ad}: itemKey normalize edilir`, r.item, JSON.stringify(r));
}

// ---------- Göç yardımcısı: takvim + otomatik çifti kurar ----------
async function gocEt(d, { doneA = true, doneB = false, tarihB, islemB } = {}) {
  return sayfa.evaluate(x => {
    const A = window.__ajanda, S = A.S;
    localStorage.clear();
    S.items.length = 0;
    S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
    S.backup = null; S.schemaVersion = 5;
    const takvim = {
      id: 'k-ornek-1', type: 'sure', date: x.tarih, time: '', title: x.islem,
      court: x.a, no: x.no, notes: 'Kullanıcı notu — Örnek', done: x.doneA, src: 'csv',
      actions: [{ date: '2026-11-20', channel: 'UYAP', desc: 'Örnek kullanıcı işlemi' }]
    };
    const otomatik = {
      id: 'a-ornek-1', type: 'sure', date: x.tarihB, time: '', title: x.islemB,
      court: x.b, no: x.no, notes: '', done: x.doneB, src: 'otomatik', otomatik: true,
      autoId: 'OTO-ORNEK-001', kaynak: 'dejure', kaynakRef: 'ornek-ref-001',
      kaynakBaglanti: 'dejure://ornek/dosya/001', botNotes: ['Bot notu — Örnek'],
      userEditedFields: {}
    };
    S.items.push(takvim, otomatik);
    const sonuc = A.migrateState(S);
    const m = S.items[0] || {};
    return {
      sonuc, sayi: S.items.length,
      done: m.done, court: m.court, autoId: m.autoId || '',
      kaynakBaglanti: m.kaynakBaglanti || '', not: String(m.notes || ''),
      islemSayisi: Array.isArray(m.actions) ? m.actions.length : 0,
      anahtar: m.key || '',
      yedek: Boolean(S.backup && Array.isArray(S.backup.items) && S.backup.items.length === 2),
      gunluk: String((S.log[0] && S.log[0].msg) || ''),
      sürüm: S.schemaVersion
    };
  }, { ...d, doneA, doneB, tarihB: tarihB || d.tarih, islemB: islemB || d.islem });
}

// ---------- 2) Dört desen tek kayda iner ----------
for (const d of DESENLER) {
  const r = await gocEt(d, { doneA: d.ad === 'İcra Yok çifti' ? false : true, doneB: false });
  kontrol(`${d.ad}: mükerrer çift tek kayda indi`, r.sayi === 1, JSON.stringify(r));
  kontrol(`${d.ad}: takvim mahkemesi korundu`, r.court === d.a, JSON.stringify(r));
}

// ---------- 3) done koruma, kullanıcı işlemi/notu, OTO id ve kaynak bağlantısı ----------
const ayrinti = await gocEt(DESENLER[0], { doneA: true, doneB: false });
kontrol('Kapanmış kayıt yeniden açılmaz (done:true korunur)', ayrinti.done === true, JSON.stringify(ayrinti));
kontrol('Kullanıcı notu ve bot notu korunur',
  ayrinti.not.includes('Kullanıcı notu') && ayrinti.not.includes('Bot notu'), JSON.stringify(ayrinti));
kontrol('Kullanıcı actions kaybolmaz', ayrinti.islemSayisi >= 1, JSON.stringify(ayrinti));
kontrol('Otomatik kaydın OTO- id ve kaynak bağlantısı eklenir',
  ayrinti.autoId === 'OTO-ORNEK-001' && ayrinti.kaynakBaglanti === 'dejure://ornek/dosya/001', JSON.stringify(ayrinti));
kontrol('Göç günlüğe yazılır', ayrinti.gunluk.includes('mükerrer') && ayrinti.gunluk.includes('birleştir'), ayrinti.gunluk);
kontrol('Göç geri alınabilir yedeğe (S.backup) yazılır', ayrinti.yedek === true, JSON.stringify(ayrinti));
kontrol('Şema sürümü 6’ya yükselir', ayrinti.sürüm === 6, JSON.stringify(ayrinti));

// ---------- 4) Farklı son gün mükerrer sayılmaz ----------
const farkliGun = await gocEt(DESENLER[1], { doneA: false, doneB: false, tarihB: '2026-11-24' });
kontrol('Aynı esas/farklı son gün birleşmez', farkliGun.sayi === 2, JSON.stringify(farkliGun));

// ---------- 5) Emin olunmayan çift birleşmez, "olası mükerrer" işaretlenir ----------
const belirsiz = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.log.length = 0; S.backup = null; S.schemaVersion = 5;
  const ortak = { type: 'sure', date: '2027-01-15', time: '', court: 'Örnekköy 12. Asliye Ticaret Mahkemesi', no: '2026/900' };
  S.items.push({ ...ortak, id: 'k-belirsiz', title: 'Eski iş adı', done: false, src: 'csv' });
  S.items.push({ ...ortak, id: 'a-belirsiz', title: 'Yeni iş adı', done: false, src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-009' });
  A.migrateState(S);
  return {
    sayi: S.items.length,
    isaretli: S.items.every(i => i && i.olasiMukerrer === true)
  };
});
kontrol('Belirsiz çift birleşmez', belirsiz.sayi === 2, JSON.stringify(belirsiz));
kontrol('Belirsiz çift "olası mükerrer" işaretlenir', belirsiz.isaretli === true, JSON.stringify(belirsiz));

// ---------- 5b) Elle girilen kayıt hiçbir zaman otomatikle birleştirilmez ----------
const elle = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null; S.schemaVersion = 5;
  const ortak = { type: 'sure', date: '2026-12-14', time: '', title: 'Celse hazırlığı', court: 'Örnekköy 12. Asliye Ticaret Mahkemesi', no: '2026/901', done: false };
  S.items.push({ ...ortak, id: 'k-elle', src: 'elle', notes: 'Elle girilen not — Örnek', userEditedFields: { title: true } });
  S.items.push({ ...ortak, id: 'a-elle', src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-010', userEditedFields: {} });
  A.migrateState(S);
  const k = S.items.find(i => i && i.id === 'k-elle') || null;
  const a = S.items.find(i => i && i.id === 'a-elle') || null;
  return {
    sayi: S.items.length, elleVar: Boolean(k), otomatikVar: Boolean(a),
    isaretli: S.items.every(i => i && i.olasiMukerrer === true),
    elleAutoId: k ? String(k.autoId || '') : '', elleAutoMerged: Boolean(k && k.autoMerged),
    not: k ? String(k.notes || '') : ''
  };
});
kontrol('Elle girilen kayıt otomatik kayıtla birleşmez',
  elle.sayi === 2 && elle.elleVar && elle.otomatikVar && !elle.elleAutoMerged && !elle.elleAutoId, JSON.stringify(elle));
kontrol('Elle girilen çift yalnız "olası mükerrer" işareti alır',
  elle.isaretli === true && elle.not.includes('Elle girilen not'), JSON.stringify(elle));

// ---------- 6) Göç iki kez çalışınca değişmez ----------
const tekrar = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.log.length = 0; S.backup = null; S.schemaVersion = 5;
  const ortak = { type: 'sure', date: '2026-11-23', time: '', title: 'Celse hazırlığı', no: '2026/317', done: false };
  S.items.push({ ...ortak, id: 'k-tekrar', court: 'Örnekköy Asliye Ceza Mahkemesi', src: 'csv' });
  S.items.push({ ...ortak, id: 'a-tekrar', court: 'Örnekköy Yok Asliye Ceza Mahkemesi', src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-002' });
  A.migrateState(S);
  const ilk = JSON.stringify(S.items);
  const ilkSayi = S.items.length;
  A.migrateState(S);
  return { ilkSayi, sonSayi: S.items.length, degismedi: ilk === JSON.stringify(S.items) };
});
kontrol('Göç idempotent — ikinci çalıştırma değişiklik yapmaz',
  tekrar.ilkSayi === 1 && tekrar.sonSayi === 1 && tekrar.degismedi, JSON.stringify(tekrar));

// ---------- 7) Aynı otomatik dosya yeniden gelince yeni mükerrer oluşmaz ----------
const yeniden = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.log.length = 0; S.backup = null; S.schemaVersion = 5;
  S.items.push({
    id: 'k-yeniden', type: 'sure', date: '2026-11-23', time: '', title: 'Celse hazırlığı',
    court: 'Örnekköy Asliye Ceza Mahkemesi', no: '2026/317', notes: 'Kullanıcı notu — Örnek', done: true, src: 'csv'
  }, {
    id: 'a-yeniden', type: 'sure', date: '2026-11-23', time: '', title: 'Celse hazırlığı',
    court: 'Örnekköy Yok Asliye Ceza Mahkemesi', no: '2026/317', notes: '', done: false, src: 'otomatik',
    otomatik: true, autoId: 'OTO-ORNEK-003', kaynak: 'dejure', kaynakRef: 'ornek-ref-003',
    kaynakBaglanti: 'dejure://ornek/dosya/003', botNotes: ['Bot notu — Örnek'], userEditedFields: {}
  });
  A.migrateState(S);
  A.importAutoDeadlines({
    surum: 1, uretim: '2026-11-29T10:00:00+03:00', kayitlar: [{
      id: 'OTO-ORNEK-003', mahkeme: 'Örnekköy Yok Asliye Ceza Mahkemesi', esasNo: '2026/317',
      durum: 'hesaplandi', sonGun: '2026-11-23', islem: 'Celse hazırlığı',
      kaynak: 'dejure', kaynakRef: 'ornek-ref-003', kaynakBaglanti: 'dejure://ornek/dosya/003'
    }]
  });
  return {
    sayi: S.items.length,
    done: S.items[0] ? S.items[0].done : null,
    otomatikSayi: S.items.filter(i => i && i.otomatik).length
  };
});
kontrol('Yeniden içe almada mükerrer oluşmaz ve done korunur',
  yeniden.sayi === 1 && yeniden.done === true && yeniden.otomatikSayi === 1, JSON.stringify(yeniden));

// ---------- 8) Eski şema 5 yedeği içe alınabilir ----------
const eskiYedek = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const eski = {
    schemaVersion: 5,
    items: [
      { id: 'k-eski', type: 'sure', date: '2026-11-23', time: '', title: 'Celse hazırlığı', court: 'Örnekköy Asliye Ceza Mahkemesi', no: '2026/317', done: true, src: 'csv' },
      { id: 'a-eski', type: 'sure', date: '2026-11-23', time: '', title: 'Celse hazırlığı', court: 'Örnekköy Yok Asliye Ceza Mahkemesi', no: '2026/317', done: false, src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-004' }
    ],
    cases: {}, clients: {}, notes: [], commandLog: [], log: []
  };
  A.applyBackupPayload(eski);
  return { sayi: A.S.items.length, done: A.S.items[0] ? A.S.items[0].done : null, sürüm: A.S.schemaVersion };
});
kontrol('Eski şema 5 yedeği açılır ve mükerrerler birleşir',
  eskiYedek.sayi === 1 && eskiYedek.done === true && eskiYedek.sürüm === 6, JSON.stringify(eskiYedek));

// ---------- 9) Birleştirme geri alınabilir (undoImport yolu) ----------
const geriAl = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null; S.schemaVersion = 5;
  const ortak = { type: 'sure', date: '2026-12-21', time: '', title: 'Celse hazırlığı', no: '2026/902', done: false };
  S.items.push({ ...ortak, id: 'k-geri', court: 'Örnekköy Asliye Ceza Mahkemesi', src: 'takvim', notes: 'Kullanıcı notu — Örnek' });
  S.items.push({ ...ortak, id: 'a-geri', court: 'Örnekköy Yok Asliye Ceza Mahkemesi', src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-011', botNotes: ['Bot notu — Örnek'] });
  A.migrateState(S);
  const birlesen = S.items.length;
  const yedek = S.backup && Array.isArray(S.backup.items)
    ? S.backup.items.map(x => JSON.parse(JSON.stringify(x))) : null;
  if (!yedek) return { birlesen, yedekVar: false, geriSayi: 0 };
  // undoImport: S.items = S.backup.items; S.backup = null; migrateState(S, true)
  S.items = yedek;
  S.backup = null;
  A.migrateState(S, true);
  return {
    birlesen, yedekVar: true, geriSayi: S.items.length,
    ids: S.items.map(i => i && i.id).sort().join(','), sürüm: S.schemaVersion
  };
});
kontrol('Göç birleştirmesi geri alınabilir',
  geriAl.birlesen === 1 && geriAl.yedekVar === true && geriAl.geriSayi === 2 &&
  geriAl.ids === 'a-geri,k-geri' && geriAl.sürüm === 6, JSON.stringify(geriAl));

// ---------- 10) Şema 6 (güncel) iken oluşan çift de temizlenir ----------
const guncelSema = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null; S.schemaVersion = 6;
  const ortak = { type: 'sure', date: '2027-02-10', time: '', title: 'Celse hazırlığı', court: 'Örnekköy 7. Asliye Hukuk Mahkemesi', no: '2026/910', done: false };
  S.items.push({ ...ortak, id: 'k-guncel', src: 'csv' });
  S.items.push({ ...ortak, id: 'a-guncel', src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-020' });
  const dondu = A.migrateState(S);
  return { dondu, sayi: S.items.length, sürüm: S.schemaVersion, yedekVar: Boolean(S.backup) };
});
kontrol('Güncel şemada oluşan mükerrer de birleşir',
  guncelSema.sayi === 1 && guncelSema.sürüm === 6 && guncelSema.yedekVar === true, JSON.stringify(guncelSema));

// ---------- 11) Duruşma çifti de birleşir ----------
const durusma = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null; S.schemaVersion = 6;
  const ortak = { type: 'durusma', date: '2027-03-01', time: '10:30', title: 'Duruşma', court: 'Örnekköy 3. Asliye Ceza Mahkemesi', no: '2026/911', done: false };
  S.items.push({ ...ortak, id: 'h-csv', src: 'csv' });
  S.items.push({ ...ortak, id: 'h-bot', src: 'otomatik', otomatik: true, autoId: 'OTO-ORNEK-021' });
  A.migrateState(S);
  return { sayi: S.items.length, kaynak: S.items[0] && S.items[0].src };
});
kontrol('Aynı dosya/gün/saatteki duruşma çifti tek kayda iner',
  durusma.sayi === 1 && durusma.kaynak === 'csv', JSON.stringify(durusma));

// ---------- 12) Aynı barkod, farklı iş adı: De Jure + Gmail aynı olayı anlar ----------
const barkod = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null; S.schemaVersion = 6;
  const ortak = { type: 'sure', date: '2027-04-12', time: '', court: 'Örnekköy 9. Ağır Ceza Mahkemesi', no: '2026/912', done: false };
  S.items.push({ ...ortak, id: 'k-barkod', title: 'De Jure iş adı', src: 'csv' });
  S.items.push({ ...ortak, id: 'a-barkod', title: 'Gmail tebligat iş adı', src: 'otomatik', otomatik: true,
    autoId: 'OTO-ORNEK-022', barkod: 'ORNEK-BARKOD-022', kaynakRef: 'ornek-ref-022' });
  A.migrateState(S);
  return { sayi: S.items.length, baslik: S.items[0] && S.items[0].title, isaretli: S.items.some(i => i && i.olasiMukerrer) };
});
kontrol('Aynı barkodlu De Jure/Gmail çifti iş adı farklı olsa da birleşir',
  barkod.sayi === 1 && barkod.isaretli === false, JSON.stringify(barkod));

// ---------- 13) Birleştirilmemiş çift görünümde de tekrar etmez ----------
const gorunum = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0;
  const ortak = { type: 'sure', date: '2027-05-20', time: '', court: 'Örnekköy 4. Asliye Ticaret Mahkemesi', no: '2026/913', title: 'Süre', done: false };
  S.items.push({ ...ortak, id: 'g1', barkod: 'ORNEK-BARKOD-023' });
  S.items.push({ ...ortak, id: 'g2', barkod: 'ORNEK-BARKOD-023', otomatik: true, autoId: 'OTO-ORNEK-023' });
  A.setView('takvim');
  const takvim = document.querySelector('#cal').textContent;
  A.setView('sureler');
  return { tekil: A.dedupForDisplay(S.items).length, takvim,
    sureSatiri: (document.querySelector('#sureList') || {}).textContent || '' };
});
kontrol('Görünüm katmanı aynı olayı bir kez gösterir', gorunum.tekil === 1, JSON.stringify(gorunum));

await tarayici.close();
console.log(`\nH testleri: ${hata ? hata + ' KALDI' : 'tamamı GEÇTİ'}`);
process.exit(hata ? 1 : 0);
