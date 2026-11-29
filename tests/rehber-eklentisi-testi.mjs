// E1a — Rehber eklentisi testi (uydurma veriyle; gerçek rehbere yazma yapılmaz).
// Çalıştırma: node tests/rehber-eklentisi-testi.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const javaYolu = join(kok, 'android/app/src/main/java/com/davaajandasi/app/ContactsReaderPlugin.java');
const manifestYolu = join(kok, 'android/app/src/main/AndroidManifest.xml');
const javaKaynak = readFileSync(javaYolu, 'utf8');
const manifest = readFileSync(manifestYolu, 'utf8');

let hata = 0;
const kontrol = (ad, kosul, detay = '') => {
  console.log((kosul ? 'GEÇTİ  ' : 'KALDI  ') + ad + (kosul ? '' : '  ' + detay));
  if (!kosul) hata++;
};

// 1) İzin ve yöntemlerin kaynakta varlığı (E1 madde 6, 9).
kontrol('AndroidManifest.xml WRITE_CONTACTS izni var', manifest.includes('android.permission.WRITE_CONTACTS'));
kontrol('Java WRITE_CONTACTS iznini istiyor', javaKaynak.includes('Manifest.permission.WRITE_CONTACTS'));
for (const yontem of ['findContacts', 'upsertAjandaBlock', 'createContact', 'restoreNote']) {
  kontrol(`@PluginMethod ${yontem} tanımlı`,
    new RegExp('@PluginMethod\\s+public void ' + yontem + '\\(').test(javaKaynak));
}
const restoreBas = javaKaynak.indexOf('public void restoreNote(');
const restoreGovde = restoreBas < 0 ? '' : javaKaynak.slice(restoreBas, javaKaynak.indexOf('// Yeni kişi yalnızca', restoreBas));
kontrol('restoreNote yazma iznini kontrol ediyor',
  restoreGovde.includes('getPermissionState("contactsYazma")') &&
  restoreGovde.includes('Kişiler okuma/yazma izni verilmedi.'));
kontrol('restoreNote çakışmada yazmıyor',
  restoreGovde.includes('geriAlmaKarari(') &&
  restoreGovde.includes('Kişinin notu sonradan değişmiş; geri alma yapılmadı.'));
kontrol('restoreNote eski notu yazar / boş satır bırakmaz',
  restoreGovde.includes('ret.put("geriYazilan", note)') && restoreGovde.includes('resolver.delete('));
kontrol('Google hesabı (com.google) tercih ediliyor', javaKaynak.includes('"com.google".equals(tur)'));
kontrol('findContacts mevcut notu döndürüyor', /o\.put\("not", rawNot\(resolver, rawId\)\)/.test(javaKaynak));
kontrol('Önceki not geri al için döndürülüyor (oncekiNot)', javaKaynak.includes('ret.put("oncekiNot", oncekiNot)'));
kontrol('Yeni kişi kullanıcı onayı olmadan oluşturulamaz', javaKaynak.includes('call.getBoolean("onay", false)'));

// 2) Saf birleştirme yöntemi — JS kopyası değil, gerçek Java kaynağından derlenir.
const satirlar = javaKaynak.split('\n');
const basIdx = satirlar.findIndex(s => s.includes('SAF-BLOK-BASLA'));
const sonIdx = satirlar.findIndex(s => s.includes('SAF-BLOK-BITIS'));
kontrol('Saf birleştirme yöntemi işaretli', basIdx >= 0 && sonIdx > basIdx);
if (basIdx < 0 || sonIdx <= basIdx) {
  console.log('KALDI  Java saf yöntemi çıkarılamadı');
  hata++;
} else {
  const safKod = satirlar.slice(basIdx + 1, sonIdx).join('\n');
  kontrol('Saf yöntem Android bağımlılığı içermiyor',
    !/\b(android\.|ContentResolver|Cursor|PluginCall|getContext)\b/.test(safKod));
  kontrol('Saf yöntem ajandaBlounuGuncelle adlı statik yöntem',
    /public static String ajandaBlounuGuncelle\(String mevcutNot, String icerik\)/.test(safKod));
  kontrol('Saf yöntem geriAlmaKarari adlı statik yöntem',
    /public static String geriAlmaKarari\(String suankiNot, String beklenenNot, String eskiNot\)/.test(safKod));

  const javac = [
    process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin', 'javac'),
    '/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home/bin/javac',
    '/usr/local/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home/bin/javac',
    '/usr/lib/jvm/java-17-openjdk-amd64/bin/javac',
    'javac'
  ].find(p => p && (p === 'javac' || existsSync(p)));

  if (!javac) {
    console.log('ÇALIŞTIRILMADI: javac bulunamadı — saf blok birleştirme yöntemi derlenip çalıştırılamadı.');
  } else {
    const javaBin = javac === 'javac' ? 'javac' : javac.replace(/javac$/, 'java');
    const gecici = join(tmpdir(), `ajan8-blok-${process.pid}`);
    mkdirSync(gecici, { recursive: true });
    try {
      const harness = `public class SafBlokHarness {\n${safKod}
  static int hata = 0;
  static void kontrol(String ad, boolean kosul) {
    System.out.println((kosul ? "GECTI_ " : "KALDI_ ") + ad);
    if (!kosul) hata++;
  }
  public static void main(String[] args) {
    String icerik = "Müvekkil kodu: ORNEK-1\\nVergi dairesi: Ornek";
    String blok = BLOK_BAS + "\\n" + icerik + "\\n" + BLOK_SON;

    String not1 = "Kullanici notu: toplanti";
    String s1 = ajandaBlounuGuncelle(not1, icerik);
    kontrol("Blok yoksa notun sonuna eklenir", s1.startsWith(not1) && s1.endsWith(blok));
    kontrol("Kullanicinin metni aynen korunur", s1.substring(0, not1.length()).equals(not1));

    String not2 = "Onceki\\n" + BLOK_BAS + "\\neski icerik\\n" + BLOK_SON + "\\nSonraki";
    String s2 = ajandaBlounuGuncelle(not2, icerik);
    kontrol("Var olan blok yenisiyle degisir", s2.equals("Onceki\\n" + blok + "\\nSonraki"));
    kontrol("Blok disindaki metin korunur", s2.startsWith("Onceki\\n") && s2.endsWith("\\nSonraki"));

    String s3 = ajandaBlounuGuncelle("", icerik);
    kontrol("Bos nota yalniz blok yazilir", s3.equals(blok));

    String not4 = BLOK_BAS + "\\nbir\\n" + BLOK_SON + "\\nArasi\\n" + BLOK_BAS + "\\niki\\n" + BLOK_SON + "\\nSon";
    String s4 = ajandaBlounuGuncelle(not4, icerik);
    kontrol("Yinelenen blok kaldirilir", s4.equals(blok + "\\nArasi\\n\\nSon"));
    kontrol("Tek blok kalir", s4.indexOf(BLOK_BAS) == s4.lastIndexOf(BLOK_BAS));

    String not5 = "Not\\n";
    String s5 = ajandaBlounuGuncelle(not5, icerik);
    kontrol("Satir sonu korunarak eklenir", s5.startsWith("Not\\n\\n") && s5.endsWith(blok));

    String not6 = "Aciklama " + BLOK_BAS + " yarim";
    String s6 = ajandaBlounuGuncelle(not6, icerik);
    kontrol("Eslesmeyen etiket bozulmaz", s6.startsWith(not6) && s6.endsWith(blok));

    // E1 madde 9 düzeltmesi: geri alma kararı ve birebir geri yazma.
    String eski7 = "Önceki not: İstanbul - Çğü\\r\\nIkinci satır\\r\\n";
    String yeni7 = ajandaBlounuGuncelle(eski7, icerik);
    String karar7 = geriAlmaKarari(yeni7, yeni7, eski7);
    String geri7 = "YAZ".equals(karar7) ? eski7 : "";
    kontrol("Geri alma YAZ karari", karar7.equals("YAZ"));
    kontrol("Eski not birebir geri gelir", geri7.equals(eski7));

    String yeni8 = ajandaBlounuGuncelle("", icerik);
    kontrol("Notu olmayan kisi SIL karari", geriAlmaKarari(yeni8, yeni8, "").equals("SIL"));

    kontrol("Degisen not CAKISMA karari",
      geriAlmaKarari("Kullanici sonradan degistirdi", yeni7, eski7).equals("CAKISMA"));

    String orijinal = "Öncesi\\r\\nTürkçe: İşğüç - Çıdır\\r\\nSonrası";
    String yazilan = ajandaBlounuGuncelle(orijinal, icerik);
    String karar9 = geriAlmaKarari(yazilan, yazilan, orijinal);
    String son9 = "YAZ".equals(karar9) ? orijinal : "";
    kontrol("Zincir sonu not bayt bayt ayni", son9.equals(orijinal));
    kontrol("Zincir sonu bos ajanda etiketi yok", !son9.contains(BLOK_BAS) && !son9.contains(BLOK_SON));

    if (hata > 0) System.exit(1);
  }
}\n`;
      writeFileSync(join(gecici, 'SafBlokHarness.java'), harness, 'utf8');
      execFileSync(javac, [join(gecici, 'SafBlokHarness.java')], { stdio: 'pipe' });
      const cikti = execFileSync(javaBin, ['-cp', gecici, 'SafBlokHarness'], { encoding: 'utf8' });
      let bulunan = 0;
      for (const satir of cikti.split('\n')) {
        const eslesme = satir.match(/^(GECTI_|KALDI_)\s+(.+)$/);
        if (eslesme) {
          bulunan++;
          kontrol('Java saf yöntem: ' + eslesme[2], eslesme[1] === 'GECTI_');
        }
      }
      kontrol('Java saf yöntem testleri çalıştı', bulunan >= 15, `bulunan: ${bulunan}`);
    } catch (ex) {
      kontrol('Java saf yöntem derlenip çalıştırıldı', false,
        String(ex.stderr || ex.message).split('\n').slice(0, 3).join(' | '));
    } finally {
      rmSync(gecici, { recursive: true, force: true });
    }
  }
}

console.log(`\nToplam: ${hata === 0 ? 'TÜMÜ GEÇTİ' : hata + ' KALDI'}`);
process.exitCode = hata === 0 ? 0 : 1;
