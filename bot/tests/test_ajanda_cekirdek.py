"""Uydurma verilerle birim testleri (gerçek müvekkil verisi yok). Çalıştırma:
    C:\\Python314\\python.exe -I bot\\tests\\test_ajanda_cekirdek.py
"""
import shutil
import subprocess
import sys
import json
import unittest
from datetime import date, datetime
from pathlib import Path

BOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BOT))
import ajanda_cekirdek as ck  # noqa: E402

UETS_HTML = (
    "Sayın&nbsp;<strong>DENEME AVUKAT</strong>,<br />\n<br />\n<strong>11111-22222-33333</strong>&nbsp;numaralı&nbsp;"
    "tebligat&nbsp;adresinize&nbsp;<strong>26.11.2026 15:23</strong>&nbsp;tarihinde&nbsp;<strong>ADALET BAKANLIĞI</strong>"
    "&nbsp;tarafından&nbsp;5000000000001 barkod numaralı ve&nbsp;<strong>Örnekköy 9. Asliye Hukuk Mahkemesi [2099/12] "
    "[Örnekköy 9. Asliye Hukuk Mahkemesi-5000000000001-0-2099/12]</strong>&nbsp;konulu&nbsp;bir&nbsp;e-tebligat&nbsp;"
    "g&ouml;nderildi.<br />Elektronik&nbsp;yolla&nbsp;tebligat ... beşinci&nbsp;g&uuml;n&uuml;n&nbsp;sonunda ..."
)


def detay(isler=None, belgeler=None, kapsam="complete"):
    return {
        "id": "teb-uydurma-1", "mahkeme": "Örnekköy 9 Asliye Hukuk Mahkemesi", "dosyaNo": "2099/12",
        "hamKonu": "Örnekköy 9. Asliye Hukuk Mahkemesi [2099/12] [Örnekköy 9. Asliye Hukuk Mahkemesi-5000000000001-0-2099/12]",
        "teslimTarihi": "2026-11-26T12:23:00.000Z", "kapsam": {"durum": kapsam},
        "belgeler": belgeler if belgeler is not None else [{"ad": "ustyazi.pdf"}],
        "isler": isler or [], "tarihler": [],
    }


class UetsAyristirma(unittest.TestCase):
    def test_html_bildirim(self):
        p = ck.uets_ayristir(UETS_HTML)
        self.assertIsNotNone(p)
        self.assertEqual(p["barkod"], "5000000000001")
        self.assertEqual(p["mahkeme"], "Örnekköy 9. Asliye Hukuk Mahkemesi")
        self.assertEqual(p["esas_no"], "2099/12")
        self.assertEqual(p["gonderen"], "ADALET BAKANLIĞI")
        self.assertEqual(p["ulasma"], "2026-11-26T15:23+03:00")
        self.assertEqual(p["teblig_tarihi"], "2026-12-01")

    def test_alakasiz_metin(self):
        self.assertIsNone(ck.uets_ayristir("UETS Hesabı e-Posta Adresi Doğrulama Kodunuz: 123456"))

    def test_barkod_hamkonu(self):
        self.assertEqual(ck.barkod_hamkonu(detay()["hamKonu"]), "5000000000001")

    def test_gmail_baglanti(self):
        self.assertEqual(ck.gmail_baglanti("<abc@x.y>"), "https://mail.google.com/mail/u/0/#search/rfc822msgid:abc@x.y")


class TebligBesGun(unittest.TestCase):
    def test_bes_gun(self):
        self.assertEqual(ck.teblig_tarihi(date(2026, 11, 26)), date(2026, 12, 1))

    def test_ay_sonu(self):
        self.assertEqual(ck.teblig_tarihi(date(2026, 12, 29)), date(2027, 1, 3))

    def test_utc_gece_yarisi(self):
        # 21:30 UTC = ertesi gün 00:30 TR; ulaşma günü TR saatine göre alınır
        d = ck.iso_utc_to_tr("2026-11-26T21:30:00Z")
        self.assertEqual(ck.teblig_tarihi(d), date(2026, 12, 2))


class TurBelirsiz(unittest.TestCase):
    def test_bilinmeyen_tur_tahmin_yok(self):
        k, ist = ck.dejure_tebligat_kayitlari({}, detay(kapsam="processing"), None, date(2026, 11, 28))
        self.assertEqual(len(k), 1)
        self.assertEqual(k[0]["durum"], "tur_belirsiz")
        self.assertIsNone(k[0]["son_gun"])
        self.assertEqual(ist, [])

    def test_mail_eslesmeyen(self):
        p = ck.uets_ayristir(UETS_HTML)
        p["message_id"] = "<m1@uydurma>"
        k = ck.uets_mail_kaydi(p)
        self.assertEqual((k["durum"], k["son_gun"], k["kaynak"]), ("tur_belirsiz", None, "uets_mail"))
        self.assertTrue(k["kaynak_baglanti"].endswith("rfc822msgid:m1@uydurma"))

    def test_sureli_is_motor_istegi(self):
        isler = [{"kimlik": "x1", "is": "Eksikliğin giderilmesi", "sure": {"miktar": 1, "birim": "hafta"},
                  "baslangicOlayi": {"kod": "unknown"}, "dayanak": {"alintilar": ["1 haftalık kesin süre"]}}]
        k, ist = ck.dejure_tebligat_kayitlari({}, detay(isler, [{"ad": "(2)DurusmaZapti.pdf"}]), None, date(2026, 11, 28))
        self.assertEqual(len(ist), 1)
        self.assertEqual(ist[0]["motor_istegi"], {"baslangic": "2026-12-01", "miktar": 1, "birim": "hafta",
                                                  "mahkeme": "Örnekköy 9 Asliye Hukuk Mahkemesi"})
        self.assertIn("duruşma zaptı", k[0]["evrak_turu"])
        ck.motor_sonucu_uygula(k[0], None)
        self.assertEqual((k[0]["durum"], k[0]["son_gun"]), ("tur_belirsiz", None))

    def test_disa_aktar_tur_belirsiz(self):
        p = ck.uets_ayristir(UETS_HTML)
        p["message_id"] = "<m1@uydurma>"
        o = ck.disa_aktar(ck.uets_mail_kaydi(p))
        self.assertEqual((o["islem"], o["sure"], o["birim"], o["sonGun"], o["rejim"], o["guven"], o["etiket"]),
                         (ck.TUR_BELIRSIZ, None, None, None, "", "dusuk", "otomatik"))
        self.assertEqual((o["kaynak"], o["kaynakRef"], o["esasNo"], o["tebligTarihi"]),
                         ("uets-mail", "m1@uydurma", "2099/12", "2026-12-01"))

    def test_disa_aktar_hesaplandi(self):
        isler = [{"kimlik": "x1", "is": "Eksikliğin giderilmesi", "sure": {"miktar": 1, "birim": "hafta"},
                  "baslangicOlayi": {"kod": "unknown"}}]
        k, ist = ck.dejure_tebligat_kayitlari({}, detay(isler, [{"ad": "(2)DurusmaZapti.pdf"}]), None, date(2026, 11, 28))
        ck.motor_sonucu_uygula(k[0], {"end": "2026-12-08", "rawEnd": None, "rejim": "HMK", "notes": [], "warnings": []})
        o = ck.disa_aktar(k[0])
        self.assertEqual((o["islem"], o["sure"], o["birim"], o["rejim"], o["sonGun"], o["guven"], o["kaynak"]),
                         ("Eksikliğin giderilmesi", 1, "hafta", "HMK", "2026-12-08", "yuksek", "dejure-tebligat"))
        self.assertEqual(o["kaynakRef"], "teb-uydurma-1")

    def test_is_belirlenemedi_hesap_yok(self):
        isler = [{"kimlik": "x3", "is": "İş belirlenemedi", "sure": {"miktar": 2, "birim": "hafta"}}]
        k, ist = ck.dejure_tebligat_kayitlari({}, detay(isler), None, date(2026, 11, 28))
        self.assertEqual(ist, [])
        self.assertEqual(ck.disa_aktar(k[0])["islem"], ck.TUR_BELIRSIZ)

    def test_is_belirlenemedi_baslatildi_notu_yok(self):
        isler = [{"kimlik": "y", "is": "İş belirlenemedi", "sure": {"miktar": 2, "birim": "hafta"},
                  "baslangicOlayi": {"kod": "unknown"}}]
        k, _ = ck.dejure_tebligat_kayitlari({}, detay(isler), None, date(2026, 11, 28))
        self.assertFalse(any("başlatıldı" in n for n in k[0]["notlar"]))

    def test_isli_hesaplanamayan_islem_adi(self):
        isler = [{"kimlik": "z", "is": "Beyan sunulması", "sure": {"miktar": 15, "birim": "gün"},
                  "baslangicOlayi": {"kod": "other", "etiket": "Başka olay"}}]
        k, _ = ck.dejure_tebligat_kayitlari({}, detay(isler), None, date(2026, 11, 28))
        out = ck.disa_aktar(k[0])
        self.assertEqual(out["islem"], "Beyan sunulması – son gün belirsiz, kontrol et")
        self.assertIsNone(out["sonGun"])

    def test_birim_bilinmiyorsa_hesap_yok(self):
        isler = [{"kimlik": "x2", "is": "Bir şey", "sure": {"miktar": 3, "birim": "iş günü"}}]
        k, ist = ck.dejure_tebligat_kayitlari({}, detay(isler), None, date(2026, 11, 28))
        self.assertEqual(ist, [])
        self.assertEqual(k[0]["durum"], "tur_belirsiz")


@unittest.skipUnless(shutil.which("node"), "node yok")
class Tekillestirme(unittest.TestCase):
    IS = {"kimlik": "is-1", "is": "Temyiz başvurusu", "sure": {"miktar": 2, "birim": "hafta"},
          "baslangicOlayi": {"kod": "teblig"}}

    def _iki_kopya(self):
        d1 = detay(isler=[dict(self.IS)])
        d2 = detay(isler=[dict(self.IS, kimlik="is-2")])
        d2["id"] = "teb-uydurma-2"  # De Jure aynı barkodu ikinci kez, başka kimlikle listeliyor
        k1, _ = ck.dejure_tebligat_kayitlari({}, d1, None, date(2026, 11, 28))
        k2, _ = ck.dejure_tebligat_kayitlari({}, d2, None, date(2026, 11, 28))
        return k1, k2

    def test_ayni_barkod_ayni_id(self):
        k1, k2 = self._iki_kopya()
        self.assertEqual(k1[0]["id"], k2[0]["id"])

    def test_tek_kayit_kalir(self):
        k1, k2 = self._iki_kopya()
        k1[0].update(durum="hesaplandi", son_gun="2026-12-15")
        k2[0].update(durum="hesaplandi", son_gun="2026-12-14")
        sonuc = ck.tekillestir(k1 + k2)
        self.assertEqual(len(sonuc), 1)
        self.assertEqual(sonuc[0]["son_gun"], "2026-12-14")  # temkinli: en erken son gün
        self.assertTrue(any("2 kez" in n for n in sonuc[0]["notlar"]))

    def test_hesaplanan_tercih_edilir(self):
        k1, k2 = self._iki_kopya()
        k1[0].update(durum="tur_belirsiz")
        k2[0].update(durum="hesaplandi", son_gun="2026-12-15")
        self.assertEqual(ck.tekillestir(k1 + k2)[0]["durum"], "hesaplandi")

    def test_issiz_kopya_duser(self):
        k1, _ = self._iki_kopya()
        issiz, _ = ck.dejure_tebligat_kayitlari({}, dict(detay(isler=[]), id="teb-uydurma-3"), None, date(2026, 11, 28))
        sonuc = ck.tekillestir(k1 + issiz)
        self.assertEqual(len(sonuc), 1)
        self.assertEqual(sonuc[0]["is"], "Temyiz başvurusu")

    def test_belirlenemedi_kopya_duser(self):
        k1, _ = self._iki_kopya()
        bel = [{"kimlik": "b", "is": "İş belirlenemedi", "sure": {"miktar": 2, "birim": "hafta"},
                "baslangicOlayi": {"kod": "unknown"}}]
        kb, _ = ck.dejure_tebligat_kayitlari({}, detay(bel), None, date(2026, 11, 28))
        sonuc = ck.tekillestir(k1 + kb)
        self.assertEqual([k["is"] for k in sonuc], ["Temyiz başvurusu"])

    def test_isli_hesaplanamayan_kalir(self):
        k1, _ = self._iki_kopya()
        diger = [{"kimlik": "d", "is": "Beyan sunulması", "sure": {"miktar": 15, "birim": "gün"},
                  "baslangicOlayi": {"kod": "other", "etiket": "Başka olay"}}]
        kd, _ = ck.dejure_tebligat_kayitlari({}, detay(diger), None, date(2026, 11, 28))
        self.assertEqual(len(ck.tekillestir(k1 + kd)), 2)

    def test_farkli_isler_ayri_kalir(self):
        d = detay(isler=[dict(self.IS), dict(self.IS, kimlik="is-9", **{"is": "Cevap dilekçesi"})])
        k, _ = ck.dejure_tebligat_kayitlari({}, d, None, date(2026, 11, 28))
        self.assertEqual(len(ck.tekillestir(k)), 2)

    def test_uzamasiz_son_gun_her_zaman_var(self):
        k1, _ = self._iki_kopya()
        self.assertIn("uzamasizSonGun", ck.disa_aktar(k1[0]))
        self.assertIsNone(ck.disa_aktar(k1[0])["uzamasizSonGun"])


def dava_detay(taraf_items, muvekkil_adlari=(), karsi_adlari=(), vekiller=(), durum="hazir", devam=False):
    return {
        "dosya": {"caseId": "uyd-1", "mahkeme": "Örnekköy 3. Asliye Hukuk Mahkemesi", "dosyaNo": "2099/7",
                  "dosyaTuru": "Hukuk Dava Dosyası", "durum": "Açık", "sonSenkron": "2026-11-28T10:00:00.000Z"},
        "taraflar": {"durum": durum, "count": len(taraf_items), "devamVar": devam, "items": taraf_items},
        "vekiller": {"items": list(vekiller)},
        "muvekkiller": {"kullanici": [{"adi": "DENEME AVUKAT", "unvan": "Davacı Vekili"}],
                        "items": [{"adi": a} for a in muvekkil_adlari],
                        "karsiTaraf": {"items": [{"adi": a} for a in karsi_adlari]} if karsi_adlari else None},
    }


class Taraflar(unittest.TestCase):
    OGE = {"caseId": "uyd-1", "mahkeme": "Örnekköy 3. Asliye Hukuk Mahkemesi", "dosyaNo": "2099/7",
           "sonSenkron": "2026-11-28T10:00:00.000Z", "avukatlar": ["Deneme Avukat"]}

    def test_avukat_turkce_harf_duyarsiz(self):
        self.assertTrue(ck.avukat_dosyasi_mi({"avukatlar": ["DENEME AVUKAT"]}, "Deneme Avukat"))
        self.assertTrue(ck.avukat_dosyasi_mi({"avukatlar": ["SERDAR DIVRAK"]}, "SERDAR DİVRAK"))
        self.assertFalse(ck.avukat_dosyasi_mi({"avukatlar": ["BAŞKA AVUKAT"]}, "DENEME AVUKAT"))
        self.assertTrue(ck.avukat_dosyasi_mi({"avukatlar": ["BAŞKA AVUKAT", "DENEME  AVUKAT"]}, "DENEME AVUKAT"))

    def test_taraf_kaydi_gruplar(self):
        d = dava_detay(
            [{"adi": "ÖRNEK A", "sifat": "Davacı", "muvekkil": True},
             {"adi": "ÖRNEK B", "sifat": "Davalı", "muvekkil": False},
             {"adi": "ÖRNEK C", "sifat": "Asli Müdahil", "muvekkil": False},
             {"adi": "ÖRNEK B", "sifat": "Davalı", "muvekkil": False}],
            muvekkil_adlari=["ÖRNEK A"], karsi_adlari=["ÖRNEK B"],
            vekiller=[{"adi": "DENEME AVUKAT", "kullanici": True, "temsilEttigi": [{"adi": "ÖRNEK A"}]},
                      {"adi": "KARŞI VEKİL", "kullanici": False, "temsilEttigi": [{"adi": "ÖRNEK B"}]}])
        k = ck.taraf_kaydi(self.OGE, d)
        self.assertEqual(k["esasNo"], "2099/7")
        self.assertEqual(k["tarafDurumu"], "hazir")
        self.assertEqual(k["muvekkiller"], [{"ad": "ÖRNEK A", "sifat": "Davacı"}])
        self.assertEqual(k["karsiTaraf"], [{"ad": "ÖRNEK B", "sifat": "Davalı"}])  # tekrar eden kayıt tek
        self.assertEqual(k["digerTaraflar"], [{"ad": "ÖRNEK C", "sifat": "Asli Müdahil"}])
        self.assertEqual(k["kullaniciUnvan"], "Davacı Vekili")
        self.assertEqual(k["vekiller"][0], {"ad": "DENEME AVUKAT", "buro": True, "temsil": ["ÖRNEK A"]})
        self.assertFalse(k["eksikSayfa"])

    def test_karsi_taraf_sifattan(self):
        # De Jure karsiTaraf listesi boşsa müvekkilin sıfatının karşıtı karşı taraf sayılır
        d = dava_detay(
            [{"adi": "ÖRNEK A", "sifat": "Davalı", "sifatKodu": "davali", "muvekkil": True},
             {"adi": "ÖRNEK B", "sifat": "Davacı", "sifatKodu": "davaci", "muvekkil": False},
             {"adi": "ÖRNEK C", "sifat": "Dahili Davalı", "sifatKodu": "davali", "muvekkil": False},
             {"adi": "ÖRNEK D", "sifat": "Asli Müdahil", "sifatKodu": "mudahil", "muvekkil": False}])
        k = ck.taraf_kaydi(self.OGE, d)
        self.assertEqual([t["ad"] for t in k["karsiTaraf"]], ["ÖRNEK B"])
        self.assertEqual([t["ad"] for t in k["digerTaraflar"]], ["ÖRNEK C", "ÖRNEK D"])

    def test_karsi_taraf_ad_yazim_farki(self):
        d = dava_detay([{"adi": "ÖRNEK A", "sifat": "Davacı", "muvekkil": True},
                        {"adi": "Örnek  B Ltd. Şti.", "sifat": "Davalı", "muvekkil": False}],
                       karsi_adlari=["ÖRNEK B LTD ŞTİ"])
        self.assertEqual([t["ad"] for t in ck.taraf_kaydi(self.OGE, d)["karsiTaraf"]], ["Örnek  B Ltd. Şti."])

    def test_detay_birlestir(self):
        ilk = dava_detay([{"adi": "ÖRNEK A", "sifat": "Davacı", "muvekkil": True}], devam=True)
        ilk["taraflar"]["sonrakiImlec"] = "i2"
        ek = {"taraflar": {"items": [{"adi": "ÖRNEK B", "sifat": "Davalı"}], "devamVar": False, "sonrakiImlec": None}}
        k = ck.taraf_kaydi(self.OGE, ck.detay_birlestir(ilk, ek))
        self.assertFalse(k["eksikSayfa"])
        self.assertEqual(len(k["muvekkiller"]) + len(k["karsiTaraf"]) + len(k["digerTaraflar"]), 2)

    def test_taraf_kaydi_bos(self):
        k = ck.taraf_kaydi(self.OGE, dava_detay([], durum="bos"))
        self.assertEqual(k["tarafDurumu"], "bos")
        self.assertEqual((k["muvekkiller"], k["karsiTaraf"], k["digerTaraflar"]), ([], [], []))

    def test_yenilenecekler_oncelik_ve_parti(self):
        simdi_ = datetime(2026, 11, 29, 3, 0, tzinfo=ck.timezone.utc)
        liste = [{"caseId": "yeni", "sonSenkron": "s1"},
                 {"caseId": "degisen", "sonSenkron": "s2"},
                 {"caseId": "bayat", "sonSenkron": "s3"},
                 {"caseId": "taze", "sonSenkron": "s4"}]
        onb = {"degisen": {"sonSenkron": "eski", "cekildi": "2026-11-29T02:00:00+00:00"},
               "bayat": {"sonSenkron": "s3", "cekildi": "2026-11-27T02:00:00+00:00"},
               "taze": {"sonSenkron": "s4", "cekildi": "2026-11-29T01:00:00+00:00"}}
        self.assertEqual(ck.yenilenecekler(liste, onb, simdi_, 10), ["yeni", "degisen", "bayat"])
        self.assertEqual(ck.yenilenecekler(liste, onb, simdi_, 2), ["yeni", "degisen"])
        self.assertEqual(ck.yenilenecekler(liste, onb, simdi_, 0), [])

    def test_taraf_bolumu_yalniz_guncel_liste(self):
        onb = {"a": {"kayit": {"mahkeme": "Örnekköy 2. Sulh Hukuk", "esasNo": "2099/10"}},
               "b": {"kayit": {"mahkeme": "Örnekköy 1. Sulh Hukuk", "esasNo": "2099/2"}},
               "eski": {"kayit": {"mahkeme": "Kaldırılmış", "esasNo": "2000/1"}}}
        out = ck.taraf_bolumu([{"caseId": "a"}, {"caseId": "b"}], onb)
        self.assertEqual([k["esasNo"] for k in out], ["2099/2", "2099/10"])


class Kapsam(unittest.TestCase):
    LISTE = [
        {"caseId": "k1", "avukatlar": ["DENEME AVUKAT"], "muvekkiller": ["ÖRNEK MÜVEKKİL A.Ş."],
         "mahkeme": "Örnekköy 1. Asliye Ticaret Mahkemesi", "dosyaNo": "2099/1"},
        {"caseId": "k2", "avukatlar": ["BAŞKA AVUKAT", "DENEME AVUKAT"], "muvekkiller": ["X"],
         "mahkeme": "Örnekköy 2. Asliye Hukuk Mahkemesi", "dosyaNo": "2099/2"},
        # yalnız başka avukat, müvekkil avukatın müvekkili (yazım farkıyla) -> dahil
        {"caseId": "k3", "avukatlar": ["BAŞKA AVUKAT"], "muvekkiller": ["Örnek Müvekkil A.Ş"],
         "mahkeme": "Örnekköy 3. İcra Dairesi", "dosyaNo": "2099/3"},
        # yalnız başka avukat, müvekkil avukatın kendisi (ör. ihalenin feshi) -> dahil
        {"caseId": "k4", "avukatlar": ["BAŞKA AVUKAT"], "muvekkiller": ["Deneme Avukat"],
         "mahkeme": "Örnekköy 3. İcra Hukuk Mahkemesi", "dosyaNo": "2099/4"},
        # yalnız başka avukat, ilgisiz müvekkil -> hariç
        {"caseId": "k5", "avukatlar": ["BAŞKA AVUKAT"], "muvekkiller": ["İLGİSİZ KİŞİ"],
         "mahkeme": "Örnekköy 7. Aile Mahkemesi", "dosyaNo": "2099/5"},
        # büro kullanıcısı bilinmiyor -> ikisinde de yok
        {"caseId": "k6", "avukatlar": [], "muvekkiller": [], "mahkeme": "Örnekköy 9. Ağır Ceza", "dosyaNo": "2099/6"},
    ]

    def test_kapsam_sec(self):
        dahil, haric = ck.kapsam_sec(self.LISTE, "DENEME AVUKAT")
        self.assertEqual(sorted(o["caseId"] for o in dahil), ["k1", "k2", "k3", "k4"])
        self.assertEqual([o["caseId"] for o in haric], ["k5"])

    def test_kayit_filtresi(self):
        _, haric = ck.kapsam_sec(self.LISTE, "DENEME AVUKAT")
        anahtar = {ck.dosya_anahtari(o["mahkeme"], o["dosyaNo"]) for o in haric}
        self.assertFalse(ck.kayit_kapsamda_mi({"mahkeme": "Örnekköy 7 Aile Mahkemesi", "esas_no": "2099/05"}, anahtar))
        self.assertTrue(ck.kayit_kapsamda_mi({"mahkeme": "Örnekköy 3. İcra Hukuk Mahkemesi", "esas_no": "2099/4"}, anahtar))
        self.assertTrue(ck.kayit_kapsamda_mi({"mahkeme": "Bilinmeyen Mahkeme", "esas_no": "2099/99"}, anahtar))


class BotTarafAkisi(unittest.TestCase):
    """taraflari_guncelle: De Jure hatasında önbellek korunur, ajanda çıktısı durmaz."""

    def setUp(self):
        import ajanda_botu as ab
        self.ab = ab

    class SahteDJ:
        def __init__(self, liste, hata_id=None, liste_hata=False):
            self.liste, self.hata_id, self.liste_hata, self.cagrilar = liste, hata_id, liste_hata, []

        def call(self, arac, **a):
            self.cagrilar.append((arac, a))
            if arac == "list_cases":
                if self.liste_hata:
                    raise RuntimeError("baglanti yok")
                return {"items": self.liste, "sonrakiImlec": None, "veriDurumu": {"durum": "hazir"}}
            if arac == "get_case_details":
                if a["caseId"] == self.hata_id:
                    raise RuntimeError("zaman asimi")
                return dava_detay([{"adi": "ÖRNEK A", "sifat": "Davacı", "muvekkil": True}], muvekkil_adlari=["ÖRNEK A"])
            raise AssertionError(arac)

    def test_filtre_ve_hata_toleransi(self):
        liste = [{"caseId": "c1", "sonSenkron": "s", "avukatlar": ["DENEME AVUKAT"], "mahkeme": "Örnekköy 1. Sulh Hukuk", "dosyaNo": "2099/1"},
                 {"caseId": "c2", "sonSenkron": "s", "avukatlar": ["BAŞKA AVUKAT"], "mahkeme": "Örnekköy 2. Sulh Hukuk", "dosyaNo": "2099/2"},
                 {"caseId": "c3", "sonSenkron": "s", "avukatlar": ["BAŞKA AVUKAT", "DENEME AVUKAT"], "mahkeme": "Örnekköy 3. Sulh Hukuk", "dosyaNo": "2099/3"},
                 {"caseId": "c4", "sonSenkron": "s", "avukatlar": ["DENEME AVUKAT"], "mahkeme": "Örnekköy 4. Sulh Hukuk", "dosyaNo": "2099/4"}]
        eski = self.ab.TARAF_AVUKAT
        self.ab.TARAF_AVUKAT = "DENEME AVUKAT"
        try:
            dj, hatalar = self.SahteDJ(liste, hata_id="c4"), []
            onb = self.ab.taraflari_guncelle(dj, {"liste": [], "dosyalar": {"silinen": {"kayit": {}}}}, hatalar)
        finally:
            self.ab.TARAF_AVUKAT = eski
        self.assertEqual(sorted(onb["dosyalar"]), ["c1", "c3"])  # c2 yalnız başka avukat; c4 hata, sonra denenir
        self.assertEqual(len(hatalar), 1)
        self.assertIn("get_case_details", hatalar[0])
        self.assertNotIn("silinen", onb["dosyalar"])
        self.assertEqual(onb["haric"], [ck.dosya_anahtari("Örnekköy 2. Sulh Hukuk", "2099/2")])

    def test_liste_hatasinda_onbellek_korunur(self):
        onb0 = {"liste": [{"caseId": "c1"}], "dosyalar": {"c1": {"kayit": {"mahkeme": "M", "esasNo": "2099/1"}}}}
        hatalar = []
        onb = self.ab.taraflari_guncelle(self.SahteDJ([], liste_hata=True), onb0, hatalar)
        self.assertEqual(ck.taraf_bolumu(onb["liste"], onb["dosyalar"]), [{"mahkeme": "M", "esasNo": "2099/1"}])
        self.assertIn("taraf listesi", hatalar[0])


class UygulamaMotoru(unittest.TestCase):
    def test_sartname_tablosu(self):
        istek = [{"baslangic": "2026-07-15", "miktar": 2, "birim": "hafta", "mahkeme": "Örnekköy 1. Asliye Hukuk Mahkemesi"},
                 {"baslangic": "2026-07-25", "miktar": 15, "birim": "gun", "mahkeme": "Örnekköy 1. Ağır Ceza Mahkemesi"},
                 {"baslangic": "2026-07-24", "miktar": 7, "birim": "gun", "mahkeme": "Örnekköy 3. İcra Dairesi"}]
        r = subprocess.run(["node", str(BOT / "motor_kopru.mjs")], input=json.dumps(istek), capture_output=True,
                           text=True, encoding="utf-8", timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads(r.stdout)
        self.assertEqual((out[0]["rejim"], out[0]["end"], out[0]["rawEnd"]), ("HMK", "2026-09-07", "2026-07-29"))
        self.assertEqual((out[1]["rejim"], out[1]["end"]), ("CMK", "2026-09-03"))
        self.assertEqual((out[2]["rejim"], out[2]["end"]), ("ICRA_DAIRE", "2026-07-31"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
