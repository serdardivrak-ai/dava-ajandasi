#!/usr/bin/env node
/**
 * Dava Ajandası — Yerel MCP Sunucusu (stdio JSON-RPC 2.0, sıfır harici bağımlılık).
 *
 * Özellikler:
 * - Tek merkezî indeks (`ajanda-indeks.json`) ve hazır günlük iş listesi (`gunluk-is-listesi.json`) okur.
 * - Katmanlı okuma: Katman 1 (kısa özet) -> Katman 2 (dava/müvekkil kartı) -> Katman 3 (tam `.md` / evrak).
 * - Yazma araçları atomik `komut-<ts>-<id>.json` kuyruğu yazar; `sure_ekle` için `bot/motor_kopru.mjs` ile ön hesap yapar.
 * - `bot_kontrol` yalnızca beyaz listeli bot ve eylemlere izin verir (`bot-istek-<ts>-<id>.json`).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const MOTOR_KOPRU = path.join(REPO_ROOT, 'bot', 'motor_kopru.mjs');
const ARSIV_INDEKS_DOSYASI = 'ajanda-indeks-arsiv.json';
const ARSIV_DURUM_ONCEK = ['karara çıkmış', 'kapalı', 'arşivde'];

// Paket B tek şema + gerçek karşılığı olan botlar/eylemler.
// `taraf_gorevi` (bot yok) ve `tam_tarama` (gerçek karşılık yok) kaldırıldı.
const ALLOWED_BOTS = new Set(['ajanda_botu', 'ses_notu_botu']);
const ALLOWED_BOT_ACTIONS = new Set(['simdi_calistir', 'duraklat', 'devam_et']);

function normTr(s) {
  return String(s ?? '').normalize('NFC').toLocaleLowerCase('tr').replace(/\s+/g, ' ').trim();
}

function arsivDurumuMu(caseData) {
  const durum = normTr(caseData?.uyapDurumu || caseData?.uyapStatus || caseData?.takip || '');
  return ARSIV_DURUM_ONCEK.some((oncek) => durum.startsWith(normTr(oncek)));
}

function caseAktifMi(caseData, items) {
  if (caseData && caseData.aktif !== undefined && caseData.aktif !== null) {
    if (typeof caseData.aktif === 'boolean') return caseData.aktif;
    return ['true', '1', 'aktif', 'evet'].includes(normTr(caseData.aktif));
  }
  if (!arsivDurumuMu(caseData)) return true;
  const today = todayStr();
  return (items || []).some((it) => {
    if (!it || it.done || it.archived) return false;
    const tarih = String(it.date || it.sonGun || '').slice(0, 10);
    if (!tarih || tarih < today) return false;
    if (it.type === 'sure') return true;
    return ['durusma', 'on_inceleme', 'kesif'].includes(String(it.type || ''));
  });
}

function maskeleKimlik(deger) {
  return String(deger || '').split(' ; ').map((parca) => {
    const s = String(parca).trim();
    if (!s) return '';
    if (s.length <= 4) return '*'.repeat(s.length);
    return '*'.repeat(s.length - 4) + s.slice(-4);
  }).join(' ; ');
}

function kimlikAlanlari(client) {
  const kimlik = client && typeof client.kimlik === 'object' ? client.kimlik : {};
  const al = (...adlar) => {
    for (const ad of adlar) {
      const deger = client?.[ad] ?? kimlik[ad];
      if (deger) return String(deger);
    }
    return '';
  };
  return {
    tur: al('tur', 'mukellefTuru', 'müvekkilTuru'),
    tckn: al('tckn', 'TCKN', 'müvekkilTCKN'),
    vkn: al('vkn', 'VKN', 'müvekkilVKN'),
    vergiDairesi: al('vergiDairesi', 'vergi_dairesi'),
    vekaletnameler: al('vekaletnameler', 'vekaletname'),
    kimlikDurumu: al('kimlikDurumu', 'kimlik_durumu', 'identityStatus') || 'Doğrulanmadı',
    kaynakDosya: al('kimlikKaynakDosyasi', 'kaynakDosya', 'kimlikDosyasi') || 'dava-ajandasi-yedek.json',
  };
}

function getDataDir(overrideDir) {
  const dir = overrideDir || process.env.AJANDA_VERI_KLASORU || process.cwd();
  return path.resolve(dir);
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function loadState(dataDir) {
  const dir = getDataDir(dataDir);
  const backup = readJsonSafe(path.join(dir, 'dava-ajandasi-yedek.json'), {
    items: [],
    cases: {},
    clients: {},
    notes: [],
    commandLog: [],
  });
  const indeks = readJsonSafe(path.join(dir, 'ajanda-indeks.json'), null);
  const isListesi = readJsonSafe(path.join(dir, 'gunluk-is-listesi.json'), null);
  const botDurum = readJsonSafe(path.join(dir, 'bot-durum.json'), null);
  return { dir, backup, indeks, isListesi, botDurum };
}

export function precalcDeadlineViaMotor({ baslangic, miktar, birim, mahkeme }) {
  const payload = JSON.stringify([{ baslangic, miktar: Number(miktar), birim: birim || 'gun', mahkeme: mahkeme || '' }]);
  const res = spawnSync(process.execPath, [MOTOR_KOPRU], {
    input: payload,
    encoding: 'utf8',
    timeout: 10_000,
  });
  if (res.status !== 0) {
    return { hata: res.stderr || 'motor_kopru.mjs çalıştırılamadı' };
  }
  try {
    const arr = JSON.parse(res.stdout || '[]');
    return Array.isArray(arr) && arr[0] ? arr[0] : { hata: 'Boş motor yanıtı' };
  } catch (e) {
    return { hata: 'motor_kopru.mjs çıktısı ayrıştırılamadı' };
  }
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function handleToolCall(name, args = {}, dataDirOverride = null) {
  const { dir, backup, indeks, isListesi, botDurum } = loadState(dataDirOverride);
  const tumItems = (backup.items || []).filter((x) => x && !x.archived);
  const tumCases = (backup.cases && typeof backup.cases === 'object') ? backup.cases : {};
  const tumClients = (backup.clients && typeof backup.clients === 'object') ? backup.clients : {};
  const tumNotes = (backup.notes || []).filter((n) => n && !n.archived);

  // Varsayılan katman yalnızca aktif kayıtları görür; arşiv dosyası açıkça istenince okunur.
  const aktifCaseKeys = indeks && Array.isArray(indeks.davalar)
    ? new Set(indeks.davalar.filter((d) => d && d.aktif !== false).map((d) => d.caseKey))
    : null;
  const cases = Object.fromEntries(Object.entries(tumCases).filter(([key, c]) => (
    aktifCaseKeys ? aktifCaseKeys.has(key) : caseAktifMi(c, tumItems)
  )));
  const items = tumItems.filter((i) => !i.caseKey || Boolean(cases[i.caseKey]));
  const aktifClientIds = indeks && Array.isArray(indeks.muvekkiller)
    ? new Set(indeks.muvekkiller.map((m) => m && m.id))
    : null;
  const clients = Object.fromEntries(Object.entries(tumClients).filter(([id, c]) => (
    c && (aktifClientIds ? aktifClientIds.has(id) : !c.archived)
  )));
  const aktifNoteIds = indeks && Array.isArray(indeks.notlar)
    ? new Set(indeks.notlar.map((n) => n && n.id))
    : null;
  const notes = tumNotes.filter((n) => (
    (!n.caseKey || Boolean(cases[n.caseKey]))
    && (!aktifNoteIds || aktifNoteIds.has(n.id))
  ));

  // --- KATMAN 1: Tek merkezî indeks ve hazır günlük iş listesi (düşük token) ---
  if (name === 'ajanda_ozet') {
    const today = todayStr();
    if (indeks && isListesi) {
      return {
        katman: 1,
        kaynak: 'merkezi-indeks',
        tarih: today,
        sayilar: indeks.ozetSayilar,
        gunlukIsSayilari: isListesi.sayilar,
        yaklasanSureler: (isListesi.sureler || []).slice(0, 10),
        yaklasanDurusmalar: (isListesi.durusmalar || []).slice(0, 10),
        tutarsizlikSayisi: (indeks.tutarsizliklar || []).length,
      };
    }
    const openSure = items.filter((i) => i.type === 'sure' && !i.done).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
    const upcomingH = items.filter((i) => i.type !== 'sure' && !i.done && String(i.date || '') >= today).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    return {
      katman: 1,
      kaynak: 'yedek-canli',
      tarih: today,
      sayilar: {
        muvekkil: Object.values(clients).filter((c) => c && !c.archived).length,
        dava: Object.keys(cases).length,
        not: notes.length,
        acikSure: openSure.length,
      },
      yaklasanSureler: openSure.slice(0, 10),
      yaklasanDurusmalar: upcomingH.slice(0, 10),
    };
  }

  if (name === 'gunluk_is_listesi') {
    if (isListesi) {
      return { katman: 1, kaynak: 'hazir-liste', ...isListesi };
    }
    return {
      katman: 1,
      kaynak: 'yedek-canli',
      uyari: 'gunluk-is-listesi.json henüz üretilmedi; bot/indeks_olustur.py çalıştırın.',
      sureler: items.filter((i) => i.type === 'sure' && !i.done),
      durusmalar: items.filter((i) => i.type !== 'sure' && !i.done && String(i.date || '') >= todayStr()),
    };
  }

  if (name === 'muvekkil_ozet') {
    const q = normTr(args.sorgu || args.ad || '');
    const list = indeks ? (indeks.muvekkiller || []) : Object.values(clients).filter((c) => c && !c.archived).map((c) => ({
      kod: c.kod || '',
      id: c.id,
      ad: c.ad,
      kartBaglantisi: `client://${c.id}`,
      dosyalar: Object.entries(cases).filter(([, cs]) => (cs.parties || []).some((p) => p.muvekkil && normTr(p.ad) === normTr(c.ad))).map(([k, cs]) => ({ caseKey: k, esasNo: cs.no, mahkeme: cs.court, takipDurumu: cs.takip || 'aktif' })),
    }));
    const filtered = q ? list.filter((m) => normTr([m.kod, m.ad, ...(m.dosyalar || []).map((d) => `${d.esasNo} ${d.mahkeme}`)].join(' ')).includes(q)) : list;
    return {
      katman: 1,
      toplam: filtered.length,
      muvekkiller: filtered.map((m) => ({
        kod: m.kod || '',
        id: m.id,
        ad: m.ad,
        dosyaSayisi: (m.dosyalar || []).length,
        dosyalar: (m.dosyalar || []).map((d) => ({ esasNo: d.esasNo, mahkeme: d.mahkeme, takipDurumu: d.takipDurumu })),
        kartBaglantisi: m.kartBaglantisi || `client://${m.id}`,
      })),
    };
  }

  if (name === 'ajanda_ara') {
    const q = normTr(args.sorgu || '');
    if (!q) return { hata: 'sorgu parametresi gerekli.' };
    if (indeks) {
      const muv = (indeks.muvekkiller || []).filter((m) => normTr(JSON.stringify(m)).includes(q)).slice(0, 15);
      const dav = (indeks.davalar || []).filter((d) => normTr(JSON.stringify(d)).includes(q)).slice(0, 15);
      const nt = (indeks.notlar || []).filter((n) => normTr(JSON.stringify(n)).includes(q)).slice(0, 15);
      return { katman: 1, kaynak: 'merkezi-indeks', muvekkiller: muv, davalar: dav, notlar: nt };
    }
    const matchedCases = Object.entries(cases).filter(([, c]) => normTr(JSON.stringify(c)).includes(q)).map(([k, c]) => ({ caseKey: k, mahkeme: c.court, esasNo: c.no, kod: c.code || '' })).slice(0, 15);
    const matchedClients = Object.values(clients).filter((c) => c && !c.archived && normTr(JSON.stringify(c)).includes(q)).map((c) => ({ id: c.id, ad: c.ad })).slice(0, 15);
    const matchedNotes = notes.filter((n) => normTr(`${n.baslik} ${n.esasNo} ${n.muvekkil} ${n.icerikMd}`).includes(q)).map((n) => ({ id: n.id, baslik: n.baslik, esasNo: n.esasNo, tarih: n.tarih })).slice(0, 15);
    return { katman: 1, kaynak: 'yedek-canli', muvekkiller: matchedClients, davalar: matchedCases, notlar: matchedNotes };
  }

  // --- KATMAN 2: Dava / Müvekkil Kartı Detayı (tam evrak metni dökmeden) ---
  if (name === 'dava_detay') {
    const qKey = String(args.caseKey || '').trim();
    const qNo = String(args.esasNo || '').trim();
    const entry = qKey && cases[qKey]
      ? [qKey, cases[qKey]]
      : Object.entries(cases).find(([, c]) => c && String(c.no || '').trim() === qNo);
    if (!entry) return { hata: 'Dava bulunamadı.' };
    const [ck, c] = entry;
    const cItems = items.filter((i) => i.caseKey === ck || (c.no && i.no === c.no));
    const cNotes = notes.filter((n) => n.caseKey === ck || (c.no && n.esasNo === c.no)).map((n) => ({ id: n.id, baslik: n.baslik, tarih: n.tarih, etiketler: n.etiketler || [] }));
    return { katman: 2, caseKey: ck, dava: c, kayitlar: cItems, notOzetleri: cNotes };
  }

  if (name === 'muvekkil_detay') {
    const qId = String(args.clientId || '').trim();
    const qAd = normTr(args.ad || '');
    const cl = (qId && clients[qId]) || Object.values(clients).find((c) => c && !c.archived && normTr(c.ad).includes(qAd));
    if (!cl) return { hata: 'Müvekkil bulunamadı.' };
    const linked = Object.entries(cases).filter(([, c]) => (c.parties || []).some((p) => p.muvekkil && normTr(p.ad) === normTr(cl.ad))).map(([k, c]) => ({ caseKey: k, mahkeme: c.court, esasNo: c.no, takip: c.takip || '' }));
    const clNotes = notes.filter((n) => n.clientId === cl.id || normTr(n.muvekkil) === normTr(cl.ad)).map((n) => ({ id: n.id, baslik: n.baslik, tarih: n.tarih }));
    return { katman: 2, muvekkil: cl, dosyaSayisi: linked.length, dosyalar: linked, notOzetleri: clNotes };
  }

  if (name === 'acik_sureler') {
    const open = items.filter((i) => i.type === 'sure' && !i.done).sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
    return { katman: 2, toplam: open.length, sureler: open };
  }

  // --- ARŞİV: yalnızca bu araç çağrıldığında ayrı arşiv indeksini yükler ---
  if (name === 'arsiv_ara') {
    const q = normTr(args.sorgu || '');
    if (!q) return { hata: 'sorgu parametresi gerekli.' };
    const arsivIndeks = readJsonSafe(path.join(dir, ARSIV_INDEKS_DOSYASI), null);
    const davaKaynaklari = arsivIndeks
      ? (arsivIndeks.davalar || [])
      : Object.entries(tumCases)
        .filter(([key, c]) => !cases[key] && arsivDurumuMu(c))
        .map(([key, c]) => ({
          caseKey: key,
          kod: c.code || '',
          mahkeme: c.court || c.mahkeme || '',
          esasNo: c.no || c.esasNo || '',
          muvekkiller: (c.parties || []).filter((p) => p && p.muvekkil && p.ad).map((p) => p.ad),
        }));
    const muvekkilKaynaklari = arsivIndeks
      ? (arsivIndeks.muvekkiller || [])
      : Object.entries(tumClients)
        .filter(([, c]) => c && c.archived)
        .map(([id, c]) => ({ id, kod: c.kod || c.mkod || '', mkod: c.mkod || '', ad: c.ad || '', dosyalar: [] }));
    const eslesir = (kayit) => normTr([
      kayit.ad, kayit.kod, kayit.mkod, kayit.mahkeme, kayit.esasNo,
      ...(Array.isArray(kayit.muvekkiller) ? kayit.muvekkiller : []),
      ...(Array.isArray(kayit.dosyalar) ? kayit.dosyalar.map((d) => `${d.mahkeme || ''} ${d.esasNo || ''}`) : []),
    ].join(' ')).includes(q);
    return {
      katman: 1,
      kaynak: arsivIndeks ? 'arsiv-indeks' : 'yedek-arsiv',
      etiket: 'Arşiv',
      davalar: davaKaynaklari.filter(eslesir).slice(0, 20).map((d) => ({ ...d, etiket: 'Arşiv' })),
      muvekkiller: muvekkilKaynaklari.filter(eslesir).slice(0, 20).map((m) => ({
        id: m.id, kod: m.kod || '', mkod: m.mkod || '', ad: m.ad,
        dosyaSayisi: (m.dosyalar || []).length, etiket: 'Arşiv',
      })),
    };
  }

  if (name === 'muvekkil_kimlik') {
    const qAd = normTr(args.ad || '');
    const qKod = normTr(args.mkod || args.kod || '');
    if (!qAd && !qKod) return { hata: 'ad veya mkod parametresi gerekli.' };
    const tamGoster = args.tamGoster === true || args.tamGoster === 'true';
    const arsivIndeks = readJsonSafe(path.join(dir, ARSIV_INDEKS_DOSYASI), null);
    let bulunan = null;
    let kaynak = 'yedek';
    // Önce aktif müvekkil, sonra (yalnız bu araç istendiyse okunan) arşiv katmanı.
    for (const [id, c] of Object.entries(tumClients)) {
      if (!c || c.archived) continue;
      if ((qAd && normTr(c.ad).includes(qAd))
        || (qKod && [c.mkod, c.Mkod, c.kod].some((k) => k && normTr(k) === qKod))) {
        bulunan = { id, ad: c.ad, kod: c.kod || '', mkod: c.mkod || c.Mkod || '', kimlik: kimlikAlanlari(c) };
        break;
      }
    }
    if (!bulunan) {
      for (const m of (arsivIndeks && arsivIndeks.muvekkiller) || []) {
        if ((qAd && normTr(m.ad).includes(qAd))
          || (qKod && [m.mkod, m.kod].some((k) => k && normTr(k) === qKod))) {
          bulunan = { ...m, kimlik: m._kimlik || m.kimlik || {} };
          kaynak = 'arsiv-indeks';
          break;
        }
      }
    }
    if (!bulunan) return { hata: 'Müvekkil bulunamadı.' };
    const kimlik = bulunan.kimlik || {};
    const kimlikDurumu = kimlik.kimlikDurumu || kimlik.kimlik_durumu || 'Doğrulanmadı';
    return {
      katman: 2,
      kaynak,
      kaynakDosya: kimlik.kaynakDosya || 'dava-ajandasi-yedek.json',
      kimlik_durumu: kimlikDurumu,
      kimlikDurumu,
      id: bulunan.id || '',
      ad: bulunan.ad || '',
      kod: bulunan.kod || '',
      mkod: bulunan.mkod || '',
      tur: kimlik.tur || '',
      tckn: tamGoster ? (kimlik.tckn || '') : maskeleKimlik(kimlik.tckn),
      vkn: tamGoster ? (kimlik.vkn || '') : maskeleKimlik(kimlik.vkn),
      vergiDairesi: kimlik.vergiDairesi || '',
      vekaletnameler: kimlik.vekaletnameler || '',
      ...(tamGoster ? {} : { uyari: 'TCKN/VKN maskeli; tam göstermek için tamGoster:true.' }),
    };
  }

  if (name === 'bot_durum') {
    return { katman: 2, mevcut: Boolean(botDurum), durum: botDurum || { uyari: 'bot-durum.json henüz oluşmadı.' } };
  }

  // --- KATMAN 3: Tam .md notu / evrak içeriği (yalnız hukuki inceleme gerektiğinde) ---
  if (name === 'not_ara') {
    const q = normTr(args.sorgu || '');
    const res = notes.filter((n) => !q || normTr(`${n.baslik} ${n.esasNo} ${n.muvekkil} ${(n.etiketler || []).join(' ')} ${n.icerikMd}`).includes(q));
    return {
      katman: 2,
      toplam: res.length,
      notlar: res.slice(0, 20).map((n) => ({ id: n.id, baslik: n.baslik, tarih: n.tarih, esasNo: n.esasNo, muvekkil: n.muvekkil, etiketler: n.etiketler || [] })),
    };
  }

  if (name === 'evrak_veya_not_oku') {
    const noteId = String(args.noteId || '').trim();
    const dosyaAdi = path.basename(String(args.dosyaAdi || '').trim());
    if (dosyaAdi && dosyaAdi.endsWith('.md')) {
      const fullPath = path.join(dir, dosyaAdi);
      if (fs.existsSync(fullPath)) {
        return { katman: 3, dosyaAdi, icerik: fs.readFileSync(fullPath, 'utf8') };
      }
    }
    const found = notes.find((n) => n.id === noteId);
    if (found) {
      return { katman: 3, id: found.id, baslik: found.baslik, icerikMd: found.icerikMd, meta: { tarih: found.tarih, esasNo: found.esasNo, muvekkil: found.muvekkil, etiketler: found.etiketler } };
    }
    return { hata: 'İstenen not veya .md dosyası bulunamadı.' };
  }

  // --- YAZMA ARAÇLARI (komut-*.json & bot-istek-*.json) ---
  if (name === 'komut_gonder') {
    const islem = String(args.islem || '').trim();
    const veri = (args.veri && typeof args.veri === 'object') ? { ...args.veri } : {};
    if (!islem) return { hata: 'islem alanı zorunludur.' };
    let onHesap = null;
    if (islem === 'sure_ekle') {
      if (!veri.baslangic || !(Number(veri.miktar) > 0)) {
        return { hata: 'sure_ekle için baslangic (YYYY-AA-GG) ve pozitif miktar zorunludur.' };
      }
      onHesap = precalcDeadlineViaMotor({
        baslangic: veri.baslangic,
        miktar: veri.miktar,
        birim: veri.birim || 'gun',
        mahkeme: veri.mahkeme || '',
      });
      if (onHesap && onHesap.hata) return { hata: onHesap.hata };
      if (!veri.rejim && onHesap && onHesap.rejim) veri.rejim = onHesap.rejim;
    }
    const id = `cmd_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const fileName = `komut-${new Date().toISOString().replace(/[:.]/g, '-')}-${id}.json`;
    const paket = {
      surum: 1,
      kaynak: 'mcp',
      olusturuldu: new Date().toISOString(),
      komutlar: [{ id, islem, kaynak: 'mcp', veri }],
    };
    atomicWriteJson(path.join(dir, fileName), paket);
    return { ok: true, id, dosyaAdi: fileName, onHesap, mesaj: 'Komut kuyruğa yazıldı; uygulama öne gelince otomatik uygulanır.' };
  }

  if (name === 'bot_kontrol') {
    const bot = String(args.bot || '').trim();
    const eylem = String(args.eylem || '').trim();
    if (!ALLOWED_BOTS.has(bot)) {
      return { hata: `İzin verilmeyen bot: ${bot}. Geçerli botlar: ${[...ALLOWED_BOTS].join(', ')}` };
    }
    if (!ALLOWED_BOT_ACTIONS.has(eylem)) {
      return { hata: `İzin verilmeyen eylem: ${eylem}. Geçerli eylemler: ${[...ALLOWED_BOT_ACTIONS].join(', ')}` };
    }
    const id = `bi_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    // Paket B madde 1: tek şema {surum:1,id,bot,eylem,kaynak,olusturma};
    // dosya adı bot-istek-<yyyyMMddHHmmss>-<id>.json (noktasız).
    const d = new Date();
    const p = (n, w = 2) => String(n).padStart(w, '0');
    const ts = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
    const fileName = `bot-istek-${ts}-${id}.json`;
    const istek = { surum: 1, id, bot, eylem, kaynak: 'mcp', olusturma: new Date().toISOString() };
    atomicWriteJson(path.join(dir, fileName), istek);
    return { ok: true, id, dosyaAdi: fileName, bot, eylem };
  }

  return { hata: `Bilinmeyen araç: ${name}` };
}

export const MCP_TOOLS = [
  { name: 'ajanda_ozet', description: 'Katman 1: Aktif merkezî indeksten ajanda özeti, yaklaşan süreler ve duruşmalar (arşiv hariç)', inputSchema: { type: 'object', properties: {} } },
  { name: 'gunluk_is_listesi', description: 'Katman 1: Python tarafından derlenen hazır günlük iş listesi (süreler, ara kararlar, duruşmalar, tamamlanmamış işler)', inputSchema: { type: 'object', properties: {} } },
  { name: 'muvekkil_ozet', description: 'Katman 1: Aktif müvekkil kodu, adı, dosya sayısı ve kart bağlantıları (arşiv hariç)', inputSchema: { type: 'object', properties: { sorgu: { type: 'string' } } } },
  { name: 'ajanda_ara', description: 'Katman 1: Aktif merkezî indekste müvekkil, dava ve not başlıklarında hızlı arama (arşiv hariç)', inputSchema: { type: 'object', properties: { sorgu: { type: 'string' } }, required: ['sorgu'] } },
  { name: 'dava_detay', description: 'Katman 2: Dava kartı, taraflar, kayıtlar ve bağlı not başlıkları', inputSchema: { type: 'object', properties: { caseKey: { type: 'string' }, esasNo: { type: 'string' } } } },
  { name: 'muvekkil_detay', description: 'Katman 2: Müvekkil kartı, iletişim bilgileri, vekâletname ve bağlı davalar', inputSchema: { type: 'object', properties: { clientId: { type: 'string' }, ad: { type: 'string' } } } },
  { name: 'acik_sureler', description: 'Katman 2: Tamamlanmamış tüm açık süreler (yalnızca aktif dosyalar)', inputSchema: { type: 'object', properties: {} } },
  { name: 'arsiv_ara', description: 'Arşiv: Arşiv katmanında ad/esas/mahkeme araması yapar (varsayılan araçlar arşiv kaydı döndürmez)', inputSchema: { type: 'object', properties: { sorgu: { type: 'string' } }, required: ['sorgu'] } },
  { name: 'muvekkil_kimlik', description: 'Kimlik: Müvekkil kimlik alanlarını döndürür; tamGoster true değilse TCKN/VKN maskeli', inputSchema: { type: 'object', properties: { ad: { type: 'string' }, mkod: { type: 'string' }, tamGoster: { type: 'boolean' } } } },
  { name: 'bot_durum', description: 'Katman 2: PC tarafındaki botların (ajanda_botu, ses_notu_botu) canlı durumu', inputSchema: { type: 'object', properties: {} } },
  { name: 'not_ara', description: 'Katman 2: Markdown notlarında arama (özet meta döndürür)', inputSchema: { type: 'object', properties: { sorgu: { type: 'string' } } } },
  { name: 'evrak_veya_not_oku', description: 'Katman 3: Hukuki inceleme gerektiğinde tam .md not veya evrak içeriğini okur', inputSchema: { type: 'object', properties: { noteId: { type: 'string' }, dosyaAdi: { type: 'string' } } } },
  { name: 'komut_gonder', description: 'Yazma: Uygulamaya atomik komut-*.json gönderir (sure_ekle için motor_kopru.mjs ön hesabı yapar)', inputSchema: { type: 'object', properties: { islem: { type: 'string' }, veri: { type: 'object' } }, required: ['islem', 'veri'] } },
  { name: 'bot_kontrol', description: 'Yazma: Beyaz listeli bot kontrol isteği (bot-istek-*.json) yazar', inputSchema: { type: 'object', properties: { bot: { type: 'string' }, eylem: { type: 'string' } }, required: ['bot', 'eylem'] } },
];

export function handleJsonRpc(msg, dataDirOverride = null) {
  if (!msg || typeof msg !== 'object') return null;
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'dava-ajandasi-mcp', version: '1.0.0' },
      },
    };
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
  }
  if (method === 'tools/call') {
    const toolName = params && params.name;
    const toolArgs = (params && params.arguments) || {};
    const out = handleToolCall(toolName, toolArgs, dataDirOverride);
    const isErr = Boolean(out && out.hata);
    return {
      jsonrpc: '2.0',
      id,
      result: {
        isError: isErr,
        content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
      },
    };
  }
  if (id !== undefined) {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const resp = handleJsonRpc(req);
      if (resp) process.stdout.write(JSON.stringify(resp) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
    }
  });
}
