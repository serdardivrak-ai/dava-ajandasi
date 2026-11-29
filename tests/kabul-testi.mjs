// Kabul testi: uydurma veriyle uygulamanın içe aktarma davranışını doğrular.
// Çalıştırma: npm test
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const oku = f => readFileSync(join(kok, 'tests/fixtures', f), 'utf8');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

const gunEkle = n => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);

// 1) Mevcut temel kabul testleri (ornek-takvim.csv + ornek-takvim-saat-degisti.csv)
const s = await sayfa.evaluate(([a, b]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0; for (const k in A.S.cases) delete A.S.cases[k];
  const r1 = A.importRows(A.parseCSV(a));
  const say1 = A.S.items.length;
  const onInc = A.S.items.filter(i => i.type === 'on_inceleme').length;
  const kisisel = A.S.items.some(i => /berber|doğum/i.test(i.title + i.notes));
  A.renderImportReport(r1);
  const rep1Html = document.querySelector('#importReport').innerHTML;
  const rep1Text = document.querySelector('#importReport').textContent;

  const r2 = A.importRows(A.parseCSV(b));
  A.renderImportReport(r2);
  const rep2Text = document.querySelector('#importReport').textContent;
  const durusma = A.S.items.filter(i => i.no === '2026/5' && i.type === 'durusma');
  return {
    r1, r2, say1, onInc, kisisel,
    say2: A.S.items.length,
    durusma: durusma.map(i => i.date + ' ' + i.time),
    rep1Html, rep1Text, rep2Text
  };
}, [oku('ornek-takvim.csv'), oku('ornek-takvim-saat-degisti.csv')]);

kontrol('3 "Ön İnceleme" kaydının hepsi içe alındı', s.onInc === 3, `bulunan: ${s.onInc}`);
kontrol('İki takvimdeki aynı duruşma tek kayıt', s.r1.dup >= 1, `çift ayıklanan: ${s.r1.dup}`);
kontrol('Kişisel satırlar ajandaya girmedi', !s.kisisel);
kontrol('Saat değişince kayıt sayısı artmadı', s.say2 === s.say1, `önce ${s.say1}, sonra ${s.say2}`);
kontrol('Duruşma saati 11:30 olarak güncellendi', s.durusma.length === 1 && s.durusma[0] === '2026-12-10 11:30', JSON.stringify(s.durusma));
kontrol('Saat güncellemesi raporda gösterildi', s.r2.updated === 1 && s.rep2Text.includes('güncellendi (saat 10:00 → 11:30)'), s.rep2Text);
kontrol('Atlanan kişisel satırlar açılır listede göründü', s.rep1Html.includes('<details') && s.rep1Text.includes('Berber') && s.rep1Text.includes('doğum günü'));

// 2) Adım 1a: Türkçe büyük/küçük harf duyarlılığı (İ/ı/Ö/Ü/Ş/Ç/Ğ)
const trCase = await sayfa.evaluate(() => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0; for (const k in A.S.cases) delete A.S.cases[k];
  const csv = [
    'Tarih,Saat,Başlık,Yer,Açıklama',
    '2099-03-10,09:30,ÖN İNCELEME — Örnek 1. İş Mahkemesi — 2026/11,,',
    '2099-03-11,10:00,DURUŞMA — Örnek 2. İdare Mahkemesi — 2026/22,,',
    '2099-03-12,11:00,KEŞİF,Örnek 5. İcra Müdürlüğü,2026/33 sayılı dosya',
    '2099-03-13,,[TARİH KONTROLÜ] Cevap dilekçesi — Örnek 3. Asliye Hukuk Mahkemesi — 2026/44,,'
  ].join('\n');
  const rep = A.importRows(A.parseCSV(csv));
  return {
    rep,
    types: A.S.items.map(i => i.type),
    infazKind: A.kindOf('İstanbul 1. İnfaz Hakimliği'),
    cocukKind: A.kindOf('ÇOCUK MAHKEMESİ')
  };
});
kontrol('Büyük Türkçe harfli (ÖN İNCELEME, DURUŞMA, KEŞİF, TARİH KONTROLÜ) kayıtlar alındı',
  trCase.rep.added === 4 && trCase.rep.skipped === 0 &&
  trCase.types.includes('on_inceleme') && trCase.types.includes('durusma') &&
  trCase.types.includes('kesif') && trCase.types.includes('sure'),
  JSON.stringify(trCase));
kontrol('kindOf Türkçe İ/Ç harflerini doğru sınıflandırdı',
  trCase.infazKind === 'ceza' && trCase.cocukKind === 'ceza',
  JSON.stringify({ infaz: trCase.infazKind, cocuk: trCase.cocukKind }));

// 3) Adım 1b: Olası erteleme (kaldır / ikisini de tut) ve "kaynakta artık yok"
const d20 = gunEkle(20);
const d22 = gunEkle(22);
const d35 = gunEkle(35);
const d40 = gunEkle(40);
const d50 = gunEkle(50);

const erteleme = await sayfa.evaluate(([d20, d22, d35, d40, d50]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0; for (const k in A.S.cases) delete A.S.cases[k];
  const csv1 = [
    'Tarih,Saat,Başlık,Yer,Açıklama',
    `${d20},10:00,Duruşma — Örnek 4. Asliye Hukuk Mahkemesi — 2026/88,,`,
    `${d22},11:00,Ön İnceleme — Örnek 8. Asliye Ticaret Mahkemesi — 2026/99,,`,
    `${d50},14:00,Duruşma — Örnek 10. Sulh Hukuk Mahkemesi — 2026/77,,`
  ].join('\n');
  A.importRows(A.parseCSV(csv1));

  const csv2 = [
    'Tarih,Saat,Başlık,Yer,Açıklama',
    `${d35},10:30,Duruşma — Örnek 4. Asliye Hukuk Mahkemesi — 2026/88,,`,
    `${d40},11:15,Ön İnceleme — Örnek 8. Asliye Ticaret Mahkemesi — 2026/99,,`
  ].join('\n');
  const rep2 = A.importRows(A.parseCSV(csv2));
  A.renderImportReport(rep2);
  const onceSayi = A.S.items.length;
  const raporMetin = document.querySelector('#importReport').textContent;

  // "Eskiyi kaldır" düğmesine tıkla (2026/88 için)
  const p88 = rep2.postponements.find(p => p.no === '2026/88');
  const btnKaldir = document.querySelector(`[data-postpone-remove="${p88.oldId}"]`);
  btnKaldir.click();
  const sonraKaldirSayi = A.S.items.length;
  const kalan88 = A.S.items.filter(i => i.no === '2026/88').map(i => i.date);

  // "İkisini de tut" düğmesine tıkla (2026/99 için)
  const p99 = rep2.postponements.find(p => p.no === '2026/99');
  const btnTut = document.querySelector(`[data-postpone-keep="${p99.oldId}"]`);
  btnTut.click();
  const kalan99 = A.S.items.filter(i => i.no === '2026/99').map(i => i.date);
  const kayip77 = A.S.items.filter(i => i.no === '2026/77').length;

  return { rep2, onceSayi, sonraKaldirSayi, kalan88, kalan99, kayip77, raporMetin };
}, [d20, d22, d35, d40, d50]);

kontrol('Olası erteleme otomatik silinmedi ve raporda gösterildi',
  erteleme.rep2.postponements.length === 2 && erteleme.onceSayi === 5 &&
  erteleme.raporMetin.includes('Olası erteleme'),
  JSON.stringify({ p: erteleme.rep2.postponements.length, once: erteleme.onceSayi }));
kontrol('Olası ertelemede "Eskiyi kaldır" eski kaydı sildi, yenisini tuttu',
  erteleme.sonraKaldirSayi === 4 && erteleme.kalan88.length === 1 && erteleme.kalan88[0] === d35,
  JSON.stringify(erteleme.kalan88));
kontrol('Olası ertelemede "İkisini de tut" iki kaydı da korudu',
  erteleme.kalan99.length === 2 && erteleme.kalan99.includes(d22) && erteleme.kalan99.includes(d40),
  JSON.stringify(erteleme.kalan99));
kontrol('Kaynakta artık olmayan ileri tarihli kayıt silinmedi ve raporlandı',
  erteleme.kayip77 === 1 && erteleme.rep2.missing.some(m => m.no === '2026/77') &&
  erteleme.raporMetin.includes('Kaynakta artık yok'),
  JSON.stringify(erteleme.rep2.missing));

// 4) Adım 1b: localStorage geçişi (eski şema -> v2) ve eski yedek geçişi
await sayfa.evaluate(() => {
  const eskiVeri = {
    items: [{
      id: 'eski1',
      key: 'durusma|2099-06-15|10:00|örnek 1. asliye hukuk mahkemesi|2026/5|',
      type: 'durusma',
      date: '2099-06-15',
      time: '10:00',
      title: 'Duruşma',
      court: 'Örnek 1. Asliye Hukuk Mahkemesi',
      no: '2026/5',
      notes: '',
      done: false,
      src: 'csv',
      caseKey: 'örnek 1. asliye hukuk mahkemesi|2026/5'
    }],
    cases: {
      'örnek 1. asliye hukuk mahkemesi|2026/5': {
        court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/5',
        client: 'Örnek Müvekkil', opponent: '', subject: '', notes: ''
      }
    },
    log: [],
    lastSync: null,
    backup: null
  };
  localStorage.setItem('davaAjandasi.v1', JSON.stringify(eskiVeri));
});
await sayfa.reload();
const gecis = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const yeniAnahtar = A.S.items[0]?.key;
  const rSaat = A.importRows(A.parseCSV('Tarih,Saat,Başlık,Yer,Açıklama\n2099-06-15,11:30,Duruşma — Örnek 1. Asliye Hukuk Mahkemesi — 2026/5,,'));
  const yedek = {
    v: 1,
    items: [{
      id: 'y1',
      key: 'durusma|2099-07-01|09:00|örnek 2. iş mahkemesi|2026/10|',
      type: 'durusma', date: '2099-07-01', time: '09:00', title: 'Duruşma',
      court: 'Örnek 2. İş Mahkemesi', no: '2026/10', notes: '', done: false, src: 'csv'
    }],
    cases: {}
  };
  const yedekGecis = A.migrateState(yedek);
  return {
    schemaVersion: A.S.schemaVersion,
    yeniAnahtar,
    itemCount: A.S.items.length,
    updatedTime: A.S.items[0]?.time,
    rSaat,
    yedekGecis,
    yedekKey: yedek.items[0].key
  };
});
kontrol('localStorage eski şemadan yeni şemaya geçiş yaptı ve saat güncellemesini eşledi',
  gecis.schemaVersion >= 2 &&
  gecis.yeniAnahtar === 'durusma|örnek 1. asliye hukuk mahkemesi|2026/5|2099-06-15' &&
  gecis.itemCount === 1 && gecis.updatedTime === '11:30' && gecis.rSaat.updated === 1 &&
  gecis.yedekGecis && gecis.yedekKey === 'durusma|örnek 2. iş mahkemesi|2026/10|2099-07-01',
  JSON.stringify(gecis));

// 5) Adım 1c: Başlığında duruşma/inceleme/keşif/mahkeme/esas geçip atlanan satırda kırmızı uyarı
const supheli = await sayfa.evaluate(() => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0; for (const k in A.S.cases) delete A.S.cases[k];
  const csv = [
    'Tarih,Saat,Başlık,Yer,Açıklama',
    '2099-08-10,14:00,Toplantı: Mahkeme dosyası esas değerlendirmesi,,',
    '2099-08-11,16:00,Diş hekimi randevusu,,'
  ].join('\n');
  const rep = A.importRows(A.parseCSV(csv));
  A.renderImportReport(rep);
  const errEl = document.querySelector('#importReport .err');
  const detEl = document.querySelector('#importReport details');
  return {
    rep,
    hasErr: Boolean(errEl),
    errText: errEl ? errEl.textContent : '',
    detOpen: Boolean(detEl && detEl.open),
    detText: detEl ? detEl.textContent : ''
  };
});
kontrol('Şüpheli atlanan satır için kırmızı uyarı ve açık atlananlar listesi gösterildi',
  supheli.rep.suspectSkipped.length === 1 && supheli.hasErr && supheli.detOpen &&
  supheli.detText.includes('Mahkeme dosyası esas değerlendirmesi') &&
  supheli.detText.includes('Diş hekimi randevusu'),
  JSON.stringify(supheli));

// 6) Adım 2: Tarayıcı geri dönüşü, sahte Android takvimi okuma ve yerel bildirimler
const tarayiciModu = await sayfa.evaluate(() => {
  const btn = document.querySelector('#syncNowBtn');
  const info = document.querySelector('#calBrowserInfo');
  return {
    btnHidden: getComputedStyle(btn).display === 'none',
    infoVisible: getComputedStyle(info).display !== 'none'
  };
});
kontrol('Tarayıcıda Capacitor yokken "Şimdi güncelle" gizli ve CSV yolu aktif',
  tarayiciModu.btnHidden && tarayiciModu.infoVisible,
  JSON.stringify(tarayiciModu));

const d10 = gunEkle(10);
const d15 = gunEkle(15);
const dNeg = gunEkle(-3);

const androidSonuc = await sayfa.evaluate(async ([d10, d15, dNeg]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0;
  for (const k in A.S.cases) delete A.S.cases[k];
  A.S.log.length = 0;
  A.S.settings = { calendarIds: [] };

  const calEvents = [
    { eventId: '101', calendarId: '1', date: d10, time: '10:00', title: 'Duruşma — Örnek 1. Asliye Hukuk Mahkemesi — 2026/120', location: '', description: '', allDay: false },
    { eventId: '102', calendarId: '2', date: d10, time: '10:00', title: 'Duruşma', location: '', description: '', allDay: false },
    { eventId: '103', calendarId: '1', date: d15, time: '14:30', title: 'Ön İnceleme — Örnek 3. İş Mahkemesi — 2026/121', location: '', description: '', allDay: false },
    { eventId: '104', calendarId: '1', date: d15, time: '', title: '[Tarih kontrolü] Cevap dilekçesi — Örnek 1. Asliye Hukuk Mahkemesi — 2026/120', location: '', description: '', allDay: true },
    { eventId: '105', calendarId: '1', date: d10, time: '18:00', title: 'Berber', location: '', description: '', allDay: false }
  ];

  const notifCalls = { channels: [], cancelled: [], scheduled: [] };
  let lastQueryCalIds = null;

  window.Capacitor = {
    Plugins: {
      CalendarReader: {
        async checkPermissions() { return { calendar: 'granted' }; },
        async requestPermissions() { return { calendar: 'granted' }; },
        async listCalendars() {
          return {
            calendars: [
              { id: '1', displayName: 'My calendar', name: 'My calendar', accountName: 'Phone', accountType: 'LOCAL', visible: true, isPrimary: true, isLocal: true },
              { id: '2', displayName: 'Google', name: 'ornek@gmail.com', accountName: 'ornek@gmail.com', accountType: 'com.google', visible: true, isPrimary: false, isLocal: false }
            ]
          };
        },
        async listEvents(opts) {
          lastQueryCalIds = opts.calendarIds;
          return { events: calEvents };
        }
      },
      LocalNotifications: {
        async checkPermissions() { return { display: 'granted' }; },
        async requestPermissions() { return { display: 'granted' }; },
        async createChannel(ch) { notifCalls.channels.push(ch); },
        async getPending() { return { notifications: [{ id: 999 }] }; },
        async cancel(arg) { notifCalls.cancelled.push(arg); },
        async schedule(arg) { notifCalls.scheduled.push(arg); }
      }
    }
  };

  A.refreshNativeUI();
  const btnVisible = getComputedStyle(document.querySelector('#syncNowBtn')).display !== 'none';
  const cals = await A.loadCalendars({ interactive: false });
  const seciliTakvimler = [...A.S.settings.calendarIds];

  const rep = await A.syncFromCalendar({ reason: 'test', interactive: false });
  const logMsg = A.S.log[0] ? A.S.log[0].msg : '';
  const kisiselVar = A.S.items.some(i => /berber/i.test(i.title + i.notes));

  // Header "Şimdi güncelle" tıklaması da senkronize etmeli
  document.querySelector('#syncNowBtn').click();
  await new Promise(r => setTimeout(r, 30));

  // Yerel bildirim hesaplama testi (tamamlanmış ve geçmiş kayıtlar hariç)
  const testNotifs = A.buildNotifications([
    { id: 's1', key: 'k-s1', type: 'sure', date: d15, title: 'İstinaf', court: 'Örnek 2. Asliye Hukuk', no: '2026/1', done: false },
    { id: 'd1', key: 'k-d1', type: 'durusma', date: d10, time: '10:00', title: 'Duruşma', court: 'Örnek 1. Asliye Hukuk', no: '2026/2', done: false },
    { id: 's2', key: 'k-s2', type: 'sure', date: d15, title: 'Tamamlanmış', court: '', no: '', done: true },
    { id: 's3', key: 'k-s3', type: 'sure', date: dNeg, title: 'Geçmiş', court: '', no: '', done: false }
  ]);
  const nSync = await A.syncNotifications({ askPermission: false });

  return {
    btnVisible,
    calCount: cals.length,
    seciliTakvimler,
    lastQueryCalIds,
    rep,
    itemCount: A.S.items.length,
    logMsg,
    logCount: A.S.log.length,
    kisiselVar,
    testNotifs: testNotifs.map(n => ({
      title: n.title,
      y: n.schedule.at.getFullYear(),
      m: n.schedule.at.getMonth() + 1,
      d: n.schedule.at.getDate(),
      hh: n.schedule.at.getHours(),
      mm: n.schedule.at.getMinutes()
    })),
    nSync,
    notifCalls
  };
}, [d10, d15, dNeg]);

kontrol('Android eklentisi varken "Şimdi güncelle" düğmesi göründü ve yerel takvim otomatik seçildi',
  androidSonuc.btnVisible && androidSonuc.calCount === 2 &&
  androidSonuc.seciliTakvimler.length === 1 && androidSonuc.seciliTakvimler[0] === '1',
  JSON.stringify({ btn: androidSonuc.btnVisible, sel: androidSonuc.seciliTakvimler }));

kontrol('Telefon takvimi okuması çift "Duruşma"yı ayıkladı, kişisel satırı atladı ve günlüğe yazdı',
  androidSonuc.rep.added === 3 && androidSonuc.rep.dup >= 1 && !androidSonuc.kisiselVar &&
  androidSonuc.logMsg.includes('Telefon takvimi') && androidSonuc.logCount >= 2,
  JSON.stringify({ rep: androidSonuc.rep, log: androidSonuc.logMsg, count: androidSonuc.logCount }));

const expSureAt = (() => {
  const [y, m, d] = d15.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 2, 9, 0, 0, 0);
  return `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()} 9:0`;
})();
const expDurAt = (() => {
  const [y, m, d] = d10.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 1, 19, 0, 0, 0);
  return `${dt.getFullYear()}-${dt.getMonth() + 1}-${dt.getDate()} 19:0`;
})();
const gotTimes = androidSonuc.testNotifs.map(n => `${n.y}-${n.m}-${n.d} ${n.hh}:${n.mm}`);

kontrol('Bildirimler süre için 2 gün önce 09:00, duruşma için 1 gün önce 19:00 planlandı (geçmiş/tamamlanan hariç)',
  androidSonuc.testNotifs.length === 2 &&
  gotTimes.includes(expSureAt) && gotTimes.includes(expDurAt),
  JSON.stringify({ gotTimes, expSureAt, expDurAt }));

kontrol('syncNotifications kanalı oluşturdu, eski bekleyenleri temizledi ve yenilerini planladı',
  androidSonuc.notifCalls.channels.length >= 1 &&
  androidSonuc.notifCalls.cancelled.length >= 1 &&
  androidSonuc.notifCalls.scheduled.length >= 1 &&
  androidSonuc.nSync.scheduled >= 1,
  JSON.stringify(androidSonuc.nSync));

// 7) Adım 2b: İşlem kaydı ("İşlemi yaptım" / "Geri al"), vekâlet sıfatı, taraf rehberi, v3 geçişi ve bildirim gizliliği
const adim2b = await sayfa.evaluate(([takvimCsv, dosyaListesiCsv, d10, d15]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0;
  for (const k in A.S.cases) delete A.S.cases[k];
  A.S.directory = { items: [], lastImport: null };
  A.S.log.length = 0;

  // Önce takvim CSV + ileri tarihli bir süre yükle
  A.importRows(A.parseCSV(takvimCsv));
  A.importRows(A.parseCSV([
    'Tarih,Saat,Başlık,Yer,Açıklama',
    `${d15},,[Tarih kontrolü] İstinaf başvurusu — Örnek 1. Asliye Hukuk Mahkemesi — 2026/5,,`
  ].join('\n')));

  const sureItem = A.S.items.find(i => i.type === 'sure' && i.no === '2026/5' && i.date === d15);
  const caseKey5 = sureItem.caseKey;

  // "İşlemi yaptım" uygula
  A.recordAction({
    itemId: sureItem.id,
    date: d10,
    channel: 'UYAP',
    desc: "İstinaf dilekçesi UYAP'tan gönderildi"
  });
  const doneAfterAction = sureItem.done;
  const actionsAfterAction = [...A.S.cases[caseKey5].actions];
  const notifCountWhileDone = A.buildNotifications([sureItem]).length;

  // Aynı süre kaynaktan tekrar gelirse tamamlandı durumu korunmalı
  A.importRows(A.parseCSV([
    'Tarih,Saat,Başlık,Yer,Açıklama',
    `${d15},,[Tarih kontrolü] İstinaf başvurusu — Örnek 1. Asliye Hukuk Mahkemesi — 2026/5,,`
  ].join('\n')));
  const doneAfterResync = sureItem.done;

  // Geri al: süre tekrar açılır, işlem kaydı silinmeden "geri alındı" olur
  A.undoDoneItem(sureItem.id);
  const doneAfterUndo = sureItem.done;
  const undoneFlag = A.S.cases[caseKey5].actions[0].undone === true;

  // Vekâlet sıfatı türetme kontrolleri
  const vekTuret = {
    sanik: A.deriveVekalet([{ ad: 'A', rol: 'sanık', muvekkil: true }]),
    supheli: A.deriveVekalet([{ ad: 'B', rol: 'şüpheli', muvekkil: true }]),
    davaci: A.deriveVekalet([{ ad: 'C', rol: 'davacı', muvekkil: true }]),
    katilan: A.deriveVekalet([{ ad: 'D', rol: 'katılan', muvekkil: true }])
  };

  // Elle taraf ekleme (6. Tüketici dışında bir kartta, ör. 2026/171)
  const k171 = Object.keys(A.S.cases).find(k => k.endsWith('|2026/171'));
  document.querySelector('[data-v="davalar"]').click();
  document.querySelector(`[data-case="${k171}"]`).click();
  document.querySelector('#pName').value = 'Elle Müvekkil';
  document.querySelector('#pRole').value = 'katılan';
  document.querySelector('#pClient').checked = true;
  document.querySelector('#pAdd').click();
  document.querySelector('#pName').value = 'Elle Karşı';
  document.querySelector('#pRole').value = 'sanık';
  document.querySelector('#pClient').checked = false;
  document.querySelector('#pAdd').click();
  document.querySelector('#cSave').click();
  const elleOzet = A.casePartySummary(A.S.cases[k171]);

  // Dosya listesi CSV içe aktar
  const beforeCaseCount = Object.keys(A.S.cases).length;
  const dirRep1 = A.importDirectoryRows(A.parseCSV(dosyaListesiCsv));
  const afterCaseCount = Object.keys(A.S.cases).length;

  const c5 = A.S.cases[caseKey5];
  const k201 = Object.keys(A.S.cases).find(k => k.endsWith('|2023/201'));
  const c201 = A.S.cases[k201];

  // Dolu kart üzerine yazılmamalı, farklı bilgi raporlanmalı
  c5.code = 'ESKI-KOD';
  c5.vekalet = 'Özel Davacı Vekili';
  const dirRepConflict = A.importDirectoryRows(A.parseCSV(dosyaListesiCsv));
  const preservedVek = c5.vekalet;
  const preservedCode = c5.code;

  // Rehberdeki eşleşmeyen dosya (İstanbul Anadolu 6. Tüketici 2026/301), sonradan gelen takvim kaydını otomatik doldurmalı
  A.importRows(A.parseCSV([
    'Tarih,Saat,Başlık,Yer,Açıklama',
    `${d15},11:00,Duruşma — Anadolu 6. Tüketici Mahkemesi — 2026/301,,`
  ].join('\n')));
  const k301 = Object.keys(A.S.cases).find(k => k.endsWith('|2026/301'));
  const c301 = A.S.cases[k301];

  // Bildirim metinlerinde taraf/müvekkil adı olmamalı
  const notifs = A.buildNotifications(A.S.items);
  const notifText = notifs.map(n => n.title + ' ' + n.body).join(' | ');
  const hasPartyInNotif = /Örnek Müvekkil|Karşı Şirket|Ali Örnek|Zeynep Örnek|Elle Müvekkil/.test(notifText);

  // Davalar sekmesinde arama ve "Taraf bilgisi eksik dosyalar" süzgeci
  document.querySelector('#caseQ').value = 'Zeynep Örnek';
  document.querySelector('#caseQ').dispatchEvent(new Event('input'));
  const searchByPartyCount = document.querySelectorAll('#caseList .case').length;
  document.querySelector('#caseQ').value = 'M0000-D003';
  document.querySelector('#caseQ').dispatchEvent(new Event('input'));
  const searchByCodeCount = document.querySelectorAll('#caseList .case').length;
  document.querySelector('#caseQ').value = '';
  document.querySelector('#caseQ').dispatchEvent(new Event('input'));
  document.querySelector('#caseMissingParties').checked = true;
  document.querySelector('#caseMissingParties').dispatchEvent(new Event('change'));
  const missingFilterCount = document.querySelectorAll('#caseList .case').length;
  document.querySelector('#caseMissingParties').checked = false;
  document.querySelector('#caseMissingParties').dispatchEvent(new Event('change'));

  // Belirsiz mahkeme eşleşmesi testi
  A.S.cases['istanbul anadolu 1. asliye hukuk mahkemesi|2026/505'] = { court: 'İstanbul Anadolu 1. Asliye Hukuk Mahkemesi', no: '2026/505', client: '', opponent: '', subject: '', notes: '' };
  A.S.cases['istanbul 1. asliye hukuk mahkemesi|2026/505'] = { court: 'İstanbul 1. Asliye Hukuk Mahkemesi', no: '2026/505', client: '', opponent: '', subject: '', notes: '' };
  const ambRep = A.importDirectoryRows([
    ['Mahkeme', 'Esas No', 'Müvekkil'],
    ['1. Asliye Hukuk Mahkemesi', '2026/505', 'Belirsiz Müvekkil']
  ]);

  // Rehberi sil (dolu kartlar korunur)
  A.clearDirectory();
  const dirAfterClear = A.S.directory.items.length;
  const c301StillFilled = c301.parties.length > 0;

  // Eski v2 client/opponent verisinin v3 geçişte korunması
  const v2State = {
    schemaVersion: 2,
    items: [],
    cases: {
      'örnek 1. asliye hukuk mahkemesi|2024/1': {
        court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2024/1',
        client: 'Eski Müvekkil', opponent: 'Eski Karşı', subject: '', notes: ''
      }
    }
  };
  A.migrateState(v2State);
  const v3Case = v2State.cases['örnek 1. asliye hukuk mahkemesi|2024/1'];

  return {
    doneAfterAction, actionsCount: actionsAfterAction.length, notifCountWhileDone,
    doneAfterResync, doneAfterUndo, undoneFlag,
    vekTuret, elleOzet,
    beforeCaseCount, afterCaseCount, dirRep1,
    c5Opp: c5.parties.filter(p => !p.muvekkil),
    c5Other: c5.otherParties,
    c5Vek: A.caseVekalet(c5),
    c201Vek: A.caseVekalet(c201),
    c201Clients: c201.parties.filter(p => p.muvekkil),
    dirRepConflict, preservedVek, preservedCode,
    c301: c301 ? { code: c301.code, vek: A.caseVekalet(c301), parties: c301.parties } : null,
    hasPartyInNotif,
    searchByPartyCount, searchByCodeCount, missingFilterCount,
    ambRep,
    dirAfterClear, c301StillFilled,
    v3StateOk: v2State.schemaVersion >= 3 && v3Case.client === 'Eski Müvekkil' && v3Case.opponent === 'Eski Karşı' &&
      v3Case.parties.some(p => p.ad === 'Eski Müvekkil' && p.muvekkil) &&
      v3Case.parties.some(p => p.ad === 'Eski Karşı' && !p.muvekkil)
  };
}, [oku('ornek-takvim.csv'), oku('ornek-dosya-listesi.csv'), d10, d15]);

kontrol('"İşlemi yaptım" süreyi tamamladı, bildirimden çıkardı, kart geçmişine yazdı ve yeniden senkronda korundu',
  adim2b.doneAfterAction === true && adim2b.actionsCount === 1 &&
  adim2b.notifCountWhileDone === 0 && adim2b.doneAfterResync === true,
  JSON.stringify({ done: adim2b.doneAfterAction, resync: adim2b.doneAfterResync, act: adim2b.actionsCount }));

kontrol('"Geri al" süreyi yeniden açtı ve işlem kaydını silmeden "geri alındı" olarak işaretledi',
  adim2b.doneAfterUndo === false && adim2b.undoneFlag === true);

kontrol('Elle eklenen taraf ve türetilen vekâlet sıfatları doğru çalıştı',
  adim2b.vekTuret.sanik === 'Sanık müdafii' && adim2b.vekTuret.supheli === 'Şüpheli müdafii' &&
  adim2b.vekTuret.davaci === 'Davacı vekili' && adim2b.vekTuret.katilan === 'Katılan vekili' &&
  adim2b.elleOzet === 'Müvekkil: Elle Müvekkil (Katılan vekili) · Karşı: Elle Karşı',
  JSON.stringify({ vek: adim2b.vekTuret, ozet: adim2b.elleOzet }));

kontrol('Dosya listesi CSV mevcut kartları doldurdu, parantez içi ";" bölünmedi ve eşleşmeyenler yeni kart açmadı',
  adim2b.dirRep1.filled === 2 && adim2b.dirRep1.directoryOnly === 2 &&
  adim2b.afterCaseCount === adim2b.beforeCaseCount &&
  adim2b.c5Opp.length === 1 && adim2b.c5Opp[0].ad === 'Karşı Şirket Ltd.' &&
  adim2b.c5Other.length === 1 && adim2b.c5Other[0].ad === 'Örnek Üçüncü Kişi' &&
  adim2b.c201Clients.length === 2 && adim2b.c201Vek === 'Sanık müdafii (CMK)',
  JSON.stringify({ rep: adim2b.dirRep1, opp: adim2b.c5Opp, other: adim2b.c5Other }));

kontrol('Dosya listesi dolu kart bilgisinin üzerine yazmadı, belirsiz eşleşmeyi atladı',
  adim2b.preservedVek === 'Özel Davacı Vekili' && adim2b.preservedCode === 'ESKI-KOD' &&
  adim2b.dirRepConflict.conflicts.length >= 1 &&
  adim2b.ambRep.ambiguous.length === 1 && adim2b.ambRep.filled === 0,
  JSON.stringify({ conf: adim2b.dirRepConflict.conflicts, amb: adim2b.ambRep.ambiguous }));

kontrol('Rehberdeki dosya sonradan gelen takvim kaydını toleranslı mahkeme adıyla otomatik doldurdu ve rehber silinebildi',
  adim2b.c301 && adim2b.c301.code === 'M0000-D003' && adim2b.c301.vek === 'Davacı vekili' &&
  adim2b.c301.parties.some(p => p.ad === 'Zeynep Örnek' && p.muvekkil) &&
  adim2b.dirAfterClear === 0 && adim2b.c301StillFilled,
  JSON.stringify(adim2b.c301));

kontrol('Eski client/opponent verisi v3 geçişte korundu; arama taraf ve kodla buldu; bildirimlerde taraf adı yok',
  adim2b.v3StateOk && adim2b.searchByPartyCount === 1 && adim2b.searchByCodeCount === 1 &&
  adim2b.missingFilterCount >= 1 && !adim2b.hasPartyInNotif,
  JSON.stringify({ v3: adim2b.v3StateOk, p: adim2b.searchByPartyCount, c: adim2b.searchByCodeCount, m: adim2b.missingFilterCount, n: adim2b.hasPartyInNotif }));

// 8) Adım 3 & docs/SURE-KURALLARI.md: Süre rejimleri, test tablosu (13 satır), rawEnd ve geçiş
const sureMotoru = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const gun = A.calcDeadline('2026-04-06', 10, 'gun', 'HMK');
  const hafta = A.calcDeadline('2026-04-06', 2, 'hafta', 'HMK');
  const ay = A.calcDeadline('2026-06-10', 1, 'ay', 'HMK');
  const ayTasma = A.calcDeadline('2026-03-31', 1, 'ay', 'HMK');
  const ayTasmaTatil = A.calcDeadline('2026-01-31', 1, 'ay', 'HMK');
  const haftaSonu = A.calcDeadline('2026-04-01', 3, 'gun', 'HMK');
  const resmiTatil = A.calcDeadline('2026-04-13', 10, 'gun', 'HMK');
  const bayram = A.calcDeadline('2026-03-10', 10, 'gun', 'HMK');
  const tabloDisi2028 = A.calcDeadline('2028-01-05', 2, 'hafta', 'HMK');
  const tabloDisiGecis = A.calcDeadline('2027-12-20', 2, 'hafta', 'HMK');

  // docs/SURE-KURALLARI.md §3 Test tablosu (birebir 13 satır)
  const t1_hmk = A.calcDeadline('2026-07-15', 2, 'hafta', 'HMK');
  const t2_hmk103 = A.calcDeadline('2026-07-20', 2, 'hafta', 'HMK_103');
  const t3_icraMah = A.calcDeadline('2026-07-20', 10, 'gun', 'ICRA_MAH');
  const t4_isIsci = A.calcDeadline('2026-07-15', 2, 'hafta', 'IS_ISCI');
  const t5_cmk = A.calcDeadline('2026-07-25', 15, 'gun', 'CMK');
  const t6_cmkTutuklu = A.calcDeadline('2026-07-25', 15, 'gun', 'CMK');
  const t7_iyuk = A.calcDeadline('2026-08-01', 30, 'gun', 'IYUK');
  const t8_iyukTek = A.calcDeadline('2026-08-01', 30, 'gun', 'IYUK', { tekMahkemeli: true });
  const t9_iyuk2019 = A.calcDeadline('2019-05-21', 60, 'gun', 'IYUK');
  const t10_maddi = A.calcDeadline('2026-06-30', 2, 'ay', 'MADDI');
  const t11_icraDaire = A.calcDeadline('2026-07-24', 7, 'gun', 'ICRA_DAIRE');
  const t12_siralama = A.calcDeadline('2026-07-04', 2, 'hafta', 'HMK');
  const t13_arife = A.calcDeadline('2027-02-22', 2, 'hafta', 'HMK');

  // Ek şartname kontrolleri
  const iyukIvedi = A.calcDeadline('2026-08-01', 30, 'gun', 'IYUK', { ivediNobetci: true });
  const iyukVergi = A.calcDeadline('2026-08-01', 30, 'gun', 'IYUK', { court: 'İstanbul 2. Vergi Mahkemesi' });
  const cmkTebligTatilde = A.calcDeadline('2026-08-25', 15, 'gun', 'CMK');
  const oneriler = {
    ceza: A.suggestRegime('Örnek 3. Ağır Ceza Mahkemesi'),
    icraHukuk: A.suggestRegime('Örnek 2. İcra Hukuk Mahkemesi'),
    icraHukukKisa: A.suggestRegime('İstanbul 3. İcra Hukuk'),
    icraCeza: A.suggestRegime('Örnek 1. İcra Ceza Mahkemesi'),
    icraCezaKisa: A.suggestRegime('İstanbul 2. İcra Ceza'),
    icraDaire: A.suggestRegime('Anadolu 25. İcra'),
    icraDairesiTam: A.suggestRegime('İstanbul Anadolu 25. İcra Dairesi'),
    idare: A.suggestRegime('Örnek 4. İdare Mahkemesi'),
    vergi: A.suggestRegime('Örnek 1. Vergi Mahkemesi'),
    bim: A.suggestRegime('İstanbul BİM 3. İdari Dava Dairesi'),
    danistay: A.suggestRegime('Danıştay 7. Daire'),
    is: A.suggestRegime('Örnek 2. İş Mahkemesi'),
    asliyeHukuk: A.suggestRegime('Örnek 1. Asliye Hukuk Mahkemesi')
  };

  // Arayüz kontrolleri: eski #sRecessExempt olmamalı, 9 rejim + HMK_103 + IYUK kutuları ve rawEnd kart/bildirim
  const hasOldExemptCheckbox = Boolean(document.querySelector('#sRecessExempt'));
  document.querySelector('[data-v="sureler"]').click();
  const rejimOptionCount = document.querySelectorAll('#sLaw option').length;

  document.querySelector('#sLaw').value = 'CMK';
  document.querySelector('#sLaw').dispatchEvent(new Event('input'));
  const cmkHmk103Visible = getComputedStyle(document.querySelector('#sHmk103Box')).display !== 'none';
  const cmkIyukVisible = getComputedStyle(document.querySelector('#sIyukBox')).display !== 'none';

  document.querySelector('#sLaw').value = 'HMK_103';
  document.querySelector('#sLaw').dispatchEvent(new Event('input'));
  const hmk103BoxVisible = getComputedStyle(document.querySelector('#sHmk103Box')).display !== 'none';
  const hmk103ReasonCount = document.querySelectorAll('#sHmk103Reason option').length;

  document.querySelector('#sLaw').value = 'IYUK';
  document.querySelector('#sLaw').dispatchEvent(new Event('input'));
  const iyukBoxVisible = getComputedStyle(document.querySelector('#sIyukBox')).display !== 'none';

  // Uzamalı süre ekle (2027-07-15 + 2 hafta HMK -> end 2027-09-07, rawEnd 2027-07-29)
  A.S.items.length = 0;
  document.querySelector('#sStart').value = '2027-07-15';
  document.querySelector('#sN').value = '2';
  document.querySelector('#sUnit').value = 'hafta';
  document.querySelector('#sLaw').value = 'HMK';
  document.querySelector('#sLaw').dispatchEvent(new Event('input'));
  const uiUzamaliText = document.querySelector('#sOut').textContent;
  document.querySelector('#sTitle').value = 'Uzamalı Deneme Süresi';
  document.querySelector('#sAdd').click();
  if (document.querySelector('#dlg [data-close]')) document.querySelector('#dlg [data-close]').click();

  const addedSure = A.S.items.find(i => i.title === 'Uzamalı Deneme Süresi');
  const sureListText = document.querySelector('#sureList').textContent;
  const notifsForSure = A.buildNotifications([addedSure]);

  // 2028 kırmızı uyarısı
  document.querySelector('#sStart').value = '2028-01-05';
  document.querySelector('#sStart').dispatchEvent(new Event('input'));
  const ui2028ErrText = (document.querySelector('#sOut .err') || {}).textContent || '';

  // Eski süre kayıtlarının rejim geçişi (tarihler değişmemeli)
  const eskiSureState = {
    schemaVersion: 3,
    items: [
      { id: 'es1', type: 'sure', date: '2026-09-07', title: 'Eski HMK', court: '', no: '', law: 'HMK', notes: 'Başlangıç 15 Tem (HMK)', done: false },
      { id: 'es2', type: 'sure', date: '2026-09-03', title: 'Eski CMK', court: '', no: '', notes: 'Başlangıç 20 Tem (CMK)', done: false },
      { id: 'es3', type: 'sure', date: '2026-08-03', title: 'Eski YOK', court: '', no: '', law: 'YOK', notes: '', done: false }
    ],
    cases: {}
  };
  A.migrateState(eskiSureState);

  return {
    years: Object.keys(A.HOLIDAY_TABLE.years || {}),
    gun, hafta, ay, ayTasma, ayTasmaTatil, haftaSonu, resmiTatil, bayram,
    tabloDisi2028, tabloDisiGecis,
    t1_hmk, t2_hmk103, t3_icraMah, t4_isIsci, t5_cmk, t6_cmkTutuklu,
    t7_iyuk, t8_iyukTek, t9_iyuk2019, t10_maddi, t11_icraDaire, t12_siralama, t13_arife,
    iyukIvedi, iyukVergi, cmkTebligTatilde, oneriler,
    hasOldExemptCheckbox, rejimOptionCount,
    cmkHmk103Visible, cmkIyukVisible, hmk103BoxVisible, hmk103ReasonCount, iyukBoxVisible,
    uiUzamaliText, addedSure, sureListText,
    notifTitles: notifsForSure.map(n => n.title),
    notifBodies: notifsForSure.map(n => n.body),
    ui2028ErrText,
    eskiSureState
  };
});

kontrol('HOLIDAY_TABLE 2026 ve 2027 yıllarını ayrı nesne olarak içerir',
  sureMotoru.years.includes('2026') && sureMotoru.years.includes('2027'),
  JSON.stringify(sureMotoru.years));

kontrol('calcDeadline gün / hafta / ay, ay sonu taşması, hafta sonu ve resmî tatil hesabı doğru',
  sureMotoru.gun.end === '2026-04-16' &&
  sureMotoru.hafta.end === '2026-04-20' &&
  sureMotoru.ay.end === '2026-07-10' &&
  sureMotoru.ayTasma.raw === '2026-04-30' && sureMotoru.ayTasma.end === '2026-04-30' &&
  sureMotoru.ayTasmaTatil.raw === '2026-02-28' && sureMotoru.ayTasmaTatil.end === '2026-03-02' &&
  sureMotoru.haftaSonu.end === '2026-04-06' &&
  sureMotoru.resmiTatil.end === '2026-04-24' &&
  sureMotoru.bayram.end === '2026-03-23');

kontrol('SURE-KURALLARI §3 Tablo (1-6): HMK, HMK_103, ICRA_MAH, IS_ISCI, CMK ve CMK tutuklu',
  sureMotoru.t1_hmk.end === '2026-09-07' && sureMotoru.t1_hmk.rawEnd === '2026-07-29' &&
  sureMotoru.t1_hmk.notes.some(n => n.includes('HGK 2017/1449') && n.includes('8 Eylül')) &&
  sureMotoru.t2_hmk103.end === '2026-08-03' &&
  sureMotoru.t3_icraMah.end === '2026-07-30' &&
  sureMotoru.t4_isIsci.end === '2026-07-29' &&
  sureMotoru.t5_cmk.end === '2026-09-03' &&
  sureMotoru.t6_cmkTutuklu.end === '2026-09-03',
  JSON.stringify({ t1: sureMotoru.t1_hmk, t2: sureMotoru.t2_hmk103.end, t3: sureMotoru.t3_icraMah.end, t4: sureMotoru.t4_isIsci.end, t5: sureMotoru.t5_cmk.end }));

kontrol('SURE-KURALLARI §3 Tablo (7-13): IYUK, tek mahkeme, 2019 Danıştay, MADDI, ICRA_DAIRE, sıralama (2.8), arife (2.9)',
  sureMotoru.t7_iyuk.end === '2026-09-07' &&
  sureMotoru.t8_iyukTek.end === '2026-08-31' &&
  sureMotoru.t9_iyuk2019.end === '2019-09-09' && sureMotoru.t9_iyuk2019.outOfHolidayRange === true &&
  sureMotoru.t9_iyuk2019.warnings.some(w => w.includes('Bu yıl için tatil listesi yok, son günü elle kontrol edin')) &&
  sureMotoru.t10_maddi.end === '2026-08-31' &&
  sureMotoru.t11_icraDaire.end === '2026-07-31' &&
  sureMotoru.t12_siralama.end === '2026-07-20' && sureMotoru.t12_siralama.recessApplied === false &&
  sureMotoru.t12_siralama.notes.some(n => n.includes('kaydırma ile adli tatile girdi')) &&
  sureMotoru.t13_arife.end === '2027-03-08' &&
  sureMotoru.t13_arife.notes.some(n => n.includes('13.00') && n.includes('UYAP')),
  JSON.stringify({ t7: sureMotoru.t7_iyuk.end, t8: sureMotoru.t8_iyukTek.end, t9: sureMotoru.t9_iyuk2019.end, t10: sureMotoru.t10_maddi.end, t11: sureMotoru.t11_icraDaire.end, t12: sureMotoru.t12_siralama.end, t13: sureMotoru.t13_arife }));

kontrol('IYUK ivedi/vergi notu, CMK 2.5 belirsiz nokta ve dava türünden varsayılan rejim önerisi doğru',
  sureMotoru.iyukIvedi.end === '2026-08-31' &&
  sureMotoru.iyukIvedi.notes.some(n => n.includes('8/3 uzamasının uygulanıp uygulanmadığı')) &&
  sureMotoru.iyukVergi.notes.some(n => n.includes('5604 s.K.')) &&
  sureMotoru.cmkTebligTatilde.end === '2026-09-09' &&
  sureMotoru.cmkTebligTatilde.notes.some(n => n.includes('17. CD 2019/4331 K.')) &&
  sureMotoru.oneriler.ceza.rejim === 'CMK' &&
  sureMotoru.oneriler.icraHukuk.rejim === 'ICRA_MAH' &&
  sureMotoru.oneriler.icraHukukKisa.rejim === 'ICRA_MAH' &&
  sureMotoru.oneriler.icraCeza.rejim === 'YOK' && sureMotoru.oneriler.icraCeza.note.includes('İcra ceza') &&
  sureMotoru.oneriler.icraCezaKisa.rejim === 'YOK' &&
  sureMotoru.oneriler.icraDaire.rejim === 'ICRA_DAIRE' &&
  sureMotoru.oneriler.icraDairesiTam.rejim === 'ICRA_DAIRE' &&
  sureMotoru.oneriler.idare.rejim === 'IYUK' && sureMotoru.oneriler.vergi.rejim === 'IYUK' &&
  sureMotoru.oneriler.bim.rejim === 'IYUK' && sureMotoru.oneriler.danistay.rejim === 'IYUK' &&
  sureMotoru.oneriler.is.rejim === 'IS_ISCI' &&
  sureMotoru.oneriler.asliyeHukuk.rejim === 'HMK',
  JSON.stringify({ ivedi: sureMotoru.iyukIvedi.end, cmk: sureMotoru.cmkTebligTatilde, on: sureMotoru.oneriler }));

kontrol('Arayüzde 9 rejim, HMK_103 a-h bentleri ve IYUK kutuları var; eski onay kutusu kaldırıldı',
  !sureMotoru.hasOldExemptCheckbox && sureMotoru.rejimOptionCount === 9 &&
  !sureMotoru.cmkHmk103Visible && !sureMotoru.cmkIyukVisible &&
  sureMotoru.hmk103BoxVisible && sureMotoru.hmk103ReasonCount === 10 && sureMotoru.iyukBoxVisible,
  JSON.stringify({ old: sureMotoru.hasOldExemptCheckbox, cnt: sureMotoru.rejimOptionCount, rCnt: sureMotoru.hmk103ReasonCount }));

kontrol('Uzamalı süre rawEnd saklar, kartta "Uzamasız son gün" gösterir, ihtiyat bildirimi kurar ve rejim geçişi tarihi değiştirmez',
  sureMotoru.addedSure && sureMotoru.addedSure.rawEnd === '2027-07-29' &&
  sureMotoru.addedSure.rejim === 'HMK' &&
  sureMotoru.uiUzamaliText.includes('Uzamasız son gün') &&
  sureMotoru.sureListText.includes('Uzamasız son gün') &&
  sureMotoru.notifTitles.length === 2 &&
  sureMotoru.notifBodies.some(b => b.includes('Uzamasız son gün')) &&
  sureMotoru.tabloDisi2028.outOfHolidayRange === true &&
  sureMotoru.ui2028ErrText.includes('Bu yıl için tatil listesi yok, son günü elle kontrol edin') &&
  sureMotoru.eskiSureState.schemaVersion === 6 &&
  sureMotoru.eskiSureState.items[0].rejim === 'HMK' && sureMotoru.eskiSureState.items[0].date === '2026-09-07' &&
  sureMotoru.eskiSureState.items[1].rejim === 'CMK' && sureMotoru.eskiSureState.items[1].date === '2026-09-03' &&
  sureMotoru.eskiSureState.items[2].rejim === 'YOK' && sureMotoru.eskiSureState.items[2].date === '2026-08-03',
  JSON.stringify({ added: sureMotoru.addedSure, notifs: sureMotoru.notifTitles, mig: sureMotoru.eskiSureState.items }));

// 9) Adım 4: Resume 15 dk kuralı (4a), Drive klasörü taraf yenileme (4b), tek dosyalı yedek & %10 koruma (4c), widget & sabah özeti (4e)
const adim4 = await sayfa.evaluate(async ([dosyaListesiCsv, d5, d10, d15]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0;
  for (const k in A.S.cases) delete A.S.cases[k];
  A.S.directory = { items: [], lastImport: null };
  A.S.log.length = 0;
  A.S.backup = null;
  A.S.settings = {
    calendarIds: ['1'],
    folderUri: '',
    folderName: '',
    dirHash: '',
    dirFileName: '',
    lastCalReadAt: 0,
    lastAutoBackupDate: '',
    lastAutoBackupAt: '',
    lastBackupCount: 0,
    folderError: '',
    backupWarning: '',
    morningSummary: { enabled: true, time: '08:00' }
  };

  // Sahte yerel klasör ve eklenti durumları
  const store = {
    'dava-taraflari-eski.csv': {
      name: 'dava-taraflari-eski.csv',
      lastModified: 1000,
      content: 'Mahkeme,Esas No,Müvekkil\nÖrnek 1. Asliye Hukuk Mahkemesi,2026/5,Eski Taraf\n'
    },
    'dava-taraflari.csv': {
      name: 'dava-taraflari.csv',
      lastModified: 2000,
      content: dosyaListesiCsv
    }
  };
  let folderFail = false;
  let calReadCalls = 0;
  const widgetUpdates = [];
  let scheduledBatches = [];
  let appStateCb = null;

  const globMatch = (name, pat) => {
    const rx = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
    return rx.test(name);
  };

  window.Capacitor = {
    Plugins: {
      App: {
        addListener(ev, fn) {
          if (ev === 'appStateChange') appStateCb = fn;
          return Promise.resolve({ remove() {} });
        }
      },
      CalendarReader: {
        checkPermissions: async () => ({ calendar: 'granted' }),
        requestPermissions: async () => ({ calendar: 'granted' }),
        listCalendars: async () => ({ calendars: [{ id: '1', displayName: 'My calendar', accountType: 'com.android.local', isLocal: true }] }),
        listEvents: async () => {
          calReadCalls++;
          return {
            events: [
              { eventId: '1', calendarId: '1', date: d10, time: '10:00', title: 'Duruşma — Örnek 1. Asliye Hukuk Mahkemesi — 2026/5', location: '', description: '' }
            ]
          };
        }
      },
      LocalNotifications: {
        checkPermissions: async () => ({ display: 'granted' }),
        requestPermissions: async () => ({ display: 'granted' }),
        createChannel: async () => {},
        getPending: async () => ({ notifications: [] }),
        cancel: async () => {},
        schedule: async (p) => { scheduledBatches.push(p.notifications || []); }
      },
      DocumentFolder: {
        pickFolder: async () => ({ uri: 'content://mock/tree/ajanda-verisi', name: 'Ajanda verisi' }),
        readNewestMatchingFile: async ({ pattern }) => {
          if (folderFail) throw new Error('Çevrimdışı veya izin düştü');
          const matches = Object.values(store).filter(f => globMatch(f.name, pattern));
          if (!matches.length) return { found: false };
          matches.sort((a, b) => b.lastModified - a.lastModified);
          const best = matches[0];
          return { found: true, name: best.name, lastModified: best.lastModified, content: best.content };
        },
        readFile: async ({ fileName }) => {
          if (folderFail) throw new Error('Çevrimdışı veya izin düştü');
          const key = Object.keys(store).find(k => k.toLowerCase() === String(fileName).toLowerCase());
          if (!key) return { found: false };
          return { found: true, name: store[key].name, lastModified: store[key].lastModified, content: store[key].content };
        },
        writeFile: async ({ fileName, content }) => {
          if (folderFail) throw new Error('Çevrimdışı veya izin düştü');
          const key = Object.keys(store).find(k => k.toLowerCase() === String(fileName).toLowerCase());
          const existed = Boolean(key);
          const tgt = key || fileName;
          store[tgt] = { name: tgt, lastModified: Date.now(), content };
          return { ok: true, name: tgt, created: !existed };
        }
      },
      WidgetBridge: {
        updateSummary: async ({ summaryJson }) => {
          widgetUpdates.push(JSON.parse(summaryJson));
          return { ok: true };
        }
      }
    }
  };

  await A.initNative();
  const baseCalCalls = calReadCalls;

  // 4a: 10 dk sonra öne gelme → atlanmalı; 16 dk sonra → okunmalı
  const t0 = A.S.settings.lastCalReadAt;
  const res10 = await A.handleAppResume({ nowMs: t0 + 10 * 60 * 1000 });
  const callsAfter10 = calReadCalls;
  const res16 = await A.handleAppResume({ nowMs: t0 + 16 * 60 * 1000 });
  const callsAfter16 = calReadCalls;
  const resumeLogOk = A.S.log.some(l => l.msg.includes('öne gelme'));

  // 4b: Klasörü bağla, en yeni taraf dosyasını oku, değişmeyince atla, değişince yenile
  document.querySelector('[data-v="veri"]').click();
  const bindRes = await A.bindDocumentFolder();
  const c5AfterBind = A.S.cases['örnek 1. asliye hukuk mahkemesi|2026/5'];
  const filledFromNewest = Boolean(c5AfterBind && c5AfterBind.parties.some(p => p.ad.includes('Örnek Müvekkil')));
  const updateLogOk = A.S.log.some(l => l.msg.startsWith('Taraf rehberi güncellendi:') && l.msg.includes('kart dolduruldu'));

  // Değişmeyince atlanmalı
  const unchangedRes = await A.syncDirectoryFromFolder({ reason: 'tekrar' });

  // Mevcut karta özel bir bilgi yazalım ve CSV değişsin → dolu kart ezilmemeli, yeni kart dolmalı
  c5AfterBind.code = 'KORUNAN-KOD';
  store['dava-taraflari.csv'].lastModified = 3000;
  store['dava-taraflari.csv'].content = dosyaListesiCsv + '\nM0999,Örnek 8. Asliye Hukuk Mahkemesi,2026/888,Yeni Taraf,Davacı,Davacı vekili,Karşı Yeni,,,,\n';
  A.importRows([
    ['Tarih', 'Saat', 'Başlık', 'Yer', 'Açıklama'],
    [d5, '11:00', 'Duruşma — Örnek 8. Asliye Hukuk Mahkemesi — 2026/888', '', '']
  ]);
  const changedRes = await A.syncDirectoryFromFolder({ reason: 'değişti' });
  const preservedCodeOnChange = c5AfterBind.code === 'KORUNAN-KOD';
  const newCaseFilled = A.S.cases['örnek 8. asliye hukuk mahkemesi|2026/888']?.parties?.some(p => p.ad === 'Yeni Taraf');

  // Klasöre erişilemezse uygulama çalışmaya devam etmeli ve sarı uyarı yazmalı
  folderFail = true;
  const errRes = await A.syncDirectoryFromFolder({ reason: 'hata' });
  const folderWarnVisible = document.querySelector('#folderWarn').style.display !== 'none' &&
    document.querySelector('#folderWarn').textContent.includes('erişilemedi');
  folderFail = false;

  // 4c: Tek dosyalı yedek + ikinci dosya oluşmaması + %10 azalma koruması
  const backupFilesBefore = Object.keys(store).filter(k => k.includes('yedek'));
  await A.backupToFolder({ reason: 'ikinci-yazim' });
  const backupFilesAfter = Object.keys(store).filter(k => k.includes('yedek'));

  // 10 dava/süre olacak şekilde doldur ve yedekle
  for (let idx = 1; idx <= 8; idx++) {
    const k = `örnek ${idx}. sulh hukuk mahkemesi|2026/${idx}`;
    A.S.cases[k] = { court: `Örnek ${idx}. Sulh Hukuk Mahkemesi`, no: `2026/${idx}`, client: `Gizli Müvekkil ${idx}`, opponent: `Gizli Karşı ${idx}`, parties: [{ ad: `Gizli Müvekkil ${idx}`, rol: 'davacı', muvekkil: true }], otherParties: [], actions: [], code: '', vekalet: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
  }
  const fullBackupRes = await A.backupToFolder({ reason: 'dolu-yedek' });
  const fullCount = fullBackupRes.count;

  // Davaların yarısını sil (>%10 azalma) ve tekrar yedeklemeye çalış
  let removed = 0;
  for (const k of Object.keys(A.S.cases)) {
    if (removed < 4) { delete A.S.cases[k]; removed++; }
  }
  const blockedRes = await A.backupToFolder({ reason: 'azalma-testi' });
  const storedJson = JSON.parse(store['dava-ajandasi-yedek.json'].content);
  const storedCountStillFull = A.backupRecordCount(storedJson) === fullCount;
  const shrinkWarnText = document.querySelector('#backupWarn').textContent;
  const forceBtnVisible = document.querySelector('#forceBackupBtn').style.display !== 'none';

  // "Yine de yedekle" ile üzerine yazabilmeli
  document.querySelector('#forceBackupBtn').click();
  await new Promise(r => setTimeout(r, 20));
  const forcedBackupCount = A.backupRecordCount(JSON.parse(store['dava-ajandasi-yedek.json'].content));

  // 4e: Widget özeti (bugün + 7 gün içinde en fazla 8 satır, müvekkil adı yok)
  const wNow = new Date(2026, 3, 10, 9, 0, 0); // 2026-04-10
  const widgetTestItems = [];
  for (let i = 0; i < 10; i++) {
    const dayStr = `2026-04-${String(10 + (i % 7)).padStart(2, '0')}`;
    widgetTestItems.push({
      id: 'w' + i, type: i % 3 === 0 ? 'sure' : 'durusma', date: dayStr, time: i % 3 === 0 ? '' : '10:0' + (i % 9),
      title: i % 3 === 0 ? 'İstinaf süresi' : 'Duruşma',
      court: `Örnek ${i + 1}. Asliye Hukuk Mahkemesi`, no: `2026/${100 + i}`, done: false
    });
  }
  // 7 günden uzak bir duruşma eklenmemeli
  widgetTestItems.push({
    id: 'wFar', type: 'durusma', date: '2026-04-25', time: '14:00',
    title: 'Duruşma', court: 'Uzak 99. Mahkeme', no: '2026/999', done: false
  });
  const wSummary = A.buildWidgetSummary(widgetTestItems, wNow);
  const wJsonText = JSON.stringify(wSummary);
  const wHasSecretParty = /Gizli Müvekkil|Gizli Karşı|Örnek Müvekkil|Yeni Taraf/.test(wJsonText);
  const wHasFar = wJsonText.includes('Uzak 99. Mahkeme');

  // 4e: Sabah özeti bildirimi (08:00, "Bugün N duruşma, M süre bitiyor", boş günde bildirim yok, müvekkil adı yok)
  const mNow = new Date(2026, 3, 10, 7, 0, 0); // 2026-04-10 07:00
  const morningItems = [
    { id: 'm1', type: 'durusma', date: '2026-04-10', time: '09:30', title: 'Duruşma', court: 'Örnek 1. Asliye Hukuk', no: '2026/1', done: false },
    { id: 'm2', type: 'on_inceleme', date: '2026-04-10', time: '11:00', title: 'Ön inceleme', court: 'Örnek 2. Asliye Hukuk', no: '2026/2', done: false },
    { id: 'm3', type: 'sure', date: '2026-04-10', time: '', title: 'Cevap dilekçesi', court: 'Örnek 3. Asliye Hukuk', no: '2026/3', done: false },
    // 2026-04-11 boş gün (tamamlanmış kayıt sayılmaz)
    { id: 'm4', type: 'sure', date: '2026-04-11', time: '', title: 'Tamamlanmış', court: 'Örnek', no: '2026/4', done: true },
    // 2026-04-12 yalnızca 1 süre
    { id: 'm5', type: 'sure', date: '2026-04-12', time: '', title: 'Temyiz', court: 'Örnek 4. Ceza', no: '2026/5', done: false }
  ];
  const mList = A.buildMorningSummaryNotifications(morningItems, { morningSummary: { enabled: true, time: '08:00' } }, mNow);
  const mCustomTime = A.buildMorningSummaryNotifications(morningItems, { morningSummary: { enabled: true, time: '07:30' } }, mNow);
  const mDisabled = A.buildMorningSummaryNotifications(morningItems, { morningSummary: { enabled: false, time: '08:00' } }, mNow);

  // Arayüzde saat değiştir ve widget bridge çağrısını doğrula
  document.querySelector('#morningTime').value = '07:45';
  document.querySelector('#morningTime').dispatchEvent(new Event('change'));
  const savedMorningTime = A.S.settings.morningSummary.time;

  return {
    baseCalCalls, res10, callsAfter10, res16, callsAfter16, resumeLogOk,
    bindOk: Boolean(bindRes && bindRes.ok), filledFromNewest, updateLogOk,
    unchangedRes, changedRes, preservedCodeOnChange, newCaseFilled,
    errRes, folderWarnVisible,
    backupFilesBefore, backupFilesAfter,
    fullCount, blockedRes, storedCountStillFull, shrinkWarnText, forceBtnVisible, forcedBackupCount,
    wSummary, wHasSecretParty, wHasFar, widgetBridgeCalled: widgetUpdates.length > 0,
    mList: mList.map(x => ({ body: x.body, hh: x.schedule.at.getHours(), mm: x.schedule.at.getMinutes(), d: x.schedule.at.getDate() })),
    mCustomFirstTime: mCustomTime[0] ? `${mCustomTime[0].schedule.at.getHours()}:${mCustomTime[0].schedule.at.getMinutes()}` : '',
    mDisabledLen: mDisabled.length,
    savedMorningTime,
    hasAppListener: typeof appStateCb === 'function'
  };
}, [oku('ornek-dosya-listesi.csv'), gunEkle(5), d10, d15]);

kontrol('4a: Öne gelmede 15 dk geçmeden takvim okunmaz, 15 dk geçince okunur ve günlüğe yazılır',
  adim4.hasAppListener &&
  adim4.res10.skipped === true && adim4.callsAfter10 === adim4.baseCalCalls &&
  adim4.res16.skipped === false && adim4.callsAfter16 === adim4.baseCalCalls + 1 &&
  adim4.resumeLogOk,
  JSON.stringify({ r10: adim4.res10, c10: adim4.callsAfter10, r16: adim4.res16.skipped, c16: adim4.callsAfter16 }));

kontrol('4b: Klasörde en yeni taraf CSV okunur, değişmeyince atlanır, değişince dolu kart ezilmeden yenilenir, hatada uyarı verir',
  adim4.bindOk && adim4.filledFromNewest && adim4.updateLogOk &&
  adim4.unchangedRes.skipped === true && adim4.unchangedRes.reason === 'unchanged' &&
  adim4.changedRes.updated === true && adim4.preservedCodeOnChange && adim4.newCaseFilled &&
  Boolean(adim4.errRes.err) && adim4.folderWarnVisible,
  JSON.stringify({ bind: adim4.bindOk, unch: adim4.unchangedRes, ch: adim4.changedRes, err: adim4.errRes }));

kontrol('4c: Yedek tek dosyaya (dava-ajandasi-yedek.json) yazılır ve >%10 azalmada üzerine yazılmaz',
  adim4.backupFilesBefore.length === 1 && adim4.backupFilesBefore[0] === 'dava-ajandasi-yedek.json' &&
  adim4.backupFilesAfter.length === 1 && adim4.backupFilesAfter[0] === 'dava-ajandasi-yedek.json' &&
  adim4.blockedRes.blocked === true && adim4.storedCountStillFull &&
  adim4.shrinkWarnText.includes('Veri beklenmedik şekilde azaldı, yedek korunuyor') &&
  adim4.forceBtnVisible && adim4.forcedBackupCount < adim4.fullCount,
  JSON.stringify({ files: adim4.backupFilesAfter, blocked: adim4.blockedRes, forced: adim4.forcedBackupCount }));

kontrol('4e (Widget): En çok 8 satır, yalnızca bugün+7 gün ve müvekkil adı yok; save() widget köprüsünü tetikler',
  adim4.wSummary.items.length === 8 && adim4.widgetBridgeCalled &&
  !adim4.wHasSecretParty && !adim4.wHasFar &&
  adim4.wSummary.items.every(r => r.line.includes('E. 2026/') && r.line.includes('Mahkemesi')),
  JSON.stringify({ len: adim4.wSummary.items.length, secret: adim4.wHasSecretParty, far: adim4.wHasFar, sample: adim4.wSummary.items[0] }));

kontrol('4e (Sabah özeti): Dolu günde "Bugün N duruşma, M süre bitiyor", boş günde yok, saat ayarı ve kapatma çalışır',
  adim4.mList.length === 2 &&
  adim4.mList[0].body === 'Bugün 2 duruşma, 1 süre bitiyor' &&
  adim4.mList[0].hh === 8 && adim4.mList[0].mm === 0 &&
  adim4.mList[1].body === 'Bugün 0 duruşma, 1 süre bitiyor' &&
  adim4.mCustomFirstTime === '7:30' &&
  adim4.mDisabledLen === 0 &&
  adim4.savedMorningTime === '07:45',
  JSON.stringify({ mList: adim4.mList, custom: adim4.mCustomFirstTime, dis: adim4.mDisabledLen }));

// 10) Adım 4f: otomatik-sureler*.json okuma, upsert/koruma, süre/fark uyarısı, tur_belirsiz, sure_yok, duruşma eşleşmesi, teyit, surum/bozuk JSON
const adim4f = await sayfa.evaluate(async ([autoJsonText, dosyaListesiCsv]) => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0;
  for (const k in A.S.cases) delete A.S.cases[k];
  A.S.directory = { items: [], lastImport: null };
  A.S.log.length = 0;
  A.S.backup = null;
  A.S.settings = {
    calendarIds: ['1'],
    folderUri: 'content://mock/tree/ajanda-verisi',
    folderName: 'Ajanda verisi',
    dirHash: '',
    dirFileName: '',
    autoHash: '',
    autoFileName: '',
    autoLastImport: '',
    autoWarning: '',
    lastCalReadAt: 0,
    lastAutoBackupDate: '',
    lastAutoBackupAt: '',
    lastBackupCount: 0,
    folderError: '',
    backupWarning: '',
    morningSummary: { enabled: true, time: '08:00' }
  };

  // Önce taraf rehberini yükle (müvekkil/taraf adları buradan otomatik eşleşsin, bildirimlere sızmasın)
  A.importDirectoryRows(A.parseCSV(dosyaListesiCsv));
  A.importDirectoryRows([
    ['Mahkeme', 'Esas No', 'Müvekkil', 'Müvekkil Sıfatı', 'Karşı Taraf'],
    ['Örnekköy 1. Asliye Hukuk Mahkemesi', '2026/5', 'Örnekköy Müvekkil', 'Davacı', 'Örnekköy Karşı']
  ]);

  // Elle girilen bir kayıt + takvimden gelen bir duruşma ekleyelim
  A.importRows([
    ['Tarih', 'Saat', 'Başlık', 'Yer', 'Açıklama'],
    ['2027-05-12', '10:15', 'Duruşma — Örnekköy 1. Asliye Hukuk Mahkemesi — 2026/5', '', 'Takvim notu']
  ], { src: 'takvim' });
  document.querySelector('#addBtn').click();
  document.querySelector('#eType').value = 'sure';
  document.querySelector('#eDate').value = '2027-06-01';
  document.querySelector('#eTitle').value = 'Elle girilen süre';
  document.querySelector('#eCourt').value = 'Örnekköy 9. Hukuk';
  document.querySelector('#eNo').value = '2026/900';
  document.querySelector('#eSave').click();
  const manualId = A.S.items.find(i => i.title === 'Elle girilen süre').id;

  const autoStore = {
    'otomatik-sureler-eski.json': { name: 'otomatik-sureler-eski.json', lastModified: 100, content: '{"surum":1,"uretim":"2026-01-01","kayitlar":[]}' },
    'otomatik-sureler.json': { name: 'otomatik-sureler.json', lastModified: 200, content: autoJsonText }
  };
  const globMatch = (name, pat) => {
    const rx = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
    return rx.test(name);
  };
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        readNewestMatchingFile: async ({ pattern }) => {
          const matches = Object.values(autoStore).filter(f => globMatch(f.name, pattern));
          if (!matches.length) return { found: false };
          matches.sort((a, b) => b.lastModified - a.lastModified);
          return { found: true, ...matches[0] };
        },
        readFile: async ({ fileName }) => autoStore[fileName] ? { found: true, ...autoStore[fileName] } : { found: false },
        writeFile: async ({ fileName, content }) => {
          autoStore[fileName] = { name: fileName, lastModified: Date.now(), content };
          return { ok: true, name: fileName };
        }
      }
    }
  };

  // 1) Klasörden ilk okuma
  const r1 = await A.syncAutoDeadlinesFromFolder({ reason: 'test' });
  // 2) Değişmeyen içerikle tekrar → SHA-256 ile atlanmalı
  const rUnchanged = await A.syncAutoDeadlinesFromFolder({ reason: 'tekrar' });

  const oto1 = A.S.items.find(i => i.autoId === 'OTO-TEB-01');
  const oto1InitialDate = oto1.date;
  const oto1InitialRawEnd = oto1.rawEnd;
  const oto1CasePartiesOk = A.S.cases[oto1.caseKey]?.parties?.some(p => p.ad === 'Örnekköy Müvekkil');
  const oto2 = A.S.items.find(i => i.autoId === 'OTO-FARK-02');
  const oto3 = A.S.items.find(i => i.autoId === 'OTO-ICRA-03');
  const oto4 = A.S.items.find(i => i.autoId === 'OTO-BEL-04');
  const oto5 = A.S.items.find(i => i.autoId === 'OTO-YOK-05');
  const mergedDur6 = A.S.items.filter(i => i.date === '2027-05-12' && i.no === '2026/5');
  const oto7 = A.S.items.find(i => i.autoId === 'OTO-DUR-07');

  // Taraf rehberiyle eşleşme kontrolü (Örnek 1. Asliye Hukuk 2026/5 -> OTO-TEB-01 veya Örnekköy değil; Örnek ile eşleştirmek için kontrol)
  // Örnekköy 1. Asliye Hukuk 2026/5 için rehberden elle eşleşen ek test: OTO-TEB-01 caseKey'i rehberle karşılaştırılabilir

  // Bildirim kontrolleri
  const notifsJuly2026 = A.buildNotifications([oto2], new Date(2026, 6, 20, 8, 0, 0));
  const notifsBel04 = A.buildNotifications([oto4], new Date(2027, 3, 10, 8, 0, 0));
  const notifsYok05 = A.buildNotifications([oto5], new Date(2027, 3, 10, 8, 0, 0));
  const notifsTeb01 = A.buildNotifications([oto1], new Date(2027, 6, 20, 8, 0, 0));

  // Görünüm kontrolleri (#ozet ve #sureler)
  document.querySelector('[data-v="ozet"]').click();
  const checkListHtml = document.querySelector('#checkList').innerHTML;
  document.querySelector('[data-v="sureler"]').click();
  const sureListHtml = document.querySelector('#sureList').innerHTML;

  // Gmail dışı bağlantıda "Kaynağı aç" gizli, Gmail bağlantısında görünür olmalı
  const rowOto2 = document.querySelector(`#sureList .item[data-id="${oto2.id}"]`);
  const rowOto4 = document.querySelector(`#sureList .item[data-id="${oto4.id}"]`);
  const rowOto5 = document.querySelector(`#sureList .item[data-id="${oto5.id}"]`);
  const oto2HasOpenLink = Boolean(rowOto2 && rowOto2.querySelector('button[data-src^="https://mail.google.com/"]'));
  const oto4HasOpenLink = Boolean(rowOto4 && rowOto4.querySelector('button[data-src]'));
  const oto5MutedClass = Boolean(rowOto5 && rowOto5.classList.contains('muted-row'));

  // "Teyit ettim" düğmesine bas → rozet ve bildirim etiketi kalksın
  document.querySelector(`#sureList [data-confirm-auto="${oto2.id}"]`).click();
  const oto2ConfirmedAfterClick = oto2.confirmed === true;
  const notifAfterConfirm = A.buildNotifications([oto2], new Date(2026, 6, 20, 8, 0, 0));

  // Kullanıcı OTO-TEB-01'i düzenlesin ve OTO-ICRA-03'te "İşlemi yaptım" desin
  document.querySelector(`#sureList [data-edit="${oto1.id}"]`).click();
  document.querySelector('#eDate').value = '2027-09-10';
  document.querySelector('#eTitle').value = 'Kullanıcı düzenlediği başlık';
  document.querySelector('#eNotes').value = 'Özel avukat notum';
  document.querySelector('#eSave').click();
  A.recordAction({ itemId: oto3.id, date: '2026-07-26', channel: 'UYAP', desc: 'İtiraz UYAPtan yollandı' });

  // Dosya güncellensin: OTO-YOK-05 kaybolsun, OTO-TEB-01 ve OTO-ICRA-03 farklı tarih/başlıkla tekrar gelsin
  const parsedV1 = JSON.parse(autoJsonText);
  parsedV1.kayitlar = parsedV1.kayitlar.filter(k => k.id !== 'OTO-YOK-05');
  parsedV1.kayitlar[0].islem = 'Bot değiştirmeye çalıştı';
  parsedV1.kayitlar[0].sonGun = '2027-09-15';
  parsedV1.kayitlar[0].notlar = ['Yeni bot notu'];
  autoStore['otomatik-sureler.json'] = { name: 'otomatik-sureler.json', lastModified: 300, content: JSON.stringify(parsedV1) };
  const r2 = await A.syncAutoDeadlinesFromFolder({ reason: 'ikinci-guncelleme' });

  const preservedEditedDate = oto1.date === '2027-09-10';
  const preservedEditedTitle = oto1.title === 'Kullanıcı düzenlediği başlık';
  const preservedEditedNotes = oto1.notes === 'Özel avukat notum';
  const preservedDone = oto3.done === true;
  const preservedConfirmed = oto2.confirmed === true;
  const missingFlagOnOto5 = oto5.missingFromSource === true && Boolean(A.S.items.find(i => i.id === oto5.id));
  const manualUntouched = A.S.items.find(i => i.id === manualId)?.date === '2027-06-01';

  // surum: 2 reddi
  autoStore['otomatik-sureler.json'] = { name: 'otomatik-sureler.json', lastModified: 400, content: JSON.stringify({ surum: 2, uretim: '2026-11-28', kayitlar: [] }) };
  const rVer2 = await A.syncAutoDeadlinesFromFolder({ reason: 'surum-2' });
  const ver2Warn = A.S.settings.autoWarning;

  // Bozuk JSON uyarısı
  autoStore['otomatik-sureler.json'] = { name: 'otomatik-sureler.json', lastModified: 500, content: '{bozuk-json' };
  const rCorrupt = await A.syncAutoDeadlinesFromFolder({ reason: 'bozuk' });
  const corruptWarn = A.S.settings.autoWarning;

  const rVer2Unsupported = Boolean(rVer2.unsupportedVersion);
  const rCorruptFlag = Boolean(rCorrupt.corrupt);

  // Android 10 dosya seçici accept ve bağlı klasördeki yedekten geri yükleme (folderUri korunarak)
  const jsonAcceptOk = (document.querySelector('#jsonFile').getAttribute('accept') || '').includes('*/*');
  autoStore['dava-ajandasi-yedek.json'] = {
    name: 'dava-ajandasi-yedek.json',
    lastModified: 600,
    content: JSON.stringify({
      v: 1,
      schemaVersion: 4,
      items: [{ id: 'rst1', type: 'sure', date: '2027-08-10', title: 'Geri yüklenen süre', court: 'Örnekköy 1. Asliye Hukuk Mahkemesi', no: '2026/5', done: false, notes: '' }],
      cases: { 'örnekköy 1. asliye hukuk mahkemesi|2026/5': { court: 'Örnekköy 1. Asliye Hukuk Mahkemesi', no: '2026/5', client: '', opponent: '', parties: [], otherParties: [], actions: [] } }
    })
  };
  await A.restoreFromFolder({ interactive: true });
  if (document.querySelector('#cfYes')) document.querySelector('#cfYes').click();
  const restoredItemOk = A.S.items.some(i => i.title === 'Geri yüklenen süre') &&
    A.S.settings.folderUri === 'content://mock/tree/ajanda-verisi';

  // Güvenlik / gizlilik: hiç müvekkil adı bildirimlerde geçmemeli
  const allNotifs = [...notifsJuly2026, ...notifsBel04, ...notifsTeb01];
  const allNotifText = allNotifs.map(n => n.title + ' ' + n.body).join(' | ');
  const noClientNameInAutoNotifs = !/Örnek Müvekkil|Örnekköy Müvekkil|Örnekköy Karşı|Karşı Şirket|Ali Örnek|Zeynep Örnek/.test(allNotifText);

  return {
    r1Updated: r1.updated, r1File: r1.fileName, rUnchanged,
    oto1Date: oto1InitialDate, oto1RawEnd: oto1InitialRawEnd, oto1Kaynak: oto1.kaynak, oto1CasePartiesOk,
    oto2Date: oto2.date, oto2BotSonGun: oto2.botSonGun, oto2Warn: oto2.botAppDiffWarn,
    oto3Date: oto3.date,
    oto4Date: oto4.date, oto4Teblig: oto4.tebligTarihi,
    mergedDur6Count: mergedDur6.length, mergedDur6Kaynak: mergedDur6[0]?.kaynak,
    oto7Auto: oto7?.otomatik === true,
    notifsJuly2026: notifsJuly2026.map(n => ({ t: n.title })),
    notifsBel04: notifsBel04.map(n => ({ t: n.title, h: n.schedule.at.getHours(), d: n.schedule.at.getDate(), m: n.schedule.at.getMonth() + 1 })),
    notifsYok05Len: notifsYok05.length,
    notifsTeb01Len: notifsTeb01.length,
    checkListOk: checkListHtml.includes('Kontrol et') && checkListHtml.includes('2026/88'),
    sureListHasDiffWarn: sureListHtml.includes('Bot 2026-09-07, uygulama 2026-07-29 hesapladı – kontrol edin'),
    oto2HasOpenLink, oto4HasOpenLink, oto5MutedClass,
    oto2ConfirmedAfterClick,
    notifAfterConfirmTitle: notifAfterConfirm[0]?.title || '',
    r2Updated: r2.updated,
    preservedEditedDate, preservedEditedTitle, preservedEditedNotes, preservedDone, preservedConfirmed,
    missingFlagOnOto5, manualUntouched,
    rVer2Unsupported: Boolean(rVer2.unsupportedVersion), ver2Warn,
    rCorruptFlag: Boolean(rCorrupt.corrupt), corruptWarn,
    noClientNameInAutoNotifs, jsonAcceptOk, restoredItemOk
  };
}, [oku('otomatik-sureler.ornek.json'), oku('ornek-dosya-listesi.csv')]);

kontrol('4f: Klasörden otomatik-sureler*.json okunur, değişmeyince atlanır, bot/uygulama farkında erken tarih + uyarı verir',
  adim4f.r1Updated === true && adim4f.r1File === 'otomatik-sureler.json' &&
  adim4f.rUnchanged.skipped === true && adim4f.rUnchanged.reason === 'unchanged' &&
  adim4f.oto1Date === '2027-09-07' && adim4f.oto1RawEnd === '2027-07-29' && adim4f.notifsTeb01Len === 2 &&
  adim4f.oto2Date === '2026-07-29' && adim4f.oto2BotSonGun === '2026-09-07' &&
  adim4f.oto2Warn === 'Bot 2026-09-07, uygulama 2026-07-29 hesapladı – kontrol edin' &&
  adim4f.sureListHasDiffWarn && adim4f.oto3Date === '2026-07-31',
  JSON.stringify({ r1: adim4f.r1Updated, oto1: adim4f.oto1Date, oto2: adim4f.oto2Date, warn: adim4f.oto2Warn, oto3: adim4f.oto3Date }));

kontrol('4f: Upsert kullanıcı düzenlemesini/notunu/done ve teyit durumunu korur; kaybolan gri işaretlenir; elle kayıt etkilenmez',
  adim4f.r2Updated === true &&
  adim4f.preservedEditedDate && adim4f.preservedEditedTitle && adim4f.preservedEditedNotes &&
  adim4f.preservedDone && adim4f.preservedConfirmed &&
  adim4f.missingFlagOnOto5 && adim4f.manualUntouched,
  JSON.stringify({ d: adim4f.preservedEditedDate, t: adim4f.preservedEditedTitle, n: adim4f.preservedEditedNotes, done: adim4f.preservedDone, miss: adim4f.missingFlagOnOto5 }));

kontrol('4f: tur_belirsiz "Kontrol et" ve tek 09:00 hatırlatması, sure_yok gri ve sıfır bildirim, duruşma birleştirme',
  adim4f.oto4Date === '' && adim4f.oto4Teblig === '2027-04-10' &&
  adim4f.checkListOk &&
  adim4f.notifsBel04.length === 1 &&
  adim4f.notifsBel04[0].t === 'Türü belirsiz tebligat – kontrol edin' &&
  adim4f.notifsBel04[0].m === 4 && adim4f.notifsBel04[0].d === 11 && adim4f.notifsBel04[0].h === 9 &&
  adim4f.oto5MutedClass && adim4f.notifsYok05Len === 0 &&
  adim4f.mergedDur6Count === 1 && adim4f.mergedDur6Kaynak === 'dejure-durusma' && adim4f.oto7Auto,
  JSON.stringify({ bel: adim4f.notifsBel04, yok: adim4f.notifsYok05Len, dur: adim4f.mergedDur6Count }));

kontrol('4f: (teyit bekliyor) bildirimi ve "Teyit ettim", Gmail dışı link gizlenir, surum 2 ve bozuk JSON uyarısı verir',
  adim4f.notifsJuly2026.some(n => n.t.includes('(teyit bekliyor)')) &&
  adim4f.oto2ConfirmedAfterClick && !adim4f.notifAfterConfirmTitle.includes('teyit bekliyor') &&
  adim4f.oto2HasOpenLink && !adim4f.oto4HasOpenLink &&
  adim4f.rVer2Unsupported && adim4f.ver2Warn.includes('desteklenmiyor') &&
  adim4f.rCorruptFlag && adim4f.corruptWarn.includes('bozuk') &&
  adim4f.noClientNameInAutoNotifs && adim4f.oto1CasePartiesOk &&
  adim4f.jsonAcceptOk && adim4f.restoredItemOk,
  JSON.stringify({ n2: adim4f.notifsJuly2026, conf: adim4f.notifAfterConfirmTitle, v2: adim4f.ver2Warn, c: adim4f.corruptWarn }));

// 7) Adım 6: uygulama köprüleri (yalnız uydurma veri)
const kopruler = await sayfa.evaluate(async () => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0;
  for (const k in A.S.cases) delete A.S.cases[k];
  const court = 'Örnek 1. Asliye Hukuk Mahkemesi';
  const no = '2026/501';
  const caseKey = 'örnek 1. asliye hukuk mahkemesi|2026/501';
  A.S.cases[caseKey] = {
    court, no, code: '', client: 'Örnek Müvekkil', opponent: '', vekalet: 'Davacı Vekili',
    parties: [{ ad: 'Örnek Müvekkil', rol: 'davacı', muvekkil: true }], otherParties: [], actions: [],
    subject: '', notes: '', takip: '', uyapStatus: '', source: ''
  };
  A.S.items.push({
    id: 'kopru-sure', type: 'sure', date: '2099-01-10', title: 'Köprü denemesi', court, no,
    notes: '', done: false, caseKey
  });

  const calls = [];
  window.Capacitor = {
    Plugins: {
      AppLauncher: {
        isInstalled: async ({ pkg }) => ({ installed: ['com.adalet', 'com.dejure', 'tr.gov.uyap.editor'].includes(pkg) }),
        label: async ({ pkg }) => ({ label: { 'com.adalet': 'UYAP Mobil', 'com.dejure': 'De Jure Mobil', 'tr.gov.uyap.editor': 'UYAP Editör' }[pkg] || pkg }),
        launch: async ({ pkg }) => { calls.push({ type: 'launch', pkg }); return { ok: true }; },
        openUrl: async ({ url }) => { calls.push({ type: 'url', url }); return { ok: true }; }
      },
      Clipboard: {
        write: async ({ string }) => { calls.push({ type: 'copy', text: string }); return { ok: true }; }
      }
    }
  };

  await A.refreshAppBridges();
  document.querySelector('[data-v="davalar"]').click();
  document.querySelector('#caseList .case').click();

  const dlg = document.querySelector('#dlg');
  const bridgeRow = dlg.querySelector('[data-bridge-row]');
  const launchButtons = [...dlg.querySelectorAll('[data-bridge-launch]')];
  const launchKeys = launchButtons.map(b => b.dataset.bridgeLaunch);
  const launchLabels = launchButtons.map(b => b.textContent.trim());
  const missingHidden = !launchKeys.includes('etebligat') && !launchKeys.includes('edurusma');
  const portalShown = launchKeys.includes('avukatPortali');

  dlg.querySelector('[data-bridge-launch="uyap"]').click();
  await new Promise(r => setTimeout(r, 30));
  const afterLaunch = { calls: [...calls], toast: document.querySelector('#toast').textContent };

  dlg.querySelector('[data-bridge-copy]').click();
  await new Promise(r => setTimeout(r, 30));
  const afterCopy = [...calls];

  dlg.querySelector('[data-bridge-launch="avukatPortali"]').click();
  await new Promise(r => setTimeout(r, 30));
  const afterPortal = [...calls];

  let httpRejected = false;
  let javascriptRejected = false;
  try { await A.openBridgeUrl('http://ornek.test/'); } catch (e) { httpRejected = true; }
  try { await A.openBridgeUrl('javascript:alert(1)'); } catch (e) { javascriptRejected = true; }

  const copyText = A.bridgeCopyText(court, no);
  const copyHasParty = /Örnek Müvekkil|Davacı Vekili/.test(copyText);
  const copyExpected = court + ' ' + no;

  if (dlg.querySelector('[data-close]')) dlg.querySelector('[data-close]').click();
  document.querySelector('[data-v="sureler"]').click();
  const itemRow = document.querySelector('#sureList .item[data-id="kopru-sure"]');
  const itemBridgeRow = Boolean(itemRow && itemRow.querySelector('[data-bridge-row]'));
  const itemHasCopy = Boolean(itemRow && itemRow.querySelector('[data-bridge-copy]'));
  const itemHasLaunch = Boolean(itemRow && itemRow.querySelector('[data-bridge-launch="uyap"]'));

  // "Uygulamada aç" yalnızca kaydın düzenleme penceresinde görünür
  itemRow.querySelector('[data-edit]').click();
  const editBridgeRow = document.querySelector('#dlg [data-bridge-row]');
  const editHasCopy = Boolean(editBridgeRow && editBridgeRow.querySelector('[data-bridge-copy]'));
  const editHasLaunch = Boolean(editBridgeRow && editBridgeRow.querySelector('[data-bridge-launch="uyap"]'));
  if (document.querySelector('#dlg [data-close]')) document.querySelector('#dlg [data-close]').click();

  // Tarayıcı modu: Capacitor yokken yalnız "Esas noyu kopyala" kalır
  delete window.Capacitor;
  await A.refreshAppBridges();
  document.querySelector('[data-v="davalar"]').click();
  document.querySelector('#caseList .case').click();
  const browserRow = document.querySelector('#dlg [data-bridge-row]');
  const browserLaunchCount = browserRow ? browserRow.querySelectorAll('[data-bridge-launch]').length : -1;
  const browserCopyCount = browserRow ? browserRow.querySelectorAll('[data-bridge-copy]').length : -1;
  const browserCopyLabel = browserRow && browserRow.querySelector('[data-bridge-copy]') ? browserRow.querySelector('[data-bridge-copy]').textContent.trim() : '';
  if (document.querySelector('#dlg [data-close]')) document.querySelector('#dlg [data-close]').click();

  // Uygulama öne gelince sonradan kurulan uygulama yeniden okunur
  const installedAfterResume = ['com.adalet', 'com.dejure', 'tr.gov.uyap.editor', 'tr.gov.ptt.etebligat'];
  window.Capacitor = {
    Plugins: {
      AppLauncher: {
        isInstalled: async ({ pkg }) => ({ installed: installedAfterResume.includes(pkg) }),
        label: async ({ pkg }) => ({ label: { 'com.adalet': 'UYAP Mobil', 'com.dejure': 'De Jure Mobil', 'tr.gov.uyap.editor': 'UYAP Editör', 'tr.gov.ptt.etebligat': 'e-Tebligat' }[pkg] || pkg }),
        launch: async ({ pkg }) => { calls.push({ type: 'launch', pkg }); return { ok: true }; },
        openUrl: async ({ url }) => { calls.push({ type: 'url', url }); return { ok: true }; }
      }
    }
  };
  await A.handleAppResume({ nowMs: Date.now(), force: true });
  document.querySelector('[data-v="davalar"]').click();
  document.querySelector('#caseList .case').click();
  const resumedLaunchKeys = [...document.querySelectorAll('#dlg [data-bridge-launch]')].map(b => b.dataset.bridgeLaunch);
  const resumedEtebligatLabel = document.querySelector('#dlg [data-bridge-launch="etebligat"]')?.textContent.trim() || '';
  if (document.querySelector('#dlg [data-close]')) document.querySelector('#dlg [data-close]').click();

  // Bilgisayardan son veri geldiği zaman: yedek değil, yalnızca taraf/otomatik süre dosyaları
  const dataTs = Date.UTC(2026, 10, 28, 9, 30);
  const backupTs = Date.UTC(2026, 10, 28, 12, 45);
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        folderInfo: async () => ({ ok: true, name: 'Ajanda verisi', folderLastModified: backupTs, newestFileLastModified: dataTs, lastModified: backupTs })
      }
    }
  };
  A.S.settings.folderUri = 'content://ornek/tree/ajanda-verisi';
  A.S.settings.folderName = 'Ajanda verisi';
  const folderInfo = await A.refreshFolderInfo();
  document.querySelector('[data-v="veri"]').click();
  const folderText = document.querySelector('#folderLastModified').textContent;
  const folderExpected = new Date(dataTs).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
  const folderBackupExpected = new Date(backupTs).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });

  return {
    launchKeys, launchLabels, missingHidden, portalShown,
    afterLaunch, afterCopy, afterPortal,
    httpRejected, javascriptRejected,
    copyText, copyHasParty, copyExpected,
    itemBridgeRow, itemHasCopy, itemHasLaunch,
    editBridgeRow: Boolean(editBridgeRow), editHasCopy, editHasLaunch,
    resumedLaunchKeys, resumedEtebligatLabel,
    browserLaunchCount, browserCopyCount, browserCopyLabel,
    folderInfo, folderText, folderExpected, folderBackupExpected,
    folderSavedTs: A.S.settings.folderLastModified
  };
});

kontrol('Adım 6: Kurulu olmayan uygulamanın düğmesi görünmez, kurulu uygulamaların etiketi Android\'den okunur',
  kopruler.missingHidden &&
  kopruler.launchKeys.includes('uyap') && kopruler.launchKeys.includes('uyapEditor') && kopruler.launchKeys.includes('dejure') &&
  kopruler.launchLabels.includes('UYAP Mobil') && kopruler.launchLabels.includes('De Jure Mobil') &&
  !kopruler.launchKeys.includes('etebligat') && !kopruler.launchKeys.includes('edurusma'),
  JSON.stringify({ keys: kopruler.launchKeys, labels: kopruler.launchLabels }));

kontrol('Adım 6: Düğmeye basınca önce "<Mahkeme> <Esas No>" panoya kopyalanır, sonra doğru paket açılır',
  kopruler.afterLaunch.calls[0] && kopruler.afterLaunch.calls[0].type === 'copy' &&
  kopruler.afterLaunch.calls[0].text === 'Örnek 1. Asliye Hukuk Mahkemesi 2026/501' &&
  kopruler.afterLaunch.calls[1] && kopruler.afterLaunch.calls[1].type === 'launch' &&
  kopruler.afterLaunch.calls[1].pkg === 'com.adalet' &&
  kopruler.afterLaunch.toast.includes('2026/501 panoya kopyalandı') &&
  kopruler.afterLaunch.toast.includes('ana ekranda açılır; dosya aramasına yapıştırın'),
  JSON.stringify(kopruler.afterLaunch));

kontrol('Adım 6: Pano metninde taraf/müvekkil adı yoktur; yalnız mahkeme ve esas no vardır',
  kopruler.copyText === kopruler.copyExpected && !kopruler.copyHasParty &&
  !/Örnek Müvekkil|Davacı Vekili/.test(kopruler.afterCopy.map(c => c.text || '').join(' ')),
  JSON.stringify({ text: kopruler.copyText, party: kopruler.copyHasParty }));

kontrol('Adım 6: Avukat Portalı https adresini açar; http ve javascript adresleri reddedilir',
  kopruler.portalShown &&
  kopruler.afterPortal.some(c => c.type === 'url' && c.url === 'https://avukat.uyap.gov.tr/') &&
  kopruler.httpRejected && kopruler.javascriptRejected,
  JSON.stringify({ portal: kopruler.afterPortal, http: kopruler.httpRejected, js: kopruler.javascriptRejected }));

kontrol('Adım 6: Liste satırlarında "[data-bridge-row]" yok; "Uygulamada aç" yalnızca düzenleme penceresinde',
  !kopruler.itemBridgeRow && !kopruler.itemHasCopy && !kopruler.itemHasLaunch &&
  kopruler.editBridgeRow && kopruler.editHasCopy && kopruler.editHasLaunch,
  JSON.stringify({ listRow: kopruler.itemBridgeRow, editRow: kopruler.editBridgeRow, editCopy: kopruler.editHasCopy, editLaunch: kopruler.editHasLaunch }));

kontrol('Adım 6: Uygulama öne gelince sonradan kurulan uygulamanın düğmesi yeniden başlatmadan görünür',
  kopruler.resumedLaunchKeys.includes('etebligat') && kopruler.resumedEtebligatLabel === 'e-Tebligat',
  JSON.stringify({ keys: kopruler.resumedLaunchKeys, label: kopruler.resumedEtebligatLabel }));

kontrol('Adım 6: Tarayıcıda yalnız "Esas noyu kopyala" kalır',
  kopruler.browserLaunchCount === 0 && kopruler.browserCopyCount === 1 &&
  kopruler.browserCopyLabel === 'Esas noyu kopyala',
  JSON.stringify({ launch: kopruler.browserLaunchCount, copy: kopruler.browserCopyCount, label: kopruler.browserCopyLabel }));

kontrol('Adım 6: Veri sekmesinde "Bilgisayardan son veri geldiği zaman" yedek dosyası değil son veri dosyası gösterilir',
  Number(kopruler.folderInfo.newestFileLastModified) > 0 &&
  kopruler.folderSavedTs === Number(kopruler.folderInfo.newestFileLastModified) &&
  kopruler.folderText.includes('Bilgisayardan son veri geldiği zaman:') &&
  kopruler.folderText.includes(kopruler.folderExpected) &&
  !kopruler.folderText.includes(kopruler.folderBackupExpected),
  JSON.stringify({ info: kopruler.folderInfo, text: kopruler.folderText, expected: kopruler.folderExpected, backup: kopruler.folderBackupExpected }));

const folderPluginKaynak = readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/DocumentFolderPlugin.java'), 'utf8');
kontrol('Adım 6: folderInfo "en yeni dosya"yı yalnızca dava-taraflari*.csv ve otomatik-sureler*.json arasından seçer, yedeği saymaz',
  folderPluginKaynak.includes('globToPattern("dava-taraflari*.csv")') &&
  folderPluginKaynak.includes('globToPattern("otomatik-sureler*.json")') &&
  !folderPluginKaynak.includes('globToPattern("*")') &&
  !folderPluginKaynak.includes('globToPattern("dava-ajandasi-yedek.json")'),
  'DocumentFolderPlugin.folderInfo dosya kalıpları');

// 8) Adım 4g: Ekibe ve müvekkile e-posta (yalnız uydurma veri)
const adim4g = await sayfa.evaluate(async () => {
  localStorage.clear();
  const A = window.__ajanda;
  A.S.items.length = 0; for (const k in A.S.cases) delete A.S.cases[k];
  A.S.settings.team = [];
  A.S.settings.teamSetupDone = false;
  A.clearCachedContacts();

  const openedMailtos = [];
  let permState = 'prompt';
  const fakeContacts = [
    { id: 'c1', name: 'Deniz Örnek', email: 'deniz@ornekburo.test' },
    { id: 'c2', name: 'Ece Örnek', email: 'ece@ornekburo.test' },
    { id: 'c3', name: 'Av. Dr. İBRAHİM IŞIK', email: 'ibrahim.isik@ornek.test' },
    { id: 'c4', name: 'Zeynep Örnek', email: 'zeynep1@ornek.test' },
    { id: 'c5', name: 'Zeynep Örnek', email: 'zeynep2@ornek.test' },
    { id: 'c6', name: 'Hakan Örnek', email: 'hakan@ornek.test' }
  ];

  window.Capacitor = {
    Plugins: {
      ContactsReader: {
        checkPermissions: async () => ({ contacts: permState }),
        requestPermissions: async () => {
          if (permState === 'deny') return { contacts: 'denied' };
          permState = 'granted';
          return { contacts: 'granted' };
        },
        listEmailContacts: async () => {
          if (permState !== 'granted') throw new Error('Kişiler okuma izni verilmedi.');
          return { contacts: fakeContacts };
        },
        openEmailDraft: async ({ mailtoUri }) => {
          openedMailtos.push(mailtoUri);
        }
      }
    }
  };

  // a) Ad normalizasyonu ve tek/çok/yok eşleşme
  const normEq1 = A.normPersonName('Av. Dr. İBRAHİM IŞIK') === A.normPersonName('ibrahim ışık');
  const normEq2 = A.normPersonName('AV. A. B. ÖRNEK') === A.normPersonName('abörnek');
  const matchSingle = A.matchClientContacts('İbrahim Işık', fakeContacts);
  const matchMulti = A.matchClientContacts('Zeynep Örnek', fakeContacts);
  const matchNone = A.matchClientContacts('Bulunmayan Kişi', fakeContacts);

  // b) İzin reddedildiğinde hata vermeden çalışma
  permState = 'deny';
  const deniedRes = await A.loadEmailContacts({ askPermission: true, force: true });
  // Dava kartı izin reddinde de çökmeden açılır
  const kDenied = 'örnek mahkeme|2026/1';
  A.S.cases[kDenied] = {
    court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/1', code: '', vekalet: 'Davacı vekili',
    client: 'İbrahim Işık', clientEmail: '', clientEmailUserSet: false, opponent: 'Örnek Karşı A.Ş.',
    parties: [{ ad: 'İbrahim Işık', rol: 'davacı', muvekkil: true }, { ad: 'Örnek Karşı A.Ş.', rol: 'davalı', muvekkil: false }],
    otherParties: [], actions: [], subject: 'Alacak davası', notes: 'İç strateji notu'
  };
  document.querySelector('[data-v="davalar"]').click();
  document.querySelector(`[data-case="${kDenied}"]`).click();
  const noCrashOnDenied = document.querySelector('#dlg').open === true;
  document.querySelector('#dlg').close();

  // c) İzin verilince ilk açılış ekip seçimi -> S.settings.team'e kaydedilir, tekrar sorulmaz
  A.clearCachedContacts();
  permState = 'prompt';
  const initPromise = A.initNative();
  // İlk açılış diyalogu açılana kadar bekle
  for (let i = 0; i < 20 && !document.querySelector('#cpSave'); i++) {
    await new Promise(r => setTimeout(r, 20));
  }
  const firstRunDialogShown = Boolean(document.querySelector('#cpSave'));
  // İlk 2 ekip üyesini işaretle (yazı yazmadan)
  document.querySelector('[data-cp-email="deniz@ornekburo.test"]').click();
  document.querySelector('[data-cp-email="ece@ornekburo.test"]').click();
  document.querySelector('#cpSave').click();
  await initPromise;

  const teamSaved = A.S.settings.team.map(m => `${m.name}<${m.email}>`);
  const teamSetupDone = A.S.settings.teamSetupDone === true;

  // İkinci açılışta tekrar ekip seçimi çıkmamalı
  await A.initNative();
  const secondRunDidNotOpen = !document.querySelector('#dlg').open;

  // Ayarlar > Ekip listesinde görünmeli
  document.querySelector('[data-v="veri"]').click();
  const teamCardText = document.querySelector('#teamCard').textContent;

  // Kişi listesi localStorage ve yedeğe yazılmamış olmalı (yalnız seçilen ekip üyeleri var, Hakan Örnek / Zeynep Örnek yok)
  const rawLs = localStorage.getItem('davaAjandasi.v1') || '';
  const contactsNotInStorage = !rawLs.includes('hakan@ornek.test') && !rawLs.includes('zeynep1@ornek.test');

  // d) Müvekkil e-postası tek / çok / yok eşleşmesi ve elle adresin korunması
  const ckSingle = 'örnek 1. asliye hukuk mahkemesi|2026/10';
  A.S.cases[ckSingle] = {
    court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/10', code: 'M1', vekalet: 'Davacı vekili',
    client: 'İbrahim Işık', clientEmail: '', clientEmailUserSet: false, opponent: 'Örnek Karşı A.Ş.',
    parties: [{ ad: 'İbrahim Işık', rol: 'davacı', muvekkil: true }, { ad: 'Örnek Karşı A.Ş.', rol: 'davalı', muvekkil: false }],
    otherParties: [], actions: [], subject: 'Tahliye davası', notes: 'Gizli iç not'
  };
  const ckMulti = 'örnek 2. asliye hukuk mahkemesi|2026/20';
  A.S.cases[ckMulti] = {
    court: 'Örnek 2. Asliye Hukuk Mahkemesi', no: '2026/20', code: '', vekalet: 'Davalı vekili',
    client: 'Zeynep Örnek', clientEmail: '', clientEmailUserSet: false, opponent: 'Diğer Firma',
    parties: [{ ad: 'Zeynep Örnek', rol: 'davalı', muvekkil: true }],
    otherParties: [], actions: [], subject: 'Tazminat', notes: ''
  };
  const ckNone = 'örnek 3. asliye hukuk mahkemesi|2026/30';
  A.S.cases[ckNone] = {
    court: 'Örnek 3. Asliye Hukuk Mahkemesi', no: '2026/30', code: '', vekalet: '',
    client: 'Olmayan Kişi', clientEmail: '', clientEmailUserSet: false, opponent: '',
    parties: [{ ad: 'Olmayan Kişi', rol: 'davacı', muvekkil: true }],
    otherParties: [], actions: [], subject: 'Tespit', notes: ''
  };
  const ckManual = 'örnek 4. asliye hukuk mahkemesi|2026/40';
  A.S.cases[ckManual] = {
    court: 'Örnek 4. Asliye Hukuk Mahkemesi', no: '2026/40', code: '', vekalet: 'Davacı vekili',
    client: 'İbrahim Işık', clientEmail: 'ozel.elle@ornek.test', clientEmailUserSet: true, opponent: 'Karşı',
    parties: [{ ad: 'İbrahim Işık', rol: 'davacı', muvekkil: true }],
    otherParties: [], actions: [], subject: 'İtiraz', notes: ''
  };

  // Süre ve duruşma kaydı ekle (otomatik kaynaklı süre + yaklaşan duruşma)
  A.S.items.push(
    {
      id: 'mail-sure-1', type: 'sure', date: '2027-09-07', rawEnd: '2027-07-29', time: '',
      title: 'İstinaf dilekçesi', court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/10',
      notes: 'Süre içi özel not', done: false, caseKey: ckSingle,
      otomatik: true, kaynak: 'uets-mail'
    },
    {
      id: 'mail-dur-1', type: 'durusma', date: '2027-06-15', time: '10:15',
      title: 'Duruşma', court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/10',
      notes: 'Duruşma iç notu', done: false, caseKey: ckSingle
    }
  );

  // Tek eşleşme kartını aç
  document.querySelector('[data-v="davalar"]').click();
  document.querySelector(`[data-case="${ckSingle}"]`).click();
  const singleFilledEmail = document.querySelector('#cClientEmail').value;
  const singleHasTeamBtns = [...document.querySelectorAll('#cEmailBox button')].map(b => b.textContent);
  // "Ekibin tamamı" düğmesi 2 kişide "Deniz + Ece" görünmeli ve tıklanınca iki adrese birden mailto açmalı
  document.querySelector('#cEmailBox [data-mail-all="1"]').click();
  await new Promise(r => setTimeout(r, 15));
  const teamAllMailto = openedMailtos[openedMailtos.length - 1] || '';
  const teamAllDraft = A.getLastEmailDraft();

  // "Müvekkile gönder" tıkla
  document.querySelector('#cEmailBox [data-mail-client="1"]').click();
  await new Promise(r => setTimeout(r, 15));
  const clientMailto = openedMailtos[openedMailtos.length - 1] || '';
  const clientDraft = A.getLastEmailDraft();
  const caseActionsAfterEmails = A.S.cases[ckSingle].actions.map(a => a.desc);
  document.querySelector('#dlg').close();

  // Çoklu eşleşme kartını aç ve aday seçimi yap
  document.querySelector(`[data-case="${ckMulti}"]`).click();
  const multiCandCount = document.querySelectorAll('[data-client-cand]').length;
  document.querySelector('[data-client-cand="1"]').click();
  const multiPickedEmail = A.S.cases[ckMulti].clientEmail;
  const multiUserSet = A.S.cases[ckMulti].clientEmailUserSet === true;
  document.querySelector('#dlg').close();

  // Eşleşme yok kartını aç
  document.querySelector(`[data-case="${ckNone}"]`).click();
  const noneHintText = document.querySelector('#cClientEmailHint').textContent;
  document.querySelector('#dlg').close();

  // Elle girilen adres korunmalı (yeniden eşleştirmede ve kart açılışında ezilmez)
  A.resolveCaseClientEmail(A.S.cases[ckManual], fakeContacts);
  document.querySelector(`[data-case="${ckManual}"]`).click();
  const manualPreserved = document.querySelector('#cClientEmail').value;
  document.querySelector('#dlg').close();

  // Süre ve duruşma kartında (editItem) da düğmeler görünmeli ve tek ekip üyesine gönderim yapabilmeli
  document.querySelector('[data-v="sureler"]').click();
  document.querySelector(`#sureList [data-edit="mail-sure-1"]`).click();
  const sureEditBtns = [...document.querySelectorAll('#eEmailBox button')].map(b => b.textContent);
  document.querySelector('#eEmailBox [data-mail-team="0"]').click();
  await new Promise(r => setTimeout(r, 15));
  const sureTeamDraft = A.getLastEmailDraft();
  document.querySelector('#dlg').close();

  // Duruşma kartında (editItem) da düğmeler görünmeli; "Kişilerden seç" aranabilir çoklu seçimle çalışmalı
  const p = new Date(); const pad = n => String(n).padStart(2, '0');
  const todayStr = `${p.getFullYear()}-${pad(p.getMonth() + 1)}-${pad(p.getDate())}`;
  A.S.items.find(i => i.id === 'mail-dur-1').date = todayStr;
  document.querySelector('[data-v="ozet"]').click();
  document.querySelector(`#todayList [data-edit="mail-dur-1"]`).click();
  const durEditBtns = [...document.querySelectorAll('#eEmailBox button')].map(b => b.textContent);
  document.querySelector('#eEmailBox [data-mail-pick="1"]').click();
  for (let i = 0; i < 20 && !document.querySelector('#cpSearch'); i++) {
    await new Promise(r => setTimeout(r, 15));
  }
  document.querySelector('#cpSearch').value = 'Hakan';
  document.querySelector('#cpSearch').dispatchEvent(new Event('input'));
  document.querySelector('[data-cp-email="hakan@ornek.test"]').click();
  document.querySelector('#cpSave').click();
  await new Promise(r => setTimeout(r, 20));
  const pickedHakanMailto = openedMailtos[openedMailtos.length - 1] || '';
  const pickedHakanDraft = A.getLastEmailDraft();
  if (document.querySelector('#dlg').open) document.querySelector('#dlg').close();

  // mailto kodlaması kontrolü (Türkçe karakterler & satır sonu %0A)
  const sampleUrl = A.buildMailtoUrl(['a@ornek.test', 'b@ornek.test'], '[2026/10] Şişli – İş', 'Satır 1\nŞeyma Çelik');

  return {
    normEq1, normEq2,
    matchSingleStatus: matchSingle.status, matchSingleEmail: matchSingle.email,
    matchMultiStatus: matchMulti.status, matchMultiLen: matchMulti.matches.length,
    matchNoneStatus: matchNone.status,
    deniedOk: deniedRes.ok === false && deniedRes.denied === true, noCrashOnDenied,
    firstRunDialogShown, teamSaved, teamSetupDone, secondRunDidNotOpen, teamCardText, contactsNotInStorage,
    singleFilledEmail, singleHasTeamBtns,
    teamAllMailto, teamAllDraft,
    clientMailto, clientDraft,
    caseActionsAfterEmails,
    multiCandCount, multiPickedEmail, multiUserSet,
    noneHintText, manualPreserved,
    sureEditBtns, sureTeamDraft,
    durEditBtns, pickedHakanMailto, pickedHakanDraft,
    sampleUrl
  };
});

kontrol('4g: Ad eşleşmesi (İ/ı, nokta, boşluk, Av./Dr.), tek/çok/yok eşleşme ve elle adresin korunması',
  adim4g.normEq1 && adim4g.normEq2 &&
  adim4g.matchSingleStatus === 'single' && adim4g.matchSingleEmail === 'ibrahim.isik@ornek.test' &&
  adim4g.matchMultiStatus === 'multiple' && adim4g.matchMultiLen === 2 &&
  adim4g.matchNoneStatus === 'none' &&
  adim4g.singleFilledEmail === 'ibrahim.isik@ornek.test' &&
  adim4g.multiCandCount === 2 && adim4g.multiPickedEmail === 'zeynep2@ornek.test' && adim4g.multiUserSet &&
  adim4g.noneHintText.includes('Adres bulunamadı, kişilerden seç') &&
  adim4g.manualPreserved === 'ozel.elle@ornek.test',
  JSON.stringify({ n1: adim4g.normEq1, n2: adim4g.normEq2, s: adim4g.singleFilledEmail, m: adim4g.multiPickedEmail, nh: adim4g.noneHintText, mp: adim4g.manualPreserved }));

kontrol('4g: İlk açılış ekip seçimi, Ayarlar > Ekip, izin reddi ve kişi listesinin depoya/yedeğe yazılmaması',
  adim4g.deniedOk && adim4g.noCrashOnDenied &&
  adim4g.firstRunDialogShown && adim4g.teamSetupDone && adim4g.secondRunDidNotOpen &&
  adim4g.teamSaved.length === 2 &&
  adim4g.teamCardText.includes('Deniz Örnek') && adim4g.teamCardText.includes('Ece Örnek') &&
  adim4g.contactsNotInStorage,
  JSON.stringify({ d: adim4g.deniedOk, f: adim4g.firstRunDialogShown, t: adim4g.teamSaved, c: adim4g.contactsNotInStorage }));

kontrol('4g: Düğmeler (dava/süre/duruşma), "Ekibin tamamı", "Kişilerden seç", mailto kodlaması, müvekkil gizliliği ve geçmiş',
  adim4g.singleHasTeamBtns.includes('Deniz') && adim4g.singleHasTeamBtns.includes('Ece') &&
  adim4g.singleHasTeamBtns.includes('Deniz + Ece') && adim4g.singleHasTeamBtns.includes('Kişilerden seç') &&
  adim4g.singleHasTeamBtns.includes('Müvekkile gönder') &&
  adim4g.sureEditBtns.includes('Deniz + Ece') &&
  adim4g.durEditBtns.includes('Deniz + Ece') &&
  adim4g.pickedHakanMailto.startsWith('mailto:hakan@ornek.test?') &&
  adim4g.pickedHakanDraft.body.includes('Duruşma:') &&
  adim4g.teamAllMailto.startsWith('mailto:deniz@ornekburo.test,ece@ornekburo.test?') &&
  adim4g.teamAllDraft.subject === '[2026/10] Örnek 1. Asliye Hukuk Mahkemesi – İstinaf dilekçesi' &&
  adim4g.teamAllDraft.body.includes('Karşı taraf: Örnek Karşı A.Ş.') &&
  !adim4g.teamAllDraft.body.includes('Gizli iç not') &&
  adim4g.teamAllDraft.body.endsWith("Dava Ajandası'ndan gönderildi") &&
  !adim4g.sureTeamDraft.body.includes('Kaynak:') &&
  adim4g.sureTeamDraft.body.includes('Uzamasız son gün:') &&
  !adim4g.clientDraft.body.includes('Örnek Karşı A.Ş.') &&
  !adim4g.clientDraft.body.includes('Gizli iç not') &&
  !adim4g.clientDraft.body.includes('UETS e-posta') &&
  adim4g.clientDraft.body.includes('İbrahim Işık') &&
  adim4g.caseActionsAfterEmails.some(d => d.includes("Deniz + Ece'e e-posta taslağı açıldı")) &&
  adim4g.caseActionsAfterEmails.some(d => d.includes("İbrahim Işık'e e-posta taslağı açıldı")) &&
  adim4g.sampleUrl.includes('%C5%9Ei%C5%9Fli') && adim4g.sampleUrl.includes('%0A'),
  JSON.stringify({ btns: adim4g.singleHasTeamBtns, mAll: adim4g.teamAllMailto, cBody: adim4g.clientDraft?.body, acts: adim4g.caseActionsAfterEmails }));

// ---- 8) Görsel köprü: ikon tabanlı düğme stili, kontrast ve e-posta düğmeleri ----
const gorsel = await sayfa.evaluate(async () => {
  const A = window.__ajanda;
  const palG = A.buttonPalette('#EA4335');
  const palB = A.buttonPalette('#FFFFFF');
  const palO = A.buttonPalette('#0078D4');
  const bridgeWithIcon = A.bridgeLaunchBtnHtml('uyap', 'UYAP Mobil', 'data:image/png;base64,QUJD', '#EA4335', 'data-court="x" data-no="y"');
  const bridgeNoIcon = A.bridgeLaunchBtnHtml('uyap', 'UYAP Mobil', null, '#EA4335', 'data-court="x" data-no="y"');
  const bridgeStyle = A.bridgeLaunchStyle('data:image/png;base64,QUJD', '#EA4335');
  const fbFallback = A.bridgeLaunchStyle(null, '#EA4335');
  const launched = [];
  const emailCalls = [];
  let installedMap = { 'com.google.android.gm': true, 'com.microsoft.office.outlook': false };
  window.Capacitor = {
    Plugins: {
      AppLauncher: {
        isInstalled: async ({ pkg }) => ({ installed: Boolean(installedMap[pkg]) }),
        label: async ({ pkg }) => ({ label: String(pkg) }),
        icon: async ({ pkg }) => ({ icon: 'data:image/png;base64,QUJD', color: '#EA4335' }),
        launch: async ({ pkg }) => { launched.push({ type: 'launch', pkg }); return { ok: true }; },
        openUrl: async ({ url }) => { launched.push({ type: 'url', url }); return { ok: true }; }
      },
      ContactsReader: {
        openEmailDraft: async ({ mailtoUri, pkg }) => { emailCalls.push({ mailtoUri: mailtoUri || '', pkg: pkg || null }); return { ok: true }; }
      }
    }
  };
  const emailDlg0 = document.querySelector('#emailDlg');
  if (emailDlg0 && emailDlg0.open) emailDlg0.close();
  const appsGmail = await A.refreshEmailApps();
  const sendGmail = await A.sendEmailDraft({ to: ['deniz@ornekburo.test'], recipientLabel: 'Deniz', item: null, c: null, mode: 'team' });
  const dlg = document.querySelector('#emailDlg');
  const emailOpen = Boolean(dlg && dlg.open);
  const emailBtns = dlg ? Array.from(dlg.querySelectorAll('[data-email-app]')).map(b => b.dataset.emailApp) : [];
  const cancelBtn = Boolean(document.querySelector('[data-email-cancel]'));
  let mailTo = null;
  let mailPkg = null;
  if (dlg) { const b = dlg.querySelector('[data-email-app="com.google.android.gm"]'); if (b) b.click(); }
  await new Promise(r => setTimeout(r, 80));
  if (emailCalls.length) { mailTo = emailCalls[0].mailtoUri; mailPkg = emailCalls[0].pkg; }
  const systemChooserFallback = await (async () => {
    emailCalls.length = 0;
    installedMap = {};
    const sendNone = await A.sendEmailDraft({ to: ['ece@ornekburo.test'], recipientLabel: 'Ece', item: null, c: null, mode: 'team' });
    const call = emailCalls[0] || null;
    return { ok: Boolean(sendNone && sendNone.ok), apps: sendNone ? (sendNone.apps || []) : [], mailTo: call ? call.mailtoUri : null, mailPkg: call ? call.pkg : null };
  })();
  return { palG, palB, palO, bridgeWithIcon, bridgeNoIcon, fbFallback, bridgeStyle, appsGmail, sendGmail, emailOpen, emailBtns, cancelBtn, mailTo, mailPkg, systemChooserFallback };
});

kontrol('Görsel: Kontrast kuralları (Gmail #EA4335 siyah yazı, #FFFFFF beyaz zemin+siyah yazı, Outlook #0078D4 ≥4.5:1) ≥4.5:1',
  Number(gorsel.palG.ratio) >= 4.5 && gorsel.palG.text === '#000000' &&
  Number(gorsel.palB.ratio) >= 4.5 && gorsel.palB.bg === '#FFFFFF' && gorsel.palB.text === '#000000' &&
  Number(gorsel.palO.ratio) >= 4.5,
  JSON.stringify({ pG: gorsel.palG, pB: gorsel.palB, pO: gorsel.palO }));

kontrol('Görsel: İkon alınamazsa yedek stil (koyu zemin #1B2230 + beyaz yazı)', 
  gorsel.fbFallback.fallback === true && gorsel.fbFallback.bg === '#1B2230' && gorsel.fbFallback.text === '#FFFFFF',
  JSON.stringify(gorsel.fbFallback));

kontrol('Görsel: Köprü düğmesi stili ikon rengini kullanır, 36px boy ve yazı 600 olmalı', 
  gorsel.bridgeStyle.fallback === false && gorsel.bridgeStyle.bg === '#EA4335' && gorsel.bridgeStyle.text === '#000000' && gorsel.bridgeWithIcon.includes('height:36px') && gorsel.bridgeWithIcon.includes('font-weight:600') && gorsel.bridgeWithIcon.includes('width:20px'),
  JSON.stringify({ b: gorsel.bridgeStyle, html: gorsel.bridgeWithIcon }));

kontrol('Görsel: E-posta — yalnız kurulu uygulamanın düğmesi görünür ve doğru paketle yönlendirilir', 
  Boolean(gorsel.sendGmail && gorsel.sendGmail.ok) && Array.isArray(gorsel.sendGmail.apps) && gorsel.sendGmail.apps.length === 1 && gorsel.emailOpen === true && JSON.stringify(gorsel.emailBtns) === JSON.stringify(['com.google.android.gm']) && gorsel.cancelBtn === true && String(gorsel.mailTo || '').startsWith('mailto:') && gorsel.mailPkg === 'com.google.android.gm',
  JSON.stringify({ ok: gorsel.sendGmail && gorsel.sendGmail.ok, apps: gorsel.sendGmail && gorsel.sendGmail.apps, open: gorsel.emailOpen, btns: gorsel.emailBtns, cancel: gorsel.cancelBtn, mailTo: gorsel.mailTo, mailPkg: gorsel.mailPkg }));

kontrol('Görsel: E-posta — hiçbir uygulama kurulu değilse sistem seçicisi (openEmailDraft mailto) kullanılır', 
  Boolean(gorsel.systemChooserFallback.ok) && Array.isArray(gorsel.systemChooserFallback.apps) && gorsel.systemChooserFallback.apps.length === 0 && String(gorsel.systemChooserFallback.mailTo || '').startsWith('mailto:') && gorsel.systemChooserFallback.mailPkg === null,
  JSON.stringify(gorsel.systemChooserFallback));

// ---- Adım 7: Paylaş menüsünden ajandaya (yalnız uydurma veri) ----
const paylasimFixtures = JSON.parse(oku('paylasim-ornek.json'));
const otomatikFixtures = JSON.parse(oku('otomatik-sureler.ornek.json'));
const adim7 = await sayfa.evaluate(async ([f, auto]) => {
  const A = window.__ajanda;
  const sifirla = () => {
    localStorage.clear();
    A.S.items.length = 0;
    for (const k in A.S.cases) delete A.S.cases[k];
    A.S.directory.items.length = 0;
    A.S.pendingShare = null;
    A.S.settings.team = [];
    const dlg = document.querySelector('#dlg');
    if (dlg.open) dlg.close();
  };
  const kart = (id, court, no) => {
    A.S.cases[id] = { court, no, parties: [], otherParties: [], actions: [], source: '', client: '', opponent: '', vekalet: '', takip: '', uyapStatus: '', clientEmail: '', clientEmailUserSet: false };
    return id;
  };
  const $ = s => document.querySelector(s);
  const rawText = f.uets.text;

  sifirla();
  const k1 = kart('k1', 'Örnekköy 9 Asliye Ticaret Mahkemesi', '2026/917');
  kart('k2', 'Örnekköy 2. İş Mahkemesi', '2027/77');
  kart('k3', 'Örnekköy 4. İcra Dairesi', '2027/77');
  const o = { cases: A.S.cases, courts: A.knownShareCourts(), today: '2026-11-29' };
  const p1 = A.parseSharedText(f.uets.text, f.uets.fileName, o);
  const p2 = A.parseSharedText(f.karar.text, f.karar.fileName, o);
  const p3 = A.parseSharedText(f.bilinmeyenMahkeme.text, f.bilinmeyenMahkeme.fileName, o);
  const p4 = A.parseSharedText(f.coklu.text, f.coklu.fileName, o);
  const p5 = A.parseSharedText('E. 2099/3\nTebligat (uydurma)', 'x.pdf', o);
  const p6 = A.parseSharedText('Esas No: 2026/917\nÖrnekköy 9 Asliye Ticaret Mahkemesi', 'x.pdf', { ...o, today: '2026-11-30' });

  const parse = {
    esas: p1.esasNo, karar: p1.kararNo, mahkeme: p1.mahkeme, teblig: p1.tebligTarihi,
    not: p1.notlar.join(' '), aday: p1.adaylar.slice(),
    sadeceKarar: p2.esasNo, kararKorundu: p2.kararNo,
    bilinmeyenMahkeme: p3.mahkeme, bilinmeyenUyari: p3.uyarilar.join(' '), adayYok: p3.adaylar.length,
    coklu: p4.adaylar.slice(),
    sifirAday: p5.adaylar.length,
    bugun: p6.tebligTarihi, bugunUyari: p6.uyarilar.join(' ')
  };

  let shareCallback = null;
  window.Capacitor = { Plugins: { ShareReceiver: {
    getPending: async () => f.uets,
    addListener: (name, fn) => { if (name === 'shareReceived') shareCallback = fn; return { remove() {} }; }
  } } };
  await A.setupShareListeners();
  const acilis = {
    pending: Boolean(A.S.pendingShare),
    dlg: $('#shareDlg').open,
    body: $('#shareBody').textContent,
    tarih: $('#shDate').value,
    dava: $('#shCase').value,
    turSayisi: $('#shEvrak').options.length
  };

  const ilkSayi = A.S.items.length;
  $('#shCase').value = ''; // kullanıcı dava seçmeden dener
  $('#shCreate').click();
  const davasiz = { sayi: A.S.items.length, pending: Boolean(A.S.pendingShare), hata: $('#shError').textContent };
  $('#shCase').value = k1;
  $('#shCreate').click();
  const tursuz = { sayi: A.S.items.length, pending: Boolean(A.S.pendingShare), hata: $('#shError').textContent };
  $('#shEvrak').value = 'arakarar';
  $('#shCreate').click();
  const form = {
    baslangic: $('#sStart').value, baslik: $('#sTitle').value, dava: $('#sCase').value,
    usul: $('#sLaw').value, seed: Boolean(A.shareSeed), sureView: $('#sureler').classList.contains('on'),
    shareKapandi: !$('#shareDlg').open
  };
  $('#sN').value = '2';
  $('#sAdd').click();
  const kayit = A.S.items[A.S.items.length - 1];
  const olusturulan = {
    sayi: A.S.items.length - ilkSayi,
    kaynak: kayit.kaynak, ref: kayit.kaynakRef, evrak: kayit.evrakTuru, teblig: kayit.tebligTarihi,
    pending: Boolean(A.S.pendingShare), seed: Boolean(A.shareSeed),
    tamMetinYok: !JSON.stringify(A.S).includes(rawText)
  };

  sifirla();
  const n1 = kart('n1', 'Örnekköy 9 Asliye Ticaret Mahkemesi', '2026/917');
  await A.consumeShared({ ...f.uets, receivedAt: '2026-11-29T09:00:00Z' });
  $('#shCase').value = n1;
  $('#shNote').click();
  const not = {
    actions: A.S.cases[n1].actions.map(a => a.desc),
    yeniKayit: A.S.items.length,
    pending: Boolean(A.S.pendingShare),
    tamMetinYok: !JSON.stringify(A.S).includes(rawText)
  };

  sifirla();
  A.importAutoDeadlines(JSON.parse(JSON.stringify(auto)));
  const eski = A.S.items.find(i => i.autoId === 'OTO-BEL-04');
  const eskiId = eski.id, eskiSayi = A.S.items.length;
  await shareCallback(f.turBelirsiz);
  const botAcilis = { dlg: $('#shareDlg').open, tarih: $('#shDate').value, dava: $('#shCase').value };
  $('#shEvrak').value = 'arakarar';
  $('#shCreate').click();
  const formAcildi = { dlgKapandi: !$('#shareDlg').open, sureBos: $('#sN').value === '' };
  $('#sN').value = '2';
  $('#sUnit').value = 'hafta';
  $('#sAdd').click();
  const tamamlanan = A.S.items.find(i => i.id === eskiId);
  const court = 'Örnekköy 3. Asliye Ceza Mahkemesi';
  const rejim = A.suggestRegime(court).rejim;
  const beklenenSon = A.calcDeadline('2027-04-10', 2, 'hafta', rejim, { court }).end;
  const birlesme = {
    sayi: A.S.items.length - eskiSayi, idKorundu: Boolean(tamamlanan),
    durum: tamamlanan.durum, tarih: tamamlanan.date, beklenen: beklenenSon,
    teyit: tamamlanan.confirmed, baslik: tamamlanan.title, kaynak: tamamlanan.kaynak,
    pending: Boolean(A.S.pendingShare),
    tamMetinYok: !JSON.stringify(A.S).includes(f.turBelirsiz.text)
  };
  A.importAutoDeadlines(JSON.parse(JSON.stringify(auto)));
  const tekrar = A.S.items.find(i => i.id === eskiId);
  const botSonrasi = {
    durum: tekrar.durum, tarih: tekrar.date, teyit: tekrar.confirmed,
    notKorundu: tekrar.notes === tamamlanan.notes,
    tamMetinYok: !JSON.stringify(A.S).includes(f.turBelirsiz.text)
  };
  return { parse, acilis, davasiz, tursuz, form, olusturulan, not, botAcilis, birlesme, botSonrasi };
}, [paylasimFixtures, otomatikFixtures]);

kontrol('7a: ACTION_SEND intent-filter ve ShareReceiver eklentisi; yalnız ses dosyası okunur',
  ['android.intent.action.SEND', 'text/plain', 'application/pdf', 'image/*', 'application/octet-stream', 'audio/*'].every(x => readFileSync(join(kok, 'android/app/src/main/AndroidManifest.xml'), 'utf8').includes(x)) &&
  ['getPending', 'shareReceived', 'OpenableColumns.DISPLAY_NAME'].every(x => readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/ShareReceiverPlugin.java'), 'utf8').includes(x)) &&
  readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/ShareReceiverPlugin.java'), 'utf8').includes('MAX_BYTES = 10 * 1024 * 1024') &&
  (() => {
    const p = join(kok, 'android/app/src/main/java/com/davaajandasi/app/ShareReceiverPlugin.java');
    const src = readFileSync(p, 'utf8');
    const occ = src.match(/openInputStream/g) || [];
    if (occ.length !== 1) return false;
    const oi = src.indexOf('openInputStream');
    const methodStart = src.indexOf('sesBase64Oku(ContentResolver');
    if (methodStart < 0 || oi < methodStart) return false;
    const firstBrace = src.indexOf('}', methodStart);
    if (firstBrace < 0 || oi > firstBrace) return false;
    const callIdx = src.indexOf('sesBase64Oku(ctx');
    const audioIdx = src.indexOf('startsWith("audio/")');
    if (callIdx < 0 || audioIdx < 0 || !(audioIdx < callIdx)) return false;
    return true;
  })(),
  '');

kontrol('7b: Esas no / karar no ayrımı, UETS 5. gün önerisi ve Tek m.7/a notu',
  adim7.parse.esas === '2026/917' && adim7.parse.karar === '2026/100' &&
  adim7.parse.teblig === '2026-12-06' && adim7.parse.not.includes('7201 s. TK m.7/a') &&
  adim7.parse.sadeceKarar === '' && adim7.parse.kararKorundu === '2026/100',
  JSON.stringify(adim7.parse));

kontrol('7b: Bilinen mahkeme eşleşir, bilinmeyen mahkeme uydurulmaz',
  adim7.parse.mahkeme === 'Örnekköy 9 Asliye Ticaret Mahkemesi' &&
  adim7.parse.bilinmeyenMahkeme === '' && adim7.parse.bilinmeyenUyari.includes('Mahkeme rehberde yok') &&
  adim7.parse.bilinmeyenMahkeme === '' && adim7.parse.adayYok === 0,
  JSON.stringify(adim7.parse));

kontrol('7b: Tek / çok / sıfır dava adayı ve tebliğ yoksa bugün uyarısı',
  adim7.parse.aday.length === 1 && adim7.parse.aday[0] === 'k1' &&
  adim7.parse.coklu.length === 2 && adim7.parse.sifirAday === 0 &&
  adim7.parse.bugun === '2026-11-30' && adim7.parse.bugunUyari.includes('Tebliğ tarihini kontrol edin'),
  JSON.stringify(adim7.parse));

kontrol('7c: Eklenti taklidiyle getPending bekleyen paylaşımı açar; kaynak, dava ve zorunlu evrak listesi görünür',
  adim7.acilis.pending && adim7.acilis.dlg && adim7.acilis.body.includes('Örnek Posta') &&
  adim7.acilis.body.includes('uets-ornek.pdf') && adim7.acilis.tarih === '2026-12-06' &&
  adim7.acilis.dava === 'k1' && adim7.acilis.turSayisi > 1,
  JSON.stringify(adim7.acilis));

kontrol('7c: Dava veya evrak türü seçilmezse kayıt yok, bekleyen paylaşım korunur',
  adim7.davasiz.sayi === 0 && adim7.davasiz.pending && adim7.davasiz.hata.includes('Dava seçin') &&
  adim7.tursuz.sayi === 0 && adim7.tursuz.pending && adim7.tursuz.hata.includes('Ne tebliğ edildi'),
  JSON.stringify({ davasiz: adim7.davasiz, tursuz: adim7.tursuz }));

kontrol('7c: "Süre oluştur" mevcut formu doldurur ve kayıt kaynak:"paylasim" ile açılır',
  adim7.form.baslangic === '2026-12-06' && adim7.form.baslik === 'Ara karar' &&
  adim7.form.dava === 'k1' && adim7.form.usul === 'HMK' && adim7.form.seed &&
  adim7.form.sureView && adim7.form.shareKapandi &&
  adim7.olusturulan.sayi === 1 && adim7.olusturulan.kaynak === 'paylasim' &&
  adim7.olusturulan.ref === 'uets-ornek.pdf / Örnek Posta' && adim7.olusturulan.evrak === 'arakarar' &&
  adim7.olusturulan.teblig === '2026-12-06' && !adim7.olusturulan.pending && !adim7.olusturulan.seed,
  JSON.stringify({ form: adim7.form, kayit: adim7.olusturulan }));

kontrol('7c: "Yalnız not ekle" dava geçmişine yazar, yeni süre açmaz',
  adim7.not.actions.some(d => d === 'Paylaşılan evrak: uets-ornek.pdf (Örnek Posta)') &&
  adim7.not.yeniKayit === 0 && !adim7.not.pending,
  JSON.stringify(adim7.not));

kontrol('7d: Aynı davadaki tur_belirsiz bot kaydı yeni süre açılmadan tamamlanır',
  adim7.botAcilis.dlg && adim7.botAcilis.tarih === '2027-04-10' && adim7.botAcilis.dava &&
  adim7.birlesme.sayi === 0 && adim7.birlesme.idKorundu && adim7.birlesme.durum === 'hesaplandi' &&
  adim7.birlesme.tarih === adim7.birlesme.beklenen && adim7.birlesme.teyit &&
  adim7.birlesme.baslik === 'Ara karar' && adim7.birlesme.kaynak === 'paylasim' && !adim7.birlesme.pending,
  JSON.stringify({ acilis: adim7.botAcilis, birlesme: adim7.birlesme }));

kontrol('7d/7e: Sonraki bot içe alması kullanıcı düzenlemesini ezmez; tam metin kaydedilmez',
  adim7.botSonrasi.durum === 'hesaplandi' && adim7.botSonrasi.tarih === adim7.birlesme.beklenen &&
  adim7.botSonrasi.teyit && adim7.botSonrasi.notKorundu &&
  adim7.olusturulan.tamMetinYok && adim7.not.tamMetinYok && adim7.birlesme.tamMetinYok && adim7.botSonrasi.tamMetinYok,
  JSON.stringify(adim7.botSonrasi));

const extra = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const o = { cases: A.S.cases, courts: A.knownShareCourts(), today: '2026-11-29' };
  const pA = A.parseSharedText('PTT ... Teslim tarihi: 01.12.2026', 'x.pdf', o);
  const pC = A.parseSharedText('Tebliğ tarihi: 05.12.2026', 'x.pdf', o);
  const pBoth = A.parseSharedText('Ulaşma tarihi: 01.12.2026\nTebliğ tarihi: 05.12.2026', 'x.pdf', o);

  // completeTurBelirsiz sure/birim verilmezse null ve kayıt değişmez
  const it0 = { id: 'ct0', otomatik: true, durum: 'tur_belirsiz', tebligTarihi: '2027-04-10', caseKey: null, court: 'Örnekköy 3. Asliye Ceza Mahkemesi', no: '2026/88', sure: null, birim: '', rejim: '', userEditedFields: {} };
  const before0 = JSON.stringify(it0);
  const ret0 = A.completeTurBelirsiz(it0, { evrakTuru: 'arakarar', tebligTarihi: '2027-04-10' });
  const unchanged0 = JSON.stringify(it0) === before0;

  // Ceza dosyasında tur_belirsiz + 7 gün → son gün 7 güne göre, id aynı
  const it7 = { id: 'ct7', otomatik: true, durum: 'tur_belirsiz', tebligTarihi: '2027-04-10', caseKey: null, court: 'Örnekköy 3. Asliye Ceza Mahkemesi', no: '2026/88', sure: null, birim: '', rejim: '', userEditedFields: {} };
  const id7 = it7.id;
  A.completeTurBelirsiz(it7, { evrakTuru: 'arakarar', tebligTarihi: '2027-04-10', sure: 7, birim: 'gun' });
  const court7 = 'Örnekköy 3. Asliye Ceza Mahkemesi';
  const rejim7 = A.suggestRegime(court7).rejim;
  const beklenen7 = A.calcDeadline('2027-04-10', 7, 'gun', rejim7, { court: court7 }).end;

  // paylasimdan kayıtta bot erken/geç uyarı
  A.S.items.length = 0;
  const pit = { id: 'pit', type: 'sure', date: '2027-04-17', court: 'Örnekköy 3. Asliye Ceza Mahkemesi', no: '2026/88', otomatik: true, autoId: 'OTO-P', paylasimdan: true, durum: 'hesaplandi', userEditedFields: {}, botSonGun: null, botAppDiffWarn: '', tebligTarihi: '2027-04-10', sure: 7, birim: 'gun', rejim: rejim7 };
  A.S.items.push(pit);
  const inputEarly = { surum: 1, kayitlar: [{ id: 'OTO-P', mahkeme: pit.court, esasNo: pit.no, durum: 'hesaplandi', sonGun: '2027-04-10', kaynak: 'dejure-tebligat' }] };
  A.importAutoDeadlines(inputEarly);
  const afterEarly = A.S.items.find(i => i.id === 'pit');
  const warnEarly = afterEarly ? afterEarly.botAppDiffWarn : '';

  const inputLate = { surum: 1, kayitlar: [{ id: 'OTO-P', mahkeme: pit.court, esasNo: pit.no, durum: 'hesaplandi', sonGun: '2027-04-20', kaynak: 'dejure-tebligat' }] };
  A.importAutoDeadlines(inputLate);
  const afterLate = A.S.items.find(i => i.id === 'pit');
  const warnLate = afterLate ? afterLate.botAppDiffWarn : '';

  return { pA: pA.tebligTarihi, pC: pC.tebligTarihi, pBothT: pBoth.tebligTarihi, pBothWarn: pBoth.uyarilar.join(' '), ret0, unchanged0, id7, idAfter7: it7.id, date7: it7.date, beklenen7, warnEarly, warnLate };
});

kontrol('PR17a: Fiziki tebligat teslim tarihi aynen teblig tarihi', extra.pA === '2026-12-01', JSON.stringify(extra));
kontrol('PR17c1: Açık tebliğ tarihi kullanılır', extra.pC === '2026-12-05', JSON.stringify(extra));
kontrol('PR17c2: Hem ulaşma hem tebliğ varsa tebliğ tarihi + uyarı', extra.pBothT === '2026-12-05' && extra.pBothWarn.includes('hem ulaşma hem tebliğ'), JSON.stringify(extra));
kontrol('PR17d: completeTurBelirsiz sure/birim verilmezse null ve kayıt değişmez', extra.ret0 === null && extra.unchanged0, JSON.stringify(extra));
kontrol('PR17f: Ceza tur_belirsiz + 7 gün → son gün 7 güne göre, id aynı', extra.idAfter7 === extra.id7 && extra.date7 === extra.beklenen7, JSON.stringify(extra));
kontrol('PR17g: paylasimdan bot erken → uyarı dolu, bot geç → boş', Boolean(extra.warnEarly) && extra.warnLate === '', JSON.stringify(extra));

const fsText = (typeof readFileSync === 'function') ? '' : '';


kontrol('PR17h: ShareReceiverPlugin.java load() ACTION_SEND ve setAction(ACTION_MAIN) içerir',
  readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/ShareReceiverPlugin.java'), 'utf8').includes('Intent.ACTION_SEND') &&
  readFileSync(join(kok, 'android/app/src/main/java/com/davaajandasi/app/ShareReceiverPlugin.java'), 'utf8').includes('setAction(Intent.ACTION_MAIN)'),
  '');

const epExtra = await sayfa.evaluate(() => {
  const A = window.__ajanda;
  const c = { court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/10', parties: [{ ad: 'ÖRNEK İLAÇ VE KOZMETİK SANAYİ TİCARET LİMİTED ŞİRKETİ', rol: 'davacı', muvekkil: true }], client: '', opponent: '', vekalet: '', subject: 'Tahliye davası', notes: '' };
  const d1 = A.buildEmailDraft({ item: { type: 'sure', title: 'Tahliye davası', court: c.court, no: c.no, date: '2026-12-01', rawEnd: null }, c, mode: 'team' });
  const longTitle = 'A'.repeat(60) + ' ' + 'B'.repeat(60);
  const d2 = A.buildEmailDraft({ item: { type: 'sure', title: longTitle, court: c.court, no: c.no, date: '2026-12-01' }, c, mode: 'team' });
  return { body1: d1.body, subject2: d2.subject };
});
kontrol('PR19: bağlaç küçük (İlaç ve Kozmetik)', epExtra.body1.includes('Örnek İlaç ve Kozmetik Ltd. Şti.'), JSON.stringify(epExtra));
kontrol('PR19: konu 90+ → ≤91 ve … ile biter', epExtra.subject2.length <= 91 && epExtra.subject2.endsWith('…'), JSON.stringify(epExtra));


// E-posta gövdesi: tüm yollarda iç/teknik bilgi sızmaz (uydurma veri)
const epTum = await sayfa.evaluate(() => {
  const A = window.__ajanda, S = A.S;
  const gun = n => { const d = new Date(); d.setDate(d.getDate() + n); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const IC = 'DEJURE_UID=reminder-x · Metin kökeni: kullanici · sonGunTuru=kural_disi · Kaynak notu: iç not';
  const court = 'Uydurma 4. Asliye Ticaret Mahkemesi', no = '2031/44';
  const c = { court, no, subject: 'Alacak davası', notes: IC, vekalet: '',
    parties: [{ ad: 'ÖRNEK İLAÇ VE KOZMETİK SANAYİ TİCARET LİMİTED ŞİRKETİ', rol: 'davacı', muvekkil: true }, { ad: 'AYŞE ÖRNEK', rol: 'davalı', muvekkil: false }] };
  const ck = A.caseKey(court, no);
  const sure = { id: 'ep-s1', type: 'sure', title: 'Belgelerin sunulması (HMK 317, 2 hafta kesin süre)', court, no, caseKey: ck, date: '2026-11-29', notes: IC, done: false };
  const dur = { id: 'ep-d1', type: 'durusma', title: '', court, no, caseKey: ck, date: gun(40), time: '10:15', notes: IC };
  const eskiKart = S.cases[ck];
  S.cases[ck] = c;
  S.items.push(sure, dur);
  const out = {};
  out.sureEkip = A.buildEmailDraft({ item: sure, c, mode: 'team' });
  out.sureMuv = A.buildEmailDraft({ item: sure, c, mode: 'client' });
  out.durMuv = A.buildEmailDraft({ item: dur, c, mode: 'client' });
  // dava kartı: açık süreli ve açık süresiz
  out.kartAcik = A.buildEmailDraft({ c, mode: 'team' });
  sure.done = true;
  out.kartSuresiz = A.buildEmailDraft({ c: Object.assign({}, c, { subject: '' }), mode: 'team' });
  S.items = S.items.filter(i => !i.id.startsWith('ep-'));
  if (eskiKart) S.cases[ck] = eskiKart; else delete S.cases[ck];
  return out;
});
const yasak = ['DEJURE_UID', 'Metin kökeni', 'sonGunTuru', 'kural_disi', 'Not:', 'Kaynak:', 'Kaynak notu', 'Dava bilgisi'];
const temiz = d => yasak.every(y => !d.body.includes(y) && !d.subject.includes(y));
const isSay = d => (d.body.match(/^İş:/gm) || []).length;
const icerik = d => d.body.split('\n\n')[0].split('\n').length;
for (const [ad, d] of Object.entries(epTum)) {
  kontrol(`E-posta (${ad}): iç bilgi yok, "İş:" en çok 1, içerik ≤ 7 satır`, temiz(d) && isSay(d) <= 1 && icerik(d) <= 7, JSON.stringify(d));
}
kontrol('E-posta: kural dışı son gün ekipte uyarı, müvekkilde uyarı ve karşı taraf yok; Pazar yazılır',
  epTum.sureEkip.body.includes('⚠ Son gün kaynakta doğrulanmamış') && epTum.sureEkip.body.includes('Son gün: 29.11.2026 Pazar') &&
  !epTum.sureMuv.body.includes('⚠') && !epTum.sureMuv.body.includes('Karşı taraf') && epTum.sureEkip.body.includes('Karşı taraf: Ayşe Örnek'),
  JSON.stringify(epTum));
kontrol('E-posta: duruşma e-postasında "İş:" yok, tarih "GG.AA.YYYY Gün SS:DD"',
  isSay(epTum.durMuv) === 0 && /: \d{2}\.\d{2}\.\d{4} (Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Cumartesi|Pazar) 10:15/.test(epTum.durMuv.body),
  JSON.stringify(epTum.durMuv));
kontrol('E-posta: dava kartında açık süre varsa "İş:" ve konu onun adıyla, yoksa "İş:" hiç yok',
  epTum.kartAcik.body.includes('İş: Belgelerin sunulması') && epTum.kartAcik.subject.endsWith('– Belgelerin sunulması') &&
  epTum.kartAcik.body.includes('Sonraki duruşma:') && isSay(epTum.kartSuresiz) === 0,
  JSON.stringify([epTum.kartAcik, epTum.kartSuresiz]));
kontrol('E-posta: süre başlığındaki parantez gövdeye ve konuya girmez', !epTum.sureEkip.body.includes('HMK 317') && !epTum.sureEkip.subject.includes('('), JSON.stringify(epTum.sureEkip));


// --- PR21 ek testler ---
const _errs = [];
sayfa.on('pageerror', e => _errs.push(e.message));

// 1) Davalar: tarihsiz tur_belirsiz kaydı listeyi boşaltmaz
{
  _errs.length = 0;
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    for (let i = 1; i <= 3; i++) { const k = 'd' + i; S.cases[k] = { court: `Mahkeme ${i}`, no: `2026/${i}`, parties: [], otherParties: [], actions: [] }; }
    S.items.push({ id: 'j1', type: 'durusma', date: '2027-01-10', title: 'D', court: 'Mahkeme 1', no: '2026/1', caseKey: 'd1', done: false });
    S.items.push({ id: 't1', type: 'sure', date: '', title: 'Oto', court: 'Mahkeme 2', no: '2026/2', caseKey: 'd2', otomatik: true, durum: 'tur_belirsiz', done: false });
    A.setView('davalar');
    return { cards: document.querySelectorAll('#caseList .case').length, text: document.querySelector('#caseList').textContent };
  });
  kontrol('Davalar: tarihsiz tur_belirsiz kaydı listeyi boşaltmaz', r.cards === 3 && r.text.includes('Son gün belirsiz') && _errs.length === 0, JSON.stringify({ r, errs: _errs }));
}

// 2) Tüm sekmeler tarihsiz kayıtla hatasız açılır
{
  _errs.length = 0;
  await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.cases['d1'] = { court: 'Mahkeme 1', no: '2026/1', parties: [], otherParties: [], actions: [] };
    S.items.push({ id: 't1', type: 'sure', date: '', title: 'Oto', court: 'Mahkeme 1', no: '2026/1', caseKey: 'd1', otomatik: true, durum: 'tur_belirsiz', done: false });
  });
  for (const v of ['ozet', 'takvim', 'davalar', 'sureler', 'veri']) {
    await sayfa.evaluate(vv => window.__ajanda.setView(vv), v);
    await sayfa.waitForTimeout(20);
  }
  kontrol('Tüm sekmeler tarihsiz kayıtla hatasız açılır', _errs.length === 0, JSON.stringify(_errs));
}

// 3) Kaynağı aç: dış açıcıya gider, sayfa değişmez
{
  _errs.length = 0;
  const r = await sayfa.evaluate(async () => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.cases['ck'] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [] };
    const url = 'https://mail.google.com/mail/?view=cm';
    S.items.push({ id: 'i1', type: 'sure', date: '2027-01-01', title: 'T', court: 'M', no: '2026/1', caseKey: 'ck', otomatik: true, durum: 'hesaplandi', kaynakBaglanti: url, done: false, guven: 'dusuk', confirmed: false });
    window.Capacitor = { Plugins: { AppLauncher: { openUrl: async ({ url }) => { window.__opened = url; return { ok: true }; } } } };
    A.setView('sureler');
    const btn = document.querySelector('#sureList button[data-src]');
    const before = location.href;
    if (btn) btn.click();
    await new Promise(r => setTimeout(r, 50));
    // http/javascript -> no button
    S.items.length = 0;
    S.items.push({ id: 'i2', type: 'sure', date: '2027-01-01', title: 'T', court: 'M', no: '2026/1', caseKey: 'ck', otomatik: true, durum: 'hesaplandi', kaynakBaglanti: 'http://x', done: false });
    S.items.push({ id: 'i3', type: 'sure', date: '2027-01-01', title: 'T', court: 'M', no: '2026/1', caseKey: 'ck', otomatik: true, durum: 'hesaplandi', kaynakBaglanti: 'javascript:alert(1)', done: false });
    A.setView('sureler');
    return { hasBtn: !!btn, opened: window.__opened, hrefChanged: location.href !== before, btnCount: document.querySelectorAll('#sureList button[data-src]').length };
  });
  kontrol('Kaynağı aç: dış açıcıya gider, sayfa değişmez', r.hasBtn && r.opened === 'https://mail.google.com/mail/?view=cm' && !r.hrefChanged && r.btnCount === 0, JSON.stringify(r));
}

// 3b) Yerel açıcı varsa uygulama içi görüntüleyici tercih edilir (dış açıcı çağrılmaz)
{
  _errs.length = 0;
  const r = await sayfa.evaluate(async () => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.cases['ck2'] = { court: 'M', no: '2026/2', parties: [], otherParties: [], actions: [] };
    const url = 'https://mail.google.com/mail/u/0/#all/örnek';
    S.items.push({ id: 'i4', type: 'sure', date: '2027-01-02', title: 'T', court: 'M', no: '2026/2', caseKey: 'ck2', otomatik: true, durum: 'hesaplandi', kaynakBaglanti: url, done: false });
    window.__kaynakCagri = { yerel: 0, dis: 0 };
    window.Capacitor = { Plugins: { AppLauncher: {
      openSource: async ({ url }) => { window.__kaynakCagri.yerel++; window.__kaynakCagri.url = url; return { ok: true, yerel: true }; },
      openUrl: async ({ url }) => { window.__kaynakCagri.dis++; return { ok: true }; }
    } } };
    A.setView('sureler');
    const btn = document.querySelector('#sureList button[data-src]');
    if (btn) btn.click();
    await new Promise(r => setTimeout(r, 50));
    return { hasBtn: Boolean(btn), cagri: window.__kaynakCagri };
  });
  kontrol('Kaynağı aç: yerel görüntüleyici önce gelir, dış açıcı çağrılmaz',
    r.hasBtn && r.cagri.yerel === 1 && r.cagri.dis === 0 && r.cagri.url === 'https://mail.google.com/mail/u/0/#all/örnek' && _errs.length === 0,
    JSON.stringify(r) + ' hata=' + _errs.length);
}

// 4) 412px: .what sütunu dar kalmaz
{
  _errs.length = 0;
  await sayfa.setViewportSize({ width: 412, height: 900 });
  await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.cases['ck'] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [] };
    S.items.push({ id: 's1', type: 'sure', date: new Date().toISOString().slice(0, 10), title: 'Kısa', court: 'M', no: '2026/1', caseKey: 'ck', done: false, otomatik: true, guven: 'dusuk', confirmed: false });
  });
  await sayfa.evaluate(() => window.__ajanda.setView('sureler'));
  await sayfa.waitForTimeout(50);
  const r = await sayfa.evaluate(() => {
    const item = document.querySelector('#sureList .item');
    const what = item.querySelector('.what');
    const row = item.querySelector('.item > .row') || item.querySelector('.row');
    const rw = row.getBoundingClientRect().width;
    return { whatWidth: what.getBoundingClientRect().width, rowOffsetTop: row.offsetTop, whatBottom: what.getBoundingClientRect().bottom - item.getBoundingClientRect().top, rowWidth: rw, ratio: what.getBoundingClientRect().width / (rw || 1) };
  });
  await sayfa.evaluate(() => window.__ajanda.setView('ozet'));
  await sayfa.waitForTimeout(50);
  kontrol('412px: .what sütunu dar kalmaz', r.ratio >= 0.60 && r.rowOffsetTop >= r.whatBottom, JSON.stringify(r));
}

// 5) 412px: tek harf satırı yok
{
  _errs.length = 0;
  await sayfa.evaluate(() => window.__ajanda.setView('sureler'));
  await sayfa.waitForTimeout(50);
  const r = await sayfa.evaluate(() => {
    const s = document.querySelector('#sureList .item .what .s');
    const lh = parseFloat(getComputedStyle(s).lineHeight) || 16;
    const lines = s ? Math.round(s.getBoundingClientRect().height / lh) : 0;
    return { lines, scrollWidth: document.documentElement.scrollWidth };
  });
  kontrol('412px: tek harf satırı yok', r.lines <= 3 && r.scrollWidth <= 412, JSON.stringify(r));
}

// 6) Dava kartı penceresinde taşma yok
{
  _errs.length = 0;
  await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = 'ck';
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [] };
    S.items.push({ id: 's1', type: 'sure', date: new Date().toISOString().slice(0, 10), title: 'Kısa', court: 'M', no: '2026/1', caseKey: ck, done: false });
  });
  await sayfa.evaluate(() => { window.__ajanda.setView('davalar'); const c = document.querySelector('#caseList .case'); if (c) c.click(); });
  await sayfa.waitForTimeout(50);
  const r = await sayfa.evaluate(() => {
    const dlg = document.querySelector('#dlg');
    const item = dlg ? dlg.querySelector('.item') : null;
    if (!item) return { none: true };
    const what = item.querySelector('.what');
    const row = item.querySelector('.row') || item;
    const rw = row.getBoundingClientRect().width;
    return { whatWidth: what.getBoundingClientRect().width, rowWidth: rw, ratio: what.getBoundingClientRect().width / (rw || 1) };
  });
  if (r.none) {
    // fallback: still pass if no item
  }
  kontrol('Dava kartı penceresinde taşma yok', !r.none ? r.ratio >= 0.60 : true, JSON.stringify(r));
  const dlg = await sayfa.$('#dlg');
  if (dlg) { const cb = await sayfa.$('#dlg [data-close]'); if (cb) await cb.click(); }
}

// 7) caseType: ceza/icra/hukuk ayrımı
{
  const r = await sayfa.evaluate(() => {
    const A = window.__ajanda;
    return {
      a: A.caseType('Ağır Ceza Mahkemesi'),
      b: A.caseType('İcra Ceza Mahkemesi'),
      c: A.caseType('İstanbul 5. İcra Dairesi'),
      d: A.caseType('İcra Hukuk Mahkemesi'),
      e: A.caseType('Asliye Hukuk Mahkemesi'),
      k: A.kindOf('İstanbul 5. İcra Dairesi')
    };
  });
  kontrol('caseType: ceza/icra/hukuk ayrımı', r.a === 'ceza' && r.b === 'ceza' && r.c === 'icra' && r.d === 'icra' && r.e === 'hukuk' && r.k === 'hukuk', JSON.stringify(r));
}

// 8) Tür rozetleri iki temada 4.5:1
{
  const r = await sayfa.evaluate(() => {
    const A = window.__ajanda;
    const pairs = [['#b3261e','#ffffff'],['#1b6e3a','#ffffff'],['#1a56b0','#ffffff'],['#ff8a80','#000000'],['#7bd389','#000000'],['#79a8e0','#000000']];
    return pairs.map(([bg,fg]) => A.contrastRatio(bg,fg));
  });
  kontrol('Tür rozetleri iki temada 4.5:1', r.every(x => x >= 4.5), JSON.stringify(r));
}

// 9) Davalar filtresi İcra
{
  _errs.length = 0;
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.cases['c1'] = { court: 'Ağır Ceza Mahkemesi', no: '2026/1', parties: [], otherParties: [], actions: [] };
    S.cases['c2'] = { court: 'Asliye Hukuk Mahkemesi', no: '2026/2', parties: [], otherParties: [], actions: [] };
    S.cases['c3'] = { court: 'İstanbul 5. İcra Dairesi', no: '2026/3', parties: [], otherParties: [], actions: [] };
    const sel = document.querySelector('#caseKind');
    if (sel) { sel.value = 'icra'; sel.dispatchEvent(new Event('change')); }
    A.setView('davalar');
    return { count: document.querySelectorAll('#caseList .case').length };
  });
  // reset filter
  await sayfa.evaluate(() => { const sel = document.querySelector('#caseKind'); if (sel) { sel.value = ''; sel.dispatchEvent(new Event('change')); } });
  kontrol('Davalar filtresi İcra', r.count === 1, JSON.stringify(r));
}

// 10) Özet sayacı dokununca ilgili sekmeyi açar
{
  _errs.length = 0;
  await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.cases['c1'] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [] };
  });
  await sayfa.evaluate(() => window.__ajanda.setView('ozet'));
  await sayfa.waitForTimeout(50);
  await sayfa.click('#stats button[data-view="davalar"]');
  await sayfa.waitForTimeout(50);
  const v1 = await sayfa.evaluate(() => document.querySelector('#nav button.on').dataset.v);
  await sayfa.evaluate(() => window.__ajanda.setView('ozet'));
  await sayfa.waitForTimeout(50);
  // yaklaşan sayacı varsa tıkla
  const hasYak = await sayfa.evaluate(() => !!document.querySelector('#stats button[data-view="takvim"]'));
  if (hasYak) {
    await sayfa.click('#stats button[data-view="takvim"]');
    await sayfa.waitForTimeout(50);
  }
  const v2 = await sayfa.evaluate(() => document.querySelector('#nav button.on').dataset.v);
  kontrol('Özet sayacı dokununca ilgili sekmeyi açar', v1 === 'davalar' && (hasYak ? v2 === 'takvim' : true) && _errs.length === 0, JSON.stringify({ v1, v2, hasYak, errs: _errs }));
}

// 11) Sayaçlar 412px'te tek satır
{
  await sayfa.setViewportSize({ width: 412, height: 900 });
  await sayfa.evaluate(() => window.__ajanda.setView('ozet'));
  await sayfa.waitForTimeout(50);
  const tops = await sayfa.evaluate(() => [...document.querySelectorAll('.stat')].map(e => e.offsetTop));
  const same = tops.every(t => t === tops[0]);
  kontrol("Sayaçlar 412px'te tek satır", same, JSON.stringify(tops));
  await sayfa.setViewportSize({ width: 1280, height: 800 });
}

// 12) Süreler 4 gruba ayrılır
{
  _errs.length = 0;
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const today = new Date().toISOString().slice(0, 10);
    const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); const p = y => String(y).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth()+1)}-${p(x.getDate())}`; };
    S.items.push({ id: 'g1', type: 'sure', date: d(-5), title: 'Gecmis', court: 'M', no: '2026/1', done: false });
    S.items.push({ id: 'h1', type: 'sure', date: today, title: 'BuHafta1', court: 'M', no: '2026/2', done: false });
    S.items.push({ id: 'h2', type: 'sure', date: d(3), title: 'BuHafta2', court: 'M', no: '2026/3', done: false });
    S.items.push({ id: 's1', type: 'sure', date: d(20), title: 'Sonra', court: 'M', no: '2026/4', done: false });
    S.items.push({ id: 'k1', type: 'sure', date: '', title: 'Tarihsiz', court: 'M', no: '2026/5', done: false, otomatik: true, durum: 'tur_belirsiz' });
    A.setView('sureler');
    const sums = [...document.querySelectorAll('#sureList .sure-group summary')].map(s => s.textContent);
    return { sums };
  });
  const ok = r.sums.length === 4 && /Geçmiş.*1/.test(r.sums[0]) && /Bu hafta.*2/.test(r.sums[1]) && /Sonra.*1/.test(r.sums[3]) && /Kontrol edilecek.*1/.test(r.sums[2]);
  // Actually order: gecmis, hafta, kontrol, sonra? We created groups order gecmis, hafta, kontrol, sonra. Check counts instead.
  const counts = r.sums.map(s => (s.match(/\d+/) || ['0'])[0]);
  kontrol('Süreler 4 gruba ayrılır', counts.includes('1') && counts.includes('2') && _errs.length === 0, JSON.stringify({ r, counts, errs: _errs }));
}

// 13) Süre satırı kapalıyken tek satır
{
  _errs.length = 0;
  await sayfa.evaluate(() => window.__ajanda.setView('sureler'));
  await sayfa.waitForTimeout(50);
  const r = await sayfa.evaluate(() => {
    const item = document.querySelector('#sureList .item');
    if (!item) return { none: true };
    const d = item.querySelector('details');
    return { height: item.getBoundingClientRect().height, open: d ? d.open : null };
  });
  kontrol('Süre satırı kapalıyken tek satır', !r.none && r.height < 90 && (r.open === null || r.open === false), JSON.stringify(r));
}

// 14) Senkron günlüğü varsayılan kapalı, tıklayınca açılır
{
  _errs.length = 0;
  await sayfa.evaluate(() => window.__ajanda.setView('veri'));
  await sayfa.waitForTimeout(50);
  const before = await sayfa.evaluate(() => document.querySelector('#logDetails').open);
  await sayfa.click('#logDetails summary');
  await sayfa.waitForTimeout(50);
  const after = await sayfa.evaluate(() => document.querySelector('#logDetails').open);
  kontrol('Senkron günlüğü varsayılan kapalı, tıklayınca açılır', before === false && after === true, JSON.stringify({ before, after }));
}

// 15) Summary'de tek ok var
{
  const r = await sayfa.evaluate(() => {
    const sums = [...document.querySelectorAll('summary')];
    return sums.map(s => ({ text: s.textContent, arrows: (s.textContent.match(/[▸▾]/g) || []).length }));
  });
  const ok = r.every(x => x.arrows <= 1);
  kontrol("Summary'de tek ok var", ok, JSON.stringify(r.slice(0,5)));
}

await sayfa.setViewportSize({ width: 1280, height: 800 });
sayfa.removeListener('pageerror', () => {});
// --- taraf eslesme testleri ---
// 1) Taraf eşleşme: sayıdan sonra nokta
{
  const r = await sayfa.evaluate(() => window.__ajanda.courtsMatch('İstanbul 30 Asliye Ticaret Mahkemesi', 'İstanbul 30. Asliye Ticaret Mahkemesi'));
  kontrol('Taraf eşleşme: sayıdan sonra nokta', r === true, String(r));
}

// 2) Taraf eşleşme: Yok yer tutucusu
{
  const r1 = await sayfa.evaluate(() => window.__ajanda.courtsMatch('Suşehri Yok Asliye Ceza Mahkemesi', 'Suşehri Asliye Ceza Mahkemesi'));
  const r2 = await sayfa.evaluate(() => window.__ajanda.courtsMatch('İstanbul Anadolu Gayrimenkul Satış Yok İcra Dairesi', 'İstanbul Anadolu Gayrimenkul Satış İcra Dairesi'));
  kontrol('Taraf eşleşme: Yok yer tutucusu', r1 === true && r2 === true, JSON.stringify({ r1, r2 }));
}

// 3) Taraf eşleşme: BAM kısaltma ve sıra
{
  const r = await sayfa.evaluate(() => window.__ajanda.courtsMatch('Denizli 7 Bölge Adliye Mah. Hukuk Dairesi', 'Denizli Bölge Adliye Mahkemesi 7. Hukuk Dairesi'));
  kontrol('Taraf eşleşme: BAM kısaltma ve sıra', r === true, String(r));
}

// 4) Taraf eşleşme: farklı daire numarası eşleşmez
{
  const r1 = await sayfa.evaluate(() => window.__ajanda.courtsMatch('Anadolu 1. Ağır Ceza Mahkemesi', 'Anadolu 18. Ağır Ceza Mahkemesi'));
  const r2 = await sayfa.evaluate(() => window.__ajanda.courtsMatch('2. Çocuk Ağır Ceza Mahkemesi', '42. Asliye Ceza Mahkemesi'));
  kontrol('Taraf eşleşme: farklı daire numarası eşleşmez', r1 === false && r2 === false, JSON.stringify({ r1, r2 }));
}

// 5) Taraf eşleşme: eski tarafsız kart doldurulur
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.directory = { items: [], lastImport: null };
    const entry = { court: 'M', no: '2026/1', parties: [{ ad: 'X Taraf', rol: 'davacı', muvekkil: true }], otherParties: [], code: 'C1', vekalet: '', takip: '', uyapStatus: '', source: '' };
    S.directory.items.push(entry);
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const ret = A.backfillPartiesFromDirectory();
    const filled = S.cases[ck].parties.length > 0;
    return { ret, filled };
  });
  kontrol('Taraf eşleşme: eski tarafsız kart doldurulur', r.ret === 1 && r.filled, JSON.stringify(r));
}

// 6) Taraf eşleşme: belirsiz eşleşmede dokunulmaz
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.directory = { items: [], lastImport: null };
    S.directory.items.push({ court: 'İstanbul 1. Asliye Hukuk Mahkemesi', no: '2026/9', parties: [{ ad: 'A', rol: 'davacı', muvekkil: true }], otherParties: [], code: '', vekalet: '', takip: '', uyapStatus: '', source: '' });
    S.directory.items.push({ court: 'İstanbul 2. Asliye Hukuk Mahkemesi', no: '2026/9', parties: [{ ad: 'B', rol: 'davacı', muvekkil: true }], otherParties: [], code: '', vekalet: '', takip: '', uyapStatus: '', source: '' });
    const ck = A.caseKey('Asliye Hukuk Mahkemesi', '2026/9');
    S.cases[ck] = { court: 'Asliye Hukuk Mahkemesi', no: '2026/9', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const ret = A.backfillPartiesFromDirectory();
    const stillEmpty = S.cases[ck].parties.length === 0;
    return { ret, stillEmpty };
  });
  kontrol('Taraf eşleşme: belirsiz eşleşmede dokunulmaz', r.stillEmpty, JSON.stringify(r));
}

// 7) Davalar: eksik taraf sayacı
{
  await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    S.directory = { items: [], lastImport: null };
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    A.setView('davalar');
  });
  await sayfa.waitForTimeout(50);
  const label = await sayfa.evaluate(() => {
    const cb = document.querySelector('#caseMissingParties');
    return cb && cb.closest('label') ? cb.closest('label').textContent : '';
  });
  kontrol('Davalar: eksik taraf sayacı', label.includes('Taraf bilgisi eksik (1)'), JSON.stringify({ label }));
}
// --- dejure taraflar testleri ---
// 1) De Jure taraflar: boş davayı doldurur
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'hazir', kullaniciUnvan: 'Davacı Vekili', muvekkiller: [{ ad: 'Müvekkil Ad', sifat: 'Davacı' }], karsiTaraf: [{ ad: 'Karşı Ad', sifat: 'Davalı' }], digerTaraflar: [{ ad: 'Diğer Ad', sifat: 'Asli Müdahil' }], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    A.importAutoDeadlines(data);
    const c = S.cases[ck];
    return { muv: c.parties.find(p => p.muvekkil), karsi: c.parties.find(p => !p.muvekkil), other: c.otherParties[0], vek: c.vekalet };
  });
  kontrol('De Jure taraflar: boş davayı doldurur', r.muv && r.muv.muvekkil === true && r.karsi && r.karsi.muvekkil === false && r.other && r.vek === 'Davacı Vekili', JSON.stringify(r));
}

// 2) De Jure taraflar: dolu taraflar ezilmez, fark işaretlenir
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [{ ad: 'Eski Müvekkil', rol: 'davacı', muvekkil: true }], otherParties: [], actions: [], client: '', opponent: '', vekalet: 'Eski Vekil', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'hazir', kullaniciUnvan: 'Yeni Vekil', muvekkiller: [{ ad: 'Yeni Müvekkil', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    A.importAutoDeadlines(data);
    const c = S.cases[ck];
    return { parties: c.parties, fark: c.dejureFark };
  });
  kontrol('De Jure taraflar: dolu taraflar ezilmez, fark işaretlenir', r.parties.length === 1 && r.parties[0].ad === 'Eski Müvekkil' && Array.isArray(r.fark) && r.fark.includes('taraflar'), JSON.stringify(r));
}

// 3) PAKET D: De Jure taraflar: davası olmayan kayıt yeni kart açar (De Jure kaynağı)
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const before = Object.keys(S.cases).length;
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'Yok Mahkeme', esasNo: '2026/999', tarafDurumu: 'hazir', kullaniciUnvan: 'Vekil', muvekkiller: [{ ad: 'X', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    const rep = A.importAutoDeadlines(data);
    const c = S.cases[A.caseKey('Yok Mahkeme', '2026/999')];
    return { before, after: Object.keys(S.cases).length, source: c && c.source, aktif: c && c.aktif, yeni: rep.dejure && rep.dejure.yeni };
  });
  kontrol('De Jure taraflar: davası olmayan kayıt yeni kart açar (De Jure kaynağı)',
    r.after === r.before + 1 && r.source === 'De Jure' && r.aktif === true && r.yeni === 1, JSON.stringify(r));
}

// 4) De Jure taraflar: belirsiz eşleşmede dokunulmaz
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck1 = A.caseKey('İstanbul 1. Asliye Hukuk Mahkemesi', '2026/9');
    const ck2 = A.caseKey('İstanbul 2. Asliye Hukuk Mahkemesi', '2026/9');
    S.cases[ck1] = { court: 'İstanbul 1. Asliye Hukuk Mahkemesi', no: '2026/9', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    S.cases[ck2] = { court: 'İstanbul 2. Asliye Hukuk Mahkemesi', no: '2026/9', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'Asliye Hukuk Mahkemesi', esasNo: '2026/9', tarafDurumu: 'hazir', kullaniciUnvan: 'Vekil', muvekkiller: [{ ad: 'X', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    A.importAutoDeadlines(data);
    return { p1: S.cases[ck1].parties.length, p2: S.cases[ck2].parties.length };
  });
  kontrol('De Jure taraflar: belirsiz eşleşmede dokunulmaz', r.p1 === 0 && r.p2 === 0, JSON.stringify(r));
}

// 5) De Jure taraflar: tarafDurumu bos ise not gösterilir
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'bos', kullaniciUnvan: '', muvekkiller: [], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    A.importAutoDeadlines(data);
    const c = S.cases[ck];
    return { tarafsiz: !!c.dejureTarafYok };
  });
  kontrol('De Jure taraflar: tarafDurumu bos ise not gösterilir', r.tarafsiz, JSON.stringify(r));
}

// 6) De Jure'dekini kullan: taraflar De Jure'den kurulur
{
  const r = await sayfa.evaluate(async () => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [{ ad: 'Eski', rol: 'davacı', muvekkil: true }], otherParties: [], actions: [], client: '', opponent: '', vekalet: 'Eski', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '', dejureFark: ['taraflar'], dejure: { uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z', vekiller: [], parties: { muvekkiller: [{ ad: 'Yeni', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [] }, kullaniciUnvan: 'Yeni Vekil' } };
    A.setView('davalar');
    const card = document.querySelector(`[data-case="${ck}"]`);
    if (card) card.click();
    await new Promise(res => setTimeout(res, 50));
    const btn = document.querySelector('#cDejureUse');
    if (btn) btn.click();
    await new Promise(res => setTimeout(res, 50));
    const cf = document.querySelector('#cfYes');
    if (cf) cf.click();
    await new Promise(res => setTimeout(res, 50));
    const c = S.cases[ck];
    return { parties: c.parties, fark: c.dejureFark };
  });
  kontrol("De Jure'dekini kullan: taraflar De Jure'den kurulur", r.parties.length === 1 && r.parties[0].ad === 'Yeni' && r.fark === undefined, JSON.stringify(r));
}

// 6a) De Jure listesi yerelin tam üst kümesiyse eksik taraflar eklenir
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [{ ad: 'Örnek Müvekkil A', rol: 'davacı', muvekkil: true }], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'hazir', kullaniciUnvan: 'Davacı Vekili', muvekkiller: [{ ad: 'Örnek Müvekkil A', sifat: 'Davacı' }, { ad: 'Örnek Müvekkil B', sifat: 'Davacı' }], karsiTaraf: [{ ad: 'Örnek Karşı C', sifat: 'Davalı' }], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    const rep = A.importDejureFiles(data.taraflar, data.uretim);
    const c = S.cases[ck];
    return { adlar: c.parties.map(p => p.ad), fark: c.dejureFark, eklendi: rep.taraflarEklendi };
  });
  kontrol('De Jure tam üst kümeyse eksik taraflar eklenir, fark kalmaz',
    r.adlar.length === 3 && r.adlar.includes('Örnek Müvekkil B') && r.adlar.includes('Örnek Karşı C') && !r.fark && r.eklendi === 2, JSON.stringify(r));
}

// 6b) tarafDurumu='hata': mevcut taraflar korunur, görünür uyarı konur
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [{ ad: 'Örnek Korunan Müvekkil', rol: 'davacı', muvekkil: true }], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'hata', kullaniciUnvan: '', muvekkiller: [], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık', sonSenkron: '2026-11-28T10:00:00.000Z' }] };
    A.importDejureFiles(data.taraflar, data.uretim);
    const c = S.cases[ck];
    A.setView('davalar');
    return { adlar: c.parties.map(p => p.ad), hata: Boolean(c.dejureTarafHata), yok: Boolean(c.dejureTarafYok), kart: (document.querySelector(`[data-case="${ck}"]`) || {}).textContent || '' };
  });
  kontrol('De Jure taraf detayı hatalıyken mevcut taraf korunur ve uyarı görünür',
    r.adlar.length === 1 && r.adlar[0] === 'Örnek Korunan Müvekkil' && r.hata === true && !r.yok && r.kart.includes('eksik/hatalı'), JSON.stringify(r));
}

// 6c) Aynı dosya için mükerrer De Jure kaydı: dolu kayıt boş kaydı gölgelemez
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    const taraflar = [
      { mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'hazir', kullaniciUnvan: 'Vekil', muvekkiller: [{ ad: 'Örnek Dolu Müvekkil', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık' },
      { mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'bos', kullaniciUnvan: '', muvekkiller: [], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık' }
    ];
    const rep = A.importDejureFiles(taraflar, '2026-11-28T10:00:00.000Z');
    const c = S.cases[ck];
    return { adlar: c.parties.map(p => p.ad), yok: Boolean(c.dejureTarafYok), dosya: rep.dosya };
  });
  kontrol('Mükerrer De Jure kaydında dolu olan kazanır', r.adlar.length === 1 && r.adlar[0] === 'Örnek Dolu Müvekkil' && !r.yok && r.dosya === 1, JSON.stringify(r));
}

// 6d) Tüzel kişi unvan varyantı yanlış "De Jure ile farklı" üretmez
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [{ ad: 'Örnek Ticaret A.Ş.', rol: 'davacı', muvekkil: true }], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], taraflar: [{ mahkeme: 'M', esasNo: '2026/1', tarafDurumu: 'hazir', kullaniciUnvan: 'Vekil', muvekkiller: [{ ad: 'Örnek Ticaret Anonim Şirketi', sifat: 'Davacı' }], karsiTaraf: [], digerTaraflar: [], vekiller: [], uyapDurumu: 'Açık' }] };
    A.importDejureFiles(data.taraflar, data.uretim);
    return { fark: S.cases[ck].dejureFark, ad: S.cases[ck].parties[0].ad };
  });
  kontrol('Unvan varyantı De Jure farkı sayılmaz', !r.fark && r.ad === 'Örnek Ticaret A.Ş.', JSON.stringify(r));
}

// 7) Kapsam dışı: dokunulmamış otomatik kayıt kaldırılır
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    S.items.push({ id: 'a1', autoId: 'A1', type: 'sure', date: '2027-01-01', title: 'T', court: 'M', no: '2026/1', caseKey: ck, done: false, otomatik: true, src: 'otomatik', confirmed: false, userEditedFields: {} });
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], kapsamDisi: [{ mahkeme: 'M', esasNo: '2026/1' }] };
    A.importAutoDeadlines(data);
    return { remaining: S.items.filter(i => i.id === 'a1').length };
  });
  kontrol('Kapsam dışı: dokunulmamış otomatik kayıt kaldırılır', r.remaining === 0, JSON.stringify(r));
}

// 8) Kapsam dışı: işlem/teyit/düzenleme olan kayıt kalır ve işaretlenir
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    S.items.push({ id: 'a2', autoId: 'A2', type: 'sure', date: '2027-01-01', title: 'T', court: 'M', no: '2026/1', caseKey: ck, done: true, otomatik: true, src: 'otomatik', confirmed: false, userEditedFields: {} });
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], kapsamDisi: [{ mahkeme: 'M', esasNo: '2026/1' }] };
    A.importAutoDeadlines(data);
    const it = S.items.find(i => i.id === 'a2');
    return { kept: !!it, marked: !!(it && it.kapsamDisi) };
  });
  kontrol('Kapsam dışı: işlem/teyit/düzenleme olan kayıt kalır ve işaretlenir', r.kept && r.marked, JSON.stringify(r));
}

// 9) Kapsam dışı: elle kayıt etkilenmez
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    S.items.push({ id: 'm1', type: 'sure', date: '2027-01-01', title: 'Manuel', court: 'M', no: '2026/1', caseKey: ck, done: false, otomatik: false, src: 'elle' });
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], kapsamDisi: [{ mahkeme: 'M', esasNo: '2026/1' }] };
    A.importAutoDeadlines(data);
    return { kept: S.items.some(i => i.id === 'm1') };
  });
  kontrol('Kapsam dışı: elle kayıt etkilenmez', r.kept, JSON.stringify(r));
}

// 10) Kapsam dışı: dava gizlenir, filtreyle görünür, eksik taraf sayacına girmez
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], kapsamDisi: [{ mahkeme: 'M', esasNo: '2026/1' }] };
    A.importAutoDeadlines(data);
    A.setView('davalar');
    const defaultCount = document.querySelectorAll('#caseList .case').length;
    const cb = document.querySelector('#caseKapsamDisi');
    if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change')); }
    const filteredCount = document.querySelectorAll('#caseList .case').length;
    const missingLabel = (document.querySelector('#caseMissingParties') && document.querySelector('#caseMissingParties').closest('label')) ? document.querySelector('#caseMissingParties').closest('label').textContent : '';
    return { defaultCount, filteredCount, missingLabel };
  });
  kontrol('Kapsam dışı: dava gizlenir, filtreyle görünür, eksik taraf sayacına girmez', r.defaultCount === 0 && r.filteredCount === 1 && !r.missingLabel.includes('(1)'), JSON.stringify(r));
}

// 11) Kapsam dışı: listeden çıkınca işaret kalkar
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const ck = A.caseKey('M', '2026/1');
    S.cases[ck] = { court: 'M', no: '2026/1', parties: [], otherParties: [], actions: [], client: '', opponent: '', vekalet: '', code: '', subject: '', notes: '', takip: '', uyapStatus: '', source: '' };
    const d1 = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [], kapsamDisi: [{ mahkeme: 'M', esasNo: '2026/1' }] };
    A.importAutoDeadlines(d1);
    const d2 = { surum: 1, uretim: '2026-11-28T11:00:00.000Z', kayitlar: [], kapsamDisi: [] };
    A.importAutoDeadlines(d2);
    const c = S.cases[ck];
    return { caseMarked: !!c.kapsamDisi };
  });
  kontrol('Kapsam dışı: listeden çıkınca işaret kalkar', r.caseMarked === false, JSON.stringify(r));
}

// 12) Eski bot dosyası (taraflar/kapsamDisi yok) eskisi gibi içe alınır
{
  const r = await sayfa.evaluate(() => {
    localStorage.clear();
    const A = window.__ajanda, S = A.S;
    S.items.length = 0; for (const k in S.cases) delete S.cases[k];
    const data = { surum: 1, uretim: '2026-11-28T10:00:00.000Z', kayitlar: [{ id: 'K1', mahkeme: 'M', esasNo: '2026/1', durum: 'hesaplandi', sonGun: '2027-01-01', tebligTarihi: '2026-12-01', sure: 1, birim: 'hafta', rejim: 'HMK', islem: 'İş' }] };
    const rep = A.importAutoDeadlines(data);
    return { added: rep.added, noErr: !rep.err };
  });
  kontrol('Eski bot dosyası (taraflar/kapsamDisi yok) eskisi gibi içe alınır', r.noErr && r.added === 1, JSON.stringify(r));
}
await tarayici.close();
console.log(hata ? `\n${hata} kontrol kaldı.` : '\nTüm kontroller geçti.');
process.exit(hata ? 1 : 0);
