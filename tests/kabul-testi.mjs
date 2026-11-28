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
    icraCeza: A.suggestRegime('Örnek 1. İcra Ceza Mahkemesi'),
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
  sureMotoru.oneriler.icraCeza.rejim === 'YOK' && sureMotoru.oneriler.icraCeza.note.includes('İcra ceza') &&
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
  sureMotoru.eskiSureState.schemaVersion === 4 &&
  sureMotoru.eskiSureState.items[0].rejim === 'HMK' && sureMotoru.eskiSureState.items[0].date === '2026-09-07' &&
  sureMotoru.eskiSureState.items[1].rejim === 'CMK' && sureMotoru.eskiSureState.items[1].date === '2026-09-03' &&
  sureMotoru.eskiSureState.items[2].rejim === 'YOK' && sureMotoru.eskiSureState.items[2].date === '2026-08-03',
  JSON.stringify({ added: sureMotoru.addedSure, notifs: sureMotoru.notifTitles, mig: sureMotoru.eskiSureState.items }));

await tarayici.close();
console.log(hata ? `\n${hata} kontrol kaldı.` : '\nTüm kontroller geçti.');
process.exit(hata ? 1 : 0);
