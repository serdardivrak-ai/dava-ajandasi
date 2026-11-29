"""bot/taraf_rehberi.py için uçtan uca testler (uydurma fixture'lar)."""

from __future__ import annotations

import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import taraf_rehberi as tr  # noqa: E402


BUGUN = "2026-11-29"


def _sureler_fixture() -> dict:
    """Dört uydurma dosya: açık, arşiv+açık süre, arşiv+geçmiş süre, çok müvekkilli."""
    return {
        "surum": 1,
        "uretim": "2026-11-28T20:00:00+03:00",
        "kayitlar": [
            {"mahkeme": "Örnek 1. Asliye Hukuk Mahkemesi", "esasNo": "2026/5", "sonGun": "2026-12-15", "durum": "hesaplandi"},
            {"mahkeme": "Örnek 2. İş Mahkemesi", "esasNo": "2026/77", "sonGun": "2026-10-01", "durum": "hesaplandi"},
            {"mahkeme": "Örnek 3. Asliye Ceza Mahkemesi", "esasNo": "2026.88", "durum": "durusma", "tarih": "2027-01-10"},
        ],
        "taraflar": [
            {
                "mahkeme": "Örnek 1. Asliye Hukuk Mahkemesi", "esasNo": "2026/5",
                "uyapDurumu": "Açık", "takip": "Aktif", "dosyaTuru": "Hukuk Dava Dosyası",
                "muvekkiller": [{"ad": "Örnek Müvekkil A.Ş.", "sifat": "Davacı"}],
                "karsiTaraf": [{"ad": "Örnek Karşı Ltd.", "sifat": "Davalı"}],
                "digerTaraflar": [{"ad": "Örnek Üçüncü", "sifat": "Fer'i Müdahil"}],
                "vekiller": [{"ad": "Av. Örnek Vekil", "buro": True, "temsil": []}],
            },
            {
                "mahkeme": "ÖRNEK 2 İŞ MAH.", "esasNo": "2026/77",
                "uyapDurumu": "KARARA ÇIKMIŞ", "takip": "Arşiv",
                "muvekkiller": [{"ad": "Ali Örnek", "sifat": "Davacı"}],
                "karsiTaraf": [], "digerTaraflar": [], "vekiller": [],
            },
            {
                "mahkeme": "Örnek 3. Asliye Ceza Mahkemesi", "esasNo": "2026/88",
                "uyapDurumu": "Kapalı", "takip": "Arşiv",
                "muvekkiller": [{"ad": "Veli Örnek", "sifat": "Sanık"}],
                "karsiTaraf": [], "digerTaraflar": [], "vekiller": [],
            },
            {
                "mahkeme": "Örnek 5. Aile Mahkemesi", "esasNo": "2026/301",
                "uyapDurumu": "Arşivde", "takip": "Arşiv",
                "muvekkiller": [
                    {"ad": "Ayşe Örnek", "sifat": "Davacı"},
                    {"ad": "Mehmet Örnek", "sifat": "Davalı"},
                ],
                "karsiTaraf": [], "digerTaraflar": [], "vekiller": [],
            },
        ],
    }


ARSIV_TSV = (
    "Mahkeme\tEsas No\tKod\tMkod\tKart\tKlasör\n"
    "ÖRNEK 1 ASLİYE HUKUK MAH.\t2026.5\tM0001-D001\tM0001\thttps://drive.example/kart1\thttps://drive.example/klasor1\n"
    "Örnek 2. İş Mahkemesi\t2026/77\tM0002-D002\tM0002\thttps://drive.example/kart2\thttps://drive.example/klasor2\n"
)

KIMLIK_TSV = (
    "muvekkil_ad\tmkod\ttur\ttckn\tvkn\tvergi_dairesi\tvekaletnameler\t"
    "noter\tnoter_no\ttarih\tyevmiye\tavukatlar\tkaynak_dosya\tkimlik_durumu\tnot\n"
    "Örnek Müvekkil A.Ş.\tM0001\tKurum\t\t1234567890\tÖrnek Vergi Dairesi\tvek1.pdf\t"
    "Örnek 1. Noterliği\t123\t2026-01-10\t4567\tÖrnek Avukat B\tvek1.pdf\tBulundu\t\n"
    "Ali Örnek\tM0002\tKişi\t10000000146\t\t\tvek2.pdf\t\t\t\t\t\tvek2.pdf\tBulundu\t\n"
    "Veli Örnek\tM0003\tKişi\t\t\t\tvek3.pdf\t\t\t\t\t\tvek3.pdf\tBulunamadı\tnoter=Eski Noter; tarih=2025-12-01; yevmiye=99\n"
)


class TestTarafRehberi(unittest.TestCase):
    def _yaz(self, d: Path) -> tuple[Path, Path, Path]:
        sureler = d / "otomatik-sureler.json"
        sureler.write_text(json.dumps(_sureler_fixture(), ensure_ascii=False), encoding="utf-8")
        arsiv = d / "Dava_Arsiv_Listesi.tsv"
        arsiv.write_text(ARSIV_TSV, encoding="utf-8")
        kimlik = d / "aktif-muvekkil-kimlik.tsv"
        kimlik.write_text(KIMLIK_TSV, encoding="utf-8")
        return sureler, arsiv, kimlik

    def test_sutunlar_ve_satirlar(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler, arsiv, kimlik = self._yaz(d)
            basliklar, satirlar, ozet = tr.uret(sureler, arsiv, kimlik, bugun=BUGUN)

            self.assertEqual(basliklar[:11], tr.ESKI_SUTUNLAR)
            self.assertEqual(len(basliklar), 26)
            self.assertEqual(basliklar[11:], tr.YENI_SUTUNLAR)
            self.assertEqual(len(satirlar), 4)
            self.assertEqual(ozet, {"satir": 4, "aktif": 2, "arsiv": 2})

            by_esas = {r[2]: r for r in satirlar}
            i = {h: n for n, h in enumerate(basliklar)}
            self.assertEqual(by_esas["2026/5"][i["Noter"]], "Örnek 1. Noterliği")
            self.assertEqual(by_esas["2026/5"][i["Noter No"]], "123")
            self.assertEqual(by_esas["2026/5"][i["Vekâletname Tarihi"]], "2026-01-10")
            self.assertEqual(by_esas["2026/5"][i["Yevmiye No"]], "4567")
            self.assertEqual(by_esas["2026/5"][i["Diğer Avukatlar"]], "Örnek Avukat B")
            # Eski E2 çıktısında ayrı sütun yoksa `not` alanından okunur.
            self.assertEqual(by_esas["2026/88"][i["Noter"]], "Eski Noter")

            # 2026/5: açık dosya, arşiv TSV eşleşmesi (nokta + Mah. kısaltması)
            self.assertEqual(by_esas["2026/5"][0], "M0001-D001")
            self.assertEqual(by_esas["2026/5"][12], "M0001")
            self.assertEqual(by_esas["2026/5"][13], "https://drive.example/kart1")
            self.assertEqual(by_esas["2026/5"][11], "Evet")
            self.assertEqual(by_esas["2026/5"][3], "Örnek Müvekkil A.Ş.")
            self.assertEqual(by_esas["2026/5"][6], "Örnek Karşı Ltd. (Davalı)")
            self.assertEqual(by_esas["2026/5"][7], "Örnek Üçüncü (Fer'i Müdahil)")
            self.assertEqual(by_esas["2026/5"][5], "Av. Örnek Vekil")
            self.assertEqual(by_esas["2026/5"][10], "De Jure")

            # 2026/77: KARARA ÇIKMIŞ ama son gün 2026-10-01 geçmiş -> arşiv
            self.assertEqual(by_esas["2026/77"][11], "Hayır")
            # 2026/88: Kapalı ama ileri tarihli duruşma -> aktif
            self.assertEqual(by_esas["2026/88"][11], "Evet")
            # 2026/301: arşiv + çok müvekkil, ' ; ' ile
            self.assertEqual(by_esas["2026/301"][3], "Ayşe Örnek ; Mehmet Örnek")
            self.assertEqual(by_esas["2026/301"][4], "Davacı ; Davalı")

    def test_kimlik_sutunlari_sadece_aktif_dosyalarda_dolar(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler, arsiv, kimlik = self._yaz(d)
            _, satirlar, _ = tr.uret(sureler, arsiv, kimlik, bugun=BUGUN)
            by_esas = {r[2]: r for r in satirlar}

            self.assertEqual(by_esas["2026/5"][15], "Kurum")
            self.assertEqual(by_esas["2026/5"][17], "1234567890")
            self.assertEqual(by_esas["2026/5"][18], "Örnek Vergi Dairesi")
            self.assertEqual(by_esas["2026/5"][25], "Bulundu")
            # Aktif ceza dosyasının kimlik kaydı yok: durum "Bulunamadı", numara boş.
            self.assertEqual(by_esas["2026/88"][25], "Bulunamadı")
            self.assertEqual(by_esas["2026/88"][16], "")
            # Arşiv dosyaya --kimlik verilse bile hiç kimlik sütunu yazılmaz.
            self.assertEqual(by_esas["2026/77"][25], "")

    def test_kuru_yazmaz_ve_atomik_cikti(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler, arsiv, _ = self._yaz(d)
            cikti = d / "cikti" / "dava-taraflari.csv"

            rc = tr.main(["--sureler", str(sureler), "--arsiv-listesi", str(arsiv),
                          "--cikti", str(cikti), "--kuru", "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            self.assertFalse(cikti.exists())

            rc = tr.main(["--sureler", str(sureler), "--arsiv-listesi", str(arsiv),
                          "--cikti", str(cikti), "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            with cikti.open(encoding="utf-8", newline="") as fh:
                satirlar = list(csv.reader(fh))
            self.assertEqual(len(satirlar), 5)
            self.assertEqual(satirlar[0], tr.SUTUNLAR)
            self.assertEqual(list((d / "cikti").glob(".*")), [])

    def test_on_payiz_dususte_yazmaz(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler, arsiv, _ = self._yaz(d)
            cikti = d / "dava-taraflari.csv"
            # Önceki çıktı 10 satır; yeni 4 satır -> %60 düşüş -> yazılmaz.
            with cikti.open("w", encoding="utf-8", newline="") as fh:
                w = csv.writer(fh)
                w.writerow(tr.SUTUNLAR)
                for i in range(10):
                    w.writerow([f"M{i}-D{i}", "Örnek Mahkeme", f"2026/{i}", "Örnek Müvekkil"] + [""] * 17)

            rc = tr.main(["--sureler", str(sureler), "--arsiv-listesi", str(arsiv),
                          "--cikti", str(cikti), "--tarih", BUGUN])
            self.assertEqual(rc, 3)
            with cikti.open(encoding="utf-8", newline="") as fh:
                self.assertEqual(len(list(csv.reader(fh))), 11)


if __name__ == "__main__":
    unittest.main()


class ArsivListesiOpsiyonelTestleri(unittest.TestCase):
    """DUZELT-AJAN-3 madde 4: `--arsiv-listesi` verilmeden rehber yazılır; Mkod/Kart boş."""

    def test_arsiv_listesi_verilmeden_yazilir_mkod_kart_bos(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler = d / "otomatik-sureler.json"
            sureler.write_text(json.dumps(_sureler_fixture(), ensure_ascii=False), encoding="utf-8")
            cikti = d / "dava-taraflari.csv"

            rc = tr.main(["--sureler", str(sureler), "--cikti", str(cikti), "--tarih", BUGUN])

            self.assertEqual(rc, 0)
            self.assertTrue(cikti.exists(), "arşiv listesi olmadan rehber yazılmalı")
            with cikti.open(encoding="utf-8-sig", newline="") as fh:
                rows = list(csv.reader(fh))
            self.assertEqual(rows[0], tr.SUTUNLAR)
            self.assertGreaterEqual(len(rows), 2)
            hdr = rows[0]
            mkod_i = hdr.index("Mkod")
            kart_i = hdr.index("Kart")
            klasor_i = hdr.index("Klasör")
            kod_i = hdr.index("Kod")
            for satir in rows[1:]:
                self.assertEqual(satir[mkod_i], "", "Mkod boş kalmalı")
                self.assertEqual(satir[kart_i], "", "Kart boş kalmalı")
                self.assertEqual(satir[klasor_i], "", "Klasör boş kalmalı")
                self.assertEqual(satir[kod_i], "", "Kod boş kalmalı")


class ArsivListesiKucukEksiklikTestleri(unittest.TestCase):
    """Küçük eksiklikleri kapat: boş `--arsiv-listesi`, kimlik opsiyonel, dosya yoksa hata + çıktı değişmez."""

    def _sureler(self, d: Path) -> Path:
        sureler = d / "otomatik-sureler.json"
        sureler.write_text(json.dumps(_sureler_fixture(), ensure_ascii=False), encoding="utf-8")
        return sureler

    def test_arsiv_listesi_bos_dizge_verilince_arsivsiz_yazilir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler = self._sureler(d)
            cikti = d / "dava-taraflari.csv"
            rc = tr.main(["--sureler", str(sureler), "--cikti", str(cikti),
                          "--arsiv-listesi", "", "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            self.assertTrue(cikti.exists())
            with cikti.open(encoding="utf-8-sig", newline="") as fh:
                rows = list(csv.reader(fh))
            hdr = rows[0]
            for satir in rows[1:]:
                self.assertEqual(satir[hdr.index("Mkod")], "")
                self.assertEqual(satir[hdr.index("Kart")], "")

    def test_kimlik_verilmezse_kimlik_sutunlari_bos_ama_rehber_yazilir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler = self._sureler(d)
            cikti = d / "dava-taraflari.csv"
            rc = tr.main(["--sureler", str(sureler), "--cikti", str(cikti), "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            with cikti.open(encoding="utf-8-sig", newline="") as fh:
                rows = list(csv.reader(fh))
            hdr = rows[0]
            for kim in ("Müvekkil Tür", "Müvekkil TCKN", "Müvekkil VKN", "Vergi Dairesi", "Vekâletname", "Kimlik Durumu"):
                self.assertTrue(all(r[hdr.index(kim)] == "" for r in rows[1:]), kim)

    def test_arsiv_listesi_dosya_yoksa_rc2_ve_onceki_cikti_korunur(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler = self._sureler(d)
            cikti = d / "dava-taraflari.csv"
            cikti.write_text("ONCEKI-ICERIK\n", encoding="utf-8")
            rc = tr.main(["--sureler", str(sureler), "--cikti", str(cikti),
                          "--arsiv-listesi", str(d / "YOK-Dava_Arsiv_Listesi.tsv"), "--tarih", BUGUN])
            self.assertEqual(rc, 2)
            self.assertEqual(cikti.read_text(encoding="utf-8"), "ONCEKI-ICERIK\n", "çıktı değiştirilmemeli")

    def test_oku_arsiv_listesi_yoksa_FileNotFoundError(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                tr.oku_arsiv_listesi(Path(tmp) / "YOK.tsv")
        self.assertEqual(tr.oku_arsiv_listesi(None), {})


class KimlikDosyaYokTestleri(unittest.TestCase):
    """Küçük eksiklik: `--kimlik` verilen ama dosya yoksa rc=2, çıktı korunur; `oku_kimlik(None)->{}`, yok→FileNotFoundError."""

    def test_kimlik_dosya_yoksa_rc2_ve_onceki_cikti_korunur(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            sureler = d / "otomatik-sureler.json"
            sureler.write_text(json.dumps(_sureler_fixture(), ensure_ascii=False), encoding="utf-8")
            cikti = d / "dava-taraflari.csv"
            cikti.write_text("ONCEKI-ICERIK\n", encoding="utf-8")
            rc = tr.main(["--sureler", str(sureler), "--cikti", str(cikti),
                          "--kimlik", str(d / "YOK-kimlik.tsv"), "--tarih", BUGUN])
            self.assertEqual(rc, 2)
            self.assertEqual(cikti.read_text(encoding="utf-8"), "ONCEKI-ICERIK\n")

    def test_oku_kimlik_none_ve_yok(self) -> None:
        self.assertEqual(tr.oku_kimlik(None), {})
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):
                tr.oku_kimlik(Path(tmp) / "YOK.tsv")
