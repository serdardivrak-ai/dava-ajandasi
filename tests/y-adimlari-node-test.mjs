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

console.log(`\nToplam ${passed} test başarıyla geçti.`);
