#!/usr/bin/env node
/**
 * DUZELT-AJAN-3 madde 3 — Uygulama kabulü.
 * `taraf_rehberi.py` çıktısı `tests/fixtures/dava-taraflari-yeni-sutunlar.ornek.csv`
 * `window.__ajanda.parseCSV` + `importDirectoryRows` ile içe alınır (Playwright).
 * index.html'e dokunulmaz. Sentetik veri; gerçek müvekkil/kimlik verisi yok.
 *
 * Üretim komutu (PR açıklamasında; bu dosyanın başına YAZILMAZ):
 *   python3 -I bot/taraf_rehberi.py --sureler <uydurma-otomatik-sureler.json> \
 *     --cikti tests/fixtures/dava-taraflari-yeni-sutunlar.ornek.csv --tarih 2026-11-29
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.resolve(__dirname, '..', 'index.html');
const FIXTURE = path.resolve(__dirname, 'fixtures', 'dava-taraflari-yeni-sutunlar.ornek.csv');

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('  ✓ ' + name); }

const csvText = fs.readFileSync(FIXTURE, 'utf8');
// sahte kimlik numaraları (gizlilik kontrolü için; fixture'ta gerçek veri yok)
const ORNEK_TCKN = '10000000146';
const ORNEK_VKN = '1234567890';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('file://' + INDEX);
  await page.waitForFunction(() => window.__ajanda && window.__ajanda.S);

  // 11 eski sütun + yeni sütunlar; fixture yalnızca sahte kimlik numaraları içerir
  const headerLine = csvText.split(/\r?\n/)[0];
  assert.match(headerLine, /^Kod,Mahkeme,Esas No,Müvekkil,Müvekkil Sıfatı,Vekâlet,Karşı Taraf,Diğer Taraflar,Takip,UYAP Durumu,Kaynak,Aktif,Mkod,Kart,Klasör,Müvekkil Tür,Müvekkil TCKN,Müvekkil VKN,Vergi Dairesi,Vekâletname,Noter,Noter No,Vekâletname Tarihi,Yevmiye No,Diğer Avukatlar,Kimlik Durumu/);

  const result = await page.evaluate(async (text) => {
    const rows = window.__ajanda.parseCSV(text);
    let err = null;
    let rep = null;
    try {
      // madde e: var olan bir dava kartı (boş taraflar) fixture'dan dolmalı
      const ck = window.__ajanda.caseKey('Örnek 1. Asliye Hukuk Mahkemesi', '2026/100');
      window.__ajanda.S.cases[ck] = { court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/100', parties: [], otherParties: [], actions: [] };
      rep = window.__ajanda.importDirectoryRows(rows);
    } catch (e) { err = String(e && e.message || e); }
    if (rep && rep.err) err = rep.err;
    window.__ajanda.setView('davalar');
    const A = window.__ajanda;
    const dir = A.S.directory.items;
    const cases = A.S.cases;
    const dava = Object.values(cases).find(x => x && x.no === '2026/100') || null;
    const now = new Date();
    // Uygulamanın ürettiği metinler: arayüz, bildirim, e-posta taslağı, widget özeti.
    const bildirimMetni = JSON.stringify(A.buildNotifications(A.S.items || [], now));
    const ePostaMetni = JSON.stringify([A.buildEmailDraft({ c: dava, mode: 'client' }), A.buildEmailDraft({ mode: 'team' })]);
    const widgetMetni = JSON.stringify(A.buildWidgetSummary(A.S.items || [], now));
    return {
      err,
      rep,
      rowsCount: rows.length,
      header: rows[0],
      dir,
      caseKeys: Object.keys(cases),
      cases: Object.values(cases),
      uiText: document.body.textContent || '',
      bildirimMetni,
      ePostaMetni,
      widgetMetni,
      dirCount: dir.length,
    };
  }, csvText);

  await test('a) hata yok', () => {
    assert.equal(result.err, null, 'importDirectoryRows hatası: ' + result.err);
    assert.ok(result.rowsCount >= 3);
    // 11 eski sütun + 10 yeni = 21 sütun
    assert.ok(result.header.length >= 21, 'sütun sayısı >= 21');
  });

  await test('b) eski 11 sütun doğru alanlara düşer (müvekkil, sıfat, vekâlet, karşı taraf)', () => {
    const row1 = result.dir.find(d => d.no === '2026/100');
    assert.ok(row1, '2026/100 kaydı');
    const muvekkil = row1.parties.filter(p => p.muvekkil).map(p => p.ad);
    assert.ok(muvekkil.includes('Örnek Müvekkil A'));
    // müvekkil sıfatı -> rol
    assert.ok(row1.parties.some(p => p.muvekkil && p.rol === 'davacı'), 'müvekkil sıfatı');
    // vekâlet
    assert.equal(row1.vekalet, 'Örnek Vekil', 'vekâlet');
    // karşı taraf
    assert.ok(row1.parties.some(p => !p.muvekkil && p.ad === 'Örnek Karşı Taraf C'), 'karşı taraf');
    assert.ok(Array.isArray(row1.otherParties));
  });

  await test('c) yeni sütunlar (Aktif, Mkod, Kart, …, Kimlik Durumu) içe almayı bozmaz + kimlik numarası üretilen metne çıkmaz', () => {
    const h = result.header.map(x => x.trim());
    for (const col of ['Aktif', 'Mkod', 'Kart', 'Klasör', 'Müvekkil Tür', 'Müvekkil TCKN', 'Müvekkil VKN', 'Vergi Dairesi', 'Vekâletname', 'Kimlik Durumu']) {
      assert.ok(h.includes(col), 'sütun: ' + col);
    }
    // Testin boş geçmediğinin kanıtı: fixture gerçekten sahte kimlik numarası içermeli.
    assert.ok(csvText.includes(ORNEK_TCKN), 'fixture sahte TCKN içermeli');
    assert.ok(csvText.includes(ORNEK_VKN), 'fixture sahte VKN içermeli');
    // Uygulamanın içe aldıktan sonra ÜRETTİĞİ metinlerde numara olmamalı.
    const uretilen = [result.uiText, result.bildirimMetni, result.ePostaMetni, result.widgetMetni].join('\n');
    assert.ok(!uretilen.includes(ORNEK_TCKN), 'TCKN arayüz/bildirim/e-posta/widget metnine çıkmamalı');
    assert.ok(!uretilen.includes(ORNEK_VKN), 'VKN arayüz/bildirim/e-posta/widget metnine çıkmamalı');
  });

  await test('d) çok müvekkilli ( ; ) satır doğru ayrılır', () => {
    const row1 = result.dir.find(d => d.no === '2026/100');
    const muvekkil = row1.parties.filter(p => p.muvekkil).map(p => p.ad);
    assert.ok(muvekkil.includes('Örnek Müvekkil A') && muvekkil.includes('Örnek Müvekkil B'));
    assert.equal(muvekkil.length, 2);
  });

  await test('e) var olan bir dava kartına fixture\'dan taraf dolar', () => {
    const c = result.cases.find(x => x.no === '2026/100');
    assert.ok(c, 'dava kartı');
    const muvekkil = (c.parties || []).filter(p => p.muvekkil).map(p => p.ad);
    assert.ok(muvekkil.includes('Örnek Müvekkil A'), 'dava kartına müvekkil dolar');
    assert.ok((c.parties || []).some(p => !p.muvekkil && p.ad === 'Örnek Karşı Taraf C'), 'dava kartına karşı taraf dolar');
    assert.equal(c.court, 'Örnek 1. Asliye Hukuk Mahkemesi');
  });

  console.log(`\nToplam ${passed} taraf-rehberi CSV testi başarıyla geçti.`);
} finally {
  await browser.close();
}
