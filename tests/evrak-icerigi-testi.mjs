#!/usr/bin/env node
/**
 * Paylaşım/Drive klasöründeki evrak metinlerinin okunup dava kartında
 * gösterilmesi için tarayıcısız (saf Node vm) kabul testleri.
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
    return {
      id, value: '', checked: false, innerHTML: '', textContent: '', style: {}, dataset: {},
      options: [], selectedOptions: [{ text: 'hafta' }], open: false,
      classList: { _set: new Set(), add(c) { this._set.add(c); }, remove(c) { this._set.delete(c); }, toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); }, contains(c) { return this._set.has(c); } },
      addEventListener() {}, removeEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; },
      closest() { return null; }, matches() { return false; }, showModal() { this.open = true; }, close() { this.open = false; },
      setAttribute() {}, select() {}, remove() {},
    };
  }

  const els = new Map();
  const getEl = (sel) => { const key = String(sel); if (!els.has(key)) els.set(key, makeEl(key)); return els.get(key); };
  const document = {
    documentElement: { dataset: {} }, body: { appendChild() {} },
    querySelector: (sel) => getEl(sel), querySelectorAll: () => [], createElement: (tag) => makeEl(tag),
    execCommand: () => true, addEventListener() {},
  };

  const html = fs.readFileSync(INDEX_PATH, 'utf8');
  const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scriptMatches.length >= 1, 'index.html içinde <script> bulunamadı');
  const scriptCode = scriptMatches[scriptMatches.length - 1][1];

  const windowObj = { localStorage, document, Capacitor: null, URL, Blob, TextEncoder, setTimeout, clearTimeout, navigator: {}, crypto: globalThis.crypto, open() {} };
  windowObj.window = windowObj;
  const ctx = vm.createContext({
    window: windowObj, document, localStorage, console, Date, Math, JSON, Set, Map, Array, Object,
    String, Number, Boolean, RegExp, Error, Promise, Uint8Array, Uint32Array, DataView, TextEncoder,
    URL, Blob, setTimeout, clearTimeout, navigator: windowObj.navigator, crypto: globalThis.crypto,
  });
  vm.runInContext(scriptCode, ctx, { filename: 'index.html' });
  return { ajanda: windowObj.__ajanda, window: windowObj, els, store };
}

function folderMock(folderFiles) {
  return {
    listFiles: async ({ pattern }) => {
      assert.equal(pattern, 'evrak-*');
      return { files: [...folderFiles.keys()].map((name) => ({ name, size: folderFiles.get(name).length, lastModified: Date.now() })) };
    },
    readFile: async ({ fileName }) => (folderFiles.has(fileName) ? { found: true, name: fileName, content: folderFiles.get(fileName) } : { found: false }),
    writeFile: async () => ({ ok: true }),
    deleteFile: async () => ({ ok: true }),
  };
}

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log(`  ✓ ${name}`); }

console.log('Evrak içeriği ve dava kartı gösterimi testleri:');

await test('parseEvrakFile YAML başlığını ve gövdeyi ayırır, XSS kaçışı renderMarkdown ile sağlanır', () => {
  const { ajanda } = createMockEnv();
  const md = [
    '---',
    'caseKey: ornek-1-asliye-hukuk|2025/142',
    'baslik: Örnek Duruşma Zaptı',
    'esasNo: 2025/142',
    'tarih: 2026-11-20',
    '---',
    '# Duruşma Notu',
    '<script>alert("xss")</script>',
    'Tanık dinlendi.',
  ].join('\n');
  const ev = ajanda.parseEvrakFile(md, 'evrak-durusma.md');
  assert.equal(ev.baslik, 'Örnek Duruşma Zaptı');
  assert.equal(ev.caseKey, 'ornek-1-asliye-hukuk|2025/142');
  assert.equal(ev.esasNo, '2025/142');
  assert.ok(ev.icerik.includes('# Duruşma Notu'));
  assert.ok(ev.icerik.includes('Tanık dinlendi.'));
  assert.equal(ev.kaynak, 'drive-evrak');
  const html = ajanda.renderMarkdown(ev.icerik);
  assert.ok(!html.includes('<script>'), 'ham script etiketi geçmemeli');
  assert.ok(html.includes('&lt;script&gt;'));
});

await test('Boş veya başlıksız dosya içe alınmaz', () => {
  const { ajanda } = createMockEnv();
  assert.equal(ajanda.parseEvrakFile('', 'evrak-bos.md'), null);
  assert.equal(ajanda.parseEvrakFile('---\ntarih: 2026-11-20\n---\n', 'evrak-sadece-baslik.md'), null);
});

await test('Klasör senkronu caseKey ve esasNo ile evrakları bağlar, eşleşmeyenleri bağlamaz', async () => {
  const { ajanda, window } = createMockEnv();
  window.Capacitor = { Plugins: { DocumentFolder: folderMock(new Map()) } };
  const ck = ajanda.caseKey('Örnek 1. Asliye Hukuk Mahkemesi', '2025/142');
  ajanda.S.cases[ck] = { court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2025/142', parties: [], otherParties: [], actions: [] };
  ajanda.S.settings.folderUri = 'content://mock/folder';

  const files = new Map([
    ['evrak-zapt.md', `---\ncaseKey: ${ck}\nbaslik: Duruşma Zaptı\n---\nİçerik A`],
    ['evrak-karar.txt', `---\nesasNo: 2025/142\nbaslik: Ara Karar\n---\nİçerik B`],
    ['evrak-yabanci.md', `---\nesasNo: 1999/1\nbaslik: Başka Dosya\n---\nİçerik C`],
    ['not-diger.md', 'Bu dosya okunmamalı'],
  ]);
  window.Capacitor.Plugins.DocumentFolder = folderMock(files);

  const res = await ajanda.syncEvraklardanKlasor({ reason: 'test' });
  assert.equal(res.err, undefined);
  assert.equal(res.okunan, 3);
  assert.equal(res.eslesmeyen, 1);
  assert.equal(ajanda.S.evraklar.length, 3);
  const zapt = ajanda.S.evraklar.find((e) => e.dosyaAdi === 'evrak-zapt.md');
  assert.equal(zapt.caseKey, ck);
  const karar = ajanda.S.evraklar.find((e) => e.dosyaAdi === 'evrak-karar.txt');
  assert.equal(karar.caseKey, ck, 'esasNo ile eşleşmeli');
  const yabanci = ajanda.S.evraklar.find((e) => e.dosyaAdi === 'evrak-yabanci.md');
  assert.equal(yabanci.caseKey, '', 'eşleşmeyen dosya bağlanmamalı');
});

await test('Aynı dosya yeniden okununca çoğalmaz, içerik değişirse güncellenir', async () => {
  const { ajanda, window } = createMockEnv();
  const ck = ajanda.caseKey('Örnek 3. Asliye Hukuk Mahkemesi', '2026/10');
  ajanda.S.cases[ck] = { court: 'Örnek 3. Asliye Hukuk Mahkemesi', no: '2026/10', parties: [], otherParties: [], actions: [] };
  ajanda.S.settings.folderUri = 'content://mock/folder';
  const files = new Map([['evrak-a.md', `---\ncaseKey: ${ck}\n---\nİlk metin`]]);
  window.Capacitor = { Plugins: { DocumentFolder: folderMock(files) } };

  await ajanda.syncEvraklardanKlasor();
  assert.equal(ajanda.S.evraklar.length, 1);
  await ajanda.syncEvraklardanKlasor();
  assert.equal(ajanda.S.evraklar.length, 1, 'ikinci okumada çoğalmamalı');

  files.set('evrak-a.md', `---\ncaseKey: ${ck}\n---\nDeğişmiş metin`);
  const res = await ajanda.syncEvraklardanKlasor();
  assert.equal(res.guncellenen, 1);
  assert.equal(ajanda.S.evraklar.length, 1);
  assert.ok(ajanda.S.evraklar[0].icerik.includes('Değişmiş metin'));
});

await test('Dava kartı açılınca bağlı evrakların içeriği pencerede görünür', async () => {
  const { ajanda, window, els } = createMockEnv();
  const ck = ajanda.caseKey('Örnek 4. Asliye Hukuk Mahkemesi', '2026/77');
  ajanda.S.cases[ck] = { court: 'Örnek 4. Asliye Hukuk Mahkemesi', no: '2026/77', parties: [], otherParties: [], actions: [], clientEmail: 'ornek@example.test' };
  ajanda.S.settings.folderUri = 'content://mock/folder';
  window.Capacitor = { Plugins: { DocumentFolder: folderMock(new Map()) } };
  ajanda.S.evraklar = [{ id: 'evrak_test', baslik: 'Bilirkişi Raporu', caseKey: ck, esasNo: '2026/77', dosyaAdi: 'evrak-bilirkişi.md', tarih: '2026-11-01', kaynak: 'drive-evrak', icerik: '# Bilirkişi\nRapor metni burada.', updatedAt: new Date().toISOString() }];

  ajanda.openCase(ck);
  const html = els.get('#dlgBody').innerHTML;
  assert.ok(html.includes('Evraklar (1)'), 'evrak başlığı görünmeli');
  assert.ok(html.includes('Bilirkişi Raporu'));
  assert.ok(html.includes('Rapor metni burada.'), 'evrak içeriği kartta olmalı');
  assert.ok(html.includes('cEvrakYenile'), 'yenile düğmesi olmalı');
});

await test('Yedek dışa aktarımı evrak önbelleğini de içerir', () => {
  const { ajanda } = createMockEnv();
  ajanda.S.evraklar = [{ id: 'evrak_yedek', baslik: 'Örnek', caseKey: 'x', icerik: 'metin', dosyaAdi: 'evrak-ornek.md' }];
  const out = ajanda.exportBackupObj();
  assert.equal(out.evraklar.length, 1);
  assert.equal(out.evraklar[0].id, 'evrak_yedek');
});

console.log(`\nToplam ${passed} test başarıyla geçti.`);
