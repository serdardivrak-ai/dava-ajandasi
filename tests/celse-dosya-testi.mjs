// Celse satırından dava dosyasına doğrudan geçiş + geri dönüş.
// Yalnız uydurma "Örnekköy …" verisi kullanır; gerçek ad/esas/mahkeme yazılmaz.
// Çalıştırma: node tests/celse-dosya-testi.mjs
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

const gun = n => {
  const d = new Date(); d.setDate(d.getDate() + n);
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const bugun = gun(0);

const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
let pageErrors = 0;
sayfa.on('pageerror', e => { pageErrors++; console.log('  [sayfa hatası] ' + e.message); });
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);
await sayfa.waitForFunction(() => window.__ajanda && window.__ajanda.S);

const csv = [
  'Tarih,Saat,Başlık,Yer,Açıklama',
  `${gun(0)},10:30,Duruşma — Örnekköy 3. Asliye Hukuk Mahkemesi — 2025/101,,`,
  `${gun(1)},09:40,Duruşma — Örnekköy 7. Asliye Ceza Mahkemesi — 2026/55,,`,
  `${gun(2)},10:00,Ön İnceleme — Örnekköy 2. İş Mahkemesi — 2026/12,,`,
  `${gun(3)},11:00,Duruşma,,`
].join('\n');

const kayitlar = await sayfa.evaluate(([csvText]) => {
  const A = window.__ajanda, S = A.S;
  localStorage.clear();
  S.items.length = 0; S.cases = {}; S.clients = {}; S.notes.length = 0; S.log.length = 0;
  S.backup = null;
  A.importRows(A.parseCSV(csvText));
  A.setView('ozet');
  return S.items.map(i => ({ id: i.id, type: i.type, date: i.date, title: i.title, court: i.court, no: i.no, caseKey: i.caseKey }));
}, [csv]);

const idOf = no => (kayitlar.find(x => x.no === no) || {}).id;
const idOfBaslik = parça => (kayitlar.find(x => String(x.title || '').includes(parça)) || {}).id;
const id101 = idOf('2025/101');
const id55 = idOf('2026/55');
const id12 = idOf('2026/12');
const idDurusma = idOfBaslik('Duruşma') && kayitlar.find(x => !x.court)?.id;

// 1) Düğme varlığı
const duzmeler = await sayfa.evaluate(ids => {
  const out = {};
  for (const [ad, id] of Object.entries(ids)) {
    out[ad] = Boolean(document.querySelector(`[data-open-file="${id}"]`));
  }
  out.toplam = document.querySelectorAll('[data-open-file]').length;
  return out;
}, { id101, id55, id12, idDurusma });
kontrol('1) Mahkemesi belli üç kayıtta "Dosyayı aç" var', duzmeler.id101 && duzmeler.id55 && duzmeler.id12, JSON.stringify(duzmeler));
kontrol('1) Mahkemesiz "Duruşma" satırında düğme yok', duzmeler.idDurusma === false, JSON.stringify(duzmeler));
kontrol('1) Toplam üç "Dosyayı aç" düğmesi', duzmeler.toplam === 3, String(duzmeler.toplam));

// 2) Doğrudan dava kartı
await sayfa.locator(`[data-open-file="${id101}"]`).click();
let dlg = await sayfa.evaluate(() => {
  const d = document.getElementById('dlg');
  return { open: Boolean(d && d.open), text: document.getElementById('dlgBody').textContent || '', hasDate: Boolean(document.getElementById('eDate')) };
});
kontrol('2) 2025/101 → dava kartı açıldı (mahkeme + esas no, #eDate yok)',
  dlg.open && dlg.text.includes('Örnekköy 3. Asliye Hukuk Mahkemesi') && dlg.text.includes('2025/101') && !dlg.hasDate,
  JSON.stringify({ open: dlg.open, hasDate: dlg.hasDate }));

// 3) Celseye dön
kontrol('3) "← Celseye dön" düğmesi var', Boolean(await sayfa.locator('#cBackItem').count()));
await sayfa.locator('#cBackItem').click();
dlg = await sayfa.evaluate(() => ({ hasDate: Boolean(document.getElementById('eDate')), tarih: (document.getElementById('eDate') || {}).value || '', hasCase: Boolean(document.getElementById('eCase')) }));
kontrol('3) Dönüş celse penceresini açar (#eDate = bugün, Dava kartı var)',
  dlg.hasDate && dlg.tarih === bugun && dlg.hasCase, JSON.stringify(dlg));

// 4) Celse penceresinden Dava kartı
await sayfa.locator('#eCase').click();
dlg = await sayfa.evaluate(() => ({ hasDate: Boolean(document.getElementById('eDate')), back: Boolean(document.getElementById('cBackItem')) }));
kontrol('4) "Dava kartı" → yine dava kartı ve geri dönüş var', !dlg.hasDate && dlg.back, JSON.stringify(dlg));

// Kapat
async function kapat() { await sayfa.locator('#dlgBody [data-close]').first().click(); }
await kapat();

// 5) Diğer celseden aç, sonra doğrudan dava kartı → dönüş yok
await sayfa.locator(`[data-open-file="${id55}"]`).click();
const back55 = Boolean(await sayfa.locator('#cBackItem').count());
await kapat();
await sayfa.evaluate(() => window.__ajanda.setView('davalar'));
await sayfa.locator('.case[data-case]').first().click();
const backDirekt = Boolean(await sayfa.locator('#cBackItem').count());
await kapat();
kontrol('5) 2026/55 celsesinden dönüş var; doğrudan dava kartında dönüş yok', back55 === true && backDirekt === false, JSON.stringify({ back55, backDirekt }));

// 6) Bayat caseKey onarımı
const onarim = await sayfa.evaluate(([id]) => {
  const A = window.__ajanda, S = A.S;
  const it = S.items.find(i => i.id === id);
  it.caseKey = 'yok|2026/12';
  const cozulen = A.resolveItemCaseKey(it);
  const dogru = Object.keys(S.cases).find(k => S.cases[k] && String(S.cases[k].no || '').replace(/\s*\/\s*/, '/').trim() === '2026/12');
  const ok = A.openCaseFromItem(id);
  return { cozulen, dogru, esit: cozulen === dogru, ok, sonraki: it.caseKey, kurtarıldı: it.caseKey === dogru };
}, [id12]);
kontrol('6) Bayat caseKey çözülür, openCaseFromItem true döner ve bağlantı onarılır',
  onarim.esit && onarim.ok === true && onarim.kurtarıldı, JSON.stringify(onarim));
await kapat();

// 7) Belirsiz eşleşme
const belirsiz = await sayfa.evaluate(([id, idDurusma]) => {
  const A = window.__ajanda, S = A.S;
  const yeniK = A.caseKey('Örnekköy 9. Asliye Ceza Mahkemesi', '2026/55');
  S.cases[yeniK] = { court: 'Örnekköy 9. Asliye Ceza Mahkemesi', no: '2026/55', parties: [], otherParties: [], actions: [] };
  const it = S.items.find(i => i.id === idDurusma);
  it.court = ''; it.no = '2026/55'; it.caseKey = null;
  const cozum = A.resolveItemCaseKey(it);
  A.setView('ozet');
  return { cozum, button: Boolean(document.querySelector(`[data-open-file="${idDurusma}"]`)) };
}, [id55, idDurusma]);
kontrol('7) Aynı esas no iki dosyada → çözücü null, düğme yok', belirsiz.cozum === null && belirsiz.button === false, JSON.stringify(belirsiz));

// 8) Köprü toast'ı
const toast = await sayfa.evaluate(async () => {
  let launch = 0;
  const sar = (ad, o) => new Proxy(o, { get: (t, k) => { if (k === 'ads') return []; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
  window.Capacitor = {
    isNative: true,
    Plugins: {
      AppLauncher: sar('AppLauncher', {
        async isInstalled() { return { installed: true }; },
        async label() { return { label: 'e-Duruşma' }; },
        async icon() { return { icon: '', color: '#3367D6' }; },
        async openUrl() { return { ok: true }; },
        async launch() { launch++; return { ok: true }; }
      }),
      Clipboard: sar('Clipboard', { async write() { return {}; } })
    }
  };
  await window.__ajanda.launchBridge('edurusma', 'Örnekköy 3. Asliye Hukuk Mahkemesi', '2025/101');
  return { launch, text: document.getElementById('toast').textContent || '' };
});
kontrol('8) launch bir kez çağrıldı, toast "2025/101 panoya kopyalandı" içeriyor',
  toast.launch === 1 && toast.text.includes('2025/101 panoya kopyalandı'), JSON.stringify(toast));

// 9) Sayfa hatası yok
kontrol('9) pageerror sayısı sıfır', pageErrors === 0, String(pageErrors));

await tarayici.close();
console.log(hata ? `\nKALDI: ${hata}` : '\nTüm celse-dosya kontrolleri geçti.');
process.exit(hata ? 1 : 0);
