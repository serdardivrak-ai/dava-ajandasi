"""Paket G düzeltmesi: tek dosyada arşiv bölümü ve maskeli kimlik testleri (uydurma veri)."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import indeks_olustur as idx  # noqa: E402

TCKN = "10000000146"          # uydurma, gerçek kişiye ait değil
VKN = "1000000001"            # uydurma, gerçek kuruma ait değil
TCKN_MASKELI = "*******0146"
VKN_MASKELI = "******0001"
ESKI_DOSYA = "gecmis-indeks-arsiv.json"  # eski sürümün ayrı arşiv dosyası (silinmez)
UYARI = "Eski arşiv dosyası artık kullanılmıyor, elle silebilirsiniz"


class TestIndeksArsiv(unittest.TestCase):
    def _fixture(self) -> dict:
        ck_aktif = "örnek 1. asliye hukuk mahkemesi|2026/101"
        ck_arsiv = "örnek 2. iş mahkemesi|2026/102"
        ck_acik_sure = "örnek 3. asliye hukuk mahkemesi|2026/103"
        return {
            "v": 1,
            "schemaVersion": 5,
            "clients": {
                "cl_1": {
                    "id": "cl_1",
                    "kod": "M001",
                    "mkod": "M001",
                    "ad": "Örnek Müvekkil Ltd.",
                    "notMd": "",
                    "tur": "Kurum",
                    "tckn": TCKN,
                    "vkn": VKN,
                    "vergiDairesi": "Örnek Vergi Dairesi",
                    "kimlikDurumu": "Doğrulandı",
                    "kimlikKaynakDosyasi": "ornek-kimlik.tsv",
                },
                "cl_2": {
                    "id": "cl_2",
                    "kod": "M002",
                    "mkod": "M002",
                    "ad": "Örnek Arşiv Müvekkil",
                    "archived": True,
                    "notMd": "",
                    "tur": "Kişi",
                    "tckn": TCKN,
                    "vkn": VKN,
                    "kimlikDurumu": "Doğrulanmadı",
                    "kimlikKaynakDosyasi": "ornek-kimlik.tsv",
                },
            },
            "cases": {
                ck_aktif: {
                    "court": "Örnek 1. Asliye Hukuk Mahkemesi",
                    "no": "2026/101",
                    "code": "M001-D001",
                    "takip": "aktif",
                    "uyapDurumu": "Açık",
                    "aktif": True,
                    "durumKaynak": "davaKarti",
                    "parties": [{"ad": "Örnek Müvekkil Ltd.", "rol": "davacı", "muvekkil": True}],
                },
                ck_arsiv: {
                    "court": "Örnek 2. İş Mahkemesi",
                    "no": "2026/102",
                    "code": "M002-D001",
                    "takip": "sonuçlandı",
                    "uyapDurumu": "Karara Çıkmış",
                    "aktif": False,
                    "durumKaynak": "davaKarti",
                    "parties": [{"ad": "Örnek Arşiv Müvekkil", "rol": "davacı", "muvekkil": True}],
                },
                ck_acik_sure: {
                    "court": "Örnek 3. Asliye Hukuk Mahkemesi",
                    "no": "2026/103",
                    "code": "M001-D002",
                    "takip": "istinaf",
                    "uyapDurumu": "Kapalı",
                    "parties": [{"ad": "Örnek Müvekkil Ltd.", "rol": "davacı", "muvekkil": True}],
                },
            },
            "items": [
                {
                    "id": "it_1",
                    "type": "sure",
                    "date": "2026-05-12",
                    "title": "Bilirkişi itirazı",
                    "caseKey": ck_aktif,
                    "done": False,
                }
            ],
            "notes": [],
        }

    def _klasor_hazirla(self, klasor: Path) -> None:
        (klasor / "dava-ajandasi-yedek.json").write_text(
            json.dumps(self._fixture(), ensure_ascii=False), encoding="utf-8"
        )
        (klasor / "otomatik-sureler.json").write_text(
            json.dumps(
                {
                    "surum": 1,
                    "kayitlar": [
                        {
                            "id": "OTO-G-1",
                            "mahkeme": "Örnek 3. Asliye Hukuk Mahkemesi",
                            "esasNo": "2026/103",
                            "sonGun": "2027-01-05",
                            "durum": "hesaplandi",
                            "tarih": "",
                        }
                    ],
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

    def test_aktif_arsiv_ayrimi_ve_tek_dosya(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self._klasor_hazirla(d)
            res = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertEqual(res["durum"], "guncellendi")

            indeks = json.loads((d / idx.INDEKS_DOSYASI).read_text(encoding="utf-8"))
            # (a) F kuralı: arşiv durumlu ama açık süreli dosya aktif katmanda.
            self.assertEqual(indeks["ozetSayilar"]["dava"], 2)
            self.assertEqual(
                [x["esasNo"] for x in indeks["davalar"]], ["2026/101", "2026/103"]
            )
            acik_sureli = next(x for x in indeks["davalar"] if x["esasNo"] == "2026/103")
            self.assertTrue(acik_sureli["aktif"])
            self.assertEqual(acik_sureli["durumKaynak"], "acikIs")

            # (b) Yeni arşiv dosyası oluşmaz; (c) arşiv aynı indeksin bölümüdür.
            self.assertFalse((d / ESKI_DOSYA).exists())
            self.assertIn("arsiv", indeks)
            self.assertEqual([x["esasNo"] for x in indeks["arsiv"]["davalar"]], ["2026/102"])
            arsiv_dava = indeks["arsiv"]["davalar"][0]
            self.assertFalse(arsiv_dava["aktif"])
            self.assertEqual(arsiv_dava["durumKaynak"], "davaKarti")
            self.assertEqual(arsiv_dava["etiket"], "Arşiv")
            self.assertEqual(len(indeks["arsiv"]["muvekkiller"]), 1)

    def test_tam_kimlik_hicbir_uretilen_dosyada_yok(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self._klasor_hazirla(d)
            idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))

            # (d) Üretilen tüm dosyalarda uydurma tam numaralar geçmez.
            uretilen = [
                idx.INDEKS_DOSYASI,
                idx.IS_LISTESI_JSON,
                idx.IS_LISTESI_MD,
                idx.DURUM_MANIFESTI,
            ]
            for ad in uretilen:
                icerik = (d / ad).read_text(encoding="utf-8")
                self.assertNotIn(TCKN, icerik, f"{ad}: tam TCKN sızıntısı")
                self.assertNotIn(VKN, icerik, f"{ad}: tam VKN sızıntısı")

            # (e) Maskeli numara arşiv bölümünde bulunur.
            indeks = json.loads((d / idx.INDEKS_DOSYASI).read_text(encoding="utf-8"))
            kimlik = indeks["arsiv"]["muvekkiller"][0]["_kimlik"]
            self.assertEqual(kimlik["tckn"], TCKN_MASKELI)
            self.assertEqual(kimlik["vkn"], VKN_MASKELI)
            self.assertEqual(set(kimlik), {
                "tur", "tckn", "vkn", "vergiDairesi", "kimlikDurumu", "kaynakDosya"
            })
            self.assertEqual(kimlik["kaynakDosya"], "ornek-kimlik.tsv")

    def test_ikinci_calistirma_artimli_olarak_ayni_kalir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self._klasor_hazirla(d)
            ilk = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            indeks1 = (d / idx.INDEKS_DOSYASI).read_text(encoding="utf-8")

            # (f) İkinci çalıştırmada sonuç aynı, artımlı atlama olur.
            ikinci = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertEqual(ikinci["durum"], "degisiklik_yok")
            self.assertTrue(ikinci["artimliAtlandi"])
            self.assertEqual(indeks1, (d / idx.INDEKS_DOSYASI).read_text(encoding="utf-8"))
            self.assertEqual(ilk["arsivSayilari"], ikinci.get("arsivSayilari", ilk["arsivSayilari"]))

    def test_eski_arsiv_dosyasi_silmez_uyari_verilir(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            self._klasor_hazirla(d)
            eski = d / ESKI_DOSYA
            eski.write_text('{"eski": true}\n', encoding="utf-8")

            res = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertTrue(eski.exists(), 'Eski dosya ajan tarafından silinmemeli')
            self.assertEqual(eski.read_text(encoding="utf-8"), '{"eski": true}\n')
            self.assertIn(UYARI, res["uyari"])
            self.assertIn(UYARI, (d / idx.IS_LISTESI_MD).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
