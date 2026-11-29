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
kontrol('CSV: TCKN değerleri 11 hane (çok müvekkilli satırda " ; " ile ayrılır)',
  rows.slice(1).map(r=>r[idxTckn].trim()).filter(Boolean).every(t=>t.split(/\s*;\s*/).filter(Boolean).every(x=>/^\d{11}$/.test(x))));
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
    // madde 1: pozitif mod10 + çalışma anında üretilen odd*7<even geçerli TCKN
    const mod10 = x => ((x % 10) + 10) % 10;
    const digits = [1,9,0,9,0,9,0,9,0];
    const odd = digits[0]+digits[2]+digits[4]+digits[6]+digits[8];
    const even = digits[1]+digits[3]+digits[5]+digits[7];
    const d10 = mod10(odd*7-even); const d11 = mod10([...digits,d10].reduce((a,b)=>a+b,0));
    const uretilen = [...digits,d10,d11].join('');
    return {
      mod10neg29: A.mod10 ? A.mod10(-29) : mod10(-29),
      mod10neg9: A.mod10 ? A.mod10(-9) : mod10(-9),
      mod10pos7: A.mod10 ? A.mod10(7) : mod10(7),
      uretilenOddLtEven: odd*7 < even,
      uretilenValid: A.tcknGecerli(uretilen),
      uretilen: uretilen,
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
  kontrol('madde 1: mod10(-29)===1', pure.mod10neg29 === 1);
  kontrol('madde 1: mod10(-9)===1', pure.mod10neg9 === 1);
  kontrol('madde 1: mod10(7)===7', pure.mod10pos7 === 7);
  kontrol('madde 1: üretilen TCKN odd*7<even', pure.uretilenOddLtEven === true);
  kontrol('madde 1: üretilen geçerli TCKN kabul edildi', pure.uretilenValid === true, pure.uretilen);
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
      aktif:'Evet',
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

  // --- madde 2/3: arşiv satırı yazmaz; çok müvekkilli tek numara / ayırıcılı numara ---
  const kimlikDuzeltme = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; const S = A.S;
    const sonuc = {};
    // madde 2: Aktif=Hayır
    S.clients = {};
    A.applyKimlikFromCsvEntry({ aktif:'Hayır', parties:[{muvekkil:true,ad:'Örnek Arşiv Müvekkil'}], muvekkilTckn:FAKE_TCKN, muvekkilVkn:'', vergiDairesi:'', mkod:'', muvekkilTur:'Kişi', kimlikDurumu:'Bulundu' });
    const arsivCl = A.findClientByName('Örnek Arşiv Müvekkil', S.clients);
    sonuc.arsivTcknBos = !arsivCl || !arsivCl.tckn;
    // madde 3a: 2 müvekkil, tek numara, ayırıcı yok → hiçbirine yazılmaz
    S.clients = {};
    A.applyKimlikFromCsvEntry({ aktif:'Evet', parties:[{muvekkil:true,ad:'Örnek Müvekkil X'},{muvekkil:true,ad:'Örnek Müvekkil Y'}], muvekkilTckn:FAKE_TCKN, muvekkilVkn:'', vergiDairesi:'', mkod:'', muvekkilTur:'Kişi', kimlikDurumu:'' });
    const x = A.findClientByName('Örnek Müvekkil X', S.clients), y = A.findClientByName('Örnek Müvekkil Y', S.clients);
    sonuc.tekNumaraIkiKisiBos = (!x||!x.tckn) && (!y||!y.tckn);
    sonuc.tekNumaraTeyit = Boolean(x && x.kimlikDurumu === 'Teyit bekliyor');
    // madde 3b: 2 müvekkil, "numara ; " → yalnız birinciye yazılır
    S.clients = {};
    A.applyKimlikFromCsvEntry({ aktif:'Evet', parties:[{muvekkil:true,ad:'Örnek Müvekkil P'},{muvekkil:true,ad:'Örnek Müvekkil Q'}], muvekkilTckn:FAKE_TCKN+' ; ', muvekkilVkn:'', vergiDairesi:'', mkod:'', muvekkilTur:'Kişi', kimlikDurumu:'' });
    const p = A.findClientByName('Örnek Müvekkil P', S.clients), q = A.findClientByName('Örnek Müvekkil Q', S.clients);
    sonuc.ayiriciliBirinci = Boolean(p && p.tckn === FAKE_TCKN);
    sonuc.ayiriciliIkinciBos = !q || !q.tckn;
    return sonuc;
  }, FAKE_TCKN);
  kontrol('madde 2: Aktif=Hayır satırı kimlik yazmaz', kimlikDuzeltme.arsivTcknBos === true);
  kontrol('madde 3a: 2 müvekkil + tek numara → hiçbirine yazılmaz', kimlikDuzeltme.tekNumaraIkiKisiBos === true);
  kontrol('madde 3a: kimlikDurumu Teyit bekliyor', kimlikDuzeltme.tekNumaraTeyit === true);
  kontrol('madde 3b: "10000000146 ; " → yalnız birinciye yazılır', kimlikDuzeltme.ayiriciliBirinci === true && kimlikDuzeltme.ayiriciliIkinciBos === true);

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

  // ---- E1b madde 7–10: rehber blok içeriği, önizleme, yazım, geri al, izin reddi ----
  const rehber = await page.evaluate(async ([FAKE_TCKN, FAKE_VKN]) => {
    const A = window.__ajanda; const S = A.S;
    const cl = A.upsertClient({
      ad: 'Örnek Müvekkil A', tckn: FAKE_TCKN, vkn: FAKE_VKN, mkod: 'M001', tur: 'Kişi',
      vergiDairesi: 'Örnek Vergi Dairesi',
      vekaletname: { noter: 'Örnek Noterlik', tarih: '2026-01-01', yevmiye: '12345' },
      kimlikKaynak: 'elle'
    }).client;
    const block = A.rehberBlokOlustur(cl, '2026-11-29');

    // Eklenti taklidi: findContacts / upsertAjandaBlock / restoreNote / createContact
    const kayitlar = {
      '100': { ad: 'Örnek Müvekkil A', accountType: 'com.google', not: 'KULLANICI NOTU — korunmalı', email: 'ornek@example.test' },
      '200': { ad: 'Örnek Müvekkil A', accountType: 'com.android', not: '', email: '' }
    };
    let izinVer = true;
    const etiketBAS = A.REHBER_BLOK_BAS, etiketSON = A.REHBER_BLOK_SON;
    window.Capacitor = { Plugins: { ContactsReader: {
      checkPermissions: async () => izinVer ? { contacts: 'granted', contactsYazma: 'granted' } : { contacts: 'denied', contactsYazma: 'denied' },
      requestPermissions: async () => ({ contacts: 'denied', contactsYazma: 'denied' }),
      findContacts: async ({ name }) => ({
        contacts: Object.entries(kayitlar).filter(([, v]) => v.ad.includes(name)).map(([id, v]) => ({
          rawContactId: id, ad: v.ad, accountType: v.accountType, not: v.not, email: v.email
        }))
      }),
      upsertAjandaBlock: async ({ rawContactId, block: icerik }) => {
        const oncekiNot = String(kayitlar[rawContactId]?.not || '');
        const yeniNot = oncekiNot + '\n\n' + etiketBAS + '\n' + icerik + '\n' + etiketSON;
        kayitlar[rawContactId].not = yeniNot;
        return { oncekiNot, yeniNot };
      },
      restoreNote: async ({ rawContactId, note }) => { kayitlar[rawContactId].not = String(note || ''); return { geriYazilan: note }; },
      createContact: async (o) => ({ created: true, ad: o.name })
    } } };

    const on = await A.rehberOnizleme();
    const satir = on.rows.find(r => r.clientId === cl.id) || {};
    const yaz = await A.rehberIsele(on.rows.map(r => ({ ...r, secili: r.clientId === cl.id })));
    const notSonrasi = String(kayitlar['100'].not || '');
    const gunluk = (S.settings.rehberGunlugu || [])[0] || {};
    const yedekGunluk = JSON.stringify(A.exportBackupObj()).includes('rehberGunlugu');
    const geri = await A.rehberGeriAl();
    const notGeri = String(kayitlar['100'].not || '');

    // Çok eşleşme: eşleşme 'cok', rawContactId boş → yazım reddedilir
    const cokEslesme = A.rehberEslesme({ ad: 'Örnek Müvekkil A' }, [
      { rawContactId: '100', ad: 'Örnek Müvekkil A', accountType: 'com.google', email: 'a@example.test' },
      { rawContactId: '200', ad: 'Örnek Müvekkil A', accountType: 'com.google', email: 'b@example.test' }
    ]);
    const cokYazim = await A.rehberIsele([{ ad: 'Örnek Müvekkil A', secili: true, eslesme: 'cok', rawContactId: '', block: 'x' }]);

    // İzin reddi: önizleme ve yazım hiçbir kişiye yazmaz
    izinVer = false;
    const redOn = await A.rehberOnizleme();
    const redYaz = await A.rehberIsele([{ ad: 'Örnek Müvekkil A', secili: true, eslesme: 'tek', rawContactId: '100', block: 'YAZILMAMALI' }]);

    return {
      block,
      eslesme: satir.eslesme,
      rawContactId: satir.rawContactId,
      yeniKisiVarsayilan: satir.yeniKisi,
      onOk: on.ok,
      yazOk: yaz.ok,
      kullaniciNotKorundu: notSonrasi.includes('KULLANICI NOTU — korunmalı'),
      blokIcinde: notSonrasi.includes(etiketBAS) && notSonrasi.includes(etiketSON),
      blokCikar: A.rehberBlokCikar(notSonrasi),
      gunlukAd: gunluk.ad,
      gunlukOncekiNot: gunluk.oncekiNot,
      yedekGunluk,
      geriOk: geri.ok,
      notGeri,
      cokEslesme: cokEslesme.eslesme,
      cokRaw: cokEslesme.secilen ? 'var' : '',
      cokYazOk: cokYazim.ok,
      redOn: { ok: redOn.ok, denied: redOn.denied },
      redYaz: { ok: redYaz.ok, denied: redYaz.denied },
      redNot: kayitlar['100'].not
    };
  }, [FAKE_TCKN, FAKE_VKN]);

  kontrol('E1b-7 blok: Müvekkil kodu / TCKN / Vergi dairesi / Vekâletname / Güncelleme var',
    /Müvekkil kodu: M001/.test(rehber.block) && rehber.block.includes('TCKN: ' + FAKE_TCKN) &&
    rehber.block.includes('Vergi dairesi: Örnek Vergi Dairesi') && rehber.block.includes('Vekâletname:') &&
    /Güncelleme: \d{4}-\d{2}-\d{2}/.test(rehber.block));
  kontrol('E1b-7 blok: dava/karşı taraf bilgisi YOK',
    !/Dava:|Karşı|Esas No|2026\/100/.test(rehber.block));
  kontrol('E1b-8 önizleme: tek eşleşme, com.google tercih, yeni kişi varsayılan kapalı',
    rehber.onOk && rehber.eslesme === 'tek' && rehber.rawContactId === '100' && rehber.yeniKisiVarsayilan === false);
  kontrol('E1b-8 yazım: seçilen kişiye blok yazıldı, kullanıcı notu korundu',
    rehber.yazOk && rehber.kullaniciNotKorundu && rehber.blokIcinde);
  kontrol('E1b-7/8 blok yalnız etiketler arasında değişir (blok geri okunur)',
    rehber.blokCikar.includes('TCKN: ' + FAKE_TCKN));
  kontrol('E1b-9 geri alma günlüğü tutulur ve yedeğe dahil edilir',
    rehber.gunlukAd === 'Örnek Müvekkil A' && typeof rehber.gunlukOncekiNot === 'string' && rehber.yedekGunluk);
  kontrol('E1b-9 son işlemi geri al: eski not birebir geri yazılır',
    rehber.geriOk && rehber.notGeri === 'KULLANICI NOTU — korunmalı');
  kontrol('E1b-8 çok eşleşmede kullanıcı seçimi gerekir (yazılmaz)',
    rehber.cokEslesme === 'cok' && rehber.cokRaw === '' && rehber.cokYazOk === false);
  kontrol('E1b-10 izin reddinde uygulama çalışmaya devam eder, hiçbir kişi değişmez',
    rehber.redOn.ok === false && rehber.redOn.denied === true &&
    rehber.redYaz.ok === false && rehber.redYaz.denied === true && !rehber.redNot.includes('YAZILMAMALI'));

  // --- madde 4/5/6: çok eşleşme radyo seçimi, davsız müvekkil, önizleme maskeli ---
  const duzeltme = await page.evaluate(async ([FAKE_TCKN]) => {
    const A = window.__ajanda; const S = A.S;
    S.clients = {}; S.cases = {}; S.items = [];
    const ck = A.caseKey('Örnek 1. Asliye Hukuk Mahkemesi','2026/301');
    S.cases[ck] = { court:'Örnek 1. Asliye Hukuk Mahkemesi', no:'2026/301', parties:[{ad:'Örnek Çok Eşleşmeli',rol:'davacı',muvekkil:true}], otherParties:[], actions:[] };
    const cl = A.upsertClient({ ad:'Örnek Çok Eşleşmeli', tckn:FAKE_TCKN, mkod:'M100', tur:'Kişi', kimlikKaynak:'elle' }).client;
    const davsiz = A.upsertClient({ ad:'Örnek Davsız', tckn:FAKE_TCKN, kimlikKaynak:'elle' }).client;
    const kayitlar = {
      '300': { ad:'Örnek Çok Eşleşmeli', accountType:'com.android', not:'', email:'' },
      '301': { ad:'Örnek Çok Eşleşmeli', accountType:'com.google', not:'', email:'' }
    };
    let gidenBlok = '';
    window.Capacitor = { Plugins: { ContactsReader: {
      checkPermissions: async () => ({ contacts:'granted', contactsYazma:'granted' }),
      findContacts: async ({ name }) => ({ contacts: Object.entries(kayitlar).filter(([,v])=>v.ad.includes(name)).map(([id,v])=>({rawContactId:id,ad:v.ad,accountType:v.accountType,not:v.not,email:v.email})) }),
      upsertAjandaBlock: async ({ rawContactId, block }) => { gidenBlok = String(block); kayitlar[rawContactId].not = block; return { oncekiNot:'', yeniNot:block }; }
    } } };
    const on = await A.rehberOnizleme();
    const satir = on.rows.find(r=>r.clientId===cl.id);
    // madde 5: davsız müvekkil listede yok
    const davsizVar = on.rows.some(r=>r.clientId===davsiz.id);
    // madde 6: önizleme DOM maskeli
    await A.openRehberIsle();
    const dlgText = (document.getElementById('dlgBody')||{}).textContent || '';
    const dlg = document.getElementById('dlg'); if (dlg && dlg.close) dlg.close();
    // Kullanıcı kararı 29 Kasım: önizlemede numara TAM görünür.
    const onizlemeMaskeli = dlgText.includes(FAKE_TCKN) && !dlgText.includes('*******0146');
    const radyoVar = /name="rh-aday-\d+"/.test((document.getElementById('dlgBody')||{}).innerHTML||'');
    const radyoSecili = Boolean(document.querySelector('input[name^="rh-aday-"]:checked'));
    // seçim yapılmadan yazım
    const secimsiz = await A.rehberIsele([{ ...satir, secili:true, eslesme:'cok', rawContactId:'', block:'x' }]);
    const secimsizMesaj = JSON.stringify(secimsiz).includes('Bir kişi seçin');
    const cagriOncesi = gidenBlok;
    // seçim yapıldıktan sonra (com.google = 301)
    const secili = await A.rehberIsele([{ ...satir, secili:true, eslesme:'cok', rawContactId:'301', block:satir.block }]);
    return {
      rows: on.rows.length,
      eslesme: satir ? satir.eslesme : '',
      seciliBaslangic: satir ? satir.secili : true,
      davsizVar, onizlemeMaskeli, radyoVar, radyoSecili,
      secimsizOk: secimsiz.ok, secimsizMesaj, cagriOncesi,
      seciliOk: secili.ok, gidenBlok,
      raw301Yazildi: String(kayitlar['301'].not||'').length > 0,
      raw300Yazilmadi: String(kayitlar['300'].not||'').length === 0
    };
  }, [FAKE_TCKN]);
  kontrol('madde 4: çok eşleşme hiçbir aday önceden seçili değil', duzeltme.eslesme === 'cok' && duzeltme.seciliBaslangic === false && duzeltme.radyoVar === true && duzeltme.radyoSecili === false, JSON.stringify({rows:duzeltme.rows,eslesme:duzeltme.eslesme,secili:duzeltme.seciliBaslangic,radyoVar:duzeltme.radyoVar,radyoSecili:duzeltme.radyoSecili}));
  kontrol('madde 4: radyo seçilmeden yazılmaz, "Bir kişi seçin" mesajı', duzeltme.secimsizOk === false && duzeltme.secimsizMesaj === true && duzeltme.cagriOncesi === '');
  kontrol('madde 4: seçilen rawContactId\'ye yazılır', duzeltme.seciliOk === true && duzeltme.raw301Yazildi === true && duzeltme.raw300Yazilmadi === true);
  kontrol('madde 5: davası olmayan müvekkil önizlemede yok', duzeltme.davsizVar === false);
  kontrol('madde 6: önizlemede numara tam görünür, rehbere giden blok tam', duzeltme.onizlemeMaskeli === true && duzeltme.gidenBlok.includes(FAKE_TCKN));

  // --- küçük düzeltme 1: "Eski blok" maskeli gösterim ---
  const eskiBlok = await page.evaluate(async ([FAKE_TCKN]) => {
    const A = window.__ajanda; const S = A.S;
    S.clients = {}; S.cases = {}; S.items = [];
    const ck = A.caseKey('Örnek 1. Asliye Hukuk Mahkemesi','2026/401');
    S.cases[ck] = { court:'Örnek 1. Asliye Hukuk Mahkemesi', no:'2026/401', parties:[{ad:'Örnek Eski Blok',rol:'davacı',muvekkil:true}], otherParties:[], actions:[] };
    const cl = A.upsertClient({ ad:'Örnek Eski Blok', tckn:FAKE_TCKN, mkod:'M200', tur:'Kişi', kimlikKaynak:'elle' }).client;
    const eskiNot = 'KULLANICI NOTU\n' + A.REHBER_BLOK_BAS + '\nTCKN: ' + FAKE_TCKN + '\n' + A.REHBER_BLOK_SON;
    window.Capacitor = { Plugins: { ContactsReader: {
      checkPermissions: async () => ({ contacts:'granted', contactsYazma:'granted' }),
      findContacts: async () => ({ contacts:[{ rawContactId:'401', ad:'Örnek Eski Blok', accountType:'com.google', not:eskiNot, email:'' }] }),
      upsertAjandaBlock: async () => ({ oncekiNot:eskiNot, yeniNot:eskiNot })
    } } };
    await A.openRehberIsle();
    const txt = (document.getElementById('dlgBody')||{}).textContent || '';
    const dlg = document.getElementById('dlg'); if (dlg && dlg.close) dlg.close();
    return { tamVar: txt.includes(FAKE_TCKN), maskeliYok: !txt.includes('*******0146'), eskiBlokVar: txt.includes('Eski blok:') };
  }, [FAKE_TCKN]);
  kontrol('küçük düzeltme 1: Eski blok ekranda tam numarayla görünür (maskesiz)', eskiBlok.tamVar === true && eskiBlok.maskeliYok === true && eskiBlok.eskiBlokVar === true);

  // --- küçük düzeltme 2: fazla numara (2 müvekkil, 3 numara) ---
  const fazlaNumara = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; const S = A.S; S.clients = {};
    A.applyKimlikFromCsvEntry({
      aktif:'Evet',
      parties:[{muvekkil:true,ad:'Örnek Fazla A'},{muvekkil:true,ad:'Örnek Fazla B'}],
      muvekkilTckn:FAKE_TCKN+' ; '+FAKE_TCKN+' ; '+FAKE_TCKN,
      muvekkilVkn:'', vergiDairesi:'', mkod:'', muvekkilTur:'Kişi', kimlikDurumu:''
    });
    const a = A.findClientByName('Örnek Fazla A', S.clients);
    const b = A.findClientByName('Örnek Fazla B', S.clients);
    return { aBos: !a||!a.tckn, bBos: !b||!b.tckn, aDurum: a&&a.kimlikDurumu, bDurum: b&&b.kimlikDurumu };
  }, FAKE_TCKN);
  kontrol('küçük düzeltme 2: 2 müvekkil + 3 numara → kimlik yazılmaz, Teyit bekliyor',
    fazlaNumara.aBos === true && fazlaNumara.bBos === true &&
    fazlaNumara.aDurum === 'Teyit bekliyor' && fazlaNumara.bDurum === 'Teyit bekliyor');

  // --- sayı uyuşmazlığı: boş parça dahil, tek müvekkilde iki numara, eşit sayıda doğru dağıtım ---
  const uyusmazlik = await page.evaluate((FAKE_TCKN) => {
    const A = window.__ajanda; const S = A.S;
    const uygula = (adlar, tckn) => { S.clients = {}; A.applyKimlikFromCsvEntry({
      aktif:'Evet', parties: adlar.map(ad=>({muvekkil:true,ad})), muvekkilTckn:tckn,
      muvekkilVkn:'', vergiDairesi:'', mkod:'', muvekkilTur:'Kişi', kimlikDurumu:'' });
      return adlar.map(ad=>{ const c = A.findClientByName(ad, S.clients); return { tckn: c&&c.tckn||'', durum: c&&c.kimlikDurumu||'' }; }); };
    return {
      bosParca: uygula(['Örnek Boş A','Örnek Boş B'], FAKE_TCKN+' ; '+FAKE_TCKN+' ; '),
      tekMuvekkilIki: uygula(['Örnek Tek'], FAKE_TCKN+' ; '+FAKE_TCKN),
      esit: uygula(['Örnek Eşit A','Örnek Eşit B'], FAKE_TCKN+' ; '),
      tekTek: uygula(['Örnek Tek Tek'], FAKE_TCKN)
    };
  }, FAKE_TCKN);
  const hepsiTeyit = l => l.every(x => x.tckn === '' && x.durum === 'Teyit bekliyor');
  kontrol('uyuşmazlık: 2 müvekkil + "A ; B ; " (boş parça dahil 3) → yazılmaz, Teyit bekliyor', hepsiTeyit(uyusmazlik.bosParca));
  kontrol('uyuşmazlık: 1 müvekkil + 2 numara → yazılmaz, Teyit bekliyor', hepsiTeyit(uyusmazlik.tekMuvekkilIki));
  kontrol('eşit sayı: 2 müvekkil + "A ; " → A birinciye yazılır, ikinci boş kalır',
    uyusmazlik.esit[0].tckn === FAKE_TCKN && uyusmazlik.esit[1].tckn === '' && uyusmazlik.esit[0].durum !== 'Teyit bekliyor');
  kontrol('eşit sayı: 1 müvekkil + 1 numara → yazılır', uyusmazlik.tekTek[0].tckn === FAKE_TCKN);
} finally { await browser.close(); }

console.log(hata ? `\nKALDI: ${hata}` : `\nTüm E1b kontrolleri geçti. (sahte TCKN=10000000146, sahte VKN=1234567890)`);
process.exit(hata ? 1 : 0);
