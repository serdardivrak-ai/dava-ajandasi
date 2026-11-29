"""bot/vekaletname_kimlik.py için uçtan uca testler (uydurma PDF'ler betikle üretilir)."""

from __future__ import annotations

import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import vekaletname_kimlik as vk  # noqa: E402

BUGUN = "2026-11-29"
TCKN1 = "10000000146"
TCKN2 = "20000000282"
VKN1 = "1234567890"


def _esc(s: str) -> str:
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _pdf_yaz(yol: Path, satirlar: list[str]) -> None:
    """Harici kütüphane kullanmadan, metin katmanlı geçerli bir PDF yazar."""
    stream = "".join(f"BT /F1 10 Tf 40 800 Td ({_esc(s)}) Tj ET\n" for s in satirlar).encode("latin-1")
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for i, obj in enumerate(objs, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n".encode() + b"0000000000 65535 f \n"
    for off in offsets[1:]:
        out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    yol.write_bytes(out)


INDEKS_BASLIK = (
    "dosya\tsayfalar\tsha8\tad_tam\tkisi_kurum\trol\tdiger_vekil_edenler\tnoter\ttarih\tyevmiye\t"
    "avukatlar\tyetki\ttckn_var\tm_kodu\teslesme\tmukerrer_grup\tokuma\tnot\tbelge_turu\n"
)


def _indeks_satiri(dosya: str, ad: str, mkod: str, tur: str = "VEKALETNAME") -> str:
    return (f"{dosya}\t1\tabc12345\t{ad}\t{'Kurum' if 'Kurum' in ad else 'Kişi'}\tDavacı\t\t"
            f"Ornek Noter\t01.12.2025\t12345\tAv. Ornek\tyetki\t1\t{mkod}\t\t0\t\t\t{tur}\n")


class TestVekaletnameKimlik(unittest.TestCase):
    def _kur(self, d: Path) -> tuple[Path, Path, Path]:
        """Vekâletname klasörü, süre JSON'u, çıktı yolu."""
        klasor = d / "Vekaletnameler"
        klasor.mkdir(parents=True)
        araclar = klasor / "_araclar"
        araclar.mkdir()
        sureler = d / "otomatik-sureler.json"
        taraflar = [
            ("Ornek Muvekkil A.S.", "Açık"),
            ("Ornek Kurum A.S.", "Açık"),
            ("Iki Kisi", "Açık"),
            ("Azil Muv", "Açık"),
            ("Gecersiz Muv", "Açık"),
            ("Pasif Muv", "Kapalı"),
        ]
        sureler.write_text(json.dumps({
            "surum": 1, "kayitlar": [],
            "taraflar": [
                {"mahkeme": f"Ornek {i}. Mahkemesi", "esasNo": f"2026/{i}",
                 "uyapDurumu": durum, "muvekkiller": [{"ad": ad, "sifat": "Davacı"}]}
                for i, (ad, durum) in enumerate(taraflar, 1)
            ],
        }, ensure_ascii=False), encoding="utf-8")

        _pdf_yaz(klasor / "v1.pdf", [
            "VEKALETNAME", "Muvekkil: Ornek Muvekkil A.S.", f"TCKN: {TCKN1}",
            "Noter: Ornek Noter", "Noter No: 123", "Tarih: 01.12.2025", "Yevmiye: 12345",
        ])
        _pdf_yaz(klasor / "v2.pdf", [
            "VEKALETNAME", "Muvekkil: Ornek Kurum A.S.", f"Vergi No / VKN: {VKN1}",
            "Vergi Dairesi: Ornek Vergi Dairesi", "Noter: Ornek Noter", "Tarih: 02.12.2025",
        ])
        _pdf_yaz(klasor / "v3.pdf", [
            "VEKALETNAME", "Muvekkiller: Iki Kisi ve Diger Kisi",
            f"TCKN: {TCKN1} ve TCKN: {TCKN2}", "Noter: Ornek Noter",
        ])
        _pdf_yaz(klasor / "v4.pdf", ["AZILNAME", "Muvekkil: Azil Muv", f"TCKN: {TCKN1}"])
        _pdf_yaz(klasor / "v5.pdf", ["VEKALETNAME", "Muvekkil: Gecersiz Muv", "TCKN: 12345678901"])

        indeks = INDEKS_BASLIK + "".join([
            _indeks_satiri("v1.pdf", "Ornek Muvekkil A.S.", "M0001"),
            _indeks_satiri("v2.pdf", "Ornek Kurum A.S.", "M0002"),
            _indeks_satiri("v3.pdf", "Iki Kisi", "M0003"),
            _indeks_satiri("v4.pdf", "Azil Muv", "M0004", "AZILNAME"),
            _indeks_satiri("v5.pdf", "Gecersiz Muv", "M0005"),
            _indeks_satiri("v6.pdf", "Pasif Muv", "M0006"),
        ])
        (klasor / "VEKALETNAME_INDEKS.tsv").write_text(indeks, encoding="utf-8")
        return klasor, sureler, araclar / "aktif-muvekkil-kimlik.tsv"

    def _oku_cikti(self, yol: Path) -> dict[str, dict]:
        with yol.open(encoding="utf-8", newline="") as fh:
            return {r["muvekkil_ad"]: r for r in csv.DictReader(fh, delimiter="\t")}

    def test_tckn_kontrol_hanesi(self) -> None:
        self.assertTrue(vk.tckn_gecerli_mi(TCKN1))
        self.assertTrue(vk.tckn_gecerli_mi(TCKN2))
        self.assertFalse(vk.tckn_gecerli_mi("12345678901"))
        self.assertFalse(vk.tckn_gecerli_mi("0" + TCKN1[1:]))

    def test_cikarim_ve_durumlar(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            klasor, sureler, cikti = self._kur(d)
            rc = vk.main(["--vekaletname-klasoru", str(klasor), "--sureler", str(sureler),
                          "--cikti", str(cikti), "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            satirlar = self._oku_cikti(cikti)
            self.assertEqual(set(satirlar), {
                "Ornek Muvekkil A.S.", "Ornek Kurum A.S.", "Iki Kisi", "Azil Muv", "Gecersiz Muv",
            })  # Pasif Muv okunmaz

            s = satirlar["Ornek Muvekkil A.S."]
            self.assertEqual(s["kimlik_durumu"], "Bulundu")
            self.assertEqual(s["tckn"], TCKN1)
            self.assertEqual(s["mkod"], "M0001")
            self.assertEqual(s["kaynak_dosya"], "v1.pdf")
            self.assertEqual(s["noter"], "Ornek Noter")
            self.assertEqual(s["noter_no"], "123")
            self.assertEqual(s["tarih"], "01.12.2025")
            self.assertEqual(s["yevmiye"], "12345")
            self.assertEqual(s["avukatlar"], "Av. Ornek")
            self.assertIn("noter=Ornek Noter", s["not"])
            self.assertIn("tarih=01.12.2025", s["not"])
            self.assertIn("yevmiye=12345", s["not"])

            k = satirlar["Ornek Kurum A.S."]
            self.assertEqual(k["tur"], "Kurum")
            self.assertEqual(k["vkn"], VKN1)
            self.assertEqual(k["vergi_dairesi"], "Ornek Vergi Dairesi")

            self.assertEqual(satirlar["Iki Kisi"]["kimlik_durumu"], "Çelişkili")
            self.assertEqual(satirlar["Azil Muv"]["kimlik_durumu"], "Bulunamadı")
            self.assertEqual(satirlar["Gecersiz Muv"]["kimlik_durumu"], "Bulunamadı")
            self.assertEqual(satirlar["Gecersiz Muv"]["tckn"], "")

    def test_kart_dolu_alan_ezilmez(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            klasor, sureler, cikti = self._kur(d)
            kart = d / "M0001 README.md"
            kart.write_text("---\nid: M0001\ntckn: 99999999999\nad: Ornek Muvekkil A.S.\n---\n# M0001\n", encoding="utf-8")
            onceki = kart.read_text(encoding="utf-8")
            rc = vk.main(["--vekaletname-klasoru", str(klasor), "--sureler", str(sureler),
                          "--cikti", str(cikti), "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            self.assertEqual(kart.read_text(encoding="utf-8"), onceki)
            self.assertEqual(self._oku_cikti(cikti)["Ornek Muvekkil A.S."]["kimlik_durumu"], "Çelişkili")

    def test_kart_bos_alani_doldurur(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            klasor, sureler, cikti = self._kur(d)
            kart = d / "M0001 README.md"
            kart.write_text("---\nid: M0001\ntckn:\n---\n# M0001\n", encoding="utf-8")
            vk.main(["--vekaletname-klasoru", str(klasor), "--sureler", str(sureler),
                     "--cikti", str(cikti), "--tarih", BUGUN])
            self.assertIn(f"tckn: {TCKN1}", kart.read_text(encoding="utf-8"))

    def test_kuru_hicbir_sey_yazmaz(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            klasor, sureler, cikti = self._kur(d)
            kart = d / "M0001 README.md"
            kart.write_text("---\nid: M0001\ntckn:\n---\n# M0001\n", encoding="utf-8")
            onceki = kart.read_text(encoding="utf-8")
            rc = vk.main(["--vekaletname-klasoru", str(klasor), "--sureler", str(sureler),
                          "--cikti", str(cikti), "--kuru", "--tarih", BUGUN])
            self.assertEqual(rc, 0)
            self.assertFalse(cikti.exists())
            self.assertEqual(kart.read_text(encoding="utf-8"), onceki)

    def test_okunamayan_pdf_icinkimlik_durumu(self) -> None:
        from unittest.mock import patch

        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            klasor, _, _ = self._kur(d)
            with patch.object(vk, "_pdf_dahili", return_value=""), \
                 patch.object(vk, "_pdf_pdftotext", return_value=""), \
                 patch.object(vk, "_pdf_pypdf", return_value=""), \
                 patch.object(vk, "_pdf_ocr", return_value=""):
                metin, kaynak = vk.pdf_okuma(klasor / "v1.pdf")
                self.assertEqual((metin, kaynak), ("", "yok"))
                sonuc = vk._kimlik_durumu_ve_degerler("Ornek Muvekkil A.S.", klasor, vk.oku_indeks(klasor))
                self.assertEqual(sonuc["kimlik_durumu"], "Okunamadı")
                self.assertIn("OCR yok", sonuc["not"])

    def test_pdf_metni_yerel_okunur(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            yol = Path(tmp) / "deneme.pdf"
            _pdf_yaz(yol, ["Satir bir", "Satir iki"])
            metin, kaynak = vk.pdf_okuma(yol)
            self.assertEqual(kaynak, "metin")
            self.assertIn("Satir bir", metin)
            self.assertIn("Satir iki", metin)


if __name__ == "__main__":
    unittest.main()
