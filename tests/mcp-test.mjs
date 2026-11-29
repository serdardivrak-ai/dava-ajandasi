#!/usr/bin/env node
/**
 * Adım Y3 MCP Sunucusu, Katmanlı Okuma, motor_kopru Ön Hesabı ve Bot Beyaz Liste Testleri.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handleJsonRpc, handleToolCall } from '../mcp/ajanda_mcp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ajanda-mcp-test-'));
try {
  // Sentetik yedek + not + arşiv + bot-durum hazırla (tamamı uydurma veri)
  const ck = 'örnek 1. asliye hukuk mahkemesi|2025/142';
  const ckArsiv = 'örnek 2. iş mahkemesi|2026/77';
  const ckAcikSure = 'örnek 3. asliye hukuk mahkemesi|2026/88';
  fs.writeFileSync(path.join(tmpDir, 'dava-ajandasi-yedek.json'), JSON.stringify({
    v: 1,
    schemaVersion: 5,
    clients: {
      cl_1: {
        id: 'cl_1', kod: 'M001', mkod: 'M001', ad: 'Örnek Müvekkil Ltd.',
        telefonlar: ['0555 000 00 02'], epostalar: ['info@example.test'], notMd: '',
        tur: 'Tüzel kişi', tckn: '', vkn: '10000000001',
        vergiDairesi: 'Örnek Vergi Dairesi', vekaletnameler: 'Örnek vekâletname',
        kimlikDurumu: 'Doğrulandı', kimlikKaynakDosyasi: 'ornek-kimlik.tsv',
      },
      cl_arsiv: {
        id: 'cl_arsiv', kod: 'M002', mkod: 'M002', ad: 'Örnek Arşiv Müvekkil',
        archived: true, notMd: '', tur: 'Gerçek kişi', tckn: '20000000002', vkn: '',
        kimlikDurumu: 'Doğrulanmadı', kimlikKaynakDosyasi: 'ornek-kimlik.tsv',
      },
    },
    cases: {
      [ck]: {
        court: 'Örnek 1. Asliye Hukuk Mahkemesi',
        no: '2025/142',
        code: 'M001-D001',
        takip: 'aktif',
        uyapDurumu: 'Açık',
        aktif: true,
        durumKaynak: 'davaKarti',
        parties: [{ ad: 'Örnek Müvekkil Ltd.', rol: 'davacı', muvekkil: true }],
      },
      [ckArsiv]: {
        court: 'Örnek 2. İş Mahkemesi',
        no: '2026/77',
        code: 'M002-D001',
        takip: 'sonuçlandı',
        uyapDurumu: 'Karara Çıkmış',
        aktif: false,
        durumKaynak: 'davaKarti',
        parties: [{ ad: 'Örnek Arşiv Müvekkil', rol: 'davacı', muvekkil: true }],
      },
      [ckAcikSure]: {
        court: 'Örnek 3. Asliye Hukuk Mahkemesi',
        no: '2026/88',
        code: 'M001-D002',
        takip: 'istinaf',
        uyapDurumu: 'Kapalı',
        parties: [{ ad: 'Örnek Müvekkil Ltd.', rol: 'davacı', muvekkil: true }],
      },
    },
    items: [
      { id: 's1', type: 'sure', date: '2026-05-12', title: 'Bilirkişi itirazı', court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2025/142', caseKey: ck, done: false },
    ],
    notes: [
      { id: 'not_1', baslik: 'Ara Karar Notu', tarih: '2026-05-10', caseKey: ck, esasNo: '2025/142', muvekkil: 'Örnek Müvekkil Ltd.', etiketler: ['ara-karar'], icerikMd: '# Detay\n- [ ] Tanık bildir\nTam evrak içeriği burada.' },
      { id: 'not_arsiv', baslik: 'Arşiv Notu', tarih: '2026-01-02', caseKey: ckArsiv, esasNo: '2026/77', muvekkil: 'Örnek Arşiv Müvekkil', archived: true, icerikMd: 'Arşiv evrak metni dışarı sızmamalı.' },
    ],
  }));
  // Arşiv durumlu dosyada açık süre: F kuralına göre aktif katmana alınmalı.
  fs.writeFileSync(path.join(tmpDir, 'otomatik-sureler.json'), JSON.stringify({
    surum: 1,
    kayitlar: [
      { id: 'OTO-G-1', mahkeme: 'Örnek 3. Asliye Hukuk Mahkemesi', esasNo: '2026/88', sonGun: '2027-01-05', durum: 'hesaplandi', tarih: '' },
    ],
  }));
  fs.writeFileSync(path.join(tmpDir, 'bot-durum.json'), JSON.stringify({
    surum: 1,
    botlar: { ajanda_botu: { durum: 'bekliyor', duraklatildi: false } },
  }));

  // Python indeksleyiciyi çalıştırarak tek merkezî indeks + günlük iş listesi üret
  const pyRes = spawnSync('python3', [path.join(REPO_ROOT, 'bot', 'indeks_olustur.py'), '--veri-klasoru', tmpDir, '--tarih', '2026-05-10'], { encoding: 'utf8' });
  assert.equal(pyRes.status, 0, `indeks_olustur.py hatası: ${pyRes.stderr}`);

  console.log('Adım Y3 MCP & Katmanlı Okuma Testleri:');

  test('JSON-RPC initialize ve tools/list geçerli MCP yanıtı döner', () => {
    const init = handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, tmpDir);
    assert.equal(init.result.serverInfo.name, 'dava-ajandasi-mcp');
    const list = handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, tmpDir);
    assert.ok(list.result.tools.length >= 14);
    assert.ok(list.result.tools.some((t) => t.name === 'arsiv_ara'));
    const kimlikAraci = list.result.tools.find((t) => t.name === 'muvekkil_kimlik');
    assert.ok(kimlikAraci);
    assert.ok(!JSON.stringify(list.result.tools).includes('tamGoster'), 'tamGoster araç listesinde olmamalı');
    assert.deepEqual(Object.keys(kimlikAraci.inputSchema.properties).sort(), ['ad', 'mkod']);
  });

  test('Katman 1 (ajanda_ozet, gunluk_is_listesi, muvekkil_ozet) merkezî indeksten okur', () => {
    const ozet = handleToolCall('ajanda_ozet', {}, tmpDir);
    assert.equal(ozet.katman, 1);
    assert.equal(ozet.kaynak, 'merkezi-indeks');
    assert.equal(ozet.sayilar.dava, 2, 'Arşivdeki dosya özet sayısına girmemeli');

    const liste = handleToolCall('gunluk_is_listesi', {}, tmpDir);
    assert.equal(liste.kaynak, 'hazir-liste');
    assert.equal(liste.sayilar.tamamlanmamisIsler, 1);

    const muv = handleToolCall('muvekkil_ozet', { sorgu: 'Örnek' }, tmpDir);
    assert.equal(muv.toplam, 1);
    assert.equal(muv.muvekkiller[0].kod, 'M001');
    assert.equal(muv.muvekkiller[0].dosyaSayisi, 2);
  });

  test('Katman 2 (dava_detay) ve Katman 3 (evrak_veya_not_oku) kademeli okuma sağlar', () => {
    const d2 = handleToolCall('dava_detay', { esasNo: '2025/142' }, tmpDir);
    assert.equal(d2.katman, 2);
    assert.equal(d2.notOzetleri.length, 1);
    assert.equal(d2.notOzetleri[0].icerikMd, undefined, 'Katman 2 tam metin dökmemeli');

    const d3 = handleToolCall('evrak_veya_not_oku', { noteId: 'not_1' }, tmpDir);
    assert.equal(d3.katman, 3);
    assert.ok(d3.icerikMd.includes('Tam evrak içeriği burada.'));
  });

  test('evrak_veya_not_oku klasördeki evrak-*.md ve evrak-*.txt dosyalarını okur (YZ aktarımı)', () => {
    fs.writeFileSync(path.join(tmpDir, 'evrak-ornek.md'), '---\ncaseKey: ornek-1-asliye-hukuk|2025/142\n---\nÖrnek evrak metni.');
    fs.writeFileSync(path.join(tmpDir, 'evrak-ornek.txt'), 'Örnek düz metin evrak.');
    const md = handleToolCall('evrak_veya_not_oku', { dosyaAdi: 'evrak-ornek.md' }, tmpDir);
    assert.equal(md.katman, 3);
    assert.ok(md.icerik.includes('Örnek evrak metni.'));
    const txt = handleToolCall('evrak_veya_not_oku', { dosyaAdi: 'evrak-ornek.txt' }, tmpDir);
    assert.equal(txt.katman, 3);
    assert.ok(txt.icerik.includes('Örnek düz metin evrak.'));
    const dis = handleToolCall('evrak_veya_not_oku', { dosyaAdi: '../evrak-ornek.md' }, tmpDir);
    assert.ok(dis.icerik.includes('Örnek evrak metni.'), 'klasör dışı yol basename ile klasör içine indirgenmeli');
  });

  test('komut_gonder(sure_ekle) motor_kopru.mjs ile adli tatil ön hesabı yapar ve komut-*.json yazar', () => {
    const out = handleToolCall('komut_gonder', {
      islem: 'sure_ekle',
      veri: {
        mahkeme: 'Örnek 1. Asliye Hukuk Mahkemesi',
        esasNo: '2025/142',
        baslik: 'İstinaf',
        baslangic: '2026-07-10',
        miktar: 2,
        birim: 'hafta',
      },
    }, tmpDir);
    assert.equal(out.ok, true);
    assert.equal(out.onHesap.end, '2026-09-07');
    assert.ok(fs.existsSync(path.join(tmpDir, out.dosyaAdi)));
  });

  test('bot_kontrol beyaz listeyi zorlar (geçerli kabul, geçersiz red)', () => {
    const ok = handleToolCall('bot_kontrol', { bot: 'ajanda_botu', eylem: 'simdi_calistir' }, tmpDir);
    assert.equal(ok.ok, true);
    assert.ok(fs.existsSync(path.join(tmpDir, ok.dosyaAdi)));

    const badBot = handleToolCall('bot_kontrol', { bot: 'rm -rf /', eylem: 'simdi_calistir' }, tmpDir);
    assert.ok(badBot.hata);
    const badAct = handleToolCall('bot_kontrol', { bot: 'ajanda_botu', eylem: 'sil' }, tmpDir);
    assert.ok(badAct.hata);
  });

  test('Arşiv kaydı varsayılan araçlarda görünmez; arsiv_ara ile Arşiv etiketli gelir', () => {
    const arama = handleToolCall('ajanda_ara', { sorgu: '2026/77' }, tmpDir);
    assert.equal(arama.davalar.length, 0);
    assert.equal(arama.muvekkiller.length, 0);
    assert.equal(arama.notlar.length, 0);

    const ozet = handleToolCall('muvekkil_ozet', {}, tmpDir);
    assert.equal(ozet.toplam, 1);
    assert.ok(!JSON.stringify(ozet).includes('Örnek Arşiv Müvekkil'));

    const detay = handleToolCall('dava_detay', { esasNo: '2026/77' }, tmpDir);
    assert.ok(detay.hata, 'Arşiv dosyası varsayılan dava_detay ile açılmamalı');

    const arsiv = handleToolCall('arsiv_ara', { sorgu: '2026/77' }, tmpDir);
    assert.equal(arsiv.kaynak, 'arsiv-bolumu');
    assert.equal(arsiv.davalar.length, 1);
    assert.equal(arsiv.davalar[0].etiket, 'Arşiv');
    assert.equal(arsiv.davalar[0].esasNo, '2026/77');

    const arsivAd = handleToolCall('arsiv_ara', { sorgu: 'Örnek Arşiv' }, tmpDir);
    assert.equal(arsivAd.muvekkiller.length, 1);
    assert.equal(arsivAd.muvekkiller[0].etiket, 'Arşiv');

    const arsivMah = handleToolCall('arsiv_ara', { sorgu: 'Örnek 2. İş' }, tmpDir);
    assert.equal(arsivMah.davalar.length, 1);

    assert.ok(!fs.readdirSync(tmpDir).some((ad) => ad.endsWith('-indeks-arsiv.json')), 'Ayrı arşiv dosyası oluşmamalı');
    const tekIndeks = JSON.parse(fs.readFileSync(path.join(tmpDir, 'ajanda-indeks.json'), 'utf8'));
    assert.ok(tekIndeks.arsiv, 'Arşiv aynı indeks dosyasında bölüm olmalı');
    const arsivDava = tekIndeks.arsiv.davalar.find((d) => d.esasNo === '2026/77');
    assert.equal(arsivDava.aktif, false);
    assert.equal(arsivDava.durumKaynak, 'davaKarti');
    const arsivKimlik = tekIndeks.arsiv.muvekkiller.find((m) => m.mkod === 'M002')._kimlik;
    assert.equal(arsivKimlik.tckn, '*******0002');
    assert.ok(!JSON.stringify(tekIndeks).includes('20000000002'), 'Tam TCKN indekse yazılmamalı');
  });

  test('Arşiv durumlu dosyada açık süre F kuralıyla aktif katmana alınır', () => {
    const arama = handleToolCall('ajanda_ara', { sorgu: '2026/88' }, tmpDir);
    assert.equal(arama.davalar.length, 1);

    const arsiv = handleToolCall('arsiv_ara', { sorgu: '2026/88' }, tmpDir);
    assert.equal(arsiv.davalar.length, 0);

    const aktifIndeks = JSON.parse(fs.readFileSync(path.join(tmpDir, 'ajanda-indeks.json'), 'utf8'));
    const dava = aktifIndeks.davalar.find((d) => d.esasNo === '2026/88');
    assert.equal(dava.aktif, true);
    assert.equal(dava.durumKaynak, 'acikIs');
  });

  test('muvekkil_kimlik her zaman maskeli döner; tamGoster verilse bile tam numara sızmaz', () => {
    const maskeli = handleToolCall('muvekkil_kimlik', { ad: 'Örnek Müvekkil Ltd.' }, tmpDir);
    assert.equal(maskeli.tckn, '');
    assert.equal(maskeli.vkn, '*******0001');
    assert.ok(!JSON.stringify(maskeli).includes('10000000001'));
    assert.equal(maskeli.kimlik_durumu, 'Doğrulandı');
    assert.equal(maskeli.kaynakDosya, 'ornek-kimlik.tsv');
    assert.equal(maskeli.uyari, 'Tam numara yalnız bilgisayarda: node mcp/ajanda_cli.mjs kimlik "<ad>" --tam');

    const zorla = handleToolCall('muvekkil_kimlik', { ad: 'Örnek Müvekkil Ltd.', tamGoster: true }, tmpDir);
    assert.deepEqual(zorla, maskeli, 'tamGoster parametresi yok sayılmalı');

    const arsivKimlik = handleToolCall('muvekkil_kimlik', { mkod: 'M002' }, tmpDir);
    assert.equal(arsivKimlik.ad, 'Örnek Arşiv Müvekkil');
    assert.equal(arsivKimlik.kaynak, 'arsiv-bolumu');
    assert.equal(arsivKimlik.tckn, '*******0002');
    assert.equal(arsivKimlik.kimlik_durumu, 'Doğrulanmadı');
    assert.ok(!JSON.stringify(arsivKimlik).includes('20000000002'));

    const yok = handleToolCall('muvekkil_kimlik', {}, tmpDir);
    assert.ok(yok.hata);
  });

  test('CLI arsiv ve kimlik komutları; --tam yalnız stdout, dosyada değişiklik yok', () => {
    const env = { ...process.env, AJANDA_VERI_KLASORU: tmpDir };
    const cli = (args) => spawnSync(process.execPath, [path.join(REPO_ROOT, 'mcp', 'ajanda_cli.mjs'), ...args], { encoding: 'utf8', env });
    const arsiv = cli(['arsiv', '2026/77']);
    assert.equal(arsiv.status, 0, arsiv.stderr);
    assert.equal(JSON.parse(arsiv.stdout).davalar.length, 1);

    const maskeli = cli(['kimlik', '--mkod', 'M002']);
    assert.equal(maskeli.status, 0, maskeli.stderr);
    assert.equal(JSON.parse(maskeli.stdout).tckn, '*******0002');

    const dosyaDurumu = () => {
      const out = {};
      for (const ad of fs.readdirSync(tmpDir).sort()) {
        const st = fs.statSync(path.join(tmpDir, ad));
        out[ad] = `${st.size}:${st.mtimeMs}`;
      }
      return out;
    };
    const once = dosyaDurumu();
    const tam = cli(['kimlik', '--mkod', 'M002', '--tam']);
    assert.equal(tam.status, 0, tam.stderr);
    const sonuc = JSON.parse(tam.stdout);
    assert.equal(sonuc.tckn, '20000000002');
    assert.equal(sonuc.kaynak, 'dava-ajandasi-yedek.json');
    assert.equal(sonuc.katman, undefined, '--tam MCP aracından geçmemeli');
    assert.ok(sonuc.not.includes('dosyaya veya günlüğe yazılmaz'));
    assert.deepEqual(dosyaDurumu(), once, '--tam veri klasöründe dosya oluşturmamalı/değiştirmemeli');
  });

  console.log(`\nToplam ${passed} MCP testi başarıyla geçti.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
