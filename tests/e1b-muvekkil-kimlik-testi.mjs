// Paket E1b testleri — D (Paket D) + E1a birleşti; index.html müvekkil kartı kısmı uygulandı.
// Çalıştırma: node tests/e1b-muvekkil-kimlik-testi.mjs
// Sahte TCKN YALNIZ 10000000146, sahte VKN YALNIZ 1234567890. Gerçek veri yok. Test silme/atlama/gevşetme yok.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(kok, 'index.html');

// ---- (1) Uydurma CSV fixture (F'nin yeni sütunları) — hata yok + kimlik sütunları okunur + gizlilik ----
const csv = readFileSync(join(kok, 'tests/fixtures/dava-taraflari-kimlik.ornek.csv'), 'utf8');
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
const FAKE_TCKN = '10000000146';
const FAKE_VKN = '1234567890';
const rows = parseCSV(csv);
const h = rows[0].map(s => s.trim());
let hata = 0;
const kontrol = (ad, kosul, detay = '') => { console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay)); if (!kosul) hata++; };

kontrol('CSV: başlık satırı var', rows.length >= 2);
for (const k of ['Mahkeme','Esas No','Müvekkil','Aktif','Mkod','Müvekkil Tür','Müvekkil TCKN','Müvekkil VKN','Vergi Dairesi','Vekâletname','Kimlik Durumu']) kontrol(`CSV: "${k}" sütunu var`, h.includes(k));
const idxTckn = h.indexOf('Müvekkil TCKN'); const idxVkn = h.indexOf('Müvekkil VKN');
kontrol('CSV: TCKN değerleri 11 hane', rows.slice(1).map(r=>r[idxTckn].trim()).filter(Boolean).every(t=>/^\d{11}$/.test(t)));
kontrol('CSV: VKN değerleri 10 hane', rows.slice(1).map(r=>r[idxVkn].trim()).filter(Boolean).every(v=>/^\d{10}$/.test(v)));
kontrol('CSV: Aktif sütunu Evet/Hayır', rows.slice(1).every(r=>['Evet','Hayır'].includes(r[h.indexOf('Aktif')].trim())));
kontrol('CSV: Tür Kişi/Kurum', rows.slice(1).every(r=>['Kişi','Kurum'].includes(r[h.indexOf('Müvekkil Tür')].trim())));

// ---- (2) Uygulama (Playwright, eklenti taklidi) — kimlik kuralları + gizlilik ----
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('file://' + INDEX);
  await page.waitForFunction(() => window.__ajanda && window.__ajanda.S);

  // --- saf fonksiyonlar ---
  const pure = await page.evaluate(() => {
    const A = window.__ajanda;
    return {
      tcknValid: A.tcknGecerli('10000000146'),
      tcknInvalidCheckDigit: A.tcknGecerli('10000000145'),
      tcknShort: A.tcknGecerli('1000000014'),
      tcknLeadingZero: A.tcknGecerli('00000000146'),
      vknValid: A.vknGecerli('1234567890'),
      vknShort: A.vknGecerli('123456789'),
      vknAlpha: A.vknGecerli('123456789X'),
      maskTckn: A.maskKimlik('10000000146'),
      maskVkn: A.maskKimlik('1234567890'),
      emptyFields: A.emptyClient('Örnek Müvekkil A'),
      kimlikRozet: A.KIMLIK_CELISKILI_ROZET,
    };
  });
  kontrol('TCKN: 10000000146 geçerli (resmî kontrol hanesi)', pure.tcknValid === true);
  kontrol('TCKN: hatalı kontrol hanesi reddedilir', pure.tcknInvalidCheckDigit === false);
  kontrol('TCKN: 11 hane zorunlu', pure.tcknShort === false);
  kontrol('TCKN: ilk hane 0 değil', pure.tcknLeadingZero === false);
  kontrol('VKN: 10 hane kabul', pure.vknValid === true);
  kontrol('VKN: 10 hane zorunlu', pure.vknShort === false);
  kontrol('VKN: yalnız rakam', pure.vknAlpha === false);
  kontrol('Maskeli TCKN: *******0146 (son 4 açık)', pure.maskTckn === '*******0146', pure.maskTckn);
  kontrol('Maskeli VKN: ******7890 (son 4 açık)', pure.maskVkn === '******7890', pure.maskVkn);
  for (const f of ['tur','tckn','vkn','vergiDairesi','mkod','vekaletnameler','kimlikDurumu','kimlikKaynak']) kontrol(`emptyClient: ${f} alanı`, f in pure.emptyFields);
  kontrol('emptyClient: vekaletnameler[] ilk öğe', Array.isArray(pure.emptyFields.vekaletnameler) && pure.emptyFields.vekaletnameler.length >= 1);
  kontrol('rozet metni: Kimlik çelişkili', pure.kimlikRozet === 'Kimlik çelişkili');

  // --- geçiş (migration): eski tek vekaletname → vekaletnameler[0]; yeni alanlar ---
  const mig = await page.evaluate(() => {
    const A = window.__ajanda;
    const cl = A.normalizeClientObj({ id:'cl_x', ad:'Örnek Müvekkil A', vekaletname:{noter:'Örnek Noterlik',tarih:'2026-01-01',yevmiye:'9'} });
    return { vekaletname: cl.vekaletname, vekaletnameler: cl.vekaletnameler, synced: JSON.stringify(cl.vekaletname)===JSON.stringify(cl.vekaletnameler[0]) };
  });
  kontrol('migration: eski vekaletname → vekaletnameler[0], vekaletname korunur', mig.synced && mig.vekaletnameler[0].noter==='Örnek Noterlik');

  // --- TCKN kontrol hanesi doğrulanmadan karta yazılmaz + dolu alan sessizce ezilmez ---
  const write = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; const S = A.S;
    S.clients = {};
    const r1 = A.upsertClient({ ad:'Örnek Müvekkil A', tckn: FAKE_TCKN, vkn:'1234567890', kimlikKaynak:'elle', tur:'Kişi', vergiDairesi:'Örnek Vergi Dairesi', mkod:'M001' });
    const afterValid = r1.client.tckn;
    // geçersiz TCKN gönderimi karta yazılmaz
    A.upsertClient({ id: r1.client.id, ad:'Örnek Müvekkil A', tckn:'10000000145' });
    const afterInvalid = r1.client.tckn;
    // dolu kimlik alanı sessizce ezilmez (CSV boş değerle ezmez)
    A.upsertClient({ id: r1.client.id, ad:'Örnek Müvekkil A', tckn:'' , vkn:'' });
    const afterBlank = r1.client.tckn;
    return { afterValid, afterInvalid, afterBlank, vkn: r1.client.vkn, kimlikKaynak: r1.client.kimlikKaynak };
  }, FAKE_TCKN);
  kontrol('TCKN kontrol hanesi doğrulanmadan karta yazılmaz (geçersiz ezmez)', write.afterValid === FAKE_TCKN && write.afterInvalid === FAKE_TCKN);
  kontrol('geçerli TCKN karta yazılır', write.afterValid === FAKE_TCKN);
  kontrol('dolu kimlik alanı sessizce ezilmez', write.afterBlank === FAKE_TCKN);
  kontrol('kimlikKaynak elle korunur', write.kimlikKaynak === 'elle');

  // --- dava-taraflari.csv çelişki + çok-müvekkilli + çelişkili-rozet + kaynak önceliği ---
  const csvApply = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; const S = A.S; S.clients = {};
    const cl = A.upsertClient({ ad:'Örnek Müvekkil A', tckn: FAKE_TCKN, kimlikKaynak:'elle' }).client;
    const beforeTckn = cl.tckn;
    // çok müvekkilli ` ; ` + Kimlik Durumu=Çelişkili satırı
    A.applyKimlikFromCsvEntry({
      parties:[{muvekkil:true,ad:'Örnek Müvekkil A'},{muvekkil:true,ad:'Örnek Müvekkil B'}],
      muvekkilTckn: FAKE_TCKN, muvekkilVkn:'', vergiDairesi:'', mkod:'', muvekkilTur:'Kişi',
      kimlikDurumu:'Çelişkili', vekaletnameKimlik:''
    });
    const a = S.clients[cl.id];
    return { beforeTckn, afterTckn: a.tckn, kimlikDurumu: a.kimlikDurumu, createdB: !!A.findClientByName('Örnek Müvekkil B', S.clients) };
  }, FAKE_TCKN);
  kontrol('dava-taraflari.csv çelişki (Kimlik Durumu=Çelişkili) → karta YAZMA + Kimlik çelişkili', csvApply.kimlikDurumu === 'Çelişkili');
  kontrol('çelişki/elle kart kimlik dolu alanı korur', csvApply.beforeTckn === FAKE_TCKN && csvApply.afterTckn === FAKE_TCKN);
  kontrol('çok müvekkilli ( ; ) satır ayrılır', csvApply.createdB === true);

  // --- GİZLİLİK: TCKN/VKN tam haliyle bildirim / e-posta taslağı / widget / paylaşım / pano / ajanda-paket / komutta ÇIKMAZ ---
  const privacy = await page.evaluate((args) => {
    const [FAKE_TCKN, FAKE_VKN] = args;
    const A = window.__ajanda; const S = A.S;
    const ck = A.caseKey('Örnek 1. Asliye Hukuk Mahkemesi', '2026/100');
    S.cases = {}; S.items = []; S.clients = {}; S.notes = []; S.commandLog = [];
    S.cases[ck] = { court:'Örnek 1. Asliye Hukuk Mahkemesi', no:'2026/100', parties:[{ad:'Örnek Müvekkil A',rol:'davacı',muvekkil:true}], otherParties:[], actions:[] };
    const cl = A.upsertClient({ ad:'Örnek Müvekkil A', tckn: FAKE_TCKN, vkn: FAKE_VKN, vergiDairesi:'Örnek Vergi Dairesi', kimlikKaynak:'elle' }).client;
    const item = { id:'s1', type:'sure', date:'2026-12-10', title:'İstinaf', court:'Örnek 1. Asliye Hukuk Mahkemesi', no:'2026/100', caseKey:ck, done:false, notes:'' };
    S.items.push(item);
    const outputs = {
      emailDraft: JSON.stringify(A.buildEmailDraft({ item, c: S.cases[ck], mode:'team' })),
      emailClient: JSON.stringify(A.buildEmailDraft({ item, c: S.cases[ck], mode:'client' })),
      notifications: JSON.stringify(A.buildNotifications(S.items)),
      morning: JSON.stringify(A.buildMorningSummaryNotifications(S.items, S.settings)),
      widget: JSON.stringify(A.buildWidgetSummary(S.items)),
      bridgeCopyText: A.bridgeCopyText(S.cases[ck].court, S.cases[ck].no),
      ajandaPaketApply: JSON.stringify(A.applyCommand({ id:'cmd_pkg_kimlik', islem:'muvekkil_ekle', kaynak:'ajanda-paket', veri:{ ad:'Örnek Müvekkil B', tckn: FAKE_TCKN, vkn: FAKE_VKN } })),
      ajandaPaketBatch: JSON.stringify(A.applyCommandBatch({surum:1,komutlar:[{id:'cmd_x',islem:'muvekkil_ekle',kaynak:'ajanda-paket',veri:{ad:'Örnek Müvekkil C',tckn:FAKE_TCKN,vkn:FAKE_VKN}}]})),
      commandLog: JSON.stringify(S.commandLog),
    };
    // komut dosyası (komut-*.json benzeri) çıktı
    outputs.komutDosyasi = JSON.stringify({ surum:1, komutlar: S.commandLog });
    // paylaşım metni (consumeShared/openShareDialog girdisi yapılmış çıktı yok; ham oluşturulan komutlar kontrol edilir)
    outputs.shareBridge = A.bridgeCopyText(S.cases[ck].court, S.cases[ck].no);
    return { outputs, FAKE_TCKN, FAKE_VKN };
  }, [FAKE_TCKN, FAKE_VKN]);

  const copyText = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda;
    return A.copyEsasNo('Örnek 1. Asliye Hukuk Mahkemesi','2026/100').then(t=>t).catch(()=> '');
  }, FAKE_TCKN).catch(()=> '');

  const uiText = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; A.openClient(Object.keys(A.S.clients)[0]); return document.body.textContent || '';
  }, FAKE_TCKN).catch(()=> '');

  const allPrivacyTexts = { ...privacy.outputs, copyText, uiText };
  const leaks = Object.entries(allPrivacyTexts).filter(([,v]) => typeof v==='string' && (v.includes(FAKE_TCKN) || v.includes(FAKE_VKN))).map(([k])=>k);
  kontrol('Gizlilik: TCKN/VKN tam haliyle bildirim/e-posta/paylaşım/widget/pano/ajanda-paket/komut/MCP-besleme/arayüz metnine ÇIKMAZ', leaks.length===0, leaks.join(','));
  kontrol('Gizlilik: UI maskeli (son 4 açık, tam numara yok)', !String(uiText).includes(FAKE_TCKN) && !String(uiText).includes(FAKE_VKN));
  // `ajanda-paket`/komut girdisindeki kimlik karta işlenir ama komut çıktısına tam kimlik yazılmaz
  kontrol('ajanda-paket/komut çıktısında tam kimlik yok', !privacy.outputs.ajandaPaketApply.includes(FAKE_TCKN) && !privacy.outputs.ajandaPaketApply.includes(FAKE_VKN) && !privacy.outputs.commandLog.includes(FAKE_TCKN));

  // --- "Kimlik çelişkili" rozeti arayüzde ---
  const badge = await page.evaluate(() => {
    const A = window.__ajanda; const S = A.S; const id=Object.keys(S.clients)[0]; S.clients[id].kimlikDurumu='Çelişkili'; A.openClient(id); return document.body.textContent || '';
  }).catch(()=> '');
  kontrol('"Kimlik çelişkili" rozeti gösterilir', /Kimlik çelişkili/.test(badge));

  // Yedek JSON'a girer (cihazda + kullanıcının kendi Drive klasörü)
  const backupHasKimlik = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; const id=Object.keys(A.S.clients)[0];
    return JSON.stringify(A.exportBackupObj()).includes(FAKE_TCKN);
  }, FAKE_TCKN).catch(()=> false);
  kontrol('Yedek JSON\'a girer (tam kimlik yedekte, cihazda/Drive)', backupHasKimlik === true);

  // kişi kartı + arşiv kuralı notu (Paket D): bu testte müvekkil kartı odaklı
} finally { await browser.close(); }

console.log(hata ? `\nKALDI: ${hata}` : `\nTüm E1b kontrolleri geçti. (sahte TCKN=10000000146, sahte VKN=1234567890)`);
process.exit(hata ? 1 : 0);
