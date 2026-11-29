// EK GÖREV testi: Özet'teki saat çakışması kutusu ve üç sesli not girişi.
// Yalnız uydurma veri kullanır. Çalıştırma: node tests/ozet-ve-sesli-not-testi.mjs
import { chromium } from 'playwright';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const GUN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const gun = n => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const kisaTarih = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${dt.getDate()} ${AY[dt.getMonth()].slice(0, 3)} ${GUN[dt.getDay()]}`;
};

const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
const konsolHatalari = [];
sayfa.on('pageerror', e => konsolHatalari.push(e.message));
sayfa.on('console', m => { if (m.type() === 'error') konsolHatalari.push(m.text()); });
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);

const tarih = gun(5);

// 1) İki uydurma çakışan duruşma: kutu button olmalı, pencere iki kaydı listelemeli.
const cakismali = await sayfa.evaluate(d => {
  const A = window.__ajanda;
  localStorage.clear();
  A.S.items.length = 0;
  const kayit = (id, saat, mahkeme, no) => ({ id, type: 'durusma', date: d, time: saat, court: mahkeme, no, title: 'Duruşma', done: false, notes: '' });
  A.S.items.push(kayit('ornek-c1', '10:00', 'Örnek 1. Asliye Hukuk Mahkemesi', '2026/101'));
  A.S.items.push(kayit('ornek-c2', '10:15', 'Örnek 2. İş Mahkemesi', '2026/102'));
  A.setView('ozet');
  const kutu = document.querySelector('#stats button[data-conflicts]');
  const etiket = kutu ? kutu.tagName : '';
  if (kutu) kutu.click();
  const dlg = document.getElementById('dlg');
  const metin = document.getElementById('dlgBody').textContent;
  const satirlar = [...document.querySelectorAll('#dlgBody [data-conf-item]')].map(x => x.textContent);
  if (satirlar.length) document.querySelector('#dlgBody [data-conf-item]').click();
  return {
    etiket, acik: dlg.open, metin, satirSayisi: satirlar.length, satirlar,
    duzenleme: Boolean(document.querySelector('#dlgBody #eType') && document.querySelector('#dlgBody #eDate'))
  };
}, tarih);
kontrol('Özet saat çakışması kutusu <button class="stat"> olarak çiziliyor', cakismali.etiket === 'BUTTON', cakismali.etiket);
kontrol('Kutu mevcut #dlg penceresini açıyor', cakismali.acik, String(cakismali.acik));
kontrol('Pencerede tarih, saat ve iki kaydın mahkeme/esas/tür bilgisi var',
  cakismali.satirSayisi === 2 && cakismali.metin.includes(kisaTarih(tarih)) && cakismali.metin.includes('10:00') &&
  cakismali.metin.includes('10:15') && cakismali.metin.includes('Örnek 1. Asliye Hukuk Mahkemesi') &&
  cakismali.metin.includes('2026/102') && cakismali.metin.includes('Duruşma'),
  JSON.stringify(cakismali).slice(0, 400));
kontrol('Satıra dokununca ilgili kaydın düzenleme penceresi açılıyor', cakismali.duzenleme, String(cakismali.duzenleme));

// 2) Çakışma yokken bilgilendirme.
const cakismasiz = await sayfa.evaluate(d => {
  const A = window.__ajanda;
  document.getElementById('dlg').close();
  A.S.items.length = 0;
  A.setView('ozet');
  const kutu = document.querySelector('#stats button[data-conflicts]');
  if (kutu) kutu.click();
  return {
    acik: document.getElementById('dlg').open,
    metin: document.getElementById('dlgBody').textContent
  };
}, tarih);
kontrol('Çakışma yokken "Saat çakışması yok." yazıyor',
  cakismasiz.acik && cakismasiz.metin.includes('Saat çakışması yok.'), JSON.stringify(cakismasiz).slice(0, 250));

// 3) Üç sesli not girişi de aynı pencereyi açmalı, konsol hatası olmamalı.
async function sesliNotGirisi(ad, tur, secici) {
  const once = konsolHatalari.length;
  const r = await sayfa.evaluate(([turAd, sel]) => {
    const A = window.__ajanda;
    const dlg = document.getElementById('dlg');
    if (dlg && dlg.open) dlg.close();
    if (turAd === 'musteri') {
      A.S.clients = {};
      A.upsertClient({ ad: 'Örnek Müvekkil' });
      A.setView('muvekkiller');
      const kart = document.querySelector('#clientList [data-client]');
      if (kart) kart.click();
    } else if (turAd === 'dava') {
      for (const k in A.S.cases) delete A.S.cases[k];
      A.S.cases['ornek-k1'] = {
        court: 'Örnek 1. Asliye Hukuk Mahkemesi', no: '2026/201', type: 'durusma',
        client: '', opponent: '', parties: [], otherParties: [], actions: [], notes: ''
      };
      A.setView('davalar');
      const kart = document.querySelector('#caseList [data-case]');
      if (kart) kart.click();
    } else {
      A.setView('notlar');
    }
    const dugme = document.querySelector(sel);
    if (!dugme) return { bulundu: false };
    dugme.click();
    const d = document.getElementById('dlg');
    return { bulundu: true, acik: Boolean(d && d.open), metin: document.getElementById('dlgBody').textContent.slice(0, 100) };
  }, [tur, secici]);
  kontrol(ad + ' sesli not penceresini açıyor', r.bulundu && r.acik && /Sesli Not/.test(r.metin), JSON.stringify(r).slice(0, 250));
  kontrol(ad + ' girişinde konsol hatası yok', konsolHatalari.length === once, konsolHatalari.slice(once).join(' | '));
}

await sesliNotGirisi('Notlar sekmesi (#noteVoiceBtn)', 'notlar', '#noteVoiceBtn');
await sesliNotGirisi('Müvekkil kartı (#clVoiceNoteBtn)', 'musteri', '#clVoiceNoteBtn');
await sesliNotGirisi('Dava kartı (#cVoiceNoteBtn)', 'dava', '#cVoiceNoteBtn');

await tarayici.close();
console.log(hata ? hata + ' kontrol kaldı.' : 'Tüm kontroller geçti.');
if (hata) process.exit(1);
