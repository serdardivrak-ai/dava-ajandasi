// PAKET C — bütün düğme ve panellerin otomatik taraması.
// Yalnız uydurma (demo) veri kullanır; gerçek müvekkil verisi okumaz/yazmaz.
// Çalıştırma: node tests/dugme-taramasi.mjs
// Çıktı: docs/DUGME-ENVANTERI.md
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const HIZLI = process.env.TARAMA_HIZLI === '1';
const BEKLEME = HIZLI ? 40 : 1500;
const GORUNUMLER = HIZLI ? ['ozet'] : ['ozet', 'takvim', 'davalar', 'muvekkiller', 'notlar', 'sureler', 'veri', 'botlar'];
const SENARYOLAR = [
  { id: 'bagli', kod: 'A', ad: 'A — bütün eklentiler bağlı ve izinli' },
  { id: 'klasor-yok', kod: 'B', ad: 'B — eklentiler var, Ajanda verisi klasörü bağlı değil' },
  { id: 'tarayici', kod: 'C', ad: 'C — düz tarayıcı (yerel eklenti yok)' }
].filter(s => !HIZLI || s.id === 'bagli');
// Sayfa başlamadan önce çalışır: ölçüm sayaçları + taklit eklentiler.
function kurulum(senaryo) {
  const yikici = new Set(['wipe', 'eDel', 'cDel', 'clearDir', 'undoImport', 'clArchive', 'nArchive']);
  const t = {
    hatalar: [], pluginCagri: [], degisim: 0, toast: 0, dialog: 0, intent: 0, indirme: 0, formChange: 0,
    sifirla() {
      this.hatalar = []; this.pluginCagri = [];
      this.degisim = 0; this.toast = 0; this.dialog = 0; this.intent = 0; this.indirme = 0; this.formChange = 0;
    },
    snapshot() {
      return {
        hatalar: this.hatalar.slice(), pluginCagri: this.pluginCagri.slice(),
        degisim: this.degisim, toast: this.toast, dialog: this.dialog,
        intent: this.intent, indirme: this.indirme, formChange: this.formChange
      };
    }
  };
  window.__tarama = t;

  // Form kontrollerinde checked/value değişimi MutationObserver'a yansımaz;
  // change olayını ayrıca tepki sayacı olarak izle.
  document.addEventListener('change', e => {
    const el = e.target;
    if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) t.formChange++;
  }, true);

  const gercekHata = console.error;
  console.error = function (...a) {
    t.hatalar.push('console.error: ' + a.map(x => (x && x.message) || String(x)).join(' '));
    gercekHata.apply(console, a);
  };
  window.addEventListener('error', e => {
    t.hatalar.push('window.error: ' + (e.message || '') + ' @' + (e.filename || '') + ':' + (e.lineno || ''));
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    t.hatalar.push('unhandledrejection: ' + ((r && r.message) || String(r)));
  });

  new MutationObserver(mutlar => {
    for (const m of mutlar) {
      t.degisim++;
      const hedef = m.target && m.target.nodeType === 1 ? m.target : (m.target && m.target.parentElement);
      if (!hedef || !hedef.closest) continue;
      if (hedef.closest('#toast')) t.toast++;
      if (hedef.tagName === 'DIALOG' && m.attributeName === 'open') t.dialog++;
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });

  const gercekOpen = window.open;
  window.open = function (...a) { t.intent++; return gercekOpen.apply(this, a); };
  const gercekUrl = URL.createObjectURL;
  URL.createObjectURL = function (...a) { t.indirme++; return gercekUrl.apply(this, a); };

  // Taklit eklentiler: bütün yöntem çağrıları sayaca işlenir.
  if (senaryo !== 'tarayici') {
    const kayit = (ad, metod) => { t.pluginCagri.push(ad + '.' + metod); };
    const sar = (ad, o) => new Proxy(o, {
      get(hedef, anahtar) {
        const deger = hedef[anahtar];
        if (typeof deger === 'function') return (...arg) => { kayit(ad, String(anahtar)); return deger.apply(hedef, arg); };
        return deger;
      }
    });

    const CalendarReader = {
      async checkPermissions() { return { calendar: 'granted' }; },
      async requestPermissions() { return { calendar: 'granted' }; },
      async listCalendars() {
        return { calendars: [{ id: '1', displayName: 'Örnek takvim', name: 'Örnek takvim', accountName: 'Örnek', accountType: 'LOCAL', visible: true, isPrimary: true, isLocal: true }] };
      },
      async listEvents() { return { events: [] }; }
    };
    const ContactsReader = {
      async checkPermissions() { return { contacts: 'granted' }; },
      async requestPermissions() { return { contacts: 'granted' }; },
      async listEmailContacts() { return { contacts: [{ id: 'c1', name: 'Örnek Kişi', email: 'ornek@example.com' }] }; },
      async openEmailDraft() { return { ok: true }; },
      addListener() { return { remove() {} }; }
    };
    const LocalNotifications = {
      async checkPermissions() { return { display: 'granted' }; },
      async requestPermissions() { return { display: 'granted' }; },
      async createChannel() { return {}; },
      async getPending() { return { notifications: [] }; },
      async cancel() { return {}; },
      async schedule() { return {}; }
    };
    const DocumentFolder = {
      async pickFolder() { return { uri: 'content://mock/tree/ajanda-verisi', name: 'Ajanda verisi' }; },
      async folderInfo() { return { lastModified: Date.now(), newestFileLastModified: Date.now() }; },
      async readFile() { return { found: false }; },
      async readNewestMatchingFile() { return { found: false }; },
      async listFiles() { return { files: [] }; },
      async writeFile() { return { ok: true }; },
      async writeBinaryFile() { return { ok: true }; }
    };
    const AppLauncher = {
      async isInstalled() { return { installed: true }; },
      async label() { return { label: 'Örnek Uygulama' }; },
      async icon() { return { icon: '', color: '#3367D6' }; },
      async openUrl() { return { ok: true }; },
      async launch() { return { ok: true }; }
    };
    const WidgetBridge = { async updateSummary() { return { ok: true }; } };
    const Clipboard = { async write() { return {}; } };
    const ShareReceiver = {
      async getPending() { return null; },
      addListener() { return { remove() {} }; }
    };
    const App = { addListener() { return { remove() {} }; } };

    window.Capacitor = {
      isNative: true,
      Plugins: {
        CalendarReader: sar('CalendarReader', CalendarReader),
        ContactsReader: sar('ContactsReader', ContactsReader),
        LocalNotifications: sar('LocalNotifications', LocalNotifications),
        DocumentFolder: sar('DocumentFolder', DocumentFolder),
        AppLauncher: sar('AppLauncher', AppLauncher),
        WidgetBridge: sar('WidgetBridge', WidgetBridge),
        Clipboard: sar('Clipboard', Clipboard),
        ShareReceiver: sar('ShareReceiver', ShareReceiver),
        App: sar('App', App)
      }
    };
  }

  const SECI = 'button, a.btn, summary, [data-confirm-auto], [data-do-action], [data-undo-done], [data-edit], [data-client], [data-note-edit], [data-note-export], [data-case], [data-day], [data-postpone-remove], [data-postpone-keep], [data-pedit], [data-pdel], [data-opdel], [data-mail-team], [data-team-del], [data-sp-idx], [data-cp-email], [data-bot], [data-undo-cmd], [data-bridge-copy], [data-bridge-launch], [data-email-app], [data-src], [data-cal-id]';

  window.__taramaImza = el => [
    el.tagName, el.id || '',
    Object.keys(el.dataset || {}).sort().map(k => k + '=' + el.dataset[k]).join(','),
    (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50)
  ].join('|');

  window.__taramaHedefler = kapsamSecici => {
    const kapsam = document.querySelector(kapsamSecici) || document.body;
    const gorunur = el => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 || r.height > 0;
    };
    const out = [];
    for (const el of kapsam.querySelectorAll(SECI)) {
      if (!gorunur(el)) continue;
      const sig = window.__taramaImza(el);
      if (out.some(x => x.sig === sig)) continue;
      let secici = el.id ? '#' + el.id : '';
      if (!secici && el.dataset) {
        const k = Object.keys(el.dataset).sort()[0];
        if (k) secici = el.tagName.toLowerCase() + '[data-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + '="' + el.dataset[k] + '"]';
      }
      if (!secici) secici = el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/)[0] : '');
      out.push({
        sig,
        etiket: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70) || el.id || secici,
        secici,
        yikici: yikici.has(el.id)
      });
    }
    return out;
  };

  window.__taramaBul = (kapsamSecici, sig) => {
    const kapsam = document.querySelector(kapsamSecici) || document.body;
    return [...kapsam.querySelectorAll(SECI)].find(el => window.__taramaImza(el) === sig) || null;
  };
}

const tarayici = await chromium.launch();
const tumSonuclar = [];

// Her sekme aynı taze uydurma veriyle taranır; önceki tıklamalar kayıtları
// "tamamlandı" işaretlemiş olsa bile sonraki sekme eksik taranmaz.
async function demoSifirla(sayfa, senaryo) {
  await sayfa.evaluate(id => {
    const A = window.__ajanda;
    A.S.items.length = 0;
    A.S.cases = {};
    A.S.clients = {};
    A.S.notes = [];
    const goster = document.getElementById('showDone');
    if (goster) goster.checked = false;
    document.getElementById('demo').click(); // yalnız uydurma veri
    ['dlg', 'shareDlg', 'emailDlg'].forEach(dlgId => {
      const d = document.getElementById(dlgId);
      if (d && d.open) d.close();
    });
    if (id === 'klasor-yok') {
      A.S.settings.folderUri = '';
      A.refreshNativeUI();
    }
  }, senaryo.id);
}

async function senaryoAc(senaryo) {
  const sayfa = await tarayici.newPage();
  sayfa.on('pageerror', e => console.log('  [sayfa hatası] ' + e.message));
  await sayfa.addInitScript(kurulum, senaryo.id);
  await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);
  await sayfa.waitForTimeout(400); // initNative() tamamlansın
  await sayfa.evaluate(() => {
    const A = window.__ajanda;
    A.S.settings.teamSetupDone = true; // açılışta kişi seçici kendiliğinden açılmasın
  });
  await demoSifirla(sayfa, senaryo);
  return sayfa;
}

async function tiklaVeOl(sayfa, senaryo, bolge, kapsamSecici, h) {
  await sayfa.evaluate(() => window.__tarama.sifirla());
  const tiklandi = await sayfa.evaluate(([kapsam, sig]) => {
    const el = window.__taramaBul(kapsam, sig);
    if (!el) return false;
    el.click();
    return true;
  }, [kapsamSecici, h.sig]);
  if (!tiklandi) {
    return { senaryo: senaryo.kod, bolge, etiket: h.etiket, secici: h.secici, sonuc: 'BOZUK', onay: '-', not: 'öğe yeniden bulunamadı' };
  }

  let onay = '-';
  let varMi = null;
  if (h.yikici) {
    await sayfa.waitForTimeout(80);
    varMi = await sayfa.evaluate(() => {
      const d = document.getElementById('dlg');
      return Boolean(d && d.open && document.getElementById('cfYes'));
    });
    onay = varMi ? 'Evet' : 'YOK';
    if (varMi) await sayfa.evaluate(() => document.getElementById('cfYes').click());
  }
  await sayfa.waitForTimeout(BEKLEME);
  const s = await sayfa.evaluate(() => window.__tarama.snapshot());
  const tepki = s.degisim > 0 || s.toast > 0 || s.dialog > 0 || s.pluginCagri.length > 0 || s.intent > 0 || s.indirme > 0 || s.formChange > 0;
  const hataVar = s.hatalar.length > 0;
  const sonuc = (tepki && !hataVar) ? 'ÇALIŞIYOR' : 'BOZUK';
  const parcalar = [];
  if (!tepki) parcalar.push('1.5 sn içinde tepki yok');
  if (hataVar) parcalar.push('konsol hatası: ' + s.hatalar[0].slice(0, 120));
  if (h.yikici && !varMi) parcalar.push('onay penceresi açılmadı');
  if (s.pluginCagri.length) parcalar.push('eklenti: ' + s.pluginCagri.slice(0, 3).join(', '));
  return { senaryo: senaryo.kod, bolge, etiket: h.etiket, secici: h.secici, sonuc, onay, not: parcalar.join(' · ') || '-' };
}

async function taraKapsam(sayfa, senaryo, bolge, kapsamSecici, sinir = 300, derinlik = 0, gorunum = null) {
  const sonuclar = [];
  const gorulen = new Set();
  for (let i = 0; i < sinir; i++) {
    const hedefler = await sayfa.evaluate(s => window.__taramaHedefler(s), kapsamSecici);
    const h = hedefler.find(x => !gorulen.has(x.sig));
    if (!h) break;
    gorulen.add(h.sig);
    const r = await tiklaVeOl(sayfa, senaryo, bolge, kapsamSecici, h);
    sonuclar.push(r);

    const acikDlg = await sayfa.evaluate(() => {
      const d = document.querySelector('dialog[open]');
      return d ? '#' + d.id : null;
    });
    if (acikDlg && derinlik < 1) {
      const ic = await taraKapsam(sayfa, senaryo, bolge + ' / ' + acikDlg, acikDlg, 60, derinlik + 1);
      sonuclar.push(...ic);
    }
    await sayfa.evaluate(() => {
      ['dlg', 'shareDlg', 'emailDlg'].forEach(id => { const d = document.getElementById(id); if (d && d.open) d.close(); });
    });
    if (senaryo.id === 'klasor-yok') {
      await sayfa.evaluate(() => { const A = window.__ajanda; A.S.settings.folderUri = ''; A.refreshNativeUI(); });
    }
    if (h.yikici) {
      await demoSifirla(sayfa, senaryo); // durumu geri yükle
    }
    // Özet kutuları gibi bazı düğmeler görünüm değiştirir; kalan düğmeleri
    // tarayabilmek için başlangıç görünümüne dön.
    if (gorunum) await sayfa.evaluate(v => window.__ajanda.setView(v), gorunum);
  }
  return sonuclar;
}

for (const senaryo of SENARYOLAR) {
  console.log('Taranıyor: ' + senaryo.ad);
  const sayfa = await senaryoAc(senaryo);
  for (const v of GORUNUMLER) {
    await demoSifirla(sayfa, senaryo);
    await sayfa.evaluate(view => window.__ajanda.setView(view), v);
    await sayfa.waitForTimeout(120);
    const bulunan = await taraKapsam(sayfa, senaryo, v, 'section.on', 300, 0, v);
    tumSonuclar.push(...bulunan);
    console.log('  ' + v + ': ' + bulunan.length + ' öğe, ' + bulunan.filter(x => x.sonuc === 'BOZUK').length + ' BOZUK');
  }
  // Paylaşım penceresi yalnız bekleyen evrak varken açılır; uydurma evrakla açıkça tara.
  await sayfa.evaluate(() => {
    const A = window.__ajanda;
    A.S.pendingShare = {
      receivedAt: '2026-01-01T00:00:00.000Z',
      fileName: 'ornek-evrak.pdf',
      sourceLabel: 'Örnek uygulama',
      parsed: { esasNo: '2026/101', mahkeme: 'Örnek 1. Asliye Hukuk Mahkemesi', tebligTarihi: '2026-11-01', adaylar: [], uyarilar: [], notlar: [] }
    };
    A.openShareDialog();
  });
  if (await sayfa.evaluate(() => { const d = document.getElementById('shareDlg'); return Boolean(d && d.open); })) {
    const paylasim = await taraKapsam(sayfa, senaryo, 'paylaşım / #shareDlg', '#shareDlg', 20);
    tumSonuclar.push(...paylasim);
    console.log('  paylaşım penceresi: ' + paylasim.length + ' öğe, ' + paylasim.filter(x => x.sonuc === 'BOZUK').length + ' BOZUK');
  }
  await sayfa.close();
}

await tarayici.close();

const duzeltmeOner = r => {
  if (r.sonuc !== 'BOZUK') return '-';
  if (/yalnızca Android|only phone|eklenti/i.test(r.not)) return 'Tarayıcıda düğme gizlenmeli veya kısa Türkçe uyarı göstermeli';
  if (/klasör/i.test(r.not)) return 'Önce Veri sekmesinden klasörü bağla yönlendirmesi eklenmeli';
  if (/konsol hatası/i.test(r.not)) return 'Hata yakalanıp kullanıcıya kısa mesaj + S.log kaydı yapılmalı';
  return 'İşleyici tepkisi görünür kılınmalı (DOM/toast/sonuç)';
};

const bolumler = [];
bolumler.push('# Düğme ve panel envanteri (Paket C)');
bolumler.push('');
bolumler.push('Otomatik tarama: `node tests/dugme-taramasi.mjs`. Veri kaynağı yalnız uydurma `demo()` kayıtlarıdır; gerçek müvekkil verisi içermez.');
bolumler.push('');
bolumler.push('Ölçüt: görünür/etkin her `button`, tıklanabilir `[data-*]` öğesi, `a.btn` ve `summary` tıklandıktan sonra 1,5 sn içinde DOM değişimi, toast, pencere açılıp kapanması, taklit eklenti çağrısı, form `change` olayı veya intent olmalı; konsol hatası / yakalanmamış Promise reddi BOZUK sayılır. Yıkıcı düğmelerde onay penceresi doğrulanıp onaylanır.');
bolumler.push('');
const toplam = tumSonuclar.length;
const bozuklar = tumSonuclar.filter(r => r.sonuc === 'BOZUK');
bolumler.push(`**Özet:** ${toplam} tıklama, ${toplam - bozuklar.length} ÇALIŞIYOR, ${bozuklar.length} BOZUK.`);
bolumler.push('');
for (const s of SENARYOLAR) {
  const satirlar = tumSonuclar.filter(r => r.senaryo === s.kod);
  const bozuk = satirlar.filter(r => r.sonuc === 'BOZUK').length;
  bolumler.push('## Senaryo ' + s.ad + ' — ' + satirlar.length + ' öğe, ' + bozuk + ' BOZUK');
  bolumler.push('');
  bolumler.push('| Sekme / bölge | Düğme etiketi | Seçici | Senaryo | Sonuç | Düzeltme |');
  bolumler.push('|---|---|---|---|---|---|');
  for (const r of satirlar) {
    const hucre = x => String(x).replace(/\|/g, '\\|').replace(/\n/g, ' ');
    bolumler.push('| ' + hucre(r.bolge) + ' | ' + hucre(r.etiket) + ' | `' + hucre(r.secici) + '` | ' + r.senaryo + ' | ' + r.sonuc + ' | ' + hucre(duzeltmeOner(r)) + ' |');
  }
  bolumler.push('');
}
bolumler.push('## BOZUK ayrıntıları');
bolumler.push('');
if (!bozuklar.length) {
  bolumler.push('Yok.');
} else {
  for (const r of bozuklar) {
    bolumler.push('- [' + r.senaryo + '] ' + r.bolge + ' — ' + r.etiket + ' (`' + r.secici + '`): ' + r.not);
  }
}
bolumler.push('');

writeFileSync(join(kok, 'docs', 'DUGME-ENVANTERI.md'), bolumler.join('\n'), 'utf8');
console.log('DUGME-ENVANTERI.md yazıldı. Toplam ' + toplam + ' tıklama, ' + bozuklar.length + ' BOZUK.');
if (bozuklar.length) {
  console.log('İlk BOZUKlar:');
  for (const r of bozuklar.slice(0, 30)) console.log('  [' + r.senaryo + '] ' + r.bolge + ' — ' + r.etiket + ' — ' + r.not);
}
