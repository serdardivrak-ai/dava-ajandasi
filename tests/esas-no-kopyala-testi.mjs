// "Esas noyu kopyala" düzeltmesi: Capacitor WebView'da pano API'leri güvenilir değildir.
// Yerel ClipboardWriter eklentisi önce denenir; yoksa resmî Clipboard eklentisi,
// gerçek tarayıcıda ise web API'leri kullanılır. Yalnız uydurma veri kullanılır.
// Çalıştırma: node tests/esas-no-kopyala-testi.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

const COURT = 'Örnek 7. Asliye Ceza Mahkemesi';
const NO = '2026/55';
const BEKLENEN = COURT + ' ' + NO;

async function senaryo(cfg) {
  const tarayici = await chromium.launch();
  const sayfa = await tarayici.newPage();
  const hatalar = [];
  sayfa.on('pageerror', e => hatalar.push(e.message));
  await sayfa.addInitScript(({ writer, resmi, native }) => {
    window.__yazilan = [];
    window.__webCagri = 0;
    const plugins = {};
    if (writer === 'ok') plugins.ClipboardWriter = { copyText: async ({ string }) => {
      window.__yazilan.push(['writer', string]); return { ok: true };
    } };
    if (writer === 'reject') plugins.ClipboardWriter = { copyText: async () => { throw new Error('Pano hazır değil.'); } };
    if (resmi === 'ok') plugins.Clipboard = { write: async ({ string }) => {
      window.__yazilan.push(['resmi', string]); return { ok: true };
    } };
    if (native) window.Capacitor = { isNative: true, platform: 'android', Plugins: plugins };
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async t => { window.__webCagri++; window.__yazilan.push(['web', t]); } },
      configurable: true
    });
    document.execCommand = cmd => { window.__webCagri++; window.__yazilan.push(['exec', cmd]); return true; };
  }, cfg);
  await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);
  const sonuc = await sayfa.evaluate(async ({ court, no }) => {
    const A = window.__ajanda;
    A.S.cases['ck'] = { court, no, parties: [], otherParties: [], actions: [] };
    A.setView('davalar');
    document.querySelector('[data-v="davalar"]').click();
    document.querySelector('#caseList .case').click();
    await new Promise(r => setTimeout(r, 60));
    const btn = document.querySelector('#dlg [data-bridge-copy]');
    if (btn) btn.click();
    await new Promise(r => setTimeout(r, 120));
    return {
      btn: Boolean(btn),
      yazilan: window.__yazilan,
      webCagri: window.__webCagri,
      toast: document.getElementById('toast').textContent,
      dlg: document.getElementById('dlgBody').textContent,
      log: (A.S.log || []).some(x => /Esas no kopyalanamadı/.test(x.msg || ''))
    };
  }, { court: COURT, no: NO });
  await tarayici.close();
  return { ...sonuc, hatalar };
}

// 1) Yerel eklenti var: yalnız o çağrılır, doğru metin yazılır.
{
  const r = await senaryo({ writer: 'ok', resmi: 'ok', native: true });
  kontrol('Düğme çiziliyor', r.btn);
  kontrol('Yerel pano eklentisi doğru esas no ile çağrılıyor',
    r.yazilan.length === 1 && r.yazilan[0][0] === 'writer' && r.yazilan[0][1] === BEKLENEN,
    JSON.stringify(r.yazilan));
  kontrol('Başka pano yolu kullanılmıyor', r.webCagri === 0, String(r.webCagri));
  kontrol('"Kopyalandı" bildirimi gösteriliyor', /kopyalandı/.test(r.toast), r.toast);
  kontrol('Hata kaydı oluşmuyor', !r.log && !/kopyalanamadı/.test(r.dlg), r.dlg.slice(0, 120));
  kontrol('Sayfa hatası yok', r.hatalar.length === 0, r.hatalar.join(' | '));
}

// 2) Yerel eklenti reddederse resmî eklenti devreye girer.
{
  const r = await senaryo({ writer: 'reject', resmi: 'ok', native: true });
  kontrol('Yerel eklenti hata verdiğinde resmî eklenti kullanılıyor',
    r.yazilan.length === 1 && r.yazilan[0][0] === 'resmi' && r.yazilan[0][1] === BEKLENEN,
    JSON.stringify(r.yazilan));
  kontrol('WebView pano API\'leri çağrılmıyor', r.webCagri === 0, String(r.webCagri));
  kontrol('Sayfa hatası yok', r.hatalar.length === 0, r.hatalar.join(' | '));
}

// 3) Eklentiler yokken sessiz "başarı" yok: görünür uyarı + kayıt, esas no gösterilir.
{
  const r = await senaryo({ writer: 'none', resmi: 'none', native: true });
  kontrol('Pano API\'leri hiç çağrılmıyor (WebView kapanma/gezinme yok)', r.webCagri === 0, String(r.webCagri));
  kontrol('Türkçe hata bildirimi gösteriliyor', /kopyalanamadı/.test(r.toast), r.toast);
  kontrol('Uyarı olay kaydına yazılıyor', r.log, String(r.log));
  kontrol('Kopyalanamayan esas no kullanıcıya gösteriliyor', r.dlg.includes(BEKLENEN), r.dlg.slice(0, 160));
  kontrol('Sayfa hatası yok', r.hatalar.length === 0, r.hatalar.join(' | '));
}

// 4) Gerçek tarayıcıda Capacitor yoksa web panosu kullanılır.
{
  const r = await senaryo({ writer: 'none', resmi: 'none', native: false });
  kontrol('Tarayıcıda navigator.clipboard kullanılıyor',
    r.yazilan.length === 1 && r.yazilan[0][0] === 'web' && r.yazilan[0][1] === BEKLENEN,
    JSON.stringify(r.yazilan));
  kontrol('Hata gösterilmiyor', !/kopyalanamadı/.test(r.toast), r.toast);
  kontrol('Sayfa hatası yok', r.hatalar.length === 0, r.hatalar.join(' | '));
}

// 5) Yerel eklenti kaynağı: kayıt, ana iş parçacığı, pano yazımı ve hata yakalama.
{
  const java = readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/ClipboardWriterPlugin.java'), 'utf8');
  const main = readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/MainActivity.java'), 'utf8');
  kontrol('Eklenti ClipboardWriter adıyla tanımlı', java.includes('@CapacitorPlugin(name = "ClipboardWriter")'));
  kontrol('MainActivity eklentiyi kaydediyor', main.includes('registerPlugin(ClipboardWriterPlugin.class);'));
  kontrol('copyText yöntemi var', /@PluginMethod\s+public void copyText\(/.test(java));
  kontrol('Android panosuna yazıyor', java.includes('setPrimaryClip(') && java.includes('ClipData.newPlainText('));
  kontrol('Pano işlemi ana iş parçacığında', java.includes('runOnUiThread('));
  kontrol('Boş activity ve beklenmeyen hata denetimi var',
    java.includes('getActivity() == null') && /catch \(Exception ex\)/.test(java) && java.includes('call.reject('));
  kontrol('Ağ isteği yapmıyor', !/HttpURLConnection|OkHttp|Retrofit/.test(java));
}

console.log(hata ? hata + ' kontrol kaldı.' : 'Tüm kontroller geçti.');
if (hata) process.exit(1);
