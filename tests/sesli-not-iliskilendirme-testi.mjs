#!/usr/bin/env node
/**
 * PAKET S — Sesli not ilişkilendirme kabul testleri (17 test).
 * yalnızca uydurma veri kullanır; gerçek müvekkil verisi içermez.
 * Faz 2 akışları applyCommand kancası, not kartı ve undoCommand üzerinden sınanır.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { handleToolCall } from '../mcp/ajanda_mcp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.resolve(__dirname, '..', 'index.html');

function createMockEnv() {
  const store = new Map();
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: k => { store.delete(k); },
    clear: () => store.clear(),
  };
  function makeEl(id = '') {
    return {
      id, value: '', checked: false, innerHTML: '', textContent: '', style: {}, dataset: {},
      options: [], selectedOptions: [{ text: 'hafta' }], open: false,
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
        toggle(c, f) { if (f) this._s.add(c); else this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      addEventListener() {}, removeEventListener() {}, querySelector() { return null; },
      querySelectorAll() { return []; }, closest() { return null; }, matches() { return false; },
      showModal() { this.open = true; }, close() { this.open = false; },
      setAttribute() {}, select() {}, remove() {},
    };
  }
  const els = new Map();
  const getEl = sel => {
    const key = String(sel);
    if (!els.has(key)) els.set(key, makeEl(key));
    return els.get(key);
  };
  const document = {
    documentElement: { dataset: {} }, body: { appendChild() {} },
    querySelector: getEl, querySelectorAll: () => [], createElement: t => makeEl(t),
    execCommand: () => true, addEventListener() {},
  };
  const html = fs.readFileSync(INDEX_PATH, 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 1, 'index.html içinde <script> yok');
  const code = scripts[scripts.length - 1][1];
  const win = {
    localStorage, document, Capacitor: null, URL, Blob, TextEncoder,
    setTimeout, clearTimeout, navigator: {}, crypto: globalThis.crypto, open() {},
  };
  win.window = win;
  const ctx = vm.createContext({
    window: win, document, localStorage, console, Date, Math, JSON, Set, Map, Array, Object,
    String, Number, Boolean, RegExp, Error, Promise, Uint8Array, Uint32Array, DataView,
    TextEncoder, URL, Blob, setTimeout, clearTimeout, navigator: win.navigator, crypto: win.crypto,
  });
  vm.runInContext(code, ctx, { filename: 'index.html' });
  assert.ok(win.__ajanda && typeof win.__ajanda.sesNotuIliskilendir === 'function',
    'window.__ajanda sesNotuIliskilendir dışa açılmamış');
  return { A: win.__ajanda, win, els };
}

function musteri(A, ad, id) {
  const cl = A.emptyClient(ad);
  if (id) cl.id = id;
  A.S.clients[cl.id] = cl;
  return cl;
}
function dava(A, court, no, cl, extra = {}) {
  const k = A.caseKey(court, no);
  A.S.cases[k] = {
    court, no, code: '', client: cl ? cl.ad : '', clientEmail: '', clientEmailUserSet: false,
    opponent: '', vekalet: '', parties: cl ? [{ ad: cl.ad, rol: 'müvekkil', muvekkil: true }] : [],
    otherParties: [], actions: [], subject: '', notes: '', takip: 'aktif', source: 'test',
    clientIds: cl ? [cl.id] : [], ...extra,
  };
  return k;
}
let noteNo = 0;
function sesNotu(A, icerik, extra = {}) {
  const n = {
    id: 'not_ses_test_' + (++noteNo), baslik: 'Sesli not', icerikMd: icerik, tarih: '2026-11-29',
    kaynak: 'ses_notu_botu', etiketler: ['sesli-not'], sesDosyasi: 'ses-test.wav', durum: 'hazir',
    archived: false, ...extra,
  };
  A.S.notes.unshift(n);
  return n;
}
function rehberTaklidi(win, contacts = []) {
  const calls = [];
  let seq = 0;
  const plugin = {
    checkPermissions: async () => ({ contacts: 'granted' }),
    requestPermissions: async () => ({ contacts: 'granted' }),
    listEmailContacts: async () => ({ contacts }),
    addContactInfo: p => { calls.push({ y: 'add', p }); return { eklendi: true, dataId: 'data_' + (++seq) }; },
    removeContactInfo: p => { calls.push({ y: 'remove', p }); return { silindi: true }; },
  };
  win.Capacitor = { Plugins: { ContactsReader: plugin } };
  return calls;
}

let gecti = 0, kaldı = 0;
const j = v => JSON.stringify(v);
async function test(ad, fn) {
  try { await fn(); gecti++; console.log(`  GEÇTİ  ${ad}`); }
  catch (e) { kaldı++; console.log(`  KALDI  ${ad}\n         ${e && e.message ? e.message : e}`); }
}

console.log('PAKET S — Sesli not ilişkilendirme kabul testleri:');

await test('1. Adres güncellendi, eski adres notMd\'ye taşındı, geri al eskiye döndürdü', () => {
  const { A } = createMockEnv();
  const cl = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  cl.adres = 'Eski Mah. Eski Cad. No 1';
  const n = sesNotu(A, "Ahmet Yılmaz'ın yeni adresi Örnek Mah. Deneme Cad. No 5 Kadıköy");
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, true);
  assert.equal(n.clientId, 'cl_1');
  assert.equal(cl.adres, 'Örnek Mah. Deneme Cad. No 5 Kadıköy');
  assert.match(cl.notMd, /Eski adres/);
  assert.match(cl.notMd, /Eski Mah\. Eski Cad\. No 1/);
  r.undo();
  assert.equal(A.S.clients['cl_1'].adres, 'Eski Mah. Eski Cad. No 1');
  assert.ok(!A.S.notes.find(x => x.id === n.id).clientId);
});

await test('2. Telefon eklendi, eski telefon korundu, aynı numara iki kez eklenmedi; dikte e-postası çözüldü', () => {
  const { A } = createMockEnv();
  const cl = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  cl.telefonlar = ['0532 111 11 11'];
  const n = sesNotu(A, "Ahmet Yılmaz'ın telefonu 0532 000 00 00, e-postası ahmet nokta yilmaz et gmail nokta com");
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, true);
  assert.equal(j(cl.telefonlar), j(['0532 111 11 11', '0 532 000 00 00']));
  assert.ok(cl.epostalar.includes('ahmet.yilmaz@gmail.com'));
  A.sesNotuIliskilendir(n.id);
  assert.equal(cl.telefonlar.length, 2);
  assert.equal(cl.epostalar.length, 1);
});

await test('3. İki aynı adlı kart → belirsiz, hiçbir kart değişmedi; seçim yapılınca uygulandı', () => {
  const { A } = createMockEnv();
  const a = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const b = musteri(A, 'Ahmet Yılmaz', 'cl_2');
  a.adres = 'Birinci adres';
  b.adres = 'İkinci adres';
  const n = sesNotu(A, "Ahmet Yılmaz'ın yeni adresi Örnek Mah. Deneme Cad. No 5 Kadıköy");
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, false);
  assert.equal(r.belirsiz, true);
  assert.equal(a.adres, 'Birinci adres');
  assert.equal(b.adres, 'İkinci adres');
  assert.equal(n.eslesmeNotu, 'Eşleşme belirsiz: kimle ilgili?');
  const r2 = A.sesNotuIliskilendir(n.id, { clientId: 'cl_2' });
  assert.equal(r2.ok, true);
  assert.equal(n.clientId, 'cl_2');
  assert.equal(b.adres, 'Örnek Mah. Deneme Cad. No 5 Kadıköy');
  assert.equal(a.adres, 'Birinci adres');
});

await test('4. Yalnız ad geçen not → eşleşme yok, kart değişmedi', () => {
  const { A } = createMockEnv();
  const cl = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const n = sesNotu(A, 'Ahmet bugün ofiste.');
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, false);
  assert.ok(!n.clientId);
  assert.equal(j(cl.telefonlar), j([]));
  assert.equal(cl.adres, '');
});

await test('5. İki farklı müvekkil adı + telefon → hiçbir karta yazılmadı, kullanıcıya soruldu', () => {
  const { A } = createMockEnv();
  const a = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const b = musteri(A, 'Mehmet Demir', 'cl_2');
  const n = sesNotu(A, 'Ahmet Yılmaz ve Mehmet Demir görüşmesi. Telefon 0532 000 00 00');
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.belirsiz, true);
  assert.equal(j(a.telefonlar), j([]));
  assert.equal(j(b.telefonlar), j([]));
  assert.equal(n.eslesmeBelirsiz, true);
});

await test('6. Kimlik numarası telefon alanına yazılmadı; MCP muvekkil_kimlik davranışı maskeli', () => {
  const { A } = createMockEnv();
  const cl = musteri(A, 'Örnek Müvekkil A', 'cl_1');
  const n = sesNotu(A, 'Örnek Müvekkil A kimlik numarası 12345678901');
  const bilgi = A.iletisimCikar(n.icerikMd);
  assert.equal(j(bilgi.telefonlar), j([]));
  assert.ok(bilgi.kimlikSayilari.includes('12345678901'));
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, true);
  assert.equal(j(cl.telefonlar), j([]));
  assert.match(n.icerikMd, /12345678901/);

  // G (#41) maskelemesi kaynakta var: kaynak metin araması yerine davranışı sına.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-maskele-test-'));
  try {
    fs.writeFileSync(path.join(dir, 'dava-ajandasi-yedek.json'), JSON.stringify({
      clients: {
        cl_maskeli: {
          id: 'cl_maskeli', ad: 'Örnek Müvekkil A', mkod: 'M001', tur: 'Gerçek kişi',
          tckn: '10000000146', kimlikDurumu: 'Doğrulanmadı',
        },
      },
    }));
    const sonuc = handleToolCall('muvekkil_kimlik', { ad: 'Örnek Müvekkil A' }, dir);
    assert.equal(sonuc.hata, undefined);
    assert.equal(sonuc.tckn, '*******0146');
    assert.equal(JSON.stringify(sonuc).includes('10000000146'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test('7. Dava bağlama: tek dava+süre anahtar kelimesi / mahkeme ipucu / ipucu yok', () => {
  const { A } = createMockEnv();
  const cl = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const k1 = dava(A, 'Örnek 1. Asliye Hukuk Mahkemesi', '2026/142', cl);
  const n1 = sesNotu(A, 'Ahmet Yılmaz için duruşma notu');
  assert.equal(A.sesNotuIliskilendir(n1.id).caseKey, k1);

  const { A: A2 } = createMockEnv();
  const cl2 = musteri(A2, 'Ahmet Yılmaz', 'cl_1');
  dava(A2, 'İstanbul 2. Asliye Hukuk Mahkemesi', '2026/10', cl2);
  const k3 = dava(A2, 'Ankara 3. Asliye Hukuk Mahkemesi', '2026/20', cl2);
  const n2 = sesNotu(A2, 'Ahmet Yılmaz Ankara 3. Asliye Hukuk Mahkemesi dosyası hakkında');
  assert.equal(A2.sesNotuIliskilendir(n2.id).caseKey, k3);

  const n3 = sesNotu(A2, 'Ahmet Yılmaz ile görüşme notu');
  const r3 = A2.sesNotuIliskilendir(n3.id);
  assert.equal(r3.caseKey, '');
  assert.equal(r3.clientId, 'cl_1');
});

await test('8. Arşivdeki müvekkilin adı geçen not → eşleşme yok', () => {
  const { A } = createMockEnv();
  const cl = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  cl.archived = true;
  const n = sesNotu(A, "Ahmet Yılmaz'ın telefonu 0532 000 00 00");
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, false);
  assert.equal(j(cl.telefonlar), j([]));
});

await test('9. Kişiler izni/yazılımı yok → yalnız müvekkil kartlarıyla çalışır', () => {
  const { A, win } = createMockEnv();
  win.Capacitor = null;
  const cl = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const n = sesNotu(A, "Ahmet Yılmaz'ın telefonu 0532 000 00 00");
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, true);
  assert.equal(r.clientId, 'cl_1');
  assert.equal(j(cl.telefonlar), j(['0 532 000 00 00']));
});

await test('10. Rehber taklidi: yalnız tek eşleşmede addContactInfo, geri alda aynı dataId ile removeContactInfo', () => {
  const { A, win } = createMockEnv();
  const contacts = [
    { id: 'ct_1', name: 'Ahmet Yılmaz', email: 'ahmet@example.test', rawContactId: 'raw_1' },
  ];
  const calls = rehberTaklidi(win, contacts);
  musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const n = sesNotu(A, "Ahmet Yılmaz'ın telefonu 0532 000 00 00");
  const r = A.sesNotuIliskilendir(n.id, { contacts });
  assert.equal(r.ok, true);
  const ekle = calls.filter(c => c.y === 'add');
  assert.equal(ekle.length, 1);
  assert.equal(ekle[0].p.rawContactId, 'raw_1');
  assert.ok(r.dataId);
  r.undo();
  const sil = calls.filter(c => c.y === 'remove');
  assert.equal(sil.length, 1);
  assert.equal(sil[0].p.dataId, r.dataId);
  assert.equal(sil[0].p.rawContactId, 'raw_1');
});

await test('11. Toast ve komut özetinde numara/e-posta/adres yok', () => {
  const { A, els } = createMockEnv();
  musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const n = sesNotu(A, "Ahmet Yılmaz'ın telefonu 0532 000 00 00, e-postası ahmet nokta yilmaz et gmail nokta com, adresi Örnek Mah. Deneme Cad. No 5 Kadıköy");
  A.sesNotuIliskilendir(n.id);
  const toast = String(els.get('#toast').innerHTML || '');
  for (const gizli of ['0532', '000 00 00', 'ahmet.yilmaz@gmail.com', 'Örnek Mah', 'Kadıköy']) {
    assert.equal(toast.includes(gizli), false, `toast içinde gizli bilgi: ${gizli}`);
  }
  assert.match(toast, /A\. Y\./);
  for (const entry of A.S.commandLog) {
    for (const gizli of ['0532 000 00 00', 'ahmet.yilmaz@gmail.com', 'Örnek Mah.']) {
      assert.equal(String(entry.ozet).includes(gizli), false, `komut özetinde gizli bilgi: ${gizli}`);
    }
  }
});

await test('12. Ses kaydında elle seçilen müvekkil/dava otomatik eşleşmeyle ezilmedi', () => {
  const { A } = createMockEnv();
  const a = musteri(A, 'Ahmet Yılmaz', 'cl_1');
  const b = musteri(A, 'Ayşe Kaya', 'cl_2');
  const k = dava(A, 'Örnek 1. Asliye Hukuk Mahkemesi', '2026/142', b);
  const n = sesNotu(A, "Ahmet Yılmaz'ın duruşma notu", { clientId: 'cl_2', caseKey: k, esasNo: '2026/142' });
  const r = A.sesNotuIliskilendir(n.id);
  assert.equal(r.ok, true);
  assert.equal(n.clientId, 'cl_2');
  assert.equal(n.caseKey, k);
  assert.equal(j(a.telefonlar), j([]));
  assert.equal(n.muvekkil, 'Ayşe Kaya');
});

await test('13. Sabit hat (bitişik/aralıklı) telefon; TCKN ve 10 haneli VKN telefon değil', () => {
  const { A } = createMockEnv();
  const bitisik = A.iletisimCikar('Sabit hat 02121234567.');
  assert.equal(j(bitisik.telefonlar), j(['0 212 123 45 67']));
  assert.equal(j(bitisik.kimlikSayilari), j([]));

  const aralikli = A.iletisimCikar('Sabit hat 0 212 123 45 67.');
  assert.equal(j(aralikli.telefonlar), j(['0 212 123 45 67']));
  assert.equal(j(aralikli.kimlikSayilari), j([]));

  const tckn = A.iletisimCikar('Kimlik numarası 10000000146.');
  assert.equal(j(tckn.telefonlar), j([]));
  assert.ok(tckn.kimlikSayilari.includes('10000000146'));

  const vkn = A.iletisimCikar('Vergi numarası 1234567890.');
  assert.equal(j(vkn.telefonlar), j([]));
  assert.ok(vkn.kimlikSayilari.includes('1234567890'));
});

await test('14. Faz 2 kancası: ses applyCommand ilişkilendirir; TCKN/VKN karta, karta görünümüne ve bildirime yazılmaz', () => {
  const { A, els } = createMockEnv();
  const cl = musteri(A, 'Örnek Müvekkil A', 'cl_1');
  const r = A.applyCommand({
    id: 'cmd_ses_faz2_1', islem: 'not_ekle', kaynak: 'ses_notu_botu',
    veri: {
      baslik: 'Sesli görüşme', etiketler: ['sesli-not'],
      icerikMd: 'Örnek Müvekkil A kimlik numarası 10000000146, vergi numarası 1234567890, sabit hat 02121234567.'
    }
  });
  assert.equal(r.ok, true);
  assert.equal(r.result.iliskilendirildi, true);
  const note = A.S.notes.find(n => n.id === r.result.noteId);
  assert.equal(note.clientId, 'cl_1');
  assert.equal(j(cl.telefonlar), j(['0 212 123 45 67']));
  assert.equal(cl.tckn, '');
  assert.equal(cl.vkn, '');
  assert.equal(String(note.icerikMd).includes('10000000146'), true); // ham transkript korunur
  for (const entry of A.S.commandLog) {
    assert.equal(String(entry.ozet).includes('10000000146'), false);
    assert.equal(String(entry.ozet).includes('1234567890'), false);
  }
  A.renderNotlar();
  const kart = String(els.get('#noteList').innerHTML || '');
  assert.equal(kart.includes('10000000146'), false);
  assert.equal(kart.includes('1234567890'), false);
  const bildirim = JSON.stringify(A.buildNotifications(A.S.items));
  assert.equal(bildirim.includes('10000000146'), false);
  assert.equal(bildirim.includes('1234567890'), false);
  const geri = A.undoCommand('cmd_ses_faz2_1');
  assert.equal(geri.ok, true);
  assert.equal(A.S.notes.some(n => n.id === note.id), false);
  assert.equal(j(A.S.clients['cl_1'].telefonlar), j([]));
});

await test('15. Faz 2 kartı: "Eşleşme belirsiz" rozeti, aday düğmeleri ve seçim sonrası temizlik', () => {
  const { A, els } = createMockEnv();
  musteri(A, 'Örnek Müvekkil A', 'cl_1');
  musteri(A, 'Örnek Müvekkil B', 'cl_2');
  const r = A.applyCommand({
    id: 'cmd_ses_faz2_2', islem: 'not_ekle', kaynak: 'ses_notu_botu',
    veri: {
      baslik: 'Belirsiz ses notu', etiketler: ['sesli-not'],
      icerikMd: 'Örnek Müvekkil A ve Örnek Müvekkil B görüşmesi. Kimlik 10000000146.'
    }
  });
  assert.equal(r.ok, true);
  assert.equal(r.result.belirsiz, true);
  A.renderNotlar();
  const kart = String(els.get('#noteList').innerHTML || '');
  assert.match(kart, /Eşleşme belirsiz/);
  assert.match(kart, /data-ses-aday-sec/);
  assert.equal(kart.includes('10000000146'), false);
  const note = A.S.notes.find(n => n.id === r.result.noteId);
  assert.equal(note.eslesmeAdaylari.length, 2);
  const ikinci = note.eslesmeAdaylari.find(a => a.id === 'cl_2');
  assert.ok(ikinci);
  const sec = A.sesNotuIliskilendir(note.id, { clientId: 'cl_2' });
  assert.equal(sec.ok, true);
  assert.equal(note.clientId, 'cl_2');
  assert.equal(note.eslesmeBelirsiz, undefined);
  A.renderNotlar();
  const temizKart = String(els.get('#noteList').innerHTML || '');
  assert.equal(temizKart.includes('Eşleşme belirsiz'), false);
});

await test('16. Faz 2 undoCommand: remove_contact_info ve ses_belirsiz_geri_al', async () => {
  const { A, win } = createMockEnv();
  const contacts = [{ id: 'ct_1', name: 'Örnek Müvekkil A', email: 'ornek@example.test', rawContactId: 'raw_1' }];
  const calls = rehberTaklidi(win, contacts);
  await A.loadEmailContacts({ askPermission: false });
  musteri(A, 'Örnek Müvekkil A', 'cl_1');
  const r = A.applyCommand({
    id: 'cmd_ses_faz2_3', islem: 'not_ekle', kaynak: 'ses_notu_botu',
    veri: { baslik: 'Rehberli ses notu', icerikMd: "Örnek Müvekkil A'nın telefonu 0532 000 00 00" }
  });
  assert.equal(r.result.iliskilendirildi, true);
  const rehberCmd = A.S.commandLog.find(e => e.undoPayload && e.undoPayload.kind === 'remove_contact_info');
  assert.ok(rehberCmd);
  assert.equal(A.undoCommand(rehberCmd.id).ok, true);
  const sil = calls.filter(c => c.y === 'remove');
  assert.equal(sil.length, 1);
  assert.equal(sil[0].p.dataId, rehberCmd.undoPayload.dataId);

  const { A: A2 } = createMockEnv();
  musteri(A2, 'Örnek Müvekkil A', 'cl_1');
  musteri(A2, 'Örnek Müvekkil B', 'cl_2');
  const belirsiz = A2.applyCommand({
    id: 'cmd_ses_faz2_4', islem: 'not_ekle', kaynak: 'ses_notu_botu',
    veri: { baslik: 'İki adlı not', icerikMd: 'Örnek Müvekkil A ve Örnek Müvekkil B görüşmesi.' }
  });
  assert.equal(belirsiz.result.belirsiz, true);
  const entry = A2.S.commandLog.find(e => e.id === 'cmd_ses_faz2_4');
  assert.equal(entry.undoPayload.kind, 'ses_belirsiz_geri_al');
  assert.equal(A2.undoCommand('cmd_ses_faz2_4').ok, true);
  assert.equal(A2.S.notes.some(n => n.id === belirsiz.result.noteId), false);
});

await test('17. Ses dışı applyCommand Faz 2 kancasını tetiklemez', () => {
  const { A } = createMockEnv();
  musteri(A, 'Örnek Müvekkil A', 'cl_1');
  const r = A.applyCommand({
    id: 'cmd_ses_faz2_5', islem: 'not_ekle', kaynak: 'yz',
    veri: { baslik: 'Normal not', icerikMd: "Örnek Müvekkil A'nın telefonu 0532 000 00 00" }
  });
  assert.equal(r.ok, true);
  assert.equal(r.result.iliskilendirildi, undefined);
  assert.equal(A.S.commandLog.some(e => e.islem === 'not_iliskilendir'), false);
  assert.equal(j(A.S.clients['cl_1'].telefonlar), j([]));
});

console.log(`\n${gecti} geçti, ${kaldı} kaldı.`);
process.exitCode = kaldı ? 1 : 0;
