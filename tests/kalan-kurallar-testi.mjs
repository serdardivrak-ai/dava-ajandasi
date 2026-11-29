// PAKET C — kalan düzeltme kurallarının testi: klasör yönlendirmesi, izin
// yönlendirmesi, sessiz hata kaydı ve uzun işlemde çift tıklama koruması.
// Yalnız uydurma veri kullanır. Çalıştırma: node tests/kalan-kurallar-testi.mjs
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

function kurulum(cfg) {
  const kayit = [];
  window.__kalan = { kayit };
  if (!cfg.eklentiler) {
    window.Capacitor = { isNative: false, Plugins: {} };
    return;
  }
  const sar = (ad, o) => new Proxy(o, {
    get(h, k) {
      const v = h[k];
      return typeof v === 'function'
        ? (...a) => { kayit.push(ad + '.' + String(k)); return v.apply(h, a); }
        : v;
    }
  });
  const izin = (deger, anahtar) => ({
    async checkPermissions() { return { [anahtar]: cfg[deger] ? 'denied' : 'granted' }; },
    async requestPermissions() { return { [anahtar]: cfg[deger] ? 'denied' : 'granted' }; }
  });
  const CalendarReader = {
    ...izin('calDenied', 'calendar'),
    async listCalendars() { return { calendars: [{ id: '1', displayName: 'Örnek takvim', isLocal: true }] }; },
    async listEvents() { return { events: [] }; }
  };
  const LocalNotifications = {
    ...izin('notifDenied', 'display'),
    async createChannel() { return {}; },
    async getPending() { return { notifications: [] }; },
    async cancel() { return {}; },
    async schedule() { return {}; }
  };
  const ContactsReader = {
    ...izin('contactsDenied', 'contacts'),
    async listEmailContacts() { return { contacts: [{ id: 'c1', name: 'Örnek Kişi', email: 'ornek@example.com' }] }; },
    async openEmailDraft() { return { ok: true }; },
    addListener() { return { remove() {} }; }
  };
  const DocumentFolder = {
    async pickFolder() { return { uri: 'content://mock/ajanda', name: 'Ajanda verisi' }; },
    async folderInfo() { return { lastModified: Date.now() }; },
    async readFile() { return { found: false }; },
    async readNewestMatchingFile() { return { found: false }; },
    async listFiles() { return { files: [] }; },
    async writeFile() {
      window.__yedekCagri = (window.__yedekCagri || 0) + 1;
      if (cfg.yavasYedek) await new Promise(r => setTimeout(r, 400));
      return { ok: true };
    },
    async writeBinaryFile() { return { ok: true }; }
  };
  const AppLauncher = {
    async isInstalled() { return { installed: true }; },
    async label() { return { label: 'Örnek' }; },
    async icon() { return { icon: '', color: '#3367D6' }; },
    async openUrl() { return { ok: true }; }
  };
  window.Capacitor = {
    isNative: true,
    Plugins: {
      CalendarReader: sar('CalendarReader', CalendarReader),
      LocalNotifications: sar('LocalNotifications', LocalNotifications),
      ContactsReader: sar('ContactsReader', ContactsReader),
      DocumentFolder: sar('DocumentFolder', DocumentFolder),
      AppLauncher: sar('AppLauncher', AppLauncher),
      WidgetBridge: { async updateSummary() { return { ok: true }; } },
      ShareReceiver: { async getPending() { return null; }, addListener() { return { remove() {} }; } },
      App: { addListener() { return { remove() {} }; } }
    }
  };
}

const tarayici = await chromium.launch();
async function sayfaAc(cfg) {
  const sayfa = await tarayici.newPage();
  const hatalar = [];
  sayfa.on('pageerror', e => hatalar.push(e.message));
  await sayfa.addInitScript(kurulum, cfg);
  await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);
  await sayfa.waitForTimeout(350);
  await sayfa.evaluate(() => {
    const A = window.__ajanda;
    A.S.settings.teamSetupDone = true;
    ['dlg', 'shareDlg', 'emailDlg'].forEach(id => { const d = document.getElementById(id); if (d && d.open) d.close(); });
  });
  sayfa.__hatalar = hatalar;
  return sayfa;
}

// 1) Düz tarayıcı: telefon işlevleri görünür mesajla açıklanır.
{
  const s = await sayfaAc({ eklentiler: false });
  await s.evaluate(() => document.getElementById('calSyncBtn').click());
  await s.waitForTimeout(120);
  let d = await s.evaluate(() => ({ acik: document.getElementById('dlg').open, metin: document.getElementById('dlgBody').textContent }));
  kontrol('Tarayıcıda takvim düğmesi kısa Türkçe uyarı veriyor',
    d.acik && /yalnızca Android uygulamasında/i.test(d.metin), JSON.stringify(d).slice(0, 200));
  await s.evaluate(() => document.getElementById('dlg').close());
  await s.evaluate(() => document.getElementById('calListBtn').click());
  await s.waitForTimeout(120);
  d = await s.evaluate(() => ({ acik: document.getElementById('dlg').open, metin: document.getElementById('dlgBody').textContent }));
  kontrol('Tarayıcıda takvim listesi düğmesi kısa Türkçe uyarı veriyor',
    d.acik && /yalnızca Android uygulamasında/i.test(d.metin), JSON.stringify(d).slice(0, 200));
  kontrol('Tarayıcı senaryosunda sayfa hatası yok', s.__hatalar.length === 0, s.__hatalar.join(' | '));
  await s.close();
}

// 2) Klasör bağlı değil: yönlendirme mesajı + Veri sekmesine git düğmesi.
{
  const s = await sayfaAc({ eklentiler: true });
  const r = await s.evaluate(async () => {
    const A = window.__ajanda;
    const btn = document.getElementById('backupNowBtn');
    btn.style.display = ''; // görünürlüğü test için zorla
    btn.click();
    await new Promise(r => setTimeout(r, 120));
    const dlg = document.getElementById('dlg');
    return {
      acik: dlg.open,
      metin: document.getElementById('dlgBody').textContent,
      rehber: Boolean(document.getElementById('folderGuideBtn')),
      log: (A.S.log || []).some(x => /Önce Veri sekmesinden/.test(x.msg || ''))
    };
  });
  kontrol('Bağlı klasör yokken Veri sekmesi yönlendirmesi gösteriliyor',
    r.acik && /Önce Veri sekmesinden Ajanda verisi klasörünü bağlayın/.test(r.metin), JSON.stringify(r).slice(0, 250));
  kontrol('Yönlendirmede "Veri sekmesine git" düğmesi var ve olay kayda geçti', r.rehber && r.log,
    JSON.stringify(r).slice(0, 250));
  const gidildi = await s.evaluate(async () => {
    document.getElementById('folderGuideBtn').click();
    await new Promise(r => setTimeout(r, 80));
    return { acik: document.getElementById('dlg').open, veri: document.getElementById('veri').classList.contains('on') };
  });
  kontrol('Düğme mevcut pencereyi kapatıp Veri sekmesini açıyor', !gidildi.acik && gidildi.veri, JSON.stringify(gidildi));
  const geri = await s.evaluate(async () => {
    const r = await window.__ajanda.restoreFromFolder();
    await new Promise(r => setTimeout(r, 80));
    return { err: r.err || '', metin: document.getElementById('dlgBody').textContent };
  });
  kontrol('Yedekten geri yükleme de aynı yönlendirmeyi veriyor',
    /Önce Veri sekmesinden/.test(geri.err) && /Veri sekmesine git/.test(geri.metin), JSON.stringify(geri).slice(0, 250));
  kontrol('Klasör senaryosunda sayfa hatası yok', s.__hatalar.length === 0, s.__hatalar.join(' | '));
  await s.close();
}

// 3) İzin reddi: Ayarlar yolu gösteriliyor.
{
  const s = await sayfaAc({ eklentiler: true, calDenied: true, notifDenied: true, contactsDenied: true });
  await s.evaluate(() => document.getElementById('calSyncBtn').click());
  await s.waitForTimeout(180);
  const cal = await s.evaluate(() => ({
    durum: document.getElementById('calStatus').textContent,
    metin: document.getElementById('dlgBody').textContent
  }));
  kontrol('Takvim izni reddinde Ayarlar yolu gösteriliyor',
    /Ayarlar > Uygulamalar > Dava Ajandası > İzinler/.test(cal.durum) &&
    /Ayarlar > Uygulamalar > Dava Ajandası > İzinler/.test(cal.metin), JSON.stringify(cal).slice(0, 300));
  await s.evaluate(() => document.getElementById('dlg').close());
  await s.evaluate(() => document.getElementById('notifRefreshBtn').click());
  await s.waitForTimeout(180);
  const notif = await s.evaluate(() => document.getElementById('notifStatus').textContent);
  kontrol('Bildirim izni reddinde Ayarlar yolu gösteriliyor',
    /Ayarlar > Uygulamalar > Dava Ajandası > İzinler/.test(notif), notif);
  await s.evaluate(async () => {
    const d = document.getElementById('dlg'); if (d.open) d.close();
    await window.__ajanda.openContactsMultiPicker({ title: 'Örnek kişi seç' });
  });
  await s.waitForTimeout(120);
  const kisi = await s.evaluate(() => document.getElementById('dlgBody').textContent);
  kontrol('Kişiler izni reddinde Ayarlar yolu gösteriliyor',
    /Ayarlar > Uygulamalar > Dava Ajandası > İzinler/.test(kisi), kisi.slice(0, 250));
  kontrol('İzin senaryosunda sayfa hatası yok', s.__hatalar.length === 0, s.__hatalar.join(' | '));
  await s.close();
}

// 4) Uzun işlemde "Çalışıyor…" ve çift tıklama koruması.
{
  const s = await sayfaAc({ eklentiler: true, yavasYedek: true });
  await s.evaluate(() => {
    const A = window.__ajanda;
    A.S.settings.folderUri = 'content://mock/ajanda';
    A.refreshNativeUI();
    window.__yedekCagri = 0;
  });
  const anlik = await s.evaluate(() => {
    const b = document.getElementById('backupNowBtn');
    b.click(); b.click(); // ikinci tıklama busy iken yok sayılmalı
    return { disabled: b.disabled, metin: b.textContent };
  });
  kontrol('Uzun işlemde düğme devre dışı ve "Çalışıyor…" yazıyor',
    anlik.disabled && /Çalışıyor/.test(anlik.metin), JSON.stringify(anlik));
  await s.waitForTimeout(650);
  const son = await s.evaluate(() => ({
    disabled: document.getElementById('backupNowBtn').disabled,
    metin: document.getElementById('backupNowBtn').textContent,
    cagri: window.__yedekCagri || 0,
    log: (window.__ajanda.S.log || []).some(x => /Otomatik yedek güncellendi/.test(x.msg || ''))
  }));
  kontrol('İşlem bitince düğme eski hâline dönüyor', !son.disabled && /Şimdi yedekle/.test(son.metin), JSON.stringify(son));
  kontrol('Çift tıklamada yedek yalnız bir kez yazılıyor', son.cagri === 1, String(son.cagri));
  kontrol('Yedek işlemi günlüğe kaydediliyor', son.log, JSON.stringify(son).slice(0, 250));
  kontrol('Uzun işlem senaryosunda sayfa hatası yok', s.__hatalar.length === 0, s.__hatalar.join(' | '));
  await s.close();
}

await tarayici.close();
console.log(hata ? hata + ' kontrol kaldı.' : 'Tüm kontroller geçti.');
if (hata) process.exit(1);
