"""bot/indeks_olustur.py için birim testleri (tamamen sentetik veriler)."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import indeks_olustur as idx  # noqa: E402


class TestIndeksOlustur(unittest.TestCase):
    def _fixture_backup(self) -> dict:
        ck1 = "örnek 1. asliye hukuk mahkemesi|2025/142"
        ck2 = "örnek 2. iş mahkemesi|2025/310"
        return {
            "v": 1,
            "schemaVersion": 5,
            "clients": {
                "cl_1": {
                    "id": "cl_1",
                    "ad": "Örnek Müvekkil A.Ş.",
                    "telefonlar": ["0555 000 00 01"],
                    "epostalar": ["ornek@example.test"],
                    "notMd": "Dosya sayısı: 99\n- [ ] Vekâletname aslını iste",
                }
            },
            "cases": {
                ck1: {
                    "court": "Örnek 1. Asliye Hukuk Mahkemesi",
                    "no": "2025/142",
                    "code": "M010-D001",
                    "takip": "aktif",
                    "parties": [{"ad": "Örnek Müvekkil A.Ş.", "rol": "davacı", "muvekkil": True}],
                },
                ck2: {
                    "court": "Örnek 2. İş Mahkemesi",
                    "no": "2025/310",
                    "code": "M010-D002",
                    "takip": "istinaf",
                    "parties": [{"ad": "Örnek Müvekkil A.Ş.", "rol": "davalı", "muvekkil": True}],
                },
            },
            "items": [
                {
                    "id": "it_sure_1",
                    "type": "sure",
                    "date": "2026-05-12",
                    "title": "Ara karar gereği bilirkişi ücretini yatır",
                    "court": "Örnek 1. Asliye Hukuk Mahkemesi",
                    "no": "2025/142",
                    "caseKey": ck1,
                    "done": False,
                },
                {
                    "id": "it_dur_1",
                    "type": "durusma",
                    "date": "2026-05-14",
                    "time": "10:30",
                    "title": "Duruşma",
                    "court": "Örnek 2. İş Mahkemesi",
                    "no": "2025/310",
                    "caseKey": ck2,
                    "done": False,
                },
            ],
            "notes": [],
        }

    def test_merkezi_indeks_mukerrer_denetim_ve_is_listesi(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "dava-ajandasi-yedek.json").write_text(
                json.dumps(self._fixture_backup(), ensure_ascii=False), encoding="utf-8"
            )
            (d / "not-ornek1.md").write_text(
                "---\nid: not_ornek1\nbaslik: Ara karar değerlendirmesi\ntarih: 2026-05-10\nesasNo: 2025/142\nmuvekkil: Örnek Müvekkil A.Ş.\netiketler: [ara-karar]\n---\n# Yapılacaklar\n- [ ] Tanık listesini UYAP'tan sun\n- [x] Harç yatırıldı\n",
                encoding="utf-8",
            )

            res = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertEqual(res["durum"], "guncellendi")
            self.assertEqual(res["artimliAtlandi"], False)

            indeks = json.loads((d / idx.INDEKS_DOSYASI).read_text(encoding="utf-8"))
            self.assertEqual(indeks["ozetSayilar"]["muvekkil"], 1)
            self.assertEqual(indeks["ozetSayilar"]["dava"], 2)
            cl = indeks["muvekkiller"][0]
            self.assertEqual(cl["kod"], "M010")
            self.assertEqual(len(cl["dosyalar"]), 2)
            # Sabit yazılan "Dosya sayısı: 99" gerçek sayı 2 ile tutarsız -> yakalanmalı
            self.assertEqual(len(indeks["tutarsizliklar"]), 1)
            self.assertEqual(indeks["tutarsizliklar"][0]["beyanEdilen"], 99)
            self.assertEqual(indeks["tutarsizliklar"][0]["gercekSayi"], 2)

            worklist = json.loads((d / idx.IS_LISTESI_JSON).read_text(encoding="utf-8"))
            self.assertEqual(worklist["sayilar"]["sureler"], 1)
            self.assertEqual(worklist["sayilar"]["durusmalar"], 1)
            self.assertEqual(worklist["sayilar"]["araKararlar"], 2)
            self.assertEqual(worklist["sayilar"]["tamamlanmamisIsler"], 2)
            self.assertTrue((d / idx.IS_LISTESI_MD).exists())

    def test_artimli_guncelleme_degismeden_atlar_degisince_yeniler(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "dava-ajandasi-yedek.json").write_text(
                json.dumps(self._fixture_backup(), ensure_ascii=False), encoding="utf-8"
            )
            r1 = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertEqual(r1["durum"], "guncellendi")

            # Hiçbir dosya değişmedi -> artımlı olarak atlanır
            r2 = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertEqual(r2["durum"], "degisiklik_yok")
            self.assertEqual(r2["artimliAtlandi"], True)

            # Yeni bir .md notu eklenince yalnız o dosya işlenir
            (d / "not-yeni.md").write_text("---\nid: not_yeni\nbaslik: Yeni Not\n---\n- [ ] Yeni görev\n", encoding="utf-8")
            r3 = idx.build_index_and_worklist(d, bugun=date(2026, 5, 10))
            self.assertEqual(r3["durum"], "guncellendi")
            self.assertEqual(r3["degisenDosyalar"], ["not-yeni.md"])


if __name__ == "__main__":
    unittest.main()
