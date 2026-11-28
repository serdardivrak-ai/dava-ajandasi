// Uygulamanın kendi süre motorunu (index.html: calcDeadline, suggestRegime) Node'da çalıştırır.
// Kod kopyalanmaz: index.html okunur, "Yardımcılar" ile "Model" arasındaki blok ve kindOf alınır.
// Girdi (stdin): [{baslangic:'YYYY-MM-DD', miktar:n, birim:'gun'|'hafta'|'ay', mahkeme:'...'}]
// Çıktı (stdout): [{end, rawEnd, rejim, rejimNotu, notes, warnings} | {hata}]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(kok, 'index.html'), 'utf8');
const bas = html.indexOf('/* ---------- Yardımcılar');
const son = html.indexOf('/* ---------- Model');
const kind = html.match(/function kindOf\(court\)\{[^\n]*\}/);
if (bas < 0 || son < 0 || !kind) {
  console.error('index.html içinde süre motoru bloğu bulunamadı');
  process.exit(3);
}
const kod = html.slice(bas, son) + '\n' + kind[0] +
  '\n;globalThis.__motor={calcDeadline,suggestRegime};';
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(kod, ctx);
const { calcDeadline, suggestRegime } = ctx.__motor;

let girdi = '';
process.stdin.setEncoding('utf8');
for await (const p of process.stdin) girdi += p;
const istekler = JSON.parse(girdi || '[]');
const cikti = istekler.map(i => {
  try {
    let sg = suggestRegime(i.mahkeme || '');
    // suggestRegime icra dairesini tanımıyor (HMK önerir). docs/SURE-KURALLARI.md §1: icra dairesi süresi → ICRA_DAIRE
    // (İİK m.19: icra dairesi sürelerinde adli tatil yok). Uygulama koduna dokunmadan burada düzeltilir.
    if (/icra\s*(dairesi|müdürlüğü)/i.test(String(i.mahkeme || '').toLocaleLowerCase('tr')))
      sg = { rejim: 'ICRA_DAIRE', note: 'İcra dairesi: ICRA_DAIRE rejimi (İİK m.19) uygulandı.' };
    const r = calcDeadline(i.baslangic, Number(i.miktar), i.birim, sg.rejim, { court: i.mahkeme || '' });
    return { end: r.end, rawEnd: r.rawEnd, rejim: r.rejim, rejimNotu: sg.note || '', notes: [...r.notes], warnings: [...r.warnings] };
  } catch (e) {
    return { hata: String(e && e.message || e) };
  }
});
process.stdout.write(JSON.stringify(cikti));
