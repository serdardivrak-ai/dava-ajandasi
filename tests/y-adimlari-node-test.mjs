#!/usr/bin/env node
/**
 * Adım Y1–Y5 için tarayıcısız (saf Node vm) birim ve entegrasyon testleri.
 * Gerçek müvekkil verisi içermez; yalnızca sentetik test kayıtları kullanır.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.resolve(__dirname, '..', 'index.html');

function createMockEnv(initialStorage = {}) {
  const store = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => store.clear(),
  };

  function makeEl(id = '') {
    const el = {
      id,
      value: '',
      checked: false,
      innerHTML: '',
      textContent: '',
      style: {},
      dataset: {},
      options: [],
      selectedOptions: [{ text: 'hafta' }],
      open: false,
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      addEventListener() {},
      removeEventListener() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      matches() { return false; },
      showModal() { this.open = true; },
      close() { this.open = false; },
      setAttribute() {},
      select() {},
      remove() {},
    };
    return el;
  }

  const els = new Map();
  const getEl = (sel) => {
    const key = String(sel);
    if (!els.has(key)) els.set(key, makeEl(key));
    return els.get(key);
  };

  const listeners = new Map();
  const document = {
    documentElement: { dataset: {} },
    body: { appendChild() {} },
    querySelector: (sel) => getEl(sel),
    querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag),
    execCommand: () => true,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
  };

  const html = fs.readFileSync(INDEX_PATH, 'utf8');
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scriptMatches.length >= 1, 'index.html içinde <script> bulunamadı');
  const scriptCode = scriptMatches[scriptMatches.length - 1][1];

  const windowObj = {
    localStorage,
    document,
    Capacitor: null,
    URL,
    Blob,
    TextEncoder,
    setTimeout,
    clearTimeout,
    navigator: {},
    crypto: globalThis.crypto,
    open() {},
  };
  windowObj.window = windowObj;

  const ctx = vm.createContext({
    window: windowObj,
    document,
    localStorage,
    console,
    Date,
    Math,
    JSON,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    Uint8Array,
    Uint32Array,
    DataView,
    TextEncoder,
    URL,
    Blob,
    setTimeout,
    clearTimeout,
    navigator: windowObj.navigator,
    crypto: globalThis.crypto,
  });

  vm.runInContext(scriptCode, ctx, { filename: 'index.html' });
  return { ajanda: windowObj.__ajanda, window: windowObj, localStorage, els, store };
}

const plain = (v) => JSON.parse(JSON.stringify(v));

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Adım Y1 Testleri (Müvekkil Kartları & Markdown Not Sistemi):');

await test('Eski şemadan (v4) müvekkil kartları otomatik türetilir (migrateState)', () => {
  const legacy = {
    schemaVersion: 4,
    items: [],
    cases: {
      'örnek 1. asliye hukuk mahkemesi|2025/142': {
        court: 'Örnek 1. Asliye Hukuk Mahkemesi',
        no: '2025/142',
        clientEmail: 'ornek.muvekkil@example.test',
        parties: [
          { ad: 'Örnek Müvekkil A', rol: 'davacı', muvekkil: true },
          { ad: 'Örnek Karşı Taraf B', rol: 'davalı', muvekkil: false },
        ],
      },
    },
    directory: { items: [], lastImport: null },
    log: [],
  };
  const { ajanda } = createMockEnv({ 'davaAjandasi.v1': JSON.stringify(legacy) });
  assert.equal(ajanda.S.schemaVersion, 5);
  const clients = Object.values(ajanda.S.clients);
  assert.equal(clients.length, 1);
  assert.equal(clients[0].ad, 'Örnek Müvekkil A');
  assert.deepEqual(plain(clients[0].epostalar), ['ornek.muvekkil@example.test']);
  const linked = ajanda.casesForClient(clients[0].id);
  assert.equal(linked.length, 1);
  assert.equal(linked[0].c.no, '2025/142');
});

await test('Müvekkil ekleme/güncelleme ad tekilleştirmesi (Av./Dr. ön eki yok sayılır)', () => {
  const { ajanda } = createMockEnv();
  const r1 = ajanda.upsertClient({ ad: 'Örnek Ahmet Yılmaz', telefon: '0555 000 00 01' });
  assert.equal(r1.created, true);
  const r2 = ajanda.upsertClient({ ad: 'Dr. Örnek Ahmet Yılmaz', eposta: 'ahmet@example.test' });
  assert.equal(r2.created, false);
  assert.equal(r2.client.id, r1.client.id);
  assert.deepEqual(plain(r2.client.telefonlar), ['0555 000 00 01']);
  assert.deepEqual(plain(r2.client.epostalar), ['ahmet@example.test']);
});

await test('Markdown renderer başlık, liste, yapılacak kutusu, esas no linki ve XSS güvenliği sağlar', () => {
  const { ajanda } = createMockEnv();
  const ck = ajanda.caseKey('Örnek 2. Asliye Hukuk Mahkemesi', '2025/142');
  ajanda.S.cases[ck] = { court: 'Örnek 2. Asliye Hukuk Mahkemesi', no: '2025/142', parties: [], otherParties: [], actions: [] };

  const md = [
    '# Duruşma Özeti',
    '- [ ] 2025/142 dosyasına dilekçe sun',
    '- [x] **Tanık** listesi verildi',
    '<script>alert("xss")</script> <img src=x onerror=alert(1)>',
  ].join('\n');

  const html = ajanda.renderMarkdown(md, { noteId: 'not_test1' });
  assert.ok(html.includes('<h1>Duruşma Özeti</h1>'));
  assert.ok(html.includes('data-md-note="not_test1" data-md-line="1"'));
  assert.ok(html.includes(`data-case="${ck}"`));
  assert.ok(html.includes('<strong>Tanık</strong>'));
  assert.ok(!html.includes('<script>'), 'ham script etiketi asla geçmemeli');
  assert.ok(!html.includes('<img '), 'ham img etiketi asla geçmemeli');
  assert.ok(html.includes('&lt;script&gt;'));
});

await test('Markdown - [ ] kutusu tıklanınca not içeriği - [x] olarak güncellenir', () => {
  const { ajanda } = createMockEnv();
  const { note } = ajanda.upsertNote({
    id: 'not_cb1',
    baslik: 'Kontrol',
    icerikMd: '# Yapılacaklar\n- [ ] Bilirkişi itirazı\n- [x] Harç yatırıldı',
  });
  const ok1 = ajanda.toggleNoteCheckbox(note.id, 1);
  assert.equal(ok1, true);
  assert.ok(note.icerikMd.includes('- [x] Bilirkişi itirazı'));
  const ok2 = ajanda.toggleNoteCheckbox(note.id, 1);
  assert.equal(ok2, true);
  assert.ok(note.icerikMd.includes('- [ ] Bilirkişi itirazı'));
});

await test('.md YAML frontmatter dışa/içe aktarma roundtrip ve klasör senkronu', async () => {
  const { ajanda, window } = createMockEnv();
  const folderFiles = new Map();
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        async writeFile({ fileName, content }) { folderFiles.set(fileName, content); return { ok: true }; },
        async listFiles({ pattern }) {
          assert.equal(pattern, 'not-*.md');
          return { files: [...folderFiles.keys()].map((name) => ({ name, size: folderFiles.get(name).length, lastModified: Date.now() })) };
        },
        async readFile({ fileName }) {
          if (!folderFiles.has(fileName)) return { found: false };
          return { found: true, name: fileName, content: folderFiles.get(fileName) };
        },
      },
    },
  };
  ajanda.S.settings.folderUri = 'content://mock/folder';

  const { note } = ajanda.upsertNote({
    id: 'not_sync1',
    baslik: 'Örnek Toplantı',
    esasNo: '2025/142',
    etiketler: ['duruşma', 'strateji'],
    icerikMd: '## Not\n- [ ] Belge topla',
  });
  const mdText = ajanda.noteToMarkdownFile(note);
  assert.ok(mdText.startsWith('---\n'));
  const parsed = ajanda.parseMarkdownFile(mdText, 'not-sync1.md');
  assert.equal(parsed.id, 'not_sync1');
  assert.equal(parsed.baslik, 'Örnek Toplantı');
  assert.deepEqual(plain(parsed.etiketler), ['duruşma', 'strateji']);
  assert.ok(parsed.icerikMd.includes('Belge topla'));

  // Klasörden dışarıdan eklenen yeni .md notunu içeri al
  folderFiles.set('not-disaridan.md', [
    '---',
    'id: not_disaridan',
    'baslik: Bilgisayardan Gelen Not',
    'tarih: 2026-05-10',
    'etiketler: [sesli-not]',
    'updatedAt: 2026-05-10T10:00:00Z',
    '---',
    '# Özet',
    '- [ ] Müvekkile bilgi ver',
  ].join('\n'));
  const syncRes = await ajanda.syncNotesWithFolder();
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.imported, 1);
  const found = ajanda.S.notes.find((n) => n.id === 'not_disaridan');
  assert.ok(found);
  assert.equal(found.baslik, 'Bilgisayardan Gelen Not');
});

await test('Yedek dışa aktarma (exportBackupObj) clients ve notes alanlarını içerir', () => {
  const { ajanda } = createMockEnv();
  ajanda.upsertClient({ ad: 'Yedek Müvekkil' });
  ajanda.upsertNote({ baslik: 'Yedek Not', icerikMd: 'İçerik' });
  const bak = ajanda.exportBackupObj();
  assert.equal(Object.keys(bak.clients).length, 1);
  assert.equal(bak.notes.length, 1);
});

console.log('\nAdım Y2 Testleri (Merkezi YZ Komut Motoru, Kuyruk ve ajanda-paket):');

await test('applyCommand(sure_ekle) zorunlu calcDeadline kullanır (adli tatil 7 Eylül) ve idempotent çalışır', () => {
  const { ajanda } = createMockEnv();
  const cmd = {
    id: 'cmd-test-sure-1',
    islem: 'sure_ekle',
    kaynak: 'sesli-asistan',
    veri: {
      mahkeme: 'Örnek 1. Asliye Hukuk Mahkemesi',
      esasNo: '2025/142',
      baslik: 'Bilirkişi raporuna itiraz',
      baslangic: '2026-07-10',
      miktar: 2,
      birim: 'hafta',
      rejim: 'HMK',
    },
  };
  const r1 = ajanda.applyCommand(cmd);
  assert.equal(r1.ok, true);
  assert.equal(r1.result.end, '2026-09-07');
  assert.equal(r1.result.rawEnd, '2026-07-24');

  const r2 = ajanda.applyCommand(cmd);
  assert.equal(r2.ok, true);
  assert.equal(r2.skipped, true);
  assert.equal(ajanda.S.items.length, 1);

  const u = ajanda.undoCommand('cmd-test-sure-1');
  assert.equal(u.ok, true);
  assert.equal(ajanda.S.items.length, 0);
  assert.equal(ajanda.S.commandLog[0].undone, true);
});

await test('applyCommand(not_ekle, not_gorev_isaretle, kayit_arsivle) ve undoCommand eksiksiz geri alır', () => {
  const { ajanda } = createMockEnv();
  const r1 = ajanda.applyCommand({
    id: 'cmd-not-1',
    islem: 'not_ekle',
    veri: { baslik: 'Ara Karar', esasNo: '2025/142', icerikMd: '- [ ] Tanık bildir\n- [ ] Harç yatır' },
  });
  assert.equal(r1.ok, true);
  const noteId = r1.result.noteId;

  const r2 = ajanda.applyCommand({
    id: 'cmd-gorev-1',
    islem: 'not_gorev_isaretle',
    veri: { noteId, metin: 'Tanık bildir', tamamlandi: true },
  });
  assert.equal(r2.ok, true);
  assert.ok(ajanda.S.notes.find((n) => n.id === noteId).icerikMd.includes('- [x] Tanık bildir'));

  const r3 = ajanda.applyCommand({
    id: 'cmd-arsiv-1',
    islem: 'kayit_arsivle',
    veri: { hedefTur: 'note', hedefId: noteId },
  });
  assert.equal(r3.ok, true);
  assert.equal(ajanda.S.notes.find((n) => n.id === noteId).archived, true);

  ajanda.undoCommand('cmd-arsiv-1');
  assert.equal(ajanda.S.notes.find((n) => n.id === noteId).archived, false);
});

await test('consumeShared ajanda-paket bloğunu anında uygular ve geri alınabilir', async () => {
  const { ajanda } = createMockEnv();
  const sharedText = [
    'Örnek 2025/200 dosyasına müvekkil ve duruşma ekliyorum.',
    '```ajanda-paket',
    JSON.stringify({
      surum: 1,
      kaynak: 'chatgpt-sesli',
      komutlar: [
        { id: 'cmd-pkg-1', islem: 'muvekkil_ekle', veri: { ad: 'Örnek Sesli Müvekkil', telefon: '0555 111 22 33' } },
        { id: 'cmd-pkg-2', islem: 'durusma_ekle', veri: { mahkeme: 'Örnek 4. Asliye Hukuk Mahkemesi', esasNo: '2025/200', tarih: '2026-06-15', saat: '10:30' } },
      ],
    }),
    '```',
  ].join('\n');

  const res = await ajanda.consumeShared({ text: sharedText, sourceLabel: 'ChatGPT' });
  assert.equal(res.ok, true);
  assert.equal(res.paket, true);
  assert.equal(res.batch.applied, 2);
  assert.equal(Object.values(ajanda.S.clients).length, 1);
  assert.equal(ajanda.S.items.length, 1);
});

await test('handleAppResume komut-*.json kuyruğunu 15 dk takvim aralığını beklemeden işler ve siler', async () => {
  const { ajanda, window } = createMockEnv();
  const folderFiles = new Map();
  folderFiles.set('komut-20260510-001.json', JSON.stringify({
    surum: 1,
    kaynak: 'mcp',
    komutlar: [{ id: 'cmd-q-1', islem: 'muvekkil_ekle', veri: { ad: 'Kuyruk Müvekkil' } }],
  }));
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        async listFiles({ pattern }) {
          if (pattern === 'komut-*.json') {
            return { files: [...folderFiles.keys()].filter((k) => k.startsWith('komut-')).map((name) => ({ name })) };
          }
          return { files: [] };
        },
        async readFile({ fileName }) {
          if (!folderFiles.has(fileName)) return { found: false };
          return { found: true, name: fileName, content: folderFiles.get(fileName) };
        },
        async deleteFile({ fileName }) {
          folderFiles.delete(fileName);
          return { ok: true };
        },
        async writeFile() { return { ok: true }; },
      },
    },
  };
  const nowMs = Date.now();
  ajanda.S.settings.folderUri = 'content://mock/folder';
  ajanda.S.settings.lastCalReadAt = nowMs - 60_000;

  const res = await ajanda.handleAppResume({ nowMs, force: false });
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'interval');
  assert.equal(res.cmds.applied, 1);
  assert.equal(folderFiles.has('komut-20260510-001.json'), false);
  assert.equal(Object.values(ajanda.S.clients).length, 1);
});

console.log('\nAdım Y4 Testleri (Sesli Not Hattı ve Audio Paylaşımı):');

await test('consumeShared audio/* paylaşımını ses dosyası + meta.json ve transkript-bekleniyor notu olarak kaydeder', async () => {
  const { ajanda, window } = createMockEnv();
  const binFiles = new Map();
  const txtFiles = new Map();
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        async writeBinaryFile({ fileName, base64, mimeType }) {
          binFiles.set(fileName, { base64, mimeType });
          return { ok: true };
        },
        async writeFile({ fileName, content }) {
          txtFiles.set(fileName, content);
          return { ok: true };
        },
      },
    },
  };
  ajanda.S.settings.folderUri = 'content://mock/folder';

  const res = await ajanda.consumeShared({
    audioBase64: 'U0VTX09STkVL',
    fileName: 'durusma-sonrasi.m4a',
    mimeType: 'audio/mp4',
    subject: 'Duruşma Sonrası Sesli Not',
    sourceLabel: 'Ses Kaydedici',
  });
  assert.equal(res.ok, true);
  assert.equal(res.writtenAudio, true);
  assert.ok(res.audioName.startsWith('ses-') && res.audioName.endsWith('.m4a'));
  assert.equal(binFiles.size, 1);
  assert.ok(txtFiles.has(res.metaName));
  const note = ajanda.S.notes.find((n) => n.sesDosyasi === res.audioName);
  assert.ok(note);
  assert.ok(note.icerikMd.includes('Transkript bekleniyor'));
  assert.ok(note.etiketler.includes('sesli-not'));
});

await test('T4: audioHata=BUYUK ses dosyası/meta.json yazmaz, Türkçe uyarı ve günlük satırı üretir', async () => {
  const { ajanda, window, els } = createMockEnv();
  const binFiles = new Map();
  const txtFiles = new Map();
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        async writeBinaryFile({ fileName, base64, mimeType }) {
          binFiles.set(fileName, { base64, mimeType });
          return { ok: true };
        },
        async writeFile({ fileName, content }) {
          txtFiles.set(fileName, content);
          return { ok: true };
        },
      },
    },
  };
  ajanda.S.settings.folderUri = 'content://mock/folder';
  const notSayisi = ajanda.S.notes.length;

  const res = await ajanda.consumeShared({
    audioHata: 'BUYUK',
    audioBase64: '',
    fileName: 'buyuk-kayit.m4a',
    mimeType: 'audio/mp4',
    subject: 'Büyük Kayıt',
  });
  const beklenen = `Ses kaydı 10 MB'tan büyük, ajandaya alınamadı. Kaydı bölerek ya da PC'den ekleyin.`;
  assert.equal(res.ok, false);
  assert.equal(res.audioHata, 'BUYUK');
  assert.equal(res.uyari, beklenen);
  assert.equal(binFiles.size, 0);
  assert.equal(txtFiles.size, 0);
  assert.equal(ajanda.S.notes.length, notSayisi);
  assert.ok(els.get('#dlgBody').innerHTML.includes(beklenen.replace(/'/g, '&#39;')));
  assert.ok(ajanda.S.log.some((l) => l.msg.includes(beklenen)));
});

await test('T4: audioHata yokken Y4 davranışı aynen sürer (uyarı ve hata günlüğü yok)', async () => {
  const { ajanda, window, els } = createMockEnv();
  const binFiles = new Map();
  const txtFiles = new Map();
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        async writeBinaryFile({ fileName, base64, mimeType }) {
          binFiles.set(fileName, { base64, mimeType });
          return { ok: true };
        },
        async writeFile({ fileName, content }) {
          txtFiles.set(fileName, content);
          return { ok: true };
        },
      },
    },
  };
  ajanda.S.settings.folderUri = 'content://mock/folder';

  const res = await ajanda.consumeShared({
    audioBase64: 'U0VTX09STkVL',
    fileName: 'kucuk-kayit.m4a',
    mimeType: 'audio/mp4',
    subject: 'Küçük Kayıt',
  });
  assert.equal(res.ok, true);
  assert.equal(res.writtenAudio, true);
  assert.equal(res.uyari, undefined);
  assert.equal(binFiles.size, 1);
  assert.ok(txtFiles.has(res.metaName));
  assert.ok(ajanda.S.notes.some((n) => n.sesDosyasi === res.audioName));
  assert.equal((els.get('#dlgBody') && els.get('#dlgBody').innerHTML) || '', '');
  assert.equal(ajanda.S.log.some((l) => l.msg.includes('Ses paylaşımı alınamadı')), false);
});

console.log('\nAdım Y5 Testleri (Botlar & YZ Kontrol Paneli ve Beyaz Liste):');

await test('syncBotStatusFromFolder bot-durum.json okur ve sendBotControl beyaz listeyi zorlar', async () => {
  const { ajanda, window } = createMockEnv();
  const folderFiles = new Map();
  folderFiles.set('bot-durum.json', JSON.stringify({
    surum: 1,
    guncelleme: '2026-05-10T09:00:00Z',
    botlar: {
      ajanda_botu: { durum: 'beklemede', sonCalisma: '2026-05-10T08:30:00Z', sonOzet: '0 yeni tebligat' },
      taraf_gorevi: { durum: 'duraklatildi', sonCalisma: '2026-05-09T18:00:00Z' },
      ses_notu_botu: { durum: 'calisiyor', sonCalisma: '2026-05-10T08:55:00Z' },
    },
  }));
  window.Capacitor = {
    Plugins: {
      DocumentFolder: {
        async readFile({ fileName }) {
          if (!folderFiles.has(fileName)) return { found: false };
          return { found: true, name: fileName, content: folderFiles.get(fileName) };
        },
        async writeFile({ fileName, content }) {
          folderFiles.set(fileName, content);
          return { ok: true };
        },
      },
    },
  };
  ajanda.S.settings.folderUri = 'content://mock/folder';

  const st = await ajanda.syncBotStatusFromFolder();
  assert.equal(st.ok, true);
  assert.equal(st.data.botlar.taraf_gorevi.durum, 'duraklatildi');

  const okReq = await ajanda.sendBotControl('taraf_gorevi', 'tam_tarama');
  assert.equal(okReq.ok, true);
  assert.ok(okReq.fileName.startsWith('bot-istek-'));
  assert.ok(folderFiles.has(okReq.fileName));

  const badBot = await ajanda.sendBotControl('bilinmeyen_bot', 'simdi_calistir');
  assert.equal(badBot.ok, false);
  const badAct = await ajanda.sendBotControl('ajanda_botu', 'rm_rf');
  assert.equal(badAct.ok, false);

  ajanda.renderBotlar();
});

console.log(`\nToplam ${passed} test başarıyla geçti.`);
