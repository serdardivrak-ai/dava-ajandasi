"""bot/aktiflik.py için birim testleri (tamamen uydurma veriler)."""

from __future__ import annotations

import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import aktiflik as ak  # noqa: E402


class TestAktiflik(unittest.TestCase):
    BUGUN = date(2026, 11, 29)

    def test_acik_durum_her_zaman_aktif(self) -> None:
        for durum in ("Açık", "Derdest", "İstinaf", "", None):
            with self.subTest(durum=durum):
                self.assertTrue(ak.dosya_aktif_mi({"uyapDurumu": durum or ""}, [], bugun=self.BUGUN))

    def test_arsiv_onekleri_turkce_buyuk_kucuk_harf_duyarsiz(self) -> None:
        for durum in ("Karara Çıkmış", "KARARA ÇIKMIŞ", "kapalı", "KAPALI", "Arşivde", "ARŞİVDE"):
            with self.subTest(durum=durum):
                self.assertFalse(ak.dosya_aktif_mi({"uyapDurumu": durum}, [], bugun=self.BUGUN))

    def test_arsivde_acik_sure_aktif_yapar(self) -> None:
        dosya = {"uyapDurumu": "Karara Çıkmış"}
        self.assertTrue(ak.dosya_aktif_mi(dosya, [{"sonGun": "2026-11-29"}], bugun=self.BUGUN))
        self.assertTrue(ak.dosya_aktif_mi(dosya, [{"sonGun": "2027-01-05"}], bugun=self.BUGUN))
        self.assertFalse(ak.dosya_aktif_mi(dosya, [{"sonGun": "2026-11-28"}], bugun=self.BUGUN))

    def test_arsivde_ileri_tarihli_durusma_aktif_yapar(self) -> None:
        dosya = {"uyapDurumu": "arşivde"}
        self.assertTrue(ak.dosya_aktif_mi(dosya, [{"durum": "durusma", "tarih": "2026-12-02"}], bugun=self.BUGUN))
        self.assertFalse(ak.dosya_aktif_mi(dosya, [{"durum": "durusma", "tarih": "2026-10-02"}], bugun=self.BUGUN))

    def test_karismis_kayitlarda_biri_bile_aciksa_aktif(self) -> None:
        dosya = {"uyapDurumu": "KAPALI"}
        isler = [
            {"sonGun": "2026-01-01"},
            {"durum": "durusma", "tarih": "2026-01-02"},
            {"sonGun": "2027-03-01"},
        ]
        self.assertTrue(ak.dosya_aktif_mi(dosya, isler, bugun=self.BUGUN))

    def test_normalizasyon_yardimcilari(self) -> None:
        self.assertEqual(ak.norm_mahkeme("Örnek 1. Asliye Hukuk Mahkemesi"), "örnek1asliyehukuk")
        self.assertEqual(ak.norm_mahkeme("ÖRNEK 1 ASLİYE HUKUK MAH."), "örnek1asliyehukuk")
        self.assertEqual(ak.norm_mahkeme("Örnek 4. İcra Dairesi"), "örnek4icra")
        self.assertEqual(ak.esas_norm("2026.5"), "2026/5")
        self.assertEqual(ak.esas_norm("2026/0005"), "2026/5")
        self.assertEqual(ak.dosya_anahtari("Örnek Mahkemesi", "2026/5"),
                         ak.dosya_anahtari("ÖRNEK MAH.", "2026.5"))

    def test_muvekkil_ad_unvan_esdegerligi(self) -> None:
        anahtar = ak.ad_anahtar("Örnek Şirket A.Ş.")
        self.assertEqual(anahtar, ak.ad_anahtar("Örnek Şirket ŞTİ"))
        self.assertEqual(anahtar, ak.ad_anahtar("Örnek Şirket Anonim Şirketi"))
        self.assertEqual(anahtar, ak.ad_anahtar("Örnek ŞİRKETİ"))


if __name__ == "__main__":
    unittest.main()
