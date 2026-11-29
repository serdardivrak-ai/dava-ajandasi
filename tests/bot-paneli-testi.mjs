#!/usr/bin/env node
/**
 * Botlar & YZ paneli kabul testi (Playwright, eklenti taklidi).
 * Klasör bağlantısı, gözetmen durumu, istek geri bildirimi, zaman aşımı,
 * eski istek temizliği ve YZ günlüğü geri alma akışı sentetik veriyle sınanır.
 * Gerçek müvekkil verisi kullanılmaz.
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.resolve(__dirname, '..', 'index.html');
const AY = new Date('2026-11-29T12:00:00.000Z');

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('  ✓ ' + name); }

const browser = await chromium.launch();

async function yeniSayfa(opts = {}) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  if (opts.time) await page.clock.install({ time: opts.time });
  await page.goto('file://' + INDEX);
  await page.waitForFunction(() => window.__ajanda && window.__ajanda.S);
  return { ctx, page, errors };
}

async function mockKur(page, cfg = {}) {
  await page.evaluate(cfg => {
    const files = new Map();
    if (cfg.durum !== null) files.set('bot-durum.json', cfg.durum);
    const writes = [], deletes = [];
    window.__botMock = {
      files, writes, deletes,
      setDurum(content) { files.set('bot-durum.json', content); }
    };
    window.Capacitor = {
      Plugins: {
        DocumentFolder: {
          async readFile({ fileName }) {
            return files.has(fileName) ? { found: true, content: files.get(fileName) } : { found: false };
          },
          async writeFile(args) {
            if (cfg.writeError) throw new Error(cfg.writeError);
            writes.push(args);
            return { ok: true };
          },
          async listFiles() { return { files: (cfg.files || []).map(name => ({ name })) }; },
          async deleteFile(args) { deletes.push(args); return { ok: true }; }
        },
        App: { addListener() { return { remove() {} }; } }
      }
    };
    window.__ajanda.S.settings.folderUri = cfg.bagli === false ? '' : 'content://mock/ajanda-verisi';
  }, cfg);
}

function tazeDurum(opts = {}) {
  return JSON.stringify({
    surum: 1,
    guncelleme: opts.guncelleme || new Date().toISOString(),
    botlar: {
      ajanda_botu: { durum: opts.durum || 'beklemede', sonCalisma: opts.sonCalisma || null, ...(opts.bot || {}) },
      ses_notu_botu: { durum: 'beklemede', sonCalisma: null }
    },
    sonIstekSonuclari: opts.sonuclar || []
  });
}

async function gosterBotlar(page) {
  await page.evaluate(async () => {
    window.__ajanda.setView('botlar');
    await window.__ajanda.syncBotStatusFromFolder();
    window.__ajanda.renderBotlar();
  });
}

async function toastTemizle(page) {
  await page.evaluate(() => {
    const t = document.querySelector('#toast');
    if (t) { t.textContent = ''; t.classList.remove('show'); }
  });
}

async function toastBekle(page) {
  await page.waitForFunction(() => {
    const t = document.querySelector('#toast');
    return Boolean(t && t.classList.contains('show') && t.textContent.trim());
  });
}

try {
  await test('1 — klasör bağlı değil: tüm eylemler pasif, yönlendirme var, ham kod yok', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { bagli: false, durum: tazeDurum() });
    await gosterBotlar(page);
    const buttons = page.locator('#botStatusList button[data-bot]');
    assert.equal(await buttons.count(), 4);
    for (let i = 0; i < await buttons.count(); i++) {
      assert.equal(await buttons.nth(i).isDisabled(), true);
    }
    const kart = await page.locator('#botStatusList').innerText();
    assert.match(kart, /Ajanda verisi klasörü bağlı değil\./);
    const git = page.locator('[data-bot-veri-git]').first();
    assert.equal(await git.count(), 1);
    await git.click();
    assert.equal(await page.evaluate(() => document.querySelector('section.on').id), 'veri');
    const govde = await page.locator('body').innerText();
    assert.ok(!govde.includes('no-folder'));
    await ctx.close();
  });

  await test('2 — dosya yok: eylemler etkin, "hiç çalışmamış" uyarısı ve istek yazılır', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: null });
    await gosterBotlar(page);
    await toastTemizle(page);
    const buttons = page.locator('#botStatusList button[data-bot]');
    for (let i = 0; i < await buttons.count(); i++) assert.equal(await buttons.nth(i).isEnabled(), true);
    assert.match(await page.locator('#botStatusList').innerText(), /PC gözetmeni hiç çalışmamış/);
    assert.match(await page.locator('#botStatusMeta').innerText(), /Kurulum gerekli/);
    await buttons.first().click();
    await toastBekle(page);
    assert.match(await page.locator('#toast').textContent(), /İstek PC'ye bırakıldı.*Not: Gözetmen durumu yok/);
    assert.equal(await page.evaluate(() => window.__botMock.writes.length), 1);
    await ctx.close();
  });

  await test('3 — 61 dk eski durum: eylemler etkin, "yanıt vermiyor" uyarısı', async () => {
    const { ctx, page } = await yeniSayfa();
    const eski = new Date(Date.now() - 61 * 60 * 1000).toISOString();
    await mockKur(page, { durum: tazeDurum({ guncelleme: eski }) });
    await gosterBotlar(page);
    const buttons = page.locator('#botStatusList button[data-bot]');
    for (let i = 0; i < await buttons.count(); i++) assert.equal(await buttons.nth(i).isEnabled(), true);
    assert.match(await page.locator('#botStatusList').innerText(), /yanıt vermiyor \(ADA-HUKUK kapalı olabilir\)/);
    assert.match(await page.locator('#botStatusMeta').innerText(), /PC yanıt vermiyor/);
    await ctx.close();
  });

  await test('4 — taze durum: Duraklat/Devam Et doğru görünür', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum() });
    await gosterBotlar(page);
    let kart = page.locator('[data-bot-kart="ajanda_botu"]');
    assert.equal(await kart.locator('[data-eylem="simdi_calistir"]').isEnabled(), true);
    assert.equal(await kart.locator('[data-eylem="duraklat"]').count(), 1);
    assert.equal(await kart.locator('[data-eylem="devam_et"]').count(), 0);

    await page.evaluate(async () => {
      window.__botMock.setDurum(JSON.stringify({
        surum: 1, guncelleme: new Date().toISOString(),
        botlar: { ajanda_botu: { durum: 'duraklatildi', duraklatildi: true } }, sonIstekSonuclari: []
      }));
      await window.__ajanda.syncBotStatusFromFolder();
      window.__ajanda.renderBotlar();
    });
    kart = page.locator('[data-bot-kart="ajanda_botu"]');
    assert.equal(await kart.locator('[data-eylem="devam_et"]').count(), 1);
    assert.equal(await kart.locator('[data-eylem="duraklat"]').count(), 0);
    assert.match(await kart.innerText(), /Duraklatıldı/);
    await ctx.close();
  });

  await test('5 — Şimdi çalıştır: tek dosya, tek şema, 🕓 rozeti, kalıcı bekleyen', async () => {
    const { ctx, page } = await yeniSayfa();
    const durum = tazeDurum();
    await mockKur(page, { durum });
    await gosterBotlar(page);
    await toastTemizle(page);
    await page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').click();
    await toastBekle(page);

    const bilgi = await page.evaluate(() => {
      const bekleyen = JSON.parse(localStorage.getItem('davaAjandasi.botBekleyen') || '[]');
      const fileName = window.__botMock.writes[0].fileName;
      return {
        writeCount: window.__botMock.writes.length,
        fileName,
        payload: JSON.parse(window.__botMock.writes[0].content),
        bekleyen,
        toast: document.querySelector('#toast').textContent,
        kart: document.querySelector('[data-bot-kart="ajanda_botu"]').textContent
      };
    });
    assert.equal(bilgi.writeCount, 1);
    assert.match(bilgi.fileName, /^bot-istek-\d{14}-istek_[a-z0-9]+\.json$/);
    assert.deepEqual(Object.keys(bilgi.payload).sort(), ['bot', 'eylem', 'id', 'kaynak', 'olusturma', 'surum']);
    assert.equal(bilgi.payload.surum, 1);
    assert.equal(bilgi.payload.kaynak, 'mobil-uygulama');
    assert.equal(bilgi.payload.eylem, 'simdi_calistir');
    assert.ok(!isNaN(Date.parse(bilgi.payload.olusturma)));
    assert.equal(bilgi.bekleyen.length, 1);
    assert.equal(bilgi.bekleyen[0].eylem, 'simdi_calistir');
    assert.match(bilgi.toast, /İstek PC'ye bırakıldı\. PC 5 dk içinde alacak\./);
    assert.match(bilgi.kart, /🕓 İstek bekliyor/);

    const btn = page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]');
    assert.equal(await btn.isDisabled(), true);
    await page.evaluate(() => document.querySelector('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').click());
    assert.equal(await page.evaluate(() => window.__botMock.writes.length), 1);

    await page.reload();
    await page.waitForFunction(() => window.__ajanda && window.__ajanda.S);
    await mockKur(page, { durum });
    await gosterBotlar(page);
    assert.match(await page.locator('[data-bot-kart="ajanda_botu"]').innerText(), /🕓 İstek bekliyor/);
    await ctx.close();
  });

  await test('6 — 60 sn zamanlayıcı sonucu okur (başarılı ve hatalı)', async () => {
    for (const senaryo of [
      { ok: true, mesaj: '60 kayıt', beklenen: 'Tamamlandı: 60 kayıt' },
      { ok: false, mesaj: 'Bağlantı koptu', beklenen: 'Hata: Bağlantı koptu' }
    ]) {
      const { ctx, page } = await yeniSayfa({ time: AY });
      await mockKur(page, { durum: tazeDurum({ guncelleme: AY.toISOString() }) });
      await gosterBotlar(page);
      await toastTemizle(page);
      await page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').click();
      await page.clock.runFor(1);
      const id = await page.evaluate(() => JSON.parse(window.__botMock.writes[0].content).id);
      await page.evaluate(({ id, ok, mesaj }) => {
        window.__botMock.setDurum(JSON.stringify({
          surum: 1, guncelleme: new Date().toISOString(),
          botlar: { ajanda_botu: { durum: 'beklemede' } },
          sonIstekSonuclari: [{ id, bot: 'ajanda_botu', eylem: 'simdi_calistir', ok, mesaj }]
        }));
      }, { id, ok: senaryo.ok, mesaj: senaryo.mesaj });
      await page.clock.fastForward(60 * 1000);
      assert.match(await page.locator('#toast').textContent(), new RegExp(senaryo.beklenen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(await page.locator('[data-bot-kart="ajanda_botu"]').innerText(), new RegExp(senaryo.beklenen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('davaAjandasi.botBekleyen') || '[]')), []);
      await ctx.close();
    }
  });

  await test('7 — 16 dk sonuç yok: zaman aşımı yazısı, düğme tekrar etkin', async () => {
    const { ctx, page } = await yeniSayfa({ time: AY });
    await mockKur(page, { durum: tazeDurum({ guncelleme: AY.toISOString() }) });
    await gosterBotlar(page);
    await page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').click();
    await page.clock.runFor(1);
    await page.clock.fastForward(16 * 60 * 1000);
    const kart = page.locator('[data-bot-kart="ajanda_botu"]');
    assert.match(await kart.innerText(), /15 dk geçti, PC isteği almadı\. PC açık mı\?/);
    assert.equal(await kart.locator('[data-eylem="simdi_calistir"]').isEnabled(), true);
    await ctx.close();
  });

  await test('8 — writeFile izin hatası: yakalanır, düğme geri gelir, pageerror yok', async () => {
    const { ctx, page, errors } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum(), writeError: 'permission denied' });
    await gosterBotlar(page);
    await toastTemizle(page);
    await page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').click();
    await toastBekle(page);
    assert.match(await page.locator('#toast').textContent(), /İstek bırakılamadı/);
    assert.match(await page.locator('[data-bot-kart="ajanda_botu"]').innerText(), /İstek bırakılamadı/);
    assert.equal(await page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').isEnabled(), true);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  await test('9 — İsteği iptal et: doğru dosya silinir, rozet kalkar', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum() });
    await gosterBotlar(page);
    await toastTemizle(page);
    await page.locator('[data-bot-kart="ajanda_botu"] [data-eylem="simdi_calistir"]').click();
    await toastBekle(page);
    const dosya = await page.evaluate(() => window.__botMock.writes[0].fileName);
    await page.locator('[data-bot-iptal]').first().click();
    await page.waitForFunction(() => window.__botMock.deletes.length === 1);
    const silinen = await page.evaluate(() => window.__botMock.deletes[0]);
    assert.equal(silinen.fileName, dosya);
    assert.ok(!(await page.locator('[data-bot-kart="ajanda_botu"]').innerText()).includes('🕓'));
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('davaAjandasi.botBekleyen') || '[]')), []);
    await ctx.close();
  });

  await test('10 — PC\'den durumu oku: dört neden için doğru toast', async () => {
    const beklenenler = [
      { cfg: { bagli: false, durum: tazeDurum() }, metin: 'Ajanda verisi klasörü bağlı değil. Veri sekmesinden bağlayın.' },
      { cfg: { durum: null }, metin: 'PC gözetmeni bu klasöre hiç durum yazmamış. Bilgisayarda Bot Gözetmeni görevi kurulu değil.' },
      { cfg: { durum: '{bozuk' }, metin: 'Durum dosyası bozuk, PC bir sonraki turda yeniden yazacak.' },
      { cfg: { durum: tazeDurum() }, regex: /^Durum okundu: son PC güncellemesi \d{2}:\d{2}$/ }
    ];
    for (const s of beklenenler) {
      const { ctx, page } = await yeniSayfa();
      await mockKur(page, s.cfg);
      await page.evaluate(() => window.__ajanda.setView('botlar'));
      await toastTemizle(page);
      const btn = page.locator('#botRefreshBtn');
      await btn.click();
      await toastBekle(page);
      const msg = await page.locator('#toast').textContent();
      if (s.metin) assert.equal(msg, s.metin);
      else assert.match(msg, s.regex);
      assert.equal(await btn.isEnabled(), true);
      assert.equal(await btn.textContent(), "PC'den durumu oku");
      await ctx.close();
    }
  });

  await test('11 — eski istekler: yalnız bot-istek-*.json silinir', async () => {
    const files = [
      'bot-istek-20261129090000-istek_a.json',
      'bot-istek-20261129091000-istek_b.json',
      'bot-istek-20261129092000-istek_c.json',
      'otomatik-sureler.json'
    ];
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum(), files });
    await gosterBotlar(page);
    await page.waitForFunction(() => (document.querySelector('#botEskiIstekUyari')?.textContent || '').includes('3 eski istek'));
    await page.locator('[data-bot-eski-sil]').click();
    assert.match(await page.locator('#dlgBody').textContent(), /3 eski istek silinsin mi\?/);
    await page.locator('#cfYes').click();
    await page.waitForFunction(() => window.__botMock.deletes.length === 3);
    const silinen = await page.evaluate(() => window.__botMock.deletes.map(d => d.fileName));
    assert.deepEqual(silinen.sort(), files.slice(0, 3).sort());
    assert.ok(!silinen.includes('otomatik-sureler.json'));
    await ctx.close();
  });

  await test('12 — YZ günlüğü: özet/tarih/kaynak, onaylı ve güvenli Geri Al', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum() });
    const komut = await page.evaluate(() => {
      const r = window.__ajanda.applyCommand({
        id: 'cmd-panel-testi', islem: 'not_ekle', kaynak: 'sesli-asistan',
        veri: { baslik: 'Örnek panel notu', icerikMd: 'Yalnızca sentetik içerik.' }
      });
      window.__ajanda.S.commandLog.unshift({
        id: 'cmd-gerialinabilir-degil', ts: new Date().toISOString(), islem: 'not_ekle',
        kaynak: 'mcp', ozet: 'Geri alınamaz kayıt', undoPayload: null, undone: false
      });
      window.__ajanda.setView('botlar');
      return r;
    });
    assert.equal(komut.ok, true);
    const gunluk = await page.locator('#yzCommandList').innerText();
    assert.match(gunluk, /Not eklendi: Örnek panel notu/);
    assert.match(gunluk, /Sesli asistan/);
    assert.match(gunluk, /\d{2}\.\d{2}\s+\d{2}:\d{2}/);
    assert.ok(!gunluk.includes('not_ekle'));
    const sabitSatir = page.locator('#yzCommandList .row').filter({ hasText: 'Geri alınamaz kayıt' });
    assert.equal(await sabitSatir.locator('[data-undo-cmd]').count(), 0);

    await toastTemizle(page);
    await page.locator('[data-undo-cmd="cmd-panel-testi"]').click();
    assert.match(await page.locator('#dlgBody').textContent(), /Şu işlem geri alınsın mı\? — Not eklendi: Örnek panel notu/);
    await page.locator('#cfYes').click();
    await toastBekle(page);
    assert.match(await page.locator('#toast').textContent(), /Geri alındı: Not eklendi: Örnek panel notu/);
    assert.equal(await page.evaluate(() => (window.__ajanda.S.notes || []).some(n => n && n.baslik === 'Örnek panel notu')), false);
    await ctx.close();
  });

  await test('13 — her bot eylem düğmesinin altında açıklama .note var', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum() });
    await gosterBotlar(page);
    const buttons = page.locator('#botStatusList button[data-bot]');
    assert.equal(await buttons.count(), 4);
    for (let i = 0; i < await buttons.count(); i++) {
      const ok = await buttons.nth(i).evaluate(el => {
        const n = el.nextElementSibling;
        return Boolean(n && n.classList.contains('note') && n.textContent.trim().length > 0);
      });
      assert.equal(ok, true);
    }
    assert.ok((await page.locator('#botRefreshNote').textContent()).trim().length > 0);
    assert.equal((await buttons.count()) + 1, 5);
    await ctx.close();
  });

  await test('14 — kurulum rehberi görünür ve YZ listesi filtrelenir', async () => {
    const { ctx, page } = await yeniSayfa();
    await mockKur(page, { durum: tazeDurum() });
    const yardim = await page.locator('#botSetupYardim').innerText();
    assert.match(yardim, /ADA-HUKUK-BOT-GOZETMENI-5DK/);
    assert.match(yardim, /bot-durum\.json/);
    assert.match(yardim, /bot-istek-\*\.json/);

    await page.evaluate(() => {
      window.__ajanda.applyCommand({
        id: 'cmd-filtro-1', islem: 'not_ekle', kaynak: 'sesli-asistan',
        veri: { baslik: 'Filtrelenebilir not', icerikMd: 'Yalnızca sentetik içerik.' }
      });
      window.__ajanda.S.commandLog.unshift({
        id: 'cmd-filtro-2', ts: new Date().toISOString(), islem: 'not_ekle',
        kaynak: 'mcp', ozet: 'Geri alınamaz filtre kaydı', undoPayload: null, undone: false
      });
      window.__ajanda.setView('botlar');
    });
    assert.match(await page.locator('#yzCommandMeta').innerText(), /2 komut · 1 geri alınabilir/);
    assert.match(await page.locator('#yzCommandList').innerText(), /Geri alınamaz filtre kaydı/);
    await page.locator('[data-cmd-filter="undo"]').click();
    const filtreli = await page.locator('#yzCommandList').innerText();
    assert.match(filtreli, /Filtrelenebilir not/);
    assert.ok(!filtreli.includes('Geri alınamaz filtre kaydı'));
    await ctx.close();
  });

  await test('15 — whitelist: bilinmeyen bot ve kaldırılan eylemler red', async () => {
    const { ctx, page } = await yeniSayfa();
    const r = await page.evaluate(async () => {
      const bad1 = await window.__ajanda.sendBotControl('bilinmeyen_bot', 'simdi_calistir');
      const bad2 = await window.__ajanda.sendBotControl('ajanda_botu', 'tam_tarama');
      const bad3 = await window.__ajanda.sendBotControl('taraf_gorevi', 'simdi_calistir');
      return { bad1, bad2, bad3, wl: window.__ajanda.BOT_WHITELIST };
    });
    assert.equal(r.bad1.ok, false);
    assert.equal(r.bad2.ok, false);
    assert.equal(r.bad3.ok, false);
    assert.deepEqual(Object.keys(r.wl).sort(), ['ajanda_botu', 'ses_notu_botu']);
    for (const k of Object.keys(r.wl)) assert.ok(!r.wl[k].eylemler.includes('tam_tarama'));
    await ctx.close();
  });

  console.log(`\nToplam ${passed} Bot paneli testi başarıyla geçti.`);
} finally {
  await browser.close();
}
