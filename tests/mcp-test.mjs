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
  // Sentetik yedek + not + bot-durum hazırla
  const ck = 'örnek 1. asliye hukuk mahkemesi|2025/142';
  fs.writeFileSync(path.join(tmpDir, 'dava-ajandasi-yedek.json'), JSON.stringify({
    v: 1,
    schemaVersion: 5,
    clients: {
      cl_1: { id: 'cl_1', ad: 'Örnek Müvekkil Ltd.', telefonlar: ['0555 000 00 02'], epostalar: ['info@example.test'], notMd: '' },
    },
    cases: {
      [ck]: {
        court: 'Örnek 1. Asliye Hukuk Mahkemesi',
        no: '2025/142',
        code: 'M001-D001',
        takip: 'aktif',
        parties: [{ ad: 'Örnek Müvekkil Ltd.', rol: 'davacı', muvekkil: true }],
      },
    },
    items: [
      { id: 's1', type: 'sure', date: '2026-05-12', title: 'Bilirkişi itirazı', court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2025/142', caseKey: ck, done: false },
    ],
    notes: [
      { id: 'not_1', baslik: 'Ara Karar Notu', tarih: '2026-05-10', caseKey: ck, esasNo: '2025/142', muvekkil: 'Örnek Müvekkil Ltd.', etiketler: ['ara-karar'], icerikMd: '# Detay\n- [ ] Tanık bildir\nTam evrak içeriği burada.' },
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
    assert.ok(list.result.tools.length >= 12);
  });

  test('Katman 1 (ajanda_ozet, gunluk_is_listesi, muvekkil_ozet) merkezî indeksten okur', () => {
    const ozet = handleToolCall('ajanda_ozet', {}, tmpDir);
    assert.equal(ozet.katman, 1);
    assert.equal(ozet.kaynak, 'merkezi-indeks');
    assert.equal(ozet.sayilar.dava, 1);

    const liste = handleToolCall('gunluk_is_listesi', {}, tmpDir);
    assert.equal(liste.kaynak, 'hazir-liste');
    assert.equal(liste.sayilar.tamamlanmamisIsler, 1);

    const muv = handleToolCall('muvekkil_ozet', { sorgu: 'Örnek' }, tmpDir);
    assert.equal(muv.toplam, 1);
    assert.equal(muv.muvekkiller[0].kod, 'M001');
    assert.equal(muv.muvekkiller[0].dosyaSayisi, 1);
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

  console.log(`\nToplam ${passed} MCP testi başarıyla geçti.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
