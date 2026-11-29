#!/usr/bin/env node
/**
 * Paket B (AJAN-2 İş 1) — Adım Y5 kabul testi (Playwright, eklenti taklidi).
 * `bot-durum.json` yoksa veya `guncelleme` 60 dk'dan eskiyse kırmızı uyarı.
 * İstek gönderilince "İstek gönderildi; PC alınca çalışacak" + kartta "Bekliyor".
 * Sonuç gelince "Tamamlandı / Hata: …". Tek şema + dosya adı (noktasız, yyyyMMddHHmmss).
 * Sentetik veri; gerçek müvekkil verisi yok.
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.resolve(__dirname, '..', 'index.html');

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('  ✓ ' + name); }

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('file://' + INDEX);
  await page.waitForFunction(() => window.__ajanda && window.__ajanda.S);

  await test('61 dk eski guncelleme → kırmızı PC gözetmeni uyarısı', async () => {
    const stale = new Date(Date.now() - 61 * 60 * 1000).toISOString();
    const content = JSON.stringify({ surum: 1, guncelleme: stale, botlar: {} });
    await page.evaluate(async (c) => {
      const folderFiles = new Map([['bot-durum.json', c]]);
      window.Capacitor = { Plugins: { DocumentFolder: {
        async readFile({ fileName }) { return folderFiles.has(fileName) ? { found: true, content: folderFiles.get(fileName) } : { found: false }; },
        async writeFile() { return { ok: true }; },
      }, App: { async addListener() {} } } };
      window.__ajanda.S.settings.folderUri = 'content://mock/folder';
      window.__ajanda.setView('botlar');
      await new Promise(r => setTimeout(r, 50));
    }, content);
    const txt = await page.locator('#botGozetmeniUyari').textContent();
    assert.match(txt, /PC gözetmeni çalışmıyor/);
    assert.match(txt, /ADA-HUKUK açık mı\?/);
    assert.equal(await page.locator('#botGozetmeniUyari').evaluate(el => el.style.display !== 'none'), true);
  });

  await test('bot-durum.json yoksa kırmızı uyarı', async () => {
    await page.evaluate(async () => {
      window.Capacitor = { Plugins: { DocumentFolder: {
        async readFile() { return { found: false }; },
        async writeFile() { return { ok: true }; },
      }, App: { async addListener() {} } } };
      window.__ajanda.S.settings.folderUri = 'content://mock/folder';
      window.__ajanda.setView('botlar');
      await new Promise(r => setTimeout(r, 50));
    });
    const txt = await page.locator('#botGozetmeniUyari').textContent();
    assert.match(txt, /PC gözetmeni çalışmıyor/);
  });

  await test('taz guncelleme → uyarı yok', async () => {
    await page.evaluate(async () => {
      const folderFiles = new Map([['bot-durum.json', JSON.stringify({ surum: 1, guncelleme: new Date().toISOString(), botlar: {} })]]);
      window.Capacitor = { Plugins: { DocumentFolder: {
        async readFile({ fileName }) { return folderFiles.has(fileName) ? { found: true, content: folderFiles.get(fileName) } : { found: false }; },
        async writeFile() { return { ok: true }; },
      }, App: { async addListener() {} } } };
      window.__ajanda.S.settings.folderUri = 'content://mock/folder';
      window.__ajanda.setView('botlar');
      await new Promise(r => setTimeout(r, 50));
    });
    const visible = await page.locator('#botGozetmeniUyari').evaluate(el => el.style.display !== 'none');
    assert.equal(visible, false);
  });

  await test('istek → "İstek gönderildi; PC alınca çalışacak" + kartta Bekliyor + tek şema + noktasız ad; sonuç → Tamamlandı', async () => {
    const result = await page.evaluate(async () => {
      const folderFiles = new Map();
      const written = new Map();
      folderFiles.set('bot-durum.json', JSON.stringify({ surum: 1, guncelleme: new Date().toISOString(), botlar: { ajanda_botu: { durum: 'beklemede' } }, sonIstekSonuclari: [] }));
      window.Capacitor = { Plugins: { DocumentFolder: {
        async readFile({ fileName }) { return folderFiles.has(fileName) ? { found: true, content: folderFiles.get(fileName) } : { found: false }; },
        async writeFile({ fileName, content }) { written.set(fileName, content); return { ok: true }; },
      }, App: { async addListener() {} } } };
      window.__ajanda.S.settings.folderUri = 'content://mock/folder';
      window.__ajanda.setView('botlar');
      await new Promise(r => setTimeout(r, 30));

      // gerçek kullanıcı yolu: düğmeye tıkla
      const btn = document.querySelector('#botStatusList [data-bot="ajanda_botu"][data-eylem="simdi_calistir"]');
      btn.click();
      await new Promise(r => setTimeout(r, 30));
      const listTextAfterSend = document.querySelector('#botStatusList').textContent;
      const toastText = document.querySelector('#toast').textContent;
      // gönderilen dosya adı + içerik
      const fileName = [...written.keys()].find(k => k.startsWith('bot-istek-'));
      const payload = JSON.parse(written.get(fileName));

      // gözetmen sonucu yazdı
      folderFiles.set('bot-durum.json', JSON.stringify({
        surum: 1, guncelleme: new Date().toISOString(), botlar: { ajanda_botu: { durum: 'beklemede' } },
        sonIstekSonuclari: [{ id: payload.id, bot: 'ajanda_botu', eylem: 'simdi_calistir', ok: true, mesaj: 'Tamamlandı.' }],
      }));
      const sync = await window.__ajanda.syncBotStatusFromFolder();
      const toastAfterResult = document.querySelector('#toast').textContent;

      return { sent: { ok: true }, fileName, payload, listTextAfterSend, toastText, toastAfterResult, syncOk: sync.ok };
    });

    assert.equal(result.sent.ok, true);
    assert.match(result.fileName, /^bot-istek-\d{14}-istek_[A-Za-z0-9]+\.json$/);
    assert.ok(!result.fileName.includes('..'));
    assert.deepEqual(Object.keys(result.payload).sort(), ['bot', 'eylem', 'id', 'kaynak', 'olusturma', 'surum']);
    assert.equal(result.payload.surum, 1);
    assert.equal(result.payload.bot, 'ajanda_botu');
    assert.equal(result.payload.kaynak, 'mobil-uygulama');
    assert.equal(result.payload.eylem, 'simdi_calistir');
    assert.ok(!isNaN(Date.parse(result.payload.olusturma)));
    assert.match(result.toastText, /İstek gönderildi; PC alınca çalışacak/);
    assert.match(result.listTextAfterSend, /Bekliyor/);
    assert.match(result.toastAfterResult, /Tamamlandı/);
  });

  await test('whitelist: bilinmeyen bot + kaldırılan taraf_gorevi/tam_tarama red', async () => {
    const r = await page.evaluate(async () => {
      const bad1 = await window.__ajanda.sendBotControl('bilinmeyen_bot', 'simdi_calistir');
      const bad2 = await window.__ajanda.sendBotControl('ajanda_botu', 'tam_tarama');
      const bad3 = await window.__ajanda.sendBotControl('taraf_gorevi', 'simdi_calistir');
      const wl = window.__ajanda.BOT_WHITELIST;
      return { bad1, bad2, bad3, wlKeys: Object.keys(wl), wl };
    });
    assert.equal(r.bad1.ok, false);
    assert.equal(r.bad2.ok, false);
    assert.equal(r.bad3.ok, false);
    assert.deepEqual(r.wlKeys.sort(), ['ajanda_botu', 'ses_notu_botu']);
    for (const k of r.wlKeys) assert.ok(!r.wl[k].eylemler.includes('tam_tarama'));
  });

  console.log(`\nToplam ${passed} Paket B Playwright testi başarıyla geçti.`);
} finally {
  await browser.close();
}
